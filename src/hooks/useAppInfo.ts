import { useEffect, useState } from 'react';
import { getAppVersion, getAudioEngineStatus, getPlatform } from '@/services/audioService';
import type { AudioEngineStatus } from '@/types';

export function useAppInfo() {
  const [version, setVersion] = useState('...');
  const [platform, setPlatform] = useState('...');
  const [engineStatus, setEngineStatus] = useState<AudioEngineStatus>({
    connected: false,
    running: false,
    message: 'Checking audio engine status...',
  });

  useEffect(() => {
    let mounted = true;

    async function load() {
      try {
        const [v, p, status] = await Promise.all([getAppVersion(), getPlatform(), getAudioEngineStatus()]);
        if (!mounted) return;
        setVersion(v);
        setPlatform(p);
        setEngineStatus(status);
      } catch {
        if (!mounted) return;
        setEngineStatus({
          connected: false,
          running: false,
          message: 'Unable to read engine status. Native audio engine is not connected.',
        });
      }
    }

    void load();
    return () => {
      mounted = false;
    };
  }, []);

  return { version, platform, engineStatus };
}
