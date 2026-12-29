using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Controllers;
using QldaTtts.Web.Data;

namespace QldaTtts.Web.Services;

/// <summary>
/// Bản 1.10.51 (anh Trí 28/12/2026: "nhìn tổng thể rồi vào mục nào thì vào ... có sự liên thông khi có một vấn đề phát sinh ở một khối"):
/// dòng việc: mỗi việc phát sinh là một chuỗi bước đi qua các khối (Dự án, Công việc, Tiền, Duyệt, Con người, Lịch), biết ai đang giữ.
/// Không lưu bảng riêng: tính thẳng từ dữ liệu gốc (công việc, đề xuất, sổ quỹ, hợp đồng) nên xong một bước ở bất kỳ màn hình nào thì việc tự sang người kế.
/// </summary>
public static partial class DongViec
{
    public const string DuAn = "duan", Viec = "viec", Tien = "tien", Duyet = "duyet", Nguoi = "nguoi", Lich = "lich";

    /// <summary>S: 1 xong, 0 đang ở bước này, 2 chưa tới. Auto: phần mềm tự ghi.</summary>
    public record Step(string T, string Khoi, string[] Ids, string Who, int S, bool Auto = false, DateTime? At = null);
    public class Flow
    {
        /// <summary>N, Sub: tên ngắn và dòng phụ trên Trang chủ, bảng Quy trình; T: câu đầy đủ dùng khi nhắc. Link: việc gốc của một lượt xin ý kiến.</summary>
        public string N = "", Sub = "", Link = "", From = "", Board = ""; public int Col; public decimal? Money; public List<(string K, string V)> Info = new();
        /// <summary>Pid: dự án của việc ("*" nhiều dự án; rỗng: việc Văn phòng). Home, Live, Why: dùng cho gói thầu.</summary>
        public string Pid = "", Why = ""; public bool Home, Live, Idle;
        public string Id = "", T = "", P = "", Due = ""; public bool Bad; public DateOnly? Day;
        public List<Step> Steps = new(); public string Act = "", ActL = "";
        /// <summary>Người có liên quan (ngoài người đang giữ và Ban giám đốc). OnlyHolder: việc chưa trễ, chỉ hiện với người đang giữ.</summary>
        public HashSet<string> Involved = new(); public bool OnlyHolder, Private;
        public bool Open => Steps.Any(s => s.S == 0);
        public Step Cur => Steps.FirstOrDefault(s => s.S == 0) ?? Steps.Last(s => s.S == 1);
    }

    public class Ctx
    {
        public NhacViec.Ctx N = null!; public PaySettings Ps = null!; public List<Fund> Funds = new(); public Dictionary<string, decimal> Balance = new();
        public List<Request> Unpaid = new(), Rejected = new(); public Dictionary<string, string> Projects = new();
        public HashSet<string> Admins = new(), Accountants = new(), Off = new(); public List<TaskLog> Ext = new();
        public Dictionary<string, List<Yk>> Opinions = new(); public Gd G = null!; public HashSet<string> Edit = new();
        public bool SeeAll(string uid) => N.Directors.Contains(uid) || Admins.Contains(uid);
        public Employee? Emp(string? id) => id is null ? null : N.EmpById.GetValueOrDefault(id);
        public string Name(string? uid) => uid is null ? "" : N.Names.GetValueOrDefault(uid) ?? "";
    }

    /// <summary>Bản 1.10.53: xin ý kiến người khác về một việc đang giữ (nút Chuyển tiếp). B: bước lúc hỏi; việc sang bước khác thì câu hỏi hết hiệu lực. Lưu ở Settings "dong-yk:{mã việc}".</summary>
    public record Yk(string Id, string By, string To, string Q, DateTime At, string B, string? A = null, DateTime? AAt = null);
    public const string YkKey = "dong-yk:";
    public static List<Yk> YkRead(string? v) { try { return string.IsNullOrEmpty(v) ? new() : System.Text.Json.JsonSerializer.Deserialize<List<Yk>>(v) ?? new(); } catch (System.Text.Json.JsonException) { return new(); } }

