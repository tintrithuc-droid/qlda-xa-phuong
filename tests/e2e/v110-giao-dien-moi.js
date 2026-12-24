// Kiểm thử bản 1.10.45: giao diện mới (phong cách Công nghệ): menu đủ mục và mở/gọn nhóm, ô tìm nhanh, biểu tượng đầu trang;
// phong cách Hành chính của các xã giữ nguyên khung cũ. Lựa chọn màu cũ của người dùng về «Theo đơn vị» đúng một lần.
// node tests/e2e/v110-giao-dien-moi.js [BASE] [TÀI KHOẢN] [MẬT KHẨU]: đơn vị đang dùng màu Tri Thức, tài khoản không bật 2 lớp
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:5080', U = process.argv[3] || 'giamdoc', PW = process.argv[4] || 'Mau2026abc';
const H = { 'X-QLDA': '1' }, errs = []; const ok = (c, m) => { if (!c) errs.push(m); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 800 }, locale: 'vi-VN' });
  const lr = await ctx.request.post(BASE + '/api/auth/login', { headers: H, data: { username: U, password: PW } }); if (!lr.ok()) throw new Error('Đăng nhập ' + lr.status());
  const giu = (await (await ctx.request.get(BASE + '/api/auth/ui')).json()).value;
  const ui = v => ctx.request.put(BASE + '/api/auth/ui', { headers: H, data: { value: JSON.stringify(v) } });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  const mo = async r => { await p.goto('about:blank'); await p.goto(BASE + '/#' + r); await p.waitForSelector('#nav a'); await p.waitForTimeout(1200); };
  const ds = () => p.evaluate(() => ({ ...document.documentElement.dataset }));
  try {
    await ui({ style: 'unit', mode: 'light', color: 'earth', sidebg: 'peach', side: 'light', v: 2 }); await mo('quy');
    let d = await ds(); ok(d.color === 'trithuc' && d.sidebg === 'white', 'Lựa chọn màu cũ phải về màu đơn vị: ' + d.color + '/' + d.sidebg);
    const moi = await p.$$eval('#nav a', a => a.map(x => x.textContent.trim()));
    ok(await p.$('.head.mh .mi'), 'Đầu trang phải có biểu tượng'); ok(await p.$('.quy-hero') || await p.$('.empty'), 'Sổ quỹ mới');
    const g = p.locator('.ng-h', { hasText: 'Nghiệp vụ' }); const t0 = await g.getAttribute('aria-expanded'); await g.click(); ok(await g.getAttribute('aria-expanded') !== t0, 'Bấm nhóm phải mở/gọn');
    await p.reload(); await p.waitForSelector('.ng-h'); await p.waitForTimeout(800); ok(await g.getAttribute('aria-expanded') !== t0, 'Phải nhớ nhóm mở/gọn sau khi tải lại');
    await p.keyboard.press('Control+k'); await p.fill('#mf_q', 'lich cong tac'); await p.keyboard.press('Enter'); await p.waitForTimeout(600); ok(p.url().endsWith('#lich-hop'), 'Tìm không dấu phải mở Lịch công tác: ' + p.url());
    await ui({ style: 'unit', mode: 'light', color: 'green', sidebg: 'night', side: 'dark', v: 3 }); await mo('quy');
    d = await ds(); ok(d.color === 'green' && d.sidebg === 'night', 'Người dùng tự chọn màu sau đó phải được giữ');
    await ui({ style: 'gov', mode: 'light', color: 'navy', v: 3 }); await mo('quy');
    ok(!(await p.$('.ng-h')) && !(await p.$('.mfind')) && !(await p.$('.mi')), 'Phong cách Hành chính không được có phần dựng thêm');
    const cu = await p.$$eval('#nav a', a => a.map(x => x.textContent.trim())); ok(JSON.stringify(cu) === JSON.stringify(moi), `Menu hai phong cách phải cùng số mục, cùng thứ tự (${moi.length}/${cu.length})`);
  } finally { await ctx.request.put(BASE + '/api/auth/ui', { headers: H, data: { value: giu || '{"mode":"light","v":3}' } }); await b.close(); }
  if (errs.length) { console.log('v110-giao-dien-moi: LỖI\n- ' + errs.join('\n- ')); process.exit(1); }
  console.log('v110-giao-dien-moi: ĐẠT');
})().catch(e => { console.error(e); process.exit(1); });
