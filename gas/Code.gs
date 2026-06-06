/**
 * ============================================================
 * 【顧客】Trimming Salon GIA（ジア）／吹田市五月が丘南
 * 【業種】ペットサロン（トリミング）  【作成日】2026-06-04
 * 【種別】★ユーザー用GAS（配信あり・フル版）★
 *   - このファイルはユーザー用LIFFスプレッドシート(A)に紐づく。
 *   - 時間トリガーを設定し、ステップ配信を全自動で動かす。
 *   - 店舗用(store-booking)には絶対に使わない。店舗用は Code.store.gs を使う。
 * ============================================================
 *
 * 予約専用 GAS v4（ユーザー LIFF・店舗 store-booking どちらからも利用可）
 *
 * リポジトリ上の配置: gas/reservation-only-user-and-store-v4/Code.gs
 *
 * v3 からの変更点:
 *  🟢 ① 来店後フォロー（sendAfterVisitMessages）を追加
 *      - 前日に来店した顧客へ翌日メッセージ（Googleクチコミ誘導等）
 *      - Reservations シートに 17 列目「来店後フォロー送信済」を追加
 *      - 配信種別 'after_visit' で配信設定シートから読み込み
 *  🟢 ② 休眠顧客掘り起こし（sendReactivationMessages）を追加
 *      - 最終来店から90日以上経過した顧客へ週次配信
 *      - Customers シートに 8 列目「最終休眠送信日」を追加
 *      - 30日以内に再送しないクールダウン付き
 *      - 配信種別 'reactivation' で配信設定シートから読み込み
 *  🟢 ③ 誕生日当日クーポン（sendBirthdayTodayMessages）を追加
 *      - 誕生日当日に高単価のお祝いクーポンを送信
 *      - Customers シートに 9 列目「最終誕生日当日送信日」を追加
 *      - 配信種別 'birthday_today' で配信設定シートから読み込み
 *
 * v3 までの変更点（参考。詳細は old/ 配下の README 参照）:
 *  v3: LockService 二重予約防止／配信設定シート方式／画像メッセージ対応／PATH_TO_URL
 *  v2: 個別カレンダー＋共有カレンダーの両方に書き込み（ミラー）
 *  v1: 初版（個別カレンダーのみ）
 *
 * 依存:
 *  - スタッフ設定シート（A:staffId B:名前 C:ふりがな D:シフト開始 E:シフト終了
 *                        F:カレンダーID G:表示順 H:有効）
 *  - Reservations シート（自動生成・17 列）
 *  - Customers シート（自動生成・9 列）
 *  - StoreCustomers シート（店舗予約用）
 *  - 配信設定シート（任意・各種配信のカスタマイズ用。詳細は loadDeliveryConfigs_ 参照）
 *
 * 必須スクリプトプロパティ:
 *  - CALENDAR_ID（共有カレンダー。全予約のミラー先・履歴の参照元）
 *  - SPREADSHEET_ID（スタッフ設定・各シートの格納先）
 *  - LINE_CHANNEL_ACCESS_TOKEN（誕生日メッセージ・リマインダー・各種配信を使う場合）
 *
 * トリガー設定（推奨）:
 *  - sendReminderMessages       : 毎日 12:00（前日リマインド）
 *  - sendAfterVisitMessages     : 毎日 10:00（来店後フォロー）
 *  - sendBirthdayTodayMessages  : 毎日 09:00（誕生日当日クーポン）
 *  - sendBirthdayMessages       : 毎月 1日（誕生月メッセージ）
 *  - sendMonthlyMessages        : 毎月 1日（月次定期配信）
 *  - sendReactivationMessages   : 毎週月曜 09:00（休眠顧客掘り起こし）
 * ============================================================
 */

var TZ = 'Asia/Tokyo';

var PROP_KEYS = {
  CALENDAR_ID: 'CALENDAR_ID',
  SPREADSHEET_ID: 'SPREADSHEET_ID',
  LINE_CHANNEL_ACCESS_TOKEN: 'LINE_CHANNEL_ACCESS_TOKEN',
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
  REMINDER_SENT:     16, // v3 追加: 'sent' か空
  AFTER_VISIT_SENT:  17, // v4 追加: 'sent' か空
};
var RES_COL_COUNT = 17;

// Customers シートの列定義
var CUST_COL = {
  LINE_USER_ID:               1,
  LINE_DISPLAY_NAME:          2,
  CUSTOMER_NAME:              3,
  BIRTHDAY:                   4,
  FIRST_REGISTERED:           5,
  LAST_VISITED:               6,
  LAST_BIRTHDAY_SENT_YM:      7, // v3 追加: 'YYYY-MM'
  LAST_REACTIVATION_SENT:     8, // v4 追加: 'YYYY-MM-DD'
  LAST_BIRTHDAY_TODAY_SENT:   9, // v4 追加: 'YYYY-MM-DD'
};
var CUST_COL_COUNT = 9;

// 休眠掘り起こしの判定パラメータ
var REACTIVATION_DAYS_THRESHOLD = 90; // 最終来店からこの日数を超えた人が対象
var REACTIVATION_COOLDOWN_DAYS  = 30; // 前回送信からこの日数以内は再送しない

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
// 予約作成（v3: LockService で二重予約防止）
// ------------------------------------------------------------

/**
 * 予約作成のエントリ。スクリプトロックで全体を保護する。
 *
 * Why ロックが必要か:
 *  「空き判定 → createEvent」の間に別リクエストが入ると同枠で2件発生する。
 *  GAS のスクリプトロックはスクリプト全体（同じプロジェクト）で直列化されるため、
 *  ここで取得すれば createReservation_ の呼び出しは必ず1リクエストずつ実行される。
 */
function createReservation_(body) {
  var lock = LockService.getScriptLock();
  // throws if cannot acquire within timeout
  lock.waitLock(LOCK_WAIT_MS);
  try {
    return createReservationLocked_(body);
  } finally {
    // どんな経路で抜けても必ず解放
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

  // 空き判定・割り当ては「指名なし」「指名あり」で挙動が異なる。
  // ロック取得後に再確認することで「直前の他リクエストで埋まった」も検出する。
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

  // タイトルと description は個別・共有とも同じ内容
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

  // lineUserId がある場合のみ顧客マスタに登録（未登録なら追加、登録済みなら誕生日だけ更新）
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

/** Reservations シートの正規ヘッダー（v4: 17 列） */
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

/** Customers シートの正規ヘッダー（v4: 9 列） */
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
    '', // リマインダー送信済（初期は空。送信後に 'sent' を入れる）
    '', // 来店後フォロー送信済（初期は空。送信後に 'sent' を入れる）
  ]);
}

