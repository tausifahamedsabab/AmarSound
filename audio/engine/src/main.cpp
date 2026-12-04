// AmarSound native audio engine (Windows WASAPI)
// Minimal real-device enumeration + microphone-to-output passthrough.
// Protocol: JSON lines over stdin/stdout.
// NOTE: This is a native sidecar engine (MinGW-built) used as a practical bridge.
// The long-term architecture target remains a JUCE-based engine.

#define NOMINMAX
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <functiondiscoverykeys_devpkey.h>

#include <atomic>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#pragma comment(lib, "ole32.lib")

namespace {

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

float computePeak(const BYTE* data, UINT32 frames, const WAVEFORMATEX* fmt) {
    if (!data || !fmt || frames == 0) return 0.0f;
    float peak = 0.0f;
    if (fmt->wFormatTag == WAVE_FORMAT_IEEE_FLOAT || (fmt->wFormatTag == WAVE_FORMAT_EXTENSIBLE && fmt->wBitsPerSample == 32)) {
        const float* samples = reinterpret_cast<const float*>(data);
        UINT32 count = frames * fmt->nChannels;
        for (UINT32 i = 0; i < count; i++) {
            float v = samples[i];
            if (v < 0) v = -v;
            if (v > peak) peak = v;
        }
        if (peak > 1.0f) peak = 1.0f;
        return peak;
    }
    if (fmt->wBitsPerSample == 16) {
        const int16_t* samples = reinterpret_cast<const int16_t*>(data);
        UINT32 count = frames * fmt->nChannels;
        for (UINT32 i = 0; i < count; i++) {
            float v = static_cast<float>(samples[i] < 0 ? -samples[i] : samples[i]) / 32768.0f;
            if (v > peak) peak = v;
        }
        return peak;
    }
    // Fallback: unknown format, don't fake levels
    return 0.0f;
}

void passthroughLoop(std::string inputId, std::string outputId) {
    HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    const bool comInit = SUCCEEDED(hr) || hr == S_FALSE || hr == RPC_E_CHANGED_MODE;

    IMMDeviceEnumerator* enumerator = nullptr;
    IMMDevice* inDev = nullptr;
    IMMDevice* outDev = nullptr;
    IAudioClient* inClient = nullptr;
    IAudioClient* outClient = nullptr;
    IAudioCaptureClient* capture = nullptr;
    IAudioRenderClient* render = nullptr;
    WAVEFORMATEX* inFmt = nullptr;
    WAVEFORMATEX* outFmt = nullptr;
    HANDLE hEvent = nullptr;

    auto fail = [&](const std::string& msg) {
        {
            std::lock_guard<std::mutex> lock(g_engine.mu);
            g_engine.lastError = msg;
        }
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

    // For this milestone we require matching formats for safe, simple passthrough.
    if (inFmt->wFormatTag != outFmt->wFormatTag || inFmt->nChannels != outFmt->nChannels ||
        inFmt->nSamplesPerSec != outFmt->nSamplesPerSec || inFmt->wBitsPerSample != outFmt->wBitsPerSample) {
        fail("Input/output device formats differ (sample rate/channels/format). Matching-format passthrough only in this milestone. Choose devices with matching defaults or set them to the same format in Windows Sound settings.");
        goto cleanup;
    }

    {
        REFERENCE_TIME bufferDuration = 200000; // 20ms
        hr = inClient->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, bufferDuration, 0, inFmt, nullptr);
        if (FAILED(hr)) { fail("Failed to initialize input device (shared mode). Check microphone permissions and device availability."); goto cleanup; }
        hr = outClient->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, bufferDuration, 0, outFmt, nullptr);
        if (FAILED(hr)) { fail("Failed to initialize output device (shared mode). Check device availability."); goto cleanup; }
    }

    hr = inClient->GetService(__uuidof(IAudioCaptureClient), (void**)&capture);
    if (FAILED(hr) || !capture) { fail("Failed to access capture client."); goto cleanup; }
    hr = outClient->GetService(__uuidof(IAudioRenderClient), (void**)&render);
    if (FAILED(hr) || !render) { fail("Failed to access render client."); goto cleanup; }

    {
        UINT32 outFrames = 0;
        outClient->GetBufferSize(&outFrames);
        BYTE* outBuf = nullptr;
        if (SUCCEEDED(render->GetBuffer(outFrames, &outBuf)) && outBuf) {
            std::memset(outBuf, 0, outFrames * outFmt->nBlockAlign);
            render->ReleaseBuffer(outFrames, AUDCLNT_BUFFERFLAGS_SILENT);
        }
    }

    hr = inClient->Start();
    if (FAILED(hr)) { fail("Failed to start microphone capture."); goto cleanup; }
    hr = outClient->Start();
    if (FAILED(hr)) { inClient->Stop(); fail("Failed to start output playback."); goto cleanup; }

    g_engine.running.store(true);
    emit("{\"type\":\"status\",\"running\":true,\"message\":\"Passthrough active (native WASAPI engine).\"}");

