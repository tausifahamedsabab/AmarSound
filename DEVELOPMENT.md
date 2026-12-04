# AmarSound Development Guide

This guide explains the intended development setup for AmarSound. The project is currently in the documentation/planning stage, so some steps describe the **expected** workflow once source code is added.

## Current State

- The repository contains project documentation and a **Milestone 1 desktop foundation** (Electron + React + TypeScript + Vite).
- The desktop UI launches as a Windows app shell with preview screens.
- **No real audio processing, device detection, virtual microphone, or AI conversion is implemented yet.**
- Native C++/JUCE audio engine integration has not started.

## Prerequisites (Planned)

When development begins, these tools will likely be needed on Windows:

- **Windows 10/11** (primary target platform)
- **Git** for source control
- **Node.js LTS** for the Electron/React/TypeScript frontend
- **A package manager** (npm, pnpm, or yarn; to be chosen when scaffolding starts)
- **Visual Studio 2022 Build Tools** (MSVC C++ toolchain) for native builds
- **CMake** for configuring the C++/JUCE audio engine build
- **JUCE** (installation method to be decided: vendored, submodule, or local install)
- **Python 3.10+** (optional, future AI experiments only)
- **PyTorch** (optional, future AI experiments only)

> Note: Python/PyTorch are not required for the first desktop + DSP milestones.

## Repository Setup (Today)

1. Clone the repository.
2. Read the documentation:
   - `README.md`
   - `ARCHITECTURE.md`
   - `ROADMAP.md`
   - `TECH_STACK.md`

Example:

```powershell
git clone <your-repo-url>
cd AmarSound
```

## Expected Project Structure (Planned)

The structure may change, but a likely layout is:

```text
AmarSound/
  apps/
    desktop/            # Electron + React + TypeScript UI
  audio/
    engine/             # C++/JUCE audio engine
  ai/                   # Python/PyTorch experiments (future, optional)
  docs/                 # Additional design notes
  scripts/              # Development/build scripts
  README.md
  ARCHITECTURE.md
  ROADMAP.md
  TECH_STACK.md
  DEVELOPMENT.md
  AGENTS.md
```

## Development Workflow (Planned)

### 1. Start with documentation and issues
- Confirm the task is aligned with the roadmap.
- Document assumptions and open questions before large changes.

### 2. Build in small milestones
Recommended order:
1. Desktop shell (Electron + React + TypeScript)
2. Native audio engine (C++/JUCE) with basic DSP
3. Presets and stability improvements
4. Virtual microphone research/integration (future milestone)
5. AI experiments and integration (future milestone)

### 3. Keep UI and audio responsibilities separate
- UI changes should not introduce real-time audio work in the renderer.
- Audio processing changes should be tested in the native layer.

### 4. Test manually on Windows
When the app exists, manual checks should include:
- App launches without errors
- Input/output devices can be selected
- Basic effect can be enabled/disabled
- Processed audio is audible
- App handles device disconnect/reconnect gracefully

## Local Run Instructions (Desktop Foundation)

These commands work for the current Milestone 1 desktop foundation:

```powershell
# Install dependencies (first time)
npm install

# Run the desktop app in development mode (Vite + Electron)
npm run dev

# Type-check (renderer + Electron main/preload)
npm run typecheck

# Build for production (renderer + Electron main/preload)
npm run build

# Build and launch the desktop app
npm run start
```

### Native Audio Engine (Future)

The C++/JUCE audio engine is not implemented yet. When it exists, build commands will be documented here (example placeholder):

```powershell
# cmake -S audio/engine -B build/audio
# cmake --build build/audio --config Debug
```

## AI Experiment Workflow (Future, Optional)

AI real-time conversion is a future milestone. If/when AI experiments begin:

- Keep experiments isolated under an `ai/` directory.
- Use small, local test clips for offline evaluation.
- Record hardware used, model name/version, and latency measurements.
- Do not make the core desktop app depend on Python/PyTorch for basic DSP features.

## Troubleshooting (Early Guidance)

Because the app is not built yet, most setup issues will be environment-related once scaffolding starts:

- **Node/Electron issues**: confirm Node.js LTS is installed and the package manager lockfile is intact.
- **C++ build issues**: confirm MSVC Build Tools and CMake are installed and available in PATH.
- **Audio device issues**: test with a known working microphone and output device in Windows settings first.
- **No sound / latency problems**: start with simple DSP effects and small buffer sizes only after stability is confirmed.

## Contributing Expectations

- Keep changes small and easy to review.
- Update documentation when architecture or workflow decisions change.
- Do not claim features are complete unless they are implemented and manually verified.
- Clearly label future work (especially virtual microphone and AI real-time conversion).
