/**
 * ============================================================
 * 【顧客】Trimming Salon GIA（ジア）／吹田市五月が丘南
 * 【業種】ペットサロン（トリミング）  【作成日】2026-06-04
 * 【種別】★店舗用GAS（配信なし・派生版）★
 *   - このファイルは店舗用スプレッドシート(B)に紐づく。
 *   - 時間トリガーは絶対に設定しない（配信機能が存在しないため不要・事故防止）。
 *   - LINE_CHANNEL_ACCESS_TOKEN は不要。
 *   - 共有するのは CALENDAR_ID のみ（ユーザー用GAS-Aと同じカレンダーID）。
 * ============================================================
 *
 * 予約専用 GAS v4【店舗用・派生ファイル / ステップ配信なし】
 *
 * リポジトリ上の配置: gas/reservation-only-user-and-store-v4/Code.store.gs
 *
 * ■ これは何か
 *   同フォルダの Code.gs（ユーザー用・フル機能）から、
 *   ステップ配信機能（誕生日・月次・リマインド・来店後フォロー・休眠掘り起こし）を
 *   **物理的に取り除いた店舗用版**。予約コア（空き枠・予約作成・キャンセル・店舗顧客）は同一。
 *
 * ■ なぜ分けるか（設計判断）
 *   - 店舗用 store-booking は「店頭で予約を入れる」ことだけが役割。配信は不要。
 *   - 店舗用GASに配信コードを残すと、トリガー誤設定で二重配信事故が起きうる。
 *   - 配信コードが「存在しない」ことで、事故の余地をゼロにする。
 *   - ユーザー用と店舗用でスプレッドシート・GASを完全分離し、改修の影響範囲を片側に閉じ込める。
 *     共有するのは CALENDAR_ID（共有カレンダー）だけ。
 *
 * ■ ユーザー用との関係・同期ルール（重要）
 *   - 予約コア（このファイルの全関数）は Code.gs の 1〜1399 行と完全に同一。
 *   - Code.gs の予約コアを改修したら、**このファイルにも同じ修正を反映する**こと。
 *   - 逆に、配信機能（Code.gs の 1401 行以降）はこのファイルには持ち込まない。
 *   - 将来 clasp 等で自動同期する場合も、この「配信なし」の境界は維持する。
 *
 * ■ 含む機能
 *   - getAvailability   : 空き枠取得
 *   - createReservation : 予約作成（LockService で二重予約防止・個別/共有カレンダーへミラー）
 *   - getReservations   : 予約履歴
 *   - getCancellableReservations / cancelReservation : キャンセル
 *   - listStoreCustomers / registerStoreCustomer     : 店舗顧客管理
 *   - getStaff / health
 *
 * ■ 含まない機能（ユーザー用 Code.gs のみが持つ）
 *   - sendBirthdayMessages / sendBirthdayTodayMessages（誕生日）
 *   - sendMonthlyMessages（月次）
 *   - sendReminderMessages（前日リマインド）
 *   - sendAfterVisitMessages（来店後フォロー）
 *   - sendReactivationMessages（休眠掘り起こし）
 *   - 配信用ヘルパー（loadDeliveryConfig_ / buildMessagesFromConfig_ / sendLineMessages_ など）
 *
 * ■ 必須スクリプトプロパティ
 *   - CALENDAR_ID    （共有カレンダー。ユーザー用と同じ値を入れる ＝ 予約の同期点）
 *   - SPREADSHEET_ID （店舗用スプレッドシート。ユーザー用とは別ファイル）
 *
 * ■ トリガー設定
 *   - 不要。店舗用は時間トリガーを一切設定しない（配信機能を持たないため）。
 * ============================================================
 */

var TZ = 'Asia/Tokyo';

var PROP_KEYS = {
  CALENDAR_ID: 'CALENDAR_ID',
  SPREADSHEET_ID: 'SPREADSHEET_ID',
  // LINE_CHANNEL_ACCESS_TOKEN は店舗用では使わない（配信なし）
};

var BUSINESS_START_HOUR = 10;
var BUSINESS_CLOSE_HOUR = 20;
var RESERVE_MARKER = 'reserve-app-v1';

var STAFF_ID_ANY = 'staff-00';

// ロック取得タイムアウト（ms）。同時押し時に 10 秒待つ。
var LOCK_WAIT_MS = 10000;

// Reservations シートの列定義（1-origin の列番号）
var RES_COL = {
  CREATED_AT:        1,
  EVENT_ID:          2,
  DATE:              3,
  TIME:              4,
  CUSTOMER_NAME:     5,
  MENU_NAME:         6,
  STAFF_ID:          7,
  STAFF_NAME:        8,
  PRICE:             9,
  NOTES:             10,
  LINE_USER_ID:      11,
  LINE_DISPLAY_NAME: 12,
  CUSTOMER_ID:       13,
  BIRTHDAY:          14,
  SHARED_EVENT_ID:   15,
  REMINDER_SENT:     16, // 列としては保持（ユーザー用と同じ列構成にするため）
  AFTER_VISIT_SENT:  17, // 同上
};
var RES_COL_COUNT = 17;

// Customers シートの列定義（ユーザー用と同じ列構成を保つ）
var CUST_COL = {
  LINE_USER_ID:               1,
  LINE_DISPLAY_NAME:          2,
  CUSTOMER_NAME:              3,
  BIRTHDAY:                   4,
  FIRST_REGISTERED:           5,
  LAST_VISITED:               6,
  LAST_BIRTHDAY_SENT_YM:      7,
  LAST_REACTIVATION_SENT:     8,
  LAST_BIRTHDAY_TODAY_SENT:   9,
};
var CUST_COL_COUNT = 9;

// スタッフ設定はスプレッドシートの「スタッフ設定」シートが正。
// キャッシュ（リクエスト内で使い回す）
var _staffCache = null;

/**
 * 「スタッフ設定」シートを読み込んでキャッシュする
 * 列順: A:staffId B:名前 C:ふりがな D:シフト開始 E:シフト終了 F:カレンダーID G:表示順 H:有効
 */
