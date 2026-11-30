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
console.log('backend ผ่าน ' + n + ' ข้อ');
