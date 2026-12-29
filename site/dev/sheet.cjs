// A stand-in for Google Sheets on this computer. It runs the real Code.gs against the newest .xlsx in data/, read into memory. The file is never changed.
// Start with: node dev/sheet.cjs   (API_SECRET must match .dev.vars)
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const { newest, read } = require('./excel.cjs'), file = newest();
const wb = file ? read(file) : JSON.parse(fs.readFileSync(__dirname + '/data/wb.json', 'utf8'));
const L = c => { let s = ''; while (c) { s = String.fromCharCode(65 + (c - 1) % 26) + s; c = (c - 1) / 26 | 0; } return s; };
const N = s => [...s].reduce((t, x) => t * 26 + x.charCodeAt(0) - 64, 0);
let writes = 0, fakeNow = [new Date().getFullYear(), new Date().getMonth() + 1], mails = [], mailFails = false, triggers = ['nightly'];
class Sheet {
  constructor(name, max = 1000) { this.name = name; this.c = new Map(); this.max = max; this.cols = 26; this.hidden = []; this.looks = new Map(); this.rules = []; this.locked = new Set(); }
  clone() { const s = new Sheet(this.name, this.max); this.c.forEach((v, k) => s.c.set(k, { ...v })); this.looks.forEach((v, k) => s.looks.set(k, { ...v })); s.rules = this.rules; return s; }
  cell(r, c) { return this.c.get(r + ',' + c) || { v: '' }; }
  set(r, c, v) {
    assert(!this.locked.has(r + ',' + c), 'refused by a dropdown');
    assert(r <= this.max && c <= this.cols, 'out of sheet'); writes++;
    if (typeof v === 'string') { if (v[0] === "'") v = v.slice(1); else { assert(v[0] !== '=', 'formula injected'); assert(!/^\d/.test(v), 'would be reparsed: ' + v); } }
    this.c.set(r + ',' + c, { v });
  }
  getLastRow() { let m = 0; this.c.forEach((x, k) => { if (x.v !== '' || x.f) m = Math.max(m, +k.split(',')[0]); }); return m; }
  getMaxRows() { return this.max; } getMaxColumns() { return this.cols; }
  insertRowsAfter(_, n) { this.max += n; } insertColumnsAfter(_, n) { this.cols += n; }
  deleteRow(r) { for (let i = r; i < this.max; i++) for (let j = 1; j <= this.cols; j++) { const b = this.c.get((i + 1) + ',' + j); b ? this.c.set(i + ',' + j, b) : this.c.delete(i + ',' + j); } }
  deleteRows(r, n) { while (n--) this.deleteRow(r); }
  getName() { return this.name; } setFrozenRows() {}
  hideColumns(c) { this.hidden.push(c); } setColumnWidth() {} setRowHeight() {}
  getConditionalFormatRules() { return this.rules; } setConditionalFormatRules(r) { this.rules = r; }
  getRange(r, c, nr = 1, nc = 1) {
    if (typeof r === 'string') return { a1: r };
    assert(nr > 0 && nc > 0); const s = this;
    const R = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => s.cell(r + i, c + j).v)),
      getValue: () => s.cell(r, c).v,
      setValues(v) { assert.equal(v.length, nr); v.forEach((row, i) => { assert.equal(row.length, nc); row.forEach((x, j) => s.set(r + i, c + j, x)); }); return R; },
      setValue(v) { s.set(r, c, v); return R; },
      setFormula(f) { s.c.set(r + ',' + c, { v: 0, f }); return R; },
      setFormulas(f) { assert.equal(f.length, nr); f.forEach((row, i) => { assert.equal(row.length, nc); row.forEach((x, j) => s.c.set((r + i) + ',' + (c + j), { v: 0, f: x })); }); return R; },
      copyTo(to) { to.each((r2, c2, i, j) => { const l = s.looks.get((r + i % nr) + ',' + (c + j % nc)); if (l) s.looks.set(r2 + ',' + c2, { ...l }); }); },
      each(f) { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) f(r + i, c + j, i, j); }, box: [r, c, nr, nc], merge: () => R, clearDataValidations: () => { R.each((a, b) => s.locked.delete(a + ',' + b)); return R; },
      clearContent() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) s.c.delete((r + i) + ',' + (c + j)); },
      deleteCells() { assert.equal(nr, 1); for (let i = r; i < s.max; i++) for (let j = c; j < c + nc; j++) { const b = s.c.get((i + 1) + ',' + j); b ? s.c.set(i + ',' + j, b) : s.c.delete(i + ',' + j); } },
    };
    // What a cell looks like is kept too, so it can be checked.
    for (const p of ['FontWeight', 'FontSize', 'FontFamily', 'FontStyle', 'FontColor', 'Background', 'NumberFormat', 'HorizontalAlignment', 'VerticalAlignment', 'Border']) R['set' + p] = (v) => { R.each((a, b) => s.looks.set(a + ',' + b, { ...s.looks.get(a + ',' + b), [p]: v })); return R; };
    return R;
  }
}
const files = {};
class Book {
  constructor(id, name, sheets) { Object.assign(this, { id, name, sheets }); files[id] = this; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  insertSheet(n, at = this.sheets.length) { assert(!this.getSheetByName(n)); const s = new Sheet(n); this.sheets.splice(at, 0, s); return s; }
  getSheets() { return this.sheets; } deleteSheet(s) { assert(this.sheets.length > 1); this.sheets = this.sheets.filter(x => x !== s); }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id + '/edit'; } getName() { return this.name; } getId() { return this.id; }
  copy(n) { return new Book('copy' + Object.keys(files).length, n, this.sheets.map(s => s.clone())); }
}
const book = new Book('practice-workbook-2026', 'Annual Budget Emotion Tracker 2026', wb.map(([n, cells]) => {
  const s = new Sheet(n);
  for (const k in cells) { const [, a, b] = /([A-Z]+)(\d+)/.exec(k); const [v, f] = cells[k]; const num = v !== null && String(v).trim() !== '' && !isNaN(v) && !(N(a) === 1); s.c.set(b + ',' + N(a), { v: v === null ? '' : num ? +v : v, ...(f ? { f } : {}) }); }
  return s;
}));
// One script inside each sheet, as in Google. /exec is the 2026 workbook, and /exec/anything is a new script inside its own blank sheet.
const API_SECRET = (/^API_SECRET=(.+)$/m.exec(fs.readFileSync(__dirname + '/../.dev.vars', 'utf8')) || [])[1].trim();
const script = (inside, props) => {
const cache = {};
const ctx = vm.createContext({
  console: { log() {}, error: (...a) => { ctx.lastError = a.join(' '); } }, Date, JSON,
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; }, getProperties: () => ({ ...props }) }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Utilities: { Charset: { UTF_8: 1 }, getUuid: () => crypto.randomUUID(), formatDate: (_, z, f) => f === 'yyyy' ? String(fakeNow[0]) : f === 'yyyy-MM-dd-HH' ? `${fakeNow[0]}-${String(fakeNow[1]).padStart(2, '0')}-02-09` : fakeNow.join('-'), computeHmacSha256Signature: (v, k) => [...crypto.createHmac('sha256', k).update(v, 'utf8').digest()].map(b => b > 127 ? b - 256 : b) },
  ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) },
  MailApp: { sendEmail: m => { if (mailFails) throw new Error('quota'); mails.push(m); } }, Session: { getEffectiveUser: () => ({ getEmail: () => 'me@example.com' }) },
  ScriptApp: { deleteTrigger: t => { triggers = triggers.filter(h => h !== t.getHandlerFunction()); }, getProjectTriggers: () => triggers.map(h => ({ getHandlerFunction: () => h })), newTrigger: h => { const b = { timeBased: () => b, everyHours: () => b, create: () => triggers.push(h) }; return b; } },
  SpreadsheetApp: { Dimension: { ROWS: 1 }, BorderStyle: { SOLID: 1 },
    newConditionalFormatRule: () => { const x = {}, b = { whenFormulaSatisfied: f => { x.formula = f; return b; }, setBackground: v => { x.back = v; return b; }, setFontColor: v => { x.ink = v; return b; }, setRanges: r => { x.box = r[0].box; return b; }, build: () => ({ ...x, getBooleanCondition: () => ({ getCriteriaValues: () => [x.formula] }) }) }; return b; }, flush() {}, getActiveSpreadsheet: () => inside, },
});
vm.runInContext(fs.readFileSync(__dirname + '/../../apps-script/Code.gs', 'utf8'), ctx);
if (inside) ctx.setup(); // /exec/alone is a script made outside any sheet
return ctx;
};
const scripts = { '/exec': script(book, { API_SECRET, YEAR: '2026' }) };
const at = url => scripts[url] ??= script(url === '/exec/alone' ? null : new Book('practice-blank-' + url.slice(6), 'Untitled spreadsheet', [new Sheet('Sheet1')]), { API_SECRET });

