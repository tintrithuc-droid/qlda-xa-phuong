using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using QldaTtts.Web.Controllers;
using QldaTtts.Web.Data;

namespace QldaTtts.Web.Services;

/// <summary>
/// Bản 1.10.53 (anh Trí 29/12/2026: "Còn dự án thì sao", "đảm bảo logic, tính liên kết", "phân rõ ràng"):
/// mỗi gói thầu đi qua 7 cột: Chuẩn bị, Chọn nhà thầu, Thực hiện, Nghiệm thu, Thanh toán, Thanh lý, Xong; xong mọi gói thì tới quyết toán dự án.
/// Bước tính thẳng từ hợp đồng, tiến độ, biên bản nghiệm thu, hồ sơ thanh toán, quyết toán đang có, không nhập thêm. Bước cần người làm thì tự vào "Chờ tôi" của người đó.
/// </summary>
public static partial class DongViec
{
    public static readonly string[] Cols = { "Chuẩn bị", "Chọn nhà thầu", "Thực hiện", "Nghiệm thu", "Thanh toán", "Thanh lý" };

    /// <summary>Dữ liệu dự án dùng để tính bước (cả đơn vị, hoặc một dự án).</summary>
    public class Gd
    {
        public DateOnly Today; public List<Project> Projects = new(); public List<Package> Packages = new(); public bool Settle = true;
        public Dictionary<string, Contract> Ct = new(); public ILookup<string, Addendum> Adds = null!; public ILookup<string, ScheduleItem> Sch = null!; public ILookup<string, Payment> Pays = null!;
        public ILookup<string, Acceptance> Acc = null!; public ILookup<string, Settlement> Sets = null!; public ILookup<string, bool> Work = null!, Direct = null!;
        /// <summary>Hồ sơ đang trình duyệt: tên bước và người xử lý được bước đó.</summary>
        public Dictionary<string, (string Label, string[] Ids)> Wf = new();
    }
    /// <summary>Kết quả tính một gói thầu. Role: ql người phụ trách dự án, kt kế toán, wf người đang duyệt hồ sơ. Need: có việc phải làm ngay, vào "Chờ tôi".</summary>
    public record Pk(int Col, string T, string Role, string Mod, string Act, string ActL, bool Need, string Why, DateOnly? Due = null, DateOnly? Since = null, string? Rec = null, decimal Left = 0);

    private static readonly RegexOptions Rx = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
    private static bool Has(string? s, string p) => Regex.IsMatch(s ?? "", p, Rx);
    /// <summary>Biên bản kết thúc gói (nghiệm thu hoàn thành, bàn giao); nghiệm thu giai đoạn, vận hành thử, từng hạng mục chưa kết thúc gói.</summary>
    private static bool Final(Acceptance a) => Has(a.Kind, "hoàn thành|bàn giao") && !Has(a.Kind, "giai đoạn|vận hành thử|hạng mục|kiểm tra công tác");
    private static bool Pass(Acceptance a) => !Has(a.Result, "^không");
    private static bool Ok(string? status) => string.IsNullOrEmpty(status) || status == "Đã duyệt";
    private static bool Closed(Project p) => Has(p.Status, "đã quyết toán|tạm dừng");
    private static bool Finished(Project p) => Has(p.Status, "hoàn thành|bàn giao|quyết toán");

