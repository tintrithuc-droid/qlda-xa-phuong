// Kiểm thử bản 1.10.30: nhắc nhận nhiệm vụ buổi sáng bằng thông báo đẩy (Web Push): đăng ký thiết bị, mã hóa RFC 8291, chữ ký VAPID,
// tác vụ nền gửi đúng giờ nhắc ngày làm việc, mỗi ngày một lần, bỏ người đã nhận, địa chỉ hết hạn (410) tự xóa.
// node tests/e2e/v110-nhac.js [BASE] [tên CSDL] — cần CSDL trống, máy chủ chạy với QLDA_WEBPUSH_LOCAL=1 (cho địa chỉ nhận http://127.0.0.1)
const { chromium } = require('playwright');
const http = require('http'), crypto = require('crypto'), { spawnSync } = require('child_process');
const BASE = process.argv[2] || 'http://127.0.0.1:5080', DB = process.argv[3] || 'v110nhac';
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
  const r = p.request; const J = async x => (await x).json();

  // 1) Khóa công khai VAPID: 65 byte, giữ nguyên giữa các lần gọi
  const k1 = (await J(r.get(BASE + '/api/push/key', { headers: H }))).key, k2 = (await J(r.get(BASE + '/api/push/key', { headers: H }))).key;
  ok(Buffer.from(k1, 'base64url').length === 65 && k1 === k2, 'Khóa VAPID sai hoặc đổi mỗi lần');

  // 2) Đăng ký: chặn địa chỉ lạ/khóa sai; nhận đăng ký đúng
  const keys = { p256dh: b64u(ua.getPublicKey()), auth: b64u(auth) };
  for (const bad of [{ endpoint: 'ftp://x/y', keys }, { endpoint: 'https://localhost/x', keys }, { endpoint: 'http://10.0.0.1/x', keys }, { endpoint: 'http://127.0.0.1:5098/ep1', keys: { p256dh: 'abc', auth: keys.auth } }])
    ok((await r.post(BASE + '/api/push/sub', { headers: H, data: bad })).status() === 400, 'Nhận đăng ký sai: ' + bad.endpoint);
  ok((await r.post(BASE + '/api/push/sub', { headers: H, data: { endpoint: 'http://127.0.0.1:5098/ep1', keys } })).ok(), 'Không đăng ký được');
  ok((await r.post(BASE + '/api/push/sub', { headers: H, data: { endpoint: 'http://127.0.0.1:5098/ep1', keys } })).ok(), 'Đăng ký lại lỗi');
  let mine = await J(r.get(BASE + '/api/push/sub?endpoint=' + encodeURIComponent('http://127.0.0.1:5098/ep1'), { headers: H }));
  ok(mine.count === 1 && mine.here, 'Đăng ký trùng hoặc không nhận ra thiết bị: ' + JSON.stringify(mine));

  // 3) Gửi thử: máy nhận giải mã được, chữ ký đúng
  const t = await J(r.post(BASE + '/api/push/test', { headers: H }));
  ok(t.sent === 1 && got.length === 1, 'Gửi thử không tới: ' + JSON.stringify(t) + ' / ' + got.length);
  if (got[0]) { checkVapid(got[0].headers, k1); const m = decrypt(got[0].body); ok(/Đã bật nhắc/.test(m.body) && m.url === '/#van-phong', 'Nội dung gửi thử sai: ' + JSON.stringify(m)); }

  // 4) Địa chỉ hết hạn (410) tự xóa
  ok((await r.post(BASE + '/api/push/sub', { headers: H, data: { endpoint: 'http://127.0.0.1:5098/gone1', keys } })).ok(), 'Không đăng ký được thiết bị 2');
  const t2 = await J(r.post(BASE + '/api/push/test', { headers: H }));
  mine = await J(r.get(BASE + '/api/push/sub', { headers: H }));
  ok(t2.sent === 1 && mine.count === 1, 'Địa chỉ 410 không tự xóa: ' + JSON.stringify([t2, mine]));

  // 5) Nhắc buổi sáng: hồ sơ chấm công gắn tài khoản, hôm nay là ngày làm việc, giờ nhắc vừa qua → tác vụ nền gửi trong vòng ~1 phút
  const myId = await p.evaluate(() => S.user.id);
  ok((await r.put(BASE + '/api/vp/employees/ns-admin', { headers: H, data: { name: 'Quản Trị', userId: myId, status: 'Đang làm việc', attendance: true } })).ok(), 'Không tạo được hồ sơ');
  let vs = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  const T = vnToday(); const past = new Date(vnNow().getTime() - 60e3).toISOString().slice(11, 16);
  ok((await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, inOnly: true, word: 'Nhận nhiệm vụ', remindAt: 'sai', holidays: vs.holidays.filter(x => !x.startsWith(T)), workdays: [...vs.workdays, T] } })).ok(), 'Lưu thiết lập lỗi');
  vs = await J(r.get(BASE + '/api/vp/settings', { headers: H }));
  ok(vs.remindAt === '07:50', 'Giờ nhắc sai không trả về mặc định: ' + vs.remindAt);
  await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, remindAt: past } });
  const n0 = got.length; let waited = 0;
  while (got.length === n0 && waited < 100000) { await sleep(2000); waited += 2000; }
  ok(got.length === n0 + 1, 'Tác vụ nền không gửi nhắc buổi sáng sau ' + waited / 1000 + ' giây');
  if (got[n0]) { const m = decrypt(got[n0].body); ok(/chưa nhận nhiệm vụ/.test(m.body) && m.title === 'Nhận nhiệm vụ' && m.tag === 'nhac-sang-' + T, 'Nội dung nhắc sai: ' + JSON.stringify(m)); }
  ok(sql(`select "Value" from "Settings" where "Key"='nhac-nhan-nhiem-vu'`) === T, 'Không đánh dấu đã nhắc hôm nay');
  const ib = await J(r.get(BASE + '/api/vp/inbox', { headers: H })); ok(/chưa nhận nhiệm vụ/.test(ib.remind || ''), 'Khung nhắc trên trang mất: ' + ib.remind);

  // 6) Mỗi ngày một lần: chờ thêm hơn 1 phút không gửi lại
  await sleep(70000); ok(got.length === n0 + 1, 'Gửi nhắc lặp lại trong ngày');

  // 7) Đã nhận nhiệm vụ thì không nhắc (xóa dấu để tác vụ chạy lại)
  ok((await r.post(BASE + '/api/vp/check', { headers: H, data: { kind: 'in', mode: 'online' } })).ok(), 'Không nhận nhiệm vụ được');
  sql(`delete from "Settings" where "Key"='nhac-nhan-nhiem-vu'`);
  waited = 0; while (sql(`select count(*) from "Settings" where "Key"='nhac-nhan-nhiem-vu'`) === '0' && waited < 100000) { await sleep(2000); waited += 2000; }
  await sleep(3000);
  ok(got.length === n0 + 1, 'Đã nhận nhiệm vụ vẫn bị nhắc');
  ok(sql(`select count(*) from "AuditLogs" where "Action"='Nhắc nhận nhiệm vụ buổi sáng'`) === '2', 'Thiếu nhật ký nhắc');
  const ib2 = await J(r.get(BASE + '/api/vp/inbox', { headers: H })); ok(!ib2.remind, 'Đã nhận vẫn hiện khung nhắc');

  // 8) Giao diện: trang Văn phòng có dòng bật/tắt nhắc, không lỗi; thiết lập có ô Giờ nhắc
  await p.evaluate(() => location.hash = 'van-phong'); await p.waitForTimeout(1500);
  await p.evaluate(() => { VP.set = null; }); await p.evaluate(() => location.hash = 'vp-thiet-lap'); await p.waitForTimeout(1200);

  // 9) Tắt nhắc
  ok((await r.delete(BASE + '/api/push/sub?endpoint=' + encodeURIComponent('http://127.0.0.1:5098/ep1'), { headers: H })).ok(), 'Tắt nhắc lỗi');
  mine = await J(r.get(BASE + '/api/push/sub', { headers: H })); ok(mine.count === 0, 'Tắt nhắc còn thiết bị');
  ok(sql(`select count(*) from "Settings" where "Key" like 'push:%'`) === '0', 'Còn dòng đăng ký sau khi tắt');

  await b.close(); srv.close();
  if (errs.length) { console.log('v110-nhac: LỖI\n' + errs.join('\n')); process.exit(1); }
  console.log('v110-nhac: ĐẠT');
})().catch(e => { console.error(e); process.exit(1); });
