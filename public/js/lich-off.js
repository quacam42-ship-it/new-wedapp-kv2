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

  const isItemNeedInfo = (it) => String(it.trangThai || '').toLowerCase().includes('bổ sung');
  const isItemWaitingApprove = (it) => !isItemNeedInfo(it);
  const isItemSupplemented = (it) => !isItemNeedInfo(it) && String(it.yeuCauBoSung || '').includes('[ĐÃ BỔ SUNG');
  const isItemFull = (it) => String(it.ngayNghi || '').toUpperCase().startsWith('FULL') || String(it.lyDo || '').toUpperCase().includes('[LÀM FULL]');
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
    const hopLeDisplay = (isTrongTuanGui && !String(item.hopLe || '').toLowerCase().includes('đột xuất'))
      ? 'OFF đột xuất (Trong tuần)'
      : (item.hopLe || '—');
    const hopLeLower = hopLeDisplay.toLowerCase();
    const hopLeBadge = hopLeLower.includes('đột xuất') || hopLeLower.includes('gấp') || hopLeLower.includes('trong tuần')
      ? 'bg-danger'
      : (hopLeLower.includes('hợp lệ') || hopLeLower.includes('full') ? 'bg-success' : 'bg-warning text-dark');
    window._duyetOffItemsMap[item.rowIndex] = item;
    const safeRdIdPrev = String(item.riderId || '').replace(/'/g, "\\'");
    const safeNgayPrev = String(item.ngayNghi || '').replace(/'/g, "\\'");
    const ngayNghiKemThu = dinhDangChuoiNgayNghiKemThu(item.ngayNghi, item.timestamp);

    const needInfo = isItemNeedInfo(item);
    const supplemented = isItemSupplemented(item);
    const fteClean = window.chuanHoaTenFteChiTenClient(item.nguoiDuyet || '');

    // Nhãn cảnh báo chống lách luật & trạng thái bổ sung hiển thị ngay dưới tên Rider
    const alertTags = [];
    if (needInfo) {
      alertTags.push(`<span class="badge bg-warning text-dark border border-warning mt-1 me-1" style="font-size:9.5px;">📝 CHỜ BỔ SUNG${fteClean ? ' • ' + escapeHtmlOffTip(fteClean) : ''}</span>`);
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

    const supplementBoxHtml = needInfo && item.yeuCauBoSung
      ? `<div class="mt-1 px-2 py-1 rounded bg-warning-subtle border border-warning text-dark text-start" style="font-size:11px; line-height:1.3;"><b>📝 Yêu cầu bổ sung${fteClean ? ' (' + escapeHtmlOffTip(fteClean) + ')' : ''}:</b> ${escapeHtmlOffTip(item.yeuCauBoSung)}</div>`
      : (supplemented && item.yeuCauBoSung
          ? `<div class="mt-1 px-2 py-1 rounded bg-success-subtle border border-success-subtle text-success text-start" style="font-size:10.5px; line-height:1.3;"><b>✓ Đã bổ sung:</b> ${escapeHtmlOffTip(item.yeuCauBoSung)}</div>`
          : '');

    let statusHtml = `
      <div class="btn-group w-100 shadow-sm">
        <button class="btn btn-sm btn-success py-0 px-2 fw-bold" onclick="chotDuyetOff(${item.rowIndex}, 'Đã duyệt')" title="Duyệt đơn"><i class="bi bi-check-lg"></i></button>
        <button class="btn btn-sm btn-warning text-dark py-0 px-2 fw-bold" onclick="chotDuyetOff(${item.rowIndex}, 'Yêu cầu bổ sung')" title="${needInfo ? 'Cập nhật / nhắc yêu cầu bổ sung' : 'Yêu cầu bổ sung thêm thông tin'}"><i class="bi bi-chat-dots-fill"></i></button>
        <button class="btn btn-sm btn-danger py-0 px-2 fw-bold" onclick="chotDuyetOff(${item.rowIndex}, 'Từ chối')" title="Từ chối đơn"><i class="bi bi-x-lg"></i></button>
      </div>
      ${needInfo ? `<div class="text-warning-emphasis fw-bold mt-1" style="font-size:10px;">⏳ Chờ Rider bổ sung</div>` : ''}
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
        <td class="fw-bold text-danger">${escapeHtmlOffTip(ngayNghiKemThu)}</td>
        <td class="fw-bold text-primary">${escapeHtmlOffTip(item.tongNgay)}</td>
        <td class="text-start small">${escapeHtmlOffTip(item.lyDo)}${supplementBoxHtml}</td>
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
            <span class="fw-bold text-danger" style="font-size:13px;">${escapeHtmlOffTip(ngayNghiKemThu)}</span>
            <span class="badge bg-primary ms-1" style="font-size:10px;">${escapeHtmlOffTip(item.tongNgay)}</span>
          </div>
          <span class="badge ${hopLeBadge}" style="font-size:10px;">${escapeHtmlOffTip(hopLeDisplay)}</span>
        </div>

        <div class="mt-2 small text-dark px-1" style="font-size:12px; line-height:1.4; word-break:break-word;">
          <span class="text-muted fw-semibold">Lý do:</span> ${escapeHtmlOffTip(item.lyDo || '—')}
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
      const isFullReq = ngayStr.toUpperCase().startsWith('FULL') || lyDoStr.toUpperCase().includes('[LÀM FULL]');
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


function xemDanhSachOffTuan(quanFilter, caFilter, title) {
  const selWeek = document.getElementById("selectTuanOff");
  const startIdx = parseInt(selWeek ? selWeek.value : 0, 10);
  const weekDates = dateHeadersGlobal.slice(startIdx, startIdx + 7);
  
  let filteredList = [];
  
  ridersData.forEach(rd => {
    const isBK = laRiderBackupBatKy(rd);
    if (isBK) return;
    
    const q = (rd.quanDeli || '').toLowerCase();
    const c = (rd.ca || '').toLowerCase();
    
    const matchQuan = q.includes(quanFilter.toLowerCase());
    const matchCa = caFilter === '' || c.includes(caFilter.toLowerCase());
    
    if (matchQuan && matchCa) {
      let offDays = [];
      weekDates.forEach(dh => {
        const sched = (rd.dailySchedule && rd.dailySchedule[dh.date]) ? rd.dailySchedule[dh.date].toLowerCase().trim() : '';
        if (sched.includes('off')) offDays.push(dh.date);
      });
      
      if (offDays.length > 0) {
        filteredList.push({ ...rd, offDaysStr: offDays.join(', ') });
      }
    }
  });

  const theadTitle = document.getElementById('titleModalChiTietOff');
  const tbody = document.getElementById('tbodyChiTietOff');
  
  if (theadTitle) {
    theadTitle.innerHTML = `<i class="bi bi-calendar-week-fill me-1"></i>TỔNG KẾT OFF TUẦN - ${title}`;
  }

  if (filteredList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">Không có Rider nào OFF trong tuần này</td></tr>`;
  } else {
    let html = '';
    filteredList.forEach((rd, idx) => {
      const caBadge = rd.ca.includes('1') ? 'badge-cot1' : 'badge-cot2';
      const deliDisplay = rd.quanDeli ? `${rd.quanDeli} (P.${rd.phuongDeli || '-'})` : '—';
      
      html += `
        <tr>
          <td class="text-muted small">${idx + 1}</td>
          <td class="fw-bold font-monospace">${rd.id}</td>
          <td class="fw-bold text-start text-dark">${rd.name}</td>
          <td><span class="badge ${caBadge}">${rd.ca}</span></td>
          <td class="text-start text-primary fw-semibold small">${deliDisplay}</td>
          <td class="text-start text-danger small fw-bold">Nghỉ: ${rd.offDaysStr}</td>
        </tr>
      `;
    });
    tbody.innerHTML = html;
  }

  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalChiTietRiderOff')).show();
}

// 2. VẼ MA TRẬN OFF (CÓ TÍNH NĂNG THU / MỞ VÀ XEM CHI TIẾT)
function renderMaTranOff() {
  if (!dateHeadersGlobal || dateHeadersGlobal.length === 0) return;

  const selectMain = document.getElementById('selectTuanOff');
  if (selectMain && selectMain.options.length === 0) {
    taoDropdownTuanOff(dateHeadersGlobal);
  }

  const startIdx = parseInt(selectMain?.value || 0, 10);
  const weekDates = dateHeadersGlobal.slice(startIdx, startIdx + 7);
  const _today = new Date();
  const todayStr = String(_today.getDate()).padStart(2,'0') + '/' + String(_today.getMonth()+1).padStart(2,'0');

  const thead = document.getElementById('theadMaTranOff');
  const tbody = document.getElementById('tbodyMaTranOff');
  if (!thead || !tbody) return;

  let thHtml = `<tr>
    <th style="min-width: 170px;" class="align-middle">
      Địa Bàn / Ca 
      <button class="btn btn-xs btn-outline-secondary ms-1 py-0 px-1 shadow-sm bg-white" onclick="toggleMatrixColumns()" title="Thu / Mở chi tiết ngày tuần">
        <i class="bi ${matrixCollapsed ? 'bi-arrows-expand' : 'bi-arrows-collapse'}"></i>
      </button>
    </th>`;

  if (matrixCollapsed) {
    thHtml += `<th class="align-middle text-danger">TỔNG OFF TUẦN</th>`;
  } else {
    weekDates.forEach(dh => {
      const dacBiet = kiemTraNgayDacBiet(dh.date, dh.thu);
      let specialClass = dacBiet ? dacBiet.bgClass : '';
      let todayClass = (dh.date === todayStr) ? 'bg-primary bg-opacity-25' : '';
      let specialBadge = dacBiet ? `<br><span style="font-size:0.65rem;">${dacBiet.label}</span>` : '';
      thHtml += `<th class="${specialClass} ${todayClass}"><div>${dh.thu || ''}</div><div class="fw-bold">${dh.date}</div>${specialBadge}</th>`;
    });
  }
  thHtml += `</tr>`;
  thead.innerHTML = thHtml;

  const categoriesOff = [
    { label: 'Quận 2 - COT 1', quan: 'quận 2', ca: 'cot 1' },
    { label: 'Quận 2 - COT 2', quan: 'quận 2', ca: 'cot 2' },
    { label: 'Quận 4 - COT 1', quan: 'quận 4', ca: 'cot 1' },
    { label: 'Quận 4 - COT 2', quan: 'quận 4', ca: 'cot 2' },
    { label: 'Quận 7 - COT 1', quan: 'quận 7', ca: 'cot 1' },
    { label: 'Quận 7 - COT 2', quan: 'quận 7', ca: 'cot 2' },
    { label: 'Quận 9 - COT 1', quan: 'quận 9', ca: 'cot 1' },
    { label: 'Quận 9 - COT 2', quan: 'quận 9', ca: 'cot 2' },
    { label: 'BÌNH THẠNH - COT 1', quan: 'bình thạnh', ca: 'cot 1' },
    { label: 'BÌNH THẠNH - COT 2', quan: 'bình thạnh', ca: 'cot 2' }
  ];

  let tbHtml = '';
  
  categoriesOff.forEach(cat => {
    tbHtml += `<tr>
      <td class="text-start fw-bold" style="cursor:pointer; transition: 0.2s;" onmouseover="this.style.backgroundColor='#f1f5f9'" onmouseout="this.style.backgroundColor=''" onclick="xemDanhSachOffTuan('${cat.quan}', '${cat.ca}', '${cat.label}')" title="Xem chi tiết tổng OFF tuần">
        ${cat.label} 
      </td>`;
    
    let sumTuan = 0;
    let colsHtml = '';

    weekDates.forEach(dh => {
      const countOff = ridersData.filter(rd => {
        const q = (rd.quanDeli || '').toLowerCase();
        const c = (rd.ca || '').toLowerCase();
        const sched = (rd.dailySchedule && rd.dailySchedule[dh.date]) ? rd.dailySchedule[dh.date].toLowerCase() : '';
        const isBK = laRiderBackupBatKy(rd);
        return !isBK && q.includes(cat.quan) && c.includes(cat.ca) && sched.includes('off');
      }).length;
      
      sumTuan += countOff;
      const isTodayCol = (dh.date === todayStr);
      const todayCellStyle = isTodayCol ? 'background-color:#cfe2ff;' : '';
      if (countOff > 0) {
        colsHtml += `<td style="cursor:pointer; transition: 0.2s; ${todayCellStyle}" onmouseover="this.style.backgroundColor='#ffe4e6'" onmouseout="this.style.backgroundColor='${isTodayCol ? '#cfe2ff' : ''}'" onclick="xemDanhSachOff('${dh.date}', '${cat.quan}', '${cat.ca}', '${cat.label}')"><span class="badge bg-danger shadow-sm">${countOff}</span></td>`;
      } else {
        colsHtml += `<td style="${todayCellStyle}"><span class="text-muted">0</span></td>`;
      }
    });

    if (matrixCollapsed) {
      tbHtml += `<td><span class="badge bg-danger fs-6">${sumTuan}</span></td>`;
    } else {
      tbHtml += colsHtml;
    }
    tbHtml += `</tr>`;
  });

  tbHtml += `<tr class="table-light fw-bold"><td class="text-start text-danger">TỔNG KHU VỰC 2 OFF</td>`;
  
  if (matrixCollapsed) {
    let globalSum = 0;
    weekDates.forEach(dh => {
      globalSum += ridersData.filter(rd => {
        const isBK = laRiderBackupBatKy(rd);
        const sched = (rd.dailySchedule && rd.dailySchedule[dh.date]) ? rd.dailySchedule[dh.date].toLowerCase() : '';
        return !isBK && sched.includes('off');
      }).length;
    });
    tbHtml += `<td class="text-danger fw-bold fs-6 font-monospace">${globalSum}</td>`;
  } else {
    weekDates.forEach(dh => {
      const totalOffDay = ridersData.filter(rd => {
        const isBK = laRiderBackupBatKy(rd);
        const sched = (rd.dailySchedule && rd.dailySchedule[dh.date]) ? rd.dailySchedule[dh.date].toLowerCase() : '';
        return !isBK && sched.includes('off');
      }).length;
      
      const isTodayTotal = (dh.date === todayStr);
      const todayTotalStyle = isTodayTotal ? 'background-color:#cfe2ff;' : '';
      if (totalOffDay > 0) {
        tbHtml += `<td class="text-danger fw-bold fs-6 font-monospace" style="cursor:pointer; transition: 0.2s; ${todayTotalStyle}" onmouseover="this.style.backgroundColor='#ffe4e6'" onmouseout="this.style.backgroundColor='${isTodayTotal ? '#cfe2ff' : ''}'" onclick="xemDanhSachOff('${dh.date}', '', '', 'TỔNG KHU VỰC 2')">${totalOffDay}</td>`;
      } else {
        tbHtml += `<td class="text-danger fw-bold fs-6 font-monospace" style="${todayTotalStyle}">0</td>`;
      }
    });
  }
  tbHtml += `</tr>`;

  tbody.innerHTML = tbHtml;

    const selectNgay = document.getElementById('selectNgayTongQuanOff');
  if (selectNgay && selectNgay.options.length > 0 && weekDates[0]) {
    const opt = selectNgay.options[selectNgay.selectedIndex];
    const thu = opt ? opt.getAttribute('data-thu') : '';
    capNhatTongQuanOffTheoQuan(selectNgay.value, thu);
  }
  if (typeof window.capNhatBadgePreviewTuanSau === 'function') window.capNhatBadgePreviewTuanSau();
  if (typeof window.capNhatThongKeFullVaChuaDienTuan === 'function') window.capNhatThongKeFullVaChuaDienTuan();
}


// 3. XỬ LÝ CHỌN NGÀY TỔNG QUAN QUẬN
function thayDoiNgayTongQuanOff() {
  const selectNgay = document.getElementById('selectNgayTongQuanOff');
  if (!selectNgay) return;
  const ngayChon = selectNgay.value;
  const optSelected = selectNgay.options[selectNgay.selectedIndex];
  const thuChon = optSelected ? optSelected.getAttribute('data-thu') : '';
  capNhatTongQuanOffTheoQuan(ngayChon, thuChon);
}

function capNhatTongQuanOffTheoQuan(ngayXem, thuXem) {
  if (!ridersData) return;
  if (!ngayXem) {
    const selectEl = document.getElementById('selectNgayTongQuanOff');
    if (selectEl && selectEl.options.length > 0) {
      ngayXem = selectEl.value;
      const opt = selectEl.options[selectEl.selectedIndex];
      thuXem = opt ? (opt.getAttribute('data-thu') || '') : '';
    } else {
      return; 
    }
  }
  
  if (!thuXem && typeof dateHeadersGlobal !== 'undefined') {
    const dayObj = dateHeadersGlobal.find(d => d.date === ngayXem);
    if (dayObj) thuXem = dayObj.thu;
  }
  const cardBox = document.getElementById('cardTongQuanQuanBox');
  const badgeDacBiet = document.getElementById('badgeNgayDacBietTongQuan');
  
  const dacBiet = kiemTraNgayDacBiet(ngayXem, thuXem);
  if (dacBiet) {
    if (badgeDacBiet) {
      badgeDacBiet.style.display = 'inline-block';
      badgeDacBiet.className = `badge ${dacBiet.bgClass} border ${dacBiet.borderClass} fs-6 py-1 px-2`;
      badgeDacBiet.innerText = dacBiet.label;
    }
    if (cardBox) {
      cardBox.style.backgroundColor = dacBiet.loai === 'double' ? '#fff1f2' : (dacBiet.loai === 'salary' ? '#fff7ed' : '#fefce8');
      cardBox.style.border = `2px solid ${dacBiet.loai === 'double' ? '#f43f5e' : (dacBiet.loai === 'salary' ? '#f97316' : '#eab308')}`;
    }
  } else {
    if (badgeDacBiet) badgeDacBiet.style.display = 'none';
    if (cardBox) {
      cardBox.style.backgroundColor = '#ffffff';
      cardBox.style.border = 'none';
    }
  }

  const demOff = (quanKeyword, caKeyword) => {
    return ridersData.filter(rd => {
      const isBK = laRiderBackupBatKy(rd);
      if (isBK) return false;
      const q = (rd.quanDeli || '').toLowerCase();
      const c = (rd.ca || '').toLowerCase();
      const sched = (rd.dailySchedule && rd.dailySchedule[ngayXem]) ? rd.dailySchedule[ngayXem].toLowerCase() : '';
      return q.includes(quanKeyword) && (!caKeyword || c.includes(caKeyword)) && sched.includes('off');
    }).length;
  };

  const q2_1 = demOff('quận 2', 'cot 1'), q2_2 = demOff('quận 2', 'cot 2');
  const q4_1 = demOff('quận 4', 'cot 1'), q4_2 = demOff('quận 4', 'cot 2');
  const q7_1 = demOff('quận 7', 'cot 1'), q7_2 = demOff('quận 7', 'cot 2');
  const q9_1 = demOff('quận 9', 'cot 1'), q9_2 = demOff('quận 9', 'cot 2');
  const bt_1 = demOff('bình thạnh', 'cot 1'), bt_2 = demOff('bình thạnh', 'cot 2');

  const tongToanKV = q2_1 + q2_2 + q4_1 + q4_2 + q7_1 + q7_2 + q9_1 + q9_2 + bt_1 + bt_2;

  const pn1 = q2_1, pn2 = q2_2;
  const tb1 = q4_1, tb2 = q4_2;
  const td1 = q7_1, td2 = q7_2;

  const cot1 = demOff('', 'cot 1');
  const cot2 = demOff('', 'cot 2');

  const elBadge = document.getElementById('tongOffHomNayBadge');
  if (elBadge) elBadge.innerText = `${tongToanKV} Rider OFF`;
  
  if (document.getElementById('offCountQ2')) document.getElementById('offCountQ2').innerText = (pn1+pn2);
  if (document.getElementById('offCountQ4')) document.getElementById('offCountQ4').innerText = (tb1+tb2);
  if (document.getElementById('offCountQ7')) document.getElementById('offCountQ7').innerText = (td1+td2);
  if (document.getElementById('offCountQ9')) document.getElementById('offCountQ9').innerText = (q9_1+q9_2);
  if (document.getElementById('offCountBT')) document.getElementById('offCountBT').innerText = (bt_1+bt_2);
  
  if (document.getElementById('offCountCOT1')) document.getElementById('offCountCOT1').innerText = cot1;
  if (document.getElementById('offCountCOT2')) document.getElementById('offCountCOT2').innerText = cot2;
  if (document.getElementById('offCountKV2')) document.getElementById('offCountKV2').innerText = tongToanKV;

  if (typeof ridersData !== 'undefined' && ridersData.length > 0) {
    let pickC1 = 0, pickC2 = 0;
    let deliC1 = 0, deliC2 = 0;
    
    window.dataBackupPickCot1 = []; window.dataBackupPickCot2 = [];
    window.dataBackupDeliCot1 = []; window.dataBackupDeliCot2 = [];

    ridersData.forEach(rd => {
      const isBK = laRiderBackupBatKy(rd);

      
      const isPick = (rd.tuyenPick && rd.tuyenPick.trim() !== '') || 
                     (rd.quanPick && rd.quanPick.trim() !== '') || 
                     (rd.quanDeli || '').toLowerCase().includes('pick') || 
                     (rd.ca || '').toLowerCase().includes('pick');
                     
      const sched = (rd.dailySchedule && rd.dailySchedule[ngayXem]) ? rd.dailySchedule[ngayXem].toLowerCase() : '';
      const isOff = sched.includes('off');
      const isCot2 = rd.ca.includes('2');

      if (isOff && isPick) {
        if (isCot2) { pickC2++; window.dataBackupPickCot2.push(rd); } 
        else { pickC1++; window.dataBackupPickCot1.push(rd); }
      }
      
      const isDeli = (rd.quanDeli && rd.quanDeli.trim() !== '' && !rd.quanDeli.toLowerCase().includes('pick')) || 
                     (rd.phuongDeli && rd.phuongDeli.trim() !== '') || 
                     (!isPick);
                     
      if (isOff && isDeli && !isBK) {
        if (isCot2) { deliC2++; window.dataBackupDeliCot2.push(rd); } 
        else { deliC1++; window.dataBackupDeliCot1.push(rd); }
      }
    });

    const badgePick = document.getElementById('badgeCountPick');
    const badgeDeli = document.getElementById('badgeCountDeli');
    if (badgePick) badgePick.innerText = pickC1 + pickC2;
    if (badgeDeli) badgeDeli.innerText = deliC1 + deliC2;
    if (typeof window.capNhatKpiAdminControlCenter === 'function') {
      const todayVN = (typeof layNgayHomNayVNDDMM === 'function') ? layNgayHomNayVNDDMM().ddmm : '';
      if (!todayVN || String(ngayXem || '').startsWith(todayVN)) {
        window.capNhatKpiAdminControlCenter({
          bkDeliToday: deliC1 + deliC2,
          bkDeliC1: deliC1,
          bkDeliC2: deliC2,
          bkDeliDate: ngayXem || todayVN
        });
      }
    }
  }
}

// MỞ NGAY BẢNG XẾP BACKUP DELI HÔM NAY TỪ Ô ĐIỀU HÀNH NHANH KV2 (DÙ ĐANG Ở BẤT KỲ TAB NÀO)
window.moXepBackupDeliHomNayNgay = async function() {
  try {
    if ((!window.ridersData || window.ridersData.length === 0 || !window.dateHeadersGlobal || window.dateHeadersGlobal.length === 0) && typeof loadRiderData === 'function') {
      await loadRiderData();
    }
    const selTuan = document.getElementById('selectTuanOff');
    const selNgay = document.getElementById('selectNgayTongQuanOff');
    if (typeof taoDropdownTuanOff === 'function' && (!selNgay || selNgay.options.length === 0) && Array.isArray(dateHeadersGlobal) && dateHeadersGlobal.length > 0) {
      taoDropdownTuanOff(dateHeadersGlobal);
    }
    if (selNgay && selNgay.options.length > 0) {
      const todayDdmm = layNgayHomNayVNDDMM().ddmm;
      const hitOpt = Array.from(selNgay.options).find(o => String(o.value || '').startsWith(todayDdmm));
      if (hitOpt) {
        selNgay.value = hitOpt.value;
        const thu = hitOpt.getAttribute('data-thu') || '';
        capNhatTongQuanOffTheoQuan(hitOpt.value, thu);
      }
    }
    await moModalBackup('DELI');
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

// ================= HÀM LƯU / PHỤC HỒI SESSION GIỎ GÁN NGẦM =================
function luuSessionGioGanNgam() {
  if (!window.loaiBackupHienTai) return;
  const sessionKey = `KV2_DRAFT_BACKUP_${window.loaiBackupHienTai}`;
  if (Object.keys(window.cartGhepTuyen).length > 0 || window.pendingLeftRoutes.length > 0) {
    sessionStorage.setItem(sessionKey, JSON.stringify({
      cart: window.cartGhepTuyen,
      pendingLeft: window.pendingLeftRoutes
    }));
  } else {
    sessionStorage.removeItem(sessionKey);
  }
}

function phucHoiSessionGioGanNgam(loaiBackup) {
  const sessionKey = `KV2_DRAFT_BACKUP_${loaiBackup}`;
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

// ================= HÀM MỞ MODAL XẾP BACKUP (BẢNG TO & GIỎ HÀNG) =================
async function moModalBackup(loaiBackup) {
  const header = document.getElementById('modalHeaderBackup');
  const title = document.getElementById('titleModalBackup');
  const vungGhep = document.getElementById('vungGhepCapBackup');
  const ngayXem = document.getElementById('selectNgayTongQuanOff')?.value || '';
  
  window.loaiBackupHienTai = loaiBackup;
  phucHoiSessionGioGanNgam(loaiBackup);
  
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
    title.innerHTML = `<i class="bi bi-box-seam me-1"></i>XẾP BACKUP PICK (GHÉP TUYẾN)`;
    renderNoiDungCaAccordion('vungBangCot1', window.dataBackupPickCot1 || [], loaiBackup, 'COT1');
    renderNoiDungCaAccordion('vungBangCot2', window.dataBackupPickCot2 || [], loaiBackup, 'COT2');
  } else {
    header.className = "modal-header py-2 bg-success text-white";
    title.innerHTML = `<i class="bi bi-motorcycle me-1"></i>XẾP BACKUP DELI (GHÉP TUYẾN)`;
    renderNoiDungCaAccordion('vungBangCot1', window.dataBackupDeliCot1 || [], loaiBackup, 'COT1');
    renderNoiDungCaAccordion('vungBangCot2', window.dataBackupDeliCot2 || [], loaiBackup, 'COT2');
  }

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
  const ngayXem = document.getElementById('selectNgayTongQuanOff')?.value || '';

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
    const sched = (rd.dailySchedule && rd.dailySchedule[ngayXem]) ? rd.dailySchedule[ngayXem].toLowerCase() : '';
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
      const info = window._kv2DeliWardPopoverData && window._kv2DeliWardPopoverData[popKey];
      if (!info) return;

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
            <div class="opacity-85" style="font-size:10px;">${escapeHtmlOffTip(info.quanLabel)} • ${caLabel} • <b>${workList.length}/${info.total} RD đi làm</b></div>
          </div>
          <button type="button" class="btn-close btn-close-white flex-shrink-0" style="font-size:10px;" onclick="window.dongChiTietChungPhuongDeli(true)" title="Đóng"></button>
        </div>
        <div class="p-2" style="max-height:300px; overflow-y:auto;">
          <div class="fw-bold text-success mb-1 d-flex justify-content-between align-items-center" style="font-size:10.5px;">
            <span><i class="bi bi-person-check-fill me-1"></i>Đang đi làm chung phường (${workList.length}):</span>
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
        isOff: String(r.dailySchedule?.[ngayXem] || '').toLowerCase().includes('off')
      }))
    : [];

  const getTonQuickForRider = (r) => {
    const zArr = tachZoneArrBk(r.zoneDeli || r.nhom || '');
    const qp = (r.quanDeli && r.quanDeli !== '-') ? [{ quan: r.quanDeli, phuongTokens: tachTokenPhuongDeliChuan(r.phuongDeli) }] : [];
    const st = (typeof layDanhSachDonTonTheoZoneVaPhuong === 'function')
      ? layDanhSachDonTonTheoZoneVaPhuong(zArr, qp)
      : { total: 0, hv: 0 };
    return { tonTotal: Number(st.total || 0), tonHv: Number(st.hv || 0), zone: zArr.slice(0, 2).join(', ') };
  };

  const buildSameWardDetailStat = (quanRaw, wardRaw, focusRiderId = '') => {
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
      const tonInfo = getTonQuickForRider(r);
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
      const origRd = (idGoc && idGoc !== 'TUYẾN TỔNG') ? ridersData.find(x => String(x.id) === String(idGoc)) : null;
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

    const isBkInCa = (bkId) => {
      const bRd = ridersData.find(x => String(x.id) === String(bkId));
      if (!bRd) return true;
      return String(bRd.ca || '').includes(caFilter === 'COT1' ? '1' : '2');
    };

    (window.lichSuGanGlobal || []).forEach(ls => {
      if (!isBkInCa(ls.idBk)) return;
      (ls.items || []).forEach(it => {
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
      if (!cart || !isBkInCa(cart.bkId)) return;
      (cart.routes || []).forEach(rt => {
        if (checkRouteMatchesWard(rt.type === 'WARD' ? 'TUYẾN TỔNG' : rt.id, rt.route, rt.name)) {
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
      root.querySelectorAll('.kv2-ward-working-badge[data-ward-pop-key]').forEach(el => {
        const popKey = el.getAttribute('data-ward-pop-key');
        const old = window._kv2DeliWardPopoverData && window._kv2DeliWardPopoverData[popKey];
        if (!old) return;
        const fresh = builder(old.quanRaw || old.quanLabel, old.wardRaw || old.wardLabel.replace(/^P\./i, ''), old.focusRiderId || '');
        if (!fresh) return;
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
    const sched = (rd.dailySchedule && rd.dailySchedule[ngayXem]) ? rd.dailySchedule[ngayXem].toLowerCase() : '';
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
      <div class="card border-0 shadow-sm border-danger h-100">
        <div class="card-header bg-danger-subtle text-danger py-1 fw-bold d-flex flex-wrap justify-content-between align-items-center gap-2" style="font-size:12px;">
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
        <div class="table-responsive" style="max-height: 55vh;">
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

  let htmlBk = `
      <div class="col-12 col-lg-5">
        <div class="card border-0 shadow-sm border-success h-100">
          <div class="card-header bg-success-subtle text-success py-1 fw-bold d-flex flex-wrap align-items-center gap-2" style="font-size:12px; min-height: 54px;">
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
          <div id="bkTop3QuickBar_${caFilter}" class="px-2 py-1 border-bottom bg-primary-subtle d-none" style="font-size:11.5px;"></div>
          <div class="table-responsive" style="max-height: 55vh;">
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
  document.querySelectorAll(`#tbody_${caFilter}_BK .tr-bk-item`).forEach(tr => {
    const rdId = tr.id.replace('tr_bk_', '');
    const isDangChon = String(rdId) === String(window.activeBkId);
    if (window.isIsolationMode && !isDangChon) return;

    const trGrp = tr.getAttribute('data-bk-group') || 'CHUNG';
    if (window.loaiBackupHienTai === 'DELI' && activeGrp !== 'ALL' && trGrp !== activeGrp && !isDangChon) {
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
      if (!window.cartGhepTuyen[id]) {
        window.cartGhepTuyen[id] = { bkId: id, bkName: name, routes: [] };
      }
      window.pendingLeftRoutes.forEach(pRoute => {
        const exists = window.cartGhepTuyen[id].routes.some(r => String(r.id) === String(pRoute.id));
        if (!exists) {
          window.cartGhepTuyen[id].routes.push({
            id: pRoute.id, name: pRoute.name, route: pRoute.route, type: pRoute.type
          });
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

  ['COT1', 'COT2'].forEach(ca => {
    window.capNhatTrangThaiCotPhai(ca);
    window.capNhatTrangThaiCotTrai(ca);
    if (window.loaiBackupHienTai === 'DELI' && typeof window.capNhatGoiYBackupThongMinh === 'function') {
      window.capNhatGoiYBackupThongMinh(ca);
    }
  });
  capNhatGiaoDienGhepCap();
}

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
  const ngayXem = document.getElementById('selectNgayTongQuanOff')?.value || '';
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
    const sched = (rd.dailySchedule && rd.dailySchedule[ngayXem]) ? rd.dailySchedule[ngayXem].toLowerCase() : '';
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
window.capNhatTrangThaiCotTrai = function(caFilter) {
  const tuyenDaCoChu = [];
  Object.values(window.cartGhepTuyen).forEach(cart => {
    cart.routes.forEach(rt => tuyenDaCoChu.push(String(rt.id)));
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

    // Tìm BK đã lưu chính thức trên Sheet cho dòng này (cả tuyến Rider lẫn tuyến Phường)
    const savedBkNames = [];
    const trSearchTxt = String(tr.getAttribute('data-search') || '').toLowerCase();
    (window.lichSuGanGlobal || []).forEach(ls => {
      const hit = (ls.items || []).some(it => {
        if (typeRoute !== 'WARD' && it.idGoc && String(it.idGoc) === String(rtId)) return true;
        if (typeRoute === 'WARD' && it.tuyenGan && trSearchTxt.includes(String(it.tuyenGan).toLowerCase())) return true;
        return false;
      });
      if (hit && ls.tenBk && !savedBkNames.includes(ls.tenBk)) savedBkNames.push(ls.tenBk);
    });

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
      // Tuyến đã lưu BK lên Sheet hôm nay -> vẫn hiện rõ tên BK ngay trên tuyến!
      tr.classList.remove('temp-hidden');
      tr.classList.add('table-success');
      if (icon) icon.className = 'bi bi-shield-fill-check text-success fs-5 check-icon-left';
      if (assignedLbl) {
        assignedLbl.innerHTML = `<span class="badge bg-success shadow-sm mt-1"><i class="bi bi-shield-check me-1"></i>✅ Đã xếp BK: ${escapeHtmlOffTip(savedBkNames.join(', '))}</span>`;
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
  if (typeof window.capNhatDemChungPhuongDeliLive === 'function') {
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
  const ngayXem = document.getElementById('selectNgayTongQuanOff')?.value || '';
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

function capNhatGiaoDienGhepCap() {
  const vungGhep = document.getElementById('vungGhepCapBackup');
  if (!vungGhep) return;

  let hasMatches = false;
  let cartHtml = `<div class="d-flex flex-wrap gap-2 align-items-center" style="flex:1;">
     <span class="fw-bold text-dark me-1"><i class="bi bi-cart-check-fill text-warning me-1 fs-5"></i>Giỏ Gán (${window.loaiBackupHienTai}):</span>`;

  if (window.pendingLeftRoutes && window.pendingLeftRoutes.length > 0) {
    const pNames = window.pendingLeftRoutes.map(r => `${r.name} (${r.route})`).join(', ');
    cartHtml += `
      <div class="badge bg-warning text-dark border border-dark p-2 d-flex align-items-center gap-2 shadow-sm" style="font-size:12px;">
         <span><i class="bi bi-hand-index-thumb-fill me-1"></i>Đang chọn ${window.pendingLeftRoutes.length} tuyến: ${pNames} <i class="bi bi-arrow-right mx-1"></i> <b>Hãy bấm chọn 1 Rider bên phải để gán!</b></span>
      </div>`;
  }
  
  Object.values(window.cartGhepTuyen).forEach(cartItem => {
    if (cartItem.routes.length > 0) {
      hasMatches = true;
      const isActive = (String(cartItem.bkId) === String(window.activeBkId));
      const badgeBg = isActive ? 'bg-primary' : 'bg-success';
      const borderCls = isActive ? 'border border-2 border-dark shadow' : 'shadow-sm';
      
      const routeDetails = cartItem.routes.map(r => r.type === 'WARD' ? r.route : `${r.name} [${r.route}]`).join(' | ');
      const shortRoutes = routeDetails.length > 55 ? routeDetails.substring(0, 55) + '...' : routeDetails;

      cartHtml += `
        <div class="badge ${badgeBg} ${borderCls} p-2 d-flex align-items-center gap-2" style="font-size:12px; cursor:pointer; transition: 0.2s;" onclick="window.editCartItem('${cartItem.bkId}')" title="Người gánh: ${cartItem.bkName}\nSố tuyến: ${cartItem.routes.length}\nChi tiết: ${routeDetails}">
           <span><b>${cartItem.bkName}</b> <span class="badge bg-warning text-dark mx-1">Gánh ${cartItem.routes.length} tuyến</span> (${shortRoutes})</span>
           <i class="bi bi-pencil-square ms-1 fs-6 ${isActive ? 'text-warning' : 'text-white'}" title="Sửa ghép tuyến này"></i>
           <i class="bi bi-x-circle-fill ms-1 fs-6 text-light" onclick="window.xoaKhoiGioGhep('${cartItem.bkId}', event)" title="Xóa khỏi giỏ"></i>
        </div>`;
    }
  });

  if (window.lichSuGanGlobal && window.lichSuGanGlobal.length > 0) {
    window.lichSuGanGlobal.forEach(ls => {
      const routeStr = ls.routes.join(', ');
      const shortRoutes = routeStr.length > 45 ? routeStr.substring(0, 45) + '...' : routeStr;
      cartHtml += `
        <div class="badge bg-secondary border border-secondary p-2 d-flex align-items-center gap-2 shadow-sm opacity-75" style="font-size:11px; cursor:pointer;" title="Đã lưu trên Sheet ${window.loaiBackupHienTai}\nTuyến gán: ${routeStr}\nThao tác bởi: ${ls.nguoiGan}" onclick="window.suaLichSuGhepTuyen('${ls.idBk}')">
           <span><i class="bi bi-lock-fill text-warning me-1"></i>${ls.tenBk} <span class="badge bg-dark mx-1">${ls.routes.length} Tuyến</span> (${shortRoutes})</span>
           <span class="ms-1 fst-italic fw-normal text-light border-start border-light ps-2">👤 ${ls.nguoiGan}</span>
           <i class="bi bi-pencil-square ms-1 fs-6 text-light" title="Bấm để sửa hoặc gán thêm tuyến"></i>
        </div>`;
    });
  }

  if (!hasMatches && (!window.pendingLeftRoutes || window.pendingLeftRoutes.length === 0) && (!window.lichSuGanGlobal || window.lichSuGanGlobal.length === 0)) {
    cartHtml += `<span class="text-muted fst-italic ms-2">Chưa có tuyến nào được ghép... (Bạn có thể chọn bên trái hoặc bên phải trước đều được)</span>`;
  }
  
    const tongBkTrongBang = Object.values(window.cartGhepTuyen).filter(c => c.routes && c.routes.length > 0).length +
    (window.lichSuGanGlobal || []).length;

  cartHtml += `</div>
     <div class="d-flex align-items-center gap-2 ms-2 flex-shrink-0">
       <button type="button" class="btn btn-info text-dark fw-bold px-3 py-2 shadow-sm" onclick="window.moModalTongHopBackupDaXep()" title="Xem bảng tổng hợp tuyến Backup đã xếp cho ai (gồm BK Bình Thạnh & BK Chung)">
         <i class="bi bi-table me-1"></i>Xem tổng hợp (${tongBkTrongBang} BK)
       </button>
       <button class="btn btn-primary fw-bold px-4 py-2 shadow" id="btnThucHienGhep" onclick="thucHienGhepBackup()" ${hasMatches ? '' : 'disabled'}>
         <i class="bi bi-cloud-arrow-up-fill me-2"></i>XÁC NHẬN TẤT CẢ
       </button>
     </div>`;

  
  vungGhep.innerHTML = cartHtml;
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

  const ngayXem = document.getElementById('selectNgayTongQuanOff')?.value || '';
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

  const ngayXem = document.getElementById('selectNgayTongQuanOff')?.value || '';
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

// ================= HÀM MỞ POPUP CHI TIẾT QUẬN -> 2 THẺ COT 1 & COT 2 -> 2 BẢNG SONG SONG (ĐI LÀM & OFF) =================
window.currentOffModalState = {
  ngay: '',
  thuHienTai: '',
  quanFilter: '',
  title: '',
  activeCa: '',
  cot1Work: [],
  cot1Off: [],
  cot2Work: [],
  cot2Off: []
};

function damBaoCauTrucModalChiTietOff() {
  const modalEl = document.getElementById('modalChiTietRiderOff');
  if (!modalEl) return null;

  // Mở rộng kích thước Modal lên modal-xl để hiển thị 2 bảng song song thoải mái không cần kéo ngang
  const dialog = modalEl.querySelector('.modal-dialog');
  if (dialog) {
    dialog.classList.remove('modal-lg');
    dialog.classList.add('modal-xl');
  }

  const modalBody = modalEl.querySelector('.modal-body');
  if (modalBody && !document.getElementById('vungChiTietOffTheoCa')) {
    const existingTableWrap = modalBody.querySelector('.table-responsive');
    if (existingTableWrap) {
      existingTableWrap.id = 'vungBangChiTietOffDon';
    }
    const divTheoCa = document.createElement('div');
    divTheoCa.id = 'vungChiTietOffTheoCa';
    divTheoCa.className = 'p-3 bg-light';
    modalBody.insertBefore(divTheoCa, modalBody.firstChild);
  }

  // Tự động ẩn vùng 2 thẻ COT nếu người dùng bấm xem Tổng kết tuần (xemDanhSachOffTuan)
  const tbodyDon = document.getElementById('tbodyChiTietOff');
  if (tbodyDon && !tbodyDon._hasObserverOff) {
    const obs = new MutationObserver(() => {
      const wrapDon = document.getElementById('vungBangChiTietOffDon');
      const wrapCa = document.getElementById('vungChiTietOffTheoCa');
      if (wrapDon) wrapDon.style.display = 'block';
      if (wrapCa) wrapCa.style.display = 'none';
    });
    obs.observe(tbodyDon, { childList: true });
    tbodyDon._hasObserverOff = true;
  }

  return modalEl;
}

function xemDanhSachOff(ngay, quanFilter, caFilter, title, isBKDiLam = false) {
  if (!ngay || !ridersData) return;

  const modalEl = damBaoCauTrucModalChiTietOff();
  if (!modalEl) return;

  let thuHienTai = '';
  if (typeof dateHeadersGlobal !== 'undefined') {
    const dayObj = dateHeadersGlobal.find(d => d.date === ngay);
    if (dayObj && dayObj.thu) thuHienTai = dayObj.thu + ' - ';
  }

  const normQ = (q) => (q || '').trim().toLowerCase();
  const normCa = (c) => (c || '').trim().toLowerCase();
  const normQuanF = normQ(quanFilter);
  const normCaF = normCa(caFilter);

  // Lọc danh sách Rider thuộc Quận đang chọn (không tính BK dự phòng chung)
  const districtRiders = ridersData.filter(rd => {
    const isBK = laRiderBackupBatKy(rd);

    if (isBKDiLam) return isBK;
    if (isBK) return false;
    const q = normQ(rd.quanDeli);
    return !normQuanF || q.includes(normQuanF);
  });

  // Phân loại Rider theo COT 1 / COT 2 và Đi làm / Nghỉ OFF
  const isRiderOffOnDate = (rd) => {
    const sched = (rd.dailySchedule && rd.dailySchedule[ngay]) ? rd.dailySchedule[ngay].toLowerCase().trim() : '';
    return sched.includes('off');
  };

  const cot1Riders = districtRiders.filter(rd => normCa(rd.ca).includes('1') || (!normCa(rd.ca).includes('2')));
  const cot2Riders = districtRiders.filter(rd => normCa(rd.ca).includes('2'));

  const sortByPhuongAndName = (arr) => [...arr].sort((a, b) => {
    const pA = (a.phuongDeli || '').toString();
    const pB = (b.phuongDeli || '').toString();
    const numA = parseInt((pA.match(/\d+/) || [])[0], 10);
    const numB = parseInt((pB.match(/\d+/) || [])[0], 10);
    if (!isNaN(numA) && !isNaN(numB) && numA !== numB) return numA - numB;
    return (a.name || '').localeCompare(b.name || '', 'vi');
  });

  window.currentOffModalState = {
    ngay,
    thuHienTai,
    quanFilter,
    title,
    // Nếu bấm từ thẻ KPI Quận (caFilter rỗng) -> Hiện 2 thẻ COT trước, chờ bấm vào COT mới bung 2 bảng
    // Nếu bấm từ dòng Ma trận đã có sẵn COT -> Tự động mở sẵn COT đó
    activeCa: normCaF.includes('1') ? 'COT1' : (normCaF.includes('2') ? 'COT2' : ''),
    cot1Work: sortByPhuongAndName(cot1Riders.filter(rd => !isRiderOffOnDate(rd))),
    cot1Off: sortByPhuongAndName(cot1Riders.filter(rd => isRiderOffOnDate(rd))),
    cot2Work: sortByPhuongAndName(cot2Riders.filter(rd => !isRiderOffOnDate(rd))),
    cot2Off: sortByPhuongAndName(cot2Riders.filter(rd => isRiderOffOnDate(rd)))
  };

  const theadTitle = document.getElementById('titleModalChiTietOff');
  if (theadTitle) {
    theadTitle.innerHTML = `<i class="bi bi-person-lines-fill me-1"></i>DANH SÁCH CHI TIẾT - ${title} (${thuHienTai}${ngay})`;
  }

  const wrapDon = document.getElementById('vungBangChiTietOffDon');
  const wrapCa = document.getElementById('vungChiTietOffTheoCa');
  if (wrapDon) wrapDon.style.display = 'none';
  if (wrapCa) wrapCa.style.display = 'block';

  renderGiaoDienHaiTheCotOff();
  bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

window.chonTheCotTrongModalOff = function(caKey) {
  if (!window.currentOffModalState) return;
  window.currentOffModalState.activeCa = caKey;
  renderGiaoDienHaiTheCotOff();
};

function renderGiaoDienHaiTheCotOff() {
  const wrapCa = document.getElementById('vungChiTietOffTheoCa');
  if (!wrapCa || !window.currentOffModalState) return;

  const st = window.currentOffModalState;
  const c1Work = st.cot1Work.length;
  const c1Off = st.cot1Off.length;
  const c1Total = c1Work + c1Off;

  const c2Work = st.cot2Work.length;
  const c2Off = st.cot2Off.length;
  const c2Total = c2Work + c2Off;

  const isC1Active = st.activeCa === 'COT1';
  const isC2Active = st.activeCa === 'COT2';

  let html = `
    <!-- 2 THẺ KPI CHỌN CA: COT 1 & COT 2 -->
    <div class="row g-3 mb-2">
      <!-- THẺ CA COT 1 -->
      <div class="col-12 col-md-6">
        <div class="card h-100 shadow-sm ${isC1Active ? 'border-primary border-3 bg-primary-subtle' : 'border-primary border-opacity-50 bg-white'}"
             style="cursor:pointer; transition: all 0.18s ease; border-radius: 10px;"
             onclick="window.chonTheCotTrongModalOff('COT1')">
          <div class="card-body p-3">
            <div class="d-flex justify-content-between align-items-center mb-2 pb-1 border-bottom border-primary-subtle">
              <span class="fw-bold text-primary fs-6">
                <i class="bi bi-sun-fill text-warning me-1"></i>CA COT 1
              </span>
              <span class="badge bg-primary rounded-pill px-3 py-1">Tổng: ${c1Total} Rider</span>
            </div>
            <div class="row g-2 text-center mt-1">
              <div class="col-6">
                <div class="p-2 rounded bg-success-subtle border border-success-subtle">
                  <div class="small fw-bold text-success"><i class="bi bi-check-circle-fill me-1"></i>ĐI LÀM</div>
                  <div class="fs-4 fw-bold text-success font-monospace">${c1Work}</div>
                </div>
              </div>
              <div class="col-6">
                <div class="p-2 rounded bg-danger-subtle border border-danger-subtle">
                  <div class="small fw-bold text-danger"><i class="bi bi-x-circle-fill me-1"></i>NGHỈ OFF</div>
                  <div class="fs-4 fw-bold text-danger font-monospace">${c1Off}</div>
                </div>
              </div>
            </div>
            <div class="text-center mt-2 small ${isC1Active ? 'fw-bold text-primary' : 'text-muted'}" style="font-size: 0.74rem;">
              <i class="bi bi-hand-index-thumb me-1"></i>${isC1Active ? 'Đang hiển thị danh sách Ca COT 1 bên dưới' : 'Nhấn vào để xem 2 bảng Đi làm & OFF của COT 1'}
            </div>
          </div>
        </div>
      </div>

      <!-- THẺ CA COT 2 -->
      <div class="col-12 col-md-6">
        <div class="card h-100 shadow-sm ${isC2Active ? 'border-warning border-3 bg-warning-subtle' : 'border-warning border-opacity-50 bg-white'}"
             style="cursor:pointer; transition: all 0.18s ease; border-radius: 10px;"
             onclick="window.chonTheCotTrongModalOff('COT2')">
          <div class="card-body p-3">
            <div class="d-flex justify-content-between align-items-center mb-2 pb-1 border-bottom border-warning-subtle">
              <span class="fw-bold text-dark fs-6">
                <i class="bi bi-moon-stars-fill text-warning me-1"></i>CA COT 2
              </span>
              <span class="badge bg-warning text-dark rounded-pill px-3 py-1 fw-bold">Tổng: ${c2Total} Rider</span>
            </div>
            <div class="row g-2 text-center mt-1">
              <div class="col-6">
                <div class="p-2 rounded bg-success-subtle border border-success-subtle">
                  <div class="small fw-bold text-success"><i class="bi bi-check-circle-fill me-1"></i>ĐI LÀM</div>
                  <div class="fs-4 fw-bold text-success font-monospace">${c2Work}</div>
                </div>
              </div>
              <div class="col-6">
                <div class="p-2 rounded bg-danger-subtle border border-danger-subtle">
                  <div class="small fw-bold text-danger"><i class="bi bi-x-circle-fill me-1"></i>NGHỈ OFF</div>
                  <div class="fs-4 fw-bold text-danger font-monospace">${c2Off}</div>
                </div>
              </div>
            </div>
            <div class="text-center mt-2 small ${isC2Active ? 'fw-bold text-dark' : 'text-muted'}" style="font-size: 0.74rem;">
              <i class="bi bi-hand-index-thumb me-1"></i>${isC2Active ? 'Đang hiển thị danh sách Ca COT 2 bên dưới' : 'Nhấn vào để xem 2 bảng Đi làm & OFF của COT 2'}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Nếu người dùng đã nhấn chọn 1 thẻ COT -> Hiển thị 2 bảng song song: NGƯỜI ĐI LÀM & NGƯỜI OFF
  if (st.activeCa === 'COT1' || st.activeCa === 'COT2') {
    const listWork = st.activeCa === 'COT1' ? st.cot1Work : st.cot2Work;
    const listOff = st.activeCa === 'COT1' ? st.cot1Off : st.cot2Off;
    const tenCa = st.activeCa === 'COT1' ? 'CA COT 1' : 'CA COT 2';

    let rowsWorkHtml = '';
    if (listWork.length === 0) {
      rowsWorkHtml = `<tr><td colspan="4" class="text-center py-4 text-muted">Không có Rider đi làm trong ${tenCa}</td></tr>`;
    } else {
      listWork.forEach((rd, idx) => {
        const deliDisplay = rd.quanDeli ? `${rd.quanDeli} (P.${rd.phuongDeli || '-'})` : '—';
        rowsWorkHtml += `
          <tr>
            <td class="text-muted small">${idx + 1}</td>
            <td class="fw-bold font-monospace text-primary">${rd.id}</td>
            <td class="fw-bold text-start text-dark">${rd.name}</td>
            <td class="text-start text-secondary fw-semibold small">${deliDisplay}</td>
          </tr>`;
      });
    }

    let rowsOffHtml = '';
    if (listOff.length === 0) {
      rowsOffHtml = `<tr><td colspan="5" class="text-center py-4 text-muted">Không có Rider nào OFF trong ${tenCa}</td></tr>`;
    } else {
      listOff.forEach((rd, idx) => {
        const deliDisplay = rd.quanDeli ? `${rd.quanDeli} (P.${rd.phuongDeli || '-'})` : '—';
        const ghiChu = (rd.dailySchedule && rd.dailySchedule[st.ngay]) ? rd.dailySchedule[st.ngay] : 'OFF';
        rowsOffHtml += `
          <tr>
            <td class="text-muted small">${idx + 1}</td>
            <td class="fw-bold font-monospace text-danger">${rd.id}</td>
            <td class="fw-bold text-start text-dark">${rd.name}</td>
            <td class="text-start text-primary fw-semibold small">${deliDisplay}</td>
            <td class="text-center"><span class="badge bg-danger-subtle text-danger border border-danger-subtle fw-bold">${ghiChu}</span></td>
          </tr>`;
      });
    }

    html += `
      <div class="row g-2 mt-1">
        <!-- BẢNG TRÁI: DANH SÁCH NGƯỜI ĐI LÀM -->
        <div class="col-12 col-lg-6">
          <div class="card border-success shadow-sm h-100 overflow-hidden">
            <div class="card-header bg-success text-white py-2 px-3 d-flex justify-content-between align-items-center">
              <span class="fw-bold" style="font-size: 0.82rem;">
                <i class="bi bi-person-check-fill me-1"></i>DANH SÁCH ĐI LÀM (${tenCa})
              </span>
              <span class="badge bg-white text-success fw-bold">${listWork.length} Rider</span>
            </div>
            <div class="table-responsive" style="max-height: 52vh;">
              <table class="table table-hover table-bordered table-sm align-middle mb-0 text-center" style="font-size: 12.5px;">
                <thead class="table-light sticky-top">
                  <tr>
                    <th style="width: 42px;">STT</th>
                    <th style="width: 85px;">Mã RD</th>
                    <th class="text-start">Họ và Tên</th>
                    <th class="text-start">Địa Bàn Deli</th>
                  </tr>
                </thead>
                <tbody>${rowsWorkHtml}</tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- BẢNG PHẢI: DANH SÁCH NGƯỜI NGHỈ OFF -->
        <div class="col-12 col-lg-6">
          <div class="card border-danger shadow-sm h-100 overflow-hidden">
            <div class="card-header bg-danger text-white py-2 px-3 d-flex justify-content-between align-items-center">
              <span class="fw-bold" style="font-size: 0.82rem;">
                <i class="bi bi-person-x-fill me-1"></i>DANH SÁCH NGHỈ OFF (${tenCa})
              </span>
              <span class="badge bg-white text-danger fw-bold">${listOff.length} Rider</span>
            </div>
            <div class="table-responsive" style="max-height: 52vh;">
              <table class="table table-hover table-bordered table-sm align-middle mb-0 text-center" style="font-size: 12.5px;">
                <thead class="table-light sticky-top">
                  <tr>
                    <th style="width: 42px;">STT</th>
                    <th style="width: 85px;">Mã RD</th>
                    <th class="text-start">Họ và Tên</th>
                    <th class="text-start">Địa Bàn Deli</th>
                    <th style="width: 100px;">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>${rowsOffHtml}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
  } else {
    html += `
      <div class="text-center py-4 text-muted bg-white rounded border mt-2 shadow-sm">
        <i class="bi bi-hand-index-thumb fs-3 text-primary d-block mb-1"></i>
        Hãy nhấn vào thẻ <b>CA COT 1</b> hoặc <b>CA COT 2</b> ở trên để xem 2 bảng song song <b>Người đi làm</b> và <b>Người OFF</b>.
      </div>
    `;
  }

  wrapCa.innerHTML = html;
}

// =======================================================================
// ==================== HỆ THỐNG ĐIỀN OFF MỚI (2 PHIÊN ĐỘC LẬP) ==========
// =======================================================================

let sheetReadOffSession = {};
let newOffSyncSession = {};
let expandedExtraDaysMap = {};

function luuNgamHaiPhienOff() {
  try {
    sessionStorage.setItem('KV2_SHEET_READ_OFF_SESSION', JSON.stringify(sheetReadOffSession));
    sessionStorage.setItem('KV2_NEW_SYNC_OFF_SESSION', JSON.stringify(newOffSyncSession));
  } catch (e) {}
}

// Quét TOÀN BỘ các ngày trên Sheet (tất cả các tuần) và CHỈ reset phiên chọn mới khi mở bảng lần đầu hoặc sau khi lưu
function khoiTaoHaiPhienTheoTuan(resetNewDraft = false) {
  sheetReadOffSession = {};
  if (resetNewDraft) {
    newOffSyncSession = {};
    sessionDraftMap = {};
    expandedExtraDaysMap = {};
  }

  const allDates = dateHeadersGlobal || [];
  (ridersData || []).forEach(r => {
    const existingOff = [];
    const loaiTheoNgay = {};

    allDates.forEach(dh => {
      const dateStr = String(dh && dh.date ? dh.date : dh);
      const sched = (r.dailySchedule && r.dailySchedule[dateStr]) ? r.dailySchedule[dateStr].toString().trim() : '';
      if (sched.toLowerCase().includes('off')) {
        existingOff.push(dateStr);
        loaiTheoNgay[dateStr] = sched;
      }
    });

    sheetReadOffSession[r.id] = {
      dates: existingOff,
      loaiTheoNgay: loaiTheoNgay,
      chiTietTheoNgay: r.offDetails || {}
    };
  });

  luuNgamHaiPhienOff();
}

function escapeHtmlOffTip(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function layChiTietTooltipOOff(riderId, dateStr) {
  const sheetRead = sheetReadOffSession[riderId] || { dates: [], loaiTheoNgay: {}, chiTietTheoNgay: {} };
  const newDraft = newOffSyncSession[riderId] || { addedDates: [], removedDates: [], loaiOff: 'OFF', note: '' };

  const isNewAdded = newDraft.addedDates.includes(dateStr);
  const isFromSheet = sheetRead.dates.includes(dateStr) && !newDraft.removedDates.includes(dateStr);
  if (!isNewAdded && !isFromSheet) return null;

  const { day, month } = parseMonthDayFromDateStr(dateStr);
  const ddmmKey = (day > 0 && month > 0)
    ? `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`
    : String(dateStr || '').substring(0, 5);

  if (isNewAdded) {
    return {
      ngay: ddmmKey,
      trangThai: 'Mới chọn (chờ lưu)',
      loai: newDraft.loaiOff || 'OFF',
      lyDo: (newDraft.note || '').trim() || 'Chưa nhập lí do',
      nguoiDien: ''
    };
  }

  const logInfo = (sheetRead.chiTietTheoNgay && sheetRead.chiTietTheoNgay[ddmmKey]) || {};
  const loaiSheet = (sheetRead.loaiTheoNgay && sheetRead.loaiTheoNgay[dateStr]) || '';
  const isOffPhep = String(logInfo.loai || '').toUpperCase().includes('PHÉP') || String(logInfo.loai || '').toUpperCase().includes('PHEP');
  const cleanLogFte = window.chuanHoaTenFteChiTenClient(logInfo.nguoiDien || '');
  return {
    ngay: ddmmKey,
    trangThai: isOffPhep ? 'Đơn xin OFF PHÉP đã được duyệt' : 'Đã điền OFF trên Sheet',
    titleColor: isOffPhep ? '#4ade80' : '#fbbf24',
    loai: isOffPhep ? 'OFF PHÉP (Phép năm) — Đã duyệt' : (loaiSheet || logInfo.loai || 'OFF'),
    loaiColor: isOffPhep ? '#fde047' : '#fda4af',
    lyDo: logInfo.lyDo || 'Không có lí do',
    nguoiDien: cleanLogFte
      ? (isOffPhep
          ? `✅ Duyệt bởi: ${cleanLogFte}${logInfo.thoiGian ? ' • ' + logInfo.thoiGian : ''}`
          : `👤 ${cleanLogFte}${logInfo.thoiGian ? ' • ' + logInfo.thoiGian : ''}`)
      : ''
  };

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

window.xemAnhPreviewTheoRow = function(rowIndex) {
  const req = (window.previewNextWeekPendingCache || []).find(r => Number(r.rowIndex) === Number(rowIndex));
  if (!req || !req.hinhAnh) return alert('Đơn này không có ảnh minh chứng!');
  if (typeof window.xemAnhMinhChung === 'function') {
    window.xemAnhMinhChung(req.hinhAnh);
  } else {
    const w = window.open('');
    if (w) w.document.write(`<img src="${req.hinhAnh}" style="max-width:100%;">`);
  }
};


function moBangDangKyAllRider() {
  if (!ridersData || ridersData.length === 0) {
    alert("Đang tải dữ liệu Rider từ hệ thống, vui lòng chờ!");
    return;
  }

  const selWeek = document.getElementById("selWeekNewOff");
  if (selWeek && dateHeadersGlobal.length > 0) {
    let weekCount = 1;
    let optionsTuanHtml = '';
    let startIdx = dateHeadersGlobal.findIndex(d => (d.thu || '').includes('Thứ 2') || (d.thu || '').includes('T2'));
    if (startIdx === -1) startIdx = 0;

    let today = new Date();
    let todayStr = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}`;
    let selectedIndexToSet = startIdx;

    for (let i = startIdx; i < dateHeadersGlobal.length; i += 7) {
      const start = dateHeadersGlobal[i];
      const end = dateHeadersGlobal[Math.min(i + 6, dateHeadersGlobal.length - 1)];
      const weekSlice = dateHeadersGlobal.slice(i, i + 7);
      if (weekSlice.some(d => d.date.includes(todayStr))) {
        selectedIndexToSet = i;
      }
      optionsTuanHtml += `<option value="${i}" data-name="Tuần ${weekCount}: ${start.date} ➔ ${end.date}">Tuần ${weekCount}: ${start.date} ➔ ${end.date}</option>`;
      weekCount++;
    }
    selWeek.innerHTML = optionsTuanHtml;
    selWeek.value = selectedIndexToSet;
  }

  // Mở bảng mới -> nạp lại toàn bộ ngày từ Sheet và khởi tạo phiên làm việc mới
  khoiTaoHaiPhienTheoTuan(true);
  renderTableNewOff(true);
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalDangKyAllRider')).show();
}

// Chuyển filter tuần khác: GIỮ NGUYÊN toàn bộ ngày đã tích ở các tuần trước!
function doiTuanNewOff() {
  const visibleRows = document.querySelectorAll("#riderTableBodyNewOff tr[id^='row_']");
  visibleRows.forEach(row => luuThongTinOff(row.id.replace("row_", ""), true));
  expandedExtraDaysMap = {};
  renderTableNewOff(true);
}

window.activePopupOffRiderId = null;
window.activePopupOffMode = 'WEEK';   // 'WEEK' | 'MONTH'
window.activePopupOffMonth = 'ALL';   // 'ALL' | '11' | '12' | ...

function parseMonthDayFromDateStr(dateStr) {
  const parts = String(dateStr || '').split(/[\/\-]/);
  if (parts.length < 2) return { day: 0, month: 0 };
  if (parts[0].length === 4) {
    return { month: parseInt(parts[1], 10) || 0, day: parseInt(parts[2], 10) || 0 };
  }
  return { day: parseInt(parts[0], 10) || 0, month: parseInt(parts[1], 10) || 0 };
}

function getWeekdayColIdx(thuStr) {
  const s = String(thuStr || '').toLowerCase().trim();
  if (s.includes('2')) return 0;
  if (s.includes('3')) return 1;
  if (s.includes('4')) return 2;
  if (s.includes('5')) return 3;
  if (s.includes('6')) return 4;
  if (s.includes('7')) return 5;
  if (s.includes('cn') || s.includes('chủ nhật') || s.includes('chu nhat')) return 6;
  return -1;
}

function damBaoModalChonLichTuanThang() {
  let modalEl = document.getElementById('modalChonLichTuanThang');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalChonLichTuanThang" tabindex="-1" style="z-index: 1085; background: rgba(15,23,42,0.55);">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 14px;">
            <div class="modal-header bg-primary text-white py-2 px-3">
              <div>
                <h6 class="modal-title fw-bold mb-0" id="titlePopupLichTuanThang">
                  <i class="bi bi-calendar3 me-1"></i>CHỌN LỊCH OFF THEO TUẦN / THÁNG
                </h6>
                <div class="small opacity-75" id="subPopupLichTuanThang" style="font-size: 11.5px;"></div>
              </div>
              <button type="button" class="btn-close btn-close-white" onclick="window.dongPopupChonLichTuanThang()"></button>
            </div>

            <div class="px-3 py-2 bg-white border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div class="btn-group btn-group-sm shadow-sm" role="group">
                <button type="button" id="btnModePopupWeek" class="btn btn-primary fw-bold" onclick="window.doiCheDoPopupLichOff('WEEK')">
                  <i class="bi bi-calendar-week me-1"></i>Xếp theo Tuần
                </button>
                <button type="button" id="btnModePopupMonth" class="btn btn-outline-primary fw-bold" onclick="window.doiCheDoPopupLichOff('MONTH')">
                  <i class="bi bi-calendar-month me-1"></i>Xếp theo Tháng
                </button>
              </div>
              <div id="wrapFilterMonthPopupOff" class="d-flex flex-wrap gap-1"></div>
            </div>

            <div class="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center gap-2" style="font-size: 11.5px;">
              <span><span class="badge bg-danger opacity-75">&nbsp;</span> Đã OFF trên Sheet</span>
              <span><span class="badge bg-danger border border-primary border-2">*</span> Mới chọn (chờ lưu)</span>
              <span><span class="badge bg-warning text-dark">!</span> Ngày đặc biệt (cần ghi chú)</span>
              <div class="ms-auto d-flex align-items-center gap-2">
                <select id="selPopupLoaiOff" class="form-select form-select-sm fw-bold" style="width: 135px; font-size: 12px;" onchange="window.dongBoLoaiNoteTuPopup()">
                  <option value="OFF">OFF</option>
                  <option value="OFF PICK">OFF PICK</option>
                  <option value="OFF DELI">OFF DELI</option>
                  <option value="OFF đột xuất">OFF đột xuất</option>
                </select>
                <input type="text" id="txtPopupNoteOff" class="form-control form-control-sm" style="width: 185px; font-size: 12px;" placeholder="Ghi chú lý do..." oninput="window.dongBoLoaiNoteTuPopup()">
              </div>
            </div>

            <div class="modal-body p-3 bg-light" id="bodyPopupLichTuanThang" style="max-height: 62vh;"></div>

            <div class="modal-footer bg-white border-top py-2 px-3 d-flex justify-content-between align-items-center">
              <div class="small fw-semibold text-dark" id="footerInfoPopupLichOff"></div>
              <button type="button" class="btn btn-sm btn-primary fw-bold px-4" onclick="window.dongPopupChonLichTuanThang()">
                <i class="bi bi-check-lg me-1"></i>Xong — Quay lại bảng
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalChonLichTuanThang');
  }
  return modalEl;
}

window.moRongNgaySauBangOff = function(riderId) {
  window.moPopupChonLichTuanThang(riderId);
};

window.moPopupChonLichTuanThang = function(riderId) {
  luuThongTinOff(riderId, true);
  window.activePopupOffRiderId = riderId;
  window.activePopupOffMonth = 'ALL';

  const rd = (ridersData || []).find(x => String(x.id) === String(riderId));
  if (!rd) return;

  const modalEl = damBaoModalChonLichTuanThang();
  const titleEl = document.getElementById('titlePopupLichTuanThang');
  const subEl = document.getElementById('subPopupLichTuanThang');
  if (titleEl) titleEl.innerHTML = `<i class="bi bi-calendar3 me-1"></i>${rd.name} (${rd.id})`;
  if (subEl) subEl.innerText = `${rd.ca || ''} • ${rd.quanDeli || ''} (P.${rd.phuongDeli || '-'})`;

  const draft = newOffSyncSession[riderId] || { addedDates: [], removedDates: [], loaiOff: 'OFF', note: '' };
  const selLoai = document.getElementById('selPopupLoaiOff');
  const txtNote = document.getElementById('txtPopupNoteOff');
  if (selLoai) selLoai.value = draft.loaiOff || 'OFF';
  if (txtNote) txtNote.value = draft.note || '';

  window.renderNoiDungPopupLichOff();
  bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: false }).show();
};

window.dongPopupChonLichTuanThang = function() {
window.anTooltipOffO();
  const modalEl = document.getElementById('modalChonLichTuanThang');
  if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();

  const wrap = document.querySelector('#modalDangKyAllRider .table-responsive');
  const prevScroll = wrap ? wrap.scrollTop : 0;
  renderTableNewOff(true);
  if (wrap) wrap.scrollTop = prevScroll;

  if (document.getElementById('modalDangKyAllRider')?.classList.contains('show')) {
    setTimeout(() => document.body.classList.add('modal-open'), 150);
  }
};

window.doiCheDoPopupLichOff = function(mode) {
  window.activePopupOffMode = mode;
  window.renderNoiDungPopupLichOff();
};

window.chonThangPopupLichOff = function(mKey) {
  window.activePopupOffMonth = mKey;
  window.renderNoiDungPopupLichOff();
};

window.dongBoLoaiNoteTuPopup = function() {
  const id = window.activePopupOffRiderId;
  if (!id) return;
  if (!newOffSyncSession[id]) {
    newOffSyncSession[id] = { addedDates: [], removedDates: [], loaiOff: 'OFF', tuyenBK: '', backup: '', note: '' };
  }
  const selLoai = document.getElementById('selPopupLoaiOff');
  const txtNote = document.getElementById('txtPopupNoteOff');
  if (selLoai) newOffSyncSession[id].loaiOff = selLoai.value || 'OFF';
  if (txtNote) newOffSyncSession[id].note = txtNote.value || '';

  const mainLoai = document.getElementById('loai_' + id);
  const mainNote = document.getElementById('note_' + id);
  if (mainLoai && selLoai) mainLoai.value = selLoai.value;
  if (mainNote && txtNote) mainNote.value = txtNote.value;
  luuNgamHaiPhienOff();
};

window.toggleDayOffInPopup = function(riderId, dateStr, thuStr, btnEl) {
  toggleDayOffBtn(riderId, dateStr, thuStr, btnEl);
  window.renderNoiDungPopupLichOff();
};

window.renderNoiDungPopupLichOff = function() {
  const riderId = window.activePopupOffRiderId;
  const bodyEl = document.getElementById('bodyPopupLichTuanThang');
  const wrapFilter = document.getElementById('wrapFilterMonthPopupOff');
  const footerInfo = document.getElementById('footerInfoPopupLichOff');
  if (!riderId || !bodyEl) return;

  const btnW = document.getElementById('btnModePopupWeek');
  const btnM = document.getElementById('btnModePopupMonth');
  if (btnW && btnM) {
    btnW.className = window.activePopupOffMode === 'WEEK' ? 'btn btn-primary fw-bold' : 'btn btn-outline-primary fw-bold';
    btnM.className = window.activePopupOffMode === 'MONTH' ? 'btn btn-primary fw-bold' : 'btn btn-outline-primary fw-bold';
  }

  const allDates = dateHeadersGlobal || [];
  const sheetRead = sheetReadOffSession[riderId] || { dates: [] };
  const newDraft = newOffSyncSession[riderId] || { addedDates: [], removedDates: [], loaiOff: 'OFF', note: '' };
  const activeSheetDates = sheetRead.dates.filter(d => !newDraft.removedDates.includes(d));

  // Lấy danh sách các tháng có trong dữ liệu
  const monthsOrdered = [];
  allDates.forEach(dh => {
    const { month } = parseMonthDayFromDateStr(dh.date);
    if (month > 0 && !monthsOrdered.includes(month)) monthsOrdered.push(month);
  });

  if (wrapFilter) {
    wrapFilter.innerHTML = [
      { key: 'ALL', label: 'Tất cả tháng' },
      ...monthsOrdered.map(m => ({ key: String(m), label: `Tháng ${String(m).padStart(2, '0')}` }))
    ].map(it => {
      const act = String(window.activePopupOffMonth) === it.key;
      return `<button type="button" class="btn btn-xs py-0 px-2 fw-bold ${act ? 'btn-dark text-white' : 'btn-outline-secondary bg-white'}" style="font-size:11.5px;" onclick="window.chonThangPopupLichOff('${it.key}')">${it.label}</button>`;
    }).join('');
  }

  const selWeekMain = document.getElementById('selWeekNewOff');
  const currentMainStartIdx = parseInt(selWeekMain ? selWeekMain.value : 0, 10);

  const renderDayCellBtn = (dh) => {
    const dateStr = String(dh && dh.date ? dh.date : dh);
    const thuVal = (dh && dh.thu) ? dh.thu : '';
    const isFromSheet = activeSheetDates.includes(dateStr);
    const isNewAdded = newDraft.addedDates.includes(dateStr);
    const dacBiet = kiemTraNgayDacBiet(dateStr, thuVal);

    let btnClass = 'btn-outline-secondary bg-white text-dark';
    let titleHint = 'Chưa đăng ký OFF';
    if (isNewAdded) {
      btnClass = 'btn-danger text-white border-primary border-2 shadow-sm';
      titleHint = 'Mới chọn trong phiên này (Sẵn sàng đồng bộ)';
    } else if (isFromSheet) {
      btnClass = 'btn-danger text-white opacity-75';
      titleHint = 'Đã có lịch OFF trên Sheet (Bấm để gỡ)';
    } else if (dacBiet) {
      btnClass = 'btn-outline-warning text-dark bg-warning-subtle';
      titleHint = dacBiet.label;
    }

    const ngayNgan = String(dateStr || '').substring(0, 5);
    const specDot = dacBiet ? `<span class="position-absolute top-0 end-0 translate-middle-y badge rounded-pill bg-warning text-dark" style="font-size:8px; padding:1px 3px;">!</span>` : '';
    const hoverAttrs = (isFromSheet || isNewAdded)
  ? `onmouseenter="window.hienTooltipOffO(event, '${riderId}', '${dateStr}')" onmousemove="window.diChuyenTooltipOffO(event)" onmouseleave="window.anTooltipOffO()"`
  : `title="${titleHint}"`;

return `
  <button type="button" class="btn ${btnClass} position-relative w-100 py-1 px-1 fw-bold"
          style="font-size: 11.5px; line-height: 1.25;"
          ${hoverAttrs}
          onclick="window.anTooltipOffO(); window.toggleDayOffInPopup('${riderId}', '${dateStr}', '${thuVal}', this)">
    ${ngayNgan}${isNewAdded ? ' *' : ''}${specDot}
  </button>`;

  };

  let html = '';

  if (window.activePopupOffMode === 'WEEK') {
    // XẾP TỪ TRÊN XUỐNG THEO TỪNG TUẦN (NHÓM THEO THÁNG)
    let firstMonIdx = allDates.findIndex(d => (d.thu || '').includes('Thứ 2') || (d.thu || '').includes('T2'));
    if (firstMonIdx === -1) firstMonIdx = 0;

    const weeksByMonth = {};
    const monthOrderKeys = [];
    let weekNo = 1;

    for (let i = firstMonIdx; i < allDates.length; i += 7) {
      const slice = allDates.slice(i, i + 7);
      if (slice.length === 0) continue;
      const midDay = slice[Math.min(3, slice.length - 1)] || slice[0];
      const { month } = parseMonthDayFromDateStr(midDay.date);
      const mKey = String(month || 0);

      if (window.activePopupOffMonth === 'ALL' || window.activePopupOffMonth === mKey) {
        if (!weeksByMonth[mKey]) {
          weeksByMonth[mKey] = [];
          monthOrderKeys.push(mKey);
        }
        weeksByMonth[mKey].push({
          weekNo,
          startIdx: i,
          isCurrentMain: i === currentMainStartIdx,
          startLabel: slice[0].date.substring(0, 5),
          endLabel: slice[slice.length - 1].date.substring(0, 5),
          days: slice
        });
      }
      weekNo++;
    }

    monthOrderKeys.forEach(mKey => {
      const mLabel = mKey !== '0' ? `THÁNG ${String(mKey).padStart(2, '0')}` : 'LỊCH TUẦN';
      html += `
        <div class="card border-0 shadow-sm mb-3 overflow-hidden">
          <div class="card-header bg-dark text-white py-1 px-3 fw-bold d-flex justify-content-between align-items-center" style="font-size: 12px;">
            <span><i class="bi bi-calendar-range text-warning me-1"></i>${mLabel}</span>
            <span class="badge bg-secondary">${weeksByMonth[mKey].length} tuần</span>
          </div>
          <div class="table-responsive">
            <table class="table table-sm table-bordered align-middle text-center mb-0 bg-white" style="font-size: 12px;">
              <thead class="table-light">
                <tr>
                  <th class="text-start ps-2" style="width: 145px;">Tuần</th>
                  <th>T2</th><th>T3</th><th>T4</th><th>T5</th><th>T6</th><th>T7</th><th class="text-danger">CN</th>
                </tr>
              </thead>
              <tbody>`;

      weeksByMonth[mKey].forEach(wk => {
        const slots = Array(7).fill(null);
        wk.days.forEach((dh, idx) => {
          const cIdx = getWeekdayColIdx(dh.thu);
          slots[cIdx !== -1 ? cIdx : idx] = dh;
        });

        html += `
          <tr class="${wk.isCurrentMain ? 'table-primary' : ''}">
            <td class="text-start ps-2 fw-bold text-nowrap" style="font-size: 11.5px;">
              <div class="${wk.isCurrentMain ? 'text-primary' : 'text-dark'}">Tuần ${wk.weekNo} ${wk.isCurrentMain ? '<span class="badge bg-primary" style="font-size:9px;">Đang xem</span>' : ''}</div>
              <div class="text-muted fw-normal" style="font-size: 10.5px;">${wk.startLabel} ➔ ${wk.endLabel}</div>
            </td>
            ${slots.map(dh => `<td class="p-1">${dh ? renderDayCellBtn(dh) : '<span class="text-muted small">—</span>'}</td>`).join('')}
          </tr>`;
      });

      html += `</tbody></table></div></div>`;
    });
  } else {
    // XẾP TỪ TRÊN XUỐNG THEO TỪNG THÁNG (DẠNG LỊCH THÁNG 7 CỘT T2 -> CN)
    const targetMonths = window.activePopupOffMonth === 'ALL'
      ? monthsOrdered
      : monthsOrdered.filter(m => String(m) === String(window.activePopupOffMonth));

    targetMonths.forEach(mNum => {
      const daysInMonth = allDates.filter(dh => parseMonthDayFromDateStr(dh.date).month === mNum);
      if (daysInMonth.length === 0) return;

      const gridRows = [];
      let curRow = Array(7).fill(null);
      daysInMonth.forEach(dh => {
        const col = getWeekdayColIdx(dh.thu);
        const safeCol = col !== -1 ? col : curRow.findIndex(x => x === null);
        if (safeCol === 0 && curRow.some(x => x !== null)) {
          gridRows.push(curRow);
          curRow = Array(7).fill(null);
        }
        curRow[safeCol !== -1 ? safeCol : 0] = dh;
        if (safeCol === 6) {
          gridRows.push(curRow);
          curRow = Array(7).fill(null);
        }
      });
      if (curRow.some(x => x !== null)) gridRows.push(curRow);

      const offInMonth = daysInMonth.filter(dh => activeSheetDates.includes(dh.date) || newDraft.addedDates.includes(dh.date)).length;

      html += `
        <div class="card border-0 shadow-sm mb-3 overflow-hidden">
          <div class="card-header bg-primary-subtle text-primary py-2 px-3 fw-bold d-flex justify-content-between align-items-center" style="font-size: 12.5px;">
            <span><i class="bi bi-calendar-month-fill me-1"></i>THÁNG ${String(mNum).padStart(2, '0')}</span>
            <span class="badge ${offInMonth > 0 ? 'bg-danger' : 'bg-secondary'}">Đã chọn: ${offInMonth} ngày</span>
          </div>
          <div class="table-responsive">
            <table class="table table-sm table-bordered align-middle text-center mb-0 bg-white">
              <thead class="table-light" style="font-size: 11.5px;">
                <tr><th>T2</th><th>T3</th><th>T4</th><th>T5</th><th>T6</th><th>T7</th><th class="text-danger">CN</th></tr>
              </thead>
              <tbody>
                ${gridRows.map(rowArr => `
                  <tr>
                    ${rowArr.map(dh => `<td class="p-1" style="width: 14.28%;">${dh ? renderDayCellBtn(dh) : ''}</td>`).join('')}
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    });
  }

  bodyEl.innerHTML = html || '<div class="text-center py-4 text-muted">Không có dữ liệu ngày phù hợp.</div>';

  if (footerInfo) {
    const addTxt = newDraft.addedDates.length > 0 ? `<span class="text-danger">+${newDraft.addedDates.length} ngày mới</span>` : '<span class="text-muted">0 ngày mới</span>';
    const remTxt = newDraft.removedDates.length > 0 ? ` • <span class="text-secondary">Gỡ ${newDraft.removedDates.length} ngày cũ</span>` : '';
    footerInfo.innerHTML = `Phiên hiện tại: ${addTxt}${remTxt}`;
  }
};

function renderTableNewOff(skipSaveCurrent) {
  if (!skipSaveCurrent) {
    const visibleRows = document.querySelectorAll("#riderTableBodyNewOff tr[id^='row_']");
    visibleRows.forEach(row => luuThongTinOff(row.id.replace("row_", ""), true));
    capNhatDemOFF();
  }

  const ca = document.getElementById("selCaNewOff")?.value || "Tất cả";
  const quan = document.getElementById("selQuanNewOff")?.value || "Tất cả";
  const searchKeyword = (document.getElementById("txtSearchNewOff")?.value || "").trim().toLowerCase();
  const tbody = document.getElementById("riderTableBodyNewOff");
  if (!tbody) return;

  const selWeek = document.getElementById("selWeekNewOff");
  const startIdx = parseInt(selWeek ? selWeek.value : 0, 10);
  const baseWeekDates = dateHeadersGlobal.slice(startIdx, startIdx + 7);
  const baseDateSet = new Set(baseWeekDates.map(d => String(d && d.date ? d.date : d)));

  const fteScopeActiveNewOff = Boolean(window.kv2FteDistrictScope && typeof window.kv2FteDistrictScope.isScopeActive === 'function' && window.kv2FteDistrictScope.isScopeActive());
  const filtered = ridersData.filter(r => {
    const matchCa = (ca === "Tất cả" || r.ca.includes(ca));
    let matchQuan = false;
    const qDeli = (r.quanDeli || "").toUpperCase().trim();

    if (quan === "Tất cả") matchQuan = true;
    else if (quan === "BK") matchQuan = laRiderBackupBatKy(r);
    else matchQuan = qDeli.includes(quan.toUpperCase());

    const matchFteScope = !fteScopeActiveNewOff || window.kv2FteDistrictScope.matchesDistrict(r.quanDeli || r.quanPick || '');
    const matchSearch = !searchKeyword || (r.id + " " + r.name + " " + r.quanPick + " " + r.ca).toLowerCase().includes(searchKeyword);
    return matchCa && matchQuan && matchFteScope && matchSearch;
  });

  const elCount = document.getElementById("txtCountNewOff");
  if (elCount) elCount.textContent = filtered.length;

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-4 text-muted">Không tìm thấy Rider nào thỏa điều kiện!</td></tr>';
    capNhatDemOFF();
    return;
  }

  let html = '';

  filtered.forEach(r => {
    const isAnyBk = laRiderBackupBatKy(r);
    let trClass = isAnyBk ? "bk-highlight" : "";
    const caBadgeClass = r.ca.includes("1") ? "badge-cot1" : "badge-cot2";

    const sheetRead = sheetReadOffSession[r.id] || { dates: [] };
    const newDraft = newOffSyncSession[r.id] || { addedDates: [], removedDates: [], loaiOff: "OFF", tuyenBK: "", backup: "", note: "" };

    const activeSheetDates = sheetRead.dates.filter(d => !newDraft.removedDates.includes(d));
    const hasOffInCurrentWeek = activeSheetDates.some(d => baseDateSet.has(d)) || newDraft.addedDates.some(d => baseDateSet.has(d));
    const hasNewChange = newDraft.addedDates.length > 0 || newDraft.removedDates.length > 0;

    if (hasOffInCurrentWeek) trClass += " has-off-highlight";
    if (hasNewChange) trClass += " border-start border-primary border-3";

    const extraCount = expandedExtraDaysMap[r.id] || 0;
    const displayDates = baseWeekDates;
    const hasMoreAfter = (startIdx + 7 + extraCount) < dateHeadersGlobal.length;
    const displayedSet = new Set(displayDates.map(d => String(d && d.date ? d.date : d)));

    // Hiển thị nhãn nhắc nếu Rider đang có ngày mới chọn ở tuần khác (chứng minh không bị mất khi đổi filter tuần)
    const otherWeekAdded = newDraft.addedDates.filter(d => !displayedSet.has(d));
    const otherWeekBadge = otherWeekAdded.length > 0
      ? `<div class="mt-1"><span class="badge bg-primary-subtle text-primary border border-primary-subtle" style="font-size:10px;">📌 Đã chọn tuần khác: ${otherWeekAdded.map(d => d.substring(0, 5)).join(', ')}</span></div>`
      : '';

    let dateTogglesHtml = '<div class="d-flex flex-wrap align-items-center gap-1">';
    displayDates.forEach((dh, dIdx) => {
      if (dIdx > 0 && dIdx % 7 === 0) {
        dateTogglesHtml += `<span class="text-primary fw-bold px-1" style="font-size:12px;" title="Các ngày tuần kế tiếp">|</span>`;
      }
      const dateStr = String(dh && dh.date ? dh.date : dh);
      const thuVal = (dh && dh.thu) ? dh.thu : '';
      const isFromSheet = activeSheetDates.includes(dateStr);
      const isNewAdded = newDraft.addedDates.includes(dateStr);

      let btnClass = dIdx >= 7 ? 'btn-outline-primary bg-white text-dark' : 'btn-outline-secondary bg-light text-dark';
      let titleHint = 'Chưa đăng ký OFF';
      if (isNewAdded) {
        btnClass = 'btn-danger text-white border-primary border-2 shadow-sm';
        titleHint = 'Mới chọn trong phiên này (Sẵn sàng đồng bộ)';
      } else if (isFromSheet) {
        btnClass = 'btn-danger text-white opacity-75';
        titleHint = 'Đã điền OFF trước đó trên Sheet';
      }

      const thuGoc = (thuVal || '').replace('Thứ ', 'T').replace('Chủ nhật', 'CN').replace('Chủ Nhật', 'CN');
      const ngayNgan = String(dateStr || '').substring(0, 5);

      dateTogglesHtml += `
  <button type="button" class="btn ${btnClass} p-1 text-center"
          style="font-size: 11px; min-width: 38px; line-height: 1.2;"
          onmouseenter="window.hienTooltipOffO(event, '${r.id}', '${dateStr}')"
          onmousemove="window.diChuyenTooltipOffO(event)"
          onmouseleave="window.anTooltipOffO()"
          onclick="window.anTooltipOffO(); toggleDayOffBtn('${r.id}', '${dateStr}', '${thuVal}', this)">
    ${thuGoc}<br><span class="fw-bold">${ngayNgan}${isNewAdded ? ' *' : ''}</span>
  </button>`;


    });

        dateTogglesHtml += `
      <button type="button" class="btn btn-outline-primary p-1 fw-bold"
              style="font-size: 12px; min-width: 32px; height: 34px; line-height: 1;"
              title="Mở bảng chọn lịch OFF xếp dọc theo Tuần / Tháng"
              onclick="window.moPopupChonLichTuanThang('${r.id}')">...</button>`;

    dateTogglesHtml += '</div>';

    html += `
    <tr id="row_${r.id}" class="${trClass}">
      <td class="fw-bold text-secondary font-monospace">${r.id}</td>
            <td class="fw-bold">${r.name}${isAnyBk ? (() => { const g = layNhomBackupRider(r); return `<span class="badge ${g.isQuanBK ? 'bg-success' : 'bg-warning text-dark'} ms-1" style="font-size: 10px;">${escapeHtmlOffTip(g.shortBadge)}</span>`; })() : ''}${otherWeekBadge}</td>

      <td class="text-center"><span class="badge ${caBadgeClass}">${r.ca}</span></td>
      <td class="small fw-semibold text-primary">${r.quanDeli} (P.${r.phuongDeli || '-'})</td>
      <td>${dateTogglesHtml}</td>
      <td>
        <select id="loai_${r.id}" class="form-select form-select-sm fw-bold" onchange="luuThongTinOff('${r.id}')">
          <option value="OFF" ${newDraft.loaiOff === 'OFF' ? 'selected' : ''}>OFF</option>
          <option value="OFF PICK" ${newDraft.loaiOff === 'OFF PICK' ? 'selected' : ''}>OFF PICK</option>
          <option value="OFF DELI" ${newDraft.loaiOff === 'OFF DELI' ? 'selected' : ''}>OFF DELI</option>
          <option value="OFF đột xuất" ${newDraft.loaiOff === 'OFF đột xuất' ? 'selected' : ''}>OFF đột xuất</option>
        </select>
      </td>
      <td><input type="text" id="note_${r.id}" value="${newDraft.note || ''}" class="form-control form-control-sm" placeholder="Ghi chú..." oninput="luuThongTinOff('${r.id}', true)"></td>
    </tr>`;
  });

  tbody.innerHTML = html;
  capNhatDemOFF();
}

async function toggleDayOffBtn(id, dateStr, thuStr, btnEl) {
  if (!newOffSyncSession[id]) {
    newOffSyncSession[id] = { addedDates: [], removedDates: [], loaiOff: "OFF", tuyenBK: "", backup: "", note: "" };
  }
  const sheetRead = sheetReadOffSession[id] || { dates: [] };
  const newDraft = newOffSyncSession[id];

  const isOriginallyOnSheet = sheetRead.dates.includes(dateStr);
  const isRemovedFromSheet = newDraft.removedDates.includes(dateStr);
  const isNewlyAdded = newDraft.addedDates.includes(dateStr);

  const thuGoc = (thuStr || '').replace('Thứ ', 'T').replace('Chủ nhật', 'CN').replace('Chủ Nhật', 'CN');
  const ngayNgan = String(dateStr || '').substring(0, 5);

  if (isOriginallyOnSheet && !isRemovedFromSheet) {
    const okRm = await kv2AskConfirm({
      title: 'Gỡ ngày OFF trên Sheet',
      message: `Ngày ${dateStr} đã có lịch OFF trên Sheet.\nBạn có muốn gỡ ngày OFF này (chuyển sang chế độ Thay đổi ngày OFF) không?`,
      confirmText: 'Gỡ ngày OFF',
      tone: 'warning'
    });
    if (!okRm) return;
    newDraft.removedDates.push(dateStr);
    btnEl.className = 'btn btn-outline-secondary bg-light text-dark p-1 text-center';
    btnEl.innerHTML = `${thuGoc}<br><span class="fw-bold">${ngayNgan}</span>`;
  } else if (isOriginallyOnSheet && isRemovedFromSheet) {
    newDraft.removedDates = newDraft.removedDates.filter(d => d !== dateStr);
    btnEl.className = 'btn btn-danger text-white opacity-75 p-1 text-center';
    btnEl.innerHTML = `${thuGoc}<br><span class="fw-bold">${ngayNgan}</span>`;
  } else if (isNewlyAdded) {
    newDraft.addedDates = newDraft.addedDates.filter(d => d !== dateStr);
    btnEl.className = 'btn btn-outline-secondary bg-light text-dark p-1 text-center';
    btnEl.innerHTML = `${thuGoc}<br><span class="fw-bold">${ngayNgan}</span>`;
  } else {
    const dacBiet = kiemTraNgayDacBiet(dateStr, thuStr);
    if (dacBiet) {
      kv2Notify(`⚠️ Ngày ${dateStr} là ngày ${dacBiet.label}. Bắt buộc ghi rõ lý do vào cột "Ghi chú" trước khi Lưu!`, 'warning', 5200);
    }
    newDraft.addedDates.push(dateStr);
    btnEl.className = 'btn btn-danger text-white border-primary border-2 shadow-sm p-1 text-center';
    btnEl.innerHTML = `${thuGoc}<br><span class="fw-bold">${ngayNgan} *</span>`;
  }

  luuThongTinOff(id, false);
  luuNgamHaiPhienOff();
}

function luuThongTinOff(id, skipUpdateUI = false) {
  if (!newOffSyncSession[id]) {
    newOffSyncSession[id] = { addedDates: [], removedDates: [], loaiOff: "OFF", tuyenBK: "", backup: "", note: "" };
  }
  const newDraft = newOffSyncSession[id];
  const elLoai = document.getElementById("loai_" + id);
  const elNote = document.getElementById("note_" + id);
  if (elLoai) newDraft.loaiOff = elLoai.value || "OFF";
  if (elNote) newDraft.note = elNote.value || "";

  luuNgamHaiPhienOff();
  if (!skipUpdateUI) capNhatDemOFF();
}

function capNhatDemOFF() {
  const selWeek = document.getElementById("selWeekNewOff");
  const startIdx = parseInt(selWeek ? selWeek.value : 0, 10);
  const baseDateSet = new Set((dateHeadersGlobal || []).slice(startIdx, startIdx + 7).map(d => String(d && d.date ? d.date : d)));

  let demTongDaCoOff = 0;
  let demPhienMoi = 0;

  (ridersData || []).forEach(r => {
    const id = r.id;
    const sheetRead = sheetReadOffSession[id] || { dates: [] };
    const newDraft = newOffSyncSession[id] || { addedDates: [], removedDates: [] };

    const activeSheetDates = sheetRead.dates.filter(d => !newDraft.removedDates.includes(d));
    const hasOffInSelectedWeek = activeSheetDates.some(d => baseDateSet.has(d)) || newDraft.addedDates.some(d => baseDateSet.has(d));
    const hasNewAction = newDraft.addedDates.length > 0 || newDraft.removedDates.length > 0;

    if (hasOffInSelectedWeek) demTongDaCoOff++;
    if (hasNewAction) demPhienMoi++;

    const row = document.getElementById("row_" + id);
    if (row) {
      row.classList.toggle("has-off-highlight", hasOffInSelectedWeek);
      row.classList.toggle("border-start", hasNewAction);
      row.classList.toggle("border-primary", hasNewAction);
      row.classList.toggle("border-3", hasNewAction);
    }
  });

  const txtOffCount = document.getElementById("txtOffCountNewOff");
  const btnOffCount = document.getElementById("btnOffCountFooter");
  if (txtOffCount) txtOffCount.textContent = demTongDaCoOff;
  if (btnOffCount) btnOffCount.textContent = demPhienMoi;
}

// Tìm đúng các khối 7 ngày của những tuần có thay đổi để chế độ REPLACE không xóa nhầm tuần khác
function layCacNgayTrongTuanBiThayDoi(changedDatesArr) {
  let firstMonIdx = (dateHeadersGlobal || []).findIndex(d => (d.thu || '').includes('Thứ 2') || (d.thu || '').includes('T2'));
  if (firstMonIdx === -1) firstMonIdx = 0;

  const touchedWeekStarts = new Set();
  (changedDatesArr || []).forEach(dStr => {
    const idx = (dateHeadersGlobal || []).findIndex(dh => String(dh.date) === String(dStr));
    if (idx >= firstMonIdx) {
      const wStart = firstMonIdx + Math.floor((idx - firstMonIdx) / 7) * 7;
      touchedWeekStarts.add(wStart);
    }
  });

  const resDates = [];
  touchedWeekStarts.forEach(wStart => {
    (dateHeadersGlobal || []).slice(wStart, wStart + 7).forEach(dh => resDates.push(String(dh.date)));
  });
  return [...new Set(resDates)];
}

function layTenNguoiThaoTac() {
  let nguoiThaoTac = '';
  try {
    let foundUser = null;
    const keys = ['KV2_LOGGED_USER', 'user', 'currentUser', 'account'];
    for (let k of keys) {
      let raw = localStorage.getItem(k) || sessionStorage.getItem(k);
      if (raw) { try { foundUser = JSON.parse(raw); break; } catch (e) {} }
    }
    if (!foundUser && window.currentUser) foundUser = window.currentUser;
    if (foundUser && (foundUser.name || foundUser.username)) {
      nguoiThaoTac = window.chuanHoaTenFteChiTenClient(foundUser.name || foundUser.username);
    } else {
      const badgeText = document.getElementById('userDisplayBadge')?.innerText || '';
      if (badgeText && !badgeText.includes('Chưa đăng nhập')) {
        nguoiThaoTac = window.chuanHoaTenFteChiTenClient(badgeText);
      }
    }
  } catch (e) {}
  return nguoiThaoTac || 'Điều phối KV2';
}


function moPopupXacNhanNewOff() {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  const visibleRows = document.querySelectorAll("#riderTableBodyNewOff tr[id^='row_']");
  visibleRows.forEach(row => luuThongTinOff(row.id.replace("row_", ""), true));

  const selWeek = document.getElementById("selWeekNewOff");
  const weekName = selWeek.options[selWeek.selectedIndex]?.getAttribute('data-name') || "Nhiều tuần";

  const danhSachGui = [];
  let html = '<ul class="list-group list-group-flush">';
  let hasValidationError = false;
  let coXoaNgayCu = false;

  for (let i = 0; i < ridersData.length; i++) {
    const r = ridersData[i];
    const sheetRead = sheetReadOffSession[r.id] || { dates: [] };
    const newDraft = newOffSyncSession[r.id];
    if (!newDraft) continue;

    const addedDates = newDraft.addedDates || [];
    const removedDates = newDraft.removedDates || [];
    if (addedDates.length === 0 && removedDates.length === 0) continue;
    if (removedDates.length > 0) coXoaNgayCu = true;

    if (addedDates.length > 0) {
      let needNote = false;
      let specialLabel = "";
      for (let d of addedDates) {
        let dh = dateHeadersGlobal.find(x => x.date === d);
        let dacBiet = kiemTraNgayDacBiet(d, dh ? dh.thu : '');
        if (dacBiet) { needNote = true; specialLabel = dacBiet.label; break; }
      }
      if (needNote && (!newDraft.note || newDraft.note.trim() === '')) {
        kv2Notify(`❌ Thiếu ghi chú: Rider ${r.id} - ${r.name} xin OFF ngày đặc biệt (${specialLabel}). Vui lòng điền rõ lý do vào ô Ghi chú!`, 'danger', 5500);
        hasValidationError = true;
        break;
      }
    }

    const formatNgayMoTa = (arrDates) => arrDates.map(d => {
      let dh = dateHeadersGlobal.find(x => x.date === d);
      let thuStr = dh && dh.thu ? dh.thu.replace('Thứ ', 'T').replace('Chủ nhật', 'CN').replace('Chủ Nhật', 'CN') + ' ' : '';
      return `${thuStr}(${d.substring(0, 5)})`;
    }).join(", ");

    const touchedWeekDates = layCacNgayTrongTuanBiThayDoi([...addedDates, ...removedDates]);
    const touchedSet = new Set(touchedWeekDates);
    const finalDatesForReplace = sheetRead.dates
      .filter(d => touchedSet.has(d) && !removedDates.includes(d))
      .concat(addedDates);

    const diaBanTuyen = r.quanDeli ? `${r.quanDeli} (P.${r.phuongDeli || '-'})` : (r.quanPick || '—');

    danhSachGui.push({
      id: r.id,
      ten: r.name,
      ca: r.ca || '—',
      diaBan: diaBanTuyen,
      tuanLamViec: weekName,
      addedDates,
      removedDates,
      finalDates: [...new Set(finalDatesForReplace)],
      dates: addedDates,
      chiTietNgayOff: addedDates.length > 0
        ? `${newDraft.loaiOff} (${addedDates.map(d => d.substring(0, 5)).join(', ')})`
        : `Xóa OFF (${removedDates.map(d => d.substring(0, 5)).join(', ')})`,
      tongNgayOff: addedDates.length,
      weekDates: touchedWeekDates,
      loaiOff: newDraft.loaiOff,
      ghiChu: newDraft.note || ''
    });

    let dongMoTaHtml = '';
    if (addedDates.length > 0) dongMoTaHtml += `<div style="font-size: 12px;" class="text-danger fw-bold">➕ Đăng ký mới: ${formatNgayMoTa(addedDates)} — Loại: ${newDraft.loaiOff}</div>`;
    if (removedDates.length > 0) dongMoTaHtml += `<div style="font-size: 12px;" class="text-secondary">❌ Gỡ ngày OFF cũ: <b>${formatNgayMoTa(removedDates)}</b></div>`;

    html += `<li class="list-group-item d-flex justify-content-between align-items-center py-2 px-2">
               <div>
                 <span class="fw-bold text-dark">${r.id} - ${r.name}</span>
                 <span class="badge ${r.ca.includes('1') ? 'bg-primary' : 'bg-warning text-dark'} ms-1" style="font-size:10px;">${r.ca}</span>
                 <div class="mt-1">${dongMoTaHtml}</div>
                 ${newDraft.note ? `<div class="small text-muted fst-italic">Ghi chú: ${newDraft.note}</div>` : ''}
               </div>
               <span class="badge bg-primary rounded-pill">${addedDates.length} ngày mới</span>
             </li>`;
  }
  html += '</ul>';

  if (hasValidationError) return;
  if (danhSachGui.length === 0) {
    kv2Notify("⚠️ Chưa có lượt đăng ký OFF mới nào trong phiên này để đồng bộ!", 'warning');
    return;
  }

  const promptEl = document.getElementById('modalPromptTextNewOff');
  if (promptEl) promptEl.innerText = `📋 Xác nhận đồng bộ ${danhSachGui.length} Rider mới thay đổi:`;
  const listEl = document.getElementById('modalRiderListNewOff');
  if (listEl) listEl.innerHTML = html;

  const radReplace = document.getElementById('radThayThe');
  const radNew = document.getElementById('radLuuMoi');
  if (coXoaNgayCu && radReplace) radReplace.checked = true;
  else if (radNew) radNew.checked = true;

  cachedPayloadNewOff = {
    ridersData: danhSachGui,
    userRole: window.currentUser?.role || 'FTE',
    nguoiGan: layTenNguoiThaoTac(),
    tuanLamViec: weekName,
    backupMatches: window.sessionBackupMatches || []
  };

  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalConfirmNewOff')).show();
}

async function thucHienLuuDongBoNewOff() {
  if (typeof window.kiemTraQuyenSua === 'function' && !window.kiemTraQuyenSua('lichOff')) return;
  if (!cachedPayloadNewOff) return;

  const isReplace = document.getElementById('radThayThe')?.checked || false;
  cachedPayloadNewOff.mode = isReplace ? 'REPLACE' : 'NEW';
  cachedPayloadNewOff.nguoiGan = layTenNguoiThaoTac();

  cachedPayloadNewOff.ridersData.forEach(item => {
    if (isReplace) {
      item.dates = item.finalDates;
      item.chiTietNgayOff = item.finalDates.length > 0
        ? `${item.loaiOff} (${item.finalDates.map(d => d.substring(0, 5)).join(', ')})`
        : `Xóa lịch OFF tuần`;
      item.tongNgayOff = item.finalDates.length;
    } else {
      item.dates = item.addedDates;
      item.chiTietNgayOff = `${item.loaiOff} (${item.addedDates.map(d => d.substring(0, 5)).join(', ')})`;
      item.tongNgayOff = item.addedDates.length;
    }
  });

  const btnConfirm = document.getElementById("btnConfirmActionNewOff");
  btnConfirm.disabled = true;
  btnConfirm.innerHTML = "⏳ Đang đồng bộ 2 Sheet...";

  try {
    const res = await fetch(`${API_BASE}/dong-bo-hang-loat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cachedPayloadNewOff)
    });
    const data = await res.json();

    if (res.ok && data.success) {
      kv2Notify("✅ " + data.message, 'success', 4800);
      bootstrap.Modal.getInstance(document.getElementById('modalConfirmNewOff')).hide();
      bootstrap.Modal.getInstance(document.getElementById('modalDangKyAllRider')).hide();
      newOffSyncSession = {};
      expandedExtraDaysMap = {};
      luuNgamHaiPhienOff();
      lamMoiDuLieu();
    } else {
      kv2Notify("❌ Lỗi: " + (data.error || data.message), 'danger');
    }
  } catch (e) {
    kv2Notify("❌ Lỗi hệ thống: " + e.message, 'danger');
  } finally {
    btnConfirm.disabled = false;
    btnConfirm.innerHTML = "✅ Xác nhận & Lưu ngay";
  }
}





// ================= THẺ TỔNG HỢP RIDER OFF ĐỘT XUẤT (KẾT HỢP LỊCH LÀM + PERFORMANCE) =================
window.danhSachOffDotXuatCache = [];

window.taiVaCapNhatTheOffDotXuat = async function() {
  const badgeEl = document.getElementById('badgeCountOffDotXuat');
  try {
    const res = await fetch(`${API_BASE}/rider-detail-stats?_t=${Date.now()}`);
    const data = await res.json();
    if (!data || !data.success) return;

    window.riderDetailStatsMap = data.byRiderId || {};
    const listDx = [];
    Object.values(window.riderDetailStatsMap).forEach(st => {
      if (st.suddenOffList && st.suddenOffList.length > 0) {
        listDx.push(st);
      }
    });
    listDx.sort((a, b) => b.suddenOffCount - a.suddenOffCount);
    window.danhSachOffDotXuatCache = listDx;

    const totalDaysDx = listDx.reduce((s, i) => s + i.suddenOffCount, 0);
    if (badgeEl) {
      badgeEl.innerText = `${listDx.length} RD (${totalDaysDx} ngày)`;
    }
  } catch (e) {}
};

window.moModalDanhSachOffDotXuat = async function() {
  if (!window.danhSachOffDotXuatCache || window.danhSachOffDotXuatCache.length === 0) {
    await window.taiVaCapNhatTheOffDotXuat();
  }
  const list = window.danhSachOffDotXuatCache || [];
  const tbody = document.getElementById('tbodyDanhSachOffDotXuat');
  const title = document.getElementById('titleModalOffDotXuat');
  if (title) title.innerText = `DANH SÁCH RIDER OFF ĐỘT XUẤT TRONG THÁNG (${list.length} Rider)`;

  if (tbody) {
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-muted">Không có Rider nào OFF đột xuất trong tháng này.</td></tr>';
    } else {
      tbody.innerHTML = list.map((r, idx) => {
        const chiTietNgay = r.suddenOffList.map(d =>
          `<span class="badge bg-danger-subtle text-danger border border-danger-subtle me-1 mb-1">${d.dateStr} (${d.reason})</span>`
        ).join('');
        return `
          <tr>
            <td class="text-muted small">${idx + 1}</td>
            <td class="font-monospace fw-bold text-primary">${r.id}</td>
            <td class="text-start fw-bold text-dark">${r.name}</td>
            <td><span class="badge ${String(r.ca).includes('2') ? 'badge-cot2' : 'badge-cot1'}">${r.ca || '—'}</span></td>
            <td class="fw-bold text-danger fs-6">${r.suddenOffCount}</td>
            <td class="text-start">${chiTietNgay}</td>
          </tr>`;
      }).join('');
    }
  }
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalDanhSachOffDotXuat')).show();
};

// =======================================================================
// ======= PREVIEW LỊCH OFF TUẦN SAU (STICKY HEADER + LỌC NHÓM + DUYỆT TỔNG)
// =======================================================================

window.previewNextWeekPendingCache = [];
window.previewNextWeekFilterOnlyPending = false;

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
                  <i class="bi bi-calendar2-range-fill text-info me-2"></i><span class="d-none d-md-inline">PREVIEW LỊCH OFF TUẦN SAU — GOM THEO NHÓM (CỘT X)</span><span class="d-md-none">Preview OFF Tuần Sau</span>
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
                <span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải dữ liệu Preview tuần sau...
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
    const isOverDuyet = document.getElementById('modalDuyetOff')?.classList.contains('show');
    bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: isOverDuyet ? false : true }).show();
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
      window.taiLogDangKyFullTuan(true)
    ];
    if ((!ridersData || ridersData.length === 0 || isRefreshOnly) && typeof loadRiderData === 'function') {
      tasks.push(loadRiderData(true));
    }

    const [offData] = await Promise.all(tasks);
    if (mySeq !== window._previewLoadSeq) return; // Tránh response cũ ghi đè response mới hơn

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

  // Gom toàn bộ ngày OFF đang chờ duyệt trong tháng previewTargetMonth (theo từng Rider)
  const pendingMonthDatesByRider = {};
  (window.previewNextWeekPendingCache || []).forEach(req => {
    const rId = String(req.riderId || '').trim();
    const isFullReq = String(req.ngayNghi || '').toUpperCase().startsWith('FULL') ||
                      String(req.lyDo || '').toUpperCase().includes('[LÀM FULL]');
    if (!rId || isFullReq) return;
    const dList = parseDDMMListFromRequestStr(req.ngayNghi);
    dList.forEach(ddmm => {
      if (parseMonthDayFromDateStr(ddmm).month === previewTargetMonth) {
        if (!pendingMonthDatesByRider[rId]) pendingMonthDatesByRider[rId] = new Set();
        pendingMonthDatesByRider[rId].add(ddmm);
      }
    });
  });

  // Hàm đếm tổng ngày OFF của 1 Rider trong tháng previewTargetMonth (từ TỔNG QUAN RD + đơn chờ duyệt)
  const tinhOffTrongThangRider = (rd) => {
    const sheetOffDates = [];
    const sheetOffSet = new Set();
    let suddenCnt = 0;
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
        const isDx = val.toLowerCase().includes('đột xuất') || val.toLowerCase().includes('(đx)');
        if (isDx) suddenCnt++;
        sheetOffDates.push({ ddmm, label: val, isDx });
      }
    });

    const pendSet = pendingMonthDatesByRider[String(rd.id).trim()] || new Set();
    const pendingNewDates = [...pendSet].filter(d => !sheetOffSet.has(d)).sort();
    return {
      sheetCount: sheetOffDates.length,
      pendingCount: pendingNewDates.length,
      totalProjected: sheetOffDates.length + pendingNewDates.length,
      suddenCnt,
      sheetOffDates,
      pendingNewDates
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
          const cleanDetFte = window.chuanHoaTenFteChiTenClient(det.nguoiDien || '');
          const isOffPhep = String(det.loai || '').toUpperCase().includes('PHÉP') || String(det.loai || '').toUpperCase().includes('PHEP');
          const isDxCell = String(sheetVal || '').toLowerCase().includes('đột xuất') || String(sheetVal || '').toLowerCase().includes('(đx)');
          const tk = `pv_${++tipSeq}`;
          window._previewTooltipDataMap[tk] = {
            title: isOffPhep
              ? `📅 ${wd.ddmm} • OFF PHÉP đã duyệt`
              : `📅 ${wd.ddmm} • Đã điền trên Sheet`,
            titleColor: isOffPhep ? '#4ade80' : '#fbbf24',
            loai: isOffPhep ? 'OFF PHÉP (Đã duyệt)' : (sheetVal || det.loai || 'OFF'),
            loaiColor: isOffPhep ? '#fde047' : '#fda4af',
            lyDo: det.lyDo || 'Không có lí do',
            extra: cleanDetFte ? `👤 ${cleanDetFte}${det.thoiGian ? ' • ' + det.thoiGian : ''}` : ''
          };
          const shortOffLbl = String(sheetVal || 'OFF').toUpperCase().includes('PICK')
            ? 'PICK'
            : (String(sheetVal || 'OFF').toUpperCase().includes('DELI') ? 'DELI' : (isOffPhep ? 'PHÉP' : (isDxCell ? 'ĐX' : 'OFF')));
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
            <span class="pv-day-pill ${isOffPhep ? 'bg-primary text-white' : 'bg-danger text-white'}">${shortOffLbl}</span>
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

      const mStat = entry.monthStat || { sheetCount: 0, pendingCount: 0, totalProjected: 0, suddenCnt: 0, sheetOffDates: [], pendingNewDates: [] };
      const mTotal = mStat.totalProjected;
      const mBadgeCls = mTotal >= 4
        ? 'bg-danger text-white'
        : (mTotal >= 3 ? 'bg-warning text-dark' : (mTotal > 0 ? 'bg-primary-subtle text-primary border border-primary-subtle' : 'bg-light text-muted border'));
      const tkMonth = `pvm_${++tipSeq}`;
      const listSheetStr = mStat.sheetOffDates.length > 0
        ? mStat.sheetOffDates.map(x => `${x.ddmm} (${x.label})`).join(', ')
        : 'Chưa có ngày OFF trên Sheet';
      const listPendStr = mStat.pendingNewDates.length > 0
        ? `Chờ duyệt thêm: ${mStat.pendingNewDates.join(', ')}`
        : '';
      window._previewTooltipDataMap[tkMonth] = {
        title: `📊 Tổng OFF Tháng ${previewTargetMonth} — ${rd.name}`,
        titleColor: '#38bdf8',
        loai: `Đã duyệt: ${mStat.sheetCount} ngày${mStat.suddenCnt > 0 ? ` (${mStat.suddenCnt} ĐX)` : ''}${mStat.pendingCount > 0 ? ` • Chờ: +${mStat.pendingCount} ngày` : ''}`,
        loaiColor: mTotal >= 4 ? '#fda4af' : '#fde047',
        lyDo: listSheetStr,
        extra: listPendStr
      };
      const monthCountCellHtml = `
        <td class="p-1" style="cursor:pointer; width:56px;"
            onmouseenter="window.hienTooltipPreviewTheoKey(event, '${tkMonth}')"
            onmousemove="window.diChuyenTooltipOffO(event)"
            onmouseleave="window.anTooltipOffO()">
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
                <span class="badge ${mBadgeCls} font-monospace" style="font-size:10.5px; cursor:pointer;" onclick="window.moChiTietOPreviewMobile('${tkMonth}')">${previewMonthLabel}: ${mStat.sheetCount}</span>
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
                  <button type="button" class="badge ${mBadgeCls} font-monospace border-0 flex-shrink-0" style="font-size:10.5px; padding:4px 7px; cursor:pointer;" onclick="window.moChiTietOPreviewMobile('${tkMonth}')">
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
  const isOverPreview = document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show');
  bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: isOverPreview ? false : true }).show();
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
        <div class="kv2-banner-text small text-dark text-truncate"></div>
        <button type="button" class="btn btn-danger btn-sm fw-bold px-3 flex-shrink-0" onclick="moBangDuyetOff()">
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
      const url = `${API_BASE}/xin-off/list?${forceFresh ? 'force=1&' : ''}_t=${Date.now()}`;
      const res = await fetch(url, { cache: 'no-store' });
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

    // 2. Cập nhật badge nút "Preview Tuần Sau"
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

// Ưu tiên gọi đọc đơn duyệt OFF ngay lập tức khi vừa mở trang và tự kiểm tra định kỳ 45-57 giây (có jitter tránh gọi đồng loạt)
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => { window.dongBoThongBaoDonChoDuyet(); }, 150 + Math.floor(Math.random() * 500));
  const pollDelayMs = 45000 + Math.floor(Math.random() * 12000);
  setInterval(() => { window.dongBoThongBaoDonChoDuyet(); }, pollDelayMs);
});



let _lastFetchNextWeekBadgeMs = 0;
window.capNhatBadgePreviewTuanSau = async function(preloadedList = null) {
  const badge = document.getElementById('badgePendingNextWeek');
  if (!badge) return;
  try {
    let list = preloadedList;
    if (!Array.isArray(list)) {
      if (Date.now() - _lastFetchNextWeekBadgeMs < 15000) return;
      _lastFetchNextWeekBadgeMs = Date.now();
      const res = await fetch(`${API_BASE}/xin-off/list?_t=${Date.now()}`, { cache: 'no-store' });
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

    badge.innerText = cnt;
    badge.style.display = cnt > 0 ? 'inline-block' : 'none';
  } catch (e) {}
};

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
  bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: false }).show();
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

  const ngayXem = document.getElementById('selectNgayTongQuanOff')?.value || layNgayHomNayVNDDMM().ddmm;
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
  const ngayXem = document.getElementById('selectNgayTongQuanOff')?.value || layNgayHomNayVNDDMM().ddmm;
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
      mkChip('WH', `WH (${whCnt})`, 'chip-amber')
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

  bodyEl.innerHTML = visible.map((ord, idx) => {
    const isHv = String(ord.isHv || '').toLowerCase() === 'yes';
    const loai = String(ord.loaiHang || 'MP').toUpperCase();
    return `
      <div class="p-2 mb-2 rounded-3 bg-white border ${isHv ? 'border-danger border-2 shadow-sm' : 'border-secondary-subtle'} kv2-no-copy-order" style="${isHv ? 'background:#fff5f5 !important;' : ''}">
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-1">
          <div class="d-flex align-items-center flex-wrap gap-1">
            <span class="badge bg-light text-secondary border font-monospace" style="font-size:10px;">#${idx + 1}</span>
            <span class="fw-bold font-monospace ${isHv ? 'text-danger' : 'text-dark'}" style="font-size:13.5px; letter-spacing:0.3px; word-break:break-all;">${escapeHtmlOffTip(ord.shipmentId || '—')}</span>
          </div>
          <div class="d-flex align-items-center gap-1">
            ${isHv ? '<span class="badge bg-danger" style="font-size:10px;">🚨 HV CẦN QUÉT</span>' : ''}
            <span class="badge ${loai === 'WH' ? 'bg-warning text-dark' : 'bg-info-subtle text-primary border border-info-subtle'}" style="font-size:9.5px;">${escapeHtmlOffTip(loai)}</span>
          </div>
        </div>
        <div class="small text-muted mt-1 d-flex flex-wrap gap-2" style="font-size:11px;">
          ${ord.zoneId ? `<span class="font-monospace text-primary fw-semibold"><i class="bi bi-diagram-3-fill me-1"></i>${escapeHtmlOffTip(ord.zoneId)}</span>` : ''}
          ${(ord.phuong || ord.quan) ? `<span><i class="bi bi-geo-alt me-1"></i>${escapeHtmlOffTip([ord.phuong, ord.quan].filter(Boolean).join(' • '))}</span>` : ''}
          ${ord.receivedTime ? `<span><i class="bi bi-clock me-1"></i>${escapeHtmlOffTip(ord.receivedTime)}</span>` : ''}
        </div>
      </div>`;
  }).join('');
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
      const hhRes = await fetch(`${API_BASE}/hang-hoa-data?_t=${Date.now()}`, { credentials: 'same-origin' });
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
        const rdGocLabel = (rt.tenGoc && rt.tenGoc !== 'TUYẾN TỔNG')
          ? `${rt.tenGoc}${rt.idGoc && rt.idGoc !== 'TUYẾN TỔNG' ? ' (' + rt.idGoc + ')' : ''}`
          : (info.rdGoc ? `${info.rdGoc.name} (${info.rdGoc.id})` : 'TUYẾN PHƯỜNG');
        const tonTuyen = rt.loai === 'DELI'
          ? demDonTonTheoZoneVaPhuong(info.zones, [{ quan: info.quan, phuongTokens: tachTokenPhuongSafe(info.phuong) }])
          : null;

        const safeZoneArg = String((info.zones || []).join(',')).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        return `
          <div class="p-2 rounded bg-white border border-success-subtle ${idx > 0 ? 'mt-2' : ''} shadow-sm">
            <div class="d-flex justify-content-between align-items-center mb-1 gap-1">
              <div class="fw-bold text-dark" style="font-size:12px;">${loaiBadge}${escapeHtmlOffTip(rdGocLabel)}</div>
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

// =======================================================================
// ======= MODAL RIDER BỔ SUNG THÊM THÔNG TIN CHO ĐƠN XIN NGHỈ ===========
// =======================================================================

window._riderSupplementTarget = null;

function damBaoModalRiderBoSungThongTinOff() {
  let modalEl = document.getElementById('modalRiderBoSungThongTinOff');
  if (!modalEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalRiderBoSungThongTinOff" tabindex="-1" aria-hidden="true" style="z-index: 1082;">
        <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
            <div class="modal-header bg-warning text-dark py-2 px-3">
              <h6 class="modal-title fw-bold mb-0">
                <i class="bi bi-pencil-square me-1"></i>BỔ SUNG THÔNG TIN ĐƠN XIN NGHỈ
              </h6>
              <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3">
              <div id="boxRiderBoSungInfoDon" class="p-2 rounded bg-light border mb-2 small"></div>
              <div id="boxRiderBoSungYeuCauFte" class="alert alert-warning border-warning py-2 px-2 small mb-3"></div>

              <!-- MỤC CHỌN ĐỔI NGÀY OFF MỚI (TỰ BẬT NỔI BẬT KHI ĐIỀU PHỐI YÊU CẦU ĐỔI NGÀY OFF) -->
              <div id="boxRiderChonDoiNgayBoSung" class="d-none rounded-3 p-2 px-3 mb-3 border border-2 border-primary bg-primary-subtle">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <span class="fw-bold text-primary small"><i class="bi bi-calendar-event-fill me-1"></i>CHỌN ĐỔI NGÀY OFF MỚI</span>
                  <div class="btn-group btn-group-sm" role="group">
                    <input type="radio" class="btn-check" name="radBoSungKieuNgay" id="radBoSung1Ngay" checked onchange="window.toggleKieuDoiNgayBoSungRider()">
                    <label class="btn btn-outline-primary py-0 px-2 fw-bold" for="radBoSung1Ngay" style="font-size:11px;">1 ngày</label>
                    <input type="radio" class="btn-check" name="radBoSungKieuNgay" id="radBoSungNhieuNgay" onchange="window.toggleKieuDoiNgayBoSungRider()">
                    <label class="btn btn-outline-primary py-0 px-2 fw-bold" for="radBoSungNhieuNgay" style="font-size:11px;">Nhiều ngày</label>
                  </div>
                </div>
                <div id="wrapBoSung1Ngay">
                  <input type="date" id="inpBoSungNgayMoi1" class="form-control form-control-sm fw-bold border-primary" onchange="window.capNhatPreviewDoiNgayBoSungRider()">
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
                <div id="previewBoSungDoiNgay" class="small fw-bold text-primary mt-2 d-none"></div>
              </div>
              <div id="wrapNutMoDoiNgayBoSungTuyChon" class="mb-2 d-none">
                <button type="button" class="btn btn-xs btn-outline-primary fw-bold py-1 px-2" style="font-size:11px;" onclick="document.getElementById('boxRiderChonDoiNgayBoSung').classList.remove('d-none'); document.getElementById('wrapNutMoDoiNgayBoSungTuyChon').classList.add('d-none');">
                  <i class="bi bi-calendar2-week me-1"></i>Muốn đổi sang ngày OFF khác? Bấm để chọn ngày mới
                </button>
              </div>

              <div class="mb-2">
                <label class="form-label small fw-bold text-dark mb-1">
                  <i class="bi bi-chat-left-text-fill text-primary me-1"></i>Nội dung thông tin bổ sung:
                </label>
                <textarea id="txtRiderNoiDungBoSung" class="form-control form-control-sm border-primary" rows="3" placeholder="Nhập thêm thông tin, giải trình rõ lý do theo yêu cầu của Điều phối..."></textarea>
              </div>

              <div class="mb-2">
                <label class="form-label small fw-bold text-dark mb-1" id="lblRiderAnhBoSung">
                  <i class="bi bi-camera-fill text-danger me-1"></i>Tải lên ảnh minh chứng bổ sung (nếu có / theo yêu cầu):
                </label>
                <input type="file" id="fileRiderAnhBoSung" class="form-control form-control-sm border-warning" accept="image/*" onchange="window.previewAnhRiderBoSung(this)">
                <div id="wrapPreviewAnhRiderBoSung" class="mt-2 d-none text-center">
                  <img id="imgPreviewAnhRiderBoSung" src="" alt="Preview ảnh bổ sung" class="img-thumbnail" style="max-height: 150px; object-fit: contain;">
                </div>
                <div id="wrapAnhCuRiderBoSung" class="mt-1 d-none small text-muted"></div>
              </div>
            </div>
            <div class="modal-footer bg-light py-2 px-3 d-flex justify-content-between align-items-center">
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-3" data-bs-dismiss="modal">Đóng</button>
              <button type="button" class="btn btn-sm btn-primary fw-bold px-4" id="btnRiderGuiBoSungOff" onclick="window.guiThongTinBoSungRider()">
                <i class="bi bi-send-fill me-1"></i>Gửi bổ sung thông tin
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    modalEl = document.getElementById('modalRiderBoSungThongTinOff');
  }
  return modalEl;
}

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

window.moBoSungThongTinDonOff = function(rowIndex) {
  const item = window._riderMyReqByRow && window._riderMyReqByRow[Number(rowIndex)];
  if (!item) return alert('Không tìm thấy dữ liệu đơn cần bổ sung!');

  const modalEl = damBaoModalRiderBoSungThongTinOff();
  window._riderSupplementTarget = item;

  const ngayHienThi = dinhDangChuoiNgayNghiKemThu(item.ngayNghi, item.timestamp);
  const fteClean = window.chuanHoaTenFteChiTenClient(item.nguoiDuyet || '');
  const infoBox = document.getElementById('boxRiderBoSungInfoDon');
  if (infoBox) {
    infoBox.innerHTML = `
      <div><b>Ngày xin nghỉ:</b> <span class="text-danger fw-bold">${escapeHtmlOffTip(ngayHienThi)}</span> <span class="badge bg-primary ms-1">${escapeHtmlOffTip(item.tongNgay || '')}</span></div>
      <div class="mt-1"><b>Lý do đã gửi:</b> <span class="text-dark">${escapeHtmlOffTip(item.lyDo || '—')}</span></div>`;
  }

  const reqBox = document.getElementById('boxRiderBoSungYeuCauFte');
  const reqText = String(item.yeuCauBoSung || '').trim();
  const needPhotoHint = /(ảnh|hình|minh chứng|chụp)/i.test(reqText);
  const needChangeDateHint = /(\[YÊU CẦU ĐỔI NGÀY OFF\]|đổi ngày off|đổi sang ngày|chọn ngày khác|ngày gợi ý)/i.test(reqText);
  if (reqBox) {
    reqBox.innerHTML = `
      <div class="fw-bold text-dark mb-1"><i class="bi bi-megaphone-fill text-warning me-1"></i>Yêu cầu bổ sung${fteClean ? ` từ <u>${escapeHtmlOffTip(fteClean)}</u>` : ''}:</div>
      <div class="text-dark">${escapeHtmlOffTip(reqText || 'Điều phối yêu cầu bạn bổ sung thêm thông tin / ảnh minh chứng cho đơn này.')}</div>`;
  }

  // Reset & hiện/ẩn khung chọn đổi ngày OFF mới
  const boxDoiNgay = document.getElementById('boxRiderChonDoiNgayBoSung');
  const wrapNutDoiNgay = document.getElementById('wrapNutMoDoiNgayBoSungTuyChon');
  if (document.getElementById('radBoSung1Ngay')) document.getElementById('radBoSung1Ngay').checked = true;
  ['inpBoSungNgayMoi1', 'inpBoSungTuNgay', 'inpBoSungDenNgay'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const pvDate = document.getElementById('previewBoSungDoiNgay');
  if (pvDate) { pvDate.classList.add('d-none'); pvDate.innerHTML = ''; }
  window.toggleKieuDoiNgayBoSungRider();
  if (boxDoiNgay) boxDoiNgay.classList.toggle('d-none', !needChangeDateHint);
  if (wrapNutDoiNgay) wrapNutDoiNgay.classList.toggle('d-none', needChangeDateHint);
  window._riderBoSungNeedChangeDate = needChangeDateHint;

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

  bootstrap.Modal.getOrCreateInstance(modalEl).show();
  setTimeout(() => ta?.focus(), 200);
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
  if (!pv) return;
  const info = layNgayDoiMoiTuFormBoSungRider();
  if (info.error) {
    pv.classList.remove('d-none');
    pv.innerHTML = `<span class="text-danger">⚠️ ${escapeHtmlOffTip(info.error)}</span>`;
    return;
  }
  if (!info.newNgayNghi) {
    pv.classList.add('d-none');
    pv.innerHTML = '';
    return;
  }
  const oldNgay = window._riderSupplementTarget?.ngayNghi || '';
  pv.classList.remove('d-none');
  pv.innerHTML = `✅ Sẽ cập nhật ngày xin nghỉ: <span class="text-decoration-line-through text-danger">${escapeHtmlOffTip(oldNgay)}</span> ➔ <span class="badge bg-success">${escapeHtmlOffTip(info.newNgayNghi)} (${escapeHtmlOffTip(info.newTongNgay)})</span>`;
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
      bootstrap.Modal.getInstance(document.getElementById('modalRiderBoSungThongTinOff'))?.hide();
      window._riderSupplementTarget = null;
      let user = window.currentUser;
      if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
      if (user?.id && typeof loadLichSuCuaRider === 'function') loadLichSuCuaRider(user.id);
    } else {
      kv2Notify('❌ Lỗi: ' + (data.message || 'Không thể gửi thông tin bổ sung!'), 'danger');
    }
  } catch (e) {
    kv2Notify('❌ Lỗi kết nối máy chủ!', 'danger');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-send-fill me-1"></i>Gửi bổ sung thông tin'; }
  }
};
