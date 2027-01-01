function escProfileHtml(str) {
    if (typeof window.escapeHtmlSafe === 'function') return window.escapeHtmlSafe(str);
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function chuanHoaSdtClient(raw) {
    let s = String(raw ?? '').trim().replace(/^'+/, '').replace(/[\s.\-()]+/g, '');
    if (s.startsWith('+84')) s = '0' + s.slice(3);
    else if (/^84[35789]\d{8}$/.test(s)) s = '0' + s.slice(2);
    else if (/^[35789]\d{8}$/.test(s)) s = '0' + s;
    return s;
}

// KIỂM TRA THÔNG BÁO CỦA RIDER
window.checkThongBaoRider = async function(riderId) {
    try {
        const res = await fetch(`${window.API_BASE}/xin-off/my-requests?riderId=${riderId}`);
        const data = await res.json();
        if (data.success && data.data) {
            // Chuông sẽ sáng lên nếu có bất kỳ đơn nào "Đã duyệt" hoặc "Từ chối"
            const hasUpdate = data.data.some(r => r.trangThai !== 'Chờ duyệt');
            const chuong = document.getElementById('badgeRiderNoti');
            if (chuong) chuong.style.display = hasUpdate ? 'inline-block' : 'none';
        }
    } catch(e){}
};

// KIỂM TRA SỐ ĐƠN CHỜ DUYỆT (CHO FTE) CHẠY NGẦM
window.checkDonChuaDuyet = async function(showTopBanner = true) {
    try {
        const res = await fetch(`${window.API_BASE}/xin-off/list?_t=${Date.now()}`, { cache: 'no-store' });
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
            const waitingApprove = data.data.filter(d => !String(d.trangThai || '').toLowerCase().includes('bổ sung'));
            const waitingNeedInfo = data.data.filter(d => String(d.trangThai || '').toLowerCase().includes('bổ sung'));
            const pending = waitingApprove.length;
            const badgeBtn = document.getElementById('badgePendingOff');
            if (badgeBtn) {
                badgeBtn.innerText = pending;
                badgeBtn.style.display = pending > 0 ? 'inline-block' : 'none';
            }
            const badgeMenu = document.getElementById('badgeMenuLichOff');
            if (badgeMenu) {
                badgeMenu.innerText = pending;
                badgeMenu.style.display = pending > 0 ? 'inline-block' : 'none';
            }
            const badgeStaffBottom = document.getElementById('badgeStaffBnavOff');
            if (badgeStaffBottom) {
                badgeStaffBottom.innerText = pending > 99 ? '99+' : pending;
                badgeStaffBottom.style.display = pending > 0 ? 'inline-block' : 'none';
            }
            const banner = document.getElementById('bannerDuyetOffDauTrang');
            const bannerTxt = document.getElementById('txtBannerDuyetOffDauTrang');
            if (banner && bannerTxt) {
                if (pending > 0 && showTopBanner) {
                    const previewNames = waitingApprove.slice(0, 3).map(d => `${escProfileHtml(d.riderName)} (${escProfileHtml(d.ngayNghi)})`).join(', ');
                    const needInfoTag = waitingNeedInfo.length > 0 ? ` <span class="badge bg-info text-dark ms-1">📝 ${waitingNeedInfo.length} chờ bổ sung</span>` : '';
                    bannerTxt.innerHTML = `Có <b class="text-danger">${pending} đơn xin OFF</b> đang chờ duyệt: <b>${previewNames}</b>${pending > 3 ? '...' : ''}${needInfoTag}`;
                    banner.style.display = 'flex';
                } else {
                    banner.style.display = 'none';
                }
            }
            if (typeof window.capNhatKpiAdminControlCenter === 'function') {
                window.capNhatKpiAdminControlCenter({ pendingOffList: data.data });
            }
        }
    } catch(e){}
};


function layDanhSachThongTinRiderConThieu(userObj) {
    let u = userObj;
    if (!u) {
        try { u = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {}
    }
    if (!u || String(u.role || '').toUpperCase() !== 'RIDER') return { isRider: false, missing: [], phone: '', quanO: '', bsx: '', user: u };
    const phone = chuanHoaSdtClient(u.phone || '');
    const quanO = String(u.quanO || '').trim();
    const bsx = String(u.bienSoXe || '').trim().toUpperCase();
    const missing = [];
    if (!phone || !/^0\d{8,10}$/.test(phone)) missing.push('Số điện thoại (đủ 9–11 số, giữ số 0 đầu)');
    if (!quanO || quanO.length < 2) missing.push('Quận / Huyện đang ở');
    if (!bsx || bsx.replace(/[^A-Z0-9]/g, '').length < 6) missing.push('Biển số xe');
    return { isRider: true, missing, phone, quanO, bsx, user: u };
}

window.laRiderThieuHoSoBatBuoc = function(userObj) {
    const chk = layDanhSachThongTinRiderConThieu(userObj);
    return chk.isRider && chk.missing.length > 0;
};

function damBaoOverlayBatBuocHoSoRiderDOM() {
    let el = document.getElementById('modalBatBuocNhapHoSoRider');
    if (el) return el;
    const wrap = document.createElement('div');
    const quickDistricts = ['Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh', 'TP. Thủ Đức', 'Gò Vấp', 'Quận 8', 'Nhà Bè', 'Quận 12', 'Tân Bình', 'Bình Chánh'];
    wrap.innerHTML = `
      <div id="modalBatBuocNhapHoSoRider" style="display:none; position:fixed; inset:0; z-index:9999980; background:rgba(15,23,42,0.86); backdrop-filter:blur(5px); align-items:center; justify-content:center; padding:12px; overflow-y:auto;">
        <div class="card border-0 shadow-lg rounded-4 overflow-hidden w-100" style="max-width:460px; margin:auto;">
          <div class="card-header text-white py-3 px-3 border-0" style="background:linear-gradient(135deg,#b91c1c,#ea580c);">
            <div class="d-flex align-items-center gap-2">
              <div class="bg-white bg-opacity-25 rounded-circle d-flex align-items-center justify-content-center flex-shrink-0" style="width:40px;height:40px;">
                <i class="bi bi-exclamation-triangle-fill fs-5 text-warning"></i>
              </div>
              <div>
                <div class="fw-bold" style="font-size:14.5px; line-height:1.25;">BẮT BUỘC CẬP NHẬT ĐẦY ĐỦ THÔNG TIN RIDER</div>
                <div class="small opacity-90" id="gateProfileRiderSub" style="font-size:11px;">Vui lòng điền đủ 3 thông tin bên dưới để vào sử dụng App KV2</div>
              </div>
            </div>
          </div>
          <div class="card-body p-3 bg-white">
            <div class="alert alert-warning border-warning py-2 px-3 mb-3 small text-dark" id="gateProfileMissingBanner" style="border-radius:11px; line-height:1.4;"></div>

            <div class="mb-2">
              <label class="form-label fw-bold small text-dark mb-1">
                1. Số điện thoại đang dùng <span class="text-danger">*</span>
              </label>
              <div class="input-group input-group-sm">
                <span class="input-group-text bg-light fw-bold text-success"><i class="bi bi-telephone-fill"></i></span>
                <input type="tel" id="gateProfPhone" inputmode="tel" class="form-control font-monospace fw-bold text-success" placeholder="VD: 0901234567 (nhập đủ số 0 đầu)">
              </div>
              <div class="form-text" style="font-size:10.5px;">Dùng để Điều phối gọi hỗ trợ đơn gấp/HV &amp; nhận mã 6 số khi quên mật khẩu.</div>
            </div>

            <div class="mb-2">
              <label class="form-label fw-bold small text-dark mb-1">
                2. Quận / Huyện đang ở hiện tại <span class="text-danger">*</span>
              </label>
              <div class="input-group input-group-sm mb-1">
                <span class="input-group-text bg-light fw-bold text-primary"><i class="bi bi-geo-alt-fill"></i></span>
                <input type="text" id="gateProfQuanO" class="form-control fw-semibold text-dark" placeholder="VD: Quận 7, Bình Thạnh, TP. Thủ Đức...">
              </div>
              <div class="d-flex flex-wrap gap-1" id="gateQuanQuickChips">
                ${quickDistricts.map(q => `<button type="button" class="btn btn-xs btn-outline-secondary bg-light py-0 px-2" style="font-size:10px; border-radius:99px;" onclick="document.getElementById('gateProfQuanO').value='${q}';">${q}</button>`).join('')}
              </div>
            </div>

            <div class="mb-3">
              <label class="form-label fw-bold small text-dark mb-1">
                3. Biển số xe đang chạy giao hàng <span class="text-danger">*</span>
              </label>
              <div class="input-group input-group-sm">
                <span class="input-group-text bg-light fw-bold text-primary"><i class="bi bi-bicycle"></i></span>
                <input type="text" id="gateProfBienSoXe" class="form-control font-monospace fw-bold text-uppercase text-primary" placeholder="VD: 59X3-123.45" onkeydown="if(event.key==='Enter') window.luuHoSoBatBuocRider()">
              </div>
            </div>

            <div id="gateProfErrorBox" class="alert alert-danger py-2 px-3 small d-none mb-2" style="border-radius:10px;"></div>

            <button type="button" class="btn btn-success w-100 fw-bold py-2 shadow-sm" id="btnLuuHoSoBatBuocRider" style="border-radius:11px;" onclick="window.luuHoSoBatBuocRider()">
              <i class="bi bi-check-circle-fill me-1"></i>Lưu đầy đủ thông tin &amp; Vào App KV2
            </button>
          </div>
          <div class="card-footer bg-light py-2 px-3 d-flex justify-content-between align-items-center">
            <span class="text-muted" style="font-size:10.5px;"><i class="bi bi-shield-lock-fill text-danger me-1"></i>Bắt buộc nhập đủ mới vào được hệ thống</span>
            <button type="button" class="btn btn-link btn-sm text-danger fw-bold text-decoration-none p-0" style="font-size:11px;" onclick="if(typeof window.dangXuat==='function') window.dangXuat();">
              <i class="bi bi-box-arrow-right me-1"></i>Đăng xuất
            </button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    return document.getElementById('modalBatBuocNhapHoSoRider');
}

window.kiemTraBatBuocHoSoRider = function(userObj) {
    const chk = layDanhSachThongTinRiderConThieu(userObj);
    const gateEl = document.getElementById('modalBatBuocNhapHoSoRider');

    // Không bật đè lên màn hình Đăng nhập hoặc màn hình Đổi mật khẩu lần đầu
    const loginModal = document.getElementById('modalAuthLogin');
    const isLoginVisible = loginModal && window.getComputedStyle(loginModal).display !== 'none';
    const isChangePassOpen = document.getElementById('modalChangePassword')?.classList.contains('show');
    if (isLoginVisible || isChangePassOpen) {
        if (gateEl) gateEl.style.display = 'none';
        return false;
    }

    if (!chk.isRider || chk.missing.length === 0) {
        if (gateEl) gateEl.style.display = 'none';
        return false;
    }

    const modalEl = damBaoOverlayBatBuocHoSoRiderDOM();
    const u = chk.user || {};
    const subEl = document.getElementById('gateProfileRiderSub');
    if (subEl) subEl.innerText = `${String(u.name || '').normalize('NFC').trim()} (ID: ${u.id || ''}) — Điền đủ 1 lần duy nhất`;

    const missEl = document.getElementById('gateProfileMissingBanner');
    if (missEl) {
        missEl.innerHTML = `<div class="fw-bold text-danger mb-1"><i class="bi bi-exclamation-octagon-fill me-1"></i>Hồ sơ của bạn đang THIẾU thông tin bắt buộc:</div>
          <ul class="mb-0 ps-3">${chk.missing.map(m => `<li><b>${escProfileHtml(m)}</b></li>`).join('')}</ul>`;
    }

    const wasVisible = modalEl.style.display === 'flex';
    const phInp = document.getElementById('gateProfPhone');
    const qInp = document.getElementById('gateProfQuanO');
    const bInp = document.getElementById('gateProfBienSoXe');
    if (!wasVisible) {
        if (phInp) phInp.value = chk.phone || '';
        if (qInp) qInp.value = chk.quanO || '';
        if (bInp) bInp.value = chk.bsx || '';
    }
    document.getElementById('gateProfErrorBox')?.classList.add('d-none');

    modalEl.style.display = 'flex';
    setTimeout(() => {
        if (!chk.phone || !/^0\d{8,10}$/.test(chk.phone)) phInp?.focus();
        else if (!chk.quanO) qInp?.focus();
        else bInp?.focus();
    }, 120);
    return true;
};

window.luuHoSoBatBuocRider = async function() {
    let user = null;
    try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {}
    const errBox = document.getElementById('gateProfErrorBox');
    const showErr = (msg) => {
        if (errBox) { errBox.innerText = msg; errBox.classList.remove('d-none'); }
        else if (typeof window.kv2Toast === 'function') window.kv2Toast(msg, 'danger');
    };
    if (!user) return showErr('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại!');

    const phoneInput = chuanHoaSdtClient(document.getElementById('gateProfPhone')?.value || '');
    const quanOInput = (document.getElementById('gateProfQuanO')?.value || '').trim();
    const bsxInput = (document.getElementById('gateProfBienSoXe')?.value || '').trim().toUpperCase();

    if (!phoneInput || !/^0\d{8,10}$/.test(phoneInput)) {
        document.getElementById('gateProfPhone')?.focus();
        return showErr('⚠️ Vui lòng nhập đúng Số điện thoại Việt Nam (9–11 số, giữ nguyên số 0 ở đầu, VD: 0901234567)!');
    }
    if (!quanOInput || quanOInput.length < 2) {
        document.getElementById('gateProfQuanO')?.focus();
        return showErr('⚠️ Vui lòng chọn hoặc nhập Quận / Huyện bạn đang ở hiện tại!');
    }
    if (!bsxInput || bsxInput.replace(/[^A-Z0-9]/g, '').length < 6) {
        document.getElementById('gateProfBienSoXe')?.focus();
        return showErr('⚠️ Vui lòng nhập đúng Biển số xe (VD: 59X3-123.45)!');
    }
    if (errBox) errBox.classList.add('d-none');

    const btn = document.getElementById('btnLuuHoSoBatBuocRider');
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang lưu thông tin...'; }
    try {
        const res = await fetch(`${window.API_BASE}/auth/update-profile`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ riderId: user.id, phone: phoneInput, quanO: quanOInput, bienSoXe: bsxInput })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            return showErr('❌ ' + (data.message || 'Không lưu được thông tin hồ sơ!'));
        }

        user.phone = data.phone || phoneInput;
        user.quanO = quanOInput;
        user.bienSoXe = bsxInput;
        localStorage.setItem('KV2_LOGGED_USER', JSON.stringify(user));
        if (window.currentUser && String(window.currentUser.id) === String(user.id)) {
            window.currentUser.phone = user.phone;
            window.currentUser.quanO = user.quanO;
            window.currentUser.bienSoXe = user.bienSoXe;
        }

        const pEl = document.getElementById('profPhone'); if (pEl) pEl.value = user.phone;
        const qEl = document.getElementById('profQuanO'); if (qEl) qEl.value = user.quanO;
        const bEl = document.getElementById('profBienSoXe'); if (bEl) bEl.value = user.bienSoXe;
        const sumEl = document.getElementById('profSummaryMiniLine');
        if (sumEl) sumEl.innerText = [user.phone, user.quanO, user.bienSoXe].filter(Boolean).join(' • ');
        if (typeof window.khoaHoSoRiderLai === 'function') window.khoaHoSoRiderLai();

        const gateEl = document.getElementById('modalBatBuocNhapHoSoRider');
        if (gateEl) gateEl.style.display = 'none';
        window.capNhatCanhBaoThieuThongTinRider(user);
        if (typeof window.kv2Toast === 'function') {
            window.kv2Toast('✅ Đã lưu đầy đủ thông tin cá nhân — Chào mừng bạn vào App Điều Phối KV2!', 'success');
        }
        if (typeof window.kiemTraCongBatBuocDangKyOffTuanSau === 'function') {
            setTimeout(() => window.kiemTraCongBatBuocDangKyOffTuanSau(true), 280);
        }
    } catch (e) {
        showErr('❌ Lỗi kết nối máy chủ, vui lòng bấm Lưu lại!');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
};

window.capNhatCanhBaoThieuThongTinRider = function(userObj) {
    const chk = layDanhSachThongTinRiderConThieu(userObj);
    const alertBox = document.getElementById('alertThieuThongTinRider');
    const txtEl = document.getElementById('txtThieuThongTinRider');
    if (!chk.isRider) return;

    const firstMissingId = (!chk.phone || !/^0\d{8,10}$/.test(chk.phone))
        ? 'profPhone'
        : (!chk.quanO ? 'profQuanO' : 'profBienSoXe');
    window._riderFirstMissingFieldId = firstMissingId;

    if (alertBox) {
        if (chk.missing.length > 0) {
            if (txtEl) {
                txtEl.innerHTML = `Hồ sơ còn thiếu: <b>${escProfileHtml(chk.missing.join(', '))}</b>. Bắt buộc điền đầy đủ để tiếp tục sử dụng App KV2!`;
            }
            alertBox.classList.remove('d-none');
        } else {
            alertBox.classList.add('d-none');
        }
    }

    if (chk.missing.length > 0) {
        window.kiemTraBatBuocHoSoRider(chk.user);
    } else {
        const gateEl = document.getElementById('modalBatBuocNhapHoSoRider');
        if (gateEl) gateEl.style.display = 'none';
    }
};

window.diDenDienThongTinRider = function() {
    if (typeof window.toggleDrawerHoSoRider === 'function') window.toggleDrawerHoSoRider(true);
    if (typeof window.moKhoaHoSoRider === 'function') window.moKhoaHoSoRider();
    const targetId = window._riderFirstMissingFieldId || 'profPhone';
    setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) { el.focus(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    }, 80);
};

// THEO DÕI KHI RIDER BẤM VÀO TAB PROFILE ĐỂ LOAD LỊCH SỬ
document.addEventListener('DOMContentLoaded', () => {
    const originalChuyenTab = window.chuyenTab;
    window.chuyenTab = function(tabId) {
        if (tabId !== 'profile' && typeof window.laRiderThieuHoSoBatBuoc === 'function' && window.laRiderThieuHoSoBatBuoc()) {
            window.kiemTraBatBuocHoSoRider();
            if (typeof window.kv2Toast === 'function') {
                window.kv2Toast('⚠️ Vui lòng nhập đầy đủ SĐT, Quận ở và Biển số xe trước khi sử dụng các chức năng khác!', 'warning');
            }
            return;
        }
        if (typeof originalChuyenTab === 'function') {
            originalChuyenTab(tabId);
        }
        
        if (tabId === 'profile') {
            const chuong = document.getElementById('badgeRiderNoti');
            if (chuong) chuong.style.display = 'none'; // Tắt chuông khi đã vào xem
            
            // Ưu tiên phiên đã xác thực từ Server (window.currentUser), chỉ đọc LocalStorage khi chưa nạp và KHÔNG đọc nhầm Acc Staff
            let user = window.currentUser || null;
            if (!user) {
                try {
                    const saved = localStorage.getItem('KV2_LOGGED_USER');
                    if (saved) user = JSON.parse(saved);
                } catch(e) {}
            }
            if (user && String(user.role || '').toUpperCase() !== 'RIDER') user = null;
            
            if (user) {
                const nameClean = String(user.name || '').normalize('NFC').trim();
                const nameEl = document.getElementById('profName');
                if (nameEl) nameEl.innerText = nameClean;
                const idEl = document.getElementById('profId');
                if (idEl) idEl.innerText = user.id;
                const phoneInput = document.getElementById('profPhone');
                const quanOInput = document.getElementById('profQuanO');
                const bsxInput = document.getElementById('profBienSoXe');
                const normPhone = chuanHoaSdtClient(user.phone || '');
                if (phoneInput) phoneInput.value = normPhone;
                if (quanOInput) quanOInput.value = user.quanO || '';
                if (bsxInput) bsxInput.value = user.bienSoXe || '';

                const isFullInfo = Boolean(normPhone && normPhone.length >= 9 && String(user.quanO || '').trim() && String(user.bienSoXe || '').trim());
                if (isFullInfo) {
                    window.khoaHoSoRiderLai();
                } else {
                    window.moKhoaHoSoRider();
                }
                window.capNhatCanhBaoThieuThongTinRider(user);
                loadLichSuCuaRider(user.id);
            }
        }
    };
});

async function loadLichSuCuaRider(riderId) {
    const tbody = document.getElementById('tbodyRiderHistory');
    const bannerBoSung = document.getElementById('bannerRiderCanBoSungOff');
    if (tbody) tbody.innerHTML = '<tr><td colspan="3" class="text-muted py-3"><div class="spinner-border spinner-border-sm text-primary me-1"></div>Đang nạp dữ liệu...</td></tr>';
    
    try {
        const res = await fetch(`${window.API_BASE}/xin-off/my-requests?riderId=${encodeURIComponent(riderId)}&_t=${Date.now()}`, { cache: 'no-store' });
        const data = await res.json();
        
        if (data.success && data.data.length > 0) {
            window._riderMyReqByRow = {};
            const needInfoItems = data.data.filter(it => String(it.trangThai || '').toLowerCase().includes('bổ sung'));
            if (bannerBoSung) {
                if (needInfoItems.length > 0) {
                    bannerBoSung.classList.remove('d-none');
                    bannerBoSung.innerHTML = `<i class="bi bi-exclamation-triangle-fill text-danger me-1"></i>Bạn có <b class="text-danger">${needInfoItems.length} đơn xin nghỉ</b> cần <b>bổ sung thêm thông tin</b> theo yêu cầu của Điều phối. Vui lòng bấm nút <b>"Bổ sung thông tin"</b> bên dưới để hoàn tất!`;
                } else {
                    bannerBoSung.classList.add('d-none');
                    bannerBoSung.innerHTML = '';
                }
            }

            let html = '';
            data.data.forEach(item => {
                const rowIdxNum = parseInt(item.rowIndex, 10) || 0;
                window._riderMyReqByRow[rowIdxNum] = item;
                const stText = String(item.trangThai || 'Chờ duyệt').trim();
                const stLower = stText.toLowerCase();
                const fteClean = typeof window.chuanHoaTenFteChiTenClient === 'function'
                    ? window.chuanHoaTenFteChiTenClient(item.nguoiDuyet || '')
                    : String(item.nguoiDuyet || '').trim();
                const ngayHienThi = typeof window.dinhDangChuoiNgayNghiKemThu === 'function'
                    ? window.dinhDangChuoiNgayNghiKemThu(item.ngayNghi, item.timestamp)
                    : (item.ngayNghi || '');

                let statusHtml = '';
                let rowCls = '';

                if (stLower.includes('bổ sung')) {
                    rowCls = 'table-warning';
                    const fteHtml = fteClean
                        ? `<div class="text-dark fw-semibold mt-1" style="font-size:11px;"><i class="bi bi-person-fill text-warning-emphasis me-1"></i>Yêu cầu bởi: <b>${escProfileHtml(fteClean)}</b></div>`
                        : '';
                    const reqNote = String(item.yeuCauBoSung || '').trim();
                    const isChangeDateReq = /(\[YÊU CẦU ĐỔI NGÀY OFF\]|đổi ngày off|đổi sang ngày)/i.test(reqNote);
                    const noteBox = `<div class="kv2-supplement-box text-dark mt-1 text-start bg-warning-subtle border border-warning rounded px-2 py-1" style="font-size:11px; line-height:1.3;"><i class="bi bi-chat-dots-fill text-warning-emphasis me-1"></i><b>Yêu cầu bổ sung:</b> ${escProfileHtml(reqNote || 'Vui lòng bổ sung thêm thông tin / ảnh minh chứng')}</div>`;
                    const supplementBtn = `<button type="button" class="btn btn-xs ${isChangeDateReq ? 'btn-primary text-white' : 'btn-warning text-dark'} fw-bold mt-1 py-1 px-2 shadow-sm w-100" style="font-size:11px;" onclick="window.moBoSungThongTinDonOff(${rowIdxNum})"><i class="bi ${isChangeDateReq ? 'bi-calendar2-week-fill' : 'bi-pencil-square'} me-1"></i>${isChangeDateReq ? '🔁 Đổi ngày OFF / Bổ sung' : 'Bổ sung thông tin'}</button>`;
                    statusHtml = `<span class="badge bg-warning text-dark border border-dark"><i class="bi bi-exclamation-circle-fill me-1"></i>Yêu cầu bổ sung</span>${fteHtml}${noteBox}${supplementBtn}`;
                } else if (stLower.includes('duyệt') && !stLower.includes('chờ')) {
                    const fteHtml = fteClean
                        ? `<div class="text-success fw-semibold mt-1" style="font-size:11px;"><i class="bi bi-person-check-fill me-1"></i>Duyệt bởi: <b>${escProfileHtml(fteClean)}</b></div>`
                        : '';
                    statusHtml = `<span class="badge bg-success"><i class="bi bi-check-circle-fill me-1"></i>Đã duyệt</span>${fteHtml}`;
                } else if (stLower.includes('từ chối')) {
                    const fteHtml = fteClean
                        ? `<div class="text-danger fw-semibold mt-1" style="font-size:11px;"><i class="bi bi-person-x-fill me-1"></i>Từ chối bởi: <b>${escProfileHtml(fteClean)}</b></div>`
                        : '';
                    const lyDoTc = String(item.lyDoTuChoi || '').trim();
                    const rejectBox = lyDoTc
                        ? `<div class="kv2-reject-reason-box text-danger fw-semibold mt-1 text-start bg-danger-subtle border border-danger-subtle rounded px-2 py-1" style="font-size:11px; line-height:1.3;"><i class="bi bi-chat-left-text-fill me-1"></i>Lí do từ chối: ${escProfileHtml(lyDoTc)}</div>`
                        : '';
                    statusHtml = `<span class="badge bg-danger"><i class="bi bi-x-circle-fill me-1"></i>Từ chối</span>${fteHtml}${rejectBox}`;
                } else {
                    const daBoSung = String(item.yeuCauBoSung || '').includes('[ĐÃ BỔ SUNG');
                    const daBoSungTag = daBoSung
                        ? `<div><span class="badge bg-success-subtle text-success border border-success mt-1" style="font-size:9.5px;">✓ Đã bổ sung TT</span></div>`
                        : '';
                    const editBtn = `<button type="button" class="btn btn-xs btn-outline-primary mt-1 py-0 px-2 shadow-sm" style="font-size:10px;" onclick="window.moSuaDonXinOffTheoDong(${rowIdxNum})"><i class="bi bi-pencil-square me-1"></i>Sửa đơn</button>`;
                    statusHtml = `<span class="badge bg-secondary">${escProfileHtml(stText)}</span>${daBoSungTag}<div>${editBtn}</div>`;
                }
                
                html += `<tr class="${rowCls}" data-rider-history-v2="1">
                    <td class="small text-muted">${escProfileHtml(item.timestamp)}</td>
                    <td class="fw-bold text-dark">${escProfileHtml(ngayHienThi)} <br><span class="badge bg-primary mt-1" style="font-size:10px;">${escProfileHtml(item.tongNgay)}</span></td>
                    <td>${statusHtml}</td>
                </tr>`;
            });
            if (tbody) tbody.innerHTML = html;
            window._lastRiderMyRequestsList = data.data || [];
            if (typeof window.capNhatCanhBaoNhacDkOffTuanRider === 'function') {
                window.capNhatCanhBaoNhacDkOffTuanRider(riderId, data.data || []);
            }
            if (typeof window.capNhatTheTrungTamOffRider === 'function') {
                window.capNhatTheTrungTamOffRider();
            }
            if (typeof window.kiemTraCanhBaoYeuCauDoiNgayOffRider === 'function') {
                window.kiemTraCanhBaoYeuCauDoiNgayOffRider(data.data || []);
            }
        } else {
            if (bannerBoSung) { bannerBoSung.classList.add('d-none'); bannerBoSung.innerHTML = ''; }
            if (tbody) tbody.innerHTML = '<tr><td colspan="3" class="text-muted py-3">Bạn chưa có đơn xin nghỉ nào.</td></tr>';
            window._lastRiderMyRequestsList = [];
            if (typeof window.capNhatCanhBaoNhacDkOffTuanRider === 'function') {
                window.capNhatCanhBaoNhacDkOffTuanRider(riderId, []);
            }
            if (typeof window.capNhatTheTrungTamOffRider === 'function') {
                window.capNhatTheTrungTamOffRider();
            }
            if (typeof window.kiemTraCanhBaoYeuCauDoiNgayOffRider === 'function') {
                window.kiemTraCanhBaoYeuCauDoiNgayOffRider(data.data || []);
            }
        }
    } catch (e) {
        if (tbody) tbody.innerHTML = '<tr><td colspan="3" class="text-danger py-3">Lỗi tải dữ liệu từ máy chủ.</td></tr>';
    }
}

window.moSuaDonXinOffTheoDong = function(rowIndex) {
    const item = window._riderMyReqByRow && window._riderMyReqByRow[Number(rowIndex)];
    if (!item) return;
    window.suaDonXinOff(item.rowIndex, item.ngayNghi || '', item.lyDo || '');
};

// HÀM MỞ BẢNG SỬA ĐƠN XIN OFF
window.suaDonXinOff = function(rowIndex, ngayNghiStr, lyDo) {
    window.editingOffRowIndex = rowIndex; // Lưu vị trí dòng để ghi đè
    
    // Phân tích ngày "DD/MM" hoặc "DD/MM đến DD/MM" trả về định dạng YYYY-MM-DD
    const parts = ngayNghiStr.split(' đến ');
    const currentYear = new Date().getFullYear();
    const parseToDateInput = (str) => {
        if (!str) return '';
        const [d, m] = str.split('/');
        if (!d || !m) return '';
        return `${currentYear}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    };

    const startStr = parts[0];
    const endStr = parts.length > 1 ? parts[1] : '';

    document.getElementById('txtNgayXinOff').value = parseToDateInput(startStr);
    
    if (endStr) {
        document.getElementById('nghiNhieuNgay').checked = true;
        window.toggleKieuNghi();
        document.getElementById('txtNgayKetThuc').value = parseToDateInput(endStr);
    } else {
        document.getElementById('nghi1Ngay').checked = true;
        window.toggleKieuNghi();
    }

    // Cắt bỏ chuỗi tự gộp "[Xin nghỉ x ngày: Từ ... đến ...] - " nếu có
    let cleanLyDo = lyDo;
    if (cleanLyDo.startsWith('[')) {
        const closeBracketIdx = cleanLyDo.indexOf('] - ');
        if (closeBracketIdx !== -1) cleanLyDo = cleanLyDo.substring(closeBracketIdx + 4);
    }
    
    document.getElementById('txtLyDoXinOff').value = cleanLyDo;
    document.getElementById('khungTaiAnhMinhChung').classList.add('d-none');
    document.getElementById('fileAnhMinhChung').value = '';
    
    if (typeof window.kiemTraNgayXinOff === 'function') window.kiemTraNgayXinOff();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalRiderXinOff')).show();
};

// HÀM LƯU SỐ ĐIỆN THOẠI
// HÀM LƯU HỒ SƠ RIDER (SĐT, QUẬN Ở, BIỂN SỐ XE VÀO ACCOUNT_RIDER - KHÔNG GHI SANG TỔNG QUAN RD)
window.capNhatHoSoRider = async function() {
    let user = null;
    try {
        const saved = localStorage.getItem('KV2_LOGGED_USER');
        if (saved) user = JSON.parse(saved);
    } catch(e) {}
    
    const _toast = (m, t = 'auto') => (typeof window.kv2Toast === 'function' ? window.kv2Toast(m, t) : alert(m));
    if (!user) return _toast("Vui lòng đăng nhập lại!", 'warning');
    
    const phoneInput = chuanHoaSdtClient(document.getElementById('profPhone')?.value || '');
    const quanOInput = (document.getElementById('profQuanO')?.value || '').trim();
    const bsxInput = (document.getElementById('profBienSoXe')?.value || '').trim().toUpperCase();

    if (!phoneInput || phoneInput.length < 9) return _toast("Vui lòng nhập số điện thoại hợp lệ (VD: 0901234567)!", 'warning');
    const phoneEl = document.getElementById('profPhone');
    if (phoneEl) phoneEl.value = phoneInput;

    try {
        const res = await fetch(`${window.API_BASE}/auth/update-profile`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                riderId: user.id,
                phone: phoneInput,
                quanO: quanOInput,
                bienSoXe: bsxInput
            })
        });
        const data = await res.json();
        if (data.success) {
            _toast("✅ " + data.message, 'success');
            window.khoaHoSoRiderLai();
            user.phone = data.phone || phoneInput;
            user.quanO = quanOInput;
            user.bienSoXe = bsxInput;
            localStorage.setItem('KV2_LOGGED_USER', JSON.stringify(user));
            const summaryInline = document.getElementById('profSummaryMiniLine');
            if (summaryInline) {
                const parts = [user.phone || 'Chưa có SĐT', user.quanO || '', user.bienSoXe || ''].filter(Boolean);
                summaryInline.innerText = parts.join(' • ');
            }
            window.capNhatCanhBaoThieuThongTinRider(user);
            const hasAll3 = Boolean(user.phone && user.phone.length >= 9 && user.quanO && user.bienSoXe);
            if (hasAll3 && typeof window.toggleDrawerHoSoRider === 'function') window.toggleDrawerHoSoRider(false);
        } else _toast("❌ Lỗi: " + data.message, 'danger');
    } catch (e) {
        _toast("❌ Lỗi kết nối máy chủ!", 'danger');
    }
};
window.capNhatSDTRider = window.capNhatHoSoRider;


