# AmarSound AI (Prototype / Offline)

This folder contains the **offline AI inference prototype** for AmarSound.

## Status (honest)

- A Python worker (`inference_worker.py`) exists and runs as a separate process.
- It uses **ONNX Runtime (Python)** when installed, detects available providers, and can run **offline** WAV-file inference for a compatible local ONNX model.
- **No AI model is bundled or downloaded by AmarSound.**
- **Live microphone real-time AI conversion is NOT wired into the native WASAPI audio callback in this build.** Existing DSP/soundboard/virtual-mic routing remain the stable default path.
- If ONNX Runtime/model is missing or incompatible, the worker returns clear errors (no fake processing).

## Requirements (user-installed)

- Python 3.x
- `onnxruntime` (CPU) or an ONNX Runtime build with the acceleration provider you need
- `numpy` (used for inference tensor handling in the worker)

## Model policy

- Import only models you have rights to use.
- Verify license/source before use.
- Do not use copyrighted or unauthorized voice models.
- For identifiable real-person voices, obtain appropriate permission.

## Prototype benchmark

The app can run an offline test (generated 1s 16kHz WAV -> model -> output WAV) and report elapsed time / RTF when a compatible model is loaded. This is **not** the same as real-time mic latency.
