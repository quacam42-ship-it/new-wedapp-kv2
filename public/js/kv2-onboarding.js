/**
 * KV2 ONBOARDING, MANDATORY APP INSTALL GATE & STAFF GROUP OFF OVERVIEW
 * 1. Bắt buộc Rider cài App về máy trên Mobile (Zalo / Chrome / Safari -> chỉ mở khóa khi chạy từ Icon App)
 * 2. Chế độ Tập sự thao tác thử BẮT BUỘC (9 bước) trên giao diện thật cho Rider (Trang chủ + ĐỦ các mục nhỏ trong Lịch OFF + Thông tin)
 * 3. Hướng dẫn chi tiết tự bật theo từng mục (8 mục) cho FTE/Admin + nút "Đã nắm rõ — Bỏ qua không hiện lại"
 * 4. Bảng Tổng quan Lịch OFF tuần theo từng Nhóm cho Admin/FTE (Tuần này & Tuần sau)
 */
(function () {
  const esc = (s) => (typeof window.escapeHtmlSafe === 'function'
    ? window.escapeHtmlSafe(s)
    : String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const toast = (m, t = 'info', ms = 3200) => {
    if (typeof window.kv2Toast === 'function') window.kv2Toast(m, t, ms);
    else if (typeof window.kv2Notify === 'function') window.kv2Notify(m, t);
  };

  function getCurUser() {
    let u = window.currentUser;
    if (!u) { try { u = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
    return u;
  }

  function isLoginOrPasswordModalVisible() {
    const loginEl = document.getElementById('modalAuthLogin');
    const loginShown = loginEl && window.getComputedStyle(loginEl).display !== 'none';
    const chgPassShown = Boolean(document.getElementById('modalChangePassword')?.classList.contains('show'));
    return Boolean(loginShown || chgPassShown);
  }

  // =========================================================================
  // 1. MÀN KHÓA BẮT BUỘC RIDER CÀI APP VỀ MÁY (MOBILE CHƯA CHẠY STANDALONE)
  // =========================================================================
  function ensureMandatoryInstallGateDOM() {
    let el = document.getElementById('modalBatBuocCaiAppRider');
    if (el) return el;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div id="modalBatBuocCaiAppRider" style="display:none; position:fixed; inset:0; z-index:9999992; background:rgba(15,23,42,0.92); backdrop-filter:blur(6px); align-items:center; justify-content:center; padding:12px; overflow-y:auto;">
        <div class="card border-0 shadow-lg rounded-4 overflow-hidden w-100" style="max-width:440px; margin:auto;">
          <div class="p-3 text-center text-white" style="background:linear-gradient(180deg,#0f172a 0%,#1d4ed8 100%);">
            <img src="/icons/icon-192.png?v=5" alt="Icon KV2" width="68" height="68" style="border-radius:16px; border:2.5px solid #facc15; box-shadow:0 8px 20px rgba(0,0,0,0.35);">
            <div class="fw-bold mt-2" style="font-size:15.5px; line-height:1.3;">BẮT BUỘC CÀI APP ĐIỀU PHỐI KV2</div>
            <div class="small opacity-85 mt-1" style="font-size:11.5px;">Rider trên điện thoại cần cài App ra màn hình chính &amp; mở từ biểu tượng <b>Mũ bảo hiểm KV2</b> để sử dụng &amp; nhận thông báo!</div>
          </div>
          <div class="card-body p-3 bg-white" id="bodyBatBuocCaiAppRider"></div>
          <div class="card-footer bg-light py-2 px-3 d-flex justify-content-between align-items-center gap-2">
            <span class="text-muted" style="font-size:10.5px;"><i class="bi bi-lock-fill text-danger me-1"></i>Tự mở khóa khi mở từ Icon App</span>
            <div class="d-flex gap-2 align-items-center">
              <button type="button" id="btnCloseInstallGateDemo" class="btn btn-xs btn-outline-primary fw-bold py-0 px-2 d-none" style="font-size:10.5px;" onclick="document.getElementById('modalBatBuocCaiAppRider').style.display='none';">Đóng bản test</button>
              <button type="button" class="btn btn-link btn-sm text-danger fw-bold text-decoration-none p-0" style="font-size:11px;" onclick="if(typeof window.xuLyDangXuat==='function') window.xuLyDangXuat();">Đăng xuất</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    return document.getElementById('modalBatBuocCaiAppRider');
  }

  window.kiemTraBatBuocCaiAppRider = function (userObj, forceDemoPreview = false) {
    const u = userObj || getCurUser();
    const gate = document.getElementById('modalBatBuocCaiAppRider');
    if (!forceDemoPreview && isLoginOrPasswordModalVisible()) {
      if (gate) gate.style.display = 'none';
      return false;
    }

    const isRider = Boolean(u && String(u.role || '').toUpperCase() === 'RIDER');
    const isDemo = Boolean(u && (u.isDemo || String(u.id || '').trim() === '999999'));
    const env = typeof window.phanTichMoiTruongMobilePwa === 'function'
      ? window.phanTichMoiTruongMobilePwa()
      : { isMobile: false, isStandalone: true, isInAppBrowser: false, isIOS: false, isAndroid: false, isZalo: false };

    const mustBlock = forceDemoPreview || (isRider && !isDemo && env.isMobile && !env.isStandalone);
    if (!mustBlock) {
      if (gate) gate.style.display = 'none';
      return false;
    }

    const modalEl = ensureMandatoryInstallGateDOM();
    const bodyEl = document.getElementById('bodyBatBuocCaiAppRider');
    const demoCloseBtn = document.getElementById('btnCloseInstallGateDemo');
    if (demoCloseBtn) demoCloseBtn.classList.toggle('d-none', !forceDemoPreview);

    const originUrl = window.location.origin + '/';
    let html = '';

    if (env.isInAppBrowser) {
      if (env.isIOS) {
        html = `
          <div class="alert alert-danger border-danger py-2 px-3 small mb-2" style="border-radius:11px; line-height:1.45;">
            <b>⚠️ Bạn đang mở link trong ${env.isZalo ? 'Zalo' : 'App chat'} trên iPhone!</b><br>
            Zalo khóa nút cài App — hãy làm đúng 3 bước sau để cài App trong 10 giây:
          </div>
          <div class="bg-light border rounded-3 p-2 px-3 small mb-2" style="line-height:1.6;">
            <div><b>Bước 1:</b> Bấm dấu <span class="badge bg-dark">•••</span> ở <b>góc trên phải Zalo</b> → chọn <b>"Mở bằng Safari"</b>.</div>
            <div class="mt-1"><b>Bước 2:</b> Trong Safari bấm nút <b>Chia sẻ</b> <span class="badge bg-primary"><i class="bi bi-box-arrow-up"></i></span> ở cạnh dưới màn hình.</div>
            <div class="mt-1"><b>Bước 3:</b> Chọn <b>"Thêm vào Màn hình chính"</b> → bấm <b>Thêm</b> → Mở lại bằng Icon <b>Mũ bảo hiểm KV2</b>!</div>
          </div>
          <button type="button" class="btn btn-primary w-100 fw-bold py-2 shadow-sm" style="border-radius:11px;" onclick="window.copyLinkWebDeMoTrinhDuyet && window.copyLinkWebDeMoTrinhDuyet()">
            <i class="bi bi-clipboard-check-fill me-1"></i>Copy link mở bằng Safari
          </button>`;
      } else {
        html = `
          <div class="alert alert-danger border-danger py-2 px-3 small mb-2" style="border-radius:11px; line-height:1.45;">
            <b>⚠️ Bạn đang mở link trong ${env.isZalo ? 'Zalo' : 'App chat'}!</b><br>
            Zalo chặn tải App KV2 — bấm nút xanh bên dưới để chuyển ngay sang <b>Google Chrome</b>:
          </div>
          <button type="button" class="btn btn-success w-100 fw-bold py-2 mb-2 shadow-sm" style="border-radius:11px;" onclick="window.moLinkBangChromeTuZalo && window.moLinkBangChromeTuZalo()">
            <i class="bi bi-google me-1"></i>Mở thẳng bằng Google Chrome ngay →
          </button>
          <div class="bg-light border rounded-3 p-2 px-3 small mb-2" style="line-height:1.55;">
            <div class="fw-bold text-primary mb-1">Hoặc mở thủ công (nếu máy không tự nhảy):</div>
            <div><b>Bước 1:</b> Bấm dấu <span class="badge bg-dark">•••</span> góc trên phải Zalo → chọn <b>"Mở bằng trình duyệt / Chrome"</b>.</div>
            <div><b>Bước 2:</b> Trên Chrome bấm nút xanh <b>📲 Cài App KV2</b> rồi thoát ra bấm Icon ngoài màn hình chính!</div>
          </div>
          <button type="button" class="btn btn-outline-secondary btn-sm w-100 fw-bold" onclick="window.copyLinkWebDeMoTrinhDuyet && window.copyLinkWebDeMoTrinhDuyet()">
            <i class="bi bi-clipboard me-1"></i>Copy link web (${esc(originUrl)})
          </button>`;
      }
    } else if (env.isIOS) {
      html = `
        <div class="alert alert-primary py-2 px-3 small mb-2" style="border-radius:11px; line-height:1.45;">
          <b>🍎 Cài App Điều Phối KV2 trên iPhone (3 bước — 10 giây):</b>
        </div>
        <div class="bg-light border rounded-3 p-3 small mb-2" style="line-height:1.65;">
          <div><b>Bước 1:</b> Đảm bảo bạn đang mở bằng <b>Safari</b> (nếu đang mở Chrome trên iPhone, bấm Copy link dán sang Safari).</div>
          <div class="mt-1"><b>Bước 2:</b> Chạm nút <b>Chia sẻ</b> <span class="badge bg-primary"><i class="bi bi-box-arrow-up"></i> ô vuông mũi tên lên</span> ở cạnh dưới màn hình.</div>
          <div class="mt-1"><b>Bước 3:</b> Kéo xuống chọn <b>"Thêm vào Màn hình chính"</b> → bấm <b>Thêm</b> → Sau đó thoát Safari và bấm mở từ Icon <b>Mũ bảo hiểm KV2</b>!</div>
        </div>
        <button type="button" class="btn btn-outline-primary btn-sm w-100 fw-bold" onclick="window.copyLinkWebDeMoTrinhDuyet && window.copyLinkWebDeMoTrinhDuyet()">
          <i class="bi bi-clipboard me-1"></i>Copy link web để mở trên Safari
        </button>`;
    } else {
      html = `
        <button type="button" class="btn btn-success w-100 fw-bold py-2 mb-2 shadow-sm" style="border-radius:11px;" onclick="window.caiDatAppLenDienThoai && window.caiDatAppLenDienThoai(false)">
          <i class="bi bi-download me-1"></i>📲 Cài đặt App Điều Phối KV2 ngay (1 chạm)
        </button>
        <div class="bg-light border rounded-3 p-3 small mb-2" style="line-height:1.6;">
          <div class="fw-bold text-primary mb-1">🤖 Nếu bấm nút trên chưa hiện hộp Cài đặt:</div>
          <div><b>Bước 1:</b> Bấm dấu <b>3 chấm</b> <span class="badge bg-dark">⋮</span> ở góc trên bên phải trình duyệt Chrome.</div>
          <div class="mt-1"><b>Bước 2:</b> Chọn <b>"Cài đặt ứng dụng"</b> (hoặc <b>"Thêm vào màn hình chính"</b>) → bấm <b>Cài đặt</b>.</div>
          <div class="mt-1"><b>Bước 3:</b> Thoát Chrome, bấm mở trực tiếp từ Icon <b>Mũ bảo hiểm KV2</b> ngoài màn hình chính!</div>
        </div>
        <div class="small text-muted text-center" style="font-size:10.5px;">App siêu nhẹ (&lt;1MB), chạy mượt &amp; nhận được thông báo lịch OFF / đơn gấp!</div>`;
    }

    if (bodyEl) bodyEl.innerHTML = html;
    modalEl.style.display = 'flex';
    return true;
  };

  window.addEventListener('beforeinstallprompt', () => {
    const gate = document.getElementById('modalBatBuocCaiAppRider');
    if (gate && gate.style.display === 'flex') {
      window.kiemTraBatBuocCaiAppRider(getCurUser(), !document.getElementById('btnCloseInstallGateDemo')?.classList.contains('d-none'));
    }
  });

  // =========================================================================
  // 2. RIDER: HƯỚNG DẪN & BẮT BUỘC THAO TÁC THỬ (9 BƯỚC TRÊN GIAO DIỆN THẬT)
  // =========================================================================
  const RIDER_PRACTICE_STEPS = [
    {
      id: 'don_ton',
      phase: 'Trang chủ',
      selector: '#boxDonTonTuyenRider',
      ensureTab: 'profile',
      title: 'Bước 1/9 — Xem Đơn Tồn Tuyến & Cảnh báo HV',
      desc: 'Chạm thử vào ô <b>📦 Đơn tồn tuyến</b> đang sáng viền vàng! Ô này tự <b>nhấp nháy xanh</b> khi tuyến còn dưới 3 đơn và hiện cảnh báo đỏ nếu có <b>đơn HV cần quét gấp</b>.',
      onTap: () => {
        if (typeof window.moModalDonTonCuaRider === 'function') {
          window.moModalDonTonCuaRider();
          setTimeout(() => {
            const m = document.getElementById('modalDonTonCuaRider') || document.getElementById('modalDonTonRider');
            if (m) bootstrap.Modal.getInstance(m)?.hide();
          }, 950);
        }
      }
    },
    {
      id: 'nhom_hom_nay',
      phase: 'Trang chủ',
      selector: '#boxNhomCuaToiRider',
      fallbackSelector: '#boxTuyenBackupHomNayRider',
      ensureTab: 'profile',
      title: 'Bước 2/9 — Xem Nhóm Hôm Nay & Hub Trả Hàng',
      desc: 'Chạm thử vào ô <b>👥 Nhóm hôm nay</b> để biết quân số đi làm/OFF trong nhóm, Backup nào đang gánh tuyến và mở <b>Google Maps tới Hub trả hàng</b>.',
      onTap: () => {
        if (typeof window.moModalNhomCuaToiRider === 'function') {
          window.moModalNhomCuaToiRider();
          setTimeout(() => {
            const m = document.getElementById('modalNhomCuaToiRider');
            if (m) bootstrap.Modal.getInstance(m)?.hide();
          }, 950);
        }
      }
    },
    {
      id: 'mo_lich_off',
      phase: 'Vào Lịch OFF',
      selector: '#cardTrungTamOffRider',
      fallbackSelector: '#bnav-riderOffCenter',
      ensureTab: 'profile',
      title: 'Bước 3/9 — Mở Trung Tâm Lịch OFF & Lịch Tháng',
      desc: 'Chạm thử vào thẻ <b>📅 Lịch OFF</b> (hoặc nút đáy Lịch OFF) để mở trang riêng quản lý toàn bộ lịch nghỉ, lịch nhóm & đơn xin OFF của bạn!',
      onTap: () => {
        if (typeof window.moTrungTamOffRider === 'function') window.moTrungTamOffRider('week');
      }
    },
    {
      id: 'off_lich_thang',
      phase: 'Trong Lịch OFF (1/5)',
      selector: '#hubCardCurrMonth',
      ensureTab: 'riderOffCenter',
      title: 'Bước 4/9 — Xem Chi Tiết Ngày OFF Trong Tháng',
      desc: 'Bên trong Lịch OFF, chạm thử vào ô <b>Tháng này</b> (đang sáng viền vàng) để xổ ngay danh sách chi tiết từng ngày đã OFF &amp; lý do của từng ngày!',
      onTap: () => {
        if (typeof window.xemChiTietThangTrongHub === 'function') window.xemChiTietThangTrongHub('CURR');
      }
    },
    {
      id: 'off_tuan_sau',
      phase: 'Trong Lịch OFF (2/5)',
      selector: '#hubTabBtn_week',
      ensureTab: 'riderOffCenter',
      title: 'Bước 5/9 — Mục "📅 Tuần sau" (Đăng Ký T5 → T7)',
      desc: 'Chạm thử vào tab <b>📅 Tuần sau</b>: Cổng mở từ <b>Thứ 5 → 23:59 Thứ 7</b> hằng tuần. Chọn chuẩn <b>1 ngày OFF</b> (ô xanh = trống, ô cam = có đồng đội ĐK trước) hoặc bấm <b>💚 Làm FULL tuần</b>.',
      onTap: () => {
        if (typeof window.chuyenTabTrungTamOff === 'function') window.chuyenTabTrungTamOff('week');
      }
    },
    {
      id: 'off_lich_nhom',
      phase: 'Trong Lịch OFF (3/5)',
      selector: '#hubTabBtn_group',
      ensureTab: 'riderOffCenter',
      title: 'Bước 6/9 — Mục "👥 Nhóm" (Tổng Quan Lịch OFF Nhóm)',
      desc: 'Chạm thử vào tab <b>👥 Nhóm</b>: Xem tổng quan lịch OFF <b>Tuần này &amp; Tuần sau</b> của cả nhóm (bấm từng thứ T2→CN để lọc xem ai đang OFF, giúp né chọn trùng ngày cùng phường!).',
      onTap: () => {
        if (typeof window.chuyenTabTrungTamOff === 'function') window.chuyenTabTrungTamOff('group');
      }
    },
    {
      id: 'off_phep_gap',
      phase: 'Trong Lịch OFF (4/5)',
      selector: '#hubTabBtn_special',
      ensureTab: 'riderOffCenter',
      title: 'Bước 7/9 — Mục "📋 Phép/Gấp" (OFF Phép & Đột Xuất)',
      desc: 'Chạm thử vào tab <b>📋 Phép/Gấp</b>: Dùng <b>🏖️ OFF PHÉP</b> (đã ĐK trên App Rider — gửi mọi lúc) hoặc <b>⚡ OFF Đột xuất</b> (chạm từng ô tuần này; cần chọn ngày sau thì bấm ô <b>••• Chọn sau</b> mở bảng lịch Tháng/Tuần).',
      onTap: () => {
        if (typeof window.chuyenTabTrungTamOff === 'function') window.chuyenTabTrungTamOff('special');
      }
    },
    {
      id: 'off_doi_huy_don',
      phase: 'Trong Lịch OFF (5/5)',
      selector: '#hubTabBtn_swap',
      ensureTab: 'riderOffCenter',
      title: 'Bước 8/9 — Mục "⇄ Đổi/Hủy" & "📜 Đơn của tôi"',
      desc: 'Chạm thử vào tab <b>⇄ Đổi/Hủy</b>: Nơi đổi ngày OFF 1 chiều, <b>đổi 2 bên với đồng đội cùng phường</b> hoặc <b>hủy OFF đi làm bù</b>. Kế bên là tab <b>📜 Đơn</b> để xem kết quả duyệt / bổ sung thông tin!',
      onTap: () => {
        if (typeof window.chuyenTabTrungTamOff === 'function') window.chuyenTabTrungTamOff('swap');
      }
    },
    {
      id: 'thong_tin_hub',
      phase: 'Tra cứu nhanh',
      selector: '#bnav-thongTinRider',
      fallbackSelector: '#section-profile',
      ensureTab: null,
      title: 'Bước 9/9 — Tra Hub To Hub & Quy Định Giờ Giấc',
      desc: 'Chạm thử vào nút đáy <b>ℹ️ Thông tin</b> (hoặc nút Hoàn tất nếu trên máy tính) để biết nơi tra <b>Hub To Hub (mở Google Maps 1 chạm)</b> &amp; đọc <b>Quy định giờ giấc COT1 / COT2</b>!',
      onTap: () => {
        if (typeof window.chuyenTab === 'function') window.chuyenTab('thongTinRider');
      }
    }
  ];

  let _practiceActive = false;
  let _practiceStepIdx = 0;
  let _practiceForceMode = false;
  let _practiceReposTimer = null;

  function ensureSpotlightDOM() {
    if (document.getElementById('kv2SpotOverlay')) return;
    const style = document.createElement('style');
    style.textContent = `
      @keyframes kv2SpotPulse {
        0% { box-shadow: 0 0 0 3px #facc15, 0 0 0 9999px rgba(15,23,42,0.72), 0 0 18px rgba(250,204,21,0.7); }
        50% { box-shadow: 0 0 0 5px #fbbf24, 0 0 0 9999px rgba(15,23,42,0.76), 0 0 28px rgba(250,204,21,0.95); }
        100% { box-shadow: 0 0 0 3px #facc15, 0 0 0 9999px rgba(15,23,42,0.72), 0 0 18px rgba(250,204,21,0.7); }
      }
      #kv2SpotOverlay {
        display: none; position: fixed; inset: 0; z-index: 9999950; background: transparent;
      }
      #kv2SpotRing {
        position: fixed; z-index: 9999955; border-radius: 14px; pointer-events: none;
        animation: kv2SpotPulse 1.4s infinite ease-in-out;
        transition: all 0.22s ease;
      }
      #kv2SpotHitbox {
        position: fixed; z-index: 9999960; border-radius: 14px; cursor: pointer;
        background: rgba(250,204,21,0.08);
      }
      #kv2SpotCard {
        position: fixed; z-index: 9999968; left: 50%; transform: translateX(-50%);
        width: calc(100vw - 24px); max-width: 440px;
        background: #ffffff; border: 2px solid #f59e0b; border-radius: 16px;
        box-shadow: 0 16px 38px rgba(15,23,42,0.42); padding: 13px 15px;
      }
    `;
    document.head.appendChild(style);

    const div = document.createElement('div');
    div.innerHTML = `
      <div id="kv2SpotOverlay" onclick="window.nhacChamDungOThuThachRider()">
        <div id="kv2SpotRing"></div>
        <div id="kv2SpotHitbox" onclick="event.stopPropagation(); window.xuLyChamBuocTapSuRider();"></div>
        <div id="kv2SpotCard" onclick="event.stopPropagation();"></div>
      </div>`;
    document.body.appendChild(div.firstElementChild);
  }

  window.nhacChamDungOThuThachRider = function () {
    toast('👆 Hãy chạm trực tiếp vào ô đang phát sáng viền vàng để thao tác thử qua bước tiếp theo nhé!', 'warning', 2600);
  };

  function findVisibleStepEl(step) {
    const trySel = (sel) => {
      if (!sel) return null;
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) return el;
      return null;
    };
    return trySel(step.selector) || trySel(step.fallbackSelector);
  }

  function positionSpotlightForCurrentStep() {
    if (!_practiceActive) return;
    const step = RIDER_PRACTICE_STEPS[_practiceStepIdx];
    const overlay = document.getElementById('kv2SpotOverlay');
    const ring = document.getElementById('kv2SpotRing');
    const hit = document.getElementById('kv2SpotHitbox');
    const card = document.getElementById('kv2SpotCard');
    if (!overlay || !ring || !hit || !card || !step) return;

    const targetEl = findVisibleStepEl(step);
    const pct = Math.round(((_practiceStepIdx + 1) / RIDER_PRACTICE_STEPS.length) * 100);

    if (targetEl) {
      const r = targetEl.getBoundingClientRect();
      const pad = 4;
      const top = Math.max(4, r.top - pad);
      const left = Math.max(4, r.left - pad);
      const width = Math.min(window.innerWidth - left - 4, r.width + pad * 2);
      const height = r.height + pad * 2;

      ring.style.display = 'block';
      ring.style.top = top + 'px';
      ring.style.left = left + 'px';
      ring.style.width = width + 'px';
      ring.style.height = height + 'px';

      hit.style.display = 'block';
      hit.style.top = top + 'px';
      hit.style.left = left + 'px';
      hit.style.width = width + 'px';
      hit.style.height = height + 'px';

      // Đặt thẻ hướng dẫn ở nửa màn hình còn trống (không đè lên ô đang phát sáng!)
      const midY = top + height / 2;
      if (midY > window.innerHeight * 0.52) {
        card.style.top = '16px';
        card.style.bottom = 'auto';
      } else {
        card.style.top = 'auto';
        card.style.bottom = '18px';
      }
    } else {
      ring.style.display = 'none';
      hit.style.display = 'none';
      card.style.top = '50%';
      card.style.bottom = 'auto';
      card.style.transform = 'translate(-50%, -50%)';
    }
    if (targetEl) card.style.transform = 'translateX(-50%)';

    card.innerHTML = `
      <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
        <span class="badge bg-warning text-dark fw-bold" style="font-size:10px;">🎯 TẬP SỰ BẮT BUỘC • ${esc(step.phase)}</span>
        <span class="badge bg-primary font-monospace" style="font-size:10.5px;">${_practiceStepIdx + 1} / ${RIDER_PRACTICE_STEPS.length}</span>
      </div>
      <div class="progress mb-2" style="height:5px; border-radius:99px;">
        <div class="progress-bar bg-success" style="width:${pct}%;"></div>
      </div>
      <div class="fw-bold text-primary mb-1" style="font-size:13px;">${step.title}</div>
      <div class="text-dark small mb-2" style="font-size:12px; line-height:1.45;">${step.desc}</div>
      <div class="d-flex justify-content-between align-items-center gap-2 pt-1 border-top">
        ${targetEl
          ? '<span class="fw-bold text-danger" style="font-size:11px;"><i class="bi bi-hand-index-thumb-fill me-1"></i>Chạm vào ô viền vàng để thực hành!</span>'
          : `<button type="button" class="btn btn-sm btn-primary fw-bold w-100" onclick="window.xuLyChamBuocTapSuRider()">Thao tác bước này →</button>`}
        ${_practiceForceMode
          ? '<button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2 flex-shrink-0" style="font-size:10px;" onclick="window.ketThucTapSuRider(false)">Đóng</button>'
          : ''}
      </div>`;
  }

  function renderCurrentPracticeStep() {
    if (!_practiceActive) return;
    if (_practiceStepIdx >= RIDER_PRACTICE_STEPS.length) {
      hienTheHoanThanhTapSuRider();
      return;
    }
    const step = RIDER_PRACTICE_STEPS[_practiceStepIdx];
    if (step.ensureTab === 'profile' && typeof window.chuyenTab === 'function') {
      window.chuyenTab('profile');
    } else if (step.ensureTab === 'riderOffCenter' && document.getElementById('section-riderOffCenter') && !document.getElementById('section-riderOffCenter').classList.contains('active')) {
      if (typeof window.moTrungTamOffRider === 'function') window.moTrungTamOffRider('week');
    }

    setTimeout(() => {
      const targetEl = findVisibleStepEl(step);
      if (targetEl) {
        try { targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
      }
      setTimeout(positionSpotlightForCurrentStep, 220);
    }, 180);
  }

  function hienTheHoanThanhTapSuRider() {
    const ring = document.getElementById('kv2SpotRing');
    const hit = document.getElementById('kv2SpotHitbox');
    const card = document.getElementById('kv2SpotCard');
    if (ring) ring.style.display = 'none';
    if (hit) hit.style.display = 'none';
    if (card) {
      card.style.top = '50%';
      card.style.bottom = 'auto';
      card.style.transform = 'translate(-50%, -50%)';
      card.innerHTML = `
        <div class="text-center p-2">
          <div class="fs-1 mb-1">🎉</div>
          <div class="fw-bold text-success fs-6 mb-1">XUẤT SẮC! BẠN ĐÃ THAO TÁC THỬ XONG 9/9 MỤC!</div>
          <div class="small text-dark mb-3" style="line-height:1.5;">
            Bạn đã nắm rõ <b>Đơn tồn tuyến</b>, <b>Nhóm hôm nay</b>, đầy đủ các mục nhỏ trong <b>Lịch OFF</b> (Lịch tháng, Tuần sau, Lịch nhóm, Phép/Gấp, Đổi/Hủy, Đơn) và <b>Tra Hub To Hub</b>.<br>
            Từ lần sau hệ thống sẽ <b>không hiện lại nữa</b> (khi cần xem lại bấm nút <b>? Hướng dẫn</b>).
          </div>
          <button type="button" class="btn btn-success w-100 fw-bold py-2 shadow-sm" style="border-radius:11px;" onclick="window.ketThucTapSuRider(true)">
            <i class="bi bi-check-circle-fill me-1"></i>Bắt đầu sử dụng App KV2 ngay!
          </button>
        </div>`;
    }
  }

  window.xuLyChamBuocTapSuRider = function () {
    if (!_practiceActive) return;
    const step = RIDER_PRACTICE_STEPS[_practiceStepIdx];
    if (!step) return;
    try { if (typeof step.onTap === 'function') step.onTap(); } catch (e) {}
    _practiceStepIdx++;
    const waitMs = (step.id === 'don_ton' || step.id === 'nhom_hom_nay') ? 1050 : 420;
    setTimeout(renderCurrentPracticeStep, waitMs);
  };

  window.ketThucTapSuRider = function (markDone = true) {
    _practiceActive = false;
    if (_practiceReposTimer) { clearInterval(_practiceReposTimer); _practiceReposTimer = null; }
    const overlay = document.getElementById('kv2SpotOverlay');
    if (overlay) overlay.style.display = 'none';
    const u = getCurUser();
    if (markDone && u && u.id) {
      try {
        localStorage.setItem(`KV2_RIDER_PRACTICE_DONE_v2_${String(u.id).trim()}`, '1');
        localStorage.setItem('KV2_ONBOARDING_SEEN_RIDER_v1', '1');
      } catch (e) {}
      if (typeof window.chuyenTab === 'function') window.chuyenTab('profile');
      toast('✅ Đã hoàn tất thao tác thử! Chúc bạn giao hàng an toàn & thuận lợi!', 'success');
    }
  };

  window.khoiChayTapSuRider = function (force = false) {
    const u = getCurUser();
    if (!u || String(u.role || '').toUpperCase() !== 'RIDER') return false;
    if (isLoginOrPasswordModalVisible()) return false;
    if (!force) {
      const installGate = document.getElementById('modalBatBuocCaiAppRider');
      if (installGate && installGate.style.display === 'flex') return false;
      if (typeof window.laRiderThieuHoSoBatBuoc === 'function' && window.laRiderThieuHoSoBatBuoc(u)) return false;
      try {
        if (localStorage.getItem(`KV2_RIDER_PRACTICE_DONE_v2_${String(u.id).trim()}`) === '1') return false;
      } catch (e) {}
    }

    ensureSpotlightDOM();
    _practiceActive = true;
    _practiceForceMode = Boolean(force);
    _practiceStepIdx = 0;
    const overlay = document.getElementById('kv2SpotOverlay');
    if (overlay) overlay.style.display = 'block';
    renderCurrentPracticeStep();

    if (_practiceReposTimer) clearInterval(_practiceReposTimer);
    _practiceReposTimer = setInterval(() => {
      if (_practiceActive && _practiceStepIdx < RIDER_PRACTICE_STEPS.length) {
        positionSpotlightForCurrentStep();
      }
    }, 600);
    return true;
  };

  // =========================================================================
  // 3. FTE / ADMIN: HƯỚNG DẪN CHI TIẾT TỰ BẬT KHI BẤM QUA TỪNG MỤC (8 MỤC)
  // =========================================================================
  const FTE_CONTEXT_GUIDES = {
    tuyenRider: {
      title: '🛵 MỤC 1: TUYẾN RIDER & TÌM NHANH NHÂN SỰ',
      summary: 'Tra cứu nhanh toàn bộ Rider KV2 theo Ca, Quận, Phường, Mã Zone, SĐT, Biển số xe và tình trạng lịch làm việc hôm nay.',
      steps: [
        '<b>Lọc nhanh theo Ca / Quận / Trạng thái:</b> Dùng thanh lọc phía trên để xem nhanh ai đang <b>Đi làm</b>, ai đang <b>OFF</b>, hoặc gõ Tên / ID / Phường vào ô tìm kiếm.',
        '<b>Xem hồ sơ &amp; lịch sử Rider:</b> Bấm thẳng vào dòng tên Rider để xem chi tiết tuyến Pick/Deli, SĐT liên hệ, BSX &amp; chỉ số sức khỏe Rider.',
        '<b>Phát hiện thiếu thông tin:</b> Những Rider thiếu SĐT/BSX hiện nay sẽ tự bị App khóa bắt buộc nhập đủ ngay khi mở máy.'
      ],
      tip: 'Khi tìm tuyến Backup hoặc kiểm tra quân số đột xuất, kết hợp ô tìm Phường (VD: "An Phú", "P.25") để lọc đúng khu vực trong 1 giây.'
    },
    lichOff: {
      title: '📅 MỤC 2: LỊCH OFF, DUYỆT ĐƠN, TỔNG QUAN NHÓM & XẾP BACKUP',
      summary: 'Trung tâm xử lý toàn bộ đơn xin OFF, cân đối quân số theo Nhóm và ghép Backup Deli / Pick hằng ngày.',
      steps: [
        '<b>Duyệt Đơn OFF:</b> Bấm nút vàng <b>Duyệt Đơn OFF</b> → dùng bộ lọc <i>Chờ duyệt / Trùng slot / Đổi-Hủy OFF</i> → bấm <b>Preview</b> xem lịch nhóm trước khi bấm ✓ Duyệt (tự điền thẳng lên Sheet).',
        '<b>Tổng quan OFF tuần theo Nhóm:</b> Bấm nút <b>📊 Tổng quan OFF Nhóm</b> trên thanh công cụ để soi nhanh cả Tuần này &amp; Tuần sau xem nhóm nào đang thiếu người.',
        '<b>Xếp Backup Deli / Pick:</b> Bấm <b>Xếp Backup Deli</b> — ngay trên thẻ mỗi Rider OFF có hiển thị sẵn <b>số đơn tồn tuyến + quân số nhóm đi làm</b> để bạn ưu tiên gán tuyến nặng trước!'
      ],
      tip: 'Cổng đăng ký tuần sau của Rider mở từ <b>Thứ 5 → 23:59 Thứ 7</b>. Rider đã đăng ký làm FULL tuần được ghi log riêng để không bị nhắc nhầm.'
    },
    hangHoa: {
      title: '📦 MỤC 3: HÀNG HÓA (PENDING ATTEMPT, INBOUND & GHQĐ 22H)',
      summary: 'Theo dõi tồn kho thời gian thực, đẩy xử lý đơn HV, chụp ảnh báo cáo đúng mốc COT và kiểm soát Giữ Hàng Qua Đêm 22h.',
      steps: [
        '<b>Pending Attempt &amp; Đơn HV:</b> Bấm vào từng thẻ Quận (Q2, Q4, Q7, Q9, Bình Thạnh) để soi chi tiết từng Phường/Rider chưa quét; ưu tiên xử lý các đơn <b class="text-danger">🔥 HV</b> trước.',
        '<b>Chụp ảnh báo cáo đúng giờ:</b> Hệ thống tự bật nhắc lúc <b>13h30 (COT1)</b> &amp; <b>17h30 (COT2)</b> — bấm <b>Tạo Ảnh Báo Cáo</b> → chọn Quận cần chụp → copy ảnh dán thẳng vào Zalo.',
        '<b>Theo dõi Giữ Hàng Qua Đêm (GHQĐ 22h):</b> Bấm nút vàng <b>GHQĐ 22h</b> → xem rõ <b>Lý do OH tiếng Việt</b>, đọc <b>Giải trình từ Rider</b>, bấm <b>Recheck SPX</b> (đã lọc đúng trạm <code>52-HCM SDD-01 Hub</code>), ghi <b>Note FTE</b> và bấm <b>📥 Xuất file báo cáo Excel</b>!'
      ],
      tip: 'Dữ liệu Pending Attempt tự cập nhật mỗi 30 giây. Bấm <b>Cập nhật ngay</b> trước khi chụp ảnh báo cáo để số liệu chuẩn nhất.'
    },
    performance: {
      title: '📊 MỤC 4: PERFORMANCE LIVE & BÁO CÁO VI PHẠM',
      summary: 'Theo dõi hiệu suất giao/nhận trực tiếp, quét ngoài kho/trễ COT, Rider khác khu vực quét hàng và tổng đơn OH cao.',
      steps: [
        '<b>Theo dõi cảnh báo nóng:</b> Xem nhanh các nhóm cảnh báo <b>Quét trễ COT</b> (sau 13h30 COT1 / 17h30 COT2), <b>Rider khác khu vực quét</b> và <b>OH nhiều</b>.',
        '<b>Đối soát vi phạm cố định:</b> Dữ liệu vi phạm tự động lưu về Sheet đối soát theo mốc giờ (có mã đơn cứng) để tra lại bất cứ khi nào cần.'
      ],
      tip: 'Dùng ô tìm kiếm nhanh trong bảng để tra riêng từng Rider hoặc lọc theo nhóm lỗi cần nhắc nhở cuối ca.'
    },
    doiDes: {
      title: '🔀 MỤC 5: ĐỔI DES (DỰ TRÙ 2 PHƯƠNG ÁN: API → EXTENSION)',
      summary: 'Cập nhật toàn bộ 52 cột dữ liệu SPX vào tab HCA HCB LH cho 5 trạng thái chuẩn để lọc đơn cần đổi Destination.',
      steps: [
        '<b>Phương án 1 (Mặc định):</b> Bấm <b>Cập nhật SPX</b> — hệ thống tự chạy <b>API Full 52 cột</b> trên server (nhanh, đầy đủ, không cần bấm export tay).',
        '<b>Phương án 2 (Dự phòng tự động):</b> Nếu Cookie SPX trên Sheet hết hạn hoặc bị chặn, hệ thống tự thông báo &amp; chuyển ngay sang <b>Extension</b> để không bao giờ gián đoạn vận hành.'
      ],
      tip: 'Khi Cookie SPX báo hết hạn, chỉ cần chạy lại 1 lần nút làm mới Cookie từ Extension/App Python là PA1 chạy mượt trở lại.'
    },
    lichXe: {
      title: '🚚 MỤC 6: ĐIỀU PHỐI LỊCH XE & TÍNH TẢI TRỌNG SOC',
      summary: 'Chia luồng HCM Mega SOC • BD B Mega SOC • SW SOC và tự tính tải trọng thùng xe từ DATA OUTBOUND.',
      steps: [
        '<b>Đổ dữ liệu 2 phương án:</b> Bấm <b>Cập nhật Lịch Xe</b> — tự chạy <b>PA1 API Full 52 cột (A→AZ)</b> trước, giữ nguyên 100% cột công thức <b>BA (LUỒNG XE)</b> &amp; chuẩn hóa cân nặng <code>Chargeable Weight</code>.',
        '<b>Đọc nhanh tải trọng xe:</b> Kiểm tra số đơn, tổng kg từng luồng SOC và danh sách xe chờ xuất bến ngay trên giao diện.'
      ],
      tip: 'Nếu PA1 báo lỗi Cookie, bấm nút <b>PA2: Extension</b> kế bên để đổ file dự phòng ngay lập tức.'
    },
    diemDanh: {
      title: '📸 MỤC 7: ĐIỂM DANH QR CHỐNG CHẤM CÔNG HỘ',
      summary: 'Quản lý cổng mở/khóa QR điểm danh đầu ca COT 1 & COT 2, kiểm tra vị trí GPS và ảnh chụp thực tế của Rider.',
      steps: [
        '<b>Mở cổng đúng giờ ca:</b> Mặc định khi server khởi động lại, cả 2 cổng QR <b>COT 1 &amp; COT 2 đều KHÓA</b> để tránh điểm danh ngoài giờ. Đầu ca FTE bấm mở đúng ca cần điểm danh.',
        '<b>Mã QR xoay vòng 3 phút:</b> Tự đổi mã liên tục chống Rider chụp gửi nhau qua Zalo; hệ thống tự đánh dấu các ca đi trễ hoặc sai GPS.'
      ],
      tip: 'Xong khung giờ điểm danh (COT1: 12h15, COT2: 16h15) nên bấm khóa cổng lại để chốt danh sách chính xác.'
    },
    thongTinRider: {
      title: 'ℹ️ MỤC 8: THÔNG TIN CHUNG (HUB TO HUB, GROUP ZALO & QUY ĐỊNH)',
      summary: 'Kho tra cứu nhanh Mã Zone → Hub Trả Hàng (có chỉ đường Google Maps), danh sách Group Zalo và Quy định giờ giấc đồng bộ trực tiếp từ Sheet.',
      steps: [
        '<b>Tra Hub To Hub siêu nhanh:</b> Gõ Mã Zone (VD: <code>AK.04</code>), Phường cũ hoặc Phường mới không dấu để ra ngay tên Hub trả + nút <b>Copy</b> / <b>Mở Google Maps</b>.',
        '<b>Quy định &amp; Giờ giấc (Live Sheet):</b> Toàn bộ giờ chia hàng, giờ quét, giờ điểm danh COT1/COT2 và điều cấm tự đồng bộ trực tiếp từ Google Sheet — sửa trên Sheet là Web tự cập nhật.'
      ],
      tip: 'Có thể bấm nút Copy nhanh thông tin Hub trả gửi thẳng cho Rider mới chưa rành đường.'
    }
  };

  function ensureFteGuideModalDOM() {
    let el = document.getElementById('modalFteTabGuideContextual');
    if (el) return el;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div id="modalFteTabGuideContextual" style="display:none; position:fixed; inset:0; z-index:9999940; background:rgba(15,23,42,0.72); backdrop-filter:blur(3px); align-items:center; justify-content:center; padding:12px; overflow-y:auto;" onclick="if(event.target===this) window.dongHuongDanMucFte(false);">
        <div class="card border-0 shadow-lg rounded-4 overflow-hidden w-100" style="max-width:560px; margin:auto;">
          <div class="card-header text-white py-3 px-3 border-0 d-flex justify-content-between align-items-center" style="background:linear-gradient(135deg,#0f172a,#1d4ed8);">
            <div>
              <div class="fw-bold" id="fteCtxGuideTitle" style="font-size:14px;">HƯỚNG DẪN MỤC</div>
              <div class="small opacity-80" style="font-size:11px;">Hướng dẫn chi tiết lần đầu vào mục này • Có thể bỏ qua vĩnh viễn nếu đã nắm rõ</div>
            </div>
            <button type="button" class="btn-close btn-close-white" onclick="window.dongHuongDanMucFte(false)"></button>
          </div>
          <div class="card-body p-3 bg-light" id="fteCtxGuideBody"></div>
          <div class="card-footer bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
            <button type="button" class="btn btn-xs btn-outline-secondary fw-bold py-1 px-2" style="font-size:11px;" onclick="window.boQuaTatCaHuongDanFte()">
              🚀 Đã rành — Bỏ qua TẤT CẢ mục
            </button>
            <div class="d-flex gap-1">
              <button type="button" class="btn btn-sm btn-outline-primary fw-bold" style="font-size:11.5px;" onclick="window.dongHuongDanMucFte(false)">
                Để sau
              </button>
              <button type="button" class="btn btn-sm btn-success fw-bold px-3" style="font-size:11.5px;" onclick="window.dongHuongDanMucFte(true)">
                <i class="bi bi-check2-circle me-1"></i>Đã nắm rõ — Không hiện lại mục này
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    return document.getElementById('modalFteTabGuideContextual');
  }

  let _activeFteGuideTab = '';

  window.kiemTraHuongDanMucFte = function (tabId, force = false) {
    const u = getCurUser();
    if (!u || String(u.role || '').toUpperCase() === 'RIDER') return false;
    if (isLoginOrPasswordModalVisible()) return false;
    const guide = FTE_CONTEXT_GUIDES[tabId];
    if (!guide) return false;

    if (!force) {
      try {
        if (localStorage.getItem('KV2_FTE_GUIDE_SKIP_ALL') === '1') return false;
        if (localStorage.getItem(`KV2_FTE_GUIDE_SKIP_${tabId}`) === '1') return false;
      } catch (e) {}
    }

    const modal = ensureFteGuideModalDOM();
    _activeFteGuideTab = tabId;
    const titleEl = document.getElementById('fteCtxGuideTitle');
    const bodyEl = document.getElementById('fteCtxGuideBody');
    if (titleEl) titleEl.innerText = guide.title;
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="small text-secondary mb-2" style="line-height:1.45;">${guide.summary}</div>
        <div class="d-flex flex-column gap-2 mb-3">
          ${guide.steps.map((st, idx) => `
            <div class="bg-white border rounded-3 p-2 px-3 d-flex align-items-start gap-2 shadow-sm" style="font-size:12px; line-height:1.5;">
              <span class="badge rounded-pill bg-primary flex-shrink-0 mt-1" style="min-width:22px;">${idx + 1}</span>
              <div class="text-dark">${st}</div>
            </div>`).join('')}
        </div>
        <div class="alert alert-warning border-warning py-2 px-3 mb-0 small text-dark" style="border-radius:11px; line-height:1.45;">
          <i class="bi bi-lightbulb-fill text-warning-emphasis me-1"></i><b>Mẹo vận hành:</b> ${guide.tip}
        </div>`;
    }
    modal.style.display = 'flex';
    return true;
  };

  window.dongHuongDanMucFte = function (neverShowThisTabAgain = false) {
    if (neverShowThisTabAgain && _activeFteGuideTab) {
      try { localStorage.setItem(`KV2_FTE_GUIDE_SKIP_${_activeFteGuideTab}`, '1'); } catch (e) {}
      toast('✅ Đã tắt hướng dẫn tự động cho mục này (cần xem lại bấm nút ? ở góc phải).', 'success', 2600);
    }
    const el = document.getElementById('modalFteTabGuideContextual');
    if (el) el.style.display = 'none';
  };

  window.boQuaTatCaHuongDanFte = function () {
    try { localStorage.setItem('KV2_FTE_GUIDE_SKIP_ALL', '1'); } catch (e) {}
    const el = document.getElementById('modalFteTabGuideContextual');
    if (el) el.style.display = 'none';
    toast('🚀 Đã tắt hướng dẫn tự động cho TẤT CẢ các mục (vẫn mở xem lại được bất cứ lúc nào bằng nút ?).', 'info', 3500);
  };

  window.batLaiHuongDanFteTatCaMuc = function () {
    try {
      localStorage.removeItem('KV2_FTE_GUIDE_SKIP_ALL');
      Object.keys(FTE_CONTEXT_GUIDES).forEach(k => localStorage.removeItem(`KV2_FTE_GUIDE_SKIP_${k}`));
    } catch (e) {}
    toast('✅ Đã bật lại hướng dẫn tự động khi chuyển qua từng mục!', 'success');
  };

  // =========================================================================
  // 4. ADMIN / FTE: BẢNG TỔNG QUAN LỊCH OFF TUẦN THEO TỪNG NHÓM (TUẦN NÀY & TUẦN SAU)
  // =========================================================================
  let _staffGrpWeekMode = 'THIS'; // THIS | NEXT
  let _staffGrpCaFilter = 'ALL';  // ALL | COT 1 | COT 2
  let _staffGrpExpandedKey = '';

  function ensureStaffGroupOffModalDOM() {
    if (document.getElementById('modalTongQuanOffNhomStaff')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalTongQuanOffNhomStaff" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-xl modal-fullscreen-md-down modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius:16px;">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#047857,#0f766e);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-people-fill text-warning me-2"></i>TỔNG QUAN LỊCH OFF TUẦN THEO TỪNG NHÓM KV2</h6>
                <div class="small opacity-85" id="subStaffGrpOffModal" style="font-size:11px;">Soi nhanh quân số OFF từng ngày T2 → CN của tất cả các nhóm (chạm vào dòng nhóm để xem danh sách tên)</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="px-3 py-2 bg-light border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div class="d-flex flex-wrap align-items-center gap-2">
                <div class="btn-group btn-group-sm">
                  <button type="button" class="btn btn-success fw-bold" id="btnStaffGrpThis" onclick="window.doiBoLocTongQuanNhomStaff('WEEK','THIS')">Tuần này</button>
                  <button type="button" class="btn btn-outline-success bg-white fw-bold" id="btnStaffGrpNext" onclick="window.doiBoLocTongQuanNhomStaff('WEEK','NEXT')">Tuần sau</button>
                </div>
                <div class="btn-group btn-group-sm">
                  <button type="button" class="btn btn-dark fw-bold" id="btnStaffGrpCaALL" onclick="window.doiBoLocTongQuanNhomStaff('CA','ALL')">Cả 2 Ca</button>
                  <button type="button" class="btn btn-outline-secondary bg-white fw-bold" id="btnStaffGrpCa1" onclick="window.doiBoLocTongQuanNhomStaff('CA','COT 1')">COT 1</button>
                  <button type="button" class="btn btn-outline-secondary bg-white fw-bold" id="btnStaffGrpCa2" onclick="window.doiBoLocTongQuanNhomStaff('CA','COT 2')">COT 2</button>
                </div>
              </div>
              <input type="text" id="txtSearchStaffGrpOff" class="form-control form-control-sm" style="max-width:240px;" placeholder="🔍 Lọc tên nhóm / quận..." oninput="window.renderTongQuanOffNhomStaff()">
            </div>
            <div class="modal-body p-2 p-md-3 bg-white">
              <div class="table-responsive border rounded-3">
                <table class="table table-sm table-bordered table-hover align-middle text-center mb-0" style="font-size:12px;">
                  <thead class="table-dark" id="theadStaffGrpOff"></thead>
                  <tbody id="tbodyStaffGrpOff"></tbody>
                </table>
              </div>
            </div>
            <div class="modal-footer bg-light py-2 px-3 d-flex justify-content-between align-items-center">
              <span class="small text-muted">💡 Chạm vào bất kỳ dòng Nhóm nào để xổ danh sách Rider OFF chi tiết từng ngày</span>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
  }

  window.doiBoLocTongQuanNhomStaff = function (kind, val) {
    if (kind === 'WEEK') _staffGrpWeekMode = val;
    else if (kind === 'CA') _staffGrpCaFilter = val;
    _staffGrpExpandedKey = '';
    window.renderTongQuanOffNhomStaff();
  };

  window.toggleChiTietNhomStaffOff = function (gKey) {
    _staffGrpExpandedKey = _staffGrpExpandedKey === gKey ? '' : gKey;
    window.renderTongQuanOffNhomStaff();
  };

  window.moModalTongQuanOffTuanCacNhomStaff = async function () {
    ensureStaffGroupOffModalDOM();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalTongQuanOffNhomStaff')).show();
    const curRd = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
    if (curRd.length === 0 && typeof window.loadRiderData === 'function') {
      await window.loadRiderData(false);
    }
    window.renderTongQuanOffNhomStaff();
  };

  window.renderTongQuanOffNhomStaff = function () {
    const thead = document.getElementById('theadStaffGrpOff');
    const tbody = document.getElementById('tbodyStaffGrpOff');
    if (!thead || !tbody) return;

    const isNext = _staffGrpWeekMode === 'NEXT';
    document.getElementById('btnStaffGrpThis').className = !isNext ? 'btn btn-success fw-bold' : 'btn btn-outline-success bg-white fw-bold';
    document.getElementById('btnStaffGrpNext').className = isNext ? 'btn btn-success fw-bold' : 'btn btn-outline-success bg-white fw-bold';
    document.getElementById('btnStaffGrpCaALL').className = _staffGrpCaFilter === 'ALL' ? 'btn btn-dark fw-bold' : 'btn btn-outline-secondary bg-white fw-bold';
    document.getElementById('btnStaffGrpCa1').className = _staffGrpCaFilter === 'COT 1' ? 'btn btn-primary fw-bold' : 'btn btn-outline-secondary bg-white fw-bold';
    document.getElementById('btnStaffGrpCa2').className = _staffGrpCaFilter === 'COT 2' ? 'btn btn-warning text-dark fw-bold' : 'btn btn-outline-secondary bg-white fw-bold';

    const dhList = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);
    const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
    if (rdList.length === 0 || dhList.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="py-4 text-muted">Chưa có dữ liệu nhân sự / lịch tuần.</td></tr>';
      return;
    }

    const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const todayDdMm = `${String(nowVN.getDate()).padStart(2, '0')}/${String(nowVN.getMonth() + 1).padStart(2, '0')}`;
    let startIdx = dhList.findIndex(d => String(d.date || '').includes(todayDdMm));
    if (startIdx === -1) startIdx = Math.max(0, dhList.findIndex(d => /(thứ\s*2|t2)/i.test(String(d.thu || ''))));
    else while (startIdx > 0 && !/(thứ\s*2|t2)/i.test(String(dhList[startIdx].thu || ''))) startIdx--;
    const slice = isNext ? dhList.slice(startIdx + 7, startIdx + 14) : dhList.slice(startIdx, startIdx + 7);
    if (slice.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="py-4 text-muted">Không tìm thấy 7 ngày của tuần đang chọn trên Sheet.</td></tr>';
      return;
    }

    const getGroupName = (r) => {
      if (typeof window.chuanHoaTenNhomPreview === 'function') return window.chuanHoaTenNhomPreview(r);
      return `${r.quanDeli || 'Khác'} - ${r.ca || ''}`.trim();
    };

    const groupsMap = new Map();
    rdList.forEach(rd => {
      const caStr = String(rd.ca || '').toUpperCase();
      if (_staffGrpCaFilter === 'COT 1' && !caStr.includes('1')) return;
      if (_staffGrpCaFilter === 'COT 2' && !caStr.includes('2')) return;
      const gName = getGroupName(rd);
      if (!groupsMap.has(gName)) groupsMap.set(gName, []);
      groupsMap.get(gName).push(rd);
    });

    const kw = (document.getElementById('txtSearchStaffGrpOff')?.value || '').trim().toLowerCase();
    const groups = Array.from(groupsMap.entries())
      .filter(([gName]) => !kw || gName.toLowerCase().includes(kw))
      .sort((a, b) => a[0].localeCompare(b[0], 'vi'));

    thead.innerHTML = `<tr>
      <th class="text-start ps-2" style="min-width:170px;">Nhóm / Quận - Ca</th>
      <th style="width:65px;">Quân số</th>
      ${slice.map(dh => `<th>${esc(String(dh.thu || '').replace('Thứ ', 'T').replace('Chủ nhật', 'CN'))}<div class="font-monospace fw-normal" style="font-size:10px; opacity:0.85;">${esc(String(dh.date || '').slice(0, 5))}</div></th>`).join('')}
    </tr>`;

    if (groups.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${slice.length + 2}" class="py-4 text-muted">Không có nhóm nào khớp bộ lọc.</td></tr>`;
      return;
    }

    const totalDayOffs = Array(slice.length).fill(0);
    let totalRidersAll = 0;

    let rowsHtml = groups.map(([gName, members]) => {
      totalRidersAll += members.length;
      const safeKey = esc(gName).replace(/'/g, "\\'");
      const dayOffLists = slice.map((dh, di) => {
        const offMems = members.filter(m => String(m.dailySchedule?.[dh.date] || '').toLowerCase().includes('off'));
        totalDayOffs[di] += offMems.length;
        return offMems;
      });
      const isExp = _staffGrpExpandedKey === gName;
      let tr = `
        <tr style="cursor:pointer;" class="${isExp ? 'table-info' : ''}" onclick="window.toggleChiTietNhomStaffOff('${safeKey}')">
          <td class="text-start ps-2 fw-bold text-primary">
            <i class="bi ${isExp ? 'bi-chevron-down' : 'bi-chevron-right'} me-1"></i>${esc(gName)}
          </td>
          <td class="fw-bold">${members.length}</td>
          ${dayOffLists.map(lst => {
            const c = lst.length;
            if (c === 0) return '<td class="text-muted">0</td>';
            const hot = c >= 3 || (members.length > 0 && (c / members.length) >= 0.25);
            return `<td><span class="badge ${hot ? 'bg-danger' : 'bg-warning text-dark'}">${c} OFF</span></td>`;
          }).join('')}
        </tr>`;

      if (isExp) {
        tr += `
          <tr class="bg-light">
            <td colspan="${slice.length + 2}" class="text-start p-2">
              <div class="row g-2">
                ${slice.map((dh, di) => {
                  const lst = dayOffLists[di];
                  const tLbl = `${String(dh.thu || '').replace('Thứ ', 'T').replace('Chủ nhật', 'CN')} (${String(dh.date || '').slice(0, 5)})`;
                  return `
                    <div class="col-6 col-md-3">
                      <div class="bg-white border rounded-3 p-2 h-100" style="font-size:11px;">
                        <div class="fw-bold ${lst.length > 0 ? 'text-danger' : 'text-success'} mb-1">${esc(tLbl)}: ${lst.length} OFF</div>
                        ${lst.length === 0
                          ? '<div class="text-muted">Đi làm đủ 100%</div>'
                          : lst.map(m => `<div>• <b>${esc(m.name)}</b> <span class="text-muted">(${esc(m.phuongDeli || m.id)})</span></div>`).join('')}
                      </div>
                    </div>`;
                }).join('')}
              </div>
            </td>
          </tr>`;
      }
      return tr;
    }).join('');

    rowsHtml += `
      <tr class="table-secondary fw-bold">
        <td class="text-start ps-2">TỔNG TOÀN KV2 (${groups.length} nhóm)</td>
        <td>${totalRidersAll}</td>
        ${totalDayOffs.map(c => `<td class="${c > 0 ? 'text-danger' : 'text-muted'}">${c} OFF</td>`).join('')}
      </tr>`;
    tbody.innerHTML = rowsHtml;
  };

  // =========================================================================
  // 5. TỰ ĐỘNG GẮN HOOK VÀO CHUYỂN TAB (FTE GUIDE) & KẾT THÚC NHẬP HỒ SƠ RIDER
  // =========================================================================
  document.addEventListener('DOMContentLoaded', () => {
    const origChuyenTab = window.chuyenTab;
    if (typeof origChuyenTab === 'function') {
      window.chuyenTab = async function (tabId) {
        const res = await origChuyenTab.apply(this, arguments);
        const u = getCurUser();
        if (u && String(u.role || '').toUpperCase() !== 'RIDER') {
          setTimeout(() => window.kiemTraHuongDanMucFte(tabId, false), 280);
        }
        return res;
      };
    }

    // Sau khi Rider lưu xong hồ sơ bắt buộc -> tự kích hoạt Tập sự 9 bước nếu chưa từng tập sự!
    const origLuuHoSoGate = window.luuHoSoBatBuocRider;
    if (typeof origLuuHoSoGate === 'function') {
      window.luuHoSoBatBuocRider = async function () {
        const out = await origLuuHoSoGate.apply(this, arguments);
        setTimeout(() => {
          const u = getCurUser();
          if (u && String(u.role || '').toUpperCase() === 'RIDER' && !(typeof window.laRiderThieuHoSoBatBuoc === 'function' && window.laRiderThieuHoSoBatBuoc(u))) {
            window.khoiChayTapSuRider(false);
          }
        }, 700);
        return out;
      };
    }

    // Ghi đè moTourHuongDanLanDau để dùng hệ thống Tập sự 9 bước mới cho Rider & hướng dẫn theo mục cho FTE
    window.moTourHuongDanLanDau = function (roleType = 'RIDER', forceOpen = false) {
      const rKey = String(roleType || 'RIDER').toUpperCase();
      if (rKey === 'RIDER') {
        if (window.kiemTraBatBuocCaiAppRider(getCurUser(), false)) return;
        window.khoiChayTapSuRider(Boolean(forceOpen));
      } else {
        const curT = typeof currentTab !== 'undefined' ? currentTab : (window.currentTab || 'tuyenRider');
        window.kiemTraHuongDanMucFte(curT, Boolean(forceOpen));
      }
    };
  });
})();
