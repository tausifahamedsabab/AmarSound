// AmarSound native audio engine (Windows WASAPI)
// Real device enumeration + microphone passthrough + real-time DSP effects.
// Protocol: JSON lines over stdin/stdout.
// NOTE: Native sidecar engine (MinGW-built). Long-term target remains a JUCE-based engine.

#define NOMINMAX
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <functiondiscoverykeys_devpkey.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iostream>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>
#include <filesystem>

#pragma comment(lib, "ole32.lib")

namespace {

constexpr float kPi = 3.14159265358979323846f;

std::mutex g_writeMu;

void emit(const std::string& json) {
    std::lock_guard<std::mutex> lock(g_writeMu);
    std::cout << json << std::endl;
    std::cout.flush();
}

std::string jsonEscape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (unsigned char c : s) {
        switch (c) {
            case '\\': out += "\\\\"; break;
            case '"': out += "\\\""; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out += static_cast<char>(c);
                }
        }
    }
    return out;
}

std::string getPropString(IPropertyStore* props, const PROPERTYKEY& key) {
    PROPVARIANT var;
    PropVariantInit(&var);
    std::string result;
    if (SUCCEEDED(props->GetValue(key, &var))) {
        if (var.vt == VT_LPWSTR && var.pwszVal) {
            int len = WideCharToMultiByte(CP_UTF8, 0, var.pwszVal, -1, nullptr, 0, nullptr, nullptr);
            if (len > 1) {
                std::vector<char> buf(len);
                WideCharToMultiByte(CP_UTF8, 0, var.pwszVal, -1, buf.data(), len, nullptr, nullptr);
                result = buf.data();
            }
        }
    }
    PropVariantClear(&var);
    return result;
}

std::string wideToUtf8(const wchar_t* w) {
    if (!w) return "";
    int len = WideCharToMultiByte(CP_UTF8, 0, w, -1, nullptr, 0, nullptr, nullptr);
    if (len <= 1) return "";
    std::vector<char> buf(len);
    WideCharToMultiByte(CP_UTF8, 0, w, -1, buf.data(), len, nullptr, nullptr);
    return buf.data();
}

std::wstring utf8ToWide(const std::string& s) {
    if (s.empty()) return L"";
    int len = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), -1, nullptr, 0);
    if (len <= 1) return L"";
    std::vector<wchar_t> buf(len);
    MultiByteToWideChar(CP_UTF8, 0, s.c_str(), -1, buf.data(), len);
    return std::wstring(buf.data());
}

std::string jsonGetString(const std::string& src, const std::string& key) {
    std::string needle = "\"" + key + "\"";
    size_t pos = src.find(needle);
    if (pos == std::string::npos) return "";
    pos = src.find(':', pos + needle.size());
    if (pos == std::string::npos) return "";
    pos = src.find('"', pos + 1);
    if (pos == std::string::npos) return "";
    std::string out;
    for (size_t i = pos + 1; i < src.size(); i++) {
        char c = src[i];
        if (c == '\\') {
            if (i + 1 < src.size()) { out += src[i + 1]; i++; continue; }
        }
        if (c == '"') break;
        out += c;
    }
    return out;
}

double jsonGetNumber(const std::string& src, const std::string& key, double fallback) {
    std::string needle = "\"" + key + "\"";
    size_t pos = src.find(needle);
    if (pos == std::string::npos) return fallback;
    pos = src.find(':', pos + needle.size());
    if (pos == std::string::npos) return fallback;
    size_t end = pos + 1;
    while (end < src.size() && (src[end] == ' ' || src[end] == '\t')) end++;
    size_t start = end;
    while (end < src.size() && (std::isdigit((unsigned char)src[end]) || src[end] == '-' || src[end] == '+' || src[end] == '.' || src[end] == 'e' || src[end] == 'E')) end++;
    if (end == start) return fallback;
    try { return std::stod(src.substr(start, end - start)); } catch (...) { return fallback; }
}

bool jsonGetBool(const std::string& src, const std::string& key, bool fallback) {
    std::string needle = "\"" + key + "\"";
    size_t pos = src.find(needle);
    if (pos == std::string::npos) return fallback;
    pos = src.find(':', pos + needle.size());
    if (pos == std::string::npos) return fallback;
    size_t i = pos + 1;
    while (i < src.size() && (src[i] == ' ' || src[i] == '\t')) i++;
    if (src.compare(i, 4, "true") == 0) return true;
    if (src.compare(i, 5, "false") == 0) return false;
    return fallback;
}

struct DeviceInfo {
    std::string id;
    std::string name;
    bool isDefault = false;
};

std::vector<DeviceInfo> listDevices(EDataFlow flow) {
    std::vector<DeviceInfo> devices;
    IMMDeviceEnumerator* enumerator = nullptr;
    HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                                  __uuidof(IMMDeviceEnumerator), (void**)&enumerator);
    if (FAILED(hr) || !enumerator) return devices;

    IMMDevice* defDev = nullptr;
    std::string defId;
    if (SUCCEEDED(enumerator->GetDefaultAudioEndpoint(flow, eConsole, &defDev)) && defDev) {
        LPWSTR wid = nullptr;
        if (SUCCEEDED(defDev->GetId(&wid)) && wid) {
            defId = wideToUtf8(wid);
            CoTaskMemFree(wid);
        }
        defDev->Release();
    }

    IMMDeviceCollection* collection = nullptr;
    hr = enumerator->EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE, &collection);
    if (SUCCEEDED(hr) && collection) {
        UINT count = 0;
        collection->GetCount(&count);
        for (UINT i = 0; i < count; i++) {
            IMMDevice* dev = nullptr;
            if (FAILED(collection->Item(i, &dev)) || !dev) continue;
            DeviceInfo info;
            LPWSTR wid = nullptr;
            if (SUCCEEDED(dev->GetId(&wid)) && wid) {
                info.id = wideToUtf8(wid);
                CoTaskMemFree(wid);
            }
            IPropertyStore* props = nullptr;
            if (SUCCEEDED(dev->OpenPropertyStore(STGM_READ, &props)) && props) {
                info.name = getPropString(props, PKEY_Device_FriendlyName);
                props->Release();
            }
            if (info.name.empty()) info.name = "Unknown audio device";
            info.isDefault = (!defId.empty() && info.id == defId);
            devices.push_back(info);
            dev->Release();
        }
        collection->Release();
    }
    enumerator->Release();
    return devices;
}

struct DspParams {
    std::atomic<bool> enabled{false};
    std::atomic<float> pitchSemitones{0.0f}; // -12..+12
    std::atomic<float> inputGainDb{0.0f};    // -24..+24
    std::atomic<float> outputGainDb{0.0f};   // -24..+24
    std::atomic<float> bassDb{0.0f};         // -12..+12
    std::atomic<float> trebleDb{0.0f};       // -12..+12
    std::atomic<bool> robotEnabled{false};
    std::atomic<float> robotMix{0.8f};       // 0..1
    std::atomic<bool> echoEnabled{false};
    std::atomic<float> echoMix{0.25f};        // 0..1
    std::atomic<float> echoDelayMs{220.0f};   // 20..800
    std::atomic<float> echoFeedback{0.25f};   // 0..0.85
    std::atomic<bool> reverbEnabled{false};
    std::atomic<float> reverbMix{0.2f};      // 0..1
};

struct Biquad {
    float b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
    float z1 = 0, z2 = 0;
    void reset() { z1 = z2 = 0; }
    float process(float x) {
        float y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        return y;
    }
    void setLowShelf(float fs, float freq, float gainDb, float slope = 0.9f) {
        float A = std::pow(10.0f, gainDb / 40.0f);
        float w0 = 2.0f * kPi * freq / fs;
        float cosw = std::cos(w0); float sinw = std::sin(w0);
        float alpha = sinw / 2.0f * std::sqrt((A + 1.0f / A) * (1.0f / slope - 1.0f) + 2.0f);
        float b0n =    A*((A+1) - (A-1)*cosw + 2*std::sqrt(A)*alpha);
        float b1n =  2*A*((A-1) - (A+1)*cosw);
        float b2n =    A*((A+1) - (A-1)*cosw - 2*std::sqrt(A)*alpha);
        float a0n =        (A+1) + (A-1)*cosw + 2*std::sqrt(A)*alpha;
        float a1n =   -2*((A-1) + (A+1)*cosw);
        float a2n =        (A+1) + (A-1)*cosw - 2*std::sqrt(A)*alpha;
        b0=b0n/a0n; b1=b1n/a0n; b2=b2n/a0n; a1=a1n/a0n; a2=a2n/a0n;
    }
    void setHighShelf(float fs, float freq, float gainDb, float slope = 0.9f) {
        float A = std::pow(10.0f, gainDb / 40.0f);
        float w0 = 2.0f * kPi * freq / fs;
        float cosw = std::cos(w0); float sinw = std::sin(w0);
        float alpha = sinw / 2.0f * std::sqrt((A + 1.0f / A) * (1.0f / slope - 1.0f) + 2.0f);
        float b0n =    A*((A+1) + (A-1)*cosw + 2*std::sqrt(A)*alpha);
        float b1n = -2*A*((A-1) + (A+1)*cosw);
        float b2n =    A*((A+1) + (A-1)*cosw - 2*std::sqrt(A)*alpha);
        float a0n =        (A+1) - (A-1)*cosw + 2*std::sqrt(A)*alpha;
        float a1n =    2*((A-1) - (A+1)*cosw);
        float a2n =        (A+1) - (A-1)*cosw - 2*std::sqrt(A)*alpha;
        b0=b0n/a0n; b1=b1n/a0n; b2=b2n/a0n; a1=a1n/a0n; a2=a2n/a0n;
    }
};

