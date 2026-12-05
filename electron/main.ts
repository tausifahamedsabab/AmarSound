import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const DEV_SERVER_URL = 'http://localhost:5173';

type AudioEngineStatus = {
  connected: boolean;
  running: boolean;
  message: string;
  backend?: 'native-wasapi';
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

type AudioDevice = { id: string; name: string; isDefault: boolean };
type AudioDeviceList = { inputs: AudioDevice[]; outputs: AudioDevice[] };
type AudioActionResult = { ok: boolean; message?: string; error?: string };

type PendingRequest = {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
};

let engineProc: ChildProcessWithoutNullStreams | null = null;
let engineReady = false;
let engineStatus: AudioEngineStatus = {
  connected: false,
  running: false,
  message: 'Native audio engine not started.',
};
let requestCounter = 0;
const pending = new Map<string, PendingRequest>();

function isDev(): boolean {
  return !app.isPackaged;
}

function getEnginePath(): string {
  // Packaged app: extraResources places engine under resources/audio/engine/bin
  const packaged = path.join(process.resourcesPath, 'audio', 'engine', 'bin', 'amarsound-audio-engine.exe');
  if (fs.existsSync(packaged)) return packaged;
  // Dev / repo build: native sidecar built into audio/engine/bin.
  const devPath = path.join(app.getAppPath(), 'audio', 'engine', 'bin', 'amarsound-audio-engine.exe');
  if (fs.existsSync(devPath)) return devPath;
  const alt = path.join(process.cwd(), 'audio', 'engine', 'bin', 'amarsound-audio-engine.exe');
  return alt;
}

function setStatus(next: Partial<AudioEngineStatus>) {
  engineStatus = { ...engineStatus, ...next };
}

function rejectAllPending(reason: string) {
  for (const [id, req] of pending) {
    clearTimeout(req.timeout);
    req.reject(new Error(reason));
    pending.delete(id);
  }
}

function handleEngineLine(line: string) {
  let msg: any;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }

  if (msg?.type === 'ready') {
    engineReady = true;
    setStatus({ connected: true, running: false, message: msg.message || 'Native audio engine ready.', lastError: undefined });
    return;
  }

  if (msg?.type === 'status') {
    setStatus({
      connected: true,
      running: !!msg.running,
      message: typeof msg.message === 'string' ? msg.message : engineStatus.message,
      lastError: msg.running ? undefined : engineStatus.lastError,
      backend: 'native-wasapi',
    });
    return;
  }

  if (msg?.type === 'error') {
    const message = typeof msg.message === 'string' ? msg.message : 'Native audio engine error.';
    setStatus({ connected: true, running: false, message, lastError: message, backend: 'native-wasapi' });
    return;
  }

  if (msg?.type === 'response' && typeof msg.id === 'string') {
    const req = pending.get(msg.id);
    if (!req) return;
    clearTimeout(req.timeout);
    pending.delete(msg.id);
    req.resolve(msg);
  }
}

