import { app, BrowserWindow, ipcMain, shell } from 'electron';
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
  // Dev / repo build: native sidecar built into audio/engine/bin.
  // Packaged path can be added later when installer packaging is implemented.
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

function registerIpcHandlers(): void {
  ipcMain.handle('app:getVersion', () => app.getVersion());
  ipcMain.handle('app:getPlatform', () => process.platform);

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
      // Basic validation: allow empty string (system default) or known-shaped IDs.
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
  stopEngine();
});

app.on('window-all-closed', () => {
  stopEngine();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