    public static async Task<Gd> LoadGd(AppDbContext db, DateOnly today, string? pid = null)
    {
        var g = new Gd { Today = today };
        g.Projects = await db.Projects.AsNoTracking().Where(p => pid == null || p.Id == pid).ToListAsync();
        g.Packages = (await db.Packages.AsNoTracking().Where(k => pid == null || k.ProjectId == pid).ToListAsync()).OrderBy(k => k.Code).ToList(); var ks = g.Packages.Select(k => k.Id).ToHashSet();
        foreach (var c in (await db.Contracts.AsNoTracking().Where(c => c.PackageId != null).ToListAsync()).Where(c => ks.Contains(c.PackageId!)).OrderBy(c => c.SignDate ?? DateOnly.MaxValue)) g.Ct.TryAdd(c.PackageId!, c);
        var cs = g.Ct.Values.Select(c => c.Id).ToHashSet();
        g.Adds = (await db.Addenda.AsNoTracking().ToListAsync()).Where(a => cs.Contains(a.ContractId ?? "") && Ok(a.Status)).ToLookup(a => a.ContractId!);
        g.Pays = (await db.Payments.AsNoTracking().ToListAsync()).Where(p => cs.Contains(p.ContractId ?? "")).ToLookup(p => p.ContractId!);
        g.Sch = (await db.Schedule.AsNoTracking().Where(s => s.PackageId != null).ToListAsync()).Where(s => ks.Contains(s.PackageId!) && Ok(s.Status)).ToLookup(s => s.PackageId!);
        g.Acc = (await db.Acceptances.AsNoTracking().Where(a => pid == null || a.ProjectId == pid).ToListAsync()).ToLookup(a => string.IsNullOrEmpty(a.PackageId) ? "p:" + a.ProjectId : a.PackageId!);
        g.Sets = (await db.Settlements.AsNoTracking().Where(x => pid == null || x.ProjectId == pid).ToListAsync()).ToLookup(x => x.ProjectId ?? "");
        // Sản phẩm theo gói, và theo dự án làm thẳng không tách gói. Xong = đã nghiệm thu, hoặc quá hạn nghiệm thu nên tự Đạt (cùng cách đếm với "Sản phẩm đã nghiệm thu"); việc cha không đếm.
        var vs = VpSettings.Load(db); var ts = await db.Tasks.AsNoTracking().Where(t => (t.ProjectId != null || t.PackageId != null) && t.Status != "Đã hủy" && (pid == null || t.ProjectId == pid)).ToListAsync(); var box = ts.Select(t => t.ParentId).OfType<string>().ToHashSet();
        bool Done(ProjectTask t) => t.Status == "Hoàn thành" && !ViecController.PendingReview(t, today, vs, box);
        g.Work = ts.Where(t => t.PackageId != null && !box.Contains(t.Id)).ToLookup(t => t.PackageId!, Done); g.Direct = ts.Where(t => t.PackageId == null && !box.Contains(t.Id)).ToLookup(t => t.ProjectId!, Done);
        g.Settle = !(((await BrandingController.Load(db)).GetValueOrDefault("hideMods") as string ?? "").Split(',').Contains("quyet-toan"));
        return g;
    }

    public static decimal ValueOf(Gd g, Contract c) => (c.Value ?? 0) + g.Adds[c.Id].Sum(a => a.ValueChange ?? 0);
    public static decimal PaidOf(Gd g, Contract c) => g.Pays[c.Id].Where(p => p.Status == "Đã thanh toán").Sum(Signed);
    private static decimal Signed(Payment p) => p.Kind == "Thu hồi tạm ứng" ? -(p.Amount ?? 0) : p.Amount ?? 0;
    public static DateOnly? EndOf(Gd g, Contract c) => c.End?.AddDays(g.Adds[c.Id].Sum(a => a.DaysChange ?? 0));

