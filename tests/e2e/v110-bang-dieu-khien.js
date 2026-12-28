// Kiểm thử bản 1.10.43: trang Hôm nay dạng bảng điều khiển (bước tiếp theo bấm làm ngay, vòng KPI, chuỗi ngày, lịch tháng, 7 ngày tới,
// việc từng người, sản phẩm theo dự án, duyệt tại chỗ, vinh danh), ô số bấm được thay hộp nhắc toàn chữ, Công việc mở đúng thẻ có việc.
// node tests/e2e/v110-bang-dieu-khien.js [BASE] — cần CSDL trống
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
  // nva là trưởng phòng (từ e-work mẫu): giao cho Trần Thị B một việc quá hạn, một việc hạn hôm nay, một việc 3 ngày nữa
  const mk = async (name, st, du) => (await J(qa.post(BASE + '/api/vp/viec', { headers: H, data: { name, assigneeUserId: B.userId, startDate: vnDay(st), due: vnDay(du), deliverable: 'Tệp ' + name } }))).id;
  const tOver = await mk('Việc quá hạn thử', -6, -2), tToday = await mk('Việc hạn hôm nay thử', -2, 0), tSoon = await mk('Việc 3 ngày nữa thử', -1, 3);

  // 1) Số liệu máy chủ cho nhân viên
  const d = await J(qb.get(BASE + '/api/vp/viec/bang-dieu-khien', { headers: H }));
  ok(d.me && d.me.overdue === 1 && d.me.dueToday === 1 && d.me.open.length === 3, 'Việc của tôi sai: ' + JSON.stringify(d.me).slice(0, 300));
  ok(d.me.open[0].id === tOver && d.me.open[0].overdue && d.me.open[0].canWork, 'Việc quá hạn phải đứng đầu, nộp được');
  ok(Array.isArray(d.cal) && d.cal.length >= 28 && d.cal.some(c => c.d === vnDay() && c.s === 'today'), 'Lịch tháng thiếu ngày hôm nay chưa nhận nhiệm vụ');
  ok(Array.isArray(d.grades) && d.grades.length > 0, 'Thiếu các mức xếp loại');
  ok(d.team == null, 'Nhân viên không có phần quản lý');
  // trưởng phòng: từng người, việc của B có 1 quá hạn
  const dm = await J(qa.get(BASE + '/api/vp/viec/bang-dieu-khien', { headers: H }));
  const pb = dm.team && dm.team.people.find(x => x.userId === B.userId);
  ok(pb && pb.open === 3 && pb.overdue === 1, 'Trưởng phòng: thanh của Trần Thị B sai: ' + JSON.stringify(dm.team).slice(0, 300));

  // 2) Giao diện nhân viên: chưa nhận nhiệm vụ thì bước tiếp theo là 4 nơi làm việc, bấm là nhận
  const pg = await cB.newPage(); pg.on('pageerror', e => errs.push('PAGEERR(B) ' + e.message));
  await pg.goto(BASE + '/#trang-chu'); await pg.waitForSelector('.db-hero', { timeout: 20000 });
  ok((await pg.$$('.db-hero .db-place')).length === 4, 'Bước tiếp theo phải có 4 nút nơi làm việc');
  await pg.click('.db-hero [data-act="vp-quick"][data-id="office"]'); await pg.waitForSelector('.db-hero.bad', { timeout: 15000 });
  ok((await pg.textContent('.db-hero.bad h2')).includes('Việc quá hạn thử'), 'Đã nhận nhiệm vụ: bước tiếp theo phải là việc quá hạn');
  ok(await pg.$('.db-hero [data-act="db-task"][data-id="done|' + tOver + '"]'), 'Thiếu nút Nộp sản phẩm ngay trên thẻ');
  ok(await pg.$('.db-stats .db-ring') && await pg.$('.db-cal'), 'Thiếu vòng KPI hoặc lịch tháng');
  ok((await pg.$$('.db-week .db-chip')).length === 3, 'Dải 7 ngày phải có 3 việc');
  // bấm Nộp sản phẩm trên thẻ: mở đúng hộp nộp
  await pg.click('.db-hero [data-act="db-task"][data-id="done|' + tOver + '"]'); await pg.waitForSelector('#ov:not([hidden]) form', { timeout: 10000 });
  ok((await pg.textContent('#ov')).includes('Việc quá hạn thử'), 'Hộp nộp sản phẩm không đúng việc');
  await pg.keyboard.press('Escape');
  // Công việc: thẻ "Việc của tôi" trống thì tự mở "Được giao"
  await pg.goto(BASE + '/#cong-viec'); await pg.waitForSelector('.tabs button.on', { timeout: 15000 }); await pg.waitForTimeout(800);
  ok((await pg.textContent('.tabs button.on')).includes('Được giao'), 'Công việc phải mở thẻ Được giao khi Việc của tôi trống');
  ok(await pg.$('.db-ncs.cv-remind .db-nc.bad'), 'Thiếu ô số việc quá hạn bấm được');

  // 3) Trưởng phòng: thanh từng người, bấm vào mở việc của người đó
  const pm = await cA.newPage(); pm.on('pageerror', e => errs.push('PAGEERR(A) ' + e.message));
  await pm.goto(BASE + '/#trang-chu'); await pm.waitForSelector('.db-people', { timeout: 20000 });
  ok((await pm.textContent('.db-people')).includes('Trần Thị B'), 'Thiếu thanh việc của Trần Thị B');
  await pm.click('.db-people [data-act="db-person"]'); await pm.waitForTimeout(1200);
  ok((await pm.evaluate(() => location.hash)) === '#cong-viec' && (await pm.evaluate(() => S.f.cvq)) === 'Trần Thị B', 'Bấm thanh người không mở việc của người đó');
  // điện thoại: không lỗi, bước tiếp theo vẫn hiện
  const mob = await b.newContext({ storageState: await cA.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pmo = await mob.newPage(); pmo.on('pageerror', e => errs.push('PAGEERR(mob) ' + e.message));
  await pmo.goto(BASE + '/#trang-chu'); await pmo.waitForSelector('.db-stats', { timeout: 20000 });
  ok(await pmo.$('.db-hero'), 'Điện thoại: thiếu thẻ bước tiếp theo');

  await b.close();
  if (errs.length) { console.log('v110-bang-dieu-khien: LỖI\n- ' + errs.join('\n- ')); process.exit(1); }
  console.log('v110-bang-dieu-khien: ĐẠT');
})().catch(e => { console.error(e); process.exit(1); });
