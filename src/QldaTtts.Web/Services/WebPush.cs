using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Data;

namespace QldaTtts.Web.Services;

/// <summary>Bản 1.10.30 (anh Trí 30/11): gửi thông báo đẩy (Web Push, chuẩn RFC 8030/8291/8292) đến điện thoại, máy tính
/// đã bấm "Bật nhắc trên thiết bị này", kể cả khi không mở ứng dụng. Khóa VAPID tự tạo lần đầu, lưu ở bảng Settings;
/// đăng ký của từng người lưu ở Settings khóa "push:&lt;mã tài khoản&gt;" (không cần thêm bảng).</summary>
public static class WebPush
{
    public record Sub(string Endpoint, string P256dh, string Auth, DateTime At, string? Agent);
    private record Vapid(string Pub, string Priv);
    private const string VapidKey = "webpush-vapid";
    public const int MaxPerUser = 6;
    private static readonly JsonSerializerOptions Opts = new(JsonSerializerDefaults.Web);
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20) };

    /// <summary>Chỉ dùng khi kiểm thử (biến môi trường QLDA_WEBPUSH_LOCAL=1): cho địa chỉ nhận http://127.0.0.1.</summary>
    private static readonly bool TestLocal = Environment.GetEnvironmentVariable("QLDA_WEBPUSH_LOCAL") == "1";

    public static string SubKey(string userId) => userId.Length <= 59 ? "push:" + userId : "push:#" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(userId)))[..40];

    public static string PublicKey(AppDbContext db) => Keys(db).Pub;

    private static Vapid Keys(AppDbContext db)
    {
        var row = db.Settings.FirstOrDefault(x => x.Key == VapidKey);
        if (row?.Value is { Length: > 0 } v) { try { var k = JsonSerializer.Deserialize<Vapid>(v, Opts); if (k is not null) return k; } catch { } }
        using var ec = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var p = ec.ExportParameters(true);
        var key = new Vapid(B64(Point(p.Q)), B64(p.D!));
        var json = JsonSerializer.Serialize(key, Opts);
        if (row is null) db.Settings.Add(new AppSetting { Key = VapidKey, Value = json, UpdatedAt = DateTime.UtcNow, UpdatedBy = "he-thong" });
        else { row.Value = json; row.UpdatedAt = DateTime.UtcNow; }
        db.SaveChanges();
        return key;
    }

    public static List<Sub> Subs(AppDbContext db, string userId)
    {
        var v = db.Settings.AsNoTracking().FirstOrDefault(x => x.Key == SubKey(userId))?.Value;
        if (string.IsNullOrEmpty(v)) return new();
        try { return JsonSerializer.Deserialize<List<Sub>>(v, Opts) ?? new(); } catch { return new(); }
    }

    public static void SaveSubs(AppDbContext db, string userId, List<Sub> subs)
    {
        var key = SubKey(userId);
        var row = db.Settings.FirstOrDefault(x => x.Key == key);
        if (subs.Count == 0) { if (row is not null) db.Settings.Remove(row); return; }
        var json = JsonSerializer.Serialize(subs, Opts);
        if (row is null) db.Settings.Add(new AppSetting { Key = key, Value = json, UpdatedAt = DateTime.UtcNow, UpdatedBy = userId });
        else { row.Value = json; row.UpdatedAt = DateTime.UtcNow; }
    }

    /// <summary>Kiểm tra địa chỉ nhận do trình duyệt cấp: chỉ https, không trỏ vào máy nội bộ.</summary>
    public static bool ValidEndpoint(string? ep) =>
        (TestLocal && ep is not null && ep.StartsWith("http://127.0.0.1:")) ||
        Uri.TryCreate(ep, UriKind.Absolute, out var u) && u.Scheme == "https" && ep!.Length <= 1000
        && !u.IsLoopback && u.HostNameType == UriHostNameType.Dns && !u.Host.EndsWith(".local", StringComparison.OrdinalIgnoreCase) && !u.Host.Contains("localhost");

    /// <summary>Gửi tới mọi thiết bị của một người. Trả về số thiết bị nhận; địa chỉ đã hết hạn (404/410) thì tự xóa.</summary>
    public static async Task<int> SendUser(AppDbContext db, string userId, object payload, ILogger? log = null, CancellationToken ct = default)
    {
        var subs = Subs(db, userId); if (subs.Count == 0) return 0;
        var keys = Keys(db); var body = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload, Opts));
        int ok = 0; var keep = new List<Sub>();
        foreach (var s in subs)
        {
            try
            {
                var code = await Send(s, body, keys, ct);
                if (code is HttpStatusCode.NotFound or HttpStatusCode.Gone) continue;
                keep.Add(s); if ((int)code is >= 200 and < 300) ok++;
                else log?.LogWarning("Gửi thông báo đẩy bị từ chối {Code} ({Host})", (int)code, new Uri(s.Endpoint).Host);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                keep.Add(s); log?.LogWarning(ex, "Không gửi được thông báo đẩy ({Host})", new Uri(s.Endpoint).Host);
            }
        }
        if (keep.Count != subs.Count) { SaveSubs(db, userId, keep); await db.SaveChangesAsync(ct); }
        return ok;
    }

    private static async Task<HttpStatusCode> Send(Sub s, byte[] payload, Vapid keys, CancellationToken ct)
    {
        var uaPub = UnB64(s.P256dh); var auth = UnB64(s.Auth);
        var content = Encrypt(payload, uaPub, auth);
        var ep = new Uri(s.Endpoint);
        using var req = new HttpRequestMessage(HttpMethod.Post, ep) { Content = new ByteArrayContent(content) };
        req.Content.Headers.ContentType = new("application/octet-stream");
        req.Content.Headers.ContentEncoding.Add("aes128gcm");
        req.Headers.TryAddWithoutValidation("TTL", "14400"); // 4 giờ: điện thoại tắt mạng lúc gửi thì bật lên vẫn nhận nếu còn trong buổi sáng
        req.Headers.TryAddWithoutValidation("Urgency", "high");
        req.Headers.TryAddWithoutValidation("Authorization", $"vapid t={Jwt(ep, keys)}, k={keys.Pub}");
        using var res = await Http.SendAsync(req, ct);
        return res.StatusCode;
    }

    /// <summary>Mã hóa nội dung theo RFC 8291 (aes128gcm, một bản ghi).</summary>
    public static byte[] Encrypt(byte[] plain, byte[] uaPub, byte[] authSecret)
    {
        using var asKey = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        using var ua = ECDiffieHellman.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = new ECPoint { X = uaPub[1..33], Y = uaPub[33..65] } });
        var asPub = Point(asKey.ExportParameters(false).Q);
        var shared = asKey.DeriveRawSecretAgreement(ua.PublicKey);
        var keyInfo = Concat(Encoding.ASCII.GetBytes("WebPush: info\0"), uaPub, asPub);
        var ikm = HKDF.DeriveKey(HashAlgorithmName.SHA256, shared, 32, authSecret, keyInfo);
        var salt = RandomNumberGenerator.GetBytes(16);
        var cek = HKDF.DeriveKey(HashAlgorithmName.SHA256, ikm, 16, salt, Encoding.ASCII.GetBytes("Content-Encoding: aes128gcm\0"));
        var nonce = HKDF.DeriveKey(HashAlgorithmName.SHA256, ikm, 12, salt, Encoding.ASCII.GetBytes("Content-Encoding: nonce\0"));
        var data = Concat(plain, new byte[] { 2 });
        var cipher = new byte[data.Length]; var tag = new byte[16];
        using (var gcm = new AesGcm(cek, 16)) gcm.Encrypt(nonce, data, cipher, tag);
        var rs = new byte[] { 0, 0, 0x10, 0 }; // 4096
        return Concat(salt, rs, new byte[] { 65 }, asPub, cipher, tag);
    }

    private static string Jwt(Uri ep, Vapid keys)
    {
        var head = B64(Encoding.UTF8.GetBytes("{\"typ\":\"JWT\",\"alg\":\"ES256\"}"));
        var exp = DateTimeOffset.UtcNow.AddHours(12).ToUnixTimeSeconds();
        var claims = B64(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { aud = ep.GetLeftPart(UriPartial.Authority), exp, sub = "mailto:quantri@e-work.vn" })));
        var pub = UnB64(keys.Pub);
        using var ec = ECDsa.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, D = UnB64(keys.Priv), Q = new ECPoint { X = pub[1..33], Y = pub[33..65] } });
        var sig = ec.SignData(Encoding.ASCII.GetBytes(head + "." + claims), HashAlgorithmName.SHA256, DSASignatureFormat.IeeeP1363FixedFieldConcatenation);
        return head + "." + claims + "." + B64(sig);
    }

    private static byte[] Point(ECPoint q) => Concat(new byte[] { 4 }, q.X!, q.Y!);
    private static byte[] Concat(params byte[][] xs) { var r = new byte[xs.Sum(x => x.Length)]; int o = 0; foreach (var x in xs) { x.CopyTo(r, o); o += x.Length; } return r; }
    public static string B64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    public static byte[] UnB64(string s) { s = s.Replace('-', '+').Replace('_', '/'); return Convert.FromBase64String(s.PadRight(s.Length + (4 - s.Length % 4) % 4, '=')); }
}

