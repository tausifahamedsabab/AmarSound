#!/usr/bin/env python3
"""
AmarSound offline AI voice-conversion worker (prototype).

- Runs as a separate process (never inside the native audio callback).
- Uses ONNX Runtime when available (CPU fallback; detects available providers).
- Supports offline inference on WAV files (prototype benchmark / validation path).
- Does NOT download models. Does NOT claim real-time performance.

Protocol (JSON lines over stdin/stdout):
  {"id":"1","cmd":"ping"}
  {"id":"2","cmd":"providers"}
  {"id":"3","cmd":"load_model","model_path":"C:/path/model.onnx","preferred_provider":"CPUExecutionProvider"}
  {"id":"4","cmd":"infer_wav","input_wav":"in.wav","output_wav":"out.wav"}
  {"id":"5","cmd":"unload_model"}
  {"id":"6","cmd":"quit"}

Notes:
- Real voice-conversion model I/O shapes vary. This worker supports generic ONNX models
  with a single float audio input tensor and single float audio output tensor.
- If model I/O is incompatible, it returns a clear error (no fake conversion).
"""
import json
import os
import struct
import sys
import time
import traceback

def emit(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()

def read_wav(path):
    with open(path, 'rb') as f:
        data = f.read()
    if len(data) < 44 or data[0:4] != b'RIFF' or data[8:12] != b'WAVE':
        raise ValueError('Unsupported file format (WAV RIFF required).')
    pos = 12
    fmt = None
    pcm = None
    while pos + 8 <= len(data):
        cid = data[pos:pos+4]; csz = struct.unpack('<I', data[pos+4:pos+8])[0]; pos += 8
        chunk = data[pos:pos+csz]
        if cid == b'fmt ':
            fmt = chunk
        elif cid == b'data':
            pcm = chunk
        pos += csz + (csz % 2)
    if fmt is None or pcm is None:
        raise ValueError('Invalid WAV (missing fmt/data chunk).')
    audio_format, channels, sr, byte_rate, block_align, bits = struct.unpack('<HHIIHH', fmt[:16])
    if channels < 1 or channels > 2:
        raise ValueError('Only mono/stereo WAV supported.')
    if audio_format == 1 and bits == 16:
        import array
        a = array.array('h'); a.frombytes(pcm[:len(pcm) - (len(pcm) % 2)])
        samples = [x / 32768.0 for x in a]
    elif audio_format == 3 and bits == 32:
        import array
        a = array.array('f'); a.frombytes(pcm[:len(pcm) - (len(pcm) % 4)])
        samples = list(a)
    else:
        raise ValueError(f'Unsupported WAV format (format={audio_format}, bits={bits}). Use PCM16/float32.')
    # to mono float list
    if channels == 2:
        mono = [0.5 * (samples[i] + samples[i+1]) for i in range(0, len(samples)-1, 2)]
    else:
        mono = samples
    return sr, mono

def write_wav(path, sr, mono_samples):
    import array
    clipped = [max(-1.0, min(1.0, float(x))) for x in mono_samples]
    a = array.array('h', [int(x * 32767) for x in clipped])
    pcm = a.tobytes()
    with open(path, 'wb') as f:
        f.write(b'RIFF')
        f.write(struct.pack('<I', 36 + len(pcm)))
        f.write(b'WAVE')
        f.write(b'fmt ')
        f.write(struct.pack('<IHHIIHH', 16, 1, 1, sr, sr*2, 2, 16))
        f.write(b'data')
        f.write(struct.pack('<I', len(pcm)))
        f.write(pcm)

def try_import_ort():
    try:
        import onnxruntime as ort  # type: ignore
        return ort, None
    except Exception as e:
        return None, str(e)

def pick_provider(available, preferred):
    if preferred and preferred in available:
        return preferred
    # prefer accel then CPU
    for p in ['CUDAExecutionProvider', 'DmlExecutionProvider', 'ROCMExecutionProvider', 'CoreMLExecutionProvider', 'CPUExecutionProvider']:
        if p in available:
            return p
    return available[0] if available else 'CPUExecutionProvider'

class Worker:
    def __init__(self):
        self.ort = None
        self.ort_error = None
        self.session = None
        self.model_path = None
        self.provider = None
        self.input_name = None
        self.output_name = None

    def ensure_ort(self):
        if self.ort is None and self.ort_error is None:
            self.ort, self.ort_error = try_import_ort()
        return self.ort

    def cmd_providers(self):
        ort = self.ensure_ort()
        if not ort:
            return {'ok': True, 'onnxruntimeInstalled': False, 'availableProviders': [], 'error': self.ort_error}
        return {'ok': True, 'onnxruntimeInstalled': True, 'availableProviders': ort.get_available_providers(), 'version': getattr(ort, '__version__', 'unknown')}

    def cmd_load(self, model_path, preferred_provider=None):
        ort = self.ensure_ort()
        if not ort:
            return {'ok': False, 'error': f'ONNX Runtime (python) is not installed: {self.ort_error}. Install onnxruntime to use AI inference.'}
        if not model_path or not os.path.exists(model_path):
            return {'ok': False, 'error': 'Model file not found.'}
        available = ort.get_available_providers()
        provider = pick_provider(available, preferred_provider)
        try:
            sess_opts = ort.SessionOptions()
            sess_opts.intra_op_num_threads = max(1, os.cpu_count() or 1)
            self.session = ort.InferenceSession(model_path, sess_options=sess_opts, providers=[provider, 'CPUExecutionProvider'] if provider != 'CPUExecutionProvider' else ['CPUExecutionProvider'])
            self.model_path = model_path
            used = self.session.get_providers()
            self.provider = used[0] if used else provider
            ins = self.session.get_inputs()
            outs = self.session.get_outputs()
            self.input_name = ins[0].name if ins else None
            self.output_name = outs[0].name if outs else None
            return {'ok': True, 'provider': self.provider, 'providersUsed': used, 'inputs': [{'name': i.name, 'shape': i.shape, 'type': i.type} for i in ins], 'outputs': [{'name': o.name, 'shape': o.shape, 'type': o.type} for o in outs]}
        except Exception as e:
            self.session = None
            return {'ok': False, 'error': f'Failed to load ONNX model: {e}'}

    def cmd_unload(self):
        self.session = None
        self.model_path = None
        self.provider = None
        self.input_name = None
        self.output_name = None
        return {'ok': True}

    def cmd_infer_wav(self, input_wav, output_wav):
        if not self.session:
            return {'ok': False, 'error': 'No AI model loaded.'}
        if not input_wav or not os.path.exists(input_wav):
            return {'ok': False, 'error': 'Input WAV not found.'}
        sr, mono = read_wav(input_wav)
        # Generic tensor attempt: [1, 1, N] float32 then fallback [1, N]
        import numpy as np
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
            return {'ok': False, 'error': f'Model input/output incompatible with generic audio tensor shapes: {last_err}'}
        out = np.asarray(out).astype(np.float32).flatten()
        # normalize lightly if needed
        peak = float(np.max(np.abs(out))) if out.size else 0.0
        if peak > 1.5:
            out = out / peak
        if output_wav:
            os.makedirs(os.path.dirname(output_wav) or '.', exist_ok=True)
            write_wav(output_wav, sr, out.tolist())
        elapsed_ms = (t1 - t0) * 1000.0
        audio_sec = len(mono) / float(sr) if sr else 0.0
        rtf = (elapsed_ms / 1000.0) / audio_sec if audio_sec > 0 else None
        return {'ok': True, 'elapsedMs': elapsed_ms, 'audioSeconds': audio_sec, 'rtf': rtf, 'provider': self.provider, 'outputWav': output_wav, 'samplesOut': int(out.size), 'sampleRate': sr}

def main():
    worker = Worker()
    emit({'type': 'ready', 'message': 'AmarSound AI inference worker ready (prototype).'})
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
                res = worker.cmd_load(req.get('model_path'), req.get('preferred_provider'))
            elif cmd == 'unload_model':
                res = worker.cmd_unload()
            elif cmd == 'infer_wav':
                res = worker.cmd_infer_wav(req.get('input_wav'), req.get('output_wav'))
            elif cmd == 'quit':
                emit({'type': 'response', 'id': req_id, 'ok': True, 'message': 'bye'})
                break
            else:
                res = {'ok': False, 'error': 'Unknown command'}
            emit({'type': 'response', 'id': req_id, **res})
        except Exception as e:
            emit({'type': 'response', 'id': req_id, 'ok': False, 'error': str(e), 'trace': traceback.format_exc(limit=1)})

if __name__ == '__main__':
    main()
