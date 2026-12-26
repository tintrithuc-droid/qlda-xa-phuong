using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Data;
using QldaTtts.Web.Services;

namespace QldaTtts.Web.Controllers;

/// <summary>
/// Bản 1.10.44 (anh Trí 24/12/2026): sổ quỹ của phòng và của công ty. Nhập quỹ trước rồi mới chi.
/// Đề xuất có tiền (tạm ứng, ứng lương, thanh toán) đã duyệt thì người giữ quỹ bấm Chi; ứng lương, tạm ứng là xuất quỹ,
/// lương vẫn nhận đủ, người ứng tự trả lại quỹ (dòng thu "hoàn ứng" cùng mã đề xuất). Sổ quỹ hiện ai còn nợ quỹ bao nhiêu.
/// Quyền: Quản trị, người quản lý lương (kế toán), người duyệt mọi đề xuất (Giám đốc) quản lý mọi quỹ;
/// người giữ quỹ, trưởng phòng / người cùng phụ trách nhập, chi quỹ của phòng mình; người trong phòng xem quỹ phòng.
/// </summary>
[Authorize, Route("api/vp/quy")]
public class QuyController : ApiControllerBase
{
    public QuyController(AppDbContext db, UserContext uc) : base(db, uc) { }

    private static string M(decimal? v) => (v ?? 0).ToString("#,0", System.Globalization.CultureInfo.GetCultureInfo("vi-VN"));
    public static readonly string[] MoneyTypes = { "Tạm ứng", "Ứng lương", "Thanh toán", "Xăng xe" };
    /// <summary>Bản 1.10.46: khoản trả qua phiếu lương (xăng xe, tạm ứng chọn "Đưa vào lương") không chi từ quỹ; phiếu lương chốt thì tự ghi "Đã trả qua lương".</summary>
    public static bool ViaPayroll(Request r, PaySettings ps) => r.Type switch { "Xăng xe" => r.Payroll ?? ps.FuelToPayroll, "Tạm ứng" => r.Payroll ?? ps.AdvanceToPayroll, _ => false };

    /// <summary>Bản 1.10.46: đề xuất đã nằm trong phiếu lương đã chốt (đưa vào lương) -> ghi đã trả qua lương tháng đó. Trả về số đề xuất vừa ghi.</summary>
    public static async Task<int> MarkPaidByPayroll(AppDbContext db, string? month = null)
    {
        var slips = await db.Payslips.AsNoTracking().Where(x => x.LockedAt != null && x.Data != null && (month == null || x.Month == month)).Select(x => new { x.Month, x.LockedAt, x.Data }).ToListAsync();
        var map = new Dictionary<string, (string month, DateTime at)>();
        foreach (var sl in slips)
        {
            try
            {
                if (System.Text.Json.Nodes.JsonNode.Parse(sl.Data!)?["items"] is System.Text.Json.Nodes.JsonArray items)
                    foreach (var it in items)
                        if (it?["included"]?.GetValue<bool>() == true && it["id"]?.GetValue<string>() is { Length: > 0 } rid) map[rid] = (sl.Month, sl.LockedAt!.Value);
            }
            catch (System.Text.Json.JsonException) { }
        }
        if (map.Count == 0) return 0;
        var ids = map.Keys.ToList();
        var reqs = await db.Requests.Where(r => ids.Contains(r.Id) && r.PaidAt == null).ToListAsync();
        foreach (var r in reqs) { var (mo, at) = map[r.Id]; r.PaidAt = at; r.PaidByName = $"Trả qua lương T{mo[5..]}/{mo[..4]}"; r.UpdatedAt = DateTime.UtcNow; r.UpdatedBy = "he-thong"; }
        if (reqs.Count > 0) await db.SaveChangesAsync();
        return reqs.Count;
    }
    public static bool IsAdvance(string type) => type is "Tạm ứng" or "Ứng lương";

