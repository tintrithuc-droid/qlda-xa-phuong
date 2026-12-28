// Kiểm thử bản 1.10.51: Trang chủ 6 khối, menu gọn (đủ mục cũ), nút Trang chủ ở mọi trang, dòng việc tự chuyển người giữ giữa các khối,
// nhắc người đang giữ, đề xuất chi gắn dự án, ghi chú gom sau nút "?", đơn vị không bật thì như cũ.
// node tests/e2e/v110-trang-chu-khoi.js [BASE] [thư mục ảnh] — cần CSDL trống
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.argv[2] || 'http://127.0.0.1:5080', SHOT = process.argv[3] || '';
const PW = 'Admin2026', H = { 'X-QLDA': '1' };
const errs = []; const ok = (c, m) => { if (!c) { errs.push(m); console.log('  LỖI ' + m); } };
function totp(secret) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of secret) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = require('crypto').createHmac('sha1', key).update(msg).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const vnDay = (n = 0) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const VN = { locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' };
(async () => {
  if (SHOT) fs.mkdirSync(SHOT, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...VN, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push('PAGEERR(admin) ' + e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#setup', { timeout: 15000 });
  await p.fill('#su_name', 'Quản Trị'); await p.fill('#su_pw', PW); await p.fill('#su_pw2', PW); await p.click('#setup button[type=submit]');
  await p.waitForSelector('#mfa .qr svg', { timeout: 30000 }); const secret = await p.evaluate(() => S.mfaStep.secret);
  await p.fill('#mf_code', totp(secret)); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#mfa .rcodes');
  await p.check('#rc_ok'); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#app', { timeout: 30000 });
  const r = p.request; const J = async x => { const y = await x; const t = await y.text(); if (!y.ok()) throw new Error(y.url() + ' ' + y.status() + ' ' + t.slice(0, 200)); return JSON.parse(t); };

  // ---- dữ liệu: 4 vai trò, dự án, quỹ
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/ework_mau.json'), 'utf8').replace(/^\uFEFF/, '')), u2 = fx.users.find(u => u.Id === 'u2');
  fx.users.push({ ...u2, Id: 'u5', UserName: 'thuha', Email: 'ha@x.vn', FullName: 'Phạm Thu Hà', RoleName: 'KETOAN', PhongBan: 'pb-kd', TenChucVu: 'Kế toán' }, { ...u2, Id: 'u6', UserName: 'giamdoc', Email: 'gd@x.vn', FullName: 'Đỗ Minh Quang', RoleName: 'GIAMDOC', PhongBan: 'pb-kd', TenChucVu: 'Giám đốc' });
  await r.post(BASE + '/api/vp/import-ework', { headers: H, multipart: { file: { name: 'ework.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fx)) } } });
  const vs = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, todayPublic: true, word: 'Nhận nhiệm vụ', workdays: [...(vs.workdays || []), vnDay() + ' Ngày kiểm thử'] } }));
  const br = await J(r.get(BASE + '/api/branding'));
  ok(br.home === 'hom-nay', 'Mặc định phải là trang Hôm nay (đơn vị khác không đổi): ' + br.home);
  await J(r.put(BASE + '/api/branding', { headers: H, data: { ...br, field: 'cntt' } }));
  // chưa bật: menu và trang Hôm nay như cũ
  await p.reload(); await p.waitForSelector('#nav a'); await p.waitForTimeout(800);
  const cu = await p.$$eval('#nav a[href^="#"]', as => as.map(a => a.getAttribute('href').slice(1)).filter(Boolean));
  ok(cu.length > 15 && !cu.some(x => x.startsWith('k-')) && !(await p.$('.khb-back')), 'Chưa bật mà giao diện đã đổi');
  await J(r.put(BASE + '/api/branding', { headers: H, data: { ...br, appName: 'e-work Tri Thức', orgShort: 'Công ty Tri Thức', style: 'tech', color: 'trithuc', sideBg: 'white', field: 'cntt', home: 'khoi' } }));
  const emps = await J(r.get(BASE + '/api/vp/employees', { headers: H })), E = n => emps.find(e => e.name === n);
  const A = E('Nguyễn Văn A'), B = E('Trần Thị B'), K = E('Phạm Thu Hà'), G = E('Đỗ Minh Quang');
  for (const e of [A, B, K, G]) await J(r.post(BASE + '/api/users/' + e.userId + '/reset-password', { headers: H, data: { password: 'TriThuc2026x' } }));
  const login = async u => { const cx = await b.newContext({ ...VN, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), q = cx.request;
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'TriThuc2026x' } });
    await q.post(BASE + '/api/auth/change-password', { headers: H, data: { old: 'TriThuc2026x', password: 'Nhanvien2026' } });
    await J(q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'Nhanvien2026' } })); return cx; };
  const [cA, cB, cK, cG] = await Promise.all(['nva', 'ttb', 'thuha', 'giamdoc'].map(login));
  const [qa, qb, qk, qg] = [cA, cB, cK, cG].map(c => c.request);
  await J(r.put(BASE + '/api/data/projects/da-a', { headers: H, data: { name: 'Phần mềm quản lý văn bản tỉnh A', code: 'PM-A' } }));
  await J(r.put(BASE + '/api/data/projects/da-b', { headers: H, data: { name: 'Số hóa hồ sơ địa chính xã B', code: 'SH-B' } }));
  const ls = await J(r.get(BASE + '/api/vp/luong-settings', { headers: H }));
  await J(r.put(BASE + '/api/vp/luong-settings', { headers: H, data: { ...ls, fundCheck: false } }));
  await J(r.put(BASE + '/api/vp/quy/q-cty', { headers: H, data: { name: 'Quỹ công ty', keeperUserId: K.userId } }));
  await J(r.post(BASE + '/api/vp/quy/q-cty/ghi', { headers: H, data: { kind: 'thu', amount: 5000000, content: 'Tồn đầu kỳ', date: vnDay() } }));
  const mk = async (q, name, who, st, du, pid) => (await J(q.post(BASE + '/api/vp/viec', { headers: H, data: { name, projectId: pid, assigneeUserId: who.userId, startDate: vnDay(st), due: vnDay(du), deliverable: name } }))).id;
  const tTre = await mk(qa, 'Tài liệu khảo sát hiện trạng', B, -6, -2, 'da-a'), tNay = await mk(qa, 'Bản demo phân hệ văn bản đến', B, -2, 0, 'da-a');
  await mk(qg, 'Kế hoạch triển khai quý 1', A, -3, 1, 'da-b');
  for (const q of [qa, qk, qg]) await q.post(BASE + '/api/vp/check', { headers: H, data: { kind: 'in', mode: 'office', taskIds: [] } });
  const dv = async q => J(q.get(BASE + '/api/vp/dong-viec', { headers: H })), F = async (q, id) => (await dv(q)).rows.find(x => x.id === id);
  const dx = (q, id, data) => q.put(BASE + '/api/vp/requests/' + id, { headers: H, data });

  // ---- 1) dòng việc ở máy chủ: đúng người giữ, đúng người thấy
  let f = await F(qb, 'viec:' + tTre);
  ok(f && f.mine && f.bad && f.khoi === 'viec' && f.due === 'Trễ 2 ngày' && f.steps.map(s => s.s).join() === '0,2,2', 'Việc trễ phải ở chỗ người làm: ' + JSON.stringify(f));
  ok((await F(qa, 'viec:' + tTre))?.mine === false, 'Người giao phải thấy việc trễ ở Chờ người khác');
  ok(!(await F(qa, 'viec:' + tNay)), 'Việc chưa trễ không làm phiền người giao');
  ok(!(await F(qk, 'viec:' + tTre)), 'Kế toán không liên quan không được thấy việc');
  ok((await F(qg, 'viec:' + tTre))?.giu === 'Trần Thị B', 'Giám đốc phải thấy việc trễ của công ty');
  // nhắc: người giao nhắc người làm, mỗi ngày một lần; không ai nhắc được việc mình không liên quan
  const nh = (q, id) => q.post(BASE + '/api/vp/dong-viec/nhac', { headers: H, data: { id } });
  ok((await nh(qk, 'viec:' + tTre)).status() === 404, 'Người không liên quan không được nhắc');
  ok((await nh(qb, 'viec:' + tTre)).status() === 400, 'Không tự nhắc mình');
  ok((await nh(qa, 'viec:' + tTre)).ok() && (await nh(qa, 'viec:' + tTre)).status() === 409, 'Nhắc mỗi ngày một lần');
  ok((await F(qa, 'viec:' + tTre)).daNhac, 'Nhắc xong phải ghi Đã nhắc');
  // dự án: chỉ gắn dự án có thật; loại không chi tiền thì bỏ qua
  ok((await dx(qb, 'dx-sai-1', { type: 'Thanh toán', title: 'x', amount: 1000, reason: 'x', projectId: 'khong-co' })).status() === 400, 'Dự án không có thật phải bị chặn');
  await J(dx(qa, 'dx-cho-a', { type: 'Thanh toán', title: 'Thuê máy chủ thử nghiệm', amount: 9000000, reason: 'Phục vụ demo', projectId: 'da-b' }));
  ok((await F(qg, 'dx:dx-cho-a'))?.mine === true && (await F(qa, 'dx:dx-cho-a'))?.giu === 'Đỗ Minh Quang', 'Đề xuất của trưởng phòng phải do Giám đốc giữ');
  await J(dx(qb, 'dx-phep-b', { type: 'Nghỉ phép', fromAt: vnDay(3) + 'T08:00:00+07:00', toAt: vnDay(3) + 'T17:30:00+07:00', days: 1, reason: 'Việc gia đình' }));

  // ---- 2) giao diện nhân viên: Trang chủ 6 khối, menu 7 mục, gửi đề xuất gắn dự án
  const open = async (cx, name) => { const g = await cx.newPage(); g.on('pageerror', e => errs.push(`PAGEERR(${name}) ` + e.message)); g.on('response', x => { if (x.url().includes('/api/') && x.status() >= 500) errs.push(`API ${x.status()} (${name}) ` + x.url()); }); return g; };
  const shot = async (g, n, full = true) => { if (SHOT) { await g.waitForTimeout(500); await g.screenshot({ path: path.join(SHOT, n + '.png'), fullPage: full }); } };
  const pb = await open(cB, 'NV'); await pb.goto(BASE + '/#trang-chu'); await pb.waitForSelector('.khb-tiles', { timeout: 20000 });
  ok((await pb.$$('.db-hero .db-place')).length === 4, 'Chưa nhận nhiệm vụ: Trang chủ phải có khung chọn nơi làm'); await shot(pb, 'nv-1-chua-nhan-nhiem-vu');
  await pb.click('.db-hero [data-act="vp-quick"][data-id="office"]'); await pb.waitForSelector('.db-hero', { state: 'detached', timeout: 15000 });
  await pb.waitForSelector('.khb-list'); ok((await pb.$$('.khb-tile')).length === 6, 'Trang chủ phải có 6 khối');
  ok(await pb.$$eval('#nav a', a => a.map(x => x.querySelector('span').textContent).join()) === 'Trang chủ,Dự án,Công việc,Tiền,Duyệt,Con người,Lịch và tin', 'Menu phải gọn còn 7 mục');
  ok((await pb.textContent('.khb-list[aria-label="Chờ bạn"]')).includes('Tài liệu khảo sát hiện trạng'), 'Chờ bạn thiếu việc trễ'); await shot(pb, 'nv-2-trang-chu');
  await pb.evaluate(() => ACT['vp-req-form']('Thanh toán')); await pb.waitForSelector('#f_projectId'); await pb.fill('#f_title', 'In tài liệu tập huấn'); await pb.fill('#f_amount', '1500000'); await pb.fill('#f_reason', 'Tập huấn cho xã'); await pb.selectOption('#f_projectId', 'da-a'); await shot(pb, 'nv-3-de-xuat-gan-du-an', false);
  await pb.click('#ov button[type=submit]'); await pb.waitForSelector('#kh_note:not([hidden])', { timeout: 15000 });
  ok(/Nguyễn Văn A vừa nhận: Duyệt/.test(await pb.textContent('#kh_note')), 'Gửi đề xuất xong phải báo người vừa nhận: ' + await pb.textContent('#kh_note'));
  const dxB = (await J(qb.get(BASE + '/api/vp/requests?scope=mine', { headers: H }))).find(x => x.type === 'Thanh toán'); ok(dxB && dxB.projectId === 'da-a', 'Đề xuất phải lưu dự án');
  await pb.goto(BASE + '/#de-xuat'); await pb.waitForSelector('.dx-card'); ok((await pb.textContent('.dx-list')).includes('Phần mềm quản lý văn bản tỉnh A'), 'Thẻ đề xuất phải hiện dự án');

  // ---- 3) trưởng phòng duyệt ngay trên Trang chủ: chuyển sang người giữ quỹ
  const pa = await open(cA, 'TP'); await pa.goto(BASE + '/#trang-chu'); await pa.waitForSelector(`[data-flow="dx:${dxB.id}"]`, { timeout: 20000 }); await shot(pa, 'tp-1-trang-chu');
  await pa.click(`[data-flow="dx:${dxB.id}"] .btn.primary`); await pa.waitForSelector('#ov:not([hidden]) form'); await pa.click('#ov button[type=submit]');
  await pa.waitForSelector('#kh_note:not([hidden])', { timeout: 15000 }); ok(/Phạm Thu Hà vừa nhận: Chi tiền/.test(await pa.textContent('#kh_note')), 'Duyệt xong phải báo kế toán nhận: ' + await pa.textContent('#kh_note')); await shot(pa, 'tp-2-duyet-xong', false);
  await pa.goto(BASE + '/#k-viec'); await pa.waitForSelector('.khb-nums'); await pa.waitForTimeout(700); await shot(pa, 'tp-3-khoi-cong-viec');
  // nghỉ phép: duyệt xong tự ghi bảng công, dòng khép lại
  await pa.goto(BASE + '/#k-duyet'); await pa.waitForSelector('[data-flow="dx:dx-phep-b"] .btn.primary'); await pa.click('[data-flow="dx:dx-phep-b"] .btn.primary'); await pa.waitForSelector('#ov:not([hidden]) form'); await pa.click('#ov button[type=submit]');
  await pa.waitForFunction(() => /bảng công/.test((document.querySelector('#kh_note') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => ok(false, 'Duyệt phép phải báo tự ghi bảng công'));

  // ---- 4) kế toán chi ngay trên Trang chủ: tiền về đúng dự án
  const pk = await open(cK, 'KT'); await pk.goto(BASE + '/#trang-chu'); await pk.waitForSelector(`[data-flow="dx:${dxB.id}"] .btn.primary`, { timeout: 20000 }); await shot(pk, 'kt-1-trang-chu');
  ok((await pk.textContent(`[data-flow="dx:${dxB.id}"] .btn.primary`)) === 'Chi tiền', 'Kế toán phải có nút Chi tiền');
  await pk.click(`[data-flow="dx:${dxB.id}"] .btn.primary`); await pk.waitForSelector('#ov:not([hidden]) form'); await pk.click('#ov button[type=submit]');
  await pk.waitForSelector('#kh_note:not([hidden])', { timeout: 15000 }); ok(/Đã chi 1\.500\.000 đ, ghi vào dự án Phần mềm quản lý văn bản tỉnh A/.test(await pk.textContent('#kh_note')), 'Chi xong phải báo ghi vào dự án: ' + await pk.textContent('#kh_note')); await shot(pk, 'kt-2-chi-xong', false);
  const sp = (await dv(qg)).chiDuAn; ok(sp.some(x => x.id === 'da-a' && x.chi === 1500000 && x.cho === 0), 'Chi cho dự án sai: ' + JSON.stringify(sp));
  await pk.goto(BASE + '/#k-tien'); await pk.waitForSelector('.khb-items'); await pk.waitForTimeout(500); await shot(pk, 'kt-3-khoi-tien');

  // ---- 5) giám đốc: duyệt khoản lớn hơn quỹ thì việc "quỹ thiếu" tự phát sinh cho người giữ quỹ
  const pg = await open(cG, 'GD'); await pg.goto(BASE + '/#trang-chu'); await pg.waitForSelector('[data-flow="dx:dx-cho-a"]', { timeout: 20000 }); await shot(pg, 'gd-1-trang-chu');
  await pg.click('[data-flow="dx:dx-cho-a"] .btn.primary'); await pg.waitForSelector('#ov:not([hidden]) form'); await pg.click('#ov button[type=submit]'); await pg.waitForSelector('#kh_note:not([hidden])', { timeout: 15000 });
  f = await F(qk, 'quy:q-cty'); ok(f && f.mine && f.t.includes('5.500.000'), 'Quỹ thiếu phải thành việc của người giữ quỹ: ' + JSON.stringify(f));
  await pg.waitForFunction(() => /Quỹ thiếu/.test(document.querySelector('.khb-tile[href="#k-tien"]').textContent), null, { timeout: 10000 }).catch(() => ok(false, 'Quỹ không đủ chi thì khối Tiền không được ghi Ổn'));
  await J(dx(qk, 'dx-nq', { type: 'Nhập quỹ', title: 'Nhập quỹ', amount: 5500000, reason: 'Chi thuê máy chủ' })); ok(!(await F(qk, 'quy:q-cty')) && (await F(qg, 'dx:dx-nq'))?.mine, 'Đề xuất nhập quỹ xong thì việc quỹ thiếu khép lại, chuyển Giám đốc duyệt');
  ok(!(await F(qa, 'dx:dx-nq')), 'Trưởng phòng khác không thấy đề xuất nhập quỹ');
  await pg.goto(BASE + '/#k-duan'); await pg.waitForSelector('.khb-sp'); await pg.waitForTimeout(700); await shot(pg, 'gd-2-khoi-du-an');
  await pg.goto(BASE + '/#k-nguoi'); await pg.waitForSelector('.khb-nums'); await pg.waitForTimeout(700); await shot(pg, 'gd-3-khoi-con-nguoi');

  // ---- 6) nộp sản phẩm: chuyển người nghiệm thu; nghiệm thu xong: khép lại, tính KPI. Trả lại đề xuất: về người gửi
  await J(qb.post(BASE + `/api/vp/viec/${tNay}/trang-thai`, { headers: H, data: { status: 'Hoàn thành', result: 'https://vidu.vn/demo' } }));
  f = await F(qa, 'viec:' + tNay); ok(f && f.mine && f.buoc === 'Nghiệm thu' && (await F(qb, 'viec:' + tNay)).mine === false, 'Nộp xong phải chuyển người giao nghiệm thu: ' + JSON.stringify(f));
  await J(dx(qb, 'dx-tl', { type: 'Tạm ứng', title: 'Đi công tác', amount: 300000, reason: 'Đi xã' })); await J(qa.post(BASE + '/api/vp/requests/dx-tl/decide', { headers: H, data: { action: 'reject', note: 'Ghi rõ nơi đi' } }));
  f = await F(qb, 'dx:dx-tl'); ok(f && f.mine && f.actL === 'Sửa và gửi lại' && f.p.includes('Ghi rõ nơi đi'), 'Không duyệt thì việc quay về người gửi: ' + JSON.stringify(f));

  // ---- 7) đủ mục cũ, mọi trang có nút Trang chủ, tìm nhanh vẫn đủ
  await p.goto(BASE + '/#trang-chu'); await p.reload(); await p.waitForSelector('.khb-tiles'); await p.waitForTimeout(800); await shot(p, 'qt-1-trang-chu');
  const moi = await p.evaluate(() => [...KH.flatMap(b => khItems(b.k)), ...KH_TOOLS.filter(khShow)]);
  const thieu = cu.filter(x => x !== 'trang-chu' && !moi.includes(x)); ok(!thieu.length, 'Menu gọn làm mất mục: ' + thieu.join(', '));
  const tim = await p.evaluate(() => moiFindItems('').fn.map(x => x.r)); ok(cu.every(x => tim.includes(x)), 'Ô tìm nhanh thiếu mục: ' + cu.filter(x => !tim.includes(x)));
  for (const rt of moi.filter(x => !['giao-dien', 'ho-so'].includes(x))) {
    await p.evaluate(h => { location.hash = h; }, rt); await p.waitForTimeout(250);
    const o = await p.evaluate(() => ({ r: S.route, b: !!document.querySelector('.khb-back a[href="#trang-chu"]'), k: (document.querySelector('.khb-back a[href^="#k-"]') || {}).textContent || '', c: (document.querySelector('#content').textContent || '').length, n: [...document.querySelectorAll('#content p.small.muted')].filter(e => !e.closest('#kh_notes')).length }));
    ok(o.r === rt && o.b && o.c > 20, `Trang ${rt} thiếu nút Trang chủ hoặc trống: ` + JSON.stringify(o)); }
  // kiểu của Trang chủ không được lan sang trang khác (vòng điểm KPI, nhãn nơi làm việc)
  await pb.goto(BASE + '/#kpi'); await pb.waitForSelector('.kh-score', { timeout: 15000 }); ok(await pb.$eval('.kh-score', e => e.offsetWidth < 260), 'Vòng điểm KPI bị kéo méo');
  await p.evaluate(() => { location.hash = 'nghiem-thu'; }); await p.waitForTimeout(400); await shot(p, 'qt-2-trang-muc', false);
  if (await p.$('.khb-q')) { await p.click('.khb-q'); ok(await p.isVisible('#kh_notes'), 'Nút ? phải mở ghi chú'); } else ok(false, 'Trang Nghiệm thu phải có nút ? chứa ghi chú');
  await p.click('.khb-back a[href="#trang-chu"]'); await p.waitForSelector('.khb-tiles');

  // ---- 8) điện thoại, chế độ tối
  const mb = async (cx, n) => { const m = await b.newContext({ ...devices['iPhone 13'], ...VN, storageState: await cx.storageState() }); return open(m, n); };
  for (const [cx, n, rts] of [[cB, 'nv', ['trang-chu', 'k-tien']], [cG, 'gd', ['trang-chu', 'k-duyet', 'quy']]]) { const m = await mb(cx, n + ' điện thoại');
    for (const rt of rts) { await m.goto(BASE + '/#' + rt); await m.waitForSelector(rt === 'trang-chu' ? '.khb-tiles' : '.khb-back', { timeout: 20000 }); await m.waitForTimeout(900);
      const o = await m.evaluate(() => ({ w: document.documentElement.scrollWidth - innerWidth, t: document.querySelectorAll('#tabbar a').length })); ok(o.w <= 1 && o.t === 7, `Điện thoại ${n} ${rt} tràn ngang hoặc thiếu thanh dưới: ` + JSON.stringify(o)); await shot(m, `${n}-dt-${rt}`); } }
  await pg.goto(BASE + '/#trang-chu'); await pg.waitForSelector('.khb-tiles'); await pg.evaluate(() => { document.documentElement.dataset.mode = 'dark'; }); await shot(pg, 'gd-4-toi');
  await b.close();
  console.log(errs.length ? 'KHÔNG ĐẠT\n' + errs.join('\n') : 'ĐẠT v110-trang-chu-khoi'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('HỎNG', e.stack.slice(0, 900), errs); process.exit(1); });
