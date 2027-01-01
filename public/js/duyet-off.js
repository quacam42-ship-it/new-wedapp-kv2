// ================= MODULE DUYỆT ĐƠN OFF & PREVIEW TUẦN SAU (STAFF LAZY-LOAD) =================
window._duyetOffAllList = [];
window._duyetOffTriageFilter = 'ALL'; // ALL | CHO | NEED_INFO | CONFLICT | OVER_LIMIT | DOT_XUAT | PHEP | FULL | SWAP_CANCEL
window._duyetOffCaFilter = 'ALL';
window._duyetOffQuanFilter = 'ALL';
window._duyetOffTuanFilter = 'ALL'; // ALL | THIS_WEEK | NEXT_WEEK | OTHER
window._duyetOffSortMode = 'NEWEST'; // NEWEST | OLDEST | QUAN | DATE
window._duyetOffSearchQuery = '';

function boDauChuoiLocOff(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}

function layTapNgayTuanHienTaiVaTuanSauVN() {
  const today = layNgayHomNayVNClient();
  const dow = today.getDay();
  const diffMon = dow === 0 ? -6 : (1 - dow);
  const monThis = new Date(today.getFullYear(), today.getMonth(), today.getDate() + diffMon);
  const thisSet = new Set();
  const nextSet = new Set();
  for (let i = 0; i < 7; i++) {
    const d1 = new Date(monThis.getFullYear(), monThis.getMonth(), monThis.getDate() + i);
    const d2 = new Date(monThis.getFullYear(), monThis.getMonth(), monThis.getDate() + 7 + i);
    thisSet.add(`${String(d1.getDate()).padStart(2, '0')}/${String(d1.getMonth() + 1).padStart(2, '0')}`);
    nextSet.add(`${String(d2.getDate()).padStart(2, '0')}/${String(d2.getMonth() + 1).padStart(2, '0')}`);
  }
  return { thisSet, nextSet };
}

window.chonBoLocDuyetOff = function(filterKey) {
  window._duyetOffTriageFilter = filterKey || 'ALL';
  window.renderBangDuyetOffDaLoc();
};

window.capNhatBoLocMoRongDuyetOff = function() {
  window._duyetOffCaFilter = document.getElementById('selDuyetOffCa')?.value || 'ALL';
  window._duyetOffQuanFilter = document.getElementById('selDuyetOffQuan')?.value || 'ALL';
  window._duyetOffTuanFilter = document.getElementById('selDuyetOffTuan')?.value || 'ALL';
  window._duyetOffSortMode = document.getElementById('selDuyetOffSort')?.value || 'NEWEST';
  window.renderBangDuyetOffDaLoc();
};

window.xoaBoLocDuyetOff = function() {
  window._duyetOffTriageFilter = 'ALL';
  window._duyetOffCaFilter = 'ALL';
  window._duyetOffQuanFilter = 'ALL';
  window._duyetOffTuanFilter = 'ALL';
  window._duyetOffSortMode = 'NEWEST';
  window._duyetOffSearchQuery = '';
  const elCa = document.getElementById('selDuyetOffCa'); if (elCa) elCa.value = 'ALL';
  const elQ = document.getElementById('selDuyetOffQuan'); if (elQ) elQ.value = 'ALL';
  const elT = document.getElementById('selDuyetOffTuan'); if (elT) elT.value = 'ALL';
  const elS = document.getElementById('selDuyetOffSort'); if (elS) elS.value = 'NEWEST';
  const elKw = document.getElementById('inpSearchDuyetOff'); if (elKw) elKw.value = '';
  window.renderBangDuyetOffDaLoc();
};

window.timKiemTrongDuyetOff = function(val) {
  window._duyetOffSearchQuery = (val || '').trim().toLowerCase();
  window.renderBangDuyetOffDaLoc();
};

