// ================= MODULE PERFORMANCE TODAY & BẢNG ĐIỀU KHIỂN HIỆU SUẤT RIDER =================
if (typeof API_BASE === 'undefined') {
  window.API_BASE = '/api';
}

let globalPerformanceData = null;
let isPerfTwoColumnMode = true;
let currentPerfModalOrders = [];
let currentPerfModalStatusFilter = 'ALL';
let currentPerfShipmentIds = [];
let currentPerfWarnTab = 'NGOAI_KHO'; // 'NGOAI_KHO' | 'TRE_COT' | 'KHAC_KV' | 'ON_HOLD' | 'ANOMALIES'
let currentPerfWarnNkFilter = 'TOP20'; // 'TOP20' | 'ALL' | 'COT1' | 'COT2'
let currentPerfWarnTcFilter = 'ALL'; // 'ALL' | 'COT1' | 'COT2'
let currentPerfWarnOhLevel = 'ALL'; // 'ALL' | 'RAT_CAO' | 'CAO' | 'TRUNG_BINH' | 'THAP'
let isPerfWarnPanelCollapsed = false;
let globalOpsAnomaliesData = null;
let currentOpsAnomDateParam = ''; // '' = Hôm nay, hoặc 'YYYY-MM-DD' / 'DD/MM'
let globalMonthlyKpiData = null;
let monthlyKpiFilter = { month: '', quan: 'ALL', rank: 'ALL', ca: 'ALL', violation: 'ALL', kw: '' };
let globalViPhamHistData = null;
let viPhamHistFilter = { fromDate: '', toDate: '', month: 'ALL', loai: 'ALL', quan: 'ALL', ca: 'ALL', level: 'ALL', kw: '' };

// Trạng thái cho Bảng điều khiển hiệu suất (Lịch sử Tháng / Tuần / Ngày)
let currentPerfMainMode = 'TODAY'; // 'TODAY' | 'HISTORY'
let globalPerfHistoryData = null;
let currentHistSubTab = 'OVERVIEW'; // 'OVERVIEW' | 'UNDER90' | 'ALL'
let histTableSort = { col: null, dir: 'desc' };       // Sắp xếp bảng Dưới 90% & Tất cả
let histModalSort = { col: 'date', dir: 'desc' };     // Sắp xếp bảng chi tiết từng ngày của RD
let currentHistModalRiderId = '';

// Chuyển chuỗi dd/mm/yyyy thành Thứ tiếng Việt (Thứ 2 -> Chủ Nhật)
function layThuTuNgayHist(dateStr) {
  const s = (dateStr || '').toString().trim();
  let d, m, y;
  let match = s.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (match) {
    d = parseInt(match[1], 10);
    m = parseInt(match[2], 10);
    y = match[3] ? (match[3].length === 2 ? 2000 + parseInt(match[3], 10) : parseInt(match[3], 10)) : new Date().getFullYear();
  } else {
    match = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (!match) return '';
    y = parseInt(match[1], 10);
    m = parseInt(match[2], 10);
    d = parseInt(match[3], 10);
  }
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime())) return '';
  const mapThu = ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  return mapThu[dt.getDay()];
}

function parseNgayHistToTimestamp(dateStr) {
  const s = (dateStr || '').toString().trim();
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
    return new Date(y, parseInt(m[2], 10) - 1, parseInt(m[1], 10)).getTime();
  }
  return 0;
}

function taoIconSortHist(sortState, colKey) {
  if (sortState.col !== colKey) {
    return '<i class="bi bi-arrow-down-up ms-1 opacity-50" style="font-size:0.68rem;"></i>';
  }
  return sortState.dir === 'desc'
    ? '<i class="bi bi-sort-down text-warning ms-1" style="font-size:0.8rem;" title="Đang xếp: Nhiều → Ít"></i>'
    : '<i class="bi bi-sort-up text-info ms-1" style="font-size:0.8rem;" title="Đang xếp: Ít → Nhiều"></i>';
}

window.toggleSortHistTable = function(colKey) {
  if (histTableSort.col === colKey) {
    histTableSort.dir = histTableSort.dir === 'desc' ? 'asc' : 'desc';
  } else {
    histTableSort = { col: colKey, dir: 'desc' }; // Nhấn lần đầu: Nhiều → Ít
  }
  window.renderPerfHistoryDashboard();
};

window.toggleSortHistModal = function(colKey) {
  if (histModalSort.col === colKey) {
    histModalSort.dir = histModalSort.dir === 'desc' ? 'asc' : 'desc';
  } else {
    histModalSort = { col: colKey, dir: 'desc' }; // Nhấn lần đầu: Nhiều → Ít
  }
  renderBangChiTietNgayRiderModal();
};