// HÀM LẤY TRỰC TIẾP DỮ LIỆU TỪ SHEET TỔNG QUAN RD CHO RIDER
window.hienThiLichOffThucTe = function(riderId) {
    const boxOff = document.getElementById('profLichOffTuan');
    const boxPick = document.getElementById('profPickInfo');
    const boxDeli = document.getElementById('profDeliInfo');
    const badgeCa = document.getElementById('profCaBadge');
    
    if (!boxOff) return;

    if (typeof ridersData === 'undefined' || ridersData.length === 0) {
        fetch(`${window.API_BASE}/rider-data`).then(res => res.json()).then(data => {
            window.ridersData = data.riders || []; window.dateHeadersGlobal = data.dateHeaders || [];
            window.hienThiLichOffThucTe(riderId);
        }).catch(err => { boxOff.innerText = "Lỗi tải dữ liệu tuyến."; });
        return;
    }

    const rd = ridersData.find(r => String(r.id) === String(riderId));
    if (!rd) {
        boxOff.innerText = "Không tìm thấy thông tin nhân sự trên hệ thống.";
        if (boxPick) boxPick.innerText = "—"; if (boxDeli) boxDeli.innerText = "—";
        return;
    }

    // 1. DÒ LỊCH OFF DỰA THEO NGÀY HÔM NAY (TUẦN NÀY) + HIỆU ỨNG TRỰC QUAN
    let offDays = [];
    let isOffToday = false;
    const today = new Date();
    const todayStr = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}`;
    if (typeof dateHeadersGlobal !== 'undefined' && dateHeadersGlobal.length > 0) {
        let startIdx = dateHeadersGlobal.findIndex(d => d.date.includes(todayStr));
        if (startIdx === -1) {
            startIdx = dateHeadersGlobal.findIndex(d => (d.thu || '').includes('Thứ 2') || (d.thu || '').includes('T2'));
            if (startIdx === -1) startIdx = 0;
        } else {
            while (startIdx > 0 && !((dateHeadersGlobal[startIdx].thu || '').includes('Thứ 2') || (dateHeadersGlobal[startIdx].thu || '').includes('T2'))) startIdx--;
        }

        const weekDates = dateHeadersGlobal.slice(startIdx, startIdx + 7);
        weekDates.forEach(dh => {
            const sched = (rd.dailySchedule && rd.dailySchedule[dh.date]) ? rd.dailySchedule[dh.date].toLowerCase().trim() : '';
            if (sched.includes('off')) {
                const thuGoc = (dh.thu || '').replace('Thứ ', 'T').replace('Chủ nhật', 'CN');
                const ddmm = dh.date.substring(0, 5);
                const isTodayCell = ddmm === todayStr;
                if (isTodayCell) isOffToday = true;
                offDays.push({ thu: thuGoc, ddmm, isToday: isTodayCell, raw: rd.dailySchedule[dh.date] });
            }
        });
    }

    const cardOff = document.getElementById('cardLichOffTuanRider');
    const badgeOff = document.getElementById('badgeTrangThaiOffTuan');
    if (cardOff) {
        cardOff.classList.remove('rider-off-pulse-today', 'rider-off-pulse-week', 'rider-off-full-safe');
    }

    if (offDays.length === 0) {
        if (cardOff) cardOff.classList.add('rider-off-full-safe');
        if (badgeOff) {
            badgeOff.className = 'badge bg-success';
            badgeOff.innerText = 'Full tuần';
        }
        boxOff.innerHTML = `<div class="text-success fw-bold" style="font-size:12.5px;"><i class="bi bi-check-circle-fill me-1"></i>Đi làm Full (0 OFF)</div>`;
    } else {
        if (cardOff) cardOff.classList.add(isOffToday ? 'rider-off-pulse-today' : 'rider-off-pulse-week');
        if (badgeOff) {
            badgeOff.className = isOffToday ? 'badge bg-danger' : 'badge bg-warning text-dark';
            badgeOff.innerText = isOffToday ? 'Hôm nay OFF' : `${offDays.length} ngày OFF`;
        }
        const pillsHtml = offDays.map(d =>
            `<span class="badge ${d.isToday ? 'bg-danger text-white' : 'bg-danger-subtle text-danger border border-danger-subtle'} font-monospace" style="font-size:11px; padding:4px 6px;">${escProfileHtml(d.thu)} (${escProfileHtml(d.ddmm)})${d.isToday ? ' • Nay' : ''}</span>`
        ).join('');
        boxOff.innerHTML = `<div class="d-flex flex-wrap align-items-center gap-1">${pillsHtml}</div>`;
    }

    // 2. HIỂN THỊ CA + NHÃN BACKUP (HỖ TRỢ CẢ BK CHUNG & BK BÌNH THẠNH)
    const isBK = Boolean(rd.isBackup || rd.isBK) || (rd.quanDeli || '').toUpperCase().includes('BK') || (rd.phuongDeli || '').toUpperCase().includes('BACKUP');
    if (badgeCa) {
        const caLabel = rd.ca || 'Chưa phân ca';
        badgeCa.innerText = isBK ? `${caLabel} • BK` : caLabel;
        badgeCa.className = isBK
            ? 'badge bg-warning text-dark font-monospace flex-shrink-0 shadow-sm'
            : (rd.ca.includes('1') ? 'badge badge-cot1 font-monospace flex-shrink-0' : (rd.ca.includes('2') ? 'badge badge-cot2 font-monospace flex-shrink-0' : 'badge bg-secondary font-monospace flex-shrink-0'));
    }
    
    // 3. HIỂN THỊ QUẬN PICK, PHƯỜNG PICK, TUYẾN PICK (BỔ SUNG 7H/11H CHO BACKUP)
    if (boxPick) {
        let pickParts = [];
        if (rd.quanPick && rd.quanPick !== '-') pickParts.push(rd.quanPick);
        if (rd.phuongPick && rd.phuongPick !== '-') pickParts.push(`P.${rd.phuongPick}`);
        
        if (isBK) {
            const gioLay = rd.ca.includes('1') ? '7H' : (rd.ca.includes('2') ? '11H' : '');
            if (gioLay) pickParts.push(`Lấy hàng: <b class="text-warning">${gioLay}</b>`);
        } else if (rd.tuyenPick) {
            pickParts.push(`Tuyến: ${rd.tuyenPick}`);
        }
        
        boxPick.innerHTML = pickParts.length > 0 ? pickParts.join(' - ') : "—";
    }

    // 4. HIỂN THỊ QUẬN DELI, PHƯỜNG DELI
    if (boxDeli) {
        let deliParts = [];
        if (rd.quanDeli && rd.quanDeli !== '-') deliParts.push(rd.quanDeli);
        if (rd.phuongDeli && rd.phuongDeli !== '-') deliParts.push(`P.${rd.phuongDeli}`);
        boxDeli.innerText = deliParts.length > 0 ? deliParts.join(' - ') : "—";
    }

    // 5. TỰ ĐỘNG KIỂM TRA & HIỆN THÔNG BÁO NHẮC RIDER ĐĂNG KÝ OFF TUẦN SAU
    if (typeof window.capNhatCanhBaoNhacDkOffTuanRider === 'function') {
        window.capNhatCanhBaoNhacDkOffTuanRider(riderId, window._lastRiderMyRequestsList || null);
    }
};

// ================= TỰ ĐỘNG NHẮC RIDER ĐĂNG KÝ OFF TUẦN SAU (BỎ QUA NGÀY LỄ CHUNG) =================
window.capNhatCanhBaoNhacDkOffTuanRider = function(riderId, myReqsList = null) {
    const box = document.getElementById('alertNhacDkOffTuanRider');
    if (!box) return;
    let user = window.currentUser;
    if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
    const rid = String(riderId || user?.id || '').trim();
    if (!rid || !user || String(user.role || '').toUpperCase() !== 'RIDER') {
        box.classList.add('d-none');
        return;
    }

    const rdList = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
    const dhList = (typeof dateHeadersGlobal !== 'undefined' && Array.isArray(dateHeadersGlobal)) ? dateHeadersGlobal : (window.dateHeadersGlobal || []);
    if (rdList.length === 0 || dhList.length === 0) return;

    const myRd = rdList.find(r => String(r.id).trim() === rid);
    if (!myRd) return;

    const nowVn = new Date(Date.now() + (7 * 60 + new Date().getTimezoneOffset()) * 60000);
    const dow = nowVn.getDay(); // 0=CN, 1=T2 ... 4=T5, 5=T6, 6=T7
    const todayDdMm = `${String(nowVn.getDate()).padStart(2, '0')}/${String(nowVn.getMonth() + 1).padStart(2, '0')}`;

    let curStart = dhList.findIndex(d => String(d.date || '').includes(todayDdMm));
    if (curStart === -1) {
        curStart = dhList.findIndex(d => /(thứ\s*2|t2)/i.test(String(d.thu || '')));
        if (curStart === -1) curStart = 0;
    } else {
        while (curStart > 0 && !/(thứ\s*2|t2)/i.test(String(dhList[curStart].thu || ''))) curStart--;
    }

    const nextWeekDays = dhList.slice(curStart + 7, curStart + 14);
    if (nextWeekDays.length === 0) {
        box.classList.add('d-none');
        return;
    }

    const weekLabel = `${String(nextWeekDays[0].date || '').slice(0, 5)} → ${String(nextWeekDays[nextWeekDays.length - 1].date || '').slice(0, 5)}`;
    const nextDdMmSet = new Set(nextWeekDays.map(d => String(d.date || '').slice(0, 5)));

    // Loại trừ ngày lễ chung (cả kho >= 85% OFF như 01/01)
    const holidaySet = new Set();
    nextWeekDays.forEach(dh => {
        const dk = String(dh.date || '').slice(0, 5);
        let cnt = 0;
        rdList.forEach(r => { if (String(r.dailySchedule?.[dh.date] || '').toLowerCase().includes('off')) cnt++; });
        if (rdList.length >= 20 && (cnt / rdList.length) >= 0.85) holidaySet.add(dk);
    });

    let hasRegistered = false;
    if (myRd.approvedFullDays && nextWeekDays.some(dh => myRd.approvedFullDays[String(dh.date || '').slice(0, 5)])) {
        hasRegistered = true;
    }
    if (!hasRegistered) {
        for (const dh of nextWeekDays) {
            const dk = String(dh.date || '').slice(0, 5);
            if (holidaySet.has(dk)) continue;
            const val = String(myRd.dailySchedule?.[dh.date] || '').toLowerCase();
            if (val.includes('off') || val.includes('phép') || val.includes('phep') || val.includes('full')) {
                hasRegistered = true;
                break;
            }
        }
    }

    if (!hasRegistered && Array.isArray(myReqsList)) {
        const extractDates = (s) => {
            const out = [];
            const re = /(\d{1,2})\/(\d{1,2})/g;
            let m;
            while ((m = re.exec(String(s || ''))) !== null) out.push(`${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`);
            return out;
        };
        for (const req of myReqsList) {
            const st = String(req.trangThai || '').toLowerCase();
            if (st.includes('từ chối') || st.includes('hủy')) continue;
            const blob = `${req.ngayNghi || ''} ${req.lyDo || ''}`;
            const isFull = /full/i.test(blob);
            const ds = extractDates(blob);
            if (ds.some(d => nextDdMmSet.has(d) && !holidaySet.has(d)) || (isFull && ds.some(d => nextDdMmSet.has(d)))) {
                hasRegistered = true;
                break;
            }
        }
    }

    if (hasRegistered) {
        box.classList.add('d-none');
        box.innerHTML = '';
        return;
    }

    box.classList.remove('d-none');
    if (dow >= 4 && dow <= 6) {
        box.style.cssText = 'border-radius:12px; padding:10px 12px; background:linear-gradient(135deg,#fffbeb,#fef3c7); border:1.5px solid #f59e0b; box-shadow:0 3px 10px rgba(245,158,11,0.18);';
        box.innerHTML = `
          <div class="d-flex align-items-center justify-content-between gap-2">
            <div style="font-size:11.5px; line-height:1.38;">
              <div class="fw-bold text-danger mb-1"><i class="bi bi-alarm-fill me-1"></i>Bạn CHƯA đăng ký lịch OFF / FULL tuần sau!</div>
              <div class="text-dark">Tuần <b>${escProfileHtml(weekLabel)}</b> đang mở cổng đăng ký (đóng lúc <b>23:59 Thứ 7</b>). Chọn ngày OFF hoặc đăng ký làm <b>FULL</b> ngay!</div>
            </div>
            <button type="button" class="btn btn-sm btn-danger fw-bold py-1 px-2 flex-shrink-0 shadow-sm" style="font-size:11px;" onclick="if(typeof window.moTrungTamOffRider==='function'){window.moTrungTamOffRider('week');}else{window.moModalDangKyLichTuanSauRider();}">
              Đăng ký ngay →
            </button>
          </div>`;
    } else if (dow === 0) {
        box.style.cssText = 'border-radius:12px; padding:10px 12px; background:#fef2f2; border:1.5px solid #ef4444; box-shadow:0 3px 10px rgba(239,68,68,0.16);';
        box.innerHTML = `
          <div class="d-flex align-items-center justify-content-between gap-2">
            <div style="font-size:11.5px; line-height:1.38;">
              <div class="fw-bold text-danger mb-1"><i class="bi bi-exclamation-octagon-fill me-1"></i>Chưa có lịch OFF / FULL tuần tới (${escProfileHtml(weekLabel)})!</div>
              <div class="text-dark">Cổng tuần đã chốt tối Thứ 7. Bạn vẫn gửi bổ sung được và nhắn <b>Phúc Anh</b> duyệt giúp nhé!</div>
            </div>
            <button type="button" class="btn btn-sm btn-danger fw-bold py-1 px-2 flex-shrink-0 shadow-sm" style="font-size:11px;" onclick="if(typeof window.moTrungTamOffRider==='function'){window.moTrungTamOffRider('special');}else{window.moModalDangKyLichTuanSauRider();}">
              Điền ngay →
            </button>
          </div>`;
    } else {
        box.style.cssText = 'border-radius:12px; padding:8px 12px; background:#eff6ff; border:1px solid #93c5fd;';
        box.innerHTML = `
          <div class="d-flex align-items-center justify-content-between gap-2" style="font-size:11px; line-height:1.35;">
            <div class="text-dark">
              <i class="bi bi-calendar2-week text-primary me-1"></i><b>Lịch tuần sau (${escProfileHtml(weekLabel)}):</b> Cổng ĐK OFF tuần mở từ <b>Thứ 5 → Thứ 7</b>. <span class="text-primary fw-semibold">(OFF Phép đã tạo trên App gửi được ngay!)</span>
            </div>
          </div>`;
    }
};

// ================= HÀM MỞ POPUP CHI TIẾT LỊCH OFF THÁNG/TUẦN CHO RIDER =================
window.moChiTietLichOffProfile = function() {
    let user = null;
    try { const saved = localStorage.getItem('KV2_LOGGED_USER'); if (saved) user = JSON.parse(saved); } catch(e) {}
    if (!user || typeof ridersData === 'undefined') return;
    
    const rd = ridersData.find(r => String(r.id) === String(user.id));
    if (!rd || typeof dateHeadersGlobal === 'undefined' || dateHeadersGlobal.length === 0) return;

    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const prevMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    
    let countCurrentMonth = 0;
    let countPrevMonth = 0;
    let tuanNayOffs = [];
    let tuanSauOffs = [];
    
    // Xác định Tuần này và Tuần sau
    const todayStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}`;
    let startIdxTuanNay = dateHeadersGlobal.findIndex(d => d.date.includes(todayStr));
    if (startIdxTuanNay === -1) {
        startIdxTuanNay = dateHeadersGlobal.findIndex(d => (d.thu || '').includes('Thứ 2') || (d.thu || '').includes('T2'));
        if (startIdxTuanNay === -1) startIdxTuanNay = 0;
    } else {
        while (startIdxTuanNay > 0 && !((dateHeadersGlobal[startIdxTuanNay].thu || '').includes('Thứ 2') || (dateHeadersGlobal[startIdxTuanNay].thu || '').includes('T2'))) {
            startIdxTuanNay--;
        }
    }
    
    const datesTuanNay = dateHeadersGlobal.slice(startIdxTuanNay, startIdxTuanNay + 7).map(d => d.date);
    const datesTuanSau = dateHeadersGlobal.slice(startIdxTuanNay + 7, startIdxTuanNay + 14).map(d => d.date);

    // Quét toàn bộ lịch trong Sheet TỔNG QUAN RD
    if (rd.dailySchedule) {
        Object.keys(rd.dailySchedule).forEach(dateStr => {
            const sched = rd.dailySchedule[dateStr].toLowerCase().trim();
            if (sched.includes('off')) {
                const parts = dateStr.split('/');
                if (parts.length >= 2) {
                    const m = parseInt(parts[1], 10);
                    if (m === currentMonth) countCurrentMonth++;
                    if (m === prevMonth) countPrevMonth++;
                }
                
                let dh = dateHeadersGlobal.find(x => x.date === dateStr);
                const thuGoc = dh ? dh.thu.replace('Thứ ', 'T').replace('Chủ nhật', 'CN') : '';
                const formatNghi = `<span class="badge bg-danger ms-1">${rd.dailySchedule[dateStr]}</span>`;

                if (datesTuanNay.includes(dateStr)) tuanNayOffs.push(`• ${thuGoc} (${dateStr}) ${formatNghi}`);
                if (datesTuanSau.includes(dateStr)) tuanSauOffs.push(`• ${thuGoc} (${dateStr}) ${formatNghi}`);
            }
        });
    }
    
    document.getElementById('lblThangNay').innerText = `Tháng ${currentMonth}`;
    document.getElementById('lblThangTruoc').innerText = `Tháng ${prevMonth}`;
    document.getElementById('offThangNay').innerText = countCurrentMonth;
    document.getElementById('offThangTruoc').innerText = countPrevMonth;
    
    const hasApprovedFullNext = Boolean(rd.approvedFullDays && datesTuanSau.some(dt => rd.approvedFullDays[String(dt || '').slice(0, 5)]));
    document.getElementById('offTuanNayList').innerHTML = tuanNayOffs.length > 0 ? tuanNayOffs.join('<br>') : '<span class="text-muted fw-bold">Không có</span>';
    document.getElementById('offTuanSauList').innerHTML = tuanSauOffs.length > 0
        ? tuanSauOffs.join('<br>')
        : (hasApprovedFullNext ? '<span class="text-success fw-bold"><i class="bi bi-check-circle-fill me-1"></i>Đã duyệt làm FULL</span>' : '<span class="text-muted fw-bold">Không có</span>');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalChiTietLichOffRider')).show();
};

