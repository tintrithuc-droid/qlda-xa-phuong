// Kiểm thử bản 1.10.52: thao tác trên mọi màn hình. Lưu xong danh sách đổi ngay; dữ liệu tự về không xóa phần đang nhập, không làm rơi cú bấm; biểu mẫu nhập dở không mất; bấm đúp không gửi hai lần.
// node tests/e2e/v110-thao-tac.js [BASE] — cần CSDL trống
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.argv[2] || 'http://127.0.0.1:5080';
const PW = 'Admin2026', H = { 'X-QLDA': '1' };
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
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({ locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 1440, height: 1000 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#setup', { timeout: 15000 });
  await p.fill('#su_name', 'Quản Trị'); await p.fill('#su_pw', PW); await p.fill('#su_pw2', PW); await p.click('#setup button[type=submit]');
  await p.waitForSelector('#mfa .qr svg', { timeout: 30000 }); const secret = await p.evaluate(() => S.mfaStep.secret);
  await p.fill('#mf_code', totp(secret)); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#mfa .rcodes');
  await p.check('#rc_ok'); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#app', { timeout: 30000 });
  const r = p.request; const J = async x => { const y = await x; const t = await y.text(); if (!y.ok()) throw new Error(y.url() + ' ' + y.status() + ' ' + t.slice(0, 200)); return JSON.parse(t); };
  const get = () => J(r.get(BASE + '/api/vp/settings', { headers: H }));
  const imp = await J(r.post(BASE + '/api/vp/import-ework', { headers: H, multipart: { file: { name: 'ework.json', mimeType: 'application/json', buffer: fs.readFileSync(path.join(__dirname, '../fixtures/ework_mau.json')) } } }));
  await J(r.put(BASE + '/api/vp/settings', { headers: H, data: { ...await get(), inOnly: true, word: 'Nhận nhiệm vụ' } }));
  const press = async (q, sel) => { const el = q.locator(sel).first(); await el.evaluate(e => e.scrollIntoView({ block: 'center' })); const k = await el.boundingBox(); await q.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await q.mouse.down(); await q.waitForTimeout(80); await q.mouse.up(); };
  const go = async (q, h) => { await q.goto(BASE + '/?x=' + Date.now() + '#' + h); await q.waitForSelector('#content h1'); await q.waitForTimeout(700); };
  const text = q => q.textContent('#content'), sync = q => q.evaluate(() => Store.load());

  // 1) Lưu xong thì danh sách đổi ngay, không chờ lần tự đồng bộ 30 giây
  await go(p, 'cong-viec'); await p.click('[data-act="cv-add"]'); await p.waitForSelector('#mform'); const who = await p.$eval('#f_assigneeUserId', s => [...s.options].map(o => o.value).filter(Boolean)[0]);
  await p.evaluate(v => { const w = document.querySelector('#f_who'); if (w) { w.value = 'give'; w.dispatchEvent(new Event('change', { bubbles: true })); } const s = document.querySelector('#f_assigneeUserId'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, who);
  await p.fill('#f_name', 'Việc kiểm thử hiện ngay'); await p.fill('#f_due', await p.evaluate(() => addDays(TODAY, 3)));
  if (await p.$('#f_deliverable')) { await p.fill('#f_deliverable', 'Báo cáo'); await p.fill('#f_criteria', 'Đủ số liệu').catch(() => { }); }
  await p.click('#mform button[type=submit]'); await p.waitForSelector('#mform', { state: 'detached' });
  await p.click('[data-act="cv-tab"][data-id="giao"]'); await p.waitForTimeout(900);
  ok((await text(p)).includes('Việc kiểm thử hiện ngay'), 'Thêm việc xong thấy ngay trong "Tôi giao"');
  await p.click('[data-act="cv-add"]'); await p.waitForSelector('#mform');
  await p.evaluate(v => { const w = document.querySelector('#f_who'); if (w) { w.value = 'give'; w.dispatchEvent(new Event('change', { bubbles: true })); } const s = document.querySelector('#f_assigneeUserId'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, who);
  await p.fill('#f_name', 'Việc thứ hai'); await p.fill('#f_due', await p.evaluate(() => addDays(TODAY, 4))); if (await p.$('#f_deliverable')) { await p.fill('#f_deliverable', 'Báo cáo'); await p.fill('#f_criteria', 'Đủ số liệu').catch(() => { }); }
  // 2) Dữ liệu tự về khi biểu mẫu đang mở: chữ còn nguyên; bấm ra ngoài, Esc không làm mất biểu mẫu nhập dở
  await sync(p); await p.waitForTimeout(300); ok(await p.inputValue('#f_name') === 'Việc thứ hai', 'Dữ liệu tự về khi đang nhập biểu mẫu: chữ còn nguyên');
  await p.mouse.click(5, 500); await p.keyboard.press('Escape'); ok(await p.locator('#f_name').count() === 1, 'Bấm ra ngoài, bấm Esc: biểu mẫu nhập dở còn nguyên');
  // 3) Bấm đúp nút Lưu: chỉ một việc
  await p.dblclick('#mform button[type=submit]'); await p.waitForTimeout(1500);
  ok((await J(r.get(BASE + '/api/vp/viec?scope=giao&status=open', { headers: H }))).rows.filter(x => x.name === 'Việc thứ hai').length === 1, 'Bấm đúp Lưu: chỉ tạo một việc');
  ok((await text(p)).includes('Việc thứ hai'), 'Danh sách đang xem có ngay việc vừa thêm');

  // 4) Nhân sự: chọn "Mọi trạng thái" phải giữ
  await go(p, 'nhan-su'); await p.selectOption('[data-f="nss"]', ''); await p.waitForTimeout(500);
  ok(await p.$eval('[data-f="nss"]', s => s.value) === '', 'Nhân sự: chọn được "Mọi trạng thái"');
  // 4b) Đổi thiết lập ở màn này thì màn khác đã mở trước đó phải tính lại, không giữ số cũ
  const cc = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(1200); return (await text(p)).match(/Công chuẩn[^0-9]*[\d/]*[^0-9]*([\d,]+)/); };
  await go(p, 'diem-danh'); await p.click('.tabs button[data-id=bang]'); const c1 = await cc('diem-danh');
  await p.evaluate(async () => { const s = await api('GET', '/api/vp/settings'); let d = TODAY.slice(0, 8) + '01'; while ([0, 6].includes(new Date(d).getDay()) || s.holidays.some(x => x.startsWith(d))) d = addDays(d, 1); await api('PUT', '/api/vp/settings', { ...s, holidays: [...s.holidays, d + ' Nghỉ thử'] }); });
  const c2x = await cc('diem-danh'); ok(c1 && c2x && c1[1] !== c2x[1], `Thêm ngày nghỉ xong, Bảng công đã mở trước đó đổi ngay công chuẩn (${c1 && c1[1]} → ${c2x && c2x[1]})`);

  // 5) Hộp hỏi lại đóng bằng Esc coi như Hủy, bấm lại vẫn hỏi
  const emp = (await J(r.get(BASE + '/api/vp/employees', { headers: H }))).find(e => e.name === 'Trần Thị B');
  await J(r.put(BASE + `/api/vp/employees/${emp.id}/records/hs-kt1`, { headers: H, data: { kind: 'bang-cap', title: 'Bằng kiểm thử một' } })); await J(r.put(BASE + `/api/vp/employees/${emp.id}/records/hs-kt2`, { headers: H, data: { kind: 'bang-cap', title: 'Bằng kiểm thử hai' } }));

  // 6) Nhân viên mở thẳng "Hồ sơ của tôi" (không qua danh sách nhân sự): sửa, xóa bằng cấp phải có tác dụng
  const pw0 = imp.newAccounts.find(x => x.username === 'ttb').password;
  const c2 = await b.newContext({ locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 390, height: 844 } }); const q = c2.request;
  await J(q.post(BASE + '/api/auth/login', { headers: H, data: { username: 'ttb', password: pw0 } })); await q.post(BASE + '/api/auth/change-password', { headers: H, data: { old: pw0, password: 'Nhanvien2026' } });
  await J(q.post(BASE + '/api/auth/login', { headers: H, data: { username: 'ttb', password: 'Nhanvien2026' } }));
  const n = await c2.newPage(); n.setDefaultTimeout(10000); n.on('pageerror', e => errs.push('PAGEERR(NV) ' + e.message));
  await go(n, 'ho-so'); await n.click('#content .tabs button:has-text("Bằng cấp")'); await n.waitForSelector('[data-act="hs-rec"]');
  if (await n.locator('[data-act="hs-del"]').count()) {
    const n0 = await n.locator('[data-act="hs-del"]').count(); await press(n, '[data-act="hs-del"]'); await n.waitForSelector('#cf_ok'); await n.keyboard.press('Escape'); await n.waitForTimeout(200);
    await press(n, '[data-act="hs-del"]'); ok(await n.waitForSelector('#cf_ok', { timeout: 3000 }).then(() => true, () => false), 'Hồ sơ của tôi: bấm Xóa có hỏi lại, kể cả sau khi vừa đóng bằng Esc');
    await n.click('#cf_ok'); await n.waitForTimeout(1200); ok(await n.locator('[data-act="hs-del"]').count() === n0 - 1, 'Hồ sơ của tôi: xóa xong mục mất khỏi danh sách');
  } else ok(false, 'Nhân viên không có nút Xóa bằng cấp của mình');
  await n.click('[data-act="hs-rec"][data-id^="bang-cap|hs"]').catch(() => { }); ok((await n.inputValue('#f_title').catch(() => '')).startsWith('Bằng kiểm thử'), 'Hồ sơ của tôi: bấm Sửa hiện đúng nội dung đã lưu');

  // 7) Khung "Khác…": đổi nơi làm, đang ghi nội dung mà dữ liệu tự về thì khung và chữ còn nguyên
  await go(n, 'van-phong'); const kh = n.locator('[data-act="vp-quick"][data-id="khac"]');
  if (await kh.count()) { const gap = await n.evaluate(() => document.querySelector('.vp-page>.vp-quick').getBoundingClientRect().top - document.querySelector('.vp-page>.head').getBoundingClientRect().bottom);
    ok(gap >= 8, 'Khung nhận nhiệm vụ không dính tiêu đề (cách ' + gap + 'px)'); await kh.first().click(); await n.waitForSelector('#vp_note', { state: 'visible' }); await n.fill('#vp_note', 'Họp tại xã');
    ok(await n.waitForFunction(() => document.activeElement.id === 'vp_note' && !document.querySelector('#content').innerText.includes('Đang tải việc'), null, { timeout: 5000 }).then(() => true, () => false), 'Đang gõ nội dung: danh sách việc vẫn tải xong, không đứng ở "Đang tải"');
    await n.locator('#vp_note').blur(); await sync(n); await n.waitForTimeout(700);
    ok(await n.inputValue('#vp_note') === 'Họp tại xã', 'Nội dung đang ghi còn nguyên sau khi dữ liệu tự về');
    await n.check('input[name=vp_mode][value=office]'); await sync(n); await n.waitForTimeout(700); ok(await n.isVisible('input[name=vp_mode][value=khac]'), 'Đổi nơi làm: khung chọn không tự đóng'); }
  else console.log('BỎ QUA hôm nay là ngày nghỉ, không có khung nhận nhiệm vụ');
  await b.close(); if (errs.length) { console.log('LỖI:\n' + errs.join('\n')); process.exit(1); } console.log('v110-thao-tac: ĐẠT');
})().catch(e => { console.error(e); process.exit(1); });
