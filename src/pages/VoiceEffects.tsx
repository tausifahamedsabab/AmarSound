import { useState } from 'react';
import { Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { VoicePreset } from '@/types';

const categories = ['All', 'Popular', 'Character', 'Utility', 'Fun'];

const presets: VoicePreset[] = [
  { id: 'clean', name: 'Clean Voice', category: 'Utility', description: 'No effect. Natural passthrough (when engine is connected).', enabled: true, isPlaceholder: true },
  { id: 'deep', name: 'Deep Voice', category: 'Popular', description: 'Lower pitch for a deeper tone.', enabled: false, isPlaceholder: true },
  { id: 'bright', name: 'Bright Voice', category: 'Popular', description: 'A lighter, brighter character.', enabled: false, isPlaceholder: true },
  { id: 'radio', name: 'Radio', category: 'Utility', description: 'Broadcast-style EQ and presence.', enabled: false, isPlaceholder: true },
  { id: 'robot', name: 'Robot', category: 'Character', description: 'Mechanical, synthetic voice texture.', enabled: false, isPlaceholder: true },
  { id: 'echo', name: 'Echo', category: 'Fun', description: 'Spacious echo for dramatic effect.', enabled: false, isPlaceholder: true },
  { id: 'whisper', name: 'Soft Whisper', category: 'Character', description: 'Gentle, airy voice style.', enabled: false, isPlaceholder: true },
  { id: 'stage', name: 'Stage', category: 'Utility', description: 'Louder, clearer presence for streaming.', enabled: false, isPlaceholder: true },
];

export function VoiceEffects() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [selectedPreset, setSelectedPreset] = useState('clean');
  const [effectsEnabled, setEffectsEnabled] = useState(false);
  const [pitch, setPitch] = useState(0);
  const [formant, setFormant] = useState(0);
  const [mix, setMix] = useState(100);

  const filtered = presets.filter((p) => {
    const matchesCategory = activeCategory === 'All' || p.category === activeCategory;
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="page-stack">
      <div className="notice info">
        <Sparkles size={16} />
        <span>
          <strong>UI preview:</strong> Voice effects are not processing audio yet. Controls below show the planned interface for the native DSP engine.
        </span>
      </div>

      <div className="grid-2-1">
        <section className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Preset library</h3>
              <p className="card-subtitle">Choose a voice style (preview only)</p>
            </div>
            <div className="search-input">
              <Search size={15} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search presets"
                aria-label="Search presets"
              />
            </div>
          </div>

          <div className="chip-row">
            {categories.map((cat) => (
              <button
                key={cat}
                className={`chip ${activeCategory === cat ? 'active' : ''}`}
                onClick={() => setActiveCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="preset-grid">
            {filtered.map((preset) => (
              <button
                key={preset.id}
                className={`preset-card ${selectedPreset === preset.id ? 'selected' : ''}`}
                onClick={() => setSelectedPreset(preset.id)}
              >
                <div className="preset-top">
                  <span className="preset-name">{preset.name}</span>
                  <span className="preset-category">{preset.category}</span>
                </div>
                <p className="preset-desc">{preset.description}</p>
                <div className="preset-footer">
                  <span className={`tiny-badge ${selectedPreset === preset.id ? 'accent' : ''}`}>
                    {selectedPreset === preset.id ? 'Selected' : 'Preview'}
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
              <p className="card-subtitle">Planned DSP controls</p>
            </div>
            <div className="card-icon"><SlidersHorizontal size={18} /></div>
          </div>

          <div className="control-group">
            <label className="toggle-row">
              <div>
                <div className="control-label">Enable voice effects</div>
                <div className="muted small">UI toggle only (no audio engine connected)</div>
              </div>
              <button
                className={`toggle ${effectsEnabled ? 'on' : ''}`}
                onClick={() => setEffectsEnabled((v) => !v)}
                aria-pressed={effectsEnabled}
                aria-label="Enable voice effects"
              >
                <span className="toggle-thumb" />
              </button>
            </label>
          </div>

          <div className="control-group">
            <div className="control-label-row">
              <label htmlFor="pitch">Pitch</label>
              <span className="control-value">{pitch > 0 ? `+${pitch}` : pitch}</span>
            </div>
            <input id="pitch" type="range" min={-12} max={12} value={pitch} onChange={(e) => setPitch(Number(e.target.value))} />
            <div className="range-scale"><span>-12</span><span>0</span><span>+12</span></div>
          </div>

          <div className="control-group">
            <div className="control-label-row">
              <label htmlFor="formant">Formant</label>
              <span className="control-value">{formant > 0 ? `+${formant}` : formant}</span>
            </div>
            <input id="formant" type="range" min={-10} max={10} value={formant} onChange={(e) => setFormant(Number(e.target.value))} />
            <div className="range-scale"><span>-10</span><span>0</span><span>+10</span></div>
          </div>

          <div className="control-group">
            <div className="control-label-row">
              <label htmlFor="mix">Effect mix</label>
              <span className="control-value">{mix}%</span>
            </div>
            <input id="mix" type="range" min={0} max={100} value={mix} onChange={(e) => setMix(Number(e.target.value))} />
            <div className="range-scale"><span>0%</span><span>50%</span><span>100%</span></div>
          </div>

          <div className="divider" />
          <p className="muted small">
            Selected preset: <strong className="text-soft">{presets.find((p) => p.id === selectedPreset)?.name}</strong>.
            These settings are local UI state only and do not affect microphone audio.
          </p>
        </section>
      </div>
    </div>
  );
}
