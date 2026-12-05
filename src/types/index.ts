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
  path?: string;
  fileName?: string;
  volume?: number; // 0..1
  playing?: boolean;
  missing?: boolean;
  format?: string;
};

export type AiVoiceModel = {
  id: string;
  name: string;
  quality: 'Light' | 'Standard' | 'High';
  size: string;
  status: 'not-downloaded' | 'coming-soon' | 'available' | 'missing';
  description: string;
  license?: string;
  source?: string;
  path?: string;
  localAvailable?: boolean;
};

export type AudioEngineStatus = {
  connected: boolean;
  running: boolean;
  message: string;
  backend?: 'native-wasapi';
  inputLevel?: number;
  outputLevel?: number;
  lastError?: string;
  sampleRate?: number;
  channels?: number;
  bufferFrames?: number;
  mode?: string;
  callbackCount?: number;
  underrunCount?: number;
  overrunCount?: number;
  lastCallbackMs?: number;
  maxCallbackMs?: number;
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

export type SoundboardItem = {
  id: string;
  name: string;
  path: string;
  fileName: string;
  format: string;
  durationSec?: number;
  missing: boolean;
};

export type AiRuntimeStatus = {
  workerReady: boolean;
  onnxruntimeInstalled: boolean;
  availableProviders: string[];
  selectedProvider?: string;
  loadedModelId?: string;
  loadedModelName?: string;
  loadedModelAdapter?: string;
  lastError?: string;
  lastLatencyMs?: number;
  lastRtf?: number;
  enabled: boolean;
  bypass: boolean;
};

export type AiModelEntry = {
  id: string;
  name: string;
  path: string;
  license: string;
  source: string;
  sizeBytes?: number;
  importedAt: string;
  adapter?: string;
};

export type AiConvertResult = {
  ok: boolean;
  error?: string;
  outputWav?: string;
  inputDurationSec?: number;
  outputDurationSec?: number;
  elapsedMs?: number;
  rtf?: number;
  provider?: string;
  adapter?: string;
  note?: string;
  inputSampleRate?: number;
  outputSampleRate?: number;
};

export type VoiceProfile = {
  id: string;
  name: string;
  schemaVersion: 1;
  createdAt: string;
  updatedAt: string;
  settings: AudioEffectsSettings;
  aiModelId?: string | null;
  aiModelName?: string | null;
  isDefault?: boolean;
};

export type VoiceProfilesState = {
  schemaVersion: 1;
  activeProfileId: string | null;
  profiles: VoiceProfile[];
};

export type RecordingStatus = {
  active: boolean;
  paused: boolean;
  framesWritten?: number;
  framesDropped?: number;
  source?: string;
  sampleRate?: number;
  channels?: number;
  bitDepth?: number;
  lastError?: string;
  elapsedSec?: number;
  path?: string;
};

export type RecordingHistoryEntry = {
  id: string;
  path: string;
  fileName: string;
  source: string;
  createdAt: string;
  durationSec?: number;
  sizeBytes?: number;
  sampleRate?: number;
  channels?: number;
  bitDepth?: number;
};

export interface AmarSoundApi {
  getAppVersion: () => Promise<string>;
  getPlatform: () => Promise<string>;
  getAudioEngineStatus: () => Promise<AudioEngineStatus>;
  listAudioDevices: () => Promise<AudioDeviceList>;
  startAudioPassthrough: (inputDeviceId: string, outputDeviceId: string, monitorOutputDeviceId?: string) => Promise<AudioActionResult>;
  stopAudioPassthrough: () => Promise<AudioActionResult>;
  setAudioEffects: (settings: AudioEffectsSettings) => Promise<AudioActionResult>;
  soundboardList: () => Promise<SoundboardItem[]>;
  soundboardImport: () => Promise<{ ok: boolean; items?: SoundboardItem[]; error?: string }>;
  soundboardRemove: (id: string) => Promise<{ ok: boolean; error?: string }>;
  soundboardPlay: (id: string) => Promise<AudioActionResult>;
  soundboardStop: (id: string) => Promise<AudioActionResult>;
  soundboardStopAll: () => Promise<AudioActionResult>;
  soundboardSetVolume: (masterVolume: number, options?: { soundVolume?: number; soundId?: string; routeToPrimary?: boolean; routeToMonitor?: boolean }) => Promise<AudioActionResult>;
  soundboardRename: (id: string, name: string) => Promise<{ ok: boolean; items?: SoundboardItem[]; error?: string }>;
  aiGetStatus: () => Promise<AiRuntimeStatus>;
  aiListModels: () => Promise<AiModelEntry[]>;
  aiImportModel: () => Promise<{ ok: boolean; models?: AiModelEntry[]; error?: string }>;
  aiRemoveModel: (id: string) => Promise<{ ok: boolean; error?: string }>;
  aiLoadModel: (id: string, preferredProvider?: string) => Promise<{ ok: boolean; error?: string; provider?: string; inputs?: any[]; outputs?: any[]; adapter?: string; modelInfo?: any }>;
  aiUnloadModel: () => Promise<AudioActionResult>;
  aiSetEnabled: (enabled: boolean, bypass: boolean) => Promise<AudioActionResult>;
  aiRunOfflineTest: () => Promise<{ ok: boolean; error?: string; elapsedMs?: number; rtf?: number; provider?: string; outputWav?: string }>;
  aiPickInputWav: () => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  aiPickOutputWav: (suggestedName?: string) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  aiConvertWav: (payload: { inputWav: string; outputWav: string; modelId?: string; pitchShift?: number; f0Method?: string }) => Promise<AiConvertResult>;
  aiGetModelInfo: () => Promise<{ ok: boolean; error?: string; modelInfo?: any }>;
  aiOpenModelsFolder: () => Promise<{ ok: boolean; path?: string; error?: string }>;
  profilesList: () => Promise<VoiceProfilesState>;
  profilesSave: (profile: { id?: string; name: string; settings: AudioEffectsSettings; aiModelId?: string | null; aiModelName?: string | null }) => Promise<{ ok: boolean; state?: VoiceProfilesState; error?: string }>;
  profilesDelete: (id: string) => Promise<{ ok: boolean; state?: VoiceProfilesState; error?: string }>;
  profilesDuplicate: (id: string) => Promise<{ ok: boolean; state?: VoiceProfilesState; error?: string }>;
  profilesSetActive: (id: string) => Promise<{ ok: boolean; state?: VoiceProfilesState; error?: string }>;
  profilesExport: (id: string) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  profilesImport: () => Promise<{ ok: boolean; state?: VoiceProfilesState; error?: string; canceled?: boolean }>;
  profilesResetDefaults: () => Promise<{ ok: boolean; state?: VoiceProfilesState; error?: string }>;
  recordPickPath: (suggestedName?: string) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  recordStart: (payload: { path: string; source: string; bitDepth?: number }) => Promise<{ ok: boolean; error?: string; sampleRate?: number; channels?: number; bitDepth?: number; source?: string }>;
  recordPause: () => Promise<{ ok: boolean; error?: string }>;
  recordResume: () => Promise<{ ok: boolean; error?: string }>;
  recordStop: () => Promise<{ ok: boolean; error?: string; framesWritten?: number; framesDropped?: number; entry?: RecordingHistoryEntry }>;
  recordStatus: () => Promise<{ ok: boolean; status?: RecordingStatus; error?: string }>;
  recordHistoryList: () => Promise<RecordingHistoryEntry[]>;
  recordHistoryOpenFolder: (filePath: string) => Promise<{ ok: boolean; error?: string }>;
  recordHistoryDeleteEntry: (id: string) => Promise<{ ok: boolean; error?: string }>;
  audioRestartEngine: () => Promise<{ ok: boolean; message?: string; error?: string }>;
  audioGetDiagnostics: () => Promise<any>;
  audioExportDiagnostics: () => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  audioGetPrefs: () => Promise<any>;
  audioSavePrefs: (prefs: any) => Promise<{ ok: boolean; error?: string }>;
  appExportBackup: () => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  appImportBackup: () => Promise<{ ok: boolean; restored?: string[]; canceled?: boolean; error?: string }>;
  appSaveFeedback: (payload: { text: string; includeDiagnostics?: boolean }) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
}
