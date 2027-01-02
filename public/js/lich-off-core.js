// ================= LICH-OFF CORE (SHARED + RIDER) — TÁCH TỪ LICH-OFF.JS =================
// ================= MODULE LỊCH OFF & BẢNG ĐĂNG KÝ =================
if (typeof API_BASE === 'undefined') {
  window.API_BASE = '/api';
}

function kv2Notify(msg, type = 'auto', durationMs = 0) {
  if (typeof window.kv2Toast === 'function') window.kv2Toast(msg, type, durationMs);
  else alert(msg);
}

async function kv2AskConfirm(optsOrMsg) {
  if (typeof window.kv2Confirm === 'function') return await window.kv2Confirm(optsOrMsg);
  const msg = typeof optsOrMsg === 'string' ? optsOrMsg : (optsOrMsg?.message || 'Xác nhận thao tác?');
  return window.confirm(msg);
}

// CÁC BIẾN TOÀN CỤC CHO BẢNG ĐIỀN OFF MỚI
let sessionDraftMap = {};
let cachedPayloadNewOff = null;
const backupOptions = ['Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'BÌNH THẠNH'];
window.activeBkGroupFilter = { COT1: 'ALL', COT2: 'ALL' };
window.activeLeftQuanFilter = { COT1: 'ALL', COT2: 'ALL' };

function chuanHoaQuanFilterBk(rawQuan) {
  const q = (rawQuan || '').toLowerCase().trim();
  if (q.includes('quận 2') || q === 'q2') return 'Quận 2';
  if (q.includes('quận 4') || q === 'q4') return 'Quận 4';
  if (q.includes('quận 7') || q === 'q7') return 'Quận 7';
  if (q.includes('quận 9') || q === 'q9') return 'Quận 9';
  if (q.includes('bình thạnh') || q === 'bt') return 'Bình Thạnh';
  return 'Khác';
}

function laRiderBackupChung(rd) {
  return (rd?.quanDeli || '').toUpperCase().includes('BK');
}

function laRiderBackupBinhThanh(rd) {
  const q = (rd?.quanDeli || '').toLowerCase();
  const p = (rd?.phuongDeli || '').toUpperCase();
  const z = (rd?.zoneDeli || rd?.nhom || '').toUpperCase();
  return q.includes('bình thạnh') && (Boolean(rd?.isBackup) || p.includes('BACKUP') || z.includes('BACKUP'));
}

function laRiderBackupBatKy(rd) {
  const p = (rd?.phuongDeli || '').toUpperCase();
  const z = (rd?.zoneDeli || rd?.nhom || '').toUpperCase();
  return Boolean(rd?.isBackup) || laRiderBackupChung(rd) || p.includes('BACKUP') || z.includes('BACKUP');
}

function layNhomBackupRider(rd) {
  const noteClean = (rd?.note || '').toString().trim().toUpperCase();
  const isQuanBK = laRiderBackupChung(rd);

  // Nếu BK có Quận Deli là BK -> đọc thêm cột NOTE để gom chung 1 loại BK (VD: BK SANG)
  if (isQuanBK) {
    if (noteClean) {
      return {
        key: `BK_NOTE_${noteClean}`,
        label: `BK ${noteClean}`,
        shortBadge: `BK ${noteClean}`,
        note: noteClean,
        isQuanBK: true
      };
    }
    return {
      key: 'BK_CHUNG',
      label: 'BK Chung',
      shortBadge: 'BK',
      note: '',
      isQuanBK: true
    };
  }

  // Nếu BK thuộc Quận cụ thể (Bình Thạnh, Quận 7...) -> giữ theo Quận Deli + kèm note nếu có
  const qChuan = chuanHoaQuanFilterBk(rd?.quanDeli || '');
  const qLabel = qChuan !== 'Khác' ? qChuan : ((rd?.quanDeli || 'Khác').trim());
  return {
    key: `BK_QUAN_${qLabel.toUpperCase()}`,
    label: `📍 BK ${qLabel}`,
    shortBadge: `BK ${qLabel}`,
    note: noteClean,
    isQuanBK: false
  };
}


// HÀM KIỂM TRA NGÀY ĐẶC BIỆT
function kiemTraNgayDacBiet(dateStr, thuStr) {
  const parts = (dateStr || '').split(/[-/]/);
  let dayOfMonth = 0, month = 0;
  if (parts.length >= 2) {
    if (parts[0].length === 4) {
      dayOfMonth = parseInt(parts[2], 10);
      month = parseInt(parts[1], 10);
    } else {
      dayOfMonth = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10);
    }
  }

  const isThu2 = (thuStr && (thuStr.includes('Thứ 2') || thuStr.includes('T2')));
  const isSalaryDay = [1, 15, 25].includes(dayOfMonth);
  const isDoubleDay = (dayOfMonth === month && dayOfMonth > 0);

  if (isDoubleDay) return { loai: 'double', label: '🔥 Siêu Sale (Ngày đôi)', bgClass: 'special-day-double', borderClass: 'border-danger' };
  if (isSalaryDay) return { loai: 'salary', label: '⚡ Mini Sale', bgClass: 'special-day-sal', borderClass: 'border-warning' };
  if (isThu2) return { loai: 'thu2', label: '⚠️ Thứ 2 (Hạn chế)', bgClass: 'special-day-thu2', borderClass: 'border-warning' };

  return null;
}

// HÀM CHUYỂN ĐỔI NGÀY SANG ISO (YYYY-MM-DD)
function parseDateToISO(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('/');
  if (parts.length >= 2) {
    let d = parts[0].padStart(2, '0');
    let m = parts[1].padStart(2, '0');
    let y = parts.length === 3 ? (parts[2].length === 2 ? '20' + parts[2] : parts[2]) : new Date().getFullYear();
    return `${y}-${m}-${d}`;
  }
  return dateStr;
}

// HÀM LẤY THỨ CỤ THỂ (Thứ 2 -> Chủ nhật) KẾ BÊN NGÀY (TỰ XỬ LÝ CHUYỂN NĂM 12 -> 01)
function layTenThuTuYMD(y, m, d) {
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime())) return '';
  const names = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  return names[dt.getDay()] || '';
}

function dinhDangNgayKemThuISO(isoStr) {
  if (!isoStr) return '';
  const parts = String(isoStr).trim().split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return isoStr;
  const [y, m, d] = parts;
  const dd = String(d).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const thu = layTenThuTuYMD(y, m, d);
  return thu ? `${dd}/${mm}/${y} (${thu})` : `${dd}/${mm}/${y}`;
}

function dinhDangChuoiNgayNghiKemThu(ngayNghiStr, refTimestamp = '') {
  const raw = String(ngayNghiStr || '').trim();
  if (!raw) return '';
  if (raw.toUpperCase().startsWith('FULL')) return raw;
  if (/(Thứ\s*[2-7]|Chủ\s*nhật)/i.test(raw)) return raw;

  const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  let refMonth = nowVN.getMonth() + 1;
  let refYear = nowVN.getFullYear();
  const mRef = String(refTimestamp || '').match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (mRef) {
    refMonth = parseInt(mRef[2], 10) || refMonth;
    refYear = parseInt(mRef[3], 10) || refYear;
  }

  return raw.replace(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/g, (match, dStr, mStr, yStr) => {
    const d = parseInt(dStr, 10);
    const m = parseInt(mStr, 10);
    if (!d || !m || m < 1 || m > 12 || d < 1 || d > 31) return match;
    let y;
    if (yStr) {
      y = yStr.length === 2 ? 2000 + parseInt(yStr, 10) : parseInt(yStr, 10);
    } else {
      y = refYear;
      if (m < refMonth - 6) y = refYear + 1;
      else if (m > refMonth + 6) y = refYear - 1;
    }
    const thu = layTenThuTuYMD(y, m, d);
    return thu ? `${match} (${thu})` : match;
  });
}


// 1. TẠO DROPDOWN CHỌN TUẦN VÀ NGÀY TỔNG QUAN (AUTO SET TODAY)
function taoDropdownTuanOff(dateHeaders) {
  const selectMain = document.getElementById('selectTuanOff');
  const selectNgay = document.getElementById('selectNgayTongQuanOff');
  
  if (!selectMain) return;
  selectMain.innerHTML = '';
  if (selectNgay) selectNgay.innerHTML = '';

  if (!dateHeaders || dateHeaders.length === 0) return;

  let startIdx = dateHeaders.findIndex(d => (d.thu || '').includes('Thứ 2') || (d.thu || '').includes('T2'));
  if (startIdx === -1) startIdx = 0;

  let today = new Date();
  let todayStr = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}`;
  let selectedWeekIdx = startIdx;
  let todayFullDateStr = '';

  let weekCount = 1;
  let optionsTuanHtml = '';
  for (let i = startIdx; i < dateHeaders.length; i += 7) {
    const start = dateHeaders[i];
    const end = dateHeaders[Math.min(i + 6, dateHeaders.length - 1)];
    
    const weekSlice = dateHeaders.slice(i, i + 7);
    const todayObj = weekSlice.find(d => d.date.includes(todayStr));
    if (todayObj) {
      selectedWeekIdx = i;
      todayFullDateStr = todayObj.date;
    }

    optionsTuanHtml += `<option value="${i}">Tuần ${weekCount}: ${start.date} (${start.thu || 'T2'}) ➔ ${end.date} (${end.thu || 'CN'})</option>`;
    weekCount++;
  }
  selectMain.innerHTML = optionsTuanHtml;
  selectMain.value = selectedWeekIdx;

  if (selectNgay) {
    let optionsNgayHtml = '';
    dateHeaders.forEach((dh) => {
      const dacBiet = kiemTraNgayDacBiet(dh.date, dh.thu);
      const icon = dacBiet ? (dacBiet.loai === 'double' ? '🔥 ' : (dacBiet.loai === 'salary' ? '⚡ ' : '⚠️ ')) : '';
      optionsNgayHtml += `<option value="${dh.date}" data-thu="${dh.thu || ''}">${icon}${dh.thu || ''} (${dh.date})</option>`;
    });
    selectNgay.innerHTML = optionsNgayHtml;
    selectNgay.value = todayFullDateStr || dateHeaders[0].date;
  }
}

function dongBoTuanOff(source) {
  if (source === 'main') {
    renderMaTranOff();
if (typeof window.capNhatBadgePreviewTuanSau === 'function') window.capNhatBadgePreviewTuanSau();
  }
}

let matrixCollapsed = false;
function toggleMatrixColumns() {
  matrixCollapsed = !matrixCollapsed;
  renderMaTranOff();
}

// ================= HÀM XEM TỔNG HỢP ĐIỀU PHỐI (CHIA 2 CỘT OFF VÀ BK) =================
function xemTongHopCa(ngay, caFilter, title) {
  if (!ngay || !ridersData) return;

  let listOff = ridersData.filter(rd => {
    const isBK = laRiderBackupBatKy(rd);
    if (isBK) return false; 
    const c = (rd.ca || '').toLowerCase();
    const sched = (rd.dailySchedule && rd.dailySchedule[ngay]) ? rd.dailySchedule[ngay].toLowerCase().trim() : '';
    const matchCa = caFilter === '' || c.includes(caFilter.toLowerCase());
    return matchCa && sched.includes('off');
  });

  let listBk = ridersData.filter(rd => {
    const isBK = laRiderBackupBatKy(rd);
    const c = (rd.ca || '').toLowerCase();
    const sched = (rd.dailySchedule && rd.dailySchedule[ngay]) ? rd.dailySchedule[ngay].toLowerCase().trim() : '';
    const matchCa = caFilter === '' || c.includes(caFilter.toLowerCase());
    return isBK && matchCa && !sched.includes('off');
  });

  let countQ2 = 0, countQ4 = 0, countQ7 = 0, countQ9 = 0, countBT = 0;
  listOff.forEach(rd => {
    const q = (rd.quanDeli || '').toLowerCase();
    if (q.includes('quận 2')) countQ2++;
    else if (q.includes('quận 4')) countQ4++;
    else if (q.includes('quận 7')) countQ7++;
    else if (q.includes('quận 9')) countQ9++;
    else if (q.includes('bình thạnh')) countBT++;
  });
  
  const titleEl = document.getElementById('titleModalTongHopCa');
  if (titleEl) {
    titleEl.innerHTML = `<i class="bi bi-layout-split me-1"></i>${title} (Q2: [${countQ2}] | Q4: [${countQ4}] | Q7: [${countQ7}] | Q9: [${countQ9}] | BT: [${countBT}])`;
  }
  
  document.getElementById('countOffCa').innerText = listOff.length;
  document.getElementById('countBkCa').innerText = listBk.length;

  const tbodyOff = document.getElementById('tbodyTongHopOff');
  if (listOff.length === 0) {
    tbodyOff.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-muted">Không có Rider nào OFF</td></tr>`;
  } else {
    let htmlOff = '';
    listOff.forEach((rd, idx) => {
      const deliDisplay = rd.quanDeli ? `${rd.quanDeli} (P.${rd.phuongDeli || '-'})` : '—';
      const ghiChu = (rd.dailySchedule && rd.dailySchedule[ngay]) ? rd.dailySchedule[ngay] : '';
      const caBadge = `<span class="badge ${rd.ca.includes('1')?'bg-primary':'bg-warning text-dark'} ms-2" style="font-size:10px;">${rd.ca}</span>`;
      htmlOff += `
        <tr>
          <td class="text-muted small">${idx + 1}</td>
          <td class="fw-bold font-monospace text-primary">${rd.id}</td>
          <td class="fw-bold text-start text-dark">${rd.name}${caBadge}</td>
          <td class="text-start text-secondary fw-semibold small">${deliDisplay}</td>
          <td class="text-start text-danger small">${ghiChu}</td>
        </tr>`;
    });
    tbodyOff.innerHTML = htmlOff;
  }

  const tbodyBk = document.getElementById('tbodyTongHopBk');
  if (listBk.length === 0) {
    tbodyBk.innerHTML = `<tr><td colspan="3" class="text-center py-4 text-muted">Không có Backup khả dụng</td></tr>`;
  } else {
    let htmlBk = '';
    listBk.forEach((rd, idx) => {
      const caBadge = `<span class="badge ${rd.ca.includes('1')?'bg-primary':'bg-warning text-dark'} ms-2" style="font-size:10px;">${rd.ca}</span>`;
      htmlBk += `
        <tr>
          <td class="text-muted small">${idx + 1}</td>
          <td class="fw-bold font-monospace text-success">${rd.id}</td>
          <td class="fw-bold text-start text-dark">${rd.name}${caBadge} <span class="badge bg-success ms-1">BK</span></td>
        </tr>`;
    });
    tbodyBk.innerHTML = htmlBk;
  }

  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalTongHopCa')).show();
}

// --- HÀM XỬ LÝ XIN OFF VÀ DUYỆT OFF ---
window.riderSelectedNextWeekDates = [];

function lay7NgayTuanSauChuan() {
  const now = new Date();
  const dow = now.getDay(); // 0 = CN, 1 = T2 ... 6 = T7
  const diffToThisMon = now.getDate() - dow + (dow === 0 ? -6 : 1);
  const nextMon = new Date(now.getFullYear(), now.getMonth(), diffToThisMon + 7);
  const thuNames = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
  const thuShorts = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  const arr = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(nextMon.getFullYear(), nextMon.getMonth(), nextMon.getDate() + i);
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    arr.push({
      iso: `${yyyy}-${mm}-${dd}`,
      dateStr: `${dd}/${mm}`,
      fullDateStr: `${dd}/${mm}/${yyyy}`,
      thu: thuNames[i],
      thuNgan: thuShorts[i]
    });
  }
  return arr;
}

window.toggleNgayTuanSauRider = function(isoDate) {
  const idx = window.riderSelectedNextWeekDates.indexOf(isoDate);
  if (idx > -1) {
    window.riderSelectedNextWeekDates.splice(idx, 1);
  } else {
    window.riderSelectedNextWeekDates.push(isoDate);
    window.riderSelectedNextWeekDates.sort();
  }
  window.renderThanhNgayTuanSauRider();
};

window.renderThanhNgayTuanSauRider = function() {
  const bar = document.getElementById('barNgayTuanSauRider');
  const lblPhamVi = document.getElementById('lblPhamViTuanSauRider');
  const badgeSoNgay = document.getElementById('badgeSoNgayTuanSauRider');
  if (!bar) return;

  const days = lay7NgayTuanSauChuan();
  if (lblPhamVi && days.length === 7) {
    lblPhamVi.innerText = `${days[0].dateStr} ➔ ${days[6].dateStr}`;
  }
  if (badgeSoNgay) {
    badgeSoNgay.innerText = `Đã chọn: ${window.riderSelectedNextWeekDates.length} ngày`;
  }

  // Kiểm tra ngày nào Rider đã có OFF sẵn trên Sheet
  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  const rdInfo = user && Array.isArray(ridersData)
    ? ridersData.find(r => String(r.id).trim() === String(user.id).trim())
    : null;

  bar.innerHTML = days.map(d => {
    const isPicked = window.riderSelectedNextWeekDates.includes(d.iso);
    const dacBiet = kiemTraNgayDacBiet(d.dateStr, d.thu);

    let alreadySheetOff = false;
    if (rdInfo && rdInfo.dailySchedule) {
      for (const k of Object.keys(rdInfo.dailySchedule)) {
        if (k.startsWith(d.dateStr) && String(rdInfo.dailySchedule[k] || '').toLowerCase().includes('off')) {
          alreadySheetOff = true;
          break;
        }
      }
    }

    let btnCls = 'btn-outline-secondary bg-white text-dark';
    let hint = `Chọn nghỉ ${d.thu} (${d.dateStr})`;
    if (isPicked) {
      btnCls = 'btn-danger text-white border-primary border-2 shadow-sm';
      hint = `Đã chọn nghỉ ${d.thu} (${d.dateStr}) — Bấm để bỏ`;
    } else if (alreadySheetOff) {
      btnCls = 'btn-danger text-white opacity-75';
      hint = `Ngày ${d.dateStr} đã có lịch OFF trên hệ thống`;
    } else if (dacBiet) {
      btnCls = 'btn-outline-warning text-dark bg-warning-subtle';
      hint = dacBiet.label;
    }

    const specDot = dacBiet
      ? `<span class="position-absolute top-0 end-0 translate-middle-y badge rounded-pill bg-warning text-dark" style="font-size:8px; padding:1px 3px;">!</span>`
      : '';

    return `
      <button type="button" class="btn ${btnCls} position-relative p-1 text-center flex-fill"
              style="font-size: 11px; min-width: 52px; line-height: 1.25;"
              title="${hint}"
              onclick="window.toggleNgayTuanSauRider('${d.iso}')">
        ${d.thuNgan}<br><span class="fw-bold">${d.dateStr}${isPicked ? ' *' : ''}</span>${specDot}
      </button>`;
  }).join('');
};

function moBangXinOff() {
  let user = window.currentUser;
  if (!user) { const saved = localStorage.getItem('KV2_LOGGED_USER'); if (saved) user = JSON.parse(saved); }
  if (!user || user.role !== 'RIDER') { alert("Chỉ Rider mới có thể sử dụng chức năng này!"); return; }

  const modalEl = document.getElementById('modalRiderXinOff');
  if (!modalEl) return;

  window.editingOffRowIndex = null;
  window.riderSelectedNextWeekDates = [];

  document.getElementById('nghi1Ngay').checked = true;
  if (typeof window.toggleKieuNghi === 'function') window.toggleKieuNghi();
  document.getElementById('txtNgayXinOff').value = '';
  document.getElementById('txtLyDoXinOff').value = '';
    const selLoai = document.getElementById('selLoaiNghiOffRider');
  if (selLoai) selLoai.value = 'OFF';
  document.getElementById('khungTaiAnhMinhChung').classList.add('d-none');
  document.getElementById('fileAnhMinhChung').value = '';
  if (typeof window.xuLyChonLoaiOffRider === 'function') window.xuLyChonLoaiOffRider(false);

  bootstrap.Modal.getOrCreateInstance(modalEl).show();

}

window.toggleKieuNghi = function() {
  const isNhieuNgay = document.getElementById('nghiNhieuNgay')?.checked;
  const isTuanSau = document.getElementById('nghiTuanSau')?.checked;
  const rowDonLe = document.getElementById('rowChonNgayDonLe');
  const colStart = document.getElementById('colNgayBatDau');
  const colEnd = document.getElementById('colNgayKetThuc');
  const lblStart = document.getElementById('lblNgayXinOff');
  const boxTong = document.getElementById('tongSoNgayNghiBox');
  const boxTuanSau = document.getElementById('khungChonTuanSauRider');
  const khungAnh = document.getElementById('khungTaiAnhMinhChung');

  if (isTuanSau) {
    if (rowDonLe) rowDonLe.classList.add('d-none');
    if (boxTong) boxTong.classList.add('d-none');
    if (khungAnh) khungAnh.classList.add('d-none');
    if (boxTuanSau) boxTuanSau.classList.remove('d-none');
    window.renderThanhNgayTuanSauRider();
    return;
  }

  if (rowDonLe) rowDonLe.classList.remove('d-none');
  if (boxTuanSau) boxTuanSau.classList.add('d-none');

  if (isNhieuNgay) {
    if (colStart) colStart.className = 'col-6';
    if (colEnd) colEnd.classList.remove('d-none');
    if (lblStart) lblStart.innerText = 'Từ ngày:';
    if (boxTong) boxTong.classList.remove('d-none');
  } else {
    if (colStart) colStart.className = 'col-12';
    if (colEnd) colEnd.classList.add('d-none');
    if (lblStart) lblStart.innerText = 'Ngày Xin OFF:';
    if (boxTong) boxTong.classList.add('d-none');
    const endInput = document.getElementById('txtNgayKetThuc');
    if (endInput) endInput.value = '';
  }
  kiemTraNgayXinOff();
};

window.xuLyChonLoaiOffRider = function(showAlert = false) {
  const sel = document.getElementById('selLoaiNghiOffRider');
  const isOffPhep = (sel?.value || '') === 'OFF PHÉP';
  const khungAnh = document.getElementById('khungTaiAnhMinhChung');
  const txtLyDo = document.getElementById('txtLyDoXinOff');

  if (sel) {
    let noteBox = document.getElementById('alertOffPhepRider');
    if (!noteBox) {
      noteBox = document.createElement('div');
      noteBox.id = 'alertOffPhepRider';
      noteBox.className = 'alert alert-success py-2 px-2 mt-2 mb-0 small fw-semibold d-none';
      noteBox.innerHTML = '✅ <b>OFF PHÉP (Phép năm — Đã ĐK App Rider):</b> Được gửi tự do <b>bất kỳ ngày nào</b> (kể cả tuần sau / tháng sau), <b>KHÔNG liên quan tới mở cổng đăng ký tuần</b>!<br><span class="text-danger">⚠️ Bắt buộc chụp ảnh màn hình App Rider đã đăng ký phép tải lên và ghi rõ lí do.</span>';
      sel.insertAdjacentElement('afterend', noteBox);
    }
    noteBox.classList.toggle('d-none', !isOffPhep);
  }

  if (khungAnh) {
    const lblAnh = khungAnh.querySelector('label');
    if (lblAnh) {
      if (!lblAnh.dataset.origHtml) lblAnh.dataset.origHtml = lblAnh.innerHTML;
      lblAnh.innerHTML = isOffPhep
        ? '<i class="bi bi-camera-fill me-1"></i>Ảnh chụp màn hình App đã đăng ký phép (BẮT BUỘC):'
        : lblAnh.dataset.origHtml;
    }
  }

  if (txtLyDo) {
    txtLyDo.classList.toggle('border-danger', isOffPhep);
    txtLyDo.placeholder = isOffPhep
      ? 'Ghi rõ lí do nghỉ phép năm (bắt buộc)...'
      : 'Nhập lý do xin nghỉ...';
  }

  kiemTraNgayXinOff();

  if (isOffPhep && showAlert) {
    if (typeof kv2Notify === 'function') {
      kv2Notify('✅ Đã chọn OFF PHÉP (Phép năm): Bạn có thể chọn bất kỳ ngày nào (không cần chờ mở cổng T5 → T7). Nhớ tải ảnh chụp App Rider đã đăng ký phép & ghi rõ lý do!', 'info', 5500);
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  const selLoai = document.getElementById('selLoaiNghiOffRider');
  if (selLoai) {
    selLoai.addEventListener('change', () => window.xuLyChonLoaiOffRider(true));
  }
});

function layNgayHomNayVNClient() {
  const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  nowVN.setHours(0, 0, 0, 0);
  return nowVN;
}

function layKhungTuanMonSunClient(refDateObj) {
  const d = new Date(refDateObj);
  d.setHours(0, 0, 0, 0);
  const dow = d.getDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMon);
  mon.setHours(0, 0, 0, 0);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  sun.setHours(23, 59, 59, 999);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    startMs: mon.getTime(),
    endMs: sun.getTime(),
    label: `${pad(mon.getDate())}/${pad(mon.getMonth() + 1)} → ${pad(sun.getDate())}/${pad(sun.getMonth() + 1)}`
  };
}

function kiemTraKhoangIsoGiaoTuanHienTaiClient(startIso, endIso) {
  if (!startIso) return false;
  const p1 = String(startIso).trim().split('-').map(Number);
  if (p1.length !== 3 || !p1[0] || !p1[1] || !p1[2]) return false;
  const sMs = new Date(p1[0], p1[1] - 1, p1[2]).getTime();
  let eMs = sMs;
  if (endIso) {
    const p2 = String(endIso).trim().split('-').map(Number);
    if (p2.length === 3 && p2[0] && p2[1] && p2[2]) {
      eMs = new Date(p2[0], p2[1] - 1, p2[2]).getTime();
    }
  }
  const wk = layKhungTuanMonSunClient(layNgayHomNayVNClient());
  return sMs <= wk.endMs && eMs >= wk.startMs;
}

function kiemTraDonTrongTuanGuiClient(ngayNghiStr, timestampStr) {
  const raw = String(ngayNghiStr || '').trim();
  if (!raw || raw.toUpperCase().startsWith('FULL')) return false;

  let refDt = layNgayHomNayVNClient();
  const mTs = String(timestampStr || '').match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (mTs) {
    const d = parseInt(mTs[1], 10);
    const mo = parseInt(mTs[2], 10);
    const y = mTs[3].length === 2 ? 2000 + parseInt(mTs[3], 10) : parseInt(mTs[3], 10);
    const parsed = new Date(y, mo - 1, d);
    if (!isNaN(parsed.getTime())) { parsed.setHours(0, 0, 0, 0); refDt = parsed; }
  }

  const wk = layKhungTuanMonSunClient(refDt);
  const ddmmList = typeof parseDDMMListFromRequestStr === 'function' ? parseDDMMListFromRequestStr(raw) : [];
  return ddmmList.some(ddmm => {
    const parts = ddmm.split('/').map(Number);
    if (parts.length < 2 || !parts[0] || !parts[1]) return false;
    let y = refDt.getFullYear();
    const refM = refDt.getMonth() + 1;
    if (parts[1] < refM - 6) y = refDt.getFullYear() + 1;
    else if (parts[1] > refM + 6) y = refDt.getFullYear() - 1;
    const ms = new Date(y, parts[1] - 1, parts[0]).getTime();
    return ms >= wk.startMs && ms <= wk.endMs;
  });
}

function layKhungTuanSauClient() {
  const today = layNgayHomNayVNClient();
  const currWk = layKhungTuanMonSunClient(today);
  const monCurr = new Date(currWk.startMs);
  const nextMon = new Date(monCurr.getFullYear(), monCurr.getMonth(), monCurr.getDate() + 7);
  nextMon.setHours(0, 0, 0, 0);
  const nextSun = new Date(nextMon.getFullYear(), nextMon.getMonth(), nextMon.getDate() + 6);
  nextSun.setHours(23, 59, 59, 999);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    startMs: nextMon.getTime(),
    endMs: nextSun.getTime(),
    currEndMs: currWk.endMs,
    label: `${pad(nextMon.getDate())}/${pad(nextMon.getMonth() + 1)} → ${pad(nextSun.getDate())}/${pad(nextSun.getMonth() + 1)}`
  };
}

function phanTichPhamViNgayTuanSauClient(startIso, endIso) {
  const nw = layKhungTuanSauClient();
  const res = {
    hasNextWeek: false,
    hasBeyondNextWeek: false,
    nextWeekPickedIsos: [],
    nextWeekLabel: nw.label
  };
  if (!startIso) return res;
  const p1 = String(startIso).trim().split('-').map(Number);
  if (p1.length !== 3 || !p1[0] || !p1[1] || !p1[2]) return res;
  const sDt = new Date(p1[0], p1[1] - 1, p1[2]);
  sDt.setHours(12, 0, 0, 0);
  let eDt = new Date(sDt.getTime());
  if (endIso) {
    const p2 = String(endIso).trim().split('-').map(Number);
    if (p2.length === 3 && p2[0] && p2[1] && p2[2]) {
      const parsedEnd = new Date(p2[0], p2[1] - 1, p2[2]);
      parsedEnd.setHours(12, 0, 0, 0);
      if (parsedEnd >= sDt) eDt = parsedEnd;
    }
  }
  const pad = (n) => String(n).padStart(2, '0');
  for (let dt = new Date(sDt), guard = 0; dt <= eDt && guard < 31; dt.setDate(dt.getDate() + 1), guard++) {
    const ms = dt.getTime();
    if (ms >= nw.startMs && ms <= nw.endMs) {
      res.hasNextWeek = true;
      res.nextWeekPickedIsos.push(`${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`);
    } else if (ms > nw.endMs) {
      res.hasBeyondNextWeek = true;
    }
  }
  return res;
}

function damBaoAlertCanhBaoTuanSauTrongFormOff() {
  let box = document.getElementById('alertCanhBaoTuanSauTrongFormOff');
  if (!box) {
    const anchor = document.getElementById('alertOffDotXuatTrongTuan');
    if (anchor) {
      box = document.createElement('div');
      box.id = 'alertCanhBaoTuanSauTrongFormOff';
      box.className = 'alert py-2 px-2 mb-2 small fw-semibold d-none';
      anchor.insertAdjacentElement('afterend', box);
    }
  }
  return box;
}

