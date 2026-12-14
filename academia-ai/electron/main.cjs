const { app, BrowserWindow, ipcMain, globalShortcut, screen, session } = require('electron');
const fs = require('fs');
const path = require('path');
const backend = require('./backend.cjs');
const { pathToFileURL } = require('node:url');
const { execFile } = require('child_process');

const SIZES = {
  icon: { width: 64, height: 64 },
  panel: { width: 420, height: 620 }
};

const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+Space';
const FALLBACK_SHORTCUTS = [
  DEFAULT_SHORTCUT,
  'Alt+Shift+Space',
  'CommandOrControl+Alt+Space',
  'Alt+A'
];

// Transparent windows can render invisibly on some Windows graphics drivers.
// Software rendering avoids that. The app is small, so this has no visible cost.
app.disableHardwareAcceleration();

let win = null;
let currentMode = 'icon';
let isPinned = true;
let activeShortcut = null;
let topmostGuardTimer = null;
let blurReassertTimer = null;
let savedState = {};
let lastIconPos = null;

// Expanding remembers where the icon was and where the panel opened.
// Collapsing restores the icon at the same spot, shifted by any movement the panel had.
let expansion = null;

// Dragging uses a 60fps main-process cursor loop + explicit setBounds sizes.
let pendingDrag = null;
let dragState = null;
let dragTimer = null;

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadState() {
  try {
    const raw = fs.readFileSync(getStateFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // Missing or unreadable state file; start fresh.
  }
  return {};
}

function saveState(patch) {
  savedState = { ...savedState, ...patch };
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getStateFilePath(), JSON.stringify(savedState, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist window state:', err);
  }
}

function resolveFrontendTarget() {
  const dev = !app.isPackaged && process.env.ELECTRON_DEV_URL;
  if (dev) {
    const url = new URL(dev);
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) {
      throw new Error('The development UI must use a loopback HTTP address.');
    }
    return { type: 'url', target: url.href };
  }
  return { type: 'file', target: path.join(__dirname, '..', 'dist', 'index.html') };
}

function clampToWorkArea(x, y, width, height, referencePoint) {
  const ref = referencePoint || {
    x: Math.round(x + width / 2),
    y: Math.round(y + height / 2)
  };
  const { workArea } = screen.getDisplayNearestPoint(ref);
  const maxX = workArea.x + Math.max(0, workArea.width - width);
  const maxY = workArea.y + Math.max(0, workArea.height - height);
  const nx = Math.round(Math.min(Math.max(x, workArea.x), maxX));
  const ny = Math.round(Math.min(Math.max(y, workArea.y), maxY));
  return { x: nx, y: ny, width, height };
}

function getInitialIconBounds() {
  const { width, height } = SIZES.icon;
  const saved = savedState.iconPosition;
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    return clampToWorkArea(saved.x, saved.y, width, height);
  }
  const { workArea } = screen.getPrimaryDisplay();
  return clampToWorkArea(
    workArea.x + workArea.width - width - 24,
    workArea.y + workArea.height - height - 24,
    width,
    height
  );
}

function shouldStayOnTop() {
  // The floating icon must always stay above other windows so it stays accessible.
  // The expanded panel follows the Pin toggle (enabled by default).
  return currentMode === 'icon' || isPinned;
}

function applyAlwaysOnTop(bringToFront = true) {
  if (!win || win.isDestroyed()) return;
  if (shouldStayOnTop()) {
    // 'screen-saver' with relativeLevel 1 keeps the window above browsers, maximized windows,
    // taskbar overlays, and newly opened apps on Windows 10/11.
    win.setAlwaysOnTop(true, 'screen-saver', 1);
    try {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } catch {
      // Ignore if unsupported by the OS window manager.
    }
    if (bringToFront && win.isVisible()) {
      win.moveTop();
    }
  } else {
    win.setAlwaysOnTop(false);
    try {
      win.setVisibleOnAllWorkspaces(false);
    } catch {
      // Ignore if unsupported by the OS window manager.
    }
  }
}

