using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;

namespace QldaTtts.Web.Data;

/// <summary>Lớp cơ sở cho mọi bản ghi nghiệp vụ: khóa chuỗi và dấu vết cập nhật.</summary>
public abstract class EntityBase
{
    [Key, MaxLength(64)] public string Id { get; set; } = "";
    public DateTime? UpdatedAt { get; set; }
    [MaxLength(64)] public string? UpdatedBy { get; set; }
}

/// <summary>Bản ghi gắn trực tiếp với một dự án (phục vụ phân quyền phạm vi dữ liệu).</summary>
public interface IHasProject { string? ProjectId { get; } }
/// <summary>Bản ghi gắn với hợp đồng; dự án được suy ra qua hợp đồng.</summary>
public interface IHasContract { string? ContractId { get; } }

[Table("Projects")]
public class Project : EntityBase
{
    [MaxLength(50)] public string Code { get; set; } = "";
    /// <summary>Bản 1.8.2: tài khoản khách hàng (nhóm "chỉ thấy dự án được gán") được xem dự án này.</summary>
    public List<string> ViewerIds { get; set; } = new();
    [MaxLength(500)] public string Name { get; set; } = "";
    [MaxLength(100)] public string? Group { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? Tmdt { get; set; }
    [MaxLength(200)] public string? Capital { get; set; }
    [MaxLength(300)] public string? Owner { get; set; }
    [MaxLength(300)] public string? Location { get; set; }
    public DateOnly? Start { get; set; }
    public DateOnly? End { get; set; }
    [MaxLength(100)] public string? Status { get; set; }
    [MaxLength(100)] public string? Phase { get; set; }
    [MaxLength(500)] public string? Decision { get; set; }
    public string? Desc { get; set; }
    /// <summary>Vai trò của Ban đối với dự án: chủ đầu tư, quản lý dự án được giao, tư vấn quản lý dự án.</summary>
    [MaxLength(100)] public string? BoardRole { get; set; }
    /// <summary>Người quyết định đầu tư (Luật Xây dựng 2025, Điều 9).</summary>
    [MaxLength(300)] public string? DecisionMaker { get; set; }
    /// <summary>Hình thức tổ chức quản lý dự án (Luật Xây dựng 2025, Điều 32).</summary>
    [MaxLength(200)] public string? MgmtForm { get; set; }
    /// <summary>Loại dự án: xây dựng mới, sửa chữa cải tạo, mua sắm, nhiệm vụ khác.</summary>
    [MaxLength(100)] public string? ProjectKind { get; set; }
    /// <summary>Bản 1.8.5: lĩnh vực của dự án CNTT (chuyển đổi số, ứng dụng CNTT, đổi mới sáng tạo…), dùng khi đơn vị chọn lĩnh vực CNTT.</summary>
    [MaxLength(100)] public string? Field { get; set; }
    /// <summary>Hồ sơ dự án: báo cáo nghiên cứu khả thi hoặc báo cáo kinh tế - kỹ thuật.</summary>
    [MaxLength(100)] public string? ReportType { get; set; }
    /// <summary>Bản 1.10.32: cán bộ phụ trách riêng dự án (mã tài khoản). Cảnh báo dự án luôn gửi trưởng phòng và người cùng phụ trách phòng dự án; có ô này thì gửi thêm người này.</summary>
    [MaxLength(64)] public string? ManagerUserId { get; set; }
}

[Table("ProjectTasks")]
public class ProjectTask : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(500)] public string Name { get; set; } = "";
    [MaxLength(200)] public string? Assignee { get; set; }
    public DateOnly? Due { get; set; }
    [MaxLength(50)] public string? Status { get; set; }
    [MaxLength(50)] public string? Priority { get; set; }
    public string? Note { get; set; }
    public DateOnly? DoneDate { get; set; }
    // ---- bản 1.10.4: dự án → nhiệm vụ → công việc, việc phát sinh, phối hợp, nghiệm thu chất lượng (tính KPI)
    /// <summary>Nhiệm vụ (công việc cha). Không có dự án là việc nội bộ công ty.</summary>
    [MaxLength(64)] public string? ParentId { get; set; }
    [MaxLength(64)] public string? AssigneeUserId { get; set; }
    /// <summary>Người phối hợp: mã tài khoản, cách nhau dấu phẩy.</summary>
    [MaxLength(1000)] public string? Collaborators { get; set; }
    [MaxLength(64)] public string? AssignedByUserId { get; set; }
    public DateOnly? StartDate { get; set; }
    /// <summary>Hạn ban đầu (khi được gia hạn thì Due là hạn mới).</summary>
    public DateOnly? OriginalDue { get; set; }
    public int ExtendCount { get; set; }
    /// <summary>Việc phát sinh trong khi làm nhiệm vụ/công việc ParentId; người giao xác nhận.</summary>
    public bool Arising { get; set; }
    public DateTime? ArisingConfirmedAt { get; set; }
    /// <summary>Nghiệm thu chất lượng 1–5 sao (trống = đạt).</summary>
    public int? Quality { get; set; }
    public int ReopenCount { get; set; }
    [MaxLength(64)] public string? EworkId { get; set; }
    // ---- bản 1.10.17: cây Dự án → Gói thầu → Công việc (anh Trí 26/11/2026); báo xong chờ nghiệm thu, quá 3 ngày làm việc tự Đạt
    /// <summary>Gói thầu của dự án mà việc thuộc về (trống = việc chung của dự án). Việc con kế thừa gói thầu của việc cha.</summary>
    [MaxLength(64)] public string? PackageId { get; set; }
    /// <summary>Lúc người làm bấm báo xong (tính hạn tự nghiệm thu Đạt sau 3 ngày làm việc).</summary>
    public DateTime? ReportedAt { get; set; }
    /// <summary>Tiến độ 0–100% do người làm cập nhật (như e-work TienDo); báo xong là 100.</summary>
    public int Progress { get; set; }
    /// <summary>Người theo dõi (như e-work ThongTinTheoDoi): xem, nhận nhắc, không tính KPI. Mã tài khoản, cách nhau dấu phẩy.</summary>
    [MaxLength(1000)] public string? Watchers { get; set; }
    /// <summary>Loại công việc (như e-work LoaiCongViec): khảo sát, lập trình, triển khai, đào tạo… dùng để lọc, thống kê.</summary>
    [MaxLength(100)] public string? TaskType { get; set; }
    /// <summary>Trạng thái riêng của từng người phối hợp (như e-work TaskAssignments): JSON {mã tài khoản: {s, p, d, r}}.</summary>
    public string? CollabState { get; set; }
    // ---- bản 1.10.18: quản lý theo kết quả (anh Trí 26/11/2026): giao việc là giao sản phẩm có hạn; nộp sản phẩm; nghiệm thu Đạt tốt / Đạt / Chưa đạt
    /// <summary>Sản phẩm bàn giao (bắt buộc khi giao việc mới ở chế độ quản lý theo kết quả).</summary>
    [MaxLength(500)] public string? Deliverable { get; set; }
    /// <summary>Tiêu chí đạt của sản phẩm (không bắt buộc).</summary>
    [MaxLength(1000)] public string? Criteria { get; set; }
    /// <summary>Hạn dùng để tính trễ trong KPI khi gia hạn xin sau lúc đã quá hạn (trễ tính theo hạn cũ). Trống = theo Due.</summary>
    public DateOnly? KpiDue { get; set; }
    /// <summary>Bản 1.10.24 (anh Trí 26/11/2026): quy mô sản phẩm Nhỏ 1 / Vừa 2 / Lớn 4 (hệ số KPI; trống = 1). Mốc kết quả lấy quy mô của sản phẩm gốc.</summary>
    public int? Scale { get; set; }
    /// <summary>Tỷ lệ (%) của mốc kết quả trong sản phẩm gốc (ví dụ 40/30/30). Trống = chia đều cho các mốc.</summary>
    public int? Share { get; set; }
}

