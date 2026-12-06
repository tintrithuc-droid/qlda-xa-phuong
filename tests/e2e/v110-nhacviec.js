// Kiểm thử bản 1.10.32: Nhắc nhở của tôi (việc quá hạn, đến hạn, đề xuất chờ duyệt, cảnh báo hợp đồng cho trưởng phòng dự án), tin nhắc gửi ngay, hẹn giờ, hủy, đã xem, quyền gửi,
// bản tin buổi sáng gộp việc, nhắc cuối ngày, tắt từng khung.
// node tests/e2e/v110-nhac.js [BASE] [tên CSDL] — cần CSDL trống, máy chủ chạy với QLDA_WEBPUSH_LOCAL=1 (cho địa chỉ nhận http://127.0.0.1)
const { chromium } = require('playwright');
const http = require('http'), crypto = require('crypto'), { spawnSync } = require('child_process');
const BASE = process.argv[2] || 'http://127.0.0.1:5080', DB = process.argv[3] || 'v110nhacviec';
const PW = 'Admin2026', H = { 'X-QLDA': '1' };
const errs = []; const ok = (c, m) => { if (!c) errs.push(m); };
function totp(secret) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of secret) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = crypto.createHmac('sha1', key).update(msg).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const b64u = b => Buffer.from(b).toString('base64url');
const sql = q => spawnSync('psql', ['-h', '127.0.0.1', '-U', 'qlda', '-d', DB, '-tAc', q], { env: { ...process.env, PGPASSWORD: 'qlda' }, encoding: 'utf8' }).stdout.trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const vnNow = () => new Date(Date.now() + 7 * 3600e3);
const vnToday = () => vnNow().toISOString().slice(0, 10);

// Máy nhận thông báo giả: ghi lại yêu cầu, /gone trả 410
const got = [];
const srv = http.createServer((q, s) => { const ch = []; q.on('data', c => ch.push(c)); q.on('end', () => { got.push({ url: q.url, headers: q.headers, body: Buffer.concat(ch) }); s.statusCode = q.url.startsWith('/gone') ? 410 : 201; s.end(); }); });

