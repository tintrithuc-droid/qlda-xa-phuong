using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Data;

namespace QldaTtts.Web.Services;

/// <summary>Nâng cấp dữ liệu khi cài bản mới (chạy mỗi lần khởi động, không làm gì nếu đã nâng cấp).</summary>
public static class Upgrades
{
    public static void Run(AppDbContext db)
    {
        // 1) Tệp đính kèm đơn lẻ của hồ sơ pháp lý / hồ sơ thanh toán (bản cũ) chuyển sang danh sách tệp đính kèm
        var known = db.Attachments.AsNoTracking().Select(a => a.FileId).ToHashSet();
        var files = db.Files.AsNoTracking().ToDictionary(f => f.Id);
        var contractProject = db.Contracts.AsNoTracking().ToDictionary(c => c.Id, c => c.ProjectId);
        void Add(string col, string recId, string? pid, string? assetId, string? kind)
        {
            if (assetId is null || known.Contains(assetId) || !files.TryGetValue(assetId, out var f)) return;
            db.Attachments.Add(new Attachment
            {
                Id = "att-" + Guid.NewGuid().ToString("N")[..20], Collection = col, RecordId = recId, ProjectId = pid, Kind = kind,
                FileId = f.Id, FileName = f.FileName, ContentType = f.ContentType, Size = f.Size, UploadedBy = f.UploadedBy, UploadedAt = f.UploadedAt
            });
            known.Add(assetId);
        }
        foreach (var l in db.LegalDocuments.AsNoTracking().Where(l => l.AssetId != null).ToList()) Add("legal", l.Id, l.ProjectId, l.AssetId, null);
        foreach (var p in db.Payments.AsNoTracking().Where(p => p.AssetId != null).ToList())
            Add("payments", p.Id, p.ContractId != null && contractProject.TryGetValue(p.ContractId, out var pid) ? pid : null, p.AssetId, "Hồ sơ đề nghị thanh toán");

        // 2) Bổ sung giá trị danh mục mới (khi hệ thống đã có danh mục loại hồ sơ pháp lý)
        const string type = "Loại hồ sơ pháp lý";
        var cats = db.Catalogs.Where(c => c.Type == type).ToList();
        if (cats.Count > 0)
        {
            var order = cats.Max(c => c.Order);
            foreach (var v in new[] { "Quyết định điều chỉnh dự án", "Bảo lãnh tạm ứng" })
                if (!cats.Any(c => c.Value == v))
                    db.Catalogs.Add(new Catalog { Id = "cat-" + Guid.NewGuid().ToString("N")[..12], Type = type, Value = v, Order = ++order, UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        }
        db.SaveChanges();

        // Bản 1.10.14: mức công tác phí riêng từng người lấy từ bảng lương e-work đã chuyển, chạy một lần
        {
            const string key = "upgrade:1.10.14-cong-tac-phi-ework";
            if (!db.Settings.Any(x => x.Key == key))
            {
                EworkImport.TripRatesFromArchive(db).GetAwaiter().GetResult();
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.16: đơn vị chuyển từ e-work (Công ty Tri Thức) dùng "Nhận nhiệm vụ" thay điểm danh: một lượt mỗi ngày, tự chọn nơi làm,
        // không vị trí, không phiếu (anh Trí chốt 25/11/2026). Chạy một lần, sau đó sửa trong Thiết lập.
        {
            const string key = "upgrade:1.10.16-nhan-nhiem-vu";
            if (!db.Settings.Any(x => x.Key == key))
            {
                if (db.Employees.Any(e => e.EworkId != null))
                {
                    var vs = VpSettings.Load(db);
                    vs.InOnly = true; vs.Word = "Nhận nhiệm vụ"; vs.LeaveSeniorityBonus = false;
                    VpSettings.Save(db, vs, "he-thong");
                    // KPI Tri Thức (anh Trí 25/11): tự động hoàn toàn, không ai chấm tay: công việc 70 + chuyên cần 30; bỏ chấm sao nghiệm thu khỏi điểm
                    var k = QldaTtts.Web.Controllers.KpiSettings.Load(db);
                    k.Auto = true; k.WWork = 70; k.WProject = 0; k.WAttendance = 30; k.WManager = 0;
                    k.QualityFactors = new() { 1m, 1m, 1m, 1m, 1m };
                    // Công việc làm chung: chỉ 2 người điểm cao nhất toàn công ty được thưởng KPI (anh Trí chọn 25/11)
                    k.RankOn = true; k.RankCompany = true; k.RankTop = 2; k.Public = true;
                    k.Save(db, "he-thong");
                }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.17: công việc một nguồn (anh Trí duyệt 26/11/2026). Việc nhập ở tab dự án ghi người làm bằng chữ: khớp đúng họ tên hoặc tên đăng nhập
        // của một người thì gán tài khoản (KPI từ nay chỉ tính theo tài khoản); không khớp để trống cho người giao chọn lại.
        // Mức ưu tiên cũ Cao/Trung bình/Thấp đổi sang thang mức độ KPI: Cao -> mức thứ hai, còn lại -> mức đầu. Chạy một lần.
        {
            const string key = "upgrade:1.10.17-cong-viec-mot-nguon";
            if (!db.Settings.Any(x => x.Key == key))
            {
                if (QldaTtts.Web.Controllers.ViecController.Unified(db).GetAwaiter().GetResult())
                {
                    string N(string? x) => QldaTtts.Web.Controllers.KpiController.Norm(x);
                    var emps = db.Employees.Where(e => e.UserId != null).ToList();
                    var users = db.Users.ToList().ToDictionary(u => u.Id);
                    var byKey = new Dictionary<string, List<string>>();
                    foreach (var e in emps)
                        foreach (var kx in new[] { N(e.Name), users.TryGetValue(e.UserId!, out var u) ? N(u.Username) : "" }.Where(x => x.Length > 0).Distinct())
                            (byKey.TryGetValue(kx, out var l) ? l : byKey[kx] = new()).Add(e.UserId!);
                    var k = QldaTtts.Web.Controllers.KpiSettings.Load(db);
                    var names = k.Levels.Select(l => l.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
                    string? lv0 = k.Levels.ElementAtOrDefault(0)?.Name, lv1 = k.Levels.ElementAtOrDefault(1)?.Name ?? lv0;
                    foreach (var t in db.Tasks.ToList())
                    {
                        if (t.AssigneeUserId is null && N(t.Assignee) is { Length: > 0 } a && byKey.TryGetValue(a, out var ids) && ids.Distinct().Count() == 1)
                            t.AssigneeUserId = ids[0];
                        if (lv0 is not null && !names.Contains(t.Priority ?? ""))
                            t.Priority = (t.Priority ?? "").Trim() == "Cao" ? lv1 : lv0;
                    }
                }
                // lịch sử công việc e-work (cập nhật tiến độ, gia hạn, mở lại, tiến độ %, người theo dõi) từ kho lưu trữ e-work đã nạp
                QldaTtts.Web.Services.EworkImport.TaskHistory(db).GetAwaiter().GetResult();
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.24 (anh Trí 26/11/2026 "Phần dự án đã qua rồi thì cho nghiệm thu hết", "chỉ tính từ ngày mai cho phần mới"):
        // việc đã báo xong mà chưa nghiệm thu trước bản này thì nghiệm thu Đạt hàng loạt; việc cũ không tính KPI theo sản phẩm (chỉ việc có Scale).
        {
            const string key = "upgrade:1.10.24-nghiem-thu-viec-cu";
            if (!db.Settings.Any(x => x.Key == key))
            {
                var olds = db.Tasks.Where(t => t.Status == "Hoàn thành" && t.Quality == null).ToList();
                foreach (var t in olds) { t.Quality = 3; t.UpdatedAt = DateTime.UtcNow; t.UpdatedBy = "he-thong"; }
                foreach (var t in db.Tasks.Where(t => t.Assignee != null && t.Assignee.StartsWith("Đang tải")).ToList()) t.Assignee = null;
                db.Logs.Add(new AuditLog { Id = "log-" + Guid.NewGuid().ToString("N")[..16], Ts = DateTime.UtcNow, Username = "he-thong", Fullname = "Hệ thống", Action = "Nghiệm thu hàng loạt việc cũ (Đạt)", Module = "Công việc", Target = $"{olds.Count} việc đã báo xong trước bản 1.10.24" });
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.38 (anh Trí 04/12/2026): việc đã nộp đủ sản phẩm thành phần (mọi mốc Hoàn thành) mà việc chính vẫn "đang làm" thì tự chuyển Hoàn thành
        {
            const string key = "upgrade:1.10.38-viec-chinh-tu-xong";
            if (!db.Settings.Any(x => x.Key == key))
            {
                var kids = db.Tasks.Where(t => t.ParentId != null).ToList().GroupBy(t => t.ParentId!).ToDictionary(g => g.Key, g => g.ToList());
                var ids = kids.Keys.ToList(); var n = 0;
                foreach (var p in db.Tasks.Where(t => ids.Contains(t.Id)).ToList())
                    if (Controllers.ViecController.SyncParent(db, p, kids[p.Id], null, "Hệ thống", "he-thong")) n++;
                db.Settings.Add(new AppSetting { Key = key, Value = $"{DateTime.UtcNow:O} ({n} việc)", UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.24 (anh Trí 26/11/2026 "Bỏ quyền xóa của nhân viên"): nhóm Nhân viên (g-nv) được thêm, sửa phần Dự án (Điều hành, Nghiệp vụ) nhưng không xóa;
        // Trưởng phòng, Giám đốc, Quản trị vẫn xóa được. Chỉ đặt cho phân hệ nhóm đang có quyền sửa.
        {
            const string key = "upgrade:1.10.24-nv-khong-xoa";
            if (!db.Settings.Any(x => x.Key == key))
            {
                var mods = new[] { "tong-quan", "du-an", "von", "gpmb", "mo-hinh", "goi-thau", "tien-do", "nhat-ky", "khoi-luong", "nghiem-thu", "thanh-toan", "quyet-toan", "bao-cao" };
                foreach (var g in db.Groups.ToList().Where(g => !g.Admin && g.Id == "g-nv"))
                {
                    var p = new Dictionary<string, string>(g.Perms);
                    foreach (var m in mods) if (p.TryGetValue(m, out var v) && v == "edit") p[m + ":khongxoa"] = "1";
                    g.Perms = p;
                }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.46 (anh Trí 25/12/2026): nhận nhiệm vụ ngoài công ty phải có đề xuất đã duyệt; xăng xe đã trả qua lương
        // Bản 1.10.53 (anh Trí 29/12/2026: dự án phải "đảm bảo logic, tính liên kết"): "Mở quyền mọi vai trò có thể thực hiện nhập (có lưu vết)"; làm một lần
        {
            const string key = "upgrade:1.10.53-quyen-du-an";
            if (!db.Settings.Any(x => x.Key == key) && db.Employees.Any(e => e.EworkId != null)) // chưa có nhân viên e-work thì chưa đánh dấu, để đơn vị chuyển sang sau vẫn được nâng
            {
                CompanyRoles.ProjectSteps(db);
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }
        // Bản 1.10.53 (anh Trí 29/12/2026 chọn "Làm đủ như mẫu 2"): Trang chủ, Quy trình, Ứng dụng, menu 3 mục; chỉ đơn vị đã chuyển từ e-work, làm một lần
        {
            const string key = "upgrade:1.10.53-trang-chu-moi";
            if (!db.Settings.Any(x => x.Key == key))
            {
                var br = db.Settings.FirstOrDefault(x => x.Key == QldaTtts.Web.Controllers.BrandingController.Key);
                if (br?.Value is { } v && db.Employees.Any(e => e.EworkId != null))
                {
                    try
                    {
                        if (System.Text.Json.Nodes.JsonNode.Parse(v) is System.Text.Json.Nodes.JsonObject o && o["style"]?.GetValue<string>() == "tech")
                        { o["home"] = "khoi"; br.Value = o.ToJsonString(); br.UpdatedAt = DateTime.UtcNow; br.UpdatedBy = "he-thong"; }
                    }
                    catch (System.Text.Json.JsonException) { }
                }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.50 (anh Trí 28/12/2026: "6 tháng kể từ ngày nhận việc; chưa đủ 6 tháng xem như chưa tính"): chưa đủ 6 tháng thì chưa có phép năm
        {
            const string key = "upgrade:1.10.50-phep-du-6-thang-thuc-linh";
            if (!db.Settings.Any(x => x.Key == key))
            {
                if (db.Employees.Any(e => e.EworkId != null))
                { var vs = VpSettings.Load(db); if (vs.LeaveMinMonths == 0) { vs.LeaveMinMonths = 6; VpSettings.Save(db, vs, "he-thong"); } }
                // anh Trí 28/12/2026: "Tính theo lương thực lĩnh để hỗ trợ nhân viên" -> tiền phép chưa nghỉ = thực lĩnh tháng ÷ công chuẩn × số ngày
                if (db.Employees.Any(e => e.EworkId != null))
                { var ps = QldaTtts.Web.Controllers.PaySettings.Load(db); if (ps.UnusedLeaveBasis == "luong") { ps.UnusedLeaveBasis = "thuc-linh"; ps.Save(db, "he-thong"); } }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.49 (anh Trí 26/12/2026): đề xuất chi tiền phải đủ quỹ, không đủ thì đề xuất nhập quỹ trước
        {
            const string key = "upgrade:1.10.49-kiem-tra-quy";
            if (!db.Settings.Any(x => x.Key == key))
            {
                if (db.Employees.Any(e => e.EworkId != null))
                { var ps = QldaTtts.Web.Controllers.PaySettings.Load(db); if (!ps.FundCheck) { ps.FundCheck = true; ps.Save(db, "he-thong"); } }
                // anh Trí 26/12/2026: "xem như hôm nay làm sạch và chốt" -> mốc chốt sổ lúc cài bản này (26/12/2026) cho các quỹ đang có (Thịnh xác nhận tồn 395.103 đ)
                if (db.Employees.Any(e => e.EworkId != null))
                    foreach (var f in db.Funds.Where(f => !f.Closed).ToList())
                        if (!db.Settings.Any(x => x.Key == QldaTtts.Web.Controllers.QuyController.CutKey + f.Id))
                            db.Settings.Add(new AppSetting { Key = QldaTtts.Web.Controllers.QuyController.CutKey + f.Id, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.48 (anh Trí 25/12/2026: "Đỗ Hòa, Thanh, Thảo sẽ không có phép năm"): người không chấm công không có phép năm
        {
            const string key = "upgrade:1.10.48-khong-cham-cong-khong-phep";
            if (!db.Settings.Any(x => x.Key == key))
            {
                if (db.Employees.Any(e => e.EworkId != null))
                { var vs = VpSettings.Load(db); if (!vs.NoLeaveWithoutAttendance) { vs.NoLeaveWithoutAttendance = true; VpSettings.Save(db, vs, "he-thong"); } }
                // anh chốt "áp" (25/12): làm chưa đủ 6 tháng tính đến 31/12 thì không trả tiền phép chưa nghỉ (ngày phép vẫn theo tháng làm để nghỉ)
                if (db.Employees.Any(e => e.EworkId != null))
                { var ps = QldaTtts.Web.Controllers.PaySettings.Load(db); if (ps.UnusedLeaveMinMonths == 0) { ps.UnusedLeaveMinMonths = 6; ps.Save(db, "he-thong"); } }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        {
            const string key = "upgrade:1.10.46-noi-lam-va-xang-xe";
            if (!db.Settings.Any(x => x.Key == key))
            {
                if (db.Employees.Any(e => e.EworkId != null))
                {
                    var vs = VpSettings.Load(db);
                    if (vs.InOnly && (!vs.PlaceNeedsRequest || !vs.TodayPublic)) { vs.PlaceNeedsRequest = true; vs.TodayPublic = true; VpSettings.Save(db, vs, "he-thong"); }
                    // xăng xe các tháng tính lương trên e-work cũ (đến T10/2026) đã trả qua bảng lương e-work
                    var cut = VnTime.ToUtc(new DateTime(2026, 11, 1));
                    foreach (var r in db.Requests.Where(r => r.Type == "Xăng xe" && r.Status == "Đã duyệt" && r.PaidAt == null && (r.FromAt ?? r.CreatedAt) < cut).ToList())
                    { r.PaidAt = r.DecidedAt ?? r.CreatedAt; r.PaidByName = "Đã trả qua lương e-work cũ"; r.UpdatedAt = DateTime.UtcNow; r.UpdatedBy = "he-thong"; }
                    db.SaveChanges();
                    QldaTtts.Web.Controllers.QuyController.MarkPaidByPayroll(db).GetAwaiter().GetResult();
                }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.44: đề xuất tiền (tạm ứng, ứng lương, thanh toán) duyệt trước tháng 12/2026 đã chi, quyết toán ngoài phần mềm (e-work, lương T11) -> đánh dấu đã chi để không hiện "Chờ chi" ở Sổ quỹ; không ghi dòng sổ
        {
            const string key = "upgrade:1.10.44-de-xuat-cu-da-chi";
            if (!db.Settings.Any(x => x.Key == key))
            {
                var cut = VnTime.ToUtc(new DateTime(2026, 12, 1));
                var types = QldaTtts.Web.Controllers.QuyController.MoneyTypes;
                foreach (var r in db.Requests.Where(r => r.Status == "Đã duyệt" && r.PaidAt == null && types.Contains(r.Type) && (r.DecidedAt ?? r.CreatedAt) < cut).ToList())
                { r.PaidAt = r.DecidedAt ?? r.CreatedAt; r.PaidByName = "Đã chi trước khi có sổ quỹ"; r.UpdatedAt = DateTime.UtcNow; r.UpdatedBy = "he-thong"; }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.45 (anh Trí 24/12/2026): giao diện mới, màu theo logo Tri Thức, menu nền trắng; chỉ đơn vị đã chuyển từ e-work, làm một lần
        {
            const string key = "upgrade:1.10.45-giao-dien-moi";
            if (!db.Settings.Any(x => x.Key == key))
            {
                var br = db.Settings.FirstOrDefault(x => x.Key == QldaTtts.Web.Controllers.BrandingController.Key);
                if (br?.Value is { } v && db.Employees.Any(e => e.EworkId != null))
                {
                    try
                    {
                        if (System.Text.Json.Nodes.JsonNode.Parse(v) is System.Text.Json.Nodes.JsonObject o && o["style"]?.GetValue<string>() == "tech")
                        { o["color"] = "trithuc"; o["sideBg"] = "white"; br.Value = o.ToJsonString(); br.UpdatedAt = DateTime.UtcNow; br.UpdatedBy = "he-thong"; }
                    }
                    catch (System.Text.Json.JsonException) { }
                }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.44 (anh Trí chọn 24/12/2026): điểm sản phẩm KPI = 70% chất lượng + 30% khối lượng, từ KPI tháng 12/2026; chỉ đơn vị đã chuyển từ e-work
        {
            const string key = "upgrade:1.10.44-kpi-khoi-luong";
            if (!db.Settings.Any(x => x.Key == key))
            {
                if (db.Employees.Any(e => e.EworkId != null))
                {
                    var k = QldaTtts.Web.Controllers.KpiSettings.Load(db);
                    if (k.VolumeShare == 0) { k.VolumeShare = 30m; k.Save(db, "he-thong"); }
                }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.18 (anh Trí 26/11/2026): quản lý Công việc theo kết quả sản phẩm cho đơn vị đã chuyển từ e-work; KPI áp dụng từ tháng 12/2026.
        // Chất lượng nghiệm thu tính vào điểm (anh chọn): Đạt tốt 100%, Đạt 85%. Bỏ tiến độ %, bỏ chọn việc khi nhận nhiệm vụ.
        {
            const string key = "upgrade:1.10.24-cong-viec-ket-qua";
            if (!db.Settings.Any(x => x.Key == key))
            {
                if (db.Employees.Any(e => e.EworkId != null))
                {
                    var k = QldaTtts.Web.Controllers.KpiSettings.Load(db);
                    if (string.IsNullOrWhiteSpace(k.ResultFrom)) { k.ResultFrom = "2026-12"; k.GoodFactor = 1m; k.PassFactor = 0.85m; k.TrackProgress = false; k.Save(db, "he-thong"); }
                    var vs = VpSettings.Load(db); vs.DailyTasks = false; VpSettings.Save(db, vs, "he-thong");
                }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // Bản 1.10.17: đơn vị dùng "Nhận nhiệm vụ" mà dòng giới thiệu trang đăng nhập còn chữ "Điểm danh" thì đổi chữ (chạy một lần, giữ nguyên phần còn lại)
        {
            const string key = "upgrade:1.10.17-chu-dang-nhap";
            if (!db.Settings.Any(x => x.Key == key))
            {
                var vs = VpSettings.Load(db);
                var br = db.Settings.FirstOrDefault(x => x.Key == QldaTtts.Web.Controllers.BrandingController.Key);
                if (br?.Value is { } v)
                {
                    try
                    {
                        if (System.Text.Json.Nodes.JsonNode.Parse(v) is System.Text.Json.Nodes.JsonObject o)
                        {
                            var doi = false;
                            if (vs.InOnly && o["bannerText"]?.GetValue<string>() is { } t && t.Contains("Điểm danh"))
                            { o["bannerText"] = t.Replace("Điểm danh", vs.Word ?? "Nhận nhiệm vụ"); doi = true; }
                            // Địa chỉ cũ trước sắp xếp đơn vị hành chính: P. Võ Thị Sáu, Q.3 nay là phường Xuân Hòa
                            if (o["address"]?.GetValue<string>() is { } a)
                            {
                                var a2 = System.Text.RegularExpressions.Regex.Replace(a.Normalize(),
                                    @"(P\.|Phường)\s*Võ Thị Sáu\s*,\s*(Q\.|Quận)\s*3\s*,\s*(TP\.?\s*HCM|TP\.?\s*Hồ Chí Minh|Thành phố Hồ Chí Minh)\.?",
                                    "phường Xuân Hòa, TP. Hồ Chí Minh");
                                if (a2 != a) { o["address"] = a2; doi = true; }
                            }
                            if (doi) { br.Value = o.ToJsonString(); br.UpdatedAt = DateTime.UtcNow; br.UpdatedBy = "he-thong"; }
                        }
                    }
                    catch (System.Text.Json.JsonException) { }
                }
                db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
                db.SaveChanges();
            }
        }

        // 3) Phiên bản 1.1: chức năng Ban QLDA cấp xã (Luật Xây dựng 2025, NĐ 217/2026, NĐ 207/2026), chạy một lần
        CapXa(db);

        // 4) Phiên bản 1.2: trạng thái phụ lục, gắn hồ sơ thanh toán với đợt kế hoạch, chạy một lần
        V12(db);

        // 5) Vai trò Lãnh đạo xã/phường (Bí thư, Chủ tịch, Phó Chủ tịch…), chạy một lần
        LanhDaoXa(db);

        // 6) Phiên bản 1.5: trình duyệt kế hoạch tiến độ, chạy một lần
        V15(db);

        // 7) Phiên bản 1.7: đợt nghiệm thu khối lượng, quyền kiểm tra của tư vấn giám sát, quản trị chính
        V17(db);

        // 8) Phiên bản 1.8: đơn vị tính xây dựng cho bảng giá Mẫu số 11B, bảng dự toán
        V18(db);

        // 9) Bản 1.8.10: Quản trị hệ thống chỉ dành cho nhóm toàn quyền
        V1810(db);
        Owner.Ensure(db);
    }

    /// <summary>Bản 1.8.10: bỏ quyền "Quản trị hệ thống" của các nhóm không phải quản trị (bộ nhóm mẫu cũ cấp "Chỉ xem" cho Lãnh đạo Ban, Cán bộ kỹ thuật).</summary>
    private static void V1810(AppDbContext db)
    {
        const string key = "upgrade:1.8.10-quan-tri-chi-admin";
        if (db.Settings.Any(x => x.Key == key)) return;
        foreach (var g in db.Groups.ToList().Where(g => !g.Admin && g.Perms.TryGetValue("quan-tri", out var v) && v != "none"))
        {
            var p = new Dictionary<string, string>(g.Perms) { ["quan-tri"] = "none" };
            g.Perms = p; g.UpdatedAt = DateTime.UtcNow; g.UpdatedBy = "he-thong";
        }
        db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        db.SaveChanges();
    }

    /// <summary>Đơn vị tính theo định mức, đơn giá xây dựng (bảng khối lượng hợp đồng nhập từ Excel).</summary>
    public static readonly string[] ConstructionUnits = { "100m", "100m2", "100m3", "km", "kg", "lít", "viên", "tấm", "md", "trụ", "cấu kiện", "1 cấu kiện", "công", "ca", "lần", "điểm", "hố", "mối nối" };

    /// <summary>Bản 1.8: bổ sung một lần các đơn vị tính thường gặp trong bảng giá Mẫu số 11B, bảng dự toán (Quản trị có thể xóa bớt).</summary>
    private static void V18(AppDbContext db)
    {
        const string key = "upgrade:1.8-don-vi-tinh";
        if (db.Settings.Any(x => x.Key == key)) return;
        var units = db.Catalogs.Where(c => c.Type == "Đơn vị tính").ToList();
        if (units.Count == 0) return;   // hệ thống chưa khởi tạo: danh mục mẫu đã có sẵn các đơn vị này
        var order = units.Max(c => c.Order);
        foreach (var v in ConstructionUnits)
            if (!units.Any(c => string.Equals(c.Value, v, StringComparison.OrdinalIgnoreCase)))
                db.Catalogs.Add(new Catalog { Id = "cat-" + Guid.NewGuid().ToString("N")[..12], Type = "Đơn vị tính", Value = v, Order = ++order, UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        db.SaveChanges();
    }

    /// <summary>Bản 1.7: khối lượng đã nhập được gom thành đợt nghiệm thu theo hợp đồng và tên đợt (coi là đã duyệt, giữ nguyên số liệu);
    /// nhóm Tư vấn giám sát được quyền kiểm tra (xác nhận) đợt nghiệm thu, nhóm Lãnh đạo Ban được quyền duyệt.</summary>
    private static void V17(AppDbContext db)
    {
        const string key = "upgrade:1.7-dot-nghiem-thu";
        if (db.Settings.Any(x => x.Key == key)) return;
        var vols = db.Volumes.Where(v => v.BatchId == null || v.BatchId == "").ToList();
        foreach (var g in vols.Where(v => v.ContractId != null).GroupBy(v => (v.ContractId, Name: string.IsNullOrWhiteSpace(v.Period) ? "Đợt 1" : v.Period!.Trim())))
        {
            var b = new VolumeBatch
            {
                Id = "vb-" + Guid.NewGuid().ToString("N")[..16], ContractId = g.Key.ContractId, Name = g.Key.Name,
                Date = g.Max(v => v.Date), Number = g.Select(v => v.Note).FirstOrDefault(n => !string.IsNullOrWhiteSpace(n)),
                Status = "Đã duyệt", UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong"
            };
            db.VolumeBatches.Add(b);
            foreach (var v in g) v.BatchId = b.Id;
        }
        foreach (var g in db.Groups.ToList().Where(g => !g.Admin))
        {
            var p = new Dictionary<string, string>(g.Perms);
            if (g.Id == "g-site" || g.Name.Contains("giám sát", StringComparison.OrdinalIgnoreCase)) p["khoi-luong:kiemtra"] = "1";
            if (g.Id == "g-lead" || g.Name.Contains("Lãnh đạo Ban", StringComparison.OrdinalIgnoreCase)) p["khoi-luong:duyet"] = "1";
            g.Perms = p;
        }
        db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        db.SaveChanges();
    }

    /// <summary>Bản 1.5: kế hoạch tiến độ đang có được coi là đã duyệt (không đổi số liệu của đơn vị đang dùng);
    /// nhóm Lãnh đạo Ban được quyền duyệt kế hoạch tiến độ.</summary>
    private static void V15(AppDbContext db)
    {
        const string key = "upgrade:1.5-duyet-ke-hoach-tien-do";
        if (db.Settings.Any(x => x.Key == key)) return;
        foreach (var s in db.Schedule.Where(s => s.Status == null || s.Status == "").ToList()) s.Status = "Đã duyệt";
        foreach (var g in db.Groups.ToList().Where(g => !g.Admin && (g.Id == "g-lead" || g.Name.Contains("Lãnh đạo Ban", StringComparison.OrdinalIgnoreCase))))
        {
            var p = new Dictionary<string, string>(g.Perms) { ["tien-do:duyet"] = "1" };
            g.Perms = p;
        }
        db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        db.SaveChanges();
    }

    public const string LanhDaoXaName = "Lãnh đạo xã/phường";
    public const string LanhDaoXaDesc = "Bí thư, Phó Bí thư Đảng ủy; Chủ tịch, Phó Chủ tịch HĐND, UBND xã/phường (người quyết định đầu tư): theo dõi tiến độ, giải ngân, giải phóng mặt bằng, nghiệm thu, quyết toán, cảnh báo và báo cáo trên máy tính hoặc điện thoại. Chỉ xem.";

    /// <summary>Nhóm "Lãnh đạo UBND xã" mặc định đổi tên thành "Lãnh đạo xã/phường" (giữ nguyên quyền, thành viên);
    /// hệ thống chưa có nhóm này thì tạo mới với quyền chỉ xem.</summary>
    private static void LanhDaoXa(AppDbContext db)
    {
        const string key = "upgrade:1.2-lanh-dao-xa-phuong";
        if (db.Settings.Any(x => x.Key == key)) return;
        if (!db.Users.Any()) return; // chưa khởi tạo: nhóm tạo theo bộ mặc định khi khởi tạo
        var g = db.Groups.FirstOrDefault(x => x.Id == "g-ubnd");
        if (g is not null)
        {
            if (g.Name.StartsWith("Lãnh đạo UBND xã")) { g.Name = LanhDaoXaName; g.Desc = LanhDaoXaDesc; g.UpdatedAt = DateTime.UtcNow; g.UpdatedBy = "he-thong"; }
        }
        else if (!db.Groups.Any(x => x.Name == LanhDaoXaName))
        {
            var view = new[] { "tong-quan", "du-an", "von", "gpmb", "tien-do", "nghiem-thu", "thanh-toan", "quyet-toan", "bao-cao" };
            var perms = db.Groups.AsNoTracking().Where(x => x.Admin).Select(x => x.Perms).FirstOrDefault()?.Keys.Where(k => !k.Contains(':')).ToList() ?? view.ToList();
            db.Groups.Add(new UserGroup { Id = "g-ubnd", Name = LanhDaoXaName, Desc = LanhDaoXaDesc, Admin = false,
                Perms = perms.Union(view).Distinct().ToDictionary(k => k, k => view.Contains(k) ? "view" : "none"), Scope = new(),
                UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        }
        db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        db.SaveChanges();
    }

    /// <summary>
    /// Phụ lục đã nhập trước bản 1.2 coi là đã duyệt (giữ nguyên giá trị hợp đồng đang hiển thị).
    /// Hồ sơ thanh toán chưa gắn đợt kế hoạch: tự gắn theo ngày (hồ sơ đầu tiên từ 45 ngày trước hạn đợt đến trước khoảng của đợt sau),
    /// kế toán kiểm tra lại tại Quản lý thanh toán → Kế hoạch thanh toán.
    /// </summary>
    private static void V12(AppDbContext db)
    {
        const string key = "upgrade:1.2-phu-luc-dot-thanh-toan";
        if (db.Settings.Any(x => x.Key == key)) return;
        foreach (var a in db.Addenda.Where(a => a.Status == null || a.Status == "").ToList()) a.Status = "Đã duyệt";
        foreach (var a in db.Acceptances.Where(a => a.Status == null || a.Status == "").ToList()) a.Status = "Đã duyệt";
        // Quy trình trình duyệt: trạng thái "Chờ duyệt" của hồ sơ thanh toán; nhóm Lãnh đạo Ban được quyền duyệt
        var pcats = db.Catalogs.Where(c => c.Type == "Trạng thái thanh toán").ToList();
        if (pcats.Count > 0 && !pcats.Any(c => c.Value == "Chờ duyệt"))
        {
            foreach (var c in pcats.Where(c => c.Order >= 1)) c.Order++;
            db.Catalogs.Add(new Catalog { Id = "cat-" + Guid.NewGuid().ToString("N")[..12], Type = "Trạng thái thanh toán", Value = "Chờ duyệt", Order = 1, UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        }
        foreach (var g in db.Groups.ToList().Where(g => !g.Admin && (g.Id == "g-lead" || g.Name.Contains("Lãnh đạo Ban", StringComparison.OrdinalIgnoreCase))))
        {
            var p = new Dictionary<string, string>(g.Perms);
            foreach (var m in new[] { "goi-thau", "thanh-toan", "nghiem-thu" }) p[m + ":duyet"] = "1";
            g.Perms = p;
        }
        var pays = db.Payments.Where(p => p.ContractId != null).ToList();
        foreach (var g in db.PayPlans.AsNoTracking().Where(p => p.ContractId != null && p.PlanDate != null).ToList().GroupBy(p => p.ContractId))
        {
            var plans = g.OrderBy(p => p.PlanDate).ToList();
            var free = pays.Where(p => p.ContractId == g.Key && p.Date != null && p.Status != "Từ chối" && string.IsNullOrEmpty(p.PayPlanId)).OrderBy(p => p.Date).ToList();
            if (pays.Any(p => p.ContractId == g.Key && !string.IsNullOrEmpty(p.PayPlanId))) continue; // hợp đồng đã được gắn tay
            for (var i = 0; i < plans.Count; i++)
            {
                var from = plans[i].PlanDate!.Value.AddDays(-45);
                DateOnly? to = i + 1 < plans.Count ? plans[i + 1].PlanDate!.Value.AddDays(-45) : null;
                var hit = free.FirstOrDefault(p => p.Date >= from && (to is null || p.Date < to));
                if (hit is null) continue;
                hit.PayPlanId = plans[i].Id; free.Remove(hit);
            }
        }
        db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        db.SaveChanges();
    }

    /// <summary>Danh mục và quyền cho 4 phân hệ mới (kế hoạch vốn, nghiệm thu bàn giao, quyết toán, GPMB) trên hệ thống đã khởi tạo.</summary>
    private static void CapXa(AppDbContext db)
    {
        const string key = "upgrade:1.1-cap-xa";
        if (db.Settings.Any(x => x.Key == key)) return;
        if (!db.Catalogs.Any()) return; // chưa khởi tạo: danh mục mặc định do bước khởi tạo nạp đủ
        foreach (var (type, values) in NewCatalogValues)
        {
            var cats = db.Catalogs.Where(c => c.Type == type).ToList();
            var order = cats.Count > 0 ? cats.Max(c => c.Order) : -1;
            foreach (var v in values)
                if (!cats.Any(c => c.Value == v))
                    db.Catalogs.Add(new Catalog { Id = "cat-" + Guid.NewGuid().ToString("N")[..12], Type = type, Value = v, Order = ++order, UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        }
        // Kế hoạch vốn, quyết toán: cùng quyền với phân hệ thanh toán (kế toán cập nhật, lãnh đạo xem).
        // Nhóm cập nhật tiến độ/khối lượng (kỹ thuật) được cập nhật nghiệm thu, GPMB; nhóm xem dự án được xem các phân hệ mới.
        foreach (var g in db.Groups.ToList())
        {
            if (g.Admin) continue;
            var p = new Dictionary<string, string>(g.Perms);
            string Get(string m) => p.TryGetValue(m, out var v) ? v : "none";
            void Set(string m, string v) { if (!p.ContainsKey(m)) p[m] = v; }
            var pay = Get("thanh-toan"); var tech = Get("khoi-luong") == "edit" || Get("tien-do") == "edit"; var proj = Get("du-an");
            Set("von", pay);
            Set("quyet-toan", pay);
            Set("nghiem-thu", tech && Get("khoi-luong") == "edit" ? "edit" : proj != "none" ? "view" : "none");
            Set("gpmb", tech && Get("khoi-luong") == "edit" ? "edit" : proj != "none" ? "view" : "none");
            g.Perms = p;
        }
        db.Settings.Add(new AppSetting { Key = key, Value = DateTime.UtcNow.ToString("O"), UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        db.SaveChanges();
    }

    private static readonly (string Type, string[] Values)[] NewCatalogValues =
    {
        ("Vai trò của Ban", new[] { "Chủ đầu tư", "Quản lý dự án được giao", "Tư vấn quản lý dự án" }),
        ("Hình thức quản lý dự án", new[] { "Ban QLDA đầu tư xây dựng", "Chủ đầu tư thuê tư vấn quản lý dự án", "Chủ đầu tư thành lập ban trực thuộc", "Chủ đầu tư tự quản lý" }),
        ("Loại dự án", new[] { "Xây dựng mới", "Sửa chữa, cải tạo, nâng cấp", "Mua sắm", "Nhiệm vụ khác" }),
        ("Hồ sơ dự án", new[] { "Báo cáo nghiên cứu khả thi", "Báo cáo kinh tế - kỹ thuật", "Không yêu cầu (mua sắm, nhiệm vụ)" }),
        ("Nguồn vốn", new[] { "Ngân sách thành phố đầu tư trên địa bàn" }),
        ("Trạng thái dự án", new[] { "Đã bàn giao đưa vào sử dụng", "Đang quyết toán" }),
        ("Loại hồ sơ pháp lý", new[] { "Quyết định giao chủ đầu tư, giao quản lý dự án", "Quyết định giao kế hoạch vốn", "Báo cáo nghiên cứu khả thi / kinh tế - kỹ thuật",
            "Kết quả thẩm định", "Phương án bồi thường, giải phóng mặt bằng", "Biên bản nghiệm thu giai đoạn", "Biên bản nghiệm thu hoàn thành, bàn giao",
            "Báo cáo quyết toán", "Quyết định phê duyệt quyết toán" }),
        ("Hình thức lựa chọn nhà thầu", new[] { "Mua sắm trực tuyến", "Đàm phán giá", "Lựa chọn nhà thầu trong trường hợp đặc biệt", "Tham gia thực hiện của cộng đồng" }),
        ("Loại kế hoạch vốn", new[] { "Kế hoạch trung hạn 2026–2030", "Kế hoạch vốn năm", "Bổ sung kế hoạch năm", "Điều chỉnh giảm kế hoạch năm" }),
        ("Loại nghiệm thu, bàn giao", new[] { "Nghiệm thu giai đoạn thi công", "Nghiệm thu hoàn thành hạng mục", "Nghiệm thu hoàn thành công trình",
            "Kiểm tra công tác nghiệm thu (cơ quan chuyên môn)", "Bàn giao đưa vào sử dụng" }),
        ("Kết quả nghiệm thu", new[] { "Đạt", "Đạt, có tồn tại phải khắc phục", "Không đạt" }),
        ("Trạng thái quyết toán", new[] { "Đang lập hồ sơ", "Đã trình thẩm tra", "Đã phê duyệt", "Đã tất toán tài khoản" }),
    };
}
