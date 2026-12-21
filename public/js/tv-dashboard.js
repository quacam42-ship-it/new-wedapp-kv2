// ================= Ý TƯỞNG 6: CHẾ ĐỘ BẢNG ĐIỀU HÀNH TV / MÀN HÌNH LỚN (AUTO-REFRESH 60s) =================
(function() {
  let tvTickInterval = null;
  let tvCountdown = 60;
  let tvIsLoading = false;

  function escTv(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function ensureTvOverlayDOM() {
    let el = document.getElementById('kv2TvOverlay');
    if (el) return el;
    const style = document.createElement('style');
    style.id = 'kv2TvOverlayStyle';
    style.textContent = `
      #kv2TvOverlay {
        position: fixed;
        inset: 0;
        z-index: 10995;
        background: radial-gradient(circle at top right, #0f172a 0%, #060b19 65%, #020617 100%);
        color: #f8fafc;
        display: none;
        flex-direction: column;
        overflow: hidden;
        font-family: var(--kv2-font-sans, 'Be Vietnam Pro', sans-serif);
        font-variant-numeric: tabular-nums;
      }
      #kv2TvOverlay.is-open { display: flex; }
      .tv-topbar {
        background: rgba(15, 23, 42, 0.92);
        border-bottom: 1px solid rgba(148, 163, 184, 0.22);
        padding: 10px 20px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-shrink: 0;
      }
      .tv-clock-pill {
        background: #1e293b;
        border: 1px solid #334155;
        border-radius: 12px;
        padding: 5px 14px;
        font-size: 1.08rem;
        font-weight: 800;
        color: #38bdf8;
      }
      .tv-main {
        flex: 1;
        overflow-y: auto;
        padding: 14px 18px 18px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .tv-kpi-card {
        background: rgba(30, 41, 59, 0.85);
        border: 1.5px solid rgba(148, 163, 184, 0.22);
        border-radius: 16px;
        padding: 12px 15px;
        height: 100%;
      }
      .tv-kpi-card.tone-danger { border-color: rgba(248, 113, 113, 0.55); background: rgba(127, 29, 29, 0.28); }
      .tv-kpi-card.tone-amber  { border-color: rgba(251, 191, 36, 0.55); background: rgba(120, 53, 15, 0.28); }
      .tv-kpi-card.tone-green  { border-color: rgba(74, 222, 128, 0.45); background: rgba(20, 83, 45, 0.28); }
      .tv-kpi-lbl { font-size: 0.72rem; font-weight: 800; color: #94a3b8; letter-spacing: 0.4px; text-transform: uppercase; }
      .tv-kpi-num { font-size: 2rem; font-weight: 800; line-height: 1.15; margin: 4px 0 2px; }
      .tv-kpi-sub { font-size: 0.74rem; color: #cbd5e1; font-weight: 600; }
      .tv-panel {
        background: rgba(15, 23, 42, 0.88);
        border: 1px solid rgba(148, 163, 184, 0.22);
        border-radius: 16px;
        overflow: hidden;
        height: 100%;
        display: flex;
        flex-direction: column;
      }
      .tv-panel-hdr {
        padding: 10px 14px;
        font-size: 0.82rem;
        font-weight: 800;
        letter-spacing: 0.3px;
        border-bottom: 1px solid rgba(148, 163, 184, 0.18);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .tv-table { width: 100%; border-collapse: collapse; font-size: 0.8rem; }
      .tv-table th { background: rgba(30, 41, 59, 0.9); color: #94a3b8; font-weight: 700; padding: 7px 10px; font-size: 0.72rem; text-transform: uppercase; }
      .tv-table td { padding: 7px 10px; border-bottom: 1px solid rgba(148, 163, 184, 0.12); color: #f1f5f9; }
      .tv-dist-pill {
        background: rgba(30, 41, 59, 0.9);
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 12px;
        padding: 10px;
        text-align: center;
      }
    `;
    document.head.appendChild(style);

    const wrap = document.createElement('div');
    wrap.id = 'kv2TvOverlay';
    wrap.innerHTML = `
      <div class="tv-topbar">
        <div class="d-flex align-items-center gap-3">
          <span class="badge bg-warning text-dark p-2 rounded-3 fs-6"><i class="bi bi-tv-fill"></i></span>
          <div>
            <div class="fw-bold fs-6 text-white" style="letter-spacing:0.3px;">ĐIỀU PHỐI KV2 — BẢNG ĐIỀU HÀNH LIVE TV</div>
            <div class="small" style="color:#94a3b8;">52-HCM SDD-01 HUB • Tự động đồng bộ 60 giây • <span id="tvLastSyncText">Đang nạp...</span></div>
          </div>
        </div>
        <div class="d-flex flex-wrap align-items-center gap-2">
          <span class="badge bg-primary py-2 px-3 fw-bold" id="tvShiftBadge">CA COT</span>
          <div class="tv-clock-pill" id="tvDigitalClock">--:--:--</div>
          <span class="badge bg-dark border border-secondary py-2 px-3" id="tvCountdownPill">🔄 Cập nhật sau 60s</span>
          <button type="button" class="btn btn-sm btn-primary fw-bold px-3" onclick="window.taiDuLieuManHinhTvKv2(true)">
            <i class="bi bi-arrow-repeat me-1"></i>Làm mới
          </button>
          <button type="button" class="btn btn-sm btn-outline-info fw-bold px-3" onclick="window.toggleFullscreenTvKv2()">
            <i class="bi bi-arrows-fullscreen me-1"></i>Toàn màn hình
          </button>
          <button type="button" class="btn btn-sm btn-danger fw-bold px-3" onclick="window.dongCheDoManHinhTvKv2()">
            <i class="bi bi-x-lg me-1"></i>Thoát TV
          </button>
        </div>
      </div>
      <div class="tv-main">
        <!-- HÀNG 1: 6 KPI LỚN -->
        <div class="row row-cols-2 row-cols-md-3 row-cols-xl-6 g-3">
          <div class="col"><div class="tv-kpi-card tone-danger"><div class="tv-kpi-lbl">📦 TỒN KHO PENDING</div><div class="tv-kpi-num text-danger" id="tvKpiPending">—</div><div class="tv-kpi-sub" id="tvSubPending">HV chờ bàn giao: —</div></div></div>
          <div class="col"><div class="tv-kpi-card"><div class="tv-kpi-lbl">📊 TỔNG QUÉT LIVE</div><div class="tv-kpi-num text-info" id="tvKpiAssigned">—</div><div class="tv-kpi-sub" id="tvSubAssigned">C1: — • C2: —</div></div></div>
          <div class="col"><div class="tv-kpi-card tone-green"><div class="tv-kpi-lbl">✅ HOÀN THÀNH</div><div class="tv-kpi-num text-success" id="tvKpiRate">—</div><div class="tv-kpi-sub" id="tvSubRate">Giao: — • Đang: —</div></div></div>
          <div class="col"><div class="tv-kpi-card tone-danger"><div class="tv-kpi-lbl">⏸️ ON-HOLD HÔM NAY</div><div class="tv-kpi-num text-danger" id="tvKpiOh">—</div><div class="tv-kpi-sub" id="tvSubOh">RD rất cao: —</div></div></div>
          <div class="col"><div class="tv-kpi-card tone-amber"><div class="tv-kpi-lbl">⚠️ QUÉT NGOÀI KHO</div><div class="tv-kpi-num text-warning" id="tvKpiNk">—</div><div class="tv-kpi-sub" id="tvSubNk">C1 &gt;13h30 • C2 &gt;17h30</div></div></div>
          <div class="col"><div class="tv-kpi-card" id="tvCardAnom"><div class="tv-kpi-lbl">🔍 ĐỐI SOÁT BẤT THƯỜNG</div><div class="tv-kpi-num" id="tvKpiAnom">—</div><div class="tv-kpi-sub" id="tvSubAnom">Khác KV • OFF quét • BK</div></div></div>
        </div>

        <!-- HÀNG 2: 3 CỘT CHI TIẾT TRỰC QUAN -->
        <div class="row g-3 flex-grow-1">
          <div class="col-12 col-xl-4">
            <div class="tv-panel">
              <div class="tv-panel-hdr" style="background:rgba(220,38,38,0.22); color:#fca5a5;">
                <span>📦 TỒN KHO 5 QUẬN &amp; ĐƠN HV CHƯA XONG</span>
                <span class="badge bg-danger" id="tvBadgeHvPending">0 HV</span>
              </div>
              <div class="p-3 flex-grow-1 overflow-auto" id="tvPanelPendingBody">
                <div class="text-center text-secondary py-4">Đang nạp tồn kho...</div>
              </div>
            </div>
          </div>
          <div class="col-12 col-xl-4">
            <div class="tv-panel">
              <div class="tv-panel-hdr" style="background:rgba(217,119,6,0.25); color:#fde68a;">
                <span>⚠️ TOP QUÉT NGOÀI KHO &amp; ĐỐI SOÁT OFF / BK</span>
                <span class="badge bg-warning text-dark" id="tvBadgeNkTop">0 đơn</span>
              </div>
              <div class="p-2 flex-grow-1 overflow-auto" id="tvPanelNkBody">
                <div class="text-center text-secondary py-4">Đang nạp cảnh báo ngoài kho...</div>
              </div>
            </div>
          </div>
          <div class="col-12 col-xl-4">
            <div class="tv-panel">
              <div class="tv-panel-hdr" style="background:rgba(185,28,28,0.28); color:#fecaca;">
                <span>⏸️ TOP RIDER ON-HOLD CAO NHẤT</span>
                <span class="badge bg-danger" id="tvBadgeOhTop">0 RD</span>
              </div>
              <div class="p-2 flex-grow-1 overflow-auto" id="tvPanelOhBody">
                <div class="text-center text-secondary py-4">Đang nạp bảng On-Hold...</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    return wrap;
  }

  function updateTvClock() {
    const now = new Date();
    const clk = document.getElementById('tvDigitalClock');
    if (clk) clk.innerText = now.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
    const hVn = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hour12: false }).format(now));
    const shiftEl = document.getElementById('tvShiftBadge');
    if (shiftEl) {
      shiftEl.innerText = hVn >= 13 ? '🌙 CA CHIỀU (COT 2)' : '☀️ CA SÁNG (COT 1)';
      shiftEl.className = `badge py-2 px-3 fw-bold ${hVn >= 13 ? 'bg-warning text-dark' : 'bg-primary text-white'}`;
    }
  }

  window.taiDuLieuManHinhTvKv2 = async function(force = false) {
    if (tvIsLoading) return;
    tvIsLoading = true;
    const base = window.API_BASE || '/api';
    const qs = force ? `force=1&_t=${Date.now()}` : `_t=${Date.now()}`;
    try {
      const [resHh, resPerf, resAnom] = await Promise.all([
        fetch(`${base}/hang-hoa?${qs}`, { cache: 'no-store' }).then(r => r.json()).catch(() => null),
        fetch(`${base}/performance-data?${qs}`, { cache: 'no-store' }).then(r => r.json()).catch(() => null),
        fetch(`${base}/ops-anomalies?${qs}`, { cache: 'no-store' }).then(r => r.json()).catch(() => null)
      ]);

      const syncEl = document.getElementById('tvLastSyncText');
      if (syncEl) syncEl.innerText = `Đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN', { hour12: false })}`;

      // 1. Tồn kho Pending & HV
      const pendingOrders = Array.isArray(resHh?.cachedInboundOrders) ? resHh.cachedInboundOrders : [];
      const uniquePending = [...new Map(pendingOrders.map(o => [o.shipmentId, o])).values()];
      const hvPending = uniquePending.filter(o => String(o.isHv || '').toLowerCase() === 'yes');
      const hvBgList = Array.isArray(resHh?.listBanGiaoHv) ? resHh.listBanGiaoHv : [];
      const hvChuaXong = hvBgList.filter(i => !String(i.trangThai || '').toLowerCase().includes('thành công'));

      document.getElementById('tvKpiPending').innerText = uniquePending.length.toLocaleString('vi-VN');
      document.getElementById('tvSubPending').innerText = `Rớt HV: ${hvPending.length} • HV chưa giao: ${hvChuaXong.length}`;
      document.getElementById('tvBadgeHvPending').innerText = `${hvChuaXong.length} HV chưa xong`;

      const distKeys = ['Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh'];
      const distHtml = distKeys.map(q => {
        const cnt = uniquePending.filter(o => String(o.quan || '').toLowerCase().includes(q.toLowerCase())).length;
        const hvCnt = hvPending.filter(o => String(o.quan || '').toLowerCase().includes(q.toLowerCase())).length;
        return `<div class="col"><div class="tv-dist-pill">
          <div style="font-size:0.72rem; color:#94a3b8; font-weight:700;">${q.replace('Quận ', 'Q.')}</div>
          <div class="fw-bold fs-4 ${cnt > 0 ? 'text-warning' : 'text-success'}">${cnt}</div>
          <div style="font-size:0.68rem; color:${hvCnt > 0 ? '#f87171' : '#64748b'};">${hvCnt > 0 ? hvCnt + ' HV' : '0 HV'}</div>
        </div></div>`;
      }).join('');

      const hvRowsHtml = hvChuaXong.slice(0, 8).map(h => `
        <tr>
          <td class="fw-bold text-warning">${escTv(h.maDon)}</td>
          <td>${escTv(h.quanPhuong || '—')}</td>
          <td><span class="badge bg-danger">${escTv(h.trangThai || 'Chờ xử lý')}</span></td>
        </tr>`).join('');

      document.getElementById('tvPanelPendingBody').innerHTML = `
        <div class="row row-cols-5 g-2 mb-3">${distHtml}</div>
        <div class="small fw-bold text-warning mb-2">⚡ ĐƠN HV / IP CẦN THEO DÕI GẤP (${hvChuaXong.length})</div>
        ${hvChuaXong.length === 0
          ? '<div class="p-3 rounded-3 text-center text-success fw-bold small" style="background:rgba(20,83,45,0.28);">✅ Tất cả đơn HV đã bàn giao &amp; hoàn tất!</div>'
          : `<table class="tv-table"><thead><tr><th>Mã đơn HV</th><th>Quận/Phường</th><th>Trạng thái</th></tr></thead><tbody>${hvRowsHtml}</tbody></table>`}`;

      // 2. Performance Live & Cảnh báo
      const t = resPerf?.tongToanTram || {};
      const c1 = resPerf?.tongCaSang || {};
      const c2 = resPerf?.tongCaChieu || {};
      const cb = resPerf?.canhBaoVanHanh || {};

      document.getElementById('tvKpiAssigned').innerText = (t.assigned || 0).toLocaleString('vi-VN');
      document.getElementById('tvSubAssigned').innerText = `C1: ${(c1.assigned || 0).toLocaleString('vi-VN')} • C2: ${(c2.assigned || 0).toLocaleString('vi-VN')}`;
      document.getElementById('tvKpiRate').innerText = t.rateStr || '0.0%';
      document.getElementById('tvSubRate').innerText = `Giao: ${(t.delivered || 0).toLocaleString('vi-VN')} • Đang: ${t.delivering || 0}`;
      document.getElementById('tvKpiOh').innerText = (t.onHold || 0).toLocaleString('vi-VN');
      document.getElementById('tvSubOh').innerText = `Rất cao: ${cb.onHoldNhieu?.soRatCao || 0} RD • Tổng: ${cb.onHoldNhieu?.soRider || 0} RD`;
      document.getElementById('tvKpiNk').innerText = (cb.ngoaiKho?.tongDon ?? t.banNgoaiKho ?? 0).toLocaleString('vi-VN');
      document.getElementById('tvSubNk').innerText = `C1 >13h30: ${cb.ngoaiKho?.tongDonCot1 || 0} • C2 >17h30: ${cb.ngoaiKho?.tongDonCot2 || 0}`;
      document.getElementById('tvBadgeNkTop').innerText = `${cb.ngoaiKho?.tongDon || 0} đơn`;

      const offScanCnt = resAnom?.offButScanned?.length || 0;
      const bkNoCnt = resAnom?.bkAssignedNoScan?.filter(x => x.isPastThreshold).length || 0;
      const kvCnt = cb.khacKhuVuc?.tongDon || 0;
      const totalAnom = offScanCnt + bkNoCnt + kvCnt;
      document.getElementById('tvKpiAnom').innerText = totalAnom;
      document.getElementById('tvKpiAnom').className = `tv-kpi-num ${totalAnom > 0 ? 'text-danger' : 'text-success'}`;
      document.getElementById('tvSubAnom').innerText = `Khác KV: ${kvCnt} • OFF quét: ${offScanCnt} • BK trễ: ${bkNoCnt}`;
      const cardAnom = document.getElementById('tvCardAnom');
      if (cardAnom) {
        cardAnom.classList.toggle('tone-danger', totalAnom > 0);
        cardAnom.classList.toggle('tone-green', totalAnom === 0);
      }

      // Panel 2: Top Ngoài Kho + Đối soát OFF/BK
      const nkList = (cb.ngoaiKho?.top20List || cb.ngoaiKho?.allList || []).slice(0, 8);
      let nkHtml = nkList.length === 0
        ? '<div class="p-3 text-center text-success fw-bold small">✅ Không có Rider quét ngoài kho!</div>'
        : `<table class="tv-table"><thead><tr><th>#</th><th>Rider</th><th>Đơn NK</th><th>Tỷ lệ</th><th>Muộn nhất</th></tr></thead><tbody>` +
          nkList.map((r, i) => `<tr><td class="text-secondary">${i + 1}</td><td class="fw-bold">${escTv(r.name)}</td><td><span class="badge bg-danger">${r.soDonNgoaiKho}</span></td><td class="text-warning fw-bold">${escTv(r.tyLeStr || '—')}</td><td class="text-danger">${escTv(r.gioQuetMuonNhat || '—')}</td></tr>`).join('') +
          `</tbody></table>`;

      if (offScanCnt > 0 || bkNoCnt > 0) {
        nkHtml += `<div class="mt-2 p-2 rounded-3" style="background:rgba(185,28,28,0.28); border:1px solid rgba(248,113,113,0.5); font-size:0.78rem;">
          <div class="fw-bold text-danger mb-1">🚨 BẤT THƯỜNG ĐỐI SOÁT:</div>
          ${offScanCnt > 0 ? `<div>• <b>${offScanCnt} RD lịch OFF vẫn quét:</b> ${resAnom.offButScanned.slice(0, 4).map(x => escTv(x.name) + ' (' + x.assigned + ')').join(', ')}</div>` : ''}
          ${bkNoCnt > 0 ? `<div>• <b>${bkNoCnt} BK quá giờ chưa quét:</b> ${resAnom.bkAssignedNoScan.filter(x => x.isPastThreshold).slice(0, 4).map(x => escTv(x.name)).join(', ')}</div>` : ''}
        </div>`;
      }
      document.getElementById('tvPanelNkBody').innerHTML = nkHtml;

      // Panel 3: Top On-Hold cao nhất
      const ohList = (cb.onHoldNhieu?.list || []).slice(0, 10);
      document.getElementById('tvBadgeOhTop').innerText = `${cb.onHoldNhieu?.soRider || 0} RD`;
      document.getElementById('tvPanelOhBody').innerHTML = ohList.length === 0
        ? '<div class="p-3 text-center text-success fw-bold small">✅ Không có đơn On-Hold!</div>'
        : `<table class="tv-table"><thead><tr><th>#</th><th>Rider (ID)</th><th>Ca</th><th>Đơn OH</th><th>Mức độ</th></tr></thead><tbody>` +
          ohList.map((r, i) => `<tr><td class="text-secondary">${i + 1}</td><td class="fw-bold">${escTv(r.name)} <span style="color:#60a5fa; font-size:0.72rem;">(${escTv(r.id)})</span></td><td>${escTv(r.ca || '—')}</td><td><span class="badge bg-danger fs-6">${r.onHold}</span></td><td><span class="badge ${r.levelKey === 'RAT_CAO' ? 'bg-danger' : 'bg-warning text-dark'}">${escTv(r.mucDo || '')}</span></td></tr>`).join('') +
          `</tbody></table>`;

      tvCountdown = 60;
    } catch (e) {
      console.warn('Lỗi tải TV Dashboard:', e);
    } finally {
      tvIsLoading = false;
    }
  };

  window.moCheDoManHinhTvKv2 = function() {
    let u = window.currentUser;
    if (!u) { try { u = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
    if (!u || String(u.role || '').toUpperCase() === 'RIDER') return;
    const el = ensureTvOverlayDOM();
    el.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    tvCountdown = 60;
    updateTvClock();
    window.taiDuLieuManHinhTvKv2(false);
    clearInterval(tvTickInterval);
    tvTickInterval = setInterval(() => {
      updateTvClock();
      tvCountdown--;
      const pEl = document.getElementById('tvCountdownPill');
      if (pEl) pEl.innerText = `🔄 Cập nhật sau ${Math.max(0, tvCountdown)}s`;
      if (tvCountdown <= 0) {
        tvCountdown = 60;
        window.taiDuLieuManHinhTvKv2(true);
      }
    }, 1000);
  };

  window.dongCheDoManHinhTvKv2 = function() {
    const el = document.getElementById('kv2TvOverlay');
    if (el) el.classList.remove('is-open');
    document.body.style.overflow = '';
    clearInterval(tvTickInterval);
    tvTickInterval = null;
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  window.toggleFullscreenTvKv2 = function() {
    const el = document.getElementById('kv2TvOverlay');
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('kv2TvOverlay')?.classList.contains('is-open')) {
      window.dongCheDoManHinhTvKv2();
    }
  });
})();
