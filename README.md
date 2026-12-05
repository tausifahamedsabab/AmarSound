# AmarSound

AmarSound is a planned Windows desktop application for real-time voice changing. The project is in the early planning and documentation stage.

## Project Overview

AmarSound aims to give Windows users a simple desktop app for experimenting with voice effects and, in later stages, AI-powered voice conversion. The long-term vision is a tool that can capture microphone audio, transform it in real time, and route the processed audio to apps and devices on Windows.

This repository currently contains project documentation only. There is no runnable application, installer, or packaged release yet.

## Goals

- Build a beginner-friendly but well-structured Windows desktop voice changer.
- Start with reliable audio foundations before adding advanced AI features.
- Keep the user interface clear and responsive while audio processing runs separately.
- Design the system so real-time DSP effects and future AI voice conversion can coexist.
- Document decisions and milestones so contributors can understand the project as it grows.

## Planned Features

These features are planned and are **not** implemented yet:

- **Desktop app shell**: A Windows desktop interface built with Electron and React.
- **Microphone input and playback output**: Select input/output devices and monitor processed audio.
- **Basic voice effects**: Pitch shift, formant-style adjustments, EQ, and simple modulation effects.
- **Preset management**: Save and load voice effect presets.
- **Low-latency audio engine**: A native C++/JUCE engine for real-time audio processing.
- **Virtual microphone output**: Route processed audio into other Windows apps (future milestone).
- **AI real-time voice conversion**: Optional PyTorch-based voice conversion models (future milestone).
- **Model management**: Download/select/manage AI models from inside the app (future milestone).

## Current Development Status

**Status: Active development (Windows desktop prototype)**

What exists today (verified in code/builds on this dev machine):
- Electron + React + TypeScript desktop app shell
- Native Windows WASAPI audio engine sidecar (udio/engine) for capture/playback/routing
- Real microphone input -> processed output passthrough (device selection in UI)
- DSP voice effects (gain/pitch/EQ/robot/echo/reverb) in native engine
- Soundboard (WAV import/play/route/mix) via native engine
- Virtual microphone *routing* by selecting a virtual audio device as output (no custom driver bundled)
- Offline AI voice-conversion worker prototype (Python + ONNX Runtime) with RVC v2 ONNX adapter code path; **real model conversion not verified on this machine** (no model weights bundled/downloaded)
- Windows x64 installer + portable packaging config (electron-builder)

What does **not** exist / not verified yet:
- Custom virtual microphone driver (VB-Cable/virtual device still required externally)
- Live real-time AI microphone conversion (NOT implemented)
- Verified end-to-end AI conversion on a real model in this environment (prerequisite missing)
- Code-signed installer (no signing certificate configured)
- Clean-machine install validation (not performed in this session)

## Windows Build / Installation (x64)

### Supported
- **Windows x64 (tested build target):** Windows 10/11 x64 expected (not validated on a clean machine)
- **Windows ARM64:** not supported/claimed (not built or tested)

### Artifacts (local build output)
- Installer: 
elease/AmarSound-Setup-0.1.0-win-x64.exe (NSIS)
- Portable: 
elease/AmarSound-0.1.0-win-x64-portable.exe

### Installer behavior
- Per-user install (no admin required by default), selectable install directory
- Start Menu shortcut created; desktop shortcut optional (enabled)
- Uninstall supported via Windows installed apps
- User settings/models are stored under %APPDATA%\AmarSound (not removed by normal updates; uninstall behavior should be verified)

### Portable build
- Separate portable executable (no install). Stores app data in the normal Electron user-data location unless configured otherwise.
- Limitation: not tested on clean machines; native engine still must be present in packaged resources.

### Native / runtime dependencies
- Native audio engine binary is bundled (
esources/audio/engine/bin/amarsound-audio-engine.exe).
- The engine is built with MinGW g++ and may require the appropriate Windows C/C++ runtime on target PCs; **clean-machine runtime dependency was not verified**.
- AI offline conversion is **not** out-of-the-box: requires user-installed Python + i/requirements.txt deps (ONNX Runtime) and manually imported models/base models. The app bundles the worker script only.
- No large/unlicensed AI models are bundled.

### Security / signing
- Electron security settings kept (contextIsolation on, nodeIntegration off, sandbox on).
- **Code signing:** NOT configured / NOT verified. Do not treat builds as signed.

## Project Principles

- **Realistic milestones**: Advanced features like virtual microphone routing and AI real-time conversion are future goals, not completed work.
- **Foundations first**: Stable device handling and low-latency audio come before AI features.
- **Beginner-friendly development**: Documentation and code (when added) should be easy to follow.
- **Windows-first**: The initial target platform is Windows.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — Intended system design and component responsibilities
- [ROADMAP.md](ROADMAP.md) — Phased development plan
- [TECH_STACK.md](TECH_STACK.md) — Technologies and why they were chosen
- [DEVELOPMENT.md](DEVELOPMENT.md) — Setup expectations and development workflow
- [AGENTS.md](AGENTS.md) — Guidance for future AI coding agents working in this repo

## License

A license has not been chosen yet. Add one before distributing source code or binaries.

## Beta Candidate Notes

- Windows x64 beta candidate artifacts (local build): `release/AmarSound-Setup-0.1.0-win-x64.exe` and `release/AmarSound-0.1.0-win-x64-portable.exe`.
- First-run setup card guides device selection and passthrough test.
- Settings backup/restore and local diagnostics/feedback export are available.
- No automatic uploads, no bundled AI models, no code signing claim.
- Known limitations: live AI mic conversion not implemented; offline AI real-model conversion not verified on this machine; no custom virtual mic driver; clean-machine/physical audio matrix not fully tested.
