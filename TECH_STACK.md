# AmarSound Tech Stack

This document lists the planned technologies for AmarSound and why they were chosen. The stack is intentionally pragmatic: use familiar UI tools, a native audio engine for real-time work, and keep AI components optional.

## Summary

| Area | Planned Technology | Purpose |
|---|---|---|
| Desktop app shell | Electron | Package the app as a Windows desktop application |
| UI framework | React | Build the interface with reusable components |
| UI language | TypeScript | Add type safety to frontend and app logic |
| Audio engine | C++ | High-performance native code for real-time audio |
| Audio framework | JUCE | Audio device I/O, DSP utilities, and audio app primitives |
| AI experimentation | Python | Fast prototyping for model testing and scripts |
| AI/ML framework | PyTorch | Model development and inference experiments |
| Windows audio integration | WASAPI (via JUCE/native layer) | Low-level Windows audio device access |
| Packaging (future) | Electron Builder or similar | Create Windows installers (later milestone) |

## Frontend: React + TypeScript + Electron

### Electron
- **Why:** Makes it possible to build a desktop app using web technologies.
- **Role in AmarSound:** Window management, app lifecycle, local configuration access, and IPC between UI and native components.
- **Note:** Electron is the shell; it should not run real-time audio processing.

### React
- **Why:** Component-based UI development is a good fit for control panels, presets, and settings screens.
- **Role in AmarSound:** Render the main interface (device selection, effect sliders, presets, status indicators).

### TypeScript
- **Why:** Types help catch mistakes early, especially around IPC messages and configuration objects.
- **Role in AmarSound:** Shared types for UI state, settings, and bridge contracts.

## Audio Engine: C++ / JUCE

### C++
- **Why:** Real-time audio needs predictable performance and low-level control.
- **Role in AmarSound:** Audio callback logic, DSP processing, buffering, and performance-critical code.

### JUCE
- **Why:** JUCE is a widely used framework for audio applications and provides practical abstractions for audio devices and DSP.
- **Role in AmarSound:** Audio device management, audio streams, DSP building blocks, and a foundation for the native engine.
- **Note:** JUCE is helpful, but low-latency real-time behavior still requires careful engineering.

## AI Components: Python / PyTorch (Future Milestone)

### Python
- **Why:** Convenient for experiments, scripts, and evaluating models quickly.
- **Role in AmarSound:** Prototyping and offline evaluation (future). Not the real-time audio path.

### PyTorch
- **Why:** Common framework for voice and audio ML research.
- **Role in AmarSound:** Model experimentation and inference prototypes (future milestone).
- **Important:** AI real-time conversion is **not** implemented. Any PyTorch integration will be added only after the core DSP path works.

## Windows Audio Integration

### WASAPI (Windows Audio Session API)
- **Why:** Standard Windows API for modern audio I/O with low-latency potential.
- **Role in AmarSound:** Microphone capture and audio playback through the native audio layer (likely exposed via JUCE).

### Virtual Microphone (Future)
- **Why:** Allows other apps to receive AmarSound's processed audio as a microphone input.
- **Role in AmarSound:** Future milestone. The exact approach (driver/virtual device solution) is not selected yet.
- **Important:** Virtual microphone support is **not** a completed feature.

## Supporting Tools (Planned)

These may be added as the codebase is created:

- **Node.js + npm/pnpm**: Frontend tooling and package management
- **CMake**: Native build configuration for C++/JUCE components
- **Visual Studio Build Tools / MSVC**: Windows C++ compilation
- **Git**: Version control
- **ESLint / Prettier**: Code quality and formatting (when frontend code exists)
- **clang-format** (optional): C++ formatting consistency

## Non-Goals for the Initial Stack

- No cloud dependency for core voice effects
- No requirement for a dedicated GPU in the first working version
- No fake "AI-powered" features before a real, measured pipeline exists
- No cross-platform promise until the Windows-first version is stable
