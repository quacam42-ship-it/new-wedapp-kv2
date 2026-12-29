// ================= MODULE ĐỔI DES (ĐỘC LẬP) =================
if (typeof API_BASE === 'undefined') {
  window.API_BASE = '/api';
}

const REQUIRED_SPX_EXT_VER = '1.5.11';
const DOI_DES_TARGET_STATUSES = [
  'FMHub_Pickup_Done',
  'LMHub_Received',
  'FMHub_Pickup_Handedover',
  'LMHub_LHUnloaded',
  'FMhub_Pickup_Handedover_to_Station'
];

// 3 trạng thái bắt buộc phải dùng máy PDA nhập kho trước khi xử lý Đổi Des
const DOI_DES_NEED_INBOUND_STATUSES = [
  'FMHub_Pickup_Done',
  'FMhub_Pickup_Handedover_to_Station',
  'LMHub_LHUnloaded'
];
const DOI_DES_NEED_INBOUND_LOWER = DOI_DES_NEED_INBOUND_STATUSES.map(s => s.toLowerCase());

let globalDoiDesData = null;
let parsedSpxUploadHeaders = [];
let parsedSpxUploadRows = [];
let scannedDoiDesResults = [];
let _lastRawSpxSheetRows = [];

function isTrangThaiCanNhapKho(statusStr) {
  const s = (statusStr || '').toString().trim().toLowerCase();
  if (!s) return false;
  return DOI_DES_NEED_INBOUND_LOWER.includes(s);
}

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
    osc.stop(ctx.currentTime + (isOk ? 0.09 : 0.24));
  } catch (e) {}
}