struct DelayLine {
    std::vector<float> buf;
    size_t write = 0;
    void init(size_t samples) { buf.assign(std::max<size_t>(1, samples), 0.0f); write = 0; }
    void clear() { std::fill(buf.begin(), buf.end(), 0.0f); write = 0; }
    inline float readFrac(float delaySamples) const {
        if (buf.empty()) return 0.0f;
        float maxDelay = (float)buf.size() - 2.0f;
        if (delaySamples < 0) delaySamples = 0;
        if (delaySamples > maxDelay) delaySamples = maxDelay;
        float readPos = (float)write - delaySamples;
        while (readPos < 0) readPos += (float)buf.size();
        size_t i0 = (size_t)readPos % buf.size();
        size_t i1 = (i0 + 1) % buf.size();
        float frac = readPos - std::floor(readPos);
        return buf[i0] + (buf[i1] - buf[i0]) * frac;
    }
    inline void push(float v) { if (!buf.empty()) { buf[write] = v; write = (write + 1) % buf.size(); } }
};

struct Comb {
    DelayLine dl; float feedback = 0.7f; float damp = 0.2f; float filterStore = 0.0f;
    void init(size_t n) { dl.init(n); filterStore = 0; }
    float process(float input) {
        float y = dl.readFrac((float)dl.buf.size() - 2.0f);
        filterStore = y * (1.0f - damp) + filterStore * damp;
        dl.push(input + filterStore * feedback);
        return y;
    }
};

struct Allpass {
    DelayLine dl; float feedback = 0.5f;
    void init(size_t n) { dl.init(n); }
    float process(float input) {
        float bufout = dl.readFrac((float)dl.buf.size() - 2.0f);
        float y = -input + bufout;
        dl.push(input + bufout * feedback);
        return y;
    }
};

struct Reverb {
    Comb combs[4];
    Allpass allpasses[2];
    bool ready = false;
    void init(float fs) {
        const int combSizes[4] = {1116,1188,1277,1356};
        const int apSizes[2] = {556,441};
        for (int i=0;i<4;i++) combs[i].init((size_t)std::max(1, (int)(combSizes[i] * fs / 44100.0f)));
        for (int i=0;i<2;i++) { allpasses[i].init((size_t)std::max(1, (int)(apSizes[i] * fs / 44100.0f))); allpasses[i].feedback = 0.5f; }
        ready = true;
    }
    float process(float x) {
        if (!ready) return x;
        float s = 0;
        for (int i=0;i<4;i++) s += combs[i].process(x);
        s *= 0.25f;
        for (int i=0;i<2;i++) s = allpasses[i].process(s);
        return s;
    }
};

struct PitchShifter {
    // Simple dual-grain delay-line pitch shifter (real DSP, basic quality).
    DelayLine dl;
    float phase = 0.0f; // 0..1
    bool ready = false;
    void init(float fs) { dl.init((size_t)std::max<size_t>(2048, (size_t)(fs * 0.1f))); phase = 0.0f; ready = true; }
    float process(float input, float semitones, float fs) {
        if (!ready) return input;
        dl.push(input);
        float ratio = std::pow(2.0f, semitones / 12.0f);
        if (std::abs(ratio - 1.0f) < 0.001f) return input;
        float window = 0.04f * fs; // 40ms grains
        float step = (1.0f - ratio) / window; // phase increment
        phase += step;
        if (phase >= 1.0f) phase -= 1.0f;
        if (phase < 0.0f) phase += 1.0f;
        auto grain = [&](float ph) {
            float d = ph * window;
            float s = dl.readFrac(d);
            float g = 0.5f - 0.5f * std::cos(2.0f * kPi * ph); // Hann
            return s * g;
        };
        float p2 = phase + 0.5f; if (p2 >= 1.0f) p2 -= 1.0f;
        return grain(phase) + grain(p2);
    }
};

struct ChannelDsp {
    Biquad bass;
    Biquad treble;
    DelayLine echo;
    Reverb reverb;
    PitchShifter pitch;
    float robotPhase = 0.0f;
    void init(float fs) {
        bass.reset(); treble.reset();
        bass.setLowShelf(fs, 120.0f, 0.0f);
        treble.setHighShelf(fs, 6000.0f, 0.0f);
        echo.init((size_t)std::max<size_t>(1, (size_t)(fs * 1.2f))); // up to 1.2s
        reverb.init(fs);
        pitch.init(fs);
        robotPhase = 0.0f;
    }
};

struct DspState {
    std::vector<ChannelDsp> ch;
    float fs = 48000.0f;
    bool ready = false;
    // smoothed params
    float sInputGain = 1.0f, sOutputGain = 1.0f, sBassDb = 0, sTrebleDb = 0;
    float sEchoMix = 0, sEchoDelaySamples = 0, sEchoFeedback = 0;
    float sReverbMix = 0, sRobotMix = 0, sPitch = 0;
    void init(int channels, float sampleRate) {
        fs = sampleRate;
        ch.assign(std::max(1, channels), ChannelDsp{});
        for (auto &c : ch) c.init(fs);
        ready = true;
    }
};

inline float dbToLin(float db) { return std::pow(10.0f, db / 20.0f); }
inline float clampf(float v, float lo, float hi) { return std::max(lo, std::min(hi, v)); }
inline float smooth(float current, float target, float coeff) { return current + (target - current) * coeff; }

struct SoundClip {
    std::string id;
    std::string path;
    std::vector<float> samples; // interleaved
    int channels = 1;
    int sampleRate = 48000;
    std::atomic<bool> playing{false};
    std::atomic<uint32_t> position{0};
    std::atomic<float> volume{1.0f};
};

