// ================= MODULE ĐỔI DES (ĐỘC LẬP) =================
// 1. Hỗ trợ lấy file từ SPX Order Tracking (3 trạng thái chuẩn) & đẩy thẳng lên tab "HCA HCB LH"
// 2. Scan / dán mã vận đơn -> Dò Zone ID -> Tra DATA SA SDD -> Ra Mã Hub & Sort Code theo DATA SA HCM

if (typeof API_BASE === 'undefined') {
  window.API_BASE = '/api';
}

const DOI_DES_TARGET_STATUSES = [
  'FMHub_Pickup_Done',
  'LMHub_Received',
  'FMHub_Pickup_Handover'
];

let globalDoiDesData = null;      // { orders, zones, hcaOrderCount, sddZoneCount, hcmHubCount, lastUpdateHca }
let parsedSpxUploadRows = [];     // Dữ liệu file SPX đã lọc sẵn chờ đẩy lên HCA HCB LH
let scannedDoiDesResults = [];    // Danh sách kết quả đã scan trong phiên hiện tại

// Âm thanh phản hồi khi scan mã vạch (không cần file mp3)
function phatAmThanhScanDoiDes(isOk = true) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isOk ? 'sine' : 'sawtooth';
    osc.frequency.value = isOk ? 1050 : 280;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (isOk ? 0.09 : 0.22));
  } catch (e) {}
}

