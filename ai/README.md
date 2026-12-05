# AmarSound AI (Offline Voice Conversion)

This folder contains the **offline AI voice-conversion worker** used by AmarSound.

## Status (honest)

- A Python worker (inference_worker.py) runs as a separate process (never inside the native audio callback).
- It uses **ONNX Runtime (Python)** when installed and can run **offline file-to-file** inference.
- **Real voice conversion adapter implemented:** RVC v2 ONNX synthesizer (vc_v2_onnx).
  - Pipeline: HuBERT/ContentVec content features + F0 extraction + RVC neural synthesizer.
  - This is **not** a DSP pitch-shift effect.
- **No AI model is bundled or downloaded by AmarSound.**
- **Live microphone real-time AI conversion is NOT wired into the native WASAPI audio callback in this build.**
- If ONNX Runtime/model/base models are missing or incompatible, the worker returns clear errors (no fake processing).

## Selected model / adapter (verified target)

**Adapter:** RVC v2 ONNX voice model (synthesizer)  
**Official source (code/export format):** https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI  
**Code license (RVC project):** MIT (see RVC repository LICENSE)  
**What you import into AmarSound:** a **voice model exported to ONNX** (.onnx) that you have rights to use.

### Base models required for RVC adapter (manual download)

The RVC adapter needs base feature models (not bundled):

1. **Content encoder (required):** contentvec.onnx (or hubert_base.onnx)
   - Source: export from official RVC / HuBERT assets (MIT-licensed upstream components used by RVC project). 
   - Recommended official reference: RVC project ssets/hubert/hubert_base.pt (MIT) and export to ONNX, or obtain an ONNX export from a trusted source that matches the MIT-licensed upstream.
2. **RMVPE F0 model (optional but recommended):** mvpe.onnx
   - Source: RVC project RMVPE asset (MIT in RVC project). If missing, AmarSound falls back to a built-in autocorrelation F0 estimator (lower quality).

Place base models in one of these locations:
- i/models/base/ (repo-local, preferred for dev)
- the same folder as the imported voice .onnx
- %APPDATA%/AmarSound/ai-base-models/ (user data; use the "Open base-models folder" button)

## Licenses / rights (important)

- **RVC code:** MIT (RVC-Project). https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI
- **HuBERT / ContentVec base:** upstream MIT-licensed model used by RVC ecosystem (verify the exact file you download). Do not assume redistribution rights beyond the license.
- **RMVPE:** distributed via RVC project (MIT). Verify the exact file you download.
- **Voice model weights (.onnx you import):** license/rights depend on the model's creator. You must verify before use.
- **Do not use copyrighted, unauthorized, or impersonation voice models.** For identifiable real-person voices, obtain explicit permission.
- AmarSound does **not** download or bundle model weights.

## Manual setup (Windows)

1. Install Python 3.11+ (tested with Python 3.14 in this workspace) or use the repo venv.
2. Create venv and install dependencies:

`powershell
cd E:\projects\AmarSound
py -3.14 -m venv ai\.venv
.\ai\.venv\Scripts\python.exe -m pip install --upgrade pip
.\ai\.venv\Scripts\python.exe -m pip install -r ai\requirements.txt
`

3. (Manual, user action) Download/place base models:
   - Put contentvec.onnx (or hubert_base.onnx) into i/models/base/
   - Optionally put mvpe.onnx into i/models/base/
4. (Manual, user action) Obtain or export a compatible **RVC v2 ONNX voice model** you have rights to use.
5. Run AmarSound, open **AI Voices**, import the voice .onnx, load it, then use **Offline voice conversion (WAV file)**.

## Reproducible runtime notes

- Baseline runtime: onnxruntime CPU (installed via i/requirements.txt).
- GPU providers are only used if the installed ONNX Runtime build exposes them; CPU fallback remains.
- The Electron app prefers i/.venv/Scripts/python.exe automatically when present.
- You can override Python with AMARSOUND_PYTHON env var.
- You can override base model folder with AMARSOUND_AI_BASE_MODELS_DIR.

## How to verify a real conversion (manual)

1. Load a compatible RVC ONNX voice model (status shows adapter vc_v2_onnx).
2. Choose a source WAV (16-bit PCM or 32-bit float WAV, mono/stereo).
3. Choose an output WAV path (must be different from source).
4. Click **Convert WAV (offline)**.
5. Confirm:
   - output WAV exists and plays
   - output is not identical to input
   - duration/sample rate are reported
   - conversion time / RTF are shown
6. For offline proof, disconnect network after models/runtime are installed and rerun conversion.

## Limitations

- Offline file conversion only (no live mic AI conversion).
- RVC adapter quality depends on the imported voice model and base models.
- Long files are processed in one pass (may use high memory for very long inputs).
- Generic ONNX adapter exists only as an experimental fallback and is **not** verified voice conversion.
