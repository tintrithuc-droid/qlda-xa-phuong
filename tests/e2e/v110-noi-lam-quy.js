// Kiểm thử bản 1.10.46: nhận nhiệm vụ ngoài công ty cần đề xuất đã duyệt; công tác duyệt muộn tự đổi nơi làm; chốt sổ quỹ (đã chi trước), xăng xe trả qua lương không nằm ở Chờ chi.
// node tests/e2e/v110-noi-lam-quy.js [BASE] — cần CSDL trống
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.argv[2] || 'http://127.0.0.1:5080';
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
  const b = await chromium.launch();
  const ctx = await b.newContext({ locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#setup', { timeout: 15000 });
  await p.fill('#su_name', 'Quản Trị'); await p.fill('#su_pw', PW); await p.fill('#su_pw2', PW); await p.click('#setup button[type=submit]');
  await p.waitForSelector('#mfa .qr svg', { timeout: 30000 }); const secret = await p.evaluate(() => S.mfaStep.secret);
  await p.fill('#mf_code', totp(secret)); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#mfa .rcodes');
  await p.check('#rc_ok'); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#app', { timeout: 30000 });
  const r = p.request; const J = async x => { const y = await x; const t = await y.text(); if (!y.ok()) throw new Error(y.url() + ' ' + y.status() + ' ' + t.slice(0, 200)); return JSON.parse(t); };
  await r.post(BASE + '/api/vp/import-ework', { headers: H, multipart: { file: { name: 'ework.json', mimeType: 'application/json', buffer: fs.readFileSync(path.join(__dirname, '../fixtures/ework_mau.json')) } } });
  const vs = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, placeNeedsRequest: true, word: 'Nhận nhiệm vụ', workdays: [...(vs.workdays || []), vnDay() + ' Ngày kiểm thử'] } }));
  const emps = await J(r.get(BASE + '/api/vp/employees', { headers: H }));
  const A = emps.find(e => e.name === 'Nguyễn Văn A'), B = emps.find(e => e.name === 'Trần Thị B');
  await J(r.post(BASE + '/api/users/' + A.userId + '/reset-password', { headers: H, data: { password: 'TriThuc2026x' } }));
  await J(r.post(BASE + '/api/users/' + B.userId + '/reset-password', { headers: H, data: { password: 'TriThuc2026x' } }));
  const login = async (u) => { const cx = await b.newContext({ locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 1440, height: 900 } }); const q = cx.request;
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'TriThuc2026x' } });
    await q.post(BASE + '/api/auth/change-password', { headers: H, data: { old: 'TriThuc2026x', password: 'Nhanvien2026' } });
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'Nhanvien2026' } }); return cx; };
  const cA = await login('nva'), cB = await login('ttb'); const qa = cA.request, qb = cB.request;
  const day = vnDay();
  let st = await J(qb.get(BASE + '/api/vp/state', { headers: H }));
  ok(st.day.placeGate && st.day.placeGate.online.ok === false && st.day.placeGate.congtac.ok === false, 'Chưa có đề xuất: online/công tác phải bị khóa ' + JSON.stringify(st.day.placeGate));
  let x = await qb.post(BASE + '/api/vp/check', { headers: H, data: { kind: 'in', mode: 'online' } });
  ok(x.status() === 400 && /chưa có đề xuất làm việc online/.test((await x.json()).message || ''), 'Online không có đề xuất phải bị chặn');
  const ct = 'dx-ct-' + Date.now();
  await J(qb.put(BASE + '/api/vp/requests/' + ct, { headers: H, data: { type: 'Công tác', fromAt: day + 'T00:00:00+07:00', toAt: day + 'T23:59:00+07:00', days: 1, place: 'Đồng Nai', reason: 'Triển khai' } }));
  x = await qb.post(BASE + '/api/vp/check', { headers: H, data: { kind: 'in', mode: 'congtac', place: 'Đồng Nai' } });
  ok(x.status() === 400 && /đang chờ duyệt/.test((await x.json()).message || ''), 'Công tác chờ duyệt phải báo đang chờ duyệt');
  // UI: nút mờ
  const pg = await cB.newPage(); pg.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await pg.goto(BASE + '/#van-phong'); await pg.waitForTimeout(2500);
  ok((await pg.$$('.place-lock')).length >= 2, 'Nút online/công tác phải hiện mờ "Cần đề xuất đã duyệt"');
  await pg.close();
  await J(qb.post(BASE + '/api/vp/check', { headers: H, data: { kind: 'in', mode: 'office' } }));
  await J(qa.post(BASE + '/api/vp/requests/' + ct + '/decide', { headers: H, data: { action: 'approve' } }));
  const att = await J(r.get(BASE + '/api/vp/today?date=' + day, { headers: H }));
  const rowB = (att.rows || att).find ? (att.rows || att).find(z => z.employeeId === B.id) : null;
  ok(rowB && rowB.place === 'Công tác', 'Duyệt công tác sau khi đã nhận "Ở công ty" phải đổi sang Công tác: ' + JSON.stringify(rowB));
  // Sổ quỹ: xăng xe trả qua lương không chờ chi; chốt sổ đã chi trước
  const xx = 'dx-xx-' + Date.now(), tt = 'dx-tt-' + Date.now();
  await J(qb.put(BASE + '/api/vp/requests/' + xx, { headers: H, data: { type: 'Xăng xe', amount: 120000, hours: 30, reason: 'Đi khách hàng' } }));
  await J(qb.put(BASE + '/api/vp/requests/' + tt, { headers: H, data: { type: 'Thanh toán', amount: 350000, reason: 'Mua mực in' } }));
  for (const i of [xx, tt]) await J(qa.post(BASE + '/api/vp/requests/' + i + '/decide', { headers: H, data: { action: 'approve' } }));
  await J(r.put(BASE + '/api/vp/quy/q-cty', { headers: H, data: { name: 'Quỹ công ty' } }));
  let d = await J(r.get(BASE + '/api/vp/quy', { headers: H }));
  ok(!d.pending.some(p => p.id === xx), 'Xăng xe đưa vào lương không được nằm ở Chờ chi');
  ok(d.pending.some(p => p.id === tt), 'Thanh toán đã duyệt phải nằm ở Chờ chi');
  ok((await qb.post(BASE + '/api/vp/quy/q-cty/da-chi-truoc', { headers: H, data: { ids: [tt] } })).status() === 403, 'Nhân viên không giữ quỹ không được chốt sổ');
  const pre = await J(r.post(BASE + '/api/vp/quy/q-cty/da-chi-truoc', { headers: H, data: { ids: [tt] } }));
  ok(pre.n === 1, 'Chốt sổ phải ghi 1 khoản');
  d = await J(r.get(BASE + '/api/vp/quy', { headers: H }));
  ok(!d.pending.some(p => p.id === tt) && d.funds[0].balance === 0, 'Sau chốt sổ: hết chờ chi, quỹ không bị trừ');
  ok((await r.post(BASE + '/api/vp/quy/q-cty/da-chi-truoc', { headers: H, data: { ids: [tt] } })).status() === 409, 'Chốt sổ lại khoản đã chi phải báo lỗi');
  const mine = await J(qb.get(BASE + '/api/vp/requests?scope=mine', { headers: H }));
  ok((mine.find(z => z.id === tt) || {}).paidAt, 'Đề xuất thanh toán phải có ngày đã chi');
  await b.close();
  if (errs.length) { console.log('v110-noi-lam-quy: LỖI - ' + errs.join(' | ')); process.exit(1); }
  console.log('v110-noi-lam-quy: ĐẠT');
})().catch(e => { console.log('v110-noi-lam-quy: LỖI ' + e.message); process.exit(1); });
