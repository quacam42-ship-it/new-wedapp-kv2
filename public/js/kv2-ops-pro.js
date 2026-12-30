/* =========================================================================
 * KV2 OPS PRO SUITE (STAFF / FTE / ADMIN ONLY — LAZY LOADED)
 * 1) Hàng đợi "Việc Đỏ Trong Ca" (Live Ops Action Queue) theo Quận FTE
 * 2) Bàn Giao Ca Tự Động COT1 -> COT2 (Shift Handover Log)
 * 3) KPI Chấm Điểm & Nhật Ký Xử Lý Từng FTE Theo Quận (Ops Scorecard)
 * 4) Radar Cảnh Báo Sớm Rider Rủi Ro Nghỉ Ngang / Tụt Hiệu Suất
 * 5) Quản Lý Gói Cài App Android (.APK / TWA Asset Links) cho Super Admin
 * ========================================================================= */
(function () {
  const API = window.API_BASE || '/api';

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, type = 'info', ms = 3200) {
    if (typeof window.kv2Toast === 'function') window.kv2Toast(msg, type, ms);
    else if (typeof window.showToast === 'function') window.showToast(msg, type);
    else alert(msg);
  }

  function showModalEl(el) {
    if (!el) return;
    if (typeof window.kv2ShowStackedModal === 'function') window.kv2ShowStackedModal(el);
    else bootstrap.Modal.getOrCreateInstance(el).show();
  }

  function getActiveDistrictsQuery() {
    try {
      if (window.kv2FteDistrictScope && typeof window.kv2FteDistrictScope.isScopeActive === 'function' && window.kv2FteDistrictScope.isScopeActive()) {
        const list = window.kv2FteDistrictScope.getAssignedDistricts();
        if (Array.isArray(list) && list.length > 0) return list.join(',');
      }
    } catch (e) {}
    return '';
  }

  function getActiveScopeLabel() {
    const q = getActiveDistrictsQuery();
    return q ? q.replace(/Quận /g, 'Q.') : 'Toàn KV2';
  }

  function isSuperAdminUser() {
    const u = window.currentUser;
    return Boolean(u && String(u.role || '').toUpperCase() === 'SUPER_ADMIN');
  }

  // ==================== 1. HÀNG ĐỢI "VIỆC ĐỎ TRONG CA" (LIVE OPS ACTION QUEUE) ====================
  let _lastActionQueueData = null;
  let _lastActionQueueError = '';
  let _actionQueueFilter = 'ALL';
  let _actionQueueCaFilter = 'ALL'; // 'ALL' | 'COT 1' | 'COT 2'
  let _actionQueueRenderLimit = 25;

  function renderActionQueueStrip(data) {
    const host = document.getElementById('kv2OpsActionQueueHost');
    if (!host) return;
    const u = window.currentUser;
    if (!u || String(u.role || '').toUpperCase() === 'RIDER') {
      host.classList.add('d-none');
      host.innerHTML = '';
      return;
    }
    const c = data?.counts || { total: 0, bkWrongRoute: 0, ngoaiKho: 0, ngoaiKhoSpx: 0, treCot1: 0, treCot2: 0, otherIssue: 0, ghqd: 0, offPending: 0, highTonNoBk: 0 };
    const scopeLbl = getActiveScopeLabel();
    const sbBadge = document.getElementById('badgeOpsActionQueueSb');
    if (sbBadge) {
      sbBadge.innerText = String(c.total || 0);
      sbBadge.classList.toggle('d-none', !(c.total > 0));
    }

    const hasCritical = (c.bkWrongRoute > 0 || c.highTonNoBk > 0 || c.ghqd > 0 || c.ngoaiKho > 0);
    host.classList.remove('d-none');
    host.innerHTML = `
      <div class="mx-2 mx-md-3 mb-2 rounded-3 border shadow-sm overflow-hidden" style="background:${hasCritical ? 'linear-gradient(90deg,#fef2f2,#fff7ed)' : '#f0fdf4'}; border-color:${hasCritical ? '#fca5a5' : '#86efac'} !important;">
        <div class="px-2 px-md-3 py-1 d-flex flex-wrap flex-lg-nowrap align-items-center justify-content-between gap-2" style="font-size:11.5px; min-height:34px;">
          <div class="d-flex align-items-center flex-nowrap gap-1 overflow-auto flex-grow-1" style="min-width:0; scrollbar-width:none; -ms-overflow-style:none;">
            <span class="badge ${hasCritical ? 'bg-danger' : 'bg-success'} fw-bold flex-shrink-0">
              <i class="bi bi-fire me-1"></i>VIỆC ĐỎ (${c.total})
            </span>
            <span class="badge bg-white text-primary border border-primary-subtle fw-semibold flex-shrink-0">📍 ${esc(scopeLbl)}</span>
            ${c.bkWrongRoute > 0 ? `<button type="button" class="btn btn-xs btn-danger py-0 px-2 fw-bold text-nowrap flex-shrink-0" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('BK_WRONG_ROUTE')">🚨 BK sai tuyến: ${c.bkWrongRoute}</button>` : ''}
            ${c.ngoaiKhoSpx > 0 ? `<button type="button" class="btn btn-xs btn-danger py-0 px-2 fw-bold text-nowrap flex-shrink-0" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('NGOAI_KHO_SPX')">🚨 Ngoài kho SPX: ${c.ngoaiKhoSpx}</button>` : ''}
            ${c.ngoaiKhoLive > 0 ? `<button type="button" class="btn btn-xs btn-outline-danger bg-white py-0 px-2 fw-bold text-nowrap flex-shrink-0" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('NGOAI_KHO_LIVE')">🚨 Nghi ngoài kho: ${c.ngoaiKhoLive}</button>` : ''}
            ${c.treCot1 > 0 ? `<button type="button" class="btn btn-xs btn-outline-warning text-dark bg-white py-0 px-2 fw-bold text-nowrap flex-shrink-0" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('TRE_COT1')">☀️ Trễ COT1: ${c.treCot1}</button>` : ''}
            ${c.treCot2 > 0 ? `<button type="button" class="btn btn-xs btn-outline-primary bg-white py-0 px-2 fw-bold text-nowrap flex-shrink-0" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('TRE_COT2')">🌙 Trễ COT2: ${c.treCot2}</button>` : ''}
            ${c.otherIssue > 0 ? `<button type="button" class="btn btn-xs btn-outline-danger bg-white py-0 px-2 fw-bold text-nowrap flex-shrink-0" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('OTHER_ISSUE')">📋 Issue RD: ${c.otherIssue}</button>` : ''}
            ${c.ghqd > 0 ? `<button type="button" class="btn btn-xs btn-outline-warning text-dark bg-white py-0 px-2 fw-bold text-nowrap flex-shrink-0" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('GHQD_PENDING')">📦 GHQĐ: ${c.ghqd}</button>` : ''}
            ${c.highTonNoBk > 0 ? `<button type="button" class="btn btn-xs btn-outline-primary bg-white py-0 px-2 fw-bold text-nowrap flex-shrink-0" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('HIGH_TON_NO_BK')">🛡️ Thiếu BK: ${c.highTonNoBk}</button>` : ''}
            ${c.offPending > 0 ? `<button type="button" class="btn btn-xs btn-outline-secondary bg-white py-0 px-2 fw-bold text-nowrap flex-shrink-0" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('OFF_CONFLICT')">📝 OFF chờ: ${c.offPending}</button>` : ''}
            ${c.total === 0 ? `<span class="text-success fw-semibold text-nowrap">✅ Không có điểm đỏ tồn đọng trong phạm vi ${esc(scopeLbl)}!</span>` : ''}
          </div>
          <div class="d-flex align-items-center gap-1 flex-shrink-0">
            ${c.total > 0 ? `<button type="button" class="btn btn-xs btn-danger py-0 px-2 fw-bold text-nowrap" style="font-size:10.5px;" onclick="window.moModalViecDoTrongCa('ALL')"><i class="bi bi-list-task me-1"></i>Xử lý (${c.total})</button>` : ''}
            <button type="button" class="btn btn-xs btn-primary py-0 px-2 fw-bold text-nowrap" style="font-size:10.5px;" onclick="window.moModalBanGiaoCa()" title="Chốt biên bản bàn giao ca COT1 → COT2"><i class="bi bi-arrow-left-right me-1"></i>Bàn giao ca</button>
            <button type="button" class="btn btn-xs btn-outline-dark bg-white py-0 px-2 fw-semibold" style="font-size:10.5px;" onclick="window.taiHangDoiViecDoTrongCa(true)" title="Quét lại dữ liệu mới nhất"><i class="bi bi-arrow-clockwise"></i></button>
          </div>
        </div>
      </div>
    `;
  }

  window.taiHangDoiViecDoTrongCa = async function (force = false) {
    const u = window.currentUser;
    if (!u || String(u.role || '').toUpperCase() === 'RIDER') return;
    try {
      const q = getActiveDistrictsQuery();
      const qs = new URLSearchParams();
      if (q) qs.set('districts', q);
      if (force) qs.set('force', '1');
      const qsStr = qs.toString();
      const res = await fetch(`${API}/ops-pro/action-queue${qsStr ? `?${qsStr}` : ''}`, { cache: 'no-cache' });
      const data = await res.json();
      if (res.ok && data && data.success) {
        _lastActionQueueError = '';
        _lastActionQueueData = data;
        renderActionQueueStrip(data);
        const modalBody = document.getElementById('kv2ActionQueueModalList');
        if (modalBody && document.getElementById('modalKv2OpsActionQueue')?.classList.contains('show')) {
          renderActionQueueModalBody();
        }
      } else {
        _lastActionQueueError = data?.message || `HTTP ${res.status}`;
      }
    } catch (e) {
      _lastActionQueueError = e.message || 'Lỗi kết nối máy chủ';
    }
  };

  window.chayHanhDongViecDo = function (actionType) {
    try {
      const m = bootstrap.Modal.getInstance(document.getElementById('modalKv2OpsActionQueue'));
      if (m) m.hide();
    } catch (e) {}
    if (actionType === 'OPEN_DUYET_OFF') {
      if (typeof window.moBangDuyetOff === 'function') window.moBangDuyetOff('ALL');
    } else if (actionType === 'OPEN_XEP_BK') {
      if (typeof window.moXepBackupDeliHomNayNgay === 'function') window.moXepBackupDeliHomNayNgay();
    } else if (actionType === 'OPEN_GHQD') {
      if (typeof window.moModalGhqd22h === 'function') window.moModalGhqd22h();
    } else if (actionType === 'OPEN_ISSUES') {
      if (typeof window.moModalXuLyIssueRider === 'function') window.moModalXuLyIssueRider();
    } else if (actionType === 'OPEN_ANOMALIES') {
      if (typeof window.moMucPerformanceTuSidebar === 'function') window.moMucPerformanceTuSidebar('ANOMALIES');
      else {
        if (typeof window.chuyenTab === 'function') window.chuyenTab('performance');
        setTimeout(() => { if (typeof window.chonTabCanhBaoPerf === 'function') window.chonTabCanhBaoPerf('ANOMALIES'); }, 450);
      }
    } else if (actionType === 'OPEN_PERF_NGOAI_KHO') {
      if (typeof window.moMucPerformanceTuSidebar === 'function') window.moMucPerformanceTuSidebar('NGOAI_KHO');
      else {
        if (typeof window.chuyenTab === 'function') window.chuyenTab('performance');
        setTimeout(() => { if (typeof window.chonTabCanhBaoPerf === 'function') window.chonTabCanhBaoPerf('NGOAI_KHO'); }, 450);
      }
    } else if (actionType === 'OPEN_PERF_TRE_COT') {
      if (typeof window.moMucPerformanceTuSidebar === 'function') window.moMucPerformanceTuSidebar('TRE_COT');
      else {
        if (typeof window.chuyenTab === 'function') window.chuyenTab('performance');
        setTimeout(() => { if (typeof window.chonTabCanhBaoPerf === 'function') window.chonTabCanhBaoPerf('TRE_COT'); }, 450);
      }
    }
  };

  function ensureActionQueueModal() {
    let el = document.getElementById('modalKv2OpsActionQueue');
    if (el) return el;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalKv2OpsActionQueue" tabindex="-1">
        <div class="modal-dialog modal-xl modal-dialog-scrollable modal-fullscreen-md-down">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header py-2 text-white" style="background:linear-gradient(135deg,#b91c1c,#ea580c);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-fire me-2"></i>HÀNG ĐỢI VIỆC ĐỎ TRONG CA (LIVE OPS ACTION QUEUE)</h6>
                <div class="small opacity-75" id="kv2AqSubTitle" style="font-size:11.5px;">Đang gom điểm nóng theo Ca COT 1 / COT 2 &amp; Quận phụ trách...</div>
              </div>
              <div class="d-flex align-items-center gap-2 ms-auto">
                <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('viecDoCa', true)" title="Xem hướng dẫn sử dụng Hàng đợi Việc Đỏ">?</button>
                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
              </div>
            </div>
            <div class="px-3 py-2 bg-white border-bottom shadow-sm" style="position:sticky; top:0; z-index:20;">
              <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <div class="d-flex flex-wrap align-items-center gap-1" id="kv2AqCaChips"></div>
                <div class="d-flex gap-2">
                  <button type="button" class="btn btn-sm btn-primary fw-bold" onclick="window.moModalBanGiaoCa()"><i class="bi bi-arrow-left-right me-1"></i>Chốt Bàn Giao Ca</button>
                  <button type="button" class="btn btn-sm btn-outline-dark bg-white fw-bold" onclick="window.taiHangDoiViecDoTrongCa(true)"><i class="bi bi-arrow-clockwise me-1"></i>Quét lại</button>
                </div>
              </div>
              <div class="d-flex flex-wrap gap-1" id="kv2AqFilterChips"></div>
            </div>
            <div class="modal-body bg-light p-3" id="kv2ActionQueueModalBodyScroll">
              <div id="kv2ActionQueueModalList"></div>
            </div>
          </div>
        </div>
      </div>`;
    el = div.firstElementChild;
    document.body.appendChild(el);
    return el;
  }

  function filterAqItemsByCa(items, caFilter) {
    if (!caFilter || caFilter === 'ALL') return items || [];
    return (items || []).filter(it => {
      const ca = String(it.ca || '').toUpperCase();
      if (caFilter === 'COT 1') return ca.includes('1') || (!ca && it.category === 'TRE_COT1');
      if (caFilter === 'COT 2') return ca.includes('2') || (!ca && it.category === 'TRE_COT2');
      return true;
    });
  }

  function renderActionQueueModalBody() {
    const d = _lastActionQueueData || { counts: {}, items: [] };
    const sub = document.getElementById('kv2AqSubTitle');
    if (sub) sub.textContent = `Phạm vi: ${getActiveScopeLabel()} • Lọc Ca: ${_actionQueueCaFilter === 'ALL' ? 'Cả ngày (COT1 + COT2)' : _actionQueueCaFilter} • Cập nhật lúc ${d.updatedAt || 'vừa xong'}`;

    const allItems = d.items || [];
    const cntC1 = filterAqItemsByCa(allItems, 'COT 1').length;
    const cntC2 = filterAqItemsByCa(allItems, 'COT 2').length;

    const caEl = document.getElementById('kv2AqCaChips');
    if (caEl) {
      const caDefs = [
        ['ALL', `📋 Tất cả Ca (${allItems.length})`],
        ['COT 1', `☀️ Ca COT 1 (${cntC1})`],
        ['COT 2', `🌙 Ca COT 2 (${cntC2})`]
      ];
      caEl.innerHTML = `<span class="small fw-bold text-secondary me-1">Lọc theo Ca:</span>` + caDefs.map(([k, lbl]) => {
        const active = _actionQueueCaFilter === k;
        return `<button type="button" class="btn btn-sm ${active ? 'btn-dark text-white fw-bold' : 'btn-outline-secondary bg-white fw-semibold'}" style="font-size:11.5px; padding:2px 10px;" onclick="window.chonCaViecDo('${k}')">${lbl}</button>`;
      }).join('');
    }

    const itemsInCa = filterAqItemsByCa(allItems, _actionQueueCaFilter);
    const cntOf = (cat) => itemsInCa.filter(it => it.category === cat).length;

    const chipsEl = document.getElementById('kv2AqFilterChips');
    if (chipsEl) {
      const defs = [
        ['ALL', `Tất cả (${itemsInCa.length})`, 'btn-outline-dark'],
        ['NGOAI_KHO_SPX', `🚨 Ngoài kho SPX (${cntOf('NGOAI_KHO_SPX')})`, 'btn-outline-danger'],
        ['NGOAI_KHO_LIVE', `🚨 Nghi ngoài kho >13h45/>17h45 (${cntOf('NGOAI_KHO_LIVE')})`, 'btn-outline-danger'],
        ['TRE_COT1', `☀️ Trễ COT1 13h30–13h45 (${cntOf('TRE_COT1')})`, 'btn-outline-warning text-dark'],
        ['TRE_COT2', `🌙 Trễ COT2 17h30–17h45 (${cntOf('TRE_COT2')})`, 'btn-outline-primary'],
        ['OTHER_ISSUE', `📋 Issue khác (${cntOf('OTHER_ISSUE')})`, 'btn-outline-danger'],
        ['GHQD_PENDING', `📦 GHQĐ (${cntOf('GHQD_PENDING')})`, 'btn-outline-warning text-dark'],
        ['HIGH_TON_NO_BK', `🛡️ Thiếu BK (${cntOf('HIGH_TON_NO_BK')})`, 'btn-outline-primary'],
        ['OFF_CONFLICT', `📝 OFF chờ (${cntOf('OFF_CONFLICT')})`, 'btn-outline-secondary'],
        ['BK_WRONG_ROUTE', `🚨 BK sai tuyến (${cntOf('BK_WRONG_ROUTE')})`, 'btn-outline-danger']
      ];
      chipsEl.innerHTML = defs.map(([k, lbl, cls]) => {
        const active = _actionQueueFilter === k;
        return `<button type="button" class="btn btn-sm ${active ? 'btn-danger text-white fw-bold' : cls + ' bg-white fw-semibold'}" style="font-size:11px; padding:2px 9px;" onclick="window.chonLocViecDo('${k}')">${lbl}</button>`;
      }).join('');
    }

    const listEl = document.getElementById('kv2ActionQueueModalList');
    if (!listEl) return;
    if (_lastActionQueueError) {
      listEl.innerHTML = `<div class="alert alert-danger small mb-0"><i class="bi bi-exclamation-triangle-fill me-1"></i><b>Không thể tải Việc Đỏ Trong Ca:</b> ${esc(_lastActionQueueError)}</div>`;
      return;
    }
    const rows = itemsInCa.filter(it => {
      if (_actionQueueFilter === 'ALL') return true;
      if (_actionQueueFilter === 'NGOAI_KHO') return it.parentCategory === 'NGOAI_KHO' || it.category === 'NGOAI_KHO_SPX' || it.category === 'NGOAI_KHO_LIVE' || it.category === 'OTHER_ISSUE';
      return it.category === _actionQueueFilter;
    });
    if (rows.length === 0) {
      listEl.innerHTML = `<div class="bg-white rounded-3 border p-4 text-center text-success fw-bold"><i class="bi bi-check-circle-fill fs-3 d-block mb-1"></i>Tuyệt vời! Không có việc đỏ nào trong mục này (${esc(getActiveScopeLabel())}).</div>`;
      return;
    }

    const visibleRows = rows.slice(0, _actionQueueRenderLimit);
    const remaining = Math.max(0, rows.length - visibleRows.length);

    listEl.innerHTML = visibleRows.map(it => {
      const isTreCot2 = it.category === 'TRE_COT2';
      const isTreCot1 = it.category === 'TRE_COT1';
      const sevBorder = isTreCot2 ? '#2563eb' : (isTreCot1 ? '#d97706' : (it.severity === 'CRITICAL' ? '#ef4444' : (it.severity === 'HIGH' ? '#f59e0b' : '#3b82f6')));
      const sevBg = isTreCot2 ? '#eff6ff' : (isTreCot1 ? '#fffbeb' : (it.severity === 'CRITICAL' ? '#fef2f2' : '#ffffff'));
      const badgeCls = isTreCot2 ? 'bg-primary' : (isTreCot1 ? 'bg-warning text-dark' : (it.severity === 'CRITICAL' ? 'bg-danger' : (it.severity === 'HIGH' ? 'bg-warning text-dark' : 'bg-primary')));
      return `
        <div class="rounded-3 border p-2 px-3 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-2" style="background:${sevBg}; border-left:4px solid ${sevBorder} !important; content-visibility:auto; contain-intrinsic-size:82px;">
          <div style="min-width:240px; flex:1;">
            <div class="d-flex align-items-center flex-wrap gap-1 mb-1">
              <span class="badge ${badgeCls}">${esc(it.badge)}</span>
              <span class="badge bg-light text-dark border">${esc(it.district || 'KV2')}</span>
              ${it.ca ? `<span class="badge ${it.ca.includes('2') ? 'bg-primary-subtle text-primary' : 'bg-warning-subtle text-dark'} border">${esc(it.ca)}</span>` : ''}
            </div>
            <div class="fw-bold text-dark" style="font-size:13px;">${esc(it.title)}</div>
            <div class="small text-secondary">${esc(it.detail)}</div>
          </div>
          <button type="button" class="btn btn-sm ${isTreCot2 ? 'btn-primary' : 'btn-danger'} fw-bold flex-shrink-0" onclick="window.chayHanhDongViecDo('${esc(it.actionType)}')">
            ${esc(it.actionLabel || 'Xử lý ngay')} <i class="bi bi-arrow-right ms-1"></i>
          </button>
        </div>`;
    }).join('') + (remaining > 0 ? `
      <div class="text-center py-2">
        <button type="button" class="btn btn-sm btn-outline-danger bg-white fw-bold px-4 shadow-sm" onclick="window.xemThemViecDoTrongCa()">
          <i class="bi bi-chevron-double-down me-1"></i>Hiển thị thêm (${Math.min(remaining, 30)} / còn ${remaining} mục)
        </button>
      </div>` : '');
  }

  window.xemThemViecDoTrongCa = function () {
    _actionQueueRenderLimit += 30;
    renderActionQueueModalBody();
  };

  window.chonCaViecDo = function (caKey) {
    _actionQueueCaFilter = caKey || 'ALL';
    _actionQueueRenderLimit = 25;
    renderActionQueueModalBody();
  };

  window.chonLocViecDo = function (k) {
    _actionQueueFilter = k || 'ALL';
    _actionQueueRenderLimit = 25;
    renderActionQueueModalBody();
  };

  window.moModalViecDoTrongCa = async function (initialFilter = 'ALL') {
    _actionQueueFilter = initialFilter || 'ALL';
    _actionQueueRenderLimit = 25;
    const el = ensureActionQueueModal();
    showModalEl(el);
    if (typeof window.kiemTraHuongDanMucFte === 'function') {
      setTimeout(() => window.kiemTraHuongDanMucFte('viecDoCa', false), 320);
    }
    const listEl = document.getElementById('kv2ActionQueueModalList');
    if (listEl) listEl.innerHTML = '<div class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm text-danger me-1"></div>Đang quét các nguồn rủi ro theo Ca COT 1 / COT 2...</div>';
    await window.taiHangDoiViecDoTrongCa(true);
    renderActionQueueModalBody();
  };

  // ==================== 2. BÀN GIAO CA TỰ ĐỘNG COT1 -> COT2 ====================
  let _currentHandoverDraft = null;

  function ensureHandoverModal() {
    let el = document.getElementById('modalKv2ShiftHandover');
    if (el) return el;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalKv2ShiftHandover" tabindex="-1">
        <div class="modal-dialog modal-xl modal-dialog-scrollable modal-fullscreen-md-down">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header py-2 text-white" style="background:linear-gradient(135deg,#0f172a,#1d4ed8);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-arrow-left-right me-2"></i>BÀN GIAO CA TỰ ĐỘNG COT1 → COT2 (SHIFT HANDOVER LOG)</h6>
                <div class="small opacity-75" style="font-size:11.5px;">Tự chốt số liệu live theo Quận • Lưu Sheet riêng • FTE ca sau xác nhận 1 chạm</div>
              </div>
              <div class="d-flex align-items-center gap-2 ms-auto">
                <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('banGiaoCa', true)" title="Hướng dẫn Bàn Giao Ca">?</button>
                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
              </div>
            </div>
            <div class="modal-body bg-light p-3">
              <div class="row g-3">
                <div class="col-12 col-lg-5">
                  <div class="bg-white rounded-3 border p-3 shadow-sm">
                    <div class="d-flex justify-content-between align-items-center mb-2">
                      <span class="fw-bold text-primary"><i class="bi bi-pencil-square me-1"></i>Lập Biên Bản Bàn Giao Mới</span>
                      <button type="button" class="btn btn-xs btn-outline-secondary" onclick="window.taiNhapBanGiaoCa()"><i class="bi bi-arrow-clockwise"></i> Lấy số mới</button>
                    </div>
                    <div id="kv2HandoverDraftBox" class="small text-muted">Đang tổng hợp số liệu ca...</div>
                  </div>
                </div>
                <div class="col-12 col-lg-7">
                  <div class="bg-white rounded-3 border p-3 shadow-sm">
                    <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                      <span class="fw-bold text-dark"><i class="bi bi-journal-check me-1 text-success"></i>Lịch Sử Bàn Giao &amp; Xác Nhận Nhận Ca</span>
                      <div class="d-flex gap-1">
                        <a id="linkSheetBanGiaoCa" href="#" target="_blank" rel="noopener" class="btn btn-xs btn-outline-success fw-bold d-none"><i class="bi bi-table me-1"></i>Mở Sheet Log</a>
                        <button type="button" class="btn btn-xs btn-outline-primary" onclick="window.taiLichSuBanGiaoCa(true)"><i class="bi bi-arrow-clockwise"></i></button>
                      </div>
                    </div>
                    <div id="kv2HandoverHistoryBox" class="small text-muted">Đang tải lịch sử bàn giao ca...</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    el = div.firstElementChild;
    document.body.appendChild(el);
    return el;
  }

  window.taiNhapBanGiaoCa = async function () {
    const box = document.getElementById('kv2HandoverDraftBox');
    if (box) box.innerHTML = '<div class="py-3 text-center"><div class="spinner-border spinner-border-sm text-primary me-1"></div>Đang chốt số liệu live...</div>';
    try {
      const q = getActiveDistrictsQuery();
      const res = await fetch(`${API}/ops-pro/shift-handover/draft${q ? `?districts=${encodeURIComponent(q)}` : ''}`, { cache: 'no-store' });
      const data = await res.json();
      if (!data.success || !data.draft) throw new Error(data.message || 'Không tạo được bản nháp');
      const d = data.draft;
      _currentHandoverDraft = d;

      const distChips = Object.entries(d.byDistrict || {}).map(([qName, st]) =>
        `<span class="badge bg-light text-dark border me-1 mb-1"><b>${esc(qName.replace('Quận ', 'Q.'))}</b>: Tồn ${st.ton} • OFF ${st.off}${st.ghqd ? ` • GHQĐ ${st.ghqd}` : ''}${st.issue ? ` • Issue ${st.issue}` : ''}</span>`
      ).join('');

      box.innerHTML = `
        <div class="row g-2 mb-2">
          <div class="col-6">
            <label class="form-label small fw-bold mb-1">Chiều bàn giao</label>
            <select id="selHoChieu" class="form-select form-select-sm fw-bold">
              <option value="COT1 → COT2" ${d.chieuGiaoCa.includes('COT1') ? 'selected' : ''}>☀️ COT1 → 🌙 COT2</option>
              <option value="COT2 → HÔM SAU" ${d.chieuGiaoCa.includes('COT2 →') ? 'selected' : ''}>🌙 COT2 → 📅 Hôm sau</option>
              <option value="Bàn giao nóng giữa ca">⚡ Bàn giao nóng giữa ca</option>
            </select>
          </div>
          <div class="col-6">
            <label class="form-label small fw-bold mb-1">Phạm vi Quận</label>
            <input type="text" id="inpHoQuan" class="form-control form-control-sm fw-bold" value="${esc(d.phamViQuan)}">
          </div>
        </div>
        <div class="row g-1 text-center mb-2">
          <div class="col-3"><div class="p-2 rounded bg-danger-subtle border border-danger-subtle"><div class="fw-bold text-danger fs-6">${d.donTon}</div><div style="font-size:10px;">Đơn tồn</div></div></div>
          <div class="col-3"><div class="p-2 rounded bg-warning-subtle border border-warning-subtle"><div class="fw-bold text-dark fs-6">${d.ghqdTon}</div><div style="font-size:10px;">GHQĐ tồn</div></div></div>
          <div class="col-3"><div class="p-2 rounded bg-info-subtle border border-info-subtle"><div class="fw-bold text-primary fs-6">${d.issueMo}</div><div style="font-size:10px;">Issue mở</div></div></div>
          <div class="col-3"><div class="p-2 rounded bg-secondary-subtle border"><div class="fw-bold text-dark fs-6">${d.donOffCho}</div><div style="font-size:10px;">OFF chờ</div></div></div>
        </div>
        <div class="small mb-2"><b>🛡️ Backup Deli:</b> <span class="text-primary fw-semibold">${esc(d.bkSummary)}</span></div>
        <div class="mb-2">${distChips}</div>
        <div class="mb-2">
          <label class="form-label small fw-bold mb-1">Ghi chú bàn giao (tự gợi ý điểm đỏ — có thể sửa thêm)</label>
          <textarea id="txtHoGhiChu" class="form-control form-control-sm" rows="5">${esc(d.suggestedNote)}</textarea>
        </div>
        <div class="d-flex gap-2">
          <button type="button" class="btn btn-primary btn-sm fw-bold flex-fill" id="btnSaveHandover" onclick="window.luuBanGiaoCaMoi()">
            <i class="bi bi-send-check-fill me-1"></i>Lưu &amp; Gửi Bàn Giao Ca
          </button>
          <button type="button" class="btn btn-success btn-sm fw-bold" onclick="window.copyBanGiaoCaZalo()">
            <i class="bi bi-clipboard-check me-1"></i>Copy Zalo
          </button>
        </div>`;
    } catch (e) {
      if (box) box.innerHTML = `<div class="alert alert-danger py-2 small mb-0">${esc(e.message)}</div>`;
    }
  };

  window.copyBanGiaoCaZalo = function (itemObj = null) {
    const d = itemObj || _currentHandoverDraft;
    if (!d) return;
    const chieu = itemObj ? d.chieuGiaoCa : (document.getElementById('selHoChieu')?.value || d.chieuGiaoCa);
    const quan = itemObj ? d.phamViQuan : (document.getElementById('inpHoQuan')?.value || d.phamViQuan);
    const note = itemObj ? d.ghiChuGiao : (document.getElementById('txtHoGhiChu')?.value || d.suggestedNote || '');
    const txt = [
      `🤝 BIÊN BẢN BÀN GIAO CA KV2 (${chieu})`,
      `📅 ${d.ngay || ''} lúc ${d.gioTao || ''} | 📍 Phạm vi: ${quan}`,
      `👤 Người giao ca: ${d.nguoiGiao || ''}`,
      `━━━━━━━━━━━━━━━━━━`,
      `• Đơn tồn hiện tại: ${d.donTon ?? 0} đơn`,
      `• GHQĐ còn tại Hub: ${d.ghqdTon ?? 0} đơn`,
      `• Issue RD đang mở: ${d.issueMo ?? 0} case`,
      `• Đơn OFF chờ duyệt: ${d.donOffCho ?? 0} đơn`,
      `• Backup Deli: ${d.bkSummary || '—'}`,
      `📌 Ghi chú nóng:`,
      note || '(Không có ghi chú thêm)',
      d.nguoiNhan ? `✅ Đã xác nhận nhận ca: ${d.nguoiNhan} (${d.gioNhan})` : `⏳ Đang chờ FTE ca sau xác nhận nhận ca trên Web KV2.`
    ].join('\n');
    navigator.clipboard?.writeText(txt).then(() => toast('📋 Đã copy biên bản bàn giao ca để dán Zalo!', 'success')).catch(() => alert(txt));
  };

  window.luuBanGiaoCaMoi = async function () {
    if (!_currentHandoverDraft) return;
    const btn = document.getElementById('btnSaveHandover');
    if (btn) btn.disabled = true;
    try {
      const payload = {
        ..._currentHandoverDraft,
        chieuGiaoCa: document.getElementById('selHoChieu')?.value || _currentHandoverDraft.chieuGiaoCa,
        phamViQuan: document.getElementById('inpHoQuan')?.value || _currentHandoverDraft.phamViQuan,
        ghiChuGiao: document.getElementById('txtHoGhiChu')?.value || ''
      };
      const res = await fetch(`${API}/ops-pro/shift-handover/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi lưu bàn giao ca');
      toast(data.message || '✅ Đã lưu biên bản bàn giao ca!', 'success');
      await window.taiLichSuBanGiaoCa(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.taiLichSuBanGiaoCa = async function (force = false) {
    const box = document.getElementById('kv2HandoverHistoryBox');
    if (box) box.innerHTML = '<div class="py-3 text-center"><div class="spinner-border spinner-border-sm text-success me-1"></div>Đang tải lịch sử...</div>';
    try {
      const res = await fetch(`${API}/ops-pro/shift-handover/list${force ? '?force=1' : ''}`, { cache: 'no-store' });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Lỗi tải lịch sử');
      const linkEl = document.getElementById('linkSheetBanGiaoCa');
      if (linkEl && data.sheetUrl) {
        linkEl.href = data.sheetUrl;
        linkEl.classList.remove('d-none');
      }
      const items = data.items || [];
      window._kv2HandoverCache = items;
      if (items.length === 0) {
        box.innerHTML = '<div class="text-center py-4 text-muted">Chưa có biên bản bàn giao ca nào. Bấm <b>Lưu &amp; Gửi Bàn Giao Ca</b> bên trái để tạo biên bản đầu tiên!</div>';
        return;
      }
      box.innerHTML = items.slice(0, 25).map((h, idx) => {
        const isDone = h.trangThai === 'Đã nhận ca';
        const safeId = esc(h.handoverId).replace(/'/g, "\\'");
        return `
          <div class="rounded-3 border p-2 px-3 mb-2 ${isDone ? 'bg-success-subtle bg-opacity-25 border-success-subtle' : 'bg-warning-subtle bg-opacity-25 border-warning'}">
            <div class="d-flex justify-content-between align-items-start flex-wrap gap-1">
              <div>
                <span class="badge ${isDone ? 'bg-success' : 'bg-warning text-dark'} me-1">${isDone ? '✅ Đã nhận ca' : '⏳ Chờ nhận ca'}</span>
                <b class="text-dark">${esc(h.chieuGiaoCa)}</b>
                <span class="badge bg-light text-primary border ms-1">${esc(h.phamViQuan)}</span>
              </div>
              <div class="d-flex align-items-center gap-1">
                <span class="text-muted font-monospace" style="font-size:11px;">${esc(h.gioTao)} • ${esc(h.ngay)}</span>
                <button type="button" class="btn btn-xs btn-outline-success py-0 px-2" onclick="window.copyBanGiaoCaZalo(window._kv2HandoverCache[${idx}])" title="Copy Zalo"><i class="bi bi-clipboard"></i></button>
              </div>
            </div>
            <div class="small mt-1">
              <b>Giao ca:</b> ${esc(h.nguoiGiao)} •
              <span class="text-danger fw-bold">Tồn ${h.donTon}</span> •
              <span class="text-dark fw-semibold">GHQĐ ${h.ghqdTon}</span> •
              <span class="text-primary fw-semibold">Issue ${h.issueMo}</span> •
              <span>OFF chờ ${h.donOffCho}</span> •
              <span class="text-muted">${esc(h.bkSummary)}</span>
            </div>
            ${h.ghiChuGiao ? `<div class="small bg-white rounded border p-2 mt-1" style="white-space:pre-line;">${esc(h.ghiChuGiao)}</div>` : ''}
            ${isDone
              ? `<div class="small text-success fw-semibold mt-1"><i class="bi bi-person-check-fill me-1"></i>Người nhận: ${esc(h.nguoiNhan)} (${esc(h.gioNhan)})${h.ghiChuNhan ? ` — Note: ${esc(h.ghiChuNhan)}` : ''}</div>`
              : `<div class="input-group input-group-sm mt-2">
                   <input type="text" class="form-control" id="inpHoConfirm_${idx}" placeholder="Ghi chú xác nhận nhận ca (tùy chọn)...">
                   <button type="button" class="btn btn-success fw-bold" onclick="window.xacNhanNhanCa('${safeId}', ${idx})"><i class="bi bi-check2-circle me-1"></i>Xác nhận nhận ca</button>
                 </div>`
            }
          </div>`;
      }).join('');
    } catch (e) {
      if (box) box.innerHTML = `<div class="alert alert-danger py-2 small mb-0">${esc(e.message)}</div>`;
    }
  };

  window.xacNhanNhanCa = async function (handoverId, idx) {
    const note = document.getElementById(`inpHoConfirm_${idx}`)?.value || '';
    try {
      const res = await fetch(`${API}/ops-pro/shift-handover/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoverId, ghiChuNhan: note })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi xác nhận');
      toast(data.message || '✅ Đã xác nhận nhận ca!', 'success');
      await window.taiLichSuBanGiaoCa(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    }
  };

  window.moModalBanGiaoCa = async function () {
    const el = ensureHandoverModal();
    showModalEl(el);
    if (typeof window.kiemTraHuongDanMucFte === 'function') setTimeout(() => window.kiemTraHuongDanMucFte('banGiaoCa', false), 320);
    await Promise.all([window.taiNhapBanGiaoCa(), window.taiLichSuBanGiaoCa(false)]);
  };

  // ==================== 3. KPI CHẤM ĐIỂM & NHẬT KÝ XỬ LÝ TỪNG FTE THEO QUẬN ====================
  function ensureScorecardModal() {
    let el = document.getElementById('modalKv2FteScorecard');
    if (el) return el;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalKv2FteScorecard" tabindex="-1">
        <div class="modal-dialog modal-xl modal-dialog-scrollable modal-fullscreen-md-down">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header py-2 text-white" style="background:linear-gradient(135deg,#1e3a8a,#7c3aed);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-bar-chart-line-fill me-2"></i>KPI HIỆU SUẤT QUẬN &amp; NHẬT KÝ XỬ LÝ TỪNG FTE (14 NGÀY)</h6>
                <div class="small opacity-75" id="kv2ScSub" style="font-size:11.5px;">So sánh khối lượng xử lý, tốc độ duyệt đơn OFF &amp; sức khỏe từng Quận</div>
              </div>
              <div class="d-flex align-items-center gap-2 ms-auto">
                <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('kpiFte', true)" title="Hướng dẫn KPI FTE &amp; Quận">?</button>
                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
              </div>
            </div>
            <div class="modal-body bg-light p-3" id="kv2ScorecardBody">
              <div class="text-center py-5 text-muted"><div class="spinner-border text-primary me-1"></div>Đang tổng hợp KPI Quận &amp; FTE...</div>
            </div>
          </div>
        </div>
      </div>`;
    el = div.firstElementChild;
    document.body.appendChild(el);
    return el;
  }

  window.moModalKpiFteVaQuan = async function () {
    const el = ensureScorecardModal();
    showModalEl(el);
    if (typeof window.kiemTraHuongDanMucFte === 'function') setTimeout(() => window.kiemTraHuongDanMucFte('kpiFte', false), 320);
    const body = document.getElementById('kv2ScorecardBody');
    if (body) body.innerHTML = '<div class="text-center py-5 text-muted"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Đang phân tích KPI 5 Quận &amp; từng FTE...</div>';
    try {
      const res = await fetch(`${API}/ops-pro/fte-scorecard`, { cache: 'no-store' });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Lỗi tải KPI');
      const sub = document.getElementById('kv2ScSub');
      if (sub) sub.textContent = `Cập nhật lúc ${data.updatedAt || ''} • Tự động tổng hợp từ Lịch duyệt OFF, Issue RD, GHQĐ & Bàn giao ca`;

      const distRows = (data.districts || []).map(d => {
        const scrColor = d.scrPct >= 92 ? 'bg-success' : (d.scrPct >= 85 ? 'bg-warning' : 'bg-danger');
        const hColor = d.healthScore >= 85 ? 'text-success' : (d.healthScore >= 65 ? 'text-warning' : 'text-danger');
        return `
          <tr>
            <td class="fw-bold text-dark">${esc(d.district)} <span class="badge bg-light text-secondary border">${d.riderCount} RD</span></td>
            <td style="min-width:140px;">
              <div class="d-flex justify-content-between small fw-bold mb-1"><span>${d.scrPct}%</span><span class="text-muted">${d.delivered}/${d.assigned}</span></div>
              <div class="progress" style="height:6px;"><div class="progress-bar ${scrColor}" style="width:${Math.min(100, d.scrPct)}%"></div></div>
            </td>
            <td class="text-center fw-bold text-danger">${d.pendingOrders}</td>
            <td class="text-center fw-bold ${d.ghqdActive > 0 ? 'text-danger' : 'text-success'}">${d.ghqdActive}</td>
            <td class="text-center fw-bold ${d.ngoaiKhoToday > 0 ? 'text-warning' : 'text-success'}">${d.ngoaiKhoToday}</td>
            <td class="text-center fw-bold">${d.issueOpen}</td>
            <td class="text-center fw-bold">${d.offPending}</td>
            <td class="text-center"><span class="fw-bold fs-6 ${hColor}">${d.healthScore}</span><span class="text-muted small">/100</span></td>
          </tr>`;
      }).join('');

      const fteRows = (data.fteList || []).map((f, idx) => {
        const qBadge = (f.assignedDistricts && f.assignedDistricts.length > 0)
          ? f.assignedDistricts.map(q => `<span class="badge bg-primary-subtle text-primary border border-primary-subtle me-1">${esc(q.replace('Quận ', 'Q.'))}</span>`).join('') + (f.strictScope ? '<span class="badge bg-danger ms-1">🔒</span>' : '')
          : '<span class="badge bg-light text-secondary border">Toàn KV2</span>';
        const respStr = f.avgOffResponseMins !== null
          ? (f.avgOffResponseMins < 60 ? `${f.avgOffResponseMins} phút` : `${(f.avgOffResponseMins / 60).toFixed(1)} giờ`)
          : '—';
        return `
          <tr>
            <td class="text-center fw-bold text-muted">${idx + 1}</td>
            <td>
              <div class="fw-bold text-dark">${esc(f.name)}</div>
              <div class="small text-muted">${esc(f.username || '')} ${f.role === 'SUPER_ADMIN' ? '<span class="badge bg-warning text-dark">Admin</span>' : ''}</div>
            </td>
            <td>${qBadge}</td>
            <td class="text-center fw-bold text-primary">${f.offProcessed}</td>
            <td class="text-center small fw-semibold">${respStr}</td>
            <td class="text-center fw-bold text-success">${f.issuesClosed}<span class="text-muted small">/${f.issuesUpdated}</span></td>
            <td class="text-center fw-bold">${f.handoversCreated} / ${f.handoversConfirmed}</td>
            <td style="min-width:120px;">
              <div class="d-flex justify-content-between small fw-bold"><span>${f.opsScore}/100</span><span class="text-muted">${f.totalActions} việc</span></div>
              <div class="progress" style="height:6px;"><div class="progress-bar bg-primary" style="width:${f.opsScore}%"></div></div>
            </td>
          </tr>`;
      }).join('');

      body.innerHTML = `
        <div class="bg-white rounded-3 border p-3 mb-3 shadow-sm">
          <h6 class="fw-bold text-primary mb-2"><i class="bi bi-geo-alt-fill me-1"></i>1. Sức Khỏe Vận Hành 5 Quận KV2 (Hôm nay)</h6>
          <div class="table-responsive">
            <table class="table table-sm table-hover align-middle mb-0" style="font-size:12.5px;">
              <thead class="table-light">
                <tr>
                  <th>Quận</th><th>Hoàn thành Live</th><th class="text-center">Đơn tồn</th>
                  <th class="text-center">GHQĐ tồn</th><th class="text-center">Ngoài kho</th>
                  <th class="text-center">Issue mở</th><th class="text-center">OFF chờ</th><th class="text-center">Điểm Quận</th>
                </tr>
              </thead>
              <tbody>${distRows}</tbody>
            </table>
          </div>
        </div>
        <div class="bg-white rounded-3 border p-3 shadow-sm">
          <h6 class="fw-bold text-purple mb-2" style="color:#6d28d9;"><i class="bi bi-people-fill me-1"></i>2. Nhật Ký Xử Lý &amp; Chấm Điểm Từng FTE (14 ngày gần nhất)</h6>
          <div class="table-responsive">
            <table class="table table-sm table-hover align-middle mb-0" style="font-size:12.5px;">
              <thead class="table-light">
                <tr>
                  <th class="text-center">#</th><th>FTE / Admin</th><th>Quận phụ trách</th>
                  <th class="text-center">OFF đã duyệt</th><th class="text-center">Tốc độ duyệt TB</th>
                  <th class="text-center">Issue đóng/sửa</th><th class="text-center">Giao / Nhận ca</th><th>Điểm hoạt động</th>
                </tr>
              </thead>
              <tbody>${fteRows || '<tr><td colspan="8" class="text-center py-3 text-muted">Chưa có dữ liệu hoạt động FTE trong 14 ngày qua.</td></tr>'}</tbody>
            </table>
          </div>
        </div>`;
    } catch (e) {
      if (body) body.innerHTML = `<div class="alert alert-danger small">${esc(e.message)}</div>`;
    }
  };

  // ==================== 4. RADAR RỦI RO RIDER (NGHỈ NGANG / TỤT HIỆU SUẤT) ====================
  let _riskRadarData = null;
  let _riskFilterLevel = 'ALL';

  function ensureRiskRadarModal() {
    let el = document.getElementById('modalKv2RiderRiskRadar');
    if (el) return el;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalKv2RiderRiskRadar" tabindex="-1">
        <div class="modal-dialog modal-xl modal-dialog-scrollable modal-fullscreen-md-down">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header py-2 text-white" style="background:linear-gradient(135deg,#7f1d1d,#be123c);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-shield-exclamation me-2"></i>RADAR CẢNH BÁO SỚM RIDER RỦI RO NGHỈ NGANG / TỤT HIỆU SUẤT</h6>
                <div class="small opacity-75" id="kv2RiskSub" style="font-size:11.5px;">Tổng hợp OFF đột xuất • Quét ngoài kho 14 ngày • GHQĐ tồn • Issue RD • Tỷ lệ giao tụt &lt;85%</div>
              </div>
              <div class="d-flex align-items-center gap-2 ms-auto">
                <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('radarRuiRo', true)" title="Hướng dẫn Radar Rủi Ro Rider">?</button>
                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
              </div>
            </div>
            <div class="modal-body bg-light p-3">
              <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                <div class="d-flex flex-wrap gap-1" id="kv2RiskFilterBar"></div>
                <div class="d-flex gap-2 align-items-center">
                  <input type="text" id="inpSearchRiskRadar" class="form-control form-control-sm" style="width:210px;" placeholder="Tìm mã ID, tên Rider, phường..." oninput="window.renderRadarRuiRoBody()">
                  <a id="linkSheetRiskLog" href="#" target="_blank" rel="noopener" class="btn btn-sm btn-outline-success bg-white fw-bold d-none"><i class="bi bi-table me-1"></i>Sheet Log</a>
                </div>
              </div>
              <div id="kv2RiskRadarBody"></div>
            </div>
          </div>
        </div>
      </div>`;
    el = div.firstElementChild;
    document.body.appendChild(el);
    return el;
  }

  window.renderRadarRuiRoBody = function () {
    const d = _riskRadarData || { summary: {}, items: [] };
    const s = d.summary || {};
    const kw = (document.getElementById('inpSearchRiskRadar')?.value || '').trim().toLowerCase();
    const bar = document.getElementById('kv2RiskFilterBar');
    if (bar) {
      bar.innerHTML = [
        ['ALL', `Tất cả gắn cờ (${s.totalFlagged || 0})`],
        ['HIGH', `🔴 Nguy cơ cao (${s.highCount || 0})`],
        ['WATCH', `🟡 Cần theo dõi (${s.watchCount || 0})`]
      ].map(([k, lbl]) =>
        `<button type="button" class="btn btn-sm ${_riskFilterLevel === k ? 'btn-danger fw-bold' : 'btn-outline-secondary bg-white fw-semibold'}" style="font-size:11.5px;" onclick="window._setRiskFilter('${k}')">${lbl}</button>`
      ).join('');
    }
    const body = document.getElementById('kv2RiskRadarBody');
    if (!body) return;
    const rows = (d.items || []).filter(r => {
      if (_riskFilterLevel !== 'ALL' && r.level !== _riskFilterLevel) return false;
      if (kw && !`${r.id} ${r.name} ${r.district} ${r.phuongDeli} ${(r.signals || []).join(' ')}`.toLowerCase().includes(kw)) return false;
      return true;
    });
    if (rows.length === 0) {
      body.innerHTML = '<div class="bg-white rounded-3 border p-4 text-center text-success fw-bold">✅ Không có Rider nào thuộc nhóm cảnh báo trong bộ lọc này!</div>';
      return;
    }
    body.innerHTML = rows.map((r, idx) => {
      const isHigh = r.level === 'HIGH';
      const sigHtml = (r.signals || []).map(x => `<span class="badge ${isHigh ? 'bg-danger-subtle text-danger border border-danger-subtle' : 'bg-warning-subtle text-dark border border-warning-subtle'} me-1 mb-1">${esc(x)}</span>`).join('');
      const lastLogHtml = r.lastLog
        ? `<div class="small text-success mt-1"><i class="bi bi-chat-left-check-fill me-1"></i><b>${esc(r.lastLog.status)}</b> bởi ${esc(r.lastLog.fteName)} (${esc(r.lastLog.gio)} ${esc(r.lastLog.ngay)}): ${esc(r.lastLog.note || '—')}</div>`
        : '<div class="small text-muted mt-1">Chưa có lịch sử FTE gọi trao đổi.</div>';
      return `
        <div class="bg-white rounded-3 border p-3 mb-2 shadow-sm" style="border-left:4px solid ${isHigh ? '#dc2626' : '#f59e0b'} !important;">
          <div class="d-flex flex-wrap justify-content-between align-items-start gap-2">
            <div style="flex:1; min-width:240px;">
              <div class="d-flex align-items-center flex-wrap gap-2">
                <span class="badge ${isHigh ? 'bg-danger' : 'bg-warning text-dark'} fw-bold">${isHigh ? '🔴 Nguy cơ cao' : '🟡 Theo dõi'} • ${r.riskScore}đ</span>
                <b class="text-dark">${esc(r.name)}</b>
                <span class="font-monospace small text-primary">${esc(r.id)}</span>
                <span class="badge bg-light text-dark border">${esc(r.district)} • ${esc(r.ca)}</span>
              </div>
              <div class="mt-2">${sigHtml}</div>
              ${lastLogHtml}
            </div>
            <div class="d-flex flex-wrap gap-1 flex-shrink-0">
              ${r.sdt ? `<a href="tel:${esc(r.sdt)}" class="btn btn-sm btn-success fw-bold"><i class="bi bi-telephone-fill me-1"></i>Gọi ${esc(r.sdt)}</a>` : ''}
              <button type="button" class="btn btn-sm btn-outline-primary fw-bold" onclick="window.moFormLuuTraoDoiRisk(${idx})"><i class="bi bi-journal-plus me-1"></i>Ghi nhận trao đổi</button>
            </div>
          </div>
          <div id="boxRiskLogForm_${idx}" class="d-none mt-2 pt-2 border-top">
            <div class="row g-2 align-items-center">
              <div class="col-12 col-md-3">
                <select id="selRiskStatus_${idx}" class="form-select form-select-sm fw-bold">
                  <option value="Đã gọi trao đổi">📞 Đã gọi trao đổi</option>
                  <option value="Đã hẹn gặp tại Hub">🏢 Đã hẹn gặp tại Hub</option>
                  <option value="Đang theo dõi sát">👀 Đang theo dõi sát</option>
                  <option value="Đã ổn định lại">✅ Đã ổn định lại</option>
                </select>
              </div>
              <div class="col-12 col-md-6">
                <input type="text" id="inpRiskNote_${idx}" class="form-control form-control-sm" placeholder="VD: Đã gọi hỏi thăm, Rider bận việc gia đình tuần này, cam kết thứ 3 chạy đủ...">
              </div>
              <div class="col-12 col-md-3 d-flex gap-1">
                <button type="button" class="btn btn-sm btn-primary fw-bold flex-fill" onclick="window.luuTraoDoiRiskRider('${esc(r.id)}', '${esc(r.name).replace(/'/g, "\\'")}', '${esc(r.district)}', ${r.riskScore}, ${idx})">Lưu Log</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" onclick="document.getElementById('boxRiskLogForm_${idx}')?.classList.add('d-none')">Hủy</button>
              </div>
            </div>
          </div>
        </div>`;
    }).join('');
  };

  window._setRiskFilter = function (k) {
    _riskFilterLevel = k || 'ALL';
    window.renderRadarRuiRoBody();
  };

  window.moFormLuuTraoDoiRisk = function (idx) {
    document.getElementById(`boxRiskLogForm_${idx}`)?.classList.toggle('d-none');
  };

  window.luuTraoDoiRiskRider = async function (riderId, riderName, district, riskScore, idx) {
    const status = document.getElementById(`selRiskStatus_${idx}`)?.value || 'Đã gọi trao đổi';
    const note = document.getElementById(`inpRiskNote_${idx}`)?.value || '';
    try {
      const res = await fetch(`${API}/ops-pro/rider-risk-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ riderId, riderName, district, riskScore, status, note, actionType: status })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi lưu nhật ký');
      toast(data.message || '✅ Đã lưu nhật ký trao đổi!', 'success');
      await window.moModalRadarRuiRoRider();
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    }
  };

  window.moModalRadarRuiRoRider = async function () {
    const el = ensureRiskRadarModal();
    showModalEl(el);
    if (typeof window.kiemTraHuongDanMucFte === 'function') setTimeout(() => window.kiemTraHuongDanMucFte('radarRuiRo', false), 320);
    const body = document.getElementById('kv2RiskRadarBody');
    if (body) body.innerHTML = '<div class="text-center py-5 text-muted"><div class="spinner-border spinner-border-sm text-danger me-2"></div>Đang quét Radar Rủi Ro Rider...</div>';
    try {
      const q = getActiveDistrictsQuery();
      const res = await fetch(`${API}/ops-pro/rider-risk-radar${q ? `?districts=${encodeURIComponent(q)}` : ''}`, { cache: 'no-store' });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Lỗi quét Radar');
      _riskRadarData = data;
      const sub = document.getElementById('kv2RiskSub');
      if (sub) sub.textContent = `Phạm vi: ${getActiveScopeLabel()} • Cập nhật lúc ${data.updatedAt || ''}`;
      const linkEl = document.getElementById('linkSheetRiskLog');
      if (linkEl && data.sheetUrl) { linkEl.href = data.sheetUrl; linkEl.classList.remove('d-none'); }
      window.renderRadarRuiRoBody();
    } catch (e) {
      if (body) body.innerHTML = `<div class="alert alert-danger small">${esc(e.message)}</div>`;
    }
  };

  // ==================== 5. QUẢN LÝ GÓI CÀI APP ANDROID (.APK / TWA) CHO SUPER ADMIN ====================
  function ensureApkManagerModal() {
    let el = document.getElementById('modalKv2ApkManager');
    if (el) return el;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalKv2ApkManager" tabindex="-1">
        <div class="modal-dialog modal-lg modal-dialog-scrollable modal-fullscreen-md-down">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header py-2 text-white" style="background:linear-gradient(135deg,#065f46,#0d9488);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-android2 me-2"></i>QUẢN LÝ GÓI CÀI APP ANDROID (.APK / TWA) &amp; SHEET LOG</h6>
                <div class="small opacity-75" style="font-size:11.5px;">Gắn link .APK 1 lần → Mọi Rider Android tự động có nút tải thẳng file .APK</div>
              </div>
              <div class="d-flex align-items-center gap-2 ms-auto">
                <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('quanLyApk', true)" title="Hướng dẫn Quản Lý APK App">?</button>
                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
              </div>
            </div>
            <div class="modal-body bg-light p-3" id="kv2ApkManagerBody">
              <div class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm text-success me-1"></div>Đang tải cấu hình APK...</div>
            </div>
          </div>
        </div>
      </div>`;
    el = div.firstElementChild;
    document.body.appendChild(el);
    return el;
  }

  window.moModalQuanLyApkApp = async function () {
    const el = ensureApkManagerModal();
    showModalEl(el);
    if (typeof window.kiemTraHuongDanMucFte === 'function') setTimeout(() => window.kiemTraHuongDanMucFte('quanLyApk', false), 320);
    const body = document.getElementById('kv2ApkManagerBody');
    if (body) body.innerHTML = '<div class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm text-success me-1"></div>Đang tải cấu hình...</div>';
    try {
      const res = await fetch(`${API}/ops-pro/apk-config?force=1`, { cache: 'no-store' });
      const d = await res.json();
      if (!d.success) throw new Error(d.message || 'Lỗi tải cấu hình APK');
      const canEdit = isSuperAdminUser();
      body.innerHTML = `
        <div class="alert ${d.hasAndroidApk ? 'alert-success' : 'alert-warning'} py-2 small mb-3">
          <b>Trạng thái nút tải Android trên máy Rider:</b>
          ${d.hasAndroidApk
            ? `✅ Đang BẬT nút xanh <b>"Tải thẳng file App (.APK v${esc(d.apkVersion || '1.0.0')})"</b> qua <code>${esc(d.directEndpoint)}</code>.`
            : '⚡ Hiện chưa gắn file/link <code>.APK</code> — máy Rider Android đang dùng chế độ cài PWA 1 chạm. Khi bạn dán link .APK bên dưới và bấm Lưu, nút tải .APK sẽ tự động bật ngay!'}
        </div>
        <div class="bg-white rounded-3 border p-3 mb-3">
          <h6 class="fw-bold text-success mb-2"><i class="bi bi-sliders me-1"></i>Cấu hình bản cài Android (.APK) &amp; Digital Asset Links</h6>
          <div class="row g-2">
            <div class="col-12 col-md-8">
              <label class="form-label small fw-bold mb-1">Link tải thẳng file .APK (GitHub Releases / Google Drive / CDN)</label>
              <input type="text" id="inpApkUrl" class="form-control form-control-sm" value="${esc(d.apkDownloadUrl || '')}" placeholder="https://github.com/.../releases/download/v1.0/DieuPhoiKV2.apk" ${canEdit ? '' : 'disabled'}>
            </div>
            <div class="col-12 col-md-4">
              <label class="form-label small fw-bold mb-1">Phiên bản APK</label>
              <input type="text" id="inpApkVer" class="form-control form-control-sm" value="${esc(d.apkVersion || '1.0.0')}" ${canEdit ? '' : 'disabled'}>
            </div>
            <div class="col-12 col-md-5">
              <label class="form-label small fw-bold mb-1">Package Name (từ PWABuilder)</label>
              <input type="text" id="inpApkPkg" class="form-control form-control-sm font-monospace" value="${esc(d.apkPackageName || 'vn.spx.kv2.dieuphoi')}" ${canEdit ? '' : 'disabled'}>
            </div>
            <div class="col-12 col-md-7">
              <label class="form-label small fw-bold mb-1">SHA-256 Fingerprint (giúp APK mở toàn màn hình không thanh URL)</label>
              <input type="text" id="inpApkSha" class="form-control form-control-sm font-monospace" value="${esc(d.apkSha256Fingerprints || '')}" placeholder="Dán chuỗi AA:BB:CC:... từ file assetlinks.json của PWABuilder" ${canEdit ? '' : 'disabled'}>
            </div>
            <div class="col-12">
              <label class="form-label small fw-bold mb-1">Ghi chú phiên bản</label>
              <input type="text" id="inpApkNotes" class="form-control form-control-sm" value="${esc(d.apkReleaseNotes || '')}" placeholder="VD: Bản chính thức cho Rider KV2, hỗ trợ Xiaomi/Vivo/Oppo" ${canEdit ? '' : 'disabled'}>
            </div>
          </div>
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3">
            <div class="small text-muted">
              Asset Links: <a href="/.well-known/assetlinks.json" target="_blank" rel="noopener"><code>/.well-known/assetlinks.json</code></a> •
              Sheet Log hiện tại: <code>${d.usingDedicatedOpsLogSheet ? 'SHEET_ID_OPS_LOG (Riêng)' : 'Sheet Log Vi Phạm (Tách khỏi Sheet chính)'}</code>
            </div>
            ${canEdit ? `<button type="button" class="btn btn-success btn-sm fw-bold" id="btnSaveApkCfg" onclick="window.luuCauHinhApkApp()"><i class="bi bi-save me-1"></i>Lưu Cấu Hình APK</button>` : '<span class="badge bg-secondary">Chỉ Super Admin được sửa</span>'}
          </div>
        </div>
        <div class="bg-white rounded-3 border p-3 small">
          <h6 class="fw-bold text-dark mb-2">🚀 Quy trình đóng gói .APK chính thức trong 2 phút (PWABuilder):</h6>
          <ol class="mb-0 ps-3">
            <li>Vào <a href="https://www.pwabuilder.com" target="_blank" rel="noopener" class="fw-bold">pwabuilder.com</a> → dán link Render của web KV2 → bấm <b>Start</b>.</li>
            <li>Chọn <b>Package For Stores → Android (TWA) → Generate Package → Download</b>.</li>
            <li>Upload file <code>.apk</code> lên GitHub Releases (hoặc bỏ vào <code>public/downloads/dieu-phoi-kv2.apk</code>), copy chuỗi <code>sha256_cert_fingerprints</code> từ file <code>assetlinks.json</code> trong gói tải về → dán vào ô ở trên rồi bấm <b>Lưu Cấu Hình APK</b>.</li>
          </ol>
        </div>`;
    } catch (e) {
      if (body) body.innerHTML = `<div class="alert alert-danger small">${esc(e.message)}</div>`;
    }
  };

  window.luuCauHinhApkApp = async function () {
    const btn = document.getElementById('btnSaveApkCfg');
    if (btn) btn.disabled = true;
    try {
      const res = await fetch(`${API}/ops-pro/apk-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apkDownloadUrl: document.getElementById('inpApkUrl')?.value || '',
          apkVersion: document.getElementById('inpApkVer')?.value || '1.0.0',
          apkPackageName: document.getElementById('inpApkPkg')?.value || 'vn.spx.kv2.dieuphoi',
          apkSha256Fingerprints: document.getElementById('inpApkSha')?.value || '',
          apkReleaseNotes: document.getElementById('inpApkNotes')?.value || ''
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi lưu cấu hình APK');
      toast(data.message || '✅ Đã lưu cấu hình APK!', 'success', 4200);
      await window.moModalQuanLyApkApp();
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  // ==================== 6. GIÁM SÁT TRẠNG THÁI TẤT CẢ TÁC VỤ AUTO LIVE ====================
  function ensureAutoHealthModal() {
    let el = document.getElementById('modalKv2AutoHealth');
    if (el) return el;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalKv2AutoHealth" tabindex="-1">
        <div class="modal-dialog modal-xl modal-dialog-scrollable modal-fullscreen-md-down">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header py-2 text-white" style="background:linear-gradient(135deg,#0f172a,#0369a1);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-robot me-2 text-info"></i>GIÁM SÁT TRẠNG THÁI TẤT CẢ TÁC VỤ AUTO (LIVE)</h6>
                <div class="small opacity-75" id="kv2AutoHealthSub" style="font-size:11.5px;">Kiểm tra đồng hồ VN, Cookie SPX, RAM, Hot-Store và 7 bộ chạy tự động trên Render</div>
              </div>
              <div class="d-flex align-items-center gap-2 ms-auto">
                <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('giamSatAuto', true)" title="Hướng dẫn Giám Sát Auto">?</button>
                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
              </div>
            </div>
            <div class="modal-body bg-light p-3" id="kv2AutoHealthBody">
              <div class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm text-primary me-1"></div>Đang kiểm tra toàn bộ hệ thống Auto...</div>
            </div>
          </div>
        </div>
      </div>`;
    el = div.firstElementChild;
    document.body.appendChild(el);
    return el;
  }

  window.moModalGiamSatAuto = async function () {
    const el = ensureAutoHealthModal();
    showModalEl(el);
    if (typeof window.kiemTraHuongDanMucFte === 'function') setTimeout(() => window.kiemTraHuongDanMucFte('giamSatAuto', false), 320);
    const body = document.getElementById('kv2AutoHealthBody');
    if (body) body.innerHTML = '<div class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm text-primary me-1"></div>Đang kiểm tra 7 tác vụ Auto &amp; Cookie SPX...</div>';
    try {
      const res = await fetch(`${API}/ops-pro/auto-health?_t=${Date.now()}`, { cache: 'no-store' });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.message || 'Không tải được trạng thái Auto');
      const sub = document.getElementById('kv2AutoHealthSub');
      if (sub) sub.textContent = `Giờ VN máy chủ: ${d.serverVnTime} • Uptime: ${d.uptimeMins} phút • RAM: ${d.memoryMb} MB`;

      const statusBadge = (st) => {
        if (st === 'OK') return '<span class="badge bg-success">✅ Hoạt động</span>';
        if (st === 'RUNNING') return '<span class="badge bg-primary">🔄 Đang chạy</span>';
        if (st === 'WARN') return '<span class="badge bg-warning text-dark">⚠️ Cảnh báo</span>';
        return '<span class="badge bg-danger">❌ Đang lỗi</span>';
      };

      const rows = (d.jobs || []).map(j => `
        <tr>
          <td class="fw-bold text-dark">${esc(j.name)}</td>
          <td class="small text-secondary">${esc(j.schedule)}</td>
          <td class="text-center">${statusBadge(j.status)}</td>
          <td class="small fw-semibold">${esc(j.todayDone)}</td>
          <td class="small font-monospace">${esc(j.lastRun)}</td>
          <td class="small ${j.status === 'ERROR' ? 'text-danger fw-semibold' : 'text-muted'}">${esc(j.detail)}</td>
        </tr>`).join('');

      body.innerHTML = `
        <div class="row g-2 mb-3">
          <div class="col-6 col-md-3"><div class="bg-white rounded-3 border p-2 px-3"><div class="small text-muted">🕒 Giờ VN Server</div><div class="fw-bold text-primary font-monospace">${esc(d.serverVnTime)}</div></div></div>
          <div class="col-6 col-md-3"><div class="bg-white rounded-3 border p-2 px-3"><div class="small text-muted">🍪 Cookie SPX (RAW COOKIE)</div><div class="fw-bold ${d.spxCookieStatus?.ok ? 'text-success' : 'text-danger'}" style="font-size:12px;">${d.spxCookieStatus?.ok ? '✅ Đã nạp' : '❌ Thiếu/Lỗi'}</div></div></div>
          <div class="col-6 col-md-3"><div class="bg-white rounded-3 border p-2 px-3"><div class="small text-muted">⚡ Hot-Store WAL chờ ghi</div><div class="fw-bold text-dark">${d.hotStorePending || 0} tác vụ</div></div></div>
          <div class="col-6 col-md-3"><div class="bg-white rounded-3 border p-2 px-3 d-flex justify-content-between align-items-center"><div><div class="small text-muted">💾 RAM / Uptime</div><div class="fw-bold text-dark">${d.memoryMb}MB • ${d.uptimeMins}p</div></div><button type="button" class="btn btn-sm btn-outline-primary fw-bold" onclick="window.moModalGiamSatAuto()"><i class="bi bi-arrow-clockwise"></i></button></div></div>
        </div>
        <div class="bg-white rounded-3 border overflow-hidden shadow-sm">
          <div class="table-responsive">
            <table class="table table-sm table-hover align-middle mb-0" style="font-size:12.5px;">
              <thead class="table-light">
                <tr><th>Tác vụ Auto</th><th>Lịch chạy (Giờ VN)</th><th class="text-center">Trạng thái</th><th>Hôm nay</th><th>Lần chạy gần nhất</th><th>Chi tiết / Log</th></tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>`;
    } catch (e) {
      if (body) body.innerHTML = `<div class="alert alert-danger small">${esc(e.message)}</div>`;
    }
  };

  // ==================== KHỞI TẠO TỰ ĐỘNG CHO STAFF ====================
  window.khoiTaoOpsProStaff = function () {
    const u = window.currentUser;
    if (!u || String(u.role || '').toUpperCase() === 'RIDER') return;
    setTimeout(() => { window.taiHangDoiViecDoTrongCa(false); }, 1100);
    if (!window._kv2OpsProInterval) {
      window._kv2OpsProInterval = setInterval(() => {
        if (!document.hidden && !(window._kv2IsUserIdle && window._kv2IsUserIdle()) && window.currentUser && String(window.currentUser.role || '').toUpperCase() !== 'RIDER') {
          window.taiHangDoiViecDoTrongCa(false);
        }
      }, 120000);
    }
    try {
      const openParam = new URLSearchParams(window.location.search).get('open');
      if (openParam === 'handover') setTimeout(() => window.moModalBanGiaoCa(), 1400);
    } catch (e) {}
  };

  // Tự chạy ngay nếu Staff đã đăng nhập trước khi script lazy-load xong
  if (window.currentUser && String(window.currentUser.role || '').toUpperCase() !== 'RIDER') {
    window.khoiTaoOpsProStaff();
  }
})();
