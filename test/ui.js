'use strict';
const path = require('path'), fs = require('fs');
const { chromium } = require('/home/thanamatep/.local/share/claude-artifact-preview/node_modules/playwright');
const { load } = require('./fake-gas');
const PAGE = 'file://' + path.join(__dirname, '..', 'docs', 'index.html') + '?mock=1';
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const check = (n, c, i) => { if (c) { pass++; console.log('PASS  ' + n); } else { fail++; console.log('FAIL  ' + n + (i !== undefined ? ' → ' + JSON.stringify(i) : '')); } };

async function session(browser, token, g, vp, tag, geo = true) {
  const ctx = await browser.newContext(Object.assign({ viewport: vp, deviceScaleFactor: 2 }, geo ? { geolocation: { latitude: 13.1003, longitude: 100.9 }, permissions: ['geolocation'] } : {}));
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript(tok => { window.liff = { init: () => Promise.resolve(), isInClient: () => true, isLoggedIn: () => true, getIDToken: () => tok, closeWindow() {} }; }, token);
  await page.route('**/macros/**', async route => { const body = JSON.parse(route.request().postData()); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(g.post(body)) }); });
  await page.goto(PAGE); await page.waitForSelector('#v-board:not([hidden]), #v-error:not([hidden])');
  return { page, ctx, errs, shot: n => page.screenshot({ path: path.join(SHOTS, tag + '-' + n + '.png'), fullPage: false }) };
}
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const browser = await chromium.launch();
  for (const [vp, tag] of [[{ width: 375, height: 812 }, '375'], [{ width: 320, height: 640 }, '320'], [{ width: 1440, height: 900 }, '1440']]) {
    const g = load({ tokens: { tA: 'UA', tB: 'UB', tR: 'UR', tN: 'UN' }, now: new Date('2026-12-01T08:10:00Z') });  // 15:10 BKK
    g.addUser('UA', 'สมชาย', 'ใจดี', '1001', 'พนักงาน'); g.addUser('UB', 'สมหญิง', 'รักดี', '1002', 'พนักงาน'); g.addUser('UR', 'ประยูร', 'สุขใจ', '0900', 'ผู้เกษียณ');
    g.post({ action: 'book', idToken: 'tB', date: '2026-12-01', court: '3', start: 1080, len: 90 });   // 18:00–19:30 คอร์ท 3
    g.post({ action: 'book', idToken: 'tB', date: '2026-12-01', court: '4', start: 960, len: 60 });    // 16:00–17:00 คอร์ท 4 (นับเย็น) → ทดสอบอีกคอร์ท
    g.booking.sheets['ปิดสนาม'].rows.push(['2026-12-02', '4', '07:00', '12:00', 'ซ่อมตาข่าย']);
    const s = await session(browser, 'tA', g, vp, tag), p = s.page;
    check(tag + ' เปิดตาราง', await p.isVisible('#v-board'));
    check(tag + ' ไม่ล้นจอ', await noOverflow(p));
    check(tag + ' 4 วัน', (await p.$$('.day')).length === 4);
    check(tag + ' ซ่อนช่วงที่ผ่านแล้ว', !(await p.$('[aria-label^="คอร์ท 3 08:00"]')) && !!(await p.$('[aria-label="คอร์ท 3 15:00 เลยเวลาแล้ว"]')));
    await s.shot('1-board');
    // จอง 17:00 คอร์ท 3 → 1.5 ชม. ชน 18:00 → ต้องกดไม่ได้
    await p.click('[aria-label="คอร์ท 3 17:00 ว่าง"]');
    check(tag + ' แผ่นเปิด', await p.isVisible('#sheet'));
    check(tag + ' 1.5 ชม. ชน กดไม่ได้', await p.$eval('.len[data-len="90"]', b => b.disabled));
    check(tag + ' เลือก 1 ชม. อัตโนมัติ', await p.$eval('.len[data-len="60"]', b => b.getAttribute('aria-pressed')) === 'true');
    await s.shot('2-sheet');
    await p.click('#sh-ok');
    await p.waitForSelector('#v-done:not([hidden])');
    check(tag + ' จองแล้ว', (await p.textContent('#done-what')).includes('17:00–18:00'));
    await s.shot('3-done');
    await p.click('#done-back');
    check(tag + ' การจองของฉัน', await p.isVisible('#mine'));
    // ช่วงเย็นครั้งที่ 2 คอร์ท 4 20:00
    await p.click('[aria-label="คอร์ท 4 20:00 ว่าง"]');
    check(tag + ' เย็นครั้งที่ 2 กดไม่ได้', await p.$eval('#sh-ok', b => b.disabled), await p.textContent('#sh-why'));
    await s.shot('4-peak-used');
    await p.click('#sh-close');
    // ถึงสนาม (จองเริ่ม 17:00 ตอนนี้ 15:10 → ยังไม่โชว์ปุ่ม)
    check(tag + ' ยังไม่โชว์ ถึงสนามแล้ว', !(await p.$('.arrive')));
    // ยกเลิก
    await p.click('.mb button');
    check(tag + ' แผ่นยกเลิก', await p.isVisible('#sh-cancel-ok'));
    await s.shot('5-cancel');
    await p.click('#sh-cancel-ok'); await p.waitForSelector('#v-done:not([hidden])');
    check(tag + ' ยกเลิกแล้ว', (await p.textContent('#done-title')) === 'ยกเลิกแล้ว');
    await p.click('#done-back');
    check(tag + ' ไม่มีของฉันแล้ว', await p.isHidden('#mine'));
    // วันพรุ่งนี้ ปิดคอร์ท 4 ครึ่งเช้า
    await p.click('.day >> nth=1');
    check(tag + ' ปิดสนามแสดง', (await p.textContent('#grid')).includes('ซ่อมตาข่าย'));
    await s.shot('6-tomorrow');
    check(tag + ' ไม่มี error', s.errs.length === 0, s.errs);
    await s.ctx.close();

    // ใกล้เวลาเล่น → ปุ่มถึงสนามแล้ว
    g.props.COURT_LAT = '13.1'; g.props.COURT_LNG = '100.9';
    g.post({ action: 'book', idToken: 'tA', date: '2026-12-01', court: '4', start: 960 + 90, len: 30 });  // 17:30
    g.setNow(new Date('2026-12-01T10:10:00Z'));  // 17:10
    const s4 = await session(browser, 'tA', g, vp, tag);
    await s4.page.click('.arrive'); await s4.page.waitForFunction(() => /บันทึกแล้ว/.test(document.querySelector('.mb .res').textContent));
    check(tag + ' ถึงสนาม', (await s4.page.textContent('.mb .res')).includes('อยู่ที่สนาม'), await s4.page.textContent('.mb .res'));
    await s4.shot('7-arrive'); await s4.ctx.close();

    const s5 = await session(browser, 'tA', g, vp, tag, false);
    await s5.page.click('.arrive'); await s5.page.waitForFunction(() => /อนุญาต|ไม่ได้/.test(document.querySelector('.mb .res').textContent));
    const den = await s5.page.textContent('.mb .res');
    check(tag + ' ปฏิเสธตำแหน่ง ไม่มี |', !den.includes('|'), den); await s5.shot('7b-denied'); await s5.ctx.close();
    const s2 = await session(browser, 'tR', g, vp, tag);
    check(tag + ' ผู้เกษียณ เห็นคำเตือน', (await s2.page.textContent('#b-note')).includes('เฉพาะพนักงาน'));
    check(tag + ' ผู้เกษียณ กดช่องไม่ได้', (await s2.page.$$('.slot:not([disabled])')).length === 0);
    await s2.shot('8-retiree'); await s2.ctx.close();
    const s3 = await session(browser, 'tN', g, vp, tag);
    check(tag + ' ยังไม่ลงชื่อ มีปุ่มไปเช็กอิน', await s3.page.isVisible('#b-note a.btn'));
    check(tag + ' คนนอกไม่เห็นชื่อ', !(await s3.page.textContent('#grid')).includes('สมหญิง'));
    await s3.shot('9-unregistered'); await s3.ctx.close();
  }
  await browser.close();
  console.log(`\n${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
})();
