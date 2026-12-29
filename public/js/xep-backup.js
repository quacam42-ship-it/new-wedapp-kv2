// ================= MODULE XẾP BACKUP DELI / PICK (STAFF LAZY-LOAD) =================
window._kv2ActiveBkDate = window._kv2ActiveBkDate || '';

function chuanHoaDdmmTuChuoiNgayBk(rawVal) {
  const s = String(rawVal || '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${String(parseInt(m[3], 10)).padStart(2, '0')}/${String(parseInt(m[2], 10)).padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (m) return `${String(parseInt(m[1], 10)).padStart(2, '0')}/${String(parseInt(m[2], 10)).padStart(2, '0')}`;
  return s;
}

function ddmmSangIsoBk(ddmm) {
  const norm = chuanHoaDdmmTuChuoiNgayBk(ddmm);
  const m = norm.match(/^(\d{2})\/(\d{2})$/);
  if (!m) return '';
  const dInt = parseInt(m[1], 10);
  const mInt = parseInt(m[2], 10);
  const nowVN = (typeof layNgayHomNayVNClient === 'function') ? layNgayHomNayVNClient() : new Date();
  let yr = nowVN.getFullYear();
  if (nowVN.getMonth() === 11 && mInt === 1) yr += 1;
  else if (nowVN.getMonth() === 0 && mInt === 12) yr -= 1;
  return `${yr}-${String(mInt).padStart(2, '0')}-${String(dInt).padStart(2, '0')}`;
}

function layLichRiderTheoNgayBk(rd, ngayDdmm) {
  if (!rd || !rd.dailySchedule) return '';
  if (typeof layGiaTriLichSheetTheoDDMM === 'function') {
    return layGiaTriLichSheetTheoDDMM(rd, ngayDdmm).toLowerCase();
  }
  const exact = rd.dailySchedule[ngayDdmm];
  if (exact !== undefined) return String(exact || '').toLowerCase().trim();
  const shortKey = chuanHoaDdmmTuChuoiNgayBk(ngayDdmm);
  const hitKey = Object.keys(rd.dailySchedule).find(k => String(k).startsWith(shortKey));
  return hitKey ? String(rd.dailySchedule[hitKey] || '').toLowerCase().trim() : '';
}

window.layNgayXepBackupHienTai = function() {
  const active = chuanHoaDdmmTuChuoiNgayBk(window._kv2ActiveBkDate);
  if (active) return active;
  const fromSelect = chuanHoaDdmmTuChuoiNgayBk(document.getElementById('selectNgayTongQuanOff')?.value || '');
  if (fromSelect) return fromSelect;
  return (typeof layNgayHomNayVNDDMM === 'function') ? layNgayHomNayVNDDMM().ddmm : '';
};

function tinhLaiDanhSachBackupChoNgay(ngayChon) {
  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  const targetDdmm = chuanHoaDdmmTuChuoiNgayBk(ngayChon);
  window.dataBackupPickCot1 = [];
  window.dataBackupPickCot2 = [];
  window.dataBackupDeliCot1 = [];
  window.dataBackupDeliCot2 = [];

  rdList.forEach(rd => {
    const isBK = (typeof laRiderBackupBatKy === 'function') ? laRiderBackupBatKy(rd) : false;
    const isPick = (rd.tuyenPick && rd.tuyenPick.trim() !== '') ||
                   (rd.quanPick && rd.quanPick.trim() !== '') ||
                   (rd.quanDeli || '').toLowerCase().includes('pick') ||
                   (rd.ca || '').toLowerCase().includes('pick');
    const isDeli = (rd.quanDeli && rd.quanDeli.trim() !== '' && !rd.quanDeli.toLowerCase().includes('pick')) ||
                   (rd.phuongDeli && rd.phuongDeli.trim() !== '') ||
                   (!isPick);
    const sched = layLichRiderTheoNgayBk(rd, targetDdmm);
    if (!sched.includes('off')) return;
    const isCot2 = String(rd.ca || '').includes('2');
    if (isPick && !isBK) {
      if (isCot2) window.dataBackupPickCot2.push(rd);
      else window.dataBackupPickCot1.push(rd);
    }
    if (isDeli && !isBK && !sched.includes('pick')) {
      if (isCot2) window.dataBackupDeliCot2.push(rd);
      else window.dataBackupDeliCot1.push(rd);
    }
  });

  const isPickMode = window.loaiBackupHienTai === 'PICK';
  const c1El = document.getElementById('countBackupCot1');
  const c2El = document.getElementById('countBackupCot2');
  if (c1El) c1El.innerText = String(isPickMode ? window.dataBackupPickCot1.length : window.dataBackupDeliCot1.length);
  if (c2El) c2El.innerText = String(isPickMode ? window.dataBackupPickCot2.length : window.dataBackupDeliCot2.length);
}

window.dongBoThanhChonNgayModalBackup = function() {
  const curDdmm = window.layNgayXepBackupHienTai();
  const todayObj = (typeof layNgayHomNayVNClient === 'function') ? layNgayHomNayVNClient() : new Date();
  const fmtDdmm = (dt) => `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
  const todayDdmm = fmtDdmm(todayObj);
  const yestObj = new Date(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate() - 1);
  const tomObj = new Date(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate() + 1);
  const yestDdmm = fmtDdmm(yestObj);
  const tomDdmm = fmtDdmm(tomObj);

  const sel = document.getElementById('selNgayXepBackupModal');
  if (sel) {
    const hdrs = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);
    const seen = new Set();
    let optsHtml = '';
    hdrs.forEach(dh => {
      const dKey = chuanHoaDdmmTuChuoiNgayBk(dh.date);
      if (!dKey || seen.has(dKey)) return;
      seen.add(dKey);
      const star = dKey === todayDdmm ? ' ★ Hôm nay' : '';
      const thuTxt = dh.thu ? `${dh.thu} ` : '';
      optsHtml += `<option value="${dKey}">${thuTxt}(${dKey})${star}</option>`;
    });
    if (curDdmm && !seen.has(curDdmm)) {
      optsHtml = `<option value="${curDdmm}">Ngày (${curDdmm})</option>` + optsHtml;
    }
    if (optsHtml) sel.innerHTML = optsHtml;
    if (curDdmm) sel.value = curDdmm;
  }

  const inp = document.getElementById('inpNgayXepBackupModal');
  if (inp) {
    const iso = ddmmSangIsoBk(curDdmm);
    if (iso) inp.value = iso;
  }

  const setBtn = (id, active, activeCls, idleCls) => {
    const b = document.getElementById(id);
    if (b) b.className = `btn fw-bold py-0 px-2 ${active ? activeCls : idleCls}`;
  };
  setBtn('btnBkDateYesterday', curDdmm === yestDdmm, 'btn-secondary text-white', 'btn-outline-secondary');
  setBtn('btnBkDateToday', curDdmm === todayDdmm, 'btn-success text-white', 'btn-outline-success');
  setBtn('btnBkDateTomorrow', curDdmm === tomDdmm, 'btn-primary text-white', 'btn-outline-primary');

  const badge = document.getElementById('badgeTrangThaiNgayXepBk');
  if (badge) {
    const curIso = ddmmSangIsoBk(curDdmm);
    const todayIso = ddmmSangIsoBk(todayDdmm);
    if (!curDdmm || curDdmm === todayDdmm) {
      badge.className = 'badge bg-success-subtle text-success border border-success-subtle px-2 py-1';
      badge.innerHTML = `📌 Hôm nay (${todayDdmm})`;
    } else if (curIso && todayIso && curIso < todayIso) {
      badge.className = 'badge bg-warning-subtle text-dark border border-warning px-2 py-1';
      badge.innerHTML = `⏪ Đang xem ngày cũ (${curDdmm}) • Đối soát Sheet BK`;
    } else {
      badge.className = 'badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1';
      badge.innerHTML = `⏩ Đang xếp trước ngày (${curDdmm})`;
    }
  }
};

window.chonNgayTrongModalXepBackup = async function(rawVal) {
  const targetDdmm = chuanHoaDdmmTuChuoiNgayBk(rawVal);
  if (!targetDdmm) return;
  const oldDdmm = window.layNgayXepBackupHienTai();
  if (targetDdmm === oldDdmm) return;

  // Lưu ngầm nháp giỏ gán của ngày cũ trước khi nhảy sang ngày mới
  luuSessionGioGanNgam();
  window._kv2ActiveBkDate = targetDdmm;

  // Nếu ngày mới nằm trong selectNgayTongQuanOff thì đồng bộ luôn cho khớp giao diện nền
  const selNgay = document.getElementById('selectNgayTongQuanOff');
  if (selNgay) {
    const hitOpt = Array.from(selNgay.options).find(o => chuanHoaDdmmTuChuoiNgayBk(o.value) === targetDdmm);
    if (hitOpt) {
      selNgay.value = hitOpt.value;
      if (typeof capNhatTongQuanOffTheoQuan === 'function') {
        capNhatTongQuanOffTheoQuan(hitOpt.value, hitOpt.getAttribute('data-thu') || '');
      }
    }
  }
  await moModalBackup(window.loaiBackupHienTai || 'DELI', targetDdmm);
};

window.chonNhanhNgayXepBackup = async function(preset) {
  const nowVN = (typeof layNgayHomNayVNClient === 'function') ? layNgayHomNayVNClient() : new Date();
  const offset = preset === 'YESTERDAY' ? -1 : (preset === 'TOMORROW' ? 1 : 0);
  const dt = new Date(nowVN.getFullYear(), nowVN.getMonth(), nowVN.getDate() + offset);
  const ddmm = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
  await window.chonNgayTrongModalXepBackup(ddmm);
};

window.buocNgayTrongModalXepBackup = async function(deltaDays) {
  const curIso = ddmmSangIsoBk(window.layNgayXepBackupHienTai());
  const base = curIso ? new Date(`${curIso}T12:00:00`) : ((typeof layNgayHomNayVNClient === 'function') ? layNgayHomNayVNClient() : new Date());
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + Number(deltaDays || 0));
  const ddmm = `${String(next.getDate()).padStart(2, '0')}/${String(next.getMonth() + 1).padStart(2, '0')}`;
  await window.chonNgayTrongModalXepBackup(ddmm);
};

window.moXepBackupDeliHomNayNgay = async function(dateOverride = '') {
  try {
    if ((!window.ridersData || window.ridersData.length === 0 || !window.dateHeadersGlobal || window.dateHeadersGlobal.length === 0) && typeof loadRiderData === 'function') {
      await loadRiderData();
    }
    const selNgay = document.getElementById('selectNgayTongQuanOff');
    if (typeof taoDropdownTuanOff === 'function' && (!selNgay || selNgay.options.length === 0) && Array.isArray(dateHeadersGlobal) && dateHeadersGlobal.length > 0) {
      taoDropdownTuanOff(dateHeadersGlobal);
    }
    const targetDdmm = chuanHoaDdmmTuChuoiNgayBk(dateOverride) || layNgayHomNayVNDDMM().ddmm;
    window._kv2ActiveBkDate = targetDdmm;
    if (selNgay && selNgay.options.length > 0) {
      const hitOpt = Array.from(selNgay.options).find(o => chuanHoaDdmmTuChuoiNgayBk(o.value) === targetDdmm);
      if (hitOpt) {
        selNgay.value = hitOpt.value;
        const thu = hitOpt.getAttribute('data-thu') || '';
        capNhatTongQuanOffTheoQuan(hitOpt.value, thu);
      }
    }
    await moModalBackup('DELI', targetDdmm);
  } catch (e) {
    console.error('Lỗi mở bảng Xếp Backup Deli hôm nay:', e);
    alert('Không thể mở bảng Xếp Backup Deli lúc này, vui lòng thử lại!');
  }
};

// Tính nhanh số tuyến cần Backup Deli HÔM NAY ngay khi vừa nạp ridersData (không cần đợi mở tab Lịch OFF)
window.tinhNhanhSoBkDeliHomNay = function() {
  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  if (!rdList.length) return;
  const todayDdmm = layNgayHomNayVNDDMM().ddmm;
  let deliC1 = 0, deliC2 = 0;
  rdList.forEach(rd => {
    if (laRiderBackupBatKy(rd)) return;
    const sched = layGiaTriLichSheetTheoDDMM(rd, todayDdmm).toLowerCase().trim();
    if (!sched.includes('off') || sched.includes('pick')) return;
    const c = String(rd.ca || '').toLowerCase();
    if (c.includes('cot 1') || c === '1') deliC1++;
    else if (c.includes('cot 2') || c === '2') deliC2++;
  });
  if (typeof window.capNhatKpiAdminControlCenter === 'function') {
    window.capNhatKpiAdminControlCenter({
      bkDeliToday: deliC1 + deliC2,
      bkDeliC1: deliC1,
      bkDeliC2: deliC2,
      bkDeliDate: todayDdmm
    });
  }
};

// ================= CÁC BIẾN QUẢN LÝ GIỎ GÁN TUYẾN =================
window.cartGhepTuyen = window.cartGhepTuyen || {}; 
window.pendingLeftRoutes = []; 
window.activeBkId = null; 
window.isIsolationMode = false; 
window.loaiBackupHienTai = 'DELI'; 
window.danhSachTuyenDaGanGlobal = [];

// ================= HÀM LƯU / PHỤC HỒI SESSION GIỎ GÁN NGẦM (TÁCH RIÊNG THEO TỪNG NGÀY) =================
function luuSessionGioGanNgam() {
  if (!window.loaiBackupHienTai) return;
  const ngayKey = window.layNgayXepBackupHienTai() || 'TODAY';
  const sessionKey = `KV2_DRAFT_BACKUP_${window.loaiBackupHienTai}_${ngayKey}`;
  if (Object.keys(window.cartGhepTuyen).length > 0 || window.pendingLeftRoutes.length > 0) {
    sessionStorage.setItem(sessionKey, JSON.stringify({
      cart: window.cartGhepTuyen,
      pendingLeft: window.pendingLeftRoutes
    }));
  } else {
    sessionStorage.removeItem(sessionKey);
  }
}

function phucHoiSessionGioGanNgam(loaiBackup, ngayKeyOverride = '') {
  const ngayKey = chuanHoaDdmmTuChuoiNgayBk(ngayKeyOverride) || window.layNgayXepBackupHienTai() || 'TODAY';
  const sessionKey = `KV2_DRAFT_BACKUP_${loaiBackup}_${ngayKey}`;
  const saved = sessionStorage.getItem(sessionKey);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      window.cartGhepTuyen = parsed.cart || {};
      window.pendingLeftRoutes = parsed.pendingLeft || [];
    } catch (e) {
      window.cartGhepTuyen = {}; window.pendingLeftRoutes = [];
    }
  } else {
    window.cartGhepTuyen = {}; window.pendingLeftRoutes = [];
  }
}

// ================= CẢNH BÁO KHI TẮT TRANG NẾU CÓ DỮ LIỆU ĐANG XẾP =================
window.addEventListener('beforeunload', function (e) {
  const isCartActive = Object.keys(window.cartGhepTuyen).some(k => window.cartGhepTuyen[k].routes && window.cartGhepTuyen[k].routes.length > 0);
  if (isCartActive || window.pendingLeftRoutes.length > 0) {
    e.preventDefault();
    e.returnValue = 'Bạn có giỏ gán tuyến chưa được lưu lên Sheet! Bạn chắc chắn muốn thoát?';
    return e.returnValue;
  }
});

document.addEventListener('DOMContentLoaded', () => {
  const modalEl = document.getElementById('modalChiTietBackup');
  if (modalEl) {
    modalEl.addEventListener('hide.bs.modal', function(e) {
      const isCartActive = Object.keys(window.cartGhepTuyen).some(k => window.cartGhepTuyen[k].routes && window.cartGhepTuyen[k].routes.length > 0);
      if (isCartActive || window.pendingLeftRoutes.length > 0) {
        if (!confirm("⚠️ CẢNH BÁO:\nBạn đang có tuyến chưa được xác nhận Lưu lên Sheet!\nNếu đóng bảng này, dữ liệu sẽ được lưu ngầm, bạn có thể mở lại để làm tiếp.\n\nBạn vẫn muốn đóng?")) {
          e.preventDefault();
        }
      }
    });
  }
});

// ================= HÀM MỞ MODAL XẾP BACKUP (BẢNG TO & GIỎ HÀNG — CÓ BỘ LỌC NGÀY TRỰC TIẾP) =================
async function moModalBackup(loaiBackup, dateOverride = '') {
  const header = document.getElementById('modalHeaderBackup');
  const title = document.getElementById('titleModalBackup');
  const vungGhep = document.getElementById('vungGhepCapBackup');
  const targetDdmm = chuanHoaDdmmTuChuoiNgayBk(dateOverride)
    || chuanHoaDdmmTuChuoiNgayBk(document.getElementById('selectNgayTongQuanOff')?.value || '')
    || window.layNgayXepBackupHienTai();
  window._kv2ActiveBkDate = targetDdmm;
  const ngayXem = targetDdmm;

  window.loaiBackupHienTai = loaiBackup;
  tinhLaiDanhSachBackupChoNgay(ngayXem);
  window.dongBoThanhChonNgayModalBackup();
  phucHoiSessionGioGanNgam(loaiBackup, ngayXem);
  if (typeof window.kiemTraHuongDanMucFte === 'function') {
    setTimeout(() => window.kiemTraHuongDanMucFte('xepBackup', false), 350);
  }
  
  window.activeBkId = null;
  window.activeLeftQuanFilter = { COT1: 'ALL', COT2: 'ALL' };
  window.isIsolationMode = false;
  window.danhSachBkDaGanGlobal = [];
  window.lichSuGanGlobal = [];
  window.danhSachTuyenDaGanGlobal = [];
  
  const dialog = document.querySelector('#modalChiTietBackup .modal-dialog');
  if (dialog) {
    dialog.classList.remove('modal-xl');
    dialog.style.width = '98vw';
    dialog.style.maxWidth = '1800px';
  }

  vungGhep.classList.remove('d-none');
  vungGhep.classList.add('d-flex');
  vungGhep.innerHTML = `<div class="text-muted small py-1"><span class="spinner-border spinner-border-sm me-2 text-primary"></span>Đang tải dữ liệu giỏ gán ${loaiBackup}...</div>`;

  const myModal = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalChiTietBackup'), { backdrop: 'static', keyboard: false });
  myModal.show();

  let danhSachBkDaGan = [];
  let lichSuGanDaChot = [];
  let tuyenDaGanKhac = [];
  window.bkSmartHistory14d = window.bkSmartHistory14d || {};
  try {
    const reqs = [fetch(`${API_BASE}/danh-sach-bk-da-gan?ngay=${encodeURIComponent(ngayXem)}&loai=${loaiBackup}&_t=${Date.now()}`)];
    if (loaiBackup === 'DELI') {
      reqs.push(fetch(`${API_BASE}/bk-smart-suggest?_t=${Date.now()}`));
      reqs.push(fetch(`${API_BASE}/hang-hoa-data?_t=${Date.now()}`, { credentials: 'same-origin' }));
    }
    const [res, resSmart, resHh] = await Promise.all(reqs);
    const data = await res.json();
    if (data && data.bkDaGan) danhSachBkDaGan = data.bkDaGan;
    if (data && data.lichSuGan) lichSuGanDaChot = data.lichSuGan;
    if (data && data.tuyenDaGan) tuyenDaGanKhac = data.tuyenDaGan;
    if (resSmart) {
      const smartJson = await resSmart.json().catch(() => null);
      if (smartJson && smartJson.historyByBk) window.bkSmartHistory14d = smartJson.historyByBk;
    }
    if (resHh) {
      const hhJson = await resHh.json().catch(() => null);
      if (hhJson && Array.isArray(hhJson.cachedInboundOrders)) {
        window.cachedInboundOrders = hhJson.cachedInboundOrders;
        if (typeof cachedInboundOrders !== 'undefined') cachedInboundOrders = hhJson.cachedInboundOrders;
      }
    }
  } catch (e) {}
  
  window.danhSachBkDaGanGlobal = danhSachBkDaGan;
  window.lichSuGanGlobal = lichSuGanDaChot;
  window.danhSachTuyenDaGanGlobal = tuyenDaGanKhac;

  if (loaiBackup === 'PICK') {
    header.className = "modal-header py-2 bg-warning text-dark";
    title.innerHTML = `<i class="bi bi-box-seam me-1"></i>XẾP BACKUP PICK — NGÀY ${escapeHtmlOffTip(ngayXem)}`;
    renderNoiDungCaAccordion('vungBangCot1', window.dataBackupPickCot1 || [], loaiBackup, 'COT1');
    renderNoiDungCaAccordion('vungBangCot2', window.dataBackupPickCot2 || [], loaiBackup, 'COT2');
  } else {
    header.className = "modal-header py-2 bg-success text-white";
    title.innerHTML = `<i class="bi bi-motorcycle me-1"></i>XẾP BACKUP DELI — NGÀY ${escapeHtmlOffTip(ngayXem)}`;
    renderNoiDungCaAccordion('vungBangCot1', window.dataBackupDeliCot1 || [], loaiBackup, 'COT1');
    renderNoiDungCaAccordion('vungBangCot2', window.dataBackupDeliCot2 || [], loaiBackup, 'COT2');
  }
  window.dongBoThanhChonNgayModalBackup();

  capNhatGiaoDienGhepCap();

  setTimeout(() => {
    window.capNhatTrangThaiCotTrai('COT1');
    window.capNhatTrangThaiCotTrai('COT2');
    window.capNhatTrangThaiCotPhai('COT1');
    window.capNhatTrangThaiCotPhai('COT2');
  }, 100);
}

window.timNguoiDangGanhTuyen = function(routeId) {
  for (const bkId of Object.keys(window.cartGhepTuyen)) {
    const cart = window.cartGhepTuyen[bkId];
    if (cart && cart.routes) {
      const found = cart.routes.find(r => String(r.id) === String(routeId));
      if (found) return cart;
    }
  }
  return null;
};

window.timDanhSachNguoiDangGanhTuyen = function(routeId) {
  const list = [];
  for (const bkId of Object.keys(window.cartGhepTuyen)) {
    const cart = window.cartGhepTuyen[bkId];
    if (cart && cart.routes && cart.routes.some(r => String(r.id) === String(routeId))) {
      list.push(cart);
    }
  }
  return list;
};

// ================= HÀM VẼ GIAO DIỆN BẢNG TRÁI (RD OFF/ĐI LÀM) & BẢNG PHẢI (BK SẴN SÀNG) =================
function renderNoiDungCaAccordion(containerId, listOff, loaiBackup, caFilter) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const ngayXem = window.layNgayXepBackupHienTai();

  const listDiLamDeli = ridersData.filter(rd => {
    const isBK = laRiderBackupBatKy(rd);

    const isPick = (rd.tuyenPick && rd.tuyenPick.trim() !== '') || 
                   (rd.quanPick && rd.quanPick.trim() !== '') || 
                   (rd.quanDeli || '').toLowerCase().includes('pick') || 
                   (rd.ca || '').toLowerCase().includes('pick');
    // Chuẩn hóa khớp 100% với DANH SÁCH ĐI LÀM & RD OFF: Rider vừa chạy Pick vừa có Quận/Phường Deli VẪN tính là RD Deli đi làm!
    const isDeli = (rd.quanDeli && rd.quanDeli.trim() !== '' && !rd.quanDeli.toLowerCase().includes('pick')) || 
                   (rd.phuongDeli && rd.phuongDeli.trim() !== '') || 
                   (!isPick);
    const isCa = (rd.ca || '').includes(caFilter === 'COT1' ? '1' : '2');
    const sched = layLichRiderTheoNgayBk(rd, ngayXem);
    return !isBK && isDeli && isCa && !sched.includes('off');
  });

  const predefinedWards = {
    'Quận 2': ['An Khánh', 'An Lợi Đông', 'An Phú', 'Bình An', 'Bình Khánh', 'Bình Trưng Đông', 'Bình Trưng Tây', 'Cát Lái', 'Thạnh Mỹ Lợi', 'Thảo Điền', 'Thủ Thiêm'],
    'Quận 4': ['1', '2', '3', '4', '6', '8', '9', '10', '13', '14', '15', '16', '18'],
    'Quận 7': ['Bình Thuận', 'Phú Mỹ', 'Phú Thuận', 'Tân Hưng', 'Tân Kiểng', 'Tân Phong', 'Tân Phú', 'Tân Quy', 'Tân Thuận Đông', 'Tân Thuận Tây'],
    'Quận 9': ['Hiệp Phú', 'Long Bình', 'Long Phước', 'Long Thạnh Mỹ', 'Long Trường', 'Phú Hữu', 'Phước Bình', 'Phước Long A', 'Phước Long B', 'Tân Phú', 'Tăng Nhơn Phú A', 'Tăng Nhơn Phú B', 'Trường Thạnh'],
    'Bình Thạnh': ['1', '2', '3', '5', '6', '7', '11', '12', '13', '14', '15', '17', '19', '21', '22', '24', '25', '26', '27', '28']
  };

  // ================= HỆ THỐNG POPOVER CHI TIẾT NGƯỜI CHUNG PHƯỜNG ĐI LÀM (XẾP BACKUP DELI) =================
  if (!window._kv2DeliWardPopoverData) window._kv2DeliWardPopoverData = {};
  const tachTokenPhuongDeliChuan = (str) => {
    const raw = (typeof tachTokenPhuongSafe === 'function') ? tachTokenPhuongSafe(str) : [];
    const expanded = [];
    for (let i = 0; i < raw.length; i++) {
      const tok = raw[i];
      if (/^[a-z]$/.test(tok) && expanded.length > 0) {
        const prev = expanded[expanded.length - 1];
        const mPrev = prev.match(/^(.+?)\s+[a-z]$/);
        if (mPrev) {
          expanded.push(`${mPrev[1]} ${tok}`);
          continue;
        }
      }
      expanded.push(tok);
    }
    return [...new Set(expanded)];
  };

  if (typeof window.moChiTietChungPhuongDeli !== 'function') {
    window._kv2DeliWardPopPinned = false;
    window._kv2DeliWardPopActiveKey = '';
    window._kv2DeliWardPopCloseTimer = null;

    const ensureDeliWardPopoverDOM = () => {
      let pop = document.getElementById('kv2DeliWardPopover');
      if (pop) return pop;
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <div id="kv2DeliWardPopover" style="display:none; position:fixed; z-index:9999990; width:min(365px, calc(100vw - 20px)); background:#ffffff; border:1.5px solid #2563eb; border-radius:14px; box-shadow:0 16px 38px rgba(15,23,42,0.28); overflow:hidden;"
             onmouseenter="window.huyHenDongChiTietChungPhuongDeli()"
             onmouseleave="window.henDongChiTietChungPhuongDeli()"
             onclick="event.stopPropagation()"></div>`;
      document.body.appendChild(wrap.firstElementChild);
      document.addEventListener('click', (ev) => {
        const p = document.getElementById('kv2DeliWardPopover');
        if (!p || p.style.display === 'none') return;
        if (p.contains(ev.target) || (ev.target && ev.target.closest && ev.target.closest('.kv2-ward-working-badge'))) return;
        window.dongChiTietChungPhuongDeli(true);
      });
      return document.getElementById('kv2DeliWardPopover');
    };

    window.huyHenDongChiTietChungPhuongDeli = function () {
      if (window._kv2DeliWardPopCloseTimer) {
        clearTimeout(window._kv2DeliWardPopCloseTimer);
        window._kv2DeliWardPopCloseTimer = null;
      }
    };

    window.henDongChiTietChungPhuongDeli = function () {
      if (window._kv2DeliWardPopPinned) return;
      window.huyHenDongChiTietChungPhuongDeli();
      window._kv2DeliWardPopCloseTimer = setTimeout(() => {
        if (!window._kv2DeliWardPopPinned) window.dongChiTietChungPhuongDeli(false);
      }, 220);
    };

    window.dongChiTietChungPhuongDeli = function (forceUnpin = true) {
      window.huyHenDongChiTietChungPhuongDeli();
      if (forceUnpin) window._kv2DeliWardPopPinned = false;
      window._kv2DeliWardPopActiveKey = '';
      const p = document.getElementById('kv2DeliWardPopover');
      if (p) p.style.display = 'none';
    };

    window.moChiTietChungPhuongDeli = function (ev, anchorEl, popKey, isClickPin = false) {
      if (ev && isClickPin) ev.stopPropagation();
      window.huyHenDongChiTietChungPhuongDeli();
      let info = window._kv2DeliWardPopoverData && window._kv2DeliWardPopoverData[popKey];
      if (!info) return;
      // Nạp chi tiết tồn từng Rider 1 lần duy nhất khi mở Popover (giữ click chọn tuyến < 5ms!)
      if (info._needsTonHydrate && window._kv2DeliWardStatBuilders && typeof window._kv2DeliWardStatBuilders[info.caFilter] === 'function') {
        const hydrated = window._kv2DeliWardStatBuilders[info.caFilter](info.quanRaw || info.quanLabel, info.wardRaw || info.wardLabel.replace(/^P\./i, ''), info.focusRiderId || '', false);
        if (hydrated) {
          window._kv2DeliWardPopoverData[popKey] = hydrated;
          info = hydrated;
        }
      }

      const pop = ensureDeliWardPopoverDOM();
      if (isClickPin && window._kv2DeliWardPopPinned && window._kv2DeliWardPopActiveKey === popKey && pop.style.display === 'block') {
        window.dongChiTietChungPhuongDeli(true);
        return;
      }
      if (isClickPin) window._kv2DeliWardPopPinned = true;
      window._kv2DeliWardPopActiveKey = popKey;

      const workList = info.workingList || [];
      const offList = info.offList || [];
      const caLabel = info.caFilter === 'COT1' ? 'COT 1' : 'COT 2';

      const workingHtml = workList.length > 0
        ? workList.map((m, idx) => {
            const tonPill = m.tonTotal > 0
              ? `<span class="badge ${m.tonTotal >= 15 ? 'bg-danger text-white' : (m.tonTotal >= 5 ? 'bg-warning text-dark' : 'bg-success-subtle text-success border border-success-subtle')} font-monospace" style="font-size:9.5px;">📦 ${m.tonTotal}${m.tonHv > 0 ? ` • 🔥${m.tonHv}` : ''}</span>`
              : (m.isBk ? `<span class="badge ${m.bkSource === 'SAVED' ? 'bg-success' : 'bg-primary'} text-white" style="font-size:9px;">${m.bkSource === 'SAVED' ? '✅ Đã xếp BK' : '🛡️ BK đang xếp'}</span>` : '<span class="badge bg-light text-muted border font-monospace" style="font-size:9.5px;">0 đơn</span>');
            return `
              <div class="d-flex justify-content-between align-items-start gap-2 py-1 px-2 rounded-3 ${m.isBk ? 'bg-success-subtle border border-success-subtle' : (idx % 2 === 0 ? 'bg-light border border-light-subtle' : 'bg-white border border-light-subtle')}">
                <div style="min-width:0;">
                  <div class="fw-bold text-dark" style="font-size:11.5px; line-height:1.3;">
                    <span class="${m.isBk ? 'text-primary' : 'text-success'} me-1">${m.isBk ? '🛡️' : '●'}</span>${escapeHtmlOffTip(m.name)}
                    <span class="text-primary font-monospace fw-semibold ms-1" style="font-size:10px;">(${escapeHtmlOffTip(m.id)})</span>
                  </div>
                  <div class="text-muted" style="font-size:10px; line-height:1.3;">
                    ${m.isBk ? `<span class="text-success fw-semibold">${escapeHtmlOffTip(m.bkTargetLabel || 'Backup hỗ trợ phường')}</span>` : `${m.zone ? `<span class="font-monospace fw-semibold text-secondary">${escapeHtmlOffTip(m.zone)}</span> • ` : ''}${escapeHtmlOffTip(m.phuong || info.wardLabel)}`}
                  </div>
                </div>
                <div class="flex-shrink-0 text-end">${tonPill}</div>
              </div>`;
          }).join('')
        : '<div class="alert alert-danger py-2 px-2 mb-0 small fw-bold text-center" style="font-size:11px;">⚠️ Không có Rider nào chung phường đang đi làm hôm nay!</div>';

      const offHtml = offList.length > 0
        ? `
          <div class="mt-2 pt-2 border-top">
            <div class="fw-bold text-danger mb-1" style="font-size:10.5px;"><i class="bi bi-person-x-fill me-1"></i>Chung phường đang OFF hôm nay (${offList.length}):</div>
            <div class="d-flex flex-column gap-1">
              ${offList.map(m => {
                const isSelf = info.focusRiderId && String(m.id) === String(info.focusRiderId);
                const ganhList = (typeof window.timDanhSachNguoiDangGanhTuyen === 'function') ? window.timDanhSachNguoiDangGanhTuyen(m.id) : [];
                const bkTag = ganhList.length > 0
                  ? `<span class="badge bg-success ms-1" style="font-size:9px;">🛡️ BK: ${escapeHtmlOffTip(ganhList.map(x => x.bkName).join(', '))}</span>`
                  : '';
                return `
                  <div class="d-flex justify-content-between align-items-center gap-1 px-2 py-1 rounded bg-danger-subtle border border-danger-subtle" style="font-size:10.5px;">
                    <div class="text-dark">
                      <b>${escapeHtmlOffTip(m.name)}</b> <span class="font-monospace text-muted">(${escapeHtmlOffTip(m.id)})</span>
                      ${isSelf ? '<span class="badge bg-dark ms-1" style="font-size:8.5px;">Đang xem</span>' : ''}
                      ${bkTag}
                    </div>
                    <span class="badge bg-danger flex-shrink-0" style="font-size:9px;">OFF</span>
                  </div>`;
              }).join('')}
            </div>
          </div>`
        : '';

      pop.innerHTML = `
        <div class="px-3 py-2 text-white d-flex justify-content-between align-items-center gap-2" style="background:linear-gradient(135deg,#0f172a,#1d4ed8);">
          <div style="min-width:0;">
            <div class="fw-bold text-truncate" style="font-size:12px;"><i class="bi bi-people-fill text-warning me-1"></i>CHUNG PHƯỜNG: ${escapeHtmlOffTip(info.wardLabel)}</div>
            <div class="opacity-85" style="font-size:10px;">${escapeHtmlOffTip(info.quanLabel)} • ${caLabel} • <b>${info.workingFixed ?? (workList.length - (info.bkWorkingCount || 0))} cố định${(info.bkWorkingCount || 0) > 0 ? ` + ${info.bkWorkingCount} BK` : ''} = ${workList.length}/${info.total} RD</b></div>
          </div>
          <button type="button" class="btn-close btn-close-white flex-shrink-0" style="font-size:10px;" onclick="window.dongChiTietChungPhuongDeli(true)" title="Đóng"></button>
        </div>
        <div class="p-2" style="max-height:300px; overflow-y:auto;">
          <div class="fw-bold text-success mb-1 d-flex justify-content-between align-items-center" style="font-size:10.5px;">
            <span><i class="bi bi-person-check-fill me-1"></i>Đang đi làm chung phường (${workList.length}${info.bkWorkingCount > 0 ? `: ${info.workingFixed ?? (workList.length - info.bkWorkingCount)} RD + ${info.bkWorkingCount} BK` : ''}):</span>
            <span class="text-muted fw-normal" style="font-size:9.5px;">Tồn tuyến hiện tại</span>
          </div>
          <div class="d-flex flex-column gap-1">${workingHtml}</div>
          ${offHtml}
        </div>
        <div class="px-3 py-1 bg-light border-top d-flex justify-content-between align-items-center" style="font-size:10px; color:#64748b;">
          <span>${workList.length === 0 ? '🚨 Ưu tiên gán Backup ngay!' : '💡 Chỉ tính Rider cùng Ca &amp; chung Phường Deli'}</span>
          ${window._kv2DeliWardPopPinned ? '<span class="badge bg-primary-subtle text-primary">Đã ghim</span>' : '<span>Nhấn để ghim</span>'}
        </div>`;

      pop.style.display = 'block';
      if (anchorEl) {
        const rect = anchorEl.getBoundingClientRect();
        const popW = pop.offsetWidth || 355;
        const popH = pop.offsetHeight || 220;
        let left = rect.left;
        if (left + popW > window.innerWidth - 10) left = window.innerWidth - popW - 10;
        if (left < 10) left = 10;
        let top = rect.bottom + 6;
        if (top + popH > window.innerHeight - 10 && rect.top - popH - 6 > 10) {
          top = rect.top - popH - 6;
        }
        if (top < 10) top = 10;
        pop.style.left = Math.round(left) + 'px';
        pop.style.top = Math.round(top) + 'px';
      }
    };
  }

  // Danh sách toàn bộ Rider chính chạy Deli trong cùng Ca (dùng để lọc chính xác người CHUNG PHƯỜNG!)
  const tachZoneArrBk = (str) => String(str || '').split(/[,;/|\s]+/).map(s => s.trim()).filter(s => /^z\d/i.test(s));
  const allMainDeliInCa = loaiBackup === 'DELI'
    ? ridersData.filter(r => {
        if (laRiderBackupBatKy(r)) return false;
        const isPickOnly = ((r.tuyenPick && r.tuyenPick.trim() !== '') || (r.quanPick && r.quanPick.trim() !== '') || (r.quanDeli || '').toLowerCase().includes('pick') || (r.ca || '').toLowerCase().includes('pick'))
          && !((r.quanDeli && r.quanDeli.trim() !== '' && !r.quanDeli.toLowerCase().includes('pick')) || (r.phuongDeli && r.phuongDeli.trim() !== ''));
        if (isPickOnly) return false;
        return (r.ca || '').includes(caFilter === 'COT1' ? '1' : '2');
      }).map(r => ({
        rd: r,
        normQuan: chuanHoaQuanFilterBk(r.quanDeli),
        wardTokens: tachTokenPhuongDeliChuan(r.phuongDeli),
        isOff: layLichRiderTheoNgayBk(r, ngayXem).includes('off')
      }))
    : [];

  const _tonQuickCache = new Map();
  const _riderByIdLocal = new Map();
  (ridersData || []).forEach(r => _riderByIdLocal.set(String(r.id), r));

  const getTonQuickForRider = (r) => {
    const rid = String(r.id || '');
    if (_tonQuickCache.has(rid)) return _tonQuickCache.get(rid);
    const zArr = tachZoneArrBk(r.zoneDeli || r.nhom || '');
    const qp = (r.quanDeli && r.quanDeli !== '-') ? [{ quan: r.quanDeli, phuongTokens: tachTokenPhuongDeliChuan(r.phuongDeli) }] : [];
    const st = (typeof layDanhSachDonTonTheoZoneVaPhuong === 'function')
      ? layDanhSachDonTonTheoZoneVaPhuong(zArr, qp)
      : { total: 0, hv: 0 };
    const out = { tonTotal: Number(st.total || 0), tonHv: Number(st.hv || 0), zone: zArr.slice(0, 2).join(', ') };
    _tonQuickCache.set(rid, out);
    return out;
  };

  const buildSameWardDetailStat = (quanRaw, wardRaw, focusRiderId = '', skipTon = false) => {
    const normQuan = chuanHoaQuanFilterBk(quanRaw);
    const targetTokens = tachTokenPhuongDeliChuan(wardRaw);
    if (!normQuan || targetTokens.length === 0) return null;

    const matched = allMainDeliInCa.filter(item =>
      item.normQuan === normQuan && item.wardTokens.some(t => targetTokens.includes(t))
    );

    const workingList = [];
    const offList = [];
    const matchedOffIds = new Set();
    matched.forEach(item => {
      const r = item.rd;
      const tonInfo = skipTon ? { tonTotal: 0, tonHv: 0, zone: tachZoneArrBk(r.zoneDeli || r.nhom || '').slice(0, 2).join(', ') } : getTonQuickForRider(r);
      const entry = {
        id: r.id,
        name: r.name || r.id,
        phuong: r.phuongDeli ? `P.${r.phuongDeli}` : '',
        zone: tonInfo.zone,
        tonTotal: tonInfo.tonTotal,
        tonHv: tonInfo.tonHv,
        isBk: false
      };
      if (item.isOff) { offList.push(entry); matchedOffIds.add(String(r.id)); }
      else workingList.push(entry);
    });

    // CỘNG THẲNG BACKUP ĐANG XẾP (TRONG GIỎ) & ĐÃ XẾP (TRÊN SHEET HÔM NAY) VÀO QUÂN SỐ CHUNG PHƯỜNG ĐI LÀM!
    const bkAssignedMap = new Map(); // bkId -> { id, name, bkSource, bkTargetLabel }
    const checkRouteMatchesWard = (idGoc, tuyenGan, tenGoc) => {
      if (idGoc && idGoc !== 'TUYẾN TỔNG' && matchedOffIds.has(String(idGoc))) return true;
      const origRd = (idGoc && idGoc !== 'TUYẾN TỔNG') ? _riderByIdLocal.get(String(idGoc)) : null;
      if (origRd) {
        if (chuanHoaQuanFilterBk(origRd.quanDeli) === normQuan && tachTokenPhuongDeliChuan(origRd.phuongDeli).some(t => targetTokens.includes(t))) {
          return true;
        }
      }
      const tg = String(tuyenGan || '').trim();
      if (tg) {
        const mP = tg.match(/^([^(]+)\(([^)]+)\)/);
        const qPart = mP ? mP[1].trim() : tg;
        const wPart = mP ? mP[2].trim() : '';
        if (chuanHoaQuanFilterBk(qPart) === normQuan && tachTokenPhuongDeliChuan(wPart).some(t => targetTokens.includes(t))) {
          return true;
        }
      }
      return false;
    };

    // Chuẩn hóa kiểm tra Ca của 1 lượt gán BK (khớp 100% giữa chip xanh trên dòng & badge đếm chung phường):
    // - Nếu BK thế tuyến đích danh 1 Rider (idGoc != 'TUYẾN TỔNG'): theo Ca của Rider gốc!
    // - Nếu BK hỗ trợ TUYẾN TỔNG (phường): theo Ca của chính Backup đó!
    const isAssignmentBelongsToCa = (idGoc, bkId) => {
      const targetDigit = caFilter === 'COT1' ? '1' : '2';
      if (idGoc && idGoc !== 'TUYẾN TỔNG') {
        const origRd = _riderByIdLocal.get(String(idGoc));
        if (origRd && origRd.ca) return String(origRd.ca).includes(targetDigit);
      }
      const bRd = _riderByIdLocal.get(String(bkId));
      if (!bRd || !bRd.ca) return true;
      return String(bRd.ca).includes(targetDigit);
    };

    (window.lichSuGanGlobal || []).forEach(ls => {
      (ls.items || []).forEach(it => {
        if (!isAssignmentBelongsToCa(it.idGoc, ls.idBk)) return;
        if (checkRouteMatchesWard(it.idGoc, it.tuyenGan, it.tenGoc)) {
          if (!bkAssignedMap.has(String(ls.idBk))) {
            bkAssignedMap.set(String(ls.idBk), {
              id: ls.idBk,
              name: ls.tenBk || ls.idBk,
              phuong: wardRaw ? `P.${wardRaw}` : '',
              zone: '',
              tonTotal: 0,
              tonHv: 0,
              isBk: true,
              bkSource: 'SAVED',
              bkTargetLabel: it.idGoc === 'TUYẾN TỔNG' ? `BK hỗ trợ ${it.tuyenGan}` : `BK thế tuyến ${it.tenGoc || it.idGoc}`
            });
          }
        }
      });
    });

    Object.values(window.cartGhepTuyen || {}).forEach(cart => {
      if (!cart) return;
      (cart.routes || []).forEach(rt => {
        const refId = rt.type === 'WARD' ? 'TUYẾN TỔNG' : rt.id;
        if (!isAssignmentBelongsToCa(refId, cart.bkId)) return;
        if (checkRouteMatchesWard(refId, rt.route, rt.name)) {
          bkAssignedMap.set(String(cart.bkId), {
            id: cart.bkId,
            name: cart.bkName || cart.bkId,
            phuong: wardRaw ? `P.${wardRaw}` : '',
            zone: '',
            tonTotal: 0,
            tonHv: 0,
            isBk: true,
            bkSource: 'CART',
            bkTargetLabel: rt.type === 'WARD' ? `BK đang xếp vào ${rt.route}` : `BK đang xếp thế ${rt.name}`
          });
        }
      });
    });

    const bkEntries = Array.from(bkAssignedMap.values());
    if (matched.length === 0 && bkEntries.length === 0) return null;

    workingList.sort((a, b) => a.tonTotal - b.tonTotal || a.name.localeCompare(b.name, 'vi'));
    const allWorkingCombined = [...bkEntries, ...workingList];
    offList.sort((a, b) => a.name.localeCompare(b.name, 'vi'));

    return {
      quanLabel: quanRaw || normQuan,
      wardLabel: wardRaw ? (String(wardRaw).toLowerCase().startsWith('p') ? wardRaw : `P.${wardRaw}`) : '—',
      quanRaw,
      wardRaw,
      caFilter,
      focusRiderId,
      total: matched.length,
      workingFixed: workingList.length,
      working: allWorkingCombined.length,
      bkWorkingCount: bkEntries.length,
      off: offList.length,
      workingList: allWorkingCombined,
      offList
    };
  };

  if (!window._kv2DeliWardStatBuilders) window._kv2DeliWardStatBuilders = {};
  if (loaiBackup === 'DELI') {
    window._kv2DeliWardStatBuilders[caFilter] = buildSameWardDetailStat;
  }

  if (typeof window.capNhatDemChungPhuongDeliLive !== 'function') {
    window.capNhatDemChungPhuongDeliLive = function (targetCa) {
      if (window.loaiBackupHienTai !== 'DELI') return;
      const builder = window._kv2DeliWardStatBuilders && window._kv2DeliWardStatBuilders[targetCa];
      if (typeof builder !== 'function') return;
      const root = document.getElementById(targetCa === 'COT1' ? 'vungBangCot1' : 'vungBangCot2');
      if (!root) return;
      // Gom cache theo (Quận|Phường) trong cùng 1 lượt cập nhật + skipTon=true -> chạy < 2ms thay vì 2.000ms!
      const memoByWard = new Map();
      root.querySelectorAll('.kv2-ward-working-badge[data-ward-pop-key]').forEach(el => {
        const popKey = el.getAttribute('data-ward-pop-key');
        const old = window._kv2DeliWardPopoverData && window._kv2DeliWardPopoverData[popKey];
        if (!old) return;
        const qArg = old.quanRaw || old.quanLabel;
        const wArg = old.wardRaw || old.wardLabel.replace(/^P\./i, '');
        const memoKey = `${qArg}||${wArg}`;
        let baseFresh = memoByWard.get(memoKey);
        if (!baseFresh) {
          baseFresh = builder(qArg, wArg, '', true);
          if (baseFresh) memoByWard.set(memoKey, baseFresh);
        }
        if (!baseFresh) return;
        const fresh = { ...baseFresh, focusRiderId: old.focusRiderId || '', _needsTonHydrate: true };
        window._kv2DeliWardPopoverData[popKey] = fresh;
        const denom = Math.max(1, fresh.total);
        const ratio = fresh.working / denom;
        const gCls = (fresh.working === 0 || ratio <= 0.5)
          ? 'bg-danger-subtle text-danger border border-danger'
          : (ratio < 0.75 ? 'bg-warning-subtle text-dark border border-warning' : (fresh.bkWorkingCount > 0 ? 'bg-success-subtle text-success border border-success' : 'bg-info-subtle text-primary border border-info-subtle'));
        el.className = `badge ${gCls} fw-bold kv2-ward-working-badge`;
        el.innerHTML = `👥 Chung phường đi làm: ${fresh.working}/${fresh.total} RD${fresh.bkWorkingCount > 0 ? ` (+${fresh.bkWorkingCount} BK)` : ''} <i class="bi bi-chevron-down ms-1" style="font-size:8.5px;"></i>`;
      });
    };
  }

  const buildDeliMetricsBadgesHtml = (rd) => {
    if (loaiBackup !== 'DELI') return '';
    const zones = tachZoneArrBk(rd.zoneDeli || rd.nhom || '');
    const qpPairs = (rd.quanDeli && rd.quanDeli !== '-')
      ? [{ quan: rd.quanDeli, phuongTokens: tachTokenPhuongDeliChuan(rd.phuongDeli) }]
      : [];
    const tonStats = (typeof layDanhSachDonTonTheoZoneVaPhuong === 'function')
      ? layDanhSachDonTonTheoZoneVaPhuong(zones, qpPairs)
      : { total: 0, hv: 0 };
    const tonTotal = Number(tonStats.total || 0);
    const tonHv = Number(tonStats.hv || 0);
    const tonBadgeCls = tonTotal >= 15
      ? 'bg-danger text-white'
      : (tonTotal >= 5 ? 'bg-warning text-dark border border-warning-subtle' : (tonTotal > 0 ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-light text-muted border'));
    const hvBadgeHtml = tonHv > 0
      ? `<span class="badge bg-danger-subtle text-danger border border-danger fw-bold" style="font-size:10px;" title="Số đơn High Value đang tồn tuyến">🔥 ${tonHv} HV</span>`
      : '';

    const wStat = buildSameWardDetailStat(rd.quanDeli, rd.phuongDeli, rd.id);
    let wardBadgeHtml = '';
    if (wStat && (wStat.total > 0 || wStat.bkWorkingCount > 0)) {
      const popKey = `rd_${caFilter}_${rd.id}`;
      window._kv2DeliWardPopoverData[popKey] = wStat;
      const ratio = wStat.working / Math.max(1, wStat.total);
      const gCls = (wStat.working === 0 || ratio <= 0.5)
        ? 'bg-danger-subtle text-danger border border-danger'
        : (ratio < 0.75 ? 'bg-warning-subtle text-dark border border-warning' : (wStat.bkWorkingCount > 0 ? 'bg-success-subtle text-success border border-success' : 'bg-info-subtle text-primary border border-info-subtle'));
      const safeKey = popKey.replace(/'/g, "\\'");
      wardBadgeHtml = `<span class="badge ${gCls} fw-bold kv2-ward-working-badge" data-ward-pop-key="${escapeHtmlOffTip(popKey)}" style="font-size:10px; cursor:pointer;"
        onmouseenter="window.moChiTietChungPhuongDeli(event, this, '${safeKey}', false)"
        onmouseleave="window.henDongChiTietChungPhuongDeli()"
        onclick="window.moChiTietChungPhuongDeli(event, this, '${safeKey}', true)">
        👥 Chung phường đi làm: ${wStat.working}/${wStat.total} RD${wStat.bkWorkingCount > 0 ? ` (+${wStat.bkWorkingCount} BK)` : ''} <i class="bi bi-chevron-down ms-1" style="font-size:8.5px;"></i>
      </span>`;
    }
    const zoneTag = zones.length > 0
      ? `<span class="badge bg-light text-secondary border font-monospace" style="font-size:9.5px;">${escapeHtmlOffTip(zones.slice(0, 2).join(', '))}${zones.length > 2 ? '+' : ''}</span>`
      : '';

    return `<div class="d-flex flex-wrap align-items-center gap-1 mt-1">
      <span class="badge ${tonBadgeCls} fw-bold" style="font-size:10px;" title="Số đơn còn tồn chưa quét của tuyến này">📦 Tồn: ${tonTotal} đơn</span>
      ${hvBadgeHtml}
      ${wardBadgeHtml}
      ${zoneTag}
    </div>`;
  };

  const buildWardMetricsBadgesHtml = (quanName, wardName) => {
    if (loaiBackup !== 'DELI') return '';
    const wTokens = tachTokenPhuongDeliChuan(wardName);
    const tonStats = (typeof layDanhSachDonTonTheoZoneVaPhuong === 'function')
      ? layDanhSachDonTonTheoZoneVaPhuong([], [{ quan: quanName, phuongTokens: wTokens }])
      : { total: 0, hv: 0 };
    const tonTotal = Number(tonStats.total || 0);
    const tonHv = Number(tonStats.hv || 0);
    const wStat = buildSameWardDetailStat(quanName, wardName, '');
    const tonCls = tonTotal >= 15 ? 'bg-danger text-white' : (tonTotal > 0 ? 'bg-warning-subtle text-dark border border-warning' : 'bg-light text-muted border');
    let wardBadgeHtml = '';
    if (wStat && (wStat.total > 0 || wStat.bkWorkingCount > 0)) {
      const popKey = `wd_${caFilter}_${chuanHoaQuanFilterBk(quanName)}_${wTokens.join('_')}`;
      window._kv2DeliWardPopoverData[popKey] = wStat;
      const ratio = wStat.working / Math.max(1, wStat.total);
      const gCls = (wStat.working === 0 || ratio <= 0.5)
        ? 'bg-danger-subtle text-danger border border-danger'
        : (ratio < 0.75 ? 'bg-warning-subtle text-dark border border-warning' : (wStat.bkWorkingCount > 0 ? 'bg-success-subtle text-success border border-success' : 'bg-info-subtle text-primary border border-info-subtle'));
      const safeKey = popKey.replace(/'/g, "\\'");
      wardBadgeHtml = `<span class="badge ${gCls} fw-bold kv2-ward-working-badge" data-ward-pop-key="${escapeHtmlOffTip(popKey)}" style="font-size:10px; cursor:pointer;"
        onmouseenter="window.moChiTietChungPhuongDeli(event, this, '${safeKey}', false)"
        onmouseleave="window.henDongChiTietChungPhuongDeli()"
        onclick="window.moChiTietChungPhuongDeli(event, this, '${safeKey}', true)">
        👥 Chung phường đi làm: ${wStat.working}/${wStat.total} RD${wStat.bkWorkingCount > 0 ? ` (+${wStat.bkWorkingCount} BK)` : ''} <i class="bi bi-chevron-down ms-1" style="font-size:8.5px;"></i>
      </span>`;
    }
    return `<div class="d-flex flex-wrap gap-1 mt-1">
      <span class="badge ${tonCls} fw-bold" style="font-size:10px;">📦 Tồn: ${tonTotal} đơn${tonHv > 0 ? ` • 🔥 ${tonHv} HV` : ''}</span>
      ${wardBadgeHtml}
    </div>`;
  };

  const listBkDiLam = ridersData.filter(rd => {
    const isBK = laRiderBackupBatKy(rd);

    const isCa = rd.ca.includes(caFilter === 'COT1' ? '1' : '2');
    const sched = layLichRiderTheoNgayBk(rd, ngayXem);
    if (!isCa || sched.includes('off')) return false;
    if (loaiBackup === 'DELI' && !isBK) return false; 
    return true; 
  });

    const curLeftQuan = window.activeLeftQuanFilter?.[caFilter] || 'ALL';
  const leftQuanButtonsHtml = `
    <div id="wrapQuanFilterLeft_${caFilter}" class="w-100 d-flex flex-wrap gap-1 mt-1">
      ${[
        { key: 'ALL', code: 'ALL', label: 'Tất cả' },
        { key: 'Quận 2', code: 'Q2', label: 'Q2' },
        { key: 'Quận 4', code: 'Q4', label: 'Q4' },
        { key: 'Quận 7', code: 'Q7', label: 'Q7' },
        { key: 'Quận 9', code: 'Q9', label: 'Q9' },
        { key: 'Bình Thạnh', code: 'BT', label: 'Bình Thạnh' }
      ].map(qItem => {
        const isActive = curLeftQuan === qItem.key;
        const btnCls = isActive ? 'btn-danger text-white' : 'btn-outline-danger bg-white';
        return `<button type="button" class="btn btn-xs ${btnCls} py-0 px-2 fw-bold btn-quan-left-${caFilter}" data-quan-key="${qItem.key}" style="font-size:11px;" onclick="window.chonQuanFilterLeft('${qItem.key}', '${caFilter}')">${qItem.label} (<span id="cntQuanLeft_${caFilter}_${qItem.code}">0</span>)</button>`;
      }).join('')}
    </div>`;

  let htmlOff = `
    <div class="col-12 col-lg-7">
      <div class="card border-0 shadow-sm border-danger h-100 d-flex flex-column" style="max-height: 68vh;">
        <div class="card-header bg-danger-subtle text-danger py-2 fw-bold d-flex flex-wrap justify-content-between align-items-center gap-2 flex-shrink-0" style="font-size:12px; position:sticky; top:0; z-index:15;">
          <span class="text-nowrap">🔴 ${loaiBackup === 'DELI' ? 'RIDER CẦN BACKUP' : 'RIDER PICK CẦN BACKUP (CHỌN TRÁI HOẶC PHẢI TRƯỚC ĐỀU ĐƯỢC)'}</span>`;

  if (loaiBackup === 'DELI') {
    htmlOff += `
          <div class="btn-group btn-group-sm shadow-sm" role="group">
            <input type="radio" class="btn-check" name="btnradio_${caFilter}" id="btnOff_${caFilter}" checked onchange="toggleLeftList('OFF', '${caFilter}')">
            <label class="btn btn-outline-danger py-0 px-2 fw-bold" for="btnOff_${caFilter}" style="font-size:11px;">RD OFF</label>
            <input type="radio" class="btn-check" name="btnradio_${caFilter}" id="btnWork_${caFilter}" onchange="toggleLeftList('WORK', '${caFilter}')">
            <label class="btn btn-outline-primary py-0 px-2 fw-bold" for="btnWork_${caFilter}" style="font-size:11px;">RD ĐI LÀM</label>
            <input type="radio" class="btn-check" name="btnradio_${caFilter}" id="btnWard_${caFilter}" onchange="toggleLeftList('WARD', '${caFilter}')">
            <label class="btn btn-outline-secondary py-0 px-2 fw-bold" for="btnWard_${caFilter}" style="font-size:11px;">QUẬN/PHƯỜNG</label>
          </div>
          ${leftQuanButtonsHtml}
          <div class="w-100 mt-1">
             <input type="text" id="searchLeft_${caFilter}" class="form-control form-control-sm border-danger shadow-sm" placeholder="🔍 Tìm tên, ID, tuyến..." oninput="filterLeftList(this.value, '${caFilter}')" style="font-size:11px; height:26px;">
          </div>`;
  } else {
    htmlOff += `
          ${leftQuanButtonsHtml}
          <div class="w-100 mt-1">
             <input type="text" id="searchLeft_${caFilter}" class="form-control form-control-sm border-danger shadow-sm" placeholder="🔍 Tìm tên, ID, tuyến Pick..." oninput="filterLeftList(this.value, '${caFilter}')" style="font-size:11px; height:26px;">
          </div>`;
  }

  htmlOff += `
        </div>
        <div class="table-responsive flex-grow-1" style="overflow-y:auto; min-height:220px;">
          <table class="table table-hover align-middle mb-0" style="font-size:12px;">
            <tbody id="tbody_${caFilter}_LEFT">`;

  if (listOff.length === 0) {
    htmlOff += `<tr class="tr-left-OFF-${caFilter} search-row"><td class="text-center py-3 text-muted">Không có người OFF</td></tr>`;
  } else {
    listOff.forEach(rd => {
      const labelHienThi = loaiBackup === 'DELI' ? `${rd.quanDeli} (P.${rd.phuongDeli || '-'})` : `${rd.quanPick || 'Chưa phân Quận'} - ${rd.tuyenPick || 'Chưa phân Tuyến'}`;
      const quanKey = chuanHoaQuanFilterBk(loaiBackup === 'DELI' ? rd.quanDeli : (rd.quanPick || rd.quanDeli));
      const safeName = (rd.name || '').replace(/'/g, "\\'");
      const routeChuan = loaiBackup === 'DELI' ? labelHienThi : (rd.tuyenPick || 'Chưa phân Tuyến');
      const safeRoute = routeChuan.replace(/'/g, "\\'");
      const searchTxt = `${rd.name} ${rd.id} ${labelHienThi}`.toLowerCase();
      const isLocked = window.danhSachTuyenDaGanGlobal.includes(rd.id);
      // Riêng Xếp BK DELI: KHÔNG ẩn tuyến đã xếp BK để FTE luôn thấy rõ tên BK đang gánh!
      const lockedClass = isLocked ? (loaiBackup === 'DELI' ? 'locked-route kv2-deli-assigned-saved' : 'locked-route d-none') : '';

      htmlOff += `
        <tr id="tr_left_${rd.id}" class="tr-left-OFF-${caFilter} search-row ${lockedClass}" data-quan="${quanKey}" data-search="${searchTxt}" style="cursor:pointer;" onclick="chonRiderGhep('${rd.id}', '${safeName}', '${safeRoute}', 'OFF', '${caFilter}')">
          <td class="px-2 py-2 border-bottom">
            <div class="d-flex justify-content-between align-items-center">
              <div>
                <div class="fw-bold text-danger">${rd.name} <span class="text-muted font-monospace fw-normal ms-1">(${rd.id})</span></div>
                <div class="small text-danger opacity-75 fw-semibold"><i class="bi bi-geo-alt-fill me-1"></i>${labelHienThi}</div>
                ${buildDeliMetricsBadgesHtml(rd)}
                <div class="assigned-to-label mt-1"></div>
              </div>
              <i class="bi bi-square text-muted fs-5 check-icon-left"></i>
            </div>
          </td>
        </tr>`;
    });
  }

  if (loaiBackup === 'DELI') {
    listDiLamDeli.forEach(rd => {
      const labelDeli = `${rd.quanDeli} (P.${rd.phuongDeli || '-'})`;
      const quanKey = chuanHoaQuanFilterBk(rd.quanDeli);
      const safeName = (rd.name || '').replace(/'/g, "\\'");
      const safeRoute = (labelDeli || '').replace(/'/g, "\\'");
      const searchTxt = `${rd.name} ${rd.id} ${labelDeli}`.toLowerCase();
      const lockedClass = 'd-none';

      htmlOff += `
        <tr id="tr_left_${rd.id}" class="tr-left-WORK-${caFilter} search-row ${lockedClass}" data-quan="${quanKey}" data-search="${searchTxt}" style="cursor:pointer;" onclick="chonRiderGhep('${rd.id}', '${safeName}', '${safeRoute}', 'WORK', '${caFilter}')">
          <td class="px-2 py-2 border-bottom">
            <div class="d-flex justify-content-between align-items-center">
              <div>
                <div class="fw-bold text-primary">${rd.name} <span class="text-muted font-monospace fw-normal ms-1">(${rd.id})</span></div>
                <div class="small text-primary opacity-75 fw-semibold"><i class="bi bi-geo-alt-fill me-1"></i>${labelDeli}</div>
                ${buildDeliMetricsBadgesHtml(rd)}
                <div class="assigned-to-label mt-1"></div>
              </div>
              <i class="bi bi-square text-muted fs-5 check-icon-left"></i>
            </div>
          </td>
        </tr>`;
    });


    Object.keys(predefinedWards).forEach(quanName => {
      const wards = predefinedWards[quanName];
      let quanCode = 'TD';
      if (quanName === 'Phú Nhuận') quanCode = 'PN';
      else if (quanName === 'Tân Bình') quanCode = 'TB';
      else if (quanName === 'Quận 2') quanCode = 'Q2';
      else if (quanName === 'Quận 4') quanCode = 'Q4';
      else if (quanName === 'Quận 7') quanCode = 'Q7';
      else if (quanName === 'Quận 9') quanCode = 'Q9';
      else if (quanName === 'Bình Thạnh') quanCode = 'BT';
      const targetClass = `collapse-ward-${quanCode}-${caFilter}`;

      htmlOff += `
        <tr class="tr-left-WARD-${caFilter} bg-white border-bottom d-none" data-bs-toggle="collapse" data-bs-target=".${targetClass}" style="cursor:pointer;">
          <td class="px-2 py-2">
            <div class="fw-bold text-dark d-flex justify-content-between align-items-center" style="font-size:12px;">
              <span><i class="bi bi-map-fill text-secondary me-2"></i> ${quanName.toUpperCase()} (${wards.length} phường)</span> 
              <i class="bi bi-chevron-expand text-muted"></i>
            </div>
          </td>
        </tr>`;

      wards.forEach((ward, idx) => {
        const wardFormat = quanName === 'Thủ Đức' ? ward : `${ward}`;
        const wardLabel = `${quanName} (P.${wardFormat})`;
        const idWard = `ward_${quanCode}_${caFilter}_${idx}`;
        const searchTxt = wardLabel.toLowerCase();
        
        htmlOff += `
          <tr id="tr_left_${idWard}" class="tr-left-WARD-${caFilter} collapse ${targetClass} search-row d-none" data-search="${searchTxt}" style="cursor:pointer;" onclick="chonRiderGhep('${idWard}', 'TUYẾN TỔNG', '${wardLabel}', 'WARD', '${caFilter}')">
            <td class="px-3 py-2 border-bottom bg-light">
              <div class="d-flex justify-content-between align-items-center">
                <div>
                  <div class="fw-bold text-secondary"><i class="bi bi-pin-map-fill me-1"></i>${wardLabel}</div>
                  ${buildWardMetricsBadgesHtml(quanName, wardFormat)}
                  <div class="assigned-to-label mt-1"></div>
                </div>
                <i class="bi bi-square text-muted fs-5 check-icon-left"></i>
              </div>
            </td>
          </tr>`;
      });
    });
  }
  htmlOff += `</tbody></table></div></div></div>`;

      // Gom nhóm BK động theo Quận Deli (riêng Quận Deli = BK thì gom theo cột NOTE)
  const bkGroupsMap = {};
  listBkDiLam.forEach(rd => {
    const g = layNhomBackupRider(rd);
    if (!bkGroupsMap[g.key]) bkGroupsMap[g.key] = { ...g, count: 0 };
    bkGroupsMap[g.key].count++;
  });
  const bkGroupsList = Object.values(bkGroupsMap).sort((a, b) => {
    if (a.isQuanBK !== b.isQuanBK) return a.isQuanBK ? -1 : 1;
    return a.label.localeCompare(b.label, 'vi');
  });

  let curBkGroup = window.activeBkGroupFilter?.[caFilter] || 'ALL';
  if (curBkGroup !== 'ALL' && !bkGroupsMap[curBkGroup]) {
    curBkGroup = 'ALL';
    window.activeBkGroupFilter[caFilter] = 'ALL';
  }

  const bkFilterBtnsHtml = bkGroupsList.map((g, gIdx) => {
    const safeKey = g.key.replace(/'/g, "\\'");
    const outlineCls = g.isQuanBK ? 'btn-outline-dark' : 'btn-outline-danger';
    return `
      <input type="radio" class="btn-check" name="bkGrp_${caFilter}" id="btnBkGrp_${gIdx}_${caFilter}" ${curBkGroup === g.key ? 'checked' : ''} onchange="window.toggleRightBkGroup('${safeKey}', '${caFilter}')">
      <label class="btn ${outlineCls} py-0 px-2 fw-bold" for="btnBkGrp_${gIdx}_${caFilter}" style="font-size:11px;">${escapeHtmlOffTip(g.label)} (${g.count})</label>`;
  }).join('');

  window._kv2BkListByCa = window._kv2BkListByCa || {};
  window._kv2BkListByCa[caFilter] = listBkDiLam;

  let htmlBk = `
      <div class="col-12 col-lg-5 kv2-bk-right-col">
        <div class="card border-0 shadow-sm border-success h-100 d-flex flex-column" style="max-height: 68vh;">
          <div class="card-header bg-success-subtle text-success py-2 fw-bold d-flex flex-wrap align-items-center gap-2 flex-shrink-0" style="font-size:12px; min-height: 54px; position:sticky; top:0; z-index:15;">
            <span class="text-nowrap">🟢 ${loaiBackup === 'DELI' ? 'BACKUP SẴN SÀNG' : 'TẤT CẢ RIDER (ĐỂ GÁNH PICK)'}</span>
            ${loaiBackup === 'DELI' ? `<button type="button" class="btn btn-xs btn-primary fw-bold py-0 px-2 shadow-sm" style="font-size:11px;" onclick="window.tuDongGoiYBackupThongMinh('${caFilter}')" title="Tự động ghép gợi ý Backup quen tuyến 14 ngày / cùng Quận / đang rảnh vào giỏ để duyệt">✨ Tự gợi ý BK</button>` : ''}
            <span class="badge bg-success ms-auto" id="countBkReady_${caFilter}">Khả dụng: ${listBkDiLam.length}</span>
            <div id="vungExitIsolation_${caFilter}"></div>
            ${loaiBackup === 'DELI' ? `
              <div class="w-100 d-flex flex-wrap gap-1 mt-1">
                <div class="btn-group btn-group-sm flex-wrap w-100 shadow-sm" role="group">
                  <input type="radio" class="btn-check" name="bkGrp_${caFilter}" id="btnBkAll_${caFilter}" ${curBkGroup === 'ALL' ? 'checked' : ''} onchange="window.toggleRightBkGroup('ALL', '${caFilter}')">
                  <label class="btn btn-outline-success py-0 px-2 fw-bold" for="btnBkAll_${caFilter}" style="font-size:11px;">Tất cả (${listBkDiLam.length})</label>
                  ${bkFilterBtnsHtml}
                </div>
              </div>` : ''}
            <div class="w-100 mt-1">
               <input type="text" id="searchRight_${caFilter}" class="form-control form-control-sm border-success shadow-sm" placeholder="🔍 Tìm ID, Tên, Note người đi gánh..." oninput="filterRightList(this.value, '${caFilter}')" style="font-size:11px; height:26px;">
            </div>
          </div>
          <div id="bkTop3QuickBar_${caFilter}" class="px-2 py-1 border-bottom bg-primary-subtle d-none flex-shrink-0" style="font-size:11.5px;"></div>
          <div class="table-responsive flex-grow-1" style="overflow-y:auto; min-height:220px;">
            <table class="table table-hover align-middle mb-0" style="font-size:12px;">
              <tbody id="tbody_${caFilter}_BK">`;

  if (listBkDiLam.length === 0) {
    htmlBk += `<tr><td class="text-center py-3 text-muted">Không có người khả dụng!</td></tr>`;
  } else {
    listBkDiLam.forEach(rd => {
      const safeName = (rd.name || '').replace(/'/g, "\\'");
      const bkGrp = layNhomBackupRider(rd);
      const bkGroupKey = bkGrp.key;
      const roleBadge = bkGrp.isQuanBK
        ? `<span class="badge bg-success ms-1">${escapeHtmlOffTip(bkGrp.shortBadge)}</span>`
        : `<span class="badge bg-warning text-dark border border-warning-subtle ms-1">${escapeHtmlOffTip(bkGrp.shortBadge)}</span>`;
      const noteExtraBadge = (!bkGrp.isQuanBK && bkGrp.note)
        ? `<span class="badge bg-secondary-subtle text-dark border ms-1" style="font-size:10px;">${escapeHtmlOffTip(bkGrp.note)}</span>`
        : '';
      const tuyenHienTai = loaiBackup === 'DELI'
        ? (bkGrp.isQuanBK ? `BK${bkGrp.note ? ' - ' + bkGrp.note : ''}` : `${rd.quanDeli} (${rd.phuongDeli || 'BACKUP OFF'})`)
        : `${rd.quanPick || ''} ${rd.tuyenPick ? '(' + rd.tuyenPick + ')' : ''}`;
      const searchTxt = `${rd.name} ${rd.id} ${tuyenHienTai} ${bkGrp.label} ${bkGrp.note}`.toLowerCase();

      htmlBk += `
        <tr id="tr_bk_${rd.id}" class="tr-bk-item" data-bk-group="${escapeHtmlOffTip(bkGroupKey)}" data-search="${escapeHtmlOffTip(searchTxt)}" style="cursor:pointer;" onclick="chonRiderGhep('${rd.id}', '${safeName}', '', 'BK', '${caFilter}')">
          <td class="px-2 py-2 border-bottom">
            <div class="d-flex justify-content-between align-items-center">
              <div>
                <div class="fw-bold ${bkGrp.isQuanBK ? 'text-success' : 'text-danger'}">${rd.name} ${roleBadge}${noteExtraBadge} <span class="bk-route-count-badge"></span></div>
                <div class="small text-muted font-monospace">${rd.id} - <span class="text-dark fw-semibold">${escapeHtmlOffTip(tuyenHienTai || '')}</span></div>
                <div class="bk-smart-score-tags mt-1"></div>
                <div class="bk-assigned-routes-detail small mt-1"></div>
              </div>
              <i class="bi bi-circle text-muted fs-5 check-icon-bk"></i>
            </div>
          </td>
        </tr>`;
    });
  }

  htmlBk += `</tbody></table></div></div></div>`;
  container.innerHTML = htmlOff + htmlBk;

}

window.toggleRightBkGroup = function(groupType, caFilter) {
  window.activeBkGroupFilter = window.activeBkGroupFilter || { COT1: 'ALL', COT2: 'ALL' };
  window.activeBkGroupFilter[caFilter] = groupType;
  window.capNhatTrangThaiCotPhai(caFilter);
};

function chuanHoaTimKiemKhongDauBk(str) {
  return String(str || '')
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

window.filterRightList = function(val, caFilter) {
  const kwRaw = (val || '').normalize('NFC').toLowerCase().trim();
  const kwNoAcc = chuanHoaTimKiemKhongDauBk(val);
  const activeGrp = window.activeBkGroupFilter?.[caFilter] || 'ALL';
  const hasPendingLeft = Boolean(window.pendingLeftRoutes && window.pendingLeftRoutes.length > 0);
  document.querySelectorAll(`#tbody_${caFilter}_BK .tr-bk-item`).forEach(tr => {
    const rdId = tr.id.replace('tr_bk_', '');
    const isDangChon = String(rdId) === String(window.activeBkId);
    if (window.isIsolationMode && !isDangChon) return;

    const trGrp = tr.getAttribute('data-bk-group') || 'CHUNG';
    if (window.loaiBackupHienTai === 'DELI' && activeGrp !== 'ALL' && trGrp !== activeGrp && !isDangChon) {
      tr.classList.add('d-none');
      return;
    }

    const cartObj = window.cartGhepTuyen[rdId];
    const inCart = Boolean(cartObj && cartObj.routes && cartObj.routes.length > 0);
    if (window.loaiBackupHienTai === 'DELI' && !isDangChon && inCart && !hasPendingLeft && kwRaw === '') {
      tr.classList.add('d-none');
      return;
    }

    const txtRaw = (tr.getAttribute('data-search') || '').normalize('NFC').toLowerCase();
    const matchKw = kwRaw === '' || txtRaw.includes(kwRaw) || (kwNoAcc !== '' && chuanHoaTimKiemKhongDauBk(txtRaw).includes(kwNoAcc));
    if (matchKw) tr.classList.remove('d-none');
    else tr.classList.add('d-none');
  });
};



window.chonQuanFilterLeft = function(quanKey, ca) {
  window.activeLeftQuanFilter = window.activeLeftQuanFilter || { COT1: 'ALL', COT2: 'ALL' };
  window.activeLeftQuanFilter[ca] = quanKey;
  document.querySelectorAll(`.btn-quan-left-${ca}`).forEach(btn => {
    const isAct = btn.getAttribute('data-quan-key') === quanKey;
    btn.className = `btn btn-xs py-0 px-2 fw-bold btn-quan-left-${ca} ${isAct ? 'btn-danger text-white' : 'btn-outline-danger bg-white'}`;
  });
  window.apDungBoLocCotTrai(ca);
};

window.apDungBoLocCotTrai = function(ca) {
  let activeType = 'OFF';
  if (window.loaiBackupHienTai !== 'PICK') {
    if (document.getElementById(`btnWork_${ca}`)?.checked) activeType = 'WORK';
    else if (document.getElementById(`btnWard_${ca}`)?.checked) activeType = 'WARD';
  }

  document.querySelectorAll(`.tr-left-OFF-${ca}, .tr-left-WORK-${ca}, .tr-left-WARD-${ca}`).forEach(el => {
    el.classList.add('d-none');
  });

  const wrapQuan = document.getElementById(`wrapQuanFilterLeft_${ca}`);
  if (wrapQuan) {
    wrapQuan.classList.toggle('d-none', activeType === 'WARD');
  }

  const kwRaw = (document.getElementById(`searchLeft_${ca}`)?.value || '').normalize('NFC').toLowerCase().trim();
  const kwNoAcc = chuanHoaTimKiemKhongDauBk(kwRaw);
  const selectedQuan = window.activeLeftQuanFilter?.[ca] || 'ALL';

  if (activeType === 'WARD') {
    const isDeliMode = window.loaiBackupHienTai === 'DELI';
    const wardSelector = isDeliMode ? `.tr-left-WARD-${ca}:not(.temp-hidden)` : `.tr-left-WARD-${ca}:not(.locked-route):not(.temp-hidden)`;
    if (kwRaw === '') {
      document.querySelectorAll(wardSelector).forEach(tr => {
        tr.classList.remove('d-none');
        // GIỮ NGUYÊN trạng thái mở (.show) của nhóm Quận/Phường khi đang xếp BK (KHÔNG tự đóng lại!)
      });
    } else {
      document.querySelectorAll(wardSelector).forEach(tr => {
        if (tr.hasAttribute('data-bs-toggle')) { tr.classList.add('d-none'); return; }
        const txt = (tr.getAttribute('data-search') || '').normalize('NFC').toLowerCase();
        if (txt.includes(kwRaw) || (kwNoAcc !== '' && chuanHoaTimKiemKhongDauBk(txt).includes(kwNoAcc))) { tr.classList.remove('d-none'); tr.classList.add('show'); }
        else tr.classList.add('d-none');
      });
    }
    return;
  }

  const counts = { ALL: 0, 'Quận 2': 0, 'Quận 4': 0, 'Quận 7': 0, 'Quận 9': 0, 'Bình Thạnh': 0 };
  const isDeliKeepVisible = window.loaiBackupHienTai === 'DELI';
  const rows = document.querySelectorAll(isDeliKeepVisible ? `.tr-left-${activeType}-${ca}:not(.temp-hidden)` : `.tr-left-${activeType}-${ca}:not(.locked-route):not(.temp-hidden)`);
  rows.forEach(tr => {
    const isRealRider = tr.id && tr.id.startsWith('tr_left_');
    const qRow = tr.getAttribute('data-quan') || '';
    const matchFteScope = (typeof window.kv2FteDistrictScope?.matchesDistrict === 'function')
      ? window.kv2FteDistrictScope.matchesDistrict(qRow)
      : true;
    if (isRealRider && matchFteScope) {
      counts.ALL++;
      if (counts[qRow] !== undefined) counts[qRow]++;
    }

    const matchQuan = !isRealRider ? (selectedQuan === 'ALL' && kwRaw === '') : (matchFteScope && (selectedQuan === 'ALL' || qRow === selectedQuan));
    const txt = (tr.getAttribute('data-search') || '').normalize('NFC').toLowerCase();
    const matchKw = kwRaw === '' || txt.includes(kwRaw) || (kwNoAcc !== '' && chuanHoaTimKiemKhongDauBk(txt).includes(kwNoAcc));

    if (matchQuan && matchKw) tr.classList.remove('d-none');
    else tr.classList.add('d-none');
  });

  const mapCode = { ALL: 'ALL', 'Quận 2': 'Q2', 'Quận 4': 'Q4', 'Quận 7': 'Q7', 'Quận 9': 'Q9', 'Bình Thạnh': 'BT' };
  Object.keys(mapCode).forEach(k => {
    const elCnt = document.getElementById(`cntQuanLeft_${ca}_${mapCode[k]}`);
    if (elCnt) elCnt.innerText = counts[k] || 0;
  });
};

window.toggleLeftList = function(type, ca) {
  const searchInput = document.getElementById(`searchLeft_${ca}`);
  if (searchInput) searchInput.value = '';
  window.apDungBoLocCotTrai(ca);
};

window.filterLeftList = function(val, ca) {
  window.apDungBoLocCotTrai(ca);
};


// ================= HÀM CHỌN GHÉP TUYẾN (HỖ TRỢ NHIỀU BK CÙNG GÁNH RD ĐI LÀM / PHƯỜNG) =================
function chonRiderGhep(id, name, route, type, caFilter) {
  if (type === 'BK') {
    if (window.isIsolationMode && String(id) !== String(window.activeBkId)) return;

    if (window.pendingLeftRoutes && window.pendingLeftRoutes.length > 0) {
      const pairedRoutes = window.pendingLeftRoutes.map(pRoute => ({
        id: pRoute.id, name: pRoute.name, route: pRoute.route, type: pRoute.type
      }));
      if (typeof window.laCheDoLuuLienBk === 'function' && window.laCheDoLuuLienBk()) {
        window.pendingLeftRoutes = [];
        window.activeBkId = null;
        window.luuNhanhMotLuotGhepBk(id, name, pairedRoutes);
        return;
      }
      if (!window.cartGhepTuyen[id]) {
        window.cartGhepTuyen[id] = { bkId: id, bkName: name, routes: [] };
      }
      pairedRoutes.forEach(pRoute => {
        const exists = window.cartGhepTuyen[id].routes.some(r => String(r.id) === String(pRoute.id));
        if (!exists) {
          window.cartGhepTuyen[id].routes.push(pRoute);
        }
      });
      window.pendingLeftRoutes = []; 
      window.activeBkId = null;     
    } else {
      const hasHistory = window.lichSuGanGlobal && window.lichSuGanGlobal.find(l => String(l.idBk) === String(id));
      if (hasHistory && !window.cartGhepTuyen[id]) {
        window.suaLichSuGhepTuyen(id);
        return;
      }
      if (String(window.activeBkId) === String(id) && !window.isIsolationMode) {
        window.activeBkId = null;
      } else {
        window.activeBkId = id; 
        if (!window.cartGhepTuyen[id]) window.cartGhepTuyen[id] = { bkId: id, bkName: name, routes: [] };
      }
    }
  } else {
    const isMultiAssignAllowed = (type === 'WORK' || type === 'WARD');

    if (isMultiAssignAllowed) {
      if (window.activeBkId) {
        if (!window.cartGhepTuyen[window.activeBkId]) {
          window.cartGhepTuyen[window.activeBkId] = { bkId: window.activeBkId, bkName: '', routes: [] };
        }
        const activeCart = window.cartGhepTuyen[window.activeBkId];
        const idxInActive = activeCart.routes.findIndex(r => String(r.id) === String(id));

        if (idxInActive > -1) {
          activeCart.routes.splice(idxInActive, 1);
          if (activeCart.routes.length === 0 && !window.isIsolationMode) {
            delete window.cartGhepTuyen[window.activeBkId];
          }
        } else {
          activeCart.routes.push({ id, name, route, type });
          const btnThucHien = document.getElementById('btnThucHienGhep');
          if (btnThucHien) {
            btnThucHien.classList.add('bg-success', 'border-success', 'text-white');
            setTimeout(() => btnThucHien.classList.remove('bg-success', 'border-success', 'text-white'), 300);
          }
        }
      } else {
        const pIdx = window.pendingLeftRoutes.findIndex(r => String(r.id) === String(id));
        if (pIdx > -1) {
          window.pendingLeftRoutes.splice(pIdx, 1);
        } else {
          window.pendingLeftRoutes.push({ id, name, route, type, caFilter });
        }
      }
    } else {
      const assignedCart = window.timNguoiDangGanhTuyen(id);
      if (assignedCart) {
        const idx = assignedCart.routes.findIndex(r => String(r.id) === String(id));
        if (idx > -1) assignedCart.routes.splice(idx, 1);
        if (assignedCart.routes.length === 0 && String(window.activeBkId) !== String(assignedCart.bkId) && !window.isIsolationMode) {
          delete window.cartGhepTuyen[assignedCart.bkId];
        }
      } else {
        if (window.activeBkId) {
          if (!window.cartGhepTuyen[window.activeBkId]) {
            window.cartGhepTuyen[window.activeBkId] = { bkId: window.activeBkId, bkName: '', routes: [] };
          }
          window.cartGhepTuyen[window.activeBkId].routes.push({ id, name, route, type });
          const btnThucHien = document.getElementById('btnThucHienGhep');
          if (btnThucHien) {
            btnThucHien.classList.add('bg-success', 'border-success', 'text-white');
            setTimeout(() => btnThucHien.classList.remove('bg-success', 'border-success', 'text-white'), 300);
          }
        } else {
          const pIdx = window.pendingLeftRoutes.findIndex(r => String(r.id) === String(id));
          if (pIdx > -1) window.pendingLeftRoutes.splice(pIdx, 1);
          else window.pendingLeftRoutes.push({ id, name, route, type, caFilter });
        }
      }
    }
  }
  
  luuSessionGioGanNgam();

  // Tối ưu phản hồi < 10ms: chỉ cập nhật đúng Ca đang thao tác (bỏ chạy thừa trên Ca còn lại & hoãn sắp xếp gợi ý BK sau frame đầu để tick hiện ngay tức thì!)
  const casToUpdate = (caFilter === 'COT1' || caFilter === 'COT2') ? [caFilter] : ['COT1', 'COT2'];
  const needWardRecount = (type === 'BK' || Boolean(window.activeBkId));
  casToUpdate.forEach(ca => {
    window.capNhatTrangThaiCotPhai(ca);
    window.capNhatTrangThaiCotTrai(ca, { skipWardCount: !needWardRecount });
  });
  capNhatGiaoDienGhepCap();

  if (window.loaiBackupHienTai === 'DELI' && typeof window.capNhatGoiYBackupThongMinh === 'function') {
    requestAnimationFrame(() => {
      casToUpdate.forEach(ca => window.capNhatGoiYBackupThongMinh(ca));
    });
  }

  // MOBILE 1 TAY (< 992px): Chạm tuyến cần BK -> tự trượt lên Bottom-Sheet chọn BK khả dụng của đúng Quận!
  if (type !== 'BK' && window.innerWidth <= 991 && !window.activeBkId && window.pendingLeftRoutes && window.pendingLeftRoutes.length > 0) {
    window.moMobileBkBottomSheet(caFilter, { id, name, route, type });
  }
}

// ================= MOBILE 2 BƯỚC 1 TAY: BOTTOM-SHEET CHỌN BACKUP ĐÚNG QUẬN =================
window._kv2MobBkSheetState = { caFilter: 'COT1', target: null, mode: 'SAME_QUAN', kw: '' };

window.toggleHienBangBkMobileRaw = function() {
  const modal = document.getElementById('modalChiTietBackup');
  if (!modal) return;
  const shown = modal.classList.toggle('kv2-show-raw-bk-mobile');
  const btn = document.getElementById('btnToggleRawBkMobile');
  if (btn) btn.innerHTML = shown ? '<i class="bi bi-eye-slash me-1"></i>Ẩn bảng BK' : '<i class="bi bi-people me-1"></i>Xem bảng BK';
};

function ensureMobileBkBottomSheetDOM() {
  let el = document.getElementById('kv2MobileBkPickerSheet');
  if (el) return el;
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div id="kv2MobileBkPickerSheet" style="display:none; position:fixed; inset:0; z-index:9999995; background:rgba(15,23,42,0.58); backdrop-filter:blur(2px); align-items:flex-end; justify-content:center;" onclick="window.dongMobileBkBottomSheet()">
      <div id="kv2MobileBkSheetCard" onclick="event.stopPropagation()" style="width:100%; max-width:540px; max-height:82vh; background:#ffffff; border-radius:20px 20px 0 0; box-shadow:0 -14px 40px rgba(15,23,42,0.32); display:flex; flex-direction:column; overflow:hidden; transform:translateY(0); transition:transform .2s ease;">
        <div class="px-3 pt-2 pb-2 border-bottom" style="background:linear-gradient(135deg,#0f172a,#1d4ed8); color:#fff;">
          <div style="width:42px; height:4px; background:rgba(255,255,255,0.4); border-radius:999px; margin:0 auto 8px;"></div>
          <div class="d-flex justify-content-between align-items-start gap-2">
            <div style="min-width:0;">
              <div class="small opacity-75 fw-semibold" style="font-size:11px;">🛡️ BƯỚC 2: CHỌN BACKUP GÁNH TUYẾN</div>
              <div class="fw-bold text-truncate" id="kv2MobBkTargetTitle" style="font-size:14px;">—</div>
              <div class="small text-warning fw-semibold text-truncate" id="kv2MobBkTargetSub" style="font-size:11.5px;">—</div>
            </div>
            <button type="button" class="btn btn-sm btn-outline-light py-0 px-2 fw-bold" onclick="window.dongMobileBkBottomSheet()">✕</button>
          </div>
        </div>
        <div class="p-2 px-3 bg-light border-bottom">
          <div class="d-flex gap-1 mb-2 flex-wrap" id="kv2MobBkFilterPills"></div>
          <input type="text" id="inpKv2MobBkSearch" class="form-control form-control-sm" placeholder="🔍 Tìm tên, ID hoặc ghi chú Backup..." oninput="window._kv2MobBkSheetState.kw=this.value; window.renderMobileBkBottomSheetList();">
        </div>
        <div id="kv2MobBkListBody" class="p-2 px-3 flex-grow-1" style="overflow-y:auto; -webkit-overflow-scrolling:touch; max-height:56vh;"></div>
        <div class="p-2 px-3 bg-light border-top d-flex justify-content-between align-items-center gap-2">
          <span class="small text-muted" id="kv2MobBkFooterHint">Chạm vào 1 Backup để ghép ngay</span>
          <button type="button" class="btn btn-sm btn-outline-secondary fw-bold" onclick="window.dongMobileBkBottomSheet(true)">Bỏ chọn tuyến</button>
        </div>
      </div>
    </div>`;
  el = wrap.firstElementChild;
  document.body.appendChild(el);
  return el;
}

window.dongMobileBkBottomSheet = function(clearPending = false) {
  const el = document.getElementById('kv2MobileBkPickerSheet');
  if (el) el.style.display = 'none';
  if (clearPending && window.pendingLeftRoutes && window.pendingLeftRoutes.length > 0) {
    window.pendingLeftRoutes = [];
    ['COT1', 'COT2'].forEach(ca => {
      if (typeof window.capNhatTrangThaiCotTrai === 'function') window.capNhatTrangThaiCotTrai(ca);
    });
    if (typeof capNhatGiaoDienGhepCap === 'function') capNhatGiaoDienGhepCap();
  }
};

window.chonCheDoLocMobBk = function(mode) {
  window._kv2MobBkSheetState.mode = mode;
  window.renderMobileBkBottomSheetList();
};

window.chonBkTuMobileBottomSheet = function(bkId, bkName) {
  const st = window._kv2MobBkSheetState || {};
  const caFilter = st.caFilter || 'COT1';
  const targetName = st.target?.name || 'tuyến đã chọn';
  const isInstant = typeof window.laCheDoLuuLienBk === 'function' && window.laCheDoLuuLienBk();
  window.dongMobileBkBottomSheet(false);
  chonRiderGhep(bkId, bkName, '', 'BK', caFilter);
  if (!isInstant && typeof kv2Notify === 'function') {
    kv2Notify(`✅ Đã ghép nháp BK ${bkName} → ${targetName}!`, 'success', 2400);
  }
};

window.renderMobileBkBottomSheetList = function() {
  const st = window._kv2MobBkSheetState || {};
  const caFilter = st.caFilter || 'COT1';
  const target = st.target || {};
  const rawList = (window._kv2BkListByCa && window._kv2BkListByCa[caFilter]) || [];
  const targetQKey = typeof chuanHoaQuanFilterBk === 'function' ? chuanHoaQuanFilterBk(target.route || '') : '';
  const kw = String(st.kw || '').trim().toLowerCase();

  const enriched = rawList.map(rd => {
    const bkId = String(rd.id || '').trim();
    const cartRoutes = (window.cartGhepTuyen && window.cartGhepTuyen[bkId]?.routes) || [];
    const histCount = (window.lichSuGanGlobal || []).filter(l => String(l.idBk) === bkId).length;
    const assignedCnt = cartRoutes.length + histCount;
    const bkQKey = typeof chuanHoaQuanFilterBk === 'function' ? chuanHoaQuanFilterBk(rd.quanDeli || '') : '';
    const bkGrp = typeof layNhomBackupRider === 'function' ? layNhomBackupRider(rd) : { label: rd.quanDeli || 'BK', shortBadge: 'BK', isQuanBK: false, note: '' };
    const isSameQuan = Boolean(targetQKey && bkQKey && targetQKey === bkQKey);
    let aiScore = 0;
    let aiTags = [];
    if (typeof window.tinhDiemGoiYBackup === 'function') {
      try {
        const res = window.tinhDiemGoiYBackup(rd, target, assignedCnt);
        aiScore = Number(res?.score || 0);
        aiTags = Array.isArray(res?.tags) ? res.tags : [];
      } catch (e) {}
    }
    return { rd, bkId, assignedCnt, isFree: assignedCnt === 0, isSameQuan, bkGrp, aiScore, aiTags };
  });

  enriched.sort((a, b) =>
    (b.isSameQuan - a.isSameQuan) ||
    (b.isFree - a.isFree) ||
    (b.aiScore - a.aiScore) ||
    String(a.rd.name || '').localeCompare(String(b.rd.name || ''), 'vi')
  );

  const sameCnt = enriched.filter(x => x.isSameQuan).length;
  const freeCnt = enriched.filter(x => x.isFree).length;
  if (st.mode === 'SAME_QUAN' && sameCnt === 0) st.mode = 'FREE';

  const pillsEl = document.getElementById('kv2MobBkFilterPills');
  if (pillsEl) {
    const pDefs = [
      ['SAME_QUAN', `🎯 Đúng Quận (${sameCnt})`],
      ['FREE', `⭐ Đang rảnh (${freeCnt})`],
      ['ALL', `Tất cả (${enriched.length})`]
    ];
    pillsEl.innerHTML = pDefs.map(([k, lbl]) =>
      `<button type="button" class="btn btn-xs ${st.mode === k ? 'btn-primary fw-bold' : 'btn-outline-secondary bg-white fw-semibold'}" style="font-size:11.5px; padding:4px 10px;" onclick="window.chonCheDoLocMobBk('${k}')">${lbl}</button>`
    ).join('');
  }

  const filtered = enriched.filter(x => {
    if (st.mode === 'SAME_QUAN' && !x.isSameQuan) return false;
    if (st.mode === 'FREE' && !x.isFree) return false;
    if (kw && !`${x.rd.name} ${x.bkId} ${x.rd.quanDeli} ${x.bkGrp.label} ${x.bkGrp.note}`.toLowerCase().includes(kw)) return false;
    return true;
  });

  const body = document.getElementById('kv2MobBkListBody');
  if (!body) return;
  if (filtered.length === 0) {
    body.innerHTML = '<div class="text-center py-4 text-muted small">Không có Backup nào khớp bộ lọc — bấm <b>Tất cả</b> ở trên để xem toàn bộ BK khả dụng!</div>';
    return;
  }

  body.innerHTML = filtered.map(x => {
    const safeName = String(x.rd.name || '').replace(/'/g, "\\'");
    // tinhDiemGoiYBackup trả về chuỗi HTML badge -> bóc thuần chữ để không bao giờ lộ thẻ <span> thô hay tràn chữ!
    const cleanTags = (x.aiTags || [])
      .map(t => String(t || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 3);
    const tagHtml = cleanTags.map(t => `<span class="badge bg-primary-subtle text-primary border border-primary-subtle" style="font-size:10px; white-space:normal; text-align:left;">${escapeHtmlOffTip(t)}</span>`).join('');
    return `
      <div class="rounded-3 border p-2 px-3 mb-2 d-flex justify-content-between align-items-center gap-2 shadow-sm" style="cursor:pointer; background:${x.isSameQuan ? '#f0fdf4' : '#ffffff'}; border-color:${x.isSameQuan ? '#86efac' : '#e2e8f0'} !important;" onclick="window.chonBkTuMobileBottomSheet('${escapeHtmlOffTip(x.bkId)}', '${safeName}')">
        <div style="min-width:0; flex:1; overflow:hidden;">
          <div class="fw-bold text-dark d-flex align-items-center flex-wrap gap-1" style="font-size:13px;">
            <span>${escapeHtmlOffTip(x.rd.name)}</span>
            <span class="badge ${x.bkGrp.isQuanBK ? 'bg-success' : 'bg-warning text-dark'}" style="font-size:10px;">${escapeHtmlOffTip(x.bkGrp.shortBadge)}</span>
            ${x.assignedCnt > 0 ? `<span class="badge bg-info text-dark" style="font-size:10px;">Đang gánh ${x.assignedCnt}</span>` : '<span class="badge bg-success-subtle text-success border border-success-subtle" style="font-size:10px;">Rảnh</span>'}
          </div>
          <div class="small text-muted font-monospace text-truncate" style="font-size:11px;">${escapeHtmlOffTip(x.bkId)} • ${escapeHtmlOffTip(x.rd.quanDeli || 'BK')}${x.bkGrp.note ? ' (' + escapeHtmlOffTip(x.bkGrp.note) + ')' : ''}</div>
          ${tagHtml ? `<div class="d-flex flex-wrap gap-1 mt-1">${tagHtml}</div>` : ''}
        </div>
        <button type="button" class="btn btn-sm btn-success fw-bold flex-shrink-0 px-3" style="border-radius:10px;">Chọn</button>
      </div>`;
  }).join('');
};

window.moMobileBkBottomSheet = function(caFilter, target) {
  const el = ensureMobileBkBottomSheetDOM();
  window._kv2MobBkSheetState = { caFilter, target, mode: 'SAME_QUAN', kw: '' };
  const titleEl = document.getElementById('kv2MobBkTargetTitle');
  const subEl = document.getElementById('kv2MobBkTargetSub');
  const inp = document.getElementById('inpKv2MobBkSearch');
  if (titleEl) titleEl.textContent = `${target?.name || 'Tuyến cần BK'} (${target?.id || ''})`;
  if (subEl) subEl.textContent = `${caFilter === 'COT1' ? '☀️ CA COT 1' : '🌙 CA COT 2'} • ${target?.route || '—'} (Đã chọn ${window.pendingLeftRoutes?.length || 1} tuyến)`;
  if (inp) inp.value = '';
  window.renderMobileBkBottomSheetList();
  el.style.display = 'flex';
};

// ===== Ý TƯỞNG 1: GỢI Ý XẾP BACKUP THÔNG MINH (QUẬN Ở / LÂN CẬN • QUEN TUYẾN 14 NGÀY • CHỐNG GÁNH >2 NGÀY LIÊN TIẾP • ĐANG RẢNH) =====
const KV2_ADJACENT_DISTRICTS = {
  'quận 2': ['quận 9', 'bình thạnh', 'quận 4'],
  'quận 4': ['quận 7', 'quận 2'],
  'quận 7': ['quận 4'],
  'quận 9': ['quận 2'],
  'bình thạnh': ['quận 2']
};

window.tinhDiemGoiYBackup = function(bkRd, targetRoute, totalAssignedToday) {
  let score = 0;
  const tags = [];
  const hist = (window.bkSmartHistory14d && window.bkSmartHistory14d[String(bkRd.id)]) || null;
  const targetId = String(targetRoute?.id || '').trim();
  const targetMeta = (ridersData || []).find(r => String(r.id) === targetId) || null;
  const targetQuan = String(targetMeta?.quanDeli || targetRoute?.route || '').toLowerCase();
  const targetPhuong = String(targetMeta?.phuongDeli || '').toLowerCase().trim();

  const detectDistrictKey = (txt) => {
    const s = String(txt || '').toLowerCase();
    if (s.includes('quận 2') || /\bq\.?\s*2\b/.test(s)) return 'quận 2';
    if (s.includes('quận 4') || /\bq\.?\s*4\b/.test(s)) return 'quận 4';
    if (s.includes('quận 7') || /\bq\.?\s*7\b/.test(s)) return 'quận 7';
    if (s.includes('quận 9') || /\bq\.?\s*9\b/.test(s)) return 'quận 9';
    if (s.includes('bình thạnh') || /\bbt\b/.test(s)) return 'bình thạnh';
    return '';
  };
  const shortQ = (q) => q.replace('quận ', 'Q.').replace('bình thạnh', 'B.Thạnh');

  // 1. Quen tuyến trong 14 ngày gần nhất (+50đ + 4đ/lần, tối đa +70đ)
  let familiarCount = 0;
  if (hist) {
    if (targetId && hist.byRiderId && hist.byRiderId[targetId]) {
      familiarCount += hist.byRiderId[targetId];
    }
    if (familiarCount === 0 && targetPhuong && targetPhuong !== '-' && Array.isArray(hist.byRouteText)) {
      const pClean = targetPhuong.replace(/^p\.\s*/i, '').trim();
      if (pClean.length >= 2) {
        familiarCount += hist.byRouteText.filter(t => t.includes(pClean)).length;
      }
    }
  }
  if (familiarCount > 0) {
    score += 50 + Math.min(20, familiarCount * 4);
    tags.push(`<span class="badge bg-primary text-white me-1" style="font-size:9.5px;">⭐ Quen tuyến (${familiarCount} lần/14ng)</span>`);
  }

  // 2. Cùng Quận ở (nhà gần tuyến: +35đ) / Cùng Quận BK (+28đ) / Quận lân cận (+15đ)
  const targetQKey = detectDistrictKey(targetQuan);
  const bkHomeQKey = detectDistrictKey(bkRd.quanO || '');
  const bkWorkQKey = detectDistrictKey(`${bkRd.quanDeli || ''} ${bkRd.note || ''}`);
  if (targetQKey) {
    if (bkHomeQKey && bkHomeQKey === targetQKey) {
      score += 35;
      tags.push(`<span class="badge bg-info text-dark me-1" style="font-size:9.5px;">🏠 Nhà ở ${shortQ(targetQKey)}</span>`);
    } else if (bkWorkQKey && bkWorkQKey === targetQKey) {
      score += 28;
      tags.push(`<span class="badge bg-info-subtle text-primary border border-info-subtle me-1" style="font-size:9.5px;">📍 Cùng ${shortQ(targetQKey)}</span>`);
    } else {
      const adj = KV2_ADJACENT_DISTRICTS[targetQKey] || [];
      const nearQ = (bkHomeQKey && adj.includes(bkHomeQKey)) ? bkHomeQKey : ((bkWorkQKey && adj.includes(bkWorkQKey)) ? bkWorkQKey : '');
      if (nearQ) {
        score += 15;
        tags.push(`<span class="badge bg-light text-primary border me-1" style="font-size:9.5px;">🧭 Gần (${shortQ(nearQ)})</span>`);
      }
    }
  }

  // 3. Chống quá tải chuỗi ngày gánh liên tiếp (>2 ngày liên tiếp bị trừ điểm xoay tua)
  const consecDays = Number(hist?.consecutiveDays || 0);
  if (consecDays >= 2) {
    score -= 16;
    tags.push(`<span class="badge bg-warning-subtle text-dark border border-warning me-1" style="font-size:9.5px;">🔥 Gánh ${consecDays} ngày liền</span>`);
  } else if (consecDays === 0) {
    score += 10;
  }

  // 4. Đang rảnh hôm nay (0 tuyến) vs Đã nhận tuyến
  if (totalAssignedToday === 0) {
    score += 20;
    tags.push(`<span class="badge bg-success-subtle text-success border border-success-subtle" style="font-size:9.5px;">✅ Đang rảnh</span>`);
  } else {
    score -= 40 * totalAssignedToday;
  }

  return { score, tags, familiarCount, consecDays };
};

window.capNhatGoiYBackupThongMinh = function(caFilter) {
  const tbody = document.getElementById(`tbody_${caFilter}_BK`);
  const top3Bar = document.getElementById(`bkTop3QuickBar_${caFilter}`);
  if (!tbody) return;
  const pendingForCa = (window.pendingLeftRoutes || []).filter(p => !p.caFilter || p.caFilter === caFilter);
  const target = pendingForCa.length > 0 ? pendingForCa[pendingForCa.length - 1] : null;
  const rows = Array.from(tbody.querySelectorAll('.tr-bk-item'));

  const scored = rows.map((tr, origIdx) => {
    const bkId = tr.id.replace('tr_bk_', '');
    const tagBox = tr.querySelector('.bk-smart-score-tags');
    if (!target) {
      if (tagBox) tagBox.innerHTML = '';
      return { tr, bkRd: null, score: 0, tags: [], totalGanh: 0, origIdx };
    }
    const bkRd = (ridersData || []).find(r => String(r.id) === String(bkId));
    if (!bkRd) return { tr, bkRd: null, score: 0, tags: [], totalGanh: 0, origIdx };
    const cartObj = window.cartGhepTuyen[bkId];
    const lsObj = (window.lichSuGanGlobal || []).find(l => String(l.idBk) === String(bkId));
    const totalGanh = ((cartObj && cartObj.routes) ? cartObj.routes.length : 0) + ((lsObj && lsObj.routes) ? lsObj.routes.length : 0);
    const res = window.tinhDiemGoiYBackup(bkRd, target, totalGanh);
    if (tagBox) {
      tagBox.innerHTML = res.tags.length > 0 ? res.tags.join('') : '';
    }
    return { tr, bkRd, score: res.score, tags: res.tags, totalGanh, origIdx };
  });

  if (target) {
    scored.sort((a, b) => b.score - a.score || a.origIdx - b.origIdx);
    scored.forEach(item => tbody.appendChild(item.tr));
    if (top3Bar) {
      const top3 = scored.filter(x => x.bkRd && x.totalGanh === 0).slice(0, 3);
      if (top3.length > 0) {
        top3Bar.classList.remove('d-none');
        top3Bar.innerHTML = `
          <div class="d-flex align-items-center justify-content-between mb-1">
            <span class="fw-bold text-primary"><i class="bi bi-stars text-warning me-1"></i>Top ${top3.length} Backup đề xuất cho <b>${escapeHtmlOffTip(target.name || target.route || '')}</b>:</span>
            <span class="text-muted" style="font-size:10px;">Bấm chọn 1 chạm</span>
          </div>
          <div class="d-flex flex-wrap gap-1">
            ${top3.map((item, idx) => {
              const safeN = String(item.bkRd.name || '').replace(/'/g, "\\'");
              return `<button type="button" class="btn btn-xs ${idx === 0 ? 'btn-primary' : 'btn-outline-primary bg-white'} fw-bold py-1 px-2 shadow-sm" style="font-size:10.5px;" onclick="chonRiderGhep('${item.bkRd.id}', '${safeN}', '', 'BK', '${caFilter}')">
                #${idx + 1} ${escapeHtmlOffTip(item.bkRd.name)} <span class="badge bg-light text-dark ms-1">${item.score}đ</span>
              </button>`;
            }).join('')}
          </div>`;
      } else {
        top3Bar.classList.add('d-none');
      }
    }
  } else if (top3Bar) {
    top3Bar.classList.add('d-none');
  }
};

window.tuDongGoiYBackupThongMinh = function(caFilter) {
  const ngayXem = window.layNgayXepBackupHienTai();
  const listOffCa = caFilter === 'COT1' ? (window.dataBackupDeliCot1 || []) : (window.dataBackupDeliCot2 || []);
  const unassignedOff = listOffCa.filter(rd => {
    const isInSheet = (window.danhSachTuyenDaGanGlobal || []).includes(String(rd.id));
    const isInCart = Boolean(window.timNguoiDangGanhTuyen(rd.id));
    return !isInSheet && !isInCart;
  });
  if (unassignedOff.length === 0) {
    if (typeof kv2Notify === 'function') kv2Notify(`✅ Ca ${caFilter} không còn tuyến OFF trống cần gợi ý!`, 'info');
    return;
  }

  const availableBks = (ridersData || []).filter(rd => {
    if (!laRiderBackupBatKy(rd)) return false;
    if (!rd.ca.includes(caFilter === 'COT1' ? '1' : '2')) return false;
    const sched = layLichRiderTheoNgayBk(rd, ngayXem);
    if (sched.includes('off')) return false;
    const cartObj = window.cartGhepTuyen[rd.id];
    const lsObj = (window.lichSuGanGlobal || []).find(l => String(l.idBk) === String(rd.id));
    const totalGanh = ((cartObj && cartObj.routes) ? cartObj.routes.length : 0) + ((lsObj && lsObj.routes) ? lsObj.routes.length : 0);
    return totalGanh === 0;
  });

  if (availableBks.length === 0) {
    if (typeof kv2Notify === 'function') kv2Notify(`⚠️ Ca ${caFilter} hiện không còn Backup nào đang rảnh (0 tuyến)!`, 'warning');
    return;
  }

  const usedBkIds = new Set();
  let matchedCount = 0;

  unassignedOff.forEach(offRd => {
    const routeName = `${offRd.quanDeli || ''} ${offRd.phuongDeli ? '(' + offRd.phuongDeli + ')' : ''}`.trim() || offRd.name;
    let bestBk = null;
    let bestScore = -9999;

    availableBks.forEach(bk => {
      if (usedBkIds.has(String(bk.id))) return;
      const ev = window.tinhDiemGoiYBackup(bk, { id: offRd.id, route: routeName }, 0);
      if (ev.score > bestScore) {
        bestScore = ev.score;
        bestBk = bk;
      }
    });

    if (bestBk) {
      usedBkIds.add(String(bestBk.id));
      window.cartGhepTuyen[bestBk.id] = {
        bkId: bestBk.id,
        bkName: bestBk.name,
        routes: [{ id: offRd.id, name: offRd.name, route: routeName, type: 'OFF' }]
      };
      matchedCount++;
    }
  });

  if (matchedCount > 0) {
    luuSessionGioGanNgam();
    ['COT1', 'COT2'].forEach(ca => {
      window.capNhatTrangThaiCotPhai(ca);
      window.capNhatTrangThaiCotTrai(ca);
    });
    capNhatGiaoDienGhepCap();
    if (typeof kv2Notify === 'function') {
      kv2Notify(`✨ Đã tự gợi ý ghép ${matchedCount} tuyến trống cho ${caFilter} (ưu tiên Quen tuyến 14 ngày → Cùng Quận → Đang rảnh). Kiểm tra lại rồi bấm Lưu!`, 'success', 5500);
    }
  }
};

// CẬP NHẬT CỘT PHẢI: HIỂN THỊ RÕ 1 NGƯỜI ĐANG GÁNH BAO NHIÊU TUYẾN & CHI TIẾT TUYẾN
window.capNhatTrangThaiCotPhai = function(caFilter) {
  let visibleCount = 0; 
  document.querySelectorAll(`#tbody_${caFilter}_BK .tr-bk-item`).forEach(tr => {
    const rdId = tr.id.replace('tr_bk_', '');
    tr.classList.remove('table-success', 'table-warning');
    const icon = tr.querySelector('.check-icon-bk');
    const countBadgeEl = tr.querySelector('.bk-route-count-badge');
    const detailEl = tr.querySelector('.bk-assigned-routes-detail');
    
    const isDangChon = String(rdId) === String(window.activeBkId);
    const cartObj = window.cartGhepTuyen[rdId];
    const routesInCart = (cartObj && cartObj.routes) ? cartObj.routes : [];
    const lsObj = (window.lichSuGanGlobal || []).find(l => String(l.idBk) === String(rdId));
    const routesInHistory = (lsObj && lsObj.routes) ? lsObj.routes : [];
    const totalGanh = routesInCart.length + routesInHistory.length;

    if (countBadgeEl) {
      if (totalGanh > 0) {
        countBadgeEl.innerHTML = `<span class="badge bg-danger ms-1 shadow-sm">🔥 Gánh ${totalGanh} tuyến</span>`;
      } else if (window.pendingLeftRoutes && window.pendingLeftRoutes.length > 0) {
        countBadgeEl.innerHTML = `<span class="badge bg-warning text-dark ms-1">👈 Bấm để nhận ${window.pendingLeftRoutes.length} tuyến</span>`;
      } else {
        countBadgeEl.innerHTML = '';
      }
    }

    if (detailEl) {
      let detailHtml = '';
      if (routesInCart.length > 0) {
        const listStr = routesInCart.map(r => r.type === 'WARD' ? r.route : `${r.name} (${r.route})`).join('<br>• ');
        detailHtml += `<div class="text-primary fw-bold" style="font-size:11px;">📌 Đang chọn gánh:<br>• ${listStr}</div>`;
      }
      if (routesInHistory.length > 0) {
        detailHtml += `<div class="text-secondary fst-italic" style="font-size:11px;">🔒 Đã lưu: ${routesInHistory.join(', ')}</div>`;
      }
      detailEl.innerHTML = detailHtml;
    }

        const activeGrp = window.activeBkGroupFilter?.[caFilter] || 'ALL';
    const trGrp = tr.getAttribute('data-bk-group') || 'CHUNG';

    if (window.isIsolationMode) {
      if (isDangChon) tr.classList.remove('d-none');
      else tr.classList.add('d-none');
    } else if (window.loaiBackupHienTai === 'DELI' && activeGrp !== 'ALL' && trGrp !== activeGrp && !isDangChon) {
      tr.classList.add('d-none');
    } else if (window.loaiBackupHienTai === 'DELI' && !isDangChon && routesInCart.length > 0 && (!window.pendingLeftRoutes || window.pendingLeftRoutes.length === 0)) {
      tr.classList.add('d-none');
    } else {
      tr.classList.remove('d-none');
      visibleCount++;
    }


    if (isDangChon) {
      tr.classList.add('table-success');
      if (icon) icon.className = 'bi bi-check-circle-fill text-success fs-5 check-icon-bk';
    } else if (routesInCart.length > 0) {
      if (icon) icon.className = 'bi bi-check2-all text-primary fs-5 check-icon-bk';
    } else {
      if (icon) icon.className = 'bi bi-circle text-muted fs-5 check-icon-bk';
    }
  });

  if (!window.isIsolationMode) {
    const countBadge = document.getElementById(`countBkReady_${caFilter}`);
    if (countBadge) countBadge.innerText = `Khả dụng: ${visibleCount}`;
  }
  const kw = document.getElementById(`searchRight_${caFilter}`)?.value || '';
  if (kw !== '') {
    if (typeof window.filterRightList === 'function') window.filterRightList(kw, caFilter);
  }
};

// CẬP NHẬT CỘT TRÁI: RD ĐI LÀM & PHƯỜNG HIỆN LẠI Ô TRỐNG KHI CHỌN BK MỚI ĐỂ TÍCH THÊM NGƯỜI
window.capNhatTrangThaiCotTrai = function(caFilter, opts = {}) {
  const tuyenDaCoChu = [];
  Object.values(window.cartGhepTuyen).forEach(cart => {
    cart.routes.forEach(rt => tuyenDaCoChu.push(String(rt.id)));
  });

  // Lập Map O(1) tra cứu nhanh Rider & lịch sử gán BK thay vì quét mảng lặp bên trong vòng forEach từng dòng!
  const rdByIdFast = new Map();
  ((typeof ridersData !== 'undefined' ? ridersData : (window.ridersData || [])) || []).forEach(r => rdByIdFast.set(String(r.id), r));
  const targetCaDigit = caFilter === 'COT1' ? '1' : '2';
  const savedByOrigId = new Map();
  const savedForWardList = [];
  (window.lichSuGanGlobal || []).forEach(ls => {
    if (!ls || !ls.tenBk) return;
    (ls.items || []).forEach(it => {
      let okCa = true;
      if (it.idGoc && it.idGoc !== 'TUYẾN TỔNG') {
        const origRd = rdByIdFast.get(String(it.idGoc));
        if (origRd && origRd.ca) okCa = String(origRd.ca).includes(targetCaDigit);
      } else {
        const bRd = rdByIdFast.get(String(ls.idBk));
        if (bRd && bRd.ca) okCa = String(bRd.ca).includes(targetCaDigit);
      }
      if (!okCa) return;
      if (it.idGoc && it.idGoc !== 'TUYẾN TỔNG') {
        const key = String(it.idGoc);
        if (!savedByOrigId.has(key)) savedByOrigId.set(key, []);
        const arr = savedByOrigId.get(key);
        if (!arr.some(b => String(b.idBk) === String(ls.idBk))) arr.push({ idBk: ls.idBk, tenBk: ls.tenBk });
      }
      if (it.tuyenGan) {
        savedForWardList.push({ tuyenLower: String(it.tuyenGan).toLowerCase(), idBk: ls.idBk, tenBk: ls.tenBk });
      }
    });
  });

  let countCanBk = 0;

  if (!document.getElementById('cssBlinkingTick')) {
    const style = document.createElement('style');
    style.id = 'cssBlinkingTick';
    style.innerHTML = `
      @keyframes flashGreen { 0% { background-color: #d1e7dd; } 100% { background-color: transparent; } }
      .flash-tick { animation: flashGreen 0.6s ease-out; }
      .icon-pulse { transform: scale(1.3); transition: 0.2s ease; }
    `;
    document.head.appendChild(style);
  }

  document.querySelectorAll(`#tbody_${caFilter}_LEFT tr`).forEach(tr => {
    if (tr.hasAttribute('data-bs-toggle')) return; 

    tr.classList.remove('table-danger', 'table-primary', 'table-secondary', 'table-warning', 'table-success', 'flash-tick');
    const icon = tr.querySelector('.check-icon-left');
    const assignedLbl = tr.querySelector('.assigned-to-label');
    if (assignedLbl) assignedLbl.innerHTML = '';
    if (icon) {
      icon.className = tr.classList.contains(`tr-left-WARD-${caFilter}`) ? 'bi bi-square text-muted fs-5 check-icon-left' : 'bi bi-circle text-muted fs-5 check-icon-left';
      icon.classList.remove('icon-pulse', 'text-success');
    }

    let rtId = tr.id.replace('tr_left_', '');

    if (tr.id && tr.id.startsWith('tr_left_') && tr.classList.contains(`tr-left-OFF-${caFilter}`)) {
      if (!window.danhSachTuyenDaGanGlobal.includes(rtId) && !tuyenDaCoChu.includes(rtId)) {
        countCanBk++;
      }
    }

    const isPendingLeft = (window.pendingLeftRoutes || []).some(r => String(r.id) === String(rtId));
    const allOwners = window.timDanhSachNguoiDangGanhTuyen(rtId);
    const typeRoute = tr.classList.contains(`tr-left-OFF-${caFilter}`) ? 'OFF' : (tr.classList.contains(`tr-left-WORK-${caFilter}`) ? 'WORK' : 'WARD');
    const isDeliMode = window.loaiBackupHienTai === 'DELI';

    // Tìm BK đã lưu chính thức trên Sheet cho dòng này (O(1) map lookup, lọc đúng Ca caFilter!)
    let savedBkObjs = [];
    if (typeRoute !== 'WARD') {
      savedBkObjs = savedByOrigId.get(String(rtId)) || [];
    } else if (savedForWardList.length > 0) {
      const trSearchTxt = String(tr.getAttribute('data-search') || '').toLowerCase();
      savedForWardList.forEach(item => {
        if (trSearchTxt.includes(item.tuyenLower) && !savedBkObjs.some(b => String(b.idBk) === String(item.idBk))) {
          savedBkObjs.push({ idBk: item.idBk, tenBk: item.tenBk });
        }
      });
    }
    const savedBkNames = savedBkObjs.map(b => b.tenBk);

    if (isPendingLeft) {
      tr.classList.remove('temp-hidden', 'd-none');
      tr.classList.add('table-warning');
      if (icon) icon.className = 'bi bi-check-square-fill text-warning fs-5 check-icon-left';
      if (assignedLbl) {
        assignedLbl.innerHTML = `<span class="badge bg-warning text-dark"><i class="bi bi-hand-index-thumb me-1"></i>Đang chọn chờ gán</span>`;
      }
    } else if (allOwners.length > 0) {
      const isCurrentActiveOwner = window.activeBkId && allOwners.some(c => String(c.bkId) === String(window.activeBkId));
      const ownerNames = allOwners.map(c => c.bkName).join(', ');
      const savedTagHtml = savedBkNames.length > 0 ? ` <span class="badge bg-success-subtle text-success border border-success ms-1">✅ Đã lưu: ${escapeHtmlOffTip(savedBkNames.join(', '))}</span>` : '';

      if (typeRoute === 'OFF') {
        if (isCurrentActiveOwner) {
          tr.classList.remove('temp-hidden', 'd-none');
          tr.classList.add('table-success');
          if (icon) icon.className = 'bi bi-check-circle-fill text-success fs-5 check-icon-left';
          if (assignedLbl) assignedLbl.innerHTML = `<span class="badge bg-success shadow-sm mt-1"><i class="bi bi-person-check-fill me-1"></i>🛡️ Đang xếp BK: ${escapeHtmlOffTip(ownerNames)} (Bấm để gỡ)</span>${savedTagHtml}`;
        } else if (isDeliMode) {
          // DELI: KHÔNG ẩn tuyến đã xếp BK -> hiện luôn tên BK đang xếp ngay trên tuyến!
          tr.classList.remove('temp-hidden', 'd-none');
          tr.classList.add('table-success');
          if (icon) icon.className = 'bi bi-check-circle-fill text-success fs-5 check-icon-left';
          if (assignedLbl) assignedLbl.innerHTML = `<span class="badge bg-primary shadow-sm mt-1"><i class="bi bi-shield-check me-1"></i>🛡️ Đang xếp BK: ${escapeHtmlOffTip(ownerNames)}</span>${savedTagHtml}`;
        } else {
          tr.classList.add('d-none', 'temp-hidden');
        }
      } else {
        tr.classList.remove('temp-hidden', 'd-none');
        if (isCurrentActiveOwner) {
          tr.classList.add('table-success', 'flash-tick');
          if (icon) icon.className = 'bi bi-check-circle-fill text-success fs-5 check-icon-left icon-pulse';
          if (assignedLbl) {
            assignedLbl.innerHTML = `<span class="badge bg-success shadow-sm mt-1"><i class="bi bi-person-check-fill me-1"></i>🛡️ Đang xếp (${allOwners.length} BK): ${escapeHtmlOffTip(ownerNames)} (Bấm để gỡ)</span>${savedTagHtml}`;
          }
        } else {
          tr.classList.add('table-info');
          if (icon) icon.className = 'bi bi-check-circle-fill text-primary fs-5 check-icon-left';
          if (assignedLbl) {
            assignedLbl.innerHTML = `<span class="badge bg-primary shadow-sm mt-1"><i class="bi bi-shield-check me-1"></i>🛡️ Đang xếp (${allOwners.length} BK): ${escapeHtmlOffTip(ownerNames)}</span>${savedTagHtml}`;
          }
        }
      }
    } else if (savedBkNames.length > 0 && isDeliMode) {
      // Tuyến đã lưu BK lên Sheet hôm nay -> hiện rõ tên BK + nút ✕ Gỡ 1 chạm ngay trên dòng!
      tr.classList.remove('temp-hidden');
      tr.classList.add('table-success');
      if (icon) icon.className = 'bi bi-shield-fill-check text-success fs-5 check-icon-left';
      if (assignedLbl) {
        const pillsHtml = savedBkObjs.map(b => {
          const safeBkId = String(b.idBk || '').replace(/'/g, "\\'");
          const safeBkName = String(b.tenBk || '').replace(/'/g, "\\'");
          return `<span class="badge bg-success shadow-sm mt-1 me-1 d-inline-flex align-items-center gap-1"><i class="bi bi-shield-check"></i>✅ ${escapeHtmlOffTip(b.tenBk)} <span role="button" class="ms-1 px-1 rounded bg-white bg-opacity-25" style="cursor:pointer;" onclick="event.stopPropagation(); window.goNhanhBkDaLuuTrenTuyen('${safeBkId}','${safeBkName}')" title="Gỡ lượt gán của BK này">✕</span></span>`;
        }).join('');
        assignedLbl.innerHTML = pillsHtml;
      }
    } else {
      tr.classList.remove('temp-hidden');
    }
  });

  const container = document.getElementById(`vungBang${caFilter === 'COT1' ? 'Cot1' : 'Cot2'}`);
  if (container) {
    const redBadge = container.closest('.accordion-item')?.querySelector('.accordion-button .badge');
    if (redBadge) {
      redBadge.innerText = `${countCanBk} Cần BK`;
      redBadge.className = countCanBk === 0 ? 'badge bg-secondary ms-auto me-3 px-3 shadow-sm rounded-pill' : 'badge bg-danger ms-auto me-3 px-3 shadow-sm rounded-pill';
    }
  }

  window.apDungBoLocCotTrai(caFilter);
  if (!opts.skipWardCount && typeof window.capNhatDemChungPhuongDeliLive === 'function') {
    window.capNhatDemChungPhuongDeliLive(caFilter);
  }
};

window.xoaKhoiGioGhep = function(bkId, e) {
  if (e) e.stopPropagation();
  delete window.cartGhepTuyen[bkId];
  if (String(window.activeBkId) === String(bkId)) window.activeBkId = null;
  luuSessionGioGanNgam();
  ['COT1', 'COT2'].forEach(ca => {
    window.capNhatTrangThaiCotPhai(ca);
    window.capNhatTrangThaiCotTrai(ca);
    if (window.loaiBackupHienTai === 'DELI' && typeof window.capNhatGoiYBackupThongMinh === 'function') {
      window.capNhatGoiYBackupThongMinh(ca);
    }
  });
  capNhatGiaoDienGhepCap();

};

window.suaLichSuGhepTuyen = function(bkId) {
  if (!window.lichSuGanGlobal) return;
  const lsIndex = window.lichSuGanGlobal.findIndex(l => String(l.idBk) === String(bkId));
  if (lsIndex === -1) return;
  const lsItem = window.lichSuGanGlobal[lsIndex];
  window.lichSuGanGlobal.splice(lsIndex, 1);
  
  if (lsItem.originalIds) {
    lsItem.originalIds.forEach(idGoc => {
      if (idGoc !== 'TUYẾN TỔNG') {
        window.danhSachTuyenDaGanGlobal = window.danhSachTuyenDaGanGlobal.filter(id => String(id) !== String(idGoc));
        const tr = document.getElementById(`tr_left_${idGoc}`);
        if (tr) tr.classList.remove('locked-route', 'd-none');
      }
    });
  }
  
  const restoredRoutes = lsItem.routes.map((rName, idx) => {
    let rType = 'OFF';
    if (window.loaiBackupHienTai === 'DELI') {
      if (rName.includes('Quận 2') || rName.includes('Quận 4') || rName.includes('Quận 7') || rName.includes('Quận 9') || rName.includes('Bình Thạnh')) {
        if (rName.includes('P.')) rType = 'WARD'; 
      }
    }
    const idGoc = (lsItem.originalIds && lsItem.originalIds[idx]) ? lsItem.originalIds[idx] : rName;
    const foundRd = (typeof ridersData !== 'undefined') ? ridersData.find(r => String(r.id) === String(idGoc)) : null;
    return { 
      id: idGoc, 
      name: foundRd ? foundRd.name : rName, 
      route: rName, 
      type: rType 
    };
  });

  window.cartGhepTuyen[bkId] = { bkId: lsItem.idBk, bkName: lsItem.tenBk, routes: restoredRoutes };
  window.editCartItem(bkId);
};

window.editCartItem = function(bkId) {
  window.activeBkId = bkId;
  window.isIsolationMode = true; 
  ['COT1', 'COT2'].forEach(ca => {
    const vung = document.getElementById(`vungExitIsolation_${ca}`);
    if (vung) vung.innerHTML = `<button class="btn btn-sm btn-danger py-0 px-2 shadow-sm fw-bold" onclick="window.exitIsolationMode(event)"><i class="bi bi-check2-circle me-1"></i>Hoàn tất sửa</button>`;
  });
  window.capNhatTrangThaiCotPhai('COT1');
  window.capNhatTrangThaiCotPhai('COT2');
  window.capNhatTrangThaiCotTrai('COT1');
  window.capNhatTrangThaiCotTrai('COT2');
  capNhatGiaoDienGhepCap();
};

window.exitIsolationMode = async function(e) {
  if (e) e.stopPropagation();
  
  let nguoiThaoTac = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : 'FTE / Admin';
  const ngayXem = window.layNgayXepBackupHienTai();
  const bkIdsToDelete = [];
  const backupMatchesHuy = [];

  Object.keys(window.cartGhepTuyen).forEach(bkId => {
    if (window.cartGhepTuyen[bkId].routes.length === 0) {
      bkIdsToDelete.push(bkId);
      backupMatchesHuy.push({
        ngay: ngayXem, idGoc: 'HỦY GÁN', tenGoc: 'Đã xóa khỏi danh sách',
        tuyenGan: 'HỦY GÁN', idBk: bkId, tenBk: window.cartGhepTuyen[bkId].bkName, nguoiGan: nguoiThaoTac
      });
    }
  });

  if (backupMatchesHuy.length > 0) {
    try {
      await fetch(`${API_BASE}/luu-backup-ghep`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backupMatches: backupMatchesHuy, loai: window.loaiBackupHienTai })
      });
      window._kv2TodayBkDeliTs = 0;
    } catch(error) {}
  }

  bkIdsToDelete.forEach(id => delete window.cartGhepTuyen[id]);

  window.isIsolationMode = false;
  window.activeBkId = null; 
  luuSessionGioGanNgam();
  
  ['COT1', 'COT2'].forEach(ca => {
    const vung = document.getElementById(`vungExitIsolation_${ca}`);
    if (vung) vung.innerHTML = '';
    
    let activeType = 'OFF';
    if (window.loaiBackupHienTai !== 'PICK') {
      if (document.getElementById(`btnWork_${ca}`)?.checked) activeType = 'WORK';
      else if (document.getElementById(`btnWard_${ca}`)?.checked) activeType = 'WARD';
    }
    window.toggleLeftList(activeType, ca);
  });
  
  window.capNhatTrangThaiCotPhai('COT1');
  window.capNhatTrangThaiCotPhai('COT2');
  window.capNhatTrangThaiCotTrai('COT1'); 
  window.capNhatTrangThaiCotTrai('COT2');
  capNhatGiaoDienGhepCap();
};

// ================= CHẾ ĐỘ ⚡ LƯU LIỀN (BỎ GIỎ BK PHIỀN PHỨC) + THANH DOCK NỔI GỌN Ở ĐÁY =================
window._kv2BkDockExpanded = false;

window.laCheDoLuuLienBk = function() {
  try {
    const v = localStorage.getItem('KV2_BK_AUTOSAVE');
    return v === null ? true : (v === '1'); // Mặc định BẬT "Lưu liền" để không phải bấm Giỏ rườm rà!
  } catch (e) {
    return true;
  }
};

window.capNhatNutCheDoLuuLienBk = function() {
  const btn = document.getElementById('btnToggleBkAutoSave');
  if (!btn) return;
  const on = window.laCheDoLuuLienBk();
  btn.className = on
    ? 'btn btn-xs btn-warning text-dark fw-bold py-0 px-2 shadow-sm'
    : 'btn btn-xs btn-outline-light fw-bold py-0 px-2';
  btn.innerHTML = on
    ? '<i class="bi bi-lightning-charge-fill me-1"></i>Lưu liền: BẬT'
    : '<i class="bi bi-cart3 me-1"></i>Lưu liền: TẮT';
};

window.toggleCheDoLuuLienBk = function() {
  const next = !window.laCheDoLuuLienBk();
  try { localStorage.setItem('KV2_BK_AUTOSAVE', next ? '1' : '0'); } catch (e) {}
  window.capNhatNutCheDoLuuLienBk();
  capNhatGiaoDienGhepCap();
  if (typeof kv2Notify === 'function') {
    kv2Notify(next
      ? '⚡ Đã BẬT Lưu liền: Chọn tuyến + BK là tự lưu thẳng lên Sheet (không cần giỏ)!'
      : '🛒 Đã chuyển chế độ Gom nháp: Ghép nhiều lượt rồi bấm Lưu ở thanh đáy!', 'info', 3000);
  }
};

window.luuNhanhMotLuotGhepBk = async function(bkId, bkName, routesList) {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  if (!bkId || !Array.isArray(routesList) || routesList.length === 0) return;

  const ngayXem = window.layNgayXepBackupHienTai();
  const nguoiThaoTac = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : 'FTE / Admin';
  const backupMatches = routesList.map(rt => ({
    ngay: ngayXem,
    idGoc: rt.type === 'WARD' ? 'TUYẾN TỔNG' : rt.id,
    tenGoc: rt.name,
    tuyenGan: rt.route,
    idBk: bkId,
    tenBk: bkName,
    nguoiGan: nguoiThaoTac
  }));

  // Cập nhật UI tức thì (Optimistic) để mượt 0ms
  if (!Array.isArray(window.lichSuGanGlobal)) window.lichSuGanGlobal = [];
  let existLs = window.lichSuGanGlobal.find(l => String(l.idBk) === String(bkId));
  if (!existLs) {
    existLs = { idBk: bkId, tenBk: bkName, routes: [], originalIds: [], items: [], nguoiGan: nguoiThaoTac };
    window.lichSuGanGlobal.push(existLs);
  }
  routesList.forEach(rt => {
    const label = rt.type === 'WARD' ? rt.route : `${rt.name} (${rt.route})`;
    if (!existLs.routes.includes(label)) existLs.routes.push(label);
    const origId = rt.type === 'WARD' ? 'TUYẾN TỔNG' : rt.id;
    if (!existLs.originalIds.includes(origId)) existLs.originalIds.push(origId);
    existLs.items.push({ idGoc: origId, tenGoc: rt.name, tuyenGan: rt.route });
    if (rt.type !== 'WARD' && !window.danhSachTuyenDaGanGlobal.includes(String(rt.id))) {
      window.danhSachTuyenDaGanGlobal.push(String(rt.id));
    }
  });

  ['COT1', 'COT2'].forEach(ca => {
    window.capNhatTrangThaiCotPhai(ca);
    window.capNhatTrangThaiCotTrai(ca);
    if (window.loaiBackupHienTai === 'DELI' && typeof window.capNhatGoiYBackupThongMinh === 'function') {
      window.capNhatGoiYBackupThongMinh(ca);
    }
  });
  capNhatGiaoDienGhepCap();

  try {
    const res = await fetch(`${API_BASE}/luu-backup-ghep`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ backupMatches, loai: window.loaiBackupHienTai })
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || d.success === false) throw new Error(d.message || 'Lỗi lưu Sheet');
    window._kv2TodayBkDeliTs = 0;
    const sheetTb = window.loaiBackupHienTai === 'PICK' ? 'KV2 PICK' : 'KV2 DELI';
    const rText = routesList.map(r => r.name === 'TUYẾN TỔNG' ? r.route : r.name).join(', ');
    if (typeof kv2Notify === 'function') {
      kv2Notify(`⚡ Đã lưu thẳng ${bkName} → ${rText} lên ${sheetTb}!`, 'success', 2800);
    }
  } catch (err) {
    if (typeof kv2Notify === 'function') kv2Notify('❌ Lỗi lưu nhanh lên Sheet: ' + err.message, 'danger', 4000);
  }
};

window.goNhanhBkDaLuuTrenTuyen = async function(bkId, bkName) {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  const ok = typeof kv2AskConfirm === 'function'
    ? await kv2AskConfirm(`Gỡ lượt xếp Backup của ${bkName} (${bkId}) khỏi danh sách đã lưu hôm nay?`)
    : confirm(`Gỡ lượt xếp Backup của ${bkName} (${bkId})?`);
  if (!ok) return;

  const ngayXem = window.layNgayXepBackupHienTai();
  const nguoiThaoTac = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : 'FTE / Admin';

  // Xóa trong state hiện tại
  const lsIdx = (window.lichSuGanGlobal || []).findIndex(l => String(l.idBk) === String(bkId));
  if (lsIdx > -1) {
    const lsItem = window.lichSuGanGlobal[lsIdx];
    (lsItem.originalIds || []).forEach(idGoc => {
      if (idGoc !== 'TUYẾN TỔNG') {
        window.danhSachTuyenDaGanGlobal = (window.danhSachTuyenDaGanGlobal || []).filter(x => String(x) !== String(idGoc));
      }
    });
    window.lichSuGanGlobal.splice(lsIdx, 1);
  }
  delete window.cartGhepTuyen[bkId];

  try {
    await fetch(`${API_BASE}/luu-backup-ghep`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        backupMatches: [{
          ngay: ngayXem, idGoc: 'HỦY GÁN', tenGoc: 'Gỡ trực tiếp trên tuyến',
          tuyenGan: 'HỦY GÁN', idBk: bkId, tenBk: bkName, nguoiGan: nguoiThaoTac
        }],
        loai: window.loaiBackupHienTai
      })
    });
    window._kv2TodayBkDeliTs = 0;
  } catch (e) {}

  ['COT1', 'COT2'].forEach(ca => {
    window.capNhatTrangThaiCotPhai(ca);
    window.capNhatTrangThaiCotTrai(ca);
  });
  capNhatGiaoDienGhepCap();
  if (typeof kv2Notify === 'function') kv2Notify(`🗑️ Đã gỡ BK ${bkName} khỏi tuyến!`, 'info', 2400);
};

window.toggleMoRongBkDock = function() {
  window._kv2BkDockExpanded = !window._kv2BkDockExpanded;
  capNhatGiaoDienGhepCap();
};

function capNhatGiaoDienGhepCap() {
  window.capNhatNutCheDoLuuLienBk();
  const vungGhep = document.getElementById('vungGhepCapBackup');
  if (vungGhep) {
    vungGhep.classList.add('d-none');
    vungGhep.innerHTML = '';
  }

  const activeCarts = Object.values(window.cartGhepTuyen || {}).filter(c => c.routes && c.routes.length > 0);
  const totalSavedBk = (window.lichSuGanGlobal || []).length;
  const tongBkTrongBang = activeCarts.length + totalSavedBk;
  const cntHdr = document.getElementById('cntHeaderTongHopBk');
  if (cntHdr) cntHdr.innerText = String(tongBkTrongBang);

  const dock = document.getElementById('kv2BkFloatingDock');
  if (!dock) return;

  const hasPending = Boolean(window.pendingLeftRoutes && window.pendingLeftRoutes.length > 0);
  const hasDrafts = activeCarts.length > 0;

  // Khi không có tuyến đang chọn dở & không có nháp chưa lưu -> ẨN HOÀN TOÀN thanh đáy để màn hình rộng 100%!
  if (!hasPending && !hasDrafts) {
    dock.classList.add('d-none');
    dock.innerHTML = '';
    return;
  }

  dock.classList.remove('d-none');
  const totalDraftRoutes = activeCarts.reduce((s, c) => s + c.routes.length, 0);

  let expandHtml = '';
  if (hasDrafts && window._kv2BkDockExpanded) {
    expandHtml = `
      <div class="w-100 d-flex flex-wrap gap-1 pb-2 border-bottom" style="max-height:140px; overflow-y:auto;">
        ${activeCarts.map(c => {
          const shortR = c.routes.map(r => r.type === 'WARD' ? r.route : r.name).join(', ');
          return `
            <span class="badge bg-success py-1 px-2 d-inline-flex align-items-center gap-1" style="font-size:11.5px; cursor:pointer;" onclick="window.editCartItem('${c.bkId}')">
              <b>${escapeHtmlOffTip(c.bkName)}</b> (${c.routes.length}: ${escapeHtmlOffTip(shortR.slice(0, 32))})
              <i class="bi bi-x-circle-fill ms-1" onclick="window.xoaKhoiGioGhep('${c.bkId}', event)" title="Xóa"></i>
            </span>`;
        }).join('')}
      </div>`;
  }

  const pendingMiniHtml = hasPending
    ? `<span class="badge bg-warning text-dark border border-warning-subtle py-1 px-2 text-truncate" style="max-width:220px; font-size:11.5px;">
         👆 Chọn ${window.pendingLeftRoutes.length} tuyến → bấm BK
       </span>`
    : '';

  dock.innerHTML = `
    ${expandHtml}
    <div class="w-100 d-flex align-items-center justify-content-between gap-2 flex-wrap">
      <div class="d-flex align-items-center gap-2 flex-wrap" style="min-width:0;">
        ${pendingMiniHtml}
        ${hasDrafts ? `
          <button type="button" class="btn btn-sm btn-outline-dark fw-bold py-1 px-2" style="font-size:12px;" onclick="window.toggleMoRongBkDock()">
            🛒 ${activeCarts.length} BK chưa lưu (${totalDraftRoutes} tuyến) <i class="bi ${window._kv2BkDockExpanded ? 'bi-chevron-down' : 'bi-chevron-up'} ms-1"></i>
          </button>` : ''}
      </div>
      <div class="d-flex align-items-center gap-2 flex-shrink-0 ms-auto">
        ${hasPending ? `<button type="button" class="btn btn-sm btn-outline-secondary fw-bold py-1 px-2" style="font-size:12px;" onclick="window.dongMobileBkBottomSheet(true)">Hủy chọn</button>` : ''}
        ${hasDrafts ? `
          <button type="button" class="btn btn-sm btn-primary fw-bold py-1 px-3 shadow-sm" id="btnThucHienGhep" onclick="thucHienGhepBackup()">
            <i class="bi bi-cloud-arrow-up-fill me-1"></i>Lưu ${activeCarts.length} BK ngay
          </button>` : ''}
      </div>
    </div>`;
}

// KHI BẤM "XÁC NHẬN TẤT CẢ" -> HIỂN THỊ BẢNG XÁC NHẬN LẠI RÕ RÀNG TRƯỚC KHI LƯU
function thucHienGhepBackup() {
if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  const activeCarts = Object.values(window.cartGhepTuyen).filter(c => c.routes && c.routes.length > 0);
  if (activeCarts.length === 0) {
    alert("Chưa có tuyến nào trong giỏ để xác nhận!");
    return;
  }

  let modalEl = document.getElementById('modalConfirmGhepBackup');
  if (!modalEl) {
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalConfirmGhepBackup" tabindex="-1" style="z-index: 1080; background: rgba(0,0,0,0.5);">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header bg-primary text-white py-2">
              <h6 class="modal-title fw-bold mb-0" id="titleConfirmGhepBackup">
                <i class="bi bi-clipboard2-check-fill me-1"></i>XÁC NHẬN LẠI DANH SÁCH GÁN TUYẾN
              </h6>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 bg-light" id="bodyConfirmGhepBackup"></div>
            <div class="modal-footer py-2 bg-white d-flex justify-content-between">
              <button type="button" class="btn btn-secondary btn-sm px-3 fw-bold" data-bs-dismiss="modal">
                <i class="bi bi-arrow-left me-1"></i>Quay lại chỉnh sửa
              </button>
              <button type="button" class="btn btn-success btn-sm px-4 fw-bold shadow-sm" id="btnChotLuuBackupSheet" onclick="window.chotLuuGhepBackupLenSheet()">
                <i class="bi bi-check-circle-fill me-1"></i>Xác nhận & Đẩy lên Sheet
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(div.firstElementChild);
    modalEl = document.getElementById('modalConfirmGhepBackup');
  }

  const ngayXem = window.layNgayXepBackupHienTai();
  const loai = window.loaiBackupHienTai;
  let totalRoutes = 0;

  let htmlBangNguoiGanh = `
    <div class="fw-bold text-primary mb-2" style="font-size:13px;">
      <i class="bi bi-person-badge-fill me-1"></i>1. TỔNG HỢP THEO NGƯỜI GÁNH (1 NGƯỜI GÁNH BAO NHIÊU TUYẾN):
    </div>
    <div class="table-responsive bg-white rounded shadow-sm border mb-3">
      <table class="table table-sm table-bordered align-middle mb-0" style="font-size:12.5px;">
        <thead class="table-primary text-center">
          <tr>
            <th style="width: 45px;">STT</th>
            <th style="min-width: 180px;">Người Đi Gánh (Backup)</th>
            <th style="width: 120px;">Số Tuyến Gánh</th>
            <th class="text-start">Chi Tiết Các Tuyến Đảm Nhận</th>
          </tr>
        </thead>
        <tbody>`;

  let htmlBangChiTietTuyen = `
    <div class="fw-bold text-danger mb-2" style="font-size:13px;">
      <i class="bi bi-signpost-split-fill me-1"></i>2. CHI TIẾT TUYẾN NÀO GÁN CHO AI:
    </div>
    <div class="table-responsive bg-white rounded shadow-sm border">
      <table class="table table-sm table-bordered align-middle mb-0" style="font-size:12.5px;">
        <thead class="table-danger text-center">
          <tr>
            <th style="width: 45px;">STT</th>
            <th>Rider Cần BK (OFF)</th>
            <th>Tuyến Cần Gánh (${loai})</th>
            <th><i class="bi bi-arrow-right"></i> Gán Cho Người Gánh</th>
          </tr>
        </thead>
        <tbody>`;

  let sttTuyen = 1;
  activeCarts.forEach((cart, idx) => {
    totalRoutes += cart.routes.length;
    const danhSachTuyenStr = cart.routes.map((rt, i) => {
      const label = rt.type === 'WARD' ? `<b>${rt.route}</b>` : `<b>${rt.name}</b> (${rt.id}) — <span class="text-danger">${rt.route}</span>`;
      return `${i + 1}. ${label}`;
    }).join('<br>');

    htmlBangNguoiGanh += `
      <tr>
        <td class="text-center text-muted">${idx + 1}</td>
        <td class="fw-bold text-success">${cart.bkName}<br><span class="small text-muted font-monospace">ID: ${cart.bkId}</span></td>
        <td class="text-center"><span class="badge bg-danger fs-6 px-3 py-1">${cart.routes.length} tuyến</span></td>
        <td class="text-start py-2">${danhSachTuyenStr}</td>
      </tr>`;

    cart.routes.forEach(rt => {
      htmlBangChiTietTuyen += `
        <tr>
          <td class="text-center text-muted">${sttTuyen++}</td>
          <td class="fw-bold text-dark">${rt.type === 'WARD' ? 'TUYẾN TỔNG' : `${rt.name} <span class="text-muted font-monospace">(${rt.id})</span>`}</td>
          <td class="fw-semibold text-danger">${rt.route}</td>
          <td class="fw-bold text-success"><i class="bi bi-arrow-right-circle-fill me-1"></i>${cart.bkName} (${cart.bkId})</td>
        </tr>`;
    });
  });

  htmlBangNguoiGanh += `</tbody></table></div>`;
  htmlBangChiTietTuyen += `</tbody></table></div>`;

  document.getElementById('titleConfirmGhepBackup').innerHTML = `
    <i class="bi bi-clipboard2-check-fill me-1"></i>XÁC NHẬN GÁN TUYẾN BACKUP ${loai} — NGÀY ${ngayXem}`;

  document.getElementById('bodyConfirmGhepBackup').innerHTML = `
    <div class="alert alert-info py-2 mb-3 border-info d-flex justify-content-between align-items-center" style="font-size:13px;">
      <span>📅 Ngày điều phối: <b>${ngayXem}</b> | Loại: <b>BACKUP ${loai}</b></span>
      <span>Tổng cộng: <b class="text-primary">${activeCarts.length} người gánh</b> / <b class="text-danger">${totalRoutes} tuyến</b></span>
    </div>
    ${htmlBangNguoiGanh}
    ${htmlBangChiTietTuyen}
  `;

  bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

// HÀM THỰC SỰ ĐẨY DỮ LIỆU LÊN SHEET SAU KHI ĐÃ XÁC NHẬN Ở BẢNG POPUP
window.chotLuuGhepBackupLenSheet = async function() {
if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  const btnConfirm = document.getElementById('btnChotLuuBackupSheet');
  if (btnConfirm) {
    btnConfirm.disabled = true;
    btnConfirm.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Đang lưu lên Sheet...';
  }

  const ngayXem = window.layNgayXepBackupHienTai();
  const backupMatches = [];
  const nguoiThaoTac = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : 'FTE / Admin';

  Object.values(window.cartGhepTuyen).forEach(cartItem => {
    if (cartItem.routes.length === 0) return;

    let allRoutes = [];
    let tuyenGanMap = window.loaiBackupHienTai === 'PICK' ? 'PICK' : 'Quận 2'; 

    cartItem.routes.forEach(rt => {
      backupMatches.push({
        ngay: ngayXem, idGoc: rt.type === 'WARD' ? 'TUYẾN TỔNG' : rt.id,
        tenGoc: rt.name, tuyenGan: rt.route, idBk: cartItem.bkId,
        tenBk: cartItem.bkName, nguoiGan: nguoiThaoTac 
      });

      allRoutes.push(rt.type === 'WARD' ? rt.route : `${rt.name} (${rt.route})`);
      
      if (window.loaiBackupHienTai === 'DELI') {
      if (rt.route.includes('Quận 2')) tuyenGanMap = 'Quận 2';
      else if (rt.route.includes('Quận 4')) tuyenGanMap = 'Quận 4';
      else if (rt.route.includes('Quận 7')) tuyenGanMap = 'Quận 7';
      else if (rt.route.includes('Quận 9')) tuyenGanMap = 'Quận 9';
      else if (rt.route.includes('Bình Thạnh')) tuyenGanMap = 'Bình Thạnh';

        if (rt.type === 'OFF') {
          const oldNote = sessionDraftMap[rt.id]?.note ? `${sessionDraftMap[rt.id].note}, ` : 'Trực bù: ';
          sessionDraftMap[rt.id] = { dates: [ngayXem], loaiOff: "OFF", tuyenBK: "", backup: cartItem.bkName, note: `${oldNote}${cartItem.bkName}` };
        } else if (rt.type === 'WORK') {
          const oldNote = sessionDraftMap[rt.id]?.note ? `${sessionDraftMap[rt.id].note}, ` : 'Hỗ trợ bởi BK: ';
          sessionDraftMap[rt.id] = { dates: [], loaiOff: "OFF", tuyenBK: "", backup: "", note: `${oldNote}${cartItem.bkName}` };
        }
      }
    });

    if (window.loaiBackupHienTai === 'DELI') {
      const noteChoBK = `Hỗ trợ: ${allRoutes.join('; ')}`;
      sessionDraftMap[cartItem.bkId] = { dates: [], loaiOff: "OFF", tuyenBK: tuyenGanMap, backup: "", note: noteChoBK };
    }
  });

  if (backupMatches.length === 0) {
    if (btnConfirm) { btnConfirm.disabled = false; btnConfirm.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i>Xác nhận & Đẩy lên Sheet'; }
    return;
  }

  try {
    await fetch(`${API_BASE}/luu-backup-ghep`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ backupMatches, loai: window.loaiBackupHienTai })
    });
    window._kv2TodayBkDeliTs = 0;
  } catch (error) {}

  // 1. Đánh dấu tuyến đã lưu (Riêng DELI giữ nguyên hiển thị kèm tên BK, KHÔNG ẩn d-none!)
  backupMatches.forEach(m => {
    if (m.idGoc !== 'TUYẾN TỔNG') {
      const tr = document.getElementById(`tr_left_${m.idGoc}`);
      const isOffRow = tr && (tr.classList.contains('tr-left-OFF-COT1') || tr.classList.contains('tr-left-OFF-COT2'));
      if (isOffRow && !window.danhSachTuyenDaGanGlobal.includes(m.idGoc)) {
        window.danhSachTuyenDaGanGlobal.push(m.idGoc);
        if (window.loaiBackupHienTai === 'DELI') {
          tr.classList.add('locked-route', 'kv2-deli-assigned-saved');
          tr.classList.remove('d-none', 'temp-hidden');
        } else {
          tr.classList.add('locked-route', 'd-none');
          tr.classList.remove('table-danger', 'table-primary', 'table-secondary', 'table-success', 'table-warning');
        }
      }
    }
  });

  // 2. Đưa vào lịch sử đã chốt của đúng tab hiện tại
  Object.values(window.cartGhepTuyen).forEach(cartItem => {
    if (cartItem.routes.length === 0) return;
        window.lichSuGanGlobal.push({
      idBk: cartItem.bkId, tenBk: cartItem.bkName,
      routes: cartItem.routes.map(r => r.type === 'WARD' ? r.route : `${r.name} (${r.route})`),
      originalIds: cartItem.routes.map(r => r.type === 'WARD' ? 'TUYẾN TỔNG' : r.id),
      items: cartItem.routes.map(r => ({
        idGoc: r.type === 'WARD' ? 'TUYẾN TỔNG' : r.id,
        tenGoc: r.name,
        tuyenGan: r.route,
        nguoiGan: nguoiThaoTac
      })),
      nguoiGan: nguoiThaoTac
    });

    
    const trBk = document.getElementById(`tr_bk_${cartItem.bkId}`);
    if (trBk) trBk.classList.remove('table-success');
  });

  window.cartGhepTuyen = {};
  window.pendingLeftRoutes = [];
  sessionStorage.removeItem(`KV2_DRAFT_BACKUP_${window.loaiBackupHienTai}`);
  window.activeBkId = null;
  window.isIsolationMode = false;
  
  ['COT1', 'COT2'].forEach(ca => {
    window.capNhatTrangThaiCotPhai(ca);
    window.capNhatTrangThaiCotTrai(ca);
  });
  capNhatGiaoDienGhepCap();

  if (btnConfirm) { 
    btnConfirm.disabled = false; 
    btnConfirm.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i>Xác nhận & Đẩy lên Sheet'; 
  }

  const modalConfirmEl = document.getElementById('modalConfirmGhepBackup');
  if (modalConfirmEl) bootstrap.Modal.getInstance(modalConfirmEl)?.hide();

  if (window.loaiBackupHienTai === 'DELI' && document.getElementById('modalDangKyAllRider')?.classList.contains('show')) {
    renderTableNewOff(true);
  }
  
  const sheetTb = window.loaiBackupHienTai === 'PICK' ? 'KV2 PICK' : 'KV2 DELI';
  kv2Notify(`✅ Đã lưu thành công ${backupMatches.length} lượt gán tuyến lên Sheet ${sheetTb}!`, 'success');
};


// --- Modal Bang Tong Hop Tuyen Backup Da Xep ---
// =======================================================================
// ======= 1. MODAL XEM BẢNG TỔNG HỢP TUYẾN BACKUP ĐÃ XẾP CHO AI =========
// =======================================================================

function damBaoModalTongHopBackupDaXep() {
  let modalEl = document.getElementById('modalTongHopBangBackup');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalTongHopBangBackup" tabindex="-1" aria-hidden="true" style="z-index: 1090; background: rgba(15,23,42,0.55);">
        <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable" style="max-width: 96vw;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
            <div class="modal-header bg-dark text-white py-2 px-3">
              <div>
                <h6 class="modal-title fw-bold mb-0" id="titleModalTongHopBangBk">
                  <i class="bi bi-table text-warning me-2"></i>BẢNG TỔNG HỢP TUYẾN BACKUP ĐÃ XẾP
                </h6>
                <div class="small opacity-75" id="subTitleModalTongHopBangBk" style="font-size:11.5px;"></div>
              </div>
              <button type="button" class="btn-close btn-close-white" onclick="window.dongModalTongHopBackupDaXep()"></button>
            </div>

            <div class="px-3 py-2 bg-white border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div class="btn-group btn-group-sm" role="group" id="grpFilterTongHopBk">
                <button type="button" class="btn btn-dark fw-bold" data-f="ALL" onclick="window.chonFilterTongHopBk('ALL')">Tất cả</button>
                <button type="button" class="btn btn-outline-danger fw-bold" data-f="BT" onclick="window.chonFilterTongHopBk('BT')">📍 BK Bình Thạnh</button>
                <button type="button" class="btn btn-outline-success fw-bold" data-f="CHUNG" onclick="window.chonFilterTongHopBk('CHUNG')">BK Chung</button>
                <button type="button" class="btn btn-outline-primary fw-bold" data-f="COT1" onclick="window.chonFilterTongHopBk('COT1')">COT 1</button>
                <button type="button" class="btn btn-outline-warning text-dark fw-bold" data-f="COT2" onclick="window.chonFilterTongHopBk('COT2')">COT 2</button>
              </div>
              <div class="d-flex align-items-center gap-2">
                <input type="text" id="txtSearchTongHopBk" class="form-control form-control-sm" style="width:200px;" placeholder="🔍 Tìm tên BK, RD, phường..." oninput="window.renderBangTongHopBackupDaXep()">
                <button type="button" class="btn btn-sm btn-success fw-bold" onclick="window.copyBangTongHopBackupZalo()">
                  <i class="bi bi-clipboard-check me-1"></i>Copy gửi Zalo
                </button>
              </div>
            </div>

            <div class="modal-body p-2 p-md-3 bg-light" id="bodyModalTongHopBangBk" style="max-height: 68vh;"></div>

            <div class="modal-footer bg-white border-top py-2 px-3 d-flex justify-content-between align-items-center">
              <div class="small text-muted" id="footerModalTongHopBangBk"></div>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" onclick="window.dongModalTongHopBackupDaXep()">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalTongHopBangBackup');
  }
  return modalEl;
}

window.dongModalTongHopBackupDaXep = function() {
  const modalEl = document.getElementById('modalTongHopBangBackup');
  if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
  if (document.getElementById('modalChiTietBackup')?.classList.contains('show')) {
    setTimeout(() => document.body.classList.add('modal-open'), 150);
  }
};

window.chonFilterTongHopBk = function(fKey) {
  window._kv2BangTongHopBkFilter = fKey;
  document.querySelectorAll('#grpFilterTongHopBk button').forEach(btn => {
    const k = btn.getAttribute('data-f');
    const act = k === fKey;
    if (k === 'ALL') btn.className = `btn fw-bold ${act ? 'btn-dark' : 'btn-outline-dark'}`;
    else if (k === 'BT') btn.className = `btn fw-bold ${act ? 'btn-danger text-white' : 'btn-outline-danger'}`;
    else if (k === 'CHUNG') btn.className = `btn fw-bold ${act ? 'btn-success text-white' : 'btn-outline-success'}`;
    else if (k === 'COT1') btn.className = `btn fw-bold ${act ? 'btn-primary text-white' : 'btn-outline-primary'}`;
    else btn.className = `btn fw-bold ${act ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'}`;
  });
  window.renderBangTongHopBackupDaXep();
};

function layDanhSachDongTongHopBackup() {
  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  const rows = [];

  const pushEntry = (idBk, tenBk, idGoc, tenGoc, tuyenGan, nguoiGan, trangThai) => {
        const bkInfo = rdList.find(r => String(r.id).trim() === String(idBk).trim()) || null;
    const bkGrp = bkInfo
      ? layNhomBackupRider(bkInfo)
      : { key: 'BK_CHUNG', label: 'BK Chung', shortBadge: 'BK Chung', note: '', isQuanBK: true };
    const caBk = bkInfo?.ca || '';
    const zoneHub = traCuuZoneVaHubChoTuyen(idGoc, tenGoc, tuyenGan);
    const rdGoc = zoneHub.rdGoc;
    rows.push({
      idBk: String(idBk || '').trim(),
      tenBk: tenBk || bkInfo?.name || idBk,
      caBk: caBk || rdGoc?.ca || '—',
      isBkBT: !bkGrp.isQuanBK,
      bkGrp,

      idGoc: String(idGoc || '').trim(),
      tenGoc: tenGoc || rdGoc?.name || 'TUYẾN TỔNG',
      tuyenGan: tuyenGan || (rdGoc ? `${rdGoc.quanDeli} (P.${rdGoc.phuongDeli || '-'})` : '—'),
      zoneHub,
      nguoiGan: nguoiGan || '—',
      trangThai
    });
  };

  // 1. Các tuyến ĐÃ LƯU trên Sheet
  (window.lichSuGanGlobal || []).forEach(ls => {
    if (Array.isArray(ls.items) && ls.items.length > 0) {
      ls.items.forEach(it => pushEntry(ls.idBk, ls.tenBk, it.idGoc, it.tenGoc, it.tuyenGan, it.nguoiGan || ls.nguoiGan, 'Đã lưu Sheet'));
    } else {
      (ls.routes || []).forEach((rtStr, idx) => {
        const idG = (ls.originalIds && ls.originalIds[idx]) ? ls.originalIds[idx] : '';
        pushEntry(ls.idBk, ls.tenBk, idG, '', rtStr, ls.nguoiGan, 'Đã lưu Sheet');
      });
    }
  });

  // 2. Các tuyến ĐANG CHỌN trong giỏ (chưa bấm Lưu)
  Object.values(window.cartGhepTuyen || {}).forEach(cart => {
    (cart.routes || []).forEach(rt => {
      pushEntry(cart.bkId, cart.bkName, rt.type === 'WARD' ? 'TUYẾN TỔNG' : rt.id, rt.name, rt.route, 'Đang chọn', 'Chưa lưu (Trong giỏ)');
    });
  });

  return rows;
}

window.moModalTongHopBackupDaXep = async function() {
  const modalEl = damBaoModalTongHopBackupDaXep();
  const bodyEl = document.getElementById('bodyModalTongHopBangBk');
  if (typeof window.kv2ShowStackedModal === 'function') window.kv2ShowStackedModal(modalEl);
  else bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: false }).show();
  if (bodyEl) {
    bodyEl.innerHTML = '<div class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tổng hợp tuyến Backup &amp; tra cứu Hub trả hàng...</div>';
  }
  await layDuLieuHubToHubCached();

    const activeFilter = (window.activeBkGroupFilter?.COT2 && window.activeBkGroupFilter.COT2 !== 'ALL')
    ? window.activeBkGroupFilter.COT2
    : ((window.activeBkGroupFilter?.COT1 && window.activeBkGroupFilter.COT1 !== 'ALL') ? window.activeBkGroupFilter.COT1 : 'ALL');
  window.chonFilterTongHopBk(activeFilter);

};