// 1. DỰNG GIAO DIỆN TAB ĐỔI DES PHONG CÁCH CANVAS
function khoiTaoGiaoDienDoiDesDOM() {
  const sec = document.getElementById('section-doiDes');
  if (!sec || document.getElementById('doiDesWrapper')) return;

  sec.innerHTML = `
    <div id="doiDesWrapper">
      <!-- HERO BANNER CANVAS -->
      <div class="canvas-hero-banner shadow-sm mb-3">
        <div>
          <div class="fw-bold" style="font-size: 1.08rem; letter-spacing: 0.3px;">
            <i class="bi bi-arrow-left-right text-warning me-2"></i>CÔNG CỤ ĐỔI DES — DÒ HUB &amp; SORT CODE
          </div>
          <div style="font-size: 0.78rem; color: #94a3b8; margin-top: 2px;">
            Đồng bộ dữ liệu SPX (3 trạng thái) lên <b>HCA HCB LH</b> • Scan mã vận đơn tự dò <b>Zone ID → DATA SA SDD → DATA SA HCM</b>
          </div>
        </div>
        <div class="d-flex align-items-center flex-wrap gap-2">
          <span class="canvas-update-pill" id="doiDesSheetStatusPill">
            <i class="bi bi-database-check text-info"></i>
            <span id="lblDoiDesLastUpdate">Đang tải dữ liệu...</span>
          </span>
          <button type="button" class="btn btn-sm btn-outline-light fw-semibold" id="btnReloadDoiDes" onclick="window.loadDoiDesData(true)">
            <i class="bi bi-arrow-clockwise me-1"></i>Tải lại Sheet
          </button>
        </div>
      </div>

      <!-- KHỐI 1: ĐỒNG BỘ FILE TỪ SPX ORDER TRACKING LÊN HCA HCB LH -->
      <div class="card mb-3 overflow-hidden">
        <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <span class="canvas-icon-box" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;">
              <i class="bi bi-cloud-arrow-up-fill"></i>
            </span>
            <div>
              <div class="fw-bold text-dark" style="font-size:0.88rem;">Bước 1: Lấy file từ SPX Order Tracking &amp; Đẩy lên Sheet HCA HCB LH</div>
              <div class="text-muted" style="font-size:0.72rem;">
                3 trạng thái chuẩn:
                <span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace">FMHub_Pickup_Done</span>
                <span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace">LMHub_Received</span>
                <span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace">FMHub_Pickup_Handover</span>
              </div>
            </div>
          </div>
          <button type="button" class="btn btn-xs btn-outline-secondary py-1 px-2 fw-semibold" style="font-size:0.74rem;" onclick="window.toggleKhungUploadDoiDes()" id="btnToggleUploadDoiDes">
            <i class="bi bi-chevron-up" id="iconToggleUploadDoiDes"></i> Thu gọn
          </button>
        </div>

        <div id="bodyUploadSpxDoiDes" class="card-body p-3 bg-light">
          <div class="row g-3 align-items-stretch">
            <!-- CỘT TRÁI: MỞ SPX & COPY 3 TRẠNG THÁI -->
            <div class="col-12 col-lg-5">
              <div class="bg-white border rounded-3 p-3 h-100 d-flex flex-column justify-content-between">
                <div>
                  <div class="fw-bold text-dark mb-2" style="font-size:0.82rem;">
                    <span class="badge bg-dark me-1">1</span> Đăng nhập &amp; Tải file trên SPX
                  </div>
                  <p class="small text-muted mb-2" style="font-size:0.75rem; line-height:1.45;">
                    Bấm nút dưới để mở <b>SPX Order Tracking</b>, chọn đúng 3 trạng thái
                    <code>FMHub_Pickup_Done</code>, <code>LMHub_Received</code>, <code>FMHub_Pickup_Handover</code> rồi bấm <b>Export / Tải file Excel</b>.
                  </p>
                </div>
                <div class="d-flex flex-wrap gap-2 mt-2">
                  <a href="https://spx.shopee.vn/#/orderTracking" target="_blank" rel="noopener" class="btn btn-sm btn-primary fw-semibold flex-fill">
                    <i class="bi bi-box-arrow-up-right me-1"></i>Mở SPX Order Tracking
                  </a>
                  <button type="button" class="btn btn-sm btn-outline-secondary fw-semibold" onclick="window.copyBaTrangThaiSpx()" title="Sao chép nhanh tên 3 trạng thái">
                    <i class="bi bi-clipboard me-1"></i>Copy 3 trạng thái
                  </button>
                </div>
              </div>
            </div>

            <!-- CỘT PHẢI: KÉO THẢ / CHỌN FILE ĐẨY LÊN SHEET HCA HCB LH -->
            <div class="col-12 col-lg-7">
              <div class="bg-white border rounded-3 p-3 h-100">
                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <div class="fw-bold text-dark" style="font-size:0.82rem;">
                    <span class="badge bg-success me-1">2</span> Tải file SPX lên thẳng Sheet <b>HCA HCB LH</b>
                  </div>
                  <label class="form-check-label small fw-semibold text-primary d-flex align-items-center gap-1" style="cursor:pointer; font-size:0.74rem;">
                    <input type="checkbox" class="form-check-input mt-0" id="chkStrictFilter3Status" checked onchange="window.reprocessLastUploadedFileDoiDes()">
                    Tự lọc đúng 3 trạng thái
                  </label>
                </div>

                <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                  <input type="file" id="inputFileSpxDoiDes" class="form-control form-control-sm flex-grow-1" style="max-width: 340px;" accept=".xlsx,.xls,.csv" onchange="window.xuLyChonFileSpxDoiDes(event)">
                  <select id="selModeUploadHca" class="form-select form-select-sm fw-semibold" style="width: 145px;">
                    <option value="REPLACE" selected>Ghi đè mới (Khuyên dùng)</option>
                    <option value="APPEND">Nối thêm dòng</option>
                  </select>
                  <button type="button" class="btn btn-sm btn-success fw-bold px-3" id="btnDayFileLenHca" onclick="window.dayFileSpxLenSheetHca()" disabled>
                    <i class="bi bi-cloud-upload-fill me-1"></i>Up lên HCA HCB LH
                  </button>
                </div>

                <div id="lblPreviewUploadSpx" class="small text-muted" style="font-size:0.74rem;">
                  Chưa chọn file. Hỗ trợ định dạng <b>.xlsx</b>, <b>.xls</b>, <b>.csv</b> xuất trực tiếp từ SPX.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- KHỐI 2: SCAN / NHẬP MÃ ĐƠN & BẢNG KẾT QUẢ MÃ HUB + SORT CODE -->
      <div class="row g-3">
        <!-- CỘT TRÁI: Ô SCAN MÃ VẠCH + DÁN HÀNG LOẠT -->
        <div class="col-12 col-lg-4">
          <div class="card h-100">
            <div class="card-header bg-white py-2 px-3 d-flex justify-content-between align-items-center">
              <span class="fw-bold text-dark" style="font-size:0.86rem;">
                <i class="bi bi-upc-scan text-primary me-1"></i>Scan / Nhập Mã Đơn
              </span>
              <span class="badge bg-light text-secondary border font-monospace" id="badgeDoiDesDataStats">0 đơn</span>
            </div>
            <div class="card-body p-3 d-flex flex-column gap-3">
              <!-- Ô SCAN 1 MÃ (HỖ TRỢ MÁY QUÉT MÃ VẠCH TỰ ENTER) -->
              <div>
                <label class="form-label small fw-bold text-dark mb-1">
                  Quét mã vạch (tự dò ngay khi quét):
                </label>
                <div class="input-group">
                  <span class="input-group-text bg-white text-primary"><i class="bi bi-upc-scan"></i></span>
                  <input type="text" id="inputScanSingleDoiDes" class="form-control font-monospace fw-bold"
                         placeholder="Đặt con trỏ ở đây và quét mã..."
                         autocomplete="off"
                         onkeydown="if(event.key==='Enter'){ event.preventDefault(); window.xuLyScanDonLeDoiDes(); }">
                  <button type="button" class="btn btn-primary fw-bold px-3" onclick="window.xuLyScanDonLeDoiDes()">Dò</button>
                </div>
              </div>

              <!-- Ô DÁN HÀNG LOẠT NHIỀU MÃ -->
              <div class="flex-grow-1 d-flex flex-column">
                <label class="form-label small fw-bold text-dark mb-1">
                  Hoặc dán danh sách nhiều mã vận đơn (mỗi dòng 1 mã):
                </label>
                <textarea id="txtPasteBulkDoiDes" class="form-control font-monospace flex-grow-1" rows="7"
                          placeholder="VN266578763597J&#10;VN263840452301J&#10;VN266700107710S..."></textarea>
                <div class="d-flex gap-2 mt-2">
                  <button type="button" class="btn btn-sm btn-dark fw-bold flex-fill" style="background:#0f172a;" onclick="window.xuLyDanHangLoatDoiDes()">
                    <i class="bi bi-search me-1"></i>Dò danh sách đã dán
                  </button>
                  <button type="button" class="btn btn-sm btn-outline-danger fw-semibold" onclick="window.xoaToanBoKetQuaDoiDes()" title="Xóa bảng kết quả hiện tại">
                    <i class="bi bi-trash"></i> Xóa hết
                  </button>
                </div>
              </div>

              <!-- TÓM TẮT PHIÊN SCAN -->
              <div class="p-2 rounded bg-light border d-flex justify-content-around text-center" style="font-size:0.75rem;">
                <div>
                  <div class="text-muted">Đã scan</div>
                  <div class="fw-bold fs-6 text-dark font-monospace" id="cntDoiDesTotal">0</div>
                </div>
                <div class="border-start ps-3">
                  <div class="text-muted">Ra Sort Code</div>
                  <div class="fw-bold fs-6 text-success font-monospace" id="cntDoiDesMatched">0</div>
                </div>
                <div class="border-start ps-3">
                  <div class="text-muted">Chưa thấy / Lỗi</div>
                  <div class="fw-bold fs-6 text-danger font-monospace" id="cntDoiDesMissing">0</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- CỘT PHẢI: BẢNG KẾT QUẢ MÃ HUB + SORT CODE -->
        <div class="col-12 col-lg-8">
          <div class="card h-100 overflow-hidden d-flex flex-column">
            <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div class="d-flex align-items-center gap-2">
                <span class="fw-bold text-dark" style="font-size:0.86rem;">
                  <i class="bi bi-table text-success me-1"></i>Kết Quả Tra Cứu Mã Hub &amp; Sort Code
                </span>
              </div>
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-xs btn-warning text-dark fw-bold py-1 px-2" style="font-size:0.74rem;" onclick="window.copyKetQuaDoiDes('FULL')" title="Copy 3 cột: SPX Tracking Number | Hub Name | Sort Code để dán thẳng Excel/Sheet">
                  <i class="bi bi-clipboard-check-fill me-1"></i>Copy 3 cột (Mã | Hub | SortCode)
                </button>
                <button type="button" class="btn btn-xs btn-outline-primary fw-semibold py-1 px-2" style="font-size:0.74rem;" onclick="window.copyKetQuaDoiDes('SORTCODE')">
                  <i class="bi bi-clipboard me-1"></i>Copy Sort Code
                </button>
                <button type="button" class="btn btn-xs btn-success fw-semibold py-1 px-2" style="font-size:0.74rem;" onclick="window.xuatExcelKetQuaDoiDes()">
                  <i class="bi bi-file-earmark-excel me-1"></i>Xuất Excel
                </button>
              </div>
            </div>

            <div class="table-responsive flex-grow-1" style="max-height: 540px;">
              <table class="table table-hover table-sm align-middle mb-0" style="font-size:0.78rem;">
                <thead class="sticky-top">
                  <tr>
                    <th class="text-center" style="width:38px;">#</th>
                    <th class="text-start">SPX Tracking Number</th>
                    <th class="text-center">Zone ID</th>
                    <th class="text-center" style="width:72px;">Mã Hub</th>
                    <th class="text-start">Hub Name (DATA SA HCM)</th>
                    <th class="text-start">Sort Code (DATA SA HCM)</th>
                    <th class="text-center" style="width:42px;">Xóa</th>
                  </tr>
                </thead>
                <tbody id="tbodyKetQuaDoiDes">
                  <tr>
                    <td colspan="7" class="text-center py-5 text-muted">
                      <i class="bi bi-upc-scan fs-2 d-block mb-1 opacity-50"></i>
                      Quét mã vận đơn hoặc dán danh sách bên trái để dò <b>Mã Hub</b> &amp; <b>Sort Code</b>.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// 2. TẢI DỮ LIỆU TRA CỨU TỪ BACKEND
window.loadDoiDesData = async function(force = false) {
  khoiTaoGiaoDienDoiDesDOM();
  const btn = document.getElementById('btnReloadDoiDes');
  const lbl = document.getElementById('lblDoiDesLastUpdate');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang nạp...';
  }
  if (lbl && !globalDoiDesData) lbl.innerText = 'Đang đồng bộ 3 sheet...';

  try {
    const url = force
      ? `${window.API_BASE}/doi-des/data?force=1&_t=${Date.now()}`
      : `${window.API_BASE}/doi-des/data?_t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || `HTTP ${res.status}`);

    globalDoiDesData = data;
    if (lbl) lbl.innerText = `${data.lastUpdateHca || 'Đã đồng bộ'} • ${data.hcaOrderCount || 0} đơn HCA`;
    const statBadge = document.getElementById('badgeDoiDesDataStats');
    if (statBadge) {
      statBadge.innerText = `${Object.keys(data.orders || {}).length.toLocaleString('vi-VN')} đơn | ${data.sddZoneCount || 0} Zone`;
    }

    // Tự động focus vào ô scan mã vạch
    setTimeout(() => document.getElementById('inputScanSingleDoiDes')?.focus(), 120);
  } catch (err) {
    if (lbl) lbl.innerText = `Lỗi tải dữ liệu: ${err.message}`;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Tải lại Sheet';
    }
  }
};