    /// <summary>Gói thầu đang ở bước nào, ai phải làm gì tiếp, vì sao.</summary>
    public static Pk Calc(Gd g, Project p, Package k)
    {
        var c = g.Ct.GetValueOrDefault(k.Id); string open = "goi|" + k.Id, st = k.Status ?? "";
        if (Has(st, "thanh lý")) return new(6, "Xong", "", "", "", "", false, "Đã thanh lý hợp đồng");
        if (c is null)
        {
            if (Has(st, "đang thực hiện|nghiệm thu")) return new(1, "Nhập hợp đồng", "ql", "goi-thau", "hdmoi|" + k.Id, "Nhập hợp đồng", true, "Gói thầu đang thực hiện nhưng chưa có hợp đồng trong phần mềm");
            if (k.ContractorIds.Count > 0) return new(1, "Ký hợp đồng", "ql", "goi-thau", "hdmoi|" + k.Id, "Nhập hợp đồng", true, "Đã chọn được nhà thầu, chưa có hợp đồng");
            if (Has(st, "đang lựa chọn")) return new(1, "Chọn nhà thầu", "ql", "goi-thau", open, "Mở gói thầu", false, "Đang lựa chọn nhà thầu");
            return new(0, "Chuẩn bị", "ql", "goi-thau", open, "Mở gói thầu", false, "Chưa bắt đầu lựa chọn nhà thầu");
        }
        var value = ValueOf(g, c); var paid = PaidOf(g, c); var left = Math.Max(0, value - paid); var end = EndOf(g, c); var full = value > 0 && left < 1;
        var all = g.Acc[k.Id].ToList(); var fin = all.Concat(g.Acc["p:" + p.Id]).Where(Final).OrderByDescending(a => a.Date).ToList(); var pass = fin.Where(a => Pass(a) && Ok(a.Status)).ToList();
        var wait = g.Pays[c.Id].Where(x => x.Status is not ("Đã thanh toán" or "Từ chối")).OrderBy(x => x.Date).FirstOrDefault();
        Pk Money(int col, DateOnly? since, string why, string t, decimal amount) =>
            wait is null ? new(col, t, "kt", "thanh-toan", "tt-moi|" + c.Id, "Lập hồ sơ thanh toán", true, why, null, since, null, amount)
            : wait.Status is "Chờ kiểm tra" or "Chờ duyệt" ? new(col, "Duyệt thanh toán", "wf", "thanh-toan", "tt|" + c.Id, "Mở thanh toán", false, $"Hồ sơ thanh toán {wait.Number} đang trình duyệt", null, wait.Date, wait.Id, wait.Amount ?? 0)
            : new(col, "Thanh toán", "kt", "thanh-toan", "tt|" + c.Id, "Mở thanh toán", false, $"Hồ sơ thanh toán {wait.Number}: {wait.Status}", null, wait.Date, wait.Id, wait.Amount ?? 0);
        if (pass.Count > 0 || Has(st, "đã nghiệm thu"))
        {
            var at = pass.Select(a => a.Date).Max();
            if (value <= 0) return new(4, "Bổ sung giá trị hợp đồng", "ql", "goi-thau", open, "Mở gói thầu", true, "Đã nghiệm thu nhưng hợp đồng chưa có giá trị", null, at);
            if (!full || wait is not null) return Money(4, at, $"Đã nghiệm thu{(at is { } d ? $" ngày {d:dd/MM/yyyy}" : "")}, còn {Vnd(left)} chưa thanh toán", "Lập hồ sơ thanh toán", left);
            var last = g.Pays[c.Id].Where(x => x.Status == "Đã thanh toán").Select(x => x.PaidDate ?? x.Date).Max();
            return new(5, "Thanh lý hợp đồng", "ql", "goi-thau", "tl|" + k.Id, "Thanh lý hợp đồng", true, "Đã nghiệm thu, đã thanh toán đủ", null, last);
        }
        if (fin.FirstOrDefault(a => Pass(a) && !Ok(a.Status) && a.Status != "Từ chối") is { } w)
            return w.Status is "Chờ kiểm tra" or "Chờ duyệt" ? new(3, "Duyệt nghiệm thu", "wf", "nghiem-thu", "nts|" + k.Id, "Mở nghiệm thu", false, $"Biên bản {w.Number} đang trình duyệt", end, w.Date, w.Id)
                : new(3, "Trình duyệt nghiệm thu", "ql", "nghiem-thu", "nts|" + k.Id, "Mở nghiệm thu", true, $"Biên bản {w.Number} chưa trình duyệt", end, w.Date);
        var sch = g.Sch[k.Id].ToList(); var work = g.Work[k.Id].ToList();
        if (fin.Count > 0) return new(3, "Khắc phục, nghiệm thu lại", "ql", "nghiem-thu", "nt|" + k.Id, "Lập nghiệm thu", true, fin[0].Status == "Từ chối" ? "Biên bản nghiệm thu bị trả lại" : "Lần nghiệm thu gần nhất không đạt", end, fin[0].Date);
        if (sch.Count > 0 ? sch.All(s => (s.Progress ?? 0) >= 100) : work.Count > 0 && work.All(x => x))
            return new(3, "Lập nghiệm thu", "ql", "nghiem-thu", "nt|" + k.Id, "Lập nghiệm thu", true, sch.Count > 0 ? "Mọi đầu việc trên tiến độ đã đạt 100%" : "Mọi sản phẩm của gói đã nghiệm thu nội bộ", end, sch.Select(s => s.ActualEnd).Max());
        if (full) return new(3, "Lập nghiệm thu", "ql", "nghiem-thu", "nt|" + k.Id, "Lập nghiệm thu", true, "Đã thanh toán đủ nhưng chưa có biên bản nghiệm thu hoàn thành", end);
        // Nghiệm thu giai đoạn đạt mà chưa có hồ sơ thanh toán sau đó: tiền của đợt đó tới lượt kế toán, gói vẫn đang thực hiện
        if (all.Where(a => !Final(a) && Has(a.Kind, "giai đoạn|hạng mục") && Pass(a) && Ok(a.Status) && a.Date >= g.Today.AddDays(-60)).OrderByDescending(a => a.Date).FirstOrDefault() is { } ph && left > 0 && !g.Pays[c.Id].Any(x => x.Status == "Đã thanh toán" && (x.Date ?? x.PaidDate) >= ph.Date))
            return Money(2, ph.Date, $"Đã nghiệm thu giai đoạn ngày {ph.Date:dd/MM/yyyy}, chưa thanh toán đợt này", "Lập hồ sơ thanh toán đợt", 0);
        return new(2, "Thực hiện", "ql", "goi-thau", open, "Mở gói thầu", false, end is { } e ? $"Hợp đồng đến {e:dd/MM/yyyy}" : "Đang thực hiện hợp đồng", end);
    }
    /// <summary>Quyết toán dự án: chỉ tới lượt khi mọi gói thầu đã thanh lý.</summary>
    public static Pk? CalcEnd(Gd g, Project p, List<Pk> pks)
    {
        if (!g.Settle || Has(p.Status, "đã quyết toán|tạm dừng") || pks.Count == 0 || pks.Any(x => x.Col != 6)) return null;
        var x = g.Sets[p.Id].OrderByDescending(s => s.UpdatedAt).FirstOrDefault(); var act = x is null ? "qt-moi|" + p.Id : "qt|" + x.Id;
        if (x is null) return new(5, "Lập quyết toán", "ql", "quyet-toan", act, "Lập quyết toán", true, "Mọi gói thầu đã thanh lý");
        if (x.ClosedDate is not null) return null;
        if (x.ApprovalDate is not null) return new(5, "Tất toán", "kt", "quyet-toan", act, "Cập nhật quyết toán", true, "Quyết toán đã được phê duyệt, chưa tất toán tài khoản", x.ApprovalDate?.AddDays(60), x.ApprovalDate);
        if (x.SubmittedDate is not null) return new(5, "Chờ phê duyệt quyết toán", "ql", "quyet-toan", act, "Cập nhật quyết toán", false, "Đã trình thẩm tra quyết toán", null, x.SubmittedDate);
        return new(5, "Trình quyết toán", "ql", "quyet-toan", act, "Cập nhật quyết toán", true, "Hồ sơ quyết toán chưa trình thẩm tra", x.Deadline);
    }