static bool loadWavFile(const std::string& path, std::vector<float>& outSamples, int& channels, int& sampleRate, std::string& error) {
    std::ifstream f(path, std::ios::binary);
    if (!f) { error = "Could not open file."; return false; }
    auto readU32 = [&](uint32_t& v)->bool { f.read(reinterpret_cast<char*>(&v), 4); return (bool)f; };
    auto readU16 = [&](uint16_t& v)->bool { f.read(reinterpret_cast<char*>(&v), 2); return (bool)f; };
    char riff[4]; f.read(riff,4); uint32_t riffSize=0; readU32(riffSize); char wave[4]; f.read(wave,4);
    if (std::strncmp(riff,"RIFF",4)!=0 || std::strncmp(wave,"WAVE",4)!=0) { error = "Unsupported file format (WAV RIFF required)."; return false; }
    uint16_t audioFormat=0; uint16_t numChannels=0; uint32_t sr=0; uint32_t byteRate=0; uint16_t blockAlign=0; uint16_t bitsPerSample=0;
    bool fmtFound=false; bool dataFound=false; std::vector<char> data;
    while (f && (!fmtFound || !dataFound)) {
        char id[4]; if (!f.read(id,4)) break; uint32_t chunkSize=0; if (!readU32(chunkSize)) break;
        if (std::strncmp(id,"fmt ",4)==0) {
            readU16(audioFormat); readU16(numChannels); readU32(sr); readU32(byteRate); readU16(blockAlign); readU16(bitsPerSample);
            if (chunkSize > 16) f.seekg((long)(chunkSize - 16), std::ios::cur);
            fmtFound = true;
        } else if (std::strncmp(id,"data",4)==0) {
            data.resize(chunkSize);
            f.read(data.data(), chunkSize);
            dataFound = f.good() || f.gcount() == (std::streamsize)chunkSize;
            if ((std::streamsize)data.size() > f.gcount()) data.resize((size_t)f.gcount());
        } else {
            f.seekg((long)chunkSize, std::ios::cur);
        }
    }
    if (!fmtFound || !dataFound) { error = "Invalid WAV file (missing fmt/data chunk)."; return false; }
    if (numChannels < 1 || numChannels > 2) { error = "Only mono/stereo WAV is supported in this milestone."; return false; }
    if (!(audioFormat == 1 || audioFormat == 3)) { error = "Only PCM/float WAV is supported in this milestone."; return false; }
    channels = (int)numChannels; sampleRate = (int)sr;
    size_t frameCount = 0;
    if (audioFormat == 3 && bitsPerSample == 32) {
        frameCount = data.size() / (4 * channels);
        outSamples.resize(frameCount * channels);
        const float* src = reinterpret_cast<const float*>(data.data());
        for (size_t i=0;i<outSamples.size();i++) outSamples[i] = clampf(src[i], -1.0f, 1.0f);
    } else if (audioFormat == 1 && bitsPerSample == 16) {
        frameCount = data.size() / (2 * channels);
        outSamples.resize(frameCount * channels);
        const int16_t* src = reinterpret_cast<const int16_t*>(data.data());
        for (size_t i=0;i<outSamples.size();i++) outSamples[i] = (float)src[i] / 32768.0f;
    } else if (audioFormat == 1 && bitsPerSample == 24) {
        frameCount = data.size() / (3 * channels);
        outSamples.resize(frameCount * channels);
        for (size_t i=0;i<frameCount*channels;i++) {
            size_t off = i*3;
            int32_t v = (int32_t)((unsigned char)data[off] | ((unsigned char)data[off+1] << 8) | ((signed char)data[off+2] << 16));
            outSamples[i] = clampf((float)v / 8388608.0f, -1.0f, 1.0f);
        }
    } else if (audioFormat == 1 && bitsPerSample == 32) {
        frameCount = data.size() / (4 * channels);
        outSamples.resize(frameCount * channels);
        const int32_t* src = reinterpret_cast<const int32_t*>(data.data());
        for (size_t i=0;i<outSamples.size();i++) outSamples[i] = clampf((float)src[i] / 2147483648.0f, -1.0f, 1.0f);
    } else {
        error = "Unsupported WAV bit depth/format."; return false;
    }
    if (outSamples.empty()) { error = "WAV file contains no audio samples."; return false; }
    return true;
}

struct SoundboardState {
    std::mutex mu;
    std::vector<std::shared_ptr<SoundClip>> clips;
    std::atomic<float> masterVolume{0.8f};
    std::atomic<bool> routeToPrimary{true};
    std::atomic<bool> routeToMonitor{true};
};

struct RecordingState {
    std::atomic<bool> active{false};
    std::atomic<bool> paused{false};
    std::atomic<bool> stopRequested{false};
    std::atomic<uint64_t> framesWritten{0};
    std::atomic<uint64_t> framesDropped{0};
    std::mutex mu;
    std::string path;
    std::string source; // mic_raw, mic_processed, soundboard, final_mix
    int sampleRate = 48000;
    int channels = 2;
    int bitDepth = 16; // 16 or 32
    std::vector<float> queue; // interleaved float samples
    size_t qRead = 0;
    size_t qWrite = 0;
    size_t qCount = 0; // samples
    std::thread writer;
    std::atomic<bool> writerRunning{false};
    std::string lastError;
};

static bool writeWavHeader(FILE* f, int sampleRate, int channels, int bitDepth, uint32_t dataBytes) {
    if (!f) return false;
    uint16_t audioFormat = (bitDepth == 32) ? 3 : 1; // 3=float32, 1=PCM
    uint16_t blockAlign = (uint16_t)(channels * (bitDepth / 8));
    uint32_t byteRate = (uint32_t)sampleRate * blockAlign;
    uint32_t riffSize = 36 + dataBytes;
    std::fseek(f, 0, SEEK_SET);
    std::fwrite("RIFF",1,4,f);
    std::fwrite(&riffSize,4,1,f);
    std::fwrite("WAVE",1,4,f);
    std::fwrite("fmt ",1,4,f);
    uint32_t fmtSize = 16; std::fwrite(&fmtSize,4,1,f);
    std::fwrite(&audioFormat,2,1,f);
    std::fwrite((uint16_t*)&channels,2,1,f);
    uint32_t sr = (uint32_t)sampleRate; std::fwrite(&sr,4,1,f);
    std::fwrite(&byteRate,4,1,f);
    std::fwrite(&blockAlign,2,1,f);
    uint16_t bd = (uint16_t)bitDepth; std::fwrite(&bd,2,1,f);
    std::fwrite("data",1,4,f);
    std::fwrite(&dataBytes,4,1,f);
    return true;
}


struct AudioEngine {
    std::atomic<bool> running{false};
    std::atomic<bool> stopRequested{false};
    std::thread worker;
    std::mutex mu;
    std::string inputDeviceId;
    std::string outputDeviceId;
    std::string lastError;
    std::atomic<float> inputLevel{0.0f};
    std::atomic<float> outputLevel{0.0f};
    DspParams dsp;
    SoundboardState soundboard;
    RecordingState recording;
    std::atomic<int> activeSampleRate{48000};
    std::atomic<int> activeChannels{2};
    std::atomic<int> activeBufferFrames{0};
    std::atomic<long long> callbackCount{0};
    std::atomic<long long> underrunCount{0};
    std::atomic<long long> overrunCount{0};
    std::atomic<double> lastCallbackMs{0.0};
    std::atomic<double> maxCallbackMs{0.0};
    std::string activeMode = "shared";

    void stop() {
        stopRequested.store(true);
        if (worker.joinable()) worker.join();
        running.store(false);
        stopRequested.store(false);
        inputLevel.store(0.0f);
        outputLevel.store(0.0f);
    }
};

AudioEngine g_engine;

static void recordingWriterLoop() {
    FILE* f = nullptr;
    std::string path;
    int sr=48000, ch=2, bd=16;
    {
        std::lock_guard<std::mutex> lk(g_engine.recording.mu);
        path = g_engine.recording.path;
        sr = g_engine.recording.sampleRate; ch = g_engine.recording.channels; bd = g_engine.recording.bitDepth;
    }
    f = std::fopen(path.c_str(), "wb");
    if (!f) {
        g_engine.recording.lastError = "Failed to open recording file for writing.";
        g_engine.recording.active.store(false);
        g_engine.recording.writerRunning.store(false);
        emit("{\"type\":\"recording\",\"state\":\"error\",\"message\":\"Failed to open recording file for writing.\"}");
        return;
    }
    writeWavHeader(f, sr, ch, bd, 0);
    std::vector<float> local;
    local.reserve(48000);
    uint64_t dataBytes = 0;
    const uint64_t maxDataBytes = 0xFFFF0000ull; // practical WAV limit
    bool diskError = false;
    while (g_engine.recording.active.load() || g_engine.recording.qCount > 0) {
        local.clear();
        {
            std::lock_guard<std::mutex> lk(g_engine.recording.mu);
            size_t n = g_engine.recording.qCount;
            if (n > 48000) n = 48000;
            local.resize(n);
            for (size_t i=0;i<n;i++) {
                local[i] = g_engine.recording.queue[g_engine.recording.qRead];
                g_engine.recording.qRead = (g_engine.recording.qRead + 1) % g_engine.recording.queue.size();
            }
            g_engine.recording.qCount -= n;
        }
        if (local.empty()) {
            if (g_engine.recording.stopRequested.load() && g_engine.recording.qCount == 0) break;
            Sleep(10);
            continue;
        }
        if (!diskError) {
            if (bd == 16) {
                std::vector<int16_t> pcm(local.size());
                for (size_t i=0;i<local.size();i++) {
                    float v = clampf(local[i], -1.0f, 1.0f);
                    pcm[i] = (int16_t)std::lround(v * 32767.0f);
                }
                size_t bytes = pcm.size() * sizeof(int16_t);
                if (dataBytes + bytes > maxDataBytes) { diskError = true; g_engine.recording.lastError = "Recording reached maximum WAV size limit."; }
                else if (std::fwrite(pcm.data(),1,bytes,f) != bytes) { diskError = true; g_engine.recording.lastError = "Disk write failed while recording."; }
                else dataBytes += (uint64_t)bytes;
            } else {
                size_t bytes = local.size() * sizeof(float);
                if (dataBytes + bytes > maxDataBytes) { diskError = true; g_engine.recording.lastError = "Recording reached maximum WAV size limit."; }
                else if (std::fwrite(local.data(),1,bytes,f) != bytes) { diskError = true; g_engine.recording.lastError = "Disk write failed while recording."; }
                else dataBytes += (uint64_t)bytes;
            }
            g_engine.recording.framesWritten.store(dataBytes / (uint64_t)((bd/8) * ch));
            if (diskError) {
                emit(std::string("{\"type\":\"recording\",\"state\":\"error\",\"message\":\"") + jsonEscape(g_engine.recording.lastError) + "\"}");
                g_engine.recording.stopRequested.store(true);
                g_engine.recording.active.store(false);
            }
        }
    }
    writeWavHeader(f, sr, ch, bd, (uint32_t)std::min<uint64_t>(dataBytes, 0xFFFFFFFFull));
    std::fflush(f);
    std::fclose(f);
    g_engine.recording.writerRunning.store(false);
    g_engine.recording.active.store(false);
    g_engine.recording.paused.store(false);
    if (!diskError) {
        emit("{\"type\":\"recording\",\"state\":\"stopped\",\"message\":\"Recording saved.\",\"framesWritten\":" + std::to_string((unsigned long long)g_engine.recording.framesWritten.load()) + "}");
    }
}