window.renderBangDuyetOffDaLoc = function() {
  const tbody = document.getElementById('tbodyDanhSachXinOff');
  if (!tbody) return;
  const rdListRef = (typeof ridersData !== 'undefined' && ridersData.length > 0)
    ? ridersData
    : (window.ridersData || []);
  const rdByIdMap = new Map();
  rdListRef.forEach(r => rdByIdMap.set(String(r.id || '').trim(), r));
  const rawAllItems = window._duyetOffAllList || [];
  const fteScopeActive = Boolean(window.kv2FteDistrictScope && typeof window.kv2FteDistrictScope.isScopeActive === 'function' && window.kv2FteDistrictScope.isScopeActive());
  const allItems = fteScopeActive
    ? rawAllItems.filter(it => {
        const rdInfo = rdByIdMap.get(String(it.riderId || '').trim());
        const qVal = rdInfo ? (rdInfo.quanDeli || rdInfo.quanPick || '') : (it.quanDeli || '');
        return !qVal || window.kv2FteDistrictScope.matchesDistrict(qVal);
      })
    : rawAllItems;
  const { thisSet: thisWeekDDMMSet, nextSet: nextWeekDDMMSet } = layTapNgayTuanHienTaiVaTuanSauVN();

  const laDonLamFullClient = (itOrNgay, lyDoOpt) => {
    const nn = String(typeof itOrNgay === 'object' ? (itOrNgay?.ngayNghi || '') : (itOrNgay || '')).trim().toUpperCase();
    const ld = String(typeof itOrNgay === 'object' ? (itOrNgay?.lyDo || '') : (lyDoOpt || '')).trim().toUpperCase();
    if (nn.startsWith('FULL')) return true;
    if (!ld.includes('[LÀM FULL]')) return false;
    // Nếu Rider đã đổi từ FULL sang ngày OFF cụ thể (VD: "09/01") thì KHÔNG còn là đơn Làm FULL nữa!
    if (/\[ĐỔI NGÀY OFF:[^\]]*(?:➔|->|→)/i.test(ld) && /\d{1,2}\/\d{1,2}/.test(nn)) return false;
    return !/\d{1,2}\/\d{1,2}/.test(nn);
  };
  window.laDonLamFullClient = laDonLamFullClient;

  const isItemNeedInfo = (it) => String(it.trangThai || '').toLowerCase().includes('bổ sung');
  const isItemMeetFte = (it) => String(it.trangThai || '').toLowerCase().includes('gặp fte') || String(it.yeuCauBoSung || '').includes('[VÔ BÀN GẶP FTE');
  const isItemWaitingApprove = (it) => !isItemNeedInfo(it);
  const isItemSupplemented = (it) => !isItemNeedInfo(it) && (String(it.yeuCauBoSung || '').includes('[ĐÃ BỔ SUNG') || String(it.yeuCauBoSung || '').includes('[VÔ BÀN GẶP FTE'));
  const isItemFull = (it) => laDonLamFullClient(it);
  const isItemSwapOrCancel = (it) => {
    const ng = String(it.ngayNghi || '').toUpperCase();
    const ld = String(it.lyDo || '').toUpperCase();
    return ng.includes('HỦY OFF') || ng.includes('ĐỔI') || ld.includes('[LÀM BÙ') || ld.includes('[ĐỔI NGÀY OFF');
  };
  const isItemConflict = (it) => Boolean(it.hasSlotConflictTag || String(it.lyDo || '').toUpperCase().includes('TRÙNG SLOT'));
  const isItemOverLimit = (it) => Boolean(it.hasOverLimitTag || Number(it.soNgayOffTuanCuaDon || 0) >= 2 || String(it.lyDo || '').toUpperCase().includes('VƯỢT 1 NGÀY'));
  const isItemDotXuat = (it) => {
    if (isItemFull(it) || isItemSwapOrCancel(it)) return false;
    const hl = String(it.hopLe || '').toLowerCase();
    return hl.includes('đột xuất') || hl.includes('trong tuần') || hl.includes('trong ngày') || kiemTraDonTrongTuanGuiClient(it.ngayNghi, it.timestamp);
  };
  const isItemPhep = (it) => String(it.lyDo || '').toUpperCase().includes('[OFF PHÉP]');

  const getItemWeekBucket = (it) => {
    const mDates = String(it.ngayNghi || '').match(/\d{1,2}[\/\-]\d{1,2}/g) || [];
    const norm = mDates.map(s => {
      const p = s.split(/[\/\-]/);
      return `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
    });
    if (norm.some(d => nextWeekDDMMSet.has(d))) return 'NEXT_WEEK';
    if (norm.some(d => thisWeekDDMMSet.has(d))) return 'THIS_WEEK';
    return 'OTHER';
  };

  const cntAll = allItems.length;
  const cntCho = allItems.filter(isItemWaitingApprove).length;
  const cntNeedInfo = allItems.filter(isItemNeedInfo).length;
  const cntConflict = allItems.filter(isItemConflict).length;
  const cntOver = allItems.filter(isItemOverLimit).length;
  const cntDotXuat = allItems.filter(isItemDotXuat).length;
  const cntPhep = allItems.filter(isItemPhep).length;
  const cntFull = allItems.filter(isItemFull).length;
  const cntSwapCancel = allItems.filter(isItemSwapOrCancel).length;

  const triageBar = document.getElementById('barLocNhanhDuyetOff');
  if (triageBar) {
    const act = window._duyetOffTriageFilter || 'ALL';
    const mkBtn = (key, label, cnt, toneCls) => `
      <button type="button" class="kv2-chip ${toneCls} ${act === key ? 'is-active' : ''}" onclick="window.chonBoLocDuyetOff('${key}')">
        ${label} <span class="badge ${act === key ? 'bg-light text-dark' : 'bg-secondary'} ms-1">${cnt}</span>
      </button>`;
    triageBar.innerHTML = [
      mkBtn('ALL', 'Tất cả', cntAll, ''),
      mkBtn('CHO', '⏳ Chờ duyệt', cntCho, 'chip-blue'),
      mkBtn('NEED_INFO', '📝 Chờ bổ sung', cntNeedInfo, 'chip-amber'),
      mkBtn('CONFLICT', '🚨 Trùng slot', cntConflict, 'chip-red'),
      mkBtn('OVER_LIMIT', '📌 Vượt 1 ngày/tuần', cntOver, 'chip-amber'),
      mkBtn('DOT_XUAT', '⚡ OFF đột xuất', cntDotXuat, 'chip-red'),
      mkBtn('PHEP', '📋 OFF Phép', cntPhep, 'chip-blue'),
      mkBtn('FULL', '💚 Làm FULL', cntFull, 'chip-green'),
      mkBtn('SWAP_CANCEL', '🔁 Đổi / Hủy OFF', cntSwapCancel, 'chip-blue')
    ].join('');
  }

  let filtered = allItems.slice();
  const f = window._duyetOffTriageFilter || 'ALL';
  if (f === 'CHO') filtered = filtered.filter(isItemWaitingApprove);
  else if (f === 'NEED_INFO') filtered = filtered.filter(isItemNeedInfo);
  else if (f === 'CONFLICT') filtered = filtered.filter(isItemConflict);
  else if (f === 'OVER_LIMIT') filtered = filtered.filter(isItemOverLimit);
  else if (f === 'DOT_XUAT') filtered = filtered.filter(isItemDotXuat);
  else if (f === 'PHEP') filtered = filtered.filter(isItemPhep);
  else if (f === 'FULL') filtered = filtered.filter(isItemFull);
  else if (f === 'SWAP_CANCEL') filtered = filtered.filter(isItemSwapOrCancel);

  const caF = window._duyetOffCaFilter || 'ALL';
  const quanF = window._duyetOffQuanFilter || 'ALL';
  const tuanF = window._duyetOffTuanFilter || 'ALL';
  const sortMode = window._duyetOffSortMode || 'NEWEST';

  if (caF !== 'ALL') {
    filtered = filtered.filter(it => {
      const rdInfo = rdByIdMap.get(String(it.riderId || '').trim());
      return String(rdInfo?.ca || '').toUpperCase().includes(caF);
    });
  }
  if (quanF !== 'ALL') {
    filtered = filtered.filter(it => {
      const rdInfo = rdByIdMap.get(String(it.riderId || '').trim());
      if (!rdInfo) return false;
      return typeof khopQuanPreview === 'function'
        ? khopQuanPreview(rdInfo, quanF)
        : String(rdInfo.quanDeli || '').toLowerCase().includes(quanF.toLowerCase());
    });
  }
  if (tuanF !== 'ALL') {
    filtered = filtered.filter(it => getItemWeekBucket(it) === tuanF);
  }

  const qRaw = (window._duyetOffSearchQuery || '').trim();
  if (qRaw) {
    const qNorm = boDauChuoiLocOff(qRaw);
    filtered = filtered.filter(it => {
      const rdInfo = rdByIdMap.get(String(it.riderId || '').trim());
      const hay = boDauChuoiLocOff(`${it.riderId} ${it.riderName} ${it.ngayNghi} ${it.lyDo} ${it.nguoiDuyet || ''} ${it.yeuCauBoSung || ''} ${rdInfo?.ca || ''} ${rdInfo?.quanDeli || ''} ${rdInfo?.phuongDeli || ''}`);
      return hay.includes(qNorm);
    });
  }

  if (sortMode === 'OLDEST') {
    filtered.reverse();
  } else if (sortMode === 'QUAN') {
    filtered.sort((a, b) => {
      const ra = rdByIdMap.get(String(a.riderId || '').trim()) || {};
      const rb = rdByIdMap.get(String(b.riderId || '').trim()) || {};
      const qa = `${ra.quanDeli || 'zzz'}|${ra.ca || ''}|${ra.phuongDeli || ''}|${a.riderName || ''}`;
      const qb = `${rb.quanDeli || 'zzz'}|${rb.ca || ''}|${rb.phuongDeli || ''}|${b.riderName || ''}`;
      return qa.localeCompare(qb, 'vi');
    });
  } else if (sortMode === 'DATE') {
    const dateKey = (it) => {
      const m = String(it.ngayNghi || '').match(/(\d{1,2})[\/\-](\d{1,2})/);
      if (!m) return 9999;
      const d = Number(m[1]), mo = Number(m[2]);
      return (mo === 1 ? 13 : mo) * 100 + d;
    };
    filtered.sort((a, b) => dateKey(a) - dateKey(b));
  }

  const hasActiveFilter = f !== 'ALL' || caF !== 'ALL' || quanF !== 'ALL' || tuanF !== 'ALL' || Boolean(qRaw) || sortMode !== 'NEWEST';
  const lblCnt = document.getElementById('lblDuyetOffFilterCount');
  if (lblCnt) {
    lblCnt.innerHTML = hasActiveFilter
      ? `Hiện <b class="text-primary">${filtered.length}</b> / ${cntAll} đơn`
      : `Tổng <b>${cntAll}</b> đơn`;
  }
  const btnReset = document.getElementById('btnResetDuyetOffFilter');
  if (btnReset) btnReset.classList.toggle('d-none', !hasActiveFilter);

  const mobileWrap = document.getElementById('mobileCardsDanhSachXinOff');
  if (filtered.length === 0) {
    const emptyMsg = cntAll === 0 ? 'Tuyệt vời! Không còn đơn nào chờ duyệt.' : 'Không có đơn nào khớp bộ lọc đang chọn.';
    tbody.innerHTML = `<tr><td colspan="12" class="text-center py-4 text-muted">${emptyMsg}</td></tr>`;
    if (mobileWrap) mobileWrap.innerHTML = `<div class="bg-white rounded-3 border p-4 text-center text-muted small">${emptyMsg}</div>`;
    return;
  }

  let html = '';
  let mobileHtml = '';
  filtered.forEach(item => {
    const rdInfo = rdListRef.find(r => String(r.id).trim() === String(item.riderId).trim());
    const caStr = (rdInfo && rdInfo.ca) ? rdInfo.ca.trim() : '—';
    const caBadgeClass = caStr.includes('1') ? 'badge-cot1' : (caStr.includes('2') ? 'badge-cot2' : 'bg-secondary');
    const caHtml = caStr !== '—'
      ? `<span class="badge ${caBadgeClass}">${caStr}</span>`
      : '<span class="text-muted">—</span>';

    const quanDeliStr = (rdInfo && rdInfo.quanDeli) ? rdInfo.quanDeli.trim() : '—';
    const isBK = quanDeliStr.toUpperCase().includes('BK') || (rdInfo && rdInfo.isBackup);
    const quanHtml = isBK
      ? `<span class="badge bg-success-subtle text-success border border-success-subtle fw-bold">${quanDeliStr}</span>`
      : `<span class="fw-semibold text-primary">${quanDeliStr}</span>`;

    const phuongDeliStr = (rdInfo && rdInfo.phuongDeli && rdInfo.phuongDeli !== '-')
      ? rdInfo.phuongDeli.trim()
      : '—';

    if (item.hinhAnh) window._duyetOffImgMap[item.rowIndex] = item.hinhAnh;
    const anhHtml = item.hinhAnh
      ? `<button type="button" class="btn btn-xs btn-primary py-0 px-2 fw-bold" onclick="window.xemAnhDuyetOffTheoRow(${item.rowIndex})">Xem Ảnh</button>`
      : '<span class="text-muted small">Không</span>';

    const isTrongTuanGui = kiemTraDonTrongTuanGuiClient(item.ngayNghi, item.timestamp);
    const isRealFullNow = isItemFull(item);
    const rawHopLe = String(item.hopLe || '').trim();
    const rawLyDoStr = String(item.lyDo || '').trim();
    const rawBoSungStr = String(item.yeuCauBoSung || '').trim();
    const mChgArrow = (rawLyDoStr + ' ' + rawBoSungStr).match(/\[Đổi ngày OFF:\s*([^\]]+?)\s*(?:➔|->|→)\s*([^\]]+?)\]/i);
    const changedFromTxt = mChgArrow ? mChgArrow[1].trim() : '';
    const changedToTxt = mChgArrow ? mChgArrow[2].trim() : '';
    const changedFromFull = Boolean(changedFromTxt && /FULL/i.test(changedFromTxt) && !isRealFullNow);

    let hopLeDisplay = rawHopLe || '—';
    if (!isRealFullNow && rawHopLe.toLowerCase().includes('full')) {
      hopLeDisplay = 'Đã đổi sang ngày OFF';
    } else if (isTrongTuanGui && !rawHopLe.toLowerCase().includes('đột xuất') && !isRealFullNow) {
      hopLeDisplay = 'OFF đột xuất (Trong tuần)';
    }
    const hopLeLower = hopLeDisplay.toLowerCase();
    const hopLeBadge = hopLeLower.includes('đột xuất') || hopLeLower.includes('gấp') || hopLeLower.includes('trong tuần')
      ? 'bg-danger'
      : (hopLeLower.includes('đã đổi') ? 'bg-primary' : (hopLeLower.includes('hợp lệ') || hopLeLower.includes('full') ? 'bg-success' : 'bg-warning text-dark'));
    window._duyetOffItemsMap[item.rowIndex] = item;
    const safeRdIdPrev = String(item.riderId || '').replace(/'/g, "\\'");
    const safeNgayPrev = String(item.ngayNghi || '').replace(/'/g, "\\'");
    const ngayNghiKemThu = dinhDangChuoiNgayNghiKemThu(item.ngayNghi, item.timestamp);
    const ngayNghiCellHtml = changedFromTxt
      ? `<div class="text-muted text-decoration-line-through" style="font-size:10.5px; line-height:1.2;">${escapeHtmlOffTip(changedFromTxt)}</div>
         <div class="fw-bold text-danger" style="line-height:1.3;">➔ ${escapeHtmlOffTip(ngayNghiKemThu)}</div>`
      : `<div class="fw-bold text-danger">${escapeHtmlOffTip(ngayNghiKemThu)}</div>`;

    const needInfo = isItemNeedInfo(item);
    const meetFte = isItemMeetFte(item);
    const supplemented = isItemSupplemented(item);
    const fteClean = window.chuanHoaTenFteChiTenClient(item.nguoiDuyet || '');

    // Tách sạch lý do gốc & hộp đổi ngày / bổ sung gọn đẹp (không còn khối chữ dài nhằng!)
    let cleanMainLyDo = rawLyDoStr
      .replace(/\s*\|\s*\[Đổi ngày OFF:[^\]]*\]/gi, '')
      .replace(/\[Đổi ngày OFF:[^\]]*\]/gi, '')
      .replace(/\s*\|\s*\[Bổ sung\]:\s*/gi, ' • ')
      .replace(/\s*\|\s*\[Rider chọn vô bàn gặp FTE[^\]]*\]/gi, '')
      .trim();
    if (changedFromFull) {
      cleanMainLyDo = cleanMainLyDo.replace(/\[LÀM FULL\]\s*/gi, '').trim();
    }

    // Nhãn cảnh báo chống lách luật & trạng thái bổ sung hiển thị ngay dưới tên Rider
    const alertTags = [];
    if (needInfo) {
      alertTags.push(`<span class="badge bg-warning text-dark border border-warning mt-1 me-1" style="font-size:9.5px;">📝 CHỜ BỔ SUNG${fteClean ? ' • ' + escapeHtmlOffTip(fteClean) : ''}</span>`);
    } else if (meetFte) {
      alertTags.push('<span class="badge bg-primary mt-1 me-1" style="font-size:9.5px;">🚶 CHỜ VÔ BÀN GẶP FTE</span>');
    } else if (changedFromTxt) {
      alertTags.push('<span class="badge bg-success-subtle text-success border border-success mt-1 me-1" style="font-size:9.5px;">🔁 ĐÃ ĐỔI NGÀY OFF</span>');
    } else if (supplemented) {
      alertTags.push('<span class="badge bg-success-subtle text-success border border-success mt-1 me-1" style="font-size:9.5px;">✓ RIDER ĐÃ BỔ SUNG TT</span>');
    }
    if (isItemConflict(item)) {
      alertTags.push('<span class="badge bg-danger mt-1 me-1" style="font-size:9.5px;">🚨 TRÙNG SLOT</span>');
    }
    if (isItemOverLimit(item)) {
      const totalWk = Number(item.soNgayOffTuanCuaDon || 0);
      alertTags.push(`<span class="badge bg-warning text-dark border border-danger mt-1 me-1" style="font-size:9.5px;">📌 ${totalWk >= 2 ? `TỔNG ${totalWk} NGÀY/TUẦN` : 'VƯỢT 1 NGÀY/TUẦN'}</span>`);
    }
    if (Number(item.soDonDotXuatThang || 0) >= 1) {
      alertTags.push(`<span class="badge bg-danger-subtle text-danger border border-danger-subtle mt-1" style="font-size:9.5px;" title="Số đơn OFF đột xuất trong tháng này của Rider">⚡ ${item.soDonDotXuatThang} đột xuất/tháng</span>`);
    }
    const alertRowHtml = alertTags.length > 0 ? `<div class="mt-0">${alertTags.join('')}</div>` : '';

    let supplementBoxHtml = '';
    if (needInfo && rawBoSungStr) {
      const cleanYc = rawBoSungStr.replace(/\[YÊU CẦU ĐỔI NGÀY OFF\]\s*/i, '').trim();
      const isYcDoi = /\[YÊU CẦU ĐỔI NGÀY OFF\]|đổi ngày off|đổi sang ngày/i.test(rawBoSungStr);
      supplementBoxHtml = `<div class="mt-1 px-2 py-1 rounded bg-warning-subtle border border-warning text-dark text-start" style="font-size:11px; line-height:1.35;"><b>${isYcDoi ? '🔁 YC Đổi ngày' : '📝 YC Bổ sung'}${fteClean ? ' (' + escapeHtmlOffTip(fteClean) + ')' : ''}:</b> ${escapeHtmlOffTip(cleanYc)}</div>`;
    } else if (meetFte) {
      const mYc = rawBoSungStr.match(/YC\(([^)]+)\):\s*(.*?)\s*(?:➔|->|→)/i);
      const ycShort = mYc ? mYc[2].replace(/\[YÊU CẦU ĐỔI NGÀY OFF\]\s*/i, '').trim() : '';
      supplementBoxHtml = `
        <div class="mt-1 px-2 py-1 rounded bg-primary-subtle border border-primary text-dark text-start" style="font-size:10.5px; line-height:1.35;">
          ${ycShort ? `<div class="text-muted"><b>YC (${escapeHtmlOffTip(mYc[1])}):</b> ${escapeHtmlOffTip(ycShort)}</div>` : ''}
          <div class="fw-bold text-primary">🚶 Rider bỏ qua đổi online — sẽ vô bàn gặp trực tiếp FTE</div>
        </div>`;
    } else if (supplemented && rawBoSungStr) {
      const mYc = rawBoSungStr.match(/YC\(([^)]+)\):\s*(.*?)\s*(?:➔|->|→)\s*Rider bổ sung:\s*(.*)$/i);
      if (mYc) {
        const ycFte = mYc[1].trim();
        const ycBody = mYc[2].replace(/\[YÊU CẦU ĐỔI NGÀY OFF\]\s*/i, '').trim();
        const rdReply = mYc[3].replace(/\[Đổi ngày OFF:[^\]]*\]/gi, '').trim();
        supplementBoxHtml = `
          <div class="mt-1 px-2 py-1 rounded bg-success-subtle border border-success-subtle text-start" style="font-size:10.5px; line-height:1.38;">
            <div class="text-dark"><b>💬 YC (${escapeHtmlOffTip(ycFte)}):</b> ${escapeHtmlOffTip(ycBody)}</div>
            ${changedFromTxt ? `<div class="fw-bold text-success mt-1">🔁 Rider đã đổi: <span class="text-decoration-line-through text-muted">${escapeHtmlOffTip(changedFromTxt)}</span> ➔ <span class="badge bg-success">${escapeHtmlOffTip(changedToTxt || item.ngayNghi)}</span></div>` : ''}
            ${rdReply ? `<div class="text-success mt-1"><b>✓ Ghi chú RD:</b> ${escapeHtmlOffTip(rdReply)}</div>` : ''}
          </div>`;
      } else {
        supplementBoxHtml = `<div class="mt-1 px-2 py-1 rounded bg-success-subtle border border-success-subtle text-success text-start" style="font-size:10.5px; line-height:1.35;"><b>✓ Đã bổ sung:</b> ${escapeHtmlOffTip(rawBoSungStr)}</div>`;
      }
    }

    let statusHtml = `
      <div class="btn-group w-100 shadow-sm">
        <button class="btn btn-sm btn-success py-0 px-2 fw-bold" onclick="chotDuyetOff(${item.rowIndex}, 'Đã duyệt')" title="Duyệt đơn"><i class="bi bi-check-lg"></i></button>
        <button class="btn btn-sm btn-warning text-dark py-0 px-2 fw-bold" onclick="chotDuyetOff(${item.rowIndex}, 'Yêu cầu bổ sung')" title="${needInfo ? 'Cập nhật / nhắc yêu cầu bổ sung' : 'Yêu cầu bổ sung thêm thông tin'}"><i class="bi bi-chat-dots-fill"></i></button>
        <button class="btn btn-sm btn-danger py-0 px-2 fw-bold" onclick="chotDuyetOff(${item.rowIndex}, 'Từ chối')" title="Từ chối đơn"><i class="bi bi-x-lg"></i></button>
      </div>
      ${needInfo ? `<div class="text-warning-emphasis fw-bold mt-1" style="font-size:10px;">⏳ Chờ Rider bổ sung</div>` : (meetFte ? `<div class="text-primary fw-bold mt-1" style="font-size:10px;">🚶 Chờ gặp trực tiếp</div>` : '')}
    `;

    const isDemoItem = Boolean(item.isDemo || String(item.riderId || '').trim() === '999999' || Number(item.rowIndex) >= 99000 || String(item.requestId || '').startsWith('DEMO_'));
    const demoBadgeHtml = isDemoItem
      ? `<div class="mt-1"><span class="badge text-white fw-bold" style="background:#7c3aed; font-size:10px;">🧪 TEST DEMO (Không ghi Sheet)</span></div>`
      : '';
    const rowHighlight = isDemoItem ? '' : (needInfo ? 'table-info' : (isItemConflict(item) ? 'table-danger' : (isItemOverLimit(item) ? 'table-warning' : '')));
    const rowDemoStyle = isDemoItem ? ' style="background:#f5f3ff;"' : '';
    html += `
      <tr class="${rowHighlight}"${rowDemoStyle} data-off-row="${item.rowIndex}" data-off-req="${escapeHtmlOffTip(item.requestId || '')}">
        <td class="small text-muted">${escapeHtmlOffTip(item.timestamp)}</td>
        <td class="fw-bold font-monospace">${escapeHtmlOffTip(item.riderId)}</td>
        <td class="text-start fw-bold text-dark">${escapeHtmlOffTip(item.riderName)}${demoBadgeHtml}${alertRowHtml}</td>
        <td>${caHtml}</td>
        <td class="small">${quanHtml}</td>
        <td class="text-start small text-secondary fw-semibold">${escapeHtmlOffTip(phuongDeliStr)}</td>
        <td>${ngayNghiCellHtml}</td>
        <td class="fw-bold text-primary">${escapeHtmlOffTip(item.tongNgay)}</td>
        <td class="text-start small" style="min-width:220px; max-width:340px;">${escapeHtmlOffTip(cleanMainLyDo)}${supplementBoxHtml}</td>
        <td>
          <span class="badge ${hopLeBadge}">${escapeHtmlOffTip(hopLeDisplay)}</span>
          <div class="mt-1">
            <button type="button" class="btn btn-xs btn-outline-info text-dark fw-bold py-0 px-2 shadow-sm"
                    style="font-size: 11px;"
                    onclick="window.moPreviewTuanCuaDon('${safeRdIdPrev}', '${safeNgayPrev}')"
                    title="Xem tuần Rider xin OFF theo nhóm">
              <i class="bi bi-calendar2-week text-primary me-1"></i>Preview
            </button>
          </div>
        </td>
        <td>${statusHtml}</td>
        <td>${anhHtml}</td>
      </tr>`;

    const cardBorderCls = isDemoItem
      ? 'border-2'
      : (needInfo
          ? 'border-warning border-2'
          : (isItemConflict(item) ? 'border-danger border-2' : (isItemOverLimit(item) ? 'border-warning border-2' : 'border-secondary-subtle')));
    const cardBgStyle = isDemoItem
      ? 'background:#f5f3ff; border-color:#8b5cf6 !important;'
      : (needInfo
          ? 'background:#fffbeb;'
          : (isItemConflict(item) ? 'background:#fff5f5;' : (isItemOverLimit(item) ? 'background:#fffbeb;' : 'background:#ffffff;')));

    mobileHtml += `
      <div class="rounded-3 border ${cardBorderCls} shadow-sm p-2" style="${cardBgStyle}" data-off-row="${item.rowIndex}" data-off-req="${escapeHtmlOffTip(item.requestId || '')}">
        <div class="d-flex justify-content-between align-items-start gap-2">
          <div style="min-width:0;">
            <div class="fw-bold text-dark" style="font-size:0.9rem; line-height:1.3;">${escapeHtmlOffTip(item.riderName)}</div>
            ${demoBadgeHtml}
            <div class="small text-muted d-flex flex-wrap align-items-center gap-1 mt-0" style="font-size:11px;">
              <span class="font-monospace fw-bold text-dark">${escapeHtmlOffTip(item.riderId)}</span>
              <span>•</span>
              ${quanHtml}${phuongDeliStr !== '—' ? ` <span class="text-secondary">(P.${escapeHtmlOffTip(phuongDeliStr)})</span>` : ''}
            </div>
            ${alertRowHtml}
          </div>
          <div class="text-end flex-shrink-0">
            <div>${caHtml}</div>
            <div class="text-muted font-monospace mt-1" style="font-size:10px;">${escapeHtmlOffTip(item.timestamp)}</div>
          </div>
        </div>

        <div class="mt-2 p-2 rounded-2 bg-light border d-flex flex-wrap align-items-center justify-content-between gap-1">
          <div>
            <span class="small text-muted">Ngày nghỉ: </span>
            ${changedFromTxt ? `<span class="text-muted text-decoration-line-through small me-1">${escapeHtmlOffTip(changedFromTxt)}</span>` : ''}
            <span class="fw-bold text-danger" style="font-size:13px;">${changedFromTxt ? '➔ ' : ''}${escapeHtmlOffTip(ngayNghiKemThu)}</span>
            <span class="badge bg-primary ms-1" style="font-size:10px;">${escapeHtmlOffTip(item.tongNgay)}</span>
          </div>
          <span class="badge ${hopLeBadge}" style="font-size:10px;">${escapeHtmlOffTip(hopLeDisplay)}</span>
        </div>

        <div class="mt-2 small text-dark px-1" style="font-size:12px; line-height:1.4; word-break:break-word;">
          <span class="text-muted fw-semibold">Lý do:</span> ${escapeHtmlOffTip(cleanMainLyDo || '—')}
        </div>
        ${supplementBoxHtml}

        <div class="d-flex flex-wrap gap-1 mt-2 pt-2 border-top">
          <button type="button" class="btn btn-sm btn-outline-primary bg-white fw-bold py-1 px-2" style="font-size:11.5px;" onclick="window.moPreviewTuanCuaDon('${safeRdIdPrev}', '${safeNgayPrev}')">
            <i class="bi bi-calendar2-week me-1"></i>Preview
          </button>
          ${item.hinhAnh ? `<button type="button" class="btn btn-sm btn-outline-info text-dark bg-white fw-bold py-1 px-2" style="font-size:11.5px;" onclick="window.xemAnhDuyetOffTheoRow(${item.rowIndex})"><i class="bi bi-image me-1"></i>Xem ảnh</button>` : ''}
        </div>
        <div class="d-flex gap-1 mt-2">
          <button type="button" class="btn btn-sm btn-success fw-bold py-1 px-2 flex-fill" style="font-size:12px;" onclick="chotDuyetOff(${item.rowIndex}, 'Đã duyệt')">
            <i class="bi bi-check-lg me-1"></i>Duyệt
          </button>
          <button type="button" class="btn btn-sm btn-warning text-dark fw-bold py-1 px-2 flex-fill" style="font-size:12px;" onclick="chotDuyetOff(${item.rowIndex}, 'Yêu cầu bổ sung')">
            <i class="bi bi-chat-dots-fill me-1"></i>Bổ sung
          </button>
          <button type="button" class="btn btn-sm btn-danger fw-bold py-1 px-2 flex-fill" style="font-size:12px;" onclick="chotDuyetOff(${item.rowIndex}, 'Từ chối')">
            <i class="bi bi-x-lg me-1"></i>Từ chối
          </button>
        </div>
      </div>`;
  });
  tbody.innerHTML = html;
  if (mobileWrap) mobileWrap.innerHTML = mobileHtml;
};

async function moBangDuyetOff(initialFilter = 'ALL', silentBackground = false) {
  const modalEl = document.getElementById('modalDuyetOff');
  if (!modalEl) return;
  if (!silentBackground || initialFilter) {
    window._duyetOffTriageFilter = initialFilter || window._duyetOffTriageFilter || 'ALL';
  }
  if (!silentBackground) {
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
    if (typeof window.kiemTraHuongDanMucFte === 'function') {
      setTimeout(() => window.kiemTraHuongDanMucFte('duyetOff', false), 320);
    }
  }

  const tbody = document.getElementById('tbodyDanhSachXinOff');
  const mobileWrap = document.getElementById('mobileCardsDanhSachXinOff');
  if (!tbody) return;
  if (!silentBackground) {
    tbody.innerHTML = '<tr><td colspan="12" class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm text-warning me-1"></div> Đang tải danh sách...</td></tr>';
    if (mobileWrap) mobileWrap.innerHTML = '<div class="bg-white rounded-3 border p-4 text-center text-muted small"><div class="spinner-border spinner-border-sm text-warning me-1"></div> Đang tải danh sách...</div>';
  }

  // Đảm bảo dữ liệu Rider đã được nạp để tra cứu COT, Quận Deli, Phường Deli
  if ((!window.ridersData || window.ridersData.length === 0) && typeof loadRiderData === 'function') {
    try { await loadRiderData(); } catch (e) {}
  }

  try {
    // Luôn dùng force=1 khi mở bảng duyệt hoặc đồng bộ lại sau khi duyệt để KHÔNG BAO GIỜ dính cache 25s làm hiện lại đơn cũ
    const res = await fetch(`${API_BASE}/xin-off/list?force=1&_t=${Date.now()}`, { cache: 'no-store' });
    const data = await res.json();
    window._duyetOffImgMap = {};
    window._duyetOffItemsMap = {};
    if (data.success && Array.isArray(data.data)) {
      window._duyetOffAllList = data.data;
      const pendingApproveCount = data.data.filter(it => !String(it.trangThai || '').toLowerCase().includes('bổ sung')).length;
      window.renderBangDuyetOffDaLoc();

      const badge = document.getElementById('badgePendingOff');
      if (badge) {
        badge.innerText = pendingApproveCount;
        badge.style.display = pendingApproveCount > 0 ? 'inline-block' : 'none';
      }
      window.dongBoThongBaoDonChoDuyet(data.data || []);
      if (typeof window.capNhatKpiAdminControlCenter === 'function') {
        window.capNhatKpiAdminControlCenter({ pendingOffList: data.data });
      }
    } else if (!silentBackground) {
      window._duyetOffAllList = [];
      window.renderBangDuyetOffDaLoc();
      const badge = document.getElementById('badgePendingOff');
      if (badge) badge.style.display = 'none';
      window.dongBoThongBaoDonChoDuyet([]);
    }

  } catch (e) {
    if (!silentBackground) {
      tbody.innerHTML = '<tr><td colspan="12" class="text-danger py-4">Lỗi kết nối máy chủ!</td></tr>';
    }
  }
}

window._duyetOffBusyRows = window._duyetOffBusyRows || new Set();

// Cập nhật ngay lập tức giao diện danh sách đơn chờ duyệt, Ma trận, Preview & Log FULL trong 0ms (giữ nguyên vị trí cuộn!)
window.dongBoSauKhiXuLyDonOffClient = function({ rowIndex, requestId = '', newStatus = '', nguoiDuyet = '', yeuCauBoSung = '', itemSnapshot = null } = {}) {
  const reqIdClean = String(requestId || '').trim();
  const rowNum = Number(rowIndex);
  const isMatch = (it) => {
    if (!it) return false;
    if (reqIdClean && String(it.requestId || '').trim() === reqIdClean) return true;
    return !Number.isNaN(rowNum) && Number(it.rowIndex) === rowNum;
  };

  const matchedItem = itemSnapshot
    || (window.previewNextWeekPendingCache || []).find(isMatch)
    || (window._duyetOffAllList || []).find(isMatch)
    || (window._duyetOffItemsMap && window._duyetOffItemsMap[rowNum])
    || null;

  // Áp Optimistic Update tức thì lên window.ridersData khi Đã duyệt để ô Preview chuyển ngay CHỜ -> OFF/FULL mà KHÔNG bị trùng 2 badge!
  if (newStatus === 'Đã duyệt' && matchedItem && matchedItem.riderId) {
    const rdRef = ((typeof ridersData !== 'undefined' && ridersData.length > 0) ? ridersData : (window.ridersData || []))
      .find(r => String(r.id || '').trim() === String(matchedItem.riderId || '').trim());
    if (rdRef) {
      const ngayStr = String(matchedItem.ngayNghi || '').trim();
      const lyDoStr = String(matchedItem.lyDo || '').trim();
      const isFullReq = typeof window.laDonLamFullClient === 'function'
    ? window.laDonLamFullClient(ngayStr, lyDoStr)
    : (ngayStr.toUpperCase().startsWith('FULL') || (lyDoStr.toUpperCase().includes('[LÀM FULL]') && !/\d{1,2}\/\d{1,2}/.test(ngayStr)));
      const mDoiNgay = lyDoStr.match(/\[ĐỔI NGÀY OFF:\s*Hủy\s*(\d{1,2}\/\d{1,2})\s*(?:→|->)\s*Đổi sang\s*(\d{1,2}\/\d{1,2})\]/i);
      const mLamBu = lyDoStr.match(/\[LÀM BÙ\s*\/\s*HỦY OFF:\s*(\d{1,2}\/\d{1,2})\]/i);
      const setDayOnRider = (ddmmRaw, val) => {
        const m = String(ddmmRaw || '').match(/^(\d{1,2})[\/\-](\d{1,2})/);
        if (!m || !rdRef.dailySchedule) return;
        const ddmm = `${String(m[1]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}`;
        Object.keys(rdRef.dailySchedule).forEach(k => {
          const mk = k.match(/^(\d{1,2})[\/\-](\d{1,2})/);
          if (mk && `${String(mk[1]).padStart(2, '0')}/${String(mk[2]).padStart(2, '0')}` === ddmm) {
            rdRef.dailySchedule[k] = val;
          }
        });
        if (String(val).toLowerCase().includes('off') && rdRef.approvedFullDays && rdRef.approvedFullDays[ddmm]) {
          const rng = rdRef.approvedFullDays[ddmm].rangeStr;
          Object.keys(rdRef.approvedFullDays).forEach(fk => {
            if (!rng || rdRef.approvedFullDays[fk]?.rangeStr === rng) delete rdRef.approvedFullDays[fk];
          });
        }
      };

      if (isFullReq) {
        const mDates = ngayStr.match(/\d{1,2}[\/\-]\d{1,2}/g) || [];
        let weekDays = [];
        if (mDates.length >= 2) {
          const [d1, m1] = mDates[0].split(/[\/\-]/).map(Number);
          const [d2, m2] = mDates[1].split(/[\/\-]/).map(Number);
          const yr = new Date().getFullYear();
          const st = new Date(yr, m1 - 1, d1);
          const ed = new Date(m2 < m1 ? yr + 1 : yr, m2 - 1, d2);
          for (let dt = new Date(st), g = 0; dt <= ed && g < 14; dt.setDate(dt.getDate() + 1), g++) {
            weekDays.push(`${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`);
          }
        }
        if (weekDays.length > 0) {
          const rangeStr = `${weekDays[0]} - ${weekDays[weekDays.length - 1]}`;
          if (!rdRef.approvedFullDays) rdRef.approvedFullDays = {};
          weekDays.forEach(dd => {
            rdRef.approvedFullDays[dd] = {
              rangeStr,
              lyDo: lyDoStr.replace(/^\[LÀM FULL\]\s*/i, '').trim() || 'Đăng ký làm FULL tuần',
              nguoiDuyet: nguoiDuyet || '',
              thoiGian: new Date().toLocaleString('vi-VN')
            };
          });
          if (!Array.isArray(window._kv2FullLogCache)) window._kv2FullLogCache = [];
          const idxFull = window._kv2FullLogCache.findIndex(x => String(x.riderId) === String(rdRef.id) && x.rangeStr === rangeStr);
          const fullObj = {
            riderId: String(rdRef.id),
            riderName: rdRef.name || matchedItem.riderName || '',
            ca: rdRef.ca || '',
            quanDeli: rdRef.quanDeli || '',
            phuongDeli: rdRef.phuongDeli || '',
            nhomOff: rdRef.nhomOff || '',
            rangeStr,
            weekDays,
            status: 'Đã duyệt',
            timestamp: matchedItem.timestamp || '',
            nguoiDuyet: nguoiDuyet || '',
            thoiGianXuLy: new Date().toLocaleString('vi-VN'),
            lyDo: lyDoStr.replace(/^\[LÀM FULL\]\s*/i, '').trim() || 'Đăng ký làm FULL tuần',
            hasOffOverride: false
          };
          if (idxFull !== -1) window._kv2FullLogCache[idxFull] = fullObj;
          else window._kv2FullLogCache.unshift(fullObj);
        }
      } else if (mDoiNgay || mLamBu) {
        const oldD = mDoiNgay ? mDoiNgay[1] : mLamBu[1];
        const newD = mDoiNgay ? mDoiNgay[2] : '';
        if (oldD) setDayOnRider(oldD, '');
        if (newD) setDayOnRider(newD, 'OFF');
      } else {
        const dList = parseDDMMListFromRequestStr(ngayStr);
        const isDx = kiemTraDonTrongTuanGuiClient(ngayStr, matchedItem.timestamp) || String(matchedItem.hopLe || '').toLowerCase().includes('đột xuất');
        const valOff = isDx ? 'OFF đột xuất' : 'OFF';
        dList.forEach(dd => setDayOnRider(dd, valOff));
      }
    }
  }

  if (Array.isArray(window._duyetOffAllList)) {
    if (newStatus === 'Đã duyệt' || newStatus === 'Từ chối') {
      window._duyetOffAllList = window._duyetOffAllList.filter(it => !isMatch(it));
    } else if (newStatus === 'Yêu cầu bổ sung') {
      window._duyetOffAllList = window._duyetOffAllList.map(it => isMatch(it)
        ? { ...it, trangThai: 'Yêu cầu bổ sung', nguoiDuyet: nguoiDuyet || it.nguoiDuyet, yeuCauBoSung: yeuCauBoSung || it.yeuCauBoSung }
        : it);
    }
    if (document.getElementById('modalDuyetOff')?.classList.contains('show')) {
      window.renderBangDuyetOffDaLoc();
    }
    const pendingApproveCount = window._duyetOffAllList.filter(it => !String(it.trangThai || '').toLowerCase().includes('bổ sung')).length;
    const badge = document.getElementById('badgePendingOff');
    if (badge) {
      badge.innerText = pendingApproveCount;
      badge.style.display = pendingApproveCount > 0 ? 'inline-block' : 'none';
    }
    if (typeof window.dongBoThongBaoDonChoDuyet === 'function') {
      window.dongBoThongBaoDonChoDuyet(window._duyetOffAllList);
    }
    if (typeof window.capNhatKpiAdminControlCenter === 'function') {
      window.capNhatKpiAdminControlCenter({ pendingOffList: window._duyetOffAllList });
    }
  }

  if (Array.isArray(window.previewNextWeekPendingCache)) {
    if (newStatus === 'Đã duyệt' || newStatus === 'Từ chối') {
      window.previewNextWeekPendingCache = window.previewNextWeekPendingCache.filter(it => !isMatch(it));
    } else if (newStatus === 'Yêu cầu bổ sung') {
      window.previewNextWeekPendingCache = window.previewNextWeekPendingCache.map(it => isMatch(it)
        ? { ...it, trangThai: 'Yêu cầu bổ sung', nguoiDuyet: nguoiDuyet || it.nguoiDuyet, yeuCauBoSung: yeuCauBoSung || it.yeuCauBoSung }
        : it);
    }
    const pvModal = document.getElementById('modalPreviewOffTuanSau');
    if (pvModal?.classList.contains('show') && typeof window.renderPreviewOffTuanSau === 'function') {
      const pvBody = document.getElementById('bodyModalPreviewOffTuanSau');
      const savedScroll = pvBody ? pvBody.scrollTop : 0;
      window.renderPreviewOffTuanSau();
      if (pvBody) pvBody.scrollTop = savedScroll;
    }
  }

  if (typeof renderMaTranOff === 'function') {
    try { renderMaTranOff(); } catch (e) {}
  }
  if (typeof window.capNhatThongKeFullVaChuaDienTuan === 'function') {
    window.capNhatThongKeFullVaChuaDienTuan();
  }
};

window.xemAnhDuyetOffTheoRow = function(rowIndex) {
  const src = window._duyetOffImgMap && window._duyetOffImgMap[rowIndex];
  if (!src) return kv2Notify('Đơn này không có ảnh minh chứng!', 'info');
  if (typeof window.xemAnhMinhChung === 'function') {
    window.xemAnhMinhChung(src);
  } else {
    const w = window.open('');
    if (w) w.document.write(`<body style="margin:0;background:#111;display:flex;justify-content:center;align-items:center;min-height:100vh;"><img src="${src}" style="max-width:96vw;max-height:96vh;object-fit:contain;"></body>`);
  }
};


window._pendingRejectOffTarget = null;

function damBaoModalNhapLyDoTuChoiOff() {
  let modalEl = document.getElementById('modalNhapLyDoTuChoiOff');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalNhapLyDoTuChoiOff" tabindex="-1" aria-hidden="true" style="z-index: 1095; background: rgba(15,23,42,0.55);">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 14px;">
            <div class="modal-header bg-danger text-white py-2 px-3">
              <h6 class="modal-title fw-bold mb-0">
                <i class="bi bi-x-circle-fill me-1"></i>NHẬP LÍ DO TỪ CHỐI ĐƠN XIN OFF
              </h6>
              <button type="button" class="btn-close btn-close-white" onclick="window.dongModalNhapLyDoTuChoiOff()"></button>
            </div>
            <div class="modal-body p-3">
              <div id="infoDonTuChoiModal" class="alert alert-warning py-2 px-2 small mb-2 fw-semibold"></div>

              <div class="mb-2">
                <div class="small text-muted fw-semibold mb-1">Chọn nhanh lí do phổ biến:</div>
                <div class="d-flex flex-wrap gap-1">
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhLyDoTuChoi('Nhóm đã đủ số lượng OFF trong ngày')">Nhóm đủ số OFF</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhLyDoTuChoi('Ngày đặc biệt / Hạn chế OFF')">Ngày hạn chế OFF</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhLyDoTuChoi('Thiếu ảnh minh chứng / Chưa rõ lí do')">Thiếu minh chứng</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhLyDoTuChoi('Thiếu nhân sự Backup hỗ trợ tuyến')">Thiếu Backup</button>
                </div>
              </div>

              <div>
                <label class="form-label small fw-bold text-danger mb-1">Lí do từ chối (Bắt buộc — sẽ báo về Hồ sơ Rider):</label>
                <textarea id="txtLyDoTuChoiOffModal" class="form-control form-control-sm border-danger" rows="3" placeholder="Nhập rõ lí do từ chối đơn để Rider nắm thông tin..."></textarea>
              </div>
            </div>
            <div class="modal-footer bg-light py-2 px-3 d-flex justify-content-end gap-2">
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-3" onclick="window.dongModalNhapLyDoTuChoiOff()">Hủy</button>
              <button type="button" class="btn btn-sm btn-danger fw-bold px-4" id="btnXacNhanTuChoiOffModal" onclick="window.xacNhanTuChoiDonOffModal()">
                <i class="bi bi-x-lg me-1"></i>Xác nhận Từ chối
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalNhapLyDoTuChoiOff');
  }
  return modalEl;
}

window.dienNhanhLyDoTuChoi = function(txt) {
  const ta = document.getElementById('txtLyDoTuChoiOffModal');
  if (ta) { ta.value = txt; ta.focus(); }
};

window.dongModalNhapLyDoTuChoiOff = function() {
  const modalEl = document.getElementById('modalNhapLyDoTuChoiOff');
  if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
  window._pendingRejectOffTarget = null;
  if (document.getElementById('modalDuyetOff')?.classList.contains('show') ||
      document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show') ||
      document.getElementById('modalTongHopDonXinPhep')?.classList.contains('show')) {
    setTimeout(() => document.body.classList.add('modal-open'), 150);
  }
};

window.moModalNhapLyDoTuChoiOff = function(rowIndex, sourceModal = 'DUYET_OFF') {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  const modalEl = damBaoModalNhapLyDoTuChoiOff();

  const item = (window._duyetOffItemsMap && window._duyetOffItemsMap[rowIndex]) ||
    (window._allOffRequestsCache || []).find(r => Number(r.rowIndex) === Number(rowIndex)) ||
    (window.previewNextWeekPendingCache || []).find(r => Number(r.rowIndex) === Number(rowIndex)) || null;

  window._pendingRejectOffTarget = { rowIndex, sourceModal };

  const infoEl = document.getElementById('infoDonTuChoiModal');
  if (infoEl) {
    infoEl.innerHTML = item
            ? `Rider: <b>${escapeHtmlOffTip(item.riderName)} (${escapeHtmlOffTip(item.riderId)})</b> • Ngày xin nghỉ: <b class="text-danger">${escapeHtmlOffTip(dinhDangChuoiNgayNghiKemThu(item.ngayNghi, item.timestamp))}</b>`

      : `Đang từ chối đơn dòng #${rowIndex}`;
  }
  const ta = document.getElementById('txtLyDoTuChoiOffModal');
  if (ta) ta.value = '';

  bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: false }).show();
  setTimeout(() => ta?.focus(), 200);
};

window.xacNhanTuChoiDonOffModal = async function() {
  const target = window._pendingRejectOffTarget;
  if (!target) return;

  const ta = document.getElementById('txtLyDoTuChoiOffModal');
  const lyDoTuChoi = (ta?.value || '').trim();
  if (lyDoTuChoi.length < 2) {
    kv2Notify('⚠️ Vui lòng nhập lí do từ chối đơn trước khi xác nhận!', 'warning');
    ta?.focus();
    return;
  }

  const btn = document.getElementById('btnXacNhanTuChoiOffModal');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang xử lý...'; }

  try {
    const nguoiDuyet = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : '';
    const reqObj = (window._duyetOffItemsMap && window._duyetOffItemsMap[target.rowIndex]) ||
      (window._allOffRequestsCache || []).find(r => Number(r.rowIndex) === Number(target.rowIndex)) ||
      (window.previewNextWeekPendingCache || []).find(r => Number(r.rowIndex) === Number(target.rowIndex)) || null;
    const res = await fetch(`${API_BASE}/xin-off/update-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rowIndex: target.rowIndex,
        requestId: reqObj?.requestId || '',
        newStatus: 'Từ chối',
        nguoiDuyet,
        lyDoTuChoi
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      kv2Notify('✅ ' + (data.message || 'Đã từ chối đơn!'), 'success');
      const src = target.sourceModal;
      window.dongBoSauKhiXuLyDonOffClient({
        rowIndex: data.rowIndex || target.rowIndex,
        requestId: data.requestId || reqObj?.requestId || '',
        newStatus: 'Từ chối',
        nguoiDuyet: data.nguoiDuyet || nguoiDuyet
      });
      window.dongModalNhapLyDoTuChoiOff();

      if (src === 'PREVIEW' || document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show')) {
        window.moModalPreviewOffTuanSau(true, { silent: true });
      }
      if (src === 'DUYET_OFF' || document.getElementById('modalDuyetOff')?.classList.contains('show')) {
        moBangDuyetOff(window._duyetOffTriageFilter || 'ALL', true);
      }
      if (src === 'TONG_HOP' || document.getElementById('modalTongHopDonXinPhep')?.classList.contains('show')) {
        await window.moModalTongHopDonXinPhep(true);
      }
      if (document.getElementById('modalLogDuyetPhep')?.classList.contains('show') && typeof window.moModalLogDuyetPhep === 'function') {
        await window.moModalLogDuyetPhep(true);
      }
      if (typeof loadRiderData === 'function') loadRiderData(false);
      if (data.syncJobId && typeof window.theoDoiTienDoDongBoOffSheet === 'function') {
        window.theoDoiTienDoDongBoOffSheet(data.syncJobId);
      }
    } else {
      kv2Notify('❌ Lỗi: ' + (data.message || 'Không thể từ chối đơn!'), 'danger');
    }
  } catch (e) {
    kv2Notify('❌ Lỗi kết nối mạng!', 'danger');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-x-lg me-1"></i>Xác nhận Từ chối'; }
  }
};

// ===== MODAL YÊU CẦU BỔ SUNG THÊM THÔNG TIN ĐƠN DUYỆT PHÉP =====
window._pendingSupplementOffTarget = null;

function damBaoModalYeuCauBoSungOff() {
  let modalEl = document.getElementById('modalYeuCauBoSungOff');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalYeuCauBoSungOff" tabindex="-1" aria-hidden="true" style="z-index: 1096; background: rgba(15,23,42,0.55);">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 14px;">
            <div class="modal-header bg-warning text-dark py-2 px-3">
              <h6 class="modal-title fw-bold mb-0">
                <i class="bi bi-chat-dots-fill me-1"></i>YÊU CẦU BỔ SUNG THÊM THÔNG TIN
              </h6>
              <button type="button" class="btn-close" onclick="window.dongModalYeuCauBoSungOff()"></button>
            </div>
            <div class="modal-body p-3">
              <div id="infoDonBoSungModal" class="alert alert-light border border-warning py-2 px-2 small mb-2 fw-semibold"></div>

              <div class="mb-2">
                <div class="small text-muted fw-semibold mb-1">Chọn nhanh nội dung yêu cầu phổ biến:</div>
                <div class="d-flex flex-wrap gap-1">
                  <button type="button" class="btn btn-xs btn-outline-primary fw-bold py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhYeuCauBoSung('Ngày xin nghỉ hiện tại đã kín slot / trùng đồng đội trong nhóm phường, vui lòng chọn đổi sang ngày OFF khác phù hợp hơn nhé!', false, true)">🔁 Yêu cầu đổi ngày OFF</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhYeuCauBoSung('Vui lòng bổ sung ảnh chụp màn hình App đã đăng ký phép năm', true, false)">Ảnh App phép năm</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhYeuCauBoSung('Ảnh minh chứng chưa rõ hoặc còn thiếu, vui lòng chụp bổ sung rõ nét hơn', true, false)">Ảnh rõ nét hơn</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhYeuCauBoSung('Lý do xin nghỉ chưa rõ ràng, vui lòng ghi bổ sung chi tiết lý do', false, false)">Ghi rõ lý do</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhYeuCauBoSung('Vui lòng xác nhận lại chính xác ngày nghỉ và loại ca xin nghỉ', false, false)">Xác nhận ngày/ca</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:11px;" onclick="window.dienNhanhYeuCauBoSung('Đơn xin OFF đột xuất cần bổ sung thêm bằng chứng / giấy tờ xác nhận', true, false)">Bằng chứng đột xuất</button>
                </div>
              </div>

              <div class="mb-2">
                <label class="form-label small fw-bold text-dark mb-1">Nội dung cần Rider bổ sung (Bắt buộc — sẽ báo về Hồ sơ Rider &amp; Push):</label>
                <textarea id="txtNoiDungBoSungOffModal" class="form-control form-control-sm border-warning" rows="3" placeholder="Nhập rõ thông tin cần Rider bổ sung (VD: Chụp ảnh màn hình App đăng ký phép năm, yêu cầu đổi sang ngày OFF khác...)"></textarea>
              </div>

              <div class="form-check form-switch mb-2">
                <input class="form-check-input" type="checkbox" id="chkYeuCauDoiNgayBoSung" onchange="window.toggleBoxGoiYDoiNgayBoSung()">
                <label class="form-check-label small fw-bold text-primary" for="chkYeuCauDoiNgayBoSung">
                  🔁 Yêu cầu Rider chọn đổi sang ngày OFF khác (mở ô chọn ngày mới trên app Rider)
                </label>
              </div>
              <div id="wrapGoiYDoiNgayBoSung" class="d-none mb-2 p-2 rounded-3 bg-primary-subtle border border-primary-subtle">
                <label class="form-label small fw-bold text-primary mb-1" style="font-size:11.5px;">
                  <i class="bi bi-calendar2-check-fill me-1"></i>Gợi ý ngày còn trống cho Rider (tùy chọn):
                </label>
                <input type="text" id="txtNgayGoiYDoiOffModal" class="form-control form-control-sm border-primary" maxlength="100" placeholder="VD: Thứ 4 (30/12) hoặc Thứ 6 (02/01)...">
              </div>

              <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" id="chkYeuCauKemAnhBoSung" checked>
                <label class="form-check-label small fw-semibold text-dark" for="chkYeuCauKemAnhBoSung">
                  Nhắc Rider đính kèm ảnh minh chứng khi bổ sung
                </label>
              </div>
            </div>
            <div class="modal-footer bg-light py-2 px-3 d-flex justify-content-end gap-2">
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-3" onclick="window.dongModalYeuCauBoSungOff()">Hủy</button>
              <button type="button" class="btn btn-sm btn-warning text-dark fw-bold px-4" id="btnXacNhanBoSungOffModal" onclick="window.xacNhanYeuCauBoSungOffModal()">
                <i class="bi bi-send-fill me-1"></i>Gửi yêu cầu bổ sung
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalYeuCauBoSungOff');
  }
  return modalEl;
}

window.toggleBoxGoiYDoiNgayBoSung = function() {
  const chk = document.getElementById('chkYeuCauDoiNgayBoSung');
  const wrap = document.getElementById('wrapGoiYDoiNgayBoSung');
  if (wrap) wrap.classList.toggle('d-none', !chk?.checked);
};

window.dienNhanhYeuCauBoSung = function(txt, needPhoto = false, needChangeDate = false) {
  const ta = document.getElementById('txtNoiDungBoSungOffModal');
  if (ta) { ta.value = txt; ta.focus(); }
  const chk = document.getElementById('chkYeuCauKemAnhBoSung');
  if (chk && typeof needPhoto === 'boolean') chk.checked = needPhoto;
  const chkDate = document.getElementById('chkYeuCauDoiNgayBoSung');
  if (chkDate && typeof needChangeDate === 'boolean') {
    chkDate.checked = needChangeDate;
    window.toggleBoxGoiYDoiNgayBoSung();
  }
};

window.dongModalYeuCauBoSungOff = function() {
  const modalEl = document.getElementById('modalYeuCauBoSungOff');
  if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
  window._pendingSupplementOffTarget = null;
  if (document.getElementById('modalDuyetOff')?.classList.contains('show') ||
      document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show') ||
      document.getElementById('modalTongHopDonXinPhep')?.classList.contains('show')) {
    setTimeout(() => document.body.classList.add('modal-open'), 150);
  }
};

window.moModalYeuCauBoSungOff = function(rowIndex, sourceModal = 'DUYET_OFF') {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  const modalEl = damBaoModalYeuCauBoSungOff();

  const item = (window._duyetOffItemsMap && window._duyetOffItemsMap[rowIndex]) ||
    (window._allOffRequestsCache || []).find(r => Number(r.rowIndex) === Number(rowIndex)) ||
    (window.previewNextWeekPendingCache || []).find(r => Number(r.rowIndex) === Number(rowIndex)) || null;

  window._pendingSupplementOffTarget = { rowIndex, sourceModal, requestId: item?.requestId || '' };

  const infoEl = document.getElementById('infoDonBoSungModal');
  if (infoEl) {
    infoEl.innerHTML = item
      ? `<div>Rider: <b class="text-primary">${escapeHtmlOffTip(item.riderName)} (${escapeHtmlOffTip(item.riderId)})</b> • Ngày xin nghỉ: <b class="text-danger">${escapeHtmlOffTip(dinhDangChuoiNgayNghiKemThu(item.ngayNghi, item.timestamp))}</b></div>
         <div class="text-muted mt-1" style="font-size:11.5px;">Lý do hiện tại: <span class="text-dark">${escapeHtmlOffTip(item.lyDo || '—')}</span></div>`
      : `Đang yêu cầu bổ sung thông tin cho đơn dòng #${rowIndex}`;
  }
  const ta = document.getElementById('txtNoiDungBoSungOffModal');
  if (ta) {
    const oldReq = String(item?.yeuCauBoSung || '');
    ta.value = oldReq && !oldReq.startsWith('[ĐÃ BỔ SUNG') ? oldReq : '';
  }
  const chk = document.getElementById('chkYeuCauKemAnhBoSung');
  if (chk) chk.checked = !item?.hinhAnh;
  const chkDate = document.getElementById('chkYeuCauDoiNgayBoSung');
  const oldReqStr = String(item?.yeuCauBoSung || '');
  if (chkDate) chkDate.checked = oldReqStr.includes('[YÊU CẦU ĐỔI NGÀY OFF]');
  const inpGoiY = document.getElementById('txtNgayGoiYDoiOffModal');
  if (inpGoiY) inpGoiY.value = '';
  window.toggleBoxGoiYDoiNgayBoSung();

  bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: false }).show();
  setTimeout(() => ta?.focus(), 200);
};

window.xacNhanYeuCauBoSungOffModal = async function() {
  const target = window._pendingSupplementOffTarget;
  if (!target) return;

  const ta = document.getElementById('txtNoiDungBoSungOffModal');
  const yeuCauBoSung = (ta?.value || '').trim();
  if (yeuCauBoSung.length < 2) {
    kv2Notify('⚠️ Vui lòng nhập rõ thông tin cần Rider bổ sung trước khi gửi!', 'warning');
    ta?.focus();
    return;
  }
  const yeuCauAnh = Boolean(document.getElementById('chkYeuCauKemAnhBoSung')?.checked);
  const yeuCauDoiNgay = Boolean(document.getElementById('chkYeuCauDoiNgayBoSung')?.checked);
  const ngayGoiYDoi = yeuCauDoiNgay ? (document.getElementById('txtNgayGoiYDoiOffModal')?.value || '').trim() : '';

  const btn = document.getElementById('btnXacNhanBoSungOffModal');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi...'; }

  try {
    const nguoiDuyet = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : '';
    const res = await fetch(`${API_BASE}/xin-off/update-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rowIndex: target.rowIndex,
        requestId: target.requestId || '',
        newStatus: 'Yêu cầu bổ sung',
        nguoiDuyet,
        yeuCauBoSung,
        yeuCauAnh,
        yeuCauDoiNgay,
        ngayGoiYDoi
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      kv2Notify('✅ ' + (data.message || 'Đã gửi yêu cầu bổ sung thông tin cho Rider!'), 'success');
      const src = target.sourceModal;
      window.dongBoSauKhiXuLyDonOffClient({
        rowIndex: data.rowIndex || target.rowIndex,
        requestId: data.requestId || target.requestId || '',
        newStatus: 'Yêu cầu bổ sung',
        nguoiDuyet: data.nguoiDuyet || nguoiDuyet,
        yeuCauBoSung
      });
      window.dongModalYeuCauBoSungOff();

      if (src === 'PREVIEW' || document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show')) {
        window.moModalPreviewOffTuanSau(true, { silent: true });
      }
      if (src === 'DUYET_OFF' || document.getElementById('modalDuyetOff')?.classList.contains('show')) {
        moBangDuyetOff(window._duyetOffTriageFilter || 'ALL', true);
      }
      if (src === 'TONG_HOP' || document.getElementById('modalTongHopDonXinPhep')?.classList.contains('show')) {
        await window.moModalTongHopDonXinPhep(true);
      }
      if (document.getElementById('modalLogDuyetPhep')?.classList.contains('show') && typeof window.moModalLogDuyetPhep === 'function') {
        await window.moModalLogDuyetPhep(true);
      }
      if (typeof window.dongBoThongBaoDonChoDuyet === 'function') window.dongBoThongBaoDonChoDuyet(null, true);
    } else {
      kv2Notify('❌ Lỗi: ' + (data.message || 'Không thể gửi yêu cầu bổ sung!'), 'danger');
    }
  } catch (e) {
    kv2Notify('❌ Lỗi kết nối mạng!', 'danger');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-send-fill me-1"></i>Gửi yêu cầu bổ sung'; }
  }
};

// Auto bật bảng tin nhắn gửi lên Group Zalo Duyệt Phép Rider FTE ngay sau khi duyệt 1 đơn [OFF PHÉP]
window.moAutoZaloSauKhiDuyetOffPhep = function (reqObj, nguoiDuyet = '') {
  if (!reqObj) return;
  const lyDoRaw = String(reqObj.lyDo || '').trim();
  const isPhep = /\[OFF\s*PH[ÉE]P\]/i.test(lyDoRaw) || /OFF\s*PH[ÉE]P/i.test(String(reqObj.loai || reqObj.loaiNghi || ''));
  if (!isPhep) return;

  const rId = String(reqObj.riderId || reqObj.id || '').trim();
  const rd = ((typeof ridersData !== 'undefined' ? ridersData : (window.ridersData || [])) || []).find(x => String(x.id).trim() === rId);
  const rName = String(reqObj.riderName || reqObj.name || rd?.name || rId).trim();
  const caStr = String(reqObj.ca || rd?.ca || '—').trim();
  const quanPhuong = rd ? `${rd.quanDeli || '—'}${rd.phuongDeli ? ` (P.${rd.phuongDeli})` : ''}` : (reqObj.quan || 'KV2');
  const ngayNghi = String(reqObj.ngayNghi || reqObj.ngay || '—').trim();
  const lyDoClean = lyDoRaw.replace(/\[OFF\s*PH[ÉE]P\]\s*/i, '').trim() || 'Đã đăng ký nghỉ phép trên App Rider';
  const nowStr = new Date().toLocaleTimeString('vi-VN', { hour12: false, hour: '2-digit', minute: '2-digit' });
  const todayStr = new Date().toLocaleDateString('vi-VN');
  const fteName = String(nguoiDuyet || (window.currentUser && (window.currentUser.fullName || window.currentUser.name || window.currentUser.username)) || 'FTE KV2').trim();

  const msg = [
    `✅ [DUYỆT OFF PHÉP RIDER — KV2]`,
    `👤 Rider: ${rName} (${rId})`,
    `⏰ Ca: ${caStr} • 📍 Khu vực: ${quanPhuong}`,
    `📅 Ngày OFF Phép: ${ngayNghi}`,
    `📝 Lý do: ${lyDoClean}`,
    `🛡️ FTE duyệt: ${fteName} (${nowStr} ngày ${todayStr})`,
    `👉 Đã cập nhật TỔNG QUAN RD & Lịch Ops 1-2. Nhờ Team nắm thông tin ạ!`
  ].join('\n');

  if (typeof window.kv2OpenAutoZaloComposer === 'function') {
    window.kv2OpenAutoZaloComposer({
      channelKey: 'duyetPhepUrl',
      title: `GỬI THÔNG BÁO DUYỆT OFF PHÉP LÊN GROUP ZALO`,
      subtitle: `Rider ${rName} (${rId}) • Ngày OFF Phép: ${ngayNghi}`,
      defaultMessage: msg
    });
  }
};

async function chotDuyetOff(rowIndex, trangThaiMoi) {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  if (trangThaiMoi === 'Từ chối') {
    window.moModalNhapLyDoTuChoiOff(rowIndex, 'DUYET_OFF');
    return;
  }
  if (trangThaiMoi === 'Yêu cầu bổ sung') {
    window.moModalYeuCauBoSungOff(rowIndex, 'DUYET_OFF');
    return;
  }
  if (window._duyetOffBusyRows && window._duyetOffBusyRows.has(rowIndex)) return;

  const msgConfirm = `Xác nhận [DUYỆT] đơn này?\n(Hệ thống sẽ tự động điền vào TỔNG QUAN RD, Lịch Ops 1-2 và lưu Log)`;
  const okDuyet = await kv2AskConfirm({
    title: 'Xác nhận duyệt đơn OFF',
    message: msgConfirm,
    confirmText: 'Duyệt đơn',
    tone: 'success'
  });
  if (!okDuyet) return;

  window._duyetOffBusyRows.add(rowIndex);
  const rowNodes = Array.from(document.querySelectorAll(`[data-off-row="${rowIndex}"]`));
  const savedBtnStates = [];
  rowNodes.forEach(node => {
    node.style.opacity = '0.58';
    node.style.pointerEvents = 'none';
    node.querySelectorAll('button').forEach(btn => {
      savedBtnStates.push({ btn, html: btn.innerHTML, disabled: btn.disabled });
      btn.disabled = true;
      if (btn.classList.contains('btn-success')) {
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang duyệt...';
      }
    });
  });

  try {
    const nguoiDuyet = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : '';
    const reqObj = window._duyetOffItemsMap && window._duyetOffItemsMap[rowIndex];
    const res = await fetch(`${API_BASE}/xin-off/update-status`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rowIndex: rowIndex, requestId: reqObj?.requestId || '', newStatus: trangThaiMoi, nguoiDuyet: nguoiDuyet })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      // Ẩn ngay đơn vừa duyệt & cập nhật mọi badge trong 0ms trước khi đồng bộ nền force=1
      window.dongBoSauKhiXuLyDonOffClient({
        rowIndex: data.rowIndex || rowIndex,
        requestId: data.requestId || reqObj?.requestId || '',
        newStatus: trangThaiMoi,
        nguoiDuyet: data.nguoiDuyet || nguoiDuyet
      });
      if (data.message) kv2Notify("✅ " + data.message, 'success');
      // Auto bật bảng tin nhắn gửi Group Zalo Duyệt Phép Rider FTE khi vừa duyệt đơn [OFF PHÉP]!
      if (trangThaiMoi === 'Đã duyệt' && reqObj && typeof window.moAutoZaloSauKhiDuyetOffPhep === 'function') {
        window.moAutoZaloSauKhiDuyetOffPhep(reqObj, data.nguoiDuyet || nguoiDuyet);
      }
      // Đồng bộ nền với force=1 để xác nhận 100% khớp Google Sheet mà không chớp spinner
      moBangDuyetOff(window._duyetOffTriageFilter || 'ALL', true);
      if (document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show')) {
        window.moModalPreviewOffTuanSau(true, { silent: true });
      }
      if (document.getElementById('modalLogDuyetPhep')?.classList.contains('show') && typeof window.moModalLogDuyetPhep === 'function') {
        window.moModalLogDuyetPhep(true);
      }
      if (typeof loadRiderData === 'function') loadRiderData(true);
      if (data.syncJobId && typeof window.theoDoiTienDoDongBoOffSheet === 'function') {
        window.theoDoiTienDoDongBoOffSheet(data.syncJobId);
      }
    } else {
      rowNodes.forEach(node => { node.style.opacity = ''; node.style.pointerEvents = ''; });
      savedBtnStates.forEach(s => { s.btn.innerHTML = s.html; s.btn.disabled = s.disabled; });
      kv2Notify("❌ Lỗi: " + (data.message || 'Không thể duyệt đơn!'), 'danger');
    }
  } catch(e) {
    rowNodes.forEach(node => { node.style.opacity = ''; node.style.pointerEvents = ''; });
    savedBtnStates.forEach(s => { s.btn.innerHTML = s.html; s.btn.disabled = s.disabled; });
    kv2Notify("❌ Lỗi kết nối mạng!", 'danger');
  } finally {
    window._duyetOffBusyRows.delete(rowIndex);
  }
}

// Theo dõi tiến độ hàng đợi đồng bộ nền lên TỔNG QUAN RD & Ops 1-2 (chỉ poll khi đang có đơn đồng bộ, tự dừng ngay khi xong!)
window._offSyncPollTimer = null;
window._offSyncNotifiedJobs = window._offSyncNotifiedJobs || new Set();
window.theoDoiTienDoDongBoOffSheet = function(targetJobId) {
  const badge = document.getElementById('badgeDongBoOffSheetLive');
  if (badge) {
    badge.className = 'badge rounded-pill bg-dark text-warning border border-dark d-inline-flex align-items-center gap-1';
    badge.innerHTML = '<span class="spinner-border spinner-border-sm" style="width:10px;height:10px;"></span>Đang đồng bộ 2 Sheet...';
  }
  if (window._offSyncPollTimer) clearTimeout(window._offSyncPollTimer);

  let ticks = 0;
  const pollOnce = async () => {
    ticks++;
    try {
      const r = await fetch(`${API_BASE}/xin-off/sync-status?_t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      const st = await r.json();
      const b = document.getElementById('badgeDongBoOffSheetLive');
      const recent = Array.isArray(st.recent) ? st.recent : [];
      const hitJob = targetJobId ? recent.find(j => j.id === targetJobId) : recent[0];

      if (st.pendingCount > 0 || st.isFlushing) {
        if (b) {
          b.className = 'badge rounded-pill bg-dark text-warning d-inline-flex align-items-center gap-1';
          b.innerHTML = `<span class="spinner-border spinner-border-sm" style="width:10px;height:10px;"></span>Đang điền Sheet nền${st.pendingCount > 0 ? ` (${st.pendingCount} chờ)` : ''}...`;
        }
        if (ticks < 30) {
          window._offSyncPollTimer = setTimeout(pollOnce, 2500);
        }
        return;
      }

      if (hitJob && !window._offSyncNotifiedJobs.has(hitJob.id)) {
        window._offSyncNotifiedJobs.add(hitJob.id);
        if (hitJob.status === 'ERROR' || hitJob.status === 'WARN') {
          if (b) {
            b.className = 'badge rounded-pill bg-danger text-white';
            b.innerText = '⚠️ Kiểm tra điền Sheet';
          }
          if (typeof kv2Notify === 'function') {
            kv2Notify(`⚠️ Đồng bộ Sheet [${hitJob.label}]: ${hitJob.detail}`, 'warning', 7000);
          }
        } else {
          if (b) {
            b.className = 'badge rounded-pill bg-success text-white';
            b.innerText = `✅ Đã điền 2 Sheet (${((hitJob.durationMs || 0) / 1000).toFixed(1)}s)`;
            setTimeout(() => { if (b && b.classList.contains('bg-success')) b.classList.add('d-none'); }, 6000);
          }
        }
      } else if (b) {
        b.className = 'badge rounded-pill bg-success text-white';
        b.innerText = '✅ Đã đồng bộ xong 2 Sheet';
        setTimeout(() => { if (b && b.classList.contains('bg-success')) b.classList.add('d-none'); }, 5000);
      }
    } catch (e) {}
  };
  window._offSyncPollTimer = setTimeout(pollOnce, 2000);
};



// --- Preview Off Tuan Sau + Log Full + Dem chua dien ---
// =======================================================================
// ======= PREVIEW LỊCH OFF TUẦN SAU (STICKY HEADER + LỌC NHÓM + DUYỆT TỔNG)
// =======================================================================

window.previewNextWeekPendingCache = [];
window.previewNextWeekFilterOnlyPending = false;

function damBaoModalPreviewOffTuanSau() {
  if (!document.getElementById('cssStickyPreviewOffTuanSau')) {
    const st = document.createElement('style');
    st.id = 'cssStickyPreviewOffTuanSau';
    st.innerHTML = `
      .preview-group-scroll-wrap {
        max-height: 54vh;
        overflow: auto;
        position: relative;
      }
      .preview-group-scroll-wrap table {
        border-collapse: separate;
        border-spacing: 0;
      }
      .preview-group-scroll-wrap thead {
        position: sticky;
        top: 0;
        z-index: 12;
      }
      .preview-group-scroll-wrap thead tr.preview-summary-row td {
        background-color: #e2e8f0 !important;
        border-bottom: 2px solid #94a3b8 !important;
        box-shadow: 0 2px 4px rgba(15, 23, 42, 0.08);
      }
      .pv-compact-table {
        width: 100%;
        min-width: 1020px;
        table-layout: fixed;
        font-size: 11.5px !important;
      }
      .pv-compact-table th,
      .pv-compact-table td {
        padding: 4px 5px !important;
        vertical-align: middle !important;
      }
      .pv-compact-table td.pv-name-cell,
      .pv-compact-table td.pv-ward-cell {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .pv-compact-table td.pv-day-cell {
        white-space: nowrap;
        overflow: hidden;
      }
      .pv-compact-table td.pv-action-cell {
        overflow: hidden;
      }
      @keyframes pvCancelOffBlink {
        0%, 100% {
          background-color: #fee2e2 !important;
          box-shadow: inset 0 0 0 2.5px #dc2626, 0 0 0 0 rgba(220, 38, 38, 0.55);
        }
        50% {
          background-color: #fef08a !important;
          box-shadow: inset 0 0 0 2.5px #ea580c, 0 0 12px 2px rgba(234, 88, 12, 0.55);
        }
      }
      @keyframes pvReviewCellPulse {
        0%, 100% {
          box-shadow: inset 0 0 0 2px #2563eb;
        }
        50% {
          box-shadow: inset 0 0 0 2.5px #0284c7, 0 0 10px 1px rgba(37, 99, 235, 0.45);
        }
      }
      .pv-compact-table tbody tr.pv-row-reviewing > td {
        background-color: #dbeafe !important;
        border-top: 2px solid #2563eb !important;
        border-bottom: 2px solid #2563eb !important;
      }
      .pv-compact-table tbody tr.pv-row-reviewing > td:first-child {
        border-left: 4px solid #1d4ed8 !important;
      }
      .pv-compact-table tbody tr td.pv-cell-cancel-blink {
        animation: pvCancelOffBlink 1.05s ease-in-out infinite !important;
        position: relative;
        z-index: 2;
      }
      .pv-compact-table tbody tr td.pv-cell-review-pulse {
        animation: pvReviewCellPulse 1.25s ease-in-out infinite !important;
      }
      .pv-m-rider-card.pv-card-reviewing {
        border: 2.5px solid #2563eb !important;
        background: #eff6ff !important;
        box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.2) !important;
      }
      .pv-m-day-pill.pv-pill-cancel-blink {
        animation: pvCancelOffBlink 1.05s ease-in-out infinite !important;
        border: 2px solid #dc2626 !important;
      }
      .pv-day-pill {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 2px;
        padding: 2px 6px;
        border-radius: 6px;
        font-size: 10px;
        font-weight: 800;
        line-height: 1.25;
        white-space: nowrap;
      }
      .pv-kpi-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px solid #cbd5e1;
        background: #fff;
        font-size: 11.5px;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.14s ease;
        white-space: nowrap;
      }
      .pv-kpi-chip:hover { border-color: #2563eb; background: #eff6ff; }
      .pv-kpi-chip.is-active { background: #0f172a; color: #fff !important; border-color: #0f172a; }
      .pv-kpi-chip.is-active .badge { background: #fff !important; color: #0f172a !important; }

      /* ===== TINH GỌN MOBILE (0% CUỘN NGANG, BỘ LỌC GẬP 1 DÒNG, THẺ 7 NGÀY T2->CN) ===== */
      .pv-filter-collapse {
        display: contents;
      }
      .pv-m-group-card {
        background: #ffffff;
        border-radius: 15px;
        border: 1.5px solid #cbd5e1;
        box-shadow: 0 3px 10px rgba(15, 23, 42, 0.06);
        overflow: hidden;
        margin-bottom: 12px;
      }
      .pv-m-group-card.has-pending {
        border-color: #93c5fd;
      }
      .pv-m-group-hdr {
        background: linear-gradient(135deg, #0f172a 0%, #334155 100%);
        color: #ffffff;
        padding: 9px 11px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .pv-m-group-card.has-pending .pv-m-group-hdr {
        background: linear-gradient(135deg, #1e40af 0%, #2563eb 100%);
      }
      .pv-m-group-name {
        font-size: 12.5px;
        font-weight: 800;
        line-height: 1.25;
      }
      .pv-m-group-sub {
        font-size: 10.5px;
        opacity: 0.88;
      }
      .pv-m-week-sum {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 4px;
        padding: 7px 8px;
        background: #f8fafc;
        border-bottom: 1px solid #e2e8f0;
      }
      .pv-m-sum-cell {
        text-align: center;
        border-radius: 8px;
        padding: 4px 2px;
        border: 1px solid #e2e8f0;
        background: #ffffff;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .pv-m-sum-cell.has-off { background: #fef2f2; border-color: #fecaca; }
      .pv-m-sum-cell.has-pend { background: #fffbeb; border-color: #f59e0b; }
      .pv-m-sum-cell.is-selected { outline: 2px solid #2563eb; background: #eff6ff; }
      .pv-m-sum-dow { font-size: 9.5px; font-weight: 700; color: #64748b; line-height: 1.1; }
      .pv-m-sum-date { font-size: 9px; font-family: var(--kv2-font-sans); font-variant-numeric: tabular-nums; color: #94a3b8; }
      .pv-m-sum-cnt {
        display: inline-block;
        min-width: 20px;
        margin-top: 2px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 800;
        font-family: var(--kv2-font-sans);
        font-variant-numeric: tabular-nums;
        padding: 0 5px;
      }
      .pv-m-sum-cnt.zero { background: #f1f5f9; color: #94a3b8; }
      .pv-m-sum-cnt.off { background: #dc2626; color: #ffffff; }
      .pv-m-sum-cnt.pend { background: #f59e0b; color: #0f172a; }
      .pv-m-rider-card {
        padding: 10px;
        border-bottom: 1px solid #eef2f7;
        background: #ffffff;
      }
      .pv-m-rider-card:last-child { border-bottom: 0; }
      .pv-m-rider-card.is-pending {
        background: linear-gradient(180deg, #fffbeb 0%, #ffffff 100%);
        border-left: 3.5px solid #f59e0b;
      }
      .pv-m-rider-card.is-need-info {
        background: linear-gradient(180deg, #eff6ff 0%, #ffffff 100%);
        border-left: 3.5px solid #2563eb;
      }
      .pv-m-rider-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        margin-bottom: 6px;
      }
      .pv-m-rider-name { font-size: 12.5px; font-weight: 800; color: #0f172a; line-height: 1.2; }
      .pv-m-rider-meta { font-size: 10.5px; color: #64748b; font-family: var(--kv2-font-sans); font-variant-numeric: tabular-nums; }
      .pv-m-days-grid {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 4px;
      }
      .pv-m-day-pill {
        border-radius: 8px;
        padding: 4px 2px;
        text-align: center;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
        min-height: 40px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
      }
      .pv-m-day-pill.is-clickable { cursor: pointer; }
      .pv-m-day-pill.is-clickable:active { transform: scale(0.95); }
      .pv-m-day-pill.st-empty { color: #94a3b8; }
      .pv-m-day-pill.st-off { background: #fee2e2; border-color: #fca5a5; color: #b91c1c; }
      .pv-m-day-pill.st-full { background: #dcfce7; border-color: #86efac; color: #15803d; }
      .pv-m-day-pill.st-pend { background: #fef3c7; border: 1.5px solid #dc2626; color: #92400e; }
      .pv-m-day-pill.st-info { background: #dbeafe; border: 1.5px solid #2563eb; color: #1d4ed8; }
      .pv-m-day-dow { font-size: 9.5px; font-weight: 700; line-height: 1.1; }
      .pv-m-day-val { font-size: 9px; font-weight: 800; line-height: 1.15; margin-top: 2px; word-break: break-word; }
      .pv-m-req-box {
        margin-top: 8px;
        padding: 8px 9px;
        border-radius: 10px;
        background: #ffffff;
        border: 1px solid #fde68a;
        box-shadow: 0 1px 4px rgba(15, 23, 42, 0.04);
      }
      .pv-m-req-actions {
        display: flex;
        gap: 5px;
        margin-top: 7px;
      }
      .pv-m-req-actions .btn {
        font-size: 11px;
        padding: 5px 7px;
        font-weight: 700;
        border-radius: 8px;
      }
      .pv-m-quiet-toggle {
        width: 100%;
        border: 0;
        background: #f8fafc;
        color: #475569;
        padding: 8px 10px;
        font-size: 11.5px;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: space-between;
        cursor: pointer;
        border-top: 1px dashed #cbd5e1;
      }
      .pv-m-quiet-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 7px 10px;
        border-top: 1px solid #f1f5f9;
        font-size: 12px;
      }
      #previewMobileDaySheet {
        position: absolute;
        left: 10px;
        right: 10px;
        bottom: 52px;
        z-index: 30;
        background: #0f172a;
        color: #f8fafc;
        border-radius: 14px;
        padding: 11px 13px;
        box-shadow: 0 14px 36px rgba(15, 23, 42, 0.45);
        display: none;
      }
      #previewMobileDaySheet.show {
        display: block;
      }
      .kv2-mobile-collapse-filters {
        display: flex;
      }
      @media (max-width: 767.98px) {
        #modalPreviewOffTuanSau .modal-dialog,
        #modalTongHopDonXinPhep .modal-dialog,
        #modalLogDuyetPhep .modal-dialog {
          max-width: 100vw !important;
          margin: 0 !important;
        }
        #modalPreviewOffTuanSau .modal-content,
        #modalTongHopDonXinPhep .modal-content,
        #modalLogDuyetPhep .modal-content {
          border-radius: 0 !important;
          height: 100vh;
          height: 100dvh;
          max-height: 100dvh;
        }
        #bodyModalPreviewOffTuanSau,
        #modalTongHopDonXinPhep .modal-body,
        #modalLogDuyetPhep .modal-body {
          max-height: none !important;
          flex: 1 1 auto !important;
          overflow-y: auto !important;
          -webkit-overflow-scrolling: touch;
        }
        #bodyModalPreviewOffTuanSau {
          padding: 9px !important;
        }
        #modalPreviewOffTuanSau .preview-group-scroll-wrap {
          max-height: none !important;
        }
        .pv-filter-collapse {
          display: none;
          width: 100%;
          flex-wrap: wrap;
          gap: 8px;
          padding-top: 8px;
          margin-top: 6px;
          border-top: 1px dashed #cbd5e1;
        }
        .pv-filter-collapse.is-open {
          display: flex !important;
        }
        .pv-filter-collapse > select,
        .pv-filter-collapse > input {
          width: 100% !important;
        }
        #selCaPreviewNext,
        #selQuanPreviewNext {
          width: calc(50% - 4px) !important;
        }
        #selWeekPreviewNext {
          width: auto !important;
          flex: 1 1 0%;
          min-width: 0;
          font-size: 12px !important;
        }
        .kv2-mobile-collapse-filters {
          display: none !important;
        }
        .kv2-mobile-collapse-filters.is-open {
          display: flex !important;
        }
        .kv2-kpi-mobile-strip {
          flex-wrap: nowrap !important;
          overflow-x: auto !important;
          -webkit-overflow-scrolling: touch;
          padding-bottom: 2px;
        }
        .kv2-kpi-mobile-strip > div {
          flex: 0 0 auto !important;
          width: 112px !important;
        }
      }
      @media (max-width: 991.98px) {
        #modalPreviewOffTuanSau .preview-group-scroll-wrap {
          max-height: none !important;
        }
      }

      /* ===== DARK MODE & TỐI GIẢN CHO PREVIEW TUẦN (PC & MOBILE) ===== */
      html.kv2-dark-mode .preview-group-scroll-wrap thead tr.preview-summary-row td {
        background-color: #1e293b !important;
        color: #f8fafc !important;
        border-bottom-color: #475569 !important;
      }
      html.kv2-dark-mode .pv-compact-table tbody tr.pv-row-reviewing > td {
        background-color: rgba(37, 99, 235, 0.28) !important;
        color: #ffffff !important;
      }
      html.kv2-dark-mode .pv-kpi-chip {
        background: #18181b !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
      }
      html.kv2-dark-mode .pv-kpi-chip:hover {
        background: #1e293b !important;
        border-color: #60a5fa !important;
        color: #ffffff !important;
      }
      html.kv2-dark-mode .pv-kpi-chip.is-active {
        background: #2563eb !important;
        border-color: #3b82f6 !important;
        color: #ffffff !important;
      }
      html.kv2-dark-mode .pv-kpi-chip.is-active .badge {
        background: rgba(255, 255, 255, 0.22) !important;
        color: #ffffff !important;
      }
      html.kv2-dark-mode .pv-m-group-card {
        background: #111827 !important;
        border-color: #334155 !important;
      }
      html.kv2-dark-mode .pv-m-week-sum {
        background: #0f172a !important;
        border-bottom-color: #334155 !important;
      }
      html.kv2-dark-mode .pv-m-sum-cell {
        background: #18181b !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
      }
      html.kv2-dark-mode .pv-m-sum-cell.has-off { background: rgba(220, 38, 38, 0.2) !important; border-color: rgba(248, 113, 113, 0.5) !important; }
      html.kv2-dark-mode .pv-m-sum-cell.has-pend { background: rgba(245, 158, 11, 0.2) !important; border-color: #f59e0b !important; }
      html.kv2-dark-mode .pv-m-sum-cell.is-selected { background: rgba(37, 99, 235, 0.26) !important; outline-color: #60a5fa !important; }
      html.kv2-dark-mode .pv-m-sum-cnt.zero { background: #1e293b !important; color: #94a3b8 !important; }
      html.kv2-dark-mode .pv-m-rider-card {
        background: #111827 !important;
        border-bottom-color: #1e293b !important;
      }
      html.kv2-dark-mode .pv-m-rider-card.is-pending {
        background: rgba(245, 158, 11, 0.12) !important;
        border-left-color: #f59e0b !important;
      }
      html.kv2-dark-mode .pv-m-rider-card.is-need-info,
      html.kv2-dark-mode .pv-m-rider-card.pv-card-reviewing {
        background: rgba(37, 99, 235, 0.18) !important;
        border-color: #3b82f6 !important;
      }
      html.kv2-dark-mode .pv-m-rider-name { color: #f8fafc !important; }
      html.kv2-dark-mode .pv-m-rider-meta { color: #94a3b8 !important; }
      html.kv2-dark-mode .pv-m-day-pill {
        background: #1e293b !important;
        border-color: #334155 !important;
        color: #cbd5e1 !important;
      }
      html.kv2-dark-mode .pv-m-day-pill.st-off { background: rgba(220, 38, 38, 0.24) !important; border-color: rgba(248, 113, 113, 0.55) !important; color: #fecaca !important; }
      html.kv2-dark-mode .pv-m-day-pill.st-full { background: rgba(22, 163, 74, 0.22) !important; border-color: rgba(74, 222, 128, 0.5) !important; color: #bbf7d0 !important; }
      html.kv2-dark-mode .pv-m-day-pill.st-pend { background: rgba(245, 158, 11, 0.24) !important; border-color: #f87171 !important; color: #fde68a !important; }
      html.kv2-dark-mode .pv-m-day-pill.st-info { background: rgba(37, 99, 235, 0.26) !important; border-color: #60a5fa !important; color: #bfdbfe !important; }
      html.kv2-dark-mode .pv-m-req-box {
        background: #0f172a !important;
        border-color: rgba(245, 158, 11, 0.45) !important;
        color: #e2e8f0 !important;
      }
      html.kv2-dark-mode .pv-m-quiet-toggle {
        background: #1e293b !important;
        color: #cbd5e1 !important;
        border-top-color: #334155 !important;
      }
      html.kv2-dark-mode .pv-m-quiet-row {
        border-top-color: #1e293b !important;
        color: #e2e8f0 !important;
      }
    `;
    document.head.appendChild(st);
  }

  let modalEl = document.getElementById('modalPreviewOffTuanSau');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
            <div class="modal fade" id="modalPreviewOffTuanSau" tabindex="-1" aria-hidden="true" style="z-index: 1075; background: rgba(15,23,42,0.45);">

        <div class="modal-dialog modal-xl modal-fullscreen-md-down modal-dialog-centered modal-dialog-scrollable" style="max-width: 96vw;">
          <div class="modal-content border-0 shadow-lg position-relative" style="border-radius: 16px;">
            <div class="modal-header bg-dark text-white py-2 px-3 d-flex align-items-center justify-content-between gap-2">
              <div style="min-width:0;">
                <h6 class="modal-title fw-bold mb-0 text-truncate" style="font-size: 0.92rem;">
                  <i class="bi bi-calendar2-range-fill text-info me-2"></i><span class="d-none d-md-inline">PREVIEW TUẦN — LỊCH OFF GOM THEO NHÓM (CỘT X)</span><span class="d-md-none">Preview Tuần</span>
                </h6>
                <div class="small opacity-75 d-none d-md-block" id="subTitlePreviewTuanSau" style="font-size: 11.5px;">
                  Đọc trực tiếp đơn chờ duyệt từ DUYỆT OFF RIDER KV2 kết hợp lịch đã có trên TỔNG QUAN RD
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <span class="badge bg-danger rounded-pill font-monospace d-md-none" id="badgeTotalPendingMobileHdr" style="font-size:10.5px;">0 chờ</span>
                <button type="button" class="kv2-help-btn" onclick="moModalHuongDanFTE('APPROVE')" title="Hướng dẫn Preview &amp; Duyệt tổng nhóm tuần sau">?</button>
                <button type="button" class="btn-close btn-close-white m-0" data-bs-dismiss="modal"></button>
              </div>
            </div>

            <!-- THANH LỌC (DESKTOP 1 HÀNG ĐỦ | MOBILE 1 DÒNG GỌN + NGĂN KÉO LỌC GẬP MỞ) -->
            <div class="px-2 px-md-3 py-2 bg-white border-bottom d-flex flex-wrap align-items-center gap-1 gap-md-2">
              <select id="selWeekPreviewNext" class="form-select form-select-sm fw-bold border-primary text-primary" style="width: 215px;" onchange="window._previewMobileDayFilterIdx = -1; window.dongChiTietOPreviewMobile(); window.renderPreviewOffTuanSau()"></select>

              <!-- CỤM NÚT NHANH CHỈ HIỆN TRÊN MOBILE -->
              <div class="d-flex d-md-none align-items-center gap-1 flex-shrink-0">
                <button type="button" class="btn btn-sm btn-outline-primary fw-bold py-1 px-2 d-inline-flex align-items-center gap-1" id="btnPreviewMobileFilterToggle" style="font-size:11.5px;" onclick="window.toggleBoLocPreviewMobile()">
                  <i class="bi bi-funnel-fill"></i><span>Lọc</span><span class="badge bg-primary rounded-pill d-none" id="lblPreviewMobileFilterCount" style="font-size:9.5px;">0</span>
                </button>
                <button type="button" class="btn btn-sm btn-outline-secondary fw-bold py-1 px-2" id="btnPreviewMobileViewToggle" style="font-size:12px;" onclick="window.doiCheDoXemPreviewMobile()" title="Chuyển giữa dạng Thẻ gọn và Bảng ngang">
                  <i class="bi bi-table"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" style="font-size:12px;" onclick="window.moModalPreviewOffTuanSau(true)" title="Tải lại dữ liệu">
                  <i class="bi bi-arrow-clockwise"></i>
                </button>
              </div>

              <!-- BỘ LỌC CHI TIẾT (DESKTOP HIỆN INLINE | MOBILE GẬP TRONG NGĂN KÉO) -->
              <div id="previewMobileFilterCollapse" class="pv-filter-collapse">
                <select id="selCaPreviewNext" class="form-select form-select-sm fw-semibold" style="width: 105px;" onchange="window.capNhatDropdownNhomPreview(); window.renderPreviewOffTuanSau();">
                  <option value="ALL">Tất cả Ca</option>
                  <option value="COT 1">COT 1</option>
                  <option value="COT 2">COT 2</option>
                </select>
                <select id="selQuanPreviewNext" class="form-select form-select-sm fw-semibold" style="width: 130px;" onchange="window.capNhatDropdownNhomPreview(); window.renderPreviewOffTuanSau();">
                  <option value="ALL">Tất cả Quận</option>
                  <option value="Quận 2">Quận 2</option>
                  <option value="Quận 4">Quận 4</option>
                  <option value="Quận 7">Quận 7</option>
                  <option value="Quận 9">Quận 9</option>
                  <option value="Bình Thạnh">Bình Thạnh</option>
                  <option value="BK">BACKUP (BK)</option>
                </select>
                <select id="selNhomPreviewNext" class="form-select form-select-sm fw-bold border-info text-dark" style="width: 210px;" onchange="window.renderPreviewOffTuanSau()">
                  <option value="ALL">Tất cả Nhóm (Cột X)</option>
                </select>
                <input type="text" id="txtSearchPreviewNext" class="form-control form-control-sm" style="width: 180px;" placeholder="🔍 Tìm tên RD, ID..." oninput="window.renderPreviewOffTuanSau()">

                <div class="form-check form-switch ms-1 mb-0">
                  <input class="form-check-input" type="checkbox" id="chkOnlyPendingGroupNext" onchange="window.previewNextWeekFilterOnlyPending = this.checked; window.renderPreviewOffTuanSau();">
                  <label class="form-check-label small fw-bold text-danger" for="chkOnlyPendingGroupNext" style="cursor:pointer;">Chỉ nhóm chờ duyệt</label>
                </div>

                <div class="d-flex d-md-none w-100 justify-content-between align-items-center pt-1">
                  <button type="button" class="btn btn-xs btn-outline-secondary fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xoaBoLocPreviewMobile()">Đặt lại lọc</button>
                  <button type="button" class="btn btn-xs btn-primary fw-bold py-1 px-3" style="font-size:11.5px;" onclick="window.toggleBoLocPreviewMobile(false)">Xong ✓</button>
                </div>

                <div class="ms-auto d-none d-md-flex align-items-center gap-2">
                  <span class="badge bg-danger fs-6" id="badgeTotalPendingInWeekPreview">0 đơn chờ duyệt</span>
                  <button type="button" class="btn btn-sm btn-outline-primary fw-bold" onclick="window.moModalPreviewOffTuanSau(true)">
                    <i class="bi bi-arrow-clockwise me-1"></i>Tải lại
                  </button>
                </div>
              </div>
            </div>

            <!-- DẢI TÓM TẮT NHANH CHỈ HIỆN TRÊN MOBILE (1 DÒNG MỎNG) -->
            <div id="previewMobileStatusStrip" class="px-2 py-1 bg-light border-bottom d-flex d-md-none align-items-center justify-content-between gap-2" style="font-size: 11px;">
              <div id="lblPreviewMobileFilterSummary" class="text-truncate text-secondary fw-semibold">Chạm vào thứ (T2→CN) để lọc nhanh</div>
              <span id="lblPreviewMobileModePill" class="badge bg-dark text-white flex-shrink-0" style="font-size: 9.5px;">📱 Dạng Thẻ</span>
            </div>

            <!-- DẢI KPI TRẠNG THÁI TUẦN + LOG FULL & COUNT RIDER CHƯA ĐIỀN TUẦN -->
            <div id="barKpiPreviewOffTuanSau" class="px-2 px-md-3 py-1 bg-light border-bottom d-flex flex-wrap align-items-center gap-1 gap-md-2" style="font-size: 11.5px;">
              <div id="pvKpiStatusChips" class="d-flex flex-wrap align-items-center gap-1"></div>
              <div class="ms-auto d-flex flex-wrap align-items-center gap-1">
                <button type="button" class="btn btn-xs btn-outline-success bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.moModalLogFullVaChuaDienTuan('FULL', document.getElementById('selWeekPreviewNext')?.value)">
                  <i class="bi bi-journal-check me-1"></i>Log FULL <span class="badge bg-success ms-1" id="pvBtnCntFull">0</span>
                </button>
                <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.moModalLogFullVaChuaDienTuan('UNREG', document.getElementById('selWeekPreviewNext')?.value)">
                  <i class="bi bi-person-exclamation me-1"></i>Chưa điền <span class="badge bg-danger ms-1" id="pvBtnCntUnreg">0</span>
                </button>
                <span class="d-none d-xl-inline text-muted ms-1" style="font-size:11px;">💡 Rê chuột / bấm <b>ⓘ</b> để xem lý do chi tiết</span>
              </div>
            </div>

            <div class="modal-body p-3 bg-light" id="bodyModalPreviewOffTuanSau" style="max-height: 72vh;">
              <div class="text-center py-5 text-muted">
                <span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải dữ liệu Preview Tuần...
              </div>
            </div>

            <!-- BOTTOM SHEET XEM CHI TIẾT Ô NGÀY / OFF THÁNG TRÊN MOBILE (THAY HOVER) -->
            <div id="previewMobileDaySheet">
              <div class="d-flex justify-content-between align-items-start gap-2">
                <div style="min-width:0;">
                  <div class="fw-bold" id="pvMobileSheetTitle" style="font-size: 12.5px;"></div>
                  <div class="small mt-1" id="pvMobileSheetBody" style="font-size: 11.5px; line-height: 1.45; color: #e2e8f0;"></div>
                </div>
                <button type="button" class="btn-close btn-close-white btn-sm flex-shrink-0" onclick="window.dongChiTietOPreviewMobile()"></button>
              </div>
            </div>

            <div class="modal-footer bg-white border-top py-2 px-3 d-flex flex-nowrap justify-content-between align-items-center gap-2">
              <div class="small text-muted text-truncate" id="footerPreviewOffTuanSau" style="font-size: 11.5px;"></div>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-3 px-md-4 flex-shrink-0" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalPreviewOffTuanSau');
    modalEl.addEventListener('hidden.bs.modal', () => {
      window.dongChiTietOPreviewMobile();
      window._previewHighlightRiderId = '';
      window._previewHighlightDates = [];
      window._previewHighlightIsCancel = false;
      if (document.getElementById('modalDuyetOff')?.classList.contains('show')) {
        setTimeout(() => document.body.classList.add('modal-open'), 150);
      }
    });

  }
  return modalEl;
}

