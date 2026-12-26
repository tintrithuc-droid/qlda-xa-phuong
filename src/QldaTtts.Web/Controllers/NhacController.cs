using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Data;
using QldaTtts.Web.Services;

namespace QldaTtts.Web.Controllers;

/// <summary>Bản 1.10.32 (anh Trí 01/12/2026): "Nhắc nhở của tôi": danh sách việc cần làm của từng người, tin nhắn nhắc việc (gửi ngay hoặc hẹn giờ), tùy chọn nhận nhắc.</summary>
[Authorize, Route("api/nhac")]
public class NhacController : ApiControllerBase
{
    private readonly ILogger<NhacController> _log;
    public NhacController(AppDbContext db, UserContext uc, ILogger<NhacController> log) : base(db, uc) { _log = log; }

    private string Me => Uc.User!.Id;
    private bool ApproveAll => Uc.IsAdmin || (Uc.Group?.Perms.TryGetValue("de-xuat:duyet", out var v) == true && v == "1");

    /// <summary>Người tôi được nhắc: Ban giám đốc, quản trị nhắc mọi người; trưởng phòng, người cùng phụ trách nhắc người trong phòng;
    /// trưởng phòng dự án nhắc thêm cán bộ phụ trách dự án; ai cũng nhắc được người mình đã giao việc.</summary>
    private async Task<HashSet<string>> Allowed()
    {
        var locked = await StaffFilter.LockedUsers(Db);
        var emps = (await Db.Employees.AsNoTracking().Where(e => e.UserId != null).ToListAsync()).Where(e => StaffFilter.Working(e, locked)).ToList();
        if (ApproveAll) return emps.Select(e => e.UserId!).Where(u => u != Me).ToHashSet();
        var mine = (await Db.Departments.AsNoTracking().Where(d => d.ManagerUserId == Me || d.DeputyUserId == Me).Select(d => d.Id).ToListAsync()).ToHashSet();
        var res = emps.Where(e => e.DepartmentId != null && mine.Contains(e.DepartmentId)).Select(e => e.UserId!).ToHashSet();
        var given = await Db.Tasks.AsNoTracking().Where(t => t.AssignedByUserId == Me && t.AssigneeUserId != null && t.Status != "Đã hủy" && t.Status != "Hoàn thành").Select(t => t.AssigneeUserId!).Distinct().ToListAsync();
        var working = emps.Select(e => e.UserId!).ToHashSet();
        res.UnionWith(given.Where(working.Contains));
        if ((await NhacViec.ProjectHeads(Db, VpSettings.Load(Db))).Contains(Me))
            res.UnionWith((await Db.Projects.AsNoTracking().Where(p => p.ManagerUserId != null).Select(p => p.ManagerUserId!).ToListAsync()).Where(working.Contains));
        res.Remove(Me);
        return res;
    }

