// Kiểm thử bản 1.10.54: thông báo quan trọng tự hiện ngay sau khi đăng nhập, đến khi bấm "Đã xem".
// node tests/e2e/v110-thong-bao-dang-nhap.js [BASE] [thư mục ảnh] — cần CSDL trống
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.argv[2] || 'http://127.0.0.1:5080', SHOT = process.argv[3];
const PW = 'Admin2026', NV = 'Nhanvien2026', H = { 'X-QLDA': '1' }, BOX = '#nt_welcome', TT = 'Thông báo nghỉ Tết Dương lịch 2027';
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
  const b = await chromium.launch(); const opt = { locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 1366, height: 860 } };
  const watch = (p, n) => p.on('pageerror', e => errs.push('PAGEERR(' + n + ') ' + e.message));
  const flag = cx => cx.addInitScript(() => { try { localStorage.setItem('tb-thu', '1'); } catch (e) {} });
  const ctx = await b.newContext(opt); await flag(ctx); const p = await ctx.newPage(); watch(p, 'QT');
  await p.goto(BASE + '/'); await p.waitForSelector('#setup', { timeout: 15000 });
  await p.fill('#su_name', 'Quản Trị'); await p.fill('#su_pw', PW); await p.fill('#su_pw2', PW); await p.click('#setup button[type=submit]');
  await p.waitForSelector('#mfa .qr svg', { timeout: 30000 }); const secret = await p.evaluate(() => S.mfaStep.secret);
  await p.fill('#mf_code', totp(secret)); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#mfa .rcodes');
  await p.check('#rc_ok'); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#app', { timeout: 30000 });
  const r = p.request; const J = async x => { const y = await x; const t = await y.text(); if (!y.ok()) throw new Error(y.url() + ' ' + y.status() + ' ' + t.slice(0, 200)); return JSON.parse(t); };
  const br = await J(r.get(BASE + '/api/branding')); await r.put(BASE + '/api/branding', { headers: H, data: { ...br, appName: 'e-work Tri Thức', orgShort: 'Công ty Tri Thức', style: 'tech', color: 'trithuc', sideBg: 'white' } });
  await r.post(BASE + '/api/vp/import-ework', { headers: H, multipart: { file: { name: 'ework.json', mimeType: 'application/json', buffer: fs.readFileSync(path.join(__dirname, '../fixtures/ework_mau.json')) } } });
  const emps = await J(r.get(BASE + '/api/vp/employees', { headers: H }));
  const setPw = async (u, name) => { const id = emps.find(e => e.name === name).userId;
    await J(r.post(BASE + '/api/users/' + id + '/reset-password', { headers: H, data: { password: 'TriThuc2026x' } }));
    const cx = await b.newContext(opt); await cx.request.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'TriThuc2026x' } });
    await cx.request.post(BASE + '/api/auth/change-password', { headers: H, data: { old: 'TriThuc2026x', password: NV } }); await cx.close(); };
  await setPw('nva', 'Nguyễn Văn A'); await setPw('ttb', 'Trần Thị B');
  const put = (id, d) => J(r.put(BASE + '/api/vp/notices/' + id, { headers: H, data: { deptIds: '', pinned: false, ...d } }));
  await put('tb-tet', { title: TT, important: true, pinned: true, body: 'Công ty thông báo lịch nghỉ Tết Dương lịch 2027 đến toàn thể anh chị em:\n\n- Thời gian nghỉ: 3 ngày, từ thứ Sáu 01/01/2027 đến hết Chủ nhật 03/01/2027. Trong đó thứ Sáu 01/01 là ngày nghỉ lễ hưởng nguyên lương, thứ Bảy 02/01 là thứ Bảy nghỉ theo lịch luân phiên.\n- Đi làm lại: thứ Hai 04/01/2027.\n- Những ngày nghỉ không cần nhận nhiệm vụ trên e-work.\n\nTrước khi nghỉ, anh chị em vui lòng hoàn thành hoặc cập nhật các việc đến hạn, tắt thiết bị điện và khóa cửa nơi làm việc.\n\nChúc anh chị em và gia đình năm mới 2027 nhiều sức khỏe, bình an và thành công!' });
  await put('tb-thuong', { title: 'Thông báo thường', important: false, body: 'x' });
  await put('tb-cu', { title: 'Thông báo hết hạn', important: true, body: 'x', expireOn: '2026-01-01' });

  const shot = async (pg, n) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await pg.waitForTimeout(500); await pg.screenshot({ path: path.join(SHOT, n + '.png') }); } };
  const signIn = async (pg, u) => { await pg.waitForSelector('#login', { timeout: 20000 }); await pg.fill('#lg_user', u); await pg.fill('#lg_pw', NV); await pg.click('#login button[type=submit]'); await pg.waitForSelector('#app', { timeout: 20000 }); };
  const shows = pg => pg.waitForSelector(BOX, { timeout: 6000 }).then(() => true, () => false);
  const quiet = async pg => { await pg.waitForTimeout(2500); return !(await pg.$(BOX)); };

  // Nhân viên: đăng nhập là thấy; "Để sau" thì lần đăng nhập sau hiện lại; "Đã xem" thì thôi
  const cx = await b.newContext(opt); await flag(cx); const pg = await cx.newPage(); watch(pg, 'NV');
  await pg.goto(BASE + '/'); await signIn(pg, 'ttb'); ok(await shows(pg), 'Nhân viên đăng nhập: thông báo tự hiện');
  const t = await pg.innerText(BOX).catch(() => ''); ok(t.includes(TT) && t.includes('Đi làm lại: thứ Hai 04/01/2027.'), 'Hiện đủ tiêu đề và nội dung');
  ok(!/Thông báo thường|hết hạn/.test(t), 'Không hiện thông báo thường, thông báo hết hạn');
  await shot(pg, '1-nhan-vien-may-tinh');
  await pg.click(BOX + ' footer [data-close]'); ok(!(await pg.$(BOX)), '"Để sau" đóng được hộp');
  await pg.evaluate(() => ACT.logout()); await pg.waitForSelector('#login'); await pg.fill('#lg_user', 'dang-go'); await pg.evaluate(() => onData()); await pg.waitForTimeout(300);
  ok(await pg.inputValue('#lg_user') === 'dang-go', 'Dữ liệu về trễ không xóa ô đang gõ ở trang đăng nhập');
  await signIn(pg, 'ttb'); ok(await shows(pg), 'Để sau, đăng xuất rồi đăng nhập lại: hiện lại');
  await pg.setViewportSize({ width: 390, height: 844 }); await shot(pg, '2-nhan-vien-dien-thoai');
  ok(await pg.evaluate(s => { const x = document.querySelector(s + ' [data-act="nt-welcome-ok"]').getBoundingClientRect(); const m = document.querySelector(s).getBoundingClientRect(); return x.top >= 0 && x.bottom <= innerHeight && m.left >= 0 && m.right <= innerWidth; }, BOX), 'Điện thoại: hộp và nút Đã xem nằm gọn trong màn hình');
  await pg.setViewportSize(opt.viewport);
  await Promise.all([pg.waitForResponse(x => /notices\/tb-tet\/read$/.test(x.url())), pg.click('[data-act="nt-welcome-ok"]')]);
  await pg.reload(); await pg.waitForSelector('#app'); ok(await quiet(pg), 'Đã xem rồi: mở lại không hiện nữa');
  const rd = await J(r.get(BASE + '/api/vp/notices/tb-tet/reads', { headers: H })); ok(!!rd.find(x => x.name === 'Trần Thị B').readAt, 'Người đăng thấy nhân viên đã xem'); ok(!rd.find(x => x.name === 'Nguyễn Văn A').readAt, 'Người chưa mở vẫn là chưa xem');

  // Hai thông báo cùng lúc gộp một hộp
  await put('tb-hai', { title: 'Thông báo thứ hai', important: true, body: 'Nội dung hai' });
  const cx2 = await b.newContext(opt); await flag(cx2); const pa = await cx2.newPage(); watch(pa, 'NV2');
  await pa.goto(BASE + '/'); await signIn(pa, 'nva'); await shows(pa); const t2 = await pa.innerText(BOX).catch(() => ''); ok(t2.includes(TT) && t2.includes('Thông báo thứ hai'), 'Nhiều thông báo gộp trong một hộp');
  await shot(pa, '3-hai-thong-bao');

  // Người đăng cũng thấy, bấm Đã xem thì thôi
  await p.reload(); await p.waitForSelector('#app'); ok(await shows(p), 'Người đăng cũng thấy thông báo mình vừa đăng');
  await p.click('[data-act="nt-welcome-ok"]'); await p.reload(); await p.waitForSelector('#app'); ok(await quiet(p), 'Người đăng bấm Đã xem: không hiện nữa');

  // Xong thông báo mới tới hướng dẫn theo vai trò
  await p.evaluate(() => { localStorage.setItem('hdsd-thu', '1'); localStorage.removeItem('tb-da-xem:' + S.user.id); });
  const gd = await p.evaluate(() => D('guides').some(g => (g.groups || []).includes(S.user.groupId)));
  if (gd) { await p.reload(); await shows(p); await p.click('[data-act="nt-welcome-ok"]'); ok(await p.waitForSelector('[data-act="guide-read"]', { timeout: 5000 }).then(() => true, () => false), 'Đóng thông báo thì tới hướng dẫn'); } else console.log('BỎ QUA hướng dẫn: nhóm quản trị chưa có hướng dẫn');
  await b.close(); console.log(errs.length ? 'KHÔNG ĐẠT ' + errs.length + '\n' + errs.join('\n') : 'ĐẠT TẤT CẢ'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
