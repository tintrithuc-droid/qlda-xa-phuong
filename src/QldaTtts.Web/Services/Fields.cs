namespace QldaTtts.Web.Services;

/// <summary>Bản 1.8.9: tên tiếng Việt của các thông tin hay sửa, để nhật ký ghi rõ "Cập nhật (số hợp đồng, ngày ký)".</summary>
public static class Fields
{
    private static readonly Dictionary<string, string> Names = new()
    {
        ["Number"] = "số", ["Name"] = "tên", ["Code"] = "mã", ["Value"] = "giá trị", ["Amount"] = "số tiền", ["SignDate"] = "ngày ký",
        ["Start"] = "ngày bắt đầu", ["End"] = "ngày kết thúc", ["Date"] = "ngày", ["Status"] = "trạng thái", ["Contractor"] = "nhà thầu",
        ["Note"] = "ghi chú", ["Content"] = "nội dung", ["Progress"] = "tiến độ", ["Assignee"] = "người thực hiện", ["Due"] = "hạn",
        ["DoneDate"] = "ngày hoàn thành", ["Priority"] = "mức ưu tiên", ["Price"] = "đơn giá", ["Qty"] = "khối lượng", ["Kind"] = "loại",
        ["Type"] = "loại", ["Title"] = "trích yếu", ["Issuer"] = "cơ quan ban hành", ["PlanStart"] = "ngày bắt đầu kế hoạch",
        ["PlanEnd"] = "ngày kết thúc kế hoạch", ["ActualStart"] = "ngày bắt đầu thực tế", ["ActualEnd"] = "ngày kết thúc thực tế",
        ["PlanDate"] = "ngày dự kiến", ["PaidDate"] = "ngày chi", ["Phase"] = "giai đoạn", ["PackageId"] = "gói thầu", ["ProjectId"] = "dự án",
        ["ContractId"] = "hợp đồng", ["ValueChange"] = "giá trị điều chỉnh", ["Budget"] = "dự toán", ["Tmdt"] = "tổng mức đầu tư",
        ["Location"] = "địa điểm", ["Owner"] = "chủ đầu tư", ["Weight"] = "trọng số", ["DoneQty"] = "khối lượng thực hiện",
        ["AcceptedQty"] = "khối lượng nghiệm thu", ["Result"] = "kết quả", ["Works"] = "công việc", ["Field"] = "lĩnh vực",
    };

    /// <summary>Danh sách thông tin đã đổi, bỏ các thuộc tính kỹ thuật; quá 6 mục thì rút gọn.</summary>
    public static string Describe(IEnumerable<string> props)
    {
        var all = props.ToList();
        var named = all.Select(p => Names.GetValueOrDefault(p)).Where(n => n is not null).Distinct().ToList();
        if (named.Count == 0) return all.Count == 0 ? "" : "thông tin khác";
        var s = string.Join(", ", named.Take(6));
        if (named.Count > 6 || all.Count > named.Count) s += ", …";
        return s;
    }

    /// <summary>Bản 1.10.53 (anh Trí 29/12/2026: "có lưu vết"): ghi cả giá trị trước và sau của từng mục đã sửa.</summary>
    public static string Detail(QldaTtts.Web.Data.EntityBase a, QldaTtts.Web.Data.EntityBase b, IEnumerable<string> props)
    {
        var vi = System.Globalization.CultureInfo.GetCultureInfo("vi-VN");
        string V(object? v) => v switch { null or "" => "trống", DateOnly d => d.ToString("dd/MM/yyyy"), decimal m => m.ToString("#,0.##", vi), double x => x.ToString("#,0.##", vi), bool t => t ? "có" : "không", string s => s.Length > 60 ? s[..59] + "…" : s, int i => i.ToString(vi), _ => "" };
        var res = new List<string>(); var all = props.ToList();
        foreach (var p in all)
        {
            if (Names.GetValueOrDefault(p) is not { } n || a.GetType().GetProperty(p) is not { } pi) continue;
            string x = p.EndsWith("Id") || p.EndsWith("Ids") ? "" : V(pi.GetValue(a)), y = x == "" ? "" : V(pi.GetValue(b)); res.Add(x == "" || y == "" ? n : $"{n}: {x} → {y}");
        }
        return res.Count == 0 ? Describe(all) : string.Join("; ", res.Distinct());
    }
}
