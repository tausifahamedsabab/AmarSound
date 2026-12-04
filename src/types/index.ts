export type PageId = 'dashboard' | 'voice-effects' | 'soundboard' | 'ai-voices' | 'audio-settings';

export type NavItem = {
  id: PageId;
  label: string;
  description: string;
};

export type AudioDeviceStatus = 'not-connected' | 'placeholder';

export type DeviceInfo = {
  id: string;
  name: string;
  kind: 'input' | 'output';
  status: AudioDeviceStatus;
  note: string;
};

export type VoicePreset = {
  id: string;
  name: string;
  category: string;
  description: string;
  enabled: boolean;
  isPlaceholder: boolean;
};

export type SoundItem = {
  id: string;
  name: string;
  category: string;
  duration: string;
  hotkey: string;
  isPlaceholder: boolean;
};

export type AiVoiceModel = {
  id: string;
  name: string;
  quality: 'Light' | 'Standard' | 'High';
  size: string;
  status: 'not-downloaded' | 'coming-soon';
  description: string;
};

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
  robotMix: number; // 0..1
  echoEnabled: boolean;
  echoMix: number; // 0..1
  echoDelayMs: number;
  echoFeedback: number; // 0..0.85
  reverbEnabled: boolean;
  reverbMix: number; // 0..1
};

export interface AmarSoundApi {
  getAppVersion: () => Promise<string>;
  getPlatform: () => Promise<string>;
  getAudioEngineStatus: () => Promise<AudioEngineStatus>;
  listAudioDevices: () => Promise<AudioDeviceList>;
  startAudioPassthrough: (inputDeviceId: string, outputDeviceId: string, monitorOutputDeviceId?: string) => Promise<AudioActionResult>;
  stopAudioPassthrough: () => Promise<AudioActionResult>;
  setAudioEffects: (settings: AudioEffectsSettings) => Promise<AudioActionResult>;
}
