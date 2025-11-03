/**
 * @file services.Calendar.js
 * @description Lớp dịch vụ quản lý tất cả các tương tác với Google Calendar.
 * Bao gồm logic tự động tạo và phục hồi (self-healing) cho Calendar.
 */

class CalendarService {
  /**
   * Lấy về đối tượng Calendar đang được sử dụng.
   * Đây là hàm cốt lõi của logic "Tự phục hồi".
   * @private
   * @returns {GoogleAppsScript.Calendar.Calendar} Đối tượng Calendar hợp lệ.
   */
  static _getCalendar() {
    const properties = PropertiesService.getScriptProperties();
    const calendarId = properties.getProperty(
      SCRIPT_PROPERTIES_KEYS.CALENDAR_ID,
    );

    if (calendarId) {
      try {
        const calendar = CalendarApp.getCalendarById(calendarId);
        calendar.getName();
        return calendar;
      } catch (e) {
        LoggerService.log(
          `Không thể truy cập Calendar ID ${calendarId}. ID hỏng sẽ bị xóa.`,
          "ERROR",
          "SelfHealing",
        );
        properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.CALENDAR_ID);
        EmailService.sendResourceNotFoundErrorEmail("Calendar", calendarId);
      }
    }

    LoggerService.log("Tạo Google Calendar mới...", "INFO", "SelfHealing");
    const newCalendar = CalendarApp.createCalendar("Lịch Học LHU [Tự động]");
    const newId = newCalendar.getId();
    properties.setProperty(SCRIPT_PROPERTIES_KEYS.CALENDAR_ID, newId);

    LoggerService.log(
      `Đã tạo Calendar mới ID: ${newId}. Cần chạy Reset để đồng bộ lại dữ liệu.`,
      "WARN",
      "SelfHealing",
    );

