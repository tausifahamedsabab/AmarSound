import { contextBridge, ipcRenderer } from 'electron';

export type AudioEngineStatus = {
  connected: boolean;
  message: string;
};

const amarSoundApi = {
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:getVersion'),
  getPlatform: (): Promise<string> => ipcRenderer.invoke('app:getPlatform'),
  getAudioEngineStatus: (): Promise<AudioEngineStatus> => ipcRenderer.invoke('audio:getEngineStatus'),

  // Future-safe namespace: native C++ audio engine methods will be added here behind
  // explicit, validated IPC channels. No Node.js APIs are exposed to the renderer.
};

contextBridge.exposeInMainWorld('amarSound', amarSoundApi);