static bool startRecordingInternal(const std::string& path, const std::string& source, int sampleRate, int channels, int bitDepth, std::string& err) {
    if (g_engine.recording.active.load() || g_engine.recording.writerRunning.load()) { err = "Recording is already active."; return false; }
    if (path.empty()) { err = "Output path is required."; return false; }
    if (bitDepth != 16 && bitDepth != 32) { err = "Only 16-bit PCM and 32-bit float WAV are supported."; return false; }
    if (channels < 1 || channels > 2) { err = "Only mono/stereo recording is supported."; return false; }
    if (sampleRate < 8000 || sampleRate > 192000) { err = "Invalid sample rate."; return false; }
    {
        // best-effort create parent directory
        std::string pth = path;
        size_t pos = pth.find_last_of("\\/");
        if (pos != std::string::npos) {
            std::string dir = pth.substr(0, pos);
            std::wstring wdir = utf8ToWide(dir);
            CreateDirectoryW(wdir.c_str(), NULL);
        }
    }
    {
        std::lock_guard<std::mutex> lk(g_engine.recording.mu);
        g_engine.recording.path = path;
        g_engine.recording.source = source.empty() ? "final_mix" : source;
        g_engine.recording.sampleRate = sampleRate;
        g_engine.recording.channels = channels;
        g_engine.recording.bitDepth = bitDepth;
        size_t cap = (size_t)sampleRate * (size_t)channels * 10; // ~10s
        g_engine.recording.queue.assign(cap, 0.0f);
        g_engine.recording.qRead = 0; g_engine.recording.qWrite = 0; g_engine.recording.qCount = 0;
        g_engine.recording.lastError.clear();
    }
    g_engine.recording.framesWritten.store(0);
    g_engine.recording.framesDropped.store(0);
    g_engine.recording.stopRequested.store(false);
    g_engine.recording.paused.store(false);
    g_engine.recording.active.store(true);
    g_engine.recording.writerRunning.store(true);
    g_engine.recording.writer = std::thread(recordingWriterLoop);
    return true;
}

static void stopRecordingInternal(bool wait) {
    if (!g_engine.recording.active.load() && !g_engine.recording.writerRunning.load()) return;
    g_engine.recording.stopRequested.store(true);
    g_engine.recording.active.store(false);
    if (g_engine.recording.writer.joinable()) {
        if (wait) g_engine.recording.writer.join();
        else g_engine.recording.writer.detach();
    }
}

static void pushRecordingSamples(const float* samples, size_t count) {
    if (!g_engine.recording.active.load() || g_engine.recording.paused.load()) return;
    std::lock_guard<std::mutex> lk(g_engine.recording.mu);
    size_t cap = g_engine.recording.queue.size();
    if (cap == 0) return;
    size_t freeSpace = cap - g_engine.recording.qCount;
    size_t toWrite = count;
    if (toWrite > freeSpace) {
        uint64_t droppedFrames = (uint64_t)((toWrite - freeSpace) / std::max(1, g_engine.recording.channels));
        g_engine.recording.framesDropped.store(g_engine.recording.framesDropped.load() + droppedFrames);
        toWrite = freeSpace;
    }
    for (size_t i=0;i<toWrite;i++) {
        g_engine.recording.queue[g_engine.recording.qWrite] = samples[i];
        g_engine.recording.qWrite = (g_engine.recording.qWrite + 1) % cap;
    }
    g_engine.recording.qCount += toWrite;
}

float computePeakFloat(const std::vector<float>& data, int channels) {
    float peak = 0.0f;
    for (float v : data) { float a = std::abs(v); if (a > peak) peak = a; }
    if (peak > 1.0f) peak = 1.0f;
    return peak;
}

