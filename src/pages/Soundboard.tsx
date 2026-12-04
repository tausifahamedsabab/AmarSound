import { useEffect, useMemo, useState } from 'react';
import { FolderOpen, Play, Square, Trash2, Volume2, Info, Pencil, RefreshCw } from 'lucide-react';
import { getAudioEngineStatus, soundboardImport, soundboardList, soundboardPlay, soundboardRemove, soundboardRename, soundboardSetVolume, soundboardStop, soundboardStopAll } from '@/services/audioService';
import type { SoundboardItem } from '@/types';

type UiSound = SoundboardItem & { playing?: boolean; volume: number };

export function Soundboard() {
  const [sounds, setSounds] = useState<UiSound[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [masterVolume, setMasterVolume] = useState(80);
  const [routeToPrimary, setRouteToPrimary] = useState(true);
  const [routeToMonitor, setRouteToMonitor] = useState(true);
  const [engineRunning, setEngineRunning] = useState(false);
  const [engineMsg, setEngineMsg] = useState('Checking engine...');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const selected = useMemo(() => sounds.find((s) => s.id === selectedId) ?? null, [sounds, selectedId]);

  const refresh = async () => {
    const items = await soundboardList();
    setSounds((prev) => {
      const prevMap = new Map(prev.map((p) => [p.id, p]));
      return items.map((i) => ({ ...i, playing: prevMap.get(i.id)?.playing ?? false, volume: prevMap.get(i.id)?.volume ?? 100 }));
    });
    if (!selectedId && items.length > 0) setSelectedId(items[0].id);
  };

  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    let mounted = true;
    const tick = async () => {
      try {
        const s = await getAudioEngineStatus();
        if (!mounted) return;
        setEngineRunning(s.running);
        setEngineMsg(s.message);
      } catch { /* ignore */ }
    };
    void tick();
    const t = window.setInterval(tick, 2000);
    return () => { mounted = false; window.clearInterval(t); };
  }, []);

  // Push master/routing settings to engine (best-effort)
  useEffect(() => {
    void soundboardSetVolume(masterVolume / 100, { routeToPrimary, routeToMonitor });
  }, [masterVolume, routeToPrimary, routeToMonitor]);

  const onImport = async () => {
    setError(null);
    const res = await soundboardImport();
    if (!res.ok) { setError(res.error || 'Import failed.'); return; }
    await refresh();
  };

  const onPlay = async (id: string) => {
    setError(null);
    setBusyId(id);
    const res = await soundboardPlay(id);
    setBusyId(null);
    if (!res.ok) { setError(res.error || 'Failed to play sound.'); return; }
    setSounds((prev) => prev.map((s) => s.id === id ? { ...s, playing: true, missing: false } : s));
  };

  const onStop = async (id: string) => {
    setBusyId(id);
    const res = await soundboardStop(id);
    setBusyId(null);
    if (!res.ok) setError(res.error || 'Failed to stop sound.');
    setSounds((prev) => prev.map((s) => s.id === id ? { ...s, playing: false } : s));
  };

  const onStopAll = async () => {
    const res = await soundboardStopAll();
    if (!res.ok) setError(res.error || 'Failed to stop all sounds.');
    setSounds((prev) => prev.map((s) => ({ ...s, playing: false })));
  };

  const onRemove = async (id: string) => {
    const res = await soundboardRemove(id);
    if (!res.ok) { setError(res.error || 'Failed to remove sound.'); return; }
    setSounds((prev) => prev.filter((s) => s.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const onRename = async (id: string) => {
    const name = renameValue.trim();
    if (!name) { setRenamingId(null); return; }
    const res = await soundboardRename(id, name);
    if (!res.ok) { setError(res.error || 'Rename failed.'); return; }
    setRenamingId(null);
    setRenameValue('');
    await refresh();
  };

  const onPerSoundVolume = async (id: string, vol: number) => {
    setSounds((prev) => prev.map((s) => s.id === id ? { ...s, volume: vol } : s));
    await soundboardSetVolume(masterVolume / 100, { soundId: id, soundVolume: vol / 100, routeToPrimary, routeToMonitor });
  };

  const fmtDur = (sec?: number) => {
    if (!sec || !Number.isFinite(sec)) return '--:--';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="page-stack">
      <div className={`notice ${error ? 'warning' : 'info'}`}>
        <Info size={16} />
        <span>
          <strong>Soundboard (native engine):</strong>{' '}
          {error ? error : (
            <>WAV playback is supported in this milestone (MP3/OGG not decoded by the native engine yet). Sounds are mixed by the native engine, so <strong>start audio passthrough</strong> in Audio Settings to hear them. {engineRunning ? 'Engine is running.' : `Engine status: ${engineMsg}`}</>
          )}
        </span>
      </div>

      <div className="grid-2-1">
        <section className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Soundboard</h3>
              <p className="card-subtitle">Import and play sounds (real native playback)</p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="secondary-button" onClick={() => void refresh()}><RefreshCw size={14} /> Refresh</button>
              <button className="secondary-button" onClick={() => void onImport()}><FolderOpen size={14} /> Import</button>
            </div>
          </div>

          <div className="sound-grid">
            {sounds.length === 0 && (
              <div className="muted small" style={{ padding: 12 }}>No sounds imported yet. Click <strong>Import</strong> to add WAV files.</div>
            )}
            {sounds.map((sound) => (
              <div key={sound.id} className={`sound-card ${selectedId === sound.id ? 'selected' : ''}`} onClick={() => setSelectedId(sound.id)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setSelectedId(sound.id); }}>
                <div className="sound-top">
                  <div>
                    <div className="sound-name">{sound.name}</div>
                    <div className="muted small">{sound.fileName}{sound.missing ? ' (missing)' : ''}</div>
                  </div>
                  <span className="chip">{sound.format?.toUpperCase() || 'AUDIO'}</span>
                </div>
                <div className="sound-meta">
                  <span className="muted small">{fmtDur(sound.durationSec)}</span>
                  <span className={`tiny-badge ${sound.playing ? 'accent' : ''}`}>{sound.playing ? 'Playing' : (sound.missing ? 'Missing' : 'Ready')}</span>
                </div>
                <div className="sound-actions" style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button className="play-btn" onClick={(e) => { e.stopPropagation(); void (sound.playing ? onStop(sound.id) : onPlay(sound.id)); }} disabled={busyId === sound.id || sound.missing} aria-label={sound.playing ? `Stop ${sound.name}` : `Play ${sound.name}`}>
                    {sound.playing ? <Square size={14} /> : <Play size={14} />}
                  </button>
                  <button className="secondary-button" style={{ padding: '6px 8px' }} onClick={(e) => { e.stopPropagation(); setRenamingId(sound.id); setRenameValue(sound.name); }} aria-label={`Rename ${sound.name}`}><Pencil size={13} /></button>
                  <button className="secondary-button" style={{ padding: '6px 8px' }} onClick={(e) => { e.stopPropagation(); void onRemove(sound.id); }} aria-label={`Remove ${sound.name}`}><Trash2 size={13} /></button>
                </div>
                {renamingId === sound.id && (
                  <div style={{ marginTop: 8, display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                    <input className="select" value={renameValue} onChange={(e) => setRenameValue(e.target.value)} />
                    <button className="secondary-button" onClick={() => void onRename(sound.id)}>Save</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Sound controls</h3>
              <p className="card-subtitle">Volume and routing (real)</p>
            </div>
            <div className="card-icon"><Volume2 size={18} /></div>
          </div>

          <div className="control-group">
            <div className="control-label-row">
              <label htmlFor="master-volume">Master soundboard volume</label>
              <span className="control-value">{masterVolume}%</span>
            </div>
            <input id="master-volume" type="range" min={0} max={100} value={masterVolume} onChange={(e) => setMasterVolume(Number(e.target.value))} />
          </div>

          <div className="control-group">
            <div className="control-label">Routing</div>
            <label className="toggle-row">
              <div><div className="control-label">Send to primary output</div><div className="muted small">Primary output (speakers/headphones or virtual cable input)</div></div>
              <button className={`toggle ${routeToPrimary ? 'on' : ''}`} onClick={() => setRouteToPrimary((v) => !v)} aria-pressed={routeToPrimary}><span className="toggle-thumb" /></button>
            </label>
            <label className="toggle-row" style={{ marginTop: 8 }}>
              <div><div className="control-label">Send to monitor output</div><div className="muted small">Only applies when monitor output is enabled in Audio Settings</div></div>
              <button className={`toggle ${routeToMonitor ? 'on' : ''}`} onClick={() => setRouteToMonitor((v) => !v)} aria-pressed={routeToMonitor}><span className="toggle-thumb" /></button>
            </label>
          </div>

          <div className="control-group">
            <div className="control-label-row">
              <label htmlFor="sound-volume">Selected sound volume</label>
              <span className="control-value">{selected ? `${selected.volume}%` : '—'}</span>
            </div>
            <input id="sound-volume" type="range" min={0} max={100} value={selected?.volume ?? 100} disabled={!selected} onChange={(e) => { if (selected) void onPerSoundVolume(selected.id, Number(e.target.value)); }} />
            <p className="muted small">{selected ? `Selected: ${selected.name}` : 'Select a sound to adjust its volume.'}</p>
          </div>

          <div className="divider" />
          <div className="button-row">
            <button className="secondary-button" onClick={() => void onStopAll()}><Square size={14} /> Stop all</button>
          </div>

          <div className="divider" />
          <div className="detail-list">
            <div className="detail-row"><span className="muted">Imported sounds</span><span>{sounds.length}</span></div>
            <div className="detail-row"><span className="muted">Playback path</span><span>Native engine mixer</span></div>
            <div className="detail-row"><span className="muted">Formats (this milestone)</span><span>WAV (PCM/float). MP3/OGG import accepted but not decoded yet.</span></div>
          </div>
        </section>
      </div>
    </div>
  );
}