function startEngine(): void {
  if (engineProc) return;

  const enginePath = getEnginePath();
  if (!fs.existsSync(enginePath)) {
    setStatus({
      connected: false,
      running: false,
      message:
        'Native audio engine binary not found. Build it with: g++ -std=c++17 -O2 -DWINVER=0x0A00 -D_WIN32_WINNT=0x0A00 -mconsole -o audio/engine/bin/amarsound-audio-engine.exe audio/engine/src/main.cpp -lole32 -luuid -lpropsys -lwinmm',
      lastError: 'Engine binary missing',
    });
    return;
  }

  try {
    engineProc = spawn(enginePath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setStatus({ connected: false, running: false, message: `Failed to start native audio engine: ${message}`, lastError: message });
    engineProc = null;
    return;
  }

  setStatus({ connected: false, running: false, message: 'Starting native audio engine...', lastError: undefined });
  engineReady = false;

  const rl = readline.createInterface({ input: engineProc.stdout });
  rl.on('line', handleEngineLine);

  engineProc.stderr.on('data', (buf) => {
    // Keep stderr for diagnostics; do not expose raw output directly to UI.
    console.error('[audio-engine]', buf.toString());
  });

  engineProc.on('error', (err) => {
    setStatus({ connected: false, running: false, message: `Native audio engine error: ${err.message}`, lastError: err.message });
    rejectAllPending('Native audio engine process error.');
  });

  engineProc.on('exit', (code, signal) => {
    const msg = `Native audio engine exited (code ${code ?? 'null'}, signal ${signal ?? 'null'}).`;
    setStatus({ connected: false, running: false, message: msg, lastError: msg });
    engineReady = false;
    engineProc = null;
    rejectAllPending(msg);
  });
}

function sendEngineCommand(payload: Record<string, unknown>, timeoutMs = 5000): Promise<any> {
  if (!engineProc || !engineProc.stdin.writable) {
    return Promise.reject(new Error(engineStatus.message || 'Native audio engine is not available.'));
  }
  const id = String(++requestCounter);
  const message = JSON.stringify({ id, ...payload });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Native audio engine timed out.'));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timeout });
    try {
      engineProc!.stdin.write(message + '\n');
    } catch (err) {
      clearTimeout(timeout);
      pending.delete(id);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

async function ensureEngine(): Promise<void> {
  if (!engineProc) startEngine();
  if (!engineProc) throw new Error(engineStatus.message || 'Native audio engine unavailable.');

  // Wait briefly for ready signal if needed.
  const start = Date.now();
  while (!engineReady && Date.now() - start < 2000) {
    await new Promise((r) => setTimeout(r, 50));
  }
  if (!engineReady) {
    throw new Error(engineStatus.message || 'Native audio engine did not become ready.');
  }
}

function createMainWindow(): BrowserWindow {
  const mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1100,
    minHeight: 720,
    title: 'AmarSound',
    backgroundColor: '#121318',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (isDev()) {
    void mainWindow.loadURL(DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  return mainWindow;
}

type SoundboardItem = { id: string; name: string; path: string; fileName: string; format: string; durationSec?: number; missing: boolean };
function soundboardStorePath() { return path.join(app.getPath('userData'), 'soundboard.json'); }
function loadSoundboardStore(): SoundboardItem[] {
  try {
    const raw = fs.readFileSync(soundboardStorePath(), 'utf-8');
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter((x) => x && typeof x.id === 'string' && typeof x.path === 'string').map((x) => ({
      id: String(x.id), name: String(x.name || x.fileName || 'Sound'), path: String(x.path), fileName: String(x.fileName || path.basename(String(x.path))),
      format: String(x.format || path.extname(String(x.path)).replace('.', '').toLowerCase()), durationSec: typeof x.durationSec === 'number' ? x.durationSec : undefined,
      missing: !fs.existsSync(String(x.path)),
    }));
  } catch { return []; }
}
function saveSoundboardStore(items: SoundboardItem[]) { fs.mkdirSync(path.dirname(soundboardStorePath()), { recursive: true }); fs.writeFileSync(soundboardStorePath(), JSON.stringify(items, null, 2), 'utf-8'); }


// -------------------- AI worker (offline file conversion) --------------------
type AiModelEntry = { id: string; name: string; path: string; license: string; source: string; sizeBytes?: number; importedAt: string; adapter?: string };
type AiRuntimeStatus = { workerReady: boolean; onnxruntimeInstalled: boolean; availableProviders: string[]; selectedProvider?: string; loadedModelId?: string; loadedModelName?: string; loadedModelAdapter?: string; lastError?: string; lastLatencyMs?: number; lastRtf?: number; enabled: boolean; bypass: boolean };

let aiProc: ChildProcessWithoutNullStreams | null = null;
let aiRl: readline.Interface | null = null;
let aiReqSeq = 0;
const aiPending = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
const aiStatus: AiRuntimeStatus = { workerReady: false, onnxruntimeInstalled: false, availableProviders: [], enabled: false, bypass: true };

function aiStorePath() { return path.join(app.getPath('userData'), 'ai-models.json'); }
function loadAiModels(): AiModelEntry[] {
  try { const raw = fs.readFileSync(aiStorePath(), 'utf-8'); const data = JSON.parse(raw); return Array.isArray(data) ? data : []; } catch { return []; }
}
function saveAiModels(items: AiModelEntry[]) { fs.mkdirSync(path.dirname(aiStorePath()), { recursive: true }); fs.writeFileSync(aiStorePath(), JSON.stringify(items, null, 2), 'utf-8'); }
function getPythonPath() {
  if (process.env.AMARSOUND_PYTHON && fs.existsSync(process.env.AMARSOUND_PYTHON)) return process.env.AMARSOUND_PYTHON;
  // Prefer project venv for reproducible runtime
  const venvPy = path.join(app.getAppPath(), 'ai', '.venv', 'Scripts', 'python.exe');
  if (fs.existsSync(venvPy)) return venvPy;
  return process.env.AMARSOUND_PYTHON || 'python';
}
function getAiWorkerScript() {
  const dev = path.join(app.getAppPath(), 'ai', 'inference_worker.py');
  if (fs.existsSync(dev)) return dev;
  const prod = path.join(process.resourcesPath, 'ai', 'inference_worker.py');
  return prod;
}
function getBaseModelsDir() {
  const env = process.env.AMARSOUND_AI_BASE_MODELS_DIR;
  if (env && fs.existsSync(env)) return env;
  const packagedDir = path.join(process.resourcesPath, 'ai', 'models', 'base');
  if (fs.existsSync(packagedDir)) return packagedDir;
  const appDir = path.join(app.getAppPath(), 'ai', 'models', 'base');
  if (fs.existsSync(appDir)) return appDir;
  const userDir = path.join(app.getPath('userData'), 'ai-base-models');
  fs.mkdirSync(userDir, { recursive: true });
  return userDir;
}
function rejectAllAiPending(err: Error) { for (const [id, p] of aiPending) { clearTimeout(p.timer); p.reject(err); aiPending.delete(id); } }
function handleAiLine(line: string) {
  let msg: any; try { msg = JSON.parse(line); } catch { return; }
  if (msg?.type === 'response' && typeof msg.id === 'string') {
    const p = aiPending.get(msg.id); if (!p) return; clearTimeout(p.timer); aiPending.delete(msg.id); p.resolve(msg);
  } else if (msg?.type === 'ready') {
    aiStatus.workerReady = true; aiStatus.lastError = undefined;
  }
}
async function ensureAiWorker(): Promise<void> {
  if (aiProc && !aiProc.killed) return;
  const script = getAiWorkerScript();
  if (!fs.existsSync(script)) throw new Error(`AI worker script not found: ${script}`);
  const py = getPythonPath();
  await new Promise<void>((resolve, reject) => {
    const proc = spawn(py, [script], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    aiProc = proc;
    let settled = false;
    const timeout = setTimeout(() => { if (settled) return; settled = true; reject(new Error(`AI worker startup timed out. Is Python installed? (tried: ${py})`)); }, 10000);
    aiRl = readline.createInterface({ input: proc.stdout });
    aiRl.on('line', (line) => { if (!settled) { try { const msg = JSON.parse(line); if (msg?.type === 'ready') { settled = true; clearTimeout(timeout); aiStatus.workerReady = true; resolve(); return; } } catch {} } handleAiLine(line); });
    proc.stderr.on('data', (d) => { const t = String(d).trim(); if (t) aiStatus.lastError = t.slice(0, 500); });
    proc.on('error', (err) => { aiStatus.workerReady = false; aiStatus.lastError = err.message; if (!settled) { settled = true; clearTimeout(timeout); reject(err); } rejectAllAiPending(err); });
    proc.on('exit', () => { aiStatus.workerReady = false; aiProc = null; aiRl = null; rejectAllAiPending(new Error('AI worker exited.')); });
  });
}
function sendAiCommand(payload: Record<string, unknown>, timeoutMs = 15000): Promise<any> {
  if (!aiProc || !aiProc.stdin.writable) return Promise.reject(new Error('AI worker is not running.'));
  const id = `ai_${++aiReqSeq}_${Date.now()}`;
  const msg = { id, ...payload };
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { aiPending.delete(id); reject(new Error('AI worker request timed out.')); }, timeoutMs);
    aiPending.set(id, { resolve, reject, timer });
    try { aiProc!.stdin.write(JSON.stringify(msg) + '\n'); } catch (err) { clearTimeout(timer); aiPending.delete(id); reject(err as Error); }
  });
}
async function stopAiWorker() { if (aiProc) { try { await sendAiCommand({ cmd: 'quit' }, 1000); } catch {} try { aiProc.kill(); } catch {} } aiProc = null; aiRl = null; aiStatus.workerReady = false; }


// -------------------- Voice profiles (local JSON persistence) --------------------
type VoiceProfile = {
  id: string; name: string; schemaVersion: 1; createdAt: string; updatedAt: string;
  settings: any; aiModelId?: string | null; aiModelName?: string | null; isDefault?: boolean;
};
type VoiceProfilesState = { schemaVersion: 1; activeProfileId: string | null; profiles: VoiceProfile[] };

const DEFAULT_DSP_SETTINGS = {
  enabled: false, pitchSemitones: 0, inputGainDb: 0, outputGainDb: 0, bassDb: 0, trebleDb: 0,
  robotEnabled: false, robotMix: 0.8, echoEnabled: false, echoMix: 0.25, echoDelayMs: 220, echoFeedback: 0.25,
  reverbEnabled: false, reverbMix: 0.2,
};

function profilesStorePath() { return path.join(app.getPath('userData'), 'voice-profiles.json'); }
function nowIso() { return new Date().toISOString(); }
function uid(prefix='vp') { return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2,8)}`; }
function clampNum(v: any, def: number, min: number, max: number) { const n = typeof v === 'number' && Number.isFinite(v) ? v : def; return Math.min(max, Math.max(min, n)); }
function bool(v: any, def: boolean) { return typeof v === 'boolean' ? v : def; }
function sanitizeSettings(raw: any) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: bool(s.enabled, false),
    pitchSemitones: Math.round(clampNum(s.pitchSemitones, 0, -12, 12)),
    inputGainDb: clampNum(s.inputGainDb, 0, -24, 24),
    outputGainDb: clampNum(s.outputGainDb, 0, -24, 24),
    bassDb: clampNum(s.bassDb, 0, -12, 12),
    trebleDb: clampNum(s.trebleDb, 0, -12, 12),
    robotEnabled: bool(s.robotEnabled, false),
    robotMix: clampNum(s.robotMix, 0.8, 0, 1),
    echoEnabled: bool(s.echoEnabled, false),
    echoMix: clampNum(s.echoMix, 0.25, 0, 1),
    echoDelayMs: Math.round(clampNum(s.echoDelayMs, 220, 20, 800)),
    echoFeedback: clampNum(s.echoFeedback, 0.25, 0, 0.85),
    reverbEnabled: bool(s.reverbEnabled, false),
    reverbMix: clampNum(s.reverbMix, 0.2, 0, 1),
  };
}
function makeDefaultProfile(): VoiceProfile {
  return { id: 'default_clean', name: 'Default (Clean)', schemaVersion: 1, createdAt: nowIso(), updatedAt: nowIso(), settings: { ...DEFAULT_DSP_SETTINGS }, isDefault: true, aiModelId: null, aiModelName: null };
}
function sanitizeProfile(raw: any): VoiceProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 60) : null;
  if (!name) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 100) : uid();
  return {
    id,
    name,
    schemaVersion: 1,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso(),
    settings: sanitizeSettings(raw.settings),
    aiModelId: typeof raw.aiModelId === 'string' ? raw.aiModelId : null,
    aiModelName: typeof raw.aiModelName === 'string' ? raw.aiModelName : null,
    isDefault: !!raw.isDefault || id === 'default_clean',
  };
}
function normalizeProfilesState(raw: any): VoiceProfilesState {
  const profilesRaw = Array.isArray(raw?.profiles) ? raw.profiles : [];
  const profiles: VoiceProfile[] = [];
  const seen = new Set<string>();
  for (const item of profilesRaw) {
    const p = sanitizeProfile(item);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    profiles.push(p);
  }
  if (!profiles.find(p => p.id === 'default_clean')) profiles.unshift(makeDefaultProfile());
  // ensure only one default_clean marked default
  for (const p of profiles) p.isDefault = p.id === 'default_clean';
  const active = typeof raw?.activeProfileId === 'string' && profiles.some(p => p.id === raw.activeProfileId) ? raw.activeProfileId : 'default_clean';
  return { schemaVersion: 1, activeProfileId: active, profiles };
}
function loadProfilesState(): VoiceProfilesState {
  try {
    const raw = fs.readFileSync(profilesStorePath(), 'utf-8');
    return normalizeProfilesState(JSON.parse(raw));
  } catch {
    const state = { schemaVersion: 1, activeProfileId: 'default_clean', profiles: [makeDefaultProfile()] } as VoiceProfilesState;
    saveProfilesState(state);
    return state;
  }
}
function saveProfilesState(state: VoiceProfilesState) {
  fs.mkdirSync(path.dirname(profilesStorePath()), { recursive: true });
  fs.writeFileSync(profilesStorePath(), JSON.stringify(normalizeProfilesState(state), null, 2), 'utf-8');
}

// -------------------- Recording history --------------------
type RecordingHistoryEntry = { id: string; path: string; fileName: string; source: string; createdAt: string; durationSec?: number; sizeBytes?: number; sampleRate?: number; channels?: number; bitDepth?: number };
function recordingHistoryPath() { return path.join(app.getPath('userData'), 'recordings.json'); }
function loadRecordingHistory(): RecordingHistoryEntry[] { try { const raw = fs.readFileSync(recordingHistoryPath(), 'utf-8'); const d = JSON.parse(raw); return Array.isArray(d) ? d : []; } catch { return []; } }
function saveRecordingHistory(items: RecordingHistoryEntry[]) { fs.mkdirSync(path.dirname(recordingHistoryPath()), { recursive: true }); fs.writeFileSync(recordingHistoryPath(), JSON.stringify(items.slice(0,200), null, 2), 'utf-8'); }
function addRecordingHistory(entry: RecordingHistoryEntry) { const items = loadRecordingHistory(); items.unshift(entry); saveRecordingHistory(items); }

function stopRecordingInternalSafe() {
  // engine will stop recording on stop/quit; this is a best-effort placeholder
}

async function getAudioEngineStatusForDiag(): Promise<any> {
  try {
    if (!engineProc) startEngine();
    if (!engineProc) return engineStatus;
    if (engineReady) {
      const resp = await sendEngineCommand({ cmd: 'status' }, 2000);
      if (resp?.ok) return resp;
    }
    return engineStatus;
  } catch {
    return engineStatus;
  }
}
function registerIpcHandlers(): void {
  ipcMain.handle('app:getVersion', () => app.getVersion());
  ipcMain.handle('app:getPlatform', () => process.platform);

  ipcMain.handle('app:exportBackup', async () => {
    const res = await dialog.showSaveDialog({ defaultPath: 'amarsound-backup.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (res.canceled || !res.filePath) return { ok: true, canceled: true };
    const readJson = (name: string) => { try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), name), 'utf-8')); } catch { return null; } };
    const backup = {
      format: 'amarsound-backup',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      data: {
        audioSettings: readJson('audio-settings.json'),
        voiceProfiles: readJson('voice-profiles.json'),
        soundboard: readJson('soundboard.json'),
        recordings: readJson('recordings.json'),
        aiModels: readJson('ai-models.json'),
      }
    };
    fs.writeFileSync(res.filePath, JSON.stringify(backup, null, 2), 'utf-8');
    return { ok: true, path: res.filePath };
  });

  ipcMain.handle('app:importBackup', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (res.canceled || !res.filePaths[0]) return { ok: true, canceled: true };
    let raw: any;
    try { raw = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf-8')); } catch { return { ok: false, error: 'Invalid backup JSON file.' }; }
    if (!raw || raw.format !== 'amarsound-backup' || typeof raw.data !== 'object') return { ok: false, error: 'Invalid backup format.' };
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    const isObj = (v: any) => v && typeof v === 'object' && !Array.isArray(v);
    const isArr = (v: any) => Array.isArray(v);
    const valid =
      (raw.data.audioSettings == null || isObj(raw.data.audioSettings)) &&
      (raw.data.voiceProfiles == null || isObj(raw.data.voiceProfiles)) &&
      (raw.data.soundboard == null || isArr(raw.data.soundboard)) &&
      (raw.data.recordings == null || isArr(raw.data.recordings)) &&
      (raw.data.aiModels == null || isArr(raw.data.aiModels));
    if (!valid) return { ok: false, error: 'Invalid backup contents.' };
    const writeIf = (name: string, value: any) => {
      if (value === null || value === undefined) return;
      const target = path.join(userData, name);
      if (fs.existsSync(target)) {
        const bak = target + '.bak-' + Date.now();
        fs.copyFileSync(target, bak);
      }
      fs.writeFileSync(target, JSON.stringify(value, null, 2), 'utf-8');
    };
    writeIf('audio-settings.json', raw.data.audioSettings);
    writeIf('voice-profiles.json', raw.data.voiceProfiles);
    writeIf('soundboard.json', raw.data.soundboard);
    writeIf('recordings.json', raw.data.recordings);
    writeIf('ai-models.json', raw.data.aiModels);
    return { ok: true, restored: Object.keys(raw.data).filter(k => raw.data[k] != null) };
  });

  ipcMain.handle('app:saveFeedback', async (_evt, payload: any) => {
    const text = typeof payload?.text === 'string' ? payload.text : '';
    const includeDiagnostics = !!payload?.includeDiagnostics;
    const diag = includeDiagnostics ? await getAudioEngineStatusForDiag() : null;
    const report = {
      createdAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      feedback: text.slice(0, 5000),
      diagnostics: diag,
      note: 'Local feedback report. Not uploaded automatically.'
    };
    const res = await dialog.showSaveDialog({ defaultPath: 'amarsound-feedback.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (res.canceled || !res.filePath) return { ok: true, canceled: true };
    fs.writeFileSync(res.filePath, JSON.stringify(report, null, 2), 'utf-8');
    return { ok: true, path: res.filePath };
  });


  ipcMain.handle('audio:getPrefs', async () => {
    try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'audio-settings.json'), 'utf-8')); } catch { return {}; }
  });
  ipcMain.handle('audio:savePrefs', async (_evt, prefs: any) => {
    const pth = path.join(app.getPath('userData'), 'audio-settings.json');
    const cur = (()=>{ try { return JSON.parse(fs.readFileSync(pth,'utf-8')); } catch { return {}; } })();
    const next = { ...cur, ...(prefs && typeof prefs === 'object' ? prefs : {}) };
    fs.mkdirSync(path.dirname(pth), { recursive: true });
    fs.writeFileSync(pth, JSON.stringify(next, null, 2), 'utf-8');
    return { ok: true };
  });

  ipcMain.handle('audio:restartEngine', async () => {
    try {
      stopRecordingInternalSafe();
      stopEngine();
      startEngine();
      return { ok: true, message: 'Audio engine restart requested.' };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('audio:getDiagnostics', async () => {
    const diag: any = {
      generatedAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      engineStatus: null,
      devices: null,
      settings: { sampleRate: 'engine-managed (WASAPI shared mix format)', bufferSize: 'engine-managed (WASAPI shared buffer)', mode: 'shared (exclusive not implemented)' },
      notes: [
        'No microphone audio samples or personal file contents are included.',
        'Latency/underrun counters are reported by the native engine when available.',
      ]
    };
    try { diag.engineStatus = await getAudioEngineStatusForDiag(); } catch (e) { diag.engineStatus = { error: String(e) }; }
    try { if (engineProc && engineReady) { const r = await sendEngineCommand({ cmd: 'listDevices' }, 5000); diag.devices = r?.devices || null; } } catch (e) { diag.devicesError = String(e); }
    return diag;
  });

  ipcMain.handle('audio:exportDiagnostics', async () => {
    const diag = await (async () => {
      const d: any = { generatedAt: new Date().toISOString(), appVersion: app.getVersion(), platform: process.platform, arch: process.arch, engine: null, devices: null, config: { mode: 'shared', sampleRate: 'engine-managed', buffer: 'engine-managed' } };
      try { d.engine = await getAudioEngineStatusForDiag(); } catch (e) { d.engine = { error: String(e) }; }
      try { if (engineProc && engineReady) { const r = await sendEngineCommand({ cmd: 'listDevices' }, 5000); d.devices = r?.devices || null; } } catch {}
      return d;
    })();
    const res = await dialog.showSaveDialog({ defaultPath: 'amarsound-diagnostics.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (res.canceled || !res.filePath) return { ok: true, canceled: true };
    fs.writeFileSync(res.filePath, JSON.stringify(diag, null, 2), 'utf-8');
    return { ok: true, path: res.filePath };
  });


  ipcMain.handle('audio:getEngineStatus', async (): Promise<AudioEngineStatus> => {
    try {
      if (!engineProc) startEngine();
      if (!engineProc) return engineStatus;
      if (engineReady) {
        const resp = await sendEngineCommand({ cmd: 'status' }, 2000);
        if (resp?.ok) {
          setStatus({
            connected: true,
            running: !!resp.running,
            message: typeof resp.message === 'string' ? resp.message : engineStatus.message,
            backend: 'native-wasapi',
            sampleRate: typeof resp.sampleRate === 'number' ? resp.sampleRate : undefined,
            channels: typeof resp.channels === 'number' ? resp.channels : undefined,
            bufferFrames: typeof resp.bufferFrames === 'number' ? resp.bufferFrames : undefined,
            mode: typeof resp.mode === 'string' ? resp.mode : undefined,
            callbackCount: typeof resp.callbackCount === 'number' ? resp.callbackCount : undefined,
            underrunCount: typeof resp.underrunCount === 'number' ? resp.underrunCount : undefined,
            overrunCount: typeof resp.overrunCount === 'number' ? resp.overrunCount : undefined,
            lastCallbackMs: typeof resp.lastCallbackMs === 'number' ? resp.lastCallbackMs : undefined,
            maxCallbackMs: typeof resp.maxCallbackMs === 'number' ? resp.maxCallbackMs : undefined,
          });
        }
      }
      return engineStatus;
    } catch {
      return engineStatus;
    }
  });

  ipcMain.handle('audio:listDevices', async (): Promise<AudioDeviceList> => {
    await ensureEngine();
    const resp = await sendEngineCommand({ cmd: 'listDevices' }, 5000);
    if (!resp?.ok) {
      throw new Error(resp?.error || 'Failed to list audio devices.');
    }
    const inputs = Array.isArray(resp.devices?.inputs) ? resp.devices.inputs : [];
    const outputs = Array.isArray(resp.devices?.outputs) ? resp.devices.outputs : [];
    const sanitize = (d: any): AudioDevice => ({
      id: typeof d?.id === 'string' ? d.id : '',
      name: typeof d?.name === 'string' ? d.name : 'Unknown device',
      isDefault: !!d?.isDefault,
    });
    return {
      inputs: inputs.filter((d: any) => d && typeof d.id === 'string').map(sanitize),
      outputs: outputs.filter((d: any) => d && typeof d.id === 'string').map(sanitize),
    };
  });

  ipcMain.handle(
    'audio:startPassthrough',
    async (_evt, payload: { inputDeviceId?: unknown; outputDeviceId?: unknown; monitorOutputDeviceId?: unknown }): Promise<AudioActionResult> => {
      const inputDeviceId = typeof payload?.inputDeviceId === 'string' ? payload.inputDeviceId : '';
      const outputDeviceId = typeof payload?.outputDeviceId === 'string' ? payload.outputDeviceId : '';
      const monitorOutputDeviceId = typeof payload?.monitorOutputDeviceId === 'string' ? payload.monitorOutputDeviceId : '';
      if (inputDeviceId.length > 500 || outputDeviceId.length > 500 || monitorOutputDeviceId.length > 500) {
        return { ok: false, error: 'Invalid device ID.' };
      }
      try {
        await ensureEngine();
        const resp = await sendEngineCommand({ cmd: 'start', inputDeviceId, outputDeviceId, monitorOutputDeviceId }, 7000);
        if (resp?.ok) {
          setStatus({ connected: true, running: true, message: 'Starting passthrough...', backend: 'native-wasapi' });
          return { ok: true, message: resp.message || 'Starting passthrough.' };
        }
        return { ok: false, error: resp?.error || 'Failed to start passthrough.' };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setStatus({ lastError: message, message });
        return { ok: false, error: message };
      }
    },
  );

  ipcMain.handle('audio:stopPassthrough', async (): Promise<AudioActionResult> => {
    try {
      await ensureEngine();
      const resp = await sendEngineCommand({ cmd: 'stop' }, 5000);
      if (resp?.ok) {
        setStatus({ connected: true, running: false, message: resp.message || 'Passthrough stopped.', backend: 'native-wasapi' });
        return { ok: true, message: resp.message || 'Passthrough stopped.' };
      }
      return { ok: false, error: resp?.error || 'Failed to stop passthrough.' };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus({ lastError: message, message });
      return { ok: false, error: message };
    }
  });

  ipcMain.handle('audio:setEffects', async (_evt, payload: any): Promise<AudioActionResult> => {
    const num = (v: unknown, def: number, min: number, max: number) => {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
      return Math.min(max, Math.max(min, n));
    };
    const bool = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
    const settings = {
      cmd: 'setEffects',
      enabled: bool(payload?.enabled, false),
      pitchSemitones: num(payload?.pitchSemitones, 0, -12, 12),
      inputGainDb: num(payload?.inputGainDb, 0, -24, 24),
      outputGainDb: num(payload?.outputGainDb, 0, -24, 24),
      bassDb: num(payload?.bassDb, 0, -12, 12),
      trebleDb: num(payload?.trebleDb, 0, -12, 12),
      robotEnabled: bool(payload?.robotEnabled, false),
      robotMix: num(payload?.robotMix, 0.8, 0, 1),
      echoEnabled: bool(payload?.echoEnabled, false),
      echoMix: num(payload?.echoMix, 0.25, 0, 1),
      echoDelayMs: num(payload?.echoDelayMs, 220, 20, 800),
      echoFeedback: num(payload?.echoFeedback, 0.25, 0, 0.85),
      reverbEnabled: bool(payload?.reverbEnabled, false),
      reverbMix: num(payload?.reverbMix, 0.2, 0, 1),
    };
    try {
      await ensureEngine();
      const resp = await sendEngineCommand(settings, 2000);
      if (resp?.ok) return { ok: true };
      return { ok: false, error: resp?.error || 'Failed to set effects.' };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message };
    }
  });

  ipcMain.handle('soundboard:list', async () => loadSoundboardStore());

  ipcMain.handle('soundboard:import', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio Files (WAV supported now)', extensions: ['wav', 'mp3', 'ogg'] }],
    });
    if (res.canceled) return { ok: true, items: loadSoundboardStore() };
    const items = loadSoundboardStore();
    for (const filePath of res.filePaths) {
      const ext = path.extname(filePath).replace('.', '').toLowerCase();
      const item: SoundboardItem = {
        id: `sb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        name: path.basename(filePath, path.extname(filePath)),
        path: filePath,
        fileName: path.basename(filePath),
        format: ext,
        missing: !fs.existsSync(filePath),
      };
      items.push(item);
      if (ext === 'wav') {
        try {
          await ensureEngine();
          const resp = await sendEngineCommand({ cmd: 'soundboardLoad', soundId: item.id, path: filePath }, 10000);
          if (resp?.ok && typeof resp.durationSec === 'number') item.durationSec = resp.durationSec;
        } catch { /* keep item */ }
      }
    }
    saveSoundboardStore(items);
    return { ok: true, items };
  });

  ipcMain.handle('soundboard:remove', async (_evt, id: unknown) => {
    const soundId = typeof id === 'string' ? id : '';
    const items = loadSoundboardStore().filter((x) => x.id !== soundId);
    saveSoundboardStore(items);
    try { await ensureEngine(); await sendEngineCommand({ cmd: 'soundboardUnload', soundId }, 2000); } catch {}
    return { ok: true };
  });

  ipcMain.handle('soundboard:play', async (_evt, id: unknown): Promise<AudioActionResult> => {
    const soundId = typeof id === 'string' ? id : '';
    const item = loadSoundboardStore().find((x) => x.id === soundId);
    if (!item) return { ok: false, error: 'Sound not found.' };
    if (!fs.existsSync(item.path)) return { ok: false, error: 'Sound file is missing on disk.' };
    const ext = (item.format || path.extname(item.path).replace('.', '')).toLowerCase();
    if (ext !== 'wav') return { ok: false, error: `Format .${ext} is not supported by the native engine yet (WAV PCM supported in this milestone).` };
    try {
      await ensureEngine();
      await sendEngineCommand({ cmd: 'soundboardLoad', soundId: item.id, path: item.path }, 10000);
      const resp = await sendEngineCommand({ cmd: 'soundboardPlay', soundId: item.id, restart: true }, 3000);
      if (resp?.ok) return { ok: true };
      return { ok: false, error: resp?.error || 'Failed to play sound.' };
    } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });

  ipcMain.handle('soundboard:stop', async (_evt, id: unknown): Promise<AudioActionResult> => {
    const soundId = typeof id === 'string' ? id : '';
    try { await ensureEngine(); await sendEngineCommand({ cmd: 'soundboardStop', soundId }, 2000); return { ok: true }; }
    catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });

  ipcMain.handle('soundboard:stopAll', async (): Promise<AudioActionResult> => {
    try { await ensureEngine(); await sendEngineCommand({ cmd: 'soundboardStopAll' }, 2000); return { ok: true }; }
    catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });

  ipcMain.handle('soundboard:setVolume', async (_evt, payload: any): Promise<AudioActionResult> => {
    const masterVolume = typeof payload?.masterVolume === 'number' ? Math.min(1, Math.max(0, payload.masterVolume)) : 0.8;
    const soundId = typeof payload?.soundId === 'string' ? payload.soundId : '';
    const soundVolume = typeof payload?.soundVolume === 'number' ? Math.min(1, Math.max(0, payload.soundVolume)) : undefined;
    const routeToPrimary = typeof payload?.routeToPrimary === 'boolean' ? payload.routeToPrimary : true;
    const routeToMonitor = typeof payload?.routeToMonitor === 'boolean' ? payload.routeToMonitor : true;
    try {
      await ensureEngine();
      const cmd: any = { cmd: 'soundboardSetSettings', masterVolume, routeToPrimary, routeToMonitor };
      if (soundId && typeof soundVolume === 'number') { cmd.soundId = soundId; cmd.soundVolume = soundVolume; }
      await sendEngineCommand(cmd, 2000);
      return { ok: true };
    } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });

  ipcMain.handle('soundboard:rename', async (_evt, payload: any) => {
    const soundId = typeof payload?.id === 'string' ? payload.id : '';
    const name = typeof payload?.name === 'string' ? payload.name.trim().slice(0, 100) : '';
    if (!soundId || !name) return { ok: false, error: 'Invalid name.' };
    const items = loadSoundboardStore();
    const item = items.find((x) => x.id === soundId);
    if (!item) return { ok: false, error: 'Sound not found.' };
    item.name = name;
    saveSoundboardStore(items);
    return { ok: true, items };
  });



  // ---- Recording ----
  ipcMain.handle('record:pickPath', async (_evt, suggestedName?: unknown) => {
    const name = typeof suggestedName === 'string' && suggestedName.trim() ? suggestedName.trim() : 'amarsound-recording.wav';
    const res = await dialog.showSaveDialog({ defaultPath: name, filters: [{ name: 'WAV audio', extensions: ['wav'] }] });
    if (res.canceled || !res.filePath) return { ok: true, canceled: true };
    return { ok: true, path: res.filePath };
  });
  ipcMain.handle('record:start', async (_evt, payload: any) => {
    const outPath = typeof payload?.path === 'string' ? payload.path : '';
    const source = typeof payload?.source === 'string' ? payload.source : 'final_mix';
    const bitDepth = typeof payload?.bitDepth === 'number' ? payload.bitDepth : 16;
    if (!outPath) return { ok: false, error: 'Output path is required.' };
    if (fs.existsSync(outPath)) {
      // ask confirmation to overwrite
      const ow = await dialog.showMessageBox({ type: 'warning', buttons: ['Overwrite', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Overwrite file?', message: 'The selected file already exists. Overwrite it?' });
      if (ow.response !== 0) return { ok: false, error: 'Recording cancelled (file exists).' };
    }
    try {
      await ensureEngine();
      const resp = await sendEngineCommand({ cmd: 'recordStart', path: outPath, source, bitDepth }, 5000);
      if (!resp?.ok) return { ok: false, error: resp?.error || 'Failed to start recording.' };
      (global as any).__amarsoundRecording = { path: outPath, source, startedAt: Date.now(), sampleRate: resp.sampleRate, channels: resp.channels, bitDepth: resp.bitDepth };
      return { ok: true, source: resp.source, sampleRate: resp.sampleRate, channels: resp.channels, bitDepth: resp.bitDepth };
    } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });
  ipcMain.handle('record:pause', async () => {
    try { await ensureEngine(); const resp = await sendEngineCommand({ cmd: 'recordPause' }, 3000); return { ok: !!resp?.ok, error: resp?.error }; } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });
  ipcMain.handle('record:resume', async () => {
    try { await ensureEngine(); const resp = await sendEngineCommand({ cmd: 'recordResume' }, 3000); return { ok: !!resp?.ok, error: resp?.error }; } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });
  ipcMain.handle('record:stop', async () => {
    try {
      await ensureEngine();
      const resp = await sendEngineCommand({ cmd: 'recordStop' }, 10000);
      if (!resp?.ok) return { ok: false, error: resp?.error || 'Failed to stop recording.' };
      const meta = (global as any).__amarsoundRecording || {};
      (global as any).__amarsoundRecording = null;
      let sizeBytes: number | undefined;
      try { if (meta.path && fs.existsSync(meta.path)) sizeBytes = fs.statSync(meta.path).size; } catch {}
      const framesWritten = typeof resp.framesWritten === 'number' ? resp.framesWritten : 0;
      const sr = meta.sampleRate || 48000;
      const durationSec = sr > 0 ? framesWritten / sr : undefined;
      const entry = { id: 'rec_' + Date.now(), path: meta.path || '', fileName: meta.path ? path.basename(meta.path) : 'recording.wav', source: meta.source || 'final_mix', createdAt: new Date().toISOString(), durationSec, sizeBytes, sampleRate: meta.sampleRate, channels: meta.channels, bitDepth: meta.bitDepth };
      if (entry.path) addRecordingHistory(entry);
      return { ok: true, framesWritten, framesDropped: resp.framesDropped, entry };
    } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });
  ipcMain.handle('record:status', async () => {
    try {
      if (!engineProc || !engineReady) return { ok: true, status: { active: false, paused: false, elapsedSec: 0 } };
      const resp = await sendEngineCommand({ cmd: 'recordStatus' }, 3000);
      if (!resp?.ok) return { ok: false, error: resp?.error || 'Failed to get recording status.' };
      const meta = (global as any).__amarsoundRecording || {};
      const sr = resp.sampleRate || meta.sampleRate || 48000;
      const frames = typeof resp.framesWritten === 'number' ? resp.framesWritten : 0;
      return { ok: true, status: { active: !!resp.active, paused: !!resp.paused, framesWritten: frames, framesDropped: resp.framesDropped, source: resp.source, sampleRate: resp.sampleRate, channels: resp.channels, bitDepth: resp.bitDepth, lastError: resp.lastError, elapsedSec: sr > 0 ? frames / sr : 0, path: meta.path } };
    } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });
  ipcMain.handle('record:historyList', async () => loadRecordingHistory());
  ipcMain.handle('record:openFolder', async (_evt, filePath: unknown) => {
    const pth = typeof filePath === 'string' ? filePath : '';
    if (!pth) return { ok: false, error: 'No path provided.' };
    if (fs.existsSync(pth)) { shell.showItemInFolder(pth); return { ok: true }; }
    const dir = path.dirname(pth);
    if (fs.existsSync(dir)) { await shell.openPath(dir); return { ok: true }; }
    return { ok: false, error: 'File/folder not found.' };
  });
  ipcMain.handle('record:historyDelete', async (_evt, id: unknown) => {
    const rid = typeof id === 'string' ? id : '';
    const items = loadRecordingHistory().filter(x => x.id !== rid);
    saveRecordingHistory(items);
    return { ok: true };
  });
  // ---- Voice profiles ----
  ipcMain.handle('profiles:list', async () => loadProfilesState());
  ipcMain.handle('profiles:save', async (_evt, payload: any) => {
    const state = loadProfilesState();
    const name = typeof payload?.name === 'string' ? payload.name.trim().slice(0, 60) : '';
    if (!name) return { ok: false, error: 'Profile name is required.' };
    const id = typeof payload?.id === 'string' && payload.id ? payload.id : uid();
    const existing = state.profiles.find(p => p.id === id);
    if (id === 'default_clean' && existing) {
      // allow updating settings/name? keep name stable
      existing.name = 'Default (Clean)';
      existing.settings = sanitizeSettings(payload?.settings);
      existing.aiModelId = typeof payload?.aiModelId === 'string' ? payload.aiModelId : null;
      existing.aiModelName = typeof payload?.aiModelName === 'string' ? payload.aiModelName : null;
      existing.updatedAt = nowIso();
      saveProfilesState(state); return { ok: true, state: loadProfilesState() };
    }
    const profile: VoiceProfile = {
      id, name, schemaVersion: 1,
      createdAt: existing?.createdAt || nowIso(),
      updatedAt: nowIso(),
      settings: sanitizeSettings(payload?.settings),
      aiModelId: typeof payload?.aiModelId === 'string' ? payload.aiModelId : null,
      aiModelName: typeof payload?.aiModelName === 'string' ? payload.aiModelName : null,
      isDefault: false,
    };
    const idx = state.profiles.findIndex(p => p.id === id);
    if (idx >= 0) state.profiles[idx] = profile; else state.profiles.push(profile);
    state.activeProfileId = id;
    saveProfilesState(state);
    return { ok: true, state: loadProfilesState() };
  });
  ipcMain.handle('profiles:delete', async (_evt, id: unknown) => {
    const pid = typeof id === 'string' ? id : '';
    if (!pid) return { ok: false, error: 'Invalid profile id.' };
    if (pid === 'default_clean') return { ok: false, error: 'Default profile cannot be deleted.' };
    const state = loadProfilesState();
    state.profiles = state.profiles.filter(p => p.id !== pid);
    if (state.activeProfileId === pid) state.activeProfileId = 'default_clean';
    saveProfilesState(state);
    return { ok: true, state: loadProfilesState() };
  });
  ipcMain.handle('profiles:duplicate', async (_evt, id: unknown) => {
    const pid = typeof id === 'string' ? id : '';
    const state = loadProfilesState();
    const src = state.profiles.find(p => p.id === pid);
    if (!src) return { ok: false, error: 'Profile not found.' };
    const copy: VoiceProfile = { ...src, id: uid(), name: `${src.name} (Copy)`.slice(0,60), isDefault: false, createdAt: nowIso(), updatedAt: nowIso() };
    state.profiles.push(copy); state.activeProfileId = copy.id;
    saveProfilesState(state);
    return { ok: true, state: loadProfilesState() };
  });
  ipcMain.handle('profiles:setActive', async (_evt, id: unknown) => {
    const pid = typeof id === 'string' ? id : '';
    const state = loadProfilesState();
    if (!state.profiles.some(p => p.id === pid)) return { ok: false, error: 'Profile not found.' };
    state.activeProfileId = pid; saveProfilesState(state);
    return { ok: true, state: loadProfilesState() };
  });
  ipcMain.handle('profiles:export', async (_evt, id: unknown) => {
    const pid = typeof id === 'string' ? id : '';
    const state = loadProfilesState();
    const profile = state.profiles.find(p => p.id === pid);
    if (!profile) return { ok: false, error: 'Profile not found.' };
    const res = await dialog.showSaveDialog({ defaultPath: `${profile.name.replace(/[^a-z0-9-_ ]/gi,'_')}.amarsound-profile.json`, filters: [{ name: 'AmarSound Profile', extensions: ['json'] }] });
    if (res.canceled || !res.filePath) return { ok: true, canceled: true };
    const payload = { format: 'amarsound-voice-profile', schemaVersion: 1, exportedAt: nowIso(), profile: { ...profile, isDefault: false } };
    fs.writeFileSync(res.filePath, JSON.stringify(payload, null, 2), 'utf-8');
    return { ok: true, path: res.filePath };
  });
  ipcMain.handle('profiles:import', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'AmarSound Profile', extensions: ['json'] }] });
    if (res.canceled || !res.filePaths[0]) return { ok: true, canceled: true };
    let raw: any;
    try { raw = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf-8')); } catch { return { ok: false, error: 'Invalid JSON file.' }; }
    const candidate = raw?.profile && raw?.format === 'amarsound-voice-profile' ? raw.profile : raw;
    const prof = sanitizeProfile(candidate);
    if (!prof) return { ok: false, error: 'Invalid profile file (missing name/settings).' };
    // never overwrite existing by id; create new id on import
    prof.id = uid(); prof.isDefault = false; prof.createdAt = nowIso(); prof.updatedAt = nowIso();
    prof.name = prof.name.slice(0, 60);
    const state = loadProfilesState();
    // avoid name collision by appending suffix
    if (state.profiles.some(p => p.name.toLowerCase() === prof.name.toLowerCase())) prof.name = `${prof.name} (Imported)`.slice(0,60);
    state.profiles.push(prof); state.activeProfileId = prof.id;
    saveProfilesState(state);
    return { ok: true, state: loadProfilesState() };
  });
  ipcMain.handle('profiles:resetDefaults', async () => {
    const state = loadProfilesState();
    const def = state.profiles.find(p => p.id === 'default_clean') || makeDefaultProfile();
    def.settings = { ...DEFAULT_DSP_SETTINGS };
    def.name = 'Default (Clean)';
    def.updatedAt = nowIso();
    def.aiModelId = null; def.aiModelName = null; def.isDefault = true;
    if (!state.profiles.find(p => p.id === 'default_clean')) state.profiles.unshift(def);
    state.activeProfileId = 'default_clean';
    saveProfilesState(state);
    return { ok: true, state: loadProfilesState() };
  });
  // ---- AI (offline conversion) ----
  ipcMain.handle('ai:getStatus', async () => {
    if (!aiProc) {
      try {
        await ensureAiWorker();
        const r = await sendAiCommand({ cmd: 'providers' }, 5000);
        if (r?.ok) { aiStatus.onnxruntimeInstalled = !!r.onnxruntimeInstalled; aiStatus.availableProviders = Array.isArray(r.availableProviders) ? r.availableProviders : []; if (r.error) aiStatus.lastError = r.error; }
      } catch (e) { aiStatus.lastError = e instanceof Error ? e.message : String(e); }
    } else {
      try { const r = await sendAiCommand({ cmd: 'providers' }, 5000); if (r?.ok) { aiStatus.onnxruntimeInstalled = !!r.onnxruntimeInstalled; aiStatus.availableProviders = Array.isArray(r.availableProviders) ? r.availableProviders : []; } } catch {}
    }
    return { ...aiStatus };
  });
  ipcMain.handle('ai:listModels', async () => loadAiModels());
  ipcMain.handle('ai:importModel', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'ONNX Model (RVC v2 or compatible)', extensions: ['onnx'] }] });
    if (res.canceled || !res.filePaths[0]) return { ok: true, models: loadAiModels() };
    const filePath = res.filePaths[0];
    const st = fs.existsSync(filePath) ? fs.statSync(filePath) : null;
    const entry: AiModelEntry = { id: `ai_${Date.now()}`, name: path.basename(filePath, path.extname(filePath)), path: filePath, license: 'Unknown (user-provided - verify before use)', source: 'Local import', sizeBytes: st?.size, importedAt: new Date().toISOString() };
    const items = loadAiModels(); items.push(entry); saveAiModels(items);
    return { ok: true, models: items };
  });
  ipcMain.handle('ai:removeModel', async (_evt, id: unknown) => {
    const modelId = typeof id === 'string' ? id : '';
    if (aiStatus.loadedModelId === modelId) { try { await ensureAiWorker(); await sendAiCommand({ cmd: 'unload_model' }, 5000); } catch {} aiStatus.loadedModelId = undefined; aiStatus.loadedModelName = undefined; aiStatus.loadedModelAdapter = undefined; }
    saveAiModels(loadAiModels().filter((m: any) => m.id !== modelId));
    return { ok: true };
  });
  ipcMain.handle('ai:loadModel', async (_evt, payload: any) => {
    const modelId = typeof payload?.id === 'string' ? payload.id : '';
    const preferredProvider = typeof payload?.preferredProvider === 'string' ? payload.preferredProvider : undefined;
    const model = loadAiModels().find((m: any) => m.id === modelId);
    if (!model) return { ok: false, error: 'Model not found.' };
    if (!fs.existsSync(model.path)) return { ok: false, error: 'Model file is missing on disk.' };
    try {
      await ensureAiWorker();
      const p = await sendAiCommand({ cmd: 'providers' }, 5000);
      if (p?.ok) { aiStatus.onnxruntimeInstalled = !!p.onnxruntimeInstalled; aiStatus.availableProviders = Array.isArray(p.availableProviders) ? p.availableProviders : []; }
      const r = await sendAiCommand({ cmd: 'load_model', model_path: model.path, preferred_provider: preferredProvider, base_models_dir: getBaseModelsDir() }, 60000);
      if (!r?.ok) { aiStatus.lastError = r?.error || 'Failed to load model.'; return { ok: false, error: aiStatus.lastError, details: r?.trace }; }
      aiStatus.loadedModelId = model.id; aiStatus.loadedModelName = model.name; aiStatus.selectedProvider = r.provider; aiStatus.loadedModelAdapter = r.adapter; aiStatus.lastError = undefined;
      // persist detected adapter
      const items = loadAiModels(); const it = items.find((m:any)=>m.id===model.id); if (it) { it.adapter = r.adapter; saveAiModels(items); }
      return { ok: true, provider: r.provider, inputs: r.inputs, outputs: r.outputs, adapter: r.adapter, modelInfo: r.modelInfo };
    } catch (e) { const msg = e instanceof Error ? e.message : String(e); aiStatus.lastError = msg; return { ok: false, error: msg }; }
  });
  ipcMain.handle('ai:unloadModel', async () => {
    try { if (aiProc) await sendAiCommand({ cmd: 'unload_model' }, 5000); } catch {}
    aiStatus.loadedModelId = undefined; aiStatus.loadedModelName = undefined; aiStatus.selectedProvider = undefined; aiStatus.loadedModelAdapter = undefined;
    return { ok: true };
  });
  ipcMain.handle('ai:setEnabled', async (_evt, payload: any) => {
    aiStatus.enabled = !!payload?.enabled;
    aiStatus.bypass = !!payload?.bypass;
    return { ok: true };
  });
  ipcMain.handle('ai:pickInputWav', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'WAV audio', extensions: ['wav'] }] });
    if (res.canceled || !res.filePaths[0]) return { ok: true, canceled: true };
    return { ok: true, path: res.filePaths[0] };
  });
  ipcMain.handle('ai:pickOutputWav', async (_evt, suggestedName?: unknown) => {
    const name = typeof suggestedName === 'string' && suggestedName.trim() ? suggestedName.trim() : 'converted.wav';
    const res = await dialog.showSaveDialog({ defaultPath: name, filters: [{ name: 'WAV audio', extensions: ['wav'] }] });
    if (res.canceled || !res.filePath) return { ok: true, canceled: true };
    return { ok: true, path: res.filePath };
  });
  ipcMain.handle('ai:convertWav', async (_evt, payload: any) => {
    const inputWav = typeof payload?.inputWav === 'string' ? payload.inputWav : '';
    const outputWav = typeof payload?.outputWav === 'string' ? payload.outputWav : '';
    const pitchShift = typeof payload?.pitchShift === 'number' ? payload.pitchShift : 0;
    const f0Method = typeof payload?.f0Method === 'string' ? payload.f0Method : 'auto';
    const modelId = typeof payload?.modelId === 'string' ? payload.modelId : aiStatus.loadedModelId;
    if (!inputWav) return { ok: false, error: 'No input WAV selected.' };
    if (!outputWav) return { ok: false, error: 'No output WAV path selected.' };
    if (!fs.existsSync(inputWav)) return { ok: false, error: 'Input WAV file not found.' };
    if (path.resolve(inputWav).toLowerCase() === path.resolve(outputWav).toLowerCase()) return { ok: false, error: 'Output path must be different from input path (source files are never overwritten).' };
    try {
      await ensureAiWorker();
      // ensure model loaded
      if (modelId && aiStatus.loadedModelId !== modelId) {
        const model = loadAiModels().find((m: any) => m.id === modelId);
        if (!model) return { ok: false, error: 'Selected model not found.' };
        if (!fs.existsSync(model.path)) return { ok: false, error: 'Selected model file is missing on disk.' };
        const lr = await sendAiCommand({ cmd: 'load_model', model_path: model.path, preferred_provider: aiStatus.selectedProvider, base_models_dir: getBaseModelsDir() }, 60000);
        if (!lr?.ok) { aiStatus.lastError = lr?.error || 'Failed to load model.'; return { ok: false, error: aiStatus.lastError }; }
        aiStatus.loadedModelId = model.id; aiStatus.loadedModelName = model.name; aiStatus.selectedProvider = lr.provider; aiStatus.loadedModelAdapter = lr.adapter;
      }
      if (!aiStatus.loadedModelId) return { ok: false, error: 'No AI model loaded. Import and load a compatible RVC ONNX model first.' };
      const r = await sendAiCommand({ cmd: 'convert_wav', input_wav: inputWav, output_wav: outputWav, pitch_shift: pitchShift, f0_method: f0Method }, 10 * 60 * 1000);
      if (!r?.ok) { aiStatus.lastError = r?.error || 'Conversion failed.'; return { ok: false, error: aiStatus.lastError, details: r?.trace }; }
      aiStatus.lastLatencyMs = typeof r.elapsedMs === 'number' ? r.elapsedMs : undefined;
      aiStatus.lastRtf = typeof r.rtf === 'number' ? r.rtf : undefined;
      aiStatus.selectedProvider = r.provider || aiStatus.selectedProvider;
      return { ok: true, outputWav: r.outputWav, inputDurationSec: r.inputDurationSec, outputDurationSec: r.outputDurationSec, elapsedMs: r.elapsedMs, rtf: r.rtf, provider: r.provider, adapter: r.adapter, note: r.note, inputSampleRate: r.inputSampleRate, outputSampleRate: r.outputSampleRate };
    } catch (e) { const msg = e instanceof Error ? e.message : String(e); aiStatus.lastError = msg; return { ok: false, error: msg }; }
  });
  ipcMain.handle('ai:getModelInfo', async () => {
    try { await ensureAiWorker(); const r = await sendAiCommand({ cmd: 'model_info' }, 10000); return r; } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
  });
  ipcMain.handle('ai:openModelsFolder', async () => {
    const dir = getBaseModelsDir();
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
    return { ok: true, path: dir };
  });
  ipcMain.handle('ai:runOfflineTest', async () => {
    try {
      if (!aiStatus.loadedModelId) return { ok: false, error: 'No AI model loaded.' };
      await ensureAiWorker();
      const tmp = path.join(app.getPath('temp'), 'amarsound-ai-test');
      fs.mkdirSync(tmp, { recursive: true });
      const inWav = path.join(tmp, 'input.wav');
      const outWav = path.join(tmp, 'output.wav');
      const sr = 16000; const n = sr * 2; const buf = Buffer.alloc(44 + n*2);
      buf.write('RIFF',0); buf.writeUInt32LE(36 + n*2,4); buf.write('WAVE',8); buf.write('fmt ',12); buf.writeUInt32LE(16,16); buf.writeUInt16LE(1,20); buf.writeUInt16LE(1,22); buf.writeUInt32LE(sr,24); buf.writeUInt32LE(sr*2,28); buf.writeUInt16LE(2,32); buf.writeUInt16LE(16,34); buf.write('data',36); buf.writeUInt32LE(n*2,40);
      for (let i=0;i<n;i++){ const t=i/sr; const s=(Math.sin(2*Math.PI*220*t)+0.4*Math.sin(2*Math.PI*440*t))*0.2; buf.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(s*32767))), 44+i*2); }
      fs.writeFileSync(inWav, buf);
      const r = await sendAiCommand({ cmd: 'convert_wav', input_wav: inWav, output_wav: outWav, pitch_shift: 0, f0_method: 'auto' }, 120000);
      if (!r?.ok) { aiStatus.lastError = r?.error || 'Inference failed.'; return { ok: false, error: aiStatus.lastError, details: r?.trace }; }
      aiStatus.lastLatencyMs = typeof r.elapsedMs === 'number' ? r.elapsedMs : undefined;
      aiStatus.lastRtf = typeof r.rtf === 'number' ? r.rtf : undefined;
      aiStatus.selectedProvider = r.provider || aiStatus.selectedProvider;
      // basic validation: output exists and differs in size/content
      let outputValid = false;
      try { const a = fs.readFileSync(inWav); const b = fs.readFileSync(outWav); outputValid = b.length > 44 && !a.equals(b); } catch {}
      return { ok: true, elapsedMs: r.elapsedMs, rtf: r.rtf, provider: r.provider, outputWav: r.outputWav, outputValid, note: r.note, adapter: r.adapter, inputDurationSec: r.inputDurationSec, outputDurationSec: r.outputDurationSec };
    } catch (e) { const msg = e instanceof Error ? e.message : String(e); aiStatus.lastError = msg; return { ok: false, error: msg }; }
  });
}
function stopEngine(): void {
  if (engineProc && engineProc.stdin.writable) {
    try {
      engineProc.stdin.write(JSON.stringify({ id: String(++requestCounter), cmd: 'quit' }) + '\n');
    } catch {
      // ignore
    }
  }
  if (engineProc) {
    try {
      engineProc.kill();
    } catch {
      // ignore
    }
  }
  engineProc = null;
  engineReady = false;
}

app.whenReady().then(() => {
  registerIpcHandlers();
  startEngine();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  void stopAiWorker();
  stopEngine();
});

app.on('window-all-closed', () => {
  void stopAiWorker();
  stopEngine();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