function loadStaffSettings_() {
  if (_staffCache) return _staffCache;
  var ss = getSpreadsheet_();
  if (!ss) return [];
  var sheet = ss.getSheetByName('スタッフ設定');
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 8).getValues();
  _staffCache = rows
    .filter(function(r) { return r[7] === true || String(r[7]).toLowerCase() === 'true'; })
    .sort(function(a, b) { return Number(a[6]) - Number(b[6]); })
    .map(function(r) {
      return {
        id:         String(r[0]).trim(),
        name:       String(r[1]).trim(),
        furigana:   String(r[2]).trim(),
        shiftStart: formatTimeCell_(r[3]) || '10:00',
        shiftEnd:   formatTimeCell_(r[4]) || '20:00',
        calendarId: String(r[5]).trim(),
        order:      Number(r[6]),
      };
    });
  return _staffCache;
}

/** スプレッドシートの時刻セル値を "HH:mm" 文字列に変換する */
function formatTimeCell_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, TZ, 'HH:mm');
  }
  return String(v).trim();
}

/** staffId からスタッフ設定を1件返す。見つからなければ null */
function findStaff_(staffId) {
  var list = loadStaffSettings_();
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === staffId) return list[i];
  }
  return null;
}

/** 指名なし以外のスタッフ一覧（空き枠の割り当て候補） */
function getAssignableStaff_() {
  return loadStaffSettings_().filter(function(s) { return s.id !== STAFF_ID_ANY; });
}

// ------------------------------------------------------------
// エントリポイント
// ------------------------------------------------------------