/**
 * シートの列数が指定ヘッダーより少ない場合に追加列を補い、ヘッダーを上書きする。
 * 古いシート（v1/v2）のまま運用していた場合に v3 の列を自動追加するための仕組み。
 */
function ensureSheetWidth_(sheet, header) {
  if (!sheet || !header || header.length === 0) return;
  var currentCols = sheet.getMaxColumns();
  if (currentCols < header.length) {
    sheet.insertColumnsAfter(currentCols, header.length - currentCols);
  }
  // ヘッダー行が空なら全列書く。既存ヘッダーは上書きしない（運用中の名称変更を尊重）。
  // ただし「不足列」のヘッダーセルが空なら追記する。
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
 * Reservations シートのヘッダーを v3 仕様（16 列）で書き込む。
 * 手動セットアップ用。既存シートに対して呼んでも安全（足りない列だけ補う）。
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
 * - 未登録 → 新規追加
 * - 登録済み → 表示名・お客様名は最新で上書き、誕生日（空→有の場合のみ）と最終来店日を更新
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
        // LINE表示名・お客様名を更新
        sheet.getRange(row, CUST_COL.LINE_DISPLAY_NAME).setValue(params.lineDisplayName || '');
        sheet.getRange(row, CUST_COL.CUSTOMER_NAME).setValue(params.customerName || '');
        // 誕生日は「今まで空で、今回値がある」場合のみ上書き
        var existingBirthday = String(sheet.getRange(row, CUST_COL.BIRTHDAY).getValue()).trim();
        if (!existingBirthday && params.birthday) {
          sheet.getRange(row, CUST_COL.BIRTHDAY).setValue(params.birthday);
        }
        // 最終来店日は常に更新
        sheet.getRange(row, CUST_COL.LAST_VISITED).setValue(today);
        return;
      }
    }
  }

  // 未登録 → 新規追加（G/H/I 列は空のまま。各種配信送信時にセットされる）
  sheet.appendRow([
    params.lineUserId,
    params.lineDisplayName || '',
    params.customerName || '',
    params.birthday || '',
    today,
    today,
    '', // G: 最終誕生日送信年月
    '', // H: 最終休眠送信日（v4）
    '', // I: 最終誕生日当日送信日（v4）
  ]);
}

/**
 * StoreCustomers シートと Reservations のヘッダを用意する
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
 * lineUserId 一致を優先、なければ customerName 一致で絞り込む。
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
        // 旧データ（lineUserId 未保存）はお客様名で絞り込み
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

  // v3: 共有カレンダーは全予約のミラーなのでここから取得すれば十分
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
 * 予約をキャンセル
 * - タイトルを [キャンセル]元タイトル に変更
 * - 説明欄に cancelledAt: を追記
 * - 個別と共有の両方を [キャンセル] 化
 */