window._previewMobileViewMode = 'CARD';
window._previewMobileDayFilterIdx = -1;
window._previewMobileExpandedQuietGroups = {};

window.toggleBoLocPreviewMobile = function(forceOpen) {
  const box = document.getElementById('previewMobileFilterCollapse');
  if (!box) return;
  const next = typeof forceOpen === 'boolean' ? forceOpen : !box.classList.contains('is-open');
  box.classList.toggle('is-open', next);
};

window.xoaBoLocPreviewMobile = function() {
  const ca = document.getElementById('selCaPreviewNext');
  const q = document.getElementById('selQuanPreviewNext');
  const nh = document.getElementById('selNhomPreviewNext');
  const kw = document.getElementById('txtSearchPreviewNext');
  const chk = document.getElementById('chkOnlyPendingGroupNext');
  if (ca) ca.value = 'ALL';
  if (q) q.value = 'ALL';
  if (kw) kw.value = '';
  if (chk) chk.checked = false;
  window.previewNextWeekFilterOnlyPending = false;
  window._previewStatusQuickFilter = 'ALL';
  window._previewMobileDayFilterIdx = -1;
  window.capNhatDropdownNhomPreview();
  if (nh) nh.value = 'ALL';
  window.renderPreviewOffTuanSau();
};

window.doiCheDoXemPreviewMobile = function() {
  window._previewMobileViewMode = window._previewMobileViewMode === 'TABLE' ? 'CARD' : 'TABLE';
  const btn = document.getElementById('btnPreviewMobileViewToggle');
  const pill = document.getElementById('lblPreviewMobileModePill');
  const isTable = window._previewMobileViewMode === 'TABLE';
  if (btn) {
    btn.className = isTable ? 'btn btn-sm btn-dark fw-bold py-1 px-2' : 'btn btn-sm btn-outline-secondary fw-bold py-1 px-2';
    btn.innerHTML = isTable ? '<i class="bi bi-card-list"></i>' : '<i class="bi bi-table"></i>';
  }
  if (pill) pill.textContent = isTable ? '📊 Dạng Bảng' : '📱 Dạng Thẻ';
  window.dongChiTietOPreviewMobile();
  window.renderPreviewOffTuanSau();
};

window.chonNgayLocPreviewMobile = function(dIdx) {
  window._previewMobileDayFilterIdx = window._previewMobileDayFilterIdx === dIdx ? -1 : dIdx;
  window.dongChiTietOPreviewMobile();
  window.renderPreviewOffTuanSau();
};

window.toggleNhomQuietPreviewMobile = function(encKey) {
  const k = decodeURIComponent(encKey || '');
  window._previewMobileExpandedQuietGroups[k] = !window._previewMobileExpandedQuietGroups[k];
  window.renderPreviewOffTuanSau();
};

window.moChiTietOPreviewMobile = function(tk) {
  const data = window._previewTooltipDataMap && window._previewTooltipDataMap[tk];
  const sheet = document.getElementById('previewMobileDaySheet');
  if (!data || !sheet) return;
  const titleEl = document.getElementById('pvMobileSheetTitle');
  const bodyEl = document.getElementById('pvMobileSheetBody');
  if (titleEl) {
    titleEl.style.color = data.titleColor || '#fbbf24';
    titleEl.textContent = data.title || 'Chi tiết ngày OFF';
  }
  if (bodyEl) {
    bodyEl.innerHTML = `
      ${data.loai ? `<div style="color:${data.loaiColor || '#fde047'}; font-weight:700;">${escapeHtmlOffTip(data.loai)}</div>` : ''}
      ${data.lyDo ? `<div class="mt-1">${escapeHtmlOffTip(data.lyDo)}</div>` : ''}
      ${data.extra ? `<div class="mt-1 opacity-75">${escapeHtmlOffTip(data.extra)}</div>` : ''}
      ${data.hasImg ? `<div class="mt-1 text-info fw-semibold">🖼️ Đơn có đính kèm ảnh minh chứng (bấm nút Ảnh ở dưới)</div>` : ''}`;
  }
  sheet.classList.add('show');
};

window.dongChiTietOPreviewMobile = function() {
  const sheet = document.getElementById('previewMobileDaySheet');
  if (sheet) sheet.classList.remove('show');
};

// POPUP CHI TIẾT LỊCH OFF THÁNG CỦA 1 RIDER KHI BẤM VÀO CỘT "OFF T..." (HIỆN RÕ TỪNG NGÀY LÀ OFF PHÉP HAY OFF TUẦN!)
window.moChiTietOffThangRiderPreview = function(tkMonth) {
  if (typeof window.anTooltipOffO === 'function') window.anTooltipOffO();
  const payload = window._previewMonthDetailMap && window._previewMonthDetailMap[tkMonth];
  if (!payload) return;

  let modalEl = document.getElementById('modalChiTietOffThangPreview');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalChiTietOffThangPreview" tabindex="-1" aria-hidden="true" style="z-index: 1092;">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius:16px;">
            <div class="modal-header bg-dark text-white py-2 px-3 d-flex align-items-center justify-content-between gap-2">
              <div style="min-width:0;">
                <h6 class="modal-title fw-bold mb-0 text-truncate" id="ttlChiTietOffThangPv" style="font-size:0.95rem;"></h6>
                <div class="small opacity-75 text-truncate" id="subChiTietOffThangPv" style="font-size:11.5px;"></div>
              </div>
              <button type="button" class="btn-close btn-close-white m-0" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3" id="bodyChiTietOffThangPv"></div>
            <div class="modal-footer py-2 px-3 d-flex justify-content-between align-items-center">
              <span class="small text-muted" style="font-size:11.5px;">Phân loại tự động từ <b>TỔNG QUAN RD</b> + <b>LƯU ĐIỀN OFF</b> + <b>DUYỆT OFF RIDER KV2</b></span>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-3" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalChiTietOffThangPreview');
    modalEl.addEventListener('hidden.bs.modal', () => {
      if (document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show')) {
        setTimeout(() => document.body.classList.add('modal-open'), 120);
      }
    });
  }

  const mStat = payload.mStat || {};
  const items = Array.isArray(mStat.allMonthItems) ? mStat.allMonthItems : [];
  const ttlEl = document.getElementById('ttlChiTietOffThangPv');
  const subEl = document.getElementById('subChiTietOffThangPv');
  const bodyEl = document.getElementById('bodyChiTietOffThangPv');

  if (ttlEl) ttlEl.innerHTML = `<i class="bi bi-calendar2-check-fill text-info me-2"></i>CHI TIẾT OFF THÁNG ${payload.monthNum} — ${escapeHtmlOffTip(payload.riderName)} (${escapeHtmlOffTip(payload.riderId)})`;
  if (subEl) subEl.textContent = [payload.ca, payload.phuong ? `Phường ${payload.phuong}` : '', payload.nhom].filter(Boolean).join(' • ');

  const kpiChips = [
    `<span class="badge px-2 py-2" style="background:#7c3aed; color:#fff; font-size:12px;">🟣 OFF Phép: <b>${mStat.phepCnt || 0}</b> ngày</span>`,
    `<span class="badge px-2 py-2" style="background:#0284c7; color:#fff; font-size:12px;">🔵 OFF Tuần: <b>${mStat.tuanCnt || 0}</b> ngày</span>`
  ];
  if ((mStat.suddenCnt || 0) > 0) {
    kpiChips.push(`<span class="badge bg-danger px-2 py-2" style="font-size:12px;">🔴 OFF Đột xuất: <b>${mStat.suddenCnt}</b> ngày</span>`);
  }
  if ((mStat.partialCnt || 0) > 0) {
    kpiChips.push(`<span class="badge px-2 py-2" style="background:#d97706; color:#fff; font-size:12px;">🟠 OFF Pick/Deli: <b>${mStat.partialCnt}</b> ngày</span>`);
  }
  if ((mStat.pendingCount || 0) > 0) {
    kpiChips.push(`<span class="badge bg-warning text-dark px-2 py-2" style="font-size:12px;">⏳ Chờ duyệt thêm: <b>+${mStat.pendingCount}</b> ngày</span>`);
  }

  window._pvMonthProofImgs = window._pvMonthProofImgs || {};
  let rowsHtml = '';
  if (items.length === 0) {
    rowsHtml = `<div class="text-center py-4 text-muted border rounded-3">Rider chưa có ngày OFF nào trong Tháng ${payload.monthNum}.</div>`;
  } else {
    rowsHtml = `
      <div class="table-responsive border rounded-3">
        <table class="table table-hover align-middle mb-0" style="font-size:13px;">
          <thead>
            <tr>
              <th style="width:90px;">Ngày</th>
              <th style="width:95px;">Thứ</th>
              <th style="width:140px;">Loại OFF</th>
              <th style="width:120px;">Trạng thái</th>
              <th>Lý do &amp; Thông tin duyệt</th>
            </tr>
          </thead>
          <tbody>
            ${items.map((it, idx) => {
              const ti = it.typeInfo || {};
              const imgKey = `${tkMonth}_${idx}`;
              if (ti.hinhAnh) window._pvMonthProofImgs[imgKey] = ti.hinhAnh;
              const statusBadge = it.isPending
                ? `<span class="badge ${it.status.includes('bổ sung') ? 'bg-info text-dark' : 'bg-warning text-dark'}">⏳ ${escapeHtmlOffTip(it.status)}</span>`
                : `<span class="badge bg-success-subtle text-success border border-success-subtle">✅ Đã duyệt</span>`;
              const metaLine = [
                ti.nguoiDuyet ? `👤 ${ti.nguoiDuyet}` : '',
                ti.thoiGian ? `🕒 ${ti.thoiGian}` : ''
              ].filter(Boolean).join(' • ');
              const imgBtn = ti.hinhAnh
                ? ` <button type="button" class="btn btn-xs btn-outline-primary py-0 px-2 ms-1 fw-bold" style="font-size:11px;" onclick="if(typeof window.xemAnhMinhChung==='function'){window.xemAnhMinhChung(window._pvMonthProofImgs['${imgKey}'])}">🖼️ Xem ảnh</button>`
                : '';
              return `
                <tr>
                  <td class="fw-bold font-monospace">${escapeHtmlOffTip(it.ddmm)}</td>
                  <td class="text-muted small">${escapeHtmlOffTip(it.thu || '—')}</td>
                  <td><span class="badge px-2 py-1 fw-bold" style="${ti.badgeStyle || 'background:#0284c7;color:#fff;'} font-size:11.5px;">${escapeHtmlOffTip(it.label || 'OFF Tuần')}</span></td>
                  <td>${statusBadge}</td>
                  <td>
                    <div class="fw-semibold" style="font-size:12.5px;">${escapeHtmlOffTip(ti.lyDo || '—')}${imgBtn}</div>
                    ${metaLine ? `<div class="text-muted small" style="font-size:11px;">${escapeHtmlOffTip(metaLine)}</div>` : ''}
                  </td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  if (bodyEl) {
    bodyEl.innerHTML = `
      <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
        ${kpiChips.join('')}
        <span class="ms-auto small fw-bold text-muted">Tổng dự kiến tháng ${payload.monthNum}: <b class="text-danger">${mStat.totalProjected || 0} ngày</b></span>
      </div>
      ${rowsHtml}`;
  }

  if (typeof window.kv2ShowStackedModal === 'function') window.kv2ShowStackedModal(modalEl);
  else bootstrap.Modal.getOrCreateInstance(modalEl).show();
};