// 3. TIỆN ÍCH THU GỌN & COPY 3 TRẠNG THÁI SPX
window.toggleKhungUploadDoiDes = function() {
  const body = document.getElementById('bodyUploadSpxDoiDes');
  const btn = document.getElementById('btnToggleUploadDoiDes');
  if (!body || !btn) return;
  const isHidden = body.style.display === 'none';
  body.style.display = isHidden ? 'block' : 'none';
  btn.innerHTML = isHidden
    ? '<i class="bi bi-chevron-up"></i> Thu gọn'
    : '<i class="bi bi-chevron-down"></i> Mở rộng';
};

window.copyBaTrangThaiSpx = function() {
  const txt = DOI_DES_TARGET_STATUSES.join(', ');
  navigator.clipboard.writeText(txt)
    .then(() => alert(`✅ Đã sao chép 3 trạng thái:\n${txt}`))
    .catch(() => alert(txt));
};

// 4. ĐỌC FILE EXCEL / CSV TẢI TỪ SPX & LỌC ĐÚNG 3 TRẠNG THÁI
let _lastRawSpxSheetRows = [];

function timChiSoCotHeader(headersNorm, aliases) {
  for (const a of aliases) {
    const idx = headersNorm.findIndex(h => h === a);
    if (idx !== -1) return idx;
  }
  for (const a of aliases) {
    const idx = headersNorm.findIndex(h => h.includes(a));
    if (idx !== -1) return idx;
  }
  return -1;
}