function cancelReservation_(body) {
  var eventId = String(body.eventId || '').trim();
  if (!eventId) throw new Error('eventId は必須です');

  // Reservations シートからペアの個別/共有 eventId を引く
  var pair = findEventIdPair_(eventId);
  var individualEventId = (pair && pair.individualEventId) || eventId;
  var sharedEventId = (pair && pair.sharedEventId) || '';

  // 個別カレンダー側のイベントを取消
  var individualEv = findEventByIdAcrossCalendars_(individualEventId);
  if (!individualEv) throw new Error('イベントが見つかりません: ' + individualEventId);
  if (!isReserveEvent_(individualEv)) throw new Error('予約アプリの予約ではありません');
  if (isCancelledReserveEvent_(individualEv)) throw new Error('すでにキャンセル済みです');
  markEventCancelled_(individualEv);

  // 共有カレンダー側のイベントも取消（あれば）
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
 * Reservations シートから渡された eventId に対応する
 * 個別/共有のペアを引く。eventId は個別側でも共有側でも可。
 *
 * - row[RES_COL.EVENT_ID - 1]         = 個別カレンダー側のイベントID
 * - row[RES_COL.SHARED_EVENT_ID - 1]  = 共有カレンダー側のイベントID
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
        rowIndex: r + 2, // シート上の実行番号（ヘッダー1行目）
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
  // 共有カレンダーもフォールバックで探す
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

// ------------------------------------------------------------
// 誕生日メッセージ（毎月1日にトリガー実行）
// ------------------------------------------------------------

/**
 * Customers シートを舐めて、今月が誕生日の人に LINE メッセージを送る。
 * GAS トリガー: 月次 / 毎月1日 に実行する。
 *
 * v3: G 列「最終誕生日送信年月（YYYY-MM）」で重複送信を防止する。
 *   - 同月内に再実行しても、すでに今月の年月が入っている人はスキップ
 *   - 失敗した人は更新されないので、翌日リトライで再送可能
 *
 * メッセージ文面・クーポン・画像は「配信設定」シートの配信種別 'birthday' 行から読む。
 * 該当行がなければデフォルト文面を使う。
 *
 * 必須スクリプトプロパティ: LINE_CHANNEL_ACCESS_TOKEN
 */
function sendBirthdayMessages() {
  var token = PropertiesService.getScriptProperties()
    .getProperty(PROP_KEYS.LINE_CHANNEL_ACCESS_TOKEN);
  if (!token) {
    Logger.log('LINE_CHANNEL_ACCESS_TOKEN が未設定のため誕生日メッセージをスキップしました');
    return { sent: 0, skipped: 0, failed: 0 };
  }

  var ssId = getSpreadsheetId_();
  if (!ssId) return { sent: 0, skipped: 0, failed: 0 };
  var ss = SpreadsheetApp.openById(ssId);
  var custSheet = ss.getSheetByName('Customers');
  if (!custSheet || custSheet.getLastRow() < 2) return { sent: 0, skipped: 0, failed: 0 };

  // v3 の列を保証（古いシートに G 列を追加する）
  ensureSheetWidth_(custSheet, customersHeader_());

  var now = new Date();
  var thisMonth = parseInt(Utilities.formatDate(now, TZ, 'M'), 10); // 1〜12
  var thisYearMonth = Utilities.formatDate(now, TZ, 'yyyy-MM');     // 'YYYY-MM'

  // 配信設定シートから 'birthday' 行を取得（なければデフォルト設定を使う）
  var deliveryConfig = loadDeliveryConfig_(ss, 'birthday', null);

  var lastRow = custSheet.getLastRow();
  var rows = custSheet.getRange(2, 1, lastRow - 1, CUST_COL_COUNT).getValues();

  var sent = 0;
  var skipped = 0;
  var failed = 0;

  for (var i = 0; i < rows.length; i++) {
    var lineUserId      = String(rows[i][CUST_COL.LINE_USER_ID - 1] || '').trim();
    var lineDisplayName = String(rows[i][CUST_COL.LINE_DISPLAY_NAME - 1] || '').trim();
    var customerName    = String(rows[i][CUST_COL.CUSTOMER_NAME - 1] || '').trim();
    var birthday        = String(rows[i][CUST_COL.BIRTHDAY - 1] || '').trim();
    var lastSentYM      = String(rows[i][CUST_COL.LAST_BIRTHDAY_SENT_YM - 1] || '').trim();

    if (!lineUserId || !birthday) continue;

    // 誕生月の抽出
    var birthdayMonth = extractBirthdayMonth_(birthday);
    if (birthdayMonth !== thisMonth) continue;

    // 今月すでに送信済みならスキップ（重複防止）
    if (lastSentYM === thisYearMonth) {
      skipped++;
      continue;
    }

    var displayName = lineDisplayName || customerName;
    var messages = buildMessagesFromConfig_(deliveryConfig, displayName);

    try {
      sendLineMessages_(token, lineUserId, messages);
      // 送信成功時のみ G 列を今月年月で更新（失敗時は更新せず翌日再試行可能にする）
      custSheet.getRange(i + 2, CUST_COL.LAST_BIRTHDAY_SENT_YM).setValue(thisYearMonth);
      sent++;
      Utilities.sleep(50); // LINE Messaging API のレート制限対策（500通/秒上限を踏まない範囲）
    } catch (e) {
      failed++;
      Logger.log('誕生日メッセージ送信失敗 lineUserId=' + lineUserId + ' : ' + e.message);
    }
  }
  Logger.log('誕生日メッセージ完了: 送信=' + sent + ' / スキップ(送信済)=' + skipped + ' / 失敗=' + failed);
  return { sent: sent, skipped: skipped, failed: failed };
}

/**
 * 月次定期配信（成人式・母の日・年末挨拶など）を全顧客に送る。
 * GAS トリガー: 月次 / 毎月1日 に実行する（sendBirthdayMessages と同じトリガーでOK）。
 *
 * 「配信設定」シートの配信種別 'monthly' 行のうち、B列の対象月が今月と一致する行を全実行する。
 * 複数行一致した場合はすべて送信する（例: 5月に「母の日」と「GW割引」を両方設定可能）。
 *
 * 重複防止: Reservations のような個別フラグは持たない。
 *   同月に再実行されると同じメッセージが再送される。
 *   通常は毎月1日の1回実行なので問題ない。
 *
 * 必須スクリプトプロパティ: LINE_CHANNEL_ACCESS_TOKEN
 */
function sendMonthlyMessages() {
  var token = PropertiesService.getScriptProperties()
    .getProperty(PROP_KEYS.LINE_CHANNEL_ACCESS_TOKEN);
  if (!token) {
    Logger.log('LINE_CHANNEL_ACCESS_TOKEN が未設定のため月次配信をスキップしました');
    return { sent: 0, skipped: 0, failed: 0 };
  }

  var ssId = getSpreadsheetId_();
  if (!ssId) return { sent: 0, skipped: 0, failed: 0 };
  var ss = SpreadsheetApp.openById(ssId);

  var now = new Date();
  var thisMonth = parseInt(Utilities.formatDate(now, TZ, 'M'), 10);

  // 今月対象の 'monthly' 設定を全件取得
  var configs = loadDeliveryConfigs_(ss, 'monthly', thisMonth);
  if (configs.length === 0) {
    Logger.log('月次配信: ' + thisMonth + '月対象の配信設定なし。スキップします。');
    return { sent: 0, skipped: 0, failed: 0 };
  }

  // 送信先: Customers シートの全顧客（lineUserId がある人）
  var custSheet = ss.getSheetByName('Customers');
  if (!custSheet || custSheet.getLastRow() < 2) return { sent: 0, skipped: 0, failed: 0 };
  ensureSheetWidth_(custSheet, customersHeader_());

  var rows = custSheet.getRange(2, 1, custSheet.getLastRow() - 1, CUST_COL_COUNT).getValues();

  var totalSent = 0;
  var totalFailed = 0;

  // 設定が複数あれば順番に全員へ送信
  for (var ci = 0; ci < configs.length; ci++) {
    var config = configs[ci];
    Logger.log('月次配信実行: ' + config.memo + ' (' + thisMonth + '月)');

    for (var i = 0; i < rows.length; i++) {
      var lineUserId      = String(rows[i][CUST_COL.LINE_USER_ID - 1] || '').trim();
      var lineDisplayName = String(rows[i][CUST_COL.LINE_DISPLAY_NAME - 1] || '').trim();
      var customerName    = String(rows[i][CUST_COL.CUSTOMER_NAME - 1] || '').trim();
      if (!lineUserId) continue;

      var displayName = lineDisplayName || customerName;
      var messages = buildMessagesFromConfig_(config, displayName);

      try {
        sendLineMessages_(token, lineUserId, messages);
        totalSent++;
        Utilities.sleep(50);
      } catch (e) {
        totalFailed++;
        Logger.log('月次配信失敗 lineUserId=' + lineUserId + ' : ' + e.message);
      }
    }
  }
  Logger.log('月次配信完了: 送信=' + totalSent + ' / 失敗=' + totalFailed);
  return { sent: totalSent, skipped: 0, failed: totalFailed };
}

/**
 * 誕生日文字列から月（1〜12 の整数）を取り出す。
 * 受け付ける表現:
 *   - "0408" / "1230" などの 4 桁 MMDD
 *   - "407"  などの 3 桁（先頭 0 が落ちた MMDD。先頭 1 文字が月）
 *   - "1990/04/15", "1990-04-15", "4月15日", "04/15" など区切り付き
 */
function extractBirthdayMonth_(birthday) {
  var s = String(birthday || '').trim();
  if (!s) return 0;
  if (/^\d{4}$/.test(s)) {
    return parseInt(s.substring(0, 2), 10);
  }
  if (/^\d{3}$/.test(s)) {
    return parseInt(s.substring(0, 1), 10);
  }
  // 区切りあり："yyyy/mm/dd" "mm/dd" "m月d日" 等。最後から2番目のトークン or 最初の数字を月とみなす
  var parts = s.split(/[\/\-月日\.]/).filter(function(t) { return t !== ''; });
  if (parts.length === 0) return 0;
  if (parts.length >= 3 && /^\d{4}$/.test(parts[0])) {
    // yyyy/mm/dd
    return parseInt(parts[1], 10);
  }
  // mm/dd or m月d日
  return parseInt(parts[0], 10);
}

// ------------------------------------------------------------
// 前日リマインド（毎日12時にトリガー実行）
// ------------------------------------------------------------

/**
 * Reservations シートを舐めて、明日が予約日の人にリマインドを送る。
 * GAS トリガー: 日次 / 毎日 正午（12:00〜13:00）に実行する。
 *
 * v3 の改良点:
 *  - キャンセル済み予約は除外（カレンダーイベントから判定）
 *  - 16 列目「リマインダー送信済」に 'sent' を書き込み、重複送信を防止
 *
 * 必須スクリプトプロパティ: LINE_CHANNEL_ACCESS_TOKEN
 */
function sendReminderMessages() {
  var token = PropertiesService.getScriptProperties()
    .getProperty(PROP_KEYS.LINE_CHANNEL_ACCESS_TOKEN);
  if (!token) {
    Logger.log('LINE_CHANNEL_ACCESS_TOKEN が未設定のためリマインドをスキップしました');
    return { sent: 0, skippedAlreadySent: 0, skippedCancelled: 0, failed: 0 };
  }

  var ssId = getSpreadsheetId_();
  if (!ssId) return { sent: 0, skippedAlreadySent: 0, skippedCancelled: 0, failed: 0 };
  var ss = SpreadsheetApp.openById(ssId);
  var sheet = ss.getSheetByName('Reservations');
  if (!sheet || sheet.getLastRow() < 2) return { sent: 0, skippedAlreadySent: 0, skippedCancelled: 0, failed: 0 };

  // v3 の列を保証（古いシートに 16 列目を追加する）
  ensureSheetWidth_(sheet, reservationsHeader_());

  // 「明日」の日付文字列 yyyy-MM-dd
  var tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  var tomorrowStr = Utilities.formatDate(tomorrow, TZ, 'yyyy-MM-dd');

  var lastRow = sheet.getLastRow();
  var numCols = Math.max(sheet.getLastColumn(), RES_COL_COUNT);
  var rows = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();

  var sent = 0;
  var skippedAlreadySent = 0;
  var skippedCancelled = 0;
  var failed = 0;

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];

    // 明日の予約だけ対象
    var reservationDate = normalizeReservationDateCell_(row[RES_COL.DATE - 1]);
    if (reservationDate !== tomorrowStr) continue;

    var lineUserId = String(row[RES_COL.LINE_USER_ID - 1] || '').trim();
    if (!lineUserId) continue;

    // 重複送信防止: 既に送ってある行はスキップ
    var reminderFlag = String(row[RES_COL.REMINDER_SENT - 1] || '').trim();
    if (reminderFlag === 'sent') {
      skippedAlreadySent++;
      continue;
    }

    // キャンセル済み判定: 共有カレンダー → 個別カレンダー → 個別シート の順でフォールバック
    var eventId = String(row[RES_COL.EVENT_ID - 1] || '').trim();
    var sharedEventId = String(row[RES_COL.SHARED_EVENT_ID - 1] || '').trim();
    if (isReservationCancelled_(eventId, sharedEventId)) {
      skippedCancelled++;
      continue;
    }

    var time         = String(row[RES_COL.TIME - 1] || '').trim();
    var customerName = String(row[RES_COL.CUSTOMER_NAME - 1] || '').trim();
    var menuName     = String(row[RES_COL.MENU_NAME - 1] || '').trim();
    var staffName    = String(row[RES_COL.STAFF_NAME - 1] || '').trim();

    // 時刻表示: Date オブジェクトの場合は "HH:mm" に変換
    if (Object.prototype.toString.call(row[RES_COL.TIME - 1]) === '[object Date]') {
      time = Utilities.formatDate(row[RES_COL.TIME - 1], TZ, 'HH:mm');
    }

    var message = [
      '【予約リマインド】',
      '明日のご予約をお知らせします。',
      '',
      '日時　: ' + tomorrowStr.replace(/-/g, '/') + ' ' + time,
      'メニュー: ' + menuName,
      '担当　: ' + staffName,
      '',
      'ご来店をお待ちしております。',
      '',
      '※ 行き違いや誤ってお送りする場合がございます。ご容赦ください。',
      '最新のご予約状況はお客様予約ページよりご確認いただけます。',
    ].join('\n');

    try {
      sendLineMessages_(token, lineUserId, [{ type: 'text', text: message }]);
      sheet.getRange(i + 2, RES_COL.REMINDER_SENT).setValue('sent');
      sent++;
      Utilities.sleep(50);
    } catch (e) {
      failed++;
      Logger.log('リマインド送信失敗 lineUserId=' + lineUserId + ' : ' + e.message);
    }
  }
  Logger.log(
    'リマインド完了: 送信=' + sent +
    ' / スキップ(送信済)=' + skippedAlreadySent +
    ' / スキップ(キャンセル)=' + skippedCancelled +
    ' / 失敗=' + failed
  );
  return {
    sent: sent,
    skippedAlreadySent: skippedAlreadySent,
    skippedCancelled: skippedCancelled,
    failed: failed,
  };
}

