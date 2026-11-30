/**
 * จองสนามเทนนิส คอร์ท 3, 4 ผ่าน LIFF — Google Apps Script (web app) แยกจากระบบเช็กอิน
 *
 * หน้าเว็บ (docs/index.html) ส่ง POST พร้อม idToken จาก liff.getIDToken() ทุกครั้ง (อ่านข้อมูลก็ต้องมี)
 * ตรวจ token กับ LINE แล้วใช้ "sub" ที่ LINE ตอบเป็นรหัสผู้ใช้ — ไม่เชื่อรหัสที่หน้าเว็บส่งมา
 * ชื่อ/รหัสพนักงาน/ประเภท อ่านจากแท็บ "ผู้ใช้" ของชีตเช็กอิน (อ่านอย่างเดียว ไม่เขียนเด็ดขาด)
 *
 * คำสั่ง: state (ดูตาราง 4 วัน + ของฉัน) | book {date,court,start,len} | cancel {id} | arrive {lat,lng,acc}
 * มา/ไม่มา (pilot): กดถึงสนามในระยะ หรือเช็กอิน ช่วง 30 นาทีก่อนเริ่ม ถึง เริ่ม+15 = มา; เลยเริ่ม+15 = ไม่มา (ติดป้ายเท่านั้น ไม่ปล่อยสนาม)
 * กติกาอยู่ใน Rules.js (มี node test)
 *
 * Script Properties (ไม่ตั้งก็ใช้ค่าเริ่มต้น):
 *   LINE_CHANNEL_ID   = 2012829279
 *   CHECKIN_SHEET_ID  = ชีตของระบบเช็กอิน
 *   SHEET_ID          = ชีตจอง (ตั้งเองตอน setup)
 *   COURT_LAT, COURT_LNG, COURT_RADIUS_M = จุดสนามสำหรับปุ่ม "ถึงสนามแล้ว" (ค่าเริ่มต้น = กลางคอร์ท 3-4, 150 ม.)
 */

var TZ = 'Asia/Bangkok';
var DEFAULT_CHANNEL_ID = '2012829279';
var DEFAULT_CHECKIN_SHEET_ID = '14g4HmCcnF9jjvDRPj-bkYJFanztf7VTAmHMd2hnVynQ';
var VERIFY_URL = 'https://api.line.me/oauth2/v2.1/verify';
var TAB_BOOK = 'การจอง', TAB_BLOCK = 'ปิดสนาม', TAB_ARRIVE = 'ถึงสนาม', TAB_USERS = 'ผู้ใช้';
var BOOK_HEADERS = ['รหัสการจอง', 'วันที่', 'คอร์ท', 'เริ่ม', 'ถึง', 'รหัสไลน์', 'ชื่อ-นามสกุล', 'รหัสพนักงาน', 'สถานะ', 'จองเมื่อ', 'ยกเลิกเมื่อ', 'มา/ไม่มา'];
var B = { id: 0, date: 1, court: 2, start: 3, end: 4, sub: 5, name: 6, emp: 7, status: 8, at: 9, cancelAt: 10, att: 11 };
var BLOCK_HEADERS = ['วันที่ (2026-12-31)', 'คอร์ท (3 / 4 / ทั้งหมด)', 'เริ่ม (07:00)', 'ถึง (22:00)', 'เหตุผล'];
var ARRIVE_HEADERS = ['วันที่', 'เวลา', 'รหัสไลน์', 'ชื่อ-นามสกุล', 'latitude', 'longitude', 'ความแม่นยำ (ม.)', 'ห่างสนาม (ม.)', 'อยู่ที่สนาม'];
var ST_ACTIVE = 'จอง', ST_CANCEL = 'ยกเลิก', ATT = { arrived: 'มา', noshow: 'ไม่ได้ยืนยัน' };
var TAB_CHECKIN = 'เช็กอิน';
var RECENT_ROWS = 3000;

// ───────────────────────── web app ─────────────────────────
function doGet() {
  _memo = {};
  var ready = !!PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!ready) { try { setup(); ready = true; } catch (err) { console.error(err && err.stack || err); } }
  var users = false;
  try { users = !!checkinSheet_().getSheetByName(TAB_USERS); } catch (err) { console.error(err); }
  var ci = null;
  try { var c = checkinRows_(); ci = { rows: c.total, parsed: c.rows.length }; } catch (err) { console.error(err); }
  return json_({ ok: true, service: 'tennis-booking', ready: ready, usersReadable: users, courtSet: !!court_().lat, checkin: ci });
}

