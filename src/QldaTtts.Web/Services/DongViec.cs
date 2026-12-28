using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Controllers;
using QldaTtts.Web.Data;

namespace QldaTtts.Web.Services;

/// <summary>
/// Bản 1.10.51 (anh Trí 28/12/2026: "nhìn tổng thể rồi vào mục nào thì vào ... có sự liên thông khi có một vấn đề phát sinh ở một khối"):
/// dòng việc: mỗi việc phát sinh là một chuỗi bước đi qua các khối (Dự án, Công việc, Tiền, Duyệt, Con người, Lịch), biết ai đang giữ.
/// Không lưu bảng riêng: tính thẳng từ dữ liệu gốc (công việc, đề xuất, sổ quỹ, hợp đồng) nên xong một bước ở bất kỳ màn hình nào thì việc tự sang người kế.
/// </summary>
public static class DongViec
{
    public const string DuAn = "duan", Viec = "viec", Tien = "tien", Duyet = "duyet", Nguoi = "nguoi", Lich = "lich";

    /// <summary>S: 1 xong, 0 đang ở bước này, 2 chưa tới. Auto: phần mềm tự ghi.</summary>
    public record Step(string T, string Khoi, string[] Ids, string Who, int S, bool Auto = false);
    public class Flow
    {
        public string Id = "", T = "", P = "", Due = ""; public bool Bad; public DateOnly? Day;
        public List<Step> Steps = new(); public string Act = "", ActL = "";
        /// <summary>Người có liên quan (ngoài người đang giữ và Ban giám đốc). OnlyHolder: việc chưa trễ, chỉ hiện với người đang giữ.</summary>
        public HashSet<string> Involved = new(); public bool OnlyHolder;
        public Step Cur => Steps.First(s => s.S == 0);
    }