window.xuLyChonFileSpxDoiDes = async function(ev) {
  const file = ev?.target?.files?.[0];
  const lbl = document.getElementById('lblPreviewUploadSpx');
  const btnUp = document.getElementById('btnDayFileLenHca');
  if (!file) return;

  if (typeof XLSX === 'undefined') {
    alert('Thiếu thư viện đọc Excel (SheetJS). Vui lòng tải lại trang (Ctrl + F5)!');
    return;
  }

  if (lbl) lbl.innerHTML = '<span class="spinner-border spinner-border-sm text-primary me-1"></span>Đang đọc và phân tích file SPX...';
  if (btnUp) btnUp.disabled = true;

  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });

    if (!rawRows || rawRows.length < 2) {
      throw new Error('File không có dữ liệu hoặc bị trống!');
    }
    _lastRawSpxSheetRows = rawRows;
    window.reprocessLastUploadedFileDoiDes();
  } catch (err) {
    parsedSpxUploadRows = [];
    if (lbl) lbl.innerHTML = `<span class="text-danger fw-bold"><i class="bi bi-x-circle me-1"></i>Lỗi đọc file: ${err.message}</span>`;
    if (btnUp) btnUp.disabled = true;
  }
};

window.reprocessLastUploadedFileDoiDes = function() {
  if (!_lastRawSpxSheetRows || _lastRawSpxSheetRows.length < 2) return;

  const lbl = document.getElementById('lblPreviewUploadSpx');
  const btnUp = document.getElementById('btnDayFileLenHca');
  const strict3 = document.getElementById('chkStrictFilter3Status')?.checked ?? true;

  const headers = (_lastRawSpxSheetRows[0] || []).map(h =>
    String(h || '').trim().toLowerCase().replace(/[\s_-]+/g, ' ')
  );

  // Ánh xạ đúng 17 cột A:Q của sheet HCA HCB LH
  const colIdx = {
    tracking: timChiSoCotHeader(headers, ['spx tracking number', 'tracking number', 'shipment id', 'order id', 'mã vận đơn', 'spx tn']),
    zone:     timChiSoCotHeader(headers, ['zone code', 'zone id', 'delivery zone', 'destination zone', 'dest zone']),
    locType:  timChiSoCotHeader(headers, ['location type']),
    curSt:    timChiSoCotHeader(headers, ['current station name', 'current station']),
    drvId:    timChiSoCotHeader(headers, ['driver id', 'rider id']),
    drvName:  timChiSoCotHeader(headers, ['driver name', 'rider name']),
    recvTime: timChiSoCotHeader(headers, ['current station received time', 'received time']),
    ohTime:   timChiSoCotHeader(headers, ['on hold time', 'onhold time']),
    ohReason: timChiSoCotHeader(headers, ['on hold reason', 'onhold reason']),
    whsId:    timChiSoCotHeader(headers, ['whs id', 'warehouse id']),
    status:   timChiSoCotHeader(headers, ['order status', 'status', 'current status']),
    delivTm:  timChiSoCotHeader(headers, ['delivering time']),
    sortCode: timChiSoCotHeader(headers, ['sort code', 'sortcode', 'destination sort code']),
    nextSt:   timChiSoCotHeader(headers, ['next station name', 'next station']),
    hv:       timChiSoCotHeader(headers, ['high value', 'hv', 'is hv']),
    weight:   timChiSoCotHeader(headers, ['chargeable weight', 'weight'])
  };

  if (colIdx.tracking === -1) {
    // Dự phòng nếu file đã theo đúng thứ tự cột của HCA HCB LH
    colIdx.tracking = 0;
    if (colIdx.zone === -1) colIdx.zone = 1;
    if (colIdx.status === -1) colIdx.status = 10;
  }

  const targetLower = DOI_DES_TARGET_STATUSES.map(s => s.toLowerCase());
  const statusCounter = {};
  const mappedRows = [];
  const totalRaw = _lastRawSpxSheetRows.length - 1;

  for (let i = 1; i < _lastRawSpxSheetRows.length; i++) {
    const r = _lastRawSpxSheetRows[i] || [];
    const trackingVal = String(r[colIdx.tracking] || '').trim();
    if (!trackingVal) continue;

    const statusVal = colIdx.status !== -1 ? String(r[colIdx.status] || '').trim() : '';
    if (strict3 && colIdx.status !== -1) {
      if (!targetLower.includes(statusVal.toLowerCase())) continue;
    }

    if (statusVal) statusCounter[statusVal] = (statusCounter[statusVal] || 0) + 1;

    const getV = (idx) => (idx !== -1 && r[idx] !== undefined && r[idx] !== null) ? String(r[idx]).trim() : '';

    mappedRows.push([
      trackingVal,
      getV(colIdx.zone),
      getV(colIdx.locType),
      getV(colIdx.curSt),
      getV(colIdx.drvId) || '0',
      getV(colIdx.drvName),
      getV(colIdx.recvTime),
      getV(colIdx.ohTime),
      getV(colIdx.ohReason) || '0',
      getV(colIdx.whsId),
      statusVal,
      getV(colIdx.delivTm),
      getV(colIdx.sortCode),
      getV(colIdx.nextSt),
      getV(colIdx.hv) || 'NO',
      getV(colIdx.weight),
      ''
    ]);
  }

  parsedSpxUploadRows = mappedRows;

  const breakdownTxt = Object.keys(statusCounter)
    .map(k => `<span class="badge bg-info-subtle text-dark border ms-1">${k}: <b>${statusCounter[k]}</b></span>`)
    .join('');

  if (mappedRows.length > 0) {
    if (lbl) {
      lbl.innerHTML = `<span class="text-success fw-bold"><i class="bi bi-check-circle-fill me-1"></i>Hợp lệ ${mappedRows.length.toLocaleString('vi-VN')} / ${totalRaw.toLocaleString('vi-VN')} dòng</span> ${breakdownTxt}`;
    }
    if (btnUp) btnUp.disabled = false;
  } else {
    if (lbl) {
      lbl.innerHTML = `<span class="text-danger fw-bold"><i class="bi bi-exclamation-triangle-fill me-1"></i>0 dòng khớp 3 trạng thái chuẩn trong tổng ${totalRaw} dòng!</span> (Thử kiểm tra lại bộ lọc trên SPX hoặc bỏ tick "Tự lọc đúng 3 trạng thái")`;
    }
    if (btnUp) btnUp.disabled = true;
  }
};

