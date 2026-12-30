// ================= MODULE SPX API CRAWLER DÙNG CHUNG (NODE.JS) =================
// Dùng cho:
//  1. Phương án 1 Đổi Des (HCA HCB LH - 52 cột đầy đủ như Export Extension)
//  2. Phương án 1 Lịch Xe (DATA OUTBOUND - 52 cột A:AZ, giữ nguyên công thức cột BA LUỒNG XE)
//  3. Export & Recheck Giữ Hàng Qua Đêm 22h (DATA GHQĐ - Delivering & OnHold tại 52-HCM SDD-01 Hub)

const SPX_TRACKING_SEARCH_URL = 'https://spx.shopee.vn/api/fleet_order/order/tracking_list/search';
const SPX_DISPLAY_STATUS_URL = 'https://spx.shopee.vn/api/fleet_order/admin/order/display_status_list?scenes=1,2';
const SPX_ORDER_TRACKING_INFO_URL = 'https://spx.shopee.vn/api/fleet_order/order/detail/tracking_info';
const SPX_ORDER_DETAIL_INFO_URL = 'https://spx.shopee.vn/api/fleet_order/order/detail/order_info';
const DEFAULT_STATION_ID = '4232'; // 52-HCM SDD-01 Hub
const DEFAULT_STATION_NAME = '52-HCM SDD-01 Hub';

// 61 Zone chuẩn KV2 (đồng bộ 100% từ DASHBOARD KV2/config.py)
const KV2_ZONE_LIST = [
  'Z2.03.KH.01', 'Z2.03.KH.02', 'Z2.03.KH.03', 'Z2.03.KH.04', 'Z2.03.KH.05', 'Z2.03.KH.06', 'Z2.03.KH.07', 'Z2.03.KH.08',
  'Z2.03.VH.01', 'Z2.03.VH.02', 'Z2.03.VH.03', 'Z2.03.VH.04',
  'Z2.03.XC.01', 'Z2.03.XC.02', 'Z2.03.XC.03', 'Z2.03.XC.04', 'Z2.03.XC.05',
  'Z2.03.PT.01', 'Z2.03.PT.02',
  'Z2.03.TH.01', 'Z2.03.TH.02', 'Z2.03.TH.03', 'Z2.03.TH.04',
  'Z2.03.TM.01',
  'Z2.03.TT.01', 'Z2.03.TT.02', 'Z2.03.TT.03',
  'Z2.02.AK.01', 'Z2.02.AK.02', 'Z2.02.AK.03', 'Z2.02.AK.04', 'Z2.02.AK.05',
  'Z2.02.BT.01', 'Z2.02.BT.02', 'Z2.02.BT.03',
  'Z2.02.CLÁI.01', 'Z2.02.CLÁI.02',
  'Z2.01.BLT.01', 'Z2.01.BLT.02', 'Z2.01.BLT.03', 'Z2.01.BLT.04', 'Z2.01.BLT.05',
  'Z2.01.BQ.01', 'Z2.01.BQ.02',
  'Z2.01.BT.01', 'Z2.01.BT.02', 'Z2.01.BT.03',
  'Z2.01.GĐ.01', 'Z2.01.GĐ.02', 'Z2.01.GĐ.03', 'Z2.01.GĐ.04', 'Z2.01.GĐ.05',
  'Z2.02.PL.01', 'Z2.02.PL.02', 'Z2.02.PL.03', 'Z2.02.PL.03.1',
  'Z2.01.THMT.01', 'Z2.01.THMT.02', 'Z2.01.THMT.03', 'Z2.01.THMT.04', 'Z2.01.THMT.05'
];
const INBOUND_LIVE_STATUS_STR = '1,2,4,5'; // LMHub_Received, Delivering, Delivered, OnHold
const INBOUND_ZONE_BATCH_SIZE = 10;

const DEFAULT_STATUS_MAP = {
  '0': 'Created',
  '1': 'LMHub_Received',
  '2': 'Delivering',
  '4': 'Delivered',
  '5': 'OnHold',
  '8': 'Lost',
  '10': 'Return_LMHub_Received',
  '11': 'Return_Delivering',
  '12': 'Return_Delivered',
  '13': 'Return_OnHold',
  '14': 'Cancelled',
  '39': 'FMHub_Pickup_Done',
  '40': 'FMHub_Pickup_Handedover',
  '42': 'FMHub_Received',
  '43': 'FMHub_Packing',
  '44': 'FMHub_Packed',
  '45': 'FMHub_Transporting',
  '137': 'LMHub_Delivery_transfer',
  '210': 'LMHub_Packing',
  '211': 'LMHub_Packed',
  '212': 'LMHub_Transporting',
  '591': 'FMhub_Pickup_Handedover_to_Station',
  '930': 'LMHub_LHUnloaded'
};

// 5 trạng thái Đổi Des (khớp 100% logic Extension)
const DOI_DES_STATUS_CODES = ['39', '1', '40', '930', '591'];

// Các trạng thái chưa nhập kho trạm (current_station_id = 0 trên SPX) -> TUYỆT ĐỐI KHÔNG gửi current_station_ids để tránh trả về 0 đơn!
const PRE_INBOUND_STATUS_CODES = new Set(['39', '40', '591', '930']);

// 7 trạng thái Outbound Lịch Xe + 4 trạng thái Pickup/Unloaded (union đầy đủ cho DATA OUTBOUND)
const LICH_XE_7_STATUS_CODES = ['42', '44', '43', '1', '211', '210', '10'];
const LICH_XE_FULL_STATUS_CODES = ['42', '44', '43', '1', '211', '210', '10', '39', '40', '930', '591'];

// 2 trạng thái Giữ Hàng Qua Đêm (Delivering=2, OnHold=5)
const GHQD_STATUS_CODES = ['2', '5'];

// Chính xác 52 cột A..AZ của file Export SPX (KHÔNG đụng cột BA = LUỒNG XE!)
const SPX_EXPORT_HEADERS_52 = [
  'Order ID',                       // 0  A
  'SLS Tracking Number',            // 1  B
  'Shopee Order SN',                // 2  C
  'Sort Code Name',                 // 3  D
  'Ward Name',                      // 4  E
  'Location Type',                  // 5  F
  'Driver ID',                      // 6  G
  'Driver Name',                    // 7  H
  'Driver Phone',                   // 8  I
  'Received Time',                  // 9  J
  'Current Station Received Time',  // 10 K
  'Delivering Time',                // 11 L
  'Delivered Time',                 // 12 M
  'OnHold Time',                    // 13 N
  'OnHoldReason',                   // 14 O
  'Reschedule Date',                // 15 P
  'Status',                         // 16 Q
  'Reject remark',                  // 17 R
  'COD Amount',                     // 18 S
  'Manifest Number',                // 19 T
  'Order Account',                  // 20 U
  'Total of On Hold Times',         // 21 V
  'Reschedule Time',                // 22 W
  'Delivery Attempts',              // 23 X
  'Bulky Type',                     // 24 Y
  'SLA Target Date',                // 25 Z
  'Time to SLA',                    // 26 AA
  'Payment Method',                 // 27 AB
  'Current Station',                // 28 AC
  'Shop ID',                        // 29 AD
  'Shop Category',                  // 30 AE
  'High Value',                     // 31 AF
  'Co-Check',                       // 32 AG
  'Zone ID',                        // 33 AH
  'Zone',                           // 34 AI
  'Destination Station',            // 35 AJ
  'Next Station',                   // 36 AK
  'Pickup Station',                 // 37 AL
  'Driver Contract Type',           // 38 AM
  'Collected Time',                 // 39 AN
  'Transported to sp time',         // 40 AO
  'SLA Tag',                        // 41 AP
  'Allow Partial Delivery',         // 42 AQ
  'Partial Delivery Tag',           // 43 AR
  'Specical Dg Type',               // 44 AS
  'Damaged Tag',                    // 45 AT
  'Return Destination',             // 46 AU
  'Chargeable Weight',              // 47 AV
  'Cache Type',                     // 48 AW
  'Exchange Tag',                   // 49 AX
  'Input Weight(Kg)',               // 50 AY
  'DELI SORTCODE'                   // 51 AZ
];

// Bảng ánh xạ mã Lý Do OnHold SPX sang Tiếng Việt (chuẩn công thức SWITCH KV2)
const ONHOLD_REASON_MAP = {
  '13': 'Người nhận từ chối nhận hàng',
  '160': 'Sai địa chỉ giao hàng',
  '169': 'Không liên hệ được người nhận',
  '170': 'Người nhận hẹn lại ngày giao',
  '172': 'Người nhận từ chối nhận hàng',
  '180': 'Thất lạc đơn',
  '184': 'Sai tuyến',
  '185': 'Không giao kịp',
  '187': 'Thời tiết xấu',
  '191': 'Đơn hàng ngưng giao',
  '232': 'Chờ nộp COD'
};