    /// <summary>Bản 1.10.49 (anh Trí 26/12/2026): "trước khi đề xuất kiểm tra quỹ có đủ để chi không; không đủ thì đề xuất nhập quỹ trước".
    /// Khoản chi từ quỹ (thanh toán, tạm ứng, ứng lương; không tính khoản trả qua lương).</summary>
    public static bool NeedsFund(Request r, PaySettings ps) => MoneyTypes.Contains(r.Type) && !ViaPayroll(r, ps);
    public record Room(bool Applies, string? FundId, string FundName, decimal Balance, decimal Committed, decimal Available);
    /// <summary>Quỹ chi cho người này: phòng có quỹ riêng thì quỹ phòng, không thì quỹ công ty. Còn dùng được = số tồn − đề xuất đã duyệt chưa chi của cùng quỹ.</summary>
    public static async Task<Room> RoomFor(AppDbContext db, string employeeId, string? excludeId = null)
    {
        var none = new Room(false, null, "", 0, 0, 0);
        var ps = PaySettings.Load(db); if (!ps.FundCheck) return none;
        var funds = await db.Funds.AsNoTracking().Where(f => !f.Closed).OrderBy(f => f.CreatedAt).ToListAsync(); if (funds.Count == 0) return none;
        var emps = await db.Employees.AsNoTracking().ToDictionaryAsync(e => e.Id, e => e.DepartmentId);
        var dept = emps.GetValueOrDefault(employeeId);
        var own = funds.Where(f => f.DepartmentId != null).Select(f => f.DepartmentId!).ToHashSet();
        var mine = dept is not null && own.Contains(dept);
        var pool = funds.Where(f => mine ? f.DepartmentId == dept : f.DepartmentId == null).ToList(); if (pool.Count == 0) return none;
        bool InPool(string? d) => mine ? d == dept : d is null || !own.Contains(d);
        var ids = pool.Select(f => f.Id).ToList();
        var bal = await db.FundEntries.AsNoTracking().Where(x => ids.Contains(x.FundId)).SumAsync(x => x.Kind == "thu" ? x.Amount : -x.Amount);
        var open = await db.Requests.AsNoTracking().Where(r => r.Status == "Đã duyệt" && r.PaidAt == null && MoneyTypes.Contains(r.Type) && r.Id != excludeId).ToListAsync();
        var committed = open.Where(r => !ViaPayroll(r, ps) && InPool(emps.GetValueOrDefault(r.EmployeeId))).Sum(r => r.Amount ?? 0);
        return new Room(true, pool[0].Id, string.Join(", ", pool.Select(f => f.Name)), bal, committed, bal - committed);
    }
    public static string ShortMsg(Room q, decimal amount, bool approving) =>
        $"{q.FundName} còn dùng được {M(Math.Max(0, q.Available))} đ (tồn {M(q.Balance)} đ, đã duyệt chờ chi {M(q.Committed)} đ), không đủ {M(amount)} đ. "
        + (approving ? "Người giữ quỹ cần nhập quỹ trước (đề xuất \"Nhập quỹ\" được duyệt, ghi thu vào sổ) rồi mới duyệt được." : "Cần đề xuất \"Nhập quỹ\" trước, nhập quỹ xong mới gửi được đề xuất này.");

