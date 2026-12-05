# AmarSound Release Notes (Beta Candidate)

Version: 0.1.0 (Windows x64 beta candidate)
Date: 2026-12-05

## Included in this build
- Electron + React desktop app with native WASAPI audio engine sidecar
- Device selection (input/output/monitor), basic diagnostics, restart/export diagnostics
- Real-time DSP voice effects (native engine)
- Soundboard (WAV) playback/mixing
- Voice profiles (local persistence, import/export)
- Native recording to WAV (engine tap) with local history metadata
- Offline AI worker/adapter scaffold for RVC ONNX (manual setup; no model bundled)
- Windows installer/portable packaging config

## Beta-readiness additions
- First-run setup card (device/setup guidance + passthrough test)
- Settings backup/restore (local JSON)
- Local feedback report save (no automatic upload)
- Diagnostics copy/export

## Known limitations (important)
- Live AI microphone conversion: NOT implemented.
- Offline AI real-model conversion: NOT verified on this machine.
- No custom virtual microphone driver bundled (use external virtual audio device).
- WASAPI shared mode only; exclusive mode not implemented.
- Callback-duration latency not instrumented.
- Clean-machine install and physical audio matrix tests not fully performed.

## Security/Privacy
- No automatic upload of feedback/diagnostics.
- No AI model auto-download.
- No secrets bundled.
