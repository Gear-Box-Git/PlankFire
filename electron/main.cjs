const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const { writeFileSync } = require('node:fs');
const path = require('node:path');

// PLANKFIRE_SMOKE=<file.png>: start, run a few seconds, save a picture and quit. Used by the automated builds.
const smoke = process.env.PLANKFIRE_SMOKE;
if (smoke) {
  // Build machines have no graphics card.
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}

if (!smoke && !app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(open);

function open() {
  Menu.setApplicationMenu(null);
  // backgroundThrottling is off because an online battle goes on for the others while this window is out of sight.
  const win = new BrowserWindow({
    width: 1440, height: 810, minWidth: 960, minHeight: 600,
    backgroundColor: '#1b2444', title: 'Plankfire', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  let full = false;
  win.once('ready-to-show', () => { if (!smoke) win.maximize(); win.show(); if (full) win.setFullScreen(true); });
  // The game never leaves its own page; links open in the person's browser.
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  ipcMain.on('full-screen', (_, on) => win.setFullScreen(on));
  ipcMain.on('quit', () => app.quit());
  if (smoke) watch(win);
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

function watch(win) {
  const fail = why => { console.error(`SMOKE FAILED: ${why}`); app.exit(1); };
  win.webContents.on('console-message', e => { if (e.level === 'error') fail(e.message); });
  win.webContents.on('render-process-gone', (_, d) => fail(d.reason));
  setTimeout(() => fail('timed out'), 90000);
  setTimeout(async () => {
    try {
      const tick = await win.webContents.executeJavaScript('window.plankfire.battle.world.state.tick');
      writeFileSync(smoke, (await win.webContents.capturePage()).toPNG());
      if (!(tick > 20)) return fail(`the battle is not running (tick ${tick})`);
      console.log(`SMOKE OK: tick ${tick}`);
      app.exit(0);
    } catch (err) { fail(String(err)); }
  }, 15000);
}

// Opening the game twice brings the first window forward.
app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.on('window-all-closed', () => app.quit());