// 1. DỰNG GIAO DIỆN TAB ĐỔI DES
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
            Tự động đồng bộ SPX lên <b>HCA HCB LH</b> • Cảnh báo nhập kho PDA &amp; tự mở <b>AWB Print Preview</b>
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
          <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('doiDes', true)" title="Hướng dẫn Đổi Des 2 phương án">?</button>
        </div>
      </div>

      <!-- KHỐI 1: TỰ ĐỘNG DOWN DATA SPX + THANH TIẾN TRÌNH & UP THỦ CÔNG -->
      <div class="card mb-3 overflow-hidden">
        <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <span class="canvas-icon-box" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;">
              <i class="bi bi-cloud-arrow-down-fill"></i>
            </span>
            <div>
              <div class="fw-bold text-dark" style="font-size:0.88rem;">Đồng Bộ Dữ Liệu SPX → Sheet HCA HCB LH</div>
              <div class="text-muted d-flex flex-wrap gap-1 mt-1" style="font-size:0.7rem;">
                ${DOI_DES_TARGET_STATUSES.map(st => `<span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace">${st}</span>`).join('')}
              </div>
            </div>
          </div>
          <div class="d-flex align-items-center flex-wrap gap-2">
            <button type="button" class="btn btn-sm btn-primary fw-bold px-3 shadow-sm" id="btnAutoDownDataSpx" onclick="window.batDauTuDongDownDataSpx(false)" title="Phương án 1: Cào trực tiếp API SPX (full 52 cột). Nếu lỗi tự chuyển sang Phương án 2 (Extension).">
              <i class="bi bi-lightning-charge-fill text-warning me-1"></i>Cập nhật SPX (API → Ext)
            </button>
            <button type="button" class="btn btn-xs btn-outline-warning text-dark py-1 px-2 fw-bold" style="font-size:0.74rem;" id="btnForceExtDoiDes" onclick="window.batDauTuDongDownDataSpx(true)" title="Chủ động chạy Phương án 2 bằng Chrome Extension">
              <i class="bi bi-puzzle-fill me-1"></i>PA2: Extension
            </button>
            <button type="button" class="btn btn-xs btn-outline-primary py-1 px-2 fw-semibold" style="font-size:0.74rem;" id="btnHuongDanCaiExt" onclick="window.moModalHuongDanExtensionSpx()">
              <i class="bi bi-download me-1"></i><span id="lblTrangThaiExtBtn">Cài Extension</span>
            </button>
            <button type="button" class="btn btn-xs btn-outline-secondary py-1 px-2 fw-semibold" style="font-size:0.74rem;" onclick="window.toggleKhungUploadDoiDes()" id="btnToggleUploadDoiDes">
              <i class="bi bi-chevron-down"></i> Up file thủ công
            </button>
          </div>
        </div>

        <!-- THANH TIẾN TRÌNH TỰ ĐỘNG DOWN DATA & ĐẨY LÊN SHEET -->
        <div id="doiDesAutoProgressBox" class="px-3 py-2 bg-white border-bottom" style="display: none;">
          <div class="d-flex justify-content-between align-items-center mb-1" style="font-size:0.78rem;">
            <span class="fw-bold text-dark" id="doiDesProgressText">
              <span class="spinner-border spinner-border-sm text-primary me-1"></span>Đang khởi tạo...
            </span>
            <span class="badge bg-primary font-monospace" id="doiDesProgressPct">0%</span>
          </div>
          <div class="progress" style="height: 8px; border-radius: 999px; background-color: #e2e8f0;">
            <div id="doiDesProgressBar" class="progress-bar progress-bar-striped progress-bar-animated bg-primary" role="progressbar" style="width: 0%; transition: width 0.3s ease;"></div>
          </div>
        </div>

        <!-- KHUNG UP FILE THỦ CÔNG -->
        <div id="bodyUploadSpxDoiDes" class="card-body p-3 bg-light" style="display: none;">
          <div class="row g-3 align-items-stretch">
            <div class="col-12 col-lg-5">
              <div class="bg-white border rounded-3 p-3 h-100 d-flex flex-column justify-content-between">
                <div class="small text-muted mb-2" style="font-size:0.75rem;">
                  Mở thủ công <b>SPX Order Tracking</b>, lọc các trạng thái trên và tải file Excel/CSV về máy rồi chọn file ở khung bên cạnh.
                </div>
                <div class="d-flex flex-wrap gap-2">
                  <a href="https://spx.shopee.vn/#/orderTracking" target="_blank" rel="noopener" class="btn btn-sm btn-outline-primary fw-semibold flex-fill">
                    <i class="bi bi-box-arrow-up-right me-1"></i>Mở SPX Order Tracking
                  </a>
                  <button type="button" class="btn btn-sm btn-outline-secondary fw-semibold" onclick="window.copyBaTrangThaiSpx()">
                    <i class="bi bi-clipboard me-1"></i>Copy trạng thái
                  </button>
                </div>
              </div>
            </div>
            <div class="col-12 col-lg-7">
              <div class="bg-white border rounded-3 p-3 h-100">
                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <span class="fw-bold text-dark" style="font-size:0.8rem;">Tải file SPX (.xlsx / .csv) lên HCA HCB LH</span>
                  <label class="form-check-label small fw-semibold text-primary d-flex align-items-center gap-1" style="cursor:pointer; font-size:0.74rem;">
                    <input type="checkbox" class="form-check-input mt-0" id="chkStrictFilter3Status" checked onchange="window.reprocessLastUploadedFileDoiDes()">
                    Tự lọc theo trạng thái chuẩn
                  </label>
                </div>
                <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                  <input type="file" id="inputFileSpxDoiDes" class="form-control form-control-sm flex-grow-1" style="max-width: 310px;" accept=".xlsx,.xls,.csv" onchange="window.xuLyChonFileSpxDoiDes(event)">
                  <select id="selModeUploadHca" class="form-select form-select-sm fw-semibold" style="width: 140px;">
                    <option value="REPLACE" selected>Ghi đè mới</option>
                    <option value="APPEND">Nối thêm dòng</option>
                  </select>
                  <button type="button" class="btn btn-sm btn-success fw-bold px-3" id="btnDayFileLenHca" onclick="window.dayFileSpxLenSheetHca(false)" disabled>
                    <i class="bi bi-cloud-upload-fill me-1"></i>Up lên HCA HCB LH
                  </button>
                </div>
                <div id="lblPreviewUploadSpx" class="small text-muted" style="font-size:0.74rem;">
                  Hỗ trợ .xlsx, .xls, .csv xuất trực tiếp từ SPX.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- THANH CẢNH BÁO NHANH KHI CÓ ĐƠN CẦN NHẬP KHO PDA -->
      <div id="doiDesInboundAlertBar" class="alert alert-warning border-warning shadow-sm mb-3 py-2 px-3 align-items-center justify-content-between flex-wrap gap-2" style="display: none; border-radius: 12px;">
        <div class="d-flex align-items-center gap-2">
          <i class="bi bi-exclamation-triangle-fill text-danger fs-5"></i>
          <span class="small text-dark">
            Phát hiện <b class="text-danger" id="cntBannerNeedInbound">0</b> đơn ở trạng thái cần nhập kho (<b>FMHub_Pickup_Done / FMhub_Pickup_Handedover_to_Station / LMHub_LHUnloaded</b>). Bạn phải lấy máy <b>PDA</b> nhập kho các đơn này!
          </span>
        </div>
        <div class="d-flex gap-2">
          <button type="button" class="btn btn-xs btn-danger fw-bold py-1 px-2" style="font-size:0.75rem;" onclick="window.moLaiPopupNhapKhoTatCa()">
            <i class="bi bi-printer-fill me-1"></i>Mở AWB Print &amp; Hướng dẫn PDA
          </button>
        </div>
      </div>

      <!-- KHỐI 2: SCAN / NHẬP MÃ ĐƠN & BẢNG KẾT QUẢ 3 CỘT CHUẨN -->
      <div class="row g-3">
        <div class="col-12 col-lg-4">
          <div class="card h-100">
            <div class="card-header bg-white py-2 px-3 d-flex justify-content-between align-items-center">
              <span class="fw-bold text-dark" style="font-size:0.86rem;">
                <i class="bi bi-upc-scan text-primary me-1"></i>Scan / Nhập Mã Đơn
              </span>
              <span class="badge bg-light text-secondary border font-monospace" id="badgeDoiDesDataStats">0 đơn</span>
            </div>
            <div class="card-body p-3 d-flex flex-column gap-3">
              <div>
                <label class="form-label small fw-bold text-dark mb-1">Quét mã vạch (tự dò ngay khi quét):</label>
                <div class="input-group">
                  <span class="input-group-text bg-white text-primary"><i class="bi bi-upc-scan"></i></span>
                  <input type="text" id="inputScanSingleDoiDes" class="form-control font-monospace fw-bold"
                         placeholder="Đặt con trỏ ở đây và quét mã..."
                         autocomplete="off"
                         onkeydown="if(event.key==='Enter'){ event.preventDefault(); window.xuLyScanDonLeDoiDes(); }">
                  <button type="button" class="btn btn-primary fw-bold px-3" onclick="window.xuLyScanDonLeDoiDes()">Dò</button>
                </div>
              </div>

              <div class="flex-grow-1 d-flex flex-column">
                <label class="form-label small fw-bold text-dark mb-1">Hoặc dán danh sách nhiều mã vận đơn (mỗi dòng 1 mã):</label>
                <textarea id="txtPasteBulkDoiDes" class="form-control font-monospace flex-grow-1" rows="7"
                          placeholder="VN266578763597J&#10;VN263840452301J&#10;VN266700107710S..."></textarea>
                <div class="d-flex gap-2 mt-2">
                  <button type="button" class="btn btn-sm btn-dark fw-bold flex-fill" style="background:#0f172a;" onclick="window.xuLyDanHangLoatDoiDes()">
                    <i class="bi bi-search me-1"></i>Dò danh sách đã dán
                  </button>
                </div>
              </div>

              <div class="p-2 rounded bg-light border d-flex justify-content-around text-center" style="font-size:0.75rem;">
                <div>
                  <div class="text-muted">Đã nhập</div>
                  <div class="fw-bold fs-6 text-dark font-monospace" id="cntDoiDesTotal">0</div>
                </div>
                <div class="border-start ps-3">
                  <div class="text-muted">Hợp lệ</div>
                  <div class="fw-bold fs-6 text-success font-monospace" id="cntDoiDesMatched">0</div>
                </div>
                <div class="border-start ps-3">
                  <div class="text-muted">Bị lỗi (Bỏ khi copy)</div>
                  <div class="fw-bold fs-6 text-danger font-monospace" id="cntDoiDesMissing">0</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-8">
          <div class="card h-100 overflow-hidden d-flex flex-column">
            <div class="card-header bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span class="fw-bold text-dark" style="font-size:0.86rem;">
                <i class="bi bi-table text-success me-1"></i>Bảng Kết Quả Đổi Des
              </span>
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-xs btn-warning text-dark fw-bold py-1 px-3 shadow-sm" style="font-size:0.75rem;" onclick="window.copyKetQuaDoiDes()" title="Copy kèm tiêu đề 3 cột, tự động bỏ qua dòng bị lỗi">
                  <i class="bi bi-clipboard-check-fill me-1"></i>Copy 3 cột (Kèm Header)
                </button>
                <button type="button" class="btn btn-xs btn-success fw-semibold py-1 px-2" style="font-size:0.74rem;" onclick="window.xuatExcelKetQuaDoiDes()">
                  <i class="bi bi-file-earmark-excel me-1"></i>Xuất Excel
                </button>
                <button type="button" class="btn btn-xs btn-outline-danger fw-bold py-1 px-2" style="font-size:0.74rem;" onclick="window.clearBangDoiDes()" title="Xóa sạch bảng để nhập đợt mã đơn mới">
                  <i class="bi bi-eraser-fill me-1"></i>Clear bảng
                </button>
              </div>
            </div>

            <div class="table-responsive flex-grow-1" style="max-height: 560px;">
              <table class="table table-hover table-sm align-middle mb-0" style="font-size:0.8rem;">
                <thead class="sticky-top">
                  <tr>
                    <th class="text-start ps-3" style="width: 32%;">SPX Tracking Number</th>
                    <th class="text-start" style="width: 38%;">Hub Name</th>
                    <th class="text-start" style="width: 30%;">Sort Code</th>
                  </tr>
                </thead>
                <tbody id="tbodyKetQuaDoiDes">
                  <tr>
                    <td colspan="3" class="text-center py-5 text-muted">
                      <i class="bi bi-upc-scan fs-2 d-block mb-1 opacity-50"></i>
                      Quét hoặc dán mã vận đơn bên trái để tra cứu <b>Hub Name</b> &amp; <b>Sort Code</b>.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- MODAL CẢNH BÁO PHẢI NHẬP KHO + HƯỚNG DẪN DÙNG MÁY PDA + TRẠNG THÁI AWB PRINT -->
    <div class="modal fade" id="modalCanhBaoNhapKhoDoiDes" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable">
        <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
          <div class="modal-header bg-danger text-white py-3 px-4">
            <div class="d-flex align-items-center gap-2">
              <i class="bi bi-exclamation-octagon-fill fs-4 text-warning"></i>
              <div>
                <h6 class="modal-title fw-bold mb-0">BẠN PHẢI NHẬP KHO NHỮNG ĐƠN NÀY!</h6>
                <div class="small opacity-75" style="font-size:0.75rem;">
                  Đơn đang ở trạng thái chưa nhập kho trạm (FMHub_Pickup_Done / FMhub_Pickup_Handedover_to_Station / LMHub_LHUnloaded)
                </div>
              </div>
            </div>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body p-3 p-md-4 bg-light">
            <!-- TRẠNG THÁI TỰ ĐỘNG MỞ AWB PRINT & PREVIEW -->
            <div class="alert alert-primary py-2 px-3 mb-3 d-flex align-items-center gap-2 shadow-sm" style="font-size:0.82rem; border-radius:10px;" id="boxStatusAutoAwbPrint">
              <span class="spinner-border spinner-border-sm text-primary"></span>
              <span id="lblStatusAutoAwbPrint">Đang tự động mở trang SPX AWB Print, tick Select all across all pages và bấm Preview...</span>
            </div>

            <!-- DANH SÁCH ĐƠN CẦN NHẬP KHO -->
            <div class="card mb-3 overflow-hidden">
              <div class="card-header bg-white py-2 px-3 d-flex justify-content-between align-items-center">
                <span class="fw-bold text-danger" style="font-size:0.84rem;">
                  <i class="bi bi-box-seam-fill me-1"></i>Danh sách đơn cần nhập kho (<span id="cntModalNeedInbound">0</span> đơn)
                </span>
                <button type="button" class="btn btn-xs btn-outline-danger fw-semibold py-0 px-2" style="font-size:0.74rem;" onclick="window.copyMaDonCanNhapKho()">
                  <i class="bi bi-clipboard me-1"></i>Copy mã đơn
                </button>
              </div>
              <div class="table-responsive" style="max-height: 200px;">
                <table class="table table-sm table-hover align-middle mb-0" style="font-size:0.8rem;">
                  <thead class="sticky-top">
                    <tr>
                      <th class="text-center" style="width:42px;">#</th>
                      <th class="text-start">SPX Tracking Number</th>
                      <th class="text-start">Trạng Thái Hiện Tại</th>
                    </tr>
                  </thead>
                  <tbody id="tbodyModalNeedInbound"></tbody>
                </table>
              </div>
            </div>

            <!-- HƯỚNG DẪN LẤY MÁY PDA NHẬP KHO -->
            <div class="card border-warning overflow-hidden">
              <div class="card-header bg-warning-subtle text-dark py-2 px-3 fw-bold" style="font-size:0.84rem;">
                <i class="bi bi-phone-vibrate-fill text-danger me-1"></i>HƯỚNG DẪN LẤY MÁY PDA NHẬP KHO NHỮNG ĐƠN NÀY
              </div>
              <div class="card-body p-3 bg-white" style="font-size:0.82rem;">
                <ol class="mb-0 ps-3 d-flex flex-column gap-2">
                  <li><b>Mở màn hình Preview mã vạch:</b> Hệ thống tự động mở trang <b>SPX AWB Print</b>, điền danh sách mã đơn, tick <code>Select all across all pages</code> và bấm <code>Preview</code> để hiện tem/mã vạch ngay trên màn hình máy tính.</li>
                  <li><b>Mở máy PDA:</b> Cầm máy <b>PDA</b>, đăng nhập ứng dụng <b>SPX / FMS</b> tại trạm <b>52-HCM SDD-01 Hub</b>.</li>
                  <li><b>Chọn chức năng Nhập Kho:</b> Vào mục <b>Inbound / Receive (Nhập kho)</b> (hoặc <b>Exception Receive</b> đối với đơn bàn giao/unloaded).</li>
                  <li><b>Quét mã vạch nhập kho:</b> Dùng tia quét máy <b>PDA</b> bắn trực tiếp vào mã vạch (Barcode) của từng đơn đang hiển thị trên cửa sổ <b>Preview AWB</b> (hoặc quét trực tiếp trên gói hàng) cho đến khi máy PDA báo <b>Thành công</b>.</li>
                  <li><b>Hoàn tất Đổi Des:</b> Sau khi các đơn đã nhập kho thành công (chuyển sang <code>LMHub_Received</code>), quay lại tiến hành Đổi Des bình thường.</li>
                </ol>
              </div>
            </div>
          </div>
          <div class="modal-footer bg-white border-top py-2 px-4 d-flex flex-wrap justify-content-between gap-2">
            <button type="button" class="btn btn-sm btn-outline-primary fw-bold" onclick="window.chayLaiAwbPrintTuModal()">
              <i class="bi bi-arrow-repeat me-1"></i>Mở lại AWB Print &amp; Preview
            </button>
            <button type="button" class="btn btn-sm btn-dark fw-semibold px-4" data-bs-dismiss="modal">Đã hiểu</button>
          </div>
        </div>
      </div>
    </div>

    <!-- MODAL HƯỚNG DẪN TẢI & CÀI ĐẶT CHROME EXTENSION -->
    <div class="modal fade" id="modalHuongDanExtensionSpx" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
          <div class="modal-header bg-white border-bottom py-3 px-4">
            <div class="d-flex align-items-center gap-2">
              <span class="canvas-icon-box" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;">
                <i class="bi bi-puzzle-fill"></i>
              </span>
              <div>
                <h6 class="modal-title fw-bold text-dark mb-0">Cài đặt tiện ích KV2 SPX Auto Bridge (v${REQUIRED_SPX_EXT_VER})</h6>
                <div class="text-muted" style="font-size:0.74rem;">Chỉ cần cài 1 lần trên Chrome để tự động tải file SPX &amp; tự bấm Preview AWB Print</div>
              </div>
            </div>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body p-4 bg-light">
            <div class="d-flex flex-column gap-3" style="font-size:0.84rem;">
              <div class="bg-white border rounded-3 p-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div>
                  <div class="fw-bold text-dark"><span class="badge bg-primary me-2">Bước 1</span>Tải gói Extension (.zip) về máy</div>
                  <div class="text-muted small mt-1">Gói nén đã tích hợp đầy đủ 4 file bản mới nhất (v${REQUIRED_SPX_EXT_VER}).</div>
                </div>
                <a href="/api/doi-des/download-extension" class="btn btn-sm btn-primary fw-bold px-3 shadow-sm">
                  <i class="bi bi-download me-1"></i>Tải KV2_SPX_Auto_Bridge_v${REQUIRED_SPX_EXT_VER}.zip
                </a>
              </div>

              <div class="bg-white border rounded-3 p-3">
                <div class="fw-bold text-dark"><span class="badge bg-primary me-2">Bước 2</span>Giải nén file vừa tải</div>
                <div class="text-muted small mt-1">
                  Vào thư mục <b>Downloads</b>, nhấp chuột phải vào file <code>KV2_SPX_Auto_Bridge_v${REQUIRED_SPX_EXT_VER}.zip</code> chọn <b>Extract All... (Giải nén tất cả)</b> để ra thư mục <code>KV2_SPX_Auto_Bridge</code>.
                </div>
              </div>

              <div class="bg-white border rounded-3 p-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div>
                  <div class="fw-bold text-dark"><span class="badge bg-primary me-2">Bước 3</span>Mở trang quản lý tiện ích Chrome</div>
                  <div class="text-muted small mt-1">
                    Mở tab Chrome mới, dán <code>chrome://extensions</code> lên thanh địa chỉ và bật công tắc <b>Developer mode (Chế độ cho nhà phát triển)</b> ở góc trên bên phải.
                  </div>
                </div>
                <button type="button" class="btn btn-sm btn-outline-dark fw-semibold" onclick="navigator.clipboard.writeText('chrome://extensions'); alert('Đã copy: chrome://extensions — hãy dán lên thanh địa chỉ Chrome!');">
                  <i class="bi bi-clipboard me-1"></i>Copy chrome://extensions
                </button>
              </div>

              <div class="bg-white border rounded-3 p-3">
                <div class="fw-bold text-dark"><span class="badge bg-success me-2">Bước 4</span>Nạp thư mục &amp; tải lại Web App</div>
                <div class="text-muted small mt-1">
                  Nếu máy đang có bản cũ, bấm <b>Remove (Xóa)</b> bản cũ trước. Sau đó bấm <b>Load unpacked (Tải tiện ích đã giải nén)</b> → chọn thư mục <code>KV2_SPX_Auto_Bridge</code> (chứa file <code>manifest.json</code>), rồi quay lại đây bấm <b>F5</b>.
                </div>
              </div>
            </div>
          </div>
          <div class="modal-footer bg-white border-top py-2 px-4">
            <button type="button" class="btn btn-sm btn-secondary fw-semibold px-3" data-bs-dismiss="modal">Đóng</button>
            <button type="button" class="btn btn-sm btn-success fw-bold px-3" onclick="window.location.reload()">
              <i class="bi bi-arrow-clockwise me-1"></i>Tôi đã cài xong — Tải lại trang
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  capNhatTrangThaiNutExtensionDoiDes();
}