/**
 * 渡されたイベントIDの予約がキャンセル済みか判定する。
 * 共有カレンダー優先、なければ個別カレンダーを横断検索する。
 * どちらにも見つからない場合は「キャンセルされていない」と扱う（保守的）。
 */
function isReservationCancelled_(individualEventId, sharedEventId) {
  // 共有カレンダーで判定（v2 以降は基本ここに必ずある）
  if (sharedEventId) {
    try {
      var sharedCal = getCalendar_();
      var sharedEv = sharedCal.getEventById(sharedEventId);
      if (sharedEv) {
        return isCancelledReserveEvent_(sharedEv);
      }
    } catch (e) {
      // 共有カレンダーが取れない場合は個別側にフォールバック
    }
  }
  if (individualEventId) {
    var ev = findEventByIdAcrossCalendars_(individualEventId);
    if (ev) {
      return isCancelledReserveEvent_(ev);
    }
  }
  return false; // 見つからなければキャンセル扱いにしない（誤スキップを避ける）
}

// ------------------------------------------------------------
// v4: 来店後フォロー（毎日朝にトリガー実行）
// ------------------------------------------------------------

/**
 * 前日に来店した顧客へフォローメッセージを送る（Googleクチコミ誘導等）。
 * GAS トリガー: 日次 / 毎日 朝（10:00〜11:00推奨）に実行する。
 *
 * 仕様:
 *  - 前日が予約日（来店日）の Reservations 行を対象とする
 *  - キャンセル済みは除外
 *  - 17 列目「来店後フォロー送信済」が 'sent' のものはスキップ（重複防止）
 *  - 文面・画像は配信設定シートの 'after_visit' 行から読む
 *
 * 必須スクリプトプロパティ: LINE_CHANNEL_ACCESS_TOKEN
 */