void passthroughLoop(std::string inputId, std::string outputId, std::string monitorOutputId = "") {
    HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    const bool comInit = SUCCEEDED(hr) || hr == S_FALSE || hr == RPC_E_CHANGED_MODE;

    IMMDeviceEnumerator* enumerator = nullptr;
    IMMDevice* inDev = nullptr;
    IMMDevice* outDev = nullptr;
    IMMDevice* monDev = nullptr;
    IAudioClient* inClient = nullptr;
    IAudioClient* outClient = nullptr;
    IAudioClient* monClient = nullptr;
    IAudioCaptureClient* capture = nullptr;
    IAudioRenderClient* render = nullptr;
    IAudioRenderClient* monRender = nullptr;
    WAVEFORMATEX* inFmt = nullptr;
    WAVEFORMATEX* outFmt = nullptr;
    WAVEFORMATEX* monFmt = nullptr;
    DspState dsp;
    bool monitorEnabled = false;

    auto fail = [&](const std::string& msg) {
        { std::lock_guard<std::mutex> lock(g_engine.mu); g_engine.lastError = msg; }
        emit(std::string("{\"type\":\"error\",\"message\":\"") + jsonEscape(msg) + "\"}");
        emit(std::string("{\"type\":\"status\",\"running\":false,\"message\":\"") + jsonEscape(msg) + "\"}");
    };

    hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                          __uuidof(IMMDeviceEnumerator), (void**)&enumerator);
    if (FAILED(hr)) { fail("Failed to create audio device enumerator (WASAPI unavailable)."); goto cleanup; }

    if (inputId.empty()) hr = enumerator->GetDefaultAudioEndpoint(eCapture, eConsole, &inDev);
    else hr = enumerator->GetDevice(utf8ToWide(inputId).c_str(), &inDev);
    if (FAILED(hr) || !inDev) { fail("Could not open the selected input device."); goto cleanup; }

    if (outputId.empty()) hr = enumerator->GetDefaultAudioEndpoint(eRender, eConsole, &outDev);
    else hr = enumerator->GetDevice(utf8ToWide(outputId).c_str(), &outDev);
    if (FAILED(hr) || !outDev) { fail("Could not open the selected output device."); goto cleanup; }

    hr = inDev->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, (void**)&inClient);
    if (FAILED(hr) || !inClient) { fail("Failed to activate input audio client."); goto cleanup; }
    hr = outDev->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, (void**)&outClient);
    if (FAILED(hr) || !outClient) { fail("Failed to activate output audio client."); goto cleanup; }

    hr = inClient->GetMixFormat(&inFmt);
    if (FAILED(hr) || !inFmt) { fail("Failed to read input mix format."); goto cleanup; }
    hr = outClient->GetMixFormat(&outFmt);
    if (FAILED(hr) || !outFmt) { fail("Failed to read output mix format."); goto cleanup; }

    // Require matching formats for safe passthrough + DSP in this milestone.
    if (inFmt->wFormatTag != outFmt->wFormatTag || inFmt->nChannels != outFmt->nChannels ||
        inFmt->nSamplesPerSec != outFmt->nSamplesPerSec || inFmt->wBitsPerSample != outFmt->wBitsPerSample) {
        fail("Input/output device formats differ (sample rate/channels/format). Matching-format processing only in this milestone. Set both devices to the same default format in Windows Sound settings.");
        goto cleanup;
    }

    // Optional monitor output (separate device). If it fails, continue without monitor.
    if (!monitorOutputId.empty() && monitorOutputId != outputId) {
        if (SUCCEEDED(enumerator->GetDevice(utf8ToWide(monitorOutputId).c_str(), &monDev)) && monDev) {
            if (SUCCEEDED(monDev->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, (void**)&monClient)) && monClient) {
                if (SUCCEEDED(monClient->GetMixFormat(&monFmt)) && monFmt) {
                    bool monMatch = (inFmt->wFormatTag == monFmt->wFormatTag && inFmt->nChannels == monFmt->nChannels &&
                                     inFmt->nSamplesPerSec == monFmt->nSamplesPerSec && inFmt->wBitsPerSample == monFmt->wBitsPerSample);
                    if (monMatch) {
                        monitorEnabled = true;
                    } else {
                        emit("{\"type\":\"error\",\"message\":\"Monitor output format differs from primary output; monitor disabled for this session.\"}");
                        CoTaskMemFree(monFmt); monFmt = nullptr;
                        monClient->Release(); monClient = nullptr;
                        monDev->Release(); monDev = nullptr;
                    }
                }
            }
        }
        if (!monitorEnabled && monDev && !monClient) { monDev->Release(); monDev = nullptr; }
    }

    {
        REFERENCE_TIME bufferDuration = 200000; // 20ms
        hr = inClient->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, bufferDuration, 0, inFmt, nullptr);
        if (FAILED(hr)) { fail("Failed to initialize input device (shared mode). Check microphone permissions and device availability."); goto cleanup; }
        hr = outClient->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, bufferDuration, 0, outFmt, nullptr);
        if (FAILED(hr)) { fail("Failed to initialize output device (shared mode). Check device availability."); goto cleanup; }
        if (monitorEnabled && monClient) {
            hr = monClient->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, bufferDuration, 0, monFmt ? monFmt : outFmt, nullptr);
            if (FAILED(hr)) {
                emit("{\"type\":\"error\",\"message\":\"Failed to initialize monitor output device; continuing without monitor.\"}");
                monClient->Release(); monClient = nullptr;
                if (monDev) { monDev->Release(); monDev = nullptr; }
                if (monFmt) { CoTaskMemFree(monFmt); monFmt = nullptr; }
                monitorEnabled = false;
            }
        }
    }

    hr = inClient->GetService(__uuidof(IAudioCaptureClient), (void**)&capture);
    if (FAILED(hr) || !capture) { fail("Failed to access capture client."); goto cleanup; }
    hr = outClient->GetService(__uuidof(IAudioRenderClient), (void**)&render);
    if (FAILED(hr) || !render) { fail("Failed to access render client."); goto cleanup; }
    if (monitorEnabled && monClient) {
        hr = monClient->GetService(__uuidof(IAudioRenderClient), (void**)&monRender);
        if (FAILED(hr) || !monRender) {
            emit("{\"type\":\"error\",\"message\":\"Failed to access monitor render client; continuing without monitor.\"}");
            monitorEnabled = false;
        }
    }

    {
        UINT32 outFrames = 0;
        outClient->GetBufferSize(&outFrames);
        BYTE* outBuf = nullptr;
        if (SUCCEEDED(render->GetBuffer(outFrames, &outBuf)) && outBuf) {
            std::memset(outBuf, 0, outFrames * outFmt->nBlockAlign);
            render->ReleaseBuffer(outFrames, AUDCLNT_BUFFERFLAGS_SILENT);
        }
    }
    if (monitorEnabled && monClient && monRender) {
        UINT32 monFrames = 0;
        monClient->GetBufferSize(&monFrames);
        BYTE* monBuf = nullptr;
        if (SUCCEEDED(monRender->GetBuffer(monFrames, &monBuf)) && monBuf) {
            std::memset(monBuf, 0, monFrames * outFmt->nBlockAlign);
            monRender->ReleaseBuffer(monFrames, AUDCLNT_BUFFERFLAGS_SILENT);
        }
    }

    dsp.init((int)inFmt->nChannels, (float)inFmt->nSamplesPerSec);

    hr = inClient->Start();
    if (FAILED(hr)) { fail("Failed to start microphone capture."); goto cleanup; }
    hr = outClient->Start();
    if (FAILED(hr)) { inClient->Stop(); fail("Failed to start output playback."); goto cleanup; }
    if (monitorEnabled && monClient) {
        hr = monClient->Start();
        if (FAILED(hr)) {
            emit("{\"type\":\"error\",\"message\":\"Failed to start monitor output; continuing without monitor.\"}");
            monitorEnabled = false;
        }
    }

    g_engine.running.store(true);
    g_engine.activeSampleRate.store((int)inFmt->nSamplesPerSec);
    g_engine.activeChannels.store((int)inFmt->nChannels);
    emit("{\"type\":\"status\",\"running\":true,\"message\":\"Audio processing active (native WASAPI DSP engine).\"}");

    while (!g_engine.stopRequested.load()) {
        Sleep(4);

        UINT32 packetFrames = 0;
        hr = capture->GetNextPacketSize(&packetFrames);
        if (FAILED(hr)) { fail("Audio capture error (device may have disconnected)."); break; }

        while (SUCCEEDED(hr) && packetFrames > 0 && !g_engine.stopRequested.load()) {
            BYTE* inBuf = nullptr;
            UINT32 framesAvailable = 0;
            DWORD flags = 0;
            hr = capture->GetBuffer(&inBuf, &framesAvailable, &flags, nullptr, nullptr);
            if (FAILED(hr)) { fail("Failed to read input buffer (device may have disconnected)."); goto stop_streams; }

            UINT32 outPadding = 0;
            if (FAILED(outClient->GetCurrentPadding(&outPadding))) { capture->ReleaseBuffer(framesAvailable); fail("Output device error (device may have disconnected)."); goto stop_streams; }
            UINT32 outBufferFrames = 0;
            outClient->GetBufferSize(&outBufferFrames);
            g_engine.activeBufferFrames.store((int)outBufferFrames);
            UINT32 availableOut = (outBufferFrames > outPadding) ? (outBufferFrames - outPadding) : 0;
            UINT32 framesToWrite = framesAvailable < availableOut ? framesAvailable : availableOut;
            if (framesAvailable > 0 && availableOut == 0) g_engine.underrunCount.fetch_add(1);
            g_engine.callbackCount.fetch_add(1);

            BYTE* outBuf = nullptr;
            if (framesToWrite > 0 && SUCCEEDED(render->GetBuffer(framesToWrite, &outBuf)) && outBuf) {
                const int channels = (int)inFmt->nChannels;
                const UINT32 samples = framesToWrite * channels;
                const bool isFloat = (inFmt->wFormatTag == WAVE_FORMAT_IEEE_FLOAT) || (inFmt->wFormatTag == WAVE_FORMAT_EXTENSIBLE && inFmt->wBitsPerSample == 32);
                const bool is16 = (inFmt->wBitsPerSample == 16);

                // Read input into float scratch
                static thread_local std::vector<float> scratch;
                if (scratch.size() < samples) scratch.resize(samples);
                if (flags & AUDCLNT_BUFFERFLAGS_SILENT) {
                    std::fill(scratch.begin(), scratch.begin() + samples, 0.0f);
                } else if (isFloat) {
                    const float* src = reinterpret_cast<const float*>(inBuf);
                    for (UINT32 i = 0; i < samples; i++) scratch[i] = src[i];
                } else if (is16) {
                    const int16_t* src = reinterpret_cast<const int16_t*>(inBuf);
                    for (UINT32 i = 0; i < samples; i++) scratch[i] = (float)src[i] / 32768.0f;
                } else {
                    std::fill(scratch.begin(), scratch.begin() + samples, 0.0f);
                }

                float inPeak = 0.0f;
                for (UINT32 i = 0; i < samples; i++) { float a = std::abs(scratch[i]); if (a > inPeak) inPeak = a; }
                g_engine.inputLevel.store(clampf(inPeak, 0.0f, 1.0f));

                // DSP params (atomic snapshot)
                const bool enabled = g_engine.dsp.enabled.load();
                const float targetPitch = clampf(g_engine.dsp.pitchSemitones.load(), -12.0f, 12.0f);
                const float targetInGain = dbToLin(clampf(g_engine.dsp.inputGainDb.load(), -24.0f, 24.0f));
                const float targetOutGain = dbToLin(clampf(g_engine.dsp.outputGainDb.load(), -24.0f, 24.0f));
                const float targetBass = clampf(g_engine.dsp.bassDb.load(), -12.0f, 12.0f);
                const float targetTreble = clampf(g_engine.dsp.trebleDb.load(), -12.0f, 12.0f);
                const bool robotOn = g_engine.dsp.robotEnabled.load();
                const float targetRobotMix = clampf(g_engine.dsp.robotMix.load(), 0.0f, 1.0f);
                const bool echoOn = g_engine.dsp.echoEnabled.load();
                const float targetEchoMix = clampf(g_engine.dsp.echoMix.load(), 0.0f, 1.0f);
                const float targetEchoDelay = clampf(g_engine.dsp.echoDelayMs.load(), 20.0f, 800.0f) * dsp.fs / 1000.0f;
                const float targetEchoFb = clampf(g_engine.dsp.echoFeedback.load(), 0.0f, 0.85f);
                const bool reverbOn = g_engine.dsp.reverbEnabled.load();
                const float targetReverbMix = clampf(g_engine.dsp.reverbMix.load(), 0.0f, 1.0f);

                // smoothing coeff (per block)
                const float sm = 0.08f;
                dsp.sPitch = smooth(dsp.sPitch, enabled ? targetPitch : 0.0f, sm);
                dsp.sInputGain = smooth(dsp.sInputGain, enabled ? targetInGain : 1.0f, sm);
                dsp.sOutputGain = smooth(dsp.sOutputGain, enabled ? targetOutGain : 1.0f, sm);
                dsp.sBassDb = smooth(dsp.sBassDb, enabled ? targetBass : 0.0f, sm);
                dsp.sTrebleDb = smooth(dsp.sTrebleDb, enabled ? targetTreble : 0.0f, sm);
                dsp.sRobotMix = smooth(dsp.sRobotMix, (enabled && robotOn) ? targetRobotMix : 0.0f, sm);
                dsp.sEchoMix = smooth(dsp.sEchoMix, (enabled && echoOn) ? targetEchoMix : 0.0f, sm);
                dsp.sEchoDelaySamples = smooth(dsp.sEchoDelaySamples, targetEchoDelay, sm);
                dsp.sEchoFeedback = smooth(dsp.sEchoFeedback, (enabled && echoOn) ? targetEchoFb : 0.0f, sm);
                dsp.sReverbMix = smooth(dsp.sReverbMix, (enabled && reverbOn) ? targetReverbMix : 0.0f, sm);

                // update filter coeffs per block (not per sample)
                for (auto &c : dsp.ch) {
                    c.bass.setLowShelf(dsp.fs, 120.0f, dsp.sBassDb);
                    c.treble.setHighShelf(dsp.fs, 6000.0f, dsp.sTrebleDb);
                }

                static thread_local std::vector<std::shared_ptr<SoundClip>> clipSnap;
                {
                    std::unique_lock<std::mutex> lk(g_engine.soundboard.mu, std::try_to_lock);
                    if (lk.owns_lock()) { clipSnap.assign(g_engine.soundboard.clips.begin(), g_engine.soundboard.clips.end()); }
                }
                const float sbMaster = clampf(g_engine.soundboard.masterVolume.load(), 0.0f, 1.0f);
                const bool sbToPrimary = g_engine.soundboard.routeToPrimary.load();
                const bool sbToMonitor = g_engine.soundboard.routeToMonitor.load();
                static thread_local std::vector<float> monitorScratch;
                if (monitorScratch.size() < samples) monitorScratch.resize(samples);
                static thread_local std::vector<float> rawScratch;
                static thread_local std::vector<float> procScratch;
                static thread_local std::vector<float> sbScratch;
                const bool recActiveNow = g_engine.recording.active.load() && !g_engine.recording.paused.load();
                std::string recSource;
                if (recActiveNow) { std::lock_guard<std::mutex> lk(g_engine.recording.mu); recSource = g_engine.recording.source; }
                if (recActiveNow && recSource == "mic_raw") { if (rawScratch.size() < samples) rawScratch.resize(samples); std::copy(scratch.begin(), scratch.begin() + samples, rawScratch.begin()); }
                if (recActiveNow && recSource == "mic_processed") { if (procScratch.size() < samples) procScratch.resize(samples); }
                if (recActiveNow && recSource == "soundboard") { if (sbScratch.size() < samples) sbScratch.resize(samples); std::fill(sbScratch.begin(), sbScratch.begin() + samples, 0.0f); }

                float outPeak = 0.0f;
                for (UINT32 frame = 0; frame < framesToWrite; frame++) {
                    float sbL = 0.0f, sbR = 0.0f;
                    for (auto &clip : clipSnap) {
                        if (!clip || !clip->playing.load()) continue;
                        uint32_t pos = clip->position.load();
                        int cch = clip->channels > 0 ? clip->channels : 1;
                        size_t framesAvail = clip->samples.size() / (size_t)cch;
                        if (pos >= framesAvail) { clip->playing.store(false); clip->position.store(0); continue; }
                        float vol = clampf(clip->volume.load(), 0.0f, 1.0f) * sbMaster;
                        float sl = clip->samples[(size_t)pos * cch] * vol;
                        float sr = (cch > 1) ? clip->samples[(size_t)pos * cch + 1] * vol : sl;
                        sbL += sl; sbR += sr;
                        clip->position.store(pos + 1);
                    }
                    for (int ch = 0; ch < channels; ch++) {
                        size_t idx = (size_t)frame * channels + ch;
                        float x = scratch[idx] * dsp.sInputGain;

                        // pitch (simple)
                        if (enabled && std::abs(dsp.sPitch) > 0.01f) {
                            x = dsp.ch[ch].pitch.process(x, dsp.sPitch, dsp.fs);
                        } else {
                            // keep pitch buffer warm for smooth engagement
                            dsp.ch[ch].pitch.process(x, 0.0f, dsp.fs);
                        }

                        // EQ
                        if (enabled) {
                            x = dsp.ch[ch].bass.process(x);
                            x = dsp.ch[ch].treble.process(x);
                        }

                        // robot (ring mod)
                        if (enabled && robotOn) {
                            float mod = std::sin(2.0f * kPi * dsp.ch[ch].robotPhase);
                            dsp.ch[ch].robotPhase += 80.0f / dsp.fs; // 80 Hz modulator
                            if (dsp.ch[ch].robotPhase > 1.0f) dsp.ch[ch].robotPhase -= 1.0f;
                            float robot = x * mod;
                            x = x * (1.0f - dsp.sRobotMix) + robot * dsp.sRobotMix;
                        }

                        // echo
                        if (enabled && echoOn) {
                            float delayed = dsp.ch[ch].echo.readFrac(dsp.sEchoDelaySamples);
                            float echoSig = delayed;
                            dsp.ch[ch].echo.push(x + delayed * dsp.sEchoFeedback);
                            x = x * (1.0f - dsp.sEchoMix) + echoSig * dsp.sEchoMix;
                        } else {
                            // keep delay line cleanly decaying
                            float delayed = dsp.ch[ch].echo.readFrac(dsp.sEchoDelaySamples);
                            dsp.ch[ch].echo.push(x + delayed * 0.0f);
                            (void)delayed;
                        }

                        // reverb
                        if (enabled && reverbOn) {
                            float wet = dsp.ch[ch].reverb.process(x);
                            x = x * (1.0f - dsp.sReverbMix) + wet * dsp.sReverbMix;
                        } else {
                            // feed reverb with dry to avoid pop on enable? keep stable by processing
                            dsp.ch[ch].reverb.process(x);
                        }

                        // soundboard mix (per routing)
                        float sb = (ch == 0) ? sbL : sbR;
                        if (recActiveNow && recSource == "mic_processed") { procScratch[idx] = clampf(x * dsp.sOutputGain, -1.0f, 1.0f); }
                        if (recActiveNow && recSource == "soundboard") { sbScratch[idx] = clampf(sb * dsp.sOutputGain, -1.0f, 1.0f); }
                        float xPrimary = x + (sbToPrimary ? sb : 0.0f);
                        float xMonitor = x + (sbToMonitor ? sb : 0.0f);

                        // output gain + safety clip
                        xPrimary *= dsp.sOutputGain;
                        xMonitor *= dsp.sOutputGain;
                        xPrimary = clampf(xPrimary, -1.0f, 1.0f);
                        xMonitor = clampf(xMonitor, -1.0f, 1.0f);
                        scratch[idx] = xPrimary;
                        monitorScratch[idx] = xMonitor;
                        float a = std::abs(xPrimary);
                        if (a > outPeak) outPeak = a;
                    }
                }

                // write output (primary)
                if (isFloat) {
                    float* dst = reinterpret_cast<float*>(outBuf);
                    for (UINT32 i = 0; i < samples; i++) dst[i] = scratch[i];
                } else if (is16) {
                    int16_t* dst = reinterpret_cast<int16_t*>(outBuf);
                    for (UINT32 i = 0; i < samples; i++) {
                        float v = clampf(scratch[i], -1.0f, 1.0f);
                        dst[i] = (int16_t)std::lround(v * 32767.0f);
                    }
                } else {
                    std::memset(outBuf, 0, framesToWrite * outFmt->nBlockAlign);
                }
                render->ReleaseBuffer(framesToWrite, 0);

                // optional monitor output (may differ for soundboard routing)
                if (monitorEnabled && monClient && monRender) {
                    UINT32 monPadding = 0;
                    if (SUCCEEDED(monClient->GetCurrentPadding(&monPadding))) {
                        UINT32 monBufFrames = 0; monClient->GetBufferSize(&monBufFrames);
                        UINT32 monAvail = (monBufFrames > monPadding) ? (monBufFrames - monPadding) : 0;
                        UINT32 monWrite = framesToWrite < monAvail ? framesToWrite : monAvail;
                        if (monWrite > 0) {
                            BYTE* monBuf = nullptr;
                            if (SUCCEEDED(monRender->GetBuffer(monWrite, &monBuf)) && monBuf) {
                                const UINT32 monSamples = monWrite * (UINT32)channels;
                                if (isFloat) {
                                    float* dst = reinterpret_cast<float*>(monBuf);
                                    for (UINT32 i = 0; i < monSamples; i++) dst[i] = monitorScratch[i];
                                } else if (is16) {
                                    int16_t* dst = reinterpret_cast<int16_t*>(monBuf);
                                    for (UINT32 i = 0; i < monSamples; i++) { float v = clampf(monitorScratch[i], -1.0f, 1.0f); dst[i] = (int16_t)std::lround(v * 32767.0f); }
                                } else {
                                    std::memset(monBuf, 0, monWrite * outFmt->nBlockAlign);
                                }
                                monRender->ReleaseBuffer(monWrite, 0);
                            }
                        }
                    } else {
                        monitorEnabled = false;
                        emit("{\"type\":\"error\",\"message\":\"Monitor output device error; monitor disabled.\"}");
                    }
                }

                // recording tap (non-blocking queue push; drops on overflow)
                if (recActiveNow) {
                    if (recSource == "mic_raw") pushRecordingSamples(rawScratch.data(), samples);
                    else if (recSource == "mic_processed") pushRecordingSamples(procScratch.data(), samples);
                    else if (recSource == "soundboard") pushRecordingSamples(sbScratch.data(), samples);
                    else pushRecordingSamples(scratch.data(), samples); // final_mix default
                }

                g_engine.outputLevel.store(clampf(outPeak, 0.0f, 1.0f));
            } else {
                // couldn't get buffer; drop capture
            }

            capture->ReleaseBuffer(framesAvailable);
            hr = capture->GetNextPacketSize(&packetFrames);
            if (FAILED(hr)) { fail("Audio capture error (device may have disconnected)."); goto stop_streams; }
        }
    }

