// Kiểm thử bản 1.10.52: Bảng công › Thiết lập. Chọn năm đổi ngay danh sách; bấm nút một lần là ăn; dữ liệu tự đồng bộ không xóa phần đang nhập; mọi ô lưu được.
// node tests/e2e/v110-thiet-lap-cong.js [BASE] — cần CSDL trống
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.argv[2] || 'http://127.0.0.1:5080';
const PW = 'Admin2026', H = { 'X-QLDA': '1' };
const errs = []; const ok = (c, m) => { console.log((c ? 'ĐẠT  ' : 'LỖI  ') + m); if (!c) errs.push(m); };
function totp(secret) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of secret) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = require('crypto').createHmac('sha1', key).update(msg).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({ locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 1440, height: 1000 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#setup', { timeout: 15000 });
  await p.fill('#su_name', 'Quản Trị'); await p.fill('#su_pw', PW); await p.fill('#su_pw2', PW); await p.click('#setup button[type=submit]');
  await p.waitForSelector('#mfa .qr svg', { timeout: 30000 }); const secret = await p.evaluate(() => S.mfaStep.secret);
  await p.fill('#mf_code', totp(secret)); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#mfa .rcodes');
  await p.check('#rc_ok'); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#app', { timeout: 30000 });
  const r = p.request; const J = async x => { const y = await x; const t = await y.text(); if (!y.ok()) throw new Error(y.url() + ' ' + y.status() + ' ' + t.slice(0, 200)); return JSON.parse(t); };
  const get = () => J(r.get(BASE + '/api/vp/settings', { headers: H }));
  await r.post(BASE + '/api/vp/import-ework', { headers: H, multipart: { file: { name: 'ework.json', mimeType: 'application/json', buffer: fs.readFileSync(path.join(__dirname, '../fixtures/ework_mau.json')) } } });
  // Thiết lập như máy chủ Tri Thức
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...await get(), checkIn: '08:15', morningStart: '07:30', morningEnd: '12:00', afternoonStart: '13:00', afternoonEnd: '17:00', inOnly: true, word: 'Nhận nhiệm vụ',
    saturday: 'cach-tuan', saturdayAnchor: '2026-11-28', autoLegal: true, holidays: ['2026-01-01 Tết dương lịch', '2026-02-16 Nghỉ tết Nguyên Đán'], workdays: [] } }));

  const open = async () => { await p.goto(BASE + '/#diem-danh'); await p.reload(); await p.click('[data-act="tab"][data-g="dd"][data-id="thiet-lap"]'); await p.waitForSelector('#vs_dayYear'); await p.waitForTimeout(500); };
  const sync = () => p.evaluate(() => Store.load()); // đúng việc tự đồng bộ 30 giây một lần
  const rows = () => p.$$eval('#vs_dayYear', () => [...document.querySelectorAll('#content table.tbl tbody tr')].map(t => t.innerText.replace(/\s+/g, ' ')));
  const saved = async sel => { const w = p.waitForResponse(x => x.url().endsWith('/api/vp/settings') && x.request().method() === 'PUT', { timeout: 3000 }).catch(() => null); await sel(); const x = await w; await p.waitForTimeout(700); return !!(x && x.ok()); };
  // Bấm chuột như người dùng: nhấn, giữ 80 ms, nhả tại đúng chỗ
  const press = async sel => { const el = p.locator(sel).first(); await el.scrollIntoViewIfNeeded().catch(() => el.scrollIntoViewIfNeeded()); /* trang có thể vừa vẽ lại */ const q = await el.boundingBox(); await p.mouse.move(q.x + q.width / 2, q.y + q.height / 2); await p.mouse.down(); await p.waitForTimeout(80); await p.mouse.up(); };
  const pick = async (id, v) => { await p.focus(id); await p.selectOption(id, v); };

  // 1) Chọn năm: danh sách đổi ngay khi ô chọn vẫn đang được chọn
  await open(); await pick('#vs_dayYear', '2027'); await p.waitForTimeout(800);
  let l = await rows();
  ok(l.length > 0 && l.every(x => x.includes('/2027')), 'Chọn năm 2027: danh sách chỉ còn ngày của 2027 (' + (l[0] || 'trống') + ')');
  ok(l.some(x => x.includes('01/01/2027') && x.includes('Theo luật')), '01/01/2027 hiện là ngày nghỉ theo luật');
  await pick('#vs_dayYear', '2026'); await p.waitForTimeout(800); l = await rows();
  ok(l.length > 0 && l.every(x => x.includes('/2026')), 'Chọn lại năm 2026: danh sách về 2026');

  // 2) Vừa chọn năm xong bấm nút một lần
  await open(); await pick('#vs_dayYear', '2027'); await p.waitForTimeout(300);
  await p.fill('#vd_date', '2027-02-10'); await pick('#vd_text', 'Nghỉ thư giãn'); await sync();
  ok(await saved(() => press('[data-act="vp-day-add"]')), '"Thêm và lưu" bấm một lần là gửi lưu');
  ok((await get()).holidays.includes('2027-02-10 Nghỉ thư giãn'), 'Ngày nghỉ mới có trên máy chủ, đúng ngày và nội dung');
  if (!(await get()).holidays.some(x => x.startsWith('2027-02-10'))) await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...await get(), holidays: [...(await get()).holidays, '2027-02-10 Nghỉ thư giãn'] } }));
  await open(); await pick('#vs_dayYear', '2026'); await p.waitForTimeout(300); await pick('#vs_dayYear', '2027'); await sync();
  await p.mouse.move(5, 5);
  const del = '[data-act="vp-day-del"][data-id^="2027-02-10"]';
  if (!(await p.$(del))) { ok(false, 'Không thấy nút Xóa của ngày 10/02/2027'); }
  else { ok(await saved(() => press(del)), '"Xóa" bấm một lần là gửi lưu'); ok(!(await get()).holidays.some(x => x.startsWith('2027-02-10')), 'Ngày đã xóa không còn trên máy chủ'); }

  // 3) Đang nhập mà dữ liệu tự đồng bộ: phần đang nhập phải còn, bấm Lưu một lần là lưu đúng
  await open(); await p.fill('#vs_checkIn', '08:20'); await sync(); await p.fill('#vs_leavePerYear', '13'); await p.waitForTimeout(200); await p.uncheck('#vs_leaveBonus'); await sync(); await p.waitForTimeout(300);
  await p.evaluate(() => document.activeElement.blur()); await sync(); await p.waitForTimeout(300);
  ok(await p.inputValue('#vs_checkIn') === '08:20' && await p.inputValue('#vs_leavePerYear') === '13', 'Tự đồng bộ không xóa phần đang nhập');
  await p.focus('#vs_greetWork'); await p.fill('#vs_greetWork', 'Chào ngày mới'); await sync();
  ok(await saved(() => press('[data-act="vp-set-save"]')), '"Lưu thiết lập" bấm một lần là gửi lưu');
  let s = await get(); ok(s.checkIn === '08:20' && +s.leavePerYear === 13 && s.greetWork === 'Chào ngày mới' && s.leaveSeniorityBonus === false, 'Giá trị vừa nhập có trên máy chủ');

  // 4) Từng ô: đổi, lưu, tải lại trang, đọc lại
  const V = { checkIn: '08:10', morningStart: '07:45', morningEnd: '11:45', afternoonStart: '13:15', afternoonEnd: '17:15', saturdayAnchor: '2026-12-05', leavePerYear: '14', word: 'Nhận việc', remindAt: '07:40', nhacChieu: '16:45', greetWork: 'Lời chúc A', greetOff: 'Lời chúc B' };
  await open(); for (const [k, v] of Object.entries(V)) await p.fill('#vs_' + k, v);
  const dept = await p.$eval('#vs_projectDept', e => e.options[1] && e.options[1].value); await pick('#vs_projectDept', dept); await pick('#vs_saturday', 'cach-tuan');
  const flip = {}; for (const k of ['daily', 'leaveBonus', 'autoLegal']) { flip[k] = !(await p.isChecked('#vs_' + k)); await p.setChecked('#vs_' + k, flip[k]); }
  await saved(() => press('[data-act="vp-set-save"]')); await open();
  for (const [k, v] of Object.entries(V)) ok(await p.inputValue('#vs_' + k) === v, 'Ô ' + k + ' còn sau khi tải lại trang');
  ok(await p.inputValue('#vs_projectDept') === dept, 'Ô phòng phụ trách còn sau khi tải lại');
  for (const k in flip) ok(await p.isChecked('#vs_' + k) === flip[k], 'Ô tích ' + k + ' còn sau khi tải lại');
  await p.uncheck('#vs_inOnly'); await saved(() => press('[data-act="vp-set-save"]')); ok((await get()).inOnly === false, 'Ô tích inOnly lưu được');

  // 5) Nhập sai thì báo, không mất phần đã nhập
  await open(); await p.fill('#vs_checkIn', '8h'); await press('[data-act="vp-set-save"]'); await p.waitForTimeout(400);
  ok((await get()).checkIn === '08:10' && await p.inputValue('#vs_checkIn') === '8h', 'Giờ ghi sai: không lưu, giữ nguyên ô để sửa');

  // 6) Lịch tháng 1/2027 theo thiết lập máy chủ Tri Thức: 01/01 lễ theo luật, 02/01 thứ Bảy nghỉ luân phiên
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...await get(), saturday: 'cach-tuan', saturdayAnchor: '2026-11-28', autoLegal: false, holidays: [], workdays: [] } }));
  const std = async m => (await J(r.get(BASE + '/api/vp/timesheet?month=' + m, { headers: H }))).standard;
  const a1 = await std('2027-01'), n1 = await std('2026-11');
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...await get(), autoLegal: true } }));
  const a2 = await std('2027-01'), n2 = await std('2026-11');
  ok(a1 === 23 && a2 === 22, `Công chuẩn 01/2027 có trừ ngày 01/01 (${a1} -> ${a2})`); ok(n1 - n2 === 1, `Công chuẩn 11/2026 có trừ ngày 24/11 (${n1} -> ${n2})`);
  await b.close();
  if (errs.length) { console.log('\nKHÔNG ĐẠT ' + errs.length + ':\n- ' + errs.join('\n- ')); process.exit(1); }
  console.log('\nĐẠT v110-thiet-lap-cong');
})().catch(e => { console.error(e); console.log(errs.join('\n')); process.exit(1); });