function decodeOnHoldReasonVN(rawVal) {
  const s = String(rawVal ?? '').trim();
  if (!s || s.toLowerCase() === 'normal') return { code: '', text: '', display: '' };
  const direct = ONHOLD_REASON_MAP[s];
  if (direct) return { code: s, text: direct, display: `${s} - ${direct}` };
  const m = s.match(/^(d{2,4})(?:s*[-:•]s*(.*))?$/);
  if (m) {
    const code = m[1];
    const mapped = ONHOLD_REASON_MAP[code] || (m[2] || '').trim();
    if (mapped) return { code, text: mapped, display: `${code} - ${mapped}` };
  }
  return { code: '', text: s, display: s };
}

// 19 cột tab DATA GHQĐ gốc (A:S) — giữ export tương thích ngược
const GHQD_HEADERS_19 = [
  'Mã Đơn (Order ID)',              // 0  A
  'Zone ID',                        // 1  B
  'Phường / Địa Chỉ',               // 2  C
  'Loại Địa Chỉ',                   // 3  D
  'Mã Rider',                       // 4  E
  'Tên Rider',                      // 5  F
  'Trạm Hiện Tại',                  // 6  G
  'Giờ Nhập Trạm',                  // 7  H
  'Giờ Delivering',                 // 8  I
  'Giờ OnHold',                     // 9  J
  'Lý Do OnHold',                   // 10 K
  'High Value',                     // 11 L
  'Trạng Thái Lúc 22h',             // 12 M
  'Ngày Chốt GHQĐ',                 // 13 N
  'Trạng Thái Recheck Mới Nhất',    // 14 O
  'Kết Quả Recheck',                // 15 P
  'Giờ Recheck',                    // 16 Q
  'Note FTE Theo Dõi',              // 17 R (BẢO TOÀN)
  'FTE Cập Nhật Note'               // 18 S (BẢO TOÀN)
];

// 21 cột tab DATA GHQĐ mở rộng (A:U) — thêm Cột T & U cho Giải Trình của Rider (luôn bảo toàn!)
const GHQD_HEADERS_21 = [
  ...GHQD_HEADERS_19,
  'Giải Trình Của Rider',           // 19 T (BẢO TOÀN)
  'Giờ Rider Giải Trình'            // 20 U (BẢO TOÀN)
];

const COUNT_PER_PAGE = 1000;
const SAFE_STATUS_LIMIT = 9500;
const MIN_TIME_SPLIT_SEC = 1800;
const MAX_RETRIES = 10;

// Global request pacer để tránh burst làm SGW trả 403/90309999
let _nextSpxSlotMs = 0;
async function reserveSpxSlot(minGapMs = 200) {
  const now = Date.now();
  const scheduled = Math.max(now, _nextSpxSlotMs);
  _nextSpxSlotMs = scheduled + minGapMs;
  const waitMs = scheduled - now;
  if (waitMs > 0) await new Promise(r => setTimeout(r, waitMs));
}
function backoffSpxPacer(pauseMs = 1100) {
  const target = Date.now() + pauseMs;
  if (target > _nextSpxSlotMs) _nextSpxSlotMs = target;
}

let _cachedStatusMap = null;
let _cachedStatusMapTs = 0;

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function formatTsVN(ts) {
  if (!ts) return '';
  let n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n > 1e10) n = Math.floor(n / 1000);
  try {
    const dt = new Date(n * 1000);
    if (isNaN(dt.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(dt);
    const p = {};
    parts.forEach(x => { p[x.type] = x.value; });
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
  } catch (e) {
    return '';
  }
}

function getNowVNFormatted() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(now);
  const p = {};
  parts.forEach(x => { p[x.type] = x.value; });
  return {
    ngayVN: `${p.day}/${p.month}/${p.year}`,
    isoDay: `${p.year}-${p.month}-${p.day}`,
    fullTime: `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`,
    hhmmss: `${p.hour}:${p.minute}:${p.second}`
  };
}

function isRateLimitSpx(httpStatus, json) {
  if (httpStatus === 429) return true;
  if (json && typeof json === 'object') {
    if (Number(json.retcode) === 100310002) return true;
    if (httpStatus === 403 && (Number(json.error) === 90309999 || json.is_login === true || Number(json.action_type) === 2)) {
      return true;
    }
    const msg = String(json.message || json.msg || '').toLowerCase();
    if (msg.includes('too many') || msg.includes('rate limit') || msg.includes('busy')) return true;
  }
  return false;
}

function isAuthExpiredSpx(httpStatus, json) {
  if (isRateLimitSpx(httpStatus, json)) return false;
  if (httpStatus === 401 || httpStatus === 403) return true;
  if (json && typeof json === 'object') {
    const rc = Number(json.retcode);
    const msg = String(json.message || json.msg || '').toLowerCase();
    if ([-1, 10001, 10002, 401, 403, 90001].includes(rc)) return true;
    if (msg.includes('login') || msg.includes('unauth') || msg.includes('token') || msg.includes('session')) return true;
  }
  return false;
}

function buildSpxHeaders(cookie, csrfToken) {
  const tok = String(csrfToken || '').trim();
  return {
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
    'Content-Type': 'application/json;charset=UTF-8',
    'Cookie': String(cookie || '').trim(),
    'X-Requested-With': 'XMLHttpRequest',
    'X-CSRFToken': tok,
    'spx-csrf-token': tok,
    'Origin': 'https://spx.shopee.vn',
    'Referer': 'https://spx.shopee.vn/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  };
}

async function readSpxCredentialsFromSheet(sheets, spreadsheetId) {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "'RAW COOKIE'!B1:B3"
  });
  const vals = res.data.values || [];
  const cookie = String(vals[0]?.[0] || '').trim();
  const csrfToken = String(vals[1]?.[0] || '').trim();
  const stationId = String(vals[2]?.[0] || DEFAULT_STATION_ID).trim() || DEFAULT_STATION_ID;
  if (!cookie) {
    const err = new Error('Chưa có Cookie SPX trong tab RAW COOKIE!B1 — vui lòng lấy Cookie mới hoặc dùng Extension.');
    err.code = 'NO_COOKIE';
    throw err;
  }
  return { cookie, csrfToken, stationId };
}

async function spxPostWithRetry(payload, headers, maxRetries = MAX_RETRIES) {
  let lastErr = 'Lỗi kết nối SPX API';
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    await reserveSpxSlot(200);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 35000);
      let resp;
      try {
        resp = await fetch(SPX_TRACKING_SEARCH_URL, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal
        });
      } finally {
        clearTimeout(timer);
      }

      const rawText = await resp.text();
      let json = null;
      try { json = JSON.parse(rawText); } catch (e) {}

      if (isRateLimitSpx(resp.status, json)) {
        lastErr = `SPX/SGW giới hạn tần suất (HTTP ${resp.status})`;
        backoffSpxPacer(1000);
        const delay = Math.min(800 * Math.pow(1.42, attempt), 7500) + Math.floor(Math.random() * 400);
        await sleep(delay);
        continue;
      }

      if (isAuthExpiredSpx(resp.status, json)) {
        const err = new Error('Cookie SPX trong RAW COOKIE đã hết hạn — hãy lấy Cookie mới hoặc chuyển sang Phương án 2 (Extension)!');
        err.code = 'COOKIE_EXPIRED';
        throw err;
      }

      if (resp.status === 200 && json && typeof json === 'object') {
        if (json.retcode === 0 || (json.retcode === undefined && json.code === 0)) {
          return json;
        }
        lastErr = `SPX trả lỗi retcode=${json.retcode}: ${json.message || json.msg || ''}`;
      } else {
        lastErr = `SPX HTTP ${resp.status}`;
      }
    } catch (e) {
      if (e && e.code === 'COOKIE_EXPIRED') throw e;
      lastErr = e.name === 'AbortError' ? 'SPX API timeout (35s)' : (e.message || String(e));
    }
    await sleep(Math.min(700 * (attempt + 1), 4000) + Math.floor(Math.random() * 250));
  }
  const err = new Error(lastErr);
  err.code = 'SPX_API_FAILED';
  throw err;
}