function sendAfterVisitMessages() {
  var token = PropertiesService.getScriptProperties()
    .getProperty(PROP_KEYS.LINE_CHANNEL_ACCESS_TOKEN);
  if (!token) {
    Logger.log('LINE_CHANNEL_ACCESS_TOKEN が未設定のため来店後フォローをスキップしました');
    return { sent: 0, skippedAlreadySent: 0, skippedCancelled: 0, failed: 0 };
  }

  var ssId = getSpreadsheetId_();
  if (!ssId) return { sent: 0, skippedAlreadySent: 0, skippedCancelled: 0, failed: 0 };
  var ss = SpreadsheetApp.openById(ssId);
  var sheet = ss.getSheetByName('Reservations');
  if (!sheet || sheet.getLastRow() < 2) {
    return { sent: 0, skippedAlreadySent: 0, skippedCancelled: 0, failed: 0 };
  }

  // v4 の列を保証（古いシートに 17 列目を追加する）
  ensureSheetWidth_(sheet, reservationsHeader_());

  // 配信設定の取得（'after_visit' 行・なければデフォルト）
  var config = loadDeliveryConfig_(ss, 'after_visit', null);

  // 「昨日」の日付文字列 yyyy-MM-dd
  var yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  var yesterdayStr = Utilities.formatDate(yesterday, TZ, 'yyyy-MM-dd');

  var lastRow = sheet.getLastRow();
  var numCols = Math.max(sheet.getLastColumn(), RES_COL_COUNT);
  var rows = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();

  var sent = 0;
  var skippedAlreadySent = 0;
  var skippedCancelled = 0;
  var failed = 0;

  // 同日に同じユーザーへ複数送らないためのキャッシュ
  var sentInThisRun = {};

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];

    // 昨日の予約だけ対象
    var reservationDate = normalizeReservationDateCell_(row[RES_COL.DATE - 1]);
    if (reservationDate !== yesterdayStr) continue;

    var lineUserId = String(row[RES_COL.LINE_USER_ID - 1] || '').trim();
    if (!lineUserId) continue;

    // 重複送信防止: 既に送ってある行はスキップ
    var sentFlag = String(row[RES_COL.AFTER_VISIT_SENT - 1] || '').trim();
    if (sentFlag === 'sent') {
      skippedAlreadySent++;
      continue;
    }

    // キャンセル済み判定
    var eventId = String(row[RES_COL.EVENT_ID - 1] || '').trim();
    var sharedEventId = String(row[RES_COL.SHARED_EVENT_ID - 1] || '').trim();
    if (isReservationCancelled_(eventId, sharedEventId)) {
      skippedCancelled++;
      // フラグを立てておくと翌日以降の走査がスキップできて速い
      sheet.getRange(i + 2, RES_COL.AFTER_VISIT_SENT).setValue('cancelled');
      continue;
    }

    // 1日複数予約が入っている場合は1通だけ送る（2回目以降はフラグだけ立てる）
    if (sentInThisRun[lineUserId]) {
      sheet.getRange(i + 2, RES_COL.AFTER_VISIT_SENT).setValue('sent');
      skippedAlreadySent++;
      continue;
    }

    var lineDisplayName = String(row[RES_COL.LINE_DISPLAY_NAME - 1] || '').trim();
    var customerName    = String(row[RES_COL.CUSTOMER_NAME - 1] || '').trim();
    var displayName = lineDisplayName || customerName;

    var messages = buildMessagesFromConfig_(config, displayName);

    // 配信設定が空っぽならデフォルト文面を入れる
    if (!config.bodyTpl) {
      messages = [{
        type: 'text',
        text: (displayName || 'お客様') + 'さん\n\n昨日はご来店いただきありがとうございました。\n\nお時間ありましたら、ぜひ Google マップでのクチコミにご協力いただけますと幸いです。\n次回のご来店もお待ちしております。',
      }];
    }

    try {
      sendLineMessages_(token, lineUserId, messages);
      sheet.getRange(i + 2, RES_COL.AFTER_VISIT_SENT).setValue('sent');
      sentInThisRun[lineUserId] = true;
      sent++;
      Utilities.sleep(50);
    } catch (e) {
      failed++;
      Logger.log('来店後フォロー送信失敗 lineUserId=' + lineUserId + ' : ' + e.message);
    }
  }
  Logger.log(
    '来店後フォロー完了: 送信=' + sent +
    ' / スキップ(送信済or同日重複)=' + skippedAlreadySent +
    ' / スキップ(キャンセル)=' + skippedCancelled +
    ' / 失敗=' + failed
  );
  return { sent: sent, skippedAlreadySent: skippedAlreadySent, skippedCancelled: skippedCancelled, failed: failed };
}

// ------------------------------------------------------------
// v4: 休眠顧客掘り起こし（週次トリガー実行）
// ------------------------------------------------------------

