# AmarSound System Test Report

Date: 2026-12-05 (local workspace session)
Project: E:\projects\AmarSound
Branch: main
HEAD at audit time: 096c406 (before this stabilization commit)

## Scope and honesty notes

- This was a **stabilization/audit milestone**. No UI redesign and no feature expansion.
- I did **not** fabricate physical audio test results.
- I did **not** run a 30-minute continuous stability session (no physical audio loop/test rig in this session).
- I did **not** claim features complete based only on UI/docs.

## Automated checks run (real)

| Check | Result | Notes |
|---|---|---|
| npm run typecheck | PASS | tsc --noEmit + tsc -p tsconfig.electron.json --noEmit |
| npm run build | PASS | Vite renderer build + Electron TS build + native engine build |
| npm run build:audio-engine | PASS | MinGW g++ build (amarsound-audio-engine.exe) |
| audio/engine/bin/dsp_test.exe | PASS | Output: dsp_test: ok (parameter clamp/gain/EQ sanity asserts) |
| Native engine smoke test (JSON commands over stdin/stdout) | PASS | status, recordStatus, recordStart (correct rejection when not running), quit responded as expected |
| AI worker smoke test (Python venv) | PASS (runtime only) | Worker responded to ping/providers; ONNX Runtime 1.32.0 detected (AzureExecutionProvider, CPUExecutionProvider) |

## Feature audit

| Feature | Status | Evidence / notes |
|---|---|---|
| Electron application shell | Implemented and tested (build/smoke) | App builds; Electron main/preload/renderer compile. No full GUI E2E automation. |
| Secure IPC baseline (contextIsolation/nodeIntegration/sandbox) | Implemented but not fully tested | BrowserWindow uses contextIsolation true, nodeIntegration false, sandbox true; preload exposes scoped API. No dedicated IPC fuzz/security test suite. |
| Native WASAPI audio engine | Implemented and tested (build/smoke) | C++ sidecar builds and responds to JSON commands. No physical device E2E in this session. |
| Microphone/output device detection | Implemented but not fully tested | WASAPI endpoint enumeration in engine; UI lists devices. No physical device hot-plug test. |
| Device selection and persistence | Implemented but not fully tested | Main-process prefs (audio-settings.json) + UI load/save/restore logic. No restart/manual GUI persistence test in this session. |
| Live microphone passthrough | Implemented but not fully tested | Engine start/stop + capture/render loop exists; command surface works. No physical mic->speaker test. |
| DSP voice effects | Implemented and tested (limited) | DSP chain exists in engine; dsp_test passes. No physical listening/clipping/latency test. |
| Virtual microphone routing | Partially implemented | Routing to a selected output device (can be VB-Cable/virtual endpoint) exists. No custom virtual mic driver. No second-app routing test performed. |
| Soundboard playback and mixing | Implemented but not fully tested | Engine commands/UI wiring exist; WAV load/play/mix in engine. No physical playback/mix test. |
| Offline AI inference (worker/runtime) | Implemented but not fully tested | Python ONNX worker exists and runs; provider detection works. No real model conversion verified. |
| Live AI voice conversion | Not implemented | No live mic inference path in native audio callback/engine. |
| Voice profiles/preset persistence | Implemented but not fully tested | JSON persistence (voice-profiles.json), CRUD/import/export handlers, UI integration, schemaVersion=1. No GUI/manual restart persistence test. |
| Audio recording and WAV export | Implemented but not fully tested | Native engine recording queue + writer thread + commands + UI/history exist. No real live recording/WAV validation from physical audio. |
| Audio diagnostics | Partially implemented | Engine reports format/counters (sampleRate/channels/bufferFrames/mode/callbackCount/underrunCount/overrunCount); diagnostics export exists. Callback duration not instrumented (no fake numbers). |
| Windows installer and portable packaging | Implemented but not fully tested | electron-builder config/scripts exist; prior session produced artifacts. No clean-machine install test in this session. |

## End-to-end audio test results (requested matrix)

| ID | Path | Result | Notes |
|---|---|---|---|
| A | Microphone -> native engine -> speaker | NOT TESTED (physical) | Requires live mic/speaker devices and human verification. |
| B | Microphone -> DSP effects -> speaker | NOT TESTED (physical) | DSP code exists; no physical listening test. |
| C | Microphone -> DSP effects -> virtual microphone -> second Windows app | NOT TESTED (physical) | Requires virtual cable + second app; no physical test performed. |
| D | Soundboard -> speaker | NOT TESTED (physical) | No physical playback test. |
| E | Soundboard -> virtual microphone | NOT TESTED (physical) | No physical routing test. |
| F | Microphone + soundboard -> virtual microphone | NOT TESTED (physical) | No physical mix routing test. |
| G | Microphone -> recording -> valid WAV output | NOT TESTED (physical) | Engine record commands exist; no real recording produced/decoded. |
| H | Processed microphone -> recording -> valid WAV output | NOT TESTED (physical) | Source option exists (mic_processed); no real recording produced/decoded. |
| I | AI model -> offline conversion -> valid converted WAV | NOT TESTED (missing real model) | No compatible RVC ONNX model + required contentvec base model installed; no auto-download performed. |
| J | AI model -> live microphone -> virtual microphone | NOT IMPLEMENTED | Live AI conversion path not implemented. |

