/**
 * @file controllers.Checkin.js
 * @description Controller xử lý các yêu cầu cho luồng check-in.
 */

/**
 * Hàm tiện ích an toàn để chuyển đổi một đối tượng sự kiện, đảm bảo tất cả các trường
 * ngày tháng đều là chuỗi ISO, tránh lỗi tuần tự hóa.
 * @param {object} event - Đối tượng sự kiện thô từ Sheet.
 * @returns {object} Đối tượng sự kiện đã được "làm sạch".
 */
function _sanitizeEventForClient(event) {
  if (!event) return null;
  const sanitizedEvent = { ...event };
  // Chuyển đổi các trường Date tiềm năng sang chuỗi ISO
  if (sanitizedEvent.ThoiGianBD && sanitizedEvent.ThoiGianBD instanceof Date) {
    sanitizedEvent.ThoiGianBD = sanitizedEvent.ThoiGianBD.toISOString();
  }
  if (sanitizedEvent.ThoiGianKT && sanitizedEvent.ThoiGianKT instanceof Date) {
    sanitizedEvent.ThoiGianKT = sanitizedEvent.ThoiGianKT.toISOString();
  }
  if (
    sanitizedEvent.lastUpdated &&
    sanitizedEvent.lastUpdated instanceof Date
  ) {
    sanitizedEvent.lastUpdated = sanitizedEvent.lastUpdated.toISOString();
  }
  return sanitizedEvent;
}

/**
 * THAY THẾ: Hàm này không còn được sử dụng.
 */
function controllers_Checkin_getEventForCheckin(eventHash) {
  return { error: "Hàm đã lỗi thời, vui lòng sử dụng getSubjectDetails." };
}

/**
 * NÂNG CẤP: "Siêu hàm" lấy toàn bộ thông tin liên quan đến một môn học.
 */
function controllers_Checkin_getSubjectDetails(eventHash) {
  if (!eventHash) {
    Logger.log("getSubjectDetails: Lỗi - không có eventHash.");
    return { error: "Không tìm thấy mã định danh sự kiện." };
  }
  Logger.log(`getSubjectDetails: Bắt đầu xử lý cho hash: ${eventHash}`);

  try {
    const allData = SheetService.getAllData(SHEET_NAMES.PROCESSED_SCHEDULE);

    if (!allData || !Array.isArray(allData)) {
      Logger.log("getSubjectDetails: Lỗi - SheetService không trả về mảng.");
      return { error: "Không thể đọc dữ liệu từ cơ sở dữ liệu." };
    }
    Logger.log(`getSubjectDetails: Đã tải ${allData.length} dòng từ Sheet.`);

    const currentEvent = allData.find((row) => row.eventHash === eventHash);

    if (!currentEvent) {
      Logger.log(
        `getSubjectDetails: Lỗi - Không tìm thấy sự kiện có hash: ${eventHash}`,
      );
      return { error: "Sự kiện không tồn tại hoặc đã bị thay đổi." };
    }
    Logger.log(
      `getSubjectDetails: Đã tìm thấy sự kiện: ${currentEvent.TenMonHoc}`,
    );

    // THAY ĐỔI: Sử dụng Tên Môn học để gom nhóm
    const subjectName = currentEvent.TenMonHoc;
    if (!subjectName) {
      Logger.log(
        `getSubjectDetails: Lỗi - Sự kiện hash ${eventHash} thiếu tên môn học.`,
      );
      return { error: "Dữ liệu sự kiện bị lỗi (thiếu tên môn học)." };
    }
    Logger.log(`getSubjectDetails: Tên môn học là "${subjectName}".`);

    const allEventsInSubject = allData
      .filter((row) => row.TenMonHoc === subjectName) // Lọc theo Tên Môn học
      .sort((a, b) => new Date(a.ThoiGianBD) - new Date(b.ThoiGianBD));
    Logger.log(
      `getSubjectDetails: Đã tìm thấy ${allEventsInSubject.length} buổi học trong môn.`,
    );

    const stats = { present: 0, absent: 0, unchecked: 0, total: 0 };
    allEventsInSubject.forEach((event) => {
      stats.total++;
      if (event.daCheckIn === true || event.daCheckIn === "true")
        stats.present++;
      else if (event.daCheckIn === false || event.daCheckIn === "false")
        stats.absent++;
      else stats.unchecked++;
    });
    Logger.log(`getSubjectDetails: Thống kê: ${JSON.stringify(stats)}`);

    const safeCurrentEvent = _sanitizeEventForClient(currentEvent);
    const safeAllEvents = allEventsInSubject.map(_sanitizeEventForClient);

    const finalPayload = {
      currentEvent: safeCurrentEvent,
      allEventsInSubject: safeAllEvents,
      stats: stats,
    };
    Logger.log("getSubjectDetails: Hoàn tất, chuẩn bị trả về dữ liệu.");    
    return finalPayload;
  } catch (e) {
    Logger.log(
      `Lỗi nghiêm trọng khi lấy chi tiết môn học: ${e.message} \nStack: ${e.stack}`,
    );
    return { error: "Có lỗi xảy ra khi truy vấn dữ liệu." };
  }
}

/**
 * Được gọi từ client-side để cập nhật trạng thái check-in mới.
 */
function controllers_Checkin_setCheckinStatus(eventHash, status) {
  if (!eventHash) {
    return { success: false, message: "Thiếu mã sự kiện." };
  }

  try {
    const success = SheetService.updateCellByHash(
      SHEET_NAMES.PROCESSED_SCHEDULE,
      eventHash,
      "daCheckIn",
      status,
    );

    if (success) {
      const statusText = status ? "CÓ MẶT" : "VẮNG MẶT";
      LoggerService.log(
        `Đã điểm danh '${statusText}' cho sự kiện ${eventHash}.`,
        "INFO",
        "Checkin",
      );
      return {
        success: true,
        message: `Đã cập nhật trạng thái: ${statusText}`,
      };
    } else {
      return { success: false, message: "Không tìm thấy sự kiện để cập nhật." };
    }
  } catch (e) {
    Logger.log(
      `Lỗi nghiêm trọng khi cập nhật trạng thái check-in: ${e.message}`,
    );
    return { success: false, message: "Có lỗi xảy ra phía máy chủ." };
  }
}