window.dayFileSpxLenSheetHca = async function() {
  if (!parsedSpxUploadRows || parsedSpxUploadRows.length === 0) {
    alert('Chưa có dữ liệu hợp lệ để đẩy lên Sheet!');
    return;
  }

  const mode = document.getElementById('selModeUploadHca')?.value || 'REPLACE';
  const btn = document.getElementById('btnDayFileLenHca');
  const lbl = document.getElementById('lblPreviewUploadSpx');

  if (!confirm(`Xác nhận đẩy ${parsedSpxUploadRows.length.toLocaleString('vi-VN')} đơn lên tab "HCA HCB LH" (Chế độ: ${mode === 'REPLACE' ? 'Ghi đè mới' : 'Nối thêm'})?`)) {
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang đẩy lên Sheet...';
  }

  try {
    const res = await fetch(`${window.API_BASE}/doi-des/upload-hca`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: parsedSpxUploadRows, mode })
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || `HTTP ${res.status}`);

    if (lbl) {
      lbl.innerHTML = `<span class="text-success fw-bold"><i class="bi bi-cloud-check-fill me-1"></i>${data.message} (${data.updatedAt})</span>`;
    }
    alert(`✅ ${data.message}`);
    // Tải lại cache Đổi Des ngay lập tức để scan được các đơn vừa up
    await window.loadDoiDesData(true);
  } catch (err) {
    alert('❌ Lỗi tải lên Sheet: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = parsedSpxUploadRows.length === 0;
      btn.innerHTML = '<i class="bi bi-cloud-upload-fill me-1"></i>Up lên HCA HCB LH';
    }
  }
};