async function fetchStatusMapSpx(headers) {
  if (_cachedStatusMap && (Date.now() - _cachedStatusMapTs < 30 * 60 * 1000)) {
    return _cachedStatusMap;
  }
  const merged = { ...DEFAULT_STATUS_MAP };
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      await reserveSpxSlot(200);
      const resp = await fetch(SPX_DISPLAY_STATUS_URL, { method: 'GET', headers });
      const text = await resp.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) {}
      if (resp.status === 200 && json && json.data && Array.isArray(json.data.list) && json.data.list[0]) {
        const dMap = json.data.list[0].display_status_map || {};
        Object.entries(dMap).forEach(([name, code]) => {
          merged[String(code)] = name;
        });
        _cachedStatusMap = merged;
        _cachedStatusMapTs = Date.now();
        return merged;
      }
      if (isRateLimitSpx(resp.status, json)) {
        await sleep(900 * (attempt + 1));
        continue;
      }
      break;
    }
  } catch (e) {}
  return merged;
}

function extractHighValueFlag(item) {
  for (const k of ['is_high_value', 'high_value_flag', 'high_value', 'hv', 'is_hv', 'hv_flag', 'is_hv_order']) {
    const v = item[k];
    if (v !== undefined && v !== null && v !== '') {
      const s = String(v).trim().toLowerCase();
      if (v === true || s === '1' || s === 'true' || s === 'yes' || s === 'y') return true;
      if (v === false || s === '0' || s === 'false' || s === 'no' || s === 'n') return false;
    }
  }
  const services = item.services || item.service_list || item.order_services || [];
  if (Array.isArray(services)) {
    for (const srv of services) {
      const txt = typeof srv === 'object' ? `${srv.name || ''} ${srv.code || ''}` : String(srv || '');
      if (/\bHV\b|HIGH[\s_]?VALUE/i.test(txt)) return true;
    }
  }
  const tags = item.tags || item.order_tags || item.marks || [];
  if (Array.isArray(tags)) {
    for (const t of tags) {
      if (String(t || '').toUpperCase().includes('HV')) return true;
    }
  }
  return false;
}

function extractSortCode(item) {
  for (const k of ['sort_code_name', 'sort_code', 'sorting_code', 'destination_sort_code', 'target_sort_code', 'dest_sort_code', 'next_sort_code']) {
    if (item[k]) return String(item[k]).trim();
  }
  return '';
}

function extractNextStation(item) {
  for (const k of ['next_station_name', 'next_station', 'target_station_name', 'to_station_name']) {
    if (item[k]) return String(item[k]).trim();
  }
  return '';
}

function resolveStatusText(item, statusMap) {
  const raw = item.order_status !== undefined && item.order_status !== null ? item.order_status : item.status;
  if (raw === undefined || raw === null || raw === '') return String(item.display_status || '');
  const key = String(raw);
  return (statusMap && statusMap[key]) || DEFAULT_STATUS_MAP[key] || String(item.display_status || key);
}

function mapSpxItemToRow52(item, statusMap) {
  const sid = String(item.shipment_id || item.tracking_number || item.sls_tracking_number || '').trim();
  const sls = String(item.sls_tracking_number || sid).trim();
  const isHv = extractHighValueFlag(item);
  const weightRaw = item.chargeable_weight ?? item.weight ?? item.charge_weight ?? '';
  const weightNum = (weightRaw !== '' && weightRaw !== null && weightRaw !== undefined && !isNaN(Number(weightRaw)))
    ? Number(weightRaw)
    : '';
  const inputWeightRaw = item.input_weight ?? weightNum;
  const inputWeightNum = (inputWeightRaw !== '' && inputWeightRaw !== null && inputWeightRaw !== undefined && !isNaN(Number(inputWeightRaw)))
    ? Number(inputWeightRaw)
    : '';
  const codRaw = item.cod_amount ?? item.cod ?? '';
  const codVal = (codRaw !== '' && codRaw !== null && codRaw !== undefined && !isNaN(Number(codRaw))) ? Number(codRaw) : '';

  const orderAccMap = {
    1: 'Marketplace',
    2: 'Open Platform',
    21: 'SPX Express Same Day',
    22: 'Marketplace Same Day'
  };
  const orderAcc = item.order_account_name || orderAccMap[Number(item.order_account)] || (item.order_account ?? '');

  const payMap = { 1: 'COD', 2: 'Non-COD', 0: 'Non-COD' };
  const payMethod = item.payment_method_name || (item.cod_amount > 0 ? 'COD' : (payMap[Number(item.payment_method)] || ''));

  const zoneId = String(item.zone_id || item.zone_code || '').trim();
  const zoneName = String(item.zone_name || zoneId).trim();
  const statusText = resolveStatusText(item, statusMap);

  return [
    sid,                                                                 // 0  A  Order ID
    sls,                                                                 // 1  B  SLS Tracking Number
    String(item.shopee_order_sn || ''),                                  // 2  C  Shopee Order SN
    extractSortCode(item),                                               // 3  D  Sort Code Name
    String(item.lowest_buyer_address_name || item.ward_name || ''),      // 4  E  Ward Name
    String(item.location_type || ''),                                    // 5  F  Location Type
    item.driver_id !== undefined && item.driver_id !== null && String(item.driver_id) !== '' ? item.driver_id : 0, // 6 G Driver ID
    String(item.driver_name || ''),                                      // 7  H  Driver Name
    String(item.driver_phone || ''),                                     // 8  I  Driver Phone
    formatTsVN(item.receive_time),                                       // 9  J  Received Time
    formatTsVN(item.current_station_received_time || item.receive_time), // 10 K  Current Station Received Time
    formatTsVN(item.delivering_time),                                    // 11 L  Delivering Time
    formatTsVN(item.delivered_time),                                     // 12 M  Delivered Time
    formatTsVN(item.on_hold_time),                                       // 13 N  OnHold Time
    String(item.on_hold_reason || 'Normal'),                             // 14 O  OnHoldReason
    formatTsVN(item.reschedule_time_start || item.reschedule_date),      // 15 P  Reschedule Date
    statusText,                                                          // 16 Q  Status
    String(item.reject_remark || ''),                                    // 17 R  Reject remark
    codVal,                                                              // 18 S  COD Amount
    String(item.manifest_no || item.manifest_number || ''),              // 19 T  Manifest Number
    String(orderAcc),                                                    // 20 U  Order Account
    item.on_hold_times ? Number(item.on_hold_times) : '',                // 21 V  Total of On Hold Times
    String(item.reschedule_time || '/'),                                 // 22 W  Reschedule Time
    Number(item.delivery_attempts || 0),                                 // 23 X  Delivery Attempts
    String(item.bulky_type__desc || item.bulky_type_desc || 'N/A'),      // 24 Y  Bulky Type
    item.sla_target_time ? formatTsVN(item.sla_target_time) : 'Pending', // 25 Z  SLA Target Date
    String(item.time_to_sla || ''),                                      // 26 AA Time to SLA
    String(payMethod),                                                   // 27 AB Payment Method
    String(item.current_station_name || item.station_name || ''),        // 28 AC Current Station
    item.shop_id ?? '',                                                  // 29 AD Shop ID
    String(item.shop_category_label || 'COMMON'),                        // 30 AE Shop Category
    isHv ? 'Y' : 'N',                                                    // 31 AF High Value
    item.mutual_check ? 'YES' : 'NO',                                    // 32 AG Co-Check
    zoneId,                                                              // 33 AH Zone ID
    zoneName,                                                            // 34 AI Zone
    String(item.station_name || item.dest_station_name || ''),           // 35 AJ Destination Station
    extractNextStation(item),                                            // 36 AK Next Station
    String(item.pickup_station_name || item.origin_station_name || ''),  // 37 AL Pickup Station
    String(item.driver_contract_type || ''),                             // 38 AM Driver Contract Type
    formatTsVN(item.collected_time || item.pickup_time),                 // 39 AN Collected Time
    formatTsVN(item.transported_sp_time),                                // 40 AO Transported to sp time
    String(item.sla_tag || 'Normal'),                                    // 41 AP SLA Tag
    item.is_allow_partial_delivery ? 'YES' : 'NO',                       // 42 AQ Allow Partial Delivery
    item.is_partial_delivery ? 'YES' : 'NO',                             // 43 AR Partial Delivery Tag
    Number(item.order_dg_type) === 1 ? 'Non-DG' : String(item.order_dg_type || 'Non-DG'), // 44 AS Specical Dg Type
    String(item.damaged_tag || ''),                                      // 45 AT Damaged Tag
    item.return_dest_station_id || item.return_dest_station_name || '',  // 46 AU Return Destination
    weightNum,                                                           // 47 AV Chargeable Weight
    Number(item.cache_type) === 1 ? 'Non-Cache Booking' : String(item.cache_type || ''), // 48 AW Cache Type
    String(item.exchange_tag || ''),                                     // 49 AX Exchange Tag
    inputWeightNum,                                                      // 50 AY Input Weight(Kg)
    String(item.deli_sort_code || '')                                    // 51 AZ DELI SORTCODE
  ];
}

