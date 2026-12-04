# AmarSound Roadmap

This roadmap describes a realistic, phased path for building AmarSound. It starts with foundations and moves toward a working Windows desktop voice changer. Dates are intentionally omitted; progress should be driven by working milestones.

## Guiding Principles

- Build a stable desktop and audio foundation before advanced features.
- Prefer small, testable milestones over big-bang integration.
- Treat virtual microphone support and AI real-time conversion as future milestones.
- Keep documentation up to date as the project evolves.

## Phase 0 — Project Foundations (Current)

**Goal:** Set up a clear project structure and shared understanding.

Planned tasks:
- [x] Create initial project documentation
- [ ] Choose a license
- [ ] Define repository structure (frontend, native audio engine, docs, scripts)
- [ ] Set up basic contributor workflow (formatting, linting, CI plan)
- [ ] Decide how the UI will communicate with the native audio layer

Exit criteria:
- Repository structure is agreed on
- Contributors can understand the project goals and architecture

## Phase 1 — Desktop Shell (Beginner Foundations)

**Goal:** Get a basic Electron + React + TypeScript app running on Windows.

Planned tasks:
- [x] Create the Electron + React + TypeScript skeleton
- [x] Build a simple UI layout (device selectors, effect controls, status area)
- [ ] Add basic app settings storage (local config)
- [x] Set up a development workflow for running the desktop app

Exit criteria:
- The AmarSound desktop window launches locally
- UI controls exist (even if audio is not fully wired yet)

## Phase 2 — Native Audio Engine MVP

**Goal:** Process microphone audio with basic DSP effects and hear the result.

Planned tasks:
- [ ] Create a C++/JUCE audio module
- [ ] List audio input/output devices on Windows
- [ ] Capture microphone audio and play processed audio to an output device
- [ ] Implement basic DSP effects (e.g., gain, pitch shift, simple EQ)
- [ ] Add basic level meters and error handling

Exit criteria:
- A user can select input/output devices
- A user can enable a basic effect and hear processed audio
- Audio runs in the native engine (not in the UI thread)

## Phase 3 — Usability and Stability

**Goal:** Make the MVP reliable enough for regular local testing.

Planned tasks:
- [ ] Add presets (save/load effect settings)
- [ ] Improve device change handling (plug/unplug)
- [ ] Add latency/buffer-size configuration options
- [ ] Add logging and troubleshooting guidance
- [ ] Write basic automated tests where practical (UI logic, config, native utility code)

Exit criteria:
- Presets work reliably
- Common device issues are handled gracefully
- The app is usable for local voice-effect testing

## Phase 4 — Virtual Microphone Integration (Future Milestone)

**Goal:** Route AmarSound's processed audio into other Windows applications.

Planned tasks:
- [ ] Research Windows virtual microphone/driver options
- [ ] Prototype a safe integration approach
- [ ] Add routing controls in the UI
- [ ] Test with common apps (voice chat, recording apps)

Exit criteria:
- Processed audio can be selected as an input source in other apps (prototype or supported method)
- Setup instructions are documented clearly for users

**Note:** Virtual microphone support is a future milestone and is not available today.

## Phase 5 — AI Voice Conversion Experiments (Future Milestone)

**Goal:** Explore AI-based voice conversion without blocking the core app.

Planned tasks:
- [ ] Set up a Python/PyTorch experimentation environment (local, optional)
- [ ] Evaluate model quality, latency, and hardware requirements
- [ ] Define an interface between the audio engine and an inference component
- [ ] Prototype offline or near-real-time conversion on sample audio

Exit criteria:
- At least one model can be tested in a controlled workflow
- Latency and hardware constraints are documented

**Note:** AI real-time conversion is a future milestone and is not implemented.

## Phase 6 — Real-Time AI Integration (Future Milestone)

**Goal:** Integrate optional AI voice conversion into the desktop app responsibly.

Planned tasks:
- [ ] Choose a real-time inference strategy (native runtime or local service)
- [ ] Add model selection/management UX
- [ ] Implement safe fallbacks when hardware is too slow
- [ ] Measure latency and CPU/GPU usage on typical Windows machines

Exit criteria:
- Optional AI conversion works in a controlled real-time scenario
- The app remains usable when AI mode is disabled or unavailable

## Backlog / Ideas (Not Scheduled)

- Noise suppression and voice activity detection
- Preset import/export
- Hotkeys and push-to-talk controls
- Plugin system for effects
- Telemetry-free crash reporting workflow (local logs first)

## What "Done" Means for Early Versions

An early "working desktop voice changer" version of AmarSound means:
- The app launches on Windows
- A microphone can be selected
- Basic DSP effects can be applied in real time
- Processed audio can be heard on an output device

It does **not** require virtual microphone support or AI real-time conversion.
