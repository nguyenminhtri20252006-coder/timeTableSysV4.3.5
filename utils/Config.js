/**
 * @file utils.Config.js
 * @description Module tập trung toàn bộ các hằng số cấu hình và khóa (key)
 * lưu trữ cho hệ thống. Việc quản lý tập trung giúp dễ dàng bảo trì và thay đổi
 * cài đặt mà không cần chỉnh sửa logic ở nhiều nơi.
 */

// =====================================================================================
// CẤU HÌNH KIỂM THỬ (MOCK API)
// =====================================================================================
/**
 * @description Chọn nguồn lấy dữ liệu API.
 * 1. "PRODUCTION": (Mặc định) Gọi API thật của LHU.
 * 2. "EXTERNAL_MOCK": Gọi đến Mock API Server (Google Sheet) của bạn.
 * 3. "INTERNAL_MOCK": Gọi hàm _getMockScheduleData() (dữ liệu hard-code) bên trong Api.js.
 */
const API_SOURCE_MODE = "EXTERNAL_MOCK";

// =====================================================================================
// KHÓA LƯU TRỮ TRÊN SCRIPT PROPERTIES
// =====================================================================================
/**
 * @description Định nghĩa tất cả các khóa (key) được sử dụng để lưu trữ dữ liệu
 * trên ScriptProperties. Sử dụng hằng số giúp tránh lỗi chính tả và dễ dàng
 * tìm kiếm, thay thế trên toàn bộ dự án.
 */
const SCRIPT_PROPERTIES_KEYS = {
  STUDENT_ID: "STUDENT_ID",
  EMAIL: "EMAIL",
  SPREADSHEET_ID: "SPREADSHEET_ID",
  CALENDAR_ID: "CALENDAR_ID",
  WEBAPP_URL: "WEBAPP_URL",

  // Cài đặt AI
  GEMINI_API_KEY: "GEMINI_API_KEY",
  GEMINI_TONE: "GEMINI_TONE", // Phong cách (Ngắn gọn / Chi tiết)
  GEMINI_CUSTOM_PROMPT: "GEMINI_CUSTOM_PROMPT", // Yêu cầu tùy chỉnh của người dùng

  // Cài đặt nâng cao
  PAGE_SIZE: "PAGE_SIZE",
  MAX_RETRIES: "MAX_RETRIES",
  RETRY_DELAY_SECONDS: "RETRY_DELAY_SECONDS",
  SYNC_START_DATE: "SYNC_START_DATE",

  // Cài đặt xử lý theo lô (Batch Processing)
  EVENT_BATCH_SIZE: "EVENT_BATCH_SIZE",
  BATCH_DELAY_MINUTES: "BATCH_DELAY_MINUTES",

  // Cài đặt trigger đồng bộ tự động
  SYNC_TIMES: "SYNC_TIMES",
  IS_AUTO_SYNC_ACTIVE: "IS_AUTO_SYNC_ACTIVE",

  // Quản lý trạng thái và hàng đợi hệ thống
  SYSTEM_STATE: "SYSTEM_STATE",
  SYSTEM_STATUS_MESSAGE: "SYSTEM_STATUS_MESSAGE",
  BATCH_QUEUE: "BATCH_QUEUE",
   TOTAL_BATCHES: "TOTAL_BATCHES",

  // THÊM: Hàng đợi và hành động cho luồng Xóa
  DELETION_QUEUE: "DELETION_QUEUE",
  POST_DELETION_ACTION: "POST_DELETION_ACTION",

  // Self-healing & Giao tiếp
  LAST_RESOURCE_ERROR_EMAIL_SENT: "LAST_RESOURCE_ERROR_EMAIL_SENT",
};

// =====================================================================================
// CẤU HÌNH GOOGLE SHEETS
// =====================================================================================

const SHEET_NAMES = {
  PROCESSED_SCHEDULE: "LichHoc_DaXuLy", // Sheet chính, cơ sở dữ liệu ổn định
  CURRENT_SCHEDULE: "LichHoc_HienTai", // Sheet tạm, để so sánh và chuẩn bị dữ liệu
};

/**
 * @description Định nghĩa tiêu đề cho các cột trong sheet. Thứ tự này quyết định
 * thứ tự cột được tạo ra, là nền tảng cho mọi thao tác đọc/ghi dữ liệu.
 */
const SHEET_HEADERS = [
  "eventHash",
  "googleCalendarEventId",
  "daCheckIn",
  "lastUpdated",
  "MaMonHoc",
  "TenMonHoc",
  "TenNhom",
  "ToThucHanh",
  "ThoiGianBD",
  "ThoiGianKT",
  "SoTietBuoi",
  "TenPhong",
  "TenCoSo",
  "GiaoVien",
  "SoTinChi",
  "MaLopHoc",
  "Type",
  "TinhTrang",
  "calenType",
];

// =====================================================================================
// CẤU HÌNH MẶC ĐỊNH CỦA HỆ THỐNG
// =====================================================================================

const DEFAULT_SETTINGS = {
  PAGE_SIZE: 100,
  MAX_RETRIES: 3,
  RETRY_DELAY_SECONDS: 10,
  SYNC_TIMES: JSON.stringify(["07:00", "12:00", "18:00"]),
  EVENT_BATCH_SIZE: 40,
  BATCH_DELAY_MINUTES: 2,
};

// =====================================================================================
// CẤU HÌNH API & TRIGGER
// =====================================================================================

const API_URL =
  "https://tapi.lhu.edu.vn/calen/auth/XemLich_LichSinhVien";

// Mock API: =========================================
const MOCK_API_URL =
  "https://script.google.com/macros/s/AKfycbw1fW8omg0I4x2Rd4GBOeybwWUBKAdUkdSl2PDKIdphKaveedGjUCPbVLVXmwZ8bVl1/exec";

/**
 * @description Tên các hàm controller sẽ được gọi bởi trigger. Dùng hằng số
 * để khi đổi tên hàm chỉ cần sửa ở một nơi duy nhất.
 */
const HANDLER_FUNCTIONS = {
  AUTO_SYNC_TRIGGER: "controllers_Main_triggerHandler",
  PROCESS_BATCH: "controllers_Main_processEventBatch",
  // THÊM: Tên hàm xử lý cho luồng Xóa
  PROCESS_DELETION_BATCH: "controllers_Main_processEventDeletionBatch",
};

const TRIGGER_INTERVAL_MINUTES = 15;
const TIMEZONE = "Asia/Ho_Chi_Minh";
const OFFICIAL_SCHEDULE_URL = "https://calen.lhu.edu.vn/xem-lich-sinh-vien";