async function crawlStatusSliceItems(statusCode, stationId, headers, createTime = null) {
  const payloadP1 = {
    order_status: String(statusCode),
    count: COUNT_PER_PAGE,
    page_no: 1
  };
  if (stationId) payloadP1.current_station_ids = String(stationId);
  if (createTime) payloadP1.create_time = createTime;

  const res1 = await spxPostWithRetry(payloadP1, headers);
  const data1 = res1.data || {};
  const total = Number(data1.total || 0);
  const list1 = data1.list || data1.orders || [];
  if (total === 0) return [];

  // Tự động chia nhỏ khoảng create_time nếu vượt giới hạn phân trang 10.000 của SPX
  if (total > SAFE_STATUS_LIMIT) {
    let ranges = [];
    if (!createTime) {
      const nowTs = Math.floor(Date.now() / 1000);
      const t1 = nowTs - 86400;
      const t3 = nowTs - 3 * 86400;
      const t7 = nowTs - 7 * 86400;
      const t30 = nowTs - 30 * 86400;
      ranges = [
        `${t1},${nowTs}`,
        `${t3},${t1 - 1}`,
        `${t7},${t3 - 1}`,
        `${t30},${t7 - 1}`,
        `0,${t30 - 1}`
      ];
    } else {
      const parts = String(createTime).split(',').map(Number);
      if (parts.length === 2 && (parts[1] - parts[0]) >= MIN_TIME_SPLIT_SEC) {
        const mid = Math.floor((parts[0] + parts[1]) / 2);
        ranges = [`${parts[0]},${mid}`, `${mid + 1},${parts[1]}`];
      }
    }
    if (ranges.length > 0) {
      const combined = [];
      for (const rng of ranges) {
        const sub = await crawlStatusSliceItems(statusCode, stationId, headers, rng);
        combined.push(...sub);
      }
      return combined;
    }
  }

  const allItems = [...list1];
  const maxPages = Math.min(Math.ceil(total / COUNT_PER_PAGE), 10);
  if (maxPages > 1) {
    const pages = [];
    for (let p = 2; p <= maxPages; p++) pages.push(p);
    // Chạy theo đợt 3 trang song song để vừa nhanh vừa không bị SGW chặn
    for (let i = 0; i < pages.length; i += 3) {
      const batch = pages.slice(i, i + 3);
      const results = await Promise.all(batch.map(pNo => {
        const pl = { ...payloadP1, page_no: pNo };
        return spxPostWithRetry(pl, headers).then(r => (r.data?.list || r.data?.orders || []));
      }));
      results.forEach(arr => allItems.push(...arr));
    }
  }
  return allItems;
}

async function crawlStatusGroupItems(statusList, stationId, headers) {
  const cleanCodes = (statusList || []).map(x => String(x).trim()).filter(Boolean);
  if (cleanCodes.length === 0) return [];
  if (cleanCodes.length === 1) {
    return crawlStatusSliceItems(cleanCodes[0], stationId, headers);
  }

  // Thử gộp 1 request cho toàn nhóm trạng thái trước (giảm 3-5x số call tới SPX -> nhanh hơn & ít bị SGW 90309999!)
  const joinedCode = cleanCodes.join(',');
  const payloadP1 = {
    order_status: joinedCode,
    count: COUNT_PER_PAGE,
    page_no: 1
  };
  if (stationId) payloadP1.current_station_ids = String(stationId);

  const res1 = await spxPostWithRetry(payloadP1, headers);
  const data1 = res1.data || {};
  const total = Number(data1.total || 0);
  const list1 = data1.list || data1.orders || [];
  if (total === 0) return [];

  // Nếu tổng nhóm vượt 9.500 đơn -> tự tách từng trạng thái riêng lẻ (và tự tách tiếp theo create_time nếu vẫn > 9.500)
  if (total > SAFE_STATUS_LIMIT) {
    const splitAll = [];
    for (const c of cleanCodes) {
      const sub = await crawlStatusSliceItems(c, stationId, headers);
      splitAll.push(...sub);
    }
    return splitAll;
  }

  const allItems = [...list1];
  const maxPages = Math.min(Math.ceil(total / COUNT_PER_PAGE), 10);
  if (maxPages > 1) {
    const pages = [];
    for (let p = 2; p <= maxPages; p++) pages.push(p);
    for (let i = 0; i < pages.length; i += 2) {
      const batch = pages.slice(i, i + 2);
      const results = await Promise.all(batch.map(pNo => {
        const pl = { ...payloadP1, page_no: pNo };
        return spxPostWithRetry(pl, headers).then(r => (r.data?.list || r.data?.orders || []));
      }));
      results.forEach(arr => allItems.push(...arr));
    }
  }
  return allItems;
}

/**
 * Cào đầy đủ 52 cột SPX Export (A:AZ) cho danh sách status codes.
 * - Nếu stationIdOverride === '' hoặc null: KHÔNG lọc current_station_ids (giống 100% Extension Đổi Des -> lấy đủ cả 5 trạng thái kể cả đơn chưa nhập kho current_station_id=0!).
 * - Nếu stationIdOverride có giá trị (VD: '4232' cho Lịch Xe): tự động bỏ current_station_ids riêng cho nhóm PRE_INBOUND_STATUS_CODES (39, 40, 591, 930) để không bị rớt về 0 đơn!
 */
async function crawlFull52ByStatuses({ sheets, spreadsheetId, statusCodes, stationIdOverride }) {
  const creds = await readSpxCredentialsFromSheet(sheets, spreadsheetId);
  const stationId = stationIdOverride !== undefined ? String(stationIdOverride || '').trim() : String(creds.stationId || '').trim();
  const headers = buildSpxHeaders(creds.cookie, creds.csrfToken);
  const statusMap = await fetchStatusMapSpx(headers);

  const uniqueById = new Map();
  const statusBreakdown = {};

  // Gom nhóm theo effectiveStationId (trong trạm vs chưa nhập kho) để gộp request tối ưu tốc độ!
  const groupedByStation = new Map();
  for (const stCode of statusCodes) {
    const codeStr = String(stCode);
    const effectiveStationId = (!stationId || PRE_INBOUND_STATUS_CODES.has(codeStr)) ? '' : stationId;
    const stNameDefault = statusMap[codeStr] || DEFAULT_STATUS_MAP[codeStr] || codeStr;
    if (statusBreakdown[stNameDefault] === undefined) statusBreakdown[stNameDefault] = 0;
    if (!groupedByStation.has(effectiveStationId)) groupedByStation.set(effectiveStationId, []);
    groupedByStation.get(effectiveStationId).push(codeStr);
  }

  for (const [effSt, codes] of groupedByStation.entries()) {
    const items = await crawlStatusGroupItems(codes, effSt, headers);
    for (const it of items) {
      const sid = String(it.shipment_id || it.tracking_number || it.sls_tracking_number || '').trim().toUpperCase();
      if (!sid || uniqueById.has(sid)) continue;
      const row52 = mapSpxItemToRow52(it, statusMap);
      uniqueById.set(sid, row52);
      const stTxt = row52[16] || resolveStatusText(it, statusMap);
      statusBreakdown[stTxt] = (statusBreakdown[stTxt] || 0) + 1;
    }
  }

  const rows = Array.from(uniqueById.values());
  return {
    headers: SPX_EXPORT_HEADERS_52,
    rows,
    total: rows.length,
    statusBreakdown,
    stationId: stationId || 'ACCOUNT_SCOPE'
  };
}

/**
 * Cào dữ liệu Giữ Hàng Qua Đêm (Delivering=2, OnHold=5) tại 52-HCM SDD-01 Hub (4232)
 */
