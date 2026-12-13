// ================= MODULE LỊCH XE & ĐỔ DATA SPX LÊN SHEET (GID=252177175) =================
if (typeof API_BASE === 'undefined') {
  window.API_BASE = '/api';
}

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
            Chia luồng <b>HCM Mega SOC • BD B Mega SOC • SW SOC</b> • Cân nặng tính theo <b>Input Weight(Kg)</b> &amp; định mức tải trọng xe
          </div>
        </div>
        <div class="d-flex align-items-center flex-wrap gap-2">
          <span class="canvas-update-pill">
            <i class="bi bi-clock-history text-info"></i>
            <span id="lblLichXeLastUpdate">Đang tải dữ liệu...</span>
          </span>
          <button type="button" class="btn btn-sm btn-outline-light fw-semibold" id="btnReloadLichXe" onclick="window.loadLichXeData(true)">
            <i class="bi bi-arrow-clockwise me-1"></i>Tải lại Sheet
          </button>
        </div>
      </div>

      <!-- KHỐI 1: ĐỔ DATA SPX LÊN SHEET LỊCH XE (GID=252177175) -->
      <div class="card mb-3 overflow-hidden">
        <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <span class="canvas-icon-box" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;">
              <i class="bi bi-cloud-arrow-down-fill"></i>
            </span>
            <div>
              <div class="fw-bold text-dark" style="font-size:0.88rem;">Đổ Dữ Liệu SPX → Sheet Lịch Xe (gid=252177175)</div>
              <div class="text-muted d-flex flex-wrap gap-1 mt-1" style="font-size:0.68rem;">
                ${LICH_XE_TARGET_STATUSES.map(st => `<span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace">${st}</span>`).join('')}
              </div>
            </div>
          </div>
          <div class="d-flex align-items-center flex-wrap gap-2">
            <button type="button" class="btn btn-sm btn-primary fw-bold px-3 shadow-sm" id="btnAutoDownDataLichXe" onclick="window.batDauTuDongDownDataLichXe()">
              <i class="bi bi-lightning-charge-fill text-warning me-1"></i>Đổ Data Lịch Xe (Tự động)
            </button>
            <button type="button" class="btn btn-xs btn-outline-primary py-1 px-2 fw-semibold" style="font-size:0.74rem;" onclick="window.moModalCaiExtensionLichXe()">

              <i class="bi bi-puzzle-fill me-1"></i>Cài Extension chung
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
              <i class="bi bi-cloud-upload-fill me-1"></i>Đẩy lên Sheet Lịch Xe
            </button>
          </div>
          <div id="lblPreviewUploadLichXe" class="small text-muted" style="font-size:0.74rem;">
            Tự động lọc đúng 7 trạng thái (FMHub_Received, FMHub_Packed, FMHub_Packing, LMHub_Received, LMHub_Packed, LMHub_Packing, Return_LMHub_Received).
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

      <!-- KHỐI 4: DANH SÁCH CHUYẾN XE TỪ SHEET LỊCH XE (GID=1521674286) -->
      <div class="card overflow-hidden">
        <div class="card-header bg-white py-2 px-3 d-flex justify-content-between align-items-center">
          <span class="fw-bold text-dark" style="font-size:0.88rem;">
            <i class="bi bi-list-columns-reverse text-success me-1"></i>DANH SÁCH CHUYẾN XE &amp; ĐỊNH MỨC TẢI TRỌNG TRÊN SHEET
          </span>
          <span class="badge bg-primary-subtle text-primary fw-bold" id="badgeCountChuyenXe">0 chuyến</span>
        </div>
        <div class="table-responsive" style="max-height: 460px;">
          <table class="table table-hover table-sm align-middle mb-0 text-center" style="font-size:0.8rem;">
            <thead class="sticky-top" id="theadDanhSachChuyenXe">
              <tr>
                <th>STT</th>
                <th>Giờ / Chuyến</th>
                <th>Luồng SOC</th>
                <th>Loại Xe</th>
                <th>Định Mức (Kg)</th>
                <th>Biển Số / Ghi Chú</th>
              </tr>
            </thead>
            <tbody id="tbodyDanhSachChuyenXe">
              <tr><td colspan="6" class="py-4 text-muted">Đang tải danh sách xe...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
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
                    <th class="text-end">Input Weight (Kg)</th>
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

function capNhatTienTrinhLichXe(pct, text, barColor = 'bg-primary', done = false) {
  const box = document.getElementById('lichXeAutoProgressBox');
  const txt = document.getElementById('lichXeProgressText');
  const pctEl = document.getElementById('lichXeProgressPct');
  const bar = document.getElementById('lichXeProgressBar');
  if (!box || !bar) return;

  box.style.display = 'block';
  const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
  bar.style.width = `${safePct}%`;
  bar.className = `progress-bar ${done ? '' : 'progress-bar-striped progress-bar-animated'} ${barColor}`;
  if (pctEl) {
    pctEl.innerText = `${safePct}%`;
    pctEl.className = `badge font-monospace ${barColor}`;
  }
  if (txt) {
    txt.innerHTML = done ? text : `<span class="spinner-border spinner-border-sm text-primary me-1"></span>${text}`;
  }
}