// Thiết bị giả: khóa ECDH P-256 + auth, giải mã theo RFC 8291
const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const auth = crypto.randomBytes(16);
function decrypt(body) {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const shared = ua.computeSecret(asPub);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPub]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, auth, info, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  ok(pt[pt.length - 1] === 2, 'Thiếu dấu kết thúc bản ghi (0x02)');
  return JSON.parse(pt.subarray(0, pt.length - 1).toString('utf8'));
}
function checkVapid(h, vapidPub) {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(h.authorization || ''); ok(m, 'Thiếu tiêu đề Authorization vapid'); if (!m) return;
  ok(m[2] === vapidPub, 'Khóa VAPID gửi kèm khác khóa công khai');
  const [hd, cl, sig] = m[1].split('.');
  const pub = Buffer.from(vapidPub, 'base64url');
  const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: 'jwk' });
  ok(crypto.verify('sha256', Buffer.from(hd + '.' + cl), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')), 'Chữ ký VAPID sai');
  const c = JSON.parse(Buffer.from(cl, 'base64url').toString()); ok(c.aud === 'http://127.0.0.1:5098' && c.exp > Date.now() / 1000 && /^mailto:/.test(c.sub), 'Nội dung JWT sai: ' + JSON.stringify(c));
  ok(h['content-encoding'] === 'aes128gcm' && h.ttl, 'Thiếu Content-Encoding/TTL');
}


(async () => {
  await new Promise(r => srv.listen(5098, '127.0.0.1', r));
  const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#setup', { timeout: 15000 });
  await p.fill('#su_name', 'Quản Trị'); await p.fill('#su_pw', PW); await p.fill('#su_pw2', PW); await p.click('#setup button[type=submit]');
  await p.waitForSelector('#mfa .qr svg', { timeout: 30000 }); const secret = await p.evaluate(() => S.mfaStep.secret);
  await p.fill('#mf_code', totp(secret)); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#mfa .rcodes');
  await p.check('#rc_ok'); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#app', { timeout: 30000 });
  const r = p.request; const J = async x => { const y = await x; const t = await y.text(); try { return JSON.parse(t); } catch { return { _s: y.status(), _t: t }; } };
  const myId = await p.evaluate(() => S.user.id);
  const T = vnToday(); const add = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

  // Dữ liệu: phòng Dự án (admin trưởng phòng), một nhân viên trong phòng, hôm nay ngày làm việc
  const gid = 'g-tech';
  ok((await r.post(BASE + '/api/users', { headers: H, data: { username: 'nvnhac', name: 'Nhân Viên Nhắc', password: 'Nhanvien2026x', groupId: gid } })).ok(), 'Tạo tài khoản nhân viên lỗi');
  const nv = { id: sql(`select "Id" from "Users" where "Username"='nvnhac'`) }; ok(nv.id, 'Không thấy tài khoản NV');
  ok((await r.put(BASE + '/api/vp/departments/pb-da', { headers: H, data: { name: 'Phòng Dự án - Kỹ thuật', managerUserId: myId, order: 1 } })).ok(), 'Tạo phòng lỗi');
  ok((await r.put(BASE + '/api/vp/employees/ns-admin', { headers: H, data: { name: 'Quản Trị', userId: myId, status: 'Đang làm việc', attendance: true, departmentId: 'pb-da' } })).ok(), 'Hồ sơ admin lỗi');
  ok((await r.put(BASE + '/api/vp/employees/ns-nv', { headers: H, data: { name: 'Nhân Viên Nhắc', userId: nv.id, status: 'Đang làm việc', attendance: true, departmentId: 'pb-da' } })).ok(), 'Hồ sơ NV lỗi');
  let vs = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  ok((await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, word: 'Nhận nhiệm vụ', remindAt: '23:59', nhacChieu: '23:58', holidays: vs.holidays.filter(x => !x.startsWith(T)), workdays: [...vs.workdays, T] } })).ok(), 'Lưu thiết lập lỗi');
  ok((await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, nhacChieu: '4h30' } })).status() === 400, 'Nhận giờ nhắc chiều sai');

  // Việc của tôi: quá hạn, hôm nay, sắp đến hạn; việc giao NV
  for (const [n, d] of [['Việc quá hạn A', add(T, -2)], ['Việc hôm nay B', T], ['Việc sắp hạn C', add(T, 2)], ['Việc xa D', add(T, 20)]])
    ok((await r.post(BASE + '/api/vp/viec', { headers: H, data: { name: n, assigneeUserId: myId, due: d, who: 'me' } })).ok(), 'Tạo việc lỗi ' + n);
  ok((await r.post(BASE + '/api/vp/viec', { headers: H, data: { name: 'Việc giao NV', assigneeUserId: nv.id, due: add(T, 1), who: 'give' } })).ok(), 'Giao việc NV lỗi');
  // Hợp đồng thiếu số → cảnh báo cho trưởng phòng dự án
  ok((await r.put(BASE + '/api/data/projects/da-n1', { headers: H, data: { name: 'Dự án thử nhắc', code: 'DA901' } })).ok(), 'Tạo dự án lỗi');
  ok((await r.put(BASE + '/api/data/packages/gt-n1', { headers: H, data: { projectId: 'da-n1', name: 'Tư vấn giám sát', code: 'TV09' } })).ok(), 'Tạo gói lỗi');
  ok((await r.put(BASE + '/api/data/contracts/hd-n1', { headers: H, data: { projectId: 'da-n1', packageId: 'gt-n1', number: '', value: 100000000, end: add(T, -5) } })).ok(), 'Tạo hợp đồng lỗi');

  let d = await J(r.get(BASE + '/api/nhac', { headers: H }));
  const kinds = (d.items || []).map(x => x.kind);
  ok(kinds.includes('nhan-nhiem-vu'), 'Thiếu nhắc nhận nhiệm vụ: ' + kinds);
  ok(kinds.includes('viec-qua-han') && kinds.includes('viec-hom-nay') && kinds.includes('viec-sap-han'), 'Thiếu nhắc việc: ' + kinds);
  ok(!(d.items || []).some(x => /Việc xa D/.test(x.text)), 'Việc còn xa vẫn nhắc');
  const hd = (d.items || []).filter(x => x.kind === 'hop-dong');
  ok(hd.length === 2 && hd.some(x => /hết hạn 5 ngày/.test(x.text)) && hd.some(x => /chưa có số hợp đồng, ngày ký/.test(x.text)), 'Cảnh báo hợp đồng cho trưởng phòng dự án sai: ' + JSON.stringify(hd));
  ok(d.canSend && d.people.some(x => x.id === nv.id), 'Trưởng phòng không nhắc được NV');

  // Tin nhắc gửi ngay, hẹn giờ, hủy
  ok((await r.post(BASE + '/api/nhac', { headers: H, data: { to: [nv.id], text: '' } })).status() === 400, 'Nhận tin rỗng');
  ok((await r.post(BASE + '/api/nhac', { headers: H, data: { to: ['khong-ai'], text: 'x' } })).status() === 403, 'Gửi được cho người ngoài phạm vi');
  let s1 = await J(r.post(BASE + '/api/nhac', { headers: H, data: { to: [nv.id], text: 'Cập nhật số HĐ TV09 trong hôm nay', url: '/#canh-bao' } }));
  ok(s1.ok && !s1.scheduled, 'Gửi ngay lỗi: ' + JSON.stringify(s1));
  const fut = new Date(vnNow().getTime() + 3600e3).toISOString().slice(0, 16);
  let s2 = await J(r.post(BASE + '/api/nhac', { headers: H, data: { to: [nv.id], text: 'Hẹn giờ', sendAt: fut } }));
  ok(s2.ok && s2.scheduled, 'Hẹn giờ lỗi');
  d = await J(r.get(BASE + '/api/nhac', { headers: H }));
  ok(d.sent.length === 2 && d.sent.filter(x => !x.sentAt).length === 1, 'Danh sách đã gửi sai');
  const pend = d.sent.find(x => !x.sentAt);
  ok((await r.delete(BASE + '/api/nhac/' + pend.id, { headers: H })).ok(), 'Hủy hẹn giờ lỗi');
  const sentId = d.sent.find(x => x.sentAt).id;
  ok((await r.delete(BASE + '/api/nhac/' + sentId, { headers: H })).status() === 409, 'Hủy được tin đã gửi');
  // hẹn giờ đã đến: tác vụ nền gửi
  const past = new Date(vnNow().getTime() + 60e3).toISOString().slice(0, 16);
  await r.post(BASE + '/api/nhac', { headers: H, data: { to: [nv.id], text: 'Hẹn 1 phút', sendAt: past } });
  let waited = 0; while (sql(`select count(*) from "Reminders" where "SentAt" is null`) !== '0' && waited < 150000) { await sleep(3000); waited += 3000; }
  ok(sql(`select count(*) from "Reminders" where "SentAt" is null`) === '0', 'Tin hẹn giờ không được gửi');

  // NV đăng nhập: thấy tin, đánh dấu đã xem; không gửi nhắc được ai
  const ctx2 = await b.newContext(); const q = await ctx2.newPage(); q.on('pageerror', e => errs.push('PAGEERR2 ' + e.message));
  await q.request.post(BASE + '/api/auth/login', { headers: H, data: { username: 'nvnhac', password: 'Nhanvien2026x' } });
  await q.request.post(BASE + '/api/auth/change-password', { headers: H, data: { old: 'Nhanvien2026x', password: 'Nhanvien2027x' } });
  if (!(await q.request.post(BASE + '/api/auth/login', { headers: H, data: { username: 'nvnhac', password: 'Nhanvien2027x' } })).ok()) await q.request.post(BASE + '/api/auth/login', { headers: H, data: { username: 'nvnhac', password: 'Nhanvien2026x' } });
  await q.goto(BASE + '/'); await q.waitForTimeout(3000);
  const d2 = await J(q.request.get(BASE + '/api/nhac', { headers: H }));
  ok(d2.unread === 2 && d2.messages.length === 2 && d2.messages[0].fromName === 'Quản Trị', 'NV không thấy tin nhắc: ' + JSON.stringify(d2.messages || d2));
  ok(d2.items.some(x => /Việc giao NV/.test(x.text)), 'NV không thấy việc sắp hạn');
  ok(!d2.items.some(x => x.kind === 'hop-dong'), 'NV thấy cảnh báo hợp đồng');
  ok(!d2.canSend, 'NV gửi nhắc được');
  ok((await q.request.post(BASE + '/api/nhac', { headers: H, data: { to: [myId], text: 'x' } })).status() === 403, 'NV gửi được cho trưởng phòng');
  ok((await q.request.post(BASE + '/api/nhac/' + d2.messages[0].id + '/doc', { headers: H })).ok(), 'Đánh dấu đã xem lỗi');
  ok((await J(q.request.get(BASE + '/api/nhac', { headers: H }))).unread === 1, 'Đã xem không trừ số tin mới');
  await q.evaluate(() => location.hash = 'nhac-nho'); await q.waitForTimeout(2500);
  ok(await q.$('text=Tin nhắc việc') && await q.$('text=Cập nhật số HĐ TV09'), 'Trang Nhắc nhở của NV thiếu tin');
  await q.screenshot({ path: '/tmp/claude-0/nhac-nv.png', fullPage: true });
  // tắt nhắc chiều
  ok((await J(q.request.put(BASE + '/api/nhac/tuy-chon', { headers: H, data: { off: ['chieu', 'linh-tinh'] } }))).off.join() === 'chieu', 'Tắt nhắc chiều lỗi');

  // Trang trưởng phòng: nút Gửi nhắc, Trung tâm cảnh báo có nút Nhắc
  await p.evaluate(() => { VP.nh = {}; location.hash = 'nhac-nho'; }); await p.waitForTimeout(2500);
  ok(await p.$('button[data-act="nh-send"]'), 'Thiếu nút Gửi nhắc');
  await p.screenshot({ path: '/tmp/claude-0/nhac-tp.png', fullPage: true });
  await p.click('button[data-act="nh-send"] >> nth=0'); await p.waitForTimeout(800);
  ok(await p.$('#ov:not([hidden]) textarea'), 'Không mở được mẫu gửi nhắc');
  await p.screenshot({ path: '/tmp/claude-0/nhac-soan.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.evaluate(() => location.hash = 'canh-bao'); await p.waitForTimeout(2500);
  ok(await p.$('button[data-act="nh-alert"]'), 'Trung tâm cảnh báo thiếu nút Nhắc');

  // Bản tin buổi sáng: đăng ký thiết bị cho NV, đặt giờ nhắc vừa qua → tin gộp việc
  const keys = { p256dh: b64u(ua.getPublicKey()), auth: b64u(auth) };
  ok((await q.request.post(BASE + '/api/push/sub', { headers: H, data: { endpoint: 'http://127.0.0.1:5098/nv', keys } })).ok(), 'NV đăng ký thiết bị lỗi');
  const n0 = got.length; vs = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  const pastT = new Date(vnNow().getTime() - 60e3).toISOString().slice(11, 16);
  await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, remindAt: pastT } });
  waited = 0; while (got.length === n0 && waited < 100000) { await sleep(2000); waited += 2000; }
  const morning = got.slice(n0).map(g => decrypt(g.body));
  const m = morning[0];
  ok(m && m.title === 'Nhắc việc hôm nay' && /chưa nhận nhiệm vụ/i.test(m.body) && /Việc giao NV/.test(m.body) && m.tag === 'nhac-sang-' + T, 'Bản tin sáng sai: ' + JSON.stringify(morning));
  ok(sql(`select count(*) from "AuditLogs" where "Action"='Nhắc nhận nhiệm vụ buổi sáng'`) === '1', 'Thiếu nhật ký bản tin sáng');
  // nhắc chiều: NV đã tắt → không gửi; hôm nay không có việc hạn hôm nay của NV nên chỉ còn nhắc nhận nhiệm vụ (bị tắt cùng khung? không: nhận nhiệm vụ luôn gửi)
  const n1 = got.length; vs = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, remindAt: '23:59', nhacChieu: pastT } });
  waited = 0; while (sql(`select count(*) from "Settings" where "Key"='nhac-chieu'`) === '0' && waited < 100000) { await sleep(2000); waited += 2000; }
  await sleep(4000);
  const aft = got.slice(n1).map(g => decrypt(g.body));
  ok(aft.length === 1 && aft[0].title === 'Nhắc việc cuối ngày' && /chưa nhận nhiệm vụ/.test(aft[0].body) && !/Việc giao NV/.test(aft[0].body), 'Nhắc chiều sai: ' + JSON.stringify(aft));
  ok(sql(`select count(*) from "AuditLogs" where "Action"='Nhắc việc cuối ngày'`) === '1', 'Thiếu nhật ký nhắc chiều');

  // 1.10.34: chưa nhận nhiệm vụ thì đầu trang có khung một chạm; chạm "Ở công ty" là nhận xong
  await q.setViewportSize({ width: 390, height: 844 });
  await q.evaluate(() => { VP.st = null; location.hash = 'van-phong'; }); await q.waitForTimeout(3000);
  const qb = await q.$('#vp_quick'); ok(qb, 'Thiếu khung nhận nhiệm vụ một chạm');
  if (qb) { const box = await qb.boundingBox(); ok(box && box.y < 400, 'Khung nhận nhiệm vụ không nằm đầu trang: y=' + (box && box.y)); }
  await q.screenshot({ path: '/tmp/claude-0/nhan-nv.png' });
  await q.click('[data-act="vp-quick"][data-id="office"]'); await q.waitForTimeout(2500);
  ok(!(await q.$('#vp_quick')), 'Đã nhận vẫn hiện khung một chạm');
  ok(sql(`select count(*) from "Attendances" where "EmployeeId"='ns-nv' and "InAt" is not null`) === '1', 'Chạm Ở công ty không ghi nhận nhiệm vụ');
  await q.screenshot({ path: '/tmp/claude-0/nhan-nv-xong.png' });
  await b.close(); srv.close();
  if (errs.length) { console.log('v110-nhacviec: LỖI\n' + errs.join('\n')); process.exit(1); }
  console.log('v110-nhacviec: ĐẠT');
})().catch(e => { console.error(e); process.exit(1); });