window.capNhatBadgeBoLocPreviewMobile = function(weekDaysRef) {
  const ca = document.getElementById('selCaPreviewNext')?.value || 'ALL';
  const quan = document.getElementById('selQuanPreviewNext')?.value || 'ALL';
  const nhom = document.getElementById('selNhomPreviewNext')?.value || 'ALL';
  const kw = (document.getElementById('txtSearchPreviewNext')?.value || '').trim();
  const onlyP = Boolean(window.previewNextWeekFilterOnlyPending);

  let cnt = 0;
  const parts = [];
  if (ca !== 'ALL') { cnt++; parts.push(ca); }
  if (quan !== 'ALL') { cnt++; parts.push(quan); }
  if (nhom !== 'ALL') { cnt++; parts.push(nhom); }
  if (kw) { cnt++; parts.push(`"${kw}"`); }
  if (onlyP) { cnt++; parts.push('Chỉ chờ duyệt'); }

  const cntEl = document.getElementById('lblPreviewMobileFilterCount');
  const btnEl = document.getElementById('btnPreviewMobileFilterToggle');
  if (cntEl) {
    cntEl.textContent = String(cnt);
    cntEl.classList.toggle('d-none', cnt === 0);
  }
  if (btnEl) {
    btnEl.classList.toggle('btn-primary', cnt > 0);
    btnEl.classList.toggle('text-white', cnt > 0);
    btnEl.classList.toggle('btn-outline-primary', cnt === 0);
  }

  const sumEl = document.getElementById('lblPreviewMobileFilterSummary');
  if (sumEl) {
    const dIdx = window._previewMobileDayFilterIdx;
    const wd = (Array.isArray(weekDaysRef) && dIdx >= 0) ? weekDaysRef[dIdx] : null;
    if (wd) {
      sumEl.innerHTML = `<span class="badge bg-primary">Lọc ${escapeHtmlOffTip(wd.thuNgan)} (${escapeHtmlOffTip(wd.ddmm)})</span> <a href="#" class="text-danger fw-bold ms-1 text-decoration-none" onclick="event.preventDefault(); window.chonNgayLocPreviewMobile(${dIdx})">✕ Bỏ lọc ngày</a>`;
    } else if (parts.length > 0) {
      sumEl.innerHTML = `<span class="badge bg-primary-subtle text-primary border border-primary-subtle">${escapeHtmlOffTip(parts.slice(0, 2).join(' • '))}${parts.length > 2 ? ` +${parts.length - 2}` : ''}</span>`;
    } else {
      sumEl.textContent = 'Chạm vào thứ (T2→CN) để lọc nhanh';
    }
  }
};

function layDanhSachTuanChoPreview() {
  const allDates = dateHeadersGlobal || [];
  let firstMonIdx = allDates.findIndex(d => (d.thu || '').includes('Thứ 2') || (d.thu || '').includes('T2'));
  if (firstMonIdx === -1) firstMonIdx = 0;

  const nextWeekDays = lay7NgayTuanSauChuan();
  const nextMonDDMM = nextWeekDays[0]?.dateStr || '';
  const weeks = [];
  let defaultIdx = -1;
  let wNo = 1;

  for (let i = firstMonIdx; i < allDates.length; i += 7) {
    const slice = allDates.slice(i, i + 7);
    if (slice.length === 0) continue;
    const startDDMM = String(slice[0].date || '').substring(0, 5);
    const endDDMM = String(slice[slice.length - 1].date || '').substring(0, 5);
    const isNextWeek = slice.some(d => String(d.date || '').startsWith(nextMonDDMM));
    if (isNextWeek) defaultIdx = weeks.length;
    weeks.push({
      key: `SHEET_${i}`,
      label: `${isNextWeek ? '⭐ Tuần sau — ' : ''}Tuần ${wNo}: ${startDDMM} ➔ ${endDDMM}`,
      days: slice.map(dh => ({
        date: String(dh.date || ''),
        ddmm: String(dh.date || '').substring(0, 5),
        thu: dh.thu || '',
        thuNgan: (dh.thu || '').replace('Thứ ', 'T').replace('Chủ nhật', 'CN').replace('Chủ Nhật', 'CN')
      }))
    });
    wNo++;
  }

  if (defaultIdx === -1) {
    weeks.unshift({
      key: 'AUTO_NEXT_WEEK',
      label: `⭐ Tuần sau: ${nextWeekDays[0].dateStr} ➔ ${nextWeekDays[6].dateStr}`,
      days: nextWeekDays.map(d => ({
        date: d.dateStr,
        ddmm: d.dateStr,
        thu: d.thu,
        thuNgan: d.thuNgan
      }))
    });
    defaultIdx = 0;
  }

  return { weeks, defaultIdx };
}

window.capNhatDropdownNhomPreview = function() {
  const selNhom = document.getElementById('selNhomPreviewNext');
  if (!selNhom) return;

  const prevSelected = selNhom.value || 'ALL';
  const caFilter = document.getElementById('selCaPreviewNext')?.value || 'ALL';
  const quanFilter = document.getElementById('selQuanPreviewNext')?.value || 'ALL';

  const groupCountMap = {};
  const groupNamesOrdered = [];

  (ridersData || []).forEach(rd => {
    if (caFilter !== 'ALL' && !(rd.ca || '').includes(caFilter)) return;
    if (!khopQuanPreview(rd, quanFilter)) return;

    const gKey = chuanHoaTenNhomPreview(rd);
    if (!groupCountMap[gKey]) {
      groupCountMap[gKey] = 0;
      groupNamesOrdered.push(gKey);
    }
    groupCountMap[gKey]++;
  });

  selNhom.innerHTML = `<option value="ALL">Tất cả Nhóm (${groupNamesOrdered.length})</option>` +
    groupNamesOrdered.map(g => `<option value="${escapeHtmlOffTip(g)}">${escapeHtmlOffTip(g)} (${groupCountMap[g]} RD)</option>`).join('');

  selNhom.value = groupNamesOrdered.includes(prevSelected) ? prevSelected : 'ALL';
};

window._previewStatusQuickFilter = 'ALL'; // ALL | OFF | FULL | UNREG
window._previewLoadSeq = 0;
window._kv2FullLogCache = window._kv2FullLogCache || [];
window._kv2FullLogFetchedAt = window._kv2FullLogFetchedAt || 0;

window.taiLogDangKyFullTuan = async function(force = false) {
  if (!force && window._kv2FullLogCache.length > 0 && (Date.now() - window._kv2FullLogFetchedAt < 20000)) {
    return window._kv2FullLogCache;
  }
  try {
    const res = await fetch(`${API_BASE}/xin-off/full-log${force ? '?force=1&_t=' + Date.now() : ''}`, {
      credentials: 'same-origin',
      cache: 'no-store'
    });
    const data = await res.json();
    if (res.ok && data.success && Array.isArray(data.data)) {
      window._kv2FullLogCache = data.data;
      window._kv2FullLogFetchedAt = Date.now();
    }
  } catch (e) {}
  return window._kv2FullLogCache;
};

// Lọc sạch tag hệ thống dài ([VƯỢT 1 NGÀY/TUẦN...], [TRÙNG SLOT...]) để nhãn Preview siêu gọn
function tachNhanNganDonPreview(req) {
  const rawNgay = String(req?.ngayNghi || '').trim();
  const rawLyDo = String(req?.lyDo || '').trim();
  const upNgay = rawNgay.toUpperCase();
  const upLyDo = rawLyDo.toUpperCase();
  const isFull = upNgay.startsWith('FULL') || upLyDo.includes('[LÀM FULL]');
  const isCancelOff = upNgay.includes('HỦY OFF') || upLyDo.includes('[LÀM BÙ') || upLyDo.includes('HỦY OFF:');
  const isSwapSingle = upLyDo.includes('[ĐỔI NGÀY OFF') || (upNgay.includes('ĐỔI') && !isCancelOff);
  const cancelOldDates = [];
  const normPair = (s) => {
    const m = String(s || '').match(/(\d{1,2})[\/\-](\d{1,2})/);
    return m ? `${String(m[1]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}` : '';
  };
  if (isCancelOff) {
    const mLamBu = rawLyDo.match(/\[LÀM BÙ\s*\/\s*HỦY OFF:\s*(\d{1,2}[\/\-]\d{1,2})\]/i);
    if (mLamBu) {
      const d = normPair(mLamBu[1]);
      if (d) cancelOldDates.push(d);
    } else {
      parseDDMMListFromRequestStr(rawNgay).forEach(d => cancelOldDates.push(d));
    }
  } else if (isSwapSingle) {
    const mDoi = rawLyDo.match(/\[ĐỔI NGÀY OFF:\s*Hủy\s*(\d{1,2}[\/\-]\d{1,2})/i);
    if (mDoi) {
      const d = normPair(mDoi[1]);
      if (d) cancelOldDates.push(d);
    }
  }
  const isConflict = Boolean(req?.hasSlotConflictTag || upLyDo.includes('TRÙNG SLOT'));
  const isOverLimit = Boolean(req?.hasOverLimitTag || Number(req?.soNgayOffTuanCuaDon || 0) >= 2 || upLyDo.includes('VƯỢT 1 NGÀY'));
  const isNeedInfo = String(req?.trangThai || '').toLowerCase().includes('bổ sung');
  const isSupplemented = !isNeedInfo && String(req?.yeuCauBoSung || '').includes('[ĐÃ BỔ SUNG');

  let shortType = 'OFF';
  if (isFull) shortType = 'FULL';
  else if (upLyDo.includes('[OFF PHÉP]') || upLyDo.includes('[OFF PHEP]')) shortType = 'PHÉP';
  else if (upLyDo.includes('[ĐỔI NGÀY OFF') || upNgay.includes('ĐỔI')) shortType = 'ĐỔI';
  else if (upLyDo.includes('[LÀM BÙ') || upNgay.includes('HỦY OFF')) shortType = 'HỦY';
  else if (upLyDo.includes('[OFF PICK]')) shortType = 'PICK';
  else if (upLyDo.includes('[OFF DELI]')) shortType = 'DELI';

  const cleanReason = rawLyDo
    .replace(/\[(?:VƯỢT 1 NGÀY[^\]]*|TRÙNG SLOT[^\]]*|ĐÃ TÁCH ĐƠN[^\]]*|LÀM FULL|OFF[^\]]*)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const warnParts = [];
  const mTrung = rawLyDo.match(/\[TRÙNG SLOT[^\]]*\]/i);
  if (mTrung) warnParts.push(mTrung[0]);
  const mVuot = rawLyDo.match(/\[VƯỢT 1 NGÀY[^\]]*\]/i);
  if (mVuot) warnParts.push(mVuot[0]);

  return {
    shortType,
    isFull,
    isCancelOff,
    isSwapSingle,
    cancelOldDates,
    isConflict,
    isOverLimit,
    isNeedInfo,
    isSupplemented,
    cleanReason: cleanReason || rawLyDo || 'Không có lý do',
    warnDetail: warnParts.join(' • ')
  };
}

// Tự động nhận diện ngày Lễ chung toàn trạm (>= 75% tổng Rider KV2 đều OFF trên Sheet, VD: Tết Dương lịch 01/01)
function layTapNgayLeChungToanTram(weekDays, ridersListRef) {
  const holidaySet = new Set();
  const list = Array.isArray(ridersListRef) && ridersListRef.length > 0
    ? ridersListRef
    : ((typeof ridersData !== 'undefined' && ridersData.length > 0) ? ridersData : (window.ridersData || []));
  if (list.length < 20 || !Array.isArray(weekDays)) return holidaySet;
  const threshold = Math.floor(list.length * 0.75);
  weekDays.forEach(wd => {
    const dd = wd.ddmm || wd.dateStr || wd.date;
    if (!dd) return;
    let cnt = 0;
    for (let i = 0; i < list.length; i++) {
      const rd = list[i];
      const sv = rd.dailySchedule ? (rd.dailySchedule[wd.date] || rd.dailySchedule[dd] || '') : '';
      if (String(sv).toLowerCase().includes('off')) cnt++;
    }
    if (cnt >= threshold) holidaySet.add(dd);
  });
  return holidaySet;
}

// Kiểm tra 1 Rider đã duyệt FULL tuần (đối chiếu cả rd.approvedFullDays lẫn Log FULL từ API, không tính ngày lễ chung toàn trạm)
function layThongTinFullDaDuyetCuaRiderTrongTuan(rd, weekDays, companyHolidaySet = null) {
  if (!rd || !Array.isArray(weekDays) || weekDays.length === 0) return null;
  const holSet = companyHolidaySet || layTapNgayLeChungToanTram(weekDays);
  const hasPersonalSheetOff = weekDays.some(wd => {
    const dd = wd.ddmm || wd.dateStr || wd.date;
    if (holSet.has(dd)) return false;
    const sv = rd.dailySchedule ? (rd.dailySchedule[wd.date] || rd.dailySchedule[dd] || '') : '';
    return String(sv).toLowerCase().includes('off');
  });
  if (hasPersonalSheetOff) return null;
  for (const wd of weekDays) {
    if (rd.approvedFullDays && rd.approvedFullDays[wd.ddmm]) {
      return rd.approvedFullDays[wd.ddmm];
    }
  }
  const weekSet = new Set(weekDays.map(w => w.ddmm));
  const rid = String(rd.id || '').trim();
  const hitLog = (window._kv2FullLogCache || []).find(it =>
    String(it.riderId || '').trim() === rid &&
    String(it.status || '').toLowerCase().includes('đã duyệt') &&
    !it.hasOffOverride &&
    Array.isArray(it.weekDays) &&
    it.weekDays.some(d => weekSet.has(d))
  );
  if (hitLog) {
    return {
      rangeStr: hitLog.rangeStr || '',
      lyDo: hitLog.lyDo || 'Đăng ký làm FULL tuần',
      nguoiDuyet: hitLog.nguoiDuyet || '',
      thoiGian: hitLog.thoiGianXuLy || hitLog.timestamp || ''
    };
  }
  return null;
}

window.chonLocTrangThaiTuanPreview = function(mode) {
  window._previewStatusQuickFilter = (window._previewStatusQuickFilter === mode && mode !== 'ALL') ? 'ALL' : (mode || 'ALL');
  window.renderPreviewOffTuanSau();
};

window.moModalPreviewOffTuanSau = async function(isRefreshOnly = false, opts = {}) {
  const modalEl = damBaoModalPreviewOffTuanSau();
  const bodyEl = document.getElementById('bodyModalPreviewOffTuanSau');
  const silent = Boolean(opts && opts.silent);
  const mySeq = ++window._previewLoadSeq;

  if (!isRefreshOnly) {
    if (!opts?.keepHighlight) {
      window._previewHighlightRiderId = '';
      window._previewHighlightDates = [];
      window._previewHighlightIsCancel = false;
    }
    if (typeof window.kv2ShowStackedModal === 'function') {
      window.kv2ShowStackedModal(modalEl);
    } else {
      const isOverDuyet = document.getElementById('modalDuyetOff')?.classList.contains('show');
      bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: isOverDuyet ? false : true }).show();
    }
    const selCa0 = document.getElementById('selCaPreviewNext');
    const selQuan0 = document.getElementById('selQuanPreviewNext');
    const selNhom0 = document.getElementById('selNhomPreviewNext');
    const txt0 = document.getElementById('txtSearchPreviewNext');
    const chk0 = document.getElementById('chkOnlyPendingGroupNext');
    if (selCa0) selCa0.value = 'ALL';
    if (selQuan0) selQuan0.value = 'ALL';
    if (selNhom0) selNhom0.value = 'ALL';
    if (txt0) txt0.value = '';
    window.previewNextWeekFilterOnlyPending = false;
    window._previewStatusQuickFilter = 'ALL';
    if (chk0) chk0.checked = false;
  }

  const prevScrollTop = (bodyEl && silent) ? bodyEl.scrollTop : 0;
  if (bodyEl && !silent) {
    bodyEl.innerHTML = '<div class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang đồng bộ danh sách nhóm (Cột X), Log FULL và đơn chờ duyệt...</div>';
  }

  try {
    const tasks = [
      fetch(`${API_BASE}/xin-off/list?force=1&_t=${Date.now()}`, { cache: 'no-store' }).then(r => r.json()).catch(() => null),
      window.taiLogDangKyFullTuan(true),
      fetch(`${API_BASE}/xin-off/all`, { cache: 'no-cache' }).then(r => r.json()).catch(() => null)
    ];
    if ((!ridersData || ridersData.length === 0 || isRefreshOnly) && typeof loadRiderData === 'function') {
      tasks.push(loadRiderData(true));
    }

    const [offData, , allOffData] = await Promise.all(tasks);
    if (mySeq !== window._previewLoadSeq) return; // Tránh response cũ ghi đè response mới hơn

    if (allOffData && allOffData.success && Array.isArray(allOffData.data)) {
      window._allOffRequestsCache = allOffData.data;
    }
    if (offData && offData.success && Array.isArray(offData.data)) {
      window.previewNextWeekPendingCache = offData.data;
      window._duyetOffAllList = offData.data;
    } else if (!silent) {
      window.previewNextWeekPendingCache = [];
    }

    const selWeek = document.getElementById('selWeekPreviewNext');
    const { weeks, defaultIdx } = layDanhSachTuanChoPreview();
    window._previewWeeksList = weeks;
    if (selWeek) {
      const prevVal = isRefreshOnly ? selWeek.value : '';
      selWeek.innerHTML = weeks.map((w, idx) => `<option value="${idx}">${w.label}</option>`).join('');
      selWeek.value = (prevVal !== '' && weeks[prevVal]) ? prevVal : String(defaultIdx);
    }

    window.capNhatDropdownNhomPreview();
    window.renderPreviewOffTuanSau();
    if (bodyEl && silent) {
      bodyEl.scrollTop = prevScrollTop;
    }
    window.dongBoThongBaoDonChoDuyet(window.previewNextWeekPendingCache);
    if (typeof window.capNhatThongKeFullVaChuaDienTuan === 'function') {
      window.capNhatThongKeFullVaChuaDienTuan();
    }
  } catch (err) {
    if (bodyEl && !silent) bodyEl.innerHTML = `<div class="alert alert-danger m-3">❌ Lỗi tải dữ liệu Preview: ${err.message}</div>`;
  }
};