// 1. KHỞI TẠO GIAO DIỆN CHUNG CHO TAB PERFORMANCE (2 CHẾ ĐỘ: LIVE TODAY & LỊCH SỬ HIỆU SUẤT)
function khoiTaoGiaoDienPerformanceDOM() {
  const sec = document.getElementById('section-performance');
  if (!sec || document.getElementById('perfModeSwitcherBar')) return;

  const modalPick = document.getElementById('modalPhanPhuongPick');

  sec.innerHTML = `
    <style>
      .perf-sheet-header-cot1 {
        background: #0f172a;
        color: #ffffff;
        padding: 8px 12px;
        font-weight: 700;
        font-size: 0.82rem;
      }
      .perf-sheet-header-cot2 {
        background: #1e293b;
        color: #ffffff;
        padding: 8px 12px;
        font-weight: 700;
        font-size: 0.82rem;
      }
      .perf-sheet-table {
        table-layout: fixed;
        width: 100%;
      }
      .perf-sheet-table th {
        background-color: #0f172a !important;
        color: #f8fafc !important;
        font-size: 0.72rem;
        padding: 6px 4px !important;
        text-align: center;
      }
      .perf-sheet-table td {
        font-size: 0.75rem;
        padding: 6px 4px !important;
        vertical-align: middle;
        line-height: 1.45;
      }
      .perf-rider-name-safe {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        line-height: 1.48 !important;
        padding-top: 2px;
        padding-bottom: 1px;
      }
      .perf-alert-card {
        background: #ffffff;
        border: 1.5px solid #e2e8f0;
        border-radius: 14px;
        overflow: hidden;
      }
      .perf-alert-table th {
        background: #0f172a !important;
        color: #f8fafc !important;
        font-size: 0.72rem;
        padding: 7px 8px !important;
        white-space: nowrap;
      }
      .perf-alert-table td {
        font-size: 0.75rem;
        padding: 6px 8px !important;
        vertical-align: middle;
        line-height: 1.45;
      }
      .perf-kpi-warn-amber {
        border: 1.5px solid #fcd34d !important;
        background: linear-gradient(180deg, #fffbeb 0%, #ffffff 100%) !important;
      }
      .perf-kpi-warn-red {
        border: 1.5px solid #fca5a5 !important;
        background: linear-gradient(180deg, #fff1f2 0%, #ffffff 100%) !important;
      }
      .perf-kpi-warn-ok {
        border: 1.5px solid #86efac !important;
        background: linear-gradient(180deg, #f0fdf4 0%, #ffffff 100%) !important;
      }
      .perf-summary-row td {
        background-color: #fefce8 !important;
        font-weight: 800 !important;
        color: #854d0e !important;
        border-bottom: 2px solid #fde047 !important;
      }
      .perf-rider-row {
        cursor: pointer;
        transition: background-color 0.12s ease;
      }
      .perf-rider-row:hover td {
        background-color: #f1f5f9 !important;
      }
      .perf-num-btn {
        cursor: pointer;
        padding: 1px 5px;
        border-radius: 6px;
        display: inline-block;
        min-width: 26px;
        font-size: 0.73rem;
        transition: transform 0.1s ease;
      }
      .perf-num-btn:hover {
        transform: scale(1.08);
      }
      /* CSS BẢNG ĐIỀU KHIỂN HIỆU SUẤT RIDER (PHONG CÁCH SHEET CANVAS) */
      .hist-brand-icon {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        background: #4f46e5;
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 1rem;
        flex-shrink: 0;
      }
      .hist-btn-indigo {
        background: #4f46e5;
        color: #ffffff;
        border: none;
        border-radius: 10px;
        font-weight: 600;
        font-size: 0.8rem;
        padding: 7px 14px;
        transition: background 0.15s ease;
      }
      .hist-btn-indigo:hover {
        background: #4338ca;
        color: #ffffff;
      }
      .hist-pill-wrap {
        background: #f1f5f9;
        padding: 4px;
        border-radius: 10px;
        display: inline-flex;
        gap: 3px;
        flex-wrap: wrap;
      }
      .hist-sub-btn {
        border: none;
        background: transparent;
        color: #475569;
        font-size: 0.78rem;
        font-weight: 600;
        padding: 5px 12px;
        border-radius: 8px;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .hist-sub-btn:hover { color: #0f172a; }
      .hist-sub-btn.active {
        background: #ffffff;
        color: #4f46e5;
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1);
      }
      .hist-empty-box {
        background: #ffffff;
        border: 1.5px dashed #cbd5e1;
        border-radius: 16px;
        padding: 56px 20px;
        text-align: center;
      }
      .hist-empty-icon {
        width: 48px;
        height: 48px;
        border-radius: 14px;
        background: #eef2ff;
        color: #4f46e5;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 1.35rem;
        margin-bottom: 12px;
      }
      .scr-pill-good { background: #dcfce7; color: #15803d; font-weight: 700; padding: 2px 8px; border-radius: 999px; font-size: 0.73rem; }
      .scr-pill-warn { background: #fef3c7; color: #b45309; font-weight: 700; padding: 2px 8px; border-radius: 999px; font-size: 0.73rem; }
      .scr-pill-bad  { background: #fee2e2; color: #dc2626; font-weight: 700; padding: 2px 8px; border-radius: 999px; font-size: 0.73rem; }

      /* ===== DARK MODE & TỐI GIẢN CHO PERFORMANCE LIVE, HIỆU SUẤT & CẢNH BÁO QUÉT (PC + MOBILE) ===== */
      html.kv2-dark-mode .perf-alert-card {
        background: #111827 !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
      }
      html.kv2-minimal-ui.kv2-dark-mode .perf-alert-card {
        background: #111113 !important;
        border-color: #27272a !important;
      }
      html.kv2-dark-mode .perf-kpi-warn-amber {
        background: linear-gradient(180deg, rgba(245, 158, 11, 0.16) 0%, #111827 100%) !important;
        border-color: rgba(245, 158, 11, 0.5) !important;
        color: #fde68a !important;
      }
      html.kv2-dark-mode .perf-kpi-warn-red {
        background: linear-gradient(180deg, rgba(220, 38, 38, 0.18) 0%, #111827 100%) !important;
        border-color: rgba(248, 113, 113, 0.5) !important;
        color: #fecaca !important;
      }
      html.kv2-dark-mode .perf-kpi-warn-ok {
        background: linear-gradient(180deg, rgba(22, 163, 74, 0.16) 0%, #111827 100%) !important;
        border-color: rgba(74, 222, 128, 0.45) !important;
        color: #bbf7d0 !important;
      }
      html.kv2-dark-mode .perf-summary-row td {
        background-color: rgba(245, 158, 11, 0.18) !important;
        color: #fde68a !important;
        border-bottom-color: rgba(245, 158, 11, 0.5) !important;
      }
      html.kv2-dark-mode .perf-rider-row:hover td {
        background-color: #1e293b !important;
        color: #ffffff !important;
      }
      html.kv2-minimal-ui.kv2-dark-mode .perf-rider-row:hover td {
        background-color: var(--kv2-min-hover-row, #222634) !important;
        color: #fafafa !important;
      }
      html.kv2-dark-mode .hist-pill-wrap {
        background: #1e293b !important;
        border: 1px solid #334155;
      }
      html.kv2-dark-mode .hist-sub-btn { color: #cbd5e1 !important; }
      html.kv2-dark-mode .hist-sub-btn:hover { color: #ffffff !important; }
      html.kv2-dark-mode .hist-sub-btn.active {
        background: #2563eb !important;
        color: #ffffff !important;
      }
      html.kv2-dark-mode .hist-empty-box {
        background: #111827 !important;
        border-color: #334155 !important;
        color: #cbd5e1 !important;
      }
      html.kv2-dark-mode .hist-empty-icon {
        background: rgba(79, 70, 229, 0.22) !important;
        color: #a5b4fc !important;
      }
      html.kv2-dark-mode .scr-pill-good { background: rgba(22, 163, 74, 0.24) !important; color: #86efac !important; }
      html.kv2-dark-mode .scr-pill-warn { background: rgba(245, 158, 11, 0.24) !important; color: #fcd34d !important; }
      html.kv2-dark-mode .scr-pill-bad  { background: rgba(220, 38, 38, 0.24) !important; color: #fca5a5 !important; }
    </style>

    <!-- THANH CHỌN TAB SIÊU GỌN CHỈ HIỆN TRÊN MOBILE (PC/LAPTOP ĐÃ CÓ SIDEBAR TRÁI RIÊNG TỪNG TAB — KHÔNG LẶP LẠI) -->
    <div id="perfModeSwitcherBar" class="d-md-none bg-white border rounded-3 shadow-sm p-2 mb-2">
      <div class="d-flex align-items-center gap-2">
        <div class="flex-grow-1">
          <select id="selPerfMobileTabSwitch" class="form-select form-select-sm fw-bold border-primary" onchange="window.switchPerfMainMode(this.value)">
            <optgroup label="📊 Performance &amp; Báo Cáo">
              <option value="TODAY">📊 Performance Live (COT 1 &amp; 2)</option>
              <option value="HISTORY">📈 Hiệu suất (Tháng / Tuần / Ngày)</option>
              <option value="KPI_MONTH">🏆 Báo cáo KPI &amp; Vi phạm Tháng</option>
              <option value="VI_PHAM_HIST">🗄️ Lịch sử Vi phạm (Lưu Sheet)</option>
            </optgroup>
            <optgroup label="⚠️ Cảnh Báo Quét Live (Tab Riêng)">
              <option value="NGOAI_KHO">🚨 Quét ngoài kho (&gt;13h45 / &gt;17h45)</option>
              <option value="TRE_COT">⏰ Quét trễ COT (13h30–13h45 / 17h30–17h45)</option>
              <option value="ON_HOLD">⏸️ Tổng đơn OH nhiều</option>
              <option value="KHAC_KV">🚨 Rider khác khu vực</option>
              <option value="ANOMALIES">🔍 Đối soát OFF / BK</option>
            </optgroup>
          </select>
        </div>
        <button type="button" class="btn btn-sm btn-warning text-dark fw-bold py-1 px-2 flex-shrink-0" style="font-size:11.5px;" onclick="moModalPhanPhuongPick()" title="Quản lý Phường Lấy Hàng (BK)">
          <i class="bi bi-box-seam-fill text-warning me-1"></i>Phường BK
        </button>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- CHẾ ĐỘ 1: PERFORMANCE TODAY (LIVE) — SẠCH BONG, FULL CHIỀU CAO CHO 2 CA  -->
    <!-- ========================================================================= -->
    <div id="vungPerfModeToday">
      <div class="sync-bar shadow-sm mb-2 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div class="d-flex align-items-center flex-wrap gap-2">
          <span class="badge bg-primary py-1 px-2"><i class="bi bi-speedometer2 me-1"></i>PERFORMANCE LIVE (COT 1 &amp; 2)</span>
          <span class="text-muted small">Nạp lúc: <strong class="text-primary font-monospace" id="perfLastUpdateTime">—</strong></span>
          <span id="perfStaleDateBadge" class="badge bg-warning text-dark border border-warning d-none" style="font-size:11px;"></span>
          <span class="small text-muted d-none d-xl-inline" id="perfRateInlineSummary">Hoàn thành: <b>0.0%</b></span>
        </div>
        <div class="d-flex align-items-center gap-2 flex-wrap">
          <button type="button" class="btn btn-sm btn-warning text-dark fw-semibold py-1 px-2 d-none d-md-inline-flex align-items-center gap-1" style="font-size:11.5px;" onclick="moModalPhanPhuongPick()" title="Mở bảng phân Phường Lấy Hàng (BK)">
            <i class="bi bi-box-seam-fill text-warning"></i>
            <span>Phường BK:</span>
            <span id="lblCountChuaCoPick" class="fw-bold">Đang đếm...</span>
          </button>
          <button type="button" class="btn btn-sm btn-outline-secondary bg-white fw-semibold py-1 px-2" id="btnTogglePerfKpiBlock" onclick="window.toggleThuGonVungKpiPerf()" title="Thu gọn / Mở rộng 6 thẻ KPI phía trên để bảng Rider rộng rãi hơn">
            <i class="bi bi-chevron-up me-1"></i>Gọn thẻ KPI
          </button>
          <button type="button" class="btn btn-sm btn-primary fw-semibold py-1 px-3 shadow-sm" id="btnRefreshPerf" onclick="window.loadPerformanceData(true)">
            <i class="bi bi-arrow-repeat me-1"></i> Cập nhật ngay
          </button>
          <button type="button" class="kv2-help-btn is-light" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('performance', true)" title="Xem hướng dẫn Performance Live">?</button>
        </div>
      </div>

      <!-- 6 THẺ KPI TỔNG QUAN (NHẤN VÀO THẺ CẢNH BÁO SẼ MỞ THẲNG TAB RIÊNG TƯƠNG ỨNG!) -->
      <div id="perfKpiCardsRowWrap" class="row row-cols-2 row-cols-md-3 row-cols-xl-6 g-2 mb-2">
        <div class="col">
          <div class="sheet-kpi-card sheet-kpi-q2" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ RIDER KV2', 'ALL')">
            <div class="sheet-kpi-title"><span>TỔNG QUÉT (ASSIGNED)</span> <i class="bi bi-search"></i></div>
            <div class="sheet-kpi-val" id="perfKpiAssigned">0</div>
            <div class="sheet-kpi-sub" id="perfSubAssigned">0 Rider chạy đơn</div>
          </div>
        </div>
        <div class="col">
          <div class="sheet-kpi-card sheet-kpi-mp" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ ĐƠN ĐÃ GIAO (DELIVERED)', 'DELIVERED')">
            <div class="sheet-kpi-title"><span>DELIVERED (ĐÃ GIAO)</span> <i class="bi bi-check-circle-fill text-success"></i></div>
            <div class="sheet-kpi-val text-success" id="perfKpiDelivered">0</div>
            <div class="sheet-kpi-sub" id="perfSubDelivered">Hoàn thành: 0.0%</div>
          </div>
        </div>
        <div class="col">
          <div class="sheet-kpi-card sheet-kpi-q4" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ ĐƠN ĐANG GIAO (DELIVERING)', 'DELIVERING')">
            <div class="sheet-kpi-title"><span>DELIVERING (ĐANG GIAO)</span> <i class="bi bi-truck"></i></div>
            <div class="sheet-kpi-val" style="color:#b45309;" id="perfKpiDelivering">0</div>
            <div class="sheet-kpi-sub" id="perfSubDelivering">0.0% tổng đơn</div>
          </div>
        </div>
        <div class="col">
          <div class="sheet-kpi-card sheet-kpi-total" onclick="window.nhayDenCanhBaoPerf('ON_HOLD')" title="Nhấn để mở tab riêng: Tổng đơn OH nhiều">
            <div class="sheet-kpi-title"><span>⏸️ ON-HOLD NHIỀU</span> <i class="bi bi-box-arrow-up-right text-danger"></i></div>
            <div class="sheet-kpi-val text-danger" id="perfKpiOnHold">0</div>
            <div class="sheet-kpi-sub" id="perfSubOnHold">0.0% • 0 RD vi phạm</div>
          </div>
        </div>
        <div class="col">
          <div class="sheet-kpi-card perf-kpi-warn-amber" id="cardKpiPerfNgoaiKho" onclick="window.nhayDenCanhBaoPerf('NGOAI_KHO')" title="Nhấn để mở tab riêng: Quét ngoài kho (>13h45 / >17h45)">
            <div class="sheet-kpi-title text-warning-emphasis"><span>🚨 QUÉT NGOÀI KHO</span> <i class="bi bi-box-arrow-up-right"></i></div>
            <div class="sheet-kpi-val" style="color:#d97706;" id="perfKpiNgoaiKho">0</div>
            <div class="sheet-kpi-sub" id="perfSubNgoaiKho">C1 &gt;13h45 • C2 &gt;17h45</div>
          </div>
        </div>
        <div class="col">
          <div class="sheet-kpi-card perf-kpi-warn-ok" id="cardKpiPerfKhacKv" onclick="window.nhayDenCanhBaoPerf('KHAC_KV')" title="Nhấn để mở tab riêng: Rider khác khu vực">
            <div class="sheet-kpi-title"><span>🚨 KHÁC KHU VỰC</span> <i class="bi bi-box-arrow-up-right"></i></div>
            <div class="sheet-kpi-val" id="perfKpiKhacKv">0</div>
            <div class="sheet-kpi-sub" id="perfSubKhacKv">0 Rider ngoài KV2</div>
          </div>
        </div>
      </div>

      <!-- THANH LỌC TÌM KIẾM RIDER & QUẬN -->
      <div class="card shadow-sm border-0 mb-2">
        <div class="card-body py-2 px-3">
          <div class="row g-2 align-items-center">
            <div class="col-12 col-md-4">
              <div class="input-group input-group-sm">
                <span class="input-group-text bg-white"><i class="bi bi-search text-primary"></i></span>
                <input type="text" id="perfSearch" class="form-control" placeholder="Tìm mã ID, họ tên Rider, quận..." oninput="window.renderBangPerformanceHaiCa()">
              </div>
            </div>
            <div class="col-6 col-md-3">
              <select id="perfFilterQuan" class="form-select form-select-sm fw-semibold" onchange="window.renderBangPerformanceHaiCa()">
                <option value="ALL">Tất cả Quận giao</option>
                <option value="Quận 2">Quận 2</option>
                <option value="Quận 4">Quận 4</option>
                <option value="Quận 7">Quận 7</option>
                <option value="Quận 9">Quận 9</option>
                <option value="Bình Thạnh">Bình Thạnh</option>
                <option value="Chưa phân tuyến">Chưa phân tuyến / BK</option>
              </select>
            </div>
            <div class="col-6 col-md-3">
              <select id="perfFilterStatus" class="form-select form-select-sm fw-semibold" onchange="window.renderBangPerformanceHaiCa()">
                <option value="ALL">Tất cả trạng thái</option>
                <option value="HAS_ONHOLD">Có đơn On-Hold (&gt; 0)</option>
                <option value="HAS_DELIVERING">Đang đi giao (&gt; 0)</option>
                <option value="DONE_100">Hoàn thành 100%</option>
              </select>
            </div>
            <div class="col-12 col-md-2 text-end">
              <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2 fw-semibold w-100" onclick="window.toggleCheDoXemPerf()" id="btnToggleLayoutPerf">
                <i class="bi bi-layout-split me-1"></i><span id="txtToggleLayoutPerf">2 Bảng Song Song</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 2 BẢNG SONG SONG CA SÁNG & CA CHIỀU (FULL MÀN HÌNH, KHÔNG CÒN HỘP CẢNH BÁO ĐÈ LÊN TRÊN) -->
      <div class="row g-2" id="rowHaiBangPerformance">
        <div class="col-12 col-xl-6" id="colPerfCot1">
          <div class="card shadow-sm border-0 h-100 overflow-hidden">
            <div class="perf-sheet-header-cot1 d-flex justify-content-between align-items-center">
              <span><i class="bi bi-sun-fill text-warning me-1"></i>CA SÁNG (COT 1)</span>
              <span class="badge bg-primary fw-bold" id="badgeCountRdCot1">0 Rider</span>
            </div>
            <div class="table-responsive" style="max-height: calc(100vh - 295px); min-height: 460px;">
              <table class="table table-hover table-sm perf-sheet-table align-middle mb-0 text-center">
                <thead class="sticky-top">
                  <tr>
                    <th style="width: 30px;">#</th>
                    <th class="text-start" style="width: 33%;">Rider (ID - Tên)</th>
                    <th style="width: 15%;">Quận</th>
                    <th style="width: 9%;">Tổng</th>
                    <th style="width: 9%;">Giao</th>
                    <th style="width: 9%;">Đang</th>
                    <th style="width: 9%;">OH</th>
                    <th style="width: 11%;">% Đạt</th>
                  </tr>
                </thead>
                <tbody id="tbodyPerfCot1">
                  <tr><td colspan="8" class="text-center py-4 text-muted">Đang tải dữ liệu Ca Sáng...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="col-12 col-xl-6" id="colPerfCot2">
          <div class="card shadow-sm border-0 h-100 overflow-hidden">
            <div class="perf-sheet-header-cot2 d-flex justify-content-between align-items-center">
              <span><i class="bi bi-moon-stars-fill text-warning me-1"></i>CA CHIỀU (COT 2)</span>
              <span class="badge bg-warning text-dark fw-bold" id="badgeCountRdCot2">0 Rider</span>
            </div>
            <div class="table-responsive" style="max-height: calc(100vh - 295px); min-height: 460px;">
              <table class="table table-hover table-sm perf-sheet-table align-middle mb-0 text-center">
                <thead class="sticky-top">
                  <tr>
                    <th style="width: 30px;">#</th>
                    <th class="text-start" style="width: 33%;">Rider (ID - Tên)</th>
                    <th style="width: 15%;">Quận</th>
                    <th style="width: 9%;">Tổng</th>
                    <th style="width: 9%;">Giao</th>
                    <th style="width: 9%;">Đang</th>
                    <th style="width: 9%;">OH</th>
                    <th style="width: 11%;">% Đạt</th>
                  </tr>
                </thead>
                <tbody id="tbodyPerfCot2">
                  <tr><td colspan="8" class="text-center py-4 text-muted">Đang tải dữ liệu Ca Chiều...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- CHẾ ĐỘ CẢNH BÁO LIVE CHUYÊN BIỆT (5 TAB RIÊNG ĐỘC LẬP — FULL MÀN HÌNH)   -->
    <!-- ========================================================================= -->
    <div id="vungPerfModeDedicatedWarn" style="display: none;">
      <div class="card border-0 shadow-sm mb-2 overflow-hidden">
        <div class="px-3 py-2 bg-white border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex flex-wrap align-items-center gap-2" style="min-width:0;">
            <button type="button" class="btn btn-sm btn-outline-secondary bg-white fw-bold py-1 px-2" onclick="window.moMucPerformanceTuSidebar ? window.moMucPerformanceTuSidebar('TODAY') : window.switchPerfMainMode('TODAY')" title="Quay về bảng Performance Live (COT 1 &amp; COT 2)">
              <i class="bi bi-arrow-left me-1"></i>Về Live
            </button>
            <span class="badge bg-danger py-1 px-2" id="perfDedWarnBadge" style="font-size:0.78rem;">🚨 QUÉT NGOÀI KHO</span>
            <div style="min-width:0;">
              <div class="fw-bold text-dark" id="perfDedWarnTitle" style="font-size:0.94rem; line-height:1.2;">Quét hàng ngoài kho (&gt;13h45 COT 1 / &gt;17h45 COT 2)</div>
              <div class="text-muted" id="perfDedWarnDesc" style="font-size:0.73rem;">Nạp lúc: <span id="perfDedWarnLastUpdate" class="font-monospace fw-bold text-primary">—</span> • <span id="perfDedWarnSubText">Tách riêng khỏi Performance Live để soi &amp; xử lý tập trung</span></div>
            </div>
          </div>
          <div class="d-flex flex-wrap align-items-center gap-1">
            <button type="button" class="btn btn-sm btn-success fw-bold py-1 px-2" id="btnSaveViPhamLiveQuick" onclick="window.chotLuuViPhamHomNayLenSheet()" title="Lưu cố định danh sách vi phạm hôm nay vào Sheet DATA LƯU BÁO CÁO">
              <i class="bi bi-cloud-arrow-up-fill me-1"></i>Lưu Sheet
            </button>
            <button type="button" class="btn btn-sm btn-dark fw-bold py-1 px-2" onclick="window.copyCanhBaoPerfZalo()" title="Sao chép danh sách chuẩn format dán thẳng Group Zalo">
              <i class="bi bi-clipboard-check me-1"></i>Copy nhắc Zalo
            </button>
            <button type="button" class="btn btn-sm btn-primary fw-bold py-1 px-2" id="btnRefreshPerfDed" onclick="window.loadPerformanceData(true)" title="Cập nhật dữ liệu Live mới nhất">
              <i class="bi bi-arrow-repeat me-1"></i>Cập nhật
            </button>
            <button type="button" class="kv2-help-btn is-light" onclick="window.moHuongDanTabCanhBaoPerfHienTai()" title="Xem hướng dẫn chi tiết mục này">?</button>
          </div>
        </div>
        <div id="perfAlertPanelBody" class="p-2 p-md-3 bg-light">
          <div class="text-center py-4 text-muted small">Đang nạp dữ liệu cảnh báo vận hành...</div>
        </div>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- CHẾ ĐỘ 2: BẢNG ĐIỀU KHIỂN HIỆU SUẤT RIDER (LOGIC SHEET PERFORMANCE KV2)  -->
    <!-- ========================================================================= -->
    <div id="vungPerfModeHistory" style="display: none;">
      <div class="card p-3 mb-3">
        <!-- HEADER CHUẨN BẢNG ĐIỀU KHIỂN HIỆU SUẤT -->
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pb-3 mb-3 border-bottom">
          <div class="d-flex align-items-center gap-2">
            <span class="hist-brand-icon"><i class="bi bi-graph-up-arrow"></i></span>
            <div>
              <h5 class="fw-bold text-dark mb-0" style="font-size: 1.05rem;">Bảng điều khiển hiệu suất Rider</h5>
              <div class="text-muted" style="font-size: 0.76rem;">
                Tổng hợp Top Rider theo từng quận &amp; theo dõi COT có tỉ lệ giao hàng dưới 90%
              </div>
            </div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-outline-secondary fw-semibold" id="btnRefreshPerfHist" onclick="window.loadPerformanceHistoryData(true)">
              <i class="bi bi-arrow-clockwise me-1"></i>Tải lại Sheet
            </button>
            <button type="button" class="hist-btn-indigo shadow-sm" id="btnThemRiderVaoCot" onclick="window.moModalThemRiderPerf()">
              <i class="bi bi-plus-lg me-1"></i>Thêm Rider vào COT
            </button>
          </div>
        </div>

        <!-- HÀNG LỌC 1: TÌM KIẾM, QUẬN, COT -->
        <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
          <div class="input-group input-group-sm" style="max-width: 280px;">
            <span class="input-group-text bg-white text-muted border-end-0"><i class="bi bi-search"></i></span>
            <input type="text" id="histSearchInput" class="form-control border-start-0" placeholder="Tìm tên, ID hoặc phường..." oninput="window.renderPerfHistoryDashboard()">
          </div>
          <div class="d-flex align-items-center gap-1">
            <i class="bi bi-geo-alt text-muted small"></i>
            <select id="histFilterQuan" class="form-select form-select-sm fw-semibold" style="width: 175px;" onchange="window.renderPerfHistoryDashboard()">
              <option value="ALL">Tất cả quận (0)</option>
            </select>
          </div>
          <div class="d-flex align-items-center gap-1">
            <i class="bi bi-funnel text-muted small"></i>
            <select id="histFilterCot" class="form-select form-select-sm fw-semibold" style="width: 165px;" onchange="window.renderPerfHistoryDashboard()">
              <option value="ALL">Tất cả COT (0)</option>
            </select>
          </div>
          <span class="ms-auto small text-muted font-monospace d-none d-md-inline" id="histLastSyncLabel"></span>
        </div>

        <!-- HÀNG LỌC 2: CHỌN THÁNG / TUẦN / NGÀY + 3 SUB-TAB PILL -->
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex flex-wrap align-items-center gap-2">
            <i class="bi bi-calendar3 text-muted"></i>
            <select id="histFilterMonth" class="form-select form-select-sm fw-semibold" style="width: 155px;" onchange="window.onChangeHistTimeFilter('MONTH')">
              <option value="">Chọn tháng</option>
            </select>
            <select id="histFilterWeek" class="form-select form-select-sm fw-semibold" style="width: 205px;" onchange="window.onChangeHistTimeFilter('WEEK')">
              <option value="">Chọn tuần</option>
            </select>
            <select id="histFilterDay" class="form-select form-select-sm fw-semibold" style="width: 165px;" onchange="window.onChangeHistTimeFilter('DAY')">
              <option value="">Chọn ngày</option>
            </select>
            <button type="button" class="btn btn-xs btn-light border text-muted py-1 px-2" id="btnResetHistTime" style="display:none; font-size:0.74rem;" onclick="window.resetHistTimeFilter()" title="Xóa bộ lọc thời gian">
              <i class="bi bi-x-lg"></i>
            </button>
          </div>

          <div class="hist-pill-wrap">
            <button type="button" class="hist-sub-btn active" id="btnHistTabOverview" onclick="window.switchHistSubTab('OVERVIEW')">
              Tổng quan &amp; Top Quận
            </button>
            <button type="button" class="hist-sub-btn" id="btnHistTabUnder90" onclick="window.switchHistSubTab('UNDER90')">
              Dưới 90% <span class="badge bg-danger-subtle text-danger ms-1" id="badgeHistUnder90">0</span>
            </button>
            <button type="button" class="hist-sub-btn" id="btnHistTabAll" onclick="window.switchHistSubTab('ALL')">
              Tất cả (<span id="badgeHistAllCount">0</span>)
            </button>
          </div>
        </div>
      </div>

      <!-- VÙNG NỘI DUNG HIỆU SUẤT LỊCH SỬ -->
      <div id="histDashboardContent">
        <div class="hist-empty-box">
          <div class="hist-empty-icon"><i class="bi bi-calendar4-week"></i></div>
          <h6 class="fw-bold text-dark mb-1">Chọn thời gian để xem dữ liệu hiệu suất</h6>
          <div class="text-muted small">Vui lòng chọn <b>Tháng</b>, <b>Tuần</b> hoặc <b>Ngày</b> ở thanh bộ lọc phía trên để hiển thị báo cáo.</div>
        </div>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- CHẾ ĐỘ 3: BÁO CÁO KPI & VI PHẠM TỔNG HỢP THEO THÁNG & QUẬN               -->
    <!-- ========================================================================= -->
    <div id="vungPerfModeKpiMonth" style="display:none;">
      <div class="card border-0 shadow-sm mb-2">
        <div class="card-body py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex flex-wrap align-items-center gap-2">
            <span class="badge bg-primary py-1 px-2"><i class="bi bi-award-fill text-warning me-1"></i>BÁO CÁO KPI &amp; VI PHẠM THÁNG</span>
            <select id="selKpiMonthlySelect" class="form-select form-select-sm fw-bold" style="width:130px;" onchange="window.taiBaoCaoKpiThang(false, this.value)"></select>
            <input type="text" id="txtSearchKpiMonth" class="form-control form-control-sm" style="width:190px;" placeholder="🔍 Tìm tên, ID, phường..." oninput="window.locVaVeBaoCaoKpiThang()">
          </div>
          <div class="d-flex flex-wrap align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-success fw-bold py-1 px-2" onclick="window.xuatExcelBaoCaoKpiThang()">
              <i class="bi bi-file-earmark-spreadsheet-fill me-1"></i>Xuất Excel (.csv)
            </button>
            <button type="button" class="btn btn-sm btn-primary fw-bold py-1 px-2" id="btnChupAnhKpiThang" onclick="window.chupAnhBaoCaoKpiThang()">
              <i class="bi bi-camera-fill me-1"></i>Chụp Ảnh Dán Zalo
            </button>
            <button type="button" class="btn btn-sm btn-dark fw-bold py-1 px-2" onclick="window.copyTopViPhamKpiZalo()">
              <i class="bi bi-clipboard-check me-1"></i>Copy Nhắc Zalo
            </button>
            <button type="button" class="btn btn-sm btn-outline-secondary fw-bold py-1 px-2" onclick="window.taiBaoCaoKpiThang(true)">
              <i class="bi bi-arrow-repeat"></i>
            </button>
          </div>
        </div>
      </div>

      <div id="vungChupAnhKpiThangWrap">
        <div id="kpiMonthDistrictRow" class="row g-2 mb-2"></div>
        <div class="card border-0 shadow-sm overflow-hidden">
          <div class="card-header bg-white py-2 px-3 d-flex flex-column gap-2" style="position:sticky; top:0; z-index:12;">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div class="d-flex flex-wrap gap-1" id="kpiMonthQuanChips"></div>
              <div class="d-flex flex-wrap gap-1" id="kpiMonthCaChips"></div>
              <div class="d-flex flex-wrap gap-1" id="kpiMonthRankChips"></div>
            </div>
            <div class="d-flex flex-wrap align-items-center gap-1 pt-1 border-top" id="kpiMonthViolationChips"></div>
          </div>
          <div class="table-responsive" style="max-height: 620px;">
            <table class="table table-sm table-hover align-middle text-center mb-0" style="font-size: 0.78rem;">
              <thead class="table-dark sticky-top" style="z-index:10;">
                <tr>
                  <th style="width:38px;">#</th>
                  <th class="text-start">Rider (ID - Họ và tên)</th>
                  <th>Ca</th>
                  <th>Quận / Phường</th>
                  <th>Ngày chạy</th>
                  <th>Assign</th>
                  <th>On-Hold</th>
                  <th>SCR (%)</th>
                  <th>OFF Đột xuất</th>
                  <th>OFF sai lịch</th>
                  <th>Tổng OFF</th>
                  <th>Ngoài kho</th>
                  <th>Điểm KPI</th>
                  <th>Xếp loại</th>
                </tr>
              </thead>
              <tbody id="tbodyKpiMonthlyList">
                <tr><td colspan="14" class="py-4 text-muted">Đang tải báo cáo KPI &amp; Vi phạm tháng...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- CHẾ ĐỘ 4: LỊCH SỬ RIDER VI PHẠM ĐÃ LƯU CỐ ĐỊNH TRÊN GOOGLE SHEET         -->
    <!-- ========================================================================= -->
    <div id="vungPerfModeViPhamHist" style="display:none;">
      <div class="card border-0 shadow-sm mb-2">
        <div class="card-body py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex flex-wrap align-items-center gap-2">
            <span class="badge bg-danger py-1 px-2"><i class="bi bi-archive-fill me-1"></i>KHO LƯU VI PHẠM CỐ ĐỊNH (KÈM MÃ ĐƠN)</span>
            <span class="badge bg-light text-dark border" style="font-size:11px;">⏰ Tự động chốt <b>14h00</b> • <b>18h30</b> • <b>22h45</b></span>
            <span id="vpHistAutoSaveBadge" class="badge bg-success-subtle text-success border border-success-subtle" style="font-size:11px;">Đang kiểm tra trạng thái Auto-lưu...</span>
          </div>
          <div class="d-flex flex-wrap align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-success fw-bold py-1 px-2" id="btnSaveViPhamHistNow" onclick="window.chotLuuViPhamHomNayLenSheet()">
              <i class="bi bi-cloud-arrow-up-fill me-1"></i>Chốt lưu hôm nay ngay
            </button>
            <button type="button" class="btn btn-sm btn-outline-success fw-bold py-1 px-2" onclick="window.xuatExcelLichSuViPham()">
              <i class="bi bi-file-earmark-spreadsheet me-1"></i>Xuất Excel
            </button>
            <button type="button" class="btn btn-sm btn-dark fw-bold py-1 px-2" onclick="window.copyLichSuViPhamZalo()">
              <i class="bi bi-clipboard-check me-1"></i>Copy Zalo
            </button>
            <a id="linkOpenViPhamSheet" href="https://docs.google.com/spreadsheets/d/1BCDLa-tnO2iFsaJXv5K5J63djVWPr89yPcLBQQjEP4Y/edit?gid=0#gid=0" target="_blank" rel="noopener" class="btn btn-sm btn-outline-primary fw-bold py-1 px-2 text-decoration-none">
              <i class="bi bi-box-arrow-up-right me-1"></i>Mở Sheet Lưu
            </a>
            <button type="button" class="btn btn-sm btn-outline-secondary fw-bold py-1 px-2" onclick="window.taiLichSuViPhamTuSheet(true)">
              <i class="bi bi-arrow-repeat"></i>
            </button>
          </div>
        </div>
      </div>

      <!-- BỘ LỌC ĐA CHIỀU: NGÀY / THÁNG / LOẠI VI PHẠM / QUẬN / CA / MỨC ĐỘ / TÌM KIẾM -->
      <div class="card border-0 shadow-sm mb-2">
        <div class="card-body py-2 px-3 d-flex flex-column gap-2">
          <div class="d-flex flex-wrap align-items-center gap-1 pb-1 border-bottom">
            <span class="small fw-bold text-secondary me-1" style="font-size:11px;"><i class="bi bi-calendar3 text-primary me-1"></i>Chọn nhanh ngày đối soát:</span>
            <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:11px;" onclick="window.chonNhanhNgayLichSuViPham('TODAY')">Hôm nay</button>
            <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:11px;" onclick="window.chonNhanhNgayLichSuViPham('YESTERDAY')">Hôm qua</button>
            <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:11px;" onclick="window.chonNhanhNgayLichSuViPham('LAST7')">7 ngày gần nhất</button>
            <button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold py-0 px-2" style="font-size:11px;" onclick="window.chonNhanhNgayLichSuViPham('ALL')">Tất cả ngày</button>
          </div>
          <div class="row g-2 align-items-center">
            <div class="col-6 col-md-2">
              <label class="small text-muted fw-bold mb-0" style="font-size:10.5px;">Từ ngày</label>
              <input type="date" id="inpVpFromDate" class="form-control form-control-sm" onchange="window.locVaVeLichSuViPham()">
            </div>
            <div class="col-6 col-md-2">
              <label class="small text-muted fw-bold mb-0" style="font-size:10.5px;">Đến ngày</label>
              <input type="date" id="inpVpToDate" class="form-control form-control-sm" onchange="window.locVaVeLichSuViPham()">
            </div>
            <div class="col-6 col-md-2">
              <label class="small text-muted fw-bold mb-0" style="font-size:10.5px;">Tháng</label>
              <select id="selVpMonth" class="form-select form-select-sm fw-semibold" onchange="window.chonThangLichSuViPham(this.value)">
                <option value="ALL">Tất cả tháng</option>
              </select>
            </div>
            <div class="col-6 col-md-2">
              <label class="small text-muted fw-bold mb-0" style="font-size:10.5px;">Ca (COT)</label>
              <select id="selVpCa" class="form-select form-select-sm fw-semibold" onchange="window.locVaVeLichSuViPham()">
                <option value="ALL">Tất cả Ca</option>
                <option value="COT 1">COT 1</option>
                <option value="COT 2">COT 2</option>
              </select>
            </div>
            <div class="col-12 col-md-4">
              <label class="small text-muted fw-bold mb-0" style="font-size:10.5px;">Tìm nhanh Rider / Mã đơn VN... / Lý do OH</label>
              <div class="input-group input-group-sm">
                <input type="text" id="txtSearchVpHist" class="form-control" placeholder="Mã ID, Họ tên, mã đơn VN26..., lý do OH..." oninput="window.locVaVeLichSuViPham()">
                <button type="button" class="btn btn-outline-secondary" onclick="window.resetBoLocLichSuViPham()" title="Xóa bộ lọc">Xóa lọc</button>
              </div>
            </div>
          </div>
          <div class="d-flex flex-wrap gap-1 align-items-center" id="vpHistLoaiChips"></div>
          <div class="d-flex flex-wrap justify-content-between gap-2 align-items-center">
            <div class="d-flex flex-wrap gap-1" id="vpHistQuanChips"></div>
            <div class="d-flex flex-wrap gap-1" id="vpHistLevelChips"></div>
          </div>
        </div>
      </div>

      <!-- KPI TÓM TẮT & TOP RIDER TÁI PHẠM NHIỀU NGÀY -->
      <div id="vpHistSummaryWrap" class="row g-2 mb-2"></div>

      <!-- BẢNG LỊCH SỬ CHI TIẾT -->
      <div class="card border-0 shadow-sm overflow-hidden">
        <div class="table-responsive" style="max-height: 580px;">
          <table class="table table-sm table-hover align-middle text-center mb-0" style="font-size: 0.78rem;">
            <thead class="table-dark sticky-top">
              <tr>
                <th style="width:40px;">#</th>
                <th>Ngày</th>
                <th>Loại vi phạm</th>
                <th class="text-start">Rider (ID - Họ và tên)</th>
                <th>Ca</th>
                <th>Quận</th>
                <th>SL Vi phạm</th>
                <th>Tổng đơn</th>
                <th class="text-start">Tỷ lệ / Chi tiết &amp; Lý do OH</th>
                <th>Mã đơn (Lưu cứng)</th>
                <th>Mức độ</th>
                <th>Nguồn chốt</th>
              </tr>
            </thead>
            <tbody id="tbodyViPhamHistList">
              <tr><td colspan="12" class="py-4 text-muted">Đang tải lịch sử vi phạm từ Sheet...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- MODAL XEM CHI TIẾT MÃ ĐƠN CỦA TỪNG RIDER TRONG PERFORMANCE TODAY -->
    <div class="modal fade" id="modalChiTietDonPerformance" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header bg-primary text-white py-2">
            <h6 class="modal-title fw-bold mb-0" id="titleModalDonPerf">
              <i class="bi bi-box-seam-fill me-1"></i>CHI TIẾT MÃ ĐƠN CỦA RIDER
            </h6>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body p-2 bg-light">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 bg-white p-2 rounded border shadow-sm mb-2">
              <div class="btn-group btn-group-sm" role="group" id="btnGroupFilterStatusPerf">
                <button type="button" class="btn btn-primary fw-bold" data-status="ALL" onclick="window.locTrangThaiDonTrongModalPerf('ALL')">
                  Tất cả (<span id="cntPerfModalAll">0</span>)
                </button>
                <button type="button" class="btn btn-outline-success fw-bold" data-status="DELIVERED" onclick="window.locTrangThaiDonTrongModalPerf('DELIVERED')">
                  Delivered (<span id="cntPerfModalDeliv">0</span>)
                </button>
                <button type="button" class="btn btn-outline-warning text-dark fw-bold" data-status="DELIVERING" onclick="window.locTrangThaiDonTrongModalPerf('DELIVERING')">
                  Delivering (<span id="cntPerfModalIng">0</span>)
                </button>
                <button type="button" class="btn btn-outline-danger fw-bold" data-status="ON_HOLD" onclick="window.locTrangThaiDonTrongModalPerf('ON_HOLD')">
                  On-Hold (<span id="cntPerfModalHold">0</span>)
                </button>
                <button type="button" class="btn btn-outline-warning text-dark fw-bold" data-status="TRE_COT" onclick="window.locTrangThaiDonTrongModalPerf('TRE_COT')">
                  ⏰ Trễ COT (<span id="cntPerfModalTc">0</span>)
                </button>
                <button type="button" class="btn btn-outline-dark fw-bold" data-status="NGOAI_KHO" onclick="window.locTrangThaiDonTrongModalPerf('NGOAI_KHO')">
                  🚨 Ngoài kho (<span id="cntPerfModalNk">0</span>)
                </button>
              </div>
              <div class="d-flex align-items-center gap-2">
                <input type="text" id="txtSearchOrderPerfModal" class="form-control form-control-sm" style="width: 210px;" placeholder="Tìm mã đơn, phường, lý do..." oninput="window.veBangDonTrongModalPerf()">
                <button type="button" class="btn btn-sm btn-outline-primary fw-bold py-1 px-2" onclick="window.copyMaDonPerformanceModal()">
                  <i class="bi bi-clipboard-check me-1"></i>Sao chép mã đơn
                </button>
              </div>
            </div>
            <div class="table-responsive bg-white rounded border shadow-sm" style="max-height: 65vh;">
              <table class="table table-sm table-hover align-middle mb-0 text-center" style="font-size: 0.78rem;">
                <thead class="sticky-top">
                  <tr>
                    <th style="width: 42px;">STT</th>
                    <th>Mã Đơn (Shipment ID)</th>
                    <th>Trạng Thái</th>
                    <th>Loại Hàng</th>
                    <th>Zone ID</th>
                    <th class="text-start">Quận / Phường</th>
                    <th>Rider</th>
                    <th>Thời Gian Giao / Hold</th>
                    <th class="text-start">Lý Do On-Hold</th>
                  </tr>
                </thead>
                <tbody id="tbodyModalDonPerf">
                  <tr><td colspan="9" class="py-4 text-muted">Đang tải danh sách mã đơn...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- MODAL XEM CHI TIẾT TỪNG NGÀY CỦA RIDER (TRONG LỊCH SỬ HIỆU SUẤT) -->
    <div class="modal fade" id="modalHistRiderDaily" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header bg-white border-bottom py-3 px-4">
            <div>
              <h6 class="modal-title fw-bold text-dark mb-0" id="titleHistRiderDaily">Chi tiết hiệu suất Rider</h6>
              <div class="text-muted small" id="subHistRiderDaily"></div>
            </div>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body p-3 bg-light">
            <div class="table-responsive bg-white rounded border">
              <table class="table table-sm table-hover align-middle text-center mb-0" style="font-size: 0.8rem;">
                <thead>
                  <tr>
                    <th>Ngày</th>
                    <th class="text-end">Assign</th>
                    <th class="text-end">Đã Giao</th>
                    <th class="text-end">On-Hold</th>
                    <th class="text-end pe-3">SCR (%)</th>
                    <th>Đánh Giá</th>
                  </tr>
                </thead>
                <tbody id="tbodyHistRiderDaily"></tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- MODAL THÊM RIDER VÀO COT (GHI TRỰC TIẾP VÀO TAB PERFORMANCE) -->
    <div class="modal fade" id="modalThemRiderPerf" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header bg-white border-bottom py-3 px-4">
            <h6 class="modal-title fw-bold text-dark mb-0"><i class="bi bi-person-plus-fill text-primary me-2"></i>Thêm Rider vào COT</h6>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body p-3">
            <div class="row g-2 mb-2">
              <div class="col-5">
                <label class="form-label small fw-bold">Ca (COT)</label>
                <select id="addPerfCot" class="form-select form-select-sm fw-semibold">
                  <option value="COT 1">COT 1</option>
                  <option value="COT 2">COT 2</option>
                </select>
              </div>
              <div class="col-7">
                <label class="form-label small fw-bold">Mã ID Rider</label>
                <input type="text" id="addPerfId" class="form-control form-control-sm font-monospace" placeholder="VD: 163414">
              </div>
            </div>
            <div class="mb-2">
              <label class="form-label small fw-bold">Họ và Tên</label>
              <input type="text" id="addPerfName" class="form-control form-control-sm" placeholder="VD: NGUYỄN VĂN A">
            </div>
            <div class="row g-2 mb-3">
              <div class="col-6">
                <label class="form-label small fw-bold">Quận Deli</label>
                <select id="addPerfQuan" class="form-select form-select-sm">
                  <option value="Quận 2">Quận 2</option>
                  <option value="Quận 4">Quận 4</option>
                  <option value="Quận 7">Quận 7</option>
                  <option value="Quận 9">Quận 9</option>
                  <option value="Bình Thạnh">Bình Thạnh</option>
                  <option value="BK">BK</option>
                </select>
              </div>
              <div class="col-6">
                <label class="form-label small fw-bold">Phường Deli</label>
                <input type="text" id="addPerfPhuong" class="form-control form-control-sm" placeholder="VD: An Khánh">
              </div>
            </div>
            <button type="button" class="hist-btn-indigo w-100 py-2" id="btnSubmitAddRiderPerf" onclick="window.luuThemRiderPerf()">
              <i class="bi bi-check-circle-fill me-1"></i>Lưu vào Sheet PERFORMANCE
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  if (modalPick) {
    sec.appendChild(modalPick);
  }
}

const PERF_WARN_DEDICATED_META = {
  NGOAI_KHO: {
    badge: '🚨 QUÉT NGOÀI KHO',
    badgeCls: 'badge bg-danger py-1 px-2',
    title: 'Quét hàng ngoài kho (>13h45 COT 1 • >17h45 COT 2 — Chỉ xét COT chính)',
    sub: 'Tính đồng thời trong Quét trễ COT • Bấm Chốt Ngoài Kho để đối soát log LMHub_Delivery_transfer trên SPX',
    guideKey: 'perfNgoaiKho'
  },
  TRE_COT: {
    badge: '⏰ QUÉT TRỄ COT',
    badgeCls: 'badge bg-warning text-dark py-1 px-2',
    title: 'Quét trễ COT (>13h30 COT 1 • >17h30 COT 2 — Chỉ xét COT chính)',
    sub: 'Bao gồm cả đơn >13h45 / >17h45 (tính đồng thời Trễ COT + Ngoài kho) • Nhấn vào Rider để xem rõ toàn bộ mã đơn trễ COT',
    guideKey: 'perfTreCot'
  },
  ON_HOLD: {
    badge: '⏸️ TỔNG ĐƠN OH NHIỀU',
    badgeCls: 'badge bg-danger py-1 px-2',
    title: 'Danh sách Rider có tổng đơn On-Hold (OH) cao hôm nay',
    sub: 'Lọc theo mức độ Rất cao / Cao / Trung bình • Bấm vào dòng Rider để xem từng mã đơn OH',
    guideKey: 'perfOnHold'
  },
  KHAC_KV: {
    badge: '🚨 RIDER KHÁC KHU VỰC',
    badgeCls: 'badge bg-danger py-1 px-2',
    title: 'Đối soát Rider khu vực khác quét chéo hàng KV2',
    sub: 'Tự động đối chiếu với danh sách nhân sự TỔNG QUAN RD KV2',
    guideKey: 'perfKhacKv'
  },
  ANOMALIES: {
    badge: '🔍 ĐỐI SOÁT OFF / BK',
    badgeCls: 'badge bg-primary py-1 px-2',
    title: 'Đối soát bất thường: OFF sai lịch • BK chưa quét • BK sai tuyến >85%',
    sub: 'Chỉ xét đơn quét thuộc COT chính của Rider (không báo oan đơn hỗ trợ ca phụ)',
    guideKey: 'perfAnomalies'
  }
};

window.moHuongDanTabCanhBaoPerfHienTai = function() {
  const meta = PERF_WARN_DEDICATED_META[currentPerfWarnTab] || PERF_WARN_DEDICATED_META.NGOAI_KHO;
  if (typeof window.kiemTraHuongDanMucFte === 'function') {
    window.kiemTraHuongDanMucFte(meta.guideKey || 'performance', true);
  }
};

// CHUYỂN GIỮA 9 TAB ĐỘC LẬP: PERFORMANCE LIVE, 5 TAB CẢNH BÁO LIVE RIÊNG, HIỆU SUẤT, KPI THÁNG & LỊCH SỬ VI PHẠM
window.switchPerfMainMode = function(mode) {
  khoiTaoGiaoDienPerformanceDOM();
  const targetMode = mode || 'TODAY';
  const isWarnMode = Object.prototype.hasOwnProperty.call(PERF_WARN_DEDICATED_META, targetMode);
  currentPerfMainMode = targetMode;
  window._activePerfSubMode = targetMode;

  const vToday = document.getElementById('vungPerfModeToday');
  const vDedWarn = document.getElementById('vungPerfModeDedicatedWarn');
  const vHist = document.getElementById('vungPerfModeHistory');
  const vKpi = document.getElementById('vungPerfModeKpiMonth');
  const vVp = document.getElementById('vungPerfModeViPhamHist');

  if (vToday) vToday.style.display = targetMode === 'TODAY' ? 'block' : 'none';
  if (vDedWarn) vDedWarn.style.display = isWarnMode ? 'block' : 'none';
  if (vHist) vHist.style.display = targetMode === 'HISTORY' ? 'block' : 'none';
  if (vKpi) vKpi.style.display = targetMode === 'KPI_MONTH' ? 'block' : 'none';
  if (vVp) vVp.style.display = targetMode === 'VI_PHAM_HIST' ? 'block' : 'none';

  // Đồng bộ dropdown chọn tab trên Mobile
  const selMob = document.getElementById('selPerfMobileTabSwitch');
  if (selMob && selMob.value !== targetMode) selMob.value = targetMode;

  // Đồng bộ trạng thái active rõ ràng trên Sidebar trái (2 nhóm: Performance & KPI + Cảnh Báo Quét Live)
  const allSubKeys = ['HISTORY', 'KPI_MONTH', 'VI_PHAM_HIST', 'NGOAI_KHO', 'TRE_COT', 'ON_HOLD', 'KHAC_KV', 'ANOMALIES'];
  allSubKeys.forEach(k => {
    document.getElementById(`sbPerfSub_${k}`)?.classList.toggle('is-sub-active', targetMode === k);
  });
  const btnPerf = document.getElementById('btn-performance');
  if (btnPerf) {
    btnPerf.classList.toggle('active', targetMode === 'TODAY');
  }
  if (typeof window.toggleSidebarAccGroup === 'function') {
    window.toggleSidebarAccGroup(isWarnMode ? 'canhBaoPerf' : 'perf', true);
  }

  if (isWarnMode) {
    currentPerfWarnTab = targetMode;
    const meta = PERF_WARN_DEDICATED_META[targetMode];
    const elBadge = document.getElementById('perfDedWarnBadge');
    const elTitle = document.getElementById('perfDedWarnTitle');
    const elSub = document.getElementById('perfDedWarnSubText');
    const elUpd = document.getElementById('perfDedWarnLastUpdate');
    if (elBadge) { elBadge.className = meta.badgeCls; elBadge.innerText = meta.badge; }
    if (elTitle) elTitle.innerText = meta.title;
    if (elSub) elSub.innerText = meta.sub;
    if (elUpd && globalPerformanceData?.lastUpdate) elUpd.innerText = globalPerformanceData.lastUpdate;

    if (!globalPerformanceData) {
      window.loadPerformanceData(false);
    } else {
      window.renderBangCanhBaoPerfLive();
    }
    if (targetMode === 'ANOMALIES' && !globalOpsAnomaliesData) {
      window.taiDuLieuDoiSoatBatThuongPerf(false);
    }
    if (typeof window.kiemTraHuongDanMucFte === 'function') {
      setTimeout(() => window.kiemTraHuongDanMucFte(meta.guideKey, false), 220);
    }
  } else if (targetMode === 'HISTORY' && !globalPerfHistoryData) {
    window.loadPerformanceHistoryData(false);
  } else if (targetMode === 'KPI_MONTH') {
    window.taiBaoCaoKpiThang(false, monthlyKpiFilter.month || '');
  } else if (targetMode === 'VI_PHAM_HIST') {
    window.taiLichSuViPhamTuSheet(false);
  }
};

// ================= PHẦN A: LOGIC BẢNG ĐIỀU KHIỂN HIỆU SUẤT RIDER (LỊCH SỬ) =================
window.loadPerformanceHistoryData = async function(force = false) {
  khoiTaoGiaoDienPerformanceDOM();
  const btn = document.getElementById('btnRefreshPerfHist');
  const content = document.getElementById('histDashboardContent');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang nạp...';
  }

  // Ẩn nút Thêm Rider nếu người dùng là RIDER
  const btnAdd = document.getElementById('btnThemRiderVaoCot');
  if (btnAdd) {
    const saved = localStorage.getItem('KV2_LOGGED_USER');
    let isRd = false;
    try { isRd = saved && JSON.parse(saved).role === 'RIDER'; } catch (e) {}
    btnAdd.style.display = isRd ? 'none' : 'inline-flex';
  }

  try {
    const url = force ? `${window.API_BASE}/performance-history?force=1&_t=${Date.now()}` : `${window.API_BASE}/performance-history?_t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || `HTTP ${res.status}`);

    globalPerfHistoryData = data;
    const lblSync = document.getElementById('histLastSyncLabel');
    if (lblSync) lblSync.innerText = `Đồng bộ lúc: ${data.lastUpdate || ''} (${(data.dates || []).length} ngày)`;

    napBoLocPerfHistory(data);
    window.renderPerfHistoryDashboard();
  } catch (err) {
    if (content) {
      content.innerHTML = `<div class="alert alert-danger rounded-3"><i class="bi bi-exclamation-triangle-fill me-2"></i>Không tải được dữ liệu PERFORMANCE KV2: ${err.message}</div>`;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Tải lại Sheet';
    }
  }
};

