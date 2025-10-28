/**
 * @file services.Sheet.js
 * @description Service quản lý tất cả các tương tác với Google Sheets.
 * Bao gồm logic tự động tạo/phục hồi, đọc/ghi dữ liệu, và các chức năng
 * bảo trì như sửa lỗi liên kết và sao lưu.
 */

class SheetService {
  /**
   * Tìm một dòng trong sheet dựa trên eventHash và trả về dữ liệu của dòng đó.
   * @param {string} sheetName - Tên sheet cần tìm.
   * @param {string} hash - eventHash của sự kiện cần tìm.
   * @returns {object | null} Đối tượng chứa dữ liệu của dòng nếu tìm thấy, ngược lại trả về null.
   */
  static findRowByHash(sheetName, hash) {
    const data = this.getAllData(sheetName);

    // Thêm log để kiểm tra
    Logger.log(
      `findRowByHash: Đang tìm hash '${hash}' trong ${data.length} dòng của sheet '${sheetName}'.`,
    );

    const eventData = data.find(
      (row) => String(row.eventHash).trim() === String(hash).trim(),
    );

    if (eventData) {
      Logger.log(`findRowByHash: Đã tìm thấy dữ liệu cho hash: ${hash}`);
    } else {
      Logger.log(`findRowByHash: KHÔNG tìm thấy dữ liệu cho hash: ${hash}`);
    }

    return eventData || null;
  }

