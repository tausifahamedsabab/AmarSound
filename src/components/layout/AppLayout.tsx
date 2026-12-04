import type { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { useAppInfo } from '@/hooks/useAppInfo';
import type { PageId } from '@/types';
import { Info } from 'lucide-react';

type AppLayoutProps = {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  title: string;
  subtitle: string;
  children: ReactNode;
};

export function AppLayout({ activePage, onNavigate, title, subtitle, children }: AppLayoutProps) {
  const { version, engineStatus } = useAppInfo();

  return (
    <div className="app-shell">
      <Sidebar
        activePage={activePage}
        onNavigate={onNavigate}
        appVersion={version}
        engineConnected={engineStatus.connected}
      />
      <div className="main-area">
        <header className="topbar">
          <div>
            <p className="eyebrow">AmarSound Desktop</p>
            <h1 className="page-title">{title}</h1>
            <p className="page-subtitle">{subtitle}</p>
          </div>
          <div className="topbar-right">
            <div className="preview-pill" title="This milestone focuses on the desktop UI foundation.">
              <Info size={14} />
              <span>Foundation preview</span>
            </div>
          </div>
        </header>

        <div className="engine-banner" role="status">
          <span className={`status-dot ${engineStatus.connected ? 'online' : 'offline'}`} />
          <span className="engine-banner-text">{engineStatus.message}</span>
        </div>

        <main className="content">{children}</main>
      </div>
    </div>
  );
}