/// <summary>Bản 1.10.30: ai cần nhắc nhận nhiệm vụ hôm nay (dùng chung cho khung nhắc trên trang và thông báo đẩy buổi sáng).
/// Chỉ ngày làm việc; bỏ người không chấm công, đã nghỉ việc, đã nhận, có phiếu nghỉ/công tác đã duyệt phủ cả ngày.</summary>
public static class VpRemind
{
    public static async Task<bool> Needs(AppDbContext db, Employee me, DateOnly today, VpSettings vs)
    {
        if (!vs.InOnly || !me.Attendance || VnTime.WorkValue(today, vs) <= 0) return false;
        if (me.EndDate is { } end && end < today || me.Status == "Nghỉ việc") return false;
        if (me.StartDate is { } st && st > today) return false;
        if (await db.Attendances.AnyAsync(x => x.EmployeeId == me.Id && x.Date == today && x.InAt != null)) return false;
        var dU = VnTime.ToUtc(today.ToDateTime(TimeOnly.MinValue)); var dU2 = VnTime.ToUtc(today.AddDays(1).ToDateTime(TimeOnly.MinValue));
        var (am, pm) = VnTime.Sessions(today, vs);
        var rs = (await db.Requests.AsNoTracking().Where(x => x.EmployeeId == me.Id && x.Status == "Đã duyệt" && x.Type != "Tăng ca" && x.FromAt != null && x.FromAt < dU2).ToListAsync())
            .Where(x => (x.ToAt ?? x.FromAt) >= dU).ToList();
        return !rs.Any(x => (!am || VnTime.Covers(x, today, true, vs)) && (!pm || VnTime.Covers(x, today, false, vs)));
    }