/**
 * 最終来店から REACTIVATION_DAYS_THRESHOLD 日以上経過した顧客へ呼び戻し配信。
 * GAS トリガー: 週次 / 毎週月曜 09:00 推奨。
 *
 * 仕様:
 *  - Customers シートの「最終来店日」が90日超前 の人を対象
 *  - 「最終休眠送信日」が30日以内なら再送しない（クールダウン）
 *  - 文面・クーポン・画像は配信設定シートの 'reactivation' 行から読む
 *  - 配信設定が空ならデフォルト文面（クーポン無し）を使う
 *
 * 必須スクリプトプロパティ: LINE_CHANNEL_ACCESS_TOKEN
 */
function sendReactivationMessages() {
  var token = PropertiesService.getScriptProperties()
    .getProperty(PROP_KEYS.LINE_CHANNEL_ACCESS_TOKEN);
  if (!token) {
    Logger.log('LINE_CHANNEL_ACCESS_TOKEN が未設定のため休眠掘り起こしをスキップしました');
    return { sent: 0, skippedCooldown: 0, skippedRecent: 0, failed: 0 };
  }

  var ssId = getSpreadsheetId_();
  if (!ssId) return { sent: 0, skippedCooldown: 0, skippedRecent: 0, failed: 0 };
  var ss = SpreadsheetApp.openById(ssId);
  var custSheet = ss.getSheetByName('Customers');
  if (!custSheet || custSheet.getLastRow() < 2) {
    return { sent: 0, skippedCooldown: 0, skippedRecent: 0, failed: 0 };
  }

  // v4 の列を保証（古いシートに 8/9 列目を追加する）
  ensureSheetWidth_(custSheet, customersHeader_());

  // 配信設定の取得（'reactivation' 行・なければデフォルト）
  var config = loadDeliveryConfig_(ss, 'reactivation', null);

  var now = new Date();
  var msPerDay = 24 * 60 * 60 * 1000;
  var thresholdDate = new Date(now.getTime() - REACTIVATION_DAYS_THRESHOLD * msPerDay);
  var cooldownDate  = new Date(now.getTime() - REACTIVATION_COOLDOWN_DAYS  * msPerDay);
  var todayStr = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');

  var lastRow = custSheet.getLastRow();
  var rows = custSheet.getRange(2, 1, lastRow - 1, CUST_COL_COUNT).getValues();

  var sent = 0;
  var skippedRecent = 0;   // 90日経ってない人（来店して間もない）
  var skippedCooldown = 0; // 30日以内に呼び戻しを送った人
  var failed = 0;

  for (var i = 0; i < rows.length; i++) {
    var lineUserId      = String(rows[i][CUST_COL.LINE_USER_ID - 1] || '').trim();
    var lineDisplayName = String(rows[i][CUST_COL.LINE_DISPLAY_NAME - 1] || '').trim();
    var customerName    = String(rows[i][CUST_COL.CUSTOMER_NAME - 1] || '').trim();
    var lastVisitedRaw  = rows[i][CUST_COL.LAST_VISITED - 1];
    var lastReactRaw    = rows[i][CUST_COL.LAST_REACTIVATION_SENT - 1];

    if (!lineUserId) continue;

    var lastVisited = parseDateLoose_(lastVisitedRaw);
    if (!lastVisited) continue; // 来店日不明はスキップ

    // 90日経っていない → 対象外
    if (lastVisited.getTime() > thresholdDate.getTime()) {
      skippedRecent++;
      continue;
    }

    // 30日以内に送ってる → クールダウン
    var lastReact = parseDateLoose_(lastReactRaw);
    if (lastReact && lastReact.getTime() > cooldownDate.getTime()) {
      skippedCooldown++;
      continue;
    }

    var displayName = lineDisplayName || customerName;
    var messages;

    if (config.bodyTpl) {
      messages = buildMessagesFromConfig_(config, displayName);
    } else {
      // デフォルト文面
      messages = [{
        type: 'text',
        text: (displayName || 'お客様') + 'さん\n\nお久しぶりです。最近お会いできていないので、お元気にされているかなとご連絡いたしました。\n\nまたのご来店を心よりお待ちしております。',
      }];
    }

    try {
      sendLineMessages_(token, lineUserId, messages);
      custSheet.getRange(i + 2, CUST_COL.LAST_REACTIVATION_SENT).setValue(todayStr);
      sent++;
      Utilities.sleep(50);
    } catch (e) {
      failed++;
      Logger.log('休眠掘り起こし送信失敗 lineUserId=' + lineUserId + ' : ' + e.message);
    }
  }
  Logger.log(
    '休眠掘り起こし完了: 送信=' + sent +
    ' / スキップ(直近来店)=' + skippedRecent +
    ' / スキップ(クールダウン)=' + skippedCooldown +
    ' / 失敗=' + failed
  );
  return { sent: sent, skippedRecent: skippedRecent, skippedCooldown: skippedCooldown, failed: failed };
}

// ------------------------------------------------------------
// v4: 誕生日当日クーポン（毎日朝にトリガー実行）
// ------------------------------------------------------------

/**
 * 今日が誕生日の人へ当日クーポン付メッセージを送る。
 * GAS トリガー: 日次 / 毎日 朝（09:00〜10:00推奨）に実行する。
 *
 * 仕様:
 *  - Customers シートの「誕生日」から月日を抽出（v3 と同じパース）
 *  - 月日が今日と一致する人が対象
 *  - 「最終誕生日当日送信日」が今日と一致するならスキップ（同日重複防止）
 *  - 文面・クーポン・画像は配信設定シートの 'birthday_today' 行から読む
 *  - 配信設定が空ならデフォルト文面（クーポン無し）を使う
 *
 * 必須スクリプトプロパティ: LINE_CHANNEL_ACCESS_TOKEN
 */