    [HttpGet("con-dung")]
    public async Task<IActionResult> Available()
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var me = await Db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.UserId == Uc.User.Id); if (me is null) return Ok(new { applies = false });
        var q = await RoomFor(Db, me.Id);
        return Ok(new { applies = q.Applies, fundId = q.FundId, fundName = q.FundName, balance = q.Balance, committed = q.Committed, available = q.Available });
    }

    private bool CanAdmin => Uc.IsAdmin || Uc.Can("luong", true) || (Uc.Group?.Perms.TryGetValue("de-xuat:duyet", out var v) == true && v == "1");

    private async Task<(Employee? me, HashSet<string> managed)> Who()
    {
        var me = await Db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.UserId == Uc.User!.Id);
        var managed = (await Db.Departments.AsNoTracking().Where(d => d.ManagerUserId == Uc.User!.Id || d.DeputyUserId == Uc.User!.Id).Select(d => d.Id).ToListAsync()).ToHashSet();
        return (me, managed);
    }

    private bool CanEdit(Fund f, HashSet<string> managed) => !f.Closed && (CanAdmin || f.KeeperUserId == Uc.User!.Id || (f.DepartmentId is { } d && managed.Contains(d)));
    private bool CanView(Fund f, Employee? me, HashSet<string> managed) => CanEdit(f, managed) || CanAdmin || Uc.Can("luong") || (f.DepartmentId is not null && f.DepartmentId == me?.DepartmentId);

    private async Task<Dictionary<string, decimal>> Balances() =>
        (await Db.FundEntries.AsNoTracking().GroupBy(x => x.FundId).Select(g => new { g.Key, B = g.Sum(x => x.Kind == "thu" ? x.Amount : -x.Amount) }).ToListAsync())
        .ToDictionary(x => x.Key, x => x.B);

    /// <summary>Khoản ứng đã chi còn phải trả lại quỹ: đã chi − đã hoàn.</summary>
    public static async Task<List<Debt>> Debts(AppDbContext db, IEnumerable<string>? fundIds = null)
    {
        var q = db.FundEntries.AsNoTracking().Where(x => x.RequestId != null);
        if (fundIds is not null) { var ids = fundIds.ToList(); q = q.Where(x => ids.Contains(x.FundId)); }
        var rows = await q.ToListAsync();
        var reqIds = rows.Select(x => x.RequestId!).Distinct().ToList();
        var reqs = await db.Requests.AsNoTracking().Where(r => reqIds.Contains(r.Id)).ToDictionaryAsync(r => r.Id);
        var names = await db.Employees.AsNoTracking().ToDictionaryAsync(e => e.Id, e => e.Name);
        var res = new List<Debt>();
        foreach (var g in rows.GroupBy(x => x.RequestId!))
        {
            if (!reqs.TryGetValue(g.Key, out var r) || !IsAdvance(r.Type)) continue;
            var paid = g.Where(x => x.Kind == "chi").Sum(x => x.Amount); var back = g.Where(x => x.Kind == "thu").Sum(x => x.Amount);
            if (paid <= 0) continue;
            res.Add(new Debt(r.Id, r.Code, r.Type, r.EmployeeId, names.GetValueOrDefault(r.EmployeeId) ?? "", g.First(x => x.Kind == "chi").FundId, paid, back, paid - back,
                g.Where(x => x.Kind == "chi").Min(x => x.Date)));
        }
        return res.OrderByDescending(d => d.Left).ThenBy(d => d.Name).ToList();
    }
    public record Debt(string RequestId, string Code, string Type, string EmployeeId, string Name, string FundId, decimal Paid, decimal Repaid, decimal Left, DateOnly PaidDate);

    [HttpGet]
    public async Task<IActionResult> Index([FromQuery] string? month)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var (me, managed) = await Who();
        var funds = (await Db.Funds.AsNoTracking().OrderBy(f => f.DepartmentId == null ? 0 : 1).ThenBy(f => f.Name).ToListAsync()).Where(f => CanView(f, me, managed)).ToList();
        var bal = await Balances();
        var m = month is { Length: 7 } && DateOnly.TryParse(month + "-01", out var mf) ? mf : new DateOnly(VnTime.Now.Year, VnTime.Now.Month, 1);
        var ids = funds.Select(f => f.Id).ToList();
        var monthRows = await Db.FundEntries.AsNoTracking().Where(x => ids.Contains(x.FundId) && x.Date >= m && x.Date < m.AddMonths(1)).ToListAsync();
        var depts = await Db.Departments.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.Name);
        var users = await Db.Users.AsNoTracking().ToDictionaryAsync(u => u.Id, u => u.Name);
        var emps = await Db.Employees.AsNoTracking().ToDictionaryAsync(e => e.Id);
        // đề xuất có tiền đã duyệt, chưa chi: hiện cho người được chi quỹ phù hợp (quỹ phòng: người trong phòng; quỹ công ty: mọi người)
        var editable = funds.Where(f => CanEdit(f, managed)).ToList();
        var pending = new List<object>();
        if (editable.Count > 0)
        {
            await MarkPaidByPayroll(Db);
            var ps = PaySettings.Load(Db);
            var reqs = await Db.Requests.AsNoTracking().Where(r => r.Status == "Đã duyệt" && r.PaidAt == null && MoneyTypes.Contains(r.Type)).OrderBy(r => r.DecidedAt).ToListAsync();
            foreach (var r in reqs)
            {
                if (ViaPayroll(r, ps)) continue; // trả qua phiếu lương, không chi từ quỹ
                var dept = emps.TryGetValue(r.EmployeeId, out var e) ? e.DepartmentId : null;
                var can = editable.Where(f => f.DepartmentId == null || f.DepartmentId == dept).Select(f => f.Id).ToList();
                if (can.Count == 0) continue;
                pending.Add(new { r.Id, r.Code, r.Type, r.Title, r.Amount, r.Reason, r.EmployeeId, name = e?.Name, r.ApproverName, r.DecidedAt, date = r.FromAt ?? r.CreatedAt, funds = can });
            }
            // Bản 1.10.49: đề xuất nhập quỹ đã duyệt, chưa ghi thu
            foreach (var r in await Db.Requests.AsNoTracking().Where(r => r.Status == "Đã duyệt" && r.PaidAt == null && r.Type == "Nhập quỹ").OrderBy(r => r.DecidedAt).ToListAsync())
            {
                var e = emps.GetValueOrDefault(r.EmployeeId);
                var can = editable.Where(f => r.FundId is not null ? f.Id == r.FundId : (f.DepartmentId == null || f.DepartmentId == e?.DepartmentId)).Select(f => f.Id).ToList();
                if (can.Count == 0) continue;
                pending.Add(new { r.Id, r.Code, r.Type, r.Title, r.Amount, r.Reason, r.EmployeeId, name = e?.Name, r.ApproverName, r.DecidedAt, date = r.FromAt ?? r.CreatedAt, funds = can });
            }
        }
        var debts = await Debts(Db, ids);
        return Ok(new
        {
            month = m.ToString("yyyy-MM"), canAdmin = CanAdmin,
            funds = funds.Select(f => new
            {
                f.Id, f.Name, f.DepartmentId, departmentName = f.DepartmentId is null ? null : depts.GetValueOrDefault(f.DepartmentId), f.KeeperUserId,
                keeperName = f.KeeperUserId is null ? null : users.GetValueOrDefault(f.KeeperUserId), f.Closed,
                balance = bal.GetValueOrDefault(f.Id), inMonth = monthRows.Where(x => x.FundId == f.Id && x.Kind == "thu").Sum(x => x.Amount),
                outMonth = monthRows.Where(x => x.FundId == f.Id && x.Kind == "chi").Sum(x => x.Amount),
                debt = debts.Where(d => d.FundId == f.Id).Sum(d => d.Left), canEdit = CanEdit(f, managed)
            }),
            pending, debts = debts.Where(d => d.Left > 0),
            departments = CanAdmin ? depts.Select(d => new { id = d.Key, name = d.Value }).OrderBy(d => d.name).ToList() : null,
            people = CanAdmin ? emps.Values.Where(e => e.UserId != null && e.Status != "Nghỉ việc").OrderBy(e => e.Name).Select(e => new { id = e.UserId, e.Name, e.DepartmentId }).ToList() : null
        });
    }

    public record PrePaidBody(List<string>? Ids, string? Note);

    /// <summary>Bản 1.10.46 (chốt sổ khi bắt đầu dùng sổ quỹ): các đề xuất đã duyệt mà thực tế ĐÃ CHI trước đây (ngoài phần mềm, đã tính trong số tồn quỹ hiện có)
    /// được đánh dấu đã chi, không ghi dòng sổ. Người giữ quỹ, trưởng phòng của quỹ đó, Kế toán, Giám đốc làm.</summary>
    [HttpPost("{id}/da-chi-truoc")]
    public async Task<IActionResult> PrePaid(string id, [FromBody] PrePaidBody b)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var f = await Db.Funds.FirstOrDefaultAsync(x => x.Id == id); if (f is null) return NotFound();
        var (_, managed) = await Who(); if (!CanEdit(f, managed)) return Denied("Chỉ người giữ quỹ, trưởng phòng, Kế toán hoặc Giám đốc ghi sổ quỹ này.");
        var ids = (b.Ids ?? new()).Distinct().Take(500).ToList(); if (ids.Count == 0) return Error(400, "Chọn đề xuất đã chi.");
        var reqs = await Db.Requests.Where(r => ids.Contains(r.Id)).ToListAsync();
        var emps = await Db.Employees.AsNoTracking().ToDictionaryAsync(e => e.Id, e => e.DepartmentId);
        var bad = reqs.Where(r => r.Status != "Đã duyệt" || r.PaidAt != null || !MoneyTypes.Contains(r.Type) || (f.DepartmentId is { } dp && emps.GetValueOrDefault(r.EmployeeId) != dp)).Select(r => r.Code).ToList();
        if (bad.Count > 0 || reqs.Count != ids.Count) return Error(409, "Có đề xuất không còn chờ chi hoặc không thuộc quỹ này: " + string.Join(", ", bad) + ". Tải lại trang rồi chọn lại.");
        var by = Uc.User.Name ?? Uc.User.Username; var today = VnTime.Now.ToString("dd/MM/yyyy");
        foreach (var r in reqs) { r.PaidAt = r.DecidedAt ?? r.CreatedAt; r.PaidByName = $"Đã chi trước khi ghi sổ ({by} xác nhận {today})"; r.FundId = f.Id; r.UpdatedAt = DateTime.UtcNow; r.UpdatedBy = Uc.User.Username; }
        Uc.Log("Đánh dấu đã chi trước khi ghi sổ quỹ", "Sổ quỹ", $"{f.Name}: {string.Join(", ", reqs.Select(r => r.Code))}" + (string.IsNullOrWhiteSpace(b.Note) ? "" : " · " + b.Note.Trim()), "funds", f.Id);
        await Db.SaveChangesAsync();
        return Ok(new { n = reqs.Count, amount = reqs.Sum(r => r.Amount ?? 0) });
    }

    /// <summary>Sổ quỹ một tháng: tồn đầu, từng dòng thu/chi kèm tồn sau dòng, tồn cuối.</summary>
    [HttpGet("{id}/so")]
    public async Task<IActionResult> Book(string id, [FromQuery] string? month)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var f = await Db.Funds.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id); if (f is null) return NotFound();
        var (me, managed) = await Who(); if (!CanView(f, me, managed)) return Denied();
        var m = month is { Length: 7 } && DateOnly.TryParse(month + "-01", out var mf) ? mf : new DateOnly(VnTime.Now.Year, VnTime.Now.Month, 1);
        var open = await Db.FundEntries.AsNoTracking().Where(x => x.FundId == id && x.Date < m).SumAsync(x => x.Kind == "thu" ? x.Amount : -x.Amount);
        var rows = await Db.FundEntries.AsNoTracking().Where(x => x.FundId == id && x.Date >= m && x.Date < m.AddMonths(1)).OrderBy(x => x.Date).ThenBy(x => x.CreatedAt).ToListAsync();
        var rids = rows.Where(x => x.RequestId != null).Select(x => x.RequestId!).Distinct().ToList();
        var codes = await Db.Requests.AsNoTracking().Where(r => rids.Contains(r.Id)).ToDictionaryAsync(r => r.Id, r => r.Code + " · " + r.Type);
        var bal = open;
        var list = rows.Select(x => { bal += x.Kind == "thu" ? x.Amount : -x.Amount; return new { x.Id, x.Kind, x.Date, x.Amount, x.Content, x.Person, x.RequestId, request = x.RequestId is null ? null : codes.GetValueOrDefault(x.RequestId), x.CreatedByName, balance = bal, canDelete = CanEdit(f, managed) && (CanAdmin || x.CreatedByName == Uc.User.Name) }; }).ToList();
        return Ok(new { month = m.ToString("yyyy-MM"), open, close = bal, rows = list });
    }

    public record FundBody(string? Name, string? DepartmentId, string? KeeperUserId, bool? Closed);

    [HttpPut("{id}")]
    public async Task<IActionResult> PutFund(string id, [FromBody] FundBody b)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        if (!CanAdmin) return Denied("Kế toán, Giám đốc hoặc Quản trị lập quỹ.");
        if (!ValidId(id)) return Error(400, "Dữ liệu không hợp lệ.");
        if (string.IsNullOrWhiteSpace(b.Name)) return Error(400, "Ghi tên quỹ.");
        if (b.DepartmentId is { Length: > 0 } dId && !await Db.Departments.AnyAsync(d => d.Id == dId)) return Error(400, "Phòng không có.");
        if (b.KeeperUserId is { Length: > 0 } kId && !await Db.Users.AnyAsync(u => u.Id == kId)) return Error(400, "Người giữ quỹ không có tài khoản.");
        var f = await Db.Funds.FindAsync(id);
        if (f is null) { f = new Fund { Id = id, CreatedAt = DateTime.UtcNow }; Db.Funds.Add(f); }
        f.Name = b.Name.Trim()[..Math.Min(200, b.Name.Trim().Length)]; f.DepartmentId = string.IsNullOrEmpty(b.DepartmentId) ? null : b.DepartmentId;
        f.KeeperUserId = string.IsNullOrEmpty(b.KeeperUserId) ? null : b.KeeperUserId; f.Closed = b.Closed == true;
        f.UpdatedAt = DateTime.UtcNow; f.UpdatedBy = Uc.User.Username;
        Uc.Log("Lưu quỹ", "Quỹ", f.Name); await Db.SaveChangesAsync();
        return Ok(new { f.Id });
    }

    public record EntryBody(string Kind, DateOnly? Date, decimal Amount, string? Content, string? Person, string? RequestId);

    /// <summary>Ghi một dòng sổ quỹ. Chi không vượt số tồn ("nhập quỹ trước rồi mới chi"). Chi theo đề xuất: đề xuất đã duyệt, chưa chi, đúng số tiền tối đa.
    /// Thu hoàn ứng: theo khoản ứng đã chi của quỹ này, không quá số còn nợ.</summary>
    [HttpPost("{id}/ghi")]
    public async Task<IActionResult> Add(string id, [FromBody] EntryBody b)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var f = await Db.Funds.FirstOrDefaultAsync(x => x.Id == id); if (f is null) return NotFound();
        var (_, managed) = await Who(); if (!CanEdit(f, managed)) return Denied("Chỉ người giữ quỹ, trưởng phòng, kế toán hoặc Giám đốc ghi sổ quỹ này.");
        if (b.Kind is not ("thu" or "chi")) return Error(400, "Chọn thu hoặc chi.");
        if (b.Amount <= 0) return Error(400, "Ghi số tiền.");
        var date = b.Date ?? DateOnly.FromDateTime(VnTime.Now);
        if (date > DateOnly.FromDateTime(VnTime.Now)) return Error(400, "Không ghi sổ quỹ cho ngày sau hôm nay.");
        var bal = await Db.FundEntries.Where(x => x.FundId == id).SumAsync(x => x.Kind == "thu" ? x.Amount : -x.Amount);
        Request? r = null;
        if (!string.IsNullOrEmpty(b.RequestId))
        {
            r = ValidId(b.RequestId) ? await Db.Requests.FirstOrDefaultAsync(x => x.Id == b.RequestId) : null;
            if (r is null) return Error(400, "Không thấy đề xuất.");
            var emp = await Db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == r.EmployeeId);
            if (b.Kind == "chi")
            {
                if (r.Status != "Đã duyệt" || !MoneyTypes.Contains(r.Type)) return Error(400, "Chỉ chi cho đề xuất tạm ứng, ứng lương, thanh toán đã duyệt.");
                if (r.PaidAt is not null) return Error(409, $"Đề xuất {r.Code} đã chi.");
                if (f.DepartmentId is not null && emp?.DepartmentId != f.DepartmentId) return Error(400, "Đề xuất của người phòng khác: chi từ quỹ phòng đó hoặc quỹ công ty.");
                if (r.Amount is > 0 && b.Amount > r.Amount) return Error(400, $"Số chi không quá số được duyệt {M(r.Amount)} đ.");
            }
            else if (r.Type == "Nhập quỹ")
            {
                if (r.Status != "Đã duyệt") return Error(400, $"Đề xuất nhập quỹ {r.Code} chưa được duyệt.");
                if (r.PaidAt is not null) return Error(409, $"Đề xuất {r.Code} đã ghi nhập quỹ.");
                if (r.FundId is not null && r.FundId != id) return Error(400, "Đề xuất này nhập vào quỹ khác.");
                if (r.Amount is > 0 && b.Amount > r.Amount) return Error(400, $"Số nhập không quá số được duyệt {M(r.Amount)} đ.");
            }
            else
            {
                if (!IsAdvance(r.Type)) return Error(400, "Thu theo đề xuất chỉ dùng cho người ứng trả lại quỹ hoặc đề xuất nhập quỹ đã duyệt.");
                var rows = await Db.FundEntries.AsNoTracking().Where(x => x.RequestId == r.Id && x.FundId == id).ToListAsync();
                var left = rows.Where(x => x.Kind == "chi").Sum(x => x.Amount) - rows.Where(x => x.Kind == "thu").Sum(x => x.Amount);
                if (left <= 0) return Error(400, $"Khoản {r.Code} không còn nợ quỹ này.");
                if (b.Amount > left) return Error(400, $"Khoản {r.Code} chỉ còn nợ {M(left)} đ.");
            }
        }
        if (b.Kind == "chi" && b.Amount > bal) return Error(400, $"Quỹ còn {M(bal)} đ, không đủ chi {M(b.Amount)} đ. Nhập quỹ trước rồi mới chi.");
        var content = (b.Content ?? "").Trim();
        if (content.Length == 0) content = r is null ? "" : b.Kind == "chi" ? $"Chi {r.Type.ToLower()} {r.Code}" : r.Type == "Nhập quỹ" ? $"Nhập quỹ theo {r.Code}" : $"Hoàn ứng {r.Code}";
        if (content.Length == 0) return Error(400, "Ghi nội dung thu, chi.");
        var x = new FundEntry
        {
            Id = "fe-" + Guid.NewGuid().ToString("N")[..16], FundId = id, Kind = b.Kind, Date = date, Amount = Math.Round(b.Amount, 0), Content = content[..Math.Min(500, content.Length)],
            Person = string.IsNullOrWhiteSpace(b.Person) ? null : b.Person.Trim()[..Math.Min(200, b.Person.Trim().Length)], RequestId = r?.Id,
            CreatedByName = Uc.User.Name, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, UpdatedBy = Uc.User.Username
        };
        if (r is not null && x.Person is null) x.Person = (await Db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == r.EmployeeId))?.Name;
        Db.FundEntries.Add(x);
        if (r is not null && r.Type == "Nhập quỹ") { r.PaidAt = DateTime.UtcNow; r.PaidByName = $"Đã nhập quỹ ({Uc.User.Name} ghi {VnTime.Now:dd/MM/yyyy})"; r.FundId = id; r.UpdatedAt = DateTime.UtcNow; r.UpdatedBy = Uc.User.Username; }
        if (r is not null && b.Kind == "chi") { r.PaidAt = DateTime.UtcNow; r.PaidByName = Uc.User.Name; r.FundId = id; r.UpdatedAt = DateTime.UtcNow; r.UpdatedBy = Uc.User.Username; }
        Uc.Log(b.Kind == "thu" ? "Nhập quỹ" : "Chi quỹ", "Quỹ", $"{f.Name}: {M(x.Amount)} đ {x.Content}");
        await Db.SaveChangesAsync();
        return Ok(new { x.Id, balance = bal + (b.Kind == "thu" ? x.Amount : -x.Amount) });
    }

    [HttpDelete("dong/{eid}")]
    public async Task<IActionResult> Delete(string eid)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var x = await Db.FundEntries.FirstOrDefaultAsync(e => e.Id == eid); if (x is null) return NotFound();
        var f = await Db.Funds.FirstAsync(z => z.Id == x.FundId);
        var (_, managed) = await Who();
        if (!CanEdit(f, managed) || (!CanAdmin && x.CreatedByName != Uc.User.Name)) return Denied("Người ghi dòng này, kế toán hoặc Giám đốc xóa được.");
        if (x.Kind == "thu")
        {
            var bal = await Db.FundEntries.Where(e => e.FundId == x.FundId).SumAsync(e => e.Kind == "thu" ? e.Amount : -e.Amount);
            if (bal - x.Amount < 0) return Error(409, "Xóa dòng thu này thì quỹ âm: xóa các dòng chi liên quan trước.");
        }
        if (x.Kind == "chi" && x.RequestId is { } rid)
        {
            if (await Db.FundEntries.AnyAsync(e => e.RequestId == rid && e.Kind == "thu")) return Error(409, "Khoản ứng này đã có dòng hoàn ứng: xóa dòng hoàn ứng trước.");
            var r = await Db.Requests.FirstOrDefaultAsync(q => q.Id == rid);
            if (r is not null && r.FundId == x.FundId) { r.PaidAt = null; r.PaidByName = null; r.FundId = null; r.UpdatedAt = DateTime.UtcNow; r.UpdatedBy = Uc.User.Username; }
        }
        Db.FundEntries.Remove(x);
        Uc.Log("Xóa dòng sổ quỹ", "Quỹ", $"{f.Name}: {x.Kind} {M(x.Amount)} đ {x.Content}");
        await Db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    /// <summary>Ghi lại một khoản ứng đã chi và người ứng đã trả đủ ngoài phần mềm (trước khi có sổ quỹ): dòng chi và dòng hoàn ứng cùng số tiền,
    /// không xét tồn quỹ. Dùng cho khoản cũ đã xử lý xong (anh Trí 24/12: ứng 40 triệu của Thịnh).</summary>
    public static async Task<string> RecordSettledAdvance(AppDbContext db, string code, DateOnly? repaidOn, string by)
    {
        var r = await db.Requests.FirstOrDefaultAsync(x => x.Code == code);
        if (r is null) return $"Không thấy đề xuất {code}.";
        if (!IsAdvance(r.Type) || r.Status != "Đã duyệt" || r.Amount is not > 0) return $"{code} không phải khoản ứng đã duyệt có số tiền.";
        if (await db.FundEntries.AnyAsync(x => x.RequestId == r.Id)) return $"{code} đã có trong sổ quỹ, không ghi lại.";
        var f = await db.Funds.Where(x => x.DepartmentId == null && !x.Closed).OrderBy(x => x.CreatedAt).FirstOrDefaultAsync();
        if (f is null) { f = new Fund { Id = "quy-cong-ty", Name = "Quỹ công ty", CreatedAt = DateTime.UtcNow }; db.Funds.Add(f); }
        var name = (await db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == r.EmployeeId))?.Name;
        var paid = DateOnly.FromDateTime(VnTime.ToVn(r.DecidedAt ?? r.CreatedAt));
        var back = repaidOn ?? paid;
        if (back < paid) return $"Ngày trả {back:dd/MM/yyyy} trước ngày chi {paid:dd/MM/yyyy}: ghi lại ngày trả.";
        db.FundEntries.Add(new FundEntry { Id = "fe-" + Guid.NewGuid().ToString("N")[..16], FundId = f.Id, Kind = "chi", Date = paid, Amount = r.Amount.Value, Content = $"Chi {r.Type.ToLower()} {r.Code} (ghi lại, đã chi ngoài phần mềm)", Person = name, RequestId = r.Id, CreatedByName = by, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, UpdatedBy = by });
        db.FundEntries.Add(new FundEntry { Id = "fe-" + Guid.NewGuid().ToString("N")[..16], FundId = f.Id, Kind = "thu", Date = back, Amount = r.Amount.Value, Content = $"Hoàn ứng {r.Code} (ghi lại, đã trả đủ)", Person = name, RequestId = r.Id, CreatedByName = by, CreatedAt = DateTime.UtcNow.AddSeconds(1), UpdatedAt = DateTime.UtcNow, UpdatedBy = by });
        r.PaidAt = VnTime.ToUtc(paid.ToDateTime(TimeOnly.MinValue)); r.PaidByName = by; r.FundId = f.Id; r.UpdatedAt = DateTime.UtcNow; r.UpdatedBy = by;
        await db.SaveChangesAsync();
        return $"Đã ghi {code} ({r.Type} {M(r.Amount)} đ, {name}): chi {paid:dd/MM/yyyy}, trả đủ {back:dd/MM/yyyy}, quỹ \"{f.Name}\".";
    }
}
