// ================= MODULE LỊCH XE & ĐỔ DATA SPX LÊN SHEET (GID=252177175) =================
if (typeof API_BASE === 'undefined') {
  window.API_BASE = '/api';
}

const LICH_XE_EXT_VER = '1.5.11';
const LICH_XE_CURRENT_STATION = '52-HCM SDD-01 Hub';
const LICH_XE_TARGET_STATUSES = [
  'FMHub_Received',
  'FMHub_Packed',
  'FMHub_Packing',
  'LMHub_Received',
  'LMHub_Packed',
  'LMHub_Packing',
  'Return_LMHub_Received'
];

let globalLichXeData = null;
let _lastRawSpxLichXeRows = [];
let parsedLichXeHeaders = [];
let parsedLichXeRows = [];
let isRecheckVisible = false;

function formatExcelSerialDateTimeClient(numVal) {
  const n = Number(numVal);
  if (isNaN(n) || n < 25000 || n > 90000) return String(numVal ?? '').trim();
  const dt = new Date(Math.round((n - 25569) * 86400 * 1000));
  if (isNaN(dt.getTime())) return String(numVal ?? '').trim();
  const pad = (x) => String(x).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())} ${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:${pad(dt.getUTCSeconds())}`;
}

function chuanHoaOExcelSpxClient(val, headerName) {
  if (val === undefined || val === null || val === '') return '';
  const hLower = String(headerName || '').trim().toLowerCase();
  const isTimeCol = /(time|date|ngày|giờ)/i.test(hLower);
  const isNumMeasureCol = /(weight|kg|length|width|height|volume|cbm|cod|price|amount|fee|qty|quantity)/i.test(hLower);

  if (isTimeCol) {
    if (val === 0 || String(val).trim() === '0') return '';
    if (typeof val === 'number' && val > 25000 && val < 90000) return formatExcelSerialDateTimeClient(val);
    const s = String(val).trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      const f = parseFloat(s);
      if (f > 25000 && f < 90000) return formatExcelSerialDateTimeClient(f);
    }
    return s;
  }

  if (isNumMeasureCol) {
    if (typeof val === 'number') return isNaN(val) ? '' : val;
    let s = String(val).trim();
    if (!s) return '';
    if (s.includes('.') && s.includes(',')) {
      s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (s.includes(',')) {
      s = s.replace(',', '.');
    }
    const n = parseFloat(s);
    return (!isNaN(n) && /^[-+]?\d+(\.\d+)?$/.test(s)) ? n : String(val).trim();
  }

  return String(val).trim();
}

function khoiTaoGiaoDienLichXeDOM() {
  const sec = document.getElementById('section-lichXe');
  if (!sec || document.getElementById('lichXeWrapper')) return;

  sec.innerHTML = `
    <div id="lichXeWrapper">
      <!-- HERO BANNER -->
      <div class="canvas-hero-banner shadow-sm mb-3">
        <div>
          <div class="fw-bold" style="font-size: 1.08rem; letter-spacing: 0.3px;">
            <i class="bi bi-truck text-warning me-2"></i>ĐIỀU PHỐI LỊCH XE &amp; TÍNH TẢI TRỌNG SOC
          </div>
          <div style="font-size: 0.78rem; color: #94a3b8; margin-top: 2px;">
            Chia luồng <b>HCM Mega SOC • BD B Mega SOC • SW SOC</b> • Danh sách xe từ cột S <b>DATA XE OUTBOUND</b>
          </div>
        </div>
        <div class="d-flex align-items-center flex-wrap gap-2">
          <span class="canvas-update-pill">
            <i class="bi bi-clock-history text-info"></i>
            <span id="lblLichXeLastUpdate">Đang tải dữ liệu...</span>
          </span>
          <button type="button" class="btn btn-sm btn-warning text-dark fw-bold" id="btnQuickSwapLichXeMode" onclick="window.switchLichXeSubMode(window._activeLichXeSubMode === 'TRIPS' ? 'LOAD' : 'TRIPS')">
            <i class="bi bi-list-columns-reverse me-1"></i>Chuyến Xe &amp; Bảng A →
          </button>
          <button type="button" class="btn btn-sm btn-outline-light fw-semibold" id="btnReloadLichXe" onclick="window.loadLichXeData(true)">
            <i class="bi bi-arrow-clockwise me-1"></i>Tải lại Sheet
          </button>
          <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte(window._activeLichXeSubMode === 'TRIPS' ? 'lichXeTrips' : 'lichXe', true)" title="Xem hướng dẫn mục Lịch Xe">?</button>
        </div>
      </div>

      <!-- BỘ CHỌN 2 TAB LỊCH XE GỌN CHO MOBILE (PC ĐÃ CÓ 2 TAB RIÊNG TRÊN SIDEBAR TRÁI) -->
      <div class="d-md-none bg-white border rounded-3 shadow-sm p-2 mb-2 d-flex align-items-center justify-content-between gap-2">
        <span class="small fw-bold text-dark"><i class="bi bi-truck text-primary me-1"></i>LỊCH XE:</span>
        <div class="btn-group btn-group-sm">
          <button type="button" class="btn btn-primary fw-bold" id="btnMobLxLoad" onclick="window.switchLichXeSubMode('LOAD')">⚖️ Tải Trọng</button>
          <button type="button" class="btn btn-outline-primary bg-white fw-bold" id="btnMobLxTrips" onclick="window.switchLichXeSubMode('TRIPS')">🚚 Chuyến Xe</button>
        </div>
      </div>

      <!-- TAB 1: ĐỔ DATA SPX + 4 KPI SOC + BẢNG CÂN ĐỐI TẢI TRỌNG & XE THIẾU -->
      <div id="vungLichXeModeLoad">
      <!-- KHỐI 1: ĐỔ DATA SPX LÊN SHEET DATA OUTBOUND (GID=252177175) -->
      <div class="card mb-3 overflow-hidden">
        <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <span class="canvas-icon-box" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;">
              <i class="bi bi-cloud-arrow-down-fill"></i>
            </span>
            <div>
              <div class="fw-bold text-dark" style="font-size:0.88rem;">
                Đổ Dữ Liệu SPX → Sheet DATA OUTBOUND
                <span class="badge bg-warning text-dark ms-1 font-monospace" style="font-size:0.7rem;">Station: ${LICH_XE_CURRENT_STATION}</span>
              </div>
              <div class="text-muted d-flex flex-wrap gap-1 mt-1" style="font-size:0.68rem;">
                ${LICH_XE_TARGET_STATUSES.map(st => `<span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace">${st}</span>`).join('')}
              </div>
            </div>
          </div>
          <div class="d-flex align-items-center flex-wrap gap-2">
            <button type="button" class="btn btn-sm btn-primary fw-bold px-3 shadow-sm" id="btnAutoDownDataLichXe" onclick="window.batDauTuDongDownDataLichXe(false)" title="Phương án 1: Cào API SPX full 52 cột (bảo toàn cột công thức BA). Nếu lỗi tự chuyển PA2 Extension.">
              <i class="bi bi-lightning-charge-fill text-warning me-1"></i>Cập nhật Lịch Xe (API → Ext)
            </button>
            <button type="button" class="btn btn-xs btn-outline-warning text-dark py-1 px-2 fw-bold" style="font-size:0.74rem;" onclick="window.batDauTuDongDownDataLichXe(true)" title="Chủ động chạy Phương án 2 bằng Chrome Extension">
              <i class="bi bi-puzzle-fill me-1"></i>PA2: Extension
            </button>
            <button type="button" class="btn btn-xs btn-outline-primary py-1 px-2 fw-semibold" style="font-size:0.74rem;" onclick="window.moModalCaiExtensionLichXe()">
              <i class="bi bi-download me-1"></i>Cài Ext v${LICH_XE_EXT_VER}
            </button>
            <button type="button" class="btn btn-xs btn-outline-secondary py-1 px-2 fw-semibold" style="font-size:0.74rem;" onclick="window.toggleUploadLichXe()" id="btnToggleUploadLichXe">
              <i class="bi bi-chevron-down"></i> Up file thủ công
            </button>
          </div>
        </div>

        <!-- THANH TIẾN TRÌNH ĐỔ DATA -->
        <div id="lichXeAutoProgressBox" class="px-3 py-2 bg-white border-bottom" style="display: none;">
          <div class="d-flex justify-content-between align-items-center mb-1" style="font-size:0.78rem;">
            <span class="fw-bold text-dark" id="lichXeProgressText">
              <span class="spinner-border spinner-border-sm text-primary me-1"></span>Đang khởi tạo...
            </span>
            <span class="badge bg-primary font-monospace" id="lichXeProgressPct">0%</span>
          </div>
          <div class="progress" style="height: 8px; border-radius: 999px; background-color: #e2e8f0;">
            <div id="lichXeProgressBar" class="progress-bar progress-bar-striped progress-bar-animated bg-primary" role="progressbar" style="width: 0%; transition: width 0.3s ease;"></div>
          </div>
        </div>

        <!-- KHUNG UP FILE THỦ CÔNG -->
        <div id="bodyUploadSpxLichXe" class="card-body p-3 bg-light" style="display: none;">
          <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
            <input type="file" id="inputFileSpxLichXe" class="form-control form-control-sm" style="max-width: 320px;" accept=".xlsx,.xls,.csv" onchange="window.xuLyChonFileSpxLichXe(event)">
            <select id="selModeUploadLichXe" class="form-select form-select-sm fw-semibold" style="width: 145px;">
              <option value="REPLACE" selected>Ghi đè mới</option>
              <option value="APPEND">Nối thêm dòng</option>
            </select>
            <button type="button" class="btn btn-sm btn-success fw-bold px-3" id="btnDayFileLenLichXe" onclick="window.dayFileSpxLenSheetLichXe(false)" disabled>
              <i class="bi bi-cloud-upload-fill me-1"></i>Đẩy lên Sheet DATA OUTBOUND
            </button>
          </div>
          <div id="lblPreviewUploadLichXe" class="small text-muted" style="font-size:0.74rem;">
            Tự động lọc 7 trạng thái, chuẩn hóa ngày giờ (YYYY-MM-DD HH:mm:ss) &amp; chỉ xóa đúng số cột của file (bảo toàn cột công thức).
          </div>
        </div>
      </div>

      <!-- KHỐI 2: 4 THẺ KPI TỔNG QUAN & 3 LUỒNG SOC -->
      <div class="row g-3 mb-3" id="lichXeKpiCardsRow">
        <div class="col-12 col-md-6 col-xl-3">
          <div class="sheet-kpi-card sheet-kpi-total" onclick="window.xemChiTietDonLichXe('ALL')">
            <div class="sheet-kpi-title"><span>TỔNG TOÀN TRẠM</span><i class="bi bi-boxes"></i></div>
            <div class="sheet-kpi-val" id="lxKpiTotalKg">0 kg</div>
            <div class="sheet-kpi-sub" id="lxSubTotal">0 đơn • 0 HV • Thiếu: 0 xe</div>
          </div>
        </div>
        <div class="col-12 col-md-6 col-xl-3">
          <div class="sheet-kpi-card sheet-kpi-q2" onclick="window.xemChiTietDonLichXe('HCM Mega SOC')">
            <div class="sheet-kpi-title"><span>HCM MEGA SOC</span><i class="bi bi-truck"></i></div>
            <div class="sheet-kpi-val" id="lxKpiHcmKg">0 kg</div>
            <div class="sheet-kpi-sub" id="lxSubHcm">0 đơn • 0 HV • Thiếu: 0 xe</div>
          </div>
        </div>
        <div class="col-12 col-md-6 col-xl-3">
          <div class="sheet-kpi-card sheet-kpi-q4" onclick="window.xemChiTietDonLichXe('BD B Mega SOC')">
            <div class="sheet-kpi-title"><span>BD B MEGA SOC</span><i class="bi bi-truck"></i></div>
            <div class="sheet-kpi-val" style="color:#b45309;" id="lxKpiBdbKg">0 kg</div>
            <div class="sheet-kpi-sub" id="lxSubBdb">0 đơn • 0 HV • Thiếu: 0 xe</div>
          </div>
        </div>
        <div class="col-12 col-md-6 col-xl-3">
          <div class="sheet-kpi-card sheet-kpi-q9" onclick="window.xemChiTietDonLichXe('SW SOC')">
            <div class="sheet-kpi-title"><span>SW SOC (MIỀN TÂY)</span><i class="bi bi-truck"></i></div>
            <div class="sheet-kpi-val" style="color:#047857;" id="lxKpiSwKg">0 kg</div>
            <div class="sheet-kpi-sub" id="lxSubSw">0 đơn • 0 HV • Thiếu: 0 xe</div>
          </div>
        </div>
      </div>

      <!-- KHỐI 3: BẢNG CÂN ĐỐI TẢI TRỌNG & TÍNH XE THIẾU THEO LUỒNG SOC -->
      <div class="card mb-3 overflow-hidden">
        <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span class="fw-bold text-dark" style="font-size:0.88rem;">
            <i class="bi bi-calculator-fill text-primary me-1"></i>BẢNG TÍNH TẢI TRỌNG (KG) &amp; XE THIẾU THEO LUỒNG SOC
          </span>
          <div class="d-flex align-items-center gap-2">
            <span class="small text-muted fw-semibold">Loại xe chuẩn tính bù thiếu:</span>
            <select id="selLoaiXeBuThieu" class="form-select form-select-sm fw-bold border-primary text-primary" style="width: 170px;" onchange="window.renderBangCanDoiLichXe()">
              <option value="500">Xe Van (500 kg)</option>
              <option value="1250">Xe 1T25 (1.250 kg)</option>
              <option value="1900" selected>Xe 1T9 (1.900 kg)</option>
              <option value="2500">Xe 2T5 (2.500 kg)</option>
              <option value="3500">Xe 3T5 (3.500 kg)</option>
              <option value="5000">Xe 5T (5.000 kg)</option>
            </select>
          </div>
        </div>
        <div class="table-responsive">
          <table class="table table-hover table-bordered align-middle mb-0 text-center" style="font-size:0.82rem;">
            <thead>
              <tr>
                <th class="text-start ps-3">Luồng SOC Đích</th>
                <th>Tổng Số Đơn</th>
                <th>Đơn HV</th>
                <th>Tổng Cân Nặng (Kg)</th>
                <th>Số Xe Đã Có</th>
                <th>Tải Trọng Xe Có (Kg)</th>
                <th>Kg Vượt Tải (Thiếu)</th>
                <th>Số Xe Thiếu Đề Xuất</th>
                <th>Chi Tiết</th>
              </tr>
            </thead>
            <tbody id="tbodyCanDoiLichXe">
              <tr><td colspan="9" class="py-4 text-muted">Đang tính toán dữ liệu Lịch Xe...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      </div> <!-- ĐÓNG vungLichXeModeLoad -->

      <!-- TAB 2 (ĐỘC LẬP FULL MÀN HÌNH): DANH SÁCH CHUYẾN XE TỪ CỘT S + RECHECK BẢNG A -->
      <div id="vungLichXeModeTrips" style="display: none;">
      <!-- KHỐI 4: DANH SÁCH CHUYẾN XE TỪ CỘT S (DATA XE OUTBOUND) + NÚT RECHECK VỚI BẢNG A -->
      <div class="card overflow-hidden">
        <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-outline-secondary bg-white fw-bold py-0 px-2" onclick="window.switchLichXeSubMode('LOAD')">
              <i class="bi bi-arrow-left me-1"></i>Về Tải Trọng
            </button>
            <span class="fw-bold text-dark" style="font-size:0.88rem;">
              <i class="bi bi-list-columns-reverse text-success me-1"></i>DANH SÁCH CHUYẾN XE (CỘT S — DATA XE OUTBOUND)
            </span>
            <span class="badge bg-primary-subtle text-primary fw-bold" id="badgeCountChuyenXe">0 chuyến</span>
          </div>
          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-warning text-dark fw-bold shadow-sm px-3" id="btnRecheckLichXeBangA" onclick="window.chayRecheckLichXeVoiBangA()">
              <i class="bi bi-search me-1"></i>Recheck Lịch Xe với Bảng A
            </button>
          </div>
        </div>

        <!-- VÙNG HIỂN THỊ KẾT QUẢ RECHECK (CẢNH BÁO XE BỊ THAY & XE MỚI THÊM) -->
        <div id="boxKetQuaRecheckLichXe" class="p-3 bg-light border-bottom" style="display: none;"></div>

        <div class="table-responsive" style="max-height: calc(100vh - 255px); min-height: 440px;">
          <table class="table table-hover table-sm align-middle mb-0 text-center" style="font-size:0.8rem;">
                        <thead class="sticky-top">
              <tr>
                <th style="width:42px;">STT</th>
                <th>Giờ / COT</th>
                <th>Luồng SOC</th>
                <th>Tải Trọng &amp; Hình Thức</th>
                <th>Biển Số Xe</th>
                <th class="text-start">Tài Xế (ID • SĐT)</th>
                <th>Vendor / Nhóm</th>
                <th class="text-start">Hành Trình Xe</th>
                <th class="text-start">Note Recheck (So Bảng A)</th>
              </tr>
            </thead>
            <tbody id="tbodyDanhSachChuyenXe">
              <tr><td colspan="9" class="py-4 text-muted">Đang tải danh sách xe từ cột S (DATA XE OUTBOUND)...</td></tr>
            </tbody>

          </table>
        </div>
      </div>
      </div> <!-- ĐÓNG vungLichXeModeTrips -->
    </div>

    <!-- MODAL XEM CHI TIẾT ĐƠN HÀNG THEO LUỒNG SOC -->
    <div class="modal fade" id="modalChiTietDonLichXe" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header bg-dark text-white py-2 px-3">
            <h6 class="modal-title fw-bold mb-0" id="titleModalDonLichXe">Chi tiết đơn hàng Lịch Xe</h6>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body p-2 bg-light">
            <div class="d-flex justify-content-between align-items-center bg-white p-2 rounded border mb-2">
              <input type="text" id="txtSearchDonLichXeModal" class="form-control form-control-sm" style="max-width: 280px;" placeholder="Tìm mã đơn, trạng thái, trạm đích..." oninput="window.renderModalDonLichXe()">
              <span class="badge bg-primary fs-6" id="badgeCountModalDonLichXe">0 đơn</span>
            </div>
            <div class="table-responsive bg-white rounded border" style="max-height: 62vh;">
              <table class="table table-sm table-hover align-middle mb-0 text-center" style="font-size:0.78rem;">
                <thead class="sticky-top">
                  <tr>
                    <th style="width:45px;">STT</th>
                    <th class="text-start">Mã Đơn</th>
                    <th>Trạng Thái</th>
                    <th>Luồng SOC</th>
                    <th class="text-start">Trạm Đích / Sort Code</th>
                    <th class="text-end">Chargeable Weight (AV)</th>
                    <th>HV</th>
                  </tr>
                </thead>
                <tbody id="tbodyModalDonLichXe"></tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

let _lxProgStartMs = 0;
let _lxProgTimer = null;
let _lxLastPct = 0;

window._activeLichXeSubMode = 'LOAD';
window.switchLichXeSubMode = function(mode = 'LOAD', silentGuide = false) {
  khoiTaoGiaoDienLichXeDOM();
  const target = mode === 'TRIPS' ? 'TRIPS' : 'LOAD';
  window._activeLichXeSubMode = target;
  const vLoad = document.getElementById('vungLichXeModeLoad');
  const vTrips = document.getElementById('vungLichXeModeTrips');
  if (vLoad) vLoad.style.display = target === 'LOAD' ? 'block' : 'none';
  if (vTrips) vTrips.style.display = target === 'TRIPS' ? 'block' : 'none';

  const btnSwap = document.getElementById('btnQuickSwapLichXeMode');
  if (btnSwap) {
    btnSwap.innerHTML = target === 'TRIPS'
      ? '<i class="bi bi-calculator-fill me-1"></i>← Về Tải Trọng SOC'
      : '<i class="bi bi-list-columns-reverse me-1"></i>Chuyến Xe &amp; Bảng A →';
  }
  const bmL = document.getElementById('btnMobLxLoad');
  const bmT = document.getElementById('btnMobLxTrips');
  if (bmL) bmL.className = target === 'LOAD' ? 'btn btn-primary fw-bold' : 'btn btn-outline-primary bg-white fw-bold';
  if (bmT) bmT.className = target === 'TRIPS' ? 'btn btn-primary fw-bold' : 'btn btn-outline-primary bg-white fw-bold';

  if (typeof currentTab !== 'undefined' && currentTab === 'lichXe') {
    document.getElementById('btn-lichXe')?.classList.toggle('active', target === 'LOAD');
    document.getElementById('sbLxSub_TRIPS')?.classList.toggle('is-sub-active', target === 'TRIPS');
  }
  if (!silentGuide && target === 'TRIPS' && typeof window.kiemTraHuongDanMucFte === 'function') {
    setTimeout(() => window.kiemTraHuongDanMucFte('lichXeTrips', false), 220);
  }
};

function capNhatTienTrinhLichXe(pct, text, barColor = 'bg-primary', done = false) {
  const box = document.getElementById('lichXeAutoProgressBox');
  const txt = document.getElementById('lichXeProgressText');
  const pctEl = document.getElementById('lichXeProgressPct');
  const bar = document.getElementById('lichXeProgressBar');
  if (!box || !bar) return;

  box.style.display = 'block';
  const rawPct = Math.max(0, Math.min(100, Number(pct) || 0));
  const safePct = (rawPct <= 10 || done) ? rawPct : Math.max(_lxLastPct, rawPct);
  _lxLastPct = done ? 0 : safePct;

  if (!done && !_lxProgStartMs) {
    _lxProgStartMs = Date.now();
    clearInterval(_lxProgTimer);
    _lxProgTimer = setInterval(() => {
      const elSec = document.getElementById('lxProgElapsed');
      if (elSec && _lxProgStartMs) elSec.innerText = `${Math.floor((Date.now() - _lxProgStartMs) / 1000)}s`;
    }, 1000);
  }
  const elapsedSec = _lxProgStartMs ? Math.floor((Date.now() - _lxProgStartMs) / 1000) : 0;
  if (done) {
    clearInterval(_lxProgTimer);
    _lxProgTimer = null;
    _lxProgStartMs = 0;
  }

  bar.style.width = `${safePct}%`;
  bar.className = `progress-bar ${done ? '' : 'progress-bar-striped progress-bar-animated'} ${barColor}`;
  if (pctEl) {
    pctEl.innerHTML = `${safePct}% <span class="opacity-75 ms-1">• <span id="lxProgElapsed">${elapsedSec}s</span></span>`;
    pctEl.className = `badge font-monospace ${barColor}`;
  }
  if (txt) {
    txt.innerHTML = done
      ? `${text} <span class="text-muted fw-normal">(${elapsedSec}s)</span>`
      : `<span class="spinner-border spinner-border-sm text-primary me-1"></span>${text}`;
  }
}


window.copyChromeExtUrlLichXe = function(btnEl) {
  navigator.clipboard.writeText('chrome://extensions').then(() => {
    if (!btnEl) return;
    const orig = btnEl.innerHTML;
    btnEl.innerHTML = '<i class="bi bi-check2 me-1"></i>Đã copy chrome://extensions';
    setTimeout(() => { btnEl.innerHTML = orig; }, 1600);
  }).catch(() => {});
};

window.moModalCaiExtensionLichXe = function() {
  let modalEl = document.getElementById('modalExtLichXeFallback');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalExtLichXeFallback" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
            <div class="modal-header bg-white border-bottom py-3 px-4 align-items-center">
              <div class="d-flex align-items-center gap-2">
                <span class="canvas-icon-box" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;">
                  <i class="bi bi-puzzle-fill"></i>
                </span>
                <div>
                  <h6 class="modal-title fw-bold text-dark mb-0" style="font-size: 1rem;">Cài đặt tiện ích KV2 SPX Auto Bridge (v${LICH_XE_EXT_VER})</h6>
                  <div class="text-muted" style="font-size: 0.76rem;">Chỉ cần cài 1 lần trên Chrome để tự động tải file SPX (Đổi Des &amp; Lịch Xe) &amp; tự bấm Preview AWB Print</div>
                </div>
              </div>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>

            <div class="modal-body p-3 px-4" style="background:#f8fafc;">
              <div class="bg-white border rounded-3 p-3 mb-2 d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div>
                  <div class="d-flex align-items-center gap-2 mb-1">
                    <span class="badge bg-primary rounded-pill px-2">Bước 1</span>
                    <span class="fw-bold text-dark" style="font-size:0.88rem;">Tải gói Extension (.zip) về máy</span>
                  </div>
                  <div class="text-muted small">Gói nén đã tích hợp đầy đủ 4 file bản mới nhất (v${LICH_XE_EXT_VER}).</div>
                </div>
                <a href="${window.API_BASE}/doi-des/download-extension" class="btn btn-primary fw-bold px-3 shadow-sm">
                  <i class="bi bi-download me-1"></i>Tải KV2_SPX_Auto_Bridge_v${LICH_XE_EXT_VER}.zip
                </a>
              </div>

              <div class="bg-white border rounded-3 p-3 mb-2">
                <div class="d-flex align-items-center gap-2 mb-1">
                  <span class="badge bg-primary rounded-pill px-2">Bước 2</span>
                  <span class="fw-bold text-dark" style="font-size:0.88rem;">Giải nén file vừa tải</span>
                </div>
                <div class="text-muted small">
                  Vào thư mục <b>Downloads</b>, nhấp chuột phải vào file <code class="text-danger">KV2_SPX_Auto_Bridge_v${LICH_XE_EXT_VER}.zip</code> chọn <b>Extract All... (Giải nén tất cả)</b> để ra thư mục <code class="text-danger">KV2_SPX_Auto_Bridge</code>.
                </div>
              </div>

              <div class="bg-white border rounded-3 p-3 mb-2">
                <div class="d-flex align-items-center gap-2 mb-1">
                  <span class="badge bg-primary rounded-pill px-2">Bước 3</span>
                  <span class="fw-bold text-dark" style="font-size:0.88rem;">Mở trang quản lý tiện ích Chrome</span>
                </div>
                <div class="text-muted small mb-2">
                  Mở tab Chrome mới, dán <code class="text-danger">chrome://extensions</code> lên thanh địa chỉ và bật công tắc <b>Developer mode (Chế độ cho nhà phát triển)</b> ở góc trên bên phải.
                </div>
                <button type="button" class="btn btn-sm btn-outline-dark fw-semibold px-3" onclick="window.copyChromeExtUrlLichXe(this)">
                  <i class="bi bi-clipboard me-1"></i>Copy chrome://extensions
                </button>
              </div>

              <div class="bg-white border rounded-3 p-3">
                <div class="d-flex align-items-center gap-2 mb-1">
                  <span class="badge bg-success rounded-pill px-2">Bước 4</span>
                  <span class="fw-bold text-dark" style="font-size:0.88rem;">Nạp thư mục &amp; tải lại Web App</span>
                </div>
                <div class="text-muted small">
                  Nếu máy đang có bản cũ, bấm <b>Remove (Xóa)</b> bản cũ trước. Sau đó bấm <b>Load unpacked (Tải tiện ích đã giải nén)</b> → chọn thư mục <code class="text-danger">KV2_SPX_Auto_Bridge</code> (chứa file <code class="text-danger">manifest.json</code>), rồi quay lại đây bấm <b>F5</b>.
                </div>
              </div>
            </div>

            <div class="modal-footer bg-white border-top py-2 px-4 d-flex justify-content-end gap-2">
              <button type="button" class="btn btn-secondary btn-sm fw-bold px-3" data-bs-dismiss="modal">Đóng</button>
              <button type="button" class="btn btn-success btn-sm fw-bold px-3" onclick="location.reload()">
                <i class="bi bi-arrow-clockwise me-1"></i>Tôi đã cài xong — Tải lại trang
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalExtLichXeFallback');
  }
  bootstrap.Modal.getOrCreateInstance(modalEl).show();
};