[Table("LegalDocuments")]
public class LegalDocument : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(64)] public string? PackageId { get; set; }
    [MaxLength(200)] public string? Type { get; set; }
    [MaxLength(200)] public string? Number { get; set; }
    public DateOnly? Date { get; set; }
    [MaxLength(300)] public string? Issuer { get; set; }
    public string? Title { get; set; }
    [MaxLength(300)] public string? FileName { get; set; }
    public long? FileSize { get; set; }
    [MaxLength(64)] public string? AssetId { get; set; }
    [MaxLength(300)] public string? Url { get; set; }
    /// <summary>Hiệu lực đến (bảo lãnh, giấy phép…) để cảnh báo sắp hết hạn.</summary>
    public DateOnly? ValidUntil { get; set; }
    /// <summary>Bản 1.8: trạng thái trình duyệt (khi quản trị bật quy trình duyệt hồ sơ pháp lý); trống = đã duyệt.</summary>
    [MaxLength(50)] public string? Status { get; set; }
}

[Table("ConstructionItems")]
public class ConstructionItem : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(50)] public string Code { get; set; } = "";
    [MaxLength(300)] public string Name { get; set; } = "";
    [MaxLength(300)] public string? Structure { get; set; }
    public double? Area { get; set; }
    public int? Floors { get; set; }
    public double? Progress { get; set; }
    public string? Desc { get; set; }
}

