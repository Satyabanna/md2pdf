const editor = document.getElementById('editor');
const preview = document.getElementById('preview');
const workspace = document.getElementById('workspace');
const statusFile = document.getElementById('status-file');
const statusDirty = document.getElementById('status-dirty');
const statusWords = document.getElementById('status-words');

let currentFilePath = null;
let currentFileName = 'Untitled.md';
let isDirty = false;

const DEFAULT_CONTENT = `# Welcome to MD2PDF

Write your **Markdown** here on the left, see the live preview on the right.

- Export to PDF or DOCX using the buttons above
- Open and save .md files
- Use the toolbar for quick formatting

> Tip: Ctrl+S to save, Ctrl+O to open, Ctrl+B / Ctrl+I for bold/italic.
`;

function setDirty(value) {
  isDirty = value;
  statusDirty.textContent = value ? '● unsaved changes' : '';
  window.api.setDirty(value);
  document.title = `${value ? '• ' : ''}${currentFileName} — MD2PDF`;
}

function updateStatusBar() {
  statusFile.textContent = currentFileName;
  const words = editor.value.trim().length ? editor.value.trim().split(/\s+/).length : 0;
  statusWords.textContent = `${words} word${words === 1 ? '' : 's'}`;
}

function renderPreview() {
  preview.innerHTML = window.api.renderMarkdown(editor.value).html;
}

let renderTimer = null;
function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(renderPreview, 120);
}

editor.addEventListener('input', () => {
  setDirty(true);
  updateStatusBar();
  scheduleRender();
});

// ---------- Toolbar: formatting ----------

function wrapSelection(marker) {
  const start = editor.selectionStart;
  const end = editor.selectionEnd;
  const value = editor.value;
  const selected = value.slice(start, end) || 'text';
  const before = value.slice(0, start);
  const after = value.slice(end);
  editor.value = `${before}${marker}${selected}${marker}${after}`;
  editor.focus();
  editor.selectionStart = start + marker.length;
  editor.selectionEnd = start + marker.length + selected.length;
  editor.dispatchEvent(new Event('input'));
}

function prefixLine(prefix) {
  const start = editor.selectionStart;
  const value = editor.value;
  let lineStart = value.lastIndexOf('\n', start - 1) + 1;
  editor.value = value.slice(0, lineStart) + prefix + value.slice(lineStart);
  editor.focus();
  const pos = start + prefix.length;
  editor.selectionStart = editor.selectionEnd = pos;
  editor.dispatchEvent(new Event('input'));
}

document.querySelectorAll('button[data-wrap]').forEach((btn) => {
  btn.addEventListener('click', () => wrapSelection(btn.dataset.wrap));
});
document.querySelectorAll('button[data-line]').forEach((btn) => {
  btn.addEventListener('click', () => prefixLine(btn.dataset.line));
});

document.getElementById('btn-link').addEventListener('click', () => {
  const start = editor.selectionStart;
  const end = editor.selectionEnd;
  const selected = editor.value.slice(start, end) || 'link text';
  const snippet = `[${selected}](https://)`;
  editor.value = editor.value.slice(0, start) + snippet + editor.value.slice(end);
  editor.focus();
  editor.dispatchEvent(new Event('input'));
});

document.getElementById('btn-image').addEventListener('click', () => {
  const start = editor.selectionStart;
  const snippet = `![alt text](image-url)`;
  editor.value = editor.value.slice(0, start) + snippet + editor.value.slice(start);
  editor.focus();
  editor.dispatchEvent(new Event('input'));
});

// ---------- View toggle ----------

const viewButtons = {
  editor: document.getElementById('view-editor'),
  split: document.getElementById('view-split'),
  preview: document.getElementById('view-preview'),
};

function setView(mode) {
  workspace.classList.remove('view-editor', 'view-preview');
  Object.values(viewButtons).forEach((b) => b.classList.remove('active'));
  if (mode === 'editor') {
    workspace.classList.add('view-editor');
    viewButtons.editor.classList.add('active');
  } else if (mode === 'preview') {
    workspace.classList.add('view-preview');
    viewButtons.preview.classList.add('active');
  } else {
    viewButtons.split.classList.add('active');
  }
}

viewButtons.editor.addEventListener('click', () => setView('editor'));
viewButtons.split.addEventListener('click', () => setView('split'));
viewButtons.preview.addEventListener('click', () => setView('preview'));

// ---------- Resizer ----------

const resizer = document.getElementById('resizer');
let resizing = false;
resizer.addEventListener('mousedown', () => { resizing = true; });
window.addEventListener('mousemove', (e) => {
  if (!resizing) return;
  const rect = workspace.getBoundingClientRect();
  const pct = ((e.clientX - rect.left) / rect.width) * 100;
  const clamped = Math.min(80, Math.max(20, pct));
  editor.style.flex = `1 1 ${clamped}%`;
  preview.style.flex = `1 1 ${100 - clamped}%`;
});
window.addEventListener('mouseup', () => { resizing = false; });

// ---------- File operations ----------

async function confirmDiscardIfDirty() {
  if (!isDirty) return true;
  return window.confirm('You have unsaved changes. Discard them and continue?');
}

document.getElementById('btn-new').addEventListener('click', async () => {
  if (!(await confirmDiscardIfDirty())) return;
  editor.value = '';
  currentFilePath = null;
  currentFileName = 'Untitled.md';
  setDirty(false);
  updateStatusBar();
  renderPreview();
  editor.focus();
});