window.moPreviewTuanCuaDon = async function(riderId, ngayNghiStr) {
  const rawN = String(ngayNghiStr || '').trim();
  let targetDDMMs = [];
  if (rawN.toUpperCase().startsWith('FULL')) {
    const mDates = rawN.match(/\d{1,2}[\/\-]\d{1,2}/g) || [];
    targetDDMMs = mDates.map(s => {
      const p = s.split(/[\/\-]/);
      return `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
    });
  } else {
    targetDDMMs = parseDDMMListFromRequestStr(rawN);
  }
  window._previewHighlightRiderId = String(riderId || '').trim();
  window._previewHighlightDates = targetDDMMs;
  window._previewHighlightIsCancel = rawN.toUpperCase().includes('HỦY') || rawN.toUpperCase().includes('ĐỔI');

  await window.moModalPreviewOffTuanSau(false, { keepHighlight: true });

  const weeks = window._previewWeeksList || [];
  const selWeek = document.getElementById('selWeekPreviewNext');
  if (selWeek && targetDDMMs.length > 0) {
    const foundIdx = weeks.findIndex(w =>
      Array.isArray(w.days) && w.days.some(d => targetDDMMs.includes(d.ddmm))
    );
    if (foundIdx !== -1) {
      selWeek.value = String(foundIdx);
    }
  }

  // 2. Tự động lọc đúng Nhóm (Cột X) của Rider đó để xem nhanh số lượng OFF trong nhóm
  window.capNhatDropdownNhomPreview();
  const selNhom = document.getElementById('selNhomPreviewNext');
  const rdInfo = (ridersData || []).find(r => String(r.id).trim() === String(riderId).trim());
  if (rdInfo && selNhom) {
    const grpName = chuanHoaTenNhomPreview(rdInfo);
    const hasOpt = Array.from(selNhom.options).some(opt => opt.value === grpName);
    if (hasOpt) selNhom.value = grpName;
  }

  window.renderPreviewOffTuanSau();
};


window.renderPreviewOffTuanSau = function() {
  const bodyEl = document.getElementById('bodyModalPreviewOffTuanSau');
  const badgeTotalPending = document.getElementById('badgeTotalPendingInWeekPreview');
  const footerEl = document.getElementById('footerPreviewOffTuanSau');
  if (!bodyEl) return;

  const selWeekIdx = parseInt(document.getElementById('selWeekPreviewNext')?.value || '0', 10);
  const weekObj = (window._previewWeeksList || [])[selWeekIdx];
  if (!weekObj) {
    bodyEl.innerHTML = '<div class="text-center py-4 text-muted">Không có dữ liệu tuần để hiển thị.</div>';
    return;
  }

  const weekDays = weekObj.days;
  const weekDDMMSet = new Set(weekDays.map(d => d.ddmm));

  // Xác định tháng chính của tuần đang Preview để đếm tổng số ngày OFF trong tháng của từng Rider
  const monthFreqMap = {};
  weekDays.forEach(wd => {
    const mNum = parseMonthDayFromDateStr(wd.ddmm).month;
    if (mNum > 0) monthFreqMap[mNum] = (monthFreqMap[mNum] || 0) + 1;
  });
  let previewTargetMonth = 0;
  let maxMonthFreq = -1;
  Object.keys(monthFreqMap).forEach(mStr => {
    if (monthFreqMap[mStr] > maxMonthFreq) {
      maxMonthFreq = monthFreqMap[mStr];
      previewTargetMonth = parseInt(mStr, 10);
    }
  });
  if (!previewTargetMonth) previewTargetMonth = layNgayHomNayVNClient().getMonth() + 1;
  const previewMonthLabel = `T${previewTargetMonth}`;

  // Helper phân loại chuẩn từng ngày OFF: OFF Phép vs OFF Tuần vs OFF Đột xuất vs OFF Pick/Deli
  window.phanLoaiChiTietNgayOffPreview = function(sheetVal, detObj, histReq, pendReq) {
    const det = detObj || {};
    const sVal = String(sheetVal || '').trim();
    const sUp = sVal.toUpperCase();
    const detLoaiUp = String(det.loai || '').toUpperCase();
    const detLyDoUp = String(det.lyDo || '').toUpperCase();
    const srcReq = pendReq || histReq || null;
    const reqLyDo = String(srcReq?.lyDo || '');
    const reqLyDoUp = reqLyDo.toUpperCase();
    const reqHopLeLow = String(srcReq?.hopLe || '').toLowerCase();

    const isOffPhep =
      sUp.includes('PHÉP') || sUp.includes('PHEP') ||
      detLoaiUp.includes('PHÉP') || detLoaiUp.includes('PHEP') ||
      detLyDoUp.includes('[OFF PHÉP]') || detLyDoUp.includes('[OFF PHEP]') ||
      reqLyDoUp.includes('[OFF PHÉP]') || reqLyDoUp.includes('[OFF PHEP]') ||
      reqHopLeLow.includes('off phép') || reqHopLeLow.includes('off phep');
    const isOffPick =
      sUp.includes('PICK') || detLoaiUp.includes('PICK') || reqLyDoUp.includes('[OFF PICK]');
    const isOffDeli =
      sUp.includes('DELI') || detLoaiUp.includes('DELI') || reqLyDoUp.includes('[OFF DELI]');
    const isOffDx =
      sVal.toLowerCase().includes('đột xuất') || sVal.toLowerCase().includes('(đx)') ||
      detLoaiUp.includes('ĐỘT XUẤT') || detLoaiUp.includes('(ĐX)') ||
      reqHopLeLow.includes('đột xuất') || reqLyDoUp.includes('[OFF ĐỘT XUẤT]');

    const cleanReasonRaw = String(det.lyDo || reqLyDo || '')
      .replace(/\[(?:VƯỢT 1 NGÀY[^\]]*|TRÙNG SLOT[^\]]*|ĐÃ TÁCH ĐƠN[^\]]*|LÀM FULL|OFF[^\]]*)\]/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (isOffPhep) {
      return {
        code: 'OFF_PHEP',
        label: 'OFF Phép',
        shortLbl: 'PHÉP',
        badgeStyle: 'background:#7c3aed; color:#ffffff;',
        badgeCls: 'text-white',
        textColor: '#a78bfa',
        isOffPhep: true,
        isDx: false,
        lyDo: cleanReasonRaw || 'Nghỉ phép năm (Đã ĐK App Rider)',
        nguoiDuyet: window.chuanHoaTenFteChiTenClient(det.nguoiDien || srcReq?.nguoiDuyet || ''),
        thoiGian: det.thoiGian || srcReq?.thoiGianXuLy || srcReq?.timestamp || '',
        hinhAnh: srcReq?.hinhAnh || ''
      };
    }
    if (isOffPick) {
      return {
        code: 'OFF_PICK',
        label: 'OFF Pick',
        shortLbl: 'PICK',
        badgeStyle: 'background:#d97706; color:#ffffff;',
        badgeCls: 'text-white',
        textColor: '#fbbf24',
        isOffPhep: false,
        isDx: isOffDx,
        lyDo: cleanReasonRaw || 'Nghỉ ca Lấy hàng (Pick)',
        nguoiDuyet: window.chuanHoaTenFteChiTenClient(det.nguoiDien || srcReq?.nguoiDuyet || ''),
        thoiGian: det.thoiGian || srcReq?.thoiGianXuLy || srcReq?.timestamp || '',
        hinhAnh: srcReq?.hinhAnh || ''
      };
    }
    if (isOffDeli) {
      return {
        code: 'OFF_DELI',
        label: 'OFF Deli',
        shortLbl: 'DELI',
        badgeStyle: 'background:#ea580c; color:#ffffff;',
        badgeCls: 'text-white',
        textColor: '#fb923c',
        isOffPhep: false,
        isDx: isOffDx,
        lyDo: cleanReasonRaw || 'Nghỉ ca Giao hàng (Deli)',
        nguoiDuyet: window.chuanHoaTenFteChiTenClient(det.nguoiDien || srcReq?.nguoiDuyet || ''),
        thoiGian: det.thoiGian || srcReq?.thoiGianXuLy || srcReq?.timestamp || '',
        hinhAnh: srcReq?.hinhAnh || ''
      };
    }
    if (isOffDx) {
      return {
        code: 'OFF_DOT_XUAT',
        label: 'OFF Đột xuất',
        shortLbl: 'ĐX',
        badgeStyle: 'background:#dc2626; color:#ffffff;',
        badgeCls: 'text-white',
        textColor: '#f87171',
        isOffPhep: false,
        isDx: true,
        lyDo: cleanReasonRaw || 'OFF đột xuất trong tuần',
        nguoiDuyet: window.chuanHoaTenFteChiTenClient(det.nguoiDien || srcReq?.nguoiDuyet || ''),
        thoiGian: det.thoiGian || srcReq?.thoiGianXuLy || srcReq?.timestamp || '',
        hinhAnh: srcReq?.hinhAnh || ''
      };
    }
    return {
      code: 'OFF_TUAN',
      label: 'OFF Tuần',
      shortLbl: 'OFF',
      badgeStyle: 'background:#0284c7; color:#ffffff;',
      badgeCls: 'text-white',
      textColor: '#38bdf8',
      isOffPhep: false,
      isDx: false,
      lyDo: cleanReasonRaw || 'Nghỉ định kỳ trong tuần',
      nguoiDuyet: window.chuanHoaTenFteChiTenClient(det.nguoiDien || srcReq?.nguoiDuyet || ''),
      thoiGian: det.thoiGian || srcReq?.thoiGianXuLy || srcReq?.timestamp || '',
      hinhAnh: srcReq?.hinhAnh || ''
    };
  };

  // Lập bản đồ đơn ĐÃ DUYỆT trong tháng từ /api/xin-off/all để nhận diện chuẩn 100% OFF Phép vs OFF Tuần theo từng ngày!
  const approvedHistByRiderDate = {};
  (window._allOffRequestsCache || []).forEach(rq => {
    const rId = String(rq.riderId || '').trim();
    const stLow = String(rq.trangThai || '').toLowerCase();
    const rawN = String(rq.ngayNghi || '').trim();
    const rawL = String(rq.lyDo || '').trim();
    if (!rId || !stLow.includes('đã duyệt')) return;
    if (typeof window.laDonLamFullClient === 'function' ? window.laDonLamFullClient(rawN, rawL) : (rawN.toUpperCase().startsWith('FULL') || (rawL.toUpperCase().includes('[LÀM FULL]') && !/\d{1,2}\/\d{1,2}/.test(rawN)))) return;
    if (rawN.toUpperCase().includes('HỦY OFF') || rawL.toUpperCase().includes('[LÀM BÙ')) return;
    parseDDMMListFromRequestStr(rawN).forEach(ddmm => {
      if (parseMonthDayFromDateStr(ddmm).month !== previewTargetMonth) return;
      if (!approvedHistByRiderDate[rId]) approvedHistByRiderDate[rId] = {};
      // Ưu tiên bản ghi mới hơn hoặc bản ghi có [OFF PHÉP]
      const prev = approvedHistByRiderDate[rId][ddmm];
      const curIsPhep = rawL.toUpperCase().includes('[OFF PHÉP]') || rawL.toUpperCase().includes('[OFF PHEP]') || String(rq.hopLe || '').toLowerCase().includes('off phép');
      if (!prev || curIsPhep) {
        approvedHistByRiderDate[rId][ddmm] = rq;
      }
    });
  });

  // Gom toàn bộ ngày OFF đang chờ duyệt trong tháng previewTargetMonth (kèm đầy đủ metadata loại OFF Phép / OFF Tuần!)
  const pendingMonthDatesByRider = {};
  (window.previewNextWeekPendingCache || []).forEach(req => {
    const rId = String(req.riderId || '').trim();
    const rawN = String(req.ngayNghi || '').trim();
    const rawL = String(req.lyDo || '').trim();
    const isFullReq = typeof window.laDonLamFullClient === 'function'
      ? window.laDonLamFullClient(rawN, rawL)
      : (rawN.toUpperCase().startsWith('FULL') || (rawL.toUpperCase().includes('[LÀM FULL]') && !/\d{1,2}\/\d{1,2}/.test(rawN)));
    if (!rId || isFullReq) return;
    if (rawN.toUpperCase().includes('HỦY OFF') || rawL.toUpperCase().includes('[LÀM BÙ')) return;
    const dList = parseDDMMListFromRequestStr(rawN);
    dList.forEach(ddmm => {
      if (parseMonthDayFromDateStr(ddmm).month === previewTargetMonth) {
        if (!pendingMonthDatesByRider[rId]) pendingMonthDatesByRider[rId] = {};
        if (!pendingMonthDatesByRider[rId][ddmm]) pendingMonthDatesByRider[rId][ddmm] = req;
      }
    });
  });

  // Lập bảng tra thứ theo dd/mm từ dateHeadersGlobal
  const thuByDdmmMap = {};
  (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal) ? dateHeadersGlobal : []).forEach(dh => {
    const p = parseMonthDayFromDateStr(dh.date);
    if (p.day && p.month && dh.thu) {
      thuByDdmmMap[`${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}`] = dh.thu;
    }
  });
  weekDays.forEach(wd => {
    if (wd.ddmm && wd.thu && !thuByDdmmMap[wd.ddmm]) thuByDdmmMap[wd.ddmm] = wd.thu;
  });

  // Hàm đếm tổng ngày OFF của 1 Rider trong tháng previewTargetMonth (phân tách chuẩn OFF Phép vs OFF Tuần vs Đột xuất!)
  const tinhOffTrongThangRider = (rd) => {
    const rIdStr = String(rd.id || '').trim();
    const sheetOffDates = [];
    const sheetOffSet = new Set();
    let phepCnt = 0;
    let tuanCnt = 0;
    let suddenCnt = 0;
    let partialCnt = 0;
    const sched = rd.dailySchedule || {};
    const headersRef = (typeof dateHeadersGlobal !== 'undefined' && dateHeadersGlobal.length > 0)
      ? dateHeadersGlobal
      : Object.keys(sched).map(d => ({ date: d }));

    headersRef.forEach(dh => {
      const dStr = String(dh.date || '');
      const { day, month } = parseMonthDayFromDateStr(dStr);
      if (month !== previewTargetMonth || !day) return;
      const val = String(sched[dStr] || '').trim();
      if (!val.toLowerCase().includes('off')) return;
      const ddmm = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
      if (!sheetOffSet.has(ddmm)) {
        sheetOffSet.add(ddmm);
        const detObj = (rd.offDetails && rd.offDetails[ddmm]) || null;
        const histReq = (approvedHistByRiderDate[rIdStr] && approvedHistByRiderDate[rIdStr][ddmm]) || null;
        const typeInfo = window.phanLoaiChiTietNgayOffPreview(val, detObj, histReq, null);
        if (typeInfo.code === 'OFF_PHEP') phepCnt++;
        else if (typeInfo.code === 'OFF_DOT_XUAT') suddenCnt++;
        else if (typeInfo.code === 'OFF_PICK' || typeInfo.code === 'OFF_DELI') partialCnt++;
        else tuanCnt++;
        sheetOffDates.push({
          ddmm,
          dayNum: day,
          thu: dh.thu || thuByDdmmMap[ddmm] || '',
          rawVal: val,
          label: typeInfo.label,
          typeInfo,
          status: 'Đã duyệt',
          isPending: false
        });
      }
    });

    const pendMap = pendingMonthDatesByRider[rIdStr] || {};
    const pendingNewDates = Object.keys(pendMap)
      .filter(d => !sheetOffSet.has(d))
      .sort((a, b) => parseMonthDayFromDateStr(a).day - parseMonthDayFromDateStr(b).day)
      .map(ddmm => {
        const req = pendMap[ddmm];
        const typeInfo = window.phanLoaiChiTietNgayOffPreview('', null, null, req);
        const isNeedInfo = String(req?.trangThai || '').toLowerCase().includes('bổ sung');
        return {
          ddmm,
          dayNum: parseMonthDayFromDateStr(ddmm).day,
          thu: thuByDdmmMap[ddmm] || '',
          rawVal: req?.ngayNghi || '',
          label: typeInfo.label,
          typeInfo,
          status: isNeedInfo ? 'Chờ bổ sung' : 'Chờ duyệt',
          isPending: true,
          reqRowIndex: req?.rowIndex || 0
        };
      });

    sheetOffDates.sort((a, b) => a.dayNum - b.dayNum);
    const allMonthItems = [...sheetOffDates, ...pendingNewDates].sort((a, b) => a.dayNum - b.dayNum);
    return {
      sheetCount: sheetOffDates.length,
      pendingCount: pendingNewDates.length,
      totalProjected: sheetOffDates.length + pendingNewDates.length,
      phepCnt,
      tuanCnt,
      suddenCnt,
      partialCnt,
      sheetOffDates,
      pendingNewDates,
      allMonthItems
    };
  };

  const caFilter = document.getElementById('selCaPreviewNext')?.value || 'ALL';
  const quanFilter = document.getElementById('selQuanPreviewNext')?.value || 'ALL';
  const nhomFilter = document.getElementById('selNhomPreviewNext')?.value || 'ALL';
  const kw = (document.getElementById('txtSearchPreviewNext')?.value || '').trim().toLowerCase();
  const onlyPendingGroup = Boolean(window.previewNextWeekFilterOnlyPending);

  const pendingByRider = {};
(window.previewNextWeekPendingCache || []).forEach(req => {
  const rId = String(req.riderId || '').trim();
  const isFullReq = typeof window.laDonLamFullClient === 'function'
    ? window.laDonLamFullClient(req.ngayNghi, req.lyDo)
    : (String(req.ngayNghi || '').toUpperCase().startsWith('FULL') || (String(req.lyDo || '').toUpperCase().includes('[LÀM FULL]') && !/\d{1,2}\/\d{1,2}/.test(String(req.ngayNghi || ''))));

  let inWeekDates = [];
  if (isFullReq) {
    const mDates = String(req.ngayNghi || '').match(/\d{1,2}[\/\-]\d{1,2}/g) || [];
    const normM = mDates.map(s => {
      const p = s.split(/[\/\-]/);
      return `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
    });
    if (normM.length > 0 && !normM.some(d => weekDDMMSet.has(d))) return;
  } else {
    const datesDDMM = parseDDMMListFromRequestStr(req.ngayNghi);
    inWeekDates = datesDDMM.filter(d => weekDDMMSet.has(d));
    if (inWeekDates.length === 0) return;
  }

  const parsedMeta = tachNhanNganDonPreview(req);
  const loaiReq = parsedMeta.shortType;
  const lyDoClean = parsedMeta.cleanReason;

  if (!pendingByRider[rId]) pendingByRider[rId] = [];
  pendingByRider[rId].push({ ...req, isFullReq, inWeekDates, loaiReq, lyDoClean, meta: parsedMeta });
});

  const companyHolidaySet = layTapNgayLeChungToanTram(weekDays, ridersData);
  const groupsMap = {};
  const groupOrder = [];
  let kpiAllRiders = 0;
  let kpiOffRiders = 0;
  let kpiFullRiders = 0;
  let kpiUnregRiders = 0;
  const statusFilter = window._previewStatusQuickFilter || 'ALL';

  (ridersData || []).forEach(rd => {
    if (caFilter !== 'ALL' && !(rd.ca || '').includes(caFilter)) return;
    if (!khopQuanPreview(rd, quanFilter)) return;

    const groupKey = chuanHoaTenNhomPreview(rd);
    if (nhomFilter !== 'ALL' && groupKey !== nhomFilter) return;

    if (kw) {
      const hay = boDauChuoiLocOff(`${groupKey} ${rd.id} ${rd.name} ${rd.quanDeli || ''} ${rd.phuongDeli || ''}`);
      if (!hay.includes(boDauChuoiLocOff(kw))) return;
    }

    const rdReqs = pendingByRider[String(rd.id).trim()] || [];
    const hasPersonalSheetOff = weekDays.some(wd => {
      if (companyHolidaySet.has(wd.ddmm)) return false;
      const sv = rd.dailySchedule ? (rd.dailySchedule[wd.date] || rd.dailySchedule[wd.ddmm] || '') : '';
      return String(sv).toLowerCase().includes('off');
    });
    const hasPersonalPendOff = rdReqs.some(rq => !rq.isFullReq && rq.inWeekDates.some(d => !companyHolidaySet.has(d)));
    const fullReqObj = rdReqs.find(rq => rq.isFullReq);
    const approvedFullObj = !hasPersonalSheetOff ? layThongTinFullDaDuyetCuaRiderTrongTuan(rd, weekDays, companyHolidaySet) : null;

    let weekStatus = 'UNREG';
    if (approvedFullObj || fullReqObj) weekStatus = 'FULL';
    else if (hasPersonalSheetOff || hasPersonalPendOff) weekStatus = 'OFF';

    kpiAllRiders++;
    if (weekStatus === 'OFF') kpiOffRiders++;
    else if (weekStatus === 'FULL') kpiFullRiders++;
    else kpiUnregRiders++;

    if (statusFilter !== 'ALL' && weekStatus !== statusFilter) return;

    if (!groupsMap[groupKey]) {
      groupsMap[groupKey] = {
        name: groupKey,
        riders: [],
        pendingReqs: [],
        dayTotals: Array(weekDays.length).fill(0),
        dayPendingTotals: Array(weekDays.length).fill(0),
        monthOffSum: 0,
        monthPendSum: 0,
        fullCount: 0,
        unregCount: 0
      };
      groupOrder.push(groupKey);
    }

    const monthStat = tinhOffTrongThangRider(rd);
    const grp = groupsMap[groupKey];
    grp.riders.push({ rd, pendingReqs: rdReqs, monthStat, weekStatus, approvedFullObj, fullReqObj });
    grp.monthOffSum += monthStat.sheetCount;
    grp.monthPendSum += monthStat.pendingCount;
    if (weekStatus === 'FULL') grp.fullCount++;
    if (weekStatus === 'UNREG') grp.unregCount++;
    rdReqs.forEach(rq => grp.pendingReqs.push(rq));

    weekDays.forEach((wd, dIdx) => {
      const sheetVal = rd.dailySchedule ? (rd.dailySchedule[wd.date] || rd.dailySchedule[wd.ddmm] || '') : '';
      const hasSheet = String(sheetVal).toLowerCase().includes('off');
      const hasPend = rdReqs.some(rq => rq.inWeekDates.includes(wd.ddmm));
      if (hasSheet || hasPend) grp.dayTotals[dIdx]++;
      if (hasPend) grp.dayPendingTotals[dIdx]++;
    });
  });

  // Cập nhật dải KPI bấm lọc nhanh & nút Log FULL / Chưa điền trên header Preview
  const kpiChipsEl = document.getElementById('pvKpiStatusChips');
  if (kpiChipsEl) {
    const mkChip = (key, label, cnt, cls) => `
      <button type="button" class="pv-kpi-chip ${statusFilter === key ? 'is-active' : ''}" onclick="window.chonLocTrangThaiTuanPreview('${key}')">
        ${label} <span class="badge ${cls}">${cnt}</span>
      </button>`;
    kpiChipsEl.innerHTML = [
      mkChip('ALL', 'Tất cả', kpiAllRiders, 'bg-secondary'),
      mkChip('OFF', '📅 Có OFF', kpiOffRiders, 'bg-danger'),
      mkChip('FULL', '💚 ĐK FULL', kpiFullRiders, 'bg-success'),
      mkChip('UNREG', '⚠️ Chưa điền tuần', kpiUnregRiders, kpiUnregRiders > 0 ? 'bg-warning text-dark' : 'bg-secondary')
    ].join('') + (companyHolidaySet.size > 0
      ? ` <span class="badge bg-info-subtle text-primary border border-info-subtle" style="font-size:10.5px;" title="Ngày nghỉ lễ chung toàn trạm không bị tính là đã đăng ký OFF cá nhân">🎌 Lễ chung: ${Array.from(companyHolidaySet).join(', ')}</span>`
      : '');
  }
  const elBtnCntFull = document.getElementById('pvBtnCntFull');
  if (elBtnCntFull) elBtnCntFull.textContent = String(kpiFullRiders);
  const elBtnCntUnreg = document.getElementById('pvBtnCntUnreg');
  if (elBtnCntUnreg) elBtnCntUnreg.textContent = String(kpiUnregRiders);

  let groupsList = groupOrder.map(k => groupsMap[k]);
  if (onlyPendingGroup) {
    groupsList = groupsList.filter(g => g.pendingReqs.length > 0);
  }
  groupsList.sort((a, b) => {
    if ((b.pendingReqs.length > 0) !== (a.pendingReqs.length > 0)) {
      return b.pendingReqs.length > 0 ? 1 : -1;
    }
    return groupOrder.indexOf(a.name) - groupOrder.indexOf(b.name);
  });

  const totalPendingShown = groupsList.reduce((s, g) => s + g.pendingReqs.length, 0);
  const totalRidersShown = groupsList.reduce((s, g) => s + g.riders.length, 0);
  if (badgeTotalPending) badgeTotalPending.innerText = `${totalPendingShown} đơn chờ duyệt`;
  const mobileHdrBadge = document.getElementById('badgeTotalPendingMobileHdr');
  if (mobileHdrBadge) {
    mobileHdrBadge.innerText = `${totalPendingShown} chờ`;
    mobileHdrBadge.className = totalPendingShown > 0
      ? 'badge bg-danger rounded-pill font-monospace d-md-none'
      : 'badge bg-success rounded-pill font-monospace d-md-none';
  }
  if (footerEl) {
    footerEl.innerHTML = `<span class="d-none d-md-inline">Hiển thị <b>${groupsList.length} nhóm</b> • <b>${totalRidersShown} RD</b> • <b class="text-danger">${totalPendingShown} chờ</b> • <b class="text-success">${kpiFullRiders} FULL</b> • <b class="text-warning-emphasis">${kpiUnregRiders} chưa điền</b> (${escapeHtmlOffTip(weekObj.label)})</span><span class="d-md-none"><b>${groupsList.length} nhóm</b> • ${kpiFullRiders} FULL • <b class="text-danger">${kpiUnregRiders} chưa ĐK</b></span>`;
  }
  if (typeof window.capNhatBadgeBoLocPreviewMobile === 'function') {
    window.capNhatBadgeBoLocPreviewMobile(weekDays);
  }

  if (groupsList.length === 0) {
    bodyEl.innerHTML = '<div class="text-center py-5 text-muted">Không có nhóm nào phù hợp bộ lọc hiện tại.</div>';
    return;
  }

  const mobileIsTable = window._previewMobileViewMode === 'TABLE';
  const mobileDayFilterIdx = (window._previewMobileDayFilterIdx >= 0 && window._previewMobileDayFilterIdx < weekDays.length)
    ? window._previewMobileDayFilterIdx
    : -1;

  let html = '';
  groupsList.forEach((grp, gIdx) => {
    const pendCount = grp.pendingReqs.length;
    const approvableReqs = grp.pendingReqs.filter(r => !String(r.trangThai || '').toLowerCase().includes('bổ sung'));
    const needInfoCount = pendCount - approvableReqs.length;
    const rowIndicesArr = [...new Set(approvableReqs.map(r => r.rowIndex))];
    const safeGrpName = grp.name.replace(/'/g, "\\'");

    const headerBg = pendCount > 0 ? 'bg-primary text-white' : 'bg-dark text-white';
    const approveBtnHtml = rowIndicesArr.length > 0
      ? `<button type="button" class="btn btn-sm btn-warning text-dark fw-bold shadow-sm px-3"
                 id="btnApproveGrp_${gIdx}"
                 onclick="window.duyetTongNhomTuanSau(${gIdx}, '${safeGrpName}', [${rowIndicesArr.join(',')}])">
           <i class="bi bi-check-all me-1"></i>Duyệt tổng nhóm (${rowIndicesArr.length} đơn)
         </button>`
      : (needInfoCount > 0
          ? `<span class="badge bg-warning text-dark">📝 ${needInfoCount} chờ BS</span>`
          : `<span class="badge bg-secondary">0 đơn chờ</span>`);

    const mobileApproveBtnHtml = rowIndicesArr.length > 0
      ? `<button type="button" class="btn btn-xs btn-warning text-dark fw-bold py-1 px-2 shadow-sm flex-shrink-0" style="font-size:11px; white-space:nowrap;"
                 onclick="window.duyetTongNhomTuanSau(${gIdx}, '${safeGrpName}', [${rowIndicesArr.join(',')}])">
           <i class="bi bi-check-all me-1"></i>Duyệt (${rowIndicesArr.length})
         </button>`
      : (needInfoCount > 0
          ? `<span class="badge bg-warning text-dark flex-shrink-0" style="font-size:10px;">💬 ${needInfoCount} BS</span>`
          : `<span class="badge bg-secondary flex-shrink-0" style="font-size:10px;">0 chờ</span>`);

    const sortedRiders = [...grp.riders].sort((a, b) => {
      const cmpWard = soSanhPhuongPreview(a.rd, b.rd);
      if (cmpWard !== 0) return cmpWard;
      if (b.pendingReqs.length !== a.pendingReqs.length) return b.pendingReqs.length - a.pendingReqs.length;
      return (a.rd.name || '').localeCompare(b.rd.name || '', 'vi');
    });

    const desktopRowsArr = [];
    const mobileActiveCardsArr = [];
    const mobileQuietRowsArr = [];

    const hlRiderId = String(window._previewHighlightRiderId || '').trim();
    const hlDateSet = new Set(Array.isArray(window._previewHighlightDates) ? window._previewHighlightDates : []);
    const hlIsCancel = Boolean(window._previewHighlightIsCancel);

    sortedRiders.forEach((entry, rIdx) => {
      const rd = entry.rd;
      const reqs = entry.pendingReqs;
      const hasPend = reqs.length > 0;
      const fullReq = entry.fullReqObj;
      const approvedFullInfoWeek = entry.approvedFullObj;
      const hasApprovedFullInWeek = Boolean(approvedFullInfoWeek);
      const isFocusedRider = Boolean(hlRiderId && String(rd.id || '').trim() === hlRiderId);

      const hasAnySheetOffInWeek = weekDays.some(wd => {
        if (companyHolidaySet.has(wd.ddmm)) return false;
        const sv = rd.dailySchedule ? (rd.dailySchedule[wd.date] || rd.dailySchedule[wd.ddmm] || '') : '';
        return String(sv).toLowerCase().includes('off');
      });

      let matchesMobileDayFilter = (mobileDayFilterIdx < 0);
      const mobileDayPills = [];

      const dayCellsHtml = weekDays.map((wd, dIdx) => {
        const sheetVal = rd.dailySchedule ? (rd.dailySchedule[wd.date] || rd.dailySchedule[wd.ddmm] || '') : '';
        const isSheetOff = String(sheetVal).toLowerCase().includes('off');
        const matchingReq = reqs.find(rq => !rq.isFullReq && rq.inWeekDates.includes(wd.ddmm));
        const approvedFullInfo = !hasAnySheetOffInWeek ? approvedFullInfoWeek : null;
        const isFocusedDate = isFocusedRider && hlDateSet.has(wd.ddmm);

        if (dIdx === mobileDayFilterIdx && (matchingReq || isSheetOff)) {
          matchesMobileDayFilter = true;
        }

        if (matchingReq) {
          const mInfo = matchingReq.meta || tachNhanNganDonPreview(matchingReq);
          const isNeedInfoReq = mInfo.isNeedInfo;
          const isCancelOldCell = (mInfo.isCancelOff || (mInfo.isSwapSingle && (mInfo.cancelOldDates || []).includes(wd.ddmm)));
          const reqFteClean = window.chuanHoaTenFteChiTenClient(matchingReq.nguoiDuyet || '');
          const tk = `pv_${++tipSeq}`;
          const extraLine = [
            mInfo.warnDetail,
            isNeedInfoReq && matchingReq.yeuCauBoSung ? `YC bổ sung (${reqFteClean || 'FTE'}): ${matchingReq.yeuCauBoSung}` : '',
            isSheetOff ? (isCancelOldCell ? `🔁 Rider xin HỦY lịch cũ: ${sheetVal}` : `⚠️ Trên Sheet đã có: ${sheetVal}`) : '',
            `🕒 Gửi lúc: ${matchingReq.timestamp || '—'}`
          ].filter(Boolean).join(' • ');
          window._previewTooltipDataMap[tk] = {
            title: isCancelOldCell
              ? `🔁 ${wd.ddmm} • Rider xin HỦY OFF cũ (đi làm bù)`
              : (isNeedInfoReq ? `📅 ${wd.ddmm} • Chờ Rider bổ sung` : `📅 ${wd.ddmm} • Đơn chờ duyệt (${mInfo.shortType})`),
            titleColor: isCancelOldCell ? '#f87171' : (isNeedInfoReq ? '#fb923c' : '#fbbf24'),
            loai: isCancelOldCell
              ? 'HỦY OFF / LÀM BÙ (Chờ duyệt)'
              : `${mInfo.shortType}${mInfo.isConflict ? ' • 🚨 TRÙNG SLOT' : ''}${mInfo.isOverLimit ? ' • 📌 VƯỢT 1N' : ''}`,
            loaiColor: (isCancelOldCell || mInfo.isConflict || mInfo.isOverLimit) ? '#fca5a5' : '#fde047',
            lyDo: mInfo.cleanReason,
            extra: extraLine,
            hasImg: Boolean(matchingReq.hinhAnh)
          };
          const shortCellText = isCancelOldCell
            ? '🔁 HỦY OFF'
            : (isNeedInfoReq ? 'BỔ SUNG' : (mInfo.shortType === 'OFF' ? 'CHỜ OFF' : `CHỜ ${mInfo.shortType}`));
          const warnDot = (!isCancelOldCell && (mInfo.isConflict || mInfo.isOverLimit)) ? '⚠️' : '';
          const cellAnimCls = isCancelOldCell
            ? 'pv-cell-cancel-blink'
            : (isFocusedDate ? 'pv-cell-review-pulse' : '');
          mobileDayPills.push(`
            <div class="pv-m-day-pill ${isNeedInfoReq ? 'st-info' : 'st-pend'} ${isCancelOldCell ? 'pv-pill-cancel-blink' : ''} is-clickable" onclick="window.moChiTietOPreviewMobile('${tk}')">
              <div class="pv-m-day-dow">${wd.thuNgan}</div>
              <div class="pv-m-day-val">${isCancelOldCell ? 'HỦY' : (isNeedInfoReq ? 'BS' : (warnDot || 'CHỜ'))}</div>
            </div>`);
          return `<td class="pv-day-cell ${isNeedInfoReq ? 'bg-info-subtle' : 'bg-warning-subtle'} ${cellAnimCls}" style="cursor:pointer;"
                      onmouseenter="window.hienTooltipPreviewTheoKey(event, '${tk}')"
                      onmousemove="window.diChuyenTooltipOffO(event)"
                      onmouseleave="window.anTooltipOffO()"
                      onclick="window.moChiTietOPreviewMobile('${tk}')">
            <span class="pv-day-pill ${isCancelOldCell ? 'bg-danger text-white border border-warning' : (isNeedInfoReq ? 'bg-warning text-dark border border-dark' : 'bg-warning text-dark border border-danger')}">${warnDot}${shortCellText}</span>
            ${isSheetOff ? `<div style="font-size:8.5px; line-height:1.1; margin-top:2px;"><span class="badge ${isCancelOldCell ? 'bg-dark text-warning text-decoration-line-through' : 'bg-danger'} px-1 py-0" style="font-size:8px;">${isCancelOldCell ? 'OFF cũ' : 'Đã OFF'}</span></div>` : ''}
          </td>`;
        }
        if (isSheetOff) {
          const det = (rd.offDetails && rd.offDetails[wd.ddmm]) || {};
          const histReqDay = (approvedHistByRiderDate[String(rd.id || '').trim()] && approvedHistByRiderDate[String(rd.id || '').trim()][wd.ddmm]) || null;
          const dayType = window.phanLoaiChiTietNgayOffPreview(sheetVal, det, histReqDay, null);
          const isOffPhep = dayType.isOffPhep;
          const tk = `pv_${++tipSeq}`;
          window._previewTooltipDataMap[tk] = {
            title: `📅 ${wd.ddmm} • ${dayType.label} (Đã duyệt)`,
            titleColor: dayType.textColor || '#fbbf24',
            loai: `${dayType.label} — Đã điền trên Sheet`,
            loaiColor: isOffPhep ? '#c4b5fd' : '#fde047',
            lyDo: dayType.lyDo || 'Không có lí do',
            extra: dayType.nguoiDuyet ? `👤 ${dayType.nguoiDuyet}${dayType.thoiGian ? ' • ' + dayType.thoiGian : ''}` : ''
          };
          const shortOffLbl = dayType.shortLbl;
          const focusOffBlinkCls = (isFocusedDate && hlIsCancel)
            ? 'pv-cell-cancel-blink'
            : (isFocusedDate ? 'pv-cell-review-pulse' : '');
          mobileDayPills.push(`
            <div class="pv-m-day-pill st-off ${(isFocusedDate && hlIsCancel) ? 'pv-pill-cancel-blink' : ''} is-clickable" onclick="window.moChiTietOPreviewMobile('${tk}')">
              <div class="pv-m-day-dow">${wd.thuNgan}</div>
              <div class="pv-m-day-val">${shortOffLbl}</div>
            </div>`);
          return `<td class="pv-day-cell ${focusOffBlinkCls}" style="cursor:pointer;"
                      onmouseenter="window.hienTooltipPreviewTheoKey(event, '${tk}')"
                      onmousemove="window.diChuyenTooltipOffO(event)"
                      onmouseleave="window.anTooltipOffO()"
                      onclick="window.moChiTietOPreviewMobile('${tk}')">
            <span class="pv-day-pill ${isOffPhep ? 'text-white' : 'bg-danger text-white'}" ${isOffPhep ? 'style="background:#7c3aed;"' : ''}>${shortOffLbl}</span>
          </td>`;
        }

        if (fullReq) {
          const tk = `pv_${++tipSeq}`;
          window._previewTooltipDataMap[tk] = {
            title: `📅 ${wd.ddmm} • Chờ duyệt làm FULL tuần`,
            titleColor: '#fde047',
            loai: 'CHỜ DUYỆT LÀM FULL',
            loaiColor: '#86efac',
            lyDo: fullReq.lyDoClean || 'Đăng ký làm FULL tuần sau',
            extra: `🕒 Gửi lúc: ${fullReq.timestamp || '—'}`
          };
          mobileDayPills.push(`
            <div class="pv-m-day-pill st-pend is-clickable" onclick="window.moChiTietOPreviewMobile('${tk}')">
              <div class="pv-m-day-dow">${wd.thuNgan}</div>
              <div class="pv-m-day-val">FULL?</div>
            </div>`);
          return `<td class="pv-day-cell bg-warning-subtle" style="cursor:pointer;"
                      onmouseenter="window.hienTooltipPreviewTheoKey(event, '${tk}')"
                      onmousemove="window.diChuyenTooltipOffO(event)"
                      onmouseleave="window.anTooltipOffO()">
            <span class="pv-day-pill bg-warning text-dark border border-success">CHỜ FULL</span>
          </td>`;
        }
        if (approvedFullInfo) {
          const cleanFullFte = window.chuanHoaTenFteChiTenClient(approvedFullInfo.nguoiDuyet || '');
          const tk = `pv_${++tipSeq}`;
          window._previewTooltipDataMap[tk] = {
            title: `📅 ${wd.ddmm} • Đã duyệt làm FULL tuần`,
            titleColor: '#4ade80',
            loai: 'LÀM FULL TUẦN (ĐÃ DUYỆT)',
            loaiColor: '#86efac',
            lyDo: approvedFullInfo.lyDo || 'Đăng ký làm FULL tuần',
            extra: [cleanFullFte ? `👤 Duyệt: ${cleanFullFte}` : '', approvedFullInfo.thoiGian ? `🕒 ${approvedFullInfo.thoiGian}` : ''].filter(Boolean).join(' • ')
          };
          mobileDayPills.push(`
            <div class="pv-m-day-pill st-full is-clickable" onclick="window.moChiTietOPreviewMobile('${tk}')">
              <div class="pv-m-day-dow">${wd.thuNgan}</div>
              <div class="pv-m-day-val">FULL</div>
            </div>`);
          return `<td class="pv-day-cell bg-success-subtle" style="cursor:pointer;"
                      onmouseenter="window.hienTooltipPreviewTheoKey(event, '${tk}')"
                      onmousemove="window.diChuyenTooltipOffO(event)"
                      onmouseleave="window.anTooltipOffO()">
            <span class="pv-day-pill bg-success text-white">FULL</span>
          </td>`;
        }
        mobileDayPills.push(`
          <div class="pv-m-day-pill st-empty">
            <div class="pv-m-day-dow">${wd.thuNgan}</div>
            <div class="pv-m-day-val">·</div>
          </div>`);
        return `<td class="pv-day-cell text-muted small">—</td>`;
      }).join('');

      // CỘT THAO TÁC SIÊU GỌN: TUYỆT ĐỐI KHÔNG IN THÔNG TIN BÊN LỀ / LÝ DO DÀI LÀM BỰ BẢNG!
      // Toàn bộ lý do, cảnh báo trùng slot, yêu cầu bổ sung xem qua tooltip hover hoặc bấm icon ⓘ
      let actionHtml = '<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle" style="font-size:10px;">⚠️ Chưa điền</span>';
      let mobileReqBoxHtml = '';
      if (hasPend) {
        actionHtml = reqs.map(rq => {
          const mInfo = rq.meta || tachNhanNganDonPreview(rq);
          const isNeedInfoRq = mInfo.isNeedInfo;
          const rqFteClean = window.chuanHoaTenFteChiTenClient(rq.nguoiDuyet || '');
          const shortDateLbl = rq.isFullReq
            ? 'FULL'
            : ((rq.inWeekDates && rq.inWeekDates.length > 0) ? rq.inWeekDates.join(', ') : String(rq.ngayNghi || '').slice(0, 10));
          const tkAct = `pva_${++tipSeq}`;
          window._previewTooltipDataMap[tkAct] = {
            title: `${rd.name} (${rd.id}) • ${rq.isFullReq ? 'Đăng ký LÀM FULL' : dinhDangChuoiNgayNghiKemThu(rq.ngayNghi, rq.timestamp)}`,
            titleColor: isNeedInfoRq ? '#fb923c' : (rq.isFullReq ? '#4ade80' : '#fbbf24'),
            loai: [
              mInfo.shortType,
              mInfo.isConflict ? '🚨 TRÙNG SLOT' : '',
              mInfo.isOverLimit ? '📌 VƯỢT 1N/TUẦN' : '',
              isNeedInfoRq ? `📝 CHỜ BỔ SUNG${rqFteClean ? ' (' + rqFteClean + ')' : ''}` : (mInfo.isSupplemented ? '✓ ĐÃ BỔ SUNG' : '')
            ].filter(Boolean).join(' • '),
            loaiColor: (mInfo.isConflict || mInfo.isOverLimit) ? '#fca5a5' : '#fde047',
            lyDo: mInfo.cleanReason,
            extra: [
              mInfo.warnDetail,
              isNeedInfoRq && rq.yeuCauBoSung ? `YC bổ sung: ${rq.yeuCauBoSung}` : '',
              `🕒 ${rq.timestamp || '—'}`
            ].filter(Boolean).join(' • '),
            hasImg: Boolean(rq.hinhAnh)
          };
          const flagIcons = [
            mInfo.isConflict ? '<span title="Trùng slot trong nhóm">🚨</span>' : '',
            mInfo.isOverLimit ? '<span title="Vượt 1 ngày/tuần">📌</span>' : '',
            isNeedInfoRq ? '<span title="Đang chờ Rider bổ sung">📝</span>' : ''
          ].join('');
          return `
          <div class="d-flex justify-content-between align-items-center gap-1 mb-1 px-1 py-0 rounded ${isNeedInfoRq ? 'bg-info-subtle border border-info' : 'bg-white border'}" style="line-height:1.2;">
            <div class="d-flex align-items-center gap-1 text-truncate" style="font-size: 10.5px; max-width: 104px; cursor:pointer;"
                 onmouseenter="window.hienTooltipPreviewTheoKey(event, '${tkAct}')"
                 onmousemove="window.diChuyenTooltipOffO(event)"
                 onmouseleave="window.anTooltipOffO()"
                 onclick="window.moChiTietOPreviewMobile('${tkAct}')">
              <b class="${rq.isFullReq ? 'text-success' : 'text-danger'} text-truncate">${escapeHtmlOffTip(shortDateLbl)}</b>
              ${flagIcons}
              <i class="bi bi-info-circle text-primary flex-shrink-0" style="font-size:11px;"></i>
            </div>
            <div class="btn-group btn-group-sm flex-shrink-0">
              ${rq.hinhAnh ? `<button type="button" class="btn btn-xs btn-primary py-0 px-1 fw-bold" title="Xem ảnh minh chứng" onclick="window.xemAnhPreviewTheoRow(${rq.rowIndex})"><i class="bi bi-image" style="font-size:10px;"></i></button>` : ''}
              <button type="button" class="btn btn-xs btn-success py-0 px-1 fw-bold" title="Duyệt riêng đơn này" onclick="window.xuLyDonLeTrongPreview(${rq.rowIndex}, 'Đã duyệt')">
                <i class="bi bi-check-lg" style="font-size:10.5px;"></i>
              </button>
              <button type="button" class="btn btn-xs btn-warning text-dark py-0 px-1 fw-bold" title="Yêu cầu bổ sung" onclick="window.xuLyDonLeTrongPreview(${rq.rowIndex}, 'Yêu cầu bổ sung')">
                <i class="bi bi-chat-dots-fill" style="font-size:10px;"></i>
              </button>
              <button type="button" class="btn btn-xs btn-danger py-0 px-1 fw-bold" title="Từ chối đơn này" onclick="window.xuLyDonLeTrongPreview(${rq.rowIndex}, 'Từ chối')">
                <i class="bi bi-x-lg" style="font-size:10px;"></i>
              </button>
            </div>
          </div>`;
        }).join('');

        mobileReqBoxHtml = reqs.map(rq => {
          const mInfo = rq.meta || tachNhanNganDonPreview(rq);
          const isNeedInfoRq = mInfo.isNeedInfo;
          const rqFteClean = window.chuanHoaTenFteChiTenClient(rq.nguoiDuyet || '');
          return `
            <div class="pv-m-req-box ${isNeedInfoRq ? 'border-primary' : ''}">
              <div class="d-flex justify-content-between align-items-center gap-1 flex-wrap" style="font-size:11.5px;">
                <div>
                  <b class="${rq.isFullReq ? 'text-success' : 'text-danger'}">${escapeHtmlOffTip(dinhDangChuoiNgayNghiKemThu(rq.ngayNghi, rq.timestamp))}</b>
                  <span class="badge ${rq.isFullReq ? 'bg-success text-white' : 'bg-danger-subtle text-danger'} ms-1" style="font-size:9.5px;">${escapeHtmlOffTip(mInfo.shortType)}</span>
                  ${mInfo.isConflict ? '<span class="badge bg-danger ms-1" style="font-size:9px;">🚨 Trùng</span>' : ''}
                  ${mInfo.isOverLimit ? '<span class="badge bg-warning text-dark ms-1" style="font-size:9px;">📌 >1N</span>' : ''}
                </div>
                ${isNeedInfoRq
                  ? `<span class="badge bg-primary" style="font-size:9.5px;">💬 Chờ BS${rqFteClean ? ' • ' + escapeHtmlOffTip(rqFteClean) : ''}</span>`
                  : '<span class="badge bg-warning text-dark" style="font-size:9.5px;">⏳ Chờ duyệt</span>'}
              </div>
              <div class="pv-m-req-actions">
                ${rq.hinhAnh ? `<button type="button" class="btn btn-outline-primary bg-primary-subtle flex-shrink-0" title="Xem ảnh minh chứng" onclick="window.xemAnhPreviewTheoRow(${rq.rowIndex})"><i class="bi bi-image"></i></button>` : ''}
                <button type="button" class="btn btn-success flex-fill" onclick="window.xuLyDonLeTrongPreview(${rq.rowIndex}, 'Đã duyệt')"><i class="bi bi-check-lg me-1"></i>Duyệt</button>
                <button type="button" class="btn btn-warning text-dark flex-fill" onclick="window.xuLyDonLeTrongPreview(${rq.rowIndex}, 'Yêu cầu bổ sung')"><i class="bi bi-chat-dots-fill me-1"></i>Bổ sung</button>
                <button type="button" class="btn btn-danger flex-fill" onclick="window.xuLyDonLeTrongPreview(${rq.rowIndex}, 'Từ chối')"><i class="bi bi-x-lg me-1"></i>Từ chối</button>
              </div>
            </div>`;
        }).join('');
      } else if (hasApprovedFullInWeek) {
        const fullFte = window.chuanHoaTenFteChiTenClient(approvedFullInfoWeek?.nguoiDuyet || '');
        const fullTitle = `Đã ĐK FULL${fullFte ? ' • Duyệt: ' + fullFte : ''}${approvedFullInfoWeek?.thoiGian ? ' • ' + approvedFullInfoWeek.thoiGian : ''}`;
        actionHtml = `<span class="badge bg-success-subtle text-success border border-success-subtle fw-semibold" style="font-size:10px;" title="${escapeHtmlOffTip(fullTitle)}"><i class="bi bi-check-circle-fill me-1"></i>Đã ĐK FULL</span>`;
      } else if (hasAnySheetOffInWeek) {
        actionHtml = '<span class="badge bg-light text-secondary border fw-semibold" style="font-size:10px;">✓ Đã có lịch OFF</span>';
      }

      const mStat = entry.monthStat || { sheetCount: 0, pendingCount: 0, totalProjected: 0, phepCnt: 0, tuanCnt: 0, suddenCnt: 0, partialCnt: 0, sheetOffDates: [], pendingNewDates: [], allMonthItems: [] };
      const mTotal = mStat.totalProjected;
      const mBadgeCls = mTotal >= 4
        ? 'bg-danger text-white'
        : (mTotal >= 3 ? 'bg-warning text-dark' : (mTotal > 0 ? 'bg-primary-subtle text-primary border border-primary-subtle' : 'bg-light text-muted border'));
      const tkMonth = `pvm_${++tipSeq}`;
      const breakdownParts = [];
      if (mStat.phepCnt > 0) breakdownParts.push(`🟣 OFF Phép: ${mStat.phepCnt}`);
      if (mStat.tuanCnt > 0) breakdownParts.push(`🔵 OFF Tuần: ${mStat.tuanCnt}`);
      if (mStat.suddenCnt > 0) breakdownParts.push(`🔴 Đột xuất: ${mStat.suddenCnt}`);
      if (mStat.partialCnt > 0) breakdownParts.push(`🟠 Pick/Deli: ${mStat.partialCnt}`);
      const approvedSummaryStr = breakdownParts.length > 0 ? breakdownParts.join(' • ') : `Đã duyệt: ${mStat.sheetCount} ngày`;
      const listSheetStr = mStat.sheetOffDates.length > 0
        ? mStat.sheetOffDates.map(x => `${x.ddmm} (${x.label})`).join(', ')
        : 'Chưa có ngày OFF trên Sheet';
      const listPendStr = mStat.pendingNewDates.length > 0
        ? `Chờ duyệt thêm: ${mStat.pendingNewDates.map(x => `${x.ddmm} (${x.label})`).join(', ')}`
        : '';
      window._previewMonthDetailMap = window._previewMonthDetailMap || {};
      window._previewMonthDetailMap[tkMonth] = {
        riderId: rd.id,
        riderName: rd.name,
        ca: rd.ca || '',
        phuong: rd.phuongDeli || '',
        nhom: grp.name,
        monthNum: previewTargetMonth,
        mStat
      };
      window._previewTooltipDataMap[tkMonth] = {
        title: `📊 Tổng OFF Tháng ${previewTargetMonth} — ${rd.name}`,
        titleColor: '#38bdf8',
        loai: `${approvedSummaryStr}${mStat.pendingCount > 0 ? ` • ⏳ Chờ: +${mStat.pendingCount}` : ''}`,
        loaiColor: mTotal >= 4 ? '#fda4af' : '#fde047',
        lyDo: listSheetStr,
        extra: [listPendStr, '👆 Bấm vào số để xem chi tiết từng ngày OFF Phép / OFF Tuần'].filter(Boolean).join(' • ')
      };
      const monthCountCellHtml = `
        <td class="p-1" style="cursor:pointer; width:56px;"
            title="Bấm để xem rõ từng ngày OFF Phép hay OFF Tuần trong tháng ${previewTargetMonth}"
            onmouseenter="window.hienTooltipPreviewTheoKey(event, '${tkMonth}')"
            onmousemove="window.diChuyenTooltipOffO(event)"
            onmouseleave="window.anTooltipOffO()"
            onclick="window.moChiTietOffThangRiderPreview('${tkMonth}')">
          <span class="badge ${mBadgeCls} font-monospace" style="font-size:11px; min-width:24px;">${mStat.sheetCount}</span>
          ${mStat.pendingCount > 0 ? `<div class="text-primary fw-bold" style="font-size:9px; line-height:1.1;">+${mStat.pendingCount}</div>` : ''}
        </td>`;

      const rowCls = isFocusedRider ? 'pv-row-reviewing' : (hasPend ? 'table-warning' : '');
      const focusNameTag = isFocusedRider ? ' <span class="badge bg-primary text-white px-1 py-0" style="font-size:8.5px; vertical-align:middle;">👁️</span>' : '';
      desktopRowsArr.push(`
        <tr class="${rowCls}"${isFocusedRider ? ' data-pv-focus="1"' : ''}>
          <td class="text-muted small">${rIdx + 1}</td>
          <td class="font-monospace fw-bold text-primary">${rd.id}</td>
          <td class="pv-name-cell text-start fw-bold ${isFocusedRider ? 'text-primary' : 'text-dark'}" title="${escapeHtmlOffTip(rd.name)}${isFocusedRider ? ' (Đang review)' : ''}">${escapeHtmlOffTip(rd.name)}${focusNameTag}</td>
          <td class="pv-ward-cell text-start small text-secondary" title="${escapeHtmlOffTip(rd.phuongDeli || '—')}">${escapeHtmlOffTip(rd.phuongDeli || '—')}</td>
          ${monthCountCellHtml}
          ${dayCellsHtml}
          <td class="pv-action-cell text-start">${actionHtml}</td>
        </tr>`);

      if (matchesMobileDayFilter) {
        const isQuietRider = !hasPend && !hasAnySheetOffInWeek && !kw && mobileDayFilterIdx < 0 && statusFilter === 'ALL';
        const hasOnlyNeedInfo = hasPend && reqs.every(r => String(r.trangThai || '').toLowerCase().includes('bổ sung'));

        if (isQuietRider) {
          mobileQuietRowsArr.push(`
            <div class="pv-m-quiet-row">
              <div style="min-width:0;">
                <div class="fw-bold text-dark text-truncate" style="font-size:12px;">${escapeHtmlOffTip(rd.name)}</div>
                <div class="text-muted font-monospace" style="font-size:10.5px;">${escapeHtmlOffTip(rd.id)}${rd.phuongDeli ? ' • P.' + escapeHtmlOffTip(rd.phuongDeli) : ''}</div>
              </div>
              <div class="d-flex align-items-center gap-1 flex-shrink-0">
                <span class="badge ${hasApprovedFullInWeek ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-warning-subtle text-warning-emphasis border border-warning-subtle'}" style="font-size:10px;">${hasApprovedFullInWeek ? '✅ Đã ĐK FULL' : '⚠️ Chưa điền'}</span>
                <span class="badge ${mBadgeCls} font-monospace" style="font-size:10.5px; cursor:pointer;" onclick="window.moChiTietOffThangRiderPreview('${tkMonth}')">${previewMonthLabel}: ${mStat.sheetCount}</span>
              </div>
            </div>`);
        } else {
          const priorityRank = hasPend ? (hasOnlyNeedInfo ? 1 : 0) : 2;
          mobileActiveCardsArr.push({
            priorityRank,
            html: `
              <div class="pv-m-rider-card ${isFocusedRider ? 'pv-card-reviewing' : (hasPend ? (hasOnlyNeedInfo ? 'is-need-info' : 'is-pending') : '')}"${isFocusedRider ? ' data-pv-focus="1"' : ''}>
                <div class="pv-m-rider-top">
                  <div style="min-width:0;">
                    <div class="pv-m-rider-name text-truncate">${escapeHtmlOffTip(rd.name)}</div>
                    <div class="pv-m-rider-meta">${escapeHtmlOffTip(rd.id)}${rd.phuongDeli ? ' • P.' + escapeHtmlOffTip(rd.phuongDeli) : ''}</div>
                  </div>
                  <button type="button" class="badge ${mBadgeCls} font-monospace border-0 flex-shrink-0" style="font-size:10.5px; padding:4px 7px; cursor:pointer;" onclick="window.moChiTietOffThangRiderPreview('${tkMonth}')">
                    OFF ${previewMonthLabel}: ${mStat.sheetCount}${mStat.pendingCount > 0 ? `+${mStat.pendingCount}` : ''}
                  </button>
                </div>
                <div class="pv-m-days-grid">${mobileDayPills.join('')}</div>
                ${mobileReqBoxHtml}
              </div>`
          });
        }
      }
    });

    mobileActiveCardsArr.sort((a, b) => a.priorityRank - b.priorityRank);

    const encGrpKey = encodeURIComponent(grp.name);
    const isQuietExpanded = Boolean(window._previewMobileExpandedQuietGroups[grp.name]);
    const totalWeekOffGroup = grp.dayTotals.reduce((s, x) => s + x, 0);

    const mobileSumStripHtml = `
      <div class="pv-m-week-sum">
        ${weekDays.map((wd, dIdx) => {
          const tot = grp.dayTotals[dIdx] || 0;
          const pCnt = grp.dayPendingTotals[dIdx] || 0;
          const cellCls = pCnt > 0 ? 'has-pend' : (tot > 0 ? 'has-off' : '');
          const cntCls = pCnt > 0 ? 'pend' : (tot > 0 ? 'off' : 'zero');
          return `
            <div class="pv-m-sum-cell ${cellCls} ${mobileDayFilterIdx === dIdx ? 'is-selected' : ''}" onclick="window.chonNgayLocPreviewMobile(${dIdx})">
              <div class="pv-m-sum-dow">${wd.thuNgan}</div>
              <div class="pv-m-sum-date">${wd.ddmm.slice(0, 2)}</div>
              <span class="pv-m-sum-cnt ${cntCls}">${tot}${pCnt > 0 ? '*' : ''}</span>
            </div>`;
        }).join('')}
      </div>`;

    const mobileGroupHtml = `
      <div class="${mobileIsTable ? 'd-none' : 'd-lg-none'}">
        <div class="pv-m-group-card ${pendCount > 0 ? 'has-pending' : ''}">
          <div class="pv-m-group-hdr">
            <div style="min-width:0;">
              <div class="pv-m-group-name text-truncate"><i class="bi bi-people-fill text-warning me-1"></i>${escapeHtmlOffTip(grp.name)}</div>
              <div class="pv-m-group-sub">${grp.riders.length} RD • ${totalWeekOffGroup} lượt OFF${grp.fullCount > 0 ? ` • ${grp.fullCount} FULL` : ''}${grp.unregCount > 0 ? ` • ${grp.unregCount} chưa điền` : ''}</div>
            </div>
            ${mobileApproveBtnHtml}
          </div>
          ${mobileSumStripHtml}
          ${mobileActiveCardsArr.length > 0
            ? mobileActiveCardsArr.map(x => x.html).join('')
            : (mobileDayFilterIdx >= 0
                ? '<div class="p-3 text-center text-muted small">Không có Rider nào OFF vào ngày đang chọn.</div>'
                : '<div class="p-2 px-3 text-muted small bg-white">Chưa có Rider nào xin OFF hoặc có lịch OFF tuần này.</div>')}
          ${mobileQuietRowsArr.length > 0 ? `
            <button type="button" class="pv-m-quiet-toggle" onclick="window.toggleNhomQuietPreviewMobile('${encGrpKey}')">
              <span><i class="bi bi-people me-1"></i>${mobileQuietRowsArr.length} Rider khác (${grp.fullCount} FULL • ${grp.unregCount} chưa điền)</span>
              <i class="bi bi-chevron-${isQuietExpanded ? 'up' : 'down'}"></i>
            </button>
            ${isQuietExpanded ? mobileQuietRowsArr.join('') : ''}` : ''}
        </div>
      </div>`;

    const desktopGroupHtml = `
      <div class="${mobileIsTable ? '' : 'd-none d-lg-block'}">
        <div class="card border-0 shadow-sm mb-3 ${pendCount > 0 ? 'border border-primary border-2' : ''}">
          <div class="card-header ${headerBg} py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div class="d-flex align-items-center flex-wrap gap-1 gap-md-2">
              <span class="fw-bold" style="font-size: 13px;">
                <i class="bi bi-people-fill text-warning me-1"></i>${grp.name}
              </span>
              <span class="badge bg-light text-dark">${grp.riders.length} RD</span>
              ${pendCount > 0 ? `<span class="badge bg-danger border border-light">${pendCount} chờ duyệt</span>` : ''}
              ${grp.fullCount > 0 ? `<span class="badge bg-success border border-light">💚 ${grp.fullCount} FULL</span>` : ''}
              ${grp.unregCount > 0 ? `<span class="badge bg-warning text-dark">⚠️ ${grp.unregCount} chưa điền</span>` : '<span class="badge bg-success-subtle text-success">✓ Đủ 100%</span>'}
            </div>
            <div class="d-flex align-items-center gap-2">
              ${approveBtnHtml}
            </div>
          </div>
          <div class="preview-group-scroll-wrap" onscroll="window.anTooltipOffO()">
            <table class="table table-sm table-bordered table-hover align-middle text-center mb-0 bg-white pv-compact-table">
              <colgroup>
                <col style="width: 32px;">
                <col style="width: 66px;">
                <col style="width: 168px;">
                <col style="width: 108px;">
                <col style="width: 54px;">
                ${weekDays.map(() => '<col>').join('')}
                <col style="width: 196px;">
              </colgroup>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Mã RD</th>
                  <th class="text-start">Họ và Tên</th>
                  <th class="text-start">Phường</th>
                  <th title="Tổng số ngày OFF của Rider trong Tháng ${previewTargetMonth}">OFF ${previewMonthLabel}</th>
                  ${weekDays.map(wd => {
                    const spec = kiemTraNgayDacBiet(wd.ddmm, wd.thu);
                    const isHol = companyHolidaySet.has(wd.ddmm);
                    return `<th class="${spec ? spec.bgClass : ''}"><div>${wd.thuNgan}${isHol ? ' <span class="badge bg-info text-dark px-1 py-0" style="font-size:8.5px;">Lễ</span>' : ''}</div><div class="fw-bold">${wd.ddmm}</div></th>`;
                  }).join('')}
                  <th class="text-start">Thao tác</th>
                </tr>
                <tr class="preview-summary-row fw-bold" style="font-size: 11px;">
                  <td colspan="4" class="text-end pe-2 text-dark">Tổng OFF dự kiến:</td>
                  <td>
                    <span class="badge bg-dark">${grp.monthOffSum + grp.monthPendSum}</span>
                  </td>
                  ${grp.dayTotals.map((tot, dIdx) => {
                    const pCnt = grp.dayPendingTotals[dIdx];
                    return `<td>
                      <span class="badge ${tot > 0 ? 'bg-danger' : 'bg-light text-muted border'}">${tot}</span>
                      ${pCnt > 0 ? `<div class="text-primary" style="font-size:9.5px; line-height:1.1;">(+${pCnt})</div>` : ''}
                    </td>`;
                  }).join('')}
                  <td class="text-start text-muted" style="font-size:10px;">FULL: <b class="text-success">${grp.fullCount}</b> • Chưa ĐK: <b class="text-danger">${grp.unregCount}</b></td>
                </tr>
              </thead>
              <tbody>${desktopRowsArr.join('')}</tbody>
            </table>
          </div>
        </div>
      </div>`;

    html += mobileGroupHtml + desktopGroupHtml;
  });

  bodyEl.innerHTML = html;
  if (window._previewHighlightRiderId) {
    setTimeout(() => {
      const targetRow = bodyEl.querySelector('[data-pv-focus="1"]');
      if (targetRow && typeof targetRow.scrollIntoView === 'function') {
        targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
  }
};


window.duyetTongNhomTuanSau = async function(gIdx, groupName, rowIndices) {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  if (!Array.isArray(rowIndices) || rowIndices.length === 0) return;

  const okBatch = await kv2AskConfirm({
    title: `Duyệt tổng nhóm ${groupName}`,
    message: `Xác nhận DUYỆT TỔNG ${rowIndices.length} đơn xin OFF/FULL của nhóm [${groupName}]?\n(Hệ thống sẽ tự động cập nhật "Đã duyệt" trên DUYỆT OFF RIDER KV2 và điền lịch vào TỔNG QUAN RD + Lịch Ops 1-2 + Lưu Log)`,
    confirmText: `Duyệt ${rowIndices.length} đơn`,
    tone: 'success'
  });
  if (!okBatch) return;

  const btn = document.getElementById(`btnApproveGrp_${gIdx}`);
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang duyệt tổng...';
  }

  try {
    const nguoiDuyet = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : 'FTE / Admin';
    const snapshots = rowIndices.map(ri => (window.previewNextWeekPendingCache || []).find(r => Number(r.rowIndex) === Number(ri))).filter(Boolean);
    const res = await fetch(`${API_BASE}/xin-off/approve-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rowIndices, newStatus: 'Đã duyệt', nguoiDuyet, groupName })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      // Áp đồng bộ tức thì cho tất cả đơn vừa duyệt (0ms, không chớp trắng, giữ nguyên vị trí cuộn!)
      rowIndices.forEach(ri => {
        const snap = snapshots.find(s => Number(s.rowIndex) === Number(ri)) || null;
        window.dongBoSauKhiXuLyDonOffClient({
          rowIndex: ri,
          requestId: snap?.requestId || '',
          newStatus: 'Đã duyệt',
          nguoiDuyet,
          itemSnapshot: snap
        });
      });
      kv2Notify('✅ ' + data.message, 'success', 4600);
      if (data.syncJobId && typeof window.theoDoiTienDoDongBoOffSheet === 'function') {
        window.theoDoiTienDoDongBoOffSheet(data.syncJobId);
      }
      // Đồng bộ ngầm đối khớp 100% server (không chớp spinner, không mất vị trí scroll)
      window.moModalPreviewOffTuanSau(true, { silent: true });
      if (document.getElementById('modalDuyetOff')?.classList.contains('show')) {
        moBangDuyetOff(window._duyetOffTriageFilter || 'ALL', true);
      }
    } else {
      kv2Notify('❌ Lỗi: ' + (data.message || 'Không thể duyệt tổng!'), 'danger');
      if (btn) { btn.disabled = false; btn.innerHTML = `<i class="bi bi-check-all me-1"></i>Duyệt tổng nhóm (${rowIndices.length} đơn)`; }
    }
  } catch (err) {
    kv2Notify('❌ Lỗi kết nối máy chủ: ' + err.message, 'danger');
    if (btn) { btn.disabled = false; btn.innerHTML = `<i class="bi bi-check-all me-1"></i>Duyệt tổng nhóm (${rowIndices.length} đơn)`; }
  }
};

window.xuLyDonLeTrongPreview = async function(rowIndex, newStatus) {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  if (newStatus === 'Từ chối') {
    window.moModalNhapLyDoTuChoiOff(rowIndex, 'PREVIEW');
    return;
  }
  if (newStatus === 'Yêu cầu bổ sung') {
    window.moModalYeuCauBoSungOff(rowIndex, 'PREVIEW');
    return;
  }
  if (window._duyetOffBusyRows && window._duyetOffBusyRows.has(rowIndex)) return;

  const okOne = await kv2AskConfirm({
    title: 'Xác nhận duyệt đơn',
    message: `Xác nhận [${newStatus.toUpperCase()}] đơn này?`,
    confirmText: 'Xác nhận',
    tone: 'success'
  });
  if (!okOne) return;

  if (window._duyetOffBusyRows) window._duyetOffBusyRows.add(rowIndex);
  try {
    const nguoiDuyet = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : '';
    const prevObj = (window.previewNextWeekPendingCache || []).find(r => Number(r.rowIndex) === Number(rowIndex));
    const res = await fetch(`${API_BASE}/xin-off/update-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rowIndex, requestId: prevObj?.requestId || '', newStatus, nguoiDuyet })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      // 1) Cập nhật tức thì (0ms): xóa CHỜ OFF khỏi ô ngày & áp OFF/FULL thật lên ridersData ngay, giữ nguyên scroll!
      window.dongBoSauKhiXuLyDonOffClient({
        rowIndex: data.rowIndex || rowIndex,
        requestId: data.requestId || prevObj?.requestId || '',
        newStatus,
        nguoiDuyet: data.nguoiDuyet || nguoiDuyet,
        itemSnapshot: prevObj || null
      });
      kv2Notify('✅ ' + (data.message || 'Đã cập nhật đơn!'), 'success');
      if (newStatus === 'Đã duyệt' && prevObj && typeof window.moAutoZaloSauKhiDuyetOffPhep === 'function') {
        window.moAutoZaloSauKhiDuyetOffPhep(prevObj, data.nguoiDuyet || nguoiDuyet);
      }
      if (data.syncJobId && typeof window.theoDoiTienDoDongBoOffSheet === 'function') {
        window.theoDoiTienDoDongBoOffSheet(data.syncJobId);
      }
      // 2) Tự load lại ngầm từ server để chắc chắn khớp 100% Google Sheet (không chớp trắng, giữ nguyên vị trí cuộn)
      window.moModalPreviewOffTuanSau(true, { silent: true });
      if (document.getElementById('modalDuyetOff')?.classList.contains('show')) {
        moBangDuyetOff(window._duyetOffTriageFilter || 'ALL', true);
      }
    } else {
      kv2Notify('❌ Lỗi: ' + (data.message || 'Không cập nhật được!'), 'danger');
    }
  } catch (e) {
    kv2Notify('❌ Lỗi kết nối mạng!', 'danger');
  } finally {
    if (window._duyetOffBusyRows) window._duyetOffBusyRows.delete(rowIndex);
  }
};

