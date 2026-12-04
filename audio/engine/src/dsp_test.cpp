#include <cassert>
#include <cmath>
#include <cstdio>
#include <vector>
#include <algorithm>

static float dbToLin(float db) { return std::pow(10.0f, db / 20.0f); }
static float clampf(float v, float lo, float hi) { return std::max(lo, std::min(hi, v)); }

struct Biquad {
    float b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
    float z1 = 0, z2 = 0;
    float process(float x) {
        float y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        return y;
    }
    void setLowShelf(float fs, float freq, float gainDb, float slope = 0.9f) {
        float A = std::pow(10.0f, gainDb / 40.0f);
        float w0 = 2.0f * 3.14159265358979323846f * freq / fs;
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
};

int main() {
    // parameter/range helpers
    assert(dbToLin(0.0f) > 0.99f && dbToLin(0.0f) < 1.01f);
    assert(dbToLin(-24.0f) < 0.07f);
    assert(clampf(2.0f, -1.0f, 1.0f) == 1.0f);
    assert(clampf(-2.0f, -1.0f, 1.0f) == -1.0f);

    // clipping protection
    float clipped = clampf(1.8f, -1.0f, 1.0f);
    assert(clipped == 1.0f);

    // bass shelf boosts low-frequency sine more than high-frequency sine
    Biquad low;
    low.setLowShelf(48000.0f, 120.0f, 6.0f);
    double lowEnergy = 0.0, highEnergy = 0.0;
    for (int i = 0; i < 4800; i++) {
        float s = std::sin(2.0f * 3.14159265358979323846f * 60.0f * i / 48000.0f);
        float y = low.process(s);
        lowEnergy += y * y;
    }
    Biquad low2; low2.setLowShelf(48000.0f, 120.0f, 6.0f);
    for (int i = 0; i < 4800; i++) {
        float s = std::sin(2.0f * 3.14159265358979323846f * 4000.0f * i / 48000.0f);
        float y = low2.process(s);
        highEnergy += y * y;
    }
    assert(lowEnergy > highEnergy * 1.2);

    std::printf("dsp_test: ok\n");
    return 0;
}