window.moModalCaiExtensionLichXe = function() {
  const modalExt = document.getElementById('modalHuongDanExtensionSpx');
  if (modalExt) {
    // Chuyển modal ra trực tiếp <body> để không bị ẩn theo #section-doiDes gây đơ màn hình đen
    if (modalExt.parentElement !== document.body) {
      document.body.appendChild(modalExt);
    }
    if (typeof window.moModalHuongDanExtensionSpx === 'function') {
      window.moModalHuongDanExtensionSpx();
    } else {
      bootstrap.Modal.getOrCreateInstance(modalExt).show();
    }
    return;
  }

  // Dự phòng nếu chưa từng mở tab Đổi Des: tự dựng modal tải Extension v1.5.0 ngay trên <body>
  let fallbackModal = document.getElementById('modalExtLichXeFallback');
  if (!fallbackModal) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalExtLichXeFallback" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header bg-dark text-white py-2 px-3">
              <h6 class="modal-title fw-bold mb-0"><i class="bi bi-puzzle-fill text-warning me-2"></i>Cập nhật Extension KV2 SPX Auto Bridge (v1.5.0)</h6>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 small">
              <div class="alert alert-warning py-2 mb-3">
                Cần cài bản Extension <b>v1.5.0</b> để dùng chung cho cả <b>Đổi Des</b> và <b>Đổ Data Lịch Xe</b>.
              </div>
              <ol class="ps-3 mb-3 lh-lg">
                <li>Nhấn nút bên dưới để tải <code>KV2_SPX_Auto_Bridge_v1.5.0.zip</code> rồi giải nén.</li>
                <li>Vào <code>chrome://extensions</code>, xóa bản cũ và chọn <b>Load unpacked</b> thư mục vừa giải nén.</li>
                <li>Quay lại web bấm <b>Ctrl + F5</b> rồi bấm lại <b>Đổ Data Lịch Xe (Tự động)</b>.</li>
              </ol>
              <a href="${window.API_BASE}/doi-des/download-extension" class="btn btn-primary w-100 fw-bold">
                <i class="bi bi-download me-1"></i>Tải Extension v1.5.0 (.zip)
              </a>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    fallbackModal = document.getElementById('modalExtLichXeFallback');
  }
  bootstrap.Modal.getOrCreateInstance(fallbackModal).show();
};

window.batDauTuDongDownDataLichXe = function() {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichXe')) return;
  const hasExt = document.documentElement.dataset.kv2SpxExt === '1';
  const ver = document.documentElement.dataset.kv2SpxExtVer || '';
  if (!hasExt || ver !== '1.5.0') {
    window.moModalCaiExtensionLichXe();
    return;
  }

  const btn = document.getElementById('btnAutoDownDataLichXe');
  if (btn) btn.disabled = true;

  capNhatTienTrinhLichXe(10, 'Đang mở cửa sổ đăng nhập SPX Order Tracking (Lịch Xe)...', 'bg-primary', false);
  window.postMessage({
    source: 'KV2_WEBAPP',
    type: 'KV2_SPX_START',
    jobType: 'LICH_XE',
    statuses: LICH_XE_TARGET_STATUSES
  }, '*');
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
      capNhatTienTrinhLichXe(82, `Đang đọc & lọc 7 trạng thái từ file ${msg.fileName || 'SPX'}...`, 'bg-info', false);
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
      const rawRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
      if (!rawRows || rawRows.length < 2) throw new Error('File tải từ SPX không có dữ liệu!');

      _lastRawSpxLichXeRows = rawRows;
      phanTichDuLieuUploadLichXe();

      if (!parsedLichXeRows || parsedLichXeRows.length === 0) {
        throw new Error('Không tìm thấy dòng nào khớp 7 trạng thái Lịch Xe trong file vừa tải!');
      }

      capNhatTienTrinhLichXe(90, `Đang đẩy ${parsedLichXeRows.length.toLocaleString('vi-VN')} đơn lên Sheet Lịch Xe (gid=252177175)...`, 'bg-warning text-dark', false);
      await window.dayFileSpxLenSheetLichXe(true);

      capNhatTienTrinhLichXe(100, `✅ Hoàn tất! Đã cập nhật ${parsedLichXeRows.length.toLocaleString('vi-VN')} đơn lên Sheet Lịch Xe.`, 'bg-success', true);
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
  const rawHeaders = _lastRawSpxLichXeRows[0] || [];
  parsedLichXeHeaders = rawHeaders.map(h => String(h ?? '').trim());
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
    kept.push(r.map(v => (v === undefined || v === null) ? '' : String(v).trim()));
  }
  parsedLichXeRows = kept;
}