    public static async Task<Ctx> Load(AppDbContext db, DateOnly today)
    {
        var c = new Ctx { N = await NhacViec.Load(db, today), Ps = PaySettings.Load(db) };
        c.Off = await StaffFilter.LockedUsers(db);
        c.Funds = await db.Funds.AsNoTracking().Where(f => !f.Closed).OrderBy(f => f.CreatedAt).ToListAsync();
        c.Balance = (await db.FundEntries.AsNoTracking().GroupBy(x => x.FundId).Select(g => new { g.Key, B = g.Sum(x => x.Kind == "thu" ? x.Amount : -x.Amount) }).ToListAsync()).ToDictionary(x => x.Key, x => x.B);
        await QuyController.MarkPaidByPayroll(db);
        var types = QuyController.MoneyTypes.Append("Nhập quỹ").ToArray();
        c.Unpaid = (await db.Requests.AsNoTracking().Where(r => r.Status == "Đã duyệt" && r.PaidAt == null && types.Contains(r.Type)).OrderBy(r => r.DecidedAt).ToListAsync()).Where(r => !QuyController.ViaPayroll(r, c.Ps)).ToList();
        var since = DateTime.UtcNow.AddDays(-14);
        c.Rejected = await db.Requests.AsNoTracking().Where(r => r.Status == "Từ chối" && r.DecidedAt >= since).ToListAsync();
        c.Projects = await db.Projects.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.Name);
        c.Ext = await db.TaskLogs.AsNoTracking().Where(l => l.Kind == "xin-gia-han" && l.State == "Chờ duyệt").ToListAsync();
        c.Opinions = (await db.Settings.AsNoTracking().Where(x => x.Key.StartsWith(YkKey)).ToListAsync()).ToDictionary(x => x.Key[YkKey.Length..], x => YkRead(x.Value));
        var groups = await db.Groups.AsNoTracking().ToListAsync();
        var users = await db.Users.AsNoTracking().Where(u => u.Active && u.GroupId != null).ToListAsync();
        var adm = groups.Where(g => g.Admin).Select(g => g.Id).ToHashSet();
        var acc = groups.Where(g => !g.Admin && g.Perms.TryGetValue("luong", out var v) && v == "edit").Select(g => g.Id).ToHashSet();
        c.Admins = users.Where(u => adm.Contains(u.GroupId!)).Select(u => u.Id).ToHashSet();
        c.Accountants = users.Where(u => acc.Contains(u.GroupId!) && !c.Off.Contains(u.Id)).Select(u => u.Id).ToHashSet();
        // Giám đốc cũng có quyền sửa lương nhưng không giữ bước chi tiền khi đã có kế toán
        if (c.Accountants.Any(u => !c.N.Directors.Contains(u))) c.Accountants.RemoveWhere(c.N.Directors.Contains);
        foreach (var u in users) if (groups.FirstOrDefault(g => g.Id == u.GroupId) is { } ug) foreach (var m in new[] { "goi-thau", "nghiem-thu", "thanh-toan", "quyet-toan" }) if (ug.Admin || ug.Perms.TryGetValue(m, out var v) && v == "edit") c.Edit.Add(u.Id + "|" + m);
        c.G = await LoadGd(db, today); await LoadWf(db, c, users, groups);
        return c;
    }

    private static string Short(string? s, int n = 90) { s = (s ?? "").Trim(); return s.Length > n ? s[..(n - 1)] + "…" : s; }
    public static string Vnd(decimal? v) => (v ?? 0).ToString("#,0", System.Globalization.CultureInfo.GetCultureInfo("vi-VN")) + "\u00a0đ";

    // ---------- ai giữ việc
    private static string[] Bosses(Ctx c) { var d = c.N.Directors.Where(u => !c.Off.Contains(u)).ToArray(); return d.Length > 0 ? d : c.Admins.ToArray(); }
    private static Department? DeptOf(Ctx c, string? uid) => uid is not null && c.N.EmpByUser.TryGetValue(uid, out var e) ? c.N.Depts.FirstOrDefault(d => d.Id == e.DepartmentId) : null;
    private static string[] HeadsOf(Ctx c, Department? d, string? except) =>
        d is null ? Array.Empty<string>() : new[] { d.ManagerUserId, d.DeputyUserId }.Where(u => u is not null && u != except && !c.Off.Contains(u!)).Select(u => u!).Distinct().ToArray();

    /// <summary>Người duyệt một đề xuất: trưởng phòng (hoặc người cùng phụ trách); đề xuất của chính trưởng phòng và đề xuất nhập quỹ do Ban giám đốc duyệt.</summary>
    public static string[] Approvers(Ctx c, Request r)
    {
        var uid = c.Emp(r.EmployeeId)?.UserId; var d = DeptOf(c, uid) ?? c.N.Depts.FirstOrDefault(x => x.Id == c.Emp(r.EmployeeId)?.DepartmentId);
        if (r.Type == "Nhập quỹ" || d is null || (uid is not null && (uid == d.ManagerUserId || uid == d.DeputyUserId))) return Not(Bosses(c), uid, c);
        var h = HeadsOf(c, d, uid); return h.Length > 0 ? h : Not(Bosses(c), uid, c);
    }
    /// <summary>Không ai tự duyệt đề xuất của mình; công ty chỉ có một Giám đốc thì đề xuất của Giám đốc do quản trị duyệt.</summary>
    private static string[] Not(string[] xs, string? uid, Ctx c) { var r = xs.Where(x => x != uid).ToArray(); return r.Length > 0 ? r : c.Admins.Where(x => x != uid).ToArray(); }

    public static Fund? FundOf(Ctx c, Request r)
    {
        if (r.FundId is not null && c.Funds.FirstOrDefault(f => f.Id == r.FundId) is { } own) return own;
        var dept = c.Emp(r.EmployeeId)?.DepartmentId;
        return (dept is null ? null : c.Funds.FirstOrDefault(f => f.DepartmentId == dept)) ?? c.Funds.FirstOrDefault(f => f.DepartmentId == null);
    }
    private static string[] Keepers(Ctx c, Fund? f)
    {
        if (f?.KeeperUserId is { } k && !c.Off.Contains(k)) return new[] { k };
        if (f?.DepartmentId is { } d && HeadsOf(c, c.N.Depts.FirstOrDefault(x => x.Id == d), null) is { Length: > 0 } h) return h;
        return c.Accountants.Count > 0 ? c.Accountants.ToArray() : Bosses(c);
    }
    private static string[] Reviewers(Ctx c, ProjectTask t)
    {
        if (t.AssignedByUserId is { } a && a != t.AssigneeUserId && !c.Off.Contains(a)) return new[] { a };
        var d = DeptOf(c, t.AssigneeUserId);
        if (d is not null && t.AssigneeUserId != d.ManagerUserId && t.AssigneeUserId != d.DeputyUserId && HeadsOf(c, d, t.AssigneeUserId) is { Length: > 0 } h) return h;
        return Not(Bosses(c), t.AssigneeUserId, c);
    }

    private static Step S(Ctx c, string t, string khoi, string[] ids, int s) => new(t, khoi, ids, string.Join(", ", ids.Take(2).Select(c.Name).Where(x => x.Length > 0)) + (ids.Length > 2 ? "…" : ""), s);
    private static Step Auto(string t, string khoi) => new(t, khoi, Array.Empty<string>(), "Tự động", 2, true);

    /// <summary>Bước sau khi đề xuất được duyệt.</summary>
    private static List<Step> After(Ctx c, Request r, int s)
    {
        var res = new List<Step>(); var f = FundOf(c, r);
        if (r.Type == "Nhập quỹ") res.Add(S(c, "Ghi nhập quỹ", Tien, Keepers(c, f), s));
        else if (QuyController.NeedsFund(r, c.Ps)) res.Add(S(c, "Chi tiền", Tien, Keepers(c, f), s));
        else if (QuyController.MoneyTypes.Contains(r.Type)) res.Add(Auto("Trả qua lương", Tien));
        else if (r.Type == "Tăng ca") res.Add(Auto("Cộng vào lương", Tien));
        else if (r.Type is "Công tác" or "Làm việc online" or "Quên điểm danh" or "Đi muộn, về sớm" || VpCalc.LeaveTypes.Contains(r.Type)) res.Add(Auto("Ghi bảng công", Nguoi));
        if (r.ProjectId is not null && r.Amount is > 0 && r.Type != "Nhập quỹ") res.Add(Auto("Ghi chi phí dự án", DuAn));
        return res;
    }
    private static string Title(Ctx c, Request r)
    {
        var who = c.Emp(r.EmployeeId)?.Name ?? ""; var amt = r.Amount is > 0 ? " " + Vnd(r.Amount) : "";
        var what = Short(!string.IsNullOrWhiteSpace(r.Title) ? r.Title : r.Reason, 70);
        return $"{r.Type}{amt}, {who}" + (what.Length > 0 && what != r.Type ? ": " + what : "");
    }
    private static string Sub(Ctx c, Request r)
    {
        if (r.ProjectId is not null && c.Projects.TryGetValue(r.ProjectId, out var p)) return p;
        if (r.FromAt is not { } f || QuyController.MoneyTypes.Contains(r.Type) || r.Type == "Nhập quỹ") return r.Code;
        var a = DateOnly.FromDateTime(VnTime.ToVn(f)); var b = r.ToAt is { } t ? DateOnly.FromDateTime(VnTime.ToVn(t)) : a;
        return a == b ? $"Ngày {a:dd/MM}" : $"{a:dd/MM} đến {b:dd/MM}";
    }
    private static int Waited(Ctx c, DateTime? at) => at is { } x ? Math.Max(0, c.N.Today.DayNumber - DateOnly.FromDateTime(VnTime.ToVn(x)).DayNumber) : 0;
    private static string WaitText(int n) => n == 0 ? "Hôm nay" : $"Chờ {n} ngày";
    private static string DueText(int left) => left < 0 ? $"Trễ {-left} ngày" : left == 0 ? "Hạn hôm nay" : $"Còn {left} ngày";

    /// <summary>Mọi dòng việc đang mở của đơn vị.</summary>
    /// <param name="board">cho bảng Quy trình: lấy cả việc đang làm chưa tới ngày nhắc.</param>
    public static List<Flow> All(Ctx c, bool board = false)
    {
        var res = new List<Flow>(); var n = c.N; var today = n.Today;
        var extByTask = c.Ext.GroupBy(l => l.TaskId).ToDictionary(g => g.Key, g => g.OrderByDescending(l => l.At).First());
        foreach (var t in n.Open.Where(t => t.AssigneeUserId is not null && t.Status != "Đã hủy" && !n.Containers.Contains(t.Id)))
        {
            var me = new[] { t.AssigneeUserId! }; var rv = Reviewers(c, t); var self = ViecController.NoReviewer(t);
            var p = t.ProjectId is not null && c.Projects.TryGetValue(t.ProjectId, out var pn) ? pn : "Việc nội bộ";
            var inv = new HashSet<string>(rv) { t.AssigneeUserId! }; if (t.AssignedByUserId is { } ab) inv.Add(ab);
            foreach (var h in HeadsOf(c, DeptOf(c, t.AssigneeUserId), null)) inv.Add(h);
            Flow F(string id, string due, bool bad, string act, string actL, params Step[] st) => new() { Id = id, T = Short(t.Name, 140), N = Short(t.Name, 140), Sub = p, Pid = t.ProjectId ?? "", Board = !id.StartsWith("viec:") ? "" : t.ProjectId is null ? "nb" : "sp", Col = act.StartsWith("nghiem-thu|") ? 1 : 0, Info = TaskInfo(c, t, p),
                From = act.StartsWith("nop|") ? t.AssignedByUserId ?? t.AssigneeUserId! : t.AssigneeUserId!, P = p, Due = due, Bad = bad, Day = t.Due, Act = act, ActL = actL, Steps = st.ToList(), Involved = inv };
            var open = ViecController.Open.Contains(t.Status ?? "Chưa bắt đầu");
            if (ViecController.PendingReview(t, today, n.Vs, n.Containers))
                res.Add(F("viec:" + t.Id, WaitText(t.ReportedAt is { } ra ? Waited(c, ra) : t.DoneDate is { } dd ? Math.Max(0, today.DayNumber - dd.DayNumber) : 0), false, "nghiem-thu|" + t.Id, "Nghiệm thu",
                    S(c, "Nộp sản phẩm", Viec, me, 1), S(c, "Nghiệm thu", Viec, rv, 0), Auto("Tính KPI", Viec)));
            else if (open && extByTask.TryGetValue(t.Id, out var x))
                res.Add(F("viec:" + t.Id, WaitText(Waited(c, x.At)), t.Due < today, "xem|" + t.Id, "Duyệt gia hạn",
                    S(c, "Xin gia hạn", Viec, me, 1), S(c, "Duyệt gia hạn", Viec, rv, 0), S(c, "Nộp sản phẩm", Viec, me, 2)));
            else if (open && (board || t.Due is { } d0 && d0.DayNumber - today.DayNumber <= n.RemindDays))
            {
                var late = t.Due < today;
                var f = F("viec:" + t.Id, t.Due is { } due ? DueText(due.DayNumber - today.DayNumber) : "Chưa có hạn", late, "nop|" + t.Id, "Nộp sản phẩm",
                    self ? new[] { S(c, "Hoàn thành", Viec, me, 0) } : new[] { S(c, "Nộp sản phẩm", Viec, me, 0), S(c, "Nghiệm thu", Viec, rv, 2), Auto("Tính KPI", Viec) });
                f.OnlyHolder = !late; res.Add(f);
            }
            if (t.Arising && t.ArisingConfirmedAt is null && open)
                res.Add(F("xacnhan:" + t.Id, WaitText(0), false, "xem|" + t.Id, "Xác nhận việc", S(c, "Tự tạo việc", Viec, me, 1), S(c, "Xác nhận", Viec, rv, 0), S(c, "Nộp sản phẩm", Viec, me, 2)));
        }

        foreach (var r in n.Pending)
        {
            var uid = c.Emp(r.EmployeeId)?.UserId; var ap = Approvers(c, r); var w = Waited(c, r.UpdatedAt ?? r.CreatedAt);
            var f = new Flow { Id = "dx:" + r.Id, T = Title(c, r), P = Sub(c, r), Due = WaitText(w), Bad = w >= 3, Act = "duyet|" + r.Id, ActL = "Duyệt" }; Req(c, f, r, ap.Length > 0 && ap.All(u => c.N.Directors.Contains(u) || c.Admins.Contains(u)) ? 2 : 1);
            f.Steps.Add(S(c, "Gửi đề xuất", Duyet, uid is null ? Array.Empty<string>() : new[] { uid }, 1) with { At = r.CreatedAt }); f.Steps.Add(S(c, "Duyệt", Duyet, ap, 0)); f.Steps.AddRange(After(c, r, 2));
            if (uid is not null) f.Involved.Add(uid); res.Add(f);
        }
        foreach (var r in c.Rejected.Where(r => c.Emp(r.EmployeeId)?.UserId is not null))
        {
            var uid = c.Emp(r.EmployeeId)!.UserId!;
            var f = new Flow { Id = "dx:" + r.Id, T = Title(c, r), P = "Không duyệt" + (string.IsNullOrWhiteSpace(r.DecisionNote) ? "" : ": " + Short(r.DecisionNote, 80)), Due = "Trả lại", Act = "sua|" + r.Id, ActL = "Sửa và gửi lại", OnlyHolder = true,
                Steps = { S(c, "Sửa và gửi lại", Duyet, new[] { uid }, 0), S(c, "Duyệt", Duyet, Approvers(c, r), 2) } }; Req(c, f, r, 0); f.Sub = f.P; if (r.ApproverUserId is { } au) f.Involved.Add(au); res.Add(f);
        }

        // đã duyệt, chờ người giữ quỹ chi (hoặc ghi nhập)
        foreach (var g in c.Unpaid.GroupBy(r => FundOf(c, r)?.Id ?? ""))
        {
            var fund = c.Funds.FirstOrDefault(f => f.Id == g.Key); var kp = Keepers(c, fund); var pays = g.Where(r => r.Type != "Nhập quỹ").ToList();
            foreach (var r in g)
            {
                var uid = c.Emp(r.EmployeeId)?.UserId; var w = Waited(c, r.DecidedAt); var isIn = r.Type == "Nhập quỹ";
                var f = new Flow { Id = "dx:" + r.Id, T = Title(c, r), P = Sub(c, r), Due = WaitText(w), Bad = w >= 7, Act = $"{(isIn ? "nhap" : "chi")}|{r.Id}|{fund?.Id}", ActL = isIn ? "Ghi nhập quỹ" : "Chi tiền" }; Req(c, f, r, 3);
                f.Steps.Add(S(c, "Gửi đề xuất", Duyet, uid is null ? Array.Empty<string>() : new[] { uid }, 1) with { At = r.CreatedAt });
                f.Steps.Add(new Step("Duyệt", Duyet, r.ApproverUserId is null ? Array.Empty<string>() : new[] { r.ApproverUserId }, r.ApproverName ?? "", 1, false, r.DecidedAt)); f.Steps.AddRange(After(c, r, 0));
                if (uid is not null) f.Involved.Add(uid); if (r.ApproverUserId is not null) f.Involved.Add(r.ApproverUserId);
                res.Add(f);
            }
            if (fund is null || pays.Count == 0) continue;
            var need = pays.Sum(r => r.Amount ?? 0); var bal = c.Balance.GetValueOrDefault(fund.Id); var lack = need - bal;
            var asked = n.Pending.Concat(c.Unpaid).Any(r => r.Type == "Nhập quỹ" && FundOf(c, r)?.Id == fund.Id);
            if (lack > 0 && !asked)
                res.Add(new Flow { Id = "quy:" + fund.Id, N = $"{fund.Name} thiếu {Vnd(lack)}", Sub = $"Chờ chi {pays.Count} đề xuất · tồn {Vnd(bal)}", Board = "tt", Money = lack, Info = { ("Quỹ", fund.Name), ("Tồn quỹ", Vnd(bal)), ("Chờ chi", $"{Vnd(need)} ({pays.Count} đề xuất)"), ("Còn thiếu", Vnd(lack)) }, T = $"{fund.Name} thiếu {Vnd(lack)} để chi {pays.Count} đề xuất đã duyệt", P = "Tồn " + Vnd(bal), Due = "Cần nhập quỹ", Bad = true, Act = $"nhapquy|{lack:0}|{fund.Id}", ActL = "Đề xuất nhập quỹ",
                    Steps = { new Step("Đề xuất đã duyệt", Duyet, Array.Empty<string>(), $"{pays.Count} đề xuất", 1), S(c, "Đề xuất nhập quỹ", Tien, kp, 0), S(c, "Duyệt nhập quỹ", Duyet, Bosses(c), 2), S(c, "Chi tiền", Tien, kp, 2) } });
        }

        // hợp đồng: hết hạn, sắp hết hạn, thiếu số hoặc ngày ký
        var packed = c.G.Ct.Values.GroupBy(k => k.PackageId!).Select(k => k.First()).Join(Packs(c), k => "gt:" + k.PackageId, f => f.Id, (k, f) => (k.Id, f.Col)).ToDictionary(x => x.Id, x => x);
        res.AddRange(PackNeeds(c, board));
        foreach (var g in n.Alerts.GroupBy(a => (Mgr: a.Manager is { } m && !c.Off.Contains(m) ? m : "", No: a.It.Id?.EndsWith(":so") == true)))
        {
            var ids = g.Key.Mgr != "" ? new[] { g.Key.Mgr } : n.Heads.Where(u => !c.Off.Contains(u)).ToArray() is { Length: > 0 } h ? h : Bosses(c);
            if (g.Key.No && g.Count() > 1)
            { res.Add(new Flow { Id = "hdso:" + g.Key.Mgr, Pid = "*", N = $"{g.Count()} hợp đồng chưa có số hoặc ngày ký", Sub = "Dữ liệu dự án", T = $"{g.Count()} hợp đồng chưa có số hoặc ngày ký", P = "Dữ liệu dự án", Due = "Bổ sung", Act = "cb|", ActL = "Mở danh sách", Involved = n.Heads.ToHashSet(), Steps = { S(c, "Bổ sung số, ngày ký", DuAn, ids, 0) } }); continue; }
            foreach (var a in g)
            {
                var cid = (a.It.Id ?? "").Split(':')[0]; var due = DateOnly.TryParse(a.It.Due, out var dd) ? dd : (DateOnly?)null;
                if (!g.Key.No && packed.TryGetValue(cid, out var step) && step.Col >= 3) continue; // gói đã sang nghiệm thu, thanh toán: dòng việc của gói thay cho cảnh báo hạn hợp đồng
                var f = new Flow { Id = "hd:" + a.It.Id, T = a.It.Text, P = c.Projects.GetValueOrDefault(a.ProjectId) ?? "", Due = due is { } x ? DueText(x.DayNumber - today.DayNumber) : "Bổ sung", Day = due, Bad = a.It.Lvl == "bad", Act = "hd|" + cid, ActL = "Mở hợp đồng", Involved = n.Heads.ToHashSet(), N = a.It.Text, Sub = c.Projects.GetValueOrDefault(a.ProjectId) ?? "", Pid = a.ProjectId, Board = g.Key.No || packed.ContainsKey(cid) ? "" : "da", Col = 2, Info = { ("Dự án", c.Projects.GetValueOrDefault(a.ProjectId) ?? "") } };
                if (g.Key.No) f.Steps.Add(S(c, "Bổ sung số, ngày ký", DuAn, ids, 0));
                else { f.Steps.Add(S(c, "Nghiệm thu hoặc gia hạn", DuAn, ids, 0)); f.Steps.Add(S(c, "Thanh toán", Tien, c.Accountants.Count > 0 ? c.Accountants.ToArray() : Bosses(c), 2)); }
                res.Add(f);
            }
        }
        // xin ý kiến: người được hỏi thấy ở "Chờ tôi", người hỏi thấy ở "Đang theo dõi"; việc gốc vẫn do người đang giữ quyết định
        foreach (var f in res.Where(f => f.Open && c.Opinions.ContainsKey(f.Id)).ToList())
            foreach (var y in c.Opinions[f.Id].Where(y => y.A is null && y.B == f.Cur.T && !c.Off.Contains(y.To)))
                res.Add(new Flow { Id = "yk:" + y.Id, Link = f.Id, Pid = f.Pid, T = f.T, N = f.N, P = Short($"{c.Name(y.By)} hỏi: {y.Q}", 120), Sub = Short($"{c.Name(y.By)} hỏi: {y.Q}", 120), From = y.By, Due = WaitText(Waited(c, y.At)), Bad = Waited(c, y.At) >= 3, Act = "ykien|" + f.Id, ActL = "Cho ý kiến", Private = true, Involved = { y.By },
                    Steps = { S(c, "Xin ý kiến", Duyet, new[] { y.By }, 1), S(c, "Cho ý kiến", Duyet, new[] { y.To }, 0), S(c, f.Cur.T, f.Cur.Khoi, new[] { y.By }, 2) } });
        return res;
    }

    // ---------- bảng Quy trình, trang chi tiết
    private static string Name1(Ctx c, Request r) => c.Emp(r.EmployeeId)?.Name ?? "";
    private static bool IsMoney(Request r) => QuyController.MoneyTypes.Contains(r.Type) || r.Type == "Nhập quỹ";
    private static void Req(Ctx c, Flow f, Request r, int col)
    {
        var what = Short(!string.IsNullOrWhiteSpace(r.Title) ? r.Title : r.Reason, 70); var pj = r.ProjectId is not null ? c.Projects.GetValueOrDefault(r.ProjectId) : null; var money = IsMoney(r);
        f.Pid = r.ProjectId ?? ""; f.Board = !money ? "np" : r.ProjectId is null ? "tt" : "td"; f.Col = col; f.Money = r.Amount; f.From = c.Emp(r.EmployeeId)?.UserId ?? "";
        f.N = money ? (what.Length > 0 ? what : r.Type) : $"{Name1(c, r)}: {char.ToLower(r.Type[0])}{r.Type[1..]}" + (string.IsNullOrWhiteSpace(r.Place) ? "" : " " + Short(r.Place, 40));
        f.Sub = money ? string.Join(" · ", new[] { r.Type, pj, r.Amount is > 0 ? Vnd(r.Amount) : null }.Where(x => !string.IsNullOrEmpty(x))) : Sub(c, r);
        void I(string k, string? v) { if (!string.IsNullOrWhiteSpace(v)) f.Info.Add((k, v!)); }
        I("Người gửi", Name1(c, r)); I("Loại", r.Type); I("Dự án", pj); if (r.Amount is > 0) I("Số tiền", Vnd(r.Amount));
        if (!money || r.FromAt is not null) { var t = Sub(c, r); if (r.FromAt is not null && t != r.Code && t != pj) I("Thời gian", t); }
        if (r.Hours is > 0) I(r.Type == "Xăng xe" ? "Số km" : "Số giờ", r.Hours.Value.ToString("0.#", System.Globalization.CultureInfo.GetCultureInfo("vi-VN")));
        I("Nơi đến", r.Place); I("Nội dung", r.Title); I("Lý do", r.Reason); if (r.Status == "Từ chối") I("Lý do trả lại", r.DecisionNote); else I("Ý kiến duyệt", r.DecisionNote); I("Số phiếu", r.Code);
    }
    private static List<(string, string)> TaskInfo(Ctx c, ProjectTask t, string p)
    {
        var xs = new List<(string, string)> { ("Người làm", c.Name(t.AssigneeUserId)) }; void I(string k, string? v) { if (!string.IsNullOrWhiteSpace(v)) xs.Add((k, v!)); }
        I("Người giao", c.Name(t.AssignedByUserId)); I("Dự án", p); I("Sản phẩm", t.Deliverable); I("Tiêu chí đạt", t.Criteria); I("Hạn", t.Due?.ToString("dd/MM/yyyy")); I("Nộp ngày", t.DoneDate?.ToString("dd/MM/yyyy")); I("Ghi chú", Short(t.Note, 600)); return xs;
    }
    private static Flow DoneReq(Ctx c, Request r)
    {
        var uid = c.Emp(r.EmployeeId)?.UserId; var pay = QuyController.ViaPayroll(r, c.Ps); var cancel = r.Status == "Đã hủy";
        var f = new Flow { Id = "dx:" + r.Id, T = Title(c, r), P = Sub(c, r), Due = cancel ? "Đã hủy" : r.PaidAt is { } pa ? $"{(r.Type == "Nhập quỹ" ? "Đã nhập" : "Đã chi")} {VnTime.ToVn(pa):dd/MM}" : pay ? "Trả qua lương" : "Đã duyệt" }; Req(c, f, r, IsMoney(r) ? 4 : 3);
        f.Steps.Add(S(c, "Gửi đề xuất", Duyet, uid is null ? Array.Empty<string>() : new[] { uid }, 1) with { At = r.CreatedAt });
        if (cancel) return f;
        f.Steps.Add(new Step("Duyệt", Duyet, r.ApproverUserId is null ? Array.Empty<string>() : new[] { r.ApproverUserId }, r.ApproverName ?? "", 1, false, r.DecidedAt));
        foreach (var x in After(c, r, 1)) f.Steps.Add(x.Auto ? x with { S = x.T is "Trả qua lương" or "Cộng vào lương" && r.PaidAt is null ? 2 : 1 } : x with { At = r.PaidAt, Who = r.PaidByName ?? x.Who });
        return f;
    }
    private static Flow DoneTask(Ctx c, ProjectTask t)
    {
        var p = t.ProjectId is not null && c.Projects.TryGetValue(t.ProjectId, out var pn) ? pn : "Việc nội bộ"; var me = t.AssigneeUserId is { } u ? new[] { u } : Array.Empty<string>();
        var f = new Flow { Id = "viec:" + t.Id, T = Short(t.Name, 140), N = Short(t.Name, 140), P = p, Sub = p, Pid = t.ProjectId ?? "", Board = t.ProjectId is null ? "nb" : "sp", Col = 2, From = t.AssigneeUserId ?? "", Due = t.Status == "Đã hủy" ? "Đã hủy" : t.DoneDate is { } d ? $"Xong {d:dd/MM}" : "Xong", Info = TaskInfo(c, t, p) };
        f.Steps.Add(S(c, ViecController.NoReviewer(t) ? "Hoàn thành" : "Nộp sản phẩm", Viec, me, 1)); if (!ViecController.NoReviewer(t) && t.Status != "Đã hủy") { f.Steps.Add(S(c, "Nghiệm thu", Viec, Reviewers(c, t), 1)); f.Steps.Add(Auto("Tính KPI", Viec) with { S = 1 }); }
        if (t.AssignedByUserId is { } ab) f.Involved.Add(ab); foreach (var h in HeadsOf(c, DeptOf(c, t.AssigneeUserId), null)) f.Involved.Add(h); return f;
    }
    /// <summary>Đợt thanh toán hợp đồng dự án (hồ sơ đang Chờ duyệt đã có ở quy trình trình duyệt, không lặp lại).</summary>
    private static Flow PayFlow(Ctx c, Payment p, Contract? k, string? pid)
    {
        var acc = c.Accountants.Count > 0 ? c.Accountants.ToArray() : Bosses(c); var paid = p.Status == "Đã thanh toán"; var pj = pid is null ? "" : c.Projects.GetValueOrDefault(pid) ?? ""; var no = string.IsNullOrWhiteSpace(k?.Number) ? "chưa có số" : k!.Number;
        var f = new Flow { Id = "tt:" + p.Id, N = $"{p.Kind ?? "Thanh toán"} HĐ {no}", T = $"{p.Kind ?? "Thanh toán"} {Vnd(p.Amount)}, HĐ {no}", P = pj, Sub = string.Join(" · ", new[] { pj, Vnd(p.Amount) }.Where(x => x != "")), Money = p.Amount, Pid = pid ?? "*", Board = k is not null && !c.G.Ct.Values.Any(x => x.Id == k.Id) ? "da" : "", Col = paid ? 6 : 4, Involved = c.N.Heads.ToHashSet(),
            Due = paid ? (p.PaidDate is { } d ? $"Xong {d:dd/MM}" : "Xong") : p.Date is { } dd ? WaitText(Math.Max(0, c.N.Today.DayNumber - dd.DayNumber)) : "Chờ thanh toán", Act = "tt|" + p.ContractId, ActL = "Mở thanh toán", Info = { ("Dự án", pj), ("Hợp đồng", no), ("Số tiền", Vnd(p.Amount)), ("Trạng thái", p.Status ?? "") } };
        if (!string.IsNullOrWhiteSpace(p.Content)) f.Info.Add(("Nội dung", p.Content!));
        f.Steps.Add(new Step("Lập hồ sơ thanh toán", DuAn, Array.Empty<string>(), "", 1)); f.Steps.Add(S(c, "Thanh toán", Tien, acc, paid ? 1 : 0)); return f;
    }

    /// <summary>Mọi việc trên các bảng quy trình: đang chạy, và việc xong trong 7 ngày.</summary>
    public static async Task<List<Flow>> Board(AppDbContext db, Ctx c)
    {
        var res = All(c, true); var today = c.N.Today; var from = today.AddDays(-7); var utc = VnTime.ToUtc(from.ToDateTime(TimeOnly.MinValue)); var now = VnTime.ToUtc(today.ToDateTime(TimeOnly.MinValue)); var have = res.Select(f => f.Id).ToHashSet();
        var rs = await db.Requests.AsNoTracking().Where(r => r.Status == "Đã duyệt" && (r.DecidedAt >= utc || r.PaidAt >= utc || r.ToAt >= now)).ToListAsync();
        res.AddRange(rs.Where(r => !have.Contains("dx:" + r.Id) && (!IsMoney(r) || r.PaidAt >= utc || r.DecidedAt >= utc)).Select(r => DoneReq(c, r)));
        var ts = await db.Tasks.AsNoTracking().Where(t => t.Status == "Hoàn thành" && t.DoneDate >= from && t.AssigneeUserId != null).ToListAsync();
        res.AddRange(ts.Where(t => !have.Contains("viec:" + t.Id) && !c.N.Containers.Contains(t.Id)).Select(t => DoneTask(c, t)));
        var ps = await db.Payments.AsNoTracking().Where(p => p.Status != "Từ chối" && p.Status != "Chờ duyệt" && (p.Status != "Đã thanh toán" || p.PaidDate >= from)).ToListAsync();
        res.AddRange(await Pays(db, c, ps)); res.AddRange(Packs(c).Where(f => f.Live && !have.Contains(f.Id))); return res;
    }
    /// <summary>Đợt thanh toán hợp đồng chưa chi: người thanh toán thấy ở "Chờ tôi" trên Trang chủ, khớp với cột "Thanh toán hợp đồng" của bảng Quy trình.</summary>
    public static async Task<IEnumerable<Flow>> OpenPays(AppDbContext db, Ctx c) => await Pays(db, c, await db.Payments.AsNoTracking().Where(p => p.Status != "Từ chối" && p.Status != "Chờ duyệt" && p.Status != "Đã thanh toán").ToListAsync());
    private static async Task<IEnumerable<Flow>> Pays(AppDbContext db, Ctx c, List<Payment> ps)
    {
        if (ps.Count == 0) return Array.Empty<Flow>(); var ids = ps.Select(p => p.ContractId).Distinct().ToList();
        var ks = await db.Contracts.AsNoTracking().Where(k => ids.Contains(k.Id)).ToDictionaryAsync(k => k.Id); var pk = await db.Packages.AsNoTracking().ToDictionaryAsync(k => k.Id, k => k.ProjectId);
        return ps.Select(p => { var k = p.ContractId is null ? null : ks.GetValueOrDefault(p.ContractId); return PayFlow(c, p, k, k?.ProjectId ?? (k?.PackageId is { } g ? pk.GetValueOrDefault(g) : null)); });
    }
    /// <summary>Một việc theo mã, kể cả việc đã xong từ lâu (mở từ tin nhắc cũ).</summary>
    public static async Task<Flow?> One(AppDbContext db, Ctx c, string id)
    {
        if (Packs(c).Concat(All(c, true)).Concat(id.StartsWith("gtn:") ? All(c) : new()).FirstOrDefault(f => f.Id == id) is { } f) return f; var i = id.IndexOf(':'); if (i < 0) return null; var key = id[(i + 1)..];
        return id[..i] switch
        {
            "dx" => await db.Requests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == key && (r.Status == "Đã duyệt" || r.Status == "Đã hủy")) is { } r ? DoneReq(c, r) : null,
            "viec" or "xacnhan" => await db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == key) is { } t && (t.Status is "Hoàn thành" or "Đã hủy") ? DoneTask(c, t) : null,
            "tt" => (await Pays(db, c, await db.Payments.AsNoTracking().Where(p => p.Id == key).ToListAsync())).FirstOrDefault(),
            _ => null
        };
    }
    /// <summary>Ai xem được một việc trên bảng: người đã giữ hoặc đang giữ, người có liên quan, Ban giám đốc.</summary>
    public static bool SeesBoard(Ctx c, Flow f, string uid) => f.Steps.Any(s => s.S != 2 && s.Ids.Contains(uid)) || f.Involved.Contains(uid) || (!f.Private && c.SeeAll(uid));

    public static bool Sees(Ctx c, Flow f, string uid) => f.Cur.Ids.Contains(uid) || (!f.OnlyHolder && (f.Involved.Contains(uid) || (!f.Private && c.SeeAll(uid))));
    /// <summary>Nội dung nhắc người đang giữ việc; cũng dùng để biết hôm nay đã nhắc chưa.</summary>
    public static string Nudge(Flow f) => Short($"{f.Cur.T}: {f.T}", 400);

    /// <summary>Báo lên điện thoại người vừa nhận bước kế (ai đã bật thông báo). Không gửi cho chính người vừa làm. Lỗi gửi không ảnh hưởng nghiệp vụ.</summary>
    public static async Task Handover(AppDbContext db, string flowId, string byUid, ILogger? log = null)
    {
        try
        {
            if (!await On(db)) return;
            var c = await Load(db, DateOnly.FromDateTime(VnTime.Now)); var f = Packs(c).Where(x => x.Home).Concat(All(c)).FirstOrDefault(x => x.Id == flowId); if (f is null) return;
            foreach (var u in f.Cur.Ids.Where(u => u != byUid)) await WebPush.SendUser(db, u, new { title = f.Cur.T, body = f.T, url = "/#ct/" + f.Id, tag = "dong-" + f.Id }, log);
        }
        catch (Exception ex) { log?.LogWarning(ex, "Không báo được người nhận bước kế {Flow}", flowId); }
    }
}