// Chỉnh sửa lại sự kiện Chuyển Tab để nạp SĐT (giữ số 0 đầu), Thu gọn Drawer Hồ sơ & Lịch OFF
window.toggleDrawerHoSoRider = function(forceOpen) {
    const drawer = document.getElementById('drawerHoSoCaNhanRider');
    const btn = document.getElementById('btnToggleHoSoCaNhanRider');
    if (!drawer) return;
    const willShow = typeof forceOpen === 'boolean' ? forceOpen : drawer.classList.contains('d-none');
    drawer.classList.toggle('d-none', !willShow);
    if (btn) {
        btn.innerHTML = willShow
            ? '<i class="bi bi-chevron-up me-1"></i>Ẩn hồ sơ'
            : '<i class="bi bi-person-vcard me-1"></i>Hồ sơ';
    }
};

document.addEventListener('DOMContentLoaded', () => {
    const originalChuyenTab = window.chuyenTab;
    window.chuyenTab = function(tabId) {
        if (typeof originalChuyenTab === 'function') originalChuyenTab(tabId);
        
        if (tabId === 'profile') {
            const chuong = document.getElementById('badgeRiderNoti');
            if (chuong) chuong.style.display = 'none'; 
            
            let user = window.currentUser || null;
            if (!user) {
                try { const saved = localStorage.getItem('KV2_LOGGED_USER'); if (saved) user = JSON.parse(saved); } catch(e) {}
            }
            if (user && String(user.role || '').toUpperCase() !== 'RIDER') user = null;
            
            if (user) {
                const normPhone = chuanHoaSdtClient(user.phone || '');
                const nameClean = String(user.name || '').normalize('NFC').trim();
                const nameEl = document.getElementById('profName');
                if (nameEl) nameEl.innerText = nameClean;
                const idEl = document.getElementById('profId');
                if (idEl) idEl.innerText = user.id;
                
                const phoneInput = document.getElementById('profPhone');
                const quanOInput = document.getElementById('profQuanO');
                const bsxInput = document.getElementById('profBienSoXe');
                if (phoneInput) phoneInput.value = normPhone;
                if (quanOInput) quanOInput.value = user.quanO || '';
                if (bsxInput) bsxInput.value = user.bienSoXe || '';

                const summaryInline = document.getElementById('profSummaryMiniLine');
                if (summaryInline) {
                    const parts = [normPhone || 'Chưa có SĐT', user.quanO || '', user.bienSoXe || ''].filter(Boolean);
                    summaryInline.innerText = parts.join(' • ');
                }

                const hasAllInfo = Boolean(normPhone && normPhone.length >= 9 && String(user.quanO || '').trim() && String(user.bienSoXe || '').trim());
                if (hasAllInfo) {
                    window.khoaHoSoRiderLai();
                    window.toggleDrawerHoSoRider(false);
                } else {
                    window.moKhoaHoSoRider();
                    window.toggleDrawerHoSoRider(true);
                }
                window.capNhatCanhBaoThieuThongTinRider(user);

                loadLichSuCuaRider(user.id);
                window.hienThiLichOffThucTe(user.id);
            }
        }
    };
});

