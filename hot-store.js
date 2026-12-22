const fs = require('fs');
const path = require('path');

/**
 * KV2 HOT-DATA STORE (TẦNG DỮ LIỆU NÓNG TÁCH KHỎI GOOGLE SHEETS)
 * - Đọc/Ghi siêu tốc (<5ms) trong RAM + lưu bền vững ra file JSON nguyên tử (data/kv2-hot-store.json)
 * - Tự động đẩy đồng bộ nền (write-behind coalesced queue) về Google Sheets để làm kho lưu trữ đám mây
 *   bền vững ngay cả khi Render khởi động lại (ephemeral filesystem).
 * - Khi bật server mới, tự hydrate 1 lần từ Google Sheets nếu ổ đĩa trống hoặc hết TTL.
 */

const DATA_DIR = path.join(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'kv2-hot-store.json');

const DEFAULT_DATA = {
  version: 1,
  updatedAt: 0,
  collections: {
    broadcasts: [],       // Bảng tin điều phối đầu ca
    broadcastReads: [],   // Xác nhận đã đọc (Read Receipt)
    swapRequests: [],     // Yêu cầu đổi ngày OFF 2 bên giữa 2 Rider
    forgotRequests: [],   // Yêu cầu Quên mật khẩu Rider
    feedbacks: []         // Hộp góp ý vận hành & web
  },
  hydratedAt: {
    broadcasts: 0,
    broadcastReads: 0,
    swapRequests: 0,
    forgotRequests: 0,
    feedbacks: 0
  }
};

