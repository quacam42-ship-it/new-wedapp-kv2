// ================= MODULE MA TRẬN LỊCH THÁNG & ĐIỀN OFF MỚI (STAFF LAZY-LOAD) =================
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

// --- Popup 2 the COT & He thong Dien OFF moi 2 phien ---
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