function napBoLocPerfHistory(data) {
  const riders = data.riders || [];
  const dates = data.dates || [];

  // Dropdown Quận
  const selQuan = document.getElementById('histFilterQuan');
  const quanSet = new Set();
  riders.forEach(r => { if (r.quan) quanSet.add(r.quan); });
  const quanList = Array.from(quanSet).sort();
  if (selQuan) {
    const prev = selQuan.value || 'ALL';
    selQuan.innerHTML = `<option value="ALL">Tất cả quận (${quanList.length})</option>` +
      quanList.map(q => `<option value="${q}">${q}</option>`).join('');
    selQuan.value = quanList.includes(prev) ? prev : 'ALL';
  }

  // Dropdown COT
  const selCot = document.getElementById('histFilterCot');
  const cotSet = new Set();
  riders.forEach(r => { if (r.cot) cotSet.add(r.cot); });
  const cotList = Array.from(cotSet).sort();
  if (selCot) {
    const prev = selCot.value || 'ALL';
    selCot.innerHTML = `<option value="ALL">Tất cả COT (${cotList.length})</option>` +
      cotList.map(c => `<option value="${c}">${c}</option>`).join('');
    selCot.value = cotList.includes(prev) ? prev : 'ALL';
  }

  // Dropdown Tháng / Tuần / Ngày
  const monthMap = new Map();
  const weekMap = new Map();
  dates.forEach(d => {
    if (!monthMap.has(d.monthKey)) monthMap.set(d.monthKey, d.monthSort);
    if (!weekMap.has(d.weekKey)) weekMap.set(d.weekKey, d.weekLabel);
  });

  const selMonth = document.getElementById('histFilterMonth');
  if (selMonth) {
    const prevM = selMonth.value || '';
    const monthsSorted = Array.from(monthMap.entries()).sort((a, b) => b[1].localeCompare(a[1]));
    selMonth.innerHTML = '<option value="">Chọn tháng</option>' +
      monthsSorted.map(([mKey]) => `<option value="${mKey}">Tháng ${mKey}</option>`).join('');
    if (monthMap.has(prevM)) selMonth.value = prevM;
  }

  const selWeek = document.getElementById('histFilterWeek');
  if (selWeek) {
    const prevW = selWeek.value || '';
    const weeksSorted = Array.from(weekMap.entries()).sort((a, b) => b[0].localeCompare(a[0]));
    selWeek.innerHTML = '<option value="">Chọn tuần</option>' +
      weeksSorted.map(([wKey, wLbl]) => `<option value="${wKey}">Tuần ${wLbl}</option>`).join('');
    if (weekMap.has(prevW)) selWeek.value = prevW;
  }

  const selDay = document.getElementById('histFilterDay');
  if (selDay) {
    const prevD = selDay.value || '';
    selDay.innerHTML = '<option value="">Chọn ngày</option>' +
      dates.map(d => `<option value="${d.dateStr}">${d.dateStr}</option>`).join('');
    if (dates.some(d => d.dateStr === prevD)) selDay.value = prevD;
  }

  const badgeAll = document.getElementById('badgeHistAllCount');
  if (badgeAll) badgeAll.innerText = riders.length;
}

window.onChangeHistTimeFilter = function(source) {
  const selM = document.getElementById('histFilterMonth');
  const selW = document.getElementById('histFilterWeek');
  const selD = document.getElementById('histFilterDay');

  // Chọn 1 chế độ thời gian (Tháng / Tuần / Ngày) sẽ tự làm sạch 2 ô còn lại để tránh xung đột
  if (source === 'MONTH' && selM && selM.value) {
    if (selW) selW.value = '';
    if (selD) selD.value = '';
  } else if (source === 'WEEK' && selW && selW.value) {
    if (selM) selM.value = '';
    if (selD) selD.value = '';
  } else if (source === 'DAY' && selD && selD.value) {
    if (selM) selM.value = '';
    if (selW) selW.value = '';
  }
  window.renderPerfHistoryDashboard();
};

window.resetHistTimeFilter = function() {
  if (document.getElementById('histFilterMonth')) document.getElementById('histFilterMonth').value = '';
  if (document.getElementById('histFilterWeek')) document.getElementById('histFilterWeek').value = '';
  if (document.getElementById('histFilterDay')) document.getElementById('histFilterDay').value = '';
  window.renderPerfHistoryDashboard();
};

window.switchHistSubTab = function(subTab) {
  currentHistSubTab = subTab;
  histTableSort = { col: null, dir: 'desc' };
  ['OVERVIEW', 'UNDER90', 'ALL'].forEach(k => {
    const idMap = { OVERVIEW: 'btnHistTabOverview', UNDER90: 'btnHistTabUnder90', ALL: 'btnHistTabAll' };
    const el = document.getElementById(idMap[k]);
    if (el) el.classList.toggle('active', k === subTab);
  });
  window.renderPerfHistoryDashboard();
};

function layDanhSachNgayDangChonHist() {
  if (!globalPerfHistoryData) return { dates: [], label: '' };
  const allDates = globalPerfHistoryData.dates || [];
  const valM = document.getElementById('histFilterMonth')?.value || '';
  const valW = document.getElementById('histFilterWeek')?.value || '';
  const valD = document.getElementById('histFilterDay')?.value || '';

  if (valD) {
    return { dates: allDates.filter(d => d.dateStr === valD), label: `Ngày ${valD}` };
  }
  if (valW) {
    const matched = allDates.filter(d => d.weekKey === valW);
    const lbl = matched[0] ? `Tuần ${matched[0].weekLabel}` : valW;
    return { dates: matched, label: lbl };
  }
  if (valM) {
    return { dates: allDates.filter(d => d.monthKey === valM), label: `Tháng ${valM}` };
  }
  return { dates: [], label: '' };
}

window.renderPerfHistoryDashboard = function() {
  const wrap = document.getElementById('histDashboardContent');
  if (!wrap || !globalPerfHistoryData) return;

  const { dates: selectedDates, label: periodLabel } = layDanhSachNgayDangChonHist();
  const btnReset = document.getElementById('btnResetHistTime');
  if (btnReset) btnReset.style.display = selectedDates.length > 0 ? 'inline-block' : 'none';

  const kw = (document.getElementById('histSearchInput')?.value || '').trim().toLowerCase();
  const qFilter = document.getElementById('histFilterQuan')?.value || 'ALL';
  const cotFilter = document.getElementById('histFilterCot')?.value || 'ALL';

  const filteredRidersBase = (globalPerfHistoryData.riders || []).filter(r => {
    const matchQ = qFilter === 'ALL' || r.quan === qFilter;
    const matchCot = cotFilter === 'ALL' || r.cot === cotFilter;
    const matchKw = !kw || `${r.id} ${r.name} ${r.phuong} ${r.quan}`.toLowerCase().includes(kw);
    return matchQ && matchCot && matchKw;
  });

  const badgeAll = document.getElementById('badgeHistAllCount');
  if (badgeAll) badgeAll.innerText = filteredRidersBase.length;

  // Khi chưa chọn Tháng / Tuần / Ngày -> Giữ đúng trạng thái trống như mẫu Sheet Bảng điều khiển hiệu suất Rider
  if (selectedDates.length === 0) {
    const badgeUnder = document.getElementById('badgeHistUnder90');
    if (badgeUnder) badgeUnder.innerText = '0';

    const latestDate = (globalPerfHistoryData.dates && globalPerfHistoryData.dates[0]) ? globalPerfHistoryData.dates[0].dateStr : '';
    wrap.innerHTML = `
      <div class="hist-empty-box">
        <div class="hist-empty-icon"><i class="bi bi-calendar4-week"></i></div>
        <h6 class="fw-bold text-dark mb-1">Chọn thời gian để xem dữ liệu hiệu suất</h6>
        <div class="text-muted small mb-3">Vui lòng chọn <b>Tháng</b>, <b>Tuần</b> hoặc <b>Ngày</b> ở thanh bộ lọc phía trên để hiển thị báo cáo.</div>
        ${latestDate ? `
          <button type="button" class="btn btn-sm btn-outline-primary fw-semibold px-3" onclick="document.getElementById('histFilterDay').value='${latestDate}'; window.onChangeHistTimeFilter('DAY');">
            <i class="bi bi-lightning-charge-fill me-1"></i>Xem nhanh ngày gần nhất (${latestDate})
          </button>` : ''}
      </div>`;
    return;
  }

  // Tổng hợp hiệu suất của từng Rider trong khoảng thời gian đã chọn
  const dateStrList = selectedDates.map(d => d.dateStr);
  const aggregated = filteredRidersBase.map(rd => {
    let totalAssign = 0, totalOh = 0, activeDays = 0;
    const breakdown = [];

    dateStrList.forEach(dStr => {
      const rec = rd.daily && rd.daily[dStr];
      if (rec && (rec.a > 0 || rec.o > 0)) {
        totalAssign += rec.a;
        totalOh += rec.o;
        if (rec.a > 0) activeDays++;
        const delivDay = Math.max(0, rec.a - rec.o);
        const scrDay = rec.a > 0 ? (delivDay / rec.a) * 100 : 0;
        breakdown.push({ dateStr: dStr, assign: rec.a, oh: rec.o, delivered: delivDay, scr: scrDay });
      }
    });

    const delivered = Math.max(0, totalAssign - totalOh);
    const scr = totalAssign > 0 ? (delivered / totalAssign) * 100 : null;
    return {
      ...rd,
      activeDays,
      totalAssign,
      totalOh,
      delivered,
      scr,
      isUnder90: totalAssign > 0 && scr < 90,
      breakdown
    };
  });

  window._lastHistAggregated = aggregated;
  window._lastHistPeriodLabel = periodLabel;

  const activeRiders = aggregated.filter(r => r.totalAssign > 0);
  const under90List = activeRiders.filter(r => r.isUnder90).sort((a, b) => a.scr - b.scr);

  const badgeUnder = document.getElementById('badgeHistUnder90');
  if (badgeUnder) badgeUnder.innerText = under90List.length;

  const sumAssign = activeRiders.reduce((s, r) => s + r.totalAssign, 0);
  const sumOh = activeRiders.reduce((s, r) => s + r.totalOh, 0);
  const sumDelivered = Math.max(0, sumAssign - sumOh);
  const globalScr = sumAssign > 0 ? ((sumDelivered / sumAssign) * 100).toFixed(2) : '0.00';

  if (currentHistSubTab === 'OVERVIEW') {
    // Tính hiệu suất theo COT 1 & COT 2
    const calcCotStats = (cotName) => {
      const list = activeRiders.filter(r => r.cot.toUpperCase().includes(cotName));
      const a = list.reduce((s, r) => s + r.totalAssign, 0);
      const o = list.reduce((s, r) => s + r.totalOh, 0);
      const d = Math.max(0, a - o);
      const rate = a > 0 ? ((d / a) * 100).toFixed(2) : '0.00';
      const u90 = list.filter(r => r.isUnder90).length;
      return { count: list.length, assign: a, delivered: d, oh: o, rate, under90: u90 };
    };
    const stC1 = calcCotStats('1');
    const stC2 = calcCotStats('2');

    // Gom nhóm Top Rider theo từng Quận
    const quanGroups = {};
    activeRiders.forEach(r => {
      if (!quanGroups[r.quan]) quanGroups[r.quan] = [];
      quanGroups[r.quan].push(r);
    });

    const quanOrder = ['Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh', 'BK'];
    const sortedQuanNames = Object.keys(quanGroups).sort((a, b) => {
      const ia = quanOrder.indexOf(a), ib = quanOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, 'vi');
    });

    let topDistrictCardsHtml = '';
    if (sortedQuanNames.length === 0) {
      topDistrictCardsHtml = '<div class="col-12"><div class="card p-4 text-center text-muted">Không có dữ liệu giao hàng trong khoảng thời gian này.</div></div>';
    } else {
      sortedQuanNames.forEach(qName => {
        const listQ = quanGroups[qName];
        const qAssign = listQ.reduce((s, r) => s + r.totalAssign, 0);
        const qOh = listQ.reduce((s, r) => s + r.totalOh, 0);
        const qScr = qAssign > 0 ? (((qAssign - qOh) / qAssign) * 100).toFixed(1) : '0.0';
        const qUnder90 = listQ.filter(r => r.isUnder90).length;

        // Top 5 Rider xuất sắc nhất quận (SCR cao nhất, cùng SCR ưu tiên Assign nhiều hơn)
        const top5 = [...listQ].sort((a, b) => {
          if (Math.abs((b.scr || 0) - (a.scr || 0)) > 0.01) return (b.scr || 0) - (a.scr || 0);
          return b.totalAssign - a.totalAssign;
        }).slice(0, 5);

        let rowsTopHtml = '';
        top5.forEach((r, idx) => {
          const rankCls = idx === 0 ? 'rank-1' : (idx === 1 ? 'rank-2' : (idx === 2 ? 'rank-3' : 'rank-n'));
          const scrCls = r.scr >= 95 ? 'scr-pill-good' : (r.scr >= 90 ? 'scr-pill-warn' : 'scr-pill-bad');
          const caBadge = r.cot.includes('2') ? 'badge-cot2' : 'badge-cot1';
          rowsTopHtml += `
            <tr style="cursor:pointer;" onclick="window.xemChiTietNgayRiderHist('${r.id}')">
              <td class="text-center"><span class="rank-pill ${rankCls}">#${idx + 1}</span></td>
              <td class="text-start">
                <div class="fw-bold text-dark" style="font-size:0.78rem; line-height:1.45; padding-top:1px;">${r.name}</div>
                <div class="text-muted font-monospace" style="font-size:0.68rem;">${r.id} • <span class="badge ${caBadge}" style="font-size:0.6rem;">${r.cot}</span></div>
              </td>
              <td class="text-end font-monospace fw-semibold">${r.totalAssign.toLocaleString('vi-VN')}</td>
              <td class="text-end font-monospace text-danger">${r.totalOh.toLocaleString('vi-VN')}</td>
              <td class="text-end pe-2"><span class="${scrCls} font-monospace">${r.scr.toFixed(1)}%</span></td>
            </tr>`;
        });

        topDistrictCardsHtml += `
          <div class="col-12 col-lg-6 col-xl-4">
            <div class="card h-100 overflow-hidden">
              <div class="card-header bg-white py-2 px-3 d-flex justify-content-between align-items-center">
                <div>
                  <span class="fw-bold text-dark" style="font-size:0.88rem;"><i class="bi bi-trophy-fill text-warning me-1"></i>Top ${qName}</span>
                  <div class="text-muted" style="font-size:0.7rem;">${listQ.length} RD chạy • Assign: <b>${qAssign.toLocaleString('vi-VN')}</b></div>
                </div>
                <div class="text-end">
                  <span class="badge ${parseFloat(qScr) >= 90 ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'} fw-bold font-monospace">${qScr}%</span>
                  ${qUnder90 > 0 ? `<div class="text-danger fw-semibold" style="font-size:0.68rem;">${qUnder90} RD &lt; 90%</div>` : ''}
                </div>
              </div>
              <div class="table-responsive">
                <table class="table table-hover table-sm align-middle mb-0" style="font-size:0.76rem;">
                  <thead>
                    <tr>
                      <th class="text-center" style="width:42px;">Top</th>
                      <th class="text-start">Rider</th>
                      <th class="text-end">Assign</th>
                      <th class="text-end">OH</th>
                      <th class="text-end pe-2">SCR</th>
                    </tr>
                  </thead>
                  <tbody>${rowsTopHtml}</tbody>
                </table>
              </div>
            </div>
          </div>`;
      });
    }

    wrap.innerHTML = `
      <!-- 4 THẺ KPI TỔNG QUAN KỲ ĐANG CHỌN -->
      <div class="row g-3 mb-3">
        <div class="col-6 col-md-3">
          <div class="sheet-kpi-card sheet-kpi-q2">
            <div class="sheet-kpi-title"><span>TỔNG ASSIGN (${periodLabel})</span><i class="bi bi-box-seam"></i></div>
            <div class="sheet-kpi-val">${sumAssign.toLocaleString('vi-VN')}</div>
            <div class="sheet-kpi-sub">${activeRiders.length} Rider phát sinh đơn • ${selectedDates.length} ngày</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="sheet-kpi-card sheet-kpi-mp">
            <div class="sheet-kpi-title"><span>GIAO THÀNH CÔNG</span><i class="bi bi-check2-circle"></i></div>
            <div class="sheet-kpi-val text-success">${sumDelivered.toLocaleString('vi-VN')}</div>
            <div class="sheet-kpi-sub">Tỷ lệ SCR chung: <b>${globalScr}%</b></div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="sheet-kpi-card sheet-kpi-q4">
            <div class="sheet-kpi-title"><span>TỔNG ON-HOLD</span><i class="bi bi-pause-circle"></i></div>
            <div class="sheet-kpi-val" style="color:#b45309;">${sumOh.toLocaleString('vi-VN')}</div>
            <div class="sheet-kpi-sub">${sumAssign > 0 ? ((sumOh / sumAssign) * 100).toFixed(2) : '0.00'}% tổng Assign</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="sheet-kpi-card sheet-kpi-total" onclick="window.switchHistSubTab('UNDER90')">
            <div class="sheet-kpi-title"><span>RIDER DƯỚI 90%</span><i class="bi bi-exclamation-triangle"></i></div>
            <div class="sheet-kpi-val text-danger">${under90List.length}</div>
            <div class="sheet-kpi-sub">COT 1: <b>${stC1.under90}</b> RD | COT 2: <b>${stC2.under90}</b> RD</div>
          </div>
        </div>
      </div>

      <!-- SO SÁNH NHANH HIỆU SUẤT THEO COT -->
      <div class="row g-3 mb-3">
        <div class="col-12 col-md-6">
          <div class="card p-3">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <span class="fw-bold text-dark"><span class="badge badge-cot1 me-2">COT 1</span>Hiệu suất Ca Sáng</span>
              <span class="${parseFloat(stC1.rate) >= 90 ? 'scr-pill-good' : 'scr-pill-bad'} font-monospace">${stC1.rate}%</span>
            </div>
            <div class="d-flex justify-content-between small text-muted mt-1">
              <span>Rider chạy: <b class="text-dark">${stC1.count}</b></span>
              <span>Assign: <b class="text-dark">${stC1.assign.toLocaleString('vi-VN')}</b></span>
              <span>OH: <b class="text-danger">${stC1.oh.toLocaleString('vi-VN')}</b></span>
              <span>Dưới 90%: <b class="text-danger">${stC1.under90} RD</b></span>
            </div>
          </div>
        </div>
        <div class="col-12 col-md-6">
          <div class="card p-3">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <span class="fw-bold text-dark"><span class="badge badge-cot2 me-2">COT 2</span>Hiệu suất Ca Chiều</span>
              <span class="${parseFloat(stC2.rate) >= 90 ? 'scr-pill-good' : 'scr-pill-bad'} font-monospace">${stC2.rate}%</span>
            </div>
            <div class="d-flex justify-content-between small text-muted mt-1">
              <span>Rider chạy: <b class="text-dark">${stC2.count}</b></span>
              <span>Assign: <b class="text-dark">${stC2.assign.toLocaleString('vi-VN')}</b></span>
              <span>OH: <b class="text-danger">${stC2.oh.toLocaleString('vi-VN')}</b></span>
              <span>Dưới 90%: <b class="text-danger">${stC2.under90} RD</b></span>
            </div>
          </div>
        </div>
      </div>

      <!-- LƯỚI TOP RIDER THEO TỪNG QUẬN -->
      <div class="row g-3">${topDistrictCardsHtml}</div>
    `;
  } else {
    // SUB-TAB DƯỚI 90% HOẶC TẤT CẢ (CÓ BỘ LỌC SẮP XẾP NHIỀU / ÍT KHI NHẤN TIÊU ĐỀ CỘT)
    let listToRender = currentHistSubTab === 'UNDER90' ? [...under90List] : [...aggregated];

    if (histTableSort.col) {
      const mul = histTableSort.dir === 'desc' ? -1 : 1;
      listToRender.sort((a, b) => {
        const valA = a[histTableSort.col] ?? -1;
        const valB = b[histTableSort.col] ?? -1;
        if (valA !== valB) return (valA - valB) * mul;
        return b.totalAssign - a.totalAssign;
      });
    } else if (currentHistSubTab === 'ALL') {
      listToRender.sort((a, b) => {
        if ((b.totalAssign > 0) !== (a.totalAssign > 0)) return b.totalAssign > 0 ? 1 : -1;
        return (b.scr || 0) - (a.scr || 0);
      });
    }

    const titleTable = currentHistSubTab === 'UNDER90'
      ? `Danh sách Rider có tỉ lệ giao hàng dưới 90% — ${periodLabel}`
      : `Bảng hiệu suất toàn bộ Rider (${listToRender.length} RD) — ${periodLabel}`;

    const sortColNames = { activeDays: 'Số Ngày', totalAssign: 'Assign', totalOh: 'On-Hold', scr: 'SCR (%)' };
    const sortHintHtml = histTableSort.col
      ? `<span class="badge bg-warning-subtle text-dark border border-warning-subtle me-2" style="font-size:0.72rem;">
           Đang xếp: <b>${sortColNames[histTableSort.col]}</b> (${histTableSort.dir === 'desc' ? 'Nhiều → Ít' : 'Ít → Nhiều'})
         </span>`
      : `<span class="text-muted small d-none d-md-inline me-2" style="font-size:0.72rem;">💡 Nhấn vào cột <b>Assign / On-Hold / SCR</b> để lọc nhiều – ít</span>`;

    let rowsHtml = '';
    if (listToRender.length === 0) {
      rowsHtml = `<tr><td colspan="11" class="text-center py-4 text-muted">Không có Rider nào trong danh sách này.</td></tr>`;
    } else {
      listToRender.forEach((r, idx) => {
        const caBadge = r.cot.includes('2') ? 'badge-cot2' : 'badge-cot1';
        let scrHtml = '<span class="text-muted small">Không chạy</span>';
        let statusHtml = '<span class="badge bg-light text-muted border">—</span>';
        if (r.totalAssign > 0) {
          const scrCls = r.scr >= 95 ? 'scr-pill-good' : (r.scr >= 90 ? 'scr-pill-warn' : 'scr-pill-bad');
          scrHtml = `<span class="${scrCls} font-monospace">${r.scr.toFixed(2)}%</span>`;
          statusHtml = r.scr < 90
            ? '<span class="lvl-pill lvl-high">Dưới 90%</span>'
            : '<span class="lvl-pill lvl-low">Đạt ≥ 90%</span>';
        }
        rowsHtml += `
          <tr style="cursor:pointer;" onclick="window.xemChiTietNgayRiderHist('${r.id}')" title="Nhấn để xem lịch sử từng ngày">
            <td class="text-center text-muted small">${idx + 1}</td>
            <td class="text-center font-monospace fw-bold text-primary">${r.id}</td>
            <td class="text-start fw-bold text-dark">${r.name}</td>
            <td class="text-center"><span class="badge ${caBadge}">${r.cot}</span></td>
            <td class="text-start fw-semibold text-secondary">${r.quan}</td>
            <td class="text-start small text-muted">${r.phuong}</td>
            <td class="text-center font-monospace">${r.activeDays}</td>
            <td class="text-end font-monospace fw-bold">${r.totalAssign.toLocaleString('vi-VN')}</td>
            <td class="text-end font-monospace text-danger fw-bold">${r.totalOh.toLocaleString('vi-VN')}</td>
            <td class="text-end">${scrHtml}</td>
            <td class="text-center">${statusHtml}</td>
          </tr>`;
      });
    }

    wrap.innerHTML = `
      <div class="card overflow-hidden">
        <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span class="fw-bold text-dark" style="font-size:0.88rem;">${titleTable}</span>
          <div class="d-flex align-items-center">
            ${sortHintHtml}
            <span class="badge bg-primary-subtle text-primary fw-bold">${listToRender.length} Rider</span>
          </div>
        </div>
        <div class="table-responsive" style="max-height: 620px;">
          <table class="table table-hover table-sm align-middle mb-0" style="font-size:0.8rem;">
            <thead class="sticky-top">
              <tr>
                <th class="text-center" style="width:42px;">STT</th>
                <th class="text-center" style="width:85px;">Mã ID</th>
                <th class="text-start">Họ và Tên</th>
                <th class="text-center" style="width:75px;">COT</th>
                <th class="text-start" style="width:110px;">Quận</th>
                <th class="text-start">Phường</th>
                <th class="text-center" style="width:85px; cursor:pointer; user-select:none;" onclick="window.toggleSortHistTable('activeDays')" title="Nhấn để xếp nhiều / ít">Số Ngày${taoIconSortHist(histTableSort, 'activeDays')}</th>
                <th class="text-end" style="width:95px; cursor:pointer; user-select:none;" onclick="window.toggleSortHistTable('totalAssign')" title="Nhấn để xếp đơn nhiều / ít">Assign${taoIconSortHist(histTableSort, 'totalAssign')}</th>
                <th class="text-end" style="width:95px; cursor:pointer; user-select:none;" onclick="window.toggleSortHistTable('totalOh')" title="Nhấn để xếp On-Hold nhiều / ít">On-Hold${taoIconSortHist(histTableSort, 'totalOh')}</th>
                <th class="text-end" style="width:105px; cursor:pointer; user-select:none;" onclick="window.toggleSortHistTable('scr')" title="Nhấn để xếp SCR cao / thấp">SCR (%)${taoIconSortHist(histTableSort, 'scr')}</th>
                <th class="text-center" style="width:95px;">Đánh Giá</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>`;
  }
};

window.xemChiTietNgayRiderHist = function(riderId) {
  currentHistModalRiderId = riderId;
  histModalSort = { col: 'date', dir: 'desc' };
  renderBangChiTietNgayRiderModal();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalHistRiderDaily')).show();
};

function renderBangChiTietNgayRiderModal() {
  const list = window._lastHistAggregated || [];
  const rd = list.find(r => String(r.id) === String(currentHistModalRiderId));
  if (!rd) return;

  document.getElementById('titleHistRiderDaily').innerText = `${rd.name} (${rd.id}) — ${rd.cot}`;
  document.getElementById('subHistRiderDaily').innerText = `${rd.quan} • P.${rd.phuong} | Kỳ: ${window._lastHistPeriodLabel || ''} | Tổng Assign: ${rd.totalAssign} • OH: ${rd.totalOh} • SCR: ${rd.scr !== null ? rd.scr.toFixed(2) + '%' : '—'}`;

  const thead = document.querySelector('#modalHistRiderDaily thead');
  if (thead) {
    thead.innerHTML = `
      <tr>
        <th style="cursor:pointer; user-select:none;" onclick="window.toggleSortHistModal('date')" title="Nhấn để xếp ngày mới / cũ">Ngày${taoIconSortHist(histModalSort, 'date')}</th>
        <th class="text-end" style="cursor:pointer; user-select:none;" onclick="window.toggleSortHistModal('assign')" title="Nhấn để xếp đơn nhiều / ít">Assign${taoIconSortHist(histModalSort, 'assign')}</th>
        <th class="text-end" style="cursor:pointer; user-select:none;" onclick="window.toggleSortHistModal('delivered')" title="Nhấn để xếp đã giao nhiều / ít">Đã Giao${taoIconSortHist(histModalSort, 'delivered')}</th>
        <th class="text-end" style="cursor:pointer; user-select:none;" onclick="window.toggleSortHistModal('oh')" title="Nhấn để xếp On-Hold nhiều / ít">On-Hold${taoIconSortHist(histModalSort, 'oh')}</th>
        <th class="text-end pe-3" style="cursor:pointer; user-select:none;" onclick="window.toggleSortHistModal('scr')" title="Nhấn để xếp SCR cao / thấp">SCR (%)${taoIconSortHist(histModalSort, 'scr')}</th>
        <th>Đánh Giá</th>
      </tr>`;
  }

  const tbody = document.getElementById('tbodyHistRiderDaily');
  if (!rd.breakdown || rd.breakdown.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="py-4 text-muted">Không có ngày chạy đơn nào trong kỳ đang chọn.</td></tr>';
    return;
  }

  const mul = histModalSort.dir === 'desc' ? -1 : 1;
  const sortedRows = [...rd.breakdown].sort((a, b) => {
    if (histModalSort.col === 'date') {
      return (parseNgayHistToTimestamp(a.dateStr) - parseNgayHistToTimestamp(b.dateStr)) * mul;
    }
    return ((a[histModalSort.col] || 0) - (b[histModalSort.col] || 0)) * mul;
  });

  tbody.innerHTML = sortedRows.map(b => {
    const thuStr = layThuTuNgayHist(b.dateStr);
    const thuBadgeCls = thuStr === 'Chủ Nhật'
      ? 'bg-warning-subtle text-dark border border-warning-subtle'
      : 'bg-light text-secondary border';
    const scrCls = b.scr >= 95 ? 'scr-pill-good' : (b.scr >= 90 ? 'scr-pill-warn' : 'scr-pill-bad');
    const statusHtml = b.scr < 90 ? '<span class="lvl-pill lvl-high">Dưới 90%</span>' : '<span class="lvl-pill lvl-low">Đạt</span>';

    return `
      <tr>
        <td class="text-nowrap">
          <span class="font-monospace fw-bold text-dark">${b.dateStr}</span>
          ${thuStr ? `<span class="badge ${thuBadgeCls} fw-semibold ms-1" style="font-size:0.7rem;">${thuStr}</span>` : ''}
        </td>
        <td class="text-end font-monospace fw-bold">${b.assign}</td>
        <td class="text-end font-monospace text-success fw-semibold">${b.delivered}</td>
        <td class="text-end font-monospace text-danger fw-semibold">${b.oh}</td>
        <td class="text-end pe-3"><span class="${scrCls} font-monospace">${b.scr.toFixed(2)}%</span></td>
        <td>${statusHtml}</td>
      </tr>`;
  }).join('');
}

window.moModalThemRiderPerf = function() {
if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('performance')) return;
  if (document.getElementById('addPerfId')) document.getElementById('addPerfId').value = '';
  if (document.getElementById('addPerfName')) document.getElementById('addPerfName').value = '';
  if (document.getElementById('addPerfPhuong')) document.getElementById('addPerfPhuong').value = '';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalThemRiderPerf')).show();
};

