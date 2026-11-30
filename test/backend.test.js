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
t('บันทึก ไม่มา ลงชีต', g.booking.sheets['การจอง'].rows[2][11], 'ไม่ได้ยืนยัน');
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
t('ชีตจริง: เติมหัวตาราง + จด ไม่มา', [live[0][11], live[3][11], live[1][11] || '', live[2][11] || ''], ['มา/ไม่มา', 'ไม่ได้ยืนยัน', '', '']);
r = g4.post({ action: 'state', idToken: 'tB' }); t('ชีตจริง: พนักงานอื่น', [r.ok, r.bookings[0].att, r.bookings[0].mine], [true, 'noshow', false]);
live[3][11] = 'ไม่มา'; g4.post({ action: 'state', idToken: 'tB' }); t('ชีตจริง: ช่องเก่าที่เขียน ไม่มา ไว้แล้ว ไม่ถูกเขียนทับ', live[3][11], 'ไม่มา');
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
// ───── แคช token + ผู้ใช้ (เปิดหน้าเร็วขึ้น) ─────
const h = load({ tokens: { tA: 'UA', tB: 'UB', tN: 'UN' } });
h.addUser('UA', 'สมชาย', 'ใจดี', '1001', 'พนักงาน');
h.addUser('UB', 'สมหญิง', 'รักดี', '1002', 'พนักงาน');
const T0 = new Date('2026-12-01T01:00:00Z');   // 08:00
const at = min => new Date(T0.getTime() + min * 60000);
r = h.post({ action: 'state', idToken: 'tA' }); t('ครั้งแรก: ถาม LINE 1 ครั้ง', [r.ok, r.me.name, h.stats.fetch], [true, 'สมชาย ใจดี', 1]);
t('มีเวลาที่สคริปต์ใช้ในคำตอบ', typeof r.ms, 'number');
let opens = h.stats.open;
r = h.post({ action: 'state', idToken: 'tA' }); t('ครั้งที่สอง: ไม่ถาม LINE ซ้ำ', [r.ok, r.me.name, h.stats.fetch], [true, 'สมชาย ใจดี', 1]);
t('ครั้งที่สอง: เปิดชีต 2 ครั้ง (จอง + เช็กอิน) ไม่เปิดซ้ำ', h.stats.open - opens, 2);
r = h.post({ action: 'state', idToken: 'tB' }); t('token อื่น = คนอื่น ไม่ปนกัน', [r.me.name, h.stats.fetch], ['สมหญิง รักดี', 2]);
r = h.post({ action: 'state', idToken: 'tZ' }); t('token ปลอมไม่ผ่าน', r.error, 'bad_token');
r = h.post({ action: 'state', idToken: 'tZ' }); t('token ปลอมไม่ถูกจำ: ถาม LINE ทุกครั้ง', [r.error, h.stats.fetch], ['bad_token', 4]);
t('กุญแจแคช = แฮชของ token หรือรหัสไลน์ ไม่มี token ตัวจริง', [...h.cache.keys()].sort().map(k => k.replace(/^tk1:[A-Za-z0-9_=-]{43,44}$/, 'tk1:<sha256>')), ['tk1:<sha256>', 'tk1:<sha256>', 'us1:UA', 'us1:UB']);
// พนักงานถูกเปลี่ยนประเภทในชีตเช็กอิน: ตารางใช้ค่าที่จำได้ไม่เกิน 6 ชม. แต่ "จอง" ต้องเห็นทันที
h.checkin.sheets['ผู้ใช้'].rows[1][4] = 'ผู้เกษียณ';
r = h.post({ action: 'state', idToken: 'tA' }); t('ดูตาราง: ยังใช้ข้อมูลผู้ใช้ที่จำไว้', r.me.canBook, true);
r = h.post({ action: 'book', idToken: 'tA', date: '2026-12-01', court: '3', start: 1020, len: 60 }); t('จอง: อ่านผู้ใช้สด ผู้เกษียณจองไม่ได้', [r.ok, r.error, r.me.canBook], [false, 'not_employee', false]);
r = h.post({ action: 'state', idToken: 'tA' }); t('หลังจอง: ค่าที่จำถูกล้าง', r.me.canBook, false);
// คนที่ยังจองไม่ได้ไม่ถูกจำ: แก้ประเภทเป็นพนักงานแล้วเห็นทันที
h.checkin.sheets['ผู้ใช้'].rows[1][4] = 'พนักงาน';
r = h.post({ action: 'state', idToken: 'tA' }); t('แก้เป็นพนักงานแล้วจองได้ทันที', [r.me.canBook, h.stats.fetch], [true, 4]);
// ชื่อที่จำไว้หมดอายุใน 6 ชม. (token ใหม่ของคนเดิมใช้ค่าที่จำของคนเดิมได้)
h.checkin.sheets['ผู้ใช้'].rows[1][1] = 'สมชัย';
h.tokens.tA2 = 'UA';
r = h.post({ action: 'state', idToken: 'tA2' }); t('token ใหม่ คนเดิม: ถาม LINE แต่ไม่อ่านแท็บผู้ใช้', [r.me.name, h.stats.fetch], ['สมชาย ใจดี', 5]);
h.setNow(at(359)); h.tokens.tA3 = 'UA'; r = h.post({ action: 'state', idToken: 'tA3' }); t('ก่อน 6 ชม.: ยังเป็นชื่อที่จำ', r.me.name, 'สมชาย ใจดี');
h.setNow(at(361)); h.tokens.tA4 = 'UA'; r = h.post({ action: 'state', idToken: 'tA4' }); t('เกิน 6 ชม.: อ่านผู้ใช้ใหม่', r.me.name, 'สมชัย ใจดี');
h.setNow(T0);
// ยังไม่ลงทะเบียน: ไม่จำ ลงทะเบียนแล้วเห็นทันที
r = h.post({ action: 'state', idToken: 'tN' }); t('ยังไม่ลงทะเบียน', r.me.registered, false);
h.addUser('UN', 'ใหม่', 'มาแรง', '1003', 'พนักงาน');
r = h.post({ action: 'state', idToken: 'tN' }); t('ลงทะเบียนแล้วเห็นทันที', [r.me.registered, r.me.name], [true, 'ใหม่ มาแรง']);
// token หมดอายุ: LINE ไม่รับแล้ว → แคชก็ต้องไม่รับ
let f0 = h.stats.fetch;
h.setNow(at(59)); r = h.post({ action: 'state', idToken: 'tB' }); t('59 นาที: ยังใช้ token ที่จำ', [r.ok, h.stats.fetch - f0], [true, 0]);
delete h.tokens.tB;
h.setNow(at(61)); r = h.post({ action: 'state', idToken: 'tB' }); t('เกินอายุ token: ถาม LINE ใหม่และไม่ผ่าน', [r.error, h.stats.fetch - f0], ['bad_token', 1]);
// LINE ไม่บอกวันหมดอายุ → ไม่จำ
const h2 = load({ tokens: { tA: 'UA' } }); h2.addUser('UA', 'สมชาย', 'ใจดี', '1001', 'พนักงาน'); h2.hooks.noExp = true;
h2.post({ action: 'state', idToken: 'tA' }); r = h2.post({ action: 'state', idToken: 'tA' });
t('ไม่มี exp: ไม่จำ token (จำแต่ผู้ใช้)', [r.ok, h2.stats.fetch, [...h2.cache.keys()]], [true, 2, ['us1:UA']]);
// แคชล่ม → ยังใช้งานได้ตามเดิม
const h3 = load({ tokens: { tA: 'UA' } }); h3.addUser('UA', 'สมชาย', 'ใจดี', '1001', 'พนักงาน'); h3.hooks.cacheFail = true;
r = h3.post({ action: 'state', idToken: 'tA' }); t('แคชล่ม: เปิดตารางได้', [r.ok, r.me.name], [true, 'สมชาย ใจดี']);
r = h3.post({ action: 'book', idToken: 'tA', date: '2026-12-01', court: '3', start: 1020, len: 60 }); t('แคชล่ม: จองได้', [r.ok, r.done.kind], [true, 'booked']);
// ───── วัดความเร็วจากเครื่องจริง → แท็บ "ความเร็ว" ─────
const pf = load({ tokens: { tA: 'UA' } }); pf.addUser('UA', 'สมชาย', 'ใจดี', '1001', 'พนักงาน');
const tabsBefore = Object.keys(pf.booking.sheets);
r = pf.post({ action: 'perf', idToken: 'bad', p: { build: '7' } }); t('perf ต้องมี token จริง', [r.error, pf.booking.sheets['ความเร็ว']], ['bad_token', undefined]);
r = pf.post({ action: 'perf', idToken: 'tA', p: { build: '7', inLine: true, os: 'ios', net: '4g', kept: null, sdk: 412.6, init: 903, state: 4210, ms: 1768, tokAge: 12, keys: 'access_token,id_token,context_token|liff.state' } });
t('perf บันทึก', [r.ok, r.saved], [true, true]);
t('perf แท็บใหม่ต่อท้าย แท็บเดิมไม่ขยับ', Object.keys(pf.booking.sheets), tabsBefore.concat(['ความเร็ว']));
const prow = pf.booking.sheets['ความเร็ว'].rows;
t('perf หัวตาราง 12 ช่อง', prow[0].length, 12);
t('perf แถว: ตัวเลขปัด ไม่มีชื่อ/รหัสไลน์', JSON.parse(JSON.stringify(prow[1])), ['2026-12-01 08:00', '7', 'ใช่', 'ios', '4g', '', 413, 903, 4210, 1768, 12, 'access_token,id_token,context_token|liff.state']);
t('perf ไม่มีรหัสไลน์หรือชื่อในแถว', JSON.stringify(prow).includes('UA') || JSON.stringify(prow).includes('สมชาย'), false);
r = pf.post({ action: 'perf', idToken: 'tA', p: { build: '=1+1', inLine: 'x', os: '<script>', net: '+cmd', kept: -5, sdk: 'abc', init: 1e12, state: {}, ms: [], tokAge: '7', keys: '=HYPERLINK("x")&a=eyJhbGciOi' } });
t('perf ค่าแปลกถูกล้าง ไม่มีสูตร', JSON.parse(JSON.stringify(pf.booking.sheets['ความเร็ว'].rows[2].slice(1))), ['11', '', 'script', 'cmd', '', '', '', '', '', 7, 'HYPERLINKxaeyJhbGciOi']);
r = pf.post({ action: 'perf', idToken: 'tA' }); t('perf ไม่มีข้อมูล', r.error, 'bad_request');
for (let i = 0; i < 510; i++) r = pf.post({ action: 'perf', idToken: 'tA', p: { build: '7' } });
t('perf จำกัด 500 แถวต่อวัน', [r.saved, pf.booking.sheets['ความเร็ว'].rows.length], [false, 501]);
r = pf.post({ action: 'state', idToken: 'tA' }); t('perf ไม่กระทบตาราง', [r.ok, r.bookings.length], [true, 0]);
// ค่าตั้งที่เปลี่ยนระหว่างคำขอ ต้องมีผลในคำขอถัดไป (memo ล้างทุกคำขอ)
const h4 = load({ tokens: { tA: 'UA' } }); h4.addUser('UA', 'สมชาย', 'ใจดี', '1001', 'พนักงาน');
r = h4.post({ action: 'state', idToken: 'tA' }); t('จุดสนามค่าเริ่มต้น', r.court.set, true);
h4.props.COURT_LAT = 'x'; r = h4.post({ action: 'state', idToken: 'tA' }); t('แก้ค่าตั้งแล้วคำขอถัดไปเห็น', r.court.set, false);
console.log('backend ผ่าน ' + n + ' ข้อ');