function kiemTraNgayXinOff() {
  const startDateVal = document.getElementById('txtNgayXinOff').value;
  const endDateVal = document.getElementById('txtNgayKetThuc').value;
  const isNhieuNgay = document.getElementById('nghiNhieuNgay').checked;
  const isOffPhep = (document.getElementById('selLoaiNghiOffRider')?.value || '') === 'OFF PHÉP';

  const khungAnh = document.getElementById('khungTaiAnhMinhChung');
  const lblAnh = khungAnh ? khungAnh.querySelector('label') : null;
  const fileAnh = document.getElementById('fileAnhMinhChung');
  const tongSoNgayEl = document.getElementById('tongSoNgayNghiVal');
  const alertTrongTuan = document.getElementById('alertOffDotXuatTrongTuan');
  const alertTuanSau = damBaoAlertCanhBaoTuanSauTrongFormOff();
  const btnGui = document.getElementById('btnGuiDonXinOff');

  let isUrgent = false;
  let isInCurrentWeek = false;
  let totalDays = 0;
  let blockReason = '';
  let isSundayAfterLock = false;

  if (btnGui) {
    btnGui.disabled = false;
    btnGui.innerHTML = '<i class="bi bi-send-fill me-1"></i> Gửi Đơn';
  }
  if (alertTuanSau) {
    alertTuanSau.className = 'alert py-2 px-2 mb-2 small fw-semibold d-none';
    alertTuanSau.innerHTML = '';
  }

  if (startDateVal) {
    const today = layNgayHomNayVNClient();
    const p1 = startDateVal.split('-').map(Number);
    const startDate = new Date(p1[0], p1[1] - 1, p1[2]);
    const diffDaysStart = Math.ceil((startDate - today) / (1000 * 60 * 60 * 24));
    isUrgent = diffDaysStart <= 0;
    isInCurrentWeek = kiemTraKhoangIsoGiaoTuanHienTaiClient(startDateVal, isNhieuNgay ? endDateVal : startDateVal);

    totalDays = 1;
    if (isNhieuNgay && endDateVal) {
      const p2 = endDateVal.split('-').map(Number);
      const endDate = new Date(p2[0], p2[1] - 1, p2[2]);
      if (endDate >= startDate) {
        totalDays = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)) + 1;
      } else {
        totalDays = 0;
      }
    }

    // KIỂM TRA NẾU RIDER CHỌN NGÀY RƠI VÀO TUẦN SAU / XA HƠN
    // RIÊNG "OFF PHÉP" (đã ĐK trên App Rider): KHÔNG liên quan cổng đăng ký tuần — gửi tự do bất kỳ ngày nào!
    const scope = phanTichPhamViNgayTuanSauClient(startDateVal, isNhieuNgay ? endDateVal : startDateVal);
    const portalSt = kiemTraTrongKhungMoTuanSauVN();

    if (isOffPhep) {
      if (scope.hasNextWeek || scope.hasBeyondNextWeek) {
        if (alertTuanSau) {
          alertTuanSau.className = 'alert alert-success border-success py-2 px-2 mb-2 small fw-semibold';
          alertTuanSau.innerHTML = `<i class="bi bi-check-circle-fill me-1"></i><b>Đơn OFF PHÉP (Phép năm) được mở tự do!</b> Không phụ thuộc lịch mở cổng đăng ký tuần — bạn cứ đính kèm ảnh chụp App Rider đã đăng ký phép và bấm <b>Gửi Đơn</b>.`;
        }
      }
      if (btnGui) {
        btnGui.disabled = false;
        btnGui.innerHTML = '<i class="bi bi-send-fill me-1"></i> Gửi Đơn OFF PHÉP';
      }
    } else if (scope.hasBeyondNextWeek) {
      blockReason = `⏳ Ngày bạn chọn vượt quá tuần sau (${scope.nextWeekLabel}). Bạn vui lòng đợi tới khung Thứ 5 → Thứ 7 trước tuần đó khi mở cổng đăng ký! (Nếu đã ĐK nghỉ trên App Rider, hãy chọn loại "OFF PHÉP" bên dưới để gửi ngay)`;
      if (alertTuanSau) {
        alertTuanSau.className = 'alert alert-danger border-danger py-2 px-2 mb-2 small fw-semibold';
        alertTuanSau.innerHTML = `<i class="bi bi-lock-fill me-1"></i><b>Chưa tới đợt mở cổng đăng ký!</b><br>Ngày bạn chọn vượt quá tuần sau (${scope.nextWeekLabel}). Bạn vui lòng đợi tới ngày mở cổng đăng ký.<br><span class="text-primary">💡 Nếu bạn đã đăng ký nghỉ trên <b>App Rider</b>, hãy chọn loại hình <b>OFF PHÉP (Phép năm)</b> bên dưới để gửi ngay!</span>`;
      }
      if (btnGui) {
        btnGui.disabled = true;
        btnGui.innerHTML = '<i class="bi bi-lock-fill me-1"></i> Đợi tới ngày mở cổng đăng ký';
      }
    } else if (scope.hasNextWeek) {
      if (portalSt.isOpen) {
        // Thứ 5 -> Thứ 7 (hoặc Sandbox đang mở cổng test): Cảnh báo + TỰ ĐỘNG CHUYỂN sang bảng Đăng ký lịch OFF tuần sau!
        const pickedNW = scope.nextWeekPickedIsos.slice();
        const modalOffEl = document.getElementById('modalRiderXinOff');
        const isModalVisible = Boolean(modalOffEl && modalOffEl.classList.contains('show'));
        if (isModalVisible && !window.editingOffRowIndex) {
          kv2Notify(`📅 Ngày bạn chọn thuộc TUẦN SAU (${scope.nextWeekLabel}) — Cổng đang MỞ (${portalSt.tenThu}). Tự động chuyển sang bảng Đăng ký lịch tuần sau!`, 'info', 5400);
          document.getElementById('txtNgayXinOff').value = '';
          const endIn = document.getElementById('txtNgayKetThuc');
          if (endIn) endIn.value = '';
          bootstrap.Modal.getInstance(modalOffEl)?.hide();
          setTimeout(() => {
            window.moModalDangKyLichTuanSauRider(
              pickedNW,
              `📅 Đã tự động chuyển từ mục Đăng ký OFF sang bảng Đăng ký lịch tuần sau (vì ngày bạn chọn thuộc tuần ${scope.nextWeekLabel}).`
            );
          }, 220);
          return;
        }
      } else if (portalSt.mode === 'SUNDAY_CLOSED') {
        // CHỦ NHẬT: Vẫn cho điền & gửi + hiện cảnh báo đã chốt xong lịch tuần sau, liên hệ Phúc Anh để duyệt!
        isSundayAfterLock = true;
        if (alertTuanSau) {
          alertTuanSau.className = 'alert alert-warning border-danger border-2 py-2 px-2 mb-2 small fw-semibold text-dark';
          alertTuanSau.innerHTML = `⚠️ <b class="text-danger">Đã chốt xong lịch tuần sau (${scope.nextWeekLabel})!</b><br>Hôm nay là <b>${escapeHtmlOffTip(portalSt.tenThu)}</b>. Bạn vẫn có thể điền &amp; gửi đơn này, nhưng <b>vui lòng liên hệ Phúc Anh để được duyệt đơn</b>!`;
        }
        if (btnGui) {
          btnGui.disabled = false;
          btnGui.innerHTML = '<i class="bi bi-send-fill me-1"></i> Gửi Đơn (Liên hệ Phúc Anh duyệt)';
        }
      } else {
        // THỨ 2 -> THỨ 4 (ngoài khung Thứ 5 -> Thứ 7): Cảnh báo + chặn gửi
        blockReason = `🔒 Cổng đăng ký lịch OFF tuần sau chỉ mở từ Thứ 5 đến hết Thứ 7 hằng tuần (hôm nay ${portalSt.tenThu}). Bạn vui lòng đợi tới ngày mở cổng đăng ký! (Nếu đã ĐK nghỉ trên App Rider, hãy chọn loại "OFF PHÉP" bên dưới để gửi ngay)`;
        if (alertTuanSau) {
          alertTuanSau.className = 'alert alert-danger border-danger py-2 px-2 mb-2 small fw-semibold';
          alertTuanSau.innerHTML = `🔒 <b>Chưa tới ngày mở cổng đăng ký lịch tuần sau!</b><br>Hôm nay là <b>${escapeHtmlOffTip(portalSt.tenThu)}</b> — Cổng đăng ký lịch tuần sau (${scope.nextWeekLabel}) chỉ mở từ <b>Thứ 5 đến hết Thứ 7</b> hằng tuần.<br>👉 <b>Bạn vui lòng đợi tới ngày mở cổng</b> — hoặc chọn loại <b class="text-primary">OFF PHÉP (Phép năm)</b> nếu đã đăng ký nghỉ trên App Rider!`;
        }
        if (btnGui) {
          btnGui.disabled = true;
          btnGui.innerHTML = '<i class="bi bi-lock-fill me-1"></i> Vui lòng đợi tới ngày mở cổng (T5 → T7)';
        }
      }
    }
  }

  window._xinOffFormBlockReason = blockReason;
  window._xinOffFormSundayAfterLock = isSundayAfterLock;

  if (alertTrongTuan) {
    if (isInCurrentWeek && !isOffPhep) {
      const wkInfo = layKhungTuanMonSunClient(layNgayHomNayVNClient());
      alertTrongTuan.classList.remove('d-none');
      alertTrongTuan.innerHTML = `⚠️ <b>OFF đột xuất (Trong tuần ${wkInfo.label}):</b> Các ngày xin nghỉ thuộc tuần hiện tại sẽ tự động tính &amp; ghi log lên Sheet là <b>OFF đột xuất</b>!`;
    } else {
      alertTrongTuan.classList.add('d-none');
      alertTrongTuan.innerHTML = '';
    }
  }

  if (tongSoNgayEl) tongSoNgayEl.innerText = totalDays;

  if (khungAnh) {
    if (isOffPhep || isUrgent || isNhieuNgay) {
      khungAnh.classList.remove('d-none');
      if (isOffPhep) {
        if (lblAnh) {
          lblAnh.className = 'form-label small fw-bold text-danger';
          lblAnh.innerHTML = '<i class="bi bi-camera-fill me-1"></i>Ảnh chụp màn hình App đã đăng ký phép (BẮT BUỘC):';
        }
        if (fileAnh) { fileAnh.classList.remove('border-primary'); fileAnh.classList.add('border-danger'); }
      } else if (isUrgent) {
        if (lblAnh) {
          lblAnh.className = 'form-label small fw-bold text-danger';
          lblAnh.innerHTML = '⚠️ Ảnh minh chứng (Bắt buộc do xin gấp):';
        }
        if (fileAnh) { fileAnh.classList.remove('border-primary'); fileAnh.classList.add('border-danger'); }
      } else {
        if (lblAnh) {
          lblAnh.className = 'form-label small fw-bold text-primary';
          lblAnh.innerHTML = '<i class="bi bi-image-fill me-1"></i>Ảnh bằng chứng / minh chứng (nếu có):';
        }
        if (fileAnh) { fileAnh.classList.remove('border-danger'); fileAnh.classList.add('border-primary'); }
      }
    } else {
      khungAnh.classList.add('d-none');
    }
  }
}

async function nenAnhMinhChungSacNet(file) {
  if (!file) return '';
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve('');
    reader.onload = function(e) {
      const img = new Image();
      img.onerror = () => resolve('');
      img.onload = function() {
        const MAX_CELL_CHARS = 45000; // Giữ an toàn tuyệt đối dưới mốc 50.000 ký tự/ô của Google Sheets
        const testCanvas = document.createElement('canvas');
        testCanvas.width = 1;
        testCanvas.height = 1;
        const supportsWebP = testCanvas.toDataURL('image/webp').startsWith('data:image/webp');
        const mimeType = supportsWebP ? 'image/webp' : 'image/jpeg';

        const encodeAt = (maxDim, quality, forceMime = mimeType) => {
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round(h * (maxDim / w));
              w = maxDim;
            } else {
              w = Math.round(w * (maxDim / h));
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, w);
          canvas.height = Math.max(1, h);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL(forceMime, quality);
        };

        // Ưu tiên độ phân giải cao (1280-1400px) nhưng có các mức nén sâu dự phòng để KHÔNG BAO GIỜ vượt 50.000 ký tự/ô Google Sheets
        const presets = [
          [1400, 0.85],
          [1280, 0.80],
          [1150, 0.75],
          [1024, 0.72],
          [920, 0.68],
          [820, 0.62],
          [720, 0.56],
          [640, 0.50],
          [540, 0.45],
          [460, 0.40],
          [380, 0.35],
          [320, 0.30],
          [260, 0.25]
        ];

        let best = '';
        for (const [dim, q] of presets) {
          const out = encodeAt(dim, q);
          best = out;
          if (out.length <= MAX_CELL_CHARS) {
            return resolve(out);
          }
        }
        // Dự phòng cuối bằng JPEG chất lượng thấp nếu WebP vẫn vượt ngưỡng
        for (const [dim, q] of [[420, 0.40], [320, 0.32], [240, 0.25]]) {
          const outJpg = encodeAt(dim, q, 'image/jpeg');
          best = outJpg;
          if (outJpg.length <= MAX_CELL_CHARS) {
            return resolve(outJpg);
          }
        }
        resolve(best.length <= 48500 ? best : '');
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

let pendingXinOffSubmission = null;

async function guiDonXinOff() {
  let user = window.currentUser;
  if (!user) { const saved = localStorage.getItem('KV2_LOGGED_USER'); if (saved) user = JSON.parse(saved); }
  if (!user) return kv2Notify("Lỗi: Không tìm thấy thông tin tài khoản!", 'danger');

  const isTuanSau = document.getElementById('nghiTuanSau')?.checked;
  const isNhieuNgay = document.getElementById('nghiNhieuNgay')?.checked;
  let lydo = document.getElementById('txtLyDoXinOff').value.trim();
  const loaiOffRider = document.getElementById('selLoaiNghiOffRider')?.value || 'OFF';

  const fmtVN = (iso) => {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  };

  if (isTuanSau) {
    const pickedIsos = [...(window.riderSelectedNextWeekDates || [])].sort();
    if (pickedIsos.length === 0) {
      kv2Notify("Vui lòng bấm chọn ít nhất 1 ngày OFF trong thanh lịch tuần sau!", 'warning');
      return;
    }
    const nextWeekMap = {};
    lay7NgayTuanSauChuan().forEach(d => { nextWeekMap[d.iso] = d; });

    const specialHits = pickedIsos
      .map(iso => nextWeekMap[iso])
      .filter(Boolean)
      .map(d => ({ d, spec: kiemTraNgayDacBiet(d.dateStr, d.thu) }))
      .filter(x => x.spec);

    if (specialHits.length > 0 && !lydo) {
      kv2Notify(`⚠️ Ngày ${specialHits[0].d.dateStr} là ngày đặc biệt (${specialHits[0].spec.label}). Vui lòng ghi rõ lý do trước khi gửi!`, 'warning');
      return;
    }
    if (!lydo) lydo = 'Đăng ký lịch OFF tuần sau';

        const ngayHienThi = pickedIsos.map(iso => {
      const info = nextWeekMap[iso];
      return info ? `${info.fullDateStr} (${info.thu})` : dinhDangNgayKemThuISO(iso);
    }).join(', ');


    pendingXinOffSubmission = {
      endpoint: window.editingOffRowIndex ? `${window.API_BASE}/xin-off/update` : `${window.API_BASE}/xin-off/create`,
      userId: user.id,
      bodyData: {
        rowIndex: window.editingOffRowIndex || undefined,
        riderId: user.id,
        riderName: user.name,
        ngayBatDau: pickedIsos[0],
        ngayKetThuc: pickedIsos[pickedIsos.length - 1],
        selectedDates: pickedIsos,
        tongNgay: pickedIsos.length,
        lyDo: `[${loaiOffRider}] ${lydo}`,
        hinhAnhBase64: ''
      }
    };

    const bodyConfirm = document.getElementById('bodyXacNhanGuiXinOff');
    if (bodyConfirm) {
      bodyConfirm.innerHTML = `
        <table class="table table-sm table-bordered mb-0" style="font-size:13px;">
          <tbody>
            <tr><th class="bg-light text-start" style="width:36%;">Mã Rider / Họ Tên:</th><td class="text-start fw-bold text-primary">${user.id} — ${user.name}</td></tr>
            <tr><th class="bg-light text-start">Hình thức:</th><td class="text-start"><span class="badge bg-success">Đăng ký lịch OFF tuần sau</span> <span class="badge bg-danger ms-1">${loaiOffRider}</span></td></tr>
            <tr><th class="bg-light text-start">Ngày đã chọn:</th><td class="text-start fw-bold text-danger">${ngayHienThi} (${pickedIsos.length} ngày)</td></tr>
            <tr><th class="bg-light text-start">Lý do nghỉ:</th><td class="text-start">${lydo}</td></tr>
          </tbody>
        </table>`;
    }
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalXacNhanGuiXinOff')).show();
    return;
  }

  const ngayBatDau = document.getElementById('txtNgayXinOff').value;
  const ngayKetThuc = document.getElementById('txtNgayKetThuc').value;
  const tongSoNgayEl = document.getElementById('tongSoNgayNghiVal');
  const totalDays = tongSoNgayEl ? parseInt(tongSoNgayEl.innerText) : 1;

  const isOffPhep = loaiOffRider === 'OFF PHÉP';
  if (!ngayBatDau || !lydo) { kv2Notify("Vui lòng nhập Ngày và Lý do!", 'warning'); return; }

  // Kiểm tra lại luật chọn ngày tuần sau trước khi chốt gửi (RIÊNG OFF PHÉP miễn hoàn toàn cổng đăng ký tuần!)
  const scopeSubmit = phanTichPhamViNgayTuanSauClient(ngayBatDau, isNhieuNgay ? ngayKetThuc : ngayBatDau);
  const portalSubmit = kiemTraTrongKhungMoTuanSauVN();
  if (!isOffPhep) {
    if (scopeSubmit.hasBeyondNextWeek) {
      kv2Notify(`⏳ Ngày bạn chọn vượt quá tuần sau (${scopeSubmit.nextWeekLabel}). Bạn vui lòng đợi tới ngày mở cổng đăng ký! (Hoặc chọn OFF PHÉP nếu đã ĐK trên App Rider)`, 'warning', 5200);
      return;
    }
    if (scopeSubmit.hasNextWeek) {
      if (portalSubmit.isOpen && !window.editingOffRowIndex) {
        kv2Notify(`📅 Ngày bạn chọn thuộc tuần sau (${scopeSubmit.nextWeekLabel}) — Cổng đang MỞ (${portalSubmit.tenThu}). Đang chuyển sang bảng Đăng ký lịch tuần sau!`, 'info', 5200);
        bootstrap.Modal.getInstance(document.getElementById('modalRiderXinOff'))?.hide();
        setTimeout(() => window.moModalDangKyLichTuanSauRider(scopeSubmit.nextWeekPickedIsos, `📅 Đã chuyển sang bảng Đăng ký lịch tuần sau (${scopeSubmit.nextWeekLabel}).`), 200);
        return;
      }
      if (portalSubmit.mode === 'LOCKED_EARLY') {
        kv2Notify(`🔒 Chưa tới ngày mở cổng đăng ký lịch OFF tuần sau (chỉ mở Thứ 5 → Thứ 7 hằng tuần). Bạn vui lòng đợi tới ngày mở cổng đăng ký — hoặc chọn OFF PHÉP nếu đã ĐK trên App Rider!`, 'danger', 5200);
        return;
      }
    }
  }
  const isSundayLateSubmit = Boolean(!isOffPhep && scopeSubmit.hasNextWeek && portalSubmit.mode === 'SUNDAY_CLOSED');

  if (isOffPhep && lydo.length < 3) {
    kv2Notify("⚠️ Nghỉ OFF PHÉP (Phép năm): Bắt buộc ghi rõ lí do trước khi gửi!", 'warning');
    document.getElementById('txtLyDoXinOff')?.focus();
    return;
  }
  if (isNhieuNgay) {
    if (!ngayKetThuc) { kv2Notify("Vui lòng chọn ngày kết thúc!", 'warning'); return; }
    if (totalDays <= 0) { kv2Notify("Ngày kết thúc phải bằng hoặc sau ngày bắt đầu!", 'warning'); return; }
  }

  const todayCheck = new Date(); todayCheck.setHours(0, 0, 0, 0);
  const startDateCheck = new Date(ngayBatDau); startDateCheck.setHours(0, 0, 0, 0);
  const isUrgentOff = Math.ceil((startDateCheck - todayCheck) / (1000 * 60 * 60 * 24)) <= 0;
  const isProofRequired = isOffPhep || isUrgentOff;

  const khungAnh = document.getElementById('khungTaiAnhMinhChung');
  let base64Img = '';
  if (!khungAnh.classList.contains('d-none') || isProofRequired || isNhieuNgay) {
    const file = document.getElementById('fileAnhMinhChung').files[0];
    if (isProofRequired && !file && !window.editingOffRowIndex) {
      kv2Notify(isOffPhep
        ? "⚠️ Nghỉ OFF PHÉP (Phép năm): Bắt buộc chụp và tải lên Ảnh màn hình App đã đăng ký phép!"
        : "⚠️ Bạn xin OFF gấp, bắt buộc phải chọn tải lên Ảnh minh chứng!", 'warning', 4800);
      return;
    }
    if (file) {
      base64Img = await nenAnhMinhChungSacNet(file);
    }
  }

  const ngayHienThi = isNhieuNgay
    ? `Từ ${dinhDangNgayKemThuISO(ngayBatDau)} đến ${dinhDangNgayKemThuISO(ngayKetThuc)}`
    : dinhDangNgayKemThuISO(ngayBatDau);

  const soNgayChot = isNhieuNgay ? totalDays : 1;

  pendingXinOffSubmission = {
    endpoint: window.editingOffRowIndex ? `${window.API_BASE}/xin-off/update` : `${window.API_BASE}/xin-off/create`,
    userId: user.id,
    bodyData: {
      rowIndex: window.editingOffRowIndex || undefined,
      riderId: user.id,
      riderName: user.name,
      ngayBatDau,
      ngayKetThuc: isNhieuNgay ? ngayKetThuc : '',
      tongNgay: soNgayChot,
      lyDo: `[${loaiOffRider}] ${lydo}`,
      hinhAnhBase64: base64Img,
      isOffPhep: isOffPhep,
      isSundayAfterLock: isSundayLateSubmit
    }
  };

  const isDonTrongTuanHienTai = !isOffPhep && kiemTraKhoangIsoGiaoTuanHienTaiClient(ngayBatDau, isNhieuNgay ? ngayKetThuc : ngayBatDau);
  const bodyConfirm = document.getElementById('bodyXacNhanGuiXinOff');
  if (bodyConfirm) {
    bodyConfirm.innerHTML = `
      ${isSundayLateSubmit ? '<div class="alert alert-warning border-danger py-2 px-2 mb-2 small fw-semibold text-dark">⚠️ <b class="text-danger">Đã chốt xong lịch tuần sau!</b> Sau khi gửi đơn, bạn <b>vui lòng liên hệ Phúc Anh</b> để được duyệt đơn.</div>' : ''}
      <table class="table table-sm table-bordered mb-0" style="font-size:13px;">
        <tbody>
          <tr><th class="bg-light text-start" style="width:36%;">Mã Rider / Họ Tên:</th><td class="text-start fw-bold text-primary">${user.id} — ${user.name}</td></tr>
          <tr><th class="bg-light text-start">Loại hình nghỉ:</th><td class="text-start"><span class="badge ${isOffPhep ? 'bg-info text-dark' : 'bg-danger'}">${loaiOffRider}</span>${isOffPhep ? ' <span class="badge bg-success-subtle text-success border border-success-subtle ms-1">✅ Miễn cổng đăng ký tuần</span>' : ''}${isDonTrongTuanHienTai ? ' <span class="badge bg-warning text-dark border border-danger ms-1">⚠️ Tính OFF đột xuất (Trong tuần)</span>' : ''}${isSundayLateSubmit ? ' <span class="badge bg-warning text-dark border border-danger ms-1">⚠️ Sau chốt CN</span>' : ''}</td></tr>
          <tr><th class="bg-light text-start">Thời gian xin nghỉ:</th><td class="text-start fw-bold text-dark">${ngayHienThi} <span class="text-primary">• ${soNgayChot} ngày</span></td></tr>
          <tr><th class="bg-light text-start">Lý do nghỉ:</th><td class="text-start">${escapeHtmlOffTip(lydo)}</td></tr>
          <tr><th class="bg-light text-start">Ảnh minh chứng:</th><td class="text-start">${base64Img ? '<span class="text-success fw-bold">✅ Đã đính kèm ảnh</span>' : '<span class="text-muted">Không có</span>'}</td></tr>
        </tbody>
      </table>`;
  }
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalXacNhanGuiXinOff')).show();
}

window.xacNhanChotGuiDonXinOff = async function(forceConfirmDuplicate = false) {
  if (!pendingXinOffSubmission) return;
  const btn = document.getElementById('btnChotGuiDonXinOffModal');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang gửi...'; }

  try {
    const payloadToSend = forceConfirmDuplicate
      ? { ...pendingXinOffSubmission.bodyData, confirmDuplicate: true }
      : { ...pendingXinOffSubmission.bodyData };

    const res = await fetch(pendingXinOffSubmission.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadToSend)
    });
    const data = await res.json();
    if (data.success) {
      kv2Notify("✅ " + data.message, 'success', 4800);
      bootstrap.Modal.getInstance(document.getElementById('modalXacNhanGuiXinOff'))?.hide();
      bootstrap.Modal.getInstance(document.getElementById('modalRiderXinOff'))?.hide();
      bootstrap.Modal.getInstance(document.getElementById('modalDangKyLichTuanSauRider'))?.hide();

      window.editingOffRowIndex = null;
      if (typeof loadLichSuCuaRider === 'function') loadLichSuCuaRider(pendingXinOffSubmission.userId);
    } else if (data.needDuplicateConfirm && !forceConfirmDuplicate) {
      // Cảnh báo trùng ngày + hiện bảng xác nhận "Vẫn gửi đơn chứ?" -> Rider đồng ý thì vẫn cho gửi & ghi nhận!
      const dupList = Array.isArray(data.duplicateDetails) && data.duplicateDetails.length > 0
        ? data.duplicateDetails.map(d => `• Ngày ${d.ddmm} (${d.trangThai || 'Chờ duyệt'})`).join('\n')
        : (Array.isArray(data.duplicateDates) && data.duplicateDates.length > 0 ? `• Ngày ${data.duplicateDates.join(', ')}` : '');
      const okStillSend = await kv2AskConfirm({
        title: '⚠️ Cảnh báo đăng ký trùng ngày!',
        message: `Bạn đã có đơn xin nghỉ trùng ngày trước đó:\n${dupList}\n\nBạn có chắc chắn VẪN MUỐN GỬI tiếp đơn này không?\n(Nếu gửi tiếp, hệ thống vẫn ghi nhận và gắn nhãn trùng ngày để Điều phối đối soát!)`,
        confirmText: 'Vẫn gửi đơn',
        cancelText: 'Quay lại kiểm tra',
        tone: 'warning'
      });
      if (okStillSend) {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i> Xác nhận gửi đơn'; }
        return await window.xacNhanChotGuiDonXinOff(true);
      }
    } else {
      kv2Notify("❌ Lỗi: " + data.message, 'danger');
    }
  } catch (e) {
    kv2Notify("❌ Lỗi mạng! Không thể kết nối tới máy chủ.", 'danger');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i> Xác nhận gửi đơn'; }
  }
};


window.chuanHoaTenFteChiTenClient = function(raw) {
  let s = String(raw || '').normalize('NFC').trim();
  if (!s) return '';
  for (let i = 0; i < 3; i++) {
    const next = s
      .replace(/^(?:SUPER[\s_-]*ADMIN|FTE[\s_-]*OTHER[\s_-]*KV|ADMIN[\s_-]*KV2|DIEU[\s_-]*PHOI|ĐIỀU[\s_-]*PHỐI|MANAGER|ADMIN|STAFF|RIDER|FTE|OPS|QL)\s*[:\-–—|]\s*/i, '')
      .trim();
    if (next === s) break;
    s = next;
  }
  s = s.replace(/\s*\((?:SUPER[\s_-]*ADMIN|FTE[\s_-]*OTHER[\s_-]*KV|ADMIN|STAFF|FTE|OPS)\)\s*$/i, '').trim();
  return s;
};


// --- Shared helpers moved to core ---
function escapeHtmlOffTip(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function damBaoKhungTooltipOff() {
  let tip = document.getElementById('kv2OffHoverTooltip');
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'kv2OffHoverTooltip';
    tip.style.cssText = 'position:fixed; z-index:3000; pointer-events:none; display:none; max-width:290px; background:#0f172a; color:#f8fafc; padding:8px 11px; border-radius:9px; font-size:12px; line-height:1.45; box-shadow:0 8px 24px rgba(15,23,42,0.35); border:1px solid rgba(255,255,255,0.14);';
    document.body.appendChild(tip);
  }
  return tip;
}

window.hienTooltipOffO = function(ev, riderId, dateStr) {
  if (typeof layChiTietTooltipOOff !== 'function') return;
  const info = layChiTietTooltipOOff(riderId, dateStr);
  if (!info) { window.anTooltipOffO(); return; }
  const tip = damBaoKhungTooltipOff();
      tip.innerHTML = `
    <div style="font-weight:700; color:${info.titleColor || '#fbbf24'}; margin-bottom:2px;">📅 Ngày ${escapeHtmlOffTip(info.ngay)} • ${escapeHtmlOffTip(info.trangThai)}</div>
    <div><span style="color:#94a3b8;">Phân loại:</span> <b style="color:${info.loaiColor || '#fda4af'};">${escapeHtmlOffTip(info.loai)}</b></div>
    <div><span style="color:#94a3b8;">Lí do:</span> <b>${escapeHtmlOffTip(info.lyDo)}</b></div>
    ${info.nguoiDien ? `<div style="font-size:11px; color:#94a3b8; margin-top:2px;">${escapeHtmlOffTip(info.nguoiDien)}</div>` : ''}
  `;


  tip.style.display = 'block';
  window.diChuyenTooltipOffO(ev);
};

window.diChuyenTooltipOffO = function(ev) {
  const tip = document.getElementById('kv2OffHoverTooltip');
  if (!tip || tip.style.display === 'none' || !ev) return;
  const pad = 14;
  let left = ev.clientX + pad;
  let top = ev.clientY + pad;
  const rect = tip.getBoundingClientRect();
  if (left + rect.width > window.innerWidth - 10) left = Math.max(8, ev.clientX - rect.width - pad);
  if (top + rect.height > window.innerHeight - 10) top = Math.max(8, ev.clientY - rect.height - pad);
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
};

window.anTooltipOffO = function() {
  const tip = document.getElementById('kv2OffHoverTooltip');
  if (tip) tip.style.display = 'none';
};

window._previewTooltipDataMap = {};
let tipSeq = 0;


window.hienTooltipPreviewTheoKey = function(ev, tipKey) {
  const info = window._previewTooltipDataMap && window._previewTooltipDataMap[tipKey];
  if (!info) { window.anTooltipOffO(); return; }
  const tip = damBaoKhungTooltipOff();
  tip.innerHTML = `
    <div style="font-weight:700; color:${info.titleColor || '#fbbf24'}; margin-bottom:2px;">${escapeHtmlOffTip(info.title)}</div>
    ${info.loai ? `<div><span style="color:#94a3b8;">Phân loại:</span> <b style="color:${info.loaiColor || '#fda4af'};">${escapeHtmlOffTip(info.loai)}</b></div>` : ''}
    ${info.lyDo !== undefined ? `<div><span style="color:#94a3b8;">Lí do:</span> <b>${escapeHtmlOffTip(info.lyDo || 'Không có lí do')}</b></div>` : ''}
    ${info.extra ? `<div style="font-size:11px; color:#94a3b8; margin-top:2px;">${escapeHtmlOffTip(info.extra)}</div>` : ''}
    ${info.hasImg ? `<div style="font-size:11px; color:#38bdf8; margin-top:2px;">📎 Có đính kèm ảnh minh chứng</div>` : ''}
  `;
  tip.style.display = 'block';
  window.diChuyenTooltipOffO(ev);
};

function parseMonthDayFromDateStr(dateStr) {
  const parts = String(dateStr || '').split(/[\/\-]/);
  if (parts.length < 2) return { day: 0, month: 0 };
  if (parts[0].length === 4) {
    return { month: parseInt(parts[1], 10) || 0, day: parseInt(parts[2], 10) || 0 };
  }
  return { day: parseInt(parts[0], 10) || 0, month: parseInt(parts[1], 10) || 0 };
}