// 5. TRA CỨU MÃ ĐƠN -> ZONE ID -> DATA SA SDD -> MÃ HUB + SORT CODE (DATA SA HCM)
function traCuuMotMaDonDoiDes(rawCode) {
  const code = (rawCode || '').toString().trim().toUpperCase();
  if (!code) return null;

  const ordersMap = (globalDoiDesData && globalDoiDesData.orders) ? globalDoiDesData.orders : {};
  const zonesMap = (globalDoiDesData && globalDoiDesData.zones) ? globalDoiDesData.zones : {};

  const orderInfo = ordersMap[code] || null;
  if (!orderInfo) {
    return {
      trackingNumber: code,
      zoneId: '',
      stationId: '',
      hubName: '',
      sortCode: '',
      quanPhuongCu: '',
      status: '',
      source: '',
      state: 'NOT_FOUND_ORDER',
      errorMsg: 'Không thấy mã đơn trong HCA HCB LH'
    };
  }

  const zoneId = (orderInfo.zoneId || '').toUpperCase();
  const zoneInfo = zoneId ? (zonesMap[zoneId] || null) : null;

  if (!zoneId || !zoneInfo) {
    return {
      trackingNumber: code,
      zoneId: zoneId || 'Trống Zone',
      stationId: '',
      hubName: orderInfo.nextStation || '',
      sortCode: orderInfo.currentSortCode || '',
      quanPhuongCu: '',
      status: orderInfo.status || '',
      source: orderInfo.source || '',
      state: 'NOT_FOUND_ZONE',
      errorMsg: zoneId ? `Zone ${zoneId} chưa có trong DATA SA SDD` : 'Đơn chưa có Zone ID'
    };
  }

  const hasHubSort = Boolean(zoneInfo.hubName || zoneInfo.sortCode);
  return {
    trackingNumber: code,
    zoneId: zoneInfo.zoneId,
    stationId: zoneInfo.stationId || zoneInfo.hubCodeNdd || '',
    hubName: zoneInfo.hubName || '',
    sortCode: zoneInfo.sortCode || '',
    quanPhuongCu: zoneInfo.quanPhuongCu || '',
    status: orderInfo.status || '',
    source: orderInfo.source || '',
    state: hasHubSort ? 'OK' : 'NOT_FOUND_HCM',
    errorMsg: hasHubSort ? '' : `Chưa khớp "${zoneInfo.quanPhuongCu}" trong DATA SA HCM`
  };
}

