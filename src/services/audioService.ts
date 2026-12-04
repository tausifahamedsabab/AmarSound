import type { AudioEngineStatus } from '@/types';

/**
 * Renderer-side service for talking to the desktop shell.
 * This is the only place that should call window.amarSound.
 *
 * IMPORTANT: Real audio device enumeration and processing will come from the native
 * C++/JUCE engine in a future milestone. This file intentionally does NOT fake audio data.
 */
export async function getAudioEngineStatus(): Promise<AudioEngineStatus> {
  if (!window.amarSound) {
    return {
      connected: false,
      message: 'Desktop bridge not available. Run AmarSound inside the Electron app.',
    };
  }
  return window.amarSound.getAudioEngineStatus();
}

export async function getAppVersion(): Promise<string> {
  if (!window.amarSound) return 'dev (browser preview)';
  return window.amarSound.getAppVersion();
}

export async function getPlatform(): Promise<string> {
  if (!window.amarSound) return 'browser';
  return window.amarSound.getPlatform();
}
