import type { AudioActionResult, AudioDeviceList, AudioEngineStatus, AiConvertResult } from '@/types';

/**
 * Renderer-side service for talking to the desktop shell / native audio engine.
 * This is the only place that should call window.amarSound.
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

export async function soundboardList() { if (!window.amarSound) return []; return window.amarSound.soundboardList(); }
export async function soundboardImport() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.soundboardImport(); }
export async function soundboardRemove(id: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.soundboardRemove(id); }
export async function soundboardPlay(id: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.soundboardPlay(id); }
export async function soundboardStop(id: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.soundboardStop(id); }
export async function soundboardStopAll() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.soundboardStopAll(); }
export async function soundboardSetVolume(masterVolume: number, options?: { soundVolume?: number; soundId?: string; routeToPrimary?: boolean; routeToMonitor?: boolean }) {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.soundboardSetVolume(masterVolume, options);
}
export async function soundboardRename(id: string, name: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.soundboardRename(id, name); }

export async function aiGetStatus() {
  if (!window.amarSound) return { workerReady: false, onnxruntimeInstalled: false, availableProviders: [], enabled: false, bypass: true, lastError: 'Desktop bridge not available.' };
  return window.amarSound.aiGetStatus();
}
export async function aiListModels() { if (!window.amarSound) return []; return window.amarSound.aiListModels(); }
export async function aiImportModel() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiImportModel(); }
export async function aiRemoveModel(id: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiRemoveModel(id); }
export async function aiLoadModel(id: string, preferredProvider?: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiLoadModel(id, preferredProvider); }
export async function aiUnloadModel() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiUnloadModel(); }
export async function aiSetEnabled(enabled: boolean, bypass: boolean) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiSetEnabled(enabled, bypass); }
export async function aiRunOfflineTest() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiRunOfflineTest(); }
export async function aiPickInputWav() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiPickInputWav(); }
export async function aiPickOutputWav(suggestedName?: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiPickOutputWav(suggestedName); }
export async function aiConvertWav(payload: { inputWav: string; outputWav: string; modelId?: string; pitchShift?: number; f0Method?: string }): Promise<AiConvertResult> {
  if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' };
  return window.amarSound.aiConvertWav(payload);
}
export async function aiGetModelInfo() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiGetModelInfo(); }
export async function aiOpenModelsFolder() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.aiOpenModelsFolder(); }

export async function profilesList() { if (!window.amarSound) return { schemaVersion: 1, activeProfileId: null, profiles: [] }; return window.amarSound.profilesList(); }
export async function profilesSave(profile: any) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.profilesSave(profile); }
export async function profilesDelete(id: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.profilesDelete(id); }
export async function profilesDuplicate(id: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.profilesDuplicate(id); }
export async function profilesSetActive(id: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.profilesSetActive(id); }
export async function profilesExport(id: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.profilesExport(id); }
export async function profilesImport() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.profilesImport(); }
export async function profilesResetDefaults() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.profilesResetDefaults(); }

export async function recordPickPath(suggestedName?: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.recordPickPath(suggestedName); }
export async function recordStart(payload: { path: string; source: string; bitDepth?: number }) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.recordStart(payload); }
export async function recordPause() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.recordPause(); }
export async function recordResume() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.recordResume(); }
export async function recordStop() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.recordStop(); }
export async function recordStatus() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.recordStatus(); }
export async function recordHistoryList() { if (!window.amarSound) return []; return window.amarSound.recordHistoryList(); }
export async function recordHistoryOpenFolder(filePath: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.recordHistoryOpenFolder(filePath); }
export async function recordHistoryDeleteEntry(id: string) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.recordHistoryDeleteEntry(id); }

export async function audioRestartEngine() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.audioRestartEngine(); }
export async function audioGetDiagnostics() { if (!window.amarSound) return { error: 'Desktop bridge not available.' }; return window.amarSound.audioGetDiagnostics(); }
export async function audioExportDiagnostics() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.audioExportDiagnostics(); }
export async function audioGetPrefs() { if (!window.amarSound) return {}; return window.amarSound.audioGetPrefs(); }
export async function audioSavePrefs(prefs: any) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.audioSavePrefs(prefs); }

export async function appExportBackup() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.appExportBackup(); }
export async function appImportBackup() { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.appImportBackup(); }
export async function appSaveFeedback(payload: { text: string; includeDiagnostics?: boolean }) { if (!window.amarSound) return { ok: false, error: 'Desktop bridge not available.' }; return window.amarSound.appSaveFeedback(payload); }

export async function getAppVersion(): Promise<string> {
  if (!window.amarSound) return 'dev (browser preview)';
  return window.amarSound.getAppVersion();
}

export async function getPlatform(): Promise<string> {
  if (!window.amarSound) return 'browser';
  return window.amarSound.getPlatform();
}
