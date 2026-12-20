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
    if (k === 'MY_ROUTE') {
      btn.className = `btn btn-xs rounded-pill fw-bold hub-chip-btn px-2 py-1 ${isAct ? 'btn-success text-white shadow-sm' : 'btn-outline-success bg-white'}`;
    } else {
      btn.className = `btn btn-xs rounded-pill fw-bold hub-chip-btn px-2 py-1 ${isAct ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary bg-white'}`;
    }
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
      <div id="hubQuickFilterBar" class="d-flex flex-wrap gap-1" style="font-size: 0.72rem;">
        <button type="button" data-q="ALL" onclick="window.chonBoLocQuanHub('ALL')" class="btn btn-xs rounded-pill fw-bold hub-chip-btn px-2 py-1 btn-primary text-white">Tất cả</button>
        ${hasMyRoute ? `<button type="button" data-q="MY_ROUTE" onclick="window.chonBoLocQuanHub('MY_ROUTE')" class="btn btn-xs rounded-pill fw-bold hub-chip-btn px-2 py-1 btn-outline-success bg-white">🎯 Tuyến của tôi</button>` : ''}
        <button type="button" data-q="Quận 2" onclick="window.chonBoLocQuanHub('Quận 2')" class="btn btn-xs rounded-pill fw-bold hub-chip-btn px-2 py-1 btn-outline-secondary bg-white">Quận 2</button>
        <button type="button" data-q="Quận 4" onclick="window.chonBoLocQuanHub('Quận 4')" class="btn btn-xs rounded-pill fw-bold hub-chip-btn px-2 py-1 btn-outline-secondary bg-white">Quận 4</button>
        <button type="button" data-q="Quận 7" onclick="window.chonBoLocQuanHub('Quận 7')" class="btn btn-xs rounded-pill fw-bold hub-chip-btn px-2 py-1 btn-outline-secondary bg-white">Quận 7</button>
        <button type="button" data-q="Quận 9" onclick="window.chonBoLocQuanHub('Quận 9')" class="btn btn-xs rounded-pill fw-bold hub-chip-btn px-2 py-1 btn-outline-secondary bg-white">Quận 9</button>
        <button type="button" data-q="Bình Thạnh" onclick="window.chonBoLocQuanHub('Bình Thạnh')" class="btn btn-xs rounded-pill fw-bold hub-chip-btn px-2 py-1 btn-outline-secondary bg-white">Bình Thạnh</button>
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

  const buildMapsUrl = (h) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.diaChiTram || h.hubTraHang || '')}`;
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
          <div class="d-flex justify-content-between align-items-center gap-2 mt-1 pt-1 border-top" style="font-size: 0.73rem;">
            <span class="text-muted"><i class="bi bi-geo-alt-fill text-danger me-1"></i>${escHubHtml(h.diaChiTram)}</span>
            <a href="${buildMapsUrl(h)}" target="_blank" rel="noopener" class="btn btn-xs btn-success py-0 px-2 fw-bold flex-shrink-0" style="font-size: 0.7rem;">
              <i class="bi bi-map-fill me-1"></i>Maps
            </a>
          </div>` : ''}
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
        <td class="text-start small">${escHubHtml(h.diaChiTram || '—')}</td>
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

// 3. RENDER TIỂU MỤC QUY ĐỊNH & GIỜ GIẤC
function renderQuyDinh(list) {
  const container = document.getElementById('vungDuLieuThongTin');
  if (!container) return;

  if (Array.isArray(list) && list.length > 0) {
    container.innerHTML = `
      <div class="card border-0 shadow-sm p-3 rounded-3 bg-white">
        <h6 class="fw-bold text-primary mb-3"><i class="bi bi-journal-text me-1"></i>QUY ĐỊNH &amp; GIỜ GIẤC VẬN HÀNH KV2</h6>
        <div class="d-flex flex-column gap-2">
          ${list.map((q, i) => `
            <div class="p-2.5 rounded-3 bg-light border" style="padding:10px 12px;">
              <div class="fw-bold text-dark small">${i + 1}. ${escHubHtml(q.tieuDe || q.title || q.muc || 'Quy định')}</div>
              <div class="small text-secondary mt-1" style="white-space: pre-line;">${escHubHtml(q.noiDung || q.content || q.chiTiet || '')}</div>
            </div>
          `).join('')}
        </div>
      </div>`;
    return;
  }

  container.innerHTML = `
    <div class="card border-0 shadow-sm p-3 rounded-3 bg-white small" style="line-height:1.5;">
      <h6 class="fw-bold text-primary mb-2"><i class="bi bi-journal-text me-1"></i>QUY ĐỊNH &amp; GIỜ GIẤC VẬN HÀNH KV2</h6>
      <div class="p-2 rounded bg-light border mb-2"><b>1. Khung giờ ca làm việc:</b><br>• <b>COT 1:</b> Giờ vào ca 11h40 – 12h00 (Pick cố định / Pick thế: đến 12h15).<br>• <b>COT 2:</b> Giờ vào ca 15h30 – 15h45 (Pick cố định / Pick thế: đến 16h15).</div>
      <div class="p-2 rounded bg-light border mb-2"><b>2. Quy định đăng ký lịch OFF tuần sau:</b><br>• Cổng mở từ <b>Thứ 5 đến hết Thứ 7 (23:59)</b> hằng tuần.<br>• Giới hạn chuẩn <b>1 ngày OFF/tuần</b>; riêng <b>Quận 2 &amp; Quận 7</b> xét trùng theo <b>Phường Deli</b>.<br>• Nếu đăng ký sau Rider khác cùng phạm vi hoặc chọn ≥ 2 ngày, bắt buộc ghi rõ lý do + bằng chứng (nếu có).</div>
      <div class="p-2 rounded bg-light border"><b>3. Quy định OFF đột xuất &amp; OFF Phép:</b><br>• Xin OFF trong ngày hoặc <b>OFF Phép</b> bắt buộc đính kèm ảnh minh chứng và lý do rõ ràng để FTE duyệt.</div>
    </div>`;
}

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