// 2. THANH TIẾN TRÌNH & TRẠNG THÁI EXTENSION
let _doiDesProgStartMs = 0;
let _doiDesProgTimer = null;
let _doiDesLastPct = 0;

function capNhatTienTrinhDoiDes(pct, text, barColor = 'bg-primary', done = false) {
  const box = document.getElementById('doiDesAutoProgressBox');
  const txt = document.getElementById('doiDesProgressText');
  const pctEl = document.getElementById('doiDesProgressPct');
  const bar = document.getElementById('doiDesProgressBar');
  if (!box || !bar) return;

  box.style.display = 'block';
  const rawPct = Math.max(0, Math.min(100, Number(pct) || 0));
  const safePct = (rawPct <= 10 || done) ? rawPct : Math.max(_doiDesLastPct, rawPct);
  _doiDesLastPct = done ? 0 : safePct;

  if (!done && !_doiDesProgStartMs) {
    _doiDesProgStartMs = Date.now();
    clearInterval(_doiDesProgTimer);
    _doiDesProgTimer = setInterval(() => {
      const elSec = document.getElementById('doiDesProgElapsed');
      if (elSec && _doiDesProgStartMs) elSec.innerText = `${Math.floor((Date.now() - _doiDesProgStartMs) / 1000)}s`;
    }, 1000);
  }
  const elapsedSec = _doiDesProgStartMs ? Math.floor((Date.now() - _doiDesProgStartMs) / 1000) : 0;
  if (done) {
    clearInterval(_doiDesProgTimer);
    _doiDesProgTimer = null;
    _doiDesProgStartMs = 0;
  }

  bar.style.width = `${safePct}%`;
  bar.className = `progress-bar ${done ? '' : 'progress-bar-striped progress-bar-animated'} ${barColor}`;
  if (pctEl) {
    pctEl.innerHTML = `${safePct}% <span class="opacity-75 ms-1">• <span id="doiDesProgElapsed">${elapsedSec}s</span></span>`;
    pctEl.className = `badge font-monospace ${barColor}`;
  }
  if (txt) {
    txt.innerHTML = done
      ? `${text} <span class="text-muted fw-normal">(${elapsedSec}s)</span>`
      : `<span class="spinner-border spinner-border-sm text-primary me-1"></span>${text}`;
  }
}


