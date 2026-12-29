// Trang Nhận nhiệm vụ rút gọn (28/12/2026): hôm nay + tháng này, không lặp nội dung trang khác; lịch tháng cùng quy tắc với bảng công (đề xuất "Làm việc" dài hạn không phải nghỉ).
// node tests/e2e/v110-nhan-nv-gon.js [BASE] [thư mục ảnh] — cần CSDL trống
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.argv[2] || 'http://127.0.0.1:5080', SHOT = process.argv[3];
const PW = 'Admin2026', H = { 'X-QLDA': '1' };
const errs = []; const ok = (c, m) => { if (!c) errs.push(m); };
function totp(secret) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of secret) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = require('crypto').createHmac('sha1', key).update(msg).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const vnDay = (n = 0) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
(async () => {
  const b = await chromium.launch(); const opt = { locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 1440, height: 900 } };
  const ctx = await b.newContext(opt); const p = await ctx.newPage(); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#setup', { timeout: 15000 });
  await p.fill('#su_name', 'Quản Trị'); await p.fill('#su_pw', PW); await p.fill('#su_pw2', PW); await p.click('#setup button[type=submit]');
  await p.waitForSelector('#mfa .qr svg', { timeout: 30000 }); const secret = await p.evaluate(() => S.mfaStep.secret);
  await p.fill('#mf_code', totp(secret)); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#mfa .rcodes');
  await p.check('#rc_ok'); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#app', { timeout: 30000 });
  const r = p.request; const J = async x => { const y = await x; const t = await y.text(); if (!y.ok()) throw new Error(y.url() + ' ' + y.status() + ' ' + t.slice(0, 200)); return JSON.parse(t); };
  await r.post(BASE + '/api/vp/import-ework', { headers: H, multipart: { file: { name: 'ework.json', mimeType: 'application/json', buffer: fs.readFileSync(path.join(__dirname, '../fixtures/ework_mau.json')) } } });
  // cả tháng này là ngày làm việc để kết quả không phụ thuộc ngày chạy
  const day = vnDay(), ym = day.slice(0, 7), nDays = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
  const month = Array.from({ length: nDays }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  const vs = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, placeNeedsRequest: true, dailyTasks: false, word: 'Nhận nhiệm vụ', workdays: month.map(d => d + ' Ngày kiểm thử') } }));
  const emps = await J(r.get(BASE + '/api/vp/employees', { headers: H }));
  const A = emps.find(e => e.name === 'Nguyễn Văn A'), B = emps.find(e => e.name === 'Trần Thị B');
  const login = async (u, id) => { await J(r.post(BASE + '/api/users/' + id + '/reset-password', { headers: H, data: { password: 'TriThuc2026x' } }));
    const cx = await b.newContext(opt), q = cx.request;
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'TriThuc2026x' } });
    await q.post(BASE + '/api/auth/change-password', { headers: H, data: { old: 'TriThuc2026x', password: 'Nhanvien2026' } });
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'Nhanvien2026' } }); return cx; };
  const cA = await login('nva', A.userId), cB = await login('ttb', B.userId), qa = cA.request, qb = cB.request;
  const send = async (id, data) => { await J(qb.put(BASE + '/api/vp/requests/' + id, { headers: H, data: { reason: 'Kiểm thử', ...data } })); };
  const approve = id => J(qa.post(BASE + '/api/vp/requests/' + id + '/decide', { headers: H, data: { action: 'approve' } }));

  // 1) Lịch tháng: "Làm việc" cả năm không biến ngày vắng, ngày chưa tới thành nghỉ; phiếu nghỉ phép thì có
  const y = ym.slice(0, 4); await send('dx-lv', { type: 'Làm việc', title: 'Làm việc dài hạn', fromAt: `${y}-01-01T08:00:00+07:00`, toAt: `${y}-12-31T17:30:00+07:00` }); await approve('dx-lv');
  const cal = async () => (await J(qb.get(BASE + '/api/vp/viec/bang-dieu-khien', { headers: H }))).cal;
  let c = await cal(); ok(c.length === nDays && !c.some(x => x.s === 'leave'), 'Đề xuất "Làm việc" bị tính thành nghỉ: ' + c.filter(x => x.s === 'leave').map(x => x.d));
  ok(c.filter(x => x.d > day).every(x => x.s === 'future'), 'Ngày chưa tới phải để trống: ' + JSON.stringify(c.filter(x => x.d > day)));
  const lv = month.find(d => d !== day); // một ngày khác hôm nay
  await send('dx-np', { type: 'Nghỉ không lương', fromAt: lv + 'T08:00:00+07:00', toAt: lv + 'T17:30:00+07:00', days: 1 }); await approve('dx-np');
  c = await cal(); const isLeave = c.find(x => x.d === lv).s; ok(isLeave === 'leave' || isLeave === 'ok', 'Phiếu nghỉ đã duyệt phải hiện là nghỉ: ' + isLeave);
  ok(c.filter(x => x.s === 'leave').length <= 1, 'Chỉ ngày có phiếu nghỉ mới là nghỉ');

  // 2) Trang: chưa nhận chỉ một bộ nút, nhận xong còn một dòng
  const pg = await cB.newPage(); pg.on('pageerror', e => errs.push('PAGEERR(B) ' + e.message));
  await pg.goto(BASE + '/#van-phong'); await pg.waitForSelector('#vp_quick', { timeout: 20000 }); await pg.waitForSelector('.db-cal', { timeout: 15000 });
  const shot = async n => { if (SHOT) { await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(SHOT, n + '.png') }); } };
  await shot('chua-nhan');
  ok((await pg.$$('.vp-page .vp-btns, .vp-page .vp-mode')).length === 0, 'Chưa nhận: chỉ một bộ nút');
  // Khung "Khác…": đổi nơi làm rồi trang tự vẽ lại thì khung vẫn mở, giữ nơi đã chọn và chữ đang ghi
  await pg.click('[data-act="vp-quick"][data-id="khac"]'); await pg.waitForSelector('#vp_note'); await pg.waitForTimeout(200);
  await pg.fill('#vp_note', 'Đang ghi dở'); await pg.check('input[name=vp_mode][value=office]'); await pg.evaluate(() => render());
  ok(await pg.isVisible('.vp-mode') && await pg.isChecked('input[name=vp_mode][value=office]').catch(() => false), 'Đổi nơi làm rồi vẽ lại: khung "Khác" bị đóng');
  ok(!(await pg.isVisible('#vp_note')) && await pg.inputValue('#vp_note').catch(() => '') === 'Đang ghi dở', 'Vẽ lại làm mất chữ đang ghi');
  await pg.reload(); await pg.waitForSelector('#vp_quick', { timeout: 20000 });
  await pg.click('[data-act="vp-quick"][data-id="office"]'); await pg.waitForSelector('.vp-done', { timeout: 10000 });
  await pg.waitForFunction(d => { const e = document.querySelector('.db-cd.now'); return e && /ok|late/.test(e.className); }, day, { timeout: 10000 }).catch(() => ok(false, 'Nhận xong lịch không cập nhật ô hôm nay'));
  await shot('da-nhan');
  const txt = await pg.innerText('.vp-page');
  for (const w of ['Chúc ngày', 'Đề xuất gần đây', 'KPI', 'Bật nhắc', 'ngày đúng giờ liên tiếp']) ok(!txt.includes(w), 'Còn nội dung thừa: ' + w);
  ok(!(await pg.$('#vp_clock')), 'Còn đồng hồ'); ok(/ngày đã nhận/.test(txt) && /phép/.test(txt), 'Thiếu dòng số tháng');
  // 3) Lịch sử mở ra, vẽ lại vẫn mở; đổi tháng thì hiện bảng của tháng đó
  ok(!(await pg.isVisible('.vp-hist table')), 'Lịch sử phải đóng sẵn'); await pg.click('.vp-hist summary'); await pg.waitForTimeout(200);
  await pg.evaluate(() => render()); ok(await pg.isVisible('.vp-hist table'), 'Vẽ lại làm đóng lịch sử'); await shot('mo-lich-su');
  await pg.selectOption('.month-sel', { index: 2 }); await pg.waitForTimeout(1200);
  ok(!(await pg.$('.db-vpcal .db-cal')) && await pg.isVisible('.vp-hist'), 'Tháng khác: chỉ hiện bảng');
  // 4) Đề xuất chờ duyệt có lối tắt; điện thoại không tràn ngang
  await send('dx-cho', { type: 'Khác', title: 'Chờ duyệt', fromAt: day + 'T08:00:00+07:00', toAt: day + 'T09:00:00+07:00' });
  await pg.setViewportSize({ width: 390, height: 844 }); await pg.reload(); await pg.waitForSelector('.vp-done', { timeout: 20000 }); await pg.waitForTimeout(1200);
  ok((await pg.innerText('.vp-page .head')).includes('1 đề xuất chờ duyệt'), 'Thiếu lối tắt đề xuất chờ duyệt');
  ok(!(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'Tràn ngang trên điện thoại'); await shot('dien-thoai');
  // 5) Ngày nghỉ: một dòng, không nút nhận
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, word: 'Nhận nhiệm vụ', workdays: [], holidays: [day + ' Nghỉ thử'] } }));
  const pa = await cA.newPage(); pa.on('pageerror', e => errs.push('PAGEERR(A) ' + e.message)); await pa.goto(BASE + '/#van-phong'); await pa.waitForSelector('.vp-now.off', { timeout: 20000 }).catch(() => ok(false, 'Ngày nghỉ thiếu dòng báo nghỉ'));
  ok(!(await pa.$('.vp-page [data-act="vp-quick"]')), 'Ngày nghỉ không được có nút nhận'); if (SHOT) await pa.screenshot({ path: path.join(SHOT, 'ngay-nghi.png') });
  await b.close();
  if (errs.length) { console.log('v110-nhan-nv-gon: LỖI\n- ' + errs.join('\n- ')); process.exit(1); }
  console.log('v110-nhan-nv-gon: ĐẠT');
})().catch(e => { console.error(e, errs); process.exit(1); });
