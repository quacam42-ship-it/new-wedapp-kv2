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
      const res = await fetch(`${api()}/broadcasts/active${force ? '?force=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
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
      const res = await fetch(`${api()}/broadcasts/active${force ? '?force=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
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
      const res = await fetch(`${api()}/staff/smart-badges?_t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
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
  // 7. QUẢN LÝ DATA GIỮ HÀNG QUA ĐÊM 22H (EXPORT + RECHECK SPX + CỘT NOTE FTE)
  // =========================================================================
  window._kv2GhqdData = null;

  function ensureModalGhqdDOM() {
    if (document.getElementById('modalQuanLyGhqd22h')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="modalQuanLyGhqd22h" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-xl modal-fullscreen-lg-down modal-dialog-centered modal-dialog-scrollable" style="max-width: 1380px;">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px;">
            <div class="modal-header text-white py-2 px-3" style="background: linear-gradient(135deg, #0f172a, #9a3412);">
              <div>
                <h6 class="modal-title fw-bold mb-0"><i class="bi bi-moon-stars-fill text-warning me-2"></i>THEO DÕI GIỮ HÀNG QUA ĐÊM 22H (DATA GHQĐ — 52-HCM SDD-01 HUB)</h6>
                <div class="small opacity-75" id="lblGhqdAutoInfo" style="font-size:11px;">Tự động Export Delivering &amp; OnHold lúc 22:00 hằng ngày • Recheck trạng thái SPX &amp; ghi Note FTE trực tiếp lên Sheet</div>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="px-3 py-2 bg-white border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div class="d-flex flex-wrap align-items-center gap-2" id="ghqdKpiSummaryBar">
                <span class="badge bg-secondary">Đang tải dữ liệu...</span>
              </div>
              <div class="d-flex flex-wrap align-items-center gap-2">
                <button type="button" class="btn btn-sm btn-warning text-dark fw-bold shadow-sm" id="btnExportGhqdNow" onclick="window.chayExportGhqdTuWeb(this)">
                  <i class="bi bi-cloud-arrow-down-fill me-1"></i>Export GHQĐ ngay
                </button>
                <button type="button" class="btn btn-sm btn-primary fw-bold shadow-sm" id="btnRecheckGhqdNow" onclick="window.chayRecheckGhqdTuWeb(this)">
                  <i class="bi bi-search me-1"></i>Recheck trạng thái SPX
                </button>
                <a id="linkOpenSheetGhqd" href="https://docs.google.com/spreadsheets/d/1fmRy9xPQhDFSVQyXCCuP9UsvbroaRMhuVLt4NGIR6Ts/edit?gid=466848728#gid=466848728" target="_blank" rel="noopener" class="btn btn-sm btn-outline-success fw-bold">
                  <i class="bi bi-file-earmark-spreadsheet me-1"></i>Mở Sheet
                </a>
              </div>
            </div>
            <div class="px-3 py-2 bg-light border-bottom d-flex flex-wrap align-items-center gap-2">
              <select id="selGhqdDate" class="form-select form-select-sm fw-bold border-primary text-primary" style="width: 145px;" onchange="window.renderBangGhqdModal()"></select>
              <select id="selGhqdStatus22" class="form-select form-select-sm fw-semibold" style="width: 140px;" onchange="window.renderBangGhqdModal()">
                <option value="ALL">Mọi TT 22h</option>
                <option value="Delivering">🚚 Delivering</option>
                <option value="OnHold">📦 OnHold</option>
              </select>
              <select id="selGhqdRecheckState" class="form-select form-select-sm fw-semibold" style="width: 155px;" onchange="window.renderBangGhqdModal()">
                <option value="ALL">Mọi KQ Recheck</option>
                <option value="STILL">⚠️ Vẫn GHQĐ</option>
                <option value="RESOLVED">✅ Đã đổi trạng thái</option>
                <option value="HV">🔥 Chỉ đơn HV</option>
              </select>
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="chkGhqdOnlyKv2" checked onchange="window.renderBangGhqdModal()">
                <label class="form-check-label small fw-bold text-primary" for="chkGhqdOnlyKv2">Chỉ Zone KV2 (Z2.)</label>
              </div>
              <input type="text" id="txtSearchGhqd" class="form-control form-control-sm flex-grow-1" style="min-width: 210px; max-width: 340px;" placeholder="🔍 Tìm mã đơn, Rider, Zone, lý do, Note..." oninput="window.renderBangGhqdModal()">
              <button type="button" class="btn btn-xs btn-outline-secondary bg-white fw-bold py-1 px-2" onclick="window.taiDanhSachGhqdModal(true)">
                <i class="bi bi-arrow-clockwise"></i>
              </button>
            </div>
            <div class="modal-body p-0 bg-white">
              <div class="table-responsive" style="max-height: 60vh;">
                <table class="table table-sm table-hover align-middle mb-0" style="font-size: 12px;">
                  <thead class="table-dark sticky-top text-center" style="z-index: 4;">
                    <tr>
                      <th style="width:38px;">#</th>
                      <th class="text-start" style="min-width:145px;">Mã Đơn / HV</th>
                      <th class="text-start" style="min-width:125px;">Zone &amp; Phường</th>
                      <th class="text-start" style="min-width:155px;">Rider giữ đơn</th>
                      <th style="width:110px;">TT lúc 22h</th>
                      <th class="text-start" style="min-width:145px;">Giờ / Lý do OH</th>
                      <th class="text-start" style="min-width:170px;">Kết quả Recheck SPX</th>
                      <th class="text-start" style="min-width:255px;">📝 Note FTE theo dõi</th>
                    </tr>
                  </thead>
                  <tbody id="tbodyGhqd22h">
                    <tr><td colspan="8" class="text-center py-5 text-muted">Đang tải dữ liệu DATA GHQĐ...</td></tr>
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
    window.taiDanhSachGhqdModal(false);
  };

  window.taiDanhSachGhqdModal = async function (force = false) {
    const tbody = document.getElementById('tbodyGhqd22h');
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="text-center py-4 text-primary"><span class="spinner-border spinner-border-sm me-2"></span>Đang đọc dữ liệu DATA GHQĐ...</td></tr>';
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
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-danger fw-bold">❌ ${esc(err.message)}</td></tr>`;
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
    const notedCnt = dateScoped.filter(it => Boolean(it.noteFte)).length;

    if (kpiBar) {
      kpiBar.innerHTML = `
        <span class="badge bg-dark">Tổng: ${dateScoped.length.toLocaleString('vi-VN')}</span>
        <span class="badge bg-danger">🚚 Delivering: ${delCnt}</span>
        <span class="badge bg-warning text-dark">📦 OnHold: ${ohCnt}</span>
        <span class="badge bg-danger-subtle text-danger border border-danger">⚠️ Vẫn GHQĐ: ${stillCnt}</span>
        <span class="badge bg-success-subtle text-success border border-success">✅ Đã đổi TT: ${resolvedCnt}</span>
        ${hvCnt > 0 ? `<span class="badge bg-danger">🔥 ${hvCnt} HV</span>` : ''}
        <span class="badge bg-info-subtle text-primary border border-info-subtle">📝 Đã Note: ${notedCnt}</span>`;
    }

    const filtered = dateScoped.filter(it => {
      if (selSt22 !== 'ALL' && it.status22h.toLowerCase() !== selSt22.toLowerCase()) return false;
      if (selRc === 'STILL' && !it.stillGhqd) return false;
      if (selRc === 'RESOLVED' && it.stillGhqd) return false;
      if (selRc === 'HV' && it.highValue !== 'YES') return false;
      if (kw) {
        const blob = `${it.orderId} ${it.zoneId} ${it.wardName} ${it.driverId} ${it.driverName} ${it.onHoldReason} ${it.noteFte} ${it.recheckStatus}`.toLowerCase();
        if (!blob.includes(kw)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center py-5 text-muted">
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
      return `
        <tr class="${it.stillGhqd ? '' : 'table-success bg-opacity-25'}">
          <td class="text-center text-muted small">${idx + 1}</td>
          <td class="text-start">
            <div class="font-monospace fw-bold text-primary">
              <a href="https://spx.shopee.vn/#/orderTracking" target="_blank" rel="noopener" class="text-decoration-none" title="Mở SPX Order Tracking để kiểm tra">${esc(it.orderId)}</a>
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
            ${it.onHoldReason && it.onHoldReason !== 'Normal' ? `<div class="text-danger fw-semibold">${esc(it.onHoldReason)}</div>` : ''}
          </td>
          <td class="text-start">
            <span class="badge ${rcBadgeCls} text-wrap text-start" style="font-size:10.5px;">${esc(it.recheckResult || it.recheckStatus || 'Chưa Recheck')}</span>
            ${it.recheckTime ? `<div class="text-muted font-monospace mt-1" style="font-size:10px;">🕒 ${esc(it.recheckTime)}</div>` : ''}
          </td>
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

  // Khởi chạy watcher nhắc Pending Attempt (mỗi 25s) + hỗ trợ deep-link từ Push Notification (?open=...)
  setTimeout(() => {
    kiemTraNhacChupPendingAttemptFte();
    setInterval(kiemTraNhacChupPendingAttemptFte, 25000);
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