window.moModalHuongDanExtensionSpx = function() {
  khoiTaoGiaoDienDoiDesDOM();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalHuongDanExtensionSpx')).show();
};

function capNhatTrangThaiNutExtensionDoiDes() {
  const lbl = document.getElementById('lblTrangThaiExtBtn');
  const btn = document.getElementById('btnHuongDanCaiExt');
  if (!lbl || !btn) return;
  const hasExt = document.documentElement.dataset.kv2SpxExt === '1';
  const ver = document.documentElement.dataset.kv2SpxExtVer || '';
  if (hasExt && ver === REQUIRED_SPX_EXT_VER) {
    lbl.innerText = `Extension v${REQUIRED_SPX_EXT_VER} (Sẵn sàng)`;
    btn.className = 'btn btn-xs btn-outline-success py-1 px-2 fw-semibold';
  } else if (hasExt) {
    lbl.innerText = `Cập nhật Extension v${REQUIRED_SPX_EXT_VER}`;
    btn.className = 'btn btn-xs btn-warning text-dark py-1 px-2 fw-bold';
  } else {
    lbl.innerText = 'Cài Extension tự động';
    btn.className = 'btn btn-xs btn-outline-primary py-1 px-2 fw-semibold';
  }
}

function khoiChayExtensionDoiDesPa2(fallbackReason = '') {
  const btn = document.getElementById('btnAutoDownDataSpx');
  const hasExt = document.documentElement.dataset.kv2SpxExt === '1';
  const ver = document.documentElement.dataset.kv2SpxExtVer || '';
  if (!hasExt || ver !== REQUIRED_SPX_EXT_VER) {
    if (btn) btn.disabled = false;
    if (fallbackReason) {
      capNhatTienTrinhDoiDes(100, `⚠️ PA1 (API SPX) lỗi: ${fallbackReason} — Máy chưa cài Extension v${REQUIRED_SPX_EXT_VER} để chạy PA2!`, 'bg-danger', true);
    }
    window.moModalHuongDanExtensionSpx();
    return;
  }
  if (btn) btn.disabled = true;
  const msg = fallbackReason
    ? `⚠️ PA1 (API) lỗi (${fallbackReason}) → Tự động chuyển Phương án 2 (Extension)...`
    : 'Đang chạy Phương án 2 (Extension) đồng bộ ngầm SPX Order Tracking...';
  capNhatTienTrinhDoiDes(12, msg, fallbackReason ? 'bg-warning text-dark' : 'bg-primary', false);
  window.postMessage({
    source: 'KV2_WEBAPP',
    type: 'KV2_SPX_START',
    statuses: DOI_DES_TARGET_STATUSES
  }, '*');
}