// =======================================================================
// ======= LOG ĐĂNG KÝ LÀM FULL + ĐẾM (COUNT) RIDER CHƯA ĐIỀN OFF TUẦN ===
// =======================================================================

window.tinhThongKeFullVaChuaDienChoTuan = function(weekDays, pendingListRef = null, includeBackup = true) {
  const rdList = (typeof ridersData !== 'undefined' && ridersData.length > 0) ? ridersData : (window.ridersData || []);
  const pendingList = Array.isArray(pendingListRef)
    ? pendingListRef
    : ((window.previewNextWeekPendingCache && window.previewNextWeekPendingCache.length > 0)
        ? window.previewNextWeekPendingCache
        : (window._duyetOffAllList || []));
  const weekSet = new Set((weekDays || []).map(w => w.ddmm || w.dateStr || w.date));

  const pendingOffByRd = new Set();
  const pendingFullByRd = new Map();
  pendingList.forEach(req => {
    const rid = String(req.riderId || '').trim();
    if (!rid) return;
    const isFull = String(req.ngayNghi || '').toUpperCase().startsWith('FULL') || String(req.lyDo || '').toUpperCase().includes('[LÀM FULL]');
    if (isFull) {
      const mDates = String(req.ngayNghi || '').match(/\d{1,2}[\/\-]\d{1,2}/g) || [];
      const norm = mDates.map(s => {
        const p = s.split(/[\/\-]/);
        return `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
      });
      if (norm.length === 0 || norm.some(d => weekSet.has(d))) pendingFullByRd.set(rid, req);
    } else {
      const dList = parseDDMMListFromRequestStr(req.ngayNghi);
      if (dList.some(d => weekSet.has(d))) pendingOffByRd.add(rid);
    }
  });

  const offRiders = [];
  const fullApprovedRiders = [];
  const fullPendingRiders = [];
  const unregisteredRiders = [];

  const companyHolidaySet = layTapNgayLeChungToanTram(weekDays, rdList);
  // Loại bỏ đơn OFF chỉ trùng ngày lễ chung khi đếm OFF cá nhân
  const personalPendingOffByRd = new Set();
  pendingList.forEach(req => {
    const rid = String(req.riderId || '').trim();
    if (!rid) return;
    const isFull = String(req.ngayNghi || '').toUpperCase().startsWith('FULL') || String(req.lyDo || '').toUpperCase().includes('[LÀM FULL]');
    if (isFull) return;
    const dList = parseDDMMListFromRequestStr(req.ngayNghi);
    if (dList.some(d => weekSet.has(d) && !companyHolidaySet.has(d))) personalPendingOffByRd.add(rid);
  });

  rdList.forEach(rd => {
    if (!includeBackup && typeof laRiderBackupBatKy === 'function' && laRiderBackupBatKy(rd)) return;
    const rid = String(rd.id || '').trim();
    if (!rid) return;
    const normWeek = weekDays.map(w => ({ date: w.date || w.dateStr, ddmm: w.ddmm || w.dateStr || w.date }));
    const approvedFull = layThongTinFullDaDuyetCuaRiderTrongTuan(rd, normWeek, companyHolidaySet);
    if (approvedFull) {
      fullApprovedRiders.push({ rd, fullInfo: approvedFull });
      return;
    }
    if (pendingFullByRd.has(rid)) {
      fullPendingRiders.push({ rd, req: pendingFullByRd.get(rid) });
      return;
    }
    const hasPersonalSheetOff = normWeek.some(wd => {
      if (companyHolidaySet.has(wd.ddmm)) return false;
      const sv = rd.dailySchedule ? (rd.dailySchedule[wd.date] || rd.dailySchedule[wd.ddmm] || '') : '';
      return String(sv).toLowerCase().includes('off');
    });
    if (hasPersonalSheetOff || personalPendingOffByRd.has(rid)) {
      offRiders.push(rd);
      return;
    }
    unregisteredRiders.push(rd);
  });

  return {
    total: offRiders.length + fullApprovedRiders.length + fullPendingRiders.length + unregisteredRiders.length,
    offRiders,
    fullApprovedRiders,
    fullPendingRiders,
    unregisteredRiders
  };
};

window.capNhatThongKeFullVaChuaDienTuan = function() {
  const rdList = (typeof ridersData !== 'undefined' && ridersData.length > 0) ? ridersData : (window.ridersData || []);
  if (!rdList || rdList.length === 0) return;

  // 1. Badge trên Action Ribbon (luôn tính cho TUẦN SAU)
  const nextWeekDays = lay7NgayTuanSauChuan().map(d => ({ date: d.dateStr, ddmm: d.dateStr }));
  const statNext = window.tinhThongKeFullVaChuaDienChoTuan(nextWeekDays, null, true);
  const badgeRibbon = document.getElementById('badgeUnregNextWeekRibbon');
  if (badgeRibbon) {
    badgeRibbon.innerText = String(statNext.unregisteredRiders.length);
    badgeRibbon.style.display = statNext.unregisteredRiders.length > 0 ? 'inline-block' : 'none';
    badgeRibbon.title = `Tuần sau: ${statNext.fullApprovedRiders.length + statNext.fullPendingRiders.length} ĐK FULL • ${statNext.unregisteredRiders.length} Rider chưa điền OFF/FULL`;
  }

  // 2. Pill tóm tắt ngay tiêu đề Ma trận OFF (theo tuần đang chọn trên #selectTuanOff)
  const badgeMaTran = document.getElementById('maTranOffFullUnregBadge');
  if (badgeMaTran && typeof dateHeadersGlobal !== 'undefined' && dateHeadersGlobal.length > 0) {
    const startIdx = parseInt(document.getElementById('selectTuanOff')?.value || '0', 10);
    const curWeekHeaders = dateHeadersGlobal.slice(startIdx, startIdx + 7).map(dh => {
      const m = String(dh.date || '').match(/^(\d{1,2})[\/\-](\d{1,2})/);
      const ddmm = m ? `${String(m[1]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}` : dh.date;
      return { date: dh.date, ddmm };
    });
    if (curWeekHeaders.length > 0) {
      const stCur = window.tinhThongKeFullVaChuaDienChoTuan(curWeekHeaders, null, true);
      const totalFull = stCur.fullApprovedRiders.length + stCur.fullPendingRiders.length;
      const totalUnreg = stCur.unregisteredRiders.length;
      badgeMaTran.innerHTML = `
        <button type="button" class="btn btn-xs btn-success-subtle text-success border border-success-subtle fw-bold py-0 px-2" style="font-size:11px; background:#f0fdf4;" onclick="window.moModalLogFullVaChuaDienTuan('FULL')" title="Xem Log danh sách Rider đã đăng ký làm FULL">
          💚 ${totalFull} ĐK FULL
        </button>
        <button type="button" class="btn btn-xs ${totalUnreg > 0 ? 'text-danger border-danger-subtle' : 'text-secondary border'} fw-bold py-0 px-2" style="font-size:11px; background:${totalUnreg > 0 ? '#fef2f2' : '#f8fafc'};" onclick="window.moModalLogFullVaChuaDienTuan('UNREG')" title="Xem &amp; copy danh sách Rider chưa điền OFF/FULL tuần">
          ⚠️ ${totalUnreg} chưa điền tuần
        </button>`;
    }
  }
};

function damBaoModalLogFullVaChuaDienDOM() {
  let modalEl = document.getElementById('modalLogFullVaChuaDienTuan');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalLogFullVaChuaDienTuan" tabindex="-1" aria-hidden="true" style="z-index: 1085; background: rgba(15,23,42,0.5);">
        <div class="modal-dialog modal-xl modal-fullscreen-md-down modal-dialog-centered modal-dialog-scrollable" style="max-width: 1180px;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
            <div class="modal-header text-white py-2 px-3" style="background: linear-gradient(135deg, #0f766e, #1d4ed8);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-journal-check text-warning me-2"></i>LOG ĐĂNG KÝ LÀM FULL &amp; RIDER CHƯA ĐIỀN LỊCH TUẦN</h6>
                <div class="small opacity-75" style="font-size:11px;">Theo dõi minh bạch Rider đã ĐK làm FULL &amp; đếm chính xác Rider chưa nộp lịch OFF/FULL để nhắc Zalo</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="px-3 pt-2 bg-white border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
              <ul class="nav nav-tabs border-0" id="tabsLogFullUnreg">
                <li class="nav-item">
                  <button type="button" class="nav-link fw-bold py-2 px-3 active" id="tabBtnLogFull" onclick="window.chuyenTabLogFullUnreg('FULL')">
                    💚 Log ĐK làm FULL <span class="badge bg-success ms-1" id="cntTabLogFull">0</span>
                  </button>
                </li>
                <li class="nav-item">
                  <button type="button" class="nav-link fw-bold py-2 px-3" id="tabBtnChuaDienTuan" onclick="window.chuyenTabLogFullUnreg('UNREG')">
                    ⚠️ Chưa điền OFF/FULL tuần <span class="badge bg-danger ms-1" id="cntTabChuaDien">0</span>
                  </button>
                </li>
              </ul>
              <button type="button" class="btn btn-sm btn-outline-primary fw-bold mb-1" onclick="window.moModalLogFullVaChuaDienTuan(window._activeTabLogFullUnreg || 'FULL', document.getElementById('selWeekLogFullUnreg')?.value, true)">
                <i class="bi bi-arrow-clockwise me-1"></i>Tải mới
              </button>
            </div>
            <div class="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center gap-2">
              <select id="selWeekLogFullUnreg" class="form-select form-select-sm fw-bold border-primary text-primary" style="width: 225px;" onchange="window.renderNoiDungModalLogFullUnreg()"></select>
              <select id="selCaLogFullUnreg" class="form-select form-select-sm fw-semibold" style="width: 108px;" onchange="window.renderNoiDungModalLogFullUnreg()">
                <option value="ALL">Tất cả Ca</option>
                <option value="COT 1">COT 1</option>
                <option value="COT 2">COT 2</option>
              </select>
              <select id="selQuanLogFullUnreg" class="form-select form-select-sm fw-semibold" style="width: 132px;" onchange="window.renderNoiDungModalLogFullUnreg()">
                <option value="ALL">Tất cả Quận</option>
                <option value="Quận 2">Quận 2</option>
                <option value="Quận 4">Quận 4</option>
                <option value="Quận 7">Quận 7</option>
                <option value="Quận 9">Quận 9</option>
                <option value="Bình Thạnh">Bình Thạnh</option>
                <option value="BK">BACKUP (BK)</option>
              </select>
              <select id="selStatusFullLog" class="form-select form-select-sm fw-semibold" style="width: 135px;" onchange="window.renderNoiDungModalLogFullUnreg()">
                <option value="ALL">Mọi trạng thái</option>
                <option value="APPROVED">✅ Đã duyệt FULL</option>
                <option value="PENDING">⏳ Chờ duyệt FULL</option>
              </select>
              <div class="form-check form-switch mb-0 d-none" id="wrapChkIncludeBkUnreg">
                <input class="form-check-input" type="checkbox" id="chkIncludeBkUnreg" checked onchange="window.renderNoiDungModalLogFullUnreg()">
                <label class="form-check-label small fw-semibold" for="chkIncludeBkUnreg">Gồm cả Backup</label>
              </div>
              <input type="text" id="txtSearchLogFullUnreg" class="form-control form-control-sm" style="width: 185px;" placeholder="🔍 Tìm tên, ID, phường..." oninput="window.renderNoiDungModalLogFullUnreg()">
              <div class="ms-auto d-flex align-items-center gap-2">
                <button type="button" id="btnPushNhacChuaDienTuan" class="btn btn-sm btn-warning text-dark fw-bold d-none shadow-sm" onclick="window.guiPushNhacRiderChuaDienTuan(this)" title="Đẩy thông báo Push trực tiếp tới điện thoại các Rider chưa đăng ký lịch tuần sau">
                  <i class="bi bi-bell-fill me-1"></i>Gửi Push nhắc điền
                </button>
                <button type="button" id="btnCopyZaloUnreg" class="btn btn-sm btn-primary fw-bold d-none" onclick="window.copyDanhSachChuaDienGuiZalo()">
                  <i class="bi bi-clipboard-check-fill me-1"></i>Copy DS nhắc Zalo
                </button>
              </div>
            </div>
            <div class="modal-body p-3 bg-light" id="bodyModalLogFullVaChuaDien" style="max-height: 64vh;"></div>
            <div class="modal-footer bg-white py-2 px-3 d-flex justify-content-between align-items-center">
              <div class="small text-muted" id="footerModalLogFullVaChuaDien"></div>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalLogFullVaChuaDienTuan');
    modalEl.addEventListener('hidden.bs.modal', () => {
      if (document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show')) {
        setTimeout(() => document.body.classList.add('modal-open'), 150);
      }
    });
  }
  return modalEl;
}

window._activeTabLogFullUnreg = 'FULL';
window._lastUnregListForCopy = [];
window._lastUnregWeekLabel = '';

window.chuyenTabLogFullUnreg = function(tab) {
  window._activeTabLogFullUnreg = tab === 'UNREG' ? 'UNREG' : 'FULL';
  document.getElementById('tabBtnLogFull')?.classList.toggle('active', window._activeTabLogFullUnreg === 'FULL');
  document.getElementById('tabBtnChuaDienTuan')?.classList.toggle('active', window._activeTabLogFullUnreg === 'UNREG');
  document.getElementById('selStatusFullLog')?.classList.toggle('d-none', window._activeTabLogFullUnreg !== 'FULL');
  document.getElementById('wrapChkIncludeBkUnreg')?.classList.toggle('d-none', window._activeTabLogFullUnreg !== 'UNREG');
  document.getElementById('btnCopyZaloUnreg')?.classList.toggle('d-none', window._activeTabLogFullUnreg !== 'UNREG');
  document.getElementById('btnPushNhacChuaDienTuan')?.classList.toggle('d-none', window._activeTabLogFullUnreg !== 'UNREG');
  window.renderNoiDungModalLogFullUnreg();
};

window.guiPushNhacRiderChuaDienTuan = async function(btnEl) {
  if (!confirm('Xác nhận đẩy thông báo Push tới toàn bộ Rider CHƯA đăng ký lịch OFF/FULL tuần sau?')) return;
  const orig = btnEl ? btnEl.innerHTML : '';
  if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi Push...'; }
  try {
    const res = await fetch(`${API_BASE}/xin-off/remind-unregistered`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({})
    });
    const data = await res.json();
    if (res.ok && data.success) {
      if (typeof window.kv2Toast === 'function') window.kv2Toast(data.message, 'success');
      else alert(data.message);
    } else {
      throw new Error(data.message || 'Lỗi gửi Push');
    }
  } catch (err) {
    if (typeof window.kv2Toast === 'function') window.kv2Toast('❌ ' + err.message, 'danger');
    else alert('❌ ' + err.message);
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
  }
};

window.moModalLogFullVaChuaDienTuan = async function(defaultTab = 'FULL', presetWeekIdx = null, forceRefresh = false) {
  const modalEl = damBaoModalLogFullVaChuaDienDOM();
  if (typeof window.kv2ShowStackedModal === 'function') {
    window.kv2ShowStackedModal(modalEl);
  } else {
    const isOverPreview = document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show') || document.getElementById('modalDuyetOff')?.classList.contains('show');
    bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: isOverPreview ? false : true }).show();
  }
  window._activeTabLogFullUnreg = defaultTab === 'UNREG' ? 'UNREG' : 'FULL';

  const bodyEl = document.getElementById('bodyModalLogFullVaChuaDien');
  if (bodyEl) {
    bodyEl.innerHTML = '<div class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải Log đăng ký FULL &amp; thống kê Rider chưa điền lịch tuần...</div>';
  }

  try {
    const tasks = [
      window.taiLogDangKyFullTuan(forceRefresh || window._kv2FullLogCache.length === 0),
      fetch(`${API_BASE}/xin-off/list${forceRefresh ? '?force=1&_t=' + Date.now() : ''}`, { cache: 'no-store' }).then(r => r.json()).catch(() => null)
    ];
    if ((!ridersData || ridersData.length === 0 || forceRefresh) && typeof loadRiderData === 'function') {
      tasks.push(loadRiderData(forceRefresh));
    }
    const [, offRes] = await Promise.all(tasks);
    if (offRes && offRes.success && Array.isArray(offRes.data)) {
      window.previewNextWeekPendingCache = offRes.data;
    }

    const { weeks, defaultIdx } = layDanhSachTuanChoPreview();
    window._logFullWeeksList = weeks;
    const selW = document.getElementById('selWeekLogFullUnreg');
    if (selW) {
      selW.innerHTML = weeks.map((w, idx) => `<option value="${idx}">${w.label}</option>`).join('')
        + '<option value="ALL_WEEKS">📚 Toàn bộ các tuần (chỉ Log FULL)</option>';
      const targetIdx = (presetWeekIdx !== null && presetWeekIdx !== undefined && presetWeekIdx !== '' && weeks[presetWeekIdx])
        ? String(presetWeekIdx)
        : String(defaultIdx);
      selW.value = targetIdx;
    }
    window.chuyenTabLogFullUnreg(window._activeTabLogFullUnreg);
  } catch (e) {
    if (bodyEl) bodyEl.innerHTML = `<div class="alert alert-danger">❌ Lỗi tải dữ liệu: ${escapeHtmlOffTip(e.message)}</div>`;
  }
};

window.renderNoiDungModalLogFullUnreg = function() {
  const bodyEl = document.getElementById('bodyModalLogFullVaChuaDien');
  const footerEl = document.getElementById('footerModalLogFullVaChuaDien');
  if (!bodyEl) return;

  const weeks = window._logFullWeeksList || layDanhSachTuanChoPreview().weeks || [];
  const selWVal = document.getElementById('selWeekLogFullUnreg')?.value || '0';
  const weekObj = selWVal === 'ALL_WEEKS' ? null : (weeks[parseInt(selWVal, 10)] || weeks[0]);
  const weekDays = weekObj ? weekObj.days : lay7NgayTuanSauChuan().map(d => ({ date: d.dateStr, ddmm: d.dateStr, thuNgan: d.thuNgan }));
  const weekDDMMSet = new Set(weekDays.map(d => d.ddmm));

  const caF = document.getElementById('selCaLogFullUnreg')?.value || 'ALL';
  const quanF = document.getElementById('selQuanLogFullUnreg')?.value || 'ALL';
  const stFullF = document.getElementById('selStatusFullLog')?.value || 'ALL';
  const includeBk = document.getElementById('chkIncludeBkUnreg')?.checked !== false;
  const kwNorm = boDauChuoiLocOff((document.getElementById('txtSearchLogFullUnreg')?.value || '').trim());

  // 1. Tính toán tab Log FULL
  const rawFullLogs = (window._kv2FullLogCache || []).slice();
  const filteredFullLogs = rawFullLogs.filter(it => {
    if (weekObj && Array.isArray(it.weekDays) && it.weekDays.length > 0 && !it.weekDays.some(d => weekDDMMSet.has(d))) return false;
    if (caF !== 'ALL' && !String(it.ca || '').includes(caF)) return false;
    if (quanF !== 'ALL') {
      const dummyRd = { quanDeli: it.quanDeli, phuongDeli: it.phuongDeli, isBackup: it.isBackup };
      if (!khopQuanPreview(dummyRd, quanF)) return false;
    }
    const isAppr = String(it.status || '').toLowerCase().includes('đã duyệt');
    if (stFullF === 'APPROVED' && !isAppr) return false;
    if (stFullF === 'PENDING' && isAppr) return false;
    if (kwNorm) {
      const hay = boDauChuoiLocOff(`${it.riderId} ${it.riderName} ${it.quanDeli} ${it.phuongDeli} ${it.nhomOff} ${it.rangeStr} ${it.nguoiDuyet} ${it.lyDo}`);
      if (!hay.includes(kwNorm)) return false;
    }
    return true;
  });

  // 2. Tính toán tab Chưa điền OFF/FULL tuần
  const statWeek = window.tinhThongKeFullVaChuaDienChoTuan(weekDays, null, includeBk);
  const filteredUnreg = statWeek.unregisteredRiders.filter(rd => {
    if (caF !== 'ALL' && !String(rd.ca || '').includes(caF)) return false;
    if (quanF !== 'ALL' && !khopQuanPreview(rd, quanF)) return false;
    if (kwNorm) {
      const hay = boDauChuoiLocOff(`${rd.id} ${rd.name} ${rd.ca} ${rd.quanDeli} ${rd.phuongDeli} ${rd.nhomOff}`);
      if (!hay.includes(kwNorm)) return false;
    }
    return true;
  });

  const elCntFull = document.getElementById('cntTabLogFull');
  if (elCntFull) elCntFull.textContent = String(filteredFullLogs.length);
  const elCntUnreg = document.getElementById('cntTabChuaDien');
  if (elCntUnreg) elCntUnreg.textContent = String(filteredUnreg.length);

  if (window._activeTabLogFullUnreg === 'FULL') {
    const cntAppr = filteredFullLogs.filter(x => String(x.status || '').toLowerCase().includes('đã duyệt') && !x.hasOffOverride).length;
    const cntPend = filteredFullLogs.filter(x => !String(x.status || '').toLowerCase().includes('đã duyệt')).length;
    const cntOverride = filteredFullLogs.filter(x => x.hasOffOverride).length;

    const kpiTop = `
      <div class="row g-2 mb-3">
        <div class="col-4"><div class="p-2 rounded-3 bg-white border border-success-subtle text-center shadow-sm"><div class="small text-muted fw-semibold">Đã duyệt FULL</div><div class="fs-5 fw-bold text-success">${cntAppr}</div></div></div>
        <div class="col-4"><div class="p-2 rounded-3 bg-white border border-warning-subtle text-center shadow-sm"><div class="small text-muted fw-semibold">Chờ duyệt FULL</div><div class="fs-5 fw-bold text-warning-emphasis">${cntPend}</div></div></div>
        <div class="col-4"><div class="p-2 rounded-3 bg-white border text-center shadow-sm"><div class="small text-muted fw-semibold">Đã phát sinh OFF</div><div class="fs-5 fw-bold text-secondary">${cntOverride}</div></div></div>
      </div>`;

    if (filteredFullLogs.length === 0) {
      bodyEl.innerHTML = kpiTop + '<div class="bg-white rounded-3 border p-4 text-center text-muted">Chưa có Rider nào đăng ký làm FULL khớp bộ lọc tuần này.</div>';
    } else {
      const rowsHtml = filteredFullLogs.map((it, idx) => {
        const isAppr = String(it.status || '').toLowerCase().includes('đã duyệt');
        const stBadge = it.hasOffOverride
          ? '<span class="badge bg-secondary">⚠️ Có OFF đè</span>'
          : (isAppr
              ? '<span class="badge bg-success">✅ Đã duyệt FULL</span>'
              : '<span class="badge bg-warning text-dark">⏳ Chờ duyệt FULL</span>');
        const quickApprove = (!isAppr && it.rowIndex)
          ? `<button type="button" class="btn btn-xs btn-success py-0 px-2 fw-bold ms-1" onclick="window.duyetNhanhDonFullTuLog(${it.rowIndex}, '${escapeHtmlOffTip(it.requestId || '')}')">Duyệt</button>`
          : '';
        return `
          <tr>
            <td class="text-muted small">${idx + 1}</td>
            <td class="font-monospace fw-bold text-primary">${escapeHtmlOffTip(it.riderId)}</td>
            <td class="text-start fw-bold text-dark">${escapeHtmlOffTip(it.riderName)}${it.isDemo ? ' <span class="badge bg-primary">DEMO</span>' : ''}</td>
            <td><span class="badge ${String(it.ca || '').includes('1') ? 'badge-cot1' : (String(it.ca || '').includes('2') ? 'badge-cot2' : 'bg-secondary')}">${escapeHtmlOffTip(it.ca || '—')}</span></td>
            <td class="text-start small">${escapeHtmlOffTip(it.quanDeli || '—')}${it.phuongDeli ? ` (P.${escapeHtmlOffTip(it.phuongDeli)})` : ''}</td>
            <td class="fw-bold text-success font-monospace">${escapeHtmlOffTip(it.rangeStr)}</td>
            <td>${stBadge}${quickApprove}</td>
            <td class="small text-muted">${escapeHtmlOffTip(it.timestamp || '—')}</td>
            <td class="small fw-semibold">${escapeHtmlOffTip(it.nguoiDuyet || '—')}</td>
          </tr>`;
      }).join('');

      bodyEl.innerHTML = kpiTop + `
        <div class="table-responsive bg-white rounded-3 border shadow-sm">
          <table class="table table-sm table-hover table-bordered align-middle text-center mb-0" style="font-size:12px;">
            <thead class="table-success sticky-top">
              <tr>
                <th style="width:36px;">#</th>
                <th style="width:76px;">Mã RD</th>
                <th class="text-start">Họ và Tên</th>
                <th style="width:68px;">Ca</th>
                <th class="text-start">Quận / Phường</th>
                <th style="width:115px;">Tuần ĐK FULL</th>
                <th style="width:155px;">Trạng thái</th>
                <th style="width:130px;">Thời gian ĐK</th>
                <th style="width:120px;">Người duyệt</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>`;
    }
    if (footerEl) footerEl.innerHTML = `Log FULL: <b>${filteredFullLogs.length} bản ghi</b> (${cntAppr} đã duyệt, ${cntPend} chờ duyệt)`;
    return;
  }

  // TAB 2: RIDER CHƯA ĐIỀN OFF/FULL TUẦN
  window._lastUnregListForCopy = filteredUnreg;
  window._lastUnregWeekLabel = weekObj ? weekObj.label : 'Tuần sau';

  // Thống kê nhanh theo Quận
  const byQuanMap = {};
  filteredUnreg.forEach(rd => {
    const q = (typeof laRiderBackupBatKy === 'function' && laRiderBackupBatKy(rd)) ? 'BACKUP (BK)' : (rd.quanDeli || 'Khác');
    byQuanMap[q] = (byQuanMap[q] || 0) + 1;
  });
  const quanPillsHtml = Object.keys(byQuanMap).sort().map(q =>
    `<span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1" style="font-size:11.5px;">${escapeHtmlOffTip(q)}: <b>${byQuanMap[q]} RD</b></span>`
  ).join(' ');

  const summaryHeader = `
    <div class="row g-2 mb-2">
      <div class="col-6 col-md-3"><div class="p-2 rounded-3 bg-white border text-center shadow-sm"><div class="small text-muted">Tổng nhân sự xét</div><div class="fs-5 fw-bold text-dark">${statWeek.total} RD</div></div></div>
      <div class="col-6 col-md-3"><div class="p-2 rounded-3 bg-white border border-primary-subtle text-center shadow-sm"><div class="small text-muted">Đã điền OFF</div><div class="fs-5 fw-bold text-primary">${statWeek.offRiders.length} RD</div></div></div>
      <div class="col-6 col-md-3"><div class="p-2 rounded-3 bg-white border border-success-subtle text-center shadow-sm"><div class="small text-muted">Đã/Chờ ĐK FULL</div><div class="fs-5 fw-bold text-success">${statWeek.fullApprovedRiders.length + statWeek.fullPendingRiders.length} RD</div></div></div>
      <div class="col-6 col-md-3"><div class="p-2 rounded-3 bg-danger-subtle border border-danger text-center shadow-sm"><div class="small text-danger fw-bold">Chưa điền tuần</div><div class="fs-5 fw-bold text-danger">${filteredUnreg.length} RD</div></div></div>
    </div>
    ${quanPillsHtml ? `<div class="mb-2 d-flex flex-wrap align-items-center gap-1"><span class="small fw-bold text-muted me-1">Phân bổ chưa điền:</span>${quanPillsHtml}</div>` : ''}`;

  if (filteredUnreg.length === 0) {
    bodyEl.innerHTML = summaryHeader + '<div class="bg-white rounded-3 border p-4 text-center text-success fw-bold">🎉 Tuyệt vời! 100% Rider theo bộ lọc đã đăng ký OFF hoặc làm FULL cho tuần này!</div>';
  } else {
    // Gom theo Nhóm (Cột X) để dễ nhắc từng đội
    const byGroup = {};
    filteredUnreg.forEach(rd => {
      const gk = chuanHoaTenNhomPreview(rd);
      if (!byGroup[gk]) byGroup[gk] = [];
      byGroup[gk].push(rd);
    });
    const groupsSorted = Object.keys(byGroup).sort((a, b) => byGroup[b].length - byGroup[a].length || a.localeCompare(b, 'vi'));
    const cardsHtml = groupsSorted.map(gk => {
      const listRd = byGroup[gk].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'vi'));
      return `
        <div class="card border-0 shadow-sm mb-2">
          <div class="card-header bg-white py-2 px-3 d-flex justify-content-between align-items-center">
            <span class="fw-bold text-dark small"><i class="bi bi-people-fill text-danger me-1"></i>${escapeHtmlOffTip(gk)}</span>
            <span class="badge bg-danger">${listRd.length} chưa điền</span>
          </div>
          <div class="card-body p-2 d-flex flex-wrap gap-1">
            ${listRd.map(r => `
              <span class="badge bg-light text-dark border px-2 py-1" style="font-size:11.5px; font-weight:600;">
                <span class="font-monospace text-primary">${escapeHtmlOffTip(r.id)}</span> ${escapeHtmlOffTip(r.name)}${r.phuongDeli ? ` <span class="text-muted">(P.${escapeHtmlOffTip(r.phuongDeli)})</span>` : ''}
              </span>`).join('')}
          </div>
        </div>`;
    }).join('');
    bodyEl.innerHTML = summaryHeader + cardsHtml;
  }

  if (footerEl) {
    footerEl.innerHTML = `Tuần: <b>${escapeHtmlOffTip(window._lastUnregWeekLabel)}</b> • Còn <b class="text-danger">${filteredUnreg.length} Rider</b> chưa điền OFF/FULL`;
  }
};

window.duyetNhanhDonFullTuLog = async function(rowIndex, requestId) {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  try {
    const nguoiDuyet = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : '';
    const res = await fetch(`${API_BASE}/xin-off/update-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rowIndex, requestId, newStatus: 'Đã duyệt', nguoiDuyet })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      window.dongBoSauKhiXuLyDonOffClient({ rowIndex, requestId, newStatus: 'Đã duyệt', nguoiDuyet: data.nguoiDuyet || nguoiDuyet });
      kv2Notify('✅ ' + (data.message || 'Đã duyệt đăng ký FULL!'), 'success');
      window.moModalLogFullVaChuaDienTuan('FULL', document.getElementById('selWeekLogFullUnreg')?.value, true);
    } else {
      kv2Notify('❌ ' + (data.message || 'Không duyệt được!'), 'danger');
    }
  } catch (e) {
    kv2Notify('❌ Lỗi kết nối!', 'danger');
  }
};

window.copyDanhSachChuaDienGuiZalo = function() {
  const list = window._lastUnregListForCopy || [];
  if (list.length === 0) return kv2Notify('Không còn Rider nào chưa điền để copy!', 'info');
  const byGroup = {};
  list.forEach(rd => {
    const gk = chuanHoaTenNhomPreview(rd);
    if (!byGroup[gk]) byGroup[gk] = [];
    byGroup[gk].push(rd);
  });
  const lines = [
    `📢 NHẮC ĐIỀN LỊCH OFF / LÀM FULL — ${window._lastUnregWeekLabel || 'TUẦN SAU'}`,
    `⚠️ Hiện còn ${list.length} anh/chị chưa đăng ký lịch tuần:`,
    ''
  ];
  Object.keys(byGroup).sort((a, b) => a.localeCompare(b, 'vi')).forEach(gk => {
    lines.push(`▸ ${gk} (${byGroup[gk].length} RD):`);
    byGroup[gk].forEach((r, i) => {
      lines.push(`  ${i + 1}. ${r.name} (${r.id})${r.phuongDeli ? ' - P.' + r.phuongDeli : ''}`);
    });
  });
  lines.push('');
  lines.push('👉 Mọi người vào Web KV2 mục Đăng ký OFF (hoặc chọn Làm FULL tuần) giúp Điều phối xếp tuyến sớm nhé!');
  const text = lines.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => kv2Notify(`📋 Đã copy danh sách ${list.length} Rider chưa điền — dán thẳng vào Zalo!`, 'success'))
      .catch(() => kv2Notify('Không copy tự động được, vui lòng thử lại!', 'warning'));
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    kv2Notify(`📋 Đã copy danh sách ${list.length} Rider chưa điền — dán thẳng vào Zalo!`, 'success');
  }
};

function timHoacTaoBannerChoDuyetOff() {
  // 1. Ưu tiên tìm thanh thông báo vàng gốc trong index.html (theo nút "Duyệt ngay")
  const bannerBtn = Array.from(document.querySelectorAll('button, a')).find(btn => {
    if (btn.closest('#kv2AutoPendingOffBanner')) return false;
    return (btn.textContent || '').trim().toLowerCase().includes('duyệt ngay');
  });

  if (bannerBtn) {
    let el = bannerBtn.parentElement;
    let matched = null;
    for (let i = 0; i < 4 && el && el !== document.body; i++) {
      if (el.classList.contains('tab-pane') || el.classList.contains('container-fluid') || el.tagName === 'MAIN' || el.tagName === 'SECTION') break;
      const cls = String(el.className || '').toLowerCase();
      const idStr = String(el.id || '').toLowerCase();
      if (
        cls.includes('alert') ||
        cls.includes('bg-warning') ||
        idStr.includes('banner') ||
        idStr.includes('thongbao') ||
        idStr.includes('alert') ||
        idStr.includes('off') ||
        (el.textContent || '').toLowerCase().includes('chờ duyệt')
      ) {
        matched = el;
      }
      el = el.parentElement;
    }
    const oldAuto = document.getElementById('kv2AutoPendingOffBanner');
    if (oldAuto) oldAuto.remove();
    return { box: matched || bannerBtn.parentElement, isAuto: false, btn: bannerBtn };
  }

  // 2. Dự phòng nếu index.html chưa tạo sẵn thanh vàng -> tự chèn ngay đầu trang Lịch OFF
  let autoBox = document.getElementById('kv2AutoPendingOffBanner');
  if (!autoBox) {
    const anchor = document.getElementById('cardTongQuanQuanBox') || document.getElementById('selectTuanOff');
    const anchorRow = anchor ? (anchor.closest('.row') || anchor.parentElement) : null;
    if (anchorRow && anchorRow.parentElement) {
      autoBox = document.createElement('div');
      autoBox.id = 'kv2AutoPendingOffBanner';
      autoBox.className = 'alert alert-warning border border-warning rounded-3 shadow-sm py-2 px-3 mb-2 align-items-center justify-content-between gap-2 d-none';
      autoBox.innerHTML = `
        <div class="kv2-banner-text small text-dark text-truncate" style="min-width:0; flex:1 1 auto;"></div>
        <button type="button" class="btn btn-danger btn-sm fw-bold px-3 flex-shrink-0 text-nowrap" onclick="moBangDuyetOff()">
          <i class="bi bi-list-check me-1"></i>Duyệt ngay
        </button>`;
      anchorRow.parentElement.insertBefore(autoBox, anchorRow);
    }
  }
  return autoBox ? { box: autoBox, isAuto: true, btn: autoBox.querySelector('button') } : null;
}

window.dongBoThongBaoDonChoDuyet = async function(preloadedList = null, forceFresh = false) {
  try {
    let user = window.currentUser;
    if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
        if (!user || String(user.role || '').toUpperCase() === 'RIDER') return;
    if (!Array.isArray(preloadedList) && document.hidden) return;


    let list = preloadedList;
    if (!Array.isArray(list)) {
      const url = forceFresh ? `${API_BASE}/xin-off/list?force=1` : `${API_BASE}/xin-off/list`;
      const res = await fetch(url, { cache: 'no-cache' });
      const data = await res.json();
      list = (data && data.success && Array.isArray(data.data)) ? data.data : [];
    }
    const waitingApproveList = list.filter(it => !String(it.trangThai || '').toLowerCase().includes('bổ sung'));
    const waitingNeedInfoList = list.filter(it => String(it.trangThai || '').toLowerCase().includes('bổ sung'));
    const totalPending = waitingApproveList.length;

    // 1. Cập nhật badge nút "Duyệt Đơn OFF"
    const badgeBtnOff = document.getElementById('badgePendingOff');
    if (badgeBtnOff) {
      badgeBtnOff.innerText = totalPending;
      badgeBtnOff.style.display = totalPending > 0 ? 'inline-block' : 'none';
    }

    // 1b. Cập nhật badge nút "Lịch OFF" trên thanh đáy Mobile của FTE & Admin
    const badgeStaffBnav = document.getElementById('badgeStaffBnavOff');
    if (badgeStaffBnav) {
      badgeStaffBnav.innerText = totalPending;
      badgeStaffBnav.style.display = totalPending > 0 ? 'inline-block' : 'none';
    }

    // 2. Cập nhật badge nút & tab nhỏ "Preview Tuần"
    if (typeof window.capNhatBadgePreviewTuanSau === 'function') {
      window.capNhatBadgePreviewTuanSau(list);
    }

        // 3. Cập nhật chấm đỏ trên tab "Lịch OFF" ở thanh menu trên cùng (đúng ID badgeMenuLichOff)
    const badgeMenuLichOff = document.getElementById('badgeMenuLichOff');
    if (badgeMenuLichOff) {
      badgeMenuLichOff.innerText = totalPending;
      badgeMenuLichOff.style.display = totalPending > 0 ? 'inline-block' : 'none';
    }
    document.querySelectorAll('.top-navbar .menu-btn, nav a, nav button, .nav-link, .navbar a, .navbar button').forEach(el => {
      if ((el.textContent || '').includes('Lịch OFF')) {
        el.querySelectorAll('.badge').forEach(b => {
          b.innerText = totalPending;
          b.style.display = totalPending > 0 ? 'inline-block' : 'none';
        });
      }
    });


    // 4. Bắt buộc hiển thị / ẩn thanh thông báo vàng & cập nhật đúng nội dung danh sách đơn chờ duyệt
    const found = timHoacTaoBannerChoDuyetOff();
    if (found && found.box) {
      const { box, btn } = found;
      if (totalPending === 0) {
        box.classList.add('d-none');
        box.style.setProperty('display', 'none', 'important');
      } else {
        const tomTat = waitingApproveList.slice(0, 3)
          .map(it => `${escapeHtmlOffTip(it.riderName || it.riderId)} (${escapeHtmlOffTip(it.ngayNghi)})`)
          .join(', ') + (totalPending > 3 ? ` và ${totalPending - 3} đơn khác...` : '');
        const extraNeedInfo = waitingNeedInfoList.length > 0 ? ` <span class="badge bg-info text-dark ms-1">📝 ${waitingNeedInfoList.length} chờ bổ sung</span>` : '';

        const htmlNoiDung = `<i class="bi bi-bell-fill text-danger me-2"></i>Có <b class="text-danger">${totalPending} đơn xin OFF</b> đang chờ duyệt: <b>${tomTat}</b>${extraNeedInfo}`;

        const textNode = box.querySelector('.kv2-banner-text') ||
          Array.from(box.children).find(ch => ch !== btn && !ch.contains(btn));
        if (textNode) textNode.innerHTML = htmlNoiDung;

        box.classList.remove('d-none');
        box.style.setProperty('display', 'flex', 'important');
        // Đảm bảo nếu có wrapper bọc trực tiếp đang bị ẩn thì mở luôn
        const p = box.parentElement;
        if (p && p !== document.body && !p.classList.contains('tab-pane') && window.getComputedStyle(p).display === 'none') {
          p.classList.remove('d-none');
          p.style.display = 'block';
        }
      }
    }
  } catch (e) {}
};

// Ưu tiên gọi đọc đơn duyệt OFF ngay lập tức khi vừa mở trang và tự kiểm tra định kỳ 90-110 giây (tạm dừng khi ẩn tab hoặc rỗi > 8p + dùng ETag 304 = 0 byte!)
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => { window.dongBoThongBaoDonChoDuyet(); }, 150 + Math.floor(Math.random() * 500));
  const pollDelayMs = 90000 + Math.floor(Math.random() * 20000);
  setInterval(() => {
    if (document.hidden || (window._kv2IsUserIdle && window._kv2IsUserIdle())) return;
    window.dongBoThongBaoDonChoDuyet();
  }, pollDelayMs);
});



let _lastFetchNextWeekBadgeMs = 0;
window.capNhatBadgePreviewTuanSau = async function(preloadedList = null) {
  const badge = document.getElementById('badgePendingNextWeek');
  const sbBadge = document.getElementById('badgeSbPreviewTuan');
  if (!badge && !sbBadge) return;
  try {
    let list = preloadedList;
    if (!Array.isArray(list)) {
      if (Date.now() - _lastFetchNextWeekBadgeMs < 15000) return;
      _lastFetchNextWeekBadgeMs = Date.now();
      const res = await fetch(`${API_BASE}/xin-off/list`, { cache: 'no-cache' });
      const data = await res.json();
      list = (data && data.success && Array.isArray(data.data)) ? data.data : [];
    }
    const nextWeekSet = new Set(lay7NgayTuanSauChuan().map(d => d.dateStr));
    const cnt = list.filter(rq => {
      const rawN = String(rq.ngayNghi || '');
      if (rawN.toUpperCase().startsWith('FULL')) {
        const mDates = rawN.match(/\d{1,2}[\/\-]\d{1,2}/g) || [];
        return mDates.some(s => {
          const p = s.split(/[\/\-]/);
          return nextWeekSet.has(`${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`);
        });
      }
      return parseDDMMListFromRequestStr(rawN).some(d => nextWeekSet.has(d));
    }).length;

    if (badge) {
      badge.innerText = cnt;
      badge.style.display = cnt > 0 ? 'inline-block' : 'none';
    }
    if (sbBadge) {
      sbBadge.innerText = String(cnt);
      sbBadge.classList.toggle('d-none', cnt <= 0);
    }
  } catch (e) {}
};


// --- Tong hop don xin phep & Log duyet phep FTE ---
// =======================================================================
// ======= MODULE TỔNG HỢP TẤT CẢ ĐƠN XIN OFF / XIN PHÉP + BỘ LỌC ========
// =======================================================================

window._allOffRequestsCache = [];
window._tongHopOffImgMap = {};
window._tongHopOffFilterState = {
  status: 'ALL',   // ALL | CHO | DUYET | TU_CHOI
  loai: 'ALL',     // ALL | DOT_XUAT | OFF_THUONG | OFF_PHEP | OFF_PICK | OFF_DELI | FULL
  ca: 'ALL',
  quan: 'ALL',
  month: 'ALL',
  kw: ''
};

function phanTichThongTinDonTongHop(item, rdInfo) {
  const rawStatus = String(item.trangThai || 'Chờ duyệt').trim();
  const stLower = rawStatus.toLowerCase();
  let statusKey = 'CHO';
  if (stLower.includes('bổ sung')) statusKey = 'BO_SUNG';
  else if (stLower.includes('duyệt') && !stLower.includes('chờ')) statusKey = 'DUYET';
  else if (stLower.includes('từ chối')) statusKey = 'TU_CHOI';

  const nguoiDuyetClean = window.chuanHoaTenFteChiTenClient(item.nguoiDuyet || '');
  const thoiGianXuLyStr = String(item.thoiGianXuLy || '').trim();
  const yeuCauBoSungStr = String(item.yeuCauBoSung || '').trim();
  const isSupplemented = statusKey === 'CHO' && yeuCauBoSungStr.includes('[ĐÃ BỔ SUNG');

  const rawLyDo = String(item.lyDo || '').trim();
  const rawNgay = String(item.ngayNghi || '').trim();
  const rawHopLe = String(item.hopLe || '').trim();
  const matchLoai = rawLyDo.match(/^\[(.*?)\]\s*(.*)$/);
  const tagLoai = matchLoai ? matchLoai[1].trim() : '';
  const lyDoClean = matchLoai ? matchLoai[2].trim() : rawLyDo;

  const isFull = rawNgay.toUpperCase().startsWith('FULL') || tagLoai.toUpperCase().includes('FULL');
  const isOffPhep = tagLoai.toUpperCase().includes('PHÉP') || tagLoai.toUpperCase().includes('PHEP');
  const isOffPick = tagLoai.toUpperCase().includes('PICK');
  const isOffDeli = tagLoai.toUpperCase().includes('DELI');
  const isTrongTuan = !isFull && kiemTraDonTrongTuanGuiClient(rawNgay, item.timestamp);
  const isDotXuat = !isFull && (
    isTrongTuan ||
    rawHopLe.toLowerCase().includes('đột xuất') ||
    rawHopLe.toLowerCase().includes('trong tuần') ||
    rawHopLe.toLowerCase().includes('gấp') ||
    rawHopLe.toLowerCase().includes('trong ngày') ||
    tagLoai.toLowerCase().includes('đột xuất')
  );

  let loaiKey = 'OFF_THUONG';
  let loaiBadgeText = tagLoai || 'OFF';
  let loaiBadgeCls = 'bg-secondary';

  if (isFull) {
    loaiKey = 'FULL';
    loaiBadgeText = 'LÀM FULL';
    loaiBadgeCls = 'bg-success';
  } else if (isDotXuat) {
    loaiKey = 'DOT_XUAT';
    loaiBadgeText = isOffPhep ? 'OFF PHÉP (ĐX)' : 'OFF đột xuất';
    loaiBadgeCls = 'bg-danger';
  } else if (isOffPhep) {
    loaiKey = 'OFF_PHEP';
    loaiBadgeText = 'OFF PHÉP';
    loaiBadgeCls = 'bg-info text-dark';
  } else if (isOffPick) {
    loaiKey = 'OFF_PICK';
    loaiBadgeText = 'OFF PICK';
    loaiBadgeCls = 'bg-warning text-dark';
  } else if (isOffDeli) {
    loaiKey = 'OFF_DELI';
    loaiBadgeText = 'OFF DELI';
    loaiBadgeCls = 'bg-primary';
  }

  // Trích xuất tháng/năm (MM/YYYY) từ ngày gửi hoặc ngày nghỉ để lọc theo tháng
  let monthKey = '';
  const mTs = String(item.timestamp || '').match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  const ddmmList = typeof parseDDMMListFromRequestStr === 'function' ? parseDDMMListFromRequestStr(rawNgay) : [];
  if (ddmmList.length > 0) {
    const [d, m] = ddmmList[0].split('/').map(Number);
    let y = mTs ? (mTs[3].length === 2 ? 2000 + parseInt(mTs[3], 10) : parseInt(mTs[3], 10)) : layNgayHomNayVNClient().getFullYear();
    if (mTs) {
      const refM = parseInt(mTs[2], 10);
      if (m < refM - 6) y += 1;
      else if (m > refM + 6) y -= 1;
    }
    if (m >= 1 && m <= 12) monthKey = `${String(m).padStart(2, '0')}/${y}`;
  } else if (mTs) {
    const m = parseInt(mTs[2], 10);
    const y = mTs[3].length === 2 ? 2000 + parseInt(mTs[3], 10) : parseInt(mTs[3], 10);
    if (m >= 1 && m <= 12) monthKey = `${String(m).padStart(2, '0')}/${y}`;
  }

  const caStr = (rdInfo && rdInfo.ca) ? rdInfo.ca.trim() : '—';
  const quanDeliStr = (rdInfo && rdInfo.quanDeli) ? rdInfo.quanDeli.trim() : '—';
  const phuongDeliStr = (rdInfo && rdInfo.phuongDeli && rdInfo.phuongDeli !== '-') ? rdInfo.phuongDeli.trim() : '—';
  const isBK = quanDeliStr.toUpperCase().includes('BK') || Boolean(rdInfo && rdInfo.isBackup);

  const hopLeHienThi = isTrongTuan && !rawHopLe.toLowerCase().includes('đột xuất')
    ? 'OFF đột xuất (Trong tuần)'
    : (rawHopLe || '—');

  return {
    ...item,
    statusKey,
    rawStatus,
    loaiKey,
    loaiBadgeText,
    loaiBadgeCls,
    isDotXuat,
    isOffPhep,
    isOffPick,
    isOffDeli,
    isFull,
    lyDoClean,
    monthKey,
    caStr,
    quanDeliStr,
    phuongDeliStr,
    isBK,
    hopLeHienThi,
    nguoiDuyetClean,
    thoiGianXuLyStr,
    yeuCauBoSungStr,
    isSupplemented
  };
}

function damBaoModalTongHopDonXinPhep() {
  let modalEl = document.getElementById('modalTongHopDonXinPhep');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalTongHopDonXinPhep" tabindex="-1" aria-hidden="true" style="z-index: 1070;">
        <div class="modal-dialog modal-xl modal-fullscreen-md-down modal-dialog-centered modal-dialog-scrollable" style="max-width: 96vw;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
            <div class="modal-header bg-dark text-white py-2 px-3 d-flex align-items-center justify-content-between gap-2">
              <div style="min-width:0;">
                <h6 class="modal-title fw-bold mb-0 text-truncate" style="font-size: 0.92rem;">
                  <i class="bi bi-folder2-open text-warning me-2"></i><span class="d-none d-md-inline">TỔNG HỢP ĐƠN XIN OFF / XIN PHÉP CỦA RIDER</span><span class="d-md-none">Tổng Hợp Đơn OFF</span>
                </h6>
                <div class="small opacity-75 d-none d-md-block" style="font-size: 11.5px;">
                  Theo dõi toàn bộ đơn Chờ duyệt, Yêu cầu bổ sung, Đã duyệt, Từ chối &amp; tên FTE xử lý
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <button type="button" class="kv2-help-btn" onclick="moModalHuongDanFTE('APPROVE')" title="Hướng dẫn Tổng hợp đơn, Yêu cầu bổ sung &amp; Log duyệt phép">?</button>
                <button type="button" class="btn btn-sm btn-warning text-dark fw-bold py-1 px-2 text-nowrap" style="font-size:11.5px;" onclick="window.moModalLogDuyetPhep()">
                  <i class="bi bi-journal-text me-1"></i><span class="d-none d-sm-inline">Log duyệt phép</span><span class="d-sm-none">Log</span>
                </button>
                <button type="button" class="btn-close btn-close-white m-0" data-bs-dismiss="modal"></button>
              </div>
            </div>

            <!-- 6 THẺ KPI LỌC NHANH (DESKTOP 6 CỘT | MOBILE DẢI VUỐT 1 HÀNG GỌN) -->
            <div class="px-2 px-md-3 pt-2 pb-2 bg-light border-bottom">
              <div class="row g-2 text-center kv2-kpi-mobile-strip">
                <div class="col-6 col-md-2">
                  <div class="p-2 rounded bg-white border border-2 border-dark shadow-sm" id="kpiThAll" style="cursor:pointer;" onclick="window.clickKpiTongHopDon('ALL', 'ALL')">
                    <div class="small fw-bold text-muted" style="font-size:11px;">TỔNG ĐƠN</div>
                    <div class="fs-5 fw-bold text-dark font-monospace" id="cntThAll">0</div>
                  </div>
                </div>
                <div class="col-6 col-md-2">
                  <div class="p-2 rounded bg-warning-subtle border border-warning shadow-sm" id="kpiThCho" style="cursor:pointer;" onclick="window.clickKpiTongHopDon('CHO', 'ALL')">
                    <div class="small fw-bold text-dark" style="font-size:11px;">CHỜ DUYỆT</div>
                    <div class="fs-5 fw-bold text-warning-emphasis font-monospace" id="cntThCho">0</div>
                  </div>
                </div>
                <div class="col-6 col-md-2">
                  <div class="p-2 rounded bg-info-subtle border border-info shadow-sm" id="kpiThBoSung" style="cursor:pointer;" onclick="window.clickKpiTongHopDon('BO_SUNG', 'ALL')">
                    <div class="small fw-bold text-primary" style="font-size:11px;">📝 CHỜ BỔ SUNG</div>
                    <div class="fs-5 fw-bold text-primary font-monospace" id="cntThBoSung">0</div>
                  </div>
                </div>
                <div class="col-6 col-md-2">
                  <div class="p-2 rounded bg-success-subtle border border-success shadow-sm" id="kpiThDuyet" style="cursor:pointer;" onclick="window.clickKpiTongHopDon('DUYET', 'ALL')">
                    <div class="small fw-bold text-success" style="font-size:11px;">ĐÃ DUYỆT</div>
                    <div class="fs-5 fw-bold text-success font-monospace" id="cntThDuyet">0</div>
                  </div>
                </div>
                <div class="col-6 col-md-2">
                  <div class="p-2 rounded bg-danger-subtle border border-danger shadow-sm" id="kpiThTuChoi" style="cursor:pointer;" onclick="window.clickKpiTongHopDon('TU_CHOI', 'ALL')">
                    <div class="small fw-bold text-danger" style="font-size:11px;">TỪ CHỐI</div>
                    <div class="fs-5 fw-bold text-danger font-monospace" id="cntThTuChoi">0</div>
                  </div>
                </div>
                <div class="col-6 col-md-2">
                  <div class="p-2 rounded bg-danger text-white border border-danger shadow-sm" id="kpiThDotXuat" style="cursor:pointer;" onclick="window.clickKpiTongHopDon('ALL', 'DOT_XUAT')">
                    <div class="small fw-bold" style="font-size:11px;">⚠️ OFF ĐỘT XUẤT</div>
                    <div class="fs-5 fw-bold font-monospace" id="cntThDotXuat">0</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- THANH BỘ LỌC (MOBILE GẬP GỌN 1 HÀNG | DESKTOP ĐỦ INLINE) -->
            <div class="px-2 px-md-3 py-2 bg-white border-bottom">
              <div class="d-flex d-md-none align-items-center gap-1 mb-0">
                <input type="text" id="txtThSearchMobile" class="form-control form-control-sm flex-fill" placeholder="🔍 Tìm mã RD, tên, ngày..." oninput="const d=document.getElementById('txtThSearch'); if(d){ d.value=this.value; window.apDungBoLocTongHopDon(); }">
                <button type="button" class="btn btn-sm btn-outline-primary fw-bold text-nowrap py-1 px-2" style="font-size:11.5px;" onclick="document.getElementById('thMobileFilterCollapse')?.classList.toggle('is-open')">
                  <i class="bi bi-funnel-fill me-1"></i>Lọc
                </button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="window.moModalTongHopDonXinPhep(true)" title="Tải lại">
                  <i class="bi bi-arrow-clockwise"></i>
                </button>
              </div>
              <div id="thMobileFilterCollapse" class="kv2-mobile-collapse-filters flex-wrap align-items-center gap-2 pt-2 pt-md-0">
                <select id="selThStatus" class="form-select form-select-sm fw-bold" style="width: 145px;" onchange="window.apDungBoLocTongHopDon()">
                  <option value="ALL">Tất cả Trạng thái</option>
                  <option value="CHO">⏳ Chờ duyệt</option>
                  <option value="BO_SUNG">📝 Chờ bổ sung</option>
                  <option value="DUYET">✅ Đã duyệt</option>
                  <option value="TU_CHOI">❌ Từ chối</option>
                </select>
                <select id="selThLoai" class="form-select form-select-sm fw-bold text-danger border-danger" style="width: 165px;" onchange="window.apDungBoLocTongHopDon()">
                  <option value="ALL">Tất cả Loại đơn</option>
                  <option value="DOT_XUAT">⚠️ OFF đột xuất</option>
                  <option value="OFF_THUONG">OFF thường</option>
                  <option value="OFF_PHEP">OFF PHÉP (Phép năm)</option>
                  <option value="OFF_PICK">OFF PICK</option>
                  <option value="OFF_DELI">OFF DELI</option>
                  <option value="FULL">💪 Làm FULL tuần</option>
                </select>
                <select id="selThCa" class="form-select form-select-sm fw-semibold" style="width: 105px;" onchange="window.apDungBoLocTongHopDon()">
                  <option value="ALL">Tất cả Ca</option>
                  <option value="COT 1">COT 1</option>
                  <option value="COT 2">COT 2</option>
                </select>
                <select id="selThQuan" class="form-select form-select-sm fw-semibold" style="width: 130px;" onchange="window.apDungBoLocTongHopDon()">
                  <option value="ALL">Tất cả Quận</option>
                  <option value="Quận 2">Quận 2</option>
                  <option value="Quận 4">Quận 4</option>
                  <option value="Quận 7">Quận 7</option>
                  <option value="Quận 9">Quận 9</option>
                  <option value="Bình Thạnh">Bình Thạnh</option>
                  <option value="BK">BACKUP (BK)</option>
                </select>
                <select id="selThMonth" class="form-select form-select-sm fw-bold text-primary border-primary" style="width: 130px;" onchange="window.apDungBoLocTongHopDon()">
                  <option value="ALL">Tất cả Tháng</option>
                </select>
                <input type="text" id="txtThSearch" class="form-control form-control-sm d-none d-md-block" style="width: 210px;" placeholder="🔍 Tìm mã RD, tên, ngày, lý do..." oninput="window.apDungBoLocTongHopDon()">

                <div class="ms-auto d-flex align-items-center gap-1">
                  <button type="button" class="btn btn-sm btn-outline-secondary fw-bold" onclick="window.xoaBoLocTongHopDon()" title="Đặt lại bộ lọc">
                    <i class="bi bi-x-circle me-1"></i>Xóa lọc
                  </button>
                  <button type="button" class="btn btn-sm btn-outline-primary fw-bold d-none d-md-inline-flex align-items-center" onclick="window.moModalTongHopDonXinPhep(true)">
                    <i class="bi bi-arrow-clockwise me-1"></i>Tải lại
                  </button>
                </div>
              </div>
            </div>

            <!-- BẢNG TỔNG HỢP (THẺ MOBILE + BẢNG DESKTOP) -->
            <div class="modal-body p-2 bg-light" style="max-height: 62vh; overflow-y: auto;">
              <div id="mobileCardsTongHopDonXinPhep" class="d-lg-none d-flex flex-column gap-2">
                <div class="bg-white rounded-3 border p-4 text-center text-muted small">Đang tải tổng hợp đơn xin phép...</div>
              </div>
              <div class="table-responsive bg-white rounded shadow-sm border d-none d-lg-block" style="max-height: 59vh;">
                <table class="table table-sm table-hover table-bordered align-middle text-center mb-0" style="font-size: 12.5px;">
                  <thead class="sticky-top">
                    <tr>
                      <th style="width: 38px;">#</th>
                      <th style="width: 125px;">Thời Gian Gửi</th>
                      <th style="width: 78px;">Mã RD</th>
                      <th class="text-start" style="min-width: 145px;">Họ và Tên</th>
                      <th style="width: 72px;">COT</th>
                      <th class="text-start" style="min-width: 130px;">Quận / Phường</th>
                      <th style="width: 130px;">Ngày Nghỉ</th>
                      <th style="width: 72px;">Số Ngày</th>
                      <th style="width: 125px;">Phân Loại</th>
                      <th class="text-start" style="min-width: 165px;">Lý Do</th>
                      <th style="width: 145px;">Trạng Thái / Duyệt</th>
                      <th style="width: 76px;">Ảnh</th>
                    </tr>
                  </thead>
                  <tbody id="tbodyTongHopDonXinPhep">
                    <tr><td colspan="12" class="text-center py-4 text-muted">Đang tải tổng hợp đơn xin phép...</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="modal-footer bg-white border-top py-2 px-3 d-flex justify-content-between align-items-center">
              <div class="small fw-semibold text-muted" id="footerTongHopDonXinPhep"></div>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalTongHopDonXinPhep');
  }
  return modalEl;
}

window.moModalTongHopDonXinPhep = async function(isRefreshOnly = false) {
  const modalEl = damBaoModalTongHopDonXinPhep();
  const tbody = document.getElementById('tbodyTongHopDonXinPhep');
  if (!isRefreshOnly) {
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="12" class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải toàn bộ đơn xin phép của Rider...</td></tr>';
  }

  try {
    if ((!window.ridersData || window.ridersData.length === 0) && typeof loadRiderData === 'function') {
      await loadRiderData();
    }
    const res = await fetch(`${API_BASE}/xin-off/all?force=1&_t=${Date.now()}`, { cache: 'no-store' });
    const data = await res.json();
    const rawList = (data && data.success && Array.isArray(data.data)) ? data.data : [];

    const rdListRef = (typeof ridersData !== 'undefined' && ridersData.length > 0)
      ? ridersData
      : (window.ridersData || []);

    window._tongHopOffImgMap = {};
    window._allOffRequestsCache = rawList.map(item => {
      if (item.hinhAnh) window._tongHopOffImgMap[item.rowIndex] = item.hinhAnh;
      const rdInfo = rdListRef.find(r => String(r.id).trim() === String(item.riderId).trim());
      return phanTichThongTinDonTongHop(item, rdInfo);
    });

    // Cập nhật dropdown Tháng
    const selMonth = document.getElementById('selThMonth');
    if (selMonth) {
      const prevM = selMonth.value || 'ALL';
      const monthsSet = new Set();
      window._allOffRequestsCache.forEach(it => { if (it.monthKey) monthsSet.add(it.monthKey); });
      const sortedMonths = [...monthsSet].sort((a, b) => {
        const [m1, y1] = a.split('/').map(Number);
        const [m2, y2] = b.split('/').map(Number);
        return (y2 * 100 + m2) - (y1 * 100 + m1);
      });
      selMonth.innerHTML = '<option value="ALL">Tất cả Tháng</option>' +
        sortedMonths.map(mk => `<option value="${mk}">Tháng ${mk}</option>`).join('');
      selMonth.value = sortedMonths.includes(prevM) ? prevM : 'ALL';
    }

    const badgeBtn = document.getElementById('badgeTongDonXinPhep');
    if (badgeBtn) {
      badgeBtn.innerText = window._allOffRequestsCache.length;
      badgeBtn.style.display = window._allOffRequestsCache.length > 0 ? 'inline-block' : 'none';
    }

    window.renderBangTongHopDonXinPhep();
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="12" class="text-center py-4 text-danger">❌ Lỗi tải tổng hợp đơn: ${escapeHtmlOffTip(err.message)}</td></tr>`;
  }
};

window.clickKpiTongHopDon = function(statusVal, loaiVal) {
  const sEl = document.getElementById('selThStatus');
  const lEl = document.getElementById('selThLoai');
  if (sEl) sEl.value = statusVal;
  if (lEl) lEl.value = loaiVal;
  window.apDungBoLocTongHopDon();
};

window.xoaBoLocTongHopDon = function() {
  if (document.getElementById('selThStatus')) document.getElementById('selThStatus').value = 'ALL';
  if (document.getElementById('selThLoai')) document.getElementById('selThLoai').value = 'ALL';
  if (document.getElementById('selThCa')) document.getElementById('selThCa').value = 'ALL';
  if (document.getElementById('selThQuan')) document.getElementById('selThQuan').value = 'ALL';
  if (document.getElementById('selThMonth')) document.getElementById('selThMonth').value = 'ALL';
  if (document.getElementById('txtThSearch')) document.getElementById('txtThSearch').value = '';
  if (document.getElementById('txtThSearchMobile')) document.getElementById('txtThSearchMobile').value = '';
  window.apDungBoLocTongHopDon();
};

window.apDungBoLocTongHopDon = function() {
  window._tongHopOffFilterState = {
    status: document.getElementById('selThStatus')?.value || 'ALL',
    loai: document.getElementById('selThLoai')?.value || 'ALL',
    ca: document.getElementById('selThCa')?.value || 'ALL',
    quan: document.getElementById('selThQuan')?.value || 'ALL',
    month: document.getElementById('selThMonth')?.value || 'ALL',
    kw: (document.getElementById('txtThSearch')?.value || '').trim().toLowerCase()
  };
  window.renderBangTongHopDonXinPhep();
};

window.xemAnhTongHopOffTheoRow = function(rowIndex) {
  const src = window._tongHopOffImgMap && window._tongHopOffImgMap[rowIndex];
  if (!src) return kv2Notify('Đơn này không có ảnh minh chứng!', 'info');
  if (typeof window.xemAnhMinhChung === 'function') {
    window.xemAnhMinhChung(src);
  } else {
    const w = window.open('');
    if (w) w.document.write(`<body style="margin:0;background:#111;display:flex;justify-content:center;align-items:center;min-height:100vh;"><img src="${src}" style="max-width:96vw;max-height:96vh;object-fit:contain;"></body>`);
  }
};

window.xuLyDonTrongTongHop = async function(rowIndex, newStatus) {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  if (newStatus === 'Từ chối') {
    window.moModalNhapLyDoTuChoiOff(rowIndex, 'TONG_HOP');
    return;
  }
  if (newStatus === 'Yêu cầu bổ sung') {
    window.moModalYeuCauBoSungOff(rowIndex, 'TONG_HOP');
    return;
  }
  const okTh = await kv2AskConfirm({
    title: 'Xác nhận duyệt đơn OFF',
    message: 'Xác nhận [DUYỆT] đơn này?\n(Đơn trong tuần hiện tại sẽ tự động điền OFF đột xuất lên TỔNG QUAN RD, Ops 1-2 & LƯU ĐIỀN OFF)',
    confirmText: 'Duyệt đơn',
    tone: 'success'
  });
  if (!okTh) return;
  try {
    const nguoiDuyet = typeof layTenNguoiThaoTac === 'function' ? layTenNguoiThaoTac() : '';
    const thObj = (window._allOffRequestsCache || []).find(r => Number(r.rowIndex) === Number(rowIndex));
    const res = await fetch(`${API_BASE}/xin-off/update-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rowIndex, requestId: thObj?.requestId || '', newStatus: 'Đã duyệt', nguoiDuyet })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      window.dongBoSauKhiXuLyDonOffClient({
        rowIndex: data.rowIndex || rowIndex,
        requestId: data.requestId || thObj?.requestId || '',
        newStatus: 'Đã duyệt',
        nguoiDuyet: data.nguoiDuyet || nguoiDuyet
      });
      kv2Notify('✅ ' + (data.message || 'Đã duyệt đơn!'), 'success');
      await window.moModalTongHopDonXinPhep(true);
      if (document.getElementById('modalDuyetOff')?.classList.contains('show')) moBangDuyetOff(window._duyetOffTriageFilter || 'ALL', true);
      if (document.getElementById('modalLogDuyetPhep')?.classList.contains('show') && typeof window.moModalLogDuyetPhep === 'function') {
        await window.moModalLogDuyetPhep(true);
      }
      if (typeof loadRiderData === 'function') loadRiderData(true);
      if (typeof window.dongBoThongBaoDonChoDuyet === 'function') window.dongBoThongBaoDonChoDuyet(null, true);
    } else {
      kv2Notify('❌ Lỗi: ' + (data.message || 'Không thể duyệt đơn!'), 'danger');
    }
  } catch (e) {
    kv2Notify('❌ Lỗi kết nối máy chủ!', 'danger');
  }
};

window.renderBangTongHopDonXinPhep = function() {
  const tbody = document.getElementById('tbodyTongHopDonXinPhep');
  const footer = document.getElementById('footerTongHopDonXinPhep');
  if (!tbody) return;

  const all = window._allOffRequestsCache || [];
  const f = window._tongHopOffFilterState || { status: 'ALL', loai: 'ALL', ca: 'ALL', quan: 'ALL', month: 'ALL', kw: '' };

  // Tính KPI theo bộ lọc nền (Ca, Quận, Tháng, Từ khóa) để KPI luôn khớp ngữ cảnh
  const baseScoped = all.filter(it => {
    if (f.ca !== 'ALL' && !(it.caStr || '').includes(f.ca)) return false;
    if (f.quan !== 'ALL') {
      if (f.quan === 'BK') { if (!it.isBK) return false; }
      else if (!(it.quanDeliStr || '').toLowerCase().includes(f.quan.toLowerCase())) return false;
    }
    if (f.month !== 'ALL' && it.monthKey !== f.month) return false;
    if (f.kw) {
      const hay = `${it.riderId} ${it.riderName} ${it.ngayNghi} ${it.lyDo} ${it.lyDoTuChoi || ''} ${it.nguoiDuyetClean || ''} ${it.yeuCauBoSungStr || ''} ${it.quanDeliStr} ${it.phuongDeliStr} ${it.hopLeHienThi}`.toLowerCase();
      if (!hay.includes(f.kw)) return false;
    }
    return true;
  });

  const cAll = baseScoped.length;
  const cCho = baseScoped.filter(x => x.statusKey === 'CHO').length;
  const cBoSung = baseScoped.filter(x => x.statusKey === 'BO_SUNG').length;
  const cDuyet = baseScoped.filter(x => x.statusKey === 'DUYET').length;
  const cTuChoi = baseScoped.filter(x => x.statusKey === 'TU_CHOI').length;
  const cDx = baseScoped.filter(x => x.isDotXuat).length;

  if (document.getElementById('cntThAll')) document.getElementById('cntThAll').innerText = cAll;
  if (document.getElementById('cntThCho')) document.getElementById('cntThCho').innerText = cCho;
  if (document.getElementById('cntThBoSung')) document.getElementById('cntThBoSung').innerText = cBoSung;
  if (document.getElementById('cntThDuyet')) document.getElementById('cntThDuyet').innerText = cDuyet;
  if (document.getElementById('cntThTuChoi')) document.getElementById('cntThTuChoi').innerText = cTuChoi;
  if (document.getElementById('cntThDotXuat')) document.getElementById('cntThDotXuat').innerText = cDx;

  const filtered = baseScoped.filter(it => {
    if (f.status !== 'ALL' && it.statusKey !== f.status) return false;
    if (f.loai !== 'ALL') {
      if (f.loai === 'DOT_XUAT' && !it.isDotXuat) return false;
      else if (f.loai === 'OFF_PHEP' && !it.isOffPhep) return false;
      else if (f.loai === 'OFF_PICK' && !it.isOffPick) return false;
      else if (f.loai === 'OFF_DELI' && !it.isOffDeli) return false;
      else if (f.loai === 'FULL' && !it.isFull) return false;
      else if (f.loai === 'OFF_THUONG' && (it.isDotXuat || it.isOffPhep || it.isOffPick || it.isOffDeli || it.isFull)) return false;
    }
    return true;
  });

  if (footer) {
    footer.innerText = `Hiển thị ${filtered.length} / ${all.length} đơn xin phép • Chờ duyệt: ${cCho} • Chờ bổ sung: ${cBoSung} • Đã duyệt: ${cDuyet} • Từ chối: ${cTuChoi} • OFF đột xuất: ${cDx}`;
  }

  const mobThWrap = document.getElementById('mobileCardsTongHopDonXinPhep');
  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="12" class="text-center py-5 text-muted">Không có đơn xin phép nào phù hợp bộ lọc hiện tại.</td></tr>';
    if (mobThWrap) mobThWrap.innerHTML = '<div class="bg-white rounded-3 border p-4 text-center text-muted small">Không có đơn xin phép nào phù hợp bộ lọc hiện tại.</div>';
    return;
  }

  let mobThHtml = '';
  tbody.innerHTML = filtered.map((it, idx) => {
    const caBadge = it.caStr.includes('1') ? 'badge-cot1' : (it.caStr.includes('2') ? 'badge-cot2' : 'bg-secondary');
    const caHtml = it.caStr !== '—' ? `<span class="badge ${caBadge}">${escapeHtmlOffTip(it.caStr)}</span>` : '<span class="text-muted">—</span>';
    const quanHtml = it.isBK
      ? `<span class="badge bg-success-subtle text-success border border-success-subtle fw-bold">${escapeHtmlOffTip(it.quanDeliStr)}</span>`
      : `<span class="fw-semibold text-primary">${escapeHtmlOffTip(it.quanDeliStr)}</span>`;
    const safeRdId = String(it.riderId || '').replace(/'/g, "\\'");
    const safeNgay = String(it.ngayNghi || '').replace(/'/g, "\\'");
    const ngayHienThi = dinhDangChuoiNgayNghiKemThu(it.ngayNghi, it.timestamp);

    const fteLineDesktop = it.nguoiDuyetClean
      ? `<div class="text-muted mt-1" style="font-size:10.5px; line-height:1.2;"><i class="bi bi-person-fill me-1"></i><b class="text-dark">${escapeHtmlOffTip(it.nguoiDuyetClean)}</b>${it.thoiGianXuLyStr ? `<div class="font-monospace" style="font-size:9.5px;">${escapeHtmlOffTip(it.thoiGianXuLyStr)}</div>` : ''}</div>`
      : '';
    const fteLineMob = it.nguoiDuyetClean
      ? `<div class="small text-muted mt-1" style="font-size:11px;"><i class="bi bi-person-check-fill text-primary me-1"></i>${it.statusKey === 'DUYET' ? 'Duyệt bởi' : (it.statusKey === 'TU_CHOI' ? 'Từ chối bởi' : 'Yêu cầu bởi')}: <b class="text-dark">${escapeHtmlOffTip(it.nguoiDuyetClean)}</b>${it.thoiGianXuLyStr ? ` <span class="font-monospace" style="font-size:10px;">(${escapeHtmlOffTip(it.thoiGianXuLyStr)})</span>` : ''}</div>`
      : '';

    let statusCellHtml = '';
    let mobActionHtml = '';
    if (it.statusKey === 'CHO' || it.statusKey === 'BO_SUNG') {
      const isBoSung = it.statusKey === 'BO_SUNG';
      statusCellHtml = `
        <span class="badge ${isBoSung ? 'bg-warning text-dark border border-dark' : 'bg-warning text-dark border border-danger'} mb-1">${isBoSung ? '📝 Chờ bổ sung' : '⏳ Chờ duyệt'}</span>
        ${it.isSupplemented ? '<div><span class="badge bg-success-subtle text-success border border-success mb-1" style="font-size:9.5px;">✓ Đã bổ sung TT</span></div>' : ''}
        ${isBoSung ? fteLineDesktop : ''}
        ${isBoSung && it.yeuCauBoSungStr ? `<div class="text-dark text-start mt-1 mb-1 px-1 rounded bg-warning-subtle border border-warning" style="font-size:10.5px; line-height:1.25;">${escapeHtmlOffTip(it.yeuCauBoSungStr)}</div>` : ''}
        <div class="d-flex justify-content-center gap-1 mt-1">
          <button type="button" class="btn btn-xs btn-outline-info text-dark py-0 px-1 fw-bold" style="font-size:10.5px;" onclick="window.moPreviewTuanCuaDon('${safeRdId}', '${safeNgay}')" title="Xem Preview nhóm"><i class="bi bi-calendar2-week"></i></button>
          <button type="button" class="btn btn-xs btn-success py-0 px-2 fw-bold" onclick="window.xuLyDonTrongTongHop(${it.rowIndex}, 'Đã duyệt')" title="Duyệt đơn"><i class="bi bi-check-lg"></i></button>
          <button type="button" class="btn btn-xs btn-warning text-dark py-0 px-2 fw-bold" onclick="window.xuLyDonTrongTongHop(${it.rowIndex}, 'Yêu cầu bổ sung')" title="Yêu cầu bổ sung thêm thông tin"><i class="bi bi-chat-dots-fill"></i></button>
          <button type="button" class="btn btn-xs btn-danger py-0 px-2 fw-bold" onclick="window.xuLyDonTrongTongHop(${it.rowIndex}, 'Từ chối')" title="Từ chối đơn"><i class="bi bi-x-lg"></i></button>
        </div>`;
      mobActionHtml = `
        ${isBoSung ? fteLineMob : ''}
        ${isBoSung && it.yeuCauBoSungStr ? `<div class="mt-1 p-1 px-2 rounded bg-warning-subtle border border-warning text-dark small" style="font-size:11px;"><b>📝 Yêu cầu bổ sung:</b> ${escapeHtmlOffTip(it.yeuCauBoSungStr)}</div>` : ''}
        ${it.isSupplemented && it.yeuCauBoSungStr ? `<div class="mt-1 p-1 px-2 rounded bg-success-subtle border border-success-subtle text-success small" style="font-size:11px;"><b>✓ Rider đã bổ sung:</b> ${escapeHtmlOffTip(it.yeuCauBoSungStr)}</div>` : ''}
        <div class="d-flex flex-wrap gap-1 mt-2 pt-2 border-top">
          <button type="button" class="btn btn-sm btn-outline-primary bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.moPreviewTuanCuaDon('${safeRdId}', '${safeNgay}')"><i class="bi bi-calendar2-week me-1"></i>Preview</button>
          ${it.hinhAnh ? `<button type="button" class="btn btn-sm btn-outline-info text-dark bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xemAnhTongHopOffTheoRow(${it.rowIndex})"><i class="bi bi-image me-1"></i>Ảnh</button>` : ''}
        </div>
        <div class="d-flex gap-1 mt-2">
          <button type="button" class="btn btn-sm btn-success fw-bold py-1 px-2 flex-fill" style="font-size:11.5px;" onclick="window.xuLyDonTrongTongHop(${it.rowIndex}, 'Đã duyệt')"><i class="bi bi-check-lg me-1"></i>Duyệt</button>
          <button type="button" class="btn btn-sm btn-warning text-dark fw-bold py-1 px-2 flex-fill" style="font-size:11.5px;" onclick="window.xuLyDonTrongTongHop(${it.rowIndex}, 'Yêu cầu bổ sung')"><i class="bi bi-chat-dots-fill me-1"></i>Bổ sung</button>
          <button type="button" class="btn btn-sm btn-danger fw-bold py-1 px-2 flex-fill" style="font-size:11.5px;" onclick="window.xuLyDonTrongTongHop(${it.rowIndex}, 'Từ chối')"><i class="bi bi-x-lg me-1"></i>Từ chối</button>
        </div>`;
    } else if (it.statusKey === 'DUYET') {
      statusCellHtml = `<span class="badge bg-success px-2 py-1"><i class="bi bi-check-circle-fill me-1"></i>Đã duyệt</span>${fteLineDesktop}`;
      mobActionHtml = `
        ${fteLineMob}
        ${it.hinhAnh ? `<div class="mt-2 pt-1 border-top d-flex justify-content-end"><button type="button" class="btn btn-xs btn-outline-primary py-0 px-2 fw-bold" style="font-size:11px;" onclick="window.xemAnhTongHopOffTheoRow(${it.rowIndex})"><i class="bi bi-image me-1"></i>Xem ảnh minh chứng</button></div>` : ''}`;
    } else {
      statusCellHtml = `
        <span class="badge bg-danger px-2 py-1"><i class="bi bi-x-circle-fill me-1"></i>Từ chối</span>
        ${fteLineDesktop}
        ${it.lyDoTuChoi ? `<div class="text-danger text-start mt-1 px-1 rounded bg-danger-subtle" style="font-size:10.5px; line-height:1.25;">${escapeHtmlOffTip(it.lyDoTuChoi)}</div>` : ''}`;
      mobActionHtml = `
        ${fteLineMob}
        ${it.lyDoTuChoi ? `<div class="mt-1 p-1 px-2 rounded bg-danger-subtle text-danger small" style="font-size:11px;"><b>Lý do từ chối:</b> ${escapeHtmlOffTip(it.lyDoTuChoi)}</div>` : ''}
        ${it.hinhAnh ? `<div class="mt-1 d-flex justify-content-end"><button type="button" class="btn btn-xs btn-outline-primary py-0 px-2 fw-bold" style="font-size:11px;" onclick="window.xemAnhTongHopOffTheoRow(${it.rowIndex})"><i class="bi bi-image me-1"></i>Xem ảnh</button></div>` : ''}`;
    }

    const imgHtml = it.hinhAnh
      ? `<button type="button" class="btn btn-xs btn-primary py-0 px-2 fw-bold" onclick="window.xemAnhTongHopOffTheoRow(${it.rowIndex})">Xem</button>`
      : '<span class="text-muted small">—</span>';

    if (idx < 100) {
      const mobStatusBadge = it.statusKey === 'CHO'
        ? '<span class="badge bg-warning text-dark">⏳ Chờ duyệt</span>'
        : (it.statusKey === 'BO_SUNG'
            ? '<span class="badge bg-info text-dark border border-primary">📝 Chờ bổ sung</span>'
            : (it.statusKey === 'DUYET' ? '<span class="badge bg-success">✅ Đã duyệt</span>' : '<span class="badge bg-danger">❌ Từ chối</span>'));
      const mobCardBorder = it.statusKey === 'BO_SUNG'
        ? 'border-warning border-2'
        : (it.statusKey === 'CHO' ? 'border-warning' : 'border-secondary-subtle');
      mobThHtml += `
        <div class="rounded-3 border ${mobCardBorder} bg-white shadow-sm p-2">
          <div class="d-flex justify-content-between align-items-start gap-2">
            <div style="min-width:0;">
              <div class="fw-bold text-dark" style="font-size:0.88rem;">${escapeHtmlOffTip(it.riderName)}</div>
              <div class="small text-muted" style="font-size:11px;">
                <span class="font-monospace fw-bold text-primary">${escapeHtmlOffTip(it.riderId)}</span> • ${caHtml} • ${quanHtml}${it.phuongDeliStr && it.phuongDeliStr !== '—' ? ` (P.${escapeHtmlOffTip(it.phuongDeliStr)})` : ''}
              </div>
            </div>
            <div class="text-end flex-shrink-0">
              ${mobStatusBadge}
              <div class="text-muted font-monospace mt-1" style="font-size:10px;">${escapeHtmlOffTip(it.timestamp)}</div>
            </div>
          </div>
          <div class="mt-2 p-2 rounded bg-light border d-flex flex-wrap justify-content-between align-items-center gap-1">
            <div><span class="fw-bold ${it.isFull ? 'text-success' : 'text-danger'}" style="font-size:12.5px;">${escapeHtmlOffTip(ngayHienThi)}</span> <span class="badge bg-primary ms-1" style="font-size:10px;">${escapeHtmlOffTip(it.tongNgay)}</span></div>
            <span class="badge ${it.loaiBadgeCls}" style="font-size:10px;">${escapeHtmlOffTip(it.loaiBadgeText)}</span>
          </div>
          <div class="mt-1 small text-dark" style="font-size:11.5px; line-height:1.35;"><span class="text-muted">Lý do:</span> ${escapeHtmlOffTip(it.lyDoClean || '—')}</div>
          ${mobActionHtml}
        </div>`;
    }

    const rowCls = it.statusKey === 'BO_SUNG' ? 'table-info' : (it.statusKey === 'CHO' ? 'table-warning' : (it.statusKey === 'TU_CHOI' ? 'table-light' : ''));
    return `
      <tr class="${rowCls}">
        <td class="text-muted small">${idx + 1}</td>
        <td class="small text-muted">${escapeHtmlOffTip(it.timestamp)}</td>
        <td class="fw-bold font-monospace text-primary">${escapeHtmlOffTip(it.riderId)}</td>
        <td class="text-start fw-bold text-dark">${escapeHtmlOffTip(it.riderName)}</td>
        <td>${caHtml}</td>
        <td class="text-start small">${quanHtml}<div class="text-secondary" style="font-size:11px;">P.${escapeHtmlOffTip(it.phuongDeliStr)}</div></td>
        <td class="fw-bold ${it.isFull ? 'text-success' : 'text-danger'}">${escapeHtmlOffTip(ngayHienThi)}</td>
        <td class="fw-bold text-primary">${escapeHtmlOffTip(it.tongNgay)}</td>
        <td>
          <span class="badge ${it.loaiBadgeCls}">${escapeHtmlOffTip(it.loaiBadgeText)}</span>
          <div class="text-muted mt-1" style="font-size:10px;">${escapeHtmlOffTip(it.hopLeHienThi)}</div>
        </td>
        <td class="text-start small">${escapeHtmlOffTip(it.lyDoClean || '—')}${it.isSupplemented && it.yeuCauBoSungStr ? `<div class="mt-1 px-1 rounded bg-success-subtle text-success" style="font-size:10.5px;">${escapeHtmlOffTip(it.yeuCauBoSungStr)}</div>` : ''}</td>
        <td>${statusCellHtml}</td>
        <td>${imgHtml}</td>
      </tr>`;
  }).join('');
  if (mobThWrap) {
    if (filtered.length > 100) {
      mobThHtml += `<div class="text-center small text-muted py-2">Đang hiển thị 100 đơn mới nhất (dùng bộ lọc hoặc ô tìm kiếm để lọc nhanh thêm).</div>`;
    }
    mobThWrap.innerHTML = mobThHtml;
  }
};

// =======================================================================
// ======= MODULE LOG DUYỆT PHÉP FTE (CHỈ GHI TÊN FTE, KHÔNG VAI TRÒ) ====
// =======================================================================

window._logDuyetPhepCache = [];
window._logDuyetPhepFilter = { action: 'ALL', fte: 'ALL', kw: '' };

function damBaoModalLogDuyetPhep() {
  let modalEl = document.getElementById('modalLogDuyetPhep');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalLogDuyetPhep" tabindex="-1" aria-hidden="true" style="z-index: 1085; background: rgba(15,23,42,0.5);">
        <div class="modal-dialog modal-xl modal-fullscreen-md-down modal-dialog-centered modal-dialog-scrollable" style="max-width: 95vw;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
            <div class="modal-header bg-dark text-white py-2 px-3 d-flex align-items-center justify-content-between gap-2">
              <div style="min-width:0;">
                <h6 class="modal-title fw-bold mb-0 text-truncate" style="font-size: 0.92rem;">
                  <i class="bi bi-journal-check text-warning me-2"></i><span class="d-none d-md-inline">NHẬT KÝ (LOG) DUYỆT PHÉP KV2</span><span class="d-md-none">Log Duyệt Phép</span>
                </h6>
                <div class="small opacity-75 d-none d-md-block" style="font-size:11.5px;">
                  Ghi nhận đầy đủ tên FTE duyệt, từ chối, yêu cầu bổ sung &amp; phản hồi bổ sung của Rider (chỉ hiển thị tên, không ghi vai trò)
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <button type="button" class="kv2-help-btn" onclick="moModalHuongDanFTE('APPROVE')" title="Hướng dẫn đọc Nhật ký (Log) duyệt phép">?</button>
                <button type="button" class="btn-close btn-close-white m-0" onclick="window.dongModalLogDuyetPhep()"></button>
              </div>
            </div>
            <div class="px-2 px-md-3 py-2 bg-white border-bottom d-flex flex-wrap align-items-center gap-2">
              <div id="barChipLogDuyetPhep" class="d-flex flex-nowrap flex-md-wrap overflow-auto gap-1 w-100 w-md-auto pb-1 pb-md-0"></div>
              <div class="d-flex flex-wrap align-items-center gap-1 gap-md-2 ms-md-auto w-100 w-md-auto">
                <select id="selLogDuyetFte" class="form-select form-select-sm fw-semibold flex-fill flex-md-grow-0" style="min-width: 130px; max-width: 175px;" onchange="window.apDungBoLocLogDuyetPhep()">
                  <option value="ALL">Tất cả người duyệt</option>
                </select>
                <input type="text" id="txtLogDuyetSearch" class="form-control form-control-sm flex-fill flex-md-grow-0" style="min-width: 130px; max-width: 210px;" placeholder="🔍 Tìm FTE, RD..." oninput="window.apDungBoLocLogDuyetPhep()">
                <button type="button" class="btn btn-sm btn-outline-primary fw-bold flex-shrink-0" onclick="window.moModalLogDuyetPhep(true)" title="Tải lại">
                  <i class="bi bi-arrow-clockwise"></i><span class="d-none d-md-inline ms-1">Tải lại</span>
                </button>
              </div>
            </div>
            <div class="modal-body p-2 bg-light" style="max-height: 64vh; overflow-y: auto;">
              <div id="mobileCardsLogDuyetPhep" class="d-lg-none d-flex flex-column gap-2">
                <div class="bg-white rounded-3 border p-4 text-center text-muted small">Đang tải nhật ký duyệt phép...</div>
              </div>
              <div class="table-responsive bg-white rounded shadow-sm border d-none d-lg-block" style="max-height: 60vh;">
                <table class="table table-sm table-hover table-bordered align-middle text-center mb-0" style="font-size: 12.5px;">
                  <thead class="table-dark sticky-top">
                    <tr>
                      <th style="width: 40px;">#</th>
                      <th style="width: 135px;">Thời Gian</th>
                      <th style="width: 135px;">Hành Động</th>
                      <th class="text-start" style="min-width: 145px;">Người Thực Hiện</th>
                      <th style="width: 80px;">Mã RD</th>
                      <th class="text-start" style="min-width: 145px;">Rider</th>
                      <th style="width: 135px;">Ngày Nghỉ</th>
                      <th style="width: 95px;">Loại Đơn</th>
                      <th class="text-start" style="min-width: 200px;">Nội Dung / Ghi Chú</th>
                    </tr>
                  </thead>
                  <tbody id="tbodyLogDuyetPhep">
                    <tr><td colspan="9" class="text-center py-4 text-muted">Đang tải nhật ký duyệt phép...</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div class="modal-footer bg-white border-top py-2 px-3 d-flex justify-content-between align-items-center">
              <div class="small fw-semibold text-muted" id="footerLogDuyetPhep"></div>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" onclick="window.dongModalLogDuyetPhep()">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalLogDuyetPhep');
  }
  return modalEl;
}

window.dongModalLogDuyetPhep = function() {
  const modalEl = document.getElementById('modalLogDuyetPhep');
  if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
  if (document.getElementById('modalDuyetOff')?.classList.contains('show') ||
      document.getElementById('modalTongHopDonXinPhep')?.classList.contains('show')) {
    setTimeout(() => document.body.classList.add('modal-open'), 150);
  }
};

window.chonChipLogDuyetPhep = function(actionKey) {
  window._logDuyetPhepFilter.action = actionKey || 'ALL';
  window.renderBangLogDuyetPhep();
};

window.apDungBoLocLogDuyetPhep = function() {
  window._logDuyetPhepFilter.fte = document.getElementById('selLogDuyetFte')?.value || 'ALL';
  window._logDuyetPhepFilter.kw = (document.getElementById('txtLogDuyetSearch')?.value || '').trim().toLowerCase();
  window.renderBangLogDuyetPhep();
};

window.moModalLogDuyetPhep = async function(isRefreshOnly = false) {
  const modalEl = damBaoModalLogDuyetPhep();
  const tbody = document.getElementById('tbodyLogDuyetPhep');
  const mobWrap = document.getElementById('mobileCardsLogDuyetPhep');
  if (!isRefreshOnly) {
    const isOverOther = document.getElementById('modalDuyetOff')?.classList.contains('show') ||
      document.getElementById('modalTongHopDonXinPhep')?.classList.contains('show');
    bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: isOverOther ? false : true }).show();
  }
  if (tbody) tbody.innerHTML = '<tr><td colspan="9" class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải nhật ký duyệt phép...</td></tr>';
  if (mobWrap) mobWrap.innerHTML = '<div class="bg-white rounded-3 border p-4 text-center text-muted small"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải nhật ký duyệt phép...</div>';

  try {
    const res = await fetch(`${API_BASE}/xin-off/logs?force=1&_t=${Date.now()}`, { cache: 'no-store' });
    const data = await res.json();
    window._logDuyetPhepCache = (data && data.success && Array.isArray(data.data)) ? data.data : [];

    const selFte = document.getElementById('selLogDuyetFte');
    if (selFte) {
      const prevFte = selFte.value || 'ALL';
      const fteSet = new Set();
      window._logDuyetPhepCache.forEach(it => {
        const nm = window.chuanHoaTenFteChiTenClient(it.nguoiThucHien || '');
        if (nm) fteSet.add(nm);
      });
      const sortedFtes = [...fteSet].sort((a, b) => a.localeCompare(b, 'vi'));
      selFte.innerHTML = '<option value="ALL">Tất cả người thực hiện</option>' +
        sortedFtes.map(nm => `<option value="${escapeHtmlOffTip(nm)}">${escapeHtmlOffTip(nm)}</option>`).join('');
      selFte.value = sortedFtes.includes(prevFte) ? prevFte : 'ALL';
    }
    window.renderBangLogDuyetPhep();
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="text-center py-4 text-danger">❌ Lỗi tải log duyệt phép: ${escapeHtmlOffTip(err.message)}</td></tr>`;
  }
};

window.renderBangLogDuyetPhep = function() {
  const tbody = document.getElementById('tbodyLogDuyetPhep');
  const mobWrap = document.getElementById('mobileCardsLogDuyetPhep');
  const footer = document.getElementById('footerLogDuyetPhep');
  const chipBar = document.getElementById('barChipLogDuyetPhep');
  if (!tbody) return;

  const all = window._logDuyetPhepCache || [];
  const f = window._logDuyetPhepFilter || { action: 'ALL', fte: 'ALL', kw: '' };

  const getActKey = (it) => {
    const h = String(it.hanhDong || '').toLowerCase();
    if (h.includes('rider đã bổ sung') || h.includes('đã bổ sung')) return 'RIDER_BO_SUNG';
    if (h.includes('bổ sung')) return 'BO_SUNG';
    if (h.includes('từ chối')) return 'TU_CHOI';
    return 'DUYET';
  };

  if (chipBar) {
    const act = f.action || 'ALL';
    const mk = (k, lbl, cnt, tone) => `
      <button type="button" class="kv2-chip ${tone} ${act === k ? 'is-active' : ''}" onclick="window.chonChipLogDuyetPhep('${k}')">
        ${lbl} <span class="badge ${act === k ? 'bg-light text-dark' : 'bg-secondary'} ms-1">${cnt}</span>
      </button>`;
    chipBar.innerHTML = [
      mk('ALL', 'Tất cả', all.length, ''),
      mk('DUYET', '✅ Đã duyệt', all.filter(x => getActKey(x) === 'DUYET').length, 'chip-green'),
      mk('TU_CHOI', '❌ Từ chối', all.filter(x => getActKey(x) === 'TU_CHOI').length, 'chip-red'),
      mk('BO_SUNG', '📝 YC bổ sung', all.filter(x => getActKey(x) === 'BO_SUNG').length, 'chip-amber'),
      mk('RIDER_BO_SUNG', '🔄 Rider bổ sung', all.filter(x => getActKey(x) === 'RIDER_BO_SUNG').length, 'chip-blue')
    ].join('');
  }

  const filtered = all.filter(it => {
    const k = getActKey(it);
    if (f.action !== 'ALL' && k !== f.action) return false;
    const cleanActor = window.chuanHoaTenFteChiTenClient(it.nguoiThucHien || '');
    if (f.fte !== 'ALL' && cleanActor !== f.fte) return false;
    if (f.kw) {
      const hay = `${it.thoiGian} ${it.riderId} ${it.riderName} ${it.ngayNghi} ${it.hanhDong} ${cleanActor} ${it.noiDung} ${it.loaiDon}`.toLowerCase();
      if (!hay.includes(f.kw)) return false;
    }
    return true;
  });

  if (footer) footer.innerText = `Hiển thị ${filtered.length} / ${all.length} dòng nhật ký duyệt phép`;

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="text-center py-4 text-muted">Chưa có bản ghi nhật ký duyệt phép nào phù hợp.</td></tr>';
    if (mobWrap) mobWrap.innerHTML = '<div class="bg-white rounded-3 border p-4 text-center text-muted small">Chưa có bản ghi nhật ký duyệt phép nào phù hợp.</div>';
    return;
  }

  let mobHtml = '';
  tbody.innerHTML = filtered.slice(0, 300).map((it, idx) => {
    const k = getActKey(it);
    const badgeCls = k === 'DUYET'
      ? 'bg-success'
      : (k === 'TU_CHOI' ? 'bg-danger' : (k === 'BO_SUNG' ? 'bg-warning text-dark' : 'bg-primary'));
    const cleanActor = window.chuanHoaTenFteChiTenClient(it.nguoiThucHien || '') || '—';
    const ngayHienThi = dinhDangChuoiNgayNghiKemThu(it.ngayNghi, it.thoiGian);

    if (idx < 100) {
      mobHtml += `
        <div class="rounded-3 border bg-white shadow-sm p-2">
          <div class="d-flex justify-content-between align-items-center gap-2">
            <span class="badge ${badgeCls}" style="font-size:11px;">${escapeHtmlOffTip(it.hanhDong || '—')}</span>
            <span class="text-muted font-monospace" style="font-size:10.5px;">${escapeHtmlOffTip(it.thoiGian)}</span>
          </div>
          <div class="mt-1 small">
            <span class="text-muted">Người thực hiện:</span> <b class="text-dark">${escapeHtmlOffTip(cleanActor)}</b>
          </div>
          <div class="mt-1 small">
            <span class="text-muted">Rider:</span> <b class="text-primary">${escapeHtmlOffTip(it.riderName)}</b> <span class="font-monospace text-muted">(${escapeHtmlOffTip(it.riderId)})</span>
            • <b class="text-danger">${escapeHtmlOffTip(ngayHienThi)}</b>
            <span class="badge bg-light text-dark border ms-1" style="font-size:9.5px;">${escapeHtmlOffTip(it.loaiDon || 'OFF')}</span>
          </div>
          ${it.noiDung && it.noiDung !== '—' ? `<div class="mt-1 p-1 px-2 rounded bg-light border small text-dark" style="font-size:11px;">${escapeHtmlOffTip(it.noiDung)}</div>` : ''}
        </div>`;
    }

    return `
      <tr>
        <td class="text-muted small">${idx + 1}</td>
        <td class="small font-monospace text-muted">${escapeHtmlOffTip(it.thoiGian)}</td>
        <td><span class="badge ${badgeCls}">${escapeHtmlOffTip(it.hanhDong || '—')}</span></td>
        <td class="text-start fw-bold text-dark">${escapeHtmlOffTip(cleanActor)}</td>
        <td class="font-monospace fw-bold text-primary">${escapeHtmlOffTip(it.riderId)}</td>
        <td class="text-start fw-semibold text-dark">${escapeHtmlOffTip(it.riderName)}</td>
        <td class="fw-bold text-danger">${escapeHtmlOffTip(ngayHienThi)}</td>
        <td><span class="badge bg-secondary">${escapeHtmlOffTip(it.loaiDon || 'OFF')}</span></td>
        <td class="text-start small">${escapeHtmlOffTip(it.noiDung || '—')}</td>
      </tr>`;
  }).join('');

  if (mobWrap) mobWrap.innerHTML = mobHtml;
};