function doGet(e) {
  var action = e && e.parameter && e.parameter.action;
  if (!action) {
    return HtmlService.createTemplateFromFile('StoreBookingPage')
      .evaluate()
      .setTitle('店舗予約入力')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return handleRequest_(e && e.parameter, null);
}

function doPost(e) {
  var payload = null;
  try {
    if (e && e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    }
  } catch (err) {
    return jsonResponse_(400, { success: false, error: 'JSONの解析に失敗しました' });
  }
  return handleRequest_(e && e.parameter, payload);
}

function handleRequest_(query, body) {
  var action = (body && body.action) || (query && query.action);
  if (!action) {
    return jsonResponse_(400, { success: false, error: 'action が指定されていません' });
  }

  try {
    if (action === 'getAvailability') {
      var date = (body && body.date) || (query && query.date);
      var staffId = (body && body.staffId) || (query && query.staffId);
      var durationMinutes = parseInt(
        (body && body.durationMinutes) || (query && query.durationMinutes) || '60',
        10
      );
      if (!date || !staffId) {
        return jsonResponse_(400, { success: false, error: 'date と staffId は必須です' });
      }
      var slots = getAvailability_(date, staffId, durationMinutes);
      return jsonResponse_(200, { success: true, slots: slots });
    }

    if (action === 'createReservation') {
      if (!body) {
        return jsonResponse_(400, { success: false, error: 'POST本文が空です' });
      }
      var result = createReservation_(body);
      return jsonResponse_(200, result);
    }

    if (action === 'listStoreCustomers') {
      try {
        var listResult = listStoreCustomers_();
        return jsonResponse_(200, listResult);
      } catch (errList) {
        return jsonResponse_(500, { success: false, error: errList.message || String(errList) });
      }
    }

    if (action === 'registerStoreCustomer') {
      if (!body) {
        return jsonResponse_(400, { success: false, error: 'POST本文が空です' });
      }
      try {
        var regResult = registerStoreCustomer_(body);
        return jsonResponse_(200, regResult);
      } catch (errReg) {
        return jsonResponse_(500, { success: false, error: errReg.message || String(errReg) });
      }
    }

    if (action === 'getCancellableReservations') {
      if (!body) {
        return jsonResponse_(400, { success: false, error: 'POST本文が空です' });
      }
      try {
        var cancelResult = getCancellableReservations_(body);
        return jsonResponse_(200, cancelResult);
      } catch (errCancel) {
        return jsonResponse_(500, { success: false, error: errCancel.message || String(errCancel) });
      }
    }

    if (action === 'cancelReservation') {
      if (!body) {
        return jsonResponse_(400, { success: false, error: 'POST本文が空です' });
      }
      try {
        var cancelRes = cancelReservation_(body);
        return jsonResponse_(200, cancelRes);
      } catch (errCancel) {
        return jsonResponse_(500, { success: false, error: errCancel.message || String(errCancel) });
      }
    }

    if (action === 'getStaff') {
      var staffList = loadStaffSettings_();
      return jsonResponse_(200, { success: true, staff: staffList });
    }

    if (action === 'getReservations') {
      var lineUserId = (body && body.lineUserId) || (query && query.lineUserId) || '';
      var custName   = (body && body.customerName) || (query && query.customerName) || '';
      var lim = parseInt((body && body.limit) || (query && query.limit) || '30', 10);
      if (!lineUserId && !custName) {
        return jsonResponse_(400, {
          success: false,
          error: 'lineUserId または customerName のどちらかが必要です',
        });
      }
      var reservations = getReservations_(lineUserId, custName, lim);
      return jsonResponse_(200, { success: true, reservations: reservations });
    }

    if (action === 'health') {
      return jsonResponse_(200, { success: true, message: 'ok', ts: new Date().toISOString() });
    }

    return jsonResponse_(400, { success: false, error: '不明な action です: ' + action });
  } catch (err) {
    return jsonResponse_(500, { success: false, error: err.message || String(err) });
  }
}

// ------------------------------------------------------------
// 設定取得
// ------------------------------------------------------------

function getCalendarId_() {
  var id = PropertiesService.getScriptProperties().getProperty(PROP_KEYS.CALENDAR_ID);
  if (!id || id === '') {
    throw new Error('CALENDAR_ID が未設定です');
  }
  return id;
}

function getSpreadsheetId_() {
  return PropertiesService.getScriptProperties().getProperty(PROP_KEYS.SPREADSHEET_ID) || '';
}

function getCalendar_() {
  var id = getCalendarId_();
  var cal = CalendarApp.getCalendarById(id);
  if (!cal) {
    throw new Error('カレンダーが見つかりません（ID: ' + id + '）。カレンダーの共有設定を確認してください');
  }
  return cal;
}

/** スタッフ設定シートの calendarId があればそちら、なければ共有カレンダーを返す */
function getCalendarForStaff_(staffId) {
  var staff = findStaff_(staffId);
  if (staff && staff.calendarId) {
    var cal = CalendarApp.getCalendarById(staff.calendarId);
    if (cal) return cal;
  }
  return getCalendar_();
}

// ------------------------------------------------------------
// 空き状況
// ------------------------------------------------------------

function getAvailability_(dateStr, staffId, durationMinutes) {
  var dayRange = getDayRange_(dateStr);

  // スタッフ別カレンダーからイベントを取得。指名なしは全スタッフ分をまとめる。
  var events = [];
  if (staffId === STAFF_ID_ANY) {
    var assignable = getAssignableStaff_();
    var seen = {};
    for (var ai = 0; ai < assignable.length; ai++) {
      var cal = getCalendarForStaff_(assignable[ai].id);
      var calId = cal.getId();
      if (seen[calId]) continue;
      seen[calId] = true;
      var evs = cal.getEvents(dayRange.start, dayRange.end);
      for (var ei = 0; ei < evs.length; ei++) events.push(evs[ei]);
    }
  } else {
    var staffCal = getCalendarForStaff_(staffId);
    events = staffCal.getEvents(dayRange.start, dayRange.end);
  }

  var blocks = buildActiveReserveBlocks_(events);
  var slotStarts = buildSlotStarts_(dateStr);
  var slots = [];

  for (var i = 0; i < slotStarts.length; i++) {
    var slotStart = slotStarts[i];
    var slotEnd = new Date(slotStart.getTime() + durationMinutes * 60 * 1000);

    // 営業時間外に終了する枠は不可
    if (slotEnd.getHours() * 60 + slotEnd.getMinutes() > BUSINESS_CLOSE_HOUR * 60) {
      slots.push({ time: formatTime_(slotStart), available: false });
      continue;
    }

    // スタッフのシフト時間外は不可
    if (staffId !== STAFF_ID_ANY && !isWithinStaffShift_(staffId, slotStart, slotEnd)) {
      slots.push({ time: formatTime_(slotStart), available: false });
      continue;
    }

    var rs = slotStart.getTime();
    var re = slotEnd.getTime();
    var available = isRangeFreeFromBlocks_(blocks, staffId, rs, re);
    slots.push({ time: formatTime_(slotStart), available: available });
  }
  return slots;
}

/**
 * 予約開始枠（30分刻み）10:00〜19:00（19:30開始はなし）
 */
function buildSlotStarts_(dateStr) {
  var parts = dateStr.split('-');
  var y = parseInt(parts[0], 10);
  var mo = parseInt(parts[1], 10);
  var d = parseInt(parts[2], 10);
  var list = [];

  for (var hour = BUSINESS_START_HOUR; hour <= 19; hour++) {
    for (var min = 0; min < 60; min += 30) {
      if (hour === 19 && min === 30) break;
      list.push(new Date(y, mo - 1, d, hour, min, 0));
    }
  }
  return list;
}

function getDayRange_(dateStr) {
  var parts = dateStr.split('-');
  var y = parseInt(parts[0], 10);
  var m = parseInt(parts[1], 10);
  var d = parseInt(parts[2], 10);
  return {
    start: new Date(y, m - 1, d, 0, 0, 0),
    end: new Date(y, m - 1, d, 23, 59, 59),
  };
}

function formatTime_(date) {
  return pad2_(date.getHours()) + ':' + pad2_(date.getMinutes());
}

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function isSlotAvailable_(events, staffId, rangeStart, rangeEnd) {
  var blocks = buildActiveReserveBlocks_(events);
  return isRangeFreeFromBlocks_(blocks, staffId, rangeStart.getTime(), rangeEnd.getTime());
}

// ------------------------------------------------------------
// シフト判定
// ------------------------------------------------------------

function parseTimeToMinutes_(timeStr) {
  var p = String(timeStr || '00:00').split(':');
  return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
}

function isWithinStaffShift_(staffId, rangeStart, rangeEnd) {
  var staff = findStaff_(staffId);
  var shiftStart = staff ? staff.shiftStart : '10:00';
  var shiftEnd   = staff ? staff.shiftEnd   : '20:00';
  var startMin = parseTimeToMinutes_(shiftStart);
  var endMin   = parseTimeToMinutes_(shiftEnd);
  var slotStartMin = rangeStart.getHours() * 60 + rangeStart.getMinutes();
  var slotEndMin   = rangeEnd.getHours()   * 60 + rangeEnd.getMinutes();
  return slotStartMin >= startMin && slotEndMin <= endMin;
}

/**
 * カレンダーイベントから有効予約のみを一度パースし、ms 時刻で保持する
 */
function buildActiveReserveBlocks_(events) {
  var blocks = [];
  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    if (!isActiveReserveEvent_(ev)) continue;
    var sid = extractStaffId_(ev);
    if (!sid) continue;
    blocks.push({
      staffId: sid,
      start: ev.getStartTime().getTime(),
      end: ev.getEndTime().getTime(),
    });
  }
  return blocks;
}

function hasOverlapBlocksForStaff_(blocks, staffId, rangeStartMs, rangeEndMs) {
  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    if (b.staffId !== staffId) continue;
    if (b.start < rangeEndMs && b.end > rangeStartMs) return true;
  }
  return false;
}

/** 指名なしは全スタッフ枠がすべて埋まっているとき不可（シートのスタッフ一覧を使う） */
function isRangeFreeFromBlocks_(blocks, staffId, rangeStartMs, rangeEndMs) {
  if (staffId === STAFF_ID_ANY) {
    var assignable = getAssignableStaff_();
    for (var i = 0; i < assignable.length; i++) {
      if (!hasOverlapBlocksForStaff_(blocks, assignable[i].id, rangeStartMs, rangeEndMs)) {
        return true; // 1人でも空きがあれば予約可
      }
    }
    return false;
  }
  return !hasOverlapBlocksForStaff_(blocks, staffId, rangeStartMs, rangeEndMs);
}

