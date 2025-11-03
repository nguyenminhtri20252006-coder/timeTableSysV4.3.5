/**
 * @file services.Gemini.js
 * @description Service chuyên trách giao tiếp với Google AI (Gemini API).
 * Module này đóng gói toàn bộ logic cần thiết để gửi yêu cầu và xử lý
 * phản hồi từ Gemini, tách biệt hoàn toàn logic AI khỏi các quy trình nghiệp vụ khác.
 */
class GeminiService {
  /**
   * Định dạng một đối tượng sự kiện thành chuỗi văn bản cho prompt.
   * @private
   */
  static _formatEventForPrompt(event) {
    const startTime = new Date(event.ThoiGianBD);
    const day = startTime.toLocaleDateString("vi-VN", {
      weekday: "long",
      day: "numeric",
      month: "numeric",
    });
    const time = startTime.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    });

    // ======================================================
    // LOGIC SỬA BẮT ĐẦU TỪ ĐÂY
    // ======================================================
    // Thêm một nhãn (tag) nếu đây là sự kiện "Báo nghỉ"
    // để LLM có thể hiểu và diễn giải chính xác.
    let statusTag = "";
    const offStatuses = [1, 2]; // 1: Đã hủy, 2: Tạm nghỉ
    if (offStatuses.includes(event.TinhTrang)) {
      statusTag = "[LỊCH BÁO NGHỈ] ";
    }
    // ======================================================
    // LOGIC SỬA KẾT THÚC TẠI ĐÂY
    // ======================================================

    return `- ${statusTag}${event.TenMonHoc} (Phòng ${event.TenPhong}) lúc ${time} ngày ${day}.`;
  }

  /**
   * Gửi danh sách thay đổi đến Gemini API và nhận về bản tóm tắt.
   * @param {Array<object>} newEvents - Danh sách sự kiện mới.
   * @param {Array<object>} deletedEvents - Danh sách sự kiện bị hủy.
   * @param {string} style - Phong cách ("Ngắn gọn" hoặc "Chi tiết").
   * @param {string} customRequest - Yêu cầu tùy chỉnh của người dùng.
   * @returns {string} Nội dung email do AI tạo ra.
   */
  static summarizeChanges(
    newEvents,
    deletedEvents,
    style = "Chi tiết",
    customRequest = "",
  ) {
    const properties = PropertiesService.getScriptProperties();
    const apiKey = properties.getProperty(
      SCRIPT_PROPERTIES_KEYS.GEMINI_API_KEY,
    );
    if (!apiKey) throw new Error("Gemini API Key chưa được cấu hình.");

    // FIX: Cập nhật URL và model theo phiên bản mới nhất
    const url =
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" +
      apiKey;

    const addedText =
      newEvents.length > 0
        ? `**Các buổi học mới được thêm:**\n${newEvents
            .map(this._formatEventForPrompt)
            .join("\n")}`
        : "";
    const deletedText =
      deletedEvents.length > 0
        ? `**Các buổi học đã bị hủy:**\n${deletedEvents
            .map(this._formatEventForPrompt)
            .join("\n")}`
        : "";

    // GIỮ NGUYÊN PROMPT HIỆN TẠI CỦA HỆ THỐNG
    const prompt = `
      Bạn là một trợ lý sinh viên, nhiệm vụ của bạn là viết một email thông báo về thay đổi lịch học dựa trên dữ liệu được cung cấp.

      **YÊU CẦU CỦA NGƯỜI DÙNG:**
      ${customRequest || "Hãy viết một cách thân thiện và thông báo rõ ràng."}

      **QUY TẮC ĐỊNH DẠNG:**
      1. ĐỊNH DẠNG ĐẦU RA: Chỉ trả về văn bản thuần túy (plain text). TUYỆT ĐỐI KHÔNG sử dụng cú pháp Markdown.
      2. PHONG CÁCH: ${style}.
         - Nếu là "Chi tiết": Liệt kê tất cả các thay đổi.
         - Nếu là "Ngắn gọn": Chỉ tóm tắt số lượng thay đổi (bao nhiêu buổi thêm, bao nhiêu buổi hủy).
      3. CẤU TRÚC: Cố gắng nhóm các thay đổi theo môn học và nhận diện các trường hợp "dời lịch" nếu có thể.

      **Dữ liệu thay đổi:**
      ${addedText}
      ${deletedText}
    `;

    // FIX: Áp dụng payload và cấu hình theo chuẩn mới
    const payload = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.5,
        topP: 0.95,
        topK: 40,
        maxOutputTokens: 1024,
      },
    };

    const options = {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    };

    // DEBUG: Ghi lại prompt đầy đủ trước khi gửi
    LoggerService.log(`Đang gửi yêu cầu đến Gemini...`, "INFO", "Gemini_Debug");
    LoggerService.log(
      `PROMPT GỬI ĐI:\n---\n${prompt}\n---`,
      "INFO",
      "Gemini_Debug",
    );

    try {
      const response = UrlFetchApp.fetch(url, options);
      const responseCode = response.getResponseCode();
      const responseText = response.getContentText();

      // DEBUG: Ghi lại phản hồi thô từ API
      LoggerService.log(
        `PHẢN HỒI THÔ TỪ GEMINI (HTTP ${responseCode}):\n---\n${responseText}\n---`,
        "INFO",
        "Gemini_Debug",
      );

      if (responseCode !== 200) {
        LoggerService.log(
          `Lỗi HTTP ${responseCode}: ${responseText}`,
          "ERROR",
          "Gemini",
        );
        throw new Error(
          `Lỗi từ API Gemini (HTTP ${responseCode}). Vui lòng kiểm tra lại API Key.`,
        );
      }

      const json = JSON.parse(responseText);

      if (json.candidates && json.candidates[0]?.content?.parts?.[0]) {
        LoggerService.log(
          "Đã nhận được tóm tắt từ Gemini thành công.",
          "INFO",
          "Gemini",
        );
        return json.candidates[0].content.parts[0].text;
      } else {
        const errorMessage = json.error
          ? json.error.message
          : "Không có nội dung hợp lệ trong phản hồi.";
        LoggerService.log(
          `Lỗi Gemini: Phản hồi không hợp lệ. Chi tiết: ${errorMessage}`,
          "ERROR",
          "Gemini",
          section,
        );
        throw new Error(errorMessage);
      }
    } catch (e) {
      LoggerService.log(
        `Lỗi nghiêm trọng khi gọi API Gemini: ${e.toString()}`,
        "ERROR",
        "Gemini",
      );
      throw e; // Ném lại lỗi để controller xử lý
    }
  }
}