window.xuLyChonFileSpxLichXe = async function(ev) {
  const file = ev?.target?.files?.[0];
  const lbl = document.getElementById('lblPreviewUploadLichXe');
  const btnUp = document.getElementById('btnDayFileLenLichXe');
  if (!file || typeof XLSX === 'undefined') return;

  try {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const isZipXlsx = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
    const isOldXls = bytes.length >= 2 && bytes[0] === 0xd0 && bytes[1] === 0xcf;
    const wb = (isZipXlsx || isOldXls)
      ? XLSX.read(bytes, { type: 'array' })
      : XLSX.read(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''), { type: 'string' });

    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    _lastRawSpxLichXeRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
    phanTichDuLieuUploadLichXe();

    if (parsedLichXeRows.length > 0) {
      if (lbl) lbl.innerHTML = `<span class="text-success fw-bold">✅ Hợp lệ ${parsedLichXeRows.length.toLocaleString('vi-VN')} dòng khớp 7 trạng thái Lịch Xe.</span>`;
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
    const res = await fetch(`${window.API_BASE}/lich-xe/upload-spx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ headers: parsedLichXeHeaders, rows: parsedLichXeRows, mode })
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || `HTTP ${res.status}`);
    if (!isAutoMode) alert(`✅ ${data.message}`);
    await window.loadLichXeData(true);
  } catch (err) {
    if (isAutoMode) throw err;
    alert('❌ Lỗi đẩy lên Sheet Lịch Xe: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = parsedLichXeRows.length === 0;
      btn.innerHTML = '<i class="bi bi-cloud-upload-fill me-1"></i>Đẩy lên Sheet Lịch Xe';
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
    if (lbl) lbl.innerText = `Cập nhật: ${data.lastUpdate || ''} • ${(data.totalOrders || 0).toLocaleString('vi-VN')} đơn`;
    window.renderBangCanDoiLichXe();
    window.renderDanhSachChuyenXe();
  } catch (err) {
    if (lbl) lbl.innerText = `Lỗi tải Lịch Xe: ${err.message}`;
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Tải lại Sheet'; }
  }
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
      document.getElementById('lxSubHcm').innerText = `${l.soDon} đơn • ${l.soDonHv} HV • Thiếu: ${missingTrucks} xe`;
    } else if (l.socName === 'BD B Mega SOC') {
      document.getElementById('lxKpiBdbKg').innerText = `${l.tongKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg`;
      document.getElementById('lxSubBdb').innerText = `${l.soDon} đơn • ${l.soDonHv} HV • Thiếu: ${missingTrucks} xe`;
    } else if (l.socName === 'SW SOC') {
      document.getElementById('lxKpiSwKg').innerText = `${l.tongKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg`;
      document.getElementById('lxSubSw').innerText = `${l.soDon} đơn • ${l.soDonHv} HV • Thiếu: ${missingTrucks} xe`;
    }

    const safeSoc = l.socName.replace(/'/g, "\\'");
    return `
      <tr style="cursor:pointer;" onclick="window.xemChiTietDonLichXe('${safeSoc}')">
        <td class="text-start ps-3 fw-bold text-dark">${l.socName}</td>
        <td class="font-monospace fw-bold text-primary">${l.soDon.toLocaleString('vi-VN')}</td>
        <td class="font-monospace fw-bold text-danger">${l.soDonHv.toLocaleString('vi-VN')}</td>
        <td class="font-monospace fw-bold text-dark">${l.tongKg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg</td>
        <td class="font-monospace">${l.soXeCo} xe</td>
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
  document.getElementById('lxSubTotal').innerText = `${sumOrders} đơn • ${sumHv} HV • Thiếu: ${sumMissingTrucks} xe`;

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

window.renderDanhSachChuyenXe = function() {
  const tbody = document.getElementById('tbodyDanhSachChuyenXe');
  const badge = document.getElementById('badgeCountChuyenXe');
  if (!tbody || !globalLichXeData) return;

  const trips = globalLichXeData.trips || [];
  if (badge) badge.innerText = `${trips.length} chuyến`;

  if (trips.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="py-4 text-muted">Chưa có dữ liệu chuyến xe trên tab Lịch Xe (gid=1521674286)</td></tr>';
    return;
  }

  tbody.innerHTML = trips.map((t, idx) => `
    <tr>
      <td class="text-muted small">${idx + 1}</td>
      <td class="font-monospace fw-bold text-primary">${t.gioHoacChuyen || '—'}</td>
      <td class="fw-bold text-dark">${t.socName || '—'}</td>
      <td><span class="badge bg-info-subtle text-dark border">${t.loaiXe || '—'}</span></td>
      <td class="font-monospace fw-bold text-success">${(t.dinhMucKg || 0).toLocaleString('vi-VN')} kg</td>
      <td class="text-start small text-muted">${t.ghiChu || '—'}</td>
    </tr>
  `).join('');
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
      <td class="text-end font-monospace fw-bold">${(o.weightKg || 0).toFixed(2)}</td>
      <td>${o.isHv ? '<span class="badge bg-danger">HV</span>' : 'No'}</td>
    </tr>
  `).join('');
};

document.addEventListener('DOMContentLoaded', () => {
  khoiTaoGiaoDienLichXeDOM();
});