function isReserveEvent_(ev) {
  var desc = ev.getDescription() || '';
  return desc.indexOf(RESERVE_MARKER) !== -1;
}

function extractStaffId_(ev) {
  var desc = ev.getDescription() || '';
  var lines = desc.split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    if (lines[i].indexOf('staffId:') === 0) {
      return lines[i].replace('staffId:', '').trim();
    }
  }
  return '';
}

/** 説明欄の `fieldName:値` 形式を読む（本家 Code.gs と同型） */
function extractDescField_(ev, fieldName) {
  var desc = ev.getDescription() || '';
  var lines = desc.split(/\r?\n/);
  var prefix = fieldName + ':';
  for (var i = 0; i < lines.length; i++) {
    if (lines[i].indexOf(prefix) === 0) {
      return lines[i].substring(prefix.length).trim();
    }
  }
  return '';
}

/**
 * オンライン取消などで無効化された予約（枠は空きとして扱う）
 * タイトル [キャンセル] または description の status:cancelled
 */
function isCancelledReserveEvent_(ev) {
  var title = ev.getTitle() || '';
  if (title.indexOf('[キャンセル]') !== -1) return true;
  if (extractDescField_(ev, 'status') === 'cancelled') return true;
  return false;
}

/** 空き判定・重複チェック用（キャンセル済みは含めない） */
function isActiveReserveEvent_(ev) {
  return isReserveEvent_(ev) && !isCancelledReserveEvent_(ev);
}

function filterReserveEvents_(events) {
  var out = [];
  for (var i = 0; i < events.length; i++) {
    if (isActiveReserveEvent_(events[i])) out.push(events[i]);
  }
  return out;
}

// ------------------------------------------------------------
// 予約作成（LockService で二重予約防止）
// ------------------------------------------------------------

/**
 * 予約作成のエントリ。スクリプトロックで全体を保護する。
 */
function createReservation_(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(LOCK_WAIT_MS);
  try {
    return createReservationLocked_(body);
  } finally {
    try { lock.releaseLock(); } catch (e) { /* noop */ }
  }
}

function createReservationLocked_(body) {
  var customerName = body.customerName || '';
  var menuName = body.menuName || '';
  var durationMinutes = parseInt(body.durationMinutes || '60', 10);
  var price = body.price != null ? body.price : '';
  var staffId = body.staffId || STAFF_ID_ANY;
  var staffName = body.staffName || '';
  var dateStr = body.date;
  var timeStr = body.time;
  var notes = body.notes || '';
  var lineUserId = body.lineUserId || '';
  var lineDisplayName = body.lineDisplayName || '';
  var customerId = String(body.customerId || '').trim();
  var birthday = String(body.birthday || '').trim();

  if (!dateStr || !timeStr || !menuName || !customerName) {
    throw new Error('customerName, date, time, menuName は必須です');
  }

  var start = parseDateTime_(dateStr, timeStr);
  var end = new Date(start.getTime() + durationMinutes * 60 * 1000);

  var assignedStaffId = staffId;
  if (staffId === STAFF_ID_ANY) {
    var dayRange = getDayRange_(dateStr);
    var allEvents = [];
    var assignableForPick = getAssignableStaff_();
    var seenCal = {};
    for (var ai = 0; ai < assignableForPick.length; ai++) {
      var pickCal = getCalendarForStaff_(assignableForPick[ai].id);
      var pickCalId = pickCal.getId();
      if (seenCal[pickCalId]) continue;
      seenCal[pickCalId] = true;
      var pickEvs = pickCal.getEvents(dayRange.start, dayRange.end);
      for (var ei = 0; ei < pickEvs.length; ei++) allEvents.push(pickEvs[ei]);
    }
    assignedStaffId = pickAvailableStaff_(allEvents, start, end);
    if (!assignedStaffId) {
      throw new Error('この時間帯は指名なしでも空きがありません');
    }
  } else {
    if (!isWithinStaffShift_(staffId, start, end)) {
      throw new Error('担当スタッフの勤務時間外のため予約できません');
    }
    var staffCal = getCalendarForStaff_(staffId);
    var staffEvents = staffCal.getEvents(getDayRange_(dateStr).start, getDayRange_(dateStr).end);
    if (!isSlotAvailable_(staffEvents, staffId, start, end)) {
      throw new Error('この時間帯はすでに予約が入っています');
    }
  }

  var assignedStaffName = staffName;
  if (staffId === STAFF_ID_ANY) {
    var assignedStaffInfo = findStaff_(assignedStaffId);
    assignedStaffName = assignedStaffInfo ? assignedStaffInfo.name : assignedStaffId;
  }

  var title = '[予約] ' + menuName + ' / ' + assignedStaffName + ' / ' + customerName;
  var description = buildDescription_({
    staffId: assignedStaffId,
    staffName: assignedStaffName,
    customerName: customerName,
    menuName: menuName,
    price: price,
    notes: notes,
    lineUserId: lineUserId,
    lineDisplayName: lineDisplayName,
    durationMinutes: durationMinutes,
    customerId: customerId,
    birthday: birthday,
  });

  // ① スタッフ個別カレンダーに書き込み
  var staffCalendar = getCalendarForStaff_(assignedStaffId);
  var staffEvent = staffCalendar.createEvent(title, start, end, { description: description });

  // ② 共有カレンダーにもミラー書き込み（同じカレンダーなら2重書き込みしない）
  var sharedEventId = '';
  try {
    var sharedCalendar = getCalendar_();
    if (sharedCalendar.getId() !== staffCalendar.getId()) {
      var sharedEvent = sharedCalendar.createEvent(title, start, end, { description: description });
      sharedEventId = sharedEvent.getId();
    } else {
      sharedEventId = staffEvent.getId();
    }
  } catch (e) {
    // 共有カレンダーが取れない場合は個別だけで継続
  }

  appendToReservationsSheet_({
    createdAt: new Date(),
    eventId: staffEvent.getId(),
    sharedEventId: sharedEventId,
    date: dateStr,
    time: timeStr,
    customerName: customerName,
    menuName: menuName,
    staffId: assignedStaffId,
    staffName: assignedStaffName,
    price: price,
    notes: notes,
    lineUserId: lineUserId,
    lineDisplayName: lineDisplayName,
    customerId: customerId,
    birthday: birthday,
  });

  // lineUserId がある場合のみ顧客マスタに登録
  if (lineUserId) {
    upsertCustomer_({
      lineUserId: lineUserId,
      lineDisplayName: lineDisplayName,
      customerName: customerName,
      birthday: birthday,
    });
  }

  return {
    success: true,
    eventId: staffEvent.getId(),
    sharedEventId: sharedEventId,
    assignedStaffId: assignedStaffId,
    assignedStaffName: assignedStaffName,
  };
}