window.luuThemRiderPerf = async function() {
if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('performance')) return;
  const cot = document.getElementById('addPerfCot')?.value || 'COT 1';
  const id = (document.getElementById('addPerfId')?.value || '').trim();
  const name = (document.getElementById('addPerfName')?.value || '').trim();
  const quan = document.getElementById('addPerfQuan')?.value || 'Quận 2';
  const phuong = (document.getElementById('addPerfPhuong')?.value || '').trim();

  if (!id || !name) {
    alert('Vui lòng nhập đầy đủ Mã ID và Họ Tên Rider!');
    return;
  }

  const btn = document.getElementById('btnSubmitAddRiderPerf');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang lưu...'; }

  try {
    const res = await fetch(`${window.API_BASE}/performance-history/add-rider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cot, id, name, quan, phuong })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      alert('✅ ' + data.message);
      bootstrap.Modal.getInstance(document.getElementById('modalThemRiderPerf'))?.hide();
      await window.loadPerformanceHistoryData(true);
    } else {
      alert('❌ ' + (data.message || 'Lỗi khi thêm Rider!'));
    }
  } catch (e) {
    alert('❌ Lỗi kết nối máy chủ!');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i>Lưu vào Sheet PERFORMANCE'; }
  }
};

// ================= PHẦN B: LOGIC PERFORMANCE TODAY (LIVE) =================
window.toggleCheDoXemPerf = function() {
  isPerfTwoColumnMode = !isPerfTwoColumnMode;
  const col1 = document.getElementById('colPerfCot1');
  const col2 = document.getElementById('colPerfCot2');
  const txt = document.getElementById('txtToggleLayoutPerf');
  if (col1 && col2) {
    col1.className = isPerfTwoColumnMode ? 'col-12 col-xl-6' : 'col-12 mb-2';
    col2.className = isPerfTwoColumnMode ? 'col-12 col-xl-6' : 'col-12';
  }
  if (txt) txt.innerText = isPerfTwoColumnMode ? '2 Bảng Song Song' : '1 Bảng Lớn';
};

window.loadPerformanceData = async function(isManual = false) {
  khoiTaoGiaoDienPerformanceDOM();

  if (currentPerfMainMode === 'HISTORY' && isManual) {
    return window.loadPerformanceHistoryData(true);
  }

  const btn = document.getElementById('btnRefreshPerf');
  const btnDed = document.getElementById('btnRefreshPerfDed');
  if (btn && isManual) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang nạp...';
  }
  if (btnDed && isManual) {
    btnDed.disabled = true;
    btnDed.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang nạp...';
  }

  if (!globalPerformanceData) {
    try {
      const saved = localStorage.getItem('KV2_LAST_VALID_PERF_V2');
      if (saved) {
        globalPerformanceData = JSON.parse(saved);
        window.capNhatGiaoDienPerformance();
      }
    } catch (e) {}
  }

  try {
    const urlPerf = isManual ? `${window.API_BASE}/performance-data?force=1` : `${window.API_BASE}/performance-data`;
    const res = await fetch(urlPerf, { cache: 'no-cache' });
    const data = await res.json();
    if (data && data.success) {
      globalPerformanceData = data;
      if (typeof loadedTabs !== 'undefined') loadedTabs.performance = true;
      try {
        localStorage.setItem('KV2_LAST_VALID_PERF_V2', JSON.stringify(data));
      } catch (e) {}
      window.capNhatGiaoDienPerformance();
      window.taiDuLieuDoiSoatBatThuongPerf(isManual);
    }
  } catch (err) {
    console.error('Lỗi tải Performance:', err);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-arrow-repeat me-1"></i> Cập nhật ngay';
    }
    if (btnDed) {
      btnDed.disabled = false;
      btnDed.innerHTML = '<i class="bi bi-arrow-repeat me-1"></i>Cập nhật';
    }
    if (typeof window.loadThongKeChuaCoPick === 'function') window.loadThongKeChuaCoPick();
  }
};

function capNhatBadgeCanhBaoPerfSidebar(nkDon, tcDon, ohRd, kvDon, anomCount) {
  const setSbBadge = (id, val) => {
    const el = document.getElementById(id);
    if (!el) return;
    const n = Number(val || 0);
    if (n > 0) { el.innerText = String(n); el.classList.remove('d-none'); }
    else { el.innerText = '0'; el.classList.add('d-none'); }
  };
  if (nkDon !== undefined) setSbBadge('sbBadgePerfNk', nkDon);
  if (tcDon !== undefined) setSbBadge('sbBadgePerfTc', tcDon);
  if (ohRd !== undefined) setSbBadge('sbBadgePerfOh', ohRd);
  if (kvDon !== undefined) setSbBadge('sbBadgePerfKv', kvDon);
  if (anomCount !== undefined) setSbBadge('sbBadgePerfAnom', anomCount);
}

window.capNhatGiaoDienPerformance = function() {
  khoiTaoGiaoDienPerformanceDOM();
  if (!globalPerformanceData) return;

  const d = globalPerformanceData;
  const t = d.tongToanTram || { assigned: 0, delivered: 0, delivering: 0, onHold: 0, rate: 0, riderCount: 0, hvCount: 0, banNgoaiKho: 0, quetCheoKV: 0 };
  const c1 = d.tongCaSang || { riderCount: 0, rateStr: '0.0%' };
  const c2 = d.tongCaChieu || { riderCount: 0, rateStr: '0.0%' };
  const cb = d.canhBaoVanHanh || {
    ngoaiKho: { tongDon: t.banNgoaiKho || 0, tongDonCot1: 0, tongDonCot2: 0, soRider: 0, top20List: [], allList: [] },
    treCot: { tongDon: t.treCotCount || 0, tongDonCot1: 0, tongDonCot2: 0, soRider: 0, list: [] },
    khacKhuVuc: { tongDon: t.quetCheoKV || 0, soRider: 0, list: [] },
    onHoldNhieu: { tongDon: t.onHold || 0, soRider: 0, soRatCao: 0, soCao: 0, list: [] }
  };

  const updStr = d.lastUpdate || new Date().toLocaleTimeString('vi-VN');
  const elTime = document.getElementById('perfLastUpdateTime');
  if (elTime) elTime.innerText = updStr;
  const elTimeDed = document.getElementById('perfDedWarnLastUpdate');
  if (elTimeDed) elTimeDed.innerText = updStr;
  const elStale = document.getElementById('perfStaleDateBadge');
  if (elStale) {
    if (d.isStalePrevDayData && d.dataDateDDMM) {
      elStale.innerText = `📅 Dữ liệu ngày ${d.dataDateDDMM} (Chưa có đơn ngày ${d.todayDDMM || ''})`;
      elStale.classList.remove('d-none');
    } else {
      elStale.classList.add('d-none');
    }
  }

  const pct = (val) => t.assigned > 0 ? `${((val / t.assigned) * 100).toFixed(1)}%` : '0.0%';

  if (document.getElementById('perfKpiAssigned')) document.getElementById('perfKpiAssigned').innerText = (t.assigned || 0).toLocaleString('vi-VN');
  if (document.getElementById('perfSubAssigned')) document.getElementById('perfSubAssigned').innerText = `${t.riderCount || 0} RD (C1: ${c1.riderCount || 0} • C2: ${c2.riderCount || 0})`;

  if (document.getElementById('perfKpiDelivered')) document.getElementById('perfKpiDelivered').innerText = (t.delivered || 0).toLocaleString('vi-VN');
  if (document.getElementById('perfSubDelivered')) document.getElementById('perfSubDelivered').innerText = `Đạt ${t.rateStr || '0.0%'} (C1: ${c1.rateStr} • C2: ${c2.rateStr})`;

  if (document.getElementById('perfKpiDelivering')) document.getElementById('perfKpiDelivering').innerText = (t.delivering || 0).toLocaleString('vi-VN');
  if (document.getElementById('perfSubDelivering')) document.getElementById('perfSubDelivering').innerText = `${pct(t.delivering || 0)} tổng đơn`;

  if (document.getElementById('perfKpiOnHold')) document.getElementById('perfKpiOnHold').innerText = (t.onHold || 0).toLocaleString('vi-VN');
  if (document.getElementById('perfSubOnHold')) document.getElementById('perfSubOnHold').innerText = `${pct(t.onHold || 0)} • ${cb.onHoldNhieu?.soRider || 0} RD (${cb.onHoldNhieu?.soRatCao || 0} rất cao)`;

  const nkDon = cb.ngoaiKho?.tongDon ?? (t.banNgoaiKho || 0);
  const tcDon = cb.treCot?.tongDon ?? (t.treCotCount || 0);
  if (document.getElementById('perfKpiNgoaiKho')) document.getElementById('perfKpiNgoaiKho').innerText = nkDon.toLocaleString('vi-VN');
  if (document.getElementById('perfSubNgoaiKho')) {
    const c1Nk = cb.ngoaiKho?.tongDonCot1 || 0;
    const c2Nk = cb.ngoaiKho?.tongDonCot2 || 0;
    const baseTxt = (c1Nk + c2Nk > 0) ? `C1 >13h45: ${c1Nk} • C2 >17h45: ${c2Nk}` : 'C1 >13h45 • C2 >17h45';
    document.getElementById('perfSubNgoaiKho').innerHTML = tcDon > 0
      ? `${baseTxt} • <span class="text-primary fw-bold text-decoration-underline" style="cursor:pointer;" onclick="event.stopPropagation(); window.nhayDenCanhBaoPerf('TRE_COT')" title="Mở tab riêng Quét trễ COT">Trễ COT: ${tcDon}</span>`
      : baseTxt;
  }

  const kvDon = cb.khacKhuVuc?.tongDon ?? (t.quetCheoKV || 0);
  const kvRd = cb.khacKhuVuc?.soRider || 0;
  if (document.getElementById('perfKpiKhacKv')) {
    const elKv = document.getElementById('perfKpiKhacKv');
    elKv.innerText = kvDon.toLocaleString('vi-VN');
    elKv.className = `sheet-kpi-val ${kvDon > 0 ? 'text-danger' : 'text-success'}`;
  }
  if (document.getElementById('perfSubKhacKv')) {
    document.getElementById('perfSubKhacKv').innerText = kvDon > 0 ? `🚨 ${kvRd} Rider ngoài KV2` : '✅ 0 Rider khác KV';
  }
  const cardKv = document.getElementById('cardKpiPerfKhacKv');
  if (cardKv) {
    cardKv.classList.toggle('perf-kpi-warn-red', kvDon > 0);
    cardKv.classList.toggle('perf-kpi-warn-ok', kvDon === 0);
  }

  const elRateSum = document.getElementById('perfRateInlineSummary');
  if (elRateSum) {
    elRateSum.innerHTML = `Hoàn thành: <b class="text-success">${t.rateStr || '0.0%'}</b> (Sáng <b>${c1.rateStr || '0.0%'}</b> • Chiều <b>${c2.rateStr || '0.0%'}</b>)`;
  }

  // Đẩy số badge live trực tiếp lên Sidebar trái (Nhóm Cảnh Báo Quét Live)
  capNhatBadgeCanhBaoPerfSidebar(nkDon, tcDon, cb.onHoldNhieu?.soRider || 0, kvDon, undefined);

  window.renderBangCanhBaoPerfLive();
  window.renderBangPerformanceHaiCa();
};

window.chonTabCanhBaoPerf = function(tabKey) {
  window.switchPerfMainMode(tabKey || 'NGOAI_KHO');
};

window.nhayDenCanhBaoPerf = function(tabKey) {
  window.switchPerfMainMode(tabKey || 'NGOAI_KHO');
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.toggleThuGonCanhBaoPerf = function() {
  isPerfWarnPanelCollapsed = !isPerfWarnPanelCollapsed;
  const body = document.getElementById('perfAlertPanelBody');
  const btn = document.getElementById('btnTogglePerfWarnPanel');
  if (body) body.style.display = isPerfWarnPanelCollapsed ? 'none' : 'block';
  if (btn) btn.innerHTML = isPerfWarnPanelCollapsed
    ? '<i class="bi bi-chevron-down me-1"></i>Mở rộng'
    : '<i class="bi bi-chevron-up me-1"></i>Thu gọn';
};

window.toggleThuGonVungKpiPerf = function() {
  const wrap = document.getElementById('perfKpiCardsRowWrap');
  const btn = document.getElementById('btnTogglePerfKpiBlock');
  if (!wrap) return;
  const hidden = wrap.classList.toggle('d-none');
  if (btn) btn.innerHTML = hidden ? '<i class="bi bi-chevron-down me-1"></i>Mở 6 thẻ KPI' : '<i class="bi bi-chevron-up me-1"></i>Gọn thẻ KPI';
};

window.chonBoLocNgoaiKhoPerf = function(mode) {
  currentPerfWarnNkFilter = mode || 'TOP20';
  window.renderBangCanhBaoPerfLive();
};

window.chonBoLocTreCotPerf = function(mode) {
  currentPerfWarnTcFilter = mode || 'ALL';
  window.renderBangCanhBaoPerfLive();
};

window.chonMucDoOnHoldPerf = function(lvl) {
  currentPerfWarnOhLevel = lvl || 'ALL';
  window.renderBangCanhBaoPerfLive();
};

function escPerfHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBadgeMucDoPerf(mucDo, levelKey) {
  const lbl = escPerfHtml(mucDo || '—');
  if (levelKey === 'RAT_CAO') return `<span class="badge bg-danger text-white fw-bold">${lbl}</span>`;
  if (levelKey === 'CAO') return `<span class="badge bg-warning text-dark border border-danger fw-bold">${lbl}</span>`;
  if (levelKey === 'TRUNG_BINH') return `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning fw-bold">${lbl}</span>`;
  return `<span class="badge bg-info-subtle text-info-emphasis border border-info-subtle fw-semibold">${lbl}</span>`;
}

window.renderBangCanhBaoPerfLive = function() {
  const wrap = document.getElementById('perfAlertPanelBody');
  if (!wrap || !globalPerformanceData) return;

  const cb = globalPerformanceData.canhBaoVanHanh || {};
  const nk = cb.ngoaiKho || { tongDon: 0, tongTop20Don: 0, tongDonCot1: 0, tongDonCot2: 0, soRider: 0, top20List: [], allList: [] };
  const tc = cb.treCot || { tongDon: 0, tongDonCot1: 0, tongDonCot2: 0, soRider: 0, list: [] };
  const kv = cb.khacKhuVuc || { tongDon: 0, soRider: 0, list: [] };
  const oh = cb.onHoldNhieu || { tongDon: 0, soRider: 0, soRatCao: 0, soCao: 0, list: [] };

  if (currentPerfWarnTab === 'TRE_COT') {
    const baseTc = tc.list || [];
    let rows = baseTc;
    if (currentPerfWarnTcFilter === 'COT1') rows = baseTc.filter(r => !(r.ca || '').includes('2'));
    else if (currentPerfWarnTcFilter === 'COT2') rows = baseTc.filter(r => (r.ca || '').includes('2'));

    const mkTcChip = (k, label) => `<button type="button" class="kv2-chip chip-amber ${currentPerfWarnTcFilter === k ? 'is-active' : ''}" style="font-size:11px; padding:3px 10px;" onclick="window.chonBoLocTreCotPerf('${k}')">${label}</button>`;
    let html = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2 px-1">
        <div class="d-flex flex-wrap align-items-center gap-1">
          <span class="badge bg-info-subtle text-primary border border-info-subtle fw-bold py-1 px-2" style="font-size:11px;">
            <i class="bi bi-clock-history me-1"></i>Chỉ xét COT chính: <b>☀️ COT 1 sau 13h30</b> • <b>🌙 COT 2 sau 17h30</b> (sau 13h45 / 17h45 tính đồng thời Trễ COT + Ngoài kho)
          </span>
          ${mkTcChip('ALL', `Tất cả (${baseTc.length} RD)`)}
          ${mkTcChip('COT1', `☀️ Trễ COT 1 (>13h30: ${tc.tongDonCot1 || 0} đơn)`)}
          ${mkTcChip('COT2', `🌙 Trễ COT 2 (>17h30: ${tc.tongDonCot2 || 0} đơn)`)}
        </div>
        <div class="d-flex flex-wrap align-items-center gap-1">
          <button type="button" class="btn btn-xs btn-outline-success bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xuatExcelQuetTreCotPerf('TRE_COT')">
            <i class="bi bi-file-earmark-excel-fill text-success me-1"></i>Xuất Excel Quét Trễ COT
          </button>
          <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ ĐƠN QUÉT TRỄ COT (>13h30 COT 1 / >17h30 COT 2)', 'TRE_COT')">
            <i class="bi bi-list-ul me-1"></i>Xem tất cả ${tc.tongDon || 0} mã đơn trễ COT
          </button>
        </div>
      </div>`;

    if (rows.length === 0) {
      html += `<div class="bg-white rounded-3 border p-4 text-center text-success fw-semibold small">✅ Không có Rider nào quét trễ COT chính (&gt;13h30 COT 1 / &gt;17h30 COT 2) trong mục lọc này.</div>`;
    } else {
      html += `
        <div class="table-responsive bg-white rounded-3 border" style="max-height: calc(100vh - 280px); min-height: 420px;">
          <table class="table table-hover table-sm perf-alert-table align-middle mb-0 text-center">
            <thead class="sticky-top">
              <tr>
                <th style="width:42px;">STT</th>
                <th class="text-start">Rider (ID - Họ và tên)</th>
                <th>Ca / Quận</th>
                <th>Mốc Quét Trễ COT (Ca chính)</th>
                <th>Số đơn</th>
                <th>% Tổng đơn</th>
                <th>Giờ quét muộn</th>
                <th>Mức độ</th>
                <th style="width:92px;">Chi tiết</th>
              </tr>
            </thead>
            <tbody>`;
      rows.forEach((r, idx) => {
        const isCot2 = (r.ca || '').includes('2');
        const caBadge = isCot2 ? 'badge-cot2' : 'badge-cot1';
        const nkKem = Number(r.soDonNgoaiKhoKem || 0);
        const safeT = `${r.id || ''} - ${r.name} (Quét trễ ${isCot2 ? 'COT 2 • >17h30' : 'COT 1 • >13h30'})`.replace(/'/g, "\\'");
        const mocBadge = nkKem > 0
          ? `<span class="badge bg-danger-subtle text-danger border border-danger-subtle fw-bold">${isCot2 ? '🌙 Trễ COT 2 (>17h30)' : '☀️ Trễ COT 1 (>13h30)'} + 🚨 ${nkKem} Ngoài kho</span>`
          : `<span class="badge ${isCot2 ? 'bg-primary-subtle text-primary border border-primary-subtle' : 'bg-warning-subtle text-dark border border-warning'} fw-bold">${isCot2 ? '🌙 Trễ COT 2 (17h30–17h45)' : '☀️ Trễ COT 1 (13h30–13h45)'}</span>`;
        html += `
          <tr style="cursor:pointer;" onclick="window.xemChiTietDonPerformance('${escPerfHtml(r.id)}', '${safeT}', 'TRE_COT')">
            <td class="text-muted fw-semibold">${idx + 1}</td>
            <td class="text-start">
              <div class="fw-bold text-dark">${escPerfHtml(r.name)}</div>
              <div class="text-primary fw-semibold" style="font-size:0.68rem;">${escPerfHtml(r.id)}</div>
            </td>
            <td><span class="badge ${caBadge}" style="font-size:0.66rem;">${escPerfHtml(r.ca)}</span> <span class="small fw-semibold text-secondary ms-1">${escPerfHtml(rutGonTenQuanPerf(r.quanGiao))}</span></td>
            <td>${mocBadge}</td>
            <td><span class="badge ${nkKem > 0 ? 'bg-danger text-white' : 'bg-warning text-dark'} px-2 py-1">${r.soDonTreCot}</span></td>
            <td class="fw-bold text-warning-emphasis">${escPerfHtml(r.tyLeStr || '—')}</td>
            <td class="fw-semibold ${nkKem > 0 ? 'text-danger' : 'text-dark'} font-monospace">${escPerfHtml(r.gioQuetMuonNhat || '—')}</td>
            <td>${renderBadgeMucDoPerf(r.mucDo, r.levelKey)}</td>
            <td><button type="button" class="btn btn-xs btn-outline-primary bg-white py-0 px-2 fw-bold" style="font-size:11px;" onclick="event.stopPropagation(); window.xemChiTietDonPerformance('${escPerfHtml(r.id)}', '${safeT}', 'TRE_COT')">Xem đơn</button></td>
          </tr>`;
      });
      html += `</tbody></table></div>`;
    }
    wrap.innerHTML = html;
    return;
  }

  if (currentPerfWarnTab === 'NGOAI_KHO') {
    const baseAll = (nk.allList && nk.allList.length > 0) ? nk.allList : (nk.top20List || []);
    let rows = [];
    if (currentPerfWarnNkFilter === 'TOP20') rows = (nk.top20List && nk.top20List.length > 0) ? nk.top20List : baseAll.slice(0, 20);
    else if (currentPerfWarnNkFilter === 'COT1') rows = baseAll.filter(r => !(r.ca || '').includes('2'));
    else if (currentPerfWarnNkFilter === 'COT2') rows = baseAll.filter(r => (r.ca || '').includes('2'));
    else rows = baseAll;

    const mkSubChip = (k, label) => `<button type="button" class="kv2-chip chip-amber ${currentPerfWarnNkFilter === k ? 'is-active' : ''}" style="font-size:11px; padding:3px 10px;" onclick="window.chonBoLocNgoaiKhoPerf('${k}')">${label}</button>`;

    let html = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2 px-1">
        <div class="d-flex flex-wrap align-items-center gap-1">
          <span class="badge bg-danger-subtle text-danger border border-danger fw-bold py-1 px-2" style="font-size:11px;">
            <i class="bi bi-clock-fill me-1"></i>Mốc Ngoài kho: <b>COT 1 sau 13h45</b> • <b>COT 2 sau 17h45</b> (đã tách riêng Rider ở kho trễ 13h30–13h45 / 17h30–17h45!)
          </span>
          ${mkSubChip('TOP20', `Top 20 (${(nk.top20List || []).length})`)}
          ${mkSubChip('ALL', `Tất cả (${baseAll.length} RD)`)}
          ${mkSubChip('COT1', `☀️ Ngoài kho COT 1 >13h45 (${nk.tongDonCot1 || 0} đơn)`)}
          ${mkSubChip('COT2', `🌙 Ngoài kho COT 2 >17h45 (${nk.tongDonCot2 || 0} đơn)`)}
        </div>
        <div class="d-flex flex-wrap align-items-center gap-1">
          <button type="button" class="btn btn-xs btn-success fw-bold py-1 px-2 shadow-sm" style="font-size:11px;" onclick="window.chayChotNgoaiKhoSpx && window.chayChotNgoaiKhoSpx()" title="Kiểm tra log LMHub_Delivery_transfer trên SPX cho các đơn quét sau 13h45 (COT1) / sau 17h45 (COT2)">
            <i class="bi bi-shield-check me-1"></i>Chốt Ngoài Kho (&gt;13h45 / &gt;17h45)
          </button>
          <button type="button" class="btn btn-xs btn-outline-success bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xuatExcelQuetTreCotPerf && window.xuatExcelQuetTreCotPerf('ALL')" title="Xuất file Excel tách rõ 2 nhóm: Quét ngoài kho (>13h45/>17h45) &amp; Quét trễ COT (13h30–13h45 / 17h30–17h45)">
            <i class="bi bi-file-earmark-excel-fill text-success me-1"></i>Xuất Excel Ngoài Kho &amp; Trễ COT
          </button>
          <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.moModalXuLyIssueRider && window.moModalXuLyIssueRider('Quét ngoài kho')">
            <i class="bi bi-clipboard2-pulse-fill text-danger me-1"></i>Note Issue RD
          </button>
          <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ ĐƠN QUÉT NGOÀI KHO (>13h45 / >17h45)', 'NGOAI_KHO')">
            <i class="bi bi-list-ul me-1"></i>Xem tất cả ${nk.tongDon || 0} mã đơn ngoài kho
          </button>
        </div>
      </div>`;

    if (rows.length === 0) {
      html += `<div class="bg-white rounded-3 border p-4 text-center text-success fw-semibold small">✅ Không có Rider nào quét ngoài kho (&gt;13h45 COT1 / &gt;17h45 COT2) trong mục lọc này.</div>`;
    } else {
      html += `
        <div class="table-responsive bg-white rounded-3 border" style="max-height: calc(100vh - 280px); min-height: 420px;">
          <table class="table table-hover table-sm perf-alert-table align-middle mb-0 text-center">
            <thead class="sticky-top">
              <tr>
                <th style="width:42px;">STT</th>
                <th class="text-start">Rider (ID - Họ và tên)</th>
                <th>Ca / Quận</th>
                <th>Trạng thái Ngoài kho (&gt;13h45 / &gt;17h45)</th>
                <th>Số đơn</th>
                <th>% Tổng đơn</th>
                <th>Giờ quét muộn</th>
                <th>Mức độ</th>
                <th style="width:92px;">Chi tiết</th>
              </tr>
            </thead>
            <tbody>`;
      const openNkIssuesMap = {};
      ((window._kv2IssueRiderData && window._kv2IssueRiderData.items) || []).forEach(it => {
        if (it.loaiIssue === 'Quét ngoài kho' && it.status !== 'Bỏ qua / Hợp lệ') {
          openNkIssuesMap[String(it.riderId || '').trim()] = it;
        }
      });
      rows.forEach((r, idx) => {
        const isCot2 = (r.ca || '').includes('2');
        const caBadge = isCot2 ? 'badge-cot2' : 'badge-cot1';
        const isConfirmedSpx = Boolean(r.id && openNkIssuesMap[String(r.id).trim()]);
        const typeBadgeHtml = isConfirmedSpx
          ? `<span class="badge bg-danger text-white fw-bold" title="Đã đối soát SPX: KHÔNG có log LMHub_Delivery_transfer">🚨 Ngoài kho (Chốt SPX)</span>`
          : (isCot2
            ? `<span class="badge bg-danger-subtle text-danger border border-danger fw-bold" title="Quét sau 17h45 — cần đối soát log LMHub_Delivery_transfer">🌙 Nghi ngoài kho COT 2 (&gt;17h45)</span>`
            : `<span class="badge bg-danger-subtle text-danger border border-danger fw-bold" title="Quét sau 13h45 — cần đối soát log LMHub_Delivery_transfer">☀️ Nghi ngoài kho COT 1 (&gt;13h45)</span>`);
        const safeT = `${r.id || ''} - ${r.name} (${isConfirmedSpx ? 'Quét ngoài kho' : (isCot2 ? 'Ngoài kho COT 2 >17h45' : 'Ngoài kho COT 1 >13h45')})`.replace(/'/g, "\\'");
        const canClick = Boolean(r.id);
        html += `
          <tr ${canClick ? `style="cursor:pointer;" onclick="window.xemChiTietDonPerformance('${escPerfHtml(r.id)}', '${safeT}', 'NGOAI_KHO')"` : ''}>
            <td class="text-muted fw-semibold">${r.stt || (idx + 1)}</td>
            <td class="text-start">
              <div class="fw-bold text-dark" style="line-height:1.45;">${escPerfHtml(r.name)}</div>
              ${r.id ? `<div class="text-primary fw-semibold" style="font-size:0.68rem;">${escPerfHtml(r.id)}</div>` : ''}
            </td>
            <td>
              ${r.ca ? `<span class="badge ${caBadge}" style="font-size:0.66rem;">${escPerfHtml(r.ca)}</span>` : ''}
              <span class="small fw-semibold text-secondary ms-1">${escPerfHtml(rutGonTenQuanPerf(r.quanGiao))}</span>
            </td>
            <td>${typeBadgeHtml}</td>
            <td><span class="badge ${isConfirmedSpx ? 'bg-danger' : 'bg-warning text-dark'} fs-6 px-2 py-1" style="font-size:0.78rem !important;">${r.soDonNgoaiKho}</span></td>
            <td class="fw-bold text-danger">${escPerfHtml(r.tyLeStr || '—')}</td>
            <td class="fw-semibold ${r.gioQuetMuonNhat ? 'text-danger' : 'text-muted'}">${escPerfHtml(r.gioQuetMuonNhat || '—')}</td>
            <td>${renderBadgeMucDoPerf(r.mucDo, r.levelKey)}</td>
            <td>
              ${canClick
                ? `<button type="button" class="btn btn-xs btn-outline-primary bg-white py-0 px-2 fw-bold" style="font-size:11px;" onclick="event.stopPropagation(); window.xemChiTietDonPerformance('${escPerfHtml(r.id)}', '${safeT}', 'NGOAI_KHO')">Xem đơn</button>`
                : '<span class="text-muted small">—</span>'}
            </td>
          </tr>`;
      });
      html += `</tbody></table></div>`;
    }
    wrap.innerHTML = html;
    return;
  }

  if (currentPerfWarnTab === 'KHAC_KV') {
    const rows = kv.list || [];
    if (rows.length === 0) {
      wrap.innerHTML = `
        <div class="bg-white rounded-3 border border-success-subtle p-3 d-flex align-items-center justify-content-between flex-wrap gap-2">
          <div class="text-success fw-bold small">
            <i class="bi bi-shield-check fs-5 me-2 align-middle"></i>
            An toàn! Không phát hiện Rider khu vực khác (ngoài TỔNG QUAN RD KV2) quét chéo hàng hôm nay (0 đơn • 0 Rider).
          </div>
          <span class="badge bg-success-subtle text-success border border-success-subtle">Đối soát chuẩn KV2</span>
        </div>`;
      return;
    }

    let html = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2 px-1">
        <div class="small fw-bold text-danger">
          <i class="bi bi-exclamation-triangle-fill me-1"></i>Phát hiện ${rows.length} Rider ngoài danh sách TỔNG QUAN RD KV2 quét tổng ${kv.tongDon || 0} đơn:
        </div>
        <button type="button" class="btn btn-xs btn-danger fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ ĐƠN RIDER KHÁC KHU VỰC QUÉT', 'CROSS_AREA')">
          <i class="bi bi-search me-1"></i>Xem toàn bộ mã đơn quét chéo
        </button>
      </div>
      <div class="table-responsive bg-white rounded-3 border border-danger-subtle" style="max-height: calc(100vh - 280px); min-height: 400px;">
        <table class="table table-hover table-sm perf-alert-table align-middle mb-0 text-center">
          <thead class="sticky-top">
            <tr>
              <th style="width:48px;">STT</th>
              <th class="text-start">Họ và tên Rider (Khác KV)</th>
              <th>Mã Rider</th>
              <th>Số đơn quét</th>
              <th>Trạng thái đối soát</th>
              <th style="width:100px;">Chi tiết</th>
            </tr>
          </thead>
          <tbody>`;
    rows.forEach((r, idx) => {
      const safeT = `${r.id} - ${r.name} (Rider khác KV2)`.replace(/'/g, "\\'");
      html += `
        <tr style="cursor:pointer;" onclick="window.xemChiTietDonPerformance('${escPerfHtml(r.id)}', '${safeT}', 'CROSS_AREA')">
          <td class="text-muted fw-semibold">${r.stt || (idx + 1)}</td>
          <td class="text-start fw-bold text-danger">${escPerfHtml(r.name)}</td>
          <td class="fw-bold text-dark">${escPerfHtml(r.id)}</td>
          <td><span class="badge bg-danger px-2">${r.soDonQuet}</span></td>
          <td><span class="badge bg-danger-subtle text-danger border border-danger-subtle">${escPerfHtml(r.trangThai || 'Ngoài KV2')}</span></td>
          <td><button type="button" class="btn btn-xs btn-outline-danger py-0 px-2 fw-bold" style="font-size:11px;">Xem đơn</button></td>
        </tr>`;
    });
    html += `</tbody></table></div>`;
    wrap.innerHTML = html;
    return;
  }

  if (currentPerfWarnTab === 'ANOMALIES') {
    const anom = globalOpsAnomaliesData;
    if (!anom) {
      wrap.innerHTML = '<div class="bg-white rounded-3 border p-3 text-center text-muted small"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang đối soát chéo Lịch OFF hôm nay, Backup đã xếp &amp; Performance Live...</div>';
      return;
    }
    const offScan = anom.offButScanned || [];
    const bkNoScan = anom.bkAssignedNoScan || [];
    const bkWrong = (anom.bkWrongRouteAlerts || []).filter(b => {
      if (typeof window.kv2FteDistrictScope?.matchesDistrict !== 'function' || !window.kv2FteDistrictScope.isScopeActive()) return true;
      return (b.quanList || []).length === 0 || (b.quanList || []).some(q => window.kv2FteDistrictScope.matchesDistrict(q));
    });
    const gwLabel = anom.goldenWindow === 'COT2'
      ? '<span class="badge bg-danger">⏰ Đang trong khung giờ vàng COT 2 (sau 17h35)</span>'
      : (anom.goldenWindow === 'COT1'
          ? '<span class="badge bg-warning text-dark">⏰ Đang trong khung giờ vàng COT 1 (sau 13h35)</span>'
          : (anom.goldenWindow === 'HISTORY'
              ? `<span class="badge bg-info text-dark">📅 Đang đối soát ngày cũ: ${escPerfHtml(anom.targetDDMM || '')}</span>`
              : `<span class="badge bg-light text-dark border">🕒 Giờ VN: ${escPerfHtml(anom.nowVNTime || '--:--')} • Tự động nhắc 13h35 &amp; 17h35</span>`));

    const mismatchBannerHtml = anom.isPerfDateMismatch ? `
      <div class="alert alert-info border-primary py-2 px-3 mb-2 d-flex flex-wrap justify-content-between align-items-center gap-2 shadow-sm" style="border-radius:11px; font-size:12px;">
        <div class="text-dark">
          <i class="bi bi-shield-fill-check text-primary me-1"></i>
          <b>Đã chặn báo oan lệch ngày:</b> ${escPerfHtml(anom.mismatchMessage || `Dữ liệu Performance trên Sheet đang là ngày ${anom.perfDataDateDDMM}, chưa có đơn quét ngày ${anom.targetDDMM}.`)}
        </div>
        <button type="button" class="btn btn-sm btn-primary fw-bold py-1 px-3 flex-shrink-0" onclick="window.chonNgayDoiSoatBatThuongPerf('${escPerfHtml(anom.perfDataDateDDMM || '')}')">
          <i class="bi bi-calendar-check me-1"></i>Đối soát đúng ngày ${escPerfHtml(anom.perfDataDateDDMM || '')} →
        </button>
      </div>` : '';

    let bkWrongBoxHtml = '';
    if (bkWrong.length > 0) {
      bkWrongBoxHtml = `
        <div class="bg-white rounded-3 border border-2 border-danger overflow-hidden mb-2 shadow-sm">
          <div class="px-3 py-2 bg-danger text-white fw-bold small d-flex justify-content-between align-items-center">
            <span>🚨 CẢNH BÁO NÓNG: RIDER BACKUP QUÉT SAI TUYẾN TRÊN 85% — NGÀY QUÉT ${escPerfHtml(anom.targetDDMM || anom.todayDDMM || '')}</span>
            <span class="badge bg-warning text-dark">${bkWrong.length} BK</span>
          </div>
          <div class="table-responsive" style="max-height:260px;">
            <table class="table table-sm table-hover perf-alert-table align-middle mb-0 text-center">
              <thead class="table-dark sticky-top">
                <tr>
                  <th class="text-start">Backup (ID • Ca)</th>
                  <th class="text-start">Tuyến được xếp (${escPerfHtml(anom.targetDDMM || '')})</th>
                  <th class="text-start">Khu vực quét thực tế (${escPerfHtml(anom.targetDDMM || '')})</th>
                  <th>Tỷ lệ sai tuyến</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${bkWrong.map(b => {
                  const safeT = `${b.id} - ${b.name} (BK quét sai tuyến ${b.wrongPct}% ngày ${b.scanDateDDMM || anom.targetDDMM || ''})`.replace(/'/g, "\\'");
                  return `<tr class="table-danger">
                    <td class="text-start"><div class="fw-bold text-danger">${escPerfHtml(b.name)}</div><div class="text-dark font-monospace" style="font-size:0.68rem;">${escPerfHtml(b.id)} • ${escPerfHtml(b.ca)}</div></td>
                    <td class="text-start small fw-bold text-primary">${escPerfHtml((b.assignedRoutes || []).join(', ') || '—')}</td>
                    <td class="text-start small text-danger fw-semibold">${escPerfHtml(b.actualAreasSummary || '—')}</td>
                    <td><span class="badge bg-danger fs-6">${b.wrongPct}%</span><div class="small text-muted">${b.wrongCount}/${b.totalScanned} đơn</div></td>
                    <td>
                      <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold py-0 px-2" style="font-size:10.5px;" onclick="window.xemChiTietDonPerformance('${escPerfHtml(b.id)}', '${safeT}', 'ALL')">Xem đơn</button>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    }

    let html = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2 p-2 bg-white rounded-3 border shadow-sm">
        <div class="d-flex flex-wrap align-items-center gap-2">
          <span class="small fw-bold text-primary"><i class="bi bi-calendar3 me-1"></i>Ngày đối soát:</span>
          <div class="btn-group btn-group-sm">
            <button type="button" class="btn ${anom.isViewingToday ? 'btn-primary' : 'btn-outline-primary bg-white'} fw-bold py-0 px-2" style="font-size:11.5px;" onclick="window.chonNgayDoiSoatBatThuongPerf('TODAY')">Hôm nay (${escPerfHtml(anom.realTodayDDMM || anom.todayDDMM || '')})</button>
            <button type="button" class="btn ${!anom.isViewingToday ? 'btn-primary' : 'btn-outline-primary bg-white'} fw-bold py-0 px-2" style="font-size:11.5px;" onclick="window.chonNgayDoiSoatBatThuongPerf('YESTERDAY')">Hôm qua</button>
          </div>
          <input type="date" id="inpAnomFilterDate" value="${escPerfHtml(anom.targetIso || '')}" class="form-control form-control-sm fw-bold" style="width:142px; font-size:11.5px;" onchange="window.chonNgayDoiSoatBatThuongPerf(this.value)" title="Chọn bất kỳ ngày nào để đối soát chéo Lịch OFF &amp; Backup">
          ${gwLabel}
          ${anom.perfDataDateDDMM ? `<span class="badge bg-secondary-subtle text-dark border" style="font-size:10.5px;">Data đơn trên Sheet: <b>${escPerfHtml(anom.perfDataDateDDMM)}</b></span>` : ''}
        </div>
        <div class="d-flex flex-wrap align-items-center gap-1">
          <span class="badge bg-success-subtle text-success border border-success-subtle py-1 px-2" style="font-size:10.5px;" title="Hệ thống tự động lưu báo cáo Đối soát OFF/BK hằng ngày vào tab DOI_SOAT_OFF_BK (Sheet Báo Cáo)">
            <i class="bi bi-clock-history me-1"></i>Auto lưu: <b>14h00 • 18h30 • 22h45</b>
          </span>
          <button type="button" class="btn btn-xs btn-success fw-bold py-1 px-2" style="font-size:11px;" id="btnSaveDoiSoatNgayNay" onclick="window.luuBaoCaoDoiSoatOffBkNgay()" title="Lưu báo cáo Đối soát OFF / BK của ngày đang chọn lên tab DOI_SOAT_OFF_BK &amp; Kho Vi Phạm">
            <i class="bi bi-cloud-arrow-up-fill me-1"></i>Lưu Báo Cáo (${escPerfHtml(anom.targetDDMM || anom.todayDDMM || '')})
          </button>
          <button type="button" class="btn btn-xs btn-outline-success bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xuatExcelDoiSoatOffBkHienTai()" title="Tải file Excel (.csv) báo cáo Đối soát ngày đang xem">
            <i class="bi bi-file-earmark-spreadsheet-fill text-success me-1"></i>Xuất Excel
          </button>
          <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.taiDuLieuDoiSoatBatThuongPerf(true, currentOpsAnomDateParam)">
            <i class="bi bi-arrow-repeat me-1"></i>Đối soát lại
          </button>
        </div>
      </div>
      ${mismatchBannerHtml}
      ${bkWrongBoxHtml}
      <div class="row g-2">
        <div class="col-12 col-lg-6">
          <div class="bg-white rounded-3 border ${offScan.length > 0 ? 'border-danger' : 'border-success-subtle'} overflow-hidden h-100">
            <div class="px-2 py-2 ${offScan.length > 0 ? 'bg-danger-subtle text-danger' : 'bg-success-subtle text-success'} fw-bold small d-flex justify-content-between align-items-center">
              <span>🚫 Rider có lịch OFF hôm nay nhưng VẪN QUÉT HÀNG</span>
              <span class="badge ${offScan.length > 0 ? 'bg-danger' : 'bg-success'}">${offScan.length} RD</span>
            </div>`;
    if (offScan.length === 0) {
      html += `<div class="p-3 text-center text-success small fw-semibold">✅ Khớp sạch! Không có Rider nghỉ OFF nào phát sinh quét hàng hôm nay.</div>`;
    } else {
      html += `<div class="table-responsive" style="max-height: calc(100vh - 340px); min-height: 320px;"><table class="table table-sm table-hover perf-alert-table align-middle mb-0 text-center">
        <thead class="sticky-top"><tr><th class="text-start">Rider (ID)</th><th>Lịch OFF</th><th>Quét</th><th>OH</th></tr></thead><tbody>`;
      offScan.forEach(r => {
        const safeT = `${r.id} - ${r.name} (OFF nhưng vẫn quét)`.replace(/'/g, "\\'");
        html += `<tr style="cursor:pointer;" onclick="window.xemChiTietDonPerformance('${escPerfHtml(r.id)}', '${safeT}', 'ALL')">
          <td class="text-start"><div class="fw-bold text-dark">${escPerfHtml(r.name)}</div><div class="text-primary" style="font-size:0.68rem;">${escPerfHtml(r.id)} • ${escPerfHtml(r.ca)}</div></td>
          <td><span class="badge bg-warning text-dark">${escPerfHtml(r.offType)}</span></td>
          <td><span class="badge bg-danger">${r.assigned} đơn</span></td>
          <td class="fw-bold text-danger">${r.onHold}</td>
        </tr>`;
      });
      html += `</tbody></table></div>`;
    }
    html += `</div></div>
        <div class="col-12 col-lg-6">
          <div class="bg-white rounded-3 border ${bkNoScan.some(x => x.isPastThreshold) ? 'border-warning border-2' : 'border-secondary-subtle'} overflow-hidden h-100">
            <div class="px-2 py-2 ${bkNoScan.length > 0 ? 'bg-warning-subtle text-dark' : 'bg-success-subtle text-success'} fw-bold small d-flex justify-content-between align-items-center">
              <span>🛡️ Backup ĐÃ XẾP TUYẾN hôm nay nhưng CHƯA QUÉT ĐƠN (0 đơn)</span>
              <span class="badge ${bkNoScan.length > 0 ? 'bg-warning text-dark' : 'bg-success'}">${bkNoScan.length} BK</span>
            </div>`;
    if (bkNoScan.length === 0) {
      html += `<div class="p-3 text-center text-success small fw-semibold">✅ Toàn bộ Backup đã xếp tuyến hôm nay đều đã quét đơn bình thường!</div>`;
    } else {
      html += `<div class="table-responsive" style="max-height: calc(100vh - 340px); min-height: 320px;"><table class="table table-sm table-hover perf-alert-table align-middle mb-0 text-center">
        <thead class="sticky-top"><tr><th class="text-start">Backup (ID)</th><th class="text-start">Tuyến được xếp</th><th>Trạng thái</th></tr></thead><tbody>`;
      bkNoScan.forEach(b => {
        html += `<tr class="${b.isPastThreshold ? 'table-danger' : ''}">
          <td class="text-start"><div class="fw-bold text-dark">${escPerfHtml(b.name)}</div><div class="text-primary" style="font-size:0.68rem;">${escPerfHtml(b.id)} • ${escPerfHtml(b.ca)}</div></td>
          <td class="text-start small fw-semibold text-secondary">${escPerfHtml((b.routes || []).join(', ') || '—')}</td>
          <td>${b.isPastThreshold ? `<span class="badge bg-danger">🚨 Quá giờ (${escPerfHtml(b.thresholdLabel)})</span>` : `<span class="badge bg-secondary-subtle text-dark">⏳ Chờ quét</span>`}</td>
        </tr>`;
      });
      html += `</tbody></table></div>`;
    }
    html += `</div></div></div>
      <!-- KHO BÁO CÁO ĐỐI SOÁT OFF / BK ĐÃ LƯU HẰNG NGÀY (TAB DOI_SOAT_OFF_BK) -->
      <div class="card border-0 shadow-sm mt-3 overflow-hidden" id="boxLichSuBaoCaoDoiSoatOffBk">
        <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2 border-bottom">
          <div class="d-flex flex-wrap align-items-center gap-2">
            <span class="badge bg-primary py-1 px-2"><i class="bi bi-archive-fill me-1"></i>KHO BÁO CÁO ĐỐI SOÁT HẰNG NGÀY (TAB DOI_SOAT_OFF_BK)</span>
            <span id="badgeAnomHistStats" class="small text-muted fw-semibold">Tự động lưu mỗi ngày lúc 14h00 • 18h30 • 22h45</span>
          </div>
          <div class="d-flex flex-wrap align-items-center gap-1">
            <button type="button" class="btn btn-xs btn-outline-success bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xuatExcelKhoBaoCaoDoiSoat()">
              <i class="bi bi-file-earmark-excel-fill text-success me-1"></i>Xuất Excel Kho
            </button>
            <button type="button" class="btn btn-xs btn-dark fw-bold py-1 px-2" style="font-size:11px;" onclick="window.copyKhoBaoCaoDoiSoatZalo()">
              <i class="bi bi-clipboard-check me-1"></i>Copy Báo Cáo Zalo
            </button>
            <a id="linkOpenSheetDoiSoatTab" href="https://docs.google.com/spreadsheets/d/1BCDLa-tnO2iFsaJXv5K5J63djVWPr89yPcLBQQjEP4Y/edit#gid=0" target="_blank" rel="noopener" class="btn btn-xs btn-outline-primary bg-white fw-bold py-1 px-2 text-decoration-none" style="font-size:11px;">
              <i class="bi bi-box-arrow-up-right me-1"></i>Mở Sheet Lưu
            </a>
            <button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.taiLichSuBaoCaoDoiSoatOffBk(true)">
              <i class="bi bi-arrow-repeat"></i>
            </button>
          </div>
        </div>
        <div class="card-body p-2 bg-light">
          <div class="d-flex flex-wrap align-items-center gap-1 mb-2">
            <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:11px;" onclick="window.chonNhanhNgayKhoDoiSoat('TODAY')">Hôm nay</button>
            <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:11px;" onclick="window.chonNhanhNgayKhoDoiSoat('YESTERDAY')">Hôm qua</button>
            <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:11px;" onclick="window.chonNhanhNgayKhoDoiSoat('LAST7')">7 ngày</button>
            <button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold py-0 px-2" style="font-size:11px;" onclick="window.chonNhanhNgayKhoDoiSoat('ALL')">Tất cả</button>
            <input type="date" id="inpAnomHistFrom" class="form-control form-control-sm" style="width:132px; font-size:11px;" onchange="window.renderBangKhoBaoCaoDoiSoat()" title="Từ ngày">
            <input type="date" id="inpAnomHistTo" class="form-control form-control-sm" style="width:132px; font-size:11px;" onchange="window.renderBangKhoBaoCaoDoiSoat()" title="Đến ngày">
            <select id="selAnomHistLoai" class="form-select form-select-sm fw-semibold" style="width:168px; font-size:11px;" onchange="window.renderBangKhoBaoCaoDoiSoat()">
              <option value="ALL">Tất cả phân loại</option>
              <option value="BK sai tuyến >85%">🚨 BK sai tuyến &gt;85%</option>
              <option value="OFF sai lịch">🚫 OFF sai lịch</option>
              <option value="BK chưa quét">🛡️ BK chưa quét</option>
            </select>
            <input type="text" id="txtSearchAnomHist" class="form-control form-control-sm" style="width:190px; font-size:11px;" placeholder="Tìm tên, ID, tuyến, mã đơn..." oninput="window.renderBangKhoBaoCaoDoiSoat()">
          </div>
          <div class="table-responsive bg-white rounded border" style="max-height: 360px;">
            <table class="table table-sm table-hover align-middle text-center mb-0" style="font-size:0.75rem;">
              <thead class="table-dark sticky-top">
                <tr>
                  <th style="width:36px;">#</th>
                  <th>Ngày</th>
                  <th>Phân loại</th>
                  <th class="text-start">Rider / BK</th>
                  <th>Ca</th>
                  <th class="text-start">Tuyến xếp / Quận</th>
                  <th class="text-start">Khu vực quét / Chi tiết</th>
                  <th>SL / Tổng</th>
                  <th>Tỷ lệ / OH</th>
                  <th>Nguồn chốt</th>
                </tr>
              </thead>
              <tbody id="tbodyKhoBaoCaoDoiSoat">
                <tr><td colspan="10" class="py-3 text-muted">Đang tải kho báo cáo Đối soát hằng ngày...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>`;
    wrap.innerHTML = html;
    if (typeof window.taiLichSuBaoCaoDoiSoatOffBk === 'function') {
      window.taiLichSuBaoCaoDoiSoatOffBk(false);
    }
    return;
  }

  // TAB 3: TỔNG ĐƠN ON-HOLD NHIỀU CỦA RIDER
  const allOh = oh.list || [];
  const kwOh = (document.getElementById('txtSearchPerfWarnOh')?.value || '').trim().toLowerCase();
  const filteredOh = allOh.filter(r => {
    const matchLvl = currentPerfWarnOhLevel === 'ALL' || r.levelKey === currentPerfWarnOhLevel;
    const matchKw = !kwOh || `${r.id} ${r.name} ${r.quanGiao} ${r.ca}`.toLowerCase().includes(kwOh);
    return matchLvl && matchKw;
  });

  const cntRC = allOh.filter(x => x.levelKey === 'RAT_CAO').length;
  const cntCao = allOh.filter(x => x.levelKey === 'CAO').length;
  const cntTB = allOh.filter(x => x.levelKey === 'TRUNG_BINH').length;
  const cntThap = allOh.filter(x => x.levelKey === 'THAP').length;
  const mkOhChip = (k, lbl, tone) => `<button type="button" class="kv2-chip ${tone} ${currentPerfWarnOhLevel === k ? 'is-active' : ''}" style="font-size:11px; padding:3px 10px;" onclick="window.chonMucDoOnHoldPerf('${k}')">${lbl}</button>`;

  let html = `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2 px-1">
      <div class="d-flex flex-wrap align-items-center gap-1">
        ${mkOhChip('ALL', `Tất cả (${allOh.length} RD)`, '')}
        ${mkOhChip('RAT_CAO', `🚨 Rất cao (${cntRC})`, 'chip-red')}
        ${mkOhChip('CAO', `⚠️ Cao (${cntCao})`, 'chip-amber')}
        ${mkOhChip('TRUNG_BINH', `🟡 Trung bình (${cntTB})`, 'chip-amber')}
        ${mkOhChip('THAP', `ℹ️ Thấp (${cntThap})`, 'chip-blue')}
      </div>
      <div class="d-flex align-items-center gap-2">
        <input type="text" id="txtSearchPerfWarnOh" value="${escPerfHtml(kwOh)}" class="form-control form-control-sm" style="width:190px; font-size:11.5px;" placeholder="Tìm tên, ID, quận..." oninput="window.renderBangCanhBaoPerfLive()">
        <span class="badge bg-danger text-white py-1 px-2">Tổng ${oh.tongDon || 0} đơn OH</span>
      </div>
    </div>`;

  if (filteredOh.length === 0) {
    html += `<div class="bg-white rounded-3 border p-4 text-center text-muted small">Không có Rider nào khớp điều kiện lọc On-Hold.</div>`;
  } else {
    html += `
      <div class="table-responsive bg-white rounded-3 border" style="max-height: calc(100vh - 280px); min-height: 420px;">
        <table class="table table-hover table-sm perf-alert-table align-middle mb-0 text-center">
          <thead class="sticky-top">
            <tr>
              <th style="width:44px;">STT</th>
              <th class="text-start">Rider (ID - Họ và tên)</th>
              <th>Ca / Quận</th>
              <th>Số đơn On-Hold</th>
              <th>Tổng đơn</th>
              <th>% Đạt</th>
              <th>Mức độ cảnh báo</th>
            </tr>
          </thead>
          <tbody>`;
    filteredOh.forEach((r, idx) => {
      const caBadge = (r.ca || '').includes('2') ? 'badge-cot2' : 'badge-cot1';
      const safeT = `${r.id} - ${r.name} (On-Hold: ${r.onHold} đơn)`.replace(/'/g, "\\'");
      html += `
        <tr style="cursor:pointer;" onclick="window.xemChiTietDonPerformance('${escPerfHtml(r.id)}', '${safeT}', 'ON_HOLD')">
          <td class="text-muted fw-semibold">${r.stt || (idx + 1)}</td>
          <td class="text-start">
            <div class="fw-bold text-dark" style="line-height:1.45;">${escPerfHtml(r.name)}</div>
            <div class="text-primary fw-semibold" style="font-size:0.68rem;">${escPerfHtml(r.id)}</div>
          </td>
          <td>
            ${r.ca && r.ca !== '—' ? `<span class="badge ${caBadge}" style="font-size:0.66rem;">${escPerfHtml(r.ca)}</span>` : ''}
            <span class="small fw-semibold text-secondary ms-1">${escPerfHtml(rutGonTenQuanPerf(r.quanGiao))}</span>
          </td>
          <td><span class="badge bg-danger text-white px-2 py-1" style="font-size:0.78rem;">${r.onHold}</span></td>
          <td class="fw-semibold text-dark">${r.assigned || '—'}</td>
          <td class="fw-bold ${r.rate >= 90 ? 'text-success' : (r.rate >= 75 ? 'text-warning-emphasis' : 'text-danger')}">${escPerfHtml(r.rateStr || '—')}</td>
          <td>${renderBadgeMucDoPerf(r.mucDo, r.levelKey)}</td>
        </tr>`;
    });
    html += `</tbody></table></div>`;
  }
  wrap.innerHTML = html;
};

// ===== Ý TƯỞNG 1: NÚT 1 CHẠM COPY DANH SÁCH NHẮC NHỞ CHUẨN FORMAT ZALO =====
function saoChepTextAnToanPerf(text, successMsg) {
  const showOk = () => {
    if (typeof kv2Notify === 'function') kv2Notify(successMsg, 'success');
    else alert(successMsg);
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(showOk).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showOk(); } catch (e) {}
      document.body.removeChild(ta);
    });
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showOk(); } catch (e) {}
    document.body.removeChild(ta);
  }
}

window.copyCanhBaoPerfZalo = function(tabOverride) {
  const tab = tabOverride || currentPerfWarnTab || 'NGOAI_KHO';
  const todayStr = new Date().toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const cb = globalPerformanceData?.canhBaoVanHanh || {};

  if (tab === 'TRE_COT') {
    const tc = cb.treCot || {};
    const baseAll = tc.list || [];
    let list = currentPerfWarnTcFilter === 'COT1' ? baseAll.filter(r => !(r.ca || '').includes('2'))
      : (currentPerfWarnTcFilter === 'COT2' ? baseAll.filter(r => (r.ca || '').includes('2')) : baseAll);
    if (list.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify('Không có Rider quét trễ COT để sao chép!', 'info') : null);
    const lines = [
      `⏰ NHẮC NHỞ QUÉT TRỄ COT — Ở LẠI KHO TRỄ (${todayStr})`,
      `📌 Mốc giờ: COT 1 từ 13h30–13h45 • COT 2 từ 17h30–17h45 | Tổng toàn KV2: ${tc.tongDon || 0} đơn`,
      ...list.slice(0, 30).map((r, i) => `${i + 1}. ${r.name}${r.id ? ` (${r.id})` : ''} — ${r.ca || ''} ${rutGonTenQuanPerf(r.quanGiao)}: ${r.soDonTreCot} đơn (${r.tyLeStr || '—'})${r.gioQuetMuonNhat ? ` • Muộn nhất ${r.gioQuetMuonNhat}` : ''}`),
      `👉 Anh/em tranh thủ quét & xuất kho đúng giờ COT giúp Điều Phối KV2 nhé!`
    ];
    return saoChepTextAnToanPerf(lines.join('\n'), `✅ Đã sao chép danh sách ${Math.min(list.length, 30)} Rider Quét Trễ COT — Dán thẳng vào Zalo (Ctrl+V)!`);
  }

  if (tab === 'NGOAI_KHO') {
    const nk = cb.ngoaiKho || {};
    const baseAll = (nk.allList && nk.allList.length > 0) ? nk.allList : (nk.top20List || []);
    let list = currentPerfWarnNkFilter === 'TOP20' ? (nk.top20List || baseAll.slice(0, 20))
      : (currentPerfWarnNkFilter === 'COT1' ? baseAll.filter(r => !(r.ca || '').includes('2'))
      : (currentPerfWarnNkFilter === 'COT2' ? baseAll.filter(r => (r.ca || '').includes('2')) : baseAll));
    if (list.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify('Không có Rider quét ngoài kho để sao chép!', 'info') : null);
    const lines = [
      `🚨 NHẮC NHỞ QUÉT HÀNG NGOÀI KHO (${todayStr})`,
      `📌 Quy chuẩn: COT 1 sau 13h45 • COT 2 sau 17h45 | Tổng toàn KV2: ${nk.tongDon || 0} đơn`,
      ...list.slice(0, 30).map((r, i) => `${i + 1}. ${r.name}${r.id ? ` (${r.id})` : ''} — ${r.ca || ''} ${rutGonTenQuanPerf(r.quanGiao)}: ${r.soDonNgoaiKho} đơn (${r.tyLeStr || '—'})${r.gioQuetMuonNhat ? ` • Muộn nhất ${r.gioQuetMuonNhat}` : ''}`),
      `👉 Anh/em lưu ý quét hàng đúng khung giờ trong kho giúp Điều Phối KV2 nhé!`
    ];
    return saoChepTextAnToanPerf(lines.join('\n'), `✅ Đã sao chép danh sách ${Math.min(list.length, 30)} Rider Quét Ngoài Kho — Dán thẳng vào Zalo (Ctrl+V)!`);
  }

  if (tab === 'KHAC_KV') {
    const list = cb.khacKhuVuc?.list || [];
    if (list.length === 0) return saoChepTextAnToanPerf(`✅ ĐỐI SOÁT KV2 (${todayStr}): 0 Rider khu vực khác quét chéo hàng hôm nay!`, '✅ Đã sao chép báo cáo an toàn 0 đơn quét chéo!');
    const lines = [
      `🚨 CẢNH BÁO RIDER KHÁC KHU VỰC QUÉT HÀNG KV2 (${todayStr})`,
      ...list.map((r, i) => `${i + 1}. ${r.name} (${r.id}) — ${r.soDonQuet} đơn • ${r.trangThai || 'Ngoài KV2'}`)
    ];
    return saoChepTextAnToanPerf(lines.join('\n'), `✅ Đã sao chép ${list.length} Rider khác khu vực — Dán thẳng vào Zalo!`);
  }

  if (tab === 'ON_HOLD') {
    const allOh = cb.onHoldNhieu?.list || [];
    const list = allOh.filter(r => currentPerfWarnOhLevel === 'ALL' || r.levelKey === currentPerfWarnOhLevel);
    if (list.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify('Không có Rider On-Hold phù hợp bộ lọc!', 'info') : null);
    const lines = [
      `⏸️ CẢNH BÁO RIDER CÓ ĐƠN ON-HOLD CAO (${todayStr})`,
      `📊 Tổng: ${cb.onHoldNhieu?.tongDon || 0} đơn OH (${allOh.length} RD) — Đang trích ${Math.min(list.length, 25)} RD ưu tiên:`,
      ...list.slice(0, 25).map((r, i) => `${i + 1}. ${r.name} (${r.id}) — ${r.ca || ''} ${rutGonTenQuanPerf(r.quanGiao)}: ${r.onHold} đơn OH (${r.mucDo || ''})`),
      `👉 Nhờ anh/em xử lý dứt điểm đơn tồn/OH và báo cáo rõ lý do cho FTE phụ trách quận!`
    ];
    return saoChepTextAnToanPerf(lines.join('\n'), `✅ Đã sao chép ${Math.min(list.length, 25)} Rider On-Hold nhiều — Dán thẳng vào Zalo!`);
  }

  // ANOMALIES
  const anom = globalOpsAnomaliesData || {};
  const offScan = anom.offButScanned || [];
  const bkNo = anom.bkAssignedNoScan || [];
  const bkWrong = anom.bkWrongRouteAlerts || [];
  const lines = [
    `🔍 ĐỐI SOÁT BẤT THƯỜNG VẬN HÀNH KV2 (${todayStr} • ${anom.nowVNTime || ''})`,
    `1) 🚨 Backup quét sai tuyến trên 85% (${bkWrong.length} BK):`,
    ...(bkWrong.length ? bkWrong.map(b => `   - ${b.name} (${b.id} • ${b.ca}): Sai ${b.wrongPct}% (${b.wrongCount}/${b.totalScanned} đơn) | Xếp: ${(b.assignedRoutes || []).join(', ')} | Thực tế: ${b.actualAreasSummary}`) : ['   - Không có']),
    `2) Rider lịch OFF nhưng vẫn quét hàng (${offScan.length} RD):`,
    ...(offScan.length ? offScan.map((r, i) => `   - ${r.name} (${r.id} • ${r.ca}): Lịch ${r.offType} nhưng quét ${r.assigned} đơn`) : ['   - Không có']),
    `3) Backup đã xếp tuyến nhưng chưa quét đơn (${bkNo.length} BK):`,
    ...(bkNo.length ? bkNo.map((b, i) => `   - ${b.name} (${b.id} • ${b.ca}): Tuyến ${(b.routes || []).join(', ')}${b.isPastThreshold ? ' 🚨 QUÁ GIỜ' : ''}`) : ['   - Không có'])
  ];
  return saoChepTextAnToanPerf(lines.join('\n'), '✅ Đã sao chép báo cáo Đối soát OFF/BK — Dán thẳng vào Zalo!');
};

// ===== XUẤT FILE EXCEL QUÉT NGOÀI KHO (>13h45 / >17h45) & QUÉT TRỄ COT (13h30–13h45 / 17h30–17h45) =====
window.xuatExcelQuetTreCotPerf = async function(exportScope = 'ALL') {
  try {
    const activeF = exportScope === 'TRE_COT' ? currentPerfWarnTcFilter : currentPerfWarnNkFilter;
    const caParam = activeF === 'COT1' ? 'COT 1' : (activeF === 'COT2' ? 'COT 2' : 'ALL');
    const apiMode = exportScope === 'TRE_COT' ? 'TRE_COT' : (exportScope === 'NGOAI_KHO' ? 'NGOAI_KHO' : 'TRE_COT_ALL');
    const url = `${window.API_BASE}/performance-rider-orders?mode=${apiMode}&riderId=ALL&ca=${encodeURIComponent(caParam)}&_t=${Date.now()}`;
    if (typeof kv2Notify === 'function') kv2Notify('📥 Đang gom danh sách mã đơn Ngoài kho (>13h45/>17h45) & Trễ COT (13h30–13h45 / 17h30–17h45)...', 'info', 2500);
    const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    const data = await res.json();
    let orders = (res.ok && data.success && Array.isArray(data.orders)) ? data.orders : [];

    // Áp dụng phạm vi Quận của FTE nếu đang bật
    if (typeof window.kv2FteDistrictScope?.matchesDistrict === 'function' && window.kv2FteDistrictScope.isScopeActive()) {
      orders = orders.filter(o => window.kv2FteDistrictScope.matchesDistrict(o.quan));
    }

    if (orders.length === 0) {
      if (typeof kv2Notify === 'function') kv2Notify('Không có mã đơn ngoài kho / quét trễ COT nào trong bộ lọc hiện tại!', 'warning');
      else alert('Không có mã đơn ngoài kho / quét trễ COT nào để xuất!');
      return;
    }

    const now = new Date();
    const ngayStr = now.toLocaleDateString('vi-VN');
    const isoTag = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const fileTag = caParam === 'ALL' ? 'AllCOT' : caParam.replace(/\s+/g, '');

    const detailRows = orders.map((o, idx) => {
      const tc = o.transferCheck || null;
      const isNkOrder = o.scanCategory === 'NGOAI_KHO' || o.isNgoaiKho;
      const loaiMoc = isNkOrder
        ? 'Quét ngoài kho (>13h45 COT1 / >17h45 COT2)'
        : 'Quét trễ COT — Ở kho trễ (13h30–13h45 / 17h30–17h45)';
      const trStatus = !isNkOrder
        ? 'Ở lại kho trễ (Không tính ngoài kho)'
        : (!tc ? 'Chưa đối soát SPX' : (tc.hasDeliveryTransfer === true ? 'Hợp lệ (Có LMHub_Delivery_transfer)' : (tc.hasDeliveryTransfer === false ? 'VI PHẠM THẬT (Không có Transfer)' : 'Lỗi tra cứu')));
      const trNote = tc && tc.hasDeliveryTransfer === true ? `Transfer lúc ${tc.transferTime || ''} • Quét gốc ${tc.firstDeliveringTime || ''} (${tc.firstDeliveringOperator || ''})` : '';
      return {
        'STT': idx + 1,
        'Ngày': ngayStr,
        'Phân Loại Mốc Giờ': loaiMoc,
        'Mã Đơn (Order ID)': o.shipmentId || '',
        'Mã Rider': o.driverId || '',
        'Họ Tên Rider': o.driverName || '',
        'Ca (COT)': o.cotRd || '',
        'Quận': o.quan || '',
        'Phường': o.phuong || '',
        'Mã Zone': o.zoneId || '',
        'Giờ Quét (Delivering Time)': o.deliveringTime || o.scanTimeOnly || '',
        'Giờ Nhập Kho': o.receivedTime || '',
        'Quy Chuẩn Mốc': o.ngoaiKhoRule || '',
        'Trạng Thái Hiện Tại': o.rawStatus || '',
        'Check LMHub_Delivery_transfer': trStatus,
        'Ghi Chú Transfer': trNote
      };
    });

    // Sheet 2: Tổng hợp theo từng Rider
    const byRiderMap = new Map();
    orders.forEach(o => {
      const k = String(o.driverId || o.driverName || 'UNKNOWN').trim();
      if (!byRiderMap.has(k)) {
        byRiderMap.set(k, {
          id: o.driverId || '',
          name: o.driverName || k,
          ca: o.cotRd || '',
          quan: o.quan || '',
          orders: [],
          latestTime: ''
        });
      }
      const r = byRiderMap.get(k);
      r.orders.push(o.shipmentId);
      const tStr = o.scanTimeOnly || o.deliveringTime || '';
      if (tStr && (!r.latestTime || tStr > r.latestTime)) r.latestTime = tStr;
    });
    const summaryRows = Array.from(byRiderMap.values())
      .sort((a, b) => b.orders.length - a.orders.length)
      .map((r, idx) => ({
        'STT': idx + 1,
        'Ngày': ngayStr,
        'Mã Rider': r.id,
        'Họ Tên Rider': r.name,
        'Ca': r.ca,
        'Quận': r.quan,
        'Số Đơn Trễ COT': r.orders.length,
        'Giờ Quét Muộn Nhất': r.latestTime,
        'Danh Sách Mã Đơn': r.orders.join(', ')
      }));

    if (typeof XLSX !== 'undefined' && XLSX.utils) {
      const wb = XLSX.utils.book_new();
      const ws1 = XLSX.utils.json_to_sheet(detailRows);
      ws1['!cols'] = [
        { wch: 5 }, { wch: 11 }, { wch: 20 }, { wch: 10 }, { wch: 24 },
        { wch: 8 }, { wch: 13 }, { wch: 16 }, { wch: 15 }, { wch: 22 },
        { wch: 20 }, { wch: 18 }, { wch: 16 }, { wch: 30 }, { wch: 36 }
      ];
      const ws2 = XLSX.utils.json_to_sheet(summaryRows);
      ws2['!cols'] = [{ wch: 5 }, { wch: 11 }, { wch: 10 }, { wch: 24 }, { wch: 8 }, { wch: 13 }, { wch: 14 }, { wch: 18 }, { wch: 60 }];
      XLSX.utils.book_append_sheet(wb, ws1, 'ChiTiet_MaDon_TreCOT');
      XLSX.utils.book_append_sheet(wb, ws2, 'TongHop_TheoRider');
      XLSX.writeFile(wb, `QuetTreCOT_KV2_${fileTag}_${isoTag}.xlsx`);
    } else {
      const headers = Object.keys(detailRows[0]);
      const csvLines = [headers.join(','), ...detailRows.map(r => headers.map(h => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(','))];
      const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `QuetTreCOT_KV2_${fileTag}_${isoTag}.csv`;
      a.click();
    }
    if (typeof kv2Notify === 'function') kv2Notify(`✅ Đã xuất Excel ${orders.length} mã đơn quét trễ COT (${summaryRows.length} Rider)!`, 'success', 4000);
  } catch (e) {
    if (typeof kv2Notify === 'function') kv2Notify('❌ Lỗi xuất file Quét Trễ COT: ' + e.message, 'danger');
    else alert('Lỗi xuất file: ' + e.message);
  }
};

// ===== Ý TƯỞNG 2: NẠP ĐỐI SOÁT OFF/BK + CẢNH BÁO BK SAI TUYẾN >85% + BỘ LỌC NGÀY CHỐNG BÁO SAI NGÀY =====
window.chonNgayDoiSoatBatThuongPerf = function(val) {
  const vnNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const fmtIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!val || val === 'TODAY') {
    currentOpsAnomDateParam = '';
  } else if (val === 'YESTERDAY') {
    const y = new Date(vnNow.getTime() - 86400000);
    currentOpsAnomDateParam = fmtIso(y);
  } else {
    currentOpsAnomDateParam = String(val).trim();
  }
  window.taiDuLieuDoiSoatBatThuongPerf(true, currentOpsAnomDateParam);
};

window.chonNhanhNgayLichSuViPham = function(preset) {
  const vnNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const fmtIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const elFrom = document.getElementById('inpVpFromDate');
  const elTo = document.getElementById('inpVpToDate');
  const elM = document.getElementById('selVpMonth');
  if (elM) elM.value = 'ALL';
  if (preset === 'TODAY') {
    const t = fmtIso(vnNow);
    if (elFrom) elFrom.value = t;
    if (elTo) elTo.value = t;
  } else if (preset === 'YESTERDAY') {
    const y = fmtIso(new Date(vnNow.getTime() - 86400000));
    if (elFrom) elFrom.value = y;
    if (elTo) elTo.value = y;
  } else if (preset === 'LAST7') {
    const s = fmtIso(new Date(vnNow.getTime() - 6 * 86400000));
    if (elFrom) elFrom.value = s;
    if (elTo) elTo.value = fmtIso(vnNow);
  } else {
    if (elFrom) elFrom.value = '';
    if (elTo) elTo.value = '';
  }
  if (typeof window.locVaVeLichSuViPham === 'function') window.locVaVeLichSuViPham();
};

window.taiDuLieuDoiSoatBatThuongPerf = async function(force = false, dateOverride = undefined) {
  try {
    if (dateOverride !== undefined) currentOpsAnomDateParam = String(dateOverride || '').trim();
    const qs = new URLSearchParams();
    if (force) qs.set('force', '1');
    if (currentOpsAnomDateParam) qs.set('date', currentOpsAnomDateParam);
    qs.set('_t', String(Date.now()));
    const res = await fetch(`${window.API_BASE}/ops-anomalies?${qs.toString()}`, { cache: 'no-store' });
    const data = await res.json();
    if (!data || !data.success) return;
    globalOpsAnomaliesData = data;
    const totalAnom = (data.offButScanned?.length || 0) + (data.bkAssignedNoScan?.length || 0) + (data.bkWrongRouteAlerts?.length || 0);
    if (data.isViewingToday) {
      capNhatBadgeCanhBaoPerfSidebar(undefined, undefined, undefined, undefined, totalAnom);
    }
    if (currentPerfWarnTab === 'ANOMALIES' && currentPerfMainMode === 'ANOMALIES') {
      window.renderBangCanhBaoPerfLive();
    }
    // Cảnh báo nóng tức thì cho FTE CHỈ KHI đang đối soát ĐÚNG NGÀY HÔM NAY và KHÔNG lệch ngày Performance!
    const wrongBks = (data.isViewingToday && !data.isPerfDateMismatch) ? (data.bkWrongRouteAlerts || []) : [];
    if (wrongBks.length > 0) {
      const bkKey = `KV2_BK_WRONG_ROUTE_TOAST_${data.todayDDMM}_${wrongBks.map(x => x.id).join(',')}`;
      if (!sessionStorage.getItem(bkKey) && typeof kv2Notify === 'function') {
        sessionStorage.setItem(bkKey, '1');
        const first = wrongBks[0];
        kv2Notify(`🚨 BK QUÉT SAI TUYẾN ${first.wrongPct}% (${data.targetDDMM}): ${first.name} (${first.wrongCount}/${first.totalScanned} đơn sai tuyến ${first.assignedRoutes.join(', ')})! Bấm Đối soát OFF/BK để xem ngay!`, 'danger', 9000);
      }
    }
    // Tự động nhắc 1 lần mỗi ca khi đang ở khung giờ vàng (13h35 COT1 hoặc 17h35 COT2)
    if (data.isViewingToday && !data.isPerfDateMismatch && (data.goldenWindow === 'COT1' || data.goldenWindow === 'COT2')) {
      const keyShown = `KV2_GOLDEN_ALERT_${data.todayDDMM}_${data.goldenWindow}`;
      const s = data.summary || {};
      if (!sessionStorage.getItem(keyShown) && (s.banNgoaiKho > 0 || s.offButScannedCount > 0 || s.bkNoScanLateCount > 0)) {
        sessionStorage.setItem(keyShown, '1');
        const caLbl = data.goldenWindow === 'COT1' ? 'COT 1 (sau 13h35)' : 'COT 2 (sau 17h35)';
        if (typeof kv2Notify === 'function') {
          kv2Notify(`⏰ Khung giờ vàng ${caLbl}: ${s.banNgoaiKho || 0} đơn ngoài kho • ${s.offButScannedCount || 0} RD OFF vẫn quét • ${s.bkNoScanLateCount || 0} BK quá giờ chưa quét!`, 'warning', 7000);
        }
      }
    }
  } catch (e) {}
};

// ===== Ý TƯỞNG 3: BÁO CÁO KPI & VI PHẠM TỔNG HỢP THEO THÁNG & QUẬN (EXCEL + ẢNH ZALO) =====
window.taiBaoCaoKpiThang = async function(force = false, monthOverride = '') {
  khoiTaoGiaoDienPerformanceDOM();
  const tbody = document.getElementById('tbodyKpiMonthlyList');
  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="13" class="py-4 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tổng hợp KPI Hiệu suất + OFF đột xuất + Quét ngoài kho theo tháng...</td></tr>';
  }
  try {
    const mParam = monthOverride ? `month=${encodeURIComponent(monthOverride)}&` : '';
    const fParam = force ? 'force=1&' : '';
    const res = await fetch(`${window.API_BASE}/kpi-monthly-summary?${mParam}${fParam}_t=${Date.now()}`, { cache: 'no-store' });
    const data = await res.json();
    if (!data || !data.success) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="13" class="py-4 text-danger">Lỗi tải báo cáo KPI: ${escPerfHtml(data?.message || '')}</td></tr>`;
      return;
    }
    globalMonthlyKpiData = data;
    monthlyKpiFilter.month = data.month || '';
    const sel = document.getElementById('selKpiMonthlySelect');
    if (sel) {
      sel.innerHTML = (data.availableMonths || [data.month]).map(m => `<option value="${escPerfHtml(m)}" ${m === data.month ? 'selected' : ''}>Tháng ${escPerfHtml(m)}</option>`).join('');
    }
    window.locVaVeBaoCaoKpiThang();
  } catch (e) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="13" class="py-4 text-danger">Lỗi kết nối máy chủ: ${escPerfHtml(e.message)}</td></tr>`;
  }
};

window.chonQuanKpiThang = function(q) { monthlyKpiFilter.quan = q; window.locVaVeBaoCaoKpiThang(); };
window.chonRankKpiThang = function(r) { monthlyKpiFilter.rank = r; window.locVaVeBaoCaoKpiThang(); };
window.chonCaKpiThang = function(c) { monthlyKpiFilter.ca = c; window.locVaVeBaoCaoKpiThang(); };
window.chonViPhamKpiThang = function(v) { monthlyKpiFilter.violation = v; window.locVaVeBaoCaoKpiThang(); };

function chuanHoaQuanSoSanhPerf(raw) {
  const s = String(raw || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
  if (!s) return '';
  if (s.includes('binh thanh') || s === 'bt' || s.includes('b.thanh')) return 'Bình Thạnh';
  if (s.includes('backup') || s === 'bk') return 'Backup (BK)';
  const m = s.match(/(?:quan|q\.?)\s*([2479])\b/);
  if (m) return `Quận ${m[1]}`;
  if (s === '2' || s === '4' || s === '7' || s === '9') return `Quận ${s}`;
  return String(raw || '').trim();
}

function layDanhSachKpiThangDaLoc() {
  if (!globalMonthlyKpiData) return [];
  const kw = (document.getElementById('txtSearchKpiMonth')?.value || '').trim().toLowerCase();
  const qTarget = monthlyKpiFilter.quan === 'ALL' ? '' : chuanHoaQuanSoSanhPerf(monthlyKpiFilter.quan);
  return (globalMonthlyKpiData.riders || []).filter(r => {
    const okQ = !qTarget || chuanHoaQuanSoSanhPerf(r.quan) === qTarget;
    const okR = monthlyKpiFilter.rank === 'ALL' || r.rankKey === monthlyKpiFilter.rank;
    const isCot2 = String(r.cot || '').includes('2');
    const okCa = monthlyKpiFilter.ca === 'ALL' || (monthlyKpiFilter.ca === 'COT1' && !isCot2) || (monthlyKpiFilter.ca === 'COT2' && isCot2);
    let okV = true;
    const vf = monthlyKpiFilter.violation || 'ALL';
    if (vf === 'OFF_DOT_XUAT') okV = Number(r.offDotXuatThang || 0) > 0;
    else if (vf === 'OFF_SAI_LICH') okV = Number(r.offSaiLichThang || 0) > 0;
    else if (vf === 'NGOAI_KHO') okV = Number(r.ngoaiKhoThang || 0) > 0 || Number(r.ngoaiKhoHomNay || 0) > 0;
    else if (vf === 'ON_HOLD_CAO') okV = Number(r.totalOh || 0) >= 15;
    else if (vf === 'SCR_LOW') okV = Number(r.activeDays || 0) > 0 && Number(r.scr || 0) < 90;
    else if (vf === 'ANY_VIOLATION') okV = Number(r.offDotXuatThang || 0) > 0 || Number(r.offSaiLichThang || 0) > 0 || Number(r.ngoaiKhoThang || 0) > 0 || Number(r.ngoaiKhoHomNay || 0) > 0 || (Number(r.activeDays || 0) > 0 && Number(r.scr || 0) < 90);
    const okK = !kw || `${r.id} ${r.name} ${r.quan} ${r.phuong} ${r.cot}`.toLowerCase().includes(kw);
    return okQ && okR && okCa && okV && okK;
  });
}

window.locVaVeBaoCaoKpiThang = function() {
  if (!globalMonthlyKpiData) return;
  const d = globalMonthlyKpiData;
  const allRiders = d.riders || [];
  const distWrap = document.getElementById('kpiMonthDistrictRow');
  if (distWrap) {
    const s = d.summary || {};
    distWrap.innerHTML = `
      <div class="col-6 col-md-3"><div class="sheet-kpi-card perf-kpi-warn-ok" onclick="window.chonRankKpiThang('XUAT_SAC')"><div class="sheet-kpi-title text-success">🏆 XUẤT SẮC (Tháng ${escPerfHtml(d.month)})</div><div class="sheet-kpi-val text-success">${s.xuatSac || 0}</div><div class="sheet-kpi-sub">KPI ≥ 93 • 0 OFF đột xuất / sai lịch</div></div></div>
      <div class="col-6 col-md-3"><div class="sheet-kpi-card sheet-kpi-q2" onclick="window.chonRankKpiThang('DAT_CHUAN')"><div class="sheet-kpi-title">✅ ĐẠT CHUẨN</div><div class="sheet-kpi-val text-primary">${s.datChuan || 0}</div><div class="sheet-kpi-sub">${d.daysInMonthCount || 0} ngày dữ liệu</div></div></div>
      <div class="col-6 col-md-3"><div class="sheet-kpi-card perf-kpi-warn-amber" onclick="window.chonRankKpiThang('CAN_NHAC')"><div class="sheet-kpi-title text-warning-emphasis">⚠️ CẦN NHẮC NHỞ</div><div class="sheet-kpi-val" style="color:#d97706;">${s.canNhac || 0}</div><div class="sheet-kpi-sub">OFF đột xuất / sai lịch / SCR &lt; 90%</div></div></div>
      <div class="col-6 col-md-3"><div class="sheet-kpi-card perf-kpi-warn-red" onclick="window.chonRankKpiThang('VI_PHAM')"><div class="sheet-kpi-title text-danger">🚨 VI PHẠM NHIỀU</div><div class="sheet-kpi-val text-danger">${s.viPham || 0}</div><div class="sheet-kpi-sub">${s.totalOffDotXuat || 0} OFF đột xuất • <b>${s.totalOffSaiLich || 0} OFF sai lịch</b></div></div></div>
      <div class="col-12">
        <div class="bg-white rounded-3 border p-2 d-flex flex-wrap gap-2 align-items-center" style="font-size:11.5px;">
          <span class="fw-bold text-dark"><i class="bi bi-geo-alt-fill text-primary me-1"></i>Tổng hợp theo Quận:</span>
          ${(d.districtSummary || []).map(q => `<span class="badge bg-light text-dark border py-1 px-2" style="cursor:pointer;" onclick="window.chonQuanKpiThang('${escPerfHtml(q.quan)}')"><b>${escPerfHtml(rutGonTenQuanPerf(q.quan))}</b>: ${q.riderCount} RD • SCR <b class="${q.scr >= 92 ? 'text-success' : 'text-danger'}">${q.scr}%</b> • Đột xuất <b class="text-danger">${q.offDotXuat}</b>${q.offSaiLich > 0 ? ` • Sai lịch <b class="text-danger">${q.offSaiLich}</b>` : ''} • Vi phạm <b class="text-danger">${q.viPhamCount}</b></span>`).join('')}
        </div>
      </div>`;
  }

  const qChips = document.getElementById('kpiMonthQuanChips');
  if (qChips) {
    const quans = ['ALL', 'Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh', 'Backup (BK)'];
    qChips.innerHTML = quans.map(q => `<button type="button" class="kv2-chip chip-blue ${monthlyKpiFilter.quan === q ? 'is-active' : ''}" style="font-size:11px; padding:3px 10px;" onclick="window.chonQuanKpiThang('${q}')">${q === 'ALL' ? 'Toàn KV2' : rutGonTenQuanPerf(q)}</button>`).join('');
  }
  const cChips = document.getElementById('kpiMonthCaChips');
  if (cChips) {
    const cas = [
      { k: 'ALL', l: 'Mọi Ca' },
      { k: 'COT1', l: '☀️ COT 1' },
      { k: 'COT2', l: '🌙 COT 2' }
    ];
    cChips.innerHTML = cas.map(c => `<button type="button" class="kv2-chip chip-blue ${monthlyKpiFilter.ca === c.k ? 'is-active' : ''}" style="font-size:11px; padding:3px 9px;" onclick="window.chonCaKpiThang('${c.k}')">${c.l}</button>`).join('');
  }
  const rChips = document.getElementById('kpiMonthRankChips');
  if (rChips) {
    const ranks = [
      { k: 'ALL', l: 'Tất cả', t: '' },
      { k: 'VI_PHAM', l: '🚨 Vi phạm nhiều', t: 'chip-red' },
      { k: 'CAN_NHAC', l: '⚠️ Cần nhắc', t: 'chip-amber' },
      { k: 'XUAT_SAC', l: '🏆 Xuất sắc', t: 'chip-green' }
    ];
    rChips.innerHTML = ranks.map(r => `<button type="button" class="kv2-chip ${r.t} ${monthlyKpiFilter.rank === r.k ? 'is-active' : ''}" style="font-size:11px; padding:3px 10px;" onclick="window.chonRankKpiThang('${r.k}')">${r.l}</button>`).join('');
  }
  const vChips = document.getElementById('kpiMonthViolationChips');
  if (vChips) {
    const cDx = allRiders.filter(r => (r.offDotXuatThang || 0) > 0).length;
    const cSl = allRiders.filter(r => (r.offSaiLichThang || 0) > 0).length;
    const cNk = allRiders.filter(r => (r.ngoaiKhoThang || 0) > 0 || (r.ngoaiKhoHomNay || 0) > 0).length;
    const cOh = allRiders.filter(r => (r.totalOh || 0) >= 15).length;
    const cScr = allRiders.filter(r => (r.activeDays || 0) > 0 && (r.scr || 0) < 90).length;
    const vDefs = [
      { k: 'ALL', l: 'Tất cả lỗi', t: '' },
      { k: 'OFF_DOT_XUAT', l: `⚡ OFF Đột xuất (${cDx})`, t: 'chip-red' },
      { k: 'OFF_SAI_LICH', l: `🚫 OFF sai lịch (${cSl})`, t: 'chip-red' },
      { k: 'NGOAI_KHO', l: `📡 Quét ngoài kho (${cNk})`, t: 'chip-amber' },
      { k: 'ON_HOLD_CAO', l: `📦 On-Hold ≥15 (${cOh})`, t: 'chip-amber' },
      { k: 'SCR_LOW', l: `📉 SCR < 90% (${cScr})`, t: 'chip-red' }
    ];
    vChips.innerHTML = `<span class="small fw-bold text-secondary me-1" style="font-size:11px;"><i class="bi bi-funnel-fill text-danger me-1"></i>Lọc vi phạm:</span>` +
      vDefs.map(v => `<button type="button" class="kv2-chip ${v.t} ${monthlyKpiFilter.violation === v.k ? 'is-active' : ''}" style="font-size:11px; padding:3px 10px;" onclick="window.chonViPhamKpiThang('${v.k}')">${v.l}</button>`).join('');
  }

  const list = layDanhSachKpiThangDaLoc();
  const tbody = document.getElementById('tbodyKpiMonthlyList');
  if (!tbody) return;
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="14" class="py-4 text-muted">Không có Rider nào khớp điều kiện lọc.</td></tr>';
    return;
  }
  tbody.innerHTML = list.map((r, idx) => {
    const caBadge = (r.cot || '').includes('2') ? 'badge-cot2' : 'badge-cot1';
    const rankBadge = r.rankKey === 'XUAT_SAC' ? 'bg-success' : (r.rankKey === 'VI_PHAM' ? 'bg-danger' : (r.rankKey === 'CAN_NHAC' ? 'bg-warning text-dark' : 'bg-primary-subtle text-primary border border-primary-subtle'));
    const nkShow = Math.max(Number(r.ngoaiKhoThang || 0), Number(r.ngoaiKhoHomNay || 0));
    return `
      <tr class="${r.rankKey === 'VI_PHAM' ? 'table-danger' : ''}">
        <td class="text-muted">${idx + 1}</td>
        <td class="text-start">
          <div class="fw-bold text-dark perf-rider-name-safe">${escPerfHtml(r.name)}</div>
          <div class="text-primary fw-semibold" style="font-size:0.68rem;">${escPerfHtml(r.id)}</div>
        </td>
        <td><span class="badge ${caBadge}">${escPerfHtml(r.cot)}</span></td>
        <td class="text-start small fw-semibold">${escPerfHtml(rutGonTenQuanPerf(r.quan))} <span class="text-muted fw-normal">• ${escPerfHtml(r.phuong)}</span></td>
        <td>${r.activeDays}</td>
        <td class="fw-semibold">${r.totalAssign.toLocaleString('vi-VN')}</td>
        <td class="fw-bold text-danger">${r.totalOh}</td>
        <td><span class="badge ${r.scr >= 92 ? 'bg-success-subtle text-success' : (r.scr >= 88 ? 'bg-warning-subtle text-dark' : 'bg-danger text-white')}">${r.activeDays > 0 ? r.scr.toFixed(1) + '%' : '—'}</span></td>
        <td>${r.offDotXuatThang > 0 ? `<span class="badge bg-danger">${r.offDotXuatThang} lần</span>` : '<span class="text-muted">0</span>'}</td>
        <td>${(r.offSaiLichThang || 0) > 0 ? `<span class="badge bg-dark text-warning border border-danger">🚫 ${r.offSaiLichThang} ngày</span>` : '<span class="text-muted">0</span>'}</td>
        <td>${r.tongNgayOffThang}</td>
        <td>${nkShow > 0 ? `<span class="badge bg-warning text-dark" title="Ngoài kho hôm nay: ${r.ngoaiKhoHomNay || 0} • Tổng tháng: ${nkShow}">${nkShow}</span>` : '<span class="text-muted">0</span>'}</td>
        <td class="fw-bold ${r.score >= 90 ? 'text-success' : (r.score >= 75 ? 'text-warning-emphasis' : 'text-danger')}">${r.score}</td>
        <td><span class="badge ${rankBadge}">${escPerfHtml(r.rankLabel)}</span></td>
      </tr>`;
  }).join('');
};

window.xuatExcelBaoCaoKpiThang = function() {
  const list = layDanhSachKpiThangDaLoc();
  if (list.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify('Không có dữ liệu để xuất Excel!', 'warning') : null);
  const headers = ['STT', 'Mã ID', 'Họ và Tên', 'Ca', 'Quận', 'Phường', 'Ngày chạy', 'Tổng Assign', 'Tổng On-Hold', 'SCR (%)', 'OFF Đột Xuất (Tháng)', 'OFF Sai Lịch (Ngày)', 'Tổng Ngày OFF', 'Quét Ngoài Kho', 'Điểm KPI', 'Xếp Loại'];
  const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.map(escCsv).join(','),
    ...list.map((r, i) => [i + 1, r.id, r.name, r.cot, r.quan, r.phuong, r.activeDays, r.totalAssign, r.totalOh, r.scr, r.offDotXuatThang, r.offSaiLichThang || 0, r.tongNgayOffThang, Math.max(r.ngoaiKhoThang || 0, r.ngoaiKhoHomNay || 0), r.score, r.rankLabel].map(escCsv).join(','))
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `BaoCao_KPI_ViPham_KV2_${(monthlyKpiFilter.month || 'Thang').replace('/', '-')}_${monthlyKpiFilter.quan}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  if (typeof kv2Notify === 'function') kv2Notify(`✅ Đã tải file Excel (.csv) gồm ${list.length} Rider!`, 'success');
};

window.chupAnhBaoCaoKpiThang = async function() {
  const targetEl = document.getElementById('vungChupAnhKpiThangWrap');
  if (!targetEl || typeof html2canvas !== 'function') {
    return (typeof kv2Notify === 'function' ? kv2Notify('Trình duyệt chưa nạp thư viện chụp ảnh!', 'warning') : null);
  }
  const btn = document.getElementById('btnChupAnhKpiThang');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang chụp...'; }
  try {
    const canvas = await html2canvas(targetEl, { scale: 2, backgroundColor: '#f8fafc', useCORS: true });
    canvas.toBlob(async (blob) => {
      try {
        if (navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          if (typeof kv2Notify === 'function') kv2Notify('✅ Đã sao chép Ảnh Báo Cáo KPI Tháng — Sang Zalo nhấn Ctrl + V để gửi!', 'success');
        } else {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `BaoCao_KPI_KV2_${(monthlyKpiFilter.month || '').replace('/', '-')}.png`;
          a.click();
          if (typeof kv2Notify === 'function') kv2Notify('✅ Đã tải ảnh PNG Báo Cáo KPI Tháng!', 'success');
        }
      } catch (eCopy) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `BaoCao_KPI_KV2_${(monthlyKpiFilter.month || '').replace('/', '-')}.png`;
        a.click();
        if (typeof kv2Notify === 'function') kv2Notify('✅ Đã tải ảnh PNG Báo Cáo KPI Tháng!', 'success');
      }
    }, 'image/png');
  } catch (e) {
    if (typeof kv2Notify === 'function') kv2Notify('❌ Lỗi chụp ảnh: ' + e.message, 'danger');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-camera-fill me-1"></i>Chụp Ảnh Dán Zalo'; }
  }
};

window.copyTopViPhamKpiZalo = function() {
  const list = layDanhSachKpiThangDaLoc().filter(r => r.rankKey === 'VI_PHAM' || r.rankKey === 'CAN_NHAC');
  if (list.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify('Không có Rider vi phạm / cần nhắc trong bộ lọc hiện tại!', 'info') : null);
  const lines = [
    `🏆 TỔNG HỢP KPI & NHẮC NHỞ VI PHẠM THÁNG ${monthlyKpiFilter.month} (${monthlyKpiFilter.quan === 'ALL' ? 'TOÀN KV2' : monthlyKpiFilter.quan})`,
    ...list.slice(0, 25).map((r, i) => `${i + 1}. ${r.name} (${r.id} • ${r.cot} • ${rutGonTenQuanPerf(r.quan)}): KPI ${r.score}đ | SCR ${r.scr.toFixed(1)}% | OH ${r.totalOh} | OFF đột xuất: ${r.offDotXuatThang} | ${r.rankLabel}`),
    `👉 Đề nghị anh/em cải thiện tỷ lệ giao & hạn chế OFF đột xuất trong tháng!`
  ];
  saoChepTextAnToanPerf(lines.join('\n'), `✅ Đã sao chép ${Math.min(list.length, 25)} Rider cần nhắc/vi phạm tháng ${monthlyKpiFilter.month} — Dán Zalo!`);
};

// ===== KHO LỊCH SỬ RIDER VI PHẠM LƯU CỐ ĐỊNH TRÊN SHEET DATA LƯU BÁO CÁO (CÓ BỘ LỌC ĐA CHIỀU) =====
window._kv2DoiSoatHistData = null;

window.luuBaoCaoDoiSoatOffBkNgay = async function() {
  const btns = [
    document.getElementById('btnSaveDoiSoatNgayNay'),
    document.getElementById('btnSaveViPhamLiveQuick')
  ].filter(Boolean);
  const oldHtmls = btns.map(b => ({ b, h: b.innerHTML }));
  btns.forEach(b => { b.disabled = true; b.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang lưu...'; });
  try {
    const nguoiLuu = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : '';
    const targetDate = currentOpsAnomDateParam || globalOpsAnomaliesData?.targetIso || '';
    const res = await fetch(`${window.API_BASE}/ops-anomalies/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nguoiLuu, targetDate })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      if (typeof kv2Notify === 'function') kv2Notify('✅ ' + data.message, 'success', 5500);
      else alert('✅ ' + data.message);
      window.taiLichSuBaoCaoDoiSoatOffBk(true);
      if (globalViPhamHistData) window.taiLichSuViPhamTuSheet(true);
    } else {
      if (typeof kv2Notify === 'function') kv2Notify('⚠️ ' + (data.message || 'Không thể lưu báo cáo Đối soát!'), 'warning', 5000);
    }
  } catch (e) {
    if (typeof kv2Notify === 'function') kv2Notify('❌ Lỗi kết nối máy chủ: ' + e.message, 'danger');
  } finally {
    oldHtmls.forEach(x => { x.b.disabled = false; x.b.innerHTML = x.h; });
  }
};

