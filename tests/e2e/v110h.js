// Kiểm thử bản 1.10.4: phân quyền theo vai trò doanh nghiệp (Nhân viên, Trưởng phòng, Kế toán, Ban giám đốc).
// Nhân viên chỉ thấy dữ liệu Văn phòng của mình; thông tin dự án mở cho mọi vai trò (chỉ xem); tài khoản chưa có nhóm không nhận dữ liệu dự án.
// node tests/e2e/v110h.js [BASE] [tên CSDL] — cần CSDL trống, máy chủ chạy bằng /tmp/claude-0/run.sh <tên CSDL>
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const BASE = process.argv[2] || 'http://127.0.0.1:5080', DB = process.argv[3] || 'v110h';
const APP = path.join(__dirname, '../../src/QldaTtts.Web');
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
function cli(args, extraEnv = {}) {
  const env = { ...process.env, Database__Provider: 'PostgreSQL', ConnectionStrings__PostgreSQL: `Host=127.0.0.1;Database=${DB};Username=qlda;Password=qlda`,
    Storage__FilesPath: '/tmp/qlda-app/files', Storage__BackupPath: '/tmp/qlda-app/bk', ASPNETCORE_URLS: 'http://127.0.0.1:5999', ...extraEnv };
  const r = spawnSync('dotnet', ['bin/Release/net8.0/QldaTtts.Web.dll', ...args], { cwd: APP, env, encoding: 'utf8', timeout: 120000 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
const thisMonth = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'v110h-'));
  const b = await chromium.launch(); const ctx = await b.newContext(); const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#setup', { timeout: 15000 });
  await p.fill('#su_name', 'Quản Trị'); await p.fill('#su_pw', PW); await p.fill('#su_pw2', PW); await p.click('#setup button[type=submit]');
  await p.waitForSelector('#mfa .qr svg', { timeout: 30000 }); const secret = await p.evaluate(() => S.mfaStep.secret);
  await p.fill('#mf_code', totp(secret)); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#mfa .rcodes');
  await p.check('#rc_ok'); await p.click('#mfa button[type=submit]'); await p.waitForSelector('#app', { timeout: 30000 });
  const r = p.request; const J = async x => (await x).json();

  // 1) Nạp e-work: thêm Kế toán, Giám đốc, một tài khoản quản trị e-work
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/ework_luutru.json'), 'utf8').replace(/^\uFEFF/, ''));
  const base = fx.users.find(u => u.Id === 'u2');
  fx.users.push({ ...base, Id: 'u5', UserName: 'ktoan', Email: 'ktoan@tt.vn', FullName: 'Phạm Kế Toán', RoleName: 'KETOAN', PhongBan: 'pb-kd' });
  fx.users.push({ ...base, Id: 'u6', UserName: 'giamdoc', Email: 'gd@tt.vn', FullName: 'Đỗ Giám Đốc', RoleName: 'GIAMDOC', PhongBan: 'pb-kd' });
  fx.users.push({ ...base, Id: 'u7', UserName: 'qtew', Email: 'qt@tt.vn', FullName: 'Quản Trị Cũ', RoleName: 'ADMIN', PhongBan: 'pb-kd' });
  fx.luutru.QuanLyCongViecs = [];
  fx.thamso.push({ TenThamSo: 'GIO_CA_SANG', GiaTri: '8:00' }, { TenThamSo: 'GIO_HET_CA_SANG', GiaTri: '12:30' }, { TenThamSo: 'GIO_CA_CHIEU', GiaTri: '13:45' }, { TenThamSo: 'GIO_HET_CA_CHIEU', GiaTri: '17:40' });
  // 1.10.15: vai trò/chức vụ đúng như e-work Tri Thức (chức vụ có dấu tiếng Việt)
  const realRoles = [['gdthat', 'LANHDAOCOQUAN', 'Giám đốc', 'g-bgd'], ['doitruong', 'LANHDAOCOQUAN', 'Đội trưởng', 'g-nv'], ['tpketoan', 'LANHDAOPHONGKETOAN', 'Trưởng phòng', 'g-ketoan'],
    ['ketoan2', 'LANHDAOPHONGKETOAN', 'Kế toán', 'g-ketoan'], ['phogd', 'LANHDAOPHONGLAPTRINH', 'Phó giám đốc', 'g-bgd'], ['doanhnghiep', 'DOANHNGHIEP', 'Trưởng đại diện', 'g-nv'],
    ['tpvanphong', 'LANHDAOPHONGVANPHONG', 'Trưởng phòng', 'g-tp'], ['nvlaptrinh', 'NHANVIENLAPTRINH', 'Nhân viên', 'g-nv']];
  realRoles.forEach(([un, role, pos], i) => fx.users.push({ ...base, Id: 'ur' + i, UserName: un, Email: un + '@tt.vn', FullName: 'Người ' + un, RoleName: role, TenChucVu: pos, PhongBan: 'pb-kd' }));
  // thứ Bảy nghỉ luân phiên kiểu e-work: ghi từng ngày (03/10, 17/10, 31/10, 14/11, 28/11, 12/12, 26/12)
  for (const d of ['2026-10-03', '2026-10-17', '2026-10-31', '2026-11-14', '2026-11-28', '2026-12-12', '2026-12-26']) fx.ngaynghi.push({ Ngay: d + 'T00:00:00', MoTa: 'Nghỉ thứ 7' });
  const FX = path.join(tmp, 'ew.json'); fs.writeFileSync(FX, JSON.stringify(fx));
  const c = cli(['--nhap-ework', FX, '--tai-khoan-ra', path.join(tmp, 'tk.csv')], { QLDA_MAT_KHAU_CHUNG: 'TriThuc2026' });
  ok(c.code === 0 && /4 nhóm vai trò mới/.test(c.out), 'Nạp e-work / tạo nhóm vai trò lỗi: ' + c.out.slice(-600));
  ok(/Quản Trị Cũ là quản trị trên e-work: tài khoản nhận nhóm Nhân viên/.test(c.out), 'Thiếu cảnh báo tài khoản quản trị e-work');
  ok(/Thứ Bảy làm cách tuần/.test(c.out), 'Không nhận ra thứ Bảy cách tuần khi nạp');
  { const _vs = await (await r.get(BASE + '/api/vp/settings', { headers: H })).json(); const _td = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    await r.put(BASE + '/api/vp/settings', { headers: H, data: { ..._vs, workdays: [...(_vs.workdays || []), _td + ' Ngày kiểm thử'] } }); } // hôm nay luôn là ngày làm việc (ngày nghỉ không mở điểm danh)
  { const vs0 = await J(r.get(BASE + '/api/vp/settings', { headers: H })); ok(vs0.morningStart === '08:00' && vs0.morningEnd === '12:30' && vs0.afternoonStart === '13:45' && vs0.afternoonEnd === '17:40' && vs0.checkOut === '17:40', 'Giờ ca e-work chưa nạp: ' + JSON.stringify([vs0.morningStart, vs0.morningEnd, vs0.afternoonStart, vs0.afternoonEnd, vs0.checkOut])); ok(vs0.saturday === 'cach-tuan' && vs0.saturdayAnchor === '2027-01-02', 'Thiết lập thứ Bảy sau khi nạp: ' + vs0.saturday + ' ' + vs0.saturdayAnchor); }
  const all = await J(r.get(BASE + '/api/data', { headers: H }));
  const grp = id => all.groups.find(g => g.id === id); const usr = u => all.users.find(x => x.username === u);
  ok(['g-nv', 'g-tp', 'g-ketoan', 'g-bgd'].every(grp), 'Thiếu nhóm vai trò: ' + all.groups.map(g => g.id).join(','));
  const want = { nva: 'g-tp', ttb: 'g-nv', ktoan: 'g-ketoan', giamdoc: 'g-bgd', qtew: 'g-nv' };
  realRoles.forEach(([un, , , g]) => want[un] = g);
  for (const [u, g] of Object.entries(want)) ok(usr(u)?.groupId === g, `Tài khoản ${u} nhận nhóm ${usr(u)?.groupId}, cần ${g}`);
  ok(!grp('g-nv').perms['luong'] && !grp('g-nv').perms['nhan-su'] && grp('g-nv').perms['du-an'] === 'view', 'Quyền nhóm Nhân viên sai: ' + JSON.stringify(grp('g-nv').perms));
  // nạp lại không tạo trùng, không đổi nhóm đã gán
  await r.put(BASE + '/api/users/' + usr('qtew').id, { headers: H, data: { ...usr('qtew'), groupId: 'g-bgd' } });
  const c2 = cli(['--nhap-ework', FX], { QLDA_MAT_KHAU_CHUNG: 'TriThuc2026' });
  ok(c2.code === 0 && /0 nhóm vai trò mới/.test(c2.out), 'Nạp lại tạo trùng nhóm: ' + c2.out.slice(-300));

  // 2) Dự án (quản trị tạo), một tài khoản chưa có nhóm
  ok((await r.put(BASE + '/api/data/projects/da-test', { headers: H, data: { name: 'Dự án phần mềm A', code: 'PM-A' } })).ok(), 'Tạo dự án lỗi');
  const cu = await r.post(BASE + '/api/users', { headers: H, data: { username: 'khach1', name: 'Không Nhóm', password: 'Khach2026abc', groupId: 'g-nv' } });
  ok(cu.ok(), 'Tạo tài khoản lỗi: ' + await cu.text());
  // tài khoản cũ chưa có nhóm (bản trước nạp e-work khi chưa có nhóm Nhân viên): bỏ nhóm trực tiếp trong CSDL
  spawnSync('su', ['postgres', '-c', `psql -q -d ${DB} -c "UPDATE \\"Users\\" SET \\"GroupId\\"=NULL WHERE \\"Username\\"='khach1'"`], { encoding: 'utf8' });
  const nProj = (await J(r.get(BASE + '/api/data', { headers: H }))).projects.length;
  const emps = await J(r.get(BASE + '/api/vp/employees', { headers: H }));
  const E = n => emps.find(e => e.name === n);
  // hồ sơ lương để kiểm tra phạm vi xem
  for (const e of emps) await r.put(BASE + '/api/vp/luong-ho-so/' + e.id, { headers: H, data: { baseSalary: 10000000, insuranceSalary: 10000000 } });
  await r.put(BASE + '/api/vp/employees/' + E('Trần Thị B').id, { headers: H, data: { ...E('Trần Thị B'), bankAccount: '0123456789', bankName: 'MB Bank', idNumber: '001200000001' } });

  const login = async (u, pw0 = 'TriThuc2026') => { const cx = await b.newContext(); const q = cx.request;
    await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: pw0 } });
    await q.post(BASE + '/api/auth/change-password', { headers: H, data: { old: pw0, password: 'Nhanvien2026' } });
    const li = await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: 'Nhanvien2026' } });
    if (!li.ok()) await q.post(BASE + '/api/auth/login', { headers: H, data: { username: u, password: pw0 } });
    ok((await q.get(BASE + '/api/vp/state', { headers: H })).ok(), 'Không đăng nhập được ' + u); return cx; };
  const M = thisMonth();
  const role = {};
  for (const u of ['ttb', 'nva', 'ktoan', 'giamdoc']) role[u] = await login(u);
  const kh = await login('khach1', 'Khach2026abc');

  // 3) Nhân viên
  {
    const q = role.ttb.request; const d = await J(q.get(BASE + '/api/data', { headers: H }));
    ok(nProj > 1 && d.projects.length === nProj && d.projects.some(x => x.id === 'da-test'), 'Nhân viên không xem được đủ dự án: ' + d.projects.length + '/' + nProj);
    // 1.10.53 (anh Trí 29/12/2026): mọi vai trò nhập được phần dự án, có lưu vết, không xóa; không kéo theo quyền giao, nghiệm thu việc của người khác
    ok((await q.put(BASE + '/api/data/projects/da-test', { headers: H, data: { name: 'Dự án phần mềm A', code: 'PM-A' } })).ok(), 'Nhân viên không nhập được dự án'); ok((await q.delete(BASE + '/api/data/projects/da-test', { headers: H })).status() === 403, 'Nhân viên xóa được dự án');
    ok(d.logs.length === 0 && !('passwordHash' in (d.users[0] || {})), 'Nhân viên thấy nhật ký hoặc chi tiết tài khoản');
    const es = await J(q.get(BASE + '/api/vp/employees', { headers: H }));
    const other = es.find(e => e.name === 'Nguyễn Văn A'), me = es.find(e => e.name === 'Trần Thị B');
    ok(other && !('bankAccount' in other) && !('idNumber' in other), 'Nhân viên thấy tài khoản ngân hàng, CCCD của người khác');
    ok(me && me.bankAccount === '0123456789', 'Nhân viên không xem được hồ sơ của mình');
    const l = await J(q.get(BASE + `/api/vp/luong?month=${M}`, { headers: H }));
    ok(l.all === false && !l.bank && l.rows.every(x => x.employeeId === me.id), 'Nhân viên thấy lương người khác: ' + JSON.stringify(l).slice(0, 200));
    const k = await J(q.get(BASE + `/api/vp/kpi?month=${M}`, { headers: H }));
    ok((k.rows || []).every(x => x.employeeId === me.id), 'Nhân viên thấy KPI người khác');
    ok((await q.post(BASE + '/api/vp/check', { headers: H, data: { kind: 'in', mode: 'office' } })).ok(), 'Nhân viên không điểm danh được');
    ok((await q.put(BASE + '/api/vp/luong-settings', { headers: H, data: {} })).status() === 403, 'Nhân viên sửa được thiết lập lương');
    ok((await q.post(BASE + `/api/vp/luong/${M}/duyet`, { headers: H, data: { approve: true } })).status() === 403, 'Nhân viên duyệt chi lương');
    const v = await J(q.get(BASE + '/api/vp/viec?scope=all&status=all', { headers: H }));
    ok(v.perms && !v.perms.seeAll && !v.perms.boss, 'Nhân viên có quyền xem/giao mọi việc: ' + JSON.stringify(v.perms));
    // giao diện: thấy dự án, không thấy Nhân sự, Quản trị
    const pg = await role.ttb.newPage(); pg.on('pageerror', e => errs.push('PAGEERR nv ' + e.message));
    await pg.goto(BASE + '/'); await pg.waitForSelector('#app', { timeout: 30000 });
    const nav = await pg.$$eval('nav a, .side a', a => a.map(x => x.getAttribute('href')));
    ok(nav.includes('#du-an') && nav.includes('#van-phong') && !nav.includes('#nhan-su') && !nav.includes('#quan-tri'), 'Menu nhân viên sai: ' + nav.join(' '));
  }
  // 4) Tài khoản chưa có nhóm: không nhận dữ liệu dự án
  {
    const rs = await kh.request.get(BASE + '/api/data', { headers: H }); if (!rs.ok()) throw new Error('khach1 /api/data ' + rs.status() + ' ' + errs.join(' | '));
    const d = await rs.json();
    ok(d.projects.length === 0 && d.contracts.length === 0 && d.orgs.length === 0, 'Tài khoản chưa có nhóm vẫn nhận dữ liệu dự án');
  }
  // 5) Trưởng phòng: thấy phòng mình
  {
    const q = role.nva.request; const v = await J(q.get(BASE + '/api/vp/viec?scope=dept&status=all', { headers: H }));
    ok(v.perms && v.perms.managed && v.perms.managed.length === 1 && !v.perms.boss, 'Trưởng phòng không quản lý phòng: ' + JSON.stringify(v.perms));
    const l = await J(q.get(BASE + `/api/vp/luong?month=${M}`, { headers: H }));
    ok(l.all === false || (l.dept === true && l.canEdit === false && !l.bank), 'Trưởng phòng thấy bảng lương công ty'); // 1.10.21: trưởng phòng xem bảng lương phòng mình (chỉ xem)
  }
  // 6) Kế toán: lập lương, duyệt chi, xem tài khoản ngân hàng; không giao việc chính thức
  {
    const q = role.ktoan.request; const l = await J(q.get(BASE + `/api/vp/luong?month=${M}`, { headers: H }));
    ok(l.all && l.canEdit && l.canApprove && l.bank && l.bank.some(x => x.account === '0123456789'), 'Quyền lương của Kế toán sai');
    const es = await J(q.get(BASE + '/api/vp/employees', { headers: H }));
    ok(es.find(e => e.name === 'Trần Thị B').idNumber, 'Kế toán không xem được hồ sơ nhân sự');
    ok((await q.put(BASE + '/api/data/projects/da-test', { headers: H, data: { name: 'Dự án phần mềm A', code: 'PM-A' } })).ok(), 'Kế toán không nhập được dự án'); ok((await q.delete(BASE + '/api/data/projects/da-test', { headers: H })).status() === 403, 'Kế toán xóa được dự án');
    const v = await J(q.get(BASE + '/api/vp/viec?scope=all&status=all', { headers: H }));
    ok(v.perms && !v.perms.boss, 'Kế toán có quyền giao việc toàn công ty');
  }
  // 7) Ban giám đốc: làm việc như mọi người, thêm quyền
  {
    const q = role.giamdoc.request;
    ok((await q.post(BASE + '/api/vp/check', { headers: H, data: { kind: 'in', mode: 'office' } })).ok(), 'Giám đốc không điểm danh được');
    const v = await J(q.get(BASE + '/api/vp/viec?scope=all&status=all', { headers: H }));
    ok(v.perms && v.perms.boss && v.perms.seeAll, 'Giám đốc không có quyền giao việc');
    const ttb = E('Trần Thị B');
    const g = await q.post(BASE + '/api/vp/viec', { headers: H, data: { name: 'Việc Giám đốc giao', assigneeUserId: ttb.userId, level: 'Quan trọng', startDate: M + '-01', due: M + '-28' } });
    ok(g.ok(), 'Giám đốc giao việc lỗi: ' + await g.text());
    const self = await q.post(BASE + '/api/vp/viec', { headers: H, data: { name: 'Việc tự làm của Giám đốc', assigneeUserId: E('Đỗ Giám Đốc').userId, startDate: M + '-01', due: M + '-28' } });
    ok(self.ok(), 'Giám đốc tự tạo việc lỗi: ' + await self.text());
    const l = await J(q.get(BASE + `/api/vp/luong?month=${M}`, { headers: H }));
    ok(l.all && l.canApprove, 'Giám đốc không duyệt chi lương được');
    const k = await J(q.get(BASE + `/api/vp/kpi?month=${M}`, { headers: H }));
    ok((k.rows || []).length >= 4, 'Giám đốc không xem KPI toàn công ty');
    ok((await q.put(BASE + '/api/data/projects/da-test', { headers: H, data: { name: 'Dự án phần mềm A', code: 'PM-A' } })).ok(), 'Giám đốc không sửa được dự án');
    ok((await q.post(BASE + '/api/users', { headers: H, data: { username: 'thu1', name: 'Thử', password: 'Thu2026abcd' } })).status() === 403, 'Giám đốc vào được Quản trị người dùng');
  }
  // 8) Thứ Bảy làm cả ngày, cách tuần (Tri Thức): tháng 10/2026 làm 10/10, 24/10 → công chuẩn 24
  {
    const vs = await J(r.get(BASE + '/api/vp/settings', { headers: H })); vs.workdays = [];
    const bad = await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, holidays: [], saturday: 'cach-tuan', saturdayAnchor: '2026-10-11' } });
    ok(bad.status() === 400, 'Mốc cách tuần không phải thứ Bảy vẫn lưu được');
    ok((await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, holidays: [], saturday: 'cach-tuan', saturdayAnchor: '2026-10-10' } })).ok(), 'Lưu thứ Bảy cách tuần lỗi');
    const ts = await J(r.get(BASE + '/api/vp/timesheet?month=2026-10', { headers: H }));
    ok(ts.standard === 24, 'Công chuẩn 10/2026 thứ Bảy cách tuần: ' + ts.standard);
    const ts11 = await J(r.get(BASE + '/api/vp/timesheet?month=2026-11', { headers: H }));
    ok(ts11.standard === 22, 'Công chuẩn 11/2026 thứ Bảy cách tuần (làm 07/11, 21/11; lễ 24/11 tự áp dụng): ' + ts11.standard);
    ok((await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, holidays: [], saturday: 'cach-tuan', saturdayAnchor: '2026-10-10', autoLegal: false } })).ok(), 'Tắt tự áp dụng lễ lỗi');
    const ts11b = await J(r.get(BASE + '/api/vp/timesheet?month=2026-11', { headers: H }));
    ok(ts11b.standard === 23, 'Tắt tự áp dụng lễ, công chuẩn 11/2026: ' + ts11b.standard);
    ok((await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, holidays: [], saturday: 'cach-tuan', saturdayAnchor: '2026-10-10', autoLegal: true, workdays: ['2026-11-24 Đi làm hoán đổi'] } })).ok(), 'Lưu ngày đi làm lỗi');
    const ts11c = await J(r.get(BASE + '/api/vp/timesheet?month=2026-11', { headers: H }));
    ok(ts11c.standard === 23, 'Đi làm hoán đổi ngày lễ, công chuẩn 11/2026: ' + ts11c.standard);
    const ts9 = await J(r.get(BASE + '/api/vp/timesheet?month=2027-09', { headers: H }));
    ok(ts9.standard > 0, 'Công chuẩn 09/2027 lỗi');
    const st = await J(r.get(BASE + '/api/vp/state', { headers: H }));
    ok((st.settings.holidays || []).some(h => h.startsWith(new Date().getFullYear() + '-09-02')), 'Màn hình đề xuất chưa nhận ngày lễ tự áp dụng');
    // kiểu e-work: thứ Bảy làm cả ngày, thứ Bảy nghỉ ghi trong ngày nghỉ → vẫn 24, thứ Bảy nghỉ là nghỉ tuần (không phải lễ)
    ok((await r.put(BASE + '/api/vp/settings', { headers: H, data: { ...vs, saturday: 'ca-ngay', holidays: ['2026-10-03 Nghỉ thứ 7', '2026-10-17', '2026-10-31 Nghỉ thứ 7'] } })).ok(), 'Lưu kiểu e-work lỗi');
    const ts2 = await J(r.get(BASE + '/api/vp/timesheet?month=2026-10', { headers: H }));
    ok(ts2.standard === 24, 'Công chuẩn kiểu e-work: ' + ts2.standard);
  }
  await b.close();
  if (errs.length) { console.log('LỖI:\n' + errs.join('\n')); process.exit(1); }
  console.log('v110h: ĐẠT');
})().catch(e => { console.error(e); process.exit(2); });
