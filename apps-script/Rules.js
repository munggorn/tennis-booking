/**
 * กติกาจองสนาม (ฟังก์ชันล้วน ไม่แตะชีต) — ใช้ทั้งใน Apps Script และ node test
 * เวลาเป็น "นาทีนับจากเที่ยงคืน" (07:00 = 420), วันที่เป็นข้อความ 'yyyy-MM-dd' ตามเวลาไทย
 */
var RULES = {
  COURTS: ['3', '4'],
  OPEN: 7 * 60,            // 07:00
  CLOSE: 22 * 60,          // 22:00
  STEP: 30,                // สลอตละ 30 นาที
  LENGTHS: [30, 60, 90],   // ความยาวที่เลือกได้
  PEAK: 16 * 60 + 30,      // หลัง 16:30 = ช่วงคนเยอะ
  AHEAD_DAYS: 3,           // วันนี้ + อีก 3 วัน
  DAY_OPENS: 7 * 60,       // วันใหม่ (วันที่ +3) เปิดจองตอน 07:00
  BOOKER_GROUP: 'พนักงาน', // จองได้เฉพาะพนักงาน
  ARRIVE_BEFORE: 30,       // ถึงสนามนับได้ตั้งแต่ 30 นาทีก่อนเริ่ม
  ARRIVE_AFTER: 15         // ถึงเวลาเริ่ม + 15 นาทียังไม่มา = ไม่มา (pilot: แค่ติดป้าย ไม่ปล่อยสนาม)
};

function hhmm_(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); }
function addDays_(ymd, n) {
  var p = ymd.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}
/** วันที่จองได้ตอนนี้: วันนี้..วันนี้+3 (วัน +3 เปิดตอน 07:00) */
function bookableDays_(today, nowMin) {
  var last = nowMin >= RULES.DAY_OPENS ? RULES.AHEAD_DAYS : RULES.AHEAD_DAYS - 1, out = [];
  for (var i = 0; i <= last; i++) out.push(addDays_(today, i));
  return out;
}
function overlaps_(a0, a1, b0, b1) { return a0 < b1 && b0 < a1; }
function isPeak_(start, end) { return end > RULES.PEAK; }   // จบหลัง 16:30 = นับเป็นการจองช่วงคนเยอะ

/**
 * ตรวจคำขอจอง
 * req   = {date, court, start, len}
 * ctx   = {today, nowMin, user:{sub, group}|null, bookings:[{date,court,start,end,sub,status}], blocks:[{date,court,start,end}]}
 * คืน {ok:true, end} หรือ {ok:false, error}
 */
function checkBooking_(req, ctx) {
  if (!ctx.user) return { ok: false, error: 'not_registered' };
  if (ctx.user.group !== RULES.BOOKER_GROUP) return { ok: false, error: 'not_employee' };
  var court = String(req.court), start = +req.start, len = +req.len, date = String(req.date);
  if (RULES.COURTS.indexOf(court) < 0) return { ok: false, error: 'bad_court' };
  if (RULES.LENGTHS.indexOf(len) < 0) return { ok: false, error: 'bad_length' };
  if (!(start >= RULES.OPEN) || start % RULES.STEP !== 0) return { ok: false, error: 'bad_time' };
  var end = start + len;
  if (end > RULES.CLOSE) return { ok: false, error: 'after_close' };
  if (bookableDays_(ctx.today, ctx.nowMin).indexOf(date) < 0) return { ok: false, error: 'bad_day' };
  if (date === ctx.today && start < ctx.nowMin) return { ok: false, error: 'past' };   // เริ่มไปแล้วจองไม่ได้

  var active = ctx.bookings.filter(function (b) { return b.status === 'active' && b.date === date; });
  for (var i = 0; i < (ctx.blocks || []).length; i++) {
    var k = ctx.blocks[i];
    if (k.date === date && (k.court === court || k.court === 'all') && overlaps_(start, end, k.start, k.end)) return { ok: false, error: 'closed' };
  }
  for (var j = 0; j < active.length; j++) {
    var b = active[j];
    if (b.court === court && overlaps_(start, end, b.start, b.end)) return { ok: false, error: 'taken' };
    if (b.sub === ctx.user.sub && overlaps_(start, end, b.start, b.end)) return { ok: false, error: 'self_overlap' };
  }
  if (isPeak_(start, end)) {
    var mine = active.filter(function (b) { return b.sub === ctx.user.sub && isPeak_(b.start, b.end); });
    if (mine.length) return { ok: false, error: 'peak_used' };
  }
  return { ok: true, end: end };
}

