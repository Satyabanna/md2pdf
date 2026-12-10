const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 760,
    minHeight: 500,
    backgroundColor: '#1e1e1e',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // Electron sandboxes preload scripts by default (since v20), which blocks
      // require() of npm packages (marked, dompurify) beyond a small allow-list.
      // Disabled here so preload.js can require them; the page itself still has
      // no Node access (contextIsolation + nodeIntegration:false above).
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile('index.html');

  mainWindow.webContents.on('preload-error', (event, preloadPath, error) => {
    dialog.showErrorBox('MD2PDF failed to load its bridge script', `${preloadPath}\n\n${error.stack || error.message}`);
  });

  mainWindow.on('close', (e) => {
    if (unsavedChanges) {
      const choice = dialog.showMessageBoxSync(mainWindow, {
        type: 'question',
        buttons: ['Save', "Don't Save", 'Cancel'],
        defaultId: 0,
        cancelId: 2,
        message: 'You have unsaved changes. Do you want to save before closing?',
      });
      if (choice === 2) {
        e.preventDefault();
      } else if (choice === 0) {
        e.preventDefault();
        mainWindow.webContents.send('app:request-save-before-close');
      }
    }
  });
}

let unsavedChanges = false;
ipcMain.on('app:dirty-state', (event, dirty) => {
  unsavedChanges = dirty;
});
ipcMain.on('app:close-now', () => {
  unsavedChanges = false;
  mainWindow.close();
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// ---------- File open/save (Markdown) ----------

ipcMain.handle('file:open', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Markdown File',
    filters: [
      { name: 'Markdown', extensions: ['md', 'markdown', 'txt'] },
      { name: 'All Files', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const content = await fs.readFile(filePath, 'utf-8');
  return { filePath, content, name: path.basename(filePath) };
});

ipcMain.handle('file:save', async (event, { filePath, content }) => {
  let targetPath = filePath;
  if (!targetPath) {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Markdown File',
      defaultPath: 'untitled.md',
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    targetPath = result.filePath;
  }
  await fs.writeFile(targetPath, content, 'utf-8');
  return { canceled: false, filePath: targetPath, name: path.basename(targetPath) };
});

ipcMain.handle('file:saveAs', async (event, { content, suggestedName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Markdown File As',
    defaultPath: suggestedName || 'untitled.md',
    filters: [{ name: 'Markdown', extensions: ['md'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  await fs.writeFile(result.filePath, content, 'utf-8');
  return { canceled: false, filePath: result.filePath, name: path.basename(result.filePath) };
});

// ---------- Export: PDF ----------

ipcMain.handle('export:pdf', async (event, { html, suggestedName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export as PDF',
    defaultPath: (suggestedName || 'document').replace(/\.[^.]+$/, '') + '.pdf',
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };

  const printWin = new BrowserWindow({
    show: false,
    webPreferences: { offscreen: true },
  });

  try {
    await printWin.loadURL('data:text/html;charset=UTF-8,' + encodeURIComponent(html));
    const pdfBuffer = await printWin.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6, marginType: 'default' },
    });
    await fs.writeFile(result.filePath, pdfBuffer);
    return { canceled: false, filePath: result.filePath };
  } finally {
    printWin.close();
  }
});

// ---------- Export: DOCX ----------

ipcMain.handle('export:docx', async (event, { html, meta, suggestedName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export as DOCX',
    defaultPath: (suggestedName || 'document').replace(/\.[^.]+$/, '') + '.docx',
    filters: [{ name: 'Word Document', extensions: ['docx'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };

  const HTMLtoDOCX = require('html-to-docx');
  const fileBuffer = await HTMLtoDOCX(html, null, {
    table: { row: { cantSplit: true } },
    footer: false,
    pageNumber: false,
    font: 'Calibri',
    fontSize: 22,
    title: meta && meta.title,
    creator: meta && meta.author,
    description: meta && meta.description,
  });
  await fs.writeFile(result.filePath, fileBuffer);
  return { canceled: false, filePath: result.filePath };
});

// ---------- Reveal in folder / open externally ----------

ipcMain.handle('shell:showInFolder', async (event, filePath) => {
  shell.showItemInFolder(filePath);
});