    while (!g_engine.stopRequested.load()) {
        Sleep(5); // pacing; no busy spin

        UINT32 packetFrames = 0;
        hr = capture->GetNextPacketSize(&packetFrames);
        if (FAILED(hr)) { fail("Audio capture error (device may have disconnected)."); break; }

        while (SUCCEEDED(hr) && packetFrames > 0 && !g_engine.stopRequested.load()) {
            BYTE* inBuf = nullptr;
            UINT32 framesAvailable = 0;
            DWORD flags = 0;
            hr = capture->GetBuffer(&inBuf, &framesAvailable, &flags, nullptr, nullptr);
            if (FAILED(hr)) { fail("Failed to read input buffer (device may have disconnected)."); goto stop_streams; }

            float inPeak = (flags & AUDCLNT_BUFFERFLAGS_SILENT) ? 0.0f : computePeak(inBuf, framesAvailable, inFmt);
            g_engine.inputLevel.store(inPeak);

            UINT32 outPadding = 0;
            HRESULT hrPad = outClient->GetCurrentPadding(&outPadding);
            if (FAILED(hrPad)) { capture->ReleaseBuffer(framesAvailable); fail("Output device error (device may have disconnected)."); goto stop_streams; }

            UINT32 outBufferFrames = 0;
            outClient->GetBufferSize(&outBufferFrames);
            UINT32 availableOut = (outBufferFrames > outPadding) ? (outBufferFrames - outPadding) : 0;
            UINT32 framesToWrite = framesAvailable < availableOut ? framesAvailable : availableOut;

            BYTE* outBuf = nullptr;
            if (framesToWrite > 0) {
                hr = render->GetBuffer(framesToWrite, &outBuf);
                if (FAILED(hr) || !outBuf) {
                    capture->ReleaseBuffer(framesAvailable);
                    fail("Failed to access output buffer (device may have disconnected).");
                    goto stop_streams;
                }
                if (flags & AUDCLNT_BUFFERFLAGS_SILENT) {
                    std::memset(outBuf, 0, framesToWrite * outFmt->nBlockAlign);
                    render->ReleaseBuffer(framesToWrite, AUDCLNT_BUFFERFLAGS_SILENT);
                    g_engine.outputLevel.store(0.0f);
                } else {
                    std::memcpy(outBuf, inBuf, framesToWrite * outFmt->nBlockAlign);
                    render->ReleaseBuffer(framesToWrite, 0);
                    g_engine.outputLevel.store(computePeak(outBuf, framesToWrite, outFmt));
                }
                // If framesToWrite < framesAvailable, remaining frames are dropped (simple overflow guard).
            } else {
                g_engine.outputLevel.store(0.0f);
            }

            capture->ReleaseBuffer(framesAvailable);

            hr = capture->GetNextPacketSize(&packetFrames);
            if (FAILED(hr)) { fail("Audio capture error (device may have disconnected)."); goto stop_streams; }
        }
    }

stop_streams:
    outClient->Stop();
    inClient->Stop();
    emit("{\"type\":\"status\",\"running\":false,\"message\":\"Passthrough stopped.\"}");

cleanup:
    g_engine.running.store(false);
    g_engine.inputLevel.store(0.0f);
    g_engine.outputLevel.store(0.0f);
    if (hEvent) CloseHandle(hEvent);
    if (capture) capture->Release();
    if (render) render->Release();
    if (inClient) inClient->Release();
    if (outClient) outClient->Release();
    if (inDev) inDev->Release();
    if (outDev) outDev->Release();
    if (enumerator) enumerator->Release();
    if (inFmt) CoTaskMemFree(inFmt);
    if (outFmt) CoTaskMemFree(outFmt);
    if (comInit) CoUninitialize();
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
        ? (g_engine.running.load() ? "Passthrough active (native WASAPI engine)." : "Native audio engine ready. Passthrough stopped.")
        : g_engine.lastError;
    std::string json = "{";
    if (!id.empty()) json += "\"type\":\"response\",\"id\":\"" + jsonEscape(id) + "\",\"ok\":true,";
    else json += "\"type\":\"status\",";
    json += "\"running\":" + std::string(g_engine.running.load() ? "true" : "false");
    json += ",\"message\":\"" + jsonEscape(msg) + "\"";
    json += ",\"inputLevel\":" + std::to_string(g_engine.inputLevel.load());
    json += ",\"outputLevel\":" + std::to_string(g_engine.outputLevel.load());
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
    emit("{\"type\":\"ready\",\"message\":\"AmarSound native audio engine ready (WASAPI).\"}");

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
        } else if (cmd == "start") {
            std::string inId = jsonGetString(line, "inputDeviceId");
            std::string outId = jsonGetString(line, "outputDeviceId");
            if (g_engine.running.load()) {
                emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":false,\"error\":\"Audio passthrough is already running.\"}");
                continue;
            }
            // Join previous worker if any
            if (g_engine.worker.joinable()) g_engine.worker.join();
            g_engine.stopRequested.store(false);
            {
                std::lock_guard<std::mutex> lock(g_engine.mu);
                g_engine.lastError.clear();
                g_engine.inputDeviceId = inId;
                g_engine.outputDeviceId = outId;
            }
            g_engine.worker = std::thread([inId, outId]() { passthroughLoop(inId, outId); });
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"message\":\"Starting passthrough.\"}");
        } else if (cmd == "stop") {
            g_engine.stop();
            emit(std::string("{\"type\":\"response\",\"id\":\"") + jsonEscape(id) + "\",\"ok\":true,\"message\":\"Passthrough stopped.\"}");
        } else if (cmd == "quit") {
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