function createHotStore() {
  let state = JSON.parse(JSON.stringify(DEFAULT_DATA));
  const syncQueue = [];
  let syncTimer = null;
  let syncingPromise = null;
  let diskSaveTimer = null;
  let diskDirty = false;

  const metrics = {
    startedAt: Date.now(),
    ramReads: 0,
    ramWrites: 0,
    sheetSyncSuccess: 0,
    sheetSyncErrors: 0,
    lastSyncAt: 0,
    lastSyncError: '',
    lastHydrateAt: 0
  };

  function ensureDir() {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch (e) {}
  }

  function loadFromDisk() {
    try {
      if (!fs.existsSync(STORE_FILE)) return;
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.collections && typeof parsed.collections === 'object') {
        state = {
          version: 1,
          updatedAt: parsed.updatedAt || Date.now(),
          collections: {
            ...DEFAULT_DATA.collections,
            ...parsed.collections
          },
          hydratedAt: {
            ...DEFAULT_DATA.hydratedAt,
            ...(parsed.hydratedAt || {})
          }
        };
      }
    } catch (e) {
      console.warn('⚠️ HotStore không thể đọc cache đĩa cũ, khởi tạo sạch:', e.message);
    }
  }

  function writeDiskNow() {
    if (!diskDirty) return;
    diskDirty = false;
    try {
      ensureDir();
      state.updatedAt = Date.now();
      const tmpFile = `${STORE_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(state), 'utf8');
      fs.renameSync(tmpFile, STORE_FILE);
    } catch (e) {
      // Trên một số môi trường read-only chỉ chạy RAM an toàn
    }
  }

  function scheduleDiskSave() {
    diskDirty = true;
    if (diskSaveTimer) return;
    diskSaveTimer = setTimeout(() => {
      diskSaveTimer = null;
      writeDiskNow();
    }, 600);
    if (diskSaveTimer.unref) diskSaveTimer.unref();
  }

  loadFromDisk();

  function getCollection(name) {
    metrics.ramReads++;
    if (!Array.isArray(state.collections[name])) state.collections[name] = [];
    return state.collections[name];
  }

  function setCollection(name, arr, markHydrated = false) {
    metrics.ramWrites++;
    state.collections[name] = Array.isArray(arr) ? arr : [];
    if (markHydrated) {
      state.hydratedAt[name] = Date.now();
      metrics.lastHydrateAt = Date.now();
    }
    scheduleDiskSave();
    return state.collections[name];
  }

  function isHydratedFresh(name, ttlMs = 120000) {
    const ts = Number(state.hydratedAt[name] || 0);
    return ts > 0 && (Date.now() - ts < ttlMs);
  }

  function markHydrated(name) {
    state.hydratedAt[name] = Date.now();
    metrics.lastHydrateAt = Date.now();
    scheduleDiskSave();
  }

  function invalidateHydration(name) {
    if (name) state.hydratedAt[name] = 0;
    else Object.keys(state.hydratedAt).forEach(k => { state.hydratedAt[k] = 0; });
  }

  // Đẩy tác vụ ghi nền về Google Sheets (tự gộp dedupeKey, tự retry 3 lần)
  function enqueueSheetSync({ key, label, fn, maxRetries = 3 }) {
    if (typeof fn !== 'function') return;
    if (key) {
      const idx = syncQueue.findIndex(item => item.key === key);
      if (idx !== -1) {
        syncQueue[idx] = { key, label: label || key, fn, retries: 0, maxRetries, enqueuedAt: Date.now() };
      } else {
        syncQueue.push({ key, label: label || key, fn, retries: 0, maxRetries, enqueuedAt: Date.now() });
      }
    } else {
      syncQueue.push({ key: '', label: label || 'sheet-sync', fn, retries: 0, maxRetries, enqueuedAt: Date.now() });
    }
    scheduleSyncRun(250);
  }

  function scheduleSyncRun(delayMs = 250) {
    if (syncTimer || syncingPromise) return;
    syncTimer = setTimeout(() => {
      syncTimer = null;
      runSyncLoop();
    }, delayMs);
    if (syncTimer.unref) syncTimer.unref();
  }

  async function runSyncLoop() {
    if (syncingPromise) return syncingPromise;
    syncingPromise = (async () => {
      while (syncQueue.length > 0) {
        const job = syncQueue.shift();
        try {
          await job.fn();
          metrics.sheetSyncSuccess++;
          metrics.lastSyncAt = Date.now();
          metrics.lastSyncError = '';
        } catch (err) {
          metrics.sheetSyncErrors++;
          metrics.lastSyncError = `${job.label}: ${err.message || err}`;
          if (job.retries < job.maxRetries) {
            job.retries++;
            const backoff = job.retries * 3000;
            setTimeout(() => {
              syncQueue.push(job);
              scheduleSyncRun(100);
            }, backoff);
          } else {
            console.error(`❌ HotStore sync thất bại sau ${job.maxRetries} lần [${job.label}]:`, err.message);
          }
        }
      }
    })().finally(() => {
      syncingPromise = null;
      if (syncQueue.length > 0) scheduleSyncRun(200);
    });
    return syncingPromise;
  }

  async function flushAll() {
    if (diskSaveTimer) {
      clearTimeout(diskSaveTimer);
      diskSaveTimer = null;
    }
    writeDiskNow();
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    if (syncingPromise) await syncingPromise;
    if (syncQueue.length > 0) await runSyncLoop();
    writeDiskNow();
  }

  function getStatus() {
    const counts = {};
    Object.keys(state.collections).forEach(k => {
      counts[k] = Array.isArray(state.collections[k]) ? state.collections[k].length : 0;
    });
    return {
      engine: process.env.DATABASE_URL ? 'RAM + JSON WAL (Postgres Ready)' : 'RAM + Local Atomic WAL + Sheet Write-Behind',
      uptimeSec: Math.floor((Date.now() - metrics.startedAt) / 1000),
      ramReads: metrics.ramReads,
      ramWrites: metrics.ramWrites,
      pendingSyncCount: syncQueue.length,
      syncing: Boolean(syncingPromise),
      sheetSyncSuccess: metrics.sheetSyncSuccess,
      sheetSyncErrors: metrics.sheetSyncErrors,
      lastSyncAt: metrics.lastSyncAt ? new Date(metrics.lastSyncAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : 'Chưa đồng bộ',
      lastHydrateAt: metrics.lastHydrateAt ? new Date(metrics.lastHydrateAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : 'Chưa tải',
      lastSyncError: metrics.lastSyncError,
      collections: counts
    };
  }

  return {
    getCollection,
    setCollection,
    isHydratedFresh,
    markHydrated,
    invalidateHydration,
    enqueueSheetSync,
    flushAll,
    getStatus
  };
}

module.exports = createHotStore();
