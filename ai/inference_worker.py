#!/usr/bin/env python3
"""
AmarSound offline AI voice-conversion worker.

Runs as a separate process (never inside the native audio callback).
Uses ONNX Runtime when available (CPU fallback; detects available providers).
Supports offline file-to-file voice conversion for verified model adapters.

Protocol (JSON lines over stdin/stdout):
  {"id":"1","cmd":"ping"}
  {"id":"2","cmd":"providers"}
  {"id":"3","cmd":"load_model","model_path":"C:/path/model.onnx","preferred_provider":"CPUExecutionProvider","base_models_dir":"C:/path/base"}
  {"id":"4","cmd":"infer_wav","input_wav":"in.wav","output_wav":"out.wav"}
  {"id":"5","cmd":"convert_wav","input_wav":"in.wav","output_wav":"out.wav","pitch_shift":0,"f0_method":"rmvpe"}
  {"id":"6","cmd":"model_info"}
  {"id":"7","cmd":"unload_model"}
  {"id":"8","cmd":"quit"}

Safety / honesty:
- No model downloads.
- No fake conversion success.
- Reports clear errors for missing/incompatible models.
"""

import json
import math
import os
import struct
import sys
import time
import traceback
import wave

SAMPLE_RATE_16K = 16000

def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()

def read_wav_mono(path):
    """Read WAV (PCM16/PCM32-float) and return (sr, mono_float_list)."""
    with wave.open(path, 'rb') as wf:
        ch = wf.getnchannels()
        sw = wf.getsampwidth()
        sr = wf.getframerate()
        n = wf.getnframes()
        raw = wf.readframes(n)
    if ch < 1 or ch > 2:
        raise ValueError('Only mono/stereo WAV supported.')
    if sw == 2:
        import array
        a = array.array('h'); a.frombytes(raw[:len(raw) - (len(raw) % 2)])
        samples = [x / 32768.0 for x in a]
    elif sw == 4:
        import array
        a = array.array('f'); a.frombytes(raw[:len(raw) - (len(raw) % 4)])
        samples = list(a)
    else:
        raise ValueError(f'Unsupported WAV sample width {sw*8}-bit. Use 16-bit PCM or 32-bit float WAV.')
    if ch == 2:
        mono = [0.5 * (samples[i] + samples[i+1]) for i in range(0, len(samples)-1, 2)]
    else:
        mono = samples
    return sr, mono

def write_wav_mono16(path, sr, mono_samples):
    import array
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    clipped = [max(-1.0, min(1.0, float(x))) for x in mono_samples]
    a = array.array('h', [int(round(x * 32767.0)) for x in clipped])
    pcm = a.tobytes()
    with wave.open(path, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sr))
        wf.writeframes(pcm)

def resample_linear(samples, src_sr, dst_sr):
    if src_sr == dst_sr:
        return list(samples)
    if not samples:
        return []
    ratio = dst_sr / float(src_sr)
    n_out = max(1, int(round(len(samples) * ratio)))
    out = []
    for i in range(n_out):
        src_pos = i / ratio
        i0 = int(math.floor(src_pos))
        i1 = min(i0 + 1, len(samples) - 1)
        frac = src_pos - i0
        out.append((1.0 - frac) * samples[i0] + frac * samples[i1])
    return out

def normalize_peak(samples, target=0.95):
    if not samples:
        return samples
    peak = max(abs(x) for x in samples)
    if peak <= 1e-8:
        return samples
    if peak > target:
        s = target / peak
        return [x * s for x in samples]
    return samples

def try_import_ort():
    try:
        import onnxruntime as ort  # type: ignore
        return ort, None
    except Exception as e:
        return None, str(e)

def pick_provider(available, preferred):
    if preferred and preferred in available:
        return preferred
    for p in ['CUDAExecutionProvider', 'DmlExecutionProvider', 'ROCMExecutionProvider', 'CoreMLExecutionProvider', 'CPUExecutionProvider']:
        if p in available:
            return p
    return available[0] if available else 'CPUExecutionProvider'

def make_session(ort, model_path, provider):
    sess_opts = ort.SessionOptions()
    sess_opts.intra_op_num_threads = max(1, min(8, os.cpu_count() or 1))
    sess_opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    providers = [provider, 'CPUExecutionProvider'] if provider != 'CPUExecutionProvider' else ['CPUExecutionProvider']
    return ort.InferenceSession(model_path, sess_options=sess_opts, providers=providers)

