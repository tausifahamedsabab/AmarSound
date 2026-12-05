import {
  AudioLines,
  Bot,
  LayoutDashboard,
  Music2,
  Settings2,
  Waves,
} from 'lucide-react';
import type { NavItem, PageId } from '@/types';

const navItems: Array<NavItem & { icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', description: 'Overview', icon: LayoutDashboard },
  { id: 'voice-effects', label: 'Voice Effects', description: 'Presets & controls', icon: Waves },
  { id: 'soundboard', label: 'Soundboard', description: 'Sounds & hotkeys', icon: Music2 },
  { id: 'ai-voices', label: 'AI Voices', description: 'Model library', icon: Bot },
  { id: 'audio-settings', label: 'Audio Settings', description: 'Devices & audio', icon: Settings2 },
];

type SidebarProps = {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  appVersion: string;
  engineConnected: boolean;
};

export function Sidebar({ activePage, onNavigate, appVersion, engineConnected }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <AudioLines size={22} />
        </div>
        <div className="brand-text">
          <span className="brand-name">AmarSound</span>
          <span className="brand-tagline">Voice Changer &amp; Soundboard</span>
        </div>
      </div>

      <div className="sidebar-section-label">Workspace</div>
      <nav className="nav" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activePage;
          return (
            <button
              key={item.id}
              className={`nav-item ${isActive ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="nav-icon">
                <Icon size={18} />
              </span>
              <span className="nav-labels">
                <span className="nav-label">{item.label}</span>
                <span className="nav-description">{item.description}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <div className="engine-pill" title={engineConnected ? 'Engine connected' : 'Engine not connected'}>
          <span className={`status-dot ${engineConnected ? 'online' : 'offline'}`} />
          <span>{engineConnected ? 'Audio engine connected' : 'Audio engine not connected'}</span>
        </div>
        <div className="sidebar-meta">
          <span>AmarSound</span>
          <span className="muted">v{appVersion}</span>
        </div>
        <div className="sidebar-note">Windows desktop build (some features in progress)</div>
      </div>
    </aside>
  );
}