async function crawlGhqdOrders({ sheets, spreadsheetId, stationIdOverride = DEFAULT_STATION_ID }) {
  const creds = await readSpxCredentialsFromSheet(sheets, spreadsheetId);
  const stationId = stationIdOverride || creds.stationId || DEFAULT_STATION_ID;
  const headers = buildSpxHeaders(creds.cookie, creds.csrfToken);
  const statusMap = await fetchStatusMapSpx(headers);
  const vn = getNowVNFormatted();

  const uniqueMap = new Map();
  for (const stCode of GHQD_STATUS_CODES) {
    const items = await crawlStatusSliceItems(stCode, stationId, headers);
    for (const it of items) {
      const sid = String(it.shipment_id || it.tracking_number || it.sls_tracking_number || '').trim().toUpperCase();
      if (!sid || uniqueMap.has(sid)) continue;
      const stTxt = resolveStatusText(it, statusMap);
      uniqueMap.set(sid, {
        orderId: sid,
        zoneId: String(it.zone_id || it.zone_code || '').trim(),
        wardName: String(it.lowest_buyer_address_name || it.ward_name || '').trim(),
        locationType: String(it.location_type || '').trim(),
        driverId: String(it.driver_id || '').trim(),
        driverName: String(it.driver_name || '').trim(),
        currentStation: String(it.current_station_name || it.station_name || DEFAULT_STATION_NAME).trim(),
        receivedTime: formatTsVN(it.current_station_received_time || it.receive_time),
        deliveringTime: formatTsVN(it.delivering_time),
        onHoldTime: formatTsVN(it.on_hold_time),
        onHoldReason: decodeOnHoldReasonVN(it.on_hold_reason).display || String(it.on_hold_reason || '').trim(),
        highValue: extractHighValueFlag(it) ? 'YES' : 'NO',
        status22h: stTxt,
        ngayChot: vn.ngayVN
      });
    }
  }

  // Sắp xếp: Delivering lên trước, sau đó High Value, sau đó theo tên Rider & Zone
  const list = Array.from(uniqueMap.values()).sort((a, b) => {
    const aDel = a.status22h.toLowerCase() === 'delivering' ? 0 : 1;
    const bDel = b.status22h.toLowerCase() === 'delivering' ? 0 : 1;
    if (aDel !== bDel) return aDel - bDel;
    const aHv = a.highValue === 'YES' ? 0 : 1;
    const bHv = b.highValue === 'YES' ? 0 : 1;
    if (aHv !== bHv) return aHv - bHv;
    return (a.driverName || '').localeCompare(b.driverName || '', 'vi') || a.orderId.localeCompare(b.orderId);
  });

  return {
    ngayChot: vn.ngayVN,
    checkedAt: vn.fullTime,
    stationId,
    orders: list
  };
}

/**
 * Recheck danh sách mã đơn trên SPX Order Tracking để kiểm tra đơn đã chuyển trạng thái chưa.
 * Chiến lược thông minh:
 *  - Nếu số đơn > 40: quét nhanh live status 2 & 5 tại trạm 4232 trước -> đơn nào còn trong 2,5 đánh dấu ngay "Vẫn GHQĐ" (0 request thêm!),
 *    sau đó chỉ gọi { shipment_id } cho những đơn đã rời 2,5 (giới hạn tối đa 250 đơn/lượt để phản hồi nhanh & tránh SGW block).
 *  - Nếu số đơn <= 40: gọi trực tiếp { shipment_id } cho từng đơn với concurrency 3.
 */
function isOrderAtTargetStation(item, targetStationId = DEFAULT_STATION_ID, targetStationName = DEFAULT_STATION_NAME) {
  if (!item || typeof item !== 'object') return false;
  const wantId = String(targetStationId || DEFAULT_STATION_ID).trim();
  const curIdRaw = item.current_station_id ?? item.station_id ?? item.cur_station_id;
  const curId = curIdRaw !== undefined && curIdRaw !== null && String(curIdRaw).trim() !== '' ? String(curIdRaw).trim() : '';
  const curName = String(item.current_station_name || item.station_name || '').trim();
  if (curId) return curId === wantId;
  if (curName) {
    const normCur = curName.toLowerCase().replace(/\s+/g, ' ');
    const normWant = String(targetStationName || DEFAULT_STATION_NAME).toLowerCase().replace(/\s+/g, ' ');
    return normCur === normWant || normCur.includes('52-hcm sdd-01') || normCur.includes('sdd-01 hub');
  }
  return false;
}

async function recheckOrdersByIds({ sheets, spreadsheetId, orderIds, stationIdOverride = DEFAULT_STATION_ID, maxDirectLookup = 250 }) {
  const cleanIds = [...new Set((orderIds || []).map(x => String(x || '').trim().toUpperCase()).filter(Boolean))];
  if (cleanIds.length === 0) return { checkedAt: getNowVNFormatted().fullTime, results: {} };

  const creds = await readSpxCredentialsFromSheet(sheets, spreadsheetId);
  const stationId = stationIdOverride || creds.stationId || DEFAULT_STATION_ID;
  const headers = buildSpxHeaders(creds.cookie, creds.csrfToken);
  const statusMap = await fetchStatusMapSpx(headers);
  const vn = getNowVNFormatted();
  const results = {};

  let toLookupDirect = cleanIds;

  if (cleanIds.length > 40) {
    const liveStillMap = new Map();
    for (const stCode of GHQD_STATUS_CODES) {
      const items = await crawlStatusSliceItems(stCode, stationId, headers);
      for (const it of items) {
        if (!isOrderAtTargetStation(it, stationId)) continue;
        const sid = String(it.shipment_id || it.tracking_number || '').trim().toUpperCase();
        if (sid) liveStillMap.set(sid, it);
      }
    }
    toLookupDirect = [];
    for (const id of cleanIds) {
      const liveIt = liveStillMap.get(id);
      if (liveIt) {
        const stTxt = resolveStatusText(liveIt, statusMap);
        results[id] = {
          status: stTxt,
          stillGhqd: true,
          resultText: `⚠️ Vẫn GHQĐ (${stTxt})`,
          checkedAt: vn.fullTime,
          driverName: String(liveIt.driver_name || ''),
          onHoldReason: String(liveIt.on_hold_reason || '')
        };
      } else {
        toLookupDirect.push(id);
      }
    }
  }

  // Tra trực tiếp từng đơn đã chuyển trạng thái (hoặc tập nhỏ <= 40)
  const lookupBatch = toLookupDirect.slice(0, maxDirectLookup);
  const CONCURRENCY = 3;
  for (let i = 0; i < lookupBatch.length; i += CONCURRENCY) {
    const chunk = lookupBatch.slice(i, i + CONCURRENCY);
    await Promise.all(chunk.map(async (id) => {
      try {
        const res = await spxPostWithRetry({ shipment_id: id, page_no: 1, count: 1 }, headers, 6);
        const it = (res.data?.list || res.data?.orders || [])[0];
        if (!it) {
          results[id] = {
            status: 'Không tìm thấy trên SPX',
            stillGhqd: false,
            resultText: '❓ Không tìm thấy',
            checkedAt: vn.fullTime
          };
          return;
        }
        const stTxt = resolveStatusText(it, statusMap);
        const stLower = stTxt.toLowerCase();
        const isGhqdStatus = stLower === 'delivering' || stLower === 'onhold';
        const atTargetStation = isOrderAtTargetStation(it, stationId);
        const curStationName = String(it.current_station_name || it.station_name || '').trim();
        const still = isGhqdStatus && atTargetStation;
        const timeHint = it.delivered_time ? ` (${formatTsVN(it.delivered_time).slice(11, 16)})` : '';

        let statusOut = stTxt;
        let resultTextOut = '';
        if (still) {
          resultTextOut = `⚠️ Vẫn GHQĐ (${stTxt})`;
        } else if (!atTargetStation && curStationName) {
          statusOut = `${stTxt} @ ${curStationName}`;
          resultTextOut = `✅ Đã rời trạm → ${curStationName} (${stTxt})`;
        } else if (!atTargetStation) {
          statusOut = `${stTxt} (Hub khác)`;
          resultTextOut = `✅ Đã rời trạm 52-SDD01 (${stTxt})`;
        } else {
          resultTextOut = `✅ Đã đổi → ${stTxt}${timeHint}`;
        }

        results[id] = {
          status: statusOut,
          stillGhqd: still,
          atTargetStation,
          currentStation: curStationName,
          resultText: resultTextOut,
          checkedAt: vn.fullTime,
          driverName: String(it.driver_name || ''),
          onHoldReason: decodeOnHoldReasonVN(it.on_hold_reason).display || String(it.on_hold_reason || '')
        };
      } catch (e) {
        if (e && e.code === 'COOKIE_EXPIRED') throw e;
        results[id] = {
          status: 'Lỗi tra cứu tạm thời',
          stillGhqd: true,
          resultText: '⏳ Chưa tra được (thử lại)',
          checkedAt: vn.fullTime
        };
      }
    }));
  }

  // Nếu còn dư quá maxDirectLookup đơn đã rời tập 2,5 -> đánh dấu đã đổi trạng thái (chưa chi tiết)
  for (let i = maxDirectLookup; i < toLookupDirect.length; i++) {
    const id = toLookupDirect[i];
    results[id] = {
      status: 'Đã rời Delivering/OnHold',
      stillGhqd: false,
      resultText: '✅ Đã đổi trạng thái',
      checkedAt: vn.fullTime
    };
  }

  return {
    checkedAt: vn.fullTime,
    checkedCount: Object.keys(results).length,
    directLookedUp: lookupBatch.length,
    results
  };
}

