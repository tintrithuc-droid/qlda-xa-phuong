// Kiểm thử bản 1.10.44: Sổ quỹ (nhập quỹ trước rồi mới chi, chi theo đề xuất, hoàn ứng, ai còn nợ); ứng lương là xuất quỹ, không trừ lương.
// node tests/e2e/v110-so-quy.js [BASE] — cần CSDL trống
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
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, word: 'Nhận nhiệm vụ', workdays: [...(vs.workdays || []), vnDay() + ' Ngày kiểm thử'] } }));
  const emps = await J(r.get(BASE + '/api/vp/employees', { headers: H }));
  const A = emps.find(e => e.name === 'Nguyễn Văn A'), B = emps.find(e => e.name === 'Trần Thị B');
  await J(r.post(BASE + '/api/users/' + A.userId + '/reset-password', { headers: H, data: { password: 'TriThuc2026x' } }));
  await J(r.post(BASE + '/api/users/' + B.userId + '/reset-password', { headers: H, data: { password: 'TriThuc2026x' } }));
  const login = async (u) => { const cx = await b.newContext({ locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 1440, height: 900 } }); const q = cx.request;
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'TriThuc2026x' } });
    await q.post(BASE + '/api/auth/change-password', { headers: H, data: { old: 'TriThuc2026x', password: 'Nhanvien2026' } });
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'Nhanvien2026' } }); return cx; };
  const cA = await login('nva'), cB = await login('ttb'); const qa = cA.request, qb = cB.request;
  // nva là trưởng phòng, ttb nhân viên (e-work mẫu). Kế toán = quản trị (có quyền lương)
  const id = 'dx-quy-' + Date.now();
  const rq = await J(qb.put(BASE + '/api/vp/requests/' + id, { headers: H, data: { type: 'Ứng lương', amount: 40000000, reason: 'Ứng lương thử' } }));
  await J(qa.post(BASE + '/api/vp/requests/' + id + '/decide', { headers: H, data: { action: 'approve' } }));
  ok((await qb.put(BASE + '/api/vp/quy/q-cty', { headers: H, data: { name: 'Quỹ công ty' } })).status() === 403, 'Nhân viên không được lập quỹ');
  await J(r.put(BASE + '/api/vp/quy/q-cty', { headers: H, data: { name: 'Quỹ công ty' } }));
  let d = await J(r.get(BASE + '/api/vp/quy', { headers: H }));
  ok(d.pending.some(p => p.id === id), 'Ứng lương đã duyệt phải nằm ở Chờ chi');
  let x = await r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'chi', amount: 40000000, requestId: id } });
  ok(x.status() === 400 && /Nhập quỹ trước/.test((await x.json()).message), 'Quỹ trống phải chặn chi');
  await J(r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'thu', amount: 50000000, content: 'Công ty cấp quỹ' } }));
  await J(r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'chi', amount: 40000000, requestId: id } }));
  ok((await r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'chi', amount: 1, requestId: id } })).status() === 409, 'Chi hai lần một đề xuất');
  d = await J(r.get(BASE + '/api/vp/quy', { headers: H }));
  ok(d.funds[0].balance === 10000000 && d.debts.some(z => z.requestId === id && z.left === 40000000), 'Tồn quỹ / khoản đang ứng sai: ' + JSON.stringify(d.funds[0]));
  // ứng lương là xuất quỹ: không trừ vào lương
  const sl = await J(r.get(BASE + '/api/vp/luong?month=' + vnDay().slice(0, 7), { headers: H }));
  const rows = sl.rows || sl.slips || sl; const sb = Array.isArray(rows) ? rows.find(z => z.employeeId === B.id) : null;
  ok(sb && (sb.advance || 0) === 0, 'Ứng lương vẫn bị trừ vào lương: ' + JSON.stringify(sb && { a: sb.advance, n: sb.net }));
  ok((await r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'thu', amount: 45000000, requestId: id } })).status() === 400, 'Hoàn ứng quá số nợ phải chặn');
  await J(r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'thu', amount: 40000000, requestId: id } }));
  d = await J(r.get(BASE + '/api/vp/quy', { headers: H }));
  ok(d.debts.length === 0 && d.funds[0].balance === 50000000, 'Sau hoàn ứng: hết nợ, tồn 50 triệu');
  const mine = (await J(qb.get(BASE + '/api/vp/requests?scope=mine', { headers: H }))).find(z => z.id === id);
  ok(mine && mine.paidAt, 'Đề xuất phải ghi đã chi');
  // giao diện
  const p2 = await ctx.newPage(); p2.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p2.goto(BASE + '/#quy'); await p2.waitForSelector('.quy-card', { timeout: 20000 });
  ok((await p2.textContent('.quy-b')).includes('50.000.000'), 'Thẻ quỹ phải hiện tồn 50.000.000');
  await p2.waitForSelector('.quy-out', { timeout: 20000 }).catch(() => {}); await p2.waitForTimeout(500);
  ok((await p2.$$('.quy-in')).length === 2 && (await p2.$$('.quy-out')).length === 1, 'Sổ quỹ phải có 2 dòng thu, 1 dòng chi');
  await b.close();
  if (errs.length) { console.log('v110-so-quy: LỖI\n- ' + errs.join('\n- ')); process.exit(1); }
  console.log('v110-so-quy: ĐẠT');
})().catch(e => { console.error(e); process.exit(1); });