[Table("ModelFiles")]
public class ModelFile : EntityBase, IHasProject
{
    [MaxLength(64)] public string? FileKey { get; set; }
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(64)] public string? ItemId { get; set; }
    [MaxLength(300)] public string Name { get; set; } = "";
    [MaxLength(20)] public string? Format { get; set; }
    public int Version { get; set; } = 1;
    public DateOnly? Date { get; set; }
    [MaxLength(200)] public string? By { get; set; }
    public long? Size { get; set; }
    public string? Note { get; set; }
    [MaxLength(64)] public string? AssetId { get; set; }
    [MaxLength(300)] public string? Url { get; set; }
}

[Table("Packages")]
public class Package : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(50)] public string Code { get; set; } = "";
    [MaxLength(500)] public string Name { get; set; } = "";
    [MaxLength(100)] public string? Type { get; set; }
    [MaxLength(100)] public string? Method { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? Estimate { get; set; }
    [MaxLength(100)] public string? Status { get; set; }
    [MaxLength(200)] public string? Duration { get; set; }
    /// <summary>Bản 1.8: nhà thầu trúng thầu chọn từ danh mục (nhiều đơn vị = liên danh, đơn vị đầu tiên đứng đầu liên danh).</summary>
    public List<string> ContractorIds { get; set; } = new();
    /// <summary>Tên liên danh (để trống khi chỉ một nhà thầu).</summary>
    [MaxLength(300)] public string? JointVenture { get; set; }
    /// <summary>Bản 1.8.3: tỷ lệ tham gia liên danh (%) theo mã đơn vị; trống khi chưa có thông tin.</summary>
    public Dictionary<string, decimal> ContractorShares { get; set; } = new();
    /// <summary>Các đơn vị tư vấn giám sát của gói thầu (chọn từ danh mục đơn vị giám sát).</summary>
    public List<string> SupervisorIds { get; set; } = new();
    /// <summary>Giai đoạn: "cb" chuẩn bị đầu tư, "dt" thực hiện đầu tư. Trống thì suy theo loại gói thầu.</summary>
    [MaxLength(10)] public string? Phase { get; set; }
}

