using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using QldaTtts.Web.Controllers;
using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Data;

namespace QldaTtts.Web.Services;

/// <summary>
/// Bản 1.10.2: lệnh thiết lập chạy trên máy chủ (chế độ một đơn vị), dành cho quản trị máy chủ khi không tiện đăng nhập giao diện.
/// Chỉ người có quyền quản trị Windows trên máy chủ chạy được (cần đọc tệp cấu hình chứa chuỗi kết nối CSDL); mọi lệnh đều ghi nhật ký.
///   --nhap-ework &lt;tệp json&gt; [--tai-khoan-ra &lt;tệp csv&gt;]   nạp dữ liệu e-work như nút "Chuyển dữ liệu từ e-work"; tài khoản mới ghi ra tệp CSV.
///        Biến môi trường QLDA_MAT_KHAU_CHUNG: mật khẩu ban đầu chung cho tài khoản mới (bắt đổi ở lần đăng nhập đầu); không có thì cấp mật khẩu tạm riêng
///   --thong-tin-don-vi &lt;tệp json&gt;                       gộp các mục Thông tin đơn vị (appName, bannerTitle…) vào cài đặt hiện có
///   --tao-khoa-chep &lt;tệp khóa&gt; [--tu-ngay yyyy-MM-dd]   tạo khóa chép chấm công sang e-work, ghi thẳng ra tệp (không in ra màn hình)
///   --doi-chieu-luong &lt;yyyy-MM&gt; [--ra &lt;tệp csv&gt;]        bản 1.10.4: đối chiếu bảng lương QLDA tính với bảng lương e-work đã chuyển (BangLuongs), ghi tệp CSV; màn hình chỉ in số người lệch
///   --chot-bo-sung-luong &lt;yyyy-MM&gt;                     bản 1.10.35: chốt các phiếu lương chưa khóa của tháng (phiếu đã khóa, đã xác nhận giữ nguyên)
///   --ghi-ung-da-tra &lt;mã DX&gt; [--ngay-tra yyyy-MM-dd]   bản 1.10.44: ghi vào sổ quỹ công ty một khoản ứng đã chi và đã trả đủ ngoài phần mềm (dòng chi + dòng hoàn ứng)
///   --tu-chot-kpi                                        bản 1.10.13: chạy ngay bước tự chốt KPI tháng trước (tác vụ nền vẫn tự chạy)
///   --nhap-phieu-luong-ework --tu yyyy-MM --den yyyy-MM [--thu]   bản 1.10.26: nạp phiếu lương đã trả trên e-work (BangLuongs) thành phiếu đã chốt, đã duyệt chi, khóa sửa; ghi đè phiếu cũ cùng tháng (không nhận tháng hiện tại)
///   --nhap-tep-ework &lt;tệp json&gt; --thu-muc &lt;thư mục site e-work&gt; [--thu]   bản 1.10.12: chép tệp đính kèm e-work (bằng cấp, CCCD, lịch họp…); --thu: chỉ đếm, không chép
/// </summary>
public static class ServerCli
{
    public const string By = "he-thong";