// =========================================================================
// KIỂM TRA LOG LMHub_Delivery_transfer (STATUS 137) ĐỂ CHỐT QUÉT NGOÀI KHO
// =========================================================================
function flattenTrackingNodes(nodes, out = []) {
  if (!Array.isArray(nodes)) return out;
  for (const ev of nodes) {
    if (!ev || typeof ev !== 'object') continue;
    out.push(ev);
    if (Array.isArray(ev.children) && ev.children.length > 0) flattenTrackingNodes(ev.children, out);
    if (Array.isArray(ev.event_children) && ev.event_children.length > 0) flattenTrackingNodes(ev.event_children, out);
  }
  return out;
}

function inspectTrackingListForDeliveryTransfer(trackingList, statusMap = DEFAULT_STATUS_MAP) {
  const flat = flattenTrackingNodes(trackingList, []);
  let hasDeliveryTransfer = false;
  let transferEvent = null;
  let firstDeliveringEvent = null;

  for (const ev of flat) {
    const stNum = Number(ev.status);
    const stName = String((statusMap && statusMap[String(ev.status)]) || DEFAULT_STATUS_MAP[String(ev.status)] || ev.status_name || ev.tracking_name || '').trim();
    const msg = String(ev.message || '').trim();
    const stLower = stName.toLowerCase();
    const msgLower = msg.toLowerCase();

    if (stNum === 2 || stLower === 'delivering') {
      if (!firstDeliveringEvent || (Number(ev.timestamp || 0) > 0 && Number(ev.timestamp || 0) < Number(firstDeliveringEvent.timestamp || Infinity))) {
        firstDeliveringEvent = ev;
      }
    }

    const isTransfer = stNum === 137
      || stLower.includes('delivery_transfer')
      || stLower.includes('delivery transfer')
      || msgLower.includes('parcel transfer from');

    if (isTransfer) {
      hasDeliveryTransfer = true;
      if (!transferEvent || Number(ev.timestamp || 0) >= Number(transferEvent.timestamp || 0)) {
        transferEvent = ev;
      }
    }
  }

  return {
    hasDeliveryTransfer,
    transferTime: transferEvent ? formatTsVN(transferEvent.timestamp) : '',
    transferOperator: transferEvent ? String(transferEvent.operator || '').trim() : '',
    transferMessage: transferEvent ? String(transferEvent.message || '').trim() : '',
    firstDeliveringTime: firstDeliveringEvent ? formatTsVN(firstDeliveringEvent.timestamp) : '',
    firstDeliveringOperator: firstDeliveringEvent ? String(firstDeliveringEvent.operator || '').trim() : '',
    eventCount: flat.length
  };
}

async function fetchOrderTrackingInfoSpx(orderId, headers, maxRetries = 2, opts = {}) {
  const sid = String(orderId || '').trim();
  const url = `${SPX_ORDER_TRACKING_INFO_URL}?shipment_id=${encodeURIComponent(sid)}`;
  const timeoutMs = Number(opts.timeoutMs || 12000);
  const minGapMs = Number(opts.minGapMs || 90);
  let lastErr = 'Lỗi tra cứu tracking_info SPX';

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    await reserveSpxSlot(minGapMs);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let resp;
      try {
        resp = await fetch(url, { method: 'GET', headers, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }

      const rawText = await resp.text();
      let json = null;
      try { json = JSON.parse(rawText); } catch (e) {}

      if (isRateLimitSpx(resp.status, json)) {
        lastErr = `SPX giới hạn tần suất (HTTP ${resp.status})`;
        backoffSpxPacer(700);
        await sleep(Math.min(500 * Math.pow(1.4, attempt), 2500) + Math.floor(Math.random() * 200));
        continue;
      }
      if (isAuthExpiredSpx(resp.status, json)) {
        const err = new Error('Cookie SPX trong RAW COOKIE đã hết hạn — hãy cập nhật Cookie mới để chốt log LMHub_Delivery_transfer!');
        err.code = 'COOKIE_EXPIRED';
        throw err;
      }
      if (resp.status === 200 && json && (json.retcode === 0 || (json.retcode === undefined && json.code === 0))) {
        return json.data || {};
      }
      lastErr = `SPX tracking_info lỗi HTTP ${resp.status}: ${json?.message || json?.msg || ''}`;
    } catch (e) {
      if (e && e.code === 'COOKIE_EXPIRED') throw e;
      lastErr = e.name === 'AbortError' ? `Timeout tracking_info (${Math.round(timeoutMs / 1000)}s)` : (e.message || String(e));
    }
    if (attempt + 1 < maxRetries) await sleep(Math.min(400 * (attempt + 1), 1500));
  }
  const err = new Error(lastErr);
  err.code = 'SPX_TRACKING_INFO_FAILED';
  throw err;
}

async function checkDeliveryTransferForOrders(sheets, spreadsheetId, orderIds, opts = {}) {
  const uniqueIds = Array.from(new Set((orderIds || []).map(x => String(x || '').trim()).filter(Boolean)));
  const vn = getNowVNFormatted();
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
  const shouldAbort = typeof opts.shouldAbort === 'function' ? opts.shouldAbort : null;

  if (uniqueIds.length === 0) {
    return { checkedAt: vn.fullTime, total: 0, done: 0, aborted: false, withTransferCount: 0, withoutTransferCount: 0, errorCount: 0, results: {} };
  }

  const creds = await readSpxCredentialsFromSheet(sheets, spreadsheetId);
  const headers = buildSpxHeaders(creds.cookie, creds.csrfToken);
  const statusMap = await fetchStatusMapSpx(headers);
  const concurrency = Math.max(1, Math.min(Number(opts.concurrency || 6), 8));
  const results = {};
  let withTransferCount = 0;
  let withoutTransferCount = 0;
  let errorCount = 0;
  let done = 0;
  let aborted = false;

  // Worker pool động (nhanh hơn nhiều so với đợi chunk chậm nhất!)
  let cursor = 0;
  let fatalAuthErr = null;
  async function worker() {
    while (true) {
      if (fatalAuthErr) return;
      if (shouldAbort && shouldAbort()) {
        aborted = true;
        return;
      }
      const idx = cursor++;
      if (idx >= uniqueIds.length) return;
      const sid = uniqueIds[idx];
      try {
        const data = await fetchOrderTrackingInfoSpx(sid, headers, 2, { timeoutMs: 12000, minGapMs: 85 });
        const list = Array.isArray(data.tracking_list) ? data.tracking_list : [];
        const info = inspectTrackingListForDeliveryTransfer(list, statusMap);
        results[sid] = {
          orderId: sid,
          checkedAt: vn.fullTime,
          ...info,
          error: ''
        };
        if (info.hasDeliveryTransfer) withTransferCount++;
        else withoutTransferCount++;
      } catch (e) {
        if (e && e.code === 'COOKIE_EXPIRED') {
          fatalAuthErr = e;
          return;
        }
        errorCount++;
        results[sid] = {
          orderId: sid,
          checkedAt: vn.fullTime,
          hasDeliveryTransfer: null,
          transferTime: '',
          transferOperator: '',
          firstDeliveringTime: '',
          firstDeliveringOperator: '',
          error: e.message || 'Lỗi tra cứu'
        };
      } finally {
        done++;
        if (onProgress) {
          try {
            onProgress({ done, total: uniqueIds.length, withTransferCount, withoutTransferCount, errorCount, currentOrderId: sid });
          } catch (e) {}
        }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, uniqueIds.length) }, () => worker()));
  if (fatalAuthErr) throw fatalAuthErr;

  return {
    checkedAt: vn.fullTime,
    total: uniqueIds.length,
    done,
    aborted,
    withTransferCount,
    withoutTransferCount,
    errorCount,
    results
  };
}