const http = require('http');
http.createServer((req, res) => {
  let b = ''; req.on('data', d => b += d); req.on('end', () => {
    if (req.url === '/mails') return res.end(JSON.stringify(mails));
    // /hourly/2027-1 runs every script's hourly work as if it were that month.
    const hour = /^\/hourly\/(\d+)-(\d+)$/.exec(req.url);
    if (hour) { const real = fakeNow; fakeNow = [+hour[1], +hour[2]]; Object.values(scripts).forEach(s => s.hourly()); fakeNow = real; return res.end('ok'); }
    if (req.url === '/peek') { const s = book.getSheetByName('December'), l = book.getSheetByName('Lists'); return res.end(JSON.stringify({ last: s.getRange(s.getLastRow(), 1, 1, 7).getValues()[0], lists: l.getRange(2, 1, l.getLastRow(), 10).getValues() })); }
    if (req.url === '/type') { const s = book.getSheetByName('December'); const r = 4 + s.getRange(4, 1, 900, 1).getValues().findIndex(v => v[0] === ''); s.set(r, 1, 'typed in sheet'); s.set(r, 2, 20); s.set(r, 3, 77); s.set(r, 4, 'UPI'); s.set(r, 5, 'Neutral'); s.set(r, 6, 'Self'); return res.end('ok'); }
    setTimeout(() => { const ctx = at(req.url); const out = ctx.doPost({ postData: { contents: b } }); console.log(JSON.parse(JSON.parse(b || '{"payload":"{}"}').payload).action, out.slice(0, 60), ctx.lastError || ''); ctx.lastError = ''; res.setHeader('content-type', 'application/json'); res.end(out); }, Number(process.env.DELAY || 700));
  });
}).listen(8787, '127.0.0.1', () => console.log('sheet ready: ' + (file ? require('path').basename(file) : 'wb.json')));