def tensor_info(inp):
    return {'name': inp.name, 'shape': inp.shape, 'type': inp.type}

def f0_autocorr_pyinn(samples, sr, frame_period_ms=10.0, f0_min=50.0, f0_max=1100.0):
    """Simple autocorrelation F0 estimator (fallback). Returns f0 array (Hz) per frame."""
    import numpy as np
    x = np.asarray(samples, dtype=np.float32)
    if x.size == 0:
        return np.zeros((0,), dtype=np.float32)
    hop = max(1, int(sr * frame_period_ms / 1000.0))
    win = max(hop * 2, int(sr * 0.04))
    # normalize
    if np.max(np.abs(x)) > 1e-6:
        x = x / (np.max(np.abs(x)) + 1e-8)
    n_frames = max(1, int(math.ceil(len(x) / hop)))
    f0 = np.zeros((n_frames,), dtype=np.float32)
    min_lag = int(sr / f0_max)
    max_lag = min(int(sr / f0_min), win - 1)
    for i in range(n_frames):
        start = i * hop
        seg = np.zeros((win,), dtype=np.float32)
        chunk = x[start:start+win]
        seg[:len(chunk)] = chunk
        seg = seg - np.mean(seg)
        energy = float(np.dot(seg, seg))
        if energy < 1e-4:
            f0[i] = 0.0
            continue
        # autocorrelation via FFT
        nfft = 1
        while nfft < win * 2:
            nfft *= 2
        spec = np.fft.rfft(seg, n=nfft)
        ac = np.fft.irfft(spec * np.conj(spec), n=nfft)[:win]
        ac0 = ac[0] if ac[0] != 0 else 1.0
        acn = ac / ac0
        region = acn[min_lag:max_lag+1]
        if region.size == 0:
            f0[i] = 0.0
            continue
        k = int(np.argmax(region)) + min_lag
        # parabolic refine
        if 0 < k < len(acn)-1:
            denom = (acn[k-1] - 2*acn[k] + acn[k+1])
            delta = 0.5*(acn[k-1]-acn[k+1])/denom if abs(denom) > 1e-12 else 0.0
            kf = k + delta
        else:
            kf = float(k)
        val = float(acn[k])
        if val < 0.35:
            f0[i] = 0.0
        else:
            f0[i] = float(sr / kf) if kf > 0 else 0.0
    return f0

def hz_to_mel(f0_hz):
    # RVC uses mel scale for coarse pitch bins (0-255) in some implementations.
    # We'll use the common formula.
    import numpy as np
    f0 = np.asarray(f0_hz, dtype=np.float32)
    f0_mel = 1127.0 * np.log(1.0 + f0 / 700.0)
    f0_mel[f0 <= 0] = 0
    return f0_mel

def f0_to_coarse(f0_hz, f0_mel_min=1127*math.log(1+50/700), f0_mel_max=1127*math.log(1+1100/700)):
    import numpy as np
    f0 = np.asarray(f0_hz, dtype=np.float32)
    f0_mel = hz_to_mel(f0)
    # map to 1..255, 0 for unvoiced
    coarse = np.zeros_like(f0_mel)
    voiced = f0_mel > 0
    if np.any(voiced):
        mel = f0_mel[voiced]
        mel = np.clip(mel, f0_mel_min, f0_mel_max)
        c = (mel - f0_mel_min) / (f0_mel_max - f0_mel_min) * 254.0 + 1.0
        coarse[voiced] = np.round(c)
    return coarse.astype(np.int64)