document.getElementById('btn-open').addEventListener('click', async () => {
  if (!(await confirmDiscardIfDirty())) return;
  const result = await window.api.openFile();
  if (!result) return;
  editor.value = result.content;
  currentFilePath = result.filePath;
  currentFileName = result.name;
  setDirty(false);
  updateStatusBar();
  renderPreview();
});

document.getElementById('btn-save').addEventListener('click', doSave);
async function doSave() {
  const result = await window.api.saveFile({ filePath: currentFilePath, content: editor.value });
  if (result.canceled) return false;
  currentFilePath = result.filePath;
  currentFileName = result.name;
  setDirty(false);
  updateStatusBar();
  return true;
}

document.getElementById('btn-saveas').addEventListener('click', async () => {
  const result = await window.api.saveFileAs({ content: editor.value, suggestedName: currentFileName });
  if (result.canceled) return;
  currentFilePath = result.filePath;
  currentFileName = result.name;
  setDirty(false);
  updateStatusBar();
});

// ---------- Export ----------

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function buildExportHtml(meta, bodyHtml) {
  const title = meta.title || currentFileName.replace(/\.[^.]+$/, '');
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(title)}</title>
<style>
  /* Printed/exported output can't scroll like the on-screen preview, so wide
     code and long unbroken table cell text must wrap instead of overflowing
     off the page edge. */
  body { font-family: 'Calibri', 'Segoe UI', sans-serif; color: #24292e; line-height: 1.6; padding: 10px 4px; }
  h1, h2, h3, h4, h5, h6 { font-weight: 600; margin-top: 1.3em; margin-bottom: 0.5em; }
  h1 { font-size: 2em; border-bottom: 1px solid #eaecef; padding-bottom: 0.3em; }
  h2 { font-size: 1.5em; border-bottom: 1px solid #eaecef; padding-bottom: 0.3em; }
  code { background: #f1f2f4; padding: 0.15em 0.4em; border-radius: 4px; font-family: Consolas, monospace; font-size: 0.9em; word-break: break-word; }
  pre { background: #f6f8fa; padding: 14px 16px; border-radius: 6px; white-space: pre-wrap; word-break: break-word; }
  pre code { background: none; padding: 0; }
  blockquote { border-left: 4px solid #dfe2e5; color: #6a737d; padding: 0 1em; margin-left: 0; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 1em; table-layout: fixed; }
  th, td { border: 1px solid #dfe2e5; padding: 6px 12px; word-break: break-word; }
  th { background: #f6f8fa; }
  img { max-width: 100%; }
  a { color: #0366d6; }
  hr { border: none; border-top: 1px solid #dfe2e5; margin: 2em 0; }
  .footnotes { margin-top: 2.5em; padding-top: 1em; border-top: 1px solid #eaecef; font-size: 0.85em; color: #57606a; }
  .footnotes ol { padding-left: 1.2em; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

document.getElementById('btn-export-pdf').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const original = btn.textContent;
  btn.textContent = 'Exporting…';
  btn.disabled = true;
  try {
    const { html: bodyHtml, meta } = window.api.renderMarkdown(editor.value);
    const html = buildExportHtml(meta, bodyHtml);
    const result = await window.api.exportPdf({ html, suggestedName: currentFileName });
    if (!result.canceled) {
      statusDirty.textContent = `Saved PDF: ${result.filePath}`;
      setTimeout(() => { statusDirty.textContent = isDirty ? '● unsaved changes' : ''; }, 4000);
    }
  } catch (err) {
    window.alert('Failed to export PDF: ' + err.message);
  } finally {
    btn.textContent = original;
    btn.disabled = false;
  }
});

document.getElementById('btn-export-docx').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const original = btn.textContent;
  btn.textContent = 'Exporting…';
  btn.disabled = true;
  try {
    const { html: bodyHtml, meta } = window.api.renderMarkdown(editor.value);
    const html = buildExportHtml(meta, bodyHtml);
    const result = await window.api.exportDocx({ html, meta, suggestedName: currentFileName });
    if (!result.canceled) {
      statusDirty.textContent = `Saved DOCX: ${result.filePath}`;
      setTimeout(() => { statusDirty.textContent = isDirty ? '● unsaved changes' : ''; }, 4000);
    }
  } catch (err) {
    window.alert('Failed to export DOCX: ' + err.message);
  } finally {
    btn.textContent = original;
    btn.disabled = false;
  }
});

// ---------- Keyboard shortcuts ----------

window.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's' && e.shiftKey) {
    e.preventDefault();
    document.getElementById('btn-saveas').click();
  } else if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    doSave();
  } else if (mod && e.key.toLowerCase() === 'o') {
    e.preventDefault();
    document.getElementById('btn-open').click();
  } else if (mod && e.key.toLowerCase() === 'n') {
    e.preventDefault();
    document.getElementById('btn-new').click();
  } else if (mod && e.key.toLowerCase() === 'b' && document.activeElement === editor) {
    e.preventDefault();
    wrapSelection('**');
  } else if (mod && e.key.toLowerCase() === 'i' && document.activeElement === editor) {
    e.preventDefault();
    wrapSelection('_');
  }
});

// ---------- Save-before-close handoff from main process ----------

window.api.onRequestSaveBeforeClose(async () => {
  const saved = await doSave();
  if (saved) window.api.closeNow();
});

// ---------- Init ----------

editor.value = DEFAULT_CONTENT;
updateStatusBar();
renderPreview();
setDirty(false);