  /**
   * Cập nhật một ô cụ thể trong một dòng được xác định bởi eventHash.
   * @param {string} sheetName - Tên sheet cần cập nhật.
   * @param {string} hash - eventHash của dòng cần cập nhật.
   * @param {string} headerToUpdate - Tên cột (tiêu đề) cần cập nhật.
   * @param {*} newValue - Giá trị mới cần ghi vào ô.
   * @returns {boolean} True nếu cập nhật thành công, false nếu không tìm thấy dòng.
   */
  static updateCellByHash(sheetName, hash, headerToUpdate, newValue) {
    const spreadsheet = this._getSpreadsheet();
    const sheet = this._getSheet(spreadsheet, sheetName);
    const range = sheet.getDataRange();
    const values = range.getValues();
    const headers = values[0];

    const hashColumnIndex = headers.indexOf("eventHash");
    const targetColumnIndex = headers.indexOf(headerToUpdate);

    if (hashColumnIndex === -1 || targetColumnIndex === -1) {
      Logger.log(
        `Lỗi: Không tìm thấy cột 'eventHash' hoặc '${headerToUpdate}' trong sheet.`,
      );
      return false;
    }

    for (let i = 1; i < values.length; i++) {
      if (values[i][hashColumnIndex] === hash) {
        // Tìm thấy dòng, cập nhật giá trị. i + 1 vì index của mảng bắt đầu từ 0, row của sheet bắt đầu từ 1.
        sheet.getRange(i + 1, targetColumnIndex + 1).setValue(newValue);
        // Cập nhật thêm timestamp
        const timestampColumnIndex = headers.indexOf("lastUpdated");
        if (timestampColumnIndex !== -1) {
          sheet
            .getRange(i + 1, timestampColumnIndex + 1)
            .setValue(new Date().toISOString());
        }
        Logger.log(
          `Đã cập nhật cột '${headerToUpdate}' cho hash ${hash} thành công.`,
        );
        return true;
      }
    }

    Logger.log(`Không tìm thấy dòng nào có hash ${hash} để cập nhật.`);
    return false;
  }
  /**
   * Lấy về đối tượng Spreadsheet đang được sử dụng. Tự động tạo mới nếu không
   * tìm thấy hoặc không truy cập được, đồng thời gửi email cảnh báo.
   * @private
   * @param {boolean} createIfMissing - Nếu là true, sẽ tạo file mới nếu không tìm thấy. Mặc định là true.
   */
  static _getSpreadsheet(createIfMissing = true) {
    const properties = PropertiesService.getScriptProperties();
    const spreadsheetId = properties.getProperty(
      SCRIPT_PROPERTIES_KEYS.SPREADSHEET_ID,
    );

    if (spreadsheetId) {
      try {
        const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
        spreadsheet.getName(); // Thử một hành động nhỏ để chắc chắn có quyền
        LoggerService.log(
          `Truy cập thành công Spreadsheet ID: ${spreadsheetId}`, "INFO", "SheetService"
        );
        return spreadsheet;
      } catch (e) {
            LoggerService.log(`Không thể truy cập Spreadsheet ID ${spreadsheetId}. Hệ thống dừng.`, 'ERROR', 'SelfHealing');
            EmailService.sendResourceNotFoundErrorEmail("Spreadsheet", spreadsheetId);
        throw new Error(`RESOURCE_ERROR: Spreadsheet`);
      }
    }

    // FIX: Chỉ tạo mới nếu được yêu cầu rõ ràng
    if (!createIfMissing) {
      return null;
    }

    LoggerService.log("Tạo file Spreadsheet mới...", 'INFO', 'SelfHealing');
    const studentId = properties.getProperty(SCRIPT_PROPERTIES_KEYS.STUDENT_ID) || "Unknown";
    const newSpreadsheet = SpreadsheetApp.create(`TimetableSys_DB (${studentId})`);
    const newId = newSpreadsheet.getId();
    properties.setProperty(SCRIPT_PROPERTIES_KEYS.SPREADSHEET_ID, newId);

    try {
      const scriptFile = DriveApp.getFileById(ScriptApp.getScriptId());
      const scriptFolder = scriptFile.getParents().next();
      DriveApp.getFileById(newId).moveTo(scriptFolder);
    } catch (e) {
      /* Bỏ qua lỗi di chuyển file */
    }

    LoggerService.log(`Đã tạo thành công Spreadsheet mới ID: ${newId}`, "INFO", "SheetService");
    return newSpreadsheet;
  }
  /**
   * @description Đảm bảo một sheet với tên cho trước tồn tại, nếu không sẽ tạo mới với header.
   * @private
   * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} spreadsheet - Đối tượng Spreadsheet.
   * @param {string} sheetName - Tên của sheet cần kiểm tra.
   * @param {Array<string>} headers - Mảng chứa các tiêu đề cột.
   * @returns {GoogleAppsScript.Spreadsheet.Sheet} Đối tượng Sheet.
   */
  static _assureSheetExists(spreadsheet, sheetName, headers) {
    let sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) {
      sheet = spreadsheet.insertSheet(sheetName);
      sheet.appendRow(headers);
      // Cố định dòng tiêu đề
      sheet.setFrozenRows(1);
      Logger.log(`SheetService: Đã tạo sheet "${sheetName}" với tiêu đề.`);
    }
    return sheet;
  }

  /**
   * Lấy một sheet cụ thể theo tên. Nếu sheet không tồn tại, tự động tạo mới và thêm tiêu đề.
   * @private
   * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} spreadsheet - Đối tượng Spreadsheet.
   * @param {string} sheetName - Tên của sheet cần lấy (sử dụng hằng số từ Config).
   * @returns {GoogleAppsScript.Spreadsheet.Sheet} Đối tượng Sheet hợp lệ.
   */
  static _getSheet(spreadsheet, sheetName) {
    let sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) {
      sheet = spreadsheet.insertSheet(sheetName);
      Logger.log(`SheetService: Đã tạo sheet mới: '${sheetName}'`);
      // Thêm tiêu đề cho sheet mới
      sheet.appendRow(SHEET_HEADERS);
      Logger.log(`SheetService: Đã ghi tiêu đề cho sheet '${sheetName}'`);
    }
    return sheet;
  }

  /**
   * Ghi một mảng các đối tượng dữ liệu vào một sheet.
   * Dữ liệu cũ sẽ bị xóa hoàn toàn (trừ dòng tiêu đề).
   * @param {string} sheetName - Tên sheet để ghi dữ liệu.
   * @param {Object[]} dataObjects - Mảng các đối tượng sự kiện.
   */
  static writeToSheet(sheetName, dataObjects) {
    if (!dataObjects || dataObjects.length === 0) {
      Logger.log(
        `SheetService: Không có dữ liệu để ghi vào '${sheetName}'. Bỏ qua.`,
      );
      return;
    }

    const spreadsheet = this._getSpreadsheet();
    const sheet = this._getSheet(spreadsheet, sheetName);

    // Xóa dữ liệu cũ
    this.clearSheet(sheetName);

    // Chuyển đổi mảng đối tượng thành mảng 2D để ghi
    const dataRange = dataObjects.map((obj) =>
      SHEET_HEADERS.map((header) => obj[header] || ""),
    );

    // Ghi dữ liệu mới
    sheet
      .getRange(2, 1, dataRange.length, dataRange[0].length)
      .setValues(dataRange);
    Logger.log(
      `SheetService: Đã ghi thành công ${dataRange.length} dòng vào sheet '${sheetName}'.`,
    );
  }

  /**
   * Xóa toàn bộ dữ liệu của một sheet, chỉ giữ lại dòng tiêu đề.
   * @param {string} sheetName - Tên sheet cần xóa.
   */
  static clearSheet(sheetName) {
    const spreadsheet = this._getSpreadsheet();
    const sheet = this._getSheet(spreadsheet, sheetName);
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.deleteRows(2, lastRow - 1);
      Logger.log(
        `SheetService: Đã xóa ${
          lastRow - 1
        } dòng dữ liệu trong sheet '${sheetName}'.`,
      );
    }
  }

  /**
   * @description Xóa sạch tất cả các sheet và tạo lại cấu trúc chuẩn.
   * Hàm này được thiết kế để an toàn, không bao giờ để Spreadsheet rơi vào trạng thái không có sheet nào.
   */
  static resetSpreadsheet() {
    const spreadsheet = this._getSpreadsheet();
    const allSheets = spreadsheet.getSheets();

    // 1. Tạo sheet tạm để tránh lỗi "không thể xóa sheet cuối cùng"
    const tempSheet = spreadsheet.insertSheet(`temp_${new Date().getTime()}`);

    // 2. Xóa tất cả các sheet cũ
    allSheets.forEach((sheet) => {
      try {
        spreadsheet.deleteSheet(sheet);
        Logger.log(`SheetService: Đã xóa sheet "${sheet.getName()}"`);
      } catch (e) {
        Logger.log(
          `Không thể xóa sheet "${sheet.getName()}". Lỗi: ${e.message}`,
        );
      }
    });

    // 3. Tạo lại các sheet theo cấu trúc chuẩn
    this._assureSheetExists(
      spreadsheet,
      SHEET_NAMES.RAW_SCHEDULE,
      Object.values(SHEET_HEADERS.RAW_SCHEDULE),
    );
    this._assureSheetExists(
      spreadsheet,
      SHEET_NAMES.PROCESSED_SCHEDULE,
      Object.values(SHEET_HEADERS.PROCESSED_SCHEDULE),
    );
    this._assureSheetExists(
      spreadsheet,
      SHEET_NAMES.SYSTEM_LOG,
      Object.values(SHEET_HEADERS.SYSTEM_LOG),
    );

    // 4. Xóa sheet tạm
    spreadsheet.deleteSheet(tempSheet);
    Logger.log(
      "SheetService: Đã reset và tạo lại cấu trúc Spreadsheet thành công.",
    );
  }

  /**
   * Đọc toàn bộ dữ liệu từ một sheet và chuyển đổi thành mảng các đối tượng.
   * @param {string} sheetName - Tên sheet cần đọc.
   * @returns {Object[]} Mảng các đối tượng dữ liệu.
   */
  static getAllData(sheetName) {
    // FIX: Yêu cầu _getSpreadsheet không tự động tạo file khi chỉ đọc dữ liệu
    const spreadsheet = this._getSpreadsheet(false);
    if (!spreadsheet) {
      return []; // Nếu không có file, trả về mảng rỗng
    }
    const sheet = this._getSheet(spreadsheet, sheetName);
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return []; // Không có dữ liệu
    }
    const range = sheet.getRange(1, 1, lastRow, sheet.getLastColumn());
    const values = range.getValues();
    const headers = values.shift(); // Lấy dòng đầu tiên làm header

    return values.map((row) => {
      const obj = {};
      headers.forEach((header, index) => {
        obj[header] = row[index];
      });
      return obj;
    });
  }

  /**
   * Xóa sạch dữ liệu và cấu trúc sheet, sau đó tạo lại từ đầu.
   * Thường được dùng trong quá trình Reset.
   * ** MODIFIED: Logic được viết lại hoàn toàn để tránh lỗi không thể xóa hết sheet.
   */
  static clearAllData() {
    Logger.log("SheetService: Bắt đầu quy trình tái tạo toàn bộ sheet...");
    const spreadsheet = this._getSpreadsheet();

    // 1. Tạo một sheet tạm làm "mỏ neo"
    const tempSheetName = `_temp_${Date.now()}`;
    const tempSheet = spreadsheet.insertSheet(tempSheetName);
    Logger.log(`SheetService: Đã tạo sheet tạm '${tempSheetName}'.`);

    // 2. Lấy danh sách TẤT CẢ các sheet và xóa những sheet không phải là sheet tạm
    const allSheets = spreadsheet.getSheets();
    allSheets.forEach((sheet) => {
      const currentSheetName = sheet.getName();
      if (currentSheetName !== tempSheetName) {
        Logger.log(`SheetService: Đang xóa sheet cũ: '${currentSheetName}'`);
        spreadsheet.deleteSheet(sheet);
      }
    });

    // 3. Bây giờ chỉ còn lại sheet tạm, ta có thể an toàn tạo các sheet mới
    Logger.log("SheetService: Đang tạo lại các sheet hệ thống...");
    this._getSheet(spreadsheet, SHEET_NAMES.PROCESSED_SCHEDULE);
    this._getSheet(spreadsheet, SHEET_NAMES.CURRENT_SCHEDULE);

    // 4. Xóa sheet tạm
    Logger.log(`SheetService: Đang xóa sheet tạm '${tempSheetName}'.`);
    spreadsheet.deleteSheet(tempSheet);

    Logger.log("SheetService: Hoàn tất tái tạo cấu trúc sheet an toàn.");
  }

  /**
   * Lấy danh sách duy nhất các eventHash từ một sheet.
   * Chỉ lấy các sự kiện có thời gian bắt đầu trong tương lai.
   * @param {string} sheetName - Tên sheet cần đọc.
   * @returns {Set<string>} Một Set chứa các eventHash.
   */
  static getFutureEventHashes(sheetName) {
    const allData = this.getAllData(sheetName);
    const now = new Date();
    const hashes = new Set();

    for (const row of allData) {
      const eventDate = new Date(row.ThoiGianBD);
      if (eventDate > now) {
        hashes.add(row.eventHash);
      }
    }
    return hashes;
  }

  /**
   * Cập nhật googleCalendarEventId cho một loạt sự kiện dựa trên eventHash.
   * @param {string} sheetName - Tên sheet cần cập nhật.
   * @param {Array<{eventHash: string, newEventId: string}>} updates - Mảng các đối tượng cập nhật.
   */
  static updateEventIds(sheetName, updates) {
    if (!updates || updates.length === 0) return;

    const spreadsheet = this._getSpreadsheet();
    const sheet = this._getSheet(spreadsheet, sheetName);
    const range = sheet.getDataRange();
    const values = range.getValues();
    const headers = values[0];

    const hashColIdx = headers.indexOf("eventHash");
    const eventIdColIdx = headers.indexOf("googleCalendarEventId");
    const updatedTimestampColIdx = headers.indexOf("lastUpdated");

    if (hashColIdx === -1 || eventIdColIdx === -1) return;

    const updatesMap = new Map(updates.map((u) => [u.eventHash, u.newEventId]));
    let changesMade = 0;

    for (let i = 1; i < values.length; i++) {
      const hash = values[i][hashColIdx];
      if (updatesMap.has(hash)) {
        sheet.getRange(i + 1, eventIdColIdx + 1).setValue(updatesMap.get(hash));
        if (updatedTimestampColIdx !== -1) {
          sheet
            .getRange(i + 1, updatedTimestampColIdx + 1)
            .setValue(new Date().toISOString());
        }
        changesMade++;
      }
    }
    Logger.log(
      `SheetService: Đã cập nhật ${changesMade} googleCalendarEventId vào sheet '${sheetName}'.`,
    );
  }

  /**
   * Thực hiện bước "commit" cuối cùng của luồng sync thông minh.
   * Xóa các sự kiện tương lai trong `_DaXuLy` và sao chép toàn bộ `_HienTai` vào.
   */
  static commitChanges() {
    const spreadsheet = this._getSpreadsheet();
    const processedSheet = this._getSheet(
      spreadsheet,
      SHEET_NAMES.PROCESSED_SCHEDULE,
    );
    const currentSheetData = this.getAllData(SHEET_NAMES.CURRENT_SCHEDULE);
    const now = new Date();

    // 1. Xóa các sự kiện tương lai trong LichHoc_DaXuLy
    const processedRange = processedSheet.getDataRange();
    const processedValues = processedRange.getValues();
    const timeColIdx = processedValues[0].indexOf("ThoiGianBD");
    const rowsToDelete = [];

    for (let i = processedValues.length - 1; i >= 1; i--) {
      const eventDate = new Date(processedValues[i][timeColIdx]);
      if (eventDate > now) {
        rowsToDelete.push(i + 1);
      }
    }

    // Sắp xếp ngược để xóa từ dưới lên không bị lỗi index
    rowsToDelete
      .sort((a, b) => b - a)
      .forEach((rowNum) => processedSheet.deleteRow(rowNum));
    Logger.log(
      `SheetService (Commit): Đã xóa ${rowsToDelete.length} sự kiện tương lai cũ khỏi '${SHEET_NAMES.PROCESSED_SCHEDULE}'.`,
    );

    // 2. Nối dữ liệu từ LichHoc_HienTai vào LichHoc_DaXuLy
    if (currentSheetData.length > 0) {
      const dataToAppend = currentSheetData.map((obj) =>
        SHEET_HEADERS.map((header) => obj[header] || ""),
      );
      processedSheet
        .getRange(
          processedSheet.getLastRow() + 1,
          1,
          dataToAppend.length,
          dataToAppend[0].length,
        )
        .setValues(dataToAppend);
      Logger.log(
        `SheetService (Commit): Đã sao chép ${dataToAppend.length} sự kiện mới từ '${SHEET_NAMES.CURRENT_SCHEDULE}' vào '${SHEET_NAMES.PROCESSED_SCHEDULE}'.`,
      );
    }

    // 3. Xóa sạch sheet tạm
    this.clearSheet(SHEET_NAMES.CURRENT_SCHEDULE);
  }
  /**
   * Săn lùng và sửa chữa các liên kết bị gãy tới Google Calendar cho các sự kiện
   * trong tương lai. Tự động chạy trước mỗi lần cập nhật nhanh.
   * @returns {number} Số lượng liên kết đã được sửa.
   */
  static repairFutureEventLinks() {
    const spreadsheet = this._getSpreadsheet();
    const sheet = this._getSheet(spreadsheet, SHEET_NAMES.PROCESSED_SCHEDULE);
    const range = sheet.getDataRange();
    const values = range.getValues();
    const headers = values[0];
    const hashCol = headers.indexOf("eventHash");
    const idCol = headers.indexOf("googleCalendarEventId");
    const startCol = headers.indexOf("ThoiGianBD");
    const endCol = headers.indexOf("ThoiGianKT");
    if (idCol === -1 || startCol === -1) return 0;

    const calendar = CalendarService._getCalendar();
    const now = new Date();
    let repairedCount = 0;

    for (let i = 1; i < values.length; i++) {
      const eventId = values[i][idCol];
      const startTime = new Date(values[i][startCol]);
      if (startTime < now) continue; // Chỉ kiểm tra sự kiện tương lai

      let isValid = false;
      if (eventId) {
        try {
          if (calendar.getEventById(eventId)) isValid = true;
        } catch (e) {
          /* Sự kiện đã bị xóa */
        }
      }

      if (!isValid) {
        Logger.log(
          `Phát hiện liên kết gãy cho hash: ${values[i][hashCol]}... Đang săn lùng...`,
        );
        LoggerService.log(
          `Phát hiện liên kết Calendar bị gãy cho sự kiện ${
            values[i][headers.indexOf("TenMonHoc")]
          }. Bắt đầu sửa...`,
          "WARN",
          "SelfHealing",
        );
        const eventsInSlot = calendar.getEvents(
          startTime,
          new Date(values[i][endCol]),
        );
        let found = false;
        for (const event of eventsInSlot) {
          const desc = event.getDescription();
          if (desc.includes(values[i][hashCol])) {
            sheet.getRange(i + 1, idCol + 1).setValue(event.getId());
            repairedCount++;
            found = true;
            Logger.log(`✅ Nối lại liên kết thành công!`);
            LoggerService.log(
              `✅ Đã tự động sửa lại liên kết thành công!`,
              "INFO",
              "SelfHealing",
            );
            break;
          }
        }
        // Nếu không săn được, tạo mới hoàn toàn
        if (!found) {
          const eventData = headers.reduce((obj, header, index) => {
            obj[header] = values[i][index];
            return obj;
          }, {});
          const { title, options } =
            CalendarService._buildEventDetails(eventData);
          const newEvent = calendar.createEvent(
            title,
            startTime,
            new Date(eventData.ThoiGianKT),
            options,
          );
          sheet.getRange(i + 1, idCol + 1).setValue(newEvent.getId());
          repairedCount++;
          Logger.log(`⚠️ Không săn được, đã tạo lại sự kiện mới.`);
          LoggerService.log(
            `⚠️ Không tìm được, đã tạo lại sự kiện mới.`,
            "WARN",
            "SelfHealing",
          );
        }
      }
    }
    return repairedCount;
  }

  /**
   * Tạo một bản sao lưu của sheet dữ liệu chính ra một file Spreadsheet mới.
   * @returns {string} URL của file sao lưu.
   */
  static backupData() {
    const sourceSpreadsheet = this._getSpreadsheet();
    const sourceSheet = this._getSheet(
      sourceSpreadsheet,
      SHEET_NAMES.PROCESSED_SCHEDULE,
    );

    const timestamp = new Date().toLocaleString("vi-VN").replace(/[/:]/g, "-");
    const backupSpreadsheet = SpreadsheetApp.create(
      `Backup_TimetableSys_${timestamp}`,
    );

    sourceSheet.copyTo(backupSpreadsheet);

    // Đổi tên sheet và dọn dẹp
    backupSpreadsheet.getSheetByName("Sheet1")?.activate();
    backupSpreadsheet.deleteActiveSheet();
    backupSpreadsheet.getSheets()[0].setName("LichHoc_DaXuLy_Backup");

    Logger.log(`Đã tạo file sao lưu: ${backupSpreadsheet.getUrl()}`);
    return backupSpreadsheet.getUrl();
  }
  /**
   * @description Áp dụng các thay đổi (thêm/xóa) vào sheet một cách hiệu quả.
   * @param {string} sheetName - Tên sheet cần cập nhật.
   * @param {Array<object>} eventsToAdd - Danh sách sự kiện cần thêm.
   * @param {Array<object>} eventsToDelete - Danh sách sự kiện cần xóa.
   */
  static applyChanges(sheetName, eventsToAdd, eventsToDelete) {
    const spreadsheet = this._getSpreadsheet();
    const sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) {
      Logger.log(`ApplyChanges: Không tìm thấy sheet "${sheetName}".`);
      return;
    }

    const oldData = this.getAllData(sheetName);

    // 1. Tái cấu trúc trong bộ nhớ
    const deletedHashes = new Set(eventsToDelete.map((e) => e.eventHash));

    const survivingData = oldData.filter(
      (row) => !deletedHashes.has(row.eventHash),
    );

    const finalData = survivingData.concat(eventsToAdd);

    // 2. Sắp xếp lại để đảm bảo thứ tự
    finalData.sort((a, b) => new Date(a.ThoiGianBD) - new Date(b.ThoiGianBD));

    // 3. Ghi đè hiệu suất cao
    // Lấy header từ sheet gốc để đảm bảo thứ tự cột
    const headers = sheet
      .getRange(1, 1, 1, sheet.getLastColumn())
      .getValues()[0];
    const finalRows = finalData.map((event) =>
      headers.map((header) => event[header] || ""),
    );

    // Xóa dữ liệu cũ và ghi dữ liệu mới
    if (finalRows.length > 0) {
      sheet
        .getRange(2, 1, sheet.getLastRow(), sheet.getLastColumn())
        .clearContent();
      sheet
        .getRange(2, 1, finalRows.length, headers.length)
        .setValues(finalRows);
      Logger.log(
        `Đã áp dụng thay đổi và ghi lại ${finalRows.length} dòng vào sheet "${sheetName}".`,
      );
    } else {
      // Nếu không còn dữ liệu, chỉ xóa
      sheet
        .getRange(2, 1, sheet.getLastRow(), sheet.getLastColumn())
        .clearContent();
      Logger.log(
        `Sheet "${sheetName}" đã được dọn sạch vì không còn dữ liệu hợp lệ.`,
      );
    }
  }
}