class RvcOnnxAdapter:
    """Adapter for RVC v2 ONNX synthesizer voice models (real voice conversion).

    Expected model: an RVC v2 synthesizer exported to ONNX.
    Requires a content encoder ONNX (HuBERT/ContentVec) for features.
    F0: uses rmvpe.onnx if available, else falls back to numpy autocorrelation.

    This is a real voice-conversion pipeline (content features + F0 + neural synthesizer),
    not a pitch-shift effect.
    """
    name = 'rvc_v2_onnx'
    description = 'RVC v2 ONNX synthesizer (voice conversion)'

    def __init__(self, ort, provider, voice_path, base_models_dir=None):
        self.ort = ort
        self.provider = provider
        self.voice_path = voice_path
        self.base_models_dir = base_models_dir
        self.voice_sess = None
        self.content_sess = None
        self.rmvpe_sess = None
        self.voice_sr = 40000
        self.input_names = []
        self.output_names = []
        self.content_input = None
        self.content_output = None
        self._load()

    def _find_base(self, *names):
        candidates = []
        if self.base_models_dir:
            for n in names:
                candidates.append(os.path.join(self.base_models_dir, n))
        # also look next to voice model
        vdir = os.path.dirname(self.voice_path)
        for n in names:
            candidates.append(os.path.join(vdir, n))
            candidates.append(os.path.join(vdir, 'base', n))
        # app ai/models/base
        app_base = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'models', 'base')
        for n in names:
            candidates.append(os.path.join(app_base, n))
        for p in candidates:
            if os.path.exists(p):
                return p
        return None

    def _load(self):
        self.voice_sess = make_session(self.ort, self.voice_path, self.provider)
        ins = self.voice_sess.get_inputs()
        outs = self.voice_sess.get_outputs()
        self.input_names = [i.name for i in ins]
        self.output_names = [o.name for o in outs]
        # detect sample rate from metadata or filename
        meta = {}
        try:
            meta = self.voice_sess.get_modelmeta().custom_metadata_map or {}
        except Exception:
            meta = {}
        sr = None
        for k in ('sample_rate', 'sr', 'sampling_rate'):
            if k in meta:
                try: sr = int(float(meta[k])); break
                except Exception: pass
        if not sr:
            # heuristic from filename
            lp = os.path.basename(self.voice_path).lower()
            for cand in (48000, 40000, 32000):
                if str(cand) in lp or f'{cand//1000}k' in lp:
                    sr = cand; break
        self.voice_sr = sr or 40000

        # load content encoder (required)
        content_path = self._find_base('contentvec.onnx', 'hubert_base.onnx', 'content_encoder.onnx')
        if content_path:
            self.content_sess = make_session(self.ort, content_path, self.provider)
            cins = self.content_sess.get_inputs()
            couts = self.content_sess.get_outputs()
            self.content_input = cins[0].name if cins else None
            # prefer last_hidden_state / output with 3 dims
            self.content_output = couts[-1].name if couts else None
            for o in couts:
                if 'hidden' in o.name.lower() or len(getattr(o, 'shape', []) or []) == 3:
                    self.content_output = o.name
                    break
        # optional rmvpe
        rmvpe_path = self._find_base('rmvpe.onnx')
        if rmvpe_path:
            try:
                self.rmvpe_sess = make_session(self.ort, rmvpe_path, self.provider)
            except Exception:
                self.rmvpe_sess = None

    def info(self):
        return {
            'adapter': self.name,
            'adapterDescription': self.description,
            'voiceModel': self.voice_path,
            'voiceSampleRate': self.voice_sr,
            'inputs': [tensor_info(i) for i in self.voice_sess.get_inputs()],
            'outputs': [tensor_info(o) for o in self.voice_sess.get_outputs()],
            'contentEncoderLoaded': self.content_sess is not None,
            'rmvpeLoaded': self.rmvpe_sess is not None,
            'f0Method': 'autocorrelation-fallback (builtin)' + ('; rmvpe.onnx detected but RMVPE inference not yet wired in this build' if self.rmvpe_sess else '') ,
            'notes': 'Real RVC v2 ONNX voice conversion. Requires contentvec.onnx base model. rmvpe.onnx optional for better F0.'
        }

    def _extract_content(self, audio16k):
        import numpy as np
        if not self.content_sess:
            raise ValueError(
                'RVC content encoder (contentvec.onnx or hubert_base.onnx) not found. '
                'Download the MIT-licensed base model manually and place it in ai/models/base/ or next to the voice model. '
                'See ai/README.md for exact steps.')
        x = np.asarray(audio16k, dtype=np.float32).reshape(1, -1)
        # Some hubert exports take 'source' or 'input_values'
        inp_name = self.content_input
        feed = {inp_name: x}
        # handle models expecting attention mask etc.
        for inp in self.content_sess.get_inputs():
            if inp.name == inp_name:
                continue
            shape = inp.shape
            if 'mask' in inp.name.lower():
                feed[inp.name] = np.ones((1, x.shape[1]), dtype=np.int64)
        out = self.content_sess.run([self.content_output], feed)[0]
        feats = np.asarray(out, dtype=np.float32)
        # expect [1, T, C] or [1, C, T]
        if feats.ndim == 3:
            # if [1, C, T] convert to [1, T, C]
            if feats.shape[1] in (256, 768, 1024) and feats.shape[2] not in (256, 768, 1024):
                feats = np.transpose(feats, (0, 2, 1))
        elif feats.ndim == 2:
            feats = feats[None, :, :]
        else:
            raise ValueError(f'Unexpected content encoder output shape: {feats.shape}')
        return feats  # [1, T, C]

    def _extract_f0(self, audio16k, sr=16000, f0_up_key=0):
        import numpy as np
        # 20ms hop ~= 50fps, matches HuBERT/ContentVec frame rate
        f0 = f0_autocorr_pyinn(audio16k, sr, frame_period_ms=20.0)
        # apply pitch shift
        if f0_up_key != 0:
            scale = 2 ** (float(f0_up_key) / 12.0)
            voiced = f0 > 0
            f0 = f0.copy()
            f0[voiced] = f0[voiced] * scale
        return f0.astype(np.float32)

    def convert(self, input_wav, output_wav, pitch_shift=0, f0_method='auto'):
        import numpy as np
        t0 = time.perf_counter()
        sr_in, mono = read_wav_mono(input_wav)
        if len(mono) < sr_in * 0.1:
            raise ValueError('Input audio is too short (minimum ~0.1s).')
        audio16k = resample_linear(mono, sr_in, SAMPLE_RATE_16K)

        # Extract content features (real VC: linguistic content)
        feats = self._extract_content(audio16k)  # [1, T, C]
        n_frames = feats.shape[1]

        # F0 extraction at 16k with 10ms hop to match content frame rate roughly
        f0 = self._extract_f0(audio16k, SAMPLE_RATE_16K, f0_up_key=pitch_shift)
        # align F0 length to feats length
        if len(f0) < n_frames:
            f0 = np.pad(f0, (0, n_frames - len(f0)))
        elif len(f0) > n_frames:
            f0 = f0[:n_frames]
        f0 = f0.astype(np.float32)
        pitch = f0_to_coarse(f0)
        pitchf = f0.astype(np.float32)

        # Build synthesizer inputs based on inspected signature
        feats = feats.astype(np.float32)
        # Detect expected layout from model input shape
        phone_meta = None
        for inp in self.voice_sess.get_inputs():
            if inp.name.lower() in ('phone', 'feats', 'features'):
                phone_meta = inp; break
        if phone_meta is None and self.voice_sess.get_inputs():
            # guess: largest 3D float input is phone
            for inp in self.voice_sess.get_inputs():
                sh = inp.shape
                if isinstance(sh, list) and len(sh) == 3 and 'float' in (inp.type or '').lower():
                    phone_meta = inp; break
        if phone_meta is not None:
            sh = phone_meta.shape
            # if model expects [B, C, T] (C=256/768/1024 in dim 1) but we have [B,T,C]
            if len(sh) == 3 and isinstance(sh[1], int) and sh[1] in (192,256,768,1024) and feats.shape[2] == sh[1] and feats.shape[1] != sh[1]:
                # our feats is [1,T,C] but model wants [1,C,T]
                feats = np.transpose(feats, (0,2,1))
            elif len(sh) == 3 and isinstance(sh[2], int) and sh[2] in (192,256,768,1024) and feats.shape[1] == sh[2]:
                # model wants [1,T,C] but we have [1,C,T]
                feats = np.transpose(feats, (0,2,1))
        # After possible transpose, make sure n_frames matches last/second dim
        if feats.ndim == 3:
            # determine frame dim: the one that matches n_frames
            if feats.shape[1] == n_frames:
                frame_axis = 1
            elif feats.shape[2] == n_frames:
                frame_axis = 2
            else:
                # adjust n_frames to match feats
                frame_axis = 1 if feats.shape[1] != feats.shape[2] else 1
                n_frames = int(feats.shape[frame_axis])
                # realign f0/pitch to n_frames
                if len(f0) < n_frames:
                    f0 = np.pad(f0, (0, n_frames - len(f0)))
                    pitch = np.pad(pitch, (0, n_frames - len(pitch)))
                    pitchf = np.pad(pitchf, (0, n_frames - len(pitchf)))
                elif len(f0) > n_frames:
                    f0 = f0[:n_frames]; pitch = pitch[:n_frames]; pitchf = pitchf[:n_frames]
        phone_lengths = np.array([n_frames], dtype=np.int64)
        # ensure lengths match final n_frames
        phone_lengths = np.array([n_frames], dtype=np.int64)
        pitch = np.asarray(pitch).reshape(-1)[:n_frames]
        pitchf = np.asarray(pitchf).reshape(-1)[:n_frames]
        if len(pitch) < n_frames: pitch = np.pad(pitch, (0, n_frames-len(pitch)))
        if len(pitchf) < n_frames: pitchf = np.pad(pitchf, (0, n_frames-len(pitchf)))
        pitch = pitch.reshape(1, -1).astype(np.int64)
        pitchf = pitchf.reshape(1, -1).astype(np.float32)
        ds = np.array([0], dtype=np.int64)
        rnd = np.random.randn(1, 192, n_frames).astype(np.float32) * 0.66666

        # Map by common RVC names
        feed = {}
        name_map = {n.lower(): n for n in self.input_names}
        def put(candidates, value):
            for c in candidates:
                if c in name_map:
                    feed[name_map[c]] = value
                    return True
                if c in self.input_names:
                    feed[c] = value
                    return True
            return False

        put(['phone', 'feats', 'features'], feats)
        put(['phone_lengths', 'p_len', 'lengths'], phone_lengths)
        put(['pitch'], pitch)
        put(['pitchf', 'f0', 'pitch_f'], pitchf)
        put(['ds', 'sid', 'speaker', 'speaker_id'], ds)
        put(['rnd', 'noise'], rnd)

        # Fallback: if names unknown, try positional by shape heuristics
        if len(feed) < len(self.input_names):
            remaining = [n for n in self.input_names if n not in feed]
            for n in remaining:
                # find input meta
                meta = next((i for i in self.voice_sess.get_inputs() if i.name == n), None)
                if meta is None: continue
                t = (meta.type or '').lower()
                shape = meta.shape
                if 'int64' in t and (shape == [1] or shape == [1, 1]):
                    feed[n] = ds
                elif 'int64' in t:
                    feed[n] = pitch
                elif len(shape) == 3 and shape[1] == 192:
                    feed[n] = rnd
                elif len(shape) == 3:
                    feed[n] = feats
                elif len(shape) == 2:
                    feed[n] = pitchf
                elif len(shape) == 1:
                    feed[n] = phone_lengths

        if len(feed) != len(self.input_names):
            missing = [n for n in self.input_names if n not in feed]
            raise ValueError(f'RVC model input mapping failed. Missing inputs: {missing}. Model inputs: {[tensor_info(i) for i in self.voice_sess.get_inputs()]}')

        audio_out = self.voice_sess.run([self.output_names[0]], feed)[0]
        audio_out = np.asarray(audio_out, dtype=np.float32).flatten()

        # postprocess
        peak = float(np.max(np.abs(audio_out))) if audio_out.size else 0.0
        if peak > 1.0:
            audio_out = audio_out / (peak + 1e-6) * 0.99

        out_sr = int(self.voice_sr)
        write_wav_mono16(output_wav, out_sr, audio_out.tolist())
        t1 = time.perf_counter()

        in_dur = len(mono) / float(sr_in) if sr_in else 0.0
        out_dur = float(audio_out.size) / float(out_sr) if out_sr else 0.0
        elapsed_ms = (t1 - t0) * 1000.0
        rtf = (elapsed_ms / 1000.0) / in_dur if in_dur > 0 else None
        return {
            'ok': True,
            'adapter': self.name,
            'provider': self.provider,
            'inputWav': input_wav,
            'outputWav': output_wav,
            'inputSampleRate': sr_in,
            'outputSampleRate': out_sr,
            'inputDurationSec': in_dur,
            'outputDurationSec': out_dur,
            'elapsedMs': elapsed_ms,
            'rtf': rtf,
            'f0Method': 'autocorrelation-fallback (builtin)' + ('; rmvpe.onnx present' if self.rmvpe_sess else ''),
            'contentEncoderUsed': True,
            'pitchShiftSemitones': pitch_shift,
            'note': 'Real RVC neural voice conversion (content+F0+synthesizer). Not a DSP pitch effect.'
        }