function sendBirthdayTodayMessages() {
  var token = PropertiesService.getScriptProperties()
    .getProperty(PROP_KEYS.LINE_CHANNEL_ACCESS_TOKEN);
  if (!token) {
    Logger.log('LINE_CHANNEL_ACCESS_TOKEN が未設定のため誕生日当日配信をスキップしました');
    return { sent: 0, skipped: 0, failed: 0 };
  }

  var ssId = getSpreadsheetId_();
  if (!ssId) return { sent: 0, skipped: 0, failed: 0 };
  var ss = SpreadsheetApp.openById(ssId);
  var custSheet = ss.getSheetByName('Customers');
  if (!custSheet || custSheet.getLastRow() < 2) {
    return { sent: 0, skipped: 0, failed: 0 };
  }

  // v4 の列を保証（古いシートに 8/9 列目を追加する）
  ensureSheetWidth_(custSheet, customersHeader_());

  // 配信設定の取得（'birthday_today' 行・なければデフォルト）
  var config = loadDeliveryConfig_(ss, 'birthday_today', null);

  var now = new Date();
  var todayMonth = parseInt(Utilities.formatDate(now, TZ, 'M'), 10);
  var todayDay   = parseInt(Utilities.formatDate(now, TZ, 'd'), 10);
  var todayStr   = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');

  var lastRow = custSheet.getLastRow();
  var rows = custSheet.getRange(2, 1, lastRow - 1, CUST_COL_COUNT).getValues();

  var sent = 0;
  var skipped = 0;
  var failed = 0;

  for (var i = 0; i < rows.length; i++) {
    var lineUserId      = String(rows[i][CUST_COL.LINE_USER_ID - 1] || '').trim();
    var lineDisplayName = String(rows[i][CUST_COL.LINE_DISPLAY_NAME - 1] || '').trim();
    var customerName    = String(rows[i][CUST_COL.CUSTOMER_NAME - 1] || '').trim();
    var birthday        = String(rows[i][CUST_COL.BIRTHDAY - 1] || '').trim();
    var lastSent        = String(rows[i][CUST_COL.LAST_BIRTHDAY_TODAY_SENT - 1] || '').trim();

    if (!lineUserId || !birthday) continue;

    var bm = extractBirthdayMonth_(birthday);
    var bd = extractBirthdayDay_(birthday);
    if (bm !== todayMonth || bd !== todayDay) continue;

    // 今日すでに送信済みならスキップ（同日重複防止）
    if (lastSent === todayStr) {
      skipped++;
      continue;
    }

    var displayName = lineDisplayName || customerName;
    var messages;

    if (config.bodyTpl) {
      messages = buildMessagesFromConfig_(config, displayName);
    } else {
      // デフォルト文面（クーポンなし）
      messages = [{
        type: 'text',
        text: (displayName || 'お客様') + 'さん\n\nお誕生日おめでとうございます🎉\nいつもご利用いただきありがとうございます。\n素敵な一年になりますように。',
      }];
    }

    try {
      sendLineMessages_(token, lineUserId, messages);
      custSheet.getRange(i + 2, CUST_COL.LAST_BIRTHDAY_TODAY_SENT).setValue(todayStr);
      sent++;
      Utilities.sleep(50);
    } catch (e) {
      failed++;
      Logger.log('誕生日当日配信失敗 lineUserId=' + lineUserId + ' : ' + e.message);
    }
  }
  Logger.log('誕生日当日配信完了: 送信=' + sent + ' / スキップ(送信済)=' + skipped + ' / 失敗=' + failed);
  return { sent: sent, skipped: skipped, failed: failed };
}

/**
 * 誕生日文字列から日（1〜31 の整数）を取り出す。
 * extractBirthdayMonth_ と同じ書式を受け付ける。
 */
function extractBirthdayDay_(birthday) {
  var s = String(birthday || '').trim();
  if (!s) return 0;
  if (/^\d{4}$/.test(s)) {
    return parseInt(s.substring(2, 4), 10);
  }
  if (/^\d{3}$/.test(s)) {
    return parseInt(s.substring(1, 3), 10);
  }
  var parts = s.split(/[\/\-月日\.]/).filter(function(t) { return t !== ''; });
  if (parts.length === 0) return 0;
  if (parts.length >= 3 && /^\d{4}$/.test(parts[0])) {
    return parseInt(parts[2], 10); // yyyy/mm/dd
  }
  if (parts.length >= 2) {
    return parseInt(parts[1], 10); // mm/dd or m月d日
  }
  return 0;
}

/**
 * セル値や文字列から Date を緩く生成するヘルパー（休眠掘り起こし用）。
 * - Date オブジェクト → そのまま
 * - "yyyy-MM-dd" / "yyyy/MM/dd" / Date.parse 可能な文字列 → 0時の Date
 * - 空・パース失敗 → null
 */
function parseDateLoose_(v) {
  if (!v && v !== 0) return null;
  if (Object.prototype.toString.call(v) === '[object Date]') return v;
  var s = String(v).trim();
  if (!s) return null;
  // "yyyy-MM-dd" / "yyyy/MM/dd"
  var m = s.match(/^(\d{4})[\-\/](\d{1,2})[\-\/](\d{1,2})/);
  if (m) {
    return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), 0, 0, 0);
  }
  var t = Date.parse(s);
  if (!isNaN(t)) return new Date(t);
  return null;
}

/**
 * 「配信設定」シートから指定の配信種別・対象月の設定を1件返す。
 *
 * @param {Spreadsheet} ss        - SpreadsheetApp.openById() で取得済みのオブジェクト
 * @param {string}      type      - 配信種別（'birthday' / 'monthly' など）
 * @param {number|null} month     - 対象月（1〜12）。null なら月フィルターなし
 * @returns {Object} config オブジェクト。シートになければデフォルト値を返す
 */
function loadDeliveryConfig_(ss, type, month) {
  var configs = loadDeliveryConfigs_(ss, type, month);
  return configs.length > 0 ? configs[0] : defaultDeliveryConfig_(type);
}

/**
 * 「配信設定」シートから指定の配信種別・対象月の設定を全件返す。
 *
 * シート列構成:
 *   A: 配信種別  B: 対象月(1-12、空=全月)  C: メモ（件名）  D: テキスト本文
 *   E: クーポンコード  F: 画像URL  G: 有効(TRUE/FALSE)
 *
 * テキスト本文に使えるプレースホルダー:
 *   {name} → 送信相手の表示名（LINE表示名 or お客様名）に置換される
 *
 * @param {Spreadsheet} ss
 * @param {string}      type
 * @param {number|null} month
 * @returns {Array<Object>}
 */