function khoiChayExtensionLichXePa2(fallbackReason = '') {
  const btn = document.getElementById('btnAutoDownDataLichXe');
  const hasExt = document.documentElement.dataset.kv2SpxExt === '1';
  const ver = document.documentElement.dataset.kv2SpxExtVer || '';
  if (!hasExt || ver !== LICH_XE_EXT_VER) {
    if (btn) btn.disabled = false;
    if (fallbackReason) {
      capNhatTienTrinhLichXe(100, `⚠️ PA1 (API SPX) lỗi: ${fallbackReason} — Máy chưa cài Extension v${LICH_XE_EXT_VER} để chạy PA2!`, 'bg-danger', true);
    }
    window.moModalCaiExtensionLichXe();
    return;
  }
  if (btn) btn.disabled = true;
  const msg = fallbackReason
    ? `⚠️ PA1 (API) lỗi (${fallbackReason}) → Tự động chuyển Phương án 2 (Extension Lịch Xe)...`
    : `Đang chạy Phương án 2 (Extension) đồng bộ ngầm SPX (Station: ${LICH_XE_CURRENT_STATION})...`;
  capNhatTienTrinhLichXe(12, msg, fallbackReason ? 'bg-warning text-dark' : 'bg-primary', false);
  window.postMessage({
    source: 'KV2_WEBAPP',
    type: 'KV2_SPX_START',
    jobType: 'LICH_XE',
    currentStation: LICH_XE_CURRENT_STATION,
    statuses: LICH_XE_TARGET_STATUSES
  }, '*');
}

