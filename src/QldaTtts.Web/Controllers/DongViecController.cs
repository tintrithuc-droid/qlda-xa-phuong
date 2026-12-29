using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Data;
using QldaTtts.Web.Services;

namespace QldaTtts.Web.Controllers;

/// <summary>Bản 1.10.51, 1.10.53: dữ liệu cho Trang chủ, bảng Quy trình, trang chi tiết: việc đang ở bước nào, ai giữ, nhắc, xin ý kiến.</summary>
[Authorize, Route("api/vp/dong-viec")]
public class DongViecController : ApiControllerBase
{
    private readonly ILogger<DongViecController> _log;
    public DongViecController(AppDbContext db, UserContext uc, ILogger<DongViecController> log) : base(db, uc) { _log = log; }
    private string Me => Uc.User!.Id;
    private static DateTime DayStart => VnTime.ToUtc(VnTime.Now.Date);

    /// <param name="xem">mã các việc vừa rời danh sách (cách nhau dấu phẩy): trả về kết cục thật để báo cho người vừa làm.</param>
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] string? xem)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var c = await DongViec.Load(Db, DateOnly.FromDateTime(VnTime.Now));
        var flows = DongViec.All(c).Where(f => DongViec.Sees(c, f, Me)).ToList();
        flows.AddRange((await DongViec.OpenPays(Db, c)).Where(f => f.Cur.Ids.Contains(Me)));
        var nudged = await Nudged();
        var rows = flows.Select(f => Row(c, f, nudged)).OrderByDescending(x => x.mine).ThenByDescending(x => x.Bad).ThenBy(x => x.day ?? DateOnly.MaxValue).ToList();
        return Ok(new { rows, lich = await Week(c), chiDuAn = await ProjectSpend(), duAn = await ProjectWork(c), goi = Packs(c), ghim = await Pins(), xong = await Closed(c, xem) });
    }

    public record RowDto(string Id, string T, string Sub, string Due, bool Bad, DateOnly? day, bool mine, string khoi, string buoc, string giu, string tu, string Act, string ActL, bool alt, bool nhac, bool daNhac, string ct, string bang, int cot, bool xong, string pid, string viSao, bool nen, object steps);
    private RowDto Row(DongViec.Ctx c, DongViec.Flow f, HashSet<string> nudged)
    {
        var cur = f.Cur; var mine = f.Open && !f.Idle && cur.Ids.Contains(Me);
        return new(f.Id, f.N, f.Sub, f.Due, f.Bad, f.Day, mine, cur.Khoi, cur.T, cur.Who, f.From == Me ? "Bạn" : c.Name(f.From), f.Open ? f.Act : "", f.ActL,
            f.Open && !mine && c.SeeAll(Me) && f.Act.StartsWith("duyet|") && !(f.Steps[0].Ids.Contains(Me) && !Uc.IsAdmin), f.Open && !mine && !f.Idle && cur.Ids.Length > 0, !mine && nudged.Contains(DongViec.Nudge(f)), f.Link == "" ? f.Id : f.Link, f.Board, f.Col, !f.Open, f.Pid, f.Why, f.Idle,
            f.Steps.Select(s => new { s.T, s.Khoi, s.S, s.Auto, s.At, who = s.Ids.Contains(Me) ? "Bạn" : s.Who }).ToList());
    }
    /// <summary>Gói thầu của dự án: ai xem được phần Dự án, trong phạm vi được giao, thì thấy gói đang ở bước nào.</summary>
    private bool SeesPack(DongViec.Flow f) => f.Id.Length > 3 && f.Id[..3] is "gt:" or "qt:" or "pj:" && Uc.Can("du-an") && Uc.InScope(f.Pid);
    private bool SeesB(DongViec.Ctx c, DongViec.Flow f) => f.Id.Length > 3 && f.Id[..3] is "gt:" or "qt:" or "pj:" ? SeesPack(f) || f.Cur.Ids.Contains(Me) : DongViec.SeesBoard(c, f, Me);
    /// <summary>Bước của mọi gói thầu, dùng ở phần Dự án trên Trang chủ và trang từng dự án.</summary>
    private object Packs(DongViec.Ctx c) => DongViec.Packs(c).Where(SeesPack).Select(f => new { f.Id, f.Pid, t = f.N, cot = f.Col, buoc = f.Open ? f.Cur.T : "Xong", giu = f.Open ? f.Cur.Ids.Contains(Me) ? "Bạn" : f.Cur.Who : "", mine = f.Open && !f.Idle && f.Cur.Ids.Contains(Me), f.Act, f.ActL, f.Due, f.Bad, can = f.Home, viSao = f.Why }).ToList();
    private async Task<HashSet<string>> Nudged() { var from = DayStart; return (await Db.Reminders.AsNoTracking().Where(r => r.FromUserId == Me && r.CreatedAt >= from).Select(r => r.Text).ToListAsync()).ToHashSet(); }

    /// <summary>Bản 1.10.53 (anh Trí 29/12/2026, tham khảo Base.vn): các bảng quy trình của Dự án và Văn phòng, mỗi cột một bước, thẻ là việc đang ở bước đó. Chỉ gồm việc người xem có liên quan; Ban giám đốc xem tất cả.</summary>
    [HttpGet("quy-trinh")]
    public async Task<IActionResult> Boards()
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var c = await DongViec.Load(Db, DateOnly.FromDateTime(VnTime.Now)); var nudged = await Nudged();
        var rows = (await DongViec.Board(Db, c)).Where(f => f.Board != "" && SeesB(c, f)).Select(f => Row(c, f, nudged)).OrderByDescending(x => x.Bad).ThenByDescending(x => x.mine).ThenBy(x => x.day ?? DateOnly.MaxValue).ToList();
        return Ok(new { rows });
    }

    [HttpGet("chi-tiet")]
    public async Task<IActionResult> Detail([FromQuery] string id)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var c = await DongViec.Load(Db, DateOnly.FromDateTime(VnTime.Now)); var f = await DongViec.One(Db, c, id ?? "");
        var yk = c.Opinions.GetValueOrDefault(id ?? "") ?? new();
        var asked = yk.Any(y => y.To == Me || y.By == Me); var sees = f is not null && SeesB(c, f);
        if (f is null || !(asked || sees)) return Error(404, "Không tìm thấy việc này, hoặc bạn không có quyền xem.");
        var row = Row(c, f, await Nudged()); var toMe = f.Open ? yk.LastOrDefault(y => y.To == Me && y.A is null && y.B == f.Cur.T) : null;
        return Ok(new
        {
            row, info = f.Info.Select(i => new { k = i.K, v = i.V }), xem = sees, chuyen = row.mine && !f.Act.StartsWith("sua|") && f.Id.Length <= 56,
            hoi = toMe is null ? null : new { toMe.Id, q = toMe.Q, by = c.Name(toMe.By) },
            yKien = yk.Select(y => new { y.Id, by = c.Name(y.By), to = c.Name(y.To), q = y.Q, y.At, a = y.A, aAt = y.AAt, het = y.A is null && (!f.Open || y.B != f.Cur.T) })
        });
    }

    public record ForwardBody(string Id, string To, string Text);
    /// <summary>Chuyển tiếp để xin ý kiến: người được hỏi trả lời, việc vẫn ở người đang giữ.</summary>
    [HttpPost("chuyen-tiep")]
    public async Task<IActionResult> Forward([FromBody] ForwardBody b)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn(); var q = (b.Text ?? "").Trim();
        if (q.Length is 0 or > 500) return Error(400, "Ghi điều cần hỏi (tối đa 500 chữ).");
        var c = await DongViec.Load(Db, DateOnly.FromDateTime(VnTime.Now)); var f = DongViec.All(c, true).FirstOrDefault(x => x.Id == b.Id);
        if (f is null || f.Private || !f.Cur.Ids.Contains(Me)) return Error(403, "Chỉ người đang giữ việc chuyển tiếp được.");
        if (f.Id.Length > 56) return Error(400, "Việc này không chuyển tiếp được.");
        if (b.To == Me || c.Off.Contains(b.To) || !c.N.EmpByUser.ContainsKey(b.To) || !await Db.Users.AnyAsync(u => u.Id == b.To && u.Active)) return Error(400, "Chọn một người đang làm việc.");
        var s = await YkRow(f.Id); var xs = DongViec.YkRead(s.Value);
        if (xs.Any(y => y.To == b.To && y.A is null && y.B == f.Cur.T)) return Error(409, $"Bạn đã hỏi {c.Name(b.To)}, đang chờ trả lời.");
        if (xs.Count >= 30) return Error(400, "Việc này đã có quá nhiều lượt hỏi.");
        xs.Add(new DongViec.Yk(Guid.NewGuid().ToString("N")[..12], Me, b.To, q, DateTime.UtcNow, f.Cur.T)); Save(s, xs);
        Uc.Log("Xin ý kiến", "Văn phòng", $"{c.Name(b.To)}: {(f.T.Length > 80 ? f.T[..80] : f.T)}");
        await Tell(b.To, $"Xin ý kiến về {f.N}: {q}", f.Id);
        return Ok(new { ok = true, to = c.Name(b.To) });
    }

    public record AnswerBody(string Id, string Text);
    [HttpPost("y-kien")]
    public async Task<IActionResult> Answer([FromBody] AnswerBody b)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn(); var a = (b.Text ?? "").Trim();
        if (a.Length is 0 or > 1000) return Error(400, "Ghi ý kiến (tối đa 1.000 chữ).");
        if ((b.Id ?? "").Length is 0 or > 56) return Error(404, "Không tìm thấy việc này.");
        var c = await DongViec.Load(Db, DateOnly.FromDateTime(VnTime.Now)); var f = DongViec.All(c, true).FirstOrDefault(x => x.Id == b.Id);
        var xs = c.Opinions.GetValueOrDefault(b.Id!) ?? new(); var i = f is null ? -1 : xs.FindLastIndex(y => y.To == Me && y.A is null && y.B == f.Cur.T);
        if (i < 0) return Error(404, "Việc này đã sang bước khác, không cần ý kiến nữa.");
        xs[i] = xs[i] with { A = a, AAt = DateTime.UtcNow }; Save(await YkRow(b.Id!), xs); Uc.Log("Cho ý kiến", "Văn phòng", f!.T.Length > 80 ? f.T[..80] : f.T);
        await Tell(xs[i].By, $"Ý kiến về {f.N}: {a}", f.Id);
        return Ok(new { ok = true, to = c.Name(xs[i].By) });
    }
    private async Task<AppSetting> YkRow(string id) { var k = DongViec.YkKey + id; var s = await Db.Settings.FirstOrDefaultAsync(x => x.Key == k); if (s is null) Db.Settings.Add(s = new AppSetting { Key = k }); return s; }
    private void Save(AppSetting s, List<DongViec.Yk> xs) { s.Value = System.Text.Json.JsonSerializer.Serialize(xs); s.UpdatedAt = DateTime.UtcNow; s.UpdatedBy = Uc.User!.Username; }
    private async Task Tell(string to, string text, string flowId)
    {
        var now = DateTime.UtcNow; var r = new Reminder { Id = "nh-" + Guid.NewGuid().ToString("N")[..16], ToUserId = to, FromUserId = Me, FromName = Uc.User!.Name, Text = text.Length > 900 ? text[..900] : text, Url = "/#ct/" + flowId, SendAt = now, CreatedAt = now, SentAt = now, UpdatedAt = now, UpdatedBy = Uc.User.Username };
        Db.Reminders.Add(r); await Db.SaveChangesAsync(); await NhacViec.Push(Db, r, _log);
    }

    // ---------- ứng dụng ghim ra Trang chủ, theo tài khoản
    private string PinKey => "ghim:" + Me;
    private async Task<List<string>?> Pins()
    {
        var k = PinKey; var v = (await Db.Settings.AsNoTracking().FirstOrDefaultAsync(x => x.Key == k))?.Value;
        try { return v is null ? null : System.Text.Json.JsonSerializer.Deserialize<List<string>>(v); } catch (System.Text.Json.JsonException) { return null; }
    }
    public record PinBody(List<string>? Ds);
    [HttpPut("ghim")]
    public async Task<IActionResult> PutPins([FromBody] PinBody b)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var xs = (b.Ds ?? new()).Distinct().ToList(); if (xs.Count > 16 || xs.Any(x => !System.Text.RegularExpressions.Regex.IsMatch(x ?? "", "^[a-z0-9-]{1,40}$"))) return Error(400, "Ghim tối đa 16 ứng dụng.");
        var k = PinKey; var s = await Db.Settings.FirstOrDefaultAsync(x => x.Key == k); if (s is null) Db.Settings.Add(s = new AppSetting { Key = k });
        s.Value = System.Text.Json.JsonSerializer.Serialize(xs); s.UpdatedAt = DateTime.UtcNow; s.UpdatedBy = Uc.User.Username; await Db.SaveChangesAsync(); return Ok(new { ghim = xs });
    }

    /// <summary>Lịch 7 ngày tới (cột Hôm nay trên Trang chủ).</summary>
    private async Task<object> Week(DongViec.Ctx c)
    {
        var me = c.N.EmpByUser.GetValueOrDefault(Me); var a = VnTime.ToUtc(c.N.Today.ToDateTime(TimeOnly.MinValue)); var b = a.AddDays(7);
        var mts = await Db.Meetings.AsNoTracking().Where(m => m.StartAt < b && (m.StartAt >= a || m.EndAt >= a) && m.Status == "Đã lên lịch").OrderBy(m => m.StartAt).ToListAsync();
        return mts.Select(m => new { m.Id, m.Kind, m.Title, m.StartAt, m.EndAt, m.Place, today = m.StartAt < a.AddDays(1), toi = me is not null && ("," + (m.AttendeeIds ?? "").Replace(" ", "") + ",").Contains("," + me.Id + ",") }).ToList();
    }

    /// <summary>Lưu vết của một dự án: ai thêm, sửa, trình, duyệt, đính kèm gì, lúc nào (dự án, gói thầu, hợp đồng, tiến độ, nghiệm thu, thanh toán, quyết toán, pháp lý).</summary>
    [HttpGet("vet")]
    public async Task<IActionResult> Trace([FromQuery] string da, [FromQuery] int n = 8)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn(); if (!Uc.Can("du-an") || !Uc.InScope(da)) return Denied();
        var ks = await Db.Packages.AsNoTracking().Where(k => k.ProjectId == da).Select(k => k.Id).ToListAsync();
        var cs = await Db.Contracts.AsNoTracking().Where(c => c.ProjectId == da || (c.PackageId != null && ks.Contains(c.PackageId))).Select(c => c.Id).ToListAsync();
        var ids = new List<string>(ks); ids.AddRange(cs); ids.Add(da);
        ids.AddRange(await Db.Addenda.AsNoTracking().Where(x => cs.Contains(x.ContractId!)).Select(x => x.Id).ToListAsync());
        ids.AddRange(await Db.Payments.AsNoTracking().Where(x => cs.Contains(x.ContractId!)).Select(x => x.Id).ToListAsync());
        ids.AddRange(await Db.PayPlans.AsNoTracking().Where(x => cs.Contains(x.ContractId!)).Select(x => x.Id).ToListAsync());
        ids.AddRange(await Db.Schedule.AsNoTracking().Where(x => x.ProjectId == da).Select(x => x.Id).ToListAsync());
        ids.AddRange(await Db.Acceptances.AsNoTracking().Where(x => x.ProjectId == da).Select(x => x.Id).ToListAsync());
        ids.AddRange(await Db.Settlements.AsNoTracking().Where(x => x.ProjectId == da).Select(x => x.Id).ToListAsync());
        ids.AddRange(await Db.LegalDocuments.AsNoTracking().Where(x => x.ProjectId == da).Select(x => x.Id).ToListAsync());
        ids.AddRange(await Db.CapitalPlans.AsNoTracking().Where(x => x.ProjectId == da).Select(x => x.Id).ToListAsync());
        n = Math.Clamp(n, 1, 200);
        var rows = await Db.Logs.AsNoTracking().Where(l => l.RecordId != null && ids.Contains(l.RecordId)).OrderByDescending(l => l.Ts).Take(n + 1).Select(l => new { l.Id, at = l.Ts, ai = l.Fullname ?? l.Username, viec = l.Action, muc = l.Module, nd = l.Target }).ToListAsync();
        return Ok(new { rows = rows.Take(n), them = rows.Count > n });
    }

    /// <summary>Tiền chi qua đề xuất theo từng dự án (chỉ số tổng, không nêu người).</summary>
    private async Task<object> ProjectSpend()
    {
        if (!Uc.Can("du-an")) return Array.Empty<object>();
        var rs = await Db.Requests.AsNoTracking().Where(r => r.ProjectId != null && r.Amount > 0 && r.Type != "Nhập quỹ" && r.Status == "Đã duyệt").Select(r => new { r.ProjectId, r.Amount, r.PaidAt }).ToListAsync();
        return rs.Where(r => Uc.InScope(r.ProjectId!)).GroupBy(r => r.ProjectId!).Select(g => new { id = g.Key, chi = g.Where(r => r.PaidAt != null).Sum(r => r.Amount), cho = g.Where(r => r.PaidAt == null).Sum(r => r.Amount), n = g.Count() }).OrderByDescending(x => x.chi + x.cho).ToList();
    }

    /// <summary>Tiến độ dự án theo sản phẩm: đã nghiệm thu / tổng số, số việc trễ. Dự án có việc trễ xếp trước.</summary>
    private async Task<object> ProjectWork(DongViec.Ctx c)
    {
        if (!Uc.Can("du-an")) return Array.Empty<object>(); var today = c.N.Today;
        var ts = (await Db.Tasks.AsNoTracking().Where(t => t.ProjectId != null && t.Status != "Đã hủy").Select(t => new { t.Id, t.ProjectId, t.Status, t.Due }).ToListAsync()).Where(t => !c.N.Containers.Contains(t.Id) && Uc.InScope(t.ProjectId!) && c.Projects.ContainsKey(t.ProjectId!));
        var wait = c.N.Open.Where(t => ViecController.PendingReview(t, today, c.N.Vs, c.N.Containers)).Select(t => t.Id).ToHashSet();
        return ts.GroupBy(t => t.ProjectId!).Select(g => new { id = g.Key, ten = c.Projects[g.Key], tong = g.Count(), xong = g.Count(t => t.Status == "Hoàn thành" && !wait.Contains(t.Id)), tre = g.Count(t => t.Status != "Hoàn thành" && t.Due < today) })
            .OrderByDescending(x => x.tre).ThenByDescending(x => x.tong).ToList();
    }

    private async Task<object> Closed(DongViec.Ctx c, string? xem)
    {
        var res = new Dictionary<string, string>();
        foreach (var id in (xem ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Take(10))
        {
            var i = id.IndexOf(':'); if (i < 0) continue; var kind = id[..i]; var key = id[(i + 1)..]; if (!ValidId(key)) continue;
            if (kind == "dx" && await Db.Requests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == key) is { } r)
            {
                var emp = c.Emp(r.EmployeeId); if (!(c.SeeAll(Me) || r.ApproverUserId == Me || emp?.UserId == Me || c.Accountants.Contains(Me) || DongViec.FundOf(c, r)?.KeeperUserId == Me)) continue;
                var proj = r.ProjectId is not null && c.Projects.TryGetValue(r.ProjectId, out var pn) ? $", ghi vào dự án {pn}" : "";
                res[id] = r.Status switch
                {
                    "Từ chối" => $"Đã trả lại cho {emp?.Name}", "Đã hủy" => "Đã hủy đề xuất",
                    _ when r.PaidAt is not null => (r.Type == "Nhập quỹ" ? "Quỹ đã tăng " : "Đã chi ") + DongViec.Vnd(r.Amount) + proj,
                    "Đã duyệt" when QuyController.ViaPayroll(r, c.Ps) => "Sẽ trả qua phiếu lương" + proj, "Đã duyệt" when r.Type == "Tăng ca" => "Sẽ cộng vào phiếu lương",
                    "Đã duyệt" => r.Type is "Công tác" or "Làm việc online" || VpCalc.LeaveTypes.Contains(r.Type) ? "Đã tự ghi sang bảng công" : "Đã duyệt", _ => ""
                };
            }
            else if (kind is "gt" or "qt" && DongViec.Packs(c).FirstOrDefault(x => x.Id == id) is { } g && SeesPack(g))
                res[id] = !g.Open ? "Gói thầu đã xong" : $"Bước kế: {g.Cur.T}" + (g.Cur.Who == "" ? "" : g.Cur.Ids.Contains(Me) ? ", bạn giữ" : $", {g.Cur.Who} giữ");
            else if (kind is "qt" && Uc.InScope(key)) res[id] = "Dự án đã quyết toán xong";
            else if (kind is "viec" or "xacnhan" && await Db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == key) is { } t)
            {
                if (!(c.SeeAll(Me) || t.AssigneeUserId == Me || t.AssignedByUserId == Me || c.N.Depts.Any(d => (d.ManagerUserId == Me || d.DeputyUserId == Me) && c.N.EmpByUser.GetValueOrDefault(t.AssigneeUserId ?? "")?.DepartmentId == d.Id))) continue;
                res[id] = t.Status == "Đã hủy" ? "Đã hủy việc" : t.Quality != null ? $"Đã tính vào KPI của {c.Name(t.AssigneeUserId)}" : t.Status == "Hoàn thành" ? "Việc đã hoàn thành" : kind == "xacnhan" ? $"{c.Name(t.AssigneeUserId)} tiếp tục làm" : $"{c.Name(t.AssigneeUserId)} tiếp tục làm" + (t.Due is { } d2 ? $", hạn {d2:dd/MM}" : "");
            }
        }
        return res.Where(x => x.Value != "").ToDictionary(x => x.Key, x => x.Value);
    }

    public record NudgeBody(string Id);
    /// <summary>Nhắc người đang giữ một việc mình có liên quan. Mỗi việc mỗi ngày một lần; người nhận thấy ở Nhắc nhở và trên điện thoại (nếu đã bật).</summary>
    [HttpPost("nhac")]
    public async Task<IActionResult> Remind([FromBody] NudgeBody b)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var c = await DongViec.Load(Db, DateOnly.FromDateTime(VnTime.Now));
        var f = DongViec.All(c, true).Concat(await DongViec.OpenPays(Db, c)).FirstOrDefault(x => x.Id == b.Id && DongViec.Sees(c, x, Me));
        if (f is null) return Error(404, "Việc này đã sang bước khác. Tải lại trang.");
        if (f.Cur.Ids.Contains(Me)) return Error(400, "Việc này đang chờ chính bạn.");
        var to = f.Cur.Ids.Where(u => u != Me && !c.Off.Contains(u)).Take(5).ToList(); if (to.Count == 0) return Error(400, "Chưa có người giữ việc này để nhắc.");
        var text = DongViec.Nudge(f); var from = DayStart;
        if (await Db.Reminders.AnyAsync(r => r.FromUserId == Me && r.CreatedAt >= from && r.Text == text)) return Error(409, "Hôm nay bạn đã nhắc việc này.");
        var now = DateTime.UtcNow;
        var rows = to.Select(u => new Reminder { Id = "nh-" + Guid.NewGuid().ToString("N")[..16], ToUserId = u, FromUserId = Me, FromName = Uc.User.Name, Text = text, Url = "/#ct/" + (f.Link == "" ? f.Id : f.Link), SendAt = now, CreatedAt = now, SentAt = now, UpdatedAt = now, UpdatedBy = Uc.User.Username }).ToList();
        Db.Reminders.AddRange(rows); Uc.Log("Gửi nhắc việc", "Văn phòng", $"{string.Join(", ", to.Select(c.Name))}: {(text.Length > 80 ? text[..80] : text)}");
        await Db.SaveChangesAsync();
        foreach (var r in rows) await NhacViec.Push(Db, r, _log);
        return Ok(new { ok = true, to = to.Select(c.Name) });
    }
}
