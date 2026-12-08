const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const PREFERRED_PORT = 41739;
const BIND_HOST = '127.0.0.1';

let mainWindow = null;
let serverHandle = null;
let appOrigin = '';

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function loadOptionalEnvFile(envFilePath) {
  try {
    if (!fs.existsSync(envFilePath)) return;
    const raw = fs.readFileSync(envFilePath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Non-fatal
  }
}

async function bootEmbeddedServer() {
  const appRoot = app.getAppPath();
  const distDir = path.join(appRoot, 'dist');
  const publicDataDir = path.join(distDir, 'data');
  const downloadsDir = path.join(app.getPath('userData'), 'downloads');
  const serverBundlePath = path.join(appRoot, 'dist-electron', 'server.mjs');

  loadOptionalEnvFile(path.join(app.getPath('userData'), '.env'));
  loadOptionalEnvFile(path.join(path.dirname(app.getPath('exe')), '.env'));

  fs.mkdirSync(downloadsDir, { recursive: true });

  process.env.NODE_ENV = 'production';
  process.env.NOXCHART_EMBEDDED = '1';
  process.env.NOXCHART_HOST = BIND_HOST;
  process.env.NOXCHART_DIST_DIR = distDir;
  process.env.NOXCHART_PUBLIC_DATA_DIR = publicDataDir;
  process.env.NOXCHART_DOWNLOADS_DIR = downloadsDir;

  const mod = await import(pathToFileURL(serverBundlePath).href);
  if (typeof mod.startNoxChartServer !== 'function') {
    throw new Error('Bundled server module does not export startNoxChartServer');
  }

  try {
    serverHandle = await mod.startNoxChartServer({
      port: PREFERRED_PORT,
      host: BIND_HOST,
      isProd: true,
      distDir,
    });
  } catch {
    // Fallback to ephemeral loopback port if 41739 is already occupied
    serverHandle = await mod.startNoxChartServer({
      port: 0,
      host: BIND_HOST,
      isProd: true,
      distDir,
    });
  }

  appOrigin = `http://${BIND_HOST}:${serverHandle.port}`;
  return appOrigin;
}

function createMainWindow(startUrl) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: 'NoxChart',
    backgroundColor: '#070a12',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (appOrigin && targetUrl.startsWith(appOrigin)) return;
    event.preventDefault();
    if (isSafeExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(startUrl);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    ipcMain.handle('noxchart:pick-directory', async (_event, defaultPath) => {
      const targetWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const result = await dialog.showOpenDialog(targetWindow, {
        title: 'NoxChart 사진 저장 폴더 선택',
        defaultPath: typeof defaultPath === 'string' && defaultPath.trim() ? defaultPath.trim() : undefined,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
        return null;
      }
      return result.filePaths[0];
    });

    try {
      const startUrl = await bootEmbeddedServer();
      createMainWindow(startUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      dialog.showErrorBox('NoxChart 시작 오류', `로컬 서버를 시작할 수 없습니다.\n\n${msg}`);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (serverHandle?.server) {
      try {
        serverHandle.server.close();
      } catch {
        // Ignore shutdown errors
      }
      serverHandle = null;
    }
  });
}
