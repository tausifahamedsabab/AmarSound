import { ArrowRight, Mic, Volume2, Waves, Bot, Music2, ShieldCheck } from 'lucide-react';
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

  return (
    <div className="page-stack">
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
            Nothing here is pretending to process audio yet.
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
    </div>
  );
}
