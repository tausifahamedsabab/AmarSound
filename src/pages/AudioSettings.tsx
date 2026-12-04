import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Mic, Play, RefreshCw, Settings2, Square, Volume2 } from 'lucide-react';
import { getAudioEngineStatus, listAudioDevices, startAudioPassthrough, stopAudioPassthrough } from '@/services/audioService';
import type { AudioDevice, AudioEngineStatus } from '@/types';

const sampleRates = ['44.1 kHz', '48 kHz', '96 kHz'];
const bufferSizes = ['64 samples', '128 samples', '256 samples', '512 samples'];

const defaultStatus: AudioEngineStatus = {
  connected: false,
  running: false,
  message: 'Checking native audio engine status...',
};

export function AudioSettings() {
  const [sampleRate, setSampleRate] = useState('48 kHz');
  const [bufferSize, setBufferSize] = useState('256 samples');
  const [inputs, setInputs] = useState<AudioDevice[]>([]);
  const [outputs, setOutputs] = useState<AudioDevice[]>([]);
  const [selectedInput, setSelectedInput] = useState('');
  const [selectedOutput, setSelectedOutput] = useState('');
  const [status, setStatus] = useState<AudioEngineStatus>(defaultStatus);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasDevices = inputs.length > 0 && outputs.length > 0;

  const selectedInputName = useMemo(
    () => inputs.find((d) => d.id === selectedInput)?.name ?? 'System default input',
    [inputs, selectedInput],
  );
  const selectedOutputName = useMemo(
    () => outputs.find((d) => d.id === selectedOutput)?.name ?? 'System default output',
    [outputs, selectedOutput],
  );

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
      const [list, nextStatus] = await Promise.all([listAudioDevices(), getAudioEngineStatus()]);
      setInputs(list.inputs);
      setOutputs(list.outputs);
      setStatus(nextStatus);

      setSelectedInput((prev) => {
        if (prev && list.inputs.some((d) => d.id === prev)) return prev;
        return list.inputs.find((d) => d.isDefault)?.id ?? list.inputs[0]?.id ?? '';
      });
      setSelectedOutput((prev) => {
        if (prev && list.outputs.some((d) => d.id === prev)) return prev;
        return list.outputs.find((d) => d.isDefault)?.id ?? list.outputs[0]?.id ?? '';
      });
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

  async function handleStartStop() {
    setBusy(true);
    setError(null);
    try {
      if (status.running) {
        const result = await stopAudioPassthrough();
        if (!result.ok) setError(result.error || 'Failed to stop passthrough.');
      } else {
        // Safety note: passthrough to speakers can cause feedback.
        const result = await startAudioPassthrough(selectedInput, selectedOutput);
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
                <h3 className="card-title">Output device</h3>
                <p className="card-subtitle">Speakers or headphones</p>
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
            <span className="muted">Selected output</span>
            <span>{selectedOutputName}</span>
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
              <h3 className="card-title">Audio configuration (planned)</h3>
              <p className="card-subtitle">These settings are UI-only in this milestone (engine uses device defaults)</p>
            </div>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="sample-rate">Sample rate</label>
            <select
              id="sample-rate"
              className="select"
              value={sampleRate}
              onChange={(e) => setSampleRate(e.target.value)}
              disabled={status.running}
            >
              {sampleRates.map((rate) => (
                <option key={rate} value={rate}>{rate}</option>
              ))}
            </select>
            <p className="muted small">UI preference only for now. Actual device format is chosen by Windows/WASAPI.</p>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="buffer-size">Buffer size</label>
            <select
              id="buffer-size"
              className="select"
              value={bufferSize}
              onChange={(e) => setBufferSize(e.target.value)}
              disabled={status.running}
            >
              {bufferSizes.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
            <p className="muted small">UI preference only for now. Engine uses a fixed internal buffer in this milestone.</p>
          </div>
        </div>

        <div className="divider" />
        <div className="detail-list">
          <div className="detail-row">
            <span className="muted">Audio backend</span>
            <span>Native Windows WASAPI sidecar (C++/MinGW build)</span>
          </div>
          <div className="detail-row">
            <span className="muted">Virtual microphone</span>
            <span>Future milestone (not implemented)</span>
          </div>
          <div className="detail-row">
            <span className="muted">Compatibility target</span>
            <span>Windows 10/11, common mics/speakers/headsets/interfaces</span>
          </div>
        </div>
      </section>
    </div>
  );
}