function loadDeliveryConfigs_(ss, type, month) {
  var sheet = ss.getSheetByName('配信設定');
  if (!sheet || sheet.getLastRow() < 2) return [];

  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues();
  var result = [];

  for (var i = 0; i < rows.length; i++) {
    var rowType    = String(rows[i][0] || '').trim();
    var rowMonth   = rows[i][1] === '' ? null : parseInt(rows[i][1], 10);
    var memo       = String(rows[i][2] || '').trim();
    var bodyTpl    = String(rows[i][3] || '').trim();
    var coupon     = String(rows[i][4] || '').trim();
    var imageUrl   = String(rows[i][5] || '').trim();
    var enabled    = rows[i][6] === true || String(rows[i][6]).toLowerCase() === 'true';

    if (!enabled) continue;
    if (rowType !== type) continue;
    if (month !== null && rowMonth !== null && rowMonth !== month) continue;

    result.push({ type: rowType, month: rowMonth, memo: memo, bodyTpl: bodyTpl, coupon: coupon, imageUrl: imageUrl });
  }
  return result;
}

/**
 * 「配信設定」シートに行がない場合のデフォルト設定を返す。
 * 誕生日はおめでとう定型文、それ以外は空テキスト。
 */
function defaultDeliveryConfig_(type) {
  if (type === 'birthday') {
    return {
      type: 'birthday', month: null, memo: 'デフォルト誕生日',
      bodyTpl: '{name}さん、今月お誕生日ですね。おめでとうございます！\n\nいつもご来店ありがとうございます。\n次回のご来店もスタッフ一同お待ちしております。',
      coupon: '', imageUrl: '',
    };
  }
  return { type: type, month: null, memo: '', bodyTpl: '', coupon: '', imageUrl: '' };
}

/**
 * 配信設定オブジェクトから LINE messages 配列を組み立てる。
 *
 * @param {Object} config      - loadDeliveryConfig_ / loadDeliveryConfigs_ の返却値
 * @param {string} displayName - {name} プレースホルダーに差し込む名前
 * @returns {Array<Object>}    - LINE messages オブジェクトの配列
 */
function buildMessagesFromConfig_(config, displayName) {
  // {name} プレースホルダーを置換
  var name = displayName || 'お客様';
  var body = (config.bodyTpl || '').replace(/\{name\}/g, name);

  // クーポンコードがあれば末尾に追記
  if (config.coupon) {
    body += '\n\nクーポンコード: ' + config.coupon + '\n※ ご予約時またはご来店時にスタッフへお伝えください。';
  }

  var messages = [{ type: 'text', text: body || '（メッセージ本文が未設定です）' }];

  // 画像URLがあれば画像メッセージを追加（Dropbox共有リンクを直リンクに自動変換）
  if (config.imageUrl) {
    var imgUrl = normalizeImageUrl_(config.imageUrl);
    messages.push({
      type: 'image',
      originalContentUrl: imgUrl,
      previewImageUrl: imgUrl,
    });
  }

  return messages;
}

/**
 * 画像URLを直リンク形式に正規化する。
 * Dropbox: dl=0 を除去して raw=1 を付与
 */
function normalizeImageUrl_(url) {
  var s = String(url || '').trim();
  if (!s) return s;
  if (s.indexOf('dropbox.com') !== -1) {
    s = s.replace(/[?&]dl=\d/g, '');
    s += (s.indexOf('?') !== -1 ? '&' : '?') + 'raw=1';
  }
  return s;
}

/**
 * LINE Messaging API でプッシュメッセージを送る（複数メッセージ対応）。
 * @param {string} token - LINE チャンネルアクセストークン
 * @param {string} lineUserId - 送信先 LINE ユーザー ID
 * @param {Array<Object>} messages - LINE messages オブジェクトの配列（最大5件）
 */
function sendLineMessages_(token, lineUserId, messages) {
  var url = 'https://api.line.me/v2/bot/message/push';
  var payload = JSON.stringify({
    to: lineUserId,
    messages: messages,
  });
  var options = {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: payload,
    muteHttpExceptions: true,
  };
  var res = UrlFetchApp.fetch(url, options);
  var code = res.getResponseCode();
  if (code !== 200) {
    throw new Error('LINE API エラー: ' + code + ' ' + res.getContentText());
  }
}

/** 後方互換ラッパー（テキスト1件送信） */
function sendLineMessage_(token, lineUserId, text) {
  sendLineMessages_(token, lineUserId, [{ type: 'text', text: text }]);
}

// ------------------------------------------------------------
// シート用カスタム関数（=PATH_TO_URL(...) でセルから呼び出す）
// ------------------------------------------------------------

/**
 * Cursor の相対パスから Vercel 公開 URL を生成するシート用カスタム関数。
 *
 * 使い方（スプレッドシートのセル）:
 *   A2: projects/salon-24/public/images/haha1.jpg  ← Cursor で右クリック→Copy Relative Path
 *   B2: =PATH_TO_URL(A2)
 *   結果: https://salon-24.vercel.app/images/haha1.jpg
 *
 * 動作:
 *   "projects/[プロジェクト名]/public/[残りのパス]" を分解し、
 *   下記 DOMAIN_MAP を参照して "https://[ドメイン]/[残りのパス]" を返す。
 *
 * 混線防止:
 *   各顧客のスプレッドシートの GAS には、自分のプロジェクト分だけを DOMAIN_MAP に登録すること。
 *   別プロジェクトのパスを誤って貼ると "ERROR: ... が DOMAIN_MAP に未登録です" となり気づける。
 *
 * カスタマイズ:
 *   DOMAIN_MAP の中身を顧客の実際の Vercel ドメインに合わせて編集する。
 *   カスタムドメインを使っている場合は 'reserve.salon24.jp' のように設定する。
 */
function PATH_TO_URL(filePath) {
  var s = String(filePath || '').trim().replace(/\\/g, '/');
  if (!s) return '';

  var m = s.match(/projects\/([^\/]+)\/public\/(.+)$/);
  if (!m) return 'ERROR: projects/[名前]/public/... 形式で入力してください';

  var projectName = m[1];
  var publicPath  = m[2];

  // ↓↓↓ 各顧客の実際のドメインに合わせて編集する ↓↓↓
  var DOMAIN_MAP = {
    'salon-24':  'salon-24.vercel.app',
    'pet-salon': 'pet-salon.vercel.app',
    'sample':    'sample.vercel.app',
  };
  // ↑↑↑ ここまで ↑↑↑

  var domain = DOMAIN_MAP[projectName];
  if (!domain) return 'ERROR: ' + projectName + ' が DOMAIN_MAP に未登録です';

  return 'https://' + domain + '/' + publicPath;
}