function pickAvailableStaff_(events, rangeStart, rangeEnd) {
  var blocks = buildActiveReserveBlocks_(events);
  var rs = rangeStart.getTime();
  var re = rangeEnd.getTime();
  var assignable = getAssignableStaff_(); // シートの表示順で試みる
  for (var i = 0; i < assignable.length; i++) {
    var sid = assignable[i].id;
    if (!isWithinStaffShift_(sid, rangeStart, rangeEnd)) continue;
    if (!hasOverlapBlocksForStaff_(blocks, sid, rs, re)) return sid;
  }
  return null;
}

function parseDateTime_(dateStr, timeStr) {
  var dp = dateStr.split('-');
  var tp = timeStr.split(':');
  var y = parseInt(dp[0], 10);
  var mo = parseInt(dp[1], 10);
  var d = parseInt(dp[2], 10);
  var h = parseInt(tp[0], 10);
  var m = parseInt(tp[1], 10);
  return new Date(y, mo - 1, d, h, m, 0);
}

function buildDescription_(data) {
  var isLine = !!data.lineUserId;
  var notesDisplay = data.notes ? data.notes : '（なし）';
  var priceDisplay = data.price ? '¥' + Number(data.price).toLocaleString('ja-JP') : '—';

  // ---- 人間が読むセクション ----
  var human = [];
  if (isLine) {
    human.push('■ LINE予約（自動登録）');
    human.push('');
    human.push('お客様名（予約フォーム）　' + data.customerName);
    human.push('LINEアカウント表示名　　　' + data.lineDisplayName);
    human.push('LINEユーザーID　　　　　　' + data.lineUserId);
  } else {
    human.push('■ 店舗予約（店頭登録）');
    human.push('');
    human.push('お客様名　　　　　　　　　' + data.customerName);
    if (data.customerId) {
      human.push('顧客ID　　　　　　　　　　' + data.customerId);
    }
  }
  human.push('メニュー　　　　　　　　　' + data.menuName);
  human.push('所要時間　　　　　　　　　' + data.durationMinutes + '分');
  human.push('料金（目安）　　　　　　　' + priceDisplay);
  if (data.birthday) {
    human.push('誕生日　　　　　　　　　　' + data.birthday);
  }
  human.push('ご要望・メモ　　　　　　　' + notesDisplay);
  human.push('担当スタッフ　　　　　　　' + (data.staffName || '—'));

  // ---- 機械読み取りセクション ----
  var separator = '────────────────────────';
  var machineNote = '※下記の英字「キー:値」の行は予約アプリ連携用です。削除しないでください。';
  var machine = [
    RESERVE_MARKER,
    'staffId:' + data.staffId,
    'staffName:' + (data.staffName || ''),
    'customerName:' + data.customerName,
    'menuName:' + data.menuName,
    'price:' + (data.price || ''),
    'durationMinutes:' + data.durationMinutes,
    'notes:' + (data.notes || ''),
    'lineUserId:' + (data.lineUserId || ''),
    'lineDisplayName:' + (data.lineDisplayName || ''),
    'customerId:' + (data.customerId || ''),
    'birthday:' + (data.birthday || ''),
  ];

  return human.join('\n') + '\n\n' + separator + '\n' + machineNote + '\n' + machine.join('\n');
}

// ------------------------------------------------------------
// スプレッドシート（任意）
// ------------------------------------------------------------

function getSpreadsheet_() {
  var ssId = getSpreadsheetId_();
  if (!ssId) throw new Error('SPREADSHEET_ID が未設定です');
  return SpreadsheetApp.openById(ssId);
}

function getOrCreateSheet_(name, header) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0 && header && header.length > 0) {
    sheet.getRange(1, 1, 1, header.length).setValues([header]);
  }
  return sheet;
}

/** Reservations シートの正規ヘッダー（v4: 17 列。ユーザー用と列構成を揃える） */
function reservationsHeader_() {
  return [
    '作成日時',
    'イベントID',
    '予約日',
    '開始時刻',
    'お客様名',
    'メニュー',
    'スタッフID',
    'スタッフ名',
    '料金',
    'ご要望',
    'LINEユーザーID',
    'LINE表示名',
    '顧客ID',
    '誕生日',
    '共有イベントID',
    'リマインダー送信済',
    '来店後フォロー送信済',
  ];
}

/** Customers シートの正規ヘッダー（v4: 9 列。ユーザー用と列構成を揃える） */
function customersHeader_() {
  return [
    'lineUserId',
    'LINE表示名',
    'お客様名',
    '誕生日',
    '初回登録日',
    '最終来店日',
    '最終誕生日送信年月',
    '最終休眠送信日',
    '最終誕生日当日送信日',
  ];
}

function appendToReservationsSheet_(row) {
  var ssId = getSpreadsheetId_();
  if (!ssId) return;

  var sheet = getOrCreateSheet_('Reservations', reservationsHeader_());
  ensureSheetWidth_(sheet, reservationsHeader_());

  sheet.appendRow([
    formatSheetsDateTime_(row.createdAt),
    row.eventId,
    row.date,
    row.time,
    row.customerName,
    row.menuName,
    row.staffId,
    row.staffName,
    row.price,
    row.notes,
    row.lineUserId,
    row.lineDisplayName,
    row.customerId || '',
    row.birthday || '',
    row.sharedEventId || '',
    '', // リマインダー送信済（店舗用は配信しないため常に空のまま）
    '', // 来店後フォロー送信済（同上）
  ]);
}