    /// <summary>Ai giữ bước: người đúng vai mà có quyền làm trong phần mềm; không có quyền thì tới trưởng phòng dự án, rồi Giám đốc.</summary>
    private static string[] Holder(Ctx c, Project p, Pk s)
    {
        if (s.Role == "") return Array.Empty<string>();
        if (s.Role == "wf") return s.Rec is not null && c.G.Wf.TryGetValue(s.Rec, out var w) ? w.Ids : Bosses(c);
        bool Can(string? u) => u is not null && !c.Off.Contains(u) && c.Edit.Contains(u + "|" + s.Mod);
        var tries = new List<IEnumerable<string>>(); if (s.Role == "kt") tries.Add(c.Accountants); if (p.ManagerUserId is { } m) tries.Add(new[] { m }); tries.Add(c.N.Heads); if (c.N.Heads.Count == 0) tries.Add(c.N.Depts.SelectMany(d => new[] { d.ManagerUserId, d.DeputyUserId }).OfType<string>()); tries.Add(Bosses(c));
        foreach (var t in tries) if (t.Where(Can).Distinct().ToArray() is { Length: > 0 } ok) return ok;
        return Bosses(c);
    }

    /// <summary>Mọi gói thầu (và bước quyết toán, dự án chưa có gói) thành dòng việc. Home: có việc phải làm ngay; Live: hiện trên bảng.</summary>
    public static List<Flow> Packs(Ctx c)
    {
        var res = new List<Flow>(); var g = c.G; var today = g.Today; var byP = g.Packages.ToLookup(k => k.ProjectId ?? "");
        foreach (var p in g.Projects.OrderBy(p => p.Code))
        {
            var pks = new List<Pk>(); var inv = c.N.Heads.ToHashSet(); if (p.ManagerUserId is { } mg) inv.Add(mg); var fin = Finished(p); var closed = Closed(p);
            foreach (var k in byP[p.Id])
            {
                var s = Calc(g, p, k); pks.Add(s); var ct = g.Ct.GetValueOrDefault(k.Id); var ids = Holder(c, p, s); var over = s.Due is { } d0 && d0 < today && s.Col is 2 or 3 && s.Due < today;
                var w = s.Since is { } sd ? Math.Max(0, today.DayNumber - sd.DayNumber) : -1;
                var f = new Flow { Id = "gt:" + k.Id, Pid = p.Id, N = Short(k.Name, 140), T = Short($"{s.T}: {k.Name}", 140), P = p.Name, Sub = p.Name, Board = "da", Col = s.Col, Money = ct is null ? null : ValueOf(g, ct), Day = s.Due, Bad = s.Col < 6 && !closed && (!fin || s.Col >= 4) && (over || s.Need && w >= 7 && s.T != "Thanh lý hợp đồng"),
                    Due = s.Col == 6 ? "Đã thanh lý" : over ? DueText(s.Due!.Value.DayNumber - today.DayNumber) : s.Need || s.Role == "wf" || s.Role == "kt" ? w >= 0 ? WaitText(w) : "Cần làm" : s.Due is { } d1 ? DueText(d1.DayNumber - today.DayNumber) : "",
                    Act = s.Act, ActL = s.ActL, Involved = inv, OnlyHolder = true, Why = s.Why, Idle = !s.Need && s.Role == "ql" || fin && s.Col < 4, Home = s.Need && !closed && (!fin || s.Col >= 4), Live = !closed && s.Col < 6 || !closed && !fin };
                if (s.Role is "ql" or "kt" && !ids.Any(u => c.Edit.Contains(u + "|" + s.Mod))) { f.Act = "goi|" + k.Id; f.ActL = "Mở gói thầu"; } // chưa ai có quyền làm bước này: chỉ mở để xem
                if (s.Left > 0) f.Sub = $"{p.Name} · {Vnd(s.Left)}";
                for (var i = 0; i < Cols.Length; i++) f.Steps.Add(i < s.Col ? new Step(Cols[i], DuAn, Array.Empty<string>(), "", 1) : i == s.Col ? S(c, s.T, i == 4 ? Tien : DuAn, ids, 0) : new Step(Cols[i], DuAn, Array.Empty<string>(), "", 2));
                if (s.Col == 2 && s.Role is ("kt" or "wf")) f.Steps[2] = S(c, s.T, Tien, ids, 0);
                f.Info.Add(("Dự án", p.Name)); f.Info.Add(("Gói thầu", k.Code)); if (s.Col < 6) f.Info.Add(("Vì sao", s.Why));
                if (ct is not null) { f.Info.Add(("Nhà thầu", ct.Contractor ?? "")); f.Info.Add(("Hợp đồng", string.IsNullOrWhiteSpace(ct.Number) ? "Chưa có số" : ct.Number)); f.Info.Add(("Giá trị", Vnd(ValueOf(g, ct)))); f.Info.Add(("Đã thanh toán", Vnd(PaidOf(g, ct)))); if (EndOf(g, ct) is { } e) f.Info.Add(("Hạn hợp đồng", e.ToString("dd/MM/yyyy"))); }
                f.Info.RemoveAll(i => string.IsNullOrWhiteSpace(i.V)); res.Add(f);
            }
            if (CalcEnd(g, p, pks) is { } q)
            {
                var w = q.Since is { } sd ? Math.Max(0, today.DayNumber - sd.DayNumber) : -1; var over = q.Due < today;
                res.Add(new Flow { Id = "qt:" + p.Id, Pid = p.Id, N = "Quyết toán: " + Short(p.Name, 120), T = Short($"{q.T}: {p.Name}", 140), P = p.Name, Sub = "Cả dự án", Board = "da", Col = 5, Day = q.Due, Bad = over, Due = q.Due is { } d ? DueText(d.DayNumber - today.DayNumber) : w >= 0 ? WaitText(w) : "Cần làm", Act = q.Act, ActL = q.ActL, Involved = inv, OnlyHolder = true, Why = q.Why, Idle = !q.Need, Home = q.Need, Live = true,
                    Info = { ("Dự án", p.Name), ("Vì sao", q.Why) }, Steps = { new Step("Thanh lý mọi gói thầu", DuAn, Array.Empty<string>(), $"{pks.Count} gói", 1), S(c, q.T, q.Role == "kt" ? Tien : DuAn, Holder(c, p, q), 0) } });
            }
            else if (pks.Count == 0 && !fin && !closed)
            {
                var dw = g.Direct[p.Id].ToList(); var ok = dw.Count(x => x); var (col, step, sub, why) = dw.Count == 0 ? (0, "Lập gói thầu", "Chưa có gói thầu", "Dự án chưa có gói thầu") : ok < dw.Count ? (2, "Thực hiện", $"Làm theo sản phẩm, xong {ok}/{dw.Count}", "Dự án làm theo sản phẩm, không tách gói thầu") : (3, "Cập nhật trạng thái dự án", $"Đã nghiệm thu đủ {ok} sản phẩm", "Mọi sản phẩm đã nghiệm thu, trạng thái dự án chưa đổi");
                res.Add(new Flow { Id = "pj:" + p.Id, Pid = p.Id, N = Short(p.Name, 140), T = Short(p.Name, 140), P = p.Name, Sub = sub, Board = "da", Col = col, Act = "da|" + p.Id, ActL = "Mở dự án", Involved = inv, OnlyHolder = true, Live = true, Idle = true, Why = why, Info = { ("Dự án", p.Name), ("Vì sao", why) }, Steps = { S(c, step, DuAn, Holder(c, p, new(0, "", "ql", "goi-thau", "", "", false, "")), 0) } });
            }
        }
        return res;
    }
    /// <summary>Các gói cần làm ngay. Một người có hơn 3 gói cùng một bước thì gom một dòng, để danh sách không bị ngập.</summary>
    private static IEnumerable<Flow> PackNeeds(Ctx c, bool board)
    {
        foreach (var x in Packs(c).Where(f => f.Home).GroupBy(f => (T: f.Cur.T, W: string.Join(",", f.Cur.Ids))))
        {
            if (board || x.Count() <= 3) { foreach (var f in x) yield return f; continue; }
            var a = x.First(); var name = char.ToLower(x.Key.T[0]) + x.Key.T[1..];
            yield return new Flow { Id = $"gtn:{Array.IndexOf(Needs, x.Key.T)}:{a.Cur.Ids.FirstOrDefault()}", Pid = "*", N = $"{x.Count()} gói thầu cần {name}", T = $"{x.Count()} gói thầu cần {name}", P = "Dự án", Sub = $"{x.Select(f => f.Pid).Distinct().Count()} dự án", Due = x.Any(f => f.Bad) ? $"{x.Count(f => f.Bad)} gói trễ" : "Cần làm", Bad = x.Any(f => f.Bad), Act = "bang|da", ActL = "Mở bảng gói thầu", OnlyHolder = true,
                Steps = { S(c, x.Key.T, DuAn, a.Cur.Ids, 0) }, Info = x.Take(30).Select(f => (f.P, f.N)).ToList() };
        }
    }
    private static readonly string[] Needs = { "Nhập hợp đồng", "Ký hợp đồng", "Bổ sung giá trị hợp đồng", "Lập nghiệm thu", "Trình duyệt nghiệm thu", "Khắc phục, nghiệm thu lại", "Lập hồ sơ thanh toán", "Lập hồ sơ thanh toán đợt", "Thanh lý hợp đồng", "Lập quyết toán", "Trình quyết toán", "Tất toán" };

