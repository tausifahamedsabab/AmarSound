import { useEffect, useMemo, useState } from 'react';
import { Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import { getAudioEngineStatus, setAudioEffects } from '@/services/audioService';
import type { AudioEffectsSettings, VoicePreset } from '@/types';

const categories = ['All', 'Popular', 'Character', 'Utility', 'Fun'];

type PresetDef = VoicePreset & { settings: Partial<AudioEffectsSettings> };

const presets: PresetDef[] = [
  { id: 'clean', name: 'Clean Voice', category: 'Utility', description: 'No effect. Natural passthrough.', enabled: true, isPlaceholder: false, settings: { enabled: false, pitchSemitones: 0, bassDb: 0, trebleDb: 0, robotEnabled: false, echoEnabled: false, reverbEnabled: false, inputGainDb: 0, outputGainDb: 0 } },
  { id: 'deep', name: 'Deep Voice', category: 'Popular', description: 'Lower pitch for a deeper tone.', enabled: false, isPlaceholder: false, settings: { enabled: true, pitchSemitones: -3, bassDb: 2, trebleDb: -1, robotEnabled: false, echoEnabled: false, reverbEnabled: false } },
  { id: 'bright', name: 'Bright Voice', category: 'Popular', description: 'A lighter, brighter character.', enabled: false, isPlaceholder: false, settings: { enabled: true, pitchSemitones: 2, bassDb: -1, trebleDb: 3, robotEnabled: false, echoEnabled: false, reverbEnabled: false } },
  { id: 'radio', name: 'Radio', category: 'Utility', description: 'Broadcast-style EQ and presence.', enabled: false, isPlaceholder: false, settings: { enabled: true, pitchSemitones: 0, bassDb: -2, trebleDb: 4, robotEnabled: false, echoEnabled: false, reverbEnabled: false, inputGainDb: 2 } },
  { id: 'robot', name: 'Robot', category: 'Character', description: 'Mechanical, synthetic voice texture.', enabled: false, isPlaceholder: false, settings: { enabled: true, pitchSemitones: 0, robotEnabled: true, robotMix: 0.85, echoEnabled: false, reverbEnabled: false, bassDb: 1 } },
  { id: 'echo', name: 'Echo', category: 'Fun', description: 'Spacious echo for dramatic effect.', enabled: false, isPlaceholder: false, settings: { enabled: true, pitchSemitones: 0, echoEnabled: true, echoMix: 0.3, echoDelayMs: 260, echoFeedback: 0.3, reverbEnabled: false, robotEnabled: false } },
  { id: 'reverb', name: 'Hall Reverb', category: 'Character', description: 'Roomy reverb effect.', enabled: false, isPlaceholder: false, settings: { enabled: true, pitchSemitones: 0, reverbEnabled: true, reverbMix: 0.25, echoEnabled: false, robotEnabled: false } },
  { id: 'stage', name: 'Stage', category: 'Utility', description: 'Louder, clearer presence.', enabled: false, isPlaceholder: false, settings: { enabled: true, pitchSemitones: 0, bassDb: 1, trebleDb: 2, inputGainDb: 2, outputGainDb: 1, reverbEnabled: true, reverbMix: 0.08 } },
];

const defaultSettings: AudioEffectsSettings = {
  enabled: false,
  pitchSemitones: 0,
  inputGainDb: 0,
  outputGainDb: 0,
  bassDb: 0,
  trebleDb: 0,
  robotEnabled: false,
  robotMix: 0.8,
  echoEnabled: false,
  echoMix: 0.25,
  echoDelayMs: 220,
  echoFeedback: 0.25,
  reverbEnabled: false,
  reverbMix: 0.2,
};

export function VoiceEffects() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [selectedPreset, setSelectedPreset] = useState('clean');
  const [settings, setSettings] = useState<AudioEffectsSettings>(defaultSettings);
  const [engineConnected, setEngineConnected] = useState(false);
  const [engineRunning, setEngineRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Checking audio engine...');
  const [applyError, setApplyError] = useState<string | null>(null);

  const filtered = presets.filter((p) => {
    const matchesCategory = activeCategory === 'All' || p.category === activeCategory;
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const s = await getAudioEngineStatus();
        if (!mounted) return;
        setEngineConnected(s.connected);
        setEngineRunning(s.running);
        setStatusMsg(s.message);
      } catch {
        if (!mounted) return;
        setEngineConnected(false);
      }
    };
    void load();
    const t = window.setInterval(load, 2000);
    return () => { mounted = false; window.clearInterval(t); };
  }, []);

  // Push settings to engine whenever they change.
  useEffect(() => {
    let cancelled = false;
    const apply = async () => {
      const res = await setAudioEffects(settings);
      if (!cancelled && !res.ok) setApplyError(res.error || 'Failed to apply audio effects.');
      if (!cancelled && res.ok) setApplyError(null);
    };
    void apply();
    return () => { cancelled = true; };
  }, [settings]);

  const update = (patch: Partial<AudioEffectsSettings>) => setSettings((prev) => ({ ...prev, ...patch }));

  const applyPreset = (preset: PresetDef) => {
    setSelectedPreset(preset.id);
    setSettings((prev) => ({ ...prev, ...defaultSettings, ...preset.settings }));
  };

  const selectedName = useMemo(() => presets.find((p) => p.id === selectedPreset)?.name ?? 'Custom', [selectedPreset]);

  return (
    <div className="page-stack">
      <div className={`notice ${applyError ? 'warning' : 'info'}`}>
        <Sparkles size={16} />
        <span>
          <strong>{engineConnected ? 'Real DSP controls:' : 'Engine not connected:'}</strong>{' '}
          {applyError
            ? applyError
            : engineConnected
              ? `Changes are sent to the native WASAPI DSP engine. ${engineRunning ? 'Passthrough is running.' : 'Start passthrough in Audio Settings to hear processed audio.'}`
              : statusMsg}
        </span>
      </div>

      <div className="grid-2-1">
        <section className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Preset library</h3>
              <p className="card-subtitle">Choose a voice style (applies real DSP parameters)</p>
            </div>
            <div className="search-input">
              <Search size={15} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search presets" aria-label="Search presets" />
            </div>
          </div>

          <div className="chip-row">
            {categories.map((cat) => (
              <button key={cat} className={`chip ${activeCategory === cat ? 'active' : ''}`} onClick={() => setActiveCategory(cat)}>
                {cat}
              </button>
            ))}
          </div>

          <div className="preset-grid">
            {filtered.map((preset) => (
              <button key={preset.id} className={`preset-card ${selectedPreset === preset.id ? 'selected' : ''}`} onClick={() => applyPreset(preset)}>
                <div className="preset-top">
                  <span className="preset-name">{preset.name}</span>
                  <span className="preset-category">{preset.category}</span>
                </div>
                <p className="preset-desc">{preset.description}</p>
                <div className="preset-footer">
                  <span className={`tiny-badge ${selectedPreset === preset.id ? 'accent' : ''}`}>
                    {selectedPreset === preset.id ? 'Selected' : 'Preset'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Effect controls</h3>
              <p className="card-subtitle">Real DSP controls (native engine)</p>
            </div>
            <div className="card-icon"><SlidersHorizontal size={18} /></div>
          </div>

          <div className="control-group">
            <label className="toggle-row">
              <div>
                <div className="control-label">Enable voice effects</div>
                <div className="muted small">Applies DSP chain when passthrough is running</div>
              </div>
              <button className={`toggle ${settings.enabled ? 'on' : ''}`} onClick={() => update({ enabled: !settings.enabled })} aria-pressed={settings.enabled} aria-label="Enable voice effects">
                <span className="toggle-thumb" />
              </button>
            </label>
          </div>

          <div className="control-group">
            <div className="control-label-row"><label htmlFor="pitch">Pitch (semitones)</label><span className="control-value">{settings.pitchSemitones > 0 ? `+${settings.pitchSemitones}` : settings.pitchSemitones}</span></div>
            <input id="pitch" type="range" min={-12} max={12} step={1} value={settings.pitchSemitones} onChange={(e) => update({ pitchSemitones: Number(e.target.value) })} />
            <div className="range-scale"><span>-12</span><span>0</span><span>+12</span></div>
            <p className="muted small">Basic real-time pitch shifter (simple delay-line/granular). Quality is functional, not studio-grade.</p>
          </div>

          <div className="control-group">
            <div className="control-label-row"><label htmlFor="ingain">Input gain</label><span className="control-value">{settings.inputGainDb} dB</span></div>
            <input id="ingain" type="range" min={-24} max={24} step={1} value={settings.inputGainDb} onChange={(e) => update({ inputGainDb: Number(e.target.value) })} />
          </div>

          <div className="control-group">
            <div className="control-label-row"><label htmlFor="outgain">Output volume</label><span className="control-value">{settings.outputGainDb} dB</span></div>
            <input id="outgain" type="range" min={-24} max={24} step={1} value={settings.outputGainDb} onChange={(e) => update({ outputGainDb: Number(e.target.value) })} />
          </div>

          <div className="control-group">
            <div className="control-label-row"><label htmlFor="bass">Bass</label><span className="control-value">{settings.bassDb} dB</span></div>
            <input id="bass" type="range" min={-12} max={12} step={1} value={settings.bassDb} onChange={(e) => update({ bassDb: Number(e.target.value) })} />
          </div>

          <div className="control-group">
            <div className="control-label-row"><label htmlFor="treble">Treble</label><span className="control-value">{settings.trebleDb} dB</span></div>
            <input id="treble" type="range" min={-12} max={12} step={1} value={settings.trebleDb} onChange={(e) => update({ trebleDb: Number(e.target.value) })} />
          </div>

          <div className="divider" />
          <div className="control-group">
            <label className="toggle-row">
              <div><div className="control-label">Robot voice</div><div className="muted small">Ring-modulation DSP effect</div></div>
              <button className={`toggle ${settings.robotEnabled ? 'on' : ''}`} onClick={() => update({ robotEnabled: !settings.robotEnabled })} aria-pressed={settings.robotEnabled} aria-label="Enable robot voice"><span className="toggle-thumb" /></button>
            </label>
            <div className="control-label-row" style={{ marginTop: 10 }}><label htmlFor="robotMix">Robot mix</label><span className="control-value">{Math.round(settings.robotMix * 100)}%</span></div>
            <input id="robotMix" type="range" min={0} max={100} value={Math.round(settings.robotMix * 100)} onChange={(e) => update({ robotMix: Number(e.target.value) / 100 })} />
          </div>

          <div className="control-group">
            <label className="toggle-row">
              <div><div className="control-label">Echo</div><div className="muted small">Delay + feedback (safe limits)</div></div>
              <button className={`toggle ${settings.echoEnabled ? 'on' : ''}`} onClick={() => update({ echoEnabled: !settings.echoEnabled })} aria-pressed={settings.echoEnabled} aria-label="Enable echo"><span className="toggle-thumb" /></button>
            </label>
            <div className="control-label-row" style={{ marginTop: 10 }}><label htmlFor="echoMix">Echo mix</label><span className="control-value">{Math.round(settings.echoMix * 100)}%</span></div>
            <input id="echoMix" type="range" min={0} max={100} value={Math.round(settings.echoMix * 100)} onChange={(e) => update({ echoMix: Number(e.target.value) / 100 })} />
            <div className="control-label-row" style={{ marginTop: 10 }}><label htmlFor="echoDelay">Delay</label><span className="control-value">{settings.echoDelayMs} ms</span></div>
            <input id="echoDelay" type="range" min={20} max={800} value={settings.echoDelayMs} onChange={(e) => update({ echoDelayMs: Number(e.target.value) })} />
            <div className="control-label-row" style={{ marginTop: 10 }}><label htmlFor="echoFb">Feedback</label><span className="control-value">{Math.round(settings.echoFeedback * 100)}%</span></div>
            <input id="echoFb" type="range" min={0} max={85} value={Math.round(settings.echoFeedback * 100)} onChange={(e) => update({ echoFeedback: Number(e.target.value) / 100 })} />
          </div>

          <div className="control-group">
            <label className="toggle-row">
              <div><div className="control-label">Reverb</div><div className="muted small">Simple room reverb (DSP)</div></div>
              <button className={`toggle ${settings.reverbEnabled ? 'on' : ''}`} onClick={() => update({ reverbEnabled: !settings.reverbEnabled })} aria-pressed={settings.reverbEnabled} aria-label="Enable reverb"><span className="toggle-thumb" /></button>
            </label>
            <div className="control-label-row" style={{ marginTop: 10 }}><label htmlFor="reverbMix">Reverb mix</label><span className="control-value">{Math.round(settings.reverbMix * 100)}%</span></div>
            <input id="reverbMix" type="range" min={0} max={60} value={Math.round(settings.reverbMix * 100)} onChange={(e) => update({ reverbMix: Number(e.target.value) / 100 })} />
          </div>

          <div className="divider" />
          <p className="muted small">
            Selected preset: <strong className="text-soft">{selectedName}</strong>. Formant shifting is not implemented in this milestone.
            For safety, use headphones and low volume when testing live passthrough.
          </p>
        </section>
      </div>
    </div>
  );
}
