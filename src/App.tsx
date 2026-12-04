import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Dashboard } from '@/pages/Dashboard';
import { VoiceEffects } from '@/pages/VoiceEffects';
import { Soundboard } from '@/pages/Soundboard';
import { AIVoices } from '@/pages/AIVoices';
import { AudioSettings } from '@/pages/AudioSettings';
import type { PageId } from '@/types';
import './App.css';

const pageMeta: Record<PageId, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Your AmarSound workspace overview.',
  },
  'voice-effects': {
    title: 'Voice Effects',
    subtitle: 'Explore voice presets and effect controls (UI preview).',
  },
  soundboard: {
    title: 'Soundboard',
    subtitle: 'Organize sounds and hotkeys (UI preview).',
  },
  'ai-voices': {
    title: 'AI Voices',
    subtitle: 'Browse AI voice model options (coming in future milestones).',
  },
  'audio-settings': {
    title: 'Audio Settings',
    subtitle: 'Select devices and run live microphone passthrough (native WASAPI engine).',
  },
};

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <Dashboard onNavigate={setActivePage} />;
      case 'voice-effects':
        return <VoiceEffects />;
      case 'soundboard':
        return <Soundboard />;
      case 'ai-voices':
        return <AIVoices />;
      case 'audio-settings':
        return <AudioSettings />;
      default:
        return <Dashboard onNavigate={setActivePage} />;
    }
  };

  return (
    <AppLayout
      activePage={activePage}
      onNavigate={setActivePage}
      title={pageMeta[activePage].title}
      subtitle={pageMeta[activePage].subtitle}
    >
      {renderPage()}
    </AppLayout>
  );
}
