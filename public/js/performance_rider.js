// ================= MODULE PERFORMANCE TODAY & BẢNG ĐIỀU KHIỂN HIỆU SUẤT RIDER =================
if (typeof API_BASE === 'undefined') {
  window.API_BASE = '/api';
}

let globalPerformanceData = null;
let isPerfTwoColumnMode = true;
let currentPerfModalOrders = [];
let currentPerfModalStatusFilter = 'ALL';
let currentPerfShipmentIds = [];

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
        padding: 5px 4px !important;
        vertical-align: middle;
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
    </style>

    <!-- THANH CHUYỂN 2 CHẾ ĐỘ PERFORMANCE + QUẢN LÝ PHƯỜNG PICK -->
    <div id="perfModeSwitcherBar" class="canvas-pill-bar shadow-sm mb-3">
      <div class="d-flex flex-wrap align-items-center gap-2">
        <button type="button" class="canvas-pill-btn active" id="btnPerfModeToday" onclick="window.switchPerfMainMode('TODAY')">
          <i class="bi bi-speedometer2 me-1"></i>Performance Today (Live)
        </button>
        <button type="button" class="canvas-pill-btn" id="btnPerfModeHistory" onclick="window.switchPerfMainMode('HISTORY')">
          <i class="bi bi-graph-up-arrow me-1"></i>Bảng điều khiển hiệu suất (Tháng / Tuần / Ngày)
        </button>
      </div>
      <div class="d-flex flex-wrap align-items-center gap-2">
        <button type="button" class="btn btn-sm btn-outline-warning text-dark fw-semibold py-1 px-3 d-inline-flex align-items-center gap-2" style="background:#fffbeb; border-color:#fde68a;" onclick="moModalPhanPhuongPick()">
          <i class="bi bi-box-seam-fill text-warning"></i>
          <span>Phường Lấy Hàng (BK):</span>
          <span id="lblCountChuaCoPick" class="fw-bold">Đang đếm...</span>
        </button>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- CHẾ ĐỘ 1: PERFORMANCE TODAY (LIVE)                                        -->
    <!-- ========================================================================= -->
    <div id="vungPerfModeToday">
      <div class="sync-bar shadow-sm mb-2 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div class="d-flex align-items-center flex-wrap gap-2">
          <span class="badge bg-primary py-1 px-2"><i class="bi bi-speedometer2 me-1"></i>PERFORMANCE TODAY</span>
          <span class="text-muted small">Nạp lúc: <strong class="text-primary font-monospace" id="perfLastUpdateTime">—</strong></span>
          <span class="text-secondary small d-none d-sm-inline">(Nhấn vào Rider hoặc số đơn để xem mã đơn)</span>
        </div>
        <button type="button" class="btn btn-sm btn-primary fw-semibold py-1 px-3 shadow-sm" id="btnRefreshPerf" onclick="window.loadPerformanceData(true)">
          <i class="bi bi-arrow-repeat me-1"></i> Cập nhật ngay
        </button>
      </div>

      <!-- 5 THẺ KPI TỔNG QUAN PERFORMANCE TOÀN TRẠM -->
      <div class="row row-cols-2 row-cols-md-5 g-2 mb-2">
        <div class="col">
          <div class="sheet-kpi-card sheet-kpi-q2" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ RIDER KV2', 'ALL')">
            <div class="sheet-kpi-title"><span>TỔNG QUÉT (ASSIGNED)</span> <i class="bi bi-search"></i></div>
            <div class="sheet-kpi-val" id="perfKpiAssigned">0</div>
            <div class="sheet-kpi-sub" id="perfSubAssigned">0 Rider chạy đơn</div>
          </div>
        </div>
        <div class="col">
          <div class="sheet-kpi-card sheet-kpi-mp" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ ĐƠN ĐÃ GIAO (DELIVERED)', 'DELIVERED')">
            <div class="sheet-kpi-title"><span>DELIVERED (ĐÃ GIAO)</span> <i class="bi bi-search"></i></div>
            <div class="sheet-kpi-val text-success" id="perfKpiDelivered">0</div>
            <div class="sheet-kpi-sub" id="perfSubDelivered">Hoàn thành: 0.0%</div>
          </div>
        </div>
        <div class="col">
          <div class="sheet-kpi-card sheet-kpi-q4" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ ĐƠN ĐANG GIAO (DELIVERING)', 'DELIVERING')">
            <div class="sheet-kpi-title"><span>DELIVERING (ĐANG GIAO)</span> <i class="bi bi-search"></i></div>
            <div class="sheet-kpi-val" style="color:#b45309;" id="perfKpiDelivering">0</div>
            <div class="sheet-kpi-sub" id="perfSubDelivering">0.0% tổng đơn</div>
          </div>
        </div>
        <div class="col">
          <div class="sheet-kpi-card sheet-kpi-total" onclick="window.xemChiTietDonPerformance('ALL', 'TẤT CẢ ĐƠN ON-HOLD HÔM NAY', 'ON_HOLD')">
            <div class="sheet-kpi-title"><span>ON-HOLD (HÔM NAY)</span> <i class="bi bi-search"></i></div>
            <div class="sheet-kpi-val text-danger" id="perfKpiOnHold">0</div>
            <div class="sheet-kpi-sub" id="perfSubOnHold">0.0% tổng đơn</div>
          </div>
        </div>
        <div class="col-12 col-md">
          <div class="sheet-kpi-card sheet-kpi-hv" onclick="window.xemChiTietDonPerformance('ALL', 'ĐƠN HV ĐANG CHẠY', 'HV')">
            <div class="sheet-kpi-title"><span><i class="bi bi-shield-fill-exclamation text-warning me-1"></i>TỶ LỆ HOÀN THÀNH</span></div>
            <div class="sheet-kpi-val" id="perfKpiRate">0.0%</div>
            <div class="sheet-kpi-sub" id="perfSubRate">Sáng: 0.0% | Chiều: 0.0%</div>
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

      <!-- 2 BẢNG SONG SONG CA SÁNG & CA CHIỀU -->
      <div class="row g-2" id="rowHaiBangPerformance">
        <div class="col-12 col-xl-6" id="colPerfCot1">
          <div class="card shadow-sm border-0 h-100 overflow-hidden">
            <div class="perf-sheet-header-cot1 d-flex justify-content-between align-items-center">
              <span><i class="bi bi-sun-fill text-warning me-1"></i>CA SÁNG (COT 1)</span>
              <span class="badge bg-primary fw-bold" id="badgeCountRdCot1">0 Rider</span>
            </div>
            <div class="table-responsive" style="max-height: 680px;">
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
            <div class="table-responsive" style="max-height: 680px;">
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

