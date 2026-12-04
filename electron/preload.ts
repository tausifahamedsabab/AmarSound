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
};

contextBridge.exposeInMainWorld('amarSound', amarSoundApi);
