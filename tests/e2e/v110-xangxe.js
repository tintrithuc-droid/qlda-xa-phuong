// Kiểm thử bản 1.10.31: đề xuất xăng xe thanh toán cả tháng (tổng km, diễn giải nhiều dòng) hoặc một chuyến; đính kèm tệp vào đề xuất (gửi kèm, gỡ khi chờ duyệt, khóa sau duyệt).
// node tests/e2e/v110-xangxe.js [BASE] — cần CSDL trống
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const BASE = process.argv[2] || 'http://127.0.0.1:5080';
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
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xx-')); const csv = path.join(tmp, 'tong-hop-km-T11.csv'); fs.writeFileSync(csv, 'Ngày,Lộ trình,Km\n05/11,VP - xã A,32\n');
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#setup', { timeout: 15000 });
  await p.fill('#su_name', 'Quản Trị'); await p.fill('#su_pw', PW); await p.fill('#su_pw2', PW); await p.click('#setup button[type=submit]');
  await p.waitForSelector('#mfa .qr svg', { timeout: 30000 }); const secret = await p.evaluate(() => S.mfaStep.secret);
  await p.fill('#mf_code', totp(secret)); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#mfa .rcodes');
  await p.check('#rc_ok'); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#app', { timeout: 30000 });
  const r = p.request; const J = async x => (await x).json();
  const myId = await p.evaluate(() => S.user.id);
  await r.put(BASE + '/api/vp/employees/ns-admin', { headers: H, data: { name: 'Quản Trị', userId: myId, status: 'Đang làm việc', attendance: true } });
  await p.evaluate(() => { VP.st = null; location.hash = 'de-xuat'; }); await p.waitForSelector('[data-act="vp-req-new"]', { timeout: 15000 });

  // 1) Cả tháng qua giao diện: mặc định "Cả tháng", ô Ngày ẩn, chọn tháng, tổng km, diễn giải nhiều dòng, đính tệp
  await p.click('[data-act="vp-req-new"]'); await p.click('[data-act="vp-req-form"][data-id="Xăng xe"]'); await p.waitForSelector('#f_fmode');
  ok(await p.$eval('#f_fmode', e => e.value) === 'thang', 'Mặc định không phải cả tháng');
  ok(await p.$eval('#f_fd', e => e.closest('.fld').hidden) && !(await p.$eval('#f_mon', e => e.closest('.fld').hidden)), 'Ô ngày/tháng hiện sai khi cả tháng');
  const mon = await p.$eval('#f_mon', e => e.options[1].value); await p.selectOption('#f_mon', mon);
  await p.fill('#f_hours', '197'); await p.fill('#f_place', '05/11 VP - xã A: 32 km\n12/11 VP - xã B: 45 km');
  await p.fill('#f_reason', 'Thanh toán xăng xe'); await p.setInputFiles('#f__files', csv);
  await p.click('#mform button[type=submit]'); await p.waitForSelector('#mform', { state: 'detached', timeout: 15000 }); await p.waitForTimeout(800);
  let mine = await J(r.get(BASE + '/api/vp/requests?scope=mine', { headers: H }));
  const m1 = mine.find(x => x.type === 'Xăng xe');
  ok(m1 && m1.title === `Xăng xe tháng ${mon.slice(5)}/${mon.slice(0, 4)}` && m1.hours === 197 && m1.amount === 394000, 'Đề xuất cả tháng lưu sai: ' + JSON.stringify(m1));
  ok(m1 && m1.fromAt.startsWith(mon) && m1.place.includes('\n'), 'Tháng hoặc diễn giải nhiều dòng sai: ' + (m1 && m1.fromAt + ' / ' + JSON.stringify(m1.place)));
  let files = m1 ? await J(r.get(BASE + '/api/vp/tep/vp-de-xuat/' + m1.id, { headers: H })) : [];
  ok(files.length === 1 && files[0].name === 'tong-hop-km-T11.csv', 'Tệp đính kèm không lưu: ' + JSON.stringify(files));
  // danh sách hiện nút "1 tệp", mở xem có nút Gỡ
  await p.evaluate(() => { delete VPT.cnt['vp-de-xuat']; render(); }); await p.waitForTimeout(800);
  ok(await p.$(`[data-act="vpt-req"][data-id="${m1.id}"]`), 'Danh sách không hiện nút tệp');
  // sửa lại: vẫn nhận ra cả tháng
  await p.evaluate(id => ACT['vp-req-edit'](id), m1.id); await p.waitForSelector('#f_fmode');
  ok(await p.$eval('#f_fmode', e => e.value) === 'thang' && await p.$eval('#f_mon', e => e.value) === mon, 'Sửa đề xuất cả tháng không giữ tháng');
  await p.click('#mform [data-close]');

  // 2) Một chuyến: bắt buộc lộ trình
  await p.click('[data-act="vp-req-new"]'); await p.click('[data-act="vp-req-form"][data-id="Xăng xe"]'); await p.waitForSelector('#f_fmode');
  await p.selectOption('#f_fmode', 'chuyen'); ok(!(await p.$eval('#f_fd', e => e.closest('.fld').hidden)), 'Một chuyến không hiện ô ngày');
  await p.fill('#f_hours', '20'); await p.fill('#f_reason', 'Đi khách hàng'); await p.click('#mform button[type=submit]'); await p.waitForTimeout(500);
  ok(/lộ trình/i.test(await p.textContent('#mform_err')), 'Một chuyến không bắt lộ trình');
  await p.fill('#f_place', 'VP - UBND xã C'); await p.click('#mform button[type=submit]'); await p.waitForSelector('#mform', { state: 'detached', timeout: 15000 });
  mine = await J(r.get(BASE + '/api/vp/requests?scope=mine', { headers: H }));
  const m2 = mine.find(x => x.type === 'Xăng xe' && x.id !== m1.id); ok(m2 && !m2.title && m2.amount === 40000 && m2.place === 'VP - UBND xã C', 'Một chuyến lưu sai: ' + JSON.stringify(m2));

  // 3) Máy chủ: không ghi km thì từ chối
  ok((await r.put(BASE + '/api/vp/requests/dx-x0', { headers: H, data: { type: 'Xăng xe', fromAt: '2026-11-01T08:00:00+07:00', reason: 'x' } })).status() === 400, 'Nhận xăng xe không có km');

  // 4) Gỡ tệp khi chờ duyệt; duyệt xong thì không đính/gỡ được
  ok((await r.delete(BASE + `/api/vp/tep/vp-de-xuat/${m1.id}/${files[0].id}`, { headers: H })).ok(), 'Không gỡ được tệp');
  files = await J(r.get(BASE + '/api/vp/tep/vp-de-xuat/' + m1.id, { headers: H })); ok(files.length === 0, 'Gỡ tệp chưa mất');
  const up = await r.post(BASE + '/api/vp/tep/vp-de-xuat/' + m1.id, { headers: H, multipart: { files: { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') } } });
  ok(up.ok(), 'Đính thêm tệp lỗi ' + up.status());
  ok((await r.post(BASE + `/api/vp/requests/${m1.id}/decide`, { headers: H, data: { action: 'approve' } })).ok(), 'Không duyệt được');
  ok((await r.post(BASE + '/api/vp/tep/vp-de-xuat/' + m1.id, { headers: H, multipart: { files: { name: 'b.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') } } })).status() === 403, 'Đã duyệt vẫn đính được tệp');
  ok((await r.post(BASE + '/api/vp/tep/vp-de-xuat/khong-co', { headers: H, multipart: { files: { name: 'b.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') } } })).status() === 404, 'Đề xuất không có vẫn nhận tệp');

  await b.close();
  if (errs.length) { console.log('v110-xangxe: LỖI\n' + errs.join('\n')); process.exit(1); }
  console.log('v110-xangxe: ĐẠT');
})().catch(e => { console.error(e); process.exit(1); });