function doPost(e) {
  var out, t0 = Date.now();
  _memo = {};
  try { out = handle_(e); }
  catch (err) { console.error(err && err.stack || err); out = { ok: false, error: 'server_error' }; }
  if (out && typeof out === 'object') out.ms = Date.now() - t0;   // เวลาที่สคริปต์ใช้ (ไว้วัดความเร็ว)
  return json_(out);
}

function handle_(e) {
  var body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || ''); } catch (x) { body = null; }
  if (!body || typeof body !== 'object') return { ok: false, error: 'bad_request' };
  var action = String(body.action || '');
  if (['state', 'book', 'cancel', 'arrive', 'perf'].indexOf(action) < 0) return { ok: false, error: 'bad_request' };
  var v = identify_(body.idToken, action === 'book');   // จอง: อ่านแท็บผู้ใช้สดเสมอ (กติกา "เฉพาะพนักงาน" ต้องตรง ณ ตอนจอง)
  if (!v.ok) return v;
  var sub = v.sub, user = v.user;
  if (action === 'perf') return perf_(body.p, new Date());

  if (action === 'state') return state_(sub, user, new Date());
  if (action === 'arrive') { var a = arrive_(sub, user, body, new Date()); if (!a.ok) return a; SpreadsheetApp.flush(); var sa = state_(sub, user, new Date()); sa.arrive = a.arrive; return sa; }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    var now = new Date(), r;
    if (action === 'book') r = book_(sub, user, body, now);
    else r = cancel_(sub, body, now);
    SpreadsheetApp.flush();
    if (!r.ok) { var s = state_(sub, user, now); s.ok = false; s.error = r.error; return s; }
    var st = state_(sub, user, now); st.done = r.done; return st;
  } finally { lock.releaseLock(); }
}

function nowParts_(now) { return { today: fmt_(now, 'yyyy-MM-dd'), nowMin: +fmt_(now, 'H') * 60 + +fmt_(now, 'm') }; }

function state_(sub, user, now) {
  var np = nowParts_(now), days = bookableDays_(np.today, np.nowMin);
  var all = readBookings_(addDays_(np.today, -1)), blocks = readBlocks_(np.today);
  var arrivals = readArrivals_(addDays_(np.today, -1));
  markAttendance_(all, arrivals, np.today, np.nowMin);
  try { recordAttendance_(all); } catch (x) { console.error('attendance write: ' + (x && x.stack || x)); }   // จดไม่ได้ก็ยังต้องเปิดตารางได้
  var shown = all.filter(function (b) { return b.status === 'active' && days.indexOf(b.date) >= 0; });
  return {
    ok: true,
    now: { date: np.today, min: np.nowMin },
    me: user ? { registered: true, name: user.name, group: user.group, canBook: user.group === RULES.BOOKER_GROUP }
             : { registered: false, canBook: false },
    days: days.map(function (d) { return { date: d, label: dayLabel_(d) }; }),
    bookings: shown.map(function (b) {
      return { id: b.sub === sub ? b.id : '', date: b.date, court: b.court, start: b.start, end: b.end, name: user ? b.name : 'มีคนจอง', mine: b.sub === sub, att: b.att };   // คนนอกไม่เห็นชื่อ
    }),
    blocks: blocks.filter(function (k) { return days.indexOf(k.date) >= 0; }),
    court: { set: !!court_().lat },
    rules: { arriveBefore: RULES.ARRIVE_BEFORE, arriveAfter: RULES.ARRIVE_AFTER, open: RULES.OPEN, close: RULES.CLOSE, step: RULES.STEP, lengths: RULES.LENGTHS, peak: RULES.PEAK }
  };
}

function book_(sub, user, p, now) {
  var np = nowParts_(now);
  var ctx = { today: np.today, nowMin: np.nowMin, user: user ? { sub: sub, group: user.group } : null,
              bookings: readBookings_(np.today), blocks: readBlocks_(np.today) };
  var req = { date: String(p.date || ''), court: String(p.court || ''), start: +p.start, len: +p.len };
  var c = checkBooking_(req, ctx);
  if (!c.ok) return c;
  var id = Utilities.getUuid().slice(0, 8);
  var sh = sheet_(TAB_BOOK), r = sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, 9).setNumberFormat('@');
  sh.getRange(r, 1, 1, BOOK_HEADERS.length).setValues([[id, req.date, req.court, hhmm_(req.start), hhmm_(c.end), sub,
    text_(user.name), String(user.emp), ST_ACTIVE, now, '', '']]);
  return { ok: true, done: { kind: 'booked', id: id, date: req.date, dateLabel: dayLabel_(req.date), court: req.court, start: req.start, end: c.end } };
}