class GenericOnnxAdapter:
    """Generic single-tensor ONNX adapter (experimental).

    NOT verified as voice conversion. Only works for models that accept a single
    audio tensor and return a single audio tensor. Kept for experimentation.
    """
    name = 'generic_onnx'
    description = 'Generic ONNX audio tensor (experimental; not verified voice conversion)'

    def __init__(self, ort, provider, model_path):
        self.ort = ort
        self.provider = provider
        self.model_path = model_path
        self.session = make_session(ort, model_path, provider)
        ins = self.session.get_inputs()
        outs = self.session.get_outputs()
        self.input_name = ins[0].name if ins else None
        self.output_name = outs[0].name if outs else None

    def info(self):
        return {
            'adapter': self.name,
            'adapterDescription': self.description,
            'modelPath': self.model_path,
            'inputs': [tensor_info(i) for i in self.session.get_inputs()],
            'outputs': [tensor_info(o) for o in self.session.get_outputs()],
            'warning': 'Generic adapter: not a verified voice-conversion pipeline. Output may be unusable for incompatible models.'
        }

    def convert(self, input_wav, output_wav, pitch_shift=0, f0_method='auto'):
        import numpy as np
        sr, mono = read_wav_mono(input_wav)
        audio = np.asarray(mono, dtype=np.float32)
        attempts = [audio.reshape(1, 1, -1), audio.reshape(1, -1), audio.reshape(-1)]
        last_err = None
        t0 = time.perf_counter()
        out = None
        for tensor in attempts:
            try:
                out = self.session.run([self.output_name], {self.input_name: tensor})[0]
                break
            except Exception as e:
                last_err = e
        t1 = time.perf_counter()
        if out is None:
            raise ValueError(f'Model input/output incompatible with generic audio tensor shapes: {last_err}')
        out = np.asarray(out).astype(np.float32).flatten()
        peak = float(np.max(np.abs(out))) if out.size else 0.0
        if peak > 1.5:
            out = out / peak
        if output_wav:
            write_wav_mono16(output_wav, sr, out.tolist())
        elapsed_ms = (t1 - t0) * 1000.0
        audio_sec = len(mono) / float(sr) if sr else 0.0
        rtf = (elapsed_ms / 1000.0) / audio_sec if audio_sec > 0 else None
        return {
            'ok': True,
            'adapter': self.name,
            'provider': self.provider,
            'inputWav': input_wav,
            'outputWav': output_wav,
            'inputSampleRate': sr,
            'outputSampleRate': sr,
            'inputDurationSec': audio_sec,
            'outputDurationSec': float(out.size) / float(sr) if sr else 0.0,
            'elapsedMs': elapsed_ms,
            'rtf': rtf,
            'note': 'Generic tensor inference (experimental). This is NOT verified voice conversion.'
        }

