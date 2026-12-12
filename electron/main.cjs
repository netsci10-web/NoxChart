const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { pathToFileURL } = require('url');

const PREFERRED_PORT = 41739;
const BIND_HOST = 'localhost';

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

function isAuthPopupUrl(rawUrl) {
  if (!rawUrl || rawUrl === 'about:blank' || rawUrl.startsWith('about:blank#')) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    if (appOrigin && parsed.origin === appOrigin) return true;
    if (parsed.protocol !== 'https:') return false;
    const h = parsed.hostname.toLowerCase();
    return (
      h === 'accounts.google.com' ||
      h === 'accounts.youtube.com' ||
      h === 'gds.google.com' ||
      h.endsWith('.google.com') ||
      h.endsWith('.firebaseapp.com') ||
      h.endsWith('.web.app') ||
      h.endsWith('.googleusercontent.com') ||
      h.endsWith('.gstatic.com')
    );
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

  let effectiveHost = BIND_HOST;
  try {
    serverHandle = await mod.startNoxChartServer({
      port: PREFERRED_PORT,
      host: BIND_HOST,
      isProd: true,
      distDir,
    });
  } catch {
    try {
      serverHandle = await mod.startNoxChartServer({
        port: 0,
        host: BIND_HOST,
        isProd: true,
        distDir,
      });
    } catch {
      effectiveHost = '127.0.0.1';
      serverHandle = await mod.startNoxChartServer({
        port: 0,
        host: effectiveHost,
        isProd: true,
        distDir,
      });
    }
  }

  appOrigin = `http://${effectiveHost}:${serverHandle.port}`;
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

  const cleanUserAgent = mainWindow.webContents
    .getUserAgent()
    .replace(/\s+Electron\/[^\s]+/gi, '')
    .replace(/\s+(?:NoxChart|react-example)\/[^\s]+/gi, '');
  mainWindow.webContents.setUserAgent(cleanUserAgent);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAuthPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          minWidth: 420,
          minHeight: 540,
          title: 'Google 계정 로그인 — NoxChart',
          parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
          modal: false,
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
          },
        },
      };
    }
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-create-window', (childWindow) => {
    childWindow.webContents.setUserAgent(cleanUserAgent);
    childWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (isAuthPopupUrl(url)) {
        return { action: 'allow' };
      }
      if (isSafeExternalUrl(url)) {
        void shell.openExternal(url);
      }
      return { action: 'deny' };
    });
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
    // window.print() is unreliable in Electron (often silently does nothing), so print the
    // prepared chart image from a hidden window with webContents.print() and the OS dialog.
    ipcMain.handle('noxchart:print-image', async (_event, payload) => {
      const dataUrl = payload && typeof payload.dataUrl === 'string' ? payload.dataUrl : '';
      const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!match) return { ok: false, reason: 'invalid-image' };
      const title = String((payload && payload.title) || 'NoxChart').slice(0, 120);
      const landscape = payload && typeof payload.landscape === 'boolean' ? payload.landscape : true;
      const PAPERS = { A4: [210, 297], B4: [257, 364], A3: [297, 420] };
      const paperMm = PAPERS[payload && payload.paper] || PAPERS.A4;
      const sheetW = landscape ? paperMm[1] : paperMm[0];
      const sheetH = landscape ? paperMm[0] : paperMm[1];
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noxchart-print-'));
      const imgName = `chart.${match[1] === 'jpeg' ? 'jpg' : 'png'}`;
      fs.writeFileSync(path.join(dir, imgName), Buffer.from(match[2], 'base64'));
      const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
@page { size: ${sheetW}mm ${sheetH}mm; margin: 8mm; }
html, body { margin: 0; padding: 0; background: #fff; }
body { display: flex; align-items: center; justify-content: center; height: 100vh; }
img { max-width: 100%; max-height: 100vh; object-fit: contain; display: block;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style></head><body><img id="chart" src="${imgName}" alt=""></body></html>`;
      const htmlPath = path.join(dir, 'print.html');
      fs.writeFileSync(htmlPath, html, 'utf8');
      const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const printWin = new BrowserWindow({
        show: false,
        parent,
        width: 1100,
        height: 800,
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, javascript: true },
      });
      const cleanup = () => {
        try {
          if (!printWin.isDestroyed()) printWin.destroy();
        } catch {
          // ignore
        }
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      };
      try {
        await printWin.loadFile(htmlPath);
        // Make sure the (large) image is decoded before the print snapshot is taken.
        await printWin.webContents.executeJavaScript(
          "new Promise((r) => { const i = document.getElementById('chart'); if (!i || i.complete) r(true); else { i.onload = () => r(true); i.onerror = () => r(false); } })",
          true
        );
        const result = await new Promise((resolve) => {
          printWin.webContents.print(
            {
              silent: false,
              printBackground: true,
              landscape,
              // microns, portrait orientation; 'landscape' rotates it
              pageSize: { width: paperMm[0] * 1000, height: paperMm[1] * 1000 },
            },
            (success, failureReason) => resolve({ ok: Boolean(success), reason: failureReason || '' })
          );
        });
        return result;
      } catch (err) {
        return { ok: false, reason: err && err.message ? err.message : String(err) };
      } finally {
        cleanup();
      }
    });

    ipcMain.handle('noxchart:pick-directory', async (_event, defaultPath) => {
      const targetWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      let resolvedDefault;
      if (typeof defaultPath === 'string' && defaultPath.trim() && fs.existsSync(defaultPath.trim())) {
        resolvedDefault = defaultPath.trim();
      } else {
        try {
          const pics = app.getPath('pictures');
          if (pics && fs.existsSync(pics)) resolvedDefault = pics;
        } catch {
          // ignore
        }
      }
      const result = await dialog.showOpenDialog(targetWindow, {
        title: 'NoxChart 사진 저장 폴더 선택',
        defaultPath: resolvedDefault,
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

  let shutdownDone = false;
  app.on('before-quit', (event) => {
    if (shutdownDone || !serverHandle) return;
    // Give the server a moment to stop FFmpeg RTSP workers and close the DWARF socket;
    // otherwise orphaned ffmpeg.exe processes keep streaming from the scope after exit.
    event.preventDefault();
    const handle = serverHandle;
    serverHandle = null;
    const finish = () => {
      shutdownDone = true;
      app.quit();
    };
    const timer = setTimeout(finish, 3000);
    Promise.resolve()
      .then(() =>
        typeof handle.shutdown === 'function' ? handle.shutdown() : handle.server && handle.server.close()
      )
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timer);
        finish();
      });
  });
}
