// ================= TRUNG TÂM LỊCH OFF RIDER (1 CỬA DUY NHẤT — 4 TAB TÍCH HỢP) =================
// Gom toàn bộ: ĐK OFF tuần sau / Làm FULL • OFF Phép / Đột xuất • Đổi ngày / Làm bù / Đổi 2 bên • Đơn của tôi
// Dùng lại 100% API Backend hiện có (/api/xin-off/create, /api/xin-off/doi-ngay, /api/swap-off/*, /api/xin-off/my-requests, /api/xin-off/next-week-slots)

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

  function injectHubStyles() {
    if (document.getElementById('kv2RiderOffHubCss')) return;
    const style = document.createElement('style');
    style.id = 'kv2RiderOffHubCss';
    style.textContent = `
      .kv2-off-hub-card {
        background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
        border: 1.5px solid #2563eb;
        border-radius: 16px;
        padding: 12px;
        box-shadow: 0 6px 18px rgba(37, 99, 235, 0.11);
      }
      .kv2-hub-tabs {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 4px;
        background: #e2e8f0;
        padding: 4px;
        border-radius: 12px;
      }
      .kv2-hub-tab-btn {
        border: 0;
        background: transparent;
        border-radius: 9px;
        padding: 8px 4px;
        font-size: 11.5px;
        font-weight: 700;
        color: #475569;
        transition: all .15s;
        position: relative;
        line-height: 1.2;
      }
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
        padding: 10px 8px;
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
      .kv2-hub-off-pill.active {
        border-color: #0284c7;
        background: #e0f2fe;
        color: #0369a1;
      }
    `;
    document.head.appendChild(style);
  }

  const state = {
    activeTab: 'week',        // week | special | swap | history
    weekMode: 'OFF',          // OFF | FULL
    selectedWeekIsos: [],
    specialMode: 'PHEP',      // PHEP | DOT_XUAT
    specialSubType: 'OFF',    // OFF | OFF PICK | OFF DELI
    swapSubMode: 'ONE_WAY',   // ONE_WAY | TWO_WAY | CANCEL
    selectedOldOffDdMm: '',
    holidayDdMmSet: new Set()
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
    let cntCur = 0, cntPrev = 0;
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
        const v = String(rd.dailySchedule[dateStr] || '').toLowerCase();
        if (!v.includes('off')) return;
        const p = dateStr.split('/');
        if (p.length >= 2) {
          const m = parseInt(p[1], 10);
          if (m === curM) cntCur++;
          if (m === prevM) cntPrev++;
        }
        const dh = dhList.find(x => x.date === dateStr);
        const thu = dh ? String(dh.thu || '').replace('Thứ ', 'T').replace('Chủ nhật', 'CN') : '';
        const ddmm = dateStr.slice(0, 5);
        if (datesThis.includes(dateStr)) thisWeekOffs.push({ thu, ddmm, raw: rd.dailySchedule[dateStr] });
        if (datesNext.includes(dateStr)) nextWeekOffs.push({ thu, ddmm, raw: rd.dailySchedule[dateStr] });
      });
    }
    return { curM, prevM, cntCur, cntPrev, thisWeekOffs, nextWeekOffs };
  }

  function ensureModalDOM() {
    injectHubStyles();
    let el = document.getElementById('modalTrungTamOffRider');
    if (el) return el;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalTrungTamOffRider" tabindex="-1" aria-hidden="true" style="z-index: 1068;">
        <div class="modal-dialog modal-dialog-centered modal-fullscreen-sm-down modal-dialog-scrollable" style="max-width: 560px;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 18px;">
            <div class="modal-header text-white py-2 px-3" style="background: linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%);">
              <div style="min-width:0;">
                <h6 class="modal-title fw-bold mb-0 d-flex align-items-center gap-2">
                  <i class="bi bi-calendar2-check-fill text-warning"></i>
                  <span>TRUNG TÂM LỊCH OFF RIDER</span>
                </h6>
                <div class="small opacity-85 text-truncate" id="hubHeaderSubRider" style="font-size: 11px;">Đang tải thông tin Rider...</div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <span class="badge bg-success" id="hubHeaderPortalBadge" style="font-size:10px;">...</span>
                <button type="button" class="kv2-help-btn" onclick="if(typeof moModalHuongDanRider==='function') moModalHuongDanRider();" title="Hướng dẫn">?</button>
                <button type="button" class="btn-close btn-close-white m-0" data-bs-dismiss="modal"></button>
              </div>
            </div>

            <!-- 4 TAB PILL DUY NHẤT -->
            <div class="px-3 py-2 bg-white border-bottom">
              <div class="kv2-hub-tabs">
                <button type="button" class="kv2-hub-tab-btn active" id="hubTabBtn_week" onclick="window.chuyenTabTrungTamOff('week')">
                  📅 Tuần sau
                </button>
                <button type="button" class="kv2-hub-tab-btn" id="hubTabBtn_special" onclick="window.chuyenTabTrungTamOff('special')">
                  📋 Phép/Gấp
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

            <div class="modal-body p-3 bg-light">
              <!-- ==================== TAB 1: LỊCH TUẦN SAU & LÀM FULL ==================== -->
              <div id="hubPane_week">
                <div id="hubWeekPortalAlert" class="alert alert-success py-2 px-3 small mb-2" style="border-radius:10px; font-size:11.5px;"></div>

                <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
                  <div class="small fw-bold text-dark">Tuần sau: <span class="text-primary font-monospace" id="hubWeekRangeTxt">--/-- → --/--</span></div>
                  <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:10.5px;" onclick="if(typeof window.moModalTongQuanLichOffNhomRider==='function') window.moModalTongQuanLichOffNhomRider();">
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

                <!-- KHUNG CHỌN NGÀY OFF TUẦN SAU -->
                <div id="hubWeekOffFields">
                  <div class="d-flex justify-content-between align-items-center mb-1" style="font-size:10.5px;">
                    <span class="text-muted">Chạm chọn ngày nghỉ (xanh = trống, cam = đã có đồng đội):</span>
                    <span class="badge bg-primary-subtle text-primary border" id="hubWeekScopeBadge" style="font-size:9.5px;">...</span>
                  </div>
                  <div id="hubWeekDayGrid" class="kv2-hub-week-grid mb-2">
                    <div class="text-center text-muted small py-3" style="grid-column: 1 / -1;">Đang tải slot tuần sau...</div>
                  </div>

                  <!-- Hộp cảnh báo trùng slot (vẫn cho gửi kèm xác nhận + lý do) -->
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
                      <label class="form-label fw-bold mb-1" style="font-size:11px;" id="hubWeekReasonLabel">Lý do / Ghi chú:</label>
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

              <!-- ==================== TAB 2: OFF PHÉP / ĐỘT XUẤT / NHIỀU NGÀY ==================== -->
              <div id="hubPane_special" class="d-none">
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
                      <div class="fw-bold text-danger" style="font-size:12px;">⚡ OFF Đột xuất</div>
                      <div class="text-dark mt-1" style="font-size:10px; line-height:1.3;">Nghỉ gấp hôm nay/mai, OFF Pick/Deli hoặc nghỉ nhiều ngày</div>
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

                <div class="row g-2 mb-2">
                  <div class="col-6">
                    <label class="form-label fw-bold mb-1" style="font-size:11px;">Từ ngày:</label>
                    <input type="date" id="hubSpDateStart" class="form-control form-control-sm border-primary fw-semibold" onchange="window.kiemTraNgaySpecialHub()">
                  </div>
                  <div class="col-6">
                    <label class="form-label fw-bold mb-1" style="font-size:11px;">Đến ngày (nếu &gt;1 ngày):</label>
                    <input type="date" id="hubSpDateEnd" class="form-control form-control-sm fw-semibold" onchange="window.kiemTraNgaySpecialHub()">
                  </div>
                </div>

                <div id="hubSpDynamicAlert" class="alert alert-warning py-2 px-2 mb-2 small d-none" style="border-radius:10px; font-size:11px;"></div>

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
                <!-- Lời mời đổi 2 bên từ đồng đội -->
                <div id="hubSwapIncomingBox" class="mb-2 d-none"></div>

                <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm">
                  <div class="small fw-bold text-dark mb-1">1. Chạm chọn ngày OFF sắp tới của bạn muốn đổi / hủy:</div>
                  <div id="hubSwapMyOffPills" class="d-flex flex-wrap gap-1 mb-2"></div>
                  <input type="date" id="hubSwapOldManual" class="form-control form-control-sm mb-2 d-none">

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
                      💪 Hủy ngày OFF đã chốt để <b>đi làm bù</b>. Khi Điều phối duyệt, ô OFF cũ sẽ được xóa tự động trên lịch!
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

                <!-- Lịch sử đổi 2 bên -->
                <div class="bg-white border rounded-3 p-2 px-3">
                  <div class="fw-bold small text-dark mb-1"><i class="bi bi-clock-history text-primary me-1"></i>Lịch sử Đổi OFF 2 bên gần đây:</div>
                  <div id="hubSwHistoryList" class="d-flex flex-column gap-1 small text-muted">Đang tải...</div>
                </div>
              </div>

              <!-- ==================== TAB 4: ĐƠN CỦA TÔI & LỊCH THÁNG ==================== -->
              <div id="hubPane_history" class="d-none">
                <div class="row g-2 mb-2 text-center">
                  <div class="col-6">
                    <div class="bg-white border rounded-3 p-2 shadow-sm">
                      <div class="text-muted" style="font-size:10.5px;" id="hubLblCurMonth">OFF Tháng này</div>
                      <div class="fw-bold text-danger fs-4 font-monospace" id="hubValCurMonth">0</div>
                    </div>
                  </div>
                  <div class="col-6">
                    <div class="bg-white border rounded-3 p-2 shadow-sm">
                      <div class="text-muted" style="font-size:10.5px;" id="hubLblPrevMonth">OFF Tháng trước</div>
                      <div class="fw-bold text-primary fs-4 font-monospace" id="hubValPrevMonth">0</div>
                    </div>
                  </div>
                </div>
                <div id="hubWeekSummaryCard" class="bg-white border rounded-3 p-2 px-3 mb-2 small"></div>
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="fw-bold text-dark small"><i class="bi bi-card-list text-primary me-1"></i>Danh sách đơn đã gửi</span>
                  <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-0 px-2" style="font-size:10.5px;" onclick="window.napTabLichSuHub(true)">
                    <i class="bi bi-arrow-clockwise"></i> Làm mới
                  </button>
                </div>
                <div id="hubHistoryCardsList" class="d-flex flex-column gap-2"></div>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    return document.getElementById('modalTrungTamOffRider');
  }

  // ==================== MỞ TRUNG TÂM LỊCH OFF RIDER ====================
  window.moTrungTamOffRider = async function (defaultTab = 'auto', opts = {}) {
    const user = getLoggedRider();
    if (!user) {
      notify('Chức năng này dành cho tài khoản Rider!', 'warning');
      return;
    }
    const modalEl = ensureModalDOM();
    const rd = getMyRiderRecord(user.id);
    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function')
      ? kiemTraTrongKhungMoTuanSauVN()
      : { isOpen: false, mode: 'LOCKED_EARLY', tenThu: '' };
    const mStats = computeMonthlyOffStats(user.id);

    const subEl = document.getElementById('hubHeaderSubRider');
    if (subEl) {
      const caTxt = rd?.ca || '';
      const areaTxt = rd?.quanDeli ? `${rd.quanDeli}${rd.phuongDeli ? ' (P.' + rd.phuongDeli + ')' : ''}` : '';
      subEl.innerHTML = `${esc(caTxt)}${areaTxt ? ' • ' + esc(areaTxt) : ''} • OFF T${mStats.curM}: <b>${mStats.cntCur} ngày</b>`;
    }
    const badgeEl = document.getElementById('hubHeaderPortalBadge');
    if (badgeEl) {
      if (portal.isDemoBypass) {
        badgeEl.className = 'badge bg-info text-dark';
        badgeEl.innerText = '🧪 Test 999999';
      } else if (portal.isOpen) {
        badgeEl.className = 'badge bg-success';
        badgeEl.innerText = '🟢 Mở T5–T7';
      } else if (portal.mode === 'SUNDAY_CLOSED') {
        badgeEl.className = 'badge bg-warning text-dark';
        badgeEl.innerText = '⚠️ Chốt CN';
      } else {
        badgeEl.className = 'badge bg-secondary';
        badgeEl.innerText = '🔒 Mở T5→T7';
      }
    }

    // Xác định Tab mở mặc định thông minh
    let targetTab = defaultTab;
    if (!targetTab || targetTab === 'auto') {
      const swaps = window._kv2RiderSwapData?.swaps || [];
      const hasIncomingSwap = swaps.some(s => s.status === 'Chờ đồng đội xác nhận' && (String(s.riderBId) === String(user.id) || s.isDemo));
      if (hasIncomingSwap) targetTab = 'swap';
      else targetTab = portal.isOpen ? 'week' : 'special';
    }

    if (Array.isArray(opts.preselectIsos) && opts.preselectIsos.length > 0) {
      state.selectedWeekIsos = [...new Set(opts.preselectIsos)];
      state.weekMode = 'OFF';
    } else if (targetTab === 'week' && !opts.keepSelection) {
      state.selectedWeekIsos = [];
    }

    bootstrap.Modal.getOrCreateInstance(modalEl).show();
    window.chuyenTabTrungTamOff(targetTab, opts);
  };

  window.chuyenTabTrungTamOff = function (tab, opts = {}) {
    state.activeTab = ['week', 'special', 'swap', 'history'].includes(tab) ? tab : 'week';
    ['week', 'special', 'swap', 'history'].forEach(k => {
      document.getElementById('hubTabBtn_' + k)?.classList.toggle('active', k === state.activeTab);
      document.getElementById('hubPane_' + k)?.classList.toggle('d-none', k !== state.activeTab);
    });
    if (state.activeTab === 'week') napTabTuanSauHub();
    else if (state.activeTab === 'special') napTabSpecialHub(opts.specialMode || state.specialMode);
    else if (state.activeTab === 'swap') napTabSwapHub();
    else if (state.activeTab === 'history') window.napTabLichSuHub(false);
  };

  // ==================== LOGIC TAB 1: TUẦN SAU & LÀM FULL ====================
  async function napTabTuanSauHub() {
    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function')
      ? kiemTraTrongKhungMoTuanSauVN()
      : { isOpen: false, mode: 'LOCKED_EARLY', tenThu: '' };
    const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    state.holidayDdMmSet = detectNextWeekHolidays(days);

    const rangeEl = document.getElementById('hubWeekRangeTxt');
    if (rangeEl && days.length === 7) rangeEl.innerText = `${days[0].dateStr} → ${days[6].dateStr}`;

    const alertEl = document.getElementById('hubWeekPortalAlert');
    const btnSub = document.getElementById('hubBtnSubmitWeek');
    if (alertEl) {
      if (portal.isDemoBypass) {
        alertEl.className = 'alert alert-primary py-2 px-3 small mb-2';
        alertEl.innerHTML = '🧪 <b>CHẾ ĐỘ SANDBOX (ACC 999999):</b> Cổng tuần sau đang MỞ để kiểm thử (không ghi Sheet thật).';
      } else if (portal.isOpen) {
        alertEl.className = 'alert alert-success py-2 px-3 small mb-2';
        alertEl.innerHTML = `✅ <b>Cổng đăng ký đang MỞ</b> (${esc(portal.tenThu)}) — Đóng vào <b>23:59 Thứ 7</b>. Chuẩn 1 ngày OFF/tuần hoặc đăng ký làm <b>FULL</b>.`;
      } else if (portal.mode === 'SUNDAY_CLOSED') {
        alertEl.className = 'alert alert-warning border-danger py-2 px-3 small mb-2 text-dark';
        alertEl.innerHTML = `⚠️ <b class="text-danger">Đã chốt cổng tuần sau (${esc(portal.tenThu)})!</b> Nếu cần nghỉ gấp tuần sau, hãy chuyển qua tab <b>📋 Phép/Gấp</b> và nhắn <b>Phúc Anh</b> duyệt giúp.`;
      } else {
        alertEl.className = 'alert alert-secondary py-2 px-3 small mb-2 text-dark';
        alertEl.innerHTML = `🔒 <b>Cổng tuần sau chỉ mở Thứ 5 → Thứ 7</b> (Hôm nay: ${esc(portal.tenThu)}). Bạn có thể xem trước slot bên dưới hoặc chuyển sang tab <b>📋 Phép/Gấp</b> để gửi <b>OFF PHÉP</b> ngay!`;
      }
    }
    if (btnSub) btnSub.disabled = !portal.isOpen;

    window.chonCheDoTuanSauHub(state.weekMode);
    renderLuoi7NgayTuanSauHub();

    // Tải slot nhóm/phường mới nhất từ server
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
        isFullWeek: true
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
      if (isPhep && lydo.length < 3) {
        notify('⚠️ Nghỉ OFF PHÉP: Vui lòng ghi rõ lý do!', 'warning');
        return;
      }
      const fileInp = document.getElementById('hubWeekProofFile');
      const file = fileInp?.files?.[0] || null;
      if (isPhep && !file) {
        notify('⚠️ Nghỉ OFF PHÉP bắt buộc tải ảnh chụp màn hình App Rider đã ĐK phép!', 'warning');
        return;
      }
      if (!lydo) lydo = 'Đăng ký lịch OFF tuần sau';

      const byIso = {};
      days.forEach(d => { byIso[d.iso] = d; });
      const labels = picked.map(iso => byIso[iso] ? `${byIso[iso].thuNgan} (${byIso[iso].dateStr})` : iso).join(', ');
      const cfMsg = hasConflict ? '\n⚠️ Lưu ý: Ngày này đã có đồng đội ĐK trước (vẫn gửi để FTE duyệt).' : '';
      if (!confirm(`Xác nhận gửi đăng ký ${loaiOff} tuần sau:\n• Ngày: ${labels} (${picked.length} ngày)\n• Lý do: ${lydo}${cfMsg}`)) return;

      let base64Img = '';
      if (file && typeof nenAnhMinhChungSacNet === 'function') {
        base64Img = await nenAnhMinhChungSacNet(file);
      }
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
        isFullWeek: false
      };
    }

    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi...'; }
    try {
      const res = await fetch(`${api()}/xin-off/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(bodyData)
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Gửi thất bại!');
      notify('✅ ' + (data.message || 'Đã gửi đăng ký lịch tuần sau thành công!'), 'success', 5000);
      state.selectedWeekIsos = [];
      if (document.getElementById('hubWeekReason')) document.getElementById('hubWeekReason').value = '';
      if (document.getElementById('hubWeekProofFile')) document.getElementById('hubWeekProofFile').value = '';
      if (typeof loadLichSuCuaRider === 'function') loadLichSuCuaRider(user.id);
      if (typeof window.taiSlotNhomTuanSauChoRider === 'function') window.taiSlotNhomTuanSauChoRider();
      window.chuyenTabTrungTamOff('history');
    } catch (e) {
      notify('❌ ' + e.message, 'danger', 5500);
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
    }
  };

  // ==================== LOGIC TAB 2: OFF PHÉP / ĐỘT XUẤT / NHIỀU NGÀY ====================
  function napTabSpecialHub(mode = 'PHEP') {
    window.chonCheDoSpecialHub(mode || 'PHEP');
    const startEl = document.getElementById('hubSpDateStart');
    if (startEl && !startEl.value) {
      const nowVn = new Date(Date.now() + (7 * 60 + new Date().getTimezoneOffset()) * 60000);
      startEl.value = `${nowVn.getFullYear()}-${String(nowVn.getMonth() + 1).padStart(2, '0')}-${String(nowVn.getDate()).padStart(2, '0')}`;
    }
    window.kiemTraNgaySpecialHub();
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
        : '<i class="bi bi-send-fill me-1"></i>Gửi đơn OFF Đột xuất';
    }
    window.kiemTraNgaySpecialHub();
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

  window.kiemTraNgaySpecialHub = function () {
    const startVal = document.getElementById('hubSpDateStart')?.value || '';
    const endVal = document.getElementById('hubSpDateEnd')?.value || '';
    const alertBox = document.getElementById('hubSpDynamicAlert');
    if (!alertBox) return;
    if (!startVal) { alertBox.classList.add('d-none'); return; }

    const isPhep = state.specialMode === 'PHEP';
    const endEff = (endVal && endVal >= startVal) ? endVal : startVal;
    const totalDays = Math.floor((new Date(endEff) - new Date(startVal)) / 86400000) + 1;

    if (isPhep) {
      alertBox.className = 'alert alert-success py-2 px-2 mb-2 small';
      alertBox.innerHTML = `✅ <b>OFF PHÉP (Phép năm):</b> Tổng <b>${totalDays} ngày</b> — Gửi tự do mọi ngày, không phụ thuộc cổng T5–T7.`;
      return;
    }

    if (typeof phanTichPhamViNgayTuanSauClient === 'function' && typeof kiemTraTrongKhungMoTuanSauVN === 'function') {
      const scope = phanTichPhamViNgayTuanSauClient(startVal, endEff);
      const portal = kiemTraTrongKhungMoTuanSauVN();
      if (scope.hasBeyondNextWeek) {
        alertBox.className = 'alert alert-danger py-2 px-2 mb-2 small';
        alertBox.innerHTML = `⏳ Ngày chọn vượt quá tuần sau (${esc(scope.nextWeekLabel)}). Đợi tới ngày mở cổng hoặc chọn <b>🏖️ OFF PHÉP</b> nếu đã tạo trên App Rider.`;
        return;
      }
      if (scope.hasNextWeek) {
        if (portal.isOpen) {
          const isosJson = esc(JSON.stringify(scope.nextWeekPickedIsos || [])).replace(/"/g, '&quot;');
          alertBox.className = 'alert alert-primary py-2 px-2 mb-2 small d-flex justify-content-between align-items-center gap-2';
          alertBox.innerHTML = `<span>📅 Ngày này thuộc <b>tuần sau</b> &amp; cổng đang MỞ!</span><button type="button" class="btn btn-xs btn-primary fw-bold flex-shrink-0" onclick='window.chuyenTabTrungTamOff("week", { preselectIsos: ${isosJson} })'>Qua Tab Tuần sau →</button>`;
          return;
        }
        if (portal.mode === 'SUNDAY_CLOSED') {
          alertBox.className = 'alert alert-warning border-danger py-2 px-2 mb-2 small text-dark';
          alertBox.innerHTML = '⚠️ Cổng tuần sau đã chốt vào tối Thứ 7 — đơn vẫn gửi được nhưng bạn nhớ <b>liên hệ Phúc Anh</b> duyệt giúp!';
          return;
        }
        alertBox.className = 'alert alert-danger py-2 px-2 mb-2 small';
        alertBox.innerHTML = '🔒 Ngày thuộc tuần sau — cổng tuần mở từ <b>Thứ 5 → Thứ 7</b>. Nếu đã ĐK phép trên App Rider hãy chọn thẻ <b>🏖️ OFF PHÉP</b> ở trên!';
        return;
      }
    }
    alertBox.className = 'alert alert-warning py-2 px-2 mb-2 small text-dark';
    alertBox.innerHTML = `⚡ <b>OFF đột xuất (${totalDays} ngày):</b> Vui lòng ghi rõ lý do &amp; đính kèm ảnh minh chứng để FTE duyệt nhanh.`;
  };

  window.guiDonSpecialTuHub = async function () {
    const user = getLoggedRider();
    if (!user) return;
    const isPhep = state.specialMode === 'PHEP';
    const loaiOff = isPhep ? 'OFF PHÉP' : (state.specialSubType || 'OFF');
    const startVal = document.getElementById('hubSpDateStart')?.value || '';
    const endRaw = document.getElementById('hubSpDateEnd')?.value || '';
    const endVal = (endRaw && endRaw >= startVal) ? endRaw : startVal;
    const lydo = (document.getElementById('hubSpReason')?.value || '').trim();
    const file = document.getElementById('hubSpProofFile')?.files?.[0] || null;

    if (!startVal) return notify('⚠️ Vui lòng chọn ngày xin nghỉ!', 'warning');
    if (endRaw && endRaw < startVal) return notify('⚠️ Ngày kết thúc phải sau hoặc bằng ngày bắt đầu!', 'warning');
    if (lydo.length < 3) return notify('⚠️ Vui lòng ghi rõ lý do xin nghỉ!', 'warning');

    let isSundayLate = false;
    if (!isPhep && typeof phanTichPhamViNgayTuanSauClient === 'function' && typeof kiemTraTrongKhungMoTuanSauVN === 'function') {
      const scope = phanTichPhamViNgayTuanSauClient(startVal, endVal);
      const portal = kiemTraTrongKhungMoTuanSauVN();
      if (scope.hasBeyondNextWeek) {
        return notify('⏳ Ngày chọn vượt quá tuần sau — chỉ OFF PHÉP mới gửi trước được!', 'warning', 5000);
      }
      if (scope.hasNextWeek) {
        if (portal.isOpen) {
          notify('📅 Đang chuyển sang Tab Tuần sau với đúng ngày bạn chọn!', 'info');
          window.chuyenTabTrungTamOff('week', { preselectIsos: scope.nextWeekPickedIsos || [startVal] });
          return;
        }
        if (portal.mode === 'LOCKED_EARLY') {
          return notify('🔒 Cổng lịch tuần sau chỉ mở T5–T7! Nếu đã ĐK phép trên App hãy chọn thẻ OFF PHÉP.', 'danger', 5200);
        }
        if (portal.mode === 'SUNDAY_CLOSED') isSundayLate = true;
      }
    }

    if (isPhep && !file) {
      return notify('⚠️ Nghỉ OFF PHÉP (Phép năm): Bắt buộc tải ảnh chụp màn hình App Rider đã ĐK phép!', 'warning', 5000);
    }

    const totalDays = Math.floor((new Date(endVal) - new Date(startVal)) / 86400000) + 1;
    const fmt = (iso) => { const p = iso.split('-'); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso; };
    const dateRangeTxt = endVal !== startVal ? `${fmt(startVal)} → ${fmt(endVal)} (${totalDays} ngày)` : `${fmt(startVal)} (1 ngày)`;
    if (!confirm(`Xác nhận gửi đơn ${loaiOff}:\n• Ngày nghỉ: ${dateRangeTxt}\n• Lý do: ${lydo}`)) return;

    const btn = document.getElementById('hubBtnSubmitSpecial');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi đơn...'; }

    try {
      let base64Img = '';
      if (file && typeof nenAnhMinhChungSacNet === 'function') {
        base64Img = await nenAnhMinhChungSacNet(file);
      }
      const sundayTag = isSundayLate ? ' [ĐK CHỦ NHẬT - LIÊN HỆ PHÚC ANH]' : '';
      const res = await fetch(`${api()}/xin-off/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          riderId: user.id,
          riderName: user.name,
          ngayBatDau: startVal,
          ngayKetThuc: endVal,
          tongNgay: totalDays,
          lyDo: `[${loaiOff}] ${lydo}${sundayTag}`,
          hinhAnhBase64: base64Img
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Không gửi được đơn!');
      notify('✅ ' + (data.message || 'Đã gửi đơn xin OFF thành công!'), 'success', 5000);
      if (document.getElementById('hubSpReason')) document.getElementById('hubSpReason').value = '';
      if (document.getElementById('hubSpProofFile')) document.getElementById('hubSpProofFile').value = '';
      if (typeof loadLichSuCuaRider === 'function') loadLichSuCuaRider(user.id);
      window.chuyenTabTrungTamOff('history');
    } catch (e) {
      notify('❌ ' + e.message, 'danger', 5500);
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
    }
  };

  // ==================== LOGIC TAB 3: ĐỔI / HỦY OFF (3 TRONG 1) ====================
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

    // Nạp dữ liệu đổi 2 bên từ server
    if (typeof window.taiDoiOffHaiBenChoRider === 'function') {
      await window.taiDoiOffHaiBenChoRider(true);
    }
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
    if (raw.includes('-')) {
      const p = raw.split('-');
      return `${p[2]}/${p[1]}`;
    }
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
      const res = await fetch(`${api()}/xin-off/doi-ngay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ mode, ngayCu, ngayMoi, lyDo, riderId: user.id, riderName: user.name })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Gửi thất bại!');
      notify('✅ ' + data.message, 'success', 5000);
      if (typeof loadLichSuCuaRider === 'function') loadLichSuCuaRider(user.id);
      window.chuyenTabTrungTamOff('history');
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

  // ==================== LOGIC TAB 4: ĐƠN CỦA TÔI & LỊCH THÁNG ====================
  window.napTabLichSuHub = async function (force = false) {
    const user = getLoggedRider();
    if (!user) return;
    const mStats = computeMonthlyOffStats(user.id);
    const lCur = document.getElementById('hubLblCurMonth');
    const lPrev = document.getElementById('hubLblPrevMonth');
    const vCur = document.getElementById('hubValCurMonth');
    const vPrev = document.getElementById('hubValPrevMonth');
    if (lCur) lCur.innerText = `OFF Tháng ${mStats.curM}`;
    if (lPrev) lPrev.innerText = `OFF Tháng ${mStats.prevM}`;
    if (vCur) vCur.innerText = String(mStats.cntCur);
    if (vPrev) vPrev.innerText = String(mStats.cntPrev);

    const wkCard = document.getElementById('hubWeekSummaryCard');
    if (wkCard) {
      const fmtList = (arr) => arr.length ? arr.map(x => `<span class="badge bg-danger-subtle text-danger border me-1">${esc(x.thu)} (${esc(x.ddmm)})</span>`).join('') : '<span class="text-success fw-bold">Đi làm Full</span>';
      wkCard.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-1"><span class="text-muted">Tuần này:</span><div>${fmtList(mStats.thisWeekOffs)}</div></div>
        <div class="d-flex justify-content-between align-items-center"><span class="text-muted">Tuần sau:</span><div>${fmtList(mStats.nextWeekOffs)}</div></div>`;
    }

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

    // Ưu tiên đưa đơn "Yêu cầu bổ sung" lên đầu danh sách!
    reqs.sort((a, b) => {
      const aNeed = String(a.trangThai || '').toLowerCase().includes('bổ sung') ? 0 : 1;
      const bNeed = String(b.trangThai || '').toLowerCase().includes('bổ sung') ? 0 : 1;
      return aNeed - bNeed;
    });

    window._riderMyReqByRow = window._riderMyReqByRow || {};
    listWrap.innerHTML = reqs.slice(0, 20).map(item => {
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
        cardCls = 'bg-warning-subtle border-warning';
        badgeHtml = '<span class="badge bg-warning text-dark border border-dark">⚠️ Yêu cầu bổ sung</span>';
        extraHtml = `
          <div class="mt-1 text-dark" style="font-size:11px;">💬 <b>${esc(fte || 'Điều phối')}:</b> ${esc(item.yeuCauBoSung || 'Vui lòng bổ sung thông tin')}</div>
          <button type="button" class="btn btn-xs btn-warning text-dark fw-bold w-100 mt-1 py-1" onclick="bootstrap.Modal.getInstance(document.getElementById('modalTrungTamOffRider'))?.hide(); setTimeout(()=>window.moBoSungThongTinDonOff(${rowNum}), 180);">
            <i class="bi bi-pencil-square me-1"></i>Bổ sung thông tin / Đổi ngày ngay
          </button>`;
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
            <button type="button" class="btn btn-xs btn-outline-primary py-0 px-2" style="font-size:10.5px;" onclick="bootstrap.Modal.getInstance(document.getElementById('modalTrungTamOffRider'))?.hide(); setTimeout(()=>window.moSuaDonXinOffTheoDong(${rowNum}), 180);">✏️ Sửa đơn</button>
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
  };

  // ==================== ĐỒNG BỘ THẺ TRUNG TÂM LỊCH OFF TRÊN TRANG CHỦ RIDER ====================
  window.capNhatTheTrungTamOffRider = function () {
    const user = getLoggedRider();
    if (!user) return;
    const mStats = computeMonthlyOffStats(user.id);
    const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
    const holidays = detectNextWeekHolidays(days);
    const portal = (typeof kiemTraTrongKhungMoTuanSauVN === 'function') ? kiemTraTrongKhungMoTuanSauVN() : { isOpen: false };

    // Cập nhật ô Tuần sau ngay trên thẻ Trang chủ
    const nextBox = document.getElementById('hubHomeNextWeekStatus');
    const nextLbl = document.getElementById('hubHomeNextWeekRange');
    if (nextLbl && days.length === 7) nextLbl.innerText = `Tuần sau (${days[0].dateStr}→${days[6].dateStr})`;

    if (nextBox) {
      const ownNextOffs = mStats.nextWeekOffs.filter(x => !holidays.has(x.ddmm));
      const reqs = Array.isArray(window._lastRiderMyRequestsList) ? window._lastRiderMyRequestsList : [];
      const nextDdMmSet = new Set(days.map(d => d.dateStr));
      let hasPendingFull = false;
      let hasPendingOff = false;
      reqs.forEach(r => {
        const st = String(r.trangThai || '').toLowerCase();
        if (st.includes('từ chối') || st.includes('hủy')) return;
        const blob = `${r.ngayNghi || ''} ${r.lyDo || ''}`;
        const matches = (blob.match(/\d{1,2}\/\d{1,2}/g) || []).map(x => {
          const [a, b] = x.split('/');
          return `${a.padStart(2, '0')}/${b.padStart(2, '0')}`;
        });
        if (matches.some(d => nextDdMmSet.has(d))) {
          if (/full/i.test(blob)) hasPendingFull = true;
          else if (matches.some(d => nextDdMmSet.has(d) && !holidays.has(d))) hasPendingOff = true;
        }
      });

      if (ownNextOffs.length > 0) {
        nextBox.innerHTML = `<span class="text-success fw-bold">✅ ${ownNextOffs.map(x => `${x.thu} (${x.ddmm})`).join(', ')}</span>`;
      } else if (hasPendingFull) {
        nextBox.innerHTML = '<span class="text-success fw-bold">💚 Đã ĐK FULL tuần</span>';
      } else if (hasPendingOff) {
        nextBox.innerHTML = '<span class="text-primary fw-bold">⏳ Đã gửi đơn chờ duyệt</span>';
      } else if (portal.isOpen) {
        nextBox.innerHTML = '<span class="text-danger fw-bold">⚠️ Chưa ĐK (Mở T5–T7)</span>';
      } else {
        nextBox.innerHTML = '<span class="text-muted fw-semibold">🔒 Mở vào Thứ 5</span>';
      }
    }

    // Cập nhật badge số đơn & đơn cần bổ sung trên nút 📜 Đơn
    const reqs = Array.isArray(window._lastRiderMyRequestsList) ? window._lastRiderMyRequestsList : [];
    const cntEl = document.getElementById('badgeRiderHistoryCount');
    if (cntEl) cntEl.innerText = reqs.length ? `(${reqs.length})` : '';
    const needCnt = reqs.filter(r => String(r.trangThai || '').toLowerCase().includes('bổ sung')).length;
    const alertBadge = document.getElementById('hubHomeAlertBadge');
    if (alertBadge) {
      if (needCnt > 0) {
        alertBadge.innerText = `📝 ${needCnt} cần bổ sung`;
        alertBadge.classList.remove('d-none');
      } else {
        alertBadge.classList.add('d-none');
      }
    }
  };

  // Tự động nâng cấp click trên dải 7 slot trang chủ để chạm ngày nào mở thẳng Trung tâm OFF chọn sẵn đúng ngày đó!
  document.addEventListener('DOMContentLoaded', () => {
    const origRenderSlots = window.renderSlotTuanSauTrenHoSoRider;
    if (typeof origRenderSlots === 'function') {
      window.renderSlotTuanSauTrenHoSoRider = function (slotData) {
        origRenderSlots(slotData);
        const strip = document.getElementById('riderHomeSlotStrip');
        const days = (typeof lay7NgayTuanSauChuan === 'function') ? lay7NgayTuanSauChuan() : [];
        if (strip && days.length === 7) {
          const holidays = detectNextWeekHolidays(days);
          const btns = strip.querySelectorAll('button');
          btns.forEach((btn, idx) => {
            const d = days[idx];
            if (!d) return;
            if (holidays.has(d.dateStr)) {
              btn.className = 'rider-slot-pill';
              btn.style.cssText = 'background:#f5f3ff; border-color:#c4b5fd; color:#6d28d9;';
              const sub = btn.querySelector('.slot-sub');
              if (sub) sub.innerText = '🎉 Lễ';
              btn.onclick = () => window.moTrungTamOffRider('week');
            } else {
              btn.onclick = () => window.moTrungTamOffRider('week', { preselectIsos: [d.iso] });
            }
          });
        }
        window.capNhatTheTrungTamOffRider();
      };
    }

    // Hook làm mới thẻ Trung tâm OFF mỗi khi nạp lịch sử hoặc lịch OFF thực tế
    const origHienThi = window.hienThiLichOffThucTe;
    if (typeof origHienThi === 'function') {
      window.hienThiLichOffThucTe = function (rid) {
        origHienThi(rid);
        setTimeout(() => window.capNhatTheTrungTamOffRider(), 80);
      };
    }
    const origCapNhatNhac = window.capNhatCanhBaoNhacDkOffTuanRider;
    if (typeof origCapNhatNhac === 'function') {
      window.capNhatCanhBaoNhacDkOffTuanRider = function (rid, list) {
        origCapNhatNhac(rid, list);
        setTimeout(() => window.capNhatTheTrungTamOffRider(), 50);
      };
    }
  });
})();