    public static async Task<bool> RunAsync(AppDbContext db, string[] args, FileStore? store = null)
    {
        string? Arg(string name) { var i = Array.IndexOf(args, name); return i >= 0 && i + 1 < args.Length ? args[i + 1] : null; }
        void Fail(string m) { Console.Error.WriteLine(m); Environment.Exit(1); }
        void Log(string action, string module, string target) => db.Logs.Add(new AuditLog
        {
            Id = "log-" + Guid.NewGuid().ToString("N")[..16], Ts = DateTime.UtcNow, Username = By, Action = action, Module = module,
            Target = target.Length > 500 ? target[..500] : target
        });

        // Bản 1.10.12: chép tệp đính kèm e-work (bằng cấp, CCCD, lịch họp, thông báo, đề xuất, công việc); chạy sau --nhap-ework, chạy lại không trùng
        if (args.Contains("--nhap-tep-ework"))
        {
            var file = Arg("--nhap-tep-ework"); var dirs = Arg("--thu-muc");
            if (file is null || !File.Exists(file)) Fail($"Không thấy tệp: {file}");
            if (string.IsNullOrWhiteSpace(dirs)) Fail("Thiếu --thu-muc <thư mục site e-work> (nhiều thư mục cách nhau bằng dấu ;).");
            if (store is null) Fail("Không mở được kho tệp.");
            var roots = dirs!.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            foreach (var d in roots) if (!Directory.Exists(d)) Fail($"Không thấy thư mục: {d}");
            var dry = args.Contains("--thu");
            Console.WriteLine("Đang lập chỉ mục tệp e-work…");
            var idx = new EworkFiles.Index(roots); Console.WriteLine($"Thấy {idx.Count} tệp trong {roots.Length} thư mục.");
            await using var fs = File.OpenRead(file!);
            using var doc = await JsonDocument.ParseAsync(fs);
            db.Database.SetCommandTimeout(600);
            var rep = await EworkFiles.Run(db, store!, doc.RootElement, idx, By, dry);
            if (!dry) { Log("Chép tệp đính kèm từ e-work (dòng lệnh trên máy chủ)", "Văn phòng", rep.Summary); await db.SaveChangesAsync(); }
            Console.WriteLine((dry ? "CHẠY THỬ (chưa chép gì): " : "XONG: ") + rep.Summary);
            if (rep.MissingSamples.Count > 0) Console.WriteLine("Một số tệp không tìm thấy (đường dẫn trong CSDL e-work):\n  " + string.Join("\n  ", rep.MissingSamples));
            return true;
        }

        if (args.Contains("--nhap-ework"))
        {
            var file = Arg("--nhap-ework");
            if (file is null || !File.Exists(file)) Fail($"Không thấy tệp: {file}");
            var outCsv = Arg("--tai-khoan-ra") ?? Path.Combine(Path.GetDirectoryName(Path.GetFullPath(file!))!, $"tai_khoan_moi_{DateTime.Now:yyyyMMdd_HHmm}.csv");
            await using var fs = File.OpenRead(file!);
            using var doc = await JsonDocument.ParseAsync(fs);
            // Mật khẩu ban đầu chung: quản trị gõ trên máy chủ (thiet-lap-may-chu.ps1 -MatKhauChung), truyền qua biến môi trường, không qua dòng lệnh
            var common = Environment.GetEnvironmentVariable("QLDA_MAT_KHAU_CHUNG");
            if (string.IsNullOrEmpty(common)) common = null;
            else if (!Passwords.Strong(common)) Fail("Mật khẩu ban đầu chung phải có ít nhất 8 ký tự, gồm chữ và số.");
            db.Database.SetCommandTimeout(600);
            EworkImport.Report rep;
            try { rep = await EworkImport.Run(db, doc.RootElement, By, common); }
            catch (Exception ex)
            {
                var root = ex; while (root.InnerException is not null) root = root.InnerException;
                Fail("Nạp e-work lỗi: " + root.Message + "\nChạy lại lệnh sau khi xử lý (chạy lại không sinh trùng)."); return true;
            }
            Log("Chuyển dữ liệu từ e-work (dòng lệnh trên máy chủ)", "Văn phòng", rep.Summary);
            await db.SaveChangesAsync();
            if (rep.NewAccounts.Count > 0) // 1.10.11: chỉ ghi tệp khi có tài khoản mới (chạy lại không sinh tệp)
            {
                var sb = new StringBuilder("Họ tên,Tên đăng nhập,Mật khẩu ban đầu,Phòng ban\r\n");
                string C(string? s) => "\"" + (s ?? "").Replace("\"", "\"\"") + "\"";
                foreach (var a in rep.NewAccounts) sb.Append($"{C(a.Name)},{C(a.Username)},{C(a.Password)},{C(a.Department)}\r\n");
                foreach (var l in rep.LinkedAccounts) sb.Append($"{C(l)},,{C("(tài khoản đã có, giữ mật khẩu)")},\r\n");
                await File.WriteAllTextAsync(outCsv, sb.ToString(), new UTF8Encoding(true));
                Console.WriteLine($"Tài khoản mới và mật khẩu tạm: {outCsv} (chỉ giao quản trị; người dùng đổi mật khẩu khi đăng nhập lần đầu).");
            }
            Console.WriteLine("Đã chuyển: " + rep.Summary);
            foreach (var w in rep.Warnings) Console.WriteLine("Lưu ý: " + w);
            return true;
        }

        if (args.Contains("--thong-tin-don-vi"))
        {
            var file = Arg("--thong-tin-don-vi");
            if (file is null || !File.Exists(file)) Fail($"Không thấy tệp: {file}");
            JsonObject? input = null;
            try { input = JsonNode.Parse(await File.ReadAllTextAsync(file!)) as JsonObject; } catch (JsonException e) { Fail("Tệp không đúng JSON: " + e.Message); }
            if (input is null) { Fail("Tệp phải là một đối tượng JSON."); return true; }
            var row = db.Settings.FirstOrDefault(s => s.Key == BrandingController.Key);
            JsonObject cur;
            try { cur = (row?.Value is { Length: > 0 } v ? JsonNode.Parse(v) as JsonObject : null) ?? new JsonObject(); } catch (JsonException) { cur = new JsonObject(); }
            var changed = new List<string>();
            foreach (var (k, _, max) in BrandingController.Fields)
            {
                if (!input.TryGetPropertyValue(k, out var node) || node is null) continue;
                var val = node.ToString().Trim();
                if (val.Length == 0) continue;
                if (val.Length > max) val = val[..max];
                if (k is "bannerDeco" or "printNation" && val is not ("0" or "1")) continue;
                if (k == "color" && !BrandingController.Colors.ContainsKey(val)) continue;
                if (k == "style" && val is not ("gov" or "tech")) continue;
                // Đổi lĩnh vực cần nạp danh mục theo nghề: làm trong giao diện (Quản trị hệ thống → Thông tin đơn vị)
                if (k == "field") { Console.WriteLine("Bỏ qua 'field': đổi lĩnh vực trong giao diện để nạp danh mục kèm theo."); continue; }
                cur[k] = val; changed.Add(k);
            }
            foreach (var p in input) if (!BrandingController.Fields.Any(f => f.Key == p.Key)) Console.WriteLine($"Bỏ qua mục không hỗ trợ: {p.Key}");
            if (changed.Count == 0) { Console.WriteLine("Không có mục nào thay đổi."); return true; }
            if (row is null) db.Settings.Add(new AppSetting { Key = BrandingController.Key, Value = cur.ToJsonString(), UpdatedAt = DateTime.UtcNow, UpdatedBy = By });
            else { row.Value = cur.ToJsonString(); row.UpdatedAt = DateTime.UtcNow; row.UpdatedBy = By; }
            Log("Cập nhật thông tin đơn vị (dòng lệnh trên máy chủ)", "Quản trị hệ thống", string.Join(", ", changed));
            await db.SaveChangesAsync();
            Console.WriteLine("Đã cập nhật: " + string.Join(", ", changed));
            return true;
        }

        if (args.Contains("--tao-khoa-chep"))
        {
            var file = Arg("--tao-khoa-chep");
            if (string.IsNullOrWhiteSpace(file) || file.StartsWith("--")) Fail("Cần đường dẫn tệp lưu khóa: --tao-khoa-chep <tệp>");
            var from = Arg("--tu-ngay");
            if (from is not null && !DateOnly.TryParseExact(from, "yyyy-MM-dd", out _)) Fail("--tu-ngay phải dạng yyyy-MM-dd");
            var dir = Path.GetDirectoryName(Path.GetFullPath(file!));
            if (dir is null || !Directory.Exists(dir)) Fail($"Không có thư mục: {dir}");
            var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
            await File.WriteAllTextAsync(file!, key, Encoding.ASCII);
            var s = VpSettings.Load(db);
            s.SyncKeyHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key)));
            s.SyncFrom = from ?? s.SyncFrom ?? VnTime.Now.ToString("yyyy-MM-dd");
            VpSettings.Save(db, s, By);
            Log("Tạo khóa chép chấm công sang e-work (dòng lệnh trên máy chủ)", "Điểm danh", "từ ngày " + s.SyncFrom);
            await db.SaveChangesAsync();
            Console.WriteLine($"Đã tạo khóa chép chấm công (từ ngày {s.SyncFrom}), lưu tại {Path.GetFullPath(file!)}. Khóa cũ (nếu có) hết hiệu lực.");
            return true;
        }
        if (args.Contains("--tu-chot-kpi"))
        {
            // 1.10.13: chạy ngay bước tự chốt KPI tháng trước (bình thường tác vụ nền tự chạy mỗi 15 phút)
            var done = await KpiController.AutoLockTick(db, VnTime.Now);
            if (done is null) { Console.WriteLine("Không có tháng cần tự chốt (đã chốt, đã mở chốt để sửa, tắt tự chốt, chưa đến ngày, hoặc tháng có bảng lương e-work)."); return true; }
            Log("Tự chốt KPI tháng (dòng lệnh trên máy chủ)", "KPI", done); await db.SaveChangesAsync();
            Console.WriteLine("Đã tự chốt KPI " + done); return true;
        }
        if (args.Contains("--ghi-ung-da-tra"))
        {
            var code = Arg("--ghi-ung-da-tra"); if (string.IsNullOrWhiteSpace(code)) { Fail("Cần --ghi-ung-da-tra <mã đề xuất, ví dụ DX2026-0004>"); return true; }
            DateOnly? back = Arg("--ngay-tra") is { } nt ? (DateOnly.TryParse(nt, out var dn) ? dn : null) : null;
            if (Arg("--ngay-tra") is not null && back is null) { Fail("--ngay-tra dạng yyyy-MM-dd"); return true; }
            var msg = await QuyController.RecordSettledAdvance(db, code.Trim(), back, "Hệ thống (ghi lại khoản ứng)");
            Log("Ghi lại khoản ứng đã trả (dòng lệnh trên máy chủ)", "Quỹ", msg); await db.SaveChangesAsync();
            Console.WriteLine(msg); return true;
        }
        if (args.Contains("--chot-bo-sung-luong"))
        {
            var m = Arg("--chot-bo-sung-luong");
            if (m is null || !System.Text.RegularExpressions.Regex.IsMatch(m, @"^\d{4}-\d{2}$")) { Fail("Cần --chot-bo-sung-luong yyyy-MM"); return true; }
            var n = await LuongController.LockRemaining(db, m, "Hệ thống (chốt bổ sung)");
            if (n == -2) { Fail("Bảng lương tháng " + m + " đã duyệt chi, không chốt bổ sung."); return true; }
            Log("Chốt bổ sung bảng lương (dòng lệnh trên máy chủ)", "Lương", $"Tháng {m}: {n} người"); await db.SaveChangesAsync();
            var t0 = DateTime.UtcNow.AddMinutes(-5);
            var ids = await db.Payslips.AsNoTracking().Where(x => x.Month == m && x.LockedBy == "Hệ thống (chốt bổ sung)" && x.LockedAt >= t0).Select(x => x.EmployeeId).ToListAsync();
            var names = await db.Employees.AsNoTracking().Where(e => ids.Contains(e.Id)).Select(e => e.Name).ToListAsync();
            Console.WriteLine($"Đã chốt bổ sung {n} phiếu lương tháng {m}: {string.Join(", ", names)}. Phiếu đã khóa giữ nguyên."); return true;
        }
        if (args.Contains("--tu-chot-luong"))
        {
            // 1.10.21: chạy ngay bước tự chốt bảng lương tháng trước (bình thường tác vụ nền tự chạy mỗi 15 phút)
            var done = await LuongController.AutoLockTick(db, VnTime.Now);
            if (done is null) { Console.WriteLine("Không có tháng cần tự chốt lương (đã chốt, đã mở chốt để sửa, tắt tự chốt, chưa đến ngày, hoặc tháng có bảng lương e-work)."); return true; }
            Log("Tự chốt bảng lương tháng (dòng lệnh trên máy chủ)", "Lương", done); await db.SaveChangesAsync();
            Console.WriteLine("Đã tự chốt bảng lương " + done); return true;
        }
        // Bản 1.10.26 (anh Trí 26/11): các tháng đã trả lương trên e-work cũ chốt đúng số đã trả: nạp BangLuongs thành phiếu đã chốt, đã duyệt chi
        if (args.Contains("--nhap-phieu-luong-ework"))
        {
            var tu = Arg("--tu"); var den = Arg("--den"); var thu = args.Contains("--thu");
            bool Ok(string? v) => v is not null && System.Text.RegularExpressions.Regex.IsMatch(v, @"^\d{4}-\d{2}$");
            if (!Ok(tu) || !Ok(den)) { Fail("Cần --tu yyyy-MM --den yyyy-MM"); return true; }
            var curM = VnTime.Now.ToString("yyyy-MM");
            if (string.CompareOrdinal(den, curM) >= 0) { Fail($"Không nạp tháng hiện tại hoặc sau ({curM}); tháng này tính trên phần mềm mới."); return true; }
            var emps = (await db.Employees.AsNoTracking().Where(e => e.EworkId != null).ToListAsync()).GroupBy(e => e.EworkId!).ToDictionary(g => g.Key, g => g.First());
            var rows = (await db.EworkArchive.AsNoTracking().Where(r => r.TableName == "BangLuongs").ToListAsync())
                .Select(r => JsonNode.Parse(r.Data) as JsonObject).Where(o => o is not null && Num(o!, "Nam") is { } y && Num(o!, "Thang") is { } m)
                .Select(o => (o: o!, month: $"{(int)Num(o!, "Nam")!:0000}-{(int)Num(o!, "Thang")!:00}"))
                .Where(x => string.CompareOrdinal(x.month, tu) >= 0 && string.CompareOrdinal(x.month, den) <= 0).ToList();
            decimal D(JsonObject o, params string[] ks) => (decimal)ks.Sum(k => Num(o, k) ?? 0);
            var now = DateTime.UtcNow; int add = 0, upd = 0, miss = 0; var missNames = new HashSet<string>(); var perMonth = new SortedDictionary<string, int>();
            var existing = await db.Payslips.Where(x => string.Compare(x.Month, tu!) >= 0 && string.Compare(x.Month, den!) <= 0).ToListAsync();
            foreach (var (o, month) in rows)
            {
                var uid = o["UserId"]?.ToString();
                if (uid is null || !emps.TryGetValue(uid, out var e)) { miss++; missNames.Add(o["FullName"]?.ToString() ?? uid ?? "?"); continue; }
                var s = new LuongController.Slip
                {
                    EmployeeId = e.Id, Name = e.Name, DepartmentId = e.DepartmentId, Position = e.Position, HasProfile = true, Dependents = e.Dependents,
                    Standard = D(o, "NgayCongChuan"), Paid = D(o, "NgayCongThucTe", "NgayNghiCoPhep"), LeaveDays = D(o, "NgayNghiCoPhep"), TripDays = D(o, "NgayCongTac"),
                    Absent = D(o, "NgayNghiKhongPhep"), UnpaidDays = D(o, "NgayNghiNgoaiPhep"),
                    BaseSalary = D(o, "LuongCoBan"), Allowances = D(o, "TongPhuCap"), OtPay = D(o, "TienTangCa"), TripPay = D(o, "CongTacPhi"), Bonus = D(o, "Thuong"),
                    Bhxh = D(o, "BHXH_NLD"), Bhyt = D(o, "BHYT_NLD"), Bhtn = D(o, "BHTN_NLD"), Pit = D(o, "ThueTNCN"), Advance = D(o, "TamUng"), Net = D(o, "LuongThucNhan"),
                    Note = "Đã trả trên e-work cũ (nạp nguyên số liệu bảng lương e-work)", Locked = true, LockedAt = now
                };
                s.Insurance = s.Bhxh + s.Bhyt + s.Bhtn; s.Gross = s.Net + s.Insurance + s.Pit + s.Advance;
                s.TimePay = s.Gross - s.Allowances - s.OtPay - s.TripPay - s.Bonus;
                var data = JsonSerializer.Serialize(s, new JsonSerializerOptions(JsonSerializerDefaults.Web));
                var sl = existing.FirstOrDefault(x => x.EmployeeId == e.Id && x.Month == month);
                if (sl is null) { sl = new Payslip { Id = "pl-" + Guid.NewGuid().ToString("N")[..20], EmployeeId = e.Id, Month = month }; if (!thu) db.Payslips.Add(sl); existing.Add(sl); add++; } else upd++;
                sl.Data = data; sl.Net = s.Net; sl.Bonus = 0; sl.Deduction = 0; sl.Note = s.Note;
                sl.LockedAt = now; sl.LockedBy = "Nạp từ e-work cũ"; sl.ApprovedAt = now; sl.ApprovedBy = "Đã trả trên e-work cũ"; sl.ConfirmedAt ??= now;
                perMonth[month] = perMonth.GetValueOrDefault(month) + 1;
            }
            var summary = $"{tu}..{den}: {add} phiếu mới, {upd} phiếu ghi đè, {miss} dòng e-work không có hồ sơ QLDA" + (missNames.Count > 0 ? $" ({string.Join(", ", missNames.Take(20))})" : "");
            if (thu) { db.ChangeTracker.Clear(); Console.WriteLine("THỬ (không ghi): " + summary); }
            else { Log("Nạp phiếu lương đã trả từ e-work (dòng lệnh trên máy chủ)", "Lương", summary); await db.SaveChangesAsync(); Console.WriteLine("Đã nạp: " + summary); }
            foreach (var (m, n) in perMonth) Console.WriteLine($"  {m}: {n} phiếu");
            return true;
        }
        if (args.Contains("--doi-chieu-luong"))
        {
            var month = Arg("--doi-chieu-luong");
            if (month is null || !System.Text.RegularExpressions.Regex.IsMatch(month, @"^\d{4}-\d{2}$")) { Fail("Cần tháng dạng yyyy-MM: --doi-chieu-luong 2026-10"); return true; }
            var outCsv = Arg("--ra") ?? Path.Combine(AppContext.BaseDirectory, $"doi_chieu_luong_{month}.csv");
            var (y, m) = (int.Parse(month[..4]), int.Parse(month[5..]));
            var ew = (await db.EworkArchive.AsNoTracking().Where(r => r.TableName == "BangLuongs").ToListAsync())
                .Select(r => JsonNode.Parse(r.Data) as JsonObject).Where(o => o is not null && (int?)Num(o!, "Nam") == y && (int?)Num(o!, "Thang") == m).ToList();
            if (ew.Count == 0) { Fail($"Không có bảng lương e-work tháng {month} trong dữ liệu đã chuyển."); return true; }
            var emps = await db.Employees.AsNoTracking().Where(e => e.EworkId != null).ToListAsync();
            var slips = await LuongController.ComputeFor(db, month);
            var m1 = DateOnly.Parse(month + "-01");
            var cols = new (string Name, string Ew, Func<LuongController.Slip, decimal> Q)[]
            {
                ("Lương cơ bản", "LuongCoBan", s => s.BaseSalary), ("Công chuẩn", "NgayCongChuan", s => s.Standard), ("Công hưởng lương", "NgayCongThucTe+NgayNghiCoPhep", s => s.Paid),
                ("Phụ cấp", "TongPhuCap", s => s.Allowances), ("Tăng ca", "TienTangCa", s => s.OtPay), ("Công tác phí", "CongTacPhi", s => s.TripPay),
                ("Thưởng", "Thuong", s => s.KpiBonus + s.Bonus), ("BHXH người lao động", "BHXH_NLD", s => s.Bhxh), ("BHYT người lao động", "BHYT_NLD", s => s.Bhyt),
                ("BHTN người lao động", "BHTN_NLD", s => s.Bhtn), ("Thuế TNCN", "ThueTNCN", s => s.Pit), ("Tạm ứng", "TamUng", s => s.Advance), ("Thực lĩnh", "LuongThucNhan", s => s.Net)
            };
            string C(string? v) => "\"" + (v ?? "").Replace("\"", "\"\"") + "\"";
            // 1.10.18: số viết dấu chấm thập phân (máy chủ tiếng Việt viết 23,5 làm tách cột CSV)
            string F(decimal v) => v.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture);
            var sb = new StringBuilder("Họ tên,Mục," + "e-work,QLDA,Chênh lệch\r\n");
            int lech = 0, khop = 0, thieu = 0;
            foreach (var o in ew)
            {
                var uid = o!["UserId"]?.ToString(); var name = o["FullName"]?.ToString() ?? uid;
                var e = emps.FirstOrDefault(x => x.EworkId == uid); var sl = e is null ? null : slips.FirstOrDefault(x => x.EmployeeId == e.Id);
                if (sl is null) { thieu++; sb.Append($"{C(name)},{C("Không có trên QLDA")},,,\r\n"); continue; }
                var any = false;
                foreach (var (cn, ek, q) in cols)
                {
                    var a = (decimal)ek.Split('+').Sum(k => Num(o, k) ?? 0); var b = q(sl); // 1.10.12: e-work tách ngày phép có lương khỏi NgayCongThucTe
                    var diff = b - a; var tol = cn.StartsWith("Công") ? 0.01m : 1000m; // lệch dưới 1.000 đồng do làm tròn bỏ qua
                    if (Math.Abs(diff) > tol) { any = true; sb.Append($"{C(name)},{C(cn)},{F(a)},{F(b)},{F(diff)}\r\n"); }
                }
                if (any && e is not null)
                {
                    // 1.10.12: chi tiết công để dò lệch (không có số tiền)
                    var nAtt = await db.Attendances.AsNoTracking().CountAsync(a => a.EmployeeId == e.Id && a.Date >= m1 && a.Date < m1.AddMonths(1));
                    var nOnl = await db.Attendances.AsNoTracking().CountAsync(a => a.EmployeeId == e.Id && a.Date >= m1 && a.Date < m1.AddMonths(1) && a.InPlace == "Làm việc online");
                    sb.Append($"{C(name)},{C("Chi tiết công")},{C($"e-work: thực tế {Num(o, "NgayCongThucTe") ?? 0:0.##}, phép có lương {Num(o, "NgayNghiCoPhep") ?? 0:0.##}, ngoài phép {Num(o, "NgayNghiNgoaiPhep") ?? 0:0.##}, không phép {Num(o, "NgayNghiKhongPhep") ?? 0:0.##}, công tác {Num(o, "NgayCongTac") ?? 0:0.##}")},");
                    sb.Append($"{C($"QLDA: {(e.Attendance ? "chấm công" : "không chấm công")}, {(e.Status ?? "")}, ngày có điểm danh {nAtt} (online {nOnl}), vắng {sl.Absent:0.##}, phép {sl.LeaveDays:0.##}, vượt phép {sl.LeaveOver:0.##}, không lương/ốm {sl.UnpaidDays:0.##}, bắt đầu {e.StartDate:dd/MM/yyyy}, nghỉ việc {e.EndDate:dd/MM/yyyy}")},\r\n");
                }
                if (any) lech++; else { khop++; sb.Append($"{C(name)},{C("Khớp")},,,\r\n"); }
            }
            await File.WriteAllTextAsync(outCsv, sb.ToString(), new UTF8Encoding(true));
            Log("Đối chiếu lương với e-work (dòng lệnh trên máy chủ)", "Lương", $"Tháng {month}: {khop} khớp, {lech} lệch, {thieu} không có");
            await db.SaveChangesAsync();
            Console.WriteLine($"Đối chiếu lương tháng {month}: {ew.Count} người trên e-work, {khop} khớp, {lech} có lệch, {thieu} không có trên QLDA. Chi tiết: {outCsv} (có số tiền lương: chỉ giao Kế toán, xem xong xóa).");
            // chẩn đoán (không có dữ liệu cá nhân): thiết lập thứ Bảy, công chuẩn, ngày nghỉ trong tháng
            var vsd = VpSettings.Load(db); var m0 = DateOnly.Parse(month + "-01");
            var offs = Enumerable.Range(0, m0.AddMonths(1).DayNumber - m0.DayNumber).Select(k => m0.AddDays(k)).Select(d => (d, i: VnTime.Day(d, vsd))).Where(x => x.i.Value < 1 && x.d.DayOfWeek != DayOfWeek.Sunday).Select(x => $"{x.d:dd/MM} {x.i.Kind}");
            var stdD = Enumerable.Range(0, m0.AddMonths(1).DayNumber - m0.DayNumber).Sum(k => VnTime.Day(m0.AddDays(k), vsd).Value);
            var lockedN = await db.Payslips.CountAsync(x => x.Month == month && x.LockedAt != null);
            if (lockedN > 0) Console.WriteLine($"Lưu ý: bảng lương tháng {month} đã chốt {lockedN} phiếu, đối chiếu dùng số liệu lúc chốt. Muốn tính theo thiết lập mới: Mở chốt rồi chạy lại.");
            Console.WriteLine($"Thiết lập thứ Bảy: {vsd.Saturday}{(vsd.Saturday == "cach-tuan" ? " (mốc " + vsd.SaturdayAnchor + ")" : "")}; công chuẩn tháng theo lịch: {stdD:0.#}; ngày nghỉ, nửa ngày (trừ Chủ nhật): {string.Join(", ", offs)}");
            return true;
        }
        return false;
    }

    private static double? Num(JsonObject o, string k) => o[k] is JsonValue v && double.TryParse(v.ToString(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var d) ? d : null;
}
