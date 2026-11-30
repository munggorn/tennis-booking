const { load } = require('./fake-gas');
const assert = require('assert');
const g = load({ tokens: { tA: 'UA', tB: 'UB', tR: 'UR', tN: 'UN' } });
g.addUser('UA', 'สมชาย', 'ใจดี', '1001', 'พนักงาน');
g.addUser('UB', 'สมหญิง', 'รักดี', '1002', 'พนักงาน');
g.addUser('UR', 'ประยูร', 'เกษียณ', '0900', 'ผู้เกษียณ');
let n = 0; const t = (name, got, want) => { n++; assert.deepStrictEqual(got, want, name + ': ' + JSON.stringify(got)); };
let r = g.post({ action: 'state', idToken: 'bad' }); t('token ปลอม', r.error, 'bad_token');
r = g.post({ action: 'state', idToken: 'tA' }); t('state', [r.ok, r.me.canBook, r.days.length, r.days[0].date, r.now.min], [true, true, 4, '2026-12-01', 480]);
t('ชื่อ', r.me.name, 'สมชาย ใจดี');
r = g.post({ action: 'state', idToken: 'tN' }); t('ยังไม่ลงทะเบียน', r.me.registered, false);
r = g.post({ action: 'book', idToken: 'tR', date: '2026-12-01', court: '3', start: 1020, len: 90 }); t('ผู้เกษียณจองไม่ได้', [r.ok, r.error], [false, 'not_employee']);
r = g.post({ action: 'book', idToken: 'tA', date: '2026-12-01', court: '3', start: 1020, len: 90 }); t('จอง', [r.ok, r.done.kind, r.done.end], [true, 'booked', 1110]);
const idA = r.bookings.find(b => b.mine).id;
t('แถวในชีต', g.booking.sheets['การจอง'].rows[1].slice(1, 9), ['2026-12-01', '3', '17:00', '18:30', 'UA', 'สมชาย ใจดี', '1001', 'จอง']);
r = g.post({ action: 'state', idToken: 'tB' }); t('คนอื่นเห็นชื่อ ไม่เห็น id', [r.bookings[0].name, r.bookings[0].id, r.bookings[0].mine], ['สมชาย ใจดี', '', false]);
r = g.post({ action: 'book', idToken: 'tB', date: '2026-12-01', court: '3', start: 1050, len: 60 }); t('ชน', r.error, 'taken');
r = g.post({ action: 'book', idToken: 'tA', date: '2026-12-01', court: '4', start: 1200, len: 30 }); t('เย็นครั้งที่ 2', r.error, 'peak_used');
r = g.post({ action: 'cancel', idToken: 'tB', id: idA }); t('ยกเลิกของคนอื่น', r.error, 'not_yours');
r = g.post({ action: 'cancel', idToken: 'tA', id: idA }); t('ยกเลิก', [r.ok, r.done.kind], [true, 'cancelled']);
t('สถานะในชีต', g.booking.sheets['การจอง'].rows[1][8], 'ยกเลิก');
r = g.post({ action: 'book', idToken: 'tA', date: '2026-12-01', court: '4', start: 1200, len: 30 }); t('ได้สิทธิ์คืน', r.ok, true);
g.booking.sheets['ปิดสนาม'].rows.push(['2026-12-02', 'ทั้งหมด', '', '', 'ซ่อมพื้น']);
r = g.post({ action: 'book', idToken: 'tB', date: '2026-12-02', court: '4', start: 600, len: 60 }); t('ปิดสนาม', r.error, 'closed');
t('blocks ส่งไปหน้าเว็บ', r.blocks[0], { date: '2026-12-02', court: 'all', start: 420, end: 1320, reason: 'ซ่อมพื้น' });
r = g.post({ action: 'arrive', idToken: 'tA', lat: 13.18569, lng: 100.9418, acc: 20 }); t('arrive ค่าเริ่มต้นคอร์ท 3-4', [r.ok, r.arrive.courtSet, r.arrive.inside], [true, true, true]);
g.props.COURT_LAT = '13.1'; g.props.COURT_LNG = '100.9';
r = g.post({ action: 'arrive', idToken: 'tA', lat: 13.1005, lng: 100.9, acc: 20 }); t('arrive ในสนาม', [r.arrive.inside, r.arrive.distance], [true, 56]);
r = g.post({ action: 'arrive', idToken: 'tA', lat: 13.12, lng: 100.9, acc: 20 }); t('arrive ไกล', r.arrive.inside, false);
// มา / ไม่มา: A จอง 20:00–20:30 คอร์ท 4 (แถวที่ 3), B จองพรุ่งนี้
g.setNow(new Date('2026-12-01T12:40:00Z')); // 19:40
r = g.post({ action: 'arrive', idToken: 'tA', lat: 13.3, lng: 100.9, acc: 20 }); t('นอกระยะ ยังไม่ตัดสิน', [r.arrive.inside, r.bookings.find(b => b.mine).att], [false, '']);
g.setNow(new Date('2026-12-01T13:16:00Z')); // 20:16
r = g.post({ action: 'state', idToken: 'tB' }); t('เลยเริ่ม+15 = ยังไม่มา ทุกคนเห็น', r.bookings.find(b => b.start === 1200).att, 'noshow');
t('บันทึก ไม่มา ลงชีต', g.booking.sheets['การจอง'].rows[2][11], 'ไม่มา');
t('แถวยกเลิกไม่ถูกตัดสิน', g.booking.sheets['การจอง'].rows[1][11] || '', '');
const g2 = load({ tokens: { tA: 'UA' }, now: new Date('2026-12-01T09:50:00Z') }); g2.addUser('UA', 'ก', 'ข', '1', 'พนักงาน');
g2.post({ action: 'book', idToken: 'tA', date: '2026-12-01', court: '3', start: 1020, len: 60 });
r = g2.post({ action: 'arrive', idToken: 'tA', lat: 13.18569, lng: 100.9417, acc: 15 }); t('กดในระยะ ก่อนเริ่ม 10 นาที = มา', r.bookings[0].att, 'arrived');
t('บันทึก มา', g2.booking.sheets['การจอง'].rows[1][11], 'มา (GPS)');
const g3 = load({ tokens: { tA: 'UA' }, now: new Date('2026-12-01T09:50:00Z') }); g3.addUser('UA', 'ก', 'ข', '1', 'พนักงาน');
g3.post({ action: 'book', idToken: 'tA', date: '2026-12-01', court: '3', start: 1020, len: 60 });
g3.checkin.insertSheet('เช็กอิน').rows.push(['วันที่'], ['01/12/2026', '16:45', 'UA']);
r = g3.post({ action: 'state', idToken: 'tA' }); t('เช็กอินในช่วงเวลา = มา', r.bookings[0].att, 'arrived');
t('บันทึก มา (เช็กอิน)', g3.booking.sheets['การจอง'].rows[1][11], 'มา (เช็กอิน)');
t('doGet นับแถวเช็กอิน', JSON.parse(g3.ctx.doGet().s).checkin, { rows: 1, parsed: 1 });
g.setNow(new Date('2026-11-30T23:30:00Z')); // 06:30 BKK 1 ธ.ค.
r = g.post({ action: 'state', idToken: 'tA' }); t('ก่อน 07:00 มี 3 วัน', r.days.length, 3);
// จำลองชีตจริงตอน 30 พ.ย. 16:46: หัวตาราง 11 ช่อง (ยังไม่มี มา/ไม่มา), แถวจอง 10 ช่อง, กดถึงสนามนอกระยะ 1 แถว
const g4 = load({ tokens: { tA: 'UA', tB: 'UB', tN: 'UN' }, now: new Date('2026-11-30T09:46:00Z') });
g4.addUser('UA', 'ก', 'ข', '1', 'พนักงาน'); g4.addUser('UB', 'ค', 'ง', '2', 'พนักงาน');
const live = g4.booking.sheets['การจอง'].rows; live.length = 0;
live.push(['รหัสการจอง', 'วันที่', 'คอร์ท', 'เริ่ม', 'ถึง', 'รหัสไลน์', 'ชื่อ-นามสกุล', 'รหัสพนักงาน', 'สถานะ', 'จองเมื่อ', 'ยกเลิกเมื่อ'],
  ['97a53689', '2026-12-01', '3', '10:00', '11:00', 'UA', 'ก ข', '1', 'ยกเลิก', new Date('2026-11-30T08:45:00Z'), new Date('2026-11-30T08:46:00Z')],
  ['ad09f032', '2026-11-30', '3', '16:30', '17:30', 'UA', 'ก ข', '1', 'ยกเลิก', new Date('2026-11-30T08:50:00Z'), new Date('2026-11-30T08:51:00Z')],
  ['99bd13af', '2026-11-30', '4', '16:30', '17:00', 'UA', 'ก ข', '1', 'จอง', new Date('2026-11-30T09:04:00Z')]);
