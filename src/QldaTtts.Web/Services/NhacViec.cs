using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Controllers;
using QldaTtts.Web.Data;

namespace QldaTtts.Web.Services;

/// <summary>
/// Bản 1.10.32 (anh Trí 01/12/2026): "danh sách nhắc nhở cho từng thành viên, dạng tin nhắn, xem thời gian phù hợp thì gửi".
/// Mỗi người có danh sách việc cần làm của chính mình (việc đến hạn, quá hạn, chờ nghiệm thu, đề xuất chờ duyệt, xác nhận lương, cảnh báo dự án
/// mình phụ trách, tin nhắc của người khác). Gửi lên điện thoại vào ngày làm việc: 07:50 (gộp nhắc nhận nhiệm vụ; sáng đầu tuần kèm cảnh báo dự án)
/// và 16:30 (việc đến hạn hôm nay chưa nộp, chưa nhận nhiệm vụ). Danh sách trống thì không gửi.
/// </summary>
public static class NhacViec
{
    public record Item(string Kind, string Lvl, string Text, string? Url = null, string? Due = null, string? Id = null);

    public const string SlotMorning = "sang", SlotAfternoon = "chieu";
    public const string AfternoonKey = "nhac-chieu";
    public static string OffKey(string uid) => "nhac-tat:" + (uid.Length > 50 ? uid[..50] : uid);

