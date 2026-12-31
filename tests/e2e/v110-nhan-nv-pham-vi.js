// Nhận nhiệm vụ (31/12/2026): Ở công ty phải trong phạm vi (định vị trong bán kính hoặc mạng công ty), Đi công tác phải nhập địa điểm; nơi khác không lấy vị trí.
// node tests/e2e/v110-nhan-nv-pham-vi.js [BASE] [thư mục ảnh] — cần CSDL trống
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.argv[2] || 'http://127.0.0.1:5080', SHOT = process.argv[3];
const PW = 'Admin2026', H = { 'X-QLDA': '1' };
const PL = [{ name: 'Văn phòng 1', lat: 10.03, lng: 105.77, radius: 100 }, { name: 'Văn phòng 2', lat: 10.78, lng: 106.69, radius: 100 }];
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
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, placeNeedsRequest: true, todayPublic: true, officeInRange: true, ips: [], places: PL, dailyTasks: false, word: 'Nhận nhiệm vụ', workdays: month.map(d => d + ' Ngày kiểm thử') } }));
  const emps = await J(r.get(BASE + '/api/vp/employees', { headers: H }));
  const A = emps.find(e => e.name === 'Nguyễn Văn A'), B = emps.find(e => e.name === 'Trần Thị B');
  const login = async (u, id) => { await J(r.post(BASE + '/api/users/' + id + '/reset-password', { headers: H, data: { password: 'TriThuc2026x' } }));
    const cx = await b.newContext(opt), q = cx.request;
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'TriThuc2026x' } });
    await q.post(BASE + '/api/auth/change-password', { headers: H, data: { old: 'TriThuc2026x', password: 'Nhanvien2026' } });
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'Nhanvien2026' } }); return cx; };
  const cA = await login('nva', A.userId), cB = await login('ttb', B.userId), qa = cA.request, qb = cB.request;
  const check = (q, data) => q.post(BASE + '/api/vp/check', { headers: H, data: { kind: 'in', ...data } });
  const no = async (q, data, re, m) => { const x = await check(q, data), t = (await x.json()).message || ''; ok(x.status() === 400 && re.test(t), m + ': ' + x.status() + ' ' + t); };
  // 1) Máy chủ: thiếu vị trí, ngoài bán kính, đứng giữa hai điểm đều bị chặn; công tác thiếu địa điểm bị chặn
  await no(qa, { mode: 'office' }, /^Chưa lấy được vị trí\. Bật định vị, cho phép trình duyệt dùng vị trí rồi bấm lại\. /, 'Không có vị trí');
  await no(qa, { mode: 'office', lat: 10.0312, lng: 105.77 }, /^Bạn đang ở ngoài phạm vi chấm công\. Cách Văn phòng 1 13\d m, cho phép 100 m\./, 'Cách 133 m');
  await no(qa, { mode: 'office', lat: 10.4, lng: 106.2 }, /^Bạn đang ở ngoài phạm vi chấm công\. .*km, cho phép/, 'Cách xa');
  await no(qa, { mode: 'office', lat: 10.0312, lng: 105.77, accuracy: 900 }, /sai số 900 m/, 'Định vị kém');
  await no(qb, { mode: 'congtac', place: '  ' }, /nhập địa điểm công tác/, 'Công tác thiếu địa điểm');
  const bad = await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, officeInRange: true, places: [], ips: [] } }); ok(bad.status() === 400, 'Bật phạm vi mà không khai địa điểm phải báo lỗi');
  // 2) Đề xuất công tác được duyệt: địa điểm điền sẵn, để trống thì không cho, sửa được
  await J(qb.put(BASE + '/api/vp/requests/dx-ct', { headers: H, data: { type: 'Công tác', fromAt: day + 'T00:00:00+07:00', toAt: day + 'T23:59:00+07:00', days: 1, place: 'UBND xã A', reason: 'Triển khai' } }));
  const code = (await J(qa.post(BASE + '/api/vp/requests/dx-ct/decide', { headers: H, data: { action: 'approve' } }))).code;
  const open = async (cx, w) => { const g = await cx.newPage(); await g.setViewportSize(w || { width: 1440, height: 900 }); g.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    await g.goto(BASE + '/#van-phong'); await g.waitForSelector('#vp_quick', { timeout: 20000 }); return g; };
  const shot = async (g, n) => { if (SHOT) { await g.waitForTimeout(500); await g.screenshot({ path: path.join(SHOT, n + '.png') }); } };
  const mob = { width: 390, height: 844 };
  let g = await open(cB); await g.evaluate(() => UI.set('style', 'tech')); await g.waitForTimeout(600); await shot(g, 'chua-nhan');
  await g.click('#vp_quick [data-id="congtac"]'); await g.waitForSelector('#vp_place'); await g.waitForTimeout(200);
  ok(await g.inputValue('#vp_place') === 'UBND xã A', 'Chưa điền sẵn địa điểm theo đề xuất'); ok(!(await g.isVisible('#vp_note')), 'Công tác không hiện ô nội dung của Khác'); await shot(g, 'cong-tac');
  await g.setViewportSize(mob); await shot(g, 'cong-tac-dien-thoai'); ok(!(await g.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'Tràn ngang'); await g.setViewportSize({ width: 1440, height: 900 });
  await g.fill('#vp_place', ''); await g.click('[data-act="vp-check"]'); await g.waitForTimeout(500); ok(!(await g.$('.vp-done')), 'Để trống địa điểm vẫn nhận được');
  await g.fill('#vp_place', 'Sở B <b>'); await g.evaluate(() => render()); ok(await g.inputValue('#vp_place') === 'Sở B <b>', 'Vẽ lại làm mất địa điểm đang gõ');
  await g.click('[data-act="vp-check"]'); await g.waitForSelector('.vp-done', { timeout: 10000 }); ok((await g.innerText('.vp-done')).includes('Sở B <b> · Theo đề xuất ' + (code || '')), 'Nhận xong chưa hiện địa điểm: ' + await g.innerText('.vp-done')); await shot(g, 'cong-tac-da-nhan');
  const row = (await J(qa.get(BASE + '/api/vp/today?date=' + day, { headers: H }))).rows.find(z => z.employeeId === B.id); ok(row.tripPlace === 'Sở B <b>', 'Bảng Ai ở đâu thiếu địa điểm: ' + JSON.stringify(row));
  await g.goto(BASE + '/#ai-o-dau'); await g.waitForFunction(() => document.body.innerText.includes('Sở B <b>'), null, { timeout: 10000 }).catch(() => ok(false, 'Trang Ai ở đâu không hiện địa điểm')); await shot(g, 'ai-o-dau');
  // 3) Giao diện Ở công ty: chặn định vị, đứng xa thì báo; trong 100 m thì nhận, không lưu tọa độ
  g = await open(cA); await g.evaluate(() => UI.set('style', 'tech')); const toastHas = t => g.waitForFunction(x => document.body.innerText.includes(x), t, { timeout: 15000 }).catch(() => ok(false, 'Thiếu thông báo: ' + t));
  await g.click('#vp_quick [data-id="office"]'); await toastHas('Chưa lấy được vị trí');
  await cA.grantPermissions(['geolocation'], { origin: BASE }); await cA.setGeolocation({ latitude: 10.05, longitude: 105.77, accuracy: 10 });
  await g.reload(); await g.waitForSelector('#vp_quick'); await g.click('#vp_quick [data-id="office"]'); await toastHas('Bạn đang ở ngoài phạm vi chấm công'); await shot(g, 'ngoai-pham-vi');
  await g.setViewportSize(mob); await g.reload(); await g.waitForSelector('#vp_quick'); await g.click('#vp_quick [data-id="office"]'); await toastHas('Bạn đang ở ngoài phạm vi chấm công'); await shot(g, 'ngoai-pham-vi-dien-thoai'); await g.setViewportSize({ width: 1440, height: 900 });
  // trang mở sẵn từ lúc chưa bật kiểm phạm vi: vẫn phải lấy vị trí, báo đúng là ở ngoài phạm vi chứ không báo thiếu định vị
  const rs = d => J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, placeNeedsRequest: true, todayPublic: true, places: PL, ips: [], dailyTasks: false, word: 'Nhận nhiệm vụ', workdays: month.map(x => x + ' Ngày kiểm thử'), ...d } }));
  await rs({ officeInRange: false }); await g.reload(); await g.waitForSelector('#vp_quick'); await g.waitForTimeout(500); await rs({ officeInRange: true });
  await g.click('#vp_quick [data-id="office"]'); await toastHas('Bạn đang ở ngoài phạm vi chấm công');
  await cA.setGeolocation({ latitude: 10.7805, longitude: 106.69, accuracy: 10 }); await g.reload(); await g.waitForSelector('#vp_quick'); await g.click('#vp_quick [data-id="office"]'); await g.waitForSelector('.vp-done', { timeout: 15000 }); await shot(g, 'o-cong-ty-da-nhan');
  const a = (await J(qa.get(BASE + '/api/vp/state', { headers: H }))).attendance; ok(a.site === 'Văn phòng 2' && a.inLat == null && a.inLng == null, 'Lượt nhận ở công ty sai: ' + JSON.stringify(a));
  // 4) Mạng công ty: không cần định vị; tắt thiết lập thì như cũ
  const put = d => J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, dailyTasks: false, ...d } }));
  await put({ officeInRange: true, places: PL, ips: ['127.0.0.1', '::1'] }); let s2 = await J(qb.get(BASE + '/api/vp/state', { headers: H })); ok(s2.day.ipInside === true && s2.settings.officeInRange === true, 'Chưa nhận ra mạng công ty');
  await put({ officeInRange: false, places: PL }); s2 = await J(qb.get(BASE + '/api/vp/state', { headers: H })); ok(s2.settings.officeInRange === false, 'Tắt thiết lập vẫn kiểm');
  // 5) Thiết lập: bật ô thì hiện danh sách địa điểm, lưu được
  await p.goto(BASE + '/#diem-danh'); await p.evaluate(() => { UI.set('style', 'tech'); S.tab.dd = 'thiet-lap'; render(); }); await p.waitForSelector('#vs_officeInRange', { timeout: 15000 });
  ok(!(await p.isVisible('#vs_places')), 'Chưa bật thì ẩn địa điểm'); await p.check('#vs_officeInRange'); ok(await p.isVisible('#vs_places'), 'Bật thì phải hiện địa điểm'); await shot(p, 'thiet-lap');
  await p.click('[data-act="vp-set-save"]'); await p.waitForTimeout(1200); const sv = await J(r.get(BASE + '/api/vp/settings', { headers: H })); ok(sv.officeInRange === true && sv.places.length === 2 && sv.places[0].radius === 100, 'Lưu thiết lập sai');
  await b.close();
  if (errs.length) { console.log('v110-nhan-nv-pham-vi: LỖI\n- ' + errs.join('\n- ')); process.exit(1); }
  console.log('v110-nhan-nv-pham-vi: ĐẠT');
})().catch(e => { console.error(e, errs); process.exit(1); });