function startTopmostGuard() {
  stopTopmostGuard();
  topmostGuardTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    if (!shouldStayOnTop() || dragState || pendingDrag || win.isFocused()) return;
    applyAlwaysOnTop(true);
  }, 1000);
}

function stopTopmostGuard() {
  if (topmostGuardTimer) {
    clearInterval(topmostGuardTimer);
    topmostGuardTimer = null;
  }
  if (blurReassertTimer) {
    clearTimeout(blurReassertTimer);
    blurReassertTimer = null;
  }
}

function persistIconPosition(x, y) {
  lastIconPos = { x: Math.round(x), y: Math.round(y) };
  saveState({ iconPosition: lastIconPos });
}

function focusAssistantWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  applyAlwaysOnTop(true);
  win.show();
  win.focus();
  win.webContents.focus();
}

async function createWindow() {
  const initial = getInitialIconBounds();
  lastIconPos = { x: initial.x, y: initial.y };
  currentMode = 'icon';

  win = new BrowserWindow({
    width: initial.width,
    height: initial.height,
    x: initial.x,
    y: initial.y,
    transparent: true,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  applyAlwaysOnTop(false);

  win.once('ready-to-show', () => {
    if (!win || win.isDestroyed()) return;
    const size = SIZES[currentMode];
    const target = clampToWorkArea(
      currentMode === 'icon' && lastIconPos ? lastIconPos.x : win.getBounds().x,
      currentMode === 'icon' && lastIconPos ? lastIconPos.y : win.getBounds().y,
      size.width,
      size.height
    );
    win.setBounds(target);
    applyAlwaysOnTop(false);
    win.show();
    applyAlwaysOnTop(true);
    startTopmostGuard();
  });

  win.on('show', () => {
    applyAlwaysOnTop(true);
  });

  win.on('restore', () => {
    applyAlwaysOnTop(true);
  });

  win.on('blur', () => {
    if (dragState || pendingDrag) dragEnd();
    if (!shouldStayOnTop()) return;
    applyAlwaysOnTop(true);
    if (blurReassertTimer) clearTimeout(blurReassertTimer);
    blurReassertTimer = setTimeout(() => {
      blurReassertTimer = null;
      if (win && !win.isDestroyed() && win.isVisible() && !win.isFocused() && shouldStayOnTop()) {
        applyAlwaysOnTop(true);
      }
    }, 120);
  });

  win.on('closed', () => {
    pointerWindow?.close();
    stopDragTimer();
    stopTopmostGuard();
    pendingDrag = null;
    dragState = null;
    win = null;
  });

  const resolved = resolveFrontendTarget();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const expected = resolved.type === 'file' ? pathToFileURL(resolved.target).href : resolved.target;
    if (url !== expected) event.preventDefault();
  });
  if (!win || win.isDestroyed()) return;
  if (resolved.type === 'url') {
    win.loadURL(resolved.target);
  } else {
    win.loadFile(resolved.target);
  }
}