window.renderBangTongHopBackupDaXep = function() {
  const bodyEl = document.getElementById('bodyModalTongHopBangBk');
  const titleEl = document.getElementById('titleModalTongHopBangBk');
  const subEl = document.getElementById('subTitleModalTongHopBangBk');
  const footerEl = document.getElementById('footerModalTongHopBangBk');
  if (!bodyEl) return;

  const ngayXem = window.layNgayXepBackupHienTai();
  const loai = window.loaiBackupHienTai || 'DELI';
  const fKey = window._kv2BangTongHopBkFilter || 'ALL';
  const kw = (document.getElementById('txtSearchTongHopBk')?.value || '').trim().toLowerCase();

    const allRows = layDanhSachDongTongHopBackup();

  // Tự động dựng lại thanh nút lọc theo đúng các loại BK có trong bảng tổng hợp
  const grpBar = document.getElementById('grpFilterTongHopBk');
  if (grpBar) {
    const dynGroups = {};
    allRows.forEach(r => { if (r.bkGrp) dynGroups[r.bkGrp.key] = r.bkGrp; });
    const dynList = Object.values(dynGroups).sort((a, b) => (a.isQuanBK !== b.isQuanBK ? (a.isQuanBK ? -1 : 1) : a.label.localeCompare(b.label, 'vi')));
    const safeBtn = (k, lbl, actCls, outCls) => {
      const act = fKey === k;
      return `<button type="button" class="btn fw-bold ${act ? actCls : outCls}" data-f="${escapeHtmlOffTip(k)}" onclick="window.chonFilterTongHopBk('${k.replace(/'/g, "\\'")}')">${lbl}</button>`;
    };
    grpBar.innerHTML =
      safeBtn('ALL', 'Tất cả', 'btn-dark', 'btn-outline-dark') +
      dynList.map(g => safeBtn(g.key, escapeHtmlOffTip(g.label), g.isQuanBK ? 'btn-success text-white' : 'btn-danger text-white', g.isQuanBK ? 'btn-outline-success' : 'btn-outline-danger')).join('') +
      safeBtn('COT1', 'COT 1', 'btn-primary text-white', 'btn-outline-primary') +
      safeBtn('COT2', 'COT 2', 'btn-warning text-dark', 'btn-outline-warning text-dark');
  }

  const filtered = allRows.filter(r => {
    if (fKey === 'COT1' && !String(r.caBk).includes('1')) return false;
    else if (fKey === 'COT2' && !String(r.caBk).includes('2')) return false;
    else if (fKey !== 'ALL' && fKey !== 'COT1' && fKey !== 'COT2' && r.bkGrp?.key !== fKey) return false;
    if (kw) {
      const hay = `${r.tenBk} ${r.idBk} ${r.bkGrp?.label || ''} ${r.bkGrp?.note || ''} ${r.tenGoc} ${r.idGoc} ${r.tuyenGan} ${(r.zoneHub.zones || []).join(' ')} ${(r.zoneHub.hubs || []).map(h => h.hubTraHang).join(' ')}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });


  window._kv2LastFilteredSummaryBkRows = filtered;

  const uniqueBkCount = new Set(filtered.map(r => r.idBk)).size;
  if (titleEl) {
    titleEl.innerHTML = `<i class="bi bi-table text-warning me-2"></i>TỔNG HỢP TUYẾN BACKUP ${loai} — NGÀY ${escapeHtmlOffTip(ngayXem)}`;
  }
  if (subEl) {
    subEl.innerText = `Tổng hiển thị: ${uniqueBkCount} Backup đảm nhận ${filtered.length} tuyến (Tự động dò Mã Zone → Hub trả hàng)`;
  }
  if (footerEl) {
    footerEl.innerText = `Tổng toàn bảng: ${allRows.length} tuyến • Đang lọc hiển thị: ${filtered.length} tuyến`;
  }

  if (filtered.length === 0) {
    bodyEl.innerHTML = '<div class="text-center py-5 text-muted bg-white rounded border">Chưa có tuyến Backup nào được xếp trong mục lọc này.</div>';
    return;
  }

  const rowsHtml = filtered.map((r, idx) => {
    const caBadge = String(r.caBk).includes('2')
      ? '<span class="badge badge-cot2">COT 2</span>'
      : (String(r.caBk).includes('1') ? '<span class="badge badge-cot1">COT 1</span>' : '<span class="badge bg-secondary">—</span>');
        const grpBadge = r.bkGrp?.isQuanBK
      ? `<span class="badge bg-success ms-1" style="font-size:10px;">${escapeHtmlOffTip(r.bkGrp.shortBadge)}</span>`
      : `<span class="badge bg-warning text-dark ms-1" style="font-size:10px;">${escapeHtmlOffTip(r.bkGrp?.shortBadge || 'BK')}</span>${r.bkGrp?.note ? `<span class="badge bg-secondary-subtle text-dark border ms-1" style="font-size:9.5px;">${escapeHtmlOffTip(r.bkGrp.note)}</span>` : ''}`;

    const stBadge = r.trangThai === 'Đã lưu Sheet'
      ? '<span class="badge bg-success-subtle text-success border border-success-subtle">🔒 Đã lưu</span>'
      : '<span class="badge bg-warning text-dark">⏳ Trong giỏ</span>';

    return `
      <tr>
        <td class="text-muted small">${idx + 1}</td>
        <td>${caBadge}</td>
        <td class="text-start">
          <div class="fw-bold ${r.isBkBT ? 'text-danger' : 'text-success'}">${escapeHtmlOffTip(r.tenBk)}${grpBadge}</div>
          <div class="small text-muted font-monospace">ID: ${escapeHtmlOffTip(r.idBk)}</div>
        </td>
        <td class="text-start">
          <div class="fw-bold text-dark">${escapeHtmlOffTip(r.tenGoc)} ${r.idGoc && r.idGoc !== 'TUYẾN TỔNG' ? `<span class="text-muted font-monospace fw-normal">(${escapeHtmlOffTip(r.idGoc)})</span>` : ''}</div>
          <div class="small text-primary fw-semibold"><i class="bi bi-geo-alt-fill me-1"></i>${escapeHtmlOffTip(r.tuyenGan)}</div>
        </td>
        <td class="text-start">${renderHtmlZoneVaHub(r.zoneHub)}</td>
        <td>${stBadge}</td>
        <td class="small text-muted">${escapeHtmlOffTip(r.nguoiGan)}</td>
      </tr>`;
  }).join('');

  bodyEl.innerHTML = `
    <div class="table-responsive bg-white rounded border shadow-sm">
      <table class="table table-sm table-bordered table-hover align-middle text-center mb-0" style="font-size: 12.5px;">
        <thead class="sticky-top">
          <tr>
            <th style="width: 38px;">STT</th>
            <th style="width: 72px;">Ca</th>
            <th class="text-start" style="min-width: 190px;">Backup Đi Gánh</th>
            <th class="text-start" style="min-width: 210px;">Thế Tuyến Cho Rider / Khu Vực</th>
            <th class="text-start" style="min-width: 240px;">Mã Zone &amp; Hub Trả Hàng</th>
            <th style="width: 96px;">Trạng Thái</th>
            <th style="width: 125px;">Người Xếp</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;
};

window.copyBangTongHopBackupZalo = function() {
  const rows = window._kv2LastFilteredSummaryBkRows || [];
  if (rows.length === 0) return kv2Notify('Không có dữ liệu để sao chép!', 'warning');
  const ngayXem = window.layNgayXepBackupHienTai();
  const loai = window.loaiBackupHienTai || 'DELI';
  const lines = [`📋 TỔNG HỢP XẾP BACKUP ${loai} — NGÀY ${ngayXem} (${rows.length} tuyến):`];
  rows.forEach((r, idx) => {
    const zTxt = r.zoneHub.zones.length > 0 ? ` | Zone: ${r.zoneHub.zones.join(', ')}` : '';
    const hTxt = r.zoneHub.hubs.length > 0 ? ` | Hub trả: ${r.zoneHub.hubs.map(h => `${h.hubTraHang}${h.maTram ? ' (' + h.maTram + ')' : ''}`).join('; ')}` : '';
    lines.push(`${idx + 1}. [${r.caBk}] ${r.tenBk} (${r.idBk}) ➔ ${r.tenGoc} - ${r.tuyenGan}${zTxt}${hTxt}`);
  });
  navigator.clipboard.writeText(lines.join('\n'))
    .then(() => kv2Notify(`✅ Đã sao chép ${rows.length} dòng tổng hợp tuyến Backup! Dán thẳng vào Zalo (Ctrl + V) để gửi.`, 'success'))
    .catch(() => kv2Notify('❌ Không thể sao chép tự động, vui lòng thử lại!', 'danger'));
};
