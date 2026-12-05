# AmarSound Beta Testing Guide (Windows)

## Beta status (honest)
This is a **beta candidate** for Windows x64. Some features are implemented but not fully physically tested. Live AI microphone conversion is **not implemented**.

## Before testing
- Use Windows 10/11 x64.
- Use headphones for passthrough tests (feedback risk).
- Optional for virtual-mic routing: install a virtual audio device (e.g. VB-Cable) manually.
- Do not use unlicensed/copyrighted AI voice models.

## Install
- Installer: `release/AmarSound-Setup-0.1.0-win-x64.exe`
- Portable: `release/AmarSound-0.1.0-win-x64-portable.exe`
- Clean-machine install was **not** verified in this workspace session.

## First-run setup
1. Open AmarSound.
2. In the setup card (or Audio Settings), select microphone and output device.
3. Click **Test passthrough (default devices)** or start/stop passthrough in Audio Settings.
4. If using virtual routing, select the virtual device as output (external driver required).
5. Mark setup complete.

## What to test
- Device selection and refresh
- Mic passthrough start/stop
- DSP effects on/off and sliders
- Soundboard import/play/stop/mix
- Voice profiles save/apply/export/import
- Recording start/pause/resume/stop and WAV output
- Backup export/restore
- Diagnostics export and feedback report save

## If something fails
- Use **Restart engine** in Audio Settings.
- Export diagnostics (JSON) and save a local feedback report.
- Include exact steps, device names, and whether passthrough/recording was active.

## Known limitations
- No custom virtual microphone driver bundled.
- Live AI voice conversion not implemented.
- Offline AI conversion requires manual Python/ONNX/model setup and was not verified with a real model on this machine.
- Exclusive WASAPI mode / manual sample-rate-buffer apply not implemented.
- Physical end-to-end audio and 30-minute stability tests not completed in this session.