def detect_adapter(session):
    names = {i.name.lower() for i in session.get_inputs()}
    rvc_markers = {'phone', 'phone_lengths', 'pitch', 'pitchf'}
    if len(rvc_markers.intersection(names)) >= 3:
        return 'rvc_v2_onnx'
    # also accept feats naming
    if 'feats' in names and ('pitch' in names or 'pitchf' in names):
        return 'rvc_v2_onnx'
    return 'generic_onnx'

class Worker:
    def __init__(self):
        self.ort = None
        self.ort_error = None
        self.adapter = None
        self.model_path = None
        self.provider = None
        self.base_models_dir = None

    def ensure_ort(self):
        if self.ort is None and self.ort_error is None:
            self.ort, self.ort_error = try_import_ort()
        return self.ort

    def cmd_providers(self):
        ort = self.ensure_ort()
        if not ort:
            return {'ok': True, 'onnxruntimeInstalled': False, 'availableProviders': [], 'error': self.ort_error}
        return {'ok': True, 'onnxruntimeInstalled': True, 'availableProviders': ort.get_available_providers(), 'version': getattr(ort, '__version__', 'unknown')}

    def cmd_load(self, model_path, preferred_provider=None, base_models_dir=None, adapter_hint=None):
        ort = self.ensure_ort()
        if not ort:
            return {'ok': False, 'error': f'ONNX Runtime (python) is not installed: {self.ort_error}. Install onnxruntime to use AI inference.'}
        if not model_path or not os.path.exists(model_path):
            return {'ok': False, 'error': 'Model file not found.'}
        available = ort.get_available_providers()
        provider = pick_provider(available, preferred_provider)
        self.base_models_dir = base_models_dir or self.base_models_dir
        try:
            # detect adapter from inputs
            probe = make_session(ort, model_path, provider)
            adapter_name = adapter_hint or detect_adapter(probe)
            used = probe.get_providers()
            provider_used = used[0] if used else provider
            if adapter_name == 'rvc_v2_onnx':
                adapter = RvcOnnxAdapter(ort, provider_used, model_path, base_models_dir=self.base_models_dir)
            else:
                adapter = GenericOnnxAdapter(ort, provider_used, model_path)
            self.adapter = adapter
            self.model_path = model_path
            self.provider = provider_used
            info = adapter.info()
            return {'ok': True, 'provider': provider_used, 'providersUsed': used, 'adapter': adapter_name, 'modelInfo': info,
                    'inputs': info.get('inputs', []), 'outputs': info.get('outputs', [])}
        except Exception as e:
            self.adapter = None
            return {'ok': False, 'error': f'Failed to load model: {e}', 'trace': traceback.format_exc(limit=2)}

    def cmd_unload(self):
        self.adapter = None
        self.model_path = None
        self.provider = None
        return {'ok': True}

    def cmd_model_info(self):
        if not self.adapter:
            return {'ok': False, 'error': 'No model loaded.'}
        return {'ok': True, 'modelInfo': self.adapter.info(), 'provider': self.provider, 'modelPath': self.model_path}

    def cmd_convert(self, input_wav, output_wav, pitch_shift=0, f0_method='auto'):
        if not self.adapter:
            return {'ok': False, 'error': 'No AI model loaded.'}
        if not input_wav or not os.path.exists(input_wav):
            return {'ok': False, 'error': 'Input WAV not found.'}
        if not output_wav:
            return {'ok': False, 'error': 'Output WAV path is required.'}
        # prevent overwriting source
        try:
            if os.path.abspath(input_wav) == os.path.abspath(output_wav):
                return {'ok': False, 'error': 'Output path must be different from input path.'}
        except Exception:
            pass
        try:
            ps = int(pitch_shift)
        except Exception:
            ps = 0
        ps = max(-24, min(24, ps))
        try:
            result = self.adapter.convert(input_wav, output_wav, pitch_shift=ps, f0_method=f0_method or 'auto')
            return result
        except Exception as e:
            return {'ok': False, 'error': str(e), 'trace': traceback.format_exc(limit=2)}

    def cmd_infer_wav(self, input_wav, output_wav):
        # backward-compatible alias
        return self.cmd_convert(input_wav, output_wav, pitch_shift=0)

