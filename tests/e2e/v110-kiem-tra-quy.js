// Kiểm thử bản 1.10.49: đề xuất chi tiền phải đủ quỹ; đề xuất Nhập quỹ (Giám đốc duyệt, người giữ quỹ ghi nhập); đề xuất bị trả lại sửa và gửi lại được.
// node tests/e2e/v110-kiem-tra-quy.js [BASE] — cần CSDL trống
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
  const st0 = await J(r.get(BASE + '/api/vp/luong-settings', { headers: H }));
  await J(r.put(BASE + '/api/vp/luong-settings', { headers: H, data: { ...st0, fundCheck: true } }));
  await J(r.put(BASE + '/api/vp/quy/q-cty', { headers: H, data: { name: 'Quỹ công ty' } }));
  const msg = async x => { const t = await x.text(); try { const j = JSON.parse(t); return typeof j === 'string' ? j : (j.error || j.message || j.title || t); } catch (_) { return t; } };
  const put = (q, id, data) => q.put(BASE + '/api/vp/requests/' + id, { headers: H, data });
  const dec = (q, id, action, note) => q.post(BASE + '/api/vp/requests/' + id + '/decide', { headers: H, data: { action, note } });
  const t1 = 'dx-t1-' + Date.now();
  let x = await put(qb, t1, { type: 'Thanh toán', title: 'Mua mực in', amount: 500000, reason: 'Mực in' });
  { const tx = await msg(x); ok(x.status() === 400 && /Cần đề xuất "Nhập quỹ"/.test(tx), tx + ' | Quỹ trống: đề xuất thanh toán phải bị chặn, dẫn sang nhập quỹ: ' + x.status()); }
  const room = await J(qb.get(BASE + '/api/vp/quy/con-dung', { headers: H }));
  ok(room.applies && room.available === 0 && room.fundId === 'q-cty', 'Quỹ còn dùng được phải là 0 ở Quỹ công ty: ' + JSON.stringify(room));
  ok((await put(qb, 'dx-xx-' + Date.now(), { type: 'Xăng xe', amount: 60000, hours: 30, reason: 'Đi khách hàng' })).status() === 200, 'Xăng xe trả qua lương không cần quỹ');
  const nq = 'dx-nq-' + Date.now();
  await J(put(qb, nq, { type: 'Nhập quỹ', title: 'Nhập quỹ để chi mực in', amount: 800000, reason: 'Quỹ hết tiền' }));
  ok((await dec(qa, nq, 'approve')).status() === 403, 'Nhập quỹ chỉ Giám đốc duyệt, trưởng phòng không duyệt được');
  await J(dec(r, nq, 'approve'));
  let d = await J(r.get(BASE + '/api/vp/quy', { headers: H }));
  const pn = d.pending.find(p => p.id === nq);
  ok(pn && pn.type === 'Nhập quỹ' && pn.funds.includes('q-cty'), 'Nhập quỹ đã duyệt phải chờ ghi ở Sổ quỹ');
  await J(r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'thu', amount: 800000, requestId: nq } }));
  ok((await r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'thu', amount: 800000, requestId: nq } })).status() === 409, 'Ghi nhập lại lần hai phải báo lỗi');
  d = await J(r.get(BASE + '/api/vp/quy', { headers: H }));
  ok(d.funds[0].balance === 800000 && !d.pending.some(p => p.id === nq), 'Sau ghi nhập: quỹ 800.000, hết chờ: ' + d.funds[0].balance);
  await J(put(qb, t1, { type: 'Thanh toán', title: 'Mua mực in', amount: 500000, reason: 'Mực in' }));
  const t2 = 'dx-t2-' + Date.now();
  await J(put(qb, t2, { type: 'Thanh toán', title: 'Mua giấy', amount: 400000, reason: 'Giấy in' }));
  await J(dec(qa, t1, 'approve'));
  x = await dec(qa, t2, 'approve');
  { const tx = await msg(x); ok(x.status() === 400 && /còn dùng được 300\.000/.test(tx), tx + ' | ' + 'Duyệt vượt số quỹ còn dùng được (800k - 500k đã duyệt) phải bị chặn: ' + x.status()); }
  ok((await put(qb, 'dx-t3-' + Date.now(), { type: 'Tạm ứng', title: 'Ứng đi công tác', amount: 400000, reason: 'x' })).status() === 400, 'Tạm ứng vượt quỹ còn dùng được phải bị chặn');
  await J(dec(qa, t2, 'reject', 'Quỹ không đủ, giảm còn 300.000'));
  await J(put(qb, t2, { type: 'Thanh toán', title: 'Mua giấy', amount: 300000, reason: 'Giấy in, giảm theo góp ý' }));
  const mine = await J(qb.get(BASE + '/api/vp/requests?scope=mine', { headers: H }));
  const r2 = mine.find(z => z.id === t2) || {};
  ok(r2.status === 'Chờ duyệt' && /^Lần trước không duyệt/.test(r2.decisionNote || ''), 'Đề xuất bị trả lại sửa và gửi lại được, giữ lý do lần trước: ' + JSON.stringify([r2.status, r2.decisionNote]));
  await J(dec(qa, t2, 'approve'));
  // xóa dòng sổ quỹ: người giữ quỹ tự xóa dòng ghi trong ngày; xóa dòng người khác phải ghi lý do; dòng đã xóa vẫn xem được; tháng cũ khóa
  await J(r.put(BASE + '/api/vp/quy/q-cty', { headers: H, data: { name: 'Quỹ công ty', keeperUserId: A.userId } }));
  ok((await qa.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'thu', amount: 10000, content: 'Tự nhập quỹ' } })).status() === 400, 'Người giữ quỹ không tự ghi thu, phải qua đề xuất Nhập quỹ');
  const e1 = await J(qa.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'chi', amount: 10000, content: 'Ghi nhầm' } }));
  ok((await qa.delete(BASE + '/api/vp/quy/dong/' + e1.id, { headers: H })).status() === 200, 'Người giữ quỹ tự xóa được dòng mình ghi hôm nay');
  const e2 = await J(qa.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'chi', amount: 20000, content: 'Mua nước uống' } }));
  ok((await r.delete(BASE + '/api/vp/quy/dong/' + e2.id, { headers: H })).status() === 400, 'Xóa dòng người khác ghi phải bắt ghi lý do');
  ok((await r.delete(BASE + '/api/vp/quy/dong/' + e2.id + '?ly-do=' + encodeURIComponent('Trùng dòng'), { headers: H })).status() === 200, 'Giám đốc xóa được khi ghi lý do');
  const bk = await J(r.get(BASE + '/api/vp/quy/q-cty/so', { headers: H }));
  ok((bk.deleted || []).some(z => z.id === e2.id && z.reason === 'Trùng dòng') && (bk.deleted || []).some(z => z.id === e1.id), 'Dòng đã xóa phải còn xem được kèm lý do: ' + JSON.stringify(bk.deleted));
  const cutR = await J(r.post(BASE + '/api/vp/quy/q-cty/chot-so', { headers: H, data: {} }));
  const bk2 = await J(r.get(BASE + '/api/vp/quy/q-cty/so', { headers: H }));
  d = await J(r.get(BASE + '/api/vp/quy', { headers: H }));
  const fq = d.funds.find(z => z.id === 'q-cty');
  ok(bk2.rows.length === 0 && bk2.before.length > 0 && bk2.open === cutR.balance && fq.inMonth === 0 && fq.outMonth === 0 && fq.balance === cutR.balance, 'Chốt sổ: số trong tháng về 0, tồn giữ nguyên, dòng cũ vẫn tra cứu: ' + JSON.stringify([bk2.rows.length, bk2.before.length, bk2.open, cutR.balance, fq.inMonth, fq.outMonth, fq.balance]));
  ok((await r.delete(BASE + '/api/vp/quy/dong/' + bk2.before[0].id + '?ly-do=x', { headers: H })).status() === 409, 'Dòng trước mốc chốt không xóa được');
  const old2 = new Date(Date.now() + 7 * 3600e3); old2.setUTCDate(1); old2.setUTCMonth(old2.getUTCMonth() - 2);
  ok((await r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'thu', amount: 5000, content: 'Ghi lùi', date: old2.toISOString().slice(0, 10) } })).status() === 400, 'Sổ tháng cũ đã khóa: không ghi lùi được');
  // giao diện: hộp đề xuất thanh toán hiện số quỹ còn dùng được
  const pb = await cB.newPage(); pb.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await pb.goto(BASE + '/#de-xuat'); await pb.waitForTimeout(3000);
  await pb.evaluate(() => ACT['vp-req-form']('Thanh toán')); await pb.waitForTimeout(1500);
  const hint = await pb.evaluate(() => (document.querySelector('.modal, .mform, dialog') || document.body).innerText);
  ok(/còn dùng được/.test(hint), 'Hộp đề xuất thanh toán phải hiện số quỹ còn dùng được');
  await b.close();
  if (errs.length) { console.log('v110-kiem-tra-quy: LỖI - ' + errs.join(' | ')); process.exit(1); }
  console.log('v110-kiem-tra-quy: ĐẠT');
})().catch(e => { console.log('v110-kiem-tra-quy: LỖI ' + e.message); process.exit(1); });
