import { Bot, Cpu, Download, HardDrive, Info, Shield } from 'lucide-react';
import type { AiVoiceModel } from '@/types';

const models: AiVoiceModel[] = [
  {
    id: 'lite-natural',
    name: 'Natural Lite',
    quality: 'Light',
    size: '~150 MB (estimated)',
    status: 'coming-soon',
    description: 'Small model profile intended for lower-end CPUs. Real-time support depends on hardware.',
  },
  {
    id: 'studio-standard',
    name: 'Studio Standard',
    quality: 'Standard',
    size: '~600 MB (estimated)',
    status: 'coming-soon',
    description: 'Balanced quality and performance profile for mid-range systems.',
  },
  {
    id: 'pro-hd',
    name: 'Pro HD',
    quality: 'High',
    size: '~1.5 GB (estimated)',
    status: 'coming-soon',
    description: 'Higher-quality profile for capable hardware. GPU acceleration may be used when supported.',
  },
];

const qualityColor: Record<AiVoiceModel['quality'], string> = {
  Light: 'badge-green',
  Standard: 'badge-purple',
  High: 'badge-amber',
};

export function AIVoices() {
  return (
    <div className="page-stack">
      <div className="notice warning">
        <Info size={16} />
        <span>
          <strong>Future milestone:</strong> AI voice conversion is not implemented in AmarSound yet. This page is a UI preview only. No models are downloaded and no AI processing runs.
        </span>
      </div>

      <div className="grid-3">
        <div className="card mini-stat">
          <div className="card-icon"><Cpu size={18} /></div>
          <div>
            <div className="mini-stat-label">Runtime detection</div>
            <div className="mini-stat-value">Planned</div>
            <div className="muted small">CPU/GPU capabilities will be detected at runtime.</div>
          </div>
        </div>
        <div className="card mini-stat">
          <div className="card-icon"><Shield size={18} /></div>
          <div>
            <div className="mini-stat-label">CPU fallback</div>
            <div className="mini-stat-value">Required</div>
            <div className="muted small">AI features must work gracefully without a compatible GPU.</div>
          </div>
        </div>
        <div className="card mini-stat">
          <div className="card-icon"><HardDrive size={18} /></div>
          <div>
            <div className="mini-stat-label">Model storage</div>
            <div className="mini-stat-value">Separate</div>
            <div className="muted small">Downloaded models will be stored separately from app binaries.</div>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-header-row">
          <div>
            <h3 className="card-title">AI voice model library</h3>
            <p className="card-subtitle">Planned model profiles for different hardware tiers</p>
          </div>
          <div className="muted small">No downloads available</div>
        </div>

        <div className="model-list">
          {models.map((model) => (
            <div key={model.id} className="model-card">
              <div className="model-main">
                <div className="model-icon">
                  <Bot size={20} />
                </div>
                <div className="model-info">
                  <div className="model-title-row">
                    <h4 className="model-name">{model.name}</h4>
                    <span className={`tiny-badge ${qualityColor[model.quality]}`}>{model.quality}</span>
                    <span className="tiny-badge muted-badge">{model.status === 'coming-soon' ? 'Coming soon' : 'Not downloaded'}</span>
                  </div>
                  <p className="muted small">{model.description}</p>
                  <div className="model-meta">
                    <span>Size: {model.size}</span>
                    <span>Availability: Not available in this milestone</span>
                  </div>
                </div>
              </div>
              <div className="model-actions">
                <button className="btn-secondary" disabled title="Model downloads are not implemented yet">
                  <Download size={14} />
                  Download
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-header-row">
          <div>
            <h3 className="card-title">Hardware & performance notes</h3>
            <p className="card-subtitle">How AmarSound will approach AI features responsibly</p>
          </div>
        </div>
        <ul className="principles-list">
          <li><span className="bullet" />Support Intel and AMD CPUs; provide CPU inference as a fallback.</li>
          <li><span className="bullet" />Support NVIDIA, AMD, and Intel GPUs through compatible backends (when available).</li>
          <li><span className="bullet" />Detect hardware at runtime; never assume a specific GPU model or VRAM capacity.</li>
          <li><span className="bullet" />Offer performance vs. quality choices and handle low RAM/VRAM gracefully.</li>
          <li><span className="bullet" />Do not promise real-time AI conversion on hardware that cannot support it.</li>
        </ul>
      </section>
    </div>
  );
}
