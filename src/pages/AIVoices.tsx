import { useEffect, useState } from 'react';
import { Bot, Cpu, HardDrive, Info, Shield, Upload, Play, Square, RefreshCw } from 'lucide-react';
import { aiGetStatus, aiImportModel, aiListModels, aiLoadModel, aiRemoveModel, aiRunOfflineTest, aiSetEnabled, aiUnloadModel } from '@/services/audioService';
import type { AiModelEntry, AiRuntimeStatus } from '@/types';

const defaultStatus: AiRuntimeStatus = { workerReady: false, onnxruntimeInstalled: false, availableProviders: [], enabled: false, bypass: true };

export function AIVoices() {
  const [status, setStatus] = useState<AiRuntimeStatus>(defaultStatus);
  const [models, setModels] = useState<AiModelEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
    setNotice(`Model loaded. Provider: ${res.provider || 'unknown'}.`);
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
    setNotice(`Offline inference test completed. Provider: ${res.provider || 'unknown'}, elapsed: ${res.elapsedMs?.toFixed(1) ?? '?'} ms, RTF: ${res.rtf ? res.rtf.toFixed(3) : '?'} (1s 16kHz test WAV). Output: ${res.outputWav || 'n/a'}`);
    await refresh();
  };

  return (
    <div className="page-stack">
      <div className={`notice ${error ? 'warning' : 'info'}`}>
        <Info size={16} />
        <span>
          <strong>AI prototype (honest status):</strong>{' '}
          {error ? error : (notice || 'Offline ONNX inference worker is integrated as a prototype. No models are bundled/downloaded. Real-time mic-path AI conversion is NOT wired into the WASAPI audio callback in this build; existing DSP/mic/soundboard paths remain the default.')}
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
            <div className="mini-stat-label">Safe fallback</div>
            <div className="mini-stat-value">{status.bypass ? 'Bypass ON' : 'Bypass OFF'}</div>
            <div className="muted small">Normal DSP/mic path remains available. No AI in audio callback.</div>
          </div>
        </div>
        <div className="card mini-stat">
          <div className="card-icon"><HardDrive size={18} /></div>
          <div>
            <div className="mini-stat-label">Loaded model</div>
            <div className="mini-stat-value" style={{ fontSize: 14 }}>{status.loadedModelName || 'None'}</div>
            <div className="muted small">Provider: {status.selectedProvider || 'n/a'}</div>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-header-row">
          <div>
            <h3 className="card-title">AI controls (prototype)</h3>
            <p className="card-subtitle">Import a local ONNX model and run offline inference test</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="secondary-button" onClick={() => void refresh()} disabled={busy}><RefreshCw size={14} /> Refresh</button>
            <button className="secondary-button" onClick={() => void onImport()} disabled={busy}><Upload size={14} /> Import model</button>
          </div>
        </div>

        <div className="detail-list" style={{ marginBottom: 12 }}>
          <div className="detail-row"><span className="muted">Available providers (detected)</span><span>{status.availableProviders.length ? status.availableProviders.join(', ') : 'None detected (onnxruntime missing?)'}</span></div>
          <div className="detail-row"><span className="muted">Last measured inference</span><span>{status.lastLatencyMs ? `${status.lastLatencyMs.toFixed(1)} ms (RTF ${status.lastRtf?.toFixed(3) ?? '?'})` : 'Not measured'}</span></div>
          <div className="detail-row"><span className="muted">Real-time mic AI conversion</span><span>Not wired in this prototype (offline test only)</span></div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button className="secondary-button" onClick={() => void onToggleEnabled()} disabled={busy}>{status.enabled ? 'Disable AI' : 'Enable AI (prototype flag)'}</button>
          <button className="secondary-button" onClick={() => void onToggleBypass()} disabled={busy}>{status.bypass ? 'Bypass: ON' : 'Bypass: OFF'}</button>
          <button className="secondary-button" onClick={() => void onOfflineTest()} disabled={busy || !status.loadedModelId}><Play size={14} /> Run offline inference test</button>
          <button className="secondary-button" onClick={() => void onUnload()} disabled={busy || !status.loadedModelId}><Square size={14} /> Unload model</button>
        </div>

        <div className="model-list">
          {models.length === 0 && <div className="muted small" style={{ padding: 12 }}>No models imported. Import a local <strong>.onnx</strong> voice-conversion model you have rights to use. AmarSound does not download models.</div>}
          {models.map((model) => (
            <div key={model.id} className="model-card">
              <div className="model-main">
                <div className="model-icon"><Bot size={20} /></div>
                <div className="model-info">
                  <div className="model-title-row">
                    <h4 className="model-name">{model.name}</h4>
                    <span className="tiny-badge muted-badge">Local import</span>
                    {status.loadedModelId === model.id && <span className="tiny-badge badge-green">Loaded</span>}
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
          <li><span className="bullet" />Offline AI worker process exists (Python + ONNX Runtime path) and is isolated from the real-time audio callback.</li>
          <li><span className="bullet" />No model is bundled or downloaded. You must import a compatible local ONNX model and verify its license/rights.</li>
          <li><span className="bullet" />CPU fallback is supported when ONNX Runtime is installed; acceleration providers depend on installed ONNX Runtime build/providers.</li>
          <li><span className="bullet" />This build provides offline inference test/benchmark (WAV in/out) only. Live mic real-time AI conversion is not wired into the WASAPI callback yet.</li>
          <li><span className="bullet" />If AI fails/unavailable, normal DSP mic/soundboard/virtual routing paths remain usable.</li>
        </ul>
      </section>
    </div>
  );
}
