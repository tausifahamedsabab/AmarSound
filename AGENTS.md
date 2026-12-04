# AGENTS.md — Guidance for AI Coding Agents

This file provides instructions for future AI coding agents working in the AmarSound repository.

## Project Context

- **Product name:** AmarSound (use this name consistently)
- **Project type:** Windows desktop voice changer (early planning stage)
- **Current state:** Documentation only. There is no application source code yet.
- **Primary goal:** Build a real, working Windows voice changer step by step.

## Read First

Before making changes, read:
- `README.md`
- `ARCHITECTURE.md`
- `ROADMAP.md`
- `TECH_STACK.md`
- `DEVELOPMENT.md`

If code is added later, also inspect the relevant module README/config files before editing.

## Core Rules

1. **Do not fake features.** Never claim or imply that audio processing, virtual microphone routing, or AI real-time conversion works unless it is actually implemented and verified.
2. **Be explicit about project status.** Virtual microphone support and AI real-time conversion are future milestones, not completed features.
3. **Keep changes small and verifiable.** Prefer incremental commits/changes that can be tested.
4. **Preserve separation of concerns.** UI (Electron/React) must not perform real-time audio DSP. Real-time audio belongs in the native C++/JUCE engine.
5. **Windows-first.** Do not add cross-platform complexity unless requested.
6. **Do not install large dependencies or download models without asking.** Especially PyTorch models or large binaries.
7. **Do not overwrite user work.** Treat unfamiliar files/changes as potential user work; inspect before modifying or deleting.

## Architecture Boundaries (Intended)

- `apps/desktop/` (planned): Electron + React + TypeScript UI
- `audio/engine/` (planned): C++/JUCE real-time audio engine
- `ai/` (planned, optional): Python/PyTorch experiments and prototypes

When implementing:
- Keep IPC contracts typed and minimal.
- Avoid blocking calls on the audio thread.
- Avoid running AI inference on the UI thread.

## Implementation Priorities

Follow the roadmap order unless the user asks otherwise:

1. Project scaffold and documentation
2. Desktop shell (Electron + React + TypeScript)
3. Native audio engine MVP (device I/O + basic DSP)
4. Stability and presets
5. Virtual microphone integration (future milestone)
6. AI voice conversion experiments/integration (future milestone)

## Coding and Documentation Standards

- Use clear, beginner-friendly language in docs.
- Prefer simple, maintainable solutions over clever abstractions.
- Update documentation when decisions or workflows change.
- When adding commands/scripts, make sure they actually work on Windows.
- Include manual verification steps in PR/hand-off notes when relevant.

## Safety and Quality Checks

Before finishing a task:
- Confirm file paths and commands are correct for Windows.
- Run relevant tests/builds if they exist (and report if none exist).
- Do not hide limitations; state what was not tested.
- If a requested change would require a risky assumption (driver install, model download, system audio routing), explain the risk and ask for confirmation.

## Good First Tasks (When Code Exists)

- Create the Electron + React + TypeScript scaffold
- Add a basic UI layout with placeholder controls
- Set up a JUCE/CMake native audio skeleton
- Implement device enumeration and a simple gain/passthrough effect

## What to Avoid

- Do not generate a full "finished" app in one pass.
- Do not add fake demo audio features that only simulate behavior.
- Do not hardcode secrets or machine-specific paths.
- Do not introduce unnecessary services, cloud dependencies, or complex frameworks.