/// <summary>
/// Bản 1.8: danh mục nhà thầu (Kind "nt") và đơn vị tư vấn giám sát (Kind "gs"). Gói thầu chọn đơn vị từ danh mục;
/// tài khoản gắn với đơn vị chỉ thấy các gói thầu của đơn vị mình.
/// </summary>
[Table("Organizations")]
public class Organization : EntityBase
{
    [MaxLength(10)] public string Kind { get; set; } = "nt";
    [MaxLength(300)] public string Name { get; set; } = "";
    [MaxLength(100)] public string? ShortName { get; set; }
    [MaxLength(20)] public string? TaxCode { get; set; }
    [MaxLength(500)] public string? Address { get; set; }
    [MaxLength(50)] public string? Phone { get; set; }
    [MaxLength(200)] public string? Email { get; set; }
    [MaxLength(200)] public string? Representative { get; set; }
    [MaxLength(100)] public string? RepTitle { get; set; }
    [MaxLength(50)] public string? BankAccount { get; set; }
    [MaxLength(200)] public string? BankName { get; set; }
    [MaxLength(100)] public string? CertNo { get; set; }
    [MaxLength(50)] public string? CertGrade { get; set; }
    public DateOnly? CertDate { get; set; }
    [MaxLength(300)] public string? Field { get; set; }
    [MaxLength(200)] public string? ContactName { get; set; }
    [MaxLength(50)] public string? ContactPhone { get; set; }
    public bool Active { get; set; } = true;
    /// <summary>Bản 1.8.3: đơn vị thành viên của hệ sinh thái (Tổng quan lọc, báo cáo riêng theo đơn vị thành viên).</summary>
    public bool Member { get; set; }
    public string? Note { get; set; }
}

[Table("Contracts")]
public class Contract : EntityBase, IHasProject
{
    [MaxLength(64)] public string? PackageId { get; set; }
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(100)] public string Number { get; set; } = "";
    [MaxLength(300)] public string? Contractor { get; set; }
    public DateOnly? SignDate { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? Value { get; set; }
    public DateOnly? Start { get; set; }
    public DateOnly? End { get; set; }
    [MaxLength(100)] public string? Ctype { get; set; }
    [MaxLength(100)] public string? Guarantee { get; set; }
    public DateOnly? GuaranteeUntil { get; set; }
    public DateOnly? AdvanceGuaranteeUntil { get; set; }
    public double? AdvanceRate { get; set; }
    public string? Note { get; set; }
    /// <summary>Bản 1.8: trạng thái trình duyệt hợp đồng (khi quản trị bật); trống = đã duyệt.</summary>
    [MaxLength(50)] public string? Status { get; set; }
}

[Table("ContractAddenda")]
public class Addendum : EntityBase, IHasContract
{
    [MaxLength(64)] public string? ContractId { get; set; }
    [MaxLength(100)] public string? Number { get; set; }
    public DateOnly? Date { get; set; }
    public string? Content { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? ValueChange { get; set; }
    public int? DaysChange { get; set; }
    /// <summary>Soạn thảo / Chờ duyệt / Đã duyệt / Từ chối; chỉ phụ lục Đã duyệt (hoặc chưa có trạng thái, dữ liệu trước bản 1.2) được cộng vào hợp đồng.</summary>
    [MaxLength(50)] public string? Status { get; set; }
}

public class ProgressPoint
{
    public string? Date { get; set; }
    public double? Progress { get; set; }
    public string? Note { get; set; }
    public string? By { get; set; }
}

[Table("ScheduleItems")]
public class ScheduleItem : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(64)] public string? PackageId { get; set; }
    [MaxLength(64)] public string? ItemId { get; set; }
    [MaxLength(500)] public string Name { get; set; } = "";
    public DateOnly? PlanStart { get; set; }
    public DateOnly? PlanEnd { get; set; }
    public DateOnly? ActualStart { get; set; }
    public DateOnly? ActualEnd { get; set; }
    public double? Progress { get; set; }
    public double? Weight { get; set; }
    public List<ProgressPoint> History { get; set; } = new();
    /// <summary>Soạn thảo / Chờ duyệt / Đã duyệt / Từ chối (bản 1.5). Chỉ kế hoạch Đã duyệt (hoặc chưa có trạng thái, dữ liệu trước bản 1.5)
    /// được tính vào tiến độ, đường cong S, cảnh báo và được cập nhật tiến độ thực tế.</summary>
    [MaxLength(50)] public string? Status { get; set; }
}

