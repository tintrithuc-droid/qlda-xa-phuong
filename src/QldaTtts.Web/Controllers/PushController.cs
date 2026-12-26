using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QldaTtts.Web.Data;
using QldaTtts.Web.Services;

namespace QldaTtts.Web.Controllers;

/// <summary>Bản 1.10.30: đăng ký nhận thông báo đẩy (nhắc nhận nhiệm vụ buổi sáng) trên từng thiết bị.</summary>
[Authorize, Route("api/push")]
public class PushController : ApiControllerBase
{
    private readonly ILogger<PushController> _log;
    public PushController(AppDbContext db, UserContext uc, ILogger<PushController> log) : base(db, uc) { _log = log; }

    public class SubIn { public string? Endpoint { get; set; } public KeysIn? Keys { get; set; } }
    public class KeysIn { public string? P256dh { get; set; } public string? Auth { get; set; } }

    [HttpGet("key")]
    public async Task<IActionResult> Key()
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        return Ok(new { key = WebPush.PublicKey(Db) });
    }

    /// <summary>Thiết bị này đã đăng ký chưa (giao diện hỏi bằng địa chỉ nhận của trình duyệt).</summary>
    [HttpGet("sub")]
    public async Task<IActionResult> Mine([FromQuery] string? endpoint)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var subs = WebPush.Subs(Db, Uc.User.Id);
        return Ok(new { count = subs.Count, here = endpoint != null && subs.Any(s => s.Endpoint == endpoint) });
    }

    [HttpPost("sub")]
    public async Task<IActionResult> Add([FromBody] SubIn v)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        if (!WebPush.ValidEndpoint(v.Endpoint) || v.Keys?.P256dh is not { Length: > 0 and < 200 } p || v.Keys.Auth is not { Length: > 0 and < 100 } a)
            return Error(400, "Thông tin đăng ký thông báo không hợp lệ.");
        try { if (WebPush.UnB64(p).Length != 65 || WebPush.UnB64(a).Length < 16) return Error(400, "Thông tin đăng ký thông báo không hợp lệ."); }
        catch { return Error(400, "Thông tin đăng ký thông báo không hợp lệ."); }
        var subs = WebPush.Subs(Db, Uc.User.Id).Where(s => s.Endpoint != v.Endpoint).ToList();
        var agent = Request.Headers.UserAgent.ToString();
        subs.Add(new WebPush.Sub(v.Endpoint!, p, a, DateTime.UtcNow, agent.Length > 200 ? agent[..200] : agent));
        if (subs.Count > WebPush.MaxPerUser) subs = subs.OrderByDescending(s => s.At).Take(WebPush.MaxPerUser).ToList();
        WebPush.SaveSubs(Db, Uc.User.Id, subs);
        Uc.Log("Bật nhắc trên thiết bị", "Văn phòng", $"{subs.Count} thiết bị");
        await Db.SaveChangesAsync();
        return Ok(new { ok = true, count = subs.Count });
    }

    [HttpDelete("sub")]
    public async Task<IActionResult> Remove([FromQuery] string? endpoint)
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var subs = WebPush.Subs(Db, Uc.User.Id);
        var keep = endpoint is null ? new() : subs.Where(s => s.Endpoint != endpoint).ToList();
        WebPush.SaveSubs(Db, Uc.User.Id, keep);
        Uc.Log("Tắt nhắc trên thiết bị", "Văn phòng", $"còn {keep.Count} thiết bị");
        await Db.SaveChangesAsync();
        return Ok(new { ok = true, count = keep.Count });
    }

    /// <summary>Gửi thử một thông báo đến các thiết bị của chính mình.</summary>
    [HttpPost("test")]
    public async Task<IActionResult> Test()
    {
        await Uc.LoadAsync(); if (Uc.User is null) return NotSignedIn();
        var n = await WebPush.SendUser(Db, Uc.User.Id, new { title = "e-work", body = "Đã bật nhắc trên thiết bị này. Mỗi sáng ngày làm việc, nếu chưa nhận nhiệm vụ bạn sẽ được nhắc.", url = "/#van-phong", tag = "thu" }, _log);
        return Ok(new { sent = n });
    }
}