    public const string SentKey = "nhac-nhan-nhiem-vu";

    /// <summary>Gửi thông báo đẩy buổi sáng một lần mỗi ngày làm việc, từ giờ nhắc đến hết buổi sáng. Trả về (số người, số thiết bị) hoặc null khi chưa đến lượt.</summary>
    public static async Task<(int People, int Devices)?> MorningTick(AppDbContext db, DateTime now, ILogger? log = null, CancellationToken ct = default)
    {
        var vs = VpSettings.Load(db);
        var today = DateOnly.FromDateTime(now);
        if (!vs.InOnly || VnTime.WorkValue(today, vs) <= 0 || !TimeSpan.TryParse(vs.RemindAt, out var ra)) return null;
        if (now.TimeOfDay < ra || now.TimeOfDay > ra.Add(TimeSpan.FromHours(3))) return null;
        var row = await db.Settings.FirstOrDefaultAsync(x => x.Key == SentKey, ct);
        var day = today.ToString("yyyy-MM-dd");
        if (row?.Value == day) return null;
        if (row is null) db.Settings.Add(row = new AppSetting { Key = SentKey });
        row.Value = day; row.UpdatedAt = DateTime.UtcNow; row.UpdatedBy = "he-thong";
        await db.SaveChangesAsync(ct); // đánh dấu trước: lỗi giữa chừng cũng không gửi trùng

        var withPush = (await db.Settings.AsNoTracking().Where(x => x.Key.StartsWith("push:")).Select(x => x.Key).ToListAsync(ct)).ToHashSet();
        if (withPush.Count == 0) return (0, 0);
        var locked = await StaffFilter.LockedUsers(db);
        var emps = await db.Employees.AsNoTracking().Where(e => e.UserId != null && e.Attendance).ToListAsync(ct);
        int people = 0, devices = 0;
        var w = vs.Word.ToLower();
        foreach (var e in emps.Where(e => withPush.Contains(WebPush.SubKey(e.UserId!)) && StaffFilter.Working(e, locked, today)))
        {
            if (!await Needs(db, e, today, vs)) continue;
            var n = await WebPush.SendUser(db, e.UserId!, new
            {
                title = vs.Word,
                body = $"Chào buổi sáng! Hôm nay bạn chưa {w}. Bấm để {w} trước {vs.CheckIn}.",
                url = "/#van-phong", tag = "nhac-" + day
            }, log, ct);
            if (n > 0) { people++; devices += n; }
        }
        return (people, devices);
    }
}