public class Photo
{
    public string? Url { get; set; }
    public string? AssetId { get; set; }
    public string? Name { get; set; }
    public string? Date { get; set; }
    public string? By { get; set; }
    public string? Caption { get; set; }
}

[Table("ConstructionDiaries")]
public class Diary : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(64)] public string? PackageId { get; set; }
    public DateOnly? Date { get; set; }
    [MaxLength(50)] public string? Shift { get; set; }
    [MaxLength(50)] public string? Weather { get; set; }
    public int? Workers { get; set; }
    public string? Machines { get; set; }
    public string? Works { get; set; }
    public string? Issues { get; set; }
    [MaxLength(200)] public string? Supervisor { get; set; }
    [MaxLength(200)] public string? ByName { get; set; }
    public List<Photo> Photos { get; set; } = new();
}

[Table("BoqItems")]
public class BoqItem : EntityBase, IHasContract
{
    [MaxLength(64)] public string? ContractId { get; set; }
    [MaxLength(50)] public string? Code { get; set; }
    /// <summary>Nhóm công việc (phần, hạng mục) theo bảng khối lượng, ví dụ "1. PHẦN ĐƯỜNG GIAO THÔNG".</summary>
    [MaxLength(300)] public string? Section { get; set; }
    [MaxLength(500)] public string Name { get; set; } = "";
    [MaxLength(30)] public string? Unit { get; set; }
    public double? Qty { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? Price { get; set; }
}

[Table("VolumeEntries")]
public class VolumeEntry : EntityBase, IHasContract
{
    [MaxLength(64)] public string? BoqId { get; set; }
    [MaxLength(64)] public string? ContractId { get; set; }
    public DateOnly? Date { get; set; }
    [MaxLength(100)] public string? Period { get; set; }
    public double? DoneQty { get; set; }
    public double? AcceptedQty { get; set; }
    public string? Note { get; set; }
    /// <summary>Đợt nghiệm thu chứa dòng này (bản 1.7). Dòng không có đợt là dữ liệu trước bản 1.7, coi như đã nghiệm thu.</summary>
    [MaxLength(64)] public string? BatchId { get; set; }
}

/// <summary>Đợt nghiệm thu khối lượng (bản 1.7): một biên bản nghiệm thu gồm nhiều công việc của hợp đồng,
/// trình duyệt một lần cho cả đợt (tư vấn giám sát xác nhận, lãnh đạo Ban duyệt).</summary>
[Table("VolumeBatches")]
public class VolumeBatch : EntityBase, IHasContract
{
    [MaxLength(64)] public string? ContractId { get; set; }
    [MaxLength(100)] public string Name { get; set; } = "";
    [MaxLength(200)] public string? Number { get; set; }
    public DateOnly? Date { get; set; }
    public string? Note { get; set; }
    /// <summary>Soạn thảo / Chờ kiểm tra / Chờ duyệt / Đã duyệt / Từ chối.</summary>
    [MaxLength(50)] public string? Status { get; set; }
}

[Table("PaymentPlans")]
public class PayPlan : EntityBase, IHasContract
{
    [MaxLength(64)] public string? ContractId { get; set; }
    [MaxLength(100)] public string? Phase { get; set; }
    public DateOnly? PlanDate { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? Amount { get; set; }
    public string? Note { get; set; }
    /// <summary>Bản 1.8: trạng thái trình duyệt kế hoạch thanh toán (khi quản trị bật); trống = đã duyệt.</summary>
    [MaxLength(50)] public string? Status { get; set; }
}

[Table("Payments")]
public class Payment : EntityBase, IHasContract
{
    [MaxLength(64)] public string? ContractId { get; set; }
    [MaxLength(100)] public string? Number { get; set; }
    public DateOnly? Date { get; set; }
    [MaxLength(100)] public string? Kind { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? Amount { get; set; }
    [MaxLength(50)] public string? Status { get; set; }
    public string? Content { get; set; }
    public DateOnly? PaidDate { get; set; }
    /// <summary>Đợt kế hoạch thanh toán mà hồ sơ này thực hiện.</summary>
    [MaxLength(64)] public string? PayPlanId { get; set; }
    [MaxLength(300)] public string? FileName { get; set; }
    public long? FileSize { get; set; }
    [MaxLength(64)] public string? AssetId { get; set; }
    [MaxLength(300)] public string? Url { get; set; }
}

/// <summary>Kế hoạch vốn đầu tư công của dự án: trung hạn, giao năm, bổ sung, điều chỉnh; kèm kịch bản giải ngân lũy kế theo quý.</summary>
[Table("CapitalPlans")]
public class CapitalPlan : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    public int Year { get; set; }
    [MaxLength(100)] public string? Kind { get; set; }
    [MaxLength(200)] public string? Source { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? Amount { get; set; }
    [MaxLength(200)] public string? Number { get; set; }
    public DateOnly? Date { get; set; }
    /// <summary>Kịch bản giải ngân lũy kế (% kế hoạch năm) đến hết quý I, II, III; quý IV là 100%.</summary>
    public double? TargetQ1 { get; set; }
    public double? TargetQ2 { get; set; }
    public double? TargetQ3 { get; set; }
    public string? Note { get; set; }
}

/// <summary>Nghiệm thu theo giai đoạn, nghiệm thu hoàn thành, bàn giao đưa vào sử dụng và theo dõi bảo hành.</summary>
[Table("Acceptances")]
public class Acceptance : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(64)] public string? PackageId { get; set; }
    [MaxLength(200)] public string? Kind { get; set; }
    [MaxLength(200)] public string? Number { get; set; }
    public DateOnly? Date { get; set; }
    public string? Content { get; set; }
    [MaxLength(100)] public string? Result { get; set; }
    [MaxLength(300)] public string? Receiver { get; set; }
    public int? WarrantyMonths { get; set; }
    public DateOnly? WarrantyUntil { get; set; }
    public DateOnly? WarrantyGuaranteeUntil { get; set; }
    public string? Note { get; set; }
    /// <summary>Trạng thái trình duyệt: Soạn thảo / Chờ duyệt / Đã duyệt / Từ chối (null = dữ liệu trước bản 1.2, coi là đã duyệt).</summary>
    [MaxLength(50)] public string? Status { get; set; }
}

/// <summary>Quyết toán dự án hoàn thành và tất toán tài khoản.</summary>
[Table("Settlements")]
public class Settlement : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    public DateOnly? CompletedDate { get; set; }
    public DateOnly? Deadline { get; set; }
    public DateOnly? SubmittedDate { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? ProposedValue { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? AuditedValue { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? ApprovedValue { get; set; }
    [MaxLength(200)] public string? Number { get; set; }
    public DateOnly? ApprovalDate { get; set; }
    public DateOnly? ClosedDate { get; set; }
    [MaxLength(100)] public string? Status { get; set; }
    public string? Note { get; set; }
}

/// <summary>Bồi thường, hỗ trợ, tái định cư và bàn giao mặt bằng theo từng khu vực, đoạn tuyến.</summary>
[Table("Clearances")]
public class Clearance : EntityBase, IHasProject
{
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(300)] public string Name { get; set; } = "";
    public int? Households { get; set; }
    public double? Area { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? Budget { get; set; }
    [MaxLength(200)] public string? Number { get; set; }
    public DateOnly? PlanDate { get; set; }
    public int? HouseholdsPaid { get; set; }
    [Column(TypeName = "decimal(20,0)")] public decimal? AmountPaid { get; set; }
    public double? HandedArea { get; set; }
    public DateOnly? HandoverDue { get; set; }
    public DateOnly? HandoverDate { get; set; }
    public string? Issues { get; set; }
}

[Table("Users")]
public class AppUser : EntityBase
{
    [MaxLength(64)] public string Username { get; set; } = "";
    [MaxLength(200)] public string Name { get; set; } = "";
    [MaxLength(200)] public string? Unit { get; set; }
    [MaxLength(64)] public string? GroupId { get; set; }
    [MaxLength(200)] public string? Email { get; set; }
    [MaxLength(50)] public string? Phone { get; set; }
    public bool Active { get; set; } = true;
    public bool Sample { get; set; }
    /// <summary>Bắt buộc đổi mật khẩu ở lần đăng nhập tới (tài khoản do quản trị tạo hoặc đặt lại mật khẩu).</summary>
    public bool MustChangePassword { get; set; }
    [JsonIgnore] public string PasswordHash { get; set; } = "";
    [JsonIgnore] public int FailedCount { get; set; }
    [JsonIgnore] public DateTime? LockoutUntil { get; set; }
    /// <summary>Khóa bí mật TOTP (đã mã hóa bằng Data Protection); null = chưa bật xác thực 2 lớp.</summary>
    [JsonIgnore, MaxLength(1000)] public string? TotpSecret { get; set; }
    /// <summary>Chu kỳ 30 giây của mã đã dùng gần nhất, chặn dùng lại một mã.</summary>
    [JsonIgnore] public long TotpLastStep { get; set; }
    /// <summary>Mã khôi phục dạng băm, cách nhau bởi dấu ;</summary>
    [JsonIgnore, MaxLength(1000)] public string? RecoveryCodes { get; set; }
    [NotMapped] public bool TwoFactor => TotpSecret is not null;
    public DateTime? CreatedAt { get; set; }
    public DateTime? LastLogin { get; set; }
    /// <summary>Bản 1.8: tài khoản thuộc đơn vị nhà thầu / tư vấn giám sát: chỉ thấy các gói thầu có đơn vị này.</summary>
    [MaxLength(64)] public string? OrgId { get; set; }
}

[Table("UserGroups")]
public class UserGroup : EntityBase
{
    [MaxLength(200)] public string Name { get; set; } = "";
    public string? Desc { get; set; }
    public bool Admin { get; set; }
    /// <summary>Bản 1.8.2: tài khoản của nhóm chỉ thấy các dự án đã gán cho chính tài khoản đó (khách hàng, chủ đầu tư); chưa gán dự án nào thì không thấy dự án nào.</summary>
    public bool AssignedOnly { get; set; }
    public Dictionary<string, string> Perms { get; set; } = new();
    public List<string> Scope { get; set; } = new();
}

/// <summary>Hướng dẫn sử dụng trong phần mềm: nội dung, tệp/video đính kèm; mỗi hướng dẫn dành cho một số nhóm người dùng.</summary>
[Table("Guides")]
public class Guide : EntityBase
{
    [MaxLength(300)] public string Title { get; set; } = "";
    [MaxLength(200)] public string? Category { get; set; }
    public string? Content { get; set; }
    /// <summary>Mã các nhóm người dùng được xem; để trống = mọi người dùng.</summary>
    public List<string> Groups { get; set; } = new();
    public int Order { get; set; }
}

/// <summary>Thiết lập hệ thống dạng khóa – giá trị (thông tin đơn vị, nhận diện giao diện…).</summary>
[Table("Settings")]
public class AppSetting
{
    [Key, MaxLength(64)] public string Key { get; set; } = "";
    public string? Value { get; set; }
    public DateTime? UpdatedAt { get; set; }
    [MaxLength(64)] public string? UpdatedBy { get; set; }
}

[Table("Catalogs")]
public class Catalog : EntityBase
{
    [MaxLength(200)] public string Type { get; set; } = "";
    [MaxLength(300)] public string Value { get; set; } = "";
    public int Order { get; set; }
}

[Table("AuditLogs")]
public class AuditLog : EntityBase
{
    public DateTime Ts { get; set; }
    [MaxLength(64)] public string? UserId { get; set; }
    [MaxLength(64)] public string? Username { get; set; }
    [MaxLength(200)] public string? Fullname { get; set; }
    [MaxLength(100)] public string? Action { get; set; }
    [MaxLength(100)] public string? Module { get; set; }
    [MaxLength(500)] public string? Target { get; set; }
    [MaxLength(64)] public string? Ip { get; set; }
    /// <summary>Bản 1.8.9: loại dữ liệu và mã hồ sơ của thao tác, để xem lịch sử thay đổi trên từng hồ sơ.</summary>
    [MaxLength(50)] public string? Collection { get; set; }
    [MaxLength(64)] public string? RecordId { get; set; }
}

/// <summary>Lịch sử trình duyệt hồ sơ (phụ lục hợp đồng, hồ sơ thanh toán, nghiệm thu): ai trình, ai duyệt, trả lại, ý kiến.</summary>
[Table("ApprovalLogs")]
public class ApprovalLog : EntityBase, IHasProject
{
    [MaxLength(50)] public string Collection { get; set; } = "";
    [MaxLength(64)] public string RecordId { get; set; } = "";
    [MaxLength(64)] public string? ProjectId { get; set; }
    [MaxLength(300)] public string? Target { get; set; }
    [MaxLength(50)] public string Action { get; set; } = "";
    [MaxLength(50)] public string? FromStatus { get; set; }
    [MaxLength(50)] public string? ToStatus { get; set; }
    public string? Note { get; set; }
    [MaxLength(64)] public string? By { get; set; }
    [MaxLength(200)] public string? ByName { get; set; }
    public DateTime At { get; set; }
    /// <summary>Bản 1.8: bước hồ sơ đang chờ sau thao tác này (trống khi về soạn thảo hoặc đã xong).</summary>
    [MaxLength(20)] public string? Step { get; set; }
    /// <summary>Người được chuyển đích danh xử lý bước tiếp theo.</summary>
    [MaxLength(64)] public string? Assignee { get; set; }
    [MaxLength(200)] public string? AssigneeName { get; set; }
    /// <summary>Hạn xử lý bước tiếp theo.</summary>
    public DateOnly? Due { get; set; }
    /// <summary>Các bước của lần chuyển duyệt (ghi ở lần chuyển duyệt đầu tiên, giữ nguyên khi quản trị đổi quy trình).</summary>
    public string? Route { get; set; }
}

[Table("StoredFiles")]
public class StoredFile
{
    [Key, MaxLength(64)] public string Id { get; set; } = "";
    [MaxLength(300)] public string FileName { get; set; } = "";
    [MaxLength(200)] public string ContentType { get; set; } = "application/octet-stream";
    public long Size { get; set; }
    [MaxLength(300)] public string RelPath { get; set; } = "";
    [MaxLength(64)] public string? UploadedBy { get; set; }
    public DateTime UploadedAt { get; set; }
}

/// <summary>Tệp đính kèm của một bản ghi nghiệp vụ (dùng chung cho mọi màn hình). Xóa = chuyển vào thùng rác 30 ngày.</summary>
[Table("Attachments")]
public class Attachment
{
    [Key, MaxLength(64)] public string Id { get; set; } = "";
    [MaxLength(40)] public string Collection { get; set; } = "";
    [MaxLength(64)] public string RecordId { get; set; } = "";
    [MaxLength(64)] public string? ProjectId { get; set; }
    /// <summary>Loại tài liệu (vd: Hợp đồng đã ký, Biên bản nghiệm thu).</summary>
    [MaxLength(200)] public string? Kind { get; set; }
    /// <summary>Tham chiếu phụ trong bản ghi (vd: đợt nghiệm thu, ngày cập nhật tiến độ).</summary>
    [MaxLength(100)] public string? Ref { get; set; }
    [MaxLength(64)] public string FileId { get; set; } = "";
    [MaxLength(300)] public string FileName { get; set; } = "";
    [MaxLength(200)] public string ContentType { get; set; } = "application/octet-stream";
    public long Size { get; set; }
    [MaxLength(200)] public string? UploadedBy { get; set; }
    public DateTime UploadedAt { get; set; }
    public DateTime? DeletedAt { get; set; }
    [MaxLength(200)] public string? DeletedBy { get; set; }
}
