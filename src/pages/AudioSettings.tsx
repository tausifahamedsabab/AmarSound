import { useState } from 'react';
import { AlertCircle, Mic, RefreshCw, Settings2, Volume2 } from 'lucide-react';

const sampleRates = ['44.1 kHz', '48 kHz', '96 kHz'];
const bufferSizes = ['64 samples', '128 samples', '256 samples', '512 samples'];

export function AudioSettings() {
  const [sampleRate, setSampleRate] = useState('48 kHz');
  const [bufferSize, setBufferSize] = useState('256 samples');

  return (
    <div className="page-stack">
      <div className="notice info">
        <AlertCircle size={16} />
        <span>
          <strong>Audio engine not connected:</strong> Device detection and real audio configuration will be available when the native C++/JUCE engine is integrated. This screen shows the planned layout.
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
            <button className="btn-secondary" disabled title="Device refresh will work when the audio engine is connected">
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="input-device">Selected input</label>
            <select id="input-device" className="select" disabled>
              <option>No input devices detected (engine not connected)</option>
            </select>
            <p className="muted small">Common microphones, headsets, and USB audio interfaces will be supported.</p>
          </div>

          <div className="meter-block">
            <div className="meter-label-row">
              <span className="field-label">Input level</span>
              <span className="muted small">Unavailable</span>
            </div>
            <div className="meter" aria-label="Input level preview (inactive)">
              <div className="meter-fill" style={{ width: '0%' }} />
            </div>
            <p className="muted small">No fake microphone input is generated in this milestone.</p>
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
            <button className="btn-secondary" disabled title="Device refresh will work when the audio engine is connected">
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="output-device">Selected output</label>
            <select id="output-device" className="select" disabled>
              <option>No output devices detected (engine not connected)</option>
            </select>
            <p className="muted small">Output routing and monitoring will be configured through the native engine.</p>
          </div>

          <div className="meter-block">
            <div className="meter-label-row">
              <span className="field-label">Output level</span>
              <span className="muted small">Unavailable</span>
            </div>
            <div className="meter" aria-label="Output level preview (inactive)">
              <div className="meter-fill" style={{ width: '0%' }} />
            </div>
            <p className="muted small">No simulated audio processing or playback.</p>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-header-row">
          <div className="card-header">
            <div className="card-icon"><Settings2 size={18} /></div>
            <div>
              <h3 className="card-title">Audio configuration (planned)</h3>
              <p className="card-subtitle">These settings will apply when the native engine is connected</p>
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
            >
              {sampleRates.map((rate) => (
                <option key={rate} value={rate}>{rate}</option>
              ))}
            </select>
            <p className="muted small">UI preference only for now. Actual device support will be validated by the engine.</p>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="buffer-size">Buffer size</label>
            <select
              id="buffer-size"
              className="select"
              value={bufferSize}
              onChange={(e) => setBufferSize(e.target.value)}
            >
              {bufferSizes.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
            <p className="muted small">Lower values can reduce latency but may increase CPU load (applies in future engine).</p>
          </div>
        </div>

        <div className="divider" />
        <div className="detail-list">
          <div className="detail-row">
            <span className="muted">Audio backend</span>
            <span>Planned: Windows WASAPI (via native engine)</span>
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