function setMode(mode) {
  if (!win || win.isDestroyed() || !SIZES[mode]) return;
  stopDragTimer();
  pendingDrag = null;
  dragState = null;

  const current = win.getBounds();
  const { width, height } = SIZES[mode];

  if (mode === 'panel') {
    if (currentMode === 'panel') {
      focusAssistantWindow();
      return;
    }

    const iconX = lastIconPos ? lastIconPos.x : current.x;
    const iconY = lastIconPos ? lastIconPos.y : current.y;
    const iconW = SIZES.icon.width;
    const iconH = SIZES.icon.height;
    const iconCenter = { x: Math.round(iconX + iconW / 2), y: Math.round(iconY + iconH / 2) };
    const { workArea } = screen.getDisplayNearestPoint(iconCenter);

    // Open the panel toward the center of the screen relative to where the icon sits.
    const openLeft = iconCenter.x > workArea.x + workArea.width / 2;
    const openUp = iconCenter.y > workArea.y + workArea.height / 2;
    const rawX = openLeft ? iconX + iconW - width : iconX;
    const rawY = openUp ? iconY + iconH - height : iconY;

    const panel = clampToWorkArea(rawX, rawY, width, height, iconCenter);
    expansion = { icon: { x: iconX, y: iconY }, panel: { x: panel.x, y: panel.y } };
    currentMode = 'panel';
    win.setBounds(panel);
    focusAssistantWindow();
    return;
  }

  // mode === 'icon'
  if (currentMode === 'icon') {
    const target = clampToWorkArea(
      lastIconPos ? lastIconPos.x : current.x,
      lastIconPos ? lastIconPos.y : current.y,
      width,
      height
    );
    win.setBounds(target);
    applyAlwaysOnTop(true);
    return;
  }

  let target;
  if (expansion) {
    const shiftX = current.x - expansion.panel.x;
    const shiftY = current.y - expansion.panel.y;
    target = clampToWorkArea(expansion.icon.x + shiftX, expansion.icon.y + shiftY, width, height);
    expansion = null;
    if (shiftX !== 0 || shiftY !== 0) {
      persistIconPosition(target.x, target.y);
    } else {
      lastIconPos = { x: target.x, y: target.y };
    }
  } else {
    target = clampToWorkArea(
      lastIconPos ? lastIconPos.x : current.x,
      lastIconPos ? lastIconPos.y : current.y,
      width,
      height
    );
    lastIconPos = { x: target.x, y: target.y };
  }

  currentMode = 'icon';
  win.setBounds(target);
  applyAlwaysOnTop(true);
}

function stopDragTimer() {
  if (dragTimer) {
    clearInterval(dragTimer);
    dragTimer = null;
  }
}

function stepDrag() {
  if (!win || win.isDestroyed() || !dragState) return;
  const cursor = screen.getCursorScreenPoint();
  const target = clampToWorkArea(
    cursor.x - dragState.dx,
    cursor.y - dragState.dy,
    dragState.width,
    dragState.height,
    cursor
  );
  if (target.x === dragState.lastX && target.y === dragState.lastY) return;
  dragState.lastX = target.x;
  dragState.lastY = target.y;
  dragState.moved = true;
  // Always use setBounds with fixed logical width/height so Windows DPI scaling
  // (e.g. 125% / 150%) never grows the window on move.
  win.setBounds(target);
}

