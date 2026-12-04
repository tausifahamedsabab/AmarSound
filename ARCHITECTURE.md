# AmarSound Architecture

This document describes the **intended** architecture for AmarSound. The project is in the planning stage, and the components below are not implemented yet.

## High-Level Overview

AmarSound is planned as a Windows desktop application with a clear separation between the user interface and real-time audio processing:

1. **Frontend (React + TypeScript + Electron)** — User interface, settings, presets, and app workflows.
2. **Audio Engine (C++/JUCE)** — Real-time microphone capture, DSP effects, mixing, and audio output.
3. **AI Components (Python/PyTorch, future)** — Optional voice conversion experiments and, later, real-time inference integration.
4. **Windows Audio Integration** — Device enumeration, WASAPI-based audio I/O, and future virtual microphone routing.

The key design rule is to keep time-sensitive audio work off the UI thread and inside a native audio engine.

## Planned Component Diagram

```text
+-------------------------------------------------------------+
|                    AmarSound Desktop App                    |
|                                                             |
|  +-----------------------+      +-------------------------+ |
|  |  Electron Main        |<---->|  React + TypeScript UI  | |
|  |  (app lifecycle, IPC) |      |  (controls, presets)    | |
|  +-----------+-----------+      +-------------------------+ |
|              | IPC / native bridge                          |
|  +-----------v-------------------------------------------+  |
|  |             Native Audio Layer (C++/JUCE)             |  |
|  |  - Device selection                                    |  |
|  |  - Input capture                                       |  |
|  |  - DSP effects chain                                   |  |
|  |  - Monitoring/output mix                               |  |
|  |  - Future bridge to AI inference                       |  |
|  +-----------+---------------------------+---------------+  |
|              |                           |                  |
|   +----------v-----------+    +----------v---------------+  |
|   | Windows Audio (WASAPI)|    | Python/PyTorch (future)  |  |
|   | mic/speakers          |    | voice conversion models  |  |
|   +----------+-----------+    +--------------------------+  |
|              |                                              |
|   +----------v-----------+                                  |
|   | Virtual Mic (future) |                                  |
|   +----------------------+                                  |
+-------------------------------------------------------------+
```

## Component Responsibilities

### 1. Frontend (React + TypeScript + Electron)

**Purpose:** Provide the desktop user experience.

Planned responsibilities:
- Display device selection (input/output)
- Provide controls for voice effects and presets
- Show audio levels/status (when available)
- Manage user settings and profiles
- Communicate with the native layer through a safe IPC boundary

Notes:
- The renderer (React UI) should not perform real-time audio processing.
- Electron's main process will handle app lifecycle and privileged operations.

### 2. Native Audio Engine (C++/JUCE)

**Purpose:** Handle real-time audio safely and with low latency.

Planned responsibilities:
- Open and manage audio devices
- Capture microphone input buffers
- Apply DSP effects (pitch, EQ, filters, etc.)
- Output processed audio to a selected playback device
- Expose configuration and metering data to the UI

Notes:
- JUCE is planned because it provides mature audio abstractions and cross-platform audio primitives (while AmarSound targets Windows first).
- Real-time audio code must avoid blocking operations (disk I/O, allocations in the audio callback, network calls).

### 3. AI Components (Python/PyTorch)

**Purpose:** Support future AI-based voice conversion.

Planned responsibilities (future milestones):
- Offline experiments for model evaluation and prototyping
- Pre/post-processing utilities for audio data
- Real-time inference service or native integration path (to be decided)

Notes:
- AI real-time conversion is **not** a completed feature.
- Python/PyTorch may be used early for research and prototyping, but real-time desktop integration will require careful performance design.
- The project should not assume a GPU is available on every user's machine.

### 4. Windows Audio Integration

**Purpose:** Connect AmarSound to Windows audio devices.

Planned responsibilities:
- Use Windows audio APIs (likely WASAPI through JUCE) for input/output
- Support microphone and speaker/headphone device selection
- Handle device changes and sample-rate/buffer-size constraints
- Explore virtual microphone routing as a future milestone

Notes:
- **Virtual microphone support is a future milestone, not a completed feature.**
- Virtual microphone delivery may require a dedicated driver or third-party integration; this needs research and careful Windows-specific implementation.

## Data Flow (Planned)

### Basic DSP Mode (first working target)

```text
Microphone -> JUCE input stream -> DSP effect chain -> output device -> speakers/headphones
                                           |
                                           +-> level meters/status -> UI
```

### Future AI Mode (concept only)

```text
Microphone -> input buffer -> preprocessing -> AI model inference -> postprocessing -> output device
                                                                      |
                                                                      +-> optional virtual microphone (future)
```

This AI path is a design target, not an implemented pipeline.

## IPC and Boundaries

Planned boundaries:
- **UI <-> Electron main**: IPC for settings, presets, and commands
- **Electron/main <-> native audio engine**: native addon or local bridge (exact approach to be decided)
- **Audio engine <-> AI runtime (future)**: isolated process/service or native inference runtime (to be decided)

Design guidelines:
- Keep the IPC surface small and well-defined.
- Validate all messages crossing process boundaries.
- Never run model inference on the UI thread.

## Key Technical Decisions (Initial)

- **Windows-first**: Focus on one platform to reduce complexity.
- **Native audio engine**: Use C++/JUCE for real-time audio responsibilities.
- **UI separated from audio**: React/Electron handles UX; native code handles audio.
- **AI is optional and phased**: Start with classic DSP effects before AI voice conversion.
- **No fake features**: Documentation and code should clearly distinguish planned vs implemented work.

## Open Questions (To Be Decided During Development)

- How will Electron communicate with the JUCE engine (Node native addon, sidecar process, or other)?
- What latency targets are realistic on typical Windows hardware?
- Which virtual microphone approach is appropriate for Windows?
- Will AI inference run in Python, ONNX Runtime, or a native C++ runtime in later phases?
- How will presets and model metadata be stored locally?