window.taiLichSuBaoCaoDoiSoatOffBk = async function(force = false) {
  const tbody = document.getElementById('tbodyKhoBaoCaoDoiSoat');
  if (!force && window._kv2DoiSoatHistData) {
    window.renderBangKhoBaoCaoDoiSoat();
    return;
  }
  if (tbody) tbody.innerHTML = '<tr><td colspan="10" class="py-3 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải kho báo cáo Đối soát từ tab DOI_SOAT_OFF_BK...</td></tr>';
  try {
    const res = await fetch(`${window.API_BASE}/ops-anomalies/history?${force ? 'force=1&' : ''}_t=${Date.now()}`, { cache: 'no-store' });
    const data = await res.json();
    if (!data || !data.success) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="10" class="py-3 text-danger">Lỗi tải kho báo cáo: ${escPerfHtml(data?.message || '')}</td></tr>`;
      return;
    }
    window._kv2DoiSoatHistData = data;
    const linkEl = document.getElementById('linkOpenSheetDoiSoatTab');
    if (linkEl && data.sheetUrl) linkEl.href = data.sheetUrl;
    window.renderBangKhoBaoCaoDoiSoat();
  } catch (e) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="10" class="py-3 text-danger">Lỗi kết nối: ${escPerfHtml(e.message)}</td></tr>`;
  }
};

