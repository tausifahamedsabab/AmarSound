import { useEffect, useState } from 'react';
import { Bot, Cpu, HardDrive, Info, Shield, Upload, Play, Square, RefreshCw, FileAudio, FolderOpen, Wand2 } from 'lucide-react';
import { aiConvertWav, aiGetStatus, aiImportModel, aiListModels, aiLoadModel, aiOpenModelsFolder, aiPickInputWav, aiPickOutputWav, aiRemoveModel, aiRunOfflineTest, aiSetEnabled, aiUnloadModel } from '@/services/audioService';
import type { AiModelEntry, AiRuntimeStatus, AiConvertResult } from '@/types';

const defaultStatus: AiRuntimeStatus = { workerReady: false, onnxruntimeInstalled: false, availableProviders: [], enabled: false, bypass: true };

export function AIVoices() {
  const [status, setStatus] = useState<AiRuntimeStatus>(defaultStatus);
  const [models, setModels] = useState<AiModelEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inputWav, setInputWav] = useState<string>('');
  const [outputWav, setOutputWav] = useState<string>('');
  const [pitchShift, setPitchShift] = useState<number>(0);
  const [lastResult, setLastResult] = useState<AiConvertResult | null>(null);

  const refresh = async () => {
    try {
      const [s, m] = await Promise.all([aiGetStatus(), aiListModels()]);
      setStatus(s);
      setModels(m);
      setError(s.lastError ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => { void refresh(); }, []);

  const onImport = async () => {
    setBusy(true); setError(null); setNotice(null);
    const res = await aiImportModel();
    setBusy(false);
    if (!res.ok) { setError(res.error || 'Import failed.'); return; }
    setModels(res.models || []);
    setNotice('Model imported (metadata only). Verify license/source before use. No model was downloaded.');
  };

  const onLoad = async (id: string) => {
    setBusy(true); setError(null); setNotice(null);
    const res = await aiLoadModel(id);
    setBusy(false);
    if (!res.ok) { setError(res.error || 'Failed to load model.'); await refresh(); return; }
    const adapter = res.adapter ? ` Adapter: .` : '';
    setNotice(`Model loaded. Provider: .`);
    await refresh();
  };

  const onUnload = async () => { setBusy(true); await aiUnloadModel(); setBusy(false); await refresh(); };
  const onRemove = async (id: string) => { setBusy(true); await aiRemoveModel(id); setBusy(false); await refresh(); };
  const onToggleEnabled = async () => { const next = !status.enabled; await aiSetEnabled(next, status.bypass); await refresh(); };
  const onToggleBypass = async () => { const next = !status.bypass; await aiSetEnabled(status.enabled, next); await refresh(); };

  const onOfflineTest = async () => {
    setBusy(true); setError(null); setNotice(null);
    const res = await aiRunOfflineTest();
    setBusy(false);
    if (!res.ok) { setError(res.error || 'Offline test failed.'); await refresh(); return; }
    setNotice(`Offline inference test completed. Provider: , elapsed:  ms, RTF: . Output: `);
    await refresh();
  };

  const onPickInput = async () => {
    const r = await aiPickInputWav();
    if (r.ok && r.path) {
      setInputWav(r.path);
      if (!outputWav) {
        const base = r.path.replace(/\.wav$/i, '');
        setOutputWav(base + '_converted.wav');
      }
    }
  };
  const onPickOutput = async () => {
    const suggested = outputWav || (inputWav ? inputWav.replace(/\.wav$/i, '_converted.wav') : 'converted.wav');
    const r = await aiPickOutputWav(suggested.split(/[\\\\/]/).pop() || 'converted.wav');
    if (r.ok && r.path) setOutputWav(r.path);
  };

  const onConvert = async () => {
    setError(null); setNotice(null); setLastResult(null);
    if (!inputWav) { setError('Select a source WAV file first.'); return; }
    if (!outputWav) { setError('Select an output WAV path first.'); return; }
    if (!status.loadedModelId) { setError('Load a compatible voice model first.'); return; }
    setBusy(true);
    setNotice('Converting offline... This may take a while for long files. (No fake progress; result will appear when finished.)');
    const res = await aiConvertWav({ inputWav, outputWav, pitchShift });
    setBusy(false);
    setLastResult(res);
    if (!res.ok) { setError(res.error || 'Conversion failed.'); setNotice(null); await refresh(); return; }
    setNotice(`Conversion completed. Output saved to: `);
    await refresh();
  };

  return (
    <div className="page-stack">
      <div className={`notice `}>
        <Info size={16} />
        <span>
          <strong>Offline AI voice conversion (real model required):</strong>{' '}
          {error ? error : (notice || 'This page supports offline file-to-file voice conversion using a locally imported ONNX model (RVC v2 adapter). No models are bundled/downloaded. Live microphone real-time AI conversion is NOT implemented. Existing DSP/mic/soundboard paths remain unchanged.')}
        </span>
      </div>

      <div className="grid-3">
        <div className="card mini-stat">
          <div className="card-icon"><Cpu size={18} /></div>
          <div>
            <div className="mini-stat-label">AI worker / runtime</div>
            <div className="mini-stat-value">{status.workerReady ? 'Ready' : 'Not ready'}</div>
            <div className="muted small">ONNX Runtime (Python): {status.onnxruntimeInstalled ? 'installed' : 'not installed / not detected'}</div>
          </div>
        </div>
        <div className="card mini-stat">
          <div className="card-icon"><Shield size={18} /></div>
          <div>
            <div className="mini-stat-label">Safety</div>
            <div className="mini-stat-value">{status.bypass ? 'Bypass ON' : 'Bypass OFF'}</div>
            <div className="muted small">AI runs in a separate process. Native audio callback is not modified.</div>
          </div>
        </div>
        <div className="card mini-stat">
          <div className="card-icon"><HardDrive size={18} /></div>
          <div>
            <div className="mini-stat-label">Loaded model</div>
            <div className="mini-stat-value" style={{ fontSize: 14 }}>{status.loadedModelName || 'None'}</div>
            <div className="muted small">Provider: {status.selectedProvider || 'n/a'}{status.loadedModelAdapter ? ` | Adapter: ${status.loadedModelAdapter}` : ''}</div>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-header-row">
          <div>
            <h3 className="card-title">Offline voice conversion (WAV file)</h3>
            <p className="card-subtitle">Select a source WAV and a loaded RVC ONNX voice model, then convert to a new WAV file. No live mic conversion.</p>
          </div>
        </div>

        <div className="detail-list" style={{ marginBottom: 12 }}>
          <div className="detail-row"><span className="muted">Source WAV</span><span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span style={{ maxWidth: 520, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{inputWav || 'No file selected'}</span><button className="secondary-button" onClick={() => void onPickInput()} disabled={busy}><FileAudio size={14} /> Choose input</button></span></div>
          <div className="detail-row"><span className="muted">Output WAV</span><span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span style={{ maxWidth: 520, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{outputWav || 'No output selected'}</span><button className="secondary-button" onClick={() => void onPickOutput()} disabled={busy}><FolderOpen size={14} /> Choose output</button></span></div>
          <div className="detail-row"><span className="muted">Pitch shift (semitones)</span><span><input type="number" min={-24} max={24} value={pitchShift} onChange={(e) => setPitchShift(Math.max(-24, Math.min(24, Number(e.target.value) || 0)))} disabled={busy} style={{ width: 90 }} /> <span className="muted small">(0 = no shift; for RVC models)</span></span></div>
          <div className="detail-row"><span className="muted">Selected model</span><span>{status.loadedModelName || 'No model loaded'}</span></div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button className="secondary-button" onClick={() => void onConvert()} disabled={busy || !status.loadedModelId || !inputWav || !outputWav}><Wand2 size={14} /> {busy ? 'Converting...' : 'Convert WAV (offline)'}</button>
          <button className="secondary-button" onClick={() => void onOfflineTest()} disabled={busy || !status.loadedModelId}><Play size={14} /> Run offline self-test</button>
          <button className="secondary-button" onClick={() => void aiOpenModelsFolder()} disabled={busy}><FolderOpen size={14} /> Open base-models folder</button>
        </div>

        {lastResult && (
          <div className="detail-list" style={{ marginTop: 8 }}>
            <div className="detail-row"><span className="muted">Result</span><span>{lastResult.ok ? 'Success (real inference)' : 'Failed'}</span></div>
            {lastResult.adapter && <div className="detail-row"><span className="muted">Adapter</span><span>{lastResult.adapter}</span></div>}
            {lastResult.provider && <div className="detail-row"><span className="muted">Provider</span><span>{lastResult.provider}</span></div>}
            {typeof lastResult.elapsedMs === 'number' && <div className="detail-row"><span className="muted">Conversion time</span><span>{lastResult.elapsedMs.toFixed(1)} ms</span></div>}
            {typeof lastResult.rtf === 'number' && <div className="detail-row"><span className="muted">Real-time factor</span><span>{lastResult.rtf.toFixed(3)}x (lower is faster; {'<'} 1 = faster than realtime)</span></div>}
            {typeof lastResult.inputDurationSec === 'number' && <div className="detail-row"><span className="muted">Input duration</span><span>{lastResult.inputDurationSec.toFixed(2)} s @ {lastResult.inputSampleRate ?? '?'} Hz</span></div>}
            {typeof lastResult.outputDurationSec === 'number' && <div className="detail-row"><span className="muted">Output duration</span><span>{lastResult.outputDurationSec.toFixed(2)} s @ {lastResult.outputSampleRate ?? '?'} Hz</span></div>}
            {lastResult.outputWav && <div className="detail-row"><span className="muted">Output file</span><span style={{ wordBreak: 'break-all' }}>{lastResult.outputWav}</span></div>}
            {lastResult.note && <div className="detail-row"><span className="muted">Note</span><span>{lastResult.note}</span></div>}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header-row">
          <div>
            <h3 className="card-title">AI model (local import)</h3>
            <p className="card-subtitle">Import a local RVC v2 ONNX voice model. AmarSound does not download models.</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="secondary-button" onClick={() => void refresh()} disabled={busy}><RefreshCw size={14} /> Refresh</button>
            <button className="secondary-button" onClick={() => void onImport()} disabled={busy}><Upload size={14} /> Import model</button>
          </div>
        </div>

        <div className="detail-list" style={{ marginBottom: 12 }}>
          <div className="detail-row"><span className="muted">Available providers (detected)</span><span>{status.availableProviders.length ? status.availableProviders.join(', ') : 'None detected (onnxruntime missing?)'}</span></div>
          <div className="detail-row"><span className="muted">Last measured inference</span><span>{status.lastLatencyMs ? ` ms (RTF )` : 'Not measured'}</span></div>
          <div className="detail-row"><span className="muted">Real-time mic AI conversion</span><span>Not implemented (offline file conversion only)</span></div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button className="secondary-button" onClick={() => void onToggleEnabled()} disabled={busy}>{status.enabled ? 'Disable AI' : 'Enable AI (prototype flag)'}</button>
          <button className="secondary-button" onClick={() => void onToggleBypass()} disabled={busy}>{status.bypass ? 'Bypass: ON' : 'Bypass: OFF'}</button>
          <button className="secondary-button" onClick={() => void onUnload()} disabled={busy || !status.loadedModelId}><Square size={14} /> Unload model</button>
        </div>

        <div className="model-list">
          {models.length === 0 && <div className="muted small" style={{ padding: 12 }}>No models imported. Import a local <strong>.onnx</strong> RVC v2 voice model you have rights to use. See <code>ai/README.md</code> for the required base models and manual setup. AmarSound does not download models.</div>}
          {models.map((model) => (
            <div key={model.id} className="model-card">
              <div className="model-main">
                <div className="model-icon"><Bot size={20} /></div>
                <div className="model-info">
                  <div className="model-title-row">
                    <h4 className="model-name">{model.name}</h4>
                    <span className="tiny-badge muted-badge">Local import</span>
                    {status.loadedModelId === model.id && <span className="tiny-badge badge-green">Loaded</span>}
                    {model.adapter && <span className="tiny-badge muted-badge">{model.adapter}</span>}
                  </div>
                  <p className="muted small">Path: {model.path}</p>
                  <div className="model-meta">
                    <span>License: {model.license}</span>
                    <span>Source: {model.source}</span>
                  </div>
                </div>
              </div>
              <div className="model-actions" style={{ display: 'flex', gap: 8 }}>
                <button className="btn-secondary" onClick={() => void onLoad(model.id)} disabled={busy}>{status.loadedModelId === model.id ? 'Reload' : 'Load'}</button>
                <button className="btn-secondary" onClick={() => void onRemove(model.id)} disabled={busy}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-header-row">
          <div>
            <h3 className="card-title">Reality / limitations</h3>
            <p className="card-subtitle">What is actually implemented in this milestone</p>
          </div>
        </div>
        <ul className="principles-list">
          <li><span className="bullet" />Offline AI worker process exists (Python + ONNX Runtime) and is isolated from the real-time audio callback.</li>
          <li><span className="bullet" />Model-specific adapter: RVC v2 ONNX synthesizer (real voice conversion pipeline: content features + F0 + neural synthesizer). Not a DSP pitch effect.</li>
          <li><span className="bullet" />No model is bundled or downloaded. You must import a compatible local ONNX model and verify its license/rights. Base models (contentvec/rmvpe) must be downloaded manually from official sources.</li>
          <li><span className="bullet" />CPU fallback is supported when ONNX Runtime is installed; acceleration providers depend on the installed ONNX Runtime build.</li>
          <li><span className="bullet" />This build provides offline file-to-file conversion only. Live mic real-time AI conversion is not wired into the WASAPI callback.</li>
          <li><span className="bullet" />If AI fails/unavailable, normal DSP mic/soundboard/virtual routing paths remain usable.</li>
        </ul>
      </section>
    </div>
  );
}