stop_streams:
    if (monClient) monClient->Stop();
    if (outClient) outClient->Stop();
    if (inClient) inClient->Stop();
    emit("{\"type\":\"status\",\"running\":false,\"message\":\"Audio processing stopped.\"}");

cleanup:
    stopRecordingInternal(true);
    g_engine.running.store(false);
    g_engine.inputLevel.store(0.0f);
    g_engine.outputLevel.store(0.0f);
    if (capture) capture->Release();
    if (render) render->Release();
    if (monRender) monRender->Release();
    if (inClient) inClient->Release();
    if (outClient) outClient->Release();
    if (monClient) monClient->Release();
    if (inDev) inDev->Release();
    if (outDev) outDev->Release();
    if (monDev) monDev->Release();
    if (enumerator) enumerator->Release();
    if (inFmt) CoTaskMemFree(inFmt);
    if (outFmt) CoTaskMemFree(outFmt);
    if (monFmt) CoTaskMemFree(monFmt);
    if (comInit) CoUninitialize();
}

void emitDevicesResponse(const std::string& id) {
    auto inputs = listDevices(eCapture);
    auto outputs = listDevices(eRender);
    std::string json = "{\"type\":\"response\",\"id\":\"" + jsonEscape(id) + "\",\"ok\":true,\"devices\":{";
    json += "\"inputs\":[";
    for (size_t i = 0; i < inputs.size(); i++) {
        if (i) json += ",";
        json += "{\"id\":\"" + jsonEscape(inputs[i].id) + "\",\"name\":\"" + jsonEscape(inputs[i].name) + "\",\"isDefault\":" + (inputs[i].isDefault ? "true" : "false") + "}";
    }
    json += "],\"outputs\":[";
    for (size_t i = 0; i < outputs.size(); i++) {
        if (i) json += ",";
        json += "{\"id\":\"" + jsonEscape(outputs[i].id) + "\",\"name\":\"" + jsonEscape(outputs[i].name) + "\",\"isDefault\":" + (outputs[i].isDefault ? "true" : "false") + "}";
    }
    json += "]}}";
    emit(json);
}

