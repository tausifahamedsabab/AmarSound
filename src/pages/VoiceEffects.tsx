import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Plus, RotateCcw, Save, Search, SlidersHorizontal, Sparkles, Trash2, Upload } from 'lucide-react';
import { getAudioEngineStatus, profilesDelete, profilesDuplicate, profilesExport, profilesImport, profilesList, profilesResetDefaults, profilesSave, profilesSetActive, setAudioEffects } from '@/services/audioService';
import type { AudioEffectsSettings, VoiceProfile } from '@/types';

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

const categories = ['All', 'Custom', 'Built-in'];

export function VoiceEffects() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [profiles, setProfiles] = useState<VoiceProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('default_clean');
  const [selectedProfileId, setSelectedProfileId] = useState<string>('default_clean');
  const [profileName, setProfileName] = useState('Default (Clean)');
  const [settings, setSettings] = useState<AudioEffectsSettings>(defaultSettings);
  const [engineConnected, setEngineConnected] = useState(false);
  const [engineRunning, setEngineRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Checking audio engine...');
  const [applyError, setApplyError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  const selectedProfile = useMemo(() => profiles.find((p) => p.id === selectedProfileId) || null, [profiles, selectedProfileId]);

  const loadProfiles = async (keepSelection = true) => {
    const state = await profilesList();
    const list = (state.profiles || []) as VoiceProfile[];
    setProfiles(list);
    const active = state.activeProfileId || list[0]?.id || 'default_clean';
    setActiveProfileId(active);
    const sel = keepSelection && selectedProfileId && list.some(p => p.id === selectedProfileId) ? selectedProfileId : active;
    setSelectedProfileId(sel);
    const p = list.find(x => x.id === sel) || list[0];
    if (p) {
      setProfileName(p.name);
      if (!dirty) setSettings({ ...defaultSettings, ...(p.settings || {}) });
    }
  };

  useEffect(() => { void loadProfiles(false); }, []);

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

  const update = (patch: Partial<AudioEffectsSettings>) => { setSettings((prev) => ({ ...prev, ...patch })); setDirty(true); };

  const filtered = profiles.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = activeCategory === 'All' || (activeCategory === 'Built-in' ? p.isDefault : !p.isDefault);
    return matchesSearch && matchesCategory;
  });

  const applyProfile = async (p: VoiceProfile) => {
    setSelectedProfileId(p.id);
    setProfileName(p.name);
    setSettings({ ...defaultSettings, ...(p.settings || {}) });
    setDirty(false);
    setApplyError(null);
    setNotice(null);
    // apply to real engine immediately via settings effect; also mark active
    const res = await profilesSetActive(p.id);
    if (res.ok && res.state) {
      setProfiles(res.state.profiles as VoiceProfile[]);
      setActiveProfileId(res.state.activeProfileId || p.id);
    }
    // Explicit apply confirmation
    const applyRes = await setAudioEffects({ ...defaultSettings, ...(p.settings || {}) });
    if (!applyRes.ok) setApplyError(applyRes.error || 'Engine rejected profile settings.');
    else setNotice(`Profile "" applied to the audio engine.`);
  };

  const onSave = async () => {
    const name = profileName.trim();
    if (!name) { setApplyError('Profile name is required.'); return; }
    setBusy(true);
    const res = await profilesSave({ id: selectedProfileId, name, settings, aiModelId: selectedProfile?.aiModelId ?? null, aiModelName: selectedProfile?.aiModelName ?? null });
    setBusy(false);
    if (!res.ok || !res.state) { setApplyError(res.error || 'Failed to save profile.'); return; }
    setProfiles(res.state.profiles as VoiceProfile[]);
    setActiveProfileId(res.state.activeProfileId || selectedProfileId);
    setSelectedProfileId(res.state.activeProfileId || selectedProfileId);
    setDirty(false);
    setNotice(`Profile "" saved.`);
  };

  const onSaveAsNew = async () => {
    const name = profileName.trim() || 'New Profile';
    setBusy(true);
    const res = await profilesSave({ name: name === (selectedProfile?.name || '') ? ` (Custom)` : name, settings, aiModelId: selectedProfile?.aiModelId ?? null, aiModelName: selectedProfile?.aiModelName ?? null });
    setBusy(false);
    if (!res.ok || !res.state) { setApplyError(res.error || 'Failed to save profile.'); return; }
    setProfiles(res.state.profiles as VoiceProfile[]);
    const newId = res.state.activeProfileId || selectedProfileId;
    setActiveProfileId(newId); setSelectedProfileId(newId);
    const p = (res.state.profiles as VoiceProfile[]).find(x => x.id === newId);
    if (p) setProfileName(p.name);
    setDirty(false);
    setNotice('New profile created.');
  };

  const onDuplicate = async () => { if (!selectedProfileId) return; setBusy(true); const res = await profilesDuplicate(selectedProfileId); setBusy(false); if (!res.ok || !res.state) { setApplyError(res.error || 'Duplicate failed.'); return; } setProfiles(res.state.profiles as VoiceProfile[]); const id = res.state.activeProfileId || selectedProfileId; setSelectedProfileId(id); setActiveProfileId(id); const p = (res.state.profiles as VoiceProfile[]).find(x=>x.id===id); if(p){ setProfileName(p.name); setSettings({ ...defaultSettings, ...(p.settings||{}) }); } setDirty(false); setNotice('Profile duplicated.'); };
  const onDelete = async () => { if (!selectedProfileId) return; if (selectedProfileId === 'default_clean') { setApplyError('Default profile cannot be deleted.'); return; } if (!window.confirm(`Delete profile ""? This cannot be undone.`)) return; setBusy(true); const res = await profilesDelete(selectedProfileId); setBusy(false); if (!res.ok || !res.state) { setApplyError(res.error || 'Delete failed.'); return; } setProfiles(res.state.profiles as VoiceProfile[]); const id = res.state.activeProfileId || 'default_clean'; setSelectedProfileId(id); setActiveProfileId(id); const p = (res.state.profiles as VoiceProfile[]).find(x=>x.id===id); if(p){ setProfileName(p.name); setSettings({ ...defaultSettings, ...(p.settings||{}) }); } setDirty(false); setNotice('Profile deleted.'); };
  const onExport = async () => { if (!selectedProfileId) return; const res = await profilesExport(selectedProfileId); if (!res.ok) setApplyError(res.error || 'Export failed.'); else if (!res.canceled) setNotice(`Profile exported: `); };
  const onImport = async () => { setBusy(true); const res = await profilesImport(); setBusy(false); if (!res.ok) { setApplyError(res.error || 'Import failed.'); return; } if (res.canceled) return; if (res.state) { setProfiles(res.state.profiles as VoiceProfile[]); const id = res.state.activeProfileId || selectedProfileId; setSelectedProfileId(id); setActiveProfileId(id); const p = (res.state.profiles as VoiceProfile[]).find(x=>x.id===id); if(p){ setProfileName(p.name); setSettings({ ...defaultSettings, ...(p.settings||{}) }); } setDirty(false); setNotice('Profile imported.'); } };
  const onResetDefaults = async () => { if (!window.confirm('Restore the Default (Clean) profile settings? This does not delete other profiles.')) return; setBusy(true); const res = await profilesResetDefaults(); setBusy(false); if (!res.ok || !res.state) { setApplyError(res.error || 'Reset failed.'); return; } setProfiles(res.state.profiles as VoiceProfile[]); setActiveProfileId('default_clean'); setSelectedProfileId('default_clean'); const p = (res.state.profiles as VoiceProfile[]).find(x=>x.id==='default_clean'); if (p) { setProfileName(p.name); setSettings({ ...defaultSettings, ...(p.settings||{}) }); } setDirty(false); setNotice('Default profile restored.'); };

  const selectedName = selectedProfile?.name ?? 'Custom';

  return (
    <div className="page-stack">
      <div className={`notice `}>
        <Sparkles size={16} />
        <span>
          <strong>{applyError ? 'Profile/engine error:' : (engineConnected ? 'Voice profiles:' : 'Engine not connected:')}</strong>{' '}
          {applyError ? applyError : (notice || (engineConnected ? `Profiles apply real DSP settings to the native engine. ` : statusMsg))}
        </span>
      </div>

      <div className="grid-2-1">
        <section className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Voice profiles</h3>
              <p className="card-subtitle">Save, manage, and apply real DSP parameter profiles</p>
            </div>
            <div className="search-input">
              <Search size={15} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search profiles" aria-label="Search profiles" />
            </div>
          </div>

          <div className="chip-row">
            {categories.map((cat) => (
              <button key={cat} className={`chip ${activeCategory === cat ? 'active' : ''}`} onClick={() => setActiveCategory(cat)}>
                {cat}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <input value={profileName} onChange={(e) => { setProfileName(e.target.value); setDirty(true); }} placeholder="Profile name" aria-label="Profile name" style={{ minWidth: 220 }} />
            <button className="secondary-button" onClick={() => void onSave()} disabled={busy}><Save size={14} /> Save</button>
            <button className="secondary-button" onClick={() => void onSaveAsNew()} disabled={busy}><Plus size={14} /> Save as new</button>
            <button className="secondary-button" onClick={() => void onDuplicate()} disabled={busy}><Copy size={14} /> Duplicate</button>
            <button className="secondary-button" onClick={() => void onDelete()} disabled={busy || selectedProfileId === 'default_clean'}><Trash2 size={14} /> Delete</button>
            <button className="secondary-button" onClick={() => void onImport()} disabled={busy}><Upload size={14} /> Import</button>
            <button className="secondary-button" onClick={() => void onExport()} disabled={busy}><Download size={14} /> Export</button>
            <button className="secondary-button" onClick={() => void onResetDefaults()} disabled={busy}><RotateCcw size={14} /> Restore default</button>
          </div>

          <div className="preset-grid">
            {filtered.map((p) => (
              <button key={p.id} className={`preset-card `} onClick={() => void applyProfile(p)}>
                <div className="preset-top">
                  <span className="preset-name">{p.name}</span>
                  <span className="preset-category">{p.isDefault ? 'Built-in' : 'Custom'}</span>
                </div>
                <p className="preset-desc">{p.isDefault ? 'Clean passthrough defaults.' : `DSP profile.`}</p>
                <div className="preset-footer">
                  <span className={`tiny-badge ${activeProfileId === p.id ? 'accent' : ''}`}>
                    {activeProfileId === p.id ? 'Active' : 'Profile'}
                  </span>
                  {dirty && selectedProfileId === p.id && <span className="tiny-badge muted-badge">Unsaved changes</span>}
                </div>
              </button>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 10 }}>Profiles are stored locally in app data (
oice-profiles.json). Import/export uses a JSON file. AI model reference is optional metadata only (no AI model files copied/downloaded).</p>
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
            Selected profile: <strong className="text-soft">{selectedName}</strong>{dirty ? ' (unsaved changes)' : ''}. 
            Saved settings: DSP parameters shown above (pitch/gain/EQ/robot/echo/reverb + enabled states). AI model reference is optional metadata only and does not enable unverified live AI conversion.
          </p>
        </section>
      </div>
    </div>
  );
}
