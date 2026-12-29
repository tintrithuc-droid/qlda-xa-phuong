// Kiểm thử bản 1.10.53 (mẫu 2): menu 3 mục Trang chủ, Quy trình, Ứng dụng (đủ mục cũ), ghim ứng dụng, Chờ tôi / Quá hạn / Đang theo dõi, bảng cột theo bước,
// trang chi tiết (duyệt, chuyển tiếp xin ý kiến, trả lại, đường đi), nút quay về ở mọi trang, nhắc người đang giữ, đề xuất chi gắn dự án, ghi chú sau nút "?", đơn vị không bật thì như cũ.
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
  ok(cu.length > 15 && !cu.includes('ung-dung') && !(await p.$('.khb-back')), 'Chưa bật mà giao diện đã đổi');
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

  // ---- 2) nhân viên: Trang chủ mới, menu 3 mục, gửi đề xuất gắn dự án, bấm vào việc mở trang chi tiết
  const open = async (cx, name) => { const g = await cx.newPage(); g.on('pageerror', e => errs.push(`PAGEERR(${name}) ` + e.message)); g.on('response', x => { if (x.url().includes('/api/') && x.status() >= 500) errs.push(`API ${x.status()} (${name}) ` + x.url()); }); return g; };
  const shot = async (g, n, full = true) => { if (SHOT) { await g.waitForTimeout(500); await g.screenshot({ path: path.join(SHOT, n + '.png'), fullPage: full }); } };
  const ct = id => BASE + '/#ct/' + encodeURIComponent(id), note = g => g.waitForSelector('#kh_note:not([hidden])', { timeout: 15000 }).then(() => g.textContent('#kh_note'));
  const save = async g => { await g.waitForSelector('#ov:not([hidden]) form'); await g.click('#ov button[type=submit]'); };
  const pb = await open(cB, 'NV'); await pb.goto(BASE + '/#trang-chu'); await pb.waitForSelector('.khb-pins', { timeout: 20000 });
  ok((await pb.$$('.db-hero .db-place')).length === 4, 'Chưa nhận nhiệm vụ: Trang chủ phải có khung chọn nơi làm'); await shot(pb, 'nv-1-chua-nhan-nhiem-vu');
  await pb.click('.db-hero [data-act="vp-quick"][data-id="office"]'); await pb.waitForSelector('.db-hero', { state: 'detached', timeout: 15000 });
  await pb.waitForSelector('.khb-it'); ok(await pb.$$eval('#nav a', a => a.map(x => x.querySelector('span').textContent).join()) === 'Trang chủ,Quy trình,Ứng dụng', 'Menu phải còn 3 mục');
  ok(await pb.$$eval('.khb-ph', a => a.map(x => x.getAttribute('aria-label')).join()) === 'Dự án,Văn phòng', 'Trang chủ phải tách hai phần Dự án, Văn phòng');
  ok(await pb.$$eval('.khb-ph.duan .khb-tabs button', a => a.map(x => x.textContent.replace(/[\s\d]+$/, '')).join()) === 'Chờ tôi,Quá hạn,Đang theo dõi', 'Trang chủ phải có 3 thẻ lọc');
  ok((await pb.textContent('.khb-ph.duan .khb-list')).includes('Tài liệu khảo sát hiện trạng'), 'Chờ tôi thiếu việc trễ'); await shot(pb, 'nv-2-trang-chu');
  await pb.evaluate(() => ACT['vp-req-form']('Thanh toán')); await pb.waitForSelector('#f_projectId'); await pb.fill('#f_title', 'In tài liệu tập huấn'); await pb.fill('#f_amount', '1500000'); await pb.fill('#f_reason', 'Tập huấn cho xã'); await pb.selectOption('#f_projectId', 'da-a'); await shot(pb, 'nv-3-de-xuat-gan-du-an', false);
  await pb.click('#ov button[type=submit]'); let nt = await note(pb); ok(/Nguyễn Văn A vừa nhận: Duyệt/.test(nt), 'Gửi đề xuất xong phải báo người vừa nhận: ' + nt);
  const dxB = (await J(qb.get(BASE + '/api/vp/requests?scope=mine', { headers: H }))).find(x => x.type === 'Thanh toán'); ok(dxB && dxB.projectId === 'da-a', 'Đề xuất phải lưu dự án');
  await pb.click('.khb-tabs [data-id="duan|theo"]'); await pb.click(`[data-flow="dx:${dxB.id}"] .khb-t`); await pb.waitForSelector('.khb-way .now');
  ok(/Đang chờ Nguyễn Văn A/.test(await pb.textContent('.khb-dl')) && !(await pb.$('.khb-big')) && /1\.500\.000\sđ/.test(await pb.textContent('.khb-dl dl')), 'Người gửi xem chi tiết: phải thấy đang chờ ai, không có nút Duyệt'); await shot(pb, 'nv-4-chi-tiet');
  ok(/Trang chủ/.test(await pb.textContent('.khb-back a')), 'Chi tiết mở từ Trang chủ phải quay về Trang chủ');
  await pb.goto(BASE + '/#de-xuat'); await pb.waitForSelector('.dx-card'); ok((await pb.textContent('.dx-list')).includes('Phần mềm quản lý văn bản tỉnh A'), 'Thẻ đề xuất phải hiện dự án');

  // ---- 3) trưởng phòng: xin ý kiến kế toán, việc vẫn ở mình; duyệt thì chuyển người giữ quỹ
  const dt = async (q, id) => { const x = await q.get(BASE + '/api/vp/dong-viec/chi-tiet?id=' + encodeURIComponent(id), { headers: H }); return x.ok() ? x.json() : { st: x.status() }; }, post = (q, u, data) => q.post(BASE + '/api/vp/dong-viec/' + u, { headers: H, data });
  const idB = 'dx:' + dxB.id;
  const lvc = (await J(r.get(BASE + '/api/vp/employees', { headers: H }))).find(e => e.userId && ![A, B, K, G].some(z => z.id === e.id) && e.status !== 'Nghỉ việc');
  ok((await dt(qk, idB)).st === 404, 'Kế toán chưa tới lượt, chưa được hỏi thì không xem được chi tiết');
  ok((await post(qb, 'chuyen-tiep', { id: idB, to: K.userId, text: 'x' })).status() === 403, 'Không phải người giữ thì không chuyển tiếp được');
  ok((await post(qa, 'chuyen-tiep', { id: idB, to: A.userId, text: 'x' })).status() === 400 && (await post(qa, 'chuyen-tiep', { id: idB, to: 'khong-co', text: 'x' })).status() === 400 && (await post(qa, 'chuyen-tiep', { id: idB, to: K.userId, text: ' ' })).status() === 400, 'Chuyển tiếp phải chọn người khác có thật, có nội dung');
  const pa = await open(cA, 'TP'); await pa.goto(BASE + '/#trang-chu'); await pa.waitForSelector(`[data-flow="${idB}"]`, { timeout: 20000 }); await shot(pa, 'tp-1-trang-chu');
  await pa.goto(BASE + '/#quy-trinh'); await pa.waitForSelector('.khb-pick'); await pa.click('.khb-pick [data-id=td]'); await pa.waitForSelector(`.khb-c[data-flow="${idB}"]`);
  ok(await pa.$$eval('.khb-board header b', a => a.map(x => x.textContent).join()) === 'Đề xuất,Trưởng phòng duyệt,Giám đốc duyệt,Chi tiền,Xong' && await pa.$eval(`.khb-c[data-flow="${idB}"]`, e => e.closest('section').querySelector('header b').textContent) === 'Trưởng phòng duyệt', 'Bảng Thanh toán sai cột'); await shot(pa, 'tp-2-quy-trinh');
  await pa.click(`.khb-c[data-flow="${idB}"]`); await pa.waitForSelector('.khb-big .go'); await shot(pa, 'tp-3-chi-tiet'); ok(/Quy trình/.test(await pa.textContent('.khb-back a')), 'Chi tiết mở từ Quy trình phải quay về Quy trình');
  ok(await pa.$$eval('.khb-big .btn', a => a.map(x => x.textContent).join()) === 'Duyệt,Chuyển tiếp,Trả lại', 'Chi tiết phải có Duyệt, Chuyển tiếp, Trả lại');
  await pa.click('[data-act="khb-chuyen"]'); await pa.waitForSelector('#f_to'); await pa.selectOption('#f_to', K.userId); await pa.fill('#f_text', 'Quỹ còn đủ chi khoản này không?'); await pa.click('#ov button[type=submit]'); await pa.waitForSelector('.khb-yk');
  ok((await post(qa, 'chuyen-tiep', { id: idB, to: K.userId, text: 'lần 2' })).status() === 409, 'Đang chờ trả lời thì không hỏi trùng'); ok((await F(qa, idB)).mine, 'Xin ý kiến xong việc vẫn ở người đang giữ');
  f = (await dv(qk)).rows.find(x => x.act === 'ykien|' + idB); ok(f && f.mine && f.sub.includes('Quỹ còn đủ'), 'Người được hỏi phải thấy ở Chờ tôi: ' + JSON.stringify(f)); ok(!(await dv(qg)).rows.some(x => x.act.startsWith('ykien|')), 'Lượt xin ý kiến không hiện ở người khác');
  const pk = await open(cK, 'KT'); await pk.goto(ct(idB)); await pk.waitForSelector('.khb-ask'); ok(!(await pk.$('.khb-big')), 'Người được hỏi không được có nút Duyệt'); await shot(pk, 'kt-1-duoc-hoi-y-kien');
  await pk.click('.khb-ask .btn'); await pk.waitForSelector('#f_text'); await pk.fill('#f_text', 'Đủ, chi được trong ngày.'); await pk.click('#ov button[type=submit]'); await pk.waitForSelector('.khb-ask', { state: 'detached', timeout: 10000 });
  ok((await post(qk, 'y-kien', { id: idB, text: 'lại' })).status() === 404 && !(await dv(qk)).rows.some(x => x.act === 'ykien|' + idB), 'Trả lời xong thì hết việc cho ý kiến');
  await pa.reload(); await pa.waitForSelector('.khb-yk b'); ok(/chi được trong ngày/.test(await pa.textContent('.khb-yk')), 'Người hỏi phải thấy câu trả lời'); await shot(pa, 'tp-4-co-y-kien');
  await pa.click('.khb-big .go'); await save(pa); nt = await note(pa); ok(/Phạm Thu Hà vừa nhận: Chi tiền/.test(nt), 'Duyệt xong phải báo kế toán nhận: ' + nt);
  await pa.waitForFunction(() => /Đang chờ Phạm Thu Hà/.test((document.querySelector('.khb-dl') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => ok(false, 'Duyệt xong trang chi tiết phải đổi sang người kế')); await shot(pa, 'tp-5-duyet-xong');
  // nghỉ phép: duyệt ngay ở Trang chủ, tự ghi bảng công, sang cột cuối của bảng Nghỉ phép
  await pa.goto(BASE + '/#trang-chu'); await pa.waitForSelector('[data-flow="dx:dx-phep-b"] .btn.primary'); await pa.click('[data-flow="dx:dx-phep-b"] .btn.primary'); await save(pa);
  await pa.waitForFunction(() => /bảng công/.test((document.querySelector('#kh_note') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => ok(false, 'Duyệt phép phải báo tự ghi bảng công'));
  const qt = async q => (await J(q.get(BASE + '/api/vp/dong-viec/quy-trinh', { headers: H }))).rows; f = (await qt(qa)).find(x => x.id === 'dx:dx-phep-b'); ok(f && f.bang === 'np' && f.cot === 3 && f.xong, 'Phép đã duyệt phải ở cột Vào lịch, bảng công: ' + JSON.stringify(f));

  // ---- 4) kế toán chi ngay trên Trang chủ: tiền về đúng dự án, thẻ sang cột Xong
  await pk.goto(BASE + '/#trang-chu'); await pk.waitForSelector(`[data-flow="${idB}"] .btn.primary`, { timeout: 20000 }); await shot(pk, 'kt-2-trang-chu');
  ok((await pk.textContent(`[data-flow="${idB}"] .btn.primary`)) === 'Chi tiền', 'Kế toán phải có nút Chi tiền');
  await pk.click(`[data-flow="${idB}"] .btn.primary`); await save(pk); nt = await note(pk); ok(/Đã chi 1\.500\.000\sđ, ghi vào dự án Phần mềm quản lý văn bản tỉnh A/.test(nt), 'Chi xong phải báo ghi vào dự án: ' + nt);
  const sp = (await dv(qg)).chiDuAn; ok(sp.some(x => x.id === 'da-a' && x.chi === 1500000 && x.cho === 0), 'Chi cho dự án sai: ' + JSON.stringify(sp));
  f = (await qt(qb)).find(x => x.id === idB); ok(f && f.cot === 4 && f.xong && !f.act, 'Đã chi phải ở cột Xong: ' + JSON.stringify(f)); f = await dt(qb, idB); ok(f.row && f.row.steps.filter(s => s.s === 1).length === 4, 'Chi xong thì mọi bước đều xong: ' + JSON.stringify(f.row));

  // ---- 5) giám đốc: duyệt khoản lớn hơn quỹ thì việc "quỹ thiếu" tự phát sinh cho người giữ quỹ
  const pg = await open(cG, 'GD'); await pg.goto(BASE + '/#trang-chu'); await pg.waitForSelector('[data-flow="dx:dx-cho-a"]', { timeout: 20000 }); await shot(pg, 'gd-1-trang-chu');
  await pg.click('[data-flow="dx:dx-cho-a"] .btn.primary'); await save(pg); await note(pg);
  f = await F(qk, 'quy:q-cty'); ok(f && f.mine && f.t.includes('5.500.000'), 'Quỹ thiếu phải thành việc của người giữ quỹ: ' + JSON.stringify(f));
  await pg.goto(BASE + '/#quy-trinh'); await pg.waitForSelector('.khb-c'); for (const k of ['da', 'sp', 'td', 'tt', 'np', 'nb']) { await pg.click(`.khb-pick [data-id=${k}]`); await pg.waitForTimeout(200); await shot(pg, 'gd-2-quy-trinh-' + k); }
  await J(dx(qk, 'dx-nq', { type: 'Nhập quỹ', title: 'Nhập quỹ', amount: 5500000, reason: 'Chi thuê máy chủ' })); ok(!(await F(qk, 'quy:q-cty')) && (await F(qg, 'dx:dx-nq'))?.mine, 'Đề xuất nhập quỹ xong thì việc quỹ thiếu khép lại, chuyển Giám đốc duyệt');
  ok(!(await F(qa, 'dx:dx-nq')) && (await dt(qa, 'dx:dx-nq')).st === 404, 'Trưởng phòng khác không thấy đề xuất nhập quỹ');
  ok(!(await qt(qk)).some(x => x.id === 'viec:' + tTre) && (await dt(qk, 'viec:' + tTre)).st === 404, 'Bảng Quy trình, chi tiết không được lộ việc không liên quan');
  await pg.goto(BASE + '/#theo-doi'); await pg.waitForSelector('.khb-sp'); await pg.waitForTimeout(700); await shot(pg, 'gd-3-ket-qua-theo-doi');

  // ---- 6) nộp sản phẩm: chuyển người nghiệm thu; nghiệm thu xong: khép lại, tính KPI. Trả lại đề xuất: về người gửi
  await J(qb.post(BASE + `/api/vp/viec/${tNay}/trang-thai`, { headers: H, data: { status: 'Hoàn thành', result: 'https://vidu.vn/demo' } }));
  f = await F(qa, 'viec:' + tNay); ok(f && f.mine && f.buoc === 'Nghiệm thu' && (await F(qb, 'viec:' + tNay)).mine === false, 'Nộp xong phải chuyển người giao nghiệm thu: ' + JSON.stringify(f));
  await J(dx(qb, 'dx-tl', { type: 'Tạm ứng', title: 'Đi công tác', amount: 300000, reason: 'Đi xã' })); await J(qa.post(BASE + '/api/vp/requests/dx-tl/decide', { headers: H, data: { action: 'reject', note: 'Ghi rõ nơi đi' } }));
  f = await F(qb, 'dx:dx-tl'); ok(f && f.mine && f.actL === 'Sửa và gửi lại' && f.sub.includes('Ghi rõ nơi đi'), 'Không duyệt thì việc quay về người gửi: ' + JSON.stringify(f));

  // ---- 7) đủ mục cũ, mọi trang có nút Trang chủ, tìm nhanh vẫn đủ
  await p.goto(BASE + '/#trang-chu'); await p.reload(); await p.waitForSelector('.khb-pins'); await p.waitForTimeout(800); await shot(p, 'qt-1-trang-chu');
  const moi = await p.evaluate(() => khAll());
  const thieu = cu.filter(x => x !== 'trang-chu' && !moi.includes(x)); ok(!thieu.length, 'Ứng dụng làm mất mục: ' + thieu.join(', '));
  // ghim: theo tài khoản, còn nguyên khi mở lại
  await p.goto(BASE + '/#ung-dung'); await p.waitForSelector('.khb-app'); await shot(p, 'qt-2-ung-dung'); ok((await p.$$('.khb-app')).length === moi.length, 'Trang Ứng dụng phải đủ mọi mục');
  await Promise.all([p.waitForResponse(x => x.url().endsWith('/ghim') && x.ok()), p.click('.khb-app [data-id="bao-cao"]')]); await Promise.all([p.waitForResponse(x => x.url().endsWith('/ghim') && x.ok()), p.click('.khb-app [data-id="quy"]')]);
  await p.goto(BASE + '/#trang-chu'); await p.reload(); await p.waitForFunction(() => KHD.d); await p.waitForTimeout(300); const gh = await p.$$eval('.khb-pins a', a => a.map(x => x.getAttribute('href'))); ok(gh.includes('#bao-cao') && !gh.includes('#quy'), 'Ghim, bỏ ghim không giữ được: ' + gh);
  ok((await r.put(BASE + '/api/vp/dong-viec/ghim', { headers: H, data: { ds: ['<b>'] } })).status() === 400, 'Ghim mã lạ phải bị chặn');
  const tim = await p.evaluate(() => moiFindItems('').fn.map(x => x.r)); ok(cu.every(x => tim.includes(x)), 'Ô tìm nhanh thiếu mục: ' + cu.filter(x => !tim.includes(x)));
  for (const rt of moi.filter(x => !['giao-dien', 'ho-so'].includes(x))) {
    await p.evaluate(h => { location.hash = h; }, rt); await p.waitForTimeout(250);
    const o = await p.evaluate(() => ({ r: S.route, b: !!document.querySelector('.khb-back a[href="#trang-chu"], .khb-back a[href="#ung-dung"]'), c: (document.querySelector('#content').textContent || '').length, n: [...document.querySelectorAll('#content p.small.muted')].filter(e => !e.closest('#kh_notes')).length }));
    ok(o.r === rt && o.b && o.c > 20, `Trang ${rt} thiếu nút quay về hoặc trống: ` + JSON.stringify(o)); }
  // kiểu của Trang chủ không được lan sang trang khác (vòng điểm KPI, nhãn nơi làm việc)
  await pb.goto(BASE + '/#kpi'); await pb.waitForSelector('.kh-score', { timeout: 15000 }); ok(await pb.$eval('.kh-score', e => e.offsetWidth < 260), 'Vòng điểm KPI bị kéo méo');
  await p.evaluate(() => { location.hash = 'nghiem-thu'; }); await p.waitForTimeout(400); await shot(p, 'qt-3-trang-muc', false);
  if (await p.$('.khb-q')) { await p.click('.khb-q'); ok(await p.isVisible('#kh_notes'), 'Nút ? phải mở ghi chú'); } else ok(false, 'Trang Nghiệm thu phải có nút ? chứa ghi chú');
  await p.click('.khb-back a'); await p.waitForSelector('.khb-ph.duan');

  // ---- 8) điện thoại, chế độ tối
  const mb = async (cx, n) => { const m = await b.newContext({ ...devices['iPhone 13'], ...VN, storageState: await cx.storageState() }); return open(m, n); };
  for (const [cx, n, rts] of [[cB, 'nv', ['trang-chu', 'ung-dung', 'ct/' + encodeURIComponent('dx:dx-tl')]], [cG, 'gd', ['trang-chu', 'quy-trinh', 'quy']]]) { const m = await mb(cx, n + ' điện thoại');
    for (const rt of rts) { await m.goto(BASE + '/#' + rt); await m.waitForSelector({ 'trang-chu': '.khb-jump', 'quy-trinh': '.khb-c', 'ung-dung': '.khb-app' }[rt] || '.khb-back', { timeout: 20000 }); await m.waitForTimeout(900);
      const o = await m.evaluate(() => ({ w: document.documentElement.scrollWidth - innerWidth, t: document.querySelectorAll('#tabbar a').length })); ok(o.w <= 1 && o.t === 3, `Điện thoại ${n} ${rt} tràn ngang hoặc thiếu thanh dưới: ` + JSON.stringify(o)); await shot(m, `${n}-dt-${rt.replace(/%3A|\//g, '-')}`); } }
  await pg.goto(BASE + '/#trang-chu'); await pg.waitForSelector('.khb-ph'); await pg.evaluate(() => { document.documentElement.dataset.mode = 'dark'; }); await shot(pg, 'gd-4-toi');
  await b.close();
  console.log(errs.length ? 'KHÔNG ĐẠT\n' + errs.join('\n') : 'ĐẠT v110-trang-chu-khoi'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('HỎNG', e.stack.slice(0, 900), errs); process.exit(1); });