    private static async Task LoadWf(AppDbContext db, Ctx c, List<AppUser> users, List<UserGroup> groups)
    {
        var cfg = Workflow.Load(db); var gs = groups.ToDictionary(g => g.Id);
        var xs = c.G.Acc.SelectMany(a => a).Cast<EntityBase>().Concat(c.G.Pays.SelectMany(p => p)).Where(e => Workflow.StatusOf(e) is "Chờ kiểm tra" or "Chờ duyệt").Take(200);
        foreach (var e in xs)
        {
            var w = Workflow.Find(e is Payment ? "payments" : "acceptances")!; var st = await Workflow.StateOf(db, cfg, w, e, await ProjectScope.ProjectOf(db, e)); if (st.Step is not { } s) continue;
            var ids = users.Where(u => !c.Off.Contains(u.Id) && Workflow.Handles(u, gs.GetValueOrDefault(u.GroupId ?? ""), w, s, ReferenceEquals(s, st.Route[^1]))).Select(u => u.Id).ToList(); var no = ids.Where(u => !c.Admins.Contains(u)).ToArray();
            c.G.Wf[e.Id] = (s.Label, no.Length > 0 ? no : ids.ToArray());
        }
    }

    // ---------- nối các phân hệ: lưu một chỗ, chỗ liên quan tự theo
    public static readonly HashSet<string> Linked = new() { "packages", "contracts", "addenda", "schedule", "payments", "acceptances", "settlements" };
    public static async Task<bool> On(AppDbContext db) => (await BrandingController.Load(db)).GetValueOrDefault("home") as string == "khoi";
    /// <summary>Bước hiện tại của mọi gói trong một dự án, chụp trước khi ghi để biết gói nào vừa sang bước.</summary>
    public static async Task<Dictionary<string, string>> Snap(AppDbContext db, string pid)
    {
        var g = await LoadGd(db, DateOnly.FromDateTime(VnTime.Now), pid); var res = new Dictionary<string, string>(); if (g.Projects.FirstOrDefault() is not { } p) return res; var pks = new List<Pk>();
        foreach (var k in g.Packages) { var s = Calc(g, p, k); pks.Add(s); res["gt:" + k.Id] = s.T + "|" + s.Rec; }
        if (CalcEnd(g, p, pks) is { } q) res["qt:" + p.Id] = q.T; return res;
    }
    /// <summary>Sau khi ghi: có hợp đồng thì gói chuyển "Đang thực hiện hợp đồng", nghiệm thu hoàn thành được duyệt thì gói thành "Đã nghiệm thu", tất toán xong thì dự án thành "Đã quyết toán"; gói nào sang bước mới thì báo người nhận. Lỗi ở đây không làm hỏng thao tác đã lưu.</summary>
    public static async Task Follow(AppDbContext db, UserContext uc, EntityBase rec, string? pid, Dictionary<string, string>? before, bool deleted = false, ILogger? log = null)
    {
        if (before is null || pid is null) return;
        try
        {
            var kid = (rec as Contract)?.PackageId ?? (rec as Acceptance)?.PackageId; var k = string.IsNullOrEmpty(kid) ? null : await db.Packages.FirstOrDefaultAsync(x => x.Id == kid); string? to = null;
            if (!deleted && rec is Contract && k is not null && Has(k.Status, "lựa chọn nhà thầu")) to = "Đang thực hiện hợp đồng";
            if (!deleted && rec is Acceptance a && k is not null && Final(a) && Pass(a) && Ok(a.Status) && Has(k.Status, "đang thực hiện|lựa chọn nhà thầu") && await db.Contracts.AnyAsync(c => c.PackageId == k.Id)) to = "Đã nghiệm thu";
            // Xóa, hoặc sửa biên bản thành không đạt: gói không còn biên bản đạt nào thì trở lại đang thực hiện
            if (rec is Acceptance b && k?.Status == "Đã nghiệm thu" && Final(b) && (deleted || !Pass(b)) && !(await db.Acceptances.AsNoTracking().Where(x => x.PackageId == k.Id && x.Id != b.Id).ToListAsync()).Any(x => Final(x) && Pass(x) && Ok(x.Status))) to = "Đang thực hiện hợp đồng";
            if (to is not null) { k!.Status = to; k.UpdatedAt = DateTime.UtcNow; k.UpdatedBy = uc.User!.Username; uc.Log("Cập nhật", "Gói thầu", $"{k.Code}: tự chuyển trạng thái {to}", "packages", k.Id); await db.SaveChangesAsync(); }
            if (!deleted && rec is Settlement { ClosedDate: not null } && await db.Projects.FirstOrDefaultAsync(x => x.Id == pid) is { } p && !Has(p.Status, "đã quyết toán|tạm dừng"))
            { p.Status = "Đã quyết toán"; p.UpdatedAt = DateTime.UtcNow; p.UpdatedBy = uc.User!.Username; uc.Log("Cập nhật", "Dự án", $"{p.Code}: tự chuyển trạng thái Đã quyết toán", "projects", p.Id); await db.SaveChangesAsync(); }
            if (deleted) { uc.Log("Xóa", Collections.All.FirstOrDefault(x => x.Type == rec.GetType())?.Label ?? "Dự án", Collections.LabelOf(rec), "projects", pid); await db.SaveChangesAsync(); }
            foreach (var x in await Snap(db, pid)) if (before.GetValueOrDefault(x.Key) != x.Value) await Handover(db, x.Key, uc.User!.Id, log);
        }
        catch (Exception ex) { log?.LogWarning(ex, "Không nối được bước kế của dự án {Pid}", pid); }
    }
}