function cancel_(sub, p, now) {
  var np = nowParts_(now), id = String(p.id || '');
  var sh = sheet_(TAB_BOOK), rc = recent_(sh, BOOK_HEADERS.length);
  for (var i = rc.v.length - 1; i >= 0; i--) {
    if (String(rc.v[i][B.id]) !== id) continue;
    var b = rowToBooking_(rc.v[i]);
    var c = checkCancel_(b, sub, np.today, np.nowMin);
    if (!c.ok) return c;
    sh.getRange(rc.start + i, B.status + 1).setValue(ST_CANCEL);
    sh.getRange(rc.start + i, B.cancelAt + 1).setValue(now);
    return { ok: true, done: { kind: 'cancelled', date: b.date, dateLabel: dayLabel_(b.date), court: b.court, start: b.start, end: b.end } };
  }
  return { ok: false, error: 'not_found' };
}

// ปุ่ม "ถึงสนามแล้ว": บันทึกพิกัด + ระยะห่าง เท่านั้น (ไม่ใช้ตัดสิทธิ์อะไร — GPS ปลอมได้ และคลาดเคลื่อนหลายสิบเมตร)
function arrive_(sub, user, p, now) {
  var lat = +p.lat, lng = +p.lng, acc = Math.round(+p.acc || 0);
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { ok: false, error: 'bad_location' };
  var c = court_(), dist = '', inside = '';
  if (c.lat) { dist = distanceM_(lat, lng, c.lat, c.lng); inside = dist <= c.radius + Math.min(acc, 100) ? 'ใช่' : 'ไม่ใช่'; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    var sh = sheet_(TAB_ARRIVE), r = sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, 4).setNumberFormat('@');
    sh.getRange(r, 1, 1, ARRIVE_HEADERS.length).setValues([[fmt_(now, 'yyyy-MM-dd'), fmt_(now, 'HH:mm'), sub,
      text_(user ? user.name : ''), lat, lng, acc, dist, inside]]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return { ok: true, arrive: { distance: dist === '' ? null : dist, inside: inside === 'ใช่', courtSet: !!c.lat, accuracy: acc } };
}

// ───────────────────────── อ่านชีต ─────────────────────────
function recent_(sh, cols) {
  var n = sh.getLastRow(); if (n < 2) return { start: 2, v: [] };
  var start = Math.max(2, n - RECENT_ROWS + 1);
  return { start: start, v: sh.getRange(start, 1, n - start + 1, cols).getDisplayValues() };
}
function toMin_(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s).trim()); return m ? +m[1] * 60 + +m[2] : NaN; }
function rowToBooking_(r) {
  return { id: String(r[B.id]), date: String(r[B.date]), court: String(r[B.court]), start: toMin_(r[B.start]), end: toMin_(r[B.end]),
           sub: String(r[B.sub]), name: untext_(r[B.name]), status: String(r[B.status]) === ST_ACTIVE ? 'active' : 'cancelled' };
}
function readBookings_(today) {
  var rc = recent_(sheet_(TAB_BOOK), BOOK_HEADERS.length);
  return rc.v.map(function (r, i) { var b = rowToBooking_(r); b.row = rc.start + i; b.attSaved = String(r[B.att] || ''); return b; })
    .filter(function (b) { return b.date >= today && isFinite(b.start) && isFinite(b.end); });
}
function readBlocks_(today) {
  return recent_(sheet_(TAB_BLOCK), BLOCK_HEADERS.length).v.map(function (r) {
    var c = String(r[1]).trim();
    return { date: String(r[0]).trim(), court: c === 'ทั้งหมด' || c === '' ? 'all' : c,
             start: isFinite(toMin_(r[2])) ? toMin_(r[2]) : RULES.OPEN, end: isFinite(toMin_(r[3])) ? toMin_(r[3]) : RULES.CLOSE,
             reason: String(r[4] || '').trim() || 'ปิดสนาม' };
  }).filter(function (k) { return /^\d{4}-\d{2}-\d{2}$/.test(k.date) && k.date >= today; });
}
// การมาถึง: กด "ถึงสนามแล้ว" ที่อยู่ในระยะ + แถวเช็กอินของระบบเช็กอิน (อ่านอย่างเดียว, วันที่ dd/mm/yyyy เวลา HH:mm)
function readArrivals_(fromDate) {
  var out = [];
  recent_(sheet_(TAB_ARRIVE), ARRIVE_HEADERS.length).v.forEach(function (r) {
    if (String(r[8]) === 'ใช่' && String(r[0]) >= fromDate) out.push({ date: String(r[0]), min: toMin_(r[1]), sub: String(r[2]), src: 'GPS' });
  });
  try { checkinRows_().rows.forEach(function (a) { if (a.date >= fromDate) out.push(a); }); }
  catch (x) { console.error('checkin read: ' + x); }
  return out;
}
// แถวเช็กอิน (อ่านอย่างเดียว): วันที่รับได้ทั้ง dd/mm/yyyy และ yyyy-mm-dd; เวลา HH:mm
function checkinRows_() {
  var sh = checkinSheet_().getSheetByName(TAB_CHECKIN), rows = [], total = 0;
  if (sh) recent_(sh, 3).v.forEach(function (r) {
    if (!String(r[0]).trim()) return;
    total++;
    var t = String(r[0]).trim(), m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t), d = '';
    if (m) d = m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    else if (/^\d{4}-\d{2}-\d{2}$/.test(t)) d = t;
    var min = toMin_(r[1]);
    if (d && isFinite(min) && r[2]) rows.push({ date: d, min: min, sub: String(r[2]), src: 'เช็กอิน' });
  });
  return { rows: rows, total: total };
}
// บันทึก มา/ไม่มา ลงชีตเมื่อตัดสินได้แล้ว (ครั้งเดียว ถ้าแย่งล็อกไม่ได้ก็ข้าม รอบหน้าค่อยเขียน)
function recordAttendance_(all) {
  var todo = all.filter(function (b) { return b.att && !b.attSaved; });
  if (!todo.length) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) return;
  try {
    var sh = sheet_(TAB_BOOK);
    if (!sh.getRange(1, B.att + 1).getValues()[0][0]) sh.getRange(1, B.att + 1).setValue(BOOK_HEADERS[B.att]).setFontWeight('bold');
    todo.forEach(function (b) { sh.getRange(b.row, B.att + 1).setValue(b.att === 'arrived' ? ATT.arrived + ' (' + b.attSrc + ')' : ATT.noshow); });
  } finally { lock.releaseLock(); }
}