/// <summary>Bản 1.10.30: tác vụ nền mỗi phút, gửi nhắc nhận nhiệm vụ đúng giờ nhắc (tác vụ bảo trì 15 phút một lần nên không dùng chung).</summary>
public class RemindService : BackgroundService
{
    private readonly IServiceProvider _sp;
    private readonly ILogger<RemindService> _log;
    public RemindService(IServiceProvider sp, ILogger<RemindService> log) { _sp = sp; _log = log; }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        await Task.Delay(TimeSpan.FromSeconds(20), stop).ContinueWith(_ => { });
        while (!stop.IsCancellationRequested)
        {
            try
            {
                var tenancy = _sp.GetRequiredService<TenancyOptions>();
                if (!tenancy.Enabled) { using var scope = _sp.CreateScope(); await Tick(scope, stop); }
                else
                {
                    var reg = _sp.GetRequiredService<TenantRegistry>(); var ops = _sp.GetRequiredService<TenantOps>();
                    foreach (var t in await reg.All())
                    {
                        if (stop.IsCancellationRequested) break;
                        if (t.Status != TenantStatus.Active || reg.StateOf(t.Code).state != TenantRegistry.State.Ready) continue;
                        try { using var scope = ops.ScopeFor(t); await Tick(scope, stop); }
                        catch (Exception ex) when (ex is not OperationCanceledException) { _log.LogError(ex, "Lỗi gửi nhắc nhận nhiệm vụ của xã {Code}", t.Code); }
                    }
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { _log.LogError(ex, "Lỗi gửi nhắc nhận nhiệm vụ"); }
            await Task.Delay(TimeSpan.FromMinutes(1), stop).ContinueWith(_ => { });
        }
    }

    private async Task Tick(IServiceScope scope, CancellationToken ct)
    {
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (!await db.Users.AnyAsync(ct)) return;
        // Bản 1.10.32: bản tin nhắc việc buổi sáng (gộp nhắc nhận nhiệm vụ) và cuối ngày, tin nhắc hẹn giờ
        if (await NhacViec.SlotTick(db, VnTime.Now, _log, ct) is { } r)
        {
            db.Logs.Add(new AuditLog { Id = "log-" + Guid.NewGuid().ToString("N")[..16], Ts = DateTime.UtcNow, Username = "he-thong", Fullname = "Hệ thống", Action = r.Slot == NhacViec.SlotMorning ? "Nhắc nhận nhiệm vụ buổi sáng" : "Nhắc việc cuối ngày", Module = "Hệ thống", Target = $"{r.People} người, {r.Devices} thiết bị" });
            await db.SaveChangesAsync(ct);
            if (r.People > 0) _log.LogInformation("Đã nhắc {P} người ({D} thiết bị)", r.People, r.Devices);
        }
        if (await NhacViec.SendDue(db, _log, ct) is var n && n > 0) _log.LogInformation("Đã gửi {N} tin nhắc việc hẹn giờ", n);
    }
}