// HÀM MỞ ẢNH VƯỢT TƯỜNG LỬA TRÌNH DUYỆT CHROME
window.xemAnhMinhChung = function(base64Str) {
    const win = window.open();
    if (win) {
        win.document.write(`
            <html><head><title>Ảnh Minh Chứng OFF</title></head>
            <body style="margin:0; display:flex; justify-content:center; align-items:center; background:#222; height:100vh;">
                <img src="${base64Str}" style="max-width:100%; max-height:100%; object-fit:contain;">
            </body></html>
        `);
        win.document.close();
    } else {
        if (typeof window.kv2Toast === 'function') window.kv2Toast("⚠️ Vui lòng cho phép trang web bật Popup để xem ảnh nhé!", 'warning');
        else alert("⚠️ Vui lòng cho phép trang web bật Popup để xem ảnh nhé!");
    }
};

// HÀM XỬ LÝ GIAO DIỆN KHÓA SĐT
window.moKhoaHoSoRider = function() {
    ['profPhone', 'profQuanO', 'profBienSoXe'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = false;
    });
    document.getElementById('profPhone')?.focus();
    const btnEdit = document.getElementById('btnEditPhone');
    const btnSave = document.getElementById('btnSavePhone');
    if (btnEdit) btnEdit.style.display = 'none';
    if (btnSave) btnSave.style.display = 'inline-block';
};
window.moKhoaSDTRider = window.moKhoaHoSoRider;