/**
 * シートの列数が指定ヘッダーより少ない場合に追加列を補い、ヘッダーを上書きする。
 */
function ensureSheetWidth_(sheet, header) {
  if (!sheet || !header || header.length === 0) return;
  var currentCols = sheet.getMaxColumns();
  if (currentCols < header.length) {
    sheet.insertColumnsAfter(currentCols, header.length - currentCols);
  }
  var lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    sheet.getRange(1, 1, 1, header.length).setValues([header]);
    return;
  }
  var existing = sheet.getRange(1, 1, 1, header.length).getValues()[0];
  for (var i = 0; i < header.length; i++) {
    if (!existing[i] || String(existing[i]).trim() === '') {
      sheet.getRange(1, i + 1).setValue(header[i]);
    }
  }
}

function formatSheetsDateTime_(d) {
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm:ss');
}

// ------------------------------------------------------------
// 共通
// ------------------------------------------------------------

function jsonResponse_(status, obj) {
  var output = ContentService.createTextOutput(JSON.stringify(obj));
  output.setMimeType(ContentService.MimeType.JSON);
  return output;
}

// ------------------------------------------------------------
// 初期化
// ------------------------------------------------------------

/**
 * Reservations シートのヘッダーを v4 仕様で書き込む。手動セットアップ用。
 */
function setupSpreadsheetHeader() {
  var ssId = getSpreadsheetId_();
  if (!ssId) throw new Error('SPREADSHEET_ID が未設定です');
  var sheet = getOrCreateSheet_('Reservations', reservationsHeader_());
  ensureSheetWidth_(sheet, reservationsHeader_());
}

function initApp() {
  CalendarApp.getAllCalendars();
  var ssId = getSpreadsheetId_();
  if (ssId) SpreadsheetApp.openById(ssId);
}

// ------------------------------------------------------------
// 顧客マスタ（Customers シート）
// ------------------------------------------------------------

/**
 * lineUserId をキーに顧客マスタを upsert する。
 * 列: A:lineUserId B:LINE表示名 C:お客様名 D:誕生日 E:初回登録日 F:最終来店日 G:最終誕生日送信年月
 */
function upsertCustomer_(params) {
  var ssId = getSpreadsheetId_();
  if (!ssId) return;
  var sheet = getOrCreateSheet_('Customers', customersHeader_());
  ensureSheetWidth_(sheet, customersHeader_());

  var lastRow = sheet.getLastRow();
  var today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');

  if (lastRow >= 2) {
    var ids = sheet.getRange(2, CUST_COL.LINE_USER_ID, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === params.lineUserId) {
        var row = i + 2;
        sheet.getRange(row, CUST_COL.LINE_DISPLAY_NAME).setValue(params.lineDisplayName || '');
        sheet.getRange(row, CUST_COL.CUSTOMER_NAME).setValue(params.customerName || '');
        var existingBirthday = String(sheet.getRange(row, CUST_COL.BIRTHDAY).getValue()).trim();
        if (!existingBirthday && params.birthday) {
          sheet.getRange(row, CUST_COL.BIRTHDAY).setValue(params.birthday);
        }
        sheet.getRange(row, CUST_COL.LAST_VISITED).setValue(today);
        return;
      }
    }
  }

  sheet.appendRow([
    params.lineUserId,
    params.lineDisplayName || '',
    params.customerName || '',
    params.birthday || '',
    today,
    today,
    '', // G: 最終誕生日送信年月（店舗用では使わないが列は揃える）
    '', // H: 最終休眠送信日
    '', // I: 最終誕生日当日送信日
  ]);
}

/**
 * StoreCustomers シートと Reservations / Customers のヘッダを用意する
 */
function setupStoreBookingSheets() {
  if (!getSpreadsheetId_()) throw new Error('SPREADSHEET_ID が未設定です');
  getOrCreateSheet_('StoreCustomers', [
    'customerId',
    'displayName',
    'searchKana',
    'phone',
    'createdAt',
    'updatedAt',
  ]);
  var resSheet = getOrCreateSheet_('Reservations', reservationsHeader_());
  ensureSheetWidth_(resSheet, reservationsHeader_());
  var custSheet = getOrCreateSheet_('Customers', customersHeader_());
  ensureSheetWidth_(custSheet, customersHeader_());
}

function normalizeReservationDateCell_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  }
  return String(v).replace(/\//g, '-').trim();
}

/**
 * Reservations を下から走査し、顧客 ID 優先、なければ表示名で最新 1 件を返す
 */
function findLastReservationForCustomer_(customerId, displayName) {
  if (!getSpreadsheetId_()) return null;
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Reservations');
  if (!sheet || sheet.getLastRow() < 2) return null;
  var lastRow = sheet.getLastRow();
  var numCols = Math.max(sheet.getLastColumn(), RES_COL_COUNT);
  var data = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  var cid = String(customerId || '').trim();
  var dname = String(displayName || '').trim();

  for (var r = data.length - 1; r >= 0; r--) {
    var row = data[r];
    var rowCustId = row.length >= RES_COL.CUSTOMER_ID
      ? String(row[RES_COL.CUSTOMER_ID - 1] || '').trim()
      : '';
    var name = String(row[RES_COL.CUSTOMER_NAME - 1] || '').trim();
    if (cid && rowCustId === cid) {
      return {
        date: normalizeReservationDateCell_(row[RES_COL.DATE - 1]),
        menuName: String(row[RES_COL.MENU_NAME - 1] || ''),
        staffId: String(row[RES_COL.STAFF_ID - 1] || ''),
      };
    }
    if (!cid && dname && name === dname) {
      return {
        date: normalizeReservationDateCell_(row[RES_COL.DATE - 1]),
        menuName: String(row[RES_COL.MENU_NAME - 1] || ''),
        staffId: String(row[RES_COL.STAFF_ID - 1] || ''),
      };
    }
  }
  return null;
}