window.chonNhanhNgayKhoDoiSoat = function(preset) {
  const fEl = document.getElementById('inpAnomHistFrom');
  const tEl = document.getElementById('inpAnomHistTo');
  const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const fmtIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (preset === 'TODAY') {
    const iso = fmtIso(nowVN);
    if (fEl) fEl.value = iso;
    if (tEl) tEl.value = iso;
  } else if (preset === 'YESTERDAY') {
    const y = new Date(nowVN.getFullYear(), nowVN.getMonth(), nowVN.getDate() - 1);
    const iso = fmtIso(y);
    if (fEl) fEl.value = iso;
    if (tEl) tEl.value = iso;
  } else if (preset === 'LAST7') {
    const s = new Date(nowVN.getFullYear(), nowVN.getMonth(), nowVN.getDate() - 6);
    if (fEl) fEl.value = fmtIso(s);
    if (tEl) tEl.value = fmtIso(nowVN);
  } else {
    if (fEl) fEl.value = '';
    if (tEl) tEl.value = '';
  }
  window.renderBangKhoBaoCaoDoiSoat();
};

function layDanhSachKhoDoiSoatDaLoc() {
  const all = window._kv2DoiSoatHistData?.items || [];
  const fD = document.getElementById('inpAnomHistFrom')?.value || '';
  const tD = document.getElementById('inpAnomHistTo')?.value || '';
  const loai = document.getElementById('selAnomHistLoai')?.value || 'ALL';
  const kw = (document.getElementById('txtSearchAnomHist')?.value || '').trim().toLowerCase();
  return all.filter(it => {
    if (fD && it.iso && it.iso < fD) return false;
    if (tD && it.iso && it.iso > tD) return false;
    if (loai !== 'ALL' && it.loai !== loai) return false;
    if (kw && !`${it.ngay} ${it.loai} ${it.id} ${it.name} ${it.tuyenQuan} ${it.chiTiet} ${it.maDonStr || ''}`.toLowerCase().includes(kw)) return false;
    return true;
  });
}

