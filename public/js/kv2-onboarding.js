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
    if (!forceDemoPreview && document.getElementById('modalBatBuocTaiAppNgay')) {
      if (gate) gate.style.display = 'none';
      return true;
    }
    if (!forceDemoPreview && isLoginOrPasswordModalVisible()) {
      if (gate) gate.style.display = 'none';
      return false;
    }

    const isRider = Boolean(u && String(u.role || '').toUpperCase() === 'RIDER');
    const isDemo = Boolean(u && (u.isDemo || String(u.id || '').trim() === '999999'));
    const env = typeof window.phanTichMoiTruongMobilePwa === 'function'
      ? window.phanTichMoiTruongMobilePwa()
      : { isMobile: false, isStandalone: true, isInAppBrowser: false, isIOS: false, isAndroid: false, isZalo: false };

    const webFallbackAllowed = (() => { try { return sessionStorage.getItem('KV2_ALLOW_WEB_FALLBACK_SESSION') === '1'; } catch (e) { return false; } })();
    const mustBlock = forceDemoPreview || (isRider && !isDemo && env.isMobile && !env.isStandalone && !webFallbackAllowed);
    if (!mustBlock) {
      if (gate) gate.style.display = 'none';
      return false;
    }

    const modalEl = ensureMandatoryInstallGateDOM();
    const bodyEl = document.getElementById('bodyBatBuocCaiAppRider');
    const demoCloseBtn = document.getElementById('btnCloseInstallGateDemo');
    if (demoCloseBtn) demoCloseBtn.classList.toggle('d-none', !forceDemoPreview);

    const originUrl = window.location.origin + '/';
    const appInfo = window._kv2AppDownloadInfo || { hasAndroidApk: false, androidApkUrl: '', iosMobileConfigUrl: '/download/dieu-phoi-kv2.mobileconfig' };
    const hasNativePrompt = Boolean(window.__kv2DeferredInstallPrompt || window._kv2BatSuKienCaiDat);
    let html = '';

    if (env.isInAppBrowser) {
      if (env.isIOS) {
        html = `
          <div class="alert alert-danger border-danger py-2 px-3 small mb-2" style="border-radius:11px; line-height:1.45;">
            <b>⚠️ Bạn đang mở link trong ${env.isZalo ? 'Zalo' : 'App chat'} trên iPhone!</b><br>
            Zalo khóa nút cài App — bấm <b>Mở bằng Safari</b> ở góc trên phải Zalo (<span class="badge bg-dark">•••</span>), rồi bấm nút <b>🍎 Tải thẳng App iPhone (1 chạm)</b>!
          </div>
          <a href="${esc(appInfo.iosMobileConfigUrl || '/download/dieu-phoi-kv2.mobileconfig')}" class="btn btn-success w-100 fw-bold py-2 mb-2 shadow-sm text-decoration-none" style="border-radius:11px;">
            <i class="bi bi-apple me-1"></i>🍎 Thử tải thẳng App iPhone (.mobileconfig)
          </a>
          <div class="bg-light border rounded-3 p-2 px-3 small mb-2" style="line-height:1.55;">
            <div><b>Bước 1:</b> Bấm dấu <span class="badge bg-dark">•••</span> góc trên phải Zalo → chọn <b>"Mở bằng Safari"</b>.</div>
            <div><b>Bước 2:</b> Bấm <b>🍎 Tải thẳng App iPhone</b> (hoặc nút Chia sẻ → <b>Thêm vào Màn hình chính</b>).</div>
          </div>
          <button type="button" class="btn btn-outline-primary btn-sm w-100 fw-bold" onclick="window.copyLinkWebDeMoTrinhDuyet && window.copyLinkWebDeMoTrinhDuyet()">
            <i class="bi bi-clipboard-check-fill me-1"></i>Copy link mở bằng Safari
          </button>`;
      } else {
        html = `
          <div class="alert alert-danger border-danger py-2 px-3 small mb-2" style="border-radius:11px; line-height:1.45;">
            <b>⚠️ Bạn đang mở link trong ${env.isZalo ? 'Zalo' : 'App chat'}!</b><br>
            Bấm nút xanh bên dưới để <b>tải thẳng App về máy</b> hoặc mở trực tiếp Google Chrome cài 1 chạm:
          </div>
          ${appInfo.hasAndroidApk ? `
            <a href="${esc(appInfo.androidApkUrl)}" class="btn btn-success w-100 fw-bold py-2 mb-2 shadow-sm text-decoration-none" style="border-radius:11px;">
              <i class="bi bi-android2 me-1"></i>📲 Tải thẳng App Android (.APK) về máy ngay
            </a>` : ''}
          <button type="button" class="btn ${appInfo.hasAndroidApk ? 'btn-primary' : 'btn-success'} w-100 fw-bold py-2 mb-2 shadow-sm" style="border-radius:11px;" onclick="window.moLinkBangChromeTuZalo && window.moLinkBangChromeTuZalo()">
            <i class="bi bi-google me-1"></i>Mở thẳng Google Chrome để Cài App 1 chạm →
          </button>
          <div class="bg-light border rounded-3 p-2 px-3 small mb-2" style="line-height:1.55;">
            <div><b>Nếu Zalo chưa tự nhảy Chrome:</b> Bấm <span class="badge bg-dark">•••</span> góc trên phải Zalo → chọn <b>"Mở bằng trình duyệt / Chrome"</b> → bấm <b>📲 Tải App ngay</b>!</div>
          </div>
          <button type="button" class="btn btn-outline-secondary btn-sm w-100 fw-bold" onclick="window.copyLinkWebDeMoTrinhDuyet && window.copyLinkWebDeMoTrinhDuyet()">
            <i class="bi bi-clipboard me-1"></i>Copy link web (${esc(originUrl)})
          </button>`;
      }
    } else if (env.isIOS) {
      html = `
        <a href="${esc(appInfo.iosMobileConfigUrl || '/download/dieu-phoi-kv2.mobileconfig')}" class="btn btn-success w-100 fw-bold py-2 mb-2 shadow-sm text-decoration-none" style="border-radius:11px;">
          <i class="bi bi-download me-1"></i>🍎 Tải thẳng App iPhone về máy (1 chạm)
        </a>
        <div class="bg-light border rounded-3 p-2 px-3 small mb-2" style="line-height:1.55;">
          <div class="fw-bold text-primary mb-1">Sau khi bấm nút xanh trên (10 giây):</div>
          <div>1. Chọn <b>Cho phép (Allow)</b> để tải hồ sơ App KV2.</div>
          <div>2. Mở <b>Cài đặt iPhone → Đã tải về hồ sơ → Cài đặt</b> (là có ngay icon App ngoài màn hình chính!).</div>
          <div class="mt-1 pt-1 border-top text-muted"><b>Hoặc cách Safari:</b> Bấm nút Chia sẻ <span class="badge bg-primary">↑</span> → <b>Thêm vào Màn hình chính</b>.</div>
        </div>`;
    } else {
      html = `
        ${appInfo.hasAndroidApk ? `
          <a href="${esc(appInfo.androidApkUrl)}" class="btn btn-success w-100 fw-bold py-2 mb-2 shadow-sm text-decoration-none" style="border-radius:11px;">
            <i class="bi bi-android2 me-1"></i>📲 Tải thẳng file App Android (.APK) về máy
          </a>` : ''}
        <button type="button" class="btn ${appInfo.hasAndroidApk ? 'btn-primary' : 'btn-success'} w-100 fw-bold py-2 mb-2 shadow-sm" style="border-radius:11px;" onclick="window.caiDatAppLenDienThoai && window.caiDatAppLenDienThoai(false)">
          <i class="bi bi-download me-1"></i>${hasNativePrompt ? '📲 Cài đặt App Điều Phối KV2 ngay (1 chạm!)' : '📲 Tải &amp; Cài App Điều Phối KV2 ngay'}
        </button>
        <div class="bg-light border rounded-3 p-2 px-3 small mb-2" style="line-height:1.55;">
          <div class="fw-bold text-primary mb-1">🤖 Nếu điện thoại Xiaomi / Oppo / Vivo chưa bật hộp cài:</div>
          <div>1. Bấm dấu <span class="badge bg-dark">⋮</span> góc trên phải Chrome → <b>"Cài đặt ứng dụng"</b> hoặc <b>"Thêm vào màn hình chính"</b>.</div>
          <div>2. Hoặc bấm <a href="#" class="fw-bold" onclick="event.preventDefault(); window.moLinkBangChromeTuZalo && window.moLinkBangChromeTuZalo();">mở lại bằng Google Chrome chuẩn</a>.</div>
        </div>`;
    }

    html += `
      <div class="text-center mt-2 pt-2 border-top">
        <button type="button" class="btn btn-link btn-sm text-muted text-decoration-none p-0" style="font-size:10.5px;" onclick="window.tamBoQuaKhoaAppMayLoi && window.tamBoQuaKhoaAppMayLoi()">
          Điện thoại bị lỗi trình duyệt không cài được? Vào tạm bản Web →
        </button>
      </div>`;

    if (bodyEl) bodyEl.innerHTML = html;
    modalEl.style.display = 'flex';
    return true;
  };

  window.tamBoQuaKhoaAppMayLoi = function () {
    try { sessionStorage.setItem('KV2_ALLOW_WEB_FALLBACK_SESSION', '1'); } catch (e) {}
    const gate = document.getElementById('modalBatBuocCaiAppRider');
    if (gate) gate.style.display = 'none';
    toast('⚠️ Bạn đang dùng tạm bản Web — vui lòng nhờ FTE hỗ trợ cài icon App khi rảnh để nhận thông báo nhé!', 'warning', 4500);
    const u = getCurUser();
    if (u && typeof window.kiemTraBatBuocHoSoRider === 'function') {
      const blocked = window.kiemTraBatBuocHoSoRider(u);
      if (!blocked && typeof window.khoiChayTapSuRider === 'function') window.khoiChayTapSuRider(false);
    }
  };

  // Nạp sẵn thông tin file cài đặt trực tiếp (APK / iOS mobileconfig)
  fetch('/download/app-info', { cache: 'no-store' })
    .then(r => r.json())
    .then(d => { if (d && d.success) window._kv2AppDownloadInfo = d; })
    .catch(() => {});

  window.addEventListener('beforeinstallprompt', () => {
    const gate = document.getElementById('modalBatBuocCaiAppRider');
    if (gate && gate.style.display === 'flex') {
      window.kiemTraBatBuocCaiAppRider(getCurUser(), !document.getElementById('btnCloseInstallGateDemo')?.classList.contains('d-none'));
    }
  });

  // =========================================================================
  // 2. RIDER: HƯỚNG DẪN CHI TIẾT 2 PHA (10 BƯỚC) — NHẤN VÔ MỞ HẲN GIAO DIỆN THẬT
  //    + GIẢI THÍCH TỪNG CHI TIẾT BÊN TRONG + NÚT QUAY LẠI / BỎ QUA BƯỚC / BỎ QUA HẾT
  // =========================================================================
  const RIDER_PRACTICE_STEPS = [
    {
      id: 'don_ton',
      phase: 'Trang chủ (1/3)',
      selector: '#boxDonTonTuyenRider',
      ensureTab: 'profile',
      title: 'Bước 1/10 — Ô "📦 Đơn tồn tuyến" & Cảnh báo HV',
      tapPrompt: 'Chạm vào ô <b>📦 Đơn tồn tuyến</b> đang phát sáng viền vàng để <b>mở xem thẳng giao diện danh sách đơn chưa quét</b> bên trong!',
      openedTitle: '📦 GIAO DIỆN KHI MỞ: ĐƠN TỒN TUYẾN',
      openedDetails: [
        { icon: '🟢', label: 'Đèn xanh nhấp nháy', text: 'Khi tuyến còn <b>dưới 3 đơn</b>, ô tự nhấp nháy xanh báo sắp xong tuyến.' },
        { icon: '🔥', label: 'Badge đỏ HV (Giá trị cao)', text: 'Luôn hiện trên đầu để bạn <b>ưu tiên quét gấp trước mốc COT</b>.' },
        { icon: '📋', label: 'Danh sách mã đơn + Phường/Zone', text: 'Hiển thị rõ từng mã đơn chưa quét, tách rõ <b>MP / WH</b> (khóa copy mã để bảo mật đơn).' }
      ],
      onOpen: () => {
        if (typeof window.moModalDonTonCuaRider === 'function') window.moModalDonTonCuaRider();
      },
      onClosePreview: () => {
        const m = document.getElementById('modalDonTonCuaRider') || document.getElementById('modalDonTonRider');
        if (m) bootstrap.Modal.getInstance(m)?.hide();
      }
    },
    {
      id: 'nhom_hom_nay',
      phase: 'Trang chủ (2/3)',
      selector: '#boxNhomCuaToiRider',
      fallbackSelector: '#boxTuyenBackupHomNayRider',
      ensureTab: 'profile',
      title: 'Bước 2/10 — Ô "👥 Nhóm hôm nay" & Hub Trả Hàng',
      tapPrompt: 'Chạm vào ô <b>👥 Nhóm hôm nay</b> (hoặc ô Backup) để <b>mở xem giao diện quân số nhóm, Backup &amp; Hub trả hàng</b>!',
      openedTitle: '👥 GIAO DIỆN KHI MỞ: NHÓM HÔM NAY & HUB TRẢ',
      openedDetails: [
        { icon: '👷', label: 'Quân số Đi làm / OFF', text: 'Biết ngay hôm nay trong nhóm ai đang đi làm, ai đang OFF.' },
        { icon: '🛡️', label: 'Backup thế tuyến', text: 'Xem rõ Backup nào đang gánh tuyến nào (nếu bạn là Backup sẽ có riêng thẻ xanh <b>Tuyến Backup hôm nay</b>).' },
        { icon: '📍', label: 'Hub trả hàng + Google Maps', text: 'Chạm trực tiếp vào địa chỉ Hub trả để <b>tự động mở Google Maps chỉ đường 1 chạm</b>.' }
      ],
      onOpen: () => {
        if (typeof window.moModalNhomCuaToiRider === 'function') window.moModalNhomCuaToiRider();
      },
      onClosePreview: () => {
        const m = document.getElementById('modalNhomCuaToiRider');
        if (m) bootstrap.Modal.getInstance(m)?.hide();
      }
    },
    {
      id: 'mo_lich_off',
      phase: 'Trang chủ (3/3)',
      selector: '#cardTrungTamOffRider',
      fallbackSelector: '#bnav-riderOffCenter',
      ensureTab: 'profile',
      title: 'Bước 3/10 — Mở Trang "📅 Trung Tâm Lịch OFF"',
      tapPrompt: 'Chạm vào thẻ <b>📅 Lịch OFF</b> để <b>mở giao diện Trung tâm Lịch OFF</b> (gồm lịch tháng + 5 mục thao tác chi tiết bên trong)!',
      openedTitle: '📅 GIAO DIỆN KHI MỞ: TRUNG TÂM LỊCH OFF',
      openedDetails: [
        { icon: '🏷️', label: 'Trạng thái cổng góc trên phải', text: 'Nhìn nhanh biết cổng tuần sau đang <b>🟢 Mở T5–T7</b>, <b>⚠️ Chốt CN</b> hay <b>🔒 Đang khóa</b>.' },
        { icon: '🗓️', label: '2 thẻ Tháng trước / Tháng này', text: 'Thống kê tổng số ngày đã OFF từng tháng — chạm vào để xổ chi tiết ngày &amp; lý do.' },
        { icon: '🗂️', label: '5 Tab thao tác bên dưới', text: 'Gồm: <b>Tuần sau • Nhóm • Phép/Gấp • Đổi/Hủy • Đơn</b> — các bước kế tiếp sẽ mở cho bạn xem từng mục!' }
      ],
      onOpen: () => {
        if (typeof window.moTrungTamOffRider === 'function') window.moTrungTamOffRider('week');
      }
    },
    {
      id: 'off_lich_thang',
      phase: 'Lịch OFF (1/6)',
      selector: '#hubCardCurrMonth',
      ensureTab: 'riderOffCenter',
      title: 'Bước 4/10 — Xem Chi Tiết Ngày OFF Trong Tháng',
      tapPrompt: 'Chạm vào thẻ <b>📅 Tháng này</b> đang sáng viền vàng để xem <b>giao diện xổ chi tiết từng ngày OFF &amp; lý do</b>!',
      openedTitle: '🗓️ GIAO DIỆN KHI MỞ: CHI TIẾT NGÀY OFF THÁNG NÀY',
      openedDetails: [
        { icon: '📌', label: 'Liệt kê từng ngày đã OFF', text: 'Hiện rõ Thứ, Ngày/Tháng, ký hiệu OFF trên Sheet (<b>OFF / OFF Phép / Pick / Deli</b>) và lý do nghỉ.' },
        { icon: '🔁', label: 'Đối soát 2 tháng dễ dàng', text: 'Bạn có thể chạm qua lại giữa thẻ <b>Tháng trước</b> và <b>Tháng này</b> để kiểm tra bất cứ lúc nào.' }
      ],
      onOpen: () => {
        const box = document.getElementById('hubMonthDetailBox');
        if (box && !box.classList.contains('d-none')) return;
        if (typeof window.xemChiTietThangTrongHub === 'function') window.xemChiTietThangTrongHub('CURR');
      }
    },
    {
      id: 'off_tuan_sau',
      phase: 'Lịch OFF (2/6)',
      selector: '#hubTabBtn_week',
      ensureTab: 'riderOffCenter',
      title: 'Bước 5/10 — Tab "📅 Tuần sau" (Đăng Ký T5 → T7)',
      tapPrompt: 'Chạm vào tab <b>📅 Tuần sau</b> để xem <b>giao diện chọn ngày OFF tuần sau &amp; nút Làm FULL tuần</b>!',
      openedTitle: '📅 GIAO DIỆN KHI MỞ: TAB ĐĂNG KÝ TUẦN SAU',
      openedDetails: [
        { icon: '⏰', label: 'Khung giờ mở cổng', text: 'Mở từ <b>Thứ 5 đến 23:59 Thứ 7</b> hằng tuần (ngoài khung giờ cổng sẽ tự khóa).' },
        { icon: '🚦', label: 'Màu sắc ô chọn ngày (T2 → CN)', text: '<b>Ô trắng/xanh</b> = ngày trống ưu tiên chọn; <b>Ô cam/đỏ</b> = đã có đồng đội cùng phường/nhóm ĐK trước (vẫn gửi được nhưng nhớ ghi rõ lý do + ảnh bằng chứng nếu có).' },
        { icon: '💚', label: 'Chuẩn 1 ngày OFF hoặc Làm FULL', text: 'Chọn 1 ngày muốn nghỉ rồi bấm gửi, hoặc bấm <b>💚 Đăng ký làm FULL tuần</b> để hệ thống ghi log không bị nhắc nhầm!' }
      ],
      onOpen: () => {
        if (typeof window.chuyenTabTrungTamOff === 'function') window.chuyenTabTrungTamOff('week');
      }
    },
    {
      id: 'off_lich_nhom',
      phase: 'Lịch OFF (3/6)',
      selector: '#hubTabBtn_group',
      ensureTab: 'riderOffCenter',
      title: 'Bước 6/10 — Tab "👥 Nhóm" (Tổng Quan Lịch OFF Nhóm)',
      tapPrompt: 'Chạm vào tab <b>👥 Nhóm</b> để xem <b>giao diện bảng lịch OFF Tuần này &amp; Tuần sau của cả nhóm</b>!',
      openedTitle: '👥 GIAO DIỆN KHI MỞ: TỔNG QUAN LỊCH OFF NHÓM',
      openedDetails: [
        { icon: '📆', label: 'Đổi nhanh Tuần này / Tuần sau', text: 'Bấm 2 nút trên cùng để xem lịch tuần đang chạy hoặc lịch tuần tới.' },
        { icon: '👆', label: '7 ô đếm số người OFF (T2 → CN)', text: '<b>Chạm vào 1 thứ bất kỳ</b> để lọc ngay danh sách đúng những đồng đội OFF ngày đó.' },
        { icon: '🎨', label: 'Đọc nhanh trạng thái đồng đội', text: '<b>Đỏ (OFF)</b> = đã duyệt, <b>Vàng (Chờ)</b> = đang chờ duyệt, <b>Xanh lá (FULL)</b> = đi làm cả tuần — giúp bạn chọn ngày né trùng đồng đội cùng phường!' }
      ],
      onOpen: () => {
        if (typeof window.chuyenTabTrungTamOff === 'function') window.chuyenTabTrungTamOff('group');
      }
    },
    {
      id: 'off_phep_gap',
      phase: 'Lịch OFF (4/6)',
      selector: '#hubTabBtn_special',
      ensureTab: 'riderOffCenter',
      title: 'Bước 7/10 — Tab "📋 Phép/Gấp" (OFF Phép & Đột Xuất)',
      tapPrompt: 'Chạm vào tab <b>📋 Phép/Gấp</b> để xem <b>giao diện gửi OFF Phép năm &amp; chọn ngày OFF Đột xuất</b>!',
      openedTitle: '📋 GIAO DIỆN KHI MỞ: TAB OFF PHÉP & ĐỘT XUẤT',
      openedDetails: [
        { icon: '🏖️', label: 'OFF PHÉP (Phép năm)', text: 'Chọn mục này khi bạn <b>đã tạo đơn nghỉ trên App Rider</b> — gửi được <b>mọi lúc không cần đợi T5–T7</b> (nhớ đính kèm ảnh chụp App Rider).' },
        { icon: '⚡', label: 'OFF Đột xuất (chọn ô theo ngày)', text: 'Chọn phạm vi (<b>Cả ngày / Pick / Deli</b>) → chạm trực tiếp các ô trong tuần; nếu chọn ngày <b>sau tuần hiện tại</b> bấm ô <b>••• Chọn sau</b> để mở bảng lịch Tháng/Tuần.' },
        { icon: '🛡️', label: 'Chống gửi trùng đơn', text: 'Nếu ngày chọn đã từng gửi đơn trước đó, hệ thống tự hiện cảnh báo xác nhận tránh gửi chồng.' }
      ],
      onOpen: () => {
        if (typeof window.chuyenTabTrungTamOff === 'function') window.chuyenTabTrungTamOff('special');
      }
    },
    {
      id: 'off_doi_huy',
      phase: 'Lịch OFF (5/6)',
      selector: '#hubTabBtn_swap',
      ensureTab: 'riderOffCenter',
      title: 'Bước 8/10 — Tab "⇄ Đổi/Hủy" (Đổi Ngày / Đổi 2 Bên / Hủy)',
      tapPrompt: 'Chạm vào tab <b>⇄ Đổi/Hủy</b> để xem <b>giao diện đổi ngày OFF 1 chiều, đổi chéo 2 bên &amp; hủy OFF</b>!',
      openedTitle: '⇄ GIAO DIỆN KHI MỞ: TAB ĐỔI / HỦY NGÀY OFF',
      openedDetails: [
        { icon: '⇄', label: 'Đổi ngày OFF (1 chiều)', text: 'Xin dời ngày OFF đã duyệt sang ngày khác trong tuần khi có việc đột xuất.' },
        { icon: '🤝', label: 'Đổi OFF 2 bên với đồng đội', text: 'Chọn đồng đội cùng phường/nhóm muốn đổi chéo — khi đồng đội bấm <b>Xác nhận</b>, FTE duyệt 1 chạm là tự cập nhật Sheet cho cả 2!' },
        { icon: '↩️', label: 'Hủy OFF đi làm bù', text: 'Hủy ngày OFF đã đăng ký nếu bạn đi làm bình thường trở lại.' }
      ],
      onOpen: () => {
        if (typeof window.chuyenTabTrungTamOff === 'function') window.chuyenTabTrungTamOff('swap');
      }
    },
    {
      id: 'off_don_cua_toi',
      phase: 'Lịch OFF (6/6)',
      selector: '#hubTabBtn_history',
      ensureTab: 'riderOffCenter',
      title: 'Bước 9/10 — Tab "📜 Đơn" (Theo Dõi Kết Quả Duyệt)',
      tapPrompt: 'Chạm vào tab <b>📜 Đơn</b> để xem <b>giao diện danh sách đơn đã gửi, lý do từ chối &amp; nút bổ sung</b>!',
      openedTitle: '📜 GIAO DIỆN KHI MỞ: TAB ĐƠN CỦA TÔI',
      openedDetails: [
        { icon: '📊', label: '4 trạng thái rõ ràng', text: '<b>⏳ Chờ duyệt</b> • <b>✅ Đã duyệt</b> (đã điền Sheet) • <b>❌ Từ chối</b> (hiện rõ đúng 1 lý do) • <b>📎 Cần bổ sung</b>.' },
        { icon: '📎', label: 'Bổ sung bằng chứng tại chỗ', text: 'Khi FTE yêu cầu thêm ảnh/lý do, bấm nút <b>Bổ sung</b> ngay trên đơn đó — không cần tạo đơn mới.' }
      ],
      onOpen: () => {
        if (typeof window.chuyenTabTrungTamOff === 'function') window.chuyenTabTrungTamOff('history');
      }
    },
    {
      id: 'thong_tin_hub',
      phase: 'Tra cứu nhanh',
      selector: '#bnav-thongTinRider',
      fallbackSelector: '#section-profile',
      ensureTab: null,
      title: 'Bước 10/10 — Menu "ℹ️ Thông tin" (Hub To Hub & Quy Định)',
      tapPrompt: 'Chạm vào nút <b>ℹ️ Thông tin</b> để xem <b>giao diện tra cứu Hub To Hub (chỉ đường Google Maps) &amp; Quy định giờ giấc</b>!',
      openedTitle: 'ℹ️ GIAO DIỆN KHI MỞ: TRA HUB TO HUB & QUY ĐỊNH KV2',
      openedDetails: [
        { icon: '🗺️', label: '1. Tra Hub To Hub siêu nhanh', text: 'Bấm <b>🎯 Tuyến của tôi</b> hoặc gõ Mã Zone (VD: <code>AK.04</code>), Phường cũ/mới không dấu → xem tên Hub trả + chạm địa chỉ <b>mở Google Maps</b> ngay.' },
        { icon: '⏰', label: '2. Quy định & Giờ giấc COT1 / COT2', text: 'Xem chuẩn giờ chia hàng, giờ quét, giờ điểm danh và các lưu ý vận hành KV2 (cập nhật trực tiếp từ Sheet).' }
      ],
      onOpen: () => {
        if (typeof window.chuyenTab === 'function') window.chuyenTab('thongTinRider');
      }
    }
  ];

  let _practiceActive = false;
  let _practiceStepIdx = 0;
  let _practicePhase = 'spotlight'; // 'spotlight' | 'inspect'
  let _practiceCollapsed = false;
  let _practiceAskSkipAll = false;
  let _practiceForceMode = false;
  let _practiceStepToken = 0;
  let _practiceLastCardKey = '';
  let _practiceLastRect = null;
  let _practiceDockPos = 'bottom'; // 'top' | 'bottom' | 'center'
  let _practiceRafId = 0;
  let _practiceListenersBound = false;

  function ensureSpotlightDOM() {
    if (document.getElementById('kv2SpotOverlay')) return;
    const style = document.createElement('style');
    style.textContent = `
      @keyframes kv2SpotBorderBreath {
        0%, 100% { opacity: 0.72; }
        50% { opacity: 1; }
      }
      @keyframes kv2CardPopIn {
        from { opacity: 0; transform: translate3d(-50%, 8px, 0); }
        to { opacity: 1; transform: translate3d(-50%, 0, 0); }
      }
      @keyframes kv2DrawerSlideUp {
        from { opacity: 0; transform: translate3d(0, 14px, 0); }
        to { opacity: 1; transform: translate3d(0, 0, 0); }
      }
      #kv2SpotOverlay {
        display: none; position: fixed; inset: 0; z-index: 9999950;
        background: transparent; transition: background 0.22s ease;
      }
      #kv2SpotOverlay.is-backdrop {
        background: rgba(15,23,42,0.66);
      }
      #kv2SpotRing {
        position: fixed; top: 0; left: 0; z-index: 9999955;
        border-radius: 14px; pointer-events: none;
        box-shadow: 0 0 0 9999px rgba(15,23,42,0.66);
        transition: transform 0.24s cubic-bezier(0.22,1,0.36,1), width 0.24s cubic-bezier(0.22,1,0.36,1), height 0.24s cubic-bezier(0.22,1,0.36,1);
        will-change: transform, width, height;
      }
      #kv2SpotRing::after {
        content: ''; position: absolute; inset: -3px; border-radius: 16px;
        border: 3px solid #facc15;
        box-shadow: 0 0 14px rgba(250,204,21,0.65);
        animation: kv2SpotBorderBreath 2.2s ease-in-out infinite;
        will-change: opacity;
        pointer-events: none;
      }
      #kv2SpotHitbox {
        position: fixed; top: 0; left: 0; z-index: 9999960;
        border-radius: 14px; cursor: pointer;
        background: rgba(250,204,21,0.06);
        will-change: transform, width, height;
      }
      #kv2SpotCard {
        position: fixed; z-index: 9999968; left: 50%;
        transform: translate3d(-50%, 0, 0);
        width: calc(100vw - 20px); max-width: 455px;
        background: #ffffff; border: 2px solid #f59e0b; border-radius: 16px;
        box-shadow: 0 16px 38px rgba(15,23,42,0.42); padding: 12px 14px;
        will-change: transform, opacity;
      }
      #kv2SpotCard.kv2-enter {
        animation: kv2CardPopIn 0.2s cubic-bezier(0.22,1,0.36,1) both;
      }
      #kv2SpotInspectBar {
        display: none; position: fixed; z-index: 9999975;
        left: 10px; right: 10px; bottom: 10px; max-width: 520px; margin: 0 auto;
        background: #ffffff; border: 2px solid #2563eb; border-radius: 18px;
        box-shadow: 0 14px 40px rgba(15,23,42,0.42); overflow: hidden;
        will-change: transform, opacity;
      }
      #kv2SpotInspectBar.kv2-enter {
        animation: kv2DrawerSlideUp 0.22s cubic-bezier(0.22,1,0.36,1) both;
      }
      @media (min-width: 768px) {
        #kv2SpotInspectBar { left: auto; right: 18px; bottom: 18px; width: 460px; margin: 0; }
      }
      #kv2SpotInspectBody {
        max-height: 36vh; overflow-y: auto;
      }
      .kv2-ins-item {
        display: flex; align-items: flex-start; gap: 8px;
        background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;
        padding: 7px 9px; font-size: 11.8px; line-height: 1.42;
      }
      html.kv2-dark-mode #kv2SpotCard,
      html.kv2-dark-mode #kv2SpotInspectBar {
        background: #111827 !important;
        color: #f1f5f9 !important;
      }
      html.kv2-dark-mode .kv2-ins-item {
        background: #1e293b !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
      }
    `;
    document.head.appendChild(style);

    const div = document.createElement('div');
    div.innerHTML = `
      <div>
        <div id="kv2SpotOverlay" onclick="window.nhacChamDungOThuThachRider()">
          <div id="kv2SpotRing"></div>
          <div id="kv2SpotHitbox" onclick="event.stopPropagation(); window.moGiaoDienBuocTapSuRider();"></div>
          <div id="kv2SpotCard" onclick="event.stopPropagation();"></div>
        </div>
        <div id="kv2SpotInspectBar"></div>
      </div>`;
    document.body.appendChild(div.firstElementChild);
  }

  function onSpotViewportChange() {
    if (!_practiceActive || _practicePhase !== 'spotlight') return;
    if (_practiceRafId) return;
    _practiceRafId = requestAnimationFrame(() => {
      _practiceRafId = 0;
      syncSpotlightGeometry(false);
    });
  }

  function bindSpotlightViewportListeners(enable) {
    if (enable && !_practiceListenersBound) {
      window.addEventListener('scroll', onSpotViewportChange, { passive: true, capture: true });
      window.addEventListener('resize', onSpotViewportChange, { passive: true });
      _practiceListenersBound = true;
    } else if (!enable && _practiceListenersBound) {
      window.removeEventListener('scroll', onSpotViewportChange, { capture: true });
      window.removeEventListener('resize', onSpotViewportChange);
      if (_practiceRafId) { cancelAnimationFrame(_practiceRafId); _practiceRafId = 0; }
      _practiceListenersBound = false;
    }
  }

  function closeCurrentStepOpenedModal() {
    const step = RIDER_PRACTICE_STEPS[_practiceStepIdx];
    try { if (step && typeof step.onClosePreview === 'function') step.onClosePreview(); } catch (e) {}
    ['modalDonTonCuaRider', 'modalDonTonRider', 'modalNhomCuaToiRider'].forEach(id => {
      const m = document.getElementById(id);
      if (m && m.classList.contains('show')) {
        try { bootstrap.Modal.getInstance(m)?.hide(); } catch (e) {}
      }
    });
  }

  window.nhacChamDungOThuThachRider = function () {
    toast('👆 Chạm vào ô viền vàng để mở xem giao diện thật, hoặc bấm "Bỏ qua bước" trên thẻ hướng dẫn!', 'warning', 2800);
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

  function renderSkipAllConfirmHtml() {
    return `
      <div class="mt-2 p-2 rounded-3 bg-warning-subtle border border-warning small">
        <div class="fw-bold text-dark mb-1" style="font-size:11.5px;">🚀 Bạn đã nắm rõ App và muốn bỏ qua các bước hướng dẫn còn lại?</div>
        <div class="d-flex justify-content-end gap-1">
          <button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.huyXacNhanBoQuaHetTapSu()">Xem tiếp</button>
          <button type="button" class="btn btn-xs btn-danger fw-bold py-1 px-2" style="font-size:11px;" onclick="window.ketThucTapSuRider(true)">Xác nhận bỏ qua hết</button>
        </div>
      </div>`;
  }

  function renderSpotlightCardContent(animate = false) {
    if (!_practiceActive || _practicePhase !== 'spotlight') return;
    const step = RIDER_PRACTICE_STEPS[_practiceStepIdx];
    const card = document.getElementById('kv2SpotCard');
    if (!card || !step) return;

    const cardKey = `${_practiceStepIdx}|${_practiceAskSkipAll ? 1 : 0}`;
    if (_practiceLastCardKey === cardKey) return;
    _practiceLastCardKey = cardKey;

    const pct = Math.round(((_practiceStepIdx + 1) / RIDER_PRACTICE_STEPS.length) * 100);
    card.innerHTML = `
      <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
        <span class="badge bg-warning text-dark fw-bold" style="font-size:10px;">🎯 HƯỚNG DẪN CHI TIẾT • ${esc(step.phase)}</span>
        <div class="d-flex align-items-center gap-2">
          <span class="badge bg-primary font-monospace" style="font-size:10.5px;">${_practiceStepIdx + 1} / ${RIDER_PRACTICE_STEPS.length}</span>
          <button type="button" class="btn btn-link btn-sm text-muted text-decoration-none p-0 fw-semibold" style="font-size:10.5px;" onclick="window.xacNhanBoQuaHetTapSuRider()">Bỏ qua hết</button>
        </div>
      </div>
      <div class="progress mb-2" style="height:5px; border-radius:99px;">
        <div class="progress-bar bg-success" style="width:${pct}%; transition:width 0.25s ease;"></div>
      </div>
      <div class="fw-bold text-primary mb-1" style="font-size:13px;">${step.title}</div>
      <div class="text-dark small mb-2" style="font-size:12px; line-height:1.45;">${step.tapPrompt}</div>
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-1 pt-2 border-top">
        <div class="d-flex gap-1">
          ${_practiceStepIdx > 0
            ? '<button type="button" class="btn btn-xs btn-outline-secondary fw-bold py-1 px-2" style="font-size:11px;" onclick="window.quayLaiBuocTapSuRider()">← Trước</button>'
            : ''}
          <button type="button" class="btn btn-xs btn-outline-secondary fw-bold py-1 px-2" style="font-size:11px;" onclick="window.boQuaBuocTapSuRider()">⏭️ Bỏ qua bước</button>
        </div>
        <button type="button" class="btn btn-sm btn-primary fw-bold py-1 px-3 shadow-sm" style="font-size:11.5px;" onclick="window.moGiaoDienBuocTapSuRider()">
          <i class="bi bi-eye-fill me-1"></i>Mở xem giao diện →
        </button>
      </div>
      ${_practiceAskSkipAll ? renderSkipAllConfirmHtml() : ''}`;

    if (animate) {
      card.classList.remove('kv2-enter');
      void card.offsetWidth;
      card.classList.add('kv2-enter');
    }
  }

  function syncSpotlightGeometry(allowDockChoose = false) {
    if (!_practiceActive || _practicePhase !== 'spotlight') return;
    const step = RIDER_PRACTICE_STEPS[_practiceStepIdx];
    const overlay = document.getElementById('kv2SpotOverlay');
    const inspectBar = document.getElementById('kv2SpotInspectBar');
    const ring = document.getElementById('kv2SpotRing');
    const hit = document.getElementById('kv2SpotHitbox');
    const card = document.getElementById('kv2SpotCard');
    if (!overlay || !ring || !hit || !card || !step) return;

    if (inspectBar) inspectBar.style.display = 'none';
    overlay.style.display = 'block';

    const targetEl = findVisibleStepEl(step);
    if (targetEl) {
      overlay.classList.remove('is-backdrop');
      const r = targetEl.getBoundingClientRect();
      const pad = 4;
      const top = Math.round(Math.max(4, r.top - pad));
      const left = Math.round(Math.max(4, r.left - pad));
      const width = Math.round(Math.min(window.innerWidth - left - 4, r.width + pad * 2));
      const height = Math.round(r.height + pad * 2);

      const changed = !_practiceLastRect
        || Math.abs(_practiceLastRect.top - top) > 1
        || Math.abs(_practiceLastRect.left - left) > 1
        || Math.abs(_practiceLastRect.width - width) > 1
        || Math.abs(_practiceLastRect.height - height) > 1;

      if (changed) {
        _practiceLastRect = { top, left, width, height };
        const tf = `translate3d(${left}px, ${top}px, 0)`;
        ring.style.display = 'block';
        ring.style.transform = tf;
        ring.style.width = width + 'px';
        ring.style.height = height + 'px';

        hit.style.display = 'block';
        hit.style.transform = tf;
        hit.style.width = width + 'px';
        hit.style.height = height + 'px';
      }

      const midY = top + height / 2;
      if (allowDockChoose || _practiceDockPos === 'center') {
        _practiceDockPos = midY > window.innerHeight * 0.5 ? 'top' : 'bottom';
      } else if (_practiceDockPos === 'bottom' && top + height > window.innerHeight - 190) {
        _practiceDockPos = 'top';
      } else if (_practiceDockPos === 'top' && top < 190) {
        _practiceDockPos = 'bottom';
      }

      if (_practiceDockPos === 'top') {
        card.style.top = '12px';
        card.style.bottom = 'auto';
        card.style.transform = 'translate3d(-50%, 0, 0)';
      } else {
        card.style.top = 'auto';
        card.style.bottom = '14px';
        card.style.transform = 'translate3d(-50%, 0, 0)';
      }
    } else {
      overlay.classList.add('is-backdrop');
      _practiceLastRect = null;
      _practiceDockPos = 'center';
      ring.style.display = 'none';
      hit.style.display = 'none';
      card.style.top = '50%';
      card.style.bottom = 'auto';
      card.style.transform = 'translate3d(-50%, -50%, 0)';
    }
  }

  window.hienKhungXemGiaoDienChiTietRider = function (animate = false) {
    if (!_practiceActive || _practicePhase !== 'inspect') return;
    const step = RIDER_PRACTICE_STEPS[_practiceStepIdx];
    const overlay = document.getElementById('kv2SpotOverlay');
    const bar = document.getElementById('kv2SpotInspectBar');
    if (!step || !bar) return;

    bindSpotlightViewportListeners(false);
    if (overlay) overlay.style.display = 'none';
    const isLast = _practiceStepIdx >= RIDER_PRACTICE_STEPS.length - 1;
    const pct = Math.round(((_practiceStepIdx + 1) / RIDER_PRACTICE_STEPS.length) * 100);

    bar.innerHTML = `
      <div class="px-3 py-2 text-white d-flex justify-content-between align-items-center gap-2" style="background:linear-gradient(135deg,#0f172a,#1d4ed8);">
        <div style="min-width:0;">
          <div class="fw-bold text-truncate" style="font-size:12.5px;">${step.openedTitle}</div>
          <div class="opacity-85" style="font-size:10px;">Bước ${_practiceStepIdx + 1}/${RIDER_PRACTICE_STEPS.length} • Cuộn xem trực tiếp giao diện phía trên!</div>
        </div>
        <button type="button" class="btn btn-xs btn-light text-primary fw-bold py-0 px-2 flex-shrink-0" style="font-size:10.5px;" onclick="window.toggleThuGonKhungInspectRider()">
          ${_practiceCollapsed ? 'Mở chi tiết ▴' : 'Thu gọn ▾'}
        </button>
      </div>
      <div class="progress" style="height:4px; border-radius:0;">
        <div class="progress-bar bg-warning" style="width:${pct}%;"></div>
      </div>
      ${_practiceCollapsed ? '' : `
        <div id="kv2SpotInspectBody" class="p-2 px-3 bg-white d-flex flex-column gap-1">
          ${(step.openedDetails || []).map(d => `
            <div class="kv2-ins-item">
              <span class="flex-shrink-0" style="font-size:14px; line-height:1.2;">${d.icon}</span>
              <div><b class="text-primary">${d.label}:</b> <span class="text-dark">${d.text}</span></div>
            </div>`).join('')}
          ${_practiceAskSkipAll ? renderSkipAllConfirmHtml() : ''}
        </div>`}
      <div class="px-3 py-2 bg-light border-top d-flex flex-wrap justify-content-between align-items-center gap-1">
        <div class="d-flex gap-1">
          ${_practiceStepIdx > 0
            ? '<button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.quayLaiBuocTapSuRider()">← Trước</button>'
            : ''}
          <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.xacNhanBoQuaHetTapSuRider()">🚀 Bỏ qua hết</button>
        </div>
        <div class="d-flex gap-1">
          ${!isLast
            ? '<button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.boQuaPhanTiepTapSuRider()" title="Bỏ qua bước kế tiếp và nhảy tới mục sau nữa">⏭️ Bỏ qua phần tiếp</button>'
            : ''}
          <button type="button" class="btn btn-sm ${isLast ? 'btn-success' : 'btn-primary'} fw-bold py-1 px-3 shadow-sm" style="font-size:11.5px;" onclick="window.tiepTucBuocTapSuRider()">
            ${isLast ? '✅ Hoàn tất & Dùng App!' : 'Tiếp tục bước sau →'}
          </button>
        </div>
      </div>`;
    bar.style.display = 'block';
    if (animate) {
      bar.classList.remove('kv2-enter');
      void bar.offsetWidth;
      bar.classList.add('kv2-enter');
    }
  };

  window.toggleThuGonKhungInspectRider = function () {
    _practiceCollapsed = !_practiceCollapsed;
    window.hienKhungXemGiaoDienChiTietRider(false);
  };

  window.xacNhanBoQuaHetTapSuRider = function () {
    if (_practiceForceMode) {
      window.ketThucTapSuRider(false);
      return;
    }
    _practiceAskSkipAll = true;
    _practiceCollapsed = false;
    if (_practicePhase === 'inspect') window.hienKhungXemGiaoDienChiTietRider(false);
    else renderSpotlightCardContent(false);
  };

  window.huyXacNhanBoQuaHetTapSu = function () {
    _practiceAskSkipAll = false;
    if (_practicePhase === 'inspect') window.hienKhungXemGiaoDienChiTietRider(false);
    else renderSpotlightCardContent(false);
  };

  window.moGiaoDienBuocTapSuRider = function () {
    if (!_practiceActive) return;
    const step = RIDER_PRACTICE_STEPS[_practiceStepIdx];
    if (!step) return;
    const myTok = ++_practiceStepToken;
    _practiceAskSkipAll = false;
    _practiceCollapsed = false;
    _practicePhase = 'inspect';
    bindSpotlightViewportListeners(false);
    try { if (typeof step.onOpen === 'function') step.onOpen(); } catch (e) {}
    setTimeout(() => {
      if (_practiceActive && _practiceStepToken === myTok && _practicePhase === 'inspect') {
        window.hienKhungXemGiaoDienChiTietRider(true);
      }
    }, 160);
  };

  window.xuLyChamBuocTapSuRider = window.moGiaoDienBuocTapSuRider;

  window.tiepTucBuocTapSuRider = function () {
    if (!_practiceActive) return;
    closeCurrentStepOpenedModal();
    _practiceAskSkipAll = false;
    _practiceStepIdx++;
    _practicePhase = 'spotlight';
    renderCurrentPracticeStep();
  };

  window.boQuaBuocTapSuRider = function () {
    if (!_practiceActive) return;
    closeCurrentStepOpenedModal();
    _practiceAskSkipAll = false;
    _practiceStepIdx++;
    _practicePhase = 'spotlight';
    renderCurrentPracticeStep();
  };

  window.boQuaPhanTiepTapSuRider = function () {
    if (!_practiceActive) return;
    closeCurrentStepOpenedModal();
    _practiceAskSkipAll = false;
    _practiceStepIdx = Math.min(RIDER_PRACTICE_STEPS.length, _practiceStepIdx + 2);
    _practicePhase = 'spotlight';
    renderCurrentPracticeStep();
  };

  window.quayLaiBuocTapSuRider = function () {
    if (!_practiceActive) return;
    closeCurrentStepOpenedModal();
    _practiceAskSkipAll = false;
    _practiceStepIdx = Math.max(0, _practiceStepIdx - 1);
    _practicePhase = 'spotlight';
    renderCurrentPracticeStep();
  };

  function renderCurrentPracticeStep() {
    if (!_practiceActive) return;
    const myTok = ++_practiceStepToken;
    _practiceLastCardKey = '';
    _practiceLastRect = null;

    if (_practiceStepIdx >= RIDER_PRACTICE_STEPS.length) {
      hienTheHoanThanhTapSuRider();
      return;
    }

    const step = RIDER_PRACTICE_STEPS[_practiceStepIdx];
    let switchedTab = false;
    if (step.ensureTab === 'profile') {
      const sec = document.getElementById('section-profile');
      if (sec && !sec.classList.contains('active') && typeof window.chuyenTab === 'function') {
        window.chuyenTab('profile');
        switchedTab = true;
      }
    } else if (step.ensureTab === 'riderOffCenter') {
      const sec = document.getElementById('section-riderOffCenter');
      if (sec && !sec.classList.contains('active') && typeof window.moTrungTamOffRider === 'function') {
        window.moTrungTamOffRider('week');
        switchedTab = true;
      }
    }

    const delayMs = switchedTab ? 180 : 50;
    setTimeout(() => {
      if (!_practiceActive || _practiceStepToken !== myTok || _practicePhase !== 'spotlight') return;
      const targetEl = findVisibleStepEl(step);
      if (targetEl) {
        const r = targetEl.getBoundingClientRect();
        const outOfView = r.top < 56 || r.bottom > window.innerHeight - 56;
        if (outOfView) {
          try { targetEl.scrollIntoView({ behavior: 'auto', block: 'center' }); } catch (e) {}
        }
      }
      requestAnimationFrame(() => {
        if (!_practiceActive || _practiceStepToken !== myTok || _practicePhase !== 'spotlight') return;
        renderSpotlightCardContent(true);
        syncSpotlightGeometry(true);
        bindSpotlightViewportListeners(true);
      });
    }, delayMs);
  }

  function hienTheHoanThanhTapSuRider() {
    closeCurrentStepOpenedModal();
    bindSpotlightViewportListeners(false);
    const overlay = document.getElementById('kv2SpotOverlay');
    const inspectBar = document.getElementById('kv2SpotInspectBar');
    const ring = document.getElementById('kv2SpotRing');
    const hit = document.getElementById('kv2SpotHitbox');
    const card = document.getElementById('kv2SpotCard');
    if (inspectBar) inspectBar.style.display = 'none';
    if (overlay) {
      overlay.style.display = 'block';
      overlay.classList.add('is-backdrop');
    }
    if (ring) ring.style.display = 'none';
    if (hit) hit.style.display = 'none';
    if (card) {
      card.style.top = '50%';
      card.style.bottom = 'auto';
      card.style.transform = 'translate3d(-50%, -50%, 0)';
      card.innerHTML = `
        <div class="text-center p-2">
          <div class="fs-1 mb-1">🎉</div>
          <div class="fw-bold text-success fs-6 mb-1">XUẤT SẮC! BẠN ĐÃ XEM XONG HƯỚNG DẪN APP KV2!</div>
          <div class="small text-dark mb-3" style="line-height:1.5;">
            Bạn đã nắm rõ giao diện thật của <b>Đơn tồn tuyến</b>, <b>Nhóm hôm nay</b>, đầy đủ <b>6 mục trong Lịch OFF</b> (Lịch tháng, Tuần sau, Lịch nhóm, Phép/Gấp, Đổi/Hủy, Đơn) và <b>Tra Hub To Hub</b>.<br>
            Từ lần sau hệ thống sẽ <b>không tự hiện lại nữa</b> (khi cần xem lại bấm nút <b>? Hướng dẫn</b>).
          </div>
          <button type="button" class="btn btn-success w-100 fw-bold py-2 shadow-sm" style="border-radius:11px;" onclick="window.ketThucTapSuRider(true)">
            <i class="bi bi-check-circle-fill me-1"></i>Bắt đầu sử dụng App KV2 ngay!
          </button>
        </div>`;
    }
  }

  window.ketThucTapSuRider = function (markDone = true) {
    ++_practiceStepToken;
    closeCurrentStepOpenedModal();
    bindSpotlightViewportListeners(false);
    _practiceActive = false;
    _practicePhase = 'spotlight';
    _practiceAskSkipAll = false;
    _practiceLastCardKey = '';
    _practiceLastRect = null;
    const overlay = document.getElementById('kv2SpotOverlay');
    const inspectBar = document.getElementById('kv2SpotInspectBar');
    if (overlay) {
      overlay.style.display = 'none';
      overlay.classList.remove('is-backdrop');
    }
    if (inspectBar) inspectBar.style.display = 'none';
    const u = getCurUser();
    if (markDone && u && u.id) {
      try {
        localStorage.setItem(`KV2_RIDER_PRACTICE_DONE_v2_${String(u.id).trim()}`, '1');
        localStorage.setItem('KV2_ONBOARDING_SEEN_RIDER_v1', '1');
      } catch (e) {}
      if (typeof window.chuyenTab === 'function') window.chuyenTab('profile');
      toast('✅ Đã hoàn tất hướng dẫn! (Cần xem lại bấm nút ? Hướng dẫn bất cứ lúc nào)', 'success', 3200);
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
    _practicePhase = 'spotlight';
    _practiceCollapsed = false;
    _practiceAskSkipAll = false;
    _practiceLastCardKey = '';
    _practiceLastRect = null;
    renderCurrentPracticeStep();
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
      title: '📅 LỊCH OFF, TỔNG QUAN NGÀY & BACKUP',
      summary: 'Hiển thị đồng thời cả Tổng Quan Ngày OFF (5 Quận / Ca COT), 3 cửa mở nhanh Backup Pick / Backup Deli / OFF Đột Xuất VÀ Ma Trận Lịch OFF (T2 → CN) — các công cụ Duyệt đơn & Xếp Backup nằm gọn bên menu trái!',
      steps: [
        '<b>Xem nhanh trong ngày &amp; cả tuần cùng 1 màn hình:</b> Phía trên là Tổng quan theo Quận/Ca &amp; 3 nút Backup; ngay bên dưới là Ma trận OFF cả 7 ngày T2 → CN.',
        '<b>Mở rộng tối đa Ma trận khi cần:</b> Bấm nút <b>▴ Gọn Tổng quan</b> ở thanh trên nếu muốn tạm thu gọn Khối Tổng quan để soi Ma trận full màn hình.',
        '<b>Thao tác Duyệt / Xếp BK / Preview:</b> Chọn thẳng mục cần làm trong nhóm <b>Lịch OFF &amp; Backup</b> bên trái mà không bị thanh nút dài choán chỗ.'
      ],
      tip: 'Cổng đăng ký tuần sau của Rider mở từ <b>Thứ 5 → 23:59 Thứ 7</b>. Bấm vào bất kỳ ô số màu đỏ nào trên Ma trận để xem danh sách tên Rider OFF ngày đó.'
    },
    lichOffOverview: {
      title: '📊 TAB RIÊNG: TỔNG QUAN NGÀY OFF & 3 THẺ BACKUP',
      summary: 'Xem tổng hợp quân số OFF trong ngày theo từng Quận (Q2, Q4, Q7, Q9, Bình Thạnh) & từng Ca COT, kèm 3 cửa mở nhanh Backup Pick, Backup Deli & OFF Đột Xuất.',
      steps: [
        '<b>Chọn ngày cần soi:</b> Đổi ngày ở dropdown góc phải của khung Tổng quan để xem ngay số người OFF từng Quận và từng Ca.',
        '<b>Bấm trực tiếp vào ô Quận / Ca:</b> Mở ngay danh sách chi tiết Rider OFF của Quận/Ca đó.',
        '<b>3 thẻ Backup &amp; OFF Đột xuất:</b> Chạm vào <b>BACKUP PICK</b>, <b>BACKUP DELI</b> hoặc <b>OFF ĐỘT XUẤT</b> để xử lý ghép tuyến tức thì.'
      ],
      tip: 'Bấm nút <b>← Về Ma Trận Lịch OFF</b> ở góc trên phải bất cứ lúc nào để quay lại bảng tổng tuần.'
    },
    hangHoa: {
      title: '📦 PENDING ATTEMPT — TỔNG QUAN, ĐƠN HV & CHI TIẾT PHƯỜNG',
      summary: 'Theo dõi tồn kho Pending Attempt gọn trong 1 điểm vào duy nhất — bấm thẳng "Xem tất cả →" ở khung Bàn giao HV hoặc nút "📍 Chi tiết Quận/Phường" để mở full màn hình khi cần!',
      steps: [
        '<b>Soi nhanh tồn kho theo 5 Quận:</b> Chạm vào từng thẻ Quận (Q2, Q4, Q7, Q9, Bình Thạnh) để xem ngay đơn tồn từng Phường.',
        '<b>Mở FULL Bàn Giao Đơn HV &amp; Chi tiết Phường:</b> Bấm <b>Xem tất cả →</b> ngay góc khung Bàn Giao HV hoặc nút <b>📍 Chi tiết Quận/Phường</b> trên thanh lọc — trang tự ẩn 7 thẻ KPI để xem trọn bảng full chiều cao!',
        '<b>Cập nhật trực tiếp SPX Live &amp; Tạo ảnh báo cáo:</b> Bấm <b>Cập nhật ngay (SPX Live)</b> để cào trực tiếp 61 Zone KV2 và <b>Tạo Ảnh Báo Cáo</b> đúng mốc 13h30 / 17h30.'
      ],
      tip: 'Khi đang ở màn hình Full Bàn giao HV hay Chi tiết Phường, bấm <b>← Về Tổng Quan</b> ở góc trái để quay lại trong 1 chạm!'
    },
    hhPendingHv: {
      title: '🛡️ TAB RIÊNG: BÀN GIAO TRẠNG THÁI ĐƠN HÀNG HV (FULL MÀN HÌNH)',
      summary: 'Trang chuyên biệt toàn màn hình chỉ tập trung vào bảng Bàn Giao Đơn Hàng HV (đã ẩn 7 thẻ KPI phía trên để nhìn được thật nhiều dòng!).',
      steps: [
        '<b>Lọc nhanh 1 chạm theo trạng thái IP:</b> Bấm vào các huy hiệu <b>⏳ IP Chưa bàn giao</b>, <b>✅ IP Đã bàn giao</b> hoặc <b>Giao thành công</b> trên đầu bảng.',
        '<b>Tìm nhanh &amp; Phóng to:</b> Gõ mã đơn, ID Rider hoặc Phường vào ô tìm kiếm ngay góc phải; bấm <b>Phóng to</b> khi cần đối soát toàn màn hình.'
      ],
      tip: 'Ưu tiên xử lý hết các đơn <b>⏳ IP Chưa bàn giao</b> trước giờ xuất kho mỗi ca COT!'
    },
    hhPendingWards: {
      title: '📍 TAB RIÊNG: CHI TIẾT TOÀN BỘ QUẬN / PHƯỜNG RỚT ĐƠN',
      summary: 'Xem danh sách đầy đủ toàn bộ Phường đang có đơn Pending kèm số lượng & tỷ trọng, mở rộng tối đa chiều cao bảng.',
      steps: [
        '<b>Lọc theo Quận hoặc tìm tên Phường:</b> Dùng thanh lọc phía trên bảng để thu hẹp đúng địa bàn FTE phụ trách.',
        '<b>Xem danh sách mã đơn:</b> Bấm vào dòng Phường bất kỳ để mở chi tiết từng mã đơn và tên Rider phụ trách tuyến.'
      ],
      tip: 'Dùng tab này khi cần kiểm tra điểm nóng rớt đơn theo từng Phường để điều phối Backup gánh tuyến.'
    },
    hhInboundDaily: {
      title: '📥 INBOUND — THỐNG KÊ THEO NGÀY & LŨY KẾ TUẦN',
      summary: 'Theo dõi sản lượng Inbound hôm nay, từng ngày trong tuần và chuyển nhanh sang Lũy kế Theo Tuần (T2 → CN) ngay trên thanh 2 nút đầu trang.',
      steps: [
        '<b>Chuyển nhanh 2 chế độ ngay đầu trang:</b> Bấm <b>📊 Theo Ngày &amp; Ca (Tuần Này)</b> hoặc <b>📅 Lũy Kế Theo Tuần (T2 → CN)</b> mà không cần rẽ nhiều mục trên menu.',
        '<b>Bấm trực tiếp vào từng ô số liệu Quận / COT:</b> Mở bảng phân rã chi tiết sản lượng theo từng Phường &amp; Ca.'
      ],
      tip: 'Dữ liệu tự động lấy từ sheet LƯU DAILY và dữ liệu Live hôm nay.'
    },
    hhInboundWeekly: {
      title: '📅 TAB RIÊNG: INBOUND — LŨY KẾ THEO TUẦN (THỨ 2 → CHỦ NHẬT)',
      summary: 'Trang toàn màn hình chuyên tổng hợp sản lượng Inbound lũy kế theo từng tuần để so sánh tăng trưởng và dự báo nhân sự.',
      steps: [
        '<b>So sánh từng Quận theo tuần:</b> Xem nhanh tỷ lệ COT 1 / COT 2 của từng Quận qua các tuần liên tiếp.',
        '<b>Nhấn vào ô Quận trong tuần bất kỳ:</b> Xem chi tiết lũy kế từng Phường trong tuần đó.'
      ],
      tip: 'Rất hữu ích khi cân đối số lượng Backup cần chuẩn bị cho các tuần có ngày Sale.'
    },
    diemDanhQr: {
      title: '📱 TAB RIÊNG: ĐIỂM DANH — CỔNG & MÃ QR (COT 1 & COT 2)',
      summary: 'Tách riêng 2 khung điều khiển Mã QR COT 1 & COT 2 rộng rãi (50/50), không còn bị bảng Lịch sử ép chật!',
      steps: [
        '<b>3 chế độ cổng QR độc lập từng ca:</b> <b>Khóa hẳn</b> (khóa cứng), <b>Theo giờ</b> (tự đóng/mở theo thanh kéo), <b>Mở tự do</b>.',
        '<b>Chỉnh giờ đóng/mở &amp; Lưu:</b> Kéo thanh trượt hoặc nhập số giờ/phút rồi bấm <b>Lưu Khung Giờ</b>.',
        '<b>Xem ai đã điểm danh:</b> Bấm <b>📋 Điểm Danh: Lịch Sử</b> ở menu trái (hoặc nút <b>Lịch Sử →</b> góc phải).'
      ],
      tip: 'Mặc định khi khởi động hệ thống, cả 2 mã QR luôn ở trạng thái Khóa hẳn để đảm bảo an toàn.'
    },
    diemDanhHistory: {
      title: '📋 TAB RIÊNG: LỊCH SỬ ĐIỂM DANH HÔM NAY (FULL CHIỀU RỘNG)',
      summary: 'Trang toàn màn hình chuyên kiểm tra danh sách Rider điểm danh Đúng giờ, Trễ giờ và Quét ngoài kho (GPS) — không cần kéo ngang!',
      steps: [
        '<b>Chạm 1 trong 3 thẻ thống kê lớn:</b> <b>ĐÚNG GIỜ</b>, <b>TRỄ GIỜ</b> hoặc <b>NGOÀI KHO</b> để lọc ngay bảng chi tiết phía dưới.',
        '<b>Kiểm tra khoảng cách GPS:</b> Ở mục <b>NGOÀI KHO</b> có hiển thị rõ Vĩ độ, Kinh độ &amp; số mét cách kho để đối chiếu.'
      ],
      tip: 'Bấm <b>Làm mới</b> để lấy dữ liệu quét điểm danh vừa phát sinh trong vài giây gần nhất.'
    },
    performance: {
      title: '📊 MỤC 4: PERFORMANCE LIVE (COT 1 & COT 2)',
      summary: 'Màn hình Performance Live nay đã được làm gọn hoàn toàn để hiển thị FULL 2 bảng CA SÁNG (COT 1) & CA CHIỀU (COT 2) — toàn bộ 5 mục cảnh báo nóng đã tách ra thành 5 tab riêng ở nhóm ⚠️ Cảnh Báo Quét Live bên menu trái!',
      steps: [
        '<b>Soi nhanh CA SÁNG &amp; CA CHIỀU:</b> Dùng 6 thẻ KPI trên cùng, ô tìm tên/ID, lọc Quận/Trạng thái và xem trực tiếp danh sách toàn bộ Rider mà không còn bị hộp cảnh báo che màn hình.',
        '<b>Nhảy nhanh sang 5 Tab Cảnh Báo riêng:</b> Mở nhóm <b>⚠️ Cảnh Báo Quét Live</b> trên thanh menu trái (hoặc bấm trực tiếp vào thẻ <i>On-Hold Nhiều</i>, <i>Quét Ngoài Kho</i>, <i>Khác Khu Vực</i>) để sang từng trang chuyên biệt.',
        '<b>Mở Báo cáo &amp; Kho Vi phạm:</b> Các mục <i>Hiệu suất Tháng/Tuần</i>, <i>KPI &amp; Vi phạm Tháng</i> và <i>Lịch sử Vi phạm (Sheet)</i> đều nằm gọn trong nhóm <b>Performance &amp; KPI</b> bên trái.'
      ],
      tip: 'Bấm nút <b>Gọn thẻ KPI</b> ở góc trên phải nếu muốn ẩn luôn hàng 6 thẻ KPI để soi full màn hình 2 bảng Rider!'
    },
    perfNgoaiKho: {
      title: '🚨 TAB RIÊNG: QUÉT HÀNG NGOÀI KHO (>13h45 COT 1 / >17h45 COT 2)',
      summary: 'Theo dõi riêng nhóm đơn nghi ngờ quét ngoài kho (đã tách biệt hoàn toàn khỏi Rider ở lại kho trễ 13h30–13h45 / 17h30–17h45).',
      steps: [
        '<b>Lọc theo Ca COT 1 / COT 2 hoặc Top 20:</b> Xem ngay danh sách Rider quét sau 13h45 (COT 1) hoặc sau 17h45 (COT 2).',
        '<b>Bấm "Chốt Ngoài Kho" (SPX):</b> Hệ thống tự kiểm tra log <code>LMHub_Delivery_transfer</code> trên SPX — đơn có Transfer tự động loại bỏ, đơn không có sẽ chốt vi phạm &amp; bật cảnh báo App Rider gặp FTE.',
        '<b>Xuất Excel / Note Issue RD / Copy Zalo:</b> Dùng thanh nút trên đầu trang để xuất file đối soát hoặc copy nhắc nhở gửi Zalo trong 1 chạm.'
      ],
      tip: 'Bấm trực tiếp vào bất kỳ dòng Rider nào để xem danh sách mã đơn kèm giờ quét chính xác tới từng giây.'
    },
    perfTreCot: {
      title: '⏰ TAB RIÊNG: QUÉT TRỄ COT — RIDER Ở LẠI KHO TRỄ (13h30–13h45 / 17h30–17h45)',
      summary: 'Tách riêng nhóm Rider ở lại kho trễ 15 phút cuối ca để nhắc nhở kịp thời mà không tính nhầm vào nhóm vi phạm Quét ngoài kho.',
      steps: [
        '<b>Chọn Ca COT 1 (13h30–13h45) hoặc COT 2 (17h30–17h45):</b> Lọc nhanh những Rider chậm xuất kho theo đúng ca.',
        '<b>Xuất Excel hoặc Copy nhắc Zalo:</b> Bấm <b>Xuất Excel Quét Trễ COT</b> hoặc <b>Copy nhắc Zalo</b> ở góc trên để gửi nhắc nhở riêng cho nhóm trễ COT.'
      ],
      tip: 'Các đơn trong khung 15 phút này sẽ KHÔNG bị đưa vào danh sách Chốt Ngoài Kho SPX.'
    },
    perfOnHold: {
      title: '⏸️ TAB RIÊNG: TỔNG ĐƠN ON-HOLD (OH) NHIỀU CỦA RIDER',
      summary: 'Lọc và xếp hạng riêng những Rider có lượng đơn On-Hold cao trong ngày theo 4 mức: Rất cao, Cao, Trung bình, Thấp.',
      steps: [
        '<b>Ưu tiên xử lý mức 🚨 Rất cao &amp; ⚠️ Cao:</b> Dùng các nút chip lọc mức độ hoặc gõ tên/quận để khoanh vùng nhanh.',
        '<b>Xem mã đơn &amp; Copy nhắc Zalo:</b> Chạm vào dòng Rider để soi danh sách mã đơn OH; bấm <b>Copy nhắc Zalo</b> để gửi cảnh báo ngay lên nhóm.'
      ],
      tip: 'Kết hợp theo dõi tab này trước 16h00 để kéo giảm tỷ lệ OH cuối ngày và giảm đơn GHQĐ 22h.'
    },
    perfKhacKv: {
      title: '🚨 TAB RIÊNG: RIDER KHÁC KHU VỰC QUÉT CHÉO HÀNG KV2',
      summary: 'Phát hiện tự động các tài khoản Rider không nằm trong danh sách TỔNG QUAN RD KV2 nhưng có phát sinh quét hàng của KV2.',
      steps: [
        '<b>Kiểm tra danh sách quét chéo:</b> Nếu có dòng hiện đỏ, bấm <b>Xem đơn</b> để lấy chính xác mã đơn &amp; liên hệ thu hồi / xử lý chéo khu vực.',
        '<b>Copy báo cáo nhanh:</b> Bấm <b>Copy nhắc Zalo</b> để gửi ngay cho điều phối khu vực liên quan.'
      ],
      tip: 'Khi hiện màu xanh "0 Rider khác KV" nghĩa là hàng KV2 hôm nay hoàn toàn sạch, không bị quét nhầm.'
    },
    perfAnomalies: {
      title: '🔍 TAB RIÊNG: ĐỐI SOÁT BẤT THƯỜNG OFF / BACKUP',
      summary: 'Tự động đối chiếu chéo 3 nguồn (Lịch OFF hôm nay • Bảng xếp Backup Deli • Performance Live) để bắt lỗi sai lịch &amp; sai tuyến.',
      steps: [
        '<b>🚨 Backup quét sai tuyến &gt;85%:</b> Hiện ngay hộp đỏ trên cùng nếu phát hiện BK gán phường này nhưng lại quét hàng phường khác.',
        '<b>🚫 Rider có lịch OFF nhưng vẫn quét hàng:</b> Bắt ngay trường hợp OFF sai lịch để cập nhật lại nhân sự &amp; ghi nhận vi phạm.',
        '<b>🛡️ Backup đã xếp tuyến nhưng 0 đơn:</b> Cảnh báo đỏ tự động sau khung giờ vàng (13h35 COT 1 / 17h35 COT 2) nếu BK chưa quét hàng.'
      ],
      tip: 'Bấm <b>Đối soát lại ngay</b> sau mỗi lần vừa chỉnh sửa Lịch OFF hoặc vừa xếp lại Backup Deli.'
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
      title: '⚖️ TAB RIÊNG: LỊCH XE — TẢI TRỌNG SOC & TÍNH XE THIẾU',
      summary: 'Chia luồng HCM Mega SOC • BD B Mega SOC • SW SOC và tính tải trọng thùng xe — danh sách Chuyến xe & Recheck Bảng A đã tách sang tab riêng cho gọn!',
      steps: [
        '<b>Đổ dữ liệu 2 phương án:</b> Bấm <b>Cập nhật Lịch Xe (API → Ext)</b> — tự chạy <b>PA1 API Full 52 cột (A→AZ)</b> trước, giữ nguyên cột công thức <b>BA</b>.',
        '<b>Tính xe thiếu theo tải trọng:</b> Chọn loại xe chuẩn (1T25, 1T9, 2T5, 3T5, 5T) ở bảng dưới để tính ngay số xe cần bù cho từng luồng SOC.',
        '<b>Xem Chuyến xe &amp; Recheck Bảng A:</b> Bấm tab <b>🚚 Lịch Xe: Chuyến &amp; Bảng A</b> ở menu trái (hoặc nút vàng trên góc phải).'
      ],
      tip: 'Nếu PA1 báo lỗi Cookie, bấm nút <b>PA2: Extension</b> kế bên để đổ file dự phòng ngay lập tức.'
    },
    lichXeTrips: {
      title: '🚚 TAB RIÊNG: DANH SÁCH CHUYẾN XE (CỘT S) & RECHECK BẢNG A',
      summary: 'Trang toàn màn hình chuyên theo dõi danh sách chuyến xe thực tế từ cột S (DATA XE OUTBOUND) và đối chiếu thay đổi với Bảng A.',
      steps: [
        '<b>Bấm "Recheck Lịch Xe với Bảng A":</b> Tự động phát hiện chuyến xe bị thay biển số, đổi tài xế hoặc chuyến mới bổ sung.',
        '<b>Theo dõi chi tiết tài xế &amp; hành trình:</b> Xem full chiều rộng 9 cột (Giờ/COT, Luồng SOC, Tải trọng, Biển số, Tài xế/SĐT, Vendor, Hành trình, Note).'
      ],
      tip: 'Bấm <b>← Về Tải Trọng</b> để quay lại bảng tính tổng cân nặng &amp; số xe thiếu.'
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
      title: 'ℹ️ NHÓM THÔNG TIN: HUB TO HUB, GROUP ZALO & QUY ĐỊNH (SỬA TRỰC TIẾP)',
      summary: 'Nhóm menu Thông Tin riêng biệt gồm 3 mục: Tra Hub To Hub, Group Zalo Vận Hành và Quy Định & Giờ Giấc (hỗ trợ FTE/Admin chỉnh sửa trực tiếp trên web và lưu thẳng lên Google Sheet!).',
      steps: [
        '<b>Tra Hub To Hub siêu nhanh:</b> Gõ Mã Zone (VD: <code>AK.04</code>), Phường cũ/mới không dấu để ra ngay Hub trả + nút <b>Mở Google Maps</b>.',
        '<b>Chỉnh sửa Quy Định &amp; Giờ Giấc ngay trên web:</b> Vào mục <b>Quy Định &amp; Giờ Giấc</b> → bấm nút vàng <b>✏️ Chỉnh sửa &amp; Lưu Sheet</b> → thêm/sửa/xóa hoặc sắp xếp dòng cho COT 1, COT 2, Quy định chung → bấm <b>💾 Lưu lên Google Sheet</b>!',
        '<b>Cập nhật tức thì toàn hệ thống:</b> Ngay sau khi lưu, toàn bộ App Rider &amp; FTE sẽ tự thấy quy định mới mà không cần mở file Google Sheet thủ công.'
      ],
      tip: 'Trong mỗi ô chỉnh sửa Quy Định, bạn có thể nhấn Enter để xuống dòng (ví dụ khối GIỜ ĐIỂM DANH gồm 3 dòng).'
    },
    viecDoCa: {
      title: '🔥 HƯỚNG DẪN: HÀNG ĐỢI VIỆC ĐỎ TRONG CA (ACTION QUEUE)',
      summary: 'Gom toàn bộ điểm nóng cần xử lý ngay theo Ca (COT 1 / COT 2) và Quận bạn phụ trách — không bỏ sót bất kỳ đơn lỗi nào.',
      steps: [
        '<b>Lọc nhanh theo Ca COT 1 / COT 2:</b> Bấm nút <b>☀️ Ca COT 1</b> hoặc <b>🌙 Ca COT 2</b> trên thanh ghim để tách riêng việc từng ca.',
        '<b>Phân biệt rõ Ngoài kho vs Trễ COT:</b> <b>🚨 Ngoài kho</b> chỉ tính khi quét <b>sau 13h45 (COT 1)</b> / <b>sau 17h45 (COT 2)</b> (chốt SPX không có Transfer); còn khung <b>13h30–13h45 (COT 1)</b> &amp; <b>17h30–17h45 (COT 2)</b> tách riêng thành <b>⏰ Trễ COT (ở kho trễ)</b>.',
        '<b>Bấm nút hành động bên phải từng thẻ</b> để nhảy thẳng vào đúng màn hình xử lý (Issue RD, GHQĐ 22h, Xếp BK Deli hoặc Duyệt OFF).'
      ],
      tip: 'Dùng nút <b>Chốt Bàn Giao Ca</b> ngay trên đầu bảng cuối ca COT 1 để chuyển gọn toàn bộ tồn đọng sang ca COT 2.'
    },
    banGiaoCa: {
      title: '🔁 HƯỚNG DẪN: BÀN GIAO CA TỰ ĐỘNG (COT 1 → COT 2)',
      summary: 'Tự động gom số liệu Đơn tồn, GHQĐ tồn, Issue RD đang mở, Đơn OFF chờ duyệt & Tình hình Backup theo từng Quận vào 1 biên bản chuẩn.',
      steps: [
        '<b>Bước 1:</b> Chọn chiều giao ca (<b>COT 1 → COT 2</b> hoặc <b>COT 2 → Hôm sau</b>), kiểm tra lại số liệu tự gom và nhập thêm ghi chú lưu ý.',
        '<b>Bước 2:</b> Bấm <b>Lưu Biên Bản &amp; Copy Zalo</b> để vừa lưu cố định lên Sheet vừa dán ngay tin nhắn vào Group điều phối.',
        '<b>Bước 3:</b> FTE ca tiếp theo mở bảng này bấm <b>✅ Xác Nhận Nhận Ca</b> để chốt trách nhiệm minh bạch.'
      ],
      tip: 'Lịch sử bàn giao ca được lưu cố định giúp đối soát nhanh bất kỳ ca nào có phát sinh tồn kho.'
    },
    kpiFte: {
      title: '📈 HƯỚNG DẪN: KPI & NHẬT KÝ XỬ LÝ FTE THEO QUẬN',
      summary: 'Theo dõi sản lượng duyệt OFF, xử lý Issue Rider, ghi Note GHQĐ và chốt Bàn Giao Ca của từng FTE theo phạm vi Quận.',
      steps: [
        '<b>Chọn khoảng thời gian (Hôm nay / 7 ngày / 30 ngày)</b> để xem khối lượng công việc thực tế của từng điều phối viên.',
        '<b>So sánh tồn đọng theo 5 Quận</b> để điều phối nhân sự FTE hỗ trợ chéo kịp thời khi 1 quận tăng tải đột biến.'
      ],
      tip: 'Dùng dữ liệu này làm căn cứ phân quyền quản quận công bằng giữa các FTE.'
    },
    radarRuiRo: {
      title: '🛡️ HƯỚNG DẪN: RADAR CẢNH BÁO SỚM RIDER RỦI RO',
      summary: 'Chấm điểm rủi ro nghỉ ngang / tụt hiệu suất dựa trên OFF đột xuất, Quét ngoài kho 14 ngày, GHQĐ tồn, Issue RD mở và SCR < 85%.',
      steps: [
        '<b>Ưu tiên xử lý nhóm Đỏ (Rủi ro cao):</b> Tìm nhanh theo tên/ID/phường để nắm nguyên nhân gốc (SCR tụt hay vi phạm nhiều).',
        '<b>Bấm Ghi nhận / Trao đổi trực tiếp</b> để lưu nhật ký làm việc với Rider, tránh bị động khi Rider nghỉ đột xuất.'
      ],
      tip: 'Nên rà soát Radar 1 lần vào đầu tuần để chủ động bố trí Backup cho các tuyến có dấu hiệu bất ổn.'
    },
    giamSatAuto: {
      title: '🤖 HƯỚNG DẪN: GIÁM SÁT AUTO HỆ THỐNG (HEALTH CHECK)',
      summary: 'Kiểm tra trực tiếp tình trạng chạy của toàn bộ lịch tự động: Auto lưu Vi phạm, Auto Export GHQĐ 22h, Auto Recheck SPX, Auto nhắc Pending & Cookie SPX.',
      steps: [
        '<b>Đọc trạng thái từng Auto:</b> Xanh = chạy bình thường; Vàng/Đỏ = cần kiểm tra lại Cookie SPX trong <code>RAW COOKIE</code> hoặc bấm chạy thử.',
        '<b>Kiểm tra Cookie SPX:</b> Nếu báo hết hạn, cập nhật Cookie mới lên Sheet <code>RAW COOKIE</code> là toàn bộ tính năng SPX (Đổi Des, Lịch Xe, GHQĐ, Auto Inbound, Địa chỉ đơn) hoạt động lại tức thì.'
      ],
      tip: 'Có thể kiểm tra nhanh RAM server & thời gian uptime ngay ở dòng đầu tiên của bảng.'
    },
    issueRider: {
      title: '📋 HƯỚNG DẪN: XỬ LÝ ISSUE RIDER & CHỐT GỬI OPS 1-2',
      summary: 'Ghi nhận, theo dõi và xử lý mọi trường hợp vi phạm (Quét ngoài kho, OFF sai lịch, GHQĐ, OH nhiều, COD...) kèm cảnh báo App Rider & báo cáo OPS 1-2.',
      steps: [
        '<b>Lọc nhanh theo Quận &amp; Ca COT:</b> Dùng bộ lọc Quận (Q2/Q4/Q7/Q9/B.Thạnh) &amp; Ca (COT1/COT2) để tập trung đúng phạm vi mình quản lý.',
        '<b>Cập nhật xử lý &amp; tắt cảnh báo App:</b> Chọn Trạng thái + Hướng xử lý + nhập Note FTE rồi bấm nút <b>💾 Lưu</b>; tắt công tắc báo gặp FTE khi đã xử lý xong.',
        '<b>Chốt gửi lên OPS 1-2 kèm ảnh bằng chứng:</b> Tick chọn các dòng cần báo cáo (hoặc dùng đúng bộ lọc Quận) → bấm <b>📤 Chốt &amp; Gửi OPS 1-2</b> → tải lên / dán <b>Ctrl+V</b> ảnh bằng chứng → bấm <b>Copy &amp; Mở Group Zalo OPS 1-2</b>!'
      ],
      tip: 'Bấm trực tiếp vào mã đơn màu xanh <code>VN26...</code> để mở thẳng trang chi tiết đơn hàng trên SPX.'
    },
    ghqd22h: {
      title: '🌙 HƯỚNG DẪN: GIỮ HÀNG QUA ĐÊM (GHQĐ 22H — CHỈ LỌC RIDER KV2)',
      summary: 'Theo dõi các đơn Delivering / OnHold còn tại trạm 52-HCM SDD-01 Hub thuộc riêng Rider KV2 (đã tự loại bỏ Rider khu vực khác).',
      steps: [
        '<b>Export &amp; Recheck SPX:</b> Hệ thống tự Export lúc <b>22h00</b> hằng ngày và tự Recheck <b>08h30 &amp; 12h00</b> (lọc đúng trạm <code>52-HCM SDD-01 Hub</code>). FTE vẫn có thể bấm chạy tay bất cứ lúc nào.',
        '<b>Đọc Giải trình của Rider &amp; Ghi Note FTE:</b> Cột Giải trình hiện phản hồi từ App Rider; FTE nhập Note theo dõi ở cột cuối (luôn được bảo toàn khi Export/Recheck lại).',
        '<b>Xuất file báo cáo:</b> Bấm <b>📥 Xuất file Excel (.csv)</b> để tải danh sách kèm Lý do OH tiếng Việt rõ ràng.'
      ],
      tip: 'Đơn nào đã rời Hub (chuyển trạm khác) hệ thống tự đánh dấu đã xử lý và ngừng báo về App Rider.'
    },
    duyetOff: {
      title: '✅ HƯỚNG DẪN: DUYỆT ĐƠN XIN OFF & BỘ CÔNG CỤ CUỐI TUẦN',
      summary: 'Xử lý nhanh đơn OFF tuần, OFF đột xuất, OFF Phép, Hủy OFF — tích hợp luôn bộ 3 công cụ cuối tuần (Preview Tuần, Log FULL & Chưa điền, Tổng Quan OFF Nhóm) ngay trên thanh đầu cửa sổ (và tab nhỏ Preview Tuần ở Sidebar)!',
      steps: [
        '<b>Ưu tiên lọc theo nhóm nóng:</b> Dùng các nút lọc nhanh (<b>Trùng slot</b>, <b>Đột xuất</b>, <b>OFF Phép</b>, <b>Hủy OFF</b>) để duyệt chính xác.',
        '<b>Bộ 3 công cụ cuối tuần ngay trên thanh đầu:</b> Bấm thẳng <b>Preview Tuần</b> (hoặc tab nhỏ <b>Preview Tuần</b> dưới Lịch OFF &amp; Backup), <b>Log FULL &amp; Chưa điền</b> hoặc <b>OFF Nhóm</b> ngay góc trên phải mà không cần đóng cửa sổ duyệt đơn!',
        '<b>Auto gửi Group Zalo Duyệt Phép:</b> Khi bấm <b>Duyệt</b> một đơn <b>[OFF PHÉP]</b>, hệ thống tự bật bảng tin nhắn chuẩn sẵn → bấm 1 chạm <b>Copy &amp; Mở Group Zalo Duyệt Phép</b>!'
      ],
      tip: 'Khi Rider xin Hủy OFF, bấm <b>Review</b> hệ thống sẽ nhấp nháy đúng ô OFF cũ và tô sáng dòng Rider để kiểm tra trong 2 giây.'
    },
    xepBackup: {
      title: '🛡️ HƯỚNG DẪN: XẾP BACKUP DELI / PICK (GHÉP TUYẾN NHANH)',
      summary: 'Ghép tuyến Backup gánh tuyến Rider OFF / tuyến phường — hỗ trợ Mượn BK khác COT 2 chiều (COT 1 ↔ COT 2), đếm chính xác quân số chung phường + BK và tự báo BK sai tuyến >85%.',
      steps: [
        '<b>Chế độ ⚡ Lưu liền (1 chạm):</b> Bật công tắc <b>Lưu liền</b> ở góc trên → chọn Tuyến cần BK bên trái → chọn Backup bên phải là tự lưu thẳng lên Sheet (không cần gom giỏ).',
        '<b>🔄 Mượn BK khác COT (khi thiếu người):</b> Bấm nút tím <b>🔄 Mượn BK COT 2</b> (trong Ca COT 1) hoặc <b>🔄 Mượn BK COT 1</b> (trong Ca COT 2) để xem danh sách BK đang rảnh ở Ca kia; hệ thống tự gắn nhãn <code>[Mượn COT 2→COT 1]</code> lên Sheet, Bảng Tổng Hợp &amp; App của Rider BK và cảnh báo 2 chiều chống xếp đè.',
        '<b>Xem quân số chung phường chuẩn:</b> Di chuột hoặc bấm vào thẻ <b>👥 Chung phường đi làm</b> để xem rõ bao nhiêu Rider cố định + bao nhiêu Backup đã được xếp vào phường đó trong cùng Ca.',
        '<b>Gỡ nhanh từng tuyến:</b> Bấm dấu <b>✕</b> ngay trên thẻ xanh tên Backup gắn trên tuyến để gỡ riêng tuyến đó (giữ nguyên các tuyến khác của BK).'
      ],
      tip: 'Hệ thống giữ nguyên tuyến đã xếp BK (không tự ẩn) và đồng bộ trạng thái mượn khác COT sang Ca gốc ngay lập tức.'
    },
    quanLyApk: {
      title: '📱 HƯỚNG DẪN: QUẢN LÝ FILE APP ANDROID (.APK & TWA)',
      summary: 'Cập nhật đường dẫn tải trực tiếp file .APK cho điện thoại Android và cấu hình SHA-256 Asset Links để mở App toàn màn hình không thanh địa chỉ.',
      steps: [
        '<b>Dán link tải trực tiếp file .APK</b> (từ GitHub Releases hoặc Drive/Host trực tiếp) và điền số phiên bản mới.',
        '<b>Dán mã SHA-256 Fingerprint</b> từ PWABuilder để hệ thống tự phục vụ file <code>/.well-known/assetlinks.json</code> chuẩn cho Google Play / TWA.'
      ],
      tip: 'Chỉ cần cập nhật link 1 lần tại đây, nút <b>Bắt đầu tải App</b> của toàn bộ Rider Android sẽ tự trỏ sang bản mới ngay.'
    },
    phanQuyenFte: {
      title: '👑 HƯỚNG DẪN: PHÂN QUYỀN MENU & QUẢN QUẬN FTE (SUPER ADMIN)',
      summary: 'Cấp quyền Xem/Sửa chi tiết từng mục cho mỗi tài khoản FTE và phân công Quận phụ trách để giảm tải khối lượng công việc.',
      steps: [
        '<b>Cột Quản Quận FTE:</b> Tích chọn 1 hoặc nhiều Quận (Q2, Q4, Q7, Q9, Bình Thạnh) cho từng FTE → khi FTE đăng nhập, toàn bộ bảng Việc Đỏ, Duyệt OFF, Issue RD sẽ tự ưu tiên lọc đúng Quận được giao.',
        '<b>Quyền Xem (X) / Sửa (S):</b> Tick <b>Xem</b> để mở menu; tick <b>Sửa</b> để cho phép duyệt/chỉnh sửa dữ liệu.'
      ],
      tip: 'Hai dòng cấu hình mặc định (Rider & FTE Khác KV) được ghim cố định đầu bảng để dễ chỉnh nhanh.'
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
    const modalEl = document.getElementById('modalTongQuanOffNhomStaff');
    if (typeof window.kv2ShowStackedModal === 'function') window.kv2ShowStackedModal(modalEl);
    else bootstrap.Modal.getOrCreateInstance(modalEl).show();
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
          setTimeout(() => {
            if (tabId === 'performance' && window._activePerfSubMode && window._activePerfSubMode !== 'TODAY') return;
            if (tabId === 'lichOff' && window._activeLichOffSubMode && window._activeLichOffSubMode !== 'MATRIX') return;
            if (tabId === 'hangHoa' && window._activeHangHoaSubMode && window._activeHangHoaSubMode !== 'PENDING_OVERVIEW') return;
            if (tabId === 'diemDanh') return;
            if (tabId === 'lichXe' && window._activeLichXeSubMode && window._activeLichXeSubMode !== 'LOAD') return;
            window.kiemTraHuongDanMucFte(tabId, false);
          }, 280);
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