function listStoreCustomers_() {
  if (!getSpreadsheetId_()) {
    throw new Error('SPREADSHEET_ID が未設定です');
  }
  var sheet = getOrCreateSheet_('StoreCustomers', [
    'customerId',
    'displayName',
    'searchKana',
    'phone',
    'createdAt',
    'updatedAt',
  ]);
  var data = sheet.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < data.length; i++) {
    var id = String(data[i][0] || '').trim();
    if (!id) continue;
    var displayName = String(data[i][1] || '');
    var searchKana = String(data[i][2] || '');
    var phone = String(data[i][3] || '');
    var last = findLastReservationForCustomer_(id, displayName);
    var lastObj = null;
    if (last && last.date && last.menuName) {
      lastObj = {
        date: last.date,
        menuName: last.menuName,
        staffId: last.staffId || STAFF_ID_ANY,
      };
    }
    out.push({
      customerId: id,
      displayName: displayName,
      searchKana: searchKana,
      phone: phone,
      lastReservation: lastObj,
    });
  }
  return { success: true, customers: out };
}

function registerStoreCustomer_(body) {
  if (!getSpreadsheetId_()) {
    throw new Error('SPREADSHEET_ID が未設定です');
  }
  var displayName = String(body.displayName || '').trim();
  if (!displayName) {
    throw new Error('displayName は必須です');
  }
  var searchKana = String(body.searchKana || '').trim();
  if (!searchKana) searchKana = displayName;
  var phone = String(body.phone || '').trim();
  var now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
  var id = 'sc-' + Utilities.getUuid().replace(/-/g, '').substring(0, 12);
  var sh = getOrCreateSheet_('StoreCustomers', [
    'customerId',
    'displayName',
    'searchKana',
    'phone',
    'createdAt',
    'updatedAt',
  ]);
  sh.appendRow([id, displayName, searchKana, phone, now, now]);
  return {
    success: true,
    customerId: id,
    displayName: displayName,
    searchKana: searchKana,
    phone: phone,
  };
}

// ------------------------------------------------------------
// 予約履歴（getReservations）
// ------------------------------------------------------------

/**
 * 顧客の予約履歴を共有カレンダーから取得する。
 */
function getReservations_(lineUserId, customerName, limit) {
  var calendar;
  try {
    calendar = getCalendar_();
  } catch (e) {
    return [];
  }

  var from = new Date();
  from.setMonth(from.getMonth() - 6);
  var to = new Date();
  to.setMonth(to.getMonth() + 6);
  var events = calendar.getEvents(from, to);

  var uid = String(lineUserId || '').trim();
  var cname = String(customerName || '').trim();
  var rows = [];

  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    if (!isReserveEvent_(ev)) continue;

    var evLineUserId = extractDescField_(ev, 'lineUserId');
    var evCustomerName = extractDescField_(ev, 'customerName');

    if (uid) {
      if (evLineUserId) {
        if (evLineUserId !== uid) continue;
      } else {
        if (!cname || !evCustomerName || evCustomerName !== cname) continue;
      }
    } else if (cname) {
      if (evCustomerName && evCustomerName !== cname) continue;
    } else {
      continue;
    }
    rows.push(buildReservationFromEvent_(ev));
  }

  rows.sort(function (a, b) {
    var ad = a.date + ' ' + a.time;
    var bd = b.date + ' ' + b.time;
    if (ad < bd) return 1;
    if (ad > bd) return -1;
    return 0;
  });

  var n = parseInt(limit || 30, 10);
  if (isNaN(n) || n <= 0) n = 30;
  return rows.slice(0, n);
}

/** カレンダーイベントから予約一覧用のオブジェクトを作る */
function buildReservationFromEvent_(ev) {
  var start = ev.getStartTime();
  var dateStr = Utilities.formatDate(start, TZ, 'yyyy-MM-dd');
  var timeStr = Utilities.formatDate(start, TZ, 'HH:mm');
  var priceRaw = extractDescField_(ev, 'price');
  var price = priceRaw ? Number(priceRaw) : 0;
  if (isNaN(price)) price = 0;

  return {
    id: ev.getId(),
    date: dateStr,
    time: timeStr,
    menuName: extractDescField_(ev, 'menuName'),
    staffName: extractDescField_(ev, 'staffName'),
    customerName: extractDescField_(ev, 'customerName'),
    price: price,
    status: inferReservationStatus_(ev, start),
  };
}

/** 予約のステータスを推定（cancelled / completed / upcoming） */
function inferReservationStatus_(ev, start) {
  if (isCancelledReserveEvent_(ev)) return 'cancelled';
  return start.getTime() > Date.now() ? 'upcoming' : 'completed';
}

// ------------------------------------------------------------
// キャンセル機能
// ------------------------------------------------------------

/**
 * 顧客ID または 表示名から、キャンセル可能な予約一覧を取得
 * 検索範囲: 前日〜60日後
 */
function getCancellableReservations_(body) {
  var customerId = String(body.customerId || '').trim();
  var displayName = String(body.displayName || '').trim();
  if (!customerId && !displayName) {
    throw new Error('customerId か displayName が必要です');
  }

  var now = new Date();
  var rangeStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  var rangeEnd = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

  var events;
  try {
    events = getCalendar_().getEvents(rangeStart, rangeEnd);
  } catch (e) {
    events = collectEventsAcrossStaffCalendars_(rangeStart, rangeEnd);
  }

  var out = [];
  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    if (!isReserveEvent_(ev)) continue;
    if (isCancelledReserveEvent_(ev)) continue;

    var evCustId = extractDescField_(ev, 'customerId');
    var evCustName = extractDescField_(ev, 'customerName');
    if (customerId && evCustId !== customerId) continue;
    if (!customerId && displayName && evCustName !== displayName) continue;

    var start = ev.getStartTime();
    out.push({
      eventId: ev.getId(),
      date: Utilities.formatDate(start, TZ, 'yyyy-MM-dd'),
      time: Utilities.formatDate(start, TZ, 'HH:mm'),
      menuName: extractDescField_(ev, 'menuName'),
      staffId: extractStaffId_(ev),
      title: ev.getTitle(),
    });
  }

  out.sort(function(a, b) {
    var da = a.date + ' ' + a.time;
    var db = b.date + ' ' + b.time;
    return da < db ? -1 : da > db ? 1 : 0;
  });

  return { success: true, reservations: out };
}

