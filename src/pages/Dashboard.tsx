import { ArrowRight, Mic, Volume2, Waves, Bot, Music2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { recordHistoryDeleteEntry, recordHistoryList, recordHistoryOpenFolder, recordPause, recordPickPath, recordResume, recordStart, recordStatus, recordStop } from '@/services/audioService';
import type { RecordingHistoryEntry, RecordingStatus } from '@/types';
import BlurText from '@/components/BlurText';
import SpotlightCard from '@/components/SpotlightCard';
import { useAppInfo } from '@/hooks/useAppInfo';
import type { PageId } from '@/types';

const HERO_HEADLINE = 'Real-time voice changing, built the right way.';
let hasPlayedHeroHeadline = false;

type DashboardProps = {
  onNavigate: (page: PageId) => void;
};

export function Dashboard({ onNavigate }: DashboardProps) {
  const animateHeroHeadline = !hasPlayedHeroHeadline;
  const { engineStatus } = useAppInfo();
  const [recStatus, setRecStatus] = useState<RecordingStatus>({ active: false, paused: false });
  const [recSource, setRecSource] = useState('final_mix');
  const [recBitDepth, setRecBitDepth] = useState(16);
  const [recPath, setRecPath] = useState('');
  const [recError, setRecError] = useState<string | null>(null);
  const [recBusy, setRecBusy] = useState(false);
  const [history, setHistory] = useState<RecordingHistoryEntry[]>([]);
  const [setupDone, setSetupDone] = useState<boolean>(() => localStorage.getItem('amarsound.setupDone') === '1');
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupMsg, setSetupMsg] = useState<string | null>(null);

  const refreshHistory = async () => { setHistory(await recordHistoryList()); };
  useEffect(() => { void refreshHistory(); }, []);
  useEffect(() => {
    let mounted = true;
    const tick = async () => {
      const r = await recordStatus();
      if (!mounted) return;
      if (r.ok && r.status) setRecStatus(r.status);
    };
    void tick();
    const t = window.setInterval(tick, 1000);
    return () => { mounted = false; window.clearInterval(t); };
  }, []);

  const onPickRecPath = async () => { const r = await recordPickPath('amarsound-recording.wav'); if (r.ok && r.path) setRecPath(r.path); };
  const onStartRec = async () => {
    setRecError(null);
    if (!recPath) { setRecError('Choose an output WAV file first.'); return; }
    if (recStatus.active) { setRecError('A recording is already active.'); return; }
    setRecBusy(true);
    const r = await recordStart({ path: recPath, source: recSource, bitDepth: recBitDepth });
    setRecBusy(false);
    if (!r.ok) { setRecError(r.error || 'Failed to start recording.'); return; }
    setRecStatus({ active: true, paused: false, source: recSource, sampleRate: r.sampleRate, channels: r.channels, bitDepth: r.bitDepth, path: recPath, elapsedSec: 0 });
  };
  const onPauseRec = async () => { setRecBusy(true); const r = await recordPause(); setRecBusy(false); if (!r.ok) setRecError(r.error || 'Pause failed.'); };
  const onResumeRec = async () => { setRecBusy(true); const r = await recordResume(); setRecBusy(false); if (!r.ok) setRecError(r.error || 'Resume failed.'); };
  const onStopRec = async () => { setRecBusy(true); const r = await recordStop(); setRecBusy(false); if (!r.ok) { setRecError(r.error || 'Stop failed.'); return; } setRecStatus({ active: false, paused: false }); await refreshHistory(); };
  const fmtDur = (sec?: number) => { if (typeof sec !== 'number' || !isFinite(sec)) return '--:--'; const s = Math.max(0, Math.floor(sec)); const m = Math.floor(s/60); const rs = s%60; return String(m).padStart(2,'0') + ':' + String(rs).padStart(2,'0'); };

  const onSetupTest = async () => {
    setSetupBusy(true); setSetupMsg(null);
    try {
      const { startAudioPassthrough, stopAudioPassthrough, getAudioEngineStatus } = await import('@/services/audioService');
      const st = await getAudioEngineStatus();
      if (st.running) {
        const r = await stopAudioPassthrough();
        setSetupMsg(r.ok ? 'Test passthrough stopped.' : (r.error || 'Failed to stop test.'));
      } else {
        const r = await startAudioPassthrough('', ''); // system defaults
        setSetupMsg(r.ok ? 'Test passthrough started using system default devices. If you hear feedback, stop immediately and use headphones.' : (r.error || 'Failed to start test.'));
      }
    } catch (e) { setSetupMsg(e instanceof Error ? e.message : 'Test failed.'); }
    finally { setSetupBusy(false); }
  };
  const onSetupComplete = () => { localStorage.setItem('amarsound.setupDone', '1'); setSetupDone(true); };

  return (
    <div className="page-stack">
      {!setupDone && (
        <section className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">First-run setup (beta)</h3>
              <p className="card-subtitle">Quick checks before using AmarSound</p>
            </div>
          </div>
          <ul className="principles-list">
            <li><span className="bullet" />Select your microphone and output device in Audio Settings.</li>
            <li><span className="bullet" />For virtual microphone routing, install a compatible virtual audio device (e.g. VB-Cable) manually, then select it as output.</li>
            <li><span className="bullet" />Test passthrough with low volume/headphones. Stop immediately if you hear feedback.</li>
            <li><span className="bullet" />Available now: device selection, DSP effects, soundboard, recording, profiles. Not implemented/verified: live AI conversion, custom virtual mic driver.</li>
          </ul>
          {setupMsg && <div className="notice info" style={{ marginTop: 10 }}><span>{setupMsg}</span></div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <button className="secondary-button" onClick={() => onNavigate('audio-settings')}>Open Audio Settings</button>
            <button className="secondary-button" onClick={() => void onSetupTest()} disabled={setupBusy}>{engineStatus.running ? 'Stop test passthrough' : 'Test passthrough (default devices)'}</button>
            <button className="secondary-button" onClick={onSetupComplete}>Mark setup complete</button>
          </div>
        </section>
      )}

      <section className="hero-card">
        <div className="hero-copy">
          <p className="eyebrow">Welcome to AmarSound</p>
          {animateHeroHeadline ? (
            <BlurText
              as="h2"
              text={HERO_HEADLINE}
              className="hero-title"
              animateBy="words"
              direction="top"
              delay={45}
              stepDuration={0.28}
              blur={6}
              distance={18}
              trigger="load"
              onAnimationComplete={() => {
                hasPlayedHeroHeadline = true;
              }}
            />
          ) : (
            <h2 className="hero-title">{HERO_HEADLINE}</h2>
          )}
          <p className="hero-text">
            This is the AmarSound desktop foundation. The interface is ready for the next milestones:
            device detection, DSP voice effects, soundboard playback, and optional AI voice features.
            Some features are still in progress; unsupported features are labeled clearly.
          </p>
          <div className="hero-actions">
            <button className="btn-primary" onClick={() => onNavigate('voice-effects')}>
              Explore Voice Effects <ArrowRight size={16} />
            </button>
            <button className="btn-secondary" onClick={() => onNavigate('audio-settings')}>
              Open Audio Settings
            </button>
          </div>
        </div>
        <div className="hero-panel">
          <div className="hero-panel-title">Current status</div>
          <div className="status-list">
            <div className="status-row">
              <span className="status-label">Audio engine</span>
              <span className="status-value muted">
                {engineStatus.connected ? (engineStatus.running ? 'Connected (passthrough running)' : 'Connected (ready)') : 'Not connected'}
              </span>
            </div>
            <div className="status-row">
              <span className="status-label">Voice processing</span>
              <span className="status-value muted">Not implemented</span>
            </div>
            <div className="status-row">
              <span className="status-label">Virtual microphone</span>
              <span className="status-value muted">Future milestone</span>
            </div>
            <div className="status-row">
              <span className="status-label">AI real-time conversion</span>
              <span className="status-value muted">Future milestone</span>
            </div>
          </div>
        </div>
      </section>

      <section className="grid-3">
        <SpotlightCard className="card">
          <div className="card-header">
            <div className="card-icon"><Mic size={18} /></div>
            <div>
              <h3 className="card-title">Input device</h3>
              <p className="card-subtitle">Microphone source</p>
            </div>
          </div>
          <div className="device-placeholder">
            <div className="device-name">No device detected</div>
            <p className="muted small">
              Device detection will be provided by the native audio engine in a future milestone.
            </p>
          </div>
          <button className="link-btn" onClick={() => onNavigate('audio-settings')}>
            Configure input <ArrowRight size={14} />
          </button>
        </SpotlightCard>

        <SpotlightCard className="card">
          <div className="card-header">
            <div className="card-icon"><Volume2 size={18} /></div>
            <div>
              <h3 className="card-title">Output device</h3>
              <p className="card-subtitle">Monitoring / playback</p>
            </div>
          </div>
          <div className="device-placeholder">
            <div className="device-name">No device detected</div>
            <p className="muted small">
              Output routing will be configured once the native audio engine is connected.
            </p>
          </div>
          <button className="link-btn" onClick={() => onNavigate('audio-settings')}>
            Configure output <ArrowRight size={14} />
          </button>
        </SpotlightCard>

        <SpotlightCard className="card">
          <div className="card-header">
            <div className="card-icon"><Waves size={18} /></div>
            <div>
              <h3 className="card-title">Current voice preset</h3>
              <p className="card-subtitle">Effect selection</p>
            </div>
          </div>
          <div className="device-placeholder">
            <div className="device-name">None (Clean voice)</div>
            <p className="muted small">
              Presets are shown as UI previews. Real-time processing is not active in this milestone.
            </p>
          </div>
          <button className="link-btn" onClick={() => onNavigate('voice-effects')}>
            Browse presets <ArrowRight size={14} />
          </button>
        </SpotlightCard>
      </section>

      <section className="grid-2">
        <div className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Quick access</h3>
              <p className="card-subtitle">Jump to the main areas of AmarSound</p>
            </div>
          </div>
          <div className="quick-list">
            <button className="quick-item" onClick={() => onNavigate('voice-effects')}>
              <div className="quick-item-left">
                <div className="card-icon sm"><Waves size={16} /></div>
                <div>
                  <div className="quick-title">Voice Effects</div>
                  <div className="muted small">Preset library and effect controls (UI preview)</div>
                </div>
              </div>
              <ArrowRight size={16} className="muted" />
            </button>
            <button className="quick-item" onClick={() => onNavigate('soundboard')}>
              <div className="quick-item-left">
                <div className="card-icon sm"><Music2 size={16} /></div>
                <div>
                  <div className="quick-title">Soundboard</div>
                  <div className="muted small">Sound pads and hotkey layout (UI preview)</div>
                </div>
              </div>
              <ArrowRight size={16} className="muted" />
            </button>
            <button className="quick-item" onClick={() => onNavigate('ai-voices')}>
              <div className="quick-item-left">
                <div className="card-icon sm"><Bot size={16} /></div>
                <div>
                  <div className="quick-title">AI Voices</div>
                  <div className="muted small">Model library UI (future milestone)</div>
                </div>
              </div>
              <ArrowRight size={16} className="muted" />
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-header-row">
            <div>
              <h3 className="card-title">Public product principles</h3>
              <p className="card-subtitle">Built for users worldwide</p>
            </div>
            <div className="card-icon"><ShieldCheck size={18} /></div>
          </div>
          <ul className="principles-list">
            <li><span className="bullet" />Hardware-independent design (Intel/AMD CPUs, NVIDIA/AMD/Intel GPUs).</li>
            <li><span className="bullet" />CPU fallback when GPU acceleration is unavailable.</li>
            <li><span className="bullet" />Clear labels for preview vs. real functionality.</li>
            <li><span className="bullet" />No developer-machine-specific paths or assumptions.</li>
            <li><span className="bullet" />Virtual microphone and AI real-time conversion are future milestones.</li>
          </ul>
        </div>
      </section>

      <section className="card">
        <div className="card-header-row">
          <div>
            <h3 className="card-title">Recording (native engine)</h3>
            <p className="card-subtitle">Record real processed audio from the native engine (WAV). Start audio passthrough first.</p>
          </div>
        </div>
        {recError && <div className="notice warning" style={{ marginBottom: 12 }}><span>{recError}</span></div>}
        <div className="detail-list" style={{ marginBottom: 12 }}>
          <div className="detail-row"><span className="muted">Source</span><span>
            <select value={recSource} onChange={(e) => setRecSource(e.target.value)} disabled={recStatus.active || recBusy}>
              <option value="final_mix">Final mixed output (mic + soundboard)</option>
              <option value="mic_processed">Processed microphone (DSP, no soundboard)</option>
              <option value="mic_raw">Original microphone input (raw)</option>
              <option value="soundboard">Soundboard only</option>
            </select>
          </span></div>
          <div className="detail-row"><span className="muted">WAV bit depth</span><span>
            <select value={recBitDepth} onChange={(e) => setRecBitDepth(Number(e.target.value))} disabled={recStatus.active || recBusy}>
              <option value={16}>16-bit PCM</option>
              <option value={32}>32-bit float</option>
            </select>
          </span></div>
          <div className="detail-row"><span className="muted">Output file</span><span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{recPath || 'No file selected'}</span><button className="secondary-button" onClick={() => void onPickRecPath()} disabled={recStatus.active || recBusy}>Choose file</button></span></div>
          <div className="detail-row"><span className="muted">Status</span><span>{recStatus.active ? (recStatus.paused ? 'Paused' : 'Recording') : 'Idle'}{recStatus.active ? ' • ' + fmtDur(recStatus.elapsedSec) : ''}{typeof recStatus.framesDropped === 'number' && recStatus.framesDropped > 0 ? ' • dropped frames: ' + recStatus.framesDropped : ''}</span></div>
          <div className="detail-row"><span className="muted">Format (actual)</span><span>{recStatus.sampleRate ? (recStatus.sampleRate + ' Hz, ' + (recStatus.channels || 2) + ' ch, ' + (recStatus.bitDepth || 16) + '-bit') : 'Uses engine format when started'}</span></div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button className="secondary-button" onClick={() => void onStartRec()} disabled={recBusy || recStatus.active || !engineStatus.running}>Start</button>
          <button className="secondary-button" onClick={() => void onPauseRec()} disabled={recBusy || !recStatus.active || recStatus.paused}>Pause</button>
          <button className="secondary-button" onClick={() => void onResumeRec()} disabled={recBusy || !recStatus.active || !recStatus.paused}>Resume</button>
          <button className="secondary-button" onClick={() => void onStopRec()} disabled={recBusy || !recStatus.active}>Stop</button>
          <button className="secondary-button" onClick={() => void refreshHistory()} disabled={recBusy}>Refresh history</button>
        </div>
        <p className="muted small" style={{ marginBottom: 12 }}>Recording is done in the native engine (no browser audio capture). Live AI-converted source is not available (AI real-time not implemented). MP3 export is not supported.</p>

        <div className="detail-list">
          {history.length === 0 && <div className="muted small">No recordings yet.</div>}
          {history.map((h) => (
            <div key={h.id} className="detail-row" style={{ alignItems: 'flex-start' }}>
              <span style={{ minWidth: 220 }}>
                <strong className="text-soft">{h.fileName}</strong>
                <div className="muted small">{new Date(h.createdAt).toLocaleString()} • {h.source}</div>
              </span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="muted small">{fmtDur(h.durationSec)} • {typeof h.sizeBytes === 'number' ? Math.round(h.sizeBytes/1024) + ' KB' : 'size ?'}</span>
                <button className="secondary-button" onClick={() => void recordHistoryOpenFolder(h.path)}>Open location</button>
                <button className="secondary-button" onClick={async () => { await recordHistoryDeleteEntry(h.id); await refreshHistory(); }}>Remove from list</button>
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
