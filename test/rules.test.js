const R = require('../apps-script/Rules.js');
const assert = require('assert');
const T = '2026-12-01', emp = { sub: 'U1', group: 'พนักงาน' };
const ctx = (o = {}) => Object.assign({ today: T, nowMin: 8 * 60, user: emp, bookings: [], blocks: [] }, o);
const bk = (o) => Object.assign({ date: T, court: '3', status: 'active', sub: 'U2' }, o);
const req = (start, len, o = {}) => Object.assign({ date: T, court: '3', start, len }, o);
const err = (r) => r.ok ? 'ok' : r.error;
const H = (h, m = 0) => h * 60 + m;
let n = 0; const t = (name, got, want) => { n++; assert.strictEqual(got, want, name + ': got ' + got + ' want ' + want); };

t('จองปกติ', err(R.checkBooking_(req(H(17), 90), ctx())), 'ok');
t('ไม่ใช่พนักงาน', err(R.checkBooking_(req(H(10), 60), ctx({ user: { sub: 'U1', group: 'ผู้เกษียณ' } }))), 'not_employee');
t('ยังไม่ลงทะเบียน', err(R.checkBooking_(req(H(10), 60), ctx({ user: null }))), 'not_registered');
t('เกิน 22:00', err(R.checkBooking_(req(H(21), 90), ctx())), 'after_close');
t('21:30 30 นาที ได้', err(R.checkBooking_(req(H(21, 30), 30), ctx())), 'ok');
t('ก่อน 07:00', err(R.checkBooking_(req(H(6, 30), 30), ctx())), 'bad_time');
t('ไม่ลงสลอต', err(R.checkBooking_(req(H(17, 15), 30), ctx())), 'bad_time');
t('ยาว 2 ชม.', err(R.checkBooking_(req(H(10), 120), ctx())), 'bad_length');
t('คอร์ท 5', err(R.checkBooking_(req(H(10), 60, { court: '5' }), ctx())), 'bad_court');
t('ชนคนอื่น', err(R.checkBooking_(req(H(17), 60), ctx({ bookings: [bk({ start: H(17, 30), end: H(18, 30) })] }))), 'taken');
t('ต่อท้ายพอดี ไม่ชน', err(R.checkBooking_(req(H(17), 60), ctx({ bookings: [bk({ start: H(18), end: H(19) })] }))), 'ok');
t('ชนแต่ยกเลิกแล้ว', err(R.checkBooking_(req(H(17), 60), ctx({ bookings: [bk({ start: H(17), end: H(18), status: 'cancelled' })] }))), 'ok');
t('คนละคอร์ท ไม่ชน', err(R.checkBooking_(req(H(17), 60), ctx({ bookings: [bk({ court: '4', start: H(17), end: H(18) })] }))), 'ok');
// ช่วงคนเยอะ
const mineEve = bk({ sub: 'U1', court: '4', start: H(18), end: H(19) });
t('หลัง 16:30 ครั้งที่ 2 (คอร์ทอื่น)', err(R.checkBooking_(req(H(20), 30), ctx({ bookings: [mineEve] }))), 'peak_used');
t('หลัง 16:30 ครั้งที่ 2 (คอร์ทเดิม)', err(R.checkBooking_(req(H(20), 30, { court: '4' }), ctx({ bookings: [mineEve] }))), 'peak_used');
t('16:00–17:30 นับเป็นช่วงคนเยอะ', err(R.checkBooking_(req(H(20), 30), ctx({ bookings: [bk({ sub: 'U1', start: H(16), end: H(17, 30) })] }))), 'peak_used');
t('15:00–16:30 ไม่นับ', err(R.checkBooking_(req(H(20), 30), ctx({ bookings: [bk({ sub: 'U1', start: H(15), end: H(16, 30) })] }))), 'ok');
t('ก่อน 16:30 จองหลายครั้งได้', err(R.checkBooking_(req(H(12), 90), ctx({ bookings: [bk({ sub: 'U1', start: H(8), end: H(9, 30) }), bk({ sub: 'U1', court: '4', start: H(10), end: H(11, 30) })] }))), 'ok');
t('ตัวเองเวลาซ้อน 2 คอร์ท', err(R.checkBooking_(req(H(10), 60), ctx({ bookings: [bk({ sub: 'U1', court: '4', start: H(10), end: H(11) })] }))), 'self_overlap');
t('ยกเลิกช่วงเย็นแล้วได้สิทธิ์คืน', err(R.checkBooking_(req(H(20), 30), ctx({ bookings: [Object.assign({}, mineEve, { status: 'cancelled' })] }))), 'ok');
t('หลัง 16:30 วันอื่นได้', err(R.checkBooking_(req(H(18), 90, { date: '2026-12-02' }), ctx({ bookings: [mineEve] }))), 'ok');
// วันที่จองได้
t('วันนี้ +3 ตอน 08:00 ได้', err(R.checkBooking_(req(H(10), 60, { date: '2026-12-04' }), ctx())), 'ok');
t('วันนี้ +3 ตอน 06:59 ไม่ได้', err(R.checkBooking_(req(H(10), 60, { date: '2026-12-04' }), ctx({ nowMin: H(6, 59) }))), 'bad_day');
t('วันนี้ +4', err(R.checkBooking_(req(H(10), 60, { date: '2026-12-05' }), ctx())), 'bad_day');
t('เมื่อวาน', err(R.checkBooking_(req(H(10), 60, { date: '2026-11-30' }), ctx())), 'bad_day');
t('เวลาผ่านแล้ววันนี้', err(R.checkBooking_(req(H(7, 30), 30), ctx())), 'past');
t('ข้ามเดือน', R.bookableDays_('2026-12-30', H(9)).join(','), '2026-12-30,2026-12-31,2027-01-01,2027-01-02');
// ปิดสนาม
t('ปิดคอร์ท 3', err(R.checkBooking_(req(H(17), 60), ctx({ blocks: [{ date: T, court: '3', start: H(16), end: H(22) }] }))), 'closed');
t('ปิดทั้งหมด', err(R.checkBooking_(req(H(17), 60, { court: '4' }), ctx({ blocks: [{ date: T, court: 'all', start: H(7), end: H(22) }] }))), 'closed');
// ยกเลิก
const b1 = bk({ sub: 'U1', start: H(17), end: H(18) });
t('ยกเลิกก่อนเริ่ม', err(R.checkCancel_(b1, 'U1', T, H(16, 59))), 'ok');
t('ยกเลิกหลังเริ่ม', err(R.checkCancel_(b1, 'U1', T, H(17))), 'started');
t('ยกเลิกของคนอื่น', err(R.checkCancel_(b1, 'U9', T, H(9))), 'not_yours');
t('ระยะทาง', R.distanceM_(13.1, 100.9, 13.1, 100.901) > 100 && R.distanceM_(13.1, 100.9, 13.1, 100.901) < 120, true);
const bb = { sub: 'U1', date: T, start: H(17), end: H(18) };
t('มา: กดก่อน 20 นาที', R.attendance_(bb, [{ sub: 'U1', date: T, min: H(16, 40) }], T, H(17, 20)), 'arrived');
t('มา: กดหลังเริ่ม 15', R.attendance_(bb, [{ sub: 'U1', date: T, min: H(17, 15) }], T, H(18)), 'arrived');
t('กดเร็วไป 31 นาที ไม่นับ', R.attendance_(bb, [{ sub: 'U1', date: T, min: H(16, 29) }], T, H(17, 20)), 'noshow');
t('กดช้า 16 นาที ไม่นับ', R.attendance_(bb, [{ sub: 'U1', date: T, min: H(17, 16) }], T, H(18)), 'noshow');
t('คนอื่นกด ไม่นับ', R.attendance_(bb, [{ sub: 'U2', date: T, min: H(17) }], T, H(17, 15)), 'noshow');
t('ยังไม่ถึงเริ่ม+15', R.attendance_(bb, [], T, H(17, 14)), '');
t('เริ่ม+15 พอดี = ไม่มา', R.attendance_(bb, [], T, H(17, 15)), 'noshow');
t('วันพรุ่งนี้ ยังไม่ตัดสิน', R.attendance_(Object.assign({}, bb, { date: '2026-12-02' }), [], T, H(20)), '');
const chain = [{ sub: 'U1', date: T, start: H(10), end: H(11, 30), status: 'active' }, { sub: 'U1', date: T, start: H(11, 30), end: H(13), status: 'active' },
  { sub: 'U1', date: T, start: H(14), end: H(15), status: 'active' }, { sub: 'U2', date: T, start: H(11, 30), end: H(12), status: 'active' }];
R.markAttendance_(chain, [{ sub: 'U1', date: T, min: H(9, 50), src: 'เช็กอิน' }], T, H(15));
t('จองต่อเนื่อง: มาตามรอบแรก', chain.slice(0, 2).map(b => b.att + ':' + b.attSrc).join(','), 'arrived:เช็กอิน,arrived:ต่อเนื่อง');
t('เว้นช่วง ไม่ต่อเนื่อง', chain[2].att, 'noshow');
t('คนอื่นไม่ได้อานิสงส์', chain[3].att, 'noshow');
const two = [{ sub: 'U1', date: T, start: H(10), end: H(11), status: 'active' }];
R.markAttendance_(two, [{ sub: 'U1', date: T, min: H(9, 50), src: 'เช็กอิน' }, { sub: 'U1', date: T, min: H(9, 55), src: 'GPS' }], T, H(12));
t('GPS มาก่อนเช็กอิน', two[0].attSrc, 'GPS');
console.log('ผ่านทั้งหมด ' + n + ' ข้อ');