window.khoaHoSoRiderLai = function() {
    ['profPhone', 'profQuanO', 'profBienSoXe'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = true;
    });
    const btnEdit = document.getElementById('btnEditPhone');
    const btnSave = document.getElementById('btnSavePhone');
    if (btnEdit) btnEdit.style.display = 'inline-block';
    if (btnSave) btnSave.style.display = 'none';
};
window.khoaSDTRiderLai = window.khoaHoSoRiderLai;

// ===== Ý TƯỞNG 5: RIDER ĐỔI NGÀY OFF HOẶC HỦY OFF ĐI LÀM BÙ (CÓ TỰ KIỂM TRA SLOT) =====
window._riderSwapOffMode = 'DOI_NGAY';

window.chonCheDoDoiNgayOffRider = function(mode) {
    window._riderSwapOffMode = mode === 'LAM_BU' ? 'LAM_BU' : 'DOI_NGAY';
    document.getElementById('chipSwapModeDoi')?.classList.toggle('is-active', window._riderSwapOffMode === 'DOI_NGAY');
    document.getElementById('chipSwapModeLamBu')?.classList.toggle('is-active', window._riderSwapOffMode === 'LAM_BU');
    const wrapNewDate = document.getElementById('wrapSwapNewOffDate');
    const lblReason = document.getElementById('lblSwapOffReason');
    const btnSub = document.getElementById('btnSubmitSwapOffRider');
    if (wrapNewDate) wrapNewDate.style.display = window._riderSwapOffMode === 'DOI_NGAY' ? 'block' : 'none';
    if (lblReason) {
        lblReason.innerText = window._riderSwapOffMode === 'DOI_NGAY'
            ? 'Lý do xin đổi ngày OFF (Bắt buộc):'
            : 'Ghi chú đi làm bù (Không bắt buộc):';
    }
    if (btnSub) {
        btnSub.innerHTML = window._riderSwapOffMode === 'DOI_NGAY'
            ? '<i class="bi bi-arrow-left-right me-1"></i>Gửi yêu cầu Đổi ngày OFF'
            : '<i class="bi bi-check-circle-fill me-1"></i>Gửi đăng ký Hủy OFF đi làm bù';
    }
};