function parseDDMMListFromRequestStr(ngayNghiStr) {
  if (!ngayNghiStr) return [];
  const raw = String(ngayNghiStr).trim();
  const out = [];
  const year = new Date().getFullYear();

  const extractAllDDMM = (s) => {
    const hits = String(s || '').match(/\d{1,2}[\/\-]\d{1,2}/g) || [];
    return hits.map(h => {
      const p = h.split(/[\/\-]/);
      return `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
    });
  };

  raw.split(/[,;]+/).map(s => s.trim()).filter(Boolean).forEach(seg => {
    if (seg.includes(' đến ')) {
      const parts = seg.split(' đến ').map(s => s.trim());
      const m1 = (parts[0] || '').match(/(\d{1,2})[\/\-](\d{1,2})/);
      const m2 = (parts[1] || '').match(/(\d{1,2})[\/\-](\d{1,2})/);
      if (m1 && m2) {
        const d1 = Number(m1[1]), mo1 = Number(m1[2]);
        const d2 = Number(m2[1]), mo2 = Number(m2[2]);
        const start = new Date(year, mo1 - 1, d1);
        const end = new Date(mo2 < mo1 ? year + 1 : year, mo2 - 1, d2);
        for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
          out.push(`${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`);
        }
      } else {
        extractAllDDMM(parts[0]).forEach(d => out.push(d));
      }
    } else {
      extractAllDDMM(seg).forEach(d => out.push(d));
    }
  });
  return [...new Set(out)];
}

function chuanHoaTenNhomPreview(rd) {
  let nhomRaw = (rd.nhomOff || '').toString().trim();
  const caStr = (rd.ca || '').toString().trim().toUpperCase();
  if (!nhomRaw) {
    return `${rd.quanDeli || 'Chưa phân nhóm'} - ${rd.ca || ''}`.trim();
  }
  // Tự đồng bộ nhãn COT theo cột O nếu cột X trên Sheet bị copy nhầm COT 1 <-> COT 2
  if (caStr.includes('COT 2') && /COT\s*1/i.test(nhomRaw)) {
    nhomRaw = nhomRaw.replace(/COT\s*1/gi, 'COT 2');
  } else if (caStr.includes('COT 1') && /COT\s*2/i.test(nhomRaw)) {
    nhomRaw = nhomRaw.replace(/COT\s*2/gi, 'COT 1');
  }
  return nhomRaw;
}

function khopQuanPreview(rd, quanFilter) {
  if (!quanFilter || quanFilter === 'ALL') return true;
  if (quanFilter === 'BK') return laRiderBackupBatKy(rd);
  const qLower = quanFilter.toLowerCase();
  return (rd.quanDeli || '').toLowerCase().includes(qLower) ||
         (rd.nhomOff || '').toLowerCase().includes(qLower);
}

function boDauTiengVietPreview(str) {
  return String(str || '')
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

const THU_TU_PHUONG_CHU_PREVIEW = {
  'quan 2': [
    'an khanh',
    'an loi dong',
    'an phu',
    'thao dien',
    'thu thiem',
    'binh trung dong',
    'binh trung tay',
    'thanh my loi',
    'cat lai'
  ],
  'quan 9': [
    'phuoc binh',
    'phuoc long a',
    'phuoc long b'
  ],
  'quan 7': [
    'phu thuan',
    'phu my',
    'tan hung',
    'tan kieng',
    'tan phong',
    'tan quy',
    'tan phu',
    'binh thuan',
    'tan thuan dong',
    'tan thuan tay'
  ]
};

function layKhoaSortPhuongPreview(rd) {
  const rawPhuong = (rd?.phuongDeli || '').toString().trim();
  const normP = boDauTiengVietPreview(rawPhuong);
  const normQ = boDauTiengVietPreview(rd?.quanDeli || rd?.nhomOff || '');

  // Đẩy trống hoặc BACKUP OFF xuống cuối bảng
  if (!normP || normP === '-' || normP === '—' || normP.includes('backup') || normP === 'bk') {
    return { kind: 3, seq: [9999], raw: normP };
  }

  const tokens = normP
    .split(/[,;/|]+/)
    .map(t => t.replace(/^(?:phuong|p\.?|f\.?)\s*/i, '').trim())
    .filter(Boolean);

  // 1. Phường số: sắp xếp theo giá trị số tăng dần (VD: 1,2,3 -> 4,6 -> 8,9,10 -> 13,14)
  const nums = tokens
    .map(t => (/^\d+$/.test(t) ? parseInt(t, 10) : NaN))
    .filter(n => !isNaN(n))
    .sort((a, b) => a - b);

  if (nums.length > 0 && nums.length === tokens.length) {
    return { kind: 0, seq: nums, raw: normP };
  }

  // 2. Phường chữ: sắp xếp theo đúng thứ tự Quận 2 / Quận 9 / Quận 7
  let orderList = null;
  if (normQ.includes('quan 2') || normQ === 'q2') orderList = THU_TU_PHUONG_CHU_PREVIEW['quan 2'];
  else if (normQ.includes('quan 9') || normQ === 'q9') orderList = THU_TU_PHUONG_CHU_PREVIEW['quan 9'];
  else if (normQ.includes('quan 7') || normQ === 'q7') orderList = THU_TU_PHUONG_CHU_PREVIEW['quan 7'];

  const findWardIdx = (tok) => {
    if (orderList) {
      let idx = orderList.indexOf(tok);
      if (idx !== -1) return idx;
      idx = orderList.findIndex(w => tok.includes(w) || w.includes(tok));
      if (idx !== -1) return idx;
    }
    const allLists = [
      ...THU_TU_PHUONG_CHU_PREVIEW['quan 2'],
      ...THU_TU_PHUONG_CHU_PREVIEW['quan 9'],
      ...THU_TU_PHUONG_CHU_PREVIEW['quan 7']
    ];
    return allLists.indexOf(tok);
  };

  const matchedIndices = tokens
    .map(findWardIdx)
    .filter(idx => idx !== -1)
    .sort((a, b) => a - b);

  if (matchedIndices.length > 0) {
    return { kind: 1, seq: matchedIndices, raw: normP };
  }

  const anyNums = (normP.match(/\d+/g) || []).map(Number).sort((a, b) => a - b);
  if (anyNums.length > 0) {
    return { kind: 0, seq: anyNums, raw: normP };
  }

  return { kind: 2, seq: [9999], raw: normP };
}

function soSanhPhuongPreview(rdA, rdB) {
  const kA = layKhoaSortPhuongPreview(rdA);
  const kB = layKhoaSortPhuongPreview(rdB);
  if (kA.kind !== kB.kind) return kA.kind - kB.kind;

  const maxLen = Math.max(kA.seq.length, kB.seq.length);
  for (let i = 0; i < maxLen; i++) {
    const vA = kA.seq[i] !== undefined ? kA.seq[i] : -1;
    const vB = kB.seq[i] !== undefined ? kB.seq[i] : -1;
    if (vA !== vB) return vA - vB;
  }
  return kA.raw.localeCompare(kB.raw, 'vi');
}


// --- Rider Next-Week Portal, Group Overview, Monthly Detail & Hub/Zone ---
// =======================================================================
// ======= Ô ĐĂNG KÝ LỊCH OFF TUẦN SAU CHO RIDER (THỨ 5 → HẾT THỨ 7) =====
// =======================================================================

window._demoRiderPortalOverride = 'OPEN'; // CHỈ DÙNG CHO ACC SANDBOX 999999: 'OPEN' | 'LOCKED_EARLY' | 'SUNDAY_CLOSED'

function laTaiKhoanDemoRiderClient() {
  let u = window.currentUser;
  if (!u) { try { u = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  return Boolean(u && String(u.role || '').toUpperCase() === 'RIDER' && (u.isDemo || String(u.id || '').trim() === '999999'));
}

window.datCheDoCongSandboxRider = function(portalMode) {
  if (!laTaiKhoanDemoRiderClient()) return;
  window._demoRiderPortalOverride = portalMode || 'OPEN';
  document.querySelectorAll('#demoRiderPortalChips .kv2-chip').forEach(btn => {
    btn.classList.toggle('is-active', btn.getAttribute('data-portal-mode') === window._demoRiderPortalOverride);
  });
  window.capNhatODangKyTuanSauRider();
  if (document.getElementById('modalRiderXinOff')?.classList.contains('show')) {
    kiemTraNgayXinOff();
  }
};

function kiemTraTrongKhungMoTuanSauVN() {
  const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const realDow = nowVN.getDay(); // 0=CN, 1=T2, 2=T3, 3=T4, 4=T5, 5=T6, 6=T7
  const realTenThu = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][realDow] || '';
  const realIsOpen = realDow === 4 || realDow === 5 || realDow === 6;

  // RIÊNG ACC GIẢ SANDBOX (999999): Mở cổng đăng ký tuần sau để test (cổng Rider thật vẫn khóa cứng đúng khung giờ!)
  if (laTaiKhoanDemoRiderClient()) {
    const ov = window._demoRiderPortalOverride || 'OPEN';
    if (ov === 'LOCKED_EARLY') {
      return { isOpen: false, dow: 2, tenThu: 'Thứ 3 (Giả lập Sandbox)', mode: 'LOCKED_EARLY', isDemoBypass: true };
    }
    if (ov === 'SUNDAY_CLOSED') {
      return { isOpen: false, dow: 0, tenThu: 'Chủ nhật (Giả lập Sandbox)', mode: 'SUNDAY_CLOSED', isDemoBypass: true };
    }
    return { isOpen: true, dow: 5, tenThu: `${realTenThu} • Sandbox mở test`, mode: 'OPEN', isDemoBypass: true };
  }

  return {
    isOpen: realIsOpen,
    dow: realDow,
    tenThu: realTenThu,
    mode: realIsOpen ? 'OPEN' : (realDow === 0 ? 'SUNDAY_CLOSED' : 'LOCKED_EARLY'),
    isDemoBypass: false
  };
}

window.capNhatODangKyTuanSauRider = function() {
  const box = document.getElementById('boxDangKyLichTuanSauRider');
  const badge = document.getElementById('badgeTrangThaiMoTuanSauRider');
  const lblDates = document.getElementById('lblNgayTuanSauProfileRider');
  const lblNote = document.getElementById('lblGhiChuKhungGioTuanSau');
  if (!box) return;

  const days = lay7NgayTuanSauChuan();
  const rangeTxt = days.length === 7 ? `${days[0].dateStr} ➔ ${days[6].dateStr}` : '--/-- ➔ --/--';
  const st = kiemTraTrongKhungMoTuanSauVN();

  if (lblDates) lblDates.innerText = `Tuần sau: ${rangeTxt}`;

  if (st.isOpen) {
    box.className = 'rider-quick-btn border border-success bg-success-subtle text-start shadow-sm';
    if (badge) {
      badge.className = st.isDemoBypass ? 'badge bg-primary' : 'badge bg-success';
      badge.innerText = st.isDemoBypass ? '🧪 MỞ TEST' : 'ĐANG MỞ';
    }
    if (lblNote) {
      lblNote.innerHTML = st.isDemoBypass
        ? `<span class="text-primary fw-semibold">Sandbox 999999 mở cổng test (Rider thật vẫn khóa đúng T5 → T7)</span>`
        : `<span class="text-success fw-semibold">Hôm nay ${st.tenThu} — Bấm chọn ngày OFF tuần sau (đóng 23:59 T7)</span>`;
    }
  } else if (st.mode === 'SUNDAY_CLOSED') {
    box.className = 'rider-quick-btn border border-warning bg-warning-subtle text-start shadow-sm';
    if (badge) { badge.className = 'badge bg-warning text-dark'; badge.innerText = '⚠️ ĐÃ CHỐT'; }
    if (lblNote) lblNote.innerHTML = `<span class="text-danger fw-semibold">Đã chốt lịch tuần sau (${st.tenThu}) — Nếu cần nghỉ gấp, vào <b>Đăng ký OFF</b> &amp; liên hệ <b>Phúc Anh</b></span>`;
  } else {
    box.className = 'rider-quick-btn border border-secondary bg-light text-start shadow-sm opacity-75';
    if (badge) { badge.className = 'badge bg-secondary'; badge.innerText = '🔒 ĐÃ ĐÓNG'; }
    if (lblNote) lblNote.innerHTML = `<span class="text-danger">Hôm nay ${st.tenThu} — Chỉ mở từ <b>Thứ 5</b> đến hết <b>Thứ 7</b> hằng tuần</span>`;
  }
};

window.riderNextWeekMode = 'OFF'; // 'OFF' | 'FULL'
window._riderNextWeekSlotInfo = null; // Dữ liệu slot nhóm/phường từ /api/xin-off/group-next-week

async function taiSlotNhomTuanSauChoRider() {
  try {
    const res = await fetch(`${API_BASE}/xin-off/group-next-week`, { credentials: 'same-origin' });
    const data = await res.json();
    if (data && data.success) {
      window._riderNextWeekSlotInfo = data;
      const lblRule = document.getElementById('lblQuyDinhSlotTuanSauRider');
      if (lblRule && data.scopeLabel) {
        const myBooked = Array.isArray(data.myExistingNextWeekDates) ? data.myExistingNextWeekDates : [];
        const myBookedNote = myBooked.length > 0
          ? `<div class="mt-1 text-danger">📌 <b>Bạn đã có đơn OFF tuần sau (${myBooked.length} ngày):</b> ${myBooked.map(d => escapeHtmlOffTip(d)).join(', ')}. Nếu đăng ký thêm sẽ vượt mức 1 ngày/tuần (bắt buộc lý do + bằng chứng).</div>`
          : '';
        const scopeNote = data.scopeType === 'WARD'
          ? `📍 <b>Xét theo Phường Deli (Quận 2 / Quận 7):</b> <b>${escapeHtmlOffTip(data.scopeLabel)}</b> — Giới hạn chuẩn <b>1 ngày OFF/tuần</b>, Rider chung phường không được OFF trùng ngày.${myBookedNote}`
          : `👥 <b>Xét theo Nhóm phường:</b> <b>${escapeHtmlOffTip(data.scopeLabel)}</b> — Giới hạn chuẩn <b>1 ngày OFF/tuần</b>, mỗi ngày nhóm chỉ tối đa 1 người OFF.${myBookedNote}`;
        lblRule.innerHTML = scopeNote;
        lblRule.classList.remove('d-none');
      }
      window.renderThanhNgayModalTuanSauRider();
      if (typeof window.renderSlotTuanSauTrenHoSoRider === 'function') {
        window.renderSlotTuanSauTrenHoSoRider(data);
      }
    }
  } catch (e) {}
}

window.renderSlotTuanSauTrenHoSoRider = function(slotData) {
  const strip = document.getElementById('riderHomeSlotStrip');
  if (!strip) return;
  const data = slotData || window._riderNextWeekSlotInfo;
  const days = lay7NgayTuanSauChuan();
  if (!days || days.length !== 7) return;

  const scopeBadge = document.getElementById('riderHomeSlotScopeBadge');
  if (scopeBadge && data && data.scopeLabel) {
    scopeBadge.innerText = data.scopeType === 'WARD' ? `📍 ${data.scopeLabel}` : `👥 ${data.scopeLabel}`;
    scopeBadge.classList.remove('d-none');
  }

  const slotsByDate = (data && data.slotsByDate) || {};
  const myExisting = new Set((data && Array.isArray(data.myExistingNextWeekDates)) ? data.myExistingNextWeekDates : []);

  strip.innerHTML = days.map(d => {
    const holders = slotsByDate[d.dateStr] || [];
    const isMine = myExisting.has(d.dateStr);
    const spec = kiemTraNgayDacBiet(d.dateStr, d.thu);
    let cls = 'rider-slot-pill slot-free';
    let sub = 'Trống';
    if (isMine) {
      cls = 'rider-slot-pill slot-mine';
      sub = 'Của bạn';
    } else if (holders.length > 0) {
      cls = 'rider-slot-pill slot-busy';
      sub = `${holders.length} RD`;
    } else if (spec) {
      cls = 'rider-slot-pill slot-spec';
      sub = 'Trống!';
    }
    return `
      <button type="button" class="${cls}" onclick="window.moModalDangKyLichTuanSauRider()" title="${d.thu} (${d.dateStr})${holders.length ? ' — Đã có: ' + holders.map(h => h.riderName).join(', ') : ''}">
        <div class="fw-bold">${d.thuNgan}${spec ? '!' : ''}</div>
        <div class="slot-sub">${sub}</div>
      </button>`;
  }).join('');
};

function layDanhSachTrungSlotChoCacNgayDaChon() {
  const slotInfo = window._riderNextWeekSlotInfo;
  if (!slotInfo || !slotInfo.slotsByDate) return [];
  const days = lay7NgayTuanSauChuan();
  const byIso = {};
  days.forEach(d => { byIso[d.iso] = d; });
  const conflicts = [];
  (window.riderSelectedNextWeekDates || []).forEach(iso => {
    const d = byIso[iso];
    if (!d) return;
    const holders = slotInfo.slotsByDate[d.dateStr] || [];
    if (holders.length > 0) {
      conflicts.push({ day: d, holders });
    }
  });
  return conflicts;
}

function damBaoModalDangKyTuanSauRider() {
  let modalEl = document.getElementById('modalDangKyLichTuanSauRider');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalDangKyLichTuanSauRider" tabindex="-1" aria-hidden="true" style="z-index: 1065;">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header bg-success text-white py-2 px-3">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-calendar2-week-fill me-1"></i>ĐĂNG KÝ LỊCH TUẦN SAU</h6>
                <div class="small opacity-75" id="subModalTuanSauRider" style="font-size:11.5px;"></div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <button type="button" class="kv2-help-btn" onclick="moModalHuongDanRider()" title="Hướng dẫn Đăng ký lịch OFF tuần sau">?</button>
                <button type="button" class="btn-close btn-close-white m-0" data-bs-dismiss="modal"></button>
              </div>
            </div>
            <div class="modal-body p-3">
              <div id="alertTrangThaiMoTuanSauModal" class="alert alert-success py-2 small mb-2"></div>

              <!-- Ô NHẤN XEM TỔNG QUAN LỊCH OFF NHÓM CỦA RIDER -->
              <div class="d-flex justify-content-between align-items-center p-2 mb-3 rounded border border-primary bg-primary-subtle shadow-sm"
                   style="cursor: pointer;"
                   onclick="window.moModalTongQuanLichOffNhomRider()">
                <div class="d-flex align-items-center gap-2">
                  <i class="bi bi-people-fill text-primary fs-5"></i>
                  <div style="line-height: 1.25;">
                    <div class="fw-bold text-primary" style="font-size: 12.5px;">Xem tổng quan lịch OFF nhóm của bạn</div>
                    <div class="text-secondary" id="lblTenNhomTrongModalTuanSauRider" style="font-size: 11px;">Xem các đơn đã duyệt &amp; chờ duyệt của Rider chung nhóm</div>
                  </div>
                </div>
                <span class="badge bg-primary px-2 py-1 flex-shrink-0"><i class="bi bi-eye-fill me-1"></i>Xem nhóm</span>
              </div>


              <!-- CHỌN HÌNH THỨC: ĐĂNG KÝ NGÀY OFF HOẶC ĐĂNG KÝ LÀM FULL -->
              <div class="btn-group w-100 mb-3 shadow-sm" role="group">
                <input type="radio" class="btn-check" name="modeDangKyTuanSauRider" id="radNextWeekOff" value="OFF" checked onchange="window.doiCheDoDangKyTuanSauRider('OFF')">
                <label class="btn btn-outline-danger btn-sm fw-bold py-2" for="radNextWeekOff">
                  <i class="bi bi-calendar-x-fill me-1"></i>Đăng ký ngày OFF
                </label>
                <input type="radio" class="btn-check" name="modeDangKyTuanSauRider" id="radNextWeekFull" value="FULL" onchange="window.doiCheDoDangKyTuanSauRider('FULL')">
                <label class="btn btn-outline-success btn-sm fw-bold py-2" for="radNextWeekFull">
                  <i class="bi bi-check-circle-fill me-1"></i>Đăng ký làm FULL tuần
                </label>
              </div>

              <!-- KHỐI CHỌN NGÀY OFF TUẦN SAU -->
              <div id="wrapChonNgayOffTuanSauRider">
                <div id="lblQuyDinhSlotTuanSauRider" class="alert alert-info py-1 px-2 mb-2 d-none" style="font-size: 11.5px; line-height: 1.35;"></div>
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="small fw-bold text-dark">Chọn ngày muốn nghỉ (<span id="lblRangeModalTuanSauRider">--/-- ➔ --/--</span>):</span>
                  <span class="badge bg-danger-subtle text-danger border border-danger" id="badgeCountModalTuanSauRider">Đã chọn: 0 ngày</span>
                </div>
                <div id="barModalNgayTuanSauRider" class="d-flex flex-wrap gap-1 p-2 bg-light border border-success-subtle rounded justify-content-between mb-2"></div>
                <div id="alertTrungSlotTuanSauRider" class="alert alert-danger py-2 px-2 mb-2 d-none" style="font-size: 11.5px; line-height: 1.4;"></div>
                <div class="small text-muted mb-2" style="font-size: 11px;">
                  💡 Quy định chuẩn: <b>1 ngày OFF/tuần</b> và <b>không OFF trùng ngày</b> trong nhóm (riêng Q2 &amp; Q7 xét theo Phường Deli). Ngày đã có người đăng ký trước sẽ hiện nhãn <span class="badge bg-warning text-dark" style="font-size:9px;">Đã ĐK</span>.
                </div>

                <div class="mb-2 p-2 bg-light border rounded">
                  <label class="form-label small fw-bold text-primary mb-1">Loại Hình Nghỉ (OFF):</label>
                                    <select id="selLoaiOffModalTuanSauRider" class="form-select form-select-sm border-primary fw-bold text-dark" onchange="window.xuLyChonLoaiOffTuanSauRider()">
                    <option value="OFF">OFF (Nghỉ cả ngày)</option>
                    <option value="OFF PICK">OFF PICK (Chỉ nghỉ đi lấy hàng)</option>
                    <option value="OFF DELI">OFF DELI (Chỉ nghỉ đi giao hàng)</option>
                    <option value="OFF PHÉP">OFF PHÉP (Phép năm)</option>
                  </select>
                  <div id="alertOffPhepTuanSauRider" class="alert alert-danger py-1 px-2 mt-2 mb-0 small fw-semibold d-none">
                    ⚠️ <b>OFF PHÉP (Phép năm):</b> Bắt buộc chụp ảnh màn hình App đã đăng ký phép và ghi rõ lí do!
                  </div>

                </div>
              </div>

              <!-- KHỐI THÔNG BÁO KHI CHỌN LÀM FULL -->
              <div id="wrapThongBaoLamFullTuanSau" class="alert alert-success border-success py-2 mb-2 d-none" style="font-size: 12.5px;">
                💪 <b>Đăng ký làm FULL tuần sau (<span id="lblRangeFullTuanSauRider">--/-- ➔ --/--</span>)</b><br>
                Bạn xác nhận đi làm đầy đủ cả 7 ngày tuần sau (0 ngày OFF).
              </div>

              <!-- KHUNG LÝ DO -->
              <div class="mb-2">
                <label class="form-label small fw-bold text-dark" id="lblLyDoModalTuanSauRider">Ghi chú / Lý do (bắt buộc nếu chọn ≥ 2 ngày hoặc ngày đặc biệt):</label>
                <textarea id="txtLyDoModalTuanSauRider" class="form-control form-control-sm" rows="2" placeholder="Nhập lý do rõ ràng..."></textarea>
              </div>

              <!-- KHUNG TẢI HÌNH ẢNH MINH CHỨNG (HIỆN KHI CHỌN >= 2 NGÀY) -->
              <div class="mb-3 p-2 rounded border border-warning bg-warning-subtle d-none" id="khungAnhMinhChungTuanSauRider">
                <label class="form-label small fw-bold text-danger mb-1">
                  <i class="bi bi-image-fill me-1"></i>Tải hình ảnh chứng minh (nếu có):
                </label>
                <input type="file" id="fileAnhMinhChungTuanSauRider" class="form-control form-control-sm border-warning" accept="image/*">
                <div class="text-muted mt-1" style="font-size: 10.5px;">Đăng ký từ 2 ngày trở lên: bắt buộc ghi rõ lý do và đính kèm ảnh minh chứng nếu có.</div>
              </div>

              <button type="button" class="btn btn-success w-100 fw-bold shadow-sm" id="btnGuiLichTuanSauRider" onclick="window.guiDangKyLichTuanSauRider()">
                <i class="bi bi-send-fill me-1"></i>Gửi Đăng Ký Lịch Tuần Sau
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalDangKyLichTuanSauRider');
    modalEl.addEventListener('hidden.bs.modal', () => { if (typeof window.anTooltipOffO === 'function') window.anTooltipOffO(); });
  }
  return modalEl;
}

window.doiCheDoDangKyTuanSauRider = function(mode) {
  window.riderNextWeekMode = mode === 'FULL' ? 'FULL' : 'OFF';
  const wrapOff = document.getElementById('wrapChonNgayOffTuanSauRider');
  const wrapFull = document.getElementById('wrapThongBaoLamFullTuanSau');
  const boxAnh = document.getElementById('khungAnhMinhChungTuanSauRider');
  const lblLyDo = document.getElementById('lblLyDoModalTuanSauRider');
  const txtLyDo = document.getElementById('txtLyDoModalTuanSauRider');
  const btnGui = document.getElementById('btnGuiLichTuanSauRider');
  const isOpen = kiemTraTrongKhungMoTuanSauVN().isOpen;

  if (window.riderNextWeekMode === 'FULL') {
    window.riderSelectedNextWeekDates = [];
    if (wrapOff) wrapOff.classList.add('d-none');
    if (wrapFull) wrapFull.classList.remove('d-none');
    if (boxAnh) boxAnh.classList.add('d-none');
    if (lblLyDo) {
      lblLyDo.className = 'form-label small fw-bold text-dark';
      lblLyDo.innerText = 'Ghi chú thêm (không bắt buộc):';
    }
    if (txtLyDo) txtLyDo.classList.remove('border-danger');
    if (btnGui && isOpen) btnGui.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i>Gửi Đăng Ký Làm FULL Tuần Sau';
  } else {
    if (wrapOff) wrapOff.classList.remove('d-none');
    if (wrapFull) wrapFull.classList.add('d-none');
    if (btnGui && isOpen) btnGui.innerHTML = '<i class="bi bi-send-fill me-1"></i>Gửi Đăng Ký Lịch Tuần Sau';
    window.renderThanhNgayModalTuanSauRider();
  }
};

window.toggleNgayTrongModalTuanSauRider = function(isoDate) {
  if (!kiemTraTrongKhungMoTuanSauVN().isOpen || window.riderNextWeekMode === 'FULL') return;
  const idx = window.riderSelectedNextWeekDates.indexOf(isoDate);
  if (idx > -1) window.riderSelectedNextWeekDates.splice(idx, 1);
  else {
    window.riderSelectedNextWeekDates.push(isoDate);
    window.riderSelectedNextWeekDates.sort();
  }
  window.renderThanhNgayModalTuanSauRider();
};
window.xuLyChonLoaiOffTuanSauRider = function() {
  const isOffPhep = (document.getElementById('selLoaiOffModalTuanSauRider')?.value || '') === 'OFF PHÉP';
  window.renderThanhNgayModalTuanSauRider();
  if (isOffPhep) {
    alert('⚠️ Nghỉ OFF PHÉP (Phép năm):\nBắt buộc chụp ảnh màn hình App đã đăng ký phép tải lên và ghi rõ lí do!');
  }
};

window.renderThanhNgayModalTuanSauRider = function() {
  const bar = document.getElementById('barModalNgayTuanSauRider');
  const lblRange = document.getElementById('lblRangeModalTuanSauRider');
  const lblRangeFull = document.getElementById('lblRangeFullTuanSauRider');
  const badgeCnt = document.getElementById('badgeCountModalTuanSauRider');
  const boxAnh = document.getElementById('khungAnhMinhChungTuanSauRider');
  const lblLyDo = document.getElementById('lblLyDoModalTuanSauRider');
  const txtLyDo = document.getElementById('txtLyDoModalTuanSauRider');
  if (!bar) return;

  const days = lay7NgayTuanSauChuan();
  const isOpen = kiemTraTrongKhungMoTuanSauVN().isOpen;
  const pickedCount = window.riderSelectedNextWeekDates.length;
  const rangeStr = days.length === 7 ? `${days[0].dateStr} ➔ ${days[6].dateStr}` : '--/-- ➔ --/--';

  if (lblRange) lblRange.innerText = rangeStr;
  if (lblRangeFull) lblRangeFull.innerText = rangeStr;
  if (badgeCnt) badgeCnt.innerText = `Đã chọn: ${pickedCount} ngày`;

    const isOffPhep = window.riderNextWeekMode === 'OFF' && (document.getElementById('selLoaiOffModalTuanSauRider')?.value || '') === 'OFF PHÉP';
  const myExistingDates = (window._riderNextWeekSlotInfo && Array.isArray(window._riderNextWeekSlotInfo.myExistingNextWeekDates))
    ? window._riderNextWeekSlotInfo.myExistingNextWeekDates
    : [];
  const totalCumulativeWeekDays = pickedCount + myExistingDates.length;
  const isTwoOrMore = window.riderNextWeekMode === 'OFF' && (pickedCount >= 2 || (pickedCount >= 1 && totalCumulativeWeekDays >= 2));
  const slotConflicts = window.riderNextWeekMode === 'OFF' ? layDanhSachTrungSlotChoCacNgayDaChon() : [];
  const hasSlotConflict = slotConflicts.length > 0;
  const needProof = isTwoOrMore || isOffPhep || hasSlotConflict;

  const alertPhepNW = document.getElementById('alertOffPhepTuanSauRider');
  if (alertPhepNW) alertPhepNW.classList.toggle('d-none', !isOffPhep);

  const alertTrungEl = document.getElementById('alertTrungSlotTuanSauRider');
  if (alertTrungEl) {
    const warnParts = [];
    if (hasSlotConflict) {
      slotConflicts.forEach(cf => {
        const firstHolder = cf.holders[0];
        const namesList = cf.holders.map(h =>
          `<b>${escapeHtmlOffTip(h.riderName)} (${escapeHtmlOffTip(h.riderId)})</b>${h.phuongDeli ? ` • P.${escapeHtmlOffTip(h.phuongDeli)}` : ''} <span class="badge ${h.status === 'Đã duyệt' ? 'bg-danger' : 'bg-warning text-dark'}" style="font-size:9.5px;">${escapeHtmlOffTip(h.status)}</span>`
        ).join('; ');
        warnParts.push(`⚠️ <b>Trùng ngày ${cf.day.thu} (${cf.day.dateStr}):</b> Bạn đã đăng ký <b>SAU</b> Rider ${namesList}${firstHolder?.timestamp && firstHolder.status === 'Chờ duyệt' ? ` (gửi lúc ${escapeHtmlOffTip(firstHolder.timestamp)})` : ''}.<br>👉 <b>Vui lòng ghi rõ lý do + tải ảnh bằng chứng (nếu có)</b> để FTE xem xét!`);
      });
    }
    if (isTwoOrMore) {
      warnParts.push(myExistingDates.length > 0
        ? `⚠️ <b>Vượt giới hạn 1 ngày OFF/tuần (Chặn tách đơn):</b> Bạn đã có <b>${myExistingDates.length} ngày</b> (${myExistingDates.join(', ')}) + chọn thêm <b>${pickedCount} ngày</b> = tổng <b>${totalCumulativeWeekDays} ngày/tuần</b> — bắt buộc ghi rõ lý do + bằng chứng (nếu có).`
        : `⚠️ <b>Vượt giới hạn 1 ngày OFF/tuần:</b> Bạn đang chọn <b>${pickedCount} ngày</b> — vui lòng ghi rõ lý do + đính kèm bằng chứng (nếu có).`);
    }
    if (warnParts.length > 0) {
      alertTrungEl.innerHTML = warnParts.join('<hr class="my-1 border-danger-subtle">');
      alertTrungEl.classList.remove('d-none');
    } else {
      alertTrungEl.innerHTML = '';
      alertTrungEl.classList.add('d-none');
    }
  }

  if (boxAnh) {
    boxAnh.classList.toggle('d-none', !needProof);
    const lblAnhNW = boxAnh.querySelector('label');
    if (lblAnhNW) {
      lblAnhNW.innerHTML = isOffPhep
        ? '<i class="bi bi-camera-fill me-1"></i>Ảnh chụp màn hình App đã đăng ký phép (BẮT BUỘC):'
        : (hasSlotConflict
          ? '<i class="bi bi-image-fill me-1"></i>Tải ảnh bằng chứng bổ sung khi đăng ký trùng ngày (nếu có):'
          : '<i class="bi bi-image-fill me-1"></i>Tải hình ảnh chứng minh (nếu có):');
    }
  }
  if (lblLyDo && window.riderNextWeekMode === 'OFF') {
    if (isOffPhep) {
      lblLyDo.className = 'form-label small fw-bold text-danger';
      lblLyDo.innerHTML = '⚠️ Lý do nghỉ OFF PHÉP (BẮT BUỘC ghi rõ + đính kèm ảnh màn hình App đã đăng ký phép):';
    } else if (hasSlotConflict) {
      lblLyDo.className = 'form-label small fw-bold text-danger';
      lblLyDo.innerHTML = '⚠️ Lý do xin nghỉ TRÙNG NGÀY (BẮT BUỘC ghi rõ vì bạn đăng ký sau Rider khác):';
    } else if (isTwoOrMore) {
      lblLyDo.className = 'form-label small fw-bold text-danger';
      lblLyDo.innerHTML = '⚠️ Lý do nghỉ (BẮT BUỘC nhập rõ vì vượt mức 1 ngày OFF/tuần):';
    } else {
      lblLyDo.className = 'form-label small fw-bold text-dark';
      lblLyDo.innerText = 'Ghi chú / Lý do (bắt buộc nếu trùng ngày, chọn ≥ 2 ngày hoặc ngày đặc biệt):';
    }
  }
  if (txtLyDo) txtLyDo.classList.toggle('border-danger', needProof);


  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  const rdInfo = user && Array.isArray(ridersData)
    ? ridersData.find(r => String(r.id).trim() === String(user.id).trim())
    : null;

  bar.innerHTML = days.map(d => {
    const isPicked = window.riderSelectedNextWeekDates.includes(d.iso);
    const dacBiet = kiemTraNgayDacBiet(d.dateStr, d.thu);

    let alreadySheetOff = false;
    let sheetValStr = '';
    if (rdInfo && rdInfo.dailySchedule) {
      for (const k of Object.keys(rdInfo.dailySchedule)) {
        if (k.startsWith(d.dateStr) && String(rdInfo.dailySchedule[k] || '').toLowerCase().includes('off')) {
          alreadySheetOff = true;
          sheetValStr = String(rdInfo.dailySchedule[k]).trim();
          break;
        }
      }
    }

    const slotHolders = (window._riderNextWeekSlotInfo?.slotsByDate?.[d.dateStr]) || [];
    const hasPeerBooked = slotHolders.length > 0;

    let btnCls = 'btn-outline-secondary bg-white text-dark';
    if (isPicked) btnCls = 'btn-danger text-white border-primary border-2 shadow-sm';
    else if (alreadySheetOff) btnCls = 'btn-danger text-white opacity-75';
    else if (hasPeerBooked) btnCls = 'btn-outline-danger bg-danger-subtle text-dark';
    else if (dacBiet) btnCls = 'btn-outline-warning text-dark bg-warning-subtle';

    const specDot = dacBiet
      ? `<span class="position-absolute top-0 end-0 translate-middle-y badge rounded-pill bg-warning text-dark" style="font-size:8px; padding:1px 3px;">!</span>`
      : '';
    const slotSubHtml = hasPeerBooked
      ? `<div class="mt-1"><span class="badge ${isPicked ? 'bg-warning text-dark' : 'bg-danger'}" style="font-size:8px; padding:1px 4px;">Đã ĐK (${slotHolders.length})</span></div>`
      : (window._riderNextWeekSlotInfo ? `<div style="font-size:8.5px; color:${isPicked ? '#fef08a' : '#16a34a'}; font-weight:700;">Trống</div>` : '');

        const tk = `rd_nw_${d.iso}`;
    const det = (rdInfo && rdInfo.offDetails && rdInfo.offDetails[d.dateStr]) || {};
    const cleanDetFteRd = window.chuanHoaTenFteChiTenClient(det.nguoiDien || '');
    const isOffPhep = String(det.loai || '').toUpperCase().includes('PHÉP') || String(det.loai || '').toUpperCase().includes('PHEP');
    const peerTipStr = hasPeerBooked
      ? `⚠️ Đã có Rider ĐK trước: ${slotHolders.map(h => `${h.riderName} (${h.riderId} - ${h.status})`).join(', ')}`
      : '';
    window._previewTooltipDataMap[tk] = {
      title: `📅 ${d.thu} (${d.dateStr}) • ${isPicked ? 'Đã chọn nghỉ (chờ gửi)' : (alreadySheetOff ? (isOffPhep ? 'Đơn xin OFF PHÉP đã được duyệt' : 'Đã có lịch OFF trên Sheet') : (hasPeerBooked ? 'Đã có người chung nhóm/phường ĐK' : 'Slot còn trống'))}`,
      titleColor: isPicked ? '#fda4af' : (hasPeerBooked ? '#fb923c' : (alreadySheetOff && isOffPhep ? '#4ade80' : (dacBiet ? '#fbbf24' : '#38bdf8'))),
      loai: alreadySheetOff ? (isOffPhep ? 'OFF PHÉP (Phép năm) — Đã duyệt' : sheetValStr) : (hasPeerBooked ? `Đã hết slot chuẩn (${slotHolders.length} RD)` : (dacBiet ? dacBiet.label : 'Slot trống')),
      loaiColor: (alreadySheetOff && isOffPhep) || dacBiet || hasPeerBooked ? '#fde047' : '#e2e8f0',
      lyDo: peerTipStr || (alreadySheetOff ? (det.lyDo || 'Đã điền trên hệ thống') : (isPicked ? 'Bấm lần nữa để bỏ chọn' : 'Bấm vào để chọn ngày OFF')),
      extra: hasPeerBooked
        ? 'Nếu chọn ngày này bắt buộc ghi rõ lý do + bằng chứng (nếu có)'
        : (alreadySheetOff && cleanDetFteRd
          ? `✅ Duyệt bởi: ${cleanDetFteRd}${det.thoiGian ? ' • ' + det.thoiGian : ''}`
          : (dacBiet ? '⚠️ Ngày hạn chế OFF — bắt buộc ghi lý do' : ''))
    };

    return `
      <button type="button" class="btn ${btnCls} position-relative p-1 text-center flex-fill"
              style="font-size: 11px; min-width: 52px; line-height: 1.2;"
              ${isOpen ? '' : 'disabled'}
              onmouseenter="window.hienTooltipPreviewTheoKey(event, '${tk}')"
              onmousemove="window.diChuyenTooltipOffO(event)"
              onmouseleave="window.anTooltipOffO()"
              onclick="window.anTooltipOffO(); window.toggleNgayTrongModalTuanSauRider('${d.iso}')">
        ${d.thuNgan}<br><span class="fw-bold">${d.dateStr}${isPicked ? ' *' : ''}</span>${slotSubHtml}${specDot}
      </button>`;
  }).join('');
};

window.moModalDangKyLichTuanSauRider = function(preselectIsos = [], redirectBannerText = '') {
  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  if (!user || user.role !== 'RIDER') { alert('Chỉ Rider mới có thể sử dụng chức năng này!'); return; }

  const st = kiemTraTrongKhungMoTuanSauVN();
  const days = lay7NgayTuanSauChuan();
  const validIsoSet = new Set(days.map(d => d.iso));
  const rangeTxt = days.length === 7 ? `${days[0].dateStr} ➔ ${days[6].dateStr}` : '';

  const modalEl = damBaoModalDangKyTuanSauRider();
  window.riderSelectedNextWeekDates = (Array.isArray(preselectIsos) && st.isOpen)
    ? [...new Set(preselectIsos.filter(iso => validIsoSet.has(iso)))].sort()
    : [];
  window.riderNextWeekMode = 'OFF';
  window.editingOffRowIndex = null;

  const radOff = document.getElementById('radNextWeekOff');
  const radFull = document.getElementById('radNextWeekFull');
  if (radOff) { radOff.checked = true; radOff.disabled = !st.isOpen; }
  if (radFull) { radFull.checked = false; radFull.disabled = !st.isOpen; }

  const subEl = document.getElementById('subModalTuanSauRider');
  const alertEl = document.getElementById('alertTrangThaiMoTuanSauModal');
  const btnGui = document.getElementById('btnGuiLichTuanSauRider');
  const txtLyDo = document.getElementById('txtLyDoModalTuanSauRider');
  const fileAnh = document.getElementById('fileAnhMinhChungTuanSauRider');

  if (subEl) subEl.innerText = `Tuần áp dụng: ${rangeTxt}`;
  const lblNhomRider = document.getElementById('lblTenNhomTrongModalTuanSauRider');
  if (lblNhomRider) {
    const myRdInfo = Array.isArray(ridersData)
      ? ridersData.find(r => String(r.id).trim() === String(user.id).trim())
      : null;
    const myGroupTxt = myRdInfo ? chuanHoaTenNhomPreview(myRdInfo) : '';
    lblNhomRider.innerText = myGroupTxt
      ? `Nhóm: ${myGroupTxt} • Bấm xem đơn đã duyệt & chờ duyệt`
      : 'Xem các đơn đã duyệt & chờ duyệt của Rider chung nhóm';
  }

  if (txtLyDo) txtLyDo.value = '';
  if (fileAnh) fileAnh.value = '';
  const selLoaiNW = document.getElementById('selLoaiOffModalTuanSauRider');
  if (selLoaiNW) selLoaiNW.value = 'OFF';

  if (st.isOpen) {
    if (alertEl) {
      alertEl.className = st.isDemoBypass ? 'alert alert-primary py-2 small mb-2' : 'alert alert-success py-2 small mb-2';
      const redirectLine = redirectBannerText ? `<div class="mt-1 pt-1 border-top border-primary-subtle fw-semibold">${escapeHtmlOffTip(redirectBannerText)}</div>` : '';
      alertEl.innerHTML = st.isDemoBypass
        ? `🧪 <b>CHẾ ĐỘ SANDBOX TEST (ACC 999999):</b> Cổng đăng ký tuần sau đang MỞ để test (không ghi Sheet thật). Với Rider thật, hệ thống vẫn khóa đúng khung <b>Thứ 5 → Thứ 7</b>.${redirectLine}`
        : `✅ <b>Đang trong thời gian mở đăng ký</b> (${st.tenThu}) — Cổng mở từ <b>Thứ 5</b> đến hết <b>Thứ 7 (23:59)</b>.${redirectLine}`;
    }
    if (btnGui) { btnGui.disabled = false; btnGui.innerHTML = '<i class="bi bi-send-fill me-1"></i>Gửi Đăng Ký Lịch Tuần Sau'; }
  } else if (st.mode === 'SUNDAY_CLOSED') {
    if (alertEl) {
      alertEl.className = 'alert alert-warning border-danger py-2 small mb-2 text-dark';
      alertEl.innerHTML = `⚠️ <b class="text-danger">Đã chốt xong lịch tuần sau!</b> (Hôm nay là ${st.tenThu}). Nếu bạn có việc cần nghỉ tuần sau, hãy dùng mục <b>Đăng ký OFF</b> để gửi đơn và <b>liên hệ Phúc Anh</b> để được duyệt.`;
    }
    if (btnGui) { btnGui.disabled = true; btnGui.innerHTML = '<i class="bi bi-lock-fill me-1"></i>Đã chốt lịch tuần sau (Liên hệ Phúc Anh)'; }
  } else {
    if (alertEl) {
      alertEl.className = 'alert alert-danger py-2 small mb-2';
      alertEl.innerHTML = `🔒 <b>Chưa tới thời gian mở cổng đăng ký!</b> (Hôm nay là ${st.tenThu}). Cổng chỉ mở từ <b>Thứ 5 đến hết Thứ 7 hằng tuần</b> — bạn vui lòng đợi tới ngày mở cổng đăng ký.`;
    }
    if (btnGui) { btnGui.disabled = true; btnGui.innerHTML = '<i class="bi bi-lock-fill me-1"></i>Cổng đăng ký đang đóng (Mở T5 → T7)'; }
  }

  window.doiCheDoDangKyTuanSauRider('OFF');
  bootstrap.Modal.getOrCreateInstance(modalEl).show();
  taiSlotNhomTuanSauChoRider();
};

window.guiDangKyLichTuanSauRider = async function() {
  const st = kiemTraTrongKhungMoTuanSauVN();
  if (!st.isOpen) {
    kv2Notify('🔒 Cổng đăng ký lịch tuần sau chỉ mở từ Thứ 5 đến hết Thứ 7 hằng tuần!', 'danger', 4800);
    return;
  }

  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  if (!user) return kv2Notify('Không tìm thấy tài khoản Rider!', 'danger');

  const days = lay7NgayTuanSauChuan();
  const rangeTxt = days.length === 7 ? `${days[0].dateStr} ➔ ${days[6].dateStr}` : '';
  let lydo = (document.getElementById('txtLyDoModalTuanSauRider')?.value || '').trim();

  // TRƯỜNG HỢP 1: ĐĂNG KÝ LÀM FULL TUẦN SAU
  if (window.riderNextWeekMode === 'FULL') {
    const lydoFinal = lydo ? `Đăng ký làm FULL tuần sau — ${lydo}` : 'Đăng ký làm FULL tuần sau';
    pendingXinOffSubmission = {
      endpoint: `${window.API_BASE}/xin-off/create`,
      userId: user.id,
      closeNextWeekModal: true,
      bodyData: {
        riderId: user.id,
        riderName: user.name,
        ngayBatDau: days[0]?.iso || '',
        ngayKetThuc: days[6]?.iso || '',
        selectedDates: [],
        tongNgay: 0,
        lyDo: `[LÀM FULL] ${lydoFinal}`,
        hinhAnhBase64: '',
        isWeeklyNextWeek: true,
        isFullWeek: true
      }
    };

    const bodyConfirm = document.getElementById('bodyXacNhanGuiXinOff');
    if (bodyConfirm) {
      bodyConfirm.innerHTML = `
        <table class="table table-sm table-bordered mb-0" style="font-size:13px;">
          <tbody>
            <tr><th class="bg-light text-start" style="width:36%;">Mã Rider / Họ Tên:</th><td class="text-start fw-bold text-primary">${user.id} — ${user.name}</td></tr>
            <tr><th class="bg-light text-start">Hình thức:</th><td class="text-start"><span class="badge bg-success">💪 Đăng ký làm FULL tuần sau</span></td></tr>
            <tr><th class="bg-light text-start">Tuần áp dụng:</th><td class="text-start fw-bold text-success">${rangeTxt} (0 ngày OFF)</td></tr>
            <tr><th class="bg-light text-start">Ghi chú:</th><td class="text-start">${escapeHtmlOffTip(lydoFinal)}</td></tr>
          </tbody>
        </table>`;
    }
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalXacNhanGuiXinOff')).show();
    return;
  }

  // TRƯỜNG HỢP 2: ĐĂNG KÝ NGÀY OFF TUẦN SAU
  const pickedIsos = [...(window.riderSelectedNextWeekDates || [])].sort();
  if (pickedIsos.length === 0) {
    kv2Notify('Vui lòng bấm chọn ít nhất 1 ngày muốn OFF hoặc chuyển sang mục "Đăng ký làm FULL tuần"!', 'warning');
    return;
  }

  const loaiOffRider = document.getElementById('selLoaiOffModalTuanSauRider')?.value || 'OFF';
  const isOffPhep = loaiOffRider === 'OFF PHÉP';
  const slotConflicts = layDanhSachTrungSlotChoCacNgayDaChon();
  const hasSlotConflict = slotConflicts.length > 0;

  if (isOffPhep && lydo.length < 3) {
    kv2Notify('⚠️ Nghỉ OFF PHÉP (Phép năm): Bắt buộc ghi rõ lí do trước khi gửi!', 'warning');
    document.getElementById('txtLyDoModalTuanSauRider')?.focus();
    return;
  }
  if (hasSlotConflict && lydo.length < 5) {
    const cfFirst = slotConflicts[0];
    const hFirst = cfFirst.holders[0];
    kv2Notify(`⚠️ Trùng ngày OFF (${cfFirst.day.dateStr}) sau Rider ${hFirst.riderName} (${hFirst.riderId}). Vui lòng ghi rõ lý do (>=5 ký tự)!`, 'warning', 5400);
    document.getElementById('txtLyDoModalTuanSauRider')?.focus();
    return;
  }
  const myExistingDatesNW = (window._riderNextWeekSlotInfo && Array.isArray(window._riderNextWeekSlotInfo.myExistingNextWeekDates))
    ? window._riderNextWeekSlotInfo.myExistingNextWeekDates
    : [];
  const totalCumulativeNW = pickedIsos.length + myExistingDatesNW.length;
  if ((pickedIsos.length >= 2 || totalCumulativeNW >= 2) && lydo.length < 5) {
    kv2Notify(myExistingDatesNW.length > 0
      ? `⚠️ Bạn đã có đơn OFF tuần sau (${myExistingDatesNW.join(', ')}), tổng thành ${totalCumulativeNW} ngày/tuần. Vui lòng nhập rõ lý do (>=5 ký tự)!`
      : '⚠️ Quy định nhóm tiêu chuẩn 1 ngày OFF/tuần! Chọn từ 2 ngày trở lên bắt buộc nhập rõ lý do!', 'warning', 5400);
    document.getElementById('txtLyDoModalTuanSauRider')?.focus();
    return;
  }

  const nextWeekMap = {};
  days.forEach(d => { nextWeekMap[d.iso] = d; });
  const specialHits = pickedIsos
    .map(iso => nextWeekMap[iso])
    .filter(Boolean)
    .map(d => ({ d, spec: kiemTraNgayDacBiet(d.dateStr, d.thu) }))
    .filter(x => x.spec);

  if (specialHits.length > 0 && !lydo) {
    kv2Notify(`⚠️ Ngày ${specialHits[0].d.dateStr} là ngày đặc biệt (${specialHits[0].spec.label}). Vui lòng nhập rõ lý do trước khi gửi!`, 'warning');
    document.getElementById('txtLyDoModalTuanSauRider')?.focus();
    return;
  }
  if (!lydo) lydo = 'Đăng ký lịch OFF tuần sau';

  // Đọc & nén ảnh minh chứng (bắt buộc nếu chọn OFF PHÉP; đính kèm nếu trùng slot hoặc chọn >= 2 ngày)
  let base64Img = '';
  const fileInput = document.getElementById('fileAnhMinhChungTuanSauRider');
  const file = ((pickedIsos.length >= 2 || isOffPhep || hasSlotConflict) && fileInput && fileInput.files) ? fileInput.files[0] : null;
  if (isOffPhep && !file) {
    kv2Notify('⚠️ Nghỉ OFF PHÉP (Phép năm): Bắt buộc chụp và tải lên Ảnh màn hình App đã đăng ký phép!', 'warning', 5000);
    return;
  }

    if (file) {
    base64Img = await nenAnhMinhChungSacNet(file);
  }

  const conflictTagStr = hasSlotConflict
    ? ` [TRÙNG SLOT - ĐK SAU ${slotConflicts.map(cf => `${cf.day.dateStr}: ${cf.holders.map(h => `${h.riderName}(${h.riderId})`).join(',')}`).join(' | ')}]`
    : '';
  const lydoGuiServer = `[${loaiOffRider}] ${lydo}${conflictTagStr}`;


    const ngayHienThi = pickedIsos.map(iso => {
    const info = nextWeekMap[iso];
    return info ? `${info.dateStr} (${info.thu})` : dinhDangNgayKemThuISO(iso);
  }).join(', ');


  pendingXinOffSubmission = {
    endpoint: `${window.API_BASE}/xin-off/create`,
    userId: user.id,
    closeNextWeekModal: true,
    bodyData: {
      riderId: user.id,
      riderName: user.name,
      ngayBatDau: pickedIsos[0],
      ngayKetThuc: pickedIsos[pickedIsos.length - 1],
      selectedDates: pickedIsos,
      tongNgay: pickedIsos.length,
      lyDo: lydoGuiServer,
      hinhAnhBase64: base64Img,
      isWeeklyNextWeek: true,
      isFullWeek: false
    }
  };

  const bodyConfirm = document.getElementById('bodyXacNhanGuiXinOff');
  if (bodyConfirm) {
    bodyConfirm.innerHTML = `
      <table class="table table-sm table-bordered mb-0" style="font-size:13px;">
        <tbody>
          <tr><th class="bg-light text-start" style="width:36%;">Mã Rider / Họ Tên:</th><td class="text-start fw-bold text-primary">${user.id} — ${user.name}</td></tr>
          <tr><th class="bg-light text-start">Hình thức:</th><td class="text-start"><span class="badge bg-success">Đăng ký lịch OFF tuần sau</span> <span class="badge bg-danger ms-1">${loaiOffRider}</span></td></tr>
          <tr><th class="bg-light text-start">Ngày đã chọn:</th><td class="text-start fw-bold text-danger">${ngayHienThi} (${pickedIsos.length} ngày)</td></tr>
          <tr><th class="bg-light text-start">Lý do nghỉ:</th><td class="text-start">${escapeHtmlOffTip(lydo)}</td></tr>
          <tr><th class="bg-light text-start">Ảnh minh chứng:</th><td class="text-start">${base64Img ? '<span class="text-success fw-bold">✅ Đã đính kèm ảnh</span>' : '<span class="text-muted">Không có</span>'}</td></tr>
        </tbody>
      </table>`;
  }
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalXacNhanGuiXinOff')).show();
};

// =======================================================================
// ======= POPUP XEM TỔNG QUAN LỊCH OFF NHÓM CỦA RIDER (TUẦN SAU) ========
// =======================================================================

window._riderGroupOverviewPendingCache = [];
window._riderGroupOverviewFilterMode = 'ALL'; // 'ALL' | 'ACTIVE' | 'ME'
window._riderGroupOverviewDayFilter = ''; // '' or 'DD/MM'

function layGiaTriLichSheetTheoDDMM(rd, ddmm) {
  if (!rd || !rd.dailySchedule) return '';
  if (rd.dailySchedule[ddmm] !== undefined) return String(rd.dailySchedule[ddmm] || '').trim();
  const hitKey = Object.keys(rd.dailySchedule).find(k => String(k).startsWith(ddmm));
  return hitKey ? String(rd.dailySchedule[hitKey] || '').trim() : '';
}

function damBaoModalTongQuanNhomRider() {
  let modalEl = document.getElementById('modalTongQuanNhomTuanSauRider');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalTongQuanNhomTuanSauRider" tabindex="-1" aria-hidden="true" style="z-index: 1085; background: rgba(15,23,42,0.55);">
        <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable" style="max-width: 96vw;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 18px; overflow: hidden;">
            <div class="modal-header text-white py-2 px-3" style="background: linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%);">
              <div style="min-width:0;">
                <h6 class="modal-title fw-bold mb-0 text-truncate" id="titleModalTongQuanNhomRider" style="font-size:0.94rem;">
                  <i class="bi bi-people-fill text-warning me-1"></i>TỔNG QUAN LỊCH OFF NHÓM
                </h6>
                <div class="small opacity-75 text-truncate" id="subModalTongQuanNhomRider" style="font-size: 11px;"></div>
              </div>
              <button type="button" class="btn-close btn-close-white m-0 ms-2" onclick="window.dongModalTongQuanNhomRider()"></button>
            </div>

            <div class="px-2 px-md-3 py-2 bg-white border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div id="barChipTongQuanNhomRider" class="d-flex flex-wrap gap-1"></div>
              <button type="button" class="btn btn-xs btn-outline-primary fw-bold py-1 px-2" style="font-size:11px;" onclick="window.moModalTongQuanLichOffNhomRider(true)">
                <i class="bi bi-arrow-clockwise me-1"></i>Tải lại
              </button>
            </div>

            <div class="modal-body p-2 p-md-3 bg-light" id="bodyModalTongQuanNhomRider" style="max-height: 70vh;">
              <div class="text-center py-4 text-muted">
                <span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải lịch nhóm của bạn...
              </div>
            </div>

            <div class="modal-footer bg-white border-top py-2 px-3 d-flex justify-content-between align-items-center">
              <div class="small text-muted" id="footerModalTongQuanNhomRider" style="font-size:11.5px;"></div>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" onclick="window.dongModalTongQuanNhomRider()">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalTongQuanNhomTuanSauRider');
  }
  return modalEl;
}

window.chonLocTongQuanNhomRider = function(mode) {
  window._riderGroupOverviewFilterMode = mode || 'ALL';
  window.renderTongQuanLichOffNhomRider();
};

window.chonNgayLocTongQuanNhomRider = function(ddmm) {
  window._riderGroupOverviewDayFilter = (window._riderGroupOverviewDayFilter === ddmm) ? '' : ddmm;
  window.renderTongQuanLichOffNhomRider();
};

window.dongModalTongQuanNhomRider = function() {
  const modalEl = document.getElementById('modalTongQuanNhomTuanSauRider');
  if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
  if (document.getElementById('modalDangKyLichTuanSauRider')?.classList.contains('show')) {
    setTimeout(() => document.body.classList.add('modal-open'), 150);
  }
};

window.moModalTongQuanLichOffNhomRider = async function(isRefreshOnly = false) {
  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  if (!user) { alert('Không tìm thấy thông tin tài khoản Rider!'); return; }

  const modalEl = damBaoModalTongQuanNhomRider();
  const bodyEl = document.getElementById('bodyModalTongQuanNhomRider');
  if (!isRefreshOnly) {
    window._riderGroupOverviewFilterMode = 'ALL';
    window._riderGroupOverviewDayFilter = '';
    bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: false }).show();
  }
  if (bodyEl) {
    bodyEl.innerHTML = '<div class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải tổng quan lịch OFF nhóm của bạn...</div>';
  }

  try {
    if ((!ridersData || ridersData.length === 0 || isRefreshOnly) && typeof loadRiderData === 'function') {
      await loadRiderData(isRefreshOnly);
    }
    const res = await fetch(`${API_BASE}/xin-off/group-next-week`, { credentials: 'same-origin' });
    const data = await res.json();
    window._riderNextWeekSlotInfo = (data && data.success) ? data : window._riderNextWeekSlotInfo;
    window._riderGroupOverviewPendingCache = (data && data.success && Array.isArray(data.groupPendingList)) ? data.groupPendingList : [];
    window.renderTongQuanLichOffNhomRider();
  } catch (err) {
    if (bodyEl) bodyEl.innerHTML = `<div class="alert alert-danger m-2">❌ Lỗi tải dữ liệu nhóm: ${err.message}</div>`;
  }
};

window.renderTongQuanLichOffNhomRider = function() {
  const bodyEl = document.getElementById('bodyModalTongQuanNhomRider');
  const titleEl = document.getElementById('titleModalTongQuanNhomRider');
  const subEl = document.getElementById('subModalTongQuanNhomRider');
  const footerEl = document.getElementById('footerModalTongQuanNhomRider');
  const chipBar = document.getElementById('barChipTongQuanNhomRider');
  if (!bodyEl) return;

  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  const myId = String(user?.id || '').trim();

  const myRd = (ridersData || []).find(r => String(r.id).trim() === myId);
  if (!myRd) {
    bodyEl.innerHTML = '<div class="alert alert-warning m-2">Không tìm thấy thông tin nhóm của bạn trong danh sách nhân sự KV2.</div>';
    return;
  }

  const myGroupName = chuanHoaTenNhomPreview(myRd);
  const weekDays = lay7NgayTuanSauChuan();
  const weekDDMMSet = new Set(weekDays.map(d => d.dateStr));
  const rangeTxt = weekDays.length === 7 ? `${weekDays[0].dateStr} ➔ ${weekDays[6].dateStr}` : '';

  if (titleEl) {
    titleEl.innerHTML = `<i class="bi bi-people-fill text-warning me-1"></i>LỊCH NHÓM TUẦN SAU: ${escapeHtmlOffTip(myGroupName)}`;
  }

  const pendingByRider = {};
  (window._riderGroupOverviewPendingCache || []).forEach(req => {
    const rId = String(req.riderId || '').trim();
    const isFullReq = String(req.ngayNghi || '').toUpperCase().startsWith('FULL') ||
                      String(req.lyDo || '').toUpperCase().includes('[LÀM FULL]');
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

    const matchLoai = String(req.lyDo || '').match(/^\[(.*?)\]\s*(.*)$/);
    const loaiReq = isFullReq ? 'FULL' : (matchLoai ? matchLoai[1].trim() : 'OFF');
    if (!pendingByRider[rId]) pendingByRider[rId] = [];
    pendingByRider[rId].push({ ...req, isFullReq, inWeekDates, loaiReq });
  });

  const groupRiders = (ridersData || [])
    .filter(rd => chuanHoaTenNhomPreview(rd) === myGroupName)
    .sort((a, b) => {
      if (String(a.id).trim() === myId) return -1;
      if (String(b.id).trim() === myId) return 1;
      const cmpW = soSanhPhuongPreview(a, b);
      if (cmpW !== 0) return cmpW;
      return (a.name || '').localeCompare(b.name || '', 'vi');
    });

  const dayTotals = Array(weekDays.length).fill(0);
  const dayApprovedTotals = Array(weekDays.length).fill(0);
  const dayPendingTotals = Array(weekDays.length).fill(0);
  let totalPendingReqs = 0;
  let totalApprovedRiders = 0;

  const entries = groupRiders.map(rd => {
    const rId = String(rd.id).trim();
    const reqs = pendingByRider[rId] || [];
    const fullReq = reqs.find(rq => rq.isFullReq);

    const approvedOffDates = [];
    const activeDaySet = new Set();
    const dayPills = [];

    weekDays.forEach((wd, dIdx) => {
      const sv = layGiaTriLichSheetTheoDDMM(rd, wd.dateStr);
      const isSheetOff = sv.toLowerCase().includes('off');
      const matchingReq = reqs.find(rq => !rq.isFullReq && rq.inWeekDates.includes(wd.dateStr));
      if (isSheetOff) {
        approvedOffDates.push(wd.dateStr);
        dayApprovedTotals[dIdx]++;
        activeDaySet.add(wd.dateStr);
      }
      if (matchingReq) {
        dayPendingTotals[dIdx]++;
        activeDaySet.add(wd.dateStr);
      }
      if (isSheetOff || matchingReq) dayTotals[dIdx]++;

      if (matchingReq) {
        dayPills.push({ ddmm: wd.dateStr, thuNgan: wd.thuNgan, type: 'PENDING', label: `${wd.thuNgan} ${wd.dateStr} • Chờ (${matchingReq.loaiReq})` });
      } else if (isSheetOff) {
        dayPills.push({ ddmm: wd.dateStr, thuNgan: wd.thuNgan, type: 'APPROVED', label: `${wd.thuNgan} ${wd.dateStr} • ${sv}` });
      }
    });

    const hasApprovedFull = approvedOffDates.length === 0 &&
      weekDays.some(wd => rd.approvedFullDays && rd.approvedFullDays[wd.dateStr]);

    if (reqs.length > 0) totalPendingReqs += reqs.length;
    if (approvedOffDates.length > 0 || hasApprovedFull) totalApprovedRiders++;

    return {
      rd,
      isMe: rId === myId,
      reqs,
      fullReq,
      approvedOffDates,
      hasApprovedFull,
      activeDaySet,
      dayPills,
      hasAnyRecord: reqs.length > 0 || approvedOffDates.length > 0 || hasApprovedFull
    };
  });

  if (subEl) {
    subEl.innerText = `Tuần ${rangeTxt} • ${groupRiders.length} RD • ${totalApprovedRiders} đã duyệt • ${totalPendingReqs} chờ duyệt`;
  }

  const activeCnt = entries.filter(e => e.hasAnyRecord).length;
  if (chipBar) {
    const fMode = window._riderGroupOverviewFilterMode || 'ALL';
    const mk = (k, lbl, cnt, tone) => `
      <button type="button" class="kv2-chip ${tone} ${fMode === k ? 'is-active' : ''}" onclick="window.chonLocTongQuanNhomRider('${k}')">
        ${lbl}${cnt !== null ? ` <span class="badge bg-secondary ms-1">${cnt}</span>` : ''}
      </button>`;
    chipBar.innerHTML = [
      mk('ALL', 'Tất cả nhóm', entries.length, ''),
      mk('ACTIVE', '📌 Có lịch OFF/FULL', activeCnt, 'chip-amber'),
      mk('ME', '👤 Chỉ tôi', null, 'chip-blue')
    ].join('');
  }

  const selDay = window._riderGroupOverviewDayFilter || '';
  const fMode = window._riderGroupOverviewFilterMode || 'ALL';
  let shownEntries = entries.filter(e => {
    if (fMode === 'ACTIVE' && !e.hasAnyRecord && !e.isMe) return false;
    if (fMode === 'ME' && !e.isMe) return false;
    if (selDay && !e.activeDaySet.has(selDay)) return false;
    return true;
  });

  // Đẩy người có lịch OFF/chờ duyệt lên trên cho dễ review
  shownEntries = [...shownEntries].sort((a, b) => {
    if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
    if (a.hasAnyRecord !== b.hasAnyRecord) return a.hasAnyRecord ? -1 : 1;
    return 0;
  });

  if (footerEl) {
    footerEl.innerText = `Hiển thị ${shownEntries.length}/${groupRiders.length} Rider${selDay ? ` • Đang lọc ngày ${selDay}` : ''}`;
  }

  // 1. DẢI TỔNG QUAN 7 NGÀY TUẦN SAU (BẤM VÀO 1 NGÀY ĐỂ LỌC NHANH)
  const daySummaryGridHtml = `
    <div class="bg-white rounded-3 border shadow-sm p-2 mb-2">
      <div class="d-flex justify-content-between align-items-center mb-1">
        <span class="fw-bold text-dark" style="font-size:11.5px;"><i class="bi bi-calendar-week text-primary me-1"></i>Tổng quan 7 ngày tuần sau (chạm 1 ngày để lọc)</span>
        ${selDay ? `<button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:10px;" onclick="window.chonNgayLocTongQuanNhomRider('')">Bỏ lọc ${selDay}</button>` : ''}
      </div>
      <div style="display:grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px;">
        ${weekDays.map((wd, dIdx) => {
          const tot = dayTotals[dIdx];
          const pCnt = dayPendingTotals[dIdx];
          const isPickedDay = selDay === wd.dateStr;
          const spec = kiemTraNgayDacBiet(wd.dateStr, wd.thu);
          const bgStyle = isPickedDay
            ? 'background:#0f172a; color:#fff; border:2px solid #38bdf8;'
            : (tot > 0
                ? 'background:#fff1f2; color:#9f1239; border:1.5px solid #fda4af;'
                : (spec ? 'background:#fffbeb; color:#92400e; border:1.5px solid #fcd34d;' : 'background:#f0fdf4; color:#166534; border:1px solid #bbf7d0;'));
          return `
            <button type="button" class="rounded-3 py-1 px-1 text-center" style="${bgStyle} cursor:pointer; line-height:1.15;" onclick="window.chonNgayLocTongQuanNhomRider('${wd.dateStr}')">
              <div class="fw-bold" style="font-size:10px;">${wd.thuNgan}${spec ? '!' : ''}</div>
              <div class="font-monospace" style="font-size:10px; opacity:0.85;">${wd.dateStr}</div>
              <div class="fw-bold mt-1" style="font-size:10.5px;">${tot > 0 ? `${tot} RD` : 'Trống'}</div>
              ${pCnt > 0 ? `<div style="font-size:8.5px; opacity:0.85;">(${pCnt} chờ)</div>` : ''}
            </button>`;
        }).join('')}
      </div>
    </div>`;

  // 2. GIAO DIỆN MOBILE TINH GỌN (THẺ CARD, KHÔNG KÉO NGANG)
  const mobileCardsHtml = shownEntries.length === 0
    ? `<div class="bg-white rounded-3 border p-4 text-center text-muted small">Không có thành viên nào khớp bộ lọc đang chọn.</div>`
    : shownEntries.map(entry => {
        const { rd, isMe, fullReq, hasApprovedFull, dayPills } = entry;
        let pillsHtml = '';
        if (dayPills.length > 0) {
          pillsHtml = dayPills.map(p => p.type === 'PENDING'
            ? `<span class="badge bg-warning text-dark border border-danger" style="font-size:10.5px;">⏳ ${escapeHtmlOffTip(p.label)}</span>`
            : `<span class="badge bg-danger" style="font-size:10.5px;">🔴 ${escapeHtmlOffTip(p.label)}</span>`
          ).join(' ');
        } else if (fullReq) {
          pillsHtml = '<span class="badge bg-warning text-dark border border-success" style="font-size:10.5px;">⏳ Chờ duyệt Làm FULL tuần</span>';
        } else if (hasApprovedFull) {
          pillsHtml = '<span class="badge bg-success" style="font-size:10.5px;">✅ Đã duyệt Làm FULL tuần</span>';
        } else {
          pillsHtml = '<span class="text-muted small" style="font-size:11px;">Chưa đăng ký tuần sau</span>';
        }

        const borderCls = isMe ? 'border-primary border-2' : (entry.hasAnyRecord ? 'border-warning' : 'border-secondary-subtle');
        const bgStyle = isMe ? 'background:#eff6ff;' : 'background:#ffffff;';
        return `
          <div class="rounded-3 border ${borderCls} shadow-sm px-2 py-2" style="${bgStyle}">
            <div class="d-flex justify-content-between align-items-center gap-2">
              <div style="min-width:0;">
                <span class="fw-bold text-dark" style="font-size:12.5px;">${escapeHtmlOffTip(rd.name)}</span>
                ${isMe ? '<span class="badge bg-primary ms-1" style="font-size:9px;">Bạn</span>' : ''}
              </div>
              <span class="text-muted font-monospace flex-shrink-0" style="font-size:10.5px;">P.${escapeHtmlOffTip(rd.phuongDeli || '-')} • ${escapeHtmlOffTip(rd.id)}</span>
            </div>
            <div class="d-flex flex-wrap gap-1 mt-1">${pillsHtml}</div>
          </div>`;
      }).join('');

  // 3. GIAO DIỆN DESKTOP TINH GỌN
  let rowsHtml = '';
  if (shownEntries.length === 0) {
    rowsHtml = `<tr><td colspan="${weekDays.length + 2}" class="text-center py-4 text-muted">Không có thành viên nào khớp bộ lọc đang chọn.</td></tr>`;
  } else {
    shownEntries.forEach((entry, idx) => {
      const { rd, isMe, reqs, fullReq, approvedOffDates, hasApprovedFull } = entry;
      const dayCellsHtml = weekDays.map(wd => {
        const sheetVal = layGiaTriLichSheetTheoDDMM(rd, wd.dateStr);
        const isSheetOff = sheetVal.toLowerCase().includes('off');
        const matchingReq = reqs.find(rq => !rq.isFullReq && rq.inWeekDates.includes(wd.dateStr));
        const approvedFullInfo = approvedOffDates.length === 0 && rd.approvedFullDays ? rd.approvedFullDays[wd.dateStr] : null;
        if (matchingReq) {
          return `<td class="p-1 bg-warning-subtle"><span class="badge bg-warning text-dark border border-danger fw-bold" style="font-size:10px;">CHỜ</span></td>`;
        }
        if (isSheetOff) {
          return `<td class="p-1"><span class="badge bg-danger" style="font-size:10px;">${escapeHtmlOffTip(sheetVal)}</span></td>`;
        }
        if (fullReq) {
          return `<td class="p-1 bg-warning-subtle"><span class="badge bg-warning text-dark" style="font-size:10px;">CHỜ FULL</span></td>`;
        }
        if (approvedFullInfo) {
          return `<td class="p-1 bg-success-subtle"><span class="badge bg-success" style="font-size:10px;">FULL</span></td>`;
        }
        return `<td class="text-muted small">—</td>`;
      }).join('');
      const rowCls = isMe ? 'table-info' : (reqs.length > 0 ? 'table-warning' : '');
      rowsHtml += `
        <tr class="${rowCls}">
          <td class="text-muted small">${idx + 1}</td>
          <td class="text-start">
            <div class="fw-bold text-dark" style="font-size:12px;">${escapeHtmlOffTip(rd.name)} ${isMe ? '<span class="badge bg-primary ms-1" style="font-size:9px;">Bạn</span>' : ''}</div>
            <div class="text-muted font-monospace" style="font-size:10.5px;">${escapeHtmlOffTip(rd.id)} • P.${escapeHtmlOffTip(rd.phuongDeli || '-')}</div>
          </td>
          ${dayCellsHtml}
        </tr>`;
    });
  }

  bodyEl.innerHTML = `
    ${daySummaryGridHtml}
    <div class="d-md-none d-flex flex-column gap-2">${mobileCardsHtml}</div>
    <div class="table-responsive bg-white rounded-3 border shadow-sm d-none d-md-block">
      <table class="table table-sm table-bordered table-hover align-middle text-center mb-0" style="font-size: 12px;">
        <thead class="table-light sticky-top">
          <tr>
            <th style="width: 34px;">#</th>
            <th class="text-start" style="min-width: 175px;">Rider / Phường</th>
            ${weekDays.map(wd => {
              const spec = kiemTraNgayDacBiet(wd.dateStr, wd.thu);
              return `<th class="${spec ? spec.bgClass : ''}" style="min-width: 68px;"><div>${wd.thuNgan}</div><div class="fw-bold">${wd.dateStr}</div></th>`;
            }).join('')}
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;
};


// Tự động cập nhật ngày tuần sau & trạng thái Mở/Đóng trên Hồ sơ Rider
document.addEventListener('DOMContentLoaded', () => {
  window.capNhatODangKyTuanSauRider();
  setInterval(window.capNhatODangKyTuanSauRider, 60000);
});

// =======================================================================
// ======= CHI TIẾT NGÀY OFF + LÍ DO KHI RIDER BẤM VÀO THÁNG =============
// =======================================================================

window._activeRiderMonthDetailMode = null;

window.xemChiTietOffTheoThangRider = async function(mode) {
  const box = document.getElementById('boxChiTietOffThangRider');
  const cardPrev = document.getElementById('cardOffThangTruocRider');
  const cardCurr = document.getElementById('cardOffThangNayRider');
  if (!box) return;

  // Nhấn lại đúng tháng đang mở -> thu gọn lại
  if (window._activeRiderMonthDetailMode === mode && !box.classList.contains('d-none')) {
    box.classList.add('d-none');
    window._activeRiderMonthDetailMode = null;
    if (cardPrev) cardPrev.classList.remove('border-primary', 'border-2');
    if (cardCurr) cardCurr.classList.remove('border-2');
    return;
  }

  window._activeRiderMonthDetailMode = mode;
  if (cardPrev) cardPrev.classList.toggle('border-primary', mode === 'PREV');
  if (cardPrev) cardPrev.classList.toggle('border-2', mode === 'PREV');
  if (cardCurr) cardCurr.classList.toggle('border-2', mode === 'CURR');

  box.classList.remove('d-none');
  box.innerHTML = '<div class="text-center py-2 text-muted small"><span class="spinner-border spinner-border-sm text-danger me-1"></span>Đang tải chi tiết ngày OFF &amp; lí do...</div>';

  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  if (!user) {
    box.innerHTML = '<div class="text-danger small text-center py-2">Không tìm thấy thông tin Rider!</div>';
    return;
  }

  if ((!ridersData || ridersData.length === 0) && typeof loadRiderData === 'function') {
    try { await loadRiderData(); } catch (e) {}
  }

  const rd = (ridersData || []).find(r => String(r.id).trim() === String(user.id).trim());
  if (!rd) {
    box.innerHTML = '<div class="text-danger small text-center py-2">Chưa tải được dữ liệu lịch OFF của bạn.</div>';
    return;
  }

  const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const currMonth = nowVN.getMonth() + 1;
  const prevMonth = currMonth === 1 ? 12 : currMonth - 1;
  const targetMonth = mode === 'PREV' ? prevMonth : currMonth;
  const monthLabel = `Tháng ${targetMonth}`;

  // Đọc thêm đơn đã duyệt của Rider làm nguồn dự phòng lí do (nếu LƯU ĐIỀN OFF chưa ghi lí do)
  const fallbackReasonByDDMM = {};
  try {
    const resReq = await fetch(`${API_BASE}/xin-off/my-requests?riderId=${encodeURIComponent(user.id)}&_t=${Date.now()}`);
    const dataReq = await resReq.json();
    if (dataReq && dataReq.success && Array.isArray(dataReq.data)) {
      dataReq.data.forEach(rq => {
        if (!String(rq.trangThai || '').toLowerCase().includes('duyệt')) return;
        const mLoai = String(rq.lyDo || '').match(/^\[(.*?)\]\s*(.*)$/);
        const cleanR = mLoai ? mLoai[2].trim() : String(rq.lyDo || '').trim();
        if (!cleanR || cleanR === '.' || cleanR === '-') return;
        parseDDMMListFromRequestStr(rq.ngayNghi).forEach(ddmm => {
          if (!fallbackReasonByDDMM[ddmm]) fallbackReasonByDDMM[ddmm] = cleanR;
        });
      });
    }
  } catch (e) {}

  const items = [];
  const headersRef = (typeof dateHeadersGlobal !== 'undefined' && dateHeadersGlobal.length > 0)
    ? dateHeadersGlobal
    : Object.keys(rd.dailySchedule || {}).map(d => ({ date: d, thu: '' }));

  headersRef.forEach(dh => {
    const dateStr = String(dh.date || '');
    const { day, month } = parseMonthDayFromDateStr(dateStr);
    if (month !== targetMonth) return;

    const cellVal = (rd.dailySchedule && rd.dailySchedule[dateStr]) ? String(rd.dailySchedule[dateStr]).trim() : '';
    if (!cellVal.toLowerCase().includes('off')) return;

    const ddmm = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
    const logDet = (rd.offDetails && rd.offDetails[ddmm]) || {};
    const lyDo = (logDet.lyDo && logDet.lyDo !== '—' && logDet.lyDo !== '-') ? logDet.lyDo : (fallbackReasonByDDMM[ddmm] || '');
    const nguoiDuyet = window.chuanHoaTenFteChiTenClient(logDet.nguoiDien || '');

    items.push({
      day,
      ddmm,
      thu: (dh.thu || '').replace('Chủ Nhật', 'Chủ nhật'),
      loai: cellVal,
      lyDo,
      nguoiDuyet
    });
  });

  items.sort((a, b) => a.day - b.day);

  if (items.length === 0) {
    box.innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-1 pb-1 border-bottom">
        <span class="fw-bold text-primary small"><i class="bi bi-calendar-event me-1"></i>Chi tiết ngày OFF — ${monthLabel}</span>
        <button type="button" class="btn-close" style="font-size:0.65rem;" onclick="document.getElementById('boxChiTietOffThangRider').classList.add('d-none'); window._activeRiderMonthDetailMode=null;"></button>
      </div>
      <div class="text-success small fw-semibold py-2 text-center">✅ ${monthLabel} bạn không có ngày OFF nào.</div>`;
    return;
  }

  const rowsHtml = items.map(it => {
    const isDx = it.loai.toLowerCase().includes('đột xuất') || it.loai.toLowerCase().includes('(đx)');
    return `
      <li class="list-group-item px-2 py-2 d-flex justify-content-between align-items-start gap-2" style="font-size: 12.5px;">
        <div>
          <div class="fw-bold text-dark">
            📅 ${it.thu ? `${it.thu} ` : ''}<span class="text-danger font-monospace">(${it.ddmm})</span>
            <span class="badge ${isDx ? 'bg-danger' : 'bg-secondary'} ms-1" style="font-size:10.5px;">${escapeHtmlOffTip(it.loai)}</span>
          </div>
          <div class="small mt-1 ${it.lyDo ? 'text-dark' : 'text-muted fst-italic'}">
            Lí do: ${it.lyDo ? `<b>${escapeHtmlOffTip(it.lyDo)}</b>` : 'Không có ghi chú'}
          </div>
          ${it.nguoiDuyet ? `<div class="small text-success fw-semibold mt-0" style="font-size:11px;"><i class="bi bi-person-check-fill me-1"></i>Duyệt bởi: <b>${escapeHtmlOffTip(it.nguoiDuyet)}</b></div>` : ''}
        </div>
      </li>`;
  }).join('');

  box.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-1 pb-1 border-bottom">
      <span class="fw-bold text-danger small"><i class="bi bi-calendar-check me-1"></i>Chi tiết OFF ${monthLabel} (${items.length} ngày)</span>
      <button type="button" class="btn-close" style="font-size:0.65rem;" onclick="document.getElementById('boxChiTietOffThangRider').classList.add('d-none'); window._activeRiderMonthDetailMode=null;"></button>
    </div>
    <ul class="list-group list-group-flush" style="max-height: 220px; overflow-y: auto;">${rowsHtml}</ul>`;
};

document.addEventListener('DOMContentLoaded', () => {
  const modalDet = document.getElementById('modalChiTietLichOffRider');
  if (modalDet) {
    modalDet.addEventListener('hidden.bs.modal', () => {
      const box = document.getElementById('boxChiTietOffThangRider');
      if (box) box.classList.add('d-none');
      window._activeRiderMonthDetailMode = null;
    });
  }
});

// =======================================================================
// ======= HIỂN THỊ LÍ DO TỪ CHỐI ĐƠN OFF Ở HỒ SƠ RIDER ==================
// =======================================================================

let _lastRiderRejectFetchMs = 0;
let _cachedRiderMyRequests = [];

window.ganLyDoTuChoiVaoLichSuRider = async function(forceFetch = false) {
  const tbody = document.getElementById('tbodyRiderHistory');
  if (!tbody) return;

  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  if (!user || String(user.role || '').toUpperCase() !== 'RIDER' || !user.id) return;

  const trs = Array.from(tbody.querySelectorAll('tr')).filter(tr => tr.cells && tr.cells.length >= 3);
  if (trs.length === 0) return;

  trs.forEach(tr => {
    if (tr.dataset.riderHistoryV2 === '1') return;
    const tdNgay = tr.cells[1];
    if (!tdNgay || tdNgay.dataset.thuAdded === '1') return;
    const rawNgay = (tdNgay.textContent || '').trim();
    const rawTs = (tr.cells[0]?.textContent || '').trim();
    const withThu = dinhDangChuoiNgayNghiKemThu(rawNgay, rawTs);
    if (withThu && withThu !== rawNgay) tdNgay.textContent = withThu;
    tdNgay.dataset.thuAdded = '1';
  });

  if (trs.every(tr => tr.dataset.riderHistoryV2 === '1')) return;


  try {
    if (forceFetch || _cachedRiderMyRequests.length === 0 || (Date.now() - _lastRiderRejectFetchMs > 4000)) {
      _lastRiderRejectFetchMs = Date.now();
      const res = await fetch(`${API_BASE}/xin-off/my-requests?riderId=${encodeURIComponent(user.id)}&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data && data.success && Array.isArray(data.data)) {
        _cachedRiderMyRequests = data.data;
      }
    }

    const reqList = _cachedRiderMyRequests || [];
    if (reqList.length === 0) return;

    trs.forEach((tr, idx) => {
      if (tr.dataset.riderHistoryV2 === '1' || tr.querySelector('.kv2-reject-reason-box')) return;
      const cell0 = (tr.cells[0]?.textContent || '').trim();
      const cell1 = (tr.cells[1]?.textContent || '').trim();
      const cell2 = (tr.cells[2]?.textContent || '').trim().toLowerCase();
      if (!cell2.includes('từ chối')) return;

      let matched = reqList.find(it =>
        String(it.trangThai || '').toLowerCase().includes('từ chối') &&
        it.lyDoTuChoi &&
        it.timestamp && cell0.includes(it.timestamp) &&
        (!it.ngayNghi || cell1.includes(it.ngayNghi))
      );
      if (!matched && reqList[idx] && String(reqList[idx].trangThai || '').toLowerCase().includes('từ chối')) {
        matched = reqList[idx];
      }

      if (matched && matched.lyDoTuChoi && matched.lyDoTuChoi.trim() !== '') {
        const div = document.createElement('div');
        div.className = 'kv2-reject-reason-box text-danger fw-semibold mt-1 text-start bg-danger-subtle border border-danger-subtle rounded px-2 py-1';
        div.style.cssText = 'font-size: 11px; line-height: 1.3;';
        div.innerHTML = `<i class="bi bi-chat-left-text-fill me-1"></i>Lí do từ chối: ${escapeHtmlOffTip(matched.lyDoTuChoi)}`;
        tr.cells[2].appendChild(div);
      }
    });
  } catch (e) {}
};

document.addEventListener('DOMContentLoaded', () => {
  const tbodyHist = document.getElementById('tbodyRiderHistory');
  if (tbodyHist) {
    const obs = new MutationObserver(() => {
      setTimeout(() => window.ganLyDoTuChoiVaoLichSuRider(true), 60);
    });
    obs.observe(tbodyHist, { childList: true });
    setTimeout(() => window.ganLyDoTuChoiVaoLichSuRider(true), 600);
  }
});

// =======================================================================
// ======= MODULE DÒ ZONE -> HUB TRẢ HÀNG, BẢNG TỔNG HỢP BK & HỒ SƠ RD ====
// =======================================================================

window._kv2HubToHubCache = null;
window._kv2ProfileBkTodayCache = { dateStr: '', ts: 0, deli: [], pick: [] };
window._kv2BangTongHopBkFilter = 'ALL'; // 'ALL' | 'BT' | 'CHUNG' | 'COT1' | 'COT2'

function layNgayHomNayVNDDMM() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit', month: '2-digit', year: 'numeric'
  }).formatToParts(now);
  const p = {};
  parts.forEach(({ type, value }) => { p[type] = value; });
  return { ddmm: `${p.day}/${p.month}`, full: `${p.day}/${p.month}/${p.year}` };
}

function normZoneStrict(str) {
  return String(str || '').normalize('NFC').trim().toUpperCase();
}

function normZoneAscii(str) {
  return boDauTiengVietPreview(str).toUpperCase().replace(/\s+/g, '');
}

function tachZoneListSafe(zoneStr) {
  return String(zoneStr || '')
    .split(/[,;/|\s]+/)
    .map(s => s.trim())
    .filter(s => s && /^Z/i.test(s));
}

function tachQuanPhuongTuChuoiTuyen(tuyenStr) {
  const raw = String(tuyenStr || '').trim();
  const qNorm = chuanHoaQuanFilterBk(raw);
  const quan = qNorm !== 'Khác' ? qNorm : '';

  let phuong = '';
  const mP = raw.match(/\(P\.?\s*([^)]+)\)/i) || raw.match(/Phường\s+([^,()\-]+)/i) || raw.match(/\bP\.?\s*([0-9A-Za-zÀ-ỹ,\s]+)/i);
  if (mP && mP[1]) {
    phuong = mP[1].trim();
  }
  return { quan, phuong };
}

function tachTokenPhuongSafe(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .split(/[,;/|]+/)
    .map(s => {
      const c = s.replace(/^(?:phường|p\.?|f\.?)\s*/i, '').trim();
      if (!c || c === '-' || c === '—' || c.includes('backup') || c === 'bk') return '';
      return /^\d+$/.test(c) ? String(parseInt(c, 10)) : boDauTiengVietPreview(c);
    })
    .filter(Boolean);
}

async function layDuLieuHubToHubCached() {
  if (Array.isArray(window._kv2HubToHubCache) && window._kv2HubToHubCache.length > 0) {
    return window._kv2HubToHubCache;
  }
  try {
    const res = await fetch(`${API_BASE}/thong-tin-chung-rider`);
    const data = await res.json();
    window._kv2HubToHubCache = Array.isArray(data?.hubToHub) ? data.hubToHub : [];
  } catch (e) {
    window._kv2HubToHubCache = [];
  }
  return window._kv2HubToHubCache;
}

// Dò Mã Zone -> Hub trả hàng (ưu tiên từ RD gốc, dự phòng theo Quận/Phường của tuyến được gán)
function traCuuZoneVaHubChoTuyen(idGoc, tenGoc, tuyenGan) {
  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  const hubList = window._kv2HubToHubCache || [];

  let rdGoc = null;
  if (idGoc && idGoc !== 'TUYẾN TỔNG') {
    rdGoc = rdList.find(r => String(r.id).trim() === String(idGoc).trim()) || null;
  }
  if (!rdGoc && tenGoc && tenGoc !== 'TUYẾN TỔNG') {
    const keyName = boDauTiengVietPreview(tenGoc);
    rdGoc = rdList.find(r => boDauTiengVietPreview(r.name) === keyName) || null;
  }

  let zones = [];
  let quan = '';
  let phuong = '';

  if (rdGoc) {
    zones = tachZoneListSafe(rdGoc.zoneDeli || rdGoc.nhom || '');
    quan = rdGoc.quanDeli || '';
    phuong = rdGoc.phuongDeli || '';
  }

  const parsed = tachQuanPhuongTuChuoiTuyen(tuyenGan);
  if (!quan && parsed.quan) quan = parsed.quan;
  if (!phuong && parsed.phuong) phuong = parsed.phuong;

  // Nếu là tuyến Phường tổng (hoặc RD gốc thiếu mã Zone) -> dò thêm Zone từ danh sách Rider & HUB TO HUB
  const pTokens = tachTokenPhuongSafe(phuong);
  const qNorm = chuanHoaQuanFilterBk(quan);

  if (zones.length === 0 && qNorm !== 'Khác' && pTokens.length > 0) {
    rdList.forEach(r => {
      if (laRiderBackupBatKy(r)) return;
      if (chuanHoaQuanFilterBk(r.quanDeli) !== qNorm) return;
      const rPTokens = tachTokenPhuongSafe(r.phuongDeli || '');
      if (pTokens.some(tp => rPTokens.includes(tp))) {
        tachZoneListSafe(r.zoneDeli || r.nhom || '').forEach(z => {
          if (!zones.includes(z)) zones.push(z);
        });
      }
    });
  }

  const matchedHubRows = [];
  const pushUniqueHubRow = (h) => {
    if (!h) return;
    const k = `${normZoneStrict(h.zoneId)}|${h.hubTraHang}|${h.maTram}`;
    if (!matchedHubRows.some(x => `${normZoneStrict(x.zoneId)}|${x.hubTraHang}|${x.maTram}` === k)) {
      matchedHubRows.push(h);
    }
  };

  // 1. Dò trực tiếp theo Mã Zone
  zones.forEach(z => {
    const zStrict = normZoneStrict(z);
    const zAscii = normZoneAscii(z);
    let hits = hubList.filter(h => normZoneStrict(h.zoneId) === zStrict);
    if (hits.length === 0) {
      hits = hubList.filter(h => normZoneAscii(h.zoneId) === zAscii);
    }
    hits.forEach(pushUniqueHubRow);
  });

  // 2. Dự phòng dò theo Quận + Phường cũ trên HUB TO HUB
  if (matchedHubRows.length === 0 && qNorm !== 'Khác' && pTokens.length > 0) {
    hubList.forEach(h => {
      if (chuanHoaQuanFilterBk(h.quanCu) !== qNorm) return;
      const hPTokens = tachTokenPhuongSafe(h.phuongCu || '');
      if (pTokens.some(tp => hPTokens.includes(tp))) {
        pushUniqueHubRow(h);
        const zH = (h.zoneId || '').trim();
        if (zH && !zones.includes(zH)) zones.push(zH);
      }
    });
  }

  // Gom nhóm Hub trả hàng (tránh lặp tên Hub khi 1 tuyến có 2 zone về chung 1 Hub)
  const hubsGrouped = [];
  matchedHubRows.forEach(h => {
    const hubName = (h.hubTraHang || '').trim();
    const maTram = (h.maTram || '').trim();
    const diaChi = (h.diaChiTram || '').trim();
    if (!hubName && !maTram) return;
    let g = hubsGrouped.find(x => x.hubTraHang === hubName && x.maTram === maTram);
    if (!g) {
      g = { hubTraHang: hubName, maTram, diaChiTram: diaChi, zones: [] };
      hubsGrouped.push(g);
    }
    if (h.zoneId && !g.zones.includes(h.zoneId)) g.zones.push(h.zoneId);
  });

  return { rdGoc, quan, phuong, zones, hubs: hubsGrouped };
}

function taoLinkGoogleMapsChiDuong(h) {
  const dest = String(h?.diaChiTram || h?.hubTraHang || '').trim();
  if (!dest) return '';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}

function renderHtmlZoneVaHub(info) {
  const zoneHtml = (info.zones && info.zones.length > 0)
    ? info.zones.map(z => `<span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace me-1" style="font-size:10.5px;">${escapeHtmlOffTip(z)}</span>`).join('')
    : '<span class="text-muted small">Chưa rõ Zone</span>';

  let hubHtml = '<div class="text-muted small mt-1">Chưa tìm thấy Hub trả hàng</div>';
  if (info.hubs && info.hubs.length > 0) {
    hubHtml = info.hubs.map(h => {
      const mapsUrl = taoLinkGoogleMapsChiDuong(h);
      const innerHtml = `
        <div class="fw-bold text-success">
          <i class="bi bi-building-fill-check me-1"></i>${escapeHtmlOffTip(h.hubTraHang || '—')}
          ${h.maTram ? `<span class="badge bg-success ms-1 font-monospace" style="font-size:9.5px;">${escapeHtmlOffTip(h.maTram)}</span>` : ''}
        </div>
        ${h.diaChiTram ? `<div class="text-secondary mt-1" style="font-size:10.5px;"><i class="bi bi-geo-alt-fill text-danger me-1"></i>${escapeHtmlOffTip(h.diaChiTram)}</div>` : ''}
        ${mapsUrl ? `<div class="kv2-hub-map-hint mt-1 pt-1 border-top border-success-subtle d-flex align-items-center justify-content-between gap-1">
          <span><i class="bi bi-sign-turn-right-fill me-1"></i>Chạm vào ô này để mở Google Maps chỉ đường</span>
          <i class="bi bi-box-arrow-up-right flex-shrink-0"></i>
        </div>` : ''}`;
      if (mapsUrl) {
        return `<a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();" title="Nhấn để mở Google Maps chỉ đường đến ${escapeHtmlOffTip(h.hubTraHang || 'Hub trả hàng')}" class="kv2-hub-map-card d-block text-decoration-none mt-1 p-2 rounded-3 bg-white border border-success-subtle" style="font-size:11px; line-height:1.32;">${innerHtml}</a>`;
      }
      return `<div class="mt-1 p-2 rounded-3 bg-white border border-success-subtle" style="font-size:11px; line-height:1.32;">${innerHtml}</div>`;
    }).join('');
  }
  return `<div>${zoneHtml}</div>${hubHtml}`;
}


// --- Rider Home Profile: Don ton tuyen & Nhom cua toi ---
// =======================================================================
// ======= 2. HỒ SƠ RIDER: ĐƠN TỒN TUYẾN + NHÓM CỦA TÔI / TUYẾN BK =======
// =======================================================================

async function layDuLieuBackupHomNayChoHoSo(forceReload = false) {
  const today = layNgayHomNayVNDDMM();
  if (!forceReload && window._kv2ProfileBkTodayCache.dateStr === today.ddmm && (Date.now() - window._kv2ProfileBkTodayCache.ts < 30000)) {
    return window._kv2ProfileBkTodayCache;
  }
  const [resDeli, resPick] = await Promise.all([
    fetch(`${API_BASE}/danh-sach-bk-da-gan?ngay=${encodeURIComponent(today.ddmm)}&loai=DELI${forceReload ? '&force=1' : ''}&_t=${Date.now()}`).then(r => r.json()).catch(() => ({ lichSuGan: [] })),
    fetch(`${API_BASE}/danh-sach-bk-da-gan?ngay=${encodeURIComponent(today.ddmm)}&loai=PICK${forceReload ? '&force=1' : ''}&_t=${Date.now()}`).then(r => r.json()).catch(() => ({ lichSuGan: [] }))
  ]);

  window._kv2ProfileBkTodayCache = {
    dateStr: today.ddmm,
    fullDate: today.full,
    ts: Date.now(),
    deli: Array.isArray(resDeli?.lichSuGan) ? resDeli.lichSuGan : [],
    pick: Array.isArray(resPick?.lichSuGan) ? resPick.lichSuGan : []
  };
  return window._kv2ProfileBkTodayCache;
}

function gomDanhSachTuyenCua1Backup(bkId, bkTodayData) {
  const out = [];
  const pushFromList = (list, loai) => {
    (list || []).forEach(ls => {
      if (String(ls.idBk).trim() !== String(bkId).trim()) return;
      if (Array.isArray(ls.items) && ls.items.length > 0) {
        ls.items.forEach(it => out.push({ loai, idGoc: it.idGoc, tenGoc: it.tenGoc, tuyenGan: it.tuyenGan, nguoiGan: it.nguoiGan || ls.nguoiGan }));
      } else {
        (ls.routes || []).forEach((rtStr, idx) => {
          const idG = (ls.originalIds && ls.originalIds[idx]) ? ls.originalIds[idx] : '';
          out.push({ loai, idGoc: idG, tenGoc: '', tuyenGan: rtStr, nguoiGan: ls.nguoiGan });
        });
      }
    });
  };
  pushFromList(bkTodayData?.deli, 'DELI');
  pushFromList(bkTodayData?.pick, 'PICK');
  return out;
}

function timBackupTheTuyenChoRider(riderId, riderName, bkTodayData) {
  const found = [];
  const targetId = String(riderId || '').trim();
  const targetNameKey = boDauTiengVietPreview(riderName);

  const scanList = (list, loai) => {
    (list || []).forEach(ls => {
      const items = (Array.isArray(ls.items) && ls.items.length > 0)
        ? ls.items
        : (ls.routes || []).map((rtStr, idx) => ({ idGoc: ls.originalIds?.[idx] || '', tenGoc: '', tuyenGan: rtStr }));

      items.forEach(it => {
        const hitId = targetId && String(it.idGoc || '').trim() === targetId;
        const hitName = targetNameKey && (
          boDauTiengVietPreview(it.tenGoc) === targetNameKey ||
          boDauTiengVietPreview(it.tuyenGan).includes(targetNameKey)
        );
        if (hitId || hitName) {
          found.push({
            loai,
            idBk: ls.idBk,
            tenBk: ls.tenBk,
            tuyenGan: it.tuyenGan,
            nguoiGan: it.nguoiGan || ls.nguoiGan || ''
          });
        }
      });
    });
  };
  scanList(bkTodayData?.deli, 'DELI');
  scanList(bkTodayData?.pick, 'PICK');
  return found;
}

function layDanhSachDonTonTheoZoneVaPhuong(zonesArr, quanPhuongPairs) {
  const rawOrders = window.cachedInboundOrders || (typeof cachedInboundOrders !== 'undefined' ? cachedInboundOrders : []) || [];
  if (rawOrders.length === 0) return { total: 0, mp: 0, wh: 0, hv: 0, orders: [] };

  const uniqueOrders = [...new Map(rawOrders.map(o => [o.shipmentId, o])).values()];
  const zStrictSet = new Set((zonesArr || []).map(normZoneStrict).filter(Boolean));
  const zAsciiSet = new Set((zonesArr || []).map(normZoneAscii).filter(Boolean));

  const matched = uniqueOrders.filter(ord => {
    const oZone = String(ord.zoneId || '').trim();
    if (zStrictSet.size > 0 && oZone) {
      if (zStrictSet.has(normZoneStrict(oZone)) || zAsciiSet.has(normZoneAscii(oZone))) return true;
      return false;
    }
    const oQuan = chuanHoaQuanFilterBk(ord.quan);
    const oPhuongTokens = tachTokenPhuongSafe(ord.phuong);
    return (quanPhuongPairs || []).some(qp => {
      if (!qp.quan || chuanHoaQuanFilterBk(qp.quan) !== oQuan) return false;
      if (qp.phuongTokens.length === 0) return true;
      return qp.phuongTokens.some(tp => oPhuongTokens.includes(tp));
    });
  });

  // Sắp xếp ưu tiên đơn HV lên đầu, sau đó theo Zone và Mã vận đơn
  matched.sort((a, b) => {
    const aHv = String(a.isHv || '').toLowerCase() === 'yes' ? 0 : 1;
    const bHv = String(b.isHv || '').toLowerCase() === 'yes' ? 0 : 1;
    if (aHv !== bHv) return aHv - bHv;
    const zCmp = String(a.zoneId || '').localeCompare(String(b.zoneId || ''));
    if (zCmp !== 0) return zCmp;
    return String(a.shipmentId || '').localeCompare(String(b.shipmentId || ''));
  });

  return {
    total: matched.length,
    mp: matched.filter(o => String(o.loaiHang || '').toUpperCase() === 'MP').length,
    wh: matched.filter(o => String(o.loaiHang || '').toUpperCase() === 'WH').length,
    hv: matched.filter(o => String(o.isHv || '').toLowerCase() === 'yes').length,
    orders: matched
  };
}

function demDonTonTheoZoneVaPhuong(zonesArr, quanPhuongPairs) {
  return layDanhSachDonTonTheoZoneVaPhuong(zonesArr, quanPhuongPairs);
}

// ================= POPUP DANH SÁCH MÃ ĐƠN CHƯA QUÉT CỦA RIDER (KHI NHẤN Ô ĐƠN TỒN TUYẾN) =================
window._kv2RiderDonTonModalState = {
  filter: 'ALL',
  keyword: '',
  zoneFilter: '',
  orders: [],
  labelTuyen: '',
  wardInfoLines: [],
  isUnassignedBk: false
};

function damBaoModalDonTonCuaRider() {
  let modalEl = document.getElementById('modalDonTonCuaRider');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalDonTonCuaRider" tabindex="-1" aria-hidden="true" style="z-index: 1085;">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable" style="max-width: 96vw;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
            <div class="modal-header bg-primary text-white py-2 px-3">
              <div style="min-width:0;">
                <h6 class="modal-title fw-bold mb-0" id="titleModalDonTonRider">
                  <i class="bi bi-box-seam-fill text-warning me-2"></i>MÃ ĐƠN CHƯA QUÉT TUYẾN CỦA BẠN
                </h6>
                <div class="small opacity-90" id="subTitleModalDonTonRider" style="font-size:11.5px;"></div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="px-3 py-2 bg-white border-bottom">
              <div id="barLocDonTonRider" class="d-flex flex-wrap gap-1 mb-2"></div>
              <div class="input-group input-group-sm">
                <span class="input-group-text bg-light border-end-0"><i class="bi bi-search text-muted"></i></span>
                <input type="text" id="txtTimMaDonTonRider" class="form-control border-start-0 font-monospace" placeholder="Tìm nhanh mã đơn, zone..." oninput="window.locDanhSachDonTonRider()">
              </div>
              <div class="small text-muted mt-1" style="font-size:10.5px;">
                <i class="bi bi-shield-lock-fill text-secondary me-1"></i><b>Chỉ xem đối chiếu:</b> không hỗ trợ sao chép mã — vui lòng quét trực tiếp mã vạch trên kiện hàng thực tế.
              </div>
            </div>
            <div class="modal-body p-2 p-md-3 bg-light kv2-no-copy-order" id="bodyModalDonTonRider" style="max-height: 62vh;" oncopy="return false;" oncut="return false;" oncontextmenu="return false;" onselectstart="return false;"></div>
            <div class="modal-footer bg-white border-top py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div class="d-flex gap-1">
                <button type="button" class="btn btn-sm btn-outline-primary fw-bold" onclick="window.moModalDonTonCuaRider(true)">
                  <i class="bi bi-arrow-clockwise me-1"></i>Tải lại
                </button>
                <button type="button" class="btn btn-sm btn-outline-secondary fw-bold" onclick="bootstrap.Modal.getInstance(document.getElementById('modalDonTonCuaRider'))?.hide(); if (typeof chuyenSubTabHangHoa === 'function') chuyenSubTabHangHoa('PENDING');">
                  <i class="bi bi-grid-fill me-1"></i>Hàng hóa KV2
                </button>
              </div>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-3" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalDonTonCuaRider');
  }
  return modalEl;
}

window.chonBoLocDonTonRider = function(fKey) {
  window._kv2RiderDonTonModalState.filter = fKey || 'ALL';
  window.renderDanhSachDonTonRiderModal();
};

window.locDanhSachDonTonRider = function() {
  window._kv2RiderDonTonModalState.keyword = String(document.getElementById('txtTimMaDonTonRider')?.value || '').trim().toLowerCase();
  window.renderDanhSachDonTonRiderModal();
};

window.renderDanhSachDonTonRiderModal = function() {
  const st = window._kv2RiderDonTonModalState;
  const barEl = document.getElementById('barLocDonTonRider');
  const bodyEl = document.getElementById('bodyModalDonTonRider');
  if (!bodyEl) return;

  const all = Array.isArray(st.orders) ? st.orders : [];
  const hvCnt = all.filter(o => String(o.isHv || '').toLowerCase() === 'yes').length;
  const mpCnt = all.filter(o => String(o.loaiHang || '').toUpperCase() === 'MP').length;
  const whCnt = all.filter(o => String(o.loaiHang || '').toUpperCase() === 'WH').length;

  if (barEl) {
    const mkChip = (key, label, colorCls) =>
      `<button type="button" class="kv2-chip ${colorCls} ${st.filter === key ? 'is-active' : ''}" style="font-size:11.5px; padding:4px 10px;" onclick="window.chonBoLocDonTonRider('${key}')">${label}</button>`;
    barEl.innerHTML = [
      mkChip('ALL', `Tất cả (${all.length})`, 'chip-blue'),
      mkChip('HV', `🚨 Đơn HV (${hvCnt})`, 'chip-red'),
      mkChip('MP', `MP (${mpCnt})`, 'chip-green'),
      mkChip('WH', `WH (${whCnt})`, 'chip-amber'),
      all.length > 0 ? `<button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold ms-auto py-0 px-2" id="btnTaiDiaChiNhanhRider" style="font-size:11px; border-radius:999px;" onclick="window.taiDiaChiHangLoatDonTonRider()"><i class="bi bi-geo-alt-fill text-danger me-1"></i>Hiện địa chỉ nhanh</button>` : ''
    ].join('');
  }

  if (st.isUnassignedBk) {
    window._kv2RiderDonTonModalVisible = [];
    bodyEl.innerHTML = `
      <div class="text-center py-4 px-3 bg-white rounded-3 border">
        <div class="fs-2 mb-1">⏳</div>
        <div class="fw-bold text-dark">Chưa có tuyến Backup Deli được gán hôm nay</div>
        <div class="small text-muted mt-1">Khi điều phối xếp tuyến Backup Deli cho bạn, toàn bộ mã đơn chưa quét (kèm cảnh báo đơn HV) sẽ tự động hiển thị tại đây.</div>
      </div>`;
    return;
  }

  let visible = all.filter(o => {
    if (st.filter === 'HV' && String(o.isHv || '').toLowerCase() !== 'yes') return false;
    if (st.filter === 'MP' && String(o.loaiHang || '').toUpperCase() !== 'MP') return false;
    if (st.filter === 'WH' && String(o.loaiHang || '').toUpperCase() !== 'WH') return false;
    if (st.keyword) {
      const hay = `${o.shipmentId || ''} ${o.zoneId || ''} ${o.phuong || ''} ${o.quan || ''}`.toLowerCase();
      if (!hay.includes(st.keyword)) return false;
    }
    return true;
  });

  window._kv2RiderDonTonModalVisible = visible;
  window._kv2OrderAddressClientCache = window._kv2OrderAddressClientCache || {};

  if (all.length === 0) {
    bodyEl.innerHTML = `
      <div class="text-center py-4 px-3 bg-white rounded-3 border border-success-subtle">
        <div class="fs-2 mb-1">✅</div>
        <div class="fw-bold text-success">Tuyến của bạn đã sạch đơn (0 đơn chưa quét)!</div>
        <div class="small text-muted mt-1">${escapeHtmlOffTip(st.labelTuyen || '')}${st.wardInfoLines?.length ? ' • ' + escapeHtmlOffTip(st.wardInfoLines.join(' | ')) : ''}</div>
      </div>`;
    return;
  }

  if (visible.length === 0) {
    bodyEl.innerHTML = '<div class="text-center py-4 text-muted bg-white rounded-3 border">Không có mã đơn nào khớp bộ lọc hiện tại.</div>';
    return;
  }

  const buildRiderAddrBoxHtml = (addrObj, ordFallback = null) => {
    if (!addrObj) return '';
    const areaFallback = ordFallback ? [ordFallback.phuong, ordFallback.quan].filter(Boolean).join(', ') : '';
    const street = addrObj.address || [addrObj.ward, addrObj.district].filter(Boolean).join(', ') || areaFallback;
    const isExact = Boolean(addrObj.hasExactStreet && (addrObj.detailAddress || addrObj.address));
    const isFromAwb = isExact && String(addrObj.source || '').toUpperCase().includes('AWB');
    const weightTxt = Number(addrObj.weightKg || 0) > 0 ? `${addrObj.weightKg} kg` : '';
    return `
      <div class="mt-2 p-2 rounded-3 border ${isExact ? 'border-success-subtle bg-success-subtle' : 'border-primary-subtle bg-primary-subtle'} bg-opacity-25 small" style="font-size:11.5px; line-height:1.45;">
        <div class="fw-bold ${isExact ? 'text-success' : 'text-primary'} d-flex align-items-center justify-content-between gap-1 flex-wrap">
          <span><i class="bi ${isExact ? 'bi-pin-map-fill text-danger' : 'bi-box-seam-fill text-primary'} me-1"></i>${isExact ? 'Địa chỉ giao hàng:' : 'Thông tin tìm kiện (SPX ẩn số nhà bảo mật):'}</span>
          ${isFromAwb ? '<span class="badge bg-success text-white" style="font-size:9.5px;"><i class="bi bi-check2-circle me-1"></i>Từ AWB kho</span>' : ''}
        </div>
        <div class="text-dark fw-semibold mt-1" style="font-size:12.5px;">${escapeHtmlOffTip(street || (addrObj.zoneId ? `Khu vực Zone ${addrObj.zoneId}` : 'Theo nhãn Sort Code trên kiện'))}</div>
        ${addrObj.deliveryRemarks ? `<div class="text-secondary small mt-1"><i class="bi bi-chat-left-text me-1"></i>${escapeHtmlOffTip(addrObj.deliveryRemarks)}</div>` : ''}
        <div class="d-flex flex-wrap gap-1 mt-1">
          ${addrObj.sortCode ? `<span class="badge bg-dark text-warning font-monospace" style="font-size:10.5px;">Sort: ${escapeHtmlOffTip(addrObj.sortCode)}</span>` : ''}
          ${addrObj.locationType ? `<span class="badge bg-white text-dark border" style="font-size:10px;">🏠 ${escapeHtmlOffTip(addrObj.locationType)}</span>` : ''}
          ${weightTxt ? `<span class="badge bg-info-subtle text-dark border border-info-subtle" style="font-size:10px;">⚖️ ${escapeHtmlOffTip(weightTxt)}</span>` : ''}
          ${addrObj.bulkyDesc ? `<span class="badge bg-danger text-white" style="font-size:10px;">📦 ${escapeHtmlOffTip(addrObj.bulkyDesc)}</span>` : ''}
          ${!isExact ? `<span class="badge bg-warning-subtle text-dark border border-warning" style="font-size:10px;">Nhận diện nhanh theo Sort &amp; Khu vực</span>` : ''}
        </div>
      </div>`;
  };
  window._kv2BuildRiderAddrBoxHtml = buildRiderAddrBoxHtml;

  bodyEl.innerHTML = visible.map((ord, idx) => {
    const isHv = String(ord.isHv || '').toLowerCase() === 'yes';
    const loai = String(ord.loaiHang || 'MP').toUpperCase();
    const sid = String(ord.shipmentId || '').trim().toUpperCase();
    const safeSid = sid.replace(/'/g, "\\'");
    const cachedAddr = sid ? window._kv2OrderAddressClientCache[sid] : null;
    return `
      <div class="p-2 mb-2 rounded-3 bg-white border ${isHv ? 'border-danger border-2 shadow-sm' : 'border-secondary-subtle'} kv2-no-copy-order" style="${isHv ? 'background:#fff5f5 !important;' : ''}">
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-1">
          <div class="d-flex align-items-center flex-wrap gap-1">
            <span class="badge bg-light text-secondary border font-monospace" style="font-size:10px;">#${idx + 1}</span>
            <span class="fw-bold font-monospace ${isHv ? 'text-danger' : 'text-dark'}" style="font-size:13.5px; letter-spacing:0.3px; word-break:break-all;">${escapeHtmlOffTip(sid || '—')}</span>
          </div>
          <div class="d-flex align-items-center gap-1">
            ${isHv ? '<span class="badge bg-danger" style="font-size:10px;">🚨 HV CẦN QUÉT</span>' : ''}
            <span class="badge ${loai === 'WH' ? 'bg-warning text-dark' : 'bg-info-subtle text-primary border border-info-subtle'}" style="font-size:9.5px;">${escapeHtmlOffTip(loai)}</span>
            ${sid ? `<button type="button" class="btn btn-xs btn-outline-primary py-0 px-2 fw-bold" style="font-size:10.5px; border-radius:999px;" onclick="window.xemDiaChiDonRider('${safeSid}', this)"><i class="bi bi-geo-alt-fill text-danger me-1"></i>${cachedAddr ? 'Đã mở' : 'Tìm kiện'}</button>` : ''}
          </div>
        </div>
        <div class="small text-muted mt-1 d-flex flex-wrap gap-2" style="font-size:11px;">
          ${ord.zoneId ? `<span class="font-monospace text-primary fw-semibold"><i class="bi bi-diagram-3-fill me-1"></i>${escapeHtmlOffTip(ord.zoneId)}</span>` : ''}
          ${(ord.phuong || ord.quan) ? `<span><i class="bi bi-geo-alt me-1"></i>${escapeHtmlOffTip([ord.phuong, ord.quan].filter(Boolean).join(' • '))}</span>` : ''}
          ${ord.receivedTime ? `<span><i class="bi bi-clock me-1"></i>${escapeHtmlOffTip(ord.receivedTime)}</span>` : ''}
        </div>
        <div id="addrBoxDonTon_${escapeHtmlOffTip(sid)}">${cachedAddr ? buildRiderAddrBoxHtml(cachedAddr, ord) : ''}</div>
      </div>`;
  }).join('');
};

window.xemDiaChiDonRider = async function (orderId, btnEl) {
  const sid = String(orderId || '').trim().toUpperCase();
  if (!sid) return;
  window._kv2OrderAddressClientCache = window._kv2OrderAddressClientCache || {};
  const box = document.getElementById(`addrBoxDonTon_${sid}`);
  const ordFallback = (window._kv2RiderDonTonModalVisible || []).find(o => String(o.shipmentId || '').trim().toUpperCase() === sid) || null;
  const paint = (addrObj) => {
    if (!box) return;
    if (typeof window._kv2BuildRiderAddrBoxHtml === 'function') {
      box.innerHTML = window._kv2BuildRiderAddrBoxHtml(addrObj, ordFallback);
      return;
    }
    const street = addrObj.address || [addrObj.ward, addrObj.district].filter(Boolean).join(', ') || (ordFallback ? [ordFallback.phuong, ordFallback.quan].filter(Boolean).join(', ') : '');
    box.innerHTML = `
      <div class="mt-2 p-2 rounded-3 border border-primary-subtle bg-primary-subtle bg-opacity-25 small" style="font-size:11.5px; line-height:1.45;">
        <div class="fw-bold text-primary"><i class="bi bi-box-seam-fill text-primary me-1"></i>${addrObj.hasExactStreet ? 'Địa chỉ giao hàng:' : 'Thông tin tìm kiện:'}</div>
        <div class="text-dark fw-semibold mt-1">${escapeHtmlOffTip(street || 'Xem theo Sort Code')}</div>
        <div class="d-flex flex-wrap gap-1 mt-1">
          ${addrObj.sortCode ? `<span class="badge bg-dark text-warning font-monospace" style="font-size:10px;">Sort: ${escapeHtmlOffTip(addrObj.sortCode)}</span>` : ''}
          ${addrObj.locationType ? `<span class="badge bg-white text-dark border" style="font-size:10px;">🏠 ${escapeHtmlOffTip(addrObj.locationType)}</span>` : ''}
          ${Number(addrObj.weightKg || 0) > 0 ? `<span class="badge bg-info-subtle text-dark border" style="font-size:10px;">⚖️ ${addrObj.weightKg} kg</span>` : ''}
        </div>
      </div>`;
  };
  if (window._kv2OrderAddressClientCache[sid]) {
    paint(window._kv2OrderAddressClientCache[sid]);
    return;
  }
  const orig = btnEl ? btnEl.innerHTML : '';
  if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm"></span>'; }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 14000) : null;
  try {
    const res = await fetch(`${API_BASE}/order-address/${encodeURIComponent(sid)}`, { credentials: 'same-origin', signal: ctrl ? ctrl.signal : undefined });
    const json = await res.json();
    if (!res.ok || !json.success || !json.data) throw new Error(json.message || 'Không tra được thông tin kiện');
    window._kv2OrderAddressClientCache[sid] = json.data;
    paint(json.data);
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = '<i class="bi bi-check-lg text-success me-1"></i>Đã mở'; }
  } catch (e) {
    const msg = e && e.name === 'AbortError' ? 'SPX phản hồi chậm quá 14s — vui lòng bấm thử lại!' : (e.message || 'Không lấy được thông tin kiện lúc này');
    if (box) box.innerHTML = `<div class="mt-1 small text-danger"><i class="bi bi-exclamation-circle me-1"></i>${escapeHtmlOffTip(msg)}</div>`;
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
  } finally {
    if (timer) clearTimeout(timer);
  }
};

window.taiDiaChiHangLoatDonTonRider = async function () {
  const vis = (window._kv2RiderDonTonModalVisible || []).slice(0, 15);
  const ids = vis.map(o => String(o.shipmentId || '').trim().toUpperCase()).filter(Boolean);
  if (ids.length === 0) return;
  const btn = document.getElementById('btnTaiDiaChiNhanhRider');
  const orig = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang lấy...'; }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 18000) : null;
  try {
    const res = await fetch(`${API_BASE}/order-address/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      signal: ctrl ? ctrl.signal : undefined,
      body: JSON.stringify({ orderIds: ids })
    });
    const json = await res.json();
    if (!res.ok || !json.success) throw new Error(json.message || 'Không tra được thông tin kiện');
    window._kv2OrderAddressClientCache = window._kv2OrderAddressClientCache || {};
    Object.entries(json.results || {}).forEach(([k, v]) => { window._kv2OrderAddressClientCache[k] = v; });
    window.renderDanhSachDonTonRiderModal();
    if (typeof window.kv2Toast === 'function') window.kv2Toast(`📦 Đã tải thông tin tìm kiện cho ${json.count || 0} đơn hàng!`, 'success', 2800);
  } catch (e) {
    const msg = e && e.name === 'AbortError' ? 'SPX phản hồi chậm — vui lòng thử lại!' : e.message;
    if (typeof window.kv2Toast === 'function') window.kv2Toast('❌ ' + msg, 'danger');
  } finally {
    if (timer) clearTimeout(timer);
    if (btn) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.moModalDonTonCuaRider = async function(forceReload = false, filterZoneOpt = '') {
  const modalEl = damBaoModalDonTonCuaRider();
  const bodyEl = document.getElementById('bodyModalDonTonRider');
  const subEl = document.getElementById('subTitleModalDonTonRider');
  const searchInp = document.getElementById('txtTimMaDonTonRider');

  if (!forceReload) bootstrap.Modal.getOrCreateInstance(modalEl).show();
  if (bodyEl) {
    bodyEl.innerHTML = '<div class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải danh sách mã đơn chưa quét tuyến của bạn...</div>';
  }

  if (forceReload || !window.cachedInboundOrders || window.cachedInboundOrders.length === 0) {
    try {
      const hhRes = await fetch(`${API_BASE}/hang-hoa-data${forceReload ? '?force=1' : ''}`, { credentials: 'same-origin', cache: 'no-cache' });
      const hhData = await hhRes.json();
      if (hhData && Array.isArray(hhData.cachedInboundOrders)) {
        window.cachedInboundOrders = hhData.cachedInboundOrders;
        if (typeof cachedInboundOrders !== 'undefined') cachedInboundOrders = hhData.cachedInboundOrders;
      }
    } catch (e) {}
  }

  await window.taiDuLieuHoSoBoSungRider(forceReload);

  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  const myRd = rdList.find(r => String(r.id).trim() === String(user?.id || '').trim());
  if (!myRd) {
    if (bodyEl) bodyEl.innerHTML = '<div class="alert alert-warning m-2">Không tìm thấy thông tin tuyến của bạn.</div>';
    return;
  }

  const isBk = laRiderBackupBatKy(myRd);
  let targetZones = [];
  let targetPairs = [];
  let labelTuyen = '';
  let wardInfoLines = [];
  let isUnassignedBk = false;

  const pushWardUnique = (txt) => {
    const clean = String(txt || '').trim();
    if (clean && !wardInfoLines.includes(clean)) wardInfoLines.push(clean);
  };

  if (filterZoneOpt) {
    targetZones = tachZoneListSafe(filterZoneOpt);
    labelTuyen = `Zone ${targetZones.join(', ')}`;
  } else if (isBk) {
    const myBkRoutes = gomDanhSachTuyenCua1Backup(myRd.id, window._kv2ProfileBkTodayCache).filter(x => x.loai === 'DELI');
    if (myBkRoutes.length === 0) {
      isUnassignedBk = true;
      labelTuyen = 'Chưa xếp tuyến Backup Deli';
    } else {
      myBkRoutes.forEach(rt => {
        const info = traCuuZoneVaHubChoTuyen(rt.idGoc, rt.tenGoc, rt.tuyenGan);
        info.zones.forEach(z => { if (!targetZones.includes(z)) targetZones.push(z); });
        targetPairs.push({ quan: info.quan, phuongTokens: tachTokenPhuongSafe(info.phuong) });
        if (info.phuong || info.quan) pushWardUnique([info.phuong ? `P.${info.phuong}` : '', info.quan].filter(Boolean).join(' • '));
      });
      labelTuyen = targetZones.length > 0 ? `Zone ${targetZones.join(', ')}` : `Tuyến BK hôm nay (${myBkRoutes.length} tuyến)`;
    }
  } else {
    targetZones = tachZoneListSafe(myRd.zoneDeli || myRd.nhom || '');
    targetPairs = [{ quan: myRd.quanDeli || '', phuongTokens: tachTokenPhuongSafe(myRd.phuongDeli || '') }];
    labelTuyen = targetZones.length > 0 ? `Zone ${targetZones.join(', ')}` : `${myRd.quanDeli || ''} (P.${myRd.phuongDeli || '-'})`;
    if (myRd.phuongDeli || myRd.quanDeli) pushWardUnique([myRd.phuongDeli ? `P.${myRd.phuongDeli}` : '', myRd.quanDeli].filter(Boolean).join(' • '));
  }

  const stRes = isUnassignedBk ? { total: 0, mp: 0, wh: 0, hv: 0, orders: [] } : layDanhSachDonTonTheoZoneVaPhuong(targetZones, targetPairs);

  window._kv2RiderDonTonModalState = {
    filter: 'ALL',
    keyword: '',
    zoneFilter: filterZoneOpt || '',
    orders: stRes.orders,
    labelTuyen,
    wardInfoLines,
    isUnassignedBk
  };
  if (searchInp) searchInp.value = '';
  if (subEl) {
    subEl.innerText = isUnassignedBk
      ? 'Backup chưa được gán tuyến Deli hôm nay'
      : `${labelTuyen}${wardInfoLines.length ? ' • ' + wardInfoLines.join(' | ') : ''} — Tổng ${stRes.total} đơn (${stRes.hv} HV • ${stRes.mp} MP • ${stRes.wh} WH)`;
  }

  window.renderDanhSachDonTonRiderModal();
};

window.capNhatDonTonHoSoRider = function() {
  const cntEl = document.getElementById('profDonTonCount');
  const badgeEl = document.getElementById('profDonTonBadge');
  const subEl = document.getElementById('profDonTonBreakdown');
  if (!cntEl) return;

  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  if (!user || String(user.role || '').toUpperCase() !== 'RIDER') return;

  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  const myRd = rdList.find(r => String(r.id).trim() === String(user.id).trim());
  if (!myRd) return;

  const isBk = laRiderBackupBatKy(myRd);
  let targetZones = [];
  let targetPairs = [];
  let labelTuyen = '';
  let wardInfoLines = [];

  const traPhuongTuZoneList = (zList, fallbackPhuong, fallbackQuan) => {
    const hubList = window._kv2HubToHubCache || [];
    const foundWards = [];
    const pushWard = (txt) => {
      const clean = String(txt || '').trim();
      if (clean && !foundWards.includes(clean)) foundWards.push(clean);
    };
    (zList || []).forEach(z => {
      const zStrict = normZoneStrict(z);
      const zAscii = normZoneAscii(z);
      const hit = hubList.find(h => normZoneStrict(h.zoneId) === zStrict || normZoneAscii(h.zoneId) === zAscii);
      if (hit) {
        const pCu = String(hit.phuongCu || '').trim();
        const pMoi = String(hit.phuongMoi || '').trim();
        const qCu = String(hit.quanCu || '').trim();
        let wLabel = '';
        if (pCu && pMoi && boDauTiengVietPreview(pCu) !== boDauTiengVietPreview(pMoi)) {
          wLabel = `${pCu} (Mới: ${pMoi})`;
        } else {
          wLabel = pCu || pMoi;
        }
        if (wLabel && qCu) pushWard(`${wLabel} • ${qCu}`);
        else if (wLabel) pushWard(wLabel);
      }
    });
    if (foundWards.length === 0) {
      const pFb = String(fallbackPhuong || '').trim();
      const qFb = String(fallbackQuan || '').trim();
      if (pFb && pFb !== '-' && qFb) pushWard(`P.${pFb.replace(/^(?:p\.?|phường)\s*/i, '')} • ${qFb}`);
      else if (pFb && pFb !== '-') pushWard(`P.${pFb.replace(/^(?:p\.?|phường)\s*/i, '')}`);
      else if (qFb) pushWard(qFb);
    }
    return foundWards;
  };

  const boxTon = document.getElementById('boxDonTonTuyenRider');
  const hvAlertEl = document.getElementById('profDonTonHvAlert');
  const statusPillEl = document.getElementById('profDonTonStatusPill');

  if (isBk) {
    const myBkRoutes = gomDanhSachTuyenCua1Backup(myRd.id, window._kv2ProfileBkTodayCache).filter(x => x.loai === 'DELI');
    if (myBkRoutes.length === 0) {
      cntEl.innerText = '0';
      cntEl.className = 'fw-bold font-monospace text-secondary';
      cntEl.style.fontSize = '1.65rem';
      cntEl.style.lineHeight = '1.05';
      if (boxTon) boxTon.classList.remove('rider-ton-safe-blink', 'rider-ton-warn-blink');
      if (statusPillEl) {
        statusPillEl.className = 'badge bg-secondary';
        statusPillEl.innerText = 'Chờ xếp tuyến';
      }
      if (badgeEl) badgeEl.innerText = 'Chưa xếp tuyến';
      if (hvAlertEl) {
        hvAlertEl.className = 'small text-muted mt-1';
        hvAlertEl.style.fontSize = '10.5px';
        hvAlertEl.innerHTML = '<i class="bi bi-hourglass-split me-1"></i>Chưa có tuyến Deli gán hôm nay';
      }
      if (subEl) {
        subEl.innerHTML = '<div class="text-muted" style="font-size:10px; line-height:1.3;">Khi điều phối xếp tuyến Backup Deli, số đơn tồn &amp; đơn HV sẽ tự cập nhật tại đây.</div>';
      }
      return;
    }
    myBkRoutes.forEach(rt => {
      const info = traCuuZoneVaHubChoTuyen(rt.idGoc, rt.tenGoc, rt.tuyenGan);
      info.zones.forEach(z => { if (!targetZones.includes(z)) targetZones.push(z); });
      targetPairs.push({ quan: info.quan, phuongTokens: tachTokenPhuongSafe(info.phuong) });
      traPhuongTuZoneList(info.zones, info.phuong, info.quan).forEach(w => {
        if (!wardInfoLines.includes(w)) wardInfoLines.push(w);
      });
    });
    labelTuyen = targetZones.length > 0
      ? `Zone ${targetZones.join(', ')}`
      : `Tuyến BK hôm nay (${myBkRoutes.length} tuyến)`;
  } else {
    targetZones = tachZoneListSafe(myRd.zoneDeli || myRd.nhom || '');
    targetPairs = [{ quan: myRd.quanDeli || '', phuongTokens: tachTokenPhuongSafe(myRd.phuongDeli || '') }];
    labelTuyen = targetZones.length > 0
      ? `Zone ${targetZones.join(', ')}`
      : `${myRd.quanDeli || ''} (P.${myRd.phuongDeli || '-'})`;
    wardInfoLines = traPhuongTuZoneList(targetZones, myRd.phuongDeli, myRd.quanDeli);
  }

  const st = demDonTonTheoZoneVaPhuong(targetZones, targetPairs);
  const isUnder3 = st.total < 3;

  cntEl.innerText = st.total.toLocaleString('vi-VN');
  cntEl.className = `fw-bold font-monospace ${isUnder3 ? 'text-success' : 'text-danger'}`;
  cntEl.style.fontSize = '1.65rem';
  cntEl.style.lineHeight = '1.05';

  if (boxTon) {
    boxTon.classList.remove('rider-ton-safe-blink', 'rider-ton-warn-blink');
    boxTon.classList.add(isUnder3 ? 'rider-ton-safe-blink' : 'rider-ton-warn-blink');
  }

  if (statusPillEl) {
    if (st.total === 0) {
      statusPillEl.className = 'badge bg-success';
      statusPillEl.innerHTML = '<span class="rider-live-dot dot-green"></span>Sạch đơn';
    } else if (isUnder3) {
      statusPillEl.className = 'badge bg-success';
      statusPillEl.innerHTML = '<span class="rider-live-dot dot-green"></span>Dưới 3 đơn';
    } else {
      statusPillEl.className = 'badge bg-danger';
      statusPillEl.innerHTML = '<span class="rider-live-dot dot-red"></span>Cần xử lý';
    }
  }

  if (badgeEl) {
    badgeEl.innerText = st.hv > 0 ? `${st.total} đơn • ${st.hv} HV` : `${st.total} đơn tồn`;
  }

  if (hvAlertEl) {
    if (st.hv > 0) {
      hvAlertEl.className = 'rider-hv-alert-blink mt-1';
      hvAlertEl.innerHTML = `<i class="bi bi-exclamation-triangle-fill me-1"></i>Cần quét <b>${st.hv} đơn HV</b> ngay!`;
    } else {
      hvAlertEl.className = 'small text-success fw-semibold mt-1';
      hvAlertEl.style.fontSize = '10.5px';
      hvAlertEl.innerHTML = '<i class="bi bi-shield-check me-1"></i>0 đơn HV cần quét';
    }
  }

  if (subEl) {
    const wardLineHtml = wardInfoLines.length > 0
      ? `<div class="text-primary fw-bold mt-1" style="font-size:10px; line-height:1.25; word-break:break-word;"><i class="bi bi-geo-alt-fill me-1"></i>${escapeHtmlOffTip(wardInfoLines.join(' | '))}</div>`
      : '';
    subEl.innerHTML = `<div class="fw-semibold text-dark" style="font-size:10.5px;">MP: <b>${st.mp}</b> • WH: <b>${st.wh}</b></div><div class="text-muted font-monospace" style="font-size:9.8px; line-height:1.25; word-break:break-word;">${escapeHtmlOffTip(labelTuyen)}</div>${wardLineHtml}`;
  }
};

window.renderBoxNhomHoacTuyenBkRider = function() {
  const boxNhom = document.getElementById('boxNhomCuaToiRider');
  const sumNhomEl = document.getElementById('profNhomCuaToiSummary');
  const boxBk = document.getElementById('boxTuyenBackupHomNayRider');
  const bodyBkEl = document.getElementById('profTuyenBackupHomNayBody');
  if (!boxNhom || !boxBk) return;

  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  if (!user || String(user.role || '').toUpperCase() !== 'RIDER') return;

  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  const myRd = rdList.find(r => String(r.id).trim() === String(user.id).trim());
  if (!myRd) return;

  const bkToday = window._kv2ProfileBkTodayCache;
  const today = layNgayHomNayVNDDMM();
  const isBk = laRiderBackupBatKy(myRd);

  if (isBk) {
    // HỒ SƠ BACKUP -> Ẩn nút Nhóm của tôi, hiện ô Tuyến Backup hôm nay + Mã Zone + Hub trả hàng
    boxNhom.classList.add('d-none');
    boxBk.classList.remove('d-none');

    const myRoutes = gomDanhSachTuyenCua1Backup(myRd.id, bkToday);
    const bkGrp = layNhomBackupRider(myRd);
    const grpTagHtml = bkGrp.isQuanBK
      ? `<span class="badge bg-success ms-1" style="font-size:9.5px;">${escapeHtmlOffTip(bkGrp.shortBadge)}</span>`
      : `<span class="badge bg-warning text-dark ms-1" style="font-size:9.5px;">${escapeHtmlOffTip(bkGrp.shortBadge)}</span>`;

    if (myRoutes.length === 0) {
      if (bodyBkEl) {
        bodyBkEl.innerHTML = `
          <div class="p-2 rounded bg-white border border-secondary-subtle text-muted">
            <div class="fw-semibold text-dark mb-1" style="font-size:11.5px;"><i class="bi bi-hourglass-split text-warning me-1"></i>Chờ điều phối xếp tuyến ${grpTagHtml}</div>
            <div class="fst-italic" style="font-size:11px;">Ngày ${today.ddmm}: Hiện chưa có tuyến Backup nào được điều phối xếp cho bạn. Hãy bấm <b>Làm mới</b> khi nhận thông báo từ điều phối.</div>
          </div>`;
      }
      return;
    }

    const pickCnt = myRoutes.filter(r => r.loai === 'PICK').length;
    const deliCnt = myRoutes.filter(r => r.loai === 'DELI').length;
    const summaryParts = [];
    if (pickCnt > 0) summaryParts.push(`<span class="badge bg-warning text-dark">${pickCnt} tuyến PICK</span>`);
    if (deliCnt > 0) summaryParts.push(`<span class="badge bg-success">${deliCnt} tuyến DELI</span>`);

    if (bodyBkEl) {
      bodyBkEl.innerHTML = `
        <div class="d-flex flex-wrap align-items-center gap-1 mb-2">
          <span class="small fw-semibold text-success">Ngày ${today.ddmm}:</span>
          ${summaryParts.join('')}
          ${grpTagHtml}
        </div>` + myRoutes.map((rt, idx) => {
        const info = traCuuZoneVaHubChoTuyen(rt.idGoc, rt.tenGoc, rt.tuyenGan);
        const loaiBadge = rt.loai === 'PICK'
          ? '<span class="badge bg-warning text-dark me-1" style="font-size:10px;">PICK</span>'
          : '<span class="badge bg-success me-1" style="font-size:10px;">DELI</span>';
        const mCross = String(rt.nguoiGan || '').match(/\[Mượn\s+COT\s*([12])\s*(?:→|->|➔)\s*COT\s*([12])\]/i);
        const myCaNum = String(myRd?.ca || '').includes('2') ? '2' : (String(myRd?.ca || '').includes('1') ? '1' : '');
        const origCaNum = String(info?.rdGoc?.ca || '').includes('2') ? '2' : (String(info?.rdGoc?.ca || '').includes('1') ? '1' : '');
        const borrowedToCot = mCross ? `COT ${mCross[2]}` : (myCaNum && origCaNum && myCaNum !== origCaNum ? `COT ${origCaNum}` : '');
        const crossCotBadgeRider = borrowedToCot
          ? `<span class="badge kv2-cross-cot-badge me-1" style="font-size:10px;">🔄 Mượn sang ${borrowedToCot}</span>`
          : '';
        const rdGocLabel = (rt.tenGoc && rt.tenGoc !== 'TUYẾN TỔNG')
          ? `${rt.tenGoc}${rt.idGoc && rt.idGoc !== 'TUYẾN TỔNG' ? ' (' + rt.idGoc + ')' : ''}`
          : (info.rdGoc ? `${info.rdGoc.name} (${info.rdGoc.id})` : 'TUYẾN PHƯỜNG');
        const tonTuyen = rt.loai === 'DELI'
          ? demDonTonTheoZoneVaPhuong(info.zones, [{ quan: info.quan, phuongTokens: tachTokenPhuongSafe(info.phuong) }])
          : null;

        const safeZoneArg = String((info.zones || []).join(',')).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        return `
          <div class="p-2 rounded bg-white border ${borrowedToCot ? 'border-primary' : 'border-success-subtle'} ${idx > 0 ? 'mt-2' : ''} shadow-sm">
            <div class="d-flex justify-content-between align-items-center mb-1 gap-1">
              <div class="fw-bold text-dark" style="font-size:12px;">${loaiBadge}${crossCotBadgeRider}${escapeHtmlOffTip(rdGocLabel)}</div>
              ${tonTuyen ? `<button type="button" class="badge border-0 ${tonTuyen.hv > 0 ? 'bg-danger text-white' : 'bg-danger-subtle text-danger border border-danger-subtle'}" style="font-size:10px; cursor:pointer;" onclick="window.moModalDonTonCuaRider(false, '${safeZoneArg}')" title="Nhấn để xem danh sách mã đơn chưa quét của tuyến này">${tonTuyen.total} đơn tồn${tonTuyen.hv > 0 ? ' • ' + tonTuyen.hv + ' HV' : ''} <i class="bi bi-chevron-right"></i></button>` : ''}
            </div>
            <div class="small text-primary fw-semibold mb-1"><i class="bi bi-geo-alt-fill me-1"></i>${escapeHtmlOffTip(rt.tuyenGan)}</div>
            ${renderHtmlZoneVaHub(info)}
          </div>`;
      }).join('');
    }
  } else {
    // HỒ SƠ RIDER THƯỜNG -> Hiện nút Nhóm của tôi, ẩn ô Tuyến Backup hôm nay
    boxBk.classList.add('d-none');
    boxNhom.classList.remove('d-none');

    const myGroupName = chuanHoaTenNhomPreview(myRd);
    const members = rdList.filter(r => chuanHoaTenNhomPreview(r) === myGroupName);

    let offCount = 0;
    const assignedBkNames = [];
    let myOwnBks = [];

    members.forEach(m => {
      const schedVal = layGiaTriLichSheetTheoDDMM(m, today.ddmm);
      if (schedVal.toLowerCase().includes('off')) offCount++;
      const bks = timBackupTheTuyenChoRider(m.id, m.name, bkToday);
      bks.forEach(b => {
        if (!assignedBkNames.includes(b.tenBk)) assignedBkNames.push(b.tenBk);
      });
      if (String(m.id).trim() === String(myRd.id).trim()) myOwnBks = bks;
    });

    if (sumNhomEl) {
      const myBkLine = myOwnBks.length > 0
        ? `<div class="text-success fw-bold mt-1" style="font-size:11.5px;">🛡️ Backup gánh tuyến bạn: ${myOwnBks.map(b => `${escapeHtmlOffTip(b.tenBk)} (${b.loai})`).join(', ')}</div>`
        : '';
      const bkSummary = assignedBkNames.length > 0
        ? `<div class="text-success fw-semibold mt-1" style="font-size:11px;"><i class="bi bi-shield-check me-1"></i>BK thế tuyến: ${escapeHtmlOffTip(assignedBkNames.join(', '))}</div>`
        : '';
      sumNhomEl.innerHTML = `
        <div class="d-flex flex-wrap align-items-center gap-1">
          <span class="fw-bold text-dark" style="font-size:12.5px;">${escapeHtmlOffTip(myGroupName)}</span>
          <span class="badge bg-primary-subtle text-primary border border-primary-subtle" style="font-size:10px;">${members.length} RD</span>
          <span class="badge ${offCount > 0 ? 'bg-danger-subtle text-danger border border-danger-subtle' : 'bg-success-subtle text-success border border-success-subtle'}" style="font-size:10px;">Hôm nay: ${offCount} OFF</span>
        </div>${bkSummary}${myBkLine}`;
    }
  }
};

window._nhomCuaToiFilterState = { status: 'ALL', kw: '' };
window._nhomCuaToiMembersCache = null;

function damBaoModalNhomCuaToiRider() {
  let modalEl = document.getElementById('modalNhomCuaToiRider');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalNhomCuaToiRider" tabindex="-1" aria-hidden="true" style="z-index: 1080;">
        <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable" style="max-width: 96vw;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 18px; overflow: hidden;">
            <div class="modal-header text-white py-2 px-3" style="background: linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%);">
              <div style="min-width:0;">
                <h6 class="modal-title fw-bold mb-0 text-truncate" id="titleModalNhomCuaToiRider" style="font-size:0.94rem;">
                  <i class="bi bi-people-fill text-warning me-2"></i>NHÓM CỦA TÔI — LỊCH &amp; BACKUP HÔM NAY
                </h6>
                <div class="small opacity-75 text-truncate" id="subTitleModalNhomCuaToiRider" style="font-size:11px;"></div>
              </div>
              <button type="button" class="btn-close btn-close-white m-0 ms-2" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-2 p-md-3 bg-light" id="bodyModalNhomCuaToiRider" style="max-height: 72vh;"></div>
            <div class="modal-footer bg-white border-top py-2 px-3 d-flex justify-content-between align-items-center">
              <button type="button" class="btn btn-sm btn-outline-primary fw-bold" onclick="window.moModalNhomCuaToiRider(true)">
                <i class="bi bi-arrow-clockwise me-1"></i>Tải lại mới nhất
              </button>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalNhomCuaToiRider');
  }
  return modalEl;
}

window.locNhomCuaToiRider = function(statusKey) {
  window._nhomCuaToiFilterState.status = statusKey || 'ALL';
  window.renderDanhSachNhomCuaToiRider();
};

window.timNhomCuaToiRider = function(val) {
  window._nhomCuaToiFilterState.kw = (val || '').trim().toLowerCase();
  window.renderDanhSachNhomCuaToiRider();
};

window.renderDanhSachNhomCuaToiRider = function() {
  const bodyEl = document.getElementById('bodyModalNhomCuaToiRider');
  const cache = window._nhomCuaToiMembersCache;
  if (!bodyEl || !cache) return;

  const { enriched, sharedHubs, totalCnt, offCnt, bkAssignedCnt } = cache;
  const f = window._nhomCuaToiFilterState || { status: 'ALL', kw: '' };

  const filtered = enriched.filter(it => {
    if (f.status === 'OFF' && !it.isOff) return false;
    if (f.status === 'BK' && it.bks.length === 0) return false;
    if (f.status === 'WORK' && it.isOff) return false;
    if (f.kw) {
      const hay = `${it.m.name} ${it.m.id} ${it.m.phuongDeli || ''} ${it.zonesStr} ${it.bks.map(b => b.tenBk).join(' ')}`.toLowerCase();
      if (!hay.includes(f.kw)) return false;
    }
    return true;
  });

  // Khối gộp Hub trả hàng chung của nhóm (chỉ hiện 1 lần ở trên thay vì lặp 17 lần!)
  const sharedHubHtml = sharedHubs.length > 0
    ? `<div class="bg-white rounded-3 border border-success-subtle shadow-sm p-2 mb-2">
         <div class="d-flex align-items-center justify-content-between mb-1">
           <span class="fw-bold text-success" style="font-size:11px;"><i class="bi bi-geo-alt-fill me-1"></i>HUB TRẢ HÀNG CỦA NHÓM (chạm để mở Google Maps)</span>
           <span class="badge bg-success-subtle text-success border border-success-subtle" style="font-size:9.5px;">${sharedHubs.length} Hub</span>
         </div>
         <div class="d-flex flex-column gap-1">
           ${sharedHubs.map(h => {
             const dest = encodeURIComponent(h.diaChi || h.tenHub || '');
             const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
             return `
               <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" class="text-decoration-none p-2 rounded-2 bg-success-subtle border border-success-subtle d-flex align-items-center justify-content-between gap-2">
                 <div style="min-width:0; line-height:1.3;">
                   <div class="fw-bold text-success text-truncate" style="font-size:11.5px;">
                     <i class="bi bi-building-fill me-1"></i>${escapeHtmlOffTip(h.tenHub || 'Hub trả hàng')}
                     ${h.maHub ? `<span class="badge bg-success ms-1" style="font-size:9px;">${escapeHtmlOffTip(h.maHub)}</span>` : ''}
                   </div>
                   ${h.diaChi ? `<div class="text-secondary text-truncate" style="font-size:10.5px;">${escapeHtmlOffTip(h.diaChi)}</div>` : ''}
                 </div>
                 <span class="badge bg-white text-success border border-success flex-shrink-0" style="font-size:10px;"><i class="bi bi-map-fill me-1"></i>Maps</span>
               </a>`;
           }).join('')}
         </div>
       </div>`
    : '';

  const mkChip = (k, lbl, cnt, tone) => `
    <button type="button" class="kv2-chip ${tone} ${f.status === k ? 'is-active' : ''}" onclick="window.locNhomCuaToiRider('${k}')">
      ${lbl} <span class="badge bg-secondary ms-1">${cnt}</span>
    </button>`;

  const filterBarHtml = `
    <div class="bg-white rounded-3 border shadow-sm p-2 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-2">
      <div class="d-flex flex-wrap gap-1">
        ${mkChip('ALL', 'Tất cả', totalCnt, '')}
        ${mkChip('OFF', '🔴 OFF hôm nay', offCnt, 'chip-red')}
        ${mkChip('BK', '🛡️ Có Backup', bkAssignedCnt, 'chip-green')}
        ${mkChip('WORK', '🟢 Đi làm', totalCnt - offCnt, 'chip-blue')}
      </div>
      <input type="text" class="form-control form-control-sm" style="max-width:210px;" value="${escapeHtmlOffTip(f.kw)}" placeholder="🔍 Tìm tên, ID, phường..." oninput="window.timNhomCuaToiRider(this.value)">
    </div>`;

  // Mobile: Thẻ thành viên siêu gọn (không kéo ngang)
  const mobileListHtml = filtered.length === 0
    ? '<div class="bg-white rounded-3 border p-4 text-center text-muted small">Không có thành viên nào khớp bộ lọc.</div>'
    : filtered.map(it => {
        const { m, isMe, isOff, schedVal, bks, zonesStr } = it;
        const stBadge = isOff
          ? `<span class="badge bg-danger flex-shrink-0" style="font-size:10px;">${escapeHtmlOffTip(schedVal || 'OFF')}</span>`
          : '<span class="badge bg-success-subtle text-success border border-success-subtle flex-shrink-0" style="font-size:10px;">Đi làm</span>';
        const cardBorder = isMe ? 'border-primary border-2' : (isOff ? 'border-danger border-2' : 'border-secondary-subtle');
        const cardBg = isMe ? 'background:#eff6ff;' : (isOff ? 'background:#fff5f5;' : 'background:#ffffff;');

        let bkLineHtml = '';
        if (bks.length > 0) {
          bkLineHtml = bks.map(b => `
            <div class="mt-1 px-2 py-1 rounded-2 bg-success-subtle border border-success-subtle d-flex align-items-center justify-content-between gap-2" style="font-size:11px;">
              <div class="text-truncate">
                <span class="badge ${b.loai === 'PICK' ? 'bg-warning text-dark' : 'bg-success'} me-1" style="font-size:9px;">${b.loai}</span>
                <b class="text-success">${escapeHtmlOffTip(b.tenBk)}</b>
                <span class="text-muted font-monospace" style="font-size:10px;">(${escapeHtmlOffTip(b.idBk)})</span>
              </div>
              ${b.phone ? `<a href="tel:${escapeHtmlOffTip(b.phone)}" class="badge bg-success text-white text-decoration-none flex-shrink-0"><i class="bi bi-telephone-fill me-1"></i>${escapeHtmlOffTip(b.phone)}</a>` : ''}
            </div>`).join('');
        } else if (isOff) {
          bkLineHtml = '<div class="mt-1"><span class="badge bg-warning-subtle text-danger border border-warning" style="font-size:10px;">⏳ Chưa xếp Backup thế tuyến</span></div>';
        }

        return `
          <div class="rounded-3 border ${cardBorder} shadow-sm px-2 py-2" style="${cardBg}">
            <div class="d-flex justify-content-between align-items-center gap-2">
              <div class="fw-bold text-dark text-truncate" style="font-size:12.5px;">
                ${escapeHtmlOffTip(m.name)} ${isMe ? '<span class="badge bg-primary ms-1" style="font-size:9px;">Bạn</span>' : ''}
              </div>
              ${stBadge}
            </div>
            <div class="d-flex flex-wrap align-items-center gap-1 text-muted mt-0" style="font-size:10.5px;">
              <span class="font-monospace fw-semibold text-dark">${escapeHtmlOffTip(m.id)}</span>
              <span>•</span>
              <span>P.${escapeHtmlOffTip(m.phuongDeli || '-')}</span>
              ${zonesStr ? `<span>•</span><span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace" style="font-size:9.5px;">${escapeHtmlOffTip(zonesStr)}</span>` : ''}
            </div>
            ${bkLineHtml}
          </div>`;
      }).join('');

  // Desktop: Bảng gọn sạch không lặp khối Hub to
  const desktopRowsHtml = filtered.length === 0
    ? '<tr><td colspan="5" class="text-center py-4 text-muted">Không có thành viên nào khớp bộ lọc.</td></tr>'
    : filtered.map((it, idx) => {
        const { m, isMe, isOff, schedVal, bks, zonesStr } = it;
        const stHtml = isOff
          ? `<span class="badge bg-danger">${escapeHtmlOffTip(schedVal || 'OFF')}</span>`
          : '<span class="badge bg-success-subtle text-success border border-success-subtle">Đi làm</span>';
        let bkCell = '<span class="text-muted small">—</span>';
        if (bks.length > 0) {
          bkCell = bks.map(b => `
            <div class="p-1 rounded bg-success-subtle border border-success-subtle mb-1">
              <span class="badge ${b.loai === 'PICK' ? 'bg-warning text-dark' : 'bg-success'} me-1" style="font-size:9px;">${b.loai}</span>
              <b class="text-success">${escapeHtmlOffTip(b.tenBk)}</b> <span class="font-monospace text-muted small">(${escapeHtmlOffTip(b.idBk)})</span>
              ${b.phone ? `<span class="ms-2 font-monospace small text-dark"><i class="bi bi-telephone-fill me-1"></i>${escapeHtmlOffTip(b.phone)}</span>` : ''}
            </div>`).join('');
        } else if (isOff) {
          bkCell = '<span class="badge bg-warning-subtle text-danger border border-warning">Chưa xếp Backup</span>';
        }
        const rowCls = isMe ? 'table-info' : (isOff ? 'table-danger' : '');
        return `
          <tr class="${rowCls}">
            <td class="text-muted small">${idx + 1}</td>
            <td class="text-start">
              <div class="fw-bold text-dark">${escapeHtmlOffTip(m.name)} ${isMe ? '<span class="badge bg-primary ms-1" style="font-size:9.5px;">Bạn</span>' : ''}</div>
              <div class="small text-muted font-monospace">${escapeHtmlOffTip(m.id)} • ${escapeHtmlOffTip(m.quanDeli || '')} (P.${escapeHtmlOffTip(m.phuongDeli || '-')})</div>
            </td>
            <td>${zonesStr ? `<span class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace">${escapeHtmlOffTip(zonesStr)}</span>` : '<span class="text-muted">—</span>'}</td>
            <td>${stHtml}</td>
            <td class="text-start">${bkCell}</td>
          </tr>`;
      }).join('');

  bodyEl.innerHTML = `
    <div class="row g-2 text-center mb-2">
      <div class="col-4"><div class="bg-white rounded-3 border p-2 shadow-sm"><div class="text-muted fw-bold" style="font-size:10px;">THÀNH VIÊN</div><div class="fs-5 fw-bold font-monospace text-dark">${totalCnt}</div></div></div>
      <div class="col-4"><div class="bg-danger-subtle rounded-3 border border-danger-subtle p-2 shadow-sm"><div class="text-danger fw-bold" style="font-size:10px;">OFF HÔM NAY</div><div class="fs-5 fw-bold font-monospace text-danger">${offCnt}</div></div></div>
      <div class="col-4"><div class="bg-success-subtle rounded-3 border border-success-subtle p-2 shadow-sm"><div class="text-success fw-bold" style="font-size:10px;">CÓ BACKUP</div><div class="fs-5 fw-bold font-monospace text-success">${bkAssignedCnt}</div></div></div>
    </div>
    ${sharedHubHtml}
    ${filterBarHtml}
    <div class="d-md-none d-flex flex-column gap-2">${mobileListHtml}</div>
    <div class="table-responsive bg-white rounded-3 border shadow-sm d-none d-md-block">
      <table class="table table-sm table-bordered table-hover align-middle text-center mb-0" style="font-size: 12.5px;">
        <thead class="table-light sticky-top">
          <tr>
            <th style="width: 38px;">#</th>
            <th class="text-start" style="min-width: 195px;">Rider / Địa Bàn</th>
            <th style="width: 130px;">Mã Zone</th>
            <th style="width: 95px;">Lịch Hôm Nay</th>
            <th class="text-start" style="min-width: 225px;">Backup Xếp Thế Tuyến</th>
          </tr>
        </thead>
        <tbody>${desktopRowsHtml}</tbody>
      </table>
    </div>`;
};

window.moModalNhomCuaToiRider = async function(forceReload = false) {
  const modalEl = damBaoModalNhomCuaToiRider();
  const bodyEl = document.getElementById('bodyModalNhomCuaToiRider');
  const titleEl = document.getElementById('titleModalNhomCuaToiRider');
  const subEl = document.getElementById('subTitleModalNhomCuaToiRider');

  if (!forceReload) {
    window._nhomCuaToiFilterState = { status: 'ALL', kw: '' };
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
  if (bodyEl) {
    bodyEl.innerHTML = '<div class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải danh sách nhóm, tên Backup thế tuyến &amp; Hub trả hàng...</div>';
  }

  await window.taiDuLieuHoSoBoSungRider(forceReload);

  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  const myRd = rdList.find(r => String(r.id).trim() === String(user?.id || '').trim());
  if (!myRd) {
    if (bodyEl) bodyEl.innerHTML = '<div class="alert alert-warning m-2">Không tìm thấy thông tin nhóm của bạn.</div>';
    return;
  }

  const today = layNgayHomNayVNDDMM();
  const myGroupName = chuanHoaTenNhomPreview(myRd);
  const bkToday = window._kv2ProfileBkTodayCache;

  const members = rdList
    .filter(r => chuanHoaTenNhomPreview(r) === myGroupName)
    .sort((a, b) => {
      const aOff = layGiaTriLichSheetTheoDDMM(a, today.ddmm).toLowerCase().includes('off') ? 0 : 1;
      const bOff = layGiaTriLichSheetTheoDDMM(b, today.ddmm).toLowerCase().includes('off') ? 0 : 1;
      if (aOff !== bOff) return aOff - bOff;
      if (String(a.id).trim() === String(myRd.id).trim()) return -1;
      if (String(b.id).trim() === String(myRd.id).trim()) return 1;
      const cmpW = soSanhPhuongPreview(a, b);
      if (cmpW !== 0) return cmpW;
      return (a.name || '').localeCompare(b.name || '', 'vi');
    });

  const hubDedupMap = new Map();
  let offCnt = 0;
  let bkAssignedCnt = 0;

  const enriched = members.map(m => {
    const isMe = String(m.id).trim() === String(myRd.id).trim();
    const schedVal = layGiaTriLichSheetTheoDDMM(m, today.ddmm);
    const isOff = schedVal.toLowerCase().includes('off');
    if (isOff) offCnt++;
    const rawBks = timBackupTheTuyenChoRider(m.id, m.name, bkToday);
    const bks = rawBks.map(b => {
      const bkRdObj = rdList.find(x => String(x.id).trim() === String(b.idBk).trim());
      return { ...b, phone: bkRdObj?.phone || '' };
    });
    if (bks.length > 0) bkAssignedCnt++;
    const zoneHub = traCuuZoneVaHubChoTuyen(m.id, m.name, `${m.quanDeli || ''} (P.${m.phuongDeli || '-'})`);
    const zonesStr = (zoneHub && Array.isArray(zoneHub.zones) && zoneHub.zones.length > 0) ? zoneHub.zones.join(', ') : '';
    const hubsList = (zoneHub && Array.isArray(zoneHub.hubs)) ? zoneHub.hubs : [];
    hubsList.forEach(h => {
      const hk = `${h.maHub || ''}|${h.tenHub || ''}`.trim();
      if (hk && !hubDedupMap.has(hk)) hubDedupMap.set(hk, h);
    });
    return { m, isMe, schedVal, isOff, bks, zonesStr };
  });

  if (titleEl) {
    titleEl.innerHTML = `<i class="bi bi-people-fill text-warning me-2"></i>NHÓM CỦA TÔI: ${escapeHtmlOffTip(myGroupName)}`;
  }
  if (subEl) {
    subEl.innerText = `Ngày ${today.full} • ${members.length} thành viên • ${offCnt} RD OFF hôm nay`;
  }

  window._nhomCuaToiMembersCache = {
    enriched,
    sharedHubs: [...hubDedupMap.values()],
    totalCnt: members.length,
    offCnt,
    bkAssignedCnt
  };
  window.renderDanhSachNhomCuaToiRider();
};

window.taiDuLieuHoSoBoSungRider = async function(forceReload = false) {
  let user = window.currentUser;
  if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
  if (!user || String(user.role || '').toUpperCase() !== 'RIDER') return;

  try {
    const tasks = [
      layDuLieuHubToHubCached(),
      layDuLieuBackupHomNayChoHoSo(forceReload)
    ];
    if ((!window.ridersData || window.ridersData.length === 0) && typeof loadRiderData === 'function') {
      tasks.push(loadRiderData());
    }
    if ((!window.cachedInboundOrders || window.cachedInboundOrders.length === 0) && typeof loadHangHoaData === 'function') {
      tasks.push(loadHangHoaData(true));
    }
    await Promise.all(tasks);

    window.renderBoxNhomHoacTuyenBkRider();
    window.capNhatDonTonHoSoRider();
    taiSlotNhomTuanSauChoRider();
  } catch (e) {}
};

document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => { window.taiDuLieuHoSoBoSungRider(false); }, 700);
});





// --- Rider Supplement Modal ---
// =======================================================================
// ======= MODAL RIDER BỔ SUNG THÊM THÔNG TIN CHO ĐƠN XIN NGHỈ ===========
// =======================================================================

window._riderSupplementTarget = null;

function damBaoModalRiderBoSungThongTinOff() {
  let modalEl = document.getElementById('modalRiderBoSungThongTinOff');
  if (!modalEl) {
    if (!document.getElementById('kv2BoSungOffEasyUiCss')) {
      const st = document.createElement('style');
      st.id = 'kv2BoSungOffEasyUiCss';
      st.textContent = `
        .kv2-bs-swap-strip {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 13px; padding: 10px 12px;
        }
        .kv2-bs-slot-grid {
          display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px;
        }
        @media (min-width: 480px) { .kv2-bs-slot-grid { grid-template-columns: repeat(7, minmax(0, 1fr)); } }
        .kv2-bs-day-tile {
          border-radius: 11px; padding: 7px 3px; text-align: center; cursor: pointer;
          border: 1.5px solid #cbd5e1; background: #ffffff; color: #0f172a;
          transition: all .14s; user-select: none; line-height: 1.2;
        }
        .kv2-bs-day-tile.is-free { background: #f0fdf4; border-color: #86efac; color: #14532d; }
        .kv2-bs-day-tile.is-busy { background: #fff7ed; border-color: #fdba74; color: #9a3412; }
        .kv2-bs-day-tile.is-holiday { background: #f5f3ff; border-color: #c4b5fd; color: #6d28d9; opacity: 0.72; cursor: not-allowed; }
        .kv2-bs-day-tile.is-selected {
          background: #2563eb !important; border-color: #1e3a8a !important; color: #ffffff !important;
          transform: translateY(-1px); box-shadow: 0 4px 12px rgba(37, 99, 235, 0.32);
        }
        .kv2-bs-day-tile.is-selected .bs-sub { color: #dbeafe !important; }
        html.kv2-dark-mode #modalRiderBoSungThongTinOff .modal-content { background: #0f172a !important; color: #f8fafc !important; border: 1px solid #334155 !important; }
        html.kv2-dark-mode #modalRiderBoSungThongTinOff .modal-footer { background: #111827 !important; border-top-color: #334155 !important; }
        html.kv2-dark-mode .kv2-bs-swap-strip { background: #1e293b !important; border-color: #334155 !important; color: #f8fafc !important; }
        html.kv2-dark-mode .kv2-bs-day-tile.is-free { background: rgba(22, 163, 74, 0.18) !important; border-color: rgba(74, 222, 128, 0.5) !important; color: #bbf7d0 !important; }
        html.kv2-dark-mode .kv2-bs-day-tile.is-busy { background: rgba(245, 158, 11, 0.2) !important; border-color: rgba(251, 191, 36, 0.55) !important; color: #fde68a !important; }
        html.kv2-dark-mode .kv2-bs-day-tile.is-holiday { background: rgba(139, 92, 246, 0.2) !important; border-color: rgba(167, 139, 250, 0.5) !important; color: #ddd6fe !important; }
      `;
      document.head.appendChild(st);
    }
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalRiderBoSungThongTinOff" tabindex="-1" aria-hidden="true" style="z-index: 1082;">
        <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 18px; overflow:hidden;">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#1d4ed8,#0f766e);">
              <h6 class="modal-title fw-bold mb-0" id="titleModalRiderBoSungOff">
                <i class="bi bi-calendar2-week-fill me-1"></i>ĐỔI NGÀY OFF TRỰC TIẾP TRÊN ĐƠN NÀY
              </h6>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3">
              <div class="alert alert-danger py-2 px-2 small mb-2 fw-semibold" style="border-radius:10px; font-size:11.5px;">
                <i class="bi bi-exclamation-octagon-fill me-1"></i><b>KHÔNG tạo thêm đơn OFF mới!</b> Chọn ngày mới ngay bên dưới để cập nhật thẳng lên đơn cũ.
              </div>

              <!-- TÓM TẮT TRỰC QUAN: ĐƠN CŨ ➔ NGÀY MỚI -->
              <div id="boxRiderBoSungInfoDon" class="kv2-bs-swap-strip mb-2 small"></div>
              <div id="boxRiderBoSungYeuCauFte" class="alert alert-warning border-warning py-2 px-2 small mb-3" style="border-radius:11px;"></div>

              <!-- MỤC CHỌN ĐỔI NGÀY OFF MỚI SIÊU DỄ HIỂU (7 Ô CHẠM TUẦN SAU + TÙY CHỌN NGÀY KHÁC) -->
              <div id="boxRiderChonDoiNgayBoSung" class="d-none rounded-3 p-2 px-3 mb-3 border border-2 border-primary bg-primary-subtle">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="fw-bold text-primary small"><i class="bi bi-hand-index-thumb-fill me-1"></i>Bước 1: Chạm chọn 1 ngày OFF mới (Tuần sau)</span>
                  <span class="badge bg-white text-primary border" id="lblBoSungSlotScope" style="font-size:9.5px;">Slot nhóm</span>
                </div>
                <div class="text-muted mb-2" style="font-size:10.5px;">🟢 Xanh = còn trống slot • 🟠 Cam = đã có đồng đội chọn</div>
                <div id="gridBoSung7NgayTuanSau" class="kv2-bs-slot-grid mb-2"></div>

                <div class="d-flex justify-content-between align-items-center pt-1 border-top border-primary-subtle">
                  <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none fw-bold" style="font-size:11px;" onclick="window.toggleChonNgayKhacBoSungRider()">
                    <i class="bi bi-calendar3 me-1"></i><span id="txtToggleNgayKhacBoSung">Chọn ngày khác / Nhiều ngày ▾</span>
                  </button>
                  <div class="btn-group btn-group-sm d-none" id="grpRadioKieuBoSung" role="group">
                    <input type="radio" class="btn-check" name="radBoSungKieuNgay" id="radBoSung1Ngay" checked onchange="window.toggleKieuDoiNgayBoSungRider()">
                    <label class="btn btn-outline-primary py-0 px-2 fw-bold" for="radBoSung1Ngay" style="font-size:10.5px;">1 ngày</label>
                    <input type="radio" class="btn-check" name="radBoSungKieuNgay" id="radBoSungNhieuNgay" onchange="window.toggleKieuDoiNgayBoSungRider()">
                    <label class="btn btn-outline-primary py-0 px-2 fw-bold" for="radBoSungNhieuNgay" style="font-size:10.5px;">Nhiều ngày</label>
                  </div>
                </div>

                <div id="wrapManualDateBoSung" class="d-none mt-2">
                  <div id="wrapBoSung1Ngay">
                    <input type="date" id="inpBoSungNgayMoi1" class="form-control form-control-sm fw-bold border-primary" onchange="window.onChonManualDateBoSungRider()">
                  </div>
                  <div id="wrapBoSungNhieuNgay" class="d-none row g-2">
                    <div class="col-6">
                      <label class="small fw-bold text-dark mb-1" style="font-size:11px;">Từ ngày:</label>
                      <input type="date" id="inpBoSungTuNgay" class="form-control form-control-sm fw-bold border-primary" onchange="window.capNhatPreviewDoiNgayBoSungRider()">
                    </div>
                    <div class="col-6">
                      <label class="small fw-bold text-dark mb-1" style="font-size:11px;">Đến hết ngày:</label>
                      <input type="date" id="inpBoSungDenNgay" class="form-control form-control-sm fw-bold border-primary" onchange="window.capNhatPreviewDoiNgayBoSungRider()">
                    </div>
                  </div>
                </div>
                <div id="previewBoSungDoiNgay" class="small fw-bold text-primary mt-2 d-none"></div>
              </div>
              <div id="wrapNutMoDoiNgayBoSungTuyChon" class="mb-2 d-none">
                <button type="button" class="btn btn-xs btn-outline-primary fw-bold py-1 px-2" style="font-size:11px;" onclick="document.getElementById('boxRiderChonDoiNgayBoSung').classList.remove('d-none'); document.getElementById('wrapNutMoDoiNgayBoSungTuyChon').classList.add('d-none'); window.renderLuoi7NgayBoSungRider();">
                  <i class="bi bi-calendar2-week me-1"></i>Muốn đổi sang ngày OFF khác? Bấm để chọn ngày mới
                </button>
              </div>

              <div class="mb-2">
                <label class="form-label small fw-bold text-dark mb-1">
                  <i class="bi bi-chat-left-text-fill text-primary me-1"></i>Bước 2: Ghi chú thêm (không bắt buộc nếu đã chọn ngày mới):
                </label>
                <textarea id="txtRiderNoiDungBoSung" class="form-control form-control-sm border-primary" rows="2" placeholder="VD: Em xin đổi sang ngày mới này theo yêu cầu điều phối ạ..."></textarea>
              </div>

              <div class="mb-2">
                <label class="form-label small fw-bold text-dark mb-1" id="lblRiderAnhBoSung">
                  <i class="bi bi-camera-fill text-danger me-1"></i>Ảnh minh chứng bổ sung (nếu Điều phối yêu cầu):
                </label>
                <input type="file" id="fileRiderAnhBoSung" class="form-control form-control-sm border-warning" accept="image/*" onchange="window.previewAnhRiderBoSung(this)">
                <div id="wrapPreviewAnhRiderBoSung" class="mt-2 d-none text-center">
                  <img id="imgPreviewAnhRiderBoSung" src="" alt="Preview ảnh bổ sung" class="img-thumbnail" style="max-height: 150px; object-fit: contain;">
                </div>
                <div id="wrapAnhCuRiderBoSung" class="mt-1 d-none small text-muted"></div>
              </div>
            </div>
            <div class="modal-footer bg-light py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <button type="button" class="btn btn-sm btn-outline-danger fw-bold px-2" id="btnRiderSkipBoSungMeetFte" onclick="window.boQuaDoiNgayVoBanGapFteRider(window._riderSupplementTarget?.rowIndex, this)">
                <i class="bi bi-person-walking me-1"></i>Bỏ qua → Vô bàn gặp FTE
              </button>
              <div class="d-flex gap-2 ms-auto">
                <button type="button" class="btn btn-sm btn-secondary fw-bold px-3" data-bs-dismiss="modal">Đóng</button>
                <button type="button" class="btn btn-sm btn-primary fw-bold px-3" id="btnRiderGuiBoSungOff" onclick="window.guiThongTinBoSungRider()">
                  <i class="bi bi-send-fill me-1"></i>Xác nhận đổi ngày / bổ sung
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalRiderBoSungThongTinOff');
  }
  return modalEl;
}

window.toggleChonNgayKhacBoSungRider = function(forceOpen) {
  const wrap = document.getElementById('wrapManualDateBoSung');
  const grp = document.getElementById('grpRadioKieuBoSung');
  const txt = document.getElementById('txtToggleNgayKhacBoSung');
  if (!wrap) return;
  const open = typeof forceOpen === 'boolean' ? forceOpen : wrap.classList.contains('d-none');
  wrap.classList.toggle('d-none', !open);
  if (grp) grp.classList.toggle('d-none', !open);
  if (txt) txt.innerText = open ? 'Thu gọn chọn ngày khác ▴' : 'Chọn ngày khác / Nhiều ngày ▾';
};

window.onChonManualDateBoSungRider = function() {
  window._riderBoSungPickedTileIso = document.getElementById('inpBoSungNgayMoi1')?.value || '';
  window.renderLuoi7NgayBoSungRider(false);
  window.capNhatPreviewDoiNgayBoSungRider();
};

window.chonO7NgayBoSungRider = function(iso) {
  const inp = document.getElementById('inpBoSungNgayMoi1');
  const rad1 = document.getElementById('radBoSung1Ngay');
  if (rad1) rad1.checked = true;
  document.getElementById('wrapBoSung1Ngay')?.classList.remove('d-none');
  document.getElementById('wrapBoSungNhieuNgay')?.classList.add('d-none');
  const nextIso = window._riderBoSungPickedTileIso === iso ? '' : iso;
  window._riderBoSungPickedTileIso = nextIso;
  if (inp) inp.value = nextIso;
  window.renderLuoi7NgayBoSungRider(false);
  window.capNhatPreviewDoiNgayBoSungRider();
};

window.renderLuoi7NgayBoSungRider = async function(fetchFreshSlots = false) {
  const grid = document.getElementById('gridBoSung7NgayTuanSau');
  if (!grid) return;
  const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
  if (days.length !== 7) {
    grid.innerHTML = '<div class="small text-muted" style="grid-column:1/-1;">Bấm "Chọn ngày khác" bên dưới để chọn ngày OFF mới.</div>';
    window.toggleChonNgayKhacBoSungRider(true);
    return;
  }
  if (fetchFreshSlots && !window._riderNextWeekSlotInfo) {
    try {
      const res = await fetch(`${API_BASE}/xin-off/group-next-week?_t=${Date.now()}`, { credentials: 'same-origin' });
      const d = await res.json();
      if (d && d.success) window._riderNextWeekSlotInfo = d;
    } catch (e) {}
  }
  const slotInfo = window._riderNextWeekSlotInfo || {};
  const slotsByDate = slotInfo.slotsByDate || {};
  const scopeEl = document.getElementById('lblBoSungSlotScope');
  if (scopeEl && slotInfo.scopeLabel) scopeEl.innerText = slotInfo.scopeLabel;

  // Nhận diện ngày lễ chung (>= 85% toàn kho OFF)
  const holidaySet = new Set();
  const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
  const dhList = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);
  if (rdList.length >= 20 && dhList.length > 0) {
    days.forEach(d => {
      const dh = dhList.find(x => String(x.date || '').startsWith(d.dateStr));
      if (!dh) return;
      let offC = 0;
      rdList.forEach(r => { if (String(r.dailySchedule?.[dh.date] || '').toLowerCase().includes('off')) offC++; });
      if ((offC / rdList.length) >= 0.85) holidaySet.add(d.dateStr);
    });
  }

  const pickedIso = window._riderBoSungPickedTileIso || document.getElementById('inpBoSungNgayMoi1')?.value || '';
  grid.innerHTML = days.map(d => {
    const isHol = holidaySet.has(d.dateStr);
    const holders = slotsByDate[d.dateStr] || [];
    const isSel = pickedIso === d.iso;
    let cls = 'kv2-bs-day-tile ' + (isHol ? 'is-holiday' : (holders.length > 0 ? 'is-busy' : 'is-free'));
    if (isSel) cls += ' is-selected';
    const sub = isHol ? '🎉 Lễ' : (holders.length > 0 ? `⚠️ ${holders.length} RD` : '✓ Trống');
    const clickAttr = isHol ? '' : `onclick="window.chonO7NgayBoSungRider('${d.iso}')"`;
    const tip = holders.length ? `Đã có: ${holders.map(h => h.riderName).join(', ')}` : (isHol ? 'Ngày lễ chung toàn kho' : 'Ngày còn trống slot');
    return `
      <div class="${cls}" ${clickAttr} title="${escapeHtmlOffTip(d.thu + ' ' + d.dateStr + ' — ' + tip)}">
        <div class="fw-bold" style="font-size:10.5px;">${escapeHtmlOffTip(d.thuNgan)}</div>
        <div class="font-monospace fw-bold" style="font-size:12px;">${escapeHtmlOffTip(d.dateStr)}</div>
        <div class="bs-sub fw-bold" style="font-size:9.5px;">${sub}</div>
      </div>`;
  }).join('');
};

window.previewAnhRiderBoSung = function(inputEl) {
  const wrap = document.getElementById('wrapPreviewAnhRiderBoSung');
  const img = document.getElementById('imgPreviewAnhRiderBoSung');
  const file = inputEl?.files?.[0];
  if (!file || !wrap || !img) {
    if (wrap) wrap.classList.add('d-none');
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    img.src = e.target.result;
    wrap.classList.remove('d-none');
  };
  reader.readAsDataURL(file);
};

window.moBoSungThongTinDonOff = function(rowIndex, opts = {}) {
  let item = window._riderMyReqByRow && window._riderMyReqByRow[Number(rowIndex)];
  if (!item && Array.isArray(window._lastRiderMyRequestsList)) {
    item = window._lastRiderMyRequestsList.find(r => Number(r.rowIndex) === Number(rowIndex));
    if (item) {
      window._riderMyReqByRow = window._riderMyReqByRow || {};
      window._riderMyReqByRow[Number(rowIndex)] = item;
    }
  }
  if (!item) return alert('Không tìm thấy dữ liệu đơn cần bổ sung!');

  const modalEl = damBaoModalRiderBoSungThongTinOff();
  window._riderSupplementTarget = item;

  const ngayHienThi = dinhDangChuoiNgayNghiKemThu(item.ngayNghi, item.timestamp);
  const fteClean = window.chuanHoaTenFteChiTenClient(item.nguoiDuyet || '');
  const infoBox = document.getElementById('boxRiderBoSungInfoDon');
  if (infoBox) {
    infoBox.innerHTML = `
      <div style="min-width:0; flex:1;">
        <div class="text-muted" style="font-size:10.5px;">Đơn cũ của bạn:</div>
        <div class="fw-bold text-danger">${escapeHtmlOffTip(ngayHienThi)}</div>
      </div>
      <div class="fs-5 fw-bold text-primary px-1">➔</div>
      <div class="text-end" style="min-width:0; flex:1;">
        <div class="text-muted" style="font-size:10.5px;">Đổi sang ngày mới:</div>
        <div class="fw-bold text-muted" id="lblBoSungNewDateLive">Chưa chọn</div>
      </div>`;
  }

  const reqBox = document.getElementById('boxRiderBoSungYeuCauFte');
  const reqText = String(item.yeuCauBoSung || '').trim();
  const needPhotoHint = /(ảnh|hình|minh chứng|chụp)/i.test(reqText);
  const needChangeDateHint = Boolean(opts && opts.forceOpenChangeDate) || /(\[YÊU CẦU ĐỔI NGÀY OFF\]|đổi ngày off|đổi sang ngày|chọn ngày khác|ngày gợi ý)/i.test(reqText);
  const titleEl = document.getElementById('titleModalRiderBoSungOff');
  if (titleEl) {
    titleEl.innerHTML = needChangeDateHint
      ? '<i class="bi bi-calendar2-week-fill me-1"></i>ĐỔI NGÀY OFF TRỰC TIẾP TRÊN ĐƠN NÀY'
      : '<i class="bi bi-pencil-square me-1"></i>BỔ SUNG THÔNG TIN ĐƠN XIN NGHỈ';
  }
  if (reqBox) {
    reqBox.innerHTML = `
      <div class="fw-bold text-dark mb-1"><i class="bi bi-megaphone-fill text-warning me-1"></i>${needChangeDateHint ? 'Yêu cầu ĐỔI NGÀY OFF' : 'Yêu cầu bổ sung'}${fteClean ? ` từ <u>${escapeHtmlOffTip(fteClean)}</u>` : ''}:</div>
      <div class="text-dark">${escapeHtmlOffTip(reqText || 'Điều phối yêu cầu bạn đổi ngày OFF hoặc bổ sung thêm thông tin cho đơn này.')}</div>`;
  }

  // Reset & hiện/ẩn khung chọn đổi ngày OFF mới (7 ô chạm trực quan tuần sau!)
  window._riderBoSungPickedTileIso = '';
  const boxDoiNgay = document.getElementById('boxRiderChonDoiNgayBoSung');
  const wrapNutDoiNgay = document.getElementById('wrapNutMoDoiNgayBoSungTuyChon');
  if (document.getElementById('radBoSung1Ngay')) document.getElementById('radBoSung1Ngay').checked = true;
  ['inpBoSungNgayMoi1', 'inpBoSungTuNgay', 'inpBoSungDenNgay'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  window.toggleChonNgayKhacBoSungRider(false);
  const pvDate = document.getElementById('previewBoSungDoiNgay');
  if (pvDate) { pvDate.classList.add('d-none'); pvDate.innerHTML = ''; }
  window.toggleKieuDoiNgayBoSungRider();
  if (boxDoiNgay) boxDoiNgay.classList.toggle('d-none', !needChangeDateHint);
  if (wrapNutDoiNgay) wrapNutDoiNgay.classList.toggle('d-none', needChangeDateHint);
  window._riderBoSungNeedChangeDate = needChangeDateHint;
  if (needChangeDateHint) {
    window.renderLuoi7NgayBoSungRider(true);
  }
  const btnSubEl = document.getElementById('btnRiderGuiBoSungOff');
  if (btnSubEl) {
    btnSubEl.innerHTML = needChangeDateHint
      ? '<i class="bi bi-check-circle-fill me-1"></i>Xác nhận đổi ngày OFF'
      : '<i class="bi bi-send-fill me-1"></i>Gửi bổ sung thông tin';
  }

  const lblAnh = document.getElementById('lblRiderAnhBoSung');
  if (lblAnh) {
    lblAnh.innerHTML = needPhotoHint
      ? '<i class="bi bi-camera-fill text-danger me-1"></i><span class="text-danger">Ảnh minh chứng bổ sung (Điều phối yêu cầu chụp/tải lên):</span>'
      : '<i class="bi bi-camera-fill text-primary me-1"></i>Tải lên ảnh minh chứng bổ sung (nếu có):';
  }

  const ta = document.getElementById('txtRiderNoiDungBoSung');
  if (ta) ta.value = '';
  const fileIn = document.getElementById('fileRiderAnhBoSung');
  if (fileIn) fileIn.value = '';
  const prevWrap = document.getElementById('wrapPreviewAnhRiderBoSung');
  if (prevWrap) prevWrap.classList.add('d-none');

  const oldImgWrap = document.getElementById('wrapAnhCuRiderBoSung');
  if (oldImgWrap) {
    if (item.hinhAnh) {
      oldImgWrap.classList.remove('d-none');
      oldImgWrap.innerHTML = `✅ Đơn đã có ảnh minh chứng cũ (nếu không chọn ảnh mới, hệ thống giữ nguyên ảnh cũ). <button type="button" class="btn btn-link btn-sm p-0 ms-1" onclick="window.xemAnhMinhChung && window.xemAnhMinhChung(window._riderSupplementTarget.hinhAnh)">Xem ảnh cũ</button>`;
    } else {
      oldImgWrap.classList.add('d-none');
      oldImgWrap.innerHTML = '';
    }
  }

  if (typeof window.kv2ShowStackedModal === 'function') {
    window.kv2ShowStackedModal(modalEl);
  } else {
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
  setTimeout(() => {
    if (needChangeDateHint) document.getElementById('inpBoSungNgayMoi1')?.focus();
    else ta?.focus();
  }, 200);
};

window.boQuaDoiNgayVoBanGapFteRider = async function(rowIndex, btnEl) {
  let item = window._riderMyReqByRow && window._riderMyReqByRow[Number(rowIndex)];
  if (!item && Array.isArray(window._lastRiderMyRequestsList)) {
    item = window._lastRiderMyRequestsList.find(r => Number(r.rowIndex) === Number(rowIndex));
  }
  if (!item) item = window._riderSupplementTarget;
  if (!item) return kv2Notify('⚠️ Không tìm thấy đơn cần xác nhận!', 'warning');

  const ngayTxt = item.ngayNghi || '';
  const ok = confirm(`Xác nhận BỎ QUA đổi ngày online cho đơn (${ngayTxt}) và sẽ VÔ BÀN GẶP TRỰC TIẾP FTE để trao đổi?\n\nLưu ý: KHÔNG cần đăng ký thêm đơn OFF mới để tránh trùng đơn nhé!`);
  if (!ok) return;

  const orig = btnEl ? btnEl.innerHTML : '';
  if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi...'; }
  try {
    const res = await fetch(`${API_BASE}/xin-off/supplement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        rowIndex: item.rowIndex,
        requestId: item.requestId || '',
        skipToMeetFte: true,
        noiDungBoSung: 'Rider bỏ qua đổi ngày online, sẽ vô bàn gặp trực tiếp FTE'
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      kv2Notify(data.message || '✅ Đã báo FTE bạn sẽ vô bàn gặp trực tiếp — không tạo thêm đơn OFF mới!', 'success', 5200);
      const alertGate = document.getElementById('modalCanhBaoYeuCauDoiNgayOffRider');
      if (alertGate) alertGate.style.display = 'none';
      bootstrap.Modal.getInstance(document.getElementById('modalRiderBoSungThongTinOff'))?.hide();
      window._riderSupplementTarget = null;
      let user = window.currentUser;
      if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
      if (user?.id && typeof loadLichSuCuaRider === 'function') await loadLichSuCuaRider(user.id);
      if (typeof window.capNhatTheTrungTamOffRider === 'function') window.capNhatTheTrungTamOffRider();
      if (typeof window.napTabLichSuHub === 'function') window.napTabLichSuHub(true);
    } else {
      kv2Notify('❌ ' + (data.message || 'Không gửi được xác nhận!'), 'danger');
    }
  } catch (e) {
    kv2Notify('❌ Lỗi kết nối máy chủ!', 'danger');
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
  }
};

window.toggleKieuDoiNgayBoSungRider = function() {
  const isMulti = Boolean(document.getElementById('radBoSungNhieuNgay')?.checked);
  document.getElementById('wrapBoSung1Ngay')?.classList.toggle('d-none', isMulti);
  document.getElementById('wrapBoSungNhieuNgay')?.classList.toggle('d-none', !isMulti);
  window.capNhatPreviewDoiNgayBoSungRider();
};

function layNgayDoiMoiTuFormBoSungRider() {
  const isMulti = Boolean(document.getElementById('radBoSungNhieuNgay')?.checked);
  const fmtDdMm = (iso) => {
    const p = String(iso || '').split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}` : '';
  };
  if (!isMulti) {
    const v1 = document.getElementById('inpBoSungNgayMoi1')?.value || '';
    if (!v1) return { newNgayNghi: '', newTongNgay: '', error: '' };
    return { newNgayNghi: fmtDdMm(v1), newTongNgay: '1 ngày', error: '' };
  }
  const vFrom = document.getElementById('inpBoSungTuNgay')?.value || '';
  const vTo = document.getElementById('inpBoSungDenNgay')?.value || '';
  if (!vFrom && !vTo) return { newNgayNghi: '', newTongNgay: '', error: '' };
  if (!vFrom || !vTo) return { newNgayNghi: '', newTongNgay: '', error: 'Vui lòng chọn đủ cả "Từ ngày" và "Đến hết ngày"!' };
  const d1 = new Date(`${vFrom}T00:00:00`);
  const d2 = new Date(`${vTo}T00:00:00`);
  if (d2 < d1) return { newNgayNghi: '', newTongNgay: '', error: '"Đến hết ngày" phải lớn hơn hoặc bằng "Từ ngày"!' };
  const diffDays = Math.round((d2 - d1) / 86400000) + 1;
  if (diffDays === 1) return { newNgayNghi: fmtDdMm(vFrom), newTongNgay: '1 ngày', error: '' };
  return { newNgayNghi: `${fmtDdMm(vFrom)} - ${fmtDdMm(vTo)}`, newTongNgay: `${diffDays} ngày`, error: '' };
}

window.capNhatPreviewDoiNgayBoSungRider = function() {
  const pv = document.getElementById('previewBoSungDoiNgay');
  const liveLbl = document.getElementById('lblBoSungNewDateLive');
  const btnSub = document.getElementById('btnRiderGuiBoSungOff');
  const info = layNgayDoiMoiTuFormBoSungRider();
  if (info.error) {
    if (liveLbl) { liveLbl.className = 'fw-bold text-danger'; liveLbl.innerText = 'Chưa hợp lệ'; }
    if (pv) { pv.classList.remove('d-none'); pv.innerHTML = `<span class="text-danger">⚠️ ${escapeHtmlOffTip(info.error)}</span>`; }
    return;
  }
  if (!info.newNgayNghi) {
    if (liveLbl) { liveLbl.className = 'fw-bold text-muted'; liveLbl.innerText = 'Chưa chọn'; }
    if (btnSub && window._riderBoSungNeedChangeDate) btnSub.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i>Xác nhận đổi ngày OFF';
    if (pv) { pv.classList.add('d-none'); pv.innerHTML = ''; }
    return;
  }
  const newDisp = typeof dinhDangChuoiNgayNghiKemThu === 'function'
    ? dinhDangChuoiNgayNghiKemThu(info.newNgayNghi, '')
    : info.newNgayNghi;
  if (liveLbl) {
    liveLbl.className = 'fw-bold text-success';
    liveLbl.innerText = `${newDisp} (${info.newTongNgay})`;
  }
  if (btnSub) {
    btnSub.innerHTML = `<i class="bi bi-check-circle-fill me-1"></i>Đổi sang ${escapeHtmlOffTip(info.newNgayNghi)} ngay`;
  }
  const oldNgay = window._riderSupplementTarget?.ngayNghi || '';
  if (pv) {
    pv.classList.remove('d-none');
    pv.innerHTML = `✅ Sẽ đổi trực tiếp trên đơn này: <span class="text-decoration-line-through text-danger">${escapeHtmlOffTip(oldNgay)}</span> ➔ <span class="badge bg-success">${escapeHtmlOffTip(newDisp)} (${escapeHtmlOffTip(info.newTongNgay)})</span>`;
  }
};

window.guiThongTinBoSungRider = async function() {
  const item = window._riderSupplementTarget;
  if (!item) return;

  const ta = document.getElementById('txtRiderNoiDungBoSung');
  const fileIn = document.getElementById('fileRiderAnhBoSung');
  const noiDungBoSung = (ta?.value || '').trim();
  const file = fileIn?.files?.[0];
  const dateInfo = layNgayDoiMoiTuFormBoSungRider();
  if (dateInfo.error) {
    kv2Notify('⚠️ ' + dateInfo.error, 'warning');
    return;
  }

  if (window._riderBoSungNeedChangeDate && !dateInfo.newNgayNghi && !noiDungBoSung) {
    kv2Notify('⚠️ Điều phối yêu cầu bạn chọn ngày OFF mới hoặc giải trình lý do giữ ngày cũ!', 'warning');
    document.getElementById('inpBoSungNgayMoi1')?.focus();
    return;
  }

  if (!noiDungBoSung && !file && !dateInfo.newNgayNghi) {
    kv2Notify('⚠️ Vui lòng chọn ngày OFF mới, nhập nội dung bổ sung hoặc tải lên ảnh minh chứng trước khi gửi!', 'warning');
    ta?.focus();
    return;
  }

  const btn = document.getElementById('btnRiderGuiBoSungOff');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi bổ sung...'; }

  try {
    let base64Img = '';
    if (file) {
      base64Img = await nenAnhMinhChungSacNet(file);
      if (!base64Img) {
        kv2Notify('❌ Không thể nén ảnh minh chứng dưới mức giới hạn. Vui lòng chọn ảnh nhẹ hơn hoặc chụp lại!', 'danger');
        return;
      }
    }

    const res = await fetch(`${API_BASE}/xin-off/supplement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rowIndex: item.rowIndex,
        requestId: item.requestId || '',
        noiDungBoSung,
        hinhAnhBase64: base64Img,
        newNgayNghi: dateInfo.newNgayNghi,
        newTongNgay: dateInfo.newTongNgay
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      kv2Notify('✅ ' + (data.message || 'Đã gửi thông tin bổ sung thành công!'), 'success');
      const alertGate = document.getElementById('modalCanhBaoYeuCauDoiNgayOffRider');
      if (alertGate) alertGate.style.display = 'none';
      bootstrap.Modal.getInstance(document.getElementById('modalRiderBoSungThongTinOff'))?.hide();
      window._riderSupplementTarget = null;
      let user = window.currentUser;
      if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
      if (user?.id && typeof loadLichSuCuaRider === 'function') await loadLichSuCuaRider(user.id);
      if (typeof window.capNhatTheTrungTamOffRider === 'function') window.capNhatTheTrungTamOffRider();
      if (typeof window.napTabLichSuHub === 'function') window.napTabLichSuHub(true);
    } else {
      kv2Notify('❌ Lỗi: ' + (data.message || 'Không thể gửi thông tin bổ sung!'), 'danger');
    }
  } catch (e) {
    kv2Notify('❌ Lỗi kết nối máy chủ!', 'danger');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-send-fill me-1"></i>Gửi bổ sung thông tin'; }
  }
};

// ================= BỘ BỌC TẢI LƯỜI (LAZY-LOAD STUBS) CHO 3 MODULE STAFF CỦA LỊCH OFF =================
// Nếu FTE/Admin nhấn bất kỳ nút Duyệt OFF / Xếp BK / Ma trận nào trước khi 3 file Staff tải xong,
// stub tự động await kv2LoadStaffBundles() rồi gọi thẳng hàm thật vừa được nạp (0 lỗi race condition)!
(function registerStaffOffLazyStubs() {
  const staffFnNames = [
    'moBangDuyetOff', 'moXepBackupDeliHomNayNgay', 'moModalBackup', 'moModalPreviewOffTuanSau',
    'moBangDangKyAllRider', 'moModalTongHopDonXinPhep', 'moModalLogDuyetPhep',
    'moModalLogFullVaChuaDienTuan', 'moModalTongHopBackupDaXep', 'moModalDanhSachOffDotXuat',
    'renderMaTranOff', 'capNhatTongQuanOffTheoQuan', 'taiVaCapNhatTheOffDotXuat',
    'dongBoThongBaoDonChoDuyet', 'capNhatBadgePreviewTuanSau', 'tinhNhanhSoBkDeliHomNay',
    'xemDanhSachOff', 'xemDanhSachOffTuan', 'renderTableNewOff'
  ];
  staffFnNames.forEach(fnName => {
    if (typeof window[fnName] === 'function') return;
    const stub = async function (...args) {
      if (typeof window.kv2LoadStaffBundles === 'function') {
        try { await window.kv2LoadStaffBundles(); } catch (e) { return; }
        if (typeof window[fnName] === 'function' && window[fnName] !== stub) {
          return window[fnName](...args);
        }
      }
    };
    stub._isKv2LazyStub = true;
    window[fnName] = stub;
  });
})();