    return newCalendar;
  }

  /**
   * Xây dựng chi tiết sự kiện (tiêu đề, mô tả, link check-in) từ dữ liệu thô.
   * @private
   */
  static _buildEventDetails(eventData) {
    const properties = PropertiesService.getScriptProperties();
    const customWebAppUrl = properties.getProperty(
      SCRIPT_PROPERTIES_KEYS.WEBAPP_URL,
    );

    const webAppUrl = customWebAppUrl || ScriptApp.getService().getUrl();
    const checkinLink = `${webAppUrl}?page=checkin&hash=${eventData.eventHash}`;
    const title = `[${eventData.TenPhong}] ${eventData.TenMonHoc}`;
    const loaiBuoi = eventData.Type === 0 ? "Lý thuyết" : "Thực hành";

    const description = `--- CHI TIẾT BUỔI HỌC ---
Môn học: ${eventData.TenMonHoc}
Lớp học phần: ${eventData.TenNhom}
Giáo viên: ${eventData.GiaoVien}

Địa điểm: ${eventData.TenPhong} (${eventData.TenCoSo})
Loại: ${loaiBuoi}

--- TƯƠNG TÁC ---
➡️ <a href="${checkinLink}">Nhấn vào đây để Check-in</a>
--- THAM KHẢO ---
➡️ <a href="${OFFICIAL_SCHEDULE_URL}">Xem lịch gốc của trường</a>
➡️ <a href="${webAppUrl}">Truy cập Bảng điều khiển</a>`.trim();

    const options = { description: description };

    const offStatuses = [1, 2]; // Dùng số (Number) thay vì chuỗi (String) để an toàn
    if (offStatuses.includes(eventData.TinhTrang)) {
      options.color = CalendarApp.EventColor.RED;
    }

    return { title, options };
  }

  // FIX: Hàm mới để chuẩn bị các lô, tách lô đầu tiên ra
  static prepareBatches(eventsData) {
    if (!eventsData || eventsData.length === 0) {
      return { firstBatch: [], remainingBatches: [] };
    }

    const properties = PropertiesService.getScriptProperties();
    const batchSize = parseInt(
      properties.getProperty(SCRIPT_PROPERTIES_KEYS.EVENT_BATCH_SIZE) ||
        DEFAULT_SETTINGS.EVENT_BATCH_SIZE,
    );

    const batches = [];
    for (let i = 0; i < eventsData.length; i += batchSize) {
      batches.push(eventsData.slice(i, i + batchSize));
    }

    LoggerService.log(
      `CalendarService: Đã chia ${eventsData.length} sự kiện thành ${batches.length} lô.`,
      "INFO",
      "BatchProcessing",
    );

    const firstBatch = batches.shift() || [];
    return { firstBatch: firstBatch, remainingBatches: batches };
  }

  static deleteEventsInBatch(eventIds) {
    if (!eventIds || eventIds.length === 0) {
      LoggerService.log(
        "Không có sự kiện nào được yêu cầu xóa.",
        "INFO",
        "Reset",
      );
      return { success: true, message: "Không có sự kiện nào để xóa." };
    }

    const properties = PropertiesService.getScriptProperties();
    const batchSize = parseInt(
      properties.getProperty(SCRIPT_PROPERTIES_KEYS.EVENT_BATCH_SIZE) ||
        DEFAULT_SETTINGS.EVENT_BATCH_SIZE,
    );

    const batches = [];
    for (let i = 0; i < eventIds.length; i += batchSize) {
      const batchIds = eventIds.slice(i, i + batchSize);
      batches.push({ ids: batchIds, attempt: 1 });
    }

    properties.setProperty(
      SCRIPT_PROPERTIES_KEYS.DELETION_QUEUE,
      JSON.stringify(batches),
    );

    cleanupTriggers(HANDLER_FUNCTIONS.PROCESS_DELETION_BATCH);

    ScriptApp.newTrigger(HANDLER_FUNCTIONS.PROCESS_DELETION_BATCH)
      .timeBased()
      .after(10 * 1000)
      .create();

    LoggerService.log(
      `Đã chia ${eventIds.length} sự kiện cần xóa thành ${batches.length} lô. Bắt đầu xử lý nền...`,
      "INFO",
      "Reset",
    );
    return {
      success: true,
      message: `Bắt đầu xóa ${eventIds.length} sự kiện trong nền...`,
    };
  }

  static clearSystemEvents(eventIds) {
    if (!eventIds || eventIds.length === 0) return;
    const calendar = this._getCalendar();

    let deletedCount = 0;
    for (const eventId of eventIds) {
      if (!eventId) continue;
      try {
        const event = calendar.getEventById(eventId);
        if (event) {
          event.deleteEvent();
          deletedCount++;
          Utilities.sleep(300);
        }
      } catch (e) {
        LoggerService.log(
          `Lỗi nhỏ khi xóa sự kiện ID ${eventId} (có thể đã bị xóa): ${e.message}`,
          "WARN",
          "Calendar",
        );
      }
    }
    LoggerService.log(
      `Đã xóa thành công ${deletedCount} sự kiện trong lô.`,
      "INFO",
      "Calendar",
    );
  }

  static deleteAndRecreateCalendar() {
    const properties = PropertiesService.getScriptProperties();
    const calendarId = properties.getProperty(
      SCRIPT_PROPERTIES_KEYS.CALENDAR_ID,
    );

    if (calendarId) {
      try {
        const calendar = CalendarApp.getCalendarById(calendarId);
        calendar.deleteCalendar();
        LoggerService.log(
          `Đã xóa thành công Calendar cũ ID: ${calendarId}`,
          "INFO",
          "Reset",
        );
      } catch (e) {
        LoggerService.log(
          `Lỗi khi xóa Calendar cũ ID ${calendarId}: ${e.message}`,
          "WARN",
          "Reset",
        );
      }
    }
    properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.CALENDAR_ID);
    LoggerService.log("Đang yêu cầu tạo Calendar mới...", "INFO", "Reset");
    this._getCalendar();
  }
}