// CHUYỂN GIỮA PERFORMANCE TODAY (LIVE) VÀ BẢNG ĐIỀU KHIỂN HIỆU SUẤT (THÁNG/TUẦN/NGÀY)
window.switchPerfMainMode = function(mode) {
  khoiTaoGiaoDienPerformanceDOM();
  currentPerfMainMode = mode;

  const vToday = document.getElementById('vungPerfModeToday');
  const vHist = document.getElementById('vungPerfModeHistory');
  const bToday = document.getElementById('btnPerfModeToday');
  const bHist = document.getElementById('btnPerfModeHistory');

  if (vToday) vToday.style.display = mode === 'TODAY' ? 'block' : 'none';
  if (vHist) vHist.style.display = mode === 'HISTORY' ? 'block' : 'none';
  if (bToday) bToday.classList.toggle('active', mode === 'TODAY');
  if (bHist) bHist.classList.toggle('active', mode === 'HISTORY');

  if (mode === 'HISTORY' && !globalPerfHistoryData) {
    window.loadPerformanceHistoryData(false);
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
                <div class="fw-bold text-dark" style="font-size:0.78rem; line-height:1.2;">${r.name}</div>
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
  if (btn && isManual) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang nạp...';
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
    const res = await fetch(`${window.API_BASE}/performance-data?_t=${Date.now()}`);
    const data = await res.json();
    if (data && data.success) {
      globalPerformanceData = data;
      if (typeof loadedTabs !== 'undefined') loadedTabs.performance = true;
      try {
        localStorage.setItem('KV2_LAST_VALID_PERF_V2', JSON.stringify(data));
      } catch (e) {}
      window.capNhatGiaoDienPerformance();
    }
  } catch (err) {
    console.error('Lỗi tải Performance:', err);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-arrow-repeat me-1"></i> Cập nhật ngay';
    }
    if (typeof window.loadThongKeChuaCoPick === 'function') window.loadThongKeChuaCoPick();
  }
};