window.batDauTuDongDownDataSpx = async function(forceExtension = false) {
  if (forceExtension === true) {
    khoiChayExtensionDoiDesPa2('');
    return;
  }

  const btn = document.getElementById('btnAutoDownDataSpx');
  if (btn) btn.disabled = true;

  let simPct = 10;
  capNhatTienTrinhDoiDes(simPct, '⚡ Phương án 1 (API SPX): Đang cào 5 trạng thái full 52 cột lên HCA HCB LH...', 'bg-primary', false);
  const simTimer = setInterval(() => {
    simPct = Math.min(78, simPct + (simPct < 45 ? 7 : 3));
    capNhatTienTrinhDoiDes(simPct, '⚡ Phương án 1 (API SPX): Đang kéo đơn từ SPX & ghi full 52 cột lên Sheet...', 'bg-primary', false);
  }, 1600);

  try {
    const res = await fetch(`${window.API_BASE}/doi-des/sync-api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({})
    });
    const data = await res.json().catch(() => ({}));
    clearInterval(simTimer);

    if (!res.ok || !data.success) {
      throw new Error(data.message || `HTTP ${res.status}`);
    }

    capNhatTienTrinhDoiDes(92, 'Đang nạp lại dữ liệu tra cứu Đổi Des từ HCA HCB LH...', 'bg-info', false);
    await window.loadDoiDesData(true);
    const totalTxt = Number(data.totalOrders || 0).toLocaleString('vi-VN');
    const bdEntries = Object.entries(data.statusBreakdown || {}).map(([k, v]) => `${k}: ${Number(v || 0).toLocaleString('vi-VN')}`);
    const bdSuffix = bdEntries.length > 0 ? ` (${bdEntries.join(' • ')})` : '';
    capNhatTienTrinhDoiDes(100, `✅ [PA1 — API SPX] Hoàn tất! Đã đồng bộ ${totalTxt} đơn full 52 cột lên HCA HCB LH${bdSuffix}.`, 'bg-success', true);
    if (btn) btn.disabled = false;
  } catch (err) {
    clearInterval(simTimer);
    console.warn('[Đổi Des] PA1 API thất bại, chuyển PA2 Extension:', err.message);
    khoiChayExtensionDoiDesPa2(err.message || 'Lỗi kết nối API');
  }
};

// === CẢNH BÁO NHẬP KHO + TỰ ĐỘNG MỞ AWB PRINT & BẤM PREVIEW ===
let currentNeedInboundOrdersForModal = [];

function capNhatTrangThaiAwbTrongModal(text, alertClass = 'alert-primary', showSpinner = true) {
  const box = document.getElementById('boxStatusAutoAwbPrint');
  if (!box) return;
  box.className = `alert ${alertClass} py-2 px-3 mb-3 d-flex align-items-center gap-2 shadow-sm`;
  box.innerHTML = showSpinner
    ? `<span class="spinner-border spinner-border-sm"></span><span id="lblStatusAutoAwbPrint">${text}</span>`
    : `<span id="lblStatusAutoAwbPrint">${text}</span>`;
}

window.moVaPreviewAwbPrint = function(trackingNumbers) {
  const cleanList = [...new Set((trackingNumbers || []).map(c => String(c || '').trim().toUpperCase()).filter(Boolean))];
  if (cleanList.length === 0) return;

  const hasExt = document.documentElement.dataset.kv2SpxExt === '1';
  const ver = document.documentElement.dataset.kv2SpxExtVer || '';

  if (hasExt && ver === REQUIRED_SPX_EXT_VER) {
    capNhatTrangThaiAwbTrongModal(
      `Đang tự động mở SPX AWB Print cho ${cleanList.length} đơn, bấm Confirm → tick Select all across all pages → bấm Preview...`,
      'alert-primary',
      true
    );
    window.postMessage({
      source: 'KV2_WEBAPP',
      type: 'KV2_SPX_AWB_PREVIEW',
      trackingNumbers: cleanList
    }, '*');
  } else {
    // Dự phòng nếu máy chưa cài/cập nhật Extension v1.4.0: copy sẵn mã & mở thẳng link AWB Print
    navigator.clipboard.writeText(cleanList.join('\n')).catch(() => {});
    window.open('https://spx.shopee.vn/#/order/awb-print', '_blank', 'noopener');
    capNhatTrangThaiAwbTrongModal(
      `⚠️ Máy chưa cập nhật Extension v${REQUIRED_SPX_EXT_VER}. Hệ thống đã tự mở trang AWB Print và copy sẵn ${cleanList.length} mã — bạn chỉ cần dán (Ctrl+V) → Confirm → Select all across all pages → Preview (hoặc cài Extension v${REQUIRED_SPX_EXT_VER} để tự động 100%).`,
      'alert-warning',
      false
    );
  }
};

function hienThiCanhBaoNhapKhoVaMoAwb(orderItems, autoOpenAwb = true) {
  if (!Array.isArray(orderItems) || orderItems.length === 0) return;
  currentNeedInboundOrdersForModal = orderItems;

  const cntEl = document.getElementById('cntModalNeedInbound');
  const tbody = document.getElementById('tbodyModalNeedInbound');
  if (cntEl) cntEl.innerText = orderItems.length;
  if (tbody) {
    tbody.innerHTML = orderItems.map((item, idx) => `
      <tr>
        <td class="text-center text-muted small">${idx + 1}</td>
        <td class="text-start font-monospace fw-bold text-danger">${item.trackingNumber}</td>
        <td class="text-start"><span class="badge bg-warning-subtle text-dark border border-warning font-monospace">${item.orderStatus}</span></td>
      </tr>
    `).join('');
  }

  const modalEl = document.getElementById('modalCanhBaoNhapKhoDoiDes');
  if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();

  if (autoOpenAwb) {
    window.moVaPreviewAwbPrint(orderItems.map(i => i.trackingNumber));
  }
}

window.moLaiPopupNhapKhoTatCa = function() {
  const allNeed = scannedDoiDesResults.filter(r => r.needsInbound);
  if (allNeed.length === 0) return;
  hienThiCanhBaoNhapKhoVaMoAwb(allNeed, true);
};

window.chayLaiAwbPrintTuModal = function() {
  const list = currentNeedInboundOrdersForModal.length > 0
    ? currentNeedInboundOrdersForModal
    : scannedDoiDesResults.filter(r => r.needsInbound);
  if (list.length === 0) return;
  window.moVaPreviewAwbPrint(list.map(i => i.trackingNumber));
};

window.copyMaDonCanNhapKho = function() {
  const list = (currentNeedInboundOrdersForModal || []).map(i => i.trackingNumber).filter(Boolean);
  if (list.length === 0) return;
  navigator.clipboard.writeText(list.join('\n'))
    .then(() => alert(`✅ Đã sao chép ${list.length} mã đơn cần nhập kho!`))
    .catch(() => {});
};

function parseCsvFastDoiDes(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const len = text.length;
  for (let i = 0; i < len; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(field);
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}


// Nhận tiến trình & kết quả trả về từ Chrome Extension
window.addEventListener('message', async (ev) => {
  if (!ev.data || ev.data.source !== 'KV2_SPX_EXT') return;
  const msg = ev.data;
if (msg.jobType === 'LICH_XE') return;

  const btn = document.getElementById('btnAutoDownDataSpx');

  if (msg.type === 'KV2_AWB_STATUS') {
    capNhatTrangThaiAwbTrongModal(
      msg.text || 'Đang thao tác trên AWB Print...',
      msg.done ? 'alert-success' : 'alert-primary',
      !msg.done
    );
    return;
  }
  if (msg.type === 'KV2_AWB_ERROR') {
    capNhatTrangThaiAwbTrongModal(`❌ ${msg.text || 'Không tự động Preview được trên AWB Print.'}`, 'alert-danger', false);
    return;
  }

  if (msg.type === 'KV2_SPX_PROGRESS') {
    capNhatTienTrinhDoiDes(msg.pct || 20, msg.text || 'Đang xử lý...', msg.color || 'bg-primary', false);
  } else if (msg.type === 'KV2_SPX_ERROR') {
    capNhatTienTrinhDoiDes(100, `❌ ${msg.message || 'Lỗi tự động xuất dữ liệu SPX'}`, 'bg-danger', true);
    if (btn) btn.disabled = false;
  } else if (msg.type === 'KV2_SPX_FILE_DATA') {
    try {
      capNhatTienTrinhDoiDes(82, `Đang đọc & lọc trạng thái từ file ${msg.fileName || 'SPX'}...`, 'bg-info', false);
      if (typeof XLSX === 'undefined' && typeof window.ensureXlsxLoaded === 'function') {
        await window.ensureXlsxLoaded();
      }
      if (typeof XLSX === 'undefined') throw new Error('Thiếu thư viện đọc Excel SheetJS!');

      const binStr = atob(msg.base64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

      const isZipXlsx = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
      const isOldXls = bytes.length >= 2 && bytes[0] === 0xd0 && bytes[1] === 0xcf;
                  let rawRows;
      if (isZipXlsx || isOldXls) {
        if (typeof XLSX === 'undefined') throw new Error('Thiếu thư viện đọc Excel SheetJS!');
        const wb = XLSX.read(bytes, { type: 'array' });
        rawRows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      } else {
        const csvText = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
        rawRows = parseCsvFastDoiDes(csvText);
      }

      if (!rawRows || rawRows.length < 2) throw new Error('File tải từ SPX không có dữ liệu!');


      _lastRawSpxSheetRows = rawRows;
      window.reprocessLastUploadedFileDoiDes();

      if (!parsedSpxUploadRows || parsedSpxUploadRows.length === 0) {
        throw new Error('Không tìm thấy dòng nào khớp trạng thái chuẩn trong file vừa tải!');
      }

            capNhatTienTrinhDoiDes(85, `Đã chuẩn hóa ${parsedSpxUploadRows.length.toLocaleString('vi-VN')} đơn — Bắt đầu đẩy lên Sheet HCA HCB LH...`, 'bg-warning text-dark', false);
      await window.dayFileSpxLenSheetHca(true);

      capNhatTienTrinhDoiDes(100, `✅ Hoàn tất! Đã tự động tải ngầm & cập nhật ${parsedSpxUploadRows.length.toLocaleString('vi-VN')} đơn lên HCA HCB LH.`, 'bg-success', true);

    } catch (err) {
      capNhatTienTrinhDoiDes(100, `❌ Lỗi xử lý file: ${err.message}`, 'bg-danger', true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }
});

// 3. TẢI DỮ LIỆU TRA CỨU TỪ BACKEND
window.loadDoiDesData = async function(force = false) {
  khoiTaoGiaoDienDoiDesDOM();
  capNhatTrangThaiNutExtensionDoiDes();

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
    if (lbl) lbl.innerText = `${data.lastUpdateHca || 'Đã đồng bộ'} • ${(data.hcaOrderCount || 0).toLocaleString('vi-VN')} đơn HCA`;
    const statBadge = document.getElementById('badgeDoiDesDataStats');
    if (statBadge) {
      statBadge.innerText = `${Object.keys(data.orders || {}).length.toLocaleString('vi-VN')} đơn | ${data.sddZoneCount || 0} Zone`;
    }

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

window.toggleKhungUploadDoiDes = function() {
  const body = document.getElementById('bodyUploadSpxDoiDes');
  const btn = document.getElementById('btnToggleUploadDoiDes');
  if (!body || !btn) return;
  const isHidden = body.style.display === 'none';
  body.style.display = isHidden ? 'block' : 'none';
  btn.innerHTML = isHidden
    ? '<i class="bi bi-chevron-up"></i> Ẩn up thủ công'
    : '<i class="bi bi-chevron-down"></i> Up file thủ công';
};

window.copyBaTrangThaiSpx = function() {
  const txt = DOI_DES_TARGET_STATUSES.join(', ');
  navigator.clipboard.writeText(txt)
    .then(() => alert(`✅ Đã sao chép các trạng thái:\n${txt}`))
    .catch(() => alert(txt));
};

// 4. ĐỌC FILE SPX & ĐẨY LÊN SHEET HCA HCB LH (GIỮ ĐỦ CỘT A -> AH+)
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

  if (typeof XLSX === 'undefined' && typeof window.ensureXlsxLoaded === 'function') {
    if (lbl) lbl.innerHTML = '<span class="spinner-border spinner-border-sm text-primary me-1"></span>Đang nạp thư viện đọc Excel...';
    try { await window.ensureXlsxLoaded(); } catch (e) {}
  }
  if (typeof XLSX === 'undefined') {
    alert('Thiếu thư viện đọc Excel (SheetJS). Vui lòng tải lại trang (Ctrl + F5)!');
    return;
  }

  if (lbl) lbl.innerHTML = '<span class="spinner-border spinner-border-sm text-primary me-1"></span>Đang đọc và phân tích file SPX...';
  if (btnUp) btnUp.disabled = true;

  try {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const isZipXlsx = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
    const isOldXls = bytes.length >= 2 && bytes[0] === 0xd0 && bytes[1] === 0xcf;
    let wb;
    if (isZipXlsx || isOldXls) {
      wb = XLSX.read(bytes, { type: 'array' });
    } else {
      const csvText = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
      wb = XLSX.read(csvText, { type: 'string' });
    }
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });

    if (!rawRows || rawRows.length < 2) throw new Error('File không có dữ liệu hoặc bị trống!');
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
  const strictFilter = document.getElementById('chkStrictFilter3Status')?.checked ?? true;

  const rawHeaders = _lastRawSpxSheetRows[0] || [];
  parsedSpxUploadHeaders = rawHeaders.map(h => String(h ?? '').trim());
  const headersNorm = parsedSpxUploadHeaders.map(h => h.toLowerCase().replace(/[\s_-]+/g, ' '));

  const idxOrder = timChiSoCotHeader(headersNorm, ['order id', 'spx tracking number', 'tracking number', 'slr tracking no']);
  const idxStatus = timChiSoCotHeader(headersNorm, ['status', 'order status', 'current status']);

  const orderCol = idxOrder !== -1 ? idxOrder : 0;      // Cột A
  const statusCol = idxStatus !== -1 ? idxStatus : 16;  // Cột Q

  const targetLower = [
    ...DOI_DES_TARGET_STATUSES.map(s => s.toLowerCase()),
    'fmhub_pickup_handover'
  ];
  const statusCounter = {};
  const keptRows = [];
  const totalRaw = _lastRawSpxSheetRows.length - 1;

  for (let i = 1; i < _lastRawSpxSheetRows.length; i++) {
    const r = _lastRawSpxSheetRows[i] || [];
    const trackingVal = String(r[orderCol] ?? '').trim();
    if (!trackingVal) continue;

    const statusVal = String(r[statusCol] ?? '').trim();
    if (strictFilter && statusCol !== -1) {
      if (!targetLower.includes(statusVal.toLowerCase())) continue;
    }

    if (statusVal) statusCounter[statusVal] = (statusCounter[statusVal] || 0) + 1;
    keptRows.push(r.map(v => (v === undefined || v === null) ? '' : String(v).trim()));
  }

  parsedSpxUploadRows = keptRows;

  const breakdownTxt = Object.keys(statusCounter)
    .map(k => `<span class="badge bg-info-subtle text-dark border ms-1">${k}: <b>${statusCounter[k]}</b></span>`)
    .join('');

  if (keptRows.length > 0) {
    if (lbl) lbl.innerHTML = `<span class="text-success fw-bold"><i class="bi bi-check-circle-fill me-1"></i>Hợp lệ ${keptRows.length.toLocaleString('vi-VN')} / ${totalRaw.toLocaleString('vi-VN')} dòng</span> ${breakdownTxt}`;
    if (btnUp) btnUp.disabled = false;
  } else {
    if (lbl) lbl.innerHTML = `<span class="text-danger fw-bold"><i class="bi bi-exclamation-triangle-fill me-1"></i>0 dòng khớp trạng thái chuẩn trong tổng ${totalRaw} dòng!</span>`;
    if (btnUp) btnUp.disabled = true;
  }
};

window.dayFileSpxLenSheetHca = async function(isAutoMode = false) {
  if (!parsedSpxUploadRows || parsedSpxUploadRows.length === 0) {
    if (!isAutoMode) alert('Chưa có dữ liệu hợp lệ để đẩy lên Sheet!');
    return;
  }

  const mode = isAutoMode ? 'REPLACE' : (document.getElementById('selModeUploadHca')?.value || 'REPLACE');
  const btn = document.getElementById('btnDayFileLenHca');
  const lbl = document.getElementById('lblPreviewUploadSpx');

  if (!isAutoMode) {
    if (!confirm(`Xác nhận đẩy ${parsedSpxUploadRows.length.toLocaleString('vi-VN')} đơn lên tab "HCA HCB LH"?`)) return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang đẩy lên Sheet...';
  }

  try {
        const CHUNK = 5000;
    const totalRows = parsedSpxUploadRows.length;
    const totalChunks = Math.max(1, Math.ceil(totalRows / CHUNK));
    let lastData = null;

    for (let cIdx = 0; cIdx < totalChunks; cIdx++) {
      const sliceRows = parsedSpxUploadRows.slice(cIdx * CHUNK, (cIdx + 1) * CHUNK);
      const isFirst = cIdx === 0;
      const chunkMode = (isFirst && mode !== 'APPEND') ? 'REPLACE' : 'APPEND';
      const chunkStartRow = mode !== 'APPEND' ? (2 + cIdx * CHUNK) : undefined;

      if (isAutoMode) {
        const pctChunk = 86 + Math.round(((cIdx + 1) / totalChunks) * 10);
        const doneSoFar = Math.min(totalRows, (cIdx + 1) * CHUNK);
        capNhatTienTrinhDoiDes(pctChunk, `Đang đẩy lên HCA HCB LH gói ${cIdx + 1}/${totalChunks} (${doneSoFar.toLocaleString('vi-VN')}/${totalRows.toLocaleString('vi-VN')} đơn)...`, 'bg-warning text-dark', false);
      }

      const res = await fetch(`${window.API_BASE}/doi-des/upload-hca`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          headers: isFirst ? parsedSpxUploadHeaders : [],
          rows: sliceRows,
          mode: chunkMode,
          startRow: chunkStartRow,
          totalRows
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || `HTTP ${res.status}`);
      lastData = data;
    }

    if (lbl && lastData) {
      lbl.innerHTML = `<span class="text-success fw-bold"><i class="bi bi-cloud-check-fill me-1"></i>Đã đẩy đủ ${totalRows.toLocaleString('vi-VN')} đơn (${lastData.updatedAt})</span>`;
    }
    if (isAutoMode) capNhatTienTrinhDoiDes(98, 'Đang nạp lại dữ liệu mới nhất từ Google Sheet...', 'bg-info', false);
    if (!isAutoMode) alert(`✅ Đã đẩy thành công ${totalRows.toLocaleString('vi-VN')} đơn lên sheet HCA HCB LH!`);
    await window.loadDoiDesData(true);
  } catch (err) {
    if (isAutoMode) throw err;
    alert('❌ Lỗi tải lên Sheet: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = parsedSpxUploadRows.length === 0;
      btn.innerHTML = '<i class="bi bi-cloud-upload-fill me-1"></i>Up lên HCA HCB LH';
    }
  }


};

// 5. TRA CỨU MÃ ĐƠN -> ZONE ID -> DATA SA SDD -> HUB NAME (CỘT D) & SORT CODE + CHECK NHẬP KHO
function traCuuMotMaDonDoiDes(rawCode) {
  const code = (rawCode || '').toString().trim().toUpperCase();
  if (!code) return null;

  const ordersMap = (globalDoiDesData && globalDoiDesData.orders) ? globalDoiDesData.orders : {};
  const zonesMap = (globalDoiDesData && globalDoiDesData.zones) ? globalDoiDesData.zones : {};

  const orderInfo = ordersMap[code] || null;
  if (!orderInfo) {
    return {
      trackingNumber: code,
      hubName: '',
      sortCode: '',
      orderStatus: '',
      needsInbound: false,
      state: 'NOT_FOUND_ORDER',
      errorMsg: 'Không thấy mã đơn trong HCA HCB LH'
    };
  }

  const orderStatus = (orderInfo.status || '').toString().trim();
  const needsInbound = isTrangThaiCanNhapKho(orderStatus);
  const zoneId = (orderInfo.zoneId || '').toUpperCase();
  const zoneInfo = zoneId ? (zonesMap[zoneId] || null) : null;

  if (!zoneId || !zoneInfo) {
    return {
      trackingNumber: code,
      hubName: '',
      sortCode: '',
      orderStatus,
      needsInbound,
      state: 'NOT_FOUND_ZONE',
      errorMsg: zoneId ? `Zone ${zoneId} chưa có trong DATA SA SDD` : 'Đơn chưa có Zone ID'
    };
  }

  const isOk = Boolean(zoneInfo.hubName && zoneInfo.sortCode);
  return {
    trackingNumber: code,
    hubName: zoneInfo.hubName || '',
    sortCode: zoneInfo.sortCode || '',
    orderStatus,
    needsInbound,
    state: isOk ? 'OK' : 'NOT_FOUND_HCM',
    errorMsg: isOk ? '' : `Chưa khớp "${zoneInfo.quanPhuongCu}" trong DATA SA HCM`
  };
}

window.xuLyScanDonLeDoiDes = async function() {
  const inp = document.getElementById('inputScanSingleDoiDes');
  if (!inp) return;
  const code = inp.value.trim().toUpperCase();
  inp.value = '';
  inp.focus();
  if (!code) return;

  if (!globalDoiDesData) await window.loadDoiDesData(false);

  const existIdx = scannedDoiDesResults.findIndex(r => r.trackingNumber === code);
  let targetItem = null;

  if (existIdx !== -1) {
    const [existing] = scannedDoiDesResults.splice(existIdx, 1);
    scannedDoiDesResults.unshift(existing);
    targetItem = existing;
  } else {
    targetItem = traCuuMotMaDonDoiDes(code);
    if (targetItem) scannedDoiDesResults.unshift(targetItem);
  }

  if (targetItem) {
    phatAmThanhScanDoiDes(targetItem.state === 'OK' && !targetItem.needsInbound);
    renderBangKetQuaDoiDes();
    // Không tự động mở AWB Print — chỉ hiện thanh cảnh báo để người dùng bấm nút mới mở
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

  if (!globalDoiDesData) await window.loadDoiDesData(false);

  const existingSet = new Set(scannedDoiDesResults.map(r => r.trackingNumber));
  const newlyAdded = [];
  codes.forEach(code => {
    if (existingSet.has(code)) return;
    existingSet.add(code);
    const res = traCuuMotMaDonDoiDes(code);
    if (res) newlyAdded.push(res);
  });

  scannedDoiDesResults = [...newlyAdded, ...scannedDoiDesResults];
  txtArea.value = '';

  const newlyNeedInbound = newlyAdded.filter(r => r.needsInbound);
  phatAmThanhScanDoiDes(newlyNeedInbound.length === 0);
  renderBangKetQuaDoiDes();
  // Không tự động mở AWB Print — chỉ hiện thanh cảnh báo có nút "Mở AWB Print & Hướng dẫn PDA"
};


window.clearBangDoiDes = function() {
  scannedDoiDesResults = [];
  currentNeedInboundOrdersForModal = [];
  const inpSingle = document.getElementById('inputScanSingleDoiDes');
  const txtBulk = document.getElementById('txtPasteBulkDoiDes');
  if (inpSingle) inpSingle.value = '';
  if (txtBulk) txtBulk.value = '';
  renderBangKetQuaDoiDes();
  if (inpSingle) inpSingle.focus();
};

function renderBangKetQuaDoiDes() {
  const tbody = document.getElementById('tbodyKetQuaDoiDes');
  const elTotal = document.getElementById('cntDoiDesTotal');
  const elOk = document.getElementById('cntDoiDesMatched');
  const elMiss = document.getElementById('cntDoiDesMissing');
  const alertBar = document.getElementById('doiDesInboundAlertBar');
  const cntBanner = document.getElementById('cntBannerNeedInbound');

  const okCount = scannedDoiDesResults.filter(r => r.state === 'OK').length;
  const missCount = scannedDoiDesResults.length - okCount;
  const needInboundCount = scannedDoiDesResults.filter(r => r.needsInbound).length;

  if (elTotal) elTotal.innerText = scannedDoiDesResults.length;
  if (elOk) elOk.innerText = okCount;
  if (elMiss) elMiss.innerText = missCount;

  if (alertBar) {
    alertBar.style.display = needInboundCount > 0 ? 'flex' : 'none';
    if (cntBanner) cntBanner.innerText = needInboundCount;
  }

  if (!tbody) return;
  if (scannedDoiDesResults.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="3" class="text-center py-5 text-muted">
          <i class="bi bi-upc-scan fs-2 d-block mb-1 opacity-50"></i>
          Quét hoặc dán mã vận đơn bên trái để tra cứu <b>Hub Name</b> &amp; <b>Sort Code</b>.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = scannedDoiDesResults.map(item => {
    const isOk = item.state === 'OK';
    const rowCls = !isOk ? 'table-danger' : (item.needsInbound ? 'table-warning' : '');
    const inboundTag = item.needsInbound
      ? `<div class="mt-1"><span class="badge bg-danger text-white" style="font-size:0.65rem;">⚠️ Phải nhập kho (${item.orderStatus})</span></div>`
      : '';

    return `
      <tr class="${rowCls}">
        <td class="text-start ps-3">
          <div class="font-monospace fw-bold ${isOk ? 'text-primary' : 'text-danger'}">${item.trackingNumber}</div>
          ${inboundTag}
        </td>
        <td class="text-start fw-semibold ${isOk ? 'text-dark' : 'text-danger small'}">
          ${isOk ? item.hubName : item.errorMsg}
        </td>
        <td class="text-start">
          ${isOk
            ? `<span class="badge bg-success-subtle text-success border border-success-subtle font-monospace fw-bold" style="font-size:0.78rem;">${item.sortCode}</span>`
            : `<span class="badge bg-danger-subtle text-danger">Lỗi (Không copy)</span>`}
        </td>
      </tr>`;
  }).join('');
}

// 6. COPY 3 CỘT CHUẨN KÈM HEADER (LỌC BỎ HOÀN TOÀN CÁC DÒNG LỖI)
window.copyKetQuaDoiDes = function() {
  const validRows = scannedDoiDesResults.filter(r => r.state === 'OK' && r.hubName && r.sortCode);
  if (validRows.length === 0) {
    alert('Không có mã đơn hợp lệ nào để sao chép!');
    return;
  }

  const headerLine = 'SPX Tracking Number\tHub Name\tSort Code';
  const bodyLines = validRows.map(r => `${r.trackingNumber}\t${r.hubName}\t${r.sortCode}`);
  const textOut = [headerLine, ...bodyLines].join('\n');

  const skippedCount = scannedDoiDesResults.length - validRows.length;
  navigator.clipboard.writeText(textOut)
    .then(() => {
      const noteSkip = skippedCount > 0 ? ` (đã tự lọc bỏ ${skippedCount} dòng lỗi)` : '';
      alert(`✅ Đã copy Header + ${validRows.length} mã đơn hợp lệ${noteSkip}!`);
    })
    .catch(err => alert('Lỗi sao chép: ' + err));
};

window.xuatExcelKetQuaDoiDes = async function() {
  const validRows = scannedDoiDesResults.filter(r => r.state === 'OK' && r.hubName && r.sortCode);
  if (validRows.length === 0) {
    alert('Không có mã đơn hợp lệ nào để xuất Excel!');
    return;
  }
  if (typeof XLSX === 'undefined' && typeof window.ensureXlsxLoaded === 'function') {
    try { await window.ensureXlsxLoaded(); } catch (e) {}
  }
  if (typeof XLSX === 'undefined') {
    alert('Thiếu thư viện SheetJS!');
    return;
  }

  const aoa = [['SPX Tracking Number', 'Hub Name', 'Sort Code']];
  validRows.forEach(r => aoa.push([r.trackingNumber, r.hubName, r.sortCode]));

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DOI_DES');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  XLSX.writeFile(wb, `Doi_Des_${stamp}.xlsx`);
};

document.addEventListener('DOMContentLoaded', () => {
  khoiTaoGiaoDienDoiDesDOM();
  setTimeout(capNhatTrangThaiNutExtensionDoiDes, 500);
});
