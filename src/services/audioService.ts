import type { AudioActionResult, AudioDeviceList, AudioEngineStatus } from '@/types';

/**
 * Renderer-side service for talking to the desktop shell / native audio engine.
 * This is the only place that should call window.amarSound.
 *
 * Real device enumeration and passthrough are provided by a native Windows WASAPI
 * sidecar engine managed by Electron main. The renderer never touches audio devices directly.
 */

const notConnected: AudioEngineStatus = {
  connected: false,
  running: false,
  message: 'Desktop bridge not available. Run AmarSound inside the Electron app.',
};

export async function getAudioEngineStatus(): Promise<AudioEngineStatus> {
  if (!window.amarSound) return notConnected;
  return window.amarSound.getAudioEngineStatus();
}

export async function listAudioDevices(): Promise<AudioDeviceList> {
  if (!window.amarSound) return { inputs: [], outputs: [] };
  return window.amarSound.listAudioDevices();
}

export async function startAudioPassthrough(
  inputDeviceId: string,
  outputDeviceId: string,
  monitorOutputDeviceId?: string,
): Promise<AudioActionResult> {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.startAudioPassthrough(inputDeviceId, outputDeviceId, monitorOutputDeviceId);
}

export async function stopAudioPassthrough(): Promise<AudioActionResult> {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.stopAudioPassthrough();
}

export async function setAudioEffects(settings: import('@/types').AudioEffectsSettings): Promise<AudioActionResult> {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.setAudioEffects(settings);
}

export async function soundboardList() {
  if (!window.amarSound) return [];
  return window.amarSound.soundboardList();
}
export async function soundboardImport() {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.soundboardImport();
}
export async function soundboardRemove(id: string) {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.soundboardRemove(id);
}
export async function soundboardPlay(id: string) {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.soundboardPlay(id);
}
export async function soundboardStop(id: string) {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.soundboardStop(id);
}
export async function soundboardStopAll() {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.soundboardStopAll();
}
export async function soundboardSetVolume(masterVolume: number, options?: { soundVolume?: number; soundId?: string; routeToPrimary?: boolean; routeToMonitor?: boolean }) {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.soundboardSetVolume(masterVolume, options);
}
export async function soundboardRename(id: string, name: string) {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.soundboardRename(id, name);
}

export async function getAppVersion(): Promise<string> {
  if (!window.amarSound) return 'dev (browser preview)';
  return window.amarSound.getAppVersion();
}

export async function getPlatform(): Promise<string> {
  if (!window.amarSound) return 'browser';
  return window.amarSound.getPlatform();
}