    [HttpGet]
    public async Task<IActionResult> Get()
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var c = await NhacViec.Load(Db, DateOnly.FromDateTime(VnTime.Now));
        var items = await NhacViec.For(Db, c, Me);
        var since = DateTime.UtcNow.AddDays(-30);
        var msgs = await Db.Reminders.AsNoTracking().Where(r => r.ToUserId == Me && r.SentAt != null && (r.SentAt >= since || r.ReadAt == null)).OrderByDescending(r => r.SentAt).Take(50).ToListAsync();
        var sent = await Db.Reminders.AsNoTracking().Where(r => r.FromUserId == Me && (r.SentAt == null || r.SentAt >= since)).OrderByDescending(r => r.SendAt).Take(50).ToListAsync();
        var allowed = await Allowed();
        var off = NhacViec.OffSlots(Db, Me);
        var heads = await NhacViec.ProjectHeads(Db, c.Vs);
        return Ok(new
        {
            items,
            messages = msgs.Select(r => new { r.Id, r.FromName, r.Text, r.Url, r.SentAt, r.ReadAt }),
            unread = msgs.Count(r => r.ReadAt == null),
            sent = sent.Select(r => new { r.Id, to = c.Names.GetValueOrDefault(r.ToUserId) ?? "", r.Text, r.SendAt, r.SentAt, r.ReadAt }),
            canSend = allowed.Count > 0,
            people = allowed.Select(u => new { id = u, name = c.Names.GetValueOrDefault(u) ?? u, dept = c.EmpByUser.TryGetValue(u, out var e) && e.DepartmentId != null ? c.Depts.FirstOrDefault(d => d.Id == e.DepartmentId)?.Name : null, head = heads.Contains(u) }).OrderBy(x => x.name),
            off = off.ToArray(),
            times = new { sang = c.Vs.RemindAt, chieu = c.Vs.NhacChieu }
        });
    }

    public class SendIn { public List<string>? To { get; set; } public string? Text { get; set; } public string? Url { get; set; } public string? SendAt { get; set; } }

    /// <summary>Gửi tin nhắc cho một hoặc nhiều người; SendAt (giờ Việt Nam, yyyy-MM-ddTHH:mm) trống hoặc đã qua thì gửi ngay.</summary>
    [HttpPost]
    public async Task<IActionResult> Send([FromBody] SendIn v)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var text = (v.Text ?? "").Trim();
        if (text.Length == 0) return Error(400, "Nhập nội dung nhắc.");
        if (text.Length > 1000) return Error(400, "Nội dung nhắc tối đa 1000 ký tự.");
        var to = (v.To ?? new()).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().ToList();
        if (to.Count == 0) return Error(400, "Chọn người nhận.");
        if (to.Count > 50) return Error(400, "Mỗi lần gửi tối đa 50 người.");
        var allowed = await Allowed();
        if (to.Any(u => !allowed.Contains(u))) return Denied("Bạn chỉ nhắc được người trong phòng mình phụ trách hoặc người bạn đã giao việc.");
        var url = (v.Url ?? "").Trim();
        if (url.Length > 0 && !System.Text.RegularExpressions.Regex.IsMatch(url, @"^/#[A-Za-z0-9\-_/|.:%]{1,200}$")) url = "";
        var now = DateTime.UtcNow; var at = now;
        if (!string.IsNullOrWhiteSpace(v.SendAt))
        {
            if (!DateTime.TryParseExact(v.SendAt.Trim(), new[] { "yyyy-MM-ddTHH:mm", "yyyy-MM-ddTHH:mm:ss" }, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var local))
                return Error(400, "Giờ hẹn gửi không hợp lệ.");
            at = VnTime.ToUtc(local);
            if (at > now.AddDays(60)) return Error(400, "Chỉ hẹn gửi trong vòng 60 ngày.");
            if (at < now) at = now;
        }
        var rows = to.Select(u => new Reminder
        {
            Id = "nh-" + Guid.NewGuid().ToString("N")[..16], ToUserId = u, FromUserId = Me, FromName = Uc.User.Name, Text = text, Url = url.Length > 0 ? url : null,
            SendAt = at, CreatedAt = now, SentAt = at <= now.AddSeconds(30) ? now : null, UpdatedAt = now, UpdatedBy = Uc.User.Username
        }).ToList();
        Db.Reminders.AddRange(rows);
        var names = await Db.Users.AsNoTracking().Where(x => to.Contains(x.Id)).Select(x => x.Name).ToListAsync();
        Uc.Log(rows[0].SentAt is null ? "Hẹn gửi nhắc việc" : "Gửi nhắc việc", "Văn phòng", $"{string.Join(", ", names)}{(rows[0].SentAt is null ? " lúc " + VnTime.ToVn(at).ToString("HH:mm dd/MM") : "")}");
        await Db.SaveChangesAsync();
        int devices = 0;
        foreach (var r in rows.Where(r => r.SentAt != null)) devices += await NhacViec.Push(Db, r, _log);
        return Ok(new { ok = true, count = rows.Count, scheduled = rows[0].SentAt is null, devices });
    }

    [HttpPost("{id}/doc")]
    public async Task<IActionResult> Read(string id)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var r = await Db.Reminders.FirstOrDefaultAsync(x => x.Id == id && x.ToUserId == Me);
        if (r is null) return Error(404, "Không tìm thấy tin nhắc.");
        if (r.ReadAt is null) { r.ReadAt = DateTime.UtcNow; await Db.SaveChangesAsync(); }
        return Ok(new { ok = true });
    }

    /// <summary>Hủy tin hẹn giờ chưa gửi (người gửi).</summary>
    [HttpDelete("{id}")]
    public async Task<IActionResult> Cancel(string id)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var r = await Db.Reminders.FirstOrDefaultAsync(x => x.Id == id && x.FromUserId == Me);
        if (r is null) return Error(404, "Không tìm thấy tin nhắc.");
        if (r.SentAt is not null) return Error(409, "Tin đã gửi, không hủy được.");
        Db.Reminders.Remove(r);
        Uc.Log("Hủy nhắc việc hẹn giờ", "Văn phòng", r.Text.Length > 80 ? r.Text[..80] : r.Text);
        await Db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    public class OffIn { public List<string>? Off { get; set; } }

    /// <summary>Tắt, bật bản tin buổi sáng (phần việc), nhắc cuối ngày cho chính mình. Nhắc nhận nhiệm vụ luôn gửi.</summary>
    [HttpPut("tuy-chon")]
    public async Task<IActionResult> Prefs([FromBody] OffIn v)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var off = (v.Off ?? new()).Where(x => x is NhacViec.SlotMorning or NhacViec.SlotAfternoon).Distinct().ToList();
        var key = NhacViec.OffKey(Me);
        var row = await Db.Settings.FirstOrDefaultAsync(x => x.Key == key);
        if (off.Count == 0) { if (row is not null) Db.Settings.Remove(row); }
        else { if (row is null) Db.Settings.Add(row = new AppSetting { Key = key }); row.Value = string.Join(",", off); row.UpdatedAt = DateTime.UtcNow; row.UpdatedBy = Uc.User.Username; }
        await Db.SaveChangesAsync();
        return Ok(new { ok = true, off });
    }
}
