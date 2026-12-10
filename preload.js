const { contextBridge, ipcRenderer } = require('electron');
const { marked } = require('marked');
const { gfmHeadingId } = require('marked-gfm-heading-id');
const footnote = require('marked-footnote');
const createDOMPurify = require('dompurify');

// Electron preload scripts already run alongside a real DOM (window/document),
// so DOMPurify can use it directly — no jsdom needed. jsdom pulls in a worker
// thread that loads a script file from node_modules, which breaks once the
// app is packaged into app.asar (the worker can't read a script from inside
// the archive), silently killing this whole preload script.
const DOMPurify = createDOMPurify(window);

marked.setOptions({ gfm: true, breaks: false });
// Give headings id="..." slugs (so [text](#heading-slug) links resolve) and
// parse [^1]/[^1]: footnote syntax into real numbered notes — neither is on
// by default in marked v5+.
marked.use(gfmHeadingId());
marked.use(footnote());

// Minimal flat "key: value" YAML front matter reader — not a full YAML parser,
// just enough for the common title/author/date front matter block. Anything
// more structured (lists, nesting) is left in the value string as-is.
function extractFrontMatter(markdown) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(markdown || '');
  if (!match) return { meta: {}, body: markdown || '' };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, '');
  }
  return { meta, body: markdown.slice(match[0].length) };
}

function renderMarkdown(markdown) {
  const { meta, body } = extractFrontMatter(markdown);
  const rawHtml = marked.parse(body);
  const html = DOMPurify.sanitize(rawHtml, { ADD_ATTR: ['target'] });
  return { html, meta };
}

contextBridge.exposeInMainWorld('api', {
  renderMarkdown: (markdown) => renderMarkdown(markdown),
  openFile: () => ipcRenderer.invoke('file:open'),
  saveFile: (payload) => ipcRenderer.invoke('file:save', payload),
  saveFileAs: (payload) => ipcRenderer.invoke('file:saveAs', payload),
  exportPdf: (payload) => ipcRenderer.invoke('export:pdf', payload),
  exportDocx: (payload) => ipcRenderer.invoke('export:docx', payload),
  showInFolder: (filePath) => ipcRenderer.invoke('shell:showInFolder', filePath),
  setDirty: (dirty) => ipcRenderer.send('app:dirty-state', dirty),
  closeNow: () => ipcRenderer.send('app:close-now'),
  onRequestSaveBeforeClose: (cb) => ipcRenderer.on('app:request-save-before-close', cb),
});
