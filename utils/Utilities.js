/**
 * @file utils.Utilities.js
 * @description Chứa các hàm tiện ích chung, độc lập, được sử dụng trong toàn bộ dự án.
 */

// =====================================================================================
// HÀM HASHING - TẠO MÃ ĐỊNH DANH DUY NHẤT CHO SỰ KIỆN
// =====================================================================================

/**
 * Tạo ra một chuỗi hash (mã định danh) duy nhất cho một sự kiện dựa trên các thuộc tính cốt lõi.
 * Bất kỳ thay đổi nào trong các thuộc tính này (môn học, thời gian, địa điểm) sẽ tạo ra một hash khác.
 * Điều này là nền tảng cho việc so sánh và phát hiện thay đổi.
 * @param {object} eventData - Đối tượng sự kiện lấy từ API.
 * @returns {string} Một chuỗi MD5 hash.
 */
function createEventHash(eventData) {
  const coreProperties = [
    eventData.MaMonHoc,
    eventData.TenNhom,
    eventData.ToThucHanh,
    eventData.ThoiGianBD,
    eventData.ThoiGianKT,
    eventData.TenPhong,
    eventData.TenCoSo,
    eventData.GiaoVien,
    eventData.Type,
    eventData.TinhTrang,
  ];

  const stringToHash = coreProperties.join("|");
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.MD5,
    stringToHash,
    Utilities.Charset.UTF_8,
  );

  // Chuyển đổi mảng byte thành chuỗi hex
  return digest
    .map((byte) => {
      const hex = (byte & 0xff).toString(16);
      return hex.length === 1 ? "0" + hex : hex;
    })
    .join("");
}

// =====================================================================================
// HÀM TIỆN ÍCH VỀ THỜI GIAN
// =====================================================================================

/**
 * Lấy đối tượng Date hiện tại theo múi giờ Việt Nam.
 * @returns {Date} Đối tượng Date đã được điều chỉnh theo múi giờ VN.
 */
function getVietnamTime() {
  return new Date(); // Apps Script V8 runtime mặc định theo múi giờ của script (đã set trong appsscript.json)
}

/**
 * Định dạng một đối tượng Date thành chuỗi "HH:mm".
 * @param {Date} date - Đối tượng Date cần định dạng.
 * @returns {string} Chuỗi thời gian theo định dạng "HH:mm".
 */
function formatToHourMinute(date) {
  return Utilities.formatDate(date, TIMEZONE, "HH:mm");
}

/**
 * Làm tròn một chuỗi thời gian (ví dụ: "07:08") xuống mốc 15 phút gần nhất.
 * Ví dụ: "07:08" -> "07:00", "07:50" -> "07:45", "07:15" -> "07:15".
 * @param {string} timeString - Chuỗi thời gian đầu vào, định dạng "HH:mm".
 * @returns {string} Chuỗi thời gian đã được làm tròn.
 */
function roundTimeDownTo15Minutes(timeString) {
  if (!timeString || !/^\d{2}:\d{2}$/.test(timeString)) {
    return ""; // Trả về rỗng nếu định dạng không hợp lệ
  }

  const [hours, minutes] = timeString.split(":").map(Number);

  const roundedMinutes = Math.floor(minutes / 15) * 15;

  const formattedHours = hours.toString().padStart(2, "0");
  const formattedMinutes = roundedMinutes.toString().padStart(2, "0");

  return `${formattedHours}:${formattedMinutes}`;
}
/**
 * @description So sánh hai danh sách sự kiện thuần túy dựa trên eventHash.
 * @param {Array<object>} newEvents - Danh sách sự kiện mới từ API (đã có hash).
 * @param {Array<object>} oldEvents - Danh sách sự kiện cũ từ Google Sheet.
 * @returns {{eventsToAdd: Array, eventsToDelete: Array}}
 */
function diffSchedules(newEvents, oldEvents) {
  const oldHashes = new Set(oldEvents.map((e) => e.eventHash));
  const newHashes = new Set(newEvents.map((e) => e.eventHash));

  const eventsToAdd = newEvents.filter((e) => !oldHashes.has(e.eventHash));
  const eventsToDelete = oldEvents.filter((e) => !newHashes.has(e.eventHash));

  Logger.log(
    `Diff Result: ${eventsToAdd.length} Add, ${eventsToDelete.length} Delete.`,
  );
  return { eventsToAdd, eventsToDelete };
}

class LoggerService {
  /**
   * Ghi log đồng thời vào Execution Log và Script Properties (cho Live Console).
   * @param {string} message - Nội dung log.
   * @param {'INFO' | 'WARN' | 'ERROR'} level - Mức độ của log.
   * @param {string} context - Ngữ cảnh xảy ra log.
   */
  static log(message, level = "INFO", context = "General") {
    // THAY ĐỔI 1: Ghi log ra Execution Log mặc định của Apps Script để debug
    const formattedMessage = `[${level}] [${context}] - ${message}`;
    Logger.log(formattedMessage);

    const properties = PropertiesService.getScriptProperties();
    const logEntry = {
      timestamp: new Date().toISOString(),
      level: level,
      message: message,
      context: context,
    };

    // --- 1. Cập nhật vào Script Properties cho "Live Console" (GIỮ NGUYÊN) ---
    try {
      const liveLogKey = "SYSTEM_LIVE_LOG";
      let liveLogs = [];
      const currentLogsJson = properties.getProperty(liveLogKey);
      if (currentLogsJson) {
        liveLogs = JSON.parse(currentLogsJson);
      }

      liveLogs.unshift(logEntry);

      // NÂNG CẤP: Tăng giới hạn log lên 20 dòng
      if (liveLogs.length > 20) {
        liveLogs.pop();
      }

      properties.setProperty(liveLogKey, JSON.stringify(liveLogs));
    } catch (e) {
      // Sử dụng console.error vì Logger.log có thể gây vòng lặp nếu PropertiesService lỗi
      console.error("Lỗi khi ghi live log vào Properties: " + e.message);
    }

    // --- 2. Ghi vào Google Sheets (ĐÃ XÓA BỎ) ---
  }
}