// =========================================================================
// AUTO INBOUND LIVE KV2 (THEO LOGIC DASHBOARD KV2: 61 ZONE, BATCH 10, 1,2,4,5)
// + TRA CỨU ĐỊA CHỈ ĐƠN HÀNG (ORDER DETAIL / TRACKING) CHO RIDER DỄ KIẾM HÀNG
// =========================================================================
function getTodayVNTimeRangeEpochStr() {
  const nowUtc = Date.now();
  const vnDate = new Date(nowUtc + 7 * 3600 * 1000);
  const y = vnDate.getUTCFullYear();
  const m = vnDate.getUTCMonth();
  const d = vnDate.getUTCDate();
  const startMs = Date.UTC(y, m, d, 0, 0, 0) - 7 * 3600 * 1000;
  const endMs = Date.UTC(y, m, d, 23, 59, 59) - 7 * 3600 * 1000;
  return `${Math.floor(startMs / 1000)},${Math.floor(endMs / 1000)}`;
}

function extractOrderAddressInfo(raw, fallbackOrderId = '') {
  if (!raw || typeof raw !== 'object') return null;
  // Hỗ trợ đầy đủ mọi cấu trúc JSON của SPX: order_info (basic_info + forward_info), recipient_info (recipient + delivery_instruction) & tracking_list/search
  const oi = raw.order_info || raw.basic_info || raw.base_info || raw;
  const fwd = raw.forward_info || oi.forward_info || {};
  const recv = raw.recipient || raw.receiver_info || raw.buyer_info || raw.recipient_info || raw.deliver_info || oi.recipient || oi.receiver_info || oi.buyer_info || {};
  const sid = String(
    oi.shipment_id || oi.tracking_number || oi.sls_tracking_number ||
    raw.shipment_id || raw.tracking_number || fallbackOrderId || ''
  ).trim().toUpperCase();

  const addrCandidates = [
    recv.detail_address, recv.full_address, recv.address, recv.buyer_address, recv.receiver_address, recv.deliver_address, recv.street,
    oi.receiver_detail_address, oi.receiver_address, oi.buyer_address, oi.recipient_address, oi.deliver_address, oi.delivery_address, oi.address,
    raw.receiver_detail_address, raw.receiver_address, raw.buyer_address, raw.recipient_address, raw.deliver_address, raw.delivery_address, raw.address
  ];
  let detailAddress = '';
  for (const cand of addrCandidates) {
    const s = String(cand || '').trim();
    if (s && s.length >= 4 && s !== '-' && s.toLowerCase() !== 'null' && s.toLowerCase() !== 'n/a') {
      detailAddress = s;
      break;
    }
  }

  const ward = String(
    recv.ward_name || recv.ward || recv.town || recv.lowest_buyer_address_name ||
    oi.lowest_buyer_address_name || oi.ward_name || oi.receiver_ward ||
    raw.lowest_buyer_address_name || raw.ward_name || ''
  ).trim();
  const district = String(
    recv.district_name || recv.district || recv.buyer_addr_district ||
    oi.district_name || oi.receiver_district || oi.buyer_addr_district ||
    raw.district_name || raw.buyer_addr_district || ''
  ).trim();
  const city = String(
    recv.city_name || recv.state_name || recv.city || recv.buyer_addr_city ||
    oi.city_name || oi.buyer_addr_city || raw.city_name || raw.buyer_addr_city || ''
  ).trim();
  const locationType = String(oi.location_type || raw.location_type || recv.location_type || '').trim();
  const sortCode = extractSortCode(oi) || extractSortCode(raw) || String(fwd.forward_sort_code || fwd.l1_sort_code || oi.deli_sort_code || raw.deli_sort_code || '').trim();
  const zoneId = String(fwd.forward_driver_zone_name || fwd.l2_sort_code || oi.zone_id || oi.zone_code || raw.zone_id || raw.zone_name || '').trim();
  const isHv = extractHighValueFlag(oi) || extractHighValueFlag(raw);
  const rawWeight = Number(oi.chargeable_weight || raw.chargeable_weight || oi.input_weight || raw.input_weight || 0);
  const weightKg = Number.isFinite(rawWeight) && rawWeight > 0 ? Math.round(rawWeight * 100) / 100 : 0;
  const rawBulky = String(oi.bulky_type__desc || raw.bulky_type__desc || oi.new_bulky_type || raw.new_bulky_type || '').trim();
  const bulkyDesc = (rawBulky && rawBulky.toUpperCase() !== 'N/A' && rawBulky !== '0' && rawBulky !== '-')
    ? rawBulky
    : ((Number(oi.bulky_type || raw.bulky_type || 0) > 0 || oi.bulky_flag || raw.bulky_flag) ? 'Hàng cồng kềnh' : '');
  const deliveryRemarks = String(raw.delivery_instruction?.remarks || oi.delivery_instruction?.remarks || '').trim();

  // Ghép địa chỉ hiển thị sạch, KHÔNG trả số điện thoại người nhận
  const parts = [];
  if (detailAddress) parts.push(detailAddress);
  if (ward && !detailAddress.toLowerCase().includes(ward.toLowerCase())) parts.push(ward);
  if (district && !detailAddress.toLowerCase().includes(district.toLowerCase())) parts.push(district);
  const displayAddress = parts.join(', ');

  return {
    orderId: sid,
    address: displayAddress || [ward, district, city].filter(Boolean).join(', '),
    detailAddress,
    ward,
    district,
    city,
    locationType,
    sortCode,
    zoneId,
    weightKg,
    bulkyDesc,
    deliveryRemarks,
    isHv: isHv ? 'YES' : 'NO',
    hasExactStreet: Boolean(detailAddress),
    piiMasked: !detailAddress
  };
}

