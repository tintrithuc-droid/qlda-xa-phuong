using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Data;
using QldaTtts.Web.Services;

namespace QldaTtts.Web.Controllers;

/// <summary>
/// Bản 1.10.4: công việc theo dự án → nhiệm vụ → công việc (bảng ProjectTasks dùng chung với tab Công việc của dự án).
/// Giao việc: quyền sửa Công việc, KPI hoặc dự án giao cho mọi người; trưởng phòng giao cho người trong phòng.
/// Bản 1.10.17: Dự án (cha) › Gói thầu (con, không bắt buộc) › Công việc › việc con; không chọn người nhận = việc của tôi.
/// Việc tự tạo của người không có quyền giao việc: người giao việc cha, trưởng phòng hoặc Ban giám đốc xác nhận mới tính KPI.
/// Gia hạn (dời hạn muộn hơn) giữ hạn ban đầu và đếm số lần; nghiệm thu chấm chất lượng 1–5 sao hoặc mở lại (đếm số lần mở lại).
/// </summary>
[Authorize, Route("api/vp/viec")]
public class ViecController : ApiControllerBase
{
    private readonly FileStore _store;
    public ViecController(AppDbContext db, UserContext uc, FileStore store) : base(db, uc) { _store = store; }

    public static readonly string[] Open = { "Chưa bắt đầu", "Đang thực hiện" };
    private const string Done = "Hoàn thành", Cancelled = "Đã hủy";

    private HashSet<string> _managed = new();
    private HashSet<string> _pendingExt = new();
    private Dictionary<string, Employee> _empByUser = new();
    private HashSet<string> _off = new(); // Bản 1.10.21: tài khoản của người đã nghỉ việc hoặc đã khóa: không giao việc, phối hợp, theo dõi mới
    private Dictionary<string, decimal> _otHours = new();

    /// <summary>Bản 1.10.17: trạng thái riêng của một người phối hợp (như e-work TaskAssignments): S trạng thái, P tiến độ %, D ngày xong, R kết quả.</summary>
    public class CollabSt { public string S { get; set; } = "Chưa bắt đầu"; public int P { get; set; } public DateOnly? D { get; set; } public string? R { get; set; } }
    public static Dictionary<string, CollabSt> CollabStates(ProjectTask t)
    {
        if (string.IsNullOrWhiteSpace(t.CollabState)) return new();
        try { return System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, CollabSt>>(t.CollabState) ?? new(); } catch (System.Text.Json.JsonException) { return new(); }
    }
    public static void SaveCollab(ProjectTask t, Dictionary<string, CollabSt> st) => t.CollabState = st.Count == 0 ? null : System.Text.Json.JsonSerializer.Serialize(st);
    /// <summary>Loại công việc gợi ý sẵn cho công ty CNTT; danh sách thực tế cộng thêm các loại đã dùng (kể cả lấy từ e-work).</summary>
    public static readonly string[] DefaultTypes = { "Khảo sát, tư vấn", "Phân tích, thiết kế", "Lập trình", "Kiểm thử", "Triển khai, cài đặt", "Đào tạo, chuyển giao", "Hỗ trợ, bảo hành", "Hồ sơ, thủ tục dự án", "Hành chính, văn phòng", "Kinh doanh" };
    /// <summary>Quyền "cong-viec": xem = xem mọi công việc; sửa = giao việc cho mọi người. Người quản lý KPI, dự án (quyền sửa) cũng giao được.</summary>
    // Bản 1.10.53: nhóm vừa được mở nhập phần dự án (du-an:nhap) không kéo theo quyền giao, nghiệm thu việc của người khác; nhóm đã có quyền cập nhật từ trước giữ nguyên
    private bool Boss => Uc.IsAdmin || Uc.Can("cong-viec", true) || Uc.Can("kpi", true) || Uc.Can("du-an", true) && Uc.Group?.Perms.GetValueOrDefault("du-an:nhap") != "1";
    private bool SeeAll => Boss || Uc.Can("cong-viec") || Uc.Can("kpi");
    private string Me => Uc.User!.Id;