window.batDauTuDongDownDataLichXe = async function(forceExtension = false) {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichXe')) return;
  if (forceExtension === true) {
    khoiChayExtensionLichXePa2('');
    return;
  }

  const btn = document.getElementById('btnAutoDownDataLichXe');
  if (btn) btn.disabled = true;

  let simPct = 10;
  capNhatTienTrinhLichXe(simPct, `⚡ Phương án 1 (API SPX): Đang cào full 52 cột tại ${LICH_XE_CURRENT_STATION}...`, 'bg-primary', false);
  const simTimer = setInterval(() => {
    simPct = Math.min(78, simPct + (simPct < 45 ? 7 : 3));
    capNhatTienTrinhLichXe(simPct, '⚡ Phương án 1 (API SPX): Đang đổ dữ liệu full file lên DATA OUTBOUND (giữ nguyên cột công thức BA)...', 'bg-primary', false);
  }, 1600);

  try {
    const res = await fetch(`${window.API_BASE}/lich-xe/sync-api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ includePickupStatuses: true })
    });
    const data = await res.json().catch(() => ({}));
    clearInterval(simTimer);

    if (!res.ok || !data.success) {
      throw new Error(data.message || `HTTP ${res.status}`);
    }

    capNhatTienTrinhLichXe(92, 'Đang tính lại tải trọng (Kg) & danh sách xe từ DATA OUTBOUND...', 'bg-info', false);
    await window.loadLichXeData(true);
    const totalTxt = Number(data.totalOrders || 0).toLocaleString('vi-VN');
    capNhatTienTrinhLichXe(100, `✅ [PA1 — API SPX] Hoàn tất! Đã cập nhật ${totalTxt} đơn (full 52 cột A→AZ, giữ nguyên cột BA).`, 'bg-success', true);
    if (btn) btn.disabled = false;
  } catch (err) {
    clearInterval(simTimer);
    console.warn('[Lịch Xe] PA1 API thất bại, chuyển PA2 Extension:', err.message);
    khoiChayExtensionLichXePa2(err.message || 'Lỗi kết nối API');
  }
};

// Nhận file trả về từ Extension cho luồng LICH_XE
window.addEventListener('message', async (ev) => {
  if (!ev.data || ev.data.source !== 'KV2_SPX_EXT') return;
  const msg = ev.data;
  if (msg.jobType !== 'LICH_XE') return;

  const btn = document.getElementById('btnAutoDownDataLichXe');
  if (msg.type === 'KV2_SPX_PROGRESS') {
    capNhatTienTrinhLichXe(msg.pct || 20, msg.text || 'Đang xử lý...', msg.color || 'bg-primary', false);
  } else if (msg.type === 'KV2_SPX_ERROR') {
    capNhatTienTrinhLichXe(100, `❌ ${msg.message || 'Lỗi tự động xuất dữ liệu SPX'}`, 'bg-danger', true);
    if (btn) btn.disabled = false;
  } else if (msg.type === 'KV2_SPX_FILE_DATA') {
    try {
      capNhatTienTrinhLichXe(82, `Đang đọc & chuẩn hóa thời gian/cân nặng từ file ${msg.fileName || 'SPX'}...`, 'bg-info', false);
      if (typeof XLSX === 'undefined' && typeof window.ensureXlsxLoaded === 'function') {
        await window.ensureXlsxLoaded();
      }
      if (typeof XLSX === 'undefined') throw new Error('Thiếu thư viện đọc Excel SheetJS!');

      const binStr = atob(msg.base64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

      const isZipXlsx = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
      const isOldXls = bytes.length >= 2 && bytes[0] === 0xd0 && bytes[1] === 0xcf;
      const wb = (isZipXlsx || isOldXls)
        ? XLSX.read(bytes, { type: 'array' })
        : XLSX.read(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''), { type: 'string' });

      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '', raw: true });
      if (!rawRows || rawRows.length < 2) throw new Error('File tải từ SPX không có dữ liệu!');

      _lastRawSpxLichXeRows = rawRows;
      phanTichDuLieuUploadLichXe();

      if (!parsedLichXeRows || parsedLichXeRows.length === 0) {
        throw new Error('Không tìm thấy dòng nào khớp 7 trạng thái Lịch Xe trong file vừa tải!');
      }

      capNhatTienTrinhLichXe(85, `Đang đẩy ${parsedLichXeRows.length.toLocaleString('vi-VN')} đơn (đúng ${parsedLichXeHeaders.length} cột) lên Sheet DATA OUTBOUND...`, 'bg-warning text-dark', false);
      await window.dayFileSpxLenSheetLichXe(true);

      capNhatTienTrinhLichXe(100, `✅ Hoàn tất! Đã cập nhật ${parsedLichXeRows.length.toLocaleString('vi-VN')} đơn (giữ nguyên cột công thức).`, 'bg-success', true);
    } catch (err) {
      capNhatTienTrinhLichXe(100, `❌ Lỗi xử lý file: ${err.message}`, 'bg-danger', true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }
});

window.toggleUploadLichXe = function() {
  const body = document.getElementById('bodyUploadSpxLichXe');
  const btn = document.getElementById('btnToggleUploadLichXe');
  if (!body || !btn) return;
  const isHidden = body.style.display === 'none';
  body.style.display = isHidden ? 'block' : 'none';
  btn.innerHTML = isHidden ? '<i class="bi bi-chevron-up"></i> Ẩn up thủ công' : '<i class="bi bi-chevron-down"></i> Up file thủ công';
};

function phanTichDuLieuUploadLichXe() {
  if (!_lastRawSpxLichXeRows || _lastRawSpxLichXeRows.length < 2) return;
  const rawHeaders = (_lastRawSpxLichXeRows[0] || []).map(h => String(h ?? '').trim());
  while (rawHeaders.length > 0 && rawHeaders[rawHeaders.length - 1] === '') rawHeaders.pop();
  parsedLichXeHeaders = rawHeaders;

  const colCount = parsedLichXeHeaders.length;
  const headersNorm = parsedLichXeHeaders.map(h => h.toLowerCase().replace(/[\s_-]+/g, ' '));
  const idxOrder = headersNorm.findIndex(h => ['order id', 'spx tracking number', 'tracking number', 'slr tracking no', 'shipment id'].includes(h));
  const idxStatus = headersNorm.findIndex(h => ['status', 'order status', 'current status'].includes(h));
  const orderCol = idxOrder !== -1 ? idxOrder : 0;
  const statusCol = idxStatus !== -1 ? idxStatus : 16;

  const allowedLower = [
    ...LICH_XE_TARGET_STATUSES.map(s => s.toLowerCase()),
    'lmhub_receive'
  ];

  const kept = [];
  for (let i = 1; i < _lastRawSpxLichXeRows.length; i++) {
    const r = _lastRawSpxLichXeRows[i] || [];
    const tid = String(r[orderCol] ?? '').trim();
    if (!tid) continue;
    const st = String(r[statusCol] ?? '').trim().toLowerCase();
    if (!allowedLower.includes(st)) continue;

    const cleanRow = [];
    for (let c = 0; c < colCount; c++) {
      cleanRow.push(chuanHoaOExcelSpxClient(r[c], parsedLichXeHeaders[c]));
    }
    kept.push(cleanRow);
  }
  parsedLichXeRows = kept;
}

window.xuLyChonFileSpxLichXe = async function(ev) {
  const file = ev?.target?.files?.[0];
  const lbl = document.getElementById('lblPreviewUploadLichXe');
  const btnUp = document.getElementById('btnDayFileLenLichXe');
  if (!file) return;
  if (typeof XLSX === 'undefined' && typeof window.ensureXlsxLoaded === 'function') {
    if (lbl) lbl.innerHTML = '<span class="spinner-border spinner-border-sm text-primary me-1"></span>Đang nạp thư viện đọc Excel...';
    try { await window.ensureXlsxLoaded(); } catch (e) {}
  }
  if (typeof XLSX === 'undefined') return;

  try {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const isZipXlsx = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
    const isOldXls = bytes.length >= 2 && bytes[0] === 0xd0 && bytes[1] === 0xcf;
    const wb = (isZipXlsx || isOldXls)
      ? XLSX.read(bytes, { type: 'array' })
      : XLSX.read(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''), { type: 'string' });

    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    _lastRawSpxLichXeRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '', raw: true });
    phanTichDuLieuUploadLichXe();

    if (parsedLichXeRows.length > 0) {
      if (lbl) lbl.innerHTML = `<span class="text-success fw-bold">✅ Hợp lệ ${parsedLichXeRows.length.toLocaleString('vi-VN')} dòng (${parsedLichXeHeaders.length} cột gốc, không đè cột công thức).</span>`;
      if (btnUp) btnUp.disabled = false;
    } else {
      if (lbl) lbl.innerHTML = `<span class="text-danger fw-bold">⚠️ Không có dòng nào khớp 7 trạng thái Lịch Xe!</span>`;
      if (btnUp) btnUp.disabled = true;
    }
  } catch (e) {
    if (lbl) lbl.innerHTML = `<span class="text-danger fw-bold">Lỗi đọc file: ${e.message}</span>`;
  }
};

window.dayFileSpxLenSheetLichXe = async function(isAutoMode = false) {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichXe')) return;
  if (!parsedLichXeRows || parsedLichXeRows.length === 0) return;

  const mode = isAutoMode ? 'REPLACE' : (document.getElementById('selModeUploadLichXe')?.value || 'REPLACE');
  const btn = document.getElementById('btnDayFileLenLichXe');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang đẩy...'; }

  try {
        const CHUNK = 5000;
    const totalRows = parsedLichXeRows.length;
    const totalChunks = Math.max(1, Math.ceil(totalRows / CHUNK));

    for (let cIdx = 0; cIdx < totalChunks; cIdx++) {
      const sliceRows = parsedLichXeRows.slice(cIdx * CHUNK, (cIdx + 1) * CHUNK);
      const isFirst = cIdx === 0;
      const isLastChunk = cIdx === totalChunks - 1;
      const chunkMode = (isFirst && mode !== 'APPEND') ? 'REPLACE' : 'APPEND';
      const chunkStartRow = mode !== 'APPEND' ? (2 + cIdx * CHUNK) : undefined;

      if (isAutoMode) {
        const pctChunk = 86 + Math.round(((cIdx + 1) / totalChunks) * 10);
        const doneSoFar = Math.min(totalRows, (cIdx + 1) * CHUNK);
        capNhatTienTrinhLichXe(pctChunk, `Đang đẩy lên DATA OUTBOUND gói ${cIdx + 1}/${totalChunks} (${doneSoFar.toLocaleString('vi-VN')}/${totalRows.toLocaleString('vi-VN')} đơn)...`, 'bg-warning text-dark', false);
      }

      const res = await fetch(`${window.API_BASE}/lich-xe/upload-spx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          headers: parsedLichXeHeaders,
          rows: sliceRows,
          mode: chunkMode,
          startRow: chunkStartRow,
          totalRows,
          isLastChunk
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || `HTTP ${res.status}`);
    }

    if (isAutoMode) capNhatTienTrinhLichXe(98, 'Đang tính lại tải trọng & danh sách xe từ Sheet...', 'bg-info', false);
    if (!isAutoMode) alert(`✅ Đã đẩy đủ ${totalRows.toLocaleString('vi-VN')} đơn lên Sheet DATA OUTBOUND (giữ nguyên cột công thức)!`);
  

    await window.loadLichXeData(true);
} catch (err) {
    if (isAutoMode) throw err;
    alert('❌ Lỗi đẩy lên Sheet DATA OUTBOUND: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = parsedLichXeRows.length === 0;
      btn.innerHTML = '<i class="bi bi-cloud-upload-fill me-1"></i>Đẩy lên Sheet DATA OUTBOUND';
    }
  }

};