/**
 * 予約をキャンセル（個別と共有の両方を [キャンセル] 化）
 */
function cancelReservation_(body) {
  var eventId = String(body.eventId || '').trim();
  if (!eventId) throw new Error('eventId は必須です');

  var pair = findEventIdPair_(eventId);
  var individualEventId = (pair && pair.individualEventId) || eventId;
  var sharedEventId = (pair && pair.sharedEventId) || '';

  var individualEv = findEventByIdAcrossCalendars_(individualEventId);
  if (!individualEv) throw new Error('イベントが見つかりません: ' + individualEventId);
  if (!isReserveEvent_(individualEv)) throw new Error('予約アプリの予約ではありません');
  if (isCancelledReserveEvent_(individualEv)) throw new Error('すでにキャンセル済みです');
  markEventCancelled_(individualEv);

  if (sharedEventId && sharedEventId !== individualEventId) {
    try {
      var sharedCal = getCalendar_();
      var sharedEv = sharedCal.getEventById(sharedEventId);
      if (sharedEv && isReserveEvent_(sharedEv) && !isCancelledReserveEvent_(sharedEv)) {
        markEventCancelled_(sharedEv);
      }
    } catch (e) {
      // 共有が取れなくても個別は取消済みなので続行
    }
  }

  return { success: true, eventId: individualEventId, sharedEventId: sharedEventId };
}

/** イベントを「[キャンセル]…」タイトル＆ description に cancelledAt 追記 */
function markEventCancelled_(ev) {
  ev.setTitle('[キャンセル]' + ev.getTitle());
  var desc = ev.getDescription() || '';
  ev.setDescription(desc + '\ncancelledAt:' + formatSheetsDateTime_(new Date()));
}

/**
 * Reservations シートから渡された eventId に対応する個別/共有のペアを引く。
 */
function findEventIdPair_(eventId) {
  if (!getSpreadsheetId_()) return null;
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('Reservations');
  if (!sheet || sheet.getLastRow() < 2) return null;
  var lastRow = sheet.getLastRow();
  var numCols = Math.max(sheet.getLastColumn(), RES_COL_COUNT);
  var data = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  for (var r = 0; r < data.length; r++) {
    var row = data[r];
    var individualId = String(row[RES_COL.EVENT_ID - 1] || '').trim();
    var sharedId = row.length >= RES_COL.SHARED_EVENT_ID
      ? String(row[RES_COL.SHARED_EVENT_ID - 1] || '').trim()
      : '';
    if (individualId === eventId || sharedId === eventId) {
      return {
        individualEventId: individualId,
        sharedEventId: sharedId,
        rowIndex: r + 2,
      };
    }
  }
  return null;
}

/** 全スタッフのカレンダーと共有カレンダーを横断してイベントIDを探す */
function findEventByIdAcrossCalendars_(eventId) {
  var seen = {};
  var assignable = getAssignableStaff_();
  for (var i = 0; i < assignable.length; i++) {
    var cal = getCalendarForStaff_(assignable[i].id);
    var calId = cal.getId();
    if (seen[calId]) continue;
    seen[calId] = true;
    var ev = cal.getEventById(eventId);
    if (ev) return ev;
  }
  try {
    var shared = getCalendar_();
    if (!seen[shared.getId()]) {
      var sev = shared.getEventById(eventId);
      if (sev) return sev;
    }
  } catch (e) {}
  return null;
}

/** 指定期間のイベントを全スタッフカレンダー＋共有カレンダーから集める */
function collectEventsAcrossStaffCalendars_(rangeStart, rangeEnd) {
  var out = [];
  var seen = {};
  var assignable = getAssignableStaff_();
  for (var i = 0; i < assignable.length; i++) {
    var cal = getCalendarForStaff_(assignable[i].id);
    var calId = cal.getId();
    if (seen[calId]) continue;
    seen[calId] = true;
    var evs = cal.getEvents(rangeStart, rangeEnd);
    for (var ei = 0; ei < evs.length; ei++) out.push(evs[ei]);
  }
  try {
    var shared = getCalendar_();
    if (!seen[shared.getId()]) {
      var sevs = shared.getEvents(rangeStart, rangeEnd);
      for (var si = 0; si < sevs.length; si++) out.push(sevs[si]);
    }
  } catch (e) {}
  return out;
}

// ============================================================
// google.script.run 用パブリック関数
// ============================================================

function gasListStoreCustomers() {
  return listStoreCustomers_();
}

function gasRegisterStoreCustomer(body) {
  return registerStoreCustomer_(body);
}

function gasGetAvailability(body) {
  var durationMinutes = parseInt(body.durationMinutes || '60', 10);
  var slots = getAvailability_(body.date, body.staffId, durationMinutes);
  return { success: true, slots: slots };
}

function gasCreateReservation(body) {
  return createReservation_(body);
}

function gasGetCancellableReservations(body) {
  return getCancellableReservations_(body);
}

function gasCancelReservation(body) {
  return cancelReservation_(body);
}

// ============================================================
// 【店舗用ここまで】
//
// ユーザー用 Code.gs の 1401 行以降にあるステップ配信機能
// （sendBirthdayMessages / sendMonthlyMessages / sendReminderMessages /
//   sendAfterVisitMessages / sendReactivationMessages / sendBirthdayTodayMessages
//   および配信用ヘルパー loadDeliveryConfig_ / buildMessagesFromConfig_ /
//   sendLineMessages_ / normalizeImageUrl_ / defaultDeliveryConfig_ / PATH_TO_URL）
// は、この店舗用ファイルには**意図的に含めていない**。
//
// 店舗用GASでは時間トリガーを設定しないこと。配信はユーザー用GASの役割。
// ============================================================