window.moModalDoiNgayOffRider = function() {
    const modalEl = document.getElementById('modalRiderDoiNgayOff');
    if (!modalEl) return;
    let user = window.currentUser;
    if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
    if (!user) return;

    const rd = (window.ridersData || []).find(r => String(r.id) === String(user.id));
    const selOld = document.getElementById('selSwapOldOffDate');
    const inpManualOld = document.getElementById('inpSwapOldOffManual');
    const inpNew = document.getElementById('inpSwapNewOffDate');
    const taReason = document.getElementById('txtSwapOffReason');

    const upcomingOffs = [];
    const now = new Date();
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (rd && rd.dailySchedule && Array.isArray(window.dateHeadersGlobal)) {
        window.dateHeadersGlobal.forEach(dh => {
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
                upcomingOffs.push({ ddmm, label: `${dh.thu || ''} (${ddmm}) — ${val}` });
            }
        });
    }

    if (selOld) {
        if (upcomingOffs.length > 0) {
            selOld.innerHTML = upcomingOffs.map(o => `<option value="${escProfileHtml(o.ddmm)}">${escProfileHtml(o.label)}</option>`).join('')
                + '<option value="__MANUAL__">-- Nhập ngày khác thủ công --</option>';
            selOld.style.display = 'block';
            if (inpManualOld) inpManualOld.classList.add('d-none');
        } else {
            selOld.innerHTML = '<option value="__MANUAL__">Chưa có ngày OFF sắp tới trên lịch — Chọn ngày bên dưới</option>';
            if (inpManualOld) inpManualOld.classList.remove('d-none');
        }
    }
    if (inpNew) inpNew.value = '';
    if (taReason) taReason.value = '';
    window.chonCheDoDoiNgayOffRider('DOI_NGAY');
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
};