window.xuLyScanDonLeDoiDes = async function() {
  const inp = document.getElementById('inputScanSingleDoiDes');
  if (!inp) return;
  const code = inp.value.trim().toUpperCase();
  inp.value = '';
  inp.focus();
  if (!code) return;

  if (!globalDoiDesData) {
    await window.loadDoiDesData(false);
  }

  // Nếu đã quét trước đó -> Đưa lên đầu danh sách để dễ nhìn (chống trùng dòng)
  const existIdx = scannedDoiDesResults.findIndex(r => r.trackingNumber === code);
  if (existIdx !== -1) {
    const [existing] = scannedDoiDesResults.splice(existIdx, 1);
    scannedDoiDesResults.unshift(existing);
    phatAmThanhScanDoiDes(existing.state === 'OK');
    renderBangKetQuaDoiDes();
    return;
  }

  const result = traCuuMotMaDonDoiDes(code);
  if (result) {
    scannedDoiDesResults.unshift(result);
    phatAmThanhScanDoiDes(result.state === 'OK');
    renderBangKetQuaDoiDes();
  }
};

window.xuLyDanHangLoatDoiDes = async function() {
  const txtArea = document.getElementById('txtPasteBulkDoiDes');
  if (!txtArea) return;
  const raw = txtArea.value || '';
  const codes = raw
    .split(/[\r\n,;\t\s]+/)
    .map(s => s.trim().toUpperCase())
    .filter(Boolean);

  if (codes.length === 0) {
    alert('Vui lòng dán ít nhất 1 mã vận đơn!');
    return;
  }

  if (!globalDoiDesData) {
    await window.loadDoiDesData(false);
  }

  const existingSet = new Set(scannedDoiDesResults.map(r => r.trackingNumber));
  const newlyAdded = [];
  codes.forEach(code => {
    if (existingSet.has(code)) return;
    existingSet.add(code);
    const res = traCuuMotMaDonDoiDes(code);
    if (res) newlyAdded.push(res);
  });

  // Giữ đúng thứ tự dán từ trên xuống dưới
  scannedDoiDesResults = [...newlyAdded, ...scannedDoiDesResults];
  txtArea.value = '';
  phatAmThanhScanDoiDes(true);
  renderBangKetQuaDoiDes();
};

window.xoaMotDongDoiDes = function(trackingNumber) {
  scannedDoiDesResults = scannedDoiDesResults.filter(r => r.trackingNumber !== trackingNumber);
  renderBangKetQuaDoiDes();
};

window.xoaToanBoKetQuaDoiDes = function() {
  if (scannedDoiDesResults.length === 0) return;
  if (!confirm(`Xóa toàn bộ ${scannedDoiDesResults.length} mã đơn khỏi bảng kết quả hiện tại?`)) return;
  scannedDoiDesResults = [];
  renderBangKetQuaDoiDes();
};

