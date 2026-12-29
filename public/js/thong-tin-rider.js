// ================= MODULE THÔNG TIN CHUNG CHO RIDER (ĐỘC LẬP & TINH GỌN TRA CỨU NHANH) =================

if (typeof API_BASE === 'undefined') {
  window.API_BASE = '/api';
}

let cachedThongTinChung = null;
let indexedHubToHubList = [];
let currentSubTabThongTin = 'hubToHub';
let activeHubQuanFilter = 'ALL'; // ALL | MY_ROUTE | QUẬN 2 | QUẬN 4 | QUẬN 7 | QUẬN 9 | BÌNH THẠNH
let hubShowAllRows = false;
let hubSearchTimer = null;

function escHubHtml(str) {
  if (typeof window.escapeHtmlSafe === 'function') return window.escapeHtmlSafe(str);
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function boDauTraHub(str) {
  return String(str || '')
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function chuanHoaQuanHub(quanStr) {
  const q = boDauTraHub(quanStr);
  if (q.includes('quan 2') || q === 'q2' || q === '2') return 'Quận 2';
  if (q.includes('quan 4') || q === 'q4' || q === '4') return 'Quận 4';
  if (q.includes('quan 7') || q === 'q7' || q === '7') return 'Quận 7';
  if (q.includes('quan 9') || q === 'q9' || q === '9') return 'Quận 9';
  if (q.includes('binh thanh') || q === 'bt') return 'Bình Thạnh';
  return String(quanStr || '').trim() || 'Khác';
}

function xayChiMucHubToHub(rawList) {
  return (rawList || []).map(h => {
    const zoneId = String(h.zoneId || '').trim();
    const quanCu = String(h.quanCu || '').trim();
    const phuongMoi = String(h.phuongMoi || '').trim();
    const phuongCu = String(h.phuongCu || '').trim();
    const hubTraHang = String(h.hubTraHang || '').trim();
    const maTram = String(h.maTram || '').trim();
    const diaChiTram = String(h.diaChiTram || '').trim();
    const quanKey = chuanHoaQuanHub(quanCu);
    const searchBlob = boDauTraHub(`${zoneId} ${quanCu} ${phuongMoi} ${phuongCu} ${hubTraHang} ${maTram} ${diaChiTram}`);
    const zoneNorm = boDauTraHub(zoneId).replace(/\s+/g, '');
    return {
      zoneId,
      quanCu,
      phuongMoi,
      phuongCu,
      hubTraHang,
      maTram,
      diaChiTram,
      quanKey,
      zoneNorm,
      searchBlob
    };
  });
}

function layZoneVaPhuongCuaRiderHienTai() {
  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  if (!user || String(user.role || '').toUpperCase() !== 'RIDER') return null;
  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  const myRd = rdList.find(r => String(r.id).trim() === String(user.id).trim());
  if (!myRd) return null;
  const zones = String(myRd.zoneDeli || myRd.nhom || '')
    .split(/[,;/|\s]+/)
    .map(s => boDauTraHub(s).replace(/\s+/g, ''))
    .filter(s => s && s.startsWith('z'));
  return {
    zones,
    quanKey: chuanHoaQuanHub(myRd.quanDeli || ''),
    phuongNorm: boDauTraHub(String(myRd.phuongDeli || '').replace(/^(?:p\.?|phường)\s*/i, ''))
  };
}

// Hàm nạp dữ liệu từ Backend (có chỉ mục tra cứu 0ms)
async function loadThongTinChungData() {
  const container = document.getElementById('vungDuLieuThongTin');
  if (container && !cachedThongTinChung) {
    container.innerHTML = '<div class="text-center py-5 text-primary"><div class="spinner-border spinner-border-sm me-2"></div>Đang kết nối dữ liệu Thông Tin Chung...</div>';
  }

  try {
    const res = await fetch(`${API_BASE}/thong-tin-chung-rider?_=${Date.now()}`, { cache: 'no-store' });
    const data = await res.json();
    cachedThongTinChung = data;
    indexedHubToHubList = xayChiMucHubToHub(data.hubToHub || []);
    window._kv2HubToHubCache = data.hubToHub || [];
    chuyenSubTabThongTin(currentSubTabThongTin);
  } catch (err) {
    console.error("Lỗi tải thông tin chung:", err);
    if (container) {
      container.innerHTML = `<div class="alert alert-danger m-3">Lỗi tải dữ liệu: ${escHubHtml(err.message)}. Vui lòng thử lại!</div>`;
    }
  }
}

// Chuyển đổi giữa 3 tiểu mục con
function chuyenSubTabThongTin(subTab) {
  currentSubTabThongTin = subTab;

  document.querySelectorAll('.sub-tab-tt-btn').forEach(btn => btn.classList.remove('active', 'btn-primary'));
  document.querySelectorAll('.sub-tab-tt-btn').forEach(btn => btn.classList.add('btn-outline-primary'));

  const btnActive = document.getElementById(`btn-sub-${subTab}`);
  if (btnActive) {
    btnActive.classList.remove('btn-outline-primary');
    btnActive.classList.add('active', 'btn-primary');
  }

  // Đồng bộ header Desktop Staff & highlight Sidebar (nhóm Thông Tin riêng)
  const metaTt = {
    hubToHub: { cls: 'badge bg-primary py-1 px-2', html: '<i class="bi bi-diagram-3-fill me-1"></i>TRA CỨU HUB TO HUB', sub: 'Tra nhanh tuyến trả hàng Hub To Hub & mở Google Maps chỉ đường 1 chạm' },
    groupZalo: { cls: 'badge bg-info text-dark py-1 px-2', html: '<i class="bi bi-chat-dots-fill me-1"></i>GROUP ZALO VẬN HÀNH KV2', sub: 'Tổng hợp link các nhóm Zalo điều phối theo Quận & Bộ phận' },
    quyDinh: { cls: 'badge bg-warning text-dark py-1 px-2', html: '<i class="bi bi-journal-text me-1"></i>QUY ĐỊNH &amp; GIỜ GIẤC KV2', sub: 'Đồng bộ trực tiếp Google Sheet — FTE/Admin có thể bấm Chỉnh sửa trực tiếp & Lưu lên Sheet!' }
  };
  const bDesk = document.getElementById('badgeThongTinDesktopTab');
  const sDesk = document.getElementById('subThongTinDesktopTab');
  if (bDesk && metaTt[subTab]) { bDesk.className = metaTt[subTab].cls; bDesk.innerHTML = metaTt[subTab].html; }
  if (sDesk && metaTt[subTab]) { sDesk.innerText = metaTt[subTab].sub; }
  if (typeof currentTab !== 'undefined' && currentTab === 'thongTinRider') {
    document.getElementById('btn-thongTinRider')?.classList.toggle('active', subTab === 'hubToHub');
    document.getElementById('sbTtSub_groupZalo')?.classList.toggle('is-sub-active', subTab === 'groupZalo');
    document.getElementById('sbTtSub_quyDinh')?.classList.toggle('is-sub-active', subTab === 'quyDinh');
  }

  if (!cachedThongTinChung) {
    loadThongTinChungData();
    return;
  }

  if (subTab === 'hubToHub') renderHubToHub(indexedHubToHubList);
  else if (subTab === 'groupZalo') renderGroupZalo(cachedThongTinChung.groupZalo || []);
  else if (subTab === 'quyDinh') renderQuyDinh(cachedThongTinChung.quyDinh || []);
}

window.toggleHuongDanTraHub = function() {
  const body = document.getElementById('bodyHuongDanTraHub');
  const icon = document.getElementById('iconToggleHuongDanHub');
  if (!body) return;
  const hidden = body.classList.toggle('d-none');
  if (icon) icon.className = hidden ? 'bi bi-chevron-down' : 'bi bi-chevron-up';
};

window.chonBoLocQuanHub = function(quanKey) {
  activeHubQuanFilter = quanKey || 'ALL';
  hubShowAllRows = false;
  capNhatNutLocQuanHub();
  filterHubToHub(true);
};

window.xoaTuKhoaTraHub = function() {
  const inp = document.getElementById('searchHubInput');
  if (inp) { inp.value = ''; inp.focus(); }
  hubShowAllRows = false;
  filterHubToHub(true);
};

window.hienTatCaKetQuaHub = function() {
  hubShowAllRows = true;
  filterHubToHub(true);
};

window.saoChepThongTinHub = function(zoneId, hubName, maTram, diaChi) {
  const txt = `${zoneId} | Hub: ${hubName}${maTram ? ' (' + maTram + ')' : ''}${diaChi ? ' | ĐC: ' + diaChi : ''}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => {
      alert(`✅ Đã sao chép nhanh:\n${txt}`);
    }).catch(() => alert(txt));
  } else {
    alert(txt);
  }
};

function capNhatNutLocQuanHub() {
  document.querySelectorAll('#hubQuickFilterBar .hub-chip-btn').forEach(btn => {
    const k = btn.getAttribute('data-q');
    const isAct = k === activeHubQuanFilter;
    const tone = k === 'MY_ROUTE' ? 'chip-green' : 'chip-blue';
    btn.className = `kv2-chip ${tone} hub-chip-btn ${isAct ? 'is-active' : ''}`;
  });
}

// 1. RENDER TIỂU MỤC HUB TO HUB (TINH GỌN, SIÊU NHANH + HƯỚNG DẪN TRA CỨU 3 BƯỚC)
function renderHubToHub(list) {
  const container = document.getElementById('vungDuLieuThongTin');
  if (!container) return;

  const myRiderRoute = layZoneVaPhuongCuaRiderHienTai();
  const hasMyRoute = Boolean(myRiderRoute && (myRiderRoute.zones.length > 0 || myRiderRoute.phuongNorm));

  container.innerHTML = `
    <!-- HƯỚNG DẪN TRA CỨU HUB TO HUB NHANH (3 BƯỚC) -->
    <div class="card border-0 shadow-sm mb-2 rounded-3 bg-primary-subtle border-start border-primary border-4 overflow-hidden">
      <div class="px-3 py-2 d-flex justify-content-between align-items-center" style="cursor:pointer;" onclick="window.toggleHuongDanTraHub()">
        <span class="fw-bold text-primary" style="font-size: 0.8rem;">
          <i class="bi bi-compass-fill me-1"></i>Hướng dẫn tra nhanh Hub To Hub (3 bước)
        </span>
        <span class="badge bg-white text-primary border border-primary-subtle" style="font-size: 0.7rem;">
          <i id="iconToggleHuongDanHub" class="bi bi-chevron-up"></i>
        </span>
      </div>
      <div id="bodyHuongDanTraHub" class="px-3 pb-2 pt-0 text-dark" style="font-size: 0.76rem; line-height: 1.4;">
        <div class="row g-1">
          <div class="col-12 col-md-4"><b>1. Tìm nhanh:</b> ${hasMyRoute ? 'Bấm <b>🎯 Tuyến của tôi</b> hoặc ' : ''}gõ <b>Mã Zone</b> (VD: <code>AK.04</code>), <b>Phường cũ/mới không dấu</b> (VD: <code>thao dien</code>, <code>p25</code>) hoặc chọn chip Quận.</div>
          <div class="col-12 col-md-4"><b>2. Đọc Hub trả:</b> Xem ngay tên <b class="text-success">Hub Trả Hàng</b> + <b>Mã Trạm</b> và đối chiếu cả <b>Phường Cũ &amp; Phường Mới</b>.</div>
          <div class="col-12 col-md-4"><b>3. Thao tác 1 chạm:</b> Bấm <b>Copy</b> để gửi Zalo hoặc bấm <b>Maps</b> để mở Google Maps chỉ đường thẳng tới trạm.</div>
        </div>
      </div>
    </div>

    <!-- THANH TRA CỨU SIÊU NHANH + CHIP LỌC QUẬN -->
    <div class="card border-0 shadow-sm p-2 p-md-3 mb-2 rounded-3 bg-white">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <div class="d-flex align-items-center gap-2">
          <h6 class="fw-bold text-primary mb-0" style="font-size:0.9rem;"><i class="bi bi-diagram-3-fill me-1"></i>TRA NHANH ZONE &amp; HUB TRẢ HÀNG</h6>
          <span class="badge bg-primary-subtle text-primary border" id="hubCountBadge">${list.length} Zone</span>
        </div>
        <div class="input-group input-group-sm flex-grow-1" style="max-width: 420px;">
          <span class="input-group-text bg-light border-primary-subtle"><i class="bi bi-search text-primary"></i></span>
          <input type="text" id="searchHubInput" class="form-control border-primary-subtle fw-semibold" placeholder="Gõ Mã Zone, Phường (không dấu ok), Tên Hub..." oninput="filterHubToHub(false)">
          <button type="button" class="btn btn-outline-secondary" onclick="window.xoaTuKhoaTraHub()" title="Xóa từ khóa"><i class="bi bi-x-lg"></i></button>
        </div>
      </div>
      <div id="hubQuickFilterBar" class="d-flex flex-wrap gap-1">
        <button type="button" data-q="ALL" onclick="window.chonBoLocQuanHub('ALL')" class="kv2-chip chip-blue hub-chip-btn is-active">Tất cả</button>
        ${hasMyRoute ? `<button type="button" data-q="MY_ROUTE" onclick="window.chonBoLocQuanHub('MY_ROUTE')" class="kv2-chip chip-green hub-chip-btn">🎯 Tuyến của tôi</button>` : ''}
        <button type="button" data-q="Quận 2" onclick="window.chonBoLocQuanHub('Quận 2')" class="kv2-chip chip-blue hub-chip-btn">Quận 2</button>
        <button type="button" data-q="Quận 4" onclick="window.chonBoLocQuanHub('Quận 4')" class="kv2-chip chip-blue hub-chip-btn">Quận 4</button>
        <button type="button" data-q="Quận 7" onclick="window.chonBoLocQuanHub('Quận 7')" class="kv2-chip chip-blue hub-chip-btn">Quận 7</button>
        <button type="button" data-q="Quận 9" onclick="window.chonBoLocQuanHub('Quận 9')" class="kv2-chip chip-blue hub-chip-btn">Quận 9</button>
        <button type="button" data-q="Bình Thạnh" onclick="window.chonBoLocQuanHub('Bình Thạnh')" class="kv2-chip chip-blue hub-chip-btn">Bình Thạnh</button>
      </div>
    </div>

    <!-- VÙNG KẾT QUẢ MOBILE (THẺ GỌN 0 THANH KÉO NGANG) -->
    <div id="hubMobileCardList" class="d-md-none d-flex flex-column gap-2"></div>

    <!-- VÙNG KẾT QUẢ DESKTOP (BẢNG TINH GỌN 5 CỘT) -->
    <div class="card border-0 shadow-sm rounded-3 overflow-hidden bg-white d-none d-md-block">
      <div class="table-responsive" style="max-height: calc(100vh - 285px); overflow-y: auto;">
        <table class="table table-hover table-bordered table-sm align-middle mb-0" style="font-size: 12.5px;">
          <thead class="table-primary sticky-top text-center" style="z-index: 5;">
            <tr>
              <th style="width: 130px;">Zone ID</th>
              <th style="width: 225px;">Quận &amp; Phường (Cũ / Mới)</th>
              <th style="width: 215px;">Hub Trả Hàng &amp; Mã Trạm</th>
              <th class="text-start">Địa Chỉ Trạm</th>
              <th style="width: 115px;">Nhanh</th>
            </tr>
          </thead>
          <tbody id="tbodyHubToHub"></tbody>
        </table>
      </div>
    </div>
    <div id="hubLoadMoreWrap" class="text-center mt-2 d-none">
      <button type="button" class="btn btn-sm btn-outline-primary fw-bold px-4 rounded-pill" onclick="window.hienTatCaKetQuaHub()">
        <i class="bi bi-list-ul me-1"></i>Xem toàn bộ kết quả
      </button>
    </div>
  `;

  capNhatNutLocQuanHub();
  filterHubToHub(true);
}

function filterHubToHub(immediate = false) {
  if (!immediate) {
    if (hubSearchTimer) clearTimeout(hubSearchTimer);
    hubSearchTimer = setTimeout(() => filterHubToHub(true), 80);
    return;
  }
  if (!cachedThongTinChung) return;

  const kwRaw = (document.getElementById('searchHubInput')?.value || '').trim();
  const kwTokens = boDauTraHub(kwRaw).split(' ').filter(Boolean);
  const myRoute = activeHubQuanFilter === 'MY_ROUTE' ? layZoneVaPhuongCuaRiderHienTai() : null;

  const filtered = indexedHubToHubList.filter(h => {
    if (activeHubQuanFilter === 'MY_ROUTE' && myRoute) {
      const hitZone = myRoute.zones.length > 0 && myRoute.zones.includes(h.zoneNorm);
      const hitWard = myRoute.zones.length === 0 && h.quanKey === myRoute.quanKey && myRoute.phuongNorm && boDauTraHub(h.phuongCu).includes(myRoute.phuongNorm);
      if (!hitZone && !hitWard) return false;
    } else if (activeHubQuanFilter !== 'ALL' && activeHubQuanFilter !== 'MY_ROUTE') {
      if (h.quanKey !== activeHubQuanFilter) return false;
    }
    if (kwTokens.length === 0) return true;
    return kwTokens.every(tk => h.searchBlob.includes(tk));
  });

  const badge = document.getElementById('hubCountBadge');
  if (badge) badge.innerText = `${filtered.length} / ${indexedHubToHubList.length} Zone`;

  const tbody = document.getElementById('tbodyHubToHub');
  const mobileWrap = document.getElementById('hubMobileCardList');
  const loadMoreWrap = document.getElementById('hubLoadMoreWrap');

  if (filtered.length === 0) {
    if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center py-4 text-muted">Không tìm thấy Zone / Hub trả hàng phù hợp!</td></tr>';
    if (mobileWrap) mobileWrap.innerHTML = '<div class="card border-0 shadow-sm p-4 text-center text-muted small">Không tìm thấy Zone / Hub trả hàng phù hợp! Thử xóa bộ lọc Quận hoặc gõ không dấu.</div>';
    if (loadMoreWrap) loadMoreWrap.classList.add('d-none');
    return;
  }

  const MAX_INITIAL = 50;
  const visible = hubShowAllRows ? filtered : filtered.slice(0, MAX_INITIAL);
  if (loadMoreWrap) {
    loadMoreWrap.classList.toggle('d-none', hubShowAllRows || filtered.length <= MAX_INITIAL);
    const btnMore = loadMoreWrap.querySelector('button');
    if (btnMore) btnMore.innerHTML = `<i class="bi bi-list-ul me-1"></i>Xem toàn bộ ${filtered.length} Zone (đang hiện ${visible.length})`;
  }

  const fmtWardPair = (h) => {
    const pCu = h.phuongCu || '—';
    const pMoi = h.phuongMoi || '';
    if (pMoi && boDauTraHub(pMoi) !== boDauTraHub(pCu)) {
      return `<b>${escHubHtml(pCu)}</b> <span class="text-muted">(Mới: ${escHubHtml(pMoi)})</span>`;
    }
    return `<b>${escHubHtml(pCu)}</b>`;
  };

  const buildMapsUrl = (h) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(h.diaChiTram || h.hubTraHang || '')}`;
  const jsArg = (s) => escHubHtml(String(s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));

  if (mobileWrap) {
    mobileWrap.innerHTML = visible.map(h => `
      <div class="card border-0 shadow-sm rounded-3 p-2.5 bg-white" style="padding: 10px 12px; border-left: 4px solid #16a34a !important;">
        <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
          <span class="badge bg-primary font-monospace" style="font-size: 0.76rem;">${escHubHtml(h.zoneId)}</span>
          <div class="d-flex align-items-center gap-1">
            ${h.maTram ? `<span class="badge bg-light text-dark border font-monospace" style="font-size: 0.7rem;">${escHubHtml(h.maTram)}</span>` : ''}
            <button type="button" class="btn btn-xs btn-outline-primary py-0 px-2 fw-bold" style="font-size: 0.7rem;" onclick="window.saoChepThongTinHub('${jsArg(h.zoneId)}','${jsArg(h.hubTraHang)}','${jsArg(h.maTram)}','${jsArg(h.diaChiTram)}')">
              <i class="bi bi-clipboard"></i> Copy
            </button>
          </div>
        </div>
        <div class="fw-bold text-success" style="font-size: 0.88rem; line-height: 1.3;">
          <i class="bi bi-building-check me-1"></i>${escHubHtml(h.hubTraHang || '—')}
        </div>
        <div class="text-dark mt-1" style="font-size: 0.76rem; line-height: 1.35;">
          <span class="badge bg-secondary-subtle text-dark me-1" style="font-size: 0.68rem;">${escHubHtml(h.quanCu || '—')}</span>
          ${fmtWardPair(h)}
        </div>
        ${h.diaChiTram ? `
          <a href="${buildMapsUrl(h)}" target="_blank" rel="noopener noreferrer" class="kv2-hub-map-card d-block text-decoration-none mt-1 p-2 rounded-3 bg-light border border-success-subtle" style="font-size: 0.73rem;">
            <div class="text-muted"><i class="bi bi-geo-alt-fill text-danger me-1"></i>${escHubHtml(h.diaChiTram)}</div>
            <div class="kv2-hub-map-hint mt-1 pt-1 border-top border-success-subtle d-flex align-items-center justify-content-between gap-1">
              <span><i class="bi bi-sign-turn-right-fill me-1"></i>Chạm vào đây để mở Google Maps chỉ đường</span>
              <i class="bi bi-box-arrow-up-right"></i>
            </div>
          </a>` : ''}
      </div>
    `).join('');
  }

  if (tbody) {
    tbody.innerHTML = visible.map(h => `
      <tr>
        <td class="text-center fw-bold font-monospace text-primary">${escHubHtml(h.zoneId)}</td>
        <td class="text-start">
          <span class="badge bg-secondary-subtle text-dark me-1" style="font-size:0.68rem;">${escHubHtml(h.quanCu)}</span>
          ${fmtWardPair(h)}
        </td>
        <td class="text-start">
          <div class="fw-bold text-success">${escHubHtml(h.hubTraHang)}</div>
          ${h.maTram ? `<div class="small font-monospace text-muted">Mã trạm: <b>${escHubHtml(h.maTram)}</b></div>` : ''}
        </td>
        <td class="text-start small">${h.diaChiTram ? `<a href="${buildMapsUrl(h)}" target="_blank" rel="noopener noreferrer" class="text-decoration-none text-dark" title="Nhấn để mở Google Maps chỉ đường">${escHubHtml(h.diaChiTram)} <span class="text-primary fw-semibold d-block" style="font-size:10px;"><i class="bi bi-sign-turn-right-fill me-1"></i>Nhấn mở Google Maps chỉ đường</span></a>` : '—'}</td>
        <td class="text-center text-nowrap">
          <button type="button" class="btn btn-xs btn-outline-primary py-0 px-2 fw-bold me-1" style="font-size:0.7rem;" onclick="window.saoChepThongTinHub('${jsArg(h.zoneId)}','${jsArg(h.hubTraHang)}','${jsArg(h.maTram)}','${jsArg(h.diaChiTram)}')" title="Sao chép nhanh">
            <i class="bi bi-clipboard"></i>
          </button>
          ${h.diaChiTram ? `<a href="${buildMapsUrl(h)}" target="_blank" rel="noopener" class="btn btn-xs btn-success py-0 px-2 fw-bold" style="font-size:0.7rem;" title="Mở Google Maps chỉ đường"><i class="bi bi-geo-alt-fill"></i></a>` : ''}
        </td>
      </tr>
    `).join('');
  }
}

// 2. RENDER TIỂU MỤC GROUP ZALO (CÓ NÚT PHÓNG TO TOÀN MÀN HÌNH Ở GÓC MÃ QR)
function renderGroupZalo(list) {
  const container = document.getElementById('vungDuLieuThongTin');
  if (!container) return;

  if (!list || list.length === 0) {
    container.innerHTML = '<div class="alert alert-warning text-center m-3">Chưa có liên kết nhóm Zalo nào.</div>';
    return;
  }

  let cardsHtml = '';
  list.forEach((g, idx) => {
    const linkZalo = g.link || '#';
    const qrSrc = g.qrImage || '';
    const safeTenJs = String(g.ten || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

    cardsHtml += `
      <div class="col-12 col-md-6 col-lg-4 mb-3">
        <div class="card h-100 border-0 shadow-sm rounded-3 p-3 bg-white text-center">
          <div class="d-flex align-items-center justify-content-between mb-2 pb-2 border-bottom">
            <span class="badge bg-primary px-2 py-1">Nhóm #${idx + 1}</span>
            <span class="badge bg-success-subtle text-success border fw-bold"><i class="bi bi-shield-check me-1"></i>Chính Thức</span>
          </div>
          
          <h6 class="fw-bold text-dark mb-1 text-truncate" title="${escHubHtml(g.ten)}" style="font-size: 0.95rem;">${escHubHtml(g.ten)}</h6>
          <div class="small text-muted mb-2" style="font-size: 0.72rem;">Quét camera / Zalo hoặc bấm phóng to để quét</div>

          <div class="d-flex justify-content-center my-2">
            <div class="p-2 border rounded bg-white shadow-sm position-relative" style="display:inline-block; border-color: #cbd5e1 !important;">
              <button type="button" 
                      class="btn btn-light btn-sm position-absolute top-0 end-0 m-1 border shadow-sm p-1 rounded-circle" 
                      style="width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; z-index: 2;"
                      title="Phóng to mã QR ra toàn màn hình"
                      onclick="phongToQR('${safeTenJs}', '${escHubHtml(qrSrc)}', '${escHubHtml(linkZalo)}')">
                <i class="bi bi-arrows-fullscreen text-primary" style="font-size: 0.75rem;"></i>
              </button>

              ${qrSrc ? `
                <img src="${escHubHtml(qrSrc)}" 
                     alt="Mã QR ${escHubHtml(g.ten)}" 
                     style="width: 170px; height: 170px; object-fit: contain; display: block; cursor: pointer;"
                     title="Bấm vào để phóng to"
                     onclick="phongToQR('${safeTenJs}', '${escHubHtml(qrSrc)}', '${escHubHtml(linkZalo)}')">
              ` : '<div class="text-muted p-4">Đang tạo mã...</div>'}
            </div>
          </div>

          <div class="mt-2 d-flex flex-column gap-1">
            <a href="${escHubHtml(linkZalo)}" target="_blank" class="btn btn-primary btn-sm fw-bold w-100 py-2 shadow-sm">
              <i class="bi bi-box-arrow-up-right me-1"></i> Tham Gia Nhóm Zalo
            </a>
            <button type="button" class="btn btn-outline-secondary btn-sm py-1 w-100" style="font-size: 0.75rem;" onclick="navigator.clipboard.writeText('${escHubHtml(linkZalo)}'); alert('Đã sao chép link Zalo: ${safeTenJs}!');">
              <i class="bi bi-clipboard me-1"></i> Sao chép liên kết
            </button>
          </div>
        </div>
      </div>
    `;
  });

  container.innerHTML = `
    <div class="card border-0 shadow-sm p-3 mb-3 rounded-3 bg-white">
      <h6 class="fw-bold text-primary mb-1"><i class="bi bi-chat-quote-fill me-1"></i>DANH SÁCH GROUP ZALO TRUYỀN THÔNG VẬN HÀNH</h6>
      <div class="text-muted small">Bấm vào biểu tượng phóng to ở góc mã QR để chiếu to ra màn hình cho Rider dễ quét</div>
    </div>
    <div class="row g-2">${cardsHtml}</div>
  `;
}

// 3. RENDER TIỂU MỤC QUY ĐỊNH & GIỜ GIẤC (ĐỒNG BỘ TRỰC TIẾP TỪ SHEET QUY ĐỊNH & GIỜ GIẤC)
function formatDongQuyDinhHtml(text, tone = 'info') {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const isDiemDanh = /giờ điểm danh|không pick|có pick/i.test(raw);
  const isBackup = /^backup$/i.test(raw);
  const isCam = /nghiêm cấm|tuyệt đối không/i.test(raw);
  const isHv = /\bHV\b|high value/i.test(raw);

  // Highlight mốc giờ (VD: 11h45, 11H40 - 12H15, 16h40, 20 đơn)
  const highlightTime = (s) => escHubHtml(s).replace(
    /(\b\d{1,2}[hH](?:\d{1,2})?(?:\s*[-–]\s*\d{1,2}[hH](?:\d{1,2})?)?\b)/g,
    '<span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace px-1">$1</span>'
  );

  if (isDiemDanh) {
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const title = lines[0] || 'GIỜ ĐIỂM DANH';
    const subLines = lines.slice(1);
    return `
      <div class="rounded-3 p-2 border border-primary bg-primary-subtle">
        <div class="fw-bold text-primary mb-1" style="font-size:0.78rem;"><i class="bi bi-clock-fill me-1"></i>${escHubHtml(title)}</div>
        ${subLines.map(l => `<div class="fw-semibold text-dark" style="font-size:0.8rem; line-height:1.45;">• ${highlightTime(l)}</div>`).join('')}
      </div>`;
  }

  if (isBackup) {
    return `
      <div class="rounded-3 p-2 border border-warning bg-warning-subtle d-flex align-items-center justify-content-between gap-2">
        <span class="fw-bold text-dark" style="font-size:0.78rem;"><i class="bi bi-shield-check text-warning-emphasis me-1"></i>BACKUP: Theo sự điều phối &amp; phân tuyến của FTE ca làm việc</span>
      </div>`;
  }

  if (tone === 'rule') {
    const boxCls = isCam
      ? 'border-danger-subtle bg-danger-subtle'
      : (isHv ? 'border-warning bg-warning-subtle' : 'border-success-subtle bg-light');
    const iconHtml = isCam
      ? '<i class="bi bi-ban-fill text-danger flex-shrink-0 mt-1"></i>'
      : (isHv ? '<i class="bi bi-exclamation-diamond-fill text-danger flex-shrink-0 mt-1"></i>' : '<i class="bi bi-check-circle-fill text-success flex-shrink-0 mt-1"></i>');
    return `
      <div class="rounded-3 p-2 px-3 border ${boxCls} d-flex align-items-start gap-2" style="font-size:0.82rem; line-height:1.48;">
        ${iconHtml}
        <div class="${isCam ? 'fw-bold text-danger-emphasis' : 'fw-semibold text-dark'}">${highlightTime(raw)}</div>
      </div>`;
  }

  return `
    <div class="rounded-3 p-2 px-3 bg-light border d-flex align-items-start gap-2" style="font-size:0.81rem; line-height:1.45;">
      <i class="bi bi-dot text-primary fs-5 lh-1 flex-shrink-0"></i>
      <div class="text-dark fw-semibold">${highlightTime(raw)}</div>
    </div>`;
}

let _isEditingQuyDinh = false;
let _quyDinhDraft = { cot1: [], cot2: [], quyDinhChung: [] };

function kiemTraQuyenSuaQuyDinh() {
  const u = window.currentUser || (typeof currentUser !== 'undefined' ? currentUser : null);
  if (!u) return false;
  const roleUpper = String(u.role || '').toUpperCase();
  if (roleUpper === 'RIDER') return false;
  if (roleUpper === 'SUPER_ADMIN' || roleUpper === 'FTE') return true;
  return Boolean(u.permissions?.thongTinRider?.edit);
}

function getQuyDinhFallbackStruct() {
  return {
    cot1: [
      'Có mặt ở kho chia hàng lúc 11h45',
      'Kéo hàng ra quét lúc 12h40, quét xong quay về khu vực lấy hàng sót / trễ',
      'GIỜ ĐIỂM DANH\nKHÔNG PICK: 11H40 - 12H\nCÓ PICK: 11H40 - 12H15',
      'BACKUP'
    ],
    cot2: [
      'Đối với những anh/chị không đi pick trưa lên kho lấy hàng lúc 11h - 11h45 tối đa 20 đơn theo tuyến chính COT2 ( nếu chưa có tuyến chính phải theo sự sắp xếp của FTE )',
      'Kéo hàng ra quét lúc 16h40, quét xong quay về khu vực lấy hàng sót / trễ',
      'GIỜ ĐIỂM DANH\nKHÔNG PICK: 15H30 - 16H\nCÓ PICK: 15H30 - 16H15',
      'BACKUP'
    ],
    quyDinhChung: [
      'Có mặt ở kho chia hàng đúng giờ quy định',
      'Nghiêm cấm cầm hàng không có trạng thái ra khỏi kho dưới mọi hình thức',
      'Nghiêm cấm tự ý vô lấy hàng return ( hàng trả ) khi không có sự điều phối của FTE',
      'Nghiêm cấm giữ hàng / treo app / treo COD qua đêm',
      'Đơn hàng HV khi FTE bàn giao phải quét/ gọi khách tại kho, nếu OH đưa lại tận tay FTE. Tuyệt đối không đưa hàng HV cho BACKUP',
      'Nghiêm cấm tự ý chia hàng cho rider khu vực khác/ BACKUP khi không có sự điều phối của FTE'
    ]
  };
}

function dongBoDraftTuInputsQuyDinh() {
  ['cot1', 'cot2', 'quyDinhChung'].forEach(secKey => {
    const inputs = document.querySelectorAll(`textarea[data-qd-sec="${secKey}"]`);
    if (inputs.length > 0) {
      _quyDinhDraft[secKey] = Array.from(inputs).map(el => el.value);
    }
  });
}

window.batCheDoSuaQuyDinh = function() {
  if (!kiemTraQuyenSuaQuyDinh()) {
    alert('⛔ Chỉ FTE / Admin mới có quyền chỉnh sửa Quy Định & Giờ Giấc!');
    return;
  }
  const st = cachedThongTinChung?.quyDinhStruct;
  const hasSheetStruct = st && ((st.cot1 && st.cot1.length) || (st.cot2 && st.cot2.length) || (st.quyDinhChung && st.quyDinhChung.length));
  const src = hasSheetStruct ? st : getQuyDinhFallbackStruct();
  _quyDinhDraft = {
    cot1: [...(src.cot1 || [])],
    cot2: [...(src.cot2 || [])],
    quyDinhChung: [...(src.quyDinhChung || [])]
  };
  _isEditingQuyDinh = true;
  renderQuyDinh(cachedThongTinChung?.quyDinh || []);
};

window.huyCheDoSuaQuyDinh = function() {
  _isEditingQuyDinh = false;
  renderQuyDinh(cachedThongTinChung?.quyDinh || []);
};

window.themDongQuyDinhDraft = function(secKey) {
  dongBoDraftTuInputsQuyDinh();
  if (!Array.isArray(_quyDinhDraft[secKey])) _quyDinhDraft[secKey] = [];
  _quyDinhDraft[secKey].push('');
  renderQuyDinh(cachedThongTinChung?.quyDinh || []);
  setTimeout(() => {
    const all = document.querySelectorAll(`textarea[data-qd-sec="${secKey}"]`);
    if (all.length) all[all.length - 1].focus();
  }, 50);
};

window.xoaDongQuyDinhDraft = function(secKey, idx) {
  dongBoDraftTuInputsQuyDinh();
  if (!Array.isArray(_quyDinhDraft[secKey])) return;
  _quyDinhDraft[secKey].splice(idx, 1);
  renderQuyDinh(cachedThongTinChung?.quyDinh || []);
};

window.diChuyenDongQuyDinhDraft = function(secKey, idx, delta) {
  dongBoDraftTuInputsQuyDinh();
  const arr = _quyDinhDraft[secKey];
  if (!Array.isArray(arr)) return;
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= arr.length) return;
  const tmp = arr[idx];
  arr[idx] = arr[targetIdx];
  arr[targetIdx] = tmp;
  renderQuyDinh(cachedThongTinChung?.quyDinh || []);
};

window.luuQuyDinhLenGoogleSheet = async function() {
  dongBoDraftTuInputsQuyDinh();
  const payload = {
    cot1: (_quyDinhDraft.cot1 || []).map(v => String(v || '').trim()).filter(Boolean),
    cot2: (_quyDinhDraft.cot2 || []).map(v => String(v || '').trim()).filter(Boolean),
    quyDinhChung: (_quyDinhDraft.quyDinhChung || []).map(v => String(v || '').trim()).filter(Boolean)
  };
  if (payload.cot1.length === 0 && payload.cot2.length === 0 && payload.quyDinhChung.length === 0) {
    alert('⚠️ Vui lòng nhập ít nhất 1 dòng nội dung trước khi lưu!');
    return;
  }

  const btn = document.getElementById('btnLuuQuyDinhSheet');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang lưu lên Google Sheet...';
  }
  try {
    const res = await fetch(`${API_BASE}/thong-tin-chung/quy-dinh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || `HTTP ${res.status}`);
    }
    if (!cachedThongTinChung) cachedThongTinChung = {};
    cachedThongTinChung.quyDinhStruct = data.quyDinhStruct || payload;
    cachedThongTinChung.quyDinh = data.quyDinh || [];
    _isEditingQuyDinh = false;
    renderQuyDinh(cachedThongTinChung.quyDinh);
    if (typeof window.kv2Notify === 'function') {
      window.kv2Notify(`✅ ${data.message}`, 'success', 4500);
    } else if (typeof window.kv2Toast === 'function') {
      window.kv2Toast(`✅ ${data.message}`, 'success', 4500);
    } else {
      alert(`✅ ${data.message}`);
    }
  } catch (err) {
    if (typeof window.kv2Notify === 'function') window.kv2Notify(`❌ Lưu thất bại: ${err.message}`, 'danger', 5000);
    else alert(`❌ Lưu thất bại: ${err.message}`);
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-cloud-arrow-up-fill me-1"></i>Lưu lên Google Sheet';
    }
  }
};

function renderEditorBlockQuyDinh(secKey, title, badgeTxt, headerStyle, placeholder) {
  const items = _quyDinhDraft[secKey] || [];
  const rowsHtml = items.length === 0
    ? '<div class="text-center text-muted small py-3 border rounded-3 bg-light">Chưa có dòng nào — bấm <b>+ Thêm dòng</b> bên dưới để thêm mới.</div>'
    : items.map((val, idx) => {
        const lineCount = Math.min(Math.max(String(val || '').split('\n').length, 2), 6);
        return `
          <div class="d-flex align-items-start gap-2 bg-light border rounded-3 p-2">
            <span class="badge bg-secondary-subtle text-dark border font-monospace mt-1" style="min-width:26px;">${idx + 1}</span>
            <textarea class="form-control form-control-sm fw-semibold" data-qd-sec="${secKey}" rows="${lineCount}" placeholder="${escHubHtml(placeholder)}" style="font-size:0.81rem; line-height:1.45;">${escHubHtml(val)}</textarea>
            <div class="d-flex flex-column gap-1 flex-shrink-0">
              <button type="button" class="btn btn-xs btn-outline-secondary bg-white py-0 px-1" style="font-size:10px;" title="Đẩy lên trên" onclick="window.diChuyenDongQuyDinhDraft('${secKey}', ${idx}, -1)" ${idx === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
              <button type="button" class="btn btn-xs btn-outline-secondary bg-white py-0 px-1" style="font-size:10px;" title="Đẩy xuống dưới" onclick="window.diChuyenDongQuyDinhDraft('${secKey}', ${idx}, 1)" ${idx === items.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
              <button type="button" class="btn btn-xs btn-outline-danger bg-white py-0 px-1" style="font-size:10px;" title="Xóa dòng này" onclick="window.xoaDongQuyDinhDraft('${secKey}', ${idx})"><i class="bi bi-trash3-fill"></i></button>
            </div>
          </div>`;
      }).join('');

  return `
    <div class="card border-0 shadow-sm rounded-4 overflow-hidden bg-white h-100">
      <div class="px-3 py-2 text-white fw-bold d-flex align-items-center justify-content-between" style="${headerStyle}">
        <span>${title}</span>
        <span class="badge bg-white text-dark font-monospace" style="font-size:0.7rem;">${items.length} ${badgeTxt}</span>
      </div>
      <div class="p-3 d-flex flex-column gap-2">
        ${rowsHtml}
        <button type="button" class="btn btn-sm btn-outline-primary bg-white fw-bold align-self-start mt-1" onclick="window.themDongQuyDinhDraft('${secKey}')">
          <i class="bi bi-plus-circle-fill me-1"></i>Thêm dòng mới
        </button>
      </div>
    </div>`;
}

function renderQuyDinh(list) {
  const container = document.getElementById('vungDuLieuThongTin');
  if (!container) return;

  const canEdit = kiemTraQuyenSuaQuyDinh();

  if (_isEditingQuyDinh && canEdit) {
    container.innerHTML = `
      <div class="card border-2 border-primary shadow-sm rounded-4 p-3 mb-3 bg-white">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <h6 class="fw-bold text-primary mb-1"><i class="bi bi-pencil-square me-1"></i>CHẾ ĐỘ CHỈNH SỬA TRỰC TIẾP: QUY ĐỊNH &amp; GIỜ GIẤC</h6>
            <div class="small text-muted" style="font-size:0.76rem;">
              Thêm, sửa, sắp xếp thứ tự từng dòng ngay trên web (hỗ trợ nhấn <b>Enter</b> để xuống dòng trong cùng 1 ô) rồi bấm <b>Lưu lên Google Sheet</b> — toàn bộ App Rider &amp; FTE sẽ tự cập nhật tức thì!
            </div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-outline-secondary bg-white fw-bold px-3" onclick="window.huyCheDoSuaQuyDinh()">
              <i class="bi bi-x-lg me-1"></i>Hủy
            </button>
            <button type="button" class="btn btn-sm btn-success fw-bold px-3 shadow-sm" id="btnLuuQuyDinhSheet" onclick="window.luuQuyDinhLenGoogleSheet()">
              <i class="bi bi-cloud-arrow-up-fill me-1"></i>Lưu lên Google Sheet
            </button>
          </div>
        </div>
      </div>

      <div class="row g-3 mb-3">
        <div class="col-12 col-lg-6">
          ${renderEditorBlockQuyDinh('cot1', '<i class="bi bi-sun-fill text-warning me-2"></i>CHỈNH SỬA GIỜ GIẤC CA COT 1', 'dòng', 'background: linear-gradient(135deg, #2563eb, #1d4ed8);', 'VD: Có mặt ở kho chia hàng lúc 11h45...')}
        </div>
        <div class="col-12 col-lg-6">
          ${renderEditorBlockQuyDinh('cot2', '<i class="bi bi-moon-stars-fill text-warning me-2"></i>CHỈNH SỬA GIỜ GIẤC CA COT 2', 'dòng', 'background: linear-gradient(135deg, #0f766e, #0d9488);', 'VD: Kéo hàng ra quét lúc 16h40...')}
        </div>
      </div>

      <div class="mb-3">
        ${renderEditorBlockQuyDinh('quyDinhChung', '<i class="bi bi-shield-exclamation text-warning me-2"></i>CHỈNH SỬA QUY ĐỊNH CHUNG — BẮT BUỘC TUÂN THỦ', 'điều', 'background: linear-gradient(135deg, #b91c1c, #dc2626);', 'VD: Nghiêm cấm giữ hàng / treo app / treo COD qua đêm...')}
      </div>

      <div class="d-flex justify-content-end gap-2 pb-2">
        <button type="button" class="btn btn-sm btn-outline-secondary bg-white fw-bold px-3" onclick="window.huyCheDoSuaQuyDinh()">Hủy chỉnh sửa</button>
        <button type="button" class="btn btn-sm btn-success fw-bold px-4 shadow-sm" onclick="window.luuQuyDinhLenGoogleSheet()">
          <i class="bi bi-cloud-arrow-up-fill me-1"></i>Lưu lên Google Sheet
        </button>
      </div>`;
    return;
  }

  const st = cachedThongTinChung?.quyDinhStruct;
  const hasSheetStruct = st && ((st.cot1 && st.cot1.length) || (st.cot2 && st.cot2.length) || (st.quyDinhChung && st.quyDinhChung.length));
  const dataStruct = hasSheetStruct ? st : getQuyDinhFallbackStruct();

  container.innerHTML = `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2 px-1">
      <div>
        <h6 class="fw-bold text-primary mb-0"><i class="bi bi-journal-check me-1"></i>QUY ĐỊNH &amp; GIỜ GIẤC VẬN HÀNH KV2</h6>
        <div class="small text-muted" style="font-size:0.75rem;">
          ${hasSheetStruct ? '✅ Đang đồng bộ trực tiếp từ Sheet <b>QUY ĐỊNH &amp; GIỜ GIẤC</b>' : 'Hiển thị bản chuẩn KV2'}
        </div>
      </div>
      <div class="d-flex align-items-center gap-2 flex-wrap">
        ${canEdit ? `
          <button type="button" class="btn btn-sm btn-warning text-dark fw-bold py-1 px-3 shadow-sm" id="btnMoSuaQuyDinhWeb" onclick="window.batCheDoSuaQuyDinh()">
            <i class="bi bi-pencil-square me-1"></i>Chỉnh sửa &amp; Lưu Sheet
          </button>` : ''}
        <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-1 px-2" style="font-size:0.74rem;" onclick="cachedThongTinChung=null; currentSubTabThongTin='quyDinh'; loadThongTinChungData();">
          <i class="bi bi-arrow-clockwise me-1"></i>Làm mới từ Sheet
        </button>
      </div>
    </div>

    <div class="row g-3 mb-3">
      <!-- CA COT 1 -->
      <div class="col-12 col-lg-6">
        <div class="card border-0 shadow-sm rounded-4 h-100 overflow-hidden bg-white">
          <div class="px-3 py-2 text-white fw-bold d-flex align-items-center justify-content-between" style="background: linear-gradient(135deg, #2563eb, #1d4ed8);">
            <span><i class="bi bi-sun-fill text-warning me-2"></i>GIỜ GIẤC CA COT 1</span>
            <span class="badge bg-white text-primary font-monospace" style="font-size:0.7rem;">Ca Sáng / Trưa</span>
          </div>
          <div class="p-3 d-flex flex-column gap-2">
            ${(dataStruct.cot1 || []).map(item => formatDongQuyDinhHtml(item, 'cot1')).join('')}
          </div>
        </div>
      </div>

      <!-- CA COT 2 -->
      <div class="col-12 col-lg-6">
        <div class="card border-0 shadow-sm rounded-4 h-100 overflow-hidden bg-white">
          <div class="px-3 py-2 text-white fw-bold d-flex align-items-center justify-content-between" style="background: linear-gradient(135deg, #0f766e, #0d9488);">
            <span><i class="bi bi-moon-stars-fill text-warning me-2"></i>GIỜ GIẤC CA COT 2</span>
            <span class="badge bg-white text-success font-monospace" style="font-size:0.7rem;">Ca Chiều / Tối</span>
          </div>
          <div class="p-3 d-flex flex-column gap-2">
            ${(dataStruct.cot2 || []).map(item => formatDongQuyDinhHtml(item, 'cot2')).join('')}
          </div>
        </div>
      </div>
    </div>

    <!-- QUY ĐỊNH CHUNG BẮT BUỘC -->
    <div class="card border-0 shadow-sm rounded-4 overflow-hidden bg-white mb-3">
      <div class="px-3 py-2 text-white fw-bold d-flex align-items-center justify-content-between" style="background: linear-gradient(135deg, #b91c1c, #dc2626);">
        <span><i class="bi bi-shield-exclamation text-warning me-2"></i>QUY ĐỊNH CHUNG — BẮT BUỘC TUÂN THỦ</span>
        <span class="badge bg-warning text-dark font-monospace" style="font-size:0.7rem;">${(dataStruct.quyDinhChung || []).length} điều</span>
      </div>
      <div class="p-3 d-flex flex-column gap-2">
        ${(dataStruct.quyDinhChung || []).map(item => formatDongQuyDinhHtml(item, 'rule')).join('')}
      </div>
    </div>

    <!-- TÓM TẮT NHANH QUY ĐỊNH LỊCH OFF TUẦN -->
    <div class="card border-0 shadow-sm rounded-4 p-3 bg-white small" style="line-height:1.5; border-left: 4px solid #2563eb !important;">
      <div class="fw-bold text-primary mb-1"><i class="bi bi-calendar2-week-fill me-1"></i>Lưu ý Đăng ký Lịch OFF &amp; OFF Phép trên Web KV2:</div>
      <div class="text-dark">
        • <b>Cổng đăng ký lịch tuần sau:</b> mở từ <b>Thứ 5 → hết Thứ 7 (23:59)</b> hằng tuần (chuẩn <b>1 ngày OFF/tuần</b>; Q2 &amp; Q7 xét trùng theo Phường Deli).<br>
        • <b>OFF PHÉP (Phép năm):</b> Nếu đã đăng ký nghỉ trên App Rider thì chọn loại hình <b>OFF PHÉP</b> (gửi tự do bất kỳ ngày nào, không phụ thuộc ngày mở cổng, đính kèm ảnh chụp App Rider).
      </div>
    </div>`;
}

window.moNhanhThongTinSubTab = function(subTab) {
  currentSubTabThongTin = subTab || 'quyDinh';
  if (typeof window.chuyenTab === 'function') window.chuyenTab('thongTinRider');
  setTimeout(() => chuyenSubTabThongTin(currentSubTabThongTin), 120);
};

// HÀM MỞ PHÓNG TO QR RA GIỮA MÀN HÌNH
function phongToQR(tenNhom, qrSrc, linkUrl) {
  if (!qrSrc) return;
  const overlay = document.getElementById('modalZoomQR');
  if (!overlay) return;

  document.getElementById('zoomQrTitle').innerText = tenNhom;
  document.getElementById('zoomQrImg').src = qrSrc;
  document.getElementById('zoomQrLinkBtn').href = linkUrl || '#';

  overlay.style.display = 'flex';
}

function dongZoomQR() {
  const overlay = document.getElementById('modalZoomQR');
  if (overlay) overlay.style.display = 'none';
}

// Bắt phím Esc để tắt nhanh phóng to
window.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') dongZoomQR();
});
