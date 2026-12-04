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

**Status: Documentation and planning**

What exists today:
- Initial project documentation (this repository).

What does not exist yet:
- Application source code
- Audio processing pipeline
- Electron/React UI
- JUCE audio engine integration
- Python/PyTorch inference integration
- Virtual microphone driver/integration
- Installers or releases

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