function dragPrepare() {
  if (!win || win.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const b = win.getBounds();
  const size = SIZES[currentMode];
  pendingDrag = {
    dx: cursor.x - b.x,
    dy: cursor.y - b.y,
    width: size.width,
    height: size.height,
    lastX: b.x,
    lastY: b.y,
    moved: false
  };
}

function dragStart() {
  if (!win || win.isDestroyed()) return;
  if (!pendingDrag) dragPrepare();
  if (!pendingDrag) return;
  dragState = pendingDrag;
  pendingDrag = null;
  stepDrag();
  stopDragTimer();
  dragTimer = setInterval(stepDrag, 16);
}

function dragMove() {
  if (!dragState && pendingDrag) {
    dragStart();
    return;
  }
  stepDrag();
}

function dragEnd() {
  stopDragTimer();
  pendingDrag = null;
  if (!dragState) return;
  const didMove = dragState.moved;
  dragState = null;
  if (!win || win.isDestroyed()) return;

  if (didMove) {
    const b = win.getBounds();
    if (currentMode === 'icon') {
      persistIconPosition(b.x, b.y);
    } else if (expansion) {
      const shiftX = b.x - expansion.panel.x;
      const shiftY = b.y - expansion.panel.y;
      const iconTarget = clampToWorkArea(
        expansion.icon.x + shiftX,
        expansion.icon.y + shiftY,
        SIZES.icon.width,
        SIZES.icon.height
      );
      persistIconPosition(iconTarget.x, iconTarget.y);
    }
  }
  applyAlwaysOnTop(true);
}

function setPinned(pinned) {
  isPinned = Boolean(pinned);
  applyAlwaysOnTop(isPinned);
}

function handleShortcutTriggered() {
  if (!win || win.isDestroyed()) return;
  if (currentMode === 'icon') {
    focusAssistantWindow();
    win.webContents.send('academia:open');
    return;
  }

  // Already in panel mode: if unfocused, bring to front & focus input; if already focused, minimize.
  if (!win.isFocused()) {
    focusAssistantWindow();
    win.webContents.send('academia:focusInput');
  } else {
    win.webContents.send('academia:toggle');
  }
}

function registerToggleShortcut(accelerator) {
  if (typeof accelerator !== 'string' || !accelerator.trim()) {
    return { ok: false, shortcut: activeShortcut, error: 'Invalid shortcut.' };
  }
  const normalized = accelerator.trim();
  if (normalized === activeShortcut && globalShortcut.isRegistered(normalized)) {
    return { ok: true, shortcut: activeShortcut };
  }

  let registered = false;
  try {
    registered = globalShortcut.register(normalized, handleShortcutTriggered);
  } catch (err) {
    return { ok: false, shortcut: activeShortcut, error: `Invalid shortcut format: ${err.message}` };
  }

  if (!registered) {
    return {
      ok: false,
      shortcut: activeShortcut,
      error: `Could not register ${normalized}. Another app may already be using it.`
    };
  }

  if (activeShortcut && activeShortcut !== normalized) {
    globalShortcut.unregister(activeShortcut);
  }
  activeShortcut = normalized;
  return { ok: true, shortcut: activeShortcut };
}

function initGlobalShortcut() {
  const candidates = [];
  if (typeof savedState.shortcut === 'string' && savedState.shortcut.trim()) {
    candidates.push(savedState.shortcut.trim());
  }
  for (const fallback of FALLBACK_SHORTCUTS) {
    if (!candidates.includes(fallback)) candidates.push(fallback);
  }

  for (const candidate of candidates) {
    const res = registerToggleShortcut(candidate);
    if (res.ok) return;
  }
  console.warn('Could not register any default global shortcut. Another app may own them.');
}

function reclampWindowToDisplay() {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds();
  const size = SIZES[currentMode];
  const target = clampToWorkArea(b.x, b.y, size.width, size.height);
  win.setBounds(target);
  if (currentMode === 'icon') {
    persistIconPosition(target.x, target.y);
  }
}

ipcMain.on('academia:setMode', (_event, mode) => setMode(mode));
ipcMain.on('academia:dragPrepare', () => dragPrepare());
ipcMain.on('academia:dragStart', () => dragStart());
ipcMain.on('academia:dragMove', () => dragMove());
ipcMain.on('academia:dragEnd', () => dragEnd());
ipcMain.on('academia:setPinned', (_event, pinned) => setPinned(pinned));
ipcMain.on('academia:close', () => app.quit());

ipcMain.handle('academia:getShortcut', () => activeShortcut);
let pointerWindow;
function showDesktopPoint(activity) {
  if (!activity?.active || !Array.isArray(activity.screen)) {
    pointerWindow?.hide();
    return;
  }
  if (!pointerWindow || pointerWindow.isDestroyed()) {
    pointerWindow = new BrowserWindow({
      width: 32, height: 32, frame: false, transparent: true, show: false,
      focusable: false, skipTaskbar: true, hasShadow: false, resizable: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
    });
    pointerWindow.setIgnoreMouseEvents(true);
    pointerWindow.setAlwaysOnTop(true, 'screen-saver');
    pointerWindow.loadURL('data:text/html,' + encodeURIComponent(
      '<style>body{margin:5px;border:3px solid #916cff;border-radius:50%;height:16px;box-shadow:0 0 0 2px white}</style>'
    ));
    pointerWindow.on('closed', () => { pointerWindow = undefined; });
  }
  const point = { x: Math.round(activity.screen[0] + activity.x), y: Math.round(activity.screen[1] + activity.y) };
  const pos = process.platform === 'win32' ? screen.screenToDipPoint(point) : point;
  pointerWindow.setBounds({ x: pos.x - 16, y: pos.y - 16, width: 32, height: 32 });
  pointerWindow.showInactive();
}

ipcMain.handle('academia:backend', async (event, action, data) => {
  const frame = event.senderFrame;
  const built = pathToFileURL(path.resolve(__dirname, '../dist/index.html')).href;
  const url = frame && new URL(frame.url);
  const dev = url && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (event.sender !== win?.webContents || frame !== win.webContents.mainFrame ||
      !(url?.href === built || (!app.isPackaged && dev))) throw new Error('Invalid desktop session.');
  try {
    const result = await backend.call(action, data);
    if (action === 'activity') showDesktopPoint(result.activity);
    if (action === 'disconnect' || action === 'stop') showDesktopPoint(null);
    return result;
  } catch (error) {
    if (action === 'activity') showDesktopPoint(null);
    throw error;
  }
});
let closingSession = false;
app.on('before-quit', event => {
  if (closingSession) return;
  event.preventDefault();
  closingSession = true;
  backend.shutdown().catch(() => {}).finally(() => app.quit());
});
let synthesis = null;
const root = path.resolve(__dirname, '../..');
const python = path.join(root, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

ipcMain.handle('academia:transcribe', (event, clip, language) => {
  if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame ||
      !(clip instanceof Uint8Array) || !clip.length || clip.length > 2 * 1024 * 1024 ||
      typeof language !== 'string' || !/^[a-z]{2}$/.test(language)) {
    throw new Error('Invalid microphone recording.');
  }
  return new Promise((resolve, reject) => {
    const child = execFile(python, ['-m', 'app.live.transcribe_clip', language], {
      cwd: path.join(root, 'backend'),
      env: { ...process.env, ALEXA_WHISPER_MODEL: process.env.ALEXA_WHISPER_MODEL || path.join(root, 'venv/whisper-base'), HF_HUB_OFFLINE: '1' },
      windowsHide: true,
      timeout: 120000,
      encoding: 'utf8'
    }, (error, transcript) => {
      if (error) reject(new Error('Local transcription failed. Check the Whisper model and virtual environment.'));
      else resolve(transcript.trim());
    });
    child.stdin.on('error', () => {}); // execFile reports process failures.
    child.stdin.end(clip);
  });
});

function cancelSpeech() {
  synthesis?.kill();
  synthesis = null;
}

app.on('before-quit', cancelSpeech);
ipcMain.on('academia:stopSpeech', (event) => {
  if (event.sender === win?.webContents) cancelSpeech();
});
ipcMain.handle('academia:synthesize', (event, text) => {
  if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame ||
      typeof text !== 'string' || !text.trim() || [...text].length > 300) {
    throw new Error('Invalid speech request.');
  }
  cancelSpeech();
  return new Promise((resolve, reject) => {
    const child = execFile(python, ['-m', 'app.tts'], {
      cwd: path.join(root, 'backend'),
      env: { ...process.env, TTS_CACHE_DIR: process.env.TTS_CACHE_DIR || path.join(root, 'venv/piper-voices') },
      windowsHide: true,
      timeout: 120000,
      maxBuffer: 16 * 1024 * 1024,
      encoding: 'buffer'
    }, (error, wav) => {
      if (synthesis === child) synthesis = null;
      if (error) reject(new Error('Speech failed. Check the Python environment and Piper voice.'));
      else resolve(wav);
    });
    synthesis = child;
    child.stdin.on('error', () => {}); // execFile reports launch and exit failures.
    child.stdin.end(text, 'utf8');
  });
});
ipcMain.handle('academia:setShortcut', (_event, accelerator) => {
  const result = registerToggleShortcut(accelerator);
  if (result.ok) {
    saveState({ shortcut: result.shortcut });
  }
  return result;
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.whenReady().then(async () => {
    savedState = loadState();

    // Only microphone access is granted to the renderer. Everything else is denied.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'media');
    });

    await createWindow();
    initGlobalShortcut();

    screen.on('display-removed', reclampWindowToDisplay);
    screen.on('display-metrics-changed', reclampWindowToDisplay);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow();
    });
  });
}

app.on('second-instance', () => {
  if (win && !win.isDestroyed()) {
    focusAssistantWindow();
    if (currentMode === 'icon') {
      win.webContents.send('academia:open');
    }
  }
});

app.on('will-quit', () => {
  stopDragTimer();
  stopTopmostGuard();
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  app.quit();
});