/** ยกเลิกได้เฉพาะของตัวเอง และก่อนเวลาเริ่ม */
function checkCancel_(b, sub, today, nowMin) {
  if (!b || b.status !== 'active') return { ok: false, error: 'not_found' };
  if (b.sub !== sub) return { ok: false, error: 'not_yours' };
  if (b.date < today || (b.date === today && b.start <= nowMin)) return { ok: false, error: 'started' };
  return { ok: true };
}

/**
 * มา / ไม่มา ของการจองทั้งชุด (pilot: ติดป้ายเท่านั้น ไม่ปล่อยสนาม)
 * arrivals = [{date, min, sub, src}]  src = 'GPS' (กดถึงสนามแล้ว อยู่ในระยะ) | 'เช็กอิน' (แถวเช็กอินของระบบเช็กอิน)
 * มา = มี arrival ของคนจอง ช่วง 30 นาทีก่อนเริ่ม ถึง เริ่ม+15 (GPS ก่อน เช็กอินรอง)
 *      หรือ จองต่อเนื่อง: เริ่มตรงกับเวลาจบของการจองที่ "มา" แล้วของคนเดียวกัน
 * ไม่มา = เลย เริ่ม+15 แล้วยังไม่มี
 * ใส่ b.att = 'arrived' | 'noshow' | '' และ b.attSrc ให้ทุกการจองที่ active
 */
function markAttendance_(bookings, arrivals, today, nowMin) {
  var act = bookings.filter(function (b) { return b.status === 'active'; })
    .sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : x.start - y.start; });
  act.forEach(function (b) {
    var lo = b.start - RULES.ARRIVE_BEFORE, hi = b.start + RULES.ARRIVE_AFTER, src = '';
    arrivals.forEach(function (a) {
      if (a.sub === b.sub && a.date === b.date && a.min >= lo && a.min <= hi && src !== 'GPS') src = a.src || 'GPS';
    });
    if (!src && act.some(function (p) { return p !== b && p.sub === b.sub && p.date === b.date && p.end === b.start && p.att === 'arrived'; })) src = 'ต่อเนื่อง';
    b.attSrc = src;
    b.att = src ? 'arrived' : (b.date < today || (b.date === today && nowMin >= hi)) ? 'noshow' : '';
  });
  bookings.forEach(function (b) { if (b.status !== 'active') { b.att = ''; b.attSrc = ''; } });
  return bookings;
}
function attendance_(b, arrivals, today, nowMin) {   // การจองเดียว (ใช้ใน test)
  var c = { sub: b.sub, date: b.date, start: b.start, end: b.end, status: 'active' };
  return markAttendance_([c], arrivals, today, nowMin)[0].att;
}

/** ระยะทาง (เมตร) ระหว่างพิกัด 2 จุด */
function distanceM_(lat1, lng1, lat2, lng2) {
  var R = 6371000, r = Math.PI / 180;
  var dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

if (typeof module !== 'undefined') module.exports = { RULES: RULES, checkBooking_: checkBooking_, checkCancel_: checkCancel_,
  bookableDays_: bookableDays_, attendance_: attendance_, markAttendance_: markAttendance_, isPeak_: isPeak_, distanceM_: distanceM_, hhmm_: hhmm_, addDays_: addDays_ };
