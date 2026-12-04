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

const amarSoundApi = {
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:getVersion'),
  getPlatform: (): Promise<string> => ipcRenderer.invoke('app:getPlatform'),
  getAudioEngineStatus: (): Promise<AudioEngineStatus> => ipcRenderer.invoke('audio:getEngineStatus'),
  listAudioDevices: (): Promise<AudioDeviceList> => ipcRenderer.invoke('audio:listDevices'),
  startAudioPassthrough: (inputDeviceId: string, outputDeviceId: string): Promise<AudioActionResult> =>
    ipcRenderer.invoke('audio:startPassthrough', { inputDeviceId, outputDeviceId }),
  stopAudioPassthrough: (): Promise<AudioActionResult> => ipcRenderer.invoke('audio:stopPassthrough'),
};

contextBridge.exposeInMainWorld('amarSound', amarSoundApi);