    private async Task Prepare()
    {
        _managed = (await Db.Departments.AsNoTracking().Where(d => d.ManagerUserId == Me || d.DeputyUserId == Me).Select(d => d.Id).ToListAsync()).ToHashSet();
        _empByUser = (await Db.Employees.AsNoTracking().Where(e => e.UserId != null).ToListAsync()).GroupBy(e => e.UserId!).ToDictionary(g => g.Key, g => g.First());
        var lockedU = await StaffFilter.LockedUsers(Db);
        _off = _empByUser.Values.Where(e => !StaffFilter.Working(e, lockedU)).Select(e => e.UserId!).Concat(lockedU).ToHashSet();
        _pendingExt = (await Db.TaskLogs.AsNoTracking().Where(l => l.Kind == "xin-gia-han" && l.State == "Chờ duyệt").Select(l => l.TaskId).ToListAsync()).ToHashSet();
        _otHours = (await Db.Requests.AsNoTracking().Where(r => r.TaskId != null && r.Type == "Tăng ca" && r.Status != "Từ chối" && r.Status != "Đã hủy").Select(r => new { r.TaskId, r.Hours }).ToListAsync())
            .GroupBy(r => r.TaskId!).ToDictionary(g => g.Key, g => g.Sum(r => r.Hours ?? 0));
    }
    private bool ManagerOf(string? userId) => userId is not null && _empByUser.TryGetValue(userId, out var e) && e.DepartmentId is not null && _managed.Contains(e.DepartmentId);
    private bool CanAssignTo(string userId) => Boss || ManagerOf(userId);
    private bool CanManage(ProjectTask t) => Boss || (t.AssignedByUserId == Me && t.AssigneeUserId != Me) || (ManagerOf(t.AssigneeUserId) && t.AssigneeUserId != Me);
    private bool Mine(ProjectTask t) => t.AssigneeUserId == Me || KpiController.CollabIds(t).Contains(Me);
    public static List<string> WatchIds(ProjectTask t) => (t.Watchers ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
    /// <summary>Bản 1.10.17 (anh Trí 26/11, như e-work): Việc của tôi = tôi tự làm (tự tạo cho mình); Được giao = người khác giao tôi làm chính, phối hợp hoặc theo dõi;
    /// Tôi giao = tôi giao cho người khác.</summary>
    private bool SelfMade(ProjectTask t) => t.AssigneeUserId == Me && (t.AssignedByUserId == null || t.AssignedByUserId == Me);
    private bool Given(ProjectTask t) => (t.AssigneeUserId == Me && t.AssignedByUserId != null && t.AssignedByUserId != Me) || KpiController.CollabIds(t).Contains(Me) || WatchIds(t).Contains(Me);
    private bool GaveOut(ProjectTask t) => t.AssignedByUserId == Me && t.AssigneeUserId != Me;
    private IEnumerable<ProjectTask> InScopeOf(string scope, IEnumerable<ProjectTask> all) => scope switch
    {
        "my" => all.Where(SelfMade),
        "duoc" => all.Where(Given),
        "giao" => all.Where(GaveOut),
        "dept" => all.Where(t => (ManagerOf(t.AssigneeUserId) || (Boss && t.AssigneeUserId != null)) && t.AssigneeUserId != Me),
        _ => all.Where(CanSee)
    };
    /// <summary>Bản 1.10.17: việc thuộc dự án mở xem cho mọi người xem được dự án ("không gì phải giấu", anh Trí 22/11).</summary>
    private bool CanSee(ProjectTask t) => Mine(t) || WatchIds(t).Contains(Me) || t.AssignedByUserId == Me || CanManage(t) || (SeeAll && (t.ProjectId is null || Uc.InScope(t.ProjectId)))
        || (t.ProjectId is not null && Uc.Can("du-an") && Uc.InScope(t.ProjectId));
    private bool CanConfirm(ProjectTask t, ProjectTask? parent) => t.Arising && t.ArisingConfirmedAt is null && t.Status != Cancelled && t.AssigneeUserId != Me
        && (Boss || ManagerOf(t.AssigneeUserId) || (parent is not null && (parent.AssignedByUserId == Me || parent.AssigneeUserId == Me)));
    /// <summary>Bản 1.10.17: việc báo xong mà người giao chưa nghiệm thu, quá ReviewDays ngày làm việc thì tự Đạt (anh Trí chọn 26/11/2026):
    /// không trừ người làm, không còn chờ nghiệm thu. Tính theo lúc báo xong (cũ thì theo ngày xong).</summary>
    public const int ReviewDays = 3;
    public static bool AutoAccepted(ProjectTask t, DateOnly today, VpSettings vs)
    {
        if (t.Status != Done || t.Quality != null) return false;
        var from = t.ReportedAt is { } ra ? DateOnly.FromDateTime(VnTime.ToVn(ra)) : t.DoneDate;
        if (from is null) return false;
        var n = 0; for (var d = from.Value.AddDays(1); d <= today && n <= ReviewDays; d = d.AddDays(1)) if (VnTime.WorkValue(d, vs) > 0) n++;
        return n > ReviewDays;
    }
    /// <summary>Việc tự làm của người có quyền giao việc (không phải việc tự tạo chờ xác nhận) thì báo xong là xong, không chờ ai nghiệm thu.</summary>
    public static bool NoReviewer(ProjectTask t) => t.AssignedByUserId is not null && t.AssignedByUserId == t.AssigneeUserId && !t.Arising;
    /// <param name="containers">việc đã chia việc con (sản phẩm thành phần): tự hoàn thành khi đủ việc con, không chờ nghiệm thu riêng (nghiệm thu từng việc con)</param>
    public static bool PendingReview(ProjectTask t, DateOnly today, VpSettings vs, HashSet<string>? containers = null) => t.Status == Done && t.Quality == null && !NoReviewer(t) && !AutoAccepted(t, today, vs) && !(containers?.Contains(t.Id) ?? false);

    /// <summary>Bản 1.10.38 (anh Trí 04/12/2026): việc đã chia sản phẩm thành phần (mốc) tự Hoàn thành khi mọi việc con đã nộp (Hoàn thành),
    /// tự trở lại Đang thực hiện khi có việc con bị trả lại sửa. Việc con phát sinh thêm vào việc được giao, việc con đã hủy không tính. Trả về true nếu có đổi.</summary>
    public static bool SyncParent(AppDbContext db, ProjectTask p, IEnumerable<ProjectTask> kids, string? byUserId, string byName, string byUser)
    {
        var live = kids.Where(k => (!k.Arising || p.Arising) && k.Status != Cancelled).ToList(); if (live.Count == 0 || p.Status == Cancelled) return false;
        var all = live.All(k => k.Status == Done); string? msg = null;
        if (all && p.Status != Done)
        {
            p.Status = Done; p.DoneDate = live.Max(k => k.DoneDate) ?? DateOnly.FromDateTime(VnTime.Now); p.ReportedAt = DateTime.UtcNow; p.Progress = 100;
            msg = $"Tự hoàn thành: đã nộp đủ {live.Count} sản phẩm thành phần";
        }
        else if (!all && p.Status == Done)
        {
            p.Status = "Đang thực hiện"; p.DoneDate = null; p.ReportedAt = null; p.Quality = null;
            msg = $"Trở lại đang thực hiện: còn {live.Count(k => k.Status != Done)} sản phẩm thành phần chưa xong";
        }
        if (msg is null) return false;
        p.UpdatedAt = DateTime.UtcNow; p.UpdatedBy = byUser;
        db.TaskLogs.Add(new TaskLog { Id = "tl-" + Guid.NewGuid().ToString("N")[..20], TaskId = p.Id, Kind = "cap-nhat", Content = msg, Progress = p.Progress,
            ByUserId = byUserId, ByName = byName, At = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, UpdatedBy = byUser });
        return true;
    }
    private async Task RollUp(string? parentId)
    {
        if (parentId is null) return;
        var p = await Db.Tasks.FirstOrDefaultAsync(x => x.Id == parentId); if (p is null) return;
        var kids = await Db.Tasks.Where(x => x.ParentId == parentId).ToListAsync();
        if (SyncParent(Db, p, kids, Uc.User!.Id, Uc.User.Name, Uc.User.Username)) await RollUp(p.ParentId);
    }

    /// <summary>Bản 1.10.17: đơn vị dùng Văn phòng (có nhân sự, không ẩn mục Công việc) thì mọi thêm/sửa công việc phải qua mục Công việc;
    /// tab Công việc của dự án chỉ là khung xem. Đơn vị chỉ dùng phần dự án giữ cách nhập cũ.</summary>
    public static async Task<bool> Unified(AppDbContext db)
    {
        if (!await db.Employees.AnyAsync()) return false;
        var br = await BrandingController.Load(db);
        var hide = br.TryGetValue("hideMods", out var h) ? h?.ToString() ?? "" : "";
        return !hide.Split(',').Select(x => x.Trim()).Contains("cong-viec");
    }

    private string NameOf(string? userId) => userId is not null && _empByUser.TryGetValue(userId, out var e) ? e.Name : "";

    private object Row(ProjectTask t, Dictionary<string, string> projects, Dictionary<string, string> packages, Dictionary<string, ProjectTask> byId, HashSet<string> parents, DateOnly today, int remind, VpSettings vs)
    {
        var auto = AutoAccepted(t, today, vs);
        byId.TryGetValue(t.ParentId ?? "", out var parent);
        var open = Open.Contains(t.Status ?? "Chưa bắt đầu");
        var col = KpiController.CollabIds(t); var wat = WatchIds(t); var cst = CollabStates(t);
        CollabSt St(string u) => cst.TryGetValue(u, out var x) ? x : new CollabSt();
        return new
        {
            t.Id, t.Name, t.Deliverable, t.Criteria, t.Scale, t.Share, t.ProjectId, projectName = t.ProjectId is not null && projects.TryGetValue(t.ProjectId, out var pn) ? pn : null,
            t.PackageId, packageName = t.PackageId is not null && packages.TryGetValue(t.PackageId, out var kn) ? kn : null,
            t.ParentId, parentName = parent?.Name, hasChildren = parents.Contains(t.Id), autoAccepted = auto, pendingReview = PendingReview(t, today, vs, parents),
            t.AssigneeUserId, assignee = t.AssigneeUserId is not null && NameOf(t.AssigneeUserId) is { Length: > 0 } an ? an : t.Assignee,
            collaborators = col, collabNames = col.Select(NameOf).Where(x => x.Length > 0).ToList(), watchers = wat, watcherNames = wat.Select(NameOf).Where(x => x.Length > 0).ToList(),
            collabStates = col.Select(u => { var x = St(u); return new { userId = u, name = NameOf(u), status = x.S, progress = x.P, doneDate = x.D, result = x.R }; }).ToList(),
            collabOpen = col.Count(u => St(u).S != Done), taskType = t.TaskType, overtimeHours = _otHours.GetValueOrDefault(t.Id),
            t.Progress, role = t.AssigneeUserId == Me ? (SelfMade(t) ? "tu-lam" : "chinh") : col.Contains(Me) ? "phoi-hop" : wat.Contains(Me) ? "theo-doi" : t.AssignedByUserId == Me ? "giao" : "",
            extendPending = _pendingExt.Contains(t.Id),
            t.AssignedByUserId, assignedBy = NameOf(t.AssignedByUserId),
            level = t.Priority, t.StartDate, t.Due, t.OriginalDue, t.ExtendCount, status = t.Status ?? "Chưa bắt đầu", t.DoneDate, t.Quality, t.ReopenCount,
            t.Arising, arisingConfirmed = t.ArisingConfirmedAt != null, t.Note, fromEwork = t.EworkId != null,
            overdue = open && t.Due < today, dueSoon = open && t.Due >= today && t.Due <= today.AddDays(remind),
            canEdit = CanManage(t) || (t.AssigneeUserId == Me && t.Arising && t.ArisingConfirmedAt is null),
            canWork = open && t.AssigneeUserId == Me,
            canUpdate = open && (t.AssigneeUserId == Me || col.Contains(Me)),
            canCollabDone = open && col.Contains(Me) && St(Me).S != Done,
            canAskExtend = open && t.AssigneeUserId == Me && !_pendingExt.Contains(t.Id) && t.Due != null,
            canReview = CanManage(t) && PendingReview(t, today, vs, parents),
            canConfirm = CanConfirm(t, parent)
        };
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? scope, [FromQuery] string? status, [FromQuery] string? project, [FromQuery] string? q, [FromQuery] string? month, [FromQuery] string? package, [FromQuery] string? type)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        await Prepare();
        var k = KpiSettings.Load(Db); var today = DateOnly.FromDateTime(VnTime.Now);
        var all = await Db.Tasks.AsNoTracking().ToListAsync();
        var byId = all.ToDictionary(t => t.Id);
        var parents = all.Where(t => t.ParentId != null).Select(t => t.ParentId!).ToHashSet();
        var projects = await Db.Projects.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.Name);
        var pkgs = await Db.Packages.AsNoTracking().Select(p => new { p.Id, p.ProjectId, p.Code, p.Name }).ToListAsync();
        var packages = pkgs.ToDictionary(p => p.Id, p => string.IsNullOrWhiteSpace(p.Code) ? p.Name : p.Code + " · " + p.Name);
        var vs = VpSettings.Load(Db);
        scope = scope is "dept" or "all" or "giao" or "duoc" ? scope : "my";
        var list = InScopeOf(scope, all);
        if (scope == "all" && !SeeAll) list = list.Where(CanSee);
        list = (status ?? "open") switch
        {
            "open" => list.Where(t => Open.Contains(t.Status ?? "Chưa bắt đầu") || (k.ResultMode && PendingReview(t, today, vs, parents))),
            "overdue" => list.Where(t => Open.Contains(t.Status ?? "Chưa bắt đầu") && t.Due < today),
            "confirm" => list.Where(t => t.Arising && t.ArisingConfirmedAt == null && t.Status != Cancelled),
            "review" => list.Where(t => PendingReview(t, today, vs, parents)),
            "done" => list.Where(t => t.Status == Done),
            _ => list
        };
        if (!string.IsNullOrEmpty(project)) list = project == "-" ? list.Where(t => t.ProjectId == null) : list.Where(t => t.ProjectId == project);
        if (!string.IsNullOrEmpty(package)) list = package == "-" ? list.Where(t => t.PackageId == null) : list.Where(t => t.PackageId == package);
        if (!string.IsNullOrEmpty(type)) list = list.Where(t => (t.TaskType ?? "") == (type == "-" ? "" : type));
        if (!string.IsNullOrEmpty(month) && DateOnly.TryParse(month + "-01", out var mf))
        { var mt = mf.AddMonths(1); list = list.Where(t => (t.Due >= mf && t.Due < mt) || (t.DoneDate >= mf && t.DoneDate < mt)); }
        if (!string.IsNullOrWhiteSpace(q)) { var nq = KpiController.Norm(q); list = list.Where(t => KpiController.Norm(t.Name).Contains(nq) || KpiController.Norm(t.Assignee).Contains(nq)); }
        // bản 1.10.18 (theo kết quả): sản phẩm chờ nghiệm thu luôn ở đầu
        var rows = list.OrderBy(t => k.ResultMode && PendingReview(t, today, vs, parents) ? 0 : 1).ThenBy(t => Open.Contains(t.Status ?? "Chưa bắt đầu") ? 0 : 1).ThenBy(t => t.Due ?? DateOnly.MaxValue).Take(1000)
            .Select(t => Row(t, projects, packages, byId, parents, today, k.RemindDays, vs)).ToList();
        // tổng hợp theo dự án → gói thầu trên toàn bộ việc người xem được thấy trong phạm vi đang chọn (không theo bộ lọc trạng thái):
        // tổng số việc (không tính nhiệm vụ đã chia việc con), đang làm, quá hạn, chờ nghiệm thu, đã xong
        var basis = InScopeOf(scope, all).Where(t => t.Status != Cancelled && !parents.Contains(t.Id)).ToList();
        object Sum(IEnumerable<ProjectTask> xs)
        {
            var l = xs.ToList(); var open = l.Where(t => Open.Contains(t.Status ?? "Chưa bắt đầu")).ToList();
            var done = l.Count(t => t.Status == Done);
            var review = l.Count(t => PendingReview(t, today, vs, parents));
            return new { total = l.Count, open = open.Count, overdue = open.Count(t => t.Due < today), review, done, accepted = done - review, pct = l.Count == 0 ? 0 : (int)Math.Round(100.0 * done / l.Count) };
        }
        var summary = basis.GroupBy(t => t.ProjectId ?? "").Select(g => new
        {
            projectId = g.Key.Length == 0 ? null : g.Key, projectName = g.Key.Length == 0 ? null : projects.GetValueOrDefault(g.Key),
            sum = Sum(g),
            packages = g.GroupBy(t => t.PackageId ?? "").Select(h => new { packageId = h.Key.Length == 0 ? null : h.Key, packageName = h.Key.Length == 0 ? null : packages.GetValueOrDefault(h.Key), sum = Sum(h) })
                .OrderBy(x => x.packageId is null ? 1 : 0).ThenBy(x => x.packageName).ToList()
        }).OrderBy(x => x.projectId is null ? 1 : 0).ThenBy(x => x.projectName).ToList();
        // việc cha có thể chọn khi tạo việc phát sinh: nhiệm vụ, công việc đang mở của tôi hoặc trong phạm vi
        var parentOpts = all.Where(t => Open.Contains(t.Status ?? "Chưa bắt đầu") && (Mine(t) || CanManage(t) || (t.AssigneeUserId == null && (t.ProjectId == null || Uc.InScope(t.ProjectId)))))
            .OrderBy(t => t.ProjectId is null ? "" : projects.GetValueOrDefault(t.ProjectId, "")).ThenBy(t => t.Name).Take(400)
            .Select(t => new { t.Id, t.Name, t.ProjectId, t.PackageId, projectName = t.ProjectId is null ? null : projects.GetValueOrDefault(t.ProjectId), packageName = t.PackageId is null ? null : packages.GetValueOrDefault(t.PackageId) }).ToList();
        return Ok(new
        {
            counts = new { my = all.Count(t => SelfMade(t) && Open.Contains(t.Status ?? "Chưa bắt đầu")), duoc = all.Count(t => Given(t) && Open.Contains(t.Status ?? "Chưa bắt đầu")),
                giao = all.Count(t => GaveOut(t) && (Open.Contains(t.Status ?? "Chưa bắt đầu") || PendingReview(t, today, vs, parents))) },
            resultMode = k.ResultMode, trackProgress = !k.ResultMode || k.TrackProgress,
            unified = await Unified(Db), scope, rows, total = rows.Count, parents = parentOpts, levels = k.Levels.Select(l => l.Name), summary,
            types = DefaultTypes.Concat(all.Where(t => !string.IsNullOrWhiteSpace(t.TaskType)).Select(t => t.TaskType!.Trim())).Distinct().OrderBy(x => x).ToList(), reviewDays = ReviewDays,
            packages = pkgs.Where(p => p.ProjectId != null && Uc.InScope(p.ProjectId)).OrderBy(p => p.Code).ThenBy(p => p.Name).Select(p => new { id = p.Id, p.ProjectId, name = packages[p.Id] }),
            projects = projects.Where(p => Uc.InScope(p.Key)).OrderBy(p => p.Value).Select(p => new { id = p.Key, name = p.Value }),
            perms = new { boss = Boss, seeAll = SeeAll, managed = _managed, assignable = Boss ? null : _empByUser.Values.Where(e => e.DepartmentId != null && _managed.Contains(e.DepartmentId) && !_off.Contains(e.UserId!)).Select(e => e.UserId).ToList() }
        });
    }

    public record TaskBody(string? Name, string? Note, string? ProjectId, string? ParentId, string? AssigneeUserId, List<string>? Collaborators, string? Level,
        DateOnly? StartDate, DateOnly? Due, bool Correct = false, string? PackageId = null, List<string>? Watchers = null, string? TaskType = null,
        string? Deliverable = null, string? Criteria = null, int? Scale = null, bool Approval = false);
    private static string? Cut(string? s, int n) => string.IsNullOrWhiteSpace(s) ? null : s.Trim().Length > n ? s.Trim()[..n] : s.Trim();

    /// <summary>Gói thầu phải thuộc đúng dự án của việc; trống = việc chung của dự án.</summary>
    private async Task<(string? id, string? err)> CheckPackage(string? packageId, string? projectId)
    {
        if (string.IsNullOrEmpty(packageId)) return (null, null);
        if (projectId is null) return (null, "Chọn dự án trước khi chọn gói thầu.");
        if (!ValidId(packageId) || !await Db.Packages.AnyAsync(p => p.Id == packageId && p.ProjectId == projectId)) return (null, "Gói thầu không thuộc dự án đã chọn.");
        return (packageId, null);
    }

    private async Task<(ProjectTask? parent, string? err)> CheckParent(string? parentId, string? selfId = null)
    {
        if (string.IsNullOrEmpty(parentId)) return (null, null);
        if (!ValidId(parentId) || parentId == selfId) return (null, "Việc cha không hợp lệ.");
        var p = await Db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == parentId);
        if (p is null || !CanSee(p)) return (null, "Không thấy nhiệm vụ/công việc cha.");
        // không tạo vòng: việc cha không được là con cháu của chính việc này
        for (var x = p; selfId is not null && x?.ParentId is not null;) { if (x.ParentId == selfId) return (null, "Việc cha không được là việc con của chính việc này."); x = await Db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == x.ParentId); }
        return (p, null);
    }
    private static string? Type(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim().Length > 100 ? s.Trim()[..100] : s.Trim();
    private string? Collab(List<string>? ids, string? assignee) => ids is null ? null :
        string.Join(",", ids.Where(i => i != assignee && _empByUser.ContainsKey(i) && !_off.Contains(i)).Distinct().Take(20)) is { Length: > 0 } s ? s : null;

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] TaskBody b)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        await Prepare();
        var name = (b.Name ?? "").Trim(); if (name.Length == 0) return Error(400, "Nhập tên công việc.");
        if (b.Due is null) return Error(400, "Nhập hạn hoàn thành.");
        if (KpiSettings.Load(Db).ResultMode && string.IsNullOrWhiteSpace(b.Deliverable)) return Error(400, "Ghi sản phẩm bàn giao: giao cái gì để người giao kiểm được.");
        if (b.StartDate is { } sd && sd > b.Due) return Error(400, "Ngày bắt đầu sau hạn hoàn thành.");
        var assignee = string.IsNullOrEmpty(b.AssigneeUserId) ? Me : b.AssigneeUserId;
        if (!_empByUser.ContainsKey(assignee)) return Error(400, "Người được giao chưa có hồ sơ nhân sự.");
        if (assignee != Me && _off.Contains(assignee)) return Error(400, "Người này đã nghỉ việc hoặc tài khoản đã khóa, không giao việc được.");
        var (parent, perr) = await CheckParent(b.ParentId); if (perr is not null) return Error(400, perr);
        var self = assignee == Me && !Boss;
        if (assignee != Me && !CanAssignTo(assignee)) return Denied("Chỉ trưởng phòng giao việc cho người trong phòng; người quản lý KPI, dự án giao cho mọi người.");
        // Bản 1.10.17 (anh Trí 26/11): không chọn người nhận = người tạo tự xử lý; tạo ngay ở dự án, gói thầu hoặc việc nội bộ, không bắt chọn việc cha.
        // Người không có quyền giao việc tự tạo thì vẫn là việc tự nhận: trưởng phòng hoặc Ban giám đốc xác nhận mới tính KPI.
        var projectId = parent?.ProjectId ?? (string.IsNullOrEmpty(b.ProjectId) ? null : b.ProjectId);
        if (projectId is not null && (!await Db.Projects.AnyAsync(p => p.Id == projectId) || !Uc.InScope(projectId))) return Error(400, "Dự án không hợp lệ hoặc ngoài phạm vi được giao.");
        var (packageId, kerr) = parent is not null ? (parent.PackageId, null) : await CheckPackage(b.PackageId, projectId); if (kerr is not null) return Error(400, kerr);
        var t = new ProjectTask
        {
            Id = "cv-" + Guid.NewGuid().ToString("N")[..20], Name = name.Length > 500 ? name[..500] : name, Note = b.Note?.Trim(), ProjectId = projectId, PackageId = packageId, ParentId = parent?.Id,
            AssigneeUserId = assignee, Assignee = NameOf(assignee), Collaborators = Collab(b.Collaborators, assignee), Watchers = Collab(b.Watchers, assignee), AssignedByUserId = Me,
            Priority = string.IsNullOrWhiteSpace(b.Level) ? KpiSettings.Load(Db).Levels.FirstOrDefault()?.Name : b.Level.Trim(), StartDate = b.StartDate ?? DateOnly.FromDateTime(VnTime.Now), Due = b.Due,
            TaskType = Type(b.TaskType), Deliverable = Cut(b.Deliverable, 500), Criteria = Cut(b.Criteria, 1000), Status = "Chưa bắt đầu", Arising = self, UpdatedAt = DateTime.UtcNow, UpdatedBy = Uc.User.Username
        };
        t.Scale = parent is null && b.Scale is 2 or 4 ? b.Scale : 1; // có Scale = việc giao từ bản 1.10.24, được tính KPI theo sản phẩm
        Db.Tasks.Add(t);
        AddLog(t, "giao", assignee == Me ? "Tạo việc của tôi" : $"Giao cho {t.Assignee}, hạn {t.Due:dd/MM/yyyy}");
        // Bản 1.10.24 (anh Trí 26/11/2026: "tự động, không phải nhập gì, chỉ xác định ban đầu"): sản phẩm cần phê duyệt thì phần mềm tự chia 3 mốc kết quả
        // 40/30/30 (Dự thảo / Trình thẩm định / Được phê duyệt), hạn mốc tự đặt ở 50% và 70% thời gian, mốc cuối là hạn của sản phẩm.
        if (b.Approval && parent is null)
        {
            var st0 = t.StartDate!.Value; var span = Math.Max(0, t.Due!.Value.DayNumber - st0.DayNumber);
            var d1 = st0.AddDays((int)Math.Round(span * 0.5)); var d2 = st0.AddDays((int)Math.Round(span * 0.7));
            var prod = string.IsNullOrWhiteSpace(t.Deliverable) ? t.Name : t.Deliverable!;
            var ms = new (string n, string dl, int sh, DateOnly due)[] {
                ("Mốc 1: Dự thảo", "Hồ sơ dự thảo đủ thành phần (Trưởng phòng kiểm tra)", 40, d1),
                ("Mốc 2: Trình thẩm định", "Hồ sơ đã trình thẩm định, có văn bản nộp hoặc tiếp nhận", 30, d2 < d1 ? d1 : d2),
                ("Mốc 3: Được phê duyệt", prod + " — có quyết định, văn bản phê duyệt", 30, t.Due!.Value) };
            var i = 0;
            foreach (var m in ms)
            {
                var c = new ProjectTask
                {
                    Id = "cv-" + Guid.NewGuid().ToString("N")[..20], Name = Cut($"{t.Name} – {m.n}", 500)!, ProjectId = t.ProjectId, PackageId = t.PackageId, ParentId = t.Id,
                    AssigneeUserId = t.AssigneeUserId, Assignee = t.Assignee, Collaborators = t.Collaborators, Watchers = t.Watchers, AssignedByUserId = Me, Priority = t.Priority,
                    StartDate = i == 0 ? st0 : ms[i - 1].due, Due = m.due, TaskType = t.TaskType, Deliverable = Cut(m.dl, 500), Share = m.sh, Scale = 1, Status = "Chưa bắt đầu", Arising = self,
                    UpdatedAt = DateTime.UtcNow, UpdatedBy = Uc.User.Username
                };
                Db.Tasks.Add(c); AddLog(c, "giao", $"Mốc kết quả tự chia ({m.sh}%), hạn {c.Due:dd/MM/yyyy}"); i++;
            }
        }
        Uc.Log(self ? "Tạo việc phát sinh" : "Giao việc", "Công việc", $"{t.Name} → {t.Assignee}", "tasks", t.Id);
        await Db.SaveChangesAsync();
        return Ok(new { ok = true, id = t.Id, arising = t.Arising });
    }

    private async Task<(ProjectTask? t, IActionResult? err)> Load(string id)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return (null, NotSignedIn());
        if (!ValidId(id)) return (null, Error(400, "Mã không hợp lệ."));
        await Prepare();
        var t = await Db.Tasks.FirstOrDefaultAsync(x => x.Id == id);
        if (t is null || !CanSee(t)) return (null, NotFound());
        return (t, null);
    }
    private void Touch(ProjectTask t) { t.UpdatedAt = DateTime.UtcNow; t.UpdatedBy = Uc.User!.Username; }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] TaskBody b)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        var ownDraft = t!.AssigneeUserId == Me && t.Arising && t.ArisingConfirmedAt is null;
        if (!CanManage(t) && !ownDraft) return Denied("Chỉ người giao việc, trưởng phòng hoặc người quản lý được sửa.");
        if (!string.IsNullOrWhiteSpace(b.Name)) t.Name = b.Name.Trim().Length > 500 ? b.Name.Trim()[..500] : b.Name.Trim();
        if (b.Note is not null) t.Note = b.Note.Trim();
        if (b.Level is not null) t.Priority = b.Level.Trim();
        if (b.TaskType is not null) t.TaskType = Type(b.TaskType);
        if (b.Deliverable is not null)
        {
            if (string.IsNullOrWhiteSpace(b.Deliverable) && !string.IsNullOrWhiteSpace(t.Deliverable) && KpiSettings.Load(Db).ResultMode) return Error(400, "Không xóa trống sản phẩm bàn giao.");
            t.Deliverable = Cut(b.Deliverable, 500);
        }
        if (b.Criteria is not null) t.Criteria = Cut(b.Criteria, 1000);
        if (b.Scale is int sc && t.ParentId is null) t.Scale = sc is 2 or 4 ? sc : 1;
        if (b.StartDate is not null) t.StartDate = b.StartDate;
        if (b.Collaborators is not null)
        {
            t.Collaborators = Collab(b.Collaborators, t.AssigneeUserId);
            var cs = CollabStates(t); var keep = KpiController.CollabIds(t);
            foreach (var u in cs.Keys.Where(u => !keep.Contains(u)).ToList()) cs.Remove(u);
            SaveCollab(t, cs);
        }
        if (b.Watchers is not null) t.Watchers = Collab(b.Watchers, t.AssigneeUserId);
        if (!string.IsNullOrEmpty(b.AssigneeUserId) && b.AssigneeUserId != t.AssigneeUserId)
        {
            if (!CanAssignTo(b.AssigneeUserId) || !_empByUser.ContainsKey(b.AssigneeUserId)) return Denied("Không giao được cho người này.");
            if (_off.Contains(b.AssigneeUserId)) return Error(400, "Người này đã nghỉ việc hoặc tài khoản đã khóa, không giao việc được.");
            t.AssigneeUserId = b.AssigneeUserId; t.Assignee = NameOf(b.AssigneeUserId); t.Collaborators = Collab(KpiController.CollabIds(t), t.AssigneeUserId);
        }
        if (b.ParentId is not null && b.ParentId != (t.ParentId ?? ""))
        {
            var (parent, perr) = await CheckParent(b.ParentId, t.Id); if (perr is not null) return Error(400, perr);
            t.ParentId = parent?.Id; if (parent is not null) { t.ProjectId = parent.ProjectId; t.PackageId = parent.PackageId; }
        }
        if (t.ParentId is null && b.ProjectId is not null)
        {
            var pid = b.ProjectId.Length == 0 ? null : b.ProjectId;
            if (pid is not null && (!await Db.Projects.AnyAsync(p => p.Id == pid) || !Uc.InScope(pid))) return Error(400, "Dự án không hợp lệ.");
            if (pid != t.ProjectId) t.PackageId = null;
            t.ProjectId = pid;
        }
        if (t.ParentId is null && b.PackageId is not null && b.PackageId != (t.PackageId ?? ""))
        {
            var (kid, kerr) = await CheckPackage(b.PackageId, t.ProjectId); if (kerr is not null) return Error(400, kerr);
            t.PackageId = kid;
        }
        if (b.Due is { } nd && nd != t.Due)
        {
            if (t.StartDate is { } s0 && s0 > nd) return Error(400, "Hạn trước ngày bắt đầu.");
            // dời hạn muộn hơn khi việc đã giao (không phải sửa nhầm) là gia hạn
            if (t.Due is { } od && nd > od && !ownDraft && !(b.Correct && Boss)) { t.OriginalDue ??= od; t.ExtendCount++; LateExtend(t, od, Today); AddLog(t, "gia-han", $"Người giao gia hạn từ {od:dd/MM/yyyy}", newDue: nd); }
            t.Due = nd;
        }
        Touch(t);
        Uc.Log("Cập nhật công việc", "Công việc", t.Name, "tasks", t.Id);
        await Db.SaveChangesAsync();
        return Ok(new { ok = true, t.ExtendCount });
    }

    public record StatusBody(string? Status, DateOnly? DoneDate, string? Result);

    /// <summary>Người làm hoặc người quản lý cập nhật trạng thái; báo hoàn thành kèm ngày xong và kết quả.</summary>
    [HttpPost("{id}/trang-thai")]
    public async Task<IActionResult> SetStatus(string id, [FromBody] StatusBody b)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        if (t!.AssigneeUserId != Me && !CanManage(t)) return Denied("Chỉ người được giao hoặc người quản lý cập nhật.");
        if (b.Status == Done && t.AssigneeUserId != Me) return Denied("Người làm chính báo xong; người giao việc nghiệm thu.");
        var st = b.Status ?? "";
        if (st is not ("Chưa bắt đầu" or "Đang thực hiện" or "Tạm dừng" or Done)) return Error(400, "Trạng thái không hợp lệ.");
        if (t.Status == Cancelled) return Error(409, "Việc đã hủy.");
        if (st == "Tạm dừng" && !CanManage(t)) return Denied("Tạm dừng việc do người giao việc quyết định.");
        var today = DateOnly.FromDateTime(VnTime.Now);
        if (st == Done)
        {
            if (parentHasOpenChildren(t.Id)) return Error(409, "Còn việc con chưa xong.");
            var dd = b.DoneDate ?? today; if (KpiSettings.Load(Db).ResultMode) dd = today; // theo kết quả: ngày nộp là ngày thật, không ghi lùi để tránh trễ hạn
            if (dd > today) return Error(400, "Ngày hoàn thành không được sau hôm nay.");
            // bản 1.10.18 (theo kết quả): nộp sản phẩm phải có tệp, đường dẫn hoặc nơi kiểm tra
            if (KpiSettings.Load(Db).ResultMode && string.IsNullOrWhiteSpace(b.Result)) return Error(400, "Nộp sản phẩm: đính kèm tệp, ảnh chụp, hoặc ghi kết quả và nơi kiểm tra.");
            t.DoneDate = dd; t.ReportedAt = DateTime.UtcNow; t.Progress = 100;
            var cs0 = CollabStates(t); var notDone = KpiController.CollabIds(t).Where(u => !(cs0.TryGetValue(u, out var x) && x.S == Done)).Select(NameOf).Where(n => n.Length > 0).ToList();
            AddLog(t, "bao-xong", (string.IsNullOrWhiteSpace(b.Result) ? $"Báo xong ngày {dd:dd/MM/yyyy}" : b.Result.Trim())
                + (notDone.Count > 0 ? $"\n(Người phối hợp chưa báo xong phần mình: {string.Join(", ", notDone)})" : ""), 100);
            if (!string.IsNullOrWhiteSpace(b.Result)) t.Note = string.Join("\n", new[] { t.Note, $"Kết quả ({dd:dd/MM/yyyy}): {b.Result.Trim()}" }.Where(x => !string.IsNullOrEmpty(x)));
        }
        else { t.DoneDate = null; t.ReportedAt = null; if (st != t.Status) AddLog(t, "cap-nhat", "Chuyển sang " + st.ToLower()); }
        t.Status = st; Touch(t);
        await RollUp(t.ParentId);
        Uc.Log(st == Done ? "Báo hoàn thành công việc" : "Cập nhật trạng thái công việc", "Công việc", $"{t.Name}: {st}", "tasks", t.Id);
        await Db.SaveChangesAsync();
        await DongViec.Handover(Db, "viec:" + t.Id, Uc.User!.Id);
        return Ok(new { ok = true });
    }
    private bool parentHasOpenChildren(string id) => Db.Tasks.Any(x => x.ParentId == id && x.Status != Done && x.Status != Cancelled);

    public record ReviewBody(int? Quality, bool Reopen, DateOnly? NewDue, string? Note);

    /// <summary>Nghiệm thu: chấm chất lượng 1–5 sao, hoặc mở lại (yêu cầu làm lại, có thể cho hạn mới, không tính là gia hạn).</summary>
    [HttpPost("{id}/nghiem-thu")]
    public async Task<IActionResult> Review(string id, [FromBody] ReviewBody b)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        if (!CanManage(t!)) return Denied("Người giao việc, trưởng phòng hoặc người quản lý nghiệm thu (không tự nghiệm thu việc của mình).");
        if (t!.Status != Done) return Error(409, "Việc chưa báo hoàn thành.");
        if (t.Quality != null) return Error(409, "Việc đã nghiệm thu.");
        if (AutoAccepted(t, DateOnly.FromDateTime(VnTime.Now), VpSettings.Load(Db))) return Error(409, $"Quá {ReviewDays} ngày làm việc không nghiệm thu nên việc đã tự Đạt.");
        var line = b.Note?.Trim();
        if (b.Reopen)
        {
            if (KpiSettings.Load(Db).ResultMode && string.IsNullOrWhiteSpace(b.Note)) return Error(400, "Chưa đạt: ghi rõ cần sửa gì.");
            t.Status = "Đang thực hiện"; t.DoneDate = null; t.ReportedAt = null; t.Quality = null; t.ReopenCount++;
            if (b.NewDue is { } nd) t.Due = nd;
            AddLog(t, "mo-lai", b.Note?.Trim() is { Length: > 0 } rn ? rn : "Yêu cầu làm lại", newDue: b.NewDue);
            line = $"{(KpiSettings.Load(Db).ResultMode ? "Chưa đạt, trả lại sửa" : "Mở lại")} lần {t.ReopenCount} ({VnTime.Now:dd/MM/yyyy}){(string.IsNullOrEmpty(line) ? "" : ": " + line)}";
        }
        else
        {
            if (b.Quality is not (>= 1 and <= 5)) return Error(400, "Chấm chất lượng từ 1 đến 5 sao.");
            t.Quality = b.Quality;
            var ql = QualityName(b.Quality.Value, KpiSettings.Load(Db).ResultMode);
            AddLog(t, "nghiem-thu", ql + (string.IsNullOrWhiteSpace(b.Note) ? "" : ": " + b.Note.Trim()));
            line = $"Nghiệm thu: {ql} ({VnTime.Now:dd/MM/yyyy}){(string.IsNullOrEmpty(line) ? "" : ": " + line)}";
        }
        t.Note = string.Join("\n", new[] { t.Note, line }.Where(x => !string.IsNullOrEmpty(x)));
        Touch(t);
        if (b.Reopen) await RollUp(t.ParentId);
        Uc.Log(b.Reopen ? "Mở lại công việc" : "Nghiệm thu công việc", "Công việc", t.Name, "tasks", t.Id);
        await Db.SaveChangesAsync();
        await DongViec.Handover(Db, "viec:" + t.Id, Uc.User!.Id);
        return Ok(new { ok = true });
    }

    public record ConfirmBody(bool Accept, string? Note);

    [HttpPost("{id}/xac-nhan")]
    public async Task<IActionResult> Confirm(string id, [FromBody] ConfirmBody b)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        var parent = t!.ParentId is null ? null : await Db.Tasks.AsNoTracking().FirstOrDefaultAsync(x => x.Id == t.ParentId);
        if (!CanConfirm(t, parent)) return Denied("Người giao nhiệm vụ, trưởng phòng hoặc người quản lý xác nhận việc phát sinh (không tự xác nhận).");
        AddLog(t, b.Accept ? "xac-nhan" : "huy", b.Accept ? "Xác nhận việc, tính KPI" : "Không xác nhận" + (string.IsNullOrWhiteSpace(b.Note) ? "" : ": " + b.Note.Trim()));
        if (b.Accept) { t.ArisingConfirmedAt = DateTime.UtcNow; }
        else { t.Status = Cancelled; t.Note = string.Join("\n", new[] { t.Note, $"Không xác nhận việc phát sinh ({VnTime.Now:dd/MM/yyyy}){(string.IsNullOrWhiteSpace(b.Note) ? "" : ": " + b.Note.Trim())}" }.Where(x => !string.IsNullOrEmpty(x))); }
        Touch(t);
        Uc.Log(b.Accept ? "Xác nhận việc phát sinh" : "Không xác nhận việc phát sinh", "Công việc", t.Name, "tasks", t.Id);
        await Db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    private TaskLog AddLog(ProjectTask t, string kind, string? content, int? progress = null, DateOnly? newDue = null, string? state = null)
    {
        var l = new TaskLog { Id = "tl-" + Guid.NewGuid().ToString("N")[..20], TaskId = t.Id, Kind = kind, Content = content, Progress = progress, NewDue = newDue, State = state,
            ByUserId = Uc.User!.Id, ByName = Uc.User.Name, At = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, UpdatedBy = Uc.User.Username };
        Db.TaskLogs.Add(l); return l;
    }

    /// <summary>Chi tiết một việc: thông tin, nhật ký (giao, cập nhật tiến độ, gia hạn, báo xong, nghiệm thu, mở lại) và tệp đính kèm.</summary>
    [HttpGet("{id}")]
    public async Task<IActionResult> Detail(string id)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        var all = await Db.Tasks.AsNoTracking().Where(x => x.Id == t!.Id || x.Id == t.ParentId || x.ParentId == t.Id).ToListAsync();
        var byId = all.ToDictionary(x => x.Id); var parents = all.Where(x => x.ParentId == t!.Id).Any() ? new HashSet<string> { t!.Id } : new HashSet<string>();
        var projects = await Db.Projects.AsNoTracking().Where(p => p.Id == t!.ProjectId).ToDictionaryAsync(p => p.Id, p => p.Name);
        var packages = await Db.Packages.AsNoTracking().Where(p => p.Id == t!.PackageId).ToDictionaryAsync(p => p.Id, p => string.IsNullOrWhiteSpace(p.Code) ? p.Name : p.Code + " · " + p.Name);
        var k = KpiSettings.Load(Db); var vs = VpSettings.Load(Db); var today = DateOnly.FromDateTime(VnTime.Now);
        var logs = await Db.TaskLogs.AsNoTracking().Where(l => l.TaskId == t!.Id).OrderBy(l => l.At).ToListAsync();
        var files = await Db.Attachments.AsNoTracking().Where(a => a.Collection == "tasks" && a.RecordId == t!.Id && a.DeletedAt == null).OrderBy(a => a.UploadedAt)
            .Select(a => new { a.Id, a.FileId, a.FileName, a.Size, a.Kind, a.Ref, a.UploadedBy, a.UploadedAt }).ToListAsync();
        var ot = await Db.Requests.AsNoTracking().Where(r => r.TaskId == t!.Id && r.Type == "Tăng ca").OrderBy(r => r.FromAt).ToListAsync();
        var empName = await Db.Employees.AsNoTracking().Where(e => ot.Select(r => r.EmployeeId).Contains(e.Id)).ToDictionaryAsync(e => e.Id, e => e.Name);
        var children = all.Where(x => x.ParentId == t!.Id).OrderBy(x => x.Due).Select(x => new { x.Id, x.Name, x.Status, x.Due, assignee = NameOf(x.AssigneeUserId) is { Length: > 0 } n ? n : x.Assignee }).ToList();
        return Ok(new
        {
            row = Row(t!, projects, packages, byId, parents, today, k.RemindDays, vs), children,
            logs = logs.Select(l => new { l.Id, l.Kind, l.Content, l.Progress, l.NewDue, l.State, l.ByName, l.At, decidedBy = NameOf(l.DecidedByUserId), l.DecidedAt,
                canDecide = l.Kind == "xin-gia-han" && l.State == "Chờ duyệt" && CanManage(t!) }),
            overtime = ot.Select(r => new { r.Id, r.Code, name = empName.GetValueOrDefault(r.EmployeeId), r.FromAt, r.Hours, r.Status, r.Reason }),
            files, canAttach = Mine(t!) || CanManage(t!) || t!.AssignedByUserId == Me, resultMode = k.ResultMode, trackProgress = !k.ResultMode || k.TrackProgress
        });
    }

    public record ProgressBody(string? Content, int? Progress);

    /// <summary>Cập nhật tiến độ (như e-work TaskCapNhats): nội dung đã làm, % hoàn thành; người làm chính, phối hợp hoặc người quản lý.</summary>
    [HttpPost("{id}/cap-nhat")]
    public async Task<IActionResult> Update2(string id, [FromBody] ProgressBody b)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        if (!Mine(t!)) return Denied("Người làm chính hoặc người phối hợp cập nhật tiến độ.");
        if (!Open.Contains(t!.Status ?? "Chưa bắt đầu")) return Error(409, "Việc không còn đang làm.");
        var c = (b.Content ?? "").Trim(); if (c.Length == 0) return Error(400, "Ghi nội dung đã làm.");
        if (b.Progress is { } pg && (pg < 0 || pg > 99)) return Error(400, "Tiến độ từ 0 đến 99% (xong hẳn thì bấm Báo xong).");
        if (b.Progress is { } p2 && t.AssigneeUserId == Me) t.Progress = p2;
        if ((t.Status ?? "Chưa bắt đầu") == "Chưa bắt đầu" && t.AssigneeUserId == Me) t.Status = "Đang thực hiện";
        if (t.AssigneeUserId != Me)
        {
            // người phối hợp: tiến độ phần việc của riêng mình
            var cs = CollabStates(t); var x = cs.TryGetValue(Me, out var o) ? o : new CollabSt();
            x.S = "Đang thực hiện"; x.D = null; if (b.Progress is { } p3) x.P = p3; cs[Me] = x; SaveCollab(t, cs);
        }
        var l = AddLog(t, "cap-nhat", c.Length > 4000 ? c[..4000] : c, b.Progress);
        Touch(t); Uc.Log("Cập nhật tiến độ công việc", "Công việc", t.Name, "tasks", t.Id);
        await Db.SaveChangesAsync();
        return Ok(new { ok = true, logId = l.Id });
    }

    public record CollabDoneBody(string? Result);

    /// <summary>Bản 1.10.17 (như e-work TaskAssignments): người phối hợp báo xong phần việc của mình; người làm chính thấy ai đã xong, ai chưa.</summary>
    [HttpPost("{id}/phoi-hop-xong")]
    public async Task<IActionResult> CollabDone(string id, [FromBody] CollabDoneBody b)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        if (!KpiController.CollabIds(t!).Contains(Me)) return Denied("Chỉ người phối hợp báo xong phần việc phối hợp.");
        if (!Open.Contains(t!.Status ?? "Chưa bắt đầu")) return Error(409, "Việc không còn đang làm.");
        var r = (b.Result ?? "").Trim();
        var cs = CollabStates(t); cs[Me] = new CollabSt { S = Done, P = 100, D = DateOnly.FromDateTime(VnTime.Now), R = r.Length == 0 ? null : r.Length > 1000 ? r[..1000] : r }; SaveCollab(t, cs);
        var l = AddLog(t, "phoi-hop-xong", r.Length == 0 ? "Xong phần việc phối hợp" : r.Length > 4000 ? r[..4000] : r, 100);
        Touch(t); Uc.Log("Xong phần phối hợp", "Công việc", t.Name, "tasks", t.Id);
        await Db.SaveChangesAsync();
        return Ok(new { ok = true, logId = l.Id });
    }

    /// <summary>Bản 1.10.17: việc để chọn khi lập phiếu tăng ca: việc tôi làm chính hoặc phối hợp, đang mở hoặc xong trong 30 ngày qua.</summary>
    [HttpGet("chon")]
    public async Task<IActionResult> Pick()
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var from = DateOnly.FromDateTime(VnTime.Now).AddDays(-30);
        var list = (await Db.Tasks.AsNoTracking().Where(t => t.Status != Cancelled && (t.Status != Done || t.DoneDate >= from)).ToListAsync())
            .Where(Mine).OrderBy(t => t.Status == Done ? 1 : 0).ThenBy(t => t.Due).Take(300).ToList();
        var projects = await Db.Projects.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.Name);
        return Ok(list.Select(t => new { t.Id, t.Name, projectName = t.ProjectId is null ? null : projects.GetValueOrDefault(t.ProjectId), status = t.Status ?? "Chưa bắt đầu" }));
    }

    public record ExtendBody(DateOnly? NewDue, string? Reason);

    /// <summary>Người làm xin gia hạn (như e-work TaskGiaHans): hạn mới và lý do; người giao, trưởng phòng hoặc Ban giám đốc duyệt.</summary>
    [HttpPost("{id}/xin-gia-han")]
    public async Task<IActionResult> AskExtend(string id, [FromBody] ExtendBody b)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        if (t!.AssigneeUserId != Me) return Denied("Người làm chính xin gia hạn.");
        if (!Open.Contains(t.Status ?? "Chưa bắt đầu")) return Error(409, "Việc không còn đang làm.");
        if (b.NewDue is not { } nd || t.Due is not { } od || nd <= od) return Error(400, "Hạn mới phải sau hạn hiện tại.");
        if (string.IsNullOrWhiteSpace(b.Reason)) return Error(400, "Ghi lý do xin gia hạn.");
        if (await Db.TaskLogs.AnyAsync(l => l.TaskId == t.Id && l.Kind == "xin-gia-han" && l.State == "Chờ duyệt")) return Error(409, "Đang có đề nghị gia hạn chờ duyệt.");
        if (SelfMade(t)) { t.OriginalDue ??= od; t.Due = nd; t.ExtendCount++; LateExtend(t, od, Today); AddLog(t, "gia-han", b.Reason.Trim(), newDue: nd); }
        else AddLog(t, "xin-gia-han", b.Reason.Trim(), newDue: nd, state: "Chờ duyệt");
        Touch(t); Uc.Log("Xin gia hạn công việc", "Công việc", $"{t.Name} → {nd:dd/MM/yyyy}", "tasks", t.Id);
        await Db.SaveChangesAsync();
        await DongViec.Handover(Db, "viec:" + t.Id, Uc.User!.Id);
        return Ok(new { ok = true });
    }

    /// <summary>Bản 1.10.18: gia hạn xin khi đã quá hạn thì KPI vẫn tính trễ theo hạn cũ (giữ hạn sớm nhất bị quá).</summary>
    private static void LateExtend(ProjectTask t, DateOnly oldDue, DateOnly askedOn) { if (askedOn > oldDue && (t.KpiDue is null || oldDue < t.KpiDue)) t.KpiDue = oldDue; }
    private static DateOnly Today => DateOnly.FromDateTime(VnTime.Now);

    /// <summary>Bản 1.10.18: theo kết quả, nghiệm thu Đạt tốt (5) hoặc Đạt (3); việc cũ chấm sao giữ cách ghi sao.</summary>
    public static string QualityName(int q, bool result) => result && q == 5 ? "Đạt tốt" : result && q == 3 ? "Đạt" : $"{q} sao";

    public record DecideBody(string LogId, bool Accept, string? Note);

    [HttpPost("{id}/duyet-gia-han")]
    public async Task<IActionResult> DecideExtend(string id, [FromBody] DecideBody b)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        if (!CanManage(t!)) return Denied("Người giao việc, trưởng phòng hoặc Ban giám đốc duyệt gia hạn.");
        var l = await Db.TaskLogs.FirstOrDefaultAsync(x => x.Id == b.LogId && x.TaskId == t!.Id && x.Kind == "xin-gia-han" && x.State == "Chờ duyệt");
        if (l is null) return Error(404, "Không còn đề nghị gia hạn chờ duyệt.");
        l.State = b.Accept ? "Đã duyệt" : "Từ chối"; l.DecidedByUserId = Me; l.DecidedAt = DateTime.UtcNow;
        if (b.Accept && l.NewDue is { } nd) { if (t!.Due is { } od && nd > od) { t.OriginalDue ??= od; t.ExtendCount++; LateExtend(t, od, DateOnly.FromDateTime(l.At.AddHours(7))); } t!.Due = nd; }
        if (!string.IsNullOrWhiteSpace(b.Note)) l.Content = (l.Content + "\nÝ kiến: " + b.Note.Trim()).Trim();
        Touch(t!); Uc.Log(b.Accept ? "Duyệt gia hạn công việc" : "Từ chối gia hạn công việc", "Công việc", t!.Name, "tasks", t.Id);
        await Db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    /// <summary>Tệp đính kèm của việc (văn bản giao việc, sản phẩm, kết quả): người làm, phối hợp, người giao, người quản lý.</summary>
    [HttpPost("{id}/tep"), RequestSizeLimit(FileStore.MaxBytes + 1024 * 1024), RequestFormLimits(MultipartBodyLengthLimit = FileStore.MaxBytes + 1024 * 1024)]
    public async Task<IActionResult> AddFile(string id, [FromForm] IFormFile file, [FromForm] string? kind, [FromForm(Name = "ref")] string? reference)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        if (!Mine(t!) && !CanManage(t!) && t!.AssignedByUserId != Me) return Denied();
        if (FileStore.Check(file) is { } ferr) return Error(ferr.Contains("500 MB") ? 413 : 400, ferr);
        var sf = await _store.SaveAsync(file, Uc.User!.Username); Db.Files.Add(sf);
        var a = new Attachment { Id = "att-" + Guid.NewGuid().ToString("N")[..20], Collection = "tasks", RecordId = t!.Id, ProjectId = t.ProjectId,
            Kind = kind is { Length: > 0 } ? (kind.Length > 200 ? kind[..200] : kind) : null, Ref = reference is { Length: > 0 and <= 100 } ? reference : null,
            FileId = sf.Id, FileName = sf.FileName, ContentType = sf.ContentType, Size = sf.Size, UploadedBy = Uc.User.Name, UploadedAt = DateTime.UtcNow };
        Db.Attachments.Add(a); Uc.Log("Đính kèm tệp công việc", "Công việc", $"{t.Name}: {sf.FileName}", "tasks", t.Id);
        await Db.SaveChangesAsync();
        return Ok(new { a.Id, a.FileId, a.FileName });
    }

    [HttpDelete("{id}/tep/{attId}")]
    public async Task<IActionResult> DelFile(string id, string attId)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        var a = await Db.Attachments.FirstOrDefaultAsync(x => x.Id == attId && x.Collection == "tasks" && x.RecordId == t!.Id && x.DeletedAt == null);
        if (a is null) return NotFound();
        if (a.UploadedBy != Uc.User!.Name && !CanManage(t!)) return Denied("Người tải tệp hoặc người giao việc gỡ tệp.");
        a.DeletedAt = DateTime.UtcNow; a.DeletedBy = Uc.User.Name; await Db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        var (t, err) = await Load(id); if (err is not null) return err;
        var ownDraft = t!.AssigneeUserId == Me && t.Arising && t.ArisingConfirmedAt is null;
        if (!CanManage(t) && !ownDraft) return Denied();
        if (await Db.Tasks.AnyAsync(x => x.ParentId == t.Id)) return Error(409, "Còn việc con: xóa hoặc chuyển việc con trước.");
        Db.Tasks.Remove(t);
        Uc.Log("Xóa công việc", "Công việc", t.Name, "tasks", t.Id);
        await Db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    /// <summary>Nhắc việc trên trang Điểm danh và Công việc: việc của tôi sắp đến hạn, quá hạn, KPI tạm tính tháng này so với ngưỡng xếp loại tối thiểu;
    /// người quản lý: việc quá hạn của phòng, việc phát sinh chờ xác nhận, việc chờ nghiệm thu, người KPI tạm tính dưới ngưỡng.</summary>
    [HttpGet("nhac")]
    public async Task<IActionResult> Remind()
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        await Prepare();
        var k = KpiSettings.Load(Db); var today = DateOnly.FromDateTime(VnTime.Now);
        var open = await Db.Tasks.AsNoTracking().Where(t => t.Status == null || Open.Contains(t.Status) || t.Status == Done && t.Quality == null || t.Arising && t.ArisingConfirmedAt == null && t.Status != Cancelled).ToListAsync();
        var parentIds = open.Where(t => t.ParentId != null).Select(t => t.ParentId!).Distinct().ToList();
        var parents = (await Db.Tasks.AsNoTracking().Where(t => parentIds.Contains(t.Id)).ToListAsync()).ToDictionary(t => t.Id);
        var hasKids = await KpiController.Containers(Db);
        bool IsOpen(ProjectTask t) => Open.Contains(t.Status ?? "Chưa bắt đầu");
        var mine = open.Where(t => IsOpen(t) && t.AssigneeUserId == Me && !hasKids.Contains(t.Id) && t.Due != null).OrderBy(t => t.Due).ToList();
        object Brief(ProjectTask t) => new { t.Id, t.Name, t.Due, assignee = NameOf(t.AssigneeUserId) is { Length: > 0 } n ? n : t.Assignee, late = t.Due < today ? Lateness(t.Due!.Value, today) : 0 };
        var vs = VpSettings.Load(Db);
        int Lateness(DateOnly due, DateOnly to) { var n = 0; for (var d = due.AddDays(1); d <= to; d = d.AddDays(1)) if (VnTime.WorkValue(d, vs) > 0) n++; return n; }
        var overdue = mine.Where(t => t.Due < today).ToList();
        var soon = mine.Where(t => t.Due >= today && t.Due <= today.AddDays(k.RemindDays)).ToList();
        var myPending = open.Count(t => t.AssigneeUserId == Me && t.Arising && t.ArisingConfirmedAt == null && t.Status != Cancelled);

        // KPI tạm tính tháng này (dùng chung cách tính của trang KPI)
        object? kpi = null; var low = new List<object>();
        var month = today.ToString("yyyy-MM");
        if (await new KpiController(Db, Uc).Get(month) is OkObjectResult { Value: not null } res)
        {
            var minName = k.RankMinGrade is { Length: > 0 } rg ? rg : "B";
            var min = k.Grades.FirstOrDefault(g => g.Name == minName)?.Min ?? 0;
            foreach (dynamic r in (System.Collections.IEnumerable)((dynamic)res.Value).rows)
            {
                if ((bool)r.self) kpi = new { total = (decimal)r.total, grade = (string)r.grade, estimate = (bool)r.estimate, target = minName, targetMin = min, work = (decimal?)r.work, missing = r.missing };
                else if ((decimal)r.total < min && !(bool)r.locked && !(bool)r.estimate && (string)r.grade != "Chưa đủ dữ liệu") low.Add(new { name = (string)r.Name, total = (decimal)r.total, grade = (string)r.grade });
            }
        }
        object? team = null;
        if (Boss || _managed.Count > 0)
        {
            bool Mine2(ProjectTask t) => t.AssigneeUserId != Me && (ManagerOf(t.AssigneeUserId) || (Boss && t.AssigneeUserId != null) || t.AssignedByUserId == Me);
            var tOver = open.Where(t => IsOpen(t) && t.Due < today && !hasKids.Contains(t.Id) && Mine2(t)).OrderBy(t => t.Due).ToList();
            var tConfirm = open.Where(t => CanConfirm(t, t.ParentId is null ? null : parents.GetValueOrDefault(t.ParentId))).ToList();
            var tReview = open.Where(t => PendingReview(t, today, vs, hasKids) && CanManage(t)).ToList();
            team = new
            {
                overdue = tOver.Count, overdueList = tOver.Take(8).Select(Brief), byPerson = tOver.GroupBy(t => NameOf(t.AssigneeUserId) is { Length: > 0 } n ? n : t.Assignee ?? "").Select(g => new { name = g.Key, n = g.Count() }).OrderByDescending(x => x.n).Take(10),
                confirm = tConfirm.Count, confirmList = tConfirm.Take(8).Select(Brief), review = tReview.Count, lowKpi = low.Take(10)
            };
        }
        return Ok(new { remindDays = k.RemindDays, overdue = overdue.Select(Brief), soon = soon.Select(Brief), openCount = mine.Count, myPending, kpi, team });
    }
    /// <summary>Bản 1.10.43 (anh Trí 19/12/2026: "đơn điệu, chưa hữu dụng, chưa tạo động lực; bớt chữ, thay bằng hình ảnh trực quan và tương tác"):
    /// số liệu cho trang Hôm nay dạng bảng điều khiển: việc của tôi theo 7 ngày tới, lịch nhận nhiệm vụ tháng, chuỗi ngày đúng giờ,
    /// sản phẩm tháng, KPI so với các mức xếp loại, bảng vinh danh, tin nghiệm thu gần đây; người quản lý thêm từng người trong phòng và tiến độ sản phẩm từng dự án.</summary>
    [HttpGet("bang-dieu-khien")]
    public async Task<IActionResult> Dashboard()
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        await Prepare();
        var k = KpiSettings.Load(Db); var vs = VpSettings.Load(Db);
        var today = DateOnly.FromDateTime(VnTime.Now); var mFrom = new DateOnly(today.Year, today.Month, 1); var mTo = mFrom.AddMonths(1);
        var all = await Db.Tasks.AsNoTracking().Where(t => t.Status != Cancelled).ToListAsync();
        var parents = all.Where(t => t.ParentId != null).Select(t => t.ParentId!).ToHashSet();
        var projects = await Db.Projects.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.Name);
        bool IsOpen(ProjectTask t) => Open.Contains(t.Status ?? "Chưa bắt đầu");
        object Brief(ProjectTask t) => new
        {
            t.Id, t.Name, t.Due, t.Deliverable, status = t.Status ?? "Chưa bắt đầu", projectName = t.ProjectId is not null ? projects.GetValueOrDefault(t.ProjectId) : null,
            overdue = IsOpen(t) && t.Due < today, canWork = IsOpen(t) && t.AssigneeUserId == Me && !parents.Contains(t.Id),
            canAskExtend = IsOpen(t) && t.AssigneeUserId == Me && !_pendingExt.Contains(t.Id) && t.Due != null, extendPending = _pendingExt.Contains(t.Id),
            pendingReview = PendingReview(t, today, vs, parents)
        };

        // Việc của tôi (làm chính, không tính việc đã chia sản phẩm thành phần): đang mở, chờ nghiệm thu; sản phẩm của tháng
        var mine = all.Where(t => t.AssigneeUserId == Me && !parents.Contains(t.Id)).ToList();
        var myOpen = mine.Where(IsOpen).OrderBy(t => t.Due ?? DateOnly.MaxValue).ToList();
        var myMonth = mine.Where(t => (t.Due >= mFrom && t.Due < mTo) || (t.DoneDate >= mFrom && t.DoneDate < mTo)).ToList();
        var doneMonth = myMonth.Where(t => t.Status == Done).ToList();
        var me = new
        {
            open = myOpen.Take(30).Select(Brief), overdue = myOpen.Count(t => t.Due < today), dueToday = myOpen.Count(t => t.Due == today),
            waiting = mine.Count(t => PendingReview(t, today, vs, parents)),
            month = new { total = myMonth.Count, done = doneMonth.Count, good = doneMonth.Count(t => t.Quality == 5), onTime = doneMonth.Count(t => t.Due is null || t.DoneDate is null || t.DoneDate <= t.Due) }
        };

        // Lịch nhận nhiệm vụ tháng này và chuỗi ngày đúng giờ (ngày làm việc liên tiếp gần nhất có nhận nhiệm vụ, không muộn)
        var emp = _empByUser.GetValueOrDefault(Me);
        var cal = new List<object>(); var streak = 0;
        if (emp is not null && emp.Attendance)
        {
            var from2 = today.AddDays(-62);
            var atts = (await Db.Attendances.AsNoTracking().Where(a => a.EmployeeId == emp.Id && a.Date >= from2 && a.Date <= mTo && a.InAt != null).ToListAsync()).GroupBy(a => a.Date).ToDictionary(g => g.Key, g => g.First());
            var reqs = await Db.Requests.AsNoTracking().Where(r => r.EmployeeId == emp.Id && r.Status == "Đã duyệt" && r.FromAt != null && (r.ToAt ?? r.FromAt) >= from2.ToDateTime(TimeOnly.MinValue).AddHours(-7)).ToListAsync();
            // Cùng quy tắc với bảng công (VpCalc.Month): chỉ phiếu nghỉ, công tác, làm việc online mới che ngày; "Làm việc", gia hạn, xăng xe... không phải nghỉ
            string? ReqOn(DateOnly d) => reqs.Where(r => (VpCalc.LeaveTypes.Contains(r.Type) || r.Type is "Công tác" or "Làm việc online") && (VnTime.Covers(r, d, true, vs) || VnTime.Covers(r, d, false, vs)))
                .OrderBy(r => VpCalc.LeaveTypes.Contains(r.Type) ? 0 : 1).FirstOrDefault()?.Type;
            string St(DateOnly d)
            {
                if (atts.TryGetValue(d, out var a)) return a.LateMinutes > 0 ? "late" : "ok";
                if (VnTime.WorkValue(d, vs) <= 0) return "off";
                if (emp.StartDate is { } sd && d < sd) return "off";
                if (ReqOn(d) is { } rt) return VpCalc.LeaveTypes.Contains(rt) ? "leave" : d > today ? "future" : "ok";
                return d > today ? "future" : d == today ? "today" : "miss";
            }
            for (var d = mFrom; d < mTo; d = d.AddDays(1)) cal.Add(new { d, s = St(d) });
            for (var d = today; d >= from2; d = d.AddDays(-1))
            {
                var s = St(d); if (s is "off" or "leave" || (s == "today")) continue;
                if (s == "ok") streak++; else break;
            }
        }

        // KPI tạm tính: của tôi, các mức xếp loại, 3 người dẫn đầu (khi KPI công khai hoặc người xem được cả công ty)
        object? kpi = null; var top = new List<object>();
        if (await new KpiController(Db, Uc).Get(today.ToString("yyyy-MM")) is OkObjectResult { Value: not null } res)
        {
            var rows = new List<(string name, decimal total, string grade, bool self, decimal? work, decimal? att, decimal? inter)>();
            foreach (dynamic r in (System.Collections.IEnumerable)((dynamic)res.Value).rows)
                rows.Add(((string)r.Name, (decimal)r.total, (string)r.grade, (bool)r.self, (decimal?)r.work, (decimal?)r.attendance, (decimal?)r.interact));
            var mineK = rows.FirstOrDefault(r => r.self);
            if (mineK.name is not null) kpi = new { mineK.total, mineK.grade, mineK.work, mineK.att, mineK.inter, rank = rows.Count(r => r.total > mineK.total) + 1, of = rows.Count };
            top = rows.Where(r => r.total > 0 && r.grade != "Chưa đủ dữ liệu").OrderByDescending(r => r.total).Take(3).Select(r => (object)new { r.name, r.total, r.grade, r.self }).ToList();
        }

        // Tin nghiệm thu gần đây (toàn công ty, 14 ngày): ghi nhận người làm tốt
        var since = DateTime.UtcNow.AddDays(-14);
        var logs = await Db.TaskLogs.AsNoTracking().Where(l => l.Kind == "nghiem-thu" && l.At >= since).OrderByDescending(l => l.At).Take(40).ToListAsync();
        var byId = all.ToDictionary(t => t.Id);
        var feed = logs.Where(l => byId.ContainsKey(l.TaskId) && byId[l.TaskId].AssigneeUserId is not null).Select(l =>
        {
            var t = byId[l.TaskId];
            return new { at = l.At, who = NameOf(t.AssigneeUserId) is { Length: > 0 } n ? n : t.Assignee, task = t.Name, good = t.Quality == 5, by = l.ByName, mine = t.AssigneeUserId == Me };
        }).Where(x => !string.IsNullOrEmpty(x.who)).Take(6).ToList();

        // Người quản lý: từng người trong phạm vi (Ban giám đốc: cả công ty; trưởng phòng: phòng mình) và tiến độ sản phẩm từng dự án
        object? team = null;
        if (Boss || _managed.Count > 0)
        {
            // Người không chấm công hoặc không tính KPI (cố vấn, hành chính - kế toán) chỉ hiện khi có việc
            var kx = KpiSettings.Load(Db).Exclude;
            var _quiet = _empByUser.Values.Where(e => !e.Attendance || kx.Contains(e.Id)).Select(e => e.UserId!).ToHashSet();
            var people = _empByUser.Values.Where(e => !_off.Contains(e.UserId!) && e.UserId != Me && (Boss || (e.DepartmentId != null && _managed.Contains(e.DepartmentId))))
                .OrderBy(e => e.Name).Select(e =>
                {
                    var ts = all.Where(t => t.AssigneeUserId == e.UserId && !parents.Contains(t.Id)).ToList();
                    var op = ts.Where(IsOpen).ToList();
                    return new
                    {
                        userId = e.UserId, name = e.Name, open = op.Count, overdue = op.Count(t => t.Due < today), review = ts.Count(t => PendingReview(t, today, vs, parents)),
                        done = ts.Count(t => t.Status == Done && t.DoneDate >= mFrom && t.DoneDate < mTo)
                    };
                }).Where(p => p.open + p.review + p.done > 0 || (Boss && !_quiet.Contains(p.userId!))).ToList();
            var reviewMe = all.Where(t => PendingReview(t, today, vs, parents) && CanManage(t)).OrderBy(t => t.ReportedAt).Take(10)
                .Select(t => new { t.Id, t.Name, assignee = NameOf(t.AssigneeUserId), t.Due, t.DoneDate, projectName = t.ProjectId is not null ? projects.GetValueOrDefault(t.ProjectId) : null }).ToList();
            var proj = all.Where(t => t.ProjectId != null && !parents.Contains(t.Id) && Uc.InScope(t.ProjectId)).GroupBy(t => t.ProjectId!).Select(g =>
            {
                var l = g.ToList(); var done = l.Count(t => t.Status == Done); var rv = l.Count(t => PendingReview(t, today, vs, parents));
                return new { id = g.Key, name = projects.GetValueOrDefault(g.Key) ?? "", total = l.Count, accepted = done - rv, review = rv, overdue = l.Count(t => IsOpen(t) && t.Due < today), open = l.Count(IsOpen) };
            }).Where(p => p.open + p.review > 0).OrderByDescending(p => p.overdue).ThenBy(p => p.name).Take(8).ToList();
            team = new { people, reviewMe, projects = proj };
        }
        return Ok(new { today, me, cal, streak, kpi, grades = k.Grades.OrderBy(g => g.Min).Select(g => new { g.Name, g.Min }), top, feed, team, kpiPublic = k.Public });
    }
}

