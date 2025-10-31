/**
 * @file controllers.Main.js
 * @description Controller chính của ứng dụng, điều phối các tác vụ.
 */

// =====================================================================================
// HÀM QUẢN LÝ TRẠNG THÁI VÀ KHÓA HỆ THỐNG
// =====================================================================================

function runLockedTask(context, action) {
    const properties = PropertiesService.getScriptProperties();
    const currentState = properties.getProperty(
      SCRIPT_PROPERTIES_KEYS.SYSTEM_STATE,
    );
  
    if (currentState === "PROCESSING") {
      LoggerService.log(
        "Yêu cầu bị từ chối do hệ thống đang bận.",
        "WARN",
        context,
      );
      throw new Error("Hệ thống đang bận. Vui lòng đợi tác vụ trước hoàn tất.");
    }
    if (currentState === "RESOURCE_ERROR") {
      LoggerService.log("Yêu cầu bị từ chối do lỗi tài nguyên.", "WARN", context);
      throw new Error(
        "Hệ thống đang ở trạng thái lỗi tài nguyên. Vui lòng khắc phục trước.",
      );
    }
  
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) {
      LoggerService.log(
        "Không thể thực thi do không lấy được khóa tài nguyên.",
        "WARN",
        context,
      );
      throw new Error(
        "Không thể lấy khóa tài nguyên tạm thời. Vui lòng thử lại.",
      );
    }
  
    try {
      properties.setProperty(SCRIPT_PROPERTIES_KEYS.SYSTEM_STATE, "PROCESSING");
      LoggerService.log(
        `Hệ thống chuyển sang trạng thái [PROCESSING].`,
        "INFO",
        context,
      );
      return action();
    } catch (e) {
      properties.setProperty(SCRIPT_PROPERTIES_KEYS.SYSTEM_STATE, "IDLE");
      LoggerService.log(
        `Lỗi nghiêm trọng: ${e.message}. Hệ thống đã được mở khóa.`,
        "ERROR",
        context,
      );
      EmailService.sendErrorNotification(e, context);
      throw e;
    } finally {
      lock.releaseLock();
    }
  }
  
  // =====================================================================================
  // HÀM ĐƯỢC GỌI TỪ CLIENT-SIDE
  // =====================================================================================
  
  function controllers_Main_getSystemStatus() {
    const properties = PropertiesService.getScriptProperties();
    try {
      const spreadsheetId = properties.getProperty(
        SCRIPT_PROPERTIES_KEYS.SPREADSHEET_ID,
      );
      if (spreadsheetId) SpreadsheetApp.openById(spreadsheetId).getName();
      const calendarId = properties.getProperty(
        SCRIPT_PROPERTIES_KEYS.CALENDAR_ID,
      );
      if (calendarId) CalendarApp.getCalendarById(calendarId).getName();
    } catch (e) {
      properties.setProperty(
        SCRIPT_PROPERTIES_KEYS.SYSTEM_STATE,
        "RESOURCE_ERROR",
      );
    }
    const studentId = properties.getProperty(SCRIPT_PROPERTIES_KEYS.STUDENT_ID);
    const email = properties.getProperty(SCRIPT_PROPERTIES_KEYS.EMAIL);
    return {
      isConfigured: !!(studentId && email),
      isInitialized: !!properties.getProperty(
        SCRIPT_PROPERTIES_KEYS.SPREADSHEET_ID,
      ),
      isAutoSyncActive:
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.IS_AUTO_SYNC_ACTIVE) ===
        "true",
      systemState:
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.SYSTEM_STATE) || "IDLE",
      statusMessage:
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.SYSTEM_STATUS_MESSAGE) ||
        "",
    };
  }
  
  function controllers_Main_getSettings() {
    const properties = PropertiesService.getScriptProperties();
    const syncTimesRaw =
      properties.getProperty(SCRIPT_PROPERTIES_KEYS.SYNC_TIMES) ||
      DEFAULT_SETTINGS.SYNC_TIMES;
    const syncTimes = JSON.parse(syncTimesRaw);
    return {
      studentId: properties.getProperty(SCRIPT_PROPERTIES_KEYS.STUDENT_ID) || "",
      email: properties.getProperty(SCRIPT_PROPERTIES_KEYS.EMAIL) || "",
      syncStartDate:
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.SYNC_START_DATE) || "",
      syncTime1: syncTimes[0] || "",
      syncTime2: syncTimes[1] || "",
      syncTime3: syncTimes[2] || "",
      eventBatchSize:
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.EVENT_BATCH_SIZE) ||
        DEFAULT_SETTINGS.EVENT_BATCH_SIZE,
      batchDelayMinutes:
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.BATCH_DELAY_MINUTES) ||
        DEFAULT_SETTINGS.BATCH_DELAY_MINUTES,
      geminiApiKey:
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.GEMINI_API_KEY) || "",
      geminiTone:
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.GEMINI_TONE) || "Chi tiết",
      geminiCustomPrompt:
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.GEMINI_CUSTOM_PROMPT) || "",
    };
  }
  
  // FIX: Trả về trạng thái hệ thống mới nhất ngay sau khi lưu
  function controllers_Main_saveSettings(settings) {
    if (!settings || !settings.studentId || !settings.email) {
      throw new Error("Mã số sinh viên và Email là các trường bắt buộc.");
    }
    const properties = PropertiesService.getScriptProperties();
    const syncTimes = [
      settings.syncTime1,
      settings.syncTime2,
      settings.syncTime3,
    ].filter(Boolean);
    properties.setProperties({
      [SCRIPT_PROPERTIES_KEYS.STUDENT_ID]: settings.studentId.trim(),
      [SCRIPT_PROPERTIES_KEYS.EMAIL]: settings.email.trim(),
      [SCRIPT_PROPERTIES_KEYS.SYNC_START_DATE]: settings.syncStartDate || "",
      [SCRIPT_PROPERTIES_KEYS.SYNC_TIMES]: JSON.stringify(syncTimes),
      [SCRIPT_PROPERTIES_KEYS.EVENT_BATCH_SIZE]:
        settings.eventBatchSize || DEFAULT_SETTINGS.EVENT_BATCH_SIZE,
      [SCRIPT_PROPERTIES_KEYS.BATCH_DELAY_MINUTES]:
        settings.batchDelayMinutes || DEFAULT_SETTINGS.BATCH_DELAY_MINUTES,
      [SCRIPT_PROPERTIES_KEYS.GEMINI_API_KEY]: settings.geminiApiKey
        ? settings.geminiApiKey.trim()
        : "",
      [SCRIPT_PROPERTIES_KEYS.GEMINI_TONE]: settings.geminiTone || "Chi tiết",
      [SCRIPT_PROPERTIES_KEYS.GEMINI_CUSTOM_PROMPT]:
        settings.geminiCustomPrompt || "",
    });
    LoggerService.log("Cài đặt đã được lưu thành công.", "INFO", "Settings");
  
    // Trả về trạng thái mới nhất để UI cập nhật ngay lập tức
    return {
      message: "Lưu cài đặt thành công!",
      newStatus: controllers_Main_getSystemStatus(),
    };
  }
  
  function _unlocked_initializeSystemLogic() {
    const properties = PropertiesService.getScriptProperties();
    LoggerService.log("Bắt đầu luồng Khởi tạo hệ thống...", "INFO", "Initialize");
    // FIX: Gọi _getSpreadsheet với quyền được tạo file (mặc định là true)
    SheetService._getSpreadsheet(true);
    CalendarService._getCalendar();
    LoggerService.log("Đã khởi tạo/xác thực tài nguyên.", "INFO", "Initialize");
  
    if (
      properties.getProperty(SCRIPT_PROPERTIES_KEYS.IS_AUTO_SYNC_ACTIVE) === null
    ) {
      controllers_Main_toggleAutoSync(true);
    }
  
    const startDate =
      properties.getProperty(SCRIPT_PROPERTIES_KEYS.SYNC_START_DATE) ||
      new Date().toISOString().split("T")[0];
    LoggerService.log(
      "Đang tải toàn bộ lịch học từ API...",
      "INFO",
      "Initialize",
    );
    const apiEvents = ApiService.fetchAllSchedulePages(startDate);
    LoggerService.log(
      `Đã tải ${apiEvents.length} sự kiện. Bắt đầu xử lý.`,
      "INFO",
      "Initialize",
    );
    const processedEvents = apiEvents.map((event) => ({
      ...event,
      eventHash: createEventHash(event),
      lastUpdated: new Date().toISOString(),
      daCheckIn: "",
      googleCalendarEventId: "",
    }));
    SheetService.writeToSheet(SHEET_NAMES.PROCESSED_SCHEDULE, processedEvents);
    LoggerService.log(
      "Dữ liệu đã được xử lý. Chuẩn bị tạo sự kiện.",
      "INFO",
      "Initialize",
    );
    
    const { firstBatch, remainingBatches } = CalendarService.prepareBatches(processedEvents);
    
    if (firstBatch.length > 0) {
        LoggerService.log(`Đang xử lý lô đầu tiên (${firstBatch.length} sự kiện) ngay lập tức...`, "INFO", "Initialize");
        _unlocked_processBatchLogic(firstBatch);
    }
  
    if (remainingBatches.length > 0) {
        const properties = PropertiesService.getScriptProperties();
        properties.setProperty(SCRIPT_PROPERTIES_KEYS.BATCH_QUEUE, JSON.stringify(remainingBatches));
        properties.setProperty(SCRIPT_PROPERTIES_KEYS.TOTAL_BATCHES, (remainingBatches.length + 1).toString());
        
        const delay = parseInt(properties.getProperty(SCRIPT_PROPERTIES_KEYS.BATCH_DELAY_MINUTES) || DEFAULT_SETTINGS.BATCH_DELAY_MINUTES);
        cleanupTriggers(HANDLER_FUNCTIONS.PROCESS_BATCH);
        ScriptApp.newTrigger(HANDLER_FUNCTIONS.PROCESS_BATCH)
          .timeBased()
          .after(delay * 60 * 1000)
          .create();
        LoggerService.log(`Đã tạo trigger cho ${remainingBatches.length} lô còn lại.`, "INFO", "Initialize");
    } else {
         handleBatchCompletion(PropertiesService.getScriptProperties());
    }
  
    EmailService._sendInitializationSuccessEmail();
    return `Khởi tạo hoàn tất. Bắt đầu tạo ${processedEvents.length} sự kiện trong nền...`;
  }
  
  function controllers_Main_initializeSystem() {
    return runLockedTask("Initialize", _unlocked_initializeSystemLogic);
  }
  
  function controllers_Main_resetSystem(resetOption) {
    return runLockedTask("Reset", () => {
      LoggerService.log(
        `Bắt đầu luồng Reset (Tùy chọn: ${resetOption})...`,
        "INFO",
        "Reset",
      );
      if (resetOption === 2) {
        CalendarService.deleteAndRecreateCalendar();
        SheetService.clearAllData();
        LoggerService.log("Đã xóa sạch dữ liệu. Chuẩn bị khởi tạo lại.", "INFO", "Reset");
        return _unlocked_initializeSystemLogic();
      } else {
        const allData = SheetService.getAllData(SHEET_NAMES.PROCESSED_SCHEDULE);
        const eventIdsToDelete = allData
          .map((row) => row.googleCalendarEventId)
          .filter(Boolean);
        PropertiesService.getScriptProperties().setProperty(
          SCRIPT_PROPERTIES_KEYS.POST_DELETION_ACTION,
          "INITIALIZE",
        );
        const result = CalendarService.deleteEventsInBatch(eventIdsToDelete);
        return result.message;
      }
    });
  }
  
  function controllers_Main_shutdownSystem() {
    LoggerService.log("!!! KÍCH HOẠT TẮT HỆ THỐNG !!!", "WARN", "Shutdown");
    cleanupTriggers();
    LoggerService.log("Đã xóa tất cả trigger.", "INFO", "Shutdown");
    const properties = PropertiesService.getScriptProperties();
    try {
      const spreadsheetId = properties.getProperty(
        SCRIPT_PROPERTIES_KEYS.SPREADSHEET_ID,
      );
      if (spreadsheetId) DriveApp.getFileById(spreadsheetId).setTrashed(true);
      const calendarId = properties.getProperty(
        SCRIPT_PROPERTIES_KEYS.CALENDAR_ID,
      );
      if (calendarId) CalendarApp.getCalendarById(calendarId).deleteCalendar();
      LoggerService.log("Đã dọn dẹp tài nguyên gốc.", "INFO", "Shutdown");
    } catch (e) {
      LoggerService.log(
        `Lỗi khi dọn dẹp tài nguyên: ${e.message}`,
        "WARN",
        "Shutdown",
      );
    }
    properties.deleteAllProperties();
    LoggerService.log("Đã xóa toàn bộ Script Properties.", "INFO", "Shutdown");
    return "Hệ thống đã được tắt và toàn bộ dữ liệu đã được dọn dẹp.";
  }
  
  function controllers_Main_runIntelligentSync(startDateOption = null) {
    return runLockedTask("IntelligentSync", () => {
      LoggerService.log(
        "Bắt đầu luồng Cập nhật Nhanh...",
        "INFO",
        "IntelligentSync",
      );
      SheetService.repairFutureEventLinks();
      const properties = PropertiesService.getScriptProperties();
      let syncDate = startDateOption || new Date().toISOString().split("T")[0];
      if (startDateOption === "settings") {
        syncDate =
          properties.getProperty(SCRIPT_PROPERTIES_KEYS.SYNC_START_DATE) ||
          new Date().toISOString().split("T")[0];
      }
      const apiEvents = ApiService.fetchAllSchedulePages(syncDate);
      const now = new Date();
      const validApiEvents = apiEvents
        .filter((e) => new Date(e.ThoiGianBD) > now)
        .map((e) => ({ ...e, eventHash: createEventHash(e) }));
      const oldFutureEvents = SheetService.getAllData(
        SHEET_NAMES.PROCESSED_SCHEDULE,
      ).filter((e) => new Date(e.ThoiGianBD) > now);
      const { eventsToAdd, eventsToDelete } = diffSchedules(
        validApiEvents,
        oldFutureEvents,
      );
  
      if (eventsToAdd.length === 0 && eventsToDelete.length === 0) {
        handleBatchCompletion(properties);
        EmailService.sendNoChangeNotificationEmail(apiEvents.length, syncDate);
        return `✅ Đã quét ${apiEvents.length} sự kiện. Lịch học không có thay đổi.`;
      }
  
      const eventIdsToDelete = eventsToDelete
        .map((e) => e.googleCalendarEventId)
        .filter(Boolean);
      if (eventIdsToDelete.length > 0)
        CalendarService.clearSystemEvents(eventIdsToDelete);
      EmailService.sendChangeNotification(eventsToAdd, eventsToDelete);
      SheetService.applyChanges(
        SHEET_NAMES.PROCESSED_SCHEDULE,
        eventsToAdd,
        eventsToDelete,
      );
  
      // *** FIX: THAY THẾ LỜI GỌI HÀM BỊ LỖI BẰNG LOGIC XỬ LÝ HÀNG ĐỢI CHUẨN ***
      
      // 1. Xóa bỏ dòng code lỗi:
      // const batchResult = CalendarService.createEventsInBatch(eventsToAdd); 
      
      // 2. Thêm logic xử lý hàng đợi (batch processing) chính xác:
      const { firstBatch, remainingBatches } = CalendarService.prepareBatches(eventsToAdd);
    
      if (firstBatch.length > 0) {
          LoggerService.log(`Cập nhật nhanh: Đang xử lý lô đầu tiên (${firstBatch.length} sự kiện) ngay lập tức...`, "INFO", "IntelligentSync");
          _unlocked_processBatchLogic(firstBatch);
      }
  
      if (remainingBatches.length > 0) {
          const properties = PropertiesService.getScriptProperties();
          properties.setProperty(SCRIPT_PROPERTIES_KEYS.BATCH_QUEUE, JSON.stringify(remainingBatches));
          properties.setProperty(SCRIPT_PROPERTIES_KEYS.TOTAL_BATCHES, (remainingBatches.length + 1).toString());
          
          const delay = parseInt(properties.getProperty(SCRIPT_PROPERTIES_KEYS.BATCH_DELAY_MINUTES) || DEFAULT_SETTINGS.BATCH_DELAY_MINUTES);
          cleanupTriggers(HANDLER_FUNCTIONS.PROCESS_BATCH);
          ScriptApp.newTrigger(HANDLER_FUNCTIONS.PROCESS_BATCH)
            .timeBased()
            .after(delay * 60 * 1000)
            .create();
          LoggerService.log(`Cập nhật nhanh: Đã tạo trigger cho ${remainingBatches.length} lô còn lại.`, "INFO", "IntelligentSync");
      }
      // *** KẾT THÚC FIX ***
  
      return `Cập nhật hoàn tất: ${eventsToAdd.length} thêm, ${eventsToDelete.length} xóa. Bắt đầu tạo sự kiện trong nền...`;
    });
  }
  
  // *** LỖI GỐC NẰM Ở ĐÂY ***
  // *** FIX: Tái cấu trúc hàm getReportData và getWeeklyChartData để chỉ đọc Sheet MỘT LẦN ***
  // *** ĐỒNG THỜI, "làm sạch" (sanitize) các đối tượng Date trước khi trả về client ***
  
  /**
   * Hàm tiện ích nội bộ để "làm sạch" đối tượng Date thành chuỗi ISO.
   * @param {object | Date} data - Dữ liệu cần làm sạch
   * @returns {string} Chuỗi ISO nếu là Date, ngược lại trả về chính nó.
   */
  function _sanitizeDates(data) {
    if (data instanceof Date) {
      return data.toISOString();
    }
    return data;
  }
  
  /**
   * Lấy dữ liệu biểu đồ tuần TỪ DỮ LIỆU ĐÃ TẢI SẴN (không đọc lại Sheet).
   * @param {Array<object>} allData - Mảng dữ liệu thô từ Sheet.
   * @param {string} weekStartDate - Chuỗi ISO ngày bắt đầu tuần.
   * @returns {Array<Array<string|number>>} Dữ liệu đã định dạng cho Google Charts.
   */
  function controllers_Main_getWeeklyChartData(allData, weekStartDate) {
    if (!weekStartDate || !allData || allData.length === 0) {
      return [];
    }
  
    // *** FIX: Rút gọn tên các cột để tương thích với mobile ***
    const timeData = { "CN": 0, "T2": 0, "T3": 0, "T4": 0, "T5": 0, "T6": 0, "T7": 0 };
    const start = new Date(weekStartDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
  
    const weekData = allData.filter(event => {
        const eventDate = new Date(event.ThoiGianBD);
        return eventDate >= start && eventDate < end;
    });
  
    weekData.forEach((event) => {
      timeData[Object.keys(timeData)[new Date(event.ThoiGianBD).getDay()]]++;
    });
  
    // *** FIX: Chỉ trả về DỮ LIỆU, không trả về HÀNG TIÊU ĐỀ ***
    return Object.entries(timeData);
  }
  
  /**
   * Hàm lấy Báo cáo (ĐÃ SỬA LỖI).
   * Đọc Sheet 1 lần, xử lý, làm sạch Date, và trả về.
   */
  function controllers_Main_getReportData() {
    // Lần đọc Sheet DUY NHẤT
    const allData = SheetService.getAllData(SHEET_NAMES.PROCESSED_SCHEDULE, false); 
    
    if (allData.length === 0) {
      return { error: "Chưa có dữ liệu lịch học để phân tích." };
    }
  
    // *** FIX: "Làm sạch" TOÀN BỘ allData TRƯỚC KHI SỬ DỤNG ***
    // (Đảm bảo không có đối tượng Date nào được gửi về client)
    allData.forEach(event => {
        event.ThoiGianBD = _sanitizeDates(event.ThoiGianBD);
    });
  
    // --- 1. LOGIC BÁO CÁO CHUYÊN CẦN ---
    const attendanceData = {};
    allData.forEach((event) => {
      const subject = event.TenMonHoc;
      if (!attendanceData[subject]) {
        attendanceData[subject] = {
          total: 0, present: 0, absent: 0, unchecked: 0, events: [],
        };
      }
      attendanceData[subject].total++;
      if (event.daCheckIn === true || event.daCheckIn === "true") attendanceData[subject].present++;
      else if (event.daCheckIn === false || event.daCheckIn === "false") attendanceData[subject].absent++;
      else attendanceData[subject].unchecked++;
      attendanceData[subject].events.push({
        daCheckIn: event.daCheckIn, 
        ThoiGianBD: event.ThoiGianBD, // Đã được sanitize ở trên
        TenPhong: event.TenPhong,
      });
    });
    for (const subject in attendanceData) {
      attendanceData[subject].events.sort(
        (a, b) => new Date(a.ThoiGianBD) - new Date(b.ThoiGianBD),
      );
    }
  
    // --- 2. LOGIC PHÂN BỔ LỊCH HỌC (CHỈ CHO TUẦN HIỆN TẠI) ---
    const now = new Date();
    // Lấy ngày đầu tuần (Thứ 2) một cách an toàn
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1); // Thứ 2 là ngày bắt đầu tuần
    const firstDayOfWeek = new Date(now.setDate(diff));
    firstDayOfWeek.setHours(0,0,0,0);
    
    // *** FIX: Truyền `allData` đã tải vào hàm, không đọc lại Sheet ***
    const weeklyChartData = controllers_Main_getWeeklyChartData(allData, firstDayOfWeek.toISOString());
  
  
    // --- 3. LOGIC PHÂN BỔ CƠ SỞ ---
    const locationData = {};
    allData.forEach((event) => {
      locationData[event.TenCoSo || "Không xác định"] =
        (locationData[event.TenCoSo || "Không xác định"] || 0) + 1;
    });
  
    return {
      fullScheduleData: allData, // <-- GỬI TOÀN BỘ DỮ LIỆU VỀ CLIENT
      attendanceData: Object.entries(attendanceData),
      timeChartData: weeklyChartData,
      locationChartData: [ ["Cơ sở", "Số buổi học"], ...Object.entries(locationData) ],
    };
  }
  
  
  // =====================================================================================
  // HÀM NỀN (TRIGGER HANDLERS)
  // =====================================================================================
  
  function cleanupTriggers(handlerFunction) {
    ScriptApp.getProjectTriggers().forEach((trigger) => {
      if (!handlerFunction || trigger.getHandlerFunction() === handlerFunction) {
        ScriptApp.deleteTrigger(trigger);
      }
    });
  }
  
  function controllers_Main_triggerHandler() {
    const properties = PropertiesService.getScriptProperties();
    const currentState = properties.getProperty(
      SCRIPT_PROPERTIES_KEYS.SYSTEM_STATE,
    );
    if (currentState === "PROCESSING" || currentState === "RESOURCE_ERROR")
      return;
    const syncTimes = JSON.parse(
      properties.getProperty(SCRIPT_PROPERTIES_KEYS.SYNC_TIMES) || "[]",
    );
    if (syncTimes.length === 0) return;
    const roundedCurrentTime = roundTimeDownTo15Minutes(
      formatToHourMinute(getVietnamTime()),
    );
    if (syncTimes.includes(roundedCurrentTime))
      controllers_Main_runIntelligentSync();
  }
  
  function _unlocked_processBatchLogic(batchToProcess) {
      const calendar = CalendarService._getCalendar();
      const updatesForSheet = [];
      batchToProcess.forEach((eventData) => {
        try {
          const { title, options } =
            CalendarService._buildEventDetails(eventData);
          const newEvent = calendar.createEvent(
            title,
            new Date(eventData.ThoiGianBD),
            new Date(eventData.ThoiGianKT),
            options,
          );
          updatesForSheet.push({
            eventHash: eventData.eventHash,
            newEventId: newEvent.getId(),
          });
          Utilities.sleep(400);
        } catch (e) {
          LoggerService.log(
            `Lỗi khi tạo sự kiện '${eventData.TenMonHoc}': ${e.message}`,
            "ERROR",
            "BatchProcessing",
          );
        }
      });
      if (updatesForSheet.length > 0)
        SheetService.updateEventIds(
          SHEET_NAMES.PROCESSED_SCHEDULE,
          updatesForSheet,
        );
  }
  
  function controllers_Main_processEventBatch() {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(300000)) return;
    const properties = PropertiesService.getScriptProperties();
    try {
      const queueRaw = properties.getProperty(SCRIPT_PROPERTIES_KEYS.BATCH_QUEUE);
      if (!queueRaw) return handleBatchCompletion(properties);
      const queue = JSON.parse(queueRaw);
      if (!queue || queue.length === 0) return handleBatchCompletion(properties);
  
      const totalBatches = parseInt(
        properties.getProperty(SCRIPT_PROPERTIES_KEYS.TOTAL_BATCHES) || (queue.length).toString()
      );
      const batchToProcess = queue.shift();
      const currentBatchNum = totalBatches - queue.length;
      const statusMessage = `Đang tạo sự kiện: lô ${currentBatchNum}/${totalBatches} (${batchToProcess.length} sự kiện)...`;
      properties.setProperty(
        SCRIPT_PROPERTIES_KEYS.SYSTEM_STATUS_MESSAGE,
        statusMessage,
      );
      LoggerService.log(statusMessage, "INFO", "BatchProcessing");
      
      _unlocked_processBatchLogic(batchToProcess);
  
      if (queue.length > 0) {
        properties.setProperty(
          SCRIPT_PROPERTIES_KEYS.BATCH_QUEUE,
          JSON.stringify(queue),
        );
        const delay = parseInt(
          properties.getProperty(SCRIPT_PROPERTIES_KEYS.BATCH_DELAY_MINUTES) ||
            DEFAULT_SETTINGS.BATCH_DELAY_MINUTES,
        );
        cleanupTriggers(HANDLER_FUNCTIONS.PROCESS_BATCH);
        ScriptApp.newTrigger(HANDLER_FUNCTIONS.PROCESS_BATCH)
          .timeBased()
          .after(delay * 60 * 1000)
          .create();
      } else {
        handleBatchCompletion(properties);
      }
    } catch (error) {
      handleBatchError(properties, error);
    } finally {
      lock.releaseLock();
    }
  }
  
  function controllers_Main_processEventDeletionBatch() {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(300000)) return;
    const properties = PropertiesService.getScriptProperties();
    const MAX_ATTEMPTS = 3;
    try {
      const queueRaw = properties.getProperty(
        SCRIPT_PROPERTIES_KEYS.DELETION_QUEUE,
      );
      if (!queueRaw) return;
      let queue = JSON.parse(queueRaw);
      if (!queue || queue.length === 0) {
        LoggerService.log("Hoàn tất dọn dẹp tất cả sự kiện.", "INFO", "Reset");
        properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.DELETION_QUEUE);
        const nextAction = properties.getProperty(
          SCRIPT_PROPERTIES_KEYS.POST_DELETION_ACTION,
        );
        if (nextAction === "INITIALIZE") {
          properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.POST_DELETION_ACTION);
          SheetService.clearAllData();
          return _unlocked_initializeSystemLogic();
        }
        return handleBatchCompletion(properties);
      }
  
      const totalBatches = queue.length;
      const batchToProcess = queue.shift();
      const currentBatchNum = totalBatches - queue.length;
      const statusMessage = `Đang xóa lô ${currentBatchNum}/${totalBatches} (Thử lần ${batchToProcess.attempt})...`;
      properties.setProperty(
        SCRIPT_PROPERTIES_KEYS.SYSTEM_STATUS_MESSAGE,
        statusMessage,
      );
      LoggerService.log(statusMessage, "INFO", "Reset");
  
      try {
        CalendarService.clearSystemEvents(batchToProcess.ids);
        properties.setProperty(
          SCRIPT_PROPERTIES_KEYS.DELETION_QUEUE,
          JSON.stringify(queue),
        );
        cleanupTriggers(HANDLER_FUNCTIONS.PROCESS_DELETION_BATCH);
        ScriptApp.newTrigger(HANDLER_FUNCTIONS.PROCESS_DELETION_BATCH)
          .timeBased()
          .after(queue.length > 0 ? 10 * 1000 : 1)
          .create();
      } catch (e) {
        LoggerService.log(
          `Lỗi khi xóa lô ${currentBatchNum}: ${e.message}. Sẽ thử lại.`,
          "WARN",
          "Reset",
        );
        batchToProcess.attempt++;
        if (batchToProcess.attempt > MAX_ATTEMPTS)
          throw new Error(
            `Xóa lô ${currentBatchNum} thất bại sau ${MAX_ATTEMPTS} lần thử.`,
          );
        queue.unshift(batchToProcess);
        properties.setProperty(
          SCRIPT_PROPERTIES_KEYS.DELETION_QUEUE,
          JSON.stringify(queue),
        );
        cleanupTriggers(HANDLER_FUNCTIONS.PROCESS_DELETION_BATCH);
        ScriptApp.newTrigger(HANDLER_FUNCTIONS.PROCESS_DELETION_BATCH)
          .timeBased()
          .after(60 * 1000)
          .create();
      }
    } catch (error) {
      LoggerService.log(
        `Lỗi nghiêm trọng trong quá trình xóa: ${error.message}`,
        "ERROR",
        "Reset",
      );
      properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.DELETION_QUEUE);
      properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.POST_DELETION_ACTION);
      handleBatchError(properties, error);
    } finally {
      lock.releaseLock();
    }
  }
  
  function handleBatchError(properties, error) {
    LoggerService.log(
      `Lỗi nghiêm trọng khi xử lý lô: ${error.message}`,
      "ERROR",
      "BatchProcessing",
    );
    properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.BATCH_QUEUE);
    properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.TOTAL_BATCHES);
    properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.SYSTEM_STATUS_MESSAGE);
    cleanupTriggers(HANDLER_FUNCTIONS.PROCESS_BATCH);
    properties.setProperty(SCRIPT_PROPERTIES_KEYS.SYSTEM_STATE, "IDLE");
    EmailService.sendErrorNotification(
      error,
      "trong quá trình xử lý sự kiện nền",
    );
  }
  
  function handleBatchCompletion(properties) {
    properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.BATCH_QUEUE);
    properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.TOTAL_BATCHES);
    properties.deleteProperty(SCRIPT_PROPERTIES_KEYS.SYSTEM_STATUS_MESSAGE);
    cleanupTriggers(HANDLER_FUNCTIONS.PROCESS_BATCH);
    cleanupTriggers(HANDLER_FUNCTIONS.PROCESS_DELETION_BATCH);
    properties.setProperty(SCRIPT_PROPERTIES_KEYS.SYSTEM_STATE, "IDLE");
    LoggerService.log(
      "Tất cả các tác vụ nền đã hoàn tất. Hệ thống chuyển sang [IDLE].",
      "INFO",
      "BatchProcessing",
    );
  }
  
  function controllers_Main_toggleAutoSync(isEnabled) {
    const properties = PropertiesService.getScriptProperties();
    cleanupTriggers(HANDLER_FUNCTIONS.AUTO_SYNC_TRIGGER);
    if (isEnabled) {
      ScriptApp.newTrigger(HANDLER_FUNCTIONS.AUTO_SYNC_TRIGGER)
        .timeBased()
        .everyMinutes(TRIGGER_INTERVAL_MINUTES)
        .create();
      properties.setProperty(SCRIPT_PROPERTIES_KEYS.IS_AUTO_SYNC_ACTIVE, "true");
      LoggerService.log("Đã BẬT đồng bộ tự động.", "INFO", "AutoSync");
      return "Đã bật đồng bộ tự động.";
    } else {
      properties.setProperty(SCRIPT_PROPERTIES_KEYS.IS_AUTO_SYNC_ACTIVE, "false");
      LoggerService.log("Đã TẮT đồng bộ tự động.", "INFO", "AutoSync");
      return "Đã tắt đồng bộ tự động.";
    }
  }
  
  function controllers_Main_getSystemLog() {
    try {
      const properties = PropertiesService.getScriptProperties();
      const logsJson = properties.getProperty("SYSTEM_LIVE_LOG");
      return { logs: logsJson ? JSON.parse(logsJson) : [] };
    } catch (e) {
      return {
        logs: [
          {
            timestamp: new Date().toISOString(),
            message: "Không thể tải nhật ký hệ thống.",
          },
        ],
      };
    }
  }
  
  