def main():
    worker = Worker()
    emit({'type': 'ready', 'message': 'AmarSound AI inference worker ready (offline).'})
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            emit({'type': 'response', 'ok': False, 'error': 'Invalid JSON'})
            continue
        cmd = req.get('cmd')
        req_id = req.get('id')
        try:
            if cmd == 'ping':
                res = {'ok': True, 'pong': True}
            elif cmd == 'providers':
                res = worker.cmd_providers()
            elif cmd == 'load_model':
                res = worker.cmd_load(req.get('model_path'), req.get('preferred_provider'), req.get('base_models_dir'), req.get('adapter_hint'))
            elif cmd == 'model_info':
                res = worker.cmd_model_info()
            elif cmd == 'unload_model':
                res = worker.cmd_unload()
            elif cmd == 'infer_wav':
                res = worker.cmd_infer_wav(req.get('input_wav'), req.get('output_wav'))
            elif cmd == 'convert_wav':
                res = worker.cmd_convert(req.get('input_wav'), req.get('output_wav'), req.get('pitch_shift', 0), req.get('f0_method', 'auto'))
            elif cmd == 'set_base_models_dir':
                worker.base_models_dir = req.get('base_models_dir')
                res = {'ok': True, 'baseModelsDir': worker.base_models_dir}
            elif cmd == 'quit':
                emit({'type': 'response', 'id': req_id, 'ok': True, 'message': 'bye'})
                break
            else:
                res = {'ok': False, 'error': f'Unknown command: {cmd}'}
            emit({'type': 'response', 'id': req_id, **res})
        except Exception as e:
            emit({'type': 'response', 'id': req_id, 'ok': False, 'error': str(e), 'trace': traceback.format_exc(limit=2)})

if __name__ == '__main__':
    main()