window.onChonNgayCuSwapOff = function(val) {
    const inpManualOld = document.getElementById('inpSwapOldOffManual');
    if (inpManualOld) inpManualOld.classList.toggle('d-none', val !== '__MANUAL__');
};

window.guiYeuCauDoiNgayOffRider = async function() {
    let user = window.currentUser;
    if (!user) { try { user = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
    if (!user) return;

    const mode = window._riderSwapOffMode || 'DOI_NGAY';
    const selOldVal = document.getElementById('selSwapOldOffDate')?.value || '';
    let ngayCu = selOldVal;
    if (!ngayCu || ngayCu === '__MANUAL__') {
        const rawMan = document.getElementById('inpSwapOldOffManual')?.value || '';
        if (rawMan && rawMan.includes('-')) {
            const p = rawMan.split('-');
            ngayCu = `${p[2]}/${p[1]}`;
        } else {
            ngayCu = rawMan.trim();
        }
    }
    if (!ngayCu) {
        if (typeof kv2Notify === 'function') kv2Notify('⚠️ Vui lòng chọn ngày OFF cũ cần đổi/hủy!', 'warning');
        return;
    }

    let ngayMoi = '';
    if (mode === 'DOI_NGAY') {
        const rawNew = document.getElementById('inpSwapNewOffDate')?.value || '';
        if (!rawNew) {
            if (typeof kv2Notify === 'function') kv2Notify('⚠️ Vui lòng chọn ngày OFF mới muốn đổi sang!', 'warning');
            return;
        }
        const p = rawNew.split('-');
        ngayMoi = p.length === 3 ? `${p[2]}/${p[1]}` : rawNew;
        if (ngayMoi === ngayCu) {
            if (typeof kv2Notify === 'function') kv2Notify('⚠️ Ngày OFF mới phải khác ngày OFF cũ!', 'warning');
            return;
        }
    }

    const lyDo = (document.getElementById('txtSwapOffReason')?.value || '').trim();
    if (mode === 'DOI_NGAY' && lyDo.length < 3) {
        if (typeof kv2Notify === 'function') kv2Notify('⚠️ Vui lòng ghi rõ lý do xin đổi ngày OFF!', 'warning');
        return;
    }

    const btn = document.getElementById('btnSubmitSwapOffRider');
    const oldHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi yêu cầu...'; }

    try {
        const res = await fetch(`${window.API_BASE}/xin-off/doi-ngay`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                mode,
                ngayCu,
                ngayMoi,
                lyDo,
                riderId: user.id,
                riderName: user.name
            })
        });
        const data = await res.json();
        if (res.ok && data.success) {
            if (typeof kv2Notify === 'function') kv2Notify('✅ ' + data.message, 'success', 5500);
            else alert('✅ ' + data.message);
            bootstrap.Modal.getInstance(document.getElementById('modalRiderDoiNgayOff'))?.hide();
            if (typeof loadLichSuCuaRider === 'function') loadLichSuCuaRider(user.id);
        } else {
            if (typeof kv2Notify === 'function') kv2Notify('❌ ' + (data.message || 'Không thể gửi yêu cầu!'), 'danger');
            else alert('❌ ' + (data.message || 'Không thể gửi yêu cầu!'));
        }
    } catch (e) {
        if (typeof kv2Notify === 'function') kv2Notify('❌ Lỗi kết nối máy chủ!', 'danger');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
    }
};
