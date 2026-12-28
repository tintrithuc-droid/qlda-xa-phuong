using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Data;
using QldaTtts.Web.Services;

namespace QldaTtts.Web.Controllers;

/// <summary>Bản 1.10.51: dữ liệu cho Trang chủ 6 khối: dòng việc của người đang dùng, số liệu từng khối, nhắc người đang giữ việc.</summary>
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
        var from = DayStart;
        var nudged = (await Db.Reminders.AsNoTracking().Where(r => r.FromUserId == Me && r.CreatedAt >= from).Select(r => r.Text).ToListAsync()).ToHashSet();
        var all = c.SeeAll(Me);
        var rows = flows.Select(f =>
        {
            var cur = f.Cur; var mine = cur.Ids.Contains(Me);
            return new
            {
                f.Id, f.T, f.P, f.Due, f.Bad, day = f.Day, mine, khoi = cur.Khoi, buoc = cur.T, giu = cur.Who, f.Act, f.ActL,
                alt = !mine && all && f.Act.StartsWith("duyet|") && !(f.Steps[0].Ids.Contains(Me) && !Uc.IsAdmin), nhac = !mine && cur.Ids.Length > 0, daNhac = !mine && nudged.Contains(DongViec.Nudge(f)),
                steps = f.Steps.Select(s => new { s.T, s.Khoi, s.S, s.Auto, who = s.Ids.Contains(Me) ? "Bạn" : s.Who })
            };
        }).OrderByDescending(x => x.mine).ThenByDescending(x => x.Bad).ThenBy(x => x.day ?? DateOnly.MaxValue).ToList();
        return Ok(new { rows, so = await Numbers(c), chiDuAn = await ProjectSpend(), xong = await Closed(c, xem) });
    }

    /// <summary>Số liệu 6 khối (phần không có sẵn ở giao diện).</summary>
    private async Task<object> Numbers(DongViec.Ctx c)
    {
        var today = c.N.Today; var me = c.N.EmpByUser.GetValueOrDefault(Me);
        var open = c.N.Open.Where(t => ViecController.Open.Contains(t.Status ?? "Chưa bắt đầu") && !c.N.Containers.Contains(t.Id)).ToList();
        var mine = open.Where(t => t.AssigneeUserId == Me).ToList();
        var managed = c.N.Depts.Where(d => d.ManagerUserId == Me || d.DeputyUserId == Me).Select(d => d.Id).ToHashSet();
        var team = c.SeeAll(Me) ? open.Where(t => t.AssigneeUserId != null).ToList() : managed.Count == 0 ? null
            : open.Where(t => t.AssigneeUserId is { } u && c.N.EmpByUser.TryGetValue(u, out var e) && e.DepartmentId is { } d && managed.Contains(d)).ToList();
        // quỹ được xem: cùng quy tắc trang Sổ quỹ
        var canAll = c.N.ApproveAll.Contains(Me) || Uc.Can("luong");
        var funds = c.Funds.Where(f => canAll || f.KeeperUserId == Me || (f.DepartmentId is { } d && (managed.Contains(d) || d == me?.DepartmentId))).ToList();
        var fids = funds.Select(f => f.Id).ToHashSet();
        var pay = c.Unpaid.Where(r => r.Type != "Nhập quỹ" && DongViec.FundOf(c, r) is { } f && fids.Contains(f.Id)).ToList();
        var debt = me is null ? 0 : (await QuyController.Debts(Db)).Where(d => d.EmployeeId == me.Id).Sum(d => d.Left);
        var wk = DateTime.UtcNow.AddDays(-7);
        var decided = (await Db.Requests.AsNoTracking().Where(r => r.DecidedAt >= wk && (r.Status == "Đã duyệt" || r.Status == "Từ chối")).Select(r => new { r.Status, r.EmployeeId, r.ApproverUserId }).ToListAsync())
            .Where(r => c.SeeAll(Me) || r.ApproverUserId == Me || r.EmployeeId == me?.Id).ToList();
        var a = VnTime.ToUtc(today.ToDateTime(TimeOnly.MinValue)); var b = a.AddDays(7);
        var mts = await Db.Meetings.AsNoTracking().Where(m => m.StartAt < b && (m.StartAt >= a || m.EndAt >= a) && m.Status == "Đã lên lịch").OrderBy(m => m.StartAt).ToListAsync();
        return new
        {
            viec = new { mo = mine.Count, tre = mine.Count(t => t.Due < today), doi = team?.Count, doiTre = team?.Count(t => t.Due < today) },
            tien = funds.Count == 0 ? null : new { ton = funds.Sum(f => c.Balance.GetValueOrDefault(f.Id)), choChi = pay.Sum(r => r.Amount ?? 0), n = pay.Count, ten = funds.Count == 1 ? funds[0].Name : $"{funds.Count} quỹ" },
            ung = debt, duyet = new { ok = decided.Count(r => r.Status == "Đã duyệt"), khong = decided.Count(r => r.Status == "Từ chối") },
            lich = mts.Select(m => new { m.Id, m.Kind, m.Title, m.StartAt, m.EndAt, m.Place, today = m.StartAt < a.AddDays(1), toi = me is not null && ("," + (m.AttendeeIds ?? "").Replace(" ", "") + ",").Contains("," + me.Id + ",") })
        };
    }

    /// <summary>Tiền chi qua đề xuất theo từng dự án (chỉ số tổng, không nêu người).</summary>
    private async Task<object> ProjectSpend()
    {
        if (!Uc.Can("du-an")) return Array.Empty<object>();
        var rs = await Db.Requests.AsNoTracking().Where(r => r.ProjectId != null && r.Amount > 0 && r.Type != "Nhập quỹ" && r.Status == "Đã duyệt").Select(r => new { r.ProjectId, r.Amount, r.PaidAt }).ToListAsync();
        return rs.Where(r => Uc.InScope(r.ProjectId!)).GroupBy(r => r.ProjectId!).Select(g => new { id = g.Key, chi = g.Where(r => r.PaidAt != null).Sum(r => r.Amount), cho = g.Where(r => r.PaidAt == null).Sum(r => r.Amount), n = g.Count() }).OrderByDescending(x => x.chi + x.cho).ToList();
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
        var f = DongViec.All(c).FirstOrDefault(x => x.Id == b.Id && DongViec.Sees(c, x, Me));
        if (f is null) return Error(404, "Việc này đã sang bước khác. Tải lại trang.");
        if (f.Cur.Ids.Contains(Me)) return Error(400, "Việc này đang chờ chính bạn.");
        var to = f.Cur.Ids.Where(u => u != Me && !c.Off.Contains(u)).Take(5).ToList(); if (to.Count == 0) return Error(400, "Chưa có người giữ việc này để nhắc.");
        var text = DongViec.Nudge(f); var from = DayStart;
        if (await Db.Reminders.AnyAsync(r => r.FromUserId == Me && r.CreatedAt >= from && r.Text == text)) return Error(409, "Hôm nay bạn đã nhắc việc này.");
        var now = DateTime.UtcNow;
        var rows = to.Select(u => new Reminder { Id = "nh-" + Guid.NewGuid().ToString("N")[..16], ToUserId = u, FromUserId = Me, FromName = Uc.User.Name, Text = text, Url = "/#trang-chu", SendAt = now, CreatedAt = now, SentAt = now, UpdatedAt = now, UpdatedBy = Uc.User.Username }).ToList();
        Db.Reminders.AddRange(rows); Uc.Log("Gửi nhắc việc", "Văn phòng", $"{string.Join(", ", to.Select(c.Name))}: {(text.Length > 80 ? text[..80] : text)}");
        await Db.SaveChangesAsync();
        foreach (var r in rows) await NhacViec.Push(Db, r, _log);
        return Ok(new { ok = true, to = to.Select(c.Name) });
    }
}
