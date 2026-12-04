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
  message: string;
};

export interface AmarSoundApi {
  getAppVersion: () => Promise<string>;
  getPlatform: () => Promise<string>;
  getAudioEngineStatus: () => Promise<AudioEngineStatus>;
}
