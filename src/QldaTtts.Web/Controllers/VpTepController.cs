using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Data;
using QldaTtts.Web.Services;

namespace QldaTtts.Web.Controllers;

/// <summary>
/// Bản 1.10.12: tệp đính kèm của lịch họp, thông báo, đề xuất ở phân hệ Văn phòng (chủ yếu tệp chuyển từ e-work cũ).
/// Lưu ở Attachments với Collection "vp-lich-hop", "vp-thong-bao", "vp-de-xuat"; không gửi kèm /api/data.
/// Lịch họp, thông báo: mọi tài khoản xem được (như nội dung). Đề xuất: người gửi, người xem mọi đề xuất (de-xuat), trưởng phòng của người gửi.
/// </summary>
[Authorize, Route("api/vp/tep")]
public class VpTepController : ApiControllerBase
{
    public static readonly string[] Cols = { "vp-lich-hop", "vp-thong-bao", "vp-de-xuat" };
    private readonly FileStore _store;
    public VpTepController(AppDbContext db, UserContext uc, FileStore store) : base(db, uc) { _store = store; }
    public const int MaxReqFiles = 10;

    /// <summary>Các mã bản ghi người dùng hiện tại được xem tệp (null = mọi bản ghi của loại đó).</summary>
    public static async Task<HashSet<string>?> Visible(AppDbContext db, UserContext uc, string col, IEnumerable<string> ids)
    {
        if (col != "vp-de-xuat" || uc.Can("de-xuat") || uc.IsAdmin) return null;
        var me = await db.Employees.AsNoTracking().Where(e => e.UserId == uc.User!.Id).Select(e => e.Id).FirstOrDefaultAsync();
        var depts = await db.Departments.AsNoTracking().Where(d => (d.ManagerUserId == uc.User!.Id || d.DeputyUserId == uc.User!.Id)).Select(d => d.Id).ToListAsync();
        var l = ids.ToList();
        var reqs = await db.Requests.AsNoTracking().Where(r => l.Contains(r.Id)).Select(r => new { r.Id, r.EmployeeId }).ToListAsync();
        var empDept = await db.Employees.AsNoTracking().Where(e => e.DepartmentId != null && depts.Contains(e.DepartmentId)).Select(e => e.Id).ToListAsync();
        return reqs.Where(r => r.EmployeeId == me || empDept.Contains(r.EmployeeId)).Select(r => r.Id).ToHashSet();
    }

    /// <summary>Số tệp theo bản ghi (để hiện nút "n tệp" trong danh sách).</summary>
    [HttpGet("{col}/dem")]
    public async Task<IActionResult> Count(string col)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        if (!Cols.Contains(col)) return Error(400, "Dữ liệu không hợp lệ.");
        var g = (await Db.Attachments.AsNoTracking().Where(a => a.Collection == col && a.DeletedAt == null).Select(a => a.RecordId).ToListAsync())
            .GroupBy(x => x).ToDictionary(x => x.Key, x => x.Count());
        var vis = await Visible(Db, Uc, col, g.Keys);
        return Ok(vis is null ? g : g.Where(x => vis.Contains(x.Key)).ToDictionary(x => x.Key, x => x.Value));
    }

    [HttpGet("{col}/{id}")]
    public async Task<IActionResult> List(string col, string id)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        if (!Cols.Contains(col) || !ValidId(id)) return Error(400, "Dữ liệu không hợp lệ.");
        var vis = await Visible(Db, Uc, col, new[] { id }); if (vis is not null && !vis.Contains(id)) return Denied();
        var l = await Db.Attachments.AsNoTracking().Where(a => a.Collection == col && a.RecordId == id && a.DeletedAt == null).OrderBy(a => a.UploadedAt).ToListAsync();
        return Ok(l.Select(a => new { id = a.Id, fileId = a.FileId, name = a.FileName, type = a.ContentType, size = a.Size, by = a.UploadedBy, at = a.UploadedAt }));
    }

    /// <summary>Bản 1.10.31 (phản ánh 30/11: thanh toán xăng xe cả tháng cần đính kèm bảng tổng hợp): người đề xuất đính tệp vào đề xuất của mình khi còn chờ duyệt.</summary>
    private async Task<(Request? R, IActionResult? Err)> OwnPending(string id)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return (null, NotSignedIn());
        if (!ValidId(id)) return (null, Error(400, "Dữ liệu không hợp lệ."));
        var r = await Db.Requests.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id); if (r is null) return (null, NotFound());
        var me = await Db.Employees.AsNoTracking().Where(e => e.UserId == Uc.User.Id).Select(e => e.Id).FirstOrDefaultAsync();
        if (r.EmployeeId != me || r.Status != "Chờ duyệt") return (null, Denied("Chỉ đính, gỡ tệp ở đề xuất của mình khi chưa duyệt."));
        return (r, null);
    }

    [HttpPost("vp-de-xuat/{id}"), RequestSizeLimit(FileStore.MaxBytes + 1024 * 1024), RequestFormLimits(MultipartBodyLengthLimit = FileStore.MaxBytes + 1024 * 1024)]
    public async Task<IActionResult> AddReqFiles(string id, [FromForm] List<IFormFile> files)
    {
        var (r, err) = await OwnPending(id); if (err is not null) return err;
        if (files is null || files.Count == 0) return Error(400, "Chưa chọn tệp.");
        var have = await Db.Attachments.CountAsync(a => a.Collection == "vp-de-xuat" && a.RecordId == id && a.DeletedAt == null);
        if (have + files.Count > MaxReqFiles) return Error(400, $"Mỗi đề xuất đính tối đa {MaxReqFiles} tệp.");
        foreach (var f in files) if (FileStore.Check(f) is { } bad) return Error(415, $"{f.FileName}: {bad}");
        var added = new List<object>();
        foreach (var f in files)
        {
            var sf = await _store.SaveAsync(f, Uc.User!.Username); Db.Files.Add(sf);
            var t = new Attachment { Id = "att-" + Guid.NewGuid().ToString("N")[..20], Collection = "vp-de-xuat", RecordId = id, Kind = r!.Type, FileId = sf.Id, FileName = sf.FileName,
                ContentType = sf.ContentType, Size = sf.Size, UploadedBy = Uc.User.Name, UploadedAt = DateTime.UtcNow };
            Db.Attachments.Add(t); added.Add(new { id = t.Id, fileId = t.FileId, name = t.FileName, type = t.ContentType, size = t.Size, by = t.UploadedBy, at = t.UploadedAt });
        }
        Uc.Log("Đính tệp đề xuất", "Đề xuất", $"{r!.Code} {r.Type} ({files.Count} tệp)", "requests", id);
        await Db.SaveChangesAsync(); return Ok(added);
    }

    [HttpDelete("vp-de-xuat/{id}/{aid}")]
    public async Task<IActionResult> DelReqFile(string id, string aid)
    {
        var (r, err) = await OwnPending(id); if (err is not null) return err;
        var t = await Db.Attachments.FirstOrDefaultAsync(a => a.Id == aid && a.Collection == "vp-de-xuat" && a.RecordId == id && a.DeletedAt == null); if (t is null) return NotFound();
        t.DeletedAt = DateTime.UtcNow; t.DeletedBy = Uc.User!.Name;
        Uc.Log("Gỡ tệp đề xuất", "Đề xuất", $"{r!.Code}: {t.FileName}", "requests", id);
        await Db.SaveChangesAsync(); return Ok(new { ok = true });
    }
}