// ผู้ใช้จากระบบเช็กอิน (อ่านอย่างเดียว) — คอลัมน์: รหัสไลน์ | ชื่อ | นามสกุล | รหัสพนักงาน | ประเภท
function findUser_(sub) {
  var sh = checkinSheet_().getSheetByName(TAB_USERS), n = sh.getLastRow();
  if (n < 2) return null;
  var v = sh.getRange(2, 1, n - 1, 5).getDisplayValues();
  for (var i = 0; i < v.length; i++) {
    if (v[i][0] === sub) return { name: (untext_(v[i][1]) + ' ' + untext_(v[i][2])).trim(), emp: v[i][3], group: v[i][4] };
  }
  return null;
}

// ───────────────────────── วัดความเร็วจากเครื่องจริง ─────────────────────────
// หน้าเว็บส่งเวลาแต่ละช่วงของการเปิดหน้า (มิลลิวินาที) มาหลังตารางขึ้นแล้ว → แท็บ "ความเร็ว" (ไม่เก็บว่าใคร)
var TAB_PERF = 'ความเร็ว';
var PERF_HEADERS = ['เมื่อ', 'build', 'เปิดในแอปไลน์', 'ระบบ', 'เน็ต', 'ตารางครั้งก่อนขึ้น (ms)', 'SDK โหลดเสร็จ (ms)', 'liff.init เสร็จ (ms)', 'ตารางสดขึ้น (ms)', 'เวลาสคริปต์ (ms)', 'อายุ token (วินาที)', 'ชื่อคีย์ใน URL ตอนเปิด'];
var PERF_MAX_PER_DAY = 500;
function perf_(p, now) {
  if (!p || typeof p !== 'object') return { ok: false, error: 'bad_request' };
  var c = cache_(), key = 'pf:' + fmt_(now, 'yyyy-MM-dd'), n = 0;
  try { n = +(c && c.get(key)) || 0; } catch (x) { n = 0; }
  if (n >= PERF_MAX_PER_DAY) return { ok: true, saved: false };
  try { if (c) c.put(key, String(n + 1), 21600); } catch (x) {}
  var numOrBlank = function (v) {   // รับเฉพาะตัวเลข 0 ถึง 1 ชม. (ms) นอกนั้นเว้นว่าง
    if (!(typeof v === 'number' || (typeof v === 'string' && /^\d{1,9}(\.\d+)?$/.test(v)))) return '';
    v = +v; return v === v && v >= 0 && v < 3600000 ? Math.round(v) : '';
  };
  var str = function (v, max) { return String(v == null ? '' : v).replace(/[^A-Za-z0-9_,.| -]/g, '').replace(/^[-+ ]+/, '').slice(0, max); };
  var ss = ss_(), sh = ss.getSheetByName(TAB_PERF);
  if (!sh) {
    sh = ss.insertSheet(TAB_PERF, ss.getSheets().length);   // ต่อท้าย ไม่ขยับแท็บเดิม
    sh.getRange(1, 1, 1, PERF_HEADERS.length).setValues([PERF_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  sh.appendRow([fmt_(now, 'yyyy-MM-dd HH:mm'), str(p.build, 6), p.inLine === true ? 'ใช่' : p.inLine === false ? 'ไม่ใช่' : '', str(p.os, 12), str(p.net, 12),
    numOrBlank(p.kept), numOrBlank(p.sdk), numOrBlank(p.init), numOrBlank(p.state), numOrBlank(p.ms), numOrBlank(p.tokAge), str(p.keys, 160)]);
  return { ok: true, saved: true };
}

// ───────────────────────── LINE ─────────────────────────
// ตรวจ token + หาผู้ใช้ โดยจำผลไว้ใน CacheService (ลดเวลารอเปิดหน้า)
//   token ที่ LINE ยืนยันแล้ว: จำถึงเวลาหมดอายุของ token เอง (กุญแจ = SHA-256 ของ token; token ที่ไม่ผ่านไม่จำ)
//   ผู้ใช้: จำ 6 ชม. เฉพาะคนที่จองได้ (พนักงาน) — คนที่ยังไม่ลงทะเบียน/ยังจองไม่ได้ อ่านสดทุกครั้ง แก้ข้อมูลแล้วเห็นทันที
//   คำสั่ง "จอง" อ่านแท็บผู้ใช้สดเสมอ (freshUser) กติกา "เฉพาะพนักงาน" จึงตรง ณ ตอนจอง
var USER_TTL_S = 21600;
function cache_() { try { return CacheService.getScriptCache(); } catch (x) { return null; } }
function tokenKey_(token) { return 'tk1:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)); }
function cacheGet_(c, key) { try { var raw = c && key ? c.get(key) : null; return raw ? JSON.parse(raw) : null; } catch (x) { return null; } }
function cachePut_(c, key, obj, ttl) { if (!c || !key || !(ttl >= 10)) return; try { c.put(key, JSON.stringify(obj), Math.min(Math.floor(ttl), 21600)); } catch (x) { console.error('cache put: ' + x); } }
function identify_(token, freshUser) {
  if (!token || typeof token !== 'string' || token.length > 4096) return { ok: false, error: 'no_token' };
  var c = cache_(), tkey = '', nowS = Math.floor(new Date().getTime() / 1000);
  try { tkey = tokenKey_(token); } catch (x) { tkey = ''; }
  var tk = cacheGet_(c, tkey);
  if (!tk || typeof tk.sub !== 'string' || !tk.sub || !(tk.exp > nowS)) {
    var v = verifyIdToken_(token);
    if (!v.ok) return v;
    tk = { sub: v.sub, exp: v.exp };
    cachePut_(c, tkey, tk, tk.exp - nowS);
  }
  var ukey = 'us1:' + tk.sub, user = freshUser ? null : cacheGet_(c, ukey);
  if (!user || user.group !== RULES.BOOKER_GROUP) {
    user = findUser_(tk.sub);
    if (user && user.group === RULES.BOOKER_GROUP) cachePut_(c, ukey, user, USER_TTL_S);
    else if (c) { try { c.remove(ukey); } catch (x) {} }
  }
  return { ok: true, sub: tk.sub, user: user };
}
function verifyIdToken_(token) {
  if (!token || typeof token !== 'string' || token.length > 4096) return { ok: false, error: 'no_token' };
  var res;
  try {
    res = UrlFetchApp.fetch(VERIFY_URL, { method: 'post', muteHttpExceptions: true, payload: { id_token: token, client_id: prop_('LINE_CHANNEL_ID', DEFAULT_CHANNEL_ID) } });
  } catch (x) { console.error('verify fetch: ' + x); return { ok: false, error: 'verify_unavailable' }; }
  var code = res.getResponseCode();
  if (code >= 500) return { ok: false, error: 'verify_unavailable' };
  if (code !== 200) return { ok: false, error: 'bad_token' };
  var j; try { j = JSON.parse(res.getContentText()); } catch (x) { return { ok: false, error: 'bad_token' }; }
  if (!j || typeof j.sub !== 'string' || !j.sub) return { ok: false, error: 'bad_token' };
  return { ok: true, sub: j.sub, exp: +j.exp || 0 };
}

// ───────────────────────── ทั่วไป ─────────────────────────
var _memo = {};   // ของที่เปิดแล้วในคำขอนี้ (ล้างทุกคำขอใน doPost/doGet) — ไม่เปิดชีตเดิมซ้ำ
function prop_(k, d) {
  var p = _memo.props || (_memo.props = {});
  if (!(k in p)) p[k] = PropertiesService.getScriptProperties().getProperty(k);
  return p[k] ? String(p[k]).trim() : d;
}
function court_() {
  var lat = parseFloat(prop_('COURT_LAT', '13.18569')), lng = parseFloat(prop_('COURT_LNG', '100.94170'));   // กลางคอร์ท 3-4 (Google Maps ดาวเทียม)
  return isFinite(lat) && isFinite(lng) ? { lat: lat, lng: lng, radius: +prop_('COURT_RADIUS_M', '150') } : { lat: 0 };
}
function checkinSheet_() { return _memo.ck || (_memo.ck = SpreadsheetApp.openById(prop_('CHECKIN_SHEET_ID', DEFAULT_CHECKIN_SHEET_ID))); }
function ss_() {
  if (_memo.ss) return _memo.ss;
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('SHEET_ID');
  if (id) return (_memo.ss = SpreadsheetApp.openById(id));
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('ไม่พบชีต: รัน setup() ในชีตก่อน');
  props.setProperty('SHEET_ID', ss.getId());
  return (_memo.ss = ss);
}
function sheet_(name) {
  var m = _memo.sh || (_memo.sh = {});
  if (m[name]) return m[name];
  var sh = ss_().getSheetByName(name); if (!sh) throw new Error('ไม่พบแท็บ ' + name);
  return (m[name] = sh);
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fmt_(d, f) { return Utilities.formatDate(d, TZ, f); }
function text_(s) { s = String(s == null ? '' : s); return /^[=+\-@']/.test(s) ? "'" + s : s; }
function untext_(v) { return String(v == null ? '' : v).replace(/^'(?=[=+\-@'])/, ''); }
function dayLabel_(ymd) {
  var p = ymd.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  var wd = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'][d.getUTCDay()];
  var m = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][+p[1] - 1];
  return wd + ' ' + (+p[2]) + ' ' + m;
}

// ───────────────────────── ตั้งค่าครั้งเดียว ─────────────────────────
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  ss.setSpreadsheetTimeZone(TZ);
  [[TAB_BOOK, BOOK_HEADERS, 'A2:I'], [TAB_BLOCK, BLOCK_HEADERS, 'A2:E'], [TAB_ARRIVE, ARRIVE_HEADERS, 'A2:D']].forEach(function (t, i) {
    var sh = ss.getSheetByName(t[0]) || ss.insertSheet(t[0], i);
    sh.getRange(1, 1, 1, t[1].length).setValues([t[1]]).setFontWeight('bold');
    sh.getRange(t[2]).setNumberFormat('@');
    sh.setFrozenRows(1);
  });
  ss.getSheets().forEach(function (sh) {
    if ([TAB_BOOK, TAB_BLOCK, TAB_ARRIVE].indexOf(sh.getName()) < 0 && sh.getLastRow() === 0 && ss.getSheets().length > 3) ss.deleteSheet(sh);
  });
  return 'ok';
}