void emitStatus(const std::string& id = "") {
    std::lock_guard<std::mutex> lock(g_engine.mu);
    std::string msg = g_engine.lastError.empty()
        ? (g_engine.running.load() ? "Audio processing active (native WASAPI DSP engine)." : "Native audio engine ready. Passthrough stopped.")
        : g_engine.lastError;
    std::string json = "{";
    if (!id.empty()) json += "\"type\":\"response\",\"id\":\"" + jsonEscape(id) + "\",\"ok\":true,";
    else json += "\"type\":\"status\",";
    json += "\"running\":" + std::string(g_engine.running.load() ? "true" : "false");
    json += ",\"message\":\"" + jsonEscape(msg) + "\"";
    json += ",\"inputLevel\":" + std::to_string(g_engine.inputLevel.load());
    json += ",\"outputLevel\":" + std::to_string(g_engine.outputLevel.load());
    json += ",\"sampleRate\":" + std::to_string(g_engine.activeSampleRate.load());
    json += ",\"channels\":" + std::to_string(g_engine.activeChannels.load());
    json += ",\"bufferFrames\":" + std::to_string(g_engine.activeBufferFrames.load());
    json += ",\"mode\":\"" + jsonEscape(g_engine.activeMode) + "\"";
    json += ",\"callbackCount\":" + std::to_string((long long)g_engine.callbackCount.load());
    json += ",\"underrunCount\":" + std::to_string((long long)g_engine.underrunCount.load());
    json += ",\"overrunCount\":" + std::to_string((long long)g_engine.overrunCount.load());
    json += ",\"lastCallbackMs\":" + std::to_string(g_engine.lastCallbackMs.load());
    json += ",\"maxCallbackMs\":" + std::to_string(g_engine.maxCallbackMs.load());
    json += "}";
    emit(json);
}

} // namespace