window.renderBangKhoBaoCaoDoiSoat = function() {
  const tbody = document.getElementById('tbodyKhoBaoCaoDoiSoat');
  const statsEl = document.getElementById('badgeAnomHistStats');
  if (!tbody) return;
  const list = layDanhSachKhoDoiSoatDaLoc();
  const cBk = list.filter(x => x.loai.includes('sai tuyến')).length;
  const cOff = list.filter(x => x.loai.includes('OFF')).length;
  const cNo = list.filter(x => x.loai.includes('chưa quét')).length;
  const daysCnt = new Set(list.map(x => x.ngay)).size;
  if (statsEl) {
    statsEl.innerHTML = `Đã lưu <b>${list.length}</b> dòng trên <b>${daysCnt}</b> ngày (🚨 BK sai tuyến: <b class="text-danger">${cBk}</b> • 🚫 OFF sai lịch: <b class="text-danger">${cOff}</b> • 🛡️ BK chưa quét: <b class="text-primary">${cNo}</b>)`;
  }
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" class="py-3 text-muted">Chưa có bản ghi nào trong Kho Báo Cáo khớp bộ lọc. Bấm nút xanh <b>Lưu Báo Cáo</b> ở trên để lưu ngay ngày đang xem!</td></tr>';
    return;
  }
  tbody.innerHTML = list.slice(0, 300).map((it, idx) => {
    const caBadge = (it.ca || '').includes('2') ? 'badge-cot2' : 'badge-cot1';
    const loaiCls = it.loai.includes('sai tuyến') ? 'bg-danger text-white' : (it.loai.includes('OFF') ? 'bg-warning text-dark' : 'bg-info text-dark');
    return `
      <tr>
        <td class="text-muted">${idx + 1}</td>
        <td class="fw-bold text-dark">${escPerfHtml(it.ngay)}<div class="text-muted" style="font-size:9.5px;">${escPerfHtml(it.gioChot)}</div></td>
        <td><span class="badge ${loaiCls}">${escPerfHtml(it.loai)}</span></td>
        <td class="text-start"><div class="fw-bold text-dark">${escPerfHtml(it.name)}</div><div class="text-primary font-monospace" style="font-size:10px;">${escPerfHtml(it.id)}</div></td>
        <td><span class="badge ${caBadge}">${escPerfHtml(it.ca)}</span></td>
        <td class="text-start fw-semibold text-primary">${escPerfHtml(it.tuyenQuan)}</td>
        <td class="text-start text-danger">${escPerfHtml(it.chiTiet)}</td>
        <td class="fw-bold">${it.soLuong}/${it.tongDon || '—'}</td>
        <td class="fw-bold text-danger">${escPerfHtml(it.tyLeOh)}</td>
        <td class="small text-muted">${escPerfHtml(it.nguonLuu)}</td>
      </tr>`;
  }).join('');
};