## Stability tests (requested)

| Test | Result | Notes |
|---|---|---|
| 30-minute continuous audio run | NOT RUN | Not claimed. |
| Repeated device switching | NOT TESTED | Code path exists; no physical/session test. |
| Device disconnection/reconnection | NOT TESTED | No physical hot-plug test. |
| Repeated Start/Stop | NOT TESTED (physical audio) | Engine command surface supports start/stop. |
| Simultaneous DSP + soundboard playback | NOT TESTED (physical) | Engine mixes both; no live verification. |
| Recording while audio processing active | NOT TESTED (physical) | Implemented in engine; no live verification. |
| AI worker failure/recovery | NOT TESTED | Worker exists; no induced failure test performed. |
| App shutdown during playback/recording | NOT FULLY TESTED | Engine stop path stops recording; no GUI/manual shutdown scenario test. |
| Memory/thread/resource leak check | NOT TESTED (instrumented) | No profiler/long-run leak test. |

## Performance measurements (real / not invented)

No physical/runtime performance measurements were collected in this session.

| Metric | Value | Context |
|---|---|---|
| CPU usage | NOT MEASURED | No benchmark run |
| Memory usage | NOT MEASURED | No benchmark run |
| Audio callback duration | NOT MEASURED / not instrumented | lastCallbackMs/maxCallbackMs currently report 0 in engine (no real timing instrumentation) |
| Buffer underruns/overruns | NOT MEASURED in real run | Counters exist; no live passthrough test |
| Audio dropouts | NOT MEASURED | No live passthrough test |
| End-to-end latency | NOT MEASURED | No loopback/physical measurement |
| AI inference latency / RTF | NOT MEASURED | No real model conversion run |

## Automated testing / validation coverage (current)

- Existing: dsp_test.cpp (small C++ asserts) passes.
- Build validation: TypeScript + Vite + Electron + native engine build passes.
- Missing (not added in this pass): formal unit/integration test framework for Electron IPC/persistence and WAV decoder-based validation pipeline.

## Security & reliability audit (code inspection)

Positive findings:
- Electron window security: contextIsolation true, nodeIntegration false, sandbox true.
- Preload exposes a limited API via contextBridge.
- AI worker runs as separate process; no network code in worker.
- No model auto-download in app code.

Risks / gaps (not fixed in this pass):
- IPC handlers accept paths (file open/save/record) with limited validation beyond basic checks; typical for local desktop app but should be hardened.
- No automated tests for IPC/persistence contracts.
- Callback-duration instrumentation is missing (diagnostics fields exist but not measured).
- Exclusive mode / automatic Windows device-change notifications not implemented.

Secrets / machine-specific paths:
- No secrets committed. Repo contains normal project paths and Windows defaults; user-specific AppData paths appear only as runtime defaults (expected).

## Known bugs / limitations

- Live AI voice conversion not implemented.
- Real AI model conversion not verified on this machine (no model/base models installed).
- No custom virtual microphone driver (requires external virtual device).
- No exclusive WASAPI mode; no sample-rate/buffer UI apply.
- Callback timing not instrumented (cannot claim latency numbers).
- No physical end-to-end audio validation performed in this session.

## Recommended next actions

1. Install a legally verified RVC model + contentvec base model and run/record a real offline WAV conversion (independent WAV decode check).
2. Perform physical audio matrix tests (A-H) with real mic/headphones/virtual cable and log hardware + sample rate + buffer.
3. Add callback timing instrumentation (QPC) and real underrun/dropout counters in engine.
4. Add automated tests for profile/settings sanitization and IPC persistence handlers.
5. Run clean-machine installer smoke test.

## Final status

Stabilization audit completed with honest limits. Builds/tests that exist pass; physical audio and 30-minute stability tests were not run and are not claimed.

## Beta readiness additions (this milestone)

- Added first-run setup card in Dashboard (device/setup guidance + default passthrough test button; no fake test result).
- Added local settings backup/restore (JSON) for audio settings, voice profiles, soundboard metadata, recording history, AI model references.
- Added local feedback report save (JSON, no automatic upload) and diagnostics copy/export.
- Added beta docs: BETA_TESTING_GUIDE.md, RELEASE_NOTES.md; README updated.

Validation (real):
- npm run typecheck PASS
- npm run test PASS (typecheck + dsp_test)
- npm run build PASS
- Installer build: NOT rerun in this turn (previously built artifacts exist in release/; clean-machine install not verified)

Remaining blockers/limits unchanged:
- Live AI voice conversion not implemented.
- Real offline AI model conversion not verified.
- No custom virtual mic driver.
- Exclusive mode / callback timing instrumentation not implemented.
- Physical audio matrix and 30-minute stability not run.

## Continuation audit (this turn)

- Inspected git status (clean before changes), git history, and SYSTEM_TEST_REPORT.md.
- Re-ran automated validation: `npm run test` PASS (typecheck + dsp_test).
- Confirmed Windows packaging config exists (electron-builder) and installer/portable artifacts were previously built (`release/AmarSound-Setup-0.1.0-win-x64.exe`, `release/AmarSound-0.1.0-win-x64-portable.exe`). No clean-machine install test performed.
- Small beta hardening fix: backup restore now validates backup content types before writing known JSON files.
- No new physical hardware tests performed. No AI model conversion verified.
