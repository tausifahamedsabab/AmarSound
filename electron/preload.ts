import { contextBridge, ipcRenderer } from 'electron';

export type AudioEngineStatus = {
  connected: boolean;
  running: boolean;
  message: string;
  backend?: 'native-wasapi';
  inputLevel?: number;
  outputLevel?: number;
  lastError?: string;
};

export type AudioDevice = {
  id: string;
  name: string;
  isDefault: boolean;
};

export type AudioDeviceList = {
  inputs: AudioDevice[];
  outputs: AudioDevice[];
};

export type AudioActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
};

export type AudioEffectsSettings = {
  enabled: boolean;
  pitchSemitones: number;
  inputGainDb: number;
  outputGainDb: number;
  bassDb: number;
  trebleDb: number;
  robotEnabled: boolean;
  robotMix: number;
  echoEnabled: boolean;
  echoMix: number;
  echoDelayMs: number;
  echoFeedback: number;
  reverbEnabled: boolean;
  reverbMix: number;
};

const amarSoundApi = {
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:getVersion'),
  getPlatform: (): Promise<string> => ipcRenderer.invoke('app:getPlatform'),
  getAudioEngineStatus: (): Promise<AudioEngineStatus> => ipcRenderer.invoke('audio:getEngineStatus'),
  listAudioDevices: (): Promise<AudioDeviceList> => ipcRenderer.invoke('audio:listDevices'),
  startAudioPassthrough: (inputDeviceId: string, outputDeviceId: string, monitorOutputDeviceId?: string): Promise<AudioActionResult> =>
    ipcRenderer.invoke('audio:startPassthrough', { inputDeviceId, outputDeviceId, monitorOutputDeviceId }),
  stopAudioPassthrough: (): Promise<AudioActionResult> => ipcRenderer.invoke('audio:stopPassthrough'),
  setAudioEffects: (settings: AudioEffectsSettings): Promise<AudioActionResult> =>
    ipcRenderer.invoke('audio:setEffects', settings),
  soundboardList: () => ipcRenderer.invoke('soundboard:list'),
  soundboardImport: () => ipcRenderer.invoke('soundboard:import'),
  soundboardRemove: (id: string) => ipcRenderer.invoke('soundboard:remove', id),
  soundboardPlay: (id: string) => ipcRenderer.invoke('soundboard:play', id),
  soundboardStop: (id: string) => ipcRenderer.invoke('soundboard:stop', id),
  soundboardStopAll: () => ipcRenderer.invoke('soundboard:stopAll'),
  soundboardSetVolume: (masterVolume: number, options?: { soundVolume?: number; soundId?: string; routeToPrimary?: boolean; routeToMonitor?: boolean }) =>
    ipcRenderer.invoke('soundboard:setVolume', { masterVolume, ...options }),
  soundboardRename: (id: string, name: string) => ipcRenderer.invoke('soundboard:rename', { id, name }),
  aiGetStatus: () => ipcRenderer.invoke('ai:getStatus'),
  aiListModels: () => ipcRenderer.invoke('ai:listModels'),
  aiImportModel: () => ipcRenderer.invoke('ai:importModel'),
  aiRemoveModel: (id: string) => ipcRenderer.invoke('ai:removeModel', id),
  aiLoadModel: (id: string, preferredProvider?: string) => ipcRenderer.invoke('ai:loadModel', { id, preferredProvider }),
  aiUnloadModel: () => ipcRenderer.invoke('ai:unloadModel'),
  aiSetEnabled: (enabled: boolean, bypass: boolean) => ipcRenderer.invoke('ai:setEnabled', { enabled, bypass }),
  aiRunOfflineTest: () => ipcRenderer.invoke('ai:runOfflineTest'),
  aiPickInputWav: () => ipcRenderer.invoke('ai:pickInputWav'),
  aiPickOutputWav: (suggestedName?: string) => ipcRenderer.invoke('ai:pickOutputWav', suggestedName),
  aiConvertWav: (payload: { inputWav: string; outputWav: string; modelId?: string; pitchShift?: number; f0Method?: string }) => ipcRenderer.invoke('ai:convertWav', payload),
  aiGetModelInfo: () => ipcRenderer.invoke('ai:getModelInfo'),
  aiOpenModelsFolder: () => ipcRenderer.invoke('ai:openModelsFolder'),
  profilesList: () => ipcRenderer.invoke('profiles:list'),
  profilesSave: (profile: any) => ipcRenderer.invoke('profiles:save', profile),
  profilesDelete: (id: string) => ipcRenderer.invoke('profiles:delete', id),
  profilesDuplicate: (id: string) => ipcRenderer.invoke('profiles:duplicate', id),
  profilesSetActive: (id: string) => ipcRenderer.invoke('profiles:setActive', id),
  profilesExport: (id: string) => ipcRenderer.invoke('profiles:export', id),
  profilesImport: () => ipcRenderer.invoke('profiles:import'),
  profilesResetDefaults: () => ipcRenderer.invoke('profiles:resetDefaults'),
  recordPickPath: (suggestedName?: string) => ipcRenderer.invoke('record:pickPath', suggestedName),
  recordStart: (payload: any) => ipcRenderer.invoke('record:start', payload),
  recordPause: () => ipcRenderer.invoke('record:pause'),
  recordResume: () => ipcRenderer.invoke('record:resume'),
  recordStop: () => ipcRenderer.invoke('record:stop'),
  recordStatus: () => ipcRenderer.invoke('record:status'),
  recordHistoryList: () => ipcRenderer.invoke('record:historyList'),
  recordHistoryOpenFolder: (filePath: string) => ipcRenderer.invoke('record:openFolder', filePath),
  recordHistoryDeleteEntry: (id: string) => ipcRenderer.invoke('record:historyDelete', id),
  audioRestartEngine: () => ipcRenderer.invoke('audio:restartEngine'),
  audioGetDiagnostics: () => ipcRenderer.invoke('audio:getDiagnostics'),
  audioExportDiagnostics: () => ipcRenderer.invoke('audio:exportDiagnostics'),
  audioGetPrefs: () => ipcRenderer.invoke('audio:getPrefs'),
  audioSavePrefs: (prefs: any) => ipcRenderer.invoke('audio:savePrefs', prefs),
  appExportBackup: () => ipcRenderer.invoke('app:exportBackup'),
  appImportBackup: () => ipcRenderer.invoke('app:importBackup'),
  appSaveFeedback: (payload: any) => ipcRenderer.invoke('app:saveFeedback', payload),
};

contextBridge.exposeInMainWorld('amarSound', amarSoundApi);