    /// <summary>Các khung giờ người dùng đã tắt (sang: bản tin việc buổi sáng, chieu: nhắc chiều). Nhắc nhận nhiệm vụ luôn gửi.</summary>
    public static HashSet<string> OffSlots(AppDbContext db, string uid) =>
        (db.Settings.AsNoTracking().FirstOrDefault(x => x.Key == OffKey(uid))?.Value ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToHashSet();

    /// <summary>Phòng phụ trách dự án: theo thiết lập, không có thì phòng có tên chứa "dự án".</summary>
    public static async Task<Department?> ProjectDept(AppDbContext db, VpSettings vs)
    {
        var ds = await db.Departments.AsNoTracking().ToListAsync();
        return ds.FirstOrDefault(d => d.Id == vs.ProjectDeptId) ?? ds.OrderBy(d => d.Order).FirstOrDefault(d => d.Name.Contains("dự án", StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Người nhận cảnh báo của mọi dự án: trưởng phòng và người cùng phụ trách phòng dự án, Ban giám đốc (quyền duyệt mọi đề xuất, không tính quản trị).</summary>
    public static async Task<HashSet<string>> ProjectHeads(AppDbContext db, VpSettings vs)
    {
        var res = new HashSet<string>();
        if (await ProjectDept(db, vs) is { } d) { if (d.ManagerUserId is { } m) res.Add(m); if (d.DeputyUserId is { } dd) res.Add(dd); }
        return res;
    }
    public static async Task<HashSet<string>> Directors(AppDbContext db)
    {
        var gs = (await db.Groups.AsNoTracking().ToListAsync()).Where(g => !g.Admin && g.Perms.TryGetValue("de-xuat:duyet", out var v) && v == "1").Select(g => g.Id).ToHashSet();
        return (await db.Users.AsNoTracking().Where(u => u.Active && u.GroupId != null).ToListAsync()).Where(u => gs.Contains(u.GroupId!)).Select(u => u.Id).ToHashSet();
    }

    /// <summary>Dữ liệu dùng chung khi tính cho nhiều người một lượt.</summary>
    public class Ctx
    {
        public VpSettings Vs = null!; public DateOnly Today; public int RemindDays = 3;
        public List<ProjectTask> Open = new(); public Dictionary<string, ProjectTask> Parents = new(); public HashSet<string> Containers = new();
        public List<Department> Depts = new(); public Dictionary<string, Employee> EmpByUser = new(); public Dictionary<string, Employee> EmpById = new();
        public Dictionary<string, string> Names = new();
        public List<Request> Pending = new(); public HashSet<string> ApproveAll = new();
        public HashSet<string> Heads = new(); public HashSet<string> Directors = new();
        public List<(string ProjectId, string? Manager, Item It)> Alerts = new();
    }

    public static async Task<Ctx> Load(AppDbContext db, DateOnly today)
    {
        var c = new Ctx { Vs = VpSettings.Load(db), Today = today, RemindDays = Math.Max(1, KpiSettings.Load(db).RemindDays) };
        c.Open = await db.Tasks.AsNoTracking().Where(t => t.Status == null || ViecController.Open.Contains(t.Status) || t.Status == "Hoàn thành" && t.Quality == null || t.Arising && t.ArisingConfirmedAt == null && t.Status != "Đã hủy").ToListAsync();
        var pids = c.Open.Where(t => t.ParentId != null).Select(t => t.ParentId!).Distinct().ToList();
        c.Parents = (await db.Tasks.AsNoTracking().Where(t => pids.Contains(t.Id)).ToListAsync()).ToDictionary(t => t.Id);
        c.Containers = await KpiController.Containers(db);
        c.Depts = await db.Departments.AsNoTracking().ToListAsync();
        var emps = await db.Employees.AsNoTracking().ToListAsync();
        c.EmpById = emps.ToDictionary(e => e.Id);
        c.EmpByUser = emps.Where(e => e.UserId != null).GroupBy(e => e.UserId!).ToDictionary(g => g.Key, g => g.OrderBy(e => e.Status == "Nghỉ việc" ? 1 : 0).First());
        c.Names = await db.Users.AsNoTracking().ToDictionaryAsync(u => u.Id, u => u.Name);
        c.Pending = await db.Requests.AsNoTracking().Where(r => r.Status == "Chờ duyệt").ToListAsync();
        var gs = (await db.Groups.AsNoTracking().ToListAsync()).Where(g => g.Admin || g.Perms.TryGetValue("de-xuat:duyet", out var v) && v == "1").Select(g => g.Id).ToHashSet();
        c.ApproveAll = (await db.Users.AsNoTracking().Where(u => u.GroupId != null).Select(u => new { u.Id, u.GroupId }).ToListAsync()).Where(u => gs.Contains(u.GroupId!)).Select(u => u.Id).ToHashSet();
        c.Heads = await ProjectHeads(db, c.Vs);
        c.Directors = await Directors(db);
        c.Alerts = await ContractAlerts(db, today);
        return c;
    }

    private static string Short(string s, int n = 60) => s.Length > n ? s[..(n - 1)] + "…" : s;
    private static string D(DateOnly d) => d.ToString("dd/MM");

    /// <summary>Cảnh báo hợp đồng (cùng quy tắc Trung tâm cảnh báo): đã hết hạn mà chưa thanh toán đủ, còn ≤ 60 ngày mà thanh toán dưới 90%, chưa có số hoặc ngày ký.
    /// Hợp đồng có bảng khối lượng thì mức hoàn thành tính theo khối lượng trên giao diện, ở đây bỏ qua phần hạn để không báo sai.</summary>
    public static async Task<List<(string ProjectId, string? Manager, Item It)>> ContractAlerts(AppDbContext db, DateOnly today)
    {
        var res = new List<(string, string?, Item)>();
        var projects = await db.Projects.AsNoTracking().ToDictionaryAsync(p => p.Id);
        var pkgs = await db.Packages.AsNoTracking().ToDictionaryAsync(k => k.Id);
        var cts = await db.Contracts.AsNoTracking().ToListAsync();
        if (cts.Count == 0) return res;
        var adds = (await db.Addenda.AsNoTracking().ToListAsync()).Where(a => string.IsNullOrEmpty(a.Status) || a.Status == "Đã duyệt").GroupBy(a => a.ContractId ?? "").ToDictionary(g => g.Key, g => g.ToList());
        var pays = (await db.Payments.AsNoTracking().Where(p => p.Status == "Đã thanh toán").ToListAsync()).GroupBy(p => p.ContractId ?? "").ToDictionary(g => g.Key, g => g.Sum(p => p.Kind == "Thu hồi tạm ứng" ? -(p.Amount ?? 0) : (p.Amount ?? 0)));
        var boq = (await db.Boq.AsNoTracking().Select(b => b.ContractId).Distinct().ToListAsync()).Where(x => x != null).ToHashSet();
        foreach (var c in cts)
        {
            var k = c.PackageId is null ? null : pkgs.GetValueOrDefault(c.PackageId);
            var pid = c.ProjectId ?? k?.ProjectId; if (pid is null || !projects.TryGetValue(pid, out var p)) continue;
            var tag = $"{p.Code}{(k is null ? "" : " · " + k.Code)}";
            var no = string.IsNullOrWhiteSpace(c.Number) ? "(chưa có số)" : c.Number.Trim();
            var a = adds.GetValueOrDefault(c.Id) ?? new();
            var value = (c.Value ?? 0) + a.Sum(x => x.ValueChange ?? 0);
            var url = "/#canh-bao";
            if (c.End is { } end0 && !boq.Contains(c.Id) && !(k is not null && System.Text.RegularExpressions.Regex.IsMatch(k.Status ?? "", "thanh lý|nghiệm thu", System.Text.RegularExpressions.RegexOptions.IgnoreCase)))
            {
                var end = end0.AddDays(a.Sum(x => x.DaysChange ?? 0));
                var done = value > 0 ? Math.Max(0, pays.GetValueOrDefault(c.Id) / value * 100) : 0;
                var left = end.DayNumber - today.DayNumber;
                if (left < 0 && done < 100) res.Add((pid, p.ManagerUserId, new Item("hop-dong", "bad", $"HĐ {no} ({tag}) đã hết hạn {-left} ngày, đã thanh toán {done:0.#}%", url, end.ToString("yyyy-MM-dd"), c.Id)));
                else if (left >= 0 && left <= 60 && done < 90) res.Add((pid, p.ManagerUserId, new Item("hop-dong", "warn", $"HĐ {no} ({tag}) còn {left} ngày đến hạn {end:dd/MM/yyyy}, đã thanh toán {done:0.#}%", url, end.ToString("yyyy-MM-dd"), c.Id)));
            }
            if (string.IsNullOrWhiteSpace(c.Number) || c.SignDate is null)
            {
                var miss = string.Join(", ", new[] { string.IsNullOrWhiteSpace(c.Number) ? "số hợp đồng" : "", c.SignDate is null ? "ngày ký" : "" }.Where(x => x != ""));
                res.Add((pid, p.ManagerUserId, new Item("hop-dong", "warn", $"HĐ gói {Short(k?.Name ?? "", 50)} ({tag}) chưa có {miss}", url, null, c.Id + ":so")));
            }
        }
        return res.OrderBy(x => x.Item3.Lvl == "bad" ? 0 : 1).ThenBy(x => x.Item3.Due ?? "9").ToList();
    }

    private static bool ManagerOf(Ctx c, string uid, string? otherUid)
    {
        if (otherUid is null || !c.EmpByUser.TryGetValue(otherUid, out var e) || e.DepartmentId is null) return false;
        var d = c.Depts.FirstOrDefault(x => x.Id == e.DepartmentId);
        return d is not null && (d.ManagerUserId == uid || d.DeputyUserId == uid);
    }

    private static bool CanDecide(Ctx c, string uid, Request r)
    {
        if (!c.EmpById.TryGetValue(r.EmployeeId, out var emp)) return c.ApproveAll.Contains(uid);
        if (emp.UserId == uid) return false;
        if (c.ApproveAll.Contains(uid)) return true;
        if (r.Type == "Nhập quỹ") return false; // như VanPhongController.CanDecide: nhập quỹ do Giám đốc duyệt
        if (emp.DepartmentId is null) return false;
        var d = c.Depts.FirstOrDefault(x => x.Id == emp.DepartmentId); if (d is null) return false;
        if (emp.UserId != null && (emp.UserId == d.ManagerUserId || emp.UserId == d.DeputyUserId)) return false;
        return d.ManagerUserId == uid || d.DeputyUserId == uid;
    }

    /// <summary>Danh sách việc cần làm của một người (không gồm tin nhắn nhắc, nhận nhiệm vụ, lương: phần đó cần truy vấn riêng).</summary>
    public static List<Item> Work(Ctx c, string uid)
    {
        var res = new List<Item>(); var today = c.Today;
        bool IsOpen(ProjectTask t) => ViecController.Open.Contains(t.Status ?? "Chưa bắt đầu");
        foreach (var t in c.Open.Where(t => IsOpen(t) && t.AssigneeUserId == uid && t.Due != null && !c.Containers.Contains(t.Id)).OrderBy(t => t.Due))
        {
            var due = t.Due!.Value; var url = "/#cong-viec";
            if (due < today) res.Add(new Item("viec-qua-han", "bad", $"Quá hạn: {Short(t.Name)} (hạn {D(due)})", url, due.ToString("yyyy-MM-dd"), t.Id));
            else if (due == today) res.Add(new Item("viec-hom-nay", "warn", $"Đến hạn hôm nay: {Short(t.Name)}", url, due.ToString("yyyy-MM-dd"), t.Id));
            else if (due.DayNumber - today.DayNumber <= c.RemindDays) res.Add(new Item("viec-sap-han", "info", $"Sắp đến hạn: {Short(t.Name)} (hạn {D(due)})", url, due.ToString("yyyy-MM-dd"), t.Id));
        }
        foreach (var t in c.Open.Where(t => ViecController.PendingReview(t, today, c.Vs, c.Containers) && t.AssigneeUserId != uid && (t.AssignedByUserId == uid || ManagerOf(c, uid, t.AssigneeUserId))))
            res.Add(new Item("nghiem-thu", "warn", $"Chờ bạn nghiệm thu: {Short(t.Name)} ({c.Names.GetValueOrDefault(t.AssigneeUserId ?? "") ?? t.Assignee})", "/#cong-viec", null, t.Id));
        foreach (var t in c.Open.Where(t => t.Arising && t.ArisingConfirmedAt == null && t.Status != "Đã hủy" && t.AssigneeUserId != uid
                     && (ManagerOf(c, uid, t.AssigneeUserId) || (t.ParentId != null && c.Parents.TryGetValue(t.ParentId, out var par) && (par.AssignedByUserId == uid || par.AssigneeUserId == uid)))))
            res.Add(new Item("xac-nhan-viec", "warn", $"Việc tự tạo chờ bạn xác nhận: {Short(t.Name)} ({c.Names.GetValueOrDefault(t.AssigneeUserId ?? "") ?? t.Assignee})", "/#cong-viec", null, t.Id));
        foreach (var r in c.Pending.Where(r => CanDecide(c, uid, r)).OrderBy(r => r.CreatedAt))
            res.Add(new Item("de-xuat", "warn", $"Đề xuất chờ bạn duyệt: {r.Type} của {(c.EmpById.TryGetValue(r.EmployeeId, out var e) ? e.Name : "")}", "/#de-xuat", null, r.Id));
        return res;
    }

    /// <summary>Cảnh báo dự án của người này: trưởng phòng, người cùng phụ trách phòng dự án và Ban giám đốc nhận mọi dự án; cán bộ phụ trách riêng nhận dự án của mình.</summary>
    public static List<Item> ProjectAlerts(Ctx c, string uid)
    {
        var all = c.Heads.Contains(uid) || c.Directors.Contains(uid);
        return c.Alerts.Where(a => all || a.Manager == uid).Select(a => a.It).ToList();
    }

    /// <summary>Danh sách đầy đủ cho trang "Nhắc nhở của tôi".</summary>
    public static async Task<List<Item>> For(AppDbContext db, Ctx c, string uid)
    {
        var res = new List<Item>();
        if (c.EmpByUser.TryGetValue(uid, out var me))
        {
            if (await VpRemind.Needs(db, me, c.Today, c.Vs)) res.Add(new Item("nhan-nhiem-vu", "warn", $"Hôm nay bạn chưa {c.Vs.Word.ToLower()} (trước {c.Vs.CheckIn})", "/#van-phong"));
            if (me.Attendance && await LuongController.PendingConfirm(db, me.Id) is { } pc)
            {
                var j = System.Text.Json.JsonSerializer.SerializeToElement(pc);
                if (!j.TryGetProperty("feedbackStatus", out var fs) || fs.ValueKind == System.Text.Json.JsonValueKind.Null)
                    res.Add(new Item("luong", "warn", $"Xác nhận phiếu lương tháng {j.GetProperty("month").GetString()} trước {DateOnly.Parse(j.GetProperty("to").GetString()!):dd/MM}", "/#luong"));
            }
        }
        res.AddRange(Work(c, uid));
        res.AddRange(ProjectAlerts(c, uid));
        return res;
    }

    private static string Lines(IEnumerable<string> xs, int max = 6)
    {
        var l = xs.ToList(); var s = string.Join("\n", l.Take(max).Select(x => "• " + x));
        return l.Count > max ? s + $"\n… và {l.Count - max} mục khác" : s;
    }
    private static string Names(List<Item> xs, int n = 2) => string.Join("; ", xs.Take(n).Select(x => { var i = x.Text.IndexOf(": "); var t = i >= 0 ? x.Text[(i + 2)..] : x.Text; return t; })) + (xs.Count > n ? "…" : "");

    /// <summary>Đầu tuần làm việc: hôm nay là ngày làm việc đầu tiên kể từ thứ Hai.</summary>
    public static bool FirstWorkdayOfWeek(DateOnly d, VpSettings vs)
    {
        if (VnTime.WorkValue(d, vs) <= 0) return false;
        var mon = d.AddDays(-(((int)d.DayOfWeek + 6) % 7));
        for (var x = mon; x < d; x = x.AddDays(1)) if (VnTime.WorkValue(x, vs) > 0) return false;
        return true;
    }

    /// <summary>Nội dung tin buổi sáng/chiều của một người; null = không có gì cần nhắc.</summary>
    public static async Task<(string Title, string Body)?> Digest(AppDbContext db, Ctx c, Employee me, string slot, HashSet<string> off)
    {
        var uid = me.UserId!; var lines = new List<string>(); var w = c.Vs.Word.ToLower();
        var needIn = await VpRemind.Needs(db, me, c.Today, c.Vs);
        var work = off.Contains(slot) ? new List<Item>() : Work(c, uid);
        var over = work.Where(x => x.Kind == "viec-qua-han").ToList(); var tod = work.Where(x => x.Kind == "viec-hom-nay").ToList();
        if (slot == SlotMorning)
        {
            if (needIn) lines.Add($"Chưa {w}: bấm để {w} trước {c.Vs.CheckIn}");
            if (!off.Contains(slot))
            {
                if (over.Count > 0) lines.Add($"{over.Count} việc quá hạn: {Names(over)}");
                if (tod.Count > 0) lines.Add($"{tod.Count} việc đến hạn hôm nay: {Names(tod)}");
                var soon = work.Where(x => x.Kind == "viec-sap-han").ToList(); if (soon.Count > 0) lines.Add($"{soon.Count} việc sắp đến hạn: {Names(soon)}");
                var rv = work.Count(x => x.Kind == "nghiem-thu"); if (rv > 0) lines.Add($"{rv} sản phẩm chờ bạn nghiệm thu");
                var cf = work.Count(x => x.Kind == "xac-nhan-viec"); if (cf > 0) lines.Add($"{cf} việc tự tạo chờ bạn xác nhận");
                var dx = work.Count(x => x.Kind == "de-xuat"); if (dx > 0) lines.Add($"{dx} đề xuất chờ bạn duyệt");
                if (me.Attendance && await LuongController.PendingConfirm(db, me.Id) is { } pc && System.Text.Json.JsonSerializer.SerializeToElement(pc) is var j
                    && (!j.TryGetProperty("feedbackStatus", out var fs) || fs.ValueKind == System.Text.Json.JsonValueKind.Null))
                    lines.Add($"Xác nhận phiếu lương tháng {j.GetProperty("month").GetString()} trước {DateOnly.Parse(j.GetProperty("to").GetString()!):dd/MM}");
                if (FirstWorkdayOfWeek(c.Today, c.Vs))
                {
                    var al = ProjectAlerts(c, uid);
                    if (al.Count > 0) lines.Add($"Đầu tuần: {al.Count} cảnh báo dự án ({al.Count(x => x.Lvl == "bad")} hợp đồng quá hạn) cần cập nhật");
                }
            }
            if (lines.Count == 0) return null;
            var title = lines.Count == 1 && needIn ? c.Vs.Word : "Nhắc việc hôm nay";
            return (title, (lines.Count == 1 && needIn ? "Chào buổi sáng! " : "Chào buổi sáng!\n") + (lines.Count == 1 && needIn ? $"Hôm nay bạn chưa {w}. Bấm để {w} trước {c.Vs.CheckIn}." : Lines(lines)));
        }
        // buổi chiều: việc đến hạn hôm nay chưa nộp, việc quá hạn, chưa nhận nhiệm vụ
        if (needIn) lines.Add($"Hôm nay bạn chưa {w}");
        if (tod.Count > 0) lines.Add($"{tod.Count} việc hạn hôm nay chưa {(KpiSettings.Load(db).ResultMode ? "nộp sản phẩm" : "báo xong")}: {Names(tod, 3)}");
        if (over.Count > 0) lines.Add($"{over.Count} việc quá hạn: {Names(over)}");
        if (lines.Count == 0) return null;
        return ("Nhắc việc cuối ngày", Lines(lines));
    }

    /// <summary>Gửi bản tin theo khung giờ (một lần mỗi ngày làm việc). Trả về (khung, số người, số thiết bị) hoặc null.</summary>
    public static async Task<(string Slot, int People, int Devices)?> SlotTick(AppDbContext db, DateTime now, ILogger? log = null, CancellationToken ct = default)
    {
        var vs = VpSettings.Load(db); var today = DateOnly.FromDateTime(now);
        if (VnTime.WorkValue(today, vs) <= 0) return null;
        string? slot = null, key = null;
        if (TimeSpan.TryParse(vs.RemindAt, out var ra) && now.TimeOfDay >= ra && now.TimeOfDay <= ra.Add(TimeSpan.FromHours(3))) { slot = SlotMorning; key = VpRemind.SentKey; }
        else if (TimeSpan.TryParse(vs.NhacChieu, out var ca) && now.TimeOfDay >= ca && now.TimeOfDay <= ca.Add(TimeSpan.FromHours(2))) { slot = SlotAfternoon; key = AfternoonKey; }
        if (slot is null) return null;
        var row = await db.Settings.FirstOrDefaultAsync(x => x.Key == key, ct);
        var day = today.ToString("yyyy-MM-dd");
        if (row?.Value == day) return null;
        if (row is null) db.Settings.Add(row = new AppSetting { Key = key! });
        row.Value = day; row.UpdatedAt = DateTime.UtcNow; row.UpdatedBy = "he-thong";
        await db.SaveChangesAsync(ct); // đánh dấu trước: lỗi giữa chừng cũng không gửi trùng

        var withPush = (await db.Settings.AsNoTracking().Where(x => x.Key.StartsWith("push:")).Select(x => x.Key).ToListAsync(ct)).ToHashSet();
        if (withPush.Count == 0) return (slot, 0, 0);
        var c = await Load(db, today);
        var locked = await StaffFilter.LockedUsers(db);
        int people = 0, devices = 0;
        foreach (var e in c.EmpByUser.Values.Where(e => withPush.Contains(WebPush.SubKey(e.UserId!)) && StaffFilter.Working(e, locked, today)))
        {
            var d = await Digest(db, c, e, slot, OffSlots(db, e.UserId!));
            if (d is null) continue;
            var n = await WebPush.SendUser(db, e.UserId!, new { title = d.Value.Title, body = d.Value.Body, url = slot == SlotMorning && d.Value.Title == vs.Word ? "/#van-phong" : "/#nhac-nho", tag = $"nhac-{slot}-{day}" }, log, ct);
            if (n > 0) { people++; devices += n; }
        }
        return (slot, people, devices);
    }

    /// <summary>Gửi các tin nhắc đã đến giờ hẹn. Trả về số tin đã gửi.</summary>
    public static async Task<int> SendDue(AppDbContext db, ILogger? log = null, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var due = await db.Reminders.Where(r => r.SentAt == null && r.SendAt <= now).OrderBy(r => r.SendAt).Take(200).ToListAsync(ct);
        foreach (var r in due) { r.SentAt = now; }
        if (due.Count == 0) return 0;
        await db.SaveChangesAsync(ct);
        foreach (var r in due) await Push(db, r, log, ct);
        return due.Count;
    }

    public static Task<int> Push(AppDbContext db, Reminder r, ILogger? log = null, CancellationToken ct = default) =>
        WebPush.SendUser(db, r.ToUserId, new { title = "Nhắc việc" + (string.IsNullOrEmpty(r.FromName) ? "" : " từ " + r.FromName), body = r.Text, url = "/#nhac-nho", tag = "nhac-" + r.Id }, log, ct);
}