int main() {
    SetConsoleOutputCP(CP_UTF8);
    HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    const bool comInit = SUCCEEDED(hr) || hr == S_FALSE || hr == RPC_E_CHANGED_MODE;
    if (!comInit) {
        emit("{\"type\":\"error\",\"message\":\"Failed to initialize COM for WASAPI.\"}");
    }
    emit("{\"type\":\"ready\",\"message\":\"AmarSound native audio engine ready (WASAPI + DSP).\"}");

    std::string line;
    while (std::getline(std::cin, line)) {
        if (line.empty()) continue;
        std::string cmd = jsonGetString(line, "cmd");
        std::string id = jsonGetString(line, "id");

        if (cmd == "ping") {
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"pong\":true}");
        } else if (cmd == "listDevices") {
            emitDevicesResponse(id);
        } else if (cmd == "status") {
            emitStatus(id);
        } else if (cmd == "soundboardLoad") {
            std::string soundId = jsonGetString(line, "soundId");
            std::string path = jsonGetString(line, "path");
            std::vector<float> samples; int ch=1; int sr=48000; std::string err;
            if (soundId.empty() || path.empty()) {
                emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"Missing soundId/path.\"}");
            } else if (!loadWavFile(path, samples, ch, sr, err)) {
                emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"" + jsonEscape(err) + "\"}");
            } else {
                auto clip = std::make_shared<SoundClip>();
                clip->id = soundId; clip->path = path; clip->samples = std::move(samples); clip->channels = ch; clip->sampleRate = sr;
                std::lock_guard<std::mutex> lock(g_engine.soundboard.mu);
                bool replaced=false;
                for (auto &c : g_engine.soundboard.clips) { if (c && c->id == soundId) { c = clip; replaced=true; break; } }
                if (!replaced) {
                    if (g_engine.soundboard.clips.size() >= 64) { // safe cap
                        g_engine.soundboard.clips.erase(g_engine.soundboard.clips.begin());
                    }
                    g_engine.soundboard.clips.push_back(clip);
                }
                emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"durationSec\":" + std::to_string(clip->channels > 0 ? (double)clip->samples.size() / (double)(clip->channels * clip->sampleRate) : 0.0) + "}");
            }
        } else if (cmd == "soundboardPlay") {
            std::string soundId = jsonGetString(line, "soundId");
            bool restart = jsonGetBool(line, "restart", true);
            std::lock_guard<std::mutex> lock(g_engine.soundboard.mu);
            // enforce simultaneous playback cap (8)
            int playingCount = 0;
            for (auto &c : g_engine.soundboard.clips) { if (c && c->playing.load()) playingCount++; }
            bool found=false;
            for (auto &c : g_engine.soundboard.clips) {
                if (c && c->id == soundId) {
                    if (!c->playing.load() && playingCount >= 8) {
                        emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"Too many sounds playing at once (max 8). Stop one first.\"}");
                        found=true; // handled
                        goto soundboard_play_done;
                    }
                    if (restart) c->position.store(0);
                    c->playing.store(true);
                    found=true; break;
                }
            }
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":" + (found?"true":"false") + (found?"":",\"error\":\"Sound not loaded.\"") + "}");
            soundboard_play_done:;
        } else if (cmd == "soundboardStop") {
            std::string soundId = jsonGetString(line, "soundId");
            std::lock_guard<std::mutex> lock(g_engine.soundboard.mu);
            for (auto &c : g_engine.soundboard.clips) { if (c && c->id == soundId) { c->playing.store(false); c->position.store(0); } }
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true}");
        } else if (cmd == "soundboardStopAll") {
            std::lock_guard<std::mutex> lock(g_engine.soundboard.mu);
            for (auto &c : g_engine.soundboard.clips) { if (c) { c->playing.store(false); c->position.store(0); } }
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true}");
        } else if (cmd == "soundboardUnload") {
            std::string soundId = jsonGetString(line, "soundId");
            std::lock_guard<std::mutex> lock(g_engine.soundboard.mu);
            g_engine.soundboard.clips.erase(std::remove_if(g_engine.soundboard.clips.begin(), g_engine.soundboard.clips.end(), [&](auto &c){ return c && c->id == soundId; }), g_engine.soundboard.clips.end());
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true}");
        } else if (cmd == "soundboardSetSettings") {
            g_engine.soundboard.masterVolume.store((float)jsonGetNumber(line, "masterVolume", g_engine.soundboard.masterVolume.load()));
            g_engine.soundboard.routeToPrimary.store(jsonGetBool(line, "routeToPrimary", g_engine.soundboard.routeToPrimary.load()));
            g_engine.soundboard.routeToMonitor.store(jsonGetBool(line, "routeToMonitor", g_engine.soundboard.routeToMonitor.load()));
            std::string soundId = jsonGetString(line, "soundId");
            if (!soundId.empty()) {
                float vol = (float)jsonGetNumber(line, "soundVolume", 1.0);
                std::lock_guard<std::mutex> lock(g_engine.soundboard.mu);
                for (auto &c : g_engine.soundboard.clips) { if (c && c->id == soundId) c->volume.store(vol); }
            }
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true}");
        } else if (cmd == "setEffects") {
            // Real-time safe: atomics only.
            g_engine.dsp.enabled.store(jsonGetBool(line, "enabled", g_engine.dsp.enabled.load()));
            g_engine.dsp.pitchSemitones.store((float)jsonGetNumber(line, "pitchSemitones", g_engine.dsp.pitchSemitones.load()));
            g_engine.dsp.inputGainDb.store((float)jsonGetNumber(line, "inputGainDb", g_engine.dsp.inputGainDb.load()));
            g_engine.dsp.outputGainDb.store((float)jsonGetNumber(line, "outputGainDb", g_engine.dsp.outputGainDb.load()));
            g_engine.dsp.bassDb.store((float)jsonGetNumber(line, "bassDb", g_engine.dsp.bassDb.load()));
            g_engine.dsp.trebleDb.store((float)jsonGetNumber(line, "trebleDb", g_engine.dsp.trebleDb.load()));
            g_engine.dsp.robotEnabled.store(jsonGetBool(line, "robotEnabled", g_engine.dsp.robotEnabled.load()));
            g_engine.dsp.robotMix.store((float)jsonGetNumber(line, "robotMix", g_engine.dsp.robotMix.load()));
            g_engine.dsp.echoEnabled.store(jsonGetBool(line, "echoEnabled", g_engine.dsp.echoEnabled.load()));
            g_engine.dsp.echoMix.store((float)jsonGetNumber(line, "echoMix", g_engine.dsp.echoMix.load()));
            g_engine.dsp.echoDelayMs.store((float)jsonGetNumber(line, "echoDelayMs", g_engine.dsp.echoDelayMs.load()));
            g_engine.dsp.echoFeedback.store((float)jsonGetNumber(line, "echoFeedback", g_engine.dsp.echoFeedback.load()));
            g_engine.dsp.reverbEnabled.store(jsonGetBool(line, "reverbEnabled", g_engine.dsp.reverbEnabled.load()));
            g_engine.dsp.reverbMix.store((float)jsonGetNumber(line, "reverbMix", g_engine.dsp.reverbMix.load()));
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true}");
        } else if (cmd == "start") {
            std::string inId = jsonGetString(line, "inputDeviceId");
            std::string outId = jsonGetString(line, "outputDeviceId");
            std::string monId = jsonGetString(line, "monitorOutputDeviceId");
            if (g_engine.running.load()) {
                emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"Audio passthrough is already running.\"}");
                continue;
            }
            if (g_engine.worker.joinable()) g_engine.worker.join();
            g_engine.stopRequested.store(false);
            { std::lock_guard<std::mutex> lock(g_engine.mu); g_engine.lastError.clear(); g_engine.inputDeviceId = inId; g_engine.outputDeviceId = outId; }
            g_engine.worker = std::thread([inId, outId, monId]() { passthroughLoop(inId, outId, monId); });
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"message\":\"Starting audio processing.\"}");
        } else if (cmd == "recordStart") {
            std::string path = jsonGetString(line, "path");
            std::string source = jsonGetString(line, "source");
            if (source.empty()) source = "final_mix";
            if (!(source == "final_mix" || source == "mic_raw" || source == "mic_processed" || source == "soundboard")) {
                emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"Unsupported recording source.\"}");
            } else if (!g_engine.running.load()) {
                emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"Start audio passthrough before recording (recording taps the native engine signal).\"}");
            } else {
                int sr = (int)jsonGetNumber(line, "sampleRate", 0);
                int ch = (int)jsonGetNumber(line, "channels", 0);
                int bd = (int)jsonGetNumber(line, "bitDepth", 16);
                if (sr <= 0) sr = g_engine.activeSampleRate.load();
                if (ch <= 0) ch = g_engine.activeChannels.load();
                if (sr <= 0) sr = 48000;
                if (ch <= 0) ch = 2;
                std::string err;
                if (!startRecordingInternal(path, source, sr, ch, bd, err)) {
                    emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"" + jsonEscape(err) + "\"}");
                } else {
                    emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"message\":\"Recording started.\",\"source\":\"" + jsonEscape(source) + "\",\"sampleRate\":" + std::to_string(sr) + ",\"channels\":" + std::to_string(ch) + ",\"bitDepth\":" + std::to_string(bd) + "}");
                }
            }
        } else if (cmd == "recordPause") {
            if (!g_engine.recording.active.load()) emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"No active recording.\"}");
            else { g_engine.recording.paused.store(true); emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"message\":\"Recording paused.\"}"); }
        } else if (cmd == "recordResume") {
            if (!g_engine.recording.active.load()) emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"No active recording.\"}");
            else { g_engine.recording.paused.store(false); emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"message\":\"Recording resumed.\"}"); }
        } else if (cmd == "recordStop") {
            if (!g_engine.recording.active.load() && !g_engine.recording.writerRunning.load()) {
                emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"No active recording.\"}");
            } else {
                stopRecordingInternal(true);
                emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"message\":\"Recording stopped.\",\"framesWritten\":" + std::to_string((unsigned long long)g_engine.recording.framesWritten.load()) + ",\"framesDropped\":" + std::to_string((unsigned long long)g_engine.recording.framesDropped.load()) + "}");
            }
        } else if (cmd == "recordStatus") {
            std::string src; std::string lastErr;
            { std::lock_guard<std::mutex> lk(g_engine.recording.mu); src = g_engine.recording.source; lastErr = g_engine.recording.lastError; }
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"active\":" + (g_engine.recording.active.load()?"true":"false") + ",\"paused\":" + (g_engine.recording.paused.load()?"true":"false") + ",\"framesWritten\":" + std::to_string((unsigned long long)g_engine.recording.framesWritten.load()) + ",\"framesDropped\":" + std::to_string((unsigned long long)g_engine.recording.framesDropped.load()) + ",\"source\":\"" + jsonEscape(src) + "\",\"sampleRate\":" + std::to_string(g_engine.recording.sampleRate) + ",\"channels\":" + std::to_string(g_engine.recording.channels) + ",\"bitDepth\":" + std::to_string(g_engine.recording.bitDepth) + ",\"lastError\":\"" + jsonEscape(lastErr) + "\"}");
        } else if (cmd == "stop") {
            stopRecordingInternal(true);
            g_engine.stop();
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"message\":\"Audio processing stopped.\"}");
        } else if (cmd == "quit") {
            stopRecordingInternal(true);
            g_engine.stop();
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"message\":\"Exiting.\"}");
            break;
        } else {
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"Unknown command.\"}");
        }
    }

    g_engine.stop();
    if (comInit) CoUninitialize();
    return 0;
}
