// ================= TRANG RIÊNG: TRUNG TÂM LỊCH OFF & LỊCH THÁNG RIDER =================
// Tách hẳn thành 1 menu/trang riêng (#section-riderOffCenter) gắn vào thanh điều hướng đáy "Lịch OFF":
//  - Đầu trang: Lịch Tháng (Tháng trước / Tháng này — bấm xem chi tiết ngày & lí do) + Lịch Tuần này / Tuần sau
//  - Bên dưới: 4 Tab tích hợp (Tuần sau & FULL • Phép/Gấp hỗ trợ chọn nhiều ngày lẻ • Đổi/Hủy 1 chiều & 2 bên • Đơn của tôi)
//  - Tự động mở giao diện Tuần sau khi chọn ngày thuộc tuần sau (ở chế độ OFF Đột xuất lúc cổng mở)
//  - Cảnh báo chống gửi trùng đơn 2 lớp (Realtime + Server 409) tránh chồng task cho Điều phối!

(function () {
  const api = () => window.API_BASE || '/api';
  const esc = (s) => (typeof window.escapeHtmlSafe === 'function'
    ? window.escapeHtmlSafe(s)
    : String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const notify = (msg, tone = 'info', ms = 4200) => {
    if (typeof window.kv2Notify === 'function') window.kv2Notify(msg, tone, ms);
    else if (typeof window.kv2Toast === 'function') window.kv2Toast(msg, tone);
    else alert(msg);
  };

  function getLoggedRider() {
    let u = window.currentUser;
    if (!u) { try { u = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
    return (u && String(u.role || '').toUpperCase() === 'RIDER') ? u : null;
  }

  function getMyRiderRecord(rid) {
    const list = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
    return list.find(r => String(r.id).trim() === String(rid).trim()) || null;
  }

  function isoToDdMm(iso) {
    const p = String(iso || '').split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}` : '';
  }

  function isoToFullVN(iso) {
    const p = String(iso || '').split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(iso || '');
  }

  function getTodayIsoVN() {
    const nowVn = new Date(Date.now() + (7 * 60 + new Date().getTimezoneOffset()) * 60000);
    return `${nowVn.getFullYear()}-${String(nowVn.getMonth() + 1).padStart(2, '0')}-${String(nowVn.getDate()).padStart(2, '0')}`;
  }

  function getCurrentWeek7DaysVN() {
    const nowVn = new Date(Date.now() + (7 * 60 + new Date().getTimezoneOffset()) * 60000);
    const dow = nowVn.getDay(); // 0=CN, 1=T2..6=T7
    const diffToMon = dow === 0 ? -6 : (1 - dow);
    const mon = new Date(nowVn.getFullYear(), nowVn.getMonth(), nowVn.getDate() + diffToMon);
    const thuNames = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    const todayIso = getTodayIsoVN();
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const ddmm = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      out.push({ iso, ddmm, thuNgan: thuNames[i], isPast: iso < todayIso, isToday: iso === todayIso });
    }
    return out;
  }

  function injectHubStyles() {
    if (document.getElementById('kv2RiderOffHubCss')) return;
    const style = document.createElement('style');
    style.id = 'kv2RiderOffHubCss';
    style.textContent = `
      .kv2-off-page-wrap { max-width: 980px; margin: 0 auto; }
      .kv2-off-hero {
        background: linear-gradient(135deg, #0f172a 0%, #1d4ed8 60%, #0f766e 100%);
        color: #ffffff;
        border-radius: 16px;
        padding: 14px 16px;
        box-shadow: 0 8px 22px rgba(15, 23, 42, 0.14);
      }
      .kv2-month-stat-card {
        border-radius: 14px;
        padding: 10px 12px;
        cursor: pointer;
        transition: all .16s;
        border: 1.5px solid #e2e8f0;
        background: #ffffff;
      }
      .kv2-month-stat-card:hover { transform: translateY(-1px); }
      .kv2-month-stat-card.is-curr { background: #fef2f2; border-color: #fca5a5; }
      .kv2-month-stat-card.is-active { box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.25); border-color: #2563eb !important; }
      .kv2-hub-tabs {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 3px;
        background: #e2e8f0;
        padding: 4px;
        border-radius: 13px;
      }
      .kv2-hub-tab-btn {
        border: 0;
        background: transparent;
        border-radius: 9px;
        padding: 8px 2px;
        font-size: 10.5px;
        font-weight: 700;
        color: #475569;
        transition: all .15s;
        position: relative;
        line-height: 1.2;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .kv2-grp-day-tile {
        border-radius: 10px;
        padding: 6px 2px;
        text-align: center;
        border: 1.5px solid #cbd5e1;
        background: #ffffff;
        cursor: pointer;
        transition: all .13s;
        line-height: 1.2;
      }
      .kv2-grp-day-tile.is-hot { background: #fef2f2; border-color: #fca5a5; color: #b91c1c; }
      .kv2-grp-day-tile.active { background: #1d4ed8 !important; border-color: #1e3a8a !important; color: #ffffff !important; box-shadow: 0 3px 10px rgba(29,78,216,0.28); }
      .kv2-grp-tbl th, .kv2-grp-tbl td { padding: 5px 4px !important; font-size: 11px; vertical-align: middle; }
      .kv2-grp-sticky { position: sticky; left: 0; z-index: 2; background: #ffffff; border-right: 1px solid #e2e8f0; min-width: 118px; max-width: 150px; }
      .kv2-grp-tbl thead .kv2-grp-sticky { background: #1e293b; z-index: 3; }
      .kv2-grp-tbl tbody tr.table-primary .kv2-grp-sticky { background: #dbeafe; }
      .kv2-hub-tab-btn.active {
        background: #ffffff;
        color: #1d4ed8;
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12);
      }
      .kv2-hub-tab-dot {
        position: absolute;
        top: 4px;
        right: 6px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #ef4444;
      }
      .kv2-hub-week-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 6px;
      }
      @media (min-width: 576px) {
        .kv2-hub-week-grid { grid-template-columns: repeat(7, 1fr); }
      }
      .kv2-hub-day-tile {
        border-radius: 12px;
        padding: 8px 4px;
        text-align: center;
        cursor: pointer;
        border: 1.5px solid #cbd5e1;
        background: #ffffff;
        transition: all .14s;
        user-select: none;
      }
      .kv2-hub-day-tile.is-free { background: #f0fdf4; border-color: #86efac; }
      .kv2-hub-day-tile.is-busy { background: #fff7ed; border-color: #fdba74; }
      .kv2-hub-day-tile.is-mine { background: #eff6ff; border-color: #93c5fd; }
      .kv2-hub-day-tile.is-holiday { background: #f5f3ff; border-color: #c4b5fd; cursor: not-allowed; opacity: 0.9; }
      .kv2-hub-day-tile.is-disabled { opacity: 0.55; cursor: not-allowed; }
      .kv2-hub-day-tile.is-selected {
        background: #1d4ed8 !important;
        border-color: #1e3a8a !important;
        color: #ffffff !important;
        transform: translateY(-1px);
        box-shadow: 0 5px 14px rgba(29, 78, 216, 0.3);
      }
      .kv2-hub-day-tile.is-selected .tile-sub { color: #dbeafe !important; }
      .kv2-hub-mode-card {
        border-radius: 12px;
        padding: 10px 9px;
        border: 1.5px solid #e2e8f0;
        background: #ffffff;
        cursor: pointer;
        transition: all .15s;
      }
      .kv2-hub-mode-card.is-blue { border-color: #2563eb; background: #eff6ff; box-shadow: 0 3px 10px rgba(37, 99, 235, 0.14); }
      .kv2-hub-mode-card.is-green { border-color: #16a34a; background: #f0fdf4; box-shadow: 0 3px 10px rgba(22, 163, 74, 0.14); }
      .kv2-hub-mode-card.is-red { border-color: #dc2626; background: #fef2f2; box-shadow: 0 3px 10px rgba(220, 38, 38, 0.14); }
      .kv2-hub-off-pill {
        border-radius: 10px;
        padding: 6px 10px;
        border: 1.5px solid #cbd5e1;
        background: #ffffff;
        cursor: pointer;
        font-size: 11.5px;
        font-weight: 700;
      }
      .kv2-hub-off-pill.active { border-color: #0284c7; background: #e0f2fe; color: #0369a1; }
      .kv2-multi-day-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 10px;
        border-radius: 99px;
        font-size: 11.5px;
        font-weight: 700;
        background: #fee2e2;
        color: #b91c1c;
        border: 1px solid #fca5a5;
      }
      .kv2-multi-day-chip.is-phep { background: #dcfce7; color: #15803d; border-color: #86efac; }
      .kv2-multi-day-chip button {
        border: 0; background: transparent; color: inherit; font-weight: 900; padding: 0; line-height: 1; cursor: pointer;
      }
      .kv2-sp-tile-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 6px;
      }
      .kv2-curweek-pill {
        border-radius: 11px; padding: 8px 4px; text-align: center; cursor: pointer;
        border: 1.5px solid #cbd5e1; background: #ffffff; font-size: 11px; font-weight: 700;
        transition: all .14s; user-select: none; line-height: 1.25;
      }
      .kv2-curweek-pill.is-today { border-color: #2563eb; background: #eff6ff; }
      .kv2-curweek-pill.is-more-btn {
        border: 1.5px dashed #2563eb; background: #eff6ff; color: #1d4ed8;
        display: flex; flex-direction: column; align-items: center; justify-content: center;
      }
      .kv2-curweek-pill.is-more-btn.is-open { background: #1d4ed8; color: #ffffff; border-style: solid; }
      .kv2-curweek-pill.is-beyond { border-color: #fdba74; background: #fff7ed; color: #9a3412; }
      .kv2-curweek-pill.is-picked { background: #dc2626 !important; border-color: #991b1b !important; color: #fff !important; box-shadow: 0 3px 10px rgba(220,38,38,0.28); }
      .kv2-curweek-pill.is-picked-phep { background: #16a34a !important; border-color: #166534 !important; color: #fff !important; box-shadow: 0 3px 10px rgba(22,163,74,0.28); }
      .kv2-curweek-pill.is-past { opacity: 0.48; }
      /* BẢNG LỊCH THÁNG THEO TUẦN KHI BẤM Ô "..." (GIỐNG MẪU BẢNG THÁNG/TUẦN) */
      .kv2-rcal-month-pill {
        border-radius: 999px;
        border: 1.5px solid #94a3b8;
        background: #ffffff;
        color: #334155;
        font-size: 11.5px;
        font-weight: 700;
        padding: 3px 12px;
        white-space: nowrap;
        cursor: pointer;
        transition: all .14s;
      }
      .kv2-rcal-month-pill.active {
        background: #1e293b;
        border-color: #1e293b;
        color: #ffffff;
        box-shadow: 0 2px 6px rgba(15,23,42,0.22);
      }
      .kv2-rcal-card {
        border: 1px solid #cbd5e1;
        border-radius: 12px;
        overflow: hidden;
        background: #ffffff;
        box-shadow: 0 2px 8px rgba(15,23,42,0.06);
        margin-bottom: 12px;
      }
      .kv2-rcal-head {
        background: #111827;
        color: #ffffff;
        padding: 7px 12px;
        font-weight: 800;
        font-size: 12.5px;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .kv2-rcal-table {
        width: 100%;
        border-collapse: collapse;
        text-align: center;
        margin: 0;
        font-size: 12px;
      }
      .kv2-rcal-table thead th {
        background: #0f172a;
        color: #f8fafc;
        font-weight: 700;
        font-size: 11.5px;
        padding: 7px 4px;
        border: 1px solid #1e293b;
        white-space: nowrap;
      }
      .kv2-rcal-table tbody td {
        padding: 6px 5px;
        border-bottom: 1px solid #e2e8f0;
        vertical-align: middle;
      }
      .kv2-rcal-table tbody tr.is-cur-week td {
        background: #dbeafe;
      }
      .kv2-rcal-table tbody tr.is-next-week td {
        background: #f0fdf4;
      }
      .kv2-rcal-week-col {
        text-align: left !important;
        padding-left: 10px !important;
        white-space: nowrap;
        min-width: 116px;
        position: sticky;
        left: 0;
        z-index: 2;
        background: #ffffff;
        border-right: 1px solid #e2e8f0;
      }
      .kv2-rcal-table tbody tr.is-cur-week td.kv2-rcal-week-col { background: #dbeafe; }
      .kv2-rcal-table tbody tr.is-next-week td.kv2-rcal-week-col { background: #f0fdf4; }
      .kv2-rcal-day-btn {
        position: relative;
        width: 100%;
        min-width: 58px;
        border-radius: 10px;
        padding: 5px 6px;
        font-size: 12px;
        font-weight: 700;
        font-family: 'Segoe UI', system-ui, monospace;
        border: 1.5px solid #64748b;
        background: #ffffff;
        color: #0f172a;
        cursor: pointer;
        transition: all .13s;
        line-height: 1.25;
      }
      .kv2-rcal-day-btn:hover { transform: translateY(-1px); box-shadow: 0 2px 6px rgba(15,23,42,0.12); }
      .kv2-rcal-day-btn.is-special {
        background: #fef9c3;
        border-color: #f59e0b;
        color: #1e293b;
      }
      .kv2-rcal-day-btn.is-sheet-off {
        background: #e56b7a !important;
        border-color: #e11d48 !important;
        color: #ffffff !important;
      }
      .kv2-rcal-day-btn.is-picked-dx {
        background: #dc2626 !important;
        border: 2px solid #2563eb !important;
        color: #ffffff !important;
        box-shadow: 0 2px 8px rgba(37,99,235,0.32);
      }
      .kv2-rcal-day-btn.is-picked-phep {
        background: #16a34a !important;
        border: 2px solid #2563eb !important;
        color: #ffffff !important;
        box-shadow: 0 2px 8px rgba(22,163,74,0.32);
      }
      .kv2-rcal-day-btn.is-past { opacity: 0.45; }
      .kv2-rcal-spec-bang {
        position: absolute;
        top: -6px;
        right: -4px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #facc15;
        color: #111827;
        font-size: 10px;
        font-weight: 900;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 1px 3px rgba(0,0,0,0.22);
      }
      .kv2-rcal-legend-dot {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        border-radius: 5px;
        font-size: 11px;
        font-weight: 900;
        vertical-align: middle;
        margin-right: 4px;
      }
      @media (max-width: 576px) {
        .kv2-rcal-week-col { min-width: 88px; padding-left: 6px !important; font-size: 10.5px; }
        .kv2-rcal-day-btn { min-width: 50px; padding: 5px 3px; font-size: 11px; }
        .kv2-rcal-table tbody td { padding: 5px 3px; }
      }
      .kv2-dup-alert-box {
        border-radius: 12px;
        padding: 10px 12px;
        background: #fef2f2;
        border: 1.5px solid #ef4444;
        font-size: 11.5px;
        line-height: 1.4;
      }
      #riderMobileBottomNav .rider-bnav-btn { position: relative; }
      .rider-bnav-badge {
        position: absolute;
        top: 3px;
        right: calc(50% - 19px);
        font-size: 9px;
        padding: 2px 5px;
      }

      /* ===== DARK MODE & TỐI GIẢN ĐẦY ĐỦ CHO TRUNG TÂM LỊCH OFF RIDER (PC + MOBILE) ===== */
      html.kv2-dark-mode .kv2-month-stat-card {
        background: #111827 !important;
        border-color: #334155 !important;
        color: #f1f5f9 !important;
      }
      html.kv2-dark-mode .kv2-month-stat-card.is-curr {
        background: rgba(220, 38, 38, 0.16) !important;
        border-color: rgba(248, 113, 113, 0.5) !important;
      }
      html.kv2-dark-mode .kv2-hub-tabs {
        background: #1e293b !important;
        border: 1px solid #334155 !important;
      }
      html.kv2-minimal-ui.kv2-dark-mode .kv2-hub-tabs {
        background: #18181b !important;
        border-color: #27272a !important;
      }
      html.kv2-dark-mode .kv2-hub-tab-btn {
        color: #cbd5e1 !important;
      }
      html.kv2-dark-mode .kv2-hub-tab-btn.active {
        background: #2563eb !important;
        color: #ffffff !important;
        box-shadow: 0 2px 8px rgba(37, 99, 235, 0.35) !important;
      }
      html.kv2-minimal-ui.kv2-dark-mode .kv2-hub-tab-btn.active {
        background: #27272a !important;
        color: #ffffff !important;
        border: 1px solid #52525b !important;
        box-shadow: none !important;
      }
      /* 2 thẻ chọn OFF PHÉP & Đăng Ký OFF — CHỐNG NỀN TRẮNG CHỮ TRẮNG TÀNG HÌNH! */
      html.kv2-dark-mode .kv2-hub-mode-card {
        background: #111827 !important;
        border-color: #334155 !important;
        color: #f1f5f9 !important;
      }
      html.kv2-dark-mode .kv2-hub-mode-card.is-blue {
        background: rgba(37, 99, 235, 0.22) !important;
        border-color: #3b82f6 !important;
        color: #f8fafc !important;
      }
      html.kv2-dark-mode .kv2-hub-mode-card.is-green {
        background: rgba(22, 163, 74, 0.22) !important;
        border-color: #22c55e !important;
        color: #f8fafc !important;
      }
      html.kv2-dark-mode .kv2-hub-mode-card.is-red {
        background: rgba(220, 38, 38, 0.22) !important;
        border-color: #ef4444 !important;
        color: #f8fafc !important;
      }
      html.kv2-dark-mode .kv2-hub-mode-card .text-muted,
      html.kv2-dark-mode .kv2-hub-mode-card .text-secondary,
      html.kv2-dark-mode .kv2-hub-mode-card .small {
        color: #cbd5e1 !important;
      }
      html.kv2-dark-mode .kv2-hub-mode-card .text-success { color: #4ade80 !important; }
      html.kv2-dark-mode .kv2-hub-mode-card .text-danger { color: #fca5a5 !important; }
      html.kv2-dark-mode .kv2-hub-mode-card .text-primary { color: #60a5fa !important; }
      /* Ô chọn ngày tuần hiện tại & chọn nhiều ngày */
      html.kv2-dark-mode .kv2-curweek-pill {
        background: #111827 !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
      }
      html.kv2-dark-mode .kv2-curweek-pill.is-today {
        background: rgba(37, 99, 235, 0.24) !important;
        border-color: #3b82f6 !important;
        color: #93c5fd !important;
      }
      html.kv2-dark-mode .kv2-curweek-pill.is-more-btn {
        background: rgba(37, 99, 235, 0.16) !important;
        border-color: #60a5fa !important;
        color: #93c5fd !important;
      }
      html.kv2-dark-mode .kv2-curweek-pill.is-more-btn.is-open {
        background: #2563eb !important;
        border-color: #60a5fa !important;
        color: #ffffff !important;
      }
      html.kv2-dark-mode .kv2-curweek-pill.is-beyond {
        background: rgba(245, 158, 11, 0.18) !important;
        border-color: #f59e0b !important;
        color: #fcd34d !important;
      }
      html.kv2-dark-mode .kv2-curweek-pill.is-picked {
        background: #dc2626 !important;
        border-color: #fca5a5 !important;
        color: #ffffff !important;
        box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.4) !important;
      }
      html.kv2-dark-mode .kv2-curweek-pill.is-picked-phep {
        background: #16a34a !important;
        border-color: #86efac !important;
        color: #ffffff !important;
        box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.4) !important;
      }
      html.kv2-dark-mode .kv2-multi-day-chip {
        background: rgba(220, 38, 38, 0.26) !important;
        color: #fecaca !important;
        border-color: rgba(248, 113, 113, 0.6) !important;
      }
      html.kv2-dark-mode .kv2-multi-day-chip.is-phep {
        background: rgba(22, 163, 74, 0.26) !important;
        color: #bbf7d0 !important;
        border-color: rgba(74, 222, 128, 0.6) !important;
      }
      html.kv2-dark-mode .kv2-hub-off-pill {
        background: #111827 !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
      }
      html.kv2-dark-mode .kv2-hub-off-pill.active {
        background: rgba(2, 132, 199, 0.28) !important;
        border-color: #38bdf8 !important;
        color: #e0f2fe !important;
      }
      html.kv2-dark-mode .kv2-hub-day-tile.is-free { background: rgba(22, 163, 74, 0.16) !important; border-color: rgba(74, 222, 128, 0.45) !important; color: #bbf7d0 !important; }
      html.kv2-dark-mode .kv2-hub-day-tile.is-busy { background: rgba(245, 158, 11, 0.18) !important; border-color: rgba(251, 191, 36, 0.5) !important; color: #fde68a !important; }
      html.kv2-dark-mode .kv2-hub-day-tile.is-mine { background: rgba(37, 99, 235, 0.22) !important; border-color: rgba(96, 165, 250, 0.55) !important; color: #bfdbfe !important; }
      html.kv2-dark-mode .kv2-hub-day-tile.is-holiday { background: rgba(139, 92, 246, 0.2) !important; border-color: rgba(167, 139, 250, 0.5) !important; color: #ddd6fe !important; }
      html.kv2-dark-mode .kv2-hub-day-tile.is-selected { background: #2563eb !important; border-color: #93c5fd !important; color: #ffffff !important; }
      html.kv2-dark-mode .kv2-grp-day-tile { background: #111827 !important; border-color: #334155 !important; color: #e2e8f0 !important; }
      html.kv2-dark-mode .kv2-grp-day-tile.is-hot { background: rgba(220, 38, 38, 0.22) !important; border-color: rgba(248, 113, 113, 0.55) !important; color: #fecaca !important; }
      html.kv2-dark-mode .kv2-grp-sticky { background: #111827 !important; border-right-color: #334155 !important; color: #f1f5f9 !important; }
      html.kv2-dark-mode .kv2-grp-tbl tbody tr.table-primary .kv2-grp-sticky { background: rgba(37, 99, 235, 0.28) !important; color: #ffffff !important; }
      html.kv2-dark-mode .kv2-dup-alert-box { background: rgba(220, 38, 38, 0.18) !important; border-color: #f87171 !important; color: #fecaca !important; }
      /* Bảng lịch tháng khi bấm "..." trong Dark Mode */
      html.kv2-dark-mode .kv2-rcal-month-pill { background: #18181b !important; border-color: #475569 !important; color: #cbd5e1 !important; }
      html.kv2-dark-mode .kv2-rcal-month-pill.active { background: #2563eb !important; border-color: #3b82f6 !important; color: #ffffff !important; }
      html.kv2-dark-mode .kv2-rcal-card { background: #111827 !important; border-color: #334155 !important; }
      html.kv2-dark-mode .kv2-rcal-table tbody td { border-bottom-color: #1e293b !important; color: #e2e8f0 !important; }
      html.kv2-dark-mode .kv2-rcal-week-col { background: #111827 !important; border-right-color: #334155 !important; color: #f1f5f9 !important; }
      html.kv2-dark-mode .kv2-rcal-table tbody tr.is-cur-week td,
      html.kv2-dark-mode .kv2-rcal-table tbody tr.is-cur-week td.kv2-rcal-week-col { background: rgba(37, 99, 235, 0.2) !important; }
      html.kv2-dark-mode .kv2-rcal-table tbody tr.is-next-week td,
      html.kv2-dark-mode .kv2-rcal-table tbody tr.is-next-week td.kv2-rcal-week-col { background: rgba(22, 163, 74, 0.16) !important; }
      html.kv2-dark-mode .kv2-rcal-day-btn { background: #1e293b !important; border-color: #475569 !important; color: #f1f5f9 !important; }
      html.kv2-dark-mode .kv2-rcal-day-btn.is-special { background: rgba(234, 179, 8, 0.22) !important; border-color: #f59e0b !important; color: #fde68a !important; }

      /* ==================== CỔNG THÔNG BÁO BẮT BUỘC ĐĂNG KÝ LỊCH OFF TUẦN SAU (T5-T7) ==================== */
      @keyframes kv2WkGatePulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.55); }
        50% { box-shadow: 0 0 0 8px rgba(34, 197, 94, 0); }
      }
      #modalBatBuocDangKyOffTuanSau {
        position: fixed;
        inset: 0;
        z-index: 9999978;
        display: none;
        align-items: center;
        justify-content: center;
        padding: max(16px, env(safe-area-inset-top)) 14px max(16px, env(safe-area-inset-bottom));
        background: rgba(15, 23, 42, 0.86);
        backdrop-filter: blur(6px);
        -webkit-backdrop-filter: blur(6px);
        overflow-y: auto;
      }
      .kv2-wk-gate-card {
        width: 100%;
        max-width: 430px;
        background: #ffffff;
        color: #0f172a;
        border-radius: 22px;
        overflow: hidden;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
        border: 1.5px solid #cbd5e1;
      }
      .kv2-wk-gate-head {
        background: linear-gradient(135deg, #0f172a 0%, #1d4ed8 58%, #0f766e 100%);
        color: #ffffff;
        padding: 18px 18px 16px;
        text-align: center;
      }
      .kv2-wk-gate-live-pill {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        background: rgba(22, 163, 74, 0.22);
        border: 1px solid rgba(134, 239, 172, 0.65);
        color: #dcfce7;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.3px;
        padding: 4px 12px;
        border-radius: 999px;
      }
      .kv2-wk-gate-live-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #4ade80;
        animation: kv2WkGatePulse 1.6s infinite;
      }
      .kv2-wk-gate-body {
        padding: 16px 18px 18px;
      }
      .kv2-wk-gate-info {
        background: #f8fafc;
        border: 1.5px solid #e2e8f0;
        border-radius: 14px;
        padding: 11px 13px;
        font-size: 12.5px;
      }
      .kv2-wk-gate-cta {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        width: 100%;
        border: 0;
        border-radius: 14px;
        padding: 13px 16px;
        font-size: 14px;
        font-weight: 800;
        color: #ffffff;
        background: linear-gradient(135deg, #2563eb 0%, #0f766e 100%);
        box-shadow: 0 10px 24px rgba(37, 99, 235, 0.35);
        cursor: pointer;
        transition: transform .15s, box-shadow .15s;
      }
      .kv2-wk-gate-cta:active { transform: scale(0.985); }
      .kv2-wk-gate-push-box {
        margin-top: 10px;
        padding: 9px 11px;
        border-radius: 12px;
        background: #fffbeb;
        border: 1px solid #fcd34d;
        color: #92400e;
        font-size: 11.5px;
      }
      .kv2-mandatory-pinned-bar {
        border-radius: 12px;
        padding: 9px 12px;
        background: linear-gradient(135deg, #fef2f2 0%, #fffbeb 100%);
        border: 1.5px solid #f59e0b;
        color: #7c2d12;
        font-size: 11.5px;
      }
      html.kv2-dark-mode .kv2-wk-gate-card {
        background: #0f172a !important;
        color: #f8fafc !important;
        border-color: #334155 !important;
      }
      html.kv2-dark-mode .kv2-wk-gate-info {
        background: #1e293b !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
      }
      html.kv2-dark-mode .kv2-wk-gate-info .text-muted { color: #94a3b8 !important; }
      html.kv2-dark-mode .kv2-wk-gate-info .text-dark { color: #f8fafc !important; }
      html.kv2-dark-mode .kv2-wk-gate-push-box {
        background: rgba(245, 158, 11, 0.16) !important;
        border-color: rgba(251, 191, 36, 0.5) !important;
        color: #fde68a !important;
      }
      html.kv2-dark-mode .kv2-mandatory-pinned-bar {
        background: rgba(245, 158, 11, 0.16) !important;
        border-color: #f59e0b !important;
        color: #fde68a !important;
      }

      /* ==================== CẢNH BÁO RÕ RÀNG KHI FTE YÊU CẦU ĐỔI NGÀY OFF (TRÁNH ĐK THÊM ĐƠN) ==================== */
      #modalCanhBaoYeuCauDoiNgayOffRider {
        position: fixed;
        inset: 0;
        z-index: 9999979;
        display: none;
        align-items: center;
        justify-content: center;
        padding: max(16px, env(safe-area-inset-top)) 14px max(16px, env(safe-area-inset-bottom));
        background: rgba(15, 23, 42, 0.86);
        backdrop-filter: blur(6px);
        -webkit-backdrop-filter: blur(6px);
        overflow-y: auto;
      }
      .kv2-chg-off-card {
        width: 100%;
        max-width: 440px;
        background: #ffffff;
        color: #0f172a;
        border-radius: 22px;
        overflow: hidden;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
        border: 1.5px solid #f59e0b;
      }
      .kv2-chg-off-head {
        background: linear-gradient(135deg, #b45309 0%, #dc2626 100%);
        color: #ffffff;
        padding: 16px 18px;
        text-align: center;
      }
      .kv2-chg-off-warn-nodup {
        background: #fef2f2;
        border: 1.5px solid #fca5a5;
        color: #991b1b;
        border-radius: 12px;
        padding: 9px 12px;
        font-size: 12px;
        line-height: 1.42;
      }
      .kv2-chg-off-reqbox {
        background: #fffbeb;
        border: 1.5px solid #fcd34d;
        color: #78350f;
        border-radius: 13px;
        padding: 11px 13px;
        font-size: 12.5px;
        line-height: 1.45;
      }
      .kv2-chg-off-cta-primary {
        display: flex; align-items: center; justify-content: center; gap: 8px;
        width: 100%; border: 0; border-radius: 13px; padding: 13px 14px;
        font-size: 14px; font-weight: 800; color: #ffffff;
        background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
        box-shadow: 0 8px 22px rgba(37, 99, 235, 0.32); cursor: pointer;
      }
      .kv2-chg-off-cta-skip {
        display: flex; align-items: center; justify-content: center; gap: 8px;
        width: 100%; border: 1.5px solid #dc2626; border-radius: 13px; padding: 11px 14px;
        font-size: 13px; font-weight: 800; color: #b91c1c; background: #fef2f2;
        cursor: pointer; margin-top: 9px;
      }
      html.kv2-dark-mode .kv2-chg-off-card { background: #0f172a !important; color: #f8fafc !important; border-color: #f59e0b !important; }
      html.kv2-dark-mode .kv2-chg-off-warn-nodup { background: rgba(220, 38, 38, 0.2) !important; border-color: #f87171 !important; color: #fecaca !important; }
      html.kv2-dark-mode .kv2-chg-off-reqbox { background: rgba(245, 158, 11, 0.16) !important; border-color: rgba(251, 191, 36, 0.5) !important; color: #fde68a !important; }
      html.kv2-dark-mode .kv2-chg-off-cta-skip { background: rgba(220, 38, 38, 0.16) !important; border-color: #f87171 !important; color: #fecaca !important; }
    `;
    document.head.appendChild(style);
  }

  const state = {
    activeTab: 'week',         // week | special | swap | history
    weekMode: 'OFF',           // OFF | FULL
    selectedWeekIsos: [],
    specialMode: 'DOT_XUAT',  // Mặc định mở thẳng ô "📝 Đăng Ký OFF" (DOT_XUAT | PHEP)
    specialSubType: 'OFF',     // OFF | OFF PICK | OFF DELI
    specialSelectedIsos: [],   // Danh sách ngày chọn theo ô (1 hoặc nhiều ngày đều dùng chung!)
    specialShowMoreAfterWeek: false, // Trạng thái mở modal lịch tháng theo tuần khi bấm "..."
    calModalMonth: '',               // Tháng đang lọc trong modal lịch tháng ("ALL" hoặc "1".."12")
    swapSubMode: 'ONE_WAY',    // ONE_WAY | TWO_WAY | CANCEL
    selectedOldOffDdMm: '',
    holidayDdMmSet: new Set(),
    activeMonthDetail: null,   // null | 'PREV' | 'CURR'
    groupWeekMode: 'THIS',     // THIS | NEXT
    groupDayFilter: '',        // '' hoặc dd/mm
    groupStatusFilter: 'ALL',  // ALL | OFF | PENDING | FULL
    groupPendingCache: [],
    mandatoryGateRequired: false,
    workingInsideMandatoryNextWeek: false,
    mandatoryCompletedForWeekKey: '',
    demoTempBypassWeekKey: '',
    currentNextWeekKey: '',
    lastMandatoryCheckTs: 0,
    mandatoryCheckingInFlight: false
  };

  function detectNextWeekHolidays(days) {
    const out = new Set();
    const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
    const dhList = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);
    if (rdList.length < 20 || dhList.length === 0 || !Array.isArray(days)) return out;
    days.forEach(d => {
      const dh = dhList.find(x => String(x.date || '').startsWith(d.dateStr));
      if (!dh) return;
      let offCnt = 0;
      rdList.forEach(r => {
        if (String(r.dailySchedule?.[dh.date] || '').toLowerCase().includes('off')) offCnt++;
      });
      if ((offCnt / rdList.length) >= 0.85) out.add(d.dateStr);
    });
    return out;
  }

  function extractDdMmTokens(txt) {
    const out = [];
    const re = /(\d{1,2})\/(\d{1,2})/g;
    let m;
    while ((m = re.exec(String(txt || ''))) !== null) {
      out.push(`${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`);
    }
    return [...new Set(out)];
  }

  // Kiểm tra trùng đơn CỦA CHÍNH RIDER (cả đơn đang Chờ duyệt / Yêu cầu bổ sung / Đã duyệt) để tránh chồng task!
  function kiemTraTrungDonCuaToi(isoList, { isFullWeek = false, weekDays = null } = {}) {
    const reqs = Array.isArray(window._lastRiderMyRequestsList) ? window._lastRiderMyRequestsList : [];
    const activeReqs = reqs.filter(r => {
      const st = String(r.trangThai || 'Chờ duyệt').toLowerCase();
      return !st.includes('từ chối') && !st.includes('hủy');
    });

    if (isFullWeek) {
      const days = Array.isArray(weekDays) ? weekDays : ((typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : []);
      const wkSet = new Set(days.map(d => d.dateStr));
      const hits = [];
      activeReqs.forEach(r => {
        const blob = `${r.ngayNghi || ''} ${r.lyDo || ''}`;
        const toks = extractDdMmTokens(blob);
        const isRowFull = /full/i.test(blob);
        if (toks.some(t => wkSet.has(t))) {
          hits.push({
            ddmm: isRowFull ? 'FULL tuần sau' : toks.filter(t => wkSet.has(t)).join(', '),
            trangThai: r.trangThai || 'Chờ duyệt',
            timestamp: r.timestamp || '',
            rowIndex: r.rowIndex,
            isPending: String(r.trangThai || 'Chờ duyệt').toLowerCase().includes('chờ') || String(r.trangThai || '').toLowerCase().includes('bổ sung')
          });
        }
      });
      return { hasDup: hits.length > 0, allPendingExact: hits.some(h => h.isPending), hits, dupIsos: [] };
    }

    const reqByDdMm = new Map(); // dd/mm -> { ddmm, trangThai, timestamp, rowIndex, isPending }
    activeReqs.forEach(r => {
      const nn = String(r.ngayNghi || '').trim();
      const ld = String(r.lyDo || '').trim();
      if (/^full/i.test(nn) || /\[làm full\]/i.test(ld) || /^hủy off/i.test(nn)) return;
      const stRaw = String(r.trangThai || 'Chờ duyệt').trim();
      const stLow = stRaw.toLowerCase();
      const isPending = stLow.includes('chờ') || stLow.includes('bổ sung');

      // Xử lý cả dạng "DD/MM đến DD/MM" và dạng liệt kê "DD/MM, DD/MM"
      let dates = extractDdMmTokens(nn);
      const rangeMatch = nn.match(/(\d{1,2})\/(\d{1,2})\s*(?:đến|->|→|-)\s*(\d{1,2})\/(\d{1,2})/i);
      if (rangeMatch) {
        const y = new Date().getFullYear();
        const d1 = new Date(y, parseInt(rangeMatch[2], 10) - 1, parseInt(rangeMatch[1], 10));
        const d2 = new Date(y, parseInt(rangeMatch[4], 10) - 1, parseInt(rangeMatch[3], 10));
        if (d2 < d1) d2.setFullYear(y + 1);
        const cur = new Date(d1);
        let guard = 0;
        while (cur <= d2 && guard < 31) {
          dates.push(`${String(cur.getDate()).padStart(2, '0')}/${String(cur.getMonth() + 1).padStart(2, '0')}`);
          cur.setDate(cur.getDate() + 1);
          guard++;
        }
        dates = [...new Set(dates)];
      }
      dates.forEach(ddmm => {
        if (!reqByDdMm.has(ddmm) || isPending) {
          reqByDdMm.set(ddmm, { ddmm, trangThai: stRaw, timestamp: r.timestamp || '', rowIndex: r.rowIndex, isPending });
        }
      });
    });

    const hits = [];
    const dupIsos = [];
    const seen = new Set();
    (isoList || []).forEach(iso => {
      const ddmm = isoToDdMm(iso);
      if (!ddmm || seen.has(ddmm)) return;
      if (reqByDdMm.has(ddmm)) {
        seen.add(ddmm);
        hits.push({ ...reqByDdMm.get(ddmm), iso });
        dupIsos.push(iso);
      }
    });

    const allPendingExact = (isoList || []).length > 0 && dupIsos.length === isoList.length && hits.every(h => h.isPending);
    return { hasDup: hits.length > 0, allPendingExact, hits, dupIsos };
  }

  function getMyUpcomingOffs(rid) {
    const rd = getMyRiderRecord(rid);
    const dhList = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);
    const out = [];
    if (!rd || !rd.dailySchedule || dhList.length === 0) return out;
    const now = new Date();
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    dhList.forEach(dh => {
      const val = String(rd.dailySchedule[dh.date] || '').trim();
      if (!val.toLowerCase().includes('off')) return;
      const m = String(dh.date || '').match(/(\d{1,2})[\/\-](\d{1,2})/);
      if (!m) return;
      const dNum = parseInt(m[1], 10);
      const mNum = parseInt(m[2], 10);
      let yNum = now.getFullYear();
      if (now.getMonth() >= 10 && mNum <= 2) yNum += 1;
      else if (now.getMonth() <= 1 && mNum >= 11) yNum -= 1;
      const dtMs = new Date(yNum, mNum - 1, dNum).getTime();
      if (dtMs >= todayMid) {
        const ddmm = `${String(dNum).padStart(2, '0')}/${String(mNum).padStart(2, '0')}`;
        const thuShort = String(dh.thu || '').replace('Thứ ', 'T').replace('Chủ nhật', 'CN');
        out.push({ ddmm, thu: thuShort, label: `${thuShort} (${ddmm})`, raw: val });
      }
    });
    return out;
  }

  function computeMonthlyOffStats(rid) {
    const rd = getMyRiderRecord(rid);
    const dhList = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);
    const now = new Date();
    const curM = now.getMonth() + 1;
    const prevM = curM === 1 ? 12 : curM - 1;
    const curMonthList = [];
    const prevMonthList = [];
    const thisWeekOffs = [];
    const nextWeekOffs = [];

    if (rd && rd.dailySchedule) {
      const todayStr = `${String(now.getDate()).padStart(2, '0')}/${String(curM).padStart(2, '0')}`;
      let startIdx = dhList.findIndex(d => String(d.date || '').includes(todayStr));
      if (startIdx === -1) startIdx = Math.max(0, dhList.findIndex(d => /(thứ\s*2|t2)/i.test(String(d.thu || ''))));
      else while (startIdx > 0 && !/(thứ\s*2|t2)/i.test(String(dhList[startIdx].thu || ''))) startIdx--;
      const datesThis = dhList.slice(startIdx, startIdx + 7).map(d => d.date);
      const datesNext = dhList.slice(startIdx + 7, startIdx + 14).map(d => d.date);

      Object.keys(rd.dailySchedule).forEach(dateStr => {
        const rawVal = String(rd.dailySchedule[dateStr] || '').trim();
        if (!rawVal.toLowerCase().includes('off')) return;
        const dh = dhList.find(x => x.date === dateStr);
        const thu = dh ? String(dh.thu || '').replace('Thứ ', 'T').replace('Chủ nhật', 'CN') : '';
        const ddmm = dateStr.slice(0, 5);
        const item = { dateStr, ddmm, thu, raw: rawVal };
        const p = dateStr.split('/');
        if (p.length >= 2) {
          const m = parseInt(p[1], 10);
          if (m === curM) curMonthList.push(item);
          if (m === prevM) prevMonthList.push(item);
        }
        if (datesThis.includes(dateStr)) thisWeekOffs.push(item);
        if (datesNext.includes(dateStr)) nextWeekOffs.push(item);
      });
    }
    return {
      curM, prevM,
      cntCur: curMonthList.length,
      cntPrev: prevMonthList.length,
      curMonthList, prevMonthList,
      thisWeekOffs, nextWeekOffs
    };
  }

  function ensureOffCenterPageDOM() {
    injectHubStyles();
    const root = document.getElementById('riderOffCenterRoot');
    if (!root || document.getElementById('hubOffCenterBuilt')) return root;

    root.innerHTML = `
      <div id="hubOffCenterBuilt" class="kv2-off-page-wrap pb-4">
        <!-- HEADER CHÍNH CỦA TRANG RIÊNG LỊCH OFF & LỊCH THÁNG -->
        <div class="kv2-off-hero mb-3">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div style="min-width:0;">
              <div class="fw-bold d-flex align-items-center gap-2" style="font-size:1.02rem;">
                <i class="bi bi-calendar2-check-fill text-warning"></i>
                <span>TRUNG TÂM LỊCH OFF &amp; LỊCH THÁNG</span>
              </div>
              <div class="small opacity-85 text-truncate mt-1" id="hubHeaderSubRider" style="font-size:11.5px;">Đang tải dữ liệu lịch OFF...</div>
            </div>
            <div class="d-flex align-items-center gap-2 flex-shrink-0">
              <span class="badge bg-success py-1 px-2" id="hubHeaderPortalBadge" style="font-size:10.5px;">...</span>
              <button type="button" class="kv2-help-btn" onclick="if(typeof moModalHuongDanRider==='function') moModalHuongDanRider();" title="Hướng dẫn quy định OFF">?</button>
            </div>
          </div>
        </div>

        <!-- KHỐI 1: LỊCH THÁNG & TUẦN (GỘP CHUNG NGAY ĐẦU TRANG — BẤM XEM NGÀY & LÍ DO) -->
        <div class="card border-0 shadow-sm rounded-4 p-3 mb-3 bg-white">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="fw-bold text-dark" style="font-size:12.5px;"><i class="bi bi-calendar3 text-danger me-1"></i>CHI TIẾT LỊCH OFF CỦA BẠN</span>
            <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" style="font-size:10.5px;" onclick="window.toggleThuGonLichThangHub(this)">
              <i class="bi bi-chevron-up"></i> Thu gọn
            </button>
          </div>
          <div id="hubBodyLichThangWrap">
            <div class="row g-2 mb-2 text-center">
              <div class="col-6">
                <div id="hubCardPrevMonth" class="kv2-month-stat-card shadow-sm" onclick="window.xemChiTietThangTrongHub('PREV')">
                  <div class="small fw-bold text-muted" id="hubLblPrevMonth">Tháng Trước</div>
                  <div class="fs-3 fw-bold text-dark font-monospace lh-sm my-1" id="hubValPrevMonth">0</div>
                  <div class="text-primary fw-semibold" style="font-size:10.5px;"><i class="bi bi-eye me-1"></i>Bấm xem ngày &amp; lí do</div>
                </div>
              </div>
              <div class="col-6">
                <div id="hubCardCurrMonth" class="kv2-month-stat-card is-curr shadow-sm" onclick="window.xemChiTietThangTrongHub('CURR')">
                  <div class="small fw-bold text-danger" id="hubLblCurMonth">Tháng Này</div>
                  <div class="fs-3 fw-bold text-danger font-monospace lh-sm my-1" id="hubValCurMonth">0</div>
                  <div class="text-danger fw-semibold" style="font-size:10.5px;"><i class="bi bi-eye me-1"></i>Bấm xem ngày &amp; lí do</div>
                </div>
              </div>
            </div>

            <!-- Khung xổ chi tiết từng ngày OFF & lí do của tháng đang bấm -->
            <div id="hubBoxChiTietThang" class="border rounded-3 p-2 bg-light mb-2 d-none" style="font-size:12px;"></div>

            <!-- 2 dòng tóm tắt Tuần Này & Tuần Sau -->
            <div class="row g-2">
              <div class="col-12 col-md-6">
                <div class="border rounded-3 p-2 bg-light h-100">
                  <div class="fw-bold text-primary mb-1" style="font-size:11.5px;"><i class="bi bi-calendar2-week me-1"></i>Lịch OFF Tuần Này:</div>
                  <div id="hubOffTuanNayInline" class="small fw-semibold text-dark">Đang tải...</div>
                </div>
              </div>
              <div class="col-12 col-md-6">
                <div class="border rounded-3 p-2 bg-light h-100">
                  <div class="fw-bold text-success mb-1" style="font-size:11.5px;"><i class="bi bi-calendar2-week me-1"></i>Lịch OFF Tuần Sau:</div>
                  <div id="hubOffTuanSauInline" class="small fw-semibold text-dark">Đang tải...</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- KHỐI 2: 4 TAB ĐĂNG KÝ / PHÉP-GẤP / ĐỔI-HỦY / ĐƠN CỦA TÔI -->
        <div class="card border-0 shadow-sm rounded-4 overflow-hidden bg-white">
          <div class="p-2 px-3 bg-white border-bottom sticky-top" style="z-index: 5;">
            <div class="kv2-hub-tabs">
              <button type="button" class="kv2-hub-tab-btn active" id="hubTabBtn_special" onclick="window.chuyenTabTrungTamOff('special')">
                📝 ĐK OFF
              </button>
              <button type="button" class="kv2-hub-tab-btn" id="hubTabBtn_week" onclick="window.chuyenTabTrungTamOff('week')">
                📅 Tuần sau
              </button>
              <button type="button" class="kv2-hub-tab-btn" id="hubTabBtn_group" onclick="window.chuyenTabTrungTamOff('group')">
                👥 Nhóm
              </button>
              <button type="button" class="kv2-hub-tab-btn" id="hubTabBtn_swap" onclick="window.chuyenTabTrungTamOff('swap')">
                ⇄ Đổi/Hủy
                <span class="kv2-hub-tab-dot d-none" id="hubDotSwap"></span>
              </button>
              <button type="button" class="kv2-hub-tab-btn" id="hubTabBtn_history" onclick="window.chuyenTabTrungTamOff('history')">
                📜 Đơn <span id="hubCntHistoryTab"></span>
                <span class="kv2-hub-tab-dot d-none" id="hubDotHistory"></span>
              </button>
            </div>
          </div>

          <div class="p-3 bg-light">
            <!-- CẢNH BÁO GHIM KHI CÓ ĐƠN BỊ YÊU CẦU ĐỔI NGÀY OFF / BỔ SUNG (TRÁNH RIDER GỬI THÊM ĐƠN MỚI) -->
            <div id="hubPendingChangeDateWarnBar" class="d-none mb-2"></div>

            <!-- ==================== TAB 2 MỚI: TỔNG QUAN LỊCH OFF TUẦN CỦA NHÓM ==================== -->
            <div id="hubPane_group" class="d-none">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div class="btn-group btn-group-sm shadow-sm">
                  <button type="button" class="btn btn-primary fw-bold px-2" id="hubGrpBtnThis" style="font-size:11px;" onclick="window.doiTuanTongQuanNhomHub('THIS')">Tuần này</button>
                  <button type="button" class="btn btn-outline-primary bg-white fw-bold px-2" id="hubGrpBtnNext" style="font-size:11px;" onclick="window.doiTuanTongQuanNhomHub('NEXT')">Tuần sau</button>
                </div>
                <div class="d-flex align-items-center gap-1">
                  <span class="badge bg-info-subtle text-primary border" id="hubGrpTitleBadge" style="font-size:10.5px;">Nhóm của tôi</span>
                  <button type="button" class="btn btn-xs btn-outline-secondary bg-white py-0 px-2" style="font-size:10.5px;" onclick="window.napTabTongQuanNhomHub(true)" title="Làm mới dữ liệu nhóm">
                    <i class="bi bi-arrow-clockwise"></i>
                  </button>
                </div>
              </div>

              <!-- 7 ô đếm nhanh số Rider OFF từng ngày (bấm để lọc) -->
              <div id="hubGrpDaySummaryStrip" class="d-grid mb-2" style="grid-template-columns:repeat(7,minmax(0,1fr)); gap:4px;"></div>

              <!-- Lọc nhanh tên / trạng thái -->
              <div class="d-flex flex-wrap align-items-center gap-1 mb-2">
                <input type="text" id="hubGrpSearchInp" class="form-control form-control-sm flex-grow-1" style="min-width:140px; font-size:11.5px;" placeholder="🔍 Tìm tên Rider, phường..." oninput="window.renderBangTongQuanNhomHub()">
                <div class="btn-group btn-group-sm">
                  <button type="button" class="btn btn-dark py-0 px-2 fw-bold" id="hubGrpFilt_ALL" style="font-size:10px;" onclick="window.datLocTrangThaiNhomHub('ALL')">Tất cả</button>
                  <button type="button" class="btn btn-outline-danger bg-white py-0 px-2 fw-bold" id="hubGrpFilt_OFF" style="font-size:10px;" onclick="window.datLocTrangThaiNhomHub('OFF')">Có OFF</button>
                  <button type="button" class="btn btn-outline-warning text-dark bg-white py-0 px-2 fw-bold" id="hubGrpFilt_PENDING" style="font-size:10px;" onclick="window.datLocTrangThaiNhomHub('PENDING')">Chờ</button>
                  <button type="button" class="btn btn-outline-success bg-white py-0 px-2 fw-bold" id="hubGrpFilt_FULL" style="font-size:10px;" onclick="window.datLocTrangThaiNhomHub('FULL')">FULL</button>
                </div>
              </div>

              <div class="bg-white border rounded-3 shadow-sm overflow-hidden">
                <div class="table-responsive" style="max-height: 46vh;">
                  <table class="table table-sm table-bordered table-hover text-center mb-0 kv2-grp-tbl">
                    <thead class="table-dark sticky-top" id="hubGrpTableHead"></thead>
                    <tbody id="hubGrpTableBody">
                      <tr><td class="py-4 text-muted">Đang tải tổng quan lịch OFF nhóm...</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-1 mt-2" style="font-size:10px;">
                <div class="d-flex flex-wrap gap-2">
                  <span><span class="badge bg-danger">OFF</span> Đã chốt Sheet</span>
                  <span><span class="badge bg-warning text-dark">Chờ</span> Đang chờ duyệt</span>
                  <span><span class="badge bg-success">FULL</span> ĐK làm full tuần</span>
                </div>
                <span class="text-muted fw-semibold" id="hubGrpFooterSummary"></span>
              </div>
            </div>

            <!-- ==================== TAB 1: LỊCH TUẦN SAU & LÀM FULL ==================== -->
            <div id="hubPane_week">
              <div id="hubMandatoryNextWeekBanner" class="kv2-mandatory-pinned-bar mb-2 d-none">
                <div class="d-flex align-items-start gap-2">
                  <i class="bi bi-shield-exclamation fs-5 text-danger flex-shrink-0"></i>
                  <div>
                    <div class="fw-bold text-danger">BẮT BUỘC HOÀN TẤT ĐĂNG KÝ LỊCH OFF / FULL TUẦN SAU</div>
                    <div>Cổng đăng ký tuần sau đang mở (Thứ 5 → 23:59 Thứ 7). Hãy chọn <b>ngày OFF</b> hoặc <b>Làm FULL tuần</b> bên dưới và bấm <b>Gửi</b> để mở khóa toàn bộ App!</div>
                  </div>
                </div>
              </div>
              <div id="hubWeekPortalAlert" class="alert alert-success py-2 px-3 small mb-2" style="border-radius:10px; font-size:11.5px;"></div>

              <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
                <div class="small fw-bold text-dark">Tuần sau: <span class="text-primary font-monospace" id="hubWeekRangeTxt">--/-- → --/--</span></div>
                <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:11px;" onclick="window.chuyenTabTrungTamOff('group', { groupWeek: 'NEXT' })">
                  <i class="bi bi-people-fill me-1"></i>Xem lịch nhóm
                </button>
              </div>

              <!-- Chọn nhanh: Chọn ngày OFF vs Làm FULL tuần -->
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <div class="kv2-hub-mode-card is-blue text-center" id="hubWkModeOffCard" onclick="window.chonCheDoTuanSauHub('OFF')">
                    <div class="fw-bold text-primary" style="font-size:12px;">📅 Chọn ngày OFF</div>
                    <div class="text-muted" style="font-size:10px;">Chuẩn 1 ngày / tuần</div>
                  </div>
                </div>
                <div class="col-6">
                  <div class="kv2-hub-mode-card text-center" id="hubWkModeFullCard" onclick="window.chonCheDoTuanSauHub('FULL')">
                    <div class="fw-bold text-success" style="font-size:12px;">💚 Làm FULL tuần</div>
                    <div class="text-muted" style="font-size:10px;">0 ngày OFF • Ghi Log FULL</div>
                  </div>
                </div>
              </div>

              <!-- Cảnh báo trùng đơn của chính mình (tránh chồng task!) -->
              <div id="hubWeekDupSelfBox" class="kv2-dup-alert-box mb-2 d-none"></div>

              <!-- KHUNG CHỌN NGÀY OFF TUẦN SAU -->
              <div id="hubWeekOffFields">
                <div class="d-flex justify-content-between align-items-center mb-1" style="font-size:10.5px;">
                  <span class="text-muted">Chạm chọn ngày nghỉ (xanh = trống, cam = đã có đồng đội):</span>
                  <span class="badge bg-primary-subtle text-primary border" id="hubWeekScopeBadge" style="font-size:9.5px;">...</span>
                </div>
                <div id="hubWeekDayGrid" class="kv2-hub-week-grid mb-2">
                  <div class="text-center text-muted small py-3" style="grid-column: 1 / -1;">Đang tải slot tuần sau...</div>
                </div>

                <!-- Hộp cảnh báo trùng slot đồng đội (vẫn cho gửi kèm xác nhận) -->
                <div id="hubWeekConflictBox" class="alert alert-warning border-warning p-2 mb-2 d-none" style="border-radius:10px; font-size:11.5px;">
                  <div class="fw-bold text-danger" id="hubWeekConflictTitle"></div>
                  <div class="text-dark mt-1" style="font-size:11px;">Hệ thống <b>vẫn ghi nhận đơn</b> để FTE xem xét — vui lòng ghi rõ lý do &amp; đính kèm bằng chứng (nếu có).</div>
                  <div class="form-check mt-1 mb-0">
                    <input class="form-check-input" type="checkbox" id="hubChkConfirmConflict" checked>
                    <label class="form-check-label fw-bold text-dark" for="hubChkConfirmConflict" style="font-size:11px;">Tôi xác nhận vẫn muốn gửi đăng ký trùng slot</label>
                  </div>
                </div>

                <!-- Cảnh báo vượt 1 ngày/tuần -->
                <div id="hubWeekMultiDayWarn" class="alert alert-info py-1 px-2 mb-2 d-none" style="font-size:11px; border-radius:8px;"></div>

                <div class="row g-2 mb-2">
                  <div class="col-5">
                    <label class="form-label fw-bold mb-1" style="font-size:11px;">Loại hình:</label>
                    <select id="hubWeekLoaiOff" class="form-select form-select-sm fw-bold" onchange="window.capNhatCanhBaoFormTuanSauHub()">
                      <option value="OFF">OFF (Cả ngày)</option>
                      <option value="OFF PICK">OFF PICK</option>
                      <option value="OFF DELI">OFF DELI</option>
                      <option value="OFF PHÉP">OFF PHÉP (App)</option>
                    </select>
                  </div>
                  <div class="col-7">
                    <label class="form-label fw-bold mb-1" style="font-size:11px;">Lý do / Ghi chú:</label>
                    <input type="text" id="hubWeekReason" class="form-control form-control-sm" placeholder="VD: Nghỉ tuần theo kế hoạch...">
                  </div>
                </div>

                <div id="hubWeekProofWrap" class="mb-2 p-2 rounded-3 bg-white border d-none">
                  <label class="form-label fw-bold text-danger mb-1" id="hubWeekProofLabel" style="font-size:11px;">
                    <i class="bi bi-camera-fill me-1"></i>Ảnh minh chứng / bằng chứng:
                  </label>
                  <input type="file" id="hubWeekProofFile" class="form-control form-control-sm" accept="image/*">
                </div>
              </div>

              <!-- KHUNG XÁC NHẬN LÀM FULL TUẦN SAU -->
              <div id="hubWeekFullBox" class="d-none">
                <div class="alert alert-success border-success p-3 mb-2" style="border-radius:12px; font-size:12px;">
                  <div class="fw-bold text-success mb-1"><i class="bi bi-heart-fill me-1"></i>Đăng ký đi làm FULL tuần sau</div>
                  <div class="text-dark">Hệ thống sẽ ghi nhận vào <b>Log ĐK làm FULL</b> để FTE nắm quân số (không bị nhắc chưa điền tuần, vẫn nghỉ Lễ chung theo kho nếu có).</div>
                </div>
                <div class="mb-2">
                  <label class="form-label fw-bold mb-1" style="font-size:11px;">Ghi chú thêm (không bắt buộc):</label>
                  <input type="text" id="hubWeekFullNote" class="form-control form-control-sm" placeholder="VD: Tuần sau em chạy full ca...">
                </div>
              </div>

              <button type="button" class="btn btn-primary w-100 fw-bold py-2 shadow-sm" id="hubBtnSubmitWeek" style="border-radius:11px;" onclick="window.guiDangKyTuanSauTuHub()">
                <i class="bi bi-send-fill me-1"></i>Gửi Đăng Ký Lịch Tuần Sau
              </button>
              <div class="text-center mt-2">
                <button type="button" class="btn btn-link btn-sm text-decoration-none p-0 fw-semibold" style="font-size:11.5px;" onclick="window.chuyenTabTrungTamOff('special', { specialMode: 'PHEP' })">
                  🏖️ Đã đăng ký phép năm trên App Rider? Bấm chuyển sang <b>OFF PHÉP</b> →
                </button>
              </div>
            </div>

            <!-- ==================== TAB 1 (MẶC ĐỊNH): ĐĂNG KÝ OFF / OFF PHÉP ==================== -->
            <div id="hubPane_special" class="d-none">
              <div id="hubSpWeeklyShortcutBar" class="d-none alert alert-success border-success py-1 px-2 mb-2 d-flex justify-content-between align-items-center gap-2" style="border-radius:10px; font-size:11px;">
                <span><b>🟢 Cổng ĐK lịch tuần sau (T5–T7) đang MỞ!</b></span>
                <button type="button" class="btn btn-xs btn-success fw-bold py-0 px-2" style="font-size:10.5px;" onclick="window.chuyenTabTrungTamOff('week')">Qua Tuần sau →</button>
              </div>
              <div class="small fw-bold text-dark mb-2">Bước 1: Chọn đúng mục đích nghỉ của bạn</div>
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <div class="kv2-hub-mode-card is-green" id="hubSpCardPhep" onclick="window.chonCheDoSpecialHub('PHEP')">
                    <div class="fw-bold text-success" style="font-size:12px;">🏖️ OFF PHÉP</div>
                    <div class="text-dark mt-1" style="font-size:10px; line-height:1.3;">Đã tạo trên <b>App Rider</b> • <b>Gửi mọi lúc</b>, KHÔNG chờ T5–T7</div>
                  </div>
                </div>
                <div class="col-6">
                  <div class="kv2-hub-mode-card" id="hubSpCardDotXuat" onclick="window.chonCheDoSpecialHub('DOT_XUAT')">
                    <div class="fw-bold text-danger" style="font-size:12px;">📝 Đăng Ký OFF</div>
                    <div class="text-dark mt-1" style="font-size:10px; line-height:1.3;">Đăng ký nghỉ trong tuần, OFF Pick/Deli, nhiều ngày hoặc <b>ngày lẻ</b></div>
                  </div>
                </div>
              </div>

              <div id="hubSpSubTypeWrap" class="mb-2 d-none">
                <div class="small fw-bold text-dark mb-1" style="font-size:11px;">Phạm vi nghỉ:</div>
                <div class="d-flex gap-1">
                  <button type="button" class="btn btn-xs btn-danger fw-bold flex-fill py-1" id="hubSpSub_OFF" onclick="window.chonPhamViSpecialHub('OFF')">OFF Cả ngày</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold flex-fill py-1" id="hubSpSub_PICK" onclick="window.chonPhamViSpecialHub('OFF PICK')">OFF PICK</button>
                  <button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold flex-fill py-1" id="hubSpSub_DELI" onclick="window.chonPhamViSpecialHub('OFF DELI')">OFF DELI</button>
                </div>
              </div>

              <!-- CHỈ 1 KIỂU CHỌN NGÀY DUY NHẤT THEO Ô + Ô "..." HIỆN CÁC NGÀY SAU TUẦN HIỆN TẠI -->
              <div class="bg-white border rounded-3 p-2 px-3 mb-2">
                <div class="d-flex justify-content-between align-items-center flex-wrap gap-1 mb-2">
                  <span class="small fw-bold text-dark" style="font-size:11.5px;">Bước 2: Chạm chọn ngày xin nghỉ (chọn 1 hoặc nhiều ô)</span>
                  <span class="badge bg-light text-secondary border" style="font-size:9.5px;">Tuần hiện tại + ô •••</span>
                </div>

                <!-- Lưới 4x2: 7 ô tuần hiện tại (T2 -> CN) + Ô thứ 8 "..." mở bảng lịch tháng/tuần -->
                <div id="hubSpCurWeekGrid" class="kv2-sp-tile-grid mb-2"></div>

                <!-- Danh sách chip các ngày đã chọn -->
                <div id="hubSpOddChipsWrap" class="d-flex flex-wrap gap-1 pt-1 border-top"></div>
              </div>

              <!-- Cảnh báo trạng thái ngày & Cảnh báo TRÙNG ĐƠN tránh chồng task -->
              <div id="hubSpDynamicAlert" class="alert alert-warning py-2 px-2 mb-2 small d-none" style="border-radius:10px; font-size:11px;"></div>
              <div id="hubSpDupSelfBox" class="kv2-dup-alert-box mb-2 d-none"></div>

              <div class="mb-2">
                <label class="form-label fw-bold mb-1" style="font-size:11px;">Lý do nghỉ (Bắt buộc):</label>
                <textarea id="hubSpReason" class="form-control form-control-sm" rows="2" placeholder="VD: Đã tạo đơn nghỉ phép năm trên App Rider / Bận việc gia đình đột xuất..."></textarea>
              </div>

              <div class="p-2 rounded-3 bg-warning-subtle border border-warning mb-3" id="hubSpProofBox">
                <label class="form-label fw-bold text-danger mb-1" id="hubSpProofLabel" style="font-size:11px;">
                  <i class="bi bi-camera-fill me-1"></i>Ảnh chụp màn hình App Rider đã ĐK Phép (Bắt buộc):
                </label>
                <input type="file" id="hubSpProofFile" class="form-control form-control-sm border-danger" accept="image/*">
              </div>

              <button type="button" class="btn btn-success w-100 fw-bold py-2 shadow-sm" id="hubBtnSubmitSpecial" style="border-radius:11px;" onclick="window.guiDonSpecialTuHub()">
                <i class="bi bi-send-fill me-1"></i>Gửi đơn OFF PHÉP ngay
              </button>
            </div>

            <!-- ==================== TAB 3: ĐỔI / HỦY OFF (1 CHIỀU + 2 BÊN + LÀM BÙ) ==================== -->
            <div id="hubPane_swap" class="d-none">
              <div id="hubSwapIncomingBox" class="mb-2 d-none"></div>
              <div id="hubSwapDupAlertBox" class="kv2-dup-alert-box mb-2 d-none"></div>

              <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm">
                <div class="small fw-bold text-dark mb-1">1. Chạm chọn ngày OFF sắp tới của bạn muốn đổi / hủy:</div>
                <div id="hubSwapMyOffPills" class="d-flex flex-wrap gap-1 mb-2"></div>
                <input type="date" id="hubSwapOldManual" class="form-control form-control-sm mb-2 d-none" onchange="window.kiemTraTrungDoiHuyHub()">

                <div class="small fw-bold text-dark mb-1 mt-2">2. Chọn cách xử lý:</div>
                <div class="d-flex gap-1 mb-3">
                  <button type="button" class="btn btn-xs btn-primary fw-bold flex-fill py-1" id="hubSwBtn_ONE_WAY" style="font-size:11px;" onclick="window.chonKieuDoiHub('ONE_WAY')">🔄 Đổi ngày khác</button>
                  <button type="button" class="btn btn-xs btn-outline-success fw-bold flex-fill py-1" id="hubSwBtn_TWO_WAY" style="font-size:11px;" onclick="window.chonKieuDoiHub('TWO_WAY')">🤝 Đổi đồng đội</button>
                  <button type="button" class="btn btn-xs btn-outline-dark fw-bold flex-fill py-1" id="hubSwBtn_CANCEL" style="font-size:11px;" onclick="window.chonKieuDoiHub('CANCEL')">💪 Hủy làm bù</button>
                </div>

                <!-- 3A: Đổi 1 chiều -->
                <div id="hubSwPane_ONE_WAY">
                  <div class="mb-2">
                    <label class="form-label fw-bold text-primary mb-1" style="font-size:11px;">Ngày OFF mới muốn đổi sang:</label>
                    <input type="date" id="hubSwNewDate" class="form-control form-control-sm fw-bold">
                  </div>
                  <div class="mb-2">
                    <label class="form-label fw-bold mb-1" style="font-size:11px;">Lý do xin đổi ngày (Bắt buộc):</label>
                    <input type="text" id="hubSwOneWayReason" class="form-control form-control-sm" placeholder="VD: Bận việc gia đình nên xin dời ngày nghỉ...">
                  </div>
                  <button type="button" class="btn btn-primary btn-sm w-100 fw-bold py-2" id="hubBtnSwOneWay" onclick="window.guiDoiMotChieuTuHub('DOI_NGAY')">
                    <i class="bi bi-arrow-left-right me-1"></i>Gửi yêu cầu Đổi ngày OFF
                  </button>
                </div>

                <!-- 3B: Đổi 2 bên với đồng đội cùng phường -->
                <div id="hubSwPane_TWO_WAY" class="d-none">
                  <div class="mb-2">
                    <label class="form-label fw-bold text-success mb-1" style="font-size:11px;">Chọn đồng đội cùng nhóm (<span id="hubSwGroupLbl">—</span>):</label>
                    <select id="hubSwTeammateSel" class="form-select form-select-sm fw-bold" onchange="window.capNhatChipNgayDongDoiHub()"></select>
                  </div>
                  <div class="mb-2">
                    <label class="form-label fw-bold mb-1" style="font-size:11px;">Ngày OFF của đồng đội bạn muốn đổi lấy (DD/MM):</label>
                    <input type="text" id="hubSwDateB" class="form-control form-control-sm font-monospace fw-bold text-primary" placeholder="VD: 27/12">
                    <div id="hubSwPeerDateChips" class="d-flex flex-wrap gap-1 mt-1"></div>
                  </div>
                  <div class="mb-2">
                    <label class="form-label fw-bold mb-1" style="font-size:11px;">Lý do đổi với đồng đội:</label>
                    <input type="text" id="hubSwTwoWayReason" class="form-control form-control-sm" placeholder="VD: Đã trao đổi trước với bạn để đổi ca nghỉ...">
                  </div>
                  <button type="button" class="btn btn-success btn-sm w-100 fw-bold py-2" id="hubBtnSwTwoWay" onclick="window.guiDoiHaiBenTuHub()">
                    <i class="bi bi-people-fill me-1"></i>Gửi lời mời Đổi OFF 2 bên
                  </button>
                </div>

                <!-- 3C: Hủy OFF đi làm bù -->
                <div id="hubSwPane_CANCEL" class="d-none">
                  <div class="alert alert-info py-2 px-2 mb-2" style="font-size:11.5px; border-radius:10px;">
                    💪 Hủy ngày OFF đã chốt để <b>đi làm bù</b>. Khi Điều phối duyệt, ô OFF cũ sẽ nhấp nháy nhắc xóa trên Sheet!
                  </div>
                  <div class="mb-2">
                    <label class="form-label fw-bold mb-1" style="font-size:11px;">Ghi chú (không bắt buộc):</label>
                    <input type="text" id="hubSwCancelNote" class="form-control form-control-sm" placeholder="VD: Không về quê nữa nên đăng ký đi làm bù...">
                  </div>
                  <button type="button" class="btn btn-dark btn-sm w-100 fw-bold py-2" id="hubBtnSwCancel" onclick="window.guiDoiMotChieuTuHub('LAM_BU')">
                    <i class="bi bi-check-circle-fill me-1"></i>Gửi đăng ký Hủy OFF đi làm bù
                  </button>
                </div>
              </div>

              <div class="bg-white border rounded-3 p-2 px-3">
                <div class="fw-bold small text-dark mb-1"><i class="bi bi-clock-history text-primary me-1"></i>Lịch sử Đổi OFF 2 bên gần đây:</div>
                <div id="hubSwHistoryList" class="d-flex flex-column gap-1 small text-muted">Đang tải...</div>
              </div>
            </div>

            <!-- ==================== TAB 4: ĐƠN CỦA TÔI ==================== -->
            <div id="hubPane_history" class="d-none">
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="fw-bold text-dark small"><i class="bi bi-card-list text-primary me-1"></i>Danh sách đơn xin OFF đã gửi</span>
                <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:10.5px;" onclick="window.napTabLichSuHub(true)">
                  <i class="bi bi-arrow-clockwise"></i> Làm mới
                </button>
              </div>
              <div id="hubHistoryCardsList" class="d-flex flex-column gap-2"></div>
            </div>
          </div>
        </div>
      </div>`;
    return root;
  }

  window.toggleThuGonLichThangHub = function (btnEl) {
    const body = document.getElementById('hubBodyLichThangWrap');
    if (!body) return;
    const isNowHidden = body.classList.toggle('d-none');
    if (btnEl) {
      btnEl.innerHTML = isNowHidden
        ? '<i class="bi bi-chevron-down"></i> Mở rộng'
        : '<i class="bi bi-chevron-up"></i> Thu gọn';
    }
  };

  function capNhatKhoiLichThangTrongHub(userId) {
    const mStats = computeMonthlyOffStats(userId);
    const lCur = document.getElementById('hubLblCurMonth');
    const lPrev = document.getElementById('hubLblPrevMonth');
    const vCur = document.getElementById('hubValCurMonth');
    const vPrev = document.getElementById('hubValPrevMonth');
    if (lCur) lCur.innerText = `Tháng ${mStats.curM}`;
    if (lPrev) lPrev.innerText = `Tháng ${mStats.prevM}`;
    if (vCur) vCur.innerText = String(mStats.cntCur);
    if (vPrev) vPrev.innerText = String(mStats.cntPrev);

    const fmtWkThis = (arr) => arr.length
      ? arr.map(x => `<span class="badge bg-danger-subtle text-danger border border-danger-subtle me-1 mb-1">${esc(x.thu)} (${esc(x.ddmm)}) <span class="badge bg-danger ms-1" style="font-size:9px;">${esc(x.raw)}</span></span>`).join('')
      : '<span class="text-muted fw-bold">Không có</span>';

    const myRd = getMyRiderRecord(userId);
    const nextWeek7 = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    const hasApprovedFullNextWeek = Boolean(
      myRd && myRd.approvedFullDays && nextWeek7.some(d => myRd.approvedFullDays[d.dateStr])
    );
    const fmtWkNext = (arr) => {
      if (arr.length > 0) {
        return arr.map(x => `<span class="badge bg-danger-subtle text-danger border border-danger-subtle me-1 mb-1">${esc(x.thu)} (${esc(x.ddmm)}) <span class="badge bg-danger ms-1" style="font-size:9px;">${esc(x.raw)}</span></span>`).join('');
      }
      if (hasApprovedFullNextWeek) {
        return '<span class="text-success fw-bold"><i class="bi bi-check-circle-fill me-1"></i>Đã duyệt làm FULL</span>';
      }
      return '<span class="text-muted fw-bold">Không có</span>';
    };

    const elThis = document.getElementById('hubOffTuanNayInline');
    const elNext = document.getElementById('hubOffTuanSauInline');
    if (elThis) elThis.innerHTML = fmtWkThis(mStats.thisWeekOffs);
    if (elNext) elNext.innerHTML = fmtWkNext(mStats.nextWeekOffs);
  }

  // Bấm vào ô Tháng trước / Tháng này -> xổ ngay danh sách ngày OFF & lí do chi tiết!
  window.xemChiTietThangTrongHub = async function (mode) {
    const user = getLoggedRider();
    const box = document.getElementById('hubBoxChiTietThang');
    const cPrev = document.getElementById('hubCardPrevMonth');
    const cCurr = document.getElementById('hubCardCurrMonth');
    if (!user || !box) return;

    if (state.activeMonthDetail === mode && !box.classList.contains('d-none')) {
      box.classList.add('d-none');
      state.activeMonthDetail = null;
      cPrev?.classList.remove('is-active');
      cCurr?.classList.remove('is-active');
      return;
    }

    state.activeMonthDetail = mode;
    cPrev?.classList.toggle('is-active', mode === 'PREV');
    cCurr?.classList.toggle('is-active', mode === 'CURR');

    const mStats = computeMonthlyOffStats(user.id);
    const list = mode === 'PREV' ? mStats.prevMonthList : mStats.curMonthList;
    const monthNum = mode === 'PREV' ? mStats.prevM : mStats.curM;

    // Đối chiếu lý do từ my-requests (nếu đã nạp)
    const reqs = Array.isArray(window._lastRiderMyRequestsList) ? window._lastRiderMyRequestsList : [];
    const reasonByDdMm = {};
    reqs.forEach(r => {
      const toks = extractDdMmTokens(r.ngayNghi || '');
      const ld = String(r.lyDo || '').trim();
      toks.forEach(t => { if (ld && !reasonByDdMm[t]) reasonByDdMm[t] = ld; });
    });

    box.classList.remove('d-none');
    if (list.length === 0) {
      box.innerHTML = `<div class="text-center text-success fw-bold py-1"><i class="bi bi-check-circle-fill me-1"></i>Tháng ${monthNum}: Đi làm Full (0 ngày OFF).</div>`;
      return;
    }
    box.innerHTML = `
      <div class="fw-bold text-primary mb-1 d-flex justify-content-between align-items-center">
        <span><i class="bi bi-list-ul me-1"></i>Chi tiết ${list.length} ngày OFF Tháng ${monthNum}:</span>
        <button type="button" class="btn-close" style="font-size:10px;" onclick="window.xemChiTietThangTrongHub('${mode}')"></button>
      </div>
      <div class="d-flex flex-column gap-1">
        ${list.map((it, idx) => `
          <div class="bg-white border rounded-3 px-2 py-1 d-flex flex-wrap justify-content-between align-items-center gap-1">
            <div><b>${idx + 1}. ${esc(it.thu)} (${esc(it.ddmm)})</b> <span class="badge bg-danger ms-1" style="font-size:9.5px;">${esc(it.raw)}</span></div>
            <div class="text-muted small" style="font-size:11px;">${esc(reasonByDdMm[it.ddmm] || 'Theo lịch TỔNG QUAN RD')}</div>
          </div>`).join('')}
      </div>`;
  };

  // ==================== MỞ TRANG RIÊNG TRUNG TÂM LỊCH OFF ====================
  window.khoiTaoTrangLichOffRider = async function (defaultTab = 'auto', opts = {}) {
    const user = getLoggedRider();
    if (!user) return;
    ensureOffCenterPageDOM();

    const rd = getMyRiderRecord(user.id);
    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function')
      ? kiemTraTrongKhungMoTuanSauVN()
      : { isOpen: false, mode: 'LOCKED_EARLY', tenThu: '' };
    const mStats = computeMonthlyOffStats(user.id);

    const subEl = document.getElementById('hubHeaderSubRider');
    if (subEl) {
      const caTxt = rd?.ca || '';
      const areaTxt = rd?.quanDeli ? `${rd.quanDeli}${rd.phuongDeli ? ' (P.' + rd.phuongDeli + ')' : ''}` : '';
      subEl.innerHTML = `${esc(user.name || '')} (${esc(user.id)}) • ${esc(caTxt)}${areaTxt ? ' • ' + esc(areaTxt) : ''} • OFF T${mStats.curM}: <b>${mStats.cntCur} ngày</b>`;
    }
    const badgeEl = document.getElementById('hubHeaderPortalBadge');
    if (badgeEl) {
      if (portal.isDemoBypass) { badgeEl.className = 'badge bg-info text-dark py-1 px-2'; badgeEl.innerText = '🧪 Test 999999'; }
      else if (portal.isOpen) { badgeEl.className = 'badge bg-success py-1 px-2'; badgeEl.innerText = '🟢 Mở T5–T7'; }
      else if (portal.mode === 'SUNDAY_CLOSED') { badgeEl.className = 'badge bg-warning text-dark py-1 px-2'; badgeEl.innerText = '⚠️ Chốt CN'; }
      else { badgeEl.className = 'badge bg-secondary py-1 px-2'; badgeEl.innerText = '🔒 Mở T5→T7'; }
    }

    capNhatKhoiLichThangTrongHub(user.id);

    // Đảm bảo luôn có danh sách đơn mới nhất để kiểm tra trùng đơn chính xác 100%
    if (!Array.isArray(window._lastRiderMyRequestsList) || opts.forceRefresh) {
      try {
        const res = await fetch(`${api()}/xin-off/my-requests?riderId=${encodeURIComponent(user.id)}&_t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
        const d = await res.json();
        if (d && d.success) window._lastRiderMyRequestsList = d.data || [];
      } catch (e) {}
    }

    let targetTab = defaultTab;
    if (!targetTab || targetTab === 'auto') {
      const swaps = window._kv2RiderSwapData?.swaps || [];
      const hasIncomingSwap = swaps.some(s => s.status === 'Chờ đồng đội xác nhận' && (String(s.riderBId) === String(user.id) || s.isDemo));
      // Khi cổng tuần sau đang MỞ và Rider chưa đăng ký tuần sau -> mở thẳng tab "📅 Tuần sau" luôn!
      if (state.mandatoryGateRequired && portal.isOpen) {
        targetTab = 'week';
      } else {
        targetTab = hasIncomingSwap ? 'swap' : 'special';
      }
    }
    const wkShort = document.getElementById('hubSpWeeklyShortcutBar');
    if (wkShort) wkShort.classList.toggle('d-none', !portal.isOpen);
    const mandBar = document.getElementById('hubMandatoryNextWeekBanner');
    if (mandBar) mandBar.classList.toggle('d-none', !state.mandatoryGateRequired);

    if (Array.isArray(opts.preselectIsos) && opts.preselectIsos.length > 0) {
      state.selectedWeekIsos = [...new Set(opts.preselectIsos)];
      state.weekMode = 'OFF';
    } else if (targetTab === 'week' && !opts.keepSelection) {
      state.selectedWeekIsos = [];
    }

    window.chuyenTabTrungTamOff(targetTab, opts);
    window.capNhatTheTrungTamOffRider();
  };

  window.moTrungTamOffRider = function (defaultTab = 'auto', opts = {}) {
    const user = getLoggedRider();
    if (!user) {
      notify('Chức năng này dành cho tài khoản Rider!', 'warning');
      return;
    }
    window._pendingRiderOffHubOpen = { tab: defaultTab, opts };
    if (typeof window.chuyenTab === 'function') {
      window.chuyenTab('riderOffCenter');
    } else {
      window.khoiTaoTrangLichOffRider(defaultTab, opts);
    }
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
  };

  window.chuyenTabTrungTamOff = function (tab, opts = {}) {
    state.activeTab = ['week', 'group', 'special', 'swap', 'history'].includes(tab) ? tab : 'week';
    ['week', 'group', 'special', 'swap', 'history'].forEach(k => {
      document.getElementById('hubTabBtn_' + k)?.classList.toggle('active', k === state.activeTab);
      document.getElementById('hubPane_' + k)?.classList.toggle('d-none', k !== state.activeTab);
    });
    if (state.activeTab === 'week') {
      if (Array.isArray(opts.preselectIsos) && opts.preselectIsos.length > 0) {
        state.selectedWeekIsos = [...new Set(opts.preselectIsos)];
        state.weekMode = 'OFF';
      }
      napTabTuanSauHub(opts.bannerText || '');
    } else if (state.activeTab === 'group') {
      if (opts.groupWeek === 'THIS' || opts.groupWeek === 'NEXT') state.groupWeekMode = opts.groupWeek;
      window.napTabTongQuanNhomHub(Boolean(opts.forceRefresh));
    } else if (state.activeTab === 'special') {
      napTabSpecialHub(opts.specialMode || state.specialMode);
    } else if (state.activeTab === 'swap') {
      napTabSwapHub();
    } else if (state.activeTab === 'history') {
      window.napTabLichSuHub(Boolean(opts.forceRefresh));
    }
  };

  // ==================== TAB MỚI: TỔNG QUAN LỊCH OFF TUẦN CỦA NHÓM (TUẦN NÀY & TUẦN SAU) ====================
  window.doiTuanTongQuanNhomHub = function (wk) {
    state.groupWeekMode = wk === 'NEXT' ? 'NEXT' : 'THIS';
    state.groupDayFilter = '';
    window.renderBangTongQuanNhomHub();
  };

  window.datLocTrangThaiNhomHub = function (st) {
    state.groupStatusFilter = st || 'ALL';
    window.renderBangTongQuanNhomHub();
  };

  window.toggleLocNgayTongQuanNhomHub = function (ddmm) {
    state.groupDayFilter = state.groupDayFilter === ddmm ? '' : ddmm;
    window.renderBangTongQuanNhomHub();
  };

  window.napTabTongQuanNhomHub = async function (force = false) {
    const tbody = document.getElementById('hubGrpTableBody');
    if (tbody && force) {
      tbody.innerHTML = '<tr><td colspan="8" class="py-4 text-muted"><span class="spinner-border spinner-border-sm text-primary me-1"></span>Đang cập nhật lịch nhóm...</td></tr>';
    }
    try {
      if ((!window.ridersData || window.ridersData.length === 0 || force) && typeof window.loadRiderData === 'function') {
        await window.loadRiderData(force);
      }
      if (force || !Array.isArray(state.groupPendingCache) || state.groupPendingCache.length === 0) {
        const res = await fetch(`${api()}/xin-off/group-next-week?_t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
        const d = await res.json();
        if (d && d.success) {
          window._riderNextWeekSlotInfo = d;
          state.groupPendingCache = Array.isArray(d.groupPendingList) ? d.groupPendingList : [];
        }
      }
    } catch (e) {}
    window.renderBangTongQuanNhomHub();
  };

  window.renderBangTongQuanNhomHub = function () {
    const user = getLoggedRider();
    const thead = document.getElementById('hubGrpTableHead');
    const tbody = document.getElementById('hubGrpTableBody');
    const strip = document.getElementById('hubGrpDaySummaryStrip');
    const badgeTitle = document.getElementById('hubGrpTitleBadge');
    const footerEl = document.getElementById('hubGrpFooterSummary');
    if (!user || !tbody || !thead) return;

    const isNext = state.groupWeekMode === 'NEXT';
    const bThis = document.getElementById('hubGrpBtnThis');
    const bNext = document.getElementById('hubGrpBtnNext');
    if (bThis) bThis.className = !isNext ? 'btn btn-primary fw-bold px-2' : 'btn btn-outline-primary bg-white fw-bold px-2';
    if (bNext) bNext.className = isNext ? 'btn btn-primary fw-bold px-2' : 'btn btn-outline-primary bg-white fw-bold px-2';

    ['ALL', 'OFF', 'PENDING', 'FULL'].forEach(k => {
      const b = document.getElementById('hubGrpFilt_' + k);
      if (!b) return;
      const act = state.groupStatusFilter === k;
      if (k === 'ALL') b.className = act ? 'btn btn-dark py-0 px-2 fw-bold' : 'btn btn-outline-secondary bg-white py-0 px-2 fw-bold';
      else if (k === 'OFF') b.className = act ? 'btn btn-danger py-0 px-2 fw-bold' : 'btn btn-outline-danger bg-white py-0 px-2 fw-bold';
      else if (k === 'PENDING') b.className = act ? 'btn btn-warning text-dark py-0 px-2 fw-bold' : 'btn btn-outline-warning text-dark bg-white py-0 px-2 fw-bold';
      else b.className = act ? 'btn btn-success py-0 px-2 fw-bold' : 'btn btn-outline-success bg-white py-0 px-2 fw-bold';
    });

    const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
    const dhList = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);
    const myRd = rdList.find(r => String(r.id).trim() === String(user.id).trim());
    if (!myRd) {
      tbody.innerHTML = '<tr><td colspan="8" class="py-4 text-muted">Chưa tải được dữ liệu nhóm của bạn. Bấm nút làm mới ở góc phải.</td></tr>';
      return;
    }

    const getGroupName = (r) => {
      if (typeof window.chuanHoaTenNhomPreview === 'function') return window.chuanHoaTenNhomPreview(r);
      return `${r.quanDeli || 'Khác'} - ${r.ca || ''}`.trim();
    };
    const myGroup = getGroupName(myRd);
    const groupRiders = rdList.filter(r => getGroupName(r) === myGroup).sort((a, b) => {
      if (String(a.id) === String(user.id)) return -1;
      if (String(b.id) === String(user.id)) return 1;
      return String(a.phuongDeli || '').localeCompare(String(b.phuongDeli || ''), 'vi') || String(a.name || '').localeCompare(String(b.name || ''), 'vi');
    });

    if (badgeTitle) badgeTitle.innerText = `${myGroup} (${groupRiders.length} RD)`;

    const curWeek7 = getCurrentWeek7DaysVN();
    const nextWeek7 = (typeof lay7NgayTuanSauChuan === 'function')
      ? lay7NgayTuanSauChuan().map(d => ({ thuNgan: d.thuNgan, ddmm: d.dateStr, iso: d.iso }))
      : [];
    const targetDays = isNext ? nextWeek7 : curWeek7.map(d => ({ thuNgan: d.thuNgan, ddmm: d.ddmm, iso: d.iso }));
    if (targetDays.length !== 7) {
      tbody.innerHTML = '<tr><td colspan="8" class="py-4 text-muted">Không xác định được 7 ngày tuần.</td></tr>';
      return;
    }
    const targetDdMmSet = new Set(targetDays.map(d => d.ddmm));

    // Ghép đơn Chờ duyệt / ĐK FULL tuần sau từ groupPendingCache
    const pendingByRider = {};
    if (isNext) {
      (state.groupPendingCache || []).forEach(rq => {
        const rid = String(rq.riderId || '').trim();
        if (!rid) return;
        const blob = `${rq.ngayNghi || ''} ${rq.lyDo || ''}`;
        const isFull = /^full/i.test(String(rq.ngayNghi || '').trim()) || /\[làm full\]/i.test(String(rq.lyDo || ''));
        const toks = extractDdMmTokens(blob).filter(t => targetDdMmSet.has(t));
        if (!pendingByRider[rid]) pendingByRider[rid] = { isFull: false, dates: new Set() };
        if (isFull) pendingByRider[rid].isFull = true;
        toks.forEach(t => pendingByRider[rid].dates.add(t));
      });
    }

    const dayOffCounts = Array(7).fill(0);
    const entries = groupRiders.map(rd => {
      const rid = String(rd.id).trim();
      const pend = pendingByRider[rid] || { isFull: false, dates: new Set() };
      let hasApprovedOff = false;
      let hasPendingOff = pend.dates.size > 0;
      const cells = targetDays.map((d, i) => {
        const dh = dhList.find(x => String(x.date || '').startsWith(d.ddmm));
        const rawVal = dh && rd.dailySchedule ? String(rd.dailySchedule[dh.date] || '').trim() : '';
        const isSheetOff = rawVal.toLowerCase().includes('off');
        const isPendOff = !isSheetOff && pend.dates.has(d.ddmm);
        if (isSheetOff) { hasApprovedOff = true; dayOffCounts[i]++; }
        else if (isPendOff) { dayOffCounts[i]++; }
        return { isSheetOff, rawVal, isPendOff, ddmm: d.ddmm };
      });
      return { rd, rid, isMe: rid === String(user.id).trim(), isFull: pend.isFull && !hasApprovedOff && !hasPendingOff, hasApprovedOff, hasPendingOff, cells };
    });

    if (strip) {
      strip.innerHTML = targetDays.map((d, i) => {
        const cnt = dayOffCounts[i];
        const act = state.groupDayFilter === d.ddmm;
        const hot = cnt >= 3;
        return `
          <div class="kv2-grp-day-tile ${hot ? 'is-hot' : ''} ${act ? 'active' : ''}" onclick="window.toggleLocNgayTongQuanNhomHub('${d.ddmm}')" title="Chạm lọc danh sách Rider OFF ngày ${d.ddmm}">
            <div class="fw-bold" style="font-size:10.5px;">${d.thuNgan}</div>
            <div class="font-monospace" style="font-size:9px; opacity:0.85;">${d.ddmm}</div>
            <div class="fw-bold mt-1" style="font-size:9.5px;">${cnt} OFF</div>
          </div>`;
      }).join('');
    }

    thead.innerHTML = `<tr>
      <th class="text-start ps-2 kv2-grp-sticky">Rider / Phường</th>
      ${targetDays.map(d => `<th>${d.thuNgan}<div class="font-monospace fw-normal" style="font-size:9px; opacity:0.8;">${d.ddmm}</div></th>`).join('')}
    </tr>`;

    const kw = (document.getElementById('hubGrpSearchInp')?.value || '').trim().toLowerCase();
    const filtered = entries.filter(e => {
      if (state.groupDayFilter) {
        const cell = e.cells.find(c => c.ddmm === state.groupDayFilter);
        if (!cell || (!cell.isSheetOff && !cell.isPendOff)) return false;
      }
      if (state.groupStatusFilter === 'OFF' && !e.hasApprovedOff && !e.hasPendingOff) return false;
      if (state.groupStatusFilter === 'PENDING' && !e.hasPendingOff) return false;
      if (state.groupStatusFilter === 'FULL' && !e.isFull) return false;
      if (kw) {
        const blob = `${e.rd.name || ''} ${e.rid} ${e.rd.phuongDeli || ''} ${e.rd.quanDeli || ''}`.toLowerCase();
        if (!blob.includes(kw)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="py-4 text-muted">Không có Rider nào khớp bộ lọc hiện tại${state.groupDayFilter ? ` (ngày ${state.groupDayFilter})` : ''}.</td></tr>`;
    } else {
      tbody.innerHTML = filtered.map(e => {
        const nameLbl = `<div class="fw-bold text-truncate ${e.isMe ? 'text-primary' : 'text-dark'}" style="font-size:11px;">${e.isMe ? '⭐ ' : ''}${esc(e.rd.name || e.rid)}</div>
          <div class="text-muted text-truncate" style="font-size:9.5px;">${esc(e.rd.phuongDeli ? 'P.' + e.rd.phuongDeli : (e.rd.quanDeli || ''))}</div>`;
        if (e.isFull) {
          return `<tr class="${e.isMe ? 'table-primary' : ''}"><td class="text-start ps-2 kv2-grp-sticky">${nameLbl}</td><td colspan="7"><span class="badge bg-success-subtle text-success border border-success-subtle w-100 py-1">💚 Đã đăng ký làm FULL tuần sau</span></td></tr>`;
        }
        return `<tr class="${e.isMe ? 'table-primary' : ''}">
          <td class="text-start ps-2 kv2-grp-sticky">${nameLbl}</td>
          ${e.cells.map(c => {
            if (c.isSheetOff) return `<td><span class="badge bg-danger" title="${esc(c.rawVal)}">OFF</span></td>`;
            if (c.isPendOff) return '<td><span class="badge bg-warning text-dark">Chờ</span></td>';
            return '<td class="text-muted">·</td>';
          }).join('')}
        </tr>`;
      }).join('');
    }

    if (footerEl) {
      footerEl.innerText = `Hiển thị ${filtered.length}/${entries.length} RD (${targetDays[0].ddmm} → ${targetDays[6].ddmm})`;
    }
  };

  // ==================== RENDER CẢNH BÁO TRÙNG ĐƠN CỦA CHÍNH RIDER ====================
  function renderCanhBaoTrungDonHtml(dupInfo, onRemoveDupJs) {
    if (!dupInfo || !dupInfo.hasDup) return '';
    const detailTxt = dupInfo.hits.map(h => `<b>${esc(h.ddmm)}</b> (${esc(h.trangThai)}${h.timestamp ? ' • ' + esc(h.timestamp.slice(0, 10)) : ''})`).join(', ');
    const removeBtn = (onRemoveDupJs && !dupInfo.allPendingExact && dupInfo.dupIsos.length > 0)
      ? `<button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold py-0 px-2" style="font-size:10.5px;" onclick="${onRemoveDupJs}">✂️ Bỏ ngày trùng</button>`
      : '';
    return `
      <div class="fw-bold text-danger mb-1"><i class="bi bi-exclamation-octagon-fill me-1"></i>CẢNH BÁO TRÙNG ĐƠN — TRÁNH CHỒNG TASK!</div>
      <div class="text-dark">Bạn đã có đơn trùng ngày: ${detailTxt}. ${dupInfo.allPendingExact ? '<b>Không cần gửi thêm đơn mới</b> — hãy vào mục <b>Đơn của tôi</b> để xem hoặc Sửa đơn cũ!' : 'Vui lòng bỏ ngày đã đăng ký hoặc kiểm tra đơn cũ trước khi gửi.'}</div>
      <div class="d-flex flex-wrap gap-2 mt-2">
        <button type="button" class="btn btn-xs btn-danger fw-bold py-0 px-2" style="font-size:10.5px;" onclick="window.chuyenTabTrungTamOff('history', { forceRefresh: true })">📜 Xem / Sửa đơn cũ →</button>
        ${removeBtn}
      </div>`;
  }

  // ==================== TAB 1: TUẦN SAU & LÀM FULL ====================
  async function napTabTuanSauHub(bannerText = '') {
    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function')
      ? kiemTraTrongKhungMoTuanSauVN()
      : { isOpen: false, mode: 'LOCKED_EARLY', tenThu: '' };
    const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    state.holidayDdMmSet = detectNextWeekHolidays(days);

    const rangeEl = document.getElementById('hubWeekRangeTxt');
    if (rangeEl && days.length === 7) rangeEl.innerText = `${days[0].dateStr} → ${days[6].dateStr}`;

    const alertEl = document.getElementById('hubWeekPortalAlert');
    const btnSub = document.getElementById('hubBtnSubmitWeek');
    const extraBanner = bannerText ? `<div class="mt-1 pt-1 border-top border-primary-subtle fw-bold text-primary">${esc(bannerText)}</div>` : '';
    if (alertEl) {
      if (portal.isDemoBypass) {
        alertEl.className = 'alert alert-primary py-2 px-3 small mb-2';
        alertEl.innerHTML = `🧪 <b>CHẾ ĐỘ SANDBOX (ACC 999999):</b> Cổng tuần sau đang MỞ để kiểm thử (không ghi Sheet thật).${extraBanner}`;
      } else if (portal.isOpen) {
        alertEl.className = 'alert alert-success py-2 px-3 small mb-2';
        alertEl.innerHTML = `✅ <b>Cổng đăng ký đang MỞ</b> (${esc(portal.tenThu)}) — Đóng vào <b>23:59 Thứ 7</b>. Chuẩn 1 ngày OFF/tuần hoặc đăng ký làm <b>FULL</b>.${extraBanner}`;
      } else if (portal.mode === 'SUNDAY_CLOSED') {
        alertEl.className = 'alert alert-warning border-danger py-2 px-3 small mb-2 text-dark';
        alertEl.innerHTML = `⚠️ <b class="text-danger">Đã chốt cổng tuần sau (${esc(portal.tenThu)})!</b> Nếu cần nghỉ gấp tuần sau, chuyển qua tab <b>📋 Phép/Gấp</b> và nhắn <b>Phúc Anh</b> duyệt giúp.${extraBanner}`;
      } else {
        alertEl.className = 'alert alert-secondary py-2 px-3 small mb-2 text-dark';
        alertEl.innerHTML = `🔒 <b>Cổng tuần sau chỉ mở Thứ 5 → Thứ 7</b> (Hôm nay: ${esc(portal.tenThu)}). Xem trước slot bên dưới hoặc chuyển sang tab <b>📋 Phép/Gấp</b> để gửi <b>OFF PHÉP</b> ngay!${extraBanner}`;
      }
    }
    if (btnSub) btnSub.disabled = !portal.isOpen;

    window.chonCheDoTuanSauHub(state.weekMode);
    renderLuoi7NgayTuanSauHub();

    if (typeof window.taiSlotNhomTuanSauChoRider === 'function') {
      await window.taiSlotNhomTuanSauChoRider();
    } else {
      try {
        const res = await fetch(`${api()}/xin-off/next-week-slots?_t=${Date.now()}`, { credentials: 'same-origin' });
        const d = await res.json();
        if (d && d.success) window._riderNextWeekSlotInfo = d;
      } catch (e) {}
    }
    renderLuoi7NgayTuanSauHub();
  }

  window.chonCheDoTuanSauHub = function (mode) {
    state.weekMode = mode === 'FULL' ? 'FULL' : 'OFF';
    const isFull = state.weekMode === 'FULL';
    document.getElementById('hubWkModeOffCard')?.classList.toggle('is-blue', !isFull);
    document.getElementById('hubWkModeFullCard')?.classList.toggle('is-green', isFull);
    document.getElementById('hubWeekOffFields')?.classList.toggle('d-none', isFull);
    document.getElementById('hubWeekFullBox')?.classList.toggle('d-none', !isFull);
    const btn = document.getElementById('hubBtnSubmitWeek');
    if (btn) {
      btn.className = isFull ? 'btn btn-success w-100 fw-bold py-2 shadow-sm' : 'btn btn-primary w-100 fw-bold py-2 shadow-sm';
      btn.innerHTML = isFull
        ? '<i class="bi bi-check-circle-fill me-1"></i>Xác nhận đăng ký làm FULL tuần sau'
        : '<i class="bi bi-send-fill me-1"></i>Gửi Đăng Ký Lịch OFF Tuần Sau';
    }
    window.capNhatCanhBaoFormTuanSauHub();
  };

  function renderLuoi7NgayTuanSauHub() {
    const grid = document.getElementById('hubWeekDayGrid');
    if (!grid) return;
    const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    if (days.length !== 7) {
      grid.innerHTML = '<div class="text-muted small py-2" style="grid-column:1/-1;">Chưa tải được lịch tuần sau.</div>';
      return;
    }
    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function') ? kiemTraTrongKhungMoTuanSauVN() : { isOpen: false };
    const slotInfo = window._riderNextWeekSlotInfo || {};
    const slotsByDate = slotInfo.slotsByDate || {};
    const myExisting = new Set(Array.isArray(slotInfo.myExistingNextWeekDates) ? slotInfo.myExistingNextWeekDates : []);
    const scopeEl = document.getElementById('hubWeekScopeBadge');
    if (scopeEl) {
      scopeEl.innerText = slotInfo.scopeLabel ? (slotInfo.scopeType === 'WARD' ? `📍 ${slotInfo.scopeLabel}` : `👥 ${slotInfo.scopeLabel}`) : 'Nhóm của tôi';
    }

    grid.innerHTML = days.map(d => {
      const isHoliday = state.holidayDdMmSet.has(d.dateStr);
      const holders = slotsByDate[d.dateStr] || [];
      const isMine = myExisting.has(d.dateStr);
      const isSel = state.selectedWeekIsos.includes(d.iso);
      let cls = 'kv2-hub-day-tile ';
      let subHtml = '<span class="text-success fw-bold">✓ Trống</span>';
      if (isHoliday) {
        cls += 'is-holiday';
        subHtml = '<span class="fw-bold" style="color:#6d28d9;">🎉 Lễ</span>';
      } else if (isMine) {
        cls += 'is-mine';
        subHtml = '<span class="text-primary fw-bold">★ Đã ĐK</span>';
      } else if (holders.length > 0) {
        cls += 'is-busy';
        subHtml = `<span class="text-danger fw-bold">⚠️ ${holders.length} RD</span>`;
      } else {
        cls += 'is-free';
      }
      if (isSel) cls += ' is-selected';
      if (!portal.isOpen && !isHoliday) cls += ' is-disabled';

      const tip = holders.length ? `Đã có: ${holders.map(h => h.riderName).join(', ')}` : (isHoliday ? 'Ngày lễ chung toàn kho' : 'Còn trống slot');
      const clickAttr = (!isHoliday && portal.isOpen) ? `onclick="window.toggleChonNgayTuanSauHub('${d.iso}')"` : '';
      return `
        <div class="${cls}" ${clickAttr} title="${esc(d.thu + ' ' + d.dateStr + ' — ' + tip)}">
          <div class="fw-bold" style="font-size:10.5px;">${esc(d.thuNgan)}</div>
          <div class="font-monospace fw-bold" style="font-size:12px;">${esc(d.dateStr)}</div>
          <div class="tile-sub" style="font-size:9.5px; line-height:1.15;">${subHtml}</div>
        </div>`;
    }).join('');

    window.capNhatCanhBaoFormTuanSauHub();
  }

  window.toggleChonNgayTuanSauHub = function (iso) {
    const idx = state.selectedWeekIsos.indexOf(iso);
    if (idx === -1) state.selectedWeekIsos.push(iso);
    else state.selectedWeekIsos.splice(idx, 1);
    state.selectedWeekIsos.sort();
    renderLuoi7NgayTuanSauHub();
  };

  window.boNgayTrungTuanSauHub = function () {
    const dup = kiemTraTrungDonCuaToi(state.selectedWeekIsos, { isFullWeek: false });
    const dupSet = new Set(dup.dupIsos);
    state.selectedWeekIsos = state.selectedWeekIsos.filter(iso => !dupSet.has(iso));
    renderLuoi7NgayTuanSauHub();
    notify('✅ Đã bỏ các ngày đã đăng ký trước đó!', 'success', 2600);
  };

  function getHubSelectedConflicts() {
    const slotInfo = window._riderNextWeekSlotInfo || {};
    const slotsByDate = slotInfo.slotsByDate || {};
    const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    const byIso = {};
    days.forEach(d => { byIso[d.iso] = d; });
    const out = [];
    state.selectedWeekIsos.forEach(iso => {
      const d = byIso[iso];
      if (!d) return;
      const holders = slotsByDate[d.dateStr] || [];
      if (holders.length > 0) out.push({ day: d, holders });
    });
    return out;
  }

  window.capNhatCanhBaoFormTuanSauHub = function () {
    const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    const dupBox = document.getElementById('hubWeekDupSelfBox');
    const dupInfo = state.weekMode === 'FULL'
      ? kiemTraTrungDonCuaToi([], { isFullWeek: true, weekDays: days })
      : kiemTraTrungDonCuaToi(state.selectedWeekIsos, { isFullWeek: false });
    if (dupBox) {
      if (dupInfo.hasDup) {
        dupBox.innerHTML = renderCanhBaoTrungDonHtml(dupInfo, state.weekMode === 'OFF' ? 'window.boNgayTrungTuanSauHub()' : '');
        dupBox.classList.remove('d-none');
      } else {
        dupBox.classList.add('d-none');
        dupBox.innerHTML = '';
      }
    }

    if (state.weekMode === 'FULL') return;

    const conflicts = getHubSelectedConflicts();
    const loai = document.getElementById('hubWeekLoaiOff')?.value || 'OFF';
    const isPhep = loai === 'OFF PHÉP';
    const myExistCnt = (window._riderNextWeekSlotInfo?.myExistingNextWeekDates || []).filter(d => !state.holidayDdMmSet.has(d)).length;
    const totalCount = state.selectedWeekIsos.length + myExistCnt;

    const cfBox = document.getElementById('hubWeekConflictBox');
    const cfTitle = document.getElementById('hubWeekConflictTitle');
    if (cfBox && cfTitle) {
      if (conflicts.length > 0) {
        const desc = conflicts.map(c => `${c.day.dateStr} (${c.holders.map(h => h.riderName).join(', ')})`).join('; ');
        cfTitle.innerHTML = `<i class="bi bi-exclamation-triangle-fill me-1"></i>Bạn đăng ký sau đồng đội cùng nhóm/phường: ${esc(desc)}!`;
        cfBox.classList.remove('d-none');
      } else {
        cfBox.classList.add('d-none');
      }
    }

    const multiEl = document.getElementById('hubWeekMultiDayWarn');
    if (multiEl) {
      if (state.selectedWeekIsos.length >= 2 || (state.selectedWeekIsos.length > 0 && totalCount >= 2)) {
        multiEl.classList.remove('d-none');
        multiEl.innerHTML = `📌 Tổng số ngày OFF tuần sau của bạn là <b>${totalCount} ngày</b> (vượt chuẩn 1 ngày/tuần) — vui lòng ghi rõ lý do &amp; ảnh bằng chứng nếu có.`;
      } else {
        multiEl.classList.add('d-none');
      }
    }

    const proofWrap = document.getElementById('hubWeekProofWrap');
    const proofLbl = document.getElementById('hubWeekProofLabel');
    const needProof = isPhep || conflicts.length > 0 || totalCount >= 2;
    if (proofWrap) proofWrap.classList.toggle('d-none', !needProof);
    if (proofLbl) {
      proofLbl.innerHTML = isPhep
        ? '<i class="bi bi-camera-fill me-1"></i>Ảnh chụp màn hình App Rider đã ĐK Phép (Bắt buộc):'
        : '<i class="bi bi-camera-fill me-1"></i>Ảnh bằng chứng đính kèm (khuyến nghị khi trùng slot / ≥2 ngày):';
    }
  };

  async function guiCreateOffCoXuLyTrungDon(bodyData, btnEl, origHtml, onSuccess) {
    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi...'; }
    try {
      let res = await fetch(`${api()}/xin-off/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(bodyData)
      });
      let data = await res.json();
      if (res.status === 409 && data && data.needDuplicateConfirm) {
        const okStill = confirm(`⚠️ CẢNH BÁO TRÙNG ĐƠN (TRÁNH CHỒNG TASK):\n${data.message}\n\n• Bấm [Cancel / Hủy] để quay lại Xem / Sửa đơn cũ (Khuyên dùng).\n• Bấm [OK] nếu bạn CHẮC CHẮN vẫn muốn gửi thêm đơn này.`);
        if (!okStill) {
          notify('💡 Bạn có thể xem hoặc sửa đơn cũ ngay tại tab "Đơn của tôi"!', 'info', 4200);
          return;
        }
        res = await fetch(`${api()}/xin-off/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ ...bodyData, confirmDuplicate: true })
        });
        data = await res.json();
      }
      if (!res.ok || !data.success) throw new Error(data.message || 'Gửi thất bại!');
      notify('✅ ' + (data.message || 'Đã gửi đơn thành công!'), 'success', 5000);
      if (typeof onSuccess === 'function') await onSuccess(data);
    } catch (e) {
      notify('❌ ' + e.message, 'danger', 5500);
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = origHtml; }
    }
  }

  window.guiDangKyTuanSauTuHub = async function () {
    const user = getLoggedRider();
    if (!user) return;
    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function') ? kiemTraTrongKhungMoTuanSauVN() : { isOpen: false };
    if (!portal.isOpen) {
      notify('🔒 Cổng đăng ký tuần sau chỉ mở Thứ 5 → Thứ 7! Nếu là OFF PHÉP hãy chuyển sang tab Phép/Gấp.', 'danger');
      return;
    }

    const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    const btn = document.getElementById('hubBtnSubmitWeek');
    const origHtml = btn ? btn.innerHTML : '';

    // Lớp chặn / cảnh báo trùng đơn trước khi gửi
    const dupCheck = state.weekMode === 'FULL'
      ? kiemTraTrungDonCuaToi([], { isFullWeek: true, weekDays: days })
      : kiemTraTrungDonCuaToi(state.selectedWeekIsos, { isFullWeek: false });

    let forceConfirmDup = false;
    if (dupCheck.hasDup) {
      if (dupCheck.allPendingExact) {
        notify('🚫 Ngày bạn chọn đang có đơn CHỜ DUYỆT rồi! Vui lòng vào tab "Đơn của tôi" để Sửa đơn cũ, tránh gửi chồng 2 đơn giống nhau!', 'danger', 5500);
        window.chuyenTabTrungTamOff('history', { forceRefresh: true });
        return;
      }
      const dupTxt = dupCheck.hits.map(h => `${h.ddmm} (${h.trangThai})`).join(', ');
      if (!confirm(`⚠️ CẢNH BÁO TRÙNG ĐƠN: Bạn đã có đơn trùng (${dupTxt}).\n\nBạn có chắc vẫn muốn gửi tiếp (hoặc bấm Hủy để bỏ ngày trùng)?`)) {
        return;
      }
      forceConfirmDup = true;
    }

    let bodyData = null;
    if (state.weekMode === 'FULL') {
      const note = (document.getElementById('hubWeekFullNote')?.value || '').trim();
      const lydoFull = note ? `[LÀM FULL] Đăng ký làm FULL tuần sau — ${note}` : '[LÀM FULL] Đăng ký làm FULL tuần sau';
      if (!confirm(`Xác nhận đăng ký đi làm FULL tuần sau (${days[0]?.dateStr} → ${days[6]?.dateStr}, 0 ngày OFF)?`)) return;
      bodyData = {
        riderId: user.id,
        riderName: user.name,
        ngayBatDau: days[0]?.iso || '',
        ngayKetThuc: days[6]?.iso || '',
        selectedDates: [],
        tongNgay: 0,
        lyDo: lydoFull,
        hinhAnhBase64: '',
        isWeeklyNextWeek: true,
        isFullWeek: true,
        confirmDuplicate: forceConfirmDup
      };
    } else {
      const picked = [...state.selectedWeekIsos].sort();
      if (picked.length === 0) {
        notify('⚠️ Vui lòng chạm chọn ít nhất 1 ngày OFF hoặc chọn "Làm FULL tuần"!', 'warning');
        return;
      }
      const loaiOff = document.getElementById('hubWeekLoaiOff')?.value || 'OFF';
      const isPhep = loaiOff === 'OFF PHÉP';
      let lydo = (document.getElementById('hubWeekReason')?.value || '').trim();
      const conflicts = getHubSelectedConflicts();
      const hasConflict = conflicts.length > 0;

      if (hasConflict && !document.getElementById('hubChkConfirmConflict')?.checked) {
        notify('⚠️ Vui lòng tick xác nhận "Tôi xác nhận vẫn muốn gửi đăng ký trùng slot"!', 'warning');
        return;
      }
      if (hasConflict && lydo.length < 5) {
        notify('⚠️ Đăng ký trùng slot sau đồng đội — vui lòng ghi rõ lý do (ít nhất 5 ký tự)!', 'warning');
        document.getElementById('hubWeekReason')?.focus();
        return;
      }
      const myExistCnt = (window._riderNextWeekSlotInfo?.myExistingNextWeekDates || []).filter(d => !state.holidayDdMmSet.has(d)).length;
      if ((picked.length >= 2 || (picked.length + myExistCnt) >= 2) && lydo.length < 5) {
        notify('⚠️ Tổng số ngày OFF ≥ 2 ngày/tuần — vui lòng ghi rõ lý do (ít nhất 5 ký tự)!', 'warning');
        document.getElementById('hubWeekReason')?.focus();
        return;
      }
      if (isPhep && lydo.length < 3) return notify('⚠️ Nghỉ OFF PHÉP: Vui lòng ghi rõ lý do!', 'warning');
      const file = document.getElementById('hubWeekProofFile')?.files?.[0] || null;
      if (isPhep && !file) return notify('⚠️ Nghỉ OFF PHÉP bắt buộc tải ảnh chụp màn hình App Rider đã ĐK phép!', 'warning');
      if (!lydo) lydo = 'Đăng ký lịch OFF tuần sau';

      const byIso = {};
      days.forEach(d => { byIso[d.iso] = d; });
      const labels = picked.map(iso => byIso[iso] ? `${byIso[iso].thuNgan} (${byIso[iso].dateStr})` : iso).join(', ');
      const cfMsg = hasConflict ? '\n⚠️ Lưu ý: Ngày này đã có đồng đội ĐK trước (vẫn gửi để FTE duyệt).' : '';
      if (!confirm(`Xác nhận gửi đăng ký ${loaiOff} tuần sau:\n• Ngày: ${labels} (${picked.length} ngày)\n• Lý do: ${lydo}${cfMsg}`)) return;

      let base64Img = '';
      if (file && typeof nenAnhMinhChungSacNet === 'function') base64Img = await nenAnhMinhChungSacNet(file);
      const conflictTag = hasConflict
        ? ` [TRÙNG SLOT - ĐK SAU ${conflicts.map(c => `${c.day.dateStr}: ${c.holders.map(h => `${h.riderName}(${h.riderId})`).join(',')}`).join(' | ')}]`
        : '';

      bodyData = {
        riderId: user.id,
        riderName: user.name,
        ngayBatDau: picked[0],
        ngayKetThuc: picked[picked.length - 1],
        selectedDates: picked,
        tongNgay: picked.length,
        lyDo: `[${loaiOff}] ${lydo}${conflictTag}`,
        hinhAnhBase64: base64Img,
        isWeeklyNextWeek: true,
        isFullWeek: false,
        confirmDuplicate: forceConfirmDup
      };
    }

    await guiCreateOffCoXuLyTrungDon(bodyData, btn, origHtml, async () => {
      state.selectedWeekIsos = [];
      if (document.getElementById('hubWeekReason')) document.getElementById('hubWeekReason').value = '';
      if (document.getElementById('hubWeekProofFile')) document.getElementById('hubWeekProofFile').value = '';
      // Mở khóa ngay cổng bắt buộc đăng ký tuần sau khi Rider vừa gửi thành công!
      const wasMandatory = state.mandatoryGateRequired;
      if (state.currentNextWeekKey) state.mandatoryCompletedForWeekKey = state.currentNextWeekKey;
      state.mandatoryGateRequired = false;
      state.workingInsideMandatoryNextWeek = false;
      const gateEl = document.getElementById('modalBatBuocDangKyOffTuanSau');
      if (gateEl) gateEl.style.display = 'none';
      const mandBar = document.getElementById('hubMandatoryNextWeekBanner');
      if (mandBar) mandBar.classList.add('d-none');
      if (wasMandatory) {
        notify('🎉 Đã hoàn tất đăng ký lịch tuần sau — Đã mở khóa toàn bộ App Điều Phối KV2!', 'success', 5500);
      }
      if (typeof loadLichSuCuaRider === 'function') loadLichSuCuaRider(user.id);
      if (typeof window.taiSlotNhomTuanSauChoRider === 'function') window.taiSlotNhomTuanSauChoRider();
      window.chuyenTabTrungTamOff('history', { forceRefresh: true });
    });
  };

  // ==================== TAB 2: OFF PHÉP / ĐỘT XUẤT (1 KIỂU CHỌN THEO Ô + Ô "..." MỞ BẢNG LỊCH THÁNG/TUẦN + CẢNH BÁO LỐ TUẦN) ====================
  function getSheetOffDdMmMapForRider(rid) {
    const map = new Map(); // dd/mm -> raw sheet value (VD: "OFF", "OFF PHÉP")
    const rd = getMyRiderRecord(rid);
    if (!rd || !rd.dailySchedule) return map;
    Object.entries(rd.dailySchedule).forEach(([dateStr, val]) => {
      const v = String(val || '').trim();
      if (v.toLowerCase().includes('off')) {
        const m = String(dateStr || '').match(/(d{1,2})[/-](d{1,2})/);
        if (m) map.set(`${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`, v);
      }
    });
    return map;
  }

  // Xây dựng danh sách các tuần (T2->CN) theo từng tháng chuẩn như bảng Lịch Tháng/Tuần (kế thừa từ Sheet + mở rộng tới +5 tháng sau)
  function buildRiderMonthWeeksData() {
    const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const todayMid = new Date(nowVN.getFullYear(), nowVN.getMonth(), nowVN.getDate());
    const todayIso = `${todayMid.getFullYear()}-${String(todayMid.getMonth() + 1).padStart(2, '0')}-${String(todayMid.getDate()).padStart(2, '0')}`;
    const todayDdMm = `${String(todayMid.getDate()).padStart(2, '0')}/${String(todayMid.getMonth() + 1).padStart(2, '0')}`;
    const curWeek = getCurrentWeek7DaysVN();
    const curMonIso = curWeek[0]?.iso || todayIso;
    const nextWeek = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    const nextMonIso = nextWeek[0]?.iso || '';

    const thuNames = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    const dhList = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);

    // Xác định ngày Thứ 2 bắt đầu của chuỗi tuần (khớp số tuần với Sheet nếu có)
    let startMonDate = null;
    if (dhList.length > 0) {
      let firstMonIdx = dhList.findIndex(d => /(thứs*2|t2)/i.test(String(d.thu || '')));
      if (firstMonIdx === -1) firstMonIdx = 0;
      const todayIdx = dhList.findIndex(d => String(d.date || '').includes(todayDdMm));
      if (todayIdx !== -1) {
        const diffDays = firstMonIdx - todayIdx;
        startMonDate = new Date(todayMid.getFullYear(), todayMid.getMonth(), todayMid.getDate() + diffDays);
      }
    }
    if (!startMonDate) {
      const firstOfMonth = new Date(todayMid.getFullYear(), todayMid.getMonth(), 1);
      const dow = firstOfMonth.getDay();
      const backToMon = dow === 0 ? -6 : (1 - dow);
      startMonDate = new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth(), firstOfMonth.getDate() + backToMon);
    }

    // Kéo dài ít nhất đến cuối tháng +5 từ hiện tại (đủ 6 tháng liên tiếp như Tháng 12 -> Tháng 05)
    const endTarget = new Date(todayMid.getFullYear(), todayMid.getMonth() + 6, 0);
    const minEnd = new Date(todayMid.getFullYear(), todayMid.getMonth(), todayMid.getDate() + 150);
    const finalEnd = endTarget > minEnd ? endTarget : minEnd;

    const monthsOrdered = [];
    const weeksByMonth = {};
    let weekNo = 1;
    let cursor = new Date(startMonDate.getFullYear(), startMonDate.getMonth(), startMonDate.getDate());
    let guard = 0;

    while (cursor <= finalEnd && guard < 60) {
      const days = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + i);
        const y = d.getFullYear();
        const m = d.getMonth() + 1;
        const dd = d.getDate();
        const iso = `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
        const ddmm = `${String(dd).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
        const thuFull = thuNames[d.getDay()];
        const spec = (typeof kiemTraNgayDacBiet === 'function') ? kiemTraNgayDacBiet(ddmm, thuFull) : null;
        days.push({ iso, ddmm, thuFull, month: m, year: y, isPast: iso < todayIso, isToday: iso === todayIso, spec });
      }
      const midDay = days[3] || days[0];
      const mKey = `${midDay.year}-${String(midDay.month).padStart(2, '0')}`;
      const mLabelShort = `Tháng ${String(midDay.month).padStart(2, '0')}`;
      const mLabelFull = `THÁNG ${String(midDay.month).padStart(2, '0')}`;

      if (!weeksByMonth[mKey]) {
        weeksByMonth[mKey] = { mKey, monthNum: midDay.month, yearNum: midDay.year, mLabelShort, mLabelFull, weeks: [] };
        monthsOrdered.push(mKey);
      }
      weeksByMonth[mKey].weeks.push({
        weekNo,
        startLabel: days[0].ddmm,
        endLabel: days[6].ddmm,
        isCurWeek: days[0].iso === curMonIso,
        isNextWeek: Boolean(nextMonIso && days[0].iso === nextMonIso),
        days
      });

      weekNo++;
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7);
      guard++;
    }

    const curMonthKey = `${todayMid.getFullYear()}-${String(todayMid.getMonth() + 1).padStart(2, '0')}`;
    return { monthsOrdered, weeksByMonth, curMonthKey };
  }

  function damBaoModalLichThangRider() {
    let modalEl = document.getElementById('modalChonLichSauTuanRider');
    if (modalEl) return modalEl;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalChonLichSauTuanRider" tabindex="-1" aria-hidden="true" style="z-index: 1095;">
        <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px; overflow: hidden;">
            <div class="modal-header py-2 px-3 text-white border-0" style="background: linear-gradient(135deg, #0f172a, #1d4ed8);">
              <div class="d-flex align-items-center gap-2">
                <i class="bi bi-calendar3 text-warning fs-5"></i>
                <div>
                  <div class="fw-bold" style="font-size:13.5px;">CHỌN NGÀY NGHỈ THEO LỊCH THÁNG / TUẦN</div>
                  <div class="small opacity-75" id="riderCalModalSub" style="font-size:11px;">Chạm từng ô ngày để chọn hoặc bỏ chọn</div>
                </div>
              </div>
              <button type="button" class="btn-close btn-close-white" onclick="window.dongModalLichThangRider()"></button>
            </div>

            <!-- HÀNG LỌC THÁNG (Tất cả tháng / Tháng 12 / Tháng 01 / ...) -->
            <div class="px-3 py-2 bg-white border-bottom d-flex flex-wrap align-items-center gap-1" id="riderCalMonthPills" style="overflow-x:auto;"></div>

            <!-- HÀNG CHÚ THÍCH Y HỆT MẪU -->
            <div class="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2" style="font-size:11.5px;">
              <div class="d-flex flex-wrap align-items-center gap-3">
                <span><span class="kv2-rcal-legend-dot" style="background:#e56b7a; border-radius:999px;">&nbsp;</span>Đã OFF trên Sheet</span>
                <span><span class="kv2-rcal-legend-dot text-white" id="riderCalLegendPicked" style="background:#dc2626; border:2px solid #2563eb;">*</span>Mới chọn (đang chọn)</span>
                <span><span class="kv2-rcal-legend-dot" style="background:#facc15; color:#111827; border-radius:999px;">!</span>Ngày đặc biệt (cần ghi chú)</span>
              </div>
              <span class="badge bg-success py-1 px-2" id="riderCalModeBadge" style="font-size:11px;">🏖️ OFF PHÉP</span>
            </div>

            <!-- VÙNG CẢNH BÁO LỐ TUẦN / TRÙNG ĐƠN NGAY TRONG MODAL -->
            <div id="riderCalModalAlertWrap" class="px-3 pt-2 bg-light d-none"></div>

            <!-- NỘI DUNG CÁC BẢNG THÁNG -> TUẦN -> T2..CN -->
            <div class="modal-body p-2 p-md-3 bg-light" id="riderCalModalBody" style="max-height: 62vh;"></div>

            <!-- FOOTER XÁC NHẬN -->
            <div class="modal-footer bg-white border-top py-2 px-3 d-flex justify-content-between align-items-center gap-2">
              <div class="small fw-semibold text-dark text-truncate" id="riderCalModalFooterInfo">Chưa chọn ngày nào</div>
              <button type="button" class="btn btn-sm btn-primary fw-bold px-3" onclick="window.dongModalLichThangRider()">
                <i class="bi bi-check-lg me-1"></i>Xong — Quay lại đơn
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    return document.getElementById('modalChonLichSauTuanRider');
  }

  window.dongModalLichThangRider = function () {
    state.specialShowMoreAfterWeek = false;
    const modalEl = document.getElementById('modalChonLichSauTuanRider');
    if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
    renderChonNgayTheoOHub();
  };

  window.chonThangModalLichRider = function (mKey) {
    state.calModalMonth = mKey;
    renderModalLichThangRider();
  };

  window.toggleMoRongSauTuanHub = function () {
    const modalEl = damBaoModalLichThangRider();
    const cal = buildRiderMonthWeeksData();
    if (!state.calModalMonth || (state.calModalMonth !== 'ALL' && !cal.weeksByMonth[state.calModalMonth])) {
      state.calModalMonth = cal.curMonthKey;
    }
    state.specialShowMoreAfterWeek = true;
    renderModalLichThangRider();
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  };

  window.toggleNgayTrongModalLichRider = function (iso, isSheetOff, sheetOffRaw) {
    if (isSheetOff) {
      notify(`📅 Ngày ${isoToDdMm(iso)} bạn đã có lịch ${sheetOffRaw || 'OFF'} trên Sheet rồi! Muốn đổi/hủy hãy sang Tab "⇄ Đổi/Hủy".`, 'info', 4200);
      return;
    }
    const idx = state.specialSelectedIsos.indexOf(iso);
    if (idx === -1) state.specialSelectedIsos.push(iso);
    else state.specialSelectedIsos.splice(idx, 1);
    state.specialSelectedIsos.sort();

    renderChonNgayTheoOHub();
    const redirected = window.kiemTraNgaySpecialHub(true);
    if (redirected) {
      window.dongModalLichThangRider();
      return;
    }
    renderModalLichThangRider();
  };

  function renderModalLichThangRider() {
    const user = getLoggedRider();
    const pillsWrap = document.getElementById('riderCalMonthPills');
    const bodyEl = document.getElementById('riderCalModalBody');
    const footerEl = document.getElementById('riderCalModalFooterInfo');
    const modeBadge = document.getElementById('riderCalModeBadge');
    const legendPicked = document.getElementById('riderCalLegendPicked');
    const subEl = document.getElementById('riderCalModalSub');
    if (!bodyEl) return;

    const isPhep = state.specialMode === 'PHEP';
    if (modeBadge) {
      modeBadge.className = isPhep ? 'badge bg-success py-1 px-2' : 'badge bg-danger py-1 px-2';
      modeBadge.innerText = isPhep ? '🏖️ Đang chọn: OFF PHÉP' : '📝 Đang chọn: Đăng Ký OFF';
    }
    if (legendPicked) legendPicked.style.background = isPhep ? '#16a34a' : '#dc2626';
    if (subEl && user) subEl.innerText = `${user.name || ''} (${user.id}) • Chạm vào từng ô ngày để chọn hoặc bỏ chọn`;

    const cal = buildRiderMonthWeeksData();
    const sheetOffMap = user ? getSheetOffDdMmMapForRider(user.id) : new Map();

    // Chỉ hiện từ tháng hiện tại trở về sau (tránh bấm nhầm tháng cũ) — hoặc toàn bộ nếu Sheet có tháng trước
    const curIdx = cal.monthsOrdered.indexOf(cal.curMonthKey);
    const visibleMonths = curIdx >= 0 ? cal.monthsOrdered.slice(Math.max(0, curIdx - 1)) : cal.monthsOrdered;

    if (!state.calModalMonth || (state.calModalMonth !== 'ALL' && !cal.weeksByMonth[state.calModalMonth])) {
      state.calModalMonth = cal.curMonthKey;
    }

    if (pillsWrap) {
      const items = [
        { key: 'ALL', label: 'Tất cả tháng' },
        ...visibleMonths.map(k => ({ key: k, label: cal.weeksByMonth[k].mLabelShort }))
      ];
      pillsWrap.innerHTML = items.map(it => {
        const active = state.calModalMonth === it.key;
        return `<button type="button" class="kv2-rcal-month-pill ${active ? 'active' : ''}" onclick="window.chonThangModalLichRider('${it.key}')">${esc(it.label)}</button>`;
      }).join('');
    }

    const keysToShow = state.calModalMonth === 'ALL' ? visibleMonths : [state.calModalMonth].filter(k => cal.weeksByMonth[k]);
    let html = '';

    keysToShow.forEach(mKey => {
      const mObj = cal.weeksByMonth[mKey];
      if (!mObj) return;
      html += `
        <div class="kv2-rcal-card">
          <div class="kv2-rcal-head">
            <span><i class="bi bi-calendar-week text-warning me-2"></i>${esc(mObj.mLabelFull)}</span>
            <span class="badge bg-secondary rounded-pill">${mObj.weeks.length} tuần</span>
          </div>
          <div class="table-responsive">
            <table class="kv2-rcal-table">
              <thead>
                <tr>
                  <th class="text-start ps-2">Tuần</th>
                  <th>T2</th><th>T3</th><th>T4</th><th>T5</th><th>T6</th><th>T7</th><th class="text-warning">CN</th>
                </tr>
              </thead>
              <tbody>`;

      mObj.weeks.forEach(wk => {
        const trCls = wk.isCurWeek ? 'is-cur-week' : (wk.isNextWeek ? 'is-next-week' : '');
        const wkTag = wk.isCurWeek
          ? '<span class="badge bg-primary ms-1" style="font-size:9px;">Đang xem</span>'
          : (wk.isNextWeek ? '<span class="badge bg-success ms-1" style="font-size:9px;">Tuần sau</span>' : '');
        const wkTitleCls = wk.isCurWeek ? 'text-primary' : (wk.isNextWeek ? 'text-success' : 'text-dark');

        html += `
          <tr class="${trCls}">
            <td class="kv2-rcal-week-col">
              <div class="fw-bold ${wkTitleCls}" style="font-size:11.5px;">Tuần ${wk.weekNo}${wkTag}</div>
              <div class="text-muted font-monospace" style="font-size:10px;">${wk.startLabel} → ${wk.endLabel}</div>
            </td>`;

        wk.days.forEach(d => {
          const sheetRaw = sheetOffMap.get(d.ddmm) || '';
          const isSheetOff = Boolean(sheetRaw);
          const isPicked = state.specialSelectedIsos.includes(d.iso);
          let cls = 'kv2-rcal-day-btn';
          if (isPicked) cls += isPhep ? ' is-picked-phep' : ' is-picked-dx';
          else if (isSheetOff) cls += ' is-sheet-off';
          else if (d.spec) cls += ' is-special';
          if (d.isPast && !isSheetOff && !isPicked) cls += ' is-past';

          const bangHtml = d.spec ? `<span class="kv2-rcal-spec-bang" title="${esc(d.spec.label)}">!</span>` : '';
          const tip = isSheetOff
            ? `Đã có lịch ${sheetRaw} trên Sheet`
            : (d.spec ? `${d.ddmm} — ${d.spec.label}` : `Chạm chọn ${d.thuFull} (${d.ddmm})`);

          html += `
            <td>
              <button type="button" class="${cls}" title="${esc(tip)}" onclick="window.toggleNgayTrongModalLichRider('${d.iso}', ${isSheetOff ? 'true' : 'false'}, '${esc(sheetRaw)}')">
                ${d.ddmm}${isPicked ? ' *' : ''}${bangHtml}
              </button>
            </td>`;
        });
        html += '</tr>';
      });

      html += '</tbody></table></div></div>';
    });

    bodyEl.innerHTML = html || '<div class="text-center text-muted py-4">Không có dữ liệu lịch tháng.</div>';

    if (footerEl) {
      if (state.specialSelectedIsos.length === 0) {
        footerEl.innerHTML = '<span class="text-muted">Chưa chọn ngày nào — chạm vào các ô ngày bên trên</span>';
      } else {
        footerEl.innerHTML = `Đã chọn <span class="badge bg-primary">${state.specialSelectedIsos.length} ngày</span>: <span class="font-monospace text-primary">${state.specialSelectedIsos.map(isoToDdMm).join(', ')}</span>`;
      }
    }
    syncModalAlertMirror();
  }

  function syncModalAlertMirror() {
    const wrap = document.getElementById('riderCalModalAlertWrap');
    if (!wrap) return;
    const alertBox = document.getElementById('hubSpDynamicAlert');
    const dupBox = document.getElementById('hubSpDupSelfBox');
    let h = '';
    if (dupBox && !dupBox.classList.contains('d-none') && dupBox.innerHTML.trim()) {
      h += `<div class="kv2-dup-alert-box mb-2">${dupBox.innerHTML}</div>`;
    }
    if (alertBox && !alertBox.classList.contains('d-none') && alertBox.innerHTML.trim() && state.specialMode === 'DOT_XUAT') {
      h += `<div class="${alertBox.className} mb-1">${alertBox.innerHTML}</div>`;
    }
    if (h) {
      wrap.innerHTML = h;
      wrap.classList.remove('d-none');
    } else {
      wrap.innerHTML = '';
      wrap.classList.add('d-none');
    }
  }

  function napTabSpecialHub(mode = 'DOT_XUAT') {
    window.chonCheDoSpecialHub(mode || 'DOT_XUAT');
    renderChonNgayTheoOHub();
    window.kiemTraNgaySpecialHub(false);
  }

  window.chonCheDoSpecialHub = function (mode) {
    state.specialMode = mode === 'DOT_XUAT' ? 'DOT_XUAT' : 'PHEP';
    const isPhep = state.specialMode === 'PHEP';
    document.getElementById('hubSpCardPhep')?.classList.toggle('is-green', isPhep);
    document.getElementById('hubSpCardDotXuat')?.classList.toggle('is-red', !isPhep);
    document.getElementById('hubSpSubTypeWrap')?.classList.toggle('d-none', isPhep);
    const lblProof = document.getElementById('hubSpProofLabel');
    if (lblProof) {
      lblProof.innerHTML = isPhep
        ? '<i class="bi bi-camera-fill me-1"></i>Ảnh chụp màn hình App Rider đã ĐK Phép (Bắt buộc):'
        : '<i class="bi bi-camera-fill me-1"></i>Ảnh minh chứng (bắt buộc khi nghỉ đột xuất trong tuần):';
    }
    const btn = document.getElementById('hubBtnSubmitSpecial');
    if (btn) {
      btn.className = isPhep ? 'btn btn-success w-100 fw-bold py-2 shadow-sm' : 'btn btn-danger w-100 fw-bold py-2 shadow-sm';
      btn.innerHTML = isPhep
        ? '<i class="bi bi-send-fill me-1"></i>Gửi đơn OFF PHÉP ngay'
        : '<i class="bi bi-send-fill me-1"></i>Gửi Đăng Ký OFF';
    }
    renderChonNgayTheoOHub();
    window.kiemTraNgaySpecialHub(false);
    if (document.getElementById('modalChonLichSauTuanRider')?.classList.contains('show')) {
      renderModalLichThangRider();
    }
  };

  window.chonPhamViSpecialHub = function (val) {
    state.specialSubType = val || 'OFF';
    const map = { 'OFF': 'hubSpSub_OFF', 'OFF PICK': 'hubSpSub_PICK', 'OFF DELI': 'hubSpSub_DELI' };
    Object.entries(map).forEach(([k, id]) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.className = k === state.specialSubType
        ? 'btn btn-xs btn-danger fw-bold flex-fill py-1'
        : 'btn btn-xs btn-outline-secondary bg-white fw-bold flex-fill py-1';
    });
  };

  function renderChonNgayTheoOHub() {
    const gridCur = document.getElementById('hubSpCurWeekGrid');
    const chipsWrap = document.getElementById('hubSpOddChipsWrap');
    const isPhep = state.specialMode === 'PHEP';
    const curWeek = getCurrentWeek7DaysVN();
    const curWeekLastIso = curWeek[curWeek.length - 1]?.iso || '';
    const beyondSelectedCount = state.specialSelectedIsos.filter(iso => curWeekLastIso && iso > curWeekLastIso).length;

    if (gridCur) {
      const tiles7 = curWeek.map(d => {
        const picked = state.specialSelectedIsos.includes(d.iso);
        const cls = `kv2-curweek-pill ${d.isToday ? 'is-today' : ''} ${picked ? (isPhep ? 'is-picked-phep' : 'is-picked') : ''} ${d.isPast ? 'is-past' : ''}`;
        return `
          <div class="${cls}" onclick="window.toggleNgayOHub('${d.iso}')" title="${d.thuNgan} (${d.ddmm})">
            <div>${d.thuNgan}${d.isToday ? ' •' : ''}</div>
            <div class="font-monospace" style="font-size:10.5px;">${d.ddmm}</div>
          </div>`;
      }).join('');
      const moreCls = `kv2-curweek-pill is-more-btn ${beyondSelectedCount > 0 ? 'is-open' : ''}`;
      const moreTile = `
        <div class="${moreCls}" onclick="window.toggleMoRongSauTuanHub()" title="Bấm mở bảng lịch theo tháng/tuần để chọn ngày sau tuần hiện tại">
          <div style="font-size:14px; line-height:1;">•••</div>
          <div style="font-size:9.5px; margin-top:2px;">${beyondSelectedCount > 0 ? `+${beyondSelectedCount} chọn` : 'Chọn sau'}</div>
        </div>`;
      gridCur.innerHTML = tiles7 + moreTile;
    }

    if (chipsWrap) {
      if (state.specialSelectedIsos.length === 0) {
        chipsWrap.innerHTML = '<span class="text-muted small" style="font-size:10.5px;">Chạm vào các ô ngày ở trên để chọn (bấm ô <b>•••</b> để mở bảng lịch theo tháng/tuần).</span>';
      } else {
        chipsWrap.innerHTML = state.specialSelectedIsos.map(iso => {
          const isOverWeek = curWeekLastIso && iso > curWeekLastIso;
          return `
            <span class="kv2-multi-day-chip ${isPhep ? 'is-phep' : ''}">
              <span class="font-monospace">${esc(isoToFullVN(iso))}${(!isPhep && isOverWeek) ? ' ⚠️' : ''}</span>
              <button type="button" onclick="window.xoaNgayLeSpecialHub('${esc(iso)}')" title="Bỏ chọn ngày này">&times;</button>
            </span>`;
        }).join('') + `<span class="badge bg-dark align-self-center ms-1">${state.specialSelectedIsos.length} ngày</span>`;
      }
    }
  }

  window.toggleNgayOHub = function (iso) {
    const idx = state.specialSelectedIsos.indexOf(iso);
    if (idx === -1) state.specialSelectedIsos.push(iso);
    else state.specialSelectedIsos.splice(idx, 1);
    state.specialSelectedIsos.sort();
    renderChonNgayTheoOHub();
    window.kiemTraNgaySpecialHub(true);
  };

  window.xoaNgayLeSpecialHub = function (iso) {
    state.specialSelectedIsos = state.specialSelectedIsos.filter(x => x !== iso);
    renderChonNgayTheoOHub();
    window.kiemTraNgaySpecialHub(false);
    if (document.getElementById('modalChonLichSauTuanRider')?.classList.contains('show')) {
      renderModalLichThangRider();
    }
  };

  window.boNgayLoTuanSpecialHub = function () {
    const curWeek = getCurrentWeek7DaysVN();
    const lastIso = curWeek[curWeek.length - 1]?.iso || '';
    state.specialSelectedIsos = state.specialSelectedIsos.filter(iso => !lastIso || iso <= lastIso);
    renderChonNgayTheoOHub();
    window.kiemTraNgaySpecialHub(false);
    if (document.getElementById('modalChonLichSauTuanRider')?.classList.contains('show')) {
      renderModalLichThangRider();
    }
    notify('✅ Đã bỏ các ngày lố qua tuần hiện tại!', 'success', 2600);
  };

  window.boNgayTrungSpecialHub = function () {
    const dup = kiemTraTrungDonCuaToi(state.specialSelectedIsos, { isFullWeek: false });
    const dupSet = new Set(dup.dupIsos);
    state.specialSelectedIsos = state.specialSelectedIsos.filter(x => !dupSet.has(x));
    renderChonNgayTheoOHub();
    window.kiemTraNgaySpecialHub(false);
    if (document.getElementById('modalChonLichSauTuanRider')?.classList.contains('show')) {
      renderModalLichThangRider();
    }
    notify('✅ Đã loại bỏ các ngày đã đăng ký trùng!', 'success', 2800);
  };

  function getSelectedSpecialIsos() {
    return [...state.specialSelectedIsos].sort();
  }

  window.kiemTraNgaySpecialHub = function (allowAutoRedirect = false) {
    const alertBox = document.getElementById('hubSpDynamicAlert');
    const dupBox = document.getElementById('hubSpDupSelfBox');
    const isos = getSelectedSpecialIsos();
    const isPhep = state.specialMode === 'PHEP';

    // 1. Kiểm tra trùng đơn của chính mình (Realtime)
    if (dupBox) {
      const dupInfo = kiemTraTrungDonCuaToi(isos, { isFullWeek: false });
      if (dupInfo.hasDup) {
        dupBox.innerHTML = renderCanhBaoTrungDonHtml(dupInfo, 'window.boNgayTrungSpecialHub()');
        dupBox.classList.remove('d-none');
      } else {
        dupBox.classList.add('d-none');
        dupBox.innerHTML = '';
      }
    }

    if (!alertBox) { syncModalAlertMirror(); return false; }
    if (isos.length === 0) { alertBox.classList.add('d-none'); syncModalAlertMirror(); return false; }

    if (isPhep) {
      alertBox.className = 'alert alert-success py-2 px-2 mb-2 small';
      alertBox.innerHTML = `✅ <b>OFF PHÉP (Phép năm):</b> Đã chọn <b>${isos.length} ngày</b> — Gửi tự do mọi ngày (kể cả tuần sau / tháng sau), không phụ thuộc cổng T5–T7.`;
      syncModalAlertMirror();
      return false;
    }

    // 2. Ở chế độ OFF Đột xuất: Kiểm tra chọn LỐ TUẦN HIỆN TẠI (sau Chủ nhật tuần này)
    const curWeek = getCurrentWeek7DaysVN();
    const curWeekLastIso = curWeek[curWeek.length - 1]?.iso || '';
    const nextWeekDays = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    const nextWeekIsoSet = new Set(nextWeekDays.map(d => d.iso));
    const maxNextIso = nextWeekDays.length ? nextWeekDays[nextWeekDays.length - 1].iso : '';

    const overCurWeekHits = curWeekLastIso ? isos.filter(iso => iso > curWeekLastIso) : [];
    const nextWeekHits = isos.filter(iso => nextWeekIsoSet.has(iso));
    const beyondNextWeekHits = maxNextIso ? isos.filter(iso => iso > maxNextIso) : [];
    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function') ? kiemTraTrongKhungMoTuanSauVN() : { isOpen: false, mode: 'LOCKED_EARLY' };

    if (beyondNextWeekHits.length > 0) {
      alertBox.className = 'alert alert-danger border-danger py-2 px-2 mb-2 small';
      alertBox.innerHTML = `
        <div class="fw-bold"><i class="bi bi-exclamation-triangle-fill me-1"></i>CẢNH BÁO CHỌN LỐ TUẦN HIỆN TẠI!</div>
        <div>Ngày <b>${beyondNextWeekHits.map(isoToDdMm).join(', ')}</b> vượt xa tuần sau — chỉ <b>🏖️ OFF PHÉP</b> (đã ĐK trên App Rider) mới gửi trước được!</div>
        <div class="d-flex gap-1 mt-1">
          <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold py-0 px-2" style="font-size:10.5px;" onclick="window.boNgayLoTuanSpecialHub()">✂️ Bỏ ngày lố tuần</button>
          <button type="button" class="btn btn-xs btn-success fw-bold py-0 px-2" style="font-size:10.5px;" onclick="window.chonCheDoSpecialHub('PHEP')">Chuyển sang OFF PHÉP →</button>
        </div>`;
      syncModalAlertMirror();
      return false;
    }

    if (nextWeekHits.length > 0) {
      if (portal.isOpen) {
        if (allowAutoRedirect) {
          state.specialSelectedIsos = state.specialSelectedIsos.filter(x => !nextWeekIsoSet.has(x));
          const lblHit = nextWeekHits.map(isoToDdMm).join(', ');
          notify(`📅 Ngày ${lblHit} lố qua tuần sau (cổng đang mở) — Đã tự động mở giao diện ĐK OFF tuần sau!`, 'info', 4200);
          window.chuyenTabTrungTamOff('week', {
            preselectIsos: nextWeekHits,
            bannerText: `📅 Bạn vừa chọn ngày ${lblHit} thuộc tuần sau — đã tự động chuyển sang giao diện ĐK OFF tuần sau!`
          });
          return true;
        }
        const isosJson = esc(JSON.stringify(nextWeekHits)).replace(/"/g, '&quot;');
        alertBox.className = 'alert alert-primary py-2 px-2 mb-2 small d-flex justify-content-between align-items-center gap-2';
        alertBox.innerHTML = `<span>⚠️ Bạn chọn lố sang tuần sau (<b>${nextWeekHits.map(isoToDdMm).join(', ')}</b>) &amp; cổng tuần đang MỞ!</span><button type="button" class="btn btn-xs btn-primary fw-bold flex-shrink-0" onclick='window.dongModalLichThangRider(); window.chuyenTabTrungTamOff("week", { preselectIsos: ${isosJson} })'>Mở Tuần sau →</button>`;
        syncModalAlertMirror();
        return false;
      }
      if (portal.mode === 'SUNDAY_CLOSED') {
        alertBox.className = 'alert alert-warning border-danger py-2 px-2 mb-2 small text-dark';
        alertBox.innerHTML = `
          <div class="fw-bold text-danger"><i class="bi bi-exclamation-triangle-fill me-1"></i>CẢNH BÁO CHỌN LỐ TUẦN HIỆN TẠI (${nextWeekHits.map(isoToDdMm).join(', ')})!</div>
          <div>Ngày này thuộc <b>tuần sau</b> (cổng tuần đã chốt tối Thứ 7) — đơn vẫn gửi được nhưng bạn bắt buộc <b>liên hệ Phúc Anh</b> để duyệt!</div>
          <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold mt-1 py-0 px-2" style="font-size:10.5px;" onclick="window.boNgayLoTuanSpecialHub()">✂️ Bỏ ngày lố tuần</button>`;
        syncModalAlertMirror();
        return false;
      }
      alertBox.className = 'alert alert-danger border-danger py-2 px-2 mb-2 small';
      alertBox.innerHTML = `
        <div class="fw-bold"><i class="bi bi-lock-fill me-1"></i>CẢNH BÁO CHỌN LỐ TUẦN HIỆN TẠI (${nextWeekHits.map(isoToDdMm).join(', ')})!</div>
        <div>Ngày này thuộc <b>tuần sau</b> — cổng ĐK lịch tuần chỉ mở <b>Thứ 5 → Thứ 7</b>. Vui lòng bỏ ngày lố tuần hoặc chọn <b>🏖️ OFF PHÉP</b> nếu đã ĐK trên App Rider!</div>
        <div class="d-flex gap-1 mt-1">
          <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold py-0 px-2" style="font-size:10.5px;" onclick="window.boNgayLoTuanSpecialHub()">✂️ Bỏ ngày lố tuần</button>
          <button type="button" class="btn btn-xs btn-success fw-bold py-0 px-2" style="font-size:10.5px;" onclick="window.chonCheDoSpecialHub('PHEP')">Chuyển OFF PHÉP →</button>
        </div>`;
      syncModalAlertMirror();
      return false;
    }

    if (overCurWeekHits.length > 0) {
      alertBox.className = 'alert alert-warning border-danger py-2 px-2 mb-2 small text-dark';
      alertBox.innerHTML = `⚠️ <b>Cảnh báo:</b> Bạn đang chọn ngày lố tuần hiện tại (<b>${overCurWeekHits.map(isoToDdMm).join(', ')}</b>)!`;
      syncModalAlertMirror();
      return false;
    }

    alertBox.className = 'alert alert-warning py-2 px-2 mb-2 small text-dark';
    alertBox.innerHTML = `⚡ <b>OFF đột xuất trong tuần (${isos.length} ngày):</b> Vui lòng ghi rõ lý do &amp; đính kèm ảnh minh chứng để FTE duyệt nhanh.`;
    syncModalAlertMirror();
    return false;
  };

  window.guiDonSpecialTuHub = async function () {
    const user = getLoggedRider();
    if (!user) return;
    const isPhep = state.specialMode === 'PHEP';
    const loaiOff = isPhep ? 'OFF PHÉP' : (state.specialSubType || 'OFF');
    const isos = getSelectedSpecialIsos();
    const lydo = (document.getElementById('hubSpReason')?.value || '').trim();
    const file = document.getElementById('hubSpProofFile')?.files?.[0] || null;

    if (isos.length === 0) return notify('⚠️ Vui lòng chạm chọn ít nhất 1 ô ngày xin nghỉ!', 'warning');
    if (lydo.length < 3) return notify('⚠️ Vui lòng ghi rõ lý do xin nghỉ!', 'warning');

    // Kiểm tra trùng đơn tránh chồng task
    const dupCheck = kiemTraTrungDonCuaToi(isos, { isFullWeek: false });
    let forceConfirmDup = false;
    if (dupCheck.hasDup) {
      if (dupCheck.allPendingExact) {
        notify('🚫 Toàn bộ ngày bạn chọn đang có đơn CHỜ DUYỆT rồi! Hãy vào tab "Đơn của tôi" để Sửa đơn cũ thay vì gửi chồng đơn mới!', 'danger', 5500);
        window.chuyenTabTrungTamOff('history', { forceRefresh: true });
        return;
      }
      const dupTxt = dupCheck.hits.map(h => `${h.ddmm} (${h.trangThai})`).join(', ');
      if (!confirm(`⚠️ CẢNH BÁO TRÙNG ĐƠN: Các ngày (${dupTxt}) đã có đơn trước đó!\n\nBấm [Hủy] để bỏ ngày trùng (khuyên dùng) hoặc [OK] nếu chắc chắn vẫn gửi.`)) {
        return;
      }
      forceConfirmDup = true;
    }

    // Kiểm tra luật chọn lố tuần hiện tại (chỉ áp dụng khi KHÔNG phải OFF PHÉP)
    let isSundayLate = false;
    if (!isPhep) {
      const nextWeekDays = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
      const nextWeekIsoSet = new Set(nextWeekDays.map(d => d.iso));
      const maxNextIso = nextWeekDays.length ? nextWeekDays[nextWeekDays.length - 1].iso : '';
      const nextWeekHits = isos.filter(iso => nextWeekIsoSet.has(iso));
      const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function') ? kiemTraTrongKhungMoTuanSauVN() : { isOpen: false, mode: 'LOCKED_EARLY' };
      if (maxNextIso && isos.some(iso => iso > maxNextIso)) {
        return notify('⏳ Có ngày lố quá tuần sau — chỉ OFF PHÉP mới gửi trước được!', 'warning', 5000);
      }
      if (nextWeekHits.length > 0) {
        if (portal.isOpen) {
          notify('📅 Đã tự động chuyển sang Tab Tuần sau với đúng ngày bạn chọn!', 'info');
          window.chuyenTabTrungTamOff('week', { preselectIsos: nextWeekHits });
          return;
        }
        if (portal.mode === 'LOCKED_EARLY') {
          return notify('🔒 Cổng lịch tuần sau chỉ mở T5–T7! Hãy bỏ ngày lố tuần hoặc chọn thẻ OFF PHÉP.', 'danger', 5200);
        }
        if (portal.mode === 'SUNDAY_CLOSED') isSundayLate = true;
      }
    }

    if (isPhep && !file) {
      return notify('⚠️ Nghỉ OFF PHÉP (Phép năm): Bắt buộc tải ảnh chụp màn hình App Rider đã ĐK phép!', 'warning', 5000);
    }

    const isMulti = isos.length >= 2;
    const dateRangeTxt = isMulti
      ? `${isos.map(isoToDdMm).join(', ')} (${isos.length} ngày)`
      : `${isoToFullVN(isos[0])} (1 ngày)`;
    if (!confirm(`Xác nhận gửi đơn ${loaiOff}:\n• Ngày nghỉ: ${dateRangeTxt}\n• Lý do: ${lydo}`)) return;

    const btn = document.getElementById('hubBtnSubmitSpecial');
    const origHtml = btn ? btn.innerHTML : '';
    let base64Img = '';
    if (file && typeof nenAnhMinhChungSacNet === 'function') base64Img = await nenAnhMinhChungSacNet(file);
    const sundayTag = isSundayLate ? ' [ĐK CHỦ NHẬT - LIÊN HỆ PHÚC ANH]' : '';

    const bodyData = {
      riderId: user.id,
      riderName: user.name,
      ngayBatDau: isos[0],
      ngayKetThuc: isos[isos.length - 1],
      selectedDates: isMulti ? isos : undefined,
      tongNgay: isos.length,
      lyDo: `[${loaiOff}] ${lydo}${sundayTag}`,
      hinhAnhBase64: base64Img,
      isOffPhep: isPhep,
      confirmDuplicate: forceConfirmDup
    };

    await guiCreateOffCoXuLyTrungDon(bodyData, btn, origHtml, async () => {
      state.specialSelectedIsos = [];
      state.specialShowMoreAfterWeek = false;
      if (document.getElementById('hubSpReason')) document.getElementById('hubSpReason').value = '';
      if (document.getElementById('hubSpProofFile')) document.getElementById('hubSpProofFile').value = '';
      renderChonNgayTheoOHub();
      if (typeof loadLichSuCuaRider === 'function') loadLichSuCuaRider(user.id);
      window.chuyenTabTrungTamOff('history', { forceRefresh: true });
    });
  };

  // ==================== TAB 3: ĐỔI / HỦY OFF (1 CHIỀU + 2 BÊN + LÀM BÙ) ====================
  window.kiemTraTrungDoiHuyHub = function () {
    const box = document.getElementById('hubSwapDupAlertBox');
    if (!box) return;
    const oldDdMm = getEffectiveOldOffDdMm();
    if (!oldDdMm) { box.classList.add('d-none'); return; }
    const reqs = Array.isArray(window._lastRiderMyRequestsList) ? window._lastRiderMyRequestsList : [];
    const hit = reqs.find(r => {
      const st = String(r.trangThai || 'Chờ duyệt').toLowerCase();
      if (!st.includes('chờ') && !st.includes('bổ sung')) return false;
      const blob = `${r.ngayNghi || ''} ${r.lyDo || ''}`;
      return blob.includes(oldDdMm) && (blob.includes('ĐỔI NGÀY OFF') || blob.includes('LÀM BÙ') || blob.includes('HỦY OFF'));
    });
    if (hit) {
      box.innerHTML = `
        <div class="fw-bold text-danger"><i class="bi bi-exclamation-octagon-fill me-1"></i>TRÙNG YÊU CẦU ĐỔI / HỦY NGÀY ${esc(oldDdMm)}!</div>
        <div class="text-dark mt-1">Bạn đã có 1 yêu cầu Đổi / Hủy cho ngày <b>${esc(oldDdMm)}</b> đang ở trạng thái <b>${esc(hit.trangThai || 'Chờ duyệt')}</b> — không cần gửi lại để tránh chồng đơn!</div>
        <button type="button" class="btn btn-xs btn-danger fw-bold mt-1 py-0 px-2" style="font-size:10.5px;" onclick="window.chuyenTabTrungTamOff('history', { forceRefresh: true })">📜 Xem đơn đã gửi →</button>`;
      box.classList.remove('d-none');
    } else {
      box.classList.add('d-none');
      box.innerHTML = '';
    }
  };

  async function napTabSwapHub() {
    const user = getLoggedRider();
    if (!user) return;
    const pillsWrap = document.getElementById('hubSwapMyOffPills');
    const manualInp = document.getElementById('hubSwapOldManual');
    const offs = getMyUpcomingOffs(user.id);

    if (offs.length > 0 && (!state.selectedOldOffDdMm || !offs.some(o => o.ddmm === state.selectedOldOffDdMm))) {
      state.selectedOldOffDdMm = offs[0].ddmm;
    }

    if (pillsWrap) {
      const pillsHtml = offs.map(o => `
        <button type="button" class="kv2-hub-off-pill ${state.selectedOldOffDdMm === o.ddmm ? 'active' : ''}" onclick="window.chonNgayCuSwapHub('${esc(o.ddmm)}')">
          ${esc(o.label)}
        </button>`).join('');
      const manBtn = `<button type="button" class="kv2-hub-off-pill ${state.selectedOldOffDdMm === '__MANUAL__' ? 'active' : ''}" onclick="window.chonNgayCuSwapHub('__MANUAL__')">+ Ngày khác</button>`;
      pillsWrap.innerHTML = pillsHtml + manBtn;
      if (offs.length === 0) {
        state.selectedOldOffDdMm = '__MANUAL__';
        if (manualInp) manualInp.classList.remove('d-none');
      } else if (manualInp) {
        manualInp.classList.toggle('d-none', state.selectedOldOffDdMm !== '__MANUAL__');
      }
    }

    window.chonKieuDoiHub(state.swapSubMode);
    window.kiemTraTrungDoiHuyHub();

    if (typeof window.taiDoiOffHaiBenChoRider === 'function') await window.taiDoiOffHaiBenChoRider(true);
    const d = window._kv2RiderSwapData || {};
    const swaps = d.swaps || [];
    const incoming = swaps.filter(s => s.status === 'Chờ đồng đội xác nhận' && (String(s.riderBId) === String(user.id) || s.isDemo));

    document.getElementById('hubDotSwap')?.classList.toggle('d-none', incoming.length === 0);
    const incBox = document.getElementById('hubSwapIncomingBox');
    if (incBox) {
      if (incoming.length === 0) {
        incBox.classList.add('d-none');
        incBox.innerHTML = '';
      } else {
        incBox.classList.remove('d-none');
        incBox.innerHTML = incoming.map(s => {
          const safeId = esc(s.id).replace(/'/g, "\\'");
          return `
            <div class="p-2 px-3 rounded-3 bg-warning-subtle border border-warning shadow-sm mb-2" style="font-size:11.5px;">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <span class="fw-bold text-danger"><i class="bi bi-bell-fill me-1"></i>Lời mời Đổi OFF 2 bên!</span>
                <span class="badge bg-danger">Chờ bạn duyệt</span>
              </div>
              <div class="text-dark"><b>${esc(s.riderAName)}</b> đổi: họ đi làm <b>${esc(s.dateA)}</b> ⇄ bạn đi làm <b>${esc(s.dateB)}</b> &amp; nghỉ <b>${esc(s.dateA)}</b></div>
              <div class="text-muted mt-1" style="font-size:10.5px;">Lý do: ${esc(s.reason || '—')}</div>
              <div class="d-flex gap-2 mt-2">
                <button type="button" class="btn btn-xs btn-success fw-bold flex-fill py-1" onclick="window.phanHoiDoiOffHaiBen('${safeId}', 'ACCEPT').then(()=>setTimeout(()=>window.chuyenTabTrungTamOff('swap'),400))">✅ Đồng ý đổi</button>
                <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold px-3 py-1" onclick="window.phanHoiDoiOffHaiBen('${safeId}', 'DECLINE').then(()=>setTimeout(()=>window.chuyenTabTrungTamOff('swap'),400))">❌ Từ chối</button>
              </div>
            </div>`;
        }).join('');
      }
    }

    const lblGrp = document.getElementById('hubSwGroupLbl');
    if (lblGrp) lblGrp.innerText = d.nhomOff || 'Nhóm của tôi';
    const selMate = document.getElementById('hubSwTeammateSel');
    const mates = d.teammates || [];
    if (selMate) {
      selMate.innerHTML = mates.length === 0
        ? '<option value="">Không có đồng đội cùng phường</option>'
        : mates.map(m => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.id)})${m.offDates?.length ? ' • OFF: ' + m.offDates.map(x => x.dateStr).join(', ') : ''}</option>`).join('');
    }
    window.capNhatChipNgayDongDoiHub();

    const histEl = document.getElementById('hubSwHistoryList');
    if (histEl) {
      histEl.innerHTML = swaps.length === 0
        ? '<div class="text-muted text-center py-1">Chưa có đề nghị đổi 2 bên nào.</div>'
        : swaps.slice(0, 6).map(s => {
            const stCls = s.status === 'Đã duyệt' ? 'bg-success' : (s.status.includes('từ chối') ? 'bg-danger' : (s.status === 'Chờ Admin duyệt' ? 'bg-primary' : 'bg-warning text-dark'));
            return `
              <div class="p-2 rounded bg-light border d-flex justify-content-between align-items-center gap-2" style="font-size:11px;">
                <div><b>${esc(s.riderAName)}</b> (${esc(s.dateA)}) ⇄ <b>${esc(s.riderBName)}</b> (${esc(s.dateB)})</div>
                <span class="badge ${stCls} flex-shrink-0">${esc(s.status)}</span>
              </div>`;
          }).join('');
    }
  }

  window.chonNgayCuSwapHub = function (ddmm) {
    state.selectedOldOffDdMm = ddmm;
    document.querySelectorAll('#hubSwapMyOffPills .kv2-hub-off-pill').forEach(btn => {
      const txt = btn.innerText || '';
      const isAct = ddmm === '__MANUAL__' ? txt.includes('Ngày khác') : txt.includes(ddmm);
      btn.classList.toggle('active', isAct);
    });
    document.getElementById('hubSwapOldManual')?.classList.toggle('d-none', ddmm !== '__MANUAL__');
    window.kiemTraTrungDoiHuyHub();
  };

  window.chonKieuDoiHub = function (mode) {
    state.swapSubMode = ['ONE_WAY', 'TWO_WAY', 'CANCEL'].includes(mode) ? mode : 'ONE_WAY';
    const styles = {
      ONE_WAY: ['btn-primary', 'btn-outline-primary'],
      TWO_WAY: ['btn-success', 'btn-outline-success'],
      CANCEL: ['btn-dark', 'btn-outline-dark']
    };
    ['ONE_WAY', 'TWO_WAY', 'CANCEL'].forEach(k => {
      document.getElementById('hubSwPane_' + k)?.classList.toggle('d-none', k !== state.swapSubMode);
      const b = document.getElementById('hubSwBtn_' + k);
      if (b) b.className = `btn btn-xs ${k === state.swapSubMode ? styles[k][0] : styles[k][1]} fw-bold flex-fill py-1`;
    });
  };

  window.capNhatChipNgayDongDoiHub = function () {
    const selId = document.getElementById('hubSwTeammateSel')?.value || '';
    const peer = (window._kv2RiderSwapData?.teammates || []).find(m => String(m.id) === String(selId));
    const wrap = document.getElementById('hubSwPeerDateChips');
    if (!wrap) return;
    const dates = peer?.offDates || [];
    wrap.innerHTML = dates.length === 0
      ? '<span class="text-muted" style="font-size:10px;">Đồng đội chưa có ngày OFF sẵn — nhập tay DD/MM</span>'
      : dates.slice(0, 5).map(x => `<button type="button" class="btn btn-xs btn-outline-primary py-0 px-2 font-monospace" style="font-size:10.5px;" onclick="document.getElementById('hubSwDateB').value='${esc(x.dateStr)}'">${esc(x.dateStr)}</button>`).join('');
    const inpB = document.getElementById('hubSwDateB');
    if (inpB && dates.length > 0) inpB.value = dates[0].dateStr;
  };

  function getEffectiveOldOffDdMm() {
    if (state.selectedOldOffDdMm && state.selectedOldOffDdMm !== '__MANUAL__') return state.selectedOldOffDdMm;
    const raw = document.getElementById('hubSwapOldManual')?.value || '';
    if (raw.includes('-')) { const p = raw.split('-'); return `${p[2]}/${p[1]}`; }
    return raw.trim();
  }

  window.guiDoiMotChieuTuHub = async function (mode) {
    const user = getLoggedRider();
    if (!user) return;
    const ngayCu = getEffectiveOldOffDdMm();
    if (!ngayCu) return notify('⚠️ Vui lòng chọn ngày OFF cũ cần đổi/hủy!', 'warning');

    let ngayMoi = '';
    let lyDo = '';
    if (mode === 'DOI_NGAY') {
      const rawNew = document.getElementById('hubSwNewDate')?.value || '';
      if (!rawNew) return notify('⚠️ Vui lòng chọn ngày OFF mới muốn đổi sang!', 'warning');
      const p = rawNew.split('-');
      ngayMoi = p.length === 3 ? `${p[2]}/${p[1]}` : rawNew;
      if (ngayMoi === ngayCu) return notify('⚠️ Ngày mới phải khác ngày OFF cũ!', 'warning');
      lyDo = (document.getElementById('hubSwOneWayReason')?.value || '').trim();
      if (lyDo.length < 3) return notify('⚠️ Vui lòng nhập lý do xin đổi ngày OFF!', 'warning');
    } else {
      lyDo = (document.getElementById('hubSwCancelNote')?.value || '').trim();
    }

    const btnId = mode === 'DOI_NGAY' ? 'hubBtnSwOneWay' : 'hubBtnSwCancel';
    const btn = document.getElementById(btnId);
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi...'; }
    try {
      let res = await fetch(`${api()}/xin-off/doi-ngay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ mode, ngayCu, ngayMoi, lyDo, riderId: user.id, riderName: user.name })
      });
      let data = await res.json();
      if (res.status === 409 && data && data.needDuplicateConfirm) {
        if (!confirm(`⚠️ CẢNH BÁO TRÙNG ĐƠN:\n${data.message}\n\nBấm [Hủy] để tránh chồng task (khuyên dùng) hoặc [OK] nếu vẫn muốn gửi.`)) return;
        res = await fetch(`${api()}/xin-off/doi-ngay`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ mode, ngayCu, ngayMoi, lyDo, riderId: user.id, riderName: user.name, confirmDuplicate: true })
        });
        data = await res.json();
      }
      if (!res.ok || !data.success) throw new Error(data.message || 'Gửi thất bại!');
      notify('✅ ' + data.message, 'success', 5000);
      if (typeof loadLichSuCuaRider === 'function') loadLichSuCuaRider(user.id);
      window.chuyenTabTrungTamOff('history', { forceRefresh: true });
    } catch (e) {
      notify('❌ ' + e.message, 'danger');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
  };

  window.guiDoiHaiBenTuHub = async function () {
    const user = getLoggedRider();
    if (!user) return;
    const riderBId = document.getElementById('hubSwTeammateSel')?.value || '';
    const dateA = getEffectiveOldOffDdMm();
    const dateB = (document.getElementById('hubSwDateB')?.value || '').trim();
    const reason = (document.getElementById('hubSwTwoWayReason')?.value || '').trim();
    if (!riderBId) return notify('⚠️ Vui lòng chọn đồng đội cùng phường!', 'warning');
    if (!dateA || !dateB) return notify('⚠️ Vui lòng chọn đủ ngày OFF của bạn và ngày OFF muốn đổi lấy!', 'warning');
    if (dateA === dateB) return notify('⚠️ Hai ngày đổi phải khác nhau!', 'warning');

    const btn = document.getElementById('hubBtnSwTwoWay');
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi...'; }
    try {
      const res = await fetch(`${api()}/swap-off/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ riderBId, dateA, dateB, reason })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Không gửi được đề nghị!');
      notify('✅ ' + data.message, 'success', 5000);
      if (document.getElementById('hubSwTwoWayReason')) document.getElementById('hubSwTwoWayReason').value = '';
      await napTabSwapHub();
    } catch (e) {
      notify('❌ ' + e.message, 'danger');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
  };

  // ==================== TAB 4: ĐƠN CỦA TÔI ====================
  window.napTabLichSuHub = async function (force = false) {
    const user = getLoggedRider();
    if (!user) return;
    capNhatKhoiLichThangTrongHub(user.id);

    const listWrap = document.getElementById('hubHistoryCardsList');
    if (!listWrap) return;
    if (force || !Array.isArray(window._lastRiderMyRequestsList)) {
      listWrap.innerHTML = '<div class="text-center py-3 text-muted small"><span class="spinner-border spinner-border-sm text-primary me-1"></span>Đang tải đơn của bạn...</div>';
      try {
        const res = await fetch(`${api()}/xin-off/my-requests?riderId=${encodeURIComponent(user.id)}&_t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
        const d = await res.json();
        if (d && d.success) window._lastRiderMyRequestsList = d.data || [];
      } catch (e) {}
    }

    const reqs = Array.isArray(window._lastRiderMyRequestsList) ? [...window._lastRiderMyRequestsList] : [];
    const needInfoCnt = reqs.filter(r => String(r.trangThai || '').toLowerCase().includes('bổ sung')).length;
    document.getElementById('hubDotHistory')?.classList.toggle('d-none', needInfoCnt === 0);
    const cntTab = document.getElementById('hubCntHistoryTab');
    if (cntTab) cntTab.innerText = reqs.length ? `(${reqs.length})` : '';

    if (reqs.length === 0) {
      listWrap.innerHTML = '<div class="bg-white border rounded-3 p-4 text-center text-muted small">Bạn chưa gửi đơn xin OFF nào.</div>';
      return;
    }

    reqs.sort((a, b) => {
      const aNeed = String(a.trangThai || '').toLowerCase().includes('bổ sung') ? 0 : 1;
      const bNeed = String(b.trangThai || '').toLowerCase().includes('bổ sung') ? 0 : 1;
      return aNeed - bNeed;
    });

    window._riderMyReqByRow = window._riderMyReqByRow || {};
    listWrap.innerHTML = reqs.slice(0, 25).map(item => {
      const rowNum = parseInt(item.rowIndex, 10) || 0;
      window._riderMyReqByRow[rowNum] = item;
      const st = String(item.trangThai || 'Chờ duyệt').trim();
      const stLow = st.toLowerCase();
      const ngayHienThi = (typeof window.dinhDangChuoiNgayNghiKemThu === 'function')
        ? window.dinhDangChuoiNgayNghiKemThu(item.ngayNghi, item.timestamp)
        : (item.ngayNghi || '');
      const fte = (typeof window.chuanHoaTenFteChiTenClient === 'function')
        ? window.chuanHoaTenFteChiTenClient(item.nguoiDuyet || '')
        : String(item.nguoiDuyet || '').trim();

      let cardCls = 'bg-white border';
      let badgeHtml = `<span class="badge bg-secondary">${esc(st)}</span>`;
      let extraHtml = '';

      if (stLow.includes('bổ sung')) {
        const isChg = /(\[YÊU CẦU ĐỔI NGÀY OFF\]|đổi ngày off|đổi sang ngày|chọn ngày khác|ngày gợi ý)/i.test(String(item.yeuCauBoSung || ''));
        cardCls = 'bg-warning-subtle border-warning';
        badgeHtml = isChg
          ? '<span class="badge bg-danger text-white">🔁 Yêu cầu đổi ngày OFF</span>'
          : '<span class="badge bg-warning text-dark border border-dark">⚠️ Yêu cầu bổ sung</span>';
        extraHtml = `
          <div class="mt-1 text-dark" style="font-size:11px;">💬 <b>${esc(fte || 'Điều phối')}:</b> ${esc(item.yeuCauBoSung || 'Vui lòng bổ sung thông tin')}</div>
          <div class="text-danger fw-bold mt-1" style="font-size:10.5px;">🚫 Không gửi thêm đơn OFF mới — chọn đổi ngay hoặc gặp FTE:</div>
          <div class="d-flex flex-wrap gap-1 mt-1">
            <button type="button" class="btn btn-xs btn-primary text-white fw-bold flex-fill py-1" style="font-size:11px;" onclick="window.moBoSungThongTinDonOff(${rowNum}, { forceOpenChangeDate: ${isChg ? 'true' : 'false'} })">
              <i class="bi bi-calendar2-week-fill me-1"></i>${isChg ? 'Đổi ngày ngay →' : 'Bổ sung / Đổi ngày'}
            </button>
            <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold flex-fill py-1" style="font-size:11px;" onclick="window.boQuaDoiNgayVoBanGapFteRider && window.boQuaDoiNgayVoBanGapFteRider(${rowNum}, this)">
              <i class="bi bi-person-walking me-1"></i>Vô bàn gặp FTE
            </button>
          </div>`;
      } else if (stLow.includes('gặp fte')) {
        cardCls = 'bg-info-subtle border-info';
        badgeHtml = '<span class="badge bg-primary">🚶 Chờ vô bàn gặp FTE</span>';
        extraHtml = `<div class="mt-1 text-dark" style="font-size:10.5px;">Bạn đã chọn bỏ qua đổi online để vô bàn gặp trực tiếp FTE (không tạo thêm đơn OFF mới).</div>`;
      } else if (stLow.includes('duyệt') && !stLow.includes('chờ')) {
        badgeHtml = '<span class="badge bg-success">✅ Đã duyệt</span>';
        if (fte) extraHtml = `<div class="text-success mt-1" style="font-size:10.5px;"><i class="bi bi-person-check-fill me-1"></i>Duyệt bởi: <b>${esc(fte)}</b></div>`;
      } else if (stLow.includes('từ chối')) {
        badgeHtml = '<span class="badge bg-danger">❌ Từ chối</span>';
        if (item.lyDoTuChoi) extraHtml = `<div class="text-danger mt-1 p-1 px-2 rounded bg-danger-subtle" style="font-size:11px;">Lí do từ chối: <b>${esc(item.lyDoTuChoi)}</b></div>`;
      } else {
        extraHtml = `
          <div class="mt-1 d-flex justify-content-between align-items-center">
            <span class="text-muted" style="font-size:10.5px;">Gửi lúc: ${esc(item.timestamp)}</span>
            <button type="button" class="btn btn-xs btn-outline-primary py-0 px-2" style="font-size:10.5px;" onclick="window.moSuaDonXinOffTheoDong(${rowNum})">✏️ Sửa đơn</button>
          </div>`;
      }

      return `
        <div class="rounded-3 p-2 px-3 ${cardCls} shadow-sm" style="font-size:11.5px;">
          <div class="d-flex justify-content-between align-items-center gap-2">
            <div class="fw-bold text-dark">${esc(ngayHienThi)} <span class="badge bg-primary-subtle text-primary ms-1" style="font-size:10px;">${esc(item.tongNgay)}</span></div>
            ${badgeHtml}
          </div>
          ${extraHtml}
        </div>`;
    }).join('');

    window.capNhatTheTrungTamOffRider();
  };

  // ==================== ĐỒNG BỘ BADGE MENU ĐÁY & THANH TÓM TẮT TRANG CHỦ ====================
  window.capNhatTheTrungTamOffRider = function () {
    const user = getLoggedRider();
    if (!user) return;
    const mStats = computeMonthlyOffStats(user.id);
    const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    const holidays = detectNextWeekHolidays(days);
    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function') ? kiemTraTrongKhungMoTuanSauVN() : { isOpen: false };

    const nextBox = document.getElementById('hubHomeNextWeekStatus');
    const nextLbl = document.getElementById('hubHomeNextWeekRange');
    if (nextLbl && days.length === 7) nextLbl.innerText = `Tuần sau (${days[0].dateStr}→${days[6].dateStr})`;

    const reqs = Array.isArray(window._lastRiderMyRequestsList) ? window._lastRiderMyRequestsList : [];
    const needCnt = reqs.filter(r => String(r.trangThai || '').toLowerCase().includes('bổ sung')).length;
    const swaps = window._kv2RiderSwapData?.swaps || [];
    const incSwapCnt = swaps.filter(s => s.status === 'Chờ đồng đội xác nhận' && (String(s.riderBId) === String(user.id) || s.isDemo)).length;
    const totalAlerts = needCnt + incSwapCnt;

    // Badge trên nút đáy "📅 Lịch OFF"
    const bnavBadge = document.getElementById('badgeRiderBnavOff');
    if (bnavBadge) {
      bnavBadge.innerText = totalAlerts > 9 ? '9+' : String(totalAlerts);
      bnavBadge.classList.toggle('d-none', totalAlerts === 0);
    }

    if (nextBox) {
      const ownNextOffs = mStats.nextWeekOffs.filter(x => !holidays.has(x.ddmm));
      const nextDdMmSet = new Set(days.map(d => d.dateStr));
      let hasPendingFull = false;
      let hasPendingOff = false;
      reqs.forEach(r => {
        const st = String(r.trangThai || '').toLowerCase();
        if (st.includes('từ chối') || st.includes('hủy')) return;
        const blob = `${r.ngayNghi || ''} ${r.lyDo || ''}`;
        const matches = extractDdMmTokens(blob);
        if (matches.some(d => nextDdMmSet.has(d))) {
          if (/full/i.test(blob)) hasPendingFull = true;
          else if (matches.some(d => nextDdMmSet.has(d) && !holidays.has(d))) hasPendingOff = true;
        }
      });

      if (ownNextOffs.length > 0) nextBox.innerHTML = `<span class="text-success fw-bold">✅ ${ownNextOffs.map(x => `${x.thu} (${x.ddmm})`).join(', ')}</span>`;
      else if (hasPendingFull) nextBox.innerHTML = '<span class="text-success fw-bold">💚 Đã ĐK FULL tuần</span>';
      else if (hasPendingOff) nextBox.innerHTML = '<span class="text-primary fw-bold">⏳ Chờ duyệt</span>';
      else if (portal.isOpen) nextBox.innerHTML = '<span class="text-danger fw-bold">⚠️ Chưa ĐK (Mở T5–T7)</span>';
      else nextBox.innerHTML = '<span class="text-muted fw-semibold">🔒 Mở vào T5</span>';
    }

    const alertBadge = document.getElementById('hubHomeAlertBadge');
    if (alertBadge) {
      if (totalAlerts > 0) {
        alertBadge.innerText = `🔔 ${totalAlerts} cần xử lý`;
        alertBadge.classList.remove('d-none');
      } else {
        alertBadge.classList.add('d-none');
      }
    }
    if (typeof window.kiemTraCanhBaoYeuCauDoiNgayOffRider === 'function') {
      window.kiemTraCanhBaoYeuCauDoiNgayOffRider(reqs);
    }
  };

  // ==================== CẢNH BÁO GIAO DIỆN ĐỔI NGÀY OFF / BỔ SUNG (ĐỔI LIỀN HOẶC VÔ BÀN GẶP FTE — TRÁNH ĐK THÊM ĐƠN) ====================
  function damBaoModalCanhBaoDoiNgayOffDOM() {
    injectHubStyles();
    let el = document.getElementById('modalCanhBaoYeuCauDoiNgayOffRider');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'modalCanhBaoYeuCauDoiNgayOffRider';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Cảnh báo yêu cầu đổi ngày OFF từ Điều phối');
    el.innerHTML = `
      <div class="kv2-chg-off-card">
        <div class="kv2-chg-off-head">
          <div class="badge bg-warning text-dark fw-bold px-3 py-1 mb-2" style="border-radius:999px; font-size:11px;" id="chgOffAlertPill">🔁 ĐIỀU PHỐI YÊU CẦU ĐỔI NGÀY OFF</div>
          <div class="fw-bold" style="font-size:17px; line-height:1.28;" id="chgOffAlertTitle">Đơn xin OFF của bạn cần xử lý ngay!</div>
        </div>
        <div class="p-3">
          <div class="kv2-chg-off-reqbox mb-2" id="chgOffAlertBodyBox"></div>
          <div class="kv2-chg-off-warn-nodup mb-3">
            <b>🚫 KHÔNG đăng ký thêm đơn OFF mới!</b><br>
            Hãy chọn <b>1 trong 2 cách bên dưới</b> để xử lý trực tiếp trên đơn này (tránh chồng đơn cho Điều phối):
          </div>
          <button type="button" class="kv2-chg-off-cta-primary" id="btnChgOffDoNow">
            <i class="bi bi-calendar2-week-fill fs-5"></i>
            <span>Đổi ngày OFF ngay trên đơn này →</span>
          </button>
          <button type="button" class="kv2-chg-off-cta-skip" id="btnChgOffSkipMeetFte">
            <i class="bi bi-person-walking fs-5"></i>
            <span>Bỏ qua — Vô bàn gặp trực tiếp FTE</span>
          </button>
        </div>
      </div>`;
    document.body.appendChild(el);
    return el;
  }

  window.moDoiNgayTuCanhBaoRider = function (rowNum) {
    const modal = document.getElementById('modalCanhBaoYeuCauDoiNgayOffRider');
    if (modal) modal.style.display = 'none';
    if (typeof window.moBoSungThongTinDonOff === 'function') {
      window.moBoSungThongTinDonOff(Number(rowNum), { forceOpenChangeDate: true });
    } else {
      window.moTrungTamOffRider('history', { forceRefresh: true });
    }
  };

  window.kiemTraCanhBaoYeuCauDoiNgayOffRider = function (myReqsList) {
    const user = getLoggedRider();
    const modalEl = document.getElementById('modalCanhBaoYeuCauDoiNgayOffRider');
    const pinnedBar = document.getElementById('hubPendingChangeDateWarnBar');
    if (!user) {
      if (modalEl) modalEl.style.display = 'none';
      if (pinnedBar) { pinnedBar.classList.add('d-none'); pinnedBar.innerHTML = ''; }
      return;
    }

    const reqs = Array.isArray(myReqsList) ? myReqsList : (Array.isArray(window._lastRiderMyRequestsList) ? window._lastRiderMyRequestsList : []);
    window._riderMyReqByRow = window._riderMyReqByRow || {};
    reqs.forEach(r => {
      const rn = parseInt(r.rowIndex, 10) || 0;
      if (rn > 0) window._riderMyReqByRow[rn] = r;
    });

    const needItems = reqs.filter(r => String(r.trangThai || '').toLowerCase().includes('bổ sung'));
    if (needItems.length === 0) {
      if (modalEl) modalEl.style.display = 'none';
      if (pinnedBar) { pinnedBar.classList.add('d-none'); pinnedBar.innerHTML = ''; }
      return;
    }

    // Ưu tiên đơn bị yêu cầu ĐỔI NGÀY OFF trước
    const isChgDate = (r) => /(\[YÊU CẦU ĐỔI NGÀY OFF\]|đổi ngày off|đổi sang ngày|chọn ngày khác|ngày gợi ý)/i.test(String(r.yeuCauBoSung || ''));
    const target = needItems.find(isChgDate) || needItems[0];
    const rowNum = parseInt(target.rowIndex, 10) || 0;
    const isChangeDateReq = isChgDate(target);
    const fteName = (typeof window.chuanHoaTenFteChiTenClient === 'function')
      ? window.chuanHoaTenFteChiTenClient(target.nguoiDuyet || '')
      : String(target.nguoiDuyet || '').trim();
    const ngayHienThi = (typeof window.dinhDangChuoiNgayNghiKemThu === 'function')
      ? window.dinhDangChuoiNgayNghiKemThu(target.ngayNghi, target.timestamp)
      : (target.ngayNghi || '');
    const ycText = String(target.yeuCauBoSung || '').trim() || 'Điều phối yêu cầu bạn đổi ngày OFF hoặc bổ sung thông tin cho đơn này.';

    // 1. Luôn ghim thanh nhắc ngay đầu trang Lịch OFF để Rider thấy rõ KHÔNG gửi thêm đơn OFF mới!
    if (pinnedBar) {
      pinnedBar.classList.remove('d-none');
      pinnedBar.innerHTML = `
        <div class="alert alert-warning border-danger shadow-sm py-2 px-3 mb-0" style="border-radius:12px; font-size:11.5px; border-width:1.5px;">
          <div class="fw-bold text-danger mb-1">
            <i class="bi bi-exclamation-octagon-fill me-1"></i>${isChangeDateReq ? 'YÊU CẦU ĐỔI NGÀY OFF' : 'ĐƠN CẦN BỔ SUNG'}: ${esc(ngayHienThi)} — KHÔNG đăng ký thêm đơn mới!
          </div>
          <div class="text-dark mb-2">💬 <b>${esc(fteName || 'Điều phối')}:</b> ${esc(ycText)}</div>
          <div class="d-flex flex-wrap gap-2">
            <button type="button" class="btn btn-xs btn-primary fw-bold py-1 px-2" style="font-size:11px;" onclick="window.moDoiNgayTuCanhBaoRider(${rowNum})">
              📅 Đổi ngày ngay trên đơn này →
            </button>
            <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.boQuaDoiNgayVoBanGapFteRider && window.boQuaDoiNgayVoBanGapFteRider(${rowNum}, this)">
              🚶 Bỏ qua → Vô bàn gặp FTE
            </button>
          </div>
        </div>`;
    }

    // 2. Bật hộp thoại cảnh báo ngay trên giao diện (nếu không vướng modal ưu tiên cao hơn & chưa bật modal bổ sung)
    const bsSuppOpen = document.getElementById('modalRiderBoSungThongTinOff')?.classList.contains('show');
    if (coModalUuTienCaoHonDangMo() || bsSuppOpen) return;

    const reqSig = `${target.requestId || rowNum}|${ycText}`;
    if (window._kv2ShownChgOffAlertSig === reqSig) return;
    window._kv2ShownChgOffAlertSig = reqSig;

    const gate = damBaoModalCanhBaoDoiNgayOffDOM();
    const pillEl = document.getElementById('chgOffAlertPill');
    const titleEl = document.getElementById('chgOffAlertTitle');
    const bodyEl = document.getElementById('chgOffAlertBodyBox');
    const btnDo = document.getElementById('btnChgOffDoNow');
    const btnSkip = document.getElementById('btnChgOffSkipMeetFte');

    if (pillEl) pillEl.innerText = isChangeDateReq ? '🔁 ĐIỀU PHỐI YÊU CẦU ĐỔI NGÀY OFF' : '⚠️ ĐIỀU PHỐI YÊU CẦU BỔ SUNG ĐƠN OFF';
    if (titleEl) titleEl.innerText = isChangeDateReq ? 'Vui lòng đổi ngày OFF ngay hoặc vô bàn gặp FTE' : 'Đơn xin OFF của bạn cần bổ sung thông tin';
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span>Ngày OFF cũ:</span>
          <span class="badge bg-danger font-monospace" style="font-size:11.5px;">${esc(ngayHienThi)}</span>
        </div>
        <div class="d-flex justify-content-between align-items-center mb-2">
          <span>Người yêu cầu:</span>
          <b>${esc(fteName || 'Điều phối KV2')}</b>
        </div>
        <div class="p-2 rounded bg-white border border-warning text-dark">
          <b>Nội dung yêu cầu:</b> ${esc(ycText)}
        </div>`;
    }
    if (btnDo) {
      btnDo.innerHTML = isChangeDateReq
        ? '<i class="bi bi-calendar2-week-fill fs-5"></i><span>Đổi ngày OFF ngay trên đơn này →</span>'
        : '<i class="bi bi-pencil-square fs-5"></i><span>Đổi ngày / Bổ sung ngay trên đơn này →</span>';
      btnDo.onclick = () => window.moDoiNgayTuCanhBaoRider(rowNum);
    }
    if (btnSkip) {
      btnSkip.onclick = function () {
        if (typeof window.boQuaDoiNgayVoBanGapFteRider === 'function') {
          window.boQuaDoiNgayVoBanGapFteRider(rowNum, this);
        }
      };
    }
    gate.style.display = 'flex';
  };

  // ==================== CỔNG THÔNG BÁO BẮT BUỘC RIDER ĐĂNG KÝ LỊCH OFF TUẦN SAU (T5 → T7) ====================
  function coModalUuTienCaoHonDangMo() {
    const isVis = (id) => {
      const el = document.getElementById(id);
      if (!el) return false;
      if (el.classList.contains('show')) return true;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden' && el.offsetParent !== null;
    };
    if (window._kv2MandatoryPwaBlockActive === true) return true;
    return isVis('modalAuthLogin') || isVis('modalChangePassword') || isVis('modalBatBuocNhapHoSoRider') || isVis('modalBatBuocTaiAppMobile');
  }

  function kiemTraRiderDaDangKyTuanSauTuDuLieu(user, days, myReqsList) {
    if (!user || !Array.isArray(days) || days.length !== 7) return true;
    const holidays = detectNextWeekHolidays(days);
    const nextDdMmSet = new Set(days.map(d => d.dateStr));
    const myRd = getMyRiderRecord(user.id);
    const dhList = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);

    // 1. Đã duyệt FULL tuần sau
    if (myRd && myRd.approvedFullDays) {
      if (days.some(d => myRd.approvedFullDays[d.dateStr])) return true;
    }

    // 2. Đã có lịch OFF / PHÉP / FULL trên Sheet TỔNG QUAN RD (bỏ qua ngày lễ chung >= 85% toàn kho)
    if (myRd && myRd.dailySchedule && dhList.length > 0) {
      for (const d of days) {
        if (holidays.has(d.dateStr)) continue;
        const dh = dhList.find(x => String(x.date || '').startsWith(d.dateStr));
        if (!dh) continue;
        const v = String(myRd.dailySchedule[dh.date] || '').toLowerCase();
        if (v.includes('off') || v.includes('phép') || v.includes('phep') || v.includes('full')) return true;
      }
    }

    // 3. Đã gửi đơn OFF / FULL tuần sau (Chờ duyệt / Yêu cầu bổ sung / Đã duyệt)
    const reqs = Array.isArray(myReqsList) ? myReqsList : [];
    for (const r of reqs) {
      const st = String(r.trangThai || 'Chờ duyệt').toLowerCase();
      if (st.includes('từ chối') || st.includes('hủy')) continue;
      const nn = String(r.ngayNghi || '').trim();
      const ld = String(r.lyDo || '').trim();
      if (/^hủy\s*off/i.test(nn) || /\[làm bù\]/i.test(ld)) continue;
      const blob = `${nn} ${ld}`;
      const isFull = /^full/i.test(nn) || /\[làm full\]/i.test(ld) || /full/i.test(nn);
      let toks = extractDdMmTokens(blob);
      const rng = nn.match(/(\d{1,2})\/(\d{1,2})\s*(?:đến|->|→|-)\s*(\d{1,2})\/(\d{1,2})/i);
      if (rng) {
        const y = new Date().getFullYear();
        const d1 = new Date(y, parseInt(rng[2], 10) - 1, parseInt(rng[1], 10));
        const d2 = new Date(y, parseInt(rng[4], 10) - 1, parseInt(rng[3], 10));
        if (d2 < d1) d2.setFullYear(y + 1);
        const cur = new Date(d1);
        let guard = 0;
        while (cur <= d2 && guard < 31) {
          toks.push(`${String(cur.getDate()).padStart(2, '0')}/${String(cur.getMonth() + 1).padStart(2, '0')}`);
          cur.setDate(cur.getDate() + 1);
          guard++;
        }
        toks = [...new Set(toks)];
      }
      if (toks.some(t => nextDdMmSet.has(t) && !holidays.has(t)) || (isFull && toks.some(t => nextDdMmSet.has(t)))) {
        return true;
      }
    }
    return false;
  }

  function damBaoCongBatBuocDangKyOffTuanSauDOM() {
    injectHubStyles();
    let el = document.getElementById('modalBatBuocDangKyOffTuanSau');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'modalBatBuocDangKyOffTuanSau';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Cổng bắt buộc đăng ký lịch OFF tuần sau');
    el.innerHTML = `
      <div class="kv2-wk-gate-card">
        <div class="kv2-wk-gate-head">
          <div class="kv2-wk-gate-live-pill mb-2">
            <span class="kv2-wk-gate-live-dot"></span>
            <span>ĐÃ MỞ CỔNG ĐĂNG KÝ LỊCH OFF TUẦN SAU</span>
          </div>
          <div class="fw-bold" style="font-size:18px; line-height:1.25;">📅 Bắt buộc đăng ký lịch tuần sau</div>
          <div class="mt-1" style="font-size:12px; opacity:0.9;" id="wkGateHeadSub">Vui lòng chọn ngày OFF hoặc Làm FULL tuần trước khi tiếp tục dùng App</div>
        </div>
        <div class="kv2-wk-gate-body">
          <div class="kv2-wk-gate-info mb-3">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <span class="text-muted">Rider:</span>
              <span class="fw-bold text-dark" id="wkGateRiderInfo">—</span>
            </div>
            <div class="d-flex justify-content-between align-items-center mb-1">
              <span class="text-muted">Tuần đăng ký:</span>
              <span class="badge bg-primary font-monospace" style="font-size:11.5px;" id="wkGateWeekRange">--/-- → --/--</span>
            </div>
            <div class="d-flex justify-content-between align-items-center">
              <span class="text-muted">Hạn đóng cổng:</span>
              <span class="fw-bold text-danger" id="wkGateDeadlineTxt">23:59 Thứ 7</span>
            </div>
            <hr class="my-2 opacity-25">
            <div class="text-muted" style="font-size:11.5px; line-height:1.42;">
              • Chọn <b>1 ngày OFF</b> theo kế hoạch tuần sau, <b>HOẶC</b> chọn <b>💚 Làm FULL tuần</b> (0 ngày OFF).<br>
              • Sau khi bấm <b>Gửi</b>, toàn bộ các mục khác trên App sẽ tự động mở khóa ngay lập tức!
            </div>
          </div>

          <button type="button" class="kv2-wk-gate-cta" id="btnWkGateGoNow" onclick="window.diThangDangKyOffTuanSauTuCongBatBuoc()">
            <i class="bi bi-calendar2-check-fill fs-5"></i>
            <span>Vào thẳng mục Đăng Ký Lịch OFF Tuần Sau →</span>
          </button>

          <div class="kv2-wk-gate-push-box d-none" id="wkGatePushOptInBox">
            <div class="d-flex align-items-center justify-content-between gap-2">
              <div style="line-height:1.35;">
                <b>🔔 Chưa bật thông báo đẩy?</b><br>
                Bật 1 chạm để nhận tin nhắn nhắc tự động mỗi Thứ 5 mở cổng!
              </div>
              <button type="button" class="btn btn-sm btn-warning text-dark fw-bold flex-shrink-0 px-2 py-1" style="font-size:11px; border-radius:9px;" onclick="window.batPushNhacTuCongOff(this)">
                Bật ngay
              </button>
            </div>
          </div>

          <div class="text-center mt-2 d-none" id="wkGateDemoBypassWrap">
            <button type="button" class="btn btn-link btn-sm text-muted text-decoration-none p-0" style="font-size:11px;" onclick="window.boQuaTamCongOffTuanDemo()">
              🧪 [Chế độ Test 999999] Đóng tạm để test mục khác
            </button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(el);
    return el;
  }

  function hienThiCongBatBuocOffTuanSau(user, days, portal) {
    if (coModalUuTienCaoHonDangMo()) return;
    const gateEl = damBaoCongBatBuocDangKyOffTuanSauDOM();
    const weekLabel = (days && days.length === 7) ? `${days[0].dateStr} → ${days[6].dateStr}` : '';
    const rEl = document.getElementById('wkGateRiderInfo');
    const wEl = document.getElementById('wkGateWeekRange');
    const dEl = document.getElementById('wkGateDeadlineTxt');
    const subEl = document.getElementById('wkGateHeadSub');
    if (rEl) rEl.innerText = `${user.name || user.id} (${user.id})`;
    if (wEl) wEl.innerText = weekLabel || 'Tuần sau';
    if (dEl) dEl.innerText = `23:59 Thứ 7 (Hôm nay: ${portal?.tenThu || 'Đang mở'})`;
    if (subEl) {
      subEl.innerText = portal?.dow === 6
        ? '⏰ Hôm nay là THỨ 7 — Hạn chót 23:59 tối nay! Đăng ký ngay để không bị sót lịch.'
        : 'Cổng đăng ký lịch OFF tuần sau đang mở (Thứ 5 → Thứ 7). Chạm nút bên dưới để vào đăng ký ngay!';
    }

    // Hiện ô 1-chạm bật Push nếu Rider chưa cấp quyền thông báo trên máy
    const pushBox = document.getElementById('wkGatePushOptInBox');
    if (pushBox) {
      const canAskPush = ('Notification' in window && Notification.permission === 'default' && typeof window.dangKyThongBaoDienThoai === 'function');
      pushBox.classList.toggle('d-none', !canAskPush);
    }

    // Chỉ tài khoản Test 999999 mới có nút đóng tạm để Super Admin kiểm thử — Rider thật KHÔNG có nút tắt!
    const demoWrap = document.getElementById('wkGateDemoBypassWrap');
    if (demoWrap) {
      demoWrap.classList.toggle('d-none', String(user.id || '').trim() !== '999999');
    }

    gateEl.style.display = 'flex';
  }

  window.batPushNhacTuCongOff = async function (btnEl) {
    try {
      if (btnEl) { btnEl.disabled = true; btnEl.innerText = 'Đang bật...'; }
      if (typeof window.dangKyThongBaoDienThoai === 'function') {
        await window.dangKyThongBaoDienThoai();
      }
      const pushBox = document.getElementById('wkGatePushOptInBox');
      if (pushBox && 'Notification' in window && Notification.permission === 'granted') {
        pushBox.classList.add('d-none');
      }
    } catch (e) {
      notify('⚠️ Không bật được thông báo lúc này, bạn vẫn có thể vào đăng ký lịch OFF bình thường!', 'warning');
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.innerText = 'Bật ngay'; }
    }
  };

  window.boQuaTamCongOffTuanDemo = function () {
    const user = getLoggedRider();
    if (!user || String(user.id || '').trim() !== '999999') return;
    if (state.currentNextWeekKey) state.demoTempBypassWeekKey = state.currentNextWeekKey;
    state.mandatoryGateRequired = false;
    state.workingInsideMandatoryNextWeek = false;
    const gateEl = document.getElementById('modalBatBuocDangKyOffTuanSau');
    if (gateEl) gateEl.style.display = 'none';
    const mandBar = document.getElementById('hubMandatoryNextWeekBanner');
    if (mandBar) mandBar.classList.add('d-none');
    notify('🧪 [Test 999999] Đã đóng tạm cổng bắt buộc trong phiên này.', 'info', 2800);
  };

  window.diThangDangKyOffTuanSauTuCongBatBuoc = function () {
    const gateEl = document.getElementById('modalBatBuocDangKyOffTuanSau');
    if (gateEl) gateEl.style.display = 'none';
    state.workingInsideMandatoryNextWeek = true;
    window.moTrungTamOffRider('week', {
      forceRefresh: false,
      bannerText: '📌 Đang mở cổng bắt buộc — Hãy chọn ngày OFF hoặc Làm FULL tuần sau và bấm Gửi để mở khóa toàn bộ App!'
    });
    setTimeout(() => {
      const mandBar = document.getElementById('hubMandatoryNextWeekBanner');
      if (mandBar) mandBar.classList.toggle('d-none', !state.mandatoryGateRequired);
      const pane = document.getElementById('hubPane_week');
      if (pane && typeof pane.scrollIntoView === 'function') {
        try { pane.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
      }
    }, 180);
  };

  window.kiemTraCongBatBuocDangKyOffTuanSau = async function (forceFetch = false, opts = {}) {
    const user = getLoggedRider();
    if (!user) {
      state.mandatoryGateRequired = false;
      const g = document.getElementById('modalBatBuocDangKyOffTuanSau');
      if (g) g.style.display = 'none';
      return { shouldBlock: false };
    }

    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function')
      ? kiemTraTrongKhungMoTuanSauVN()
      : { isOpen: false, dow: -1, tenThu: '' };
    const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    if (!portal.isOpen || days.length !== 7) {
      state.mandatoryGateRequired = false;
      const g = document.getElementById('modalBatBuocDangKyOffTuanSau');
      if (g) g.style.display = 'none';
      return { shouldBlock: false, isOpen: false };
    }

    const weekKey = `${days[0].iso}_${days[6].iso}`;
    state.currentNextWeekKey = weekKey;
    const isDemo = String(user.id || '').trim() === '999999';
    if (state.mandatoryCompletedForWeekKey === weekKey || (isDemo && state.demoTempBypassWeekKey === weekKey)) {
      state.mandatoryGateRequired = false;
      const g = document.getElementById('modalBatBuocDangKyOffTuanSau');
      if (g) g.style.display = 'none';
      return { shouldBlock: false, hasRegistered: true };
    }

    // Chờ dữ liệu ridersData sẵn sàng (tránh bật nhầm khi chưa nạp lịch kho của Rider)
    const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
    if (rdList.length === 0 && !forceFetch) return { shouldBlock: false, waitingData: true };

    // Tránh gọi trùng liên tiếp trong 1.5s
    const nowMs = Date.now();
    if (!forceFetch && state.mandatoryCheckingInFlight) return { shouldBlock: state.mandatoryGateRequired };
    if (!forceFetch && (nowMs - state.lastMandatoryCheckTs) < 1500 && !opts.reopenGate) {
      if (state.mandatoryGateRequired && !state.workingInsideMandatoryNextWeek) {
        hienThiCongBatBuocOffTuanSau(user, days, portal);
      }
      return { shouldBlock: state.mandatoryGateRequired };
    }

    state.mandatoryCheckingInFlight = true;
    state.lastMandatoryCheckTs = nowMs;
    try {
      let myReqs = Array.isArray(window._lastRiderMyRequestsList) ? window._lastRiderMyRequestsList : null;
      if (!myReqs || forceFetch) {
        try {
          const res = await fetch(`${api()}/xin-off/my-requests?riderId=${encodeURIComponent(user.id)}&_t=${Date.now()}`, {
            credentials: 'same-origin',
            cache: 'no-store'
          });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const d = await res.json();
          if (d && d.success && Array.isArray(d.data)) {
            myReqs = d.data;
            window._lastRiderMyRequestsList = myReqs;
          } else {
            return { shouldBlock: false, fetchFailed: true };
          }
        } catch (netErr) {
          // Fail-open khi mạng/server lỗi để KHÔNG bao giờ khóa oan Rider
          return { shouldBlock: false, fetchFailed: true };
        }
      }

      const hasRegistered = kiemTraRiderDaDangKyTuanSauTuDuLieu(user, days, myReqs);
      if (hasRegistered) {
        state.mandatoryCompletedForWeekKey = weekKey;
        state.mandatoryGateRequired = false;
        state.workingInsideMandatoryNextWeek = false;
        const g = document.getElementById('modalBatBuocDangKyOffTuanSau');
        if (g) g.style.display = 'none';
        const mandBar = document.getElementById('hubMandatoryNextWeekBanner');
        if (mandBar) mandBar.classList.add('d-none');
        return { shouldBlock: false, hasRegistered: true };
      }

      // CHƯA ĐĂNG KÝ trong khung Thứ 5 → Thứ 7 -> Bật trạng thái BẮT BUỘC!
      state.mandatoryGateRequired = true;
      const mandBar = document.getElementById('hubMandatoryNextWeekBanner');
      if (mandBar) mandBar.classList.remove('d-none');

      // Nếu Rider vừa chạm vào thông báo Push (?open=weeklyOff) thì vào thẳng mục Tuần sau không cần chặn thêm popup
      let openedFromWeeklyPush = false;
      try {
        openedFromWeeklyPush = new URLSearchParams(window.location.search).get('open') === 'weeklyOff';
      } catch (e) {}

      if (openedFromWeeklyPush && !opts.reopenGate) {
        state.workingInsideMandatoryNextWeek = true;
        return { shouldBlock: true, hasRegistered: false, autoRoutedFromPush: true };
      }

      const onOffCenter = document.getElementById('section-riderOffCenter')?.classList.contains('active');
      if (opts.reopenGate || !state.workingInsideMandatoryNextWeek || !onOffCenter) {
        hienThiCongBatBuocOffTuanSau(user, days, portal);
      }
      return { shouldBlock: true, hasRegistered: false };
    } finally {
      state.mandatoryCheckingInFlight = false;
    }
  };

  // Lắng nghe lệnh điều hướng trực tiếp từ Service Worker khi chạm Push Notification (không phải reload cả trang!)
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      const msg = event && event.data;
      if (!msg || msg.type !== 'KV2_OPEN_TARGET' || !msg.url) return;
      try {
        const u = new URL(msg.url, window.location.origin);
        const openParam = u.searchParams.get('open');
        if (openParam === 'weeklyOff') {
          const gateEl = document.getElementById('modalBatBuocDangKyOffTuanSau');
          if (gateEl) gateEl.style.display = 'none';
          state.workingInsideMandatoryNextWeek = true;
          if (typeof window.moTrungTamOffRider === 'function') {
            window.moTrungTamOffRider('week', { forceRefresh: true });
          }
        } else if (openParam === 'ghqd' && typeof window.moModalGhqd22h === 'function') {
          window.moModalGhqd22h();
        } else if (openParam === 'pendingReport' && typeof window.diChupBaoCaoPendingAttemptNgay === 'function') {
          window.diChupBaoCaoPendingAttemptNgay();
        }
      } catch (e) {}
    });
  }

  // Cầu nối toàn bộ lời gọi cũ (Lịch tháng / ĐK tuần sau) sang trang riêng #section-riderOffCenter
  document.addEventListener('DOMContentLoaded', () => {
    window.moChiTietLichOffProfile = function () {
      window.moTrungTamOffRider('auto');
    };
    const origMoTuanSau = window.moModalDangKyLichTuanSauRider;
    window.moModalDangKyLichTuanSauRider = function (preselectIsos = [], redirectBannerText = '') {
      const user = getLoggedRider();
      if (!user) return origMoTuanSau && origMoTuanSau(preselectIsos, redirectBannerText);
      window.moTrungTamOffRider('week', { preselectIsos, bannerText: redirectBannerText });
    };

    const origChuyenTab = window.chuyenTab;
    if (typeof origChuyenTab === 'function') {
      window.chuyenTab = function (tabId) {
        const user = getLoggedRider();
        if (user && tabId !== 'riderOffCenter' && state.mandatoryGateRequired && !coModalUuTienCaoHonDangMo()) {
          const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
          const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function') ? kiemTraTrongKhungMoTuanSauVN() : { isOpen: false };
          if (portal.isOpen && days.length === 7) {
            state.workingInsideMandatoryNextWeek = false;
            hienThiCongBatBuocOffTuanSau(user, days, portal);
            notify('⚠️ Vui lòng hoàn tất đăng ký lịch OFF / FULL tuần sau trước khi chuyển sang mục khác!', 'warning', 4200);
            return;
          }
        }
        const res = origChuyenTab(tabId);
        if (tabId === 'riderOffCenter') {
          const pending = window._pendingRiderOffHubOpen || { tab: 'auto', opts: {} };
          window._pendingRiderOffHubOpen = null;
          window.khoiTaoTrangLichOffRider(pending.tab, pending.opts);
        }
        return res;
      };
    }

    const origHienThi = window.hienThiLichOffThucTe;
    if (typeof origHienThi === 'function') {
      window.hienThiLichOffThucTe = function (rid) {
        origHienThi(rid);
        setTimeout(() => {
          window.capNhatTheTrungTamOffRider();
          window.kiemTraCongBatBuocDangKyOffTuanSau(false);
        }, 120);
      };
    }
    const origCapNhatNhac = window.capNhatCanhBaoNhacDkOffTuanRider;
    if (typeof origCapNhatNhac === 'function') {
      window.capNhatCanhBaoNhacDkOffTuanRider = function (rid, list) {
        origCapNhatNhac(rid, list);
        setTimeout(() => {
          window.capNhatTheTrungTamOffRider();
          window.kiemTraCongBatBuocDangKyOffTuanSau(false);
        }, 90);
      };
    }
  });
})();