function taiCsvDoiSoatAnToan(filename, headerRow, dataRows) {
  const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [headerRow, ...dataRows].map(r => r.map(escCsv).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

window.xuatExcelDoiSoatOffBkHienTai = function() {
  const anom = globalOpsAnomaliesData;
  if (!anom) return (typeof kv2Notify === 'function' ? kv2Notify('Chưa có dữ liệu Đối soát để xuất!', 'warning') : null);
  const dayLbl = anom.targetDDMM || anom.todayDDMM || '';
  const rows = [];
  (anom.bkWrongRouteAlerts || []).forEach(b => {
    rows.push([dayLbl, 'BK sai tuyến >85%', b.id, b.name, b.ca, (b.assignedRoutes || []).join(', '), b.actualAreasSummary || '', b.wrongCount, b.totalScanned, `${b.wrongPct}%`, (b.wrongOrderIds || []).join(' ')]);
  });
  (anom.offButScanned || []).forEach(r => {
    rows.push([dayLbl, 'OFF sai lịch', r.id, r.name, r.ca, `${r.quanGiao || ''} (${r.offType || 'OFF'})`, `Quét ${r.assigned} đơn (OH: ${r.onHold})`, r.assigned, r.assigned, `OH: ${r.onHold}`, '']);
  });
  (anom.bkAssignedNoScan || []).forEach(b => {
    rows.push([dayLbl, 'BK chưa quét', b.id, b.name, b.ca, (b.routes || []).join(', '), b.thresholdLabel || 'Chưa quét', b.routeCount || 1, 0, '0 đơn', '']);
  });
  if (rows.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify(`Ngày ${dayLbl} không có dòng bất thường nào để xuất Excel!`, 'info') : null);
  taiCsvDoiSoatAnToan(
    `Bao_Cao_Doi_Soat_OFF_BK_${(anom.targetIso || dayLbl).replace(/[\/\\]/g, '-')}.csv`,
    ['Ngày đối soát', 'Phân loại', 'Mã Rider/BK', 'Họ và tên', 'Ca', 'Tuyến xếp / Lịch OFF', 'Khu vực quét thực tế / Chi tiết', 'SL Sai/Quét', 'Tổng đơn', 'Tỷ lệ / OH', 'Mã đơn mẫu'],
    rows
  );
  if (typeof kv2Notify === 'function') kv2Notify(`✅ Đã xuất ${rows.length} dòng báo cáo Đối soát ngày ${dayLbl}!`, 'success');
};

window.xuatExcelKhoBaoCaoDoiSoat = function() {
  const list = layDanhSachKhoDoiSoatDaLoc();
  if (list.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify('Không có dòng nào trong Kho Báo Cáo để xuất!', 'warning') : null);
  taiCsvDoiSoatAnToan(
    `Kho_Bao_Cao_Doi_Soat_OFF_BK_KV2.csv`,
    ['Ngày đối soát', 'Giờ chốt', 'Phân loại', 'Mã Rider/BK', 'Họ và tên', 'Ca', 'Tuyến xếp / Quận', 'Khu vực quét / Chi tiết', 'SL', 'Tổng đơn', 'Tỷ lệ / OH', 'Mã đơn đối soát', 'Nguồn chốt'],
    list.map(x => [x.ngay, x.gioChot, x.loai, x.id, x.name, x.ca, x.tuyenQuan, x.chiTiet, x.soLuong, x.tongDon, x.tyLeOh, x.maDonStr, x.nguonLuu])
  );
  if (typeof kv2Notify === 'function') kv2Notify(`✅ Đã xuất ${list.length} dòng Kho Báo Cáo Đối Soát OFF/BK!`, 'success');
};

window.copyKhoBaoCaoDoiSoatZalo = function() {
  const list = layDanhSachKhoDoiSoatDaLoc();
  if (list.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify('Chưa có dữ liệu Kho Báo Cáo để sao chép!', 'info') : null);
  const lines = [`📊 BÁO CÁO ĐỐI SOÁT OFF / BACKUP KV2 (${list.length} dòng):`];
  list.slice(0, 40).forEach((x, i) => {
    lines.push(`${i + 1}. [${x.ngay}] ${x.loai} — ${x.name} (${x.id} • ${x.ca}): ${x.tuyenQuan} → ${x.chiTiet} (${x.tyLeOh})`);
  });
  return saoChepTextAnToanPerf(lines.join('\n'), `✅ Đã copy ${Math.min(list.length, 40)} dòng báo cáo Đối soát — Dán thẳng Zalo (Ctrl+V)!`);
};

window.chotLuuViPhamHomNayLenSheet = async function() {
  if (currentPerfMainMode === 'ANOMALIES') {
    return window.luuBaoCaoDoiSoatOffBkNgay();
  }
  const btns = [document.getElementById('btnSaveViPhamLiveQuick'), document.getElementById('btnSaveViPhamHistNow')].filter(Boolean);
  const oldHtmls = btns.map(b => ({ b, h: b.innerHTML }));
  btns.forEach(b => { b.disabled = true; b.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang lưu Sheet...'; });
  try {
    const nguoiLuu = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : '';
    const res = await fetch(`${window.API_BASE}/vi-pham-history/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nguoiLuu })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      if (typeof kv2Notify === 'function') kv2Notify('✅ ' + data.message, 'success', 5500);
      else alert('✅ ' + data.message);
      if (currentPerfMainMode === 'VI_PHAM_HIST' || globalViPhamHistData) {
        window.taiLichSuViPhamTuSheet(true);
      }
    } else {
      if (typeof kv2Notify === 'function') kv2Notify('❌ ' + (data.message || 'Không thể lưu dữ liệu vi phạm!'), 'danger');
    }
  } catch (e) {
    if (typeof kv2Notify === 'function') kv2Notify('❌ Lỗi kết nối máy chủ: ' + e.message, 'danger');
  } finally {
    oldHtmls.forEach(x => { x.b.disabled = false; x.b.innerHTML = x.h; });
  }
};

window.taiLichSuViPhamTuSheet = async function(force = false) {
  khoiTaoGiaoDienPerformanceDOM();
  const tbody = document.getElementById('tbodyViPhamHistList');
  if (tbody && (!globalViPhamHistData || force)) {
    tbody.innerHTML = '<tr><td colspan="11" class="py-4 text-muted"><span class="spinner-border spinner-border-sm text-danger me-2"></span>Đang tải kho lịch sử vi phạm từ Sheet DATA LƯU BÁO CÁO...</td></tr>';
  }
  try {
    const res = await fetch(`${window.API_BASE}/vi-pham-history?${force ? 'force=1&' : ''}_t=${Date.now()}`, { cache: 'no-store' });
    const data = await res.json();
    if (!data || !data.success) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="11" class="py-4 text-danger">Lỗi tải dữ liệu: ${escPerfHtml(data?.message || '')}</td></tr>`;
      return;
    }
    globalViPhamHistData = data;
    const linkEl = document.getElementById('linkOpenViPhamSheet');
    if (linkEl && data.sheetUrl) linkEl.href = data.sheetUrl;
    const selM = document.getElementById('selVpMonth');
    if (selM) {
      const curM = viPhamHistFilter.month || 'ALL';
      selM.innerHTML = '<option value="ALL">Tất cả tháng</option>' +
        (data.availableMonths || []).map(m => `<option value="${escPerfHtml(m)}" ${curM === m ? 'selected' : ''}>Tháng ${escPerfHtml(m)}</option>`).join('');
    }
    const autoBadge = document.getElementById('vpHistAutoSaveBadge');
    if (autoBadge && data.autoSaveStatus) {
      const st = data.autoSaveStatus;
      const slotsTxt = (st.completedSlotsToday && st.completedSlotsToday.length > 0)
        ? `Đã chốt hôm nay: ${st.completedSlotsToday.map(s => s.slice(0, 2) + 'h' + s.slice(2)).join(', ')}`
        : 'Chưa tới mốc chốt kế tiếp';
      autoBadge.className = st.lastError
        ? 'badge bg-danger-subtle text-danger border border-danger-subtle'
        : 'badge bg-success-subtle text-success border border-success-subtle';
      autoBadge.innerHTML = `<i class="bi bi-check-circle-fill me-1"></i>Auto-lưu ON • ${slotsTxt} • Kế tiếp: <b>${escPerfHtml(st.nextSlotLabel || '14h00')}</b>`;
      autoBadge.title = `Giờ server VN: ${st.serverTimeVN || ''}${st.lastAutoSaveAt ? ` | Lần auto gần nhất: ${st.lastAutoSaveLabel} lúc ${st.lastAutoSaveAt}` : ''}`;
    }
    window.locVaVeLichSuViPham();
  } catch (e) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="11" class="py-4 text-danger">Lỗi kết nối máy chủ: ${escPerfHtml(e.message)}</td></tr>`;
  }
};

window.chonLoaiViPhamHist = function(loai) { viPhamHistFilter.loai = loai; window.locVaVeLichSuViPham(); };
window.chonQuanViPhamHist = function(q) { viPhamHistFilter.quan = q; window.locVaVeLichSuViPham(); };
window.chonLevelViPhamHist = function(lv) { viPhamHistFilter.level = lv; window.locVaVeLichSuViPham(); };
window.chonThangLichSuViPham = function(m) { viPhamHistFilter.month = m; window.locVaVeLichSuViPham(); };
window.resetBoLocLichSuViPham = function() {
  viPhamHistFilter = { fromDate: '', toDate: '', month: 'ALL', loai: 'ALL', quan: 'ALL', ca: 'ALL', level: 'ALL', kw: '' };
  if (document.getElementById('inpVpFromDate')) document.getElementById('inpVpFromDate').value = '';
  if (document.getElementById('inpVpToDate')) document.getElementById('inpVpToDate').value = '';
  if (document.getElementById('selVpMonth')) document.getElementById('selVpMonth').value = 'ALL';
  if (document.getElementById('selVpCa')) document.getElementById('selVpCa').value = 'ALL';
  if (document.getElementById('txtSearchVpHist')) document.getElementById('txtSearchVpHist').value = '';
  window.locVaVeLichSuViPham();
};

function layDanhSachViPhamHistDaLoc() {
  const all = globalViPhamHistData?.items || [];
  const fromD = document.getElementById('inpVpFromDate')?.value || '';
  const toD = document.getElementById('inpVpToDate')?.value || '';
  const caVal = document.getElementById('selVpCa')?.value || 'ALL';
  const kw = (document.getElementById('txtSearchVpHist')?.value || '').trim().toLowerCase();
  const qTarget = viPhamHistFilter.quan === 'ALL' ? '' : chuanHoaQuanSoSanhPerf(viPhamHistFilter.quan);
  const isOffSaiLich = (s) => {
    const low = String(s || '').toLowerCase();
    return low.includes('off sai lịch') || low.includes('off vẫn quét');
  };

  return all.filter(it => {
    if (fromD && it.iso && it.iso < fromD) return false;
    if (toD && it.iso && it.iso > toD) return false;
    if (viPhamHistFilter.month !== 'ALL' && it.monthKey !== viPhamHistFilter.month) return false;
    if (viPhamHistFilter.loai !== 'ALL') {
      if (isOffSaiLich(viPhamHistFilter.loai)) {
        if (!isOffSaiLich(it.loai)) return false;
      } else if (viPhamHistFilter.loai === 'BK sai tuyến >85%') {
        if (!String(it.loai || '').toLowerCase().includes('bk sai tuyến')) return false;
      } else if (it.loai !== viPhamHistFilter.loai) {
        return false;
      }
    }
    if (qTarget && chuanHoaQuanSoSanhPerf(it.quan) !== qTarget) return false;
    if (caVal !== 'ALL' && !(it.ca || '').includes(caVal)) return false;
    if (viPhamHistFilter.level !== 'ALL' && it.levelKey !== viPhamHistFilter.level) return false;
    if (kw && !`${it.id} ${it.name} ${it.ngay} ${it.loai} ${it.quan} ${it.chiTiet} ${it.nguonLuu} ${it.maDonStr || ''} ${it.lyDoDonStr || ''}`.toLowerCase().includes(kw)) return false;
    return true;
  });
}

window.locVaVeLichSuViPham = function() {
  if (!globalViPhamHistData) return;
  const all = globalViPhamHistData.items || [];
  const loaiWrap = document.getElementById('vpHistLoaiChips');
  if (loaiWrap) {
    const loais = [
      { k: 'ALL', l: `Tất cả (${all.length})`, t: '' },
      { k: 'Quét ngoài kho', l: '🚨 Quét ngoài kho (>13h45/>17h45)', t: 'chip-red' },
      { k: 'Quét trễ COT', l: '⏰ Quét trễ COT (13h30–13h45 / 17h30–17h45)', t: 'chip-amber' },
      { k: 'On-Hold nhiều', l: '⏸️ On-Hold nhiều', t: 'chip-red' },
      { k: 'Rider khác khu vực', l: '🚨 Khác khu vực', t: 'chip-red' },
      { k: 'OFF sai lịch', l: '🚫 OFF sai lịch', t: 'chip-red' },
      { k: 'BK sai tuyến >85%', l: '🚨 BK sai tuyến (>85%)', t: 'chip-red' },
      { k: 'BK chưa quét', l: '🛡️ BK chưa quét', t: 'chip-blue' }
    ];
    loaiWrap.innerHTML = '<span class="small fw-bold text-secondary me-1">Loại:</span>' + loais.map(x => `<button type="button" class="kv2-chip ${x.t} ${viPhamHistFilter.loai === x.k ? 'is-active' : ''}" style="font-size:11px; padding:3px 10px;" onclick="window.chonLoaiViPhamHist('${x.k}')">${x.l}</button>`).join('');
  }
  const qWrap = document.getElementById('vpHistQuanChips');
  if (qWrap) {
    const quans = ['ALL', 'Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh', 'Backup (BK)'];
    qWrap.innerHTML = quans.map(q => `<button type="button" class="kv2-chip chip-blue ${viPhamHistFilter.quan === q ? 'is-active' : ''}" style="font-size:11px; padding:3px 9px;" onclick="window.chonQuanViPhamHist('${q}')">${q === 'ALL' ? 'Toàn KV2' : rutGonTenQuanPerf(q)}</button>`).join('');
  }
  const lvWrap = document.getElementById('vpHistLevelChips');
  if (lvWrap) {
    const lvs = [
      { k: 'ALL', l: 'Mọi mức độ', t: '' },
      { k: 'RAT_CAO', l: '🚨 Rất cao', t: 'chip-red' },
      { k: 'CAO', l: '⚠️ Cao', t: 'chip-amber' },
      { k: 'TRUNG_BINH', l: '🟡 Trung bình', t: 'chip-amber' }
    ];
    lvWrap.innerHTML = lvs.map(lv => `<button type="button" class="kv2-chip ${lv.t} ${viPhamHistFilter.level === lv.k ? 'is-active' : ''}" style="font-size:11px; padding:3px 9px;" onclick="window.chonLevelViPhamHist('${lv.k}')">${lv.l}</button>`).join('');
  }

  const list = layDanhSachViPhamHistDaLoc();
  const sumWrap = document.getElementById('vpHistSummaryWrap');
  if (sumWrap) {
    const uniqueDates = new Set(list.map(x => x.ngay)).size;
    const uniqueRiders = new Set(list.map(x => x.id || x.name)).size;
    const totalSl = list.reduce((s, x) => s + (x.soLuong || 0), 0);
    // Tính Top Rider tái phạm nhiều lần nhất trong tập đang lọc
    const repeatMap = {};
    list.forEach(x => {
      const k = x.id || x.name;
      if (!repeatMap[k]) repeatMap[k] = { id: x.id, name: x.name, quan: x.quan, count: 0, totalSl: 0 };
      repeatMap[k].count++;
      repeatMap[k].totalSl += (x.soLuong || 0);
    });
    const topRepeat = Object.values(repeatMap).sort((a, b) => b.count - a.count || b.totalSl - a.totalSl).slice(0, 5);
    const topRepeatHtml = topRepeat.length > 0
      ? topRepeat.map((r, i) => `<span class="badge bg-danger-subtle text-danger border border-danger-subtle py-1 px-2" style="cursor:pointer;" onclick="document.getElementById('txtSearchVpHist').value='${escPerfHtml(r.id || r.name)}'; window.locVaVeLichSuViPham();">#${i + 1} <b>${escPerfHtml(r.name)}</b>: ${r.count} lượt (${r.totalSl} đơn)</span>`).join('')
      : '<span class="text-muted">Chưa có dữ liệu tái phạm</span>';

    sumWrap.innerHTML = `
      <div class="col-6 col-md-3"><div class="sheet-kpi-card sheet-kpi-total"><div class="sheet-kpi-title text-danger">BẢN GHI VI PHẠM</div><div class="sheet-kpi-val text-danger">${list.length.toLocaleString('vi-VN')}</div><div class="sheet-kpi-sub">Trên ${uniqueDates} ngày đã lưu</div></div></div>
      <div class="col-6 col-md-3"><div class="sheet-kpi-card perf-kpi-warn-amber"><div class="sheet-kpi-title text-warning-emphasis">SỐ RIDER LIÊN QUAN</div><div class="sheet-kpi-val" style="color:#d97706;">${uniqueRiders}</div><div class="sheet-kpi-sub">Tổng SL đơn: ${totalSl.toLocaleString('vi-VN')}</div></div></div>
      <div class="col-12 col-md-6"><div class="bg-white rounded-3 border p-2 h-100 d-flex flex-column justify-content-center"><div class="small fw-bold text-danger mb-1"><i class="bi bi-fire me-1"></i>Top Rider tái phạm nhiều nhất (bấm tên để lọc):</div><div class="d-flex flex-wrap gap-1">${topRepeatHtml}</div></div></div>`;
  }

  const tbody = document.getElementById('tbodyViPhamHistList');
  if (!tbody) return;
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="12" class="py-4 text-muted">Chưa có bản ghi vi phạm nào khớp bộ lọc. Bấm <b>"Chốt lưu hôm nay ngay"</b> ở góc trên để lưu đợt đầu tiên lên Sheet!</td></tr>`;
    return;
  }
  window._vpHistRenderedMap = {};
  tbody.innerHTML = list.slice(0, 500).map((it, idx) => {
    window._vpHistRenderedMap[idx] = it;
    const caBadge = (it.ca || '').includes('2') ? 'badge-cot2' : 'badge-cot1';
    const loaiCls = it.loai === 'Quét ngoài kho' ? 'bg-warning text-dark' : (it.loai === 'BK chưa quét' ? 'bg-info text-dark' : 'bg-danger text-white');
    const cntOrders = (it.maDonList || []).length;
    const reasonSummaryShort = it.lyDoDonStr ? it.lyDoDonStr.split('|')[0].trim() : '';
    const maDonBtnHtml = cntOrders > 0
      ? `<button type="button" class="btn btn-xs btn-outline-primary fw-bold py-0 px-2" style="font-size:11px;" onclick="window.xemMaDonViPhamDaLuu(${idx})"><i class="bi bi-box-seam me-1"></i>${cntOrders} mã đơn</button>`
      : '<span class="text-muted small">—</span>';
    return `
      <tr>
        <td class="text-muted">${idx + 1}</td>
        <td class="fw-bold text-dark">${escPerfHtml(it.ngay)}<div class="text-muted" style="font-size:10px;">${escPerfHtml(it.gioChot)}</div></td>
        <td><span class="badge ${loaiCls}">${escPerfHtml(it.loai)}</span></td>
        <td class="text-start">
          <div class="fw-bold text-dark perf-rider-name-safe">${escPerfHtml(it.name)}</div>
          <div class="text-primary fw-semibold" style="font-size:0.68rem;">${escPerfHtml(it.id)}</div>
        </td>
        <td><span class="badge ${caBadge}">${escPerfHtml(it.ca)}</span></td>
        <td class="small fw-semibold text-secondary">${escPerfHtml(rutGonTenQuanPerf(it.quan))}</td>
        <td><span class="badge bg-danger px-2">${it.soLuong}</span></td>
        <td class="fw-semibold">${it.tongDon || '—'}</td>
        <td class="text-start small">
          <div>${escPerfHtml(it.chiTiet)}</div>
          ${reasonSummaryShort ? `<div class="text-danger fw-semibold mt-1" style="font-size:10.5px;">${escPerfHtml(reasonSummaryShort.slice(0, 140))}${reasonSummaryShort.length > 140 ? '…' : ''}</div>` : ''}
        </td>
        <td>${maDonBtnHtml}</td>
        <td>${renderBadgeMucDoPerf(it.mucDo, it.levelKey)}</td>
        <td class="small text-muted">${escPerfHtml(it.nguonLuu)}</td>
      </tr>`;
  }).join('');
};

window.xemMaDonViPhamDaLuu = function(idx) {
  const it = window._vpHistRenderedMap && window._vpHistRenderedMap[idx];
  if (!it) return;
  let modalEl = document.getElementById('modalChiTietMaDonViPhamLuu');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalChiTietMaDonViPhamLuu" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header bg-dark text-white py-2 px-3">
              <h6 class="modal-title fw-bold mb-0" id="titleModalMaDonVpLuu"></h6>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 bg-light" id="bodyModalMaDonVpLuu"></div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalChiTietMaDonViPhamLuu');
  }
  const orders = it.maDonList || [];
  const detailMap = {};
  const rawDetail = String(it.lyDoDonStr || '');
  const perOrderPart = rawDetail.includes('|') ? rawDetail.split('|').slice(1).join('|') : rawDetail;
  perOrderPart.split(';').forEach(seg => {
    const m = seg.trim().match(/^([A-Z0-9_-]{6,25})\s*(?::|\()\s*(.+?)\)?$/i);
    if (m) detailMap[m[1].trim()] = m[2].trim();
  });
  window._lastVpSavedOrderIds = orders;

  document.getElementById('titleModalMaDonVpLuu').innerHTML = `<i class="bi bi-archive-fill text-warning me-2"></i>MÃ ĐƠN ĐÃ LƯU CỨNG — ${escPerfHtml(it.name)} (${escPerfHtml(it.id)}) • ${escPerfHtml(it.ngay)}`;
  document.getElementById('bodyModalMaDonVpLuu').innerHTML = `
    <div class="bg-white rounded-3 border p-2 px-3 mb-2 d-flex flex-wrap justify-content-between align-items-center gap-2 small">
      <div>
        <span class="badge bg-danger me-1">${escPerfHtml(it.loai)}</span>
        <b>${orders.length} mã đơn</b> • Giờ chốt: <b class="font-monospace">${escPerfHtml(it.gioChot)}</b> • Nguồn: <b>${escPerfHtml(it.nguonLuu)}</b>
      </div>
      <button type="button" class="btn btn-sm btn-primary fw-bold py-1 px-2" onclick="saoChepTextAnToanPerf((window._lastVpSavedOrderIds||[]).join('\\n'), '✅ Đã sao chép ' + (window._lastVpSavedOrderIds||[]).length + ' mã đơn để đối soát!')">
        <i class="bi bi-clipboard-check me-1"></i>Sao chép ${orders.length} mã đơn
      </button>
    </div>
    ${rawDetail.includes('|') ? `<div class="alert alert-warning py-2 px-3 small mb-2"><b>Tổng hợp Lý do OH (cột F):</b> ${escPerfHtml(rawDetail.split('|')[0].trim())}</div>` : ''}
    <div class="table-responsive bg-white rounded-3 border" style="max-height:420px;">
      <table class="table table-sm table-hover align-middle mb-0" style="font-size:12.5px;">
        <thead class="table-dark sticky-top"><tr><th class="text-center" style="width:45px;">#</th><th>Mã Đơn (Shipment ID)</th><th>Lý do OH / Giờ quét chi tiết</th></tr></thead>
        <tbody>
          ${orders.map((sid, i) => {
            const spxHref = typeof window.kv2SpxOrderDetailUrl === 'function'
              ? window.kv2SpxOrderDetailUrl(sid)
              : `https://spx.shopee.vn/#/orderDetail/${encodeURIComponent(sid)}/order_info?originUrl=%2ForderTracking&module=am_hubDeliveryManagement&stationType=AM_HUB`;
            return `
            <tr>
              <td class="text-center text-muted">${i + 1}</td>
              <td class="font-monospace fw-bold text-primary"><a href="${escPerfHtml(spxHref)}" target="_blank" rel="noopener" class="text-decoration-none" title="Mở thẳng trang chi tiết đơn ${escPerfHtml(sid)} trên SPX">${escPerfHtml(sid)} <i class="bi bi-box-arrow-up-right" style="font-size:10px;"></i></a></td>
              <td class="small text-danger fw-semibold">${escPerfHtml(detailMap[sid] || '—')}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
  bootstrap.Modal.getOrCreateInstance(modalEl).show();
};

window.xuatExcelLichSuViPham = function() {
  const list = layDanhSachViPhamHistDaLoc();
  if (list.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify('Không có dữ liệu vi phạm để xuất Excel!', 'warning') : null);
  const hdrs = ['STT', 'Ngày', 'Giờ chốt', 'Loại vi phạm', 'Mã Rider', 'Họ và tên', 'Ca', 'Quận', 'Số lượng vi phạm', 'Tổng đơn', 'Tỷ lệ / Chi tiết', 'Mức độ', 'Nguồn lưu', 'Mã đơn vi phạm (Lưu cứng)', 'Lý do OH / Chi tiết đơn'];
  const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [hdrs.map(escCsv).join(','), ...list.map((r, i) => [i + 1, r.ngay, r.gioChot, r.loai, r.id, r.name, r.ca, r.quan, r.soLuong, r.tongDon, r.chiTiet, r.mucDo, r.nguonLuu, r.maDonStr || '', r.lyDoDonStr || ''].map(escCsv).join(','))].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `LichSu_ViPham_KV2_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  if (typeof kv2Notify === 'function') kv2Notify(`✅ Đã xuất Excel (.csv) gồm ${list.length} bản ghi vi phạm (kèm mã đơn)!`, 'success');
};

window.copyLichSuViPhamZalo = function() {
  const list = layDanhSachViPhamHistDaLoc();
  if (list.length === 0) return (typeof kv2Notify === 'function' ? kv2Notify('Không có dữ liệu vi phạm để sao chép!', 'info') : null);
  const lines = [
    `🗄️ BÁO CÁO LỊCH SỬ VI PHẠM KV2 (${list.length} bản ghi${viPhamHistFilter.loai !== 'ALL' ? ' • ' + viPhamHistFilter.loai : ''})`,
    ...list.slice(0, 25).map((r, i) => `${i + 1}. [${r.ngay}] ${r.name} (${r.id} • ${r.ca} • ${rutGonTenQuanPerf(r.quan)}) — ${r.loai}: ${r.soLuong} đơn (${r.chiTiet})`),
    `🔗 Xem chi tiết Sheet: ${globalViPhamHistData?.sheetUrl || ''}`
  ];
  saoChepTextAnToanPerf(lines.join('\n'), `✅ Đã sao chép ${Math.min(list.length, 25)} dòng Lịch sử Vi phạm — Dán Zalo!`);
};

function locDanhSachRiderPerf(list) {
  const kw = (document.getElementById('perfSearch')?.value || '').trim().toLowerCase();
  const quanFilter = document.getElementById('perfFilterQuan')?.value || 'ALL';
  const statusFilter = document.getElementById('perfFilterStatus')?.value || 'ALL';

  return (list || []).filter(r => {
    const matchKw = !kw || `${r.id} ${r.name} ${r.quanGiao}`.toLowerCase().includes(kw);
    let matchQuan = true;
    if (quanFilter !== 'ALL') {
      if (quanFilter === 'Chưa phân tuyến') {
        matchQuan = r.baseQuan === 'Chưa phân tuyến' || r.baseQuan === 'Backup (BK)' || (r.quanGiao || '').includes('BK');
      } else {
        matchQuan = r.baseQuan === quanFilter || (r.quanGiao || '').includes(quanFilter);
      }
    }
    let matchStatus = true;
    if (statusFilter === 'HAS_ONHOLD') matchStatus = r.onHold > 0;
    else if (statusFilter === 'HAS_DELIVERING') matchStatus = r.delivering > 0;
    else if (statusFilter === 'DONE_100') matchStatus = r.assigned > 0 && r.delivered === r.assigned;

    return matchKw && matchQuan && matchStatus;
  });
}

function rutGonTenQuanPerf(qStr) {
  return (qStr || '—')
    .replace(/^Quận\s+/i, 'Q.')
    .replace(/Bình Thạnh/i, 'B.Thạnh')
    .replace(/Chưa phân tuyến/i, 'Chưa PT')
    .replace(/Backup \(BK\)/i, 'BK');
}

function veMotBangCaPerf(tbodyId, badgeId, rawList, labelTongCa, caCode) {
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;

  const filtered = locDanhSachRiderPerf(rawList);
  const badgeEl = document.getElementById(badgeId);
  if (badgeEl) badgeEl.innerText = `${filtered.length} Rider`;

  const sumAssigned = filtered.reduce((s, i) => s + i.assigned, 0);
  const sumDelivered = filtered.reduce((s, i) => s + i.delivered, 0);
  const sumDelivering = filtered.reduce((s, i) => s + i.delivering, 0);
  const sumOnHold = filtered.reduce((s, i) => s + i.onHold, 0);
  const sumRate = sumAssigned > 0 ? `${((sumDelivered / sumAssigned) * 100).toFixed(1)}%` : '0.0%';

  let html = `
    <tr class="perf-summary-row">
      <td colspan="2" class="text-start ps-2 text-truncate">${labelTongCa} (${filtered.length})</td>
      <td>—</td>
      <td><span class="perf-num-btn bg-white text-dark border" onclick="window.xemChiTietDonPerformance('ALL', '${labelTongCa}', 'ALL', '${caCode}')">${sumAssigned.toLocaleString('vi-VN')}</span></td>
      <td><span class="perf-num-btn bg-success text-white" onclick="window.xemChiTietDonPerformance('ALL', '${labelTongCa} - DELIVERED', 'DELIVERED', '${caCode}')">${sumDelivered.toLocaleString('vi-VN')}</span></td>
      <td><span class="perf-num-btn bg-warning text-dark" onclick="window.xemChiTietDonPerformance('ALL', '${labelTongCa} - DELIVERING', 'DELIVERING', '${caCode}')">${sumDelivering.toLocaleString('vi-VN')}</span></td>
      <td><span class="perf-num-btn bg-danger text-white" onclick="window.xemChiTietDonPerformance('ALL', '${labelTongCa} - ON-HOLD', 'ON_HOLD', '${caCode}')">${sumOnHold.toLocaleString('vi-VN')}</span></td>
      <td class="font-monospace" style="font-size:0.7rem;">${sumRate}</td>
    </tr>`;

  if (filtered.length === 0) {
    html += `<tr><td colspan="8" class="py-4 text-muted">Không có Rider phù hợp bộ lọc</td></tr>`;
    tbody.innerHTML = html;
    return;
  }

  filtered.forEach((r, idx) => {
    const safeTitle = `${r.id} - ${r.name} (${r.ca} • ${r.quanGiao})`.replace(/'/g, "\\'");
    const rateColor = r.rate >= 90 ? 'bg-success text-white' : (r.rate >= 70 ? 'bg-warning text-dark' : 'bg-danger-subtle text-danger border border-danger-subtle');
    const quanBadgeCls = r.baseQuan === 'Quận 2' ? 'text-primary' : (r.baseQuan === 'Quận 4' ? 'text-warning text-dark' : (r.baseQuan === 'Quận 7' ? 'text-info text-dark' : (r.baseQuan === 'Quận 9' ? 'text-success' : (r.baseQuan === 'Bình Thạnh' ? 'text-danger' : 'text-secondary'))));
    const quanShort = rutGonTenQuanPerf(r.quanGiao);

    const nkBadgeHtml = (r.ngoaiKhoCount && r.ngoaiKhoCount > 0)
      ? ` <span class="badge bg-warning text-dark border border-warning ms-1" style="font-size:0.6rem; padding:1px 4px;" title="Quét ngoài kho / trễ COT (muộn nhất: ${escPerfHtml(r.gioQuetMuonNhat || '—')})" onclick="event.stopPropagation(); window.xemChiTietDonPerformance('${r.id}', '${safeTitle} - QUÉT NGOÀI KHO', 'NGOAI_KHO')">⚠️ ${r.ngoaiKhoCount} NK</span>`
      : '';

    html += `
      <tr class="perf-rider-row" onclick="window.xemChiTietDonPerformance('${r.id}', '${safeTitle}', 'ALL')">
        <td class="text-muted small">${idx + 1}</td>
        <td class="text-start" style="max-width:0;" title="${escPerfHtml(r.id)} - ${escPerfHtml(r.name)}">
          <div class="fw-bold text-dark perf-rider-name-safe">${escPerfHtml(r.name)}</div>
          <div class="font-monospace text-primary fw-semibold d-flex align-items-center flex-wrap gap-1" style="font-size:0.67rem; line-height:1.25;"><span>${escPerfHtml(r.id)}</span>${nkBadgeHtml}</div>
        </td>
        <td class="fw-semibold text-truncate ${quanBadgeCls}" title="${r.quanGiao}">${quanShort}</td>
        <td class="font-monospace fw-bold">
          <span class="perf-num-btn bg-light border text-dark" onclick="event.stopPropagation(); window.xemChiTietDonPerformance('${r.id}', '${safeTitle}', 'ALL')">${r.assigned}</span>
        </td>
        <td class="font-monospace fw-bold">
          <span class="perf-num-btn ${r.delivered > 0 ? 'bg-success-subtle text-success border border-success-subtle' : 'text-muted'}" onclick="event.stopPropagation(); window.xemChiTietDonPerformance('${r.id}', '${safeTitle}', 'DELIVERED')">${r.delivered}</span>
        </td>
        <td class="font-monospace fw-bold">
          <span class="perf-num-btn ${r.delivering > 0 ? 'bg-warning-subtle text-dark border border-warning' : 'text-muted'}" onclick="event.stopPropagation(); window.xemChiTietDonPerformance('${r.id}', '${safeTitle}', 'DELIVERING')">${r.delivering}</span>
        </td>
        <td class="font-monospace fw-bold">
          <span class="perf-num-btn ${r.onHold > 0 ? 'bg-danger text-white shadow-sm' : 'text-muted'}" onclick="event.stopPropagation(); window.xemChiTietDonPerformance('${r.id}', '${safeTitle}', 'ON_HOLD')">${r.onHold}</span>
        </td>
        <td>
          <span class="badge ${rateColor} font-monospace px-1" style="font-size:0.68rem;">${r.rateStr}</span>
        </td>
      </tr>`;
  });

  tbody.innerHTML = html;
}

window.renderBangPerformanceHaiCa = function() {
  if (!globalPerformanceData) return;
  veMotBangCaPerf('tbodyPerfCot1', 'badgeCountRdCot1', globalPerformanceData.caSangList || [], 'TỔNG CA SÁNG', 'COT 1');
  veMotBangCaPerf('tbodyPerfCot2', 'badgeCountRdCot2', globalPerformanceData.caChieuList || [], 'TỔNG CA CHIỀU', 'COT 2');
};

// 3. XEM CHI TIẾT MÃ ĐƠN CỦA TỪNG RIDER TRONG PERFORMANCE TODAY
window.xemChiTietDonPerformance = async function(riderId, titleLabel, defaultStatus = 'ALL', caFilter = 'ALL') {
  khoiTaoGiaoDienPerformanceDOM();
  const modalEl = document.getElementById('modalChiTietDonPerformance');
  if (!modalEl) return;

  document.getElementById('titleModalDonPerf').innerHTML = `<i class="bi bi-person-badge-fill me-1"></i>CHI TIẾT ĐƠN HÀNG: ${titleLabel}`;
  document.getElementById('tbodyModalDonPerf').innerHTML = '<tr><td colspan="9" class="py-4 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải danh sách mã đơn...</td></tr>';
  const searchInp = document.getElementById('txtSearchOrderPerfModal');
  if (searchInp) searchInp.value = '';

  bootstrap.Modal.getOrCreateInstance(modalEl).show();

  try {
    const isAllMode = String(riderId || '').toUpperCase() === 'ALL';
    const modeQuery = (defaultStatus === 'NGOAI_KHO' || defaultStatus === 'CROSS_AREA' || (isAllMode && defaultStatus === 'TRE_COT'))
      ? `&mode=${encodeURIComponent(defaultStatus)}`
      : '';
    const res = await fetch(`${window.API_BASE}/performance-rider-orders?riderId=${encodeURIComponent(riderId)}&ca=${encodeURIComponent(caFilter)}${modeQuery}&_t=${Date.now()}`, { cache: 'no-store' });
    const data = await res.json();
    let orders = (data && Array.isArray(data.orders)) ? data.orders : [];
    if (defaultStatus === 'HV') {
      orders = orders.filter(o => (o.isHv || '').toLowerCase() === 'yes');
      defaultStatus = 'ALL';
    }
    if (defaultStatus === 'CROSS_AREA') {
      defaultStatus = 'ALL';
    }
    currentPerfModalOrders = orders;

    document.getElementById('cntPerfModalAll').innerText = orders.length;
    document.getElementById('cntPerfModalDeliv').innerText = orders.filter(o => o.statusBucket === 'DELIVERED').length;
    document.getElementById('cntPerfModalIng').innerText = orders.filter(o => o.statusBucket === 'DELIVERING').length;
    document.getElementById('cntPerfModalHold').innerText = orders.filter(o => o.statusBucket === 'ON_HOLD').length;
    const tcCntEl = document.getElementById('cntPerfModalTc');
    if (tcCntEl) tcCntEl.innerText = orders.filter(o => o.isTreCot || o.isNgoaiKho).length;
    const nkCntEl = document.getElementById('cntPerfModalNk');
    if (nkCntEl) nkCntEl.innerText = orders.filter(o => o.isNgoaiKho).length;

    window.locTrangThaiDonTrongModalPerf(defaultStatus);
  } catch (e) {
    document.getElementById('tbodyModalDonPerf').innerHTML = `<tr><td colspan="9" class="py-4 text-danger">Lỗi tải đơn hàng: ${e.message}</td></tr>`;
  }
};

window.locTrangThaiDonTrongModalPerf = function(statusKey) {
  currentPerfModalStatusFilter = statusKey;
  document.querySelectorAll('#btnGroupFilterStatusPerf button').forEach(btn => {
    const st = btn.getAttribute('data-status');
    if (st === statusKey) {
      if (st === 'DELIVERED') btn.className = 'btn btn-success fw-bold';
      else if (st === 'DELIVERING') btn.className = 'btn btn-warning text-dark fw-bold';
      else if (st === 'ON_HOLD') btn.className = 'btn btn-danger fw-bold';
      else if (st === 'TRE_COT') btn.className = 'btn btn-warning text-dark border-danger fw-bold';
      else if (st === 'NGOAI_KHO') btn.className = 'btn btn-dark fw-bold';
      else btn.className = 'btn btn-primary fw-bold';
    } else {
      if (st === 'DELIVERED') btn.className = 'btn btn-outline-success fw-bold';
      else if (st === 'DELIVERING') btn.className = 'btn btn-outline-warning text-dark fw-bold';
      else if (st === 'ON_HOLD') btn.className = 'btn btn-outline-danger fw-bold';
      else if (st === 'TRE_COT') btn.className = 'btn btn-outline-warning text-dark fw-bold';
      else if (st === 'NGOAI_KHO') btn.className = 'btn btn-outline-dark fw-bold';
      else btn.className = 'btn btn-outline-primary fw-bold';
    }
  });
  window.veBangDonTrongModalPerf();
};

window.veBangDonTrongModalPerf = function() {
  const tbody = document.getElementById('tbodyModalDonPerf');
  if (!tbody) return;

  const kw = (document.getElementById('txtSearchOrderPerfModal')?.value || '').trim().toLowerCase();
  const filtered = (currentPerfModalOrders || []).filter(o => {
    const matchSt = currentPerfModalStatusFilter === 'ALL'
      || (currentPerfModalStatusFilter === 'NGOAI_KHO'
          ? Boolean(o.isNgoaiKho)
          : (currentPerfModalStatusFilter === 'TRE_COT'
              ? Boolean(o.isTreCot || o.isNgoaiKho)
              : o.statusBucket === currentPerfModalStatusFilter));
    const matchKw = !kw || `${o.shipmentId} ${o.zoneId} ${o.quan} ${o.phuong} ${o.driverName} ${o.onHoldReason} ${o.rawStatus} ${o.ngoaiKhoRule || ''}`.toLowerCase().includes(kw);
    return matchSt && matchKw;
  });

  currentPerfShipmentIds = filtered.map(o => o.shipmentId).filter(Boolean);

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="py-4 text-muted">Không có mã đơn nào trong mục này</td></tr>';
    return;
  }

  let html = '';
  filtered.forEach((o, idx) => {
    const isHv = (o.isHv || '').toLowerCase() === 'yes';
    const stBadge = o.statusBucket === 'DELIVERED'
      ? '<span class="badge bg-success">Delivered</span>'
      : (o.statusBucket === 'DELIVERING' ? '<span class="badge bg-warning text-dark">Delivering</span>' : `<span class="badge bg-danger">${o.rawStatus || 'On-Hold'}</span>`);
    const loaiBadge = `<span class="badge ${o.loaiHang === 'MP' ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-secondary-subtle text-secondary border'}">${o.loaiHang}</span>${isHv ? ' <span class="badge bg-danger text-white">HV</span>' : ''}`;
    const timeStr = o.statusBucket === 'ON_HOLD' ? (o.onHoldTime || o.deliveringTime || o.receivedTime) : (o.deliveringTime || o.receivedTime);
    const tc = o.transferCheck || null;
    const transferBadgeHtml = tc
      ? (tc.hasDeliveryTransfer === true
          ? `<div class="mt-1"><span class="badge bg-success text-white" style="font-size:0.64rem;" title="Chuyển đơn lúc ${escPerfHtml(tc.transferTime || '')}">✅ Có LMHub_Delivery_transfer</span></div>`
          : (tc.hasDeliveryTransfer === false
              ? `<div class="mt-1"><span class="badge bg-danger text-white" style="font-size:0.64rem;">🚨 KHÔNG có Transfer — Vi phạm thật</span></div>`
              : ''))
      : '';
    const nkFlagHtml = o.isNgoaiKho
      ? `<div class="mt-1"><span class="badge bg-danger text-white" style="font-size:0.64rem;">🚨 ${escPerfHtml(o.ngoaiKhoRule || 'Trễ COT + Ngoài kho')}</span></div>${transferBadgeHtml}`
      : (o.isTreCot
          ? `<div class="mt-1"><span class="badge bg-warning text-dark border border-warning" style="font-size:0.64rem;">⏰ ${escPerfHtml(o.ngoaiKhoRule || 'Trễ COT')}</span></div>${transferBadgeHtml}`
          : transferBadgeHtml);
    const spxOrderUrl = typeof window.kv2SpxOrderDetailUrl === 'function'
      ? window.kv2SpxOrderDetailUrl(o.shipmentId)
      : `https://spx.shopee.vn/#/orderDetail/${encodeURIComponent(o.shipmentId || '')}/order_info?originUrl=%2ForderTracking&module=am_hubDeliveryManagement&stationType=AM_HUB`;
    const isStaffViewer = String(window.currentUser?.role || '').toUpperCase() !== 'RIDER';
    const orderIdCellHtml = isStaffViewer && o.shipmentId
      ? `<a href="${escPerfHtml(spxOrderUrl)}" target="_blank" rel="noopener" class="text-decoration-none ${o.statusBucket === 'ON_HOLD' ? 'text-danger' : 'text-primary'}" title="Mở thẳng trang chi tiết đơn ${escPerfHtml(o.shipmentId)} trên SPX">${escPerfHtml(o.shipmentId)} <i class="bi bi-box-arrow-up-right" style="font-size:10px;"></i></a>`
      : escPerfHtml(o.shipmentId);

    html += `
      <tr class="${tc && tc.hasDeliveryTransfer === true ? 'table-success bg-opacity-25' : (o.isNgoaiKho ? 'table-danger' : (isHv ? 'table-warning' : ''))}">
        <td class="text-muted small">${idx + 1}</td>
        <td class="font-monospace fw-bold ${o.statusBucket === 'ON_HOLD' ? 'text-danger' : 'text-primary'}">${orderIdCellHtml}</td>
        <td>${stBadge}</td>
        <td>${loaiBadge}</td>
        <td class="font-monospace small">${o.zoneId || '—'}</td>
        <td class="text-start small fw-semibold">${o.quan} ${o.phuong ? '• ' + o.phuong : ''}</td>
        <td class="text-start small">${o.driverName} <span class="text-muted font-monospace">(${o.driverId})</span></td>
        <td class="font-monospace small ${o.isNgoaiKho ? 'text-danger fw-bold' : 'text-muted'}">${timeStr || '—'}${nkFlagHtml}</td>
        <td class="text-start small text-danger fw-semibold">${o.onHoldReason || ''}</td>
      </tr>`;
  });
  tbody.innerHTML = html;
};

window.copyMaDonPerformanceModal = function() {
  if (!currentPerfShipmentIds || currentPerfShipmentIds.length === 0) {
    alert('Không có mã đơn để sao chép!');
    return;
  }
  navigator.clipboard.writeText(currentPerfShipmentIds.join('\n'))
    .then(() => alert(`✅ Đã sao chép ${currentPerfShipmentIds.length} mã đơn vào bộ nhớ tạm!`))
    .catch(err => alert('Lỗi sao chép: ' + err));
};

// 4. QUẢN LÝ PHƯỜNG LẤY HÀNG (BK) TRONG TAB PERFORMANCE
window.loadThongKeChuaCoPick = function() {
  const lbl = document.getElementById('lblCountChuaCoPick');
  const vungDanhSach = document.getElementById('vungRiderChuaCoPick');

  if (typeof ridersData === 'undefined' || ridersData.length === 0) {
    if (lbl) lbl.innerText = 'Đang chờ tải...';
    return;
  }

  const now = new Date();
  const todayStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}`;

  let countCot1 = 0;
  let countCot2 = 0;
  let riderChuaPick = [];

  ridersData.forEach(rd => {
    let isOff = false;
    if (typeof dateHeadersGlobal !== 'undefined') {
      const dh = dateHeadersGlobal.find(d => d.date.includes(todayStr));
      if (dh && rd.dailySchedule && rd.dailySchedule[dh.date]) {
        if (rd.dailySchedule[dh.date].toLowerCase().includes('off')) isOff = true;
      }
    }
    if (isOff) return;

    const isBackup = (rd.quanDeli || '').toUpperCase().includes('BK') || rd.isBackup;
    const noPickRoute = !rd.tuyenPick || rd.tuyenPick.trim() === '' || rd.tuyenPick === '-';

    if (isBackup || noPickRoute) {
      if (rd.ca.includes('1')) countCot1++;
      if (rd.ca.includes('2')) countCot2++;
      riderChuaPick.push(rd);
    }
  });

  if (lbl) {
    lbl.innerHTML = `<span class="text-danger">${riderChuaPick.length} RD</span> (C1: ${countCot1} | C2: ${countCot2})`;
  }

  if (vungDanhSach) {
    if (riderChuaPick.length === 0) {
      vungDanhSach.innerHTML = '<div class="text-center py-5 text-muted"><i class="bi bi-check-circle-fill text-success fs-1 d-block mb-2"></i>Tuyệt vời! Tất cả Rider đi làm hôm nay đều đã có tuyến lấy hàng.</div>';
      return;
    }

    const grouped = { 'COT 1': {}, 'COT 2': {} };
    riderChuaPick.forEach(rd => {
      const caKey = rd.ca.includes('1') ? 'COT 1' : (rd.ca.includes('2') ? 'COT 2' : 'KHÁC');
      if (!grouped[caKey]) grouped[caKey] = {};

      const quanGoc = (rd.quanDeli && !rd.quanDeli.toUpperCase().includes('BK')) ? rd.quanDeli : (rd.quanPick || 'KHU VỰC BACKUP');
      if (!grouped[caKey][quanGoc]) grouped[caKey][quanGoc] = [];
      grouped[caKey][quanGoc].push(rd);
    });

    let htmlList = '<div class="accordion" id="accChuaPick">';
    let accIdx = 0;

    ['COT 1', 'COT 2'].forEach(caKey => {
      const quanGroups = grouped[caKey];
      if (Object.keys(quanGroups).length === 0) return;

      const caBg = caKey === 'COT 1' ? 'bg-primary text-white' : 'bg-warning text-dark';
      htmlList += `<div class="fw-bold ${caBg} px-2 py-1 mb-2 rounded shadow-sm" style="font-size:13px;">${caKey}</div>`;

      Object.keys(quanGroups).forEach(quan => {
        const rds = quanGroups[quan];
        htmlList += `
          <div class="accordion-item border-0 shadow-sm mb-2 rounded overflow-hidden">
            <h2 class="accordion-header">
              <button class="accordion-button collapsed py-2 bg-light fw-bold text-dark" type="button" data-bs-toggle="collapse" data-bs-target="#collapsePick_${accIdx}" style="font-size: 12px;">
                <i class="bi bi-geo-alt-fill text-danger me-1"></i>${quan}
                <span class="badge bg-danger ms-auto rounded-pill">${rds.length} Rider</span>
              </button>
            </h2>
            <div id="collapsePick_${accIdx}" class="accordion-collapse collapse" data-bs-parent="#accChuaPick">
              <div class="accordion-body p-0">
                <table class="table table-hover table-sm align-middle mb-0" style="font-size:11.5px;">
                  <tbody>`;
        rds.forEach(rd => {
          const bkBadge = (rd.quanDeli || '').toUpperCase().includes('BK') || rd.isBackup ? '<span class="badge bg-success ms-1" style="font-size:9px;">BK</span>' : '';
          htmlList += `
            <tr>
              <td class="fw-bold text-primary font-monospace ps-2" style="width:65px;">${rd.id}</td>
              <td class="fw-bold text-dark">${rd.name} ${bkBadge}</td>
              <td class="text-end text-muted pe-2 fst-italic">P.${rd.phuongDeli || rd.phuongPick || '-'}</td>
            </tr>`;
        });
        htmlList += `</tbody></table></div></div></div>`;
        accIdx++;
      });
    });
    htmlList += '</div>';
    vungDanhSach.innerHTML = htmlList;
  }
};

window.moModalPhanPhuongPick = function() {
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPhanPhuongPick')).show();
  window.loadThongKeChuaCoPick();

  const thead = document.getElementById('theadPickData');
  const tbody = document.getElementById('tbodyPickData');
  if (!thead || !tbody) return;

  thead.innerHTML = `
    <tr>
      <th style="width: 70px;">COT</th>
      <th style="width: 90px;">ID</th>
      <th class="text-start">TÊN RIDER (BK)</th>
      <th style="width: 130px;">QUẬN ĐI LÀM (H.NAY)</th>
      <th style="width: 90px;">PHƯỜNG</th>
      <th class="text-start">NOTE (TUYẾN LẤY)</th>
    </tr>
  `;

  if (typeof ridersData === 'undefined' || ridersData.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-danger">Đang chờ tải dữ liệu hệ thống... Vui lòng thử lại.</td></tr>`;
    return;
  }

  const now = new Date();
  const todayStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}`;

  const listBKTuyen = ridersData.filter(rd => {
    const isBK = (rd.quanDeli || '').toUpperCase().includes('BK');
    if (!isBK) return false;

    let sched = '';
    if (typeof dateHeadersGlobal !== 'undefined') {
      const dh = dateHeadersGlobal.find(d => d.date.includes(todayStr));
      if (dh && rd.dailySchedule && rd.dailySchedule[dh.date]) {
        sched = rd.dailySchedule[dh.date].toUpperCase();
      }
    } else if (rd.dailySchedule && rd.dailySchedule[todayStr]) {
      sched = rd.dailySchedule[todayStr].toUpperCase();
    }

    if (sched.includes('QUẬN 2') || sched.includes('Q2')) rd.tempQuanGan = 'QUẬN 2';
    else if (sched.includes('QUẬN 4') || sched.includes('Q4')) rd.tempQuanGan = 'QUẬN 4';
    else if (sched.includes('QUẬN 7') || sched.includes('Q7')) rd.tempQuanGan = 'QUẬN 7';
    else if (sched.includes('QUẬN 9') || sched.includes('Q9')) rd.tempQuanGan = 'QUẬN 9';
    else if (sched.includes('BÌNH THẠNH') || sched.includes('BT')) rd.tempQuanGan = 'BÌNH THẠNH';
    else return false;

    return true;
  });

  if (listBKTuyen.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">Hôm nay (${todayStr}) không có Rider BK ngoài nào được gán Quận.</td></tr>`;
    return;
  }

  listBKTuyen.sort((a, b) => {
    if (a.ca !== b.ca) return a.ca.localeCompare(b.ca);
    return (a.tempQuanGan || '').localeCompare(b.tempQuanGan || '');
  });

  let tbHtml = '';
  listBKTuyen.forEach(rd => {
    const quanStr = rd.tempQuanGan || '—';
    const phuongStr = rd.phuongPick && rd.phuongPick !== '-' ? `P.${rd.phuongPick}` : '—';
    const noteStr = rd.tuyenPick && rd.tuyenPick !== '-' ? rd.tuyenPick : '—';
    const caBadge = rd.ca.includes('1') ? 'badge-cot1' : (rd.ca.includes('2') ? 'badge-cot2' : 'bg-secondary');

    tbHtml += `
      <tr>
        <td class="text-center"><span class="badge ${caBadge}">${rd.ca || '—'}</span></td>
        <td class="fw-bold text-primary font-monospace">${rd.id}</td>
        <td class="fw-bold text-dark text-start">${rd.name} <span class="badge bg-success ms-1" style="font-size:9px;">BK</span></td>
        <td class="fw-bold text-danger">${quanStr}</td>
        <td class="text-muted fw-semibold text-center">${phuongStr}</td>
        <td class="text-start small text-secondary">${noteStr}</td>
      </tr>
    `;
  });

  tbody.innerHTML = tbHtml;
};

// Tự động gán hàm loadPerformanceData khi trang nạp xong
const _perfLoaderRef = window.loadPerformanceData;
document.addEventListener('DOMContentLoaded', () => {
  khoiTaoGiaoDienPerformanceDOM();
  window.loadPerformanceData = _perfLoaderRef;
  const originalChuyenTab = window.chuyenTab;
  window.chuyenTab = function(tabId) {
    window.loadPerformanceData = _perfLoaderRef;
    if (typeof originalChuyenTab === 'function') originalChuyenTab(tabId);
    if (tabId === 'performance') {
      setTimeout(window.loadThongKeChuaCoPick, 400);
    }
  };
});