function renderBangKetQuaDoiDes() {
  const tbody = document.getElementById('tbodyKetQuaDoiDes');
  const elTotal = document.getElementById('cntDoiDesTotal');
  const elOk = document.getElementById('cntDoiDesMatched');
  const elMiss = document.getElementById('cntDoiDesMissing');

  const okCount = scannedDoiDesResults.filter(r => r.state === 'OK').length;
  const missCount = scannedDoiDesResults.length - okCount;

  if (elTotal) elTotal.innerText = scannedDoiDesResults.length;
  if (elOk) elOk.innerText = okCount;
  if (elMiss) elMiss.innerText = missCount;

  if (!tbody) return;
  if (scannedDoiDesResults.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center py-5 text-muted">
          <i class="bi bi-upc-scan fs-2 d-block mb-1 opacity-50"></i>
          Quét mã vận đơn hoặc dán danh sách bên trái để dò <b>Mã Hub</b> &amp; <b>Sort Code</b>.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = scannedDoiDesResults.map((item, idx) => {
    const isOk = item.state === 'OK';
    const rowCls = isOk ? '' : 'table-danger';
    const safeTn = item.trackingNumber.replace(/'/g, "\\'");

    return `
      <tr class="${rowCls}">
        <td class="text-center text-muted small">${idx + 1}</td>
        <td class="text-start">
          <div class="font-monospace fw-bold ${isOk ? 'text-primary' : 'text-danger'}">${item.trackingNumber}</div>
          ${item.status ? `<div class="text-muted" style="font-size:0.67rem;">${item.status} ${item.source && item.source !== 'HCA HCB LH' ? `(${item.source})` : ''}</div>` : ''}
        </td>
        <td class="text-center">
          <div class="font-monospace fw-semibold text-dark">${item.zoneId || '—'}</div>
          ${item.quanPhuongCu ? `<div class="text-muted" style="font-size:0.67rem;">${item.quanPhuongCu}</div>` : ''}
        </td>
        <td class="text-center font-monospace fw-bold text-secondary">${item.stationId || '—'}</td>
        <td class="text-start fw-semibold text-dark">
          ${item.hubName || `<span class="text-danger small">${item.errorMsg}</span>`}
        </td>
        <td class="text-start">
          ${item.sortCode
            ? `<span class="badge bg-success-subtle text-success border border-success-subtle font-monospace fw-bold" style="font-size:0.76rem;">${item.sortCode}</span>`
            : `<span class="badge bg-danger-subtle text-danger">Không có</span>`}
        </td>
        <td class="text-center">
          <button type="button" class="btn btn-xs btn-link text-danger p-0" onclick="window.xoaMotDongDoiDes('${safeTn}')" title="Xóa dòng này">
            <i class="bi bi-x-circle-fill"></i>
          </button>
        </td>
      </tr>`;
  }).join('');
}

// 6. COPY & XUẤT EXCEL KẾT QUẢ ĐỔI DES
window.copyKetQuaDoiDes = function(type) {
  if (scannedDoiDesResults.length === 0) {
    alert('Chưa có dữ liệu để sao chép!');
    return;
  }

  let textOut = '';
  if (type === 'FULL') {
    // Định dạng 3 cột ngăn cách bằng Tab: SPX Tracking Number | Hub Name | Sort Code (dán thẳng vào Sheet/Excel)
    textOut = scannedDoiDesResults
      .map(r => `${r.trackingNumber}\t${r.hubName || ''}\t${r.sortCode || ''}`)
      .join('\n');
  } else {
    textOut = scannedDoiDesResults
      .map(r => r.sortCode || '')
      .filter(Boolean)
      .join('\n');
  }

  navigator.clipboard.writeText(textOut)
    .then(() => alert(`✅ Đã sao chép ${scannedDoiDesResults.length} dòng (${type === 'FULL' ? 'Mã đơn | Hub Name | Sort Code' : 'Sort Code'})!`))
    .catch(err => alert('Lỗi sao chép: ' + err));
};

window.xuatExcelKetQuaDoiDes = function() {
  if (scannedDoiDesResults.length === 0) {
    alert('Chưa có dữ liệu để xuất Excel!');
    return;
  }
  if (typeof XLSX === 'undefined') {
    alert('Thiếu thư viện SheetJS!');
    return;
  }

  const aoa = [
    ['SPX Tracking Number', 'Hub Name', 'Sort Code', 'Mã Hub (Station ID)', 'Zone ID', 'Quận / Phường cũ', 'Trạng Thái']
  ];
  scannedDoiDesResults.forEach(r => {
    aoa.push([r.trackingNumber, r.hubName, r.sortCode, r.stationId, r.zoneId, r.quanPhuongCu, r.status || r.errorMsg]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DOI_DES');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  XLSX.writeFile(wb, `Doi_Des_${stamp}.xlsx`);
};

document.addEventListener('DOMContentLoaded', () => {
  khoiTaoGiaoDienDoiDesDOM();
});
