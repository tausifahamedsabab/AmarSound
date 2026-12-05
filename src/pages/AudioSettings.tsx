import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Mic, Play, RefreshCw, Settings2, Square, Volume2 } from 'lucide-react';
import { appExportBackup, appImportBackup, appSaveFeedback, audioExportDiagnostics, audioGetPrefs, audioRestartEngine, audioSavePrefs, getAudioEngineStatus, listAudioDevices, startAudioPassthrough, stopAudioPassthrough } from '@/services/audioService';
import type { AudioDevice, AudioEngineStatus } from '@/types';

// WASAPI shared mode: sample rate/buffer are engine/device-managed in this milestone.
// No fake selectable values are shown as applied.

const defaultStatus: AudioEngineStatus = {
  connected: false,
  running: false,
  message: 'Checking native audio engine status...',
};

function isVirtualOutputDevice(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('cable input') || n.includes('vb-audio') || n.includes('virtual cable') || n.includes('voicemeeter');
}
function isVirtualInputDevice(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('cable output') || n.includes('vb-audio') || n.includes('virtual cable') || n.includes('voicemeeter');
}

export function AudioSettings() {
  const [inputs, setInputs] = useState<AudioDevice[]>([]);
  const [outputs, setOutputs] = useState<AudioDevice[]>([]);
  const [selectedInput, setSelectedInput] = useState('');
  const [selectedOutput, setSelectedOutput] = useState('');
  const [monitorEnabled, setMonitorEnabled] = useState(false);
  const [selectedMonitorOutput, setSelectedMonitorOutput] = useState('');
  const [status, setStatus] = useState<AudioEngineStatus>(defaultStatus);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const hasDevices = inputs.length > 0 && outputs.length > 0;

  const selectedInputName = useMemo(
    () => inputs.find((d) => d.id === selectedInput)?.name ?? 'System default input',
    [inputs, selectedInput],
  );
  const selectedOutputName = useMemo(
    () => outputs.find((d) => d.id === selectedOutput)?.name ?? 'System default output',
    [outputs, selectedOutput],
  );
  const selectedMonitorName = useMemo(
    () => outputs.find((d) => d.id === selectedMonitorOutput)?.name ?? 'System default output',
    [outputs, selectedMonitorOutput],
  );
  const virtualOutputCandidates = useMemo(() => outputs.filter((d) => isVirtualOutputDevice(d.name)), [outputs]);
  const virtualInputCandidates = useMemo(() => inputs.filter((d) => isVirtualInputDevice(d.name)), [inputs]);
  const hasVirtualRoute = virtualOutputCandidates.length > 0;

  async function refreshStatus() {
    try {
      const next = await getAudioEngineStatus();
      setStatus(next);
    } catch (e) {
      setStatus({
        connected: false,
        running: false,
        message: e instanceof Error ? e.message : 'Failed to read audio engine status.',
      });
    }
  }

  async function refreshDevices() {
    setLoadingDevices(true);
    setError(null);
    try {
      const [list, nextStatus, prefs] = await Promise.all([listAudioDevices(), getAudioEngineStatus(), prefsLoaded ? Promise.resolve(null) : audioGetPrefs()]);
      setInputs(list.inputs);
      setOutputs(list.outputs);
      setStatus(nextStatus);
      const saved = (prefs && typeof prefs === 'object') ? prefs as any : null;
      const pick = (prev: string, savedId: string | undefined, listItems: AudioDevice[]) => {
        if (prev && listItems.some((d) => d.id === prev)) return prev;
        if (savedId && listItems.some((d) => d.id === savedId)) return savedId;
        return listItems.find((d) => d.isDefault)?.id ?? listItems[0]?.id ?? '';
      };
      setSelectedInput((prev) => pick(prev, !prefsLoaded ? saved?.inputDeviceId : undefined, list.inputs));
      setSelectedOutput((prev) => pick(prev, !prefsLoaded ? saved?.outputDeviceId : undefined, list.outputs));
      setSelectedMonitorOutput((prev) => pick(prev, !prefsLoaded ? saved?.monitorOutputDeviceId : undefined, list.outputs));
      if (!prefsLoaded && saved) {
        if (typeof saved.monitorEnabled === 'boolean') setMonitorEnabled(saved.monitorEnabled);
        setPrefsLoaded(true);
      } else if (!prefsLoaded) {
        setPrefsLoaded(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to list audio devices.');
      setStatus((prev) => ({ ...prev, connected: false, running: false }));
    } finally {
      setLoadingDevices(false);
    }
  }

  useEffect(() => {
    void refreshDevices();
    const t = window.setInterval(() => {
      void refreshStatus();
    }, 2000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleRestartEngine() {
    setBusy(true); setError(null);
    try {
      const r = await audioRestartEngine();
      if (!r.ok) setError(r.error || 'Failed to restart audio engine.');
      await refreshStatus();
      await refreshDevices();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to restart engine.'); }
    finally { setBusy(false); }
  }

  async function handleExportDiagnostics() {
    const r = await audioExportDiagnostics();
    if (!r.ok) setError(r.error || 'Failed to export diagnostics.');
    else if (!r.canceled) setActionMsg('Diagnostics exported: ' + (r.path || ''));
  }

  async function handleBackup() { const r = await appExportBackup(); if (!r.ok) setError(r.error || 'Backup failed.'); else if (!r.canceled) setActionMsg('Backup exported: ' + (r.path || '')); }
  async function handleRestore() { const r = await appImportBackup(); if (!r.ok) setError(r.error || 'Restore failed.'); else if (!r.canceled) setActionMsg('Backup restored (' + (r.restored || []).join(', ') + '). Restart app to fully apply.'); }
  async function handleSaveFeedback() { const r = await appSaveFeedback({ text: feedbackText, includeDiagnostics: true }); if (!r.ok) setError(r.error || 'Failed to save feedback.'); else if (!r.canceled) { setActionMsg('Feedback report saved locally: ' + (r.path || '')); setFeedbackText(''); } }
  async function handleCopyDiagnostics() {
    try { const d = await (window as any).amarSound?.audioGetDiagnostics?.(); await navigator.clipboard.writeText(JSON.stringify(d, null, 2)); setActionMsg('Diagnostics copied to clipboard.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to copy diagnostics.'); }
  }

  async function handleStartStop() {
    setBusy(true);
    setError(null);
    try {
      if (status.running) {
        const result = await stopAudioPassthrough();
        if (!result.ok) setError(result.error || 'Failed to stop passthrough.');
      } else {
        // Safety note: passthrough to speakers can cause feedback.
        const monitorId = monitorEnabled && selectedMonitorOutput && selectedMonitorOutput !== selectedOutput ? selectedMonitorOutput : '';
        await audioSavePrefs({ inputDeviceId: selectedInput, outputDeviceId: selectedOutput, monitorOutputDeviceId: selectedMonitorOutput, monitorEnabled });
        const result = await startAudioPassthrough(selectedInput, selectedOutput, monitorId);
        if (!result.ok) setError(result.error || 'Failed to start passthrough.');
      }
      await refreshStatus();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Audio action failed.');
      await refreshStatus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack">
      <div className={`notice ${error ? 'warning' : 'info'}`}>
        <AlertCircle size={16} />
        <span>
          <strong>{status.connected ? 'Native audio engine:' : 'Audio engine not connected:'}</strong>{' '}
          {error ?? status.message}
        </span>
      </div>

      <div className="notice warning">
        <AlertCircle size={16} />
        <span>
          <strong>Safety:</strong> Live microphone passthrough can cause loud feedback. Use headphones, start at low
          system volume, and stop passthrough immediately if you hear howling.
        </span>
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-header-row">
            <div className="card-header">
              <div className="card-icon"><Mic size={18} /></div>
              <div>
                <h3 className="card-title">Input device</h3>
                <p className="card-subtitle">Microphone or audio interface</p>
              </div>
            </div>
            <button className="btn-secondary" onClick={() => void refreshDevices()} disabled={loadingDevices || busy} title="Refresh audio devices">
              <RefreshCw size={14} />
              {loadingDevices ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="input-device">Selected input</label>
            <select
              id="input-device"
              className="select"
              value={selectedInput}
              onChange={(e) => setSelectedInput(e.target.value)}
              disabled={loadingDevices || status.running || inputs.length === 0}
            >
              {inputs.length === 0 ? (
                <option value="">No input devices detected</option>
              ) : (
                inputs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}{d.isDefault ? ' (Default)' : ''}
                  </option>
                ))
              )}
            </select>
            <p className="muted small">
              {inputs.length === 0
                ? 'No active microphone devices were reported by Windows. Check Windows Sound settings and permissions.'
                : 'Select the microphone/input to capture from.'}
            </p>
          </div>

          <div className="meter-block">
            <div className="meter-label-row">
              <span className="field-label">Input level</span>
              <span className="muted small">Unavailable</span>
            </div>
            <div className="meter" aria-label="Input level preview (inactive)">
              <div className="meter-fill" style={{ width: '0%' }} />
            </div>
            <p className="muted small">No fake microphone input is generated. Live metering is not implemented yet.</p>
          </div>
        </section>

        <section className="card">
          <div className="card-header-row">
            <div className="card-header">
              <div className="card-icon"><Volume2 size={18} /></div>
              <div>
                <h3 className="card-title">Output device (primary)</h3>
                <p className="card-subtitle">Speakers/headphones or a virtual cable input</p>
              </div>
            </div>
            <button className="btn-secondary" onClick={() => void refreshDevices()} disabled={loadingDevices || busy} title="Refresh audio devices">
              <RefreshCw size={14} />
              {loadingDevices ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="output-device">Selected output</label>
            <select
              id="output-device"
              className="select"
              value={selectedOutput}
              onChange={(e) => setSelectedOutput(e.target.value)}
              disabled={loadingDevices || status.running || outputs.length === 0}
            >
              {outputs.length === 0 ? (
                <option value="">No output devices detected</option>
              ) : (
                outputs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}{d.isDefault ? ' (Default)' : ''}
                  </option>
                ))
              )}
            </select>
            <p className="muted small">
              {outputs.length === 0
                ? 'No active output devices were reported by Windows.'
                : 'Select where processed audio should be played (headphones recommended).'}
            </p>
          </div>

          <div className="meter-block">
            <div className="meter-label-row">
              <span className="field-label">Output level</span>
              <span className="muted small">Unavailable</span>
            </div>
            <div className="meter" aria-label="Output level preview (inactive)">
              <div className="meter-fill" style={{ width: '0%' }} />
            </div>
            <p className="muted small">No simulated audio processing or playback. Live metering is not implemented yet.</p>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-header-row">
          <div className="card-header">
            <div className="card-icon"><Settings2 size={18} /></div>
            <div>
              <h3 className="card-title">Virtual microphone routing (Windows)</h3>
              <p className="card-subtitle">Route processed audio to a compatible virtual audio device (e.g. VB-CABLE)</p>
            </div>
          </div>
        </div>

        <div className={`notice ${hasVirtualRoute ? 'info' : 'warning'}`} style={{ marginBottom: 12 }}>
          <AlertCircle size={16} />
          <span>
            {hasVirtualRoute ? (
              <>
                <strong>Compatible virtual device detected:</strong>{' '}
                {virtualOutputCandidates.map((d) => d.name).join(', ')}
                {virtualInputCandidates.length > 0 ? ` (Windows input: ${virtualInputCandidates.map((d) => d.name).join(', ')})` : ''}
                . Select the virtual output as the primary output to make processed audio available to other apps.
              </>
            ) : (
              <>
                <strong>No compatible virtual audio device detected.</strong> AmarSound does not install drivers automatically.
                Install a compatible virtual audio cable/device manually (for example VB-CABLE), then click Refresh.
                After installation, select its playback endpoint as Output and choose its matching input endpoint in the target app.
              </>
            )}
          </span>
        </div>

        <div className="detail-list">
          <div className="detail-row"><span className="muted">Virtual output (playback endpoint)</span><span>{virtualOutputCandidates.length > 0 ? 'Detected' : 'Not detected'}</span></div>
          <div className="detail-row"><span className="muted">Virtual input (app microphone)</span><span>{virtualInputCandidates.length > 0 ? 'Detected' : 'Not detected'}</span></div>
          <div className="detail-row"><span className="muted">Driver install by AmarSound</span><span>No (manual / third-party, not bundled)</span></div>
        </div>

        <div className="divider" />
        <label className="toggle-row">
          <div>
            <div className="control-label">Optional headphone monitoring</div>
            <div className="muted small">Send the same processed audio to a separate monitor output (prevents using speakers as the virtual route). Use headphones to avoid feedback.</div>
          </div>
          <button className={`toggle ${monitorEnabled ? 'on' : ''}`} onClick={() => setMonitorEnabled((v) => !v)} aria-pressed={monitorEnabled} aria-label="Enable headphone monitoring" disabled={status.running}>
            <span className="toggle-thumb" />
          </button>
        </label>

        {monitorEnabled && (
          <div className="field" style={{ marginTop: 12 }}>
            <label className="field-label" htmlFor="monitor-device">Monitor output (headphones)</label>
            <select id="monitor-device" className="select" value={selectedMonitorOutput} onChange={(e) => setSelectedMonitorOutput(e.target.value)} disabled={loadingDevices || status.running || outputs.length === 0}>
              {outputs.length === 0 ? <option value="">No output devices detected</option> : outputs.map((d) => (
                <option key={d.id} value={d.id}>{d.name}{d.isDefault ? ' (Default)' : ''}</option>
              ))}
            </select>
            <p className="muted small">Monitoring is separate from the primary output. Set primary output to the virtual cable device for other apps; set monitor to headphones.</p>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header-row">
          <div className="card-header">
            <div className="card-icon"><Settings2 size={18} /></div>
            <div>
              <h3 className="card-title">Live passthrough test (native engine)</h3>
              <p className="card-subtitle">Real microphone passthrough through the native Windows WASAPI engine</p>
            </div>
          </div>
          <button
            className={status.running ? 'btn-secondary' : 'btn-primary'}
            onClick={() => void handleStartStop()}
            disabled={busy || loadingDevices || (!status.running && !hasDevices)}
            title={status.running ? 'Stop passthrough' : 'Start passthrough'}
          >
            {status.running ? <Square size={14} /> : <Play size={14} />}
            {busy ? 'Working...' : status.running ? 'Stop Passthrough' : 'Start Passthrough'}
          </button>
        </div>

        <div className="detail-list" style={{ marginTop: 12 }}>
          <div className="detail-row">
            <span className="muted">Engine status</span>
            <span>{status.connected ? (status.running ? 'Running' : 'Ready (stopped)') : 'Not connected'}</span>
          </div>
          <div className="detail-row">
            <span className="muted">Selected input</span>
            <span>{selectedInputName}</span>
          </div>
          <div className="detail-row">
            <span className="muted">Selected output (primary)</span>
            <span>{selectedOutputName}</span>
          </div>
          <div className="detail-row">
            <span className="muted">Monitoring</span>
            <span>{monitorEnabled ? selectedMonitorName : 'Disabled'}</span>
          </div>
          <div className="detail-row">
            <span className="muted">Mode</span>
            <span>Passthrough only (no effects, no AI)</span>
          </div>
        </div>

        <div className="divider" />
        <p className="muted small">
          This milestone uses a native WASAPI sidecar engine for real device enumeration and passthrough. It requires
          matching input/output sample format (shared mode). If formats differ, set both devices to the same default
          format in Windows Sound settings.
        </p>
      </section>

      <section className="card">
        <div className="card-header-row">
          <div className="card-header">
            <div className="card-icon"><Settings2 size={18} /></div>
            <div>
              <h3 className="card-title">Diagnostics &amp; engine controls</h3>
              <p className="card-subtitle">Real engine-reported values (no fake meters)</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="secondary-button" onClick={() => void handleRestartEngine()} disabled={busy}>Restart engine</button>
            <button className="secondary-button" onClick={() => void handleExportDiagnostics()} disabled={busy}>Export diagnostics</button>
          </div>
        </div>

        <div className="detail-list">
          <div className="detail-row"><span className="muted">Mode</span><span>{status.mode || 'shared (WASAPI shared mode)'}{status.mode === 'shared' ? '' : ' (shared mode default)'}</span></div>
          <div className="detail-row"><span className="muted">Sample rate (actual)</span><span>{status.sampleRate ? status.sampleRate + ' Hz' : 'Unknown (engine not reporting)'}</span></div>
          <div className="detail-row"><span className="muted">Channels (actual)</span><span>{status.channels ? String(status.channels) : 'Unknown'}</span></div>
          <div className="detail-row"><span className="muted">Buffer size (actual)</span><span>{status.bufferFrames ? status.bufferFrames + ' frames' : 'Unknown (engine not reporting)'}</span></div>
          <div className="detail-row"><span className="muted">Callbacks / underruns / overruns</span><span>{(status.callbackCount ?? 0) + ' / ' + (status.underrunCount ?? 0) + ' / ' + (status.overrunCount ?? 0)}</span></div>
          <div className="detail-row"><span className="muted">Callback timing (ms)</span><span>{typeof status.lastCallbackMs === 'number' ? ('last ' + status.lastCallbackMs.toFixed(3) + ' / max ' + (status.maxCallbackMs ?? 0).toFixed(3)) : 'Not instrumented in this build'}</span></div>
          <div className="detail-row"><span className="muted">Audio backend</span><span>Native Windows WASAPI sidecar (C++/MinGW build), shared mode</span></div>
          <div className="detail-row"><span className="muted">Virtual microphone driver</span><span>Not bundled. Use an external virtual device (e.g. VB-Cable) and select it as output.</span></div>
        </div>

        <div className="divider" />
        <p className="muted small">
          Sample rate/buffer/mode are currently engine/device-managed (WASAPI shared mode). Unsupported/exclusive configuration UI is not exposed as applied in this milestone. If formats differ, set devices to the same default format in Windows Sound settings.
        </p>
      </section>

      <section className="card">
        <div className="card-header-row">
          <div>
            <h3 className="card-title">Backup, diagnostics & beta feedback</h3>
            <p className="card-subtitle">Local-only tools (no automatic uploads)</p>
          </div>
        </div>
        {actionMsg && <div className="notice info" style={{ marginBottom: 12 }}><span>{actionMsg}</span></div>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button className="secondary-button" onClick={() => void handleBackup()} disabled={busy}>Export settings backup</button>
          <button className="secondary-button" onClick={() => void handleRestore()} disabled={busy}>Restore backup</button>
          <button className="secondary-button" onClick={() => void handleCopyDiagnostics()} disabled={busy}>Copy diagnostics</button>
        </div>
        <p className="muted small" style={{ marginBottom: 12 }}>Backup includes settings/profiles/soundboard metadata/recording history/AI model references (JSON). It does not delete or copy original audio/model files.</p>
        <div className="field">
          <label className="field-label" htmlFor="feedback-text">Beta feedback (saved locally)</label>
          <textarea id="feedback-text" className="select" style={{ minHeight: 90 }} value={feedbackText} onChange={(e) => setFeedbackText(e.target.value)} placeholder="Describe issue or feedback..." />
          <p className="muted small">Saving creates a local JSON report. Nothing is uploaded automatically.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="secondary-button" onClick={() => void handleSaveFeedback()} disabled={busy || !feedbackText.trim()}>Save feedback report</button>
        </div>
      </section>
    </div>
  );
}
