// Fake Google Apps Script runtime: runs the real Rules.js + Code.js against in-memory sheets.
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
function mkSheet(name) {
  const rows = [];
  const sh = {
    name, rows,
    getName: () => name,
    getLastRow: () => rows.length,
    getRange(r, c, nr = 1, nc = 1) {
      if (typeof r === 'string') return { setNumberFormat() { return this; } };
      const get = (fmt) => { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) { const v = (rows[r - 1 + i] || [])[c - 1 + j]; row.push(v == null ? '' : fmt && v instanceof Date ? v.toISOString() : fmt ? String(v) : v); } o.push(row); } return o; };
      const rg = {
        getValues: () => get(false), getDisplayValues: () => get(true),
        setValues(vs) { if (vs.length !== nr || vs.some(row => row.length !== nc)) throw new Error('The number of columns in the data does not match the number of columns in the range. data ' + vs.length + 'x' + (vs[0] || []).length + ' range ' + nr + 'x' + nc); vs.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((v, j) => rows[r - 1 + i][c - 1 + j] = v); }); return rg; },
        setValue(v) { rows[r - 1] = rows[r - 1] || []; rows[r - 1][c - 1] = v; return rg; },
        setNumberFormat() { return rg; }, setFontWeight() { return rg; }
      };
      return rg;
    },
    setFrozenRows() {}
  };
  return sh;
}
function mkSS(names) { const s = {}; names.forEach(n => s[n] = mkSheet(n)); return {
  sheets: s, getId: () => 'ss', getSheetByName: n => s[n] || null, insertSheet: n => (s[n] = mkSheet(n)), getSheets: () => Object.values(s),
  setSpreadsheetTimeZone() {}, deleteSheet(sh) { delete s[sh.name]; } }; }

function load(opts = {}) {
  const booking = mkSS([]), checkin = mkSS(['ผู้ใช้']);
  const props = {}, tokens = opts.tokens || {};   // token -> sub
  let now = opts.now || new Date('2026-12-01T01:00:00Z');   // 08:00 BKK
  const pad = n => ('0' + n).slice(-2);
  const bkk = d => new Date(d.getTime() + 7 * 3600e3);
  const ctx = {
    console, Math, JSON, Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(now.getTime()); } },
    module: undefined,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => booking, openById: id => id === 'ss' ? booking : checkin, flush() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: {
      getUuid: () => Math.random().toString(16).slice(2) + 'abcdefgh',
      formatDate(d, tz, f) { const b = bkk(d); return f.replace('yyyy', b.getUTCFullYear()).replace('MM', pad(b.getUTCMonth() + 1)).replace('dd', pad(b.getUTCDate()))
        .replace('HH', pad(b.getUTCHours())).replace(/\bH\b/, b.getUTCHours()).replace('mm', pad(b.getUTCMinutes())).replace(/\bm\b/, b.getUTCMinutes()); }
    },
    UrlFetchApp: { fetch(url, o) { const sub = tokens[o.payload.id_token]; return { getResponseCode: () => sub ? 200 : 400, getContentText: () => JSON.stringify({ sub, aud: '2012829279' }) }; } },
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } }
  };
  vm.createContext(ctx);
  const dir = path.join(__dirname, '..', 'apps-script');
  vm.runInContext(fs.readFileSync(path.join(dir, 'Rules.js'), 'utf8') + '\n' + fs.readFileSync(path.join(dir, 'Code.js'), 'utf8'), ctx);
  ctx.setup();
  return {
    ctx, booking, checkin, props,
    setNow(d) { now = d; },
    addUser(sub, first, last, emp, group) { checkin.sheets['ผู้ใช้'].rows.push(...(checkin.sheets['ผู้ใช้'].rows.length ? [] : [['รหัสไลน์']]), [sub, first, last, emp, group]); },
    post(body) { return JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).s); }
  };
}
module.exports = { load };
