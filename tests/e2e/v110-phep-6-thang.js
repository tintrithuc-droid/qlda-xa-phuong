// Kiểm thử bản 1.10.50: phép năm chỉ có khi đủ 6 tháng kể từ ngày nhận việc (anh Trí 28/12/2026).
// node tests/e2e/v110-phep-6-thang.js [BASE] — cần CSDL trống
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
  const vs2 = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs2, leaveMinMonths: 6, noLeaveWithoutAttendance: true } }));
  ok((await J(r.get(BASE + '/api/vp/settings', { headers: H }))).leaveMinMonths === 6, 'Lưu thiết lập giữ LeaveMinMonths');
  const setStart = async d => { const e = (await J(r.get(BASE + '/api/vp/employees', { headers: H }))).find(z => z.id === A.id); await J(r.put(BASE + '/api/vp/employees/' + A.id, { headers: H, data: { ...e, startDate: d, attendance: true } })); };
  const ym = vnDay().slice(0, 7);
  // vào làm 2 tháng trước: chưa đủ 6 tháng -> chưa có phép
  const d2 = new Date(Date.now() + 7 * 3600e3); d2.setUTCMonth(d2.getUTCMonth() - 2); const s2 = d2.toISOString().slice(0, 10);
  await setStart(s2);
  const cA = await login('nva'); const qa = cA.request;
  let st = await J(qa.get(BASE + '/api/vp/state', { headers: H }));
  ok(st.leave.total === 0 && st.leave.left === 0 && !!st.leave.from, 'Chưa đủ 6 tháng: phép 0, có ngày bắt đầu có phép: ' + JSON.stringify(st.leave));
  let pay = await J(r.get(BASE + '/api/vp/luong?month=' + ym, { headers: H }));
  let rowA = (pay.rows || pay.slips || pay).find?.(z => z.employeeId === A.id);
  if (rowA) ok(rowA.leaveTotal === 0, 'Bảng lương: phép được hưởng 0 khi chưa đủ 6 tháng: ' + rowA.leaveTotal);
  // giao diện: thẻ phép và form Nghỉ phép
  const pg = await cA.newPage(); pg.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await pg.goto(BASE + '/#van-phong'); await pg.waitForTimeout(2500);
  const txt = await pg.textContent('body');
  ok(/có phép từ/.test(txt), 'Thẻ phép hiện "có phép từ …"');
  await pg.screenshot({ path: '/tmp/phep6-the.png' });
  // vào làm năm trước: đủ 6 tháng -> 12 ngày
  await setStart((Number(ym.slice(0, 4)) - 1) + '-01-01');
  st = await J(qa.get(BASE + '/api/vp/state', { headers: H }));
  ok(st.leave.total === 12 && !st.leave.from, 'Đủ 6 tháng: 12 ngày: ' + JSON.stringify(st.leave));
  // tiền phép chưa nghỉ T12 theo thực lĩnh (lương + phụ cấp − BH − thuế) ÷ công chuẩn
  if (ym.endsWith('-12')) {
    await J(r.put(BASE + '/api/vp/luong-ho-so/' + A.id, { headers: H, data: { baseSalary: 10000000, allowances: [{ name: 'Phụ cấp trách nhiệm', amount: 5000000, exempt: 0 }], noInsurance: false, flatTax: false } }));
    const ps0 = await J(r.get(BASE + '/api/vp/luong-settings', { headers: H }));
    const row = async basis => { await J(r.put(BASE + '/api/vp/luong-settings', { headers: H, data: { ...ps0, payUnusedLeave: true, unusedLeaveMinMonths: 6, unusedLeaveBasis: basis } }));
      const pj = await J(r.get(BASE + '/api/vp/luong?month=' + ym, { headers: H })); const arr = Array.isArray(pj) ? pj : (pj.rows || pj.slips || []); return arr.find(z => z.employeeId === A.id); };
    const a1 = await row('luong'), a3 = await row('thuc-linh');
    const std = a1.standard, days = a1.unusedLeave;
    ok(days === 12 && Math.abs(a1.unusedLeavePay - Math.round(10000000 / std * 12)) <= 1, 'Theo lương chính: ' + JSON.stringify([days, a1.unusedLeavePay, std]));
    const ins = a3.insurance; const expect = Math.round((15000000 - ins) / std * 12);
    ok(Math.abs(a3.unusedLeavePay - expect) <= 1 && a3.unusedLeaveDaily > 0, 'Theo thực lĩnh: ' + JSON.stringify([a3.unusedLeavePay, expect, ins, a3.unusedLeaveDaily]));
    ok(a3.net > a1.net, 'Thực lĩnh cao hơn sau khi đổi căn cứ');
    await J(r.put(BASE + '/api/vp/luong-settings', { headers: H, data: { ...ps0 } }));
  }
  // tắt quy tắc -> như cũ
  await setStart(s2);
  const vs3 = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs3, leaveMinMonths: 0 } }));
  st = await J(qa.get(BASE + '/api/vp/state', { headers: H }));
  ok(st.leave.total > 0, 'Không xét mốc thì vẫn tính theo tháng: ' + JSON.stringify(st.leave));
  await b.close();
  if (errs.length) { console.log('v110-phep-6-thang: LỖI\n' + errs.join('\n')); process.exit(1); }
  console.log('v110-phep-6-thang: ĐẠT'); process.exit(0);
})().catch(e => { console.log('v110-phep-6-thang: LỖI ' + e.message); process.exit(1); });
