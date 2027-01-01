/**
 * KV2 SMART OPS SUITE (PUBLIC MODULE)
 * - Ý tưởng 2: Bảng tin Điều phối đầu ca có xác nhận Đã đọc (Read Receipt)
 * - Ý tưởng 3: Đổi ngày OFF 2 bên giữa 2 Rider cùng phường (Xác nhận 2 bên -> Admin duyệt 1 chạm)
 * - Ý tưởng 4: Hồ sơ Sức khỏe Rider — Cảnh báo sớm 14 ngày (Early Warning)
 * - Ý tưởng 5: Báo cáo Giao ca Zalo 1 chạm (COT1 / COT2 / Toàn KV2)
 */
(function () {
  const api = () => window.API_BASE || '/api';
  const esc = (s) => (typeof window.escapeHtmlSafe === 'function'
    ? window.escapeHtmlSafe(s)
    : String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  // Link mở thẳng trang chi tiết mã đơn trên SPX (không cần copy dán vào ô tìm kiếm)
  window.kv2SpxOrderDetailUrl = function (orderId) {
    const sid = String(orderId || '').trim();
    if (!sid) return 'https://spx.shopee.vn/#/orderTracking';
    return `https://spx.shopee.vn/#/orderDetail/${encodeURIComponent(sid)}/order_info?originUrl=%2ForderTracking&module=am_hubDeliveryManagement&stationType=AM_HUB`;
  };
  const toast = (msg, tone = 'info') => {
    if (typeof window.kv2Toast === 'function') window.kv2Toast(msg, tone);
    else if (typeof window.kv2Notify === 'function') window.kv2Notify(msg, tone);
    else alert(msg);
  };

  // =========================================================================
  // 1. BẢNG TIN ĐIỀU PHỐI ĐẦU CA CÓ XÁC NHẬN ĐÃ ĐỌC (READ RECEIPT)
  // =========================================================================
  window._kv2BroadcastCache = [];

  window.taiBangTinChoRider = async function (force = false) {
    const wrap = document.getElementById('riderBroadcastContainer');
    if (!wrap) return;
    try {
      const res = await fetch(`${api()}/broadcasts/active${force ? '?force=1' : ''}`, { credentials: 'same-origin', cache: 'no-cache' });
      const data = await res.json();
      if (!res.ok || !data.success) return;
      const list = data.data || [];
      window._kv2BroadcastCache = list;
      if (list.length === 0) {
        wrap.innerHTML = '';
        wrap.classList.add('d-none');
        return;
      }
      wrap.classList.remove('d-none');
      wrap.innerHTML = list.map(b => {
        const isUrgent = b.priority === 'URGENT';
        const borderCls = b.hasRead
          ? 'border-success-subtle bg-white'
          : (isUrgent ? 'border-danger border-2 bg-danger-subtle' : 'border-primary border-2 bg-primary-subtle');
        const safeId = esc(b.id).replace(/'/g, "\\'");
        return `
          <div class="rounded-3 p-2 px-3 border ${borderCls} shadow-sm mb-2" style="transition:all .15s;">
            <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
              <div class="fw-bold ${isUrgent ? 'text-danger' : 'text-primary'}" style="font-size:12.5px; line-height:1.35;">
                ${isUrgent ? '🚨 KHẨN: ' : '📢 '}${esc(b.title)}
              </div>
              <span class="badge ${b.hasRead ? 'bg-success' : (isUrgent ? 'bg-danger' : 'bg-primary')} flex-shrink-0" style="font-size:9.5px;">
                ${b.hasRead ? '✅ Đã xác nhận' : 'Mới'}
              </span>
            </div>
            <div class="small text-dark mb-2" style="white-space:pre-line; line-height:1.45; font-size:12px;">${esc(b.content)}</div>
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-1 border-top border-secondary-subtle">
              <span class="text-muted" style="font-size:10.5px;">
                <i class="bi bi-person-badge me-1"></i>${esc(b.author)} • <span class="font-monospace">${esc(b.timestamp)}</span>
              </span>
              ${b.hasRead
                ? `<span class="small fw-bold text-success" style="font-size:11px;"><i class="bi bi-check2-all me-1"></i>Đã nắm lúc ${esc(b.readAt)}</span>`
                : `<button type="button" class="btn btn-sm btn-success fw-bold py-1 px-3 shadow-sm" style="font-size:11.5px;" onclick="window.xacNhanDaDocBangTin('${safeId}', this)">
                     <i class="bi bi-check-circle-fill me-1"></i>Tôi đã nắm thông tin
                   </button>`}
            </div>
          </div>`;
      }).join('');
    } catch (e) {}
  };

  window.xacNhanDaDocBangTin = async function (broadcastId, btnEl) {
    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang xác nhận...'; }
    try {
      const res = await fetch(`${api()}/broadcasts/ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ broadcastId })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast(data.message || '✅ Đã xác nhận đọc bản tin!', 'success');
        window.taiBangTinChoRider(false);
      } else {
        toast('❌ ' + (data.message || 'Không thể xác nhận!'), 'danger');
        if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i>Tôi đã nắm thông tin'; }
      }
    } catch (e) {
      toast('❌ Lỗi kết nối máy chủ!', 'danger');
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i>Tôi đã nắm thông tin'; }
    }
  };

  function ensureModalBangTinStaffDOM() {
    if (document.getElementById('modalQuanLyBangTin')) return;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalQuanLyBangTin" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-xl modal-fullscreen-md-down modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius:16px;">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#0f172a,#1d4ed8);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-megaphone-fill text-warning me-2"></i>BẢNG TIN ĐIỀU PHỐI ĐẦU CA — THEO DÕI XÁC NHẬN ĐÃ ĐỌC</h6>
                <div class="small opacity-75" style="font-size:11px;">Ghim bản tin lên đầu app Rider, đẩy thông báo &amp; biết chính xác bao nhiêu Rider đã đọc / chưa đọc</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 bg-light">
              <!-- Form đăng bản tin mới -->
              <div class="card border-0 shadow-sm rounded-4 p-3 mb-3 bg-white">
                <div class="fw-bold text-primary small mb-2"><i class="bi bi-plus-circle-fill me-1"></i>ĐĂNG BẢN TIN GHIM MỚI</div>
                <div class="row g-2 mb-2">
                  <div class="col-12 col-md-6">
                    <input type="text" id="bcInputTitle" class="form-control form-control-sm fw-bold" maxlength="140" placeholder="Tiêu đề bản tin (VD: Đổi giờ COT2 hôm nay / Quy định quét HV mới...)">
                  </div>
                  <div class="col-4 col-md-2">
                    <select id="bcInputPriority" class="form-select form-select-sm fw-bold">
                      <option value="NORMAL">📢 Bình thường</option>
                      <option value="URGENT">🚨 Khẩn cấp</option>
                    </select>
                  </div>
                  <div class="col-4 col-md-2">
                    <select id="bcInputQuan" class="form-select form-select-sm">
                      <option value="ALL">Tất cả 5 Quận</option>
                      <option value="Quận 2">Quận 2</option>
                      <option value="Quận 4">Quận 4</option>
                      <option value="Quận 7">Quận 7</option>
                      <option value="Quận 9">Quận 9</option>
                      <option value="Bình Thạnh">Bình Thạnh</option>
                    </select>
                  </div>
                  <div class="col-4 col-md-2">
                    <select id="bcInputCa" class="form-select form-select-sm">
                      <option value="ALL">Cả 2 Ca</option>
                      <option value="COT 1">Ca COT 1</option>
                      <option value="COT 2">Ca COT 2</option>
                    </select>
                  </div>
                </div>
                <textarea id="bcInputContent" class="form-control form-control-sm mb-2" rows="3" maxlength="1500" placeholder="Nhập nội dung thông báo rõ ràng để Rider đọc xong bấm Xác nhận..."></textarea>
                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <div class="form-check small">
                    <input class="form-check-input" type="checkbox" id="bcInputPush" checked>
                    <label class="form-check-label fw-semibold text-dark" for="bcInputPush">Gửi kèm Thông báo đẩy (Push) tới điện thoại Rider mục tiêu</label>
                  </div>
                  <button type="button" class="btn btn-sm btn-primary fw-bold px-4" id="btnSubmitCreateBc" onclick="window.taoBangTinDieuPhoi()">
                    <i class="bi bi-send-fill me-1"></i>Ghim bản tin ngay
                  </button>
                </div>
              </div>

              <!-- Danh sách bản tin & tỷ lệ đã đọc -->
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="fw-bold text-dark small"><i class="bi bi-card-checklist text-success me-1"></i>DANH SÁCH BẢN TIN &amp; TỶ LỆ RIDER XÁC NHẬN</span>
                <button type="button" class="btn btn-xs btn-outline-primary bg-white fw-bold py-1 px-2" style="font-size:11px;" onclick="window.taiDanhSachBangTinStaff(true)">
                  <i class="bi bi-arrow-clockwise me-1"></i>Cập nhật tỷ lệ đọc
                </button>
              </div>
              <div id="wrapDanhSachBangTinStaff" class="d-flex flex-column gap-2">
                <div class="text-center py-4 text-muted">Đang tải danh sách bảng tin...</div>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(div.firstElementChild);
  }

  window.moModalQuanLyBangTin = function () {
    ensureModalBangTinStaffDOM();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalQuanLyBangTin')).show();
    window.taiDanhSachBangTinStaff(false);
  };

  window.taiDanhSachBangTinStaff = async function (force = false) {
    const wrap = document.getElementById('wrapDanhSachBangTinStaff');
    if (!wrap) return;
    try {
      const res = await fetch(`${api()}/broadcasts/active${force ? '?force=1' : ''}`, { credentials: 'same-origin', cache: 'no-cache' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi tải bảng tin');
      const list = data.data || [];
      window._kv2StaffBroadcasts = list;
      if (list.length === 0) {
        wrap.innerHTML = '<div class="card border-0 shadow-sm p-4 text-center text-muted">Chưa có bản tin nào. Hãy tạo bản tin đầu tiên ở khung phía trên!</div>';
        return;
      }
      wrap.innerHTML = list.map((b, idx) => {
        const isActive = b.status === 'ACTIVE';
        const safeId = esc(b.id).replace(/'/g, "\\'");
        const barCls = b.readPct >= 85 ? 'bg-success' : (b.readPct >= 50 ? 'bg-primary' : 'bg-warning');
        return `
          <div class="card border-0 shadow-sm rounded-4 p-3 bg-white" style="border-left: 4px solid ${isActive ? (b.priority === 'URGENT' ? '#dc2626' : '#2563eb') : '#94a3b8'} !important;">
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-1">
              <div class="d-flex flex-wrap align-items-center gap-1">
                <span class="badge ${isActive ? 'bg-success' : 'bg-secondary'}">${isActive ? '📌 Đang ghim' : 'Đã gỡ ghim'}</span>
                ${b.priority === 'URGENT' ? '<span class="badge bg-danger">🚨 Khẩn</span>' : ''}
                <span class="badge bg-light text-dark border">Phạm vi: ${esc(b.targetQuan === 'ALL' ? '5 Quận' : b.targetQuan)} • ${esc(b.targetCa === 'ALL' ? '2 Ca' : b.targetCa)}</span>
                <span class="fw-bold text-dark">${esc(b.title)}</span>
              </div>
              <span class="small text-muted font-monospace">${esc(b.author)} • ${esc(b.timestamp)}</span>
            </div>
            <div class="small text-dark bg-light rounded p-2 border mb-2" style="white-space:pre-line;">${esc(b.content)}</div>
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
              <div class="flex-grow-1" style="min-width:220px;">
                <div class="d-flex justify-content-between small fw-bold mb-1">
                  <span class="text-success">✅ Đã xác nhận: ${b.readCount} / ${b.targetCount} Rider (${b.readPct}%)</span>
                  <span class="text-danger">⏳ Chưa đọc: ${b.unreadCount}</span>
                </div>
                <div class="progress" style="height:8px; border-radius:99px;">
                  <div class="progress-bar ${barCls}" style="width:${b.readPct}%;"></div>
                </div>
              </div>
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-xs btn-outline-danger fw-bold py-1 px-2" style="font-size:11px;" onclick="window.copyDsChuaDocBangTin(${idx})">
                  <i class="bi bi-clipboard me-1"></i>Copy DS chưa đọc (${b.unreadCount})
                </button>
                <button type="button" class="btn btn-xs btn-outline-primary fw-bold py-1 px-2" style="font-size:11px;" onclick="document.getElementById('bcDetail_${idx}').classList.toggle('d-none')">
                  <i class="bi bi-people-fill me-1"></i>Xem chi tiết
                </button>
                <button type="button" class="btn btn-xs ${isActive ? 'btn-outline-secondary' : 'btn-outline-success'} fw-bold py-1 px-2" style="font-size:11px;" onclick="window.doiTrangThaiBangTin('${safeId}', '${isActive ? 'CLOSED' : 'ACTIVE'}')">
                  ${isActive ? 'Gỡ ghim' : 'Ghim lại'}
                </button>
              </div>
            </div>
            <div id="bcDetail_${idx}" class="d-none border-top pt-2">
              <div class="row g-2 small">
                <div class="col-12 col-md-6">
                  <div class="fw-bold text-danger mb-1">⏳ Chưa xác nhận (${b.unreadCount}):</div>
                  <div class="bg-light border rounded p-2" style="max-height:170px; overflow-y:auto;">
                    ${(b.unreadList || []).length === 0
                      ? '<span class="text-success fw-bold">🎉 100% Rider đã xác nhận!</span>'
                      : (b.unreadList || []).map(r => `<div>• <b>${esc(r.id)}</b> — ${esc(r.name)} <span class="text-muted">(${esc(r.ca)} • ${esc(r.quan)})</span></div>`).join('')}
                  </div>
                </div>
                <div class="col-12 col-md-6">
                  <div class="fw-bold text-success mb-1">✅ Đã xác nhận (${b.readCount}):</div>
                  <div class="bg-light border rounded p-2" style="max-height:170px; overflow-y:auto;">
                    ${(b.readList || []).length === 0
                      ? '<span class="text-muted">Chưa có Rider nào bấm xác nhận.</span>'
                      : (b.readList || []).map(r => `<div>• <b>${esc(r.id)}</b> — ${esc(r.name)} <span class="text-success font-monospace">(${esc(r.readAt)})</span></div>`).join('')}
                  </div>
                </div>
              </div>
            </div>
          </div>`;
      }).join('');
    } catch (err) {
      wrap.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  };

  window.copyDsChuaDocBangTin = function (idx) {
    const b = (window._kv2StaffBroadcasts || [])[idx];
    if (!b) return;
    const list = b.unreadList || [];
    if (list.length === 0) return toast('🎉 100% Rider đã xác nhận đọc bản tin này rồi!', 'success');
    const txt = [
      `📢 NHẮC XÁC NHẬN BẢN TIN: ${b.title}`,
      `⏳ Còn ${list.length}/${b.targetCount} anh em chưa bấm "Tôi đã nắm thông tin" trên Web KV2:`,
      ...list.slice(0, 60).map((r, i) => `${i + 1}. ${r.name} (${r.id}) - ${r.ca}${r.quan ? ' • ' + r.quan : ''}`),
      list.length > 60 ? `... và ${list.length - 60} Rider nữa.` : '',
      `👉 Vui lòng mở Web Điều Phối KV2 bấm xác nhận nhé!`
    ].filter(Boolean).join('\n');
    navigator.clipboard?.writeText(txt)
      .then(() => toast(`📋 Đã copy danh sách ${list.length} Rider chưa đọc để dán nhóm Zalo!`, 'success'))
      .catch(() => alert(txt));
  };

  window.taoBangTinDieuPhoi = async function () {
    const title = (document.getElementById('bcInputTitle')?.value || '').trim();
    const content = (document.getElementById('bcInputContent')?.value || '').trim();
    const priority = document.getElementById('bcInputPriority')?.value || 'NORMAL';
    const targetQuan = document.getElementById('bcInputQuan')?.value || 'ALL';
    const targetCa = document.getElementById('bcInputCa')?.value || 'ALL';
    const sendPush = Boolean(document.getElementById('bcInputPush')?.checked);
    if (title.length < 3 || content.length < 5) return toast('⚠️ Vui lòng nhập đầy đủ Tiêu đề và Nội dung bản tin!', 'warning');

    const btn = document.getElementById('btnSubmitCreateBc');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang ghim...'; }
    try {
      const res = await fetch(`${api()}/broadcasts/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ title, content, priority, targetQuan, targetCa, sendPush })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast(data.message, 'success');
        document.getElementById('bcInputTitle').value = '';
        document.getElementById('bcInputContent').value = '';
        window.taiDanhSachBangTinStaff(false);
        window.capNhatBadgeSmartOpsStaff();
      } else {
        toast('❌ ' + (data.message || 'Lỗi đăng bản tin!'), 'danger');
      }
    } catch (e) {
      toast('❌ Lỗi kết nối máy chủ!', 'danger');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-send-fill me-1"></i>Ghim bản tin ngay'; }
    }
  };

  window.doiTrangThaiBangTin = async function (id, status) {
    try {
      const res = await fetch(`${api()}/broadcasts/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ id, status })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast('✅ ' + data.message, 'success');
        window.taiDanhSachBangTinStaff(false);
        window.capNhatBadgeSmartOpsStaff();
      } else toast('❌ ' + (data.message || 'Lỗi cập nhật!'), 'danger');
    } catch (e) { toast('❌ Lỗi kết nối!', 'danger'); }
  };

  // =========================================================================
  // 2. ĐỔI NGÀY OFF 2 BÊN GIỮA 2 RIDER CÙNG PHƯỜNG (XÁC NHẬN 2 BÊN -> ADMIN DUYỆT)
  // =========================================================================
  window._kv2RiderSwapData = null;

  window.taiDoiOffHaiBenChoRider = async function (force = false) {
    const summaryEl = document.getElementById('riderSwapOffSummaryText');
    const incomingWrap = document.getElementById('riderSwapIncomingWrap');
    const badgeEl = document.getElementById('badgeRiderSwapIncoming');
    try {
      const res = await fetch(`${api()}/swap-off/list${force ? '?force=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) return;
      window._kv2RiderSwapData = data;
      const myId = String((window.currentUser || {}).id || '').trim();
      const swaps = data.swaps || [];
      const incoming = swaps.filter(s => s.status === 'Chờ đồng đội xác nhận' && (String(s.riderBId) === myId || s.isDemo));

      if (badgeEl) {
        badgeEl.innerText = String(incoming.length);
        badgeEl.classList.toggle('d-none', incoming.length === 0);
      }
      if (summaryEl) {
        summaryEl.innerText = incoming.length > 0
          ? `🔔 Có ${incoming.length} đề nghị đổi OFF cần xác nhận!`
          : `Đổi ngày OFF cùng nhóm ${data.nhomOff || ''} (2 bên đồng ý → Admin duyệt 1 chạm)`;
      }
      if (incomingWrap) {
        if (incoming.length === 0) {
          incomingWrap.innerHTML = '';
          incomingWrap.classList.add('d-none');
        } else {
          incomingWrap.classList.remove('d-none');
          incomingWrap.innerHTML = incoming.map(s => {
            const safeId = esc(s.id).replace(/'/g, "\\'");
            const demoHint = s.isDemo ? ' (Chế độ Test — bấm để giả lập đồng đội đồng ý)' : '';
            return `
              <div class="rounded-3 p-2 bg-warning-subtle border border-warning mt-2 small">
                <div class="fw-bold text-dark">🔁 ${esc(s.riderAName)} đề nghị đổi ngày OFF${demoHint}:</div>
                <div class="my-1">• ${esc(s.riderAName)} đi làm <b>${esc(s.dateA)}</b> ⇄ Bạn đi làm <b>${esc(s.dateB)}</b> &amp; nghỉ <b>${esc(s.dateA)}</b></div>
                <div class="text-muted mb-2" style="font-size:11px;">Lý do: ${esc(s.reason || '—')}</div>
                <div class="d-flex gap-2">
                  <button type="button" class="btn btn-xs btn-success fw-bold flex-fill py-1" onclick="window.phanHoiDoiOffHaiBen('${safeId}', 'ACCEPT')">✅ Đồng ý đổi</button>
                  <button type="button" class="btn btn-xs btn-outline-danger bg-white fw-bold flex-fill py-1" onclick="window.phanHoiDoiOffHaiBen('${safeId}', 'DECLINE')">❌ Từ chối</button>
                </div>
              </div>`;
          }).join('');
        }
      }
    } catch (e) {}
  };

  function ensureModalDoiOffRiderDOM() {
    if (document.getElementById('modalDoiOffHaiBenRider')) return;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalDoiOffHaiBenRider" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius:16px;">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#0d9488,#0284c7);">
              <h6 class="modal-title fw-bold mb-0"><i class="bi bi-arrow-left-right me-2"></i>ĐỔI NGÀY OFF VỚI ĐỒNG ĐỘI (2 BÊN)</h6>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3">
              <div class="alert alert-info py-2 px-3 small mb-3" style="border-radius:10px; line-height:1.4;">
                <b>Quy trình 3 bước giữ nguyên slot phường:</b><br>
                ① Bạn chọn đồng đội cùng phường &amp; 2 ngày đổi → ② Đồng đội nhận thông báo bấm <b>Đồng ý</b> → ③ Điều phối duyệt <b>1 chạm</b> cập nhật cả 2 người!
              </div>
              <div class="mb-2">
                <label class="form-label small fw-bold mb-1">1. Chọn đồng đội cùng nhóm (<span id="lblSwapMyGroup" class="text-primary">—</span>):</label>
                <select id="selSwapTeammate" class="form-select form-select-sm fw-bold" onchange="window.capNhatGoiYNgayCuaDongDoi()"></select>
              </div>
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <label class="form-label small fw-bold mb-1">2. Ngày OFF bạn nhường (DD/MM):</label>
                  <input type="text" id="inpSwapDateA" class="form-control form-control-sm font-monospace fw-bold" placeholder="VD: 25/12">
                  <div id="chipsMyOffDates" class="d-flex flex-wrap gap-1 mt-1"></div>
                </div>
                <div class="col-6">
                  <label class="form-label small fw-bold mb-1">3. Ngày OFF muốn đổi lấy (DD/MM):</label>
                  <input type="text" id="inpSwapDateB" class="form-control form-control-sm font-monospace fw-bold text-primary" placeholder="VD: 27/12">
                  <div id="chipsPeerOffDates" class="d-flex flex-wrap gap-1 mt-1"></div>
                </div>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold mb-1">4. Lý do đổi ngày:</label>
                <input type="text" id="inpSwapReason" class="form-control form-control-sm" maxlength="250" placeholder="VD: Em có việc gia đình hôm đó, đã trao đổi trước với bạn...">
              </div>
              <button type="button" class="btn btn-sm btn-primary w-100 fw-bold py-2 mb-3" id="btnSubmitSwapOff" onclick="window.guiDeNghiDoiOffHaiBen()">
                <i class="bi bi-send-fill me-1"></i>Gửi đề nghị đổi OFF cho đồng đội
              </button>

              <div class="border-top pt-2">
                <div class="fw-bold small text-dark mb-2"><i class="bi bi-clock-history text-primary me-1"></i>Lịch sử đổi OFF 2 bên của bạn:</div>
                <div id="wrapSwapHistoryRider" class="d-flex flex-column gap-2 small"></div>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(div.firstElementChild);
  }

  window.moModalDoiOffHaiBenRider = async function () {
    ensureModalDoiOffRiderDOM();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalDoiOffHaiBenRider')).show();
    await window.taiDoiOffHaiBenChoRider(true);
    const d = window._kv2RiderSwapData || {};
    const lblGrp = document.getElementById('lblSwapMyGroup');
    if (lblGrp) lblGrp.innerText = d.nhomOff || 'Chưa phân nhóm';

    const sel = document.getElementById('selSwapTeammate');
    const mates = d.teammates || [];
    if (sel) {
      sel.innerHTML = mates.length === 0
        ? '<option value="">Không tìm thấy đồng đội cùng phường</option>'
        : mates.map(m => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.id)})${m.offDates?.length ? ' • OFF: ' + m.offDates.map(x => x.dateStr).join(', ') : ''}</option>`).join('');
    }
    const myChips = document.getElementById('chipsMyOffDates');
    if (myChips) {
      myChips.innerHTML = (d.myOffDates || []).slice(0, 5).map(x =>
        `<button type="button" class="btn btn-xs btn-outline-secondary py-0 px-1 font-monospace" style="font-size:10px;" onclick="document.getElementById('inpSwapDateA').value='${esc(x.dateStr)}'">${esc(x.dateStr)}</button>`
      ).join('');
    }
    window.capNhatGoiYNgayCuaDongDoi();

    const histWrap = document.getElementById('wrapSwapHistoryRider');
    const swaps = d.swaps || [];
    if (histWrap) {
      histWrap.innerHTML = swaps.length === 0
        ? '<div class="text-muted text-center py-2">Chưa có đề nghị đổi OFF 2 bên nào.</div>'
        : swaps.map(s => {
            const stCls = s.status === 'Đã duyệt' ? 'bg-success' : (s.status.includes('từ chối') ? 'bg-danger' : (s.status === 'Chờ Admin duyệt' ? 'bg-primary' : 'bg-warning text-dark'));
            return `
              <div class="p-2 rounded border bg-light">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="badge ${stCls}">${esc(s.status)}</span>
                  <span class="text-muted font-monospace" style="font-size:10.5px;">${esc(s.timestamp)}</span>
                </div>
                <div><b>${esc(s.riderAName)}</b> (${esc(s.dateA)}) ⇄ <b>${esc(s.riderBName)}</b> (${esc(s.dateB)})</div>
              </div>`;
          }).join('');
    }
  };

  window.capNhatGoiYNgayCuaDongDoi = function () {
    const selId = document.getElementById('selSwapTeammate')?.value || '';
    const peer = ((window._kv2RiderSwapData?.teammates) || []).find(m => String(m.id) === String(selId));
    const chips = document.getElementById('chipsPeerOffDates');
    if (!chips) return;
    chips.innerHTML = (peer?.offDates || []).slice(0, 5).map(x =>
      `<button type="button" class="btn btn-xs btn-outline-primary py-0 px-1 font-monospace" style="font-size:10px;" onclick="document.getElementById('inpSwapDateB').value='${esc(x.dateStr)}'">${esc(x.dateStr)}</button>`
    ).join('');
  };

  window.guiDeNghiDoiOffHaiBen = async function () {
    const riderBId = document.getElementById('selSwapTeammate')?.value || '';
    const dateA = (document.getElementById('inpSwapDateA')?.value || '').trim();
    const dateB = (document.getElementById('inpSwapDateB')?.value || '').trim();
    const reason = (document.getElementById('inpSwapReason')?.value || '').trim();
    if (!riderBId || !dateA || !dateB) return toast('⚠️ Vui lòng chọn đồng đội và nhập đủ 2 ngày đổi (VD: 25/12 và 27/12)!', 'warning');

    const btn = document.getElementById('btnSubmitSwapOff');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi...'; }
    try {
      const res = await fetch(`${api()}/swap-off/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ riderBId, dateA, dateB, reason })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast(data.message, 'success');
        window.moModalDoiOffHaiBenRider();
      } else toast('❌ ' + (data.message || 'Không thể gửi đề nghị!'), 'danger');
    } catch (e) { toast('❌ Lỗi kết nối!', 'danger'); }
    finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-send-fill me-1"></i>Gửi đề nghị đổi OFF cho đồng đội'; }
    }
  };

  window.phanHoiDoiOffHaiBen = async function (id, decision) {
    try {
      const res = await fetch(`${api()}/swap-off/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ id, decision })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast(data.message, 'success');
        window.taiDoiOffHaiBenChoRider(true);
      } else toast('❌ ' + (data.message || 'Lỗi phản hồi!'), 'danger');
    } catch (e) { toast('❌ Lỗi kết nối!', 'danger'); }
  };

  function ensureModalAdminSwapDOM() {
    if (document.getElementById('modalAdminDuyetDoiOffHaiBen')) return;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalAdminDuyetDoiOffHaiBen" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-lg modal-fullscreen-md-down modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius:16px;">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#0f766e,#0369a1);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-arrow-left-right text-warning me-2"></i>DUYỆT ĐỔI NGÀY OFF 2 BÊN (CÙNG PHƯỜNG)</h6>
                <div class="small opacity-75" style="font-size:11px;">Chỉ hiện đơn 2 Rider đã tự đồng ý — Duyệt 1 chạm tự động điền cả 2 ô trên TỔNG QUAN RD &amp; Ops 1-2</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 bg-light" id="wrapAdminSwapOffList">
              <div class="text-center py-4 text-muted">Đang tải danh sách đổi OFF 2 bên...</div>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(div.firstElementChild);
  }

  window.moModalAdminDuyetDoiOffHaiBen = async function () {
    ensureModalAdminSwapDOM();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalAdminDuyetDoiOffHaiBen')).show();
    const wrap = document.getElementById('wrapAdminSwapOffList');
    try {
      const res = await fetch(`${api()}/swap-off/list?force=1`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      const list = data.data || [];
      if (list.length === 0) {
        wrap.innerHTML = '<div class="card border-0 shadow-sm p-4 text-center text-muted">Hiện chưa có đơn đổi ngày OFF 2 bên nào!</div>';
        return;
      }
      wrap.innerHTML = list.map(s => {
        const canApprove = s.status === 'Chờ Admin duyệt';
        const safeId = esc(s.id).replace(/'/g, "\\'");
        const stCls = s.status === 'Đã duyệt' ? 'bg-success' : (s.status.includes('từ chối') ? 'bg-danger' : (canApprove ? 'bg-primary' : 'bg-warning text-dark'));
        return `
          <div class="card border-0 shadow-sm rounded-4 p-3 mb-2 bg-white" style="border-left:4px solid ${canApprove ? '#2563eb' : '#cbd5e1'} !important;">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
              <div class="d-flex flex-wrap align-items-center gap-1">
                <span class="badge ${stCls}">${esc(s.status)}</span>
                ${s.isDemo ? '<span class="badge text-white" style="background:#7c3aed;">🧪 DEMO</span>' : ''}
                <span class="badge bg-light text-dark border">${esc(s.nhomOff)}</span>
              </div>
              <span class="small text-muted font-monospace">${esc(s.timestamp)}</span>
            </div>
            <div class="p-2 rounded bg-light border small mb-2">
              <div>• <b>${esc(s.riderAName)} (${esc(s.riderAId)})</b>: Bỏ OFF <b class="text-danger">${esc(s.dateA)}</b> → Nghỉ <b class="text-success">${esc(s.dateB)}</b></div>
              <div>• <b>${esc(s.riderBName)} (${esc(s.riderBId)})</b>: Bỏ OFF <b class="text-danger">${esc(s.dateB)}</b> → Nghỉ <b class="text-success">${esc(s.dateA)}</b></div>
              <div class="text-muted mt-1">Lý do: ${esc(s.reason || '—')}${s.peerActedAt ? ` • Đồng đội xác nhận lúc ${esc(s.peerActedAt)}` : ''}</div>
            </div>
            ${canApprove ? `
              <div class="d-flex justify-content-end gap-2">
                <button type="button" class="btn btn-sm btn-outline-danger fw-bold px-3" onclick="window.adminXuLyDoiOffHaiBen('${safeId}', 'REJECT', this)">✕ Từ chối</button>
                <button type="button" class="btn btn-sm btn-success fw-bold px-3" onclick="window.adminXuLyDoiOffHaiBen('${safeId}', 'APPROVE', this)">✅ Duyệt 1 chạm (Điền 4 ô 2 Sheet)</button>
              </div>
            ` : `
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div class="small text-muted">${s.adminBy ? `Xử lý bởi <b>${esc(s.adminBy)}</b> lúc ${esc(s.adminActedAt)}` : ''}</div>
                ${s.status === 'Đã duyệt' ? `<button type="button" class="btn btn-xs btn-outline-primary fw-bold py-1 px-2" style="font-size:11px;" onclick="window.adminResyncDoiOffHaiBen('${safeId}', this)" title="Ghi lại ngay 2 ô bỏ OFF &amp; 2 ô nhận OFF lên TỔNG QUAN RD và Ops 1-2"><i class="bi bi-arrow-repeat me-1"></i>Điền lại Sheet</button>` : ''}
              </div>
            `}
          </div>`;
      }).join('');
    } catch (e) {
      wrap.innerHTML = `<div class="alert alert-danger">Lỗi tải danh sách: ${esc(e.message)}</div>`;
    }
  };

  window.adminXuLyDoiOffHaiBen = async function (id, decision, btnEl) {
    let note = '';
    if (decision === 'REJECT') {
      note = prompt('Nhập lý do từ chối đơn đổi OFF 2 bên (tùy chọn):', '') || '';
    }
    const oldHtml = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang xử lý...';
    }
    try {
      const res = await fetch(`${api()}/swap-off/admin-approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ id, decision, note })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast(data.message, 'success');
        if (data.syncJobId && typeof window.theoDoiTienDoDongBoOffSheet === 'function') {
          window.theoDoiTienDoDongBoOffSheet(data.syncJobId);
        }
        window.moModalAdminDuyetDoiOffHaiBen();
        window.capNhatBadgeSmartOpsStaff();
        if (typeof window.loadRiderData === 'function') {
          window.loadRiderData(true).then(() => {
            if (document.getElementById('modalPreviewOffTuanSau')?.classList.contains('show') && typeof window.renderPreviewOffTuanSau === 'function') {
              window.renderPreviewOffTuanSau();
            }
          }).catch(() => {});
        }
      } else {
        toast('❌ ' + (data.message || 'Lỗi duyệt đơn!'), 'danger');
        if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = oldHtml; }
      }
    } catch (e) {
      toast('❌ Lỗi kết nối!', 'danger');
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = oldHtml; }
    }
  };

  window.adminResyncDoiOffHaiBen = async function (id, btnEl) {
    const oldHtml = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang điền Sheet...';
    }
    try {
      const res = await fetch(`${api()}/swap-off/resync-sheet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ id })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast(data.message, 'success');
        if (typeof window.loadRiderData === 'function') {
          window.loadRiderData(true).catch(() => {});
        }
      } else {
        toast('⚠️ ' + (data.message || 'Không thể điền lại Sheet!'), 'warning');
      }
    } catch (e) {
      toast('❌ Lỗi kết nối khi điền lại Sheet!', 'danger');
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = oldHtml; }
    }
  };

  // =========================================================================
  // 3. HỒ SƠ SỨC KHỎE RIDER — TỰ ĐỘNG CẢNH BÁO SỚM 14 NGÀY
  // =========================================================================
  window.riderHealthMap = {};
  window.riderHealthFilter = 'ALL';

  window.taiSucKhoeRiderSom = async function (force = false) {
    const u = window.currentUser || {};
    if (!u || String(u.role || '').toUpperCase() === 'RIDER') return;
    try {
      const res = await fetch(`${api()}/rider-health-summary${force ? '?force=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) return;
      window.riderHealthMap = data.byRiderId || {};
      const sm = data.summary || {};
      const elCrit = document.getElementById('cntHealthCritical');
      const elWatch = document.getElementById('cntHealthWatch');
      if (elCrit) elCrit.innerText = String(sm.criticalCount || 0);
      if (elWatch) elWatch.innerText = String(sm.watchCount || 0);
      const bar = document.getElementById('barRiderHealthFilterChips');
      if (bar) bar.classList.remove('d-none');
      if (typeof window.filterRiderData === 'function') window.filterRiderData();
    } catch (e) {}
  };

  window.setRiderHealthFilter = function (level) {
    window.riderHealthFilter = level || 'ALL';
    document.querySelectorAll('#barRiderHealthFilterChips .kv2-chip').forEach(btn => {
      btn.classList.toggle('is-active', btn.getAttribute('data-health') === window.riderHealthFilter);
    });
    if (typeof window.filterRiderData === 'function') window.filterRiderData();
  };

  window.getRiderHealthBadgeHtml = function (riderId) {
    const h = (window.riderHealthMap || {})[String(riderId || '').trim()];
    if (!h || h.level === 'HEALTHY') return '';
    const tip = esc((h.reasons || []).join(' • '));
    if (h.level === 'CRITICAL') {
      return ` <span class="badge bg-danger ms-1" style="font-size:9.5px;" title="${tip}">🔴 Cảnh báo (${h.score}đ)</span>`;
    }
    return ` <span class="badge bg-warning text-dark ms-1" style="font-size:9.5px;" title="${tip}">🟡 Theo dõi</span>`;
  };

  window.renderBannerSucKhoeTrongChiTietRider = function (riderId) {
    const h = (window.riderHealthMap || {})[String(riderId || '').trim()];
    if (!h) return '';
    const cls = h.level === 'CRITICAL'
      ? 'alert-danger border-danger'
      : (h.level === 'WATCH' ? 'alert-warning border-warning' : 'alert-success border-success');
    const icon = h.level === 'CRITICAL' ? '🚨' : (h.level === 'WATCH' ? '🟡' : '🟢');
    return `
      <div class="alert ${cls} py-2 px-3 mb-3 small" style="border-radius:12px;">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span class="fw-bold">${icon} Sức khỏe vận hành 14 ngày: ${esc(h.label)}</span>
          <span class="badge bg-dark font-monospace">Điểm ổn định: ${h.score}/100</span>
        </div>
        <div>${(h.reasons || []).length > 0 ? h.reasons.map(r => `<span class="badge bg-white text-dark border me-1 mb-1">${esc(r)}</span>`).join('') : '<span class="text-success fw-semibold">Không ghi nhận vi phạm hay OFF đột xuất trong 14 ngày gần nhất.</span>'}</div>
      </div>`;
  };

  // =========================================================================
  // 4. BÁO CÁO GIAO CA ZALO 1 CHẠM (COT 1 / COT 2 / TOÀN KV2)
  // =========================================================================
  function ensureModalBaoCaoZaloDOM() {
    if (document.getElementById('modalBaoCaoGiaoCaZalo')) return;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalBaoCaoGiaoCaZalo" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius:16px;">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#0f172a,#15803d);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-clipboard2-data-fill text-warning me-2"></i>BÁO CÁO GIAO CA ZALO 1 CHẠM — ĐIỀU PHỐI KV2</h6>
                <div class="small opacity-75" style="font-size:11px;">Tự động tổng hợp Quân số • Backup • Tiến độ giao • Tồn kho HV • Vi phạm từ dữ liệu Live</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 bg-light">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div class="d-flex flex-wrap gap-1" id="zaloCaChips">
                  <button type="button" class="kv2-chip chip-blue is-active" data-ca="ALL" onclick="window.taiBaoCaoGiaoCaZalo('ALL')">Toàn KV2</button>
                  <button type="button" class="kv2-chip chip-blue" data-ca="COT1" onclick="window.taiBaoCaoGiaoCaZalo('COT1')">Ca COT 1</button>
                  <button type="button" class="kv2-chip chip-amber" data-ca="COT2" onclick="window.taiBaoCaoGiaoCaZalo('COT2')">Ca COT 2</button>
                </div>
                <select id="selMocGiaoCaZalo" class="form-select form-select-sm fw-bold" style="width:auto;" onchange="window.taiBaoCaoGiaoCaZalo()">
                  <option value="LIVE">🕒 Thời điểm hiện tại</option>
                  <option value="14h00">📌 Mốc 14h00 (Chốt COT 1)</option>
                  <option value="18h30">📌 Mốc 18h30 (Chốt COT 2)</option>
                  <option value="22h45">📌 Mốc 22h45 (Chốt cuối ngày)</option>
                </select>
              </div>
              <div id="zaloKpiStrip" class="row g-2 mb-2"></div>
              <label class="form-label small fw-bold text-dark mb-1">Nội dung chuẩn Zalo (bạn có thể gõ thêm ghi chú trước khi copy):</label>
              <textarea id="txtBaoCaoGiaoCaZalo" class="form-control form-control-sm font-monospace bg-white" rows="13" style="font-size:12px; line-height:1.45;"></textarea>
            </div>
            <div class="modal-footer bg-white py-2 px-3 d-flex justify-content-between">
              <button type="button" class="btn btn-sm btn-outline-secondary fw-bold" onclick="window.taiBaoCaoGiaoCaZalo()">
                <i class="bi bi-arrow-clockwise me-1"></i>Làm mới số liệu
              </button>
              <button type="button" class="btn btn-sm btn-success fw-bold px-4" onclick="window.copyBaoCaoGiaoCaZalo()">
                <i class="bi bi-clipboard-check-fill me-1"></i>Copy dán thẳng nhóm Zalo
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(div.firstElementChild);
  }

  window._zaloReportCa = 'ALL';
  window.moModalBaoCaoGiaoCaZalo = function () {
    ensureModalBaoCaoZaloDOM();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalBaoCaoGiaoCaZalo')).show();
    window.taiBaoCaoGiaoCaZalo(window._zaloReportCa || 'ALL');
  };

  window.taiBaoCaoGiaoCaZalo = async function (caOverride) {
    if (caOverride) window._zaloReportCa = caOverride;
    const ca = window._zaloReportCa || 'ALL';
    const moc = document.getElementById('selMocGiaoCaZalo')?.value || 'LIVE';
    document.querySelectorAll('#zaloCaChips .kv2-chip').forEach(b => b.classList.toggle('is-active', b.getAttribute('data-ca') === ca));
    const ta = document.getElementById('txtBaoCaoGiaoCaZalo');
    const strip = document.getElementById('zaloKpiStrip');
    if (ta) ta.value = '⏳ Đang tổng hợp số liệu Live từ TỔNG QUAN RD, Hàng Hóa & Performance...';
    try {
      const res = await fetch(`${api()}/bao-cao-giao-ca-zalo?ca=${encodeURIComponent(ca)}&moc=${encodeURIComponent(moc)}&_t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi tạo báo cáo');
      if (ta) ta.value = data.zaloText || '';
      const s = data.stats || {};
      if (strip) {
        strip.innerHTML = `
          <div class="col-6 col-md-3"><div class="bg-white rounded-3 border p-2"><div class="small text-muted">Đi làm / OFF</div><div class="fw-bold text-primary">${s.totalWork} / <span class="text-danger">${s.totalOff}</span>${s.totalOffDx ? ` (${s.totalOffDx} ĐX)` : ''}</div></div></div>
          <div class="col-6 col-md-3"><div class="bg-white rounded-3 border p-2"><div class="small text-muted">Tiến độ giao (SCR)</div><div class="fw-bold text-success">${s.scrPct}% (${Number(s.tongDelivered || 0).toLocaleString('vi-VN')})</div></div></div>
          <div class="col-6 col-md-3"><div class="bg-white rounded-3 border p-2"><div class="small text-muted">Tồn kho / Đơn HV</div><div class="fw-bold text-danger">${Number(s.tonTong || 0).toLocaleString('vi-VN')} / ${s.tonHv} HV</div></div></div>
          <div class="col-6 col-md-3"><div class="bg-white rounded-3 border p-2"><div class="small text-muted">Vi phạm (NK / OH)</div><div class="fw-bold text-dark">${s.nkCount} NK • ${s.ohHighCount} OH</div></div></div>`;
      }
    } catch (e) {
      if (ta) ta.value = '❌ Lỗi tổng hợp báo cáo: ' + e.message;
    }
  };

  window.copyBaoCaoGiaoCaZalo = function () {
    const txt = document.getElementById('txtBaoCaoGiaoCaZalo')?.value || '';
    if (!txt || txt.startsWith('⏳')) return;
    navigator.clipboard?.writeText(txt)
      .then(() => toast('✅ Đã copy Báo cáo Giao ca! Bạn mở Zalo dán (Ctrl+V) gửi ngay nhé!', 'success'))
      .catch(() => alert(txt));
  };

  // =========================================================================
  // 5. ĐỒNG BỘ BADGE NHANH CHO STAFF (ĐỔI OFF 2 BÊN & BẢNG TIN)
  // =========================================================================
  window.capNhatBadgeSmartOpsStaff = async function () {
    const u = window.currentUser || {};
    if (!u || String(u.role || '').toUpperCase() === 'RIDER') return;
    try {
      const res = await fetch(`${api()}/staff/smart-badges`, { credentials: 'same-origin', cache: 'no-cache' });
      const data = await res.json();
      if (!res.ok || !data.success) return;
      const sw = Number(data.pendingSwapAdminCount || 0);
      ['badgeSwapOffAdminRibbon', 'badgeSwapOffCc'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.innerText = sw > 99 ? '99+' : String(sw);
        el.classList.toggle('d-none', sw <= 0);
      });
      const bc = Number(data.activeBroadcasts || 0);
      const elBc = document.getElementById('badgeBroadcastActiveCount');
      if (elBc) {
        elBc.innerText = String(bc);
        elBc.classList.toggle('d-none', bc <= 0);
      }
      if (String(u.role || '').toUpperCase() === 'SUPER_ADMIN') {
        window.capNhatBadgeHotStoreSidebar();
      }
    } catch (e) {}
  };

  // =========================================================================
  // 6. GIÁM SÁT & ĐỒNG BỘ HOT-STORE RAM + WAL NGAY TỪ SIDEBAR (CHỈ SUPER ADMIN)
  // =========================================================================
  window.capNhatBadgeHotStoreSidebar = async function () {
    const u = window.currentUser || {};
    if (!u || String(u.role || '').toUpperCase() !== 'SUPER_ADMIN') return;
    try {
      const res = await fetch(`${api()}/admin/hot-store/status?_t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) return;
      const pend = Number(data.hotStore?.pendingSyncCount || 0) + Number(data.offSync?.pendingCount || 0);
      const b = document.getElementById('badgeSbHotStorePending');
      if (b) {
        b.innerText = pend > 99 ? '99+' : String(pend);
        b.classList.toggle('d-none', pend <= 0);
      }
    } catch (e) {}
  };

  function ensureModalHotStoreDOM() {
    if (document.getElementById('modalHotStoreSuperAdmin')) return;
    const div = document.createElement('div');
    div.innerHTML = `
      <div class="modal fade" id="modalHotStoreSuperAdmin" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius:16px;">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#0f172a,#15803d);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-lightning-charge-fill text-warning me-2"></i>HOT-STORE RAM + WAL &amp; ĐỒNG BỘ GOOGLE SHEETS</h6>
                <div class="small opacity-75" style="font-size:11px;">Tầng dữ liệu nóng giúp đọc/ghi &lt; 5ms &amp; tự đẩy đồng bộ nền an toàn lên Google Sheets (Chỉ Super Admin)</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 bg-light" id="bodyModalHotStoreSuperAdmin">
              <div class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm text-success me-2"></span>Đang kiểm tra trạng thái Hot-Store...</div>
            </div>
            <div class="modal-footer bg-white py-2 px-3 d-flex flex-wrap justify-content-between gap-2">
              <button type="button" class="btn btn-sm btn-outline-secondary fw-bold" onclick="window.taiTrangThaiHotStoreModal()">
                <i class="bi bi-arrow-clockwise me-1"></i>Tải lại thông số
              </button>
              <button type="button" class="btn btn-sm btn-success fw-bold px-4" id="btnModalSyncHotStoreNow" onclick="window.dongBoHotStoreTuMainModal()">
                <i class="bi bi-cloud-arrow-up-fill me-1"></i>Đồng bộ Google Sheets ngay
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(div.firstElementChild);
  }

  window.moModalHotStoreSuperAdmin = function () {
    const u = window.currentUser || {};
    if (!u || String(u.role || '').toUpperCase() !== 'SUPER_ADMIN') {
      toast('⛔ Chỉ Super Admin mới có quyền xem bảng Hot-Store!', 'danger');
      return;
    }
    ensureModalHotStoreDOM();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalHotStoreSuperAdmin')).show();
    window.taiTrangThaiHotStoreModal();
  };

  window.taiTrangThaiHotStoreModal = async function () {
    const body = document.getElementById('bodyModalHotStoreSuperAdmin');
    if (!body) return;
    try {
      const res = await fetch(`${api()}/admin/hot-store/status?_t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Không thể tải trạng thái Hot-Store!');
      const h = data.hotStore || {};
      const o = data.offSync || {};
      const c = h.collections || {};
      const pendTotal = Number(h.pendingSyncCount || 0) + Number(o.pendingCount || 0);
      const upMin = Math.floor((Number(h.uptimeSec || 0)) / 60);
      const upStr = upMin >= 60 ? `${Math.floor(upMin / 60)}g ${upMin % 60}p` : `${upMin} phút`;

      body.innerHTML = `
        <div class="alert alert-success border-success py-2 px-3 mb-3 small d-flex flex-wrap justify-content-between align-items-center gap-2" style="border-radius:12px;">
          <div><i class="bi bi-cpu-fill me-1"></i><b>Động cơ:</b> ${esc(h.engine || 'RAM + WAL')}</div>
          <span class="badge bg-success">Uptime: ${esc(upStr)}</span>
        </div>

        <div class="row g-2 mb-3">
          <div class="col-6 col-md-3">
            <div class="bg-white rounded-3 border p-2 text-center h-100">
              <div class="small text-muted fw-bold">Lượt đọc RAM (&lt;5ms)</div>
              <div class="fs-4 fw-bold text-primary font-monospace">${Number(h.ramReads || 0).toLocaleString('vi-VN')}</div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="bg-white rounded-3 border p-2 text-center h-100">
              <div class="small text-muted fw-bold">Ghi Sheet nền OK</div>
              <div class="fs-4 fw-bold text-success font-monospace">${Number(h.sheetSyncSuccess || 0).toLocaleString('vi-VN')}</div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="bg-white rounded-3 border p-2 text-center h-100">
              <div class="small text-muted fw-bold">Đang chờ đẩy Sheet</div>
              <div class="fs-4 fw-bold ${pendTotal > 0 ? 'text-danger' : 'text-success'} font-monospace">${pendTotal}</div>
              <div class="text-muted" style="font-size:10px;">Hot: ${h.pendingSyncCount || 0} • OFF: ${o.pendingCount || 0}</div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="bg-white rounded-3 border p-2 text-center h-100">
              <div class="small text-muted fw-bold">Lỗi đồng bộ</div>
              <div class="fs-4 fw-bold ${Number(h.sheetSyncErrors || 0) > 0 ? 'text-warning' : 'text-secondary'} font-monospace">${Number(h.sheetSyncErrors || 0)}</div>
            </div>
          </div>
        </div>

        <div class="card border-0 shadow-sm rounded-3 p-3 bg-white mb-2 small">
          <div class="fw-bold text-dark mb-2"><i class="bi bi-database-fill-check text-success me-1"></i>Dữ liệu đang giữ nóng trong RAM:</div>
          <div class="d-flex flex-wrap gap-2">
            <span class="badge bg-primary-subtle text-primary border border-primary-subtle py-2 px-2">📢 Bảng tin: <b>${c.broadcasts || 0}</b></span>
            <span class="badge bg-success-subtle text-success border border-success-subtle py-2 px-2">✅ Xác nhận đã đọc: <b>${c.broadcastReads || 0}</b></span>
            <span class="badge bg-info-subtle text-dark border border-info-subtle py-2 px-2">🔁 Đổi OFF 2 bên: <b>${c.swapRequests || 0}</b></span>
          </div>
          <div class="mt-2 pt-2 border-top text-muted d-flex flex-wrap justify-content-between gap-2" style="font-size:11.5px;">
            <span>🕒 Đồng bộ Sheet gần nhất: <b class="text-dark font-monospace">${esc(h.lastSyncAt || '—')}</b></span>
            <span>📥 Tải từ Sheet gần nhất: <b class="text-dark font-monospace">${esc(h.lastHydrateAt || '—')}</b></span>
          </div>
          ${h.lastSyncError ? `<div class="alert alert-warning py-1 px-2 mt-2 mb-0 small">⚠️ Lỗi gần nhất: ${esc(h.lastSyncError)}</div>` : ''}
        </div>`;

      const b = document.getElementById('badgeSbHotStorePending');
      if (b) {
        b.innerText = pendTotal > 99 ? '99+' : String(pendTotal);
        b.classList.toggle('d-none', pendTotal <= 0);
      }
    } catch (e) {
      body.innerHTML = `<div class="alert alert-danger">${esc(e.message)}</div>`;
    }
  };

  window.dongBoHotStoreTuMainModal = async function () {
    const btn = document.getElementById('btnModalSyncHotStoreNow');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang đồng bộ lên Google Sheets...'; }
    try {
      const res = await fetch(`${api()}/admin/hot-store/sync`, { method: 'POST', credentials: 'same-origin' });
      const data = await res.json();
      if (res.ok && data.success) {
        toast(data.message || '✅ Đã đồng bộ Google Sheets xong!', 'success');
        window.taiTrangThaiHotStoreModal();
      } else {
        toast('❌ ' + (data.message || 'Lỗi đồng bộ Google Sheets!'), 'danger');
      }
    } catch (e) {
      toast('❌ Lỗi kết nối máy chủ!', 'danger');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-cloud-arrow-up-fill me-1"></i>Đồng bộ Google Sheets ngay'; }
    }
  };

  // =========================================================================
  // 7. QUẢN LÝ DATA GIỮ HÀNG QUA ĐÊM 22H (LÝ DO OH TIẾNG VIỆT + XUẤT BÁO CÁO EXCEL + GIẢI TRÌNH RIDER)
  // =========================================================================
  const ONHOLD_REASON_MAP_CLIENT = {
    '13': 'Người nhận từ chối nhận hàng',
    '160': 'Sai địa chỉ giao hàng',
    '169': 'Không liên hệ được người nhận',
    '170': 'Người nhận hẹn lại ngày giao',
    '172': 'Người nhận từ chối nhận hàng',
    '180': 'Thất lạc đơn',
    '184': 'Sai tuyến',
    '185': 'Không giao kịp',
    '187': 'Thời tiết xấu',
    '191': 'Đơn hàng ngưng giao',
    '232': 'Chờ nộp COD'
  };

  function giaiMaLyDoOhClient(rawVal) {
    const s = String(rawVal ?? '').trim();
    if (!s || s.toLowerCase() === 'normal') return { code: '', text: '', display: '' };
    if (ONHOLD_REASON_MAP_CLIENT[s]) {
      return { code: s, text: ONHOLD_REASON_MAP_CLIENT[s], display: `${s} - ${ONHOLD_REASON_MAP_CLIENT[s]}` };
    }
    const m = s.match(/^(\d{2,4})(?:\s*[-:•]\s*(.*))?$/);
    if (m) {
      const c = m[1];
      const txt = ONHOLD_REASON_MAP_CLIENT[c] || (m[2] || '').trim();
      if (txt) return { code: c, text: txt, display: `${c} - ${txt}` };
    }
    return { code: '', text: s, display: s };
  }
  window.giaiMaLyDoOhClient = giaiMaLyDoOhClient;

  window._kv2GhqdData = null;
  window._kv2GhqdLastFiltered = [];
  window._kv2RiderGhqdOrders = [];

  function ensureModalGhqdDOM() {
    if (document.getElementById('modalQuanLyGhqd22h')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalQuanLyGhqd22h" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-xl modal-fullscreen-lg-down modal-dialog-centered modal-dialog-scrollable" style="max-width: 1460px;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
            <div class="modal-header text-white py-2 px-3" style="background: linear-gradient(135deg, #0f172a, #9a3412);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-moon-stars-fill text-warning me-2"></i>THEO DÕI GIỮ HÀNG QUA ĐÊM 22H (DATA GHQĐ — CHỈ LỌC RIDER KV2)</h6>
                <div class="small opacity-75" id="lblGhqdAutoInfo" style="font-size:11px;">Tự động Export Delivering &amp; OnHold lúc 22:00 hằng ngày (đã lọc riêng Rider KV2) • Recheck SPX • Giải trình Rider &amp; Note FTE</div>
              </div>
              <div class="d-flex align-items-center gap-2 ms-auto">
                <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('ghqd22h', true)" title="Hướng dẫn quản lý GHQĐ 22h">?</button>
                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
              </div>
            </div>
            <div class="px-3 py-2 bg-white border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div class="d-flex flex-wrap align-items-center gap-2" id="ghqdKpiSummaryBar">
                <span class="badge bg-secondary">Đang tải dữ liệu...</span>
              </div>
              <div class="d-flex flex-wrap align-items-center gap-1">
                <button type="button" class="btn btn-sm btn-warning text-dark fw-bold shadow-sm" id="btnExportGhqdNow" onclick="window.chayExportGhqdTuWeb(this)">
                  <i class="bi bi-cloud-arrow-down-fill me-1"></i>Export GHQĐ ngay
                </button>
                <button type="button" class="btn btn-sm btn-primary fw-bold shadow-sm" id="btnRecheckGhqdNow" onclick="window.chayRecheckGhqdTuWeb(this)">
                  <i class="bi bi-search me-1"></i>Recheck trạng thái SPX
                </button>
                <button type="button" class="btn btn-sm btn-success fw-bold shadow-sm" id="btnExportReportGhqd" onclick="window.xuatFileBaoCaoGhqd(this)" title="Xuất file Excel (.xlsx) báo cáo GHQĐ gồm Chi tiết + Tổng hợp theo Rider">
                  <i class="bi bi-file-earmark-excel-fill me-1"></i>Xuất file báo cáo
                </button>
                <a id="linkOpenSheetGhqd" href="https://docs.google.com/spreadsheets/d/1fmRy9xPQhDFSVQyXCCuP9UsvbroaRMhuVLt4NGIR6Ts/edit?gid=466848728#gid=466848728" target="_blank" rel="noopener" class="btn btn-sm btn-outline-success fw-bold">
                  <i class="bi bi-file-earmark-spreadsheet me-1"></i>Mở Sheet
                </a>
              </div>
            </div>
            <div class="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center gap-2">
              <select id="selGhqdDate" class="form-select form-select-sm fw-bold border-primary text-primary" style="width: 145px;" onchange="window.renderBangGhqdModal()"></select>
              <select id="selGhqdStatus22" class="form-select form-select-sm fw-semibold" style="width: 135px;" onchange="window.renderBangGhqdModal()">
                <option value="ALL">Mọi TT 22h</option>
                <option value="Delivering">🚚 Delivering</option>
                <option value="OnHold">📦 OnHold</option>
              </select>
              <select id="selGhqdRecheckState" class="form-select form-select-sm fw-semibold" style="width: 180px;" onchange="window.renderBangGhqdModal()">
                <option value="ALL">Mọi KQ Recheck</option>
                <option value="STILL">⚠️ Vẫn GHQĐ</option>
                <option value="RESOLVED">✅ Đã đổi trạng thái</option>
                <option value="HV">🔥 Chỉ đơn HV</option>
                <option value="EXPLAINED">💬 Đã có giải trình RD</option>
                <option value="UNEXPLAINED">❗ Chưa giải trình RD</option>
              </select>
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="chkGhqdOnlyKv2" checked onchange="window.renderBangGhqdModal()">
                <label class="form-check-label small fw-bold text-primary" for="chkGhqdOnlyKv2">Chỉ Zone KV2 (Z2.)</label>
              </div>
              <input type="text" id="txtSearchGhqd" class="form-control form-control-sm flex-grow-1" style="min-width: 200px; max-width: 320px;" placeholder="🔍 Tìm mã đơn, Rider, Zone, lý do OH, giải trình..." oninput="window.renderBangGhqdModal()">
              <button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold py-1 px-2" onclick="window.taiDanhSachGhqdModal(true)">
                <i class="bi bi-arrow-clockwise"></i>
              </button>
            </div>
            <div class="modal-body p-0 bg-white">
              <div class="table-responsive" style="max-height: 60vh;">
                <table class="table table-sm table-hover align-middle mb-0" style="font-size: 12px;">
                  <thead class="table-dark sticky-top text-center" style="z-index: 4;">
                    <tr>
                      <th style="width:36px;">#</th>
                      <th class="text-start" style="min-width:142px;">Mã Đơn / HV</th>
                      <th class="text-start" style="min-width:118px;">Zone &amp; Phường</th>
                      <th class="text-start" style="min-width:148px;">Rider giữ đơn</th>
                      <th style="width:95px;">TT lúc 22h</th>
                      <th class="text-start" style="min-width:185px;">Giờ / Lý do OH (Chi tiết)</th>
                      <th class="text-start" style="min-width:160px;">Kết quả Recheck SPX</th>
                      <th class="text-start" style="min-width:195px;">💬 Giải trình của Rider</th>
                      <th class="text-start" style="min-width:225px;">📝 Note FTE theo dõi</th>
                    </tr>
                  </thead>
                  <tbody id="tbodyGhqd22h">
                    <tr><td colspan="9" class="text-center py-5 text-muted">Đang tải dữ liệu DATA GHQĐ...</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div class="modal-footer bg-light py-2 px-3 d-flex justify-content-between align-items-center">
              <div class="small text-muted" id="footerGhqd22h">Dữ liệu đồng bộ 2 chiều với tab DATA GHQĐ</div>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
  }

  window.moModalGhqd22h = function () {
    ensureModalGhqdDOM();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalQuanLyGhqd22h')).show();
    if (typeof window.kiemTraHuongDanMucFte === 'function') {
      setTimeout(() => window.kiemTraHuongDanMucFte('ghqd22h', false), 320);
    }
    window.taiDanhSachGhqdModal(false);
  };

  window.taiDanhSachGhqdModal = async function (force = false) {
    const tbody = document.getElementById('tbodyGhqd22h');
    if (tbody) tbody.innerHTML = '<tr><td colspan="9" class="text-center py-4 text-primary"><span class="spinner-border spinner-border-sm me-2"></span>Đang đọc dữ liệu DATA GHQĐ...</td></tr>';
    try {
      const res = await fetch(`${api()}/ghqd/list${force ? '?force=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Không tải được DATA GHQĐ');
      window._kv2GhqdData = data;
      const link = document.getElementById('linkOpenSheetGhqd');
      if (link && data.sheetUrl) link.href = data.sheetUrl;
      const lblAuto = document.getElementById('lblGhqdAutoInfo');
      if (lblAuto && data.autoStatus) {
        lblAuto.innerText = data.autoStatus.lastExportAt
          ? `${data.autoStatus.scheduleText} • Lần chốt gần nhất: ${data.autoStatus.lastExportAt}`
          : data.autoStatus.scheduleText;
      }
      const selDate = document.getElementById('selGhqdDate');
      if (selDate) {
        const prev = selDate.value;
        const dates = data.availableDates || [];
        if (dates.length === 0) {
          selDate.innerHTML = '<option value="">Chưa có ngày chốt</option>';
        } else {
          selDate.innerHTML = dates.map(d => `<option value="${esc(d)}">📅 ${esc(d)}</option>`).join('') + '<option value="ALL">Tất cả ngày</option>';
          if (prev && (prev === 'ALL' || dates.includes(prev))) selDate.value = prev;
        }
      }
      window.renderBangGhqdModal();
    } catch (err) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="text-center py-4 text-danger fw-bold">❌ ${esc(err.message)}</td></tr>`;
    }
  };

  window.renderBangGhqdModal = function () {
    const tbody = document.getElementById('tbodyGhqd22h');
    const kpiBar = document.getElementById('ghqdKpiSummaryBar');
    const footer = document.getElementById('footerGhqd22h');
    if (!tbody || !window._kv2GhqdData) return;

    const allItems = window._kv2GhqdData.items || [];
    const selDate = document.getElementById('selGhqdDate')?.value || '';
    const selSt22 = document.getElementById('selGhqdStatus22')?.value || 'ALL';
    const selRc = document.getElementById('selGhqdRecheckState')?.value || 'ALL';
    const onlyKv2 = Boolean(document.getElementById('chkGhqdOnlyKv2')?.checked);
    const kw = (document.getElementById('txtSearchGhqd')?.value || '').trim().toLowerCase();

    const dateScoped = allItems.filter(it => {
      if (selDate && selDate !== 'ALL' && it.ngayChot !== selDate) return false;
      if (onlyKv2 && !it.isKv2) return false;
      return true;
    });

    const delCnt = dateScoped.filter(it => it.status22h.toLowerCase() === 'delivering').length;
    const ohCnt = dateScoped.filter(it => it.status22h.toLowerCase() === 'onhold').length;
    const stillCnt = dateScoped.filter(it => it.stillGhqd).length;
    const resolvedCnt = dateScoped.length - stillCnt;
    const hvCnt = dateScoped.filter(it => it.highValue === 'YES').length;
    const expCnt = dateScoped.filter(it => Boolean(it.riderExplain)).length;
    const notedCnt = dateScoped.filter(it => Boolean(it.noteFte)).length;

    if (kpiBar) {
      kpiBar.innerHTML = `
        <span class="badge bg-dark">Tổng: ${dateScoped.length.toLocaleString('vi-VN')}</span>
        <span class="badge bg-danger">🚚 Delivering: ${delCnt}</span>
        <span class="badge bg-warning text-dark">📦 OnHold: ${ohCnt}</span>
        <span class="badge bg-danger-subtle text-danger border border-danger">⚠️ Vẫn GHQĐ: ${stillCnt}</span>
        <span class="badge bg-success-subtle text-success border border-success">✅ Đã đổi TT: ${resolvedCnt}</span>
        ${hvCnt > 0 ? `<span class="badge bg-danger">🔥 ${hvCnt} HV</span>` : ''}
        <span class="badge bg-primary-subtle text-primary border border-primary-subtle">💬 Giải trình RD: ${expCnt}</span>
        <span class="badge bg-info-subtle text-primary border border-info-subtle">📝 Đã Note: ${notedCnt}</span>`;
    }

    const filtered = dateScoped.filter(it => {
      const ohDec = giaiMaLyDoOhClient(it.onHoldReason);
      if (selSt22 !== 'ALL' && it.status22h.toLowerCase() !== selSt22.toLowerCase()) return false;
      if (selRc === 'STILL' && !it.stillGhqd) return false;
      if (selRc === 'RESOLVED' && it.stillGhqd) return false;
      if (selRc === 'HV' && it.highValue !== 'YES') return false;
      if (selRc === 'EXPLAINED' && !it.riderExplain) return false;
      if (selRc === 'UNEXPLAINED' && Boolean(it.riderExplain)) return false;
      if (kw) {
        const blob = `${it.orderId} ${it.zoneId} ${it.wardName} ${it.driverId} ${it.driverName} ${it.onHoldReason} ${ohDec.display} ${it.riderExplain || ''} ${it.noteFte} ${it.recheckStatus}`.toLowerCase();
        if (!blob.includes(kw)) return false;
      }
      return true;
    });
    window._kv2GhqdLastFiltered = filtered;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="text-center py-5 text-muted">
        ${allItems.length === 0
          ? 'Chưa có dữ liệu trên tab <b>DATA GHQĐ</b>. Bấm <b>Export GHQĐ ngay</b> hoặc đợi hệ thống tự động chạy lúc <b>22:00</b>!'
          : 'Không có đơn hàng nào khớp bộ lọc hiện tại (thử tắt <b>Chỉ Zone KV2</b> để xem toàn trạm 52-HCM SDD-01 Hub).'}
      </td></tr>`;
      if (footer) footer.innerText = `Hiển thị 0 / ${dateScoped.length} đơn`;
      return;
    }

    const MAX_RENDER = 300;
    const shown = filtered.slice(0, MAX_RENDER);
    tbody.innerHTML = shown.map((it, idx) => {
      const isDel = it.status22h.toLowerCase() === 'delivering';
      const stBadge = isDel
        ? '<span class="badge bg-danger">Delivering</span>'
        : '<span class="badge bg-warning text-dark">OnHold</span>';
      const rcBadgeCls = it.stillGhqd ? 'bg-danger-subtle text-danger border border-danger-subtle' : 'bg-success-subtle text-success border border-success-subtle';
      const safeOrderJs = esc(it.orderId).replace(/'/g, "\\'");
      const safeDateJs = esc(it.ngayChot).replace(/'/g, "\\'");
      const noteInputId = `ghqdNoteInp_${idx}`;
      const ohDec = giaiMaLyDoOhClient(it.onHoldReason);
      const ohHtml = ohDec.text
        ? `<div class="text-danger fw-semibold mt-1" style="line-height:1.3;">${ohDec.code ? `<span class="badge bg-danger-subtle text-danger border border-danger-subtle font-monospace me-1" style="font-size:10px;">${esc(ohDec.code)}</span>` : ''}${esc(ohDec.text)}</div>`
        : '';
      const explainHtml = it.riderExplain
        ? `<div class="p-1 px-2 rounded-3 bg-primary-subtle border border-primary-subtle text-dark" style="font-size:11px; line-height:1.35;">
             <div class="fw-semibold">${esc(it.riderExplain)}</div>
             ${it.riderExplainAt ? `<div class="text-primary font-monospace mt-1" style="font-size:9.5px;">🕒 ${esc(it.riderExplainAt)}</div>` : ''}
           </div>`
        : (it.stillGhqd
            ? '<span class="badge bg-warning-subtle text-dark border border-warning-subtle" style="font-size:10px;">⏳ Chưa giải trình</span>'
            : '<span class="text-muted small">—</span>');

      return `
        <tr class="${it.stillGhqd ? '' : 'table-success bg-opacity-25'}">
          <td class="text-center text-muted small">${idx + 1}</td>
          <td class="text-start">
            <div class="font-monospace fw-bold text-primary">
              <a href="${esc(window.kv2SpxOrderDetailUrl(it.orderId))}" target="_blank" rel="noopener" class="text-decoration-none" title="Mở thẳng chi tiết đơn ${esc(it.orderId)} trên SPX">${esc(it.orderId)} <i class="bi bi-box-arrow-up-right" style="font-size:10px;"></i></a>
            </div>
            <div class="d-flex gap-1 mt-1">
              ${it.highValue === 'YES' ? '<span class="badge bg-danger" style="font-size:9.5px;">🔥 HV</span>' : ''}
              <span class="badge bg-light text-muted border" style="font-size:9.5px;">${esc(it.ngayChot)}</span>
            </div>
          </td>
          <td class="text-start">
            <div class="fw-bold font-monospace ${it.isKv2 ? 'text-primary' : 'text-secondary'}">${esc(it.zoneId || '—')}</div>
            <div class="small text-muted">${esc(it.wardName || '')}</div>
          </td>
          <td class="text-start">
            <div class="fw-bold text-dark">${esc(it.driverName || 'Chưa gán Rider')}</div>
            ${it.driverId ? `<div class="small text-muted font-monospace">ID: ${esc(it.driverId)}</div>` : ''}
          </td>
          <td class="text-center">${stBadge}</td>
          <td class="text-start small">
            ${it.deliveringTime ? `<div>🚚 <span class="font-monospace">${esc(it.deliveringTime.slice(5, 16))}</span></div>` : ''}
            ${it.onHoldTime ? `<div>📦 <span class="font-monospace">${esc(it.onHoldTime.slice(5, 16))}</span></div>` : ''}
            ${ohHtml}
          </td>
          <td class="text-start">
            <span class="badge ${rcBadgeCls} text-wrap text-start" style="font-size:10.5px;">${esc(it.recheckResult || it.recheckStatus || 'Chưa Recheck')}</span>
            ${it.recheckTime ? `<div class="text-muted font-monospace mt-1" style="font-size:10px;">🕒 ${esc(it.recheckTime)}</div>` : ''}
          </td>
          <td class="text-start">${explainHtml}</td>
          <td class="text-start">
            <div class="input-group input-group-sm">
              <input type="text" id="${noteInputId}" class="form-control form-control-sm" value="${esc(it.noteFte)}" placeholder="Nhập ghi chú FTE theo dõi..." onkeydown="if(event.key==='Enter'){ event.preventDefault(); window.luuNoteGhqd('${safeOrderJs}','${safeDateJs}','${noteInputId}',this.nextElementSibling); }">
              <button type="button" class="btn btn-outline-primary fw-bold" title="Lưu Note lên Sheet DATA GHQĐ" onclick="window.luuNoteGhqd('${safeOrderJs}','${safeDateJs}','${noteInputId}',this)">
                <i class="bi bi-floppy-fill"></i>
              </button>
            </div>
            ${it.noteBy ? `<div class="text-muted mt-1" style="font-size:10px;"><i class="bi bi-person-check me-1"></i>${esc(it.noteBy)}</div>` : ''}
          </td>
        </tr>`;
    }).join('');

    if (footer) {
      footer.innerHTML = `Hiển thị <b>${shown.length}</b> / <b>${filtered.length}</b> đơn khớp lọc (tổng <b>${dateScoped.length}</b> đơn trong ngày)${filtered.length > MAX_RENDER ? ' • Dùng ô tìm kiếm để lọc nhanh hơn' : ''}`;
    }
  };

  // XUẤT FILE BÁO CÁO GHQĐ (.XLSX 2 SHEET: CHI TIẾT + TỔNG HỢP THEO RIDER)
  window.xuatFileBaoCaoGhqd = async function (btnEl) {
    const rows = Array.isArray(window._kv2GhqdLastFiltered) ? window._kv2GhqdLastFiltered : [];
    if (rows.length === 0) {
      return toast('⚠️ Không có đơn GHQĐ nào trong bộ lọc hiện tại để xuất báo cáo!', 'warning');
    }
    const selDate = document.getElementById('selGhqdDate')?.value || 'TatCa';
    const selRc = document.getElementById('selGhqdRecheckState')?.value || 'ALL';
    const dateSlug = selDate.replace(/[^0-9A-Za-z]/g, '-');
    const suffix = selRc === 'STILL' ? 'VanGHQD' : (selRc === 'RESOLVED' ? 'DaDoiTT' : (selRc === 'HV' ? 'HV' : 'TatCa'));
    const fileName = `Bao_Cao_GHQD_KV2_${dateSlug}_${suffix}.xlsx`;

    const origHtml = btnEl ? btnEl.innerHTML : '';
    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang xuất...'; }

    try {
      const detailData = rows.map((it, i) => {
        const oh = giaiMaLyDoOhClient(it.onHoldReason);
        return {
          'STT': i + 1,
          'Ngày Chốt': it.ngayChot || '',
          'Mã Đơn': it.orderId || '',
          'High Value': it.highValue === 'YES' ? 'HV' : '',
          'Zone ID': it.zoneId || '',
          'Phường': it.wardName || '',
          'Mã Rider': it.driverId || '',
          'Tên Rider': it.driverName || '',
          'TT Lúc 22h': it.status22h || '',
          'Giờ Delivering': it.deliveringTime || '',
          'Giờ OnHold': it.onHoldTime || '',
          'Mã Lý Do OH': oh.code || '',
          'Lý Do OnHold (Chi tiết)': oh.text || it.onHoldReason || '',
          'TT Recheck SPX': it.recheckStatus || '',
          'Kết Quả Recheck': it.recheckResult || '',
          'Giờ Recheck': it.recheckTime || '',
          'Giải Trình Rider': it.riderExplain || '',
          'Giờ Giải Trình': it.riderExplainAt || '',
          'Note FTE Theo Dõi': it.noteFte || '',
          'FTE Cập Nhật': it.noteBy || ''
        };
      });

      // Tổng hợp theo từng Rider
      const byRider = new Map();
      rows.forEach(it => {
        const key = (it.driverId || it.driverName || 'CHUA_GAN').toUpperCase();
        if (!byRider.has(key)) {
          byRider.set(key, {
            driverId: it.driverId || '',
            driverName: it.driverName || 'Chưa gán Rider',
            zones: new Set(),
            total: 0,
            still: 0,
            resolved: 0,
            hv: 0,
            explained: 0,
            reasons: new Map()
          });
        }
        const g = byRider.get(key);
        if (it.zoneId) g.zones.add(it.zoneId);
        g.total++;
        if (it.stillGhqd) g.still++;
        else g.resolved++;
        if (it.highValue === 'YES') g.hv++;
        if (it.riderExplain) g.explained++;
        const oh = giaiMaLyDoOhClient(it.onHoldReason);
        const rTxt = oh.text || (it.status22h || 'Khác');
        g.reasons.set(rTxt, (g.reasons.get(rTxt) || 0) + 1);
      });

      const summaryData = Array.from(byRider.values())
        .sort((a, b) => b.still - a.still || b.total - a.total)
        .map((g, idx) => ({
          'STT': idx + 1,
          'Mã Rider': g.driverId,
          'Tên Rider': g.driverName,
          'Zone': Array.from(g.zones).join(', '),
          'Tổng Đơn GHQĐ': g.total,
          'Vẫn GHQĐ': g.still,
          'Đã Đổi TT': g.resolved,
          'Đơn HV': g.hv,
          'Đã Giải Trình': g.explained,
          'Chưa Giải Trình': Math.max(0, g.still - g.explained),
          'Tổng Hợp Lý Do OH': Array.from(g.reasons.entries()).map(([k, v]) => `${k} (${v})`).join('; ')
        }));

      let exportedXlsx = false;
      try {
        if (typeof window.ensureXlsxLoaded === 'function') await window.ensureXlsxLoaded();
        if (typeof window.XLSX !== 'undefined') {
          const wb = window.XLSX.utils.book_new();
          const ws1 = window.XLSX.utils.json_to_sheet(detailData);
          ws1['!cols'] = [
            { wch: 5 }, { wch: 12 }, { wch: 19 }, { wch: 6 }, { wch: 14 }, { wch: 18 },
            { wch: 10 }, { wch: 22 }, { wch: 11 }, { wch: 18 }, { wch: 18 }, { wch: 10 },
            { wch: 30 }, { wch: 16 }, { wch: 24 }, { wch: 18 }, { wch: 32 }, { wch: 14 },
            { wch: 28 }, { wch: 20 }
          ];
          const ws2 = window.XLSX.utils.json_to_sheet(summaryData);
          ws2['!cols'] = [
            { wch: 5 }, { wch: 11 }, { wch: 24 }, { wch: 18 }, { wch: 14 },
            { wch: 10 }, { wch: 10 }, { wch: 9 }, { wch: 13 }, { wch: 15 }, { wch: 42 }
          ];
          window.XLSX.utils.book_append_sheet(wb, ws1, 'Chi_Tiet_GHQD');
          window.XLSX.utils.book_append_sheet(wb, ws2, 'Tong_Hop_Rider');
          window.XLSX.writeFile(wb, fileName);
          exportedXlsx = true;
        }
      } catch (xErr) {
        console.warn('Fallback CSV GHQĐ:', xErr);
      }

      if (!exportedXlsx) {
        const headers = Object.keys(detailData[0]);
        const csvLines = [
          headers.join(','),
          ...detailData.map(row => headers.map(h => `"${String(row[h] ?? '').replace(/"/g, '""')}"`).join(','))
        ];
        const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fileName.replace(/\.xlsx$/, '.csv');
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      }
      toast(`📥 Đã xuất file báo cáo GHQĐ (${rows.length} đơn • ${summaryData.length} Rider) thành công!`, 'success');
    } catch (e) {
      toast('❌ Lỗi xuất file báo cáo: ' + e.message, 'danger');
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = origHtml; }
    }
  };

  // =========================================================================
  // 7B. CẢNH BÁO GHQĐ TRÊN APP RIDER + GỬI GIẢI TRÌNH LÊN WEB ĐIỀU PHỐI
  // =========================================================================
  function ensureModalGiaiTrinhGhqdRiderDOM() {
    if (document.getElementById('modalGiaiTrinhGhqdRider')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalGiaiTrinhGhqdRider" tabindex="-1" aria-hidden="true" style="z-index: 1115;">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content border-0 shadow-lg overflow-hidden" style="border-radius: 16px;">
            <div class="modal-header text-white py-2 px-3" style="background: linear-gradient(135deg, #b91c1c, #ea580c);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-chat-square-text-fill text-warning me-2"></i>GIẢI TRÌNH ĐƠN GIỮ HÀNG QUA ĐÊM</h6>
                <div class="small opacity-85" style="font-size:11px;">Giải trình gửi trực tiếp lên Web Điều Phối KV2 &amp; Sheet DATA GHQĐ</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 bg-light">
              <div id="boxInfoDonGiaiTrinhGhqd" class="bg-white border rounded-3 p-2 px-3 mb-2 small shadow-sm"></div>
              <div class="small fw-bold text-dark mb-1">Chọn nhanh lý do thường gặp (chạm để điền):</div>
              <div class="d-flex flex-wrap gap-1 mb-2">
                <button type="button" class="btn btn-xs btn-outline-primary bg-white py-1 px-2" style="font-size:10.5px;" onclick="window.dienNhanhGiaiTrinhGhqd('Khách hẹn sáng nay giao lại, em đang đi giao trong ca sáng')">📞 Khách hẹn giao sáng nay</button>
                <button type="button" class="btn btn-xs btn-outline-success bg-white py-1 px-2" style="font-size:10.5px;" onclick="window.dienNhanhGiaiTrinhGhqd('Đã mang hàng về kho bàn giao lại cho FTE đầu ca')">🏢 Đã bàn giao về kho</button>
                <button type="button" class="btn btn-xs btn-outline-danger bg-white py-1 px-2" style="font-size:10.5px;" onclick="window.dienNhanhGiaiTrinhGhqd('Khách từ chối nhận hàng, chờ FTE xử lý hoàn/Return tại kho')">↩️ Khách từ chối / chờ Return</button>
                <button type="button" class="btn btn-xs btn-outline-secondary bg-white py-1 px-2" style="font-size:10.5px;" onclick="window.dienNhanhGiaiTrinhGhqd('Không liên hệ được khách hôm qua, đã gọi lại xác nhận hôm nay')">📵 Gọi lại khách hôm nay</button>
              </div>
              <div class="mb-2">
                <label class="form-label fw-bold small text-dark mb-1">Nội dung giải trình chi tiết <span class="text-danger">*</span></label>
                <textarea id="txtRiderGiaiTrinhGhqd" class="form-control form-control-sm" rows="3" maxlength="500" placeholder="Ghi rõ tình trạng hiện tại của đơn hàng (VD: Đang ở đâu, đã trả kho lúc mấy giờ, hẹn khách giao lại mấy giờ...)"></textarea>
              </div>
              <input type="hidden" id="hdnGhqdOrderId">
              <input type="hidden" id="hdnGhqdNgayChot">
            </div>
            <div class="modal-footer bg-white py-2 px-3 d-flex justify-content-between">
              <button type="button" class="btn btn-sm btn-secondary fw-bold" data-bs-dismiss="modal">Đóng</button>
              <button type="button" class="btn btn-sm btn-danger fw-bold px-4 shadow-sm" id="btnSubmitGiaiTrinhGhqd" onclick="window.guiGiaiTrinhGhqdRider()">
                <i class="bi bi-send-fill me-1"></i>Gửi giải trình lên Web
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
  }

  window.dienNhanhGiaiTrinhGhqd = function (txt) {
    const el = document.getElementById('txtRiderGiaiTrinhGhqd');
    if (el) { el.value = txt; el.focus(); }
  };

  window.moModalGiaiTrinhGhqdRider = function (idx) {
    const it = (window._kv2RiderGhqdOrders || [])[idx];
    if (!it) return;
    ensureModalGiaiTrinhGhqdRiderDOM();
    const oh = giaiMaLyDoOhClient(it.onHoldReason);
    document.getElementById('hdnGhqdOrderId').value = it.orderId || '';
    document.getElementById('hdnGhqdNgayChot').value = it.ngayChot || '';
    document.getElementById('txtRiderGiaiTrinhGhqd').value = it.riderExplain || '';
    const infoEl = document.getElementById('boxInfoDonGiaiTrinhGhqd');
    if (infoEl) {
      infoEl.innerHTML = `
        <div class="d-flex justify-content-between align-items-center gap-2">
          <span class="font-monospace fw-bold text-primary" style="user-select:none;">${esc(it.orderId)}</span>
          <div class="d-flex gap-1">
            ${it.highValue === 'YES' ? '<span class="badge bg-danger">🔥 HV</span>' : ''}
            <span class="badge ${it.status22h.toLowerCase() === 'delivering' ? 'bg-danger' : 'bg-warning text-dark'}">${esc(it.status22h)}</span>
          </div>
        </div>
        <div class="text-muted mt-1" style="font-size:11px;">📍 Zone: <b>${esc(it.zoneId || '—')}</b> • Chốt 22h ngày <b>${esc(it.ngayChot)}</b></div>
        ${oh.text ? `<div class="text-danger fw-semibold mt-1" style="font-size:11.5px;">📌 Lý do OH: <b>${esc(oh.display)}</b></div>` : ''}
        <div class="mt-1"><span class="badge ${it.stillGhqd ? 'bg-danger-subtle text-danger border border-danger-subtle' : 'bg-success-subtle text-success border border-success-subtle'}">${esc(it.recheckResult || it.recheckStatus || 'Chờ Recheck')}</span></div>`;
    }
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalGiaiTrinhGhqdRider')).show();
  };

  window.guiGiaiTrinhGhqdRider = async function () {
    const orderId = (document.getElementById('hdnGhqdOrderId')?.value || '').trim();
    const ngayChot = (document.getElementById('hdnGhqdNgayChot')?.value || '').trim();
    const explanation = (document.getElementById('txtRiderGiaiTrinhGhqd')?.value || '').trim();
    if (explanation.length < 5) return toast('⚠️ Vui lòng ghi rõ giải trình (tối thiểu 5 ký tự)!', 'warning');

    const btn = document.getElementById('btnSubmitGiaiTrinhGhqd');
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi...'; }
    try {
      const res = await fetch(`${api()}/ghqd/rider-explain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ orderId, ngayChot, explanation })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi gửi giải trình');
      toast(data.message || '✅ Đã gửi giải trình lên Web!', 'success');
      bootstrap.Modal.getInstance(document.getElementById('modalGiaiTrinhGhqdRider'))?.hide();
      await window.taiCanhBaoGhqdChoRider(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
  };

  window.taiCanhBaoGhqdChoRider = async function (force = false) {
    const wrap = document.getElementById('boxCanhBaoGhqdRider');
    if (!wrap) return;
    try {
      const res = await fetch(`${api()}/ghqd/my-orders${force ? '?force=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) return;
      const rawList = Array.isArray(data.orders) ? data.orders : [];
      // Lọc chặt: đơn đã rời hub hoặc đã đổi trạng thái KHÔNG báo về Rider nữa!
      const list = rawList.filter(o => {
        if (!o || o.stillGhqd !== true) return false;
        const rc = `${o.recheckResult || ''} ${o.recheckStatus || ''}`.toLowerCase();
        return !(rc.includes('đã rời trạm') || rc.includes('da roi tram') || rc.includes('đã đổi') || rc.includes('delivered') || rc.includes('lmhub_received') || rc.includes('fmhub_received'));
      });
      window._kv2RiderGhqdOrders = list;

      if (list.length === 0) {
        wrap.innerHTML = '';
        wrap.classList.add('d-none');
        return;
      }

      const stillCnt = list.filter(x => x.stillGhqd).length;
      const unexpCnt = list.filter(x => x.stillGhqd && !x.riderExplain).length;
      const hvCnt = list.filter(x => x.highValue === 'YES').length;

      wrap.classList.remove('d-none');
      wrap.innerHTML = `
        <div class="rounded-4 p-2 px-3 shadow-sm" style="background: linear-gradient(135deg, #fff1f2 0%, #ffedd5 100%); border: 1.5px solid #dc2626;">
          <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
            <div class="fw-bold text-danger d-flex align-items-center gap-1" style="font-size:12.5px;">
              <i class="bi bi-moon-stars-fill"></i>
              <span>CẢNH BÁO GIỮ HÀNG QUA ĐÊM (${list.length} đơn)</span>
            </div>
            <div class="d-flex gap-1 flex-shrink-0">
              ${stillCnt > 0 ? `<span class="badge bg-danger" style="font-size:9.5px;">⚠️ ${stillCnt} Vẫn GHQĐ</span>` : '<span class="badge bg-success" style="font-size:9.5px;">✅ Đã xử lý</span>'}
              ${hvCnt > 0 ? `<span class="badge bg-dark" style="font-size:9.5px;">🔥 ${hvCnt} HV</span>` : ''}
            </div>
          </div>
          <div class="text-dark mb-2" style="font-size:11px; line-height:1.35;">
            ${unexpCnt > 0
              ? `⚠️ Bạn còn <b class="text-danger">${unexpCnt} đơn chưa giải trình</b>. Vui lòng bấm <b>Giải trình ngay</b> để báo tình trạng đơn lên Điều Phối KV2!`
              : '✅ Bạn đã gửi giải trình cho các đơn GHQĐ — điều phối đang theo dõi trên Web!'}
          </div>
          <div class="d-flex flex-column gap-2">
            ${list.map((it, idx) => {
              const oh = giaiMaLyDoOhClient(it.onHoldReason);
              return `
                <div class="bg-white rounded-3 p-2 border ${it.stillGhqd ? 'border-danger-subtle' : 'border-success-subtle'}">
                  <div class="d-flex justify-content-between align-items-center gap-1">
                    <span class="font-monospace fw-bold text-primary" style="font-size:11.5px; user-select:none;">${esc(it.orderId)}</span>
                    <div class="d-flex gap-1 flex-shrink-0">
                      ${it.highValue === 'YES' ? '<span class="badge bg-danger" style="font-size:9px;">🔥 HV</span>' : ''}
                      <span class="badge ${it.stillGhqd ? 'bg-danger-subtle text-danger border border-danger-subtle' : 'bg-success-subtle text-success border border-success-subtle'}" style="font-size:9px;">${esc(it.recheckResult || it.status22h)}</span>
                    </div>
                  </div>
                  ${oh.text ? `<div class="text-danger fw-semibold mt-1" style="font-size:10.5px;">📌 ${esc(oh.display)}</div>` : ''}
                  ${it.riderExplain
                    ? `<div class="mt-1 p-1 px-2 rounded bg-success-subtle border border-success-subtle d-flex justify-content-between align-items-center gap-2" style="font-size:10.5px;">
                         <div class="text-dark"><b>✅ Giải trình (${esc(it.riderExplainAt)}):</b> ${esc(it.riderExplain)}</div>
                         <button type="button" class="btn btn-xs btn-outline-success bg-white py-0 px-2 flex-shrink-0 fw-bold" style="font-size:10px;" onclick="window.moModalGiaiTrinhGhqdRider(${idx})">✏️ Sửa</button>
                       </div>`
                    : `<div class="mt-1 d-flex justify-content-between align-items-center gap-2">
                         <span class="text-muted" style="font-size:10px;">Chốt 22h ngày ${esc(it.ngayChot)} • ${esc(it.zoneId || '')}</span>
                         <button type="button" class="btn btn-xs btn-danger fw-bold py-1 px-2 shadow-sm" style="font-size:10.5px;" onclick="window.moModalGiaiTrinhGhqdRider(${idx})">
                           <i class="bi bi-chat-square-text-fill me-1"></i>Giải trình ngay
                         </button>
                       </div>`}
                </div>`;
            }).join('')}
          </div>
        </div>`;
    } catch (e) {}
  };

  window.chayExportGhqdTuWeb = async function (btnEl) {
    if (!confirm('Chạy Export trực tiếp tất cả đơn Delivering & OnHold tại 52-HCM SDD-01 Hub lên sheet DATA GHQĐ ngay bây giờ? (Giữ nguyên toàn bộ Note FTE cũ)')) return;
    const orig = btnEl ? btnEl.innerHTML : '';
    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang Export SPX...'; }
    try {
      const res = await fetch(`${api()}/ghqd/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({}) });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi Export GHQĐ');
      toast(data.message, 'success');
      await window.taiDanhSachGhqdModal(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
    }
  };

  window.chayRecheckGhqdTuWeb = async function (btnEl) {
    const selDate = document.getElementById('selGhqdDate')?.value || '';
    const onlyKv2 = Boolean(document.getElementById('chkGhqdOnlyKv2')?.checked);
    const orig = btnEl ? btnEl.innerHTML : '';
    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang Recheck SPX...'; }
    try {
      const res = await fetch(`${api()}/ghqd/recheck`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ ngayChot: selDate === 'ALL' ? '' : selDate, onlyUnresolved: true, onlyKv2 })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi Recheck GHQĐ');
      toast(data.message, 'success');
      await window.taiDanhSachGhqdModal(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
    }
  };

  window.luuNoteGhqd = async function (orderId, ngayChot, inputId, btnEl) {
    const inp = document.getElementById(inputId);
    const note = inp ? inp.value.trim() : '';
    const orig = btnEl ? btnEl.innerHTML : '';
    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm"></span>'; }
    try {
      const res = await fetch(`${api()}/ghqd/note`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ orderId, ngayChot, note })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Không lưu được Note');
      toast(data.message || '✅ Đã lưu Note FTE!', 'success');
      if (window._kv2GhqdData && Array.isArray(window._kv2GhqdData.items)) {
        const hit = window._kv2GhqdData.items.find(x => x.orderId === orderId && x.ngayChot === ngayChot);
        if (hit) { hit.noteFte = note; hit.noteBy = data.noteBy || ''; }
      }
      if (btnEl) { btnEl.className = 'btn btn-success fw-bold'; btnEl.innerHTML = '<i class="bi bi-check-lg"></i>'; }
      setTimeout(() => {
        if (btnEl) { btnEl.className = 'btn btn-outline-primary fw-bold'; btnEl.innerHTML = orig; btnEl.disabled = false; }
      }, 1200);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
    }
  };

  // =========================================================================
  // 8. BẢNG NHẮC FTE CHỤP BÁO CÁO PENDING ATTEMPT (COT 1: 13H30 • COT 2: 17H30)
  // =========================================================================
  let _paRemindSnoozeUntilMs = 0;

  function layGioVnHienTaiClient() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(new Date());
    const p = {};
    parts.forEach(x => { p[x.type] = x.value; });
    return {
      isoDay: `${p.year}-${p.month}-${p.day}`,
      ngayVN: `${p.day}/${p.month}/${p.year}`,
      hour: parseInt(p.hour, 10) || 0,
      minute: parseInt(p.minute, 10) || 0,
      hhmm: `${p.hour}:${p.minute}`
    };
  }

  function ensureModalNhacPendingAttemptDOM() {
    if (document.getElementById('modalNhacBaoCaoPendingAttempt')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalNhacBaoCaoPendingAttempt" tabindex="-1" aria-hidden="true" style="z-index: 1120;">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content border-0 shadow-lg overflow-hidden" style="border-radius: 18px;">
            <div class="modal-header text-white py-3 px-4" style="background: linear-gradient(135deg, #b91c1c, #ea580c);">
              <div class="d-flex align-items-center gap-2">
                <i class="bi bi-camera-fill fs-3 text-warning"></i>
                <div>
                  <h6 class="modal-title fw-bold mb-0" id="titleNhacPendingAttempt">⏰ ĐẾN GIỜ CHỤP BÁO CÁO PENDING ATTEMPT!</h6>
                  <div class="small opacity-90" id="subNhacPendingAttempt" style="font-size:11.5px;">Mốc chuẩn COT 1 (13h30) &amp; COT 2 (17h30)</div>
                </div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 px-4 bg-light">
              <div class="alert alert-warning border-warning py-2 px-3 mb-3 small fw-semibold text-dark" id="boxNhacPendingShiftDesc" style="border-radius:12px;">
                Đã đến mốc giờ chốt báo cáo Pending Attempt. Vui lòng cập nhật dữ liệu &amp; chụp ảnh báo cáo gửi nhóm Điều Phối ngay!
              </div>
              <div class="bg-white rounded-3 border p-3 small" style="line-height: 1.55;">
                <div class="fw-bold text-primary mb-1"><i class="bi bi-list-check me-1"></i>Checklist 3 bước chụp báo cáo nhanh:</div>
                <div>1. Vào tab <b>Hàng Hóa → Pending Attempt</b> bấm <b>Cập nhật ngay</b> (lấy data mới nhất).</div>
                <div>2. Kiểm tra nhanh số <b>Đơn Rớt HV</b> &amp; <b>5 Quận KV2</b>.</div>
                <div>3. Bấm <b>Tạo Ảnh Báo Cáo</b> → tích chọn Quận cần chụp → tải/copy ảnh gửi nhóm!</div>
              </div>
            </div>
            <div class="modal-footer bg-white py-2 px-3 d-flex flex-wrap justify-content-between gap-2">
              <div class="d-flex gap-1">
                <button type="button" class="btn btn-sm btn-outline-secondary fw-bold" onclick="window.hoanNhacPendingAttempt10Phut()">
                  <i class="bi bi-alarm me-1"></i>Nhắc lại sau 10p
                </button>
                <button type="button" class="btn btn-sm btn-outline-success fw-bold" onclick="window.xacNhanDaChupPendingAttempt()">
                  <i class="bi bi-check2-circle me-1"></i>Đã chụp xong
                </button>
              </div>
              <button type="button" class="btn btn-sm btn-danger fw-bold px-3 shadow-sm" onclick="window.diChupBaoCaoPendingAttemptNgay()">
                <i class="bi bi-camera-fill me-1"></i>Chụp Ảnh Báo Cáo ngay →
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
  }

  window._currentPendingRemindShift = null;

  window.hienPopupNhacPendingAttempt = function (caKey, hhmmNow, isManualPreview = false) {
    ensureModalNhacPendingAttemptDOM();
    const isCot1 = caKey === 'COT1';
    window._currentPendingRemindShift = caKey;
    const titleEl = document.getElementById('titleNhacPendingAttempt');
    const subEl = document.getElementById('subNhacPendingAttempt');
    const descEl = document.getElementById('boxNhacPendingShiftDesc');
    if (titleEl) titleEl.innerText = isCot1 ? '⏰ CHỤP BÁO CÁO PENDING ATTEMPT — COT 1 (13h30)' : '⏰ CHỤP BÁO CÁO PENDING ATTEMPT — COT 2 (17h30)';
    if (subEl) subEl.innerText = `Giờ hiện tại (VN): ${hhmmNow || layGioVnHienTaiClient().hhmm}${isManualPreview ? ' • Xem trước nhắc lịch' : ''}`;
    if (descEl) {
      descEl.innerHTML = isCot1
        ? '☀️ Đã tới mốc <b>13h30 (Ca COT 1)</b>! FTE vui lòng chụp &amp; gửi ảnh báo cáo <b>Pending Attempt</b> đúng giờ quy định.'
        : '🌙 Đã tới mốc <b>17h30 (Ca COT 2)</b>! FTE vui lòng chụp &amp; gửi ảnh báo cáo <b>Pending Attempt</b> đúng giờ quy định.';
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine'; osc.frequency.value = 880; g.gain.value = 0.06;
        osc.connect(g); g.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.16);
      }
    } catch (e) {}
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalNhacBaoCaoPendingAttempt')).show();
  };

  window.hoanNhacPendingAttempt10Phut = function () {
    _paRemindSnoozeUntilMs = Date.now() + 10 * 60 * 1000;
    bootstrap.Modal.getInstance(document.getElementById('modalNhacBaoCaoPendingAttempt'))?.hide();
    toast('⏱️ Hệ thống sẽ nhắc lại sau 10 phút nữa!', 'info');
  };

  window.xacNhanDaChupPendingAttempt = function () {
    const vn = layGioVnHienTaiClient();
    const ca = window._currentPendingRemindShift || 'COT1';
    try { localStorage.setItem(`KV2_PA_REMIND_DONE_${vn.isoDay}_${ca}`, '1'); } catch (e) {}
    bootstrap.Modal.getInstance(document.getElementById('modalNhacBaoCaoPendingAttempt'))?.hide();
    toast(`✅ Đã đánh dấu hoàn tất báo cáo Pending Attempt ${ca === 'COT1' ? 'COT 1 (13h30)' : 'COT 2 (17h30)'} hôm nay!`, 'success');
  };

  window.diChupBaoCaoPendingAttemptNgay = function () {
    const vn = layGioVnHienTaiClient();
    const ca = window._currentPendingRemindShift || 'COT1';
    try { localStorage.setItem(`KV2_PA_REMIND_DONE_${vn.isoDay}_${ca}`, '1'); } catch (e) {}
    bootstrap.Modal.getInstance(document.getElementById('modalNhacBaoCaoPendingAttempt'))?.hide();
    if (typeof window.chuyenSubTabHangHoa === 'function') window.chuyenSubTabHangHoa('PENDING');
    else if (typeof window.chuyenTab === 'function') window.chuyenTab('hangHoa');
    setTimeout(() => {
      if (typeof window.moModalTaoAnhBaoCaoPending === 'function') window.moModalTaoAnhBaoCaoPending();
    }, 450);
  };

  function kiemTraNhacChupPendingAttemptFte() {
    let u = window.currentUser;
    if (!u) { try { u = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
    if (!u || !u.role || String(u.role).toUpperCase() === 'RIDER') return;
    if (Date.now() < _paRemindSnoozeUntilMs) return;

    const modalEl = document.getElementById('modalNhacBaoCaoPendingAttempt');
    if (modalEl && modalEl.classList.contains('show')) return;

    const vn = layGioVnHienTaiClient();
    const mins = vn.hour * 60 + vn.minute;
    let shiftKey = '';
    if (mins >= 13 * 60 + 30 && mins <= 14 * 60 + 15) shiftKey = 'COT1';
    else if (mins >= 17 * 60 + 30 && mins <= 18 * 60 + 15) shiftKey = 'COT2';
    if (!shiftKey) return;

    try {
      if (localStorage.getItem(`KV2_PA_REMIND_DONE_${vn.isoDay}_${shiftKey}`) === '1') return;
    } catch (e) {}

    window.hienPopupNhacPendingAttempt(shiftKey, vn.hhmm, false);
  }

  // =========================================================================
  // 9. CHỐT DATA QUÉT NGOÀI KHO (CHECK LOG LMHub_Delivery_transfer TỪ SPX)
  // =========================================================================
  function ensureModalChotNgoaiKhoDOM() {
    if (document.getElementById('modalKetQuaChotNgoaiKhoSpx')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalKetQuaChotNgoaiKhoSpx" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-xl modal-fullscreen-md-down modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius:16px; overflow:hidden;">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#0f172a,#b91c1c);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-shield-exclamation text-warning me-2"></i>CHỐT QUÉT NGOÀI KHO — ĐỐI SOÁT LOG LMHub_Delivery_transfer</h6>
                <div class="small opacity-85" id="subModalChotNgoaiKhoSpx" style="font-size:11px;">Đơn có LMHub_Delivery_transfer = Hợp lệ • Đơn KHÔNG có = Ghi Sheet Báo Cáo + Báo Rider vô bàn gặp FTE</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 bg-light" id="bodyModalChotNgoaiKhoSpx"></div>
            <div class="modal-footer bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div class="d-flex flex-wrap gap-2">
                <button type="button" class="btn btn-sm btn-danger fw-bold" data-bs-dismiss="modal" onclick="setTimeout(() => window.moModalXuLyIssueRider('Quét ngoài kho'), 180)">
                  <i class="bi bi-clipboard2-pulse-fill me-1"></i>Mở Menu Note Xử Lý Issue Rider →
                </button>
                <button type="button" class="btn btn-sm btn-success fw-bold" onclick="window.xuatExcelQuetTreCotPerf && window.xuatExcelQuetTreCotPerf()">
                  <i class="bi bi-file-earmark-excel-fill me-1"></i>Xuất Excel Trễ COT
                </button>
                <a id="lnkSheetChotNgoaiKho" href="https://docs.google.com/spreadsheets/d/1BCDLa-tnO2iFsaJXv5K5J63djVWPr89yPcLBQQjEP4Y/edit?gid=0#gid=0" target="_blank" rel="noopener" class="btn btn-sm btn-outline-success fw-bold">
                  <i class="bi bi-file-earmark-spreadsheet-fill me-1"></i>Mở Sheet Báo Cáo
                </a>
              </div>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
  }

  window._kv2ChotNgoaiKhoResult = null;
  window._kv2ChotNgoaiKhoTab = 'VIOLATIONS';

  window.chuyenTabKetQuaChotNgoaiKho = function (tab) {
    window._kv2ChotNgoaiKhoTab = tab === 'VALID' ? 'VALID' : 'VIOLATIONS';
    window.renderKetQuaChotNgoaiKhoSpx();
  };

  window.renderKetQuaChotNgoaiKhoSpx = function () {
    const body = document.getElementById('bodyModalChotNgoaiKhoSpx');
    const d = window._kv2ChotNgoaiKhoResult;
    if (!body || !d) return;

    const isViol = window._kv2ChotNgoaiKhoTab !== 'VALID';
    const riders = d.confirmedRiders || [];
    const valids = d.validTransferOrders || [];
    const mkOrderLink = (oid) => `<a href="${esc(window.kv2SpxOrderDetailUrl(oid))}" target="_blank" rel="noopener" class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace text-decoration-none me-1 mb-1" title="Mở chi tiết đơn ${esc(oid)} trên SPX">${esc(oid)} <i class="bi bi-box-arrow-up-right" style="font-size:9px;"></i></a>`;

    let tableHtml = '';
    if (isViol) {
      if (riders.length === 0) {
        tableHtml = `<div class="alert alert-success text-center fw-bold py-4 mb-0">✅ Toàn bộ đơn quét trễ đều có log <code>LMHub_Delivery_transfer</code> (chuyển đơn hợp lệ) — KHÔNG có Rider nào vi phạm quét ngoài kho!</div>`;
      } else {
        tableHtml = `
          <div class="table-responsive bg-white border rounded-3" style="max-height:420px;">
            <table class="table table-sm table-hover align-middle mb-0" style="font-size:12px;">
              <thead class="table-dark sticky-top">
                <tr>
                  <th class="text-center" style="width:42px;">#</th>
                  <th>Rider (ID - Họ tên)</th>
                  <th class="text-center">Ca / Quận</th>
                  <th class="text-center">SL Vi phạm</th>
                  <th class="text-center">Giờ muộn</th>
                  <th>Mã đơn KHÔNG có LMHub_Delivery_transfer (bấm mở SPX)</th>
                  <th class="text-center">Trạng thái chốt</th>
                </tr>
              </thead>
              <tbody>
                ${riders.map((r, i) => `
                  <tr>
                    <td class="text-center text-muted">${i + 1}</td>
                    <td><div class="fw-bold text-dark">${esc(r.riderName)}</div><div class="font-monospace text-primary small">${esc(r.riderId)}</div></td>
                    <td class="text-center"><span class="badge ${(r.ca || '').includes('2') ? 'bg-warning text-dark' : 'bg-primary'}">${esc(r.ca)}</span><div class="small text-muted">${esc(r.quan)}</div></td>
                    <td class="text-center"><span class="badge bg-danger fs-6">${r.count}</span></td>
                    <td class="text-center font-monospace fw-bold text-danger">${esc(r.latestScanTime || '—')}</td>
                    <td>${(r.orderIds || []).map(mkOrderLink).join('')}</td>
                    <td class="text-center">
                      <span class="badge bg-danger-subtle text-danger border border-danger-subtle d-block mb-1">🔔 Đã báo vô bàn gặp FTE</span>
                      <span class="badge bg-success-subtle text-success border border-success-subtle d-block">📄 Đã lưu Sheet Báo Cáo</span>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>`;
      }
    } else {
      if (valids.length === 0) {
        tableHtml = `<div class="alert alert-light border text-center text-muted py-4 mb-0">Không có đơn nào có log <code>LMHub_Delivery_transfer</code> trong đợt đối soát này.</div>`;
      } else {
        tableHtml = `
          <div class="table-responsive bg-white border rounded-3" style="max-height:420px;">
            <table class="table table-sm table-hover align-middle mb-0" style="font-size:12px;">
              <thead class="table-success sticky-top">
                <tr>
                  <th class="text-center" style="width:42px;">#</th>
                  <th>Mã đơn (bấm mở SPX)</th>
                  <th>Rider nhận chuyển</th>
                  <th>Log LMHub_Delivery_transfer</th>
                  <th>Lần quét Delivering đầu tiên</th>
                </tr>
              </thead>
              <tbody>
                ${valids.map((o, i) => `
                  <tr>
                    <td class="text-center text-muted">${i + 1}</td>
                    <td>${mkOrderLink(o.shipmentId)}</td>
                    <td><b>${esc(o.driverName)}</b> <span class="font-monospace text-muted small">(${esc(o.driverId)})</span></td>
                    <td class="text-success fw-semibold small">✅ ${esc(o.transferTime || 'Có log 137')}<div class="text-muted">${esc(o.transferOperator || '')}</div></td>
                    <td class="small text-secondary">${esc(o.firstDeliveringTime || '—')}<div class="text-muted">${esc(o.firstDeliveringOperator || '')}</div></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>`;
      }
    }

    body.innerHTML = `
      <div class="row g-2 mb-3">
        <div class="col-4">
          <div class="bg-white border rounded-3 p-2 text-center shadow-sm">
            <div class="small text-muted fw-bold">TỔNG ĐƠN ĐỐI SOÁT</div>
            <div class="fs-4 fw-bold text-dark font-monospace">${d.totalChecked || 0}</div>
          </div>
        </div>
        <div class="col-4">
          <div class="bg-success-subtle border border-success-subtle rounded-3 p-2 text-center shadow-sm">
            <div class="small text-success fw-bold">✅ HỢP LỆ (CÓ TRANSFER)</div>
            <div class="fs-4 fw-bold text-success font-monospace">${d.validTransferCount || 0} <span class="fs-6">đơn</span></div>
          </div>
        </div>
        <div class="col-4">
          <div class="bg-danger-subtle border border-danger-subtle rounded-3 p-2 text-center shadow-sm">
            <div class="small text-danger fw-bold">🚨 VI PHẠM THẬT (NO TRANSFER)</div>
            <div class="fs-4 fw-bold text-danger font-monospace">${d.confirmedViolationCount || 0} <span class="fs-6">(${d.confirmedRiderCount || 0} RD)</span></div>
          </div>
        </div>
      </div>
      <div class="alert ${riders.length > 0 ? 'alert-warning border-warning' : 'alert-success border-success'} py-2 px-3 small mb-3">
        <b>Kết quả lúc ${esc(d.checkedAt || '')}:</b> ${esc(d.message || '')}
      </div>
      <div class="d-flex flex-wrap gap-2 mb-2">
        <button type="button" class="btn btn-sm ${isViol ? 'btn-danger' : 'btn-outline-danger bg-white'} fw-bold" onclick="window.chuyenTabKetQuaChotNgoaiKho('VIOLATIONS')">
          🚨 Vi phạm thật — Không có Transfer (${riders.length} RD / ${d.confirmedViolationCount || 0} đơn)
        </button>
        <button type="button" class="btn btn-sm ${!isViol ? 'btn-success' : 'btn-outline-success bg-white'} fw-bold" onclick="window.chuyenTabKetQuaChotNgoaiKho('VALID')">
          ✅ Hợp lệ — Có LMHub_Delivery_transfer (${valids.length} đơn)
        </button>
      </div>
      ${tableHtml}`;
  };

  let _kv2ChotNkPollTimer = null;

  function renderTienDoChotNgoaiKhoSpx(st) {
    const body = document.getElementById('bodyModalChotNgoaiKhoSpx');
    if (!body) return;
    const total = Number(st.total || 0);
    const done = Number(st.done || 0);
    const pct = Number(st.pct || 0);
    const phaseTxt = st.phase === 'SAVING_SHEETS'
      ? 'Đang ghi kết quả lên Google Sheets & bật cảnh báo Rider...'
      : `Đang đối soát SPX: ${done} / ${total} đơn (${pct}%)`;
    const etaTxt = st.etaSec > 0 ? `Còn ~${st.etaSec} giây` : (st.phase === 'SAVING_SHEETS' ? 'Sắp hoàn tất...' : 'Đang tính tốc độ...');

    body.innerHTML = `
      <div class="py-3 px-2">
        <div class="d-flex justify-content-between align-items-center mb-1 flex-wrap gap-2">
          <div class="fw-bold text-dark"><i class="bi bi-cpu-fill text-danger me-1"></i>${esc(phaseTxt)}</div>
          <span class="badge bg-danger font-monospace">${pct}% • ${esc(etaTxt)}</span>
        </div>
        <div class="progress mb-3" style="height:14px; border-radius:999px;">
          <div class="progress-bar progress-bar-striped progress-bar-animated bg-danger fw-bold" role="progressbar" style="width:${Math.max(4, pct)}%;">${pct}%</div>
        </div>
        <div class="row g-2 text-center mb-3">
          <div class="col-6 col-md-3"><div class="p-2 rounded-3 bg-white border"><div class="fw-bold fs-5 text-dark">${done}/${total}</div><div class="small text-muted">Đã kiểm tra</div></div></div>
          <div class="col-6 col-md-3"><div class="p-2 rounded-3 bg-success-subtle border border-success-subtle"><div class="fw-bold fs-5 text-success">${st.withTransferCount || 0}</div><div class="small text-success">✅ Có Transfer (Hợp lệ)</div></div></div>
          <div class="col-6 col-md-3"><div class="p-2 rounded-3 bg-danger-subtle border border-danger-subtle"><div class="fw-bold fs-5 text-danger">${st.withoutTransferCount || 0}</div><div class="small text-danger">🚨 Nghi vi phạm</div></div></div>
          <div class="col-6 col-md-3"><div class="p-2 rounded-3 bg-warning-subtle border border-warning-subtle"><div class="fw-bold fs-5 text-dark">${st.cachedCount || 0}</div><div class="small text-muted">⚡ Sẵn trong cache</div></div></div>
        </div>
        <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 bg-white rounded-3 border p-2 px-3 small">
          <span class="text-muted">
            ${st.currentOrderId ? `Đang tra đơn: <code class="fw-bold text-primary">${esc(st.currentOrderId)}</code>` : 'Đang chạy nền 6 luồng song song (không bị timeout Render)...'}
          </span>
          ${st.phase === 'CHECKING_SPX' ? `
            <button type="button" class="btn btn-sm btn-outline-danger fw-bold" ${st.abortRequested ? 'disabled' : ''} onclick="window.dungChotNgoaiKhoSpx()">
              <i class="bi bi-stop-circle-fill me-1"></i>${st.abortRequested ? 'Đang dừng & chốt...' : 'Dừng & Chốt phần đã xong'}
            </button>` : ''}
        </div>
      </div>`;
  }

  window.dungChotNgoaiKhoSpx = async function () {
    try {
      const res = await fetch(`${api()}/ngoai-kho/chot-spx/cancel`, { method: 'POST', credentials: 'same-origin' });
      const d = await res.json().catch(() => ({}));
      toast(d.message || '⏹️ Đang dừng và lưu kết quả phần đã kiểm tra...', 'warning', 3000);
    } catch (e) {}
  };

  async function pollTienDoChotNgoaiKhoSpx() {
    if (_kv2ChotNkPollTimer) { clearTimeout(_kv2ChotNkPollTimer); _kv2ChotNkPollTimer = null; }
    try {
      const res = await fetch(`${api()}/ngoai-kho/chot-spx/status?_t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
      const st = await res.json();
      if (!res.ok || !st.success) throw new Error(st.message || 'Lỗi đọc tiến độ chốt ngoài kho');

      if (st.running) {
        renderTienDoChotNgoaiKhoSpx(st);
        _kv2ChotNkPollTimer = setTimeout(pollTienDoChotNgoaiKhoSpx, 1200);
        return;
      }

      if (st.phase === 'ERROR' || st.error) {
        const body = document.getElementById('bodyModalChotNgoaiKhoSpx');
        if (body) body.innerHTML = `<div class="alert alert-danger fw-bold mb-0"><i class="bi bi-x-circle-fill me-2"></i>${esc(st.error || 'Lỗi chốt quét ngoài kho SPX!')}</div>`;
        toast('❌ ' + (st.error || 'Lỗi chốt ngoài kho SPX!'), 'danger', 5000);
        return;
      }

      const data = st.result || st;
      window._kv2ChotNgoaiKhoResult = data;
      window._kv2ChotNgoaiKhoTab = (data.confirmedRiders || []).length > 0 ? 'VIOLATIONS' : 'VALID';
      const lnk = document.getElementById('lnkSheetChotNgoaiKho');
      if (lnk && data.sheetUrl) lnk.href = data.sheetUrl;
      window.renderKetQuaChotNgoaiKhoSpx();
      window.capNhatBadgeIssueRiderStaff();
      toast(data.message || '✅ Đã chốt quét ngoài kho theo log LMHub_Delivery_transfer!', 'success', 4500);
    } catch (e) {
      const body = document.getElementById('bodyModalChotNgoaiKhoSpx');
      if (body) body.innerHTML = `<div class="alert alert-danger fw-bold mb-0"><i class="bi bi-x-circle-fill me-2"></i>${esc(e.message)}</div>`;
      toast('❌ ' + e.message, 'danger', 4500);
    }
  }

  window.chayChotNgoaiKhoSpx = async function (opts = {}) {
    ensureModalChotNgoaiKhoDOM();
    const modalEl = document.getElementById('modalKetQuaChotNgoaiKhoSpx');
    const body = document.getElementById('bodyModalChotNgoaiKhoSpx');
    if (body) {
      body.innerHTML = `
        <div class="text-center py-5">
          <div class="spinner-border text-danger mb-3" style="width:2.2rem; height:2.2rem;"></div>
          <div class="fw-bold text-dark">Đang khởi động phiên đối soát nền <code>LMHub_Delivery_transfer</code>...</div>
        </div>`;
    }
    bootstrap.Modal.getOrCreateInstance(modalEl).show();

    try {
      const res = await fetch(`${api()}/ngoai-kho/chot-spx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          forceRecheck: Boolean(opts.forceRecheck),
          riderId: opts.riderId || 'ALL',
          ca: opts.ca || 'ALL'
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Không chốt được quét ngoài kho SPX!');

      // Nếu server chạy nền -> cập nhật thanh tiến độ live mỗi 1.2s (0 timeout Render!)
      if (data.running) {
        renderTienDoChotNgoaiKhoSpx(data);
        _kv2ChotNkPollTimer = setTimeout(pollTienDoChotNgoaiKhoSpx, 1000);
        return;
      }

      window._kv2ChotNgoaiKhoResult = data;
      window._kv2ChotNgoaiKhoTab = (data.confirmedRiders || []).length > 0 ? 'VIOLATIONS' : 'VALID';
      const lnk = document.getElementById('lnkSheetChotNgoaiKho');
      if (lnk && data.sheetUrl) lnk.href = data.sheetUrl;
      window.renderKetQuaChotNgoaiKhoSpx();
      window.capNhatBadgeIssueRiderStaff();
      toast(data.message || '✅ Đã chốt quét ngoài kho theo log LMHub_Delivery_transfer!', 'success', 4500);
    } catch (e) {
      if (body) {
        body.innerHTML = `<div class="alert alert-danger fw-bold mb-0"><i class="bi bi-x-circle-fill me-2"></i>${esc(e.message)}</div>`;
      }
      toast('❌ ' + e.message, 'danger', 4500);
    }
  };

  // =========================================================================
  // 10. CẢNH BÁO TRÊN MÀN HÌNH RIDER: "VÔ BÀN GẶP FTE XỬ LÝ ISSUE"
  // =========================================================================
  window._kv2RiderGapFteAlerts = [];

  window.taiCanhBaoGapFteChoRider = async function (force = false) {
    const box = document.getElementById('boxCanhBaoGapFteRider');
    if (!box) return;
    let u = window.currentUser;
    if (!u) { try { u = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
    if (!u || String(u.role || '').toUpperCase() !== 'RIDER') {
      box.classList.add('d-none');
      return;
    }
    try {
      const res = await fetch(`${api()}/rider-issues/my-alerts${force ? '?_t=' + Date.now() : ''}`, {
        credentials: 'same-origin',
        cache: 'no-store'
      });
      const data = await res.json();
      const list = (res.ok && data.success && Array.isArray(data.alerts)) ? data.alerts : [];
      window._kv2RiderGapFteAlerts = list;
      if (list.length === 0) {
        box.classList.add('d-none');
        box.innerHTML = '';
        return;
      }
      box.classList.remove('d-none');
      box.innerHTML = `
        <div class="rounded-4 border border-2 border-danger shadow-sm overflow-hidden" style="background:linear-gradient(180deg,#fff1f2 0%,#ffffff 100%);">
          <div class="px-3 py-2 text-white d-flex justify-content-between align-items-center gap-2" style="background:linear-gradient(135deg,#b91c1c,#dc2626);">
            <div class="fw-bold d-flex align-items-center gap-2" style="font-size:12.5px;">
              <i class="bi bi-megaphone-fill text-warning fs-5"></i>
              <span>🚨 YÊU CẦU VÔ BÀN GẶP FTE XỬ LÝ ISSUE (${list.length})</span>
            </div>
            ${data.isDemo ? '<span class="badge bg-warning text-dark" style="font-size:9.5px;">🧪 Acc Demo</span>' : '<span class="badge bg-warning text-dark" style="font-size:9.5px;">Bắt buộc</span>'}
          </div>
          <div class="p-2 px-3 d-flex flex-column gap-2">
            ${list.map(it => {
              const safeId = esc(it.issueId).replace(/'/g, "\\'");
              const orders = it.maDonList || [];
              return `
                <div class="bg-white border border-danger-subtle rounded-3 p-2 px-3 shadow-sm">
                  <div class="d-flex flex-wrap justify-content-between align-items-center gap-1 mb-1">
                    <div>
                      <span class="badge bg-danger me-1" style="font-size:10px;">${esc(it.loaiIssue || 'Issue')}</span>
                      <span class="small fw-bold text-dark">Ngày ${esc(it.ngay || '')}</span>
                      ${it.soDon > 0 ? `<span class="badge bg-warning text-dark ms-1" style="font-size:10px;">${it.soDon} đơn</span>` : ''}
                    </div>
                    <span class="badge bg-danger-subtle text-danger border border-danger-subtle" style="font-size:10px;">${esc(it.status || 'Chờ gặp FTE')}</span>
                  </div>
                  <div class="small text-dark mb-1" style="font-size:11.5px; line-height:1.45;">
                    ${esc(it.chiTiet || 'Vui lòng vô bàn điều phối gặp FTE để trao đổi & xử lý.')}
                  </div>
                  ${orders.length > 0 ? `
                    <div class="small mb-1" style="user-select:none; -webkit-user-select:none;">
                      <span class="text-muted fw-semibold" style="font-size:10.5px;">Mã đơn liên quan:</span>
                      <div class="d-flex flex-wrap gap-1 mt-1">
                        ${orders.slice(0, 12).map(oid => `<span class="badge bg-light text-danger border border-danger-subtle font-monospace" style="font-size:10.5px; user-select:none;">${esc(oid)}</span>`).join('')}
                        ${orders.length > 12 ? `<span class="badge bg-secondary" style="font-size:10px;">+${orders.length - 12} đơn khác</span>` : ''}
                      </div>
                    </div>` : ''}
                  ${it.noteFte ? `<div class="p-1 px-2 rounded bg-warning-subtle border border-warning-subtle small text-dark mb-2" style="font-size:11px;"><b>💬 Ghi chú từ FTE:</b> ${esc(it.noteFte)}</div>` : ''}
                  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-1 border-top">
                    ${it.riderAckAt
                      ? `<span class="small fw-bold text-success"><i class="bi bi-check-circle-fill me-1"></i>${esc(it.riderAckAt)} — Vui lòng vô bàn gặp FTE để hoàn tất!</span>`
                      : `<span class="small text-danger fw-semibold"><i class="bi bi-arrow-right-circle-fill me-1"></i>Vui lòng sắp xếp vô bàn gặp FTE ngay!</span>
                         <button type="button" class="btn btn-sm btn-danger fw-bold py-1 px-3" style="font-size:11px;" onclick="window.xacNhanDaThayGapFteRider('${safeId}', this)">
                           🙋 Em đã thấy — Sẽ vô bàn gặp FTE
                         </button>`}
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    } catch (e) {}
  };

  window.xacNhanDaThayGapFteRider = async function (issueId, btnEl) {
    const orig = btnEl ? btnEl.innerHTML : '';
    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi...'; }
    try {
      const res = await fetch(`${api()}/rider-issues/rider-ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ issueId })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi gửi xác nhận');
      toast(data.message || '✅ Đã xác nhận sẽ vô bàn gặp FTE!', 'success', 3500);
      await window.taiCanhBaoGapFteChoRider(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
    }
  };

  // =========================================================================
  // 11. MENU NOTE & QUẢN LÝ XỬ LÝ ISSUE RIDER (CHO FTE / ADMIN)
  // =========================================================================
  window._kv2IssueRiderData = null;

  function ensureModalXuLyIssueRiderDOM() {
    if (document.getElementById('modalXuLyIssueRider')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalXuLyIssueRider" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-xl modal-fullscreen-md-down modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg" style="border-radius:16px; overflow:hidden;">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#0f172a,#991b1b);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-clipboard2-pulse-fill text-warning me-2"></i>NOTE &amp; QUẢN LÝ XỬ LÝ ISSUE RIDER (KV2)</h6>
                <div class="small opacity-85" style="font-size:11px;">Ghi nhận Quét ngoài kho (chốt SPX), OFF sai lịch, GHQĐ, OH nhiều, COD, Quy định • Lọc Quận/Ca, Up ảnh &amp; Chốt gửi OPS 1-2</div>
              </div>
              <div class="d-flex align-items-center gap-2 ms-auto">
                <button type="button" class="kv2-help-btn" onclick="window.kiemTraHuongDanMucFte && window.kiemTraHuongDanMucFte('issueRider', true)" title="Hướng dẫn xử lý Issue Rider &amp; Chốt gửi OPS 1-2">?</button>
                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
              </div>
            </div>
            <div class="px-3 py-2 bg-light border-bottom" style="position:sticky; top:0; z-index:15;">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div class="d-flex flex-wrap gap-1" id="issueRiderKpiBar"></div>
                <div class="d-flex flex-wrap gap-1">
                  <button type="button" class="btn btn-sm btn-primary fw-bold" onclick="window.toggleFormThemIssueRider()">
                    <i class="bi bi-plus-circle-fill me-1"></i>Thêm Issue mới
                  </button>
                  <button type="button" class="btn btn-sm btn-warning text-dark fw-bold shadow-sm" onclick="window.moModalChotIssueGuiOps12()">
                    <i class="bi bi-send-check-fill me-1"></i>Chốt &amp; Gửi OPS 1-2 (Up Ảnh)
                  </button>
                  <button type="button" class="btn btn-sm btn-danger fw-bold" onclick="window.chayChotNgoaiKhoSpx()">
                    <i class="bi bi-shield-check me-1"></i>Chốt Ngoài Kho SPX
                  </button>
                  <button type="button" id="btnDedupIssueRiderSheet" class="btn btn-sm btn-outline-danger bg-white fw-bold d-none" onclick="window.donTrungIssueRiderTrenSheet(this)" title="Gộp & xóa hẳn các dòng trùng mã vận đơn trên Sheet XU_LY_ISSUE_RIDER">
                    <i class="bi bi-stars me-1"></i>Dọn trùng (<span id="cntDedupIssueRiderSheet">0</span>)
                  </button>
                  <a id="lnkSheetIssueRider" href="https://docs.google.com/spreadsheets/d/1BCDLa-tnO2iFsaJXv5K5J63djVWPr89yPcLBQQjEP4Y/edit?gid=0#gid=0" target="_blank" rel="noopener" class="btn btn-sm btn-outline-success bg-white fw-bold">
                    <i class="bi bi-file-earmark-spreadsheet-fill me-1"></i>Mở Sheet
                  </a>
                  <button type="button" class="btn btn-sm btn-outline-secondary bg-white fw-bold" onclick="window.taiDanhSachIssueRider(true)" title="Tải lại từ Sheet">
                    <i class="bi bi-arrow-clockwise"></i>
                  </button>
                </div>
              </div>

              <!-- FORM THÊM ISSUE RIDER MỚI (THU GỌN / MỞ RỘNG) -->
              <div id="boxFormThemIssueRider" class="d-none bg-white border border-primary rounded-3 p-3 mb-2 shadow-sm">
                <div class="fw-bold text-primary small mb-2"><i class="bi bi-pencil-square me-1"></i>TẠO NOTE XỬ LÝ ISSUE RIDER MỚI (Lưu thẳng lên Sheet Báo Cáo)</div>
                <div class="row g-2 small">
                  <div class="col-6 col-md-3">
                    <label class="form-label fw-bold mb-1">Loại Issue:</label>
                    <select id="inpNewIssueLoai" class="form-select form-select-sm fw-semibold">
                      <option value="Quét ngoài kho">Quét ngoài kho</option>
                      <option value="OFF sai lịch">OFF sai lịch</option>
                      <option value="Giữ hàng qua đêm (GHQĐ)">Giữ hàng qua đêm (GHQĐ)</option>
                      <option value="On-Hold nhiều">On-Hold nhiều</option>
                      <option value="Sai tuyến / Khác KV">Sai tuyến / Khác KV</option>
                      <option value="Thiếu / Trễ COD">Thiếu / Trễ COD</option>
                      <option value="Quy định / Thái độ">Quy định / Thái độ</option>
                      <option value="Issue khác">Issue khác</option>
                    </select>
                  </div>
                  <div class="col-6 col-md-3">
                    <label class="form-label fw-bold mb-1">Mã Rider (tự điền tên):</label>
                    <input type="text" id="inpNewIssueRiderId" class="form-control form-control-sm font-monospace" placeholder="VD: 141632" oninput="window.tuDongDienTenRiderIssue(this.value)">
                  </div>
                  <div class="col-12 col-md-4">
                    <label class="form-label fw-bold mb-1">Họ và tên Rider:</label>
                    <input type="text" id="inpNewIssueRiderName" class="form-control form-control-sm" placeholder="Nhập hoặc tự điền theo Mã ID..." list="dlRiderIssueSuggest">
                    <datalist id="dlRiderIssueSuggest"></datalist>
                  </div>
                  <div class="col-12 col-md-2">
                    <label class="form-label fw-bold mb-1">Ca / Quận:</label>
                    <input type="text" id="inpNewIssueCaQuan" class="form-control form-control-sm" placeholder="COT 1 • Q.2">
                  </div>
                  <div class="col-12 col-md-4">
                    <label class="form-label fw-bold mb-1">Mã đơn liên quan (nếu có):</label>
                    <input type="text" id="inpNewIssueOrders" class="form-control form-control-sm font-monospace" placeholder="VN26..., VN26... (cách nhau dấu phẩy)">
                  </div>
                  <div class="col-12 col-md-4">
                    <label class="form-label fw-bold mb-1">Mô tả sự việc / Lý do:</label>
                    <input type="text" id="inpNewIssueChiTiet" class="form-control form-control-sm" placeholder="VD: Quét ngoài kho sau 17h30 không có transfer...">
                  </div>
                  <div class="col-12 col-md-4">
                    <label class="form-label fw-bold mb-1">Note FTE xử lý:</label>
                    <input type="text" id="inpNewIssueNoteFte" class="form-control form-control-sm" placeholder="VD: Mời vô bàn FTE đối soát lúc đầu ca...">
                  </div>
                </div>
                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-2 pt-2 border-top">
                  <div class="form-check form-switch mb-0">
                    <input class="form-check-input" type="checkbox" id="chkNewIssueAlertRider" checked>
                    <label class="form-check-label small fw-bold text-danger" for="chkNewIssueAlertRider">
                      🔔 Hiện cảnh báo "VÔ BÀN GẶP FTE" ngay trên App của Rider này (kèm Push thông báo)
                    </label>
                  </div>
                  <div class="d-flex gap-1">
                    <button type="button" class="btn btn-sm btn-outline-secondary fw-bold" onclick="window.toggleFormThemIssueRider(false)">Hủy</button>
                    <button type="button" class="btn btn-sm btn-success fw-bold px-3" id="btnSubmitNewIssueRider" onclick="window.luuTaoMoiIssueRider()">
                      <i class="bi bi-check-lg me-1"></i>Lưu Issue &amp; Gửi cảnh báo
                    </button>
                  </div>
                </div>
              </div>

              <!-- BỘ LỌC DANH SÁCH ISSUE (THEO NGÀY + QUẬN + CA + TRẠNG THÁI + LOẠI) -->
              <div class="d-flex flex-wrap align-items-center gap-2">
                <select id="selIssueFilterDateMode" class="form-select form-select-sm fw-bold border-success text-success" style="width:auto;" onchange="window.onChangeIssueDateFilterMode()">
                  <option value="ALL">📅 Tất cả ngày</option>
                  <option value="TODAY">📅 Hôm nay</option>
                  <option value="YESTERDAY">📅 Hôm qua</option>
                  <option value="LAST7">📅 7 ngày gần nhất</option>
                  <option value="CUSTOM">🗓️ Chọn khoảng ngày...</option>
                </select>
                <div id="wrapIssueCustomDateRange" class="d-none align-items-center gap-1">
                  <input type="date" id="inpIssueFromDate" class="form-control form-control-sm" style="width:132px;" onchange="window.renderBangXuLyIssueRider()" title="Từ ngày">
                  <span class="small text-muted">→</span>
                  <input type="date" id="inpIssueToDate" class="form-control form-control-sm" style="width:132px;" onchange="window.renderBangXuLyIssueRider()" title="Đến ngày">
                </div>
                <select id="selIssueFilterQuan" class="form-select form-select-sm fw-bold border-primary text-primary" style="width:auto;" onchange="window.renderBangXuLyIssueRider()">
                  <option value="ALL">📍 Tất cả Quận</option>
                  <option value="Quận 2">Quận 2</option>
                  <option value="Quận 4">Quận 4</option>
                  <option value="Quận 7">Quận 7</option>
                  <option value="Quận 9">Quận 9</option>
                  <option value="Bình Thạnh">Bình Thạnh</option>
                </select>
                <select id="selIssueFilterCa" class="form-select form-select-sm fw-semibold" style="width:auto;" onchange="window.renderBangXuLyIssueRider()">
                  <option value="ALL">⏰ Mọi Ca</option>
                  <option value="COT 1">☀️ COT 1</option>
                  <option value="COT 2">🌙 COT 2</option>
                </select>
                <select id="selIssueFilterStatus" class="form-select form-select-sm fw-semibold" style="width:auto;" onchange="window.renderBangXuLyIssueRider()">
                  <option value="ALL">Mọi trạng thái</option>
                  <option value="OPEN" selected>⏳ Đang mở (Chờ gặp FTE / Đang xử lý)</option>
                  <option value="Chờ gặp FTE">🚨 Chờ gặp FTE</option>
                  <option value="Đang xử lý">🔄 Đang xử lý</option>
                  <option value="DONE">✅ Đã xử lý xong / Hợp lệ</option>
                </select>
                <select id="selIssueFilterLoai" class="form-select form-select-sm fw-semibold" style="width:auto;" onchange="window.renderBangXuLyIssueRider()">
                  <option value="ALL">Mọi loại Issue</option>
                  <option value="Quét ngoài kho">Quét ngoài kho</option>
                  <option value="OFF sai lịch">OFF sai lịch</option>
                  <option value="Giữ hàng qua đêm (GHQĐ)">Giữ hàng qua đêm (GHQĐ)</option>
                  <option value="On-Hold nhiều">On-Hold nhiều</option>
                  <option value="Sai tuyến / Khác KV">Sai tuyến / Khác KV</option>
                  <option value="Thiếu / Trễ COD">Thiếu / Trễ COD</option>
                  <option value="Quy định / Thái độ">Quy định / Thái độ</option>
                  <option value="Issue khác">Issue khác</option>
                </select>
                <input type="text" id="txtIssueFilterSearch" class="form-control form-control-sm" style="max-width:240px;" placeholder="🔍 Tìm Rider, Mã ID, Mã đơn, Note..." oninput="window.renderBangXuLyIssueRider()">
              </div>
            </div>

            <div class="modal-body p-2 p-md-3 bg-white">
              <div class="table-responsive border rounded-3">
                <table class="table table-sm table-hover align-middle mb-0" style="font-size:12px;">
                  <thead class="table-dark sticky-top">
                    <tr>
                      <th class="text-center" style="width:36px;">
                        <input type="checkbox" class="form-check-input" id="chkAllIssueOps12" title="Chọn tất cả dòng đang lọc để Chốt gửi OPS 1-2" onchange="window.toggleChonTatCaIssueOps12(this.checked)">
                      </th>
                      <th class="text-center" style="width:36px;">#</th>
                      <th style="min-width:125px;">Ngày / Loại Issue</th>
                      <th style="min-width:165px;">Rider &amp; Cảnh báo App</th>
                      <th style="min-width:210px;">Mã đơn (bấm mở SPX) &amp; Chi tiết</th>
                      <th style="min-width:150px;">Trạng thái &amp; Hướng xử lý</th>
                      <th style="min-width:230px;">Note FTE xử lý</th>
                    </tr>
                  </thead>
                  <tbody id="tbodyXuLyIssueRider"></tbody>
                </table>
              </div>
            </div>
            <div class="modal-footer bg-light py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span class="small text-muted" id="footerIssueRiderCount">Đang tải...</span>
              <div class="d-flex gap-2">
                <button type="button" class="btn btn-sm btn-warning text-dark fw-bold" onclick="window.moModalChotIssueGuiOps12()">
                  <i class="bi bi-send-check-fill me-1"></i>Chốt gửi OPS 1-2 (<span id="cntSelectedIssueOps12">Tất cả lọc</span>)
                </button>
                <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" data-bs-dismiss="modal">Đóng</button>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
  }

  window.toggleFormThemIssueRider = function (forceState) {
    const box = document.getElementById('boxFormThemIssueRider');
    if (!box) return;
    const show = typeof forceState === 'boolean' ? forceState : box.classList.contains('d-none');
    box.classList.toggle('d-none', !show);
    if (show) {
      const dl = document.getElementById('dlRiderIssueSuggest');
      const rds = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
      if (dl && rds.length > 0 && dl.children.length === 0) {
        dl.innerHTML = rds.slice(0, 500).map(r => `<option value="${esc(r.name)} (${esc(r.id)})"></option>`).join('');
      }
    }
  };

  window.tuDongDienTenRiderIssue = function (rawId) {
    const id = String(rawId || '').trim();
    if (!id) return;
    const rds = (typeof ridersData !== 'undefined' && Array.isArray(ridersData)) ? ridersData : (window.ridersData || []);
    const hit = rds.find(r => String(r.id || '').trim() === id);
    if (hit) {
      const nameEl = document.getElementById('inpNewIssueRiderName');
      const cqEl = document.getElementById('inpNewIssueCaQuan');
      if (nameEl) nameEl.value = hit.name || '';
      if (cqEl) cqEl.value = `${hit.ca || ''} • ${hit.quanDeli || ''}`.replace(/^\s*•\s*|\s*•\s*$/g, '');
    }
  };

  window.luuTaoMoiIssueRider = async function () {
    const btn = document.getElementById('btnSubmitNewIssueRider');
    let riderId = (document.getElementById('inpNewIssueRiderId')?.value || '').trim();
    let riderName = (document.getElementById('inpNewIssueRiderName')?.value || '').trim();
    const mNameId = riderName.match(/^(.*)\((\d{4,10})\)\s*$/);
    if (mNameId) {
      riderName = mNameId[1].trim();
      if (!riderId) riderId = mNameId[2].trim();
    }
    const cqRaw = (document.getElementById('inpNewIssueCaQuan')?.value || '').trim();
    const cqParts = cqRaw.split(/[•|/-]/).map(x => x.trim()).filter(Boolean);
    const payload = {
      loaiIssue: document.getElementById('inpNewIssueLoai')?.value || 'Issue khác',
      riderId,
      riderName,
      ca: cqParts[0] || '—',
      quan: cqParts.slice(1).join(' - ') || '—',
      maDonStr: (document.getElementById('inpNewIssueOrders')?.value || '').trim(),
      chiTiet: (document.getElementById('inpNewIssueChiTiet')?.value || '').trim(),
      noteFte: (document.getElementById('inpNewIssueNoteFte')?.value || '').trim(),
      alertRider: Boolean(document.getElementById('chkNewIssueAlertRider')?.checked)
    };
    if (!payload.riderId && !payload.riderName) {
      toast('Vui lòng nhập Mã Rider hoặc Họ tên Rider!', 'warning');
      return;
    }
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang lưu...'; }
    try {
      const res = await fetch(`${api()}/rider-issues/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Không lưu được Issue');
      toast(data.message || '✅ Đã tạo Issue Rider!', 'success', 3500);
      ['inpNewIssueRiderId', 'inpNewIssueRiderName', 'inpNewIssueCaQuan', 'inpNewIssueOrders', 'inpNewIssueChiTiet', 'inpNewIssueNoteFte'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      window.toggleFormThemIssueRider(false);
      await window.taiDanhSachIssueRider(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
  };

  window.capNhatBadgeIssueRiderStaff = async function () {
    let u = window.currentUser;
    if (!u) { try { u = JSON.parse(localStorage.getItem('KV2_LOGGED_USER') || 'null'); } catch (e) {} }
    if (!u || String(u.role || '').toUpperCase() === 'RIDER') return;
    try {
      const res = await fetch(`${api()}/rider-issues/list`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) return;
      window._kv2IssueRiderData = data;
      const openCnt = Number(data.stats?.waiting || 0) + Number(data.stats?.processing || 0);
      ['badgeIssueRiderOpenSb', 'badgeIssueRiderTicker', 'badgeIssueRiderMobDrawer'].forEach(id => {
        const b = document.getElementById(id);
        if (!b) return;
        if (openCnt > 0) { b.innerText = openCnt; b.classList.remove('d-none'); }
        else b.classList.add('d-none');
      });
    } catch (e) {}
  };

  window.moModalXuLyIssueRider = async function (filterLoai = 'ALL') {
    ensureModalXuLyIssueRiderDOM();
    const selLoai = document.getElementById('selIssueFilterLoai');
    if (selLoai) selLoai.value = filterLoai || 'ALL';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalXuLyIssueRider')).show();
    if (typeof window.kiemTraHuongDanMucFte === 'function') {
      setTimeout(() => window.kiemTraHuongDanMucFte('issueRider', false), 320);
    }
    await window.taiDanhSachIssueRider(true);
  };

  window.taiDanhSachIssueRider = async function (force = false) {
    const tbody = document.getElementById('tbodyXuLyIssueRider');
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải danh sách Issue Rider từ Sheet...</td></tr>';
    try {
      const res = await fetch(`${api()}/rider-issues/list${force ? '?force=1&_t=' + Date.now() : ''}`, {
        credentials: 'same-origin',
        cache: 'no-store'
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi tải dữ liệu');
      window._kv2IssueRiderData = data;
      const lnk = document.getElementById('lnkSheetIssueRider');
      if (lnk && data.sheetUrl) lnk.href = data.sheetUrl;
      const openCnt = Number(data.stats?.waiting || 0) + Number(data.stats?.processing || 0);
      ['badgeIssueRiderOpenSb', 'badgeIssueRiderTicker', 'badgeIssueRiderMobDrawer'].forEach(id => {
        const b = document.getElementById(id);
        if (!b) return;
        if (openCnt > 0) { b.innerText = openCnt; b.classList.remove('d-none'); }
        else b.classList.add('d-none');
      });
      window.renderBangXuLyIssueRider();
    } catch (e) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-danger fw-bold">❌ ${esc(e.message)}</td></tr>`;
    }
  };

  window.onChangeIssueDateFilterMode = function () {
    const mode = document.getElementById('selIssueFilterDateMode')?.value || 'ALL';
    const wrap = document.getElementById('wrapIssueCustomDateRange');
    if (wrap) {
      wrap.classList.toggle('d-none', mode !== 'CUSTOM');
      wrap.classList.toggle('d-flex', mode === 'CUSTOM');
    }
    window.renderBangXuLyIssueRider();
  };

  function parseIssueItemIsoDate(it) {
    if (it?.iso && /^\d{4}-\d{2}-\d{2}$/.test(String(it.iso).trim())) return String(it.iso).trim();
    const raw = String(it?.ngay || it?.ngayGhiNhan || it?.timestamp || '').trim();
    if (!raw) return '';
    let m = raw.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (m) return `${m[1]}-${String(parseInt(m[2], 10)).padStart(2, '0')}-${String(parseInt(m[3], 10)).padStart(2, '0')}`;
    m = raw.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (m) {
      const y = m[3].length === 2 ? `20${m[3]}` : m[3];
      return `${y}-${String(parseInt(m[2], 10)).padStart(2, '0')}-${String(parseInt(m[1], 10)).padStart(2, '0')}`;
    }
    return '';
  }

  window.donTrungIssueRiderTrenSheet = async function (btnEl) {
    if (!confirm('Gộp sạch mã vận đơn & xóa hẳn các dòng trùng lặp trên Sheet XU_LY_ISSUE_RIDER?')) return;
    const orig = btnEl ? btnEl.innerHTML : '';
    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang dọn...'; }
    try {
      const res = await fetch(`${api()}/rider-issues/dedup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin'
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi dọn trùng Sheet');
      toast(data.message || '✅ Đã dọn sạch dòng trùng trên Sheet!', 'success', 4200);
      await window.taiDanhSachIssueRider(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
    }
  };

  window.renderBangXuLyIssueRider = function () {
    const d = window._kv2IssueRiderData;
    const tbody = document.getElementById('tbodyXuLyIssueRider');
    const kpiBar = document.getElementById('issueRiderKpiBar');
    const footer = document.getElementById('footerIssueRiderCount');
    if (!d || !tbody) return;

    const dupCnt = Number(d.duplicateRowsCount || 0);
    const btnDedup = document.getElementById('btnDedupIssueRiderSheet');
    const cntDedup = document.getElementById('cntDedupIssueRiderSheet');
    if (btnDedup) btnDedup.classList.toggle('d-none', dupCnt <= 0);
    if (cntDedup) cntDedup.textContent = String(dupCnt);

    const st = d.stats || {};
    if (kpiBar) {
      kpiBar.innerHTML = `
        <span class="badge bg-dark py-1 px-2">Tổng: ${st.total || 0}</span>
        <span class="badge bg-danger py-1 px-2">🚨 Chờ gặp FTE: ${st.waiting || 0}</span>
        <span class="badge bg-warning text-dark py-1 px-2">🔄 Đang xử lý: ${st.processing || 0}</span>
        <span class="badge bg-success py-1 px-2">✅ Đã xong: ${st.done || 0}</span>
        <span class="badge bg-primary py-1 px-2">🔔 Đang báo App RD: ${st.alertingRider || 0}</span>
        ${dupCnt > 0 ? `<span class="badge bg-secondary py-1 px-2" title="Giao diện đã tự gộp không hiện trùng; bấm nút Dọn trùng để xóa hẳn trên Sheet">🧹 Đã gộp ${dupCnt} dòng trùng</span>` : ''}`;
    }

    const fDateMode = document.getElementById('selIssueFilterDateMode')?.value || 'ALL';
    const fFromIso = (document.getElementById('inpIssueFromDate')?.value || '').trim();
    const fToIso = (document.getElementById('inpIssueToDate')?.value || '').trim();
    const vnNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const fmtIsoVn = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const isoToday = fmtIsoVn(vnNow);
    const isoYesterday = fmtIsoVn(new Date(vnNow.getTime() - 86400000));
    const isoLast7 = fmtIsoVn(new Date(vnNow.getTime() - 6 * 86400000));

    const fQuan = document.getElementById('selIssueFilterQuan')?.value || 'ALL';
    const fCa = document.getElementById('selIssueFilterCa')?.value || 'ALL';
    const fStatus = document.getElementById('selIssueFilterStatus')?.value || 'ALL';
    const fLoai = document.getElementById('selIssueFilterLoai')?.value || 'ALL';
    const kw = (document.getElementById('txtIssueFilterSearch')?.value || '').trim().toLowerCase();

    const filtered = (d.items || []).filter(it => {
      if (fDateMode !== 'ALL') {
        const itemIso = parseIssueItemIsoDate(it);
        if (fDateMode === 'TODAY' && itemIso !== isoToday) return false;
        if (fDateMode === 'YESTERDAY' && itemIso !== isoYesterday) return false;
        if (fDateMode === 'LAST7' && (!itemIso || itemIso < isoLast7 || itemIso > isoToday)) return false;
        if (fDateMode === 'CUSTOM') {
          if (fFromIso && (!itemIso || itemIso < fFromIso)) return false;
          if (fToIso && (!itemIso || itemIso > fToIso)) return false;
        }
      }
      const isClosed = it.status === 'Đã xử lý xong' || it.status === 'Bỏ qua / Hợp lệ';
      if (fStatus === 'OPEN' && isClosed) return false;
      if (fStatus === 'DONE' && !isClosed) return false;
      if (fStatus !== 'ALL' && fStatus !== 'OPEN' && fStatus !== 'DONE' && it.status !== fStatus) return false;
      if (fLoai !== 'ALL' && it.loaiIssue !== fLoai) return false;
      if (fQuan !== 'ALL' && normDistrictName(it.quan) !== fQuan) return false;
      if (fCa !== 'ALL') {
        const caU = String(it.ca || '').toUpperCase();
        if (fCa === 'COT 1' && caU.includes('2')) return false;
        if (fCa === 'COT 2' && !caU.includes('2')) return false;
      }
      if (typeof window.kv2FteDistrictScope?.matchesDistrict === 'function' && window.kv2FteDistrictScope.isScopeActive()) {
        if (it.quan && it.quan !== '—' && !window.kv2FteDistrictScope.matchesDistrict(it.quan)) return false;
      }
      if (kw && !`${it.riderId} ${it.riderName} ${it.loaiIssue} ${it.maDonStr} ${it.chiTiet} ${it.noteFte} ${it.quan}`.toLowerCase().includes(kw)) return false;
      return true;
    });
    window._kv2IssueRiderFilteredList = filtered;

    if (footer) footer.innerText = `Hiển thị ${filtered.length} / ${(d.items || []).length} trường hợp Issue Rider (Tab ${d.tabName || 'XU_LY_ISSUE_RIDER'})`;
    const cntLbl = document.getElementById('cntSelectedIssueOps12');
    if (cntLbl) cntLbl.innerText = `${filtered.length} dòng lọc`;
    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center py-4 text-muted">Không có trường hợp Issue Rider nào khớp bộ lọc.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.slice(0, 250).map((it, idx) => {
      const safeId = esc(it.issueId).replace(/'/g, "\\'");
      const isClosed = it.status === 'Đã xử lý xong' || it.status === 'Bỏ qua / Hợp lệ';
      const orders = it.maDonList || [];
      const orderLinks = orders.slice(0, 8).map(oid =>
        `<a href="${esc(window.kv2SpxOrderDetailUrl(oid))}" target="_blank" rel="noopener" class="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace text-decoration-none me-1 mb-1" title="Mở chi tiết đơn ${esc(oid)} trên SPX">${esc(oid)} <i class="bi bi-box-arrow-up-right" style="font-size:9px;"></i></a>`
      ).join('') + (orders.length > 8 ? `<span class="badge bg-secondary">+${orders.length - 8} đơn</span>` : '');

      const stSelId = `issSt_${idx}`;
      const outSelId = `issOut_${idx}`;
      const noteInpId = `issNote_${idx}`;
      const alertChkId = `issAlert_${idx}`;

      const outcomes = ['', 'Đã nhắc nhở trực tiếp', 'Yêu cầu giải trình', 'Lập biên bản vi phạm', 'Xác minh hợp lệ / Chuyển đơn', 'Khác'];
      const statuses = ['Chờ gặp FTE', 'Đang xử lý', 'Đã xử lý xong', 'Bỏ qua / Hợp lệ'];

      return `
        <tr class="${isClosed ? 'table-success bg-opacity-25' : (it.alertRider ? 'table-danger bg-opacity-10' : '')}">
          <td class="text-center">
            <input type="checkbox" class="form-check-input chk-issue-ops12" data-issue-id="${esc(it.issueId)}" onchange="window.capNhatDemChonIssueOps12()">
          </td>
          <td class="text-center text-muted small">${idx + 1}</td>
          <td>
            <div class="fw-bold text-dark">${esc(it.ngay)} <span class="text-muted font-monospace small">${esc(it.gioTao)}</span></div>
            <span class="badge ${it.loaiIssue === 'Quét ngoài kho' ? 'bg-danger' : 'bg-warning text-dark'} mt-1">${esc(it.loaiIssue)}</span>
          </td>
          <td>
            <div class="fw-bold text-dark">${esc(it.riderName)}</div>
            <div class="small font-monospace text-primary">${esc(it.riderId)} • <span class="text-secondary">${esc(it.ca)} • ${esc(it.quan)}</span></div>
            <div class="form-check form-switch mt-1 mb-0">
              <input class="form-check-input" type="checkbox" id="${alertChkId}" ${it.alertRider ? 'checked' : ''} ${isClosed ? 'disabled' : ''}>
              <label class="form-check-label small fw-bold ${it.alertRider ? 'text-danger' : 'text-muted'}" for="${alertChkId}" style="font-size:10.5px;">
                ${it.alertRider ? '🔔 Đang báo gặp FTE' : '🔕 Đã tắt cảnh báo'}
              </label>
            </div>
            ${it.riderAckAt ? `<div class="badge bg-success-subtle text-success border border-success-subtle mt-1 text-wrap text-start" style="font-size:9.5px;">🙋 ${esc(it.riderAckAt)}</div>` : ''}
          </td>
          <td>
            ${orderLinks ? `<div class="mb-1">${orderLinks}</div>` : ''}
            <div class="small text-secondary" style="line-height:1.35;">${esc(it.chiTiet || '—')}</div>
          </td>
          <td>
            <select id="${stSelId}" class="form-select form-select-sm fw-bold mb-1" style="font-size:11px;">
              ${statuses.map(s => `<option value="${esc(s)}" ${it.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
            </select>
            <select id="${outSelId}" class="form-select form-select-sm" style="font-size:11px;">
              ${outcomes.map(o => `<option value="${esc(o)}" ${it.outcome === o ? 'selected' : ''}>${o ? esc(o) : '— Hướng xử lý —'}</option>`).join('')}
            </select>
          </td>
          <td>
            <div class="input-group input-group-sm">
              <input type="text" id="${noteInpId}" class="form-control form-control-sm" value="${esc(it.noteFte)}" placeholder="Nhập note xử lý FTE..." onkeydown="if(event.key==='Enter'){ event.preventDefault(); window.luuCapNhatIssueRider('${safeId}','${stSelId}','${outSelId}','${noteInpId}','${alertChkId}',this.nextElementSibling); }">
              <button type="button" class="btn btn-primary fw-bold" title="Lưu lên Sheet XU_LY_ISSUE_RIDER" onclick="window.luuCapNhatIssueRider('${safeId}','${stSelId}','${outSelId}','${noteInpId}','${alertChkId}',this)">
                <i class="bi bi-floppy-fill"></i>
              </button>
            </div>
            ${it.updatedBy ? `<div class="text-muted mt-1" style="font-size:10px;"><i class="bi bi-person-check me-1"></i>${esc(it.updatedBy)} • ${esc(it.updatedAt || '')}</div>` : ''}
          </td>
        </tr>`;
    }).join('');
  };

  window.luuCapNhatIssueRider = async function (issueId, stSelId, outSelId, noteInpId, alertChkId, btnEl) {
    const status = document.getElementById(stSelId)?.value || 'Chờ gặp FTE';
    const outcome = document.getElementById(outSelId)?.value || '';
    const noteFte = (document.getElementById(noteInpId)?.value || '').trim();
    const alertRider = Boolean(document.getElementById(alertChkId)?.checked);

    const orig = btnEl ? btnEl.innerHTML : '';
    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<span class="spinner-border spinner-border-sm"></span>'; }
    try {
      const res = await fetch(`${api()}/rider-issues/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ issueId, status, outcome, noteFte, alertRider })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi lưu Issue');
      toast(data.message || '✅ Đã lưu xử lý Issue Rider!', 'success');
      await window.taiDanhSachIssueRider(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
      if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
    }
  };

  // =========================================================================
  // 11B. BẢNG AUTO GỬI ZALO GROUP (DUYỆT PHÉP / PENDING ATTEMPT / CHỐT ISSUE OPS 1-2 + UP ẢNH)
  // =========================================================================
  window._kv2ZaloGroupsCfgCache = null;
  window._kv2ZaloComposerImages = [];
  window._kv2ZaloComposerActiveChannel = 'ops12Url';

  async function taiCauHinhZaloGroups(force = false) {
    if (!force && window._kv2ZaloGroupsCfgCache) return window._kv2ZaloGroupsCfgCache;
    try {
      const res = await fetch(`${api()}/ops-pro/zalo-groups${force ? '?force=1' : ''}`, { credentials: 'same-origin' });
      const data = await res.json();
      if (res.ok && data && data.success && data.data) {
        window._kv2ZaloGroupsCfgCache = data.data;
        return data.data;
      }
    } catch (e) {}
    return { duyetPhepUrl: '', pendingAttemptUrl: '', ops12Url: '' };
  }

  function nenAnhEvidenceClient(fileOrBlob) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 1280;
          let w = img.width, h = img.height;
          if (w > maxSide || h > maxSide) {
            if (w >= h) { h = Math.round((h * maxSide) / w); w = maxSide; }
            else { w = Math.round((w * maxSide) / h); h = maxSide; }
          }
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = c.toDataURL('image/png');
          c.toBlob((blob) => resolve({ dataUrl, blob, name: fileOrBlob.name || `anh_${Date.now()}.png` }), 'image/png');
        };
        img.onerror = () => resolve(null);
        img.src = reader.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(fileOrBlob);
    });
  }

  function renderZaloComposerImagesPreview() {
    const wrap = document.getElementById('kv2ZaloImgPreviewWrap');
    const copyImgBtn = document.getElementById('btnKv2ZaloCopyFirstImg');
    if (!wrap) return;
    const arr = window._kv2ZaloComposerImages || [];
    if (copyImgBtn) copyImgBtn.classList.toggle('d-none', arr.length === 0);
    if (arr.length === 0) {
      wrap.innerHTML = '<div class="small text-muted fst-italic">Chưa đính kèm ảnh. Bấm <b>Up ảnh</b> hoặc nhấn <b>Ctrl + V</b> dán ảnh chụp màn hình trực tiếp vào đây.</div>';
      return;
    }
    wrap.innerHTML = arr.map((img, i) => `
      <div class="position-relative border rounded-3 overflow-hidden bg-white shadow-sm" style="width:112px; height:84px;">
        <img src="${img.dataUrl}" alt="Ảnh ${i + 1}" style="width:100%; height:100%; object-fit:cover; cursor:pointer;" onclick="window.copyAnhTrongZaloComposer(${i})" title="Bấm để Copy ảnh này dán vào Zalo">
        <button type="button" class="btn btn-danger btn-xs position-absolute top-0 end-0 m-1 py-0 px-1" style="font-size:10px; line-height:1.2;" onclick="window.xoaAnhTrongZaloComposer(${i})" title="Xóa ảnh">✕</button>
        <span class="badge bg-dark bg-opacity-75 position-absolute bottom-0 start-0 m-1" style="font-size:9px;">Ảnh ${i + 1}</span>
      </div>`).join('');
  }

  window.xoaAnhTrongZaloComposer = function (idx) {
    window._kv2ZaloComposerImages.splice(idx, 1);
    renderZaloComposerImagesPreview();
  };

  window.copyAnhTrongZaloComposer = async function (idx = 0) {
    const item = (window._kv2ZaloComposerImages || [])[idx];
    if (!item) return toast('Chưa có ảnh để sao chép!', 'warning');
    try {
      if (item.blob && navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': item.blob })]);
        toast(`✅ Đã sao chép Ảnh #${idx + 1} — Sang Group Zalo nhấn Ctrl + V để gửi ngay!`, 'success', 3800);
        return;
      }
    } catch (e) {}
    const a = document.createElement('a');
    a.href = item.dataUrl;
    a.download = item.name || `KV2_BaoCao_${idx + 1}.png`;
    a.click();
    toast(`📥 Đã tải xuống Ảnh #${idx + 1} để gửi lên Zalo!`, 'info', 3000);
  };

  window.xuLyChonAnhZaloComposer = async function (fileList) {
    if (!fileList || fileList.length === 0) return;
    for (const f of Array.from(fileList).slice(0, 6)) {
      if (!f.type || !f.type.startsWith('image/')) continue;
      const item = await nenAnhEvidenceClient(f);
      if (item) window._kv2ZaloComposerImages.push(item);
    }
    renderZaloComposerImagesPreview();
    toast(`🖼️ Đã đính kèm ${window._kv2ZaloComposerImages.length} ảnh bằng chứng!`, 'success', 2500);
  };

  function ensureAutoZaloComposerModalDOM() {
    let el = document.getElementById('modalKv2AutoZaloSender');
    if (el) return el;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalKv2AutoZaloSender" tabindex="-1" style="z-index:1095;">
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
            <div class="modal-header text-white py-2 px-3" style="background:linear-gradient(135deg,#0068ff,#0284c7);">
              <div>
                <h6 class="modal-title fw-bold mb-0" id="kv2ZaloModalTitle"><i class="bi bi-chat-dots-fill me-2"></i>GỬI NHANH LÊN GROUP ZALO</h6>
                <div class="small opacity-85" id="kv2ZaloModalSub" style="font-size:11px;">Tin nhắn đã soạn sẵn — Bấm 1 chạm để Copy &amp; mở thẳng Group Zalo!</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3 bg-light">
              <div class="bg-white border rounded-3 p-2 px-3 mb-2 shadow-sm">
                <label class="form-label small fw-bold text-primary mb-1"><i class="bi bi-link-45deg me-1"></i>Link Group Zalo đích (lưu 1 lần, tự nhớ cho các lần sau):</label>
                <div class="input-group input-group-sm">
                  <input type="url" id="inpKv2ZaloGroupUrl" class="form-control font-monospace" placeholder="Dán link Group Zalo (VD: https://zalo.me/g/xxxxxx)...">
                  <button type="button" class="btn btn-outline-primary fw-bold" id="btnSaveKv2ZaloGroupUrl" onclick="window.luuLinkGroupZaloHienTai()">
                    <i class="bi bi-floppy-fill me-1"></i>Lưu link
                  </button>
                </div>
              </div>
              <div class="bg-white border rounded-3 p-2 px-3 mb-2 shadow-sm">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <label class="form-label small fw-bold text-dark mb-0"><i class="bi bi-card-text me-1"></i>Nội dung tin nhắn gửi Group Zalo (chỉnh sửa tự do trước khi gửi):</label>
                  <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2 fw-semibold" style="font-size:11px;" onclick="window.copyNoiDungZaloComposer(false)">
                    <i class="bi bi-clipboard me-1"></i>Chỉ Copy tin
                  </button>
                </div>
                <textarea id="txtKv2ZaloMessageBody" class="form-control form-control-sm font-monospace" rows="9" style="font-size:12px; line-height:1.45;"></textarea>
              </div>
              <div class="bg-white border rounded-3 p-2 px-3 shadow-sm" id="boxKv2ZaloImageSection">
                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <span class="small fw-bold text-dark"><i class="bi bi-images text-success me-1"></i>Ảnh đính kèm / Bằng chứng (có thể nhấn <b>Ctrl + V</b> để dán ảnh):</span>
                  <div class="d-flex gap-1">
                    <label class="btn btn-xs btn-outline-primary fw-bold mb-0 py-0 px-2" style="font-size:11px; cursor:pointer;">
                      <i class="bi bi-upload me-1"></i>Up ảnh
                      <input type="file" accept="image/*" multiple class="d-none" onchange="window.xuLyChonAnhZaloComposer(this.files); this.value='';">
                    </label>
                    <button type="button" class="btn btn-xs btn-success fw-bold py-0 px-2 d-none" id="btnKv2ZaloCopyFirstImg" style="font-size:11px;" onclick="window.copyAnhTrongZaloComposer(0)">
                      <i class="bi bi-clipboard-image me-1"></i>Copy Ảnh dán Zalo
                    </button>
                  </div>
                </div>
                <div id="kv2ZaloImgPreviewWrap" class="d-flex flex-wrap gap-2"></div>
              </div>
            </div>
            <div class="modal-footer bg-white py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span class="small text-muted">💡 Mở Group Zalo xong nhấn <b>Ctrl + V</b> để dán ngay.</span>
              <div class="d-flex gap-2">
                <button type="button" class="btn btn-sm btn-outline-secondary fw-bold" data-bs-dismiss="modal">Đóng</button>
                <button type="button" class="btn btn-sm btn-primary fw-bold px-3 shadow-sm" onclick="window.copyNoiDungZaloComposer(true)">
                  <i class="bi bi-send-fill me-1"></i>Copy Tin &amp; Mở Group Zalo
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);
    el = document.getElementById('modalKv2AutoZaloSender');
    el.addEventListener('paste', async (ev) => {
      const items = ev.clipboardData?.items;
      if (!items) return;
      for (const it of items) {
        if (it.type && it.type.startsWith('image/')) {
          const blob = it.getAsFile();
          if (blob) {
            const packed = await nenAnhEvidenceClient(blob);
            if (packed) {
              window._kv2ZaloComposerImages.push(packed);
              renderZaloComposerImagesPreview();
              toast('🖼️ Đã dán ảnh bằng chứng vào bảng gửi Zalo!', 'success', 2400);
            }
          }
        }
      }
    });
    return el;
  }

  window.luuLinkGroupZaloHienTai = async function () {
    const ch = window._kv2ZaloComposerActiveChannel || 'ops12Url';
    const url = (document.getElementById('inpKv2ZaloGroupUrl')?.value || '').trim();
    const btn = document.getElementById('btnSaveKv2ZaloGroupUrl');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span>'; }
    try {
      const res = await fetch(`${api()}/ops-pro/zalo-groups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ [ch]: url })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Lỗi lưu link');
      window._kv2ZaloGroupsCfgCache = data.data;
      toast('✅ Đã lưu link Group Zalo — các lần sau sẽ mở đúng Group này!', 'success');
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-floppy-fill me-1"></i>Lưu link'; }
    }
  };

  window.copyNoiDungZaloComposer = async function (openGroup = true) {
    const txt = (document.getElementById('txtKv2ZaloMessageBody')?.value || '').trim();
    const url = (document.getElementById('inpKv2ZaloGroupUrl')?.value || '').trim();
    try {
      await navigator.clipboard.writeText(txt);
      toast(openGroup ? '✅ Đã copy tin nhắn — Đang mở Group Zalo (nhấn Ctrl + V để gửi)!' : '✅ Đã copy nội dung tin nhắn!', 'success', 3800);
    } catch (e) {
      toast('⚠️ Trình duyệt chặn tự copy — vui lòng bôi đen khung chữ rồi nhấn Ctrl+C!', 'warning');
    }
    if (openGroup) {
      if (url && /^https?:\/\//i.test(url)) {
        window.open(url, '_blank', 'noopener');
      } else {
        toast('💡 Chưa có link Group Zalo — dán link https://zalo.me/g/... vào ô trên rồi bấm "Lưu link" nhé!', 'info', 4500);
      }
    }
  };

  window.kv2OpenAutoZaloComposer = async function ({ channelKey = 'ops12Url', title = '', subtitle = '', defaultMessage = '', initialImages = [] } = {}) {
    const modalEl = ensureAutoZaloComposerModalDOM();
    window._kv2ZaloComposerActiveChannel = channelKey;
    window._kv2ZaloComposerImages = Array.isArray(initialImages) ? [...initialImages] : [];
    const titleEl = document.getElementById('kv2ZaloModalTitle');
    const subEl = document.getElementById('kv2ZaloModalSub');
    const txtEl = document.getElementById('txtKv2ZaloMessageBody');
    const urlEl = document.getElementById('inpKv2ZaloGroupUrl');
    if (titleEl) titleEl.innerHTML = `<i class="bi bi-chat-dots-fill me-2"></i>${esc(title || 'GỬI LÊN GROUP ZALO')}`;
    if (subEl) subEl.textContent = subtitle || 'Tin nhắn đã soạn sẵn — Bấm Copy & Mở Group Zalo!';
    if (txtEl) txtEl.value = defaultMessage || '';
    renderZaloComposerImagesPreview();

    if (typeof window.kv2ShowStackedModal === 'function') window.kv2ShowStackedModal(modalEl);
    else bootstrap.Modal.getOrCreateInstance(modalEl).show();

    const cfg = await taiCauHinhZaloGroups(false);
    if (urlEl) urlEl.value = cfg[channelKey] || '';
  };

  window.toggleChonTatCaIssueOps12 = function (checked) {
    document.querySelectorAll('#tbodyXuLyIssueRider .chk-issue-ops12').forEach(cb => { cb.checked = Boolean(checked); });
    window.capNhatDemChonIssueOps12();
  };

  window.capNhatDemChonIssueOps12 = function () {
    const checkedCnt = document.querySelectorAll('#tbodyXuLyIssueRider .chk-issue-ops12:checked').length;
    const totalFiltered = (window._kv2IssueRiderFilteredList || []).length;
    const el = document.getElementById('cntSelectedIssueOps12');
    if (el) el.innerText = checkedCnt > 0 ? `${checkedCnt} đã chọn` : `${totalFiltered} dòng lọc`;
  };

  window.moModalChotIssueGuiOps12 = function () {
    const filtered = window._kv2IssueRiderFilteredList || [];
    const checkedIds = new Set(Array.from(document.querySelectorAll('#tbodyXuLyIssueRider .chk-issue-ops12:checked')).map(cb => cb.getAttribute('data-issue-id')));
    const chosen = checkedIds.size > 0 ? filtered.filter(it => checkedIds.has(String(it.issueId))) : filtered;
    if (chosen.length === 0) {
      toast('Chưa có Issue Rider nào trong bộ lọc hiện tại để chốt gửi OPS 1-2!', 'warning');
      return;
    }
    const fQuan = document.getElementById('selIssueFilterQuan')?.value || 'ALL';
    const fCa = document.getElementById('selIssueFilterCa')?.value || 'ALL';
    const nowStr = new Date().toLocaleString('vi-VN', { hour12: false });
    const fteName = (window.currentUser && (window.currentUser.fullName || window.currentUser.name || window.currentUser.username)) || 'FTE KV2';

    const byQuan = {};
    chosen.forEach(it => {
      const q = it.quan && it.quan !== '—' ? it.quan : 'KV2';
      if (!byQuan[q]) byQuan[q] = [];
      byQuan[q].push(it);
    });

    const lines = [
      `📌 [BÁO CÁO CHỐT XỬ LÝ ISSUE RIDER → OPS 1-2]`,
      `🕒 Thời gian: ${nowStr} • Phụ trách: ${fteName}`,
      `📍 Phạm vi: ${fQuan === 'ALL' ? 'Toàn KV2' : fQuan} • Ca: ${fCa === 'ALL' ? 'COT 1 + COT 2' : fCa} • Tổng: ${chosen.length} trường hợp`,
      `────────────────────────`
    ];
    Object.entries(byQuan).forEach(([q, list]) => {
      lines.push(`\n🔹 ${q.toUpperCase()} (${list.length} RD):`);
      list.forEach((it, i) => {
        const ordersShort = (it.maDonList || []).slice(0, 5).join(', ') + ((it.maDonList || []).length > 5 ? ` (+${it.maDonList.length - 5} đơn)` : '');
        lines.push(`${i + 1}. [${it.loaiIssue}] ${it.riderName} (${it.riderId}) • ${it.ca || '—'}`);
        if (ordersShort) lines.push(`   • Mã đơn: ${ordersShort}`);
        if (it.chiTiet) lines.push(`   • Chi tiết: ${it.chiTiet.slice(0, 140)}`);
        lines.push(`   • Hướng xử lý / Note FTE: ${[it.status, it.outcome, it.noteFte].filter(Boolean).join(' — ') || 'Đang xử lý'}`);
      });
    });
    lines.push(`\n📎 Đính kèm ảnh bằng chứng bên dưới. Nhờ OPS 1-2 hỗ trợ ghi nhận & xử lý ạ!`);

    window.kv2OpenAutoZaloComposer({
      channelKey: 'ops12Url',
      title: `CHỐT XỬ LÝ ISSUE RIDER GỬI OPS 1-2 (${chosen.length} mục)`,
      subtitle: 'Tải lên hoặc dán Ctrl+V ảnh bằng chứng rồi bấm Copy & Mở Group Zalo OPS 1-2',
      defaultMessage: lines.join('\n')
    });
  };

  // =========================================================================
  // 12. HỆ THỐNG PHÂN QUYỀN QUẢN QUẬN CHO FTE (GIẢM TẢI KHỐI LƯỢNG CÔNG VIỆC)
  // =========================================================================
  const ALL_KV2_DISTRICTS = ['Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh'];
  function normDistrictName(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (!s || s === 'all' || s === 'tất cả') return '';
    if (s.includes('bình thạnh') || s.includes('binh thanh') || s === 'bt' || s.includes('b.thạnh')) return 'Bình Thạnh';
    if (s.includes('quận 2') || s.includes('quan 2') || /\bq\.?\s*2\b/.test(s)) return 'Quận 2';
    if (s.includes('quận 4') || s.includes('quan 4') || /\bq\.?\s*4\b/.test(s)) return 'Quận 4';
    if (s.includes('quận 7') || s.includes('quan 7') || /\bq\.?\s*7\b/.test(s)) return 'Quận 7';
    if (s.includes('quận 9') || s.includes('quan 9') || /\bq\.?\s*9\b/.test(s)) return 'Quận 9';
    return String(raw || '').trim();
  }

  let _fteScopePausedAllView = false;

  window.kv2FteDistrictScope = {
    ALL_DISTRICTS: ALL_KV2_DISTRICTS,
    normDistrictName,
    getAssignedDistricts() {
      const u = window.currentUser;
      if (!u) return [];
      const role = String(u.role || '').toUpperCase();
      if (role === 'SUPER_ADMIN' || role === 'RIDER') return [];
      const sc = u.permissions && u.permissions._districtScope;
      if (!sc || !Array.isArray(sc.districts)) return [];
      return [...new Set(sc.districts.map(normDistrictName).filter(Boolean))];
    },
    isStrict() {
      const u = window.currentUser;
      if (!u || String(u.role || '').toUpperCase() === 'SUPER_ADMIN') return false;
      return Boolean(u.permissions?._districtScope?.strict === true);
    },
    isScopeActive() {
      const assigned = this.getAssignedDistricts();
      if (assigned.length === 0) return false;
      if (this.isStrict()) return true;
      return !_fteScopePausedAllView;
    },
    matchesDistrict(rawQuan) {
      if (!this.isScopeActive()) return true;
      const assigned = this.getAssignedDistricts();
      if (assigned.length === 0) return true;
      const norm = normDistrictName(rawQuan);
      if (!norm) return true;
      return assigned.includes(norm);
    },
    toggleAllView() {
      if (this.isStrict()) {
        toast('🔒 Tài khoản của bạn đang ở chế độ khóa cứng theo Quận được Super Admin giao!', 'warning', 3200);
        return;
      }
      _fteScopePausedAllView = !_fteScopePausedAllView;
      this.renderBar();
      this.applyToActiveViews();
      toast(_fteScopePausedAllView ? '🌐 Đã mở rộng xem Toàn KV2 (hỗ trợ đồng đội)' : `📍 Đã bật lại lọc theo Quận phụ trách (${this.getAssignedDistricts().join(', ')})`, 'info', 2800);
    },
    applyToActiveViews() {
      try {
        const assigned = this.getAssignedDistricts();
        const active = this.isScopeActive();
        // Đồng bộ bộ lọc Quận ở Tuyến Rider, Lịch OFF, Duyệt đơn OFF, Xếp BK Deli, Performance & Issue RD
        const selQ1 = document.getElementById('riderFilterQuanDeli');
        if (selQ1) {
          if (active && assigned.length === 1) {
            const optExists = Array.from(selQ1.options || []).some(o => o.value === assigned[0]);
            if (optExists) selQ1.value = assigned[0];
          } else if (!active) {
            selQ1.value = '';
          }
        }
        if (typeof window.filterRiderData === 'function') window.filterRiderData();
        if (typeof window.renderBangDuyetOffDaLoc === 'function') window.renderBangDuyetOffDaLoc();
        if (typeof window.renderTableNewOff === 'function') window.renderTableNewOff(true);
        if (typeof window.renderBangCanhBaoPerfLive === 'function') window.renderBangCanhBaoPerfLive();
        if (typeof window.renderBangXuLyIssueRider === 'function') window.renderBangXuLyIssueRider();
        if (typeof window.apDungBoLocCotTrai === 'function') {
          window.apDungBoLocCotTrai('COT1');
          window.apDungBoLocCotTrai('COT2');
        }
        if (typeof window.taiHangDoiViecDoTrongCa === 'function') {
          window.taiHangDoiViecDoTrongCa(false);
        }
      } catch (e) {}
    },
    renderBar() {
      const bar = document.getElementById('kv2FteDistrictScopeBar');
      if (!bar) return;
      const assigned = this.getAssignedDistricts();
      if (assigned.length === 0) {
        bar.classList.add('d-none');
        bar.innerHTML = '';
        return;
      }
      const strict = this.isStrict();
      const active = this.isScopeActive();
      const shortLabels = assigned.map(q => q.replace('Quận ', 'Q.')).join(', ');
      bar.classList.remove('d-none');
      bar.innerHTML = `
        <div class="mx-2 mx-md-3 mb-2 py-1 px-3 rounded-3 border d-flex flex-wrap align-items-center justify-content-between gap-2 shadow-sm" style="background:${active ? 'linear-gradient(90deg,#eff6ff,#f0fdf4)' : '#fffbeb'}; border-color:${active ? '#93c5fd' : '#fcd34d'} !important; font-size:12px;">
          <div class="d-flex align-items-center flex-wrap gap-2">
            <span class="badge ${active ? 'bg-primary' : 'bg-warning text-dark'} fw-bold"><i class="bi bi-geo-alt-fill me-1"></i>PHÂN QUYỀN QUẬN FTE</span>
            <span class="fw-bold text-dark">Phụ trách: <span class="text-primary">${esc(shortLabels)}</span></span>
            ${strict
              ? '<span class="badge bg-danger-subtle text-danger border border-danger-subtle" style="font-size:10px;">🔒 Khóa cứng theo quận</span>'
              : `<span class="badge ${active ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-warning-subtle text-dark border border-warning'}" style="font-size:10px;">${active ? '✅ Đang lọc gọn theo quận phụ trách' : '🌐 Đang mở rộng xem Toàn KV2'}</span>`}
          </div>
          ${!strict ? `
            <button type="button" class="btn btn-xs ${active ? 'btn-outline-primary bg-white' : 'btn-primary'} fw-bold py-0 px-2" style="font-size:11px;" onclick="window.kv2FteDistrictScope.toggleAllView()">
              ${active ? '🌐 Xem toàn KV2 (Hỗ trợ)' : '📍 Quay về Quận của tôi'}
            </button>` : ''}
        </div>`;
    },
    init(user) {
      _fteScopePausedAllView = false;
      this.renderBar();
      setTimeout(() => this.applyToActiveViews(), 600);
    }
  };

  // =========================================================================
  // 14. NẠP ĐỊA CHỈ GIAO HÀNG TỪ MÀN HÌNH / PDF AWB MÁY KHO CHO RIDER COI
  //     (3 CÁCH CỰC NHANH: PDF AWB • DÁN MÀN HÌNH/EXCEL • BOOKMARKLET 1 CHẠM)
  //     TỰ ĐỘNG XÓA SẠCH SĐT KHÁCH HÀNG — BỀN VỮNG QUA GOOGLE SHEET AWB_ADDRESS_CACHE
  // =========================================================================
  let _awbStatsData = null;
  let _awbDraftItems = []; // [{ orderId, address, ward, district, sortCode }]
  let _awbPdfJsPromise = null;

  function cleanAwbAddrClient(rawText) {
    let s = String(rawText || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    s = s.replace(/(?:sđt|sdt|đt|dt|tel|phone|mobile|liên\s*hệ|lh)\s*[:.\-]?\s*[\d*xX+\s().\-]{6,20}/gi, ' ');
    s = s.replace(/(?:\+?84|(?:^|[^\d/])0)(?:[\s.\-]*\d){8,10}\b/g, (m) => (m[0] && !/[\d+]/.test(m[0]) ? m[0] + ' ' : ' '));
    s = s.replace(/\b\d{0,4}\s*\*{2,}\s*\d{0,5}\b/g, ' ');
    s = s.replace(/\b\d{9,11}\b/g, ' ');
    s = s.replace(/^(?:đến|to|người nhận|địa chỉ giao hàng|địa chỉ|address|recipient|buyer|giao đến|deliver to)\s*[:.\-]\s*/i, '');
    s = s.replace(/\(\s*\)/g, ' ').replace(/,\s*,+/g, ', ').replace(/\s*,\s*/g, ', ').replace(/\s{2,}/g, ' ').replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, '').trim();
    if (s.length > 220) s = s.slice(0, 220).trim();
    return s;
  }

  function parseAwbTextClient(rawText) {
    const txt = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!txt) return [];
    // Hỗ trợ JSON xuất từ Bookmarklet nếu người dùng copy JSON
    if (txt.startsWith('{') && txt.includes('"kv2Awb"')) {
      try {
        const parsed = JSON.parse(txt);
        if (Array.isArray(parsed.items)) {
          return parsed.items.map(it => ({
            orderId: String(it.orderId || '').trim().toUpperCase(),
            address: cleanAwbAddrClient(it.address || ''),
            ward: String(it.ward || '').trim(),
            district: String(it.district || '').trim(),
            sortCode: String(it.sortCode || '').trim().toUpperCase()
          })).filter(it => /^(?:VN|SPXVN)[0-9A-Z]{8,22}$/.test(it.orderId) && it.address.length >= 6);
        }
      } catch (e) {}
    }

    const results = new Map();
    const orderIdRegex = /\b(VN[0-9A-Z]{8,22}|SPXVN[0-9A-Z]{8,20})\b/gi;
    const sortCodeRegex = /\b((?:HCA|HCB|HCM|SDD|HN|DN|BD|CT)-[A-Z0-9-]{4,24})\b/i;

    const addItem = (oidRaw, addrRaw, sortRaw = '') => {
      const oid = String(oidRaw || '').trim().toUpperCase();
      if (!/^(?:VN|SPXVN)[0-9A-Z]{8,22}$/.test(oid)) return;
      const cleaned = cleanAwbAddrClient(addrRaw);
      if (!cleaned || cleaned.length < 6) return;
      if (/^[A-Z0-9\-_/\s]+$/.test(cleaned) && cleaned.length < 28 && !/\d+\s+[A-Za-z]/.test(cleaned)) return;
      const prev = results.get(oid);
      if (!prev || cleaned.length > prev.address.length) {
        results.set(oid, {
          orderId: oid,
          address: cleaned,
          ward: '',
          district: '',
          sortCode: String(sortRaw || '').trim().toUpperCase()
        });
      }
    };

    // Cách A: Dạng bảng / Excel / TSV / Pipe
    const lines = txt.split('\n').map(l => l.trim()).filter(Boolean);
    let tabularHits = 0;
    for (const line of lines) {
      const m = line.match(/^(?:\d+[\t|,.\s]+)?(VN[0-9A-Z]{8,22}|SPXVN[0-9A-Z]{8,20})\s*[\t|,;\-–—:]\s*(.+)$/i);
      if (m) {
        let rest = m[2].trim();
        const sortM = rest.match(sortCodeRegex);
        const sortCode = sortM ? sortM[1] : '';
        if (sortCode) rest = rest.replace(sortCode, ' ');
        if (rest.includes('\t')) {
          const cols = rest.split('\t').map(c => c.trim()).filter(Boolean);
          rest = cols.find(c => /(?:đường|phường|quận|p\.|q\.|hẻm|chung cư|tòa|số|hcm|tp\.|bình thạnh|thủ đức|\/)/i.test(c))
            || cols.sort((a, b) => b.length - a.length)[0] || '';
        }
        addItem(m[1], rest, sortCode);
        tabularHits++;
      }
    }
    if (tabularHits >= Math.max(1, Math.floor(lines.length * 0.4)) && results.size > 0) {
      return Array.from(results.values());
    }

    // Cách B: Dạng nhãn AWB nhiều dòng (PDF / Ctrl+A màn hình AWB Print)
    const matches = [];
    let mm;
    orderIdRegex.lastIndex = 0;
    while ((mm = orderIdRegex.exec(txt)) !== null) {
      matches.push({ oid: mm[1].toUpperCase(), index: mm.index, end: mm.index + mm[0].length });
    }
    const blocks = [];
    for (const hit of matches) {
      const last = blocks[blocks.length - 1];
      if (last && last.oid === hit.oid && (hit.index - last.index) < 550) continue;
      blocks.push(hit);
    }

    for (let i = 0; i < blocks.length; i++) {
      const cur = blocks[i];
      const nextStart = i + 1 < blocks.length ? blocks[i + 1].index : txt.length;
      const prevEnd = i > 0 ? blocks[i - 1].end : 0;
      const afterChunk = txt.slice(cur.end, Math.min(nextStart, cur.end + 1400));
      const beforeChunk = txt.slice(Math.max(prevEnd, cur.index - 450), cur.index);
      const fullChunk = afterChunk.length >= 25 ? afterChunk : (afterChunk + '\n' + beforeChunk);
      const sortM = (afterChunk + ' ' + beforeChunk).match(sortCodeRegex);
      const sortCode = sortM ? sortM[1] : '';

      let extractedAddr = '';
      const toBlockM = fullChunk.match(/(?:^|\n|\s)(?:Đến|To|Người\s*nhận|Địa\s*chỉ(?:\s*giao(?:\s*hàng)?)?|Giao\s*đến|Recipient|Deliver\s*to)\s*[:.\-]?\s*([\s\S]{8,380}?)(?=\n\s*(?:Từ|From|Người\s*gửi|Sender|Tiền\s*thu|COD|Nội\s*dung|Sản\s*phẩm|Product|Khối\s*lượng|Weight|Ngày\s*đặt|Order\s*ID|Mã\s*đơn|Chữ\s*ký|VN[0-9A-Z]{8,}|$)|$)/i);
      if (toBlockM && toBlockM[1]) {
        const subLines = toBlockM[1].split('\n').map(x => x.trim()).filter(Boolean);
        if (subLines.length >= 2 && !/(\d|,|phường|quận|đường|p\.|q\.|hẻm|chung cư|tp)/i.test(subLines[0])) {
          extractedAddr = subLines.slice(1).join(', ');
        } else {
          extractedAddr = subLines.join(', ');
        }
      }
      if (!extractedAddr || cleanAwbAddrClient(extractedAddr).length < 8) {
        const chunkLines = fullChunk.split('\n').map(x => x.trim()).filter(Boolean);
        let inSender = false;
        const addrLines = [];
        for (const ln of chunkLines) {
          if (/^(?:từ|from|người\s*gửi|sender)\b/i.test(ln)) { inSender = true; continue; }
          if (/^(?:đến|to|người\s*nhận|recipient|địa\s*chỉ)\b/i.test(ln)) { inSender = false; }
          if (inSender) continue;
          if (/^(?:cod|tiền thu|khối lượng|weight|sản phẩm|chữ ký|mã đơn|order|spx|shopee)/i.test(ln)) continue;
          if (/(?:phường|quận|đường|p\.\s*\d|q\.\s*\d|bình thạnh|thủ đức|hồ chí minh|tp\.?\s*hcm|hẻm|chung cư|tòa nhà|lầu|tầng)/i.test(ln)) {
            addrLines.push(ln);
            if (addrLines.length >= 2) break;
          }
        }
        if (addrLines.length > 0) extractedAddr = addrLines.join(', ');
      }
      if (extractedAddr) addItem(cur.oid, extractedAddr, sortCode);
    }
    return Array.from(results.values());
  }

  function loadPdfJsLazy() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (_awbPdfJsPromise) return _awbPdfJsPromise;
    _awbPdfJsPromise = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      sc.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          resolve(window.pdfjsLib);
        } else {
          reject(new Error('Không tải được thư viện đọc PDF!'));
        }
      };
      sc.onerror = () => {
        _awbPdfJsPromise = null;
        reject(new Error('Không tải được thư viện đọc PDF (kiểm tra kết nối mạng)!'));
      };
      document.head.appendChild(sc);
    });
    return _awbPdfJsPromise;
  }

  // Tạo mã Bookmarklet 1 chạm đọc màn hình AWB Print trên máy tính kho (không đụng cookie, tự ẩn SĐT, copy sẵn TSV!)
  function buildAwbBookmarkletHref() {
    const code = `(function(){try{var texts=[];var grab=function(d){try{if(d&&d.body&&d.body.innerText)texts.push(d.body.innerText);}catch(e){}try{var ifs=d.querySelectorAll('iframe');for(var i=0;i<ifs.length;i++){try{grab(ifs[i].contentDocument);}catch(e){}}}catch(e){}};grab(document);var raw=texts.join('\\n');var clean=function(s){s=String(s||'').replace(/[\\r\\n\\t]+/g,' ').replace(/\\s+/g,' ').trim();s=s.replace(/(?:sđt|sdt|đt|dt|tel|phone|mobile|liên\\s*hệ|lh)\\s*[:.\\-]?\\s*[\\d*xX+\\s().\\-]{6,20}/gi,' ');s=s.replace(/(?:\\+?84|(?:^|[^\\d\\/])0)(?:[\\s.\\-]*\\d){8,10}\\b/g,' ');s=s.replace(/\\b\\d{0,4}\\s*\\*{2,}\\s*\\d{0,5}\\b/g,' ');s=s.replace(/\\b\\d{9,11}\\b/g,' ');s=s.replace(/^(?:đến|to|người nhận|địa chỉ giao hàng|địa chỉ|address|recipient|deliver to)\\s*[:.\\-]\\s*/i,'');return s.replace(/,\\s*,+/g,', ').replace(/\\s{2,}/g,' ').replace(/^[,.:\\-\\s]+|[,.:\\-\\s]+$/g,'').slice(0,220);};var re=/\\b(VN[0-9A-Z]{8,22}|SPXVN[0-9A-Z]{8,20})\\b/gi;var hits=[],m;while((m=re.exec(raw))!==null){hits.push({id:m[1].toUpperCase(),i:m.index,e:m.index+m[0].length});}var blk=[];hits.forEach(function(h){var l=blk[blk.length-1];if(!l||l.id!==h.id||h.i-l.i>=550)blk.push(h);});var map={};blk.forEach(function(c,idx){var ns=idx+1<blk.length?blk[idx+1].i:raw.length;var chunk=raw.slice(c.e,Math.min(ns,c.e+1400));var sm=chunk.match(/\\b((?:HCB|HCM|SDD|HN|DN)-[A-Z0-9-]{4,22})\\b/i);var sc=sm?sm[1]:'';var tm=chunk.match(/(?:^|\\n|\\s)(?:Đến|To|Người\\s*nhận|Địa\\s*chỉ(?:\\s*giao(?:\\s*hàng)?)?|Giao\\s*đến|Recipient|Deliver\\s*to)\\s*[:.\\-]?\\s*([\\s\\S]{8,360}?)(?=\\n\\s*(?:Từ|From|Người\\s*gửi|Sender|Tiền\\s*thu|COD|Nội\\s*dung|Sản\\s*phẩm|Khối\\s*lượng|Weight|VN[0-9A-Z]{8,}|$)|$)/i);var ad='';if(tm&&tm[1]){var ls=tm[1].split('\\n').map(function(x){return x.trim();}).filter(Boolean);ad=(ls.length>=2&&!/(\\d|,|phường|quận|đường|p\\.|q\\.|hẻm|chung cư|tp)/i.test(ls[0]))?ls.slice(1).join(', '):ls.join(', ');}else{var ls2=chunk.split('\\n').map(function(x){return x.trim();}).filter(Boolean);var snd=false,out=[];for(var j=0;j<ls2.length;j++){var ln=ls2[j];if(/^(?:từ|from|người\\s*gửi|sender)\\b/i.test(ln)){snd=true;continue;}if(/^(?:đến|to|người\\s*nhận|recipient|địa\\s*chỉ)\\b/i.test(ln))snd=false;if(snd)continue;if(/(?:phường|quận|đường|p\\.\\s*\\d|q\\.\\s*\\d|bình thạnh|thủ đức|hồ chí minh|hẻm|chung cư)/i.test(ln)){out.push(ln);if(out.length>=2)break;}}ad=out.join(', ');}ad=clean(ad);if(ad.length>=6&&(!map[c.id]||ad.length>map[c.id].a.length))map[c.id]={a:ad,s:sc};});var lines=Object.keys(map).map(function(k){return k+'\\t'+map[k].a+(map[k].s?'\\t'+map[k].s:'');});var showMsg=function(msg,bg){var d=document.createElement('div');d.textContent=msg;d.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;background:'+bg+';color:#fff;padding:12px 16px;border-radius:10px;font:700 13px/1.4 sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.35);max-width:360px;';document.body.appendChild(d);setTimeout(function(){d.remove();},5500);};if(!lines.length){showMsg('⚠️ Không thấy mã đơn + địa chỉ nào trên màn hình này (hãy mở màn hình xem/in AWB hoặc xuất PDF thả vào web KV2)!','#b45309');return;}var outTxt=lines.join('\\n');if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(outTxt).then(function(){showMsg('✅ Đã đọc '+lines.length+' địa chỉ AWB (đã ẩn SĐT) & copy sẵn! Chuyển sang tab KV2 bấm Ctrl+V để lưu!','#15803d');}).catch(function(){prompt('Copy danh sách địa chỉ AWB (đã ẩn SĐT):',outTxt);});}else{prompt('Copy danh sách địa chỉ AWB (đã ẩn SĐT):',outTxt);}}catch(err){alert('Lỗi đọc AWB: '+err.message);}})();`;
    return 'javascript:' + encodeURIComponent(code);
  }

  function ensureModalNapDiaChiAwbDOM() {
    if (document.getElementById('modalNapDiaChiAwb')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalNapDiaChiAwb" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-xl modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
            <div class="modal-header py-2 px-3 bg-dark text-white d-flex justify-content-between align-items-center">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-file-earmark-text-fill text-info me-2"></i>NẠP ĐỊA CHỈ GIAO HÀNG TỪ AWB MÁY KHO CHO RIDER COI</h6>
                <div class="small opacity-75" style="font-size:11px;">Tự ẩn 100% SĐT khách • Nạp FULL không giới hạn 500 đơn • Tự xóa địa chỉ ngày cũ &amp; đơn đã chuyển trạng thái</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body p-3">
              <!-- TỰ ĐỘNG NẠP SẴN & TỰ MỞ AWB (THEO LỆNH ADMIN HOẶC AUTO 09:00–18:00) -->
              <div class="card border border-primary-subtle rounded-3 mb-3">
                <div class="card-body p-3">
                  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                    <div class="fw-bold small d-flex align-items-center flex-wrap gap-2">
                      <span class="badge bg-success"><i class="bi bi-robot me-1"></i>TỰ ĐỘNG AWB</span>
                      <span>Tự nạp sẵn &amp; Tự mở màn hình AWB Print (Theo lệnh Admin hoặc Auto 09h–18h)</span>
                    </div>
                    <span id="badgeAwbWorkerOnline" class="badge bg-secondary">Đang kiểm tra máy kho...</span>
                  </div>
                  <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                    <button type="button" class="btn btn-sm btn-success fw-bold px-3 shadow-sm" id="btnAwbRunAutoNow" onclick="window.raLenhChayAutoAwbNgay()">
                      <i class="bi bi-rocket-takeoff-fill me-1"></i>Ra lệnh máy kho tự mở AWB &amp; nạp FULL ngay
                    </button>
                    <button type="button" class="btn btn-sm btn-primary fw-bold px-3" onclick="window.tuCopyVaMoTrangAwbNgay()" title="Tự copy sẵn lô 50 mã chưa có địa chỉ và mở thẳng trang AWB Print ngay trên máy này">
                      <i class="bi bi-box-arrow-up-right me-1"></i>Tự nạp sẵn 50 mã &amp; Mở AWB tại đây
                    </button>
                    <div class="form-check form-switch mb-0 ms-auto small d-flex align-items-center gap-2">
                      <input class="form-check-input mt-0" type="checkbox" id="chkAwbAuto9To18" onchange="window.batTatAutoAwb9Den18()" checked>
                      <label class="form-check-label fw-bold" for="chkAwbAuto9To18">🕘 Tự động 09:00 – 18:00 (mỗi 20p)</label>
                    </div>
                  </div>
                  <div class="input-group input-group-sm mb-2">
                    <span class="input-group-text fw-semibold">🔗 Link AWB Print kho</span>
                    <input type="text" id="inpAwbPrintUrlCfg" class="form-control font-monospace" placeholder="https://spx.shopee.vn/#/order/awb-print">
                    <button type="button" class="btn btn-outline-primary fw-bold" onclick="window.luuLinkTrangAwbKho()">Lưu link</button>
                  </div>
                  <div id="boxAwbWorkerLiveLog" class="small text-muted">
                    Bật nút <b>🤖 AUTO AWB (9h-18h)</b> trên <code>DASHBOARD KV2</code> ở máy tính kho để nhận lệnh từ xa &amp; tự động nạp địa chỉ trong khung 09h–18h.
                  </div>
                </div>
              </div>

              <!-- BƯỚC 1: THỐNG KÊ & COPY NHANH MÃ ĐƠN PENDING CHƯA CÓ ĐỊA CHỈ -->
              <div class="card border rounded-3 mb-3">
                <div class="card-body p-3">
                  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                    <div class="fw-bold small"><span class="badge bg-primary me-1">BƯỚC 1</span> Danh sách sẵn từ <b>DATA AUTO</b> (chỉ những đơn chưa được gán Rider)</div>
                    <div class="d-flex flex-wrap align-items-center gap-2">
                      <select id="selAwbFilterQuan" class="form-select form-select-sm" style="width:auto;" onchange="window.taiThongKeAwbDiaChi()">
                        <option value="ALL">Tất cả Quận KV2</option>
                        <option value="Bình Thạnh">Bình Thạnh</option>
                        <option value="Quận 7">Quận 7</option>
                        <option value="Quận 2">Quận 2</option>
                        <option value="Quận 4">Quận 4</option>
                        <option value="Quận 9">Quận 9</option>
                      </select>
                      <div class="form-check form-switch mb-0 small">
                        <input class="form-check-input" type="checkbox" id="chkAwbHvOnly" onchange="window.taiThongKeAwbDiaChi()">
                        <label class="form-check-label fw-semibold" for="chkAwbHvOnly">Chỉ đơn HV</label>
                      </div>
                      <button type="button" class="btn btn-sm btn-outline-danger fw-semibold" id="btnPruneAwbNow" onclick="window.donKhoAwbDiaChiNgay()" title="Xóa ngay địa chỉ ngày cũ và những đơn đã chuyển trạng thái / đã gán Rider"><i class="bi bi-trash3 me-1"></i>Dọn đơn cũ / đổi TT</button>
                      <button type="button" class="btn btn-sm btn-outline-secondary" onclick="window.taiThongKeAwbDiaChi(true)" title="Làm mới thống kê"><i class="bi bi-arrow-clockwise"></i></button>
                    </div>
                  </div>
                  <div class="row g-2 mb-2" id="boxAwbStatsCards">
                    <div class="col-4"><div class="p-2 rounded-3 border text-center"><div class="small text-muted fw-semibold">Đơn Pending</div><div class="fs-5 fw-bold font-monospace" id="awbStatTotal">—</div></div></div>
                    <div class="col-4"><div class="p-2 rounded-3 border text-center"><div class="small text-success fw-semibold">✅ Đã có địa chỉ AWB</div><div class="fs-5 fw-bold text-success font-monospace" id="awbStatMatched">—</div></div></div>
                    <div class="col-4"><div class="p-2 rounded-3 border text-center"><div class="small text-danger fw-semibold">⏳ Chưa có địa chỉ</div><div class="fs-5 fw-bold text-danger font-monospace" id="awbStatMissing">—</div></div></div>
                  </div>
                  <div class="d-flex flex-wrap align-items-center gap-2" id="boxAwbCopyBatches">
                    <span class="small text-muted">Đang tải danh sách mã đơn Pending...</span>
                  </div>
                </div>
              </div>

              <!-- BƯỚC 2: 3 CÁCH ĐỌC ĐỊA CHỈ TỪ MÀN HÌNH / PDF AWB -->
              <div class="card border rounded-3 mb-3">
                <div class="card-body p-3">
                  <div class="fw-bold small mb-2"><span class="badge bg-info text-dark me-1">BƯỚC 2</span> Nạp địa chỉ từ AWB máy kho (chọn 1 trong 3 cách tiện nhất)</div>
                  <ul class="nav nav-pills nav-sm gap-2 mb-3" role="tablist">
                    <li class="nav-item"><button type="button" class="nav-link active py-1 px-3 small fw-bold" data-bs-toggle="pill" data-bs-target="#tabAwbPdf"><i class="bi bi-file-earmark-pdf-fill me-1"></i>1. Thả file PDF AWB (Nhanh &amp; Chuẩn nhất)</button></li>
                    <li class="nav-item"><button type="button" class="nav-link py-1 px-3 small fw-bold" data-bs-toggle="pill" data-bs-target="#tabAwbPaste"><i class="bi bi-clipboard2-data-fill me-1"></i>2. Dán màn hình AWB / Excel (Ctrl+V)</button></li>
                    <li class="nav-item"><button type="button" class="nav-link py-1 px-3 small fw-bold" data-bs-toggle="pill" data-bs-target="#tabAwbBookmarklet"><i class="bi bi-lightning-charge-fill me-1"></i>3. Nút 1 chạm trên Chrome máy kho</button></li>
                    <li class="nav-item ms-auto"><button type="button" class="nav-link py-1 px-3 small fw-bold" data-bs-toggle="pill" data-bs-target="#tabAwbSavedList"><i class="bi bi-check2-all me-1"></i>Đã nạp (<span id="awbSavedTabCount">0</span>)</button></li>
                  </ul>

                  <div class="tab-content">
                    <!-- CÁCH 1: FILE PDF AWB -->
                    <div class="tab-pane fade show active" id="tabAwbPdf">
                      <div id="awbPdfDropZone" class="border border-2 border-dashed rounded-3 p-4 text-center" style="cursor:pointer;" onclick="document.getElementById('inpAwbPdfFiles').click()">
                        <i class="bi bi-file-earmark-pdf text-danger fs-2 d-block mb-1"></i>
                        <div class="fw-bold">Bấm chọn hoặc kéo-thả file PDF AWB vừa xuất/lưu từ SPX Print</div>
                        <div class="small text-muted mt-1">Hỗ trợ chọn nhiều file PDF cùng lúc • Tự đọc toàn bộ trang nhãn A6/A4 ngay trên máy • Tự loại bỏ địa chỉ Shop gửi &amp; SĐT khách</div>
                        <input type="file" id="inpAwbPdfFiles" accept=".pdf,application/pdf" multiple class="d-none" onchange="window.docFilePdfAwbTuMay(this.files)">
                      </div>
                      <div id="awbPdfProgressBox" class="d-none mt-2 p-2 rounded-3 border small"></div>
                    </div>

                    <!-- CÁCH 2: DÁN TEXT / EXCEL / MÀN HÌNH AWB -->
                    <div class="tab-pane fade" id="tabAwbPaste">
                      <textarea id="txtAwbRawPaste" class="form-control form-control-sm font-monospace" rows="5" placeholder="Dán trực tiếp nội dung copy (Ctrl+A → Ctrl+C) từ màn hình AWB Print, hoặc copy 2 cột từ Excel (Mã đơn [Tab] Địa chỉ giao hàng)...&#10;Ví dụ:&#10;VN268406909420O    125 Điện Biên Phủ, Phường 17, Quận Bình Thạnh    HCB-51-94-BH17-S"></textarea>
                      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-2">
                        <span class="small text-muted"><i class="bi bi-shield-lock-fill text-success me-1"></i>Hệ thống tự động xóa toàn bộ SĐT khách hàng ngay khi dán.</span>
                        <div class="d-flex gap-2">
                          <button type="button" class="btn btn-sm btn-outline-secondary" onclick="document.getElementById('txtAwbRawPaste').value=''">Xóa ô</button>
                          <button type="button" class="btn btn-sm btn-primary fw-bold" onclick="window.phanTichTextAwbDan()"><i class="bi bi-magic me-1"></i>Đọc &amp; Tách Địa Chỉ</button>
                        </div>
                      </div>
                    </div>

                    <!-- CÁCH 3: BOOKMARKLET 1 CHẠM TRÊN CHROME MÁY KHO -->
                    <div class="tab-pane fade" id="tabAwbBookmarklet">
                      <div class="p-3 rounded-3 border small">
                        <div class="fw-bold mb-2">⚡ Cách gắn nút đọc màn hình AWB ngay cạnh mục <code>[X AWB Print]</code> trên Chrome máy kho (làm 1 lần duy nhất):</div>
                        <ol class="mb-3 ps-3" style="line-height:1.65;">
                          <li>Kéo nút xanh bên dưới thả thẳng lên <b>Thanh dấu trang (Bookmarks Bar)</b> của Chrome (bấm <code>Ctrl+Shift+B</code> nếu chưa hiện thanh dấu trang).</li>
                          <li>Mở màn hình <b>AWB Print</b> của SPX → dán mã đơn → cho hiện nhãn vận đơn trên màn hình.</li>
                          <li>Bấm 1 chạm vào nút <b>📋 Đọc AWB → KV2</b> trên thanh dấu trang → nó tự đọc các địa chỉ đang hiện, tự ẩn SĐT và copy sẵn!</li>
                          <li>Quay lại tab <b>2. Dán màn hình AWB</b> ở đây bấm <code>Ctrl+V</code> là xong!</li>
                        </ol>
                        <div class="d-flex flex-wrap align-items-center gap-2">
                          <a id="lnkAwbBookmarkletDrag" href="#" class="btn btn-sm btn-success fw-bold px-3 shadow-sm" onclick="event.preventDefault(); window.kv2Toast && window.kv2Toast('👉 Hãy KÉO nút này thả lên thanh Dấu trang (Bookmarks) của Chrome, hoặc bấm nút Copy mã kế bên!', 'info', 4000);" title="Kéo thả nút này lên thanh Dấu trang Chrome!">
                            <i class="bi bi-bookmark-star-fill me-1"></i>📋 Đọc AWB → KV2 (Kéo lên thanh dấu trang)
                          </a>
                          <button type="button" class="btn btn-sm btn-outline-primary fw-bold" onclick="window.copyMaBookmarkletAwb()">
                            <i class="bi bi-clipboard me-1"></i>Copy mã Bookmarklet
                          </button>
                        </div>
                      </div>
                    </div>

                    <!-- TAB XEM CÁC ĐƠN PENDING ĐÃ CÓ ĐỊA CHỈ -->
                    <div class="tab-pane fade" id="tabAwbSavedList">
                      <div id="boxAwbSavedListTable" class="small text-muted">Chưa có dữ liệu.</div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- BƯỚC 3: XEM TRƯỚC & LƯU VÀO DATA CHO RIDER -->
              <div class="card border rounded-3">
                <div class="card-body p-3">
                  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                    <div class="fw-bold small">
                      <span class="badge bg-success me-1">BƯỚC 3</span> Xem trước danh sách chuẩn bị lưu (<span id="awbDraftCountBadge" class="text-primary">0</span> đơn — đã xóa sạch SĐT khách)
                    </div>
                    <div class="d-flex gap-2">
                      <button type="button" class="btn btn-sm btn-outline-danger" onclick="window.xoaToanBoNhapAwb()"><i class="bi bi-trash me-1"></i>Xóa nháp</button>
                      <button type="button" class="btn btn-sm btn-success fw-bold px-3" id="btnLuuDiaChiAwbServer" onclick="window.luuDiaChiAwbChoRider()" disabled>
                        <i class="bi bi-cloud-arrow-up-fill me-1"></i>Lưu vào Data cho Rider coi ngay
                      </button>
                    </div>
                  </div>
                  <div id="boxAwbDraftPreview">
                    <div class="text-center text-muted small py-3 border rounded-3">Chưa có đơn nào trong bản xem trước. Hãy thả file PDF AWB hoặc dán văn bản ở Bước 2!</div>
                  </div>
                </div>
              </div>
            </div>
            <div class="modal-footer py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <a id="lnkSheetAwbCache" href="https://docs.google.com/spreadsheets/d/1fmRy9xPQhDFSVQyXCCuP9UsvbroaRMhuVLt4NGIR6Ts/edit" target="_blank" rel="noopener" class="btn btn-sm btn-outline-success fw-bold">
                <i class="bi bi-file-earmark-spreadsheet-fill me-1"></i>Mở Sheet DATA AUTO / AWB_ADDRESS_CACHE
              </a>
              <button type="button" class="btn btn-sm btn-secondary fw-bold px-4" data-bs-dismiss="modal">Đóng</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap.firstElementChild);

    // Gán href bookmarklet + hỗ trợ kéo thả file PDF + tự phân tích khi paste vào textarea
    const bm = document.getElementById('lnkAwbBookmarkletDrag');
    if (bm) bm.setAttribute('href', buildAwbBookmarkletHref());

    const dz = document.getElementById('awbPdfDropZone');
    if (dz) {
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('border-primary'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('border-primary'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('border-primary');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          window.docFilePdfAwbTuMay(e.dataTransfer.files);
        }
      });
    }
    const ta = document.getElementById('txtAwbRawPaste');
    if (ta) {
      ta.addEventListener('paste', () => setTimeout(() => window.phanTichTextAwbDan(true), 80));
    }
  }

  function mergeAwbDraftItems(newItems) {
    const map = new Map(_awbDraftItems.map(it => [it.orderId, it]));
    let added = 0;
    (newItems || []).forEach(it => {
      if (!it || !it.orderId || !it.address) return;
      if (!map.has(it.orderId)) added++;
      map.set(it.orderId, { ...it, address: cleanAwbAddrClient(it.address) });
    });
    _awbDraftItems = Array.from(map.values());
    renderAwbDraftPreview();
    return added;
  }

  function renderAwbDraftPreview() {
    const box = document.getElementById('boxAwbDraftPreview');
    const cnt = document.getElementById('awbDraftCountBadge');
    const btn = document.getElementById('btnLuuDiaChiAwbServer');
    if (cnt) cnt.textContent = String(_awbDraftItems.length);
    if (btn) {
      btn.disabled = _awbDraftItems.length === 0;
      btn.innerHTML = _awbDraftItems.length > 0
        ? `<i class="bi bi-cloud-arrow-up-fill me-1"></i>Lưu ${_awbDraftItems.length} địa chỉ cho Rider coi ngay`
        : '<i class="bi bi-cloud-arrow-up-fill me-1"></i>Lưu vào Data cho Rider coi ngay';
    }
    if (!box) return;
    if (_awbDraftItems.length === 0) {
      box.innerHTML = '<div class="text-center text-muted small py-3 border rounded-3">Chưa có đơn nào trong bản xem trước. Hãy thả file PDF AWB hoặc dán văn bản ở Bước 2!</div>';
      return;
    }
    box.innerHTML = `
      <div class="table-responsive border rounded-3" style="max-height:260px;">
        <table class="table table-sm table-hover align-middle mb-0" style="font-size:12px;">
          <thead class="sticky-top">
            <tr>
              <th class="text-center" style="width:40px;">#</th>
              <th style="width:170px;">Mã đơn</th>
              <th>Địa chỉ giao hàng (đã ẩn 100% SĐT — có thể sửa nhanh)</th>
              <th style="width:155px;">Sort Code</th>
              <th class="text-center" style="width:44px;">Xóa</th>
            </tr>
          </thead>
          <tbody>
            ${_awbDraftItems.map((it, idx) => `
              <tr>
                <td class="text-center text-muted">${idx + 1}</td>
                <td class="font-monospace fw-bold text-primary">${esc(it.orderId)}</td>
                <td><input type="text" class="form-control form-control-sm py-0" value="${esc(it.address)}" onchange="window.capNhatDongNhapAwb(${idx}, this.value)"></td>
                <td class="font-monospace small">${esc(it.sortCode || '—')}</td>
                <td class="text-center"><button type="button" class="btn btn-xs btn-outline-danger py-0 px-1" onclick="window.xoaDongNhapAwb(${idx})"><i class="bi bi-x-lg"></i></button></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  window.capNhatDongNhapAwb = function (idx, val) {
    if (_awbDraftItems[idx]) _awbDraftItems[idx].address = cleanAwbAddrClient(val);
  };
  window.xoaDongNhapAwb = function (idx) {
    _awbDraftItems.splice(idx, 1);
    renderAwbDraftPreview();
  };
  window.xoaToanBoNhapAwb = function () {
    _awbDraftItems = [];
    renderAwbDraftPreview();
  };

  window.copyMaBookmarkletAwb = async function () {
    try {
      await navigator.clipboard.writeText(buildAwbBookmarkletHref());
      toast('✅ Đã copy mã Bookmarklet! Vào Chrome → Quản lý Dấu trang → Thêm dấu trang mới → dán vào ô URL!', 'success', 4500);
    } catch (e) {
      toast('Hãy kéo trực tiếp nút xanh lên thanh dấu trang Chrome!', 'warning');
    }
  };

  window.copyLoMaDonAwb = async function (startIdx, count) {
    const ids = (_awbStatsData?.missingOrderIds || []).slice(startIdx, startIdx + count);
    if (ids.length === 0) return toast('Không có mã đơn chưa có địa chỉ trong lô này!', 'info');
    try {
      await navigator.clipboard.writeText(ids.join('\n'));
      toast(`📋 Đã copy ${ids.length} mã đơn (${startIdx + 1}–${startIdx + ids.length})! Dán thẳng vào trang AWB Print của máy kho!`, 'success', 3800);
    } catch (e) {
      prompt(`Copy ${ids.length} mã đơn:`, ids.join('\n'));
    }
  };

  window.taiThongKeAwbDiaChi = async function (force = false) {
    const quan = document.getElementById('selAwbFilterQuan')?.value || 'ALL';
    const hvOnly = document.getElementById('chkAwbHvOnly')?.checked ? '1' : '0';
    try {
      const res = await fetch(`${api()}/order-address/awb-stats?quan=${encodeURIComponent(quan)}&hvOnly=${hvOnly}${force ? '&refresh=1' : ''}`, { credentials: 'same-origin' });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.message || 'Lỗi tải thống kê AWB');
      _awbStatsData = d;
      const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
      setTxt('awbStatTotal', d.totalPending || 0);
      setTxt('awbStatMatched', d.matchedPending || 0);
      setTxt('awbStatMissing', d.missingPending || 0);
      setTxt('awbSavedTabCount', d.matchedPending || 0);
      const badgeTop = document.getElementById('badgeAwbAddrReadyCount');
      if (badgeTop) {
        if ((d.matchedPending || 0) > 0) {
          badgeTop.textContent = String(d.matchedPending);
          badgeTop.classList.remove('d-none');
        } else {
          badgeTop.classList.add('d-none');
        }
      }
      const lnk = document.getElementById('lnkSheetAwbCache');
      if (lnk && d.sheetUrl) lnk.href = d.sheetUrl;

      const batchBox = document.getElementById('boxAwbCopyBatches');
      if (batchBox) {
        const miss = d.missingOrderIds || [];
        if (miss.length === 0) {
          batchBox.innerHTML = `<span class="badge bg-success-subtle text-success border border-success-subtle py-1 px-2">✅ Toàn bộ ${d.totalPending || 0} đơn Pending trong bộ lọc đã có địa chỉ chi tiết! (Kho AWB đang giữ ${d.awbCacheCount || 0} đơn)</span>`;
        } else {
          const btns = [];
          const step = 50;
          const maxBatches = Math.min(8, Math.ceil(miss.length / step));
          for (let b = 0; b < maxBatches; b++) {
            const st = b * step;
            const en = Math.min(miss.length, st + step);
            btns.push(`<button type="button" class="btn btn-sm ${b === 0 ? 'btn-primary fw-bold' : 'btn-outline-primary'}" onclick="window.copyLoMaDonAwb(${st}, ${step})"><i class="bi bi-clipboard me-1"></i>Copy lô ${b + 1} (${st + 1}–${en})</button>`);
          }
          batchBox.innerHTML = btns.join('') + `<span class="small text-muted ms-auto">Kho AWB hôm nay: <b>${d.awbCacheCount || 0}</b> đơn${d.prunedCount ? ` <span class="text-success fw-semibold">(vừa tự dọn ${d.prunedCount} đơn cũ/đổi TT)</span>` : ''}</span>`;
        }
      }

      const savedBox = document.getElementById('boxAwbSavedListTable');
      if (savedBox) {
        const list = d.matchedSample || [];
        if (list.length === 0) {
          savedBox.innerHTML = '<div class="text-center text-muted py-3 border rounded-3">Chưa có đơn Pending nào được nạp địa chỉ từ AWB.</div>';
        } else {
          savedBox.innerHTML = `
            <div class="table-responsive border rounded-3" style="max-height:220px;">
              <table class="table table-sm table-hover align-middle mb-0" style="font-size:11.5px;">
                <thead class="sticky-top"><tr><th>Mã đơn</th><th>Địa chỉ đã nạp (ẩn SĐT)</th><th>Phường / Quận</th><th>Cập nhật</th></tr></thead>
                <tbody>
                  ${list.map(x => `<tr>
                    <td class="font-monospace fw-bold text-primary">${esc(x.orderId)} ${x.isHv ? '<span class="badge bg-danger">HV</span>' : ''}</td>
                    <td>${esc(x.address)}</td>
                    <td class="small text-muted">${esc([x.ward, x.district].filter(Boolean).join(', ') || '—')}</td>
                    <td class="small text-muted font-monospace">${esc(x.updatedAt || '—')}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>`;
        }
      }
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    }
  };

  window.phanTichTextAwbDan = function (silentIfEmpty = false) {
    const raw = document.getElementById('txtAwbRawPaste')?.value || '';
    if (!raw.trim()) {
      if (!silentIfEmpty) toast('Vui lòng dán nội dung từ màn hình AWB Print hoặc Excel!', 'warning');
      return;
    }
    const items = parseAwbTextClient(raw);
    if (items.length === 0) {
      toast('⚠️ Không nhận diện được cặp Mã đơn (VN...) + Địa chỉ hợp lệ trong đoạn đã dán!', 'warning', 4200);
      return;
    }
    mergeAwbDraftItems(items);
    toast(`✅ Đã đọc được ${items.length} địa chỉ (đã tự xóa SĐT khách) — kiểm tra Bước 3 rồi bấm Lưu!`, 'success', 3600);
  };

  window.docFilePdfAwbTuMay = async function (fileList) {
    const files = Array.from(fileList || []).filter(f => f && (/\.pdf$/i.test(f.name) || f.type === 'application/pdf'));
    if (files.length === 0) return toast('Vui lòng chọn file định dạng .PDF xuất từ SPX AWB Print!', 'warning');
    const prog = document.getElementById('awbPdfProgressBox');
    if (prog) {
      prog.classList.remove('d-none');
      prog.innerHTML = '<span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang tải bộ đọc PDF & quét nhãn AWB...';
    }
    try {
      const pdfjsLib = await loadPdfJsLazy();
      let totalPages = 0;
      const allFound = [];
      for (let fi = 0; fi < files.length; fi++) {
        const f = files[fi];
        const buf = await f.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        totalPages += pdf.numPages;
        for (let p = 1; p <= pdf.numPages; p++) {
          if (prog) prog.innerHTML = `<span class="spinner-border spinner-border-sm text-primary me-2"></span>Đang đọc file <b>${esc(f.name)}</b> (${fi + 1}/${files.length}) — Trang <b>${p}/${pdf.numPages}</b>...`;
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          // Gom các item text theo trục Y để giữ nguyên đúng dòng của nhãn vận đơn
          const rows = [];
          (content.items || []).forEach(it => {
            const str = String(it.str || '').trim();
            if (!str) return;
            const y = Math.round((it.transform && it.transform[5]) || 0);
            const x = Math.round((it.transform && it.transform[4]) || 0);
            let row = rows.find(r => Math.abs(r.y - y) <= 4);
            if (!row) { row = { y, parts: [] }; rows.push(row); }
            row.parts.push({ x, str });
          });
          rows.sort((a, b) => b.y - a.y);
          const pageText = rows.map(r => r.parts.sort((a, b) => a.x - b.x).map(pt => pt.str).join(' ')).join('\n');
          const parsed = parseAwbTextClient(pageText);
          parsed.forEach(item => allFound.push(item));
        }
      }
      mergeAwbDraftItems(allFound);
      if (prog) {
        prog.innerHTML = allFound.length > 0
          ? `<span class="text-success fw-bold"><i class="bi bi-check-circle-fill me-1"></i>Đã quét ${totalPages} trang PDF (${files.length} file) → trích được <b>${allFound.length}</b> địa chỉ (đã xóa sạch SĐT)! Bấm Lưu ở Bước 3 ngay.</span>`
          : `<span class="text-warning fw-bold"><i class="bi bi-exclamation-triangle-fill me-1"></i>Đã quét ${totalPages} trang nhưng PDF này là dạng ảnh scan (không có lớp chữ). Hãy dùng Cách 2 (Dán màn hình AWB) hoặc Cách 3 (Bookmarklet 1 chạm)!</span>`;
      }
      if (allFound.length > 0) {
        toast(`✅ Đã đọc ${allFound.length} địa chỉ từ ${files.length} file PDF AWB!`, 'success', 3800);
      }
    } catch (e) {
      if (prog) prog.innerHTML = `<span class="text-danger fw-bold"><i class="bi bi-x-circle-fill me-1"></i>${esc(e.message)}</span>`;
      toast('❌ Lỗi đọc PDF: ' + e.message, 'danger');
    } finally {
      const inp = document.getElementById('inpAwbPdfFiles');
      if (inp) inp.value = '';
    }
  };

  window.luuDiaChiAwbChoRider = async function () {
    if (_awbDraftItems.length === 0) return;
    const btn = document.getElementById('btnLuuDiaChiAwbServer');
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang lưu...'; }
    try {
      const res = await fetch(`${api()}/order-address/import-awb`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ items: _awbDraftItems, source: 'AWB_IMPORT' })
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.message || 'Lỗi lưu địa chỉ AWB');
      // Làm mới client cache cục bộ để test ngay với tài khoản Demo Rider nếu cần
      if (window._kv2OrderAddressClientCache) {
        _awbDraftItems.forEach(it => { delete window._kv2OrderAddressClientCache[it.orderId]; });
      }
      _awbDraftItems = [];
      renderAwbDraftPreview();
      const ta = document.getElementById('txtAwbRawPaste');
      if (ta) ta.value = '';
      await window.taiThongKeAwbDiaChi(true);
      toast(d.message || `✅ Đã nạp ${d.importedCount} địa chỉ AWB cho Rider!`, 'success', 4800);
    } catch (e) {
      toast('❌ ' + e.message, 'danger', 4500);
    } finally {
      if (btn) { btn.disabled = _awbDraftItems.length === 0; btn.innerHTML = orig; }
    }
  };

  let _awbAutoStatusPollTimer = null;
  let _awbAutoStatusData = null;

  window.taiTrangThaiAutoAwb = async function (forceRefreshCache = false) {
    try {
      const res = await fetch(`${api()}/order-address/awb-auto/status${forceRefreshCache ? '?refresh=1' : ''}`, { credentials: 'same-origin', cache: 'no-cache' });
      const d = await res.json();
      if (!res.ok || !d.success) return;
      const prevImp = Number(_awbAutoStatusData?.workerStatus?.lastImportedCount || 0);
      _awbAutoStatusData = d;
      const newImp = Number(d.workerStatus?.lastImportedCount || 0);
      const badge = document.getElementById('badgeAwbWorkerOnline');
      if (badge) {
        if (d.workerOnline) {
          const st = d.workerStatus?.state || 'IDLE';
          badge.className = st === 'RUNNING' ? 'badge bg-primary' : 'badge bg-success';
          badge.innerHTML = st === 'RUNNING'
            ? '<span class="spinner-border spinner-border-sm me-1"></span>Máy kho đang mở AWB &amp; nạp địa chỉ...'
            : '🟢 Máy kho DASHBOARD KV2 đang trực lệnh';
        } else {
          badge.className = 'badge bg-secondary';
          badge.textContent = '⚪ Máy kho chưa bật nút AUTO AWB';
        }
      }
      const chk = document.getElementById('chkAwbAuto9To18');
      if (chk) chk.checked = Boolean(d.auto9to18);
      const urlInp = document.getElementById('inpAwbPrintUrlCfg');
      if (urlInp && !urlInp.matches(':focus') && d.awbPrintUrl) urlInp.value = d.awbPrintUrl;

      const logBox = document.getElementById('boxAwbWorkerLiveLog');
      if (logBox) {
        const ws = d.workerStatus;
        if (ws && ws.message) {
          const pct = Number(ws.progressPct || 0);
          const barHtml = ws.state === 'RUNNING'
            ? `<div class="progress mt-1" style="height:6px;"><div class="progress-bar progress-bar-striped progress-bar-animated bg-success" style="width:${Math.max(10, pct)}%;"></div></div>`
            : '';
          logBox.innerHTML = `
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-1">
              <span><b>Trạng thái máy kho:</b> ${esc(ws.message)}</span>
              <span class="font-monospace text-muted">${esc(ws.heartbeatAt || ws.lastRunAt || '')}</span>
            </div>
            ${ws.lastImportedCount ? `<div class="text-success fw-semibold mt-1">✅ Đợt gần nhất đã tự nạp ${ws.lastImportedCount} địa chỉ (${esc(ws.lastRunAt || '')})</div>` : ''}
            ${barHtml}`;
        } else if (d.pendingCommand) {
          logBox.innerHTML = `<span class="text-primary fw-semibold">📡 Đang chờ máy kho <code>DASHBOARD KV2</code> nhận lệnh (${esc(d.runCmd?.reqId || '')})... Hãy mở app <b>DASHBOARD KV2</b> và bấm <b>🤖 AUTO AWB (9h-18h)</b>!</span>`;
        }
      }

      const modalOpen = document.getElementById('modalNapDiaChiAwb')?.classList.contains('show');
      const shouldPoll = modalOpen && (d.pendingCommand || d.workerStatus?.state === 'RUNNING' || d.workerStatus?.state === 'WAITING_LOGIN');
      if (modalOpen && newImp > prevImp) {
        window.taiThongKeAwbDiaChi(true);
      }
      if (_awbAutoStatusPollTimer) { clearTimeout(_awbAutoStatusPollTimer); _awbAutoStatusPollTimer = null; }
      if (shouldPoll) {
        _awbAutoStatusPollTimer = setTimeout(() => window.taiTrangThaiAutoAwb(true), 6000);
      } else if (modalOpen && forceRefreshCache && d.workerStatus?.state === 'DONE') {
        window.taiThongKeAwbDiaChi(true);
      }
    } catch (e) {}
  };

  window.donKhoAwbDiaChiNgay = async function () {
    const btn = document.getElementById('btnPruneAwbNow');
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang dọn...'; }
    try {
      const res = await fetch(`${api()}/order-address/prune-awb`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin'
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.message || 'Lỗi dọn kho AWB');
      toast(d.message, 'success', 4500);
      window.taiThongKeAwbDiaChi(true);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
  };

  window.raLenhChayAutoAwbNgay = async function () {
    const btn = document.getElementById('btnAwbRunAutoNow');
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang gửi lệnh...'; }
    try {
      const quan = document.getElementById('selAwbFilterQuan')?.value || 'ALL';
      const hvOnly = Boolean(document.getElementById('chkAwbHvOnly')?.checked);
      const awbPrintUrl = (document.getElementById('inpAwbPrintUrlCfg')?.value || '').trim();
      const res = await fetch(`${api()}/order-address/awb-auto/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'RUN_NOW', quan, hvOnly, awbPrintUrl })
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.message || 'Không gửi được lệnh Auto AWB');
      toast(d.message, 'success', 4800);
      window.taiTrangThaiAutoAwb(false);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
  };

  window.batTatAutoAwb9Den18 = async function () {
    const enabled = Boolean(document.getElementById('chkAwbAuto9To18')?.checked);
    const awbPrintUrl = (document.getElementById('inpAwbPrintUrlCfg')?.value || '').trim();
    try {
      const res = await fetch(`${api()}/order-address/awb-auto/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'TOGGLE_AUTO', auto9to18: enabled, intervalMin: 20, awbPrintUrl })
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.message || 'Lỗi cập nhật cấu hình Auto AWB');
      toast(d.message, 'info', 3800);
      window.taiTrangThaiAutoAwb(false);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    }
  };

  window.luuLinkTrangAwbKho = async function () {
    const url = (document.getElementById('inpAwbPrintUrlCfg')?.value || '').trim();
    if (!url.startsWith('http')) return toast('Link trang AWB Print phải bắt đầu bằng https://...', 'warning');
    try {
      const res = await fetch(`${api()}/order-address/awb-auto/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'SAVE_URL', awbPrintUrl: url })
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.message || 'Lỗi lưu link AWB');
      toast(d.message, 'success', 3000);
    } catch (e) {
      toast('❌ ' + e.message, 'danger');
    }
  };

  window.tuCopyVaMoTrangAwbNgay = async function () {
    const ids = (_awbStatsData?.missingOrderIds || []).slice(0, 50);
    const url = (document.getElementById('inpAwbPrintUrlCfg')?.value || _awbAutoStatusData?.awbPrintUrl || 'https://spx.shopee.vn/#/order/awb-print').trim();
    if (ids.length > 0) {
      try { await navigator.clipboard.writeText(ids.join('\n')); } catch (e) {}
      toast(`📋 Đã nạp sẵn ${ids.length} mã đơn vào bộ nhớ tạm & mở trang AWB Print! Dán (Ctrl+V) rồi bấm Bookmarklet hoặc lưu PDF thả vào đây!`, 'success', 5200);
    } else {
      toast('🌐 Đang mở trang AWB Print của SPX...', 'info', 2800);
    }
    window.open(url, '_blank', 'noopener');
  };

  window.moModalNapDiaChiAwb = function () {
    if (String(window.currentUser?.role || '').toUpperCase() === 'RIDER') return;
    ensureModalNapDiaChiAwbDOM();
    renderAwbDraftPreview();
    const modalEl = document.getElementById('modalNapDiaChiAwb');
    if (typeof window.kv2ShowStackedModal === 'function') window.kv2ShowStackedModal(modalEl);
    else bootstrap.Modal.getOrCreateInstance(modalEl).show();
    window.taiThongKeAwbDiaChi(false);
    window.taiTrangThaiAutoAwb(false);
  };

  // Tự cập nhật nhỏ số lượng đơn đã có địa chỉ AWB trên nút thanh Hàng Hóa cho Staff
  window.capNhatBadgeAwbReady = async function () {
    try {
      const role = String(window.currentUser?.role || '').toUpperCase();
      if (!role || role === 'RIDER') return;
      const badgeTop = document.getElementById('badgeAwbAddrReadyCount');
      if (!badgeTop) return;
      const res = await fetch(`${api()}/order-address/awb-stats`, { credentials: 'same-origin' });
      const d = await res.json();
      if (res.ok && d.success && (d.matchedPending || 0) > 0) {
        badgeTop.textContent = String(d.matchedPending);
        badgeTop.classList.remove('d-none');
      }
    } catch (e) {}
  };

  // Khởi chạy watcher nhắc Pending Attempt (mỗi 25s) + hỗ trợ deep-link từ Push Notification (?open=...)
  setTimeout(() => {
    kiemTraNhacChupPendingAttemptFte();
    setInterval(kiemTraNhacChupPendingAttemptFte, 25000);
    window.capNhatBadgeAwbReady();
    try {
      const openParam = new URLSearchParams(window.location.search).get('open');
      if (openParam === 'ghqd') setTimeout(() => window.moModalGhqd22h(), 1200);
      else if (openParam === 'pendingReport') setTimeout(() => window.diChupBaoCaoPendingAttemptNgay(), 1200);
      else if (openParam === 'weeklyOff') {
        setTimeout(() => {
          if (typeof window.moTrungTamOffRider === 'function') window.moTrungTamOffRider('week');
          else if (typeof window.moModalDangKyLichTuanSauRider === 'function') window.moModalDangKyLichTuanSauRider();
        }, 1400);
      }
    } catch (e) {}
  }, 4500);
})();
