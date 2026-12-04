import { useState } from 'react';
import { Keyboard, Play, Square, Volume2, Info } from 'lucide-react';
import type { SoundItem } from '@/types';

const categories = ['All', 'Reactions', 'Memes', 'Alerts', 'Ambient'];

const sounds: SoundItem[] = [
  { id: 'airhorn', name: 'Air Horn', category: 'Reactions', duration: '0:02', hotkey: 'F1', isPlaceholder: true },
  { id: 'applause', name: 'Applause', category: 'Reactions', duration: '0:04', hotkey: 'F2', isPlaceholder: true },
  { id: 'rimshot', name: 'Rimshot', category: 'Reactions', duration: '0:01', hotkey: 'F3', isPlaceholder: true },
  { id: 'tada', name: 'Ta-da', category: 'Alerts', duration: '0:02', hotkey: 'F4', isPlaceholder: true },
  { id: 'notification', name: 'Notification', category: 'Alerts', duration: '0:01', hotkey: 'F5', isPlaceholder: true },
  { id: 'crickets', name: 'Crickets', category: 'Memes', duration: '0:03', hotkey: 'F6', isPlaceholder: true },
  { id: 'drumroll', name: 'Drum Roll', category: 'Reactions', duration: '0:03', hotkey: 'F7', isPlaceholder: true },
  { id: 'rain', name: 'Soft Rain', category: 'Ambient', duration: '0:05', hotkey: 'F8', isPlaceholder: true },
];

export function Soundboard() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [activeSoundId, setActiveSoundId] = useState<string | null>(null);
  const [localVolume, setLocalVolume] = useState(80);

  const filtered = sounds.filter((s) => activeCategory === 'All' || s.category === activeCategory);

  const handlePlayToggle = (id: string) => {
    // UI-only state: no audio file is loaded or played in this milestone.
    setActiveSoundId((current) => (current === id ? null : id));
  };

  return (
    <div className="page-stack">
      <div className="notice info">
        <Info size={16} />
        <span>
          <strong>UI preview:</strong> Sound cards and hotkeys are layout previews. No audio files are bundled and no sound is played in this milestone.
        </span>
      </div>

      <div className="grid-2-1">
        <section className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Sound library</h3>
              <p className="card-subtitle">Organize sounds for quick access</p>
            </div>
            <div className="muted small">{filtered.length} items</div>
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

          <div className="sound-grid">
            {filtered.map((sound) => {
              const isActive = activeSoundId === sound.id;
              return (
                <div key={sound.id} className={`sound-card ${isActive ? 'active' : ''}`}>
                  <div className="sound-top">
                    <div>
                      <div className="sound-name">{sound.name}</div>
                      <div className="muted small">{sound.category} · {sound.duration}</div>
                    </div>
                    <div className="hotkey-badge" title="Hotkey (preview)">
                      <Keyboard size={12} />
                      <span>{sound.hotkey}</span>
                    </div>
                  </div>
                  <div className="sound-actions">
                    <button
                      className={`btn-small ${isActive ? 'danger' : 'primary'}`}
                      onClick={() => handlePlayToggle(sound.id)}
                      aria-pressed={isActive}
                    >
                      {isActive ? <Square size={14} /> : <Play size={14} />}
                      {isActive ? 'Stop (preview)' : 'Play (preview)'}
                    </button>
                    <span className="muted small">{isActive ? 'Selected in UI' : 'No audio loaded'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Soundboard controls</h3>
              <p className="card-subtitle">Planned playback settings</p>
            </div>
            <div className="card-icon"><Volume2 size={18} /></div>
          </div>

          <div className="control-group">
            <div className="control-label-row">
              <label htmlFor="sb-volume">Soundboard volume</label>
              <span className="control-value">{localVolume}%</span>
            </div>
            <input
              id="sb-volume"
              type="range"
              min={0}
              max={100}
              value={localVolume}
              onChange={(e) => setLocalVolume(Number(e.target.value))}
            />
            <div className="range-scale"><span>0%</span><span>50%</span><span>100%</span></div>
          </div>

          <div className="divider" />
          <div className="detail-list">
            <div className="detail-row">
              <span className="muted">Playback engine</span>
              <span>Not connected</span>
            </div>
            <div className="detail-row">
              <span className="muted">Loaded sounds</span>
              <span>0 (no audio bundled)</span>
            </div>
            <div className="detail-row">
              <span className="muted">Hotkeys</span>
              <span>Display only (not bound)</span>
            </div>
          </div>

          <div className="divider" />
          <p className="muted small">
            In a future milestone, soundboard playback will be handled by a real audio pipeline. This screen only previews the layout and controls.
          </p>
        </section>
      </div>
    </div>
  );
}