g4.booking.sheets['ถึงสนาม'].rows.push(['2026-11-30', '16:06', 'UA', 'ก ข', 13.19, 100.9417, 20, 479, 'ไม่']);
r = g4.post({ action: 'state', idToken: 'tN' }); t('ชีตจริง: คนนอกเปิดได้ เห็นยังไม่มา ไม่เห็นชื่อ', [r.ok, r.bookings.length, r.bookings[0].att, r.bookings[0].name], [true, 1, 'noshow', 'มีคนจอง']);
t('ชีตจริง: เติมหัวตาราง + จด ไม่มา', [live[0][11], live[3][11], live[1][11] || '', live[2][11] || ''], ['มา/ไม่มา', 'ไม่มา', '', '']);
r = g4.post({ action: 'state', idToken: 'tB' }); t('ชีตจริง: พนักงานอื่น', [r.ok, r.bookings[0].att, r.bookings[0].mine], [true, 'noshow', false]);
r = g4.post({ action: 'state', idToken: 'tA' }); t('ชีตจริง: เจ้าของ', [r.ok, r.bookings[0].att, r.bookings[0].mine, r.bookings[0].id], [true, 'noshow', true, '99bd13af']);
r = g4.post({ action: 'book', idToken: 'tA', date: '2026-11-30', court: '3', start: 1080, len: 60 }); t('ชีตจริง: สิทธิ์เย็นของวันนี้ถูกใช้แล้ว', r.error, 'peak_used');
g4.setNow(new Date('2026-11-30T10:01:00Z')); // 17:01
r = g4.post({ action: 'state', idToken: 'tB' }); t('ชีตจริง: หลัง 17:00 ยังส่งรายการมา (หน้าเว็บซ่อนช่องที่ผ่านแล้ว)', [r.ok, r.bookings.length], [true, 1]);
// จด มา/ไม่มา ไม่ได้ ตารางต้องยังเปิดได้
const g5 = load({ tokens: { tA: 'UA' } }); g5.addUser('UA', 'ก', 'ข', '1', 'พนักงาน');
g5.post({ action: 'book', idToken: 'tA', date: '2026-12-01', court: '3', start: 960, len: 30 });
g5.setNow(new Date('2026-12-01T09:50:00Z')); // 16:50
const shB = g5.booking.sheets['การจอง'], realRange = shB.getRange;
shB.getRange = function (r0, c0) { const rg = realRange.apply(shB, arguments); if (c0 === 12) rg.setValue = () => { throw new Error('boom'); }; return rg; };
const ce = console.error; console.error = () => {};
r = g5.post({ action: 'state', idToken: 'tA' }); console.error = ce;
t('จดไม่ได้ ตารางยังเปิด', [r.ok, r.bookings[0].att], [true, 'noshow']);
console.log('backend ผ่าน ' + n + ' ข้อ');