    public class Ctx
    {
        public NhacViec.Ctx N = null!; public PaySettings Ps = null!; public List<Fund> Funds = new(); public Dictionary<string, decimal> Balance = new();
        public List<Request> Unpaid = new(), Rejected = new(); public Dictionary<string, string> Projects = new();
        public HashSet<string> Admins = new(), Accountants = new(), Off = new(); public List<TaskLog> Ext = new();
        public bool SeeAll(string uid) => N.Directors.Contains(uid) || Admins.Contains(uid);
        public Employee? Emp(string? id) => id is null ? null : N.EmpById.GetValueOrDefault(id);
        public string Name(string? uid) => uid is null ? "" : N.Names.GetValueOrDefault(uid) ?? "";
    }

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
        var groups = await db.Groups.AsNoTracking().ToListAsync();
        var users = await db.Users.AsNoTracking().Where(u => u.Active && u.GroupId != null).Select(u => new { u.Id, u.GroupId }).ToListAsync();
        var adm = groups.Where(g => g.Admin).Select(g => g.Id).ToHashSet();
        var acc = groups.Where(g => !g.Admin && g.Perms.TryGetValue("luong", out var v) && v == "edit").Select(g => g.Id).ToHashSet();
        c.Admins = users.Where(u => adm.Contains(u.GroupId!)).Select(u => u.Id).ToHashSet();
        c.Accountants = users.Where(u => acc.Contains(u.GroupId!) && !c.Off.Contains(u.Id)).Select(u => u.Id).ToHashSet();
        return c;
    }

    private static string Short(string? s, int n = 90) { s = (s ?? "").Trim(); return s.Length > n ? s[..(n - 1)] + "…" : s; }
    public static string Vnd(decimal? v) => (v ?? 0).ToString("#,0", System.Globalization.CultureInfo.GetCultureInfo("vi-VN")) + " đ";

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
    public static List<Flow> All(Ctx c)
    {
        var res = new List<Flow>(); var n = c.N; var today = n.Today;
        var extByTask = c.Ext.GroupBy(l => l.TaskId).ToDictionary(g => g.Key, g => g.OrderByDescending(l => l.At).First());
        foreach (var t in n.Open.Where(t => t.AssigneeUserId is not null && t.Status != "Đã hủy" && !n.Containers.Contains(t.Id)))
        {
            var me = new[] { t.AssigneeUserId! }; var rv = Reviewers(c, t); var self = ViecController.NoReviewer(t);
            var p = t.ProjectId is not null && c.Projects.TryGetValue(t.ProjectId, out var pn) ? pn : "Việc nội bộ";
            var inv = new HashSet<string>(rv) { t.AssigneeUserId! }; if (t.AssignedByUserId is { } ab) inv.Add(ab);
            foreach (var h in HeadsOf(c, DeptOf(c, t.AssigneeUserId), null)) inv.Add(h);
            Flow F(string id, string due, bool bad, string act, string actL, params Step[] st) => new() { Id = id, T = Short(t.Name, 140), P = p, Due = due, Bad = bad, Day = t.Due, Act = act, ActL = actL, Steps = st.ToList(), Involved = inv };
            var open = ViecController.Open.Contains(t.Status ?? "Chưa bắt đầu");
            if (ViecController.PendingReview(t, today, n.Vs, n.Containers))
                res.Add(F("viec:" + t.Id, WaitText(t.ReportedAt is { } ra ? Waited(c, ra) : t.DoneDate is { } dd ? Math.Max(0, today.DayNumber - dd.DayNumber) : 0), false, "nghiem-thu|" + t.Id, "Nghiệm thu",
                    S(c, "Nộp sản phẩm", Viec, me, 1), S(c, "Nghiệm thu", Viec, rv, 0), Auto("Tính KPI", Viec)));
            else if (open && extByTask.TryGetValue(t.Id, out var x))
                res.Add(F("viec:" + t.Id, WaitText(Waited(c, x.At)), t.Due < today, "xem|" + t.Id, "Duyệt gia hạn",
                    S(c, "Xin gia hạn", Viec, me, 1), S(c, "Duyệt gia hạn", Viec, rv, 0), S(c, "Nộp sản phẩm", Viec, me, 2)));
            else if (open && t.Due is { } due && due.DayNumber - today.DayNumber <= n.RemindDays)
            {
                var f = F("viec:" + t.Id, DueText(due.DayNumber - today.DayNumber), due < today, "nop|" + t.Id, "Nộp sản phẩm",
                    self ? new[] { S(c, "Hoàn thành", Viec, me, 0) } : new[] { S(c, "Nộp sản phẩm", Viec, me, 0), S(c, "Nghiệm thu", Viec, rv, 2), Auto("Tính KPI", Viec) });
                f.OnlyHolder = due >= today; res.Add(f);
            }
            if (t.Arising && t.ArisingConfirmedAt is null && open)
                res.Add(F("xacnhan:" + t.Id, WaitText(0), false, "xem|" + t.Id, "Xác nhận việc", S(c, "Tự tạo việc", Viec, me, 1), S(c, "Xác nhận", Viec, rv, 0), S(c, "Nộp sản phẩm", Viec, me, 2)));
        }

        foreach (var r in n.Pending)
        {
            var uid = c.Emp(r.EmployeeId)?.UserId; var ap = Approvers(c, r); var w = Waited(c, r.UpdatedAt ?? r.CreatedAt);
            var f = new Flow { Id = "dx:" + r.Id, T = Title(c, r), P = Sub(c, r), Due = WaitText(w), Bad = w >= 3, Act = "duyet|" + r.Id, ActL = "Duyệt" };
            f.Steps.Add(S(c, "Gửi đề xuất", Duyet, uid is null ? Array.Empty<string>() : new[] { uid }, 1)); f.Steps.Add(S(c, "Duyệt", Duyet, ap, 0)); f.Steps.AddRange(After(c, r, 2));
            if (uid is not null) f.Involved.Add(uid); res.Add(f);
        }
        foreach (var r in c.Rejected.Where(r => c.Emp(r.EmployeeId)?.UserId is not null))
        {
            var uid = c.Emp(r.EmployeeId)!.UserId!;
            res.Add(new Flow { Id = "dx:" + r.Id, T = Title(c, r), P = "Không duyệt" + (string.IsNullOrWhiteSpace(r.DecisionNote) ? "" : ": " + Short(r.DecisionNote, 80)), Due = "Trả lại", Act = "sua|" + r.Id, ActL = "Sửa và gửi lại", OnlyHolder = true,
                Steps = { S(c, "Sửa và gửi lại", Duyet, new[] { uid }, 0), S(c, "Duyệt", Duyet, Approvers(c, r), 2) } });
        }

        // đã duyệt, chờ người giữ quỹ chi (hoặc ghi nhập)
        foreach (var g in c.Unpaid.GroupBy(r => FundOf(c, r)?.Id ?? ""))
        {
            var fund = c.Funds.FirstOrDefault(f => f.Id == g.Key); var kp = Keepers(c, fund); var pays = g.Where(r => r.Type != "Nhập quỹ").ToList();
            foreach (var r in g)
            {
                var uid = c.Emp(r.EmployeeId)?.UserId; var w = Waited(c, r.DecidedAt); var isIn = r.Type == "Nhập quỹ";
                var f = new Flow { Id = "dx:" + r.Id, T = Title(c, r), P = Sub(c, r), Due = WaitText(w), Bad = w >= 7, Act = $"{(isIn ? "nhap" : "chi")}|{r.Id}|{fund?.Id}", ActL = isIn ? "Ghi nhập quỹ" : "Chi tiền" };
                f.Steps.Add(S(c, "Gửi đề xuất", Duyet, uid is null ? Array.Empty<string>() : new[] { uid }, 1));
                f.Steps.Add(new Step("Duyệt", Duyet, r.ApproverUserId is null ? Array.Empty<string>() : new[] { r.ApproverUserId }, r.ApproverName ?? "", 1)); f.Steps.AddRange(After(c, r, 0));
                if (uid is not null) f.Involved.Add(uid); if (r.ApproverUserId is not null) f.Involved.Add(r.ApproverUserId);
                res.Add(f);
            }
            if (fund is null || pays.Count == 0) continue;
            var need = pays.Sum(r => r.Amount ?? 0); var bal = c.Balance.GetValueOrDefault(fund.Id); var lack = need - bal;
            var asked = n.Pending.Concat(c.Unpaid).Any(r => r.Type == "Nhập quỹ" && FundOf(c, r)?.Id == fund.Id);
            if (lack > 0 && !asked)
                res.Add(new Flow { Id = "quy:" + fund.Id, T = $"{fund.Name} thiếu {Vnd(lack)} để chi {pays.Count} đề xuất đã duyệt", P = "Tồn " + Vnd(bal), Due = "Cần nhập quỹ", Bad = true, Act = $"nhapquy|{lack:0}|{fund.Id}", ActL = "Đề xuất nhập quỹ",
                    Steps = { new Step("Đề xuất đã duyệt", Duyet, Array.Empty<string>(), $"{pays.Count} đề xuất", 1), S(c, "Đề xuất nhập quỹ", Tien, kp, 0), S(c, "Duyệt nhập quỹ", Duyet, Bosses(c), 2), S(c, "Chi tiền", Tien, kp, 2) } });
        }

        // hợp đồng: hết hạn, sắp hết hạn, thiếu số hoặc ngày ký
        foreach (var g in n.Alerts.GroupBy(a => (Mgr: a.Manager is { } m && !c.Off.Contains(m) ? m : "", No: a.It.Id?.EndsWith(":so") == true)))
        {
            var ids = g.Key.Mgr != "" ? new[] { g.Key.Mgr } : n.Heads.Where(u => !c.Off.Contains(u)).ToArray() is { Length: > 0 } h ? h : Bosses(c);
            if (g.Key.No && g.Count() > 1)
            { res.Add(new Flow { Id = "hdso:" + g.Key.Mgr, T = $"{g.Count()} hợp đồng chưa có số hoặc ngày ký", P = "Dữ liệu dự án", Due = "Bổ sung", Act = "cb|", ActL = "Mở danh sách", Involved = n.Heads.ToHashSet(), Steps = { S(c, "Bổ sung số, ngày ký", DuAn, ids, 0) } }); continue; }
            foreach (var a in g)
            {
                var cid = (a.It.Id ?? "").Split(':')[0]; var due = DateOnly.TryParse(a.It.Due, out var dd) ? dd : (DateOnly?)null;
                var f = new Flow { Id = "hd:" + a.It.Id, T = a.It.Text, P = c.Projects.GetValueOrDefault(a.ProjectId) ?? "", Due = due is { } x ? DueText(x.DayNumber - today.DayNumber) : "Bổ sung", Day = due, Bad = a.It.Lvl == "bad", Act = "hd|" + cid, ActL = "Mở hợp đồng", Involved = n.Heads.ToHashSet() };
                if (g.Key.No) f.Steps.Add(S(c, "Bổ sung số, ngày ký", DuAn, ids, 0));
                else { f.Steps.Add(S(c, "Nghiệm thu hoặc gia hạn", DuAn, ids, 0)); f.Steps.Add(S(c, "Thanh toán", Tien, c.Accountants.Count > 0 ? c.Accountants.ToArray() : Bosses(c), 2)); }
                res.Add(f);
            }
        }
        return res;
    }

    public static bool Sees(Ctx c, Flow f, string uid) => f.Cur.Ids.Contains(uid) || (!f.OnlyHolder && (f.Involved.Contains(uid) || c.SeeAll(uid)));
    /// <summary>Nội dung nhắc người đang giữ việc; cũng dùng để biết hôm nay đã nhắc chưa.</summary>
    public static string Nudge(Flow f) => Short($"{f.Cur.T}: {f.T}", 400);

    /// <summary>Báo lên điện thoại người vừa nhận bước kế (ai đã bật thông báo). Không gửi cho chính người vừa làm. Lỗi gửi không ảnh hưởng nghiệp vụ.</summary>
    public static async Task Handover(AppDbContext db, string flowId, string byUid, ILogger? log = null)
    {
        try
        {
            if ((await BrandingController.Load(db)).GetValueOrDefault("home") as string != "khoi") return;
            var c = await Load(db, DateOnly.FromDateTime(VnTime.Now)); var f = All(c).FirstOrDefault(x => x.Id == flowId); if (f is null) return;
            foreach (var u in f.Cur.Ids.Where(u => u != byUid)) await WebPush.SendUser(db, u, new { title = f.Cur.T, body = f.T, url = "/#trang-chu", tag = "dong-" + f.Id }, log);
        }
        catch (Exception ex) { log?.LogWarning(ex, "Không báo được người nhận bước kế {Flow}", flowId); }
    }
}