async function fetchOrderAddressSingleSpx(orderId, headers, opts = {}) {
  const sid = String(orderId || '').trim().toUpperCase();
  const timeoutMs = Number(opts.timeoutMs || 10000);
  if (!sid) return null;

  let merged = null;
  const mergeParsed = (next, srcName) => {
    if (!next) return;
    if (!merged) {
      merged = { ...next, source: srcName };
      return;
    }
    merged = {
      ...merged,
      address: next.hasExactStreet ? next.address : (merged.address || next.address),
      detailAddress: merged.detailAddress || next.detailAddress,
      ward: merged.ward || next.ward,
      district: merged.district || next.district,
      city: merged.city || next.city,
      locationType: merged.locationType || next.locationType,
      sortCode: merged.sortCode || next.sortCode,
      zoneId: merged.zoneId || next.zoneId,
      weightKg: merged.weightKg || next.weightKg,
      bulkyDesc: merged.bulkyDesc || next.bulkyDesc,
      deliveryRemarks: merged.deliveryRemarks || next.deliveryRemarks,
      isHv: (merged.isHv === 'YES' || next.isHv === 'YES') ? 'YES' : 'NO',
      hasExactStreet: Boolean(merged.hasExactStreet || next.hasExactStreet),
      piiMasked: !(merged.hasExactStreet || next.hasExactStreet),
      source: next.hasExactStreet ? srcName : merged.source
    };
  };

  // Bước 1: Gọi recipient_info & order_info (nếu tài khoản mở quyền PII sẽ có số nhà/đường ngay; luôn có sortCode/zone)
  const tryEndpoints = [
    { url: `https://spx.shopee.vn/api/fleet_order/order/detail/recipient_info?shipment_id=${encodeURIComponent(sid)}`, src: 'SPX_RECIPIENT_INFO' },
    { url: `${SPX_ORDER_DETAIL_INFO_URL}?shipment_id=${encodeURIComponent(sid)}`, src: 'SPX_ORDER_INFO' }
  ];
  for (const ep of tryEndpoints) {
    await reserveSpxSlot(85);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let resp;
      try {
        resp = await fetch(ep.url, { method: 'GET', headers, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
      const rawText = await resp.text();
      let json = null;
      try { json = JSON.parse(rawText); } catch (e) {}
      if (isAuthExpiredSpx(resp.status, json)) {
        const err = new Error('Cookie SPX trong RAW COOKIE đã hết hạn!');
        err.code = 'COOKIE_EXPIRED';
        throw err;
      }
      if (resp.status === 200 && json && (json.retcode === 0 || (json.retcode === undefined && json.code === 0)) && json.data) {
        mergeParsed(extractOrderAddressInfo(json.data, sid), ep.src);
        if (merged && merged.hasExactStreet && merged.sortCode) break;
      }
    } catch (e) {
      if (e && e.code === 'COOKIE_EXPIRED') throw e;
    }
  }

  // Bước 2: Bổ sung từ tracking_list/search để lấy đầy đủ locationType, weightKg, bulkyDesc, sortCode (nhận diện kiện nhanh!)
  if (!merged || !merged.hasExactStreet || !merged.weightKg || !merged.locationType) {
    try {
      const res = await spxPostWithRetry({ shipment_id: sid, count: 10, page_no: 1 }, headers);
      const list = res?.data?.list || res?.data?.orders || [];
      const hit = list.find(x => String(x.shipment_id || x.sls_tracking_number || '').trim().toUpperCase() === sid) || list[0];
      if (hit) {
        mergeParsed(extractOrderAddressInfo(hit, sid), 'SPX_TRACKING_SEARCH');
      }
    } catch (e) {
      if (e && e.code === 'COOKIE_EXPIRED') throw e;
    }
  }
  return merged;
}

async function fetchOrderAddressesBatchSpx(sheets, spreadsheetId, orderIds, opts = {}) {
  const uniqueIds = Array.from(new Set((orderIds || []).map(x => String(x || '').trim().toUpperCase()).filter(Boolean)));
  if (uniqueIds.length === 0) return {};
  const creds = await readSpxCredentialsFromSheet(sheets, spreadsheetId);
  const headers = buildSpxHeaders(creds.cookie, creds.csrfToken);
  const concurrency = Math.max(1, Math.min(Number(opts.concurrency || 4), 6));
  const out = {};
  let cursor = 0;
  let fatalAuthErr = null;
  async function worker() {
    while (true) {
      if (fatalAuthErr) return;
      const i = cursor++;
      if (i >= uniqueIds.length) return;
      const sid = uniqueIds[i];
      try {
        const info = await fetchOrderAddressSingleSpx(sid, headers, opts);
        if (info) out[sid] = info;
      } catch (e) {
        if (e && e.code === 'COOKIE_EXPIRED') { fatalAuthErr = e; return; }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, uniqueIds.length) }, () => worker()));
  if (fatalAuthErr) throw fatalAuthErr;
  return out;
}

async function crawlInboundZoneBatchItems(zoneSlice, stationId, timeRangeStr, headers) {
  const basePayload = {
    current_station_ids: String(stationId || DEFAULT_STATION_ID),
    order_status: INBOUND_LIVE_STATUS_STR,
    current_station_received_time: timeRangeStr,
    zone_id: zoneSlice.join(','),
    count: COUNT_PER_PAGE,
    page_no: 1
  };
  const res1 = await spxPostWithRetry(basePayload, headers);
  const data1 = res1.data || {};
  const total = Number(data1.total || 0);
  const list1 = data1.list || data1.orders || [];
  if (total === 0) return [];

  // Nếu batch vượt 9.500 đơn -> chia đôi danh sách zone để tránh mất dữ liệu trang > 10
  if (total > SAFE_STATUS_LIMIT && zoneSlice.length > 1) {
    const mid = Math.ceil(zoneSlice.length / 2);
    const [a, b] = await Promise.all([
      crawlInboundZoneBatchItems(zoneSlice.slice(0, mid), stationId, timeRangeStr, headers),
      crawlInboundZoneBatchItems(zoneSlice.slice(mid), stationId, timeRangeStr, headers)
    ]);
    return [...a, ...b];
  }

  const allItems = [...list1];
  const maxPages = Math.min(Math.ceil(total / COUNT_PER_PAGE), 10);
  if (maxPages > 1) {
    for (let p = 2; p <= maxPages; p += 3) {
      const subPages = [];
      for (let k = p; k < p + 3 && k <= maxPages; k++) subPages.push(k);
      const chunks = await Promise.all(subPages.map(pNo =>
        spxPostWithRetry({ ...basePayload, page_no: pNo }, headers).then(r => (r.data?.list || r.data?.orders || []))
      ));
      chunks.forEach(arr => allItems.push(...arr));
    }
  }
  return allItems;
}

async function crawlKv2InboundLiveSpx({ sheets, spreadsheetId, stationIdOverride = '', onProgress = null }) {
  const creds = await readSpxCredentialsFromSheet(sheets, spreadsheetId);
  const stationId = String(stationIdOverride || creds.stationId || DEFAULT_STATION_ID).trim() || DEFAULT_STATION_ID;
  const headers = buildSpxHeaders(creds.cookie, creds.csrfToken);
  const statusMap = await fetchStatusMapSpx(headers);
  const timeRangeStr = getTodayVNTimeRangeEpochStr();
  const vn = getNowVNFormatted();

  const batches = [];
  for (let i = 0; i < KV2_ZONE_LIST.length; i += INBOUND_ZONE_BATCH_SIZE) {
    batches.push(KV2_ZONE_LIST.slice(i, i + INBOUND_ZONE_BATCH_SIZE));
  }

  const rawById = new Map();
  let batchesDone = 0;
  let cursor = 0;
  let fatalErr = null;
  const concurrency = Math.min(4, batches.length);

  async function worker() {
    while (true) {
      if (fatalErr) return;
      const idx = cursor++;
      if (idx >= batches.length) return;
      try {
        const items = await crawlInboundZoneBatchItems(batches[idx], stationId, timeRangeStr, headers);
        items.forEach(it => {
          const sid = String(it.shipment_id || it.sls_tracking_number || it.tracking_number || '').trim().toUpperCase();
          if (sid) rawById.set(sid, it);
        });
      } catch (e) {
        if (e && e.code === 'COOKIE_EXPIRED') { fatalErr = e; return; }
        throw e;
      } finally {
        batchesDone++;
        if (typeof onProgress === 'function') {
          try {
            onProgress({
              batchesDone,
              batchesTotal: batches.length,
              ordersCount: rawById.size,
              pct: Math.min(92, Math.round((batchesDone / batches.length) * 90))
            });
          } catch (e) {}
        }
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  if (fatalErr) throw fatalErr;

  const orders = [];
  for (const [sid, item] of rawById.entries()) {
    const statusText = resolveStatusText(item, statusMap);
    const whsRaw = String(item.whs_id || item.warehouse_id || item.wh_id || '').trim();
    const isWh = Boolean(whsRaw && whsRaw !== '0' && whsRaw.toLowerCase() !== 'trong' && whsRaw.toLowerCase() !== 'trống');
    const isHv = extractHighValueFlag(item);
    const zoneId = String(item.zone_name || item.zone_id || item.zone_code || '').trim();
    const driverId = String(item.driver_id && String(item.driver_id) !== '0' ? item.driver_id : '').trim();
    const driverName = String(item.driver_name || '').trim();
    const addrInfo = extractOrderAddressInfo(item, sid);

    orders.push({
      shipmentId: sid,
      zoneId,
      wardName: addrInfo?.ward || String(item.lowest_buyer_address_name || item.ward_name || '').trim(),
      districtName: addrInfo?.district || String(item.district_name || '').trim(),
      locationType: addrInfo?.locationType || String(item.location_type || '').trim(),
      sortCode: addrInfo?.sortCode || extractSortCode(item),
      address: addrInfo?.address || '',
      hasExactStreet: Boolean(addrInfo?.hasExactStreet),
      driverId,
      driverName,
      receivedTime: formatTsVN(item.current_station_received_time || item.receive_time),
      deliveringTime: formatTsVN(item.delivering_time),
      onHoldReason: decodeOnHoldReasonVN(item.on_hold_reason).display,
      whsId: whsRaw,
      loaiHang: isWh ? 'WH' : 'MP',
      status: statusText,
      isHv: isHv ? 'Yes' : 'No'
    });
  }

  return {
    checkedAt: vn.fullTime,
    ngayVN: vn.ngayVN,
    hhmmss: vn.hhmmss,
    stationId,
    totalOrders: orders.length,
    orders
  };
}

module.exports = {
  DEFAULT_STATION_ID,
  DEFAULT_STATION_NAME,
  KV2_ZONE_LIST,
  DOI_DES_STATUS_CODES,
  LICH_XE_7_STATUS_CODES,
  LICH_XE_FULL_STATUS_CODES,
  GHQD_STATUS_CODES,
  SPX_EXPORT_HEADERS_52,
  GHQD_HEADERS_19,
  GHQD_HEADERS_21,
  ONHOLD_REASON_MAP,
  decodeOnHoldReasonVN,
  isOrderAtTargetStation,
  inspectTrackingListForDeliveryTransfer,
  checkDeliveryTransferForOrders,
  readSpxCredentialsFromSheet,
  getNowVNFormatted,
  crawlFull52ByStatuses,
  crawlGhqdOrders,
  recheckOrdersByIds,
  crawlKv2InboundLiveSpx,
  fetchOrderAddressSingleSpx,
  fetchOrderAddressesBatchSpx,
  extractOrderAddressInfo
};