window.loadLichXeData = async function(force = false) {
  khoiTaoGiaoDienLichXeDOM();
  const btn = document.getElementById('btnReloadLichXe');
  const lbl = document.getElementById('lblLichXeLastUpdate');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang nạp...'; }

  try {
    const url = force ? `${window.API_BASE}/lich-xe/data?force=1&_t=${Date.now()}` : `${window.API_BASE}/lich-xe/data?_t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || `HTTP ${res.status}`);

    globalLichXeData = data;
    if (lbl) lbl.innerText = `Cập nhật: ${data.lastUpdate || ''} • ${(data.totalOrders || 0).toLocaleString('vi-VN')} đơn • ${(data.trips || []).length} xe`;
    window.renderBangCanDoiLichXe();
    window.renderDanhSachChuyenXe();
    if (isRecheckVisible) window.renderKhungRecheckBangA();
  } catch (err) {
    if (lbl) lbl.innerText = `Lỗi tải Lịch Xe: ${err.message}`;
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Tải lại Sheet'; }
  }
};

window.chayRecheckLichXeVoiBangA = async function() {
  const btn = document.getElementById('btnRecheckLichXeBangA');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang đối chiếu Bảng A...'; }
  try {
    isRecheckVisible = true;
    await window.loadLichXeData(true);
    window.renderKhungRecheckBangA();
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-search me-1"></i>Recheck Lịch Xe với Bảng A'; }
  }
};

window.renderKhungRecheckBangA = function() {
  const box = document.getElementById('boxKetQuaRecheckLichXe');
  if (!box || !globalLichXeData || !globalLichXeData.recheckReport) return;

  const rep = globalLichXeData.recheckReport;
  const diffs = (rep.items || []).filter(i => i.type !== 'MATCHED');
  box.style.display = 'block';

  const summaryHtml = `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
      <div class="d-flex flex-wrap align-items-center gap-2">
        <span class="fw-bold text-dark"><i class="bi bi-shield-exclamation text-danger me-1"></i>KẾT QUẢ RECHECK BẢNG S (${rep.totalS} xe) ↔ BẢNG A (${rep.totalA} xe):</span>
        <span class="badge bg-success">✅ Khớp: ${rep.matchedCount}</span>
        <span class="badge bg-warning text-dark">⚠️ Bị thay / đổi TT: ${rep.replacedOrChangedCount}</span>
        <span class="badge bg-primary">🆕 Mới thêm ở Bảng A: ${rep.newInACount}</span>
        <span class="badge bg-danger">❌ Thiếu ở Bảng A: ${rep.removedInACount}</span>
      </div>
      <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" onclick="isRecheckVisible=false; document.getElementById('boxKetQuaRecheckLichXe').style.display='none';">Ẩn bảng Recheck</button>
    </div>`;

  if (diffs.length === 0) {
    box.innerHTML = summaryHtml + `
      <div class="alert alert-success py-2 mb-0 small fw-bold">
        ✅ Toàn bộ ${rep.totalS} xe giữa Bảng S và Bảng A đều khớp hoàn toàn, không có xe bị thay hay thêm mới!
      </div>`;
    return;
  }

  const rowsDiffHtml = diffs.map((d, idx) => {
    let badgeHtml = '';
    let rowCls = '';
    if (d.type === 'REPLACED' || d.type === 'CHANGED') {
      badgeHtml = '<span class="badge bg-warning text-dark">⚠️ XE BỊ THAY / ĐỔI</span>';
      rowCls = 'table-warning';
    } else if (d.type === 'NEW_IN_A') {
      badgeHtml = '<span class="badge bg-primary">🆕 XE MỚI THÊM (BẢNG A)</span>';
      rowCls = 'table-info';
    } else {
      badgeHtml = '<span class="badge bg-danger">❌ BỊ GỠ / THIẾU BẢNG A</span>';
      rowCls = 'table-danger';
    }

    const sTxt = d.xeS ? `<b>${d.xeS.bienSoXe || '—'}</b> • ${d.xeS.hoTen || '—'} (${d.xeS.loaiXe} • ${d.xeS.gioHoacChuyen} • ${d.xeS.socName})` : '<span class="text-muted">— (Không có)</span>';
    const aTxt = d.xeA ? `<b>${d.xeA.bienSoXe || '—'}</b> • ${d.xeA.hoTen || '—'} (${d.xeA.loaiXe} • ${d.xeA.gioHoacChuyen} • ${d.xeA.socName})` : '<span class="text-muted">— (Không có)</span>';

    return `
      <tr class="${rowCls}">
        <td class="small text-muted">${idx + 1}</td>
        <td>${badgeHtml}</td>
        <td class="text-start small">${sTxt}</td>
        <td class="text-start small">${aTxt}</td>
        <td class="text-start fw-bold text-danger small">${d.note}</td>
      </tr>`;
  }).join('');

  box.innerHTML = summaryHtml + `
    <div class="table-responsive bg-white rounded border shadow-sm">
      <table class="table table-sm table-bordered align-middle text-center mb-0" style="font-size:0.78rem;">
        <thead>
          <tr>
            <th style="width:40px;">#</th>
            <th style="width:170px;">Loại Cảnh Báo</th>
            <th class="text-start">Thông Tin Bảng S (Hiện Tại)</th>
            <th class="text-start">Thông Tin Bảng A (Đối Chiếu)</th>
            <th class="text-start">Note Cảnh Báo Chi Tiết</th>
          </tr>
        </thead>
        <tbody>${rowsDiffHtml}</tbody>
      </table>
    </div>`;
};

window.renderBangCanDoiLichXe = function() {
  if (!globalLichXeData) return;
  const tbody = document.getElementById('tbodyCanDoiLichXe');
  if (!tbody) return;

  const capPerMissingTruck = parseFloat(document.getElementById('selLoaiXeBuThieu')?.value || '1900') || 1900;
  const lanes = globalLichXeData.lanes || [];

  let sumOrders = 0, sumHv = 0, sumKg = 0, sumTrucks = 0, sumCapKg = 0, sumShortKg = 0, sumMissingTrucks = 0;

  const rowsHtml = lanes.map(l => {
    const shortKg = Math.max(0, l.tongKg - l.taiTrongXeCoKg);
    const missingTrucks = shortKg > 0 ? Math.ceil(shortKg / capPerMissingTruck) : 0;

    sumOrders += l.soDon;
    sumHv += l.soDonHv;
    sumKg += l.tongKg;
    sumTrucks += l.soXeCo;
    sumCapKg += l.taiTrongXeCoKg;
    sumShortKg += shortKg;
    sumMissingTrucks += missingTrucks;

    if (l.socName === 'HCM Mega SOC') {
      document.getElementById('lxKpiHcmKg').innerText = `${l.tongKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg`;
      document.getElementById('lxSubHcm').innerText = `${l.soDon} đơn • ${l.soDonHv} HV • Có ${l.soXeCo} xe • Thiếu: ${missingTrucks} xe`;
    } else if (l.socName === 'BD B Mega SOC') {
      document.getElementById('lxKpiBdbKg').innerText = `${l.tongKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg`;
      document.getElementById('lxSubBdb').innerText = `${l.soDon} đơn • ${l.soDonHv} HV • Có ${l.soXeCo} xe • Thiếu: ${missingTrucks} xe`;
    } else if (l.socName === 'SW SOC') {
      document.getElementById('lxKpiSwKg').innerText = `${l.tongKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg`;
      document.getElementById('lxSubSw').innerText = `${l.soDon} đơn • ${l.soDonHv} HV • Có ${l.soXeCo} xe • Thiếu: ${missingTrucks} xe`;
    }

    const safeSoc = l.socName.replace(/'/g, "\\'");
    return `
      <tr style="cursor:pointer;" onclick="window.xemChiTietDonLichXe('${safeSoc}')">
        <td class="text-start ps-3 fw-bold text-dark">${l.socName}</td>
        <td class="font-monospace fw-bold text-primary">${l.soDon.toLocaleString('vi-VN')}</td>
        <td class="font-monospace fw-bold text-danger">${l.soDonHv.toLocaleString('vi-VN')}</td>
        <td class="font-monospace fw-bold text-dark">${l.tongKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg</td>
        <td class="font-monospace fw-bold">${l.soXeCo} xe</td>
        <td class="font-monospace text-success fw-semibold">${l.taiTrongXeCoKg.toLocaleString('vi-VN')} kg</td>
        <td class="font-monospace fw-bold ${shortKg > 0 ? 'text-danger' : 'text-success'}">${shortKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg</td>
        <td>
          ${missingTrucks > 0
            ? `<span class="badge bg-danger fs-6 px-3">Thiếu ${missingTrucks} xe</span>`
            : `<span class="badge bg-success-subtle text-success border border-success-subtle">Đủ tải</span>`}
        </td>
        <td>
          <button type="button" class="btn btn-xs btn-outline-primary py-0 px-2 fw-semibold" onclick="event.stopPropagation(); window.xemChiTietDonLichXe('${safeSoc}')">
            <i class="bi bi-search"></i> Xem đơn
          </button>
        </td>
      </tr>`;
  }).join('');

  document.getElementById('lxKpiTotalKg').innerText = `${sumKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg`;
  document.getElementById('lxSubTotal').innerText = `${sumOrders} đơn • ${sumHv} HV • Có ${sumTrucks} xe • Thiếu: ${sumMissingTrucks} xe`;

  tbody.innerHTML = rowsHtml + `
    <tr class="table-warning fw-bold">
      <td class="text-start ps-3 text-dark">📊 TỔNG CỘNG TOÀN TRẠM</td>
      <td class="font-monospace text-primary">${sumOrders.toLocaleString('vi-VN')}</td>
      <td class="font-monospace text-danger">${sumHv.toLocaleString('vi-VN')}</td>
      <td class="font-monospace text-dark">${sumKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg</td>
      <td class="font-monospace">${sumTrucks} xe</td>
      <td class="font-monospace text-success">${sumCapKg.toLocaleString('vi-VN')} kg</td>
      <td class="font-monospace text-danger">${sumShortKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg</td>
      <td><span class="badge bg-dark fs-6 px-3">${sumMissingTrucks} xe thiếu</span></td>
      <td><button type="button" class="btn btn-xs btn-dark py-0 px-2" onclick="window.xemChiTietDonLichXe('ALL')">Tất cả</button></td>
    </tr>`;
};

function phanTichHanhTrinhXeOutbound(hanhTrinhStr, diemLayFallback = '') {
  const raw = String(hanhTrinhStr || diemLayFallback || '').trim();
  if (!raw) return { isGhep: false, soDiem: 1, nhan: 'Đi thẳng' };

  const hasArrow = /(?:->|→|=>)/.test(raw);
  if (hasArrow) {
    let stops = raw.split(/\s*(?:->|→|=>)\s*/).map(s => s.trim()).filter(Boolean);
    // Nếu cột AD có kèm SOC đích ở cuối (VD: "SDD-01 -> BD B Mega SOC") thì loại bỏ điểm đích SOC để đếm đúng điểm lấy hàng
    if (stops.length >= 2 && /(mega\s*soc|sw\s*soc|\bsoc\b)/i.test(stops[stops.length - 1])) {
      stops = stops.slice(0, -1);
    }
    const uniqueStops = [...new Set(stops.map(s => s.toLowerCase()))];
    const soDiem = Math.max(1, uniqueStops.length);
    return { isGhep: soDiem >= 2, soDiem, nhan: soDiem >= 2 ? `Xe ghép (${soDiem} điểm)` : 'Đi thẳng' };
  }

  const slashCount = (raw.match(/\//g) || []).length;
  const stops = raw.split(/\s*(?:\/|\+|,|;)\s*/).map(s => s.trim()).filter(Boolean);
  const uniqueStops = [...new Set(stops.map(s => s.toLowerCase()))];
  const isGhep = slashCount >= 2 || uniqueStops.length >= 2;
  const soDiem = Math.max(1, uniqueStops.length);
  return { isGhep, soDiem, nhan: isGhep ? `Xe ghép (${soDiem} điểm)` : 'Đi thẳng' };
}


window.renderDanhSachChuyenXe = function() {
  const tbody = document.getElementById('tbodyDanhSachChuyenXe');
  const badge = document.getElementById('badgeCountChuyenXe');
  if (!tbody || !globalLichXeData) return;

  const rawTrips = globalLichXeData.trips || [];
  const repItems = globalLichXeData.recheckReport?.items || [];
  if (badge) badge.innerText = `${rawTrips.length} chuyến`;

  if (rawTrips.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="py-4 text-muted">Chưa có dữ liệu chuyến xe ở cột S sheet DATA XE OUTBOUND</td></tr>';
    return;
  }

  // Sắp xếp chuẩn: HCM Mega SOC -> BD B Mega SOC -> SW SOC -> khác; cùng SOC xếp theo Giờ COT -> Tải trọng lớn trước
  const socPriority = { 'HCM Mega SOC': 1, 'BD B Mega SOC': 2, 'SW SOC': 3 };
  const sortedTrips = [...rawTrips].sort((a, b) => {
    const pA = socPriority[a.socName] || 99;
    const pB = socPriority[b.socName] || 99;
    if (pA !== pB) return pA - pB;
    const tCmp = String(a.gioHoacChuyen || '').localeCompare(String(b.gioHoacChuyen || ''));
    if (tCmp !== 0) return tCmp;
    if ((b.dinhMucKg || 0) !== (a.dinhMucKg || 0)) return (b.dinhMucKg || 0) - (a.dinhMucKg || 0);
    return (a.rowNum || 0) - (b.rowNum || 0);
  });

  tbody.innerHTML = sortedTrips.map((t, idx) => {
    const matchRep = repItems.find(it => it.xeS && it.xeS.rowNum === t.rowNum);
    let rowCls = '';
    let noteHtml = '<span class="badge bg-success-subtle text-success border border-success-subtle">✅ Khớp Bảng A</span>';
    if (matchRep) {
      if (matchRep.type === 'REPLACED' || matchRep.type === 'CHANGED') {
        rowCls = 'table-warning';
        noteHtml = `<span class="badge bg-warning text-dark">⚠️ ${matchRep.note}</span>`;
      } else if (matchRep.type === 'REMOVED_IN_A') {
        rowCls = 'table-danger';
        noteHtml = `<span class="badge bg-danger">❌ ${matchRep.note}</span>`;
      }
    }

    const hanhTrinhText = t.hanhTrinh || t.diemLay || '—';
const hanhTrinh = phanTichHanhTrinhXeOutbound(t.hanhTrinh, t.diemLay);

    const hinhThucBadge = hanhTrinh.isGhep
      ? `<span class="badge bg-warning-subtle text-dark border border-warning mt-1" style="font-size:0.68rem;">🔀 ${hanhTrinh.nhan}</span>`
      : `<span class="badge bg-success-subtle text-success border border-success-subtle mt-1" style="font-size:0.68rem;">➡️ Đi thẳng</span>`;

    const socBadgeCls = t.socName === 'HCM Mega SOC'
      ? 'text-primary'
      : (t.socName === 'BD B Mega SOC' ? 'text-warning text-dark' : 'text-success');

    return `
      <tr class="${rowCls}">
        <td class="text-muted small">${idx + 1}</td>
        <td class="font-monospace fw-bold text-primary">${t.gioHoacChuyen || '—'}</td>
        <td class="fw-bold ${socBadgeCls}">${t.socName || '—'}</td>
        <td>
          <div class="d-flex justify-content-center align-items-center gap-1">
            <span class="badge bg-info-subtle text-dark border fw-bold">${t.loaiXe || '—'}</span>
            <span class="font-monospace fw-bold text-success small">${(t.dinhMucKg || 0).toLocaleString('vi-VN')} kg</span>
          </div>
          <div>${hinhThucBadge}</div>
        </td>
        <td class="font-monospace fw-bold text-dark">${t.bienSoXe || '—'}</td>
        <td class="text-start">
          <div class="fw-bold text-dark">${t.hoTen || '—'}</div>
          <div class="small text-muted font-monospace">${t.idDriver ? `ID: ${t.idDriver}` : ''} ${t.sdt ? `• ${t.sdt}` : ''}</div>
        </td>
        <td class="small">${t.vendor || '—'}${t.nhomXe ? `<br><span class="text-muted">${t.nhomXe}</span>` : ''}</td>
        <td class="text-start small text-dark fw-medium">${hanhTrinhText.replace(/\s*->\s*/g, ' → ')}</td>
        <td class="text-start small">${noteHtml}</td>
      </tr>`;
  }).join('');
};


let currentLichXeModalSoc = 'ALL';
window.xemChiTietDonLichXe = function(socName) {
  currentLichXeModalSoc = socName;
  document.getElementById('titleModalDonLichXe').innerText = `Chi tiết đơn hàng — ${socName === 'ALL' ? 'Toàn bộ các luồng SOC' : socName}`;
  document.getElementById('txtSearchDonLichXeModal').value = '';
  window.renderModalDonLichXe();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalChiTietDonLichXe')).show();
};

window.renderModalDonLichXe = function() {
  const tbody = document.getElementById('tbodyModalDonLichXe');
  const badge = document.getElementById('badgeCountModalDonLichXe');
  if (!tbody || !globalLichXeData) return;

  const kw = (document.getElementById('txtSearchDonLichXeModal')?.value || '').trim().toLowerCase();
  const orders = (globalLichXeData.orders || []).filter(o => {
    const matchSoc = currentLichXeModalSoc === 'ALL' || o.socName === currentLichXeModalSoc;
    const matchKw = !kw || `${o.trackingNumber} ${o.status} ${o.socName} ${o.destInfo}`.toLowerCase().includes(kw);
    return matchSoc && matchKw;
  });

  if (badge) badge.innerText = `${orders.length.toLocaleString('vi-VN')} đơn`;
  if (orders.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="py-4 text-muted">Không có đơn hàng phù hợp</td></tr>';
    return;
  }

  tbody.innerHTML = orders.slice(0, 500).map((o, idx) => `
    <tr class="${o.isHv ? 'table-warning' : ''}">
      <td class="text-muted small">${idx + 1}</td>
      <td class="text-start font-monospace fw-bold text-primary">${o.trackingNumber}</td>
      <td><span class="badge bg-light text-dark border font-monospace">${o.status}</span></td>
      <td class="fw-semibold">${o.socName}</td>
      <td class="text-start small text-muted">${o.destInfo || '—'}</td>
      <td class="text-end font-monospace fw-bold">${Number(o.weightKg || 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 })}</td>
      <td>${o.isHv ? '<span class="badge bg-danger">HV</span>' : 'No'}</td>
    </tr>
  `).join('');
};

document.addEventListener('DOMContentLoaded', () => {
  khoiTaoGiaoDienLichXeDOM();
});