window.capNhatGiaoDienPerformance = function() {
  khoiTaoGiaoDienPerformanceDOM();
  if (!globalPerformanceData) return;

  const d = globalPerformanceData;
  const t = d.tongToanTram || { assigned: 0, delivered: 0, delivering: 0, onHold: 0, rate: 0, riderCount: 0, hvCount: 0 };
  const c1 = d.tongCaSang || { rateStr: '0.0%' };
  const c2 = d.tongCaChieu || { rateStr: '0.0%' };

  const elTime = document.getElementById('perfLastUpdateTime');
  if (elTime) elTime.innerText = d.lastUpdate || new Date().toLocaleTimeString('vi-VN');

  const pct = (val) => t.assigned > 0 ? `${((val / t.assigned) * 100).toFixed(1)}% tổng đơn` : '0.0% tổng đơn';

  if (document.getElementById('perfKpiAssigned')) document.getElementById('perfKpiAssigned').innerText = (t.assigned || 0).toLocaleString('vi-VN');
  if (document.getElementById('perfSubAssigned')) document.getElementById('perfSubAssigned').innerText = `${t.riderCount || 0} Rider chạy đơn hôm nay`;

  if (document.getElementById('perfKpiDelivered')) document.getElementById('perfKpiDelivered').innerText = (t.delivered || 0).toLocaleString('vi-VN');
  if (document.getElementById('perfSubDelivered')) document.getElementById('perfSubDelivered').innerText = `Hoàn thành: ${t.rateStr || '0.0%'}`;

  if (document.getElementById('perfKpiDelivering')) document.getElementById('perfKpiDelivering').innerText = (t.delivering || 0).toLocaleString('vi-VN');
  if (document.getElementById('perfSubDelivering')) document.getElementById('perfSubDelivering').innerText = pct(t.delivering || 0);

  if (document.getElementById('perfKpiOnHold')) document.getElementById('perfKpiOnHold').innerText = (t.onHold || 0).toLocaleString('vi-VN');
  if (document.getElementById('perfSubOnHold')) document.getElementById('perfSubOnHold').innerText = pct(t.onHold || 0);

  if (document.getElementById('perfKpiRate')) document.getElementById('perfKpiRate').innerText = t.rateStr || '0.0%';
  if (document.getElementById('perfSubRate')) document.getElementById('perfSubRate').innerText = `Sáng: ${c1.rateStr || '0.0%'} | Chiều: ${c2.rateStr || '0.0%'}`;

  window.renderBangPerformanceHaiCa();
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

    html += `
      <tr class="perf-rider-row" onclick="window.xemChiTietDonPerformance('${r.id}', '${safeTitle}', 'ALL')">
        <td class="text-muted small">${idx + 1}</td>
        <td class="text-start text-truncate" title="${r.id} - ${r.name}">
          <div class="fw-bold text-dark text-truncate" style="line-height:1.15;">${r.name}</div>
          <div class="font-monospace text-primary fw-semibold" style="font-size:0.67rem; line-height:1.1;">${r.id}</div>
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
    const res = await fetch(`${window.API_BASE}/performance-rider-orders?riderId=${encodeURIComponent(riderId)}&ca=${encodeURIComponent(caFilter)}&_t=${Date.now()}`);
    const data = await res.json();
    let orders = (data && Array.isArray(data.orders)) ? data.orders : [];
    if (defaultStatus === 'HV') {
      orders = orders.filter(o => (o.isHv || '').toLowerCase() === 'yes');
      defaultStatus = 'ALL';
    }
    currentPerfModalOrders = orders;

    document.getElementById('cntPerfModalAll').innerText = orders.length;
    document.getElementById('cntPerfModalDeliv').innerText = orders.filter(o => o.statusBucket === 'DELIVERED').length;
    document.getElementById('cntPerfModalIng').innerText = orders.filter(o => o.statusBucket === 'DELIVERING').length;
    document.getElementById('cntPerfModalHold').innerText = orders.filter(o => o.statusBucket === 'ON_HOLD').length;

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
      else btn.className = 'btn btn-primary fw-bold';
    } else {
      if (st === 'DELIVERED') btn.className = 'btn btn-outline-success fw-bold';
      else if (st === 'DELIVERING') btn.className = 'btn btn-outline-warning text-dark fw-bold';
      else if (st === 'ON_HOLD') btn.className = 'btn btn-outline-danger fw-bold';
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
    const matchSt = currentPerfModalStatusFilter === 'ALL' || o.statusBucket === currentPerfModalStatusFilter;
    const matchKw = !kw || `${o.shipmentId} ${o.zoneId} ${o.quan} ${o.phuong} ${o.driverName} ${o.onHoldReason} ${o.rawStatus}`.toLowerCase().includes(kw);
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

    html += `
      <tr class="${isHv ? 'table-warning' : ''}">
        <td class="text-muted small">${idx + 1}</td>
        <td class="font-monospace fw-bold ${o.statusBucket === 'ON_HOLD' ? 'text-danger' : 'text-primary'}">${o.shipmentId}</td>
        <td>${stBadge}</td>
        <td>${loaiBadge}</td>
        <td class="font-monospace small">${o.zoneId || '—'}</td>
        <td class="text-start small fw-semibold">${o.quan} ${o.phuong ? '• ' + o.phuong : ''}</td>
        <td class="text-start small">${o.driverName} <span class="text-muted font-monospace">(${o.driverId})</span></td>
        <td class="font-monospace small text-muted">${timeStr || '—'}</td>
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