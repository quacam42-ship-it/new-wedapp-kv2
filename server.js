require('dotenv').config();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const zlib = require('zlib');
const express = require('express');
const cors = require('cors');
const compression = require('compression');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { google } = require('googleapis');
const QRCode = require('qrcode');
const hotStore = require('./hot-store');
const spxCrawler = require('./spx-crawler');
const app = express();

// Tin tưởng 1 lớp proxy (Render / Cloudflare / Nginx) để đọc đúng IP client
app.set('trust proxy', 1);

// 1. Nén Gzip toàn bộ HTML / JS / CSS / JSON (>= 1KB) — giảm 70-85% băng thông
app.use(compression({ threshold: 1024 }));

// 2. Bảo mật HTTP headers (tắt CSP/COEP để không chặn Bootstrap CDN & inline scripts hiện tại)
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: false
}));

app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());

// 3. Giới hạn body JSON an toàn (chống DoS tràn RAM): 2MB mặc định, 25MB chỉ cho 2 API upload Excel
const defaultJsonParser = express.json({ limit: '2mb' });
const heavyJsonParser = express.json({ limit: '25mb' });
const HEAVY_UPLOAD_PATHS = new Set(['/api/doi-des/upload-hca', '/api/lich-xe/upload-spx']);
app.use((req, res, next) => {
  if (HEAVY_UPLOAD_PATHS.has(req.path)) return heavyJsonParser(req, res, next);
  return defaultJsonParser(req, res, next);
});
app.use(express.urlencoded({ limit: '2mb', extended: true }));

// 4. Giới hạn tần suất thông minh cho quy mô 300+ user (hỗ trợ nhiều Rider dùng chung Wi-Fi kho)
const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 1800, // Cho phép 300+ user chung NAT Wi-Fi nhưng vẫn chặn spam DoS
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Hệ thống đang nhận quá nhiều yêu cầu, vui lòng thử lại sau giây lát.' }
});
const loginLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 25,
  keyGenerator: (req) => {
    const acc = String(req.body?.username || req.body?.riderId || '').trim().toLowerCase();
    return acc ? `login:${acc}` : `login-ip:${ipKeyGenerator(req.ip || '')}`;
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Bạn thử đăng nhập quá nhiều lần, vui lòng đợi 5 phút rồi thử lại!' }
});
const diemDanhLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 12,
  keyGenerator: (req) => {
    const rid = String(req.body?.riderId || '').trim().toLowerCase();
    return rid ? `dd:${rid}` : `dd-ip:${ipKeyGenerator(req.ip || '')}`;
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Bạn thao tác điểm danh quá nhanh, vui lòng đợi vài phút.' }
});
app.use('/api/', generalApiLimiter);
app.post('/api/auth/login', loginLimiter);
app.post('/api/auth/change-password', loginLimiter);
app.post('/api/auth/register-fte', loginLimiter);
app.post('/api/diem-danh', diemDanhLimiter);

// ================= BỘ ĐỆM FILE TĨNH NÉN SẴN TRONG RAM (BROTLI + GZIP + ETAG 304) =================
// Đặt TRƯỚC express.static để 300 người mở web cùng lúc KHÔNG tốn CPU nén lại index.html (563KB) & lich-off.js (533KB) -> < 15ms đồng đều!
const staticAssetPackCache = new Map();
function getStaticAssetPack(absPath, contentType) {
  const stat = fs.statSync(absPath);
  const cached = staticAssetPackCache.get(absPath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached;
  }
  const rawBuf = fs.readFileSync(absPath);
  const etag = `W/"${crypto.createHash('md5').update(rawBuf).digest('hex')}"`;
  const gzipBuf = rawBuf.length >= 512 ? zlib.gzipSync(rawBuf, { level: 9 }) : null;
  let brBuf = null;
  if (rawBuf.length >= 512 && typeof zlib.brotliCompressSync === 'function') {
    try {
      brBuf = zlib.brotliCompressSync(rawBuf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
    } catch (e) { brBuf = null; }
  }
  const entry = { mtimeMs: stat.mtimeMs, size: stat.size, contentType, rawBuf, gzipBuf, brBuf, etag };
  staticAssetPackCache.set(absPath, entry);
  return entry;
}

function sendStaticAssetPack(req, res, absPath, contentType, cacheControlHeader) {
  try {
    const pack = getStaticAssetPack(absPath, contentType);
    res.setHeader('Content-Type', pack.contentType);
    res.setHeader('Cache-Control', cacheControlHeader);
    res.setHeader('ETag', pack.etag);
    res.setHeader('Vary', 'Accept-Encoding');
    const inm = req.headers['if-none-match'];
    if (inm && String(inm).replace(/W\//gi, '').includes(pack.etag.replace(/W\//gi, ''))) {
      return res.status(304).end();
    }
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    const ae = String(req.headers['accept-encoding'] || '');
    if (pack.brBuf && ae.includes('br')) {
      res.setHeader('Content-Encoding', 'br');
      res.setHeader('Content-Length', String(pack.brBuf.length));
      return res.status(200).end(pack.brBuf);
    }
    if (pack.gzipBuf && ae.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', String(pack.gzipBuf.length));
      return res.status(200).end(pack.gzipBuf);
    }
    res.setHeader('Content-Length', String(pack.rawBuf.length));
    return res.status(200).end(pack.rawBuf);
  } catch (e) {
    return res.sendFile(absPath);
  }
}

// Phục vụ toàn bộ /js/*.js bằng RAM nén sẵn Brotli/Gzip + immutable 1 năm khi có ?v=... (chạy TRƯỚC express.static!)
app.get('/js/:filename', (req, res, next) => {
  const safeName = path.basename(String(req.params.filename || ''));
  if (!safeName.endsWith('.js') || safeName.includes('..')) return next();
  const absPath = path.join(__dirname, 'public', 'js', safeName);
  if (!fs.existsSync(absPath)) return next();
  const cc = req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=86400';
  return sendStaticAssetPack(req, res, absPath, 'application/javascript; charset=utf-8', cc);
});

// 5. CHỈ công khai thư mục public/ (ĐÃ XÓA express.static(__dirname) để khóa lộ server.js & service_account.json)
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '30d',
  etag: true,
  lastModified: true,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (filePath.endsWith('manifest.json') || /\.(png|jpg|jpeg|webp|svg|ico)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

let auth;
if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
  auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
} else {
  auth = new google.auth.GoogleAuth({
    keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_KEY || './service_account.json',
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

const sheets = google.sheets({ version: 'v4', auth });

const SPREADSHEET_ID = process.env.SHEET_ID_KV2 || '1oAjw3Vp5TtRSKVCXskbALY8e-HlW655WeGc2AFsDdoA';
const SPREADSHEET_TONG_QUAN_ID = process.env.SHEET_ID_TONG_QUAN || '1egevDkO38jiwpsRr_QG3-tvwgePxWMq6sNFznkKlwqw';
const SPREADSHEET_ANH_ID = '1p6zmz_WBqq7SBxrwonwRkrI01Ev-LdV7T1UQyWT9Pw4';
const SPREADSHEET_ACCOUNT_ID = '11LnKW1wqrD9-jwoCLkgYc1OGGmSWb5vIj5GZGaBWfmw';
const SPREADSHEET_INBOUND_COT_ID = '1GIbBPQ1Mp46CyT9T-AurNDCyCA52VZkrp4IBOnQAjow';
const SPREADSHEET_VI_PHAM_ID = process.env.SHEET_ID_VI_PHAM || '1BCDLa-tnO2iFsaJXv5K5J63djVWPr89yPcLBQQjEP4Y';
// Sheet chuyên lưu Log Vận Hành (Bàn giao ca, Theo dõi Rider rủi ro, Cấu hình APK).
// Mặc định dùng chung file Log Vi Phạm để tách biệt hoàn toàn khỏi Sheet chính KV2; có thể gắn SHEET_ID_OPS_LOG riêng trên Render bất cứ lúc nào.
const SPREADSHEET_OPS_LOG_ID = process.env.SHEET_ID_OPS_LOG || SPREADSHEET_VI_PHAM_ID;

// ================= HỆ THỐNG XÁC THỰC JWT COOKIE + PHÂN QUYỀN RBAC + BCRYPT =================
const AUTH_COOKIE_NAME = 'kv2_session';
const REMEMBER_VAULT_COOKIE = 'kv2_remember_vault';
const JWT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 ngày mặc định
const JWT_REMEMBER_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000; // 90 ngày khi chọn "Lưu đăng nhập" (tự gia hạn mỗi lần mở app)
const JWT_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 giờ session-only khi bỏ tích "Lưu đăng nhập"

function deriveJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  let seed = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '';
  if (!seed) {
    try {
      const keyPath = process.env.GOOGLE_SERVICE_ACCOUNT_KEY || path.join(__dirname, 'service_account.json');
      seed = fs.readFileSync(keyPath, 'utf8');
    } catch (e) {
      seed = `${SPREADSHEET_ACCOUNT_ID}|${SPREADSHEET_TONG_QUAN_ID}|kv2-fallback`;
    }
  }
  return crypto.createHmac('sha256', 'kv2-jwt-session-v1').update(seed).digest('hex');
}
const JWT_SECRET = deriveJwtSecret();

function isBcryptHash(str) {
  return /^\$2[aby]\$\d{2}\$/.test(String(str || ''));
}

// Chuẩn hóa Số điện thoại Việt Nam — tự khôi phục số 0 đầu bị Google Sheets ăn mất (VD: 703123217 -> 0703123217)
function chuanHoaSdtVN(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  s = s.replace(/^'+/, '').replace(/[\s.\-()]+/g, '');
  if (s.startsWith('+84')) s = '0' + s.slice(3);
  else if (/^84[35789]\d{8}$/.test(s)) s = '0' + s.slice(2);
  else if (/^[35789]\d{8}$/.test(s)) s = '0' + s;
  return s;
}

function chuanHoaTenNhomServer(rd) {
  let nhomRaw = (rd?.nhomOff || '').toString().trim();
  const caStr = (rd?.ca || '').toString().trim().toUpperCase();
  if (!nhomRaw) {
    return `${rd?.quanDeli || 'Chưa phân nhóm'} - ${rd?.ca || ''}`.trim();
  }
  if (caStr.includes('COT 2') && /COT\s*1/i.test(nhomRaw)) {
    nhomRaw = nhomRaw.replace(/COT\s*1/gi, 'COT 2');
  } else if (caStr.includes('COT 1') && /COT\s*2/i.test(nhomRaw)) {
    nhomRaw = nhomRaw.replace(/COT\s*2/gi, 'COT 1');
  }
  return nhomRaw;
}

function boDauChuanServer(str) {
  return String(str || '')
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function laQuanXetTheoPhuongDeli(quanRaw, nhomRaw = '') {
  const q = boDauChuanServer(quanRaw);
  const n = boDauChuanServer(nhomRaw);
  return /(quan\s*2|\bq2\b|quan\s*7|\bq7\b)/.test(q) || /(quan\s*2|\bq2\b|quan\s*7|\bq7\b)/.test(n);
}

function chuanHoaPhuongKeyServer(phuongRaw) {
  const s = boDauChuanServer(phuongRaw)
    .replace(/^(phuong|p\.|p\s+)/i, '')
    .replace(/^0+(?=\d)/, '')
    .trim();
  return s;
}

function makePassFingerprint(storedPass) {
  return crypto.createHmac('sha256', JWT_SECRET).update('kv2-pf:' + String(storedPass || '').trim()).digest('hex').slice(0, 16);
}

function getVaultCipherKey() {
  return crypto.createHash('sha256').update('kv2-vault-aes:' + JWT_SECRET).digest();
}

function readRememberVault(req) {
  try {
    const raw = req.cookies?.[REMEMBER_VAULT_COOKIE] || '';
    if (!raw) return [];
    const parts = String(raw).split('.');
    if (parts.length !== 3) return [];
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const enc = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getVaultCipherKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(it => it && it.accountKey && it.role && Number(it.exp || 0) > now).slice(0, 4);
  } catch (e) {
    return [];
  }
}

function writeRememberVault(res, req, entries) {
  const isHttps = Boolean(req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https'));
  const cleanList = (Array.isArray(entries) ? entries : []).slice(0, 4);
  if (cleanList.length === 0) {
    res.clearCookie(REMEMBER_VAULT_COOKIE, { httpOnly: true, sameSite: 'lax', secure: isHttps, path: '/' });
    return;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getVaultCipherKey(), iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(cleanList), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const sealed = `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
  res.cookie(REMEMBER_VAULT_COOKIE, sealed, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: JWT_REMEMBER_MAX_AGE_MS
  });
}

function buildRememberAccountKey(role, idOrUsername) {
  const isRider = String(role || '').toUpperCase() === 'RIDER';
  return `${isRider ? 'RIDER' : 'STAFF'}:${String(idOrUsername || '').trim().toLowerCase()}`;
}

function saveAccountToRememberVault(res, req, { role, id, username, name, passFingerprint }) {
  const ident = String(username || id || '').trim();
  if (!ident) return;
  const accountKey = buildRememberAccountKey(role, ident);
  const prev = readRememberVault(req).filter(x => x.accountKey !== accountKey);
  prev.unshift({
    accountKey,
    role: String(role || 'RIDER').trim().toUpperCase(),
    id: String(id || ident).trim(),
    username: ident,
    name: String(name || ident).trim(),
    pf: String(passFingerprint || ''),
    exp: Date.now() + JWT_REMEMBER_MAX_AGE_MS
  });
  writeRememberVault(res, req, prev.slice(0, 4));
}

function removeAccountFromRememberVault(res, req, accountKey) {
  const target = String(accountKey || '').trim();
  if (!target) {
    writeRememberVault(res, req, []);
    return;
  }
  const next = readRememberVault(req).filter(x => x.accountKey !== target);
  writeRememberVault(res, req, next);
}

function setAuthSessionCookie(res, req, userPayload, opts = {}) {
  const rememberMe = typeof opts === 'number'
    ? opts > JWT_SESSION_MAX_AGE_MS
    : (opts && typeof opts.rememberMe === 'boolean' ? opts.rememberMe : true);
  const maxAgeMs = typeof opts === 'number'
    ? opts
    : (rememberMe ? JWT_REMEMBER_MAX_AGE_MS : JWT_SESSION_MAX_AGE_MS);
  const tokenPayload = {
    id: String(userPayload.id || userPayload.username || '').trim(),
    username: String(userPayload.username || userPayload.id || '').trim(),
    role: String(userPayload.role || 'RIDER').trim().toUpperCase(),
    name: String(userPayload.name || userPayload.id || '').trim(),
    rememberMe: Boolean(rememberMe)
  };
  const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: Math.floor(maxAgeMs / 1000) });
  const isHttps = Boolean(req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https'));
  const cookieOpts = {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/'
  };
  if (rememberMe) cookieOpts.maxAge = maxAgeMs;
  res.cookie(AUTH_COOKIE_NAME, token, cookieOpts);
  return token;
}

function clearAuthSessionCookie(res, req) {
  const isHttps = Boolean(req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https'));
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/'
  });
}

// Đọc JWT từ HttpOnly cookie (hoặc header Authorization: Bearer ...)
app.use((req, res, next) => {
  req.authUser = null;
  let token = req.cookies?.[AUTH_COOKIE_NAME] || '';
  if (!token) {
    const authHeader = String(req.headers.authorization || '');
    if (authHeader.startsWith('Bearer ')) token = authHeader.slice(7).trim();
  }
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded && decoded.id && decoded.role) {
        req.authUser = {
          id: String(decoded.id).trim(),
          username: String(decoded.username || decoded.id).trim(),
          role: String(decoded.role).trim().toUpperCase(),
          name: String(decoded.name || decoded.id).trim(),
          rememberMe: decoded.rememberMe !== false
        };
      }
    } catch (e) {
      req.authUser = null;
    }
  }
  next();
});

const DEFAULT_RIDER_PERMS = {
  tuyenRider: { view: false, edit: false },
  lichOff: { view: false, edit: false },
  performance: { view: false, edit: false },
  hangHoa: { view: true, edit: false },
  diemDanh: { view: false, edit: false },
  thongTinRider: { view: true, edit: false },
  doiDes: { view: false, edit: false },
  lichXe: { view: false, edit: false }
};

const DEFAULT_FTE_OTHER_PERMS = {
  tuyenRider: { view: true, edit: false },
  lichOff: { view: false, edit: false },
  performance: { view: false, edit: false },
  hangHoa: { view: true, edit: false },
  diemDanh: { view: false, edit: false },
  thongTinRider: { view: true, edit: false },
  doiDes: { view: true, edit: false },
  lichXe: { view: false, edit: false }
};

function getDefaultKv2FtePerms(isFte) {
  return {
    tuyenRider: { view: true, edit: isFte },
    lichOff: { view: true, edit: isFte },
    performance: { view: true, edit: false },
    hangHoa: { view: true, edit: isFte },
    diemDanh: { view: true, edit: isFte },
    thongTinRider: { view: true, edit: false },
    doiDes: { view: true, edit: isFte },
    lichXe: { view: true, edit: isFte }
  };
}

// Xác thực mật khẩu hỗ trợ song song bcrypt + tự động nâng cấp mật khẩu plaintext cũ lên bcrypt ngầm (hỗ trợ cả MK bị Sheet ăn mất số 0 đầu)
async function verifyPasswordAndMigrate({ inputPass, storedPass, isDefaultPass, sheetTab, rowNumber, outRef = null }) {
  const cleanIn = String(inputPass || '').trim();
  const cleanStored = String(storedPass || '').trim();
  if (!cleanIn || !cleanStored) return false;
  if (outRef) outRef.finalStoredPass = cleanStored;

  if (isBcryptHash(cleanStored)) {
    return bcrypt.compare(cleanIn, cleanStored);
  }

  let matched = isDefaultPass
    ? cleanIn.toLowerCase() === cleanStored.toLowerCase()
    : cleanIn === cleanStored;

  // Khôi phục tương thích cho MK số có số 0 ở đầu trước đây bị Google Sheets (USER_ENTERED) tự cắt mất số 0 (VD: 012345 -> 12345)
  if (!matched && !isDefaultPass && /^\d+$/.test(cleanStored) && /^0+\d+$/.test(cleanIn)) {
    if (cleanIn.replace(/^0+/, '') === cleanStored) {
      matched = true;
    }
  }

  // Tự động mã hóa mật khẩu plaintext cũ (giữ nguyên đúng số 0 đầu của cleanIn!) thành bcrypt hash bằng RAW
  if (matched && !isDefaultPass && sheetTab && rowNumber >= 2) {
    try {
      const hashed = await bcrypt.hash(cleanIn, 10);
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'${sheetTab}'!B${rowNumber}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[hashed]] }
      });
      if (outRef) outRef.finalStoredPass = hashed;
    } catch (e) {
      console.warn(`Không thể nâng cấp hash mật khẩu cho ${sheetTab}!B${rowNumber}:`, e.message);
    }
  }
  return matched;
}

// Đọc quyền sống (từ Sheet1 đã cache RAM 60s) để đảm bảo khóa tài khoản / đổi quyền có hiệu lực ngay phía Server
async function resolveLiveUserAccess(authUser) {
  if (!authUser || !authUser.id) return null;
  const roleUpper = String(authUser.role || '').toUpperCase();
  const userKey = String(authUser.username || authUser.id).trim().toLowerCase();

  let users = [];
  try {
    const resUsers = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: "'Sheet1'!A2:G"
    });
    users = resUsers.data.values || [];
  } catch (e) {
    // Nếu Sheet tạm lỗi mạng, dùng thông tin từ JWT đã ký (an toàn)
    return {
      id: authUser.id,
      username: authUser.username,
      name: authUser.name,
      role: roleUpper,
      locked: false,
      permissions: roleUpper === 'SUPER_ADMIN' ? null : (roleUpper === 'RIDER' ? DEFAULT_RIDER_PERMS : getDefaultKv2FtePerms(roleUpper === 'FTE'))
    };
  }

  let riderCommonPerms = { ...DEFAULT_RIDER_PERMS };
  const rDef = users.find(r => (r[3] || '').trim() === 'RIDER_DEFAULT');
  if (rDef && rDef[6]) { try { riderCommonPerms = { ...DEFAULT_RIDER_PERMS, ...JSON.parse(rDef[6]) }; } catch (e) {} }

  if (roleUpper === 'RIDER') {
    return {
      id: authUser.id,
      username: authUser.id,
      name: authUser.name,
      role: 'RIDER',
      locked: false,
      permissions: riderCommonPerms
    };
  }

  let fteOtherCommonPerms = { ...DEFAULT_FTE_OTHER_PERMS };
  const fDef = users.find(r => (r[3] || '').trim() === 'FTE_OTHER_DEFAULT');
  if (fDef && fDef[6]) { try { fteOtherCommonPerms = { ...DEFAULT_FTE_OTHER_PERMS, ...JSON.parse(fDef[6]) }; } catch (e) {} }

  const foundUser = users.find(u => (u[0] || '').toString().trim().toLowerCase() === userKey);
  if (!foundUser) return null;

  const savedRole = (foundUser[3] || 'FTE').toString().trim().toUpperCase();
  const savedStatus = (foundUser[4] || 'Đã duyệt').toString().trim();
  const savedName = (foundUser[2] || foundUser[0]).toString().trim();

  if (savedStatus === 'Bị khóa' || savedStatus !== 'Đã duyệt') {
    return {
      id: foundUser[0],
      username: foundUser[0],
      name: savedName,
      role: savedRole,
      locked: savedStatus === 'Bị khóa',
      status: savedStatus,
      permissions: null
    };
  }

  let perms = null;
  if (savedRole === 'FTE_OTHER_KV') {
    perms = fteOtherCommonPerms;
  } else if (savedRole !== 'SUPER_ADMIN') {
    try { perms = foundUser[6] ? JSON.parse(foundUser[6]) : null; } catch (e) {}
    if (!perms) perms = getDefaultKv2FtePerms(savedRole === 'FTE');
  }

  return {
    id: foundUser[0],
    username: foundUser[0],
    name: savedName,
    role: savedRole,
    locked: false,
    status: savedStatus,
    permissions: perms
  };
}

async function requireAuth(req, res, next) {
  if (!req.authUser) {
    return res.status(401).json({ success: false, requireLogin: true, message: 'Vui lòng đăng nhập để sử dụng chức năng này!' });
  }
  const access = await resolveLiveUserAccess(req.authUser);
  if (!access) {
    clearAuthSessionCookie(res, req);
    return res.status(401).json({ success: false, requireLogin: true, message: 'Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại!' });
  }
  if (access.locked) {
    clearAuthSessionCookie(res, req);
    return res.status(403).json({ success: false, locked: true, message: 'Tài khoản của bạn đã bị khóa bởi Admin!' });
  }
  if (access.role !== 'RIDER' && access.status && access.status !== 'Đã duyệt') {
    return res.status(403).json({ success: false, message: `Tài khoản đang ở trạng thái: [${access.status}].` });
  }
  req.authAccess = access;
  next();
}

function requireSuperAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.authAccess.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Chỉ Super Admin mới có quyền thực hiện thao tác này!' });
    }
    next();
  });
}

function requireStaff(req, res, next) {
  requireAuth(req, res, () => {
    if (!['SUPER_ADMIN', 'FTE', 'FTE_OTHER_KV'].includes(req.authAccess.role)) {
      return res.status(403).json({ success: false, message: 'Chức năng này chỉ dành cho Điều phối / FTE / Admin!' });
    }
    next();
  });
}

function requireMenuView(menuKey) {
  return (req, res, next) => {
    requireAuth(req, res, () => {
      if (req.authAccess.role === 'SUPER_ADMIN') return next();
      const canView = Boolean(req.authAccess.permissions?.[menuKey]?.view);
      if (!canView) {
        return res.status(403).json({ success: false, message: 'Bạn không có quyền xem mục này!' });
      }
      next();
    });
  };
}

function requireMenuEdit(menuKeys) {
  const keys = Array.isArray(menuKeys) ? menuKeys : [menuKeys];
  return (req, res, next) => {
    requireAuth(req, res, () => {
      if (req.authAccess.role === 'SUPER_ADMIN') return next();
      if (req.authAccess.role === 'RIDER') {
        return res.status(403).json({ success: false, message: 'Rider không có quyền chỉnh sửa mục này!' });
      }
      const perms = req.authAccess.permissions || {};
      const canEdit = keys.some(k => perms[k]?.edit === true);
      if (!canEdit) {
        return res.status(403).json({ success: false, message: 'Bạn không có quyền chỉnh sửa mục này!' });
      }
      next();
    });
  };
}

// ================= LỚP CACHE RAM + GỘP REQUEST + CHỐNG LỖI QUOTA 429 =================
const sheetReadCache = new Map();
const sheetInFlight = new Map();
const STALE_FALLBACK_MAX_MS = 15 * 60 * 1000;

function isQuota429Error(err) {
  const code = err?.code || err?.status || err?.response?.status;
  const msg = String(err?.message || '').toLowerCase();
  return code === 429 || msg.includes('quota') || msg.includes('rate limit') || msg.includes('too many requests');
}

function getSheetReadTtlMs(params, isMeta) {
  if (isMeta) return 10 * 60 * 1000; // Metadata tên tab: cache 10 phút
  const sid = params?.spreadsheetId || '';
  const rangeStr = (params?.range || (Array.isArray(params?.ranges) ? params.ranges.join(',') : '')).toUpperCase();
  if (sid === SPREADSHEET_ACCOUNT_ID) return 60 * 1000; // Tài khoản / phân quyền: 60s (tự xóa ngay khi có ghi)
  if (sid === SPREADSHEET_ANH_ID) return 5 * 60 * 1000;
  if (rangeStr.includes('HUB TO HUB') || rangeStr.includes('GROUP ZALO')) return 10 * 60 * 1000;
  if (rangeStr.includes('DATA SA')) return 5 * 60 * 1000;
  if (rangeStr.includes('TỔNG QUAN RD') || rangeStr.includes('LƯU ĐIỀN OFF')) return 45 * 1000;
  if (rangeStr.includes('DATA INBOUND') || rangeStr.includes('PENDING ATTEMPT')) return 25 * 1000;
  if (rangeStr.includes('LƯU ĐIỂM DANH')) return 20 * 1000;
  return 30 * 1000;
}

function extractTabNamesFromRangeStr(rangeStr) {
  const s = String(rangeStr || '').trim();
  if (!s) return null;
  const exclIdx = s.indexOf('!');
  const rawTab = exclIdx !== -1 ? s.slice(0, exclIdx) : s;
  const cleaned = rawTab.replace(/^'+|'+$/g, '').trim().toUpperCase();
  return cleaned || null;
}

function extractTabNamesFromParams(params) {
  const tabs = new Set();
  if (!params) return tabs;
  if (params.range) {
    const t = extractTabNamesFromRangeStr(params.range);
    if (t) tabs.add(t);
  }
  if (Array.isArray(params.ranges)) {
    params.ranges.forEach((r) => {
      const t = extractTabNamesFromRangeStr(r);
      if (t) tabs.add(t);
    });
  }
  if (Array.isArray(params.requestBody?.data)) {
    params.requestBody.data.forEach((item) => {
      const t = extractTabNamesFromRangeStr(item?.range);
      if (t) tabs.add(t);
    });
  }
  return tabs;
}

// Soft-invalidate đúng tab bị ghi (KHÔNG xóa mất bản cũ để giữ STALE_FALLBACK & KHÔNG xóa nhầm tab khác)
function invalidateSheetCache(spreadsheetId, clearMeta = false, targetTabs = null) {
  if (!spreadsheetId) return;
  const hasTabFilter = targetTabs instanceof Set && targetTabs.size > 0;
  for (const [, v] of sheetReadCache.entries()) {
    if (v.spreadsheetId !== spreadsheetId) continue;
    if (v.isMeta) {
      if (clearMeta) v.ts = 0;
      continue;
    }
    if (hasTabFilter && v.tabs && v.tabs.size > 0) {
      let overlaps = false;
      for (const t of v.tabs) {
        if (targetTabs.has(t)) { overlaps = true; break; }
      }
      if (!overlaps) continue;
    }
    v.ts = 0; // Đánh dấu cần làm mới ở lần đọc kế tiếp nhưng giữ v.res & v.savedAt dự phòng khi 429
  }
}

function pruneSheetReadCache() {
  const MAX_CACHE_ENTRIES = 150;
  if (sheetReadCache.size <= MAX_CACHE_ENTRIES) return;
  const now = Date.now();
  for (const [k, v] of sheetReadCache.entries()) {
    if (now - (v.savedAt || v.ts) > STALE_FALLBACK_MAX_MS) sheetReadCache.delete(k);
  }
  while (sheetReadCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = sheetReadCache.keys().next().value;
    if (oldestKey === undefined) break;
    sheetReadCache.delete(oldestKey);
  }
}

const _origSheetGet = sheets.spreadsheets.get.bind(sheets.spreadsheets);
const _origSheetBatchUpdate = sheets.spreadsheets.batchUpdate.bind(sheets.spreadsheets);
const _origValuesGet = sheets.spreadsheets.values.get.bind(sheets.spreadsheets.values);
const _origValuesBatchGet = sheets.spreadsheets.values.batchGet.bind(sheets.spreadsheets.values);
const _origValuesUpdate = sheets.spreadsheets.values.update.bind(sheets.spreadsheets.values);
const _origValuesAppend = sheets.spreadsheets.values.append.bind(sheets.spreadsheets.values);
const _origValuesBatchUpdate = sheets.spreadsheets.values.batchUpdate.bind(sheets.spreadsheets.values);
const _origValuesClear = sheets.spreadsheets.values.clear.bind(sheets.spreadsheets.values);

async function cachedSheetRead(cacheKey, params, isMeta, runner) {
  const now = Date.now();
  const ttl = getSheetReadTtlMs(params, isMeta);
  const cached = sheetReadCache.get(cacheKey);
  if (cached && cached.ts > 0 && (now - cached.ts < ttl)) {
    return cached.res;
  }
  if (sheetInFlight.has(cacheKey)) {
    return sheetInFlight.get(cacheKey);
  }

  const tabs = extractTabNamesFromParams(params);
  const promise = (async () => {
    const delays = [1500, 3000];
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        const res = await runner(params);
        pruneSheetReadCache();
        const savedNow = Date.now();
        sheetReadCache.set(cacheKey, {
          ts: savedNow,
          savedAt: savedNow,
          res,
          spreadsheetId: params?.spreadsheetId || '',
          isMeta,
          tabs
        });
        return res;
      } catch (err) {
        if (isQuota429Error(err)) {
          const fallbackAge = cached ? (Date.now() - (cached.savedAt || cached.ts || 0)) : Infinity;
          if (cached && cached.res && fallbackAge < STALE_FALLBACK_MAX_MS) {
            return cached.res; // Có bản cũ trong RAM -> trả luôn để người dùng không gặp lỗi đỏ
          }
          if (attempt < delays.length) {
            await new Promise(r => setTimeout(r, delays[attempt]));
            continue;
          }
        }
        throw err;
      }
    }
  })().finally(() => {
    sheetInFlight.delete(cacheKey);
  });

  sheetInFlight.set(cacheKey, promise);
  return promise;
}

sheets.spreadsheets.get = (params) => {
  const key = `META|${params?.spreadsheetId || ''}|${params?.fields || ''}`;
  return cachedSheetRead(key, params, true, _origSheetGet);
};

sheets.spreadsheets.values.get = (params) => {
  const key = `VGET|${params?.spreadsheetId || ''}|${params?.range || ''}|${params?.valueRenderOption || ''}`;
  return cachedSheetRead(key, params, false, _origValuesGet);
};

sheets.spreadsheets.values.batchGet = (params) => {
  const key = `VBGET|${params?.spreadsheetId || ''}|${JSON.stringify(params?.ranges || [])}|${params?.valueRenderOption || ''}`;
  return cachedSheetRead(key, params, false, _origValuesBatchGet);
};

sheets.spreadsheets.values.update = async (params) => {
  const res = await _origValuesUpdate(params);
  invalidateSheetCache(params?.spreadsheetId, false, extractTabNamesFromParams(params));
  return res;
};
sheets.spreadsheets.values.append = async (params) => {
  const res = await _origValuesAppend(params);
  invalidateSheetCache(params?.spreadsheetId, false, extractTabNamesFromParams(params));
  return res;
};
sheets.spreadsheets.values.batchUpdate = async (params) => {
  const res = await _origValuesBatchUpdate(params);
  invalidateSheetCache(params?.spreadsheetId, false, extractTabNamesFromParams(params));
  return res;
};
sheets.spreadsheets.values.clear = async (params) => {
  const res = await _origValuesClear(params);
  invalidateSheetCache(params?.spreadsheetId, false, extractTabNamesFromParams(params));
  return res;
};
sheets.spreadsheets.batchUpdate = async (params) => {
  const res = await _origSheetBatchUpdate(params);
  invalidateSheetCache(params?.spreadsheetId, true, null);
  return res;
};


// LÁ CHẮN TIẾT KIỆM BĂNG THÔNG: Chặn bot UptimeRobot / Pingdom / Monitor ping nhầm vào "/" tải 813KB HTML mỗi 5 phút (~6.8GB/tháng!)
const UPTIME_MONITOR_UA_RE = /uptimerobot|pingdom|statuscake|betteruptime|betterstack|freshping|cron-job\.org|hetrixtools|site24x7|monitor\.us|checkly/i;

app.get(['/', '/index.html'], (req, res) => {
  if (req.method === 'HEAD') {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).end();
  }
  const ua = String(req.headers['user-agent'] || '');
  if (UPTIME_MONITOR_UA_RE.test(ua)) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(200).end('{"ok":true}');
  }
  return sendStaticAssetPack(req, res, path.join(__dirname, 'index.html'), 'text/html; charset=utf-8', 'no-cache');
});

app.get(['/diem-danh', '/diem-danh.html'], (req, res) => {
  return sendStaticAssetPack(req, res, path.join(__dirname, 'diem-danh.html'), 'text/html; charset=utf-8', 'no-cache');
});

app.get(['/rd-dashboard', '/rd-dashboard.html'], (req, res) => {
  return sendStaticAssetPack(req, res, path.join(__dirname, 'rd-dashboard.html'), 'text/html; charset=utf-8', 'no-cache');
});

// TRANG QUẢN LÝ TÀI KHOẢN & CẤP LẠI MẬT KHẨU — KHÓA CỨNG CHỈ SUPER_ADMIN MỚI TRUY CẬP ĐƯỢC
app.get(['/quan-ly-tai-khoan', '/quan-ly-tai-khoan.html'], async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!req.authUser) {
      return res.status(403).send(`<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Khu Vực Hạn Chế</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#f8fafc;font-family:system-ui,sans-serif;padding:20px;"><div style="max-width:440px;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:24px;text-align:center;"><div style="font-size:44px;margin-bottom:8px;">🔒</div><h2 style="margin:0 0 8px;color:#fbbf24;">CHỈ DÀNH CHO SUPER ADMIN</h2><p style="margin:0 0 18px;font-size:14px;color:#cbd5e1;line-height:1.5;">Vui lòng đăng nhập bằng tài khoản <b>Super Admin</b> tại trang chính trước khi mở trang Quản lý tài khoản &amp; Cấp lại mật khẩu.</p><a href="/" style="display:inline-block;padding:10px 20px;border-radius:10px;background:#2563eb;color:#fff;font-weight:700;text-decoration:none;">← Về trang đăng nhập</a></div></body></html>`);
    }
    const access = await resolveLiveUserAccess(req.authUser);
    if (!access || access.locked || access.role !== 'SUPER_ADMIN') {
      return res.status(403).send(`<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Không Có Quyền Truy Cập</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#f8fafc;font-family:system-ui,sans-serif;padding:20px;"><div style="max-width:440px;background:#1e293b;border:1px solid #ef4444;border-radius:16px;padding:24px;text-align:center;"><div style="font-size:44px;margin-bottom:8px;">⛔</div><h2 style="margin:0 0 8px;color:#f87171;">TRUY CẬP BỊ TỪ CHỐI</h2><p style="margin:0 0 18px;font-size:14px;color:#cbd5e1;line-height:1.5;">Trang Quản lý tài khoản &amp; Cấp lại mật khẩu chỉ cho phép duy nhất tài khoản <b>Super Admin</b> truy cập.</p><a href="/" style="display:inline-block;padding:10px 20px;border-radius:10px;background:#334155;color:#fff;font-weight:700;text-decoration:none;">← Quay lại trang chính</a></div></body></html>`);
    }
    return res.sendFile(path.join(__dirname, 'quan-ly-tai-khoan.html'));
  } catch (err) {
    return res.status(500).send('Lỗi kiểm tra quyền truy cập!');
  }
});
// ================= CÁC HÀM TIỆN ÍCH DÙNG CHUNG =================

function toColLetter(colIdx) {
  let temp = colIdx + 1;
  let letter = '';
  while (temp > 0) {
    let rem = (temp - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter;
}

function chuanHoaNgayIso(strNgay) {
  if (!strNgay) return '';
  const s = strNgay.toString().trim();
  if (s.includes('/')) {
    const p = s.split('/');
    if (p.length === 3) {
      const d = String(p[0]).padStart(2, '0');
      const m = String(p[1]).padStart(2, '0');
      const y = p[2].length === 2 ? '20' + p[2] : p[2];
      return `${y}-${m}-${d}`;
    }
  }
  if (s.includes('-')) {
    const p = s.split('-');
    if (p.length === 3 && p[0].length === 4) {
      const y = p[0];
      const m = String(p[1]).padStart(2, '0');
      const d = String(p[2]).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  return s;
}

function getPhamViNgayTrongTuan(dateObj) {
  try {
    const d = new Date(dateObj);
    if (isNaN(d.getTime())) return { tuNgay: '--/--/----', denNgay: '--/--/----' };
    const day = d.getDay();
    const diffToMonday = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d);
    monday.setDate(diffToMonday);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const f = (dt) => `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
    return { tuNgay: f(monday), denNgay: f(sunday) };
  } catch (e) {
    return { tuNgay: '--/--/----', denNgay: '--/--/----' };
  }
}

function getTuanKey(dateObj) {
  try {
    const d = new Date(dateObj);
    if (isNaN(d.getTime())) return 'Tuần_Hôm_Nay';
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `Tuần_${weekNo}_Năm_${d.getUTCFullYear()}`;
  } catch (e) {
    return 'Tuần_Hôm_Nay';
  }
}

// ================= API BACKEND CHÍNH =================

// Redirect tương thích cho đường dẫn JS cũ (các đường dẫn /js/*.js được phục vụ trực tiếp qua express.static kèm nén Gzip + ETag + Cache)
app.get('/lich-off.js', (req, res) => res.redirect(301, '/js/lich-off-core.js'));
app.get('/performance_rider.js', (req, res) => res.redirect(301, '/js/performance_rider.js'));

// ================= MUTEX LOCK CHỐNG RACE CONDITION KHI NHIỀU FTE GHI CÙNG LÚC =================
const _writeMutexChains = new Map();
function withWriteLock(lockKey, taskFn) {
  const prev = _writeMutexChains.get(lockKey) || Promise.resolve();
  const next = prev.catch(() => {}).then(() => taskFn());
  const tail = next.finally(() => {
    if (_writeMutexChains.get(lockKey) === tail) _writeMutexChains.delete(lockKey);
  });
  _writeMutexChains.set(lockKey, tail);
  return next;
}

// Health check cho Render / Uptime monitor (không chạm Google Sheets, trả lời < 1ms)
app.get('/healthz', (req, res) => {
  const mem = process.memoryUsage();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    memoryMB: {
      rss: Math.round(mem.rss / 1048576),
      heapUsed: Math.round(mem.heapUsed / 1048576)
    },
    queues: {
      diemDanh: typeof diemDanhWriteQueue !== 'undefined' ? diemDanhWriteQueue.size() : 0,
      anhDiemDanh: typeof anhDiemDanhWriteQueue !== 'undefined' ? anhDiemDanhWriteQueue.size() : 0,
      xinOff: typeof xinOffCreateQueue !== 'undefined' ? xinOffCreateQueue.size() : 0
    }
  });
});

// ================= BỘ ĐÓNG GÓI JSON + PRE-BROTLI + PRE-GZIP + ETAG 304 (TIẾT KIỆM TỐI ĐA BĂNG THÔNG RENDER) =================
function buildJsonPack(dataObj) {
  const buf = Buffer.from(JSON.stringify(dataObj), 'utf8');
  const etag = `W/"${crypto.createHash('md5').update(buf).digest('hex')}"`;
  const gzipBuf = buf.length >= 512 ? zlib.gzipSync(buf, { level: 6 }) : null;
  let brBuf = null;
  if (buf.length >= 512 && typeof zlib.brotliCompressSync === 'function') {
    try {
      brBuf = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
    } catch (e) { brBuf = null; }
  }
  return { data: dataObj, buf, gzipBuf, brBuf, etag, ts: Date.now() };
}

function matchesIfNoneMatch(headerVal, etag) {
  if (!headerVal || !etag) return false;
  const clean = (s) => String(s || '').trim().replace(/^W\//i, '');
  const target = clean(etag);
  return String(headerVal).split(',').some(tag => clean(tag) === target || tag.trim() === '*');
}

function sendJsonPack(req, res, pack) {
  if (!pack) return res.status(500).json({ success: false, message: 'Không có dữ liệu' });
  res.setHeader('Vary', 'Accept-Encoding, Cookie');
  res.setHeader('ETag', pack.etag);
  res.setHeader('Cache-Control', 'private, no-cache');
  if (matchesIfNoneMatch(req.headers['if-none-match'], pack.etag)) {
    return res.status(304).end();
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const ae = String(req.headers['accept-encoding'] || '');
  if (pack.brBuf && /\bbr\b/i.test(ae)) {
    res.setHeader('Content-Encoding', 'br');
    res.setHeader('Content-Length', pack.brBuf.length);
    return res.status(200).end(pack.brBuf);
  }
  if (pack.gzipBuf && /\bgzip\b/i.test(ae)) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', pack.gzipBuf.length);
    return res.status(200).end(pack.gzipBuf);
  }
  res.setHeader('Content-Length', pack.buf.length);
  return res.status(200).end(pack.buf);
}

// Gửi JSON động kèm ETag 304 + Brotli/Gzip (hỗ trợ truyền hashSource ổn định bỏ qua timestamp để tối đa tỷ lệ 304 = 0 byte!)
function sendJsonWithEtag(req, res, payload, hashSource = null) {
  const hashInput = hashSource !== null ? JSON.stringify(hashSource) : JSON.stringify(payload);
  const etag = `W/"${crypto.createHash('md5').update(hashInput).digest('hex')}"`;
  res.setHeader('Vary', 'Accept-Encoding, Cookie');
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'private, no-cache');
  if (matchesIfNoneMatch(req.headers['if-none-match'], etag)) {
    return res.status(304).end();
  }
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const ae = String(req.headers['accept-encoding'] || '');
  if (buf.length >= 512 && typeof zlib.brotliCompressSync === 'function' && /\bbr\b/i.test(ae)) {
    try {
      const br = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } });
      res.setHeader('Content-Encoding', 'br');
      res.setHeader('Content-Length', br.length);
      return res.status(200).end(br);
    } catch (e) {}
  }
  if (buf.length >= 512 && /\bgzip\b/i.test(ae)) {
    const gz = zlib.gzipSync(buf, { level: 6 });
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', gz.length);
    return res.status(200).end(gz);
  }
  res.setHeader('Content-Length', buf.length);
  return res.status(200).end(buf);
}

// ================= HÀNG ĐỢI GHI THEO LÔ (BATCH APPEND QUEUE) CHỐNG QUOTA 429 KHI 300+ RIDER GHI CÙNG LÚC =================
function createBatchAppendQueue({
  name,
  spreadsheetId,
  valueInputOption = 'USER_ENTERED',
  flushIntervalMs = 2500,
  maxBatchSize = 30,
  beforeFlush = null,
  onFlushed = null,
  onDropped = null
}) {
  const queue = [];
  let timer = null;
  let flushing = false;
  let retryAttempt = 0;

  async function appendWithCellSanitize(targetRange, items) {
    try {
      await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: targetRange,
        valueInputOption,
        requestBody: { values: items.map(it => it.row) }
      });
      return { ok: items, dropped: [] };
    } catch (err) {
      const msg = String(err?.message || '');
      const isPayloadCellErr = err?.code === 400 || msg.includes('50000 characters') || msg.includes('INVALID_ARGUMENT');
      if (!isPayloadCellErr) throw err;

      // Cách ly từng dòng lỗi (chống 1 đơn lỗi ảnh > 50k ký tự làm kẹt cả lô 25 đơn khác!)
      const ok = [];
      const dropped = [];
      for (const it of items) {
        const safeRow = (it.row || []).map((cell, cIdx) => {
          const s = String(cell ?? '');
          if (s.length > 49000) {
            console.warn(`[${name}] Cột ${cIdx} vượt 49.000 ký tự (${s.length}) -> tự cắt bỏ để không mất đơn!`);
            return '';
          }
          return cell;
        });
        try {
          await sheets.spreadsheets.values.append({
            spreadsheetId,
            range: targetRange,
            valueInputOption,
            requestBody: { values: [safeRow] }
          });
          ok.push({ ...it, row: safeRow });
        } catch (singleErr) {
          console.error(`[${name}] Lỗi ghi riêng lẻ 1 dòng:`, singleErr.message);
          dropped.push(it);
        }
      }
      return { ok, dropped };
    }
  }

  async function flushOnce() {
    if (flushing || queue.length === 0) return;
    flushing = true;
    if (timer) { clearTimeout(timer); timer = null; }

    // Gom tối đa maxBatchSize dòng cùng một range (VD: cùng tab ngày) vào ĐÚNG 1 lệnh values.append
    const targetRange = queue[0].range;
    const picked = [];
    for (let i = 0; i < queue.length && picked.length < maxBatchSize; ) {
      if (queue[i].range === targetRange) {
        picked.push(queue.splice(i, 1)[0]);
      } else {
        i++;
      }
    }

    try {
      if (typeof beforeFlush === 'function') {
        await beforeFlush(targetRange);
      }
      const { ok, dropped } = await appendWithCellSanitize(targetRange, picked);
      retryAttempt = 0;
      if (ok.length > 0 && typeof onFlushed === 'function') {
        try { onFlushed(ok, targetRange); } catch (e) {}
      }
      if (dropped.length > 0 && typeof onDropped === 'function') {
        try { onDropped(dropped, targetRange); } catch (e) {}
      }
    } catch (err) {
      retryAttempt++;
      console.warn(`[${name}] Lỗi đẩy lô ${picked.length} dòng (${targetRange}) lần ${retryAttempt}:`, err.message);
      if (retryAttempt <= 5) {
        // Trả lại đầu hàng đợi để thử lại theo exponential backoff — không mất dữ liệu
        queue.unshift(...picked);
        const backoffMs = Math.min(30000, 3000 * Math.pow(2, retryAttempt - 1));
        timer = setTimeout(() => { flushOnce(); }, backoffMs);
      } else {
        console.error(`[${name}] Bỏ qua ${picked.length} dòng sau 5 lần thử thất bại!`);
        retryAttempt = 0;
        if (typeof onDropped === 'function') {
          try { onDropped(picked, targetRange, err); } catch (e) {}
        }
      }
    } finally {
      flushing = false;
      if (queue.length > 0 && !timer) {
        const nextDelay = queue.length >= maxBatchSize ? 150 : flushIntervalMs;
        timer = setTimeout(() => { flushOnce(); }, nextDelay);
      }
    }
  }

  return {
    enqueue(range, row, meta = null) {
      queue.push({ range, row, meta });
      if (queue.length >= maxBatchSize) {
        setImmediate(() => flushOnce());
      } else if (!timer && !flushing) {
        timer = setTimeout(() => { flushOnce(); }, flushIntervalMs);
      }
    },
    size() { return queue.length; },
    async flushAll() {
      if (timer) { clearTimeout(timer); timer = null; }
      let guard = 0;
      while ((queue.length > 0 || flushing) && guard < 30) {
        if (!flushing && queue.length > 0) await flushOnce();
        else await new Promise(r => setTimeout(r, 200));
        guard++;
      }
    }
  };
}

function getTodayVNInfo() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  });
  const p = {};
  fmt.formatToParts(now).forEach(({ type, value }) => { p[type] = value; });
  const dInt = parseInt(p.day, 10);
  const mInt = parseInt(p.month, 10);
  const yInt = parseInt(p.year, 10);
  const vnDateObj = new Date(Date.UTC(yInt, mInt - 1, dInt));
  return {
    now,
    p,
    dowVN: vnDateObj.getUTCDay(), // 0=CN, 1=T2 ... 6=T7
    iso: `${p.year}-${p.month}-${p.day}`,
    vn: `${p.day}/${p.month}/${p.year}`,
    vnNoZero: `${dInt}/${mInt}/${p.year}`,
    vnShort: `${p.day}/${p.month}`,
    gio: `${p.hour}:${p.minute}:${p.second}`,
    timestamp: `${p.hour}:${p.minute}:${p.second} ${p.day}/${p.month}/${p.year}`
  };
}

function kiemTraLichLamHomNayServer(rider, todayInfo) {
  if (!rider) return false;
  const sched = rider.dailySchedule || {};
  let giaTriLich = sched[todayInfo.iso] || sched[todayInfo.vn] || sched[todayInfo.vnShort] || '';
  if (!giaTriLich) {
    for (const k in sched) {
      if (k.includes(todayInfo.iso) || k.includes(todayInfo.vn) || k.includes(todayInfo.vnShort)) {
        giaTriLich = sched[k];
        break;
      }
    }
  }
  const val = String(giaTriLich || '').toLowerCase().trim();
  if (val.includes('off')) return false;

  const lichOffTuan = String(rider.lichOff || '').toLowerCase();
  const thuHienTai = todayInfo.dowVN === 0 ? 'chủ nhật' : `thứ ${todayInfo.dowVN + 1}`;
  if (lichOffTuan.includes(thuHienTai) && (lichOffTuan.includes(todayInfo.vnShort) || lichOffTuan.includes(todayInfo.vn))) {
    return false;
  }
  return true;
}

// Bộ nhớ đệm 45 giây cho TỔNG QUAN RD + 5 phút cho ACCOUNT_RIDER chống lỗi Quota 429 + singleflight + Pre-Gzip ETag
let cachedRiderDataResponse = null;
let cachedRiderDataPack = null;
let lastRiderDataFetchTime = 0;
let riderDataInFlight = null;
let cachedRiderExtraMap = null;
let lastRiderExtraFetchTime = 0;
let cachedFullLogFromLuuOff = [];
let cachedFullLogApiPack = null;
let lastFullLogApiTime = 0;

function expandDDMMRangeServer(startStr, endStr) {
  const [d1, m1] = String(startStr || '').split(/[\/\-]/).map(Number);
  const [d2, m2] = String(endStr || '').split(/[\/\-]/).map(Number);
  if (!d1 || !m1 || !d2 || !m2) return [];
  const year = new Date().getFullYear();
  const start = new Date(year, m1 - 1, d1);
  const end = new Date(m2 < m1 ? year + 1 : year, m2 - 1, d2);
  const out = [];
  let guard = 0;
  for (let dt = new Date(start); dt <= end && guard < 14; dt.setDate(dt.getDate() + 1), guard++) {
    out.push(`${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function tachDanhSachNgayFullTuChuoi(ngayNghiStr) {
  const raw = String(ngayNghiStr || '').trim();
  const dateMatches = raw.match(/\d{1,2}[\/\-]\d{1,2}/g) || [];
  if (dateMatches.length >= 2) {
    return expandDDMMRangeServer(dateMatches[0], dateMatches[1]);
  }
  return dateMatches.map(dm => {
    const p = dm.split(/[\/\-]/);
    return `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
  });
}

async function fetchRiderDataCached(force = false) {
  const now = Date.now();
  const age = now - lastRiderDataFetchTime;
  // STALE-WHILE-REVALIDATE (SWR): Nếu cache còn mới (<45s) trả ngay; nếu 45s..5 phút VẪN TRẢ NGAY <1ms từ RAM và tự nạp mới ngầm phía sau (300 user KHÔNG BAO GIỜ phải đợi!)
  if (!force && cachedRiderDataResponse && age < 300000) {
    if (!cachedRiderDataPack || cachedRiderDataPack.data !== cachedRiderDataResponse) {
      cachedRiderDataPack = buildJsonPack(cachedRiderDataResponse);
    }
    if (age >= 45000 && !riderDataInFlight) {
      fetchRiderDataCached(true).catch(() => {});
    }
    return cachedRiderDataPack;
  }
  if (!force && riderDataInFlight) {
    return riderDataInFlight;
  }

  const job = (async () => {
    const batchMain = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
      ranges: [
        "'TỔNG QUAN RD'!M1:ZZ",
        "'LƯU ĐIỀN OFF'!A2:K"
      ],
    });
    const values = batchMain.data.valueRanges?.[0]?.values || [];
    const offLogRows = batchMain.data.valueRanges?.[1]?.values || [];

    const expandDDMMRange = expandDDMMRangeServer;

    // Lập từ điển tra cứu Phân loại & Lí do OFF + Lịch đã duyệt LÀM FULL từ sheet LƯU ĐIỀN OFF
    const offLogMap = {};
    const fullLogMap = {};
    const luuOffFullEntries = [];
    offLogRows.forEach(lr => {
      const rId = (lr[2] || '').toString().trim();
      const colG = (lr[6] || '').toString().trim();
      if (!rId || !colG) return;

      const dateMatches = colG.match(/\d{1,2}[\/\-]\d{1,2}/g);
      if (!dateMatches || dateMatches.length === 0) return;

      const colGUpper = colG.toUpperCase();
      const rawLyDo = (lr[8] || '').toString().trim();
      const lyDoClean = (!rawLyDo || rawLyDo === '—' || rawLyDo === '-' || rawLyDo === '.') ? '' : rawLyDo;
      const nguoiDien = chuanHoaChuoiTenFte(lr[9] || '');
      const thoiGian = (lr[0] || '').toString().trim();

      // 1. Dòng ghi nhận đã duyệt LÀM FULL tuần (VD: "LÀM FULL (FULL (21/12 - 27/12))")
      if (colGUpper.includes('LÀM FULL') || colGUpper.startsWith('FULL')) {
        const expanded = dateMatches.length >= 2
          ? expandDDMMRange(dateMatches[0], dateMatches[1])
          : dateMatches.map(dm => {
              const p = dm.split(/[\/\-]/);
              return `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
            });
        if (expanded.length === 0) return;
        if (!fullLogMap[rId]) fullLogMap[rId] = {};
        const rangeStr = `${expanded[0]} - ${expanded[expanded.length - 1]}`;
        expanded.forEach(k => {
          fullLogMap[rId][k] = {
            weekDays: expanded,
            rangeStr,
            lyDo: lyDoClean || 'Đăng ký làm FULL tuần',
            nguoiDuyet: nguoiDien,
            thoiGian
          };
        });
        luuOffFullEntries.push({
          riderId: rId,
          riderName: String(lr[3] || '').trim(),
          ca: String(lr[4] || '').trim(),
          diaBan: String(lr[5] || '').trim(),
          rangeStr,
          weekDays: expanded,
          status: 'Đã duyệt',
          lyDo: lyDoClean || 'Đăng ký làm FULL tuần',
          nguoiDuyet: nguoiDien,
          thoiGianXuLy: thoiGian,
          timestamp: thoiGian,
          source: 'LUU_DIEN_OFF'
        });
        return;
      }

      if (colG.toLowerCase().includes('xóa') || colGUpper.startsWith('HỦY OFF')) {
        if (offLogMap[rId]) {
          dateMatches.forEach(dm => {
            const p = dm.split(/[\/\-]/);
            const k = `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
            delete offLogMap[rId][k];
          });
        }
        return;
      }

      const loaiRaw = colG.split('(')[0].trim();
      if (!offLogMap[rId]) offLogMap[rId] = {};
      dateMatches.forEach(dm => {
        const p = dm.split(/[\/\-]/);
        const k = `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
        const prev = offLogMap[rId][k] || {};
        offLogMap[rId][k] = {
          loai: loaiRaw || prev.loai || 'OFF',
          lyDo: lyDoClean || prev.lyDo || '',
          nguoiDien: nguoiDien || prev.nguoiDien || '',
          thoiGian: thoiGian || prev.thoiGian || ''
        };

        // Nếu Rider phát sinh đăng ký OFF (đột xuất hoặc thường) trong tuần đã đăng ký FULL -> xóa toàn bộ 7 ngày FULL của tuần đó
        if (fullLogMap[rId] && fullLogMap[rId][k]) {
          const weekToClear = fullLogMap[rId][k].weekDays || [k];
          weekToClear.forEach(wd => { delete fullLogMap[rId][wd]; });
        }
      });
    });

    // Bổ sung chéo từ DUYỆT OFF RIDER KV2 đã nạp RAM (cả đơn FULL lẫn đơn OFF PHÉP / OFF TUẦN / ĐỘT XUẤT đã duyệt để phân biệt chuẩn từng ngày!)
    if (Array.isArray(cachedXinOffRows) && cachedXinOffRows.length > 0) {
      cachedXinOffRows.forEach(xr => {
        const rId = String(xr[1] || '').trim();
        const ngayNghi = String(xr[3] || '').trim();
        const lyDo = String(xr[5] || '').trim();
        const hopLe = String(xr[6] || '').trim();
        const st = String(xr[7] || '').trim().toLowerCase();
        if (!rId || !st.includes('đã duyệt')) return;
        const nguoiDuyet = chuanHoaChuoiTenFte(xr[11] || '');
        const thoiGian = String(xr[12] || xr[0] || '').trim();
        const isFullRow = ngayNghi.toUpperCase().startsWith('FULL') || lyDo.toUpperCase().includes('[LÀM FULL]');
        if (isFullRow) {
          const expanded = tachDanhSachNgayFullTuChuoi(ngayNghi);
          if (expanded.length === 0) return;
          if (!fullLogMap[rId]) fullLogMap[rId] = {};
          const rangeStr = `${expanded[0]} - ${expanded[expanded.length - 1]}`;
          expanded.forEach(k => {
            if (!fullLogMap[rId][k]) {
              fullLogMap[rId][k] = {
                weekDays: expanded,
                rangeStr,
                lyDo: lyDo.replace(/^\[LÀM FULL\]\s*/i, '').trim() || 'Đăng ký làm FULL tuần',
                nguoiDuyet,
                thoiGian
              };
            }
          });
          return;
        }
        // Không ghi đè với đơn Hủy OFF
        const upNgay = ngayNghi.toUpperCase();
        const upLyDo = lyDo.toUpperCase();
        if (upNgay.includes('HỦY OFF') || upLyDo.includes('[LÀM BÙ')) return;
        const dmList = ngayNghi.match(/\d{1,2}[\/\-]\d{1,2}/g) || [];
        if (dmList.length === 0) return;

        const isOffPhepReq = upLyDo.includes('[OFF PHÉP]') || upLyDo.includes('[OFF PHEP]') || hopLe.toLowerCase().includes('off phép');
        const isOffPickReq = upLyDo.includes('[OFF PICK]');
        const isOffDeliReq = upLyDo.includes('[OFF DELI]');
        const isDxReq = hopLe.toLowerCase().includes('đột xuất') || upLyDo.includes('[OFF ĐỘT XUẤT]');
        const loaiChuan = isOffPhepReq
          ? 'OFF PHÉP'
          : (isOffPickReq ? 'OFF PICK' : (isOffDeliReq ? 'OFF DELI' : (isDxReq ? 'OFF đột xuất' : 'OFF Tuần')));
        const cleanLyDo = lyDo.replace(/\[(?:VƯỢT 1 NGÀY[^\]]*|TRÙNG SLOT[^\]]*|ĐÃ TÁCH ĐƠN[^\]]*|LÀM FULL|OFF[^\]]*)\]/gi, '').replace(/\s+/g, ' ').trim();
        if (!offLogMap[rId]) offLogMap[rId] = {};
        dmList.forEach(dm => {
          const p = dm.split(/[\/\-]/);
          const k = `${String(p[0]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}`;
          const prev = offLogMap[rId][k] || {};
          const prevUp = String(prev.loai || '').toUpperCase();
          const shouldUpgradeLoai = !prev.loai || prevUp === 'OFF' || (isOffPhepReq && !prevUp.includes('PHÉP') && !prevUp.includes('PHEP'));
          offLogMap[rId][k] = {
            loai: shouldUpgradeLoai ? loaiChuan : prev.loai,
            lyDo: prev.lyDo || cleanLyDo || '',
            nguoiDien: prev.nguoiDien || nguoiDuyet || '',
            thoiGian: prev.thoiGian || thoiGian || ''
          };
        });
      });
    }

    // Áp RAM overlay FULL tức thì (TTL 5 phút) để trạng thái Đã ĐK FULL hiện ngay < 1ms sau khi duyệt
    const nowFullOv = Date.now();
    for (const [fKey, fOv] of recentApprovedFullOverlay.entries()) {
      if (nowFullOv >= fOv.expiresAt) {
        recentApprovedFullOverlay.delete(fKey);
        continue;
      }
      if (!fullLogMap[fOv.riderId]) fullLogMap[fOv.riderId] = {};
      (fOv.weekDays || []).forEach(k => {
        fullLogMap[fOv.riderId][k] = {
          weekDays: fOv.weekDays,
          rangeStr: fOv.rangeStr,
          lyDo: fOv.lyDo || 'Đăng ký làm FULL tuần',
          nguoiDuyet: fOv.nguoiDuyet || '',
          thoiGian: fOv.thoiGian || ''
        };
      });
    }
    cachedFullLogFromLuuOff = luuOffFullEntries;


        // Đọc thêm thông tin cá nhân Rider (SĐT, Quận ở, Biển số xe) từ ACCOUNT_RIDER (cache RAM 5 phút)
    let riderExtraMap = cachedRiderExtraMap || {};
    if (!cachedRiderExtraMap || (Date.now() - lastRiderExtraFetchTime > 300000)) {
      try {
        const freshExtra = {};
        const resAccExtra = await sheets.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: "'ACCOUNT_RIDER'!A2:F",
        });
        (resAccExtra.data.values || []).forEach(ar => {
          const aId = (ar[0] || '').toString().trim();
          if (!aId) return;
          freshExtra[aId] = {
            phone: chuanHoaSdtVN(ar[3] || ''),
            quanO: (ar[4] || '').toString().trim(),
            bienSoXe: (ar[5] || '').toString().trim(),
          };
        });
        cachedRiderExtraMap = freshExtra;
        lastRiderExtraFetchTime = Date.now();
        riderExtraMap = freshExtra;
      } catch (e) {}
    }


    
    if (values.length < 3) {
      if (cachedRiderDataResponse) {
        if (!cachedRiderDataPack || cachedRiderDataPack.data !== cachedRiderDataResponse) {
          cachedRiderDataPack = buildJsonPack(cachedRiderDataResponse);
        }
        return cachedRiderDataPack;
      }
      return buildJsonPack({ riders: [], dateHeaders: [] });
    }

    // Tự động quét 30 dòng đầu để tìm đúng dòng chứa Ngày (Dòng 16 trên Sheet)
    let dateRowIdx = 1;
    let maxDates = 0;
    for (let r = 0; r < Math.min(30, values.length); r++) {
      let cnt = 0;
      const rowArr = values[r] || [];
      for (let c = 13; c < rowArr.length; c++) {
        const val = (rowArr[c] || '').toString().trim();
        if (/^\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?$/.test(val)) cnt++;
      }
      if (cnt > maxDates) {
        maxDates = cnt;
        dateRowIdx = r;
      }
    }

    const thuRowIdx = dateRowIdx > 0 ? dateRowIdx - 1 : 0;
    const rowThu = values[thuRowIdx] || [];
    const rowDate = values[dateRowIdx] || [];

    const dateHeaders = [];
    for (let c = 13; c < rowDate.length; c++) {
      const cellDate = (rowDate[c] || '').toString().trim();
      const cellThu = (rowThu[c] || '').toString().trim();
      if (cellDate && /^\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?$/.test(cellDate)) {
        dateHeaders.push({
          colIdx: c,
          thu: cellThu || '',
          date: cellDate,
        });
      }
    }

        let nhomColIdx = 11; // Cột X trên TỔNG QUAN RD (M=0 ... W=10, X=11)
    let noteColIdx = -1;
    const headerScanRows = [dateRowIdx, thuRowIdx, thuRowIdx > 0 ? thuRowIdx - 1 : 0];
    const maxHeaderCol = Math.min(20, Math.max(rowDate.length, rowThu.length));
    for (let c = 0; c < maxHeaderCol; c++) {
      const hTxt = headerScanRows
        .map(ri => (values[ri]?.[c] || '').toString().trim().toUpperCase())
        .find(t => t && !/^\d{1,2}[\/\-]\d{1,2}/.test(t)) || '';
      if (hTxt === 'NHÓM' || hTxt === 'NHOM') {
        nhomColIdx = c;
      } else if (hTxt === 'NOTE' || hTxt === 'GHI CHÚ' || hTxt === 'GHI CHU') {
        noteColIdx = c;
      }
    }



    const riders = [];
    for (let r = dateRowIdx + 1; r < values.length; r++) {
      const row = values[r];
      if (!row || !row[3] || !row[3].toString().trim()) continue; // Kiểm tra trực tiếp cột Mã ID (row[3] = Cột P)

      const rIdClean = (row[3] || '').toString().trim();
      const dailySchedule = {};
      dateHeaders.forEach(dh => {
        let cellVal = (row[dh.colIdx] || '').toString().trim();
        const mOv = dh.date.match(/^(\d{1,2})[\/\-](\d{1,2})/);
        if (mOv && rIdClean) {
          const ovKey = `${rIdClean}|${String(mOv[1]).padStart(2, '0')}/${String(mOv[2]).padStart(2, '0')}`;
          const ov = recentApprovedOffOverlay.get(ovKey);
          if (ov) {
            if (Date.now() < ov.expiresAt) cellVal = ov.val;
            else recentApprovedOffOverlay.delete(ovKey);
          }
        }
        dailySchedule[dh.date] = cellVal;
      });

      let rawQuanDeli = (row[8] || '').toString().trim();
      if (rawQuanDeli.toUpperCase() === 'BACKUP') rawQuanDeli = 'BK';
      const rawPhuongDeli = (row[9] || '').toString().trim();
      const isBackup = rawQuanDeli.toUpperCase().includes('BK') || rawPhuongDeli.toUpperCase().includes('BACKUP');
      const rawZoneDeli = (row[10] || '').toString().trim();
      const hasNoteCol = /^\d+$/.test((row[12] || '').toString().trim());
      const extraInfo = riderExtraMap[rIdClean] || {};
      const rawNhomColX = (row[nhomColIdx] || '').toString().trim();
      const hasTongOffColZ = /^\d+$/.test((row[13] || '').toString().trim());
      const tongOffFinal = hasTongOffColZ ? (row[13] || '0') : (hasNoteCol ? (row[12] || '0') : (row[11] || '0'));
      const lichOffFinal = hasTongOffColZ ? (row[14] || '') : (hasNoteCol ? (row[13] || '') : (row[12] || ''));

      // Đối chiếu chéo với lịch trên TỔNG QUAN RD: nếu tuần nào có bất kỳ 1 ngày OFF -> xóa sạch cả 7 ngày FULL của tuần đó
      const offDDMMSet = new Set();
      dateHeaders.forEach(dh => {
        if (String(dailySchedule[dh.date] || '').toLowerCase().includes('off')) {
          const m = dh.date.match(/^(\d{1,2})[\/\-](\d{1,2})/);
          if (m) offDDMMSet.add(`${String(m[1]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}`);
        }
      });
      const approvedFullDays = {};
      const rawFullRd = fullLogMap[rIdClean] || {};
      Object.keys(rawFullRd).forEach(k => {
        const fInfo = rawFullRd[k];
        const wDays = Array.isArray(fInfo.weekDays) && fInfo.weekDays.length > 0 ? fInfo.weekDays : [k];
        if (!wDays.some(d => offDDMMSet.has(d))) {
          approvedFullDays[k] = {
            rangeStr: fInfo.rangeStr || '',
            lyDo: fInfo.lyDo || '',
            nguoiDuyet: fInfo.nguoiDuyet || '',
            thoiGian: fInfo.thoiGian || ''
          };
        }
      });


      riders.push({
        khuVuc: row[0] || '',
        quanO: extraInfo.quanO || (row[1] || '').toString().trim(),
        phone: extraInfo.phone || '',
        bienSoXe: extraInfo.bienSoXe || '',
        ca: (row[2] || '').toString().trim(),
        id: (row[3] || '').toString().trim(),
        name: (row[4] || '').toString().trim(),
        ten: (row[4] || '').toString().trim(),
        quanPick: row[5] || '',
        phuongPick: row[6] || '',
        tuyenPick: row[7] || '',
        quanDeli: rawQuanDeli,
        quan: rawQuanDeli,
        phuongDeli: rawPhuongDeli,
        zoneDeli: rawZoneDeli,
                note: noteColIdx !== -1 ? (row[noteColIdx] || '').toString().trim() : (hasNoteCol ? (row[11] || '').toString().trim() : ''),

        isBackup: isBackup,
        isBK: isBackup,
        nhom: rawZoneDeli,
        nhomOff: rawNhomColX,
        tongOff: tongOffFinal,
        lichOff: lichOffFinal,
        dailySchedule: dailySchedule,
        offDetails: offLogMap[rIdClean] || {},
        approvedFullDays: approvedFullDays,

         

      });
    }

    cachedRiderDataResponse = { riders, dateHeaders };
    cachedRiderDataPack = buildJsonPack(cachedRiderDataResponse);
    lastRiderDataFetchTime = Date.now();
    return cachedRiderDataPack;
  })().finally(() => {
    riderDataInFlight = null;
  });

  if (!force) riderDataInFlight = job;
  return job;
}

// ================= TÀI KHOẢN RIDER GIẢ (SANDBOX TEST 6 CHẾ ĐỘ — KHÔNG GHI RÁC GOOGLE SHEETS THẬT) =================
const DEMO_RIDER_ID = '999999';
const DEMO_RIDER_PASS = 'test1234';
const DEMO_RIDER_NAME = 'TRẦN QUỐC TEST (ACC DEMO)';

const DEMO_RIDER_MODE_LIST = [
  {
    key: 'RIDER_THUONG',
    shortLabel: 'Rider Tuyến',
    icon: '🏍️',
    title: 'Rider Tuyến (Bình thường)',
    desc: 'COT 1 • Q2 P.An Phú • 2 đơn tồn (<3 xanh nhấp nháy) • 1 ngày OFF tuần • Đủ hồ sơ'
  },
  {
    key: 'RIDER_CANH_BAO',
    shortLabel: 'Tồn cao + HV + Thiếu HS',
    icon: '🚨',
    title: 'Rider Tồn cao + Đơn HV + Thiếu hồ sơ',
    desc: 'COT 2 • Q7 P.Tân Hưng • 5 đơn (2 HV cần quét) • Hôm nay OFF có BK gánh • Thiếu SĐT/BSX'
  },
  {
    key: 'BK_CHUA_XEP',
    shortLabel: 'BK Chưa xếp tuyến',
    icon: '🛡️',
    title: 'Backup (Chưa xếp tuyến)',
    desc: 'COT 1 • BK Lấy hàng 7H • Chưa được điều phối gán tuyến nào hôm nay'
  },
  {
    key: 'BK_XEP_DELI',
    shortLabel: 'BK Xếp 1 tuyến Deli',
    icon: '🚚',
    title: 'Backup (Đã xếp 1 tuyến Deli + Hub trả)',
    desc: 'COT 1 • BK thế tuyến DELI Q2 • Hiện Mã Zone + Hub Trả Hàng + 3 đơn tồn (1 HV)'
  },
  {
    key: 'BK_XEP_KEP',
    shortLabel: 'BK Xếp kép Pick+2 Deli',
    icon: '⚡',
    title: 'Backup (Xếp kép PICK + 2 tuyến DELI)',
    desc: 'COT 2 • BK Lấy hàng 11H • Gánh kép 1 tuyến PICK + 2 tuyến DELI (Q2 & Q7) • 5 đơn tồn (2 HV)'
  },
  {
    key: 'BK_BINH_THANH',
    shortLabel: 'BK Bình Thạnh (Đã xếp)',
    icon: '📍',
    title: 'Backup Bình Thạnh (Đã xếp tuyến BT)',
    desc: 'COT 1 • BK Bình Thạnh Lấy hàng 7H • Xếp 1 tuyến DELI Bình Thạnh • 1 đơn tồn (<3 xanh)'
  }
];

function createDefaultDemoRequests() {
  return [
    {
      rowIndex: 99001,
      requestId: 'DEMO_REQ_1',
      timestamp: '09:15:00 18/12/2026',
      riderId: DEMO_RIDER_ID,
      riderName: DEMO_RIDER_NAME,
      ngayNghi: '25/12',
      tongNgay: '1 ngày',
      lyDo: '[OFF] Đơn mẫu đang chờ duyệt (bấm Sửa đơn để test)',
      hopLe: 'Hợp lệ (>= 3 ngày)',
      trangThai: 'Chờ duyệt',
      hinhAnh: '',
      lyDoTuChoi: '',
      nguoiDuyet: '',
      thoiGianXuLy: '',
      yeuCauBoSung: ''
    },
    {
      rowIndex: 99002,
      requestId: 'DEMO_REQ_2',
      timestamp: '10:30:00 14/12/2026',
      riderId: DEMO_RIDER_ID,
      riderName: DEMO_RIDER_NAME,
      ngayNghi: '24/12',
      tongNgay: '1 ngày',
      lyDo: '[OFF] Đơn mẫu đã được duyệt',
      hopLe: 'Hợp lệ (>= 3 ngày)',
      trangThai: 'Đã duyệt',
      hinhAnh: '',
      lyDoTuChoi: '',
      nguoiDuyet: 'Minh Tuấn',
      thoiGianXuLy: '11:05:00 14/12/2026',
      yeuCauBoSung: ''
    },
    {
      rowIndex: 99003,
      requestId: 'DEMO_REQ_3',
      timestamp: '15:50:00 19/12/2026',
      riderId: DEMO_RIDER_ID,
      riderName: DEMO_RIDER_NAME,
      ngayNghi: '31/12',
      tongNgay: '1 ngày',
      lyDo: '[OFF] Đơn mẫu bị từ chối để test hiển thị 1 ô lí do',
      hopLe: 'Hợp lệ (>= 3 ngày)',
      trangThai: 'Từ chối',
      hinhAnh: '',
      lyDoTuChoi: 'Nhóm đã đủ số lượng OFF trong ngày, vui lòng chọn ngày khác nhé!',
      nguoiDuyet: 'Ngọc Lan',
      thoiGianXuLy: '16:10:00 19/12/2026',
      yeuCauBoSung: ''
    },
    {
      rowIndex: 99004,
      requestId: 'DEMO_REQ_4',
      timestamp: '08:20:00 20/12/2026',
      riderId: DEMO_RIDER_ID,
      riderName: DEMO_RIDER_NAME,
      ngayNghi: '28/12',
      tongNgay: '1 ngày',
      lyDo: '[OFF PHÉP] Nghỉ phép năm có việc gia đình',
      hopLe: 'Hợp lệ (>= 3 ngày)',
      trangThai: 'Yêu cầu bổ sung',
      hinhAnh: '',
      lyDoTuChoi: '',
      nguoiDuyet: 'Phúc Anh',
      thoiGianXuLy: '09:05:00 20/12/2026',
      yeuCauBoSung: 'Vui lòng bổ sung ảnh chụp màn hình App đã đăng ký phép năm và ghi rõ lý do cụ thể nhé!'
    }
  ];
}

const demoRiderSandbox = {
  mode: 'RIDER_THUONG',
  phone: '0909999999',
  quanO: 'Quận 2',
  bienSoXe: '59T1-999.99',
  savedPhone: '0909999999',
  savedQuanO: 'Quận 2',
  savedBienSoXe: '59T1-999.99',
  nextRowIdx: 99005,
  nextEventSeq: 1,
  requests: createDefaultDemoRequests(),
  activityLog: [],
  feedbacks: [],
  forgotRequests: [],
  broadcastReads: {},
  swapRequests: [],
  issuedDemoCodes: [],
  ghqdOrders: [
    {
      orderId: 'VN269999DEMO01HV',
      zoneId: 'Z2.02.AK.01',
      wardName: 'Phường An Khánh',
      driverId: DEMO_RIDER_ID,
      driverName: DEMO_RIDER_NAME,
      deliveringTime: '2026-12-25 13:20:00',
      onHoldTime: '2026-12-25 19:15:00',
      onHoldReason: '172 - Người nhận từ chối nhận hàng',
      onHoldReasonCode: '172',
      onHoldReasonText: 'Người nhận từ chối nhận hàng',
      onHoldReasonDisplay: '172 - Người nhận từ chối nhận hàng',
      highValue: 'YES',
      status22h: 'OnHold',
      ngayChot: '26/12/2026',
      recheckStatus: 'OnHold',
      recheckResult: '⚠️ Vẫn GHQĐ (OnHold)',
      recheckTime: '2026-12-26 12:00:35',
      stillGhqd: true,
      noteFte: '',
      noteBy: '',
      riderExplain: '',
      riderExplainAt: '',
      isDemo: true
    },
    {
      orderId: 'VN269999DEMO02',
      zoneId: 'Z2.02.AK.01',
      wardName: 'Phường An Khánh',
      driverId: DEMO_RIDER_ID,
      driverName: DEMO_RIDER_NAME,
      deliveringTime: '2026-12-25 16:40:00',
      onHoldTime: '2026-12-25 20:50:00',
      onHoldReason: '185 - Không giao kịp',
      onHoldReasonCode: '185',
      onHoldReasonText: 'Không giao kịp',
      onHoldReasonDisplay: '185 - Không giao kịp',
      highValue: 'NO',
      status22h: 'OnHold',
      ngayChot: '26/12/2026',
      recheckStatus: 'OnHold',
      recheckResult: '⚠️ Vẫn GHQĐ (OnHold)',
      recheckTime: '2026-12-26 12:00:35',
      stillGhqd: true,
      noteFte: '',
      noteBy: '',
      riderExplain: '',
      riderExplainAt: '',
      isDemo: true
    }
  ],
  approvedDates: {} // dd/mm -> 'OFF' | 'OFF đột xuất' | ''
};

function isDemoRiderId(id) {
  return String(id || '').trim() === DEMO_RIDER_ID;
}

function recordDemoSandboxEvent({ category, title, summary, payload = {}, imageBase64 = '', linkedRequestId = '', actor = 'RIDER_DEMO' }) {
  const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const ev = {
    id: `DEMO_EV_${Date.now()}_${demoRiderSandbox.nextEventSeq++}`,
    timestamp: tsVN,
    createdAtMs: Date.now(),
    category: String(category || 'KHAC').toUpperCase(),
    title: String(title || 'Thao tác Acc Demo').trim(),
    summary: String(summary || '').trim(),
    mode: demoRiderSandbox.mode || 'RIDER_THUONG',
    actor,
    status: 'OK',
    payload: payload || {},
    hasImage: Boolean(imageBase64 && String(imageBase64).length > 50),
    imageBase64: imageBase64 ? String(imageBase64).slice(0, 60000) : '',
    linkedRequestId: String(linkedRequestId || '').trim(),
    readByAdmin: actor === 'SUPER_ADMIN'
  };
  demoRiderSandbox.activityLog.unshift(ev);
  if (demoRiderSandbox.activityLog.length > 120) {
    demoRiderSandbox.activityLog.length = 120;
  }
  return ev;
}

function applyDemoApprovedDatesToSchedule(dailySchedule, dateHeaders = []) {
  const map = demoRiderSandbox.approvedDates || {};
  Object.keys(map).forEach(ddmm => {
    const val = map[ddmm];
    const hitDh = (dateHeaders || []).find(d => String(d.date || '').startsWith(ddmm));
    dailySchedule[hitDh ? hitDh.date : ddmm] = val;
  });
  return dailySchedule;
}

function processDemoRequestAction({ rowIndex, requestId, newStatus, fteName, lyDoTuChoi = '', yeuCauBoSung = '' }) {
  const targetDemo = demoRiderSandbox.requests.find(r =>
    (requestId && String(r.requestId) === String(requestId)) ||
    (rowIndex && Number(r.rowIndex) === Number(rowIndex))
  );
  if (!targetDemo) {
    return { status: 404, body: { success: false, message: '[TEST DEMO] Không tìm thấy đơn Acc Demo cần xử lý!' } };
  }
  const nowTs = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  targetDemo.trangThai = newStatus;
  targetDemo.nguoiDuyet = fteName;
  targetDemo.thoiGianXuLy = nowTs;
  targetDemo.lyDoTuChoi = newStatus === 'Từ chối' ? lyDoTuChoi : '';
  if (newStatus === 'Yêu cầu bổ sung') {
    targetDemo.yeuCauBoSung = yeuCauBoSung;
  }

  // Nếu Super Admin DUYỆT đơn Acc Demo -> cập nhật ngay vào lịch OFF Sandbox của Acc Demo (KHÔNG chạm Google Sheets thật!)
  if (newStatus === 'Đã duyệt') {
    const lyDoGoc = String(targetDemo.lyDo || '');
    const mDoiNgay = lyDoGoc.match(/\[ĐỔI NGÀY OFF:\s*Hủy\s*(\d{1,2}\/\d{1,2})\s*(?:→|->)\s*Đổi sang\s*(\d{1,2}\/\d{1,2})\]/i);
    const mLamBu = lyDoGoc.match(/\[LÀM BÙ\s*\/\s*HỦY OFF:\s*(\d{1,2}\/\d{1,2})\]/i);
    if (mDoiNgay) {
      demoRiderSandbox.approvedDates[chuanHoaNgayDDMM(mDoiNgay[1])] = '';
      demoRiderSandbox.approvedDates[chuanHoaNgayDDMM(mDoiNgay[2])] = 'OFF';
    } else if (mLamBu) {
      demoRiderSandbox.approvedDates[chuanHoaNgayDDMM(mLamBu[1])] = '';
    } else if (!String(targetDemo.ngayNghi || '').toUpperCase().startsWith('FULL')) {
      const dates = tachChuoiNgayNghi(targetDemo.ngayNghi || '');
      const isDx = String(targetDemo.hopLe || '').toLowerCase().includes('đột xuất');
      dates.forEach(d => {
        demoRiderSandbox.approvedDates[d] = isDx ? 'OFF đột xuất' : 'OFF';
      });
    }
  }

  recordDemoSandboxEvent({
    category: 'XIN_OFF',
    actor: 'SUPER_ADMIN',
    title: `Super Admin đã ${newStatus.toUpperCase()} đơn Acc Demo`,
    summary: `Ngày: ${targetDemo.ngayNghi} • Người xử lý: ${fteName}${newStatus === 'Từ chối' && lyDoTuChoi ? ` • Lí do: ${lyDoTuChoi}` : ''}${newStatus === 'Yêu cầu bổ sung' && yeuCauBoSung ? ` • Yêu cầu: ${yeuCauBoSung}` : ''}`,
    payload: {
      requestId: targetDemo.requestId,
      rowIndex: targetDemo.rowIndex,
      ngayNghi: targetDemo.ngayNghi,
      newStatus,
      fteName,
      lyDoTuChoi,
      yeuCauBoSung
    },
    linkedRequestId: targetDemo.requestId
  });

  // Gửi Push thật về thiết bị đang đăng nhập Acc Demo 999999 để test luôn thông báo đẩy 2 chiều!
  const pushPayload = newStatus === 'Đã duyệt'
    ? { title: '🧪 [TEST DEMO] Đơn xin OFF đã được DUYỆT', body: `Đơn nghỉ ngày ${targetDemo.ngayNghi} (Acc Demo) đã được ${fteName} DUYỆT.`, url: '/' }
    : (newStatus === 'Từ chối'
        ? { title: '🧪 [TEST DEMO] Đơn xin OFF bị TỪ CHỐI', body: `Đơn ngày ${targetDemo.ngayNghi} bị ${fteName} TỪ CHỐI${lyDoTuChoi ? `: ${lyDoTuChoi}` : ''}.`, url: '/' }
        : { title: '🧪 [TEST DEMO] Đơn xin OFF cần BỔ SUNG', body: `${fteName} yêu cầu bổ sung cho đơn ${targetDemo.ngayNghi}: ${yeuCauBoSung}`, url: '/' });
  guiThongBaoPushHaiChieu('RIDER', DEMO_RIDER_ID, pushPayload);

  return {
    status: 200,
    body: {
      success: true,
      isDemo: true,
      rowIndex: targetDemo.rowIndex,
      requestId: targetDemo.requestId,
      newStatus,
      nguoiDuyet: fteName,
      thoiGianXuLy: nowTs,
      message: `🧪 [TEST DEMO] Đã cập nhật [${newStatus}] cho đơn ${targetDemo.ngayNghi} của Acc Demo (đã đồng bộ ngược sang màn hình Acc 999999, KHÔNG ghi lên Sheet thật)!`
    }
  };
}

function getDemoModeInfo(modeKey) {
  return DEMO_RIDER_MODE_LIST.find(m => m.key === modeKey) || DEMO_RIDER_MODE_LIST[0];
}

function setDemoRiderMode(nextMode, doReset = false) {
  if (doReset) {
    demoRiderSandbox.mode = 'RIDER_THUONG';
    demoRiderSandbox.savedPhone = '0909999999';
    demoRiderSandbox.savedQuanO = 'Quận 2';
    demoRiderSandbox.savedBienSoXe = '59T1-999.99';
    demoRiderSandbox.phone = '0909999999';
    demoRiderSandbox.quanO = 'Quận 2';
    demoRiderSandbox.bienSoXe = '59T1-999.99';
    demoRiderSandbox.nextRowIdx = 99005;
    demoRiderSandbox.requests = createDefaultDemoRequests();
    demoRiderSandbox.approvedDates = {};
    return getDemoModeInfo(demoRiderSandbox.mode);
  }
  const valid = DEMO_RIDER_MODE_LIST.find(m => m.key === String(nextMode || '').trim().toUpperCase());
  if (!valid) return null;

  // Nếu đang ở chế độ khác và có thông tin hợp lệ -> lưu giữ để khôi phục khi rời chế độ thiếu hồ sơ
  if (demoRiderSandbox.mode !== 'RIDER_CANH_BAO') {
    if (demoRiderSandbox.phone) demoRiderSandbox.savedPhone = demoRiderSandbox.phone;
    if (demoRiderSandbox.quanO) demoRiderSandbox.savedQuanO = demoRiderSandbox.quanO;
    if (demoRiderSandbox.bienSoXe) demoRiderSandbox.savedBienSoXe = demoRiderSandbox.bienSoXe;
  }

  demoRiderSandbox.mode = valid.key;
  if (valid.key === 'RIDER_CANH_BAO') {
    demoRiderSandbox.phone = '';
    demoRiderSandbox.quanO = '';
    demoRiderSandbox.bienSoXe = '';
  } else {
    demoRiderSandbox.phone = demoRiderSandbox.savedPhone || '0909999999';
    demoRiderSandbox.quanO = demoRiderSandbox.savedQuanO || 'Quận 2';
    demoRiderSandbox.bienSoXe = demoRiderSandbox.savedBienSoXe || '59T1-999.99';
  }
  return valid;
}

// Trích xuất mã Zone/Phường thật từ danh sách KV2 (ẩn toàn bộ tên/SĐT thật) để tự động tra ra Hub Trả Hàng thật trên HUB TO HUB
function resolveDemoZoneSamples(allRiders = []) {
  const pickDistrictSample = (quanKey, fallback) => {
    const found = (allRiders || []).find(r => {
      if (!r || r.isBackup) return false;
      const q = boDauChuanServer(r.quanDeli);
      const z = String(r.zoneDeli || r.nhom || '').trim();
      const p = String(r.phuongDeli || '').trim();
      return q.includes(quanKey) && z && z !== '-' && p && p !== '-';
    });
    if (!found) return fallback;
    const firstZone = String(found.zoneDeli || found.nhom || '').split(/[,;\n/|]+/).map(s => s.trim()).filter(Boolean)[0] || fallback.zoneDeli;
    return {
      quanDeli: found.quanDeli || fallback.quanDeli,
      phuongDeli: found.phuongDeli || fallback.phuongDeli,
      zoneDeli: firstZone,
      nhomOff: chuanHoaTenNhomServer(found) || fallback.nhomOff
    };
  };

  return {
    q2: pickDistrictSample('quan 2', { quanDeli: 'Quận 2', phuongDeli: 'An Phú', zoneDeli: 'Z2.02.AK.03', nhomOff: 'Quận 2 - COT 1 - AK' }),
    q7: pickDistrictSample('quan 7', { quanDeli: 'Quận 7', phuongDeli: 'Tân Hưng', zoneDeli: 'Z2.07.TH.02', nhomOff: 'Quận 7 - COT 2 - TH' }),
    bt: pickDistrictSample('binh thanh', { quanDeli: 'Bình Thạnh', phuongDeli: '25', zoneDeli: 'Z2.BT.25.01', nhomOff: 'Bình Thạnh - COT 1 - P.25' })
  };
}

function buildDemoRiderObject(dateHeaders = [], allRiders = []) {
  const mode = demoRiderSandbox.mode || 'RIDER_THUONG';
  const samples = resolveDemoZoneSamples(allRiders);
  const dailySchedule = {};
  const todayVN = getTodayVNDateObj();
  const todayDdmm = `${String(todayVN.getDate()).padStart(2, '0')}/${String(todayVN.getMonth() + 1).padStart(2, '0')}`;
  const wk = layKhungTuanMonSun(todayVN);
  const thu5 = new Date(wk.mon.getFullYear(), wk.mon.getMonth(), wk.mon.getDate() + 3);
  const thu5Ddmm = `${String(thu5.getDate()).padStart(2, '0')}/${String(thu5.getMonth() + 1).padStart(2, '0')}`;
  const hitTodayDh = (dateHeaders || []).find(d => String(d.date || '').startsWith(todayDdmm));
  const hitThu5Dh = (dateHeaders || []).find(d => String(d.date || '').startsWith(thu5Ddmm));

  const base = {
    id: DEMO_RIDER_ID,
    name: DEMO_RIDER_NAME,
    phone: demoRiderSandbox.phone,
    quanO: demoRiderSandbox.quanO,
    bienSoXe: demoRiderSandbox.bienSoXe,
    offDetails: {},
    isDemo: true,
    demoMode: mode
  };

  if (mode === 'RIDER_CANH_BAO') {
    dailySchedule[hitTodayDh ? hitTodayDh.date : todayDdmm] = 'OFF';
    applyDemoApprovedDatesToSchedule(dailySchedule, dateHeaders);
    return {
      ...base,
      ca: 'COT 2',
      quanPick: samples.q7.quanDeli,
      phuongPick: samples.q7.phuongDeli,
      tuyenPick: 'PK-Q7-DEMO',
      quanDeli: samples.q7.quanDeli,
      phuongDeli: samples.q7.phuongDeli,
      zoneDeli: samples.q7.zoneDeli,
      nhom: samples.q7.zoneDeli,
      nhomOff: samples.q7.nhomOff,
      isBackup: false,
      isBK: false,
      dailySchedule
    };
  }

  if (mode === 'BK_CHUA_XEP' || mode === 'BK_XEP_DELI') {
    dailySchedule[hitThu5Dh ? hitThu5Dh.date : thu5Ddmm] = 'OFF';
    applyDemoApprovedDatesToSchedule(dailySchedule, dateHeaders);
    return {
      ...base,
      ca: 'COT 1',
      quanPick: '',
      phuongPick: '',
      tuyenPick: '',
      quanDeli: 'BK',
      phuongDeli: 'BACKUP',
      zoneDeli: 'BACKUP',
      nhom: 'BACKUP',
      nhomOff: 'BK - COT 1',
      isBackup: true,
      isBK: true,
      dailySchedule
    };
  }

  if (mode === 'BK_XEP_KEP') {
    // Full tuần (0 OFF) để test luôn hiệu ứng "Đi làm Full (0 OFF)" màu xanh
    applyDemoApprovedDatesToSchedule(dailySchedule, dateHeaders);
    return {
      ...base,
      ca: 'COT 2',
      quanPick: '',
      phuongPick: '',
      tuyenPick: '',
      quanDeli: 'BK',
      phuongDeli: 'BACKUP',
      zoneDeli: 'BACKUP',
      nhom: 'BACKUP',
      nhomOff: 'BK - COT 2',
      isBackup: true,
      isBK: true,
      dailySchedule
    };
  }

  if (mode === 'BK_BINH_THANH') {
    dailySchedule[hitThu5Dh ? hitThu5Dh.date : thu5Ddmm] = 'OFF';
    applyDemoApprovedDatesToSchedule(dailySchedule, dateHeaders);
    return {
      ...base,
      ca: 'COT 1',
      quanPick: '',
      phuongPick: '',
      tuyenPick: '',
      quanDeli: 'Bình Thạnh',
      phuongDeli: 'BACKUP',
      zoneDeli: 'BACKUP',
      nhom: 'BACKUP',
      nhomOff: 'Bình Thạnh - COT 1 - BK',
      isBackup: true,
      isBK: true,
      dailySchedule
    };
  }

  // Mặc định: RIDER_THUONG
  dailySchedule[hitThu5Dh ? hitThu5Dh.date : thu5Ddmm] = 'OFF';
  applyDemoApprovedDatesToSchedule(dailySchedule, dateHeaders);
  return {
    ...base,
    ca: 'COT 1',
    quanPick: samples.q2.quanDeli,
    phuongPick: samples.q2.phuongDeli,
    tuyenPick: 'PK-Q2-DEMO',
    quanDeli: samples.q2.quanDeli,
    phuongDeli: samples.q2.phuongDeli,
    zoneDeli: samples.q2.zoneDeli,
    nhom: samples.q2.zoneDeli,
    nhomOff: samples.q2.nhomOff,
    isBackup: false,
    isBK: false,
    dailySchedule
  };
}

// Tạo các Rider gốc giả (dùng Zone/Phường thật để tra Hub Trả Hàng, không lộ PII ai) & dữ liệu ghép tuyến Backup sandbox
function buildDemoContextExtras(dateHeaders = [], allRiders = []) {
  const mode = demoRiderSandbox.mode || 'RIDER_THUONG';
  const samples = resolveDemoZoneSamples(allRiders);
  const todayVN = getTodayVNDateObj();
  const todayDdmm = `${String(todayVN.getDate()).padStart(2, '0')}/${String(todayVN.getMonth() + 1).padStart(2, '0')}`;
  const hitTodayDh = (dateHeaders || []).find(d => String(d.date || '').startsWith(todayDdmm));
  const offTodayMap = {};
  offTodayMap[hitTodayDh ? hitTodayDh.date : todayDdmm] = 'OFF';

  const makeMockRd = (id, name, ca, sp, isOffToday = true, isBkFlag = false) => ({
    id,
    name,
    ca,
    quanPick: sp.quanDeli,
    phuongPick: sp.phuongDeli,
    tuyenPick: '',
    quanDeli: isBkFlag ? 'BK' : sp.quanDeli,
    phuongDeli: isBkFlag ? 'BACKUP' : sp.phuongDeli,
    zoneDeli: isBkFlag ? 'BACKUP' : sp.zoneDeli,
    nhom: isBkFlag ? 'BACKUP' : sp.zoneDeli,
    nhomOff: isBkFlag ? `BK - ${ca}` : sp.nhomOff,
    phone: '',
    quanO: '',
    bienSoXe: '',
    isBackup: isBkFlag,
    isBK: isBkFlag,
    dailySchedule: isOffToday ? { ...offTodayMap } : {},
    offDetails: {}
  });

  const rdGocQ2 = makeMockRd('990101', 'NGUYỄN VĂN MẪU (Q2)', 'COT 1', samples.q2, true, false);
  const rdGocQ7 = makeMockRd('990102', 'LÊ THỊ MẪU (Q7)', 'COT 2', samples.q7, true, false);
  const rdGocBT = makeMockRd('990103', 'PHẠM VĂN MẪU (BT)', 'COT 1', samples.bt, true, false);
  const bkSupport = makeMockRd('990888', 'TRẦN VĂN BACKUP MẪU', 'COT 1', samples.q2, false, true);

  let extraRiders = [];
  let deliAssignments = [];
  let pickAssignments = [];
  let demoOrders = [];

  const mkOrder = (idx, sp, loaiHang, isHv) => ({
    shipmentId: `SPXVN999DEMO0${idx}`,
    zoneId: sp.zoneDeli,
    idRd: DEMO_RIDER_ID,
    tenRd: DEMO_RIDER_NAME,
    receivedTime: '07:30',
    quan: sp.quanDeli,
    phuong: sp.phuongDeli,
    loaiHang,
    isHv: isHv ? 'Yes' : 'No'
  });

  if (mode === 'RIDER_THUONG') {
    extraRiders = [rdGocQ2, bkSupport];
    deliAssignments = [{
      idBk: bkSupport.id,
      tenBk: bkSupport.name,
      routes: [`${samples.q2.quanDeli} (P.${samples.q2.phuongDeli})`],
      originalIds: [rdGocQ2.id],
      items: [{ idGoc: rdGocQ2.id, tenGoc: rdGocQ2.name, tuyenGan: `${samples.q2.quanDeli} (P.${samples.q2.phuongDeli})`, nguoiGan: 'Admin Demo', thoiGian: '07:15' }],
      nguoiGan: 'Admin Demo'
    }];
    demoOrders = [
      mkOrder(1, samples.q2, 'MP', false),
      mkOrder(2, samples.q2, 'WH', false)
    ];
  } else if (mode === 'RIDER_CANH_BAO') {
    extraRiders = [bkSupport];
    deliAssignments = [{
      idBk: bkSupport.id,
      tenBk: bkSupport.name,
      routes: [`${samples.q7.quanDeli} (P.${samples.q7.phuongDeli})`],
      originalIds: [DEMO_RIDER_ID],
      items: [{ idGoc: DEMO_RIDER_ID, tenGoc: DEMO_RIDER_NAME, tuyenGan: `${samples.q7.quanDeli} (P.${samples.q7.phuongDeli})`, nguoiGan: 'Admin Demo', thoiGian: '07:10' }],
      nguoiGan: 'Admin Demo'
    }];
    demoOrders = [
      mkOrder(1, samples.q7, 'MP', true),
      mkOrder(2, samples.q7, 'MP', true),
      mkOrder(3, samples.q7, 'MP', false),
      mkOrder(4, samples.q7, 'WH', false),
      mkOrder(5, samples.q7, 'WH', false)
    ];
  } else if (mode === 'BK_CHUA_XEP') {
    extraRiders = [];
    deliAssignments = [];
    pickAssignments = [];
    demoOrders = [];
  } else if (mode === 'BK_XEP_DELI') {
    extraRiders = [rdGocQ2];
    const rtQ2 = `${samples.q2.quanDeli} (P.${samples.q2.phuongDeli})`;
    deliAssignments = [{
      idBk: DEMO_RIDER_ID,
      tenBk: DEMO_RIDER_NAME,
      routes: [rtQ2],
      originalIds: [rdGocQ2.id],
      items: [{ idGoc: rdGocQ2.id, tenGoc: rdGocQ2.name, tuyenGan: rtQ2, nguoiGan: 'Điều phối KV2', thoiGian: '07:05' }],
      nguoiGan: 'Điều phối KV2'
    }];
    demoOrders = [
      mkOrder(1, samples.q2, 'MP', true),
      mkOrder(2, samples.q2, 'MP', false),
      mkOrder(3, samples.q2, 'WH', false)
    ];
  } else if (mode === 'BK_XEP_KEP') {
    extraRiders = [rdGocQ2, rdGocQ7];
    const rtQ2 = `${samples.q2.quanDeli} (P.${samples.q2.phuongDeli})`;
    const rtQ7 = `${samples.q7.quanDeli} (P.${samples.q7.phuongDeli})`;
    pickAssignments = [{
      idBk: DEMO_RIDER_ID,
      tenBk: DEMO_RIDER_NAME,
      routes: [`Pick ${rtQ7}`],
      originalIds: [rdGocQ7.id],
      items: [{ idGoc: rdGocQ7.id, tenGoc: rdGocQ7.name, tuyenGan: rtQ7, nguoiGan: 'Điều phối KV2', thoiGian: '10:30' }],
      nguoiGan: 'Điều phối KV2'
    }];
    deliAssignments = [{
      idBk: DEMO_RIDER_ID,
      tenBk: DEMO_RIDER_NAME,
      routes: [rtQ2, rtQ7],
      originalIds: [rdGocQ2.id, rdGocQ7.id],
      items: [
        { idGoc: rdGocQ2.id, tenGoc: rdGocQ2.name, tuyenGan: rtQ2, nguoiGan: 'Điều phối KV2', thoiGian: '10:35' },
        { idGoc: rdGocQ7.id, tenGoc: rdGocQ7.name, tuyenGan: rtQ7, nguoiGan: 'Điều phối KV2', thoiGian: '10:36' }
      ],
      nguoiGan: 'Điều phối KV2'
    }];
    demoOrders = [
      mkOrder(1, samples.q2, 'MP', true),
      mkOrder(2, samples.q2, 'WH', false),
      mkOrder(3, samples.q7, 'MP', true),
      mkOrder(4, samples.q7, 'MP', false),
      mkOrder(5, samples.q7, 'WH', false)
    ];
  } else if (mode === 'BK_BINH_THANH') {
    extraRiders = [rdGocBT];
    const rtBT = `${samples.bt.quanDeli} (P.${samples.bt.phuongDeli})`;
    deliAssignments = [{
      idBk: DEMO_RIDER_ID,
      tenBk: DEMO_RIDER_NAME,
      routes: [rtBT],
      originalIds: [rdGocBT.id],
      items: [{ idGoc: rdGocBT.id, tenGoc: rdGocBT.name, tuyenGan: rtBT, nguoiGan: 'Điều phối KV2', thoiGian: '07:10' }],
      nguoiGan: 'Điều phối KV2'
    }];
    demoOrders = [
      mkOrder(1, samples.bt, 'MP', false)
    ];
  }

  return { samples, extraRiders, deliAssignments, pickAssignments, demoOrders };
}

// API đổi chế độ Sandbox cho riêng tài khoản giả Rider 999999 (chặn 403 mọi tài khoản khác)
app.get('/api/demo-rider/mode', requireAuth, (req, res) => {
  if (req.authAccess.role !== 'RIDER' || !isDemoRiderId(req.authAccess.id)) {
    return res.status(403).json({ success: false, message: 'API này chỉ dành cho tài khoản Rider Demo (999999)!' });
  }
  return res.json({
    success: true,
    mode: demoRiderSandbox.mode,
    modeInfo: getDemoModeInfo(demoRiderSandbox.mode),
    modes: DEMO_RIDER_MODE_LIST,
    profile: {
      phone: demoRiderSandbox.phone,
      quanO: demoRiderSandbox.quanO,
      bienSoXe: demoRiderSandbox.bienSoXe
    }
  });
});

app.post('/api/demo-rider/mode', requireAuth, (req, res) => {
  if (req.authAccess.role !== 'RIDER' || !isDemoRiderId(req.authAccess.id)) {
    return res.status(403).json({ success: false, message: 'API này chỉ dành cho tài khoản Rider Demo (999999)!' });
  }
  const { mode, reset } = req.body || {};
  const info = setDemoRiderMode(mode, Boolean(reset));
  if (!info) {
    return res.status(400).json({ success: false, message: 'Chế độ test không hợp lệ!' });
  }
  recordDemoSandboxEvent({
    category: 'CHE_DO',
    title: reset ? 'Reset toàn bộ Acc Demo về mặc định' : `Chuyển chế độ Acc Demo: ${info.label || info.key}`,
    summary: info.desc || info.key,
    payload: { mode: demoRiderSandbox.mode, reset: Boolean(reset) }
  });
  return res.json({
    success: true,
    mode: demoRiderSandbox.mode,
    modeInfo: info,
    modes: DEMO_RIDER_MODE_LIST,
    user: {
      role: 'RIDER',
      id: DEMO_RIDER_ID,
      name: DEMO_RIDER_NAME,
      phone: demoRiderSandbox.phone,
      quanO: demoRiderSandbox.quanO,
      bienSoXe: demoRiderSandbox.bienSoXe,
      isDemo: true,
      demoMode: demoRiderSandbox.mode,
      permissions: { ...DEFAULT_RIDER_PERMS }
    }
  });
});

// ================= HỘP KIỂM THỬ ACC DEMO (CHỈ SUPER ADMIN ĐƯỢC XEM & TƯƠNG TÁC 2 CHIỀU) =================
app.get('/api/admin/demo-sandbox/events', requireSuperAdmin, async (req, res) => {
  const logs = demoRiderSandbox.activityLog || [];
  const unreadCount = logs.filter(e => !e.readByAdmin).length;
  const byCat = {};
  logs.forEach(e => {
    if (e.actor === 'SUPER_ADMIN') return;
    byCat[e.category] = (byCat[e.category] || 0) + 1;
  });
  const pendingReqCount = (demoRiderSandbox.requests || []).filter(r => {
    const st = String(r.trangThai || '').toLowerCase();
    return st.includes('chờ') || st.includes('bổ sung');
  }).length;
  const pendingForgotPassCount = await getPendingForgotPassCountCached(false).catch(() => 0);

  return sendJsonWithEtag(req, res, {
    success: true,
    demoRiderId: DEMO_RIDER_ID,
    demoRiderName: DEMO_RIDER_NAME,
    mode: demoRiderSandbox.mode,
    modeInfo: getDemoModeInfo(demoRiderSandbox.mode),
    profile: {
      phone: demoRiderSandbox.phone,
      quanO: demoRiderSandbox.quanO,
      bienSoXe: demoRiderSandbox.bienSoXe
    },
    unreadCount,
    pendingReqCount,
    pendingForgotPassCount,
    featureHits: byCat,
    activityLog: logs,
    requests: [...(demoRiderSandbox.requests || [])].reverse(),
    feedbacks: [...(demoRiderSandbox.feedbacks || [])],
    forgotRequests: [...(demoRiderSandbox.forgotRequests || [])]
  });
});

app.post('/api/admin/demo-sandbox/mark-read', requireSuperAdmin, (req, res) => {
  (demoRiderSandbox.activityLog || []).forEach(e => { e.readByAdmin = true; });
  return res.json({ success: true, unreadCount: 0 });
});

app.post('/api/admin/demo-sandbox/clear', requireSuperAdmin, (req, res) => {
  const { resetAll } = req.body || {};
  demoRiderSandbox.activityLog = [];
  demoRiderSandbox.feedbacks = [];
  demoRiderSandbox.forgotRequests = [];
  demoRiderSandbox.broadcastReads = {};
  demoRiderSandbox.swapRequests = [];
  if (resetAll) {
    setDemoRiderMode('RIDER_THUONG', true);
  }
  return res.json({
    success: true,
    message: resetAll ? 'Đã reset toàn bộ Acc Demo (999999) và xóa sạch nhật ký kiểm thử!' : 'Đã xóa nhật ký kiểm thử Acc Demo!'
  });
});

app.post('/api/admin/demo-sandbox/action-request', requireSuperAdmin, (req, res) => {
  const { rowIndex, requestId, newStatus, nguoiDuyet, lyDoTuChoi, yeuCauBoSung, noiDungBoSung } = req.body || {};
  if (!['Đã duyệt', 'Từ chối', 'Yêu cầu bổ sung'].includes(newStatus)) {
    return res.status(400).json({ success: false, message: 'Trạng thái cập nhật không hợp lệ!' });
  }
  const fteName = layTenFteTuSession(req, nguoiDuyet);
  const out = processDemoRequestAction({
    rowIndex: parseInt(rowIndex, 10) || -1,
    requestId: String(requestId || '').trim(),
    newStatus,
    fteName,
    lyDoTuChoi: String(lyDoTuChoi || '').trim(),
    yeuCauBoSung: String(yeuCauBoSung || noiDungBoSung || '').trim()
  });
  return res.status(out.status).json(out.body);
});

const feedbackLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => {
    const uid = String(req.authUser?.id || '').trim().toLowerCase();
    return uid ? `fb:${uid}` : `fb-ip:${ipKeyGenerator(req.ip || '')}`;
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Bạn gửi góp ý quá nhanh, vui lòng đợi ít phút rồi thử lại!' }
});

// 1. API: Tuyến Rider & Lịch OFF (Yêu cầu đăng nhập; với RIDER chỉ trả bản thân + đồng đội cùng nhóm và ẩn toàn bộ SĐT/BSX người khác)
app.get('/api/rider-data', requireAuth, async (req, res) => {
  try {
    const pack = await fetchRiderDataCached(Boolean(req.query.force));
    if (req.authAccess.role === 'RIDER') {
      const ownId = String(req.authAccess.id).trim();
      const dateHeaders = pack?.data?.dateHeaders || [];
      const allRiders = pack?.data?.riders || [];

      if (isDemoRiderId(ownId)) {
        const demoRd = buildDemoRiderObject(dateHeaders, allRiders);
        const extras = buildDemoContextExtras(dateHeaders, allRiders);
        const teammates = allRiders
          .filter(r => chuanHoaTenNhomServer(r) === demoRd.nhomOff)
          .map(r => ({ ...r, phone: '', quanO: '', bienSoXe: '', offDetails: {} }));
        return res.json({ riders: [demoRd, ...extras.extraRiders, ...teammates], dateHeaders, demoMode: demoRiderSandbox.mode });
      }

      const canViewAll = Boolean(req.authAccess.permissions?.tuyenRider?.view || req.authAccess.permissions?.lichOff?.view);
      const ownRd = allRiders.find(r => String(r.id).trim() === ownId) || null;
      const myGroupName = ownRd ? chuanHoaTenNhomServer(ownRd) : '';

      const visibleList = canViewAll
        ? allRiders
        : allRiders.filter(r => {
            if (String(r.id).trim() === ownId) return true;
            if (!myGroupName) return false;
            return chuanHoaTenNhomServer(r) === myGroupName;
          });

      const sanitized = visibleList.map(r => {
        if (String(r.id).trim() === ownId) return { ...r, phone: chuanHoaSdtVN(r.phone) };
        return { ...r, phone: '', quanO: '', bienSoXe: '', offDetails: {} };
      });
      return res.json({ riders: sanitized, dateHeaders });
    }
    return sendJsonPack(req, res, pack);
  } catch (error) {
    console.error('Lỗi đọc Tuyến Rider:', error.message);
    if (cachedRiderDataResponse && req.authAccess.role !== 'RIDER') {
      if (!cachedRiderDataPack || cachedRiderDataPack.data !== cachedRiderDataResponse) {
        cachedRiderDataPack = buildJsonPack(cachedRiderDataResponse);
      }
      return sendJsonPack(req, res, cachedRiderDataPack);
    }
    res.status(500).json({ error: error.message });
  }
});

// ================= 2. API: PERFORMANCE TODAY (CHUẨN TỔNG QUÉT & ĐƠN OH CỦA TỪNG RIDER) =================
const GID_PERF_RAW_ORDERS = 1048493669;
const GID_PERF_TODAY_VIEW = 1561639417;
const GID_ONHOLD_HISTORY = 296426696;
let lastValidPerformanceResponse = null;
let lastValidPerformancePack = null;
let lastPerfComputeTime = 0;
let perfComputeInFlight = null;
let cachedPerfOrdersByRider = {};
let cachedTodayOnHoldOrders = [];
let cachedNgoaiKhoOrders = [];
let cachedTreCotOrders = [];
let cachedCrossAreaOrders = [];

function cleanZeroVal(val) {
  const s = (val ?? '').toString().normalize('NFC').trim();
  if (s === '0' || s === '-' || s === '—' || s.toLowerCase() === 'nan' || s.toLowerCase() === '#n/a' || s.toLowerCase() === 'null' || s.toLowerCase() === 'trống' || s.toLowerCase() === 'trong') {
    return '';
  }
  return s;
}

function parseIntSheetNum(val) {
  const s = String(val ?? '').replace(/[^\d\-]/g, '');
  const n = parseInt(s, 10);
  return Number.isNaN(n) ? 0 : n;
}

function parseTimeMinutesVN(timeStr) {
  const s = String(timeStr || '').trim();
  const m = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return { mins: -1, secs: -1, hhmmss: '' };
  const h = parseInt(m[1], 10);
  const mi = parseInt(m[2], 10);
  const sec = parseInt(m[3] || '0', 10);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return { mins: -1, secs: -1, hhmmss: '' };
  return {
    mins: h * 60 + mi,
    secs: h * 3600 + mi * 60 + sec,
    hhmmss: `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  };
}

function phanLoaiMucDoCanhBaoKey(label) {
  const s = String(label || '').toLowerCase();
  if (s.includes('rất cao')) return 'RAT_CAO';
  if (s.includes('cao')) return 'CAO';
  if (s.includes('trung bình') || s.includes('tb')) return 'TRUNG_BINH';
  if (s.includes('thấp')) return 'THAP';
  return 'KHAC';
}

function chuanHoaQuanPerf(qRaw) {
  const s = cleanZeroVal(qRaw).toLowerCase();
  if (s.includes('quận 2') || s === 'q2') return 'Quận 2';
  if (s.includes('quận 4') || s === 'q4') return 'Quận 4';
  if (s.includes('quận 7') || s === 'q7') return 'Quận 7';
  if (s.includes('quận 9') || s === 'q9') return 'Quận 9';
  if (s.includes('bình thạnh') || s === 'bt') return 'Bình Thạnh';
  if (s.includes('bk') || s.includes('backup')) return 'Backup (BK)';
  return cleanZeroVal(qRaw) || 'Chưa phân tuyến';
}

function laNgayHomNayVN(strDate, todayParts) {
  const s = cleanZeroVal(strDate);
  if (!s) return false;
  const { dInt, mInt, yInt } = todayParts;

  const mIso = s.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (mIso) {
    return parseInt(mIso[1], 10) === yInt && parseInt(mIso[2], 10) === mInt && parseInt(mIso[3], 10) === dInt;
  }

  const mVN = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (mVN) {
    let yr = parseInt(mVN[3], 10);
    if (yr < 100) yr += 2000;
    return yr === yInt && parseInt(mVN[2], 10) === mInt && parseInt(mVN[1], 10) === dInt;
  }

  const mShort = s.match(/(?:^|\s)(\d{1,2})[\/\-](\d{1,2})(?:\s|$)/);
  if (mShort) {
    return parseInt(mShort[2], 10) === mInt && parseInt(mShort[1], 10) === dInt;
  }
  return false;
}

app.get('/api/performance-data', requireMenuView('performance'), async (req, res) => {
  try {
    const nowMs = Date.now();
    const force = req.query.force === '1';
    const ageMs = nowMs - lastPerfComputeTime;
    // SWR: Trong 5 phút trả ngay bản Pre-Gzip từ RAM (<2ms) cho cả 300 user; quá 30s tự làm mới ngầm 1 luồng duy nhất!
    if (!force && lastValidPerformancePack && ageMs < 300000) {
      if (ageMs >= 30000 && !perfComputeInFlight) {
        triggerPerformanceComputeBackground();
      }
      return sendJsonPack(req, res, lastValidPerformancePack);
    }
    if (!force && perfComputeInFlight) {
      const sharedPack = await perfComputeInFlight;
      return sendJsonPack(req, res, sharedPack);
    }

    const computeJob = runPerformanceDataComputeJob();
    perfComputeInFlight = computeJob;
    const finalPack = await computeJob;
    return sendJsonPack(req, res, finalPack);
  } catch (error) {
    console.warn('Lỗi đọc Performance:', error.message);
    if (lastValidPerformanceResponse) {
      return res.json({ ...lastValidPerformanceResponse, restoredFromCache: true });
    }
    res.status(500).json({ success: false, error: error.message });
  }
});

function triggerPerformanceComputeBackground() {
  if (perfComputeInFlight) return perfComputeInFlight;
  const p = runPerformanceDataComputeJob().catch(() => null);
  perfComputeInFlight = p;
  return p;
}

function runPerformanceDataComputeJob() {
  return (async () => {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
      fields: 'sheets.properties(title,sheetId)'
    });
    const allSheets = meta.data.sheets || [];
    const rawSheetObj = allSheets.find(s => s.properties.sheetId === GID_PERF_RAW_ORDERS);
    const viewSheetObj = allSheets.find(s => s.properties.sheetId === GID_PERF_TODAY_VIEW);
    const ohSheetObj = allSheets.find(s => s.properties.sheetId === GID_ONHOLD_HISTORY);

    const rawSheetTitle = rawSheetObj ? rawSheetObj.properties.title : 'DATA INBOUND';
    const viewSheetTitle = viewSheetObj ? viewSheetObj.properties.title : 'PERFORMANCE TODAY';
    const ohSheetTitle = ohSheetObj ? ohSheetObj.properties.title : 'LỊCH SỬ ONHOLD';

    const fetchBatchPerf = async () => {
      const rBatch = await sheets.spreadsheets.values.batchGet({
        spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
        ranges: [
          `'${rawSheetTitle}'!A2:V`,
          `'${viewSheetTitle}'!A1:AZ`,
          "'TỔNG QUAN RD'!M1:W",
          `'${ohSheetTitle}'!A1:Z`
        ]
      });
      const vrs = rBatch.data.valueRanges || [];
      return {
        rawOrderRows: vrs[0]?.values || [],
        viewRows: vrs[1]?.values || [],
        rdRosterRows: vrs[2]?.values || [],
        ohHistoryRows: vrs[3]?.values || []
      };
    };

    let { rawOrderRows, viewRows, rdRosterRows, ohHistoryRows } = await fetchBatchPerf();

    // CHỐNG TRẢ DỮ LIỆU RỖNG / 0 DELIVERED KHI APPS SCRIPT ĐANG XÓA-GHI LẠI DATA INBOUND & PERFORMANCE TODAY (1-2 GIÂY)
    const isSheetMidRewrite = (rawR, viewR) => {
      const hasRow11Rider = Boolean((viewR[10] && /^\d{4,10}$/.test(cleanZeroVal(viewR[10][2]))) || (viewR[10] && /^\d{4,10}$/.test(cleanZeroVal(viewR[10][12]))));
      const summaryAssigned = viewR[4] ? parseIntSheetNum(viewR[4][1]) : 0;
      return (!hasRow11Rider && (summaryAssigned > 0 || rawR.length < 30)) || (rawR.length < 30 && summaryAssigned > 100);
    };
    if (isSheetMidRewrite(rawOrderRows, viewRows)) {
      await new Promise(resolve => setTimeout(resolve, 1800));
      ({ rawOrderRows, viewRows, rdRosterRows, ohHistoryRows } = await fetchBatchPerf());
    }

    if (rawOrderRows.length === 0 && ohHistoryRows.length === 0 && lastValidPerformanceResponse) {
      return buildJsonPack({ ...lastValidPerformanceResponse, restoredFromCache: true });
    }

    const nowVN = new Date();
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
    const parts = {};
    fmt.formatToParts(nowVN).forEach(({ type, value }) => { parts[type] = value; });
    const todayParts = {
      dInt: parseInt(parts.day, 10),
      mInt: parseInt(parts.month, 10),
      yInt: parseInt(parts.year, 10)
    };

    const chuanHoaTenKey = (str) => cleanZeroVal(str).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

    // 1. Danh bạ Rider từ TỔNG QUAN RD (chỉ Rider KV2 chuẩn)
    const riderDirectory = {};
    const riderKv2IdSet = new Set();
    const riderNameMap = {};
    for (let r = 2; r < rdRosterRows.length; r++) {
      const row = rdRosterRows[r] || [];
      const id = cleanZeroVal(row[3]);
      const name = cleanZeroVal(row[4]);
      if (!id || !name || !/^\d{4,10}$/.test(id)) continue;
      const caRaw = cleanZeroVal(row[2]).toUpperCase();
      const quanDeliRaw = cleanZeroVal(row[8]);
      const rdObj = {
        id,
        name,
        ca: caRaw.includes('2') ? 'COT 2' : 'COT 1',
        quanGiao: chuanHoaQuanPerf(quanDeliRaw),
        phuongGiao: cleanZeroVal(row[9])
      };
      riderDirectory[id] = rdObj;
      riderKv2IdSet.add(id);
      riderNameMap[chuanHoaTenKey(name)] = rdObj;
    }

    // 2. ĐỌC CHÍNH XÁC BẢNG PERFORMANCE TODAY (gid=1561639417):
    //    - Hàng KPI tổng (Row 4-5)
    //    - CHỈ 2 bảng Rider chính (CA SÁNG COT 1 & CA CHIỀU COT 2) — KHÔNG ĐỂ BẢNG CẢNH BÁO BÊN PHẢI TRÀN VÀO!
    //    - 3 bảng Cảnh báo bên phải: Bắn ngoài kho (Top 20), Rider khác KV, Rider có đơn On-Hold nhiều
    const sheetSummary = {
      assigned: null,
      delivered: null,
      delivering: null,
      onHold: null,
      tua1: null,
      tua3: null,
      banNgoaiKho: null,
      quetCheoKV: null,
      lastUpdate: ''
    };

    for (let r = 0; r < Math.min(8, viewRows.length); r++) {
      const row = viewRows[r] || [];
      const rowLower = row.map(c => (c || '').toString().toLowerCase().trim());
      if (rowLower.some(c => c.includes('tổng đơn assigned') || c.includes('bắn ngoài kho'))) {
        const valRow = viewRows[r + 1] || [];
        rowLower.forEach((lbl, ci) => {
          const v = valRow[ci];
          if (lbl.includes('tổng đơn assigned')) sheetSummary.assigned = parseIntSheetNum(v);
          else if (lbl.includes('delivered')) sheetSummary.delivered = parseIntSheetNum(v);
          else if (lbl.includes('delivering')) sheetSummary.delivering = parseIntSheetNum(v);
          else if (lbl.includes('on-hold')) sheetSummary.onHold = parseIntSheetNum(v);
          else if (lbl.includes('tua 1')) sheetSummary.tua1 = parseIntSheetNum(v);
          else if (lbl.includes('tua 3')) sheetSummary.tua3 = parseIntSheetNum(v);
          else if (lbl.includes('bắn ngoài kho')) sheetSummary.banNgoaiKho = parseIntSheetNum(v);
          else if (lbl.includes('quét chéo')) sheetSummary.quetCheoKV = parseIntSheetNum(v);
        });
        for (let ci = 0; ci < valRow.length; ci++) {
          const txt = cleanZeroVal(valRow[ci]);
          if (txt.toLowerCase().includes('last update')) {
            sheetSummary.lastUpdate = txt.replace(/^last\s*update\s*:?\s*/i, '').trim();
          }
        }
        break;
      }
    }

    const sheetPerfFallback = {};
    const sheetPerfCot1 = [];
    const sheetPerfCot2 = [];
    const sheetNgoaiKhoTop20 = [];
    let sheetNgoaiKhoTop20TotalDon = 0;
    const sheetKhacKhuVucList = [];
    let sheetKhacKvTotalDon = 0;
    const sheetOnHoldNhieuList = [];
    let sheetOnHoldNhieuTotalDon = 0;

    let headerRowPerfIdx = -1;
    for (let r = 0; r < Math.min(20, viewRows.length); r++) {
      const rowStr = (viewRows[r] || []).map(c => (c || '').toString().toLowerCase().trim());
      if (rowStr.includes('mã rider') && rowStr.includes('tổng assigned')) {
        headerRowPerfIdx = r;
        break;
      }
    }

    if (headerRowPerfIdx !== -1) {
      const hRow = (viewRows[headerRowPerfIdx] || []).map(c => (c || '').toString().toLowerCase().trim());
      const bannerRow = (viewRows[headerRowPerfIdx - 1] || []).map(c => (c || '').toString().toLowerCase().trim());

      // 2.1 CHỈ bắt các bảng Rider hiệu suất thực sự (có đủ: Mã Rider + Họ và tên + Quận giao + Tổng Assigned)
      const perfTableIdCols = [];
      hRow.forEach((colName, idx) => {
        if (colName !== 'mã rider') return;
        const c1 = hRow[idx + 1] || '';
        const c2 = hRow[idx + 2] || '';
        const c3 = hRow[idx + 3] || '';
        if (c1.includes('họ và tên') && c2.includes('quận') && c3.includes('assigned')) {
          // Xác định CA từ dòng banner phía trên nếu có
          let caDetected = perfTableIdCols.length === 0 ? 'COT 1' : 'COT 2';
          for (let bIdx = Math.max(0, idx - 2); bIdx <= idx + 2; bIdx++) {
            const bTxt = bannerRow[bIdx] || '';
            if (bTxt.includes('ca chiều') || bTxt.includes('cot 2')) caDetected = 'COT 2';
            else if (bTxt.includes('ca sáng') || bTxt.includes('cot 1')) caDetected = 'COT 1';
          }
          perfTableIdCols.push({ idCol: idx, ca: caDetected });
        }
      });

      perfTableIdCols.forEach(({ idCol, ca }) => {
        const targetArr = ca === 'COT 2' ? sheetPerfCot2 : sheetPerfCot1;
        for (let r = headerRowPerfIdx + 1; r < viewRows.length; r++) {
          const row = viewRows[r] || [];
          const sttTxt = cleanZeroVal(row[idCol - 1]).toLowerCase();
          if (sttTxt.includes('tổng cộng')) continue;
          const rId = cleanZeroVal(row[idCol]);
          if (!rId || !/^\d{4,10}$/.test(rId)) continue;
          const rName = cleanZeroVal(row[idCol + 1]);
          const rQuanRaw = cleanZeroVal(row[idCol + 2]);
          const rQuanNorm = chuanHoaQuanPerf(rQuanRaw || riderDirectory[rId]?.quanGiao);
          const assigned = parseIntSheetNum(row[idCol + 3]);
          const delivered = parseIntSheetNum(row[idCol + 4]);
          const delivering = parseIntSheetNum(row[idCol + 5]);
          const onHold = parseIntSheetNum(row[idCol + 6]);
          if (assigned <= 0 && delivered <= 0 && delivering <= 0 && onHold <= 0) continue;

          if (!riderDirectory[rId]) {
            const newRd = { id: rId, name: rName || rId, ca, quanGiao: rQuanNorm, phuongGiao: '' };
            riderDirectory[rId] = newRd;
            if (rName) riderNameMap[chuanHoaTenKey(rName)] = newRd;
          } else {
            if (rName) riderNameMap[chuanHoaTenKey(rName)] = riderDirectory[rId];
            if (rQuanRaw && !rQuanNorm.includes('Chưa phân tuyến') && riderDirectory[rId].quanGiao === 'Chưa phân tuyến') {
              riderDirectory[rId].quanGiao = rQuanNorm;
            }
          }

          const rec = {
            id: rId,
            name: rName || riderDirectory[rId]?.name || rId,
            ca,
            quanGiao: rQuanNorm,
            assigned,
            delivered,
            delivering,
            onHold,
            orderInSheet: r
          };
          sheetPerfFallback[rId] = rec;
          targetArr.push(rec);
        }
      });

      // 2.2 Đọc Bảng 3: ⚠️ DANH SÁCH RIDER BẮN HÀNG NGOÀI KHO (TOP 20)
      const colNkCount = hRow.findIndex(c => c.includes('số đơn ngoài kho'));
      if (colNkCount >= 2) {
        const sttCol = colNkCount - 2;
        const nameCol = colNkCount - 1;
        const pctCol = colNkCount + 1;
        const lvlCol = colNkCount + 2;
        for (let r = headerRowPerfIdx + 1; r < viewRows.length; r++) {
          const row = viewRows[r] || [];
          const sttRaw = cleanZeroVal(row[sttCol]);
          const sttLower = sttRaw.toLowerCase();
          if (sttLower.includes('tổng cộng')) {
            const sumVal = parseIntSheetNum(row[colNkCount]);
            if (sumVal > 0 && sheetNgoaiKhoTop20TotalDon === 0) sheetNgoaiKhoTop20TotalDon = sumVal;
            if (sheetNgoaiKhoTop20.length > 0) break; // Dòng tổng cuối bảng Top 20
            continue;
          }
          if (!/^\d+$/.test(sttRaw)) continue;
          const rName = cleanZeroVal(row[nameCol]);
          const cnt = parseIntSheetNum(row[colNkCount]);
          if (!rName || cnt <= 0) continue;
          const matchedRd = riderNameMap[chuanHoaTenKey(rName)] || null;
          const perfRef = matchedRd ? sheetPerfFallback[matchedRd.id] : null;
          const mucDo = cleanZeroVal(row[lvlCol]) || (cnt >= 15 ? '⚠️ Cao' : (cnt >= 3 ? '🟡 Trung bình' : 'ℹ️ Thấp'));
          sheetNgoaiKhoTop20.push({
            stt: parseInt(sttRaw, 10),
            id: matchedRd?.id || '',
            name: rName,
            ca: perfRef?.ca || matchedRd?.ca || '',
            quanGiao: perfRef?.quanGiao || matchedRd?.quanGiao || '—',
            soDonNgoaiKho: cnt,
            tongDon: perfRef?.assigned || 0,
            tyLeStr: cleanZeroVal(row[pctCol]) || (perfRef?.assigned > 0 ? `${((cnt / perfRef.assigned) * 100).toFixed(1)}%` : '—'),
            mucDo,
            levelKey: phanLoaiMucDoCanhBaoKey(mucDo)
          });
        }
      }

      // 2.3 Đọc Bảng 4: 🚨 CẢNH BÁO: RIDER KHU VỰC KHÁC QUÉT HÀNG (NGOÀI TỔNG QUAN RD KV2)
      const colKhacName = hRow.findIndex(c => c.includes('khác kv'));
      if (colKhacName >= 1) {
        const sttCol = colKhacName - 1;
        const idCol = colKhacName + 1;
        const cntCol = colKhacName + 2;
        const stCol = colKhacName + 3;
        for (let r = headerRowPerfIdx + 1; r < viewRows.length; r++) {
          const row = viewRows[r] || [];
          const sttRaw = cleanZeroVal(row[sttCol]);
          const sttLower = sttRaw.toLowerCase();
          if (sttLower.includes('tổng')) {
            sheetKhacKvTotalDon = parseIntSheetNum(row[cntCol]);
            continue;
          }
          if (!/^\d+$/.test(sttRaw)) continue;
          const rName = cleanZeroVal(row[colKhacName]);
          const rId = cleanZeroVal(row[idCol]);
          const cnt = parseIntSheetNum(row[cntCol]);
          if (!rName && !rId) continue;
          sheetKhacKhuVucList.push({
            stt: parseInt(sttRaw, 10),
            id: rId || '—',
            name: rName || rId || '—',
            soDonQuet: cnt,
            trangThai: cleanZeroVal(row[stCol]) || 'Ngoài TỔNG QUAN RD KV2'
          });
        }
      }

      // 2.4 Đọc Bảng 5: ⏸️ CẢNH BÁO: RIDER CÓ ĐƠN ON-HOLD NHIỀU
      const colOhCnt = hRow.findIndex(c => c.includes('số đơn on-hold'));
      if (colOhCnt >= 3) {
        const sttCol = colOhCnt - 3;
        const nameCol = colOhCnt - 2;
        const idCol = colOhCnt - 1;
        const lvlCol = colOhCnt + 1;
        for (let r = headerRowPerfIdx + 1; r < viewRows.length; r++) {
          const row = viewRows[r] || [];
          const sttRaw = cleanZeroVal(row[sttCol]);
          const sttLower = sttRaw.toLowerCase();
          if (sttLower.includes('tổng cộng')) {
            sheetOnHoldNhieuTotalDon = parseIntSheetNum(row[colOhCnt]);
            continue;
          }
          if (!/^\d+$/.test(sttRaw)) continue;
          const rName = cleanZeroVal(row[nameCol]);
          const rId = cleanZeroVal(row[idCol]);
          const cnt = parseIntSheetNum(row[colOhCnt]);
          if ((!rName && !rId) || cnt <= 0) continue;
          const perfRef = (rId && sheetPerfFallback[rId]) || null;
          const dirRef = (rId && riderDirectory[rId]) || null;
          const mucDo = cleanZeroVal(row[lvlCol]) || (cnt >= 10 ? '🚨 Rất cao' : (cnt >= 6 ? '⚠️ Cao' : (cnt >= 3 ? '🟡 Trung bình' : 'ℹ️ Thấp')));
          const assignedVal = perfRef?.assigned || 0;
          const deliveredVal = perfRef?.delivered || 0;
          const rateVal = assignedVal > 0 ? Number(((deliveredVal / assignedVal) * 100).toFixed(1)) : 0;
          sheetOnHoldNhieuList.push({
            stt: parseInt(sttRaw, 10),
            id: rId || dirRef?.id || '',
            name: rName || perfRef?.name || dirRef?.name || rId,
            ca: perfRef?.ca || dirRef?.ca || '',
            quanGiao: perfRef?.quanGiao || dirRef?.quanGiao || '—',
            onHold: cnt,
            assigned: assignedVal,
            delivered: deliveredVal,
            rate: rateVal,
            rateStr: assignedVal > 0 ? `${rateVal.toFixed(1)}%` : '—',
            mucDo,
            levelKey: phanLoaiMucDoCanhBaoKey(mucDo)
          });
        }
      }
    }

    // 3. Học thêm cặp (ID <-> Tên Rider) từ DATA INBOUND & lập danh sách đơn đã gán Rider
    rawOrderRows.forEach(r => {
      if (!r || !r[0]) return;
      const dId = cleanZeroVal(r[4]);
      const dName = cleanZeroVal(r[5]);
      if (/^\d{4,10}$/.test(dId) && dName) {
        if (!riderDirectory[dId]) {
          const caInb = cleanZeroVal(r[15] || r[20] || r[16]).toUpperCase().includes('2') ? 'COT 2' : 'COT 1';
          riderDirectory[dId] = { id: dId, name: dName, ca: caInb, quanGiao: chuanHoaQuanPerf(r[13]), phuongGiao: cleanZeroVal(r[14]) };
        }
        riderNameMap[chuanHoaTenKey(dName)] = riderDirectory[dId];
      }
    });

    const allInboundOrderLookup = new Map();
    const uniqueAssignedOrders = new Map();

    rawOrderRows.forEach(r => {
      if (!r || !r[0]) return;
      const shipmentId = cleanZeroVal(r[0]);
      if (!shipmentId) return;

      const zoneId = cleanZeroVal(r[1]);
      let rawDrvId = cleanZeroVal(r[4]);
      let driverId = /^\d{4,10}$/.test(rawDrvId) ? rawDrvId : '';
      let driverName = cleanZeroVal(r[5]);

      if (!driverId && driverName) {
        const matchedRd = riderNameMap[chuanHoaTenKey(driverName)];
        if (matchedRd) driverId = matchedRd.id;
      }
      if (driverId && !driverName && riderDirectory[driverId]) {
        driverName = riderDirectory[driverId].name;
      }

      const receivedTime = cleanZeroVal(r[6]);
      const onHoldTime = cleanZeroVal(r[7]);
      // Ưu tiên cột R (on_hold_reason_v1: chữ tiếng Việt) thay vì cột I (on_hold_reason: mã số như 169)
      const rawReasonI = cleanZeroVal(r[8]);
      const rawReasonR = cleanZeroVal(r[17]);
      const onHoldReason = rawReasonR || (rawReasonI && !/^\d+$/.test(rawReasonI) ? rawReasonI : '');
      const whsId = cleanZeroVal(r[9]);
      const loaiHang = whsId ? 'WH' : 'MP';
      const rawStatus = cleanZeroVal(r[10]);
      const deliveringTime = cleanZeroVal(r[11]);
      const isHv = cleanZeroVal(r[12]);
      const quan = chuanHoaQuanPerf(r[13]);
      const phuong = cleanZeroVal(r[14]);
      const cotRdCol = cleanZeroVal(r[15]).toUpperCase();
      const cotRcCol = cleanZeroVal(r[16]).toUpperCase();
      const deliCotCol = cleanZeroVal(r[20]).toUpperCase();
      const cotRd = cleanZeroVal(r[15] || r[20] || r[16]).toUpperCase();
      const scanTimeCot = cleanZeroVal(r[21]);
      const { mins: delivMins, secs: delivSecs, hhmmss: delivHhmmss } = parseTimeMinutesVN(deliveringTime);
      const extractDDMMOrder = (tStr) => {
        const s = String(tStr || '').trim();
        if (!s) return '';
        let m = s.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (m) return `${String(parseInt(m[3], 10)).padStart(2, '0')}/${String(parseInt(m[2], 10)).padStart(2, '0')}`;
        m = s.match(/(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
        if (m) {
          let p1 = parseInt(m[1], 10);
          let p2 = parseInt(m[2], 10);
          if (p1 <= 12 && p2 > 12) { const tmp = p1; p1 = p2; p2 = tmp; }
          if (p1 >= 1 && p1 <= 31 && p2 >= 1 && p2 <= 12) {
            return `${String(p1).padStart(2, '0')}/${String(p2).padStart(2, '0')}`;
          }
        }
        return '';
      };
      const scanDateDDMM = extractDDMMOrder(deliveringTime) || extractDDMMOrder(onHoldTime) || extractDDMMOrder(receivedTime) || '';
      const caForRule = ((driverId && (sheetPerfFallback[driverId]?.ca || riderDirectory[driverId]?.ca)) || (cotRdCol.includes('2') ? 'COT 2' : (cotRd.includes('2') ? 'COT 2' : 'COT 1'))).includes('2') ? 'COT 2' : 'COT 1';
      const isCa2Rule = caForRule.includes('2');

      // Xác định ca thực tế của đơn hàng (COT RC cột Q / DELI COT cột U) -> CHỈ CẢNH BÁO TRÊN COT CHÍNH CỦA RIDER (bỏ qua đơn hỗ trợ ca phụ!)
      const orderCotNorm = cotRcCol.includes('2')
        ? 'COT 2'
        : (cotRcCol.includes('1')
            ? 'COT 1'
            : (deliCotCol.includes('4') ? 'COT 2' : (/TUA\s*[123]/i.test(deliCotCol) ? 'COT 1' : '')));
      const isMainCotOrder = !orderCotNorm || orderCotNorm === caForRule;

      // Quy chuẩn cảnh báo (CHỈ XÉT ĐƠN THUỘC COT CHÍNH CỦA RIDER):
      // - Quét TRỄ COT: COT 1 sau 13h30 | COT 2 sau 17h30 (BAO GỒM CẢ sau 13h45 / 17h45!)
      // - Quét NGOÀI KHO: COT 1 sau 13h45 | COT 2 sau 17h45 (tính đồng thời là CẢ Trễ COT + Ngoài kho!)
      const COT1_TRE_S = 13 * 3600 + 30 * 60;
      const COT1_NK_S = 13 * 3600 + 45 * 60;
      const COT2_TRE_S = 17 * 3600 + 30 * 60;
      const COT2_NK_S = 17 * 3600 + 45 * 60;

      const isNgoaiKhoCot1 = isMainCotOrder && !isCa2Rule && delivSecs > COT1_NK_S;
      const isNgoaiKhoCot2 = isMainCotOrder && isCa2Rule && delivSecs > COT2_NK_S;
      const isTreCot1 = isMainCotOrder && !isCa2Rule && delivSecs > COT1_TRE_S;
      const isTreCot2 = isMainCotOrder && isCa2Rule && delivSecs > COT2_TRE_S;
      const isFlagNgoaiKho = isMainCotOrder && scanTimeCot.toUpperCase().includes('NGOÀI') && !isTreCot1 && !isTreCot2 && delivSecs <= 0;

      const isNgoaiKho = Boolean(driverId && (isNgoaiKhoCot1 || isNgoaiKhoCot2 || isFlagNgoaiKho));
      const isTreCot = Boolean(driverId && (isTreCot1 || isTreCot2 || isNgoaiKho));
      const scanCategory = isNgoaiKho ? 'NGOAI_KHO' : (isTreCot ? 'TRE_COT' : 'ON_TIME');
      const ngoaiKhoRule = isNgoaiKhoCot1
        ? 'COT 1 (>13h45 • Trễ COT + Ngoài kho)'
        : (isNgoaiKhoCot2
            ? 'COT 2 (>17h45 • Trễ COT + Ngoài kho)'
            : (isTreCot1
                ? 'COT 1 (13h30–13h45 • Trễ COT)'
                : (isTreCot2 ? 'COT 2 (17h30–17h45 • Trễ COT)' : (isFlagNgoaiKho ? `${caForRule} (Trễ COT + Ngoài kho)` : ''))));

      const ordBase = {
        shipmentId, zoneId, driverId, driverName, receivedTime,
        onHoldTime, onHoldReason, loaiHang, rawStatus, deliveringTime,
        isHv, quan, phuong, cotRd: caForRule, orderCot: orderCotNorm, isMainCotOrder,
        scanTimeCot, isNgoaiKho, isTreCot, scanCategory, ngoaiKhoRule, scanTimeOnly: delivHhmmss,
        scanDateDDMM
      };
      allInboundOrderLookup.set(shipmentId, ordBase);

      if (!driverId) return;

      const stLower = rawStatus.toLowerCase();
      let statusBucket = 'OTHER';
      if (stLower.includes('delivered') && !stLower.includes('undelivered')) statusBucket = 'DELIVERED';
      else if (stLower.includes('delivering')) statusBucket = 'DELIVERING';
      else if (stLower.includes('onhold') || stLower.includes('on_hold') || onHoldTime || onHoldReason) {
        statusBucket = 'ON_HOLD_INBOUND';
      }

      // Chỉ giữ các đơn thực sự đã gán Rider và đang chạy/đã giao/onhold (loại bỏ đơn chưa quét LMHub_Received)
      if (statusBucket !== 'OTHER') {
        uniqueAssignedOrders.set(shipmentId, {
          ...ordBase,
          statusBucket
        });
      }
    });

    // 4. ĐỌC SHEET "LỊCH SỬ ONHOLD" (GID=296426696) - ĐỌC CHUẨN LÝ DO ON-HOLD TỪ CỘT F (INDEX 5) & CHỐNG LỆCH HEADER DÒNG 3!
    const todayOhOrdersMap = new Map();
    const ohReasonLookupAllMap = new Map(); // shipmentId -> Lý do On-hold đọc chuẩn từ cột F (dùng đối soát mọi đơn OH)
    const isTimestampLikeStr = (val) => /^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}\s+\d{1,2}:\d{2}/.test(String(val || '').trim()) || /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\s+\d{1,2}:\d{2}/.test(String(val || '').trim());

    if (ohHistoryRows.length > 1) {
      let ohHeaderIdx = -1;
      for (let r = 0; r < Math.min(8, ohHistoryRows.length); r++) {
        const nonEmptyCells = (ohHistoryRows[r] || []).filter(c => cleanZeroVal(c) !== '');
        const rowLower = nonEmptyCells.map(c => c.toString().toLowerCase().trim()).join(' ');
        // BẮT BUỘC dòng tiêu đề phải chứa "shipment" hoặc "mã đơn" (KHÔNG bao giờ nhầm dòng 3 KPI "⚠️ LÝ DO PHỔ BIẾN"!)
        if (nonEmptyCells.length >= 4 && (rowLower.includes('shipment') || rowLower.includes('mã đơn') || rowLower.includes('ma don'))) {
          ohHeaderIdx = r;
          break;
        }
      }
      if (ohHeaderIdx === -1) ohHeaderIdx = ohHistoryRows.length > 4 ? 4 : 0;

      const hOh = (ohHistoryRows[ohHeaderIdx] || []).map(c => (c || '').toString().toLowerCase().trim());
      const findCol = (keywords, excludeKeywords = []) => hOh.findIndex(h =>
        keywords.some(k => h.includes(k)) && !excludeKeywords.some(ex => h.includes(ex))
      );

      const cShip = findCol(['shipment', 'mã đơn', 'ma don', 'tracking', 'mã vận đơn']);
      const cZone = findCol(['zone']);
      const cDrvId = findCol(['driver_id', 'id rd', 'mã rd', 'mã rider', 'rider_id', 'id tài xế', 'mã tài xế'], ['shipment', 'zone', 'whs']);
      const cDrvName = findCol(['driver_name', 'tên rd', 'tên rider', 'họ tên', 'họ và tên', 'tên tài xế', 'rider_name', 'tài xế']);
      const cHoldTime = findCol(['thời gian on', 'on_hold_time', 'onhold_time', 'giờ hold', 'thời gian'], ['giao hàng', 'deliver']);
      const cDeliverTimeOh = findCol(['thời gian giao', 'delivering_time', 'deliver']);
      // Lý do OH nằm chuẩn ở cột F (index 5) trên sheet LỊCH SỬ ONHOLD
      let cReason = findCol(['lý do on', 'ly do on', 'on_hold_reason', 'reason', 'lý do', 'ly do']);
      if (cReason === -1) cReason = 5;
      const cQuan = findCol(['quận cũ', 'quận', 'quan']);
      const cPhuong = findCol(['phường cũ', 'phường mới', 'phường', 'phuong']);

      for (let r = ohHeaderIdx + 1; r < ohHistoryRows.length; r++) {
        const row = ohHistoryRows[r] || [];
        if (!row || row.length === 0) continue;

        let sId = cShip !== -1 ? cleanZeroVal(row[cShip]) : cleanZeroVal(row[1]);
        if (!sId || !/^VN[0-9A-Z]{6,22}$/i.test(sId)) {
          const foundCell = row.find(cell => /^VN[0-9A-Z]{8,22}$/i.test(cleanZeroVal(cell)));
          if (foundCell) sId = cleanZeroVal(foundCell);
        }
        if (!sId) continue;

        // Luôn ưu tiên đọc Lý do OH từ cột F (index 5) và loại trừ mọi chuỗi thời gian bị lệch cột!
        let reasonColF = cleanZeroVal(row[5]);
        if (isTimestampLikeStr(reasonColF) || /^\d+$/.test(reasonColF)) reasonColF = '';
        let reasonByHdr = cReason !== -1 ? cleanZeroVal(row[cReason]) : '';
        if (isTimestampLikeStr(reasonByHdr) || /^\d+$/.test(reasonByHdr)) reasonByHdr = '';
        const cleanOhReasonRow = reasonColF || reasonByHdr;
        if (cleanOhReasonRow) {
          ohReasonLookupAllMap.set(sId, cleanOhReasonRow);
        }

        let holdTimeStr = cHoldTime !== -1 ? cleanZeroVal(row[cHoldTime]) : cleanZeroVal(row[4]);
        let isTodayRow = holdTimeStr ? laNgayHomNayVN(holdTimeStr, todayParts) : false;

        if (!isTodayRow) {
          for (let c = 0; c < row.length; c++) {
            if (c === cShip || c === 5) continue;
            const cellVal = cleanZeroVal(row[c]);
            if (cellVal && laNgayHomNayVN(cellVal, todayParts)) {
              holdTimeStr = cellVal;
              isTodayRow = true;
              break;
            }
          }
        }
        if (!isTodayRow) continue;

        const inboundRef = allInboundOrderLookup.get(sId) || {};
        let validDrvId = '';
        let validDrvName = '';

        // 4.1 Dò theo cột tiêu đề trên LỊCH SỬ ONHOLD (Cột C = index 2 là Mã Rider, Cột D = index 3 là Họ tên)
        const candIdCell = cDrvId !== -1 ? cleanZeroVal(row[cDrvId]) : cleanZeroVal(row[2]);
        if (/^\d{4,10}$/.test(candIdCell)) {
          validDrvId = candIdCell;
        }
        const candNameCell = cDrvName !== -1 ? cleanZeroVal(row[cDrvName]) : cleanZeroVal(row[3]);
        if (candNameCell) {
          const matched = riderNameMap[chuanHoaTenKey(candNameCell)];
          if (matched) {
            validDrvName = matched.name;
            if (!validDrvId) validDrvId = matched.id;
          } else if (!laNgayHomNayVN(candNameCell, todayParts)) {
            validDrvName = candNameCell;
          }
        }

        // 4.2 Quét dự phòng nếu lệch cột
        if (!validDrvId) {
          for (let c = 0; c < row.length; c++) {
            const cellVal = cleanZeroVal(row[c]);
            if (!cellVal || cellVal === sId || cellVal === holdTimeStr) continue;
            if (/^\d{4,10}$/.test(cellVal) && riderDirectory[cellVal]) {
              validDrvId = cellVal;
              validDrvName = riderDirectory[cellVal].name;
              break;
            }
            const matchedByName = riderNameMap[chuanHoaTenKey(cellVal)];
            if (matchedByName) {
              validDrvId = matchedByName.id;
              validDrvName = matchedByName.name;
              break;
            }
          }
        }

        // 4.3 Đối chiếu sang DATA INBOUND theo Shipment ID
        if (!validDrvId && inboundRef.driverId && /^\d{4,10}$/.test(inboundRef.driverId)) {
          validDrvId = inboundRef.driverId;
        }
        if (!validDrvId && inboundRef.driverName) {
          const matchedFromInb = riderNameMap[chuanHoaTenKey(inboundRef.driverName)];
          if (matchedFromInb) validDrvId = matchedFromInb.id;
        }
        if (!validDrvName) {
          validDrvName = (validDrvId && riderDirectory[validDrvId]?.name) || inboundRef.driverName || '—';
        }

        const reasonStr = cleanOhReasonRow || inboundRef.onHoldReason || '—';
        // KHÔNG BAO GIỜ lấy nhầm cột B (Shipment ID) làm Zone ID!
        const rawZoneOh = cZone !== -1 ? cleanZeroVal(row[cZone]) : '';
        const zoneStr = (rawZoneOh && !/^VN[0-9A-Z]{8,}/i.test(rawZoneOh) ? rawZoneOh : '') || inboundRef.zoneId || '—';
        const quanStr = chuanHoaQuanPerf((cQuan !== -1 ? cleanZeroVal(row[cQuan]) : cleanZeroVal(row[9])) || inboundRef.quan || (validDrvId && riderDirectory[validDrvId]?.quanGiao) || '');
        const phuongStr = (cPhuong !== -1 ? cleanZeroVal(row[cPhuong]) : cleanZeroVal(row[10])) || inboundRef.phuong || '';
        const delivTimeOh = (cDeliverTimeOh !== -1 ? cleanZeroVal(row[cDeliverTimeOh]) : cleanZeroVal(row[7])) || inboundRef.deliveringTime || '';

        todayOhOrdersMap.set(sId, {
          shipmentId: sId,
          zoneId: zoneStr,
          driverId: validDrvId || '—',
          driverName: validDrvName,
          receivedTime: inboundRef.receivedTime || '',
          onHoldTime: holdTimeStr,
          onHoldReason: reasonStr,
          loaiHang: inboundRef.loaiHang || 'MP',
          rawStatus: 'On-Hold',
          statusBucket: 'ON_HOLD',
          deliveringTime: delivTimeOh,
          scanDateDDMM: `${String(todayParts.dInt).padStart(2, '0')}/${String(todayParts.mInt).padStart(2, '0')}`,
          isHv: inboundRef.isHv || 'No',
          quan: quanStr,
          phuong: phuongStr,
          cotRd: inboundRef.cotRd || (validDrvId && riderDirectory[validDrvId]?.ca) || 'COT 1'
        });
      }
    }

    cachedTodayOnHoldOrders = Array.from(todayOhOrdersMap.values());

    // 5. HỢP NHẤT ĐƠN HÀNG THEO SHIPMENT ID (CHỐNG CỘNG TRÙNG 100%)
    // Quy tắc: Mỗi mã đơn (Shipment ID) chỉ được tính ĐÚNG 1 LẦN cho Rider của đơn đó!
    const mergedRiderOrdersMap = new Map(); // shipmentId -> orderObj

    // 5.1 Nạp các đơn Delivered & Delivering từ DATA INBOUND (và bổ sung lý do OH chuẩn cột F cho đơn ON_HOLD_INBOUND)
    uniqueAssignedOrders.forEach((ord, sId) => {
      if (ord.statusBucket === 'DELIVERED' || ord.statusBucket === 'DELIVERING') {
        mergedRiderOrdersMap.set(sId, ord);
      } else if (ord.statusBucket === 'ON_HOLD_INBOUND') {
        const ohReasonFromColF = ohReasonLookupAllMap.get(sId) || ord.onHoldReason || '—';
        mergedRiderOrdersMap.set(sId, { ...ord, onHoldReason: ohReasonFromColF, statusBucket: 'ON_HOLD' });
      }
    });

    // 5.2 Ghi đè / Bổ sung các đơn On-Hold trong ngày từ LỊCH SỬ ONHOLD (Nếu đơn đó đang nằm trong LỊCH SỬ ONHOLD hôm nay thì trạng thái chuẩn của nó là ON_HOLD)
    cachedTodayOnHoldOrders.forEach(ohOrd => {
      let rId = ohOrd.driverId;
      if (!/^\d{4,10}$/.test(rId) && ohOrd.driverName && ohOrd.driverName !== '—') {
        const matched = riderNameMap[chuanHoaTenKey(ohOrd.driverName)];
        if (matched) rId = matched.id;
      }
      const existingOrd = mergedRiderOrdersMap.get(ohOrd.shipmentId);
      const finalDriverId = /^\d{4,10}$/.test(rId) ? rId : (existingOrd?.driverId || '');

      if (/^\d{4,10}$/.test(finalDriverId)) {
        mergedRiderOrdersMap.set(ohOrd.shipmentId, {
          ...(existingOrd || {}),
          ...ohOrd,
          driverId: finalDriverId,
          driverName: riderDirectory[finalDriverId]?.name || ohOrd.driverName || existingOrd?.driverName || finalDriverId,
          statusBucket: 'ON_HOLD'
        });
      }
    });

    // 5.3 Đếm chính xác từ tập đơn đã hợp nhất (Tổng Quét = Delivered + Delivering + On-Hold)
    const riderStatsMap = {};
    const newOrdersByRiderCache = {};

    const ensureRiderStat = (rId, rName, fallbackCa, fallbackQuan) => {
      const cleanId = (rId || '').toString().trim();
      if (!/^\d{4,10}$/.test(cleanId)) return null;

      if (!riderStatsMap[cleanId]) {
        const dirInfo = riderDirectory[cleanId] || sheetPerfFallback[cleanId] || {};
        const caResolved = dirInfo.ca || (fallbackCa && fallbackCa.includes('2') ? 'COT 2' : 'COT 1');
        riderStatsMap[cleanId] = {
          id: cleanId,
          name: dirInfo.name || rName || cleanId,
          ca: caResolved,
          quanGiao: dirInfo.quanGiao || fallbackQuan || 'Chưa phân tuyến',
          assigned: 0,
          delivered: 0,
          delivering: 0,
          onHold: 0,
          hvCount: 0,
          quanOrderCounts: {},
          orderInSheet: sheetPerfFallback[cleanId]?.orderInSheet ?? 9999
        };
      }
      if (!newOrdersByRiderCache[cleanId]) newOrdersByRiderCache[cleanId] = [];
      return riderStatsMap[cleanId];
    };

    const ngoaiKhoOrdersMap = new Map();
    const ngoaiKhoByRiderMap = {};
    const treCotOrdersMap = new Map();
    const treCotByRiderMap = {};
    const crossAreaOrdersMap = new Map();
    const crossAreaByRiderMap = {};
    const scanDateFreqMap = new Map();

    mergedRiderOrdersMap.forEach(ord => {
      if (ord.scanDateDDMM) {
        scanDateFreqMap.set(ord.scanDateDDMM, (scanDateFreqMap.get(ord.scanDateDDMM) || 0) + 1);
      }
      const stObj = ensureRiderStat(ord.driverId, ord.driverName, ord.cotRd, ord.quan);
      if (!stObj) return;

      stObj.assigned++;
      if (ord.statusBucket === 'DELIVERED') stObj.delivered++;
      else if (ord.statusBucket === 'DELIVERING') stObj.delivering++;
      else if (ord.statusBucket === 'ON_HOLD') stObj.onHold++;

      if ((ord.isHv || '').toLowerCase() === 'yes') stObj.hvCount++;
      if (ord.quan && ord.quan !== 'Chưa phân tuyến') {
        stObj.quanOrderCounts[ord.quan] = (stObj.quanOrderCounts[ord.quan] || 0) + 1;
      }

      if (ord.isNgoaiKho) {
        ngoaiKhoOrdersMap.set(ord.shipmentId, ord);
        const rKey = stObj.id;
        if (!ngoaiKhoByRiderMap[rKey]) {
          ngoaiKhoByRiderMap[rKey] = {
            id: rKey,
            name: stObj.name,
            ca: stObj.ca,
            quanGiao: stObj.quanGiao,
            soDonNgoaiKho: 0,
            gioQuetMuonNhat: '',
            cotRule: ord.ngoaiKhoRule || ''
          };
        }
        ngoaiKhoByRiderMap[rKey].soDonNgoaiKho++;
        if (ord.scanTimeOnly && (!ngoaiKhoByRiderMap[rKey].gioQuetMuonNhat || ord.scanTimeOnly > ngoaiKhoByRiderMap[rKey].gioQuetMuonNhat)) {
          ngoaiKhoByRiderMap[rKey].gioQuetMuonNhat = ord.scanTimeOnly;
        }
      }
      // Sau 13h45 (COT 1) / sau 17h45 (COT 2) tính ĐỒNG THỜI là cả Trễ COT + Ngoài kho!
      if (ord.isTreCot || ord.isNgoaiKho) {
        treCotOrdersMap.set(ord.shipmentId, ord);
        const rKey = stObj.id;
        if (!treCotByRiderMap[rKey]) {
          treCotByRiderMap[rKey] = {
            id: rKey,
            name: stObj.name,
            ca: stObj.ca,
            quanGiao: stObj.quanGiao,
            soDonTreCot: 0,
            soDonNgoaiKhoKem: 0,
            gioQuetMuonNhat: '',
            cotRule: ord.ngoaiKhoRule || ''
          };
        }
        treCotByRiderMap[rKey].soDonTreCot++;
        if (ord.isNgoaiKho) treCotByRiderMap[rKey].soDonNgoaiKhoKem++;
        if (ord.scanTimeOnly && (!treCotByRiderMap[rKey].gioQuetMuonNhat || ord.scanTimeOnly > treCotByRiderMap[rKey].gioQuetMuonNhat)) {
          treCotByRiderMap[rKey].gioQuetMuonNhat = ord.scanTimeOnly;
        }
      }

      if (riderKv2IdSet.size > 0 && !riderKv2IdSet.has(stObj.id) && !sheetPerfFallback[stObj.id]) {
        crossAreaOrdersMap.set(ord.shipmentId, ord);
        if (!crossAreaByRiderMap[stObj.id]) {
          crossAreaByRiderMap[stObj.id] = { id: stObj.id, name: stObj.name, soDonQuet: 0, trangThai: 'Ngoài TỔNG QUAN RD KV2' };
        }
        crossAreaByRiderMap[stObj.id].soDonQuet++;
      }

      newOrdersByRiderCache[stObj.id].push(ord);
    });

    cachedPerfOrdersByRider = newOrdersByRiderCache;
    cachedNgoaiKhoOrders = Array.from(ngoaiKhoOrdersMap.values()).sort((a, b) => (b.deliveringTime || '').localeCompare(a.deliveringTime || ''));
    cachedTreCotOrders = Array.from(treCotOrdersMap.values()).sort((a, b) => (b.deliveringTime || '').localeCompare(a.deliveringTime || ''));
    cachedCrossAreaOrders = Array.from(crossAreaOrdersMap.values());

    const districtOrderPriority = ['Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh', 'Backup (BK)', 'Chưa phân tuyến'];

    // 5.4 XÂY DỰNG DANH SÁCH PERFORMANCE LIVE CHÍNH XÁC 100% KHỚP SHEET PERFORMANCE TODAY
    // Nếu PERFORMANCE TODAY có dữ liệu (bảng COT 1 / COT 2), lấy đúng số liệu chuẩn của Sheet làm nguồn chính
    // (loại bỏ hoàn toàn lỗi lệch OH/Assigned & lỗi rò rỉ bảng cảnh báo sang COT 2), kèm số đơn HV + Ngoài kho từ DATA INBOUND
    const hasOfficialSheetPerf = sheetPerfCot1.length > 0 || sheetPerfCot2.length > 0;

    const mapRiderToClientObj = (r, isFromSheet = false) => {
      const inbStat = riderStatsMap[r.id] || {};
      const nkInfo = ngoaiKhoByRiderMap[r.id] || null;
      const tcInfo = treCotByRiderMap[r.id] || null;
      let finalQuan = r.quanGiao;
      const topOrderQuan = Object.keys(inbStat.quanOrderCounts || {}).sort((a, b) => inbStat.quanOrderCounts[b] - inbStat.quanOrderCounts[a])[0];

      if (!isFromSheet && (!finalQuan || finalQuan === 'Chưa phân tuyến' || finalQuan === 'Backup (BK)') && topOrderQuan) {
        finalQuan = finalQuan === 'Backup (BK)' ? `${topOrderQuan} (BK)` : topOrderQuan;
      } else if (isFromSheet && finalQuan === 'Backup (BK)' && topOrderQuan) {
        finalQuan = `${topOrderQuan} (BK)`;
      }
      const baseQuan = chuanHoaQuanPerf(finalQuan);
      const assigned = r.assigned || 0;
      const delivered = r.delivered || 0;
      const delivering = r.delivering || 0;
      const onHold = r.onHold || 0;
      const rateNum = assigned > 0 ? Number(((delivered / assigned) * 100).toFixed(1)) : 0;

      return {
        id: r.id,
        name: (r.name || r.id).normalize('NFC').trim(),
        ca: r.ca.includes('2') ? 'COT 2' : 'COT 1',
        quanGiao: finalQuan || 'Chưa phân tuyến',
        baseQuan,
        assigned,
        delivered,
        delivering,
        onHold,
        hvCount: inbStat.hvCount || 0,
        ngoaiKhoCount: nkInfo ? nkInfo.soDonNgoaiKho : 0,
        treCotCount: tcInfo ? tcInfo.soDonTreCot : 0,
        gioQuetMuonNhat: nkInfo ? nkInfo.gioQuetMuonNhat : (tcInfo ? tcInfo.gioQuetMuonNhat : ''),
        rate: rateNum,
        rateStr: `${rateNum.toFixed(1)}%`,
        orderInSheet: r.orderInSheet ?? 9999
      };
    };

    const sortRiders = (arr) => arr.sort((a, b) => {
      const idxA = districtOrderPriority.indexOf(a.baseQuan);
      const idxB = districtOrderPriority.indexOf(b.baseQuan);
      const pA = idxA === -1 ? 99 : idxA;
      const pB = idxB === -1 ? 99 : idxB;
      if (pA !== pB) return pA - pB;
      if (b.assigned !== a.assigned) return b.assigned - a.assigned;
      return a.name.localeCompare(b.name, 'vi');
    });

    let caSangList = [];
    let caChieuList = [];
    if (hasOfficialSheetPerf) {
      caSangList = sortRiders(sheetPerfCot1.map(r => mapRiderToClientObj(r, true)));
      caChieuList = sortRiders(sheetPerfCot2.map(r => mapRiderToClientObj(r, true)));
    } else {
      const fallbackAll = Object.values(riderStatsMap).filter(r => r.assigned > 0).map(r => mapRiderToClientObj(r, false));
      caSangList = sortRiders(fallbackAll.filter(r => r.ca === 'COT 1'));
      caChieuList = sortRiders(fallbackAll.filter(r => r.ca === 'COT 2'));
    }
    const allRiderStats = [...caSangList, ...caChieuList];
    const allRiderMap = {};
    allRiderStats.forEach(r => { allRiderMap[r.id] = r; });

    // Bổ sung thông tin chi tiết (giờ quét muộn, tổng đơn, Ca, Quận) cho 3 bảng Cảnh báo
    const ngoaiKhoAllList = Object.values(ngoaiKhoByRiderMap)
      .map(nk => {
        const rdRef = allRiderMap[nk.id] || sheetPerfFallback[nk.id] || {};
        const tongDon = rdRef.assigned || riderStatsMap[nk.id]?.assigned || nk.soDonNgoaiKho;
        const tyLe = tongDon > 0 ? Number(((nk.soDonNgoaiKho / tongDon) * 100).toFixed(1)) : 0;
        const mucDo = nk.soDonNgoaiKho >= 15 || tyLe >= 25
          ? '⚠️ Cao'
          : (nk.soDonNgoaiKho >= 3 || tyLe >= 5 ? '🟡 Trung bình' : 'ℹ️ Thấp');
        return {
          id: nk.id,
          name: (rdRef.name || nk.name || nk.id).normalize('NFC').trim(),
          ca: rdRef.ca || nk.ca || 'COT 1',
          quanGiao: rdRef.quanGiao || nk.quanGiao || '—',
          soDonNgoaiKho: nk.soDonNgoaiKho,
          tongDon,
          tyLe,
          tyLeStr: `${tyLe.toFixed(1)}%`,
          gioQuetMuonNhat: nk.gioQuetMuonNhat || '',
          cotRule: nk.cotRule || ((rdRef.ca || nk.ca || '').includes('2') ? 'COT 2 (>17h45 • Ngoài kho)' : 'COT 1 (>13h45 • Ngoài kho)'),
          mucDo,
          levelKey: phanLoaiMucDoCanhBaoKey(mucDo)
        };
      })
      .sort((a, b) => b.soDonNgoaiKho - a.soDonNgoaiKho || b.tyLe - a.tyLe)
      .map((item, idx) => ({ stt: idx + 1, ...item }));

    // Danh sách QUÉT TRỄ COT (CHỈ XÉT COT CHÍNH: COT 1 >13h30 • COT 2 >17h30, bao gồm cả đơn >13h45/>17h45 tính đồng thời Trễ COT + Ngoài kho)
    const treCotAllList = Object.values(treCotByRiderMap)
      .map(tc => {
        const rdRef = allRiderMap[tc.id] || sheetPerfFallback[tc.id] || {};
        const tongDon = rdRef.assigned || riderStatsMap[tc.id]?.assigned || tc.soDonTreCot;
        const tyLe = tongDon > 0 ? Number(((tc.soDonTreCot / tongDon) * 100).toFixed(1)) : 0;
        const mucDo = tc.soDonTreCot >= 10 || tyLe >= 20 || (tc.soDonNgoaiKhoKem || 0) >= 5
          ? '⚠️ Cao'
          : (tc.soDonTreCot >= 3 ? '🟡 Trung bình' : 'ℹ️ Thấp');
        return {
          id: tc.id,
          name: (rdRef.name || tc.name || tc.id).normalize('NFC').trim(),
          ca: rdRef.ca || tc.ca || 'COT 1',
          quanGiao: rdRef.quanGiao || tc.quanGiao || '—',
          soDonTreCot: tc.soDonTreCot,
          soDonNgoaiKhoKem: tc.soDonNgoaiKhoKem || 0,
          tongDon,
          tyLe,
          tyLeStr: `${tyLe.toFixed(1)}%`,
          gioQuetMuonNhat: tc.gioQuetMuonNhat || '',
          cotRule: tc.cotRule || ((rdRef.ca || tc.ca || '').includes('2') ? 'COT 2 (>17h30 • Trễ COT)' : 'COT 1 (>13h30 • Trễ COT)'),
          mucDo,
          levelKey: phanLoaiMucDoCanhBaoKey(mucDo)
        };
      })
      .sort((a, b) => b.soDonTreCot - a.soDonTreCot || b.tyLe - a.tyLe)
      .map((item, idx) => ({ stt: idx + 1, ...item }));

    // Top 20 ưu tiên dữ liệu chuẩn >13h45/>17h45 (tránh lẫn Rider ở kho trễ 13h30–13h45 từ Sheet cũ!)
    const ngoaiKhoTop20Enriched = (ngoaiKhoAllList.length > 0 ? ngoaiKhoAllList.slice(0, 20) : sheetNgoaiKhoTop20).map(item => {
      const liveNk = (item.id && ngoaiKhoByRiderMap[item.id]) || Object.values(ngoaiKhoByRiderMap).find(x => chuanHoaTenKey(x.name) === chuanHoaTenKey(item.name));
      const rdRef = (item.id && allRiderMap[item.id]) || (liveNk?.id && allRiderMap[liveNk.id]) || null;
      return {
        ...item,
        id: item.id || liveNk?.id || rdRef?.id || '',
        ca: item.ca || rdRef?.ca || liveNk?.ca || '',
        quanGiao: (item.quanGiao && item.quanGiao !== '—') ? item.quanGiao : (rdRef?.quanGiao || liveNk?.quanGiao || '—'),
        tongDon: item.tongDon || rdRef?.assigned || 0,
        gioQuetMuonNhat: item.gioQuetMuonNhat || liveNk?.gioQuetMuonNhat || '',
        cotRule: item.cotRule || liveNk?.cotRule || ((item.ca || rdRef?.ca || '').includes('2') ? 'COT 2 (>17h45 • Ngoài kho)' : 'COT 1 (>13h45 • Ngoài kho)')
      };
    });

    const ngoaiKhoCot1Don = cachedNgoaiKhoOrders.filter(o => !(o.cotRd || '').includes('2')).length;
    const ngoaiKhoCot2Don = cachedNgoaiKhoOrders.filter(o => (o.cotRd || '').includes('2')).length;
    const treCotCot1Don = cachedTreCotOrders.filter(o => !(o.cotRd || '').includes('2')).length;
    const treCotCot2Don = cachedTreCotOrders.filter(o => (o.cotRd || '').includes('2')).length;

    const finalKhacKhuVucList = sheetKhacKhuVucList.length > 0
      ? sheetKhacKhuVucList
      : Object.values(crossAreaByRiderMap)
          .sort((a, b) => b.soDonQuet - a.soDonQuet)
          .map((x, idx) => ({ stt: idx + 1, ...x }));

    const finalOnHoldNhieuList = (sheetOnHoldNhieuList.length > 0
      ? sheetOnHoldNhieuList
      : allRiderStats
          .filter(r => r.onHold > 0)
          .sort((a, b) => b.onHold - a.onHold)
          .map((r, idx) => {
            const mucDo = r.onHold >= 10 ? '🚨 Rất cao' : (r.onHold >= 6 ? '⚠️ Cao' : (r.onHold >= 3 ? '🟡 Trung bình' : 'ℹ️ Thấp'));
            return {
              stt: idx + 1, id: r.id, name: r.name, ca: r.ca, quanGiao: r.quanGiao,
              onHold: r.onHold, assigned: r.assigned, delivered: r.delivered,
              rate: r.rate, rateStr: r.rateStr, mucDo, levelKey: phanLoaiMucDoCanhBaoKey(mucDo)
            };
          }))
      .map(item => {
        const rdRef = (item.id && allRiderMap[item.id]) || null;
        return {
          ...item,
          ca: item.ca || rdRef?.ca || '—',
          quanGiao: (item.quanGiao && item.quanGiao !== '—') ? item.quanGiao : (rdRef?.quanGiao || '—'),
          assigned: item.assigned || rdRef?.assigned || 0,
          delivered: item.delivered || rdRef?.delivered || 0,
          rateStr: (item.rateStr && item.rateStr !== '—') ? item.rateStr : (rdRef?.rateStr || '—')
        };
      });

    const calcSum = (list, sheetOverride = null) => {
      const assigned = (sheetOverride && sheetOverride.assigned !== null && sheetOverride.assigned > 0)
        ? sheetOverride.assigned
        : list.reduce((s, i) => s + i.assigned, 0);
      const delivered = (sheetOverride && sheetOverride.delivered !== null && sheetOverride.delivered >= 0 && sheetOverride.assigned > 0)
        ? sheetOverride.delivered
        : list.reduce((s, i) => s + i.delivered, 0);
      const delivering = (sheetOverride && sheetOverride.delivering !== null && sheetOverride.assigned > 0)
        ? sheetOverride.delivering
        : list.reduce((s, i) => s + i.delivering, 0);
      const onHold = (sheetOverride && sheetOverride.onHold !== null && sheetOverride.assigned > 0)
        ? sheetOverride.onHold
        : list.reduce((s, i) => s + i.onHold, 0);
      const hvCount = list.reduce((s, i) => s + (i.hvCount || 0), 0);
      const rate = assigned > 0 ? Number(((delivered / assigned) * 100).toFixed(1)) : 0;
      return { riderCount: list.length, assigned, delivered, delivering, onHold, hvCount, rate, rateStr: `${rate.toFixed(1)}%` };
    };

    const tongToanTramObj = calcSum(allRiderStats, hasOfficialSheetPerf ? sheetSummary : null);
    const rawNkOrdersLen = cachedNgoaiKhoOrders.length;
    const tongNgoaiKhoFinal = rawNkOrdersLen > 0
      ? rawNkOrdersLen
      : ((sheetSummary.banNgoaiKho !== null && sheetSummary.banNgoaiKho > 0) ? sheetSummary.banNgoaiKho : 0);
    const tongKhacKvFinal = Math.max(
      cachedCrossAreaOrders.length,
      Number(sheetKhacKvTotalDon || 0),
      (sheetSummary.quetCheoKV !== null && sheetSummary.quetCheoKV > 0) ? sheetSummary.quetCheoKV : 0
    );
    const tongOhWarnFinal = sheetOnHoldNhieuTotalDon > 0
      ? sheetOnHoldNhieuTotalDon
      : finalOnHoldNhieuList.reduce((s, x) => s + (x.onHold || 0), 0);

    const todayVnKey = `${todayParts.yInt}-${String(todayParts.mInt).padStart(2, '0')}-${String(todayParts.dInt).padStart(2, '0')}`;
    const todayDDMMStr = `${String(todayParts.dInt).padStart(2, '0')}/${String(todayParts.mInt).padStart(2, '0')}`;
    let perfDataDateDDMM = '';
    let totalDatedOrdersCount = 0;
    scanDateFreqMap.forEach(c => { totalDatedOrdersCount += c; });
    if (scanDateFreqMap.size > 0) {
      perfDataDateDDMM = Array.from(scanDateFreqMap.entries()).sort((a, b) => b[1] - a[1])[0][0];
    }
    const todayDateOrdersCount = scanDateFreqMap.get(todayDDMMStr) || 0;
    const isStalePrevDayData = Boolean(
      perfDataDateDDMM
      && perfDataDateDDMM !== todayDDMMStr
      && (todayDateOrdersCount === 0 || (totalDatedOrdersCount >= 50 && todayDateOrdersCount < Math.max(10, Math.floor(totalDatedOrdersCount * 0.03))))
    );
    const isBrokenMidSyncSnapshot = (!hasOfficialSheetPerf && tongToanTramObj.delivered === 0 && (sheetSummary.delivered > 0 || (lastValidPerformanceResponse && lastValidPerformanceResponse._vnDay === todayVnKey && (lastValidPerformanceResponse.tongToanTram?.delivered || 0) > 0)));
    if (isBrokenMidSyncSnapshot && lastValidPerformanceResponse && lastValidPerformanceResponse._vnDay === todayVnKey) {
      return buildJsonPack({ ...lastValidPerformanceResponse, restoredFromCache: true });
    }

    const payload = {
      success: true,
      _vnDay: todayVnKey,
      todayDDMM: todayDDMMStr,
      dataDateDDMM: perfDataDateDDMM || todayDDMMStr,
      isStalePrevDayData,
      lastUpdate: sheetSummary.lastUpdate || new Date().toLocaleTimeString('vi-VN'),
      fetchedAt: new Date().toLocaleTimeString('vi-VN'),
      sourceSheet: rawSheetTitle,
      templateSheet: viewSheetTitle,
      onHoldSheet: ohSheetTitle,
      tongToanTram: {
        ...tongToanTramObj,
        tua1: sheetSummary.tua1 ?? 0,
        tua3: sheetSummary.tua3 ?? 0,
        banNgoaiKho: tongNgoaiKhoFinal,
        treCotCount: cachedTreCotOrders.length,
        quetCheoKV: tongKhacKvFinal
      },
      tongCaSang: calcSum(caSangList),
      tongCaChieu: calcSum(caChieuList),
      caSangList,
      caChieuList,
      canhBaoVanHanh: {
        ngoaiKho: {
          tongDon: tongNgoaiKhoFinal,
          tongTop20Don: ngoaiKhoTop20Enriched.reduce((s, x) => s + (x.soDonNgoaiKho || 0), 0),
          tongDonCot1: ngoaiKhoCot1Don,
          tongDonCot2: ngoaiKhoCot2Don,
          soRider: ngoaiKhoAllList.length || ngoaiKhoTop20Enriched.length,
          ruleText: 'Ngoài kho: COT 1 sau 13h45 • COT 2 sau 17h45',
          top20List: ngoaiKhoTop20Enriched,
          allList: ngoaiKhoAllList
        },
        treCot: {
          tongDon: cachedTreCotOrders.length,
          tongDonCot1: treCotCot1Don,
          tongDonCot2: treCotCot2Don,
          soRider: treCotAllList.length,
          ruleText: 'Quét trễ COT (chỉ xét COT chính): COT 1 sau 13h30 • COT 2 sau 17h30 (gồm cả >13h45 / >17h45 tính đồng thời Trễ COT + Ngoài kho)',
          list: treCotAllList
        },
        khacKhuVuc: {
          tongDon: tongKhacKvFinal,
          soRider: finalKhacKhuVucList.length,
          list: finalKhacKhuVucList
        },
        onHoldNhieu: {
          tongDon: tongOhWarnFinal,
          soRider: finalOnHoldNhieuList.length,
          soRatCao: finalOnHoldNhieuList.filter(x => x.levelKey === 'RAT_CAO').length,
          soCao: finalOnHoldNhieuList.filter(x => x.levelKey === 'CAO').length,
          list: finalOnHoldNhieuList
        }
      }
    };

    const pack = buildJsonPack(payload);
    // Chỉ lưu vào cache lastValidPerformanceResponse nếu dữ liệu hợp lệ (không ghi đè bản có Delivered > 0 bằng bản lỗi 0 Delivered trong cùng ngày)
    const shouldSaveCache = (allRiderStats.length > 0 || cachedTodayOnHoldOrders.length > 0) &&
      !(payload.tongToanTram.delivered === 0 && lastValidPerformanceResponse && lastValidPerformanceResponse._vnDay === todayVnKey && (lastValidPerformanceResponse.tongToanTram?.delivered || 0) > 0);
    if (shouldSaveCache) {
      lastValidPerformanceResponse = payload;
      lastValidPerformancePack = pack;
      lastPerfComputeTime = Date.now();
    }

    return pack;
    })().finally(() => {
      perfComputeInFlight = null;
    });
}

// 2.1 API: XEM CHI TIẾT MÃ ĐƠN CỦA TỪNG RIDER (HỖ TRỢ LỌC NGOÀI KHO / QUÉT CHÉO KV)
app.get('/api/performance-rider-orders', requireMenuView('performance'), async (req, res) => {
  try {
    const { riderId, ca, quan, mode } = req.query;
    const modeUpper = String(mode || '').toUpperCase();
    let orders = [];

    if (modeUpper === 'NGOAI_KHO' || modeUpper === 'TRE_COT' || modeUpper === 'TRE_COT_ALL') {
      if (modeUpper === 'TRE_COT') {
        orders = cachedTreCotOrders.slice();
      } else if (modeUpper === 'TRE_COT_ALL') {
        const dedup = new Map();
        [...cachedNgoaiKhoOrders, ...cachedTreCotOrders].forEach(o => { if (o && o.shipmentId) dedup.set(o.shipmentId, o); });
        orders = Array.from(dedup.values()).sort((a, b) => (b.deliveringTime || '').localeCompare(a.deliveringTime || ''));
      } else {
        orders = cachedNgoaiKhoOrders.slice();
      }
      if (riderId && riderId !== 'ALL') {
        orders = orders.filter(o => String(o.driverId) === String(riderId));
      }
      if (ca && ca !== 'ALL') {
        const isCot2 = ca.toUpperCase().includes('2');
        orders = orders.filter(o => isCot2 ? (o.cotRd || '').includes('2') : !(o.cotRd || '').includes('2'));
      }
    } else if (modeUpper === 'CROSS_AREA') {
      orders = cachedCrossAreaOrders.slice();
      if (riderId && riderId !== 'ALL') {
        orders = orders.filter(o => String(o.driverId) === String(riderId));
      }
    } else if (riderId && riderId !== 'ALL') {
      orders = cachedPerfOrdersByRider[riderId] || [];
    } else {
      const seenShipIds = new Set();
      cachedTodayOnHoldOrders.forEach(oh => {
        seenShipIds.add(oh.shipmentId);
        orders.push(oh);
      });
      Object.keys(cachedPerfOrdersByRider).forEach(rId => {
        (cachedPerfOrdersByRider[rId] || []).forEach(o => {
          if (!seenShipIds.has(o.shipmentId)) {
            seenShipIds.add(o.shipmentId);
            orders.push(o);
          }
        });
      });

      if (ca && ca !== 'ALL') {
        const isCot2 = ca.toUpperCase().includes('2');
        orders = orders.filter(o => isCot2 ? (o.cotRd || '').includes('2') : !(o.cotRd || '').includes('2'));
      }
      if (quan && quan !== 'ALL') {
        const qNorm = chuanHoaQuanPerf(quan);
        orders = orders.filter(o => o.quan === qNorm);
      }
    }

    const enrichedOrders = orders.map(o => {
      const tc = (typeof ngoaiKhoTransferCache !== 'undefined' && o && o.shipmentId)
        ? (ngoaiKhoTransferCache.get(String(o.shipmentId).trim()) || null)
        : null;
      return tc ? { ...o, transferCheck: tc } : o;
    });
    res.json({ success: true, orders: enrichedOrders });
  } catch (e) {
    res.status(500).json({ success: false, orders: [], error: e.message });
  }
});
// Bộ nhớ lưu ngầm dữ liệu Hàng Hóa hợp lệ gần nhất + Pre-Gzip ETag 20s (chống nghẽn CPU khi 300+ user poll)
let lastValidHangHoaResponse = null;
let lastValidHangHoaPack = null;
let lastHangHoaComputeTime = 0;
let hangHoaComputeInFlight = null;

// Hàm chuẩn hóa trạng thái đơn HV theo đúng quy tắc vận hành
function chuanHoaTrangThaiBanGiaoHv(rawStatus, idRd, tenRd) {
  const st = (rawStatus || '').toString().trim().toLowerCase();
  const hasRd = Boolean(idRd && idRd !== '0' && idRd !== '—' && idRd !== '-') ||
                Boolean(tenRd && tenRd !== '0' && tenRd !== '—' && tenRd !== '-');

  if (st.includes('delivered') && !st.includes('undelivered')) return 'Giao thành công';
  if (st.includes('giao thành công') || st.includes('thanh cong')) return 'Giao thành công';

  if (st.includes('onhold') || st.includes('on_hold') || st.includes('on-hold') || st.includes('chờ kho xử lý')) {
    return 'Chờ kho xử lý';
  }

  if (st.includes('delivering') || st.includes('đang đi giao')) {
    return 'Đang đi giao';
  }

  if (st.includes('lmhub_received') || st.includes('chờ bàn giao') || !hasRd) {
    return 'Chờ bàn giao';
  }

  return rawStatus || 'Chờ bàn giao';
}

async function sendHangHoaForRequest(req, res, pack) {
  if (req.authAccess?.role === 'RIDER' && isDemoRiderId(req.authAccess.id)) {
    try {
      const rPack = await fetchRiderDataCached(false).catch(() => null);
      const extras = buildDemoContextExtras(rPack?.data?.dateHeaders || [], rPack?.data?.riders || []);
      const demoZoneSet = new Set(extras.demoOrders.map(o => String(o.zoneId || '').trim().toUpperCase()).filter(Boolean));
      const baseData = pack?.data || lastValidHangHoaResponse || {};
      const realOrders = Array.isArray(baseData.cachedInboundOrders) ? baseData.cachedInboundOrders : [];
      // Loại bỏ đơn thật trùng chính xác Zone demo để số lượng đơn test (2 / 5 / 3 / 1 / 0) luôn chuẩn xác 100%
      const filteredReal = demoZoneSet.size > 0
        ? realOrders.filter(o => !demoZoneSet.has(String(o.zoneId || '').trim().toUpperCase()))
        : realOrders;
      return res.json({
        ...baseData,
        cachedInboundOrders: [...extras.demoOrders, ...filteredReal],
        demoMode: demoRiderSandbox.mode
      });
    } catch (e) {}
  }
  return sendJsonPack(req, res, pack);
}

// 3. API: HÀNG HÓA - ĐỌC ĐỒNG THỜI "DATA INBOUND" & BẢNG "BÀN GIAO HV" TRÊN "PENDING ATTEMPT" (SWR + PRE-GZIP)
app.get('/api/hang-hoa-data', requireAuth, async (req, res) => {
  try {
    const nowMs = Date.now();
    const force = req.query.force === '1';
    const ageMs = nowMs - lastHangHoaComputeTime;
    // Giữ SWR tối đa 90s (tự làm mới nền sau 30s) để KHÔNG bao giờ kẹt số cũ 5 phút khi DATA INBOUND vừa đổ đơn mới!
    if (!force && lastValidHangHoaPack && ageMs < 90000) {
      if (ageMs >= 30000 && !hangHoaComputeInFlight) {
        triggerHangHoaComputeBackground();
      }
      return await sendHangHoaForRequest(req, res, lastValidHangHoaPack);
    }
    if (!force && hangHoaComputeInFlight) {
      const sharedPack = await hangHoaComputeInFlight;
      return await sendHangHoaForRequest(req, res, sharedPack);
    }

    const computeJob = runHangHoaComputeJob();
    hangHoaComputeInFlight = computeJob;
    const finalPack = await computeJob;
    return await sendHangHoaForRequest(req, res, finalPack);
  } catch (error) {
    console.warn('Lỗi đọc Hàng Hóa:', error.message);
    if (lastValidHangHoaPack) return await sendHangHoaForRequest(req, res, lastValidHangHoaPack);
    res.status(500).json({ success: false, error: error.message });
  }
});

function triggerHangHoaComputeBackground() {
  if (hangHoaComputeInFlight) return hangHoaComputeInFlight;
  const p = runHangHoaComputeJob().catch(() => null);
  hangHoaComputeInFlight = p;
  return p;
}

function runHangHoaComputeJob() {
  return (async () => {
    const batchRes = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
      ranges: [
        "'DATA INBOUND'!A2:V",
        "'PENDING ATTEMPT'!A1:Z"
      ]
    });

    const valueRanges = batchRes.data.valueRanges || [];
    const allRows = valueRanges[0]?.values || [];
    const pendingAttemptRows = valueRanges[1]?.values || [];
    const nowTimeStr = new Date().toLocaleTimeString('vi-VN');

    // Lập từ điển tra cứu nhanh từ DATA INBOUND (kiểm tra whs_id = VNWL và trạng thái gốc)
    const inboundLookupMap = new Map();
    allRows.forEach(r => {
      const sId = (r[0] || '').toString().trim();
      if (!sId) return;
      inboundLookupMap.set(sId, {
        zoneId: (r[1] || '').toString().trim(),
        idRd: (r[4] || '').toString().trim(),
        tenRd: (r[5] || '').toString().trim(),
        onHoldReason: ((r[8] || r[17]) || '').toString().trim(),
        whsId: (r[9] || '').toString().trim(),
        rawStatus: (r[10] || '').toString().trim(),
        deliveringTime: (r[11] || '').toString().trim(),
        isHv: (r[12] || '').toString().trim(),
        quan: (r[13] || '').toString().trim(),
        phuong: (r[14] || '').toString().trim(),
        cotRd: ((r[15] || r[20]) || '').toString().trim()
      });
    });

    // 1. Trích xuất thời gian "Last update" và bảng "BÀN GIAO TRẠNG THÁI ĐƠN HÀNG HV" từ tab PENDING ATTEMPT
    let sheetUpdateStr = '';
    let banGiaoHv = [];
    let hvHeaderRowIdx = -1;
    let hvStartColIdx = -1;

    for (let r = 0; r < pendingAttemptRows.length; r++) {
      const row = pendingAttemptRows[r] || [];
      for (let c = 0; c < row.length; c++) {
        const cellText = (row[c] || '').toString().trim();
        if (cellText.toLowerCase().startsWith('last update:')) {
          sheetUpdateStr = cellText.replace(/^last update:\s*/i, '').trim();
        }
        if (
          hvHeaderRowIdx === -1 &&
          cellText.toLowerCase() === 'mã đơn' &&
          (row[c + 1] || '').toString().trim().toLowerCase().includes('zone')
        ) {
          hvHeaderRowIdx = r;
          hvStartColIdx = c;
        }
      }
    }

    if (hvHeaderRowIdx !== -1 && hvStartColIdx !== -1) {
      for (let r = hvHeaderRowIdx + 1; r < pendingAttemptRows.length; r++) {
        const row = pendingAttemptRows[r] || [];
        let rawMaDon = (row[hvStartColIdx] || '').toString().trim();
        if (!rawMaDon) continue;

        const baseShipId = rawMaDon.split(/\s*-\s*/)[0].trim();
        const inbInfo = inboundLookupMap.get(baseShipId) || {};

        const whsIdUpper = (inbInfo.whsId || '').toUpperCase();
        const isIpOrder = whsIdUpper.includes('VNWL') || rawMaDon.toLowerCase().includes('đơn ip');
        const finalMaDon = isIpOrder ? `${baseShipId} - đơn IP` : baseShipId;

        const idRdVal = (row[hvStartColIdx + 3] || inbInfo.idRd || '').toString().trim();
        const tenRdVal = (row[hvStartColIdx + 4] || inbInfo.tenRd || '').toString().trim();
        const rawTt = (row[hvStartColIdx + 7] || inbInfo.rawStatus || '').toString().trim();
        const trangThaiChuan = chuanHoaTrangThaiBanGiaoHv(rawTt, idRdVal, tenRdVal);

        banGiaoHv.push({
          maDon: finalMaDon,
          isIp: isIpOrder,
          whsId: inbInfo.whsId || '',
          zoneId: (row[hvStartColIdx + 1] || inbInfo.zoneId || '').toString().trim(),
          quanPhuong: (row[hvStartColIdx + 2] || `${inbInfo.quan || ''} - ${inbInfo.phuong || ''}`).toString().trim(),
          idRd: idRdVal,
          tenRd: tenRdVal,
          cotRd: (row[hvStartColIdx + 5] || inbInfo.cotRd || '').toString().trim(),
          thoiGianQuet: (row[hvStartColIdx + 6] || inbInfo.deliveringTime || '').toString().trim(),
          trangThai: trangThaiChuan,
          lyDoOnhold: (row[hvStartColIdx + 8] || inbInfo.onHoldReason || '').toString().trim()
        });
      }
    }

    // NẾU SHEET "DATA INBOUND" ĐANG TRỐNG TẠM THỜI DO ĐANG CHẠY ĐỒNG BỘ -> TRẢ VỀ BẢN LƯU NGẦM GẦN NHẤT ĐỂ KHÔNG BỊ HIỆN 0
    if (allRows.length === 0 && lastValidHangHoaResponse) {
      return buildJsonPack({
        ...lastValidHangHoaResponse,
        banGiaoHv: banGiaoHv.length > 0 ? banGiaoHv : (lastValidHangHoaResponse.banGiaoHv || []),
        restoredFromCache: true
      });
    }

    // 2. Chỉ lấy đơn pending chưa gán Rider (LMHub_Received & trống cột F - Driver Name)
    const rows = allRows.filter(r => (r[10] || '').toString().trim() === 'LMHub_Received' && !(r[5] || '').toString().trim());

    let pendingMP = 0, pendingWH = 0, pendingHV = 0;
    const groupMap = {};
    rows.forEach(r => {
      const whsId = (r[9] || '').toString().trim();
      if (whsId && whsId !== '0' && whsId.toLowerCase() !== 'trong' && whsId.toLowerCase() !== 'trống') {
        pendingWH++;
      } else {
        pendingMP++;
      }
      if ((r[12] || '').toString().trim().toLowerCase() === 'yes') pendingHV++;

      const quan = (r[13] || '').toString().trim();
      const phuong = (r[14] || '').toString().trim();
      const key = `${quan}||${phuong}`;
      if (!groupMap[key]) groupMap[key] = { quan, phuong, soLuong: 0 };
      groupMap[key].soLuong++;
    });

    const groups = Object.values(groupMap);

    const orderQ2 = ['an khánh', 'an lợi đông', 'an phú', 'thảo điền', 'thủ thiêm', 'bình trưng đông', 'bình trưng tây', 'thạnh mỹ lợi', 'cát lái'];
    const orderQ7 = ['phú thuận', 'tân hưng', 'tân kiểng', 'tân phong', 'tân quy', 'tân phú', 'tân thuận đông', 'tân thuận tây', 'bình thuận', 'phú mỹ'];
    const orderQ9 = ['phước bình', 'phước long a', 'phước long b'];

    function groupsByDistrict(keyword) {
      return groups
        .filter(g => (g.quan || '').toLowerCase().includes(keyword.toLowerCase()))
        .map(g => ({ quan: g.quan, phuong: g.phuong, soLuong: g.soLuong }))
        .sort((a, b) => {
          const kw = keyword.toLowerCase();
          const pA = (a.phuong || '').toLowerCase();
          const pB = (b.phuong || '').toLowerCase();

          let idxA = 999, idxB = 999;
          if (kw.includes('quận 2')) {
            idxA = orderQ2.findIndex(item => pA.includes(item));
            idxB = orderQ2.findIndex(item => pB.includes(item));
          } else if (kw.includes('quận 7')) {
            idxA = orderQ7.findIndex(item => pA.includes(item));
            idxB = orderQ7.findIndex(item => pB.includes(item));
          } else if (kw.includes('quận 9')) {
            idxA = orderQ9.findIndex(item => pA.includes(item));
            idxB = orderQ9.findIndex(item => pB.includes(item));
          }

          if (idxA === -1) idxA = 999;
          if (idxB === -1) idxB = 999;
          if (idxA !== 999 || idxB !== 999) {
            if (idxA !== idxB) return idxA - idxB;
          }

          const numA = parseInt((pA.match(/\d+/) || [])[0], 10);
          const numB = parseInt((pB.match(/\d+/) || [])[0], 10);
          if (!isNaN(numA) && !isNaN(numB) && numA !== numB) return numA - numB;

          return pA.localeCompare(pB, 'vi');
        });
    }

    const phuongQuan2 = groupsByDistrict('quận 2');
    const phuongQuan4 = groupsByDistrict('quận 4');
    const phuongQuan7 = groupsByDistrict('quận 7');
    const phuongQuan9 = groupsByDistrict('quận 9');
    const phuongBinhThanh = groupsByDistrict('bình thạnh');

    const countDistrict = (keyword) => groups.filter(g => (g.quan || '').toLowerCase().includes(keyword.toLowerCase())).reduce((s, g) => s + g.soLuong, 0);

    const kpi = {
      tongDon: rows.length,
      q2: countDistrict('quận 2'),
      q4: countDistrict('quận 4'),
      q7: countDistrict('quận 7'),
      q9: countDistrict('quận 9'),
      bt: countDistrict('bình thạnh'),
      donMp: pendingMP,
      donWh: pendingWH,
      donHv: pendingHV,
      lastUpdate: sheetUpdateStr || nowTimeStr,
    };

    const sortedGroups = [...groups].sort((a, b) => b.soLuong - a.soLuong);
    const top5Phuong = sortedGroups.slice(0, 5).map((g, idx) => ({
      hang: `#${idx + 1}`,
      ten: g.phuong,
      quan: g.quan,
      soLuong: g.soLuong,
    }));

    const mapped = rows.map(r => ({
      shipmentId: (r[0] || '').toString().trim(),
      zoneId: (r[1] || '').toString().trim(),
      receivedTime: (r[6] || '').toString().trim(),
      quan: (r[13] || '').toString().trim(),
      phuong: (r[14] || '').toString().trim(),
      loaiHang: (r[9] && r[9].toString().trim() !== '' && r[9].toString().trim() !== '0' && r[9].toString().toLowerCase() !== 'trong' && r[9].toString().toLowerCase() !== 'trống') ? 'WH' : 'MP',
      isHv: (r[12] || '').toString().trim()
    }));

    const responsePayload = {
      kpi,
      top5Phuong,
      phuongQuan2,
      phuongQuan4,
      phuongQuan7,
      phuongQuan9,
      phuongBinhThanh,
      banGiaoHv,
      allRowsCount: allRows.length,
      cachedInboundOrders: mapped
    };

    const pack = buildJsonPack(responsePayload);

    // Lưu ngầm vào bộ nhớ Server khi Sheet có dữ liệu hợp lệ
    if (allRows.length > 0 && (rows.length > 0 || !lastValidHangHoaResponse)) {
      lastValidHangHoaResponse = responsePayload;
      lastValidHangHoaPack = pack;
      lastHangHoaComputeTime = Date.now();
    } else if (rows.length > 0) {
      lastValidHangHoaResponse = responsePayload;
      lastValidHangHoaPack = pack;
      lastHangHoaComputeTime = Date.now();
    } else if (lastValidHangHoaResponse && banGiaoHv.length > 0) {
      // Sheet DATA INBOUND đang tạm trống/đang nạp giữa chừng -> giữ tạm số cũ nhưng KHÔNG gia hạn TTL để lượt gọi sau đọc lại ngay!
      lastValidHangHoaResponse.banGiaoHv = banGiaoHv;
      lastValidHangHoaPack = buildJsonPack({ ...lastValidHangHoaResponse, restoredFromCache: true });
      lastHangHoaComputeTime = Date.now() - 75000;
    }

    return pack;
    })().finally(() => {
      hangHoaComputeInFlight = null;
    });
}

// 3.5 API: ĐỌC DỮ LIỆU HÀNG HÓA INBOUND (TỪNG NGÀY TỪ GID=744743139 & HÔM NAY TỪ GID=909229938)
const SPREADSHEET_BAO_CAO_INBOUND_ID = '15zUl_3k3AEYL1Otl0pjSCAxoZiK-ND-sQU2MqsfGfAY';
const GID_INBOUND_LUU_DAILY = 744743139;
const GID_INBOUND_HOM_NAY = 909229938;
let lastValidInboundResponse = null;

// Hàm chuẩn hóa tên Quận về 5 quận KV2
function chuanHoaQuanKV2(rawQ) {
  const s = (rawQ || '').toString().toLowerCase().trim();
  if (s.includes('quận 2') || s === 'q2') return 'Quận 2';
  if (s.includes('quận 4') || s === 'q4') return 'Quận 4';
  if (s.includes('quận 7') || s === 'q7') return 'Quận 7';
  if (s.includes('quận 9') || s === 'q9') return 'Quận 9';
  if (s.includes('bình thạnh') || s === 'bt') return 'Bình Thạnh';
  return (rawQ || '').toString().trim();
}

// Hàm sắp xếp Phường từ nhỏ tới lớn theo chuẩn KV2
function sapXepPhuongKV2(listPhuong, quanKeyword) {
  const orderQ2 = ['an khánh', 'an lợi đông', 'an phú', 'thảo điền', 'thủ thiêm', 'bình trưng đông', 'bình trưng tây', 'thạnh mỹ lợi', 'cát lái'];
  const orderQ7 = ['phú thuận', 'tân hưng', 'tân kiểng', 'tân phong', 'tân quy', 'tân phú', 'tân thuận đông', 'tân thuận tây', 'bình thuận', 'phú mỹ'];
  const orderQ9 = ['phước bình', 'phước long a', 'phước long b'];
  const kw = (quanKeyword || '').toLowerCase();

  return [...(listPhuong || [])].sort((a, b) => {
    const pA = (a.phuong || '').toLowerCase();
    const pB = (b.phuong || '').toLowerCase();
    let idxA = 999, idxB = 999;

    if (kw.includes('quận 2')) {
      idxA = orderQ2.findIndex(item => pA.includes(item));
      idxB = orderQ2.findIndex(item => pB.includes(item));
    } else if (kw.includes('quận 7')) {
      idxA = orderQ7.findIndex(item => pA.includes(item));
      idxB = orderQ7.findIndex(item => pB.includes(item));
    } else if (kw.includes('quận 9')) {
      idxA = orderQ9.findIndex(item => pA.includes(item));
      idxB = orderQ9.findIndex(item => pB.includes(item));
    }

    if (idxA === -1) idxA = 999;
    if (idxB === -1) idxB = 999;
    if (idxA !== 999 || idxB !== 999) {
      if (idxA !== idxB) return idxA - idxB;
    }

    const numA = parseInt((pA.match(/\d+/) || [])[0], 10);
    const numB = parseInt((pB.match(/\d+/) || [])[0], 10);
    if (!isNaN(numA) && !isNaN(numB) && numA !== numB) return numA - numB;

    return pA.localeCompare(pB, 'vi');
  });
}

// Hàm bóc tách 1 khối Pivot (4 cột: Quận cũ | COT RC | Phường cũ | COUNTA of shipment_id)
function parseKhoiPivotInbound(rows, headerRowIdx, startCol, rawTitle = '') {
  let currentQuan = '';
  let currentCot = 'COT 1';
  let sumCot1 = 0, sumCot2 = 0;
  const wardMap = {}; // key: quan||phuong -> { quan, phuong, cot1, cot2, soLuong }
  const mapCot1 = {};
  const mapCot2 = {};

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const qRaw = (row[startCol] || '').toString().trim();
    const cotRaw = (row[startCol + 1] || '').toString().trim();
    const phuongRaw = (row[startCol + 2] || '').toString().trim();
    const countRaw = (row[startCol + 3] || '').toString().trim();
    const soLuong = parseInt(countRaw.replace(/[^\d]/g, ''), 10) || 0;

    if (!qRaw && !cotRaw && !phuongRaw && !countRaw) continue;

    const qLower = qRaw.toLowerCase();
    const cotLower = cotRaw.toLowerCase();
    const pLower = phuongRaw.toLowerCase();

    if (qLower.includes('grand total') || qLower.includes('tổng cộng')) break;
    if (qLower.includes('total') || qLower.includes('tổng')) continue;

    if (qRaw !== '' && !qLower.includes('quận cũ')) {
      currentQuan = chuanHoaQuanKV2(qRaw);
    }

    if (cotLower.includes('total') || cotLower.includes('tổng')) continue;
    if (cotRaw !== '' && !cotLower.includes('cot rc')) {
      currentCot = cotRaw.toUpperCase().includes('2') ? 'COT 2' : 'COT 1';
    }

    if (phuongRaw !== '' && !pLower.includes('phường cũ') && !pLower.includes('total') && soLuong > 0 && currentQuan) {
      const key = `${currentQuan}||${phuongRaw}`;
      if (!wardMap[key]) {
        wardMap[key] = { quan: currentQuan, phuong: phuongRaw, cot1: 0, cot2: 0, soLuong: 0 };
      }
      if (currentCot === 'COT 2') {
        wardMap[key].cot2 += soLuong;
        sumCot2 += soLuong;
        mapCot2[key] = (mapCot2[key] || 0) + soLuong;
      } else {
        wardMap[key].cot1 += soLuong;
        sumCot1 += soLuong;
        mapCot1[key] = (mapCot1[key] || 0) + soLuong;
      }
      wardMap[key].soLuong += soLuong;
    }
  }

  return buildInboundDayObject(rawTitle, wardMap, mapCot1, mapCot2, sumCot1, sumCot2);
}

// Hàm đóng gói dữ liệu 1 ngày Inbound chuẩn cho Frontend
function buildInboundDayObject(rawTitle, wardMap, mapCot1, mapCot2, sumCot1, sumCot2, extra = {}) {
  const allWards = Object.values(wardMap);
  const byQuan = (qName) => {
    const list = sapXepPhuongKV2(allWards.filter(w => w.quan === qName), qName);
    const cot1 = list.reduce((s, i) => s + i.cot1, 0);
    const cot2 = list.reduce((s, i) => s + i.cot2, 0);
    return { list, cot1, cot2, tong: cot1 + cot2 };
  };

  const dQ2 = byQuan('Quận 2');
  const dQ4 = byQuan('Quận 4');
  const dQ7 = byQuan('Quận 7');
  const dQ9 = byQuan('Quận 9');
  const dBT = byQuan('Bình Thạnh');

  const tongDon = sumCot1 + sumCot2;

  const formatCotList = (mObj) => Object.keys(mObj).map(k => {
    const [quan, phuong] = k.split('||');
    return { quan, phuong, soLuong: mObj[k] };
  });

  // Trích xuất ngày DD/MM/YYYY từ tiêu đề "--- DỮ LIỆU LƯU NGÀY: Thứ Năm - 05/11/2026 18:01:40 ---"
  const cleanTitle = (rawTitle || '').replace(/^-+\s*|\s*-+$/g, '').replace(/^DỮ LIỆU LƯU NGÀY:\s*/i, '').trim();
  const dateMatch = cleanTitle.match(/(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/);
  const ngayStr = dateMatch ? dateMatch[1] : (cleanTitle || 'Hôm nay');
  const shortNgay = dateMatch ? dateMatch[1].substring(0, 5) : ngayStr;

  return {
    rawTitle: cleanTitle || 'Hôm nay',
    ngay: ngayStr,
    shortNgay: shortNgay,
    tongDonKhuVuc: tongDon,
    tongCot1: sumCot1,
    tongCot2: sumCot2,
    tongMP: extra.tongMP || 0,
    tongWH: extra.tongWH || 0,
    tongHV: extra.tongHV || 0,
    q2: dQ2.tong, q2Cot1: dQ2.cot1, q2Cot2: dQ2.cot2, phuongQ2: dQ2.list,
    q4: dQ4.tong, q4Cot1: dQ4.cot1, q4Cot2: dQ4.cot2, phuongQ4: dQ4.list,
    q7: dQ7.tong, q7Cot1: dQ7.cot1, q7Cot2: dQ7.cot2, phuongQ7: dQ7.list,
    q9: dQ9.tong, q9Cot1: dQ9.cot1, q9Cot2: dQ9.cot2, phuongQ9: dQ9.list,
    bt: dBT.tong, btCot1: dBT.cot1, btCot2: dBT.cot2, phuongBT: dBT.list,
    tongPhuong: dQ2.list.length + dQ4.list.length + dQ7.list.length + dQ9.list.length + dBT.list.length,
    chiTietCot1: formatCotList(mapCot1),
    chiTietCot2: formatCotList(mapCot2)
  };
}

// Hàm tự động nhận diện và đọc dữ liệu từ 1 Sheet (Hỗ trợ cả LƯU DAILY nhiều cột, Pivot Table 1 khối, hoặc Bảng Raw Shipment_ID)
function parseInboundSheetUniversal(rows, defaultTitle = 'Hôm nay') {
  if (!rows || rows.length === 0) return [];

  // 1. Kiểm tra nếu là bảng Raw Orders (Cột A là shipment_id)
  const firstRowStr = (rows[0] || []).map(c => (c || '').toString().toLowerCase().trim());
  if (firstRowStr.includes('shipment_id')) {
    const idxShip = firstRowStr.indexOf('shipment_id');
    const idxWhs = firstRowStr.findIndex(h => h.includes('whs_id'));
    const idxHv = firstRowStr.findIndex(h => h === 'hv' || h.includes('is_hv'));
    const idxCot = firstRowStr.findIndex(h => h.includes('cot'));
    const idxQuan = firstRowStr.findIndex(h => h.includes('quận'));
    const idxPhuong = firstRowStr.findIndex(h => h.includes('phường'));

    const seenIds = new Set();
    const wardMap = {};
    const mapCot1 = {}, mapCot2 = {};
    let sumCot1 = 0, sumCot2 = 0, tongMP = 0, tongWH = 0, tongHV = 0;

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const sId = (row[idxShip] || '').toString().trim();
      if (!sId || seenIds.has(sId)) continue;
      seenIds.add(sId);

      const qName = chuanHoaQuanKV2(idxQuan !== -1 ? row[idxQuan] : row[14]);
      const pName = ((idxPhuong !== -1 ? row[idxPhuong] : row[15]) || 'Chưa rõ').toString().trim();
      const cotVal = ((idxCot !== -1 ? row[idxCot] : row[13]) || '').toString().toUpperCase();
      const whsVal = ((idxWhs !== -1 ? row[idxWhs] : row[9]) || '').toString().trim();
      const hvVal = ((idxHv !== -1 ? row[idxHv] : row[12]) || '').toString().trim().toLowerCase();

      if (!qName) continue;
      if (whsVal && whsVal !== '0' && whsVal.toLowerCase() !== 'nan') tongWH++; else tongMP++;
      if (hvVal === 'yes') tongHV++;

      const key = `${qName}||${pName}`;
      if (!wardMap[key]) wardMap[key] = { quan: qName, phuong: pName, cot1: 0, cot2: 0, soLuong: 0 };

      if (cotVal.includes('2')) {
        wardMap[key].cot2++;
        sumCot2++;
        mapCot2[key] = (mapCot2[key] || 0) + 1;
      } else {
        wardMap[key].cot1++;
        sumCot1++;
        mapCot1[key] = (mapCot1[key] || 0) + 1;
      }
      wardMap[key].soLuong++;
    }

    return [buildInboundDayObject(defaultTitle, wardMap, mapCot1, mapCot2, sumCot1, sumCot2, { tongMP, tongWH, tongHV })];
  }

  // 2. Quét ngang tìm tất cả các khối Pivot (LƯU DAILY có nhiều khối ngày hoặc Pivot Table INBOUND có 1 khối)
  const blocks = [];
  const maxScanRow = Math.min(5, rows.length);
  for (let r = 0; r < maxScanRow; r++) {
    const rowArr = rows[r] || [];
    for (let c = 0; c < rowArr.length; c++) {
      const cell = (rowArr[c] || '').toString().trim().toLowerCase();
      const nextCell1 = (rowArr[c + 1] || '').toString().trim().toLowerCase();
      const nextCell2 = (rowArr[c + 2] || '').toString().trim().toLowerCase();
      if (
        (cell === 'quận cũ' || cell === 'quận') &&
        (nextCell1.includes('cot') || nextCell2.includes('phường'))
      ) {
        let blockTitle = defaultTitle;
        if (r > 0 && rows[r - 1] && rows[r - 1][c]) {
          blockTitle = rows[r - 1][c].toString().trim();
        }
        blocks.push({ headerRowIdx: r, startCol: c, title: blockTitle });
      }
    }
    if (blocks.length > 0) break;
  }

  const parsedDays = blocks
    .map(b => parseKhoiPivotInbound(rows, b.headerRowIdx, b.startCol, b.title))
    .filter(d => d.tongDonKhuVuc > 0);

  return parsedDays;
}

let lastValidInboundPack = null;
let lastInboundComputeTime = 0;
let inboundComputeInFlight = null;

app.get('/api/hang-hoa-inbound', requireAuth, async (req, res) => {
  try {
    const nowMs = Date.now();
    if (!req.query.force && lastValidInboundPack && (nowMs - lastInboundComputeTime < 45000)) {
      return sendJsonPack(req, res, lastValidInboundPack);
    }
    if (!req.query.force && inboundComputeInFlight) {
      const sharedPack = await inboundComputeInFlight;
      return sendJsonPack(req, res, sharedPack);
    }

    const computeJob = (async () => {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_BAO_CAO_INBOUND_ID,
      fields: 'sheets.properties(title,sheetId)'
    });
    const allSheets = meta.data.sheets || [];
    const sheetDailyObj = allSheets.find(s => s.properties.sheetId === GID_INBOUND_LUU_DAILY);
    const sheetTodayObj = allSheets.find(s => s.properties.sheetId === GID_INBOUND_HOM_NAY);

    const titleDaily = sheetDailyObj ? sheetDailyObj.properties.title : 'LƯU DAILY';
    const titleToday = sheetTodayObj ? sheetTodayObj.properties.title : 'Pivot Table INBOUND';

    const batchRes = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: SPREADSHEET_BAO_CAO_INBOUND_ID,
      ranges: [
        `'${titleDaily}'!A1:ZZ`,
        `'${titleToday}'!A1:Z`
      ]
    });

    const valueRanges = batchRes.data.valueRanges || [];
    const rowsDaily = valueRanges[0]?.values || [];
    const rowsToday = valueRanges[1]?.values || [];

    // 1. Đọc lịch sử từng ngày từ gid=744743139 (LƯU DAILY)
    const lichSuNgay = parseInboundSheetUniversal(rowsDaily, 'Lịch sử ngày');

    // 2. Đọc dữ liệu Inbound hôm nay từ gid=909229938
    const todayParsedList = parseInboundSheetUniversal(rowsToday, `Hôm nay (${new Date().toLocaleDateString('vi-VN')})`);
    let homNayData = todayParsedList.length > 0 ? todayParsedList[todayParsedList.length - 1] : null;

    // Nếu tab hôm nay đang trống tạm thời lúc đầu ngày -> Lấy ngày mới nhất trong LƯU DAILY làm dự phòng nhưng vẫn giữ nhãn rõ ràng
    if (!homNayData || homNayData.tongDonKhuVuc === 0) {
      if (lichSuNgay.length > 0) {
        const latestSaved = lichSuNgay[lichSuNgay.length - 1];
        homNayData = {
          ...latestSaved,
          rawTitle: `Hôm nay (Chưa phát sinh đơn mới - Hiển thị kỳ gần nhất: ${latestSaved.ngay})`,
          isFallbackFromDaily: true
        };
      } else {
        homNayData = buildInboundDayObject(`Hôm nay (${new Date().toLocaleDateString('vi-VN')})`, {}, {}, {}, 0, 0);
      }
    } else {
      homNayData.rawTitle = `Hôm nay - ${new Date().toLocaleDateString('vi-VN')} (Trích xuất từ ${titleToday})`;
    }

    const responsePayload = {
      success: true,
      data: {
        ...homNayData,
        titleTodaySheet: titleToday,
        titleDailySheet: titleDaily,
        homNay: homNayData,
        lichSuNgay: [...lichSuNgay].reverse() // Xếp ngày mới nhất lên đầu
      }
    };

    const pack = buildJsonPack(responsePayload);
    if (homNayData.tongDonKhuVuc > 0 || lichSuNgay.length > 0) {
      lastValidInboundResponse = responsePayload;
      lastValidInboundPack = pack;
      lastInboundComputeTime = Date.now();
    }

    return pack;
    })().finally(() => {
      inboundComputeInFlight = null;
    });
    inboundComputeInFlight = computeJob;
    const finalPack = await computeJob;
    return sendJsonPack(req, res, finalPack);
  } catch (error) {
    console.error('Lỗi API Hàng Hóa INBOUND:', error.message);
    if (lastValidInboundResponse) {
      return res.json({ ...lastValidInboundResponse, restoredFromCache: true });
    }
    res.status(500).json({ success: false, message: error.message });
  }
});

// 3.8 API: LƯU GÁN TUYẾN LÊN SHEET (HỖ TRỢ CẢ DELI VÀ PICK)
app.post('/api/luu-backup-ghep', requireMenuEdit(['lichOff', 'hangHoa']), async (req, res) => {
  try {
    const { backupMatches, loai } = req.body;
    if (!backupMatches || backupMatches.length === 0) {
      return res.status(400).json({ success: false, message: 'Không có dữ liệu' });
    }
    
    // Tự động nhận diện lưu vào Sheet nào
    const sheetTab = loai === 'PICK' ? 'KV2 PICK' : 'KV2 DELI';
    const SPREADSHEET_BACKUP_ID = '1S9kl-xKSygGsjQeQOUZD_7o42gBE34psk6lXFje57xw';
    const timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    
    const newRows = backupMatches.map(m => [
      m.ngay, m.idGoc, m.tenGoc, m.tuyenGan, m.idBk, m.tenBk, m.nguoiGan, timestamp
    ]);
    
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_BACKUP_ID,
      range: `'${sheetTab}'!A:H`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: newRows }
    });
xoaCacheBkDaGan();
    res.json({ success: true, message: `Đã lưu thành công lên ${sheetTab}` });
  } catch (error) {
    console.error("Lỗi API luu-backup-ghep:", error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
});

// HẰNG SỐ CẤU HÌNH SHEET LỊCH OPS 1-2
const SPREADSHEET_OPS_1_2_ID = '16FR3ZguAnhRWbPF3sImEf3gYA-Ha4OA7Y5UeHJLxzYk';
const GID_OPS_1_2 = 1744237792;

// HÀM CHUẨN HÓA NGÀY VỀ ĐỊNH DẠNG DD/MM (CHỈ BẮT Ô NGÀY THUẦN TÚY, BỎ QUA Ô TIÊU ĐỀ CỘT Y)
function chuanHoaNgayDDMM(dStr) {
  if (!dStr) return '';
  let s = dStr.toString().trim();
  
  // Loại bỏ hoàn toàn các ô tiêu đề dài như "THỨ / NGÀY OFF ( TUẦN 12/10 - 18/10 )" ở cột Y
  if (s.toUpperCase().includes('TUẦN') || s.toUpperCase().includes('THÁNG') || s.includes('-')) {
    // Tuy nhiên nếu là định dạng ngày YYYY-MM-DD hoặc DD-MM thì vẫn cho phép
    if (!/^\d{1,4}-\d{1,2}(-\d{1,4})?$/.test(s)) return '';
  }

  // Chỉ nhận diện nếu toàn bộ ô đó là Ngày (VD: "12/10", "12/10/2026")
  const match = s.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-]\d{2,4})?$/);
  if (match) {
    return `${String(match[1]).padStart(2, '0')}/${String(match[2]).padStart(2, '0')}`;
  }
  return '';
}

// HÀM TỰ ĐỘNG DÒ TỌA ĐỘ VÀ GHI/XÓA LỊCH OFF TRÊN TỔNG QUAN RD & OPS 1-2
const sheetTitleByGidCache = {};
const sheetOffLayoutCache = {};
const SHEET_OFF_LAYOUT_TTL_MS = 600000; // Cache bố cục tiêu đề ngày & dòng ID Rider 10 phút để duyệt OFF cực nhanh

// Chuẩn hóa mọi dạng payload cập nhật lịch OFF ({ id, ten, dates, loaiOff } hoặc { riderId, riderName, updates: [{ dateStr, val }] })
function chuanHoaDanhSachPayloadOff(riderPayloads) {
  if (!Array.isArray(riderPayloads) || riderPayloads.length === 0) return [];
  const normalized = [];
  riderPayloads.forEach(p => {
    if (!p || typeof p !== 'object') return;
    const rid = String(p.id || p.riderId || '').trim();
    if (!rid) return;
    const ten = String(p.ten || p.riderName || p.name || '').trim();
    if (Array.isArray(p.updates) && p.updates.length > 0) {
      p.updates.forEach(u => {
        const ddmm = chuanHoaNgayDDMM(u?.dateStr || u?.date || '');
        if (!ddmm) return;
        const val = (u?.val !== undefined && u?.val !== null) ? String(u.val) : 'OFF';
        normalized.push({ id: rid, ten, dates: [ddmm], loaiOff: val, weekDates: p.weekDates, ghiChu: p.ghiChu });
      });
      return;
    }
    const dates = Array.isArray(p.dates) ? p.dates : (p.ngayOff ? [p.ngayOff] : []);
    if (dates.length === 0) return;
    const val = (p.loaiOff !== undefined && p.loaiOff !== null) ? String(p.loaiOff) : 'OFF';
    normalized.push({ ...p, id: rid, ten, dates, loaiOff: val });
  });
  return normalized;
}

// RAM Overlay tức thì (TTL 3 phút) giúp lịch OFF & Đổi OFF hiển thị ngay < 1ms trong khi Google Sheets tính lại công thức ngầm
const recentApprovedOffOverlay = new Map();
const recentApprovedFullOverlay = new Map();

function applyOffOverlayToRiderCache(riderPayloads) {
  const normList = chuanHoaDanhSachPayloadOff(riderPayloads);
  if (normList.length === 0) return;
  const expiresAt = Date.now() + 180000;
  const byRider = new Map();
  normList.forEach(p => {
    const rid = p.id;
    const val = p.loaiOff;
    const loaiChiTiet = String(p.loaiChiTiet || '').trim();
    const lyDoDet = String(p.lyDo || p.ghiChu || '').trim();
    const nguoiDuyetDet = String(p.nguoiDuyet || '').trim();
    const thoiGianDet = String(p.thoiGian || '').trim();
    p.dates.forEach(d => {
      const ddmm = chuanHoaNgayDDMM(d);
      if (!ddmm) return;
      recentApprovedOffOverlay.set(`${rid}|${ddmm}`, { val, expiresAt });
      if (!byRider.has(rid)) byRider.set(rid, []);
      byRider.get(rid).push({ ddmm, val, loaiChiTiet, lyDoDet, nguoiDuyetDet, thoiGianDet });
      if (val.toLowerCase().includes('off')) {
        for (const [fKey, fOv] of recentApprovedFullOverlay.entries()) {
          if (fOv.riderId === rid && Array.isArray(fOv.weekDays) && fOv.weekDays.includes(ddmm)) {
            recentApprovedFullOverlay.delete(fKey);
          }
        }
      }
    });
  });

  if (cachedRiderDataResponse && Array.isArray(cachedRiderDataResponse.riders) && Array.isArray(cachedRiderDataResponse.dateHeaders)) {
    let touched = false;
    cachedRiderDataResponse.riders.forEach(rd => {
      const patches = byRider.get(String(rd.id || '').trim());
      if (!patches || !rd.dailySchedule) return;
      patches.forEach(({ ddmm, val, loaiChiTiet, lyDoDet, nguoiDuyetDet, thoiGianDet }) => {
        cachedRiderDataResponse.dateHeaders.forEach(dh => {
          const m = dh.date.match(/^(\d{1,2})[\/\-](\d{1,2})/);
          if (m && `${String(m[1]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}` === ddmm) {
            rd.dailySchedule[dh.date] = val;
            touched = true;
          }
        });
        if (!val && rd.offDetails && rd.offDetails[ddmm]) {
          delete rd.offDetails[ddmm];
          touched = true;
        } else if (val && val.toLowerCase().includes('off')) {
          if (!rd.offDetails) rd.offDetails = {};
          rd.offDetails[ddmm] = {
            loai: loaiChiTiet || (val.toLowerCase().includes('đột xuất') ? 'OFF đột xuất' : (val.toUpperCase() === 'OFF' ? 'OFF Tuần' : val)),
            lyDo: lyDoDet.replace(/^Duyệt đơn:\s*/i, '').trim(),
            nguoiDien: nguoiDuyetDet,
            thoiGian: thoiGianDet
          };
          touched = true;
        }
        if (val.toLowerCase().includes('off') && rd.approvedFullDays && rd.approvedFullDays[ddmm]) {
          const targetRange = rd.approvedFullDays[ddmm].rangeStr;
          Object.keys(rd.approvedFullDays).forEach(k => {
            if (!targetRange || rd.approvedFullDays[k]?.rangeStr === targetRange) {
              delete rd.approvedFullDays[k];
            }
          });
          touched = true;
        }
      });
    });
    if (touched) {
      cachedRiderDataPack = buildJsonPack(cachedRiderDataResponse);
    }
  }
  cachedFullLogApiPack = null;
}

function applyFullOverlayToRiderCache(fullEntries) {
  if (!Array.isArray(fullEntries) || fullEntries.length === 0) return;
  const expiresAt = Date.now() + 300000;
  const byRider = new Map();
  fullEntries.forEach(entry => {
    const rid = String(entry?.riderId || entry?.id || '').trim();
    if (!rid) return;
    const weekDays = Array.isArray(entry.weekDays) && entry.weekDays.length > 0
      ? entry.weekDays
      : tachDanhSachNgayFullTuChuoi(entry.ngayNghiStr || entry.rangeStr || '');
    if (weekDays.length === 0) return;
    const rangeStr = `${weekDays[0]} - ${weekDays[weekDays.length - 1]}`;
    const rec = {
      riderId: rid,
      riderName: String(entry.riderName || '').trim(),
      ca: String(entry.ca || '').trim(),
      diaBan: String(entry.diaBan || '').trim(),
      weekDays,
      rangeStr,
      lyDo: String(entry.lyDo || 'Đăng ký làm FULL tuần').trim(),
      nguoiDuyet: chuanHoaChuoiTenFte(entry.nguoiDuyet || ''),
      thoiGian: String(entry.thoiGian || '').trim(),
      expiresAt
    };
    recentApprovedFullOverlay.set(`${rid}|${rangeStr}`, rec);
    if (!byRider.has(rid)) byRider.set(rid, []);
    byRider.get(rid).push(rec);
  });

  if (cachedRiderDataResponse && Array.isArray(cachedRiderDataResponse.riders)) {
    let touched = false;
    cachedRiderDataResponse.riders.forEach(rd => {
      const recs = byRider.get(String(rd.id || '').trim());
      if (!recs) return;
      if (!rd.approvedFullDays) rd.approvedFullDays = {};
      recs.forEach(rec => {
        rec.weekDays.forEach(ddmm => {
          rd.approvedFullDays[ddmm] = {
            rangeStr: rec.rangeStr,
            lyDo: rec.lyDo,
            nguoiDuyet: rec.nguoiDuyet,
            thoiGian: rec.thoiGian
          };
          touched = true;
        });
      });
    });
    if (touched) {
      cachedRiderDataPack = buildJsonPack(cachedRiderDataResponse);
    }
  }
  cachedFullLogApiPack = null;
  lastFullLogApiTime = 0;
}

// HÀNG ĐỢI ĐỒNG BỘ GỘP BATCH CHỐNG TREO 30s DO GOOGLE SHEETS TÍNH LẠI CÔNG THỨC VOLATILE (BYCOL+OFFSET)
// - Gom nhiều đơn duyệt liên tiếp (350ms) thành 1 lệnh batchUpdate duy nhất cho mỗi workbook
// - Tuần tự hóa 2 lệnh cùng workbook TỔNG QUAN (TỔNG QUAN RD -> LƯU ĐIỀN OFF) để không tranh chấp khóa workbook 2x15s=30s
// - Tự retry tối đa 3 lần (3s -> 8s -> 15s) + ép flush sạch khi gracefulShutdown
const offSheetSyncEngine = (() => {
  let jobSeq = 0;
  const pendingJobs = [];
  const recentHistory = [];
  let flushTimer = null;
  let activeFlushPromise = null;

  function recordHistory(entry) {
    const idx = recentHistory.findIndex(x => x.id === entry.id);
    if (idx !== -1) recentHistory[idx] = { ...recentHistory[idx], ...entry };
    else {
      recentHistory.unshift(entry);
      if (recentHistory.length > 25) recentHistory.length = 25;
    }
  }

  async function runOneBatch(batch) {
    const t0 = Date.now();
    const mergedPayloads = [];
    const mergedLuuOff = [];
    const mergedAudit = [];
    batch.forEach(j => {
      recordHistory({ id: j.id, status: 'SYNCING', updatedAt: Date.now() });
      if (Array.isArray(j.riderPayloads)) mergedPayloads.push(...j.riderPayloads);
      if (Array.isArray(j.luuOffRows)) mergedLuuOff.push(...j.luuOffRows);
      if (Array.isArray(j.auditLogRows)) mergedAudit.push(...j.auditLogRows);
    });

    // Chạy SONG SONG 3 WORKBOOK KHÁC NHAU — TUYỆT ĐỐI KHÔNG ghi song song 2 tab trên cùng 1 workbook TỔNG QUAN!
    let resMain = { updatedCells: 0 };
    let resOps = { updatedCells: 0 };
    const warnings = [];

    const taskTongQuanWorkbook = (async () => {
      if (mergedPayloads.length > 0) {
        resMain = await capNhatLichOffVaoSheet(SPREADSHEET_TONG_QUAN_ID, 'TỔNG QUAN RD', mergedPayloads, 'NEW');
        if (!resMain || resMain.updatedCells === 0) {
          warnings.push('TỔNG QUAN RD: 0 ô được ghi (kiểm tra Mã RD/cột ngày)');
        }
      }
      if (mergedLuuOff.length > 0) {
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
          range: "'LƯU ĐIỀN OFF'!A:K",
          valueInputOption: 'RAW',
          requestBody: { values: mergedLuuOff }
        });
      }
    })();

    const taskOpsWorkbook = (async () => {
      if (mergedPayloads.length > 0) {
        resOps = await capNhatLichOffVaoSheet(SPREADSHEET_OPS_1_2_ID, GID_OPS_1_2, mergedPayloads, 'NEW');
        if (!resOps || resOps.updatedCells === 0) {
          warnings.push('Ops 1-2: 0 ô được ghi (kiểm tra Mã RD/cột ngày)');
        }
      }
    })();

    const taskAuditWorkbook = (async () => {
      if (mergedAudit.length > 0) {
        await ghiLogDuyetPhep(mergedAudit);
      }
    })();

    await Promise.all([taskTongQuanWorkbook, taskOpsWorkbook, taskAuditWorkbook]);
    const durationMs = Date.now() - t0;
    const status = warnings.length > 0 ? 'WARN' : 'DONE';
    const detail = warnings.length > 0
      ? warnings.join('; ')
      : `Đã điền ${resMain.updatedCells || 0} ô TỔNG QUAN RD & ${resOps.updatedCells || 0} ô Ops 1-2 (${(durationMs / 1000).toFixed(1)}s)`;

    batch.forEach(j => {
      recordHistory({ id: j.id, status, detail, durationMs, updatedAt: Date.now() });
    });

    // Làm mới cache rider nền để khớp 100% với Sheet thật sau khi ghi xong
    if (mergedPayloads.length > 0) {
      lastRiderDataFetchTime = 0;
      fetchRiderDataCached(true).catch(() => {});
    }
    return { resMain, resOps, warnings, durationMs };
  }

  async function processLoop() {
    while (pendingJobs.length > 0) {
      const batch = pendingJobs.splice(0, 20);
      try {
        await runOneBatch(batch);
      } catch (err) {
        console.error('[OFF-SYNC] Lỗi đồng bộ Sheet OFF:', err.message);
        const retryBatch = [];
        batch.forEach(j => {
          j.attempts = (j.attempts || 0) + 1;
          if (j.attempts <= 3) {
            retryBatch.push(j);
            recordHistory({ id: j.id, status: 'RETRY', detail: `Thử lại lần ${j.attempts}/3: ${err.message}`, updatedAt: Date.now() });
          } else {
            recordHistory({ id: j.id, status: 'ERROR', detail: `Thất bại sau 3 lần: ${err.message}`, updatedAt: Date.now() });
          }
        });
        if (retryBatch.length > 0) {
          const delayMs = retryBatch[0].attempts === 1 ? 3000 : (retryBatch[0].attempts === 2 ? 8000 : 15000);
          pendingJobs.unshift(...retryBatch);
          await new Promise(r => setTimeout(r, delayMs));
        }
      }
    }
  }

  function scheduleFlush(delayMs = 350) {
    if (activeFlushPromise) return;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      flushTimer = null;
      if (pendingJobs.length === 0 || activeFlushPromise) return;
      activeFlushPromise = processLoop().finally(() => {
        activeFlushPromise = null;
        if (pendingJobs.length > 0) scheduleFlush(250);
      });
    }, delayMs);
    if (typeof flushTimer.unref === 'function') flushTimer.unref();
  }

  return {
    enqueue({ label, riderPayloads = [], luuOffRows = [], auditLogRows = [] }) {
      const id = `SYNC_${Date.now()}_${++jobSeq}`;
      const job = { id, label: label || 'Duyệt OFF', riderPayloads, luuOffRows, auditLogRows, createdAt: Date.now(), attempts: 0 };
      pendingJobs.push(job);
      recordHistory({ id, label: job.label, status: 'QUEUED', detail: 'Đang xếp hàng điền 2 Sheet...', createdAt: job.createdAt, updatedAt: Date.now() });
      scheduleFlush(350);
      return id;
    },
    async flushAll() {
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
      if (activeFlushPromise) await activeFlushPromise;
      if (pendingJobs.length > 0) {
        activeFlushPromise = processLoop().finally(() => { activeFlushPromise = null; });
        await activeFlushPromise;
      }
    },
    getStatus() {
      return {
        pendingCount: pendingJobs.length,
        isFlushing: Boolean(activeFlushPromise || flushTimer),
        recent: recentHistory.slice(0, 10)
      };
    }
  };
})();

function buildOffLayoutFromHeaderAndIds(headerRows, idRows, sheetTitle) {
  let bestDateRowIdx = 1;
  let maxDateCount = 0;
  for (let r = 0; r < Math.min(30, headerRows.length); r++) {
    let count = 0;
    const rowArr = headerRows[r] || [];
    for (let c = 18; c < rowArr.length; c++) {
      if (chuanHoaNgayDDMM(rowArr[c]) !== '') count++;
    }
    if (count > maxDateCount) {
      maxDateCount = count;
      bestDateRowIdx = r;
    }
  }

  const startDateColIdx = (sheetTitle === 'TỔNG QUAN RD') ? 25 : 18;
  const dateRow = headerRows[bestDateRowIdx] || [];
  const dateColLetterMap = {};
  const dateColIdxMap = {};

  for (let c = startDateColIdx; c < dateRow.length; c++) {
    const cellVal = dateRow[c];
    if (!cellVal) continue;
    const normKey = chuanHoaNgayDDMM(cellVal);
    if (normKey) {
      const colLetter = toColLetter(c);
      if (!dateColLetterMap[normKey]) {
        dateColLetterMap[normKey] = colLetter;
        dateColIdxMap[normKey] = c;
      }
    }
  }

  const riderRowNumMap = {};
  for (let r = bestDateRowIdx + 1; r < idRows.length; r++) {
    const row = idRows[r] || [];
    const idColP = (row[15] || '').toString().trim(); // Cột P = index 15
    if (idColP) {
      riderRowNumMap[idColP] = r + 1;
    } else {
      for (let c = 0; c < Math.min(18, row.length); c++) {
        const val = (row[c] || '').toString().trim();
        if (/^\d{5,8}$/.test(val) && !riderRowNumMap[val]) {
          riderRowNumMap[val] = r + 1;
        }
      }
    }
  }

  return { bestDateRowIdx, dateColLetterMap, dateColIdxMap, riderRowNumMap };
}

async function layLayoutSheetOffNhanh(spreadsheetId, sheetTitle, forceFresh = false) {
  const cacheKey = `${spreadsheetId}__${sheetTitle}`;
  const cached = sheetOffLayoutCache[cacheKey];
  if (!forceFresh && cached && (Date.now() - cached.fetchedAt < SHEET_OFF_LAYOUT_TTL_MS)) {
    return { ...cached, fromCache: true };
  }

  // Chỉ đọc 30 dòng tiêu đề (A1:ZZ30) và cột mã ID (A1:R) thay vì tải toàn bộ ~200.000 ô A1:ZZ
  const resBatch = await sheets.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: [`'${sheetTitle}'!A1:ZZ30`, `'${sheetTitle}'!A1:R`]
  });
  const vr = resBatch.data.valueRanges || [];
  const headerRows = (vr[0] && vr[0].values) ? vr[0].values : [];
  const idRows = (vr[1] && vr[1].values) ? vr[1].values : [];
  if (headerRows.length < 2 && idRows.length < 2) {
    return { bestDateRowIdx: 1, dateColLetterMap: {}, dateColIdxMap: {}, riderRowNumMap: {}, fromCache: false };
  }

  const layout = buildOffLayoutFromHeaderAndIds(headerRows, idRows, sheetTitle);
  const entry = { ...layout, fetchedAt: Date.now() };
  sheetOffLayoutCache[cacheKey] = entry;
  return { ...entry, fromCache: false };
}

async function capNhatLichOffVaoSheet(spreadsheetId, sheetTitleOrGid, ridersDataRaw, mode = 'NEW') {
  const ridersData = chuanHoaDanhSachPayloadOff(ridersDataRaw);
  if (ridersData.length === 0) return { updatedCells: 0, logs: [] };
  let sheetTitle = sheetTitleOrGid;

  // Nếu truyền vào mã GID (số), tra cache trước để tránh gọi spreadsheets.get lặp lại
  if (typeof sheetTitleOrGid === 'number') {
    const cacheKey = `${spreadsheetId}_${sheetTitleOrGid}`;
    if (sheetTitleByGidCache[cacheKey]) {
      sheetTitle = sheetTitleByGidCache[cacheKey];
    } else {
      const meta = await sheets.spreadsheets.get({
        spreadsheetId,
        fields: 'sheets.properties(title,sheetId)'
      });
      const foundSheet = (meta.data.sheets || []).find(s => s.properties.sheetId === sheetTitleOrGid);
      if (!foundSheet) throw new Error(`Không tìm thấy Tab có gid=${sheetTitleOrGid}`);
      sheetTitle = foundSheet.properties.title;
      sheetTitleByGidCache[cacheKey] = sheetTitle;
    }
  }

  let rows = null;
  let dateColLetterMap = {};
  let dateColIdxMap = {};
  let riderRowNumMap = {};

  if (mode === 'REPLACE') {
    // Chế độ REPLACE cần đọc đầy đủ A1:ZZ để kiểm tra và xóa các ngày OFF cũ trong tuần
    const resSheet = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${sheetTitle}'!A1:ZZ`,
    });
    rows = resSheet.data.values || [];
    if (rows.length < 2) return { updatedCells: 0, logs: [] };
    const layoutFull = buildOffLayoutFromHeaderAndIds(rows.slice(0, 30), rows, sheetTitle);
    dateColLetterMap = layoutFull.dateColLetterMap;
    dateColIdxMap = layoutFull.dateColIdxMap;
    riderRowNumMap = layoutFull.riderRowNumMap;
    sheetOffLayoutCache[`${spreadsheetId}__${sheetTitle}`] = { ...layoutFull, fetchedAt: Date.now() };
  } else {
    // Chế độ NEW (duyệt đơn / điền mới): dùng layout cache siêu nhẹ; tự nạp tươi 1 lần nếu thiếu ID hoặc cột ngày mới
    let layoutFast = await layLayoutSheetOffNhanh(spreadsheetId, sheetTitle, false);
    if (layoutFast.fromCache) {
      const missingAny = ridersData.some(rd => {
        const riderId = (rd.id || '').toString().trim();
        if (!layoutFast.riderRowNumMap[riderId]) return true;
        const datesToCheck = rd.dates || (rd.ngayOff ? [rd.ngayOff] : []);
        return datesToCheck.some(d => {
          const nk = chuanHoaNgayDDMM(d);
          return nk && !layoutFast.dateColLetterMap[nk];
        });
      });
      if (missingAny) {
        layoutFast = await layLayoutSheetOffNhanh(spreadsheetId, sheetTitle, true);
      }
    }
    dateColLetterMap = layoutFast.dateColLetterMap;
    dateColIdxMap = layoutFast.dateColIdxMap;
    riderRowNumMap = layoutFast.riderRowNumMap;
  }

  const updateDataList = [];
  const logs = [];

  ridersData.forEach(rd => {
    const riderId = (rd.id || '').toString().trim();
    const rowNum = riderRowNumMap[riderId];
    if (!rowNum) {
      logs.push({ rd, status: `Không tìm thấy ID ${riderId} trên ${sheetTitle}` });
      return;
    }

    const datesToProcess = rd.dates || (rd.ngayOff ? [rd.ngayOff] : []);
    const normNewDates = datesToProcess.map(d => chuanHoaNgayDDMM(d)).filter(Boolean);
    const giaTriGhi = (rd.loaiOff !== undefined && rd.loaiOff !== null) ? String(rd.loaiOff) : 'OFF';

    // NẾU CHỌN CHẾ ĐỘ THAY ĐỔI NGÀY OFF (REPLACE): Xóa các ngày OFF cũ trong tuần đó trước khi ghi ngày mới
    if (mode === 'REPLACE' && Array.isArray(rd.weekDates) && rows) {
      const currentRowData = rows[rowNum - 1] || [];
      rd.weekDates.forEach(wDate => {
        const normW = chuanHoaNgayDDMM(wDate);
        if (normW && !normNewDates.includes(normW)) {
          const colLetter = dateColLetterMap[normW];
          const colIdx = dateColIdxMap[normW];
          if (colLetter && colIdx !== undefined) {
            const currentCellVal = (currentRowData[colIdx] || '').toString().trim();
            if (currentCellVal.toLowerCase().includes('off')) {
              updateDataList.push({
                range: `'${sheetTitle}'!${colLetter}${rowNum}`,
                values: [['']],
              });
            }
          }
        }
      });
    }

    // Ghi các ngày OFF mới vào đúng cột ngày
    normNewDates.forEach(normKey => {
      const colLetter = dateColLetterMap[normKey];
      if (colLetter) {
        updateDataList.push({
          range: `'${sheetTitle}'!${colLetter}${rowNum}`,
          values: [[giaTriGhi]],
        });
        logs.push({ rd, dVal: normKey, giaTriGhi, status: `Đã ghi ô ${colLetter}${rowNum} (${sheetTitle})` });
      } else {
        logs.push({ rd, dVal: normKey, giaTriGhi, status: `Không tìm thấy cột ngày ${normKey} (${sheetTitle})` });
      }
    });
  });

  if (updateDataList.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: { valueInputOption: 'RAW', data: updateDataList },
    });
  }

  return { updatedCells: updateDataList.length, logs };
}

// 4. API: Đồng bộ hàng loạt lịch OFF lên 'TỔNG QUAN RD', 'Ops 1-2' và lưu chuẩn 10 cột vào 'LƯU ĐIỀN OFF'
app.post('/api/dong-bo-hang-loat', requireMenuEdit('lichOff'), async (req, res) => {
  try {
    const payload = req.body || {};
    const userRole = (payload.userRole || req.headers['x-user-role'] || '').toUpperCase();
    const ridersData = payload.ridersData || [];
    const mode = payload.mode || 'NEW'; // 'NEW' hoặc 'REPLACE'
    const nguoiGan = layTenFteTuSession(req, payload.nguoiGan);
    const tuanLamViecChung = payload.tuanLamViec || '';
    
    if (userRole === 'RIDER') {
      return res.status(403).json({ success: false, error: 'Tài khoản Rider chỉ có quyền XEM!' });
    }

    // 1 & 2. Đồng bộ song song vào cả Sheet TỔNG QUAN RD và Sheet Lịch Ops 1-2 (gid=1744237792)
    const [resMain, resOps] = await Promise.all([
      capNhatLichOffVaoSheet(SPREADSHEET_TONG_QUAN_ID, 'TỔNG QUAN RD', ridersData, mode),
      capNhatLichOffVaoSheet(SPREADSHEET_OPS_1_2_ID, GID_OPS_1_2, ridersData, mode)
    ]);
    const opsMsg = ` và đồng bộ sang Lịch Ops 1-2 (${resOps.updatedCells} ô)`;

    // 3. Ghi nhật ký chuẩn 10 cột vào LƯU ĐIỀN OFF:
    // [Thời gian ghi nhận, Tuần làm việc, Mã ID, Họ và tên, Ca làm việc, Địa bàn / Tuyến, Chi tiết ngày OFF, Tổng ngày off, FTE điền, Kiểu off]
    const timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const kieuOffText = mode === 'REPLACE' ? 'Đổi ngày OFF' : 'Đăng ký mới';

    const updateLogRows = ridersData.map(rd => {
      const datesArr = rd.dates || (rd.ngayOff ? [rd.ngayOff] : []);
      const loai = rd.loaiOff || 'OFF';
      const chiTiet = rd.chiTietNgayOff || (datesArr.length > 0 ? `${loai} (${datesArr.join(', ')})` : loai);

      return [
        timestamp,                                    // Cột A: Thời gian ghi nhận
        rd.tuanLamViec || tuanLamViecChung || '—',    // Cột B: Tuần làm việc
        rd.id || '',                                  // Cột C: Mã ID
        rd.ten || rd.name || '',                      // Cột D: Họ và tên
        rd.ca || '—',                                 // Cột E: Ca làm việc
        rd.diaBan || '—',                             // Cột F: Địa bàn / Tuyến
        chiTiet,                                      // Cột G: Chi tiết ngày OFF (Đã tách riêng)
        datesArr.length,                              // Cột H: Tổng ngày OFF
        rd.ghiChu || '—',                             // Cột I: Ghi chú (Nằm kế bên Tổng ngày OFF)
        nguoiGan,                                     // Cột J: FTE điền
        kieuOffText                                   // Cột K: Kiểu OFF (Đăng ký mới / Đổi ngày OFF)
      ];
    });

    if (updateLogRows.length > 0) {
      // Đẩy log LƯU ĐIỀN OFF vào hàng đợi ngầm để không phải đợi Google Sheets tính công thức lần 2 (~15s)!
      offSheetSyncEngine.enqueue({
        label: `Log Điền OFF (${updateLogRows.length} RD)`,
        riderPayloads: [],
        luuOffRows: updateLogRows,
        auditLogRows: []
      });
    }
    if (mode === 'NEW') {
      applyOffOverlayToRiderCache(ridersData);
    } else {
      cachedRiderDataResponse = null;
      lastRiderDataFetchTime = 0;
    }


    // 4. Lưu gộp dữ liệu ghép tuyến lên KV2 DELI (nếu có)
    const backupMatches = payload.backupMatches || [];
    if (backupMatches.length > 0) {
      try {
        const SPREADSHEET_BACKUP_ID = '1S9kl-xKSygGsjQeQOUZD_7o42gBE34psk6lXFje57xw';
        const newRows = backupMatches.map(m => [m.ngay, m.idGoc, m.tenGoc, m.tuyenGan, m.idBk, m.tenBk]);
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_BACKUP_ID,
          range: "'KV2 DELI'!A:F",
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: newRows }
        });
      } catch (err) {
        console.warn("Lỗi lưu Backup Deli vào KV2 DELI:", err.message);
      }
    }

    return res.status(200).json({
      success: true,
      message: `Đã cập nhật TỔNG QUAN RD (${resMain.updatedCells} ô)${opsMsg} thành công!`,
      soLuongCapNhat: resMain.updatedCells,
    });

  } catch (error) {
    console.error('Lỗi thực thi dong-bo-hang-loat:', error);
    return res.status(500).json({ success: false, error: 'Lỗi máy chủ: ' + error.message });
  }
});

// 4.5 API: KIỂM TRA LỊCH SỬ VÀ DANH SÁCH ĐÃ GÁN TRONG NGÀY (HỖ TRỢ CẢ DELI VÀ PICK)
const cachedBkSheetRows = { DELI: { ts: 0, rows: null }, PICK: { ts: 0, rows: null } };

function xoaCacheBkDaGan() {
  cachedBkSheetRows.DELI = { ts: 0, rows: null };
  cachedBkSheetRows.PICK = { ts: 0, rows: null };
}

function khopNgayBackup(ngaySheet, ngayCanTim) {
  const s1 = (ngaySheet || '').toString().trim();
  const s2 = (ngayCanTim || '').toString().trim();
  if (!s1 || !s2) return false;
  if (s1 === s2) return true;
  const d1 = chuanHoaNgayDDMM(s1);
  const d2 = chuanHoaNgayDDMM(s2);
  if (!d1 || !d2 || d1 !== d2) return false;
  const y1 = (s1.match(/\b(20\d{2})\b/) || [])[1];
  const y2 = (s2.match(/\b(20\d{2})\b/) || [])[1];
  if (y1 && y2 && y1 !== y2) return false;
  return true;
}

app.get('/api/danh-sach-bk-da-gan', requireAuth, async (req, res) => {
  try {
    const { ngay, loai, force } = req.query;
    if (!ngay) return res.json({ success: true, bkDaGan: [], tuyenDaGan: [], lichSuGan: [] });

    const keyLoai = loai === 'PICK' ? 'PICK' : 'DELI';

    // Trả dữ liệu ghép tuyến Backup sandbox riêng cho acc giả 999999 (không đọc/ghi ảnh hưởng Sheet thật)
    if (req.authAccess?.role === 'RIDER' && isDemoRiderId(req.authAccess.id)) {
      const rPack = await fetchRiderDataCached(false).catch(() => null);
      const extras = buildDemoContextExtras(rPack?.data?.dateHeaders || [], rPack?.data?.riders || []);
      const lichSuGan = keyLoai === 'PICK' ? extras.pickAssignments : extras.deliAssignments;
      const bkDaGan = lichSuGan.map(x => String(x.idBk));
      const tuyenDaGan = [];
      lichSuGan.forEach(x => (x.originalIds || []).forEach(idG => { if (idG && !tuyenDaGan.includes(idG)) tuyenDaGan.push(idG); }));
      return res.json({ success: true, bkDaGan, tuyenDaGan, lichSuGan, demoMode: demoRiderSandbox.mode });
    }
    const sheetTab = keyLoai === 'PICK' ? 'KV2 PICK' : 'KV2 DELI';
    const SPREADSHEET_BACKUP_ID = '1S9kl-xKSygGsjQeQOUZD_7o42gBE34psk6lXFje57xw';

    let rows = cachedBkSheetRows[keyLoai].rows;
    if (force === '1' || !rows || (Date.now() - cachedBkSheetRows[keyLoai].ts > 15000)) {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_BACKUP_ID,
        range: `'${sheetTab}'!A2:H`,
      });
      rows = response.data.values || [];
      cachedBkSheetRows[keyLoai] = { ts: Date.now(), rows };
    }

    let bkDaGan = [];
    let tuyenDaGan = [];
    const groupMap = {};

    rows.forEach(r => {
      const rNgay = (r[0] || '').toString().trim();
      const idGoc = (r[1] || '').toString().trim();
      const tenGoc = (r[2] || '').toString().trim();
      const tuyenGan = (r[3] || '').toString().trim();
      const idBk = (r[4] || '').toString().trim();
      const tenBk = (r[5] || '').toString().trim();
      const nguoiGan = (r[6] || '').toString().trim();
      const thoiGian = (r[7] || '').toString().trim();

      if (khopNgayBackup(rNgay, ngay) && idBk) {
        if (idGoc === 'HỦY GÁN' || tuyenGan === 'HỦY GÁN') {
          bkDaGan = bkDaGan.filter(id => String(id) !== String(idBk));
          if (groupMap[idBk] && groupMap[idBk].originalIds) {
            groupMap[idBk].originalIds.forEach(tId => {
              tuyenDaGan = tuyenDaGan.filter(id => String(id) !== String(tId));
            });
          }
          delete groupMap[idBk];
        } else {
          if (!bkDaGan.includes(idBk)) bkDaGan.push(idBk);
          if (idGoc !== 'TUYẾN TỔNG' && !tuyenDaGan.includes(idGoc)) tuyenDaGan.push(idGoc);

          if (!groupMap[idBk]) {
            groupMap[idBk] = { idBk, tenBk, routes: [], originalIds: [], items: [], nguoiGan };
          }
          const routeLabel = tuyenGan !== '' ? tuyenGan : idGoc;
          const isDup = groupMap[idBk].items.some(it => String(it.idGoc) === String(idGoc) && String(it.tuyenGan) === String(routeLabel));
          if (!isDup) {
            groupMap[idBk].routes.push(routeLabel);
            groupMap[idBk].originalIds.push(idGoc);
            groupMap[idBk].items.push({ idGoc, tenGoc, tuyenGan: routeLabel, nguoiGan, thoiGian });
          }
          if (nguoiGan) groupMap[idBk].nguoiGan = nguoiGan;
        }
      }
    });

    const lichSuGan = Object.values(groupMap);
    res.json({ success: true, bkDaGan, tuyenDaGan, lichSuGan });
  } catch (error) {
    console.warn(`Lỗi đọc sheet ${req.query.loai === 'PICK' ? 'KV2 PICK' : 'KV2 DELI'}:`, error.message);
    res.json({ success: true, bkDaGan: [], tuyenDaGan: [], lichSuGan: [] });
  }
});

// 4.6 API: GỢI Ý XẾP BACKUP THÔNG MINH (QUÉT LỊCH SỬ 14 NGÀY GẦN NHẤT TRÊN KV2 DELI ĐỂ CHẤM ĐIỂM QUEN TUYẾN)
const cachedBkSmartSuggest = { ts: 0, data: null };
app.get('/api/bk-smart-suggest', requireMenuView('lichOff'), async (req, res) => {
  try {
    const force = req.query.force === '1';
    if (!force && cachedBkSmartSuggest.data && (Date.now() - cachedBkSmartSuggest.ts < 60000)) {
      return res.json(cachedBkSmartSuggest.data);
    }
    const SPREADSHEET_BACKUP_ID = '1S9kl-xKSygGsjQeQOUZD_7o42gBE34psk6lXFje57xw';
    let rows = cachedBkSheetRows.DELI.rows;
    if (force || !rows || (Date.now() - cachedBkSheetRows.DELI.ts > 30000)) {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_BACKUP_ID,
        range: "'KV2 DELI'!A2:H",
      });
      rows = response.data.values || [];
      cachedBkSheetRows.DELI = { ts: Date.now(), rows };
    }

    const nowVN = getTodayVNDateObj();
    const cutoffMs = nowVN.getTime() - (14 * 86400000);
    const activeByDateBk = {}; // `${ddmm}__${bkId}` -> Set of { idGoc, routeNorm }

    rows.forEach(r => {
      const rNgay = (r[0] || '').toString().trim();
      const idGoc = (r[1] || '').toString().trim();
      const tuyenGan = (r[3] || '').toString().trim();
      const idBk = (r[4] || '').toString().trim();
      if (!rNgay || !idBk) return;
      const ddmm = chuanHoaNgayDDMM(rNgay);
      if (!ddmm) return;
      const dtObj = ddmmToDateWithRef(ddmm, nowVN);
      if (!dtObj || dtObj.getTime() < cutoffMs || dtObj.getTime() > nowVN.getTime() + 2 * 86400000) return;

      const key = `${ddmm}__${idBk}`;
      if (idGoc === 'HỦY GÁN' || tuyenGan === 'HỦY GÁN') {
        delete activeByDateBk[key];
        return;
      }
      if (!activeByDateBk[key]) activeByDateBk[key] = [];
      activeByDateBk[key].push({ idGoc, tuyenGan, ddmm, idBk });
    });

    const historyByBk = {};
    const bkWorkedDates = {}; // bkId -> Set('YYYY-MM-DD')
    const normRouteTokens = (txt) => String(txt || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^a-z0-9à-ỹ\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    Object.values(activeByDateBk).forEach(items => {
      if (!items || items.length === 0) return;
      const bkId = items[0].idBk;
      const ddmm = items[0].ddmm;
      if (!historyByBk[bkId]) {
        historyByBk[bkId] = { totalDays14d: 0, consecutiveDays: 0, workedYesterday: false, byRiderId: {}, byRouteText: [] };
      }
      historyByBk[bkId].totalDays14d++;
      const dtObj = ddmmToDateWithRef(ddmm, nowVN);
      if (dtObj) {
        const iso = `${dtObj.getFullYear()}-${String(dtObj.getMonth() + 1).padStart(2, '0')}-${String(dtObj.getDate()).padStart(2, '0')}`;
        if (!bkWorkedDates[bkId]) bkWorkedDates[bkId] = new Set();
        bkWorkedDates[bkId].add(iso);
      }
      items.forEach(it => {
        if (it.idGoc && /^\d{4,10}$/.test(it.idGoc)) {
          historyByBk[bkId].byRiderId[it.idGoc] = (historyByBk[bkId].byRiderId[it.idGoc] || 0) + 1;
        }
        const rtClean = normRouteTokens(it.tuyenGan);
        if (rtClean) historyByBk[bkId].byRouteText.push(rtClean);
      });
    });

    // Tính số ngày gánh liên tiếp gần nhất (tính lùi từ hôm qua -> chống xếp quá tải 1 BK chạy >2 ngày liền)
    Object.keys(historyByBk).forEach(bkId => {
      const dateSet = bkWorkedDates[bkId] || new Set();
      let consec = 0;
      for (let dBack = 1; dBack <= 7; dBack++) {
        const d = new Date(nowVN.getTime() - dBack * 86400000);
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (dateSet.has(iso)) consec++;
        else break;
      }
      historyByBk[bkId].consecutiveDays = consec;
      historyByBk[bkId].workedYesterday = consec >= 1;
    });

    const payload = { success: true, windowDays: 14, historyByBk };
    cachedBkSmartSuggest.ts = Date.now();
    cachedBkSmartSuggest.data = payload;
    return res.json(payload);
  } catch (error) {
    console.warn('Lỗi /api/bk-smart-suggest:', error.message);
    return res.json({ success: true, windowDays: 14, historyByBk: {} });
  }
});


// 5. Cấu hình đóng/mở cổng điểm danh (MẶC ĐỊNH KHÓA HẲN KHI ĐẨY LÊN RENDER + QR XOAY VÒNG 3 PHÚT)
// trangThaiThuCong: 'DONG' (Khóa hẳn QR, bỏ qua giờ) | 'MO' (Theo khung giờ) | 'EP_MO' (Mở tự do, bỏ qua giờ)
const CA_CONFIG_VERSION = 2; // Phiên bản >= 2: mặc định khóa hẳn cả 2 QR khi khởi động mới
const QR_ROTATE_INTERVAL_SEC = 180; // Đổi token mã QR tự động mỗi 3 phút (chống chụp gửi link qua Zalo)

let cauHinhHaiCa = {
  COT1: { trangThaiThuCong: 'DONG', gioMo: '11:40', gioDong: '12:15' },
  COT2: { trangThaiThuCong: 'DONG', gioMo: '15:30', gioDong: '16:15' },
};

function taoQrTokenDong(caKey, bucketOffset = 0, nowMs = Date.now()) {
  const ca = caKey === 'COT2' ? 'COT2' : 'COT1';
  const intervalMs = QR_ROTATE_INTERVAL_SEC * 1000;
  const bucket = Math.floor(nowMs / intervalMs) + bucketOffset;
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`KV2_QR_V2:${ca}:${bucket}`)
    .digest('hex')
    .slice(0, 14);
  const expiresAtMs = (bucket + 1) * intervalMs;
  const remainingSec = Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));
  return {
    token: `R3_${bucket}_${sig}`,
    bucket,
    expiresAtMs,
    remainingSec,
    rotateIntervalSec: QR_ROTATE_INTERVAL_SEC
  };
}

function xacThucQrTokenDong(caKey, rawToken) {
  const clean = String(rawToken || '').trim();
  if (!clean) return { valid: false, reason: 'Thiếu mã xác thực QR động! Vui lòng quét trực tiếp mã QR tại kho.' };
  const nowMs = Date.now();
  // Chấp nhận cửa sổ 3 phút hiện tại HOẶC 3 phút liền trước (tránh Rider vừa quét ở giây 02:58 bị hụt khi chụp ảnh)
  const curr = taoQrTokenDong(caKey, 0, nowMs).token;
  const prev = taoQrTokenDong(caKey, -1, nowMs).token;
  if (clean === curr || clean === prev) {
    return { valid: true };
  }
  return {
    valid: false,
    reason: 'Mã QR điểm danh đã hết hạn (mã tự động đổi mới mỗi 3 phút để chống gửi link từ xa). Vui lòng quét lại mã QR mới nhất trực tiếp tại trạm!'
  };
}

function chuanHoaHHMM(str) {
  if (!str) return '';
  const p = String(str).trim().split(':');
  if (p.length < 2) return String(str).trim();
  return `${String(parseInt(p[0], 10) || 0).padStart(2, '0')}:${String(parseInt(p[1], 10) || 0).padStart(2, '0')}`;
}

function kiemTraCaDangMo(caKey) {
  const ca = caKey === 'COT2' ? 'COT2' : 'COT1';
  const labelCa = ca === 'COT2' ? 'COT 2' : 'COT 1';
  const cfg = cauHinhHaiCa[ca];

  if (cfg.trangThaiThuCong === 'DONG' || cfg.trangThaiThuCong === 'KHOA_HAN') {
    return {
      dangMo: false,
      khoaHan: true,
      moTuDo: false,
      lyDo: `Điều phối đã KHÓA HẲN mã QR điểm danh ${labelCa} (không tự mở theo giờ)!`
    };
  }
  if (cfg.trangThaiThuCong === 'EP_MO') {
    return {
      dangMo: true,
      khoaHan: false,
      moTuDo: true,
      lyDo: `Đang mở tự do ${labelCa} (không giới hạn khung giờ)`
    };
  }

  const now = new Date();
  const gioHienTai = chuanHoaHHMM(
    now.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false, hour: '2-digit', minute: '2-digit' })
  );
  const gioMoChuan = chuanHoaHHMM(cfg.gioMo);
  const gioDongChuan = chuanHoaHHMM(cfg.gioDong);

  if (gioHienTai < gioMoChuan || gioHienTai > gioDongChuan) {
    return {
      dangMo: false,
      khoaHan: false,
      moTuDo: false,
      lyDo: `Ngoài khung giờ điểm danh ${labelCa} (${gioMoChuan} - ${gioDongChuan})!`
    };
  }
  return {
    dangMo: true,
    khoaHan: false,
    moTuDo: false,
    lyDo: `Đang mở theo khung giờ (${gioMoChuan} - ${gioDongChuan})`
  };
}

function dongGoiCauHinhHaiCa() {
  const check1 = kiemTraCaDangMo('COT1');
  const check2 = kiemTraCaDangMo('COT2');
  return {
    COT1: {
      ...cauHinhHaiCa.COT1,
      dangMoThucTe: check1.dangMo,
      khoaHan: check1.khoaHan,
      moTuDo: check1.moTuDo,
      thongBao: check1.lyDo
    },
    COT2: {
      ...cauHinhHaiCa.COT2,
      dangMoThucTe: check2.dangMo,
      khoaHan: check2.khoaHan,
      moTuDo: check2.moTuDo,
      thongBao: check2.lyDo
    },
  };
}

async function taiCauHinhHaiCaTuSheet() {
  try {
    const resCfg = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: "'PUSH_SUBSCRIPTIONS'!F2"
    });
    const raw = resCfg?.data?.values?.[0]?.[0];
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.COT1 && parsed.COT2) {
        if (Number(parsed.configVersion || 0) >= CA_CONFIG_VERSION) {
          cauHinhHaiCa = {
            COT1: { ...cauHinhHaiCa.COT1, ...parsed.COT1 },
            COT2: { ...cauHinhHaiCa.COT2, ...parsed.COT2 }
          };
        } else {
          // Lần nâng cấp đầu tiên lên bản khóa mặc định: giữ nguyên khung giờ Admin từng chỉnh nhưng ép KHÓA HẲN cả 2 QR
          cauHinhHaiCa = {
            COT1: {
              gioMo: parsed.COT1.gioMo || cauHinhHaiCa.COT1.gioMo,
              gioDong: parsed.COT1.gioDong || cauHinhHaiCa.COT1.gioDong,
              trangThaiThuCong: 'DONG'
            },
            COT2: {
              gioMo: parsed.COT2.gioMo || cauHinhHaiCa.COT2.gioMo,
              gioDong: parsed.COT2.gioDong || cauHinhHaiCa.COT2.gioDong,
              trangThaiThuCong: 'DONG'
            }
          };
          luuCauHinhHaiCaLenSheetNgam();
        }
      }
    } else {
      // Chưa có cấu hình lưu -> ghi mặc định KHÓA HẲN cả 2 QR
      luuCauHinhHaiCaLenSheetNgam();
    }
  } catch (e) {}
}

function luuCauHinhHaiCaLenSheetNgam() {
  (async () => {
    try {
      await damBaoVapidKeys(); // Đảm bảo tab PUSH_SUBSCRIPTIONS tồn tại
      const payloadToSave = { configVersion: CA_CONFIG_VERSION, ...cauHinhHaiCa };
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'PUSH_SUBSCRIPTIONS'!F1:F2",
        valueInputOption: 'RAW',
        requestBody: {
          values: [['CA_CONFIG_JSON'], [JSON.stringify(payloadToSave)]]
        }
      });
    } catch (e) {
      console.warn('Không thể lưu cấu hình 2 ca lên Sheet:', e.message);
    }
  })();
}

async function buildQrTokensForStaff(req) {
  const origin = `${req.protocol}://${req.get('host')}`;
  const t1 = taoQrTokenDong('COT1');
  const t2 = taoQrTokenDong('COT2');
  const url1 = `${origin}/diem-danh?ca=COT1&token=${encodeURIComponent(t1.token)}`;
  const url2 = `${origin}/diem-danh?ca=COT2&token=${encodeURIComponent(t2.token)}`;
  const [qrDataUrl1, qrDataUrl2] = await Promise.all([
    QRCode.toDataURL(url1, { width: 220, margin: 1 }).catch(() => ''),
    QRCode.toDataURL(url2, { width: 220, margin: 1 }).catch(() => '')
  ]);
  return {
    COT1: { ...t1, qrUrl: url1, qrDataUrl: qrDataUrl1 },
    COT2: { ...t2, qrUrl: url2, qrDataUrl: qrDataUrl2 }
  };
}

app.get('/api/cau-hinh-diem-danh', async (req, res) => {
  const data = dongGoiCauHinhHaiCa();
  // CHỈ tài khoản FTE / Admin có quyền Xem mục Điểm danh mới được cấp token QR động (chặn Rider lấy token từ xa)
  try {
    if (req.authUser && req.authUser.role !== 'RIDER') {
      const access = await resolveLiveUserAccess(req.authUser);
      const canViewQr = access && !access.locked && (access.role === 'SUPER_ADMIN' || Boolean(access.permissions?.diemDanh?.view));
      if (canViewQr) {
        data.qrTokens = await buildQrTokensForStaff(req);
      }
    }
  } catch (e) {}
  res.json(data);
});

// Kiểm tra nhanh token QR động khi Rider vừa mở trang /diem-danh
app.get('/api/diem-danh/verify-token', (req, res) => {
  const caKey = String(req.query.ca || 'COT1').toUpperCase().includes('2') ? 'COT2' : 'COT1';
  const checkCong = kiemTraCaDangMo(caKey);
  if (!checkCong.dangMo) {
    return res.json({ valid: false, gateClosed: true, message: checkCong.lyDo });
  }
  const checkTok = xacThucQrTokenDong(caKey, req.query.token);
  return res.json({
    valid: checkTok.valid,
    gateClosed: false,
    message: checkTok.valid ? 'Mã QR hợp lệ' : checkTok.reason
  });
});

// Đồng bộ nhanh danh sách Pick thế từ 'DATA BK PICK OPS 1-2' cho FTE trước giờ mở ca
app.post('/api/diem-danh/sync-pick-the', requireMenuView('diemDanh'), async (req, res) => {
  try {
    const todayInfo = getTodayVNInfo();
    const map = await layVaLuuPickTheHomNay(todayInfo.vn, true);
    const count = Object.keys(map || {}).length;
    return res.json({
      success: true,
      count,
      message: `Đã đồng bộ xong ${count} Rider Pick thế cho ngày ${todayInfo.vn}!`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi đồng bộ Pick thế: ' + err.message });
  }
});

app.post('/api/cap-nhat-cau-hinh-ca', requireMenuEdit('diemDanh'), async (req, res) => {
  const { caKey, trangThaiThuCong, gioMo, gioDong } = req.body;
  const targets = caKey === 'ALL' ? ['COT1', 'COT2'] : [caKey === 'COT2' ? 'COT2' : 'COT1'];

  targets.forEach((ca) => {
    if (trangThaiThuCong) {
      cauHinhHaiCa[ca].trangThaiThuCong = trangThaiThuCong === 'KHOA_HAN' ? 'DONG' : trangThaiThuCong;
    }
    if (gioMo) cauHinhHaiCa[ca].gioMo = chuanHoaHHMM(gioMo);
    if (gioDong) cauHinhHaiCa[ca].gioDong = chuanHoaHHMM(gioDong);
  });

  luuCauHinhHaiCaLenSheetNgam();

  const labelTarget = caKey === 'ALL' ? 'cả 2 ca (COT 1 & COT 2)' : (caKey === 'COT2' ? 'COT 2' : 'COT 1');
  let actionMsg = `Đã cập nhật cấu hình cho ${labelTarget}!`;
  if (trangThaiThuCong === 'DONG' || trangThaiThuCong === 'KHOA_HAN') {
    actionMsg = `🔒 Đã KHÓA HẲN mã QR điểm danh ${labelTarget}!`;
  } else if (trangThaiThuCong === 'EP_MO') {
    actionMsg = `🔓 Đã MỞ TỰ DO mã QR điểm danh ${labelTarget} (bỏ qua khung giờ)!`;
  } else if (trangThaiThuCong === 'MO') {
    actionMsg = `⏰ Đã chuyển ${labelTarget} về chế độ tự động theo khung giờ!`;
  }

  const cauHinhMoi = dongGoiCauHinhHaiCa();
  try { cauHinhMoi.qrTokens = await buildQrTokensForStaff(req); } catch (e) {}

  res.json({
    success: true,
    message: actionMsg,
    cauHinhMoi,
  });
});


// ================= HỆ THỐNG LƯU TRỮ ẢNH ĐIỂM DANH (ĐÃ BỎ LƯU 7 NGÀY BASE64 VÀO RAM CHỐNG OOM) =================
const tabAnhEnsureInFlight = new Map();
const MAX_SHEET_CELL_CHARS = 49500;

async function damBaoTabAnhHomNayTonTai(tenTab) {
  if (tabAnhEnsureInFlight.has(tenTab)) return tabAnhEnsureInFlight.get(tenTab);
  const job = (async () => {
    try {
      const meta = await sheets.spreadsheets.get({
        spreadsheetId: SPREADSHEET_ANH_ID,
        fields: 'sheets.properties.title',
      });
      const danhSachTabs = (meta.data.sheets || []).map(s => s.properties.title);
      if (!danhSachTabs.includes(tenTab)) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: SPREADSHEET_ANH_ID,
          requestBody: { requests: [{ addSheet: { properties: { title: tenTab } } }] }
        });
        const tieuDe = [['Mã Ảnh', 'Mã RD', 'Họ Tên', 'Ca', 'Giờ', 'Ngày', 'Key ISO', 'Tuần Key', 'Timestamp', 'Dữ Liệu Ảnh Base64']];
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ANH_ID,
          range: `'${tenTab}'!A1:J1`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: tieuDe }
        });
      }
    } catch (err) {
      console.warn('Lỗi tạo tab ảnh điểm danh:', err.message);
    } finally {
      tabAnhEnsureInFlight.delete(tenTab);
    }
  })();
  tabAnhEnsureInFlight.set(tenTab, job);
  return job;
}

// ================= HỆ THỐNG TÍNH KHOẢNG CÁCH (75M) & KIỂM TRA GIỜ TRỄ ĐIỂM DANH =================
const TARGET_LAT = 10.819452810093942;
const TARGET_LNG = 106.67217349075761;
const MAX_KHO_DISTANCE_MET = 75;

function tinhKhoangCachMetTuToaDo(viDo, kinhDo) {
  if (viDo === undefined || kinhDo === undefined || viDo === null || kinhDo === null || viDo === '' || kinhDo === '') {
    return null;
  }
  const latNum = parseFloat(String(viDo).trim().replace(',', '.'));
  const lngNum = parseFloat(String(kinhDo).trim().replace(',', '.'));
  if (isNaN(latNum) || isNaN(lngNum)) return null;

  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(latNum - TARGET_LAT);
  const dLng = toRad(lngNum - TARGET_LNG);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(TARGET_LAT)) * Math.cos(toRad(latNum)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

// Hàm xác định Phân loại (Có Pick / Không Pick) và Khung giờ quy định chuẩn giống 100% Sheet BÁO CÁO ĐIỂM DANH
function xacDinhKhungGioQuyDinhRider(caStr, hasPick) {
  const isCot2 = (caStr || '').toString().toUpperCase().includes('2');
  const phanLoai = hasPick ? 'Có Pick' : 'Không Pick';

  if (isCot2) {
    return {
      caChuan: 'COT 2',
      phanLoai,
      khungGio: hasPick ? '15h30 - 16h15' : '15h30 - 15h45',
      gioMocTre: hasPick ? '16:15:00' : '15:45:00'
    };
  }
  return {
    caChuan: 'COT 1',
    phanLoai,
    khungGio: hasPick ? '11h45 - 12h15' : '11h45 - 12h00',
    gioMocTre: hasPick ? '12:15:00' : '12:00:00'
  };
}

// Hàm tính số phút trễ theo công thức ROUND((CheckIn - MocTre)*1440, 1) của Sheet BÁO CÁO ĐIỂM DANH
function tinhChiTietTreGio(gioDiemDanhStr, gioMocTreStr) {
  if (!gioDiemDanhStr || !gioMocTreStr) {
    return { isLate: false, soGiayTre: 0, soPhutTre: 0, textTre: '' };
  }

  const pGio = gioDiemDanhStr.toString().trim().split(':').map(Number);
  const pMoc = gioMocTreStr.toString().trim().split(':').map(Number);

  if (pGio.length < 2 || pMoc.length < 2 || isNaN(pGio[0]) || isNaN(pGio[1]) || isNaN(pMoc[0]) || isNaN(pMoc[1])) {
    return { isLate: false, soGiayTre: 0, soPhutTre: 0, textTre: '' };
  }

  const secCheckIn = pGio[0] * 3600 + pGio[1] * 60 + (pGio[2] || 0);
  const secMoc = pMoc[0] * 3600 + pMoc[1] * 60 + (pMoc[2] || 0);

  if (secCheckIn <= secMoc) {
    return { isLate: false, soGiayTre: 0, soPhutTre: 0, textTre: '' };
  }

  const diffSec = secCheckIn - secMoc;
  // Công thức Sheet: làm tròn 1 chữ số thập phân (VD: 1.4, 2.2, 19)
  const phutThapPhan = Math.round((diffSec / 60) * 10) / 10;
  const finalPhut = phutThapPhan > 0 ? phutThapPhan : 0.1;

  return {
    isLate: true,
    soGiayTre: diffSec,
    soPhutTre: finalPhut,
    textTre: `${finalPhut} phút`
  };
}

let daDamBaoCotDiemDanh = false;
async function damBaoSheetLuuDiemDanhDuCot() {
  if (daDamBaoCotDiemDanh) return;
  try {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
      fields: 'sheets.properties(title,sheetId,gridProperties.columnCount)'
    });
    const sheetDD = (meta.data.sheets || []).find(s => s.properties.title === 'LƯU ĐIỂM DANH');
    if (sheetDD) {
      const colCount = sheetDD.properties.gridProperties?.columnCount || 12;
      if (colCount < 19) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
          requestBody: {
            requests: [{
              appendDimension: {
                sheetId: sheetDD.properties.sheetId,
                dimension: 'COLUMNS',
                length: 19 - colCount
              }
            }]
          }
        });
      }
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
        requestBody: {
          valueInputOption: 'USER_ENTERED',
          data: [
            { range: "'LƯU ĐIỂM DANH'!M1:N1", values: [['Phân Loại Pick', 'Khung Giờ Quy Định']] },
            { range: "'LƯU ĐIỂM DANH'!P1:S1", values: [['Ngày Pick Thế', 'Mã ID Pick Thế', 'Họ Tên RD Pick Thế', 'Ca / Tuyến Pick Thế']] }
          ]
        }
      });
      daDamBaoCotDiemDanh = true;
    }
  } catch (e) {
    if (String(e?.message || '').toLowerCase().includes('protected')) {
      daDamBaoCotDiemDanh = true; // Vùng tiêu đề đang khóa bảo vệ -> không lặp lại mỗi phút tốn quota
    }
    console.warn('Không thể mở rộng cột cho LƯU ĐIỂM DANH:', e.message);
  }
}

function chuanHoaNgayDDMMYYYY(str) {
  const s = (str || '').toString().trim();
  let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) {
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    const yyyy = m[3].length === 2 ? '20' + m[3] : m[3];
    return `${dd}/${mm}/${yyyy}`;
  }
  m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (m) return `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}`;
  return s;
}

// Đồng bộ danh sách RD đi Pick thế từ 'DATA BK PICK OPS 1-2' vào 'LƯU ĐIỂM DANH'!P:S (có singleflight chống ghi trùng)
let cachePickTheHomNay = { ngay: '', ts: 0, map: {} };
let pickTheSyncInFlight = null;
async function layVaLuuPickTheHomNay(ngayHomNayStr, forceSync = false) {
  const homNayChuan = chuanHoaNgayDDMMYYYY(ngayHomNayStr);
  if (!forceSync && cachePickTheHomNay.ngay === homNayChuan && (Date.now() - cachePickTheHomNay.ts) < 60 * 1000) {
    return cachePickTheHomNay.map;
  }
  if (!forceSync && pickTheSyncInFlight) return pickTheSyncInFlight;

  const job = (async () => {
  const pickTheMap = {};
  try {
    await damBaoSheetLuuDiemDanhDuCot();

    const [resSavedPS, resBkPick] = await Promise.allSettled([
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
        range: "'LƯU ĐIỂM DANH'!P1:S"
      }),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
        range: "'DATA BK PICK OPS 1-2'!A1:O"
      })
    ]);

    const savedPSRows = (resSavedPS.status === 'fulfilled' && resSavedPS.value?.data?.values) ? resSavedPS.value.data.values : [];
    const bkPickRows = (resBkPick.status === 'fulfilled' && resBkPick.value?.data?.values) ? resBkPick.value.data.values : [];

    // 1. Đọc dữ liệu Pick thế đã được chốt sẵn ở P:S cho ngày hôm nay
    const existingKeys = new Set();
    let lastRowPS = 1;
    for (let i = 1; i < savedPSRows.length; i++) {
      const r = savedPSRows[i] || [];
      const dCell = chuanHoaNgayDDMMYYYY(r[0]);
      const idCell = (r[1] || '').toString().trim();
      const nameCell = (r[2] || '').toString().trim();
      const infoCell = (r[3] || '').toString().trim();
      if (dCell || idCell) lastRowPS = i + 1;
      if (dCell && idCell) {
        existingKeys.add(`${dCell}|${idCell}`);
        if (dCell === homNayChuan) {
          pickTheMap[idCell] = { name: nameCell, info: infoCell || 'Pick thế' };
        }
      }
    }

    // 2. Đọc DATA BK PICK OPS 1-2 (ô O2 = Ngày tham chiếu, cột G & L = ID Rider Backup)
    if (bkPickRows.length > 1) {
      const ngayThamChieuO2 = chuanHoaNgayDDMMYYYY((bkPickRows[1] && bkPickRows[1][14]) ? bkPickRows[1][14] : homNayChuan);
      const rowsMoiCanLuu = [];

      if (!ngayThamChieuO2 || ngayThamChieuO2 === homNayChuan) {
        const tempBkMap = {};
        for (let i = 1; i < bkPickRows.length; i++) {
          const row = bkPickRows[i] || [];
          const zoneCot = (row[0] || '').toString().trim();
          const tuyenPick = (row[5] || '').toString().trim();
          const idG = (row[6] || '').toString().trim();
          const nameH = (row[7] || '').toString().trim();
          const idL = (row[11] || '').toString().trim();
          const nameM = (row[12] || '').toString().trim();
          const moTa = [zoneCot, tuyenPick].filter(Boolean).join(' | ') || 'Pick thế';

          if (/^\d{4,8}$/.test(idG) && !tempBkMap[idG]) {
            tempBkMap[idG] = { name: nameH, info: moTa };
          }
          if (/^\d{4,8}$/.test(idL)) {
            if (!tempBkMap[idL]) tempBkMap[idL] = { name: nameM, info: moTa };
            else if (!tempBkMap[idL].name && nameM) tempBkMap[idL].name = nameM;
          }
        }

        Object.keys(tempBkMap).forEach(id => {
          pickTheMap[id] = tempBkMap[id];
          const key = `${homNayChuan}|${id}`;
          if (!existingKeys.has(key)) {
            rowsMoiCanLuu.push([homNayChuan, id, tempBkMap[id].name || '', tempBkMap[id].info || 'Pick thế']);
            existingKeys.add(key);
          }
        });

        // Tự động lưu các RD Pick thế mới phát hiện vào cột P:S của LƯU ĐIỂM DANH
        if (rowsMoiCanLuu.length > 0) {
          const startRow = lastRowPS + 1;
          await sheets.spreadsheets.values.update({
            spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
            range: `'LƯU ĐIỂM DANH'!P${startRow}:S${startRow + rowsMoiCanLuu.length - 1}`,
            valueInputOption: 'USER_ENTERED',
            requestBody: { values: rowsMoiCanLuu }
          });
        }
      }
    }

    cachePickTheHomNay = { ngay: homNayChuan, ts: Date.now(), map: pickTheMap };
  } catch (e) {
    console.warn('Lỗi đồng bộ Pick thế:', e.message);
  }
  return pickTheMap;
  })().finally(() => {
    pickTheSyncInFlight = null;
  });
  pickTheSyncInFlight = job;
  return job;
}

let isRecheckingDD = false;
let lastRecheckDDTime = 0;
async function recheckKhoangCachDiemDanhSheet() {
  if (isRecheckingDD || (Date.now() - lastRecheckDDTime < 10 * 60 * 1000)) return;
  isRecheckingDD = true;
  lastRecheckDDTime = Date.now();
  try {
    await damBaoSheetLuuDiemDanhDuCot();
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
      range: "'LƯU ĐIỂM DANH'!A:L",
    });
    const rows = res.data.values || [];
    if (rows.length === 0) return;

    const updates = [];
    const headerRow = rows[0] || [];
    if (!headerRow[11] || !headerRow[11].toString().trim()) {
      updates.push({ range: "'LƯU ĐIỂM DANH'!L1", values: [['Recheck Khoảng Cách (m)']] });
    }

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const viDo = r[8];
      const kinhDo = r[9];
      const cotK = (r[10] || '').toString().trim();
      const cotL = (r[11] || '').toString().trim();

      if (viDo && kinhDo) {
        const soMet = tinhKhoangCachMetTuToaDo(viDo, kinhDo);
        if (soMet !== null) {
          const viTriChuan75m = soMet <= MAX_KHO_DISTANCE_MET ? 'Trong kho' : 'Ngoài kho';
          const kcChuan = `${soMet}m`;
          if (cotK !== viTriChuan75m || cotL !== kcChuan) {
            updates.push({
              range: `'LƯU ĐIỂM DANH'!K${i + 1}:L${i + 1}`,
              values: [[viTriChuan75m, kcChuan]]
            });
          }
        }
      }
    }

    if (updates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
        requestBody: { valueInputOption: 'USER_ENTERED', data: updates }
      });
    }
  } catch (e) {
  } finally {
    isRecheckingDD = false;
  }
}

setTimeout(() => { recheckKhoangCachDiemDanhSheet(); }, 5000);

// ================= SỔ CHỐNG TRÙNG ĐIỂM DANH TRONG NGÀY + HÀNG ĐỢI GHI THEO LÔ (CHỊU TẢI 300+ RIDER CÙNG LÚC) =================
const todayCheckinRegistry = {
  dateIso: '',
  keys: new Map(), // `${riderId}|${caTag}` -> { id, name, ca, gio }
  devices: new Map(), // `${deviceId}|${caTag}` -> { id, name, ca, gio } (chống 1 máy điểm danh hộ nhiều người)
  pendingRows: [], // [{ key, row }] các dòng vừa điểm danh đang đợi batch flush lên Sheet
  loadedFromSheet: false,
  loadInFlight: null
};

let cachedLichSuDiemDanhPack = null;
let lastLichSuDiemDanhTime = 0;
let lichSuDiemDanhInFlight = null;

function invalidateLichSuDiemDanhCache() {
  cachedLichSuDiemDanhPack = null;
  lastLichSuDiemDanhTime = 0;
}

function resetCheckinRegistryIfNewDay(dateIso) {
  if (todayCheckinRegistry.dateIso !== dateIso) {
    todayCheckinRegistry.dateIso = dateIso;
    todayCheckinRegistry.keys.clear();
    todayCheckinRegistry.devices.clear();
    todayCheckinRegistry.pendingRows = [];
    todayCheckinRegistry.loadedFromSheet = false;
    todayCheckinRegistry.loadInFlight = null;
    invalidateLichSuDiemDanhCache();
  }
}

async function ensureTodayCheckinRegistryLoaded(todayInfo) {
  resetCheckinRegistryIfNewDay(todayInfo.iso);
  if (todayCheckinRegistry.loadedFromSheet) return;
  if (todayCheckinRegistry.loadInFlight) return todayCheckinRegistry.loadInFlight;

  todayCheckinRegistry.loadInFlight = (async () => {
    try {
      const resLuu = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
        range: "'LƯU ĐIỂM DANH'!A:N"
      });
      const rows = (resLuu?.data?.values || []).slice(1);
      rows.forEach((r) => {
        if (!r || r.length === 0) return;
        const valA = (r[0] || '').toString().trim();
        const valB = (r[1] || '').toString().trim();
        const isToday = valB === todayInfo.vn ||
          valB === todayInfo.vnNoZero ||
          chuanHoaNgayIso(valB) === todayInfo.iso ||
          valA.includes(todayInfo.vn) ||
          valA.includes(todayInfo.vnNoZero);
        if (!isToday) return;
        const rId = (r[3] || '').toString().trim();
        if (!rId) return;
        const caTag = (r[5] || '').toString().toUpperCase().includes('2') ? 'COT2' : 'COT1';
        const key = `${rId}|${caTag}`;
        if (!todayCheckinRegistry.keys.has(key)) {
          todayCheckinRegistry.keys.set(key, {
            id: rId,
            name: (r[4] || '').toString().trim(),
            ca: caTag === 'COT2' ? 'COT 2' : 'COT 1',
            gio: (r[2] || '').toString().trim()
          });
        }
      });
      todayCheckinRegistry.loadedFromSheet = true;
    } catch (e) {
      console.warn('Không nạp được sổ chống trùng điểm danh hôm nay:', e.message);
    } finally {
      todayCheckinRegistry.loadInFlight = null;
    }
  })();

  return todayCheckinRegistry.loadInFlight;
}

const diemDanhWriteQueue = createBatchAppendQueue({
  name: 'QUEUE_DIEM_DANH',
  spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
  valueInputOption: 'USER_ENTERED',
  flushIntervalMs: 2500,
  maxBatchSize: 30,
  beforeFlush: async () => {
    await damBaoSheetLuuDiemDanhDuCot();
  },
  onFlushed: (picked) => {
    const flushedKeys = new Set(picked.map(it => it.meta?.dupKey).filter(Boolean));
    if (flushedKeys.size > 0) {
      todayCheckinRegistry.pendingRows = todayCheckinRegistry.pendingRows.filter(p => !flushedKeys.has(p.key));
    }
    invalidateLichSuDiemDanhCache();
  }
});

const anhDiemDanhWriteQueue = createBatchAppendQueue({
  name: 'QUEUE_ANH_DIEM_DANH',
  spreadsheetId: SPREADSHEET_ANH_ID,
  valueInputOption: 'RAW',
  flushIntervalMs: 4000,
  maxBatchSize: 15,
  beforeFlush: async (range) => {
    const m = String(range || '').match(/^'([^']+)'!/);
    if (m && m[1]) await damBaoTabAnhHomNayTonTai(m[1]);
  }
});

// 5.9 API SIÊU NHẸ TRA CỨU RIDER ĐIỂM DANH (~200 bytes — KHÔNG LỘ SĐT/BSX CỦA 300 RIDER KHÁC)
app.get('/api/diem-danh/check-rider', async (req, res) => {
  try {
    const rawQ = String(req.query.q || req.query.id || '').trim();
    const cleanQ = rawQ.replace(/[\s\u200B-\u200D\uFEFF\u00A0]+/g, ' ').trim().toLowerCase();
    const cleanIdOnly = cleanQ.replace(/\s+/g, '');
    if (!cleanIdOnly) {
      return res.json({ found: false });
    }

    const caParam = String(req.query.ca || 'COT 1').toUpperCase();
    const caTagReq = caParam.includes('2') ? 'COT2' : 'COT1';
    const todayInfo = getTodayVNInfo();

    const [pack] = await Promise.all([
      fetchRiderDataCached(false),
      ensureTodayCheckinRegistryLoaded(todayInfo)
    ]);
    const riders = pack?.data?.riders || [];

    // Ưu tiên khớp chính xác mã ID trước; nếu gõ chữ >= 2 ký tự thì cho phép tìm theo tên
    let found = riders.find(r => String(r.id || '').trim().toLowerCase() === cleanIdOnly);
    if (!found && cleanQ.length >= 2 && !/^\d+$/.test(cleanIdOnly)) {
      found = riders.find(r => String(r.name || '').toLowerCase().includes(cleanQ));
    }

    if (!found) {
      return res.json({ found: false });
    }

    const rdId = String(found.id).trim();
    const rdCaChuan = String(found.ca || 'COT 1').toUpperCase().includes('2') ? 'COT 2' : 'COT 1';
    const rdCaTag = rdCaChuan === 'COT 2' ? 'COT2' : 'COT1';
    const coLichLam = kiemTraLichLamHomNayServer(found, todayInfo);

    const dupInfo = todayCheckinRegistry.keys.get(`${rdId}|${caTagReq}`) ||
      todayCheckinRegistry.keys.get(`${rdId}|${rdCaTag}`) || null;

    return res.json({
      found: true,
      rider: {
        id: rdId,
        name: found.name || rdId,
        ca: found.ca || 'COT 1',
        quanDeli: found.quanDeli || '',
        phuongDeli: found.phuongDeli || '',
        coLichLam,
        daDiemDanhHomNay: Boolean(dupInfo),
        gioDaDiemDanh: dupInfo?.gio || ''
      }
    });
  } catch (err) {
    console.warn('Lỗi check-rider điểm danh:', err.message);
    return res.status(500).json({ found: false, message: 'Lỗi tra cứu tạm thời, vui lòng thử lại!' });
  }
});

// 6. API: Điểm danh Rider (QR xoay vòng 3 phút + bắt buộc ảnh + chống điểm danh hộ + Batch Append cho 300+ Rider)
app.post('/api/diem-danh', async (req, res) => {
  try {
    const { riderId, riderName, caDiemDanh, caThucTe, anhBase64, ghiChu, coLichLam, viDo, kinhDo, qrToken, deviceId, gpsAccuracy } = req.body;
    if (!riderId) return res.status(400).json({ success: false, message: 'Thiếu mã Rider' });

    const caCheckKey = (caDiemDanh || '').toUpperCase().includes('2') ? 'COT2' : 'COT1';
    const checkCong = kiemTraCaDangMo(caCheckKey);
    if (!checkCong.dangMo) return res.status(403).json({ success: false, message: checkCong.lyDo });

    // 1. XÁC THỰC MÃ QR ĐỘNG (XOAY VÒNG 3 PHÚT — CHẶN CHỤP GỬI LINK QUA ZALO)
    const isStaffHelping = Boolean(req.authUser && ['SUPER_ADMIN', 'FTE'].includes(req.authUser.role));
    const checkQr = xacThucQrTokenDong(caCheckKey, qrToken);
    if (!checkQr.valid && !isStaffHelping) {
      return res.status(403).json({ success: false, qrExpired: true, message: checkQr.reason });
    }

    // 2. BẮT BUỘC ẢNH CHỤP TRỰC TIẾP TẠI TRẠM (CHẶN BỎ QUA CAMERA)
    const cleanAnh = String(anhBase64 || '').trim();
    if (!cleanAnh || !cleanAnh.startsWith('data:image/') || cleanAnh.length < 1500) {
      return res.status(400).json({
        success: false,
        message: 'Bắt buộc chụp ảnh trực tiếp bằng Camera sau tại trạm mới được xác nhận điểm danh!'
      });
    }

    // 3. BẮT BUỘC CÓ TỌA ĐỘ GPS
    if (viDo === undefined || kinhDo === undefined || viDo === '' || kinhDo === '') {
      return res.status(400).json({
        success: false,
        message: 'Thiếu dữ liệu vị trí GPS! Vui lòng bật định vị (Location) để điểm danh.'
      });
    }

    if (coLichLam === false) {
      return res.status(400).json({ success: false, message: 'Hôm nay bạn không có lịch làm, vui lòng check lại với FTE khu vực!' });
    }

    const todayInfo = getTodayVNInfo();
    const { now, p, timestamp, vn: ngayDiemDanh, gio: gioDiemDanh, iso: keyNgayIso } = todayInfo;
    const tenTabAnhNgay = `ảnh - ${p.day}/${p.month}/${p.year}`;
    const cleanRiderId = String(riderId).trim();

    // 4. CHỐNG ĐIỂM DANH HỘ: Nếu máy đang đăng nhập tài khoản Rider khác -> chặn ngay
    if (req.authUser && req.authUser.role === 'RIDER' && String(req.authUser.id).trim() !== cleanRiderId) {
      return res.status(403).json({
        success: false,
        message: `Chặn điểm danh hộ: Máy này đang đăng nhập tài khoản Rider ${req.authUser.name} (${req.authUser.id}), không thể điểm danh thay cho Mã RD ${cleanRiderId}!`
      });
    }

    // 4.5 HỖ TRỢ ACC DEMO (999999) TEST TÍNH NĂNG ĐIỂM DANH -> GHI NHẬN CHO SUPER ADMIN (KHÔNG GHI LÊN SHEET ĐIỂM DANH THẬT!)
    if (isDemoRiderId(cleanRiderId)) {
      recordDemoSandboxEvent({
        category: 'DIEM_DANH',
        title: `Test Điểm danh QR (${caCheckKey})`,
        summary: `Ca: ${caDiemDanh || caCheckKey} • GPS: ${viDo}, ${kinhDo} • Ghi chú: ${ghiChu || '—'}`,
        payload: { caDiemDanh: caDiemDanh || caCheckKey, viDo, kinhDo, gpsAccuracy, ghiChu: ghiChu || '' },
        imageBase64: cleanAnh
      });
      return res.json({
        success: true,
        isDemo: true,
        message: '🧪 [CHẾ ĐỘ TEST DEMO] Điểm danh thành công! Super Admin đã nhận được ảnh & tọa độ trong Hộp Kiểm Thử Acc Demo (KHÔNG ghi lên Sheet thật).'
      });
    }

    // Đảm bảo nạp sổ chống trùng hôm nay + danh sách Rider (từ RAM cache, <1ms)
    const [riderPack] = await Promise.all([
      fetchRiderDataCached(false).catch(() => null),
      ensureTodayCheckinRegistryLoaded(todayInfo)
    ]);

    const rosterRiders = riderPack?.data?.riders || cachedRiderDataResponse?.riders || [];
    const foundRd = rosterRiders.find(r => String(r.id).trim() === cleanRiderId) || null;
    if (!foundRd) {
      return res.status(404).json({ success: false, message: `Không tìm thấy Mã Rider ${cleanRiderId} trong danh sách KV2!` });
    }

    // Xác thực lại lịch làm phía Server (chống client bỏ qua kiểm tra)
    if (!kiemTraLichLamHomNayServer(foundRd, todayInfo)) {
      return res.status(400).json({ success: false, message: 'Hôm nay bạn có lịch OFF / không có ca làm việc, vui lòng kiểm tra với FTE khu vực!' });
    }

    const caChuan = (foundRd?.ca || caThucTe || caDiemDanh || 'COT 1').toUpperCase().includes('2') ? 'COT 2' : 'COT 1';
    const caTag = caChuan === 'COT 2' ? 'COT2' : 'COT1';
    if (caTag !== caCheckKey) {
      return res.status(400).json({ success: false, message: `Bạn thuộc ${caChuan}, không thể điểm danh vào mã QR của ${caCheckKey === 'COT2' ? 'COT 2' : 'COT 1'}!` });
    }
    const finalRiderName = foundRd?.name || riderName || cleanRiderId;

    // 5. CHỐNG 1 THIẾT BỊ ĐIỂM DANH HỘ NHIỀU RIDER TRONG CÙNG CA/NGÀY (trừ khi FTE/Admin hỗ trợ)
    const cleanDeviceId = String(deviceId || '').trim().slice(0, 80);
    const devKey = cleanDeviceId ? `${cleanDeviceId}|${caTag}` : '';
    if (devKey && !isStaffHelping) {
      const devUsed = todayCheckinRegistry.devices.get(devKey);
      if (devUsed && devUsed.id !== cleanRiderId) {
        return res.status(409).json({
          success: false,
          message: `Chặn điểm danh hộ: Thiết bị này đã điểm danh cho Rider ${devUsed.name} (${devUsed.id}) lúc ${devUsed.gio}. Mỗi điện thoại chỉ được điểm danh cho 1 Rider/ca!`
        });
      }
    }

    // Chống điểm danh trùng 2 lần trong cùng 1 ca/ngày phía Server (kể cả mở tab ẩn danh)
    const dupKey = `${cleanRiderId}|${caTag}`;
    const existingDD = todayCheckinRegistry.keys.get(dupKey);
    if (existingDD) {
      return res.status(409).json({
        success: false,
        alreadyCheckedIn: true,
        message: `Rider ${finalRiderName} (${cleanRiderId}) đã điểm danh ca ${caChuan} lúc ${existingDD.gio || 'hôm nay'} rồi!`
      });
    }

    let viTri = 'Không xác định';
    let khoangCachStr = 'Không xác định';
    const distanceMet = tinhKhoangCachMetTuToaDo(viDo, kinhDo);
    if (distanceMet !== null) {
      viTri = distanceMet <= MAX_KHO_DISTANCE_MET ? 'Trong kho' : 'Ngoài kho';
      khoangCachStr = `${distanceMet}m`;
    }
    const accNum = (gpsAccuracy !== undefined && gpsAccuracy !== null && gpsAccuracy !== '') ? Number(gpsAccuracy) : null;
    let gpsFlagNote = '';
    if (accNum !== null && !isNaN(accNum)) {
      if (accNum === 0) gpsFlagNote = ' [CẢNH BÁO: GPS accuracy=0 bất thường]';
      else if (accNum > 250) gpsFlagNote = ` [GPS sai số ±${Math.round(accNum)}m]`;
    }

    // 1. Kiểm tra Pick cố định từ TỔNG QUAN RD
    const hasFixedPick = Boolean(
      foundRd && foundRd.tuyenPick && foundRd.tuyenPick.toString().trim() !== '' && foundRd.tuyenPick.toString().trim() !== '-'
    );

    // 2. Kiểm tra Pick thế hôm nay từ LƯU ĐIỂM DANH!P:S & DATA BK PICK OPS 1-2 (đã có RAM cache 60s)
    const pickTheMapToday = await layVaLuuPickTheHomNay(ngayDiemDanh, false);
    const pickTheInfo = pickTheMapToday[cleanRiderId] || null;
    const hasPick = hasFixedPick || Boolean(pickTheInfo);
    const phanLoaiPickLuu = pickTheInfo ? 'Pick thế' : (hasFixedPick ? 'Pick cố định' : 'Không Pick');

    const cfgGio = xacDinhKhungGioQuyDinhRider(caChuan, hasPick);
    const treInfo = tinhChiTietTreGio(gioDiemDanh, cfgGio.gioMocTre);
    const trangThaiDiemDanh = treInfo.isLate ? `Trễ ${treInfo.soPhutTre} phút` : 'Đã điểm danh';

    const tuanKey = getTuanKey(now);
    const maAnh = `IMG_${cleanRiderId}_${Date.now()}`;
    const tsNow = Date.now();

    if (cleanAnh.length > MAX_SHEET_CELL_CHARS) {
      console.warn(`Ảnh điểm danh của Rider ${cleanRiderId} vượt giới hạn ô Google Sheets (${cleanAnh.length} ký tự), bỏ qua ghi Base64.`);
    } else {
      const rowAnh = [maAnh, cleanRiderId, finalRiderName, caChuan, gioDiemDanh, ngayDiemDanh, keyNgayIso, tuanKey, tsNow.toString(), cleanAnh];
      anhDiemDanhWriteQueue.enqueue(`'${tenTabAnhNgay}'!A:J`, rowAnh, { riderId: cleanRiderId });
    }

    const ghiChuFinal = `Đã chụp ảnh xác thực tại trạm${gpsFlagNote}`;
    const newRow = [
      timestamp, ngayDiemDanh, gioDiemDanh, cleanRiderId, finalRiderName, caChuan,
      trangThaiDiemDanh, ghiChuFinal, viDo || '', kinhDo || '', viTri, khoangCachStr,
      phanLoaiPickLuu, cfgGio.khungGio
    ];

    // Ghi nhận tức thì vào sổ RAM trong ngày + đưa vào hàng đợi Batch Append (gom 30 dòng / 2.5s = 1 lệnh Google Sheets!)
    todayCheckinRegistry.keys.set(dupKey, {
      id: cleanRiderId,
      name: finalRiderName,
      ca: caChuan,
      gio: gioDiemDanh
    });
    if (devKey) {
      todayCheckinRegistry.devices.set(devKey, {
        id: cleanRiderId,
        name: finalRiderName,
        ca: caChuan,
        gio: gioDiemDanh
      });
    }
    todayCheckinRegistry.pendingRows.push({ key: dupKey, row: newRow });
    invalidateLichSuDiemDanhCache();

    diemDanhWriteQueue.enqueue("'LƯU ĐIỂM DANH'!A:N", newRow, { dupKey });

    return res.status(200).json({
      success: true,
      message: `Đã điểm danh thành công lúc ${gioDiemDanh}! (${phanLoaiPickLuu} • Khung: ${cfgGio.khungGio} • Cách trạm: ${khoangCachStr})`,
      trangThai: trangThaiDiemDanh,
      khoangCach: khoangCachStr
    });
  } catch (error) {
    console.error('Lỗi điểm danh:', error.message);
    return res.status(500).json({ success: false, message: 'Lỗi ghi nhận điểm danh: ' + error.message });
  }
});

// 7. API: Lịch sử điểm danh hôm nay (Cache 15s + ETag 304 + Gộp tức thì các dòng đang nằm trong Batch Queue)
app.get('/api/lich-su-diem-danh', requireMenuView('diemDanh'), async (req, res) => {
  try {
    recheckKhoangCachDiemDanhSheet(); // Đã throttle tối đa 1 lần / 10 phút

    const todayInfo = getTodayVNInfo();
    const rawReqDate = String(req.query.date || '').trim();
    let targetIso = todayInfo.iso;
    let targetVn = todayInfo.vn;
    let targetVnNoZero = todayInfo.vnNoZero;
    let isViewingTodayDD = true;

    if (rawReqDate) {
      const mIso = rawReqDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      const mVn = rawReqDate.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (mIso) {
        const y = parseInt(mIso[1], 10), mo = parseInt(mIso[2], 10), d = parseInt(mIso[3], 10);
        targetIso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        targetVn = `${String(d).padStart(2, '0')}/${String(mo).padStart(2, '0')}/${y}`;
        targetVnNoZero = `${d}/${mo}/${y}`;
        isViewingTodayDD = (targetIso === todayInfo.iso);
      } else if (mVn) {
        const d = parseInt(mVn[1], 10), mo = parseInt(mVn[2], 10), y = parseInt(mVn[3], 10);
        targetIso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        targetVn = `${String(d).padStart(2, '0')}/${String(mo).padStart(2, '0')}/${y}`;
        targetVnNoZero = `${d}/${mo}/${y}`;
        isViewingTodayDD = (targetIso === todayInfo.iso);
      }
    }

    const nowMs = Date.now();
    if (isViewingTodayDD && !req.query.force && cachedLichSuDiemDanhPack && (nowMs - lastLichSuDiemDanhTime < 15000)) {
      return sendJsonPack(req, res, cachedLichSuDiemDanhPack);
    }
    if (isViewingTodayDD && !req.query.force && lichSuDiemDanhInFlight) {
      const sharedPack = await lichSuDiemDanhInFlight;
      return sendJsonPack(req, res, sharedPack);
    }

    const computeJob = (async () => {
    if (isViewingTodayDD) resetCheckinRegistryIfNewDay(todayInfo.iso);
    const homNayChuan = targetVn;
    const homNayKhongSo0 = targetVnNoZero;
    const homNayIso = targetIso;

    const [resLuu, resRd, pickTheMapToday] = await Promise.all([
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
        range: "'LƯU ĐIỂM DANH'!A:N"
      }).catch(() => ({ data: { values: [] } })),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
        range: "'TỔNG QUAN RD'!M1:W"
      }).catch(() => ({ data: { values: [] } })),
      isViewingTodayDD ? layVaLuuPickTheHomNay(homNayChuan, false) : Promise.resolve({})
    ]);

    const allRowsLuu = resLuu?.data?.values || [];
    const rdRosterRows = resRd?.data?.values || [];

    // Tra cứu thông tin Tuyến Pick cố định từ TỔNG QUAN RD
    const riderInfoMap = {};
    if (rdRosterRows.length > 2) {
      for (let r = 2; r < rdRosterRows.length; r++) {
        const row = rdRosterRows[r] || [];
        const rId = (row[3] || '').toString().trim();
        if (!rId) continue;
        const caRos = (row[2] || '').toString().trim();
        const tuyenPick = (row[7] || '').toString().trim();
        const quanDeli = (row[8] || '').toString().trim();
        const hasPick = Boolean(tuyenPick && tuyenPick !== '-' && tuyenPick !== '—' && tuyenPick !== '0' && tuyenPick.toLowerCase() !== 'không');
        riderInfoMap[rId] = { caRos, tuyenPick: hasPick ? tuyenPick : '', quanDeli, hasPick };
      }
    } else if (cachedRiderDataResponse && Array.isArray(cachedRiderDataResponse.riders)) {
      cachedRiderDataResponse.riders.forEach(rd => {
        const tp = (rd.tuyenPick || '').toString().trim();
        const hasPick = Boolean(tp && tp !== '-' && tp !== '—' && tp !== '0' && tp.toLowerCase() !== 'không');
        riderInfoMap[rd.id] = { caRos: rd.ca || '', tuyenPick: hasPick ? tp : '', quanDeli: rd.quanDeli || '', hasPick };
      });
    }

    const sheetTodayRows = allRowsLuu.slice(1).filter(r => {
      if (!r || r.length === 0) return false;
      const valA = (r[0] || '').toString().trim();
      const valB = (r[1] || '').toString().trim();
      return valB === homNayChuan ||
             valB === homNayKhongSo0 ||
             chuanHoaNgayIso(valB) === homNayIso ||
             valA.includes(homNayChuan) ||
             valA.includes(homNayKhongSo0);
    });

    // Đồng bộ sổ chống trùng + gộp các dòng đang nằm trong hàng đợi Batch Queue để FTE thấy ngay lập tức
    const seenSheetKeys = new Set();
    if (isViewingTodayDD) {
      sheetTodayRows.forEach((r) => {
        const rId = (r[3] || '').toString().trim();
        if (!rId) return;
        const caTag = (r[5] || '').toString().toUpperCase().includes('2') ? 'COT2' : 'COT1';
        const k = `${rId}|${caTag}`;
        seenSheetKeys.add(k);
        if (!todayCheckinRegistry.keys.has(k)) {
          todayCheckinRegistry.keys.set(k, {
            id: rId,
            name: (r[4] || '').toString().trim(),
            ca: caTag === 'COT2' ? 'COT 2' : 'COT 1',
            gio: (r[2] || '').toString().trim()
          });
        }
      });
      todayCheckinRegistry.loadedFromSheet = true;
    }

    const mergedRows = [...sheetTodayRows];
    if (isViewingTodayDD) {
      todayCheckinRegistry.pendingRows.forEach((pItem) => {
        if (!seenSheetKeys.has(pItem.key)) {
          mergedRows.push(pItem.row);
          seenSheetKeys.add(pItem.key);
        }
      });
    }

    let list = mergedRows
      .map((r, idx) => {
        const rId = (r[3] || '').toString().trim();
        const rName = (r[4] || '').toString().trim();
        const rdRef = riderInfoMap[rId] || {};
        const caRow = (r[5] || rdRef.caRos || 'COT 1').toString().trim().toUpperCase();
        const gioRow = (r[2] || '').toString().trim();
        const rawViDo = (r[8] || '').toString().trim();
        const rawKinhDo = (r[9] || '').toString().trim();
        const cotMPick = (r[12] || '').toString().trim().toLowerCase();

        const m = tinhKhoangCachMetTuToaDo(rawViDo, rawKinhDo);
        const kc = m !== null ? `${m}m` : ((r[11] || '').toString().trim() || '—');
        const viTriChuan = m !== null ? (m <= MAX_KHO_DISTANCE_MET ? 'Trong kho' : 'Ngoài kho') : (r[10] || 'Trong kho');

        // Xác định Có Pick từ 3 nguồn: Pick thế (P:S / DATA BK PICK OPS 1-2) HOẶC Cột M đã lưu HOẶC Pick cố định (TỔNG QUAN RD)
        const isPickThe = Boolean(pickTheMapToday && pickTheMapToday[rId]) || cotMPick.includes('pick thế');
        const hasPickFinal = Boolean(rdRef.hasPick) || isPickThe || cotMPick.includes('pick cố định');

        const cfgGio = xacDinhKhungGioQuyDinhRider(caRow, hasPickFinal);
        const calcTre = tinhChiTietTreGio(gioRow, cfgGio.gioMocTre);

        return {
          stt: idx + 1,
          thoiGian: r[0] || '',
          ngay: r[1] || '',
          gio: gioRow,
          id: rId,
          name: rName,
          ca: cfgGio.caChuan,
          quanDeli: rdRef.quanDeli || '',
          tuyenPick: rdRef.tuyenPick || (pickTheMapToday[rId]?.info || ''),
          phanLoaiPick: isPickThe ? 'Pick thế' : (rdRef.hasPick ? 'Có Pick' : 'Không Pick'),
          khungGioQuyDinh: cfgGio.khungGio,
          ketQua: calcTre.isLate ? 'Trễ' : 'Đúng giờ',
          trangThai: calcTre.isLate ? 'Trễ' : 'Đúng giờ',
          soPhutTre: calcTre.soPhutTre,
          thoiGianTre: calcTre.isLate ? `${calcTre.soPhutTre}` : '',
          ghiChu: r[7] || '',
          viDo: rawViDo || '—',
          kinhDo: rawKinhDo || '—',
          viTri: viTriChuan,
          khoangCach: kc
        };
      })
      .reverse();

    const pack = buildJsonPack(list);
    if (isViewingTodayDD) {
      cachedLichSuDiemDanhPack = pack;
      lastLichSuDiemDanhTime = Date.now();
    }
    return pack;
    })().finally(() => {
      if (isViewingTodayDD) lichSuDiemDanhInFlight = null;
    });

    if (isViewingTodayDD) lichSuDiemDanhInFlight = computeJob;
    const finalPack = await computeJob;
    return sendJsonPack(req, res, finalPack);
  } catch (e) {
    console.warn('Lỗi đọc lịch sử điểm danh:', e.message);
    if (cachedLichSuDiemDanhPack) return sendJsonPack(req, res, cachedLichSuDiemDanhPack);
    res.json([]);
  }
});

// 8. API: Thông Tin Chung Rider (Pre-Gzip + ETag 304 + singleflight 10 phút)
let cachedThongTinChungData = null;
let cachedThongTinChungPack = null;
let lastThongTinChungFetchTime = 0;
let thongTinChungInFlight = null;

app.get('/api/thong-tin-chung-rider', requireAuth, async (req, res) => {
  try {
    if (!req.query.force && cachedThongTinChungPack && (Date.now() - lastThongTinChungFetchTime < 600000)) {
      return sendJsonPack(req, res, cachedThongTinChungPack);
    }
    if (!req.query.force && thongTinChungInFlight) {
      const sharedPack = await thongTinChungInFlight;
      return sendJsonPack(req, res, sharedPack);
    }

    const computeJob = (async () => {
    const response = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: '1tBjwEVJrbv4UNxdKH0wIEX5ar62gg3YQIVNWwE5ik54',
      ranges: [
        "'HUB TO HUB'!B6:H",
        "'GROUP ZALO'!A2:B",
        "'QUY ĐỊNH & GIỜ GIẤC'!A1:F30"
      ]
    });

    const valueRanges = response.data.valueRanges || [];

    // 1. Dữ liệu Hub to Hub
    const rawHub = valueRanges[0]?.values || [];
    const hubToHub = [];
    for (let i = 1; i < rawHub.length; i++) {
      const r = rawHub[i];
      if (!r || !r[0]) continue;
      hubToHub.push({
        zoneId: r[0] || '',
        quanCu: r[1] || '',
        phuongMoi: r[2] || '',
        phuongCu: r[3] || '',
        hubTraHang: r[4] || '',
        maTram: r[5] || '',
        diaChiTram: r[6] || ''
      });
    }

    // 2. Dữ liệu Group Zalo
    const rawZalo = valueRanges[1]?.values || [];
    let listZaloRaw = rawZalo.filter(r => r && r[0] && r[1]).map(r => ({
      ten: r[0].toString().trim(),
      link: r[1].toString().trim()
    }));

    if (listZaloRaw.length === 0) {
      listZaloRaw = [
        { ten: "GROUP THÔNG BÁO KHU VỰC 2", link: "https://zalo.me/g/zpaqsalq3rsp2ujhnupq" },
        { ten: "RIDER SDD KV 2 ( QUẬN 2 - QUẬN 4 - QUẬN 7 - QUẬN 9 - BÌNH THẠNH )", link: "https://zalo.me/g/vwcnkfxkzsipkisurqc4" },
        { ten: "RIDER BACKUP FT KV1+2", link: "https://zalo.me/g/aavbzd404" },
        { ten: "KHU VỰC 2 NEW COT1", link: "https://zalo.me/g/nnuxoghprlgkac0ubtt4" },
        { ten: "KHU VỰC 2 NEW COT2", link: "https://zalo.me/g/8u97hmugwv7tk9asf3i5" }
      ];
    }

    // SERVER SINH MÃ QR TRỰC TIẾP DẠNG BASE64 CHO TỪNG NHÓM (KHÔNG LO BỊ CHẶN MẠNG)
    const groupZalo = await Promise.all(listZaloRaw.map(async (g) => {
      let qrBase64 = '';
      try {
        qrBase64 = await QRCode.toDataURL(g.link, {
          width: 200,
          margin: 1,
          color: { dark: '#000000', light: '#ffffff' }
        });
      } catch (errQr) {
        console.error("Lỗi tạo QR cho nhóm:", g.ten);
      }
      return {
        ten: g.ten,
        link: g.link,
        qrImage: qrBase64 // Trả về chuỗi ảnh data:image/png;base64,...
      };
    }));

    // 3. Dữ liệu Quy Định & Giờ Giấc (Tab QUY ĐỊNH & GIỜ GIẤC: A=COT 1, B=COT 2, D=QUY ĐỊNH CHUNG)
    const rawQuyDinh = valueRanges[2]?.values || [];
    const qdHeader = (rawQuyDinh[0] || []).map(h => String(h || '').trim().toUpperCase());
    const colCot1 = qdHeader.findIndex(h => h.includes('COT 1') || h === 'COT1');
    const colCot2 = qdHeader.findIndex(h => h.includes('COT 2') || h === 'COT2');
    const colChung = qdHeader.findIndex(h => h.includes('QUY ĐỊNH') || h.includes('QUY DINH') || h.includes('CHUNG'));
    const idxC1 = colCot1 !== -1 ? colCot1 : 0;
    const idxC2 = colCot2 !== -1 ? colCot2 : 1;
    const idxCh = colChung !== -1 ? colChung : 3;
    const cot1Items = [];
    const cot2Items = [];
    const chungItems = [];
    for (let i = 1; i < rawQuyDinh.length; i++) {
      const r = rawQuyDinh[i] || [];
      const v1 = String(r[idxC1] || '').trim();
      const v2 = String(r[idxC2] || '').trim();
      const vCh = String(r[idxCh] || '').trim();
      if (v1) cot1Items.push(v1);
      if (v2) cot2Items.push(v2);
      if (vCh) chungItems.push(vCh);
    }
    const quyDinhStruct = { cot1: cot1Items, cot2: cot2Items, quyDinhChung: chungItems };
    const quyDinh = [
      ...(cot1Items.length ? [{ tieuDe: 'CA COT 1 — GIỜ GIẤC & ĐIỂM DANH', noiDung: cot1Items.join('\n') }] : []),
      ...(cot2Items.length ? [{ tieuDe: 'CA COT 2 — GIỜ GIẤC & ĐIỂM DANH', noiDung: cot2Items.join('\n') }] : []),
      ...(chungItems.length ? [{ tieuDe: 'QUY ĐỊNH CHUNG KHU VỰC 2', noiDung: chungItems.join('\n') }] : [])
    ];
    cachedThongTinChungData = { hubToHub, groupZalo, quyDinh, quyDinhStruct };
    cachedThongTinChungPack = buildJsonPack(cachedThongTinChungData);
    lastThongTinChungFetchTime = Date.now();
    return cachedThongTinChungPack;
    })().finally(() => {
      thongTinChungInFlight = null;
    });
    thongTinChungInFlight = computeJob;
    const finalPack = await computeJob;
    return sendJsonPack(req, res, finalPack);

  } catch (error) {
    console.error("Lỗi đọc sheet Thông Tin Chung:", error.message);
    if (cachedThongTinChungPack) return sendJsonPack(req, res, cachedThongTinChungPack);
    res.status(500).json({ error: error.message });
  }
});

// API CHO FTE / ADMIN CHỈNH SỬA TRỰC TIẾP TAB "QUY ĐỊNH & GIỜ GIẤC" TRÊN WEB VÀ LƯU THẲNG LÊN GOOGLE SHEET
app.post('/api/thong-tin-chung/quy-dinh', requireStaff, async (req, res) => {
  try {
    const acc = req.authAccess || {};
    const u = req.authUser || {};
    const roleUpper = String(acc.role || u.role || '').toUpperCase();
    const canEdit = roleUpper === 'SUPER_ADMIN'
      || roleUpper === 'FTE'
      || Boolean(acc.permissions?.thongTinRider?.edit);
    if (!canEdit) {
      return res.status(403).json({ success: false, message: '⛔ Tài khoản của bạn chưa được cấp quyền chỉnh sửa Quy Định & Giờ Giấc!' });
    }

    const cleanList = (arr) => (Array.isArray(arr) ? arr : [])
      .map(v => String(v ?? '').replace(/\r\n/g, '\n').trim())
      .filter(Boolean)
      .slice(0, 50);

    const cot1Items = cleanList(req.body?.cot1);
    const cot2Items = cleanList(req.body?.cot2);
    const chungItems = cleanList(req.body?.quyDinhChung);

    if (cot1Items.length === 0 && cot2Items.length === 0 && chungItems.length === 0) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập ít nhất 1 dòng nội dung trước khi lưu!' });
    }

    const SHEET_ID_THONG_TIN = '1tBjwEVJrbv4UNxdKH0wIEX5ar62gg3YQIVNWwE5ik54';
    const TAB_QD = 'QUY ĐỊNH & GIỜ GIẤC';

    // Đọc dòng 1 & số dòng đang có để xác định chính xác vị trí cột COT 1 / COT 2 / QUY ĐỊNH CHUNG (không đụng cột khác!)
    const curRes = await sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID_THONG_TIN,
      range: `'${TAB_QD}'!A1:F60`
    });
    const curRows = curRes.data.values || [];
    const qdHeader = (curRows[0] || []).map(h => String(h || '').trim().toUpperCase());
    const colCot1 = qdHeader.findIndex(h => h.includes('COT 1') || h === 'COT1');
    const colCot2 = qdHeader.findIndex(h => h.includes('COT 2') || h === 'COT2');
    const colChung = qdHeader.findIndex(h => h.includes('QUY ĐỊNH') || h.includes('QUY DINH') || h.includes('CHUNG'));
    const idxC1 = colCot1 !== -1 ? colCot1 : 0;
    const idxC2 = colCot2 !== -1 ? colCot2 : 1;
    const idxCh = colChung !== -1 ? colChung : 3;

    const colLetter = (idx) => String.fromCharCode(65 + idx);
    const maxClearRows = Math.max(curRows.length, cot1Items.length + 1, cot2Items.length + 1, chungItems.length + 1, 30);
    const dataRowCount = Math.min(Math.max(maxClearRows - 1, 20), 55);

    const padColValues = (items) => {
      const out = [];
      for (let i = 0; i < dataRowCount; i++) {
        out.push([i < items.length ? items[i] : '']);
      }
      return out;
    };

    const endRow = 1 + dataRowCount;
    const updateData = [
      { range: `'${TAB_QD}'!${colLetter(idxC1)}2:${colLetter(idxC1)}${endRow}`, values: padColValues(cot1Items) },
      { range: `'${TAB_QD}'!${colLetter(idxC2)}2:${colLetter(idxC2)}${endRow}`, values: padColValues(cot2Items) },
      { range: `'${TAB_QD}'!${colLetter(idxCh)}2:${colLetter(idxCh)}${endRow}`, values: padColValues(chungItems) }
    ];

    // Nếu Sheet chưa có dòng header dòng 1 thì khởi tạo luôn header chuẩn
    if (!curRows[0] || curRows[0].every(c => !String(c || '').trim())) {
      updateData.unshift(
        { range: `'${TAB_QD}'!${colLetter(idxC1)}1`, values: [['COT 1']] },
        { range: `'${TAB_QD}'!${colLetter(idxC2)}1`, values: [['COT 2']] },
        { range: `'${TAB_QD}'!${colLetter(idxCh)}1`, values: [['QUY ĐỊNH CHUNG']] }
      );
    }

    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: SHEET_ID_THONG_TIN,
      resource: {
        valueInputOption: 'RAW',
        data: updateData
      }
    });

    const quyDinhStruct = { cot1: cot1Items, cot2: cot2Items, quyDinhChung: chungItems };
    const quyDinh = [
      ...(cot1Items.length ? [{ tieuDe: 'CA COT 1 — GIỜ GIẤC & ĐIỂM DANH', noiDung: cot1Items.join('\n') }] : []),
      ...(cot2Items.length ? [{ tieuDe: 'CA COT 2 — GIỜ GIẤC & ĐIỂM DANH', noiDung: cot2Items.join('\n') }] : []),
      ...(chungItems.length ? [{ tieuDe: 'QUY ĐỊNH CHUNG KHU VỰC 2', noiDung: chungItems.join('\n') }] : [])
    ];

    // Cập nhật tức thì cache RAM để toàn bộ Rider & FTE thấy bản mới ngay lập tức!
    if (cachedThongTinChungData) {
      cachedThongTinChungData = { ...cachedThongTinChungData, quyDinh, quyDinhStruct };
      cachedThongTinChungPack = buildJsonPack(cachedThongTinChungData);
      lastThongTinChungFetchTime = Date.now();
    } else {
      cachedThongTinChungPack = null;
      lastThongTinChungFetchTime = 0;
    }

    const updatedAt = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    return res.json({
      success: true,
      message: `Đã lưu Quy Định & Giờ Giấc lên Google Sheet (${cot1Items.length} dòng COT1, ${cot2Items.length} dòng COT2, ${chungItems.length} quy định chung)!`,
      quyDinhStruct,
      quyDinh,
      updatedBy: u.name || u.username || roleUpper,
      updatedAt
    });
  } catch (error) {
    console.error('Lỗi lưu sheet QUY ĐỊNH & GIỜ GIẤC:', error.message);
    return res.status(500).json({ success: false, message: 'Lỗi ghi Google Sheet: ' + error.message });
  }
});

// ================= HỆ THỐNG PHÂN QUYỀN VÀ TÀI KHOẢN (ACCOUNT WED APP KV2) =================

// HẰNG SỐ ĐỌC TAB "data FTE" (CÙNG FILE DASHBOARD KV2)
const GID_DATA_FTE = 2041350343;
let cacheDataFteList = { ts: 0, rows: [] };

async function layDanhSachDataFte(forceRefresh = false) {
  if (!forceRefresh && cacheDataFteList.rows.length > 0 && (Date.now() - cacheDataFteList.ts) < 60 * 1000) {
    return cacheDataFteList.rows;
  }
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_DOI_DES_ID,
    fields: 'sheets.properties(title,sheetId)'
  });
  const tabObj = (meta.data.sheets || []).find(s => s.properties.sheetId === GID_DATA_FTE);
  const tabTitle = tabObj ? tabObj.properties.title : 'data FTE';

  const resFte = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_DOI_DES_ID,
    range: `'${tabTitle}'!A2:M`
  });
  const rows = resFte.data.values || [];
  const parsed = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || [];
    const fullName = (r[1] || '').toString().trim(); // Cột B: Fullname
    const opsId = (r[2] || '').toString().trim();    // Cột C: OPS ID
    const title = (r[5] || '').toString().trim();    // Cột F: Title
    const status = (r[6] || '').toString().trim();   // Cột G: Status
    const coverage = (r[11] || '').toString().trim(); // Cột L: Coverage / Coverage + Task

    if (!opsId || opsId.toLowerCase() === 'ops id' || !/^ops[a-z0-9._-]+$/i.test(opsId)) continue;
    const covNorm = coverage.toLowerCase().replace(/\s+/g, '');
    const isKv2 = covNorm === 'kv2' || covNorm === 'all' || covNorm.includes('1&2');

    parsed.push({
      opsId,
      opsIdLower: opsId.toLowerCase(),
      fullName: fullName || opsId,
      title,
      status,
      coverage: coverage || 'Khác KV2',
      isKv2
    });
  }

  cacheDataFteList = { ts: Date.now(), rows: parsed };
  return parsed;
}

function normNameMatchFte(str) {
  return (str || '')
    .toString()
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function timFteTrongDataFte(fteList, usernameOrId, fullName) {
  const cleanU = (usernameOrId || '').toString().trim().toLowerCase();
  const cleanN = normNameMatchFte(fullName);
  let found = (fteList || []).find(f => f.opsIdLower === cleanU);
  if (!found && cleanN) {
    found = (fteList || []).find(f => normNameMatchFte(f.fullName) === cleanN);
  }
  return found || null;
}

// API đăng xuất: xóa HttpOnly JWT cookie
app.post('/api/auth/logout', (req, res) => {
  clearAuthSessionCookie(res, req);
  res.json({ success: true, message: 'Đã đăng xuất an toàn!' });
});

// API đọc danh sách tài khoản đã lưu trên thiết bị này (CHỈ trả metadata hiển thị từ HttpOnly cookie mã hóa AES-256-GCM, không lộ mật khẩu)
app.get('/api/auth/remembered-accounts', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const list = readRememberVault(req).map(x => ({
    accountKey: x.accountKey,
    role: x.role,
    id: x.id,
    username: x.username,
    name: x.name
  }));
  return res.json({ success: true, accounts: list });
});

// API quên 1 (hoặc toàn bộ) tài khoản đã lưu trên thiết bị này
app.post('/api/auth/forget-remembered', (req, res) => {
  const { accountKey, clearAll } = req.body || {};
  if (clearAll) {
    removeAccountFromRememberVault(res, req, '');
  } else if (accountKey) {
    removeAccountFromRememberVault(res, req, accountKey);
  }
  return res.json({ success: true, accounts: readRememberVault(req).filter(x => !clearAll && x.accountKey !== accountKey).map(x => ({ accountKey: x.accountKey, role: x.role, id: x.id, username: x.username, name: x.name })) });
});

// API đăng nhập nhanh 1 chạm cho tài khoản đã chọn "Lưu đăng nhập" (xác thực qua HttpOnly AES-256-GCM vault + kiểm tra quyền sống & dấu vân tay mật khẩu trên Google Sheets)
app.post('/api/auth/quick-login', async (req, res) => {
  try {
    const accountKey = String(req.body?.accountKey || '').trim();
    if (!accountKey) return res.status(400).json({ success: false, message: 'Thiếu mã tài khoản đã lưu!' });

    const vault = readRememberVault(req);
    const entry = vault.find(x => x.accountKey === accountKey);
    if (!entry) {
      return res.status(401).json({ success: false, message: 'Phiên lưu đăng nhập đã hết hạn, vui lòng nhập lại mật khẩu!' });
    }

    // 1. Tài khoản giả Rider Demo 999999
    if (entry.role === 'RIDER' && isDemoRiderId(entry.id)) {
      if (entry.pf !== makePassFingerprint(DEMO_RIDER_PASS)) {
        removeAccountFromRememberVault(res, req, accountKey);
        return res.status(401).json({ success: false, message: 'Phiên Demo đã thay đổi, vui lòng đăng nhập lại!' });
      }
      const demoUserObj = {
        role: 'RIDER',
        id: DEMO_RIDER_ID,
        name: DEMO_RIDER_NAME,
        phone: demoRiderSandbox.phone,
        quanO: demoRiderSandbox.quanO,
        bienSoXe: demoRiderSandbox.bienSoXe,
        isDemo: true,
        demoMode: demoRiderSandbox.mode,
        rememberMe: true,
        permissions: { ...DEFAULT_RIDER_PERMS }
      };
      setAuthSessionCookie(res, req, demoUserObj, { rememberMe: true });
      return res.json({ success: true, user: demoUserObj });
    }

    // 2. Tài khoản RIDER thật
    if (entry.role === 'RIDER') {
      const cleanId = String(entry.id || '').trim().toLowerCase();
      const [resRiders, resAcc, resPerm] = await Promise.all([
        sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_TONG_QUAN_ID, range: "'TỔNG QUAN RD'!P3:Q" }),
        sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'ACCOUNT_RIDER'!A2:F" }),
        sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'Sheet1'!A2:G" })
      ]);
      const foundRider = (resRiders.data.values || []).find(r => (r[0] || '').toString().trim().toLowerCase() === cleanId);
      const accRow = (resAcc.data.values || []).find(r => (r[0] || '').toString().trim().toLowerCase() === cleanId);
      if (!foundRider || !accRow) {
        removeAccountFromRememberVault(res, req, accountKey);
        return res.status(401).json({ success: false, message: 'Tài khoản Rider không còn tồn tại trên hệ thống!' });
      }
      const liveStoredPass = (accRow[1] || '').toString().trim();
      if (!entry.pf || entry.pf !== makePassFingerprint(liveStoredPass)) {
        removeAccountFromRememberVault(res, req, accountKey);
        return res.status(401).json({ success: false, message: 'Mật khẩu tài khoản này vừa thay đổi hoặc vừa được cấp lại — vui lòng đăng nhập bằng mật khẩu mới!' });
      }
      let riderCustomPerms = { ...DEFAULT_RIDER_PERMS };
      try {
        const rDefault = (resPerm.data.values || []).find(r => (r[3] || '').trim() === 'RIDER_DEFAULT');
        if (rDefault && rDefault[6]) riderCustomPerms = JSON.parse(rDefault[6]);
      } catch (e) {}

      const riderUserObj = {
        role: 'RIDER',
        id: String(foundRider[0]).trim(),
        name: String(foundRider[1] || foundRider[0]).trim(),
        phone: chuanHoaSdtVN(accRow[3] || ''),
        quanO: (accRow[4] || '').toString().trim(),
        bienSoXe: (accRow[5] || '').toString().trim(),
        rememberMe: true,
        permissions: riderCustomPerms
      };
      setAuthSessionCookie(res, req, riderUserObj, { rememberMe: true });
      saveAccountToRememberVault(res, req, { role: 'RIDER', id: riderUserObj.id, username: riderUserObj.id, name: riderUserObj.name, passFingerprint: entry.pf });
      return res.json({ success: true, user: riderUserObj });
    }

    // 3. Tài khoản FTE / SUPER_ADMIN
    const cleanU = String(entry.username || entry.id || '').trim().toLowerCase();
    const resUsers = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'Sheet1'!A2:G" });
    const users = resUsers.data.values || [];
    const foundUser = users.find(u => (u[0] || '').toString().trim().toLowerCase() === cleanU);
    if (!foundUser) {
      removeAccountFromRememberVault(res, req, accountKey);
      return res.status(401).json({ success: false, message: 'Tài khoản không còn tồn tại trên hệ thống!' });
    }
    const savedUser = (foundUser[0] || '').toString().trim();
    const savedPass = (foundUser[1] || '').toString().trim();
    const savedName = (foundUser[2] || savedUser).toString().trim();
    const savedRole = (foundUser[3] || 'FTE').toString().trim();
    const trangThai = (foundUser[4] || 'Chờ duyệt').toString().trim();

    if (trangThai !== 'Đã duyệt') {
      removeAccountFromRememberVault(res, req, accountKey);
      return res.status(403).json({ success: false, message: `Tài khoản hiện đang ở trạng thái [${trangThai}]!` });
    }
    if (!entry.pf || entry.pf !== makePassFingerprint(savedPass)) {
      removeAccountFromRememberVault(res, req, accountKey);
      return res.status(401).json({ success: false, message: 'Mật khẩu tài khoản này đã thay đổi — vui lòng nhập lại mật khẩu mới!' });
    }

    let fteOtherCommonPerms = { ...DEFAULT_FTE_OTHER_PERMS };
    const fteOtherDefaultRow = users.find(r => (r[3] || '').trim() === 'FTE_OTHER_DEFAULT');
    if (fteOtherDefaultRow && fteOtherDefaultRow[6]) {
      try { fteOtherCommonPerms = JSON.parse(fteOtherDefaultRow[6]); } catch (e) {}
    }

    let userPerms = null;
    if (savedRole === 'FTE_OTHER_KV') {
      userPerms = fteOtherCommonPerms;
    } else {
      try { userPerms = foundUser[6] ? JSON.parse(foundUser[6]) : null; } catch (e) {}
      if (!userPerms) userPerms = getDefaultKv2FtePerms(savedRole === 'FTE');
    }

    let userCoverage = savedRole === 'FTE' ? 'KV 2' : '';
    try {
      const fteListCheck = await layDanhSachDataFte();
      const matchedFte = timFteTrongDataFte(fteListCheck, savedUser, savedName);
      if (matchedFte && matchedFte.coverage) userCoverage = matchedFte.coverage;
    } catch (e) {}

    const fteUserObj = { role: savedRole, username: savedUser, id: savedUser, name: savedName, coverage: userCoverage, rememberMe: true, permissions: userPerms };
    setAuthSessionCookie(res, req, fteUserObj, { rememberMe: true });
    saveAccountToRememberVault(res, req, { role: savedRole, id: savedUser, username: savedUser, name: savedName, passFingerprint: entry.pf });
    return res.json({ success: true, user: fteUserObj });
  } catch (err) {
    console.error('Lỗi quick-login:', err.message);
    return res.status(500).json({ success: false, message: 'Không thể tự động đăng nhập lúc này, vui lòng nhập mật khẩu!' });
  }
});

// API đồng bộ phiên đăng nhập: xác thực bắt buộc qua JWT HttpOnly Cookie & cập nhật quyền mới nhất + tự gia hạn phiên Lưu đăng nhập
app.get('/api/auth/sync-session', async (req, res) => {
  try {
    if (!req.authUser) {
      return res.json({ success: false, requireLogin: true });
    }

    const access = await resolveLiveUserAccess(req.authUser);
    if (!access) {
      clearAuthSessionCookie(res, req);
      return res.json({ success: false, requireLogin: true });
    }
    if (access.locked) {
      clearAuthSessionCookie(res, req);
      return res.json({ success: true, locked: true });
    }
    if (access.role !== 'RIDER' && access.status && access.status !== 'Đã duyệt') {
      clearAuthSessionCookie(res, req);
      return res.json({ success: false, requireLogin: true });
    }

    const isRemember = req.authUser.rememberMe !== false;

    if (access.role === 'RIDER') {
      if (isRemember) {
        setAuthSessionCookie(res, req, { id: access.id, username: access.id, role: 'RIDER', name: access.name }, { rememberMe: true });
      }
      if (isDemoRiderId(access.id)) {
        return res.json({
          success: true,
          role: 'RIDER',
          id: DEMO_RIDER_ID,
          name: DEMO_RIDER_NAME,
          phone: demoRiderSandbox.phone,
          quanO: demoRiderSandbox.quanO,
          bienSoXe: demoRiderSandbox.bienSoXe,
          isDemo: true,
          demoMode: demoRiderSandbox.mode,
          rememberMe: isRemember,
          permissions: access.permissions
        });
      }
      let extraProfile = { phone: '', quanO: '', bienSoXe: '' };
      try {
        const resAcc = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'ACCOUNT_RIDER'!A2:F" });
        const accRow = (resAcc.data.values || []).find(r => (r[0] || '').toString().trim().toLowerCase() === String(access.id).trim().toLowerCase());
        if (accRow) {
          extraProfile = {
            phone: chuanHoaSdtVN(accRow[3] || ''),
            quanO: (accRow[4] || '').toString().trim(),
            bienSoXe: (accRow[5] || '').toString().trim()
          };
        }
      } catch (e) {}
      return res.json({
        success: true,
        role: 'RIDER',
        id: access.id,
        name: access.name,
        phone: extraProfile.phone,
        quanO: extraProfile.quanO,
        bienSoXe: extraProfile.bienSoXe,
        rememberMe: isRemember,
        permissions: access.permissions
      });
    }

    let fteCoverage = access.role === 'FTE' ? 'KV 2' : '';
    try {
      const fteList = await layDanhSachDataFte();
      const matched = timFteTrongDataFte(fteList, access.username, access.name);
      if (matched && matched.coverage) fteCoverage = matched.coverage;
    } catch (e) {}

    // Tự động gia hạn cookie 90 ngày khi bật Lưu đăng nhập, hoặc cập nhật nếu Admin đổi role/tên
    if (isRemember || access.role !== req.authUser.role || access.name !== req.authUser.name) {
      setAuthSessionCookie(res, req, { id: access.id, username: access.username, role: access.role, name: access.name }, { rememberMe: isRemember });
    }

    return res.json({
      success: true,
      role: access.role,
      id: access.id,
      username: access.username,
      name: access.name,
      coverage: fteCoverage,
      rememberMe: isRemember,
      permissions: access.permissions
    });
  } catch (e) {
    return res.json({ success: false });
  }
});


// 9. API: ĐĂNG NHẬP (TỰ ĐỘNG CẤP TÀI KHOẢN RIDER & FTE THEO MÃ OPS + YÊU CẦU ĐỔI PASS LẦN ĐẦU)
app.post('/api/auth/login', async (req, res) => {
  try {
    const { loaiDangNhap, username, password, riderId } = req.body;
    const rememberMe = req.body?.rememberMe !== false;

    // A. RIDER: Đăng nhập bằng ID & Mật khẩu
    if (loaiDangNhap === 'RIDER') {
      if (!riderId || !password) return res.status(400).json({ success: false, message: 'Vui lòng nhập ID và Mật khẩu!' });

      const cleanInputId = riderId.toString().trim().toLowerCase();

      // ACC GIẢ RIDER TEST (ID: 999999 / MK: test1234 — chạy trong RAM sandbox, không ghi rác Google Sheets thật)
      if (isDemoRiderId(cleanInputId)) {
        if (String(password).trim() !== DEMO_RIDER_PASS) {
          return res.status(401).json({ success: false, message: 'Sai mật khẩu tài khoản Rider Demo! (MK test là: test1234)' });
        }
        const demoUserObj = {
          role: 'RIDER',
          id: DEMO_RIDER_ID,
          name: DEMO_RIDER_NAME,
          phone: demoRiderSandbox.phone,
          quanO: demoRiderSandbox.quanO,
          bienSoXe: demoRiderSandbox.bienSoXe,
          isDemo: true,
          demoMode: demoRiderSandbox.mode,
          rememberMe,
          permissions: { ...DEFAULT_RIDER_PERMS }
        };
        setAuthSessionCookie(res, req, demoUserObj, { rememberMe });
        if (rememberMe) {
          saveAccountToRememberVault(res, req, { role: 'RIDER', id: DEMO_RIDER_ID, username: DEMO_RIDER_ID, name: DEMO_RIDER_NAME, passFingerprint: makePassFingerprint(DEMO_RIDER_PASS) });
        }
        return res.json({
          success: true,
          requirePasswordChange: false,
          rememberMe,
          user: demoUserObj
        });
      }

      const resRiders = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
        range: "'TỔNG QUAN RD'!P3:Q",
      });
      const rows = resRiders.data.values || [];
      const foundRider = rows.find(r => (r[0] || '').toString().trim().toLowerCase() === cleanInputId);

      if (!foundRider) {
        return res.status(401).json({ success: false, message: `Mã ID [${riderId}] không thuộc danh sách nhân sự Khu Vực 2!` });
      }

      const resAcc = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'ACCOUNT_RIDER'!A2:F",
      });
      const accRows = resAcc.data.values || [];
      const riderAccIndex = accRows.findIndex(r => (r[0] || '').toString().trim().toLowerCase() === cleanInputId);

      let currentPassword = cleanInputId;
      let isFirstTime = false;
      let currentPhone = '';
      let currentQuanO = '';
      let currentBienSoXe = '';

      if (riderAccIndex !== -1) {
        currentPassword = (accRows[riderAccIndex][1] || '').toString().trim();
        if (currentPassword.toLowerCase() === cleanInputId) isFirstTime = true;
        currentPhone = chuanHoaSdtVN(accRows[riderAccIndex][3] || '');
        currentQuanO = (accRows[riderAccIndex][4] || '').toString().trim();
        currentBienSoXe = (accRows[riderAccIndex][5] || '').toString().trim();
      } else {
        isFirstTime = true;
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: "'ACCOUNT_RIDER'!A:C",
          valueInputOption: 'RAW',
          requestBody: { values: [[String(foundRider[0]), String(foundRider[0]), String(foundRider[1] || foundRider[0])]] }
        });
      }

      const riderPassRef = {};
      const isRiderPassValid = await verifyPasswordAndMigrate({
        inputPass: password,
        storedPass: currentPassword,
        isDefaultPass: isFirstTime,
        sheetTab: 'ACCOUNT_RIDER',
        rowNumber: riderAccIndex !== -1 ? (riderAccIndex + 2) : -1,
        outRef: riderPassRef
      });
      if (!isRiderPassValid) {
        return res.status(401).json({ success: false, message: 'Sai mật khẩu!' });
      }

      let riderCustomPerms = { ...DEFAULT_RIDER_PERMS };
      try {
        const resPerm = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'Sheet1'!A2:G" });
        const pRows = resPerm.data.values || [];
        const rDefault = pRows.find(r => (r[3] || '').trim() === 'RIDER_DEFAULT');
        if (rDefault && rDefault[6]) riderCustomPerms = JSON.parse(rDefault[6]);
      } catch (e) {}

      const riderUserObj = { role: 'RIDER', id: foundRider[0], name: foundRider[1] || foundRider[0], phone: currentPhone, quanO: currentQuanO, bienSoXe: currentBienSoXe, rememberMe, permissions: riderCustomPerms };
      setAuthSessionCookie(res, req, riderUserObj, { rememberMe });
      if (rememberMe && !isFirstTime) {
        saveAccountToRememberVault(res, req, { role: 'RIDER', id: riderUserObj.id, username: riderUserObj.id, name: riderUserObj.name, passFingerprint: makePassFingerprint(riderPassRef.finalStoredPass || currentPassword) });
      }

      return res.json({
        success: true,
        requirePasswordChange: isFirstTime,
        rememberMe,
        user: riderUserObj
      });
    }

    // B. FTE / SUPER ADMIN (Hỗ trợ tài khoản cũ + đăng nhập lần đầu bằng mã Ops từ sheet data FTE)
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Vui lòng điền đủ Mã Ops / Tài khoản và Mật khẩu!' });
    }

    const cleanUser = username.toString().trim().toLowerCase();
    if (isDemoRiderId(cleanUser)) {
      return res.status(400).json({ success: false, message: 'Tài khoản Rider Demo (999999) cần đăng nhập ở tab RIDER (mật khẩu: test1234)!' });
    }
    const cleanPass = password.toString().trim();

    const resUsers = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: "'Sheet1'!A2:G"
    });
    const users = resUsers.data.values || [];

    // Đọc cấu hình quyền chung cho FTE khác KV2 (FTE_OTHER_DEFAULT)
    let fteOtherCommonPerms = {
      tuyenRider: { view: true, edit: false },
      lichOff: { view: false, edit: false },
      performance: { view: false, edit: false },
      hangHoa: { view: true, edit: false },
      diemDanh: { view: false, edit: false },
      thongTinRider: { view: true, edit: false },
      doiDes: { view: true, edit: false }
    };
    const fteOtherDefaultRow = users.find(r => (r[3] || '').trim() === 'FTE_OTHER_DEFAULT');
    if (fteOtherDefaultRow && fteOtherDefaultRow[6]) {
      try { fteOtherCommonPerms = JSON.parse(fteOtherDefaultRow[6]); } catch (e) {}
    }

    // 1. Kiểm tra tài khoản đã tồn tại trong Sheet1 chưa
    const foundUserIdx = users.findIndex(u => (u[0] || '').toString().trim().toLowerCase() === cleanUser);
    const foundUser = foundUserIdx !== -1 ? users[foundUserIdx] : null;

    if (foundUser) {
      const savedUser = (foundUser[0] || '').toString().trim();
      const savedPass = (foundUser[1] || '').toString().trim();
      const savedName = (foundUser[2] || savedUser).toString().trim();
      const savedRole = (foundUser[3] || 'FTE').toString().trim();
      const trangThai = (foundUser[4] || 'Chờ duyệt').toString().trim();

      if (savedRole === 'RIDER_DEFAULT' || savedRole === 'FTE_OTHER_DEFAULT') {
        return res.status(401).json({ success: false, message: 'Tài khoản cấu hình hệ thống không thể đăng nhập!' });
      }

      const isPassDefaultOps = !isBcryptHash(savedPass) && savedPass.toLowerCase() === cleanUser && /^ops\d+/i.test(cleanUser);
      const ftePassRef = {};
      const isPasswordValid = await verifyPasswordAndMigrate({
        inputPass: cleanPass,
        storedPass: savedPass,
        isDefaultPass: isPassDefaultOps,
        sheetTab: 'Sheet1',
        rowNumber: foundUserIdx + 2,
        outRef: ftePassRef
      });

      if (!isPasswordValid) {
        return res.status(401).json({ success: false, message: 'Sai tên đăng nhập hoặc mật khẩu!' });
      }

      let effectiveTrangThai = trangThai;
      if (effectiveTrangThai === 'Chờ duyệt' && /^ops/i.test(cleanUser)) {
        try {
          const freshFtes = await layDanhSachDataFte(true);
          const matchedActiveFte = freshFtes.find(f => f.opsIdLower === cleanUser && (!f.status || f.status.toLowerCase() === 'active'));
          if (matchedActiveFte) {
            await sheets.spreadsheets.values.update({
              spreadsheetId: SPREADSHEET_ACCOUNT_ID,
              range: `'Sheet1'!E${foundUserIdx + 2}`,
              valueInputOption: 'RAW',
              requestBody: { values: [['Đã duyệt']] }
            });
            effectiveTrangThai = 'Đã duyệt';
          }
        } catch (e) {}
      }
      if (effectiveTrangThai !== 'Đã duyệt') {
        return res.status(403).json({ success: false, message: `Tài khoản đang ở trạng thái: [${effectiveTrangThai}].` });
      }

      let userPerms = null;
      if (savedRole === 'FTE_OTHER_KV') {
        userPerms = fteOtherCommonPerms;
      } else {
        try { userPerms = foundUser[6] ? JSON.parse(foundUser[6]) : null; } catch (e) {}
        if (!userPerms) {
          const isFTE = savedRole === 'FTE';
          userPerms = getDefaultKv2FtePerms(isFTE);
        }
      }

      let userCoverage = savedRole === 'FTE' ? 'KV 2' : '';
      try {
        const fteListCheck = await layDanhSachDataFte();
        const matchedFte = timFteTrongDataFte(fteListCheck, savedUser, savedName);
        if (matchedFte && matchedFte.coverage) userCoverage = matchedFte.coverage;
      } catch (e) {}

      const fteUserObj = { role: savedRole, username: savedUser, id: savedUser, name: savedName, coverage: userCoverage, rememberMe, permissions: userPerms };
      setAuthSessionCookie(res, req, fteUserObj, { rememberMe });
      if (rememberMe && !isPassDefaultOps) {
        saveAccountToRememberVault(res, req, { role: savedRole, id: savedUser, username: savedUser, name: savedName, passFingerprint: makePassFingerprint(ftePassRef.finalStoredPass || savedPass) });
      }

      return res.json({
        success: true,
        requirePasswordChange: isPassDefaultOps,
        rememberMe,
        user: fteUserObj
      });
    }

    // 2. Nếu chưa có trong Sheet1 -> Tra cứu trong tab "data FTE" theo Mã OPS ID (Cột C) — tự refresh nếu chưa thấy trong cache!
    let fteList = await layDanhSachDataFte(false);
    let fteInfo = fteList.find(f => f.opsIdLower === cleanUser);
    if (!fteInfo) {
      fteList = await layDanhSachDataFte(true);
      fteInfo = fteList.find(f => f.opsIdLower === cleanUser);
    }

    if (!fteInfo) {
      if (/^\d{4,12}$/.test(cleanUser)) {
        return res.status(401).json({
          success: false,
          wrongTabRider: true,
          message: `Bạn đang nhập Mã ID số [${username}] ở mục FTE / Admin! Nếu bạn là Rider, vui lòng chuyển sang tab [RIDER] để đăng nhập (mục FTE dùng mã có chữ "Ops...").`
        });
      }
      return res.status(401).json({ success: false, message: `Không tìm thấy Mã Ops / Tài khoản [${username}] trong hệ thống!` });
    }

    if (fteInfo.status && fteInfo.status.toLowerCase() !== 'active') {
      return res.status(403).json({ success: false, message: `Tài khoản ${fteInfo.opsId} hiện không còn trạng thái Active (${fteInfo.status})!` });
    }

    // Lần đầu đăng nhập bắt buộc nhập mật khẩu trùng Mã Ops (không phân biệt hoa/thường)
    if (cleanPass.toLowerCase() !== fteInfo.opsIdLower) {
      return res.status(401).json({ success: false, message: 'Lần đầu đăng nhập: Vui lòng nhập Mật khẩu trùng với Mã Ops của bạn!' });
    }

    const assignedRole = fteInfo.isKv2 ? 'FTE' : 'FTE_OTHER_KV';
    const defaultKv2Perms = {
      tuyenRider: { view: true, edit: true },
      lichOff: { view: true, edit: true },
      performance: { view: true, edit: false },
      hangHoa: { view: true, edit: true },
      diemDanh: { view: true, edit: true },
      thongTinRider: { view: true, edit: false },
      doiDes: { view: true, edit: true }
    };
    const finalPerms = assignedRole === 'FTE_OTHER_KV' ? fteOtherCommonPerms : defaultKv2Perms;

    // Tự động cấp tài khoản mới lên Sheet1 (trạng thái Đã duyệt, pass mặc định = Mã Ops, dùng RAW tránh đổi định dạng)
    const nowStr = new Date().toLocaleDateString('vi-VN');
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: "'Sheet1'!A:G",
      valueInputOption: 'RAW',
      requestBody: {
        values: [[
          String(fteInfo.opsId),
          String(fteInfo.opsId),
          String(fteInfo.fullName),
          assignedRole,
          'Đã duyệt',
          nowStr,
          assignedRole === 'FTE_OTHER_KV' ? '' : JSON.stringify(defaultKv2Perms)
        ]]
      }
    });

    const newFteUserObj = {
      role: assignedRole,
      username: fteInfo.opsId,
      id: fteInfo.opsId,
      name: fteInfo.fullName,
      coverage: fteInfo.coverage,
      rememberMe,
      permissions: finalPerms
    };
    setAuthSessionCookie(res, req, newFteUserObj, { rememberMe });

    return res.json({
      success: true,
      requirePasswordChange: true,
      rememberMe,
      user: newFteUserObj
    });
  } catch (err) {
    console.error("Lỗi đăng nhập:", err.message);
    res.status(500).json({ success: false, message: 'Lỗi xác thực: ' + err.message });
  }
});

// 9.8 API CẬP NHẬT SỐ ĐIỆN THOẠI RIDER LÊN CỘT D (ACCOUNT_RIDER — DÙNG RAW ĐỂ GIỮ NGUYÊN SỐ 0 ĐẦU)
app.post('/api/auth/update-phone', requireAuth, async (req, res) => {
  try {
    const { riderId, phone } = req.body;
    const targetRiderId = req.authAccess.role === 'RIDER' ? req.authAccess.id : String(riderId || '').trim();
    if (!targetRiderId) return res.status(400).json({ success: false, message: 'Thiếu mã Rider!' });
    const cleanPhone = chuanHoaSdtVN(phone);
    if (isDemoRiderId(targetRiderId)) {
      demoRiderSandbox.phone = cleanPhone;
      demoRiderSandbox.savedPhone = cleanPhone;
      recordDemoSandboxEvent({
        category: 'HO_SO',
        title: 'Cập nhật Số điện thoại',
        summary: `SĐT sau chuẩn hóa giữ số 0 đầu: ${cleanPhone || '(trống)'} (gốc nhập: ${String(phone || '').trim()})`,
        payload: { rawPhone: String(phone || '').trim(), cleanPhone }
      });
      return res.json({ success: true, phone: cleanPhone, message: '[CHẾ ĐỘ TEST DEMO] Đã lưu SĐT thử nghiệm — Super Admin có thể kiểm tra trong Hộp Kiểm Thử (không ghi lên Google Sheets thật)!' });
    }
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'ACCOUNT_RIDER'!A2:D"
    });
    const rows = response.data.values || [];
    const index = rows.findIndex(r => (r[0] || '').toString().trim().toLowerCase() === targetRiderId.toLowerCase());

    if (index !== -1) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'ACCOUNT_RIDER'!D${index + 2}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[cleanPhone]] }
      });
      cachedRiderExtraMap = null;
      cachedRiderDataResponse = null;
      cachedRiderDetailPack = null;
      res.json({ success: true, phone: cleanPhone, message: 'Đã lưu số điện thoại thành công!' });
    } else {
      res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản!' });
    }
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// 9.9 API CẬP NHẬT HỒ SƠ RIDER (SĐT, QUẬN Ở, BIỂN SỐ XE — DÙNG RAW GIỮ NGUYÊN SỐ 0 ĐẦU SĐT)
app.post('/api/auth/update-profile', requireAuth, async (req, res) => {
  try {
    const { riderId, phone, quanO, bienSoXe } = req.body;
    const targetRiderId = req.authAccess.role === 'RIDER' ? req.authAccess.id : String(riderId || '').trim();
    if (!targetRiderId) return res.status(400).json({ success: false, message: 'Thiếu mã Rider!' });
    const cleanPhone = chuanHoaSdtVN(phone);
    if (isDemoRiderId(targetRiderId)) {
      demoRiderSandbox.phone = cleanPhone;
      demoRiderSandbox.quanO = String(quanO || '').trim();
      demoRiderSandbox.bienSoXe = String(bienSoXe || '').trim().toUpperCase();
      demoRiderSandbox.savedPhone = demoRiderSandbox.phone;
      demoRiderSandbox.savedQuanO = demoRiderSandbox.quanO;
      demoRiderSandbox.savedBienSoXe = demoRiderSandbox.bienSoXe;
      recordDemoSandboxEvent({
        category: 'HO_SO',
        title: 'Cập nhật Hồ sơ cá nhân (SĐT • Quận ở • BSX)',
        summary: `SĐT: ${demoRiderSandbox.phone || '—'} • Quận ở: ${demoRiderSandbox.quanO || '—'} • Biển số: ${demoRiderSandbox.bienSoXe || '—'}`,
        payload: { rawPhone: String(phone || '').trim(), phone: demoRiderSandbox.phone, quanO: demoRiderSandbox.quanO, bienSoXe: demoRiderSandbox.bienSoXe }
      });
      return res.json({ success: true, phone: cleanPhone, message: '[CHẾ ĐỘ TEST DEMO] Đã lưu hồ sơ thử nghiệm — Super Admin đã thấy kết quả trong Hộp Kiểm Thử (không ghi lên Google Sheets thật)!' });
    }
    const cleanQuanO = String(quanO || '').trim();
    const cleanBsx = String(bienSoXe || '').trim().toUpperCase();
    await withWriteLock('ACCOUNT_SHEET', async () => {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'ACCOUNT_RIDER'!A2:F"
      });
      const rows = response.data.values || [];
      const index = rows.findIndex(r => (r[0] || '').toString().trim().toLowerCase() === targetRiderId.toLowerCase());

      if (index !== -1) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'ACCOUNT_RIDER'!D${index + 2}:F${index + 2}`,
          valueInputOption: 'RAW',
          requestBody: { values: [[cleanPhone, cleanQuanO, cleanBsx]] }
        });
      } else {
        const fallbackName = String(req.authAccess?.name || targetRiderId).trim();
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: "'ACCOUNT_RIDER'!A:F",
          valueInputOption: 'RAW',
          requestBody: { values: [[targetRiderId, targetRiderId, fallbackName, cleanPhone, cleanQuanO, cleanBsx]] }
        });
      }
      cachedRiderExtraMap = null;
      cachedRiderDataResponse = null;
      cachedRiderDetailPack = null;
    });
    return res.json({ success: true, phone: cleanPhone, quanO: cleanQuanO, bienSoXe: cleanBsx, message: 'Đã lưu SĐT, Quận ở & Biển số xe thành công!' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 9.5 API: ĐỔI MẬT KHẨU (HỖ TRỢ BCRYPT + MÃ HÓA MẬT KHẨU MỚI AN TOÀN)
app.post('/api/auth/change-password', async (req, res) => {
  try {
    const { username, oldPassword, newPassword, role } = req.body;
    if (!username || !oldPassword || !newPassword || !role) {
      return res.status(400).json({ success: false, message: 'Thiếu thông tin đổi mật khẩu!' });
    }
    const cleanNewPass = newPassword.toString().trim();
    if (cleanNewPass.length < 4) {
      return res.status(400).json({ success: false, message: 'Mật khẩu mới cần tối thiểu 4 ký tự!' });
    }

    const cleanUser = username.toString().trim().toLowerCase();
    if (isDemoRiderId(cleanUser)) {
      recordDemoSandboxEvent({
        category: 'MAT_KHAU',
        title: 'Test Đổi mật khẩu',
        summary: `MK mới nhập: "${cleanNewPass}" (${cleanNewPass.length} ký tự${cleanNewPass.startsWith('0') ? ' • Đã giữ nguyên số 0 đầu!' : ''}) — Acc Demo vẫn giữ MK cố định test1234`,
        payload: { newPasswordLength: cleanNewPass.length, startsWithZero: cleanNewPass.startsWith('0'), previewMasked: cleanNewPass }
      });
      return res.json({ success: true, message: '[CHẾ ĐỘ TEST DEMO] Đã ghi nhận test đổi MK cho Super Admin! Tài khoản giả vẫn giữ nguyên MK cố định (test1234) để test bất cứ lúc nào.' });
    }
    // Nếu đang đăng nhập (không phải Super Admin) thì chỉ được đổi mật khẩu của chính mình
    if (req.authUser && req.authUser.role !== 'SUPER_ADMIN') {
      const ownKey = String(req.authUser.username || req.authUser.id || '').trim().toLowerCase();
      if (ownKey && ownKey !== cleanUser) {
        return res.status(403).json({ success: false, message: 'Bạn chỉ có thể đổi mật khẩu cho tài khoản của chính mình!' });
      }
    }

    const sheetTab = role === 'RIDER' ? 'ACCOUNT_RIDER' : 'Sheet1';
    const range = role === 'RIDER' ? `'ACCOUNT_RIDER'!A2:C` : `'Sheet1'!A2:G`;

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: range
    });

    const rows = response.data.values || [];
    const index = rows.findIndex(r => (r[0] || '').toString().trim().toLowerCase() === cleanUser);
    if (index === -1) return res.status(404).json({ success: false, message: 'Tài khoản không tồn tại trên hệ thống!' });

    const currentPass = (rows[index][1] || '').toString().trim();
    const isDefaultPass = !isBcryptHash(currentPass) && currentPass.toLowerCase() === cleanUser;
    const isOldPassOk = await verifyPasswordAndMigrate({
      inputPass: oldPassword,
      storedPass: currentPass,
      isDefaultPass,
      sheetTab: null,
      rowNumber: -1
    });

    if (!isOldPassOk) {
      return res.status(401).json({ success: false, message: 'Mật khẩu cũ không chính xác!' });
    }

    const hashedNewPass = await bcrypt.hash(cleanNewPass, 10);
    const rowNumber = index + 2;
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${sheetTab}'!B${rowNumber}`,
      valueInputOption: 'RAW',
      requestBody: { values: [[hashedNewPass]] }
    });

    // Gia hạn lại JWT cookie & cập nhật vân tay mật khẩu mới trong Remember Vault nếu tài khoản đang chọn Lưu đăng nhập
    if (req.authUser) {
      const keepRemember = req.body?.rememberMe !== undefined ? Boolean(req.body.rememberMe) : (req.authUser.rememberMe !== false);
      setAuthSessionCookie(res, req, req.authUser, { rememberMe: keepRemember });
      if (keepRemember) {
        saveAccountToRememberVault(res, req, {
          role: req.authUser.role,
          id: req.authUser.id,
          username: req.authUser.username || req.authUser.id,
          name: req.authUser.name,
          passFingerprint: makePassFingerprint(hashedNewPass)
        });
      }
    }

    res.json({ success: true, message: 'Đổi mật khẩu thành công!' });
  } catch (err) {
    console.error("Lỗi đổi mật khẩu:", err);
    res.status(500).json({ success: false, message: 'Lỗi server: ' + err.message });
  }
});

// 10. API: Đăng ký FTE (Mã hóa mật khẩu bằng bcrypt trước khi ghi lên Sheet)
app.post('/api/auth/register-fte', async (req, res) => {
  try {
    const { username, password, fullName } = req.body;
    if (!username || !password || !fullName) {
      return res.status(400).json({ success: false, message: 'Vui lòng điền đầy đủ thông tin!' });
    }
    if (/^\d{4,12}$/.test(String(username).trim())) {
      return res.status(400).json({
        success: false,
        wrongTabRider: true,
        message: 'Mã ID số là tài khoản RIDER (không cần đăng ký FTE)! Vui lòng quay lại và chọn mục [RIDER] để đăng nhập bằng Mã ID của bạn.'
      });
    }
    if (String(password).trim().length < 4) {
      return res.status(400).json({ success: false, message: 'Mật khẩu cần tối thiểu 4 ký tự!' });
    }

    const resUsers = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: "'Sheet1'!A2:A"
    });
    const existingUsers = (resUsers.data.values || []).map(r => (r[0] || '').toString().trim().toLowerCase());

    if (existingUsers.includes(username.trim().toLowerCase())) {
      return res.status(400).json({ success: false, message: 'Tên đăng nhập này đã tồn tại!' });
    }

    const cleanOpsLower = username.trim().toLowerCase();
    const fteList = await layDanhSachDataFte(true);
    const fteInfo = fteList.find(f => f.opsIdLower === cleanOpsLower);
    if (!fteInfo) {
      return res.status(400).json({
        success: false,
        message: `❌ Không tìm thấy Mã Ops [${username.trim()}] trong sheet data FTE! FTE mới chỉ cần nhập đúng Mã Ops có trong danh sách data FTE để vào thẳng không cần duyệt.`
      });
    }
    if (fteInfo.status && fteInfo.status.toLowerCase() !== 'active') {
      return res.status(403).json({
        success: false,
        message: `Tài khoản ${fteInfo.opsId} hiện không còn trạng thái Active (${fteInfo.status})!`
      });
    }

    const assignedRole = fteInfo.isKv2 ? 'FTE' : 'FTE_OTHER_KV';
    const defaultKv2Perms = {
      tuyenRider: { view: true, edit: true },
      lichOff: { view: true, edit: true },
      performance: { view: true, edit: false },
      hangHoa: { view: true, edit: true },
      diemDanh: { view: true, edit: true },
      thongTinRider: { view: true, edit: false },
      doiDes: { view: true, edit: true }
    };
    let fteOtherCommonPerms = {
      tuyenRider: { view: true, edit: false },
      lichOff: { view: false, edit: false },
      performance: { view: false, edit: false },
      hangHoa: { view: true, edit: false },
      diemDanh: { view: false, edit: false },
      thongTinRider: { view: true, edit: false },
      doiDes: { view: true, edit: false }
    };
    try {
      const resDef = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'Sheet1'!A2:G" });
      const defRow = (resDef.data.values || []).find(r => (r[3] || '').trim() === 'FTE_OTHER_DEFAULT');
      if (defRow && defRow[6]) fteOtherCommonPerms = JSON.parse(defRow[6]);
    } catch (e) {}

    const finalPerms = assignedRole === 'FTE_OTHER_KV' ? fteOtherCommonPerms : defaultKv2Perms;
    const hashedPass = await bcrypt.hash(password.trim(), 10);
    const now = new Date().toLocaleDateString('vi-VN');
    const finalName = fteInfo.fullName || fullName.trim();
    const newRow = [
      String(fteInfo.opsId),
      hashedPass,
      String(finalName),
      assignedRole,
      'Đã duyệt',
      now,
      assignedRole === 'FTE_OTHER_KV' ? '' : JSON.stringify(defaultKv2Perms)
    ];

    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: "'Sheet1'!A:G",
      valueInputOption: 'RAW',
      requestBody: { values: [newRow] }
    });

    const newFteUserObj = {
      role: assignedRole,
      username: fteInfo.opsId,
      id: fteInfo.opsId,
      name: finalName,
      coverage: fteInfo.coverage,
      rememberMe: true,
      permissions: finalPerms
    };
    setAuthSessionCookie(res, req, newFteUserObj, { rememberMe: true });

    res.json({
      success: true,
      autoApproved: true,
      user: newFteUserObj,
      message: `✅ Xác thực đúng Mã Ops [${fteInfo.opsId}] — Đã kích hoạt & đăng nhập tự động (không cần chờ duyệt)!`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Lỗi đăng ký: ' + err.message });
  }
});

// 11. API: Super Admin xem danh sách tài khoản & phân quyền (CHỈ SUPER_ADMIN)
app.get('/api/admin/users-permissions', requireSuperAdmin, async (req, res) => {
  try {
    const resUsers = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: "'Sheet1'!A2:G"
    });
    const rows = resUsers.data.values || [];
    let fteDataList = [];
    try { fteDataList = await layDanhSachDataFte(); } catch (e) {}


    // 1. Dòng cấu hình chung cho toàn bộ Rider
    let riderRow = rows.find(r => (r[3] || '').trim() === 'RIDER_DEFAULT');
    let riderPerms = null;
    let riderRowIndex = -1;
    if (riderRow) {
      riderRowIndex = rows.indexOf(riderRow) + 2;
      try { riderPerms = riderRow[6] ? JSON.parse(riderRow[6]) : null; } catch (e) {}
    }
    if (!riderPerms) {
      riderPerms = {
        tuyenRider: { view: false, edit: false },
        lichOff: { view: false, edit: false },
        performance: { view: false, edit: false },
        hangHoa: { view: true, edit: false },
        diemDanh: { view: false, edit: false },
        thongTinRider: { view: true, edit: false },
        doiDes: { view: false, edit: false }
      };
    }

    // 2. Dòng cấu hình chung cho toàn bộ FTE khác KV2 (cột L khác KV 2)
    let fteOtherRow = rows.find(r => (r[3] || '').trim() === 'FTE_OTHER_DEFAULT');
    let fteOtherPerms = null;
    let fteOtherRowIndex = -1;
    if (fteOtherRow) {
      fteOtherRowIndex = rows.indexOf(fteOtherRow) + 2;
      try { fteOtherPerms = fteOtherRow[6] ? JSON.parse(fteOtherRow[6]) : null; } catch (e) {}
    }
    if (!fteOtherPerms) {
      fteOtherPerms = {
        tuyenRider: { view: true, edit: false },
        lichOff: { view: false, edit: false },
        performance: { view: false, edit: false },
        hangHoa: { view: true, edit: false },
        diemDanh: { view: false, edit: false },
        thongTinRider: { view: true, edit: false },
        doiDes: { view: true, edit: false }
      };
    }

    const users = [
      {
        rowIndex: riderRowIndex,
        username: 'ALL_RIDERS',
        fullName: '🛵 TOÀN BỘ RIDER KV2 (Cấu hình chung)',
        role: 'RIDER_DEFAULT',
        status: 'Áp dụng chung',
        createdAt: '--/--',
        permissions: riderPerms
      },
      {
        rowIndex: fteOtherRowIndex,
        username: 'ALL_FTE_OTHER_KV',
        fullName: '🌐 TOÀN BỘ FTE KHÁC KV2 (Cấu hình chung)',
        role: 'FTE_OTHER_DEFAULT',
        status: 'Áp dụng chung',
        createdAt: '--/--',
        permissions: fteOtherPerms
      }
    ];

    rows.forEach((r, idx) => {
      const roleVal = (r[3] || '').trim();
      if (roleVal === 'RIDER_DEFAULT' || roleVal === 'FTE_OTHER_DEFAULT') return;
      if (!(r[0] || '').toString().trim()) return;

      let perms = null;
      if (roleVal === 'FTE_OTHER_KV') {
        perms = fteOtherPerms;
      } else {
        try { perms = r[6] ? JSON.parse(r[6]) : null; } catch (e) {}
        if (!perms) {
          const isFTE = roleVal === 'FTE';
          perms = {
            tuyenRider: { view: true, edit: isFTE },
            lichOff: { view: true, edit: isFTE },
            performance: { view: true, edit: false },
            hangHoa: { view: true, edit: isFTE },
            diemDanh: { view: true, edit: isFTE },
            thongTinRider: { view: true, edit: false },
            doiDes: { view: true, edit: isFTE }
          };
        }
      }

            const matchedFte = timFteTrongDataFte(fteDataList, r[0], r[2]);
      const coverageLabel = matchedFte ? matchedFte.coverage : (roleVal === 'FTE' ? 'KV 2' : '');

      users.push({
        rowIndex: idx + 2,
        username: r[0] || '',
        fullName: r[2] || '',
        role: roleVal || 'FTE',
        status: r[4] || 'Chờ duyệt',
        createdAt: r[5] || '',
        coverage: coverageLabel,
        permissions: perms
      });
});


    res.json(users);
  } catch (error) {
    console.error("Lỗi đọc danh sách phân quyền:", error.message);
    res.status(500).json([]);
  }
});

// 11.5 API CHỈ SUPER ADMIN: TỔNG QUAN TOÀN BỘ TÀI KHOẢN RIDER & FTE ĐỂ CẤP LẠI MẬT KHẨU
app.get('/api/admin/accounts-overview', requireSuperAdmin, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const [riderPack, resRiderAcc, resFteAcc] = await Promise.all([
      fetchRiderDataCached(req.query.force === '1'),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'ACCOUNT_RIDER'!A2:F"
      }),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'Sheet1'!A2:G"
      })
    ]);

    const rosterRiders = riderPack?.data?.riders || [];
    const accRows = resRiderAcc.data.values || [];
    const fteRows = resFteAcc.data.values || [];

    const accById = new Map();
    accRows.forEach((r, idx) => {
      const id = String(r[0] || '').trim();
      if (!id) return;
      accById.set(id.toLowerCase(), {
        rowIndex: idx + 2,
        id,
        storedPass: String(r[1] || '').trim(),
        name: String(r[2] || '').trim(),
        phone: chuanHoaSdtVN(r[3] || ''),
        quanO: String(r[4] || '').trim(),
        bienSoXe: String(r[5] || '').trim()
      });
    });

    const classifyPass = (storedPass, defaultKey) => {
      const p = String(storedPass || '').trim();
      if (!p) return 'CHUA_KICH_HOAT';
      if (isBcryptHash(p)) return 'DA_DOI_BCRYPT';
      if (p.toLowerCase() === String(defaultKey || '').trim().toLowerCase()) return 'MAC_DINH';
      return 'DA_DOI_CU';
    };

    const seenIds = new Set();
    const riders = [];

    rosterRiders.forEach(rd => {
      const id = String(rd.id || '').trim();
      if (!id) return;
      const key = id.toLowerCase();
      seenIds.add(key);
      const acc = accById.get(key) || null;
      riders.push({
        id,
        name: String(rd.name || acc?.name || id).normalize('NFC').trim(),
        ca: String(rd.ca || '').trim(),
        quanDeli: String(rd.quanDeli || '').trim(),
        phuongDeli: String(rd.phuongDeli || '').trim(),
        phone: acc ? acc.phone : chuanHoaSdtVN(rd.phone || ''),
        quanO: acc ? acc.quanO : String(rd.quanO || '').trim(),
        bienSoXe: acc ? acc.bienSoXe : String(rd.bienSoXe || '').trim(),
        rowIndex: acc ? acc.rowIndex : -1,
        passwordStatus: acc ? classifyPass(acc.storedPass, id) : 'CHUA_KICH_HOAT',
        inRoster: true
      });
    });

    // Bổ sung các tài khoản có trong ACCOUNT_RIDER nhưng đã rời danh sách TỔNG QUAN RD (nếu có)
    accById.forEach((acc, key) => {
      if (seenIds.has(key)) return;
      riders.push({
        id: acc.id,
        name: String(acc.name || acc.id).normalize('NFC').trim(),
        ca: '—',
        quanDeli: 'Ngoài roster',
        phuongDeli: '—',
        phone: acc.phone,
        quanO: acc.quanO,
        bienSoXe: acc.bienSoXe,
        rowIndex: acc.rowIndex,
        passwordStatus: classifyPass(acc.storedPass, acc.id),
        inRoster: false
      });
    });

    const ftes = [];
    fteRows.forEach((r, idx) => {
      const u = String(r[0] || '').trim();
      const roleVal = String(r[3] || '').trim().toUpperCase();
      if (!u || roleVal === 'RIDER_DEFAULT' || roleVal === 'FTE_OTHER_DEFAULT') return;
      ftes.push({
        rowIndex: idx + 2,
        username: u,
        fullName: String(r[2] || u).normalize('NFC').trim(),
        role: roleVal || 'FTE',
        status: String(r[4] || 'Chờ duyệt').trim(),
        createdAt: String(r[5] || '').trim(),
        passwordStatus: classifyPass(r[1] || '', u)
      });
    });

    const stats = {
      totalRiders: riders.length,
      changedPass: riders.filter(r => r.passwordStatus === 'DA_DOI_BCRYPT' || r.passwordStatus === 'DA_DOI_CU').length,
      defaultOrInactive: riders.filter(r => r.passwordStatus === 'MAC_DINH' || r.passwordStatus === 'CHUA_KICH_HOAT').length,
      missingPhone: riders.filter(r => !r.phone || r.phone.length < 9).length,
      totalFtes: ftes.length
    };

    return res.json({
      success: true,
      adminName: req.authAccess.name || req.authAccess.username,
      stats,
      riders,
      ftes
    });
  } catch (err) {
    console.error('Lỗi tải tổng quan tài khoản Super Admin:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi tải danh sách tài khoản: ' + err.message });
  }
});

// 11.6 API CHỈ SUPER ADMIN: CẤP LẠI / RESET MẬT KHẨU CHO RIDER (RAW — KHÔNG MẤT SỐ 0 ĐẦU)
app.post('/api/admin/reset-rider-password', requireSuperAdmin, async (req, res) => {
  try {
    const out = await withWriteLock('ACCOUNT_SHEET', async () => {
      const { riderId, mode, newPassword } = req.body;
      const cleanId = String(riderId || '').trim();
      if (!cleanId) return { status: 400, body: { success: false, message: 'Thiếu mã Rider!' } };

      const resetMode = mode === 'POOL_6_DIGITS' ? 'POOL_6_DIGITS' : (mode === 'CUSTOM' ? 'CUSTOM' : 'DEFAULT_ID');
      let plainPassToTellRider = cleanId;
      let storedValue = cleanId;
      let remainingPoolCodes = null;

      const [resAcc, riderPack] = await Promise.all([
        sheets.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: "'ACCOUNT_RIDER'!A2:F"
        }),
        fetchRiderDataCached(false).catch(() => null)
      ]);

      const accRows = resAcc.data.values || [];
      const foundIdx = accRows.findIndex(r => String(r[0] || '').trim().toLowerCase() === cleanId.toLowerCase());
      const rosterRd = (riderPack?.data?.riders || []).find(r => String(r.id || '').trim().toLowerCase() === cleanId.toLowerCase());
      const riderName = String((foundIdx !== -1 ? accRows[foundIdx][2] : '') || rosterRd?.name || cleanId).normalize('NFC').trim();
      const adminActorName = req.authAccess?.name || req.authAccess?.username || 'Super Admin';

      if (resetMode === 'POOL_6_DIGITS') {
        const drawn = await rutMotMa6SoTuKho({
          riderId: cleanId,
          riderName,
          actorName: adminActorName,
          methodLabel: 'Admin cấp từ Kho 6 số'
        });
        plainPassToTellRider = drawn.code;
        remainingPoolCodes = drawn.remainingAvailable;
        storedValue = await bcrypt.hash(plainPassToTellRider, 10);
      } else if (resetMode === 'CUSTOM') {
        const cleanPass = String(newPassword || '').trim();
        if (cleanPass.length < 4) {
          return { status: 400, body: { success: false, message: 'Mật khẩu mới cần tối thiểu 4 ký tự!' } };
        }
        plainPassToTellRider = cleanPass;
        // Nếu Admin nhập mật khẩu trùng đúng Mã ID -> coi như reset mặc định để ép đổi MK lần sau; ngược lại mã hóa bcrypt
        storedValue = cleanPass.toLowerCase() === cleanId.toLowerCase()
          ? cleanId
          : await bcrypt.hash(cleanPass, 10);
      }

      if (foundIdx !== -1) {
        const rowNum = foundIdx + 2;
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'ACCOUNT_RIDER'!B${rowNum}`,
          valueInputOption: 'RAW',
          requestBody: { values: [[storedValue]] }
        });
      } else {
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: "'ACCOUNT_RIDER'!A:C",
          valueInputOption: 'RAW',
          requestBody: { values: [[cleanId, storedValue, riderName]] }
        });
      }

      cachedRiderExtraMap = null;
      cachedRiderDataResponse = null;
      cachedRiderDetailPack = null;

      // Nếu Rider này đang có yêu cầu Quên MK ở trạng thái "Chờ xử lý", tự động đánh dấu đã xử lý ngầm
      const resolveLabel = resetMode === 'POOL_6_DIGITS'
        ? 'Đã cấp mã 6 số từ Kho'
        : (storedValue === cleanId ? 'Đã cấp lại (Reset = ID)' : 'Đã cấp MK mới');
      autoResolvePendingForgotPassForRider(cleanId, resolveLabel, adminActorName).catch(() => {});

      const isDefaultReset = storedValue === cleanId;
      const origin = `${req.protocol}://${req.get('host')}`;
      const zaloMessage = isDefaultReset
        ? `Chào ${riderName} (ID: ${cleanId}), Admin KV2 đã đặt lại mật khẩu App Điều Phối KV2 về mặc định trùng Mã ID: ${cleanId}. Bạn vào ${origin} → chọn mục RIDER, nhập ID & MK đều là ${cleanId}, sau đó hệ thống sẽ yêu cầu bạn đặt lại mật khẩu mới nhé!`
        : `Chào ${riderName} (ID: ${cleanId}), Admin KV2 đã cấp lại mật khẩu mới (mã 6 số riêng duy nhất) App Điều Phối KV2 của bạn là: ${plainPassToTellRider}. Bạn vào ${origin} → chọn mục RIDER để đăng nhập (giữ nguyên số 0 đầu nếu có) nhé!`;

      return {
        status: 200,
        body: {
          success: true,
          riderId: cleanId,
          riderName,
          mode: resetMode,
          issuedPassword: plainPassToTellRider,
          remainingPoolCodes,
          requireChangeOnLogin: isDefaultReset,
          zaloMessage,
          message: resetMode === 'POOL_6_DIGITS'
            ? `🎟️ Đã rút mã 6 số duy nhất [${plainPassToTellRider}] từ Kho & cấp cho ${riderName} (${cleanId})! (Kho còn ${remainingPoolCodes} mã)`
            : (isDefaultReset
              ? `Đã reset mật khẩu của ${riderName} (${cleanId}) về mặc định = Mã ID (${cleanId})!`
              : `Đã cấp mật khẩu mới [${plainPassToTellRider}] cho ${riderName} (${cleanId}) thành công!`)
        }
      };
    });
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('Lỗi Super Admin cấp lại MK Rider:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi cập nhật mật khẩu: ' + err.message });
  }
});

// 11.7 API CHỈ SUPER ADMIN: CẤP LẠI / RESET MẬT KHẨU CHO TÀI KHOẢN FTE
app.post('/api/admin/reset-fte-password', requireSuperAdmin, async (req, res) => {
  try {
    const out = await withWriteLock('ACCOUNT_SHEET', async () => {
      const { username, mode, newPassword } = req.body;
      const cleanUser = String(username || '').trim();
      if (!cleanUser) return { status: 400, body: { success: false, message: 'Thiếu tên đăng nhập FTE!' } };

      const resUsers = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'Sheet1'!A2:G"
      });
      const rows = resUsers.data.values || [];
      const foundIdx = rows.findIndex(r => String(r[0] || '').trim().toLowerCase() === cleanUser.toLowerCase());
      if (foundIdx === -1) {
        return { status: 404, body: { success: false, message: `Không tìm thấy tài khoản [${cleanUser}]!` } };
      }

      const targetRole = String(rows[foundIdx][3] || '').trim().toUpperCase();
      const targetName = String(rows[foundIdx][2] || cleanUser).normalize('NFC').trim();
      if (targetRole === 'SUPER_ADMIN' && cleanUser.toLowerCase() !== String(req.authAccess.username || '').toLowerCase()) {
        return { status: 403, body: { success: false, message: 'Không thể reset mật khẩu của tài khoản SUPER_ADMIN khác!' } };
      }

      const resetMode = mode === 'CUSTOM' ? 'CUSTOM' : 'DEFAULT_USER';
      let plainPassToTell = cleanUser;
      let storedValue = cleanUser;
      if (resetMode === 'CUSTOM') {
        const cleanPass = String(newPassword || '').trim();
        if (cleanPass.length < 4) {
          return { status: 400, body: { success: false, message: 'Mật khẩu mới cần tối thiểu 4 ký tự!' } };
        }
        plainPassToTell = cleanPass;
        storedValue = cleanPass.toLowerCase() === cleanUser.toLowerCase()
          ? cleanUser
          : await bcrypt.hash(cleanPass, 10);
      }

      const rowNum = foundIdx + 2;
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'Sheet1'!B${rowNum}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[storedValue]] }
      });

      const isDefaultReset = storedValue === cleanUser;
      const origin = `${req.protocol}://${req.get('host')}`;
      const zaloMessage = isDefaultReset
        ? `Chào ${targetName}, Admin KV2 đã đặt lại mật khẩu tài khoản FTE [${cleanUser}] về mặc định trùng tên đăng nhập (${cleanUser}). Bạn đăng nhập tại ${origin} (mục FTE / Admin) để đổi mật khẩu mới nhé!`
        : `Chào ${targetName}, Admin KV2 đã cấp lại mật khẩu mới cho tài khoản FTE [${cleanUser}] là: ${plainPassToTell}. Đăng nhập tại ${origin} (mục FTE / Admin).`;

      return {
        status: 200,
        body: {
          success: true,
          username: cleanUser,
          fullName: targetName,
          issuedPassword: plainPassToTell,
          zaloMessage,
          message: `Đã cấp lại mật khẩu cho FTE ${targetName} (${cleanUser}) thành công!`
        }
      };
    });
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('Lỗi Super Admin cấp lại MK FTE:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi cập nhật mật khẩu FTE: ' + err.message });
  }
});

// 11.8 API CHỈ SUPER ADMIN: SỬA NHANH SĐT / QUẬN Ở / BIỂN SỐ XE CHO RIDER (RAW GIỮ SỐ 0 ĐẦU)
app.post('/api/admin/update-rider-info', requireSuperAdmin, async (req, res) => {
  try {
    const out = await withWriteLock('ACCOUNT_SHEET', async () => {
      const { riderId, phone, quanO, bienSoXe } = req.body;
      const cleanId = String(riderId || '').trim();
      if (!cleanId) return { status: 400, body: { success: false, message: 'Thiếu mã Rider!' } };
      const cleanPhone = chuanHoaSdtVN(phone || '');
      const cleanQuan = String(quanO || '').trim();
      const cleanBsx = String(bienSoXe || '').trim().toUpperCase();

      const [resAcc, riderPack] = await Promise.all([
        sheets.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: "'ACCOUNT_RIDER'!A2:F"
        }),
        fetchRiderDataCached(false).catch(() => null)
      ]);
      const accRows = resAcc.data.values || [];
      const foundIdx = accRows.findIndex(r => String(r[0] || '').trim().toLowerCase() === cleanId.toLowerCase());
      const rosterRd = (riderPack?.data?.riders || []).find(r => String(r.id || '').trim().toLowerCase() === cleanId.toLowerCase());
      const riderName = String((foundIdx !== -1 ? accRows[foundIdx][2] : '') || rosterRd?.name || cleanId).normalize('NFC').trim();

      if (foundIdx !== -1) {
        const rowNum = foundIdx + 2;
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'ACCOUNT_RIDER'!D${rowNum}:F${rowNum}`,
          valueInputOption: 'RAW',
          requestBody: { values: [[cleanPhone, cleanQuan, cleanBsx]] }
        });
      } else {
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: "'ACCOUNT_RIDER'!A:F",
          valueInputOption: 'RAW',
          requestBody: { values: [[cleanId, cleanId, riderName, cleanPhone, cleanQuan, cleanBsx]] }
        });
      }

      cachedRiderExtraMap = null;
      cachedRiderDataResponse = null;
      cachedRiderDetailPack = null;

      return {
        status: 200,
        body: { success: true, phone: cleanPhone, message: `Đã cập nhật hồ sơ cho ${riderName} (${cleanId})!` }
      };
    });
    return res.status(out.status).json(out.body);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi cập nhật hồ sơ Rider: ' + err.message });
  }
});

// 12. API: Super Admin lưu phân quyền từng menu (CHỈ SUPER_ADMIN + Mutex chống lệch dòng theo username)
app.post('/api/admin/save-user-permissions', requireSuperAdmin, async (req, res) => {
  try {
    const result = await withWriteLock('ACCOUNT_SHEET', async () => {
    const { rowIndex, username, permissions, role, status } = req.body;

    if (role === 'RIDER_DEFAULT' && (!rowIndex || rowIndex === -1)) {
      const now = new Date().toLocaleDateString('vi-VN');
      const newRow = ['ALL_RIDERS', 'N/A', 'Cấu hình chung Rider KV2', 'RIDER_DEFAULT', 'Áp dụng chung', now, JSON.stringify(permissions)];
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'Sheet1'!A:G",
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [newRow] }
      });
      return { status: 200, body: { success: true, message: 'Đã lưu cấu hình phân quyền cho TOÀN BỘ RIDER thành công!' } };
    }

    if (role === 'FTE_OTHER_DEFAULT' && (!rowIndex || rowIndex === -1)) {
      const now = new Date().toLocaleDateString('vi-VN');
      const newRow = ['ALL_FTE_OTHER_KV', 'N/A', 'Cấu hình chung FTE khác KV2', 'FTE_OTHER_DEFAULT', 'Áp dụng chung', now, JSON.stringify(permissions)];
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'Sheet1'!A:G",
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [newRow] }
      });
      return { status: 200, body: { success: true, message: 'Đã lưu cấu hình phân quyền chung cho FTE KHÁC KV2 thành công!' } };
    }

    // Nếu client gửi kèm username -> dò lại đúng số dòng hiện tại trên Sheet1 để tránh ghi nhầm người khi dòng thay đổi
    let resolvedRowIdx = parseInt(rowIndex, 10) || -1;
    if (username && role !== 'RIDER_DEFAULT' && role !== 'FTE_OTHER_DEFAULT') {
      const resSheet = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'Sheet1'!A2:D"
      });
      const rowsAcc = resSheet.data.values || [];
      const cleanTarget = String(username).trim().toLowerCase();
      const realIdx = rowsAcc.findIndex(r => String(r[0] || '').trim().toLowerCase() === cleanTarget);
      if (realIdx !== -1) resolvedRowIdx = realIdx + 2;
    }

    if (!resolvedRowIdx || resolvedRowIdx < 2) {
      return { status: 400, body: { success: false, message: 'Thiếu vị trí dòng cần cập nhật' } };
    }

    const updates = [];
    if (role) updates.push({ range: `'Sheet1'!D${resolvedRowIdx}`, values: [[role]] });
    if (status) updates.push({ range: `'Sheet1'!E${resolvedRowIdx}`, values: [[status]] });
    if (permissions && role !== 'FTE_OTHER_KV') {
      updates.push({ range: `'Sheet1'!G${resolvedRowIdx}`, values: [[JSON.stringify(permissions)]] });
    }

    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data: updates
      }
    });

    return { status: 200, body: { success: true, message: 'Cập nhật phân quyền thành công!' } };
    });
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error("Lỗi lưu phân quyền:", error.message);
    res.status(500).json({ success: false, message: error.message });
  }
});


// 13. API XIN OFF CỦA RIDER & DUYỆT OFF (HÀNG ĐỢI GHI LÔ CHỐNG 429 TỐI THỨ 5 + MUTEX CHỐNG DUYỆT TRÙNG)
const SPREADSHEET_XIN_OFF_ID = '1-dJZvM-GMHpeBK6OrsdCoVKPn-5jb5JMtSW1uEqmfJw';
const LOG_DUYET_PHEP_TAB_NAME = 'LOG_DUYET_PHEP';

// Chuẩn hóa tên FTE/Admin: CHỈ GIỮ TÊN, tuyệt đối không ghi kèm vai trò (SUPER_ADMIN:, FTE:, ADMIN:...)
function chuanHoaChuoiTenFte(raw) {
  let s = String(raw || '').normalize('NFC').trim();
  if (!s) return '';
  for (let i = 0; i < 3; i++) {
    const next = s
      .replace(/^(?:SUPER[\s_-]*ADMIN|FTE[\s_-]*OTHER[\s_-]*KV|ADMIN[\s_-]*KV2|DIEU[\s_-]*PHOI|ĐIỀU[\s_-]*PHỐI|MANAGER|ADMIN|STAFF|RIDER|FTE|OPS|QL)\s*[:\-–—|]\s*/i, '')
      .trim();
    if (next === s) break;
    s = next;
  }
  s = s.replace(/\s*\((?:SUPER[\s_-]*ADMIN|FTE[\s_-]*OTHER[\s_-]*KV|ADMIN|STAFF|FTE|OPS)\)\s*$/i, '').trim();
  return s;
}

function layTenFteTuSession(req, rawFallback = '') {
  const fromAuth = chuanHoaChuoiTenFte(req?.authAccess?.name || '');
  if (fromAuth && !/^(?:FTE\s*\/\s*ADMIN|ADMIN|FTE|STAFF)$/i.test(fromAuth)) return fromAuth;
  const fromFallback = chuanHoaChuoiTenFte(rawFallback || '');
  if (fromFallback && !/^(?:FTE\s*\/\s*ADMIN|ADMIN|FTE|STAFF)$/i.test(fromFallback)) return fromFallback;
  const fromUser = chuanHoaChuoiTenFte(req?.authAccess?.username || req?.authAccess?.id || '');
  return fromUser || 'Điều phối KV2';
}

let cachedXinOffRows = null;
let lastXinOffFetchTime = 0;
let xinOffFetchInFlight = null;
let xinOffMutationVersion = 0; // Đếm phiên bản mutation để chặn các request nền cũ ghi đè cache sau khi vừa duyệt đơn
const pendingXinOffQueueRows = []; // [{ requestId, row }] các đơn mới gửi đang đợi đẩy lô lên Sheet

let daDamBaoCotXinOff = false;
let daDamBaoTabLogDuyetPhep = false;
let cachedLogDuyetPhepRows = null;
let lastLogDuyetPhepFetchTime = 0;

let cachedXinOffListPack = null;
let cachedXinOffAllPack = null;

function xoaCacheXinOff() {
  xinOffMutationVersion++;
  cachedXinOffRows = null;
  lastXinOffFetchTime = 0;
  xinOffFetchInFlight = null;
  cachedXinOffListPack = null;
  cachedXinOffAllPack = null;
  cachedFullLogApiPack = null;
  lastFullLogApiTime = 0;
}

function xoaCacheLogDuyetPhep() {
  cachedLogDuyetPhepRows = null;
  lastLogDuyetPhepFetchTime = 0;
}

// Đảm bảo Sheet1 trên DUYỆT OFF RIDER KV2 có đủ 14 cột (A:N) để lưu Người duyệt (L), Thời gian xử lý (M), Yêu cầu bổ sung (N)
async function damBaoSheetXinOffDuCot() {
  if (daDamBaoCotXinOff) return;
  try {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_XIN_OFF_ID,
      fields: 'sheets.properties(title,sheetId,gridProperties.columnCount)'
    });
    const sheet1 = (meta.data.sheets || []).find(s => s.properties.title === 'Sheet1') || (meta.data.sheets || [])[0];
    if (sheet1) {
      const colCount = sheet1.properties.gridProperties?.columnCount || 11;
      if (colCount < 14) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: SPREADSHEET_XIN_OFF_ID,
          requestBody: {
            requests: [{
              appendDimension: {
                sheetId: sheet1.properties.sheetId,
                dimension: 'COLUMNS',
                length: 14 - colCount
              }
            }]
          }
        });
      }
      const hdrRes = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_XIN_OFF_ID,
        range: "'Sheet1'!L1:N1"
      }).catch(() => null);
      const existingHdr = (hdrRes?.data?.values && hdrRes.data.values[0]) || [];
      if (!existingHdr[0] || !existingHdr[1] || !existingHdr[2]) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_XIN_OFF_ID,
          range: "'Sheet1'!L1:N1",
          valueInputOption: 'RAW',
          requestBody: {
            values: [[
              existingHdr[0] || 'Người Duyệt / Xử Lý',
              existingHdr[1] || 'Thời Gian Xử Lý',
              existingHdr[2] || 'Yêu Cầu Bổ Sung / Phản Hồi'
            ]]
          }
        });
      }
    }
    daDamBaoCotXinOff = true;
  } catch (err) {
    console.warn('Không thể tự động kiểm tra đủ cột Sheet1 XIN_OFF:', err.message);
  }
}

// Đảm bảo tab LOG_DUYET_PHEP tồn tại trên SPREADSHEET_XIN_OFF_ID để ghi nhật ký đầy đủ mọi thao tác duyệt/từ chối/bổ sung
async function damBaoTabLogDuyetPhep() {
  if (daDamBaoTabLogDuyetPhep) return;
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_XIN_OFF_ID,
    fields: 'sheets.properties.title'
  });
  const titles = (meta.data.sheets || []).map(s => s.properties.title);
  if (!titles.includes(LOG_DUYET_PHEP_TAB_NAME)) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_XIN_OFF_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: LOG_DUYET_PHEP_TAB_NAME } } }] }
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_XIN_OFF_ID,
      range: `'${LOG_DUYET_PHEP_TAB_NAME}'!A1:I1`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [['Thời Gian', 'Request ID', 'Mã RD', 'Họ Tên Rider', 'Ngày Nghỉ', 'Hành Động', 'Người Thực Hiện', 'Nội Dung / Ghi Chú', 'Loại Đơn']]
      }
    });
  }
  daDamBaoTabLogDuyetPhep = true;
}

async function ghiLogDuyetPhep(rowsToAppend) {
  if (!Array.isArray(rowsToAppend) || rowsToAppend.length === 0) return;
  try {
    await damBaoTabLogDuyetPhep();
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_XIN_OFF_ID,
      range: `'${LOG_DUYET_PHEP_TAB_NAME}'!A:I`,
      valueInputOption: 'RAW',
      requestBody: { values: rowsToAppend }
    });
    xoaCacheLogDuyetPhep();
  } catch (err) {
    console.warn('Lỗi ghi LOG_DUYET_PHEP:', err.message);
  }
}

const xinOffCreateQueue = createBatchAppendQueue({
  name: 'QUEUE_XIN_OFF',
  spreadsheetId: SPREADSHEET_XIN_OFF_ID,
  valueInputOption: 'RAW',
  flushIntervalMs: 2000,
  maxBatchSize: 25,
  onFlushed: (picked) => {
    const flushedIds = new Set(picked.map(it => it.meta?.requestId).filter(Boolean));
    if (flushedIds.size > 0) {
      for (let i = pendingXinOffQueueRows.length - 1; i >= 0; i--) {
        if (flushedIds.has(pendingXinOffQueueRows[i].requestId)) {
          pendingXinOffQueueRows.splice(i, 1);
        }
      }
    }
    xoaCacheXinOff();
  },
  onDropped: (dropped) => {
    const droppedIds = new Set(dropped.map(it => it.meta?.requestId).filter(Boolean));
    if (droppedIds.size > 0) {
      for (let i = pendingXinOffQueueRows.length - 1; i >= 0; i--) {
        if (droppedIds.has(pendingXinOffQueueRows[i].requestId)) {
          pendingXinOffQueueRows.splice(i, 1);
        }
      }
    }
    xoaCacheXinOff();
  }
});

// Gom thông báo Push cho Admin/FTE (tối đa 1 thông báo tổng hợp / 10 giây tránh spam 300 thông báo tối Thứ 5)
let pendingAdminXinOffPushes = [];
let adminXinOffPushTimer = null;
function scheduleCoalescedAdminXinOffPush(item) {
  pendingAdminXinOffPushes.push(item);
  if (adminXinOffPushTimer) return;
  adminXinOffPushTimer = setTimeout(() => {
    const batch = pendingAdminXinOffPushes.splice(0, pendingAdminXinOffPushes.length);
    adminXinOffPushTimer = null;
    if (batch.length === 0) return;
    if (batch.length === 1) {
      guiThongBaoPushHaiChieu('ADMINS', '', batch[0]);
    } else {
      const sampleNames = batch.slice(0, 3).map(b => b.riderLabel).filter(Boolean).join(', ');
      guiThongBaoPushHaiChieu('ADMINS', '', {
        title: `📋 Có ${batch.length} đơn xin OFF / FULL mới cần duyệt`,
        body: `${sampleNames}${batch.length > 3 ? ` và ${batch.length - 3} Rider khác vừa gửi đăng ký.` : ' vừa gửi đăng ký.'}`,
        url: '/'
      });
    }
  }, 10000);
}

async function layDuLieuSheetXinOff(forceRefresh = false) {
  const now = Date.now();
  let baseRows = cachedXinOffRows;
  if (forceRefresh || !baseRows || (now - lastXinOffFetchTime >= 25000)) {
    if (forceRefresh || !xinOffFetchInFlight) {
      const fetchVer = xinOffMutationVersion;
      const reqPromise = (async () => {
        try {
          await damBaoSheetXinOffDuCot();
          const response = await sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_XIN_OFF_ID,
            range: "'Sheet1'!A2:N"
          });
          const freshRows = response.data.values || [];
          // Chỉ cập nhật cache nếu KHÔNG có thao tác duyệt/từ chối/gửi đơn nào xảy ra trong lúc request này đang đọc Sheet
          if (fetchVer === xinOffMutationVersion) {
            cachedXinOffRows = freshRows;
            lastXinOffFetchTime = Date.now();
          }
          return freshRows;
        } catch (err) {
          if (cachedXinOffRows) return cachedXinOffRows;
          throw err;
        } finally {
          if (xinOffFetchInFlight === reqPromise) xinOffFetchInFlight = null;
        }
      })();
      xinOffFetchInFlight = reqPromise;
    }
    baseRows = await xinOffFetchInFlight;
  }

  // Gộp các đơn đang chờ trong hàng đợi Batch Queue để cả Rider lẫn FTE thấy ngay lập tức
  if (pendingXinOffQueueRows.length === 0) return baseRows;
  const existingReqIds = new Set(baseRows.map(r => String(r[10] || '').trim()).filter(Boolean));
  const merged = [...baseRows];
  pendingXinOffQueueRows.forEach((p) => {
    if (!existingReqIds.has(p.requestId)) {
      merged.push(p.row);
      existingReqIds.add(p.requestId);
    }
  });
  return merged;
}

function parseTimestampMsVN(tsStr, fallbackIdx = 0) {
  const s = String(tsStr || '').trim();
  // Hỗ trợ: "23:15:02 20/12/2026", "20/12/2026 23:15:02", "20/12/2026, 23:15:02"
  let m = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*[,\s]\s*(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (m) {
    const y = m[6].length === 2 ? 2000 + parseInt(m[6], 10) : parseInt(m[6], 10);
    return new Date(y, parseInt(m[5], 10) - 1, parseInt(m[4], 10), parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3] || '0', 10)).getTime();
  }
  m = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\s*[,\s]\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
    return new Date(y, parseInt(m[2], 10) - 1, parseInt(m[1], 10), parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6] || '0', 10)).getTime();
  }
  m = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
    return new Date(y, parseInt(m[2], 10) - 1, parseInt(m[1], 10)).getTime() + fallbackIdx;
  }
  return fallbackIdx;
}

function getWeekKeyFromDateObj(dt) {
  const wk = layKhungTuanMonSun(dt);
  const mon = wk.mon;
  return `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;
}

function tachLyDoThucTeKhongTag(lyDoRaw) {
  const s = String(lyDoRaw || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const low = boDauChuanServer(s);
  if (!s || low === 'dang ky lich off tuan sau' || low === 'dang ky lam full tuan sau') return '';
  return s;
}

// Tính thống kê chống lách luật toàn bộ bảng XIN_OFF: số đơn OFF đột xuất trong tháng + số ngày OFF cộng dồn theo tuần của mỗi Rider
function tinhThongKeXinOffChoAllRows(rows) {
  const todayVN = getTodayVNDateObj();
  const currMonth = todayVN.getMonth() + 1;
  const currYear = todayVN.getFullYear();

  const suddenCountThisMonthByRider = new Map();
  const weekDaysByRiderWeek = new Map(); // `${riderId}|${weekKey}` -> Set<dd/mm>

  (rows || []).forEach((r) => {
    const rId = String(r[1] || '').trim();
    if (!rId) return;
    const ts = String(r[0] || '').trim();
    const ngayNghi = String(r[3] || '').trim();
    const lyDo = String(r[5] || '').trim();
    const hopLe = String(r[6] || '').trim().toLowerCase();
    const trangThai = String(r[7] || 'Chờ duyệt').trim().toLowerCase();
    const isRejected = trangThai.includes('từ chối');
    const isFull = ngayNghi.toUpperCase().startsWith('FULL') || lyDo.toUpperCase().includes('[LÀM FULL]');

    const refDt = parseRefDateFromTimestampVN(ts);

    // 1. Đếm đơn OFF đột xuất trong tháng hiện tại (chỉ tính đơn Chờ duyệt hoặc Đã duyệt)
    if (!isRejected && !isFull) {
      const isSudden = hopLe.includes('đột xuất') || hopLe.includes('trong tuần') || hopLe.includes('trong ngày') || hopLe.includes('gấp');
      const datesList = tachChuoiNgayNghi(ngayNghi);
      const inCurrentMonth = (refDt.getMonth() + 1 === currMonth && refDt.getFullYear() === currYear) ||
        datesList.some(ddmm => {
          const dt = ddmmToDateWithRef(ddmm, refDt);
          return dt && (dt.getMonth() + 1 === currMonth) && (dt.getFullYear() === currYear);
        });
      if (isSudden && inCurrentMonth) {
        suddenCountThisMonthByRider.set(rId, (suddenCountThisMonthByRider.get(rId) || 0) + 1);
      }

      // 2. Gom tổng số ngày OFF của Rider trong từng tuần (chặn lách bằng cách tách 2 đơn 1 ngày)
      datesList.forEach(ddmm => {
        const dt = ddmmToDateWithRef(ddmm, refDt);
        if (!dt) return;
        const wkKey = getWeekKeyFromDateObj(dt);
        const mapKey = `${rId}|${wkKey}`;
        if (!weekDaysByRiderWeek.has(mapKey)) weekDaysByRiderWeek.set(mapKey, new Set());
        weekDaysByRiderWeek.get(mapKey).add(ddmm);
      });
    }
  });

  return { suddenCountThisMonthByRider, weekDaysByRiderWeek };
}

function ganThongKeVaoItemXinOff(item, stats) {
  const rId = String(item.riderId || '').trim();
  const lyDoStr = String(item.lyDo || '');
  const refDt = parseRefDateFromTimestampVN(item.timestamp);
  const datesList = tachChuoiNgayNghi(item.ngayNghi);
  let maxWeekDays = 0;
  datesList.forEach(ddmm => {
    const dt = ddmmToDateWithRef(ddmm, refDt);
    if (!dt) return;
    const wkKey = getWeekKeyFromDateObj(dt);
    const set = stats.weekDaysByRiderWeek.get(`${rId}|${wkKey}`);
    if (set && set.size > maxWeekDays) maxWeekDays = set.size;
  });
  return {
    ...item,
    soDonDotXuatThang: stats.suddenCountThisMonthByRider.get(rId) || 0,
    soNgayOffTuanCuaDon: maxWeekDays,
    hasSlotConflictTag: lyDoStr.toUpperCase().includes('TRÙNG SLOT'),
    hasOverLimitTag: maxWeekDays >= 2 || lyDoStr.toUpperCase().includes('VƯỢT 1 NGÀY')
  };
}

function buildDemoXinOffItemsForSuperAdmin(onlyPending = true) {
  return (demoRiderSandbox.requests || [])
    .filter(r => {
      if (!r || !r.fromUserSubmit) return false;
      if (!onlyPending) return true;
      const stL = String(r.trangThai || '').toLowerCase();
      return stL.includes('chờ') || stL.includes('bổ sung');
    })
    .map(r => ({
      ...r,
      isDemo: true,
      dotXuatThangNay: String(r.hopLe || '').toLowerCase().includes('đột xuất') ? 1 : 0,
      maxDaysInSameWeek: 1,
      hasConflictTag: String(r.lyDo || '').toUpperCase().includes('TRÙNG SLOT'),
      hasOverLimitTag: String(r.lyDo || '').toUpperCase().includes('VƯỢT 1 NGÀY')
    }))
    .reverse();
}

app.get('/api/xin-off/list', requireStaff, async (req, res) => {
  try {
    const force = req.query.force === '1';
    const isSuperAdmin = req.authAccess && req.authAccess.role === 'SUPER_ADMIN';
    const demoPending = isSuperAdmin ? buildDemoXinOffItemsForSuperAdmin(true) : [];

    if (!force && cachedXinOffListPack && cachedXinOffRows && (Date.now() - lastXinOffFetchTime < 25000) && pendingXinOffQueueRows.length === 0) {
      if (demoPending.length === 0) {
        return sendJsonPack(req, res, cachedXinOffListPack);
      }
      return res.json({ success: true, data: [...demoPending, ...(cachedXinOffListPack.data?.data || [])] });
    }
    const rows = await layDuLieuSheetXinOff(force);
    const stats = tinhThongKeXinOffChoAllRows(rows);
    const list = rows.map((r, i) => ganThongKeVaoItemXinOff({
      rowIndex: i + 2, requestId: r[10] || '', timestamp: r[0] || '', riderId: r[1] || '', riderName: r[2] || '',
      ngayNghi: r[3] || '', tongNgay: r[4] || '', lyDo: r[5] || '', hopLe: r[6] || '',
      trangThai: r[7] || 'Chờ duyệt', hinhAnh: r[8] || '', lyDoTuChoi: r[9] || '',
      nguoiDuyet: chuanHoaChuoiTenFte(r[11] || ''),
      thoiGianXuLy: r[12] || '',
      yeuCauBoSung: r[13] || ''
    }, stats))
    .filter(item => {
      if (!item.riderId && !item.riderName) return false;
      const stL = String(item.trangThai || '').toLowerCase();
      return stL.includes('chờ') || stL.includes('bổ sung');
    })
    .reverse();

    const pack = buildJsonPack({ success: true, data: list });
    if (pendingXinOffQueueRows.length === 0) cachedXinOffListPack = pack;
    if (demoPending.length > 0) {
      return res.json({ success: true, data: [...demoPending, ...list] });
    }
    return sendJsonPack(req, res, pack);
  } catch (error) { res.status(500).json({ success: false, message: error.message }); }
});

// API TỔNG HỢP: Lấy TOÀN BỘ đơn xin nghỉ phép của Rider (Chờ duyệt + Yêu cầu bổ sung + Đã duyệt + Từ chối) để lọc & thống kê
app.get('/api/xin-off/all', requireStaff, async (req, res) => {
  try {
    const force = req.query.force === '1';
    const isSuperAdmin = req.authAccess && req.authAccess.role === 'SUPER_ADMIN';
    const demoAll = isSuperAdmin ? buildDemoXinOffItemsForSuperAdmin(false) : [];

    if (!force && cachedXinOffAllPack && cachedXinOffRows && (Date.now() - lastXinOffFetchTime < 25000) && pendingXinOffQueueRows.length === 0) {
      if (demoAll.length === 0) {
        return sendJsonPack(req, res, cachedXinOffAllPack);
      }
      return res.json({ success: true, data: [...demoAll, ...(cachedXinOffAllPack.data?.data || [])] });
    }
    const rows = await layDuLieuSheetXinOff(force);
    const stats = tinhThongKeXinOffChoAllRows(rows);
    const list = rows.map((r, i) => ganThongKeVaoItemXinOff({
      rowIndex: i + 2,
      requestId: r[10] || '',
      timestamp: r[0] || '',
      riderId: r[1] || '',
      riderName: r[2] || '',
      ngayNghi: r[3] || '',
      tongNgay: r[4] || '',
      lyDo: r[5] || '',
      hopLe: r[6] || '',
      trangThai: r[7] || 'Chờ duyệt',
      hinhAnh: r[8] || '',
      lyDoTuChoi: r[9] || '',
      nguoiDuyet: chuanHoaChuoiTenFte(r[11] || ''),
      thoiGianXuLy: r[12] || '',
      yeuCauBoSung: r[13] || ''
    }, stats))
    .filter(item => item.riderId || item.riderName)
    .reverse();

    const pack = buildJsonPack({ success: true, data: list });
    if (pendingXinOffQueueRows.length === 0) cachedXinOffAllPack = pack;
    if (demoAll.length > 0) {
      return res.json({ success: true, data: [...demoAll, ...list] });
    }
    return sendJsonPack(req, res, pack);
  } catch (error) { res.status(500).json({ success: false, message: error.message }); }
});

// API LOG ĐĂNG KÝ LÀM FULL TUẦN: Hợp nhất nguồn từ DUYỆT OFF RIDER KV2 + LƯU ĐIỀN OFF + RAM Overlay để luôn biết ai đã ĐK FULL
app.get('/api/xin-off/full-log', requireStaff, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const force = req.query.force === '1';
    const isSuperAdmin = req.authAccess && req.authAccess.role === 'SUPER_ADMIN';

    if (!force && !isSuperAdmin && cachedFullLogApiPack && (Date.now() - lastFullLogApiTime < 20000) && pendingXinOffQueueRows.length === 0) {
      return sendJsonPack(req, res, cachedFullLogApiPack);
    }

    const [xinOffRows, riderPack] = await Promise.all([
      layDuLieuSheetXinOff(force),
      fetchRiderDataCached(false).catch(() => null)
    ]);
    const allRiders = riderPack?.data?.riders || [];
    const rdById = new Map();
    allRiders.forEach(r => rdById.set(String(r.id || '').trim(), r));

    const mergedMap = new Map();
    const upsertEntry = (entry) => {
      if (!entry.riderId || !entry.rangeStr) return;
      const key = `${entry.riderId}|${entry.rangeStr}`;
      const prev = mergedMap.get(key);
      if (!prev) {
        mergedMap.set(key, entry);
        return;
      }
      const rank = (st) => {
        const s = String(st || '').toLowerCase();
        if (s.includes('đã duyệt')) return 3;
        if (s.includes('chờ') || s.includes('bổ sung')) return 2;
        return 1;
      };
      if (rank(entry.status) >= rank(prev.status)) {
        mergedMap.set(key, {
          ...prev,
          ...entry,
          nguoiDuyet: entry.nguoiDuyet || prev.nguoiDuyet || '',
          thoiGianXuLy: entry.thoiGianXuLy || prev.thoiGianXuLy || '',
          timestamp: entry.timestamp || prev.timestamp || ''
        });
      }
    };

    (cachedFullLogFromLuuOff || []).forEach(it => {
      upsertEntry({ ...it });
    });

    (xinOffRows || []).forEach((r, idx) => {
      const rId = String(r[1] || '').trim();
      const ngayNghi = String(r[3] || '').trim();
      const lyDo = String(r[5] || '').trim();
      const statusRaw = String(r[7] || 'Chờ duyệt').trim();
      const stL = statusRaw.toLowerCase();
      if (!rId || stL.includes('từ chối')) return;
      const isFullRow = ngayNghi.toUpperCase().startsWith('FULL') || lyDo.toUpperCase().includes('[LÀM FULL]');
      if (!isFullRow) return;
      const weekDays = tachDanhSachNgayFullTuChuoi(ngayNghi);
      if (weekDays.length === 0) return;
      const rangeStr = `${weekDays[0]} - ${weekDays[weekDays.length - 1]}`;
      upsertEntry({
        riderId: rId,
        riderName: String(r[2] || '').trim(),
        rangeStr,
        weekDays,
        status: stL.includes('đã duyệt') ? 'Đã duyệt' : statusRaw,
        timestamp: String(r[0] || '').trim(),
        nguoiDuyet: chuanHoaChuoiTenFte(r[11] || ''),
        thoiGianXuLy: String(r[12] || '').trim(),
        lyDo: lyDo.replace(/^\[LÀM FULL\]\s*/i, '').trim() || 'Đăng ký làm FULL tuần',
        rowIndex: idx + 2,
        requestId: String(r[10] || '').trim(),
        source: 'DUYET_OFF_SHEET'
      });
    });

    const nowMs = Date.now();
    for (const [k, fOv] of recentApprovedFullOverlay.entries()) {
      if (nowMs >= fOv.expiresAt) {
        recentApprovedFullOverlay.delete(k);
        continue;
      }
      upsertEntry({
        riderId: fOv.riderId,
        riderName: fOv.riderName,
        rangeStr: fOv.rangeStr,
        weekDays: fOv.weekDays,
        status: 'Đã duyệt',
        timestamp: fOv.thoiGian,
        nguoiDuyet: fOv.nguoiDuyet,
        thoiGianXuLy: fOv.thoiGian,
        lyDo: fOv.lyDo,
        source: 'RAM_OVERLAY'
      });
    }

    if (isSuperAdmin && Array.isArray(demoRiderSandbox.xinOffRequests)) {
      demoRiderSandbox.xinOffRequests.forEach(dr => {
        const ngayNghi = String(dr.ngayNghi || '').trim();
        const lyDo = String(dr.lyDo || '').trim();
        const stL = String(dr.trangThai || '').toLowerCase();
        if (stL.includes('từ chối')) return;
        const isFullRow = ngayNghi.toUpperCase().startsWith('FULL') || lyDo.toUpperCase().includes('[LÀM FULL]');
        if (!isFullRow) return;
        const weekDays = tachDanhSachNgayFullTuChuoi(ngayNghi);
        if (weekDays.length === 0) return;
        const rangeStr = `${weekDays[0]} - ${weekDays[weekDays.length - 1]}`;
        upsertEntry({
          riderId: String(dr.riderId || DEMO_RIDER_ID),
          riderName: String(dr.riderName || DEMO_RIDER_NAME),
          rangeStr,
          weekDays,
          status: stL.includes('đã duyệt') ? 'Đã duyệt' : (dr.trangThai || 'Chờ duyệt'),
          timestamp: dr.timestamp || '',
          nguoiDuyet: dr.nguoiDuyet || '',
          thoiGianXuLy: dr.thoiGianXuLy || '',
          lyDo: lyDo.replace(/^\[LÀM FULL\]\s*/i, '').trim() || 'Đăng ký làm FULL tuần',
          isDemo: true,
          source: 'DEMO_SANDBOX'
        });
      });
    }

    // Nhận diện ngày lễ chung toàn trạm (>= 75% tổng Rider đều OFF trên TỔNG QUAN RD, VD: 01/01)
    const companyHolidayDDMM = new Set();
    if (allRiders.length >= 20) {
      const dayOffCnt = {};
      allRiders.forEach(r => {
        const sc = r.dailySchedule || {};
        Object.keys(sc).forEach(k => {
          if (!String(sc[k] || '').toLowerCase().includes('off')) return;
          const m = k.match(/^(\d{1,2})[\/\-](\d{1,2})/);
          if (m) {
            const dd = `${String(m[1]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}`;
            dayOffCnt[dd] = (dayOffCnt[dd] || 0) + 1;
          }
        });
      });
      const holThreshold = Math.floor(allRiders.length * 0.75);
      Object.keys(dayOffCnt).forEach(dd => {
        if (dayOffCnt[dd] >= holThreshold) companyHolidayDDMM.add(dd);
      });
    }

    const list = Array.from(mergedMap.values()).map(item => {
      const rd = rdById.get(item.riderId);
      let hasOffOverride = false;
      if (rd && rd.dailySchedule && Array.isArray(item.weekDays)) {
        const schedKeys = Object.keys(rd.dailySchedule);
        hasOffOverride = item.weekDays.some(ddmm => {
          if (companyHolidayDDMM.has(ddmm)) return false;
          const hitKey = schedKeys.find(k => {
            const m = k.match(/^(\d{1,2})[\/\-](\d{1,2})/);
            return m && `${String(m[1]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}` === ddmm;
          });
          return hitKey && String(rd.dailySchedule[hitKey] || '').toLowerCase().includes('off');
        });
      }
      return {
        ...item,
        riderName: item.riderName || (rd ? rd.name : ''),
        ca: rd ? (rd.ca || '') : (item.ca || ''),
        quanDeli: rd ? (rd.quanDeli || '') : '',
        phuongDeli: rd ? (rd.phuongDeli || '') : '',
        nhomOff: rd ? (rd.nhomOff || '') : '',
        isBackup: rd ? Boolean(rd.isBackup) : false,
        hasOffOverride
      };
    }).sort((a, b) => {
      const sA = String(a.thoiGianXuLy || a.timestamp || '');
      const sB = String(b.thoiGianXuLy || b.timestamp || '');
      return sB.localeCompare(sA);
    });

    const payload = { success: true, total: list.length, data: list };
    if (!isSuperAdmin && pendingXinOffQueueRows.length === 0) {
      cachedFullLogApiPack = buildJsonPack(payload);
      lastFullLogApiTime = Date.now();
      return sendJsonPack(req, res, cachedFullLogApiPack);
    }
    return res.json(payload);
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Lỗi đọc Log đăng ký làm FULL: ' + error.message });
  }
});

// API LOG DUYỆT PHÉP: Xem toàn bộ nhật ký duyệt / từ chối / yêu cầu bổ sung / Rider bổ sung (CHỈ GHI TÊN FTE, KHÔNG GHI VAI TRÒ)
app.get('/api/xin-off/logs', requireStaff, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache');
    const force = req.query.force === '1';
    if (force || !cachedLogDuyetPhepRows || (Date.now() - lastLogDuyetPhepFetchTime > 20000)) {
      await damBaoTabLogDuyetPhep();
      const resp = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_XIN_OFF_ID,
        range: `'${LOG_DUYET_PHEP_TAB_NAME}'!A2:I`
      });
      cachedLogDuyetPhepRows = resp.data.values || [];
      lastLogDuyetPhepFetchTime = Date.now();
    }
    const list = (cachedLogDuyetPhepRows || [])
      .map((r, idx) => ({
        logRow: idx + 2,
        thoiGian: String(r[0] || '').trim(),
        requestId: String(r[1] || '').trim(),
        riderId: String(r[2] || '').trim(),
        riderName: String(r[3] || '').trim(),
        ngayNghi: String(r[4] || '').trim(),
        hanhDong: String(r[5] || '').trim(),
        nguoiThucHien: chuanHoaChuoiTenFte(r[6] || ''),
        noiDung: String(r[7] || '').trim(),
        loaiDon: String(r[8] || '').trim()
      }))
      .filter(it => it.thoiGian || it.riderId || it.hanhDong)
      .reverse();
    res.json({ success: true, data: list });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// API MỚI: KIỂM TRA SLOT ĐĂNG KÝ OFF TUẦN SAU THEO NHÓM (VÀ XÉT PHƯỜNG DELI RIÊNG CHO QUẬN 2 & QUẬN 7)
app.get('/api/xin-off/group-next-week', requireAuth, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache');
    const targetRiderId = req.authAccess.role === 'RIDER'
      ? String(req.authAccess.id).trim()
      : String(req.query.riderId || req.authAccess.id || '').trim();

    const [riderPack, allOffRows] = await Promise.all([
      fetchRiderDataCached(false),
      layDuLieuSheetXinOff(false)
    ]);

    const allRiders = riderPack?.data?.riders || [];
    const myRd = isDemoRiderId(targetRiderId)
      ? buildDemoRiderObject(riderPack?.data?.dateHeaders || [], allRiders)
      : (allRiders.find(r => String(r.id).trim() === targetRiderId) || null);
    if (!myRd) {
      return res.json({ success: true, scopeType: 'GROUP', scopeLabel: '', maxDaysPerWeek: 1, slotsByDate: {}, groupPendingList: [] });
    }

    const myGroupName = chuanHoaTenNhomServer(myRd);
    const myQuan = String(myRd.quanDeli || '').trim();
    const myPhuong = String(myRd.phuongDeli || '').trim();
    const myPhuongKey = chuanHoaPhuongKeyServer(myPhuong);
    const myCaTag = String(myRd.ca || '').toUpperCase().includes('2') ? 'COT 2' : 'COT 1';
    const isByWard = laQuanXetTheoPhuongDeli(myQuan, myGroupName) && Boolean(myPhuongKey);

    // Tính 7 ngày tuần sau chuẩn giờ VN (Thứ 2 -> Chủ nhật)
    const todayVN = getTodayVNDateObj();
    const dow = todayVN.getDay(); // 0=CN, 1=T2 ... 6=T7
    const diffToThisMon = dow === 0 ? -6 : 1 - dow;
    const nextMon = new Date(todayVN.getFullYear(), todayVN.getMonth(), todayVN.getDate() + diffToThisMon + 7);
    const nextWeekDates = [];
    const nextWeekSet = new Set();
    for (let i = 0; i < 7; i++) {
      const dt = new Date(nextMon.getFullYear(), nextMon.getMonth(), nextMon.getDate() + i);
      const ddmm = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
      nextWeekDates.push(ddmm);
      nextWeekSet.add(ddmm);
    }

    // Lập danh sách đồng đội trong cùng nhóm (cho popup Xem nhóm) & đồng đội cùng phạm vi tính slot (Nhóm hoặc Phường Deli cho Q2/Q7)
    const groupTeammates = allRiders.filter(r => chuanHoaTenNhomServer(r) === myGroupName);
    const groupIdSet = new Set(groupTeammates.map(r => String(r.id).trim()));

    const slotPeerMap = new Map();
    allRiders.forEach(r => {
      const rid = String(r.id).trim();
      if (!rid) return;
      if (isByWard) {
        const sameQuan = boDauChuanServer(r.quanDeli) === boDauChuanServer(myQuan);
        const sameCa = (String(r.ca || '').toUpperCase().includes('2') ? 'COT 2' : 'COT 1') === myCaTag;
        const samePhuong = chuanHoaPhuongKeyServer(r.phuongDeli) === myPhuongKey;
        if ((sameQuan && sameCa && samePhuong) || (chuanHoaTenNhomServer(r) === myGroupName && samePhuong)) {
          slotPeerMap.set(rid, r);
        }
      } else if (groupIdSet.has(rid)) {
        slotPeerMap.set(rid, r);
      }
    });

    const slotsByDate = {};
    nextWeekDates.forEach(d => { slotsByDate[d] = []; });
    const seenSlotKeys = new Set();

    const addSlotHolder = (ddmm, entry) => {
      if (!nextWeekSet.has(ddmm)) return;
      if (String(entry.riderId).trim() === targetRiderId) return; // Không tự xung đột với chính mình
      const dedupKey = `${ddmm}|${entry.riderId}`;
      if (seenSlotKeys.has(dedupKey)) return;
      seenSlotKeys.add(dedupKey);
      slotsByDate[ddmm].push(entry);
    };

    // 1. Quét lịch OFF đã duyệt sẵn trên TỔNG QUAN RD
    slotPeerMap.forEach((rd, rid) => {
      const sched = rd.dailySchedule || {};
      nextWeekDates.forEach(ddmm => {
        const hitKey = Object.keys(sched).find(k => String(k).startsWith(ddmm));
        const val = hitKey ? String(sched[hitKey] || '').trim() : '';
        if (val.toLowerCase().includes('off')) {
          addSlotHolder(ddmm, {
            riderId: rid,
            riderName: rd.name || rid,
            phuongDeli: rd.phuongDeli || '',
            status: 'Đã duyệt',
            loai: val,
            timestamp: 'Đã duyệt trên lịch'
          });
        }
      });
    });

    // 2. Quét các đơn đang chờ duyệt (SẮP XẾP THEO THỜI GIAN GỬI/ĐỔI NGÀY THỰC TẾ -> CHỐNG SỬA NGÀY GIỮ CHỖ ĐẦU)
    const groupPendingList = [];
    const myExistingNextWeekSet = new Set();
    // Ghi nhận ngày OFF đã duyệt của chính mình trên TỔNG QUAN RD tuần sau
    if (myRd && myRd.dailySchedule) {
      nextWeekDates.forEach(ddmm => {
        const hitKey = Object.keys(myRd.dailySchedule).find(k => String(k).startsWith(ddmm));
        const val = hitKey ? String(myRd.dailySchedule[hitKey] || '').trim() : '';
        if (val.toLowerCase().includes('off')) myExistingNextWeekSet.add(ddmm);
      });
    }

    const sortedPendingIndexed = allOffRows
      .map((r, idx) => ({ r, idx, tsMs: parseTimestampMsVN(r[0], idx) }))
      .sort((a, b) => a.tsMs - b.tsMs);

    sortedPendingIndexed.forEach(({ r, idx }) => {
      const rId = String(r[1] || '').trim();
      const rName = String(r[2] || '').trim();
      const ngayNghi = String(r[3] || '').trim();
      const lyDoRaw = String(r[5] || '').trim();
      const trangThai = String(r[7] || 'Chờ duyệt').trim();
      const ts = String(r[0] || '').trim();
      const stLower = trangThai.toLowerCase();
      if (!rId || stLower.includes('từ chối')) return;

      const isFullReq = ngayNghi.toUpperCase().startsWith('FULL') || lyDoRaw.toUpperCase().includes('[LÀM FULL]');
      const matchLoai = lyDoRaw.match(/^\[(.*?)\]/);
      const loaiTag = isFullReq ? 'LÀM FULL' : (matchLoai ? matchLoai[1].trim() : 'OFF');

      // Ghi nhận ngày OFF tuần sau mà chính Rider này đã nộp (Chờ duyệt / Đã duyệt) để chặn tách nhiều đơn 1 ngày
      if (!isFullReq && rId === targetRiderId) {
        tachChuoiNgayNghi(ngayNghi).forEach(ddmm => {
          if (nextWeekSet.has(ddmm)) myExistingNextWeekSet.add(ddmm);
        });
      }

      if (!stLower.includes('chờ') && !stLower.includes('bổ sung')) return;

      if (groupIdSet.has(rId)) {
        // Không trả hinhAnh hoặc nội dung lyDo cá nhân của đồng đội để bảo mật quyền riêng tư
        groupPendingList.push({
          rowIndex: idx + 2,
          timestamp: ts,
          riderId: rId,
          riderName: rName,
          ngayNghi,
          tongNgay: r[4] || '',
          lyDo: `[${loaiTag}]`,
          trangThai
        });
      }

      if (!isFullReq && slotPeerMap.has(rId)) {
        const peerRd = slotPeerMap.get(rId);
        const datesList = tachChuoiNgayNghi(ngayNghi);
        datesList.forEach(ddmm => {
          if (nextWeekSet.has(ddmm)) {
            addSlotHolder(ddmm, {
              riderId: rId,
              riderName: rName || peerRd?.name || rId,
              phuongDeli: peerRd?.phuongDeli || '',
              status: 'Chờ duyệt',
              loai: loaiTag,
              timestamp: ts
            });
          }
        });
      }
    });

    const scopeLabel = isByWard
      ? `Phường ${myPhuong} (${myQuan} • ${myCaTag})`
      : `Nhóm ${myGroupName}`;

    return res.json({
      success: true,
      scopeType: isByWard ? 'WARD' : 'GROUP',
      scopeLabel,
      myGroupName,
      myQuan,
      myPhuong,
      maxDaysPerWeek: 1,
      peerCount: slotPeerMap.size,
      myExistingNextWeekDates: [...myExistingNextWeekSet],
      slotsByDate,
      groupPendingList: groupPendingList.reverse()
    });
  } catch (err) {
    console.warn('Lỗi kiểm tra slot OFF nhóm tuần sau:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// API MỚI: Dành cho Rider xem lịch sử và thông báo của riêng mình (CHỐNG IDOR)
app.get('/api/xin-off/my-requests', requireAuth, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache');
    const riderId = req.authAccess.role === 'RIDER'
      ? String(req.authAccess.id).trim()
      : String(req.query.riderId || '').trim();
    if (!riderId) return res.json({ success: false, message: 'Thiếu ID' });
    if (isDemoRiderId(riderId)) {
      return res.json({ success: true, data: [...demoRiderSandbox.requests].reverse() });
    }

    const rows = await layDuLieuSheetXinOff(false);
    const list = rows.map((r, i) => ({
      rowIndex: i + 2,
      requestId: r[10] || '',
      timestamp: r[0] || '', riderId: r[1] || '', ngayNghi: r[3] || '',
      tongNgay: r[4] || '', lyDo: r[5] || '', hopLe: r[6] || '',
      trangThai: r[7] || 'Chờ duyệt', hinhAnh: r[8] || '',
      lyDoTuChoi: r[9] || '',
      nguoiDuyet: chuanHoaChuoiTenFte(r[11] || ''),
      thoiGianXuLy: r[12] || '',
      yeuCauBoSung: r[13] || ''
    })).filter(r => r.riderId === riderId).reverse();
    res.json({ success: true, data: list });
  } catch (error) { res.status(500).json({ success: false, message: error.message }); }
});



function getTodayVNDateObj() {
  const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  nowVN.setHours(0, 0, 0, 0);
  return nowVN;
}

function getTodayVNStartMs() {
  return getTodayVNDateObj().getTime();
}

// Khung tuần Thứ 2 (00:00:00) -> Chủ nhật (23:59:59) của 1 mốc ngày
function layKhungTuanMonSun(refDateObj) {
  const d = new Date(refDateObj);
  d.setHours(0, 0, 0, 0);
  const dow = d.getDay(); // 0=CN, 1=T2 ... 6=T7
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMon);
  mon.setHours(0, 0, 0, 0);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  sun.setHours(23, 59, 59, 999);
  return { startMs: mon.getTime(), endMs: sun.getTime(), mon, sun };
}

function parseRefDateFromTimestampVN(tsStr) {
  const m = String(tsStr || '').match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (m) {
    const d = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const y = m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
    const dt = new Date(y, mo - 1, d);
    if (!isNaN(dt.getTime())) {
      dt.setHours(0, 0, 0, 0);
      return dt;
    }
  }
  return getTodayVNDateObj();
}

function ddmmToDateWithRef(ddmmStr, refDateObj) {
  const m = String(ddmmStr || '').trim().match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (!m) return null;
  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  let y = refDateObj.getFullYear();
  if (m[3]) {
    y = m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
  } else {
    const refM = refDateObj.getMonth() + 1;
    if (mo < refM - 6) y = refDateObj.getFullYear() + 1;
    else if (mo > refM + 6) y = refDateObj.getFullYear() - 1;
  }
  const dt = new Date(y, mo - 1, d);
  dt.setHours(0, 0, 0, 0);
  return isNaN(dt.getTime()) ? null : dt;
}

function kiemTraNgayDDMMTrongTuanCuaMoc(ddmmStr, refDateObj) {
  const dt = ddmmToDateWithRef(ddmmStr, refDateObj);
  if (!dt) return false;
  const wk = layKhungTuanMonSun(refDateObj);
  const ms = dt.getTime();
  return ms >= wk.startMs && ms <= wk.endMs;
}

function kiemTraIsoTrongTuanHienTaiVN(isoStr) {
  if (!isoStr) return false;
  const p = String(isoStr).trim().split('-').map(Number);
  if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return false;
  const targetMs = new Date(p[0], p[1] - 1, p[2]).getTime();
  const wk = layKhungTuanMonSun(getTodayVNDateObj());
  return targetMs >= wk.startMs && targetMs <= wk.endMs;
}

function buildXinOffDateInfo(ngayBatDau, ngayKetThuc, selectedDates, tongNgay, isFullWeek = false) {
  const fDate = (dStr) => {
    if (!dStr) return '';
    const s = String(dStr).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const [, m, d] = s.split('-');
      return `${d}/${m}`;
    }
    const d = new Date(s);
    if (isNaN(d.getTime())) return s;
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  if (isFullWeek) {
    const startStr = fDate(ngayBatDau);
    const endStr = fDate(ngayKetThuc);
    return {
      ngayNghiHienThi: startStr && endStr ? `FULL (${startStr} - ${endStr})` : 'FULL TUẦN',
      totalDaysFinal: 0,
      tongNgayText: 'Làm FULL',
      hopLe: 'Đăng ký làm FULL'
    };
  }

  let earliestIso = ngayBatDau || '';
  let ngayNghiHienThi = '';
  let totalDaysFinal = parseInt(tongNgay, 10) || 1;
  let hasDateInCurrentWeek = false;

  if (Array.isArray(selectedDates) && selectedDates.length > 0) {
    const cleanSorted = [...new Set(selectedDates.map(s => String(s || '').trim()).filter(Boolean))].sort();
    earliestIso = cleanSorted[0];
    ngayNghiHienThi = cleanSorted.map(fDate).join(', ');
    totalDaysFinal = cleanSorted.length;
    hasDateInCurrentWeek = cleanSorted.some(iso => kiemTraIsoTrongTuanHienTaiVN(iso));
  } else {
    ngayNghiHienThi = fDate(ngayBatDau);
    if (ngayKetThuc && ngayKetThuc !== ngayBatDau) {
      ngayNghiHienThi += ` đến ${fDate(ngayKetThuc)}`;
      const p1 = String(ngayBatDau || '').split('-').map(Number);
      const p2 = String(ngayKetThuc || '').split('-').map(Number);
      if (p1.length === 3 && p2.length === 3) {
        const sDt = new Date(p1[0], p1[1] - 1, p1[2]);
        const eDt = new Date(p2[0], p2[1] - 1, p2[2]);
        const wk = layKhungTuanMonSun(getTodayVNDateObj());
        if (sDt.getTime() <= wk.endMs && eDt.getTime() >= wk.startMs) {
          hasDateInCurrentWeek = true;
        }
      }
    } else {
      hasDateInCurrentWeek = kiemTraIsoTrongTuanHienTaiVN(ngayBatDau);
    }
  }

  let hopLe = 'Hợp lệ (>= 3 ngày)';
  if (hasDateInCurrentWeek) {
    hopLe = 'OFF đột xuất (Trong tuần)';
  } else if (earliestIso) {
    const parts = earliestIso.split('-').map(Number);
    const targetMs = parts.length === 3
      ? new Date(parts[0], parts[1] - 1, parts[2]).getTime()
      : new Date(earliestIso).setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((targetMs - getTodayVNStartMs()) / 86400000);
    if (diffDays >= 3) hopLe = 'Hợp lệ (>= 3 ngày)';
    else if (diffDays >= 1) hopLe = 'Cần xem lại (< 3 ngày)';
    else if (diffDays === 0) hopLe = 'OFF đột xuất (Trong ngày)';
    else hopLe = 'Đã qua ngày';
  }

  return { ngayNghiHienThi, totalDaysFinal, tongNgayText: `${totalDaysFinal} ngày`, hopLe };
}


// HÀM CHỐNG LÁCH LUẬT OFF PHÍA SERVER:
// 1. Cảnh báo gửi trùng ngày đang Chờ duyệt / Đã duyệt (hỏi xác nhận "Vẫn gửi chứ?" -> xác nhận vẫn cho gửi & gắn tag đối soát!)
// 2. Cộng dồn tổng số ngày OFF trong cùng tuần (chặn tách 2 đơn 1 ngày né luật 1 ngày/tuần)
// 3. Kiểm tra trùng slot cùng phạm vi (Phường Deli cho Q2/Q7, Nhóm cho quận khác) theo thứ tự thời gian nộp
function kiemTraHopLeVaChongLachLuatOff({ allOffRows, allRiders, riderId, ngayNghiHienThi, lyDo, isFullWeek, excludeRowIndex = -1, confirmDuplicate = false }) {
  const cleanId = String(riderId || '').trim();
  let finalLyDo = String(lyDo || '').trim();
  if (isFullWeek) {
    // Kiểm tra trùng đơn đăng ký làm FULL cùng tuần để tránh chồng task
    const reqFullDates = tachChuoiNgayNghi(ngayNghiHienThi);
    const reqFullSet = new Set(reqFullDates);
    const dupFullHits = [];
    (allOffRows || []).forEach((r, idx) => {
      const rowIdx = idx + 2;
      if (excludeRowIndex >= 2 && rowIdx === excludeRowIndex) return;
      if (String(r[1] || '').trim() !== cleanId) return;
      const rawSt = String(r[7] || 'Chờ duyệt').trim();
      const stLow = rawSt.toLowerCase();
      if (stLow.includes('từ chối') || stLow.includes('hủy')) return;
      const nn = String(r[3] || '').trim();
      const ld = String(r[5] || '').trim();
      const isRowFull = nn.toUpperCase().startsWith('FULL') || ld.toUpperCase().includes('[LÀM FULL]');
      const rowDates = tachChuoiNgayNghi(nn);
      const overlap = rowDates.some(d => reqFullSet.has(d)) || (isRowFull && nn === ngayNghiHienThi);
      if (overlap) {
        dupFullHits.push({ ddmm: nn, trangThai: rawSt || 'Chờ duyệt', isFull: isRowFull });
      }
    });
    if (dupFullHits.length > 0 && !confirmDuplicate) {
      const desc = dupFullHits.slice(0, 2).map(x => `${x.ddmm} (${x.trangThai})`).join(', ');
      return {
        ok: false,
        status: 409,
        needDuplicateConfirm: true,
        duplicateDates: dupFullHits.map(x => x.ddmm),
        duplicateDetails: dupFullHits,
        message: `⚠️ Bạn đã có đơn trùng trong tuần này: ${desc}! Không cần gửi lại để tránh chồng đơn.`
      };
    }
    return { ok: true, finalLyDo };
  }

  const todayVN = getTodayVNDateObj();
  const reqDates = tachChuoiNgayNghi(ngayNghiHienThi);
  if (reqDates.length === 0) return { ok: true, finalLyDo };

  const cleanUserReason = tachLyDoThucTeKhongTag(finalLyDo);

  // Gom các ngày OFF đã có (Chờ duyệt / Đã duyệt) của chính Rider theo từng tuần
  const existingByWeek = new Map(); // weekKey -> Set<dd/mm>
  const existingDateInfoMap = new Map(); // `${wkKey}|${ddmm}` -> { ddmm, trangThai, ngayNghi }
  (allOffRows || []).forEach((r, idx) => {
    const rowIdx = idx + 2;
    if (excludeRowIndex >= 2 && rowIdx === excludeRowIndex) return;
    if (String(r[1] || '').trim() !== cleanId) return;
    const rawSt = String(r[7] || 'Chờ duyệt').trim();
    const st = rawSt.toLowerCase();
    if (st.includes('từ chối')) return;
    const nn = String(r[3] || '').trim();
    const ld = String(r[5] || '').trim();
    if (nn.toUpperCase().startsWith('FULL') || ld.toUpperCase().includes('[LÀM FULL]')) return;
    const refDt = parseRefDateFromTimestampVN(r[0]);
    tachChuoiNgayNghi(nn).forEach(ddmm => {
      const dt = ddmmToDateWithRef(ddmm, refDt);
      if (!dt) return;
      const wkKey = getWeekKeyFromDateObj(dt);
      if (!existingByWeek.has(wkKey)) existingByWeek.set(wkKey, new Set());
      existingByWeek.get(wkKey).add(ddmm);
      const dk = `${wkKey}|${ddmm}`;
      if (!existingDateInfoMap.has(dk)) {
        existingDateInfoMap.set(dk, { ddmm, trangThai: rawSt || 'Chờ duyệt', ngayNghi: nn });
      }
    });
  });

  // Kiểm tra trùng ngày chính mình đã nộp + tính tổng ngày cộng dồn trong tuần
  let maxCumulativeInWeek = reqDates.length;
  let existingCountInMaxWeek = 0;
  const reqByWeek = new Map();
  const duplicateHits = [];
  const seenDup = new Set();
  for (const ddmm of reqDates) {
    const dt = ddmmToDateWithRef(ddmm, todayVN);
    if (!dt) continue;
    const wkKey = getWeekKeyFromDateObj(dt);
    const dk = `${wkKey}|${ddmm}`;
    if (existingDateInfoMap.has(dk) && !seenDup.has(ddmm)) {
      seenDup.add(ddmm);
      duplicateHits.push(existingDateInfoMap.get(dk));
    }
    if (!reqByWeek.has(wkKey)) reqByWeek.set(wkKey, new Set());
    reqByWeek.get(wkKey).add(ddmm);
  }

  // Nếu có ngày trùng: chỉ hiện cảnh báo + bật bảng xác nhận "Vẫn gửi chứ?" (xác nhận confirmDuplicate=true thì VẪN GHI NHẬN!)
  if (duplicateHits.length > 0) {
    const dupDates = duplicateHits.map(x => x.ddmm);
    if (!confirmDuplicate) {
      return {
        ok: false,
        status: 409,
        needDuplicateConfirm: true,
        duplicateDates: dupDates,
        duplicateDetails: duplicateHits,
        message: `Bạn đã có đơn xin nghỉ trùng ngày (${duplicateHits.map(x => `${x.ddmm} • ${x.trangThai}`).join(', ')})!\nBạn có chắc chắn vẫn muốn gửi tiếp đơn này không?`
      };
    }
    if (!finalLyDo.toUpperCase().includes('TRÙNG NGÀY ĐÃ ĐK')) {
      finalLyDo = `[TRÙNG NGÀY ĐÃ ĐK: ${dupDates.join(', ')}] ${finalLyDo}`;
    }
  }

  reqByWeek.forEach((newSet, wkKey) => {
    const oldSet = existingByWeek.get(wkKey) || new Set();
    const combined = new Set([...oldSet, ...newSet]);
    if (combined.size > maxCumulativeInWeek || (oldSet.size > 0 && combined.size >= 2)) {
      maxCumulativeInWeek = Math.max(maxCumulativeInWeek, combined.size);
      existingCountInMaxWeek = Math.max(existingCountInMaxWeek, oldSet.size);
    }
  });

  // Chặn lách luật tách đơn 1 ngày để lấy >= 2 ngày/tuần mà không ghi lý do rõ ràng
  if (maxCumulativeInWeek >= 2) {
    if (cleanUserReason.length < 5) {
      return {
        ok: false,
        status: 400,
        message: existingCountInMaxWeek > 0
          ? `⚠️ CHẶN TÁCH ĐƠN VƯỢT HẠN MỨC TUẦN!\nBạn đã có ${existingCountInMaxWeek} ngày OFF trong tuần này (tổng sẽ thành ${maxCumulativeInWeek} ngày, vượt chuẩn 1 ngày/tuần).\nBắt buộc ghi rõ lý do (tối thiểu 5 ký tự) + đính kèm ảnh bằng chứng (nếu có)!`
          : `⚠️ Quy định nhóm tiêu chuẩn tối đa 1 ngày OFF/tuần! Bạn đang chọn ${maxCumulativeInWeek} ngày, bắt buộc ghi rõ lý do (tối thiểu 5 ký tự) + đính kèm bằng chứng (nếu có)!`
      };
    }
    if (!finalLyDo.toUpperCase().includes('VƯỢT 1 NGÀY/TUẦN')) {
      finalLyDo = `[VƯỢT 1 NGÀY/TUẦN: TỔNG ${maxCumulativeInWeek} NGÀY${existingCountInMaxWeek > 0 ? ' - ĐÃ TÁCH ĐƠN' : ''}] ${finalLyDo}`;
    }
  }

  // Kiểm tra trùng slot cùng phạm vi (Phường Deli cho Q2/Q7, Nhóm cho quận khác) cho các ngày tuần sau
  const myRd = (allRiders || []).find(r => String(r.id).trim() === cleanId) || null;
  if (myRd) {
    const myGroupName = chuanHoaTenNhomServer(myRd);
    const myQuan = String(myRd.quanDeli || '').trim();
    const myPhuong = String(myRd.phuongDeli || '').trim();
    const myPhuongKey = chuanHoaPhuongKeyServer(myPhuong);
    const myCaTag = String(myRd.ca || '').toUpperCase().includes('2') ? 'COT 2' : 'COT 1';
    const isByWard = laQuanXetTheoPhuongDeli(myQuan, myGroupName) && Boolean(myPhuongKey);

    const peerIdMap = new Map();
    (allRiders || []).forEach(r => {
      const rid = String(r.id).trim();
      if (!rid || rid === cleanId) return;
      if (isByWard) {
        const sameQuan = boDauChuanServer(r.quanDeli) === boDauChuanServer(myQuan);
        const sameCa = (String(r.ca || '').toUpperCase().includes('2') ? 'COT 2' : 'COT 1') === myCaTag;
        const samePhuong = chuanHoaPhuongKeyServer(r.phuongDeli) === myPhuongKey;
        if ((sameQuan && sameCa && samePhuong) || (chuanHoaTenNhomServer(r) === myGroupName && samePhuong)) {
          peerIdMap.set(rid, r);
        }
      } else if (chuanHoaTenNhomServer(r) === myGroupName) {
        peerIdMap.set(rid, r);
      }
    });

    const conflicts = [];
    const sortedRows = (allOffRows || [])
      .map((r, idx) => ({ r, idx, tsMs: parseTimestampMsVN(r[0], idx) }))
      .sort((a, b) => a.tsMs - b.tsMs);

    reqDates.forEach(ddmm => {
      const hitHolders = [];
      const seenH = new Set();
      // 1. Kiểm tra lịch OFF đã duyệt trên TỔNG QUAN RD
      peerIdMap.forEach((peerRd, pid) => {
        const sched = peerRd.dailySchedule || {};
        const hitKey = Object.keys(sched).find(k => String(k).startsWith(ddmm));
        const val = hitKey ? String(sched[hitKey] || '').trim() : '';
        if (val.toLowerCase().includes('off') && !seenH.has(pid)) {
          seenH.add(pid);
          hitHolders.push(`${peerRd.name || pid} (${pid})`);
        }
      });
      // 2. Kiểm tra đơn đang Chờ duyệt nộp sớm hơn
      sortedRows.forEach(({ r, idx }) => {
        const rowIdx = idx + 2;
        if (excludeRowIndex >= 2 && rowIdx === excludeRowIndex) return;
        const pid = String(r[1] || '').trim();
        if (!peerIdMap.has(pid) || seenH.has(pid)) return;
        const st = String(r[7] || 'Chờ duyệt').trim().toLowerCase();
        if (!st.includes('chờ') && !st.includes('bổ sung')) return;
        const nn = String(r[3] || '').trim();
        const ld = String(r[5] || '').trim();
        if (nn.toUpperCase().startsWith('FULL') || ld.toUpperCase().includes('[LÀM FULL]')) return;
        if (tachChuoiNgayNghi(nn).includes(ddmm)) {
          seenH.add(pid);
          hitHolders.push(`${String(r[2] || peerIdMap.get(pid)?.name || pid).trim()} (${pid})`);
        }
      });
      if (hitHolders.length > 0) {
        conflicts.push({ ddmm, holders: hitHolders });
      }
    });

    if (conflicts.length > 0) {
      if (cleanUserReason.length < 5) {
        const first = conflicts[0];
        return {
          ok: false,
          status: 400,
          message: `⚠️ TRÙNG SLOT NGÀY ${first.ddmm}!\nBạn đăng ký SAU Rider ${first.holders.join(', ')} (cùng ${isByWard ? 'Phường ' + myPhuong : 'Nhóm ' + myGroupName}).\nBắt buộc ghi rõ lý do (tối thiểu 5 ký tự) + đính kèm bằng chứng (nếu có)!`
        };
      }
      if (!finalLyDo.toUpperCase().includes('TRÙNG SLOT')) {
        const tagSummary = conflicts.map(c => `${c.ddmm}: sau ${c.holders.join(', ')}`).join('; ');
        finalLyDo = `${finalLyDo} [TRÙNG SLOT - ĐK SAU: ${tagSummary}]`;
      }
    }
  }

  return { ok: true, finalLyDo };
}

// API MỚI: Ghi đè (Chỉnh sửa) đơn xin OFF cũ (CHỐNG IDOR + MUTEX + RESET THỨ TỰ NẾU ĐỔI NGÀY + CHẶN TÁCH ĐƠN)
app.post('/api/xin-off/update', requireAuth, async (req, res) => {
  try {
    const out = await withWriteLock('XIN_OFF', async () => {
    if (xinOffCreateQueue.size() > 0) await xinOffCreateQueue.flushAll();
    const { rowIndex, requestId, riderId: bodyRiderId, riderName: bodyRiderName, ngayBatDau, ngayKetThuc, selectedDates, tongNgay, lyDo, hinhAnhBase64, isFullWeek } = req.body;
    if (String(hinhAnhBase64 || '').trim().length > 49000) {
      return { status: 400, body: { success: false, message: 'Ảnh minh chứng quá dung lượng cho phép của Google Sheets (> 49KB sau nén). Vui lòng chọn ảnh nhẹ hơn!' } };
    }
    if (isDemoRiderId(req.authAccess.id) || isDemoRiderId(bodyRiderId)) {
      const { ngayNghiHienThi, totalDaysFinal, tongNgayText, hopLe } = buildXinOffDateInfo(
        ngayBatDau, ngayKetThuc, selectedDates, tongNgay, Boolean(isFullWeek)
      );
      const targetDemo = demoRiderSandbox.requests.find(r =>
        (requestId && String(r.requestId) === String(requestId)) ||
        Number(r.rowIndex) === Number(rowIndex)
      );
      if (!targetDemo) return { status: 404, body: { success: false, message: '[DEMO] Không tìm thấy đơn mẫu!' } };
      targetDemo.ngayNghi = ngayNghiHienThi;
      targetDemo.tongNgay = tongNgayText || `${totalDaysFinal} ngày`;
      targetDemo.lyDo = lyDo;
      targetDemo.hopLe = hopLe;
      targetDemo.isDemo = true;
      targetDemo.fromUserSubmit = true;
      if (String(hinhAnhBase64 || '').trim()) targetDemo.hinhAnh = String(hinhAnhBase64).trim();
      if (String(targetDemo.trangThai || '').toLowerCase().includes('bổ sung')) {
        targetDemo.trangThai = 'Chờ duyệt';
        targetDemo.yeuCauBoSung = `[ĐÃ SỬA/BỔ SUNG - DEMO] ${targetDemo.yeuCauBoSung || ''}`.trim();
      }
      targetDemo.timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' (Đã sửa - DEMO)';
      recordDemoSandboxEvent({
        category: 'XIN_OFF',
        title: `Sửa đơn xin OFF (${ngayNghiHienThi})`,
        summary: `Tổng: ${targetDemo.tongNgay} • ${hopLe} • Lý do: ${lyDo || '—'}`,
        payload: { requestId: targetDemo.requestId, rowIndex: targetDemo.rowIndex, ngayNghi: ngayNghiHienThi, tongNgay: targetDemo.tongNgay, hopLe, lyDo },
        imageBase64: targetDemo.hinhAnh || '',
        linkedRequestId: targetDemo.requestId
      });
      return { status: 200, body: { success: true, requestId: targetDemo.requestId, message: '[CHẾ ĐỘ TEST DEMO] Đã sửa đơn mẫu thành công — Super Admin đã thấy trong Bảng Duyệt & Hộp Kiểm Thử (không ghi lên Sheet thật)!' } };
    }
    let parsedRowIdx = parseInt(rowIndex, 10) || -1;

    const [existingRows, riderPack] = await Promise.all([
      layDuLieuSheetXinOff(true),
      fetchRiderDataCached(false).catch(() => null)
    ]);
    if (requestId) {
      const byReqIdx = existingRows.findIndex(r => String(r[10] || '').trim() === String(requestId).trim());
      if (byReqIdx !== -1) parsedRowIdx = byReqIdx + 2;
    }
    if (!parsedRowIdx || parsedRowIdx < 2) return { status: 400, body: { success: false, message: 'Không tìm thấy ID đơn!' } };

    const existingRow = existingRows[parsedRowIdx - 2];
    if (!existingRow) {
      return { status: 404, body: { success: false, message: 'Không tìm thấy đơn xin OFF này!' } };
    }
    const ownerId = String(existingRow[1] || '').trim();
    const currentStatus = String(existingRow[7] || 'Chờ duyệt').trim().toLowerCase();
    if (req.authAccess.role === 'RIDER') {
      if (ownerId !== String(req.authAccess.id).trim()) {
        return { status: 403, body: { success: false, message: 'Bạn không có quyền sửa đơn của Rider khác!' } };
      }
      if (!currentStatus.includes('chờ') && !currentStatus.includes('bổ sung')) {
        return { status: 403, body: { success: false, message: 'Đơn này đã được xử lý, không thể chỉnh sửa!' } };
      }
    }

    const riderId = req.authAccess.role === 'RIDER' ? req.authAccess.id : (bodyRiderId || ownerId);
    const riderName = req.authAccess.role === 'RIDER' ? req.authAccess.name : (bodyRiderName || existingRow[2] || '');
    const keptRequestId = String(existingRow[10] || requestId || `REQ_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`).trim();

    // Chống lách cổng đăng ký tuần sau bằng cách tạo đơn tuần này rồi sửa sang ngày tuần sau (T2–T4)
    // RIÊNG ĐƠN OFF PHÉP (Phép năm — đã ĐK trên App Rider): MIỄN HOÀN TOÀN cổng đăng ký tuần!
    const isOffPhepUpd = Boolean(req.body?.isOffPhep || tachLoaiOffVaLyDoSach(lyDo).isOffPhep);
    if (req.authAccess.role === 'RIDER' && !isDemoRiderId(riderId) && !isFullWeek && !isOffPhepUpd) {
      const scopeUpd = kiemTraNgayCoThuocTuanSauHoacXaHonVN(ngayBatDau, ngayKetThuc, selectedDates);
      if (scopeUpd.hasBeyondNextWeek) {
        return { status: 400, body: { success: false, message: '⏳ Ngày bạn chọn vượt quá tuần sau. Bạn vui lòng đợi tới ngày mở cổng đăng ký (hoặc chọn OFF PHÉP nếu đã ĐK trên App Rider)!' } };
      }
      if (scopeUpd.hasNextWeek && scopeUpd.isMonToWed) {
        return { status: 403, body: { success: false, message: '🔒 Cổng đăng ký lịch OFF tuần sau chỉ mở từ Thứ 5 đến hết Thứ 7 hằng tuần. Bạn vui lòng đợi tới ngày mở cổng đăng ký!' } };
      }
    }
    if (req.authAccess.role === 'RIDER' && !isDemoRiderId(riderId) && isOffPhepUpd) {
      const hasAnyProof = Boolean(String(hinhAnhBase64 || existingRow[8] || '').trim().length > 200);
      if (!hasAnyProof) {
        return { status: 400, body: { success: false, message: '⚠️ Đơn OFF PHÉP (Phép năm) bắt buộc phải có ảnh chụp màn hình App Rider đã đăng ký phép!' } };
      }
    }

    const { ngayNghiHienThi, totalDaysFinal, tongNgayText, hopLe } = buildXinOffDateInfo(
      ngayBatDau, ngayKetThuc, selectedDates, tongNgay, Boolean(isFullWeek)
    );

    // Xác thực chống tách đơn + chống trùng slot phía Server (trùng ngày chỉ cảnh báo + xác nhận vẫn gửi)
    const checkRule = kiemTraHopLeVaChongLachLuatOff({
      allOffRows: existingRows,
      allRiders: riderPack?.data?.riders || [],
      riderId,
      ngayNghiHienThi,
      lyDo,
      isFullWeek: Boolean(isFullWeek),
      excludeRowIndex: parsedRowIdx,
      confirmDuplicate: Boolean(req.body?.confirmDuplicate)
    });
    if (!checkRule.ok) {
      return {
        status: checkRule.status || 400,
        body: {
          success: false,
          needDuplicateConfirm: Boolean(checkRule.needDuplicateConfirm),
          duplicateDates: checkRule.duplicateDates || [],
          duplicateDetails: checkRule.duplicateDetails || [],
          message: checkRule.message
        }
      };
    }

    // CHỐNG LÁCH "GIỮ CHỖ SỚM RỒI SỬA NGÀY": Nếu đổi ngày nghỉ -> reset mốc thời gian về hiện tại (đẩy xuống cuối hàng đợi!)
    const oldDatesSorted = tachChuoiNgayNghi(existingRow[3] || '').sort().join(',');
    const newDatesSorted = tachChuoiNgayNghi(ngayNghiHienThi).sort().join(',');
    const datesChanged = oldDatesSorted !== newDatesSorted;
    const oldTsClean = String(existingRow[0] || '').replace(/\s*\([^)]*\)\s*$/g, '').trim();
    const nowTsStr = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const timestamp = datesChanged
      ? `${nowTsStr} (Đổi ngày - xếp lại thứ tự)`
      : `${oldTsClean || nowTsStr} (Đã sửa lý do)`;

    await damBaoSheetXinOffDuCot();
    const keptImg = hinhAnhBase64 || existingRow[8] || '';
    const existingFte = chuanHoaChuoiTenFte(existingRow[11] || '');
    const existingXuLyTs = String(existingRow[12] || '').trim();
    const existingYeuCau = String(existingRow[13] || '').trim();
    const wasNeedInfo = currentStatus.includes('bổ sung');
    const updatedYeuCau = wasNeedInfo
      ? `[ĐÃ BỔ SUNG ${nowTsStr}] ${existingYeuCau ? `YC(${existingFte || 'FTE'}): ${existingYeuCau} ➔ ` : ''}Rider đã cập nhật lại đơn`
      : existingYeuCau;
    const updatedRow = [timestamp, riderId, riderName, ngayNghiHienThi, tongNgayText || `${totalDaysFinal} ngày`, checkRule.finalLyDo, hopLe, 'Chờ duyệt', keptImg, '', keptRequestId, existingFte, existingXuLyTs, updatedYeuCau];

    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_XIN_OFF_ID,
      range: `'Sheet1'!A${parsedRowIdx}:N${parsedRowIdx}`,
      valueInputOption: 'RAW',
      requestBody: { values: [updatedRow] }
    });

    if (wasNeedInfo) {
      const { loaiOffTuyChon } = tachLoaiOffVaLyDoSach(checkRule.finalLyDo);
      await ghiLogDuyetPhep([[
        nowTsStr, keptRequestId, riderId, riderName, ngayNghiHienThi,
        'Rider đã bổ sung', riderName, `Rider đã cập nhật lại đơn: ${checkRule.finalLyDo}`, loaiOffTuyChon || 'OFF'
      ]]);
      scheduleCoalescedAdminXinOffPush({
        riderLabel: `${riderName} (${riderId})`,
        title: '📝 Rider đã bổ sung thông tin đơn OFF',
        body: `${riderName} (${riderId}) đã cập nhật lại đơn nghỉ ngày ${ngayNghiHienThi}.`,
        url: '/'
      });
    }

    xoaCacheXinOff();
    return {
      status: 200,
      body: {
        success: true,
        requestId: keptRequestId,
        datesChanged,
        message: datesChanged
          ? 'Đã cập nhật ngày nghỉ mới (lưu ý: thời điểm nộp đã được cập nhật lại theo thứ tự mới)!'
          : 'Đã cập nhật đơn xin OFF thành công!'
      }
    };
    });
    res.status(out.status).json(out.body);
  } catch (error) { res.status(500).json({ success: false, message: error.message }); }
});

function kiemTraTrongKhungDangKyTuanSauVN() {
  const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const dow = nowVN.getDay(); // 0=CN, 1=T2, 2=T3, 3=T4, 4=T5, 5=T6, 6=T7
  return dow === 4 || dow === 5 || dow === 6;
}

function kiemTraNgayCoThuocTuanSauHoacXaHonVN(ngayBatDau, ngayKetThuc, selectedDates) {
  const todayVN = getTodayVNDateObj();
  const dowVN = todayVN.getDay(); // 0=CN, 1=T2..3=T4, 4=T5..6=T7
  const currWk = layKhungTuanMonSun(todayVN);
  const nextMon = new Date(currWk.mon.getFullYear(), currWk.mon.getMonth(), currWk.mon.getDate() + 7);
  nextMon.setHours(0, 0, 0, 0);
  const nextSun = new Date(nextMon.getFullYear(), nextMon.getMonth(), nextMon.getDate() + 6);
  nextSun.setHours(23, 59, 59, 999);

  const isoList = [];
  if (Array.isArray(selectedDates) && selectedDates.length > 0) {
    selectedDates.forEach(s => { if (s) isoList.push(String(s).trim()); });
  } else {
    if (ngayBatDau) isoList.push(String(ngayBatDau).trim());
    if (ngayKetThuc) isoList.push(String(ngayKetThuc).trim());
  }

  let hasNextWeek = false;
  let hasBeyondNextWeek = false;
  const parseIsoMs = (iso) => {
    const p = String(iso || '').split('-').map(Number);
    if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return null;
    const d = new Date(p[0], p[1] - 1, p[2]);
    d.setHours(12, 0, 0, 0);
    return isNaN(d.getTime()) ? null : d.getTime();
  };

  if (isoList.length === 2 && !Array.isArray(selectedDates)) {
    const sMs = parseIsoMs(isoList[0]);
    const eMs = parseIsoMs(isoList[1]);
    if (sMs !== null && eMs !== null && eMs >= sMs) {
      if (sMs <= nextSun.getTime() && eMs >= nextMon.getTime()) hasNextWeek = true;
      if (eMs > nextSun.getTime()) hasBeyondNextWeek = true;
    }
  } else {
    isoList.forEach(iso => {
      const ms = parseIsoMs(iso);
      if (ms === null) return;
      if (ms >= nextMon.getTime() && ms <= nextSun.getTime()) hasNextWeek = true;
      if (ms > nextSun.getTime()) hasBeyondNextWeek = true;
    });
  }

  return {
    dowVN,
    isMonToWed: dowVN === 1 || dowVN === 2 || dowVN === 3,
    isThuToSat: dowVN === 4 || dowVN === 5 || dowVN === 6,
    isSunday: dowVN === 0,
    hasNextWeek,
    hasBeyondNextWeek
  };
}

app.post('/api/xin-off/create', requireAuth, async (req, res) => {
  try {
    const { riderId: bodyRiderId, riderName: bodyRiderName, ngayBatDau, ngayKetThuc, selectedDates, tongNgay, lyDo, hinhAnhBase64, isWeeklyNextWeek, isFullWeek, isSundayAfterLock } = req.body;
    const riderId = req.authAccess.role === 'RIDER' ? req.authAccess.id : String(bodyRiderId || '').trim();
    const riderName = req.authAccess.role === 'RIDER' ? req.authAccess.name : String(bodyRiderName || '').trim();
    if (!riderId) return res.status(400).json({ success: false, message: 'Thiếu mã Rider!' });

    const isDemoAcc = isDemoRiderId(riderId);
    const isOffPhepReq = Boolean(req.body?.isOffPhep || tachLoaiOffVaLyDoSach(lyDo).isOffPhep);

    // Chống lợi dụng chọn bừa OFF PHÉP để né cổng đăng ký tuần: Rider thật bắt buộc đính kèm ảnh chụp App Rider đã đăng ký phép!
    if (isOffPhepReq && !isDemoAcc && req.authAccess.role === 'RIDER') {
      if (String(hinhAnhBase64 || '').trim().length < 200) {
        return res.status(400).json({
          success: false,
          message: '⚠️ Đơn OFF PHÉP (Phép năm) bắt buộc đính kèm ảnh chụp màn hình App Rider đã đăng ký phép!'
        });
      }
    }

    // Cổng đăng ký lịch tuần sau: Acc giả Sandbox (999999) và đơn OFF PHÉP (đã ĐK trên App Rider) KHÔNG bị khóa bởi cổng tuần!
    if (isWeeklyNextWeek && !isDemoAcc && !isOffPhepReq && !kiemTraTrongKhungDangKyTuanSauVN()) {
      return res.status(403).json({
        success: false,
        message: '🔒 Cổng đăng ký lịch OFF tuần sau chỉ mở từ Thứ 5 đến hết Thứ 7 hằng tuần! Bạn vui lòng đợi tới ngày mở cổng đăng ký.'
      });
    }

    let sundayLateNotice = false;
    if (!isWeeklyNextWeek && !isFullWeek && !isOffPhepReq && req.authAccess.role === 'RIDER') {
      const dateScope = kiemTraNgayCoThuocTuanSauHoacXaHonVN(ngayBatDau, ngayKetThuc, selectedDates);
      if (!isDemoAcc) {
        if (dateScope.hasBeyondNextWeek) {
          return res.status(400).json({
            success: false,
            message: '⏳ Ngày bạn chọn vượt quá tuần sau. Bạn vui lòng đợi tới khung Thứ 5 → Thứ 7 trước tuần đó khi mở cổng đăng ký (hoặc chọn loại OFF PHÉP nếu đã ĐK trên App Rider)!'
          });
        }
        if (dateScope.hasNextWeek) {
          if (dateScope.isMonToWed) {
            return res.status(403).json({
              success: false,
              message: '🔒 Chưa tới ngày mở cổng đăng ký lịch OFF tuần sau (Thứ 5 → Thứ 7 hằng tuần). Bạn vui lòng đợi tới ngày mở cổng đăng ký (hoặc chọn OFF PHÉP nếu đã ĐK trên App Rider)!'
            });
          }
          if (dateScope.isThuToSat) {
            return res.status(400).json({
              success: false,
              redirectToNextWeek: true,
              message: '📅 Ngày bạn chọn thuộc tuần sau — Cổng đăng ký lịch OFF tuần sau đang MỞ (Thứ 5 → Thứ 7). Vui lòng đăng ký tại bảng "Đăng ký lịch tuần sau"!'
            });
          }
          if (dateScope.isSunday) {
            sundayLateNotice = true;
          }
        }
      } else if (isSundayAfterLock && dateScope.hasNextWeek) {
        sundayLateNotice = true;
      }
    }

    const { ngayNghiHienThi, totalDaysFinal, tongNgayText, hopLe: rawHopLe } = buildXinOffDateInfo(
      ngayBatDau, ngayKetThuc, selectedDates, tongNgay, Boolean(isFullWeek)
    );
    const hopLe = isOffPhepReq
      ? 'OFF Phép (Đã ĐK App)'
      : (sundayLateNotice ? 'Sau chốt CN (Liên hệ Phúc Anh)' : rawHopLe);

    // Xác thực chống tách đơn 1 ngày & kiểm tra trùng ngày/trùng slot phía Server (trùng ngày chỉ cảnh báo + xác nhận vẫn cho gửi!)
    const [allOffRows, riderPack] = await Promise.all([
      layDuLieuSheetXinOff(false).catch(() => []),
      fetchRiderDataCached(false).catch(() => null)
    ]);
    const rowsForRule = isDemoAcc
      ? [
          ...(allOffRows || []),
          ...(demoRiderSandbox.requests || []).map(r => [r.timestamp, r.riderId, r.riderName, r.ngayNghi, r.tongNgay, r.lyDo, r.hopLe, r.trangThai])
        ]
      : allOffRows;
    const checkRule = kiemTraHopLeVaChongLachLuatOff({
      allOffRows: rowsForRule,
      allRiders: riderPack?.data?.riders || [],
      riderId,
      ngayNghiHienThi,
      lyDo,
      isFullWeek: Boolean(isFullWeek),
      confirmDuplicate: Boolean(req.body?.confirmDuplicate)
    });
    if (!checkRule.ok) {
      return res.status(checkRule.status || 400).json({
        success: false,
        needDuplicateConfirm: Boolean(checkRule.needDuplicateConfirm),
        duplicateDates: checkRule.duplicateDates || [],
        duplicateDetails: checkRule.duplicateDetails || [],
        message: checkRule.message
      });
    }

    if (isDemoAcc) {
      const demoTs = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      const demoReqId = `DEMO_REQ_${Date.now()}`;
      const demoImg = String(hinhAnhBase64 || '').trim().slice(0, 49000);
      const newDemoReq = {
        rowIndex: demoRiderSandbox.nextRowIdx++,
        requestId: demoReqId,
        timestamp: demoTs,
        riderId,
        riderName,
        ngayNghi: ngayNghiHienThi,
        tongNgay: tongNgayText || `${totalDaysFinal} ngày`,
        lyDo: checkRule.finalLyDo,
        hopLe,
        trangThai: 'Chờ duyệt',
        hinhAnh: demoImg,
        lyDoTuChoi: '',
        nguoiDuyet: '',
        thoiGianXuLy: '',
        yeuCauBoSung: '',
        isDemo: true,
        fromUserSubmit: true
      };
      demoRiderSandbox.requests.push(newDemoReq);
      recordDemoSandboxEvent({
        category: 'XIN_OFF',
        title: isFullWeek ? `Đăng ký LÀM FULL (${ngayNghiHienThi})` : (isWeeklyNextWeek ? `Đăng ký OFF tuần sau (${ngayNghiHienThi})` : `Gửi đơn Xin OFF (${ngayNghiHienThi})`),
        summary: `${newDemoReq.tongNgay} • ${hopLe} • Lý do: ${checkRule.finalLyDo || '—'}${demoImg ? ' • Có ảnh minh chứng' : ''}`,
        payload: { requestId: demoReqId, rowIndex: newDemoReq.rowIndex, ngayNghi: ngayNghiHienThi, tongNgay: newDemoReq.tongNgay, hopLe, lyDo: checkRule.finalLyDo, isFullWeek: Boolean(isFullWeek) },
        imageBase64: demoImg,
        linkedRequestId: demoReqId
      });
      return res.json({
        success: true,
        requestId: demoReqId,
        message: sundayLateNotice
          ? '[CHẾ ĐỘ TEST DEMO] Đã gửi đơn thử nghiệm! Super Admin đã thấy đơn này trong Bảng Duyệt & Hộp Kiểm Thử (KHÔNG ghi lên Sheet thật).'
          : '[CHẾ ĐỘ TEST DEMO] Đã gửi đơn thử nghiệm! Super Admin có thể xem & duyệt thử ngay trong Bảng Duyệt OFF hoặc Hộp Kiểm Thử (KHÔNG ghi lên Sheet thật).'
      });
    }

    const safeImgBase64 = String(hinhAnhBase64 || '').trim();
    if (safeImgBase64.length > 49000) {
      return res.status(400).json({
        success: false,
        message: 'Ảnh minh chứng quá dung lượng cho phép của Google Sheets (> 49KB sau nén). Vui lòng chụp lại hoặc chọn ảnh nhẹ hơn!'
      });
    }

    await damBaoSheetXinOffDuCot();
    const timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const requestId = `REQ_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const newRow = [timestamp, riderId, riderName, ngayNghiHienThi, tongNgayText || `${totalDaysFinal} ngày`, checkRule.finalLyDo, hopLe, 'Chờ duyệt', safeImgBase64, '', requestId, '', '', ''];

    // Đưa vào hàng đợi ghi theo lô (gom tối đa 25 đơn / 2s = 1 lệnh Google Sheets -> chịu được 300 Rider tối Thứ 5 không lỗi 429!)
    pendingXinOffQueueRows.push({ requestId, row: newRow });
    xinOffCreateQueue.enqueue("'Sheet1'!A:N", newRow, { requestId });

    scheduleCoalescedAdminXinOffPush({
      riderLabel: `${riderName} (${riderId})`,
      title: isFullWeek ? '💪 Đăng ký làm FULL tuần sau' : (isWeeklyNextWeek ? '📅 Đăng ký lịch OFF tuần sau mới' : (sundayLateNotice ? '⚠️ Đơn OFF tuần sau (Sau chốt CN)' : '📋 Đơn đăng ký OFF mới cần duyệt')),
      body: isFullWeek
        ? `${riderName} (${riderId}) đăng ký làm FULL tuần sau (${ngayNghiHienThi})`
        : `${riderName} (${riderId}) xin nghỉ ${ngayNghiHienThi} (${totalDaysFinal} ngày)${sundayLateNotice ? ' — Sau chốt CN' : ''}`,
      url: '/'
    });

    res.json({
      success: true,
      requestId,
      message: isFullWeek
        ? 'Đã gửi đăng ký làm FULL tuần sau thành công!'
        : (isWeeklyNextWeek
            ? 'Đã gửi đăng ký lịch OFF tuần sau thành công!'
            : (sundayLateNotice
                ? 'Đã gửi đơn đăng ký OFF thành công! Lưu ý: Đã chốt xong lịch tuần sau, bạn vui lòng liên hệ Phúc Anh để được duyệt đơn.'
                : 'Gửi đơn đăng ký OFF thành công!'))
    });
  } catch (error) { res.status(500).json({ success: false, message: error.message }); }
});

// API MỚI: RIDER ĐỔI NGÀY OFF HOẶC HỦY OFF ĐI LÀM BÙ (CÓ KIỂM TRA SLOT TỰ ĐỘNG & CHỐNG TRÙNG)
app.post('/api/xin-off/doi-ngay', requireAuth, async (req, res) => {
  try {
    const { mode, ngayCu, ngayMoi, lyDo, riderId: bodyRiderId, riderName: bodyRiderName } = req.body || {};
    const riderId = req.authAccess.role === 'RIDER' ? req.authAccess.id : String(bodyRiderId || '').trim();
    const riderName = req.authAccess.role === 'RIDER' ? req.authAccess.name : String(bodyRiderName || '').trim();
    const modeKey = String(mode || 'DOI_NGAY').toUpperCase() === 'LAM_BU' ? 'LAM_BU' : 'DOI_NGAY';

    if (!riderId) return res.status(400).json({ success: false, message: 'Thiếu mã Rider!' });
    const oldDDMM = chuanHoaNgayDDMM(ngayCu);
    if (!oldDDMM) return res.status(400).json({ success: false, message: 'Vui lòng chọn ngày OFF cũ cần đổi/hủy!' });

    const newDDMM = modeKey === 'DOI_NGAY' ? chuanHoaNgayDDMM(ngayMoi) : '';
    if (modeKey === 'DOI_NGAY') {
      if (!newDDMM) return res.status(400).json({ success: false, message: 'Vui lòng chọn ngày OFF mới muốn đổi sang!' });
      if (newDDMM === oldDDMM) return res.status(400).json({ success: false, message: 'Ngày OFF mới phải khác ngày OFF cũ!' });
    }

    const lyDoClean = String(lyDo || '').trim();
    if (modeKey === 'DOI_NGAY' && lyDoClean.length < 3) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập rõ lý do xin đổi ngày OFF!' });
    }

    const isDemoAcc = isDemoRiderId(riderId);
    const [allOffRows, riderPack] = await Promise.all([
      layDuLieuSheetXinOff(false).catch(() => []),
      fetchRiderDataCached(false).catch(() => null)
    ]);
    const rowsSwapCheck = isDemoAcc
      ? [
          ...(allOffRows || []),
          ...(demoRiderSandbox.requests || []).map(r => [r.timestamp, r.riderId, r.riderName, r.ngayNghi, r.tongNgay, r.lyDo, r.hopLe, r.trangThai])
        ]
      : (allOffRows || []);
    if (!req.body?.confirmDuplicate) {
      const dupSwap = rowsSwapCheck.find(r => {
        if (String(r[1] || '').trim() !== String(riderId).trim()) return false;
        const stLow = String(r[7] || 'Chờ duyệt').toLowerCase();
        if (stLow.includes('từ chối')) return false;
        if (!stLow.includes('chờ') && !stLow.includes('bổ sung')) return false;
        const blob = `${r[3] || ''} ${r[5] || ''}`;
        return blob.includes(oldDDMM) && (blob.includes('ĐỔI NGÀY OFF') || blob.includes('LÀM BÙ') || blob.includes('HỦY OFF'));
      });
      if (dupSwap) {
        return res.status(409).json({
          success: false,
          needDuplicateConfirm: true,
          message: `⚠️ Bạn đã gửi 1 yêu cầu Đổi / Hủy cho ngày ${oldDDMM} đang ở trạng thái "${dupSwap[7] || 'Chờ duyệt'}"! Vui lòng kiểm tra mục Đơn của tôi để tránh chồng đơn.`
        });
      }
    }
    const allRiders = riderPack?.data?.riders || [];
    const meRider = allRiders.find(r => String(r.id || '').trim() === String(riderId).trim());

    // Kiểm tra xem ngày mới có bị trùng slot nhóm/phường không để gắn cảnh báo minh bạch cho FTE duyệt
    let conflictTag = '';
    if (modeKey === 'DOI_NGAY' && newDDMM) {
      const checkSlot = kiemTraHopLeVaChongLachLuatOff({
        allOffRows,
        allRiders,
        riderId,
        ngayNghiHienThi: newDDMM,
        lyDo: `[OFF] ${lyDoClean}`,
        isFullWeek: false
      });
      if (checkSlot && checkSlot.finalLyDo && checkSlot.finalLyDo.includes('[TRÙNG SLOT')) {
        const mTag = checkSlot.finalLyDo.match(/\[TRÙNG SLOT[^\]]*\]/);
        if (mTag) conflictTag = ' ' + mTag[0];
      }
    }

    const ngayNghiHienThi = modeKey === 'DOI_NGAY' ? newDDMM : `HỦY OFF (${oldDDMM})`;
    const tongNgayText = modeKey === 'DOI_NGAY' ? 'Đổi 1 ngày' : 'Làm bù 1 ngày';
    const hopLe = modeKey === 'DOI_NGAY' ? 'Đổi ngày OFF' : 'Đăng ký làm bù';
    const lyDoFinal = modeKey === 'DOI_NGAY'
      ? `[ĐỔI NGÀY OFF: Hủy ${oldDDMM} → Đổi sang ${newDDMM}] ${lyDoClean}${conflictTag}`
      : `[LÀM BÙ / HỦY OFF: ${oldDDMM}] ${lyDoClean || 'Đăng ký hủy ngày OFF để đi làm bù'}`;

    const timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const requestId = `${isDemoAcc ? 'DEMO_' : ''}SWAP_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;

    if (isDemoAcc) {
      const newSwapDemo = {
        rowIndex: demoRiderSandbox.nextRowIdx++,
        requestId,
        timestamp,
        riderId,
        riderName: riderName || meRider?.name || DEMO_RIDER_NAME,
        ngayNghi: ngayNghiHienThi,
        tongNgay: tongNgayText,
        lyDo: lyDoFinal,
        hopLe,
        trangThai: 'Chờ duyệt',
        hinhAnh: '',
        lyDoTuChoi: '',
        nguoiDuyet: '',
        thoiGianXuLy: '',
        yeuCauBoSung: '',
        isDemo: true,
        fromUserSubmit: true
      };
      demoRiderSandbox.requests.push(newSwapDemo);
      recordDemoSandboxEvent({
        category: 'DOI_NGAY',
        title: modeKey === 'DOI_NGAY' ? `Xin ĐỔI NGÀY OFF (${oldDDMM} → ${newDDMM})` : `Đăng ký HỦY OFF LÀM BÙ (${oldDDMM})`,
        summary: `Lý do: ${lyDoFinal}`,
        payload: { requestId, rowIndex: newSwapDemo.rowIndex, mode: modeKey, oldDDMM, newDDMM, hasConflict: Boolean(conflictTag), lyDo: lyDoFinal },
        linkedRequestId: requestId
      });
      return res.json({
        success: true,
        requestId,
        hasConflict: Boolean(conflictTag),
        message: modeKey === 'DOI_NGAY'
          ? `[CHẾ ĐỘ TEST DEMO] Đã gửi yêu cầu ĐỔI NGÀY OFF (${oldDDMM} → ${newDDMM})${conflictTag ? ' (Có trùng slot nhóm)' : ''} — Super Admin đã nhận được trong Bảng Duyệt & Hộp Kiểm Thử!`
          : `[CHẾ ĐỘ TEST DEMO] Đã gửi yêu cầu HỦY OFF ĐI LÀM BÙ ngày ${oldDDMM} — Super Admin đã nhận được trong Bảng Duyệt & Hộp Kiểm Thử!`
      });
    }

    await damBaoSheetXinOffDuCot();
    const finalName = riderName || meRider?.name || riderId;
    const newRow = [timestamp, riderId, finalName, ngayNghiHienThi, tongNgayText, lyDoFinal, hopLe, 'Chờ duyệt', '', '', requestId, '', '', ''];
    pendingXinOffQueueRows.push({ requestId, row: newRow });
    xinOffCreateQueue.enqueue("'Sheet1'!A:N", newRow, { requestId });

    scheduleCoalescedAdminXinOffPush({
      riderLabel: `${finalName} (${riderId})`,
      title: modeKey === 'DOI_NGAY' ? '🔄 Yêu cầu ĐỔI NGÀY OFF mới' : '💪 Rider đăng ký HỦY OFF đi làm bù',
      body: modeKey === 'DOI_NGAY'
        ? `${finalName} (${riderId}) xin đổi OFF từ ${oldDDMM} → ${newDDMM}${conflictTag ? ' (Trùng slot)' : ''}`
        : `${finalName} (${riderId}) xin hủy ngày OFF ${oldDDMM} để đi làm bù`,
      url: '/'
    });

    return res.json({
      success: true,
      requestId,
      hasConflict: Boolean(conflictTag),
      message: modeKey === 'DOI_NGAY'
        ? `Đã gửi yêu cầu ĐỔI NGÀY OFF (${oldDDMM} → ${newDDMM}) cho FTE duyệt!${conflictTag ? ' Lưu ý: Ngày mới đang có đồng nghiệp cùng nhóm nghỉ.' : ''}`
        : `Đã gửi đăng ký HỦY OFF ĐI LÀM BÙ ngày ${oldDDMM} cho FTE duyệt!`
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});


// HÀM TÁCH CHUỖI NGÀY NGHỈ (HỖ TRỢ "14/10", "22/12, 25/12", VÀ "14/10 đến 16/10" KỂ CẢ QUA NĂM MỚI)
function tachChuoiNgayNghi(ngayNghiStr) {
  if (!ngayNghiStr) return [];
  const raw = String(ngayNghiStr).trim();
  const result = [];
  const year = new Date().getFullYear();

  const segments = raw.split(/[,;]+/).map(s => s.trim()).filter(Boolean);
  segments.forEach(seg => {
    if (seg.includes(' đến ')) {
      const parts = seg.split(' đến ').map(s => s.trim());
      const [d1, m1] = (parts[0] || '').split(/[\/\-]/).map(Number);
      const [d2, m2] = (parts[1] || '').split(/[\/\-]/).map(Number);
      if (!d1 || !m1 || !d2 || !m2) {
        const norm = chuanHoaNgayDDMM(parts[0]);
        if (norm) result.push(norm);
        return;
      }
      const start = new Date(year, m1 - 1, d1);
      const endYear = m2 < m1 ? year + 1 : year;
      const end = new Date(endYear, m2 - 1, d2);
      for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
        result.push(`${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`);
      }
    } else {
      const norm = chuanHoaNgayDDMM(seg);
      if (norm) result.push(norm);
    }
  });

  return [...new Set(result)];
}

// Tách đúng loại OFF thực sự ([OFF], [OFF DELI], [OFF PICK], [OFF PHÉP]) ngay cả khi hệ thống đã gắn tag cảnh báo [TRÙNG SLOT: ...] / [VƯỢT 1 NGÀY/TUẦN: ...] phía trước
function tachLoaiOffVaLyDoSach(lyDoGoc) {
  const raw = String(lyDoGoc || '').trim();
  let loaiOff = 'OFF';
  let foundType = false;
  const tagMatches = [...raw.matchAll(/\[([^\]]+)\]/g)];
  for (const m of tagMatches) {
    const tag = String(m[1] || '').trim();
    const up = tag.toUpperCase();
    if (up.includes('TRÙNG SLOT') || up.includes('VƯỢT 1 NGÀY') || up.includes('ĐÃ TÁCH ĐƠN') || up.startsWith('XIN NGHỈ')) {
      continue;
    }
    if (up === 'OFF' || up.startsWith('OFF ') || up.startsWith('OFF_') || up.includes('PHÉP') || up.includes('PHEP') || up.includes('DELI') || up.includes('PICK') || up.includes('FULL')) {
      loaiOff = tag;
      foundType = true;
      break;
    }
  }
  const lyDoClean = raw
    .replace(/\[(?:TRÙNG SLOT|VƯỢT 1 NGÀY|LÀM FULL|OFF[^\]]*)\b[^\]]*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const isOffPhep = loaiOff.toUpperCase().includes('PHÉP') || loaiOff.toUpperCase().includes('PHEP');
  const giaTriOffThuong = isOffPhep ? 'OFF' : (foundType ? loaiOff : 'OFF');
  return { loaiOffTuyChon: loaiOff, isOffPhep, giaTriOffThuong, lyDoThucSu: lyDoClean || raw };
}

// API MỚI: Rider bổ sung thêm thông tin / ảnh minh chứng cho đơn bị yêu cầu bổ sung (CHỐNG IDOR + MUTEX + GHI LOG)
app.post('/api/xin-off/supplement', requireAuth, async (req, res) => {
  try {
    const out = await withWriteLock('XIN_OFF', async () => {
      if (xinOffCreateQueue.size() > 0) await xinOffCreateQueue.flushAll();
      const { rowIndex, requestId, noiDungBoSung, hinhAnhBase64, newNgayNghi, newTongNgay } = req.body || {};
      const noiDungClean = String(noiDungBoSung || '').trim();
      const safeImgBase64 = String(hinhAnhBase64 || '').trim();
      const cleanNewNgay = String(newNgayNghi || '').trim().slice(0, 80);
      const cleanNewTong = String(newTongNgay || '').trim().slice(0, 30);

      if (!noiDungClean && !safeImgBase64 && !cleanNewNgay) {
        return { status: 400, body: { success: false, message: 'Vui lòng nhập nội dung bổ sung, chọn ngày OFF mới hoặc tải lên ảnh minh chứng!' } };
      }
      if (safeImgBase64.length > 49000) {
        return { status: 400, body: { success: false, message: 'Ảnh minh chứng quá dung lượng cho phép của Google Sheets (> 49KB sau nén). Vui lòng chọn ảnh nhẹ hơn!' } };
      }

      const nowTs = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

      if (isDemoRiderId(req.authAccess.id)) {
        const targetDemo = demoRiderSandbox.requests.find(r =>
          (requestId && String(r.requestId) === String(requestId)) ||
          Number(r.rowIndex) === Number(rowIndex)
        );
        if (!targetDemo) return { status: 404, body: { success: false, message: '[DEMO] Không tìm thấy đơn mẫu cần bổ sung!' } };
        const prevReq = String(targetDemo.yeuCauBoSung || '').trim();
        const prevFte = chuanHoaChuoiTenFte(targetDemo.nguoiDuyet || '');
        const oldDemoNgay = String(targetDemo.ngayNghi || '').trim();
        let dateChangeTag = '';
        if (cleanNewNgay && cleanNewNgay !== oldDemoNgay) {
          targetDemo.ngayNghi = cleanNewNgay;
          if (cleanNewTong) targetDemo.tongNgay = cleanNewTong;
          dateChangeTag = `[Đổi ngày OFF: ${oldDemoNgay} ➔ ${cleanNewNgay}]`;
          targetDemo.lyDo = `${targetDemo.lyDo || ''} | ${dateChangeTag}`.trim();
        }
        if (noiDungClean) {
          targetDemo.lyDo = `${targetDemo.lyDo || ''} | [Bổ sung]: ${noiDungClean}`.trim();
        }
        if (safeImgBase64) targetDemo.hinhAnh = safeImgBase64;
        targetDemo.trangThai = 'Chờ duyệt';
        targetDemo.isDemo = true;
        targetDemo.fromUserSubmit = true;
        const riderSummaryParts = [];
        if (dateChangeTag) riderSummaryParts.push(dateChangeTag);
        if (noiDungClean) riderSummaryParts.push(noiDungClean);
        if (safeImgBase64) riderSummaryParts.push('[Có ảnh mới]');
        targetDemo.yeuCauBoSung = `[ĐÃ BỔ SUNG ${nowTs}] ${prevReq ? `YC(${prevFte || 'FTE'}): ${prevReq} ➔ ` : ''}Rider bổ sung: ${riderSummaryParts.join(' ') || '(Đã cập nhật)'}`;
        recordDemoSandboxEvent({
          category: 'BO_SUNG',
          title: dateChangeTag
            ? `Đổi ngày OFF theo yêu cầu bổ sung (${oldDemoNgay} ➔ ${cleanNewNgay})`
            : `Bổ sung thông tin / minh chứng (${targetDemo.ngayNghi})`,
          summary: `${riderSummaryParts.join(' • ') || '(Gửi ảnh minh chứng)'}`,
          payload: { requestId: targetDemo.requestId, rowIndex: targetDemo.rowIndex, oldNgayNghi: oldDemoNgay, ngayNghi: targetDemo.ngayNghi, noiDungBoSung: noiDungClean },
          imageBase64: safeImgBase64,
          linkedRequestId: targetDemo.requestId
        });
        return {
          status: 200,
          body: {
            success: true,
            isDemo: true,
            requestId: targetDemo.requestId,
            ngayNghi: targetDemo.ngayNghi,
            message: dateChangeTag
              ? `[CHẾ ĐỘ TEST DEMO] Đã đổi ngày OFF (${oldDemoNgay} ➔ ${cleanNewNgay}) & gửi bổ sung! Super Admin đã thấy ngay trong Bảng Duyệt & Hộp Kiểm Thử.`
              : '[CHẾ ĐỘ TEST DEMO] Đã gửi thông tin bổ sung! Super Admin đã thấy cập nhật trong Bảng Duyệt & Hộp Kiểm Thử.'
          }
        };
      }

      await damBaoSheetXinOffDuCot();
      let parsedRowIdx = parseInt(rowIndex, 10) || -1;
      const existingRows = await layDuLieuSheetXinOff(true);
      if (requestId) {
        const byReqIdx = existingRows.findIndex(r => String(r[10] || '').trim() === String(requestId).trim());
        if (byReqIdx !== -1) parsedRowIdx = byReqIdx + 2;
      }
      if (!parsedRowIdx || parsedRowIdx < 2) {
        return { status: 400, body: { success: false, message: 'Không tìm thấy đơn cần bổ sung thông tin!' } };
      }

      const existingRow = existingRows[parsedRowIdx - 2];
      if (!existingRow) {
        return { status: 404, body: { success: false, message: 'Không tìm thấy dữ liệu đơn xin nghỉ này!' } };
      }

      const ownerId = String(existingRow[1] || '').trim();
      const riderName = String(existingRow[2] || req.authAccess.name || '').trim();
      const ngayNghiStr = String(existingRow[3] || '').trim();
      const oldLyDo = String(existingRow[5] || '').trim();
      const currentStatus = String(existingRow[7] || 'Chờ duyệt').trim().toLowerCase();
      const keptReqId = String(existingRow[10] || requestId || `REQ_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`).trim();
      const prevFte = chuanHoaChuoiTenFte(existingRow[11] || '');
      const prevYeuCau = String(existingRow[13] || '').trim();

      if (req.authAccess.role === 'RIDER') {
        if (ownerId !== String(req.authAccess.id).trim()) {
          return { status: 403, body: { success: false, message: 'Bạn không có quyền bổ sung đơn của Rider khác!' } };
        }
        if (!currentStatus.includes('bổ sung') && !currentStatus.includes('chờ')) {
          return { status: 403, body: { success: false, message: 'Đơn này đã kết thúc duyệt, không thể bổ sung thêm thông tin!' } };
        }
      }

      const isDateChanged = Boolean(cleanNewNgay && cleanNewNgay !== ngayNghiStr);
      const finalNgayNghi = isDateChanged ? cleanNewNgay : ngayNghiStr;
      const finalTongNgay = isDateChanged
        ? (cleanNewTong || `${Math.max(1, tachChuoiNgayNghi(cleanNewNgay).length)} ngày`)
        : String(existingRow[4] || '').trim();
      const dateChangeNote = isDateChanged ? `[Đổi ngày OFF: ${ngayNghiStr} ➔ ${cleanNewNgay}]` : '';

      let updatedLyDo = oldLyDo;
      if (dateChangeNote) {
        updatedLyDo = updatedLyDo ? `${updatedLyDo} | ${dateChangeNote}` : dateChangeNote;
      }
      if (noiDungClean) {
        updatedLyDo = updatedLyDo ? `${updatedLyDo} | [Bổ sung]: ${noiDungClean}` : `[Bổ sung]: ${noiDungClean}`;
      }
      const updatedImg = safeImgBase64 || existingRow[8] || '';
      const riderReplyParts = [];
      if (dateChangeNote) riderReplyParts.push(dateChangeNote);
      if (noiDungClean) riderReplyParts.push(noiDungClean);
      if (safeImgBase64) riderReplyParts.push('[Có ảnh mới]');
      const updatedYeuCauNote = `[ĐÃ BỔ SUNG ${nowTs}] ${prevYeuCau ? `YC(${prevFte || 'FTE'}): ${prevYeuCau} ➔ ` : ''}Rider bổ sung: ${riderReplyParts.join(' ') || '(Đã tải lên ảnh minh chứng mới)'}`;

      const batchUpdates = [
        { range: `'Sheet1'!F${parsedRowIdx}`, values: [[updatedLyDo]] },
        { range: `'Sheet1'!H${parsedRowIdx}`, values: [['Chờ duyệt']] },
        { range: `'Sheet1'!I${parsedRowIdx}`, values: [[updatedImg]] },
        { range: `'Sheet1'!K${parsedRowIdx}`, values: [[keptReqId]] },
        { range: `'Sheet1'!N${parsedRowIdx}`, values: [[updatedYeuCauNote]] }
      ];
      if (isDateChanged) {
        batchUpdates.unshift(
          { range: `'Sheet1'!D${parsedRowIdx}`, values: [[finalNgayNghi]] },
          { range: `'Sheet1'!E${parsedRowIdx}`, values: [[finalTongNgay]] }
        );
      }

      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SPREADSHEET_XIN_OFF_ID,
        requestBody: {
          valueInputOption: 'RAW',
          data: batchUpdates
        }
      });

      xoaCacheXinOff();

      const { loaiOffTuyChon } = tachLoaiOffVaLyDoSach(updatedLyDo);
      await ghiLogDuyetPhep([[
        nowTs,
        keptReqId,
        ownerId,
        riderName,
        finalNgayNghi,
        'Rider đã bổ sung',
        riderName,
        `${noiDungClean || '(Đã tải lên ảnh minh chứng mới)'}${safeImgBase64 ? ' [Có ảnh mới]' : ''}`,
        loaiOffTuyChon || 'OFF'
      ]]);

      scheduleCoalescedAdminXinOffPush({
        riderLabel: `${riderName} (${ownerId})`,
        title: isDateChanged ? '🔁 Rider đã đổi ngày OFF theo yêu cầu bổ sung' : '📝 Rider đã bổ sung thông tin đơn OFF',
        body: isDateChanged
          ? `${riderName} (${ownerId}) vừa đổi ngày OFF từ ${ngayNghiStr} ➔ ${finalNgayNghi}${noiDungClean ? `: ${noiDungClean}` : ''} (chờ duyệt lại).`
          : `${riderName} (${ownerId}) vừa bổ sung thông tin cho đơn nghỉ ngày ${ngayNghiStr}${noiDungClean ? `: ${noiDungClean}` : ' (đã đính kèm ảnh mới)'}.`,
        url: '/'
      });

      return {
        status: 200,
        body: {
          success: true,
          requestId: keptReqId,
          ngayNghi: finalNgayNghi,
          tongNgay: finalTongNgay,
          message: isDateChanged
            ? `✅ Đã đổi ngày xin nghỉ từ ${ngayNghiStr} ➔ ${finalNgayNghi} và gửi lại trạng thái Chờ duyệt cho Điều phối!`
            : 'Đã gửi bổ sung thông tin thành công! Đơn đã chuyển lại trạng thái Chờ duyệt cho Điều phối.'
        }
      };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// API: Trạng thái đồng bộ ngầm các đơn OFF đã duyệt lên TỔNG QUAN RD & Ops 1-2 (< 1ms từ RAM)
app.get('/api/xin-off/sync-status', requireMenuView('lichOff'), (req, res) => {
  res.json({ success: true, ...offSheetSyncEngine.getStatus() });
});

// API: Đẩy Trạng thái (Duyệt / Từ chối / Yêu cầu bổ sung) đơn lẻ (CHỈ NGƯỜI CÓ QUYỀN SỬA LỊCH OFF + MUTEX CHỐNG DUYỆT TRÙNG + LOG FTE CHỈ TÊN)
app.post('/api/xin-off/update-status', requireMenuEdit('lichOff'), async (req, res) => {
  try {
    const out = await withWriteLock('XIN_OFF', async () => {
    if (xinOffCreateQueue.size() > 0) await xinOffCreateQueue.flushAll();
    await damBaoSheetXinOffDuCot();
    const { rowIndex: rawRowIndex, requestId, newStatus, nguoiDuyet, lyDoTuChoi, yeuCauBoSung, noiDungBoSung, yeuCauAnh, yeuCauDoiNgay, ngayGoiYDoi } = req.body;
    const fteName = layTenFteTuSession(req, nguoiDuyet);
    const lyDoTuChoiClean = (lyDoTuChoi || '').toString().trim();
    let rawBoSung = (yeuCauBoSung || noiDungBoSung || '').toString().trim();
    const cleanGoiYDoi = String(ngayGoiYDoi || '').trim().slice(0, 120);
    if (yeuCauDoiNgay && rawBoSung) {
      if (!rawBoSung.includes('[YÊU CẦU ĐỔI NGÀY OFF]')) {
        rawBoSung = `[YÊU CẦU ĐỔI NGÀY OFF] ${rawBoSung}`;
      }
      if (cleanGoiYDoi && !rawBoSung.includes(cleanGoiYDoi)) {
        rawBoSung = `${rawBoSung} (Ngày gợi ý còn trống: ${cleanGoiYDoi})`;
      }
    }
    const yeuCauBoSungClean = (yeuCauAnh && rawBoSung && !/(ảnh|hình|minh chứng|chụp)/i.test(rawBoSung))
      ? `${rawBoSung} (Cần đính kèm ảnh minh chứng)`
      : rawBoSung;

    if (!['Đã duyệt', 'Từ chối', 'Yêu cầu bổ sung'].includes(newStatus)) {
      return { status: 400, body: { success: false, message: 'Trạng thái cập nhật không hợp lệ!' } };
    }
    if (newStatus === 'Yêu cầu bổ sung' && yeuCauBoSungClean.length < 2) {
      return { status: 400, body: { success: false, message: 'Vui lòng nhập nội dung cần Rider bổ sung thêm thông tin!' } };
    }

    let rowIndex = parseInt(rawRowIndex, 10) || -1;

    // XỬ LÝ TỨC THÌ (< 5ms) ĐƠN CỦA ACC DEMO (999999) CHỈ DÀNH CHO SUPER ADMIN — TUYỆT ĐỐI KHÔNG GHI LÊN GOOGLE SHEETS THẬT!
    if (rowIndex >= 99000 || String(requestId || '').trim().startsWith('DEMO_')) {
      if (!req.authAccess || req.authAccess.role !== 'SUPER_ADMIN') {
        return { status: 403, body: { success: false, message: 'Chỉ Super Admin mới được duyệt thử đơn của Acc Demo!' } };
      }
      return processDemoRequestAction({
        rowIndex,
        requestId: String(requestId || '').trim(),
        newStatus,
        fteName,
        lyDoTuChoi: lyDoTuChoiClean,
        yeuCauBoSung: yeuCauBoSungClean
      });
    }

    let preloadedRowData = null;

    // TỐI ƯU TỐC ĐỘ DUYỆT ĐƠN SIÊU NHANH:
    // 1) Đọc trực tiếp 1 dòng duy nhất tại rowIndex (~1KB, ~110ms) thay vì tải cả bảng A2:N (2-3MB ảnh minh chứng)!
    // 2) Chỉ quét cột K (K2:K ~3KB, không tải ảnh!) nếu dòng bị dịch chuyển hoặc thiếu rowIndex.
    if (rowIndex >= 2) {
      const fastRowRes = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_XIN_OFF_ID,
        range: `'Sheet1'!A${rowIndex}:N${rowIndex}`
      });
      const candRow = (fastRowRes.data.values && fastRowRes.data.values[0]) ? fastRowRes.data.values[0] : [];
      if (!requestId || String(candRow[10] || '').trim() === String(requestId).trim()) {
        preloadedRowData = candRow;
      }
    }

    if (!preloadedRowData && requestId) {
      const colKRes = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_XIN_OFF_ID,
        range: "'Sheet1'!K2:K"
      });
      const colKRows = colKRes.data.values || [];
      const foundByReq = colKRows.findIndex(r => String(r[0] || '').trim() === String(requestId).trim());
      if (foundByReq !== -1) {
        rowIndex = foundByReq + 2;
      } else {
        // Nếu đơn vẫn đang kẹt trong pendingXinOffQueueRows (RAM), tự động ghi bổ sung ngay lên Sheet1 thay vì duyệt nhầm dòng trống!
        const pIdx = pendingXinOffQueueRows.findIndex(p => p.requestId === String(requestId).trim());
        if (pIdx !== -1) {
          const rescuedRow = [...pendingXinOffQueueRows[pIdx].row];
          while (rescuedRow.length < 14) rescuedRow.push('');
          if (String(rescuedRow[8] || '').length > 49000) rescuedRow[8] = '';
          await sheets.spreadsheets.values.append({
            spreadsheetId: SPREADSHEET_XIN_OFF_ID,
            range: "'Sheet1'!A:N",
            valueInputOption: 'RAW',
            requestBody: { values: [rescuedRow] }
          });
          pendingXinOffQueueRows.splice(pIdx, 1);
          xoaCacheXinOff();
          const reReadK = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_XIN_OFF_ID, range: "'Sheet1'!K2:K" });
          const rKRows = reReadK.data.values || [];
          const hitNew = rKRows.findIndex(r => String(r[0] || '').trim() === String(requestId).trim());
          if (hitNew !== -1) rowIndex = hitNew + 2;
        }
      }
    }
    if (rowIndex < 2) return { status: 400, body: { success: false, message: 'Thiếu vị trí dòng đơn cần xử lý!' } };

    let rowData = preloadedRowData;
    if (!rowData) {
      const resRow = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_XIN_OFF_ID, range: `'Sheet1'!A${rowIndex}:N${rowIndex}` });
      rowData = (resRow.data.values && resRow.data.values[0]) ? resRow.data.values[0] : [];
    }
    const thoiGianGui = (rowData[0] || '').toString().trim();
    const riderId = (rowData[1] || '').toString().trim();
    const riderName = (rowData[2] || '').toString().trim();
    const ngayNghiStr = (rowData[3] || '').toString().trim();
    const lyDoGoc = (rowData[5] || '').toString().trim();
    const checkBaoTruoc = (rowData[6] || '').toString().trim();
    const reqIdFinal = (rowData[10] || requestId || '').toString().trim();

    // CHẶN TUYỆT ĐỐI GHI "Đã duyệt" LÊN DÒNG TRỐNG (lỗi gốc khiến đơn không điền được lên TỔNG QUAN RD & Ops 1-2!)
    if (!riderId || !ngayNghiStr) {
      return {
        status: 404,
        body: {
          success: false,
          message: `Không tìm thấy dữ liệu hợp lệ tại dòng #${rowIndex} trên Google Sheet XIN_OFF (dòng trống hoặc đơn chưa ghi được do ảnh lỗi). Hãy tải lại danh sách hoặc kiểm tra lại đơn!`
        }
      };
    }

    // PHÂN QUYỀN QUẢN QUẬN FTE (CHẾ ĐỘ KHÓA CỨNG STRICT): chặn duyệt đơn của Rider ngoài quận được giao
    try {
      const fteRole = String(req.authAccess?.role || '').toUpperCase();
      const dScope = req.authAccess?.permissions?._districtScope;
      const assignedDists = (fteRole !== 'SUPER_ADMIN' && dScope && dScope.strict === true && Array.isArray(dScope.districts) && dScope.districts.length > 0)
        ? dScope.districts.map(x => chuanHoaQuanPerf(x))
        : [];
      if (assignedDists.length > 0) {
        const rPackScope = await fetchRiderDataCached(false).catch(() => null);
        const rdMatch = (rPackScope?.data?.riders || []).find(r => String(r.id || '').trim() === riderId);
        const rdQuan = rdMatch ? chuanHoaQuanPerf(rdMatch.quanDeli || rdMatch.quanPick || '') : '';
        if (rdQuan && !assignedDists.includes(rdQuan)) {
          return {
            status: 403,
            body: {
              success: false,
              message: `🔒 Tài khoản của bạn được phân quyền quản quận [${dScope.districts.join(', ')}] — không có quyền duyệt đơn của Rider thuộc ${rdQuan}!`
            }
          };
        }
      }
    } catch (e) {}

    const curStatusLower = String(rowData[7] || 'Chờ duyệt').trim().toLowerCase();
    if (curStatusLower === String(newStatus || '').trim().toLowerCase() && newStatus !== 'Yêu cầu bổ sung') {
      xoaCacheXinOff();
      return { status: 200, body: { success: true, rowIndex, requestId: reqIdFinal, newStatus: rowData[7], message: `Đơn này đã ở trạng thái [${rowData[7]}] trước đó rồi!` } };
    }

    const nowActionTs = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const batchUpdates = [
      { range: `'Sheet1'!H${rowIndex}`, values: [[newStatus]] },
      { range: `'Sheet1'!J${rowIndex}`, values: [[newStatus === 'Từ chối' ? lyDoTuChoiClean : '']] },
      { range: `'Sheet1'!L${rowIndex}`, values: [[fteName]] },
      { range: `'Sheet1'!M${rowIndex}`, values: [[nowActionTs]] }
    ];
    if (newStatus === 'Yêu cầu bổ sung') {
      batchUpdates.push({ range: `'Sheet1'!N${rowIndex}`, values: [[yeuCauBoSungClean]] });
    }

    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: SPREADSHEET_XIN_OFF_ID,
      requestBody: {
        valueInputOption: 'RAW',
        data: batchUpdates
      }
    });
    xoaCacheXinOff();

    const { loaiOffTuyChon, lyDoThucSu: lyDoLogClean } = tachLoaiOffVaLyDoSach(lyDoGoc);
    const isFullReqLog = ngayNghiStr.toUpperCase().startsWith('FULL') || lyDoGoc.toUpperCase().includes('[LÀM FULL]');
    const loaiDonAudit = isFullReqLog ? 'LÀM FULL' : (loaiOffTuyChon || 'OFF');
    const auditNote = newStatus === 'Từ chối'
      ? (lyDoTuChoiClean || '—')
      : (newStatus === 'Yêu cầu bổ sung' ? yeuCauBoSungClean : (lyDoLogClean || '—'));
    const auditLogEntry = [
      nowActionTs,
      reqIdFinal,
      riderId,
      riderName,
      ngayNghiStr,
      newStatus,
      fteName,
      auditNote,
      loaiDonAudit
    ];

    let syncMessage = newStatus === 'Từ chối'
      ? (lyDoTuChoiClean ? `Đã từ chối đơn của ${riderName} (Lí do: ${lyDoTuChoiClean}) • Người xử lý: ${fteName}!` : `Đã từ chối đơn của ${riderName} • Người xử lý: ${fteName}!`)
      : (newStatus === 'Yêu cầu bổ sung'
          ? `Đã gửi yêu cầu bổ sung thông tin cho ${riderName} • Người yêu cầu: ${fteName}!`
          : `Đã cập nhật trạng thái đơn • Người duyệt: ${fteName}!`);

    let syncJobId = null;
    if (newStatus === 'Đã duyệt' && riderId && ngayNghiStr) {
      const mDoiNgay = lyDoGoc.match(/\[ĐỔI NGÀY OFF:\s*Hủy\s*(\d{1,2}\/\d{1,2})\s*(?:→|->)\s*Đổi sang\s*(\d{1,2}\/\d{1,2})\]/i);
      const mLamBu = lyDoGoc.match(/\[LÀM BÙ\s*\/\s*HỦY OFF:\s*(\d{1,2}\/\d{1,2})\]/i);
      const isFullReq = isFullReqLog;

      if (mDoiNgay || mLamBu) {
        const oldOffDate = chuanHoaNgayDDMM(mDoiNgay ? mDoiNgay[1] : mLamBu[1]);
        const newOffDate = mDoiNgay ? chuanHoaNgayDDMM(mDoiNgay[2]) : '';
        const swapPayload = [];
        if (oldOffDate) swapPayload.push({ id: riderId, ten: riderName, dates: [oldOffDate], loaiOff: '' }); // Xóa ngày OFF cũ trên cả 2 Sheet
        if (newOffDate) swapPayload.push({ id: riderId, ten: riderName, dates: [newOffDate], loaiOff: 'OFF' });

        let caRider = '—', diaBanRider = '—';
        const rdRamList = cachedRiderDataResponse && Array.isArray(cachedRiderDataResponse.riders) ? cachedRiderDataResponse.riders : null;
        const rdRam = rdRamList ? rdRamList.find(r => String(r.id || '').trim() === riderId) : null;
        if (rdRam) {
          caRider = String(rdRam.ca || '—').trim() || '—';
          const qDeli = String(rdRam.quanDeli || '').trim();
          diaBanRider = qDeli ? `${qDeli} (P.${String(rdRam.phuongDeli || '').trim() || '-'})` : (String(rdRam.quanPick || '').trim() || '—');
        }

        const logDesc = mDoiNgay ? `Đổi OFF: Hủy ${oldOffDate} → ${newOffDate}` : `Hủy OFF / Làm bù (${oldOffDate})`;
        const logType = mDoiNgay ? 'Đổi ngày OFF' : 'Hủy OFF đi làm bù';
        const logRow = [[nowActionTs, ngayNghiStr, riderId, riderName, caRider, diaBanRider, logDesc, mDoiNgay ? 1 : 0, lyDoLogClean || '—', fteName, logType]];

        // Cập nhật RAM ngay lập tức (< 1ms) & đưa 2 Sheet nặng vào hàng đợi gộp batch chống treo 30s
        applyOffOverlayToRiderCache(swapPayload);
        syncJobId = offSheetSyncEngine.enqueue({
          label: `${riderName} (${logDesc})`,
          riderPayloads: swapPayload,
          luuOffRows: logRow,
          auditLogRows: [auditLogEntry]
        });

        syncMessage = mDoiNgay
          ? `Đã duyệt ĐỔI OFF (Hủy ${oldOffDate} → ${newOffDate}) cho ${riderName} • Đang tự động điền 2 Sheet (${fteName})!`
          : `Đã duyệt HỦY OFF (${oldOffDate}) đi làm bù cho ${riderName} • Đang tự động cập nhật 2 Sheet (${fteName})!`;
      } else if (isFullReq) {
        const matchLoaiFull = lyDoGoc.match(/^\[(.*?)\]\s*(.*)$/);
        const lyDoFull = matchLoaiFull ? matchLoaiFull[2].trim() : lyDoGoc;
        let caFull = '—', diaBanFull = '—';
        const rdRamListF = cachedRiderDataResponse && Array.isArray(cachedRiderDataResponse.riders) ? cachedRiderDataResponse.riders : null;
        const rdRamF = rdRamListF ? rdRamListF.find(r => String(r.id || '').trim() === riderId) : null;
        if (rdRamF) {
          caFull = String(rdRamF.ca || '—').trim() || '—';
          const qDeliF = String(rdRamF.quanDeli || '').trim();
          diaBanFull = qDeliF ? `${qDeliF} (P.${String(rdRamF.phuongDeli || '').trim() || '-'})` : (String(rdRamF.quanPick || '').trim() || '—');
        }
        applyFullOverlayToRiderCache([{
          riderId,
          riderName,
          ca: caFull,
          diaBan: diaBanFull,
          ngayNghiStr,
          lyDo: lyDoFull || 'Đăng ký làm FULL tuần',
          nguoiDuyet: fteName,
          thoiGian: nowActionTs
        }]);
        syncMessage = `Đã duyệt đăng ký LÀM FULL TUẦN (${ngayNghiStr}) cho ${riderName} (${fteName}) & đã ghi nhận Log FULL!`;
        const logRow = [[nowActionTs, ngayNghiStr, riderId, riderName, caFull, diaBanFull, `LÀM FULL (${ngayNghiStr})`, 0, lyDoFull || '—', fteName, 'Duyệt đăng ký làm FULL']];
        syncJobId = offSheetSyncEngine.enqueue({
          label: `${riderName} (LÀM FULL)`,
          riderPayloads: [],
          luuOffRows: logRow,
          auditLogRows: [auditLogEntry]
        });
      } else {
        const datesList = tachChuoiNgayNghi(ngayNghiStr);
        const { isOffPhep, giaTriOffThuong, lyDoThucSu } = tachLoaiOffVaLyDoSach(lyDoGoc);

        const nowVN = getTodayVNDateObj();
        const refSubmitDate = parseRefDateFromTimestampVN(thoiGianGui);
        const todayDDMM = `${String(nowVN.getDate()).padStart(2, '0')}/${String(nowVN.getMonth() + 1).padStart(2, '0')}`;
        const isFlagDx = checkBaoTruoc.toLowerCase().includes('đột xuất') || checkBaoTruoc.toLowerCase().includes('trong tuần') || checkBaoTruoc.toLowerCase().includes('gấp') || checkBaoTruoc.toLowerCase().includes('trong ngày');

        // Tách riêng các ngày nằm trong tuần hiện tại (tuần gửi đơn) -> điền 'OFF đột xuất', các ngày tuần sau -> điền loại thường
        const datesDotXuat = [];
        const datesThuong = [];
        datesList.forEach(dStr => {
          const inSubmitWeek = kiemTraNgayDDMMTrongTuanCuaMoc(dStr, refSubmitDate);
          const isSameDay = dStr === todayDDMM || (thoiGianGui && thoiGianGui.includes(dStr));
          if (inSubmitWeek || isSameDay || (isFlagDx && datesList.length === 1)) {
            datesDotXuat.push(dStr);
          } else {
            datesThuong.push(dStr);
          }
        });

        let caRider = '—', diaBanRider = '—', tuanLamViecStr = 'Tuần hiện tại';
        try {
          // Lấy Ca & Địa bàn trực tiếp từ RAM cache (0ms, KHÔNG gọi lại Google Sheets!)
          const rdRamList = cachedRiderDataResponse && Array.isArray(cachedRiderDataResponse.riders) ? cachedRiderDataResponse.riders : null;
          const rdRam = rdRamList ? rdRamList.find(r => String(r.id || '').trim() === riderId) : null;
          if (rdRam) {
            caRider = String(rdRam.ca || '—').trim() || '—';
            const qDeli = String(rdRam.quanDeli || '').trim();
            diaBanRider = qDeli ? `${qDeli} (P.${String(rdRam.phuongDeli || '').trim() || '-'})` : (String(rdRam.quanPick || '').trim() || '—');
          }
          if (datesList[0]) {
            const firstDt = ddmmToDateWithRef(datesList[0], refSubmitDate) || nowVN;
            const phamVi = getPhamViNgayTrongTuan(firstDt);
            tuanLamViecStr = `Tuần: ${phamVi.tuNgay.substring(0, 5)} - ${phamVi.denNgay.substring(0, 5)}`;
          }
        } catch (eInfo) {}

        const riderPayload = [];
        if (datesDotXuat.length > 0) {
          riderPayload.push({ id: riderId, ten: riderName, dates: datesDotXuat, loaiOff: 'OFF đột xuất', loaiChiTiet: isOffPhep ? 'OFF PHÉP' : 'OFF đột xuất', lyDo: lyDoThucSu, nguoiDuyet: fteName, thoiGian: nowActionTs, ghiChu: `Duyệt đơn: ${lyDoThucSu}` });
        }
        if (datesThuong.length > 0) {
          riderPayload.push({ id: riderId, ten: riderName, dates: datesThuong, loaiOff: giaTriOffThuong, loaiChiTiet: isOffPhep ? 'OFF PHÉP' : (giaTriOffThuong === 'OFF' ? 'OFF Tuần' : giaTriOffThuong), lyDo: lyDoThucSu, nguoiDuyet: fteName, thoiGian: nowActionTs, ghiChu: `Duyệt đơn: ${lyDoThucSu}` });
        }

        const logRow = [];
        if (datesDotXuat.length > 0) {
          logRow.push([nowActionTs, tuanLamViecStr, riderId, riderName, caRider, diaBanRider, `OFF đột xuất (${datesDotXuat.join(', ')})`, datesDotXuat.length, lyDoThucSu || '—', fteName, 'OFF đột xuất']);
        }
        if (datesThuong.length > 0) {
          const loaiGhiLog = isOffPhep ? 'OFF PHÉP' : giaTriOffThuong;
          logRow.push([nowActionTs, tuanLamViecStr, riderId, riderName, caRider, diaBanRider, `${loaiGhiLog} (${datesThuong.join(', ')})`, datesThuong.length, lyDoThucSu || '—', fteName, 'Duyệt đơn xin OFF']);
        }

        // 1) Áp RAM overlay ngay lập tức (< 1ms) để Ma trận OFF & Hồ sơ Rider thấy chữ OFF tức thì
        // 2) Đưa 4 tác vụ điền Sheet vào hàng đợi gộp batch chạy ngầm (không bắt Admin ngồi chờ 30s Google tính lại 176 công thức BYCOL+OFFSET!)
        applyOffOverlayToRiderCache(riderPayload);
        syncJobId = offSheetSyncEngine.enqueue({
          label: `${riderName} (${datesList.join(', ')})`,
          riderPayloads: riderPayload,
          luuOffRows: logRow,
          auditLogRows: [auditLogEntry]
        });

        const nhanThongBao = datesDotXuat.length > 0 && datesThuong.length > 0
          ? `OFF đột xuất (${datesDotXuat.join(', ')}) & ${giaTriOffThuong} (${datesThuong.join(', ')})`
          : (datesDotXuat.length > 0 ? 'OFF đột xuất' : giaTriOffThuong);

        syncMessage = `Đã duyệt [${nhanThongBao}] (${datesList.join(', ')}) cho ${riderName} (${fteName}) — Đang tự động điền lên TỔNG QUAN RD & Ops 1-2!`;
      }
    } else {
      // Từ chối / Yêu cầu bổ sung: đẩy log vào hàng đợi ngầm để phản hồi tức thì < 0.8s
      syncJobId = offSheetSyncEngine.enqueue({
        label: `${riderName} (${newStatus})`,
        riderPayloads: [],
        luuOffRows: [],
        auditLogRows: [auditLogEntry]
      });
    }

    // Báo tên FTE duyệt / từ chối / yêu cầu bổ sung về cho Rider qua Web Push (CHỈ TÊN, KHÔNG GHI VAI TRÒ)
    const pushPayload = newStatus === 'Đã duyệt'
      ? {
          title: '✅ Đơn xin OFF đã được DUYỆT',
          body: `Đơn nghỉ ngày ${ngayNghiStr} của bạn đã được ${fteName} DUYỆT.`,
          url: '/'
        }
      : (newStatus === 'Từ chối'
          ? {
              title: '❌ Đơn xin OFF bị TỪ CHỐI',
              body: lyDoTuChoiClean
                ? `Đơn nghỉ ngày ${ngayNghiStr} của bạn bị ${fteName} TỪ CHỐI. Lí do: ${lyDoTuChoiClean}`
                : `Đơn nghỉ ngày ${ngayNghiStr} của bạn bị ${fteName} TỪ CHỐI.`,
              url: '/'
            }
          : {
              title: '📝 Đơn xin OFF cần BỔ SUNG THÔNG TIN',
              body: `${fteName} yêu cầu bổ sung thông tin cho đơn nghỉ ngày ${ngayNghiStr}: ${yeuCauBoSungClean}`,
              url: '/'
            });
    guiThongBaoPushHaiChieu('RIDER', riderId, pushPayload);

    // Xóa cache thêm 1 lần ở cuối sau khi tất cả Sheet đã ghi xong để chống tuyệt đối request nền cũ làm sống lại đơn đã duyệt
    xoaCacheXinOff();
    xoaCacheBkDaGan();
    return { status: 200, body: { success: true, rowIndex, requestId: reqIdFinal, newStatus, nguoiDuyet: fteName, thoiGianXuLy: nowActionTs, syncJobId, syncStatus: 'QUEUED', message: syncMessage } };
    });
    res.status(out.status).json(out.body);
  } catch (error) { res.status(500).json({ success: false, message: error.message }); }
});

// API MỚI: DUYỆT TỔNG HÀNG LOẠT CHO TỪNG NHÓM (CHỈ NGƯỜI CÓ QUYỀN SỬA LỊCH OFF + MUTEX CHỐNG DUYỆT TRÙNG + LOG FTE CHỈ TÊN)
app.post('/api/xin-off/approve-batch', requireMenuEdit('lichOff'), async (req, res) => {
  try {
    const out = await withWriteLock('XIN_OFF', async () => {
    if (xinOffCreateQueue.size() > 0) await xinOffCreateQueue.flushAll();
    await damBaoSheetXinOffDuCot();
    const { rowIndices, newStatus, nguoiDuyet, groupName } = req.body;
    const statusTarget = newStatus || 'Đã duyệt';
    const fteName = layTenFteTuSession(req, nguoiDuyet);

    if (!Array.isArray(rowIndices) || rowIndices.length === 0) {
      return { status: 400, body: { success: false, message: 'Không có đơn nào để duyệt!' } };
    }

    const rowIdxSet = new Set(rowIndices.map(n => parseInt(n, 10)).filter(n => n >= 2));

    const [resAllOff, resRdInfo] = await Promise.all([
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_XIN_OFF_ID, range: "'Sheet1'!A2:N" }),
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_TONG_QUAN_ID, range: "'TỔNG QUAN RD'!M3:W" })
    ]);

    const allRows = resAllOff.data.values || [];
    const rdRows = resRdInfo.data.values || [];
    const rdMap = {};
    rdRows.forEach(r => {
      const id = (r[3] || '').toString().trim();
      if (!id) return;
      const qDeli = (r[8] || '').toString().trim();
      rdMap[id] = {
        ca: (r[2] || '—').toString().trim(),
        diaBan: qDeli ? `${qDeli} (P.${(r[9] || '').toString().trim() || '-'})` : (r[5] || '—')
      };
    });

    const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const todayDDMM = `${String(nowVN.getDate()).padStart(2, '0')}/${String(nowVN.getMonth() + 1).padStart(2, '0')}`;
    const timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

    const statusUpdates = [];
    const riderPayloads = [];
    const fullOverlayEntries = [];
    const logRows = [];
    const auditLogRows = [];
    const pushTargets = [];

    allRows.forEach((rowData, i) => {
      const sheetRowNum = i + 2;
      if (!rowIdxSet.has(sheetRowNum)) return;

      const curStatus = (rowData[7] || 'Chờ duyệt').toString().trim().toLowerCase();
      if (!curStatus.includes('chờ') || curStatus.includes('bổ sung')) return; // Chống duyệt trùng & không duyệt nhầm đơn đang chờ bổ sung

      const thoiGianGui = (rowData[0] || '').toString().trim();
      const riderId = (rowData[1] || '').toString().trim();
      const riderName = (rowData[2] || '').toString().trim();
      const ngayNghiStr = (rowData[3] || '').toString().trim();
      const lyDoGoc = (rowData[5] || '').toString().trim();
      const checkBaoTruoc = (rowData[6] || '').toString().trim();
      const reqIdRow = (rowData[10] || '').toString().trim();

      statusUpdates.push(
        { range: `'Sheet1'!H${sheetRowNum}`, values: [[statusTarget]] },
        { range: `'Sheet1'!L${sheetRowNum}`, values: [[fteName]] },
        { range: `'Sheet1'!M${sheetRowNum}`, values: [[timestamp]] }
      );

      pushTargets.push({ riderId, ngayNghiStr });

      const { loaiOffTuyChon: batchLoaiOff, lyDoThucSu: batchLyDoClean } = tachLoaiOffVaLyDoSach(lyDoGoc);
      const isFullBatch = ngayNghiStr.toUpperCase().startsWith('FULL') || lyDoGoc.toUpperCase().includes('[LÀM FULL]');
      auditLogRows.push([
        timestamp,
        reqIdRow,
        riderId,
        riderName,
        ngayNghiStr,
        statusTarget,
        fteName,
        groupName ? `[Duyệt tổng ${groupName}] ${batchLyDoClean || '—'}` : (batchLyDoClean || '—'),
        isFullBatch ? 'LÀM FULL' : (batchLoaiOff || 'OFF')
      ]);

      if (statusTarget === 'Đã duyệt' && riderId && ngayNghiStr) {
        const isFullReq = isFullBatch;
        if (isFullReq) {
          const infoRd = rdMap[riderId] || { ca: '—', diaBan: '—' };
          const matchLoaiF = lyDoGoc.match(/^\[(.*?)\]\s*(.*)$/);
          const lyDoF = matchLoaiF ? matchLoaiF[2].trim() : lyDoGoc;
          fullOverlayEntries.push({
            riderId,
            riderName,
            ca: infoRd.ca,
            diaBan: infoRd.diaBan,
            ngayNghiStr,
            lyDo: lyDoF || 'Đăng ký làm FULL tuần',
            nguoiDuyet: fteName,
            thoiGian: timestamp
          });
          logRows.push([
            timestamp, ngayNghiStr, riderId, riderName, infoRd.ca, infoRd.diaBan,
            `LÀM FULL (${ngayNghiStr})`, 0, lyDoF || '—', fteName,
            groupName ? `Duyệt tổng nhóm (${groupName})` : 'Duyệt tổng tuần sau'
          ]);
          return;
        }

        const datesList = tachChuoiNgayNghi(ngayNghiStr);

        if (datesList.length === 0) return;

        const { isOffPhep, giaTriOffThuong, lyDoThucSu } = tachLoaiOffVaLyDoSach(lyDoGoc);

        const refSubmitDate = parseRefDateFromTimestampVN(thoiGianGui);
        const isFlagDx = checkBaoTruoc.toLowerCase().includes('đột xuất') || checkBaoTruoc.toLowerCase().includes('trong tuần') || checkBaoTruoc.toLowerCase().includes('gấp') || checkBaoTruoc.toLowerCase().includes('trong ngày');

        const datesDotXuat = [];
        const datesThuong = [];
        datesList.forEach(dStr => {
          const inSubmitWeek = kiemTraNgayDDMMTrongTuanCuaMoc(dStr, refSubmitDate);
          const isSameDay = dStr === todayDDMM || (thoiGianGui && thoiGianGui.includes(dStr));
          if (inSubmitWeek || isSameDay || (isFlagDx && datesList.length === 1)) {
            datesDotXuat.push(dStr);
          } else {
            datesThuong.push(dStr);
          }
        });

        let tuanLamViecStr = 'Tuần sau';
        if (datesList[0]) {
          const firstDt = ddmmToDateWithRef(datesList[0], refSubmitDate) || nowVN;
          const phamVi = getPhamViNgayTrongTuan(firstDt);
          tuanLamViecStr = `Tuần: ${phamVi.tuNgay.substring(0, 5)} - ${phamVi.denNgay.substring(0, 5)}`;
        }

        const infoRd = rdMap[riderId] || { ca: '—', diaBan: '—' };
        if (datesDotXuat.length > 0) {
          riderPayloads.push({
            id: riderId,
            ten: riderName,
            dates: datesDotXuat,
            loaiOff: 'OFF đột xuất',
            loaiChiTiet: isOffPhep ? 'OFF PHÉP' : 'OFF đột xuất',
            lyDo: lyDoThucSu || 'Duyệt tổng',
            nguoiDuyet: fteName,
            thoiGian: timestamp,
            ghiChu: lyDoThucSu || 'Duyệt tổng'
          });
          logRows.push([
            timestamp,
            tuanLamViecStr,
            riderId,
            riderName,
            infoRd.ca,
            infoRd.diaBan,
            `OFF đột xuất (${datesDotXuat.join(', ')})`,
            datesDotXuat.length,
            lyDoThucSu || '—',
            fteName,
            groupName ? `OFF đột xuất (${groupName})` : 'OFF đột xuất'
          ]);
        }
        if (datesThuong.length > 0) {
          riderPayloads.push({
            id: riderId,
            ten: riderName,
            dates: datesThuong,
            loaiOff: giaTriOffThuong,
            loaiChiTiet: isOffPhep ? 'OFF PHÉP' : (giaTriOffThuong === 'OFF' ? 'OFF Tuần' : giaTriOffThuong),
            lyDo: lyDoThucSu || 'Duyệt tổng tuần sau',
            nguoiDuyet: fteName,
            thoiGian: timestamp,
            ghiChu: lyDoThucSu || 'Duyệt tổng tuần sau'
          });
          logRows.push([
            timestamp,
            tuanLamViecStr,
            riderId,
            riderName,
            infoRd.ca,
            infoRd.diaBan,
            `${isOffPhep ? 'OFF PHÉP' : giaTriOffThuong} (${datesThuong.join(', ')})`,
            datesThuong.length,
            lyDoThucSu || '—',
            fteName,
            groupName ? `Duyệt tổng nhóm (${groupName})` : 'Duyệt tổng tuần sau'
          ]);
        }
      }
    });

    if (pushTargets.length === 0) {
      return { status: 200, body: { success: false, message: 'Các đơn này đã được xử lý hoặc đang chờ bổ sung thông tin!' } };
    }

    // 1. Cập nhật hàng loạt cột H, L, M trên DUYỆT OFF RIDER KV2
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: SPREADSHEET_XIN_OFF_ID,
      requestBody: { valueInputOption: 'RAW', data: statusUpdates }
    });
    xoaCacheXinOff();

    // 2. Cập nhật RAM tức thì + Đưa đồng bộ 2 Sheet (TỔNG QUAN RD + Ops 1-2 + LƯU ĐIỀN OFF + LOG_DUYET_PHEP) vào hàng đợi gộp batch chạy ngầm (< 1s phản hồi!)
    let syncJobId = null;
    if (statusTarget === 'Đã duyệt' && riderPayloads.length > 0) {
      applyOffOverlayToRiderCache(riderPayloads);
    }
    if (statusTarget === 'Đã duyệt' && fullOverlayEntries.length > 0) {
      applyFullOverlayToRiderCache(fullOverlayEntries);
    }
    syncJobId = offSheetSyncEngine.enqueue({
      label: `Duyệt tổng ${pushTargets.length} đơn${groupName ? ` (${groupName})` : ''}`,
      riderPayloads: statusTarget === 'Đã duyệt' ? riderPayloads : [],
      luuOffRows: statusTarget === 'Đã duyệt' ? logRows : [],
      auditLogRows
    });

    // Xóa cache xin OFF ngay để chống tuyệt đối đơn đã duyệt hiện lại
    xoaCacheXinOff();
    xoaCacheBkDaGan();

    // 3. Gửi thông báo Push theo lô song song có giới hạn concurrency — BÁO TÊN FTE DUYỆT / TỪ CHỐI VỀ CHO RIDER
    guiThongBaoPushHangLoatRiders(
      pushTargets.map(t => ({
        riderId: t.riderId,
        payload: {
          title: statusTarget === 'Đã duyệt' ? '✅ Đơn xin OFF tuần sau đã được DUYỆT' : '❌ Đơn xin OFF bị TỪ CHỐI',
          body: statusTarget === 'Đã duyệt'
            ? `Đơn nghỉ ngày ${t.ngayNghiStr} của bạn đã được ${fteName} DUYỆT.`
            : `Đơn nghỉ ngày ${t.ngayNghiStr} của bạn bị ${fteName} TỪ CHỐI.`,
          url: '/'
        }
      }))
    );

    return {
      status: 200,
      body: {
        success: true,
        approvedCount: pushTargets.length,
        nguoiDuyet: fteName,
        syncJobId,
        syncStatus: 'QUEUED',
        message: `Đã ${statusTarget.toUpperCase()} tổng ${pushTargets.length} đơn${groupName ? ` của nhóm [${groupName}]` : ''} bởi ${fteName} — Đang tự động điền đồng bộ lên TỔNG QUAN RD & Ops 1-2!`
      }
    };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error('Lỗi duyệt tổng theo nhóm:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// 5. API: Đọc Sheet DATA XẾP TUYẾN LẤY HÀNG (Cache 5 phút + Pre-Gzip ETag + singleflight)
let cachedTuyenPickBkPack = null;
let lastTuyenPickBkTime = 0;
let tuyenPickBkInFlight = null;

app.get('/api/tuyen-pick-bk', requireStaff, async (req, res) => {
  try {
    const force = req.query.force === '1';
    if (!force && cachedTuyenPickBkPack && (Date.now() - lastTuyenPickBkTime < 300000)) {
      return sendJsonPack(req, res, cachedTuyenPickBkPack);
    }
    if (!force && tuyenPickBkInFlight) {
      const sharedPack = await tuyenPickBkInFlight;
      return sendJsonPack(req, res, sharedPack);
    }

    const computeJob = (async () => {
    const SPREADSHEET_PICK_ID = '1ebwePJj2LDsNXpWYQAREAnVIIfKUICVFvsaLqhjdZC0';
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_PICK_ID });
    const sheet0 = meta.data.sheets.find(s => s.properties.sheetId === 0);
    if (!sheet0) throw new Error("Không tìm thấy Tab dữ liệu (gid=0) trong file!");
    const resSheet = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_PICK_ID,
      range: `'${sheet0.properties.title}'!A1:Z`
    });
    const pack = buildJsonPack({ success: true, data: resSheet.data.values || [] });
    cachedTuyenPickBkPack = pack;
    lastTuyenPickBkTime = Date.now();
    return pack;
    })().finally(() => {
      tuyenPickBkInFlight = null;
    });
    if (!force) tuyenPickBkInFlight = computeJob;
    const finalPack = await computeJob;
    return sendJsonPack(req, res, finalPack);
  } catch (error) {
    if (cachedTuyenPickBkPack) return sendJsonPack(req, res, cachedTuyenPickBkPack);
    res.status(500).json({ success: false, message: error.message });
  }
});

// ================= API BẢNG ĐIỀU KHIỂN HIỆU SUẤT RIDER (FILE PERFORMANCE KV2) =================
const SPREADSHEET_PERF_HISTORY_ID = process.env.SPREADSHEET_PERF_HISTORY_ID || '1FFrfqPzepRreRIVlZ_-iGC2aRsJV6MQOhvzrNngOJfg';
let cachePerfHistory = { ts: 0, data: null, pack: null };
let perfHistoryInFlight = null;

function parsePerfDateKey(str) {
  const s = (str || '').toString().trim();
  const m = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (!m) return null;
  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const y = m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
  if (isNaN(d) || isNaN(mo) || isNaN(y)) return null;
  const pad = (n) => String(n).padStart(2, '0');
  const dateObj = new Date(y, mo - 1, d);
  const dow = dateObj.getDay();
  const diffMon = d - dow + (dow === 0 ? -6 : 1);
  const mon = new Date(y, mo - 1, diffMon);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  return {
    dateStr: `${pad(d)}/${pad(mo)}/${y}`,
    iso: `${y}-${pad(mo)}-${pad(d)}`,
    monthKey: `${pad(mo)}/${y}`,
    monthSort: `${y}-${pad(mo)}`,
    weekKey: `${mon.getFullYear()}-${pad(mon.getMonth() + 1)}-${pad(mon.getDate())}`,
    weekLabel: `${pad(mon.getDate())}/${pad(mon.getMonth() + 1)} - ${pad(sun.getDate())}/${pad(sun.getMonth() + 1)}/${sun.getFullYear()}`
  };
}

// 1. Lấy toàn bộ danh sách Rider (tab PERFORMANCE) + lịch sử ASSIGN / OH / SCR theo ngày (Pre-Gzip + ETag 304 + singleflight)
app.get('/api/performance-history', requireMenuView('performance'), async (req, res) => {
  try {
    const force = req.query.force === '1';
    if (!force && cachePerfHistory.data && (Date.now() - cachePerfHistory.ts) < 60 * 1000) {
      if (!cachePerfHistory.pack) cachePerfHistory.pack = buildJsonPack(cachePerfHistory.data);
      return sendJsonPack(req, res, cachePerfHistory.pack);
    }
    if (!force && perfHistoryInFlight) {
      const sharedPack = await perfHistoryInFlight;
      return sendJsonPack(req, res, sharedPack);
    }

    const computeJob = (async () => {
    const [resPerfTab, resFilterTab] = await Promise.all([
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_PERF_HISTORY_ID,
        range: "'PERFORMANCE'!A1:E"
      }),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_PERF_HISTORY_ID,
        range: "'FILTER DATA'!A1:ZZ"
      })
    ]);

    const perfRows = resPerfTab.data.values || [];
    const filterRows = resFilterTab.data.values || [];

    // Đọc danh sách Rider KV2 từ tab PERFORMANCE (Row 3 trở đi: A=COT, B=ID, C=HỌ TÊN, D=QUẬN DELI, E=PHƯỜNG DELI)
    const roster = [];
    const rosterIdSet = new Set();
    for (let i = 2; i < perfRows.length; i++) {
      const r = perfRows[i] || [];
      const id = (r[1] || '').toString().trim();
      const name = (r[2] || '').toString().trim();
      if (!id && !name) continue;
      if (rosterIdSet.has(id)) continue;
      rosterIdSet.add(id);
      roster.push({
        cot: (r[0] || '').toString().trim() || 'COT 1',
        id,
        name,
        quan: (r[3] || '').toString().trim() || 'Chưa phân quận',
        phuong: (r[4] || '').toString().trim() || '—',
        daily: {}
      });
    }

    // Dò các cụm 3 cột ngày (ASSIGN / OH / SCR) từ Row 1 & Row 2 của tab FILTER DATA (bắt đầu từ cột H = index 7)
    const rowDateHeaders = filterRows[0] || [];
    const rowSubHeaders = filterRows[1] || [];
    const dateColumns = []; // [{ dateInfo, colAssign, colOh, colScr }]
    const seenDates = new Set();

    for (let c = 7; c < Math.max(rowDateHeaders.length, rowSubHeaders.length); c++) {
      const sub = (rowSubHeaders[c] || '').toString().trim().toUpperCase();
      if (sub === 'ASSIGN') {
        const parsed = parsePerfDateKey(rowDateHeaders[c]);
        if (parsed && !seenDates.has(parsed.dateStr)) {
          seenDates.add(parsed.dateStr);
          dateColumns.push({
            ...parsed,
            colAssign: c,
            colOh: c + 1,
            colScr: c + 2
          });
        }
      }
    }

    // Map dữ liệu theo ID từ tab FILTER DATA (F=ID index 5, G=TÊN index 6)
    const dailyByRiderId = {};
    for (let r = 2; r < filterRows.length; r++) {
      const row = filterRows[r] || [];
      const id = (row[5] || '').toString().trim();
      if (!id) continue;

      const mapDaily = {};
      dateColumns.forEach(dc => {
        const assign = parseInt(String(row[dc.colAssign] || '0').replace(/[^\d-]/g, ''), 10) || 0;
        const oh = parseInt(String(row[dc.colOh] || '0').replace(/[^\d-]/g, ''), 10) || 0;
        if (assign > 0 || oh > 0) {
          mapDaily[dc.dateStr] = { a: assign, o: oh };
        }
      });
      dailyByRiderId[id] = mapDaily;
    }

    // Gắn dữ liệu ngày vào từng Rider trong danh sách KV2
    roster.forEach(rd => {
      rd.daily = dailyByRiderId[rd.id] || {};
    });

    // Sắp xếp danh sách ngày / tuần / tháng mới nhất lên đầu
    const datesMeta = dateColumns
      .map(d => ({
        dateStr: d.dateStr,
        iso: d.iso,
        monthKey: d.monthKey,
        monthSort: d.monthSort,
        weekKey: d.weekKey,
        weekLabel: d.weekLabel
      }))
      .sort((a, b) => b.iso.localeCompare(a.iso));

    const payload = {
      success: true,
      lastUpdate: new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false }),
      dates: datesMeta,
      riders: roster
    };

    const pack = buildJsonPack(payload);
    cachePerfHistory = { ts: Date.now(), data: payload, pack };
    return pack;
    })().finally(() => {
      perfHistoryInFlight = null;
    });
    if (!force) perfHistoryInFlight = computeJob;
    const finalPack = await computeJob;
    return sendJsonPack(req, res, finalPack);
  } catch (err) {
    console.error('Lỗi tải Performance History:', err.message);
    if (cachePerfHistory.pack) return sendJsonPack(req, res, cachePerfHistory.pack);
    return res.status(500).json({ success: false, message: 'Lỗi đọc file PERFORMANCE KV2: ' + err.message });
  }
});

// ================= 2. API ĐỐI SOÁT BẤT THƯỜNG VẬN HÀNH (CHUẨN KHỚP NGÀY QUÉT + HỖ TRỢ LỌC NGÀY CŨ!) =================
let cachedOpsAnomalies = { ts: 0, data: null, targetDDMM: '' };

function chuanHoaThamSoNgayDoiSoat(rawDate, vnNowParts) {
  const todayDDMM = vnNowParts.ngayVN.substring(0, 5);
  const todayIso = vnNowParts.isoDay;
  const s = String(rawDate || '').trim();
  if (!s) return { targetDDMM: todayDDMM, targetIso: todayIso, isViewingToday: true };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    const y = m[1], mo = String(parseInt(m[2], 10)).padStart(2, '0'), d = String(parseInt(m[3], 10)).padStart(2, '0');
    const ddmm = `${d}/${mo}`;
    return { targetDDMM: ddmm, targetIso: `${y}-${mo}-${d}`, isViewingToday: ddmm === todayDDMM };
  }
  m = s.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (m) {
    const d = String(parseInt(m[1], 10)).padStart(2, '0');
    const mo = String(parseInt(m[2], 10)).padStart(2, '0');
    const y = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : String(vnNowParts.year);
    const ddmm = `${d}/${mo}`;
    return { targetDDMM: ddmm, targetIso: `${y}-${mo}-${d}`, isViewingToday: ddmm === todayDDMM };
  }
  return { targetDDMM: todayDDMM, targetIso: todayIso, isViewingToday: true };
}

async function computeOpsAnomaliesData(force = false, rawTargetDate = '') {
  const vnNowAnom = getNowVNParts();
  const todayDDMM = vnNowAnom.ngayVN.substring(0, 5);
  const { targetDDMM, targetIso, isViewingToday } = chuanHoaThamSoNgayDoiSoat(rawTargetDate, vnNowAnom);

  if (!force && isViewingToday && cachedOpsAnomalies.data && cachedOpsAnomalies.targetDDMM === targetDDMM && (Date.now() - cachedOpsAnomalies.ts < 20000)) {
    return cachedOpsAnomalies.data;
  }

  const nowMins = vnNowAnom.hour * 60 + vnNowAnom.minute;
  const nowVNTime = `${String(vnNowAnom.hour).padStart(2, '0')}:${String(vnNowAnom.minute).padStart(2, '0')}`;
  const goldenWindow = isViewingToday ? (nowMins >= (17 * 60 + 35) ? 'COT2' : (nowMins >= (13 * 60 + 35) ? 'COT1' : 'NORMAL')) : 'HISTORY';

  // 1. Lấy danh sách Rider + lịch OFF đúng ngày targetDDMM
  const rPack = await fetchRiderDataCached(false).catch(() => null);
  const allRiders = rPack?.data?.riders || [];
  const dateHeaders = rPack?.data?.dateHeaders || [];
  const targetHeaderObj = dateHeaders.find(dh => chuanHoaNgayDDMM(dh.date) === targetDDMM);
  const targetKey = targetHeaderObj ? targetHeaderObj.date : targetDDMM;

  // 2. Xác định ngày thực tế của dữ liệu đơn hàng đang nằm trên Sheet Performance Live (CHỐNG BÁO SAI KHI QUA 00:00!)
  const perf = lastValidPerformanceResponse || null;
  const perfRiderMap = {};
  if (perf) {
    [...(perf.caSangList || []), ...(perf.caChieuList || [])].forEach(r => {
      perfRiderMap[String(r.id).trim()] = r;
    });
  }

  // Kiểm tra ngày quét thực tế của toàn bộ đơn trong RAM
  const dateFreqCheck = new Map();
  let totalOrdersMatchingTargetDate = 0;
  Object.values(cachedPerfOrdersByRider || {}).forEach(arr => {
    if (!Array.isArray(arr)) return;
    arr.forEach(o => {
      const sd = String(o.scanDateDDMM || '').trim();
      if (sd) {
        dateFreqCheck.set(sd, (dateFreqCheck.get(sd) || 0) + 1);
        if (sd === targetDDMM) totalOrdersMatchingTargetDate++;
      }
    });
  });
  let perfDataDateDDMM = (perf && perf.dataDateDDMM) || '';
  if (dateFreqCheck.size > 0) {
    perfDataDateDDMM = Array.from(dateFreqCheck.entries()).sort((a, b) => b[1] - a[1])[0][0];
  }
  const hasAnyDatedOrders = dateFreqCheck.size > 0;
  const isPerfDateMismatch = Boolean(perfDataDateDDMM && perfDataDateDDMM !== targetDDMM && totalOrdersMatchingTargetDate === 0);
  const mismatchMessage = isPerfDateMismatch
    ? `Dữ liệu đơn quét trên Sheet Performance hiện đang là của ngày ${perfDataDateDDMM} (chưa có đơn quét nào mang ngày ${targetDDMM}). Hệ thống đã tự động chặn đối soát chéo sai ngày để KHÔNG báo oan BK sai tuyến & OFF sai lịch!`
    : '';

  // Helper lọc đơn hàng CHỈ LẤY CÁC ĐƠN QUÉT ĐÚNG NGÀY targetDDMM
  const layDonQuetDungNgay = (rId) => {
    const rawList = Array.isArray(cachedPerfOrdersByRider[rId]) ? cachedPerfOrdersByRider[rId] : [];
    if (rawList.length === 0) return [];
    if (!hasAnyDatedOrders) {
      return isPerfDateMismatch ? [] : rawList;
    }
    return rawList.filter(o => {
      const sd = String(o.scanDateDDMM || '').trim();
      if (sd) return sd === targetDDMM;
      return perfDataDateDDMM === targetDDMM;
    });
  };

  // 3. Đối soát 1: Rider đang có lịch OFF ngày targetDDMM trên TỔNG QUAN RD nhưng VẪN PHÁT SINH QUÉT HÀNG ĐÚNG NGÀY targetDDMM!
  const offButScanned = [];
  if (!isPerfDateMismatch) {
    allRiders.forEach(rd => {
      const rId = String(rd.id || '').trim();
      if (!rId || isDemoRiderId(rId)) return;
      const schedTarget = String((rd.dailySchedule && (rd.dailySchedule[targetKey] || rd.dailySchedule[targetDDMM])) || '').trim();
      if (!schedTarget.toLowerCase().includes('off')) return;

      const datedOrders = layDonQuetDungNgay(rId);
      const pInfo = perfRiderMap[rId];
      // Chỉ tính khi có đơn thực sự quét đúng ngày targetDDMM (hoặc toàn bộ bảng Performance đúng ngày targetDDMM)
      const assignedExact = datedOrders.length > 0
        ? datedOrders.length
        : ((!hasAnyDatedOrders || perfDataDateDDMM === targetDDMM) && pInfo ? (pInfo.assigned || 0) : 0);

      if (assignedExact > 0) {
        const delivCnt = datedOrders.length > 0 ? datedOrders.filter(x => x.statusBucket === 'DELIVERED').length : (pInfo?.delivered || 0);
        const ingCnt = datedOrders.length > 0 ? datedOrders.filter(x => x.statusBucket === 'DELIVERING').length : (pInfo?.delivering || 0);
        const ohCnt = datedOrders.length > 0 ? datedOrders.filter(x => x.statusBucket === 'ON_HOLD').length : (pInfo?.onHold || 0);
        offButScanned.push({
          id: rId,
          name: rd.name || pInfo?.name || rId,
          ca: rd.ca || pInfo?.ca || 'COT 1',
          quanGiao: rd.quanDeli || pInfo?.quanGiao || '—',
          offType: schedTarget,
          scanDateDDMM: targetDDMM,
          assigned: assignedExact,
          delivered: delivCnt,
          delivering: ingCnt,
          onHold: ohCnt
        });
      }
    });
  }
  offButScanned.sort((a, b) => b.assigned - a.assigned);

  // 4. Đối soát 2: Backup đã được xếp tuyến DELI đúng ngày targetDDMM trên KV2 DELI
  const SPREADSHEET_BACKUP_ID = '1S9kl-xKSygGsjQeQOUZD_7o42gBE34psk6lXFje57xw';
  let bkRows = cachedBkSheetRows.DELI.rows;
  if (force || !bkRows || (Date.now() - cachedBkSheetRows.DELI.ts > 20000)) {
    try {
      const respBk = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_BACKUP_ID,
        range: "'KV2 DELI'!A2:H"
      });
      bkRows = respBk.data.values || [];
      cachedBkSheetRows.DELI = { ts: Date.now(), rows: bkRows };
    } catch (e) {
      bkRows = bkRows || [];
    }
  }

  const assignedBkMap = {};
  (bkRows || []).forEach(r => {
    const rNgay = String(r[0] || '').trim();
    const idGoc = String(r[1] || '').trim();
    const tenGoc = String(r[2] || '').trim();
    const tuyenGan = String(r[3] || '').trim();
    const idBk = String(r[4] || '').trim();
    const tenBk = String(r[5] || '').trim();
    if (!khopNgayBackup(rNgay, targetDDMM) || !idBk) return;
    if (idGoc === 'HỦY GÁN' || tuyenGan === 'HỦY GÁN') {
      delete assignedBkMap[idBk];
      return;
    }
    if (!assignedBkMap[idBk]) {
      assignedBkMap[idBk] = { id: idBk, name: tenBk || idBk, routes: [], items: [] };
    }
    const label = tuyenGan || tenGoc || idGoc;
    if (label && !assignedBkMap[idBk].routes.includes(label)) assignedBkMap[idBk].routes.push(label);
    assignedBkMap[idBk].items.push({ idGoc, tenGoc, tuyenGan });
  });

  const riderById = {};
  allRiders.forEach(r => { riderById[String(r.id || '').trim()] = r; });

  const tachTokenPhuongSrv = (str) => {
    const raw = String(str || '')
      .toLowerCase()
      .replace(/\([^)]*\)/g, '')
      .split(/[,;/|+]+/)
      .map(s => {
        const c = s.replace(/^(?:phường|phuong|p\.?|f\.?|xã|xa)\s*/i, '').trim();
        if (!c || c === '-' || c === '—' || c.includes('backup') || c === 'bk') return '';
        return /^\d+$/.test(c) ? String(parseInt(c, 10)) : boDauChuanServer(c);
      })
      .filter(Boolean);
    const expanded = [];
    for (const tok of raw) {
      if (/^[a-z]$/.test(tok) && expanded.length > 0) {
        const mPrev = expanded[expanded.length - 1].match(/^(.+?)\s+[a-z]$/);
        if (mPrev) { expanded.push(`${mPrev[1]} ${tok}`); continue; }
      }
      expanded.push(tok);
    }
    return [...new Set(expanded)];
  };

  const bkAssignedNoScan = [];
  const bkWrongRouteAlerts = [];
  const vnNowKey = vnNowAnom.isoDay;
  if (!global._kv2BkWrongRoutePushSentSet) global._kv2BkWrongRoutePushSentSet = new Set();

  Object.values(assignedBkMap).forEach(bk => {
    const datedOrders = layDonQuetDungNgay(bk.id);
    // CHỈ CẢNH BÁO QUÉT THEO COT CHÍNH CỦA RIDER (loại bỏ đơn hỗ trợ ca phụ — VD: BK COT 2 chạy phụ COT 1 buổi sáng!)
    const mainCotDatedOrders = datedOrders.filter(o => o.isMainCotOrder !== false);
    const pInfo = perfRiderMap[bk.id];
    const hasMainCotCheck = datedOrders.length > 0;
    const assignedCount = isPerfDateMismatch
      ? 0
      : (hasMainCotCheck
          ? mainCotDatedOrders.length
          : ((!hasAnyDatedOrders || perfDataDateDDMM === targetDDMM) && pInfo ? (pInfo.assigned || 0) : 0));
    const rdMeta = riderById[bk.id] || {};
    const caStr = String(rdMeta.ca || 'COT 1').toUpperCase().includes('2') ? 'COT 2' : 'COT 1';

    if (assignedCount === 0) {
      const isPastThreshold = !isPerfDateMismatch && (isViewingToday
        ? (caStr === 'COT 2' ? nowMins >= (14 * 60 + 30) : nowMins >= (9 * 60 + 30))
        : true);
      bkAssignedNoScan.push({
        id: bk.id,
        name: rdMeta.name || bk.name,
        ca: caStr,
        routes: bk.routes,
        routeCount: bk.routes.length,
        isPastThreshold,
        thresholdLabel: isPerfDateMismatch ? `Chưa có data ngày ${targetDDMM}` : (caStr === 'COT 2' ? 'Sau 14h30 (COT 2)' : 'Sau 09h30 (COT 1)')
      });
      return;
    }

    // Đối soát 3: Rider BACKUP đã được xếp tuyến ngày targetDDMM nhưng QUÉT SAI TUYẾN TRÊN 85% (CHỈ XÉT ĐƠN THUỘC COT CHÍNH & ĐÚNG NGÀY!)
    const scannedOrders = mainCotDatedOrders.filter(o => !/return|cancel/i.test(String(o.rawStatus || '')));
    if (scannedOrders.length < 2) return;

    const expectedZones = new Set();
    const expectedQuans = new Set();
    const expectedWardPairs = []; // { quan, tokens }

    (bk.items || []).forEach(it => {
      const origRd = (it.idGoc && it.idGoc !== 'TUYẾN TỔNG') ? riderById[it.idGoc] : null;
      if (origRd) {
        String(origRd.zoneDeli || origRd.nhom || '').split(/[,;/|\s]+/).forEach(z => {
          const zc = z.trim().toUpperCase();
          if (/^Z\d/i.test(zc)) expectedZones.add(zc);
        });
        const qNorm = chuanHoaQuanPerf(origRd.quanDeli || '');
        const wToks = tachTokenPhuongSrv(origRd.phuongDeli || '');
        if (qNorm && qNorm !== 'Khác') {
          expectedQuans.add(qNorm);
          if (wToks.length > 0) expectedWardPairs.push({ quan: qNorm, tokens: wToks });
        }
      }
      // Bóc thêm Quận + Phường từ chuỗi tuyenGan (VD: "Quận 7 (P.Tân Hưng)")
      const tg = String(it.tuyenGan || '').trim();
      if (tg) {
        const mParen = tg.match(/^([^(]+)\(([^)]+)\)/);
        const qRaw = mParen ? mParen[1].trim() : tg;
        const wRaw = mParen ? mParen[2].trim() : '';
        const qNorm = chuanHoaQuanPerf(qRaw);
        const wToks = tachTokenPhuongSrv(wRaw);
        if (qNorm && qNorm !== 'Khác') {
          expectedQuans.add(qNorm);
          if (wToks.length > 0) expectedWardPairs.push({ quan: qNorm, tokens: wToks });
        }
      }
    });

    if (expectedZones.size === 0 && expectedWardPairs.length === 0 && expectedQuans.size === 0) return;

    const wrongOrders = [];
    const actualAreaCounts = new Map();
    scannedOrders.forEach(o => {
      const oZone = String(o.zoneId || '').trim().toUpperCase();
      const oQuan = chuanHoaQuanPerf(o.quan || '');
      const oWardToks = tachTokenPhuongSrv(o.phuong || '');

      let matched = false;
      if (oZone && expectedZones.has(oZone)) matched = true;
      if (!matched && expectedWardPairs.length > 0) {
        matched = expectedWardPairs.some(p =>
          (!oQuan || oQuan === 'Khác' || p.quan === oQuan)
          && oWardToks.some(t => p.tokens.includes(t))
        );
      }
      if (!matched && expectedZones.size === 0 && expectedWardPairs.length === 0 && expectedQuans.size > 0) {
        matched = expectedQuans.has(oQuan);
      }

      if (!matched) {
        wrongOrders.push(o);
        const aLbl = `${oQuan || 'Khác'}${o.phuong ? ' - ' + o.phuong : (oZone ? ' - ' + oZone : '')}`;
        actualAreaCounts.set(aLbl, (actualAreaCounts.get(aLbl) || 0) + 1);
      }
    });

    const wrongPct = Number(((wrongOrders.length / scannedOrders.length) * 100).toFixed(1));
    if (wrongPct > 85) {
      const topActual = Array.from(actualAreaCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([lbl, cnt]) => `${lbl} (${cnt})`)
        .join(', ');
      const alertObj = {
        id: bk.id,
        name: rdMeta.name || bk.name,
        ca: caStr,
        scanDateDDMM: targetDDMM,
        quanList: Array.from(expectedQuans),
        quanGiao: Array.from(expectedQuans)[0] || rdMeta.quanDeli || '',
        assignedRoutes: bk.routes,
        assignedRoutesText: bk.routes.join(', '),
        expectedZones: Array.from(expectedZones),
        totalScanned: scannedOrders.length,
        totalOrders: scannedOrders.length,
        matchedCount: scannedOrders.length - wrongOrders.length,
        wrongCount: wrongOrders.length,
        wrongPct,
        actualAreasSummary: topActual || 'Khác tuyến được xếp',
        scannedWardsText: topActual || 'Khác tuyến được xếp',
        wrongOrderIds: wrongOrders.map(x => x.shipmentId).filter(Boolean).slice(0, 80)
      };
      bkWrongRouteAlerts.push(alertObj);

      // CHỈ đẩy Push Notification khi đang đối soát đúng NGÀY HÔM NAY và dữ liệu khớp ngày hôm nay!
      if (isViewingToday && !isPerfDateMismatch) {
        const pushKey = `${vnNowKey}|${bk.id}`;
        if (!global._kv2BkWrongRoutePushSentSet.has(pushKey)) {
          global._kv2BkWrongRoutePushSentSet.add(pushKey);
          if (global._kv2BkWrongRoutePushSentSet.size > 200) global._kv2BkWrongRoutePushSentSet.clear();
          guiThongBaoPushHaiChieu('ADMINS', '', {
            title: `🚨 BK QUÉT SAI TUYẾN ${wrongPct}% (${targetDDMM}): ${alertObj.name}`,
            body: `Được xếp: ${bk.routes.join(', ')} • Quét sai ${wrongOrders.length}/${scannedOrders.length} đơn (${topActual})`,
            url: '/'
          });
        }
      }
    }
  });
  bkAssignedNoScan.sort((a, b) => Number(b.isPastThreshold) - Number(a.isPastThreshold));
  bkWrongRouteAlerts.sort((a, b) => b.wrongPct - a.wrongPct || b.wrongCount - a.wrongCount);

  const cbLive = perf?.canhBaoVanHanh || {};
  const payload = {
    success: true,
    todayDDMM: targetDDMM,
    realTodayDDMM: todayDDMM,
    targetDDMM,
    targetIso,
    isViewingToday,
    perfDataDateDDMM: perfDataDateDDMM || todayDDMM,
    isPerfDateMismatch,
    mismatchMessage,
    nowVNTime,
    goldenWindow,
    perfLoaded: Boolean(perf),
    offButScanned,
    bkAssignedNoScan,
    bkWrongRouteAlerts,
    summary: {
      offButScannedCount: offButScanned.length,
      bkNoScanCount: bkAssignedNoScan.length,
      bkNoScanLateCount: bkAssignedNoScan.filter(x => x.isPastThreshold).length,
      bkWrongRouteCount: bkWrongRouteAlerts.length,
      banNgoaiKho: isPerfDateMismatch ? 0 : (cbLive.ngoaiKho?.tongDon ?? (perf?.tongToanTram?.banNgoaiKho || 0)),
      quetCheoKV: isPerfDateMismatch ? 0 : (cbLive.khacKhuVuc?.tongDon ?? (perf?.tongToanTram?.quetCheoKV || 0)),
      onHoldRatCao: isPerfDateMismatch ? 0 : (cbLive.onHoldNhieu?.soRatCao || 0)
    }
  };
  if (isViewingToday) {
    cachedOpsAnomalies = { ts: Date.now(), data: payload, targetDDMM };
  }
  return payload;
}

app.get('/api/ops-anomalies', requireStaff, async (req, res) => {
  try {
    const reqDate = String(req.query.date || '').trim();
    const data = await computeOpsAnomaliesData(req.query.force === '1', reqDate);
    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ================= 3. API BÁO CÁO KPI & VI PHẠM TỔNG HỢP THEO THÁNG & QUẬN =================
const cachedMonthlyKpiByMonth = {};
app.get('/api/kpi-monthly-summary', requireMenuView('performance'), async (req, res) => {
  try {
    const reqMonth = String(req.query.month || '').trim(); // dạng "12/2026" hoặc "2026-12"
    const force = req.query.force === '1';

    // Nạp lịch sử hiệu suất từ cache hoặc đọc trực tiếp từ PERFORMANCE KV2
    let histData = cachePerfHistory.data;
    if (force || !histData || (Date.now() - cachePerfHistory.ts > 60000)) {
      const [resPerfTab, resFilterTab] = await Promise.all([
        sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_PERF_HISTORY_ID, range: "'PERFORMANCE'!A1:E" }),
        sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_PERF_HISTORY_ID, range: "'FILTER DATA'!A1:ZZ" })
      ]);
      const perfRows = resPerfTab.data.values || [];
      const filterRows = resFilterTab.data.values || [];
      const roster = [];
      const seen = new Set();
      for (let i = 2; i < perfRows.length; i++) {
        const r = perfRows[i] || [];
        const id = (r[1] || '').toString().trim();
        const name = (r[2] || '').toString().normalize('NFC').trim();
        if ((!id && !name) || seen.has(id)) continue;
        seen.add(id);
        roster.push({
          cot: (r[0] || '').toString().trim() || 'COT 1',
          id, name,
          quan: (r[3] || '').toString().trim() || 'Chưa phân quận',
          phuong: (r[4] || '').toString().trim() || '—',
          daily: {}
        });
      }
      const rowDateHeaders = filterRows[0] || [];
      const rowSubHeaders = filterRows[1] || [];
      const dateColumns = [];
      const seenDates = new Set();
      for (let c = 7; c < Math.max(rowDateHeaders.length, rowSubHeaders.length); c++) {
        if ((rowSubHeaders[c] || '').toString().trim().toUpperCase() === 'ASSIGN') {
          const parsed = parsePerfDateKey(rowDateHeaders[c]);
          if (parsed && !seenDates.has(parsed.dateStr)) {
            seenDates.add(parsed.dateStr);
            dateColumns.push({ ...parsed, colAssign: c, colOh: c + 1 });
          }
        }
      }
      const dailyById = {};
      for (let r = 2; r < filterRows.length; r++) {
        const row = filterRows[r] || [];
        const id = (row[5] || '').toString().trim();
        if (!id) continue;
        const mDaily = {};
        dateColumns.forEach(dc => {
          const a = parseInt(String(row[dc.colAssign] || '0').replace(/[^\d-]/g, ''), 10) || 0;
          const o = parseInt(String(row[dc.colOh] || '0').replace(/[^\d-]/g, ''), 10) || 0;
          if (a > 0 || o > 0) mDaily[dc.dateStr] = { a, o };
        });
        dailyById[id] = mDaily;
      }
      roster.forEach(rd => { rd.daily = dailyById[rd.id] || {}; });
      const datesMeta = dateColumns.map(d => ({
        dateStr: d.dateStr, iso: d.iso, monthKey: d.monthKey, monthSort: d.monthSort, weekKey: d.weekKey, weekLabel: d.weekLabel
      })).sort((a, b) => b.iso.localeCompare(a.iso));
      histData = { success: true, lastUpdate: new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false }), dates: datesMeta, riders: roster };
      cachePerfHistory = { ts: Date.now(), data: histData, pack: buildJsonPack(histData) };
    }

    const availableMonths = [];
    const seenMonth = new Set();
    (histData.dates || []).forEach(d => {
      if (d.monthKey && !seenMonth.has(d.monthKey)) {
        seenMonth.add(d.monthKey);
        availableMonths.push(d.monthKey); // dạng "12/2026"
      }
    });
    const nowVN = getTodayVNDateObj();
    const curMonthStr = `${String(nowVN.getMonth() + 1).padStart(2, '0')}/${nowVN.getFullYear()}`;
    if (!seenMonth.has(curMonthStr)) availableMonths.unshift(curMonthStr);

    let targetMonth = reqMonth || availableMonths[0] || curMonthStr;
    if (/^\d{4}-\d{2}$/.test(targetMonth)) {
      const [yy, mm] = targetMonth.split('-');
      targetMonth = `${mm}/${yy}`;
    }

    const cacheHit = cachedMonthlyKpiByMonth[targetMonth];
    if (!force && cacheHit && (Date.now() - cacheHit.ts < 45000)) {
      return res.json(cacheHit.data);
    }

    const [offRows, rPack, vpSheetRes, liveAnom] = await Promise.all([
      layDuLieuSheetXinOff(false).catch(() => []),
      fetchRiderDataCached(false).catch(() => null),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        range: `'${VI_PHAM_SHEET_TAB}'!A2:O`
      }).catch(() => ({ data: { values: [] } })),
      targetMonth === curMonthStr ? computeOpsAnomaliesData(false).catch(() => null) : Promise.resolve(null)
    ]);

    // Đếm số đơn OFF đột xuất & tổng ngày OFF trong tháng mục tiêu cho từng Rider
    const [mTargetStr, yTargetStr] = targetMonth.split('/');
    const mTargetInt = parseInt(mTargetStr, 10);
    const yTargetInt = parseInt(yTargetStr, 10);
    const offDotXuatByRider = {};
    const offDaysByRider = {};

    (offRows || []).forEach(row => {
      const rId = String(row[1] || '').trim();
      const ngayNghi = String(row[3] || '').trim();
      const hopLe = String(row[6] || '').toLowerCase();
      const st = String(row[7] || '').toLowerCase();
      if (!rId || st.includes('từ chối') || ngayNghi.toUpperCase().startsWith('FULL') || ngayNghi.toUpperCase().startsWith('HỦY OFF')) return;
      const refDt = parseRefDateFromTimestampVN(row[0] || '');
      const dates = tachChuoiNgayNghi(ngayNghi);
      const datesInMonth = dates.filter(ddmm => {
        const dt = ddmmToDateWithRef(ddmm, refDt);
        return dt && (dt.getMonth() + 1) === mTargetInt && dt.getFullYear() === yTargetInt;
      });
      if (datesInMonth.length === 0) return;
      offDaysByRider[rId] = (offDaysByRider[rId] || 0) + datesInMonth.length;
      const isDx = hopLe.includes('đột xuất') || hopLe.includes('trong tuần') || hopLe.includes('gấp') || hopLe.includes('trong ngày');
      if (isDx) offDotXuatByRider[rId] = (offDotXuatByRider[rId] || 0) + 1;
    });

    // Đọc lịch sử Vi phạm cố định trong tháng (OFF sai lịch / OFF vẫn quét & Quét ngoài kho) từ Sheet DATA LƯU BÁO CÁO
    const offSaiLichDatesByRider = {};
    const ngoaiKhoOrdersByRider = {};
    const vpRows = (vpSheetRes && vpSheetRes.data && vpSheetRes.data.values) ? vpSheetRes.data.values : [];
    vpRows.forEach(row => {
      const ngayStr = String(row[0] || '').trim(); // dd/mm/yyyy
      const loai = String(row[2] || '').trim().toLowerCase();
      const rId = String(row[3] || '').trim();
      const soLuong = parseInt(String(row[7] || '0').replace(/[^\d]/g, ''), 10) || 0;
      if (!rId || !ngayStr) return;
      const mD = ngayStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (!mD) return;
      if (parseInt(mD[2], 10) !== mTargetInt || parseInt(mD[3], 10) !== yTargetInt) return;
      if (loai.includes('off sai lịch') || loai.includes('off vẫn quét')) {
        if (!offSaiLichDatesByRider[rId]) offSaiLichDatesByRider[rId] = new Set();
        offSaiLichDatesByRider[rId].add(ngayStr);
      } else if (loai.includes('ngoài kho')) {
        ngoaiKhoOrdersByRider[rId] = (ngoaiKhoOrdersByRider[rId] || 0) + Math.max(1, soLuong);
      }
    });

    // Gộp thêm OFF sai lịch (OFF vẫn quét) LIVE hôm nay nếu đang xem tháng hiện tại
    const todayVNStrKpi = getNowVNParts().ngayVN;
    if (targetMonth === curMonthStr && liveAnom && Array.isArray(liveAnom.offButScanned)) {
      liveAnom.offButScanned.forEach(x => {
        const rid = String(x.id || '').trim();
        if (!rid) return;
        if (!offSaiLichDatesByRider[rid]) offSaiLichDatesByRider[rid] = new Set();
        offSaiLichDatesByRider[rid].add(todayVNStrKpi);
      });
    }

    // Map quét ngoài kho hôm nay từ Performance Live (nếu đang xem tháng hiện tại)
    const liveNkMap = {};
    if (targetMonth === curMonthStr && lastValidPerformanceResponse?.canhBaoVanHanh?.ngoaiKho?.allList) {
      lastValidPerformanceResponse.canhBaoVanHanh.ngoaiKho.allList.forEach(x => {
        if (x.id) liveNkMap[String(x.id).trim()] = x.soDonNgoaiKho || 0;
      });
    }

    const monthDateSet = new Set((histData.dates || []).filter(d => d.monthKey === targetMonth).map(d => d.dateStr));
    const tqMap = {};
    (rPack?.data?.riders || []).forEach(r => { tqMap[String(r.id || '').trim()] = r; });

    const ridersOut = (histData.riders || []).map(rd => {
      let activeDays = 0, totalAssign = 0, totalOh = 0;
      Object.keys(rd.daily || {}).forEach(dStr => {
        if (!monthDateSet.has(dStr)) return;
        const v = rd.daily[dStr];
        if (!v) return;
        activeDays++;
        totalAssign += (v.a || 0);
        totalOh += (v.o || 0);
      });
      const delivered = Math.max(0, totalAssign - totalOh);
      const scr = totalAssign > 0 ? Number(((delivered / totalAssign) * 100).toFixed(2)) : 0;
      const offDotXuat = offDotXuatByRider[rd.id] || 0;
      const tongNgayOff = offDaysByRider[rd.id] || 0;
      const offSaiLich = offSaiLichDatesByRider[rd.id] ? offSaiLichDatesByRider[rd.id].size : 0;
      const ngoaiKhoHomNay = liveNkMap[rd.id] || 0;
      const ngoaiKhoThang = Math.max(ngoaiKhoOrdersByRider[rd.id] || 0, ngoaiKhoHomNay);

      let score = activeDays > 0 ? scr : 90;
      score -= offDotXuat * 5;
      score -= offSaiLich * 6;
      if (activeDays > 0 && scr < 80) score -= 10;
      else if (activeDays > 0 && scr < 90) score -= 3;
      if (totalOh > 20) score -= Math.floor((totalOh - 20) / 5) * 2;
      if (ngoaiKhoHomNay >= 5) score -= 3;
      score = Math.max(0, Math.min(100, Number(score.toFixed(1))));

      let rankKey = 'DAT_CHUAN', rankLabel = '✅ Đạt chuẩn';
      if (score >= 93 && offDotXuat === 0 && offSaiLich === 0) { rankKey = 'XUAT_SAC'; rankLabel = '🏆 Xuất sắc'; }
      else if (score < 70 || offDotXuat >= 3 || offSaiLich >= 2 || (activeDays > 0 && scr < 85)) { rankKey = 'VI_PHAM'; rankLabel = '🚨 Vi phạm nhiều'; }
      else if (score < 82 || offDotXuat >= 1 || offSaiLich >= 1 || (activeDays > 0 && scr < 90)) { rankKey = 'CAN_NHAC'; rankLabel = '⚠️ Cần nhắc nhở'; }

      const qNorm = chuanHoaQuanPerf(rd.quan || tqMap[rd.id]?.quanDeli || '');
      return {
        id: rd.id,
        name: (rd.name || tqMap[rd.id]?.name || rd.id).normalize('NFC').trim(),
        cot: rd.cot || tqMap[rd.id]?.ca || 'COT 1',
        quan: qNorm,
        phuong: rd.phuong || tqMap[rd.id]?.phuongDeli || '—',
        activeDays,
        totalAssign,
        totalOh,
        scr,
        offDotXuatThang: offDotXuat,
        offSaiLichThang: offSaiLich,
        tongNgayOffThang: tongNgayOff,
        ngoaiKhoHomNay,
        ngoaiKhoThang,
        score,
        rankKey,
        rankLabel
      };
    });

    // Thống kê tổng hợp theo Quận
    const districtMap = {};
    ridersOut.forEach(r => {
      const q = r.quan || 'Khác';
      if (!districtMap[q]) {
        districtMap[q] = { quan: q, riderCount: 0, totalAssign: 0, totalOh: 0, offDotXuat: 0, offSaiLich: 0, viPhamCount: 0, xuatSacCount: 0 };
      }
      districtMap[q].riderCount++;
      districtMap[q].totalAssign += r.totalAssign;
      districtMap[q].totalOh += r.totalOh;
      districtMap[q].offDotXuat += r.offDotXuatThang;
      districtMap[q].offSaiLich += r.offSaiLichThang;
      if (r.rankKey === 'VI_PHAM') districtMap[q].viPhamCount++;
      if (r.rankKey === 'XUAT_SAC') districtMap[q].xuatSacCount++;
    });
    const districtSummary = Object.values(districtMap).map(d => ({
      ...d,
      scr: d.totalAssign > 0 ? Number((((d.totalAssign - d.totalOh) / d.totalAssign) * 100).toFixed(1)) : 0
    })).sort((a, b) => b.totalAssign - a.totalAssign);

    const payload = {
      success: true,
      month: targetMonth,
      availableMonths,
      daysInMonthCount: monthDateSet.size,
      totalRiders: ridersOut.length,
      summary: {
        xuatSac: ridersOut.filter(x => x.rankKey === 'XUAT_SAC').length,
        datChuan: ridersOut.filter(x => x.rankKey === 'DAT_CHUAN').length,
        canNhac: ridersOut.filter(x => x.rankKey === 'CAN_NHAC').length,
        viPham: ridersOut.filter(x => x.rankKey === 'VI_PHAM').length,
        totalOffDotXuat: ridersOut.reduce((s, x) => s + x.offDotXuatThang, 0),
        totalOffSaiLich: ridersOut.reduce((s, x) => s + x.offSaiLichThang, 0),
        totalNgoaiKhoThang: ridersOut.filter(x => x.ngoaiKhoThang > 0 || x.ngoaiKhoHomNay > 0).length
      },
      districtSummary,
      riders: ridersOut.sort((a, b) => a.score - b.score || b.offSaiLichThang - a.offSaiLichThang || b.offDotXuatThang - a.offDotXuatThang)
    };
    cachedMonthlyKpiByMonth[targetMonth] = { ts: Date.now(), data: payload };
    return res.json(payload);
  } catch (err) {
    console.error('Lỗi /api/kpi-monthly-summary:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ================= 4. BỘ CẢNH BÁO TỰ ĐỘNG KHUNG GIỜ VÀNG (13h35 COT 1 & 17h35 COT 2) =================
// ĐÃ SỬA LỖI: Dùng getNowVNParts() thay cho getTodayVNDateObj() (vốn bị reset về 00:00:00 nên trước đây không bao giờ kích hoạt!)
const goldenHourAutoTracker = {
  lastSlotKey: '',
  lastRunAt: '',
  lastMsg: 'Chờ tới khung 13h35 (COT 1) hoặc 17h35 (COT 2)',
  lastError: ''
};
const goldenHourCheckInterval = setInterval(async () => {
  try {
    if (process.env.SKIP_WARMUP === '1') return;
    const vn = getNowVNParts();
    const h = vn.hour;
    const m = vn.minute;
    const isCot1Golden = h === 13 && m >= 35 && m <= 42;
    const isCot2Golden = h === 17 && m >= 35 && m <= 42;
    if (!isCot1Golden && !isCot2Golden) return;

    const ddmm = vn.ngayVN.substring(0, 5);
    const slotKey = `${ddmm}_${isCot1Golden ? 'COT1' : 'COT2'}`;
    if (goldenHourAutoTracker.lastSlotKey === slotKey) return;

    const anom = await computeOpsAnomaliesData(true).catch(() => null);
    if (!anom || !anom.summary) return;
    goldenHourAutoTracker.lastSlotKey = slotKey;
    goldenHourAutoTracker.lastRunAt = `${vn.gioChot} ${vn.ngayVN}`;
    goldenHourAutoTracker.lastError = '';

    const { banNgoaiKho, offButScannedCount, bkNoScanLateCount, onHoldRatCao, bkWrongRouteCount } = anom.summary;
    const shiftLbl = isCot1Golden ? 'COT 1 (sau 13h35)' : 'COT 2 (sau 17h35)';
    if (banNgoaiKho === 0 && offButScannedCount === 0 && bkNoScanLateCount === 0 && onHoldRatCao === 0 && !bkWrongRouteCount) {
      goldenHourAutoTracker.lastMsg = `${shiftLbl}: Không có bất thường cần báo động.`;
      return;
    }

    const bodyTxt = `Ngoài kho: ${banNgoaiKho} đơn • OFF vẫn quét: ${offButScannedCount} RD • BK chưa quét: ${bkNoScanLateCount} • BK sai tuyến >85%: ${bkWrongRouteCount || 0} • OH rất cao: ${onHoldRatCao} RD`;
    goldenHourAutoTracker.lastMsg = `${shiftLbl}: ${bodyTxt}`;
    guiThongBaoPushHaiChieu('ADMINS', '', {
      title: `⏰ Cảnh báo khung giờ vàng ${shiftLbl}`,
      body: bodyTxt,
      url: '/'
    });
  } catch (e) {
    goldenHourAutoTracker.lastError = e.message || String(e);
  }
}, 60000);
goldenHourCheckInterval.unref();

// 2. Thêm Rider mới vào tab PERFORMANCE (cho nút "+ Thêm Rider vào COT")
app.post('/api/performance-history/add-rider', requireStaff, async (req, res) => {
  try {
    const { cot, id, name, quan, phuong } = req.body;
    if (!id || !name || !cot) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đầy đủ COT, Mã ID và Họ Tên Rider!' });
    }

    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_PERF_HISTORY_ID,
      range: "'PERFORMANCE'!A:E",
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [[cot.trim(), String(id).trim(), name.trim(), (quan || '').trim(), (phuong || '').trim()]]
      }
    });

    cachePerfHistory = { ts: 0, data: null };
    return res.json({ success: true, message: `Đã thêm Rider ${name} (${id}) vào ${cot}!` });
  } catch (err) {
    console.error('Lỗi thêm Rider vào PERFORMANCE:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi ghi lên Sheet: ' + err.message });
  }
});

// ================= API MODULE ĐỔI DES (HCA HCB LH + DATA SA SDD + DATA SA HCM) =================
const SPREADSHEET_DOI_DES_ID = process.env.SPREADSHEET_DOI_DES_ID || '1fmRy9xPQhDFSVQyXCCuP9UsvbroaRMhuVLt4NGIR6Ts';
let cacheDoiDesData = { ts: 0, data: null };
let lastUploadHcaTimeStr = '';

const GID_DOI_DES_HCA = 1798872560;
const GID_DOI_DES_SDD = 34517902;
const GID_DOI_DES_HCM = 1299002283;

function normTextDoiDes(str) {
  return (str || '')
    .toString()
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\b0+(\d+)\b/g, '$1')
    .replace(/[^a-z0-9]/g, '');
}

function normZoneKeyDoiDes(str) {
  return (str || '').toString().normalize('NFC').trim().toUpperCase();
}

function trichMaHubTuCotF(zoneHubStr) {
  const s = (zoneHubStr || '').toString().trim().toUpperCase();
  const m = s.match(/-[A-Z](\d{2}-\d{2,3})$/) || s.match(/(\d{2}-\d{2,3})$/);
  return m ? m[1] : '';
}

function laNhomThuDuc(normDistrict) {
  return ['quan2', 'quan9', 'quanthuduc', 'tpthuduc', 'thanhphothuduc'].includes(normDistrict);
}

// Tự động dò đúng tên tab theo GID (tránh lỗi lệch dấu cách trong tên sheet)
let cacheDoiDesTabNames = null;
async function layTenTabDoiDesTheoGid() {
  if (cacheDoiDesTabNames) return cacheDoiDesTabNames;
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_DOI_DES_ID,
    fields: 'sheets.properties(title,sheetId)'
  });
  const list = meta.data.sheets || [];
  const findTitle = (gid, fallback) => {
    const found = list.find(s => s.properties.sheetId === gid);
    return found ? found.properties.title : fallback;
  };
  cacheDoiDesTabNames = {
    titleHca: findTitle(GID_DOI_DES_HCA, 'HCA HCB LH'),
    titleSdd: findTitle(GID_DOI_DES_SDD, 'DATA SA SDD'),
    titleHcm: findTitle(GID_DOI_DES_HCM, 'DATA SA HCM')
  };
  return cacheDoiDesTabNames;
}


let doiDesInFlight = null;

// 1. API tải toàn bộ dữ liệu tra cứu Đổi Des (Pre-Gzip + ETag 304 + singleflight)
app.get('/api/doi-des/data', requireMenuView('doiDes'), async (req, res) => {
  try {
    const force = req.query.force === '1';
    if (!force && cacheDoiDesData.data && (Date.now() - cacheDoiDesData.ts) < 60 * 1000) {
      if (!cacheDoiDesData.pack) cacheDoiDesData.pack = buildJsonPack(cacheDoiDesData.data);
      return sendJsonPack(req, res, cacheDoiDesData.pack);
    }
    if (!force && doiDesInFlight) {
      const sharedPack = await doiDesInFlight;
      return sendJsonPack(req, res, sharedPack);
    }

    const computeJob = (async () => {
    const { titleHca, titleSdd, titleHcm } = await layTenTabDoiDesTheoGid();

    const [resHca, resSdd, resHcm, resAutoFallback] = await Promise.allSettled([
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${titleHca}'!A1:AI`
      }),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${titleSdd}'!A1:J`
      }),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${titleHcm}'!A1:K`
      }),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: "'DATA AUTO'!A1:M"
      })
    ]);

    const hcaRows = (resHca.status === 'fulfilled' && resHca.value?.data?.values) ? resHca.value.data.values : [];
    const sddRows = (resSdd.status === 'fulfilled' && resSdd.value?.data?.values) ? resSdd.value.data.values : [];
    const hcmRows = (resHcm.status === 'fulfilled' && resHcm.value?.data?.values) ? resHcm.value.data.values : [];
    const autoRows = (resAutoFallback.status === 'fulfilled' && resAutoFallback.value?.data?.values) ? resAutoFallback.value.data.values : [];

    // 1. Lập chỉ mục DATA SA HCM
    const hcmList = [];
    for (let i = 1; i < hcmRows.length; i++) {
      const r = hcmRows[i] || [];
            const sortCode = (r[8] || r[0] || '').toString().trim();
      const hubName = (r[3] || '').toString().trim(); // Cột D (station_name) trên DATA SA HCM

      const stationId = (r[2] || '').toString().trim();
      const wardOld = (r[5] || '').toString().trim();
      const distOld = (r[6] || '').toString().trim();
      const oldDistWard = (r[7] || (distOld && wardOld ? `${distOld}-${wardOld}` : '')).toString().trim();
      if (!sortCode && !hubName) continue;

      hcmList.push({
        stationId,
        hubName,
        sortCode,
        sortCodeUpper: sortCode.toUpperCase(),
        distOld,
        wardOld,
        normDist: normTextDoiDes(distOld),
        normWard: normTextDoiDes(wardOld),
        normDistWard: normTextDoiDes(oldDistWard)
      });
    }

    // 2. Map Zone ID (DATA SA SDD) -> Mã Hub + Hub Name + Sort Code (DATA SA HCM)
    const zoneLookupMap = {};
    for (let i = 1; i < sddRows.length; i++) {
      const r = sddRows[i] || [];
      const zoneId = normZoneKeyDoiDes(r[0]);
      if (!zoneId) continue;

      const phuongMoi = (r[1] || '').toString().trim();
      const quanCu = (r[2] || '').toString().trim();
      const phuongCu = (r[3] || '').toString().trim();
      const quanPhuongCu = (r[4] || (quanCu && phuongCu ? `${quanCu}-${phuongCu}` : '')).toString().trim();
      const hubCodeNdd = trichMaHubTuCotF(r[5] || '');

      const normDW = normTextDoiDes(quanPhuongCu);
      const normDist = normTextDoiDes(quanCu);
      const normWard = normTextDoiDes(phuongCu);

      let matchedHcm = null;
      if (hubCodeNdd && normDW) {
        matchedHcm = hcmList.find(h => h.normDistWard === normDW && h.sortCodeUpper.includes(`-${hubCodeNdd}-`));
      }
      if (!matchedHcm && normDW) {
        matchedHcm = hcmList.find(h => h.normDistWard === normDW);
      }
      if (!matchedHcm && hubCodeNdd && normWard) {
        matchedHcm = hcmList.find(h => h.normWard === normWard && h.sortCodeUpper.includes(`-${hubCodeNdd}-`));
      }
      if (!matchedHcm && normWard && laNhomThuDuc(normDist)) {
        matchedHcm = hcmList.find(h => h.normWard === normWard && laNhomThuDuc(h.normDist));
      }
      if (!matchedHcm && hubCodeNdd) {
        matchedHcm = hcmList.find(h => h.sortCodeUpper.includes(`-${hubCodeNdd}-`));
      }

      zoneLookupMap[zoneId] = {
        zoneId,
        phuongMoi,
        quanCu,
        phuongCu,
        quanPhuongCu,
        hubCodeNdd,
        stationId: matchedHcm ? matchedHcm.stationId : '',
        hubName: matchedHcm ? matchedHcm.hubName : '',
        sortCode: matchedHcm ? matchedHcm.sortCode : ''
      };
    }

    // 3. Map Mã vận đơn -> Zone ID (ưu tiên HCA HCB LH: Cột A = Mã đơn, Cột AH = index 33 = Zone ID)
    const orderLookupMap = {};
    const statusCount = {};

    // Nạp dự phòng DATA AUTO trước để HCA HCB LH ghi đè ưu tiên lên trên
    for (let i = 1; i < autoRows.length; i++) {
      const r = autoRows[i] || [];
      const tid = (r[0] || '').toString().trim().toUpperCase();
      if (!tid) continue;
      orderLookupMap[tid] = {
        trackingNumber: tid,
        zoneId: normZoneKeyDoiDes(r[1]),
        status: (r[10] || '').toString().trim(),
        currentSortCode: '',
        nextStation: '',
        source: 'DATA AUTO'
      };
    }

    // Tự động kiểm tra vị trí cột Status & Sort Code từ dòng tiêu đề HCA HCB LH, cố định Mã đơn = A (0), Zone ID = AH (33)
    const hcaHeaders = (hcaRows[0] || []).map(h => (h || '').toString().trim().toLowerCase());
    const idxStatusHca = hcaHeaders.findIndex(h => h === 'status' || h === 'order status');
    const idxSortCodeHca = hcaHeaders.findIndex(h => h.includes('sort code'));
    const statusColFinal = idxStatusHca !== -1 ? idxStatusHca : 16;   // Mặc định Cột Q (index 16)
    const sortColFinal = idxSortCodeHca !== -1 ? idxSortCodeHca : 3;  // Mặc định Cột D (index 3)

    let hcaOrderCount = 0;
    for (let i = 1; i < hcaRows.length; i++) {
      const r = hcaRows[i] || [];
      const tidA = (r[0] || '').toString().trim().toUpperCase(); // Cột A: Mã đơn
      const tidB = (r[1] || '').toString().trim().toUpperCase(); // Cột B: SLR Tracking No (dự phòng)
      const mainTid = tidA || tidB;
      if (!mainTid) continue;

      hcaOrderCount++;
      const zoneAH = normZoneKeyDoiDes(r[33]); // Cột AH (index 33): Zone ID
      const st = (r[statusColFinal] || '').toString().trim();
      if (st) statusCount[st] = (statusCount[st] || 0) + 1;

      const orderObj = {
        trackingNumber: mainTid,
        zoneId: zoneAH,
        status: st,
        currentSortCode: (r[sortColFinal] || '').toString().trim(),
        nextStation: '',
        source: 'HCA HCB LH'
      };

      orderLookupMap[mainTid] = orderObj;
      // Nếu cột B khác cột A và cũng là mã đơn -> cho phép quét được cả 2 mã
      if (tidB && tidB !== mainTid) {
        orderLookupMap[tidB] = orderObj;
      }
    }

    const payload = {
      success: true,
      lastUpdateHca: lastUploadHcaTimeStr || `Đã nạp ${hcaOrderCount.toLocaleString('vi-VN')} đơn`,
      hcaOrderCount,
      sddZoneCount: Object.keys(zoneLookupMap).length,
      hcmHubCount: hcmList.length,
      statusCount,
      orders: orderLookupMap,
      zones: zoneLookupMap
    };

    const pack = buildJsonPack(payload);
    cacheDoiDesData = { ts: Date.now(), data: payload, pack };
    return pack;
    })().finally(() => {
      doiDesInFlight = null;
    });
    if (!force) doiDesInFlight = computeJob;
    const finalPack = await computeJob;
    return sendJsonPack(req, res, finalPack);
  } catch (err) {
    console.error('Lỗi tải dữ liệu Đổi Des:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi đọc dữ liệu Đổi Des: ' + err.message });
  }
});

// 1.5 API tìm nhanh 1 mã đơn Đổi Des phía Server (nhẹ < 500 bytes cho tra cứu nhanh trên điện thoại)
app.get('/api/doi-des/search', requireMenuView('doiDes'), async (req, res) => {
  try {
    const code = String(req.query.code || '').trim().toUpperCase();
    if (!code) return res.json({ success: true, found: false });
    const data = cacheDoiDesData.data;
    if (!data || !data.orders) {
      return res.json({ success: true, found: false, cacheWarm: false });
    }
    const order = data.orders[code] || null;
    const zone = order && order.zoneId ? (data.zones?.[order.zoneId] || null) : null;
    return res.json({ success: true, found: Boolean(order), order, zone });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

async function damBaoDuDongSheet(spreadsheetId, sheetId, minRowsNeeded) {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: 'sheets.properties(sheetId,gridProperties.rowCount)'
  });
  const tab = (meta.data.sheets || []).find(s => s.properties.sheetId === sheetId);
  const currentRows = tab?.properties?.gridProperties?.rowCount || 0;
  if (currentRows > 0 && currentRows < minRowsNeeded) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{
          appendDimension: {
            sheetId,
            dimension: 'ROWS',
            length: (minRowsNeeded - currentRows) + 500
          }
        }]
      }
    });
  }
}


// 1.8 PHƯƠNG ÁN 1: Cào trực tiếp API SPX (full 52 cột như Extension) -> ghi vào tab "HCA HCB LH"
let doiDesApiSyncInFlight = null;
app.post('/api/doi-des/sync-api', requireMenuEdit('doiDes'), async (req, res) => {
  try {
    if (doiDesApiSyncInFlight) {
      const shared = await doiDesApiSyncInFlight;
      return res.json(shared);
    }
    const job = (async () => {
      const crawled = await spxCrawler.crawlFull52ByStatuses({
        sheets,
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        statusCodes: spxCrawler.DOI_DES_STATUS_CODES,
        stationIdOverride: '' // Khớp 100% Extension Đổi Des: KHÔNG lọc current_station_ids để lấy đủ cả 5 trạng thái (gồm 39, 40, 591, 930 có current_station_id=0 và toàn bộ 1 LMHub_Received!)
      });
      const { titleHca } = await layTenTabDoiDesTheoGid();
      const vn = spxCrawler.getNowVNFormatted();
      const endCol = toColLetter(crawled.headers.length - 1); // AZ (52 cột)
      await damBaoDuDongSheet(SPREADSHEET_DOI_DES_ID, GID_DOI_DES_HCA, crawled.rows.length + 10);
      await sheets.spreadsheets.values.clear({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${titleHca}'!A2:${endCol}`
      });
      const allValues = [crawled.headers, ...crawled.rows];
      const CHUNK = 5000;
      for (let i = 0; i < allValues.length; i += CHUNK) {
        const slice = allValues.slice(i, i + CHUNK);
        const rStart = 1 + i;
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_DOI_DES_ID,
          range: `'${titleHca}'!A${rStart}:${endCol}${rStart + slice.length - 1}`,
          valueInputOption: 'RAW',
          requestBody: { values: slice }
        });
      }
      lastUploadHcaTimeStr = `API SPX ${vn.hhmmss} (${vn.ngayVN})`;
      cacheDoiDesData = { ts: 0, data: null, pack: null };
      return {
        success: true,
        method: 'API_SPX',
        totalOrders: crawled.total,
        statusBreakdown: crawled.statusBreakdown,
        stationId: crawled.stationId,
        updatedAt: vn.fullTime,
        message: `✅ Phương án 1 (API SPX): Đã cào & đồng bộ ${crawled.total.toLocaleString('vi-VN')} đơn (full 52 cột) lên ${titleHca}!`
      };
    })().finally(() => { doiDesApiSyncInFlight = null; });
    doiDesApiSyncInFlight = job;
    const result = await job;
    return res.json(result);
  } catch (err) {
    console.warn('[Đổi Des API PA1] Lỗi -> gợi ý fallback Extension:', err.message);
    return res.status(502).json({
      success: false,
      fallbackToExtension: true,
      code: err.code || 'SPX_API_FAILED',
      message: err.message || 'Lỗi cào API SPX Đổi Des'
    });
  }
});

// 2. API Up dữ liệu file SPX (giữ nguyên đầy đủ các cột gốc A -> AH+) lên tab "HCA HCB LH"
app.post('/api/doi-des/upload-hca', requireMenuEdit('doiDes'), async (req, res) => {
  try {
    const { rows, headers, mode, startRow, totalRows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'File không có dòng dữ liệu hợp lệ nào để tải lên!' });
    }

    const { titleHca } = await layTenTabDoiDesTheoGid();

    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(now);
    const p = {};
    parts.forEach(({ type, value }) => { p[type] = value; });
    const nowStr = `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;

    // Xác định tổng số cột thực tế của file SPX (tối thiểu tới cột AH = 34 cột)
    let maxColCount = 34;
    if (Array.isArray(headers) && headers.length > maxColCount) maxColCount = headers.length;
    rows.forEach(r => {
      if (Array.isArray(r) && r.length > maxColCount) maxColCount = r.length;
    });
    const endColLetter = toColLetter(maxColCount - 1);

    const cleanRows = rows.map(r => {
      const arr = Array.isArray(r) ? r.map(v => (v === undefined || v === null) ? '' : String(v).trim()) : [];
      while (arr.length < maxColCount) arr.push('');
      return arr;
    });

        if (mode !== 'APPEND') {
      const totalNeeded = (Number(totalRows) || cleanRows.length) + 5;
      await damBaoDuDongSheet(SPREADSHEET_DOI_DES_ID, GID_DOI_DES_HCA, totalNeeded);
      await sheets.spreadsheets.values.clear({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${titleHca}'!A2:${endColLetter}`
      });

      const cleanHeaders = Array.isArray(headers) && headers.length > 0
        ? headers.map(v => (v === undefined || v === null) ? '' : String(v).trim())
        : null;
      const rowsToWrite = cleanHeaders ? [cleanHeaders, ...cleanRows] : cleanRows;
      const firstRowIdx = cleanHeaders ? 1 : 2;

      const CHUNK_SIZE = 5000;
      for (let i = 0; i < rowsToWrite.length; i += CHUNK_SIZE) {
        const chunk = rowsToWrite.slice(i, i + CHUNK_SIZE);
        const rStart = firstRowIdx + i;
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_DOI_DES_ID,
          range: `'${titleHca}'!A${rStart}:${endColLetter}${rStart + chunk.length - 1}`,
          valueInputOption: 'RAW',
          requestBody: { values: chunk }
        });
      }
    } else if (Number(startRow) >= 2) {
      const rStart = Number(startRow);
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${titleHca}'!A${rStart}:${endColLetter}${rStart + cleanRows.length - 1}`,
        valueInputOption: 'RAW',
        requestBody: { values: cleanRows }
      });
    } else {
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${titleHca}'!A:${endColLetter}`,
        valueInputOption: 'RAW',
        requestBody: { values: cleanRows }
      });
    }



    lastUploadHcaTimeStr = `Cập nhật lúc: ${nowStr}`;
    cacheDoiDesData = { ts: 0, data: null };

    return res.json({
      success: true,
      count: cleanRows.length,
      updatedAt: nowStr,
      message: `Đã đẩy thành công ${cleanRows.length.toLocaleString('vi-VN')} đơn (đủ cột A → ${endColLetter}) lên sheet ${titleHca}!`
    });
  } catch (err) {
    console.error('Lỗi upload HCA HCB LH:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi ghi lên sheet HCA HCB LH: ' + err.message });
  }
});

// Redirect tương thích cho đường dẫn cũ (/js/doi-des.js được phục vụ qua express.static kèm Gzip + Cache)
app.get('/doi-des.js', (req, res) => res.redirect(301, '/js/doi-des.js'));

// Bộ đóng gói ZIP thuần Node.js (không cần cài thêm thư viện)
function crc32Buffer(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  files.forEach(({ name, content }) => {
    const nameBuf = Buffer.from(name, 'utf8');
    const dataBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const crc = crc32Buffer(dataBuf);

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6);
    lfh.writeUInt16LE(0, 8);
    lfh.writeUInt16LE(0, 10);
    lfh.writeUInt16LE(0, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(dataBuf.length, 18);
    lfh.writeUInt32LE(dataBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    localParts.push(lfh, nameBuf, dataBuf);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(0, 10);
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(dataBuf.length, 20);
    cdh.writeUInt32LE(dataBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);
    centralParts.push(cdh, nameBuf);

    offset += lfh.length + nameBuf.length + dataBuf.length;
  });

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

// 3. API tải gói Chrome Extension "KV2 SPX Auto Bridge" v1.4.0 dạng .zip
app.get('/api/doi-des/download-extension', requireMenuView('doiDes'), (req, res) => {
  const manifestJson = JSON.stringify({
    manifest_version: 3,
    name: 'KV2 SPX Auto Bridge',
    version: '1.5.11',
    description: 'Tự động tải file SPX lên HCA HCB LH và tự động Preview AWB Print cho đơn cần nhập kho PDA',
    permissions: ['tabs', 'windows', 'downloads', 'scripting', 'storage'],
    host_permissions: ['https://*/*', 'http://localhost:5000/*'],
    background: { service_worker: 'background.js' },
    content_scripts: [
      {
        matches: ['https://new-wedapp-kv2.onrender.com/*', 'https://*.onrender.com/*', 'http://localhost:5000/*'],
        js: ['content_webapp.js'],
        run_at: 'document_idle'
      },
      {
        matches: ['https://spx.shopee.vn/*'],
        js: ['content_spx.js'],
        run_at: 'document_idle'
      }
    ]
  }, null, 2);

  const contentWebappJs = [
    'document.documentElement.dataset.kv2SpxExt = "1";',
    'document.documentElement.dataset.kv2SpxExtVer = "1.5.11";',
    'window.addEventListener("message", (ev) => {',
    '  if (!ev.data || ev.data.source !== "KV2_WEBAPP") return;',
    '  if (ev.data.type === "KV2_SPX_START") {',
    '    chrome.runtime.sendMessage({',
    '      type: "KV2_SPX_START",',
    '      jobType: ev.data.jobType || "DOI_DES",',
    '      currentStation: ev.data.currentStation || "",',
    '      statuses: ev.data.statuses || ["FMHub_Pickup_Done", "LMHub_Received", "FMHub_Pickup_Handedover", "LMHub_LHUnloaded", "FMhub_Pickup_Handedover_to_Station"]',
    '    });',
    '  } else if (ev.data.type === "KV2_SPX_AWB_PREVIEW") {',
    '    chrome.runtime.sendMessage({',
    '      type: "KV2_SPX_AWB_PREVIEW",',
    '      trackingNumbers: ev.data.trackingNumbers || []',
    '    });',
    '  }',
    '});',
    'chrome.runtime.onMessage.addListener((msg) => {',
    '  if (!msg || !msg.type) return;',
    '  window.postMessage({ source: "KV2_SPX_EXT", ...msg }, "*");',
    '});'
  ].join('\n');

    const backgroundJs = [
    'const JOB_KEY = "KV2_ACTIVE_SPX_JOB";',
    'const AWB_JOB_KEY = "KV2_ACTIVE_AWB_JOB";',
    'const handledDownloadIds = new Set();',
    'const jobChunksMem = new Map();',
    '',
    'async function getJob() {',
    '  const res = await chrome.storage.local.get(JOB_KEY);',
    '  const job = res[JOB_KEY] || null;',
    '  if (job && (Date.now() - job.startedAt > 15 * 60 * 1000)) {',
    '    jobChunksMem.delete(job.startedAt);',
    '    await chrome.storage.local.remove(JOB_KEY);',
    '    return null;',
    '  }',
    '  return job;',
    '}',
    'async function setJob(job) {',
    '  if (!job) await chrome.storage.local.remove(JOB_KEY);',
    '  else await chrome.storage.local.set({ [JOB_KEY]: job });',
    '}',
    'async function getAwbJob() {',
    '  const res = await chrome.storage.local.get(AWB_JOB_KEY);',
    '  const job = res[AWB_JOB_KEY] || null;',
    '  if (job && (Date.now() - job.startedAt > 5 * 60 * 1000)) {',
    '    await chrome.storage.local.remove(AWB_JOB_KEY);',
    '    return null;',
    '  }',
    '  return job;',
    '}',
    'async function setAwbJob(job) {',
    '  if (!job) await chrome.storage.local.remove(AWB_JOB_KEY);',
    '  else await chrome.storage.local.set({ [AWB_JOB_KEY]: job });',
    '}',
    'function sendToWebApp(job, payload) {',
    '  if (!job || !job.webappTabId) return;',
    '  chrome.tabs.sendMessage(job.webappTabId, { jobType: job.jobType || "DOI_DES", ...payload }).catch(() => {});',
    '}',
    'function arrayBufferToBase64(buffer) {',
    '  const bytes = new Uint8Array(buffer);',
    '  let binary = "";',
    '  const chunk = 0x8000;',
    '  for (let i = 0; i < bytes.length; i += chunk) {',
    '    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));',
    '  }',
    '  return btoa(binary);',
    '}',
    'function base64ToArrayBuffer(b64) {',
    '  const bin = atob(b64);',
    '  const bytes = new Uint8Array(bin.length);',
    '  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);',
    '  return bytes.buffer;',
    '}',
    'function extractFileNameFromHeader(cdHeader, fallbackUrl) {',
    '  if (cdHeader) {',
    '    const mUtf = cdHeader.match(/filename\\*=UTF-8\'\'([^;]+)/i);',
    '    if (mUtf) return decodeURIComponent(mUtf[1].trim());',
    '    const mStd = cdHeader.match(/filename="?([^";]+)"?/i);',
    '    if (mStd) return mStd[1].trim();',
    '  }',
    '  const pathPart = (fallbackUrl || "").split("?")[0].split("/").pop() || "";',
    '  return pathPart || "export_forward_order.csv";',
    '}',
    '',
    '// Gộp nhiều file CSV từ các lượt chia nhỏ & lọc trùng 100% theo Order ID (cột đầu)',
    'function mergeDownloadedChunks(chunks) {',
    '  if (!chunks || chunks.length === 0) return null;',
    '  if (chunks.length === 1) {',
    '    return { fileName: chunks[0].fileName, base64: arrayBufferToBase64(chunks[0].buffer), mergedRows: null };',
    '  }',
    '  const decoder = new TextDecoder("utf-8");',
    '  let headerLine = "";',
    '  const seenIds = new Set();',
    '  const mergedLines = [];',
    '  for (const ch of chunks) {',
    '    const bytes = new Uint8Array(ch.buffer);',
    '    const isZip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;',
    '    if (isZip) continue;',
    '    const text = decoder.decode(bytes).replace(/^\\uFEFF/, "");',
    '    const lines = text.split(/\\r?\\n/);',
    '    if (lines.length < 2) continue;',
    '    if (!headerLine) headerLine = lines[0];',
    '    for (let i = 1; i < lines.length; i++) {',
    '      const ln = lines[i];',
    '      if (!ln || !ln.trim()) continue;',
    '      const commaIdx = ln.indexOf(",");',
    '      const firstCol = (commaIdx !== -1 ? ln.slice(0, commaIdx) : ln).replace(/^"|"$/g, "").trim();',
    '      if (!firstCol) continue;',
    '      if (seenIds.has(firstCol)) continue;',
    '      seenIds.add(firstCol);',
    '      mergedLines.push(ln);',
    '    }',
    '  }',
    '  const fullCsv = [headerLine, ...mergedLines].join("\\n");',
    '  const encoded = new TextEncoder().encode(fullCsv);',
    '  return {',
    '    fileName: "export_forward_order_merged_" + chunks.length + "_files.csv",',
    '    base64: arrayBufferToBase64(encoded.buffer),',
    '    mergedRows: mergedLines.length',
    '  };',
    '}',
    '',
    'async function armMainWorldInterceptor(tabId, durationMs) {',
    '  if (!tabId) return;',
    '  await chrome.scripting.executeScript({',
    '    target: { tabId },',
    '    world: "MAIN",',
    '    args: [durationMs || 60000],',
    '    func: (durMs) => {',
    '      window.__kv2ExpectDownloadUntil = Date.now() + durMs;',
    '      if (window.__kv2HookInstalled) return;',
    '      window.__kv2HookInstalled = true;',
    '      const isArmed = () => Date.now() < (window.__kv2ExpectDownloadUntil || 0);',
    '      const toB64 = (buffer) => {',
    '        const bytes = new Uint8Array(buffer);',
    '        let bin = "";',
    '        for (let i = 0; i < bytes.length; i += 0x8000) {',
    '          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));',
    '        }',
    '        return btoa(bin);',
    '      };',
    '      const captureUrl = (url, hint) => {',
    '        if (!url || typeof url !== "string") return false;',
    '        const u = url.trim();',
    '        if (!u || u.startsWith("javascript:") || u.startsWith("#")) return false;',
    '        if (u.startsWith("blob:")) {',
    '          fetch(u).then(r => r.arrayBuffer()).then(buf => {',
    '            window.__kv2ExpectDownloadUntil = 0;',
    '            window.postMessage({ source: "KV2_SPX_MAIN", type: "SPX_CAPTURED_FILE_BASE64", fileName: hint || "export_forward_order.csv", base64: toB64(buf) }, "*");',
    '          }).catch(() => {});',
    '          return true;',
    '        }',
    '        if (/^https?:\\/\\//i.test(u) || u.startsWith("/")) {',
    '          const abs = new URL(u, window.location.href).href;',
    '          window.__kv2ExpectDownloadUntil = 0;',
    '          window.postMessage({ source: "KV2_SPX_MAIN", type: "SPX_CAPTURED_URL", url: abs, fileName: hint || "" }, "*");',
    '          return true;',
    '        }',
    '        return false;',
    '      };',
    '      const origOpen = window.open;',
    '      window.open = function(url) {',
    '        if (isArmed() && url && captureUrl(String(url), "")) return null;',
    '        return origOpen.apply(this, arguments);',
    '      };',
    '      const origClick = HTMLAnchorElement.prototype.click;',
    '      HTMLAnchorElement.prototype.click = function() {',
    '        if (isArmed() && this.href) {',
    '          const hint = this.getAttribute("download") || "";',
    '          if (captureUrl(this.href, hint)) return;',
    '        }',
    '        return origClick.apply(this, arguments);',
    '      };',
    '    }',
    '  }).catch(() => {});',
    '}',
    '',
    'async function storeCapturedChunk(job, fileName, buffer) {',
    '  const list = jobChunksMem.get(job.startedAt) || [];',
    '  list.push({ fileName: fileName || "export_forward_order.csv", buffer });',
    '  jobChunksMem.set(job.startedAt, list);',
    '  if (job.spxTabId) {',
    '    chrome.tabs.sendMessage(job.spxTabId, { type: "SPX_BATCH_CAPTURED", count: list.length }).catch(() => {});',
    '  }',
    '}',
    '',
    'async function processCapturedFileUrl(job, fileUrl, fileNameHint) {',
    '  try {',
    '    let resp = await fetch(fileUrl, { credentials: "include" }).catch(() => null);',
    '    if (!resp || !resp.ok) resp = await fetch(fileUrl, { credentials: "omit" });',
    '    if (!resp.ok) throw new Error("HTTP " + resp.status);',
    '    const buf = await resp.arrayBuffer();',
    '    if (!buf || buf.byteLength < 20) throw new Error("File tải về bị rỗng");',
    '    const cd = resp.headers.get("content-disposition") || "";',
    '    const fileName = fileNameHint || extractFileNameFromHeader(cd, fileUrl);',
    '    await storeCapturedChunk(job, fileName, buf);',
    '  } catch (err) {',
    '    sendToWebApp(job, { type: "KV2_SPX_ERROR", message: "Lỗi đọc luồng file SPX (" + err.message + ")." });',
    '    jobChunksMem.delete(job.startedAt);',
    '    await setJob(null);',
    '  }',
    '}',
    '',
        'chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {',
    '  if (!msg || !msg.type) return;',
    '  if (msg.type === "SPX_BG_SLEEP") {',
    '    const ms = Math.min(15000, Math.max(10, Number(msg.ms) || 50));',
    '    setTimeout(() => { try { sendResponse(true); } catch (e) {} }, ms);',
    '    return true;',
    '  }',

    '  (async () => {',
    '    // === LUỒNG 1: AWB PRINT PREVIEW ===',
    '    if (msg.type === "KV2_SPX_AWB_PREVIEW" && sender.tab) {',
    '      const list = Array.isArray(msg.trackingNumbers) ? msg.trackingNumbers.filter(Boolean) : [];',
    '      if (list.length === 0) return;',
    '      const oldAwb = await getAwbJob();',
    '      if (oldAwb && oldAwb.awbWinId) chrome.windows.remove(oldAwb.awbWinId).catch(() => {});',
    '      const awbJob = { webappTabId: sender.tab.id, jobType: msg.jobType || "DOI_DES", awbWinId: null, awbTabId: null, trackingNumbers: list, startedAt: Date.now(), executed: false };',
    '      await setAwbJob(awbJob);',
    '      sendToWebApp(awbJob, { type: "KV2_AWB_STATUS", text: "Đang mở SPX AWB Print cho " + list.length + " đơn cần nhập kho..." });',
    '      const win = await chrome.windows.create({ url: "https://spx.shopee.vn/#/order/awb-print", type: "popup", width: 1320, height: 860, focused: true });',
    '      if (win) {',
    '        awbJob.awbWinId = win.id;',
    '        awbJob.awbTabId = win.tabs && win.tabs[0] ? win.tabs[0].id : null;',
    '        await setAwbJob(awbJob);',
    '      }',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_AWB_READY") {',
    '      const awbJob = await getAwbJob();',
    '      if (!awbJob || awbJob.executed || sender.tab?.id !== awbJob.awbTabId) return;',
    '      awbJob.executed = true;',
    '      await setAwbJob(awbJob);',
    '      sendToWebApp(awbJob, { type: "KV2_AWB_STATUS", text: "Đã vào AWB Print! Đang điền mã đơn & bấm Preview..." });',
    '      chrome.tabs.sendMessage(awbJob.awbTabId, { type: "RUN_SPX_AWB_PREVIEW", trackingNumbers: awbJob.trackingNumbers }).catch(() => {});',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_AWB_STATUS" || msg.type === "SPX_AWB_ERROR") {',
    '      const awbJob = await getAwbJob();',
    '      if (awbJob && sender.tab?.id === awbJob.awbTabId) {',
    '        sendToWebApp(awbJob, { type: msg.type === "SPX_AWB_ERROR" ? "KV2_AWB_ERROR" : "KV2_AWB_STATUS", text: msg.text || msg.message, done: Boolean(msg.done) });',
    '        if (msg.done || msg.type === "SPX_AWB_ERROR") await setAwbJob(null);',
    '      }',
    '      return;',
    '    }',
    '',
    '    // === LUỒNG 2: AUTO EXPORT ĐA LƯỢT (KHÔNG GIỚI HẠN 10K ĐƠN) ===',
        '    // === LUỒNG 2: AUTO EXPORT CHẠY NGẦM PHÍA SAU WEBAPP (KHÔNG BỊ ĐÓNG BĂNG) ===',
    '    if (msg.type === "KV2_SPX_START" && sender.tab) {',
    '      const oldJob = await getJob();',
    '      if (oldJob) {',
    '        jobChunksMem.delete(oldJob.startedAt);',
    '        if (oldJob.spxWinId) chrome.windows.remove(oldJob.spxWinId).catch(() => {});',
    '      }',
    '      const startedAt = Date.now();',
    '      const webappWinId = sender.tab.windowId;',
    '      jobChunksMem.set(startedAt, []);',
    '      const newJob = {',
    '        webappTabId: sender.tab.id,',
    '        webappWinId,',
    '        jobType: msg.jobType || "DOI_DES",',
    '        currentStation: msg.currentStation || "",',
    '        spxWinId: null,',
    '        spxTabId: null,',
    '        statuses: msg.statuses || ["FMHub_Pickup_Done", "LMHub_Received", "FMHub_Pickup_Handedover", "LMHub_LHUnloaded", "FMhub_Pickup_Handedover_to_Station"],',
    '        startedAt,',
    '        loggedIn: false,',
    '        loginShown: false',
    '      };',
    '      await setJob(newJob);',
    '      sendToWebApp(newJob, { type: "KV2_SPX_PROGRESS", pct: 8, text: "Đang mở phiên SPX chạy ngầm phía sau..." });',
    '      const webWin = webappWinId ? await chrome.windows.get(webappWinId).catch(() => null) : null;',
    '      const popW = webWin && webWin.width ? Math.min(1260, Math.max(960, webWin.width - 80)) : 1220;',
    '      const popH = webWin && webWin.height ? Math.min(820, Math.max(660, webWin.height - 80)) : 780;',
    '      const popLeft = webWin && typeof webWin.left === "number" ? Math.max(0, webWin.left + 40) : 40;',
    '      const popTop = webWin && typeof webWin.top === "number" ? Math.max(0, webWin.top + 40) : 40;',
    '      const win = await chrome.windows.create({',
    '        url: "https://spx.shopee.vn/#/orderTracking",',
    '        type: "popup",',
    '        width: popW,',
    '        height: popH,',
    '        left: popLeft,',
    '        top: popTop,',
    '        focused: false',
    '      });',
    '      if (win) {',
    '        newJob.spxWinId = win.id;',
    '        newJob.spxTabId = win.tabs && win.tabs[0] ? win.tabs[0].id : null;',
    '        await setJob(newJob);',
    '      }',
    '      if (webappWinId) {',
    '        chrome.windows.update(webappWinId, { focused: true }).catch(() => {});',
    '        setTimeout(() => { chrome.windows.update(webappWinId, { focused: true }).catch(() => {}); }, 250);',
    '      }',
    '      sendToWebApp(newJob, { type: "KV2_SPX_PROGRESS", pct: 14, text: "Đang nạp trang SPX Order Tracking (đang chạy ngầm)..." });',
    '      return;',
    '    }',
    '',
    '    const job = await getJob();',
    '    if (msg.type === "SPX_KEEP_ALIVE") return;',
    '    if (!job) return;',
    '    const isJobTab = (sender.tab?.id === job.spxTabId) || (job.spxWinId && sender.tab?.windowId === job.spxWinId);',
    '    if (!isJobTab) return;',
    '    if (!job.spxTabId && sender.tab?.id) { job.spxTabId = sender.tab.id; await setJob(job); }',
    '    if (msg.type === "SPX_WAITING_LOGIN") {',
    '      if (!job.loggedIn && (Date.now() - job.startedAt > 5000)) {',
    '        if (!job.loginShown && job.spxWinId) {',
    '          job.loginShown = true;',
    '          await setJob(job);',
    '          chrome.windows.update(job.spxWinId, { state: "normal", focused: true }).catch(() => {});',
    '        }',
    '        sendToWebApp(job, { type: "KV2_SPX_PROGRESS", pct: 18, text: "Chưa đăng nhập SPX! Vui lòng đăng nhập trên cửa sổ vừa hiện (xong sẽ tự ẩn chạy ngầm)...", color: "bg-warning text-dark" });',
    '      } else {',
    '        sendToWebApp(job, { type: "KV2_SPX_PROGRESS", pct: 16, text: "Đang kiểm tra phiên đăng nhập SPX (chạy ngầm)..." });',
    '      }',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_LOGGED_IN" && !job.loggedIn) {',
    '      job.loggedIn = true;',
    '      await setJob(job);',
    '      if (job.webappWinId) {',
    '        chrome.windows.update(job.webappWinId, { focused: true }).catch(() => {});',
    '      }',
    '      sendToWebApp(job, { type: "KV2_SPX_PROGRESS", pct: 22, text: "Đã kết nối SPX & ẩn cửa sổ chạy ngầm! Bắt đầu thiết lập bộ lọc..." });',
    '      await armMainWorldInterceptor(job.spxTabId, 300000);',
    '      chrome.tabs.sendMessage(job.spxTabId, { type: "RUN_SPX_FILTER_EXPORT", statuses: job.statuses, currentStation: job.currentStation || "" }).catch(() => {});',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_ARM_INTERCEPTOR") {',
    '      await armMainWorldInterceptor(job.spxTabId, 90000);',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_BRIEF_FOCUS") {',
    '      if (job.spxWinId) chrome.windows.update(job.spxWinId, { state: "normal", focused: true }).catch(() => {});',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_HIDE_BACK") {',
    '      if (job.webappWinId) chrome.windows.update(job.webappWinId, { focused: true }).catch(() => {});',
    '      return;',
    '    }',

    '    if (msg.type === "SPX_CAPTURED_URL" && msg.url) {',
    '      await processCapturedFileUrl(job, msg.url, msg.fileName || "");',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_CAPTURED_FILE_BASE64" && msg.base64) {',
    '      await storeCapturedChunk(job, msg.fileName || "export_forward_order.csv", base64ToArrayBuffer(msg.base64));',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_ALL_BATCHES_DONE") {',
    '      const chunks = jobChunksMem.get(job.startedAt) || [];',
    '      jobChunksMem.delete(job.startedAt);',
    '      await setJob(null);',
    '      if (job.spxWinId) chrome.windows.remove(job.spxWinId).catch(() => {});',
    '      if (chunks.length === 0) {',
    '        sendToWebApp(job, { type: "KV2_SPX_ERROR", message: "Không tải được file dữ liệu nào từ SPX!" });',
    '        return;',
    '      }',
    '      sendToWebApp(job, { type: "KV2_SPX_PROGRESS", pct: 78, text: "Đang gộp " + chunks.length + " file tải về & lọc trùng mã đơn..." });',
    '      const merged = mergeDownloadedChunks(chunks);',
    '      if (!merged) {',
    '        sendToWebApp(job, { type: "KV2_SPX_ERROR", message: "Lỗi khi gộp các file CSV từ SPX!" });',
    '        return;',
    '      }',
    '      sendToWebApp(job, { type: "KV2_SPX_PROGRESS", pct: 80, text: "Đã đóng phiên SPX chạy ngầm — Đang chuyển file sang Web App..." });',
    '      sendToWebApp(job, { type: "KV2_SPX_FILE_DATA", fileName: merged.fileName, base64: merged.base64 });',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_STEP_PROGRESS") {',
    '      sendToWebApp(job, { type: "KV2_SPX_PROGRESS", pct: msg.pct, text: msg.text, color: msg.color || "bg-primary" });',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_NEED_MANUAL_DOWNLOAD") {',
    '      await armMainWorldInterceptor(job.spxTabId, 120000);',
    '      if (job.spxWinId) chrome.windows.update(job.spxWinId, { state: "normal", focused: true }).catch(() => {});',
    '      sendToWebApp(job, { type: "KV2_SPX_PROGRESS", pct: 72, text: msg.text || "Hãy bấm Download trong Latest Task — hệ thống sẽ tự bắt file.", color: "bg-info" });',
    '      return;',
    '    }',
    '    if (msg.type === "SPX_STEP_ERROR") {',
    '      if (job.spxWinId) chrome.windows.remove(job.spxWinId).catch(() => {});',
    '      sendToWebApp(job, { type: "KV2_SPX_ERROR", message: msg.message });',
    '      jobChunksMem.delete(job.startedAt);',
    '      await setJob(null);',
    '    }',

    '  })();',
    '});',
    '',
    'chrome.downloads.onCreated.addListener(async (item) => {',
    '  if (!item || handledDownloadIds.has(item.id)) return;',
    '  const job = await getJob();',
    '  if (!job) return;',
    '  const fileUrl = item.finalUrl || item.url || "";',
    '  const referrer = item.referrer || "";',
    '  const isTarget = /export_forward_order|shopee|spx|susercontent/i.test(fileUrl) || /spx\\.shopee\\.vn/i.test(referrer);',
    '  if (!isTarget || !fileUrl || fileUrl.startsWith("blob:")) return;',
    '  handledDownloadIds.add(item.id);',
    '  chrome.downloads.cancel(item.id).catch(() => {});',
    '  chrome.downloads.erase({ id: item.id }).catch(() => {});',
    '  await processCapturedFileUrl(job, fileUrl, "");',
    '});',
    '',

    'chrome.downloads.onChanged.addListener(async (delta) => {',
    '  if (!delta.state || delta.state.current !== "complete") return;',
    '  if (handledDownloadIds.has(delta.id)) return;',
    '  const job = await getJob();',
    '  if (!job) return;',
    '  const items = await chrome.downloads.search({ id: delta.id });',
    '  const item = items && items[0];',
    '  if (!item) return;',
    '  const fileNameOnly = (item.filename || "").split(/[\\\\/]/).pop() || "";',
    '  const fileUrl = item.finalUrl || item.url || "";',
    '  const referrer = item.referrer || "";',
    '  const isTargetFile = /\\.(csv|xlsx|xls)$/i.test(fileNameOnly) || /export_forward_order|order|shopee|spx/i.test(fileNameOnly) || /spx\\.shopee\\.vn/i.test(referrer) || /shopee|spx|susercontent/i.test(fileUrl);',
    '  if (!isTargetFile) return;',
    '  handledDownloadIds.add(delta.id);',
    '  if (fileUrl && !fileUrl.startsWith("blob:")) {',
    '    await processCapturedFileUrl(job, fileUrl, fileNameOnly);',
    '  }',
    '});'
  ].join('\n');


  const contentSpxJs = [
        'const sleep = (ms) => new Promise((resolve) => {',
    '  if (!ms || ms <= 0) return resolve();',
    '  let settled = false;',
    '  const done = () => { if (!settled) { settled = true; resolve(); } };',
    '  try { chrome.runtime.sendMessage({ type: "SPX_BG_SLEEP", ms }, done); } catch (e) { setTimeout(done, ms); return; }',
    '  setTimeout(done, ms + 2000);',
    '});',

    'let isRunningExport = false;',
    'let hasReportedAwbReady = false;',
    '',
    'window.addEventListener("message", (ev) => {',
    '  if (!ev.data || ev.data.source !== "KV2_SPX_MAIN") return;',
    '  chrome.runtime.sendMessage(ev.data).catch(() => {});',
    '});',
    '',
        'function findButtonByText(labelText) {',
    '  const buttons = Array.from(document.querySelectorAll("button, .ssc-button, .ant-btn"));',
    '  return buttons.find(b => (b.textContent || b.innerText || "").replace(/\\s+/g, " ").trim().toLowerCase() === labelText.toLowerCase());',
    '}',
    '',
    'function triggerRealClick(el) {',
    '  if (!el) return;',
    '  try { el.scrollIntoView({ block: "center" }); } catch (e) {}',
    '  try { el.click(); } catch (e) {',
    '    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));',
    '  }',
    '}',

    'function setNativeInputValue(inputEl, val) {',
    '  const proto = inputEl.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;',
    '  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;',
    '  if (setter) setter.call(inputEl, val);',
    '  else inputEl.value = val;',
    '  inputEl.dispatchEvent(new Event("input", { bubbles: true }));',
    '  inputEl.dispatchEvent(new Event("change", { bubbles: true }));',
    '}',
    '',
    '// Theo dõi trạng thái tải trang Order Tracking & AWB Print',
        'const pageWatcher = setInterval(() => {',
    '  const url = window.location.href;',
    '  const bodyTxt = document.body?.innerText || "";',
    '  if (url.includes("awb-print")) {',
    '    if (!hasReportedAwbReady && document.querySelector("textarea") && findButtonByText("Confirm")) {',
    '      hasReportedAwbReady = true;',
    '      clearInterval(pageWatcher);',
    '      chrome.runtime.sendMessage({ type: "SPX_AWB_READY" });',
    '    }',
    '    return;',
    '  }',
    '  if (url.includes("orderTracking")) {',
    '    if (isRunningExport) { clearInterval(pageWatcher); return; }',
    '    if (bodyTxt.includes("Order Status") && bodyTxt.includes("Search")) {',
    '      chrome.runtime.sendMessage({ type: "SPX_LOGGED_IN" });',
    '    } else {',
    '      chrome.runtime.sendMessage({ type: "SPX_WAITING_LOGIN" });',
    '    }',
    '  }',
    '}, 350);',

    '',
    '// === TỰ ĐỘNG ĐIỀN MÃ -> CONFIRM -> TICK SELECT ALL ACROSS ALL PAGES -> BẤM PREVIEW ===',
        'function getSelectedCountAwb() {',
    '  const txt = document.body?.innerText || "";',
    '  const m = txt.match(/(\\d+)\\s+selected/i);',
    '  return m ? parseInt(m[1], 10) : 0;',
    '}',
    '',
    'function findCheckboxByLabelText(labelRegex) {',
    '  const candidates = Array.from(document.querySelectorAll("label, span, div")).filter(el => {',
    '    const t = (el.textContent || "").replace(/\\s+/g, " ").trim();',
    '    return labelRegex.test(t);',
    '  });',
    '  if (candidates.length === 0) return null;',
    '  const withInput = candidates.find(el => el.querySelector("input[type=checkbox]"));',
    '  const baseEl = withInput || candidates[candidates.length - 1];',
    '  let wrap = baseEl;',
    '  for (let i = 0; i < 4 && wrap; i++) {',
    '    const cb = wrap.querySelector("input[type=checkbox]");',
    '    if (cb) return { label: wrap.tagName === "LABEL" ? wrap : baseEl, input: cb, box: wrap.querySelector("[class*=checkbox-inner], [class*=checkbox-box]") };',
    '    wrap = wrap.parentElement;',
    '  }',
    '  return { label: baseEl, input: null, box: null };',
    '}',
    '',
    'async function runAutoAwbPrintPreview(trackingNumbers) {',
    '  try {',
    '    const batchTab = Array.from(document.querySelectorAll("div, span, a, button")).find(el => el.children.length === 0 && (el.innerText || "").trim() === "Batch Print Mode");',
    '    if (batchTab) { triggerRealClick(batchTab); await sleep(350); }',
    '',
    '    const btnClear = findButtonByText("Clear");',
    '    const taBefore = document.querySelector("textarea");',
    '    if (btnClear && taBefore && taBefore.value.trim()) { triggerRealClick(btnClear); await sleep(300); }',
    '',
    '    const textArea = document.querySelector("textarea");',
    '    if (!textArea) throw new Error("Không tìm thấy ô nhập mã vận đơn trên trang AWB Print!");',
    '    textArea.focus();',
    '    setNativeInputValue(textArea, trackingNumbers.join("\\n"));',
    '    await sleep(400);',
    '',
    '    const btnConfirm = findButtonByText("Confirm");',
    '    if (!btnConfirm) throw new Error("Không tìm thấy nút Confirm trên trang AWB Print!");',
    '    triggerRealClick(btnConfirm);',
    '',
    '    // Đợi bảng kết quả nạp xong dòng đơn',
    '    let rowsLoaded = false;',
    '    const waitStart = Date.now();',
    '    const firstCode = (trackingNumbers[0] || "").toUpperCase();',
    '    while (Date.now() - waitStart < 15000) {',
    '      const rows = Array.from(document.querySelectorAll("tbody tr, [class*=table-row], [role=row]"));',
    '      const hasRow = rows.some(tr => {',
    '        const t = (tr.innerText || "").toUpperCase();',
    '        return (firstCode && t.includes(firstCode)) || /VN[0-9A-Z]{6,}/.test(t);',
    '      });',
    '      if (hasRow) { rowsLoaded = true; break; }',
    '      await sleep(350);',
    '    }',
    '    if (!rowsLoaded) throw new Error("Hết thời gian chờ bảng AWB Print nạp đơn!");',
    '    await sleep(500);',
    '',
    '    // Tick "Select all across all pages" (chỉ bấm 1 lần mỗi lượt & kiểm tra số đơn selected > 0)',
    '    const targetAll = findCheckboxByLabelText(/^select all across all pages$/i);',
    '    if (targetAll && getSelectedCountAwb() === 0) {',
    '      triggerRealClick(targetAll.input || targetAll.box || targetAll.label);',
    '      await sleep(500);',
    '    }',
    '    if (targetAll && getSelectedCountAwb() === 0) {',
    '      triggerRealClick(targetAll.label);',
    '      await sleep(500);',
    '    }',
    '    // Dự phòng: nếu Select all across all pages chưa ăn thì tick Select current page',
    '    if (getSelectedCountAwb() === 0) {',
    '      const targetCur = findCheckboxByLabelText(/^select current page$/i);',
    '      if (targetCur) {',
    '        triggerRealClick(targetCur.input || targetCur.label);',
    '        await sleep(500);',
    '      }',
    '    }',
    '',
    '    // Đợi nút Preview mở khóa (không còn disabled) rồi bấm đúng 1 lần',
    '    let btnPreview = null;',
    '    const waitPrevStart = Date.now();',
    '    while (Date.now() - waitPrevStart < 6000) {',
    '      const b = findButtonByText("Preview");',
    '      const isDis = !b || b.disabled || b.getAttribute("disabled") !== null || /disabled/i.test(b.className || "");',
    '      if (b && !isDis && getSelectedCountAwb() > 0) { btnPreview = b; break; }',
    '      await sleep(300);',
    '    }',
    '    if (!btnPreview) throw new Error("Chưa mở khóa được nút Preview (ô Select all across all pages chưa được chọn)!");',
    '    btnPreview.click();',
    '    chrome.runtime.sendMessage({ type: "SPX_AWB_STATUS", text: "✅ Đã tick Select all across all pages (" + getSelectedCountAwb() + " đơn) và bấm Preview! Dùng máy PDA quét mã để nhập kho.", done: true });',
    '  } catch (err) {',
    '    chrome.runtime.sendMessage({ type: "SPX_AWB_ERROR", message: err.message });',
    '  }',
    '}',

    '',
            'function findSelectContainerByLabel(labelText) {',
    '  const target = labelText.trim().toLowerCase();',
    '  const labels = Array.from(document.querySelectorAll("label, span, div"));',
    '  const matches = labels.filter(el => el.children.length === 0 && !el.closest("table, thead, tbody") && (el.innerText || "").replace(/[:*]/g, "").trim().toLowerCase() === target);',
    '  for (const lbl of matches) {',
    '    let parent = lbl.parentElement;',
    '    for (let i = 0; i < 5 && parent; i++) {',
    '      const selectBox = parent.querySelector(".ssc-select, .ant-select, [role=combobox]");',
    '      if (selectBox) return selectBox;',
    '      parent = parent.parentElement;',
    '    }',
    '  }',
    '  return null;',
    '}',
    '',
    'function clickDropdownOptionSafe(el) {',
    '  if (!el) return;',
    '  try { el.scrollIntoView({ block: "center" }); } catch (e) {}',
    '  ["mousedown", "mouseup", "click"].forEach(evtName => {',
    '    try { el.dispatchEvent(new MouseEvent(evtName, { bubbles: true, cancelable: true, view: window })); } catch (e) {}',
    '  });',
    '}',
    '',
    'function findVisibleStationOption(stationName, selectBox) {',
    '  const targetLower = stationName.trim().toLowerCase();',
    '  const shortKey = targetLower.includes("sdd-01") ? "sdd-01" : targetLower;',
    '  const isDropdownCandidate = (el) => {',
    '    if (!el || selectBox.contains(el)) return false;',
    '    if (el.closest("aside, nav, header, table, [class*=sider], [class*=sidebar]")) return false;',
    '    const cs = window.getComputedStyle(el);',
    '    return cs.display !== "none" && cs.visibility !== "hidden";',
    '  };',
    '  const optSelectors = ".ssc-option, .ssc-select-option, .ssc-select-item, .ssc-select-dropdown-menu-item, .ssc-dropdown-item, .ant-select-item-option, li[role=option], [role=option], [class*=select-option], [class*=option-item]";',
    '  const stdOpts = Array.from(document.querySelectorAll(optSelectors)).filter(isDropdownCandidate);',
    '  let hit = stdOpts.find(o => (o.innerText || o.textContent || "").trim().toLowerCase() === targetLower);',
    '  if (!hit) hit = stdOpts.find(o => (o.innerText || o.textContent || "").trim().toLowerCase().includes(targetLower));',
    '  if (!hit && shortKey) hit = stdOpts.find(o => (o.innerText || o.textContent || "").trim().toLowerCase().includes(shortKey));',
    '  if (hit) return hit;',
    '  const poppers = Array.from(document.querySelectorAll(".ssc-popper, .ssc-select-dropdown, .ssc-dropdown, .ant-select-dropdown, [role=listbox], [class*=popper], [class*=dropdown]"));',
    '  for (const pop of poppers) {',
    '    const csPop = window.getComputedStyle(pop);',
    '    if (csPop.display === "none" || csPop.visibility === "hidden") continue;',
    '    const nodes = Array.from(pop.querySelectorAll("li, div, span")).filter(isDropdownCandidate);',
    '    const exact = nodes.find(el => {',
    '      const t = (el.innerText || el.textContent || "").trim().toLowerCase();',
    '      return (t === targetLower || t.includes(shortKey)) && el.children.length <= 2;',
    '    });',
    '    if (exact) return exact;',
    '  }',
    '  return null;',
    '}',
    '',
    'async function selectCurrentStationOnSpx(stationName) {',
    '  if (!stationName) return;',
    '  const selectBox = findSelectContainerByLabel("Current Station");',
    '  if (!selectBox) throw new Error("Không tìm thấy ô bộ lọc Current Station trên trang SPX!");',
    '  try { selectBox.scrollIntoView({ block: "center" }); } catch (e) {}',
    '  const targetShort = stationName.toLowerCase().includes("sdd-01") ? "sdd-01" : stationName.toLowerCase();',
    '  const isAlreadyPicked = () => (selectBox.innerText || "").toLowerCase().includes(targetShort);',
    '  if (isAlreadyPicked()) return;',
    '  const tryPickStationOnce = async () => {',
    '    for (let i = 0; i < 10; i++) {',
    '      const rm = selectBox.querySelector(".ssc-tag-close, .ant-select-selection-item-remove, [class*=tag-close], .ssc-select-clear, .ant-select-clear");',
    '      if (!rm) break;',
    '      try { rm.click(); } catch (e) { clickDropdownOptionSafe(rm); }',
    '      await sleep(60);',
    '    }',
    '    try { selectBox.click(); } catch (e) {}',
    '    clickDropdownOptionSafe(selectBox);',
    '    await sleep(250);',
    '    const searchKeywords = [stationName, "52-HCM SDD-01", "SDD-01"];',
    '    for (const kw of searchKeywords) {',
    '      const searchInput = selectBox.querySelector("input:not([type=hidden])") || document.activeElement;',
    '      if (searchInput && searchInput.tagName === "INPUT") {',
    '        searchInput.focus();',
    '        setNativeInputValue(searchInput, "");',
    '        await sleep(60);',
    '        setNativeInputValue(searchInput, kw);',
    '        searchInput.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: kw.slice(-1) }));',
    '      }',
    '      let targetOpt = null;',
    '      const t0 = Date.now();',
    '      while (Date.now() - t0 < 2400) {',
    '        targetOpt = findVisibleStationOption(stationName, selectBox);',
    '        if (targetOpt) break;',
    '        await sleep(80);',
    '      }',
    '      if (targetOpt) {',
    '        triggerRealClick(targetOpt);',
    '        await sleep(160);',
    '        if (!isAlreadyPicked()) {',
    '          clickDropdownOptionSafe(targetOpt);',
    '          await sleep(160);',
    '        }',
    '        if (!isAlreadyPicked() && targetOpt.parentElement) {',
    '          clickDropdownOptionSafe(targetOpt.parentElement);',
    '          await sleep(160);',
    '        }',
    '        document.body.click();',
    '        await sleep(150);',
    '        if (isAlreadyPicked()) return true;',
    '      }',
    '    }',
    '    return isAlreadyPicked();',
    '  };',
    '  let ok = await tryPickStationOnce();',
    '  if (!ok) {',
    '    chrome.runtime.sendMessage({ type: "SPX_BRIEF_FOCUS" });',
    '    await sleep(280);',
    '    try {',
    '      ok = await tryPickStationOnce();',
    '    } finally {',
    '      chrome.runtime.sendMessage({ type: "SPX_HIDE_BACK" });',
    '    }',
    '  }',
    '  if (!ok) throw new Error("Không tìm thấy trạm [" + stationName + "] trong Current Station!");',
    '}',



        'function findOrderStatusSelectContainer() {',
    '  const labels = Array.from(document.querySelectorAll("label, span, div"));',
    '  const matches = labels.filter(el => el.children.length === 0 && !el.closest("table, thead, tbody") && (el.innerText || "").replace(/[:*]/g, "").trim() === "Order Status");',
    '  for (const statusLabel of matches) {',
    '    let parent = statusLabel.parentElement;',
    '    for (let i = 0; i < 5 && parent; i++) {',
    '      const selectBox = parent.querySelector(".ssc-select, .ant-select, [role=combobox]");',
    '      if (selectBox) return selectBox;',
    '      parent = parent.parentElement;',
    '    }',
    '  }',
    '  return null;',
    '}',
    '',
    'function getSelectedStatusTagCount(selectBox) {',
    '  if (!selectBox) return 0;',
    '  const closeIcons = selectBox.querySelectorAll(".ssc-tag-close, .ant-select-selection-item-remove, [class*=tag-close]");',
    '  if (closeIcons.length > 0) return closeIcons.length;',
    '  const tags = selectBox.querySelectorAll(".ssc-tag, .ssc-select-tag, .ant-select-selection-item");',
    '  return Array.from(tags).filter(t => (t.innerText || "").trim() && !(t.innerText || "").toLowerCase().includes("please select")).length;',
    '}',
    '',
    'function getFirstTrackingInTable() {',
    '  const firstRow = document.querySelector("tbody tr, [class*=table-tbody] [class*=table-row]");',
    '  return firstRow ? (firstRow.innerText || "").trim().slice(0, 80) : "";',
    '}',
    '',
    'async function selectStatusesOnSpx(statuses, pctStart, pctEnd) {',
    '  const selectBox = findOrderStatusSelectContainer();',
    '  if (!selectBox) throw new Error("Không tìm thấy ô bộ lọc Order Status trên trang SPX!");',
    '  try { selectBox.scrollIntoView({ block: "center" }); } catch (e) {}',
    '  const clearOldTags = async () => {',
    '    for (let i = 0; i < 20; i++) {',
    '      const rm = selectBox.querySelector(".ssc-tag-close, .ant-select-selection-item-remove, [class*=tag-close], .ssc-select-clear, .ant-select-clear");',
    '      if (!rm) break;',
    '      try { rm.click(); } catch (e) { clickDropdownOptionSafe(rm); }',
    '      await sleep(50);',
    '    }',
    '  };',
    '  const pickAllOnce = async () => {',
    '    await clearOldTags();',
    '    try { selectBox.click(); } catch (e) {}',
    '    clickDropdownOptionSafe(selectBox);',
    '    await sleep(220);',
    '    for (let idx = 0; idx < statuses.length; idx++) {',
    '      const st = statuses[idx];',
    '      const stLower = st.toLowerCase();',
    '      if (typeof pctStart === "number" && typeof pctEnd === "number") {',
    '        const stepPct = Math.round(pctStart + ((idx + 1) / Math.max(1, statuses.length)) * (pctEnd - pctStart));',
    '        chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: stepPct, text: "Đang chọn trạng thái (" + (idx + 1) + "/" + statuses.length + "): " + st + "..." });',
    '      }',
    '      const searchInput = selectBox.querySelector("input:not([type=hidden])") || document.activeElement;',
    '      if (searchInput && searchInput.tagName === "INPUT") {',
    '        searchInput.focus();',
    '        try { searchInput.click(); } catch (e) {}',
    '        setNativeInputValue(searchInput, "");',
    '        await sleep(50);',
    '        setNativeInputValue(searchInput, st);',
    '        searchInput.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: st.slice(-1) }));',
    '      }',
    '      let targetOpt = null;',
    '      const t0 = Date.now();',
    '      while (Date.now() - t0 < 1800) {',
    '        const options = Array.from(document.querySelectorAll(".ssc-option, .ssc-select-option, .ant-select-item-option, li[role=option], [role=option], [class*=select-option], [class*=option-item]")).filter(el => {',
    '          if (selectBox.contains(el)) return false;',
    '          const cs = window.getComputedStyle(el);',
    '          return cs.display !== "none" && cs.visibility !== "hidden";',
    '        });',
    '        targetOpt = options.find(opt => (opt.innerText || opt.textContent || "").trim().toLowerCase() === stLower);',
    '        if (targetOpt) break;',
    '        await sleep(60);',
    '      }',
    '      if (targetOpt) {',
    '        const beforeCnt = getSelectedStatusTagCount(selectBox);',
    '        const isSelected = targetOpt.getAttribute("aria-selected") === "true" || /(^|\\s)(selected|is-selected|ssc-option-selected|ant-select-item-option-selected)(\\s|$)/i.test(targetOpt.className || "");',
    '        if (!isSelected) {',
    '          triggerRealClick(targetOpt);',
    '          await sleep(100);',
    '          if (getSelectedStatusTagCount(selectBox) <= beforeCnt) {',
    '            clickDropdownOptionSafe(targetOpt);',
    '            await sleep(100);',
    '          }',
    '        }',
    '      }',
    '      if (searchInput && searchInput.tagName === "INPUT") {',
    '        setNativeInputValue(searchInput, "");',
    '        await sleep(50);',
    '      }',
    '    }',
    '    document.body.click();',
    '    await sleep(140);',
    '    return getSelectedStatusTagCount(selectBox);',
    '  };',
    '  let picked = await pickAllOnce();',
    '  if (picked < statuses.length) {',
    '    chrome.runtime.sendMessage({ type: "SPX_BRIEF_FOCUS" });',
    '    await sleep(280);',
    '    try {',
    '      picked = await pickAllOnce();',
    '    } finally {',
    '      chrome.runtime.sendMessage({ type: "SPX_HIDE_BACK" });',
    '    }',
    '  }',
    '  if (picked === 0 || picked < statuses.length) {',
    '    throw new Error("Chưa chọn đủ " + statuses.length + " trạng thái đơn trong ô Order Status (chỉ chọn được " + picked + ") — đã dừng để không Export nhầm toàn bộ dữ liệu SPX!");',
    '  }',
    '}',
    '',
    'function getTotalRecordsOnSpx() {',
    '  const txt = document.body?.innerText || "";',
    '  const m = txt.match(/Total\\s+([\\d,\\.]+)/i);',
    '  if (!m) return -1;',
    '  const num = parseInt(m[1].replace(/[^\\d]/g, ""), 10);',
    '  return isNaN(num) ? -1 : num;',
    '}',
    '',
    'function hasVisibleSpinner() {',
    '  const els = document.querySelectorAll(".ssc-spin-spinning, .ant-spin-spinning, .ssc-table-loading");',
    '  return Array.from(els).some(el => {',
    '    const st = window.getComputedStyle(el);',
    '    if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;',
    '    const r = el.getBoundingClientRect();',
    '    return r.width > 0 && r.height > 0;',
    '  });',
    '}',
    '',
    'async function clickSearchAndWaitTotal() {',
    '  const btnSearch = findButtonByText("Search");',
    '  if (!btnSearch) throw new Error("Không tìm thấy nút Search trên SPX!");',
    '  const prevTotal = getTotalRecordsOnSpx();',
    '  const prevRow = getFirstTrackingInTable();',
    '  triggerRealClick(btnSearch);',
    '  const tStart = Date.now();',
    '  while (Date.now() - tStart < 3000) {',
    '    if (hasVisibleSpinner() || getTotalRecordsOnSpx() !== prevTotal || getFirstTrackingInTable() !== prevRow) break;',
    '    await sleep(80);',
    '  }',
    '  const t0 = Date.now();',
    '  while (Date.now() - t0 < 20000) {',
    '    if (!hasVisibleSpinner()) break;',
    '    await sleep(120);',
    '  }',
    '  await sleep(350);',
    '  return getTotalRecordsOnSpx();',
    '}',


    'function findCreatedTimeInputs() {',
    '  const labels = Array.from(document.querySelectorAll("label, span, div"));',
    '  const lbl = labels.find(el => el.children.length === 0 && (el.innerText || "").replace(/[:*]/g, "").trim().toLowerCase() === "created time");',
    '  if (!lbl) return null;',
    '  let parent = lbl.parentElement;',
    '  for (let i = 0; i < 5 && parent; i++) {',
    '    const inputs = Array.from(parent.querySelectorAll("input"));',
    '    if (inputs.length >= 2) return { wrap: parent, startInput: inputs[0], endInput: inputs[1] };',
    '    parent = parent.parentElement;',
    '  }',
    '  return null;',
    '}',
    '',
    'async function setCreatedTimeRangeOnSpx(rangeArr) {',
    '  const box = findCreatedTimeInputs();',
    '  if (!box) return false;',
    '  if (!rangeArr) {',
    '    if (!box.startInput.value && !box.endInput.value) return true;',
    '    const clearBtn = box.wrap.querySelector("[class*=clear], [class*=close]");',
    '    if (clearBtn) { clearBtn.click(); await sleep(80); }',
    '    setNativeInputValue(box.startInput, "");',
    '    setNativeInputValue(box.endInput, "");',
    '    document.body.click();',
    '    await sleep(80);',
    '    return true;',
    '  }',
    '  const clearBtn = box.wrap.querySelector("[class*=clear], [class*=close]");',
    '  if (clearBtn) { clearBtn.click(); await sleep(100); }',
    '  const [sVal, eVal] = rangeArr;',
    '  box.startInput.focus();',
    '  clickDropdownOptionSafe(box.startInput);',
    '  setNativeInputValue(box.startInput, sVal);',
    '  box.startInput.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter", keyCode: 13 }));',
    '  await sleep(120);',
    '  box.endInput.focus();',
    '  clickDropdownOptionSafe(box.endInput);',
    '  setNativeInputValue(box.endInput, eVal);',
    '  box.endInput.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter", keyCode: 13 }));',
    '  await sleep(120);',
    '  document.body.click();',
    '  await sleep(100);',
    '  return true;',
    '}',
    '',
    'function buildCreatedDateChunks() {',
    '  const fmt = (daysAgo) => {',
    '    const d = new Date(Date.now() - daysAgo * 86400000);',
    '    const p = (n) => String(n).padStart(2, "0");',
    '    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());',
    '  };',
    '  return [',
    '    { range: [fmt(0), fmt(0)], label: "Hôm nay (" + fmt(0) + ")" },',
    '    { range: [fmt(1), fmt(1)], label: "Hôm qua (" + fmt(1) + ")" },',
    '    { range: [fmt(4), fmt(2)], label: fmt(4) + " → " + fmt(2) },',
    '    { range: [fmt(30), fmt(5)], label: fmt(30) + " → " + fmt(5) }',
    '  ];',
    '}',
    '',
    'function getTopExportTaskInfo() {',
    '  const headings = Array.from(document.querySelectorAll("div, span, h3, h4"));',
    '  const latestHeading = headings.find(el => el.children.length === 0 && (el.innerText || "").trim() === "Latest Task");',
    '  if (!latestHeading) return null;',
    '  let popover = latestHeading.parentElement;',
    '  for (let i = 0; i < 5 && popover; i++) {',
    '    if ((popover.innerText || "").includes("Forward Order")) break;',
    '    popover = popover.parentElement;',
    '  }',
    '  if (!popover) return null;',
    '  const forwardEls = Array.from(popover.querySelectorAll("*")).filter(el => el.children.length === 0 && (el.innerText || "").trim() === "Forward Order");',
    '  if (forwardEls.length === 0) return null;',
    '  let rowEl = forwardEls[0].parentElement;',
    '  let matchedRow = null;',
    '  for (let i = 0; i < 6 && rowEl && rowEl !== popover; i++) {',
    '    const txt = (rowEl.innerText || "").trim();',
    '    const countFO = (txt.match(/Forward Order/g) || []).length;',
    '    if (countFO > 1) break;',
    '    const hasTime = /\\d{4}-\\d{2}-\\d{2}\\s+\\d{2}:\\d{2}:\\d{2}/.test(txt);',
    '    const hasStatusOrBtn = /succeed|fail|%/i.test(txt) || Boolean(rowEl.querySelector("button, a, [role=button]"));',
    '    if (hasTime && hasStatusOrBtn) { matchedRow = rowEl; break; }',
    '    rowEl = rowEl.parentElement;',
    '  }',
    '  if (!matchedRow) return null;',
    '  const rowText = (matchedRow.innerText || "").trim();',
    '  const timeMatch = rowText.match(/\\d{4}-\\d{2}-\\d{2}\\s+\\d{2}:\\d{2}:\\d{2}/);',
    '  const pctMatch = rowText.match(/(\\d{1,3})\\s*%/);',
    '  const isSucceed = /succeed/i.test(rowText);',
    '  const isFailed = /fail/i.test(rowText);',
    '  const btns = Array.from(matchedRow.querySelectorAll("button, a, [role=button], .ssc-button, .ant-btn"));',
    '  const btnDownload = btns.find(b => /downlo/i.test((b.textContent || b.innerText || "").trim())) || null;',
    '  return { timestamp: timeMatch ? timeMatch[0] : "", pct: pctMatch ? parseInt(pctMatch[1], 10) : null, isSucceed, isFailed, btnDownload };',
    '}',
    '',
    'function parseSpxTimestampMs(tsStr) {',
    '  if (!tsStr) return 0;',
    '  const d = new Date(tsStr.replace(" ", "T"));',
    '  return isNaN(d.getTime()) ? 0 : d.getTime();',
    '}',
    '',
    'let batchCapturedResolver = null;',
    'function waitForBatchCapturedFromBg(timeoutMs) {',
    '  return new Promise((resolve) => {',
    '    const timer = setTimeout(() => { batchCapturedResolver = null; resolve(false); }, timeoutMs || 35000);',
    '    batchCapturedResolver = () => { clearTimeout(timer); batchCapturedResolver = null; resolve(true); };',
    '  });',
    '}',
    '',
        'function triggerHoverEvents(el) {',
    '  if (!el) return;',
    '  try { el.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, cancelable: true, view: window })); } catch (e) {}',
    '  try { el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, cancelable: true, view: window })); } catch (e) {}',
    '  try { el.dispatchEvent(new PointerEvent("pointerenter", { bubbles: false, cancelable: false, view: window })); } catch (e) {}',
    '  try { el.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false, cancelable: false, view: window })); } catch (e) {}',
    '}',
    '',
    'function isBtnActuallyDisabled(btn) {',
    '  if (!btn) return true;',
    '  if (btn.disabled || btn.getAttribute("disabled") !== null || btn.getAttribute("aria-disabled") === "true") return true;',
    '  return /(^|\\s)(is-disabled|disabled|ssc-button-disabled|ant-btn-disabled)(\\s|$)/i.test(btn.className || "");',
    '}',
    '',
    'function findExportFilteredItem(btnExport) {',
    '  const isRendered = (el) => {',
    '    if (!el || (btnExport && btnExport.contains(el))) return false;',
    '    const st = window.getComputedStyle(el);',
    '    if (st.display === "none" || st.visibility === "hidden") return false;',
    '    const r = el.getBoundingClientRect();',
    '    return r.width > 10 && r.height > 8;',
    '  };',
    '  const candidates = Array.from(document.querySelectorAll(".ssc-dropdown-item, .ant-dropdown-menu-item, li[role=menuitem], [role=menuitem], [class*=dropdown] li, [class*=dropdown] a, [class*=dropdown] div, [class*=popper] li, [class*=popper] div, li, button, span, div"));',
    '  const exact = candidates.filter(el => {',
    '    if (!isRendered(el)) return false;',
    '    const txt = (el.textContent || el.innerText || "").replace(/\\s+/g, " ").trim().toLowerCase();',
    '    return txt === "export filtered orders" || txt === "export filtered order";',
    '  });',
    '  const pool = exact.length > 0 ? exact : candidates.filter(el => {',
    '    if (!isRendered(el)) return false;',
    '    const txt = (el.textContent || el.innerText || "").replace(/\\s+/g, " ").trim().toLowerCase();',
    '    return ((txt.includes("filtered") && txt.includes("order")) || txt.includes("đã lọc")) && !txt.includes("forward order") && !txt.includes("return order") && !txt.includes("batch");',
    '  });',
    '  if (pool.length === 0) return null;',
    '  pool.sort((a, b) => {',
    '    const aMenu = a.matches("li, [role=menuitem], .ssc-dropdown-item, .ant-dropdown-menu-item") ? 0 : 1;',
    '    const bMenu = b.matches("li, [role=menuitem], .ssc-dropdown-item, .ant-dropdown-menu-item") ? 0 : 1;',
    '    if (aMenu !== bMenu) return aMenu - bMenu;',
    '    if (a.children.length !== b.children.length) return a.children.length - b.children.length;',
    '    return a.getBoundingClientRect().height - b.getBoundingClientRect().height;',
    '  });',
    '  return pool[0];',
    '}',
    '',
    'async function openExportMenuAndPickFiltered(btnExport) {',
    '  try { btnExport.scrollIntoView({ block: "center" }); } catch (e) {}',
    '  const tDis = Date.now();',
    '  while (Date.now() - tDis < 4000) {',
    '    if (!isBtnActuallyDisabled(btnExport)) break;',
    '    await sleep(100);',
    '  }',
    '  const dropdownWrap = btnExport.closest(".ssc-dropdown, .ant-dropdown-trigger, [class*=dropdown]") || btnExport.parentElement;',
    '  const waitItem = async (ms) => {',
    '    const t0 = Date.now();',
    '    while (Date.now() - t0 < ms) {',
    '      const hit = findExportFilteredItem(btnExport);',
    '      if (hit) return hit;',
    '      await sleep(60);',
    '    }',
    '    return null;',
    '  };',
    '  const tryOpenNow = async () => {',
    '    triggerHoverEvents(dropdownWrap);',
    '    triggerHoverEvents(btnExport);',
    '    let it = await waitItem(650);',
    '    if (it) return it;',
    '    try { btnExport.focus(); btnExport.click(); } catch (e) {}',
    '    it = await waitItem(700);',
    '    if (it) return it;',
    '    clickDropdownOptionSafe(btnExport);',
    '    it = await waitItem(700);',
    '    if (it) return it;',
    '    if (dropdownWrap && dropdownWrap !== btnExport) {',
    '      triggerHoverEvents(dropdownWrap);',
    '      clickDropdownOptionSafe(dropdownWrap);',
    '      it = await waitItem(700);',
    '    }',
    '    return it;',
    '  };',
    '  // Thử 1: Mở hoàn toàn ngầm phía sau WebApp',
    '  let item = await tryOpenNow();',
    '  if (item) return { item, usedBriefFocus: false };',
    '  // Thử 2: Nếu Chrome đóng băng menu do cửa sổ bị che khuất -> nháy focus ~0.5s để render rồi ẩn lại ngay',
    '  chrome.runtime.sendMessage({ type: "SPX_BRIEF_FOCUS" });',
    '  await sleep(250);',
    '  item = await tryOpenNow();',
    '  return { item, usedBriefFocus: true };',
    '}',
    '',
    'async function exportAndDownloadCurrentSearch(batchLabel, pctStart, pctEnd) {',
    '  const span = Math.max(4, pctEnd - pctStart);',
    '  let lastSentKey = "";',
    '  const emitPct = (ratio, text) => {',
    '    const p = Math.min(pctEnd, Math.max(pctStart, Math.round(pctStart + span * ratio)));',
    '    const key = p + "|" + text;',
    '    if (key === lastSentKey) return;',
    '    lastSentKey = key;',
    '    chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: p, text });',
    '  };',
    '  const prevTask = getTopExportTaskInfo();',
    '  const prevTopTimestamp = prevTask ? prevTask.timestamp : "";',
    '  const exportStartMs = Date.now();',
    '  const checkStatusBox = findOrderStatusSelectContainer();',
    '  if (checkStatusBox && getSelectedStatusTagCount(checkStatusBox) === 0) {',
    '    throw new Error("Phát hiện ô Order Status đang trống — đã hủy Export để tránh xuất nhầm toàn hệ thống!");',
    '  }',
    '  const btnExport = Array.from(document.querySelectorAll("button, .ssc-button, .ant-btn")).find(b => {',
    '    const r = b.getBoundingClientRect();',
    '    const t = (b.innerText || b.textContent || "").replace(/\\s+/g, " ").trim().toLowerCase();',
    '    return r.width > 20 && r.height > 10 && (t === "export" || t.startsWith("export "));',
    '  }) || Array.from(document.querySelectorAll("button, .ssc-button, .ant-btn")).find(b => (b.innerText || "").trim().toLowerCase().startsWith("export"));',
    '  if (!btnExport) throw new Error("Không tìm thấy nút Export trên SPX!");',
    '  emitPct(0.05, "Đang mở menu Export → Export Filtered Orders [" + batchLabel + "]...");',
    '  const pickRes = await openExportMenuAndPickFiltered(btnExport);',
    '  const filteredItem = pickRes ? pickRes.item : null;',
    '  const usedBriefFocus = Boolean(pickRes && pickRes.usedBriefFocus);',
    '  try {',
    '    if (!filteredItem) {',
    '      const openMenus = Array.from(document.querySelectorAll("[class*=dropdown], [class*=popper], [role=menu]")).map(el => (el.innerText || "").replace(/\\s+/g, " ").trim()).filter(t => t && t.length < 120).slice(0, 3).join(" | ");',
    '      throw new Error("Không tìm thấy mục Export Filtered Orders! (Total=" + getTotalRecordsOnSpx() + ", Disabled=" + isBtnActuallyDisabled(btnExport) + (openMenus ? ", Menu=" + openMenus : "") + ")");',
    '    }',
    '    await sleep(60);',
    '    triggerRealClick(filteredItem);',
    '    const menuParent = filteredItem.closest("li, [role=menuitem], .ssc-dropdown-item, .ant-dropdown-menu-item");',
    '    if (menuParent && menuParent !== filteredItem) { await sleep(40); clickDropdownOptionSafe(menuParent); }',
    '    await sleep(320);',
    '  } finally {',
    '    if (usedBriefFocus) chrome.runtime.sendMessage({ type: "SPX_HIDE_BACK" });',
    '  }',
    '  emitPct(0.14, "Đã gửi lệnh Export [" + batchLabel + "], đang chờ SPX tạo file...");',
    '  await sleep(400);',
    '  const maxWaitMs = 180000;',
    '  const start = Date.now();',
    '  let sawNewTask = false;',
    '  let pseudoRatio = 0.16;',
    '  while (Date.now() - start < maxWaitMs) {',
    '    const sec = Math.floor((Date.now() - start) / 1000);',
    '    const info = getTopExportTaskInfo();',
    '    if (info) {',
    '      const tsMs = parseSpxTimestampMs(info.timestamp);',
    '      const isRecentTask = tsMs > 0 && tsMs >= (exportStartMs - 15000);',
    '      if (!info.isSucceed || (prevTopTimestamp && info.timestamp !== prevTopTimestamp) || isRecentTask) sawNewTask = true;',
    '      if (sawNewTask) {',
    '        if (info.isFailed) throw new Error("SPX báo Failed ở lượt [" + batchLabel + "]!");',
    '        if (info.isSucceed && info.btnDownload) {',
    '          emitPct(0.86, "SPX xuất xong 100%! Đang tải luồng file [" + batchLabel + "]...");',
    '          chrome.runtime.sendMessage({ type: "SPX_ARM_INTERCEPTOR" });',
    '          await sleep(80);',
    '          const waitPromise = waitForBatchCapturedFromBg(25000);',
    '          triggerRealClick(info.btnDownload);',
    '          const ok = await waitPromise;',
    '          if (!ok) {',
    '            chrome.runtime.sendMessage({ type: "SPX_NEED_MANUAL_DOWNLOAD", text: "Hãy bấm Download lượt [" + batchLabel + "] trên cửa sổ SPX..." });',
    '            await waitForBatchCapturedFromBg(60000);',
    '          }',
    '          emitPct(1.0, "Đã nhận xong file [" + batchLabel + "]!");',
    '          return true;',
    '        }',
    '        if (info.pct !== null && !isNaN(info.pct)) {',
    '          const mappedRatio = 0.18 + (Math.min(100, Math.max(0, info.pct)) / 100) * 0.65;',
    '          emitPct(mappedRatio, "SPX đang xuất [" + batchLabel + "] — " + info.pct + "% (" + sec + "s)...");',
    '        } else {',
    '          pseudoRatio = Math.min(0.75, pseudoRatio + 0.015);',
    '          emitPct(pseudoRatio, "SPX đang xử lý file [" + batchLabel + "] (" + sec + "s)...");',
    '        }',
    '      }',
    '    } else {',
    '      pseudoRatio = Math.min(0.65, pseudoRatio + 0.012);',
    '      emitPct(pseudoRatio, "Đang chờ SPX khởi tạo tác vụ Export [" + batchLabel + "] (" + sec + "s)...");',
    '    }',
    '    await sleep(450);',
    '  }',
    '  throw new Error("Quá thời gian chờ SPX tạo file lượt [" + batchLabel + "]!");',
    '}',
    '',


    'chrome.runtime.onMessage.addListener((msg) => {',
    '  if (!msg || !msg.type) return;',
    '  if (msg.type === "SPX_BATCH_CAPTURED") {',
    '    if (typeof batchCapturedResolver === "function") batchCapturedResolver();',
    '    return;',
    '  }',
    '  if (msg.type === "RUN_SPX_AWB_PREVIEW") {',
    '    runAutoAwbPrintPreview(msg.trackingNumbers || []);',
    '    return;',
    '  }',
    '  if (msg.type !== "RUN_SPX_FILTER_EXPORT") return;',
    '  if (isRunningExport) return;',
    '  isRunningExport = true;',
    '  clearInterval(pageWatcher);',
    '  const keepAliveTimer = setInterval(() => { chrome.runtime.sendMessage({ type: "SPX_KEEP_ALIVE" }).catch(() => {}); }, 15000);',
    '  (async () => {',
    '    try {',
    '      if (msg.currentStation) {',
    '        chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: 25, text: "Đang chọn Current Station: " + msg.currentStation + "..." });',
    '        await selectCurrentStationOnSpx(msg.currentStation);',
    '        chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: 28, text: "Đã chọn xong trạm " + msg.currentStation + "!" });',
    '      }',
    '      const allStatuses = msg.statuses || ["FMHub_Pickup_Done", "LMHub_Received", "FMHub_Pickup_Handedover", "LMHub_LHUnloaded", "FMhub_Pickup_Handedover_to_Station"];',
    '      const queue = [{ statuses: allStatuses, createdRange: null, label: "Tổng hợp (" + allStatuses.length + " trạng thái)", isInitial: true }];',
    '      let doneFiles = 0;',
    '      let totalExportBatches = 1;',
    '      let processedBatches = 0;',
    '      while (queue.length > 0) {',
    '        const batch = queue.shift();',
    '        if (batch.isInitial) {',
    '          await selectStatusesOnSpx(batch.statuses, 28, 37);',
    '          await setCreatedTimeRangeOnSpx(batch.createdRange);',
    '          chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: 39, text: "Đang bấm Search & đếm tổng số đơn trên SPX..." });',
    '          const totalFound = await clickSearchAndWaitTotal();',
    '          if (totalFound === 0) continue;',
    '          if (totalFound > 9800 && batch.statuses.length > 1) {',
    '            chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: 41, text: "Phát hiện " + totalFound.toLocaleString("vi-VN") + " đơn (>10.000)! Tự tách " + batch.statuses.length + " lượt để lấy đủ 100%...", color: "bg-warning text-dark" });',
    '            const splitJobs = batch.statuses.map(st => ({ statuses: [st], createdRange: null, label: st, isInitial: false }));',
    '            totalExportBatches = splitJobs.length;',
    '            queue.unshift(...splitJobs);',
    '            continue;',
    '          }',
    '          chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: 42, text: "Tìm thấy " + (totalFound > 0 ? totalFound.toLocaleString("vi-VN") + " đơn" : "dữ liệu") + " — Bắt đầu Export..." });',
    '          await exportAndDownloadCurrentSearch(batch.label, 42, 76);',
    '          doneFiles++;',
    '          continue;',
    '        }',
    '        const slotStart = 42 + Math.floor((processedBatches / Math.max(1, totalExportBatches)) * 34);',
    '        const slotEnd = 42 + Math.floor(((processedBatches + 1) / Math.max(1, totalExportBatches)) * 34);',
    '        chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: slotStart, text: "Lượt " + (processedBatches + 1) + "/" + totalExportBatches + ": Đang lọc [" + batch.label + "]..." });',
    '        await selectStatusesOnSpx(batch.statuses);',
    '        await setCreatedTimeRangeOnSpx(batch.createdRange);',
    '        const totalFound = await clickSearchAndWaitTotal();',
    '        if (totalFound === 0) {',
    '          processedBatches++;',
    '          chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: slotEnd, text: "Bỏ qua [" + batch.label + "] (0 đơn)..." });',
    '          continue;',
    '        }',
    '        if (totalFound > 9800 && batch.statuses.length === 1 && !batch.createdRange) {',
    '          const dateSplits = buildCreatedDateChunks().map(dc => ({ statuses: batch.statuses, createdRange: dc.range, label: batch.label + " • " + dc.label, isInitial: false }));',
    '          totalExportBatches += (dateSplits.length - 1);',
    '          chrome.runtime.sendMessage({ type: "SPX_STEP_PROGRESS", pct: slotStart, text: "Trạng thái [" + batch.label + "] có " + totalFound.toLocaleString("vi-VN") + " đơn! Đang chia thêm theo Created Time...", color: "bg-warning text-dark" });',
    '          queue.unshift(...dateSplits);',
    '          continue;',
    '        }',
    '        await exportAndDownloadCurrentSearch(batch.label + " • " + (totalFound > 0 ? totalFound.toLocaleString("vi-VN") + " đơn" : ""), slotStart, slotEnd);',
    '        doneFiles++;',
    '        processedBatches++;',
    '        await sleep(900);',
    '      }',
    '      if (doneFiles === 0) throw new Error("Tất cả trạng thái đều có 0 đơn!");',
    '      chrome.runtime.sendMessage({ type: "SPX_ALL_BATCHES_DONE", doneFiles });',
    '    } catch (err) {',
    '      chrome.runtime.sendMessage({ type: "SPX_STEP_ERROR", message: err.message });',
    '    } finally {',
    '      clearInterval(keepAliveTimer);',
    '    }',
    '  })();',
    '});'
  ].join('\n');



  const zipBuf = buildZipBuffer([
    { name: 'KV2_SPX_Auto_Bridge/manifest.json', content: manifestJson },
    { name: 'KV2_SPX_Auto_Bridge/content_webapp.js', content: contentWebappJs },
    { name: 'KV2_SPX_Auto_Bridge/background.js', content: backgroundJs },
    { name: 'KV2_SPX_Auto_Bridge/content_spx.js', content: contentSpxJs }
  ]);

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="KV2_SPX_Auto_Bridge_v1.5.11.zip"');
  res.send(zipBuf);
});

// ================= API LỊCH XE (DATA OUTBOUND GID=252177175 + DATA XE OUTBOUND CỘT S & BẢNG A) =================
const GID_LICH_XE_DATA = 252177175;
const LICH_XE_7_STATUSES = [
  'fmhub_received', 'fmhub_packed', 'fmhub_packing',
  'lmhub_received', 'lmhub_receive', 'lmhub_packed', 'lmhub_packing',
  'return_lmhub_received'
];

function phanLoaiSocTheoChuoi(str) {
  const s = (str || '').toString().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  if (!s) return 'HCM Mega SOC';
  if (s.includes('bd b') || s.includes('binh duong') || s.includes('dong nai') || s.includes('vung tau') || s.includes('ba ria') || s.includes('tay ninh') || s.includes('binh phuoc') || /\bbd[-\s]/.test(s) || /\bdn[-\s]/.test(s)) {
    return 'BD B Mega SOC';
  }
  if (s.includes('sw soc') || s.includes('sw-') || s.includes('can tho') || s.includes('long an') || s.includes('tien giang') || s.includes('ben tre') || s.includes('vinh long') || s.includes('dong thap') || s.includes('an giang') || s.includes('kien giang') || s.includes('soc trang') || s.includes('bac lieu') || s.includes('ca mau') || s.includes('tra vinh') || s.includes('hau giang')) {
    return 'SW SOC';
  }
  return 'HCM Mega SOC';
}

function dinhMucKgTheoLoaiXe(loaiXeStr) {
  const s = (loaiXeStr || '').toString().toUpperCase().replace(/\s+/g, '');
  if (s.includes('15T')) return 15000;
  if (s.includes('10T')) return 10000;
  if (s.includes('8T')) return 8000;
  if (s.includes('5T')) return 5000;
  if (s.includes('3T5') || s.includes('3.5T')) return 3500;
  if (s.includes('2T5') || s.includes('2.5T')) return 2500;
  if (s.includes('2T')) return 2000;
  if (s.includes('1T9') || s.includes('1.9T')) return 1900;
  if (s.includes('1T5') || s.includes('1.5T')) return 1500;
  if (s.includes('1T25') || s.includes('1.25T') || s.includes('1T')) return 1250;
  if (s.includes('VAN')) return 500;
  return 1900;
}

function parseWeightKgSafe(rawVal) {
  if (typeof rawVal === 'number') return isNaN(rawVal) ? 0 : rawVal;
  let s = String(rawVal ?? '').trim();
  if (!s) return 0;
  if (s.includes('.') && s.includes(',')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function formatExcelSerialDateTime(numVal) {
  const n = Number(numVal);
  if (isNaN(n) || n < 25000 || n > 90000) return String(numVal ?? '').trim();
  const dt = new Date(Math.round((n - 25569) * 86400 * 1000));
  if (isNaN(dt.getTime())) return String(numVal ?? '').trim();
  const pad = (x) => String(x).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())} ${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:${pad(dt.getUTCSeconds())}`;
}

function chuanHoaOUpSheetOutbound(val, headerName) {
  if (val === undefined || val === null || val === '') return '';
  const hLower = String(headerName || '').trim().toLowerCase();
  const isTimeCol = /(time|date|ngày|giờ)/i.test(hLower);
  const isNumMeasureCol = /(weight|kg|length|width|height|volume|cbm|cod|price|amount|fee|qty|quantity)/i.test(hLower);

  if (isTimeCol) {
    if (val === 0 || String(val).trim() === '0') return '';
    if (typeof val === 'number' && val > 25000 && val < 90000) return formatExcelSerialDateTime(val);
    const s = String(val).trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      const f = parseFloat(s);
      if (f > 25000 && f < 90000) return formatExcelSerialDateTime(f);
    }
    return s;
  }

  if (isNumMeasureCol) {
    if (typeof val === 'number') return isNaN(val) ? '' : val;
    const s = String(val).trim();
    if (!s) return '';
    const num = parseWeightKgSafe(s);
    return /^[-+]?[\d.,]+$/.test(s) ? num : s;
  }

  return String(val).trim();
}

// Đọc 1 bảng danh sách xe (dùng chung cho cả Bảng S [S:AC] và Bảng A [A:K] trên DATA XE OUTBOUND)
function parseBangXeOutbound(rows, startColOffset = 0) {
  if (!rows || rows.length < 2) return [];
  const headerSlice = (rows[0] || []).slice(startColOffset, startColOffset + 12).map(h => String(h || '').trim().toLowerCase());
  const findCol = (keywords, fallback) => {
    const idx = headerSlice.findIndex(h => keywords.some(k => h.includes(k)));
    return idx !== -1 ? idx : fallback;
  };

  const cTen = findCol(['họ và tên', 'ho ten', 'tài xế', 'driver name'], 0);
  const cSdt = findCol(['sđt', 'sdt', 'phone', 'điện thoại'], 1);
  const cBsx = findCol(['biển số', 'bien so', 'plate', 'bsx'], 2);
  const cIdDrv = findCol(['id driver', 'mã tài xế', 'driver id'], 3);
  const cTaiTrong = findCol(['tải trọng', 'tai trong', 'loại xe', 'truck'], 4);
  const cVendor = findCol(['vendor', 'nhà xe'], 5);
  const cNhom = findCol(['loại hình', 'nhóm xe', 'group'], 6);
  const cCot = findCol(['thời gian', 'cot', 'giờ'], 7);
  const cStation = findCol(['điểm lấy', 'station'], 8);
  const cSoc = findCol(['điểm đến', 'soc giao', 'soc'], 9);
  const cNguon = findCol(['nguồn dữ liệu', 'nguon'], 10);
const cHanhTrinh = findCol(['hành trình', 'hanh trinh', 'route'], 11);


  const list = [];
  for (let r = 1; r < rows.length; r++) {
    const fullRow = rows[r] || [];
    const slice = fullRow.slice(startColOffset, startColOffset + 12);
    const hoTen = String(slice[cTen] || '').trim();
    const sdt = String(slice[cSdt] || '').trim();
    const bienSoXe = String(slice[cBsx] || '').trim().toUpperCase();
    const idDriver = String(slice[cIdDrv] || '').trim();
    const loaiXe = String(slice[cTaiTrong] || '').trim();
    const vendor = String(slice[cVendor] || '').trim();
    const nhomXe = String(slice[cNhom] || '').trim();
    const gioCot = String(slice[cCot] || '').trim();
    const diemLay = String(slice[cStation] || '').trim();
    const rawSoc = String(slice[cSoc] || '').trim();
    const nguon = String(slice[cNguon] || '').trim();
const hanhTrinh = String(slice[cHanhTrinh] || '').trim();


    if (!hoTen && !bienSoXe && !idDriver) continue;
    const socName = phanLoaiSocTheoChuoi(rawSoc || diemLay);
    const dinhMucKg = dinhMucKgTheoLoaiXe(loaiXe);

    list.push({
      rowNum: r + 1,
      hoTen,
      sdt,
      bienSoXe,
      idDriver,
      loaiXe,
      dinhMucKg,
      vendor,
      nhomXe,
      gioHoacChuyen: gioCot,
      diemLay,
      socName,
      rawSoc,
      nguon,
      hanhTrinh,
      ghiChu: [bienSoXe, hoTen, sdt, vendor, nguon].filter(Boolean).join(' | ')
    });
  }
  return list;
}

function normPlateKey(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function normNameKey(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
}

// So sánh Bảng S (hiện hành) với Bảng A để phát hiện xe bị thay / đổi thông tin / xe mới thêm / xe bị hủy
function soSanhBangSVoiBangA(listS, listA) {
  const matchedS = new Set();
  const matchedA = new Set();
  const results = [];

  const diffFields = (s, a) => {
    const notes = [];
    if (normPlateKey(s.bienSoXe) !== normPlateKey(a.bienSoXe)) notes.push(`Đổi biển số: ${s.bienSoXe || '—'} → ${a.bienSoXe || '—'}`);
    if (normNameKey(s.hoTen) !== normNameKey(a.hoTen)) notes.push(`Đổi tài xế: ${s.hoTen || '—'} → ${a.hoTen || '—'}`);
    if (s.idDriver && a.idDriver && s.idDriver !== a.idDriver) notes.push(`Đổi ID: ${s.idDriver} → ${a.idDriver}`);
    if (String(s.loaiXe).toUpperCase() !== String(a.loaiXe).toUpperCase()) notes.push(`Đổi tải trọng: ${s.loaiXe || '—'} → ${a.loaiXe || '—'}`);
    if (s.gioHoacChuyen !== a.gioHoacChuyen) notes.push(`Đổi giờ COT: ${s.gioHoacChuyen || '—'} → ${a.gioHoacChuyen || '—'}`);
    if (s.socName !== a.socName) notes.push(`Đổi SOC: ${s.socName} → ${a.socName}`);
    return notes;
  };

  // Pass 1: Khớp theo Biển số xe
  listS.forEach((s, iS) => {
    const pS = normPlateKey(s.bienSoXe);
    if (!pS) return;
    const iA = listA.findIndex((a, idx) => !matchedA.has(idx) && normPlateKey(a.bienSoXe) === pS);
    if (iA !== -1) {
      matchedS.add(iS);
      matchedA.add(iA);
      const a = listA[iA];
      const notes = diffFields(s, a);
      results.push({
        type: notes.length > 0 ? 'CHANGED' : 'MATCHED',
        xeS: s,
        xeA: a,
        note: notes.length > 0 ? notes.join(' • ') : 'Khớp hoàn toàn giữa Bảng S và Bảng A'
      });
    }
  });

  // Pass 2: Khớp theo ID Driver hoặc Họ tên (xe bị thay biển số)
  listS.forEach((s, iS) => {
    if (matchedS.has(iS)) return;
    const iA = listA.findIndex((a, idx) => {
      if (matchedA.has(idx)) return false;
      const sameId = s.idDriver && a.idDriver && s.idDriver === a.idDriver;
      const sameName = normNameKey(s.hoTen) && normNameKey(s.hoTen) === normNameKey(a.hoTen);
      return sameId || sameName;
    });
    if (iA !== -1) {
      matchedS.add(iS);
      matchedA.add(iA);
      const a = listA[iA];
      const notes = diffFields(s, a);
      results.push({
        type: 'REPLACED',
        xeS: s,
        xeA: a,
        note: notes.length > 0 ? notes.join(' • ') : 'Thay đổi thông tin xe'
      });
    }
  });

  // Pass 3: Khớp theo slot (Luồng SOC + Giờ COT + Tải trọng) cho xe bị thay thế 1-1
  listS.forEach((s, iS) => {
    if (matchedS.has(iS)) return;
    const iA = listA.findIndex((a, idx) =>
      !matchedA.has(idx) &&
      a.socName === s.socName &&
      a.gioHoacChuyen === s.gioHoacChuyen &&
      String(a.loaiXe).toUpperCase() === String(s.loaiXe).toUpperCase()
    );
    if (iA !== -1) {
      matchedS.add(iS);
      matchedA.add(iA);
      const a = listA[iA];
      results.push({
        type: 'REPLACED',
        xeS: s,
        xeA: a,
        note: `Thay xe cùng chuyến (${s.socName} • ${s.gioHoacChuyen} • ${s.loaiXe}): [${s.bienSoXe} - ${s.hoTen}] → [${a.bienSoXe} - ${a.hoTen}]`
      });
    }
  });

  // Pass 4: Xe mới thêm vô ở Bảng A
  listA.forEach((a, iA) => {
    if (matchedA.has(iA)) return;
    results.push({
      type: 'NEW_IN_A',
      xeS: null,
      xeA: a,
      note: `Xe mới thêm ở Bảng A (${a.socName} • ${a.gioHoacChuyen} • ${a.loaiXe} • ${a.bienSoXe})`
    });
  });

  // Pass 5: Xe có ở Bảng S nhưng bị gỡ / không còn ở Bảng A
  listS.forEach((s, iS) => {
    if (matchedS.has(iS)) return;
    results.push({
      type: 'REMOVED_IN_A',
      xeS: s,
      xeA: null,
      note: `Xe ở Bảng S không còn trong Bảng A (${s.socName} • ${s.gioHoacChuyen} • ${s.bienSoXe})`
    });
  });

  return {
    totalS: listS.length,
    totalA: listA.length,
    matchedCount: results.filter(r => r.type === 'MATCHED').length,
    replacedOrChangedCount: results.filter(r => r.type === 'REPLACED' || r.type === 'CHANGED').length,
    newInACount: results.filter(r => r.type === 'NEW_IN_A').length,
    removedInACount: results.filter(r => r.type === 'REMOVED_IN_A').length,
    items: results
  };
}

let cachedLichXePack = null;
let lastLichXeComputeTime = 0;
let lichXeComputeInFlight = null;

app.get('/api/lich-xe/data', requireStaff, async (req, res) => {
  try {
    const force = req.query.force === '1';
    if (!force && cachedLichXePack && (Date.now() - lastLichXeComputeTime < 30000)) {
      return sendJsonPack(req, res, cachedLichXePack);
    }
    if (!force && lichXeComputeInFlight) {
      const sharedPack = await lichXeComputeInFlight;
      return sendJsonPack(req, res, sharedPack);
    }

    const computeJob = (async () => {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      fields: 'sheets.properties(title,sheetId)'
    });
    const allTabs = meta.data.sheets || [];
    const tabData = allTabs.find(s => s.properties.sheetId === GID_LICH_XE_DATA)?.properties?.title || 'DATA OUTBOUND';
    const tabXeOutbound = allTabs.find(s => (s.properties.title || '').trim().toUpperCase() === 'DATA XE OUTBOUND')?.properties?.title || 'DATA XE OUTBOUND';

    // Đọc song song:
    // - DATA XE OUTBOUND dùng FORMATTED_VALUE để giữ nguyên giờ "22:00" & SĐT có số 0 đầu
    // - DATA OUTBOUND đọc tới cột BF và dùng UNFORMATTED_VALUE để lấy ĐÚNG số thực (VD: 0.432 dù ô đang hiển thị 0)
    const [resXeOutbound, resData] = await Promise.all([
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${tabXeOutbound}'!A1:AD`,
        valueRenderOption: 'FORMATTED_VALUE'
      }),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${tabData}'!A1:BF`,
        valueRenderOption: 'UNFORMATTED_VALUE'
      })
    ]);

    const xeOutboundRows = resXeOutbound.data.values || [];
    const dataRows = resData.data.values || [];

    // 1. Đọc danh sách xe từ CỘT S (S:AC) và Bảng A (A:K) của sheet DATA XE OUTBOUND
    const tripsS = parseBangXeOutbound(xeOutboundRows, 18); // Cột S = index 18
    const tripsA = parseBangXeOutbound(xeOutboundRows, 0);  // Cột A = index 0
    const recheckReport = soSanhBangSVoiBangA(tripsS, tripsA);

    const xeCoTheoSoc = {
      'HCM Mega SOC': { count: 0, kg: 0 },
      'BD B Mega SOC': { count: 0, kg: 0 },
      'SW SOC': { count: 0, kg: 0 }
    };
    tripsS.forEach(t => {
      if (xeCoTheoSoc[t.socName]) {
        xeCoTheoSoc[t.socName].count += 1;
        xeCoTheoSoc[t.socName].kg += t.dinhMucKg;
      }
    });

    // 2. Đọc đơn hàng từ DATA OUTBOUND: CHỐT số kg = cột AV (Chargeable Weight) & luồng xe = cột BA (LUỒNG XE)
    const headers = (dataRows[0] || []).map(h => String(h ?? '').trim().toLowerCase());
    const idxOrder = headers.findIndex(h => ['order id', 'spx tracking number', 'tracking number', 'shipment_id'].includes(h));
    const idxStatus = headers.findIndex(h => ['status', 'order status', 'current status'].includes(h));
    const idxHv = headers.findIndex(h => h === 'hv' || h.includes('high value') || h.includes('is_hv'));
    const idxChargeableWeight = headers.findIndex(h => h.includes('chargeable weight'));
    const idxLuongXe = headers.findIndex(h => h === 'luồng xe' || h === 'luong xe' || h.includes('luồng xe'));
    const idxDest = headers.findIndex(h => ['deli sortcode', 'sort code name', 'sort code', 'next station', 'destination station'].includes(h));

    const colOrder = idxOrder !== -1 ? idxOrder : 0;
    const colStatus = idxStatus !== -1 ? idxStatus : 16;
    const colWeight = idxChargeableWeight !== -1 ? idxChargeableWeight : 47; // Chốt cột AV (index 47)
    const colLuongXe = idxLuongXe !== -1 ? idxLuongXe : 52;                 // Chốt cột BA (index 52)
    const colHv = idxHv;
    const colDest = idxDest !== -1 ? idxDest : 3;

    const laneStats = {
      'HCM Mega SOC': { socName: 'HCM Mega SOC', soDon: 0, soDonHv: 0, tongKg: 0, soXeCo: xeCoTheoSoc['HCM Mega SOC'].count, taiTrongXeCoKg: xeCoTheoSoc['HCM Mega SOC'].kg },
      'BD B Mega SOC': { socName: 'BD B Mega SOC', soDon: 0, soDonHv: 0, tongKg: 0, soXeCo: xeCoTheoSoc['BD B Mega SOC'].count, taiTrongXeCoKg: xeCoTheoSoc['BD B Mega SOC'].kg },
      'SW SOC': { socName: 'SW SOC', soDon: 0, soDonHv: 0, tongKg: 0, soXeCo: xeCoTheoSoc['SW SOC'].count, taiTrongXeCoKg: xeCoTheoSoc['SW SOC'].kg }
    };

    const orders = [];
    for (let i = 1; i < dataRows.length; i++) {
      const r = dataRows[i] || [];
      const tid = String(r[colOrder] ?? '').trim();
      if (!tid) continue;
      const statusRaw = String(r[colStatus] ?? '').trim();
      if (!LICH_XE_7_STATUSES.includes(statusRaw.toLowerCase())) continue;

      const weightKg = parseWeightKgSafe(r[colWeight]);
      const isHv = colHv !== -1 ? ['yes', '1', 'true', 'y'].includes(String(r[colHv] ?? '').trim().toLowerCase()) : false;
      const luongXeRaw = String(r[colLuongXe] ?? '').trim();
      const destInfo = String(r[colDest] ?? '').trim();
      const socName = phanLoaiSocTheoChuoi(luongXeRaw || destInfo);

      laneStats[socName].soDon += 1;
      laneStats[socName].tongKg += weightKg;
      if (isHv) laneStats[socName].soDonHv += 1;

      orders.push({
        trackingNumber: tid,
        status: statusRaw,
        socName,
        destInfo: luongXeRaw || destInfo,
        weightKg,
        isHv
      });
    }

    const payload = {
      success: true,
      lastUpdate: new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      tabXeOutbound,
      totalOrders: orders.length,
      lanes: Object.values(laneStats),
      trips: tripsS,
      tripsA,
      recheckReport,
      orders
    };
    const pack = buildJsonPack(payload);
    cachedLichXePack = pack;
    lastLichXeComputeTime = Date.now();
    return pack;
    })().finally(() => {
      lichXeComputeInFlight = null;
    });

    if (!force) lichXeComputeInFlight = computeJob;
    const finalPack = await computeJob;
    return sendJsonPack(req, res, finalPack);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/lich-xe/upload-spx', requireStaff, async (req, res) => {
  try {
    const { rows, headers, mode, startRow, totalRows, isLastChunk } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'Không có dòng dữ liệu hợp lệ!' });
    }
    const metaData = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      fields: 'sheets.properties(title,sheetId)'
    });
    const tabObj = (metaData.data.sheets || []).find(s => s.properties.sheetId === GID_LICH_XE_DATA);
    const tabData = tabObj?.properties?.title || 'DATA OUTBOUND';
    const targetSheetId = tabObj?.properties?.sheetId ?? GID_LICH_XE_DATA;

    // CHỈ lấy đúng số cột thực tế của file tải lên (KHÔNG xóa cột công thức AZ, BA phía sau)
    let cleanHeaders = Array.isArray(headers) ? headers.map(v => String(v ?? '').trim()) : [];
    while (cleanHeaders.length > 0 && cleanHeaders[cleanHeaders.length - 1] === '') cleanHeaders.pop();

    let fileColCount = cleanHeaders.length;
    if (fileColCount === 0) {
      rows.forEach(r => { if (Array.isArray(r) && r.length > fileColCount) fileColCount = r.length; });
    }
    if (fileColCount === 0) {
      return res.status(400).json({ success: false, message: 'Không xác định được số cột của file!' });
    }
    const endColLetter = toColLetter(fileColCount - 1);

    const cleanRows = rows.map(r => {
      const arr = [];
      for (let c = 0; c < fileColCount; c++) {
        const rawVal = Array.isArray(r) ? r[c] : '';
        arr.push(chuanHoaOUpSheetOutbound(rawVal, cleanHeaders[c] || ''));
      }
      return arr;
    });

    if (mode !== 'APPEND') {
      await damBaoDuDongSheet(SPREADSHEET_DOI_DES_ID, targetSheetId, (Number(totalRows) || cleanRows.length) + 5);
      await sheets.spreadsheets.values.clear({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${tabData}'!A2:${endColLetter}`
      });
      if (cleanHeaders.length > 0) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_DOI_DES_ID,
          range: `'${tabData}'!A1:${endColLetter}1`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: [cleanHeaders] }
        });
      }
      for (let i = 0; i < cleanRows.length; i += 2000) {
        const chunk = cleanRows.slice(i, i + 2000);
        const startRow = 2 + i;
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_DOI_DES_ID,
          range: `'${tabData}'!A${startRow}:${endColLetter}${startRow + chunk.length - 1}`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: chunk }
        });
      }
        } else if (Number(startRow) >= 2) {
      const rStart = Number(startRow);
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${tabData}'!A${rStart}:${endColLetter}${rStart + cleanRows.length - 1}`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: cleanRows }
      });
    } else {
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${tabData}'!A:${endColLetter}`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: cleanRows }
      });
    }


    // Tự động ép chuẩn Number Format cho cột cân nặng (0.###) và cột thời gian (yyyy-mm-dd hh:mm:ss)
    // Tránh triệt để lỗi ô 0,432 bị hiển thị thành 0 hoặc giờ bị hiển thị thành số 46.369
    const formatRequests = [];
    const endRowFmt = Math.max((Number(totalRows) || cleanRows.length) + 1, 2);
    for (let c = 0; c < cleanHeaders.length; c++) {
      const hLower = cleanHeaders[c].toLowerCase();
      if (/(weight|kg|length|width|height|volume|cbm)/i.test(hLower)) {
        formatRequests.push({
          repeatCell: {
            range: { sheetId: targetSheetId, startRowIndex: 1, endRowIndex: endRowFmt, startColumnIndex: c, endColumnIndex: c + 1 },
            cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0.###' } } },
            fields: 'userEnteredFormat.numberFormat'
          }
        });
      } else if (/(time|date|ngày|giờ)/i.test(hLower)) {
        formatRequests.push({
          repeatCell: {
            range: { sheetId: targetSheetId, startRowIndex: 1, endRowIndex: endRowFmt, startColumnIndex: c, endColumnIndex: c + 1 },
            cell: { userEnteredFormat: { numberFormat: { type: 'DATE_TIME', pattern: 'yyyy-mm-dd hh:mm:ss' } } },
            fields: 'userEnteredFormat.numberFormat'
          }
        });
      }
    }
    if (formatRequests.length > 0) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        requestBody: { requests: formatRequests }
      }).catch(e => console.warn('Cảnh báo format cột DATA OUTBOUND:', e.message));
    }

    cachedLichXePack = null;
    lastLichXeComputeTime = 0;

    res.json({
      success: true,
      message: `Đã đẩy ${cleanRows.length.toLocaleString('vi-VN')} đơn (đúng cột A → ${endColLetter}, giữ nguyên cột công thức AZ/BA & chuẩn hóa định dạng số/giờ) lên sheet ${tabData}!`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PHƯƠNG ÁN 1 LỊCH XE: Cào trực tiếp API SPX full 52 cột A:AZ (KHÔNG chạm cột công thức BA LUỒNG XE)
let lichXeApiSyncInFlight = null;
app.post('/api/lich-xe/sync-api', requireStaff, async (req, res) => {
  try {
    if (lichXeApiSyncInFlight) {
      const shared = await lichXeApiSyncInFlight;
      return res.json(shared);
    }
    const includeExtraPickup = req.body?.includePickupStatuses !== false;
    const targetCodes = includeExtraPickup ? spxCrawler.LICH_XE_FULL_STATUS_CODES : spxCrawler.LICH_XE_7_STATUS_CODES;
    const job = (async () => {
      const crawled = await spxCrawler.crawlFull52ByStatuses({
        sheets,
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        statusCodes: targetCodes,
        stationIdOverride: spxCrawler.DEFAULT_STATION_ID
      });
      const metaData = await sheets.spreadsheets.get({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        fields: 'sheets.properties(title,sheetId)'
      });
      const tabObj = (metaData.data.sheets || []).find(s => s.properties.sheetId === GID_LICH_XE_DATA);
      const tabData = tabObj?.properties?.title || 'DATA OUTBOUND';
      const targetSheetId = tabObj?.properties?.sheetId ?? GID_LICH_XE_DATA;
      const endColLetter = toColLetter(crawled.headers.length - 1); // AZ (52 cột, tuyệt đối KHÔNG chạm cột BA)
      await damBaoDuDongSheet(SPREADSHEET_DOI_DES_ID, targetSheetId, crawled.rows.length + 10);
      await sheets.spreadsheets.values.clear({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${tabData}'!A2:${endColLetter}`
      });
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${tabData}'!A1:${endColLetter}1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [crawled.headers] }
      });
      const CHUNK = 3000;
      for (let i = 0; i < crawled.rows.length; i += CHUNK) {
        const chunk = crawled.rows.slice(i, i + CHUNK);
        const startRow = 2 + i;
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_DOI_DES_ID,
          range: `'${tabData}'!A${startRow}:${endColLetter}${startRow + chunk.length - 1}`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: chunk }
        });
      }
      // Chuẩn hóa format cột cân nặng & ngày giờ (tránh lỗi làm tròn 0.432 -> 0)
      const formatRequests = [];
      const endRowFmt = Math.max(crawled.rows.length + 1, 2);
      for (let c = 0; c < crawled.headers.length; c++) {
        const hLower = crawled.headers[c].toLowerCase();
        if (/(weight|kg|length|width|height|volume|cbm)/i.test(hLower)) {
          formatRequests.push({
            repeatCell: {
              range: { sheetId: targetSheetId, startRowIndex: 1, endRowIndex: endRowFmt, startColumnIndex: c, endColumnIndex: c + 1 },
              cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0.###' } } },
              fields: 'userEnteredFormat.numberFormat'
            }
          });
        } else if (/(time|date|ngày|giờ)/i.test(hLower)) {
          formatRequests.push({
            repeatCell: {
              range: { sheetId: targetSheetId, startRowIndex: 1, endRowIndex: endRowFmt, startColumnIndex: c, endColumnIndex: c + 1 },
              cell: { userEnteredFormat: { numberFormat: { type: 'DATE_TIME', pattern: 'yyyy-mm-dd hh:mm:ss' } } },
              fields: 'userEnteredFormat.numberFormat'
            }
          });
        }
      }
      if (formatRequests.length > 0) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: SPREADSHEET_DOI_DES_ID,
          requestBody: { requests: formatRequests }
        }).catch(() => {});
      }
      cachedLichXePack = null;
      lastLichXeComputeTime = 0;
      const vn = spxCrawler.getNowVNFormatted();
      return {
        success: true,
        method: 'API_SPX',
        totalOrders: crawled.total,
        statusBreakdown: crawled.statusBreakdown,
        stationId: crawled.stationId,
        updatedAt: vn.fullTime,
        message: `✅ Phương án 1 (API SPX): Đã đồng bộ ${crawled.total.toLocaleString('vi-VN')} đơn full 52 cột A→AZ lên ${tabData} (bảo toàn cột công thức BA LUỒNG XE)!`
      };
    })().finally(() => { lichXeApiSyncInFlight = null; });
    lichXeApiSyncInFlight = job;
    const result = await job;
    return res.json(result);
  } catch (err) {
    console.warn('[Lịch Xe API PA1] Lỗi -> gợi ý fallback Extension:', err.message);
    return res.status(502).json({
      success: false,
      fallbackToExtension: true,
      code: err.code || 'SPX_API_FAILED',
      message: err.message || 'Lỗi cào API SPX Lịch Xe'
    });
  }
});



// ================= API CHI TIẾT RIDER (Cache 60s + Pre-Gzip ETag + hỗ trợ lọc ?riderId=...) =================
let cachedRiderDetailPack = null;
let lastRiderDetailComputeTime = 0;
let riderDetailInFlight = null;

app.get('/api/rider-detail-stats', requireAuth, async (req, res) => {
  try {
    let reqRiderId = String(req.query.riderId || '').trim();
    // Rider chỉ được xem chi tiết thống kê của CHÍNH MÌNH (chặn đọc trộm SĐT/BSX/Performance người khác)
    if (req.authAccess.role === 'RIDER') {
      reqRiderId = String(req.authAccess.id).trim();
    }
    const force = req.query.force === '1';

    let pack = null;
    if (!force && cachedRiderDetailPack && (Date.now() - lastRiderDetailComputeTime < 60000)) {
      pack = cachedRiderDetailPack;
    } else if (!force && riderDetailInFlight) {
      pack = await riderDetailInFlight;
    } else {
      const computeJob = (async () => {
    const [resTongQuan, resAccRider, resFilterTab] = await Promise.all([
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_TONG_QUAN_ID, range: "'TỔNG QUAN RD'!M1:ZZ" }),
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'ACCOUNT_RIDER'!A2:F" }),
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_PERF_HISTORY_ID, range: "'FILTER DATA'!A1:ZZ" })
    ]);

    const tqRows = resTongQuan.data.values || [];
    const accRows = resAccRider.data.values || [];
    const filterRows = resFilterTab.data.values || [];

    // 1. SĐT, Quận ở, Biển số xe từ ACCOUNT_RIDER (D, E, F)
    const accMap = {};
    accRows.forEach(r => {
      const id = (r[0] || '').toString().trim();
      if (id) accMap[id] = { phone: chuanHoaSdtVN(r[3] || ''), quanO: (r[4] || '').toString().trim(), bienSoXe: (r[5] || '').toString().trim() };
    });

    // 2. Performance từng ngày từ FILTER DATA
    const rowDateHeaders = filterRows[0] || [];
    const rowSubHeaders = filterRows[1] || [];
    const dateCols = [];
    for (let c = 7; c < Math.max(rowDateHeaders.length, rowSubHeaders.length); c++) {
      if ((rowSubHeaders[c] || '').toString().trim().toUpperCase() === 'ASSIGN') {
        const parsed = parsePerfDateKey(rowDateHeaders[c]);
        if (parsed) dateCols.push({ ...parsed, colAssign: c, colOh: c + 1 });
      }
    }
    const perfByRider = {};
    const recordedPerfDates = new Set(dateCols.map(d => d.dateStr.substring(0, 5))); // DD/MM
    for (let r = 2; r < filterRows.length; r++) {
      const row = filterRows[r] || [];
      const id = (row[5] || '').toString().trim();
      if (!id) continue;
      perfByRider[id] = {};
      dateCols.forEach(dc => {
        const a = parseInt(String(row[dc.colAssign] || '0').replace(/[^\d-]/g, ''), 10) || 0;
        const o = parseInt(String(row[dc.colOh] || '0').replace(/[^\d-]/g, ''), 10) || 0;
        perfByRider[id][dc.dateStr.substring(0, 5)] = { dateStr: dc.dateStr, assign: a, oh: o, delivered: Math.max(0, a - o), scr: a > 0 ? ((Math.max(0, a - o) / a) * 100) : 0 };
      });
    }

    // 3. Quét TỔNG QUAN RD (dòng ngày & từng Rider)
    let dateRowIdx = 1, maxDates = 0;
    for (let r = 0; r < Math.min(30, tqRows.length); r++) {
      let cnt = 0;
      (tqRows[r] || []).slice(13).forEach(v => { if (/^\d{1,2}[\/\-]\d{1,2}/.test(String(v || '').trim())) cnt++; });
      if (cnt > maxDates) { maxDates = cnt; dateRowIdx = r; }
    }
    const dateRow = tqRows[dateRowIdx] || [];
    const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const currentMonth = nowVN.getMonth() + 1;
    const todayStart = new Date(nowVN.getFullYear(), nowVN.getMonth(), nowVN.getDate()).getTime();

    const byRiderId = {};
    for (let r = dateRowIdx + 1; r < tqRows.length; r++) {
      const row = tqRows[r] || [];
      const id = (row[3] || '').toString().trim();
      const name = (row[4] || '').toString().trim();
      if (!id || !name) continue;

      const ca = (row[2] || '').toString().trim();
      const quanO = (accMap[id]?.quanO) || (row[1] || '').toString().trim();
      const phone = accMap[id]?.phone || '';
      const bienSoXe = accMap[id]?.bienSoXe || '';

      const monthOffList = [];
      const suddenOffList = [];
      const rPerfMap = perfByRider[id] || {};

      for (let c = 13; c < dateRow.length; c++) {
        const dRaw = (dateRow[c] || '').toString().trim();
        const mMatch = dRaw.match(/^(\d{1,2})[\/\-](\d{1,2})/);
        if (!mMatch) continue;
        const dNum = parseInt(mMatch[1], 10);
        const mNum = parseInt(mMatch[2], 10);
        if (mNum !== currentMonth) continue;

        const ddmm = `${String(dNum).padStart(2, '0')}/${String(mNum).padStart(2, '0')}`;
        const cellVal = (row[c] || '').toString().trim();
        const cellLower = cellVal.toLowerCase();
        const isOffOnSched = cellLower.includes('off');
        const isExplicitDx = cellLower.includes('đột xuất') || cellLower.includes('(đx)');

        const cellDateMs = new Date(nowVN.getFullYear(), mNum - 1, dNum).getTime();
        const perfDay = rPerfMap[ddmm];
        const isPastDayWithPerf = cellDateMs < todayStart && recordedPerfDates.has(ddmm);
        const isZeroAssignNoOff = isPastDayWithPerf && !isOffOnSched && (!perfDay || perfDay.assign === 0);

        if (isOffOnSched) {
          monthOffList.push({ dateStr: ddmm, label: cellVal, isSudden: isExplicitDx });
        }
        if (isExplicitDx || isZeroAssignNoOff) {
          const reason = (isExplicitDx && isZeroAssignNoOff)
            ? 'Ghi OFF đột xuất & Assign = 0'
            : (isExplicitDx ? 'Ghi OFF đột xuất trên lịch' : 'Có lịch làm nhưng Performance Assign = 0');
          suddenOffList.push({ dateStr: ddmm, reason });
          if (!isOffOnSched) {
            monthOffList.push({ dateStr: ddmm, label: 'OFF ĐX (Assign=0)', isSudden: true });
          }
        }
      }

      const dailyPerfList = Object.values(rPerfMap)
        .filter(p => p.assign > 0 || p.oh > 0)
        .sort((a, b) => b.dateStr.localeCompare(a.dateStr));

      byRiderId[id] = {
        id, name, ca, phone, quanO, bienSoXe,
        monthOffCount: monthOffList.length,
        monthOffList,
        suddenOffCount: suddenOffList.length,
        suddenOffList,
        dailyPerfList
      };
    }

    const builtPack = buildJsonPack({ success: true, byRiderId });
    cachedRiderDetailPack = builtPack;
    lastRiderDetailComputeTime = Date.now();
    return builtPack;
      })().finally(() => {
        riderDetailInFlight = null;
      });
      if (!force) riderDetailInFlight = computeJob;
      pack = await computeJob;
    }

    if (reqRiderId) {
      const single = pack?.data?.byRiderId?.[reqRiderId] || null;
      return res.json({ success: true, rider: single, byRiderId: single ? { [reqRiderId]: single } : {} });
    }
    return sendJsonPack(req, res, pack);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ================= HỆ THỐNG WEB PUSH THÔNG BÁO 2 CHIỀU VỀ ĐIỆN THOẠI =================
let webpushLib = null;
try { webpushLib = require('web-push'); } catch (e) {}

let cachedVapidKeys = null;
async function damBaoVapidKeys() {
  if (!webpushLib) return null;
  if (cachedVapidKeys) return cachedVapidKeys;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cachedVapidKeys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    webpushLib.setVapidDetails('mailto:admin@kv2.local', cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
    return cachedVapidKeys;
  }
  try {
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, fields: 'sheets.properties.title' });
    const titles = (meta.data.sheets || []).map(s => s.properties.title);
    if (!titles.includes('PUSH_SUBSCRIPTIONS')) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        requestBody: { requests: [{ addSheet: { properties: { title: 'PUSH_SUBSCRIPTIONS' } } }] }
      });
      const keys = webpushLib.generateVAPIDKeys();
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'PUSH_SUBSCRIPTIONS'!A1:E2",
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [
            ['UserId', 'Role', 'Name', 'SubscriptionJSON', 'UpdatedAt'],
            ['VAPID_CONFIG', keys.publicKey, keys.privateKey, '', new Date().toISOString()]
          ]
        }
      });
      cachedVapidKeys = keys;
    } else {
      const resCfg = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'PUSH_SUBSCRIPTIONS'!A2:C2" });
      const row = (resCfg.data.values || [])[0] || [];
      if (row[0] === 'VAPID_CONFIG' && row[1] && row[2]) {
        cachedVapidKeys = { publicKey: row[1], privateKey: row[2] };
      } else {
        const keys = webpushLib.generateVAPIDKeys();
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: "'PUSH_SUBSCRIPTIONS'!A2:E2",
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: [['VAPID_CONFIG', keys.publicKey, keys.privateKey, '', new Date().toISOString()]] }
        });
        cachedVapidKeys = keys;
      }
    }
    webpushLib.setVapidDetails('mailto:admin@kv2.local', cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
    return cachedVapidKeys;
  } catch (e) {
    return null;
  }
}

app.get('/api/push/vapid-public-key', async (req, res) => {
  const keys = await damBaoVapidKeys();
  res.json({ success: Boolean(keys), publicKey: keys ? keys.publicKey : '' });
});

app.post('/api/push/subscribe', requireAuth, async (req, res) => {
  try {
    const { subscription } = req.body;
    // Lấy userId, role, name trực tiếp từ JWT đã xác thực (chặn Rider giả mạo role ADMIN nhận trộm thông báo)
    const userId = String(req.authAccess.id).trim();
    const role = String(req.authAccess.role).trim();
    const name = String(req.authAccess.name || userId).trim();
    if (!userId || !subscription) return res.status(400).json({ success: false });
    await damBaoVapidKeys();
    const resRows = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'PUSH_SUBSCRIPTIONS'!A3:E" });
    const rows = resRows.data.values || [];
    const subStr = JSON.stringify(subscription);
    const idx = rows.findIndex(r => String(r[0] || '').trim() === String(userId).trim());
    const nowStr = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

    if (idx !== -1) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'PUSH_SUBSCRIPTIONS'!A${idx + 3}:E${idx + 3}`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [[userId, role || '', name || '', subStr, nowStr]] }
      });
    } else {
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'PUSH_SUBSCRIPTIONS'!A:E",
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [[userId, role || '', name || '', subStr, nowStr]] }
      });
    }
    cachedPushSubRows = null;
    lastPushSubFetchTime = 0;

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false });
  }
});

let cachedPushSubRows = null;
let lastPushSubFetchTime = 0;
const deadPushEndpoints = new Set();

async function layDanhSachPushSubsCached() {
  let rows = cachedPushSubRows;
  if (!rows || (Date.now() - lastPushSubFetchTime > 300000)) {
    const resRows = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: "'PUSH_SUBSCRIPTIONS'!A3:E"
    });
    rows = resRows.data.values || [];
    cachedPushSubRows = rows;
    lastPushSubFetchTime = Date.now();
  }
  return rows;
}

async function sendPushBatched(tasks, batchSize = 15) {
  for (let i = 0; i < tasks.length; i += batchSize) {
    const chunk = tasks.slice(i, i + batchSize);
    await Promise.allSettled(chunk.map(async ({ subObj, payloadStr }) => {
      const ep = subObj?.endpoint || '';
      if (ep && deadPushEndpoints.has(ep)) return;
      try {
        await webpushLib.sendNotification(subObj, payloadStr);
      } catch (errSend) {
        const sc = errSend?.statusCode || errSend?.status;
        if (ep && (sc === 404 || sc === 410)) {
          deadPushEndpoints.add(ep); // Bỏ qua thiết bị đã gỡ app/hết hạn subscription
        }
      }
    }));
  }
}

async function guiThongBaoPushHaiChieu(targetType, targetRiderId, payloadObj) {
  try {
    const keys = await damBaoVapidKeys();
    if (!keys || !webpushLib) return;
    const rows = await layDanhSachPushSubsCached();
    const payloadStr = JSON.stringify(payloadObj);
    const tasks = [];
    for (const r of rows) {
      const uid = String(r[0] || '').trim();
      const role = String(r[1] || '').trim().toUpperCase();
      const subRaw = r[3];
      if (!subRaw) continue;
      const isMatch = targetType === 'SUPER_ADMIN'
        ? (role === 'SUPER_ADMIN')
        : (targetType === 'ADMINS'
          ? (role === 'FTE' || role === 'SUPER_ADMIN')
          : (uid === String(targetRiderId).trim()));
      if (!isMatch) continue;
      try {
        tasks.push({ subObj: JSON.parse(subRaw), payloadStr });
      } catch (e) {}
    }
    if (tasks.length > 0) await sendPushBatched(tasks, 15);
  } catch (e) {}
}

async function guiThongBaoPushHangLoatRiders(items) {
  try {
    if (!Array.isArray(items) || items.length === 0) return { pushedDevices: 0, matchedRiders: 0 };
    const keys = await damBaoVapidKeys();
    if (!keys || !webpushLib) return { pushedDevices: 0, matchedRiders: 0 };
    const rows = await layDanhSachPushSubsCached();
    const subByUid = new Map();
    for (const r of rows) {
      const uid = String(r[0] || '').trim();
      const subRaw = r[3];
      if (!uid || !subRaw) continue;
      try {
        if (!subByUid.has(uid)) subByUid.set(uid, []);
        subByUid.get(uid).push(JSON.parse(subRaw));
      } catch (e) {}
    }
    const tasks = [];
    let matchedRiders = 0;
    items.forEach(({ riderId, payload }) => {
      const subs = subByUid.get(String(riderId || '').trim());
      if (!subs || subs.length === 0) return;
      matchedRiders++;
      const payloadStr = JSON.stringify(payload);
      subs.forEach(subObj => tasks.push({ subObj, payloadStr }));
    });
    if (tasks.length > 0) await sendPushBatched(tasks, 15);
    return { pushedDevices: tasks.length, matchedRiders };
  } catch (e) {
    return { pushedDevices: 0, matchedRiders: 0 };
  }
}


// ================= HỆ THỐNG HỘP GÓP Ý CẢI TIẾN WEB (RIDER & FTE GỬI -> SUPER ADMIN QUẢN LÝ) =================
const GOP_Y_TAB_NAME = 'GOP_Y_WEB';
let gopYTabChecked = false;

async function damBaoTabGopYWeb() {
  if (gopYTabChecked) return;
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ACCOUNT_ID,
    fields: 'sheets.properties.title'
  });
  const titles = (meta.data.sheets || []).map(s => s.properties.title);
  if (!titles.includes(GOP_Y_TAB_NAME)) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: GOP_Y_TAB_NAME } } }] }
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${GOP_Y_TAB_NAME}'!A1:K1`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [['Mã Góp Ý', 'Thời Gian', 'Vai Trò', 'ID', 'Họ Tên', 'Ẩn Danh', 'Danh Mục', 'Đánh Giá (Sao)', 'Nội Dung', 'Trạng Thái', 'Ghi Chú Admin']]
      }
    });
  }
  gopYTabChecked = true;
}

app.post('/api/gop-y/create', requireAuth, feedbackLimiter, async (req, res) => {
  try {
    const { category, rating, content, anonymous } = req.body || {};
    const cleanContent = String(content || '').trim();
    if (cleanContent.length < 5) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập nội dung góp ý rõ ràng (tối thiểu 5 ký tự)!' });
    }
    if (cleanContent.length > 1500) {
      return res.status(400).json({ success: false, message: 'Nội dung góp ý tối đa 1.500 ký tự!' });
    }
    const allowedCats = ['Vận hành / Chia tuyến', 'Lịch OFF / Duyệt phép', 'Đề xuất tính năng', 'Báo lỗi', 'Giao diện', 'Tốc độ / Khác'];
    const cleanCat = allowedCats.includes(String(category || '').trim()) ? String(category).trim() : 'Vận hành / Chia tuyến';
    const numRating = Math.min(5, Math.max(1, parseInt(rating, 10) || 5));
    const isAnon = Boolean(anonymous);
    const fbId = `GY_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

    const senderRole = req.authAccess.role || 'RIDER';
    const senderId = isAnon ? 'Ẩn danh' : String(req.authAccess.id || req.authAccess.username || '');
    const senderName = isAnon ? 'Người dùng ẩn danh' : String(req.authAccess.name || senderId);

    // Nếu là Acc Demo (999999): lưu vào Sandbox riêng cho Super Admin kiểm tra (KHÔNG ghi rác lên Google Sheet thật!)
    if (isDemoRiderId(req.authAccess.id)) {
      const demoFb = {
        rowIndex: 99500 + (demoRiderSandbox.feedbacks.length + 1),
        id: `DEMO_${fbId}`,
        timestamp: tsVN,
        role: 'RIDER_DEMO',
        senderId: isAnon ? 'Ẩn danh (Acc Demo 999999)' : DEMO_RIDER_ID,
        senderName: isAnon ? '🧪 Ẩn danh (Acc Demo)' : `🧪 ${DEMO_RIDER_NAME}`,
        anonymous: isAnon,
        category: cleanCat,
        rating: numRating,
        content: cleanContent,
        status: 'Chưa xem',
        adminNote: '',
        isDemo: true
      };
      demoRiderSandbox.feedbacks.unshift(demoFb);
      if (demoRiderSandbox.feedbacks.length > 40) demoRiderSandbox.feedbacks.length = 40;
      recordDemoSandboxEvent({
        category: 'GOP_Y',
        title: `Gửi Góp ý Web (${cleanCat} • ${numRating}⭐${isAnon ? ' • Ẩn danh' : ''})`,
        summary: cleanContent,
        payload: { id: demoFb.id, category: cleanCat, rating: numRating, anonymous: isAnon, content: cleanContent }
      });
      return res.json({
        success: true,
        isDemo: true,
        id: demoFb.id,
        message: '🧪 [CHẾ ĐỘ TEST DEMO] Gửi góp ý thành công! Super Admin đã thấy góp ý này trong Hộp Kiểm Thử & mục Góp ý Web (KHÔNG ghi rác lên Sheet thật).'
      });
    }

    await withWriteLock('GOP_Y_WEB', async () => {
      await damBaoTabGopYWeb();
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'${GOP_Y_TAB_NAME}'!A:K`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [[fbId, tsVN, senderRole, senderId, senderName, isAnon ? 'Có' : 'Không', cleanCat, String(numRating), cleanContent, 'Chưa xem', '']]
        }
      });
    });

    return res.json({
      success: true,
      id: fbId,
      message: 'Cảm ơn bạn đã gửi góp ý! Ban điều hành KV2 đã tiếp nhận để cải tiến web ngày càng mượt hơn.'
    });
  } catch (err) {
    console.error('Lỗi gửi góp ý web:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi lưu góp ý: ' + err.message });
  }
});

app.get('/api/admin/gop-y/list', requireSuperAdmin, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    await damBaoTabGopYWeb();
    const r = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${GOP_Y_TAB_NAME}'!A2:K`
    });
    const rows = r.data.values || [];
    const realList = rows
      .map((row, idx) => ({
        rowIndex: idx + 2,
        id: String(row[0] || '').trim(),
        timestamp: String(row[1] || '').trim(),
        role: String(row[2] || '').trim(),
        senderId: String(row[3] || '').trim(),
        senderName: String(row[4] || '').trim(),
        anonymous: String(row[5] || '').trim() === 'Có',
        category: String(row[6] || 'Đề xuất tính năng').trim(),
        rating: parseInt(row[7], 10) || 5,
        content: String(row[8] || '').trim(),
        status: String(row[9] || 'Chưa xem').trim(),
        adminNote: String(row[10] || '').trim()
      }))
      .filter(it => it.content || it.id)
      .reverse();

    const list = [...(demoRiderSandbox.feedbacks || []), ...realList];

    const stats = {
      total: list.length,
      chuaXem: list.filter(i => i.status === 'Chưa xem').length,
      dangXuLy: list.filter(i => i.status === 'Đang xử lý').length,
      daXong: list.filter(i => i.status === 'Đã xong').length,
      avgRating: list.length ? Number((list.reduce((s, x) => s + x.rating, 0) / list.length).toFixed(1)) : 0
    };
    return res.json({ success: true, stats, data: list });
  } catch (err) {
    console.error('Lỗi tải danh sách góp ý web:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi tải danh sách góp ý: ' + err.message });
  }
});

app.post('/api/admin/gop-y/update-status', requireSuperAdmin, async (req, res) => {
  try {
    const out = await withWriteLock('GOP_Y_WEB', async () => {
      await damBaoTabGopYWeb();
      const { rowIndex, id, status, adminNote } = req.body || {};
      const allowedSt = ['Chưa xem', 'Đang xử lý', 'Đã xong'];
      const cleanSt = allowedSt.includes(String(status || '').trim()) ? String(status).trim() : 'Đã xong';
      const cleanNote = String(adminNote || '').trim();

      if (String(id || '').startsWith('DEMO_') || Number(rowIndex) >= 99500) {
        const hitDemoFb = (demoRiderSandbox.feedbacks || []).find(f => (id && f.id === id) || Number(f.rowIndex) === Number(rowIndex));
        if (!hitDemoFb) return { status: 404, body: { success: false, message: 'Không tìm thấy góp ý Acc Demo!' } };
        hitDemoFb.status = cleanSt;
        hitDemoFb.adminNote = cleanNote;
        return { status: 200, body: { success: true, message: `🧪 [TEST DEMO] Đã cập nhật trạng thái góp ý Demo thành "${cleanSt}"!` } };
      }

      let targetRow = parseInt(rowIndex, 10) || -1;
      if (id) {
        const r = await sheets.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'${GOP_Y_TAB_NAME}'!A2:A`
        });
        const idx = (r.data.values || []).findIndex(row => String(row[0] || '').trim() === String(id).trim());
        if (idx !== -1) targetRow = idx + 2;
      }
      if (targetRow < 2) return { status: 404, body: { success: false, message: 'Không tìm thấy dòng góp ý!' } };

      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'${GOP_Y_TAB_NAME}'!J${targetRow}:K${targetRow}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[cleanSt, cleanNote]] }
      });
      return { status: 200, body: { success: true, message: `Đã cập nhật trạng thái góp ý thành "${cleanSt}"!` } };
    });
    return res.status(out.status).json(out.body);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi cập nhật trạng thái góp ý: ' + err.message });
  }
});

// ================= HỆ THỐNG YÊU CẦU QUÊN MẬT KHẨU RIDER (RIDER GỬI -> CHỈ SUPER ADMIN XỬ LÝ) =================
const FORGOT_PASS_TAB_NAME = 'YEU_CAU_QUEN_MK';
let forgotPassTabChecked = false;
let cachedPendingForgotPassReal = 0;
let lastForgotPassCountTime = 0;

const forgotPassLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 6,
  keyGenerator: (req) => {
    const rid = String(req.body?.riderId || '').trim().toLowerCase();
    return rid ? `fp:${rid}:${ipKeyGenerator(req.ip || '')}` : `fp-ip:${ipKeyGenerator(req.ip || '')}`;
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Bạn gửi yêu cầu quên mật khẩu quá nhiều lần, vui lòng đợi 15 phút hoặc nhắn Zalo trực tiếp cho Phúc Anh!' }
});

async function damBaoTabQuenMatKhau() {
  if (forgotPassTabChecked) return;
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ACCOUNT_ID,
    fields: 'sheets.properties.title'
  });
  const titles = (meta.data.sheets || []).map(s => s.properties.title);
  if (!titles.includes(FORGOT_PASS_TAB_NAME)) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: FORGOT_PASS_TAB_NAME } } }] }
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${FORGOT_PASS_TAB_NAME}'!A1:J1`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [['Mã Yêu Cầu', 'Thời Gian', 'Mã Rider', 'Họ và Tên', 'SĐT Liên Hệ', 'Đối Chiếu SĐT', 'Ghi Chú', 'Trạng Thái', 'Người Xử Lý', 'Thời Gian Xử Lý']]
      }
    });
  }
  forgotPassTabChecked = true;
}

async function getPendingForgotPassCountCached(force = false) {
  const demoPending = (demoRiderSandbox.forgotRequests || []).filter(r => r.status === 'Chờ xử lý').length;
  if (!force && lastForgotPassCountTime > 0 && (Date.now() - lastForgotPassCountTime < 45000)) {
    return cachedPendingForgotPassReal + demoPending;
  }
  try {
    await damBaoTabQuenMatKhau();
    const r = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${FORGOT_PASS_TAB_NAME}'!H2:H`
    });
    const rows = r.data.values || [];
    cachedPendingForgotPassReal = rows.filter(row => String(row[0] || '').trim() === 'Chờ xử lý').length;
    lastForgotPassCountTime = Date.now();
  } catch (e) {
    lastForgotPassCountTime = Date.now();
  }
  return cachedPendingForgotPassReal + demoPending;
}

async function autoResolvePendingForgotPassForRider(riderId, statusLabel, adminName) {
  const cleanId = String(riderId || '').trim().toLowerCase();
  if (!cleanId) return;
  const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  await withWriteLock('YEU_CAU_QUEN_MK', async () => {
    await damBaoTabQuenMatKhau();
    const r = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${FORGOT_PASS_TAB_NAME}'!A2:J`
    });
    const rows = r.data.values || [];
    const dataUpdates = [];
    rows.forEach((row, idx) => {
      if (String(row[2] || '').trim().toLowerCase() === cleanId && String(row[7] || '').trim() === 'Chờ xử lý') {
        dataUpdates.push({
          range: `'${FORGOT_PASS_TAB_NAME}'!H${idx + 2}:J${idx + 2}`,
          values: [[statusLabel || 'Đã cấp lại MK', adminName || 'Super Admin', tsVN]]
        });
      }
    });
    if (dataUpdates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        requestBody: { valueInputOption: 'RAW', data: dataUpdates }
      });
      lastForgotPassCountTime = 0;
    }
  });
}

// Rider gửi yêu cầu Quên mật khẩu ngay từ màn hình đăng nhập (Không cần đăng nhập, có rate-limit & chống rò rỉ PII)
app.post('/api/auth/forgot-password-request', forgotPassLimiter, async (req, res) => {
  try {
    const cleanId = String(req.body?.riderId || '').trim();
    const cleanPhone = chuanHoaSdtVN(req.body?.phone || '');
    const cleanNote = String(req.body?.note || '').trim().slice(0, 300);

    if (!cleanId || cleanId.length < 3 || cleanId.length > 20) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đúng Mã ID Rider của bạn (VD: 143231)!' });
    }
    if (!cleanPhone || !/^0\d{8,10}$/.test(cleanPhone)) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đúng Số điện thoại (9–11 chữ số, bắt đầu bằng số 0) để Admin đối chiếu & gửi lại MK!' });
    }

    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const fpId = `FP_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    // Nếu test bằng Acc Demo 999999 -> đổ về Sandbox cho Super Admin kiểm tra (KHÔNG ghi Sheet thật)
    if (isDemoRiderId(cleanId)) {
      const savedDemoPhone = chuanHoaSdtVN(demoRiderSandbox.phone || '0909999999');
      const phoneMatch = savedDemoPhone && savedDemoPhone === cleanPhone
        ? '✅ Khớp SĐT hồ sơ'
        : `⚠️ Khác SĐT hồ sơ (HS: ${savedDemoPhone || 'trống'})`;
      const demoFp = {
        rowIndex: 99700 + ((demoRiderSandbox.forgotRequests || []).length + 1),
        id: `DEMO_${fpId}`,
        timestamp: tsVN,
        riderId: DEMO_RIDER_ID,
        riderName: `🧪 ${DEMO_RIDER_NAME}`,
        phone: cleanPhone,
        phoneMatch,
        note: cleanNote || 'Test quên mật khẩu từ màn hình đăng nhập',
        status: 'Chờ xử lý',
        resolvedBy: '',
        resolvedAt: '',
        isDemo: true
      };
      if (!Array.isArray(demoRiderSandbox.forgotRequests)) demoRiderSandbox.forgotRequests = [];
      demoRiderSandbox.forgotRequests.unshift(demoFp);
      if (demoRiderSandbox.forgotRequests.length > 30) demoRiderSandbox.forgotRequests.length = 30;
      recordDemoSandboxEvent({
        category: 'MAT_KHAU',
        title: `Yêu cầu Quên mật khẩu (${phoneMatch.startsWith('✅') ? 'Khớp SĐT' : 'Khác SĐT'})`,
        summary: `ID: ${DEMO_RIDER_ID} • SĐT: ${cleanPhone}${cleanNote ? ' • Ghi chú: ' + cleanNote : ''}`,
        payload: { id: demoFp.id, phone: cleanPhone, phoneMatch, note: demoFp.note }
      });
      return res.json({
        success: true,
        isDemo: true,
        requestId: demoFp.id,
        message: '🧪 [CHẾ ĐỘ TEST DEMO] Đã gửi yêu cầu Quên mật khẩu! Super Admin sẽ thấy chấm đỏ ngay trên Sidebar & tab Yêu cầu Quên MK (KHÔNG ghi rác lên Google Sheet thật).'
      });
    }

    // Kiểm tra Rider có trong danh sách KV2 (ACCOUNT_RIDER hoặc TỔNG QUAN RD) — tuyệt đối không tiết lộ SĐT/tên thật ra response public
    const [resAcc, riderPack] = await Promise.all([
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'ACCOUNT_RIDER'!A2:F" }),
      fetchRiderDataCached(false).catch(() => null)
    ]);
    const accRows = resAcc.data.values || [];
    const accRow = accRows.find(r => String(r[0] || '').trim().toLowerCase() === cleanId.toLowerCase());
    const rosterRd = (riderPack?.data?.riders || []).find(r => String(r.id || '').trim().toLowerCase() === cleanId.toLowerCase());

    if (!accRow && !rosterRd) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy Mã ID Rider này trong danh sách KV2! Vui lòng kiểm tra lại Mã ID (chỉ nhập phần số, không khoảng trắng).'
      });
    }

    const riderName = String((accRow ? accRow[2] : '') || rosterRd?.name || cleanId).normalize('NFC').trim();
    const savedPhone = chuanHoaSdtVN((accRow ? accRow[3] : '') || rosterRd?.phone || '');
    const isMatched = Boolean(savedPhone && savedPhone === cleanPhone);
    const phoneMatch = savedPhone
      ? (isMatched ? '✅ Khớp SĐT hồ sơ' : `⚠️ Khác SĐT hồ sơ (HS: ${savedPhone})`)
      : '⚪ Hồ sơ chưa lưu SĐT';

    const saveOut = await withWriteLock('YEU_CAU_QUEN_MK', async () => {
      await damBaoTabQuenMatKhau();
      const existingRes = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'${FORGOT_PASS_TAB_NAME}'!A2:J`
      });
      const existingRows = existingRes.data.values || [];
      const pendingIdx = existingRows.findIndex(r =>
        String(r[2] || '').trim().toLowerCase() === cleanId.toLowerCase() &&
        String(r[7] || '').trim() === 'Chờ xử lý'
      );

      if (pendingIdx !== -1) {
        const rowNum = pendingIdx + 2;
        const existId = String(existingRows[pendingIdx][0] || fpId).trim();
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'${FORGOT_PASS_TAB_NAME}'!B${rowNum}:G${rowNum}`,
          valueInputOption: 'RAW',
          requestBody: {
            values: [[tsVN, cleanId, riderName, cleanPhone, phoneMatch, cleanNote || existingRows[pendingIdx][6] || '']]
          }
        });
        lastForgotPassCountTime = 0;
        return { alreadyPending: true, requestId: existId };
      }

      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'${FORGOT_PASS_TAB_NAME}'!A:J`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [[fpId, tsVN, cleanId, riderName, cleanPhone, phoneMatch, cleanNote, 'Chờ xử lý', '', '']]
        }
      });
      lastForgotPassCountTime = 0;
      return { alreadyPending: false, requestId: fpId };
    });

    // Bắn thông báo Web Push CHỈ RIÊNG tới Super Admin (tuyệt đối không gửi cho FTE thường)
    guiThongBaoPushHaiChieu('SUPER_ADMIN', '', {
      title: `🔑 Rider ${riderName} (${cleanId}) báo Quên MK!`,
      body: `SĐT: ${cleanPhone} • ${isMatched ? '✅ Khớp SĐT hồ sơ' : '⚠️ Kiểm tra SĐT'}${cleanNote ? ' • ' + cleanNote : ''}`,
      url: '/quan-ly-tai-khoan?tab=forgot',
      tag: `kv2-forgot-${cleanId}`
    });

    return res.json({
      success: true,
      alreadyPending: saveOut.alreadyPending,
      requestId: saveOut.requestId,
      message: saveOut.alreadyPending
        ? 'Yêu cầu cấp lại mật khẩu của bạn đã có trong hàng chờ và hệ thống vừa nhắc lại Admin KV2! Nếu đang cần gấp đầu ca, bạn có thể nhắn thêm Zalo cho Phúc Anh nhé.'
        : 'Đã gửi yêu cầu cấp lại mật khẩu tới Super Admin KV2! Admin sẽ cấp lại MK và gửi qua Zalo/SĐT của bạn sớm nhất. Nếu đang cần gấp đầu ca, bạn có thể nhắn thêm cho Phúc Anh.'
    });
  } catch (err) {
    console.error('Lỗi gửi yêu cầu quên mật khẩu:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi gửi yêu cầu: ' + err.message });
  }
});

// ================= QUÊN MẬT KHẨU QUA TIN NHẮN SMS MÃ 6 SỐ VỀ ĐIỆN THOẠI RIDER =================
const smsOtpResetSessions = new Map(); // key: cleanPhone -> { riderId, riderName, phone, codeHash, expiresAt, createdAt, attempts, isDemo }

const smsOtpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 6,
  keyGenerator: (req) => {
    const ph = chuanHoaSdtVN(req.body?.phone || '');
    return ph ? `sms-otp:${ph}:${ipKeyGenerator(req.ip || '')}` : `sms-otp-ip:${ipKeyGenerator(req.ip || '')}`;
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Bạn yêu cầu gửi mã SMS quá nhiều lần, vui lòng đợi 15 phút rồi thử lại!' }
});

function formatPhoneToE164VN(phone0) {
  const clean = chuanHoaSdtVN(phone0 || '');
  if (!clean) return '';
  if (clean.startsWith('0')) return '+84' + clean.slice(1);
  if (clean.startsWith('84')) return '+' + clean;
  return clean;
}

function maskPhoneVN(phone0) {
  const s = chuanHoaSdtVN(phone0 || '');
  if (s.length < 7) return s;
  return s.slice(0, 3) + '****' + s.slice(-3);
}

function hashOtpCode(phone0, code6) {
  return crypto.createHash('sha256').update(`KV2_OTP|${phone0}|${code6}|${JWT_SECRET}`).digest('hex');
}

// Bộ gửi SMS đa cổng (tự nhận cấu hình từ biến môi trường Render):
// 1. TextBee Android SMS Gateway (MIỄN PHÍ dùng SIM máy Android): TEXTBEE_API_KEY + TEXTBEE_DEVICE_ID
// 2. eSMS.vn: ESMS_API_KEY + ESMS_SECRET_KEY (+ ESMS_BRANDNAME / ESMS_TYPE)
// 3. SpeedSMS.vn: SPEEDSMS_ACCESS_TOKEN (+ SPEEDSMS_TYPE / SPEEDSMS_SENDER)
// 4. Twilio: TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM
// 5. Custom Webhook SMS: SMS_WEBHOOK_URL (+ SMS_WEBHOOK_TOKEN)
async function sendSmsOtpToPhoneVN(phone0, smsText, code6) {
  const phoneE164 = formatPhoneToE164VN(phone0);

  if (process.env.TEXTBEE_API_KEY && process.env.TEXTBEE_DEVICE_ID) {
    try {
      const url = `https://api.textbee.dev/api/v1/gateway/devices/${encodeURIComponent(process.env.TEXTBEE_DEVICE_ID.trim())}/send-sms`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env.TEXTBEE_API_KEY.trim()
        },
        body: JSON.stringify({ recipients: [phoneE164], message: smsText })
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) return { sent: true, provider: 'TextBee Android SMS', detail: data?.message || 'OK' };
      console.warn('[SMS TextBee] Lỗi:', resp.status, data);
    } catch (e) {
      console.warn('[SMS TextBee] Exception:', e.message);
    }
  }

  if (process.env.ESMS_API_KEY && process.env.ESMS_SECRET_KEY) {
    try {
      const payload = {
        ApiKey: process.env.ESMS_API_KEY.trim(),
        SecretKey: process.env.ESMS_SECRET_KEY.trim(),
        Phone: phone0,
        Content: smsText,
        SmsType: String(process.env.ESMS_TYPE || '2').trim()
      };
      if (process.env.ESMS_BRANDNAME) payload.Brandname = process.env.ESMS_BRANDNAME.trim();
      const resp = await fetch('https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && String(data.CodeResult) === '100') {
        return { sent: true, provider: 'eSMS.vn', detail: data.SMSID || 'OK' };
      }
      console.warn('[SMS eSMS] Lỗi:', data);
    } catch (e) {
      console.warn('[SMS eSMS] Exception:', e.message);
    }
  }

  if (process.env.SPEEDSMS_ACCESS_TOKEN) {
    try {
      const auth = Buffer.from(`${process.env.SPEEDSMS_ACCESS_TOKEN.trim()}:x`).toString('base64');
      const payload = {
        to: [phone0],
        content: smsText,
        sms_type: Number(process.env.SPEEDSMS_TYPE || 2)
      };
      if (process.env.SPEEDSMS_SENDER) payload.sender = process.env.SPEEDSMS_SENDER.trim();
      const resp = await fetch('https://api.speedsms.vn/index.php/sms/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Basic ${auth}`
        },
        body: JSON.stringify(payload)
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.status === 'success') {
        return { sent: true, provider: 'SpeedSMS.vn', detail: 'OK' };
      }
      console.warn('[SMS SpeedSMS] Lỗi:', data);
    } catch (e) {
      console.warn('[SMS SpeedSMS] Exception:', e.message);
    }
  }

  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM) {
    try {
      const sid = process.env.TWILIO_ACCOUNT_SID.trim();
      const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN.trim()}`).toString('base64');
      const bodyParams = new URLSearchParams({
        To: phoneE164,
        From: process.env.TWILIO_FROM.trim(),
        Body: smsText
      });
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': `Basic ${auth}`
        },
        body: bodyParams.toString()
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.sid) {
        return { sent: true, provider: 'Twilio SMS', detail: data.sid };
      }
      console.warn('[SMS Twilio] Lỗi:', data);
    } catch (e) {
      console.warn('[SMS Twilio] Exception:', e.message);
    }
  }

  if (process.env.SMS_WEBHOOK_URL) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (process.env.SMS_WEBHOOK_TOKEN) headers['Authorization'] = `Bearer ${process.env.SMS_WEBHOOK_TOKEN.trim()}`;
      const resp = await fetch(process.env.SMS_WEBHOOK_URL.trim(), {
        method: 'POST',
        headers,
        body: JSON.stringify({ phone: phone0, phoneE164, message: smsText, code: code6 })
      });
      if (resp.ok) return { sent: true, provider: 'Custom SMS Gateway', detail: 'OK' };
      console.warn('[SMS Webhook] HTTP', resp.status);
    } catch (e) {
      console.warn('[SMS Webhook] Exception:', e.message);
    }
  }

  return { sent: false, provider: 'NONE', detail: 'Chưa cấu hình cổng SMS trên Render (TEXTBEE / ESMS / SPEEDSMS / TWILIO / SMS_WEBHOOK_URL)' };
}

// Bước 1 Quên MK qua SĐT: Rider nhập SĐT -> rút mã 6 số duy nhất -> gửi tin nhắn SMS (và Push nếu có)
app.post('/api/auth/sms-otp-request', smsOtpRequestLimiter, async (req, res) => {
  try {
    const cleanPhone = chuanHoaSdtVN(req.body?.phone || '');
    const cleanRiderIdInput = String(req.body?.riderId || '').trim();
    if (!cleanPhone || !/^0\d{8,10}$/.test(cleanPhone)) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đúng Số điện thoại hồ sơ (9–11 số, giữ nguyên số 0 ở đầu)!' });
    }

    const existingOtp = smsOtpResetSessions.get(cleanPhone);
    if (existingOtp && (Date.now() - existingOtp.createdAt) < 45 * 1000) {
      const waitSec = Math.ceil((45000 - (Date.now() - existingOtp.createdAt)) / 1000);
      return res.status(429).json({ success: false, message: `Vui lòng đợi ${waitSec} giây trước khi yêu cầu gửi lại mã 6 số!` });
    }

    // Chế độ Acc Demo 999999 (hoặc SĐT mẫu Demo) -> mô phỏng gửi tin nhắn SMS trong Sandbox
    const demoPhone = chuanHoaSdtVN(demoRiderSandbox.phone || '0909999999');
    if (isDemoRiderId(cleanRiderIdInput) || (cleanPhone === demoPhone && (!cleanRiderIdInput || isDemoRiderId(cleanRiderIdInput)))) {
      const code6 = rutMa6SoDemoSandbox();
      smsOtpResetSessions.set(cleanPhone, {
        riderId: DEMO_RIDER_ID,
        riderName: DEMO_RIDER_NAME,
        phone: cleanPhone,
        codeHash: hashOtpCode(cleanPhone, code6),
        createdAt: Date.now(),
        expiresAt: Date.now() + 10 * 60 * 1000,
        attempts: 0,
        isDemo: true
      });
      recordDemoSandboxEvent({
        category: 'MAT_KHAU',
        title: 'Gửi SMS OTP 6 số đổi mật khẩu (Sandbox)',
        summary: `SĐT ${cleanPhone} • Mã 6 số mẫu: ${code6} (hiệu lực 10 phút)`,
        payload: { phone: cleanPhone, riderId: DEMO_RIDER_ID }
      });
      return res.json({
        success: true,
        isDemo: true,
        deliveryChannel: 'DEMO_SMS',
        maskedPhone: maskPhoneVN(cleanPhone),
        riderIdHint: DEMO_RIDER_ID,
        demoSimulatedSmsCode: code6,
        message: `🧪 [SMS MÔ PHỎNG ACC DEMO 999999] Tin nhắn mã 6 số gửi về ${maskPhoneVN(cleanPhone)}: ${code6} (hiệu lực 10 phút). Nhập mã này bên dưới để test đổi mật khẩu!`
      });
    }

    // Tìm Rider theo SĐT trên ACCOUNT_RIDER & TỔNG QUAN RD
    const [resAcc, riderPack] = await Promise.all([
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'ACCOUNT_RIDER'!A2:F" }),
      fetchRiderDataCached(false).catch(() => null)
    ]);
    const accRows = resAcc.data.values || [];
    const rosterList = riderPack?.data?.riders || [];

    const matchedMap = new Map();
    accRows.forEach(r => {
      const id = String(r[0] || '').trim();
      const ph = chuanHoaSdtVN(r[3] || '');
      if (id && ph && ph === cleanPhone) {
        matchedMap.set(id.toLowerCase(), { id, name: String(r[2] || id).normalize('NFC').trim(), phone: ph });
      }
    });
    rosterList.forEach(rd => {
      const id = String(rd.id || '').trim();
      const ph = chuanHoaSdtVN(rd.phone || '');
      if (id && ph && ph === cleanPhone && !matchedMap.has(id.toLowerCase())) {
        matchedMap.set(id.toLowerCase(), { id, name: String(rd.name || id).normalize('NFC').trim(), phone: ph });
      }
    });

    let candidates = Array.from(matchedMap.values());
    if (cleanRiderIdInput) {
      candidates = candidates.filter(c => c.id.toLowerCase() === cleanRiderIdInput.toLowerCase());
    }

    if (candidates.length === 0) {
      return res.status(404).json({
        success: false,
        needAdminRequest: true,
        message: cleanRiderIdInput
          ? `Số điện thoại ${maskPhoneVN(cleanPhone)} không khớp với hồ sơ của Mã ID ${cleanRiderIdInput}! Vui lòng kiểm tra lại SĐT đã lưu trên app hoặc chuyển sang tab "Nhờ Admin cấp mã".`
          : `Không tìm thấy hồ sơ Rider nào đã lưu SĐT ${maskPhoneVN(cleanPhone)}! Nếu bạn chưa từng cập nhật SĐT trên app, hãy chuyển sang tab "Nhờ Admin cấp mã".`
      });
    }

    if (candidates.length > 1) {
      return res.status(400).json({
        success: false,
        needRiderId: true,
        message: 'Số điện thoại này đang trùng trên nhiều hơn 1 tài khoản Rider! Vui lòng nhập thêm Mã ID Rider của bạn để nhận mã 6 số chính xác.'
      });
    }

    const target = candidates[0];
    const drawn = await rutMotMa6SoTuKho({
      riderId: target.id,
      riderName: target.name,
      actorName: 'Hệ thống SMS OTP',
      methodLabel: `SMS OTP đổi MK (${maskPhoneVN(cleanPhone)})`
    });
    const code6 = drawn.code;

    smsOtpResetSessions.set(cleanPhone, {
      riderId: target.id,
      riderName: target.name,
      phone: cleanPhone,
      codeHash: hashOtpCode(cleanPhone, code6),
      createdAt: Date.now(),
      expiresAt: Date.now() + 10 * 60 * 1000,
      attempts: 0,
      isDemo: false
    });

    const smsText = `[DIEU PHOI KV2] Ma xac nhan doi mat khau cua Rider ${target.id} la: ${code6} (hieu luc 10 phut). Khong chia se ma nay!`;
    const smsRes = await sendSmsOtpToPhoneVN(cleanPhone, smsText, code6);

    let pushSent = false;
    try {
      const pushOut = await guiThongBaoPushHaiChieu('RIDER', target.id, {
        title: '🔑 Mã xác nhận 6 số đổi MK KV2',
        body: `Mã 6 số của bạn là: ${code6} (hiệu lực 10 phút). Nhập mã vào app để đổi mật khẩu mới!`,
        url: '/',
        tag: `kv2-otp-${target.id}`
      });
      pushSent = Boolean(pushOut && Number(pushOut.sent) > 0);
    } catch (e) {}

    if (smsRes.sent) {
      return res.json({
        success: true,
        deliveryChannel: 'SMS',
        provider: smsRes.provider,
        maskedPhone: maskPhoneVN(cleanPhone),
        riderIdHint: target.id,
        message: `📱 Đã gửi tin nhắn SMS chứa mã 6 số về số ${maskPhoneVN(cleanPhone)} (qua ${smsRes.provider}, hiệu lực 10 phút). Vui lòng kiểm tra tin nhắn và nhập mã bên dưới để đặt mật khẩu mới!`
      });
    }

    if (pushSent) {
      return res.json({
        success: true,
        deliveryChannel: 'PUSH',
        maskedPhone: maskPhoneVN(cleanPhone),
        riderIdHint: target.id,
        message: `🔔 Đã gửi thông báo chứa mã 6 số về điện thoại đã bật thông báo của bạn (${maskPhoneVN(cleanPhone)}, hiệu lực 10 phút). Hãy mở thanh thông báo xem mã 6 số và nhập bên dưới! (Để gửi tin nhắn SMS SIM mọi điện thoại, Admin chỉ cần gắn biến TEXTBEE / ESMS trên Render).`
      });
    }

    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const fpId = `OTP_${Date.now().toString(36).toUpperCase()}`;
    try {
      await withWriteLock('YEU_CAU_QUEN_MK', async () => {
        await damBaoTabQuenMatKhau();
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'${FORGOT_PASS_TAB_NAME}'!A:J`,
          valueInputOption: 'RAW',
          requestBody: {
            values: [[fpId, tsVN, target.id, target.name, cleanPhone, '✅ Khớp SĐT hồ sơ (SMS OTP)', 'Chờ gửi SMS mã 6 số (mã OTP đã tạo hiệu lực 10p)', 'Chờ xử lý', '', '']]
          }
        });
        lastForgotPassCountTime = 0;
      });
    } catch (e) {}

    guiThongBaoPushHaiChieu('SUPER_ADMIN', '', {
      title: `📱 Rider ${target.name} (${target.id}) xin SMS OTP 6 số!`,
      body: `SĐT khớp hồ sơ: ${cleanPhone} • Mã 6 số vừa tạo (10p): ${code6} — nhắn SMS/Zalo cho Rider hoặc bật cổng SMS tự động trên Render!`,
      url: '/quan-ly-tai-khoan?tab=forgot',
      tag: `kv2-sms-otp-${target.id}`
    });

    return res.json({
      success: true,
      deliveryChannel: 'ADMIN_FORWARD',
      smsGatewayConfigured: false,
      maskedPhone: maskPhoneVN(cleanPhone),
      riderIdHint: target.id,
      message: `⚠️ Máy chủ chưa gắn cổng SMS nhà mạng (TextBee/eSMS trên Render). Hệ thống đã tạo mã 6 số duy nhất (hiệu lực 10 phút) cho SĐT ${maskPhoneVN(cleanPhone)} và gửi ngay tới Admin KV2 để nhắn SMS/Zalo cho bạn — nhận được mã hãy nhập vào ô bên dưới để đổi mật khẩu!`
    });
  } catch (err) {
    console.error('Lỗi gửi SMS OTP:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi xử lý gửi mã 6 số: ' + err.message });
  }
});

// Bước 2 Quên MK qua SĐT: Xác minh mã 6 số & đổi mật khẩu mới (giữ nguyên số 0 đầu!)
app.post('/api/auth/sms-otp-verify', smsOtpRequestLimiter, async (req, res) => {
  try {
    const cleanPhone = chuanHoaSdtVN(req.body?.phone || '');
    const cleanOtp = String(req.body?.otpCode || '').replace(/\D/g, '').trim();
    const cleanNewPass = String(req.body?.newPassword || '').trim();

    if (!cleanPhone || !/^0\d{8,10}$/.test(cleanPhone)) {
      return res.status(400).json({ success: false, message: 'Thiếu Số điện thoại hợp lệ!' });
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đủ 6 chữ số của mã xác nhận!' });
    }
    if (cleanNewPass.length < 4 || cleanNewPass.length > 50) {
      return res.status(400).json({ success: false, message: 'Mật khẩu mới cần từ 4 đến 50 ký tự!' });
    }

    const session = smsOtpResetSessions.get(cleanPhone);
    if (!session) {
      return res.status(400).json({ success: false, message: 'Chưa có mã xác nhận hoặc mã đã hết hạn — vui lòng bấm "Gửi mã 6 số" lại!' });
    }
    if (Date.now() > session.expiresAt) {
      smsOtpResetSessions.delete(cleanPhone);
      return res.status(400).json({ success: false, message: 'Mã 6 số đã hết hạn (quá 10 phút). Vui lòng yêu cầu gửi mã mới!' });
    }
    if (session.attempts >= 5) {
      smsOtpResetSessions.delete(cleanPhone);
      return res.status(429).json({ success: false, message: 'Bạn nhập sai mã quá 5 lần — mã cũ đã bị hủy để bảo mật. Vui lòng gửi lại mã mới!' });
    }

    const inputHashBuf = Buffer.from(hashOtpCode(cleanPhone, cleanOtp), 'hex');
    const savedHashBuf = Buffer.from(session.codeHash, 'hex');
    if (inputHashBuf.length !== savedHashBuf.length || !crypto.timingSafeEqual(inputHashBuf, savedHashBuf)) {
      session.attempts += 1;
      const left = Math.max(0, 5 - session.attempts);
      return res.status(401).json({ success: false, message: `Mã xác nhận 6 số không đúng! Còn ${left} lần thử.` });
    }

    smsOtpResetSessions.delete(cleanPhone);

    if (session.isDemo || isDemoRiderId(session.riderId)) {
      recordDemoSandboxEvent({
        category: 'MAT_KHAU',
        title: 'Đổi mật khẩu qua SMS OTP 6 số thành công (Sandbox)',
        summary: 'Acc Demo 999999 xác minh mã 6 số thành công (mật khẩu gốc test1234 vẫn giữ nguyên trong Sandbox)',
        payload: { phone: cleanPhone }
      });
      return res.json({
        success: true,
        isDemo: true,
        riderId: DEMO_RIDER_ID,
        message: '🧪 [TEST DEMO] Xác minh mã 6 số & đổi mật khẩu mô phỏng thành công! (Acc Demo vẫn đăng nhập bằng mật khẩu test1234).'
      });
    }

    const hashedPass = await bcrypt.hash(cleanNewPass, 10);
    await withWriteLock('ACCOUNT_SHEET', async () => {
      const resAcc = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'ACCOUNT_RIDER'!A2:F"
      });
      const accRows = resAcc.data.values || [];
      const foundIdx = accRows.findIndex(r => String(r[0] || '').trim().toLowerCase() === session.riderId.toLowerCase());
      if (foundIdx !== -1) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'ACCOUNT_RIDER'!B${foundIdx + 2}`,
          valueInputOption: 'RAW',
          requestBody: { values: [[hashedPass]] }
        });
      } else {
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: "'ACCOUNT_RIDER'!A:D",
          valueInputOption: 'RAW',
          requestBody: { values: [[session.riderId, hashedPass, session.riderName, cleanPhone]] }
        });
      }
      cachedRiderExtraMap = null;
    });

    autoResolvePendingForgotPassForRider(session.riderId, 'Đã tự đổi MK qua SMS OTP 6 số', 'Tự xác minh SĐT').catch(() => {});

    return res.json({
      success: true,
      riderId: session.riderId,
      riderName: session.riderName,
      message: `✅ Đổi mật khẩu thành công cho Rider ${session.riderName} (ID: ${session.riderId})! Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.`
    });
  } catch (err) {
    console.error('Lỗi xác minh SMS OTP:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi xác minh mã 6 số: ' + err.message });
  }
});

// Chỉ Super Admin: Lấy danh sách yêu cầu Quên mật khẩu
app.get('/api/admin/forgot-password/list', requireSuperAdmin, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    await damBaoTabQuenMatKhau();
    const r = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${FORGOT_PASS_TAB_NAME}'!A2:J`
    });
    const rows = r.data.values || [];
    const realList = rows
      .map((row, idx) => ({
        rowIndex: idx + 2,
        id: String(row[0] || '').trim(),
        timestamp: String(row[1] || '').trim(),
        riderId: String(row[2] || '').trim(),
        riderName: String(row[3] || '').trim(),
        phone: chuanHoaSdtVN(row[4] || ''),
        phoneMatch: String(row[5] || '').trim(),
        note: String(row[6] || '').trim(),
        status: String(row[7] || 'Chờ xử lý').trim(),
        resolvedBy: String(row[8] || '').trim(),
        resolvedAt: String(row[9] || '').trim(),
        isDemo: false
      }))
      .filter(it => it.riderId || it.id)
      .reverse();

    cachedPendingForgotPassReal = realList.filter(i => i.status === 'Chờ xử lý').length;
    lastForgotPassCountTime = Date.now();

    const combined = [...(demoRiderSandbox.forgotRequests || []), ...realList];
    // Ưu tiên đẩy các yêu cầu "Chờ xử lý" lên đầu danh sách
    combined.sort((a, b) => {
      const pa = a.status === 'Chờ xử lý' ? 0 : 1;
      const pb = b.status === 'Chờ xử lý' ? 0 : 1;
      return pa - pb;
    });

    const stats = {
      total: combined.length,
      pending: combined.filter(i => i.status === 'Chờ xử lý').length,
      resolved: combined.filter(i => i.status !== 'Chờ xử lý').length
    };
    return res.json({ success: true, stats, data: combined });
  } catch (err) {
    console.error('Lỗi tải danh sách yêu cầu quên MK:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi tải danh sách yêu cầu quên MK: ' + err.message });
  }
});

// Chỉ Super Admin: Xử lý 1 chạm yêu cầu Quên MK (Reset = ID / Cấp MK mới / Đánh dấu đã xong)
app.post('/api/admin/forgot-password/resolve', requireSuperAdmin, async (req, res) => {
  try {
    const { id, rowIndex, riderId, action, newPassword } = req.body || {};
    const cleanAction = String(action || 'MARK_DONE').trim().toUpperCase();
    const adminName = req.authAccess?.name || req.authAccess?.username || 'Super Admin';
    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const origin = `${req.protocol}://${req.get('host')}`;

    // Xử lý yêu cầu của Acc Demo trong RAM (không ghi Sheet thật)
    if (String(id || '').startsWith('DEMO_') || Number(rowIndex) >= 99700 || isDemoRiderId(riderId)) {
      const hit = (demoRiderSandbox.forgotRequests || []).find(f => (id && f.id === id) || Number(f.rowIndex) === Number(rowIndex));
      if (!hit) return res.status(404).json({ success: false, message: 'Không tìm thấy yêu cầu Quên MK của Acc Demo!' });

      let issuedPass = '';
      let zaloMessage = '';
      let statusLabel = 'Đã xử lý';
      if (cleanAction === 'ISSUE_POOL_6') {
        issuedPass = rutMa6SoDemoSandbox();
        statusLabel = 'Đã cấp mã 6 số từ Kho';
        zaloMessage = `🧪 [TIN NHẮN MẪU DEMO] Chào ${DEMO_RIDER_NAME} (ID: ${DEMO_RIDER_ID}), Admin KV2 đã cấp mã 6 số duy nhất từ Kho mật khẩu: ${issuedPass}. Bạn vào ${origin} → chọn mục RIDER để đăng nhập nhé!`;
      } else if (cleanAction === 'RESET_DEFAULT') {
        issuedPass = DEMO_RIDER_ID;
        statusLabel = 'Đã cấp lại (Reset = ID)';
        zaloMessage = `🧪 [TIN NHẮN MẪU DEMO] Chào ${DEMO_RIDER_NAME} (ID: ${DEMO_RIDER_ID}), Admin KV2 đã đặt lại mật khẩu về mặc định trùng Mã ID: ${DEMO_RIDER_ID}. Bạn vào ${origin} → chọn mục RIDER để đăng nhập nhé!`;
      } else if (cleanAction === 'ISSUE_CUSTOM') {
        const cleanPass = String(newPassword || '').trim();
        if (cleanPass.length < 4) return res.status(400).json({ success: false, message: 'Mật khẩu mới cần tối thiểu 4 ký tự!' });
        issuedPass = cleanPass;
        statusLabel = 'Đã cấp MK mới';
        zaloMessage = `🧪 [TIN NHẮN MẪU DEMO] Chào ${DEMO_RIDER_NAME} (ID: ${DEMO_RIDER_ID}), Admin KV2 đã cấp lại mật khẩu mới là: ${cleanPass}. Bạn vào ${origin} → chọn mục RIDER để đăng nhập nhé!`;
      } else if (cleanAction === 'DISMISS') {
        statusLabel = 'Đã hủy';
      }
      hit.status = statusLabel;
      hit.resolvedBy = adminName;
      hit.resolvedAt = tsVN;
      recordDemoSandboxEvent({
        category: 'MAT_KHAU',
        actor: 'SUPER_ADMIN',
        title: `Super Admin xử lý yêu cầu Quên MK (${statusLabel})`,
        summary: `Admin ${adminName} đã xử lý yêu cầu ${hit.id}${issuedPass ? ` • MK test: ${issuedPass}` : ''}`
      });
      return res.json({
        success: true,
        isDemo: true,
        riderId: DEMO_RIDER_ID,
        riderName: hit.riderName,
        issuedPassword: issuedPass,
        zaloMessage,
        statusLabel,
        message: `🧪 [TEST DEMO] Đã xử lý yêu cầu Quên MK Acc Demo (${statusLabel})!`
      });
    }

    const cleanRiderId = String(riderId || '').trim();
    let issuedPassword = '';
    let zaloMessage = '';
    let riderName = cleanRiderId;
    let remainingPoolCodes = null;
    let statusLabel = cleanAction === 'DISMISS' ? 'Đã hủy' : 'Đã xử lý';

    if (cleanAction === 'ISSUE_POOL_6' || cleanAction === 'RESET_DEFAULT' || cleanAction === 'ISSUE_CUSTOM') {
      if (!cleanRiderId) return res.status(400).json({ success: false, message: 'Thiếu Mã Rider để cấp lại mật khẩu!' });
      const isPool6 = cleanAction === 'ISSUE_POOL_6';
      const isCustom = cleanAction === 'ISSUE_CUSTOM';
      let plainPass = cleanRiderId;
      let storedVal = cleanRiderId;

      if (isCustom) {
        const cleanPass = String(newPassword || '').trim();
        if (cleanPass.length < 4) return res.status(400).json({ success: false, message: 'Mật khẩu mới cần tối thiểu 4 ký tự!' });
        plainPass = cleanPass;
        storedVal = cleanPass.toLowerCase() === cleanRiderId.toLowerCase() ? cleanRiderId : await bcrypt.hash(cleanPass, 10);
      }

      await withWriteLock('ACCOUNT_SHEET', async () => {
        const [resAcc, riderPack] = await Promise.all([
          sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'ACCOUNT_RIDER'!A2:F" }),
          fetchRiderDataCached(false).catch(() => null)
        ]);
        const accRows = resAcc.data.values || [];
        const foundIdx = accRows.findIndex(r => String(r[0] || '').trim().toLowerCase() === cleanRiderId.toLowerCase());
        const rosterRd = (riderPack?.data?.riders || []).find(r => String(r.id || '').trim().toLowerCase() === cleanRiderId.toLowerCase());
        riderName = String((foundIdx !== -1 ? accRows[foundIdx][2] : '') || rosterRd?.name || cleanRiderId).normalize('NFC').trim();

        if (isPool6) {
          const drawn = await rutMotMa6SoTuKho({
            riderId: cleanRiderId,
            riderName,
            actorName: adminName,
            methodLabel: 'Admin duyệt Quên MK (Kho 6 số)'
          });
          plainPass = drawn.code;
          remainingPoolCodes = drawn.remainingAvailable;
          storedVal = await bcrypt.hash(plainPass, 10);
        }

        if (foundIdx !== -1) {
          await sheets.spreadsheets.values.update({
            spreadsheetId: SPREADSHEET_ACCOUNT_ID,
            range: `'ACCOUNT_RIDER'!B${foundIdx + 2}`,
            valueInputOption: 'RAW',
            requestBody: { values: [[storedVal]] }
          });
        } else {
          await sheets.spreadsheets.values.append({
            spreadsheetId: SPREADSHEET_ACCOUNT_ID,
            range: "'ACCOUNT_RIDER'!A:C",
            valueInputOption: 'RAW',
            requestBody: { values: [[cleanRiderId, storedVal, riderName]] }
          });
        }
        cachedRiderExtraMap = null;
        cachedRiderDataResponse = null;
        cachedRiderDetailPack = null;
      });

      const isDefaultReset = storedVal === cleanRiderId;
      issuedPassword = plainPass;
      statusLabel = isPool6 ? 'Đã cấp mã 6 số từ Kho' : (isDefaultReset ? 'Đã cấp lại (Reset = ID)' : 'Đã cấp MK mới');
      zaloMessage = isDefaultReset
        ? `Chào ${riderName} (ID: ${cleanRiderId}), Admin KV2 đã đặt lại mật khẩu App Điều Phối KV2 về mặc định trùng Mã ID: ${cleanRiderId}. Bạn vào ${origin} → chọn mục RIDER, nhập ID & MK đều là ${cleanRiderId}, sau đó hệ thống sẽ yêu cầu bạn đặt lại mật khẩu mới nhé!`
        : `Chào ${riderName} (ID: ${cleanRiderId}), Admin KV2 đã cấp lại mật khẩu mới (mã 6 số riêng duy nhất) App Điều Phối KV2 của bạn là: ${plainPass}. Bạn vào ${origin} → chọn mục RIDER để đăng nhập (giữ nguyên số 0 đầu nếu có) nhé!`;
    }

    // Cập nhật trạng thái yêu cầu trên sheet YEU_CAU_QUEN_MK
    await withWriteLock('YEU_CAU_QUEN_MK', async () => {
      await damBaoTabQuenMatKhau();
      let targetRow = parseInt(rowIndex, 10) || -1;
      if (id) {
        const r = await sheets.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'${FORGOT_PASS_TAB_NAME}'!A2:A`
        });
        const idx = (r.data.values || []).findIndex(row => String(row[0] || '').trim() === String(id).trim());
        if (idx !== -1) targetRow = idx + 2;
      }
      if (targetRow >= 2) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'${FORGOT_PASS_TAB_NAME}'!H${targetRow}:J${targetRow}`,
          valueInputOption: 'RAW',
          requestBody: { values: [[statusLabel, adminName, tsVN]] }
        });
      }
      lastForgotPassCountTime = 0;
    });

    return res.json({
      success: true,
      riderId: cleanRiderId,
      riderName,
      issuedPassword,
      remainingPoolCodes,
      zaloMessage,
      statusLabel,
      message: issuedPassword
        ? `Đã cấp mã mật khẩu [${issuedPassword}] cho ${riderName} (${cleanRiderId}) và hoàn tất yêu cầu!`
        : `Đã cập nhật yêu cầu thành "${statusLabel}"!`
    });
  } catch (err) {
    console.error('Lỗi xử lý yêu cầu quên MK:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi xử lý yêu cầu: ' + err.message });
  }
});

// ================= KHO MÃ 6 SỐ CẤP LẠI MẬT KHẨU DUY NHẤT (SHEET KHO_MA_CAP_LAI_MK — KHÔNG BAO GIỜ CẤP TRÙNG) =================
const CODE_POOL_TAB_NAME = 'KHO_MA_CAP_LAI_MK';
let codePoolSheetIdCache = null;

function laMa6SoHopLe(code) {
  if (!/^\d{6}$/.test(code)) return false;
  if (/^(\d)\1{5}$/.test(code)) return false; // Tránh 000000, 111111...
  if (['123456', '654321', '012345', '543210', '123123', '112233', '666888', '888666'].includes(code)) return false;
  return true;
}

function taoDayMa6SoKhongTrung(count, existingSet) {
  const created = [];
  const used = existingSet || new Set();
  let guard = 0;
  const maxGuard = count * 30 + 2000;
  while (created.length < count && guard < maxGuard) {
    guard++;
    const raw = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    if (!laMa6SoHopLe(raw) || used.has(raw)) continue;
    used.add(raw);
    created.push(raw);
  }
  return created;
}

function rutMa6SoDemoSandbox() {
  if (!Array.isArray(demoRiderSandbox.issuedDemoCodes)) demoRiderSandbox.issuedDemoCodes = [];
  const usedSet = new Set(demoRiderSandbox.issuedDemoCodes);
  const [code] = taoDayMa6SoKhongTrung(1, usedSet);
  demoRiderSandbox.issuedDemoCodes.unshift(code);
  if (demoRiderSandbox.issuedDemoCodes.length > 200) demoRiderSandbox.issuedDemoCodes.length = 200;
  return code;
}

async function damBaoTabKhoMa6SoUnlocked(minAvailable = 50, initialSeed = 500) {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ACCOUNT_ID,
    fields: 'sheets.properties(sheetId,title)'
  });
  const allSheets = meta.data.sheets || [];
  let targetSheet = allSheets.find(s => s.properties.title === CODE_POOL_TAB_NAME);
  let justCreated = false;

  if (!targetSheet) {
    const addRes = await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      requestBody: {
        requests: [{
          addSheet: {
            properties: {
              title: CODE_POOL_TAB_NAME,
              gridProperties: { rowCount: 1500, columnCount: 8, frozenRowCount: 1 }
            }
          }
        }]
      }
    });
    const newId = addRes.data.replies?.[0]?.addSheet?.properties?.sheetId;
    targetSheet = { properties: { sheetId: newId, title: CODE_POOL_TAB_NAME } };
    justCreated = true;
  }

  codePoolSheetIdCache = targetSheet.properties.sheetId;

  if (justCreated) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${CODE_POOL_TAB_NAME}'!A1:G1`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [['Mã 6 Số', 'Trạng Thái', 'Mã Rider', 'Họ và Tên', 'Thời Gian Cấp', 'Người Cấp', 'Hình Thức']]
      }
    });
    // Ép cột A định dạng TEXT thuần để giữ tuyệt đối số 0 ở đầu (VD: 048291) + tô đậm tiêu đề
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      requestBody: {
        requests: [
          {
            repeatCell: {
              range: { sheetId: codePoolSheetIdCache, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 7 },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
                  textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } }
                }
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)'
            }
          },
          {
            repeatCell: {
              range: { sheetId: codePoolSheetIdCache, startRowIndex: 1, endRowIndex: 1500, startColumnIndex: 0, endColumnIndex: 1 },
              cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } },
              fields: 'userEnteredFormat.numberFormat'
            }
          }
        ]
      }
    }).catch(() => {});
  }

  const r = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ACCOUNT_ID,
    range: `'${CODE_POOL_TAB_NAME}'!A2:G`
  });
  let rows = r.data.values || [];
  const existingSet = new Set();
  let availableCount = 0;
  rows.forEach(row => {
    const code = String(row[0] || '').trim();
    const st = String(row[1] || '').trim();
    if (code) existingSet.add(code);
    if (/^\d{6}$/.test(code) && st === 'Chưa cấp') availableCount++;
  });

  if (rows.length === 0 || availableCount < minAvailable) {
    const needCount = rows.length === 0 ? initialSeed : Math.max(200, minAvailable - availableCount + 150);
    const freshCodes = taoDayMa6SoKhongTrung(needCount, existingSet);
    if (freshCodes.length > 0) {
      const appendRows = freshCodes.map(c => [c, 'Chưa cấp', '', '', '', '', '']);
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'${CODE_POOL_TAB_NAME}'!A:G`,
        valueInputOption: 'RAW',
        requestBody: { values: appendRows }
      });
      rows = rows.concat(appendRows);
    }
  }
  return rows;
}

async function rutMotMa6SoTuKho({ riderId, riderName, actorName, methodLabel }) {
  return withWriteLock('KHO_MA_6_SO', async () => {
    const rows = await damBaoTabKhoMa6SoUnlocked(30, 500);
    let pickIdx = -1;
    let remainingAfter = 0;
    for (let i = 0; i < rows.length; i++) {
      const code = String(rows[i][0] || '').trim();
      const st = String(rows[i][1] || '').trim();
      if (/^\d{6}$/.test(code) && st === 'Chưa cấp') {
        if (pickIdx === -1) pickIdx = i;
        else remainingAfter++;
      }
    }
    if (pickIdx === -1) {
      throw new Error('Kho mã 6 số tạm thời hết mã khả dụng, vui lòng bấm Nạp thêm mã!');
    }

    const pickedCode = String(rows[pickIdx][0] || '').trim();
    const rowNum = pickIdx + 2;
    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${CODE_POOL_TAB_NAME}'!B${rowNum}:G${rowNum}`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [['Đã cấp', String(riderId || ''), String(riderName || ''), tsVN, String(actorName || 'Hệ thống'), String(methodLabel || 'Cấp từ Kho 6 số')]]
      }
    });

    return { code: pickedCode, rowNum, remainingAvailable: remainingAfter };
  });
}

// API CHỈ SUPER ADMIN: Xem kho mã 6 số (còn lại / đã cấp cho ai / không trùng)
app.get('/api/admin/code-pool/list', requireSuperAdmin, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const rows = await withWriteLock('KHO_MA_6_SO', async () => damBaoTabKhoMa6SoUnlocked(30, 500));
    const list = rows
      .map((r, idx) => ({
        rowNum: idx + 2,
        code: String(r[0] || '').trim(),
        status: String(r[1] || 'Chưa cấp').trim(),
        riderId: String(r[2] || '').trim(),
        riderName: String(r[3] || '').trim(),
        issuedAt: String(r[4] || '').trim(),
        issuedBy: String(r[5] || '').trim(),
        method: String(r[6] || '').trim()
      }))
      .filter(it => /^\d{6}$/.test(it.code));

    const available = list.filter(x => x.status === 'Chưa cấp');
    const used = list.filter(x => x.status !== 'Chưa cấp').reverse();

    return res.json({
      success: true,
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ACCOUNT_ID}/edit`,
      tabName: CODE_POOL_TAB_NAME,
      stats: {
        total: list.length,
        available: available.length,
        used: used.length
      },
      data: [...used.slice(0, 150), ...available.slice(0, 150)]
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tải Kho mã 6 số: ' + err.message });
  }
});

// API CHỈ SUPER ADMIN: Nạp thêm dãy mã 6 số mới hoàn toàn không trùng vào Sheet KHO_MA_CAP_LAI_MK
app.post('/api/admin/code-pool/topup', requireSuperAdmin, async (req, res) => {
  try {
    const count = Math.min(500, Math.max(50, parseInt(req.body?.count, 10) || 200));
    const out = await withWriteLock('KHO_MA_6_SO', async () => {
      const rows = await damBaoTabKhoMa6SoUnlocked(0, 500);
      const existingSet = new Set(rows.map(r => String(r[0] || '').trim()).filter(Boolean));
      const freshCodes = taoDayMa6SoKhongTrung(count, existingSet);
      if (freshCodes.length > 0) {
        const appendRows = freshCodes.map(c => [c, 'Chưa cấp', '', '', '', '', '']);
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ACCOUNT_ID,
          range: `'${CODE_POOL_TAB_NAME}'!A:G`,
          valueInputOption: 'RAW',
          requestBody: { values: appendRows }
        });
      }
      const totalAvailable = rows.filter(r => String(r[1] || '').trim() === 'Chưa cấp').length + freshCodes.length;
      return { added: freshCodes.length, totalAvailable, totalAll: rows.length + freshCodes.length };
    });
    return res.json({
      success: true,
      ...out,
      message: `✅ Đã nạp thêm ${out.added} mã 6 số mới hoàn toàn không trùng vào sheet ${CODE_POOL_TAB_NAME}! (Tổng kho sẵn dùng: ${out.totalAvailable} mã)`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi nạp thêm mã 6 số: ' + err.message });
  }
});

// ================= PHƯƠNG ÁN B: TỰ NHẬN MÃ 6 SỐ TỪ KHO KHI XÁC MINH 3 YẾU TỐ (ID + SĐT HỒ SƠ + BIỂN SỐ XE) =================
function chuanHoaBienSoXeServer(raw) {
  return String(raw || '').normalize('NFC').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

app.post('/api/auth/self-reset-password', forgotPassLimiter, async (req, res) => {
  try {
    const cleanId = String(req.body?.riderId || '').trim();
    const cleanPhone = chuanHoaSdtVN(req.body?.phone || '');
    const cleanBsx = chuanHoaBienSoXeServer(req.body?.bienSoXe || '');
    const usePoolCode = req.body?.usePoolCode !== false && !String(req.body?.newPassword || '').trim();
    const customPass = String(req.body?.newPassword || '').trim();

    if (!cleanId || cleanId.length < 3 || cleanId.length > 20) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đúng Mã ID Rider!' });
    }
    if (!cleanPhone || !/^0\d{8,10}$/.test(cleanPhone)) {
      return res.status(400).json({ success: false, message: 'Số điện thoại không hợp lệ (cần 9–11 chữ số, bắt đầu bằng số 0)!' });
    }
    if (!cleanBsx || cleanBsx.length < 5) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đúng Biển số xe đã lưu trong hồ sơ (VD: 59X3-123.45)!' });
    }
    if (!usePoolCode) {
      if (customPass.length < 4 || customPass.length > 50) {
        return res.status(400).json({ success: false, message: 'Mật khẩu mới cần từ 4 đến 50 ký tự!' });
      }
      if (customPass.toLowerCase() === cleanId.toLowerCase()) {
        return res.status(400).json({ success: false, message: 'Mật khẩu mới không được trùng Mã ID! Vui lòng đặt mật khẩu bảo mật hơn.' });
      }
    }

    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

    // Hỗ trợ test riêng trên Acc Demo 999999 (rút mã 6 số từ Sandbox, KHÔNG chạm Sheet thật!)
    if (isDemoRiderId(cleanId)) {
      const demoPhone = chuanHoaSdtVN(demoRiderSandbox.phone || '0909999999');
      const demoBsx = chuanHoaBienSoXeServer(demoRiderSandbox.bienSoXe || '59T1-999.99');
      if (cleanPhone !== demoPhone || cleanBsx !== demoBsx) {
        return res.status(401).json({
          success: false,
          message: `🧪 [ACC DEMO 999999] Thông tin xác minh 3 yếu tố chưa khớp! (Gợi ý test: SĐT ${demoPhone} • BSX ${demoRiderSandbox.bienSoXe})`
        });
      }
      const demoCode6 = usePoolCode ? rutMa6SoDemoSandbox() : customPass;
      recordDemoSandboxEvent({
        category: 'MAT_KHAU',
        title: `Tự nhận mã 6 số duy nhất [${demoCode6}] (3 yếu tố • Test)`,
        summary: `ID: ${DEMO_RIDER_ID} • Khớp SĐT ${demoPhone} + BSX ${demoRiderSandbox.bienSoXe} → Mã 6 số test: ${demoCode6} (Demo vẫn giữ test1234 để tiện test lại)`,
        payload: { method: 'SELF_3_FACTOR_POOL6', issuedPassword: demoCode6, phone: cleanPhone }
      });
      return res.json({
        success: true,
        isDemo: true,
        issuedPassword: demoCode6,
        message: `🧪 [CHẾ ĐỘ TEST DEMO] Xác minh 3 yếu tố KHỚP 100%! Hệ thống cấp mã 6 số duy nhất [${demoCode6}] (không trùng, không chạm Sheet thật; MK acc demo giữ nguyên test1234).`
      });
    }

    const out = await withWriteLock('ACCOUNT_SHEET', async () => {
      const resAcc = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: "'ACCOUNT_RIDER'!A2:F"
      });
      const accRows = resAcc.data.values || [];
      const foundIdx = accRows.findIndex(r => String(r[0] || '').trim().toLowerCase() === cleanId.toLowerCase());
      if (foundIdx === -1) {
        return {
          status: 400,
          body: {
            success: false,
            needAdminRequest: true,
            message: 'Tài khoản này chưa có đủ thông tin SĐT & Biển số xe trên hệ thống để tự nhận mã 6 số. Vui lòng chuyển sang mục "Gửi Admin cấp mã"!'
          }
        };
      }
      const row = accRows[foundIdx] || [];
      const riderName = String(row[2] || cleanId).normalize('NFC').trim();
      const savedPhone = chuanHoaSdtVN(row[3] || '');
      const savedBsx = chuanHoaBienSoXeServer(row[5] || '');

      if (!savedPhone || savedPhone.length < 9 || !savedBsx || savedBsx.length < 5) {
        return {
          status: 400,
          body: {
            success: false,
            needAdminRequest: true,
            message: 'Hồ sơ của bạn chưa lưu đủ cả Số điện thoại và Biển số xe nên chưa thể tự nhận mã 6 số. Hãy chuyển sang tab "Gửi Admin cấp mã" để Phúc Anh hỗ trợ ngay!'
          }
        };
      }

      if (cleanPhone !== savedPhone || cleanBsx !== savedBsx) {
        return {
          status: 401,
          body: {
            success: false,
            message: 'Thông tin xác minh (Mã ID, Số điện thoại hoặc Biển số xe) không khớp với hồ sơ! Vui lòng kiểm tra lại hoặc dùng mục "Gửi Admin cấp mã".'
          }
        };
      }

      let finalIssuedPass = customPass;
      let remainingPoolCodes = null;
      if (usePoolCode) {
        const drawn = await rutMotMa6SoTuKho({
          riderId: cleanId,
          riderName,
          actorName: 'Tự nhận (3 yếu tố)',
          methodLabel: 'Rider tự nhận 3 yếu tố (Kho 6 số)'
        });
        finalIssuedPass = drawn.code;
        remainingPoolCodes = drawn.remainingAvailable;
      }

      const hashedPass = await bcrypt.hash(finalIssuedPass, 10);
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ACCOUNT_ID,
        range: `'ACCOUNT_RIDER'!B${foundIdx + 2}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[hashedPass]] }
      });

      cachedRiderExtraMap = null;
      cachedRiderDataResponse = null;
      cachedRiderDetailPack = null;

      const fpAutoId = `FP3F_${Date.now().toString(36).toUpperCase()}`;
      hotStore.enqueueSheetSync({
        key: `fp3f:${cleanId}:${Date.now()}`,
        label: `Audit tự nhận mã 6 số 3 yếu tố (${cleanId})`,
        fn: async () => {
          await autoResolvePendingForgotPassForRider(cleanId, usePoolCode ? 'Tự nhận mã 6 số (3 yếu tố)' : 'Tự đặt lại (3 yếu tố)', 'Hệ thống Kho 6 số').catch(() => {});
          await withWriteLock('YEU_CAU_QUEN_MK', async () => {
            await damBaoTabQuenMatKhau();
            await sheets.spreadsheets.values.append({
              spreadsheetId: SPREADSHEET_ACCOUNT_ID,
              range: `'${FORGOT_PASS_TAB_NAME}'!A:J`,
              valueInputOption: 'RAW',
              requestBody: {
                values: [[fpAutoId, tsVN, cleanId, riderName, cleanPhone, '✅ Khớp 3 yếu tố (ID+SĐT+BSX)', usePoolCode ? 'Tự nhận mã 6 số từ Kho' : 'Rider tự đặt lại MK', usePoolCode ? 'Tự nhận mã 6 số (3 yếu tố)' : 'Tự đặt lại (3 yếu tố)', 'Hệ thống Kho 6 số', tsVN]]
              }
            });
            lastForgotPassCountTime = 0;
          });
        }
      });

      guiThongBaoPushHaiChieu('SUPER_ADMIN', '', {
        title: `🎟️ Rider ${riderName} (${cleanId}) tự nhận mã 6 số!`,
        body: `Khớp 3 yếu tố (ID + SĐT ${cleanPhone} + BSX) lúc ${tsVN}${remainingPoolCodes !== null ? ` • Kho còn ${remainingPoolCodes} mã` : ''}.`,
        url: '/quan-ly-tai-khoan?tab=pool',
        tag: `kv2-selfreset-${cleanId}`
      });

      return {
        status: 200,
        body: {
          success: true,
          issuedPassword: finalIssuedPass,
          remainingPoolCodes,
          message: usePoolCode
            ? `🎉 Xác minh 3 yếu tố thành công! Hệ thống đã cấp cho bạn mã mật khẩu 6 số riêng duy nhất (không trùng ai): ${finalIssuedPass}. Bạn dùng đúng 6 số này để đăng nhập ngay nhé!`
            : '🎉 Xác minh 3 yếu tố thành công! Mật khẩu mới của bạn đã có hiệu lực ngay lập tức — hãy quay lại đăng nhập nhé!'
        }
      };
    });

    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('Lỗi tự nhận mã 6 số 3 yếu tố:', err.message);
    return res.status(500).json({ success: false, message: 'Lỗi xử lý cấp mã mật khẩu: ' + err.message });
  }
});

// ================= Ý TƯỞNG 6: GIÁM SÁT & ĐỒNG BỘ TẦNG DỮ LIỆU NÓNG HOT-STORE (CHỈ SUPER ADMIN) =================
app.get('/api/admin/hot-store/status', requireSuperAdmin, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    success: true,
    hotStore: hotStore.getStatus(),
    offSync: offSheetSyncEngine.getStatus()
  });
});

app.post('/api/admin/hot-store/sync', requireSuperAdmin, async (req, res) => {
  try {
    await Promise.allSettled([hotStore.flushAll(), offSheetSyncEngine.flushAll()]);
    hotStore.invalidateHydration();
    await Promise.allSettled([hydrateBroadcastsFromSheet(true), hydrateSwapOffFromSheet(true)]);
    return res.json({
      success: true,
      message: '✅ Đã đẩy toàn bộ hàng đợi Hot-Store lên Google Sheets & đồng bộ lại dữ liệu mới nhất!',
      hotStore: hotStore.getStatus(),
      offSync: offSheetSyncEngine.getStatus()
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi đồng bộ Hot-Store: ' + err.message });
  }
});

// ================= Ý TƯỞNG 2: BẢNG TIN ĐIỀU PHỐI ĐẦU CA CÓ XÁC NHẬN ĐÃ ĐỌC (READ RECEIPT — HOT-STORE) =================
const BROADCAST_TAB_NAME = 'THONG_BAO_DIEU_PHOI';
const BROADCAST_READS_TAB_NAME = 'DA_DOC_THONG_BAO';
let broadcastTabsChecked = false;

async function damBaoTabBangTinDieuPhoi() {
  if (broadcastTabsChecked) return;
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ACCOUNT_ID,
    fields: 'sheets.properties.title'
  });
  const titles = (meta.data.sheets || []).map(s => s.properties.title);
  const addReqs = [];
  if (!titles.includes(BROADCAST_TAB_NAME)) addReqs.push({ addSheet: { properties: { title: BROADCAST_TAB_NAME } } });
  if (!titles.includes(BROADCAST_READS_TAB_NAME)) addReqs.push({ addSheet: { properties: { title: BROADCAST_READS_TAB_NAME } } });
  if (addReqs.length > 0) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, requestBody: { requests: addReqs } });
  }
  if (!titles.includes(BROADCAST_TAB_NAME)) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${BROADCAST_TAB_NAME}'!A1:K1`,
      valueInputOption: 'RAW',
      requestBody: { values: [['ID', 'Thời Gian', 'Tiêu Đề', 'Nội Dung', 'Mức Độ', 'Quận Áp Dụng', 'Ca Áp Dụng', 'Người Đăng', 'Trạng Thái', 'Đã Gửi Push', 'Thời Gian Đóng']] }
    });
  }
  if (!titles.includes(BROADCAST_READS_TAB_NAME)) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${BROADCAST_READS_TAB_NAME}'!A1:F1`,
      valueInputOption: 'RAW',
      requestBody: { values: [['ID Bản Tin', 'Mã Rider', 'Họ Tên', 'Quận', 'Ca', 'Thời Gian Đọc']] }
    });
  }
  broadcastTabsChecked = true;
}

async function hydrateBroadcastsFromSheet(force = false) {
  if (!force && hotStore.isHydratedFresh('broadcasts', 120000) && hotStore.isHydratedFresh('broadcastReads', 120000)) {
    return {
      broadcasts: hotStore.getCollection('broadcasts'),
      reads: hotStore.getCollection('broadcastReads')
    };
  }
  try {
    await damBaoTabBangTinDieuPhoi();
    const [resB, resR] = await Promise.all([
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: `'${BROADCAST_TAB_NAME}'!A2:K` }),
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: `'${BROADCAST_READS_TAB_NAME}'!A2:F` })
    ]);
    const sheetB = (resB.data.values || [])
      .map(r => ({
        id: String(r[0] || '').trim(),
        timestamp: String(r[1] || '').trim(),
        title: String(r[2] || '').trim(),
        content: String(r[3] || '').trim(),
        priority: String(r[4] || 'NORMAL').trim().toUpperCase(),
        targetQuan: String(r[5] || 'ALL').trim(),
        targetCa: String(r[6] || 'ALL').trim(),
        author: String(r[7] || 'Điều phối KV2').trim(),
        status: String(r[8] || 'ACTIVE').trim().toUpperCase(),
        pushed: String(r[9] || '').trim() === 'Có',
        closedAt: String(r[10] || '').trim()
      }))
      .filter(b => b.id && b.title)
      .reverse();

    const sheetR = (resR.data.values || [])
      .map(r => ({
        broadcastId: String(r[0] || '').trim(),
        riderId: String(r[1] || '').trim(),
        riderName: String(r[2] || '').trim(),
        quan: String(r[3] || '').trim(),
        ca: String(r[4] || '').trim(),
        readAt: String(r[5] || '').trim()
      }))
      .filter(x => x.broadcastId && x.riderId);

    // Gộp giữ nguyên dữ liệu đang chờ đồng bộ nền trong HotStore (tránh ghi đè mất đọc mới trong <5s)
    const curB = hotStore.getCollection('broadcasts');
    const seenB = new Set(sheetB.map(x => x.id));
    const mergedB = [...curB.filter(x => x._pendingLocal && !seenB.has(x.id)), ...sheetB];

    const curR = hotStore.getCollection('broadcastReads');
    const seenR = new Set(sheetR.map(x => `${x.broadcastId}__${x.riderId}`));
    const mergedR = [...curR.filter(x => x._pendingLocal && !seenR.has(`${x.broadcastId}__${x.riderId}`)), ...sheetR];

    hotStore.setCollection('broadcasts', mergedB, true);
    hotStore.setCollection('broadcastReads', mergedR, true);
    return { broadcasts: mergedB, reads: mergedR };
  } catch (e) {
    return { broadcasts: hotStore.getCollection('broadcasts'), reads: hotStore.getCollection('broadcastReads') };
  }
}

function riderKhớpTargetBangTin(rd, targetQuan, targetCa) {
  const tQ = String(targetQuan || 'ALL').trim().toLowerCase();
  const tC = String(targetCa || 'ALL').trim().toUpperCase();
  if (tQ && tQ !== 'all' && tQ !== 'tất cả') {
    const rdQ = `${rd.quanDeli || ''} ${rd.quanPick || ''} ${rd.quanO || ''}`.toLowerCase();
    if (!rdQ.includes(tQ)) return false;
  }
  if (tC && tC !== 'ALL' && tC !== 'TẤT CẢ') {
    const rdC = String(rd.ca || '').toUpperCase().replace(/\s+/g, '');
    const needC = tC.replace(/\s+/g, '');
    if (!rdC.includes(needC)) return false;
  }
  return true;
}

app.get('/api/broadcasts/active', requireAuth, async (req, res) => {
  try {
    const force = req.query.force === '1';
    const [{ broadcasts, reads }, riderPack] = await Promise.all([
      hydrateBroadcastsFromSheet(force),
      fetchRiderDataCached(false).catch(() => null)
    ]);
    const allRiders = riderPack?.data?.riders || [];
    const role = String(req.authAccess.role || '').toUpperCase();

    if (role === 'RIDER') {
      const ownId = String(req.authAccess.id || '').trim();
      const isDemo = isDemoRiderId(ownId);
      const myRd = isDemo
        ? { id: DEMO_RIDER_ID, name: DEMO_RIDER_NAME, quanDeli: 'Quận 2', ca: 'COT 1' }
        : (allRiders.find(r => String(r.id).trim() === ownId) || { id: ownId, quanDeli: '', ca: '' });

      const activeList = broadcasts
        .filter(b => b.status === 'ACTIVE' && (isDemo || riderKhớpTargetBangTin(myRd, b.targetQuan, b.targetCa)))
        .slice(0, 6)
        .map(b => {
          if (isDemo) {
            const readAt = demoRiderSandbox.broadcastReads[b.id] || '';
            return { ...b, hasRead: Boolean(readAt), readAt };
          }
          const hit = reads.find(x => x.broadcastId === b.id && String(x.riderId).trim() === ownId);
          return { ...b, hasRead: Boolean(hit), readAt: hit ? hit.readAt : '' };
        });

      return sendJsonWithEtag(req, res, {
        success: true,
        unreadCount: activeList.filter(b => !b.hasRead).length,
        data: activeList
      });
    }

    // Dành cho FTE / Super Admin: tính chính xác Đã đọc / Chưa đọc theo đối tượng áp dụng
    const enriched = broadcasts.slice(0, 25).map(b => {
      const targetRiders = allRiders.filter(r => riderKhớpTargetBangTin(r, b.targetQuan, b.targetCa));
      const readMap = new Map();
      reads.filter(x => x.broadcastId === b.id).forEach(x => readMap.set(String(x.riderId).trim(), x));

      const readList = [];
      const unreadList = [];
      targetRiders.forEach(r => {
        const rid = String(r.id).trim();
        const rec = readMap.get(rid);
        if (rec) {
          readList.push({ id: rid, name: r.name, ca: r.ca, quan: r.quanDeli || r.quanPick || '', readAt: rec.readAt });
        } else {
          unreadList.push({ id: rid, name: r.name, ca: r.ca, quan: r.quanDeli || r.quanPick || '' });
        }
      });
      const targetCount = targetRiders.length;
      const readCount = readList.length;
      const pct = targetCount > 0 ? Math.round((readCount / targetCount) * 100) : 0;
      return {
        ...b,
        targetCount,
        readCount,
        unreadCount: unreadList.length,
        readPct: pct,
        readList: readList.slice(0, 350),
        unreadList: unreadList.slice(0, 350)
      };
    });

    return sendJsonWithEtag(req, res, {
      success: true,
      activeCount: enriched.filter(x => x.status === 'ACTIVE').length,
      data: enriched
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tải bảng tin điều phối: ' + err.message });
  }
});

app.post('/api/broadcasts/create', requireStaff, async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim().slice(0, 140);
    const content = String(req.body?.content || '').trim().slice(0, 1500);
    const priority = String(req.body?.priority || 'NORMAL').trim().toUpperCase() === 'URGENT' ? 'URGENT' : 'NORMAL';
    const targetQuan = String(req.body?.targetQuan || 'ALL').trim() || 'ALL';
    const targetCa = String(req.body?.targetCa || 'ALL').trim() || 'ALL';
    const sendPush = req.body?.sendPush !== false;
    if (title.length < 3 || content.length < 5) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đầy đủ Tiêu đề (≥3 ký tự) và Nội dung bản tin (≥5 ký tự)!' });
    }

    const author = layTenFteTuSession(req, '');
    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const id = `TB_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    await hydrateBroadcastsFromSheet(false);
    const newItem = {
      id,
      timestamp: tsVN,
      title,
      content,
      priority,
      targetQuan,
      targetCa,
      author,
      status: 'ACTIVE',
      pushed: sendPush,
      closedAt: '',
      _pendingLocal: true
    };
    const list = hotStore.getCollection('broadcasts');
    list.unshift(newItem);
    hotStore.setCollection('broadcasts', list, false);

    // Đẩy nền sang Google Sheets qua HotStore (trả kết quả về trình duyệt trong <10ms!)
    hotStore.enqueueSheetSync({
      key: `bc-create:${id}`,
      label: `Lưu bản tin ${id}`,
      fn: async () => {
        await withWriteLock('THONG_BAO_DIEU_PHOI', async () => {
          await damBaoTabBangTinDieuPhoi();
          await sheets.spreadsheets.values.append({
            spreadsheetId: SPREADSHEET_ACCOUNT_ID,
            range: `'${BROADCAST_TAB_NAME}'!A:K`,
            valueInputOption: 'RAW',
            requestBody: {
              values: [[id, tsVN, title, content, priority, targetQuan, targetCa, author, 'ACTIVE', sendPush ? 'Có' : 'Không', '']]
            }
          });
        });
        newItem._pendingLocal = false;
      }
    });

    // Bắn Push hàng loạt không chặn response tới các Rider thuộc phạm vi
    if (sendPush) {
      fetchRiderDataCached(false).then(pack => {
        const riders = (pack?.data?.riders || []).filter(r => riderKhớpTargetBangTin(r, targetQuan, targetCa));
        const pushItems = riders.map(r => ({
          riderId: String(r.id).trim(),
          payload: {
            title: `${priority === 'URGENT' ? '🚨 KHẨN KV2: ' : '📢 Điều phối KV2: '}${title}`,
            body: content.slice(0, 120),
            url: '/',
            tag: `kv2-bc-${id}`
          }
        }));
        if (pushItems.length > 0) guiThongBaoPushHangLoatRiders(pushItems);
      }).catch(() => {});
    }

    return res.json({
      success: true,
      data: newItem,
      message: `📢 Đã ghim bản tin "${title}" lên đầu trang Rider${sendPush ? ' & đang gửi thông báo đẩy tới điện thoại' : ''}!`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tạo bản tin điều phối: ' + err.message });
  }
});

app.post('/api/broadcasts/ack', requireAuth, async (req, res) => {
  try {
    const broadcastId = String(req.body?.broadcastId || '').trim();
    if (!broadcastId) return res.status(400).json({ success: false, message: 'Thiếu mã bản tin!' });

    const rid = String(req.authAccess.id || req.authAccess.username || '').trim();
    const rName = String(req.authAccess.name || rid).normalize('NFC').trim();
    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

    if (isDemoRiderId(rid)) {
      demoRiderSandbox.broadcastReads[broadcastId] = tsVN;
      recordDemoSandboxEvent({
        category: 'BANG_TIN',
        title: `Xác nhận Đã đọc Bảng tin (${broadcastId})`,
        summary: `Acc Demo 999999 bấm "Tôi đã nắm thông tin" lúc ${tsVN}`,
        payload: { broadcastId, readAt: tsVN }
      });
      return res.json({ success: true, isDemo: true, readAt: tsVN, message: '🧪 [TEST DEMO] Đã ghi nhận xác nhận đã đọc trong Sandbox!' });
    }

    await hydrateBroadcastsFromSheet(false);
    const reads = hotStore.getCollection('broadcastReads');
    const existed = reads.find(x => x.broadcastId === broadcastId && String(x.riderId).trim() === rid);
    if (existed) {
      return res.json({ success: true, alreadyRead: true, readAt: existed.readAt, message: 'Bạn đã xác nhận đọc bản tin này rồi!' });
    }

    const riderPack = await fetchRiderDataCached(false).catch(() => null);
    const rdMeta = (riderPack?.data?.riders || []).find(r => String(r.id).trim() === rid);
    const quan = rdMeta ? (rdMeta.quanDeli || rdMeta.quanPick || '') : '';
    const ca = rdMeta ? (rdMeta.ca || '') : '';

    const rec = { broadcastId, riderId: rid, riderName: rName, quan, ca, readAt: tsVN, _pendingLocal: true };
    reads.push(rec);
    hotStore.setCollection('broadcastReads', reads, false);

    hotStore.enqueueSheetSync({
      key: `bc-ack:${broadcastId}:${rid}`,
      label: `Xác nhận đọc ${broadcastId} (${rid})`,
      fn: async () => {
        await withWriteLock('DA_DOC_THONG_BAO', async () => {
          await damBaoTabBangTinDieuPhoi();
          await sheets.spreadsheets.values.append({
            spreadsheetId: SPREADSHEET_ACCOUNT_ID,
            range: `'${BROADCAST_READS_TAB_NAME}'!A:F`,
            valueInputOption: 'RAW',
            requestBody: { values: [[broadcastId, rid, rName, quan, ca, tsVN]] }
          });
        });
        rec._pendingLocal = false;
      }
    });

    return res.json({ success: true, readAt: tsVN, message: '✅ Đã ghi nhận bạn đã nắm thông tin bản tin này!' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi ghi nhận đã đọc: ' + err.message });
  }
});

app.post('/api/broadcasts/toggle', requireStaff, async (req, res) => {
  try {
    const id = String(req.body?.id || '').trim();
    const nextStatus = String(req.body?.status || 'CLOSED').trim().toUpperCase() === 'ACTIVE' ? 'ACTIVE' : 'CLOSED';
    if (!id) return res.status(400).json({ success: false, message: 'Thiếu mã bản tin!' });

    await hydrateBroadcastsFromSheet(false);
    const list = hotStore.getCollection('broadcasts');
    const hit = list.find(b => b.id === id);
    if (!hit) return res.status(404).json({ success: false, message: 'Không tìm thấy bản tin!' });

    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    hit.status = nextStatus;
    hit.closedAt = nextStatus === 'CLOSED' ? tsVN : '';
    hotStore.setCollection('broadcasts', list, false);

    hotStore.enqueueSheetSync({
      key: `bc-toggle:${id}`,
      label: `Đổi trạng thái bản tin ${id}`,
      fn: async () => {
        await withWriteLock('THONG_BAO_DIEU_PHOI', async () => {
          await damBaoTabBangTinDieuPhoi();
          const r = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: `'${BROADCAST_TAB_NAME}'!A2:A` });
          const idx = (r.data.values || []).findIndex(row => String(row[0] || '').trim() === id);
          if (idx !== -1) {
            await sheets.spreadsheets.values.update({
              spreadsheetId: SPREADSHEET_ACCOUNT_ID,
              range: `'${BROADCAST_TAB_NAME}'!I${idx + 2}:K${idx + 2}`,
              valueInputOption: 'RAW',
              requestBody: { values: [[nextStatus, hit.pushed ? 'Có' : 'Không', hit.closedAt]] }
            });
          }
        });
      }
    });

    return res.json({ success: true, message: nextStatus === 'CLOSED' ? 'Đã gỡ ghim bản tin!' : 'Đã mở ghim lại bản tin!' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi cập nhật bản tin: ' + err.message });
  }
});

// ================= Ý TƯỞNG 3: ĐỔI NGÀY OFF 2 BÊN GIỮA 2 RIDER CÙNG PHƯỜNG (XÁC NHẬN 2 BÊN -> ADMIN DUYỆT 1 CHẠM) =================
const SWAP_OFF_TAB_NAME = 'DOI_LICH_OFF_2BEN';
let swapOffTabChecked = false;

async function damBaoTabDoiOffHaiBen() {
  if (swapOffTabChecked) return;
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ACCOUNT_ID,
    fields: 'sheets.properties.title'
  });
  const titles = (meta.data.sheets || []).map(s => s.properties.title);
  if (!titles.includes(SWAP_OFF_TAB_NAME)) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: SWAP_OFF_TAB_NAME } } }] }
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ACCOUNT_ID,
      range: `'${SWAP_OFF_TAB_NAME}'!A1:O1`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [['ID', 'Thời Gian', 'Nhóm Phường', 'ID Rider A', 'Tên Rider A', 'Ngày A Nhường (Đi làm)', 'ID Rider B', 'Tên Rider B', 'Ngày B Nhường (A nghỉ)', 'Lý Do', 'Trạng Thái', 'Thời Gian B Xác Nhận', 'Người Duyệt Admin', 'Thời Gian Admin Duyệt', 'Ghi Chú Admin']]
      }
    });
  }
  swapOffTabChecked = true;
}

async function hydrateSwapOffFromSheet(force = false) {
  if (!force && hotStore.isHydratedFresh('swapRequests', 90000)) {
    return hotStore.getCollection('swapRequests');
  }
  try {
    await damBaoTabDoiOffHaiBen();
    const r = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: `'${SWAP_OFF_TAB_NAME}'!A2:O` });
    const sheetList = (r.data.values || [])
      .map(row => ({
        id: String(row[0] || '').trim(),
        timestamp: String(row[1] || '').trim(),
        nhomOff: String(row[2] || '').trim(),
        riderAId: String(row[3] || '').trim(),
        riderAName: String(row[4] || '').trim(),
        dateA: String(row[5] || '').trim(),
        riderBId: String(row[6] || '').trim(),
        riderBName: String(row[7] || '').trim(),
        dateB: String(row[8] || '').trim(),
        reason: String(row[9] || '').trim(),
        status: String(row[10] || 'Chờ đồng đội xác nhận').trim(),
        peerActedAt: String(row[11] || '').trim(),
        adminBy: String(row[12] || '').trim(),
        adminActedAt: String(row[13] || '').trim(),
        adminNote: String(row[14] || '').trim()
      }))
      .filter(x => x.id && x.riderAId && x.riderBId)
      .reverse();

    const cur = hotStore.getCollection('swapRequests');
    const seen = new Set(sheetList.map(x => x.id));
    const merged = [...cur.filter(x => x._pendingLocal && !seen.has(x.id)), ...sheetList];
    hotStore.setCollection('swapRequests', merged, true);
    return merged;
  } catch (e) {
    return hotStore.getCollection('swapRequests');
  }
}

function layCacNgayOffSapToiCuaRider(rd, dateHeaders) {
  const out = [];
  const sched = rd?.dailySchedule || {};
  const todayVN = getTodayVNDateObj();
  (dateHeaders || []).forEach(dStr => {
    const val = String(sched[dStr] || '').trim();
    if (!val.toLowerCase().includes('off')) return;
    const ddmm = chuanHoaNgayDDMM(dStr);
    if (!ddmm) return;
    const dtObj = ddmmToDateWithRef(ddmm, todayVN);
    if (!dtObj || dtObj.getTime() < todayVN.getTime()) return;
    out.push({ dateStr: ddmm, label: val });
  });
  return out.slice(0, 14);
}

app.get('/api/swap-off/list', requireAuth, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const force = req.query.force === '1';
    const [realSwaps, riderPack] = await Promise.all([
      hydrateSwapOffFromSheet(force),
      fetchRiderDataCached(false).catch(() => null)
    ]);
    const allRiders = riderPack?.data?.riders || [];
    const dateHeaders = riderPack?.data?.dateHeaders || [];
    const role = String(req.authAccess.role || '').toUpperCase();

    if (role === 'RIDER') {
      const ownId = String(req.authAccess.id || '').trim();
      const isDemo = isDemoRiderId(ownId);

      if (isDemo) {
        const demoRd = buildDemoRiderObject(dateHeaders, allRiders);
        const teammates = allRiders
          .filter(r => chuanHoaTenNhomServer(r) === demoRd.nhomOff && String(r.id).trim() !== ownId)
          .slice(0, 12)
          .map(r => ({
            id: String(r.id).trim(),
            name: r.name,
            ca: r.ca,
            offDates: layCacNgayOffSapToiCuaRider(r, dateHeaders)
          }));
        const myOffDates = layCacNgayOffSapToiCuaRider(demoRd, dateHeaders);
        return res.json({
          success: true,
          isDemo: true,
          nhomOff: demoRd.nhomOff,
          myOffDates,
          teammates,
          swaps: [...(demoRiderSandbox.swapRequests || [])]
        });
      }

      const myRd = allRiders.find(r => String(r.id).trim() === ownId);
      const myNhom = myRd ? chuanHoaTenNhomServer(myRd) : '';
      const teammates = myNhom
        ? allRiders
            .filter(r => String(r.id).trim() !== ownId && chuanHoaTenNhomServer(r) === myNhom)
            .map(r => ({
              id: String(r.id).trim(),
              name: r.name,
              ca: r.ca,
              offDates: layCacNgayOffSapToiCuaRider(r, dateHeaders)
            }))
        : [];
      const myOffDates = myRd ? layCacNgayOffSapToiCuaRider(myRd, dateHeaders) : [];
      const mySwaps = realSwaps.filter(s => String(s.riderAId) === ownId || String(s.riderBId) === ownId);

      return res.json({
        success: true,
        nhomOff: myNhom,
        myOffDates,
        teammates,
        swaps: mySwaps
      });
    }

    // Dành cho Staff / Admin: gộp Demo (nếu Super Admin) + Real, đẩy "Chờ Admin duyệt" lên đầu
    const isSuper = role === 'SUPER_ADMIN';
    const combined = isSuper ? [...(demoRiderSandbox.swapRequests || []), ...realSwaps] : [...realSwaps];
    combined.sort((a, b) => {
      const pa = a.status === 'Chờ Admin duyệt' ? 0 : (a.status === 'Chờ đồng đội xác nhận' ? 1 : 2);
      const pb = b.status === 'Chờ Admin duyệt' ? 0 : (b.status === 'Chờ đồng đội xác nhận' ? 1 : 2);
      return pa - pb;
    });
    return res.json({
      success: true,
      pendingAdminCount: combined.filter(s => s.status === 'Chờ Admin duyệt').length,
      data: combined
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tải danh sách đổi lịch OFF 2 bên: ' + err.message });
  }
});

app.post('/api/swap-off/create', requireAuth, async (req, res) => {
  try {
    const ownId = String(req.authAccess.id || '').trim();
    const riderBId = String(req.body?.riderBId || '').trim();
    const dateA = chuanHoaNgayDDMM(req.body?.dateA || '');
    const dateB = chuanHoaNgayDDMM(req.body?.dateB || '');
    const reason = String(req.body?.reason || '').trim().slice(0, 300);

    if (!riderBId || riderBId === ownId) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn 1 đồng đội cùng phường để đổi ngày OFF!' });
    }
    if (!dateA || !dateB) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn đầy đủ ngày OFF bạn nhường (DD/MM) và ngày OFF muốn đổi từ đồng đội (DD/MM)!' });
    }
    if (dateA === dateB) {
      return res.status(400).json({ success: false, message: 'Hai ngày đổi không được trùng nhau!' });
    }

    const riderPack = await fetchRiderDataCached(false);
    const allRiders = riderPack?.data?.riders || [];
    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const id = `SW_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    // Nhánh Acc Demo 999999 (Sandbox tự khép kín)
    if (isDemoRiderId(ownId)) {
      const peerRd = allRiders.find(r => String(r.id).trim() === riderBId);
      const demoSwap = {
        id: `DEMO_${id}`,
        timestamp: tsVN,
        nhomOff: 'Quận 2 - P.An Phú (COT 1)',
        riderAId: DEMO_RIDER_ID,
        riderAName: `🧪 ${DEMO_RIDER_NAME}`,
        dateA,
        riderBId,
        riderBName: peerRd ? peerRd.name : `Đồng đội ${riderBId}`,
        dateB,
        reason: reason || 'Test đổi lịch OFF 2 bên',
        status: 'Chờ đồng đội xác nhận',
        peerActedAt: '',
        adminBy: '',
        adminActedAt: '',
        adminNote: '',
        isDemo: true
      };
      demoRiderSandbox.swapRequests.unshift(demoSwap);
      recordDemoSandboxEvent({
        category: 'DOI_NGAY',
        title: `Đề nghị Đổi OFF 2 bên (${dateA} ⇄ ${dateB})`,
        summary: `Acc Demo 999999 đề nghị đổi với ${demoSwap.riderBName} (${riderBId}) • Lý do: ${demoSwap.reason}`,
        payload: demoSwap
      });
      return res.json({
        success: true,
        isDemo: true,
        data: demoSwap,
        message: '🧪 [TEST DEMO] Đã tạo đề nghị đổi OFF 2 bên trong Sandbox! Bạn có thể bấm nút "Giả lập đồng đội đồng ý" ngay trên thẻ để test duyệt 1 chạm phía Admin!'
      });
    }

    const rdA = allRiders.find(r => String(r.id).trim() === ownId);
    const rdB = allRiders.find(r => String(r.id).trim() === riderBId);
    if (!rdA || !rdB) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông tin Rider trong danh sách KV2!' });
    }
    const nhomA = chuanHoaTenNhomServer(rdA);
    const nhomB = chuanHoaTenNhomServer(rdB);
    if (!nhomA || nhomA !== nhomB) {
      return res.status(400).json({ success: false, message: 'Chỉ được đổi ngày OFF với đồng đội CÙNG NHÓM PHƯỜNG & CA để đảm bảo quân số tuyến!' });
    }

    await hydrateSwapOffFromSheet(false);
    const existingList = hotStore.getCollection('swapRequests') || [];
    const dupActive = existingList.find(s => {
      if (!s || (s.status !== 'Chờ đồng đội xác nhận' && s.status !== 'Chờ Admin duyệt')) return false;
      const sameDir = String(s.riderAId) === ownId && String(s.riderBId) === riderBId && s.dateA === dateA && s.dateB === dateB;
      const revDir = String(s.riderAId) === riderBId && String(s.riderBId) === ownId && s.dateA === dateB && s.dateB === dateA;
      return sameDir || revDir;
    });
    if (dupActive) {
      return res.status(409).json({
        success: false,
        message: `Đã có đề nghị đổi ngày OFF (${dupActive.dateA} ⇄ ${dupActive.dateB}) giữa bạn và ${rdB.name} đang ở trạng thái "${dupActive.status}"!`
      });
    }
    const newSwap = {
      id,
      timestamp: tsVN,
      nhomOff: nhomA,
      riderAId: ownId,
      riderAName: rdA.name,
      dateA,
      riderBId,
      riderBName: rdB.name,
      dateB,
      reason: reason || 'Thỏa thuận đổi ngày OFF giữa 2 anh em cùng phường',
      status: 'Chờ đồng đội xác nhận',
      peerActedAt: '',
      adminBy: '',
      adminActedAt: '',
      adminNote: '',
      _pendingLocal: true
    };
    const list = hotStore.getCollection('swapRequests');
    list.unshift(newSwap);
    hotStore.setCollection('swapRequests', list, false);

    hotStore.enqueueSheetSync({
      key: `swap-create:${id}`,
      label: `Tạo đề nghị đổi OFF 2 bên ${id}`,
      fn: async () => {
        await withWriteLock('DOI_LICH_OFF_2BEN', async () => {
          await damBaoTabDoiOffHaiBen();
          await sheets.spreadsheets.values.append({
            spreadsheetId: SPREADSHEET_ACCOUNT_ID,
            range: `'${SWAP_OFF_TAB_NAME}'!A:O`,
            valueInputOption: 'RAW',
            requestBody: {
              values: [[id, tsVN, nhomA, ownId, rdA.name, dateA, riderBId, rdB.name, dateB, newSwap.reason, newSwap.status, '', '', '', '']]
            }
          });
        });
        newSwap._pendingLocal = false;
      }
    });

    guiThongBaoPushHaiChieu('RIDER', riderBId, {
      title: `🔁 ${rdA.name} muốn đổi ngày OFF với bạn!`,
      body: `Đổi ${dateA} ⇄ ${dateB}. Vào Hồ Sơ Rider để bấm Đồng ý hoặc Từ chối nhé!`,
      url: '/',
      tag: `kv2-swap-${id}`
    });

    return res.json({
      success: true,
      data: newSwap,
      message: `🔁 Đã gửi đề nghị đổi ngày OFF (${dateA} ⇄ ${dateB}) tới ${rdB.name}! Khi đồng đội bấm Đồng ý, đơn sẽ tự chuyển lên Điều phối duyệt 1 chạm.`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tạo đề nghị đổi OFF 2 bên: ' + err.message });
  }
});

app.post('/api/swap-off/respond', requireAuth, async (req, res) => {
  try {
    const id = String(req.body?.id || '').trim();
    const decision = String(req.body?.decision || '').trim().toUpperCase();
    if (!id || !['ACCEPT', 'DECLINE'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'Tham số xác nhận đổi OFF không hợp lệ!' });
    }
    const ownId = String(req.authAccess.id || '').trim();
    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

    if (id.startsWith('DEMO_')) {
      const hit = (demoRiderSandbox.swapRequests || []).find(s => s.id === id);
      if (!hit) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn đổi Demo!' });
      hit.status = decision === 'ACCEPT' ? 'Chờ Admin duyệt' : 'Đồng đội từ chối';
      hit.peerActedAt = tsVN;
      recordDemoSandboxEvent({
        category: 'DOI_NGAY',
        title: `Đồng đội ${decision === 'ACCEPT' ? 'ĐỒNG Ý' : 'TỪ CHỐI'} đổi OFF 2 bên (Test)`,
        summary: `Đơn ${id} (${hit.dateA} ⇄ ${hit.dateB}) → Trạng thái: ${hit.status}`
      });
      return res.json({ success: true, isDemo: true, data: hit, message: `🧪 [TEST DEMO] Đã chuyển trạng thái sang "${hit.status}"!` });
    }

    await hydrateSwapOffFromSheet(false);
    const list = hotStore.getCollection('swapRequests');
    const hit = list.find(s => s.id === id);
    if (!hit) return res.status(404).json({ success: false, message: 'Không tìm thấy đề nghị đổi ngày OFF!' });
    if (String(hit.riderBId).trim() !== ownId) {
      return res.status(403).json({ success: false, message: 'Chỉ đồng đội được mời đổi lịch mới có quyền xác nhận!' });
    }
    if (hit.status !== 'Chờ đồng đội xác nhận') {
      return res.status(400).json({ success: false, message: `Đề nghị này đã chuyển trạng thái "${hit.status}"!` });
    }

    hit.status = decision === 'ACCEPT' ? 'Chờ Admin duyệt' : 'Đồng đội từ chối';
    hit.peerActedAt = tsVN;
    hotStore.setCollection('swapRequests', list, false);

    hotStore.enqueueSheetSync({
      key: `swap-update:${id}`,
      label: `Cập nhật đồng đội phản hồi đổi OFF ${id}`,
      fn: async () => {
        await withWriteLock('DOI_LICH_OFF_2BEN', async () => {
          await damBaoTabDoiOffHaiBen();
          const r = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: `'${SWAP_OFF_TAB_NAME}'!A2:A` });
          const idx = (r.data.values || []).findIndex(row => String(row[0] || '').trim() === id);
          if (idx !== -1) {
            await sheets.spreadsheets.values.update({
              spreadsheetId: SPREADSHEET_ACCOUNT_ID,
              range: `'${SWAP_OFF_TAB_NAME}'!K${idx + 2}:L${idx + 2}`,
              valueInputOption: 'RAW',
              requestBody: { values: [[hit.status, tsVN]] }
            });
          }
        });
      }
    });

    if (decision === 'ACCEPT') {
      guiThongBaoPushHaiChieu('RIDER', hit.riderAId, {
        title: `✅ ${hit.riderBName} đã ĐỒNG Ý đổi OFF (${hit.dateA} ⇄ ${hit.dateB})!`,
        body: 'Đơn đổi lịch 2 bên đã tự động gửi lên Điều phối KV2 chờ duyệt 1 chạm.',
        url: '/',
        tag: `kv2-swap-ok-${id}`
      });
      guiThongBaoPushHaiChieu('ADMINS', '', {
        title: `🔁 Đổi OFF 2 bên chờ duyệt: ${hit.riderAName} ⇄ ${hit.riderBName}`,
        body: `${hit.nhomOff} • ${hit.dateA} ⇄ ${hit.dateB} (Cả 2 Rider đã xác nhận!)`,
        url: '/',
        tag: `kv2-swap-adm-${id}`
      });
    } else {
      guiThongBaoPushHaiChieu('RIDER', hit.riderAId, {
        title: `❌ ${hit.riderBName} chưa thể đổi OFF (${hit.dateA} ⇄ ${hit.dateB})`,
        body: 'Bạn có thể chọn đồng đội khác trong nhóm phường để thỏa thuận lại nhé.',
        url: '/',
        tag: `kv2-swap-no-${id}`
      });
    }

    return res.json({
      success: true,
      data: hit,
      message: decision === 'ACCEPT'
        ? '✅ Bạn đã đồng ý đổi ngày OFF! Đơn đã được gửi lên Điều phối KV2 để duyệt và điền Sheet cho cả 2 bạn.'
        : 'Đã từ chối đề nghị đổi ngày OFF này.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi phản hồi đổi OFF: ' + err.message });
  }
});

app.post('/api/swap-off/admin-approve', requireStaff, async (req, res) => {
  try {
    const id = String(req.body?.id || '').trim();
    const decision = String(req.body?.decision || '').trim().toUpperCase();
    const note = String(req.body?.note || '').trim().slice(0, 250);
    if (!id || !['APPROVE', 'REJECT'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'Tham số duyệt đổi OFF 2 bên không hợp lệ!' });
    }
    const adminName = layTenFteTuSession(req, '');
    const tsVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

    if (id.startsWith('DEMO_')) {
      const hit = (demoRiderSandbox.swapRequests || []).find(s => s.id === id);
      if (!hit) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn đổi Demo!' });
      hit.status = decision === 'APPROVE' ? 'Đã duyệt' : 'Admin từ chối';
      hit.adminBy = adminName;
      hit.adminActedAt = tsVN;
      hit.adminNote = note;
      recordDemoSandboxEvent({
        category: 'DOI_NGAY',
        actor: 'SUPER_ADMIN',
        title: `Admin ${decision === 'APPROVE' ? 'DUYỆT' : 'TỪ CHỐI'} Đổi OFF 2 bên Demo`,
        summary: `${adminName} xử lý ${id} (${hit.dateA} ⇄ ${hit.dateB}) — KHÔNG ghi Sheet thật`
      });
      return res.json({ success: true, isDemo: true, data: hit, message: `🧪 [TEST DEMO] Đã ${decision === 'APPROVE' ? 'duyệt' : 'từ chối'} đổi OFF 2 bên (Sandbox)!` });
    }

    await hydrateSwapOffFromSheet(false);
    const list = hotStore.getCollection('swapRequests');
    const hit = list.find(s => s.id === id);
    if (!hit) return res.status(404).json({ success: false, message: 'Không tìm thấy yêu cầu đổi OFF 2 bên!' });
    if (hit.status !== 'Chờ Admin duyệt') {
      return res.status(400).json({ success: false, message: `Đơn đang ở trạng thái "${hit.status}", không thể duyệt!` });
    }

    hit.status = decision === 'APPROVE' ? 'Đã duyệt' : 'Admin từ chối';
    hit.adminBy = adminName;
    hit.adminActedAt = tsVN;
    hit.adminNote = note;
    hotStore.setCollection('swapRequests', list, false);

    let syncJobId = null;
    if (decision === 'APPROVE') {
      // Nguyên tử cập nhật cả 2 Rider theo đúng chuẩn capNhatLichOffVaoSheet:
      // A: xóa dateA ('') & điền dateB ('OFF') | B: xóa dateB ('') & điền dateA ('OFF')
      const dA = chuanHoaNgayDDMM(hit.dateA);
      const dB = chuanHoaNgayDDMM(hit.dateB);
      const rAId = String(hit.riderAId || '').trim();
      const rBId = String(hit.riderBId || '').trim();
      const swapPayloads = [
        { id: rAId, ten: hit.riderAName, dates: [dA], loaiOff: '' },
        { id: rAId, ten: hit.riderAName, dates: [dB], loaiOff: 'OFF' },
        { id: rBId, ten: hit.riderBName, dates: [dB], loaiOff: '' },
        { id: rBId, ten: hit.riderBName, dates: [dA], loaiOff: 'OFF' }
      ];
      applyOffOverlayToRiderCache(swapPayloads);
      xoaCacheBkDaGan();

      const rdRamList = cachedRiderDataResponse && Array.isArray(cachedRiderDataResponse.riders) ? cachedRiderDataResponse.riders : [];
      const rdA = rdRamList.find(r => String(r.id || '').trim() === rAId);
      const rdB = rdRamList.find(r => String(r.id || '').trim() === rBId);
      const caA = rdA ? (String(rdA.ca || '—').trim() || '—') : '—';
      const caB = rdB ? (String(rdB.ca || '—').trim() || '—') : '—';

      const logRows = [
        [tsVN, `Đổi OFF: ${dA} → ${dB}`, rAId, hit.riderAName, caA, hit.nhomOff, `OFF (${dB}) — Đổi 2 bên bỏ ${dA} với ${hit.riderBName}`, 1, hit.reason || '—', adminName, 'Đổi OFF 2 bên'],
        [tsVN, `Đổi OFF: ${dB} → ${dA}`, rBId, hit.riderBName, caB, hit.nhomOff, `OFF (${dA}) — Đổi 2 bên bỏ ${dB} với ${hit.riderAName}`, 1, hit.reason || '—', adminName, 'Đổi OFF 2 bên']
      ];
      const auditRows = [
        [tsVN, hit.id, rAId, hit.riderAName, `Bỏ ${dA} → Nghỉ ${dB}`, 'Đã duyệt', adminName, `Đổi OFF 2 bên với ${hit.riderBName} (${rBId})`, 'Đổi OFF 2 bên'],
        [tsVN, hit.id, rBId, hit.riderBName, `Bỏ ${dB} → Nghỉ ${dA}`, 'Đã duyệt', adminName, `Đổi OFF 2 bên với ${hit.riderAName} (${rAId})`, 'Đổi OFF 2 bên']
      ];
      syncJobId = offSheetSyncEngine.enqueue({
        label: `Đổi OFF 2 bên: ${hit.riderAName} ⇄ ${hit.riderBName} (${dA} ⇄ ${dB})`,
        riderPayloads: swapPayloads,
        luuOffRows: logRows,
        auditLogRows: auditRows
      });
    }

    hotStore.enqueueSheetSync({
      key: `swap-admin:${id}`,
      label: `Cập nhật Admin duyệt đổi OFF ${id}`,
      fn: async () => {
        await withWriteLock('DOI_LICH_OFF_2BEN', async () => {
          await damBaoTabDoiOffHaiBen();
          const r = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: `'${SWAP_OFF_TAB_NAME}'!A2:A` });
          const idx = (r.data.values || []).findIndex(row => String(row[0] || '').trim() === id);
          if (idx !== -1) {
            await sheets.spreadsheets.values.update({
              spreadsheetId: SPREADSHEET_ACCOUNT_ID,
              range: `'${SWAP_OFF_TAB_NAME}'!K${idx + 2}:O${idx + 2}`,
              valueInputOption: 'RAW',
              requestBody: { values: [[hit.status, hit.peerActedAt || '', adminName, tsVN, note]] }
            });
          }
        });
      }
    });

    const pushMsg = decision === 'APPROVE'
      ? `✅ Điều phối (${adminName}) đã DUYỆT đổi ngày OFF 2 bên (${hit.dateA} ⇄ ${hit.dateB}) và tự cập nhật lịch!`
      : `❌ Điều phối (${adminName}) từ chối đổi OFF (${hit.dateA} ⇄ ${hit.dateB})${note ? ': ' + note : ''}`;
    guiThongBaoPushHangLoatRiders([
      { riderId: hit.riderAId, payload: { title: '🔁 Kết quả Đổi ngày OFF 2 bên', body: pushMsg, url: '/', tag: `kv2-swap-res-${id}` } },
      { riderId: hit.riderBId, payload: { title: '🔁 Kết quả Đổi ngày OFF 2 bên', body: pushMsg, url: '/', tag: `kv2-swap-res-${id}` } }
    ]);

    return res.json({
      success: true,
      data: hit,
      syncJobId,
      message: decision === 'APPROVE'
        ? `✅ Đã duyệt đổi OFF 2 bên (${hit.riderAName} ⇄ ${hit.riderBName}: ${hit.dateA} ⇄ ${hit.dateB}) & đang ghi trực tiếp 4 ô lên TỔNG QUAN RD + Ops 1-2!`
        : `Đã từ chối đơn đổi OFF 2 bên của ${hit.riderAName} ⇄ ${hit.riderBName}!`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi duyệt đổi OFF 2 bên: ' + err.message });
  }
});

// API BỔ SUNG: Ghi/điền lại trực tiếp lên TỔNG QUAN RD & Ops 1-2 cho đơn Đổi OFF 2 bên đã duyệt (trả kết quả thực tế số ô đã ghi)
app.post('/api/swap-off/resync-sheet', requireMenuEdit('lichOff'), async (req, res) => {
  try {
    const id = String(req.body?.id || '').trim();
    if (!id) return res.status(400).json({ success: false, message: 'Thiếu mã đơn đổi OFF 2 bên!' });
    if (id.startsWith('DEMO_')) {
      return res.json({ success: true, isDemo: true, updatedMain: 4, updatedOps: 4, message: '🧪 [TEST DEMO] Đã mô phỏng đồng bộ lại 4 ô trên TỔNG QUAN RD & Ops 1-2!' });
    }
    await hydrateSwapOffFromSheet(false);
    const list = hotStore.getCollection('swapRequests') || [];
    const hit = list.find(s => s.id === id);
    if (!hit) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn đổi OFF 2 bên!' });
    if (hit.status !== 'Đã duyệt') {
      return res.status(400).json({ success: false, message: `Chỉ đồng bộ lại Sheet cho đơn "Đã duyệt" (hiện đang là "${hit.status}")!` });
    }

    const dA = chuanHoaNgayDDMM(hit.dateA);
    const dB = chuanHoaNgayDDMM(hit.dateB);
    const rAId = String(hit.riderAId || '').trim();
    const rBId = String(hit.riderBId || '').trim();
    const swapPayloads = [
      { id: rAId, ten: hit.riderAName, dates: [dA], loaiOff: '' },
      { id: rAId, ten: hit.riderAName, dates: [dB], loaiOff: 'OFF' },
      { id: rBId, ten: hit.riderBName, dates: [dB], loaiOff: '' },
      { id: rBId, ten: hit.riderBName, dates: [dA], loaiOff: 'OFF' }
    ];

    applyOffOverlayToRiderCache(swapPayloads);
    xoaCacheBkDaGan();

    const [resMain, resOps] = await Promise.all([
      capNhatLichOffVaoSheet(SPREADSHEET_TONG_QUAN_ID, 'TỔNG QUAN RD', swapPayloads, 'NEW'),
      capNhatLichOffVaoSheet(SPREADSHEET_OPS_1_2_ID, GID_OPS_1_2, swapPayloads, 'NEW')
    ]);
    lastRiderDataFetchTime = 0;
    fetchRiderDataCached(true).catch(() => {});

    const uMain = resMain?.updatedCells || 0;
    const uOps = resOps?.updatedCells || 0;
    const okWrite = uMain > 0 || uOps > 0;
    return res.json({
      success: okWrite,
      updatedMain: uMain,
      updatedOps: uOps,
      message: okWrite
        ? `✅ Đã điền trực tiếp ${uMain} ô trên TỔNG QUAN RD & ${uOps} ô trên Ops 1-2 (${hit.riderAName} bỏ ${dA} → nghỉ ${dB} | ${hit.riderBName} bỏ ${dB} → nghỉ ${dA})!`
        : `⚠️ Không khớp được mã RD hoặc cột ngày (${dA}, ${dB}) trên Sheet!`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi điền lại Sheet đổi OFF 2 bên: ' + err.message });
  }
});

// ================= Ý TƯỞNG 4: HỒ SƠ SỨC KHỎE RIDER — TỰ ĐỘNG CẢNH BÁO SỚM (EARLY WARNING 14 NGÀY) =================
let cachedRiderHealthPack = null;
let lastRiderHealthTime = 0;

app.get('/api/rider-health-summary', requireStaff, async (req, res) => {
  try {
    const force = req.query.force === '1';
    if (!force && cachedRiderHealthPack && (Date.now() - lastRiderHealthTime < 90000)) {
      return res.json(cachedRiderHealthPack);
    }

    const [riderPack, vpPack] = await Promise.all([
      fetchRiderDataCached(false).catch(() => null),
      (cachedViPhamHistoryPack && (Date.now() - lastViPhamHistoryTime < 180000))
        ? Promise.resolve(cachedViPhamHistoryPack)
        : runViPhamHistoryFetchJob().catch(() => null)
    ]);

    const riders = riderPack?.data?.riders || [];
    const vpItems = vpPack?.data?.items || [];
    const nowVN = getTodayVNDateObj();
    const curMonth = nowVN.getMonth() + 1;
    const cutoff14dIso = (() => {
      const d = new Date(nowVN.getTime() - 14 * 86400000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();

    // Gom vi phạm 14 ngày gần nhất theo Mã Rider
    const vpByRider = {};
    vpItems.forEach(it => {
      if (!it.id || (it.iso && it.iso < cutoff14dIso)) return;
      const rid = String(it.id).trim();
      if (!vpByRider[rid]) {
        vpByRider[rid] = { ngoaiKhoDays: new Set(), ohHighDays: new Set(), crossAreaDays: new Set(), totalIncidents: 0, totalOhQty: 0, totalNkQty: 0 };
      }
      const b = vpByRider[rid];
      const l = String(it.loai || '').toLowerCase();
      const dayKey = it.iso || it.ngay || String(it.rowNum);
      if (l.includes('ngoài kho')) { b.ngoaiKhoDays.add(dayKey); b.totalNkQty += Number(it.soLuong || 0); }
      else if (l.includes('on-hold') || l.includes('oh')) { b.ohHighDays.add(dayKey); b.totalOhQty += Number(it.soLuong || 0); }
      else if (l.includes('khác khu vực')) { b.crossAreaDays.add(dayKey); }
      b.totalIncidents++;
    });

    const detailByRider = cachedRiderDetailPack?.data?.byRiderId || {};
    const byRiderId = {};
    let criticalCount = 0;
    let watchCount = 0;
    let healthyCount = 0;

    riders.forEach(rd => {
      const rid = String(rd.id || '').trim();
      if (!rid) return;

      // Đếm OFF đột xuất tháng này (từ riderDetail nếu đã cache, hoặc quét nhanh dailySchedule)
      let suddenOffCount = 0;
      if (detailByRider[rid]) {
        suddenOffCount = Number(detailByRider[rid].suddenOffCount || 0);
      } else {
        Object.entries(rd.dailySchedule || {}).forEach(([dStr, val]) => {
          const m = String(dStr).match(/^(\d{1,2})[\/\-](\d{1,2})/);
          if (m && parseInt(m[2], 10) !== curMonth) return;
          const v = String(val || '').toLowerCase();
          if (v.includes('đột xuất') || v.includes('(đx)')) suddenOffCount++;
        });
      }

      const vp = vpByRider[rid];
      const nkDays = vp ? vp.ngoaiKhoDays.size : 0;
      const ohDays = vp ? vp.ohHighDays.size : 0;
      const crossDays = vp ? vp.crossAreaDays.size : 0;
      const totalVpDays = nkDays + ohDays + crossDays;

      const reasons = [];
      if (suddenOffCount >= 2) reasons.push(`⚠️ ${suddenOffCount} ngày OFF đột xuất tháng này`);
      else if (suddenOffCount === 1) reasons.push('1 ngày OFF đột xuất tháng này');
      if (ohDays >= 2) reasons.push(`📦 ${ohDays} ngày On-Hold cao / 14 ngày (${vp.totalOhQty} đơn)`);
      else if (ohDays === 1) reasons.push(`1 ngày On-Hold cao (${vp.totalOhQty} đơn)`);
      if (nkDays >= 2) reasons.push(`⏰ ${nkDays} ngày Quét ngoài kho / 14 ngày (${vp.totalNkQty} đơn)`);
      else if (nkDays === 1) reasons.push(`1 ngày Quét ngoài kho (${vp.totalNkQty} đơn)`);
      if (crossDays >= 1) reasons.push(`🧭 ${crossDays} ngày quét khác KV`);

      let level = 'HEALTHY';
      let label = 'Ổn định';
      let score = 100 - (suddenOffCount * 22) - (nkDays * 18) - (ohDays * 15) - (crossDays * 25);
      score = Math.max(0, Math.min(100, score));

      if (suddenOffCount >= 2 || ohDays >= 3 || nkDays >= 2 || crossDays >= 2 || totalVpDays >= 3 || score <= 55) {
        level = 'CRITICAL';
        label = 'Cảnh báo sớm';
        criticalCount++;
      } else if (suddenOffCount === 1 || totalVpDays >= 1 || score <= 82) {
        level = 'WATCH';
        label = 'Theo dõi';
        watchCount++;
      } else {
        healthyCount++;
      }

      byRiderId[rid] = {
        id: rid,
        level,
        label,
        score,
        suddenOffCount,
        nkDays,
        ohDays,
        crossDays,
        reasons
      };
    });

    cachedRiderHealthPack = {
      success: true,
      updatedAt: new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      summary: { total: riders.length, criticalCount, watchCount, healthyCount },
      byRiderId
    };
    lastRiderHealthTime = Date.now();
    return res.json(cachedRiderHealthPack);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi phân tích sức khỏe Rider: ' + err.message });
  }
});

// ================= Ý TƯỞNG 5: TỔNG HỢP BÁO CÁO GIAO CA ZALO 1 CHẠM =================
app.get('/api/bao-cao-giao-ca-zalo', requireStaff, async (req, res) => {
  try {
    const caParam = String(req.query.ca || 'ALL').trim().toUpperCase(); // ALL | COT1 | COT2
    const mocParam = String(req.query.moc || 'LIVE').trim(); // 14h00 | 18h30 | 22h45 | LIVE
    const vnNow = getNowVNParts();
    const todayDDMM = vnNow.ngayVN.substring(0, 5); // DD/MM

    const [riderPack] = await Promise.all([
      fetchRiderDataCached(false).catch(() => null),
      (!lastValidPerformanceResponse || (Date.now() - lastPerfComputeTime > 120000))
        ? runPerformanceDataComputeJob().catch(() => null)
        : Promise.resolve(null),
      (!lastValidHangHoaPack || (Date.now() - lastHangHoaComputeTime > 120000))
        ? runHangHoaComputeJob().catch(() => null)
        : Promise.resolve(null)
    ]);

    const riders = riderPack?.data?.riders || [];
    const matchCa = (caStr) => {
      if (caParam === 'ALL') return true;
      const c = String(caStr || '').toUpperCase().replace(/\s+/g, '');
      return c.includes(caParam);
    };

    const quanList = ['Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh'];
    const byQuan = {};
    quanList.forEach(q => { byQuan[q] = { work: 0, off: 0, dx: 0 }; });

    let totalWork = 0;
    let totalOff = 0;
    let totalOffDx = 0;
    let totalBkWork = 0;

    riders.forEach(rd => {
      if (!matchCa(rd.ca)) return;
      const schedVal = String((rd.dailySchedule && (rd.dailySchedule[todayDDMM] || rd.dailySchedule[vnNow.ngayVN])) || '').trim().toLowerCase();
      const isOff = schedVal.includes('off');
      const isDx = schedVal.includes('đột xuất') || schedVal.includes('(đx)');
      const isBk = Boolean(rd.isBackup) || String(rd.quanDeli || '').toUpperCase().includes('BK');

      if (isOff) {
        totalOff++;
        if (isDx) totalOffDx++;
      } else {
        totalWork++;
        if (isBk) totalBkWork++;
      }

      const qHit = quanList.find(q => String(rd.quanDeli || '').toLowerCase().includes(q.toLowerCase()));
      if (qHit) {
        if (isOff) { byQuan[qHit].off++; if (isDx) byQuan[qHit].dx++; }
        else byQuan[qHit].work++;
      }
    });

    // Đếm Backup đã gán hôm nay từ KV2 DELI cache
    let bkAssignedCount = 0;
    try {
      const SPREADSHEET_BACKUP_ID = '1S9kl-xKSygGsjQeQOUZD_7o42gBE34psk6lXFje57xw';
      let bkRows = cachedBkSheetRows.DELI?.rows;
      if (!bkRows || (Date.now() - (cachedBkSheetRows.DELI?.ts || 0) > 60000)) {
        const resp = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_BACKUP_ID, range: "'KV2 DELI'!A2:H" });
        bkRows = resp.data.values || [];
        cachedBkSheetRows.DELI = { ts: Date.now(), rows: bkRows };
      }
      const activeAssigned = new Set();
      bkRows.forEach(r => {
        if (chuanHoaNgayDDMM(r[0]) !== todayDDMM) return;
        const idGoc = String(r[1] || '').trim();
        const idBk = String(r[4] || '').trim();
        if (!idBk) return;
        if (idGoc === 'HỦY GÁN') activeAssigned.delete(idBk);
        else activeAssigned.add(`${idBk}|${idGoc}`);
      });
      bkAssignedCount = activeAssigned.size;
    } catch (e) {}

    // Hàng hóa tồn chưa quét + đơn HV (đọc trực tiếp từ lastValidHangHoaResponse.kpi / cachedInboundOrders)
    const hh = lastValidHangHoaResponse || lastValidHangHoaPack?.data || {};
    const pendingOrders = Array.isArray(hh.cachedInboundOrders) ? hh.cachedInboundOrders : [];
    const tonTong = Number(hh.kpi?.tong ?? hh.kpi?.tongDon ?? pendingOrders.length ?? 0);
    const tonHv = Number(hh.kpi?.hv ?? hh.kpi?.donHv ?? pendingOrders.filter(o => String(o.isHv || '').toLowerCase() === 'yes').length ?? 0);

    // Performance Live & Cảnh báo vi phạm hôm nay (đọc chính xác tongToanTram / tongCaSang / tongCaChieu)
    const perf = lastValidPerformanceResponse || {};
    const perfSummaryObj = caParam === 'COT1'
      ? (perf.tongCaSang || {})
      : (caParam === 'COT2' ? (perf.tongCaChieu || {}) : (perf.tongToanTram || {}));
    const tongAssign = Number(perfSummaryObj.assign ?? perfSummaryObj.tongDon ?? 0);
    const tongDelivered = Number(perfSummaryObj.delivered ?? perfSummaryObj.daGiao ?? 0);
    const tongDelivering = Number(perfSummaryObj.delivering ?? perfSummaryObj.dangGiao ?? 0);
    const tongOh = Number(perfSummaryObj.onHold ?? perfSummaryObj.oh ?? 0);
    const scrPct = tongAssign > 0 ? ((tongDelivered / tongAssign) * 100).toFixed(1) : '0.0';

    const cb = perf.canhBaoVanHanh || {};
    const nkList = ((cb.ngoaiKho?.allList && cb.ngoaiKho.allList.length) ? cb.ngoaiKho.allList : (cb.ngoaiKho?.top20List || [])).filter(r => matchCa(r.ca));
    const ohList = (cb.onHoldNhieu?.list || []).filter(r => matchCa(r.ca));
    const crossList = cb.khacKhuVuc?.list || [];

    const caTitle = caParam === 'ALL' ? 'TOÀN KV2 (COT 1 + COT 2)' : (caParam === 'COT1' ? 'CA COT 1' : 'CA COT 2');
    const mocLabel = mocParam === 'LIVE' ? `Cập nhật ${vnNow.gioChot}` : `Mốc ${mocParam} (Chốt ${vnNow.gioChot})`;

    const lines = [
      `📋 BÁO CÁO GIAO CA ĐIỀU PHỐI KV2 — ${vnNow.ngayVN}`,
      `🕒 ${mocLabel} | 🏷️ Phạm vi: ${caTitle}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `1️⃣ QUÂN SỐ & BACKUP:`,
      `• Đi làm: ${totalWork} RD (gồm ${totalBkWork} Backup) | OFF: ${totalOff} RD${totalOffDx > 0 ? ` (⚠️ ${totalOffDx} Đột xuất)` : ''}`,
      `• Backup Deli đã xếp tuyến hôm nay: ${bkAssignedCount} lượt`,
      ...quanList.map(q => `  - ${q}: ${byQuan[q].work} làm / ${byQuan[q].off} OFF${byQuan[q].dx > 0 ? ` (${byQuan[q].dx} ĐX)` : ''}`),
      ``,
      `2️⃣ HÀNG HÓA & TIẾN ĐỘ GIAO:`,
      `• Tổng giao (Assign): ${tongAssign.toLocaleString('vi-VN')} | Đã giao: ${tongDelivered.toLocaleString('vi-VN')} (${scrPct}%)`,
      `• Đang giao: ${tongDelivering.toLocaleString('vi-VN')} | On-Hold: ${tongOh.toLocaleString('vi-VN')}`,
      `• Tồn kho chưa quét (Pending): ${tonTong.toLocaleString('vi-VN')} đơn${tonHv > 0 ? ` (🚨 ${tonHv} đơn HV cần xử lý gấp!)` : ' (0 đơn HV)'}`,
      ``,
      `3️⃣ CẢNH BÁO VI PHẠM VẬN HÀNH:`,
      `• Quét ngoài kho: ${nkList.length} RD${nkList.length > 0 ? ' — Top: ' + nkList.slice(0, 3).map(x => `${x.name} (${x.soDonNgoaiKho})`).join(', ') : ' ✅ Sạch'}`,
      `• On-Hold nhiều: ${ohList.length} RD${ohList.length > 0 ? ' — Top: ' + ohList.slice(0, 3).map(x => `${x.name} (${x.onHold || x.soDonOh || x.oh})`).join(', ') : ' ✅ Ổn định'}`,
      `• Rider khác KV quét hàng: ${crossList.length} RD${crossList.length > 0 ? ' — ' + crossList.slice(0, 3).map(x => `${x.name} (${x.soDonQuet})`).join(', ') : ' ✅ Không có'}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `👤 Người xuất: ${layTenFteTuSession(req, 'Điều phối KV2')} • Hệ thống Điều Phối KV2`
    ];

    return res.json({
      success: true,
      stats: {
        ngayVN: vnNow.ngayVN,
        gioChot: vnNow.gioChot,
        ca: caParam,
        totalWork,
        totalOff,
        totalOffDx,
        totalBkWork,
        bkAssignedCount,
        tongAssign,
        tongDelivered,
        tongDelivering,
        tongOh,
        scrPct,
        tonTong,
        tonHv,
        nkCount: nkList.length,
        ohHighCount: ohList.length,
        crossCount: crossList.length
      },
      zaloText: lines.join('\n')
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tổng hợp báo cáo giao ca Zalo: ' + err.message });
  }
});

// API nhẹ đếm badge Đổi OFF 2 bên chờ Admin duyệt & Bảng tin đang ghim (cho FTE + Super Admin)
app.get('/api/staff/smart-badges', requireStaff, async (req, res) => {
  try {
    const [swaps, bcRes] = await Promise.all([
      hydrateSwapOffFromSheet(false),
      hydrateBroadcastsFromSheet(false)
    ]);
    const isSuper = String(req.authAccess.role || '').toUpperCase() === 'SUPER_ADMIN';
    const demoSwapPending = isSuper ? (demoRiderSandbox.swapRequests || []).filter(s => s.status === 'Chờ Admin duyệt').length : 0;
    const realSwapPending = swaps.filter(s => s.status === 'Chờ Admin duyệt').length;
    const activeBroadcasts = (bcRes.broadcasts || []).filter(b => b.status === 'ACTIVE').length;
    return sendJsonWithEtag(req, res, {
      success: true,
      pendingSwapAdminCount: realSwapPending + demoSwapPending,
      activeBroadcasts
    });
  } catch (e) {
    return res.json({ success: true, pendingSwapAdminCount: 0, activeBroadcasts: 0 });
  }
});

// Bộ xử lý lỗi Express toàn cục (tránh crash server khi client gửi JSON sai cú pháp)
app.use((err, req, res, next) => {
  if (!err) return next();
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, message: 'Dữ liệu gửi lên vượt quá dung lượng cho phép!' });
  }
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ success: false, message: 'Dữ liệu JSON không hợp lệ!' });
  }
  console.error('Lỗi Express không bắt được:', err.message || err);
  if (!res.headersSent) {
    res.status(err.status || 500).json({ success: false, message: 'Lỗi máy chủ nội bộ!' });
  }
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason?.message || reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err?.message || err);
});

// ================= 5. HỆ THỐNG AUTO LƯU & TRA CỨU LỊCH SỬ RIDER VI PHẠM (SHEET DATA LƯU BÁO CÁO) =================
const VI_PHAM_SHEET_TAB = 'Sheet1';
const VI_PHAM_HEADERS = [
  'Ngày', 'Giờ chốt', 'Loại vi phạm', 'Mã Rider', 'Họ và tên',
  'Ca (COT)', 'Quận giao', 'Số lượng vi phạm', 'Tổng đơn ngày',
  'Tỷ lệ / Chi tiết', 'Mức độ cảnh báo', 'Nguồn lưu', 'DedupKey',
  'Mã đơn vi phạm (Lưu cứng)', 'Lý do OH / Chi tiết đơn'
];
let daDamBaoHeaderViPham = false;
let cachedViPhamHistoryPack = null;
let lastViPhamHistoryTime = 0;
let viPhamHistoryInFlight = null;

// TAB RIÊNG BÁO CÁO HẰNG NGÀY ĐỐI SOÁT OFF / BK (BK SAI TUYẾN >85% • OFF SAI LỊCH • BK CHƯA QUÉT)
const DOI_SOAT_SHEET_TAB = 'DOI_SOAT_OFF_BK';
const DOI_SOAT_HEADERS = [
  'Ngày đối soát', 'Giờ chốt', 'Phân loại', 'Mã Rider / BK', 'Họ và tên',
  'Ca (COT)', 'Quận / Tuyến được xếp', 'Khu vực quét thực tế / Chi tiết',
  'Số đơn sai / Quét', 'Tổng đơn quét', 'Tỷ lệ (%) / OH',
  'Mã đơn đối soát', 'Nguồn chốt', 'DedupKey'
];
let daDamBaoTabDoiSoat = false;
let doiSoatSheetGid = 0;
let cachedDoiSoatHistoryPack = null;
let lastDoiSoatHistoryTime = 0;
let doiSoatHistoryInFlight = null;

// Lấy giờ hiện tại chuẩn múi giờ Việt Nam (KHÔNG BAO GIỜ reset về 00:00:00 như getTodayVNDateObj!)
function getNowVNParts() {
  const parts = {};
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(new Date()).forEach(p => {
    if (p.type !== 'literal') parts[p.type] = p.value;
  });
  const hourNum = Number(parts.hour === '24' ? '0' : parts.hour);
  const minNum = Number(parts.minute || '0');
  const secNum = Number(parts.second || '0');
  const hh = String(hourNum).padStart(2, '0');
  const mm = String(minNum).padStart(2, '0');
  const ss = String(secNum).padStart(2, '0');
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: hourNum,
    minute: minNum,
    second: secNum,
    ngayVN: `${parts.day}/${parts.month}/${parts.year}`,
    isoDay: `${parts.year}-${parts.month}-${parts.day}`,
    gioChot: `${hh}:${mm}:${ss}`
  };
}

const autoArchiveViPhamTracker = {
  completedSlotsByDay: new Map(), // isoDay -> Set<'1400'|'1830'|'2245'>
  hydratedFromSheetDay: '',
  lastAutoSaveAt: '',
  lastAutoSaveLabel: '',
  lastAutoSaveMsg: '',
  lastError: ''
};

function getViPhamAutoSaveStatusPayload() {
  const vn = getNowVNParts();
  const doneSet = autoArchiveViPhamTracker.completedSlotsByDay.get(vn.isoDay) || new Set();
  const curMins = vn.hour * 60 + vn.minute;
  let nextSlotLabel = '14h00 (Chốt COT 1)';
  if (curMins >= 22 * 60 + 45) nextSlotLabel = '14h00 ngày mai';
  else if (curMins >= 18 * 60 + 30) nextSlotLabel = '22h45 (Chốt cuối ngày)';
  else if (curMins >= 14 * 60) nextSlotLabel = '18h30 (Chốt COT 2)';
  return {
    serverTimeVN: `${vn.gioChot} ${vn.ngayVN}`,
    completedSlotsToday: Array.from(doneSet).sort(),
    nextSlotLabel,
    lastAutoSaveAt: autoArchiveViPhamTracker.lastAutoSaveAt || '',
    lastAutoSaveLabel: autoArchiveViPhamTracker.lastAutoSaveLabel || '',
    lastAutoSaveMsg: autoArchiveViPhamTracker.lastAutoSaveMsg || '',
    lastError: autoArchiveViPhamTracker.lastError || ''
  };
}

async function damBaoTabDoiSoatOffBk() {
  if (daDamBaoTabDoiSoat) return true;
  try {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      fields: 'sheets.properties(sheetId,title)'
    });
    const list = meta.data?.sheets || [];
    const hit = list.find(s => String(s.properties?.title || '').trim() === DOI_SOAT_SHEET_TAB);
    if (!hit) {
      const addRes = await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        requestBody: {
          requests: [{
            addSheet: {
              properties: { title: DOI_SOAT_SHEET_TAB, gridProperties: { rowCount: 2000, columnCount: 16, frozenRowCount: 1 } }
            }
          }]
        }
      });
      doiSoatSheetGid = addRes.data?.replies?.[0]?.addSheet?.properties?.sheetId || 0;
    } else {
      doiSoatSheetGid = hit.properties?.sheetId || 0;
    }
    const hdrRes = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      range: `'${DOI_SOAT_SHEET_TAB}'!A1:N1`
    }).catch(() => ({ data: { values: [] } }));
    const row1 = (hdrRes.data.values && hdrRes.data.values[0]) || [];
    if (!row1[0] || !row1[13]) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        range: `'${DOI_SOAT_SHEET_TAB}'!A1:N1`,
        valueInputOption: 'RAW',
        requestBody: { values: [DOI_SOAT_HEADERS] }
      });
    }
    daDamBaoTabDoiSoat = true;
    return true;
  } catch (err) {
    console.warn('Không thể khởi tạo tab DOI_SOAT_OFF_BK:', err.message);
    return false;
  }
}

function dinhDangNgayVnTuIsoDoiSoat(isoStr, fallbackVn) {
  const m = String(isoStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return fallbackVn || getNowVNParts().ngayVN;
}

function buildDoiSoatDailyRowsFromAnom(anom, nguonLuu, gioChot) {
  if (!anom || anom.isPerfDateMismatch) return [];
  const vnNow = getNowVNParts();
  const isoDay = anom.targetIso || vnNow.isoDay;
  const ngayVN = dinhDangNgayVnTuIsoDoiSoat(isoDay, vnNow.ngayVN);
  const rows = [];
  const seen = new Set();

  const pushRow = (loai, rId, rName, ca, tuyenQuan, chiTiet, soLuong, tongDon, tyLeOh, maDonStr) => {
    const idKey = String(rId || rName || '').trim();
    if (!idKey) return;
    const dedupKey = `${isoDay}|${loai}|${idKey}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    rows.push({
      dedupKey,
      loai,
      id: idKey,
      name: String(rName || idKey).normalize('NFC').trim(),
      ca: String(ca || '—').trim(),
      quan: String(tuyenQuan || '—').trim(),
      soLuong: Number(soLuong || 0),
      tongDon: Number(tongDon || 0),
      chiTiet: String(chiTiet || '—').trim(),
      tyLeOh: String(tyLeOh || '—').trim(),
      maDonStr: catChuoiAnToanSheetCell(String(maDonStr || '').trim(), 44000),
      values14: [
        ngayVN,
        gioChot,
        loai,
        idKey,
        String(rName || idKey).normalize('NFC').trim(),
        String(ca || '—').trim(),
        String(tuyenQuan || '—').trim(),
        String(chiTiet || '—').trim(),
        Number(soLuong || 0),
        Number(tongDon || 0),
        String(tyLeOh || '—').trim(),
        catChuoiAnToanSheetCell(String(maDonStr || '').trim(), 44000),
        String(nguonLuu || 'Auto').trim(),
        dedupKey
      ]
    });
  };

  // 1. BK quét sai tuyến >85%
  (anom.bkWrongRouteAlerts || []).forEach(b => {
    const routesStr = (b.assignedRoutes || []).join(', ') || b.assignedRoutesText || '—';
    const actualStr = b.actualAreasSummary || b.scannedWardsText || 'Khác tuyến được xếp';
    const orderIds = Array.isArray(b.wrongOrderIds) ? b.wrongOrderIds.join(', ') : '';
    pushRow(
      'BK sai tuyến >85%',
      b.id,
      b.name,
      b.ca,
      routesStr,
      `Quét thực tế: ${actualStr}`,
      b.wrongCount || 0,
      b.totalScanned || b.totalOrders || 0,
      `${b.wrongPct || 0}% (${b.wrongCount || 0}/${b.totalScanned || b.totalOrders || 0} đơn)`,
      orderIds
    );
  });

  // 2. OFF sai lịch (có lịch OFF vẫn quét hàng)
  (anom.offButScanned || []).forEach(r => {
    const rawOrders = (r.id && Array.isArray(cachedPerfOrdersByRider[String(r.id).trim()])) ? cachedPerfOrdersByRider[String(r.id).trim()] : [];
    const matchedDayOrders = rawOrders.filter(o => !o.scanDateDDMM || o.scanDateDDMM === anom.targetDDMM);
    const orderIds = matchedDayOrders.map(o => o.shipmentId).filter(Boolean).slice(0, 80).join(', ');
    pushRow(
      'OFF sai lịch',
      r.id,
      r.name,
      r.ca,
      `${r.quanGiao || '—'} • ${r.offType || 'OFF'}`,
      `Lịch ${r.offType || 'OFF'} nhưng vẫn quét ${r.assigned || 0} đơn (Giao: ${r.delivered || 0} • Đang giao: ${r.delivering || 0} • OH: ${r.onHold || 0})`,
      r.assigned || 0,
      r.assigned || 0,
      `OH: ${r.onHold || 0}`,
      orderIds
    );
  });

  // 3. BK đã xếp tuyến nhưng chưa quét đơn (quá giờ hoặc đã chốt ngày cũ)
  (anom.bkAssignedNoScan || []).filter(b => b.isPastThreshold || !anom.isViewingToday).forEach(b => {
    const routesStr = (b.routes || []).join(', ') || '—';
    pushRow(
      'BK chưa quét',
      b.id,
      b.name,
      b.ca,
      routesStr,
      `Đã xếp tuyến nhưng 0 đơn quét • ${b.thresholdLabel || 'Quá giờ'}`,
      b.routeCount || 1,
      0,
      '0 đơn',
      routesStr
    );
  });

  return rows;
}

async function upsertRowsVaoTabDoiSoatOffBk(doiSoatRows) {
  if (!Array.isArray(doiSoatRows) || doiSoatRows.length === 0) return { inserted: 0, updated: 0 };
  const ok = await damBaoTabDoiSoatOffBk();
  if (!ok) return { inserted: 0, updated: 0 };

  const colNRes = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_VI_PHAM_ID,
    range: `'${DOI_SOAT_SHEET_TAB}'!N2:N`
  }).catch(() => ({ data: { values: [] } }));
  const existingKeys = colNRes.data.values || [];
  const keyToRowNum = new Map();
  existingKeys.forEach((r, idx) => {
    const k = String(r[0] || '').trim();
    if (k) keyToRowNum.set(k, idx + 2);
  });

  const updates = [];
  const appends = [];
  doiSoatRows.forEach(item => {
    const hitRow = keyToRowNum.get(item.dedupKey);
    if (hitRow) updates.push({ range: `'${DOI_SOAT_SHEET_TAB}'!A${hitRow}:N${hitRow}`, values: [item.values14] });
    else appends.push(item.values14);
  });

  const ops = [];
  if (updates.length > 0) {
    ops.push(sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      requestBody: { valueInputOption: 'RAW', data: updates }
    }));
  }
  if (appends.length > 0) {
    ops.push(sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      range: `'${DOI_SOAT_SHEET_TAB}'!A:N`,
      valueInputOption: 'RAW',
      requestBody: { values: appends }
    }));
  }
  await Promise.all(ops);
  cachedDoiSoatHistoryPack = null;
  lastDoiSoatHistoryTime = 0;
  return { inserted: appends.length, updated: updates.length };
}

async function luuBaoCaoDoiSoatOffBkLenSheet(nguonLuu = 'Thủ công', rawTargetDate = '') {
  return withWriteLock('VI_PHAM_ARCHIVE', async () => {
    await damBaoSheetViPhamHeaders();
    await damBaoTabDoiSoatOffBk();

    if (!lastValidPerformanceResponse || (Date.now() - lastPerfComputeTime > 90000)) {
      await runPerformanceDataComputeJob().catch(() => null);
    }
    const anom = await computeOpsAnomaliesData(false, rawTargetDate);
    if (!anom || !anom.success) {
      return { success: false, message: 'Chưa có dữ liệu Đối soát OFF / BK để lưu!' };
    }
    if (anom.isPerfDateMismatch) {
      return {
        success: false,
        message: anom.mismatchMessage || `Dữ liệu đơn trên Sheet hiện là ngày ${anom.perfDataDateDDMM}, vui lòng chọn đúng ngày ${anom.perfDataDateDDMM} trước khi lưu báo cáo!`
      };
    }

    const vnNow = getNowVNParts();
    const gioChot = vnNow.gioChot;
    const isoDay = anom.targetIso || vnNow.isoDay;
    const ngayVN = dinhDangNgayVnTuIsoDoiSoat(isoDay, vnNow.ngayVN);

    const doiSoatRows = buildDoiSoatDailyRowsFromAnom(anom, nguonLuu, gioChot);
    if (doiSoatRows.length === 0) {
      return {
        success: true,
        inserted: 0,
        updated: 0,
        totalSaved: 0,
        ngayVN,
        gioChot,
        sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_VI_PHAM_ID}/edit#gid=${doiSoatSheetGid || 0}`,
        message: `Ngày ${ngayVN} sạch 100%: không có BK sai tuyến, OFF sai lịch hay BK quá giờ chưa quét!`
      };
    }

    // 1. Ghi vào tab riêng DOI_SOAT_OFF_BK (chuyên dùng báo cáo hằng ngày)
    const tabRes = await upsertRowsVaoTabDoiSoatOffBk(doiSoatRows);

    // 2. Đồng bộ luôn vào Sheet1 (Kho Lịch sử Vi phạm tổng hợp) để lọc chéo với mọi vi phạm khác
    const colMRes = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      range: `'${VI_PHAM_SHEET_TAB}'!M2:M`
    }).catch(() => ({ data: { values: [] } }));
    const existingKeys = colMRes.data.values || [];
    const keyToRowNum = new Map();
    existingKeys.forEach((r, idx) => {
      const k = String(r[0] || '').trim();
      if (k) keyToRowNum.set(k, idx + 2);
    });

    const s1Updates = [];
    const s1Appends = [];
    doiSoatRows.forEach(item => {
      const mucDo = item.loai === 'BK chưa quét' ? '⚠️ Cao' : '🚨 Rất cao';
      const detailFull = item.loai === 'BK sai tuyến >85%'
        ? `Xếp tuyến: ${item.quan} • ${item.chiTiet} (${item.tyLeOh})`
        : item.chiTiet;
      const val15 = [
        ngayVN,
        gioChot,
        item.loai,
        item.id,
        item.name,
        item.ca,
        item.quan,
        item.soLuong,
        item.tongDon,
        detailFull,
        mucDo,
        String(nguonLuu || 'Thủ công').trim(),
        item.dedupKey,
        item.maDonStr,
        item.tyLeOh
      ];
      const hitRow = keyToRowNum.get(item.dedupKey);
      if (hitRow) s1Updates.push({ range: `'${VI_PHAM_SHEET_TAB}'!A${hitRow}:O${hitRow}`, values: [val15] });
      else s1Appends.push(val15);
    });

    const s1Ops = [];
    if (s1Updates.length > 0) {
      s1Ops.push(sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        requestBody: { valueInputOption: 'RAW', data: s1Updates }
      }));
    }
    if (s1Appends.length > 0) {
      s1Ops.push(sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        range: `'${VI_PHAM_SHEET_TAB}'!A:O`,
        valueInputOption: 'RAW',
        requestBody: { values: s1Appends }
      }));
    }
    await Promise.all(s1Ops);

    cachedViPhamHistoryPack = null;
    lastViPhamHistoryTime = 0;

    const bkWrongCnt = doiSoatRows.filter(x => x.loai === 'BK sai tuyến >85%').length;
    const offCnt = doiSoatRows.filter(x => x.loai === 'OFF sai lịch').length;
    const bkNoScanCnt = doiSoatRows.filter(x => x.loai === 'BK chưa quét').length;

    return {
      success: true,
      inserted: tabRes.inserted,
      updated: tabRes.updated,
      totalSaved: doiSoatRows.length,
      bkWrongCnt,
      offCnt,
      bkNoScanCnt,
      ngayVN,
      gioChot,
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_VI_PHAM_ID}/edit#gid=${doiSoatSheetGid || 0}`,
      message: `Đã lưu báo cáo Đối soát ngày ${ngayVN} (${bkWrongCnt} BK sai tuyến • ${offCnt} OFF sai lịch • ${bkNoScanCnt} BK chưa quét) lên tab DOI_SOAT_OFF_BK & Kho Vi Phạm!`
    };
  });
}

async function damBaoSheetViPhamHeaders() {
  if (daDamBaoHeaderViPham) return;
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      range: `'${VI_PHAM_SHEET_TAB}'!A1:O1`
    });
    const row1 = (res.data.values && res.data.values[0]) || [];
    if (!row1[0] || !row1[12] || !row1[13] || !row1[14]) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        range: `'${VI_PHAM_SHEET_TAB}'!A1:O1`,
        valueInputOption: 'RAW',
        requestBody: { values: [VI_PHAM_HEADERS] }
      });
    }
    daDamBaoHeaderViPham = true;
  } catch (err) {
    console.warn('Không thể khởi tạo header Sheet DATA LƯU BÁO CÁO:', err.message);
  }
}

function catChuoiAnToanSheetCell(str, maxLen = 44000) {
  const s = String(str || '').trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen - 25) + ' ... (đã rút gọn)';
}

function dongGoiMaDonVaChiTietViPham(orders, loai) {
  const seen = new Set();
  const uniqueOrders = [];
  (orders || []).forEach(o => {
    const sid = String(o?.shipmentId || '').trim();
    if (!sid || seen.has(sid)) return;
    seen.add(sid);
    uniqueOrders.push(o);
  });
  if (uniqueOrders.length === 0) return { maDonStr: '', chiTietDonStr: '' };

  const maDonStr = catChuoiAnToanSheetCell(uniqueOrders.map(o => o.shipmentId).join(', '), 44000);
  if (loai === 'On-Hold nhiều') {
    const reasonCounts = new Map();
    const perOrderParts = [];
    uniqueOrders.forEach(o => {
      const rs = String(o.onHoldReason || '').trim();
      const cleanRs = (rs && rs !== '—' && !/^\d{4}-\d{2}-\d{2}/.test(rs)) ? rs : 'Chưa rõ lý do';
      reasonCounts.set(cleanRs, (reasonCounts.get(cleanRs) || 0) + 1);
      perOrderParts.push(`${o.shipmentId}: ${cleanRs}`);
    });
    const summaryReason = Array.from(reasonCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([rs, cnt]) => `${rs} (${cnt})`)
      .join(' • ');
    const chiTietDonStr = catChuoiAnToanSheetCell(`${summaryReason} | ${perOrderParts.join('; ')}`, 44000);
    return { maDonStr, chiTietDonStr };
  }
  if (loai === 'Quét ngoài kho') {
    const parts = uniqueOrders.map(o => `${o.shipmentId}${o.scanTimeOnly ? ` (${o.scanTimeOnly})` : (o.deliveringTime ? ` (${o.deliveringTime})` : '')}`);
    return { maDonStr, chiTietDonStr: catChuoiAnToanSheetCell(parts.join('; '), 44000) };
  }
  const parts = uniqueOrders.map(o => `${o.shipmentId}${o.rawStatus ? ` (${o.rawStatus})` : ''}`);
  return { maDonStr, chiTietDonStr: catChuoiAnToanSheetCell(parts.join('; '), 44000) };
}

async function luuDuLieuViPhamLenSheet(nguonLuu = 'Auto') {
  return withWriteLock('VI_PHAM_ARCHIVE', async () => {
    await damBaoSheetViPhamHeaders();
    // Bảo đảm đã có dữ liệu Performance Live & Đối soát bất thường mới nhất (đã nạp kèm cachedPerfOrdersByRider, cachedNgoaiKhoOrders, cachedCrossAreaOrders, LỊCH SỬ ONHOLD cột F)
    if (!lastValidPerformanceResponse || (Date.now() - lastPerfComputeTime > 90000)) {
      await runPerformanceDataComputeJob().catch(() => null);
    }
    const perf = lastValidPerformanceResponse;
    if (!perf) {
      return { success: false, message: 'Chưa có dữ liệu Performance Live hôm nay để lưu!' };
    }
    const anom = await computeOpsAnomaliesData(false).catch(() => null);

    // Dùng giờ VN thực tế (KHÔNG dùng getTodayVNDateObj vốn bị setHours(0,0,0,0)!)
    const vnNow = getNowVNParts();
    const { ngayVN, isoDay, gioChot } = vnNow;

    // Lập index tra cứu nhanh mã đơn vi phạm theo Mã Rider & Tên Rider
    const matchOrderRider = (o, rId, rName) => {
      const idStr = String(rId || '').trim();
      if (idStr && /^\d{4,10}$/.test(idStr) && String(o?.driverId || '').trim() === idStr) return true;
      const nkTarget = boDauChuanServer(rName);
      return Boolean(nkTarget && boDauChuanServer(o?.driverName) === nkTarget);
    };

    const cb = perf.canhBaoVanHanh || {};
    const rowsToSave = [];
    const seenKeys = new Set();
    const pushItem = (loai, rId, rName, ca, quan, soLuong, tongDon, chiTiet, mucDo, maDonStr = '', chiTietDonStr = '') => {
      const idKey = String(rId || rName || '').trim();
      if (!idKey || Number(soLuong || 0) <= 0) return;
      const dedupKey = `${isoDay}|${loai}|${idKey}`;
      if (seenKeys.has(dedupKey)) return;
      seenKeys.add(dedupKey);
      rowsToSave.push({
        dedupKey,
        values: [
          ngayVN,
          gioChot,
          loai,
          String(rId || '').trim(),
          String(rName || '').normalize('NFC').trim(),
          String(ca || '—').trim(),
          String(quan || '—').trim(),
          Number(soLuong || 0),
          Number(tongDon || 0),
          String(chiTiet || '—').trim(),
          String(mucDo || '—').trim(),
          String(nguonLuu || 'Auto').trim(),
          dedupKey,
          String(maDonStr || '').trim(),
          String(chiTietDonStr || '').trim()
        ]
      });
    };

    // 1. Quét ngoài kho — ĐỐI SOÁT LOG LMHub_Delivery_transfer TỪ SPX (chỉ ghi nhận đơn KHÔNG có LMHub_Delivery_transfer!)
    const allSuspectedNkIds = (cachedNgoaiKhoOrders || []).map(o => String(o.shipmentId || '').trim()).filter(Boolean);
    const uncachedNkIds = allSuspectedNkIds.filter(id => !ngoaiKhoTransferCache.has(id));
    if (uncachedNkIds.length > 0 && uncachedNkIds.length <= 250) {
      try {
        const chk = await spxCrawler.checkDeliveryTransferForOrders(sheets, SPREADSHEET_DOI_DES_ID, uncachedNkIds, { concurrency: 4 });
        Object.entries(chk.results || {}).forEach(([sid, info]) => {
          if (info && info.hasDeliveryTransfer !== null) ngoaiKhoTransferCache.set(sid, info);
        });
      } catch (e) {
        console.warn('[ViPham Save] Không check được LMHub_Delivery_transfer (dùng cache/raw):', e.message);
      }
    }

    const nkAll = (cb.ngoaiKho?.allList && cb.ngoaiKho.allList.length > 0) ? cb.ngoaiKho.allList : [];
    const nkTop = cb.ngoaiKho?.top20List || [];
    const confirmedIssuesToUpsert = [];
    [...nkTop, ...nkAll].forEach(r => {
      const matchedOrders = (cachedNgoaiKhoOrders || []).filter(o => matchOrderRider(o, r.id, r.name));
      // Lọc bỏ mọi đơn có log LMHub_Delivery_transfer (hợp lệ!)
      const validTransferOrders = matchedOrders.filter(o => ngoaiKhoTransferCache.get(String(o.shipmentId || '').trim())?.hasDeliveryTransfer === true);
      const nonTransferOrders = matchedOrders.filter(o => ngoaiKhoTransferCache.get(String(o.shipmentId || '').trim())?.hasDeliveryTransfer !== true);
      const confirmedNoTransfer = nonTransferOrders.filter(o => ngoaiKhoTransferCache.get(String(o.shipmentId || '').trim())?.hasDeliveryTransfer === false);

      if (matchedOrders.length > 0 && nonTransferOrders.length === 0) {
        // 100% đơn của Rider này đều có LMHub_Delivery_transfer -> KHÔNG ghi nhận vi phạm!
        return;
      }
      const effectiveCount = matchedOrders.length > 0 ? nonTransferOrders.length : r.soDonNgoaiKho;
      const transferNote = confirmedNoTransfer.length > 0
        ? ` • Đã chốt SPX: ${confirmedNoTransfer.length} đơn KHÔNG có LMHub_Delivery_transfer${validTransferOrders.length > 0 ? ` (đã loại ${validTransferOrders.length} đơn chuyển)` : ''}`
        : '';
      const detail = `${r.tyLeStr || '—'}${r.gioQuetMuonNhat ? ` • Muộn nhất ${r.gioQuetMuonNhat}` : ''}${r.cotRule ? ` (${r.cotRule})` : ''}${transferNote}`;
      const { maDonStr, chiTietDonStr } = dongGoiMaDonVaChiTietViPham(nonTransferOrders, 'Quét ngoài kho');
      pushItem('Quét ngoài kho', r.id || r.name, r.name, r.ca, r.quanGiao, effectiveCount, r.tongDon, detail, r.mucDo || '⚠️ Cao', maDonStr, chiTietDonStr);

      if (confirmedNoTransfer.length > 0 && r.id) {
        confirmedIssuesToUpsert.push({
          ngay: ngayVN,
          gioTao: gioChot,
          loaiIssue: 'Quét ngoài kho',
          riderId: String(r.id).trim(),
          riderName: String(r.name || '').normalize('NFC').trim(),
          ca: String(r.ca || '—').trim(),
          quan: String(r.quanGiao || '—').trim(),
          soDon: confirmedNoTransfer.length,
          maDonStr: confirmedNoTransfer.map(o => o.shipmentId).join(', '),
          chiTiet: `Không có log LMHub_Delivery_transfer (${confirmedNoTransfer.map(o => `${o.shipmentId}${o.scanTimeOnly ? ' @' + o.scanTimeOnly : ''}`).join('; ')})`,
          alertRider: true,
          dedupKey: `${isoDay}|Quét ngoài kho|${String(r.id).trim()}`
        });
      }
    });

    // 1B. Quét trễ COT (ở lại kho trễ: COT 1 13h30–13h45 • COT 2 17h30–17h45 — tách riêng khỏi Quét ngoài kho!)
    (cb.treCot?.list || []).forEach(r => {
      const matchedOrders = (cachedTreCotOrders || []).filter(o => matchOrderRider(o, r.id, r.name));
      const detail = `${r.tyLeStr || '—'}${r.gioQuetMuonNhat ? ` • Muộn nhất ${r.gioQuetMuonNhat}` : ''}${r.cotRule ? ` (${r.cotRule})` : ''}`;
      const { maDonStr, chiTietDonStr } = dongGoiMaDonVaChiTietViPham(matchedOrders, 'Quét ngoài kho');
      pushItem('Quét trễ COT', r.id || r.name, r.name, r.ca, r.quanGiao, r.soDonTreCot, r.tongDon, detail, r.mucDo || '🟡 Trung bình', maDonStr, chiTietDonStr);
    });

    // 2. Rider khác khu vực quét hàng (lưu cứng toàn bộ mã đơn quét chéo KV)
    (cb.khacKhuVuc?.list || []).forEach(r => {
      const matchedOrders = (cachedCrossAreaOrders || []).filter(o => matchOrderRider(o, r.id, r.name));
      const { maDonStr, chiTietDonStr } = dongGoiMaDonVaChiTietViPham(matchedOrders, 'Rider khác khu vực');
      pushItem('Rider khác khu vực', r.id || r.name, r.name, 'Khác KV', 'Ngoài KV2', r.soDonQuet, r.soDonQuet, r.trangThai || 'Ngoài TỔNG QUAN RD KV2', '🚨 Rất cao', maDonStr, chiTietDonStr);
    });

    // 3. On-Hold nhiều (lưu cứng toàn bộ mã đơn OH + Lý do OH chuẩn cột F từ LỊCH SỬ ONHOLD)
    (cb.onHoldNhieu?.list || []).forEach(r => {
      if ((r.onHold || 0) < 3 && r.levelKey === 'THAP') return;
      const detail = `Đạt ${r.rateStr || '—'} (${r.delivered || 0}/${r.assigned || 0} đơn)`;
      const rIdStr = String(r.id || '').trim();
      let ohOrders = (rIdStr && cachedPerfOrdersByRider[rIdStr] ? cachedPerfOrdersByRider[rIdStr] : [])
        .filter(o => o.statusBucket === 'ON_HOLD');
      if (ohOrders.length === 0) {
        ohOrders = (cachedTodayOnHoldOrders || []).filter(o => matchOrderRider(o, r.id, r.name));
      }
      const { maDonStr, chiTietDonStr } = dongGoiMaDonVaChiTietViPham(ohOrders, 'On-Hold nhiều');
      pushItem('On-Hold nhiều', r.id || r.name, r.name, r.ca, r.quanGiao, r.onHold, r.assigned, detail, r.mucDo || '🟡 Trung bình', maDonStr, chiTietDonStr);
    });

    // 4. Đối soát OFF sai lịch (Lịch OFF vẫn quét), BK quét sai tuyến >85% & BK quá giờ chưa quét
    let doiSoatDailyRowsForTab = [];
    if (anom && !anom.isPerfDateMismatch) {
      doiSoatDailyRowsForTab = buildDoiSoatDailyRowsFromAnom(anom, nguonLuu, gioChot);

      (anom.bkWrongRouteAlerts || []).forEach(b => {
        const routesStr = (b.assignedRoutes || []).join(', ') || b.assignedRoutesText || '—';
        const actualStr = b.actualAreasSummary || b.scannedWardsText || 'Khác tuyến được xếp';
        const orderIdsStr = catChuoiAnToanSheetCell(Array.isArray(b.wrongOrderIds) ? b.wrongOrderIds.join(', ') : '', 44000);
        const detailBk = `Xếp tuyến: ${routesStr} • Quét thực tế: ${actualStr} (${b.wrongPct || 0}% • ${b.wrongCount || 0}/${b.totalScanned || b.totalOrders || 0} đơn)`;
        pushItem('BK sai tuyến >85%', b.id, b.name, b.ca, b.quanGiao || routesStr, b.wrongCount || 0, b.totalScanned || b.totalOrders || 0, detailBk, '🚨 Rất cao', orderIdsStr, `${b.wrongPct || 0}% sai tuyến (${actualStr})`);
        if (b.id) {
          confirmedIssuesToUpsert.push({
            ngay: ngayVN,
            gioTao: gioChot,
            loaiIssue: 'BK sai tuyến >85%',
            riderId: String(b.id).trim(),
            riderName: String(b.name || '').normalize('NFC').trim(),
            ca: String(b.ca || '—').trim(),
            quan: String(b.quanGiao || routesStr || '—').trim(),
            soDon: Number(b.wrongCount || 0),
            maDonStr: orderIdsStr.slice(0, 400),
            chiTiet: detailBk,
            alertRider: false,
            dedupKey: `${isoDay}|BK sai tuyến >85%|${String(b.id).trim()}`
          });
        }
      });

      (anom.offButScanned || []).forEach(r => {
        const rawOrders = (r.id && cachedPerfOrdersByRider[String(r.id).trim()]) || [];
        const scannedOrders = rawOrders.filter(o => !o.scanDateDDMM || o.scanDateDDMM === anom.targetDDMM);
        const { maDonStr, chiTietDonStr } = dongGoiMaDonVaChiTietViPham(scannedOrders, 'OFF sai lịch');
        const detailOff = `Lịch ${r.offType || 'OFF'} nhưng phát sinh quét ${r.assigned} đơn (OH: ${r.onHold || 0}) — OFF sai lịch`;
        pushItem('OFF sai lịch', r.id, r.name, r.ca, r.quanGiao, r.assigned, r.assigned, detailOff, '🚨 Rất cao', maDonStr, chiTietDonStr);
        if (r.id) {
          confirmedIssuesToUpsert.push({
            ngay: ngayVN,
            gioTao: gioChot,
            loaiIssue: 'OFF sai lịch',
            riderId: String(r.id).trim(),
            riderName: String(r.name || '').normalize('NFC').trim(),
            ca: String(r.ca || '—').trim(),
            quan: String(r.quanGiao || '—').trim(),
            soDon: Number(r.assigned || 0),
            maDonStr: maDonStr.slice(0, 400),
            chiTiet: detailOff,
            alertRider: false,
            dedupKey: `${isoDay}|OFF sai lịch|${String(r.id).trim()}`
          });
        }
      });
      (anom.bkAssignedNoScan || []).filter(b => b.isPastThreshold).forEach(b => {
        const routesStr = (b.routes || []).join(', ');
        pushItem('BK chưa quét', b.id, b.name, b.ca, 'Backup (BK)', b.routeCount || 1, 0, `Tuyến: ${routesStr} • ${b.thresholdLabel}`, '⚠️ Cao', routesStr, b.thresholdLabel || '');
      });
    }

    if (rowsToSave.length === 0) {
      return { success: true, inserted: 0, updated: 0, totalSaved: 0, ngayVN, gioChot, message: 'Hôm nay chưa có bản ghi vi phạm nào cần lưu!' };
    }

    // Đọc cột M (DedupKey) hiện có để UPSERT trong ngày (không tạo dòng trùng khi lưu nhiều lần cùng ngày!)
    const colMRes = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      range: `'${VI_PHAM_SHEET_TAB}'!M2:M`
    }).catch(() => ({ data: { values: [] } }));
    const existingKeys = colMRes.data.values || [];
    const keyToRowNum = new Map();
    existingKeys.forEach((r, idx) => {
      const k = String(r[0] || '').trim();
      if (k) keyToRowNum.set(k, idx + 2);
    });

    const updates = [];
    const appends = [];
    rowsToSave.forEach(item => {
      const hitRow = keyToRowNum.get(item.dedupKey);
      if (hitRow) {
        updates.push({ range: `'${VI_PHAM_SHEET_TAB}'!A${hitRow}:O${hitRow}`, values: [item.values] });
      } else {
        appends.push(item.values);
      }
    });

    const ops = [];
    if (updates.length > 0) {
      ops.push(sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        requestBody: { valueInputOption: 'RAW', data: updates }
      }));
    }
    if (appends.length > 0) {
      ops.push(sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        range: `'${VI_PHAM_SHEET_TAB}'!A:O`,
        valueInputOption: 'RAW',
        requestBody: { values: appends }
      }));
    }
    await Promise.all(ops);

    if (doiSoatDailyRowsForTab.length > 0) {
      try {
        await upsertRowsVaoTabDoiSoatOffBk(doiSoatDailyRowsForTab);
      } catch (e) {
        console.warn('[ViPham Save] Lỗi đồng bộ tab DOI_SOAT_OFF_BK:', e.message);
      }
    }

    if (confirmedIssuesToUpsert.length > 0) {
      try {
        await upsertRiderIssuesBatch(confirmedIssuesToUpsert, nguonLuu);
      } catch (e) {
        console.warn('[ViPham Save] Lỗi đồng bộ tab XU_LY_ISSUE_RIDER:', e.message);
      }
    }

    cachedViPhamHistoryPack = null;
    lastViPhamHistoryTime = 0;

    return {
      success: true,
      inserted: appends.length,
      updated: updates.length,
      totalSaved: rowsToSave.length,
      ngayVN,
      gioChot,
      message: `Đã lưu cố định ${rowsToSave.length} mục vi phạm kèm mã đơn lúc ${gioChot} ngày ${ngayVN} (thêm mới ${appends.length}, cập nhật ${updates.length}) vào Sheet DATA LƯU BÁO CÁO!`
    };
  });
}

app.post('/api/vi-pham-history/save', requireStaff, async (req, res) => {
  try {
    const fteName = layTenFteTuSession(req, req.body?.nguoiLuu);
    const scope = String(req.body?.scope || '').trim().toUpperCase();
    const targetDate = String(req.body?.targetDate || '').trim();
    const out = (scope === 'ANOMALIES' || targetDate)
      ? await luuBaoCaoDoiSoatOffBkLenSheet(`Thủ công (${fteName})`, targetDate)
      : await luuDuLieuViPhamLenSheet(`Thủ công (${fteName})`);
    res.json(out);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Lỗi lưu Sheet vi phạm: ' + err.message });
  }
});

app.post('/api/ops-anomalies/save', requireStaff, async (req, res) => {
  try {
    const fteName = layTenFteTuSession(req, req.body?.nguoiLuu);
    const targetDate = String(req.body?.targetDate || '').trim();
    const out = await luuBaoCaoDoiSoatOffBkLenSheet(`Thủ công (${fteName})`, targetDate);
    res.json(out);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Lỗi lưu báo cáo Đối soát OFF/BK: ' + err.message });
  }
});

function runDoiSoatHistoryFetchJob() {
  return (async () => {
    await damBaoTabDoiSoatOffBk();
    const resSheet = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      range: `'${DOI_SOAT_SHEET_TAB}'!A2:N`
    }).catch(() => ({ data: { values: [] } }));
    const rawRows = resSheet.data.values || [];
    const items = [];
    const dateSet = new Set();
    rawRows.forEach((r, idx) => {
      const ngay = cleanZeroVal(r[0]);
      const loai = cleanZeroVal(r[2]);
      const rId = cleanZeroVal(r[3]);
      const rName = cleanZeroVal(r[4]);
      if (!ngay || !loai || (!rId && !rName)) return;
      const iso = chuanHoaNgayIso(ngay);
      if (iso) dateSet.add(iso);
      const maDonStr = cleanZeroVal(r[11]);
      const maDonList = maDonStr ? maDonStr.split(/[\s,;\n]+/).map(s => s.trim()).filter(Boolean) : [];
      items.push({
        rowNum: idx + 2,
        ngay,
        iso,
        gioChot: cleanZeroVal(r[1]),
        loai,
        id: rId,
        name: rName || rId,
        ca: cleanZeroVal(r[5]) || '—',
        tuyenQuan: cleanZeroVal(r[6]) || '—',
        chiTiet: cleanZeroVal(r[7]) || '—',
        soLuong: parseIntSheetNum(r[8]),
        tongDon: parseIntSheetNum(r[9]),
        tyLeOh: cleanZeroVal(r[10]) || '—',
        maDonStr,
        maDonList,
        nguonLuu: cleanZeroVal(r[12]) || 'Auto'
      });
    });
    items.sort((a, b) => (b.iso || '').localeCompare(a.iso || '') || b.soLuong - a.soLuong);
    const payload = {
      success: true,
      tabName: DOI_SOAT_SHEET_TAB,
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_VI_PHAM_ID}/edit#gid=${doiSoatSheetGid || 0}`,
      totalRecords: items.length,
      availableDates: Array.from(dateSet).sort((a, b) => b.localeCompare(a)),
      autoSaveStatus: getViPhamAutoSaveStatusPayload(),
      items
    };
    const pack = buildJsonPack(payload);
    cachedDoiSoatHistoryPack = pack;
    lastDoiSoatHistoryTime = Date.now();
    return pack;
  })().finally(() => {
    doiSoatHistoryInFlight = null;
  });
}

app.get('/api/ops-anomalies/history', requireMenuView('performance'), async (req, res) => {
  try {
    const force = req.query.force === '1';
    const age = Date.now() - lastDoiSoatHistoryTime;
    if (!force && cachedDoiSoatHistoryPack && age < 180000) {
      if (age >= 45000 && !doiSoatHistoryInFlight) {
        doiSoatHistoryInFlight = runDoiSoatHistoryFetchJob().catch(() => null);
      }
      return res.json({ ...(cachedDoiSoatHistoryPack.data || {}), autoSaveStatus: getViPhamAutoSaveStatusPayload() });
    }
    if (!force && doiSoatHistoryInFlight) {
      const p = await doiSoatHistoryInFlight;
      if (p) return sendJsonPack(req, res, p);
    }
    const job = runDoiSoatHistoryFetchJob();
    doiSoatHistoryInFlight = job;
    const pack = await job;
    return sendJsonPack(req, res, pack);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Lỗi đọc lịch sử báo cáo Đối soát OFF/BK: ' + err.message });
  }
});

function runViPhamHistoryFetchJob() {
  return (async () => {
    await damBaoSheetViPhamHeaders();
    const resSheet = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      range: `'${VI_PHAM_SHEET_TAB}'!A2:O`
    });
    const rawRows = resSheet.data.values || [];
    const items = [];
    const dateSet = new Set();
    const monthSet = new Set();

    rawRows.forEach((r, idx) => {
      const ngay = cleanZeroVal(r[0]);
      const loai = cleanZeroVal(r[2]);
      const rName = cleanZeroVal(r[4]);
      const rId = cleanZeroVal(r[3]);
      if (!ngay || !loai || (!rId && !rName)) return;
      const iso = chuanHoaNgayIso(ngay);
      const mParts = ngay.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
      const monthKey = mParts ? `${String(mParts[2]).padStart(2, '0')}/${mParts[3].length === 2 ? '20' + mParts[3] : mParts[3]}` : '';
      if (iso) dateSet.add(iso);
      if (monthKey) monthSet.add(monthKey);
      const mucDo = cleanZeroVal(r[10]) || '—';
      const maDonStr = cleanZeroVal(r[13]);
      const maDonList = maDonStr ? maDonStr.split(/[\s,;\n]+/).map(s => s.trim()).filter(Boolean) : [];
      const lyDoDonStr = cleanZeroVal(r[14]);
      items.push({
        rowNum: idx + 2,
        ngay,
        iso,
        monthKey,
        gioChot: cleanZeroVal(r[1]),
        loai,
        id: rId,
        name: rName || rId,
        ca: cleanZeroVal(r[5]) || '—',
        quan: chuanHoaQuanPerf(r[6]),
        soLuong: parseIntSheetNum(r[7]),
        tongDon: parseIntSheetNum(r[8]),
        chiTiet: cleanZeroVal(r[9]) || '—',
        mucDo,
        levelKey: phanLoaiMucDoCanhBaoKey(mucDo),
        nguonLuu: cleanZeroVal(r[11]) || 'Auto',
        maDonStr,
        maDonList,
        lyDoDonStr
      });
    });

    items.sort((a, b) => (b.iso || '').localeCompare(a.iso || '') || b.soLuong - a.soLuong);
    const payload = {
      success: true,
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_VI_PHAM_ID}/edit?gid=0#gid=0`,
      totalRecords: items.length,
      availableDates: Array.from(dateSet).sort((a, b) => b.localeCompare(a)),
      availableMonths: Array.from(monthSet).sort((a, b) => {
        const [m1, y1] = a.split('/').map(Number);
        const [m2, y2] = b.split('/').map(Number);
        return (y2 - y1) || (m2 - m1);
      }),
      autoSaveStatus: getViPhamAutoSaveStatusPayload(),
      items
    };
    const pack = buildJsonPack(payload);
    cachedViPhamHistoryPack = pack;
    lastViPhamHistoryTime = Date.now();
    return pack;
  })().finally(() => {
    viPhamHistoryInFlight = null;
  });
}

app.get('/api/vi-pham-history', requireMenuView('performance'), async (req, res) => {
  try {
    const force = req.query.force === '1';
    const age = Date.now() - lastViPhamHistoryTime;
    if (!force && cachedViPhamHistoryPack && age < 300000) {
      if (age >= 60000 && !viPhamHistoryInFlight) {
        viPhamHistoryInFlight = runViPhamHistoryFetchJob().catch(() => null);
      }
      // Luôn trả trạng thái giờ VN & autoSaveStatus mới nhất
      const freshData = { ...(cachedViPhamHistoryPack.data || {}), autoSaveStatus: getViPhamAutoSaveStatusPayload() };
      return res.json(freshData);
    }
    if (!force && viPhamHistoryInFlight) {
      const p = await viPhamHistoryInFlight;
      if (p) return sendJsonPack(req, res, p);
    }
    const job = runViPhamHistoryFetchJob();
    viPhamHistoryInFlight = job;
    const pack = await job;
    return sendJsonPack(req, res, pack);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Lỗi đọc lịch sử vi phạm: ' + err.message });
  }
});

// Tự động chốt lưu cố định vi phạm lên Sheet DATA LƯU BÁO CÁO 3 mốc/ngày (14h00 COT1 • 18h30 COT2 • 22h45 Chốt ngày)
// ĐÃ SỬA LỖI CHÍ MẠNG: Dùng getNowVNParts() (giờ VN thật) + cơ chế catch-up (không bao giờ lỡ mốc nếu Render vừa khởi động lại!)
async function kiemTraVaChayAutoLuuViPham() {
  try {
    if (process.env.SKIP_WARMUP === '1') return;
    const vn = getNowVNParts();
    const curMins = vn.hour * 60 + vn.minute;

    // Xác định mốc hiện hành trong ngày (catch-up cả khung giờ thay vì cửa sổ 3 phút dễ lỡ khi restart!)
    let slot = '';
    let label = '';
    if (curMins >= 22 * 60 + 45) { slot = '2245'; label = 'Auto 22h45 (Chốt cuối ngày)'; }
    else if (curMins >= 18 * 60 + 30) { slot = '1830'; label = 'Auto 18h30 (Chốt COT 2)'; }
    else if (curMins >= 14 * 60) { slot = '1400'; label = 'Auto 14h00 (Chốt COT 1)'; }
    if (!slot) return;

    if (!autoArchiveViPhamTracker.completedSlotsByDay.has(vn.isoDay)) {
      autoArchiveViPhamTracker.completedSlotsByDay.clear();
      autoArchiveViPhamTracker.completedSlotsByDay.set(vn.isoDay, new Set());
    }
    const doneSet = autoArchiveViPhamTracker.completedSlotsByDay.get(vn.isoDay);

    // Sau khi boot/restart, kiểm tra 1 lần trên Sheet1 xem mốc hôm nay đã chạy Auto chưa để không chạy lặp
    if (autoArchiveViPhamTracker.hydratedFromSheetDay !== vn.isoDay) {
      autoArchiveViPhamTracker.hydratedFromSheetDay = vn.isoDay;
      try {
        const resCheck = await sheets.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_VI_PHAM_ID,
          range: `'${VI_PHAM_SHEET_TAB}'!A2:L`
        });
        (resCheck.data.values || []).forEach(r => {
          if (cleanZeroVal(r[0]) !== vn.ngayVN) return;
          const src = cleanZeroVal(r[11]);
          if (src.includes('Auto 14h00')) doneSet.add('1400');
          if (src.includes('Auto 18h30')) doneSet.add('1830');
          if (src.includes('Auto 22h45')) doneSet.add('2245');
        });
      } catch (e) {}
    }

    if (doneSet.has(slot)) return;
    autoArchiveViPhamTracker.retryBySlot = autoArchiveViPhamTracker.retryBySlot || {};
    const retryKey = `${vn.isoDay}_${slot}`;
    if ((autoArchiveViPhamTracker.retryBySlot[retryKey] || 0) >= 3) return;
    if (autoArchiveViPhamTracker.inFlight) return;

    autoArchiveViPhamTracker.inFlight = true;
    try {
      const result = await luuDuLieuViPhamLenSheet(label);
      autoArchiveViPhamTracker.lastAutoSaveAt = `${vn.gioChot} ${vn.ngayVN}`;
      autoArchiveViPhamTracker.lastAutoSaveLabel = label;
      autoArchiveViPhamTracker.lastAutoSaveMsg = result.message || 'OK';
      autoArchiveViPhamTracker.lastError = result.success ? '' : (result.message || 'Lỗi không xác định');
      if (result.success) {
        doneSet.add(slot);
      } else {
        autoArchiveViPhamTracker.retryBySlot[retryKey] = (autoArchiveViPhamTracker.retryBySlot[retryKey] || 0) + 1;
      }
      console.log(`[Auto-Lưu Vi Phạm] ${label} (${vn.gioChot}):`, result.message);
    } finally {
      autoArchiveViPhamTracker.inFlight = false;
    }
  } catch (e) {
    autoArchiveViPhamTracker.lastError = e.message;
    console.warn('[Auto-Lưu Vi Phạm] Lỗi:', e.message);
  }
}

const autoArchiveViPhamInterval = setInterval(kiemTraVaChayAutoLuuViPham, 60000);
autoArchiveViPhamInterval.unref();
if (process.env.SKIP_WARMUP !== '1') {
  const initAutoCheck = setTimeout(kiemTraVaChayAutoLuuViPham, 20000);
  initAutoCheck.unref();
}


// ================= HỆ THỐNG GIỮ HÀNG QUA ĐÊM 22H (DATA GHQĐ — GID=466848728) + RECHECK + NOTE FTE =================
const GID_DATA_GHQD = 466848728;
let cachedGhqdTabInfo = null;
let cachedGhqdListPack = null;
let lastGhqdListTs = 0;

const ghqdAutoTracker = {
  lastExportDay: '',
  lastExportAt: '',
  lastExportMsg: '',
  lastRecheckSlotsByDay: new Map(),
  lastError: ''
};

const pendingRemindPushTracker = {
  sentKeys: new Set() // YYYY-MM-DD|COT1 hoặc COT2
};

const weeklyOffRemindTracker = {
  sentKeys: new Set() // YYYY-MM-DD|SLOT
};

async function layThongTinTabGhqd() {
  if (cachedGhqdTabInfo) return cachedGhqdTabInfo;
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_DOI_DES_ID,
    fields: 'sheets.properties(title,sheetId)'
  });
  const list = meta.data.sheets || [];
  let found = list.find(s => s.properties.sheetId === GID_DATA_GHQD)
    || list.find(s => String(s.properties.title || '').trim().toUpperCase() === 'DATA GHQĐ');
  if (!found) {
    const created = await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: 'DATA GHQĐ', gridProperties: { rowCount: 3000, columnCount: 22 } } } }] }
    });
    const prop = created.data.replies?.[0]?.addSheet?.properties;
    cachedGhqdTabInfo = { title: prop?.title || 'DATA GHQĐ', sheetId: prop?.sheetId };
  } else {
    cachedGhqdTabInfo = { title: found.properties.title, sheetId: found.properties.sheetId };
  }
  return cachedGhqdTabInfo;
}

function laZoneKv2Ghqd(zoneId) {
  return /^Z2\./i.test(String(zoneId || '').trim());
}

async function docDanhSachGhqdTuSheet() {
  const { title } = await layThongTinTabGhqd();
  const resSheet = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_DOI_DES_ID,
    range: `'${title}'!A1:U`
  });
  const raw = resSheet.data.values || [];
  const items = [];
  const datesSet = new Set();
  for (let i = 1; i < raw.length; i++) {
    const r = raw[i] || [];
    const orderId = String(r[0] || '').trim().toUpperCase();
    if (!orderId) continue;
    const ngayChot = String(r[13] || '').trim();
    if (ngayChot) datesSet.add(ngayChot);
    const status22h = String(r[12] || '').trim();
    const recheckStatus = String(r[14] || '').trim();
    const recheckResult = String(r[15] || '').trim();
    const stillGhqd = recheckResult
      ? !recheckResult.includes('✅')
      : true;
    const rawReason = String(r[10] || '').trim();
    const decReason = spxCrawler.decodeOnHoldReasonVN(rawReason);
    items.push({
      rowIndex: i + 1,
      orderId,
      zoneId: String(r[1] || '').trim(),
      isKv2: laZoneKv2Ghqd(r[1]),
      wardName: String(r[2] || '').trim(),
      locationType: String(r[3] || '').trim(),
      driverId: String(r[4] || '').trim(),
      driverName: String(r[5] || '').trim(),
      currentStation: String(r[6] || '').trim(),
      receivedTime: String(r[7] || '').trim(),
      deliveringTime: String(r[8] || '').trim(),
      onHoldTime: String(r[9] || '').trim(),
      onHoldReason: decReason.display || rawReason,
      onHoldReasonCode: decReason.code || '',
      onHoldReasonText: decReason.text || rawReason,
      onHoldReasonDisplay: decReason.display || rawReason,
      highValue: String(r[11] || 'NO').trim().toUpperCase(),
      status22h,
      ngayChot,
      recheckStatus,
      recheckResult,
      recheckTime: String(r[16] || '').trim(),
      stillGhqd,
      noteFte: String(r[17] || '').trim(),
      noteBy: String(r[18] || '').trim(),
      riderExplain: String(r[19] || '').trim(),
      riderExplainAt: String(r[20] || '').trim()
    });
  }
  const availableDates = Array.from(datesSet).sort((a, b) => {
    const toKey = (s) => {
      const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s;
    };
    return toKey(b).localeCompare(toKey(a));
  });
  return { title, items, availableDates };
}

// Bộ lọc cứng danh sách Rider thuộc KV2 (loại bỏ triệt để đơn GHQĐ của Rider khu vực khác chung Hub 52-HCM SDD-01)
async function layTapHopRiderKv2() {
  const rPack = await fetchRiderDataCached(false).catch(() => null);
  const riders = rPack?.data?.riders || [];
  const idSet = new Set();
  const nameSet = new Set();
  const byId = new Map();
  riders.forEach(r => {
    const rid = String(r.id || '').trim();
    if (!rid || isDemoRiderId(rid)) return;
    idSet.add(rid);
    byId.set(rid, r);
    const nk = boDauChuanServer(r.name || '');
    if (nk) nameSet.add(nk);
  });
  return { idSet, nameSet, byId, count: idSet.size };
}

function isGhqdOrderBelongsToKv2(order, kv2) {
  if (!kv2 || kv2.count === 0) return true; // Safety fallback nếu chưa tải được danh sách RD
  const dId = String(order?.driverId || order?.riderId || '').trim();
  const dName = String(order?.driverName || order?.riderName || '').trim();
  const zId = String(order?.zoneId || '').trim().toUpperCase();
  if (dId && dId !== '0') {
    return kv2.idSet.has(dId);
  }
  if (dName) {
    return kv2.nameSet.has(boDauChuanServer(dName));
  }
  // Đơn chưa gán Rider -> chỉ giữ nếu thuộc Zone Z2.* của KV2
  return zId.startsWith('Z2.');
}

async function chayExportGhqdLenSheet(sourceLabel = 'Thủ công') {
  return withWriteLock('DATA_GHQD_WRITE', async () => {
    const [{ title, sheetId }, kv2Riders] = await Promise.all([
      layThongTinTabGhqd(),
      layTapHopRiderKv2()
    ]);
    const crawled = await spxCrawler.crawlGhqdOrders({
      sheets,
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      stationIdOverride: spxCrawler.DEFAULT_STATION_ID
    });
    const ngayChotHomNay = crawled.ngayChot;
    const rawTotalCrawled = (crawled.orders || []).length;
    const kv2OnlyOrders = (crawled.orders || []).filter(o => isGhqdOrderBelongsToKv2(o, kv2Riders));
    const filteredOutNonKv2 = Math.max(0, rawTotalCrawled - kv2OnlyOrders.length);
    crawled.orders = kv2OnlyOrders;

    // Đọc dữ liệu cũ để bảo toàn 100% cột Note FTE (R:S) & Giải trình Rider (T:U) + giữ tối đa 14 ngày gần nhất
    const oldRes = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      range: `'${title}'!A1:U`
    });
    const oldRaw = oldRes.data.values || [];
    const noteMapToday = new Map();
    const explainMapToday = new Map();
    const recheckMapToday = new Map();
    const keptOlderRows = [];
    const olderDatesSet = new Set();

    for (let i = 1; i < oldRaw.length; i++) {
      const r = oldRaw[i] || [];
      const oid = String(r[0] || '').trim().toUpperCase();
      if (!oid) continue;
      const dStr = String(r[13] || '').trim();
      if (dStr === ngayChotHomNay) {
        if (r[17] || r[18]) noteMapToday.set(oid, { note: String(r[17] || ''), by: String(r[18] || '') });
        if (r[19] || r[20]) explainMapToday.set(oid, { text: String(r[19] || ''), at: String(r[20] || '') });
        if (r[14] || r[15] || r[16]) recheckMapToday.set(oid, { st: String(r[14] || ''), res: String(r[15] || ''), ts: String(r[16] || '') });
      } else if (dStr) {
        olderDatesSet.add(dStr);
        const padded = [];
        for (let c = 0; c < 21; c++) padded.push(r[c] ?? '');
        keptOlderRows.push(padded);
      }
    }

    // Chỉ giữ tối đa 13 ngày cũ gần nhất + hôm nay = 14 ngày
    const sortedOlderDates = Array.from(olderDatesSet).sort((a, b) => {
      const toKey = (s) => {
        const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s;
      };
      return toKey(b).localeCompare(toKey(a));
    });
    const allowedOlderSet = new Set(sortedOlderDates.slice(0, 13));
    const prunedOlderRows = keptOlderRows.filter(r => allowedOlderSet.has(String(r[13] || '').trim()));

    const todayRows = crawled.orders.map(o => {
      const prevNote = noteMapToday.get(o.orderId);
      const prevExplain = explainMapToday.get(o.orderId);
      const prevRecheck = recheckMapToday.get(o.orderId);
      return [
        o.orderId,
        o.zoneId,
        o.wardName,
        o.locationType,
        o.driverId,
        o.driverName,
        o.currentStation,
        o.receivedTime,
        o.deliveringTime,
        o.onHoldTime,
        o.onHoldReason,
        o.highValue,
        o.status22h,
        ngayChotHomNay,
        prevRecheck ? prevRecheck.st : o.status22h,
        prevRecheck ? prevRecheck.res : `⚠️ Chờ Recheck (${o.status22h})`,
        prevRecheck ? prevRecheck.ts : `Chốt ${crawled.checkedAt.slice(11, 16)}`,
        prevNote ? prevNote.note : '',
        prevNote ? prevNote.by : '',
        prevExplain ? prevExplain.text : '',
        prevExplain ? prevExplain.at : ''
      ];
    });

    const finalValues = [spxCrawler.GHQD_HEADERS_21, ...todayRows, ...prunedOlderRows];
    await damBaoDuDongSheet(SPREADSHEET_DOI_DES_ID, sheetId, finalValues.length + 20);
    await sheets.spreadsheets.values.clear({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      range: `'${title}'!A1:U`
    });
    const CHUNK = 4000;
    for (let i = 0; i < finalValues.length; i += CHUNK) {
      const slice = finalValues.slice(i, i + CHUNK);
      const rStart = 1 + i;
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${title}'!A${rStart}:U${rStart + slice.length - 1}`,
        valueInputOption: 'RAW',
        requestBody: { values: slice }
      });
    }

    cachedGhqdListPack = null;
    lastGhqdListTs = 0;

    const delCount = crawled.orders.filter(o => o.status22h.toLowerCase() === 'delivering').length;
    const ohCount = crawled.orders.filter(o => o.status22h.toLowerCase() === 'onhold').length;
    const hvCount = crawled.orders.filter(o => o.highValue === 'YES').length;
    const exclTxt = filteredOutNonKv2 > 0 ? ` • đã lọc bỏ ${filteredOutNonKv2} đơn Rider ngoài KV2` : '';
    const msg = `[${sourceLabel}] Đã chốt ${crawled.orders.length.toLocaleString('vi-VN')} đơn GHQĐ thuộc KV2 ngày ${ngayChotHomNay} (Delivering: ${delCount}, OnHold: ${ohCount}, HV: ${hvCount}${exclTxt}) lên DATA GHQĐ (bảo toàn Note FTE)!`;
    ghqdAutoTracker.lastExportDay = ngayChotHomNay;
    ghqdAutoTracker.lastExportAt = crawled.checkedAt;
    ghqdAutoTracker.lastExportMsg = msg;
    ghqdAutoTracker.lastError = '';

    return {
      success: true,
      ngayChot: ngayChotHomNay,
      checkedAt: crawled.checkedAt,
      totalOrders: crawled.orders.length,
      filteredOutNonKv2,
      deliveringCount: delCount,
      onHoldCount: ohCount,
      hvCount,
      preservedNotes: noteMapToday.size,
      message: msg
    };
  });
}

async function chayRecheckGhqdTrenSheet({ ngayChot, onlyUnresolved = true, onlyKv2 = false } = {}) {
  return withWriteLock('DATA_GHQD_WRITE', async () => {
    const { title, items, availableDates } = await docDanhSachGhqdTuSheet();
    const targetDate = ngayChot || availableDates[0] || '';
    if (!targetDate) {
      return { success: true, checkedCount: 0, resolvedCount: 0, stillCount: 0, message: 'Sheet DATA GHQĐ chưa có đơn nào để Recheck!' };
    }
    const candidates = items.filter(it => {
      if (it.ngayChot !== targetDate) return false;
      if (onlyKv2 && !it.isKv2) return false;
      if (onlyUnresolved && !it.stillGhqd) return false;
      return true;
    });
    if (candidates.length === 0) {
      return { success: true, ngayChot: targetDate, checkedCount: 0, resolvedCount: 0, stillCount: 0, message: `Tất cả đơn GHQĐ ngày ${targetDate} đã được xử lý hết!` };
    }

    const orderIds = candidates.map(c => c.orderId);
    const recheckOut = await spxCrawler.recheckOrdersByIds({
      sheets,
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      orderIds,
      stationIdOverride: spxCrawler.DEFAULT_STATION_ID
    });

    const batchData = [];
    let resolvedCount = 0;
    let stillCount = 0;
    for (const c of candidates) {
      const rInfo = recheckOut.results[c.orderId];
      if (!rInfo) continue;
      if (rInfo.stillGhqd) stillCount++;
      else resolvedCount++;
      // CHỈ cập nhật cột O:Q (14..16), TUYỆT ĐỐI KHÔNG đụng cột R:S (Note FTE)!
      batchData.push({
        range: `'${title}'!O${c.rowIndex}:Q${c.rowIndex}`,
        values: [[rInfo.status, rInfo.resultText, rInfo.checkedAt]]
      });
    }

    const BATCH_LIMIT = 400;
    for (let i = 0; i < batchData.length; i += BATCH_LIMIT) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        requestBody: {
          valueInputOption: 'RAW',
          data: batchData.slice(i, i + BATCH_LIMIT)
        }
      });
    }

    cachedGhqdListPack = null;
    lastGhqdListTs = 0;

    return {
      success: true,
      ngayChot: targetDate,
      checkedAt: recheckOut.checkedAt,
      checkedCount: batchData.length,
      resolvedCount,
      stillCount,
      message: `🔍 Đã Recheck ${batchData.length.toLocaleString('vi-VN')} đơn GHQĐ (${targetDate}): ✅ ${resolvedCount} đơn đã chuyển trạng thái • ⚠️ ${stillCount} đơn vẫn GHQĐ (giữ nguyên Note FTE)!`
    };
  });
}

app.get('/api/ghqd/list', requireStaff, async (req, res) => {
  try {
    const force = req.query.force === '1';
    if (!force && cachedGhqdListPack && (Date.now() - lastGhqdListTs < 20000)) {
      return sendJsonPack(req, res, cachedGhqdListPack);
    }
    const [{ title, items: rawItems, availableDates }, kv2Riders] = await Promise.all([
      docDanhSachGhqdTuSheet(),
      layTapHopRiderKv2()
    ]);
    // Lọc cứng chỉ giữ đơn của Rider thuộc KV2 (loại bỏ đơn của Rider khu vực khác chung Hub 52-HCM SDD-01)
    const items = (rawItems || [])
      .filter(it => isGhqdOrderBelongsToKv2(it, kv2Riders))
      .map(it => ({ ...it, isKv2: true }));
    const filteredOutNonKv2 = Math.max(0, (rawItems || []).length - items.length);
    const payload = {
      success: true,
      tabName: title,
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_DOI_DES_ID}/edit?gid=${GID_DATA_GHQD}#gid=${GID_DATA_GHQD}`,
      availableDates,
      total: items.length,
      filteredOutNonKv2,
      autoStatus: {
        lastExportDay: ghqdAutoTracker.lastExportDay,
        lastExportAt: ghqdAutoTracker.lastExportAt,
        lastExportMsg: ghqdAutoTracker.lastExportMsg,
        lastError: ghqdAutoTracker.lastError,
        scheduleText: 'Tự động Export lúc 22:00 VN hằng ngày (chỉ lọc Rider KV2) • Auto Recheck 08:30 & 12:00'
      },
      items
    };
    const pack = buildJsonPack(payload);
    cachedGhqdListPack = pack;
    lastGhqdListTs = Date.now();
    return sendJsonPack(req, res, pack);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Lỗi đọc DATA GHQĐ: ' + err.message });
  }
});

app.post('/api/ghqd/export', requireStaff, async (req, res) => {
  try {
    const fteName = layTenFteTuSession(req, req.body?.fteName);
    const result = await chayExportGhqdLenSheet(`Thủ công - ${fteName}`);
    return res.json(result);
  } catch (err) {
    ghqdAutoTracker.lastError = err.message;
    return res.status(502).json({
      success: false,
      code: err.code || 'GHQD_EXPORT_FAILED',
      message: 'Lỗi Export GHQĐ: ' + err.message
    });
  }
});

app.post('/api/ghqd/recheck', requireStaff, async (req, res) => {
  try {
    const ngayChot = String(req.body?.ngayChot || '').trim();
    const onlyUnresolved = req.body?.onlyUnresolved !== false;
    const onlyKv2 = Boolean(req.body?.onlyKv2);
    const result = await chayRecheckGhqdTrenSheet({ ngayChot, onlyUnresolved, onlyKv2 });
    return res.json(result);
  } catch (err) {
    return res.status(502).json({
      success: false,
      code: err.code || 'GHQD_RECHECK_FAILED',
      message: 'Lỗi Recheck GHQĐ: ' + err.message
    });
  }
});

app.post('/api/ghqd/note', requireStaff, async (req, res) => {
  try {
    const orderId = String(req.body?.orderId || '').trim().toUpperCase();
    const ngayChot = String(req.body?.ngayChot || '').trim();
    const note = String(req.body?.note ?? '').trim().slice(0, 600);
    const fteName = layTenFteTuSession(req, req.body?.fteName);
    if (!orderId) return res.status(400).json({ success: false, message: 'Thiếu mã đơn!' });

    const out = await withWriteLock('DATA_GHQD_WRITE', async () => {
      const { title, items } = await docDanhSachGhqdTuSheet();
      const target = items.find(it => it.orderId === orderId && (!ngayChot || it.ngayChot === ngayChot));
      if (!target) return { notFound: true };
      const vn = spxCrawler.getNowVNFormatted();
      const byStr = note ? `${fteName} (${vn.hhmmss.slice(0, 5)} ${vn.ngayVN.slice(0, 5)})` : '';
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${title}'!R${target.rowIndex}:S${target.rowIndex}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[note, byStr]] }
      });
      cachedGhqdListPack = null;
      lastGhqdListTs = 0;
      return { success: true, rowIndex: target.rowIndex, noteFte: note, noteBy: byStr };
    });
    if (out.notFound) return res.status(404).json({ success: false, message: `Không tìm thấy đơn ${orderId} trên DATA GHQĐ!` });
    return res.json({ success: true, ...out, message: `✅ Đã lưu Note FTE cho đơn ${orderId}!` });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi lưu Note GHQĐ: ' + err.message });
  }
});

// Rider xem các đơn Giữ Hàng Qua Đêm (GHQĐ) CÒN Ở TRẠM của chính mình (đơn đã rời hub / đã đổi trạng thái KHÔNG báo về Rider nữa!)
function laDonGhqdConCanBaoRider(it) {
  if (!it || it.stillGhqd !== true) return false;
  const rcText = `${it.recheckResult || ''} ${it.recheckStatus || ''}`.toLowerCase();
  if (rcText.includes('đã rời trạm') || rcText.includes('da roi tram') || rcText.includes('đã đổi') || rcText.includes('delivered') || rcText.includes('lmhub_received') || rcText.includes('fmhub_received')) {
    return false;
  }
  return true;
}

app.get('/api/ghqd/my-orders', requireAuth, async (req, res) => {
  try {
    const rid = String(req.authAccess?.id || '').trim();
    if (!rid) return res.status(401).json({ success: false, message: 'Chưa xác thực tài khoản!' });

    if (isDemoRiderId(rid)) {
      const list = (Array.isArray(demoRiderSandbox.ghqdOrders) ? demoRiderSandbox.ghqdOrders : []).filter(laDonGhqdConCanBaoRider);
      return res.json({
        success: true,
        isDemo: true,
        latestDate: list[0]?.ngayChot || '',
        totalCount: list.length,
        stillCount: list.length,
        unexplainedCount: list.filter(x => !x.riderExplain).length,
        orders: list
      });
    }

    const { items, availableDates } = await docDanhSachGhqdTuSheet();
    const latestDate = availableDates[0] || '';
    const recentDatesSet = new Set(availableDates.slice(0, 3));
    const mine = items.filter(it => {
      if (String(it.driverId || '').trim().toLowerCase() !== rid.toLowerCase()) return false;
      if (!recentDatesSet.has(it.ngayChot)) return false;
      return laDonGhqdConCanBaoRider(it);
    });
    mine.sort((a, b) => {
      if (Boolean(a.riderExplain) !== Boolean(b.riderExplain)) return a.riderExplain ? 1 : -1;
      if ((a.highValue === 'YES') !== (b.highValue === 'YES')) return a.highValue === 'YES' ? -1 : 1;
      return b.ngayChot.localeCompare(a.ngayChot);
    });

    return res.json({
      success: true,
      isDemo: false,
      latestDate,
      totalCount: mine.length,
      stillCount: mine.length,
      unexplainedCount: mine.filter(x => !x.riderExplain).length,
      orders: mine
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi đọc cảnh báo GHQĐ của Rider: ' + err.message });
  }
});

// Rider gửi giải trình cho đơn GHQĐ của chính mình -> lưu cột T:U trên DATA GHQĐ & báo về Web Điều phối
app.post('/api/ghqd/rider-explain', requireAuth, async (req, res) => {
  try {
    const rid = String(req.authAccess?.id || '').trim();
    const rName = String(req.authAccess?.name || rid).trim();
    const orderId = String(req.body?.orderId || '').trim().toUpperCase();
    const ngayChot = String(req.body?.ngayChot || '').trim();
    const explanation = String(req.body?.explanation || '').trim().slice(0, 500);

    if (!orderId) return res.status(400).json({ success: false, message: 'Thiếu Mã đơn cần giải trình!' });
    if (explanation.length < 5) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập nội dung giải trình rõ ràng (tối thiểu 5 ký tự)!' });
    }

    const vn = spxCrawler.getNowVNFormatted();
    const explainAtStr = `${vn.hhmmss.slice(0, 5)} ${vn.ngayVN.slice(0, 5)}`;

    if (isDemoRiderId(rid)) {
      const list = Array.isArray(demoRiderSandbox.ghqdOrders) ? demoRiderSandbox.ghqdOrders : [];
      const hit = list.find(x => x.orderId === orderId);
      if (!hit) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn GHQĐ mẫu của Acc Demo!' });
      hit.riderExplain = explanation;
      hit.riderExplainAt = explainAtStr;
      recordDemoSandboxEvent({
        category: 'GHQD',
        title: `Rider giải trình GHQĐ (${orderId})`,
        summary: `${DEMO_RIDER_NAME} (${DEMO_RIDER_ID}) giải trình lúc ${explainAtStr}: ${explanation}`,
        payload: { orderId, explanation, explainAt: explainAtStr }
      });
      return res.json({
        success: true,
        isDemo: true,
        orderId,
        riderExplain: explanation,
        riderExplainAt: explainAtStr,
        message: `🧪 [TEST DEMO] Đã gửi giải trình đơn ${orderId} lên Web (Super Admin thấy ngay trong Hộp Kiểm Thử, không ghi Sheet thật)!`
      });
    }

    const out = await withWriteLock('DATA_GHQD_WRITE', async () => {
      const { title, items } = await docDanhSachGhqdTuSheet();
      const target = items.find(it =>
        it.orderId === orderId &&
        (!ngayChot || it.ngayChot === ngayChot) &&
        String(it.driverId || '').trim().toLowerCase() === rid.toLowerCase()
      );
      if (!target) return { notFound: true };

      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${title}'!T${target.rowIndex}:U${target.rowIndex}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[explanation, explainAtStr]] }
      });
      cachedGhqdListPack = null;
      lastGhqdListTs = 0;
      return { success: true, rowIndex: target.rowIndex, riderExplain: explanation, riderExplainAt: explainAtStr };
    });

    if (out.notFound) {
      return res.status(404).json({ success: false, message: `Không tìm thấy đơn GHQĐ ${orderId} thuộc tài khoản của bạn!` });
    }

    guiThongBaoPushHaiChieu('STAFF', '', {
      title: `💬 Rider ${rName} (${rid}) vừa giải trình GHQĐ!`,
      body: `Đơn ${orderId}: ${explanation.slice(0, 120)}`,
      url: '/?open=ghqd',
      tag: `kv2-ghqd-exp-${orderId}`
    });

    return res.json({
      success: true,
      orderId,
      riderExplain: out.riderExplain,
      riderExplainAt: out.riderExplainAt,
      message: `✅ Đã gửi giải trình đơn ${orderId} lên Web Điều Phối KV2 lúc ${explainAtStr}!`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi gửi giải trình GHQĐ: ' + err.message });
  }
});

// ================= TỰ ĐỘNG ĐẨY THÔNG BÁO NHẮC RIDER CHƯA ĐĂNG KÝ OFF TUẦN SAU =================
async function timDanhSachRiderChuaDkOffTuanSauServer() {
  const riderPack = await fetchRiderDataCached(false);
  const riders = riderPack?.riders || [];
  const dateHeaders = riderPack?.dateHeaders || [];
  if (riders.length === 0 || dateHeaders.length === 0) return { weekLabel: '', unregistered: [] };

  const vn = getNowVNParts();
  const todayDdMm = vn.ngayVN.slice(0, 5);
  let curStart = dateHeaders.findIndex(d => String(d.date || '').includes(todayDdMm));
  if (curStart === -1) curStart = 0;
  while (curStart > 0 && !/(thứ\s*2|t2)/i.test(String(dateHeaders[curStart].thu || ''))) curStart--;
  const nextWeekDays = dateHeaders.slice(curStart + 7, curStart + 14);
  if (nextWeekDays.length === 0) return { weekLabel: '', unregistered: [] };

  const weekLabel = `${String(nextWeekDays[0].date || '').slice(0, 5)} → ${String(nextWeekDays[nextWeekDays.length - 1].date || '').slice(0, 5)}`;
  const nextDatesSet = new Set(nextWeekDays.map(d => String(d.date || '').slice(0, 5)));

  // Phát hiện ngày lễ chung (cả kho >= 85% Rider đều OFF, VD: 01/01) để KHÔNG tính là đã tự đăng ký
  const holidayDatesSet = new Set();
  nextWeekDays.forEach(dh => {
    const dk = String(dh.date || '').slice(0, 5);
    let cntOff = 0;
    riders.forEach(rd => {
      const v = String(rd.dailySchedule?.[dh.date] || '').toLowerCase();
      if (v.includes('off')) cntOff++;
    });
    if (riders.length >= 20 && (cntOff / riders.length) >= 0.85) holidayDatesSet.add(dk);
  });

  // Đọc danh sách đơn xin OFF/FULL đang chờ duyệt hoặc đã duyệt trên DUYỆT OFF RIDER KV2
  const xinOffRows = await layDuLieuSheetXinOff(false).catch(() => []);
  const registeredByReqSet = new Set();
  const extractDdMm = (txt) => {
    const out = [];
    const re = /(\d{1,2})\/(\d{1,2})/g;
    let m;
    while ((m = re.exec(String(txt || ''))) !== null) {
      out.push(`${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`);
    }
    return out;
  };
  xinOffRows.forEach(r => {
    const rid = String(r[1] || '').trim();
    const ngayStr = String(r[3] || '').trim();
    const lyDo = String(r[5] || '').trim();
    const status = String(r[7] || '').toLowerCase();
    if (!rid || status.includes('từ chối') || status.includes('hủy')) return;
    if (/^hủy\s*off/i.test(ngayStr) || /\[làm bù\]/i.test(lyDo)) return;
    const isFull = /^full/i.test(ngayStr) || /\[làm full\]/i.test(lyDo) || /full/i.test(ngayStr);
    const dates = extractDdMm(ngayStr + ' ' + lyDo);
    // Hỗ trợ mở rộng khoảng ngày (VD: "05/01 đến 07/01") để không bỏ sót ngày ở giữa
    const rng = ngayStr.match(/(\d{1,2})\/(\d{1,2})\s*(?:đến|->|→|-)\s*(\d{1,2})\/(\d{1,2})/i);
    if (rng) {
      const y = parseInt(vn.ngayVN.slice(6, 10), 10) || new Date().getFullYear();
      const d1 = new Date(y, parseInt(rng[2], 10) - 1, parseInt(rng[1], 10));
      const d2 = new Date(y, parseInt(rng[4], 10) - 1, parseInt(rng[3], 10));
      if (d2 < d1) d2.setFullYear(y + 1);
      const cur = new Date(d1);
      let guard = 0;
      while (cur <= d2 && guard < 31) {
        dates.push(`${String(cur.getDate()).padStart(2, '0')}/${String(cur.getMonth() + 1).padStart(2, '0')}`);
        cur.setDate(cur.getDate() + 1);
        guard++;
      }
    }
    const touchesNextWeek = dates.some(d => nextDatesSet.has(d) && !holidayDatesSet.has(d)) || (isFull && dates.some(d => nextDatesSet.has(d)));
    if (touchesNextWeek) registeredByReqSet.add(rid);
  });

  const unregistered = [];
  riders.forEach(rd => {
    const rid = String(rd.id || '').trim();
    if (!rid || rid === DEMO_RIDER_ID) return;
    if (registeredByReqSet.has(rid)) return;
    if (rd.approvedFullDays && nextWeekDays.some(dh => rd.approvedFullDays[String(dh.date || '').slice(0, 5)])) {
      return;
    }
    let hasOwnOffOrFull = false;
    for (const dh of nextWeekDays) {
      const dk = String(dh.date || '').slice(0, 5);
      if (holidayDatesSet.has(dk)) continue;
      const v = String(rd.dailySchedule?.[dh.date] || '').toLowerCase();
      if (v.includes('off') || v.includes('phép') || v.includes('phep') || v.includes('full')) {
        hasOwnOffOrFull = true;
        break;
      }
    }
    if (!hasOwnOffOrFull) {
      unregistered.push({ id: rid, name: rd.name || rid, ca: rd.ca || '', quan: rd.quanDeli || '' });
    }
  });
  return { weekLabel, unregistered };
}

async function guiPushNhacRiderChuaDkOffTuan(reasonTag = 'Tự động', opts = {}) {
  const { weekLabel, unregistered } = await timDanhSachRiderChuaDkOffTuanSauServer();
  if (!unregistered || unregistered.length === 0) {
    return { success: true, totalUnregistered: 0, pushedDevices: 0, matchedRiders: 0, weekLabel, message: `🎉 100% Rider đã đăng ký lịch OFF/FULL tuần sau (${weekLabel})!` };
  }
  const isOpeningAlert = Boolean(opts && opts.isOpeningAlert);
  const isLastCall = Boolean(opts && opts.isLastCall);
  const slotTag = String(opts?.slotTag || reasonTag || 'manual').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'manual';

  let title = '📅 Nhắc đăng ký lịch OFF tuần sau (KV2)';
  let body = `Bạn chưa đăng ký ngày OFF hoặc FULL tuần ${weekLabel}. Chạm để mở thẳng mục Đăng Ký Lịch OFF Tuần Sau (hạn 23:59 Thứ 7)!`;
  if (isOpeningAlert) {
    title = '🟢 ĐÃ MỞ CỔNG ĐĂNG KÝ LỊCH OFF TUẦN SAU!';
    body = `Cổng đăng ký lịch OFF/FULL tuần ${weekLabel} vừa MỞ (Thứ 5 → 23:59 Thứ 7). Chạm vào đây để đăng ký ngay nhé!`;
  } else if (isLastCall) {
    title = '⏰ SẮP ĐÓNG CỔNG ĐĂNG KÝ OFF TUẦN SAU (23:59 TỐI NAY)!';
    body = `Bạn vẫn CHƯA đăng ký ngày OFF hoặc FULL tuần ${weekLabel}. Chạm mở App đăng ký ngay trước 23:59 hôm nay!`;
  }

  const pushItems = unregistered.map(rd => ({
    riderId: rd.id,
    payload: {
      title,
      body,
      url: '/?open=weeklyOff',
      tag: `remind-weekly-off-${weekLabel}-${slotTag}`,
      requireInteraction: true
    }
  }));
  const pushStat = await guiThongBaoPushHangLoatRiders(pushItems);
  return {
    success: true,
    weekLabel,
    totalUnregistered: unregistered.length,
    pushedDevices: pushStat?.pushedDevices || 0,
    matchedRiders: pushStat?.matchedRiders || 0,
    message: `📣 [${reasonTag}] Đã đẩy thông báo nhắc ${unregistered.length} Rider chưa ĐK tuần ${weekLabel} (gửi tới ${pushStat?.pushedDevices || 0} thiết bị đã bật Push)!`
  };
}

app.post('/api/xin-off/remind-unregistered', requireStaff, async (req, res) => {
  try {
    const fteName = layTenFteTuSession(req, req.body?.fteName);
    const result = await guiPushNhacRiderChuaDkOffTuan(`FTE ${fteName}`, {
      isOpeningAlert: Boolean(req.body?.isOpeningAlert),
      isLastCall: Boolean(req.body?.isLastCall),
      slotTag: `fte_${Date.now()}`
    });
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi gửi thông báo nhắc đăng ký OFF tuần: ' + err.message });
  }
});

// ================= BỘ LẬP LỊCH TỰ ĐỘNG TỔNG HỢP THEO GIỜ VIỆT NAM =================
async function chayBoLapLichTongHopVN() {
  try {
    if (process.env.SKIP_WARMUP === '1') return;
    const vn = getNowVNParts();
    const curMins = vn.hour * 60 + vn.minute;
    const nowDt = new Date(Date.now() + 7 * 3600 * 1000);
    const dayOfWeekVN = nowDt.getUTCDay(); // 0=CN, 1=T2, ..., 4=T5, 5=T6, 6=T7

    // 1. AUTO EXPORT DATA GHQĐ LÚC 22:00 VN HẰNG NGÀY (catch-up khung 22:00 - 23:50, tự thử lại tối đa 3 lần nếu mạng/SPX chập chờn)
    if (curMins >= 22 * 60 && curMins <= 23 * 60 + 50) {
      ghqdAutoTracker.exportRetriesByDay = ghqdAutoTracker.exportRetriesByDay || {};
      const expTries = ghqdAutoTracker.exportRetriesByDay[vn.isoDay] || 0;
      if (ghqdAutoTracker.lastExportDay !== vn.ngayVN && !ghqdAutoTracker.exportInFlight && expTries < 3) {
        let alreadyOnSheet = false;
        try {
          const check = await docDanhSachGhqdTuSheet();
          if (check.availableDates.includes(vn.ngayVN)) {
            alreadyOnSheet = true;
            ghqdAutoTracker.lastExportDay = vn.ngayVN;
            ghqdAutoTracker.lastExportMsg = `Đã có sẵn dữ liệu chốt ngày ${vn.ngayVN} trên Sheet DATA GHQĐ`;
          }
        } catch (e) {}
        if (!alreadyOnSheet) {
          ghqdAutoTracker.exportInFlight = true;
          try {
            const out = await chayExportGhqdLenSheet('Auto 22h00');
            ghqdAutoTracker.lastExportDay = vn.ngayVN;
            ghqdAutoTracker.lastExportAt = `${vn.gioChot} ${vn.ngayVN}`;
            ghqdAutoTracker.lastExportMsg = out.message || `Đã chốt ${out.totalOrders || 0} đơn`;
            ghqdAutoTracker.lastError = '';
            console.log('[Auto-GHQĐ 22h]', out.message);
            guiThongBaoPushHaiChieu('ADMINS', '', {
              title: '🌙 Đã tự động chốt DATA GHQĐ 22h00',
              body: `Tổng ${out.totalOrders} đơn (Delivering: ${out.deliveringCount}, OnHold: ${out.onHoldCount}, HV: ${out.hvCount}) tại 52-HCM SDD-01 Hub.`,
              url: '/?open=ghqd'
            });
          } catch (expErr) {
            ghqdAutoTracker.exportRetriesByDay[vn.isoDay] = expTries + 1;
            ghqdAutoTracker.lastError = `[${vn.gioChot} ${vn.ngayVN}] ${expErr.message || String(expErr)}`;
            console.warn('[Auto-GHQĐ 22h] Lỗi:', ghqdAutoTracker.lastError);
            if (expErr?.code === 'COOKIE_EXPIRED' || expTries + 1 >= 3) {
              guiThongBaoPushHaiChieu('ADMINS', '', {
                title: '⚠️ Auto Export GHQĐ 22h bị lỗi (kiểm tra Cookie SPX)',
                body: String(expErr.message || 'Không gọi được SPX — vui lòng cập nhật RAW COOKIE và bấm Export GHQĐ thủ công!').slice(0, 180),
                url: '/?open=ghqd'
              });
            }
          } finally {
            ghqdAutoTracker.exportInFlight = false;
          }
        }
      }
    }

    // 2. AUTO RECHECK DATA GHQĐ LÚC 08:30 & 12:00 VN HẰNG NGÀY (có lưu trạng thái & thử lại 1 lần nếu lỗi)
    let recheckSlot = '';
    if (curMins >= 12 * 60 && curMins <= 12 * 60 + 25) recheckSlot = '1200';
    else if (curMins >= 8 * 60 + 30 && curMins <= 8 * 60 + 55) recheckSlot = '0830';
    if (recheckSlot) {
      if (!ghqdAutoTracker.lastRecheckSlotsByDay.has(vn.isoDay)) {
        ghqdAutoTracker.lastRecheckSlotsByDay.clear();
        ghqdAutoTracker.lastRecheckSlotsByDay.set(vn.isoDay, new Set());
      }
      const rcSet = ghqdAutoTracker.lastRecheckSlotsByDay.get(vn.isoDay);
      ghqdAutoTracker.recheckRetries = ghqdAutoTracker.recheckRetries || {};
      const rcKey = `${vn.isoDay}_${recheckSlot}`;
      if (!rcSet.has(recheckSlot) && !ghqdAutoTracker.recheckInFlight && (ghqdAutoTracker.recheckRetries[rcKey] || 0) < 2) {
        ghqdAutoTracker.recheckInFlight = true;
        chayRecheckGhqdTrenSheet({ onlyUnresolved: true }).then(r => {
          rcSet.add(recheckSlot);
          ghqdAutoTracker.lastRecheckAt = `${vn.gioChot} ${vn.ngayVN}`;
          ghqdAutoTracker.lastRecheckSlot = recheckSlot;
          ghqdAutoTracker.lastRecheckMsg = r.message || 'OK';
          ghqdAutoTracker.lastRecheckError = '';
          console.log(`[Auto-Recheck GHQĐ ${recheckSlot}]`, r.message);
        }).catch(e => {
          ghqdAutoTracker.recheckRetries[rcKey] = (ghqdAutoTracker.recheckRetries[rcKey] || 0) + 1;
          ghqdAutoTracker.lastRecheckError = `[${vn.gioChot} ${vn.ngayVN}] ${e.message || String(e)}`;
          console.warn('[Auto-Recheck GHQĐ] Lỗi:', ghqdAutoTracker.lastRecheckError);
        }).finally(() => {
          ghqdAutoTracker.recheckInFlight = false;
        });
      }
    }

    // 3. PUSH NHẮC FTE CHỤP BÁO CÁO PENDING ATTEMPT (COT 1: 13:30 • COT 2: 17:30)
    let paShift = '';
    if (curMins >= 13 * 60 + 30 && curMins <= 13 * 60 + 40) paShift = 'COT1';
    else if (curMins >= 17 * 60 + 30 && curMins <= 17 * 60 + 40) paShift = 'COT2';
    if (paShift) {
      const k = `${vn.isoDay}|${paShift}`;
      if (!pendingRemindPushTracker.sentKeys.has(k)) {
        pendingRemindPushTracker.sentKeys.add(k);
        pendingRemindPushTracker.lastSentAt = `${vn.gioChot} ${vn.ngayVN} (${paShift})`;
        if (pendingRemindPushTracker.sentKeys.size > 30) pendingRemindPushTracker.sentKeys.clear();
        guiThongBaoPushHaiChieu('ADMINS', '', {
          title: `📸 Đến giờ chụp báo cáo Pending Attempt (${paShift === 'COT1' ? 'COT 1 • 13h30' : 'COT 2 • 17h30'})`,
          body: 'Mở Web Điều Phối KV2 → Hàng Hóa → Tạo Ảnh Báo Cáo để chụp & gửi báo cáo đúng giờ nhé!',
          url: '/?open=pendingReport'
        });
      }
    }

    // 4. AUTO PUSH BÁO MỞ CỔNG & NHẮC RIDER CHƯA ĐĂNG KÝ OFF TUẦN SAU (T5 08:00 Mở cổng & 18:00 • T6 08:30 & 18:00 • T7 09:00, 15:00 & 20:00 Chốt cổng VN)
    let offSlot = '';
    let offPushOpts = {};
    if (dayOfWeekVN === 4 && curMins >= 8 * 60 && curMins <= 8 * 60 + 20) {
      offSlot = 'T5_OPEN_0800';
      offPushOpts = { isOpeningAlert: true, slotTag: 'T5_OPEN_0800' };
    } else if (dayOfWeekVN === 4 && curMins >= 18 * 60 && curMins <= 18 * 60 + 20) {
      offSlot = 'T5_1800';
      offPushOpts = { slotTag: 'T5_1800' };
    } else if (dayOfWeekVN === 5 && curMins >= 8 * 60 + 30 && curMins <= 8 * 60 + 50) {
      offSlot = 'T6_0830';
      offPushOpts = { slotTag: 'T6_0830' };
    } else if (dayOfWeekVN === 5 && curMins >= 18 * 60 && curMins <= 18 * 60 + 20) {
      offSlot = 'T6_1800';
      offPushOpts = { slotTag: 'T6_1800' };
    } else if (dayOfWeekVN === 6 && curMins >= 9 * 60 && curMins <= 9 * 60 + 20) {
      offSlot = 'T7_0900';
      offPushOpts = { slotTag: 'T7_0900' };
    } else if (dayOfWeekVN === 6 && curMins >= 15 * 60 && curMins <= 15 * 60 + 20) {
      offSlot = 'T7_1500';
      offPushOpts = { slotTag: 'T7_1500' };
    } else if (dayOfWeekVN === 6 && curMins >= 20 * 60 && curMins <= 20 * 60 + 20) {
      offSlot = 'T7_2000';
      offPushOpts = { isLastCall: true, slotTag: 'T7_2000' };
    }
    if (offSlot) {
      const wkKey = `${vn.isoDay}|${offSlot}`;
      if (!weeklyOffRemindTracker.sentKeys.has(wkKey)) {
        weeklyOffRemindTracker.sentKeys.add(wkKey);
        weeklyOffRemindTracker.lastSentAt = `${vn.gioChot} ${vn.ngayVN} (${offSlot})`;
        if (weeklyOffRemindTracker.sentKeys.size > 30) weeklyOffRemindTracker.sentKeys.clear();
        guiPushNhacRiderChuaDkOffTuan(`Auto ${offSlot}`, offPushOpts).then(r => {
          weeklyOffRemindTracker.lastMsg = r.message || 'OK';
          console.log('[Auto-Nhắc OFF Tuần]', r.message);
        }).catch(e => {
          weeklyOffRemindTracker.lastError = e.message || String(e);
          console.warn('[Auto-Nhắc OFF Tuần] Lỗi:', e.message);
        });
      }
    }
  } catch (e) {
    console.warn('[Auto-Scheduler VN] Lỗi:', e.message);
  }
}

const masterVnSchedulerInterval = setInterval(chayBoLapLichTongHopVN, 60000);
masterVnSchedulerInterval.unref();
if (process.env.SKIP_WARMUP !== '1') {
  const initMasterCheck = setTimeout(chayBoLapLichTongHopVN, 25000);
  initMasterCheck.unref();
}

// ================= CHỐT QUÉT NGOÀI KHO (CHECK LMHub_Delivery_transfer) + CẢNH BÁO RIDER GẶP FTE + MENU XỬ LÝ ISSUE RIDER =================
const ISSUE_RIDER_SHEET_TAB = 'XU_LY_ISSUE_RIDER';
const ISSUE_RIDER_HEADERS = [
  'Issue ID',                 // 0  A
  'Ngày',                     // 1  B
  'Giờ tạo',                  // 2  C
  'Loại Issue',               // 3  D
  'Mã Rider',                 // 4  E
  'Tên Rider',                // 5  F
  'Ca',                       // 6  G
  'Quận / Khu vực',           // 7  H
  'Số đơn',                   // 8  I
  'Danh sách Mã Đơn',         // 9  J
  'Chi tiết / Log kiểm tra',  // 10 K
  'Trạng thái xử lý',         // 11 L (Chờ gặp FTE | Đang xử lý | Đã xử lý xong | Bỏ qua / Hợp lệ)
  'Cảnh báo Rider gặp FTE',   // 12 M (BẬT | TẮT)
  'Rider xác nhận đã thấy',   // 13 N
  'Hướng xử lý',              // 14 O
  'Note FTE xử lý',           // 15 P
  'FTE cập nhật',             // 16 Q
  'Giờ cập nhật',             // 17 R
  'DedupKey'                  // 18 S
];

const ngoaiKhoTransferCache = new Map(); // orderId -> { hasDeliveryTransfer, transferTime, transferOperator, firstDeliveringTime, checkedAt }
let lastChotNgoaiKhoSummary = null;
let daDamBaoTabIssueRider = false;
let cachedRiderIssuesData = null;
let lastRiderIssuesFetchTs = 0;

// Dữ liệu sandbox riêng trong RAM cho Acc Demo 999999 (KHÔNG ghi Google Sheets thật)
let demoRiderIssueAlerts = [
  {
    issueId: 'ISS-DEMO-999999-01',
    ngay: getNowVNParts().ngayVN,
    gioTao: '18:05:12',
    loaiIssue: 'Quét ngoài kho',
    riderId: '999999',
    riderName: 'NGUYỄN VĂN TEST (ACC DEMO)',
    ca: 'COT 1',
    quan: 'Quận 2',
    soDon: 2,
    maDonStr: 'VN269999DEMO88, VN269999DEMO89',
    maDonList: ['VN269999DEMO88', 'VN269999DEMO89'],
    chiTiet: 'Đã đối soát SPX: KHÔNG có log LMHub_Delivery_transfer (VN269999DEMO88 @14:12:08; VN269999DEMO89 @14:18:45)',
    status: 'Chờ gặp FTE',
    alertRider: true,
    riderAckAt: '',
    outcome: '',
    noteFte: 'Mời Rider vô bàn gặp FTE giải trình lý do quét đơn ngoài kho sau 13h30.',
    updatedBy: 'Hệ thống SPX',
    updatedAt: getNowVNParts().gioChot,
    isDemo: true
  }
];

async function damBaoTabIssueRider() {
  if (daDamBaoTabIssueRider) return;
  try {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      fields: 'sheets.properties(title,sheetId)'
    });
    const exists = (meta.data.sheets || []).some(s => s.properties?.title === ISSUE_RIDER_SHEET_TAB);
    if (!exists) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        requestBody: {
          requests: [{
            addSheet: {
              properties: { title: ISSUE_RIDER_SHEET_TAB, gridProperties: { rowCount: 1500, columnCount: 20 } }
            }
          }]
        }
      });
    }
    const hdrRes = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      range: `'${ISSUE_RIDER_SHEET_TAB}'!A1:S1`
    });
    const r1 = (hdrRes.data.values && hdrRes.data.values[0]) || [];
    if (!r1[0] || !r1[18]) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        range: `'${ISSUE_RIDER_SHEET_TAB}'!A1:S1`,
        valueInputOption: 'RAW',
        requestBody: { values: [ISSUE_RIDER_HEADERS] }
      });
    }
    daDamBaoTabIssueRider = true;
  } catch (err) {
    console.warn('[XU_LY_ISSUE_RIDER] Lỗi khởi tạo tab:', err.message);
    throw err;
  }
}

function parseIssueRiderRow(r, rowNum) {
  const issueId = cleanZeroVal(r[0]);
  const riderId = cleanZeroVal(r[4]);
  const riderName = cleanZeroVal(r[5]);
  if (!issueId && !riderId && !riderName) return null;
  const maDonStr = cleanZeroVal(r[9]);
  const maDonList = maDonStr ? maDonStr.split(/[\s,;\n]+/).map(x => x.trim()).filter(Boolean) : [];
  const status = cleanZeroVal(r[11]) || 'Chờ gặp FTE';
  const alertRaw = cleanZeroVal(r[12]).toUpperCase();
  const isResolved = status === 'Đã xử lý xong' || status === 'Bỏ qua / Hợp lệ';
  const alertRider = !isResolved && (alertRaw === 'BẬT' || alertRaw === 'ON' || alertRaw === 'TRUE' || alertRaw === '1' || alertRaw === 'YES');
  return {
    rowNum,
    issueId: issueId || `ISS-R${rowNum}`,
    ngay: cleanZeroVal(r[1]),
    iso: chuanHoaNgayIso(cleanZeroVal(r[1])),
    gioTao: cleanZeroVal(r[2]),
    loaiIssue: cleanZeroVal(r[3]) || 'Quét ngoài kho',
    riderId,
    riderName: riderName || riderId,
    ca: cleanZeroVal(r[6]) || '—',
    quan: cleanZeroVal(r[7]) || '—',
    soDon: parseIntSheetNum(r[8]) || maDonList.length,
    maDonStr,
    maDonList,
    chiTiet: cleanZeroVal(r[10]),
    status,
    alertRider,
    riderAckAt: cleanZeroVal(r[13]),
    outcome: cleanZeroVal(r[14]),
    noteFte: cleanZeroVal(r[15]),
    updatedBy: cleanZeroVal(r[16]),
    updatedAt: cleanZeroVal(r[17]),
    dedupKey: cleanZeroVal(r[18])
  };
}

async function docDanhSachIssueRider(force = false) {
  const age = Date.now() - lastRiderIssuesFetchTs;
  if (!force && cachedRiderIssuesData && age < 45000) {
    return cachedRiderIssuesData;
  }
  await damBaoTabIssueRider();
  const resSheet = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_VI_PHAM_ID,
    range: `'${ISSUE_RIDER_SHEET_TAB}'!A2:S`
  });
  const rows = resSheet.data.values || [];
  const items = [];
  rows.forEach((r, idx) => {
    const it = parseIssueRiderRow(r, idx + 2);
    if (it) items.push(it);
  });
  items.sort((a, b) => (b.iso || '').localeCompare(a.iso || '') || (b.gioTao || '').localeCompare(a.gioTao || '') || (b.rowNum - a.rowNum));
  cachedRiderIssuesData = items;
  lastRiderIssuesFetchTs = Date.now();
  return items;
}

async function upsertRiderIssuesBatch(payloads, actorName = 'Hệ thống SPX') {
  if (!Array.isArray(payloads) || payloads.length === 0) return { inserted: 0, updated: 0 };
  return withWriteLock('RIDER_ISSUES', async () => {
    await damBaoTabIssueRider();
    const vn = getNowVNParts();
    const resExist = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_VI_PHAM_ID,
      range: `'${ISSUE_RIDER_SHEET_TAB}'!A2:S`
    });
    const existRows = resExist.data.values || [];
    const byDedup = new Map();
    existRows.forEach((r, idx) => {
      const dk = cleanZeroVal(r[18]);
      if (dk) byDedup.set(dk, { rowNum: idx + 2, row: r });
    });

    const updates = [];
    const appends = [];
    payloads.forEach((p, i) => {
      const dk = String(p.dedupKey || '').trim();
      const hit = dk ? byDedup.get(dk) : null;
      if (hit) {
        // Bảo toàn trạng thái đã xử lý, Note FTE & xác nhận Rider hiện có!
        const old = hit.row;
        const oldStatus = cleanZeroVal(old[11]) || 'Chờ gặp FTE';
        const isClosed = oldStatus === 'Đã xử lý xong' || oldStatus === 'Bỏ qua / Hợp lệ';
        const newAlertVal = isClosed ? 'TẮT' : (cleanZeroVal(old[12]) || (p.alertRider !== false ? 'BẬT' : 'TẮT'));
        const merged = [
          cleanZeroVal(old[0]) || `ISS-${vn.isoDay.replace(/-/g, '')}-${Date.now().toString().slice(-4)}${i}`,
          p.ngay || cleanZeroVal(old[1]) || vn.ngayVN,
          cleanZeroVal(old[2]) || p.gioTao || vn.gioChot,
          p.loaiIssue || cleanZeroVal(old[3]) || 'Quét ngoài kho',
          String(p.riderId || cleanZeroVal(old[4]) || '').trim(),
          String(p.riderName || cleanZeroVal(old[5]) || '').normalize('NFC').trim(),
          String(p.ca || cleanZeroVal(old[6]) || '—').trim(),
          String(p.quan || cleanZeroVal(old[7]) || '—').trim(),
          Number(p.soDon || 0),
          catChuoiAnToanSheetCell(p.maDonStr || cleanZeroVal(old[9]) || '', 44000),
          catChuoiAnToanSheetCell(p.chiTiet || cleanZeroVal(old[10]) || '', 44000),
          oldStatus,
          newAlertVal,
          cleanZeroVal(old[13]),
          cleanZeroVal(old[14]),
          cleanZeroVal(old[15]),
          cleanZeroVal(old[16]) || actorName,
          cleanZeroVal(old[17]) || `${vn.gioChot} ${vn.ngayVN}`,
          dk
        ];
        updates.push({ range: `'${ISSUE_RIDER_SHEET_TAB}'!A${hit.rowNum}:S${hit.rowNum}`, values: [merged] });
      } else {
        const newId = `ISS-${vn.isoDay.replace(/-/g, '')}-${String(Date.now()).slice(-5)}${i}`;
        appends.push([
          newId,
          p.ngay || vn.ngayVN,
          p.gioTao || vn.gioChot,
          p.loaiIssue || 'Quét ngoài kho',
          String(p.riderId || '').trim(),
          String(p.riderName || '').normalize('NFC').trim(),
          String(p.ca || '—').trim(),
          String(p.quan || '—').trim(),
          Number(p.soDon || 0),
          catChuoiAnToanSheetCell(p.maDonStr || '', 44000),
          catChuoiAnToanSheetCell(p.chiTiet || '', 44000),
          p.status || 'Chờ gặp FTE',
          p.alertRider === false ? 'TẮT' : 'BẬT',
          '',
          p.outcome || '',
          p.noteFte || '',
          actorName,
          `${vn.gioChot} ${vn.ngayVN}`,
          dk
        ]);
      }
    });

    const ops = [];
    if (updates.length > 0) {
      ops.push(sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        requestBody: { valueInputOption: 'RAW', data: updates }
      }));
    }
    if (appends.length > 0) {
      ops.push(sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        range: `'${ISSUE_RIDER_SHEET_TAB}'!A:S`,
        valueInputOption: 'RAW',
        requestBody: { values: appends }
      }));
    }
    await Promise.all(ops);
    cachedRiderIssuesData = null;
    lastRiderIssuesFetchTs = 0;
    return { inserted: appends.length, updated: updates.length };
  });
}

// API 1: CHỐT QUÉT NGOÀI KHO DỰA TRÊN LOG LMHub_Delivery_transfer (BACKGROUND JOB — KHÔNG BAO GIỜ TIMEOUT RENDER + TIẾN ĐỘ LIVE)
const chotNgoaiKhoJob = {
  running: false,
  jobId: '',
  startedAtMs: 0,
  phase: 'IDLE', // IDLE | CHECKING_SPX | SAVING_SHEETS | DONE | ERROR
  fteName: '',
  totalSuspected: 0,
  cachedCount: 0,
  toFetchCount: 0,
  doneFetch: 0,
  withTransferCount: 0,
  withoutTransferCount: 0,
  errorCount: 0,
  currentOrderId: '',
  abortRequested: false,
  result: null,
  error: '',
  errorCode: ''
};

function buildChotNgoaiKhoStatusPayload() {
  const total = chotNgoaiKhoJob.totalSuspected || 0;
  const doneTotal = Math.min(total, (chotNgoaiKhoJob.cachedCount || 0) + (chotNgoaiKhoJob.doneFetch || 0));
  const pct = total > 0 ? Math.min(100, Math.round((doneTotal / total) * 100)) : (chotNgoaiKhoJob.running ? 0 : 100);
  let etaSec = 0;
  if (chotNgoaiKhoJob.running && chotNgoaiKhoJob.doneFetch > 0 && chotNgoaiKhoJob.toFetchCount > chotNgoaiKhoJob.doneFetch) {
    const elapsedSec = Math.max(1, (Date.now() - chotNgoaiKhoJob.startedAtMs) / 1000);
    const ratePerSec = chotNgoaiKhoJob.doneFetch / elapsedSec;
    etaSec = Math.ceil((chotNgoaiKhoJob.toFetchCount - chotNgoaiKhoJob.doneFetch) / Math.max(0.2, ratePerSec));
  }
  return {
    success: true,
    running: chotNgoaiKhoJob.running,
    jobId: chotNgoaiKhoJob.jobId,
    phase: chotNgoaiKhoJob.phase,
    fteName: chotNgoaiKhoJob.fteName,
    total,
    done: doneTotal,
    cachedCount: chotNgoaiKhoJob.cachedCount,
    toFetchCount: chotNgoaiKhoJob.toFetchCount,
    doneFetch: chotNgoaiKhoJob.doneFetch,
    pct,
    etaSec,
    withTransferCount: chotNgoaiKhoJob.withTransferCount,
    withoutTransferCount: chotNgoaiKhoJob.withoutTransferCount,
    errorCount: chotNgoaiKhoJob.errorCount,
    currentOrderId: chotNgoaiKhoJob.currentOrderId,
    abortRequested: chotNgoaiKhoJob.abortRequested,
    result: chotNgoaiKhoJob.result || lastChotNgoaiKhoSummary || null,
    error: chotNgoaiKhoJob.error || '',
    errorCode: chotNgoaiKhoJob.errorCode || ''
  };
}

app.get('/api/ngoai-kho/chot-spx/status', requireStaff, (req, res) => {
  return res.json(buildChotNgoaiKhoStatusPayload());
});

app.post('/api/ngoai-kho/chot-spx/cancel', requireStaff, (req, res) => {
  if (chotNgoaiKhoJob.running) {
    chotNgoaiKhoJob.abortRequested = true;
    return res.json({ success: true, message: '⏹️ Đã gửi yêu cầu dừng — đang chốt lưu các đơn đã đối soát xong...' });
  }
  return res.json({ success: true, message: 'Hiện không có phiên chốt ngoài kho nào đang chạy.' });
});

app.post('/api/ngoai-kho/chot-spx', requireStaff, async (req, res) => {
  try {
    const fteName = layTenFteTuSession(req, req.body?.nguoiChot);
    const forceRecheck = Boolean(req.body?.forceRecheck);
    const filterRiderId = String(req.body?.riderId || '').trim();
    const filterCa = String(req.body?.ca || 'ALL').trim().toUpperCase();

    // Nếu đang có 1 tiến trình chạy dở -> trả ngay trạng thái tiến độ hiện tại (không chạy trùng gây quá tải SPX!)
    if (chotNgoaiKhoJob.running) {
      return res.json({ ...buildChotNgoaiKhoStatusPayload(), alreadyRunning: true });
    }

    if (!lastValidPerformanceResponse || !Array.isArray(cachedNgoaiKhoOrders) || (Date.now() - lastPerfComputeTime > 90000)) {
      await runPerformanceDataComputeJob().catch(() => null);
    }

    let suspected = (cachedNgoaiKhoOrders || []).slice();
    if (filterRiderId && filterRiderId !== 'ALL') {
      suspected = suspected.filter(o => String(o.driverId || '').trim() === filterRiderId);
    }
    if (filterCa && filterCa !== 'ALL') {
      const isC2 = filterCa.includes('2');
      suspected = suspected.filter(o => isC2 ? String(o.cotRd || '').includes('2') : !String(o.cotRd || '').includes('2'));
    }

    if (suspected.length === 0) {
      const emptyRes = {
        success: true,
        checkedAt: getNowVNParts().gioChot,
        totalChecked: 0,
        validTransferCount: 0,
        confirmedViolationCount: 0,
        errorCount: 0,
        confirmedRiderCount: 0,
        validTransferOrders: [],
        confirmedRiders: [],
        sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_VI_PHAM_ID}/edit?gid=0#gid=0`,
        message: 'Hôm nay chưa có đơn nào bị nghi quét ngoài kho cần đối soát!'
      };
      return res.json(emptyRes);
    }

    const idsToCheck = suspected
      .map(o => String(o.shipmentId || '').trim())
      .filter(id => id && (forceRecheck || !ngoaiKhoTransferCache.has(id)));

    const cachedCount = suspected.length - idsToCheck.length;
    const jobId = `NK-${Date.now()}`;
    Object.assign(chotNgoaiKhoJob, {
      running: true,
      jobId,
      startedAtMs: Date.now(),
      phase: 'CHECKING_SPX',
      fteName,
      totalSuspected: suspected.length,
      cachedCount,
      toFetchCount: idsToCheck.length,
      doneFetch: 0,
      withTransferCount: 0,
      withoutTransferCount: 0,
      errorCount: 0,
      currentOrderId: '',
      abortRequested: false,
      result: null,
      error: '',
      errorCode: ''
    });

    // Chạy nền ngay lập tức -> trả 200 trong 50ms để Render KHÔNG BAO GIỜ timeout HTTP!
    (async () => {
      try {
        if (idsToCheck.length > 0) {
          const chkOut = await spxCrawler.checkDeliveryTransferForOrders(sheets, SPREADSHEET_DOI_DES_ID, idsToCheck, {
            concurrency: 6,
            shouldAbort: () => chotNgoaiKhoJob.abortRequested,
            onProgress: (p) => {
              chotNgoaiKhoJob.doneFetch = p.done;
              chotNgoaiKhoJob.withTransferCount = p.withTransferCount;
              chotNgoaiKhoJob.withoutTransferCount = p.withoutTransferCount;
              chotNgoaiKhoJob.errorCount = p.errorCount;
              chotNgoaiKhoJob.currentOrderId = p.currentOrderId || '';
            }
          });
          Object.entries(chkOut.results || {}).forEach(([sid, info]) => {
            if (info && info.hasDeliveryTransfer !== null) ngoaiKhoTransferCache.set(sid, info);
          });
        }

        chotNgoaiKhoJob.phase = 'SAVING_SHEETS';
        const vn = getNowVNParts();
        const validTransferOrders = [];
        const confirmedViolationOrders = [];
        const errorOrders = [];
        const byRiderMap = new Map();

        suspected.forEach(o => {
          const sid = String(o.shipmentId || '').trim();
          const tc = ngoaiKhoTransferCache.get(sid);
          if (!tc || tc.hasDeliveryTransfer === null) {
            errorOrders.push({ ...o, transferCheck: tc || { error: 'Chưa tra được' } });
            return;
          }
          if (tc.hasDeliveryTransfer === true) {
            validTransferOrders.push({ ...o, transferCheck: tc });
            return;
          }
          const enriched = { ...o, transferCheck: tc };
          confirmedViolationOrders.push(enriched);
          const rKey = String(o.driverId || o.driverName || '').trim();
          if (!rKey) return;
          if (!byRiderMap.has(rKey)) {
            byRiderMap.set(rKey, {
              riderId: String(o.driverId || '').trim(),
              riderName: String(o.driverName || rKey).trim(),
              ca: String(o.cotRd || '—').trim(),
              quan: String(o.quan || '—').trim(),
              orders: [],
              latestScanTime: ''
            });
          }
          const rec = byRiderMap.get(rKey);
          rec.orders.push(enriched);
          if (o.scanTimeOnly && (!rec.latestScanTime || o.scanTimeOnly > rec.latestScanTime)) {
            rec.latestScanTime = o.scanTimeOnly;
          }
        });

        const confirmedRiders = Array.from(byRiderMap.values()).sort((a, b) => b.orders.length - a.orders.length);

        let vpSavedCount = 0;
        let issueSync = { inserted: 0, updated: 0 };

        if (confirmedRiders.length > 0) {
          await withWriteLock('VI_PHAM_ARCHIVE', async () => {
            await damBaoSheetViPhamHeaders();
            const colMRes = await sheets.spreadsheets.values.get({
              spreadsheetId: SPREADSHEET_VI_PHAM_ID,
              range: `'${VI_PHAM_SHEET_TAB}'!M2:M`
            }).catch(() => ({ data: { values: [] } }));
            const keyToRowNum = new Map();
            (colMRes.data.values || []).forEach((r, idx) => {
              const k = String(r[0] || '').trim();
              if (k) keyToRowNum.set(k, idx + 2);
            });

            const updates = [];
            const appends = [];
            const perfStats = lastValidPerformanceResponse?.canhBaoVanHanh?.ngoaiKho?.allList || [];

            confirmedRiders.forEach(r => {
              const refStat = perfStats.find(x => String(x.id || '') === r.riderId) || {};
              const tongDon = Number(refStat.tongDon || r.orders.length);
              const tyLe = tongDon > 0 ? `${((r.orders.length / tongDon) * 100).toFixed(1)}%` : '—';
              const mucDo = r.orders.length >= 10 ? '🚨 Rất cao' : (r.orders.length >= 3 ? '⚠️ Cao' : '🟡 Trung bình');
              const { maDonStr, chiTietDonStr } = dongGoiMaDonVaChiTietViPham(r.orders, 'Quét ngoài kho');
              const detail = `${tyLe}${r.latestScanTime ? ` • Muộn nhất ${r.latestScanTime}` : ''} • Chốt SPX: KHÔNG có LMHub_Delivery_transfer`;
              const dedupKey = `${vn.isoDay}|Quét ngoài kho|${r.riderId || r.riderName}`;
              const rowVals = [
                vn.ngayVN, vn.gioChot, 'Quét ngoài kho', r.riderId, r.riderName, r.ca, r.quan,
                r.orders.length, tongDon, detail, mucDo, `Chốt SPX (${fteName})`, dedupKey, maDonStr, chiTietDonStr
              ];
              const hitRow = keyToRowNum.get(dedupKey);
              if (hitRow) updates.push({ range: `'${VI_PHAM_SHEET_TAB}'!A${hitRow}:O${hitRow}`, values: [rowVals] });
              else appends.push(rowVals);
            });

            const ops = [];
            if (updates.length > 0) {
              ops.push(sheets.spreadsheets.values.batchUpdate({
                spreadsheetId: SPREADSHEET_VI_PHAM_ID,
                requestBody: { valueInputOption: 'RAW', data: updates }
              }));
            }
            if (appends.length > 0) {
              ops.push(sheets.spreadsheets.values.append({
                spreadsheetId: SPREADSHEET_VI_PHAM_ID,
                range: `'${VI_PHAM_SHEET_TAB}'!A:O`,
                valueInputOption: 'RAW',
                requestBody: { values: appends }
              }));
            }
            await Promise.all(ops);
            vpSavedCount = confirmedRiders.length;
            cachedViPhamHistoryPack = null;
            lastViPhamHistoryTime = 0;
          });

          const issuePayloads = confirmedRiders.map(r => ({
            ngay: vn.ngayVN,
            gioTao: vn.gioChot,
            loaiIssue: 'Quét ngoài kho',
            riderId: r.riderId,
            riderName: r.riderName,
            ca: r.ca,
            quan: r.quan,
            soDon: r.orders.length,
            maDonStr: r.orders.map(o => o.shipmentId).join(', '),
            chiTiet: `Không có log LMHub_Delivery_transfer • ${r.orders.map(o => `${o.shipmentId}${o.scanTimeOnly ? ' @' + o.scanTimeOnly : ''}`).join('; ')}`,
            alertRider: true,
            dedupKey: `${vn.isoDay}|Quét ngoài kho|${r.riderId || r.riderName}`
          }));
          issueSync = await upsertRiderIssuesBatch(issuePayloads, `Chốt SPX (${fteName})`);

          confirmedRiders.forEach(r => {
            if (r.riderId) {
              guiThongBaoPushHaiChieu('RIDER', r.riderId, {
                title: '🚨 Mời vô bàn gặp FTE xử lý Quét Ngoài Kho',
                body: `Phát hiện ${r.orders.length} đơn quét trễ COT không có log chuyển đơn (LMHub_Delivery_transfer). Vui lòng vô bàn gặp FTE!`,
                url: '/'
              });
            }
          });
        }

        const checkedCountActual = validTransferOrders.length + confirmedViolationOrders.length;
        const summary = {
          success: true,
          aborted: chotNgoaiKhoJob.abortRequested,
          checkedAt: `${vn.gioChot} ${vn.ngayVN}`,
          totalChecked: suspected.length,
          checkedCountActual,
          validTransferCount: validTransferOrders.length,
          confirmedViolationCount: confirmedViolationOrders.length,
          errorCount: errorOrders.length,
          confirmedRiderCount: confirmedRiders.length,
          vpSavedCount,
          issueInserted: issueSync.inserted,
          issueUpdated: issueSync.updated,
          sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_VI_PHAM_ID}/edit?gid=0#gid=0`,
          validTransferOrders: validTransferOrders.map(o => ({
            shipmentId: o.shipmentId, driverId: o.driverId, driverName: o.driverName,
            scanTimeOnly: o.scanTimeOnly, transferTime: o.transferCheck?.transferTime || '',
            transferOperator: o.transferCheck?.transferOperator || '',
            firstDeliveringTime: o.transferCheck?.firstDeliveringTime || '',
            firstDeliveringOperator: o.transferCheck?.firstDeliveringOperator || ''
          })),
          confirmedRiders: confirmedRiders.map(r => ({
            riderId: r.riderId, riderName: r.riderName, ca: r.ca, quan: r.quan,
            count: r.orders.length, latestScanTime: r.latestScanTime,
            orderIds: r.orders.map(o => o.shipmentId)
          })),
          message: confirmedRiders.length > 0
            ? `✅ Đã đối soát ${checkedCountActual}/${suspected.length} đơn${chotNgoaiKhoJob.abortRequested ? ' (đã dừng sớm theo yêu cầu)' : ''}: loại ${validTransferOrders.length} đơn có LMHub_Delivery_transfer (hợp lệ), chốt ${confirmedViolationOrders.length} đơn vi phạm thật (${confirmedRiders.length} Rider) → Đã lưu Sheet & bật cảnh báo gặp FTE!`
            : `✅ Đã đối soát ${checkedCountActual}/${suspected.length} đơn: ${validTransferOrders.length} đơn đều có log LMHub_Delivery_transfer (hợp lệ) — KHÔNG có Rider nào vi phạm quét ngoài kho!`
        };
        lastChotNgoaiKhoSummary = summary;
        chotNgoaiKhoJob.result = summary;
        chotNgoaiKhoJob.phase = 'DONE';
      } catch (err) {
        chotNgoaiKhoJob.error = err.message || 'Lỗi chốt quét ngoài kho SPX!';
        chotNgoaiKhoJob.errorCode = err?.code || '';
        chotNgoaiKhoJob.phase = 'ERROR';
      } finally {
        chotNgoaiKhoJob.running = false;
      }
    })();

    return res.json(buildChotNgoaiKhoStatusPayload());
  } catch (err) {
    const code = err?.code || '';
    const httpCode = (code === 'COOKIE_EXPIRED' || code === 'NO_COOKIE') ? 401 : 500;
    return res.status(httpCode).json({ success: false, code, message: err.message || 'Lỗi chốt quét ngoài kho SPX!' });
  }
});

// API 2: RIDER LẤY CẢNH BÁO "VÔ BÀN GẶP FTE" ĐANG BẬT TRÊN MÀN HÌNH APP
app.get('/api/rider-issues/my-alerts', requireAuth, async (req, res) => {
  try {
    const rid = String(req.authAccess?.id || '').trim();
    if (!rid) return res.status(401).json({ success: false, message: 'Chưa xác thực tài khoản!' });

    if (isDemoRiderId(rid)) {
      const active = demoRiderIssueAlerts.filter(it => it.alertRider && it.status !== 'Đã xử lý xong' && it.status !== 'Bỏ qua / Hợp lệ');
      return res.json({ success: true, isDemo: true, alerts: active });
    }

    const items = await docDanhSachIssueRider(false);
    const active = items.filter(it =>
      String(it.riderId || '').trim().toLowerCase() === rid.toLowerCase()
      && it.alertRider === true
      && it.status !== 'Đã xử lý xong'
      && it.status !== 'Bỏ qua / Hợp lệ'
    );
    return res.json({ success: true, alerts: active });
  } catch (err) {
    return res.status(500).json({ success: false, alerts: [], message: 'Lỗi tải cảnh báo gặp FTE: ' + err.message });
  }
});

// API 3: RIDER XÁC NHẬN ĐÃ THẤY THÔNG BÁO SẼ VÔ BÀN GẶP FTE
app.post('/api/rider-issues/rider-ack', requireAuth, async (req, res) => {
  try {
    const rid = String(req.authAccess?.id || '').trim();
    const issueId = String(req.body?.issueId || '').trim();
    if (!rid || !issueId) return res.status(400).json({ success: false, message: 'Thiếu mã Issue!' });
    const vn = getNowVNParts();
    const ackVal = `Đã xác nhận lúc ${vn.gioChot} ${vn.ngayVN}`;

    if (isDemoRiderId(rid)) {
      const hit = demoRiderIssueAlerts.find(x => x.issueId === issueId);
      if (hit) hit.riderAckAt = ackVal;
      if (typeof ghiLogThaoTacAccDemo === 'function') {
        ghiLogThaoTacAccDemo('Xác nhận vô bàn gặp FTE', `Issue ${issueId}: Rider xác nhận đã thấy thông báo gặp FTE (${ackVal})`);
      }
      return res.json({ success: true, isDemo: true, riderAckAt: ackVal, message: '✅ (Acc Demo) Đã xác nhận sẽ vô bàn gặp FTE!' });
    }

    await withWriteLock('RIDER_ISSUES', async () => {
      const items = await docDanhSachIssueRider(true);
      const hit = items.find(x => x.issueId === issueId && String(x.riderId || '').trim().toLowerCase() === rid.toLowerCase());
      if (!hit) {
        const err = new Error('Không tìm thấy thông báo Issue của bạn!');
        err.statusCode = 404;
        throw err;
      }
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        range: `'${ISSUE_RIDER_SHEET_TAB}'!N${hit.rowNum}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[ackVal]] }
      });
      cachedRiderIssuesData = null;
      lastRiderIssuesFetchTs = 0;
    });
    return res.json({ success: true, riderAckAt: ackVal, message: '✅ Đã ghi nhận bạn đã xem thông báo — vui lòng vô bàn gặp FTE xử lý nhé!' });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Lỗi xác nhận thông báo!' });
  }
});

// API 4: STAFF LẤY DANH SÁCH NOTE XỬ LÝ ISSUE RIDER
app.get('/api/rider-issues/list', requireStaff, async (req, res) => {
  try {
    const force = req.query.force === '1';
    const items = await docDanhSachIssueRider(force);
    const stats = {
      total: items.length,
      waiting: items.filter(x => x.status === 'Chờ gặp FTE').length,
      processing: items.filter(x => x.status === 'Đang xử lý').length,
      done: items.filter(x => x.status === 'Đã xử lý xong' || x.status === 'Bỏ qua / Hợp lệ').length,
      alertingRider: items.filter(x => x.alertRider).length
    };
    return res.json({
      success: true,
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_VI_PHAM_ID}/edit?gid=0#gid=0`,
      tabName: ISSUE_RIDER_SHEET_TAB,
      stats,
      lastChotNgoaiKhoSummary,
      items
    });
  } catch (err) {
    return res.status(500).json({ success: false, items: [], message: 'Lỗi đọc danh sách Issue Rider: ' + err.message });
  }
});

// API 5: STAFF TẠO MỚI 1 TRƯỜNG HỢP XỬ LÝ ISSUE RIDER
app.post('/api/rider-issues/create', requireStaff, async (req, res) => {
  try {
    const fteName = layTenFteTuSession(req, req.body?.fteName);
    const loaiIssue = String(req.body?.loaiIssue || 'Issue vận hành').trim();
    const riderId = String(req.body?.riderId || '').trim();
    const riderName = String(req.body?.riderName || '').normalize('NFC').trim();
    const ca = String(req.body?.ca || '—').trim();
    const quan = String(req.body?.quan || '—').trim();
    const maDonStr = String(req.body?.maDonStr || '').trim();
    const maDonList = maDonStr ? maDonStr.split(/[\s,;\n]+/).map(x => x.trim()).filter(Boolean) : [];
    const chiTiet = String(req.body?.chiTiet || '').trim();
    const noteFte = String(req.body?.noteFte || '').trim();
    const outcome = String(req.body?.outcome || '').trim();
    const status = String(req.body?.status || 'Chờ gặp FTE').trim();
    const alertRider = req.body?.alertRider !== false && status !== 'Đã xử lý xong' && status !== 'Bỏ qua / Hợp lệ';

    if (!riderId && !riderName) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập Mã Rider hoặc Họ tên Rider!' });
    }
    const vn = getNowVNParts();
    const dedupKey = `MANUAL|${vn.isoDay}|${Date.now()}|${riderId || riderName}`;
    await upsertRiderIssuesBatch([{
      ngay: vn.ngayVN,
      gioTao: vn.gioChot,
      loaiIssue,
      riderId,
      riderName: riderName || riderId,
      ca,
      quan,
      soDon: maDonList.length,
      maDonStr: maDonList.join(', '),
      chiTiet: chiTiet || noteFte || loaiIssue,
      status,
      alertRider,
      outcome,
      noteFte,
      dedupKey
    }], fteName);

    if (alertRider && riderId) {
      guiThongBaoPushHaiChieu('RIDER', riderId, {
        title: `🚨 Mời vô bàn gặp FTE — ${loaiIssue}`,
        body: chiTiet || noteFte || 'Điều phối KV2 có yêu cầu trao đổi xử lý issue, vui lòng vô bàn gặp FTE!',
        url: '/'
      });
    }
    return res.json({ success: true, message: `✅ Đã ghi nhận Issue "${loaiIssue}" cho ${riderName || riderId}${alertRider ? ' & bật cảnh báo vô bàn gặp FTE!' : '!'}` });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tạo Issue Rider: ' + err.message });
  }
});

// API 6: STAFF CẬP NHẬT TRẠNG THÁI, NOTE FTE, HƯỚNG XỬ LÝ & BẬT/TẮT CẢNH BÁO RIDER
app.post('/api/rider-issues/update', requireStaff, async (req, res) => {
  try {
    const fteName = layTenFteTuSession(req, req.body?.fteName);
    const issueId = String(req.body?.issueId || '').trim();
    if (!issueId) return res.status(400).json({ success: false, message: 'Thiếu mã Issue ID!' });
    const vn = getNowVNParts();

    await withWriteLock('RIDER_ISSUES', async () => {
      const items = await docDanhSachIssueRider(true);
      const hit = items.find(x => x.issueId === issueId);
      if (!hit) {
        const err = new Error('Không tìm thấy bản ghi Issue trên Sheet!');
        err.statusCode = 404;
        throw err;
      }
      const nextStatus = req.body?.status !== undefined ? String(req.body.status).trim() : hit.status;
      const isClosed = nextStatus === 'Đã xử lý xong' || nextStatus === 'Bỏ qua / Hợp lệ';
      const nextAlert = isClosed
        ? false
        : (req.body?.alertRider !== undefined ? Boolean(req.body.alertRider) : hit.alertRider);
      const nextOutcome = req.body?.outcome !== undefined ? String(req.body.outcome).trim() : hit.outcome;
      const nextNote = req.body?.noteFte !== undefined ? String(req.body.noteFte).trim() : hit.noteFte;

      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_VI_PHAM_ID,
        range: `'${ISSUE_RIDER_SHEET_TAB}'!L${hit.rowNum}:R${hit.rowNum}`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [[
            nextStatus,
            nextAlert ? 'BẬT' : 'TẮT',
            hit.riderAckAt || '',
            nextOutcome,
            nextNote,
            fteName,
            `${vn.gioChot} ${vn.ngayVN}`
          ]]
        }
      });
      cachedRiderIssuesData = null;
      lastRiderIssuesFetchTs = 0;
    });
    return res.json({ success: true, updatedBy: fteName, updatedAt: `${vn.gioChot} ${vn.ngayVN}`, message: '✅ Đã lưu Note & trạng thái xử lý Issue Rider lên Sheet!' });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Lỗi cập nhật Issue Rider!' });
  }
});

// ================= TOP 6 OPS PRO: ACTION QUEUE, BÀN GIAO CA, KPI FTE & QUẬN, RADAR RỦI RO RIDER & QUẢN LÝ APK/TWA =================
const SHIFT_HANDOVER_TAB = 'BAN_GIAO_CA_KV2';
const SHIFT_HANDOVER_HEADERS = [
  'Handover ID', 'Ngày', 'Giờ tạo', 'Chiều giao ca', 'Phạm vi Quận',
  'Người giao ca', 'Đơn tồn', 'GHQĐ tồn', 'Issue mở', 'Đơn OFF chờ',
  'BK đã xếp / Thiếu BK', 'Tóm tắt theo Quận (JSON)', 'Ghi chú giao ca',
  'Trạng thái', 'Người nhận ca', 'Giờ nhận ca', 'Ghi chú nhận ca'
];

const RIDER_RISK_LOG_TAB = 'RIDER_RISK_FOLLOWUP';
const RIDER_RISK_LOG_HEADERS = [
  'Log ID', 'Ngày', 'Giờ', 'Mã Rider', 'Tên Rider', 'Quận',
  'Điểm rủi ro', 'Hành động FTE', 'Trạng thái', 'Ghi chú trao đổi', 'FTE thực hiện'
];

const APP_CONFIG_TAB = 'CAU_HINH_APP_KV2';
const APP_CONFIG_HEADERS = ['Key', 'Value', 'UpdatedBy', 'UpdatedAt'];

const opsProTabReady = {};
let cachedShiftHandovers = null;
let lastShiftHandoversTs = 0;
let cachedRiderRiskLogs = null;
let lastRiderRiskLogsTs = 0;
let cachedApkConfigMap = null;
let lastApkConfigTs = 0;

async function damBaoTabOpsLog(tabName, headers) {
  if (opsProTabReady[tabName]) return;
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_OPS_LOG_ID,
    fields: 'sheets.properties(title,sheetId)'
  });
  const exists = (meta.data.sheets || []).some(s => s.properties?.title === tabName);
  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_OPS_LOG_ID,
      requestBody: {
        requests: [{
          addSheet: {
            properties: { title: tabName, gridProperties: { rowCount: 1500, columnCount: Math.max(headers.length + 2, 10) } }
          }
        }]
      }
    });
  }
  const lastCol = String.fromCharCode(64 + headers.length);
  const hdrRes = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_OPS_LOG_ID,
    range: `'${tabName}'!A1:${lastCol}1`
  });
  const r1 = (hdrRes.data.values && hdrRes.data.values[0]) || [];
  if (!r1[0] || r1.length < headers.length) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_OPS_LOG_ID,
      range: `'${tabName}'!A1:${lastCol}1`,
      valueInputOption: 'RAW',
      requestBody: { values: [headers] }
    });
  }
  opsProTabReady[tabName] = true;
}

function chuanHoaQuanOpsPro(qRaw) {
  const s = String(qRaw || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
  if (!s) return '';
  if (s.includes('binh thanh') || s === 'bt') return 'Bình Thạnh';
  const m = s.match(/(?:quan|q\.?)\s*([2479])/);
  if (m) return `Quận ${m[1]}`;
  if (s === '2' || s === '4' || s === '7' || s === '9') return `Quận ${s}`;
  return '';
}

function parseDistrictFilterQuery(req) {
  const raw = String(req.query?.districts || '').trim();
  if (!raw) return [];
  return raw.split(',').map(s => chuanHoaQuanOpsPro(s)).filter(Boolean);
}

function matchesDistrictListOps(districtVal, filterList) {
  if (!Array.isArray(filterList) || filterList.length === 0) return true;
  const norm = chuanHoaQuanOpsPro(districtVal);
  if (!norm) return true;
  return filterList.includes(norm);
}

async function docCauHinhApkTuSheet(force = false) {
  if (!force && cachedApkConfigMap && (Date.now() - lastApkConfigTs < 120000)) {
    return cachedApkConfigMap;
  }
  const cfg = {
    apkDownloadUrl: String(process.env.APP_ANDROID_APK_URL || '').trim(),
    apkVersion: String(process.env.APP_ANDROID_APK_VERSION || '1.0.0').trim(),
    apkPackageName: String(process.env.ANDROID_APK_PACKAGE_NAME || 'vn.spx.kv2.dieuphoi').trim(),
    apkSha256Fingerprints: String(process.env.ANDROID_APK_SHA256_FINGERPRINTS || '').trim(),
    apkReleaseNotes: '',
    updatedBy: '',
    updatedAt: ''
  };
  try {
    await damBaoTabOpsLog(APP_CONFIG_TAB, APP_CONFIG_HEADERS);
    const resSheet = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_OPS_LOG_ID,
      range: `'${APP_CONFIG_TAB}'!A2:D50`
    });
    (resSheet.data.values || []).forEach(r => {
      const k = String(r[0] || '').trim();
      const v = String(r[1] || '').trim();
      if (!k) return;
      if (k === 'APP_ANDROID_APK_URL' && v) cfg.apkDownloadUrl = v;
      else if (k === 'APP_ANDROID_APK_VERSION' && v) cfg.apkVersion = v;
      else if (k === 'ANDROID_APK_PACKAGE_NAME' && v) cfg.apkPackageName = v;
      else if (k === 'ANDROID_APK_SHA256_FINGERPRINTS' && v) cfg.apkSha256Fingerprints = v;
      else if (k === 'APP_ANDROID_APK_NOTES') cfg.apkReleaseNotes = v;
      if (r[2]) cfg.updatedBy = String(r[2]).trim();
      if (r[3]) cfg.updatedAt = String(r[3]).trim();
    });
  } catch (e) {}
  cachedApkConfigMap = cfg;
  lastApkConfigTs = Date.now();
  return cfg;
}

async function docDanhSachBanGiaoCa(force = false) {
  if (!force && cachedShiftHandovers && (Date.now() - lastShiftHandoversTs < 45000)) {
    return cachedShiftHandovers;
  }
  await damBaoTabOpsLog(SHIFT_HANDOVER_TAB, SHIFT_HANDOVER_HEADERS);
  const resSheet = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_OPS_LOG_ID,
    range: `'${SHIFT_HANDOVER_TAB}'!A2:Q`
  });
  const rows = resSheet.data.values || [];
  const items = [];
  rows.forEach((r, idx) => {
    const id = cleanZeroVal(r[0]);
    if (!id) return;
    let byDistrict = {};
    try { byDistrict = JSON.parse(r[11] || '{}'); } catch (e) {}
    items.push({
      rowNum: idx + 2,
      handoverId: id,
      ngay: cleanZeroVal(r[1]),
      gioTao: cleanZeroVal(r[2]),
      chieuGiaoCa: cleanZeroVal(r[3]) || 'COT1 → COT2',
      phamViQuan: cleanZeroVal(r[4]) || 'Toàn KV2',
      nguoiGiao: cleanZeroVal(r[5]),
      donTon: parseIntSheetNum(r[6]),
      ghqdTon: parseIntSheetNum(r[7]),
      issueMo: parseIntSheetNum(r[8]),
      donOffCho: parseIntSheetNum(r[9]),
      bkSummary: cleanZeroVal(r[10]),
      byDistrict,
      ghiChuGiao: cleanZeroVal(r[12]),
      trangThai: cleanZeroVal(r[13]) || 'Chờ nhận ca',
      nguoiNhan: cleanZeroVal(r[14]),
      gioNhan: cleanZeroVal(r[15]),
      ghiChuNhan: cleanZeroVal(r[16])
    });
  });
  items.reverse();
  cachedShiftHandovers = items;
  lastShiftHandoversTs = Date.now();
  return items;
}

async function docDanhSachRiderRiskLog(force = false) {
  if (!force && cachedRiderRiskLogs && (Date.now() - lastRiderRiskLogsTs < 45000)) {
    return cachedRiderRiskLogs;
  }
  await damBaoTabOpsLog(RIDER_RISK_LOG_TAB, RIDER_RISK_LOG_HEADERS);
  const resSheet = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_OPS_LOG_ID,
    range: `'${RIDER_RISK_LOG_TAB}'!A2:K`
  });
  const rows = resSheet.data.values || [];
  const items = [];
  rows.forEach((r, idx) => {
    const id = cleanZeroVal(r[0]);
    const riderId = cleanZeroVal(r[3]);
    if (!id && !riderId) return;
    items.push({
      rowNum: idx + 2,
      logId: id,
      ngay: cleanZeroVal(r[1]),
      gio: cleanZeroVal(r[2]),
      riderId,
      riderName: cleanZeroVal(r[4]),
      quan: cleanZeroVal(r[5]),
      riskScore: parseIntSheetNum(r[6]),
      actionType: cleanZeroVal(r[7]),
      status: cleanZeroVal(r[8]) || 'Đã gọi trao đổi',
      note: cleanZeroVal(r[9]),
      fteName: cleanZeroVal(r[10])
    });
  });
  items.reverse();
  cachedRiderRiskLogs = items;
  lastRiderRiskLogsTs = Date.now();
  return items;
}

// 1. HÀNG ĐỢI "VIỆC ĐỎ TRONG CA" (LIVE OPS ACTION QUEUE) THEO QUẬN FTE
async function buildLiveOpsActionQueue(districtFilter = [], force = false) {
  const vnNow = getNowVNParts();
  const todayDDMM = vnNow.ngayVN.substring(0, 5);
  const [riderPack, anomalies, xinOffRows, issues, ghqdList] = await Promise.all([
    fetchRiderDataCached(false).catch(() => null),
    computeOpsAnomaliesData(force).catch(() => null),
    layDuLieuSheetXinOff(false).catch(() => []),
    docDanhSachIssueRider(false).catch(() => []),
    docDanhSachGhqdTuSheet().catch(() => [])
  ]);

  const riders = riderPack?.data?.riders || [];
  const riderById = new Map();
  const kv2IdSet = new Set();
  const kv2NameSet = new Set();
  riders.forEach(r => {
    const rid = String(r.id || '').trim();
    if (!rid) return;
    riderById.set(rid, r);
    if (!isDemoRiderId(rid)) {
      kv2IdSet.add(rid);
      const nk = boDauChuanServer(r.name || '');
      if (nk) kv2NameSet.add(nk);
    }
  });
  const kv2SetObj = { idSet: kv2IdSet, nameSet: kv2NameSet, count: kv2IdSet.size };
  const normCaLabel = (rawCa, rdFallback) => {
    const s = String(rawCa || rdFallback?.ca || '').toUpperCase();
    if (s.includes('2')) return 'COT 2';
    if (s.includes('1')) return 'COT 1';
    return '';
  };

  const items = [];
  const counts = {
    total: 0,
    bkWrongRoute: 0,
    ngoaiKho: 0,
    ngoaiKhoSpx: 0,
    treCot1: 0,
    treCot2: 0,
    otherIssue: 0,
    ghqd: 0,
    offPending: 0,
    highTonNoBk: 0
  };

  // (A) BK quét sai tuyến > 85%
  ((anomalies && anomalies.bkWrongRouteAlerts) || []).forEach(a => {
    const rd = riderById.get(String(a.id || '').trim());
    const q = chuanHoaQuanOpsPro(a.quanGiao || rd?.quanDeli || '');
    if (!matchesDistrictListOps(q, districtFilter)) return;
    counts.bkWrongRoute++;
    items.push({
      id: `BK_WRONG_${a.id}`,
      category: 'BK_WRONG_ROUTE',
      severity: 'CRITICAL',
      badge: `🚨 BK sai tuyến >85% (${a.scanDateDDMM || ''})`,
      district: q || a.quanGiao || 'KV2',
      ca: normCaLabel(a.ca, rd),
      title: `${a.name} (${a.id}) quét sai ${a.wrongPct}% (${a.wrongCount}/${a.totalScanned || a.totalOrders || 0} đơn)`,
      detail: `Xếp tuyến: ${(a.assignedRoutes || []).join(', ') || a.assignedRoutesText || '—'} → Đang quét: ${a.actualAreasSummary || a.scannedWardsText || '—'}`,
      actionType: 'OPEN_ANOMALIES',
      actionLabel: 'Mở Đối soát BK'
    });
  });

    // (B) Phân tách rõ (VÀ CHẶN ĐƠN NGÀY CŨ KHI QUA 00:00 CHƯA CÓ ĐƠN NGÀY MỚI!):
    // - NGOAI_KHO_SPX: Quét ngoài kho đã chốt SPX (không có LMHub_Delivery_transfer)
    // - NGOAI_KHO_LIVE: Nghi vấn quét ngoài kho sau 13h45 (COT1) / sau 17h45 (COT2) chưa chốt SPX
    // - TRE_COT1: Quét trễ COT 1 trong khung 13h30–13h45 (ở lại kho trễ)
    // - TRE_COT2: Quét trễ COT 2 trong khung 17h30–17h45 (ở lại kho trễ)
    const perf = lastValidPerformanceResponse || {};
    const isPerfStaleDay = Boolean(perf.isStalePrevDayData);
    const nkLive = isPerfStaleDay ? [] : (((perf.canhBaoVanHanh?.ngoaiKho?.allList && perf.canhBaoVanHanh.ngoaiKho.allList.length)
      ? perf.canhBaoVanHanh.ngoaiKho.allList
      : (perf.canhBaoVanHanh?.ngoaiKho?.top20List || [])));
    const tcLive = isPerfStaleDay ? [] : (perf.canhBaoVanHanh?.treCot?.list || []);
    const openNkIssueIds = new Set();
    (issues || []).forEach(it => {
      if (it.status === 'Đã xử lý xong' || it.status === 'Bỏ qua / Hợp lệ') return;
      const rd = riderById.get(String(it.riderId || '').trim());
      const q = chuanHoaQuanOpsPro(it.quan || rd?.quanDeli || '');
      if (!matchesDistrictListOps(q, districtFilter)) return;
      const isNkSpx = it.loaiIssue === 'Quét ngoài kho';
      if (isNkSpx) {
        openNkIssueIds.add(String(it.riderId || '').trim());
        counts.ngoaiKhoSpx++;
      } else {
        counts.otherIssue++;
      }
      counts.ngoaiKho++;
      items.push({
        id: `ISSUE_${it.issueId}`,
        category: isNkSpx ? 'NGOAI_KHO_SPX' : 'OTHER_ISSUE',
        parentCategory: 'NGOAI_KHO',
        severity: isNkSpx ? 'CRITICAL' : 'HIGH',
        badge: isNkSpx ? '🚨 Quét ngoài kho (Chốt SPX)' : `📋 Issue: ${it.loaiIssue}`,
        district: q || it.quan || 'KV2',
        ca: normCaLabel(it.ca, rd),
        title: `${it.riderName} (${it.riderId}) • ${it.soDon || 1} đơn — ${it.status}`,
        detail: it.chiTiet || it.noteFte || 'Đang chờ FTE xử lý / mời Rider vô bàn',
        actionType: 'OPEN_ISSUES',
        actionLabel: 'Xử lý Issue RD'
      });
    });
    nkLive.forEach(r => {
      const rid = String(r.id || '').trim();
      if (!rid || openNkIssueIds.has(rid)) return;
      const rd = riderById.get(rid);
      const q = chuanHoaQuanOpsPro(r.quanGiao || rd?.quanDeli || '');
      if (!matchesDistrictListOps(q, districtFilter)) return;
      const caNorm = normCaLabel(r.ca, rd) || 'COT 1';
      const isCot2 = caNorm === 'COT 2';
      counts.ngoaiKho++;
      counts.ngoaiKhoLive = (counts.ngoaiKhoLive || 0) + 1;
      const soDonNk = Number(r.soDonNgoaiKho || r.soDon || 0);
      const gioMuon = r.gioQuetMuonNhat || r.gioMuonNhat || '';
      items.push({
        id: `NK_LIVE_${rid}`,
        category: 'NGOAI_KHO_LIVE',
        parentCategory: 'NGOAI_KHO',
        severity: 'CRITICAL',
        badge: isCot2 ? '🚨 Nghi ngoài kho COT 2 (>17h45)' : '🚨 Nghi ngoài kho COT 1 (>13h45)',
        district: q || r.quanGiao || 'KV2',
        ca: caNorm,
        title: `${r.name} (${rid}) có ${soDonNk} đơn quét sau ${isCot2 ? '17h45' : '13h45'}${gioMuon ? ` (${gioMuon})` : ''}`,
        detail: 'Quét quá mốc 13h45/17h45 — Bấm Soi & Chốt SPX để kiểm tra log LMHub_Delivery_transfer',
        actionType: 'OPEN_PERF_NGOAI_KHO',
        actionLabel: 'Chốt Ngoài Kho SPX'
      });
    });
    tcLive.forEach(r => {
      const rid = String(r.id || '').trim();
      if (!rid) return;
      const rd = riderById.get(rid);
      const q = chuanHoaQuanOpsPro(r.quanGiao || rd?.quanDeli || '');
      if (!matchesDistrictListOps(q, districtFilter)) return;
      const caNorm = normCaLabel(r.ca, rd) || 'COT 1';
      const isCot2 = caNorm === 'COT 2';
      if (isCot2) counts.treCot2++; else counts.treCot1++;
      const soDonTc = Number(r.soDonTreCot || 0);
      const gioMuon = r.gioQuetMuonNhat || '';
      items.push({
        id: `TC_LIVE_${rid}`,
        category: isCot2 ? 'TRE_COT2' : 'TRE_COT1',
        parentCategory: 'TRE_COT',
        severity: 'MEDIUM',
        badge: isCot2 ? '🌙 Trễ COT 2 (17h30–17h45)' : '☀️ Trễ COT 1 (13h30–13h45)',
        district: q || r.quanGiao || 'KV2',
        ca: caNorm,
        title: `${r.name} (${rid}) có ${soDonTc} đơn quét trễ COT ${isCot2 ? '(17h30–17h45)' : '(13h30–13h45)'}${gioMuon ? ` • Muộn nhất ${gioMuon}` : ''}`,
        detail: 'Rider ở lại kho trễ (chưa vượt mốc ngoài kho 13h45/17h45) — Nhắc nhở đúng giờ COT',
        actionType: 'OPEN_PERF_TRE_COT',
        actionLabel: 'Xem Quét Trễ COT'
      });
    });

  // (C) Đơn GHQĐ vẫn còn tại Hub chưa đổi trạng thái — CHỈ giữ đơn của Rider thuộc KV2 trong 2 ngày chốt gần nhất
  const ghqdItemsArr = Array.isArray(ghqdList) ? ghqdList : (Array.isArray(ghqdList?.items) ? ghqdList.items : []);
  const recentGhqdDates = new Set(Array.isArray(ghqdList?.availableDates) ? ghqdList.availableDates.slice(0, 2) : []);
  const ghqdByRider = new Map();
  ghqdItemsArr.forEach(it => {
    if (!isGhqdOrderBelongsToKv2(it, kv2SetObj)) return;
    if (recentGhqdDates.size > 0 && it.ngayChot && !recentGhqdDates.has(it.ngayChot)) return;
    if (!laDonGhqdConCanBaoRider(it)) return;
    const rid = String(it.driverId || it.riderId || '').trim();
    const rNameGhqd = String(it.driverName || it.riderName || '').trim();
    const rd = riderById.get(rid);
    const q = chuanHoaQuanOpsPro(rd?.quanDeli || it.quan || '');
    if (!matchesDistrictListOps(q, districtFilter)) return;
    const key = rid || rNameGhqd || it.orderId;
    if (!ghqdByRider.has(key)) {
      ghqdByRider.set(key, {
        riderId: rid,
        riderName: rNameGhqd || rd?.name || rid,
        district: q || rd?.quanDeli || 'KV2',
        ca: normCaLabel('', rd),
        total: 0,
        hvCount: 0,
        unexplained: 0
      });
    }
    const g = ghqdByRider.get(key);
    g.total++;
    if (it.isHv || String(it.highValue || '').toUpperCase() === 'YES') g.hvCount++;
    if (!String(it.riderExplain || '').trim()) g.unexplained++;
  });
  Array.from(ghqdByRider.values())
    .sort((a, b) => (b.hvCount - a.hvCount) || (b.unexplained - a.unexplained) || (b.total - a.total))
    .slice(0, 20)
    .forEach(g => {
      counts.ghqd += g.total;
      items.push({
        id: `GHQD_${g.riderId || g.riderName}`,
        category: 'GHQD_PENDING',
        severity: (g.hvCount > 0 || g.unexplained > 0) ? 'CRITICAL' : 'HIGH',
        badge: g.hvCount > 0 ? `📦 GHQĐ (${g.hvCount} HV)` : '📦 GHQĐ còn tồn Hub',
        district: g.district,
        ca: g.ca,
        title: `${g.riderName} (${g.riderId || '—'}): ${g.total} đơn GHQĐ còn tại Hub`,
        detail: g.unexplained > 0 ? `⚠️ ${g.unexplained}/${g.total} đơn chưa có giải trình Rider` : 'Đã có giải trình — cần FTE theo dõi & recheck',
        actionType: 'OPEN_GHQD',
        actionLabel: 'Mở GHQĐ 22h'
      });
    });

  // (D) Đơn xin OFF chờ duyệt (ưu tiên Trùng slot / Đột xuất)
  (Array.isArray(xinOffRows) ? xinOffRows : []).forEach(r => {
    const st = String(r[7] || r.trangThai || 'Chờ duyệt').trim();
    const stL = st.toLowerCase();
    if (!stL.includes('chờ') && !stL.includes('bổ sung')) return;
    const rid = String(r[1] || r.riderId || '').trim();
    const rName = String(r[2] || r.riderName || rid).trim();
    if (!rid && !rName) return;
    const ngayNghi = String(r[3] || r.ngayNghi || '').trim();
    const lyDo = String(r[5] || r.lyDo || '').trim();
    const rd = riderById.get(rid);
    const q = chuanHoaQuanOpsPro(rd?.quanDeli || rd?.quanPick || '');
    if (!matchesDistrictListOps(q, districtFilter)) return;
    const isUrgent = /trùng slot|đột xuất|vượt 1 ngày/i.test(`${lyDo} ${r[6] || ''}`);
    counts.offPending++;
    items.push({
      id: `OFF_${rid}_${ngayNghi}`,
      category: 'OFF_CONFLICT',
      severity: isUrgent ? 'HIGH' : 'MEDIUM',
      badge: isUrgent ? '⚡ Đơn OFF nóng/trùng slot' : '📝 Đơn OFF chờ duyệt',
      district: q || rd?.quanDeli || 'KV2',
      ca: normCaLabel('', rd),
      title: `${rName} (${rid}) xin OFF ${ngayNghi}`,
      detail: lyDo ? lyDo.slice(0, 110) : 'Chờ FTE xem và duyệt',
      actionType: 'OPEN_DUYET_OFF',
      actionLabel: 'Duyệt đơn OFF'
    });
  });

  // (E) Tuyến Rider OFF hôm nay còn tồn hàng cao nhưng CHƯA xếp Backup Deli
  const hh = lastValidHangHoaResponse || lastValidHangHoaPack?.data || {};
  const pendingOrders = Array.isArray(hh.cachedInboundOrders) ? hh.cachedInboundOrders : [];
  const tonByZone = {};
  pendingOrders.forEach(o => {
    const z = String(o.zone || o.sortCode || '').trim().toUpperCase();
    if (z) tonByZone[z] = (tonByZone[z] || 0) + 1;
  });
  const assignedGocIds = new Set();
  const bkRows = cachedBkSheetRows.DELI?.rows || [];
  bkRows.forEach(r => {
    if (!khopNgayBackup(String(r[0] || ''), todayDDMM)) return;
    const idGoc = String(r[1] || '').trim();
    if (idGoc && idGoc !== 'HỦY GÁN') assignedGocIds.add(idGoc);
  });
  riders.forEach(rd => {
    const rid = String(rd.id || '').trim();
    if (!rid || isDemoRiderId(rid) || assignedGocIds.has(rid)) return;
    const schedToday = String((rd.dailySchedule && (rd.dailySchedule[todayDDMM] || rd.dailySchedule[vnNow.ngayVN])) || '').trim().toLowerCase();
    if (!schedToday.includes('off')) return;
    const q = chuanHoaQuanOpsPro(rd.quanDeli || '');
    if (!matchesDistrictListOps(q, districtFilter)) return;
    const zones = String(rd.tuyenDeli || rd.tuyenPick || '').split(/[,;/\s]+/).map(x => x.trim().toUpperCase()).filter(Boolean);
    let ton = 0;
    zones.forEach(z => { ton += (tonByZone[z] || 0); });
    if (ton >= 5) {
      counts.highTonNoBk++;
      items.push({
        id: `NOBK_${rid}`,
        category: 'HIGH_TON_NO_BK',
        severity: ton >= 15 ? 'CRITICAL' : 'HIGH',
        badge: `🛡️ Thiếu BK (Tồn ${ton} đơn)`,
        district: q || rd.quanDeli || 'KV2',
        ca: normCaLabel('', rd),
        title: `${rd.name} (${rid}) OFF hôm nay — chưa xếp BK Deli`,
        detail: `Phường ${rd.phuongDeli || '—'} • Zone: ${zones.slice(0, 3).join(', ') || '—'} • Tồn chưa quét: ${ton} đơn`,
        actionType: 'OPEN_XEP_BK',
        actionLabel: 'Xếp BK Deli'
      });
    }
  });

  const sevRank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  items.sort((a, b) => (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9));
  counts.total = items.length;
  return {
    success: true,
    updatedAt: `${vnNow.gioChot} ${vnNow.ngayVN}`,
    districts: districtFilter,
    counts,
    items: items.slice(0, 220)
  };
}

app.get('/api/ops-pro/auto-health', requireStaff, async (req, res) => {
  try {
    const vn = getNowVNParts();
    const vpDoneToday = Array.from(autoArchiveViPhamTracker.completedSlotsByDay.get(vn.isoDay) || []);
    const rcDoneToday = Array.from(ghqdAutoTracker.lastRecheckSlotsByDay.get(vn.isoDay) || []);
    const paDoneToday = Array.from(pendingRemindPushTracker.sentKeys || []).filter(k => k.startsWith(vn.isoDay));
    const offRemDoneToday = Array.from(weeklyOffRemindTracker.sentKeys || []).filter(k => k.startsWith(vn.isoDay));

    // Kiểm tra nhanh có Cookie SPX trong RAW COOKIE hay không (nhẹ, không tốn nhiều quota)
    let spxCookieStatus = { ok: false, message: 'Chưa kiểm tra' };
    try {
      const creds = await spxCrawler.readSpxCredentialsFromSheet(sheets, SPREADSHEET_DOI_DES_ID);
      spxCookieStatus = {
        ok: Boolean(creds && creds.cookie && creds.cookie.length > 30),
        message: creds?.cookie ? `Đã nạp Cookie SPX (${creds.cookie.length} ký tự)` : 'Thiếu Cookie SPX trong RAW COOKIE!'
      };
    } catch (ce) {
      spxCookieStatus = { ok: false, message: ce.message || 'Lỗi đọc RAW COOKIE' };
    }

    const memMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
    const uptimeMins = Math.round(process.uptime() / 60);
    const hotStats = (typeof hotStore !== 'undefined' && typeof hotStore.getStats === 'function') ? hotStore.getStats() : null;

    const jobs = [
      {
        id: 'AUTO_VI_PHAM',
        name: 'Auto Lưu Báo Cáo Vi Phạm (Sheet1)',
        schedule: '14:00 (COT1) • 18:30 (COT2) • 22:45 (Chốt ngày)',
        status: autoArchiveViPhamTracker.lastError ? 'WARN' : 'OK',
        todayDone: vpDoneToday.length > 0 ? vpDoneToday.join(', ') : 'Chưa tới mốc hôm nay',
        lastRun: autoArchiveViPhamTracker.lastAutoSaveAt || 'Chưa chạy trong phiên này',
        detail: autoArchiveViPhamTracker.lastError || autoArchiveViPhamTracker.lastAutoSaveMsg || 'Sẵn sàng tự chốt + cơ chế tự thử lại 3 lần'
      },
      {
        id: 'AUTO_GHQD_22H',
        name: 'Auto Export GHQĐ 22h00 (52-HCM SDD-01 Hub)',
        schedule: '22:00 – 23:50 hằng ngày',
        status: ghqdAutoTracker.lastError ? 'ERROR' : (spxCookieStatus.ok ? 'OK' : 'WARN'),
        todayDone: ghqdAutoTracker.lastExportDay === vn.ngayVN ? `Đã chốt (${vn.ngayVN})` : 'Chờ tới 22:00',
        lastRun: ghqdAutoTracker.lastExportAt || (ghqdAutoTracker.lastExportDay ? `Ngày ${ghqdAutoTracker.lastExportDay}` : 'Chưa chạy trong phiên này'),
        detail: ghqdAutoTracker.lastError || ghqdAutoTracker.lastExportMsg || 'Tự bắt 22h00 + thử lại tối đa 3 lần nếu SPX lỗi'
      },
      {
        id: 'AUTO_GHQD_RECHECK',
        name: 'Auto Recheck Trạng Thái GHQĐ',
        schedule: '08:30 • 12:00 hằng ngày',
        status: ghqdAutoTracker.lastRecheckError ? 'ERROR' : (spxCookieStatus.ok ? 'OK' : 'WARN'),
        todayDone: rcDoneToday.length > 0 ? rcDoneToday.join(', ') : 'Chờ 08:30 / 12:00',
        lastRun: ghqdAutoTracker.lastRecheckAt || 'Chưa chạy trong phiên này',
        detail: ghqdAutoTracker.lastRecheckError || ghqdAutoTracker.lastRecheckMsg || 'Lọc current_station 52-HCM SDD-01 Hub, tự thử lại nếu lỗi'
      },
      {
        id: 'AUTO_GOLDEN_HOUR',
        name: 'Auto Cảnh Báo Khung Giờ Vàng (Ngoài kho / OFF quét / BK sai tuyến)',
        schedule: '13:35 (COT1) • 17:35 (COT2)',
        status: goldenHourAutoTracker.lastError ? 'ERROR' : 'OK',
        todayDone: goldenHourAutoTracker.lastSlotKey || 'Chờ 13:35 / 17:35',
        lastRun: goldenHourAutoTracker.lastRunAt || 'Chưa tới mốc',
        detail: goldenHourAutoTracker.lastError || goldenHourAutoTracker.lastMsg
      },
      {
        id: 'AUTO_PENDING_PUSH',
        name: 'Auto Push Nhắc Chụp Báo Cáo Pending Attempt',
        schedule: '13:30 (COT1) • 17:30 (COT2)',
        status: 'OK',
        todayDone: paDoneToday.length > 0 ? paDoneToday.map(x => x.split('|')[1]).join(', ') : 'Chờ 13:30 / 17:30',
        lastRun: pendingRemindPushTracker.lastSentAt || 'Chưa tới mốc',
        detail: 'Đẩy Push cho toàn bộ FTE/Admin đúng giờ chụp báo cáo'
      },
      {
        id: 'AUTO_OFF_REMIND',
        name: 'Auto Push Mở Cổng & Nhắc Rider Chưa ĐK OFF Tuần Sau',
        schedule: 'T5 08:00 (Mở cổng) & 18:00 • T6 08:30 & 18:00 • T7 09:00, 15:00 & 20:00',
        status: weeklyOffRemindTracker.lastError ? 'WARN' : 'OK',
        todayDone: offRemDoneToday.length > 0 ? offRemDoneToday.join(', ') : 'Theo lịch T5–T7',
        lastRun: weeklyOffRemindTracker.lastSentAt || 'Chưa tới mốc T5–T7',
        detail: weeklyOffRemindTracker.lastError || weeklyOffRemindTracker.lastMsg || 'Tự báo mở cổng T5 & nhắc định kỳ đúng Rider chưa đăng ký OFF/FULL tuần sau'
      },
      {
        id: 'CHOT_NGOAI_KHO_JOB',
        name: 'Tiến Trình Chốt Ngoài Kho SPX (LMHub_Delivery_transfer)',
        schedule: 'Chạy nền theo yêu cầu (có thanh tiến độ live)',
        status: chotNgoaiKhoJob.error ? 'ERROR' : (chotNgoaiKhoJob.running ? 'RUNNING' : 'OK'),
        todayDone: chotNgoaiKhoJob.running ? `Đang chạy ${chotNgoaiKhoJob.doneFetch}/${chotNgoaiKhoJob.toFetchCount}` : (lastChotNgoaiKhoSummary ? `Xong ${lastChotNgoaiKhoSummary.totalChecked} đơn` : 'Đang rảnh'),
        lastRun: lastChotNgoaiKhoSummary?.checkedAt || 'Chưa chạy',
        detail: chotNgoaiKhoJob.error || lastChotNgoaiKhoSummary?.message || 'Chạy nền 6 luồng song song, không bao giờ timeout Render'
      }
    ];

    return res.json({
      success: true,
      serverVnTime: `${vn.gioChot} ${vn.ngayVN}`,
      uptimeMins,
      memoryMb: memMb,
      spxCookieStatus,
      hotStorePending: hotStats?.pendingWrites ?? 0,
      jobs
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi kiểm tra trạng thái Auto: ' + err.message });
  }
});

app.get('/api/ops-pro/action-queue', requireStaff, async (req, res) => {
  try {
    const districtFilter = parseDistrictFilterQuery(req);
    const force = req.query.force === '1';
    const data = await buildLiveOpsActionQueue(districtFilter, force);
    const stableHash = { ...data, generatedAt: undefined, checkedAt: undefined };
    return sendJsonWithEtag(req, res, data, stableHash);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tổng hợp Việc Đỏ Trong Ca: ' + err.message });
  }
});

// 2. BÀN GIAO CA TỰ ĐỘNG COT1 -> COT2 (SHIFT HANDOVER LOG)
app.get('/api/ops-pro/shift-handover/draft', requireStaff, async (req, res) => {
  try {
    const districtFilter = parseDistrictFilterQuery(req);
    const vnNow = getNowVNParts();
    const todayDDMM = vnNow.ngayVN.substring(0, 5);
    const nowHour = parseInt(vnNow.gioChot.split(':')[0] || '13', 10);
    const defaultDirection = nowHour < 16 ? 'COT1 → COT2' : 'COT2 → HÔM SAU';

    const [queue, riderPack] = await Promise.all([
      buildLiveOpsActionQueue(districtFilter, false),
      fetchRiderDataCached(false).catch(() => null)
    ]);

    const hh = lastValidHangHoaResponse || lastValidHangHoaPack?.data || {};
    const pendingOrders = Array.isArray(hh.cachedInboundOrders) ? hh.cachedInboundOrders : [];
    const quanList = ['Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh'];
    const targetQuans = districtFilter.length > 0 ? quanList.filter(q => districtFilter.includes(q)) : quanList;
    const byDistrict = {};
    targetQuans.forEach(q => { byDistrict[q] = { ton: 0, hv: 0, off: 0, issue: 0, ghqd: 0 }; });

    let totalTon = 0;
    pendingOrders.forEach(o => {
      const q = chuanHoaQuanOpsPro(o.quan || o.district || '');
      if (q && byDistrict[q]) {
        byDistrict[q].ton++;
        if (String(o.isHv || '').toLowerCase() === 'yes') byDistrict[q].hv++;
        totalTon++;
      } else if (districtFilter.length === 0) {
        totalTon++;
      }
    });
    if (totalTon === 0 && districtFilter.length === 0) {
      totalTon = Number(hh.kpi?.tong ?? hh.kpi?.tongDon ?? 0);
    }

    (riderPack?.data?.riders || []).forEach(rd => {
      const q = chuanHoaQuanOpsPro(rd.quanDeli || '');
      if (!q || !byDistrict[q]) return;
      const sched = String((rd.dailySchedule && (rd.dailySchedule[todayDDMM] || rd.dailySchedule[vnNow.ngayVN])) || '').toLowerCase();
      if (sched.includes('off')) byDistrict[q].off++;
    });

    (queue.items || []).forEach(it => {
      const q = chuanHoaQuanOpsPro(it.district);
      if (!q || !byDistrict[q]) return;
      if (it.category === 'NGOAI_KHO') byDistrict[q].issue++;
      if (it.category === 'GHQD_PENDING') byDistrict[q].ghqd++;
    });

    let bkAssigned = 0;
    const bkRows = cachedBkSheetRows.DELI?.rows || [];
    const seenBk = new Set();
    bkRows.forEach(r => {
      if (!khopNgayBackup(String(r[0] || ''), todayDDMM)) return;
      const idGoc = String(r[1] || '').trim();
      const idBk = String(r[4] || '').trim();
      if (!idBk) return;
      if (idGoc === 'HỦY GÁN') seenBk.delete(idBk);
      else seenBk.add(`${idBk}|${idGoc}`);
    });
    bkAssigned = seenBk.size;

    const autoNotes = [];
    if (queue.counts.bkWrongRoute > 0) autoNotes.push(`• 🚨 ${queue.counts.bkWrongRoute} BK đang quét sai tuyến >85% cần gọi nhắc gấp.`);
    if (queue.counts.highTonNoBk > 0) autoNotes.push(`• 🛡️ ${queue.counts.highTonNoBk} tuyến OFF còn tồn cao chưa có Backup Deli.`);
    if (queue.counts.ghqd > 0) autoNotes.push(`• 📦 ${queue.counts.ghqd} đơn GHQĐ vẫn còn tại Hub cần theo dõi & recheck.`);
    if (queue.counts.ngoaiKho > 0) autoNotes.push(`• 📡 ${queue.counts.ngoaiKho} case Quét ngoài kho / Issue RD đang mở.`);
    if (queue.counts.offPending > 0) autoNotes.push(`• 📝 ${queue.counts.offPending} đơn xin OFF đang chờ duyệt.`);
    if (autoNotes.length === 0) autoNotes.push('• ✅ Tình hình ca ổn định, không có điểm đỏ tồn đọng.');

    return res.json({
      success: true,
      draft: {
        ngay: vnNow.ngayVN,
        gioTao: vnNow.gioChot,
        chieuGiaoCa: defaultDirection,
        phamViQuan: districtFilter.length > 0 ? districtFilter.join(', ') : 'Toàn KV2',
        nguoiGiao: req.user?.fullName || req.user?.username || 'FTE',
        donTon: totalTon,
        ghqdTon: queue.counts.ghqd,
        issueMo: queue.counts.ngoaiKho,
        donOffCho: queue.counts.offPending,
        bkSummary: `${bkAssigned} BK đã xếp / ${queue.counts.highTonNoBk} tuyến thiếu BK`,
        byDistrict,
        suggestedNote: autoNotes.join('\n')
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tạo nháp bàn giao ca: ' + err.message });
  }
});

app.get('/api/ops-pro/shift-handover/list', requireStaff, async (req, res) => {
  try {
    const force = req.query.force === '1';
    const items = await docDanhSachBanGiaoCa(force);
    return res.json({
      success: true,
      tabName: SHIFT_HANDOVER_TAB,
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_OPS_LOG_ID}/edit`,
      items: items.slice(0, 100)
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tải lịch sử bàn giao ca: ' + err.message });
  }
});

app.post('/api/ops-pro/shift-handover/create', requireStaff, async (req, res) => {
  try {
    const b = req.body || {};
    const vnNow = getNowVNParts();
    const handoverId = `BGC-${vnNow.ngayIso.replace(/-/g, '')}-${String(Date.now()).slice(-4)}`;
    const nguoiGiao = req.user?.fullName || req.user?.username || 'FTE';
    const chieuGiaoCa = String(b.chieuGiaoCa || 'COT1 → COT2').trim().slice(0, 60);
    const phamViQuan = String(b.phamViQuan || 'Toàn KV2').trim().slice(0, 120);
    const ghiChuGiao = String(b.ghiChuGiao || '').trim().slice(0, 1500);

    await withWriteLock('SHIFT_HANDOVER', async () => {
      await damBaoTabOpsLog(SHIFT_HANDOVER_TAB, SHIFT_HANDOVER_HEADERS);
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_OPS_LOG_ID,
        range: `'${SHIFT_HANDOVER_TAB}'!A:Q`,
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: {
          values: [[
            handoverId,
            vnNow.ngayVN,
            vnNow.gioChot,
            chieuGiaoCa,
            phamViQuan,
            nguoiGiao,
            Number(b.donTon || 0),
            Number(b.ghqdTon || 0),
            Number(b.issueMo || 0),
            Number(b.donOffCho || 0),
            String(b.bkSummary || ''),
            JSON.stringify(b.byDistrict || {}),
            ghiChuGiao,
            'Chờ nhận ca',
            '',
            '',
            ''
          ]]
        }
      });
      cachedShiftHandovers = null;
      lastShiftHandoversTs = 0;
    });

    guiThongBaoPushHaiChieu('ADMINS', null, {
      title: `🤝 Bàn giao ca ${chieuGiaoCa} (${phamViQuan})`,
      body: `${nguoiGiao} vừa chốt bàn giao ca: Tồn ${Number(b.donTon || 0)} đơn, GHQĐ ${Number(b.ghqdTon || 0)}, Issue ${Number(b.issueMo || 0)}. Vào xác nhận nhận ca!`,
      url: '/?open=handover'
    }).catch(() => {});

    return res.json({ success: true, handoverId, message: '✅ Đã lưu biên bản bàn giao ca & thông báo FTE ca sau!' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi lưu bàn giao ca: ' + err.message });
  }
});

app.post('/api/ops-pro/shift-handover/confirm', requireStaff, async (req, res) => {
  try {
    const handoverId = String(req.body?.handoverId || '').trim();
    const ghiChuNhan = String(req.body?.ghiChuNhan || '').trim().slice(0, 1000);
    if (!handoverId) return res.status(400).json({ success: false, message: 'Thiếu mã biên bản bàn giao!' });
    const nguoiNhan = req.user?.fullName || req.user?.username || 'FTE';
    const vnNow = getNowVNParts();
    const gioNhan = `${vnNow.gioChot} ${vnNow.ngayVN}`;

    await withWriteLock('SHIFT_HANDOVER', async () => {
      const list = await docDanhSachBanGiaoCa(true);
      const hit = list.find(x => x.handoverId === handoverId);
      if (!hit) {
        const err = new Error('Không tìm thấy biên bản bàn giao ca!');
        err.statusCode = 404;
        throw err;
      }
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_OPS_LOG_ID,
        range: `'${SHIFT_HANDOVER_TAB}'!N${hit.rowNum}:Q${hit.rowNum}`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [['Đã nhận ca', nguoiNhan, gioNhan, ghiChuNhan]]
        }
      });
      cachedShiftHandovers = null;
      lastShiftHandoversTs = 0;
    });

    return res.json({ success: true, nguoiNhan, gioNhan, message: '✅ Đã xác nhận nhận ca thành công!' });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Lỗi xác nhận nhận ca!' });
  }
});

// 3. KPI CHẤM ĐIỂM & NHẬT KÝ XỬ LÝ TỪNG FTE THEO QUẬN (OPS SCORECARD)
function parseVnDateTimeToMs(str) {
  const s = String(str || '').trim();
  if (!s) return 0;
  let m = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) return new Date(+m[6], +m[5] - 1, +m[4], +m[1], +m[2], +(m[3] || 0)).getTime();
  m = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)).getTime();
  return 0;
}

app.get('/api/ops-pro/fte-scorecard', requireStaff, async (req, res) => {
  try {
    const vnNow = getNowVNParts();
    const [riderPack, xinOffRows, issues, handovers, ghqdList, accRes] = await Promise.all([
      fetchRiderDataCached(false).catch(() => null),
      layDuLieuSheetXinOff(false).catch(() => []),
      docDanhSachIssueRider(false).catch(() => []),
      docDanhSachBanGiaoCa(false).catch(() => []),
      docDanhSachGhqdTuSheet().catch(() => []),
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ACCOUNT_ID, range: "'Sheet1'!A2:G" }).catch(() => ({ data: { values: [] } }))
    ]);

    const riders = riderPack?.data?.riders || [];
    const riderById = new Map();
    riders.forEach(r => riderById.set(String(r.id || '').trim(), r));

    const quanList = ['Quận 2', 'Quận 4', 'Quận 7', 'Quận 9', 'Bình Thạnh'];
    const districtStats = {};
    quanList.forEach(q => {
      districtStats[q] = {
        district: q, riderCount: 0, assigned: 0, delivered: 0, scrPct: 0,
        pendingOrders: 0, ghqdActive: 0, ngoaiKhoToday: 0, issueOpen: 0, offPending: 0, healthScore: 100
      };
    });

    riders.forEach(rd => {
      const q = chuanHoaQuanOpsPro(rd.quanDeli || '');
      if (q && districtStats[q]) districtStats[q].riderCount++;
    });

    const perf = lastValidPerformanceResponse || {};
    [...(perf.caSangList || []), ...(perf.caChieuList || [])].forEach(r => {
      const rd = riderById.get(String(r.id || '').trim());
      const q = chuanHoaQuanOpsPro(r.quanGiao || rd?.quanDeli || '');
      if (q && districtStats[q]) {
        districtStats[q].assigned += Number(r.assigned || 0);
        districtStats[q].delivered += Number(r.delivered || 0);
      }
    });

    const nkAll = (perf.canhBaoVanHanh?.ngoaiKho?.allList && perf.canhBaoVanHanh.ngoaiKho.allList.length)
      ? perf.canhBaoVanHanh.ngoaiKho.allList
      : (perf.canhBaoVanHanh?.ngoaiKho?.top20List || []);
    nkAll.forEach(r => {
      const q = chuanHoaQuanOpsPro(r.quanGiao || riderById.get(String(r.id || '').trim())?.quanDeli || '');
      if (q && districtStats[q]) districtStats[q].ngoaiKhoToday++;
    });

    const hh = lastValidHangHoaResponse || lastValidHangHoaPack?.data || {};
    (Array.isArray(hh.cachedInboundOrders) ? hh.cachedInboundOrders : []).forEach(o => {
      const q = chuanHoaQuanOpsPro(o.quan || o.district || '');
      if (q && districtStats[q]) districtStats[q].pendingOrders++;
    });

    const ghqdItemsSc = Array.isArray(ghqdList) ? ghqdList : (Array.isArray(ghqdList?.items) ? ghqdList.items : []);
    ghqdItemsSc.forEach(it => {
      if (!laDonGhqdConCanBaoRider(it)) return;
      const rid = String(it.driverId || it.riderId || '').trim();
      const q = chuanHoaQuanOpsPro(riderById.get(rid)?.quanDeli || it.quan || '');
      if (q && districtStats[q]) districtStats[q].ghqdActive++;
    });

    // Hồ sơ từng FTE (kết hợp danh sách tài khoản + phân quyền Quận + nhật ký xử lý thực tế)
    const fteMap = new Map();
    const ensureFte = (nameRaw) => {
      const key = String(nameRaw || '').trim();
      if (!key || key === 'Hệ thống SPX' || key === '—') return null;
      const normKey = key.toLowerCase();
      if (!fteMap.has(normKey)) {
        fteMap.set(normKey, {
          name: key,
          username: '',
          role: 'FTE',
          assignedDistricts: [],
          strictScope: false,
          offProcessed: 0,
          offResponseSamples: [],
          issuesClosed: 0,
          issuesUpdated: 0,
          handoversCreated: 0,
          handoversConfirmed: 0
        });
      }
      return fteMap.get(normKey);
    };

    ((accRes?.data?.values) || []).forEach(row => {
      const uname = String(row[0] || '').trim();
      const role = String(row[2] || '').trim().toUpperCase();
      const fullName = String(row[3] || uname).trim();
      if (!uname || (role !== 'FTE' && role !== 'SUPER_ADMIN' && role !== 'ADMIN')) return;
      let perms = {};
      try { perms = JSON.parse(row[6] || '{}'); } catch (e) {}
      const f = ensureFte(fullName);
      if (f) {
        f.username = uname;
        f.role = role;
        if (perms._districtScope && Array.isArray(perms._districtScope.districts)) {
          f.assignedDistricts = perms._districtScope.districts;
          f.strictScope = Boolean(perms._districtScope.strict);
        }
      }
    });

    // Đếm xử lý đơn OFF & thời gian phản hồi trung bình (cột L=r[11] nguoiDuyet, M=r[12] thoiGianXuLy)
    const cutoff14dMs = Date.now() - 14 * 86400000;
    (Array.isArray(xinOffRows) ? xinOffRows : []).forEach(r => {
      const st = String(r[7] || 'Chờ duyệt').trim();
      const stL = st.toLowerCase();
      const rid = String(r[1] || '').trim();
      if (!rid && !r[2]) return;
      const q = chuanHoaQuanOpsPro(riderById.get(rid)?.quanDeli || '');
      if (stL.includes('chờ') || stL.includes('bổ sung')) {
        if (q && districtStats[q]) districtStats[q].offPending++;
        return;
      }
      const actor = typeof chuanHoaChuoiTenFte === 'function' ? chuanHoaChuoiTenFte(r[11] || '') : String(r[11] || '').trim();
      const tsReq = parseVnDateTimeToMs(r[0]);
      const tsDone = parseVnDateTimeToMs(r[12]);
      if (tsDone && tsDone < cutoff14dMs) return;
      const f = ensureFte(actor);
      if (f) {
        f.offProcessed++;
        if (tsReq && tsDone && tsDone >= tsReq && (tsDone - tsReq) < 7 * 86400000) {
          f.offResponseSamples.push(Math.round((tsDone - tsReq) / 60000));
        }
      }
    });

    // Đếm Issue Rider theo Quận & FTE
    (issues || []).forEach(it => {
      const isClosed = it.status === 'Đã xử lý xong' || it.status === 'Bỏ qua / Hợp lệ';
      const q = chuanHoaQuanOpsPro(it.quan || riderById.get(String(it.riderId || '').trim())?.quanDeli || '');
      if (!isClosed && q && districtStats[q]) districtStats[q].issueOpen++;
      const f = ensureFte(it.updatedBy);
      if (f) {
        f.issuesUpdated++;
        if (isClosed) f.issuesClosed++;
      }
    });

    // Đếm Bàn giao ca theo FTE
    (handovers || []).forEach(h => {
      const fg = ensureFte(h.nguoiGiao);
      if (fg) fg.handoversCreated++;
      const fn = ensureFte(h.nguoiNhan);
      if (fn) fn.handoversConfirmed++;
    });

    const districts = quanList.map(q => {
      const d = districtStats[q];
      d.scrPct = d.assigned > 0 ? Number(((d.delivered / d.assigned) * 100).toFixed(1)) : 0;
      let score = 100;
      if (d.assigned > 0 && d.scrPct < 92) score -= Math.round((92 - d.scrPct) * 1.6);
      score -= Math.min(25, d.ghqdActive * 4);
      score -= Math.min(20, d.ngoaiKhoToday * 4);
      score -= Math.min(15, d.issueOpen * 3);
      score -= Math.min(15, d.offPending * 2);
      d.healthScore = Math.max(0, Math.min(100, score));
      return d;
    });

    const fteList = Array.from(fteMap.values()).map(f => {
      const avgMins = f.offResponseSamples.length > 0
        ? Math.round(f.offResponseSamples.reduce((s, v) => s + v, 0) / f.offResponseSamples.length)
        : null;
      const totalActions = f.offProcessed + f.issuesClosed + f.handoversCreated + f.handoversConfirmed;
      const speedBonus = avgMins !== null ? (avgMins <= 30 ? 20 : (avgMins <= 120 ? 12 : 5)) : 8;
      const opsScore = Math.min(100, Math.round(Math.min(80, totalActions * 4) + speedBonus));
      return {
        name: f.name,
        username: f.username,
        role: f.role,
        assignedDistricts: f.assignedDistricts,
        strictScope: f.strictScope,
        offProcessed: f.offProcessed,
        avgOffResponseMins: avgMins,
        issuesClosed: f.issuesClosed,
        issuesUpdated: f.issuesUpdated,
        handoversCreated: f.handoversCreated,
        handoversConfirmed: f.handoversConfirmed,
        totalActions,
        opsScore
      };
    }).sort((a, b) => (b.totalActions - a.totalActions) || (b.opsScore - a.opsScore));

    return res.json({
      success: true,
      updatedAt: `${vnNow.gioChot} ${vnNow.ngayVN}`,
      districts,
      fteList
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi tính KPI FTE & Quận: ' + err.message });
  }
});

// 4. RADAR CẢNH BÁO SỚM RIDER "RỦI RO NGHỈ NGANG / TỤT HIỆU SUẤT" + NHẬT KÝ GỌI TRAO ĐỔI
app.get('/api/ops-pro/rider-risk-radar', requireStaff, async (req, res) => {
  try {
    const districtFilter = parseDistrictFilterQuery(req);
    const vnNow = getNowVNParts();
    const nowVN = getTodayVNDateObj();
    const curMonth = nowVN.getMonth() + 1;
    const cutoff14dIso = (() => {
      const d = new Date(nowVN.getTime() - 14 * 86400000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();

    const [riderPack, vpPack, issues, ghqdList, riskLogs] = await Promise.all([
      fetchRiderDataCached(false).catch(() => null),
      (cachedViPhamHistoryPack && (Date.now() - lastViPhamHistoryTime < 180000))
        ? Promise.resolve(cachedViPhamHistoryPack)
        : runViPhamHistoryFetchJob().catch(() => null),
      docDanhSachIssueRider(false).catch(() => []),
      docDanhSachGhqdTuSheet().catch(() => []),
      docDanhSachRiderRiskLog(false).catch(() => [])
    ]);

    const riders = riderPack?.data?.riders || [];
    const vpItems = vpPack?.data?.items || [];
    const perf = lastValidPerformanceResponse || {};
    const perfMap = new Map();
    [...(perf.caSangList || []), ...(perf.caChieuList || [])].forEach(r => perfMap.set(String(r.id || '').trim(), r));

    const vpByRider = {};
    vpItems.forEach(it => {
      if (!it.id || (it.iso && it.iso < cutoff14dIso)) return;
      const rid = String(it.id).trim();
      if (!vpByRider[rid]) vpByRider[rid] = { nkDays: new Set(), ohDays: new Set(), crossDays: new Set() };
      const l = String(it.loai || '').toLowerCase();
      const dayKey = it.iso || it.ngay || String(it.rowNum);
      if (l.includes('ngoài kho')) vpByRider[rid].nkDays.add(dayKey);
      else if (l.includes('on-hold') || l.includes('oh')) vpByRider[rid].ohDays.add(dayKey);
      else if (l.includes('khác khu vực')) vpByRider[rid].crossDays.add(dayKey);
    });

    const openIssueCountByRider = {};
    (issues || []).forEach(it => {
      if (it.status === 'Đã xử lý xong' || it.status === 'Bỏ qua / Hợp lệ') return;
      const rid = String(it.riderId || '').trim();
      if (rid) openIssueCountByRider[rid] = (openIssueCountByRider[rid] || 0) + 1;
    });

    const ghqdCountByRider = {};
    const ghqdItemsRk = Array.isArray(ghqdList) ? ghqdList : (Array.isArray(ghqdList?.items) ? ghqdList.items : []);
    ghqdItemsRk.forEach(it => {
      if (!laDonGhqdConCanBaoRider(it)) return;
      const rid = String(it.driverId || it.riderId || '').trim();
      if (rid) ghqdCountByRider[rid] = (ghqdCountByRider[rid] || 0) + 1;
    });

    const latestLogByRider = {};
    (riskLogs || []).forEach(l => {
      if (l.riderId && !latestLogByRider[l.riderId]) latestLogByRider[l.riderId] = l;
    });

    const detailByRider = cachedRiderDetailPack?.data?.byRiderId || {};
    const flagged = [];
    let highCount = 0;
    let watchCount = 0;

    riders.forEach(rd => {
      const rid = String(rd.id || '').trim();
      if (!rid || isDemoRiderId(rid)) return;
      const q = chuanHoaQuanOpsPro(rd.quanDeli || rd.quanPick || '');
      if (!matchesDistrictListOps(q, districtFilter)) return;

      let suddenOff = 0;
      if (detailByRider[rid]) suddenOff = Number(detailByRider[rid].suddenOffCount || 0);
      else {
        Object.entries(rd.dailySchedule || {}).forEach(([dStr, val]) => {
          const m = String(dStr).match(/^(\d{1,2})[\/\-](\d{1,2})/);
          if (m && parseInt(m[2], 10) !== curMonth) return;
          const v = String(val || '').toLowerCase();
          if (v.includes('đột xuất') || v.includes('(đx)')) suddenOff++;
        });
      }

      const vp = vpByRider[rid];
      const nkDays = vp ? vp.nkDays.size : 0;
      const ohDays = vp ? vp.ohDays.size : 0;
      const crossDays = vp ? vp.crossDays.size : 0;
      const openIssues = openIssueCountByRider[rid] || 0;
      const ghqdActive = ghqdCountByRider[rid] || 0;
      const p = perfMap.get(rid);
      const assignedToday = Number(p?.assigned || 0);
      const scrToday = assignedToday >= 5 ? Number(((Number(p?.delivered || 0) / assignedToday) * 100).toFixed(1)) : null;

      let riskScore = 0;
      const signals = [];
      if (suddenOff >= 2) { riskScore += suddenOff * 18; signals.push(`⚡ ${suddenOff} buổi OFF đột xuất tháng này`); }
      else if (suddenOff === 1) { riskScore += 12; signals.push('1 buổi OFF đột xuất'); }
      if (nkDays >= 2) { riskScore += nkDays * 18; signals.push(`📡 ${nkDays} ngày Quét ngoài kho / 14 ngày`); }
      else if (nkDays === 1) { riskScore += 14; signals.push('1 lần Quét ngoài kho'); }
      if (ohDays >= 2) { riskScore += ohDays * 14; signals.push(`📦 ${ohDays} ngày On-Hold cao / 14 ngày`); }
      if (crossDays >= 1) { riskScore += crossDays * 20; signals.push(`🧭 ${crossDays} lần quét khác khu vực`); }
      if (openIssues >= 1) { riskScore += openIssues * 16; signals.push(`📋 ${openIssues} Issue RD chưa đóng`); }
      if (ghqdActive >= 1) { riskScore += ghqdActive * 15; signals.push(`🌙 ${ghqdActive} đơn GHQĐ còn tồn Hub`); }
      if (scrToday !== null && scrToday < 85) { riskScore += 22; signals.push(`📉 Hiệu suất hôm nay tụt (${scrToday}%)`); }

      riskScore = Math.min(100, riskScore);
      if (riskScore < 20) return;

      const level = riskScore >= 45 ? 'HIGH' : 'WATCH';
      if (level === 'HIGH') highCount++;
      else watchCount++;

      flagged.push({
        id: rid,
        name: rd.name || rid,
        ca: rd.ca || '—',
        district: q || rd.quanDeli || '—',
        phuongDeli: rd.phuongDeli || '—',
        sdt: chuanHoaSdtVN(rd.sdt || detailByRider[rid]?.sdt || ''),
        level,
        riskScore,
        suddenOff,
        nkDays,
        ohDays,
        openIssues,
        ghqdActive,
        scrToday,
        signals,
        lastLog: latestLogByRider[rid] || null
      });
    });

    flagged.sort((a, b) => (b.riskScore - a.riskScore) || (b.suddenOff - a.suddenOff));
    return res.json({
      success: true,
      updatedAt: `${vnNow.gioChot} ${vnNow.ngayVN}`,
      summary: { totalFlagged: flagged.length, highCount, watchCount },
      items: flagged.slice(0, 120),
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_OPS_LOG_ID}/edit`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi quét Radar Rủi Ro Rider: ' + err.message });
  }
});

app.post('/api/ops-pro/rider-risk-log', requireStaff, async (req, res) => {
  try {
    const b = req.body || {};
    const riderId = String(b.riderId || '').trim();
    if (!riderId) return res.status(400).json({ success: false, message: 'Thiếu Mã Rider!' });
    const vnNow = getNowVNParts();
    const fteName = req.user?.fullName || req.user?.username || 'FTE';
    const logId = `RSK-${vnNow.ngayIso.replace(/-/g, '')}-${String(Date.now()).slice(-4)}`;

    await withWriteLock('RIDER_RISK_LOG', async () => {
      await damBaoTabOpsLog(RIDER_RISK_LOG_TAB, RIDER_RISK_LOG_HEADERS);
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_OPS_LOG_ID,
        range: `'${RIDER_RISK_LOG_TAB}'!A:K`,
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: {
          values: [[
            logId,
            vnNow.ngayVN,
            vnNow.gioChot,
            riderId,
            String(b.riderName || riderId).trim(),
            String(b.district || '').trim(),
            Number(b.riskScore || 0),
            String(b.actionType || 'Gọi điện trao đổi').trim(),
            String(b.status || 'Đã gọi trao đổi').trim(),
            String(b.note || '').trim().slice(0, 800),
            fteName
          ]]
        }
      });
      cachedRiderRiskLogs = null;
      lastRiderRiskLogsTs = 0;
    });

    return res.json({ success: true, logId, fteName, updatedAt: `${vnNow.gioChot} ${vnNow.ngayVN}`, message: '✅ Đã lưu nhật ký trao đổi Rider rủi ro!' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi lưu nhật ký Rider rủi ro: ' + err.message });
  }
});

// 5. ANDROID DIGITAL ASSET LINKS (TWA / PWABUILDER FULL-SCREEN APK) + QUẢN LÝ APK SUPER ADMIN
app.get('/.well-known/assetlinks.json', async (req, res) => {
  const cfg = await docCauHinhApkTuSheet(false);
  const pkg = cfg.apkPackageName || 'vn.spx.kv2.dieuphoi';
  const fps = String(cfg.apkSha256Fingerprints || '')
    .split(/[\s,;]+/)
    .map(s => s.trim())
    .filter(s => s.length >= 30);
  const payload = fps.length > 0 ? [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: pkg,
      sha256_cert_fingerprints: fps
    }
  }] : [];
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.json(payload);
});

app.get('/api/ops-pro/apk-config', requireStaff, async (req, res) => {
  const cfg = await docCauHinhApkTuSheet(req.query.force === '1');
  const hasLocalApk = fs.existsSync(LOCAL_ANDROID_APK_PATH);
  return res.json({
    success: true,
    ...cfg,
    hasLocalApk,
    hasAndroidApk: Boolean(cfg.apkDownloadUrl || hasLocalApk),
    directEndpoint: '/download/dieu-phoi-kv2.apk',
    assetLinksUrl: '/.well-known/assetlinks.json',
    opsLogSheetId: SPREADSHEET_OPS_LOG_ID,
    usingDedicatedOpsLogSheet: Boolean(process.env.SHEET_ID_OPS_LOG)
  });
});

app.post('/api/ops-pro/apk-config', requireSuperAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    const apkDownloadUrl = String(b.apkDownloadUrl || '').trim();
    if (apkDownloadUrl && !/^https?:\/\//i.test(apkDownloadUrl) && !apkDownloadUrl.startsWith('/')) {
      return res.status(400).json({ success: false, message: 'Link tải APK phải bắt đầu bằng https:// hoặc /' });
    }
    const apkVersion = String(b.apkVersion || '1.0.0').trim().slice(0, 30);
    const apkPackageName = String(b.apkPackageName || 'vn.spx.kv2.dieuphoi').trim().slice(0, 100);
    const apkSha256Fingerprints = String(b.apkSha256Fingerprints || '').trim().slice(0, 500);
    const apkReleaseNotes = String(b.apkReleaseNotes || '').trim().slice(0, 500);
    const actor = req.user?.fullName || req.user?.username || 'SUPER_ADMIN';
    const vnNow = getNowVNParts();
    const ts = `${vnNow.gioChot} ${vnNow.ngayVN}`;

    await withWriteLock('APP_CONFIG_KV2', async () => {
      await damBaoTabOpsLog(APP_CONFIG_TAB, APP_CONFIG_HEADERS);
      const rowsToWrite = [
        ['APP_ANDROID_APK_URL', apkDownloadUrl, actor, ts],
        ['APP_ANDROID_APK_VERSION', apkVersion, actor, ts],
        ['ANDROID_APK_PACKAGE_NAME', apkPackageName, actor, ts],
        ['ANDROID_APK_SHA256_FINGERPRINTS', apkSha256Fingerprints, actor, ts],
        ['APP_ANDROID_APK_NOTES', apkReleaseNotes, actor, ts]
      ];
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_OPS_LOG_ID,
        range: `'${APP_CONFIG_TAB}'!A2:D6`,
        valueInputOption: 'RAW',
        requestBody: { values: rowsToWrite }
      });
      cachedApkConfigMap = null;
      lastApkConfigTs = 0;
    });

    const fresh = await docCauHinhApkTuSheet(true);
    return res.json({ success: true, config: fresh, message: '✅ Đã lưu cấu hình bản cài App Android (.APK)! Nút tải 1 chạm trên máy Rider đã cập nhật ngay.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Lỗi lưu cấu hình APK: ' + err.message });
  }
});

// ================= TẢI APP 1 CHẠM (IOS WEB CLIP .MOBILECONFIG + ANDROID .APK DIRECT DOWNLOAD) =================
const LOCAL_ANDROID_APK_PATH = path.join(__dirname, 'public', 'downloads', 'dieu-phoi-kv2.apk');

app.get('/download/app-info', async (req, res) => {
  const cfg = await docCauHinhApkTuSheet(false).catch(() => ({}));
  const apkUrl = String(cfg.apkDownloadUrl || process.env.APP_ANDROID_APK_URL || '').trim();
  const hasLocalApk = fs.existsSync(LOCAL_ANDROID_APK_PATH);
  res.json({
    success: true,
    hasAndroidApk: Boolean(apkUrl || hasLocalApk),
    androidApkUrl: apkUrl ? '/download/dieu-phoi-kv2.apk' : (hasLocalApk ? '/download/dieu-phoi-kv2.apk' : ''),
    androidApkVersion: cfg.apkVersion || '1.0.0',
    iosMobileConfigUrl: '/download/dieu-phoi-kv2.mobileconfig'
  });
});

app.get('/download/dieu-phoi-kv2.apk', async (req, res) => {
  const cfg = await docCauHinhApkTuSheet(false).catch(() => ({}));
  const apkUrl = String(cfg.apkDownloadUrl || process.env.APP_ANDROID_APK_URL || '').trim();
  const hasLocalApk = fs.existsSync(LOCAL_ANDROID_APK_PATH);
  const ua = String(req.headers['user-agent'] || '');
  const isInAppBrowser = /Zalo|ZaloTheme|ZaloLanguage|FBAN|FBAV|FB_IAB|Messenger|Instagram|Line\/|TikTok|BytedanceWebview|MicroMessenger/i.test(ua);
  const rawMode = String(req.query.raw || '') === '1';

  // Zalo / Messenger / FB WebView trên Android chặn tải trực tiếp file .apk ("Định dạng tập tin không được hỗ trợ").
  // Khi mở link .apk trong Zalo -> trả trang 1 nút "BẮT ĐẦU TẢI" tự bật Chrome Intent để tải thẳng file .apk!
  if (isInAppBrowser && !rawMode && (apkUrl || hasLocalApk)) {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    const rawApkUrl = `${proto}://${host}/download/dieu-phoi-kv2.apk?raw=1`;
    const hostPath = `${host}/download/dieu-phoi-kv2.apk?raw=1`;
    const fallbackUrl = encodeURIComponent(`${proto}://${host}/?autoDownload=1`);
    const intentUrl = `intent://${hostPath}#Intent;scheme=${proto};package=com.android.chrome;S.browser_fallback_url=${fallbackUrl};end`;
    const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>Tải App Điều Phối KV2</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 18px;
      font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
      background: linear-gradient(160deg, #0f172a 0%, #1e3a8a 100%); color: #0f172a; }
    .card { width: 100%; max-width: 390px; background: #fff; border-radius: 24px; padding: 28px 22px 24px; text-align: center;
      box-shadow: 0 22px 50px rgba(0,0,0,0.42); }
    .logo { width: 86px; height: 86px; border-radius: 22px; border: 3px solid #facc15; box-shadow: 0 10px 24px rgba(15,23,42,0.22); }
    h1 { margin: 16px 0 6px; font-size: 19px; font-weight: 800; color: #0f172a; }
    p { margin: 0 0 22px; font-size: 13.5px; color: #475569; line-height: 1.45; }
    .btn { display: block; width: 100%; padding: 16px 18px; border: none; border-radius: 14px; text-decoration: none;
      background: linear-gradient(135deg, #16a34a, #15803d); color: #fff; font-size: 16px; font-weight: 800;
      box-shadow: 0 10px 22px rgba(22,163,74,0.35); cursor: pointer; }
    .btn:active { transform: scale(0.98); }
    .hint { display: none; margin-top: 14px; padding: 10px 12px; border-radius: 12px; background: #fff7ed;
      border: 1px solid #fdba74; color: #9a3412; font-size: 12px; line-height: 1.5; text-align: left; }
  </style>
</head>
<body>
  <div class="card">
    <img class="logo" src="/icons/icon-192.png?v=5" alt="Điều Phối KV2" />
    <h1>TẢI APP ĐIỀU PHỐI KV2</h1>
    <p>Bắt buộc tải và cài đặt App về điện thoại để tiếp tục sử dụng hệ thống.</p>
    <a class="btn" id="btnStartApk" href="${intentUrl}" onclick="onStartTap()">⬇️ BẮT ĐẦU TẢI</a>
    <div class="hint" id="zaloHint">
      Zalo đang chặn tải file trực tiếp. Bạn hãy bấm dấu <b>⋮</b> (hoặc <b>•••</b>) ở góc trên bên phải → chọn <b>"Mở bằng trình duyệt / Chrome"</b>, file App sẽ tự tải về ngay!
    </div>
  </div>
  <script>
    function onStartTap() {
      setTimeout(function () {
        var h = document.getElementById('zaloHint');
        if (h) h.style.display = 'block';
      }, 1500);
    }
    setTimeout(function () {
      try { window.location.href = ${JSON.stringify(intentUrl)}; } catch (e) {}
      setTimeout(function () {
        var h = document.getElementById('zaloHint');
        if (h) h.style.display = 'block';
      }, 1800);
    }, 350);
  </script>
</body>
</html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(html);
  }

  if (apkUrl) return res.redirect(302, apkUrl);
  if (hasLocalApk) {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="DieuPhoiKV2.apk"');
    return res.sendFile(LOCAL_ANDROID_APK_PATH);
  }
  return res.redirect(302, '/?autoInstall=1');
});

app.get('/download/dieu-phoi-kv2.mobileconfig', (req, res) => {
  try {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    const targetUrl = `${proto}://${host}/?source=pwa`;
    const iconPath = path.join(__dirname, 'public', 'icons', 'icon-192.png');
    const iconB64 = fs.existsSync(iconPath) ? fs.readFileSync(iconPath).toString('base64') : '';
    const safeUrlXml = targetUrl.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      ${iconB64 ? `<key>Icon</key>\n      <data>${iconB64}</data>` : ''}
      <key>IgnoreManifestScope</key>
      <false/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>Điều Phối KV2</string>
      <key>PayloadDescription</key>
      <string>Cài biểu tượng App Điều Phối KV2 lên màn hình chính iPhone/iPad</string>
      <key>PayloadDisplayName</key>
      <string>Điều Phối KV2</string>
      <key>PayloadIdentifier</key>
      <string>vn.spx.kv2.webclip</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>3F2504E0-4F89-41D3-9A0C-0305E82C3301</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${safeUrlXml}</string>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>Ghim ứng dụng Điều Phối KV2 (SDD-01 Hub) trực tiếp ra màn hình chính iPhone.</string>
  <key>PayloadDisplayName</key>
  <string>App Điều Phối KV2</string>
  <key>PayloadIdentifier</key>
  <string>vn.spx.kv2.profile</string>
  <key>PayloadOrganization</key>
  <string>Điều Phối KV2 - SDD-01 Hub</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>3F2504E0-4F89-41D3-9A0C-0305E82C3300</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>`;
    res.setHeader('Content-Type', 'application/x-apple-aspen-config; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="DieuPhoiKV2.mobileconfig"');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(xml);
  } catch (e) {
    return res.status(500).send('Lỗi tạo file cài đặt iOS: ' + e.message);
  }
});

// =========================================================================
// 13. CẬP NHẬT HÀNG HÓA TRỰC TIẾP QUA SPX API (THEO LOGIC AUTO INBOUND DASHBOARD KV2)
//     + TRA CỨU ĐỊA CHỈ ĐƠN HÀNG (RIDER & STAFF) + NẠP ĐỊA CHỈ TỪ AWB MÁY KHO
// =========================================================================
const orderAddressCache = new Map(); // orderId -> { data, ts }
const ORDER_ADDRESS_CACHE_TTL_MS = 30 * 60 * 1000;

const AWB_ADDRESS_CACHE_TAB = 'AWB_ADDRESS_CACHE';
const AWB_ADDRESS_CACHE_HEADERS = ['OrderID', 'Address', 'Ward', 'District', 'SortCode', 'UpdatedAt', 'Source', 'UpdatedBy'];
const AWB_ADDRESS_TTL_MS = 72 * 60 * 60 * 1000; // Giữ địa chỉ AWB bền vững 72 giờ
const awbAddressRamMap = new Map(); // orderId -> { orderId, address, detailAddress, ward, district, sortCode, hasExactStreet: true, source, updatedAt, updatedBy, ts }
let awbAddressHydratedTs = 0;
let awbAddressHydratePromise = null;

// Làm sạch địa chỉ từ AWB: XÓA TUYỆT ĐỐI SĐT KHÁCH HÀNG (kể cả số ẩn dấu * / +84 / khoảng trắng) trước khi lưu & hiển thị cho Rider
function lamSachDiaChiAwbAnToan(rawText) {
  let s = String(rawText || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  // Gỡ nhãn SĐT / Tel / Phone kèm số
  s = s.replace(/(?:sđt|sdt|đt|dt|tel|phone|mobile|liên\s*hệ|lh)\s*[:.\-]?\s*[\d*xX+\s().\-]{6,20}/gi, ' ');
  // Gỡ số điện thoại Việt Nam (0xxxxxxxxx, +84xxxxxxxxx, có hoặc không dấu cách/chấm/gạch) — giữ nguyên số nhà ngắn như 02, 125/45
  s = s.replace(/(?:\+?84|(?<![0-9/])0)(?:[\s.\-]*\d){8,10}\b/g, ' ');
  // Gỡ số điện thoại che dấu sao (090****123, ******789, 849****21)
  s = s.replace(/\b\d{0,4}\s*\*{2,}\s*\d{0,5}\b/g, ' ');
  // Gỡ chuỗi 9–11 chữ số đứng độc lập
  s = s.replace(/\b\d{9,11}\b/g, ' ');
  // Gỡ cụm nhãn dư thừa đầu câu
  s = s.replace(/^(?:đến|to|người nhận|địa chỉ giao hàng|địa chỉ|address|recipient|buyer|giao đến|deliver to)\s*[:.\-]\s*/i, '');
  // Dọn dấu câu lặp
  s = s.replace(/\(\s*\)/g, ' ').replace(/,\s*,+/g, ', ').replace(/\s*,\s*/g, ', ').replace(/\s{2,}/g, ' ').replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, '').trim();
  if (s.length > 220) s = s.slice(0, 220).trim();
  return s;
}

// Trích cặp (Mã đơn -> Địa chỉ giao hàng) từ text dán màn hình AWB Print / Excel / PDF text
function parseAwbRawTextServer(rawText) {
  const txt = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!txt) return [];
  const results = new Map();
  const orderIdRegex = /\b(VN[0-9A-Z]{8,22}|SPXVN[0-9A-Z]{8,20})\b/gi;
  const sortCodeRegex = /\b((?:HCA|HCB|HCM|SDD|HN|DN|BD|CT)-[A-Z0-9-]{4,24})\b/i;

  const extractWardDistrict = (addr) => {
    const wardM = addr.match(/(?:\bPhường\s+|\bP\.\s*|\bP(?=\d))([0-9A-Za-zÀ-ỹ\s]{1,22}?)(?=,|\s*-\s*|\s+(?:Quận|Q\.?|TP|Thành phố|Bình Thạnh|Thủ Đức)|$)/i);
    const distM = addr.match(/(?:(Quận|Q\.?)\s*([0-9A-Za-zÀ-ỹ\s]{1,20}?)|(?:TP\.?\s*)?(Thủ Đức)|(Bình Thạnh))(?=,|\s*-\s*|\s+(?:TP|Hồ Chí Minh|HCM)|$)/i);
    let ward = '';
    if (wardM && wardM[1]) {
      const wVal = wardM[1].trim();
      ward = /^\d+$/.test(wVal) ? `Phường ${wVal}` : `Phường ${wVal}`;
    }
    let district = '';
    if (distM) {
      if (distM[4]) district = 'Bình Thạnh';
      else if (distM[3]) district = 'Thủ Đức';
      else if (distM[2]) district = `Quận ${distM[2].trim()}`;
    }
    return { ward, district };
  };

  const addCandidate = (oidRaw, addrRaw, sortRaw = '', wardRaw = '', distRaw = '') => {
    const oid = String(oidRaw || '').trim().toUpperCase();
    if (!/^(?:VN|SPXVN)[0-9A-Z]{8,22}$/.test(oid)) return;
    const cleaned = lamSachDiaChiAwbAnToan(addrRaw);
    if (!cleaned || cleaned.length < 6) return;
    // Tránh nhầm dòng chỉ toàn mã vận đơn / Sort Code
    if (/^[A-Z0-9\-_/\s]+$/.test(cleaned) && cleaned.length < 28 && !/\d+\s+[A-Za-z]/.test(cleaned)) return;
    const wd = extractWardDistrict(cleaned);
    const prev = results.get(oid);
    // Ưu tiên chuỗi địa chỉ chi tiết hơn nếu cùng 1 mã đơn xuất hiện 2 lần
    if (!prev || cleaned.length > prev.address.length) {
      results.set(oid, {
        orderId: oid,
        address: cleaned,
        ward: String(wardRaw || wd.ward || '').trim(),
        district: String(distRaw || wd.district || '').trim(),
        sortCode: String(sortRaw || '').trim().toUpperCase()
      });
    }
  };

  // Cách A: Dạng bảng từng dòng (Excel / TSV / Pipe / "VN... - Địa chỉ" hoặc "VN..., Địa chỉ")
  const lines = txt.split('\n').map(l => l.trim()).filter(Boolean);
  let tabularHits = 0;
  for (const line of lines) {
    const m = line.match(/^(?:\d+[\t|,.\s]+)?(VN[0-9A-Z]{8,22}|SPXVN[0-9A-Z]{8,20})\s*[\t|,;\-–—:]\s*(.+)$/i);
    if (m) {
      const oid = m[1];
      let rest = m[2].trim();
      const sortM = rest.match(sortCodeRegex);
      const sortCode = sortM ? sortM[1] : '';
      if (sortCode) rest = rest.replace(sortCode, ' ');
      // Nếu có nhiều cột tab -> chọn cột dài nhất giống địa chỉ (bỏ cột SĐT/tên ngắn)
      if (rest.includes('\t')) {
        const cols = rest.split('\t').map(c => c.trim()).filter(Boolean);
        const addrCol = cols.find(c => /(?:đường|phường|quận|p\.|q\.|hẻm|chung cư|tòa|số|hcm|tp\.|bình thạnh|thủ đức|\/)/i.test(c))
          || cols.sort((a, b) => b.length - a.length)[0] || '';
        rest = addrCol;
      }
      addCandidate(oid, rest, sortCode);
      tabularHits++;
    }
  }
  if (tabularHits >= Math.max(1, Math.floor(lines.length * 0.4)) && results.size > 0) {
    return Array.from(results.values());
  }

  // Cách B: Dạng văn bản nhãn AWB (nhiều nhãn dán nối tiếp từ PDF / Ctrl+A màn hình AWB Print)
  const matches = [];
  let mm;
  orderIdRegex.lastIndex = 0;
  while ((mm = orderIdRegex.exec(txt)) !== null) {
    matches.push({ oid: mm[1].toUpperCase(), index: mm.index, end: mm.index + mm[0].length });
  }
  // Gom theo từng block mã đơn (bỏ mã đơn trùng sát nhau trong cùng 1 nhãn AWB < 180 ký tự)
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
    // Lấy đoạn sau mã đơn (thường địa chỉ nằm ngay sau mã vận đơn trên nhãn AWB) + fallback đoạn trước nếu nhãn đảo ngược
    const afterChunk = txt.slice(cur.end, Math.min(nextStart, cur.end + 1400));
    const beforeChunk = txt.slice(Math.max(prevEnd, cur.index - 450), cur.index);
    const fullChunk = afterChunk.length >= 25 ? afterChunk : (afterChunk + '\n' + beforeChunk);

    const sortM = (afterChunk + ' ' + beforeChunk).match(sortCodeRegex);
    const sortCode = sortM ? sortM[1] : '';

    // Tìm mục "Đến / To / Người nhận / Địa chỉ / Deliver to" và cắt trước phần "Từ / From / COD / Sản phẩm / Khối lượng"
    let extractedAddr = '';
    const toBlockM = fullChunk.match(/(?:^|\n|\s)(?:Đến|To|Người\s*nhận|Địa\s*chỉ(?:\s*giao(?:\s*hàng)?)?|Giao\s*đến|Recipient|Deliver\s*to)\s*[:.\-]?\s*([\s\S]{8,380}?)(?=\n\s*(?:Từ|From|Người\s*gửi|Sender|Tiền\s*thu|COD|Nội\s*dung|Sản\s*phẩm|Product|Khối\s*lượng|Weight|Ngày\s*đặt|Order\s*ID|Mã\s*đơn|Chữ\s*ký|VN[0-9A-Z]{8,}|$)|$)/i);
    if (toBlockM && toBlockM[1]) {
      const subLines = toBlockM[1].split('\n').map(x => x.trim()).filter(Boolean);
      // Nếu dòng đầu chỉ là tên người nhận ngắn (không có số/dấu phẩy/từ khóa địa chỉ) và có dòng sau -> ưu tiên nối/lấy phần địa chỉ
      if (subLines.length >= 2 && !/(\d|,|phường|quận|đường|p\.|q\.|hẻm|chung cư|tp)/i.test(subLines[0])) {
        extractedAddr = subLines.slice(1).join(', ');
      } else {
        extractedAddr = subLines.join(', ');
      }
    }

    // Fallback: tìm dòng chứa dấu hiệu địa chỉ TP.HCM / Phường / Quận (tránh dòng sau "Từ/From")
    if (!extractedAddr || lamSachDiaChiAwbAnToan(extractedAddr).length < 8) {
      const chunkLines = fullChunk.split('\n').map(x => x.trim()).filter(Boolean);
      let inSenderSection = false;
      const addrLines = [];
      for (const ln of chunkLines) {
        if (/^(?:từ|from|người\s*gửi|sender)\b/i.test(ln)) { inSenderSection = true; continue; }
        if (/^(?:đến|to|người\s*nhận|recipient|địa\s*chỉ)\b/i.test(ln)) { inSenderSection = false; }
        if (inSenderSection) continue;
        if (/^(?:cod|tiền thu|khối lượng|weight|sản phẩm|chữ ký|mã đơn|order|spx|shopee)/i.test(ln)) continue;
        if (/(?:phường|quận|đường|p\.\s*\d|q\.\s*\d|bình thạnh|thủ đức|hồ chí minh|tp\.?\s*hcm|hẻm|chung cư|tòa nhà|lầu|tầng)/i.test(ln)) {
          addrLines.push(ln);
          if (addrLines.length >= 2) break;
        }
      }
      if (addrLines.length > 0) extractedAddr = addrLines.join(', ');
    }

    if (extractedAddr) addCandidate(cur.oid, extractedAddr, sortCode);
  }

  return Array.from(results.values());
}

const AWB_BRIDGE_TAB_READY = {};
const AWB_BRIDGE_SHEET_META = {};
const AWB_CTRL_TAB = 'AWB_AUTO_CTRL';
const AWB_CTRL_HEADERS = ['Key', 'Value', 'UpdatedBy', 'UpdatedAt'];
const AWB_CACHE_MAX_ROWS = 15000;
const AWB_CACHE_READ_RANGE = `'${AWB_ADDRESS_CACHE_TAB}'!A2:H20000`;

function layNgayVnTuChuoiAwb(str) {
  const m = String(str || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return '';
  return `${String(m[1]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}/${m[3]}`;
}

function laDiaChiAwbCuaHomNay(updatedAtStr, todayVnStr) {
  const d = layNgayVnTuChuoiAwb(updatedAtStr);
  return Boolean(d && todayVnStr && d === todayVnStr);
}

async function damBaoTabAwbBridge(tabName, headers, minRows = 0) {
  const cachedMeta = AWB_BRIDGE_SHEET_META[tabName];
  const exactCols = headers.length;
  const needExpandRows = minRows > 0 && (!cachedMeta || cachedMeta.rowCount < minRows);
  const needShrinkCols = !cachedMeta || cachedMeta.columnCount > exactCols;
  if (AWB_BRIDGE_TAB_READY[tabName] && !needExpandRows && !needShrinkCols) return;
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_DOI_DES_ID,
    fields: 'sheets.properties(title,sheetId,gridProperties)'
  });
  const found = (meta.data.sheets || []).find(s => s.properties?.title === tabName);
  const defaultRows = tabName === AWB_ADDRESS_CACHE_TAB ? Math.max(minRows || 1000, 1000) : 50;
  if (!found) {
    const addRes = await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      requestBody: {
        requests: [{
          addSheet: {
            properties: { title: tabName, gridProperties: { rowCount: defaultRows, columnCount: exactCols } }
          }
        }]
      }
    });
    const newId = addRes.data?.replies?.[0]?.addSheet?.properties?.sheetId;
    AWB_BRIDGE_SHEET_META[tabName] = { sheetId: newId, rowCount: defaultRows, columnCount: exactCols };
  } else {
    const curRows = Number(found.properties?.gridProperties?.rowCount || 1000);
    const curCols = Number(found.properties?.gridProperties?.columnCount || exactCols);
    const sheetId = found.properties?.sheetId;
    let nextRows = curRows;
    let nextCols = curCols;
    // Thu gọn cột thừa trước (30 -> 8 cột cho AWB_ADDRESS_CACHE, 30 -> 4 cột & 50 dòng cho AWB_AUTO_CTRL) để tiết kiệm tối đa số ô toàn workbook!
    const targetCols = curCols > exactCols ? exactCols : curCols;
    const targetRows = tabName === AWB_CTRL_TAB
      ? Math.min(curRows, 50)
      : (minRows > curRows ? Math.min(AWB_CACHE_MAX_ROWS + 200, Math.max(minRows + 200, curRows)) : curRows);
    if ((targetCols !== curCols || targetRows !== curRows) && typeof sheetId === 'number') {
      try {
        // Phải tách 2 bước: THU GỌN CỘT TRƯỚC (30 -> 8) rồi mới MỞ RỘNG DÒNG SAU để Google Sheets không bị cộng tạm ô vượt trần 20M!
        const gridReqs = [];
        if (targetCols < curCols) {
          gridReqs.push({
            updateSheetProperties: {
              properties: { sheetId, gridProperties: { columnCount: targetCols } },
              fields: 'gridProperties.columnCount'
            }
          });
        }
        if (targetRows !== curRows) {
          gridReqs.push({
            updateSheetProperties: {
              properties: { sheetId, gridProperties: { rowCount: targetRows } },
              fields: 'gridProperties.rowCount'
            }
          });
        }
        if (gridReqs.length > 0) {
          await sheets.spreadsheets.batchUpdate({
            spreadsheetId: SPREADSHEET_DOI_DES_ID,
            requestBody: { requests: gridReqs }
          });
        }
        nextRows = targetRows;
        nextCols = targetCols;
      } catch (gridErr) {
        console.warn(`[${tabName}] Grid resize warning (non-fatal):`, gridErr.message);
      }
    }
    AWB_BRIDGE_SHEET_META[tabName] = { sheetId, rowCount: nextRows, columnCount: nextCols };
  }
  if (!AWB_BRIDGE_TAB_READY[tabName]) {
    const lastCol = String.fromCharCode(64 + headers.length);
    const hdrRes = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      range: `'${tabName}'!A1:${lastCol}1`
    });
    const r1 = (hdrRes.data.values && hdrRes.data.values[0]) || [];
    if (!r1[0] || r1.length < headers.length) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${tabName}'!A1:${lastCol}1`,
        valueInputOption: 'RAW',
        requestBody: { values: [headers] }
      });
    }
    AWB_BRIDGE_TAB_READY[tabName] = true;
  }
}

// Đọc TRỰC TIẾP danh sách đơn CHƯA ĐƯỢC GÁN từ tab 'DATA AUTO' (chính file Sheet cầu nối với DASHBOARD KV2)
let cachedDataAutoSnapshot = null;
let lastDataAutoUnassignedTs = 0;

async function fetchDataAutoSnapshot(force = false) {
  if (!force && cachedDataAutoSnapshot && (Date.now() - lastDataAutoUnassignedTs < 20000)) {
    return cachedDataAutoSnapshot;
  }
  try {
    const [res, zoneMap] = await Promise.all([
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: "'DATA AUTO'!A2:M25000"
      }),
      fetchZoneIdLookupMapCached(false).catch(() => new Map())
    ]);
    const rows = res.data.values || [];
    const emptySet = new Set(['', '0', '-', '—', 'none', 'null', 'n/a', '#n/a']);
    const list = [];
    const unassignedSet = new Set();
    const seen = new Set();
    rows.forEach(r => {
      const sid = String(r[0] || '').trim().toUpperCase();
      if (!sid || seen.has(sid)) return;
      const did = String(r[4] || '').trim().toLowerCase();
      const dname = String(r[5] || '').trim().toLowerCase();
      const status = String(r[10] || '').trim().toLowerCase();
      if (!emptySet.has(did) || !emptySet.has(dname)) return;
      if (status && !status.includes('received') && !status.includes('chờ')) return;
      seen.add(sid);
      unassignedSet.add(sid);
      const zoneId = String(r[1] || '').trim().toUpperCase();
      const zHit = zoneId ? zoneMap.get(zoneId) : null;
      list.push({
        shipmentId: sid,
        zoneId,
        quan: zHit?.quan || '',
        phuong: zHit?.phuong || '',
        receivedTime: String(r[6] || '').trim(),
        loaiHang: (r[9] && !emptySet.has(String(r[9]).trim().toLowerCase())) ? 'WH' : 'MP',
        isHv: String(r[12] || '').trim()
      });
    });
    cachedDataAutoSnapshot = { totalRows: rows.length, list, unassignedSet };
    lastDataAutoUnassignedTs = Date.now();
    return cachedDataAutoSnapshot;
  } catch (e) {
    console.warn('[DATA AUTO unassigned] warning:', e.message);
    const fb = Array.isArray(lastValidHangHoaResponse?.cachedInboundOrders) ? lastValidHangHoaResponse.cachedInboundOrders : [];
    return { totalRows: 0, list: fb, unassignedSet: new Set(fb.map(o => String(o.shipmentId || '').trim().toUpperCase()).filter(Boolean)) };
  }
}

async function fetchUnassignedOrdersFromDataAuto(force = false) {
  const snap = await fetchDataAutoSnapshot(force);
  return snap.list || [];
}

let lastAwbPruneSheetMs = 0;

async function pruneStaleAwbAddresses(snap = null, forceSheetWrite = false) {
  const todayVn = getNowVNParts().ngayVN;
  const activeSnap = snap || await fetchDataAutoSnapshot(false);
  const canCheckStatus = Boolean(activeSnap && activeSnap.totalRows >= 10 && activeSnap.unassignedSet);
  const activeSet = canCheckStatus ? activeSnap.unassignedSet : null;

  let removedOldDay = 0;
  let removedChangedStatus = 0;
  for (const [oid, entry] of Array.from(awbAddressRamMap.entries())) {
    const isToday = laDiaChiAwbCuaHomNay(entry.updatedAt, todayVn);
    const isStillPending = !activeSet || activeSet.has(oid);
    if (!isToday) {
      awbAddressRamMap.delete(oid);
      orderAddressCache.delete(oid);
      removedOldDay++;
    } else if (!isStillPending) {
      awbAddressRamMap.delete(oid);
      orderAddressCache.delete(oid);
      removedChangedStatus++;
    }
  }
  const totalRemoved = removedOldDay + removedChangedStatus;

  // Đồng bộ xóa sạch các dòng cũ / đã đổi trạng thái trên Sheet AWB_ADDRESS_CACHE (chống ghi dồn quá 90s/lần trừ khi bấm tay)
  const shouldSyncSheet = totalRemoved > 0 && (forceSheetWrite || (Date.now() - lastAwbPruneSheetMs > 90000));
  if (shouldSyncSheet) {
    try {
      lastAwbPruneSheetMs = Date.now();
      await persistAwbAddressesToSheet([], activeSnap);
    } catch (e) {
      console.warn('[AWB_ADDRESS_CACHE] Auto-prune sheet warning:', e.message);
    }
  }
  return { totalRemoved, removedOldDay, removedChangedStatus, remaining: awbAddressRamMap.size };
}

async function hydrateAwbAddressCacheFromSheet(force = false) {
  if (!force && awbAddressHydratedTs > 0 && (Date.now() - awbAddressHydratedTs < 90 * 1000)) {
    return awbAddressRamMap;
  }
  if (awbAddressHydratePromise) return awbAddressHydratePromise;
  awbAddressHydratePromise = (async () => {
    try {
      await damBaoTabAwbBridge(AWB_ADDRESS_CACHE_TAB, AWB_ADDRESS_CACHE_HEADERS, 0);
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: AWB_CACHE_READ_RANGE
      });
      const rows = res.data.values || [];
      const now = Date.now();
      const todayVn = getNowVNParts().ngayVN;
      const freshIds = new Set();
      rows.forEach(r => {
        const oid = String(r[0] || '').trim().toUpperCase();
        const addr = lamSachDiaChiAwbAnToan(r[1] || '');
        if (!oid || !addr) return;
        const updatedAt = String(r[5] || '').trim();
        // CHỈ nạp địa chỉ trong ngày hôm nay (tự loại bỏ mọi đơn ngày cũ!)
        if (!laDiaChiAwbCuaHomNay(updatedAt, todayVn)) return;
        const ward = String(r[2] || '').trim();
        const district = String(r[3] || '').trim();
        const sortCode = String(r[4] || '').trim().toUpperCase();
        const source = String(r[6] || 'AWB_IMPORT').trim() || 'AWB_IMPORT';
        const updatedBy = String(r[7] || '').trim();
        const entry = {
          orderId: oid,
          address: addr,
          detailAddress: addr,
          ward,
          district,
          sortCode,
          hasExactStreet: true,
          source,
          updatedAt,
          updatedBy,
          ts: now
        };
        freshIds.add(oid);
        awbAddressRamMap.set(oid, entry);
        cacheOrderAddressSafe(oid, entry);
      });
      // Xóa khỏi RAM các mã đã bị xóa trên Sheet (đổi trạng thái hoặc ngày cũ)
      for (const oldOid of Array.from(awbAddressRamMap.keys())) {
        if (!freshIds.has(oldOid)) {
          awbAddressRamMap.delete(oldOid);
          orderAddressCache.delete(oldOid);
        }
      }
      awbAddressHydratedTs = Date.now();
    } catch (e) {
      console.warn('[AWB_ADDRESS_CACHE] Hydrate warning:', e.message);
    } finally {
      awbAddressHydratePromise = null;
    }
    return awbAddressRamMap;
  })();
  return awbAddressHydratePromise;
}

async function persistAwbAddressesToSheet(newEntries, snapOverride = null) {
  await damBaoTabAwbBridge(AWB_ADDRESS_CACHE_TAB, AWB_ADDRESS_CACHE_HEADERS, 0);
  const [existingRes, activeSnap] = await Promise.all([
    sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      range: AWB_CACHE_READ_RANGE
    }),
    snapOverride ? Promise.resolve(snapOverride) : fetchDataAutoSnapshot(false)
  ]);
  const existingRows = existingRes.data.values || [];
  const merged = new Map();
  const todayVn = getNowVNParts().ngayVN;
  const canCheckStatus = Boolean(activeSnap && activeSnap.totalRows >= 10 && activeSnap.unassignedSet);
  const activeSet = canCheckStatus ? activeSnap.unassignedSet : null;

  existingRows.forEach(r => {
    const oid = String(r[0] || '').trim().toUpperCase();
    const addr = lamSachDiaChiAwbAnToan(r[1] || '');
    if (!oid || !addr) return;
    // 1. Xóa địa chỉ đơn ngày cũ (khác ngày hôm nay)
    if (!laDiaChiAwbCuaHomNay(r[5], todayVn)) return;
    // 2. Xóa địa chỉ đơn đã chuyển trạng thái / đã gán Rider (không còn nằm trong đơn Pending chưa gán của DATA AUTO)
    if (activeSet && !activeSet.has(oid)) return;
    merged.set(oid, [
      oid,
      addr,
      String(r[2] || '').trim(),
      String(r[3] || '').trim(),
      String(r[4] || '').trim().toUpperCase(),
      String(r[5] || '').trim(),
      String(r[6] || 'AWB_IMPORT').trim(),
      String(r[7] || '').trim()
    ]);
  });

  (newEntries || []).forEach(it => {
    if (!it || !it.orderId || !it.address) return;
    if (activeSet && !activeSet.has(it.orderId)) return;
    merged.set(it.orderId, [
      it.orderId,
      it.address,
      it.ward || '',
      it.district || '',
      it.sortCode || '',
      it.updatedAt || '',
      it.source || 'AWB_IMPORT',
      it.updatedBy || ''
    ]);
  });

  // Hỗ trợ đầy đủ tới 15.000 đơn Pending đang hoạt động trong ngày
  const outRows = Array.from(merged.values()).slice(-AWB_CACHE_MAX_ROWS);
  if (outRows.length + 100 > (AWB_BRIDGE_SHEET_META[AWB_ADDRESS_CACHE_TAB]?.rowCount || 0)) {
    await damBaoTabAwbBridge(AWB_ADDRESS_CACHE_TAB, AWB_ADDRESS_CACHE_HEADERS, outRows.length + 500);
  }
  await sheets.spreadsheets.values.clear({
    spreadsheetId: SPREADSHEET_DOI_DES_ID,
    range: AWB_CACHE_READ_RANGE
  });
  if (outRows.length > 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      range: `'${AWB_ADDRESS_CACHE_TAB}'!A2:H${outRows.length + 1}`,
      valueInputOption: 'RAW',
      requestBody: { values: outRows }
    });
  }
  return outRows.length;
}

function cacheOrderAddressSafe(orderId, data) {
  const key = String(orderId || '').trim().toUpperCase();
  if (!key || !data) return;
  const prev = orderAddressCache.get(key)?.data || awbAddressRamMap.get(key) || null;
  let finalData = { ...data, orderId: key };
  // Không để dữ liệu SPX Live (bị ẩn số nhà) ghi đè mất địa chỉ chi tiết đã nạp từ AWB kho!
  if (prev && prev.hasExactStreet && !finalData.hasExactStreet) {
    finalData = {
      ...finalData,
      address: prev.address,
      detailAddress: prev.detailAddress || prev.address,
      hasExactStreet: true,
      source: prev.source || 'AWB_IMPORT',
      updatedAt: prev.updatedAt || finalData.updatedAt || '',
      updatedBy: prev.updatedBy || finalData.updatedBy || '',
      ward: finalData.ward || prev.ward || '',
      district: finalData.district || prev.district || '',
      sortCode: finalData.sortCode || prev.sortCode || ''
    };
  }
  if (orderAddressCache.size > 5000) {
    const firstKey = orderAddressCache.keys().next().value;
    if (firstKey) orderAddressCache.delete(firstKey);
  }
  orderAddressCache.set(key, { data: finalData, ts: Date.now() });
}

function getCachedOrderAddressSafe(orderId) {
  const key = String(orderId || '').trim().toUpperCase();
  const awbHit = awbAddressRamMap.get(key);
  const hit = orderAddressCache.get(key);
  if (hit && Date.now() - hit.ts <= ORDER_ADDRESS_CACHE_TTL_MS) {
    if (awbHit && !hit.data?.hasExactStreet) {
      return {
        ...hit.data,
        address: awbHit.address,
        detailAddress: awbHit.detailAddress || awbHit.address,
        ward: hit.data?.ward || awbHit.ward || '',
        district: hit.data?.district || awbHit.district || '',
        sortCode: hit.data?.sortCode || awbHit.sortCode || '',
        hasExactStreet: true,
        source: awbHit.source || 'AWB_IMPORT',
        updatedAt: awbHit.updatedAt || ''
      };
    }
    return hit.data;
  }
  if (hit) orderAddressCache.delete(key);
  if (awbHit && (Date.now() - (awbHit.ts || 0) <= AWB_ADDRESS_TTL_MS)) {
    return awbHit;
  }
  return null;
}

// Lập từ điển ánh xạ Zone (Z2.*) & Ward -> { quan, phuong } chuẩn KV2 từ TỔNG QUAN RD + quy tắc mã Zone KV2
// Đọc bảng tra chuẩn 'ZONE ID'!E2:G (Cột E=Quận cũ, F=Phường cũ, G=Zone ID) giống hệt công thức XLOOKUP của DATA INBOUND!
let cachedZoneIdLookupMap = null;
let lastZoneIdLookupTs = 0;

async function fetchZoneIdLookupMapCached(force = false) {
  if (!force && cachedZoneIdLookupMap && (Date.now() - lastZoneIdLookupTs < 600000)) {
    return cachedZoneIdLookupMap;
  }
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_TONG_QUAN_ID,
      range: "'ZONE ID'!E2:G"
    });
    const map = new Map();
    (res.data.values || []).forEach(r => {
      const quan = String(r[0] || '').trim();
      const phuong = String(r[1] || '').trim();
      const zone = String(r[2] || '').trim().toUpperCase();
      if (zone && (quan || phuong)) {
        map.set(zone, { quan: chuanHoaQuanKV2(quan) || quan, phuong });
      }
    });
    if (map.size > 0) {
      cachedZoneIdLookupMap = map;
      lastZoneIdLookupTs = Date.now();
    }
    return cachedZoneIdLookupMap || map;
  } catch (e) {
    console.warn('[ZONE ID] Không đọc được bảng tra ZONE ID:', e.message);
    return cachedZoneIdLookupMap || new Map();
  }
}

function buildKv2ZoneAreaResolver(riders, zoneIdLookupMap = null) {
  const byZone = new Map();
  const byWardNorm = new Map();
  (riders || []).forEach(r => {
    const quan = chuanHoaQuanKV2(r.quanDeli || '');
    const phuongRaw = String(r.phuongDeli || '').trim();
    if (!quan) return;
    // Chỉ dùng phuongDeli của Rider làm fallback cuối khi là 1 phường đơn sạch (tránh chuỗi gộp "6,8,9,10,13,14"!)
    const isSingleWard = phuongRaw && !/[,;/|]/.test(phuongRaw) && !phuongRaw.toLowerCase().includes('backup');
    const cleanSingleWard = isSingleWard ? phuongRaw : '';
    const zones = String(r.zoneDeli || r.tuyenDeli || r.nhom || '').split(/[,;/\s]+/).map(x => x.trim().toUpperCase()).filter(Boolean);
    zones.forEach(z => {
      if (!byZone.has(z)) byZone.set(z, { quan, phuong: cleanSingleWard });
    });
    if (phuongRaw && !phuongRaw.toLowerCase().includes('backup')) {
      phuongRaw.split(/[,/]+/).map(p => p.trim()).filter(Boolean).forEach(p => {
        const nk = boDauChuanServer(p.replace(/^p\.?\s*/i, ''));
        if (nk && !byWardNorm.has(nk)) byWardNorm.set(nk, { quan, phuong: p });
      });
    }
  });

  const prefixFallback = (zUpper) => {
    if (zUpper.startsWith('Z2.02.PL')) return 'Quận 9';
    if (zUpper.startsWith('Z2.02.')) return 'Quận 2';
    if (zUpper.startsWith('Z2.03.KH') || zUpper.startsWith('Z2.03.VH') || zUpper.startsWith('Z2.03.XC')) return 'Quận 4';
    if (zUpper.startsWith('Z2.03.')) return 'Quận 7';
    if (zUpper.startsWith('Z2.01.')) return 'Bình Thạnh';
    return '';
  };

  return (zoneId, wardName, districtName) => {
    const zU = String(zoneId || '').trim().toUpperCase();
    // Ưu tiên #1: Khớp chuẩn 100% bảng 'ZONE ID'!E:G giống hệt XLOOKUP trên Sheet DATA INBOUND!
    const sheetHit = (zoneIdLookupMap && zU) ? zoneIdLookupMap.get(zU) : null;
    if (sheetHit && sheetHit.quan && sheetHit.phuong) {
      return { quan: sheetHit.quan, phuong: sheetHit.phuong };
    }
    const wRaw = String(wardName || '').trim();
    const dNorm = chuanHoaQuanKV2(districtName || '');
    const zHit = byZone.get(zU);
    let quan = (sheetHit && sheetHit.quan) || dNorm || (zHit ? zHit.quan : '') || prefixFallback(zU);
    let phuong = (sheetHit && sheetHit.phuong) || wRaw || (zHit && zHit.phuong ? zHit.phuong : '') || (zU || 'Khác');
    if (phuong && /^\d+$/.test(phuong)) phuong = `Phường ${phuong}`;
    if (!quan && phuong) {
      const wn = boDauChuanServer(phuong.replace(/^(?:phường|p\.?)\s*/i, ''));
      const wh = byWardNorm.get(wn);
      if (wh) quan = wh.quan;
    }
    return { quan: quan || 'Khác', phuong: phuong || 'Khác' };
  };
}

let hangHoaLiveSpxJob = {
  running: false,
  jobId: '',
  startedAt: '',
  finishedAt: '',
  requestedBy: '',
  pct: 0,
  stage: 'Sẵn sàng',
  batchesDone: 0,
  batchesTotal: 0,
  totalCrawled: 0,
  pendingCount: 0,
  hvCount: 0,
  error: '',
  summary: null
};

async function runHangHoaLiveSpxSyncBackground(fteName = 'FTE') {
  const vnStart = getNowVNParts();
  hangHoaLiveSpxJob = {
    running: true,
    jobId: `HHSPX_${Date.now()}`,
    startedAt: `${vnStart.gioChot} ${vnStart.ngayVN}`,
    finishedAt: '',
    requestedBy: fteName,
    pct: 5,
    stage: 'Đang kết nối SPX API (61 Zone KV2)...',
    batchesDone: 0,
    batchesTotal: Math.ceil(spxCrawler.KV2_ZONE_LIST.length / 10),
    totalCrawled: 0,
    pendingCount: 0,
    hvCount: 0,
    error: '',
    summary: null
  };

  try {
    const [rPack, zoneIdLookupMap, crawled] = await Promise.all([
      fetchRiderDataCached(false).catch(() => null),
      fetchZoneIdLookupMapCached(false).catch(() => new Map()),
      spxCrawler.crawlKv2InboundLiveSpx({
        sheets,
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        stationIdOverride: spxCrawler.DEFAULT_STATION_ID,
        onProgress: (p) => {
          hangHoaLiveSpxJob.batchesDone = p.batchesDone;
          hangHoaLiveSpxJob.batchesTotal = p.batchesTotal;
          hangHoaLiveSpxJob.totalCrawled = p.ordersCount;
          hangHoaLiveSpxJob.pct = Math.max(8, p.pct);
          hangHoaLiveSpxJob.stage = `Đang cào SPX Auto Inbound: ${p.batchesDone}/${p.batchesTotal} cụm Zone (${p.ordersCount.toLocaleString('vi-VN')} đơn)...`;
        }
      })
    ]);

    hangHoaLiveSpxJob.pct = 94;
    hangHoaLiveSpxJob.stage = 'Đang tính toán Pending Attempt & Inbound theo Quận/Phường chuẩn ZONE ID...';

    const riders = rPack?.data?.riders || [];
    const resolveArea = buildKv2ZoneAreaResolver(riders, zoneIdLookupMap);

    // Priming địa chỉ đơn hàng vào RAM cache (nếu SPX có trả kèm)
    const pendingRows = [];
    const inboundDistrictCounts = { 'Quận 2': 0, 'Quận 4': 0, 'Quận 7': 0, 'Quận 9': 0, 'Bình Thạnh': 0 };
    const inboundMpWh = { mp: 0, wh: 0, hv: 0 };

    (crawled.orders || []).forEach(o => {
      const { quan, phuong } = resolveArea(o.zoneId, o.wardName, o.districtName);
      if (o.address || o.wardName || o.sortCode) {
        cacheOrderAddressSafe(o.shipmentId, {
          orderId: o.shipmentId,
          address: o.address || [o.wardName, o.districtName || quan].filter(Boolean).join(', '),
          detailAddress: o.hasExactStreet ? o.address : '',
          ward: o.wardName || phuong,
          district: o.districtName || quan,
          locationType: o.locationType || '',
          sortCode: o.sortCode || '',
          zoneId: o.zoneId || '',
          isHv: o.isHv === 'Yes' ? 'YES' : 'NO',
          hasExactStreet: Boolean(o.hasExactStreet),
          source: 'SPX_INBOUND_LIVE'
        });
      }
      if (inboundDistrictCounts[quan] !== undefined) inboundDistrictCounts[quan]++;
      if (o.loaiHang === 'WH') inboundMpWh.wh++; else inboundMpWh.mp++;
      if (o.isHv === 'Yes') inboundMpWh.hv++;

      // Pending Attempt = LMHub_Received & chưa gán Rider
      if (o.status === 'LMHub_Received' && !o.driverName) {
        pendingRows.push({
          shipmentId: o.shipmentId,
          zoneId: o.zoneId,
          receivedTime: o.receivedTime,
          quan,
          phuong,
          loaiHang: o.loaiHang,
          isHv: o.isHv
        });
      }
    });

    // Gom nhóm Quận/Phường giống hệt runHangHoaComputeJob()
    let pendingMP = 0, pendingWH = 0, pendingHV = 0;
    const groupMap = {};
    pendingRows.forEach(o => {
      if (o.loaiHang === 'WH') pendingWH++; else pendingMP++;
      if (o.isHv === 'Yes') pendingHV++;
      const key = `${o.quan}||${o.phuong}`;
      if (!groupMap[key]) groupMap[key] = { quan: o.quan, phuong: o.phuong, soLuong: 0 };
      groupMap[key].soLuong++;
    });
    const groups = Object.values(groupMap);
    const orderQ2 = ['an khánh', 'an lợi đông', 'an phú', 'thảo điền', 'thủ thiêm', 'bình trưng đông', 'bình trưng tây', 'thạnh mỹ lợi', 'cát lái'];
    const orderQ7 = ['phú thuận', 'tân hưng', 'tân kiểng', 'tân phong', 'tân quy', 'tân phú', 'tân thuận đông', 'tân thuận tây', 'bình thuận', 'phú mỹ'];
    const orderQ9 = ['phước bình', 'phước long a', 'phước long b'];
    const groupsByDistrict = (keyword) => groups
      .filter(g => (g.quan || '').toLowerCase().includes(keyword.toLowerCase()))
      .map(g => ({ quan: g.quan, phuong: g.phuong, soLuong: g.soLuong }))
      .sort((a, b) => {
        const kw = keyword.toLowerCase();
        const pA = (a.phuong || '').toLowerCase();
        const pB = (b.phuong || '').toLowerCase();
        let idxA = 999, idxB = 999;
        if (kw.includes('quận 2')) { idxA = orderQ2.findIndex(x => pA.includes(x)); idxB = orderQ2.findIndex(x => pB.includes(x)); }
        else if (kw.includes('quận 7')) { idxA = orderQ7.findIndex(x => pA.includes(x)); idxB = orderQ7.findIndex(x => pB.includes(x)); }
        else if (kw.includes('quận 9')) { idxA = orderQ9.findIndex(x => pA.includes(x)); idxB = orderQ9.findIndex(x => pB.includes(x)); }
        if (idxA === -1) idxA = 999; if (idxB === -1) idxB = 999;
        if (idxA !== idxB) return idxA - idxB;
        const nA = parseInt((pA.match(/\d+/) || [])[0], 10);
        const nB = parseInt((pB.match(/\d+/) || [])[0], 10);
        if (!isNaN(nA) && !isNaN(nB) && nA !== nB) return nA - nB;
        return pA.localeCompare(pB, 'vi');
      });
    const countDistrict = (kw) => groups.filter(g => (g.quan || '').toLowerCase().includes(kw)).reduce((s, g) => s + g.soLuong, 0);

    const freshKpi = {
      tongDon: pendingRows.length,
      q2: countDistrict('quận 2'),
      q4: countDistrict('quận 4'),
      q7: countDistrict('quận 7'),
      q9: countDistrict('quận 9'),
      bt: countDistrict('bình thạnh'),
      donMp: pendingMP,
      donWh: pendingWH,
      donHv: pendingHV,
      lastUpdate: `SPX Live ${crawled.hhmmss}`
    };

    const sortedGroups = [...groups].sort((a, b) => b.soLuong - a.soLuong);
    const top5Phuong = sortedGroups.slice(0, 5).map((g, idx) => ({
      hang: `#${idx + 1}`,
      ten: g.phuong,
      quan: g.quan,
      soLuong: g.soLuong
    }));

    // Giữ nguyên bảng Bàn Giao HV hiện có từ PENDING ATTEMPT Sheet (và bổ sung đơn HV mới từ SPX nếu chưa có)
    const prevBanGiaoHv = Array.isArray(lastValidHangHoaResponse?.banGiaoHv) ? lastValidHangHoaResponse.banGiaoHv : [];
    const freshPayload = {
      kpi: freshKpi,
      top5Phuong,
      phuongQuan2: groupsByDistrict('quận 2'),
      phuongQuan4: groupsByDistrict('quận 4'),
      phuongQuan7: groupsByDistrict('quận 7'),
      phuongQuan9: groupsByDistrict('quận 9'),
      phuongBinhThanh: groupsByDistrict('bình thạnh'),
      banGiaoHv: prevBanGiaoHv,
      allRowsCount: crawled.totalOrders,
      cachedInboundOrders: pendingRows,
      liveSpxSyncAt: crawled.checkedAt,
      liveSpxInboundStats: {
        totalInboundToday: crawled.totalOrders,
        byDistrict: inboundDistrictCounts,
        mp: inboundMpWh.mp,
        wh: inboundMpWh.wh,
        hv: inboundMpWh.hv
      }
    };

    lastValidHangHoaResponse = freshPayload;
    lastValidHangHoaPack = buildJsonPack(freshPayload);
    lastHangHoaComputeTime = Date.now();

    const vnEnd = getNowVNParts();
    hangHoaLiveSpxJob.running = false;
    hangHoaLiveSpxJob.pct = 100;
    hangHoaLiveSpxJob.finishedAt = `${vnEnd.gioChot} ${vnEnd.ngayVN}`;
    hangHoaLiveSpxJob.pendingCount = pendingRows.length;
    hangHoaLiveSpxJob.hvCount = pendingHV;
    hangHoaLiveSpxJob.stage = `✅ Đã đồng bộ SPX Live (${crawled.totalOrders.toLocaleString('vi-VN')} đơn Inbound • ${pendingRows.length.toLocaleString('vi-VN')} đơn Pending • ${pendingHV} HV)!`;
    hangHoaLiveSpxJob.summary = {
      totalInbound: crawled.totalOrders,
      pendingTotal: pendingRows.length,
      pendingHv: pendingHV,
      pendingMp: pendingMP,
      pendingWh: pendingWH,
      byDistrict: inboundDistrictCounts,
      checkedAt: crawled.checkedAt
    };
  } catch (e) {
    const vnEnd = getNowVNParts();
    hangHoaLiveSpxJob.running = false;
    hangHoaLiveSpxJob.pct = 100;
    hangHoaLiveSpxJob.finishedAt = `${vnEnd.gioChot} ${vnEnd.ngayVN}`;
    hangHoaLiveSpxJob.error = e.message || 'Lỗi cào SPX Auto Inbound';
    hangHoaLiveSpxJob.stage = `❌ ${hangHoaLiveSpxJob.error}`;
  }
}

app.post('/api/hang-hoa/sync-spx-live', requireStaff, (req, res) => {
  if (hangHoaLiveSpxJob.running) {
    return res.json({ success: true, alreadyRunning: true, job: hangHoaLiveSpxJob });
  }
  const fteName = layTenFteTuSession(req, req.body?.fteName);
  runHangHoaLiveSpxSyncBackground(fteName).catch(() => {});
  return res.json({ success: true, started: true, job: hangHoaLiveSpxJob });
});

app.get('/api/hang-hoa/sync-spx-live/status', requireStaff, (req, res) => {
  return res.json({ success: true, job: hangHoaLiveSpxJob });
});

// Bổ sung Phường/Quận chuẩn từ 'ZONE ID'!E:G & Pending Cache để KHÔNG BAO GIỜ trả địa chỉ rỗng!
async function enrichOrderAddressWithZoneArea(info, orderId) {
  if (!info || typeof info !== 'object') return info;
  const sid = String(orderId || info.orderId || '').trim().toUpperCase();
  const pendingOrd = Array.isArray(lastValidHangHoaResponse?.cachedInboundOrders)
    ? lastValidHangHoaResponse.cachedInboundOrders.find(x => String(x.shipmentId || '').trim().toUpperCase() === sid)
    : null;
  const zoneId = String(info.zoneId || pendingOrd?.zoneId || '').trim().toUpperCase();
  const zoneMap = await fetchZoneIdLookupMapCached(false).catch(() => new Map());
  const zHit = zoneId ? zoneMap.get(zoneId) : null;

  const ward = String(info.ward || zHit?.phuong || pendingOrd?.phuong || '').trim();
  const district = String(info.district || zHit?.quan || pendingOrd?.quan || '').trim();
  const cleanArea = [ward, district].filter(Boolean).join(', ');
  const finalAddress = info.hasExactStreet
    ? (info.address || [info.detailAddress, ward, district].filter(Boolean).join(', '))
    : (info.address || cleanArea);

  return {
    ...info,
    orderId: sid,
    zoneId: zoneId || info.zoneId || '',
    ward,
    district,
    address: finalAddress,
    piiMasked: !info.hasExactStreet
  };
}

// THỐNG KÊ & LẤY DANH SÁCH MÃ ĐƠN CHƯA ĐƯỢC GÁN TỪ 'DATA AUTO' CHƯA CÓ ĐỊA CHỈ AWB (CHỈ FTE / ADMIN)
app.get('/api/order-address/awb-stats', requireStaff, async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const [, snap] = await Promise.all([
      hydrateAwbAddressCacheFromSheet(force),
      fetchDataAutoSnapshot(force)
    ]);
    // Tự động xóa địa chỉ ngày cũ & đơn đã chuyển trạng thái (đã gán Rider / đang giao / đã giao)
    const pruneRes = await pruneStaleAwbAddresses(snap, false);
    const pendingAll = snap.list || [];
    const quanFilter = String(req.query.quan || '').trim();
    const hvOnly = req.query.hvOnly === '1' || req.query.hvOnly === 'true';

    const filtered = pendingAll.filter(o => {
      if (quanFilter && quanFilter !== 'ALL' && String(o.quan || '').trim() !== quanFilter) return false;
      if (hvOnly && String(o.isHv || '').toLowerCase() !== 'yes') return false;
      return Boolean(o.shipmentId);
    });

    const missingOrderIds = [];
    const matchedSample = [];
    let matchedPending = 0;

    filtered.forEach(o => {
      const sid = String(o.shipmentId || '').trim().toUpperCase();
      const awb = awbAddressRamMap.get(sid);
      if (awb && awb.hasExactStreet && awb.address) {
        matchedPending++;
        if (matchedSample.length < 30) {
          matchedSample.push({
            orderId: sid,
            address: awb.address,
            ward: awb.ward || o.phuong || '',
            district: awb.district || o.quan || '',
            sortCode: awb.sortCode || '',
            updatedAt: awb.updatedAt || '',
            isHv: String(o.isHv || '').toLowerCase() === 'yes'
          });
        }
      } else {
        missingOrderIds.push(sid);
      }
    });

    return res.json({
      success: true,
      dataSource: 'DATA AUTO',
      totalPending: filtered.length,
      matchedPending,
      missingPending: missingOrderIds.length,
      awbCacheCount: awbAddressRamMap.size,
      prunedCount: pruneRes.totalRemoved,
      missingOrderIds: missingOrderIds.slice(0, 600),
      matchedSample,
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_DOI_DES_ID}/edit`
    });
  } catch (e) {
    return res.status(500).json({ success: false, message: 'Lỗi đọc thống kê địa chỉ AWB từ DATA AUTO: ' + e.message });
  }
});

// DỌN KHO ĐỊA CHỈ AWB THỦ CÔNG (XÓA ĐƠN NGÀY CŨ & ĐƠN ĐÃ CHUYỂN TRẠNG THÁI — CHỈ FTE / ADMIN)
app.post('/api/order-address/prune-awb', requireStaff, async (req, res) => {
  try {
    const [, snap] = await Promise.all([
      hydrateAwbAddressCacheFromSheet(true),
      fetchDataAutoSnapshot(true)
    ]);
    const pr = await pruneStaleAwbAddresses(snap, true);
    return res.json({
      success: true,
      ...pr,
      message: pr.totalRemoved > 0
        ? `🧹 Đã xóa ${pr.totalRemoved} địa chỉ cũ/đổi trạng thái (Ngày cũ: ${pr.removedOldDay} • Đổi trạng thái: ${pr.removedChangedStatus}) — Kho AWB còn ${pr.remaining} đơn Pending hôm nay!`
        : `✅ Kho AWB đang sạch (${pr.remaining} đơn Pending hôm nay, không có đơn cũ hay đơn đã đổi trạng thái)!`
    });
  } catch (e) {
    return res.status(500).json({ success: false, message: 'Lỗi dọn kho địa chỉ AWB: ' + e.message });
  }
});

// NẠP ĐỊA CHỈ TỪ MÀN HÌNH / PDF AWB MÁY KHO (CHỈ FTE / ADMIN — TỰ XÓA SẠCH SĐT KHÁCH HÀNG)
app.post('/api/order-address/import-awb', requireStaff, async (req, res) => {
  try {
    await hydrateAwbAddressCacheFromSheet(false);
    const fteName = layTenFteTuSession(req, req.body?.fteName);
    const vn = getNowVNParts();
    const updatedAt = `${vn.gioChot} ${vn.ngayVN}`;
    const sourceTag = String(req.body?.source || 'AWB_IMPORT').trim().slice(0, 40) || 'AWB_IMPORT';

    const collected = new Map();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText : '';

    if (rawText.trim()) {
      parseAwbRawTextServer(rawText).forEach(it => collected.set(it.orderId, it));
    }
    rawItems.forEach(raw => {
      if (!raw || typeof raw !== 'object') return;
      const oid = String(raw.orderId || raw.shipmentId || '').trim().toUpperCase();
      if (!/^[A-Z0-9_-]{8,32}$/.test(oid)) return;
      const cleanedAddr = lamSachDiaChiAwbAnToan(raw.address || raw.detailAddress || '');
      if (!cleanedAddr || cleanedAddr.length < 6) return;
      collected.set(oid, {
        orderId: oid,
        address: cleanedAddr,
        ward: String(raw.ward || '').trim().slice(0, 60),
        district: String(raw.district || '').trim().slice(0, 60),
        sortCode: String(raw.sortCode || '').trim().toUpperCase().slice(0, 40)
      });
    });

    const validEntries = [];
    const now = Date.now();
    for (const item of collected.values()) {
      if (validEntries.length >= 600) break;
      const entry = {
        orderId: item.orderId,
        address: item.address,
        detailAddress: item.address,
        ward: item.ward || '',
        district: item.district || '',
        sortCode: item.sortCode || '',
        hasExactStreet: true,
        source: sourceTag,
        updatedAt,
        updatedBy: fteName,
        ts: now
      };
      awbAddressRamMap.set(item.orderId, entry);
      cacheOrderAddressSafe(item.orderId, entry);
      validEntries.push(entry);
    }

    if (validEntries.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Không tìm thấy cặp Mã đơn + Địa chỉ hợp lệ nào! Vui lòng kiểm tra lại file PDF hoặc nội dung đã dán.'
      });
    }

    let persistedToSheet = false;
    let sheetTotalRows = 0;
    try {
      sheetTotalRows = await persistAwbAddressesToSheet(validEntries);
      persistedToSheet = true;
    } catch (sheetErr) {
      console.warn('[AWB_ADDRESS_CACHE] Persist Sheet warning:', sheetErr.message);
    }

    return res.json({
      success: true,
      importedCount: validEntries.length,
      totalAwbCache: awbAddressRamMap.size,
      persistedToSheet,
      sheetTotalRows,
      updatedAt,
      updatedBy: fteName,
      sample: validEntries.slice(0, 15).map(x => ({
        orderId: x.orderId,
        address: x.address,
        sortCode: x.sortCode
      })),
      sheetUrl: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_DOI_DES_ID}/edit`,
      message: `✅ Đã nạp ${validEntries.length} địa chỉ từ AWB (đã tự ẩn toàn bộ SĐT khách) — Rider có thể xem ngay!`
    });
  } catch (e) {
    return res.status(500).json({ success: false, message: 'Lỗi nạp địa chỉ AWB: ' + e.message });
  }
});

// ĐIỀU KHIỂN TỰ ĐỘNG NẠP AWB TỪ XA (DÙNG CHUNG 1 FILE SHEET CẦU NỐI SPREADSHEET_DOI_DES_ID CÙNG DATA AUTO & DASHBOARD KV2!)
const DEFAULT_AWB_PRINT_URL = 'https://spx.shopee.vn/#/order/awb-print';
const awbWorkerHbTrack = { lastSig: '', lastChangedAtRenderMs: 0 };

async function docTrangThaiAutoAwbTuSheet() {
  await damBaoTabAwbBridge(AWB_CTRL_TAB, AWB_CTRL_HEADERS);
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_DOI_DES_ID,
    range: `'${AWB_CTRL_TAB}'!A2:D40`
  });
  const map = {};
  (res.data.values || []).forEach(r => {
    const k = String(r[0] || '').trim();
    if (k) map[k] = { val: String(r[1] || '').trim(), by: String(r[2] || '').trim(), at: String(r[3] || '').trim() };
  });
  const parseJsonSafe = (str, fallback = null) => {
    if (!str) return fallback;
    try { return JSON.parse(str); } catch (e) { return fallback; }
  };
  const auto9to18 = map.AWB_AUTO_9_18 ? map.AWB_AUTO_9_18.val === '1' : true;
  const intervalMin = Math.max(5, Math.min(60, parseInt(map.AWB_AUTO_INTERVAL_MIN?.val || '20', 10) || 20));
  const rawUrl = (map.AWB_PRINT_URL?.val || '').trim();
  const awbPrintUrl = (!rawUrl || rawUrl.includes('#/orderManagement/awbPrint')) ? DEFAULT_AWB_PRINT_URL : rawUrl;
  const runCmd = parseJsonSafe(map.AWB_RUN_NOW_CMD?.val, null);
  const workerStatus = parseJsonSafe(map.AWB_WORKER_STATUS?.val, null);

  // Phát hiện worker Online miễn nhiễm lệch đồng hồ giữa PC kho & Render cloud!
  const hbSig = workerStatus ? `${workerStatus.heartbeatSeq || 0}|${workerStatus.heartbeatMs || 0}|${workerStatus.heartbeatAt || ''}` : '';
  if (hbSig && hbSig !== awbWorkerHbTrack.lastSig) {
    awbWorkerHbTrack.lastSig = hbSig;
    awbWorkerHbTrack.lastChangedAtRenderMs = Date.now();
  }
  const hbMs = Number(workerStatus?.heartbeatMs || 0);
  const isRecentByClock = hbMs > 0 && Math.abs(Date.now() - hbMs) < 180000;
  const isRecentByChange = awbWorkerHbTrack.lastChangedAtRenderMs > 0 && (Date.now() - awbWorkerHbTrack.lastChangedAtRenderMs < 180000);
  const workerOnline = Boolean(workerStatus && (isRecentByClock || isRecentByChange));
  const pendingCommand = Boolean(runCmd && runCmd.reqId && runCmd.reqId !== workerStatus?.processedReqId);
  return {
    auto9to18,
    intervalMin,
    awbPrintUrl,
    runCmd,
    workerStatus,
    workerOnline,
    pendingCommand
  };
}

async function ghiCauHinhAutoAwbLenSheet(updatesMap, actorName) {
  await damBaoTabAwbBridge(AWB_CTRL_TAB, AWB_CTRL_HEADERS);
  const existing = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_DOI_DES_ID,
    range: `'${AWB_CTRL_TAB}'!A2:D40`
  });
  const rows = existing.data.values || [];
  const vn = getNowVNParts();
  const atStr = `${vn.gioChot} ${vn.ngayVN}`;
  const toAppend = [];

  for (const [k, v] of Object.entries(updatesMap || {})) {
    const idx = rows.findIndex(r => String(r[0] || '').trim() === k);
    const rowVal = [k, String(v ?? ''), actorName || 'Admin', atStr];
    if (idx >= 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_DOI_DES_ID,
        range: `'${AWB_CTRL_TAB}'!A${idx + 2}:D${idx + 2}`,
        valueInputOption: 'RAW',
        requestBody: { values: [rowVal] }
      });
    } else {
      toAppend.push(rowVal);
    }
  }
  if (toAppend.length > 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_DOI_DES_ID,
      range: `'${AWB_CTRL_TAB}'!A:D`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: toAppend }
    });
  }
}

app.get('/api/order-address/awb-auto/status', requireStaff, async (req, res) => {
  try {
    const st = await docTrangThaiAutoAwbTuSheet();
    if (req.query.refresh === '1' || (st.workerStatus && st.workerStatus.lastImportedCount > 0)) {
      await hydrateAwbAddressCacheFromSheet(req.query.refresh === '1');
    }
    const vn = getNowVNParts();
    const inAutoWindow = vn.hour >= 9 && vn.hour < 18;
    return res.json({
      success: true,
      ...st,
      inAutoWindow,
      nowVN: `${vn.gioChot} ${vn.ngayVN}`,
      awbCacheCount: awbAddressRamMap.size
    });
  } catch (e) {
    return res.status(500).json({ success: false, message: 'Lỗi đọc trạng thái Auto AWB: ' + e.message });
  }
});

app.post('/api/order-address/awb-auto/command', requireStaff, async (req, res) => {
  try {
    const action = String(req.body?.action || 'RUN_NOW').trim().toUpperCase();
    const fteName = layTenFteTuSession(req, req.body?.fteName);
    const vn = getNowVNParts();
    const updates = {};

    if (typeof req.body?.awbPrintUrl === 'string' && req.body.awbPrintUrl.trim().startsWith('http')) {
      updates.AWB_PRINT_URL = req.body.awbPrintUrl.trim().slice(0, 400);
    }
    if (action === 'TOGGLE_AUTO' || typeof req.body?.auto9to18 === 'boolean') {
      updates.AWB_AUTO_9_18 = req.body.auto9to18 ? '1' : '0';
      if (req.body?.intervalMin) {
        updates.AWB_AUTO_INTERVAL_MIN = String(Math.max(5, Math.min(60, parseInt(req.body.intervalMin, 10) || 20)));
      }
    }

    let reqId = '';
    let targetCount = 0;
    if (action === 'RUN_NOW') {
      reqId = `AWB_${Date.now()}`;
      const quan = String(req.body?.quan || 'ALL').trim();
      const hvOnly = Boolean(req.body?.hvOnly);
      // Tự dọn đơn cũ/đổi trạng thái và đếm FULL toàn bộ đơn chưa gán từ DATA AUTO (KHÔNG giới hạn 500 đơn & không nhồi 6k ID vào 1 ô Sheet!)
      const [, snap] = await Promise.all([
        hydrateAwbAddressCacheFromSheet(false),
        fetchDataAutoSnapshot(true)
      ]);
      await pruneStaleAwbAddresses(snap, false);
      const unassignedAll = snap.list || [];
      const missingFiltered = unassignedAll.filter(o => {
        if (quan && quan !== 'ALL' && String(o.quan || '').trim() !== quan) return false;
        if (hvOnly && String(o.isHv || '').toLowerCase() !== 'yes') return false;
        return o.shipmentId && !awbAddressRamMap.has(o.shipmentId);
      });
      targetCount = missingFiltered.length;
      // Chỉ gửi danh sách orderIds khi có lọc riêng Quận (<= 1.500 đơn); nếu ALL thì để PC kho đọc FULL trực tiếp từ DATA AUTO!
      const inlineIds = (quan && quan !== 'ALL' && missingFiltered.length <= 1500)
        ? missingFiltered.map(o => o.shipmentId)
        : null;
      updates.AWB_RUN_NOW_CMD = JSON.stringify({
        reqId,
        requestedMs: Date.now(),
        requestedAt: `${vn.gioChot} ${vn.ngayVN}`,
        requestedBy: fteName,
        quan,
        hvOnly,
        fetchAllFromDataAuto: !inlineIds,
        targetCount,
        orderIds: inlineIds
      });
    }

    await ghiCauHinhAutoAwbLenSheet(updates, fteName);
    const st = await docTrangThaiAutoAwbTuSheet();
    const msg = action === 'RUN_NOW'
      ? (st.workerOnline
          ? `🚀 Đã gửi lệnh nạp FULL ${targetCount.toLocaleString('vi-VN')} đơn chưa gán từ DATA AUTO (${reqId}) — Máy kho đang dò AWB & lưu trực tiếp từng 100 đơn!`
          : `📡 Đã gửi lệnh nạp FULL ${targetCount.toLocaleString('vi-VN')} đơn từ DATA AUTO (${reqId})! Hãy mở DASHBOARD KV2 và bấm "🤖 AUTO AWB (9h-18h)" để máy kho chạy ngay!`)
      : (action === 'SAVE_URL'
          ? '✅ Đã lưu link trang AWB Print của máy kho!'
          : `✅ Đã ${st.auto9to18 ? 'BẬT' : 'TẮT'} chế độ Tự động nạp AWB khung 09:00–18:00 (mỗi ${st.intervalMin} phút)!`);

    return res.json({ success: true, reqId, targetCount, status: st, message: msg });
  } catch (e) {
    return res.status(500).json({ success: false, message: 'Lỗi gửi lệnh Auto AWB: ' + e.message });
  }
});

// Tự đồng bộ ngầm AWB_ADDRESS_CACHE + tự xóa đơn ngày cũ / đơn đã chuyển trạng thái mỗi 3 phút (để kho AWB luôn tinh gọn & Rider xem ngay!)
const awbCacheAutoHydrateInterval = setInterval(() => {
  if (process.env.SKIP_WARMUP === '1') return;
  (async () => {
    try {
      await hydrateAwbAddressCacheFromSheet(true);
      const snap = await fetchDataAutoSnapshot(false);
      await pruneStaleAwbAddresses(snap, false);
    } catch (e) {}
  })();
}, 180000);
awbCacheAutoHydrateInterval.unref();

// TRA CỨU ĐỊA CHỈ ĐƠN HÀNG (CHO RIDER & FTE DỄ KIẾM HÀNG — KHÔNG LỘ SĐT KHÁCH)
app.get('/api/order-address/:orderId', requireAuth, async (req, res) => {
  try {
    await hydrateAwbAddressCacheFromSheet(false);
    const orderId = String(req.params.orderId || '').trim().toUpperCase();
    if (!orderId || orderId.length < 6 || orderId.length > 40 || !/^[A-Z0-9_-]+$/.test(orderId)) {
      return res.status(400).json({ success: false, message: 'Mã đơn hàng không hợp lệ!' });
    }
    const cached = getCachedOrderAddressSafe(orderId);
    if (cached && cached.hasExactStreet) {
      const enrichedAwb = await enrichOrderAddressWithZoneArea(cached, orderId);
      return res.json({ success: true, fromCache: true, data: enrichedAwb });
    }
    if (cached && cached.sortCode && cached.address) {
      return res.json({ success: true, fromCache: true, data: cached });
    }
    const fetchedMap = await spxCrawler.fetchOrderAddressesBatchSpx(sheets, SPREADSHEET_DOI_DES_ID, [orderId], { concurrency: 1, timeoutMs: 10000 });
    const rawInfo = fetchedMap[orderId] || cached;
    if (!rawInfo) {
      return res.status(404).json({ success: false, message: `Không tìm thấy thông tin kiện cho đơn ${orderId} trên SPX!` });
    }
    const enriched = await enrichOrderAddressWithZoneArea(rawInfo, orderId);
    cacheOrderAddressSafe(orderId, enriched);
    return res.json({ success: true, fromCache: false, data: enriched });
  } catch (e) {
    const fallback = getCachedOrderAddressSafe(req.params.orderId);
    if (fallback) {
      const enrichedFb = await enrichOrderAddressWithZoneArea(fallback, req.params.orderId);
      return res.json({ success: true, fromCache: true, partial: true, data: enrichedFb });
    }
    return res.status(e.code === 'COOKIE_EXPIRED' ? 502 : 500).json({
      success: false,
      code: e.code || 'ADDRESS_LOOKUP_FAILED',
      message: e.message || 'Không tra được thông tin đơn hàng lúc này!'
    });
  }
});

app.post('/api/order-address/batch', requireAuth, async (req, res) => {
  try {
    await hydrateAwbAddressCacheFromSheet(false);
    const rawIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds : [];
    const cleanIds = Array.from(new Set(rawIds.map(x => String(x || '').trim().toUpperCase()).filter(id => /^[A-Z0-9_-]{6,40}$/.test(id)))).slice(0, 15);
    if (cleanIds.length === 0) return res.status(400).json({ success: false, message: 'Danh sách mã đơn trống!' });

    const out = {};
    const needFetch = [];
    for (const id of cleanIds) {
      const c = getCachedOrderAddressSafe(id);
      if (c && c.hasExactStreet) {
        out[id] = await enrichOrderAddressWithZoneArea(c, id);
      } else if (c && c.sortCode && c.address) {
        out[id] = c;
      } else {
        needFetch.push(id);
      }
    }

    if (needFetch.length > 0) {
      const fetched = await spxCrawler.fetchOrderAddressesBatchSpx(sheets, SPREADSHEET_DOI_DES_ID, needFetch, { concurrency: 4, timeoutMs: 10000 });
      for (const [k, v] of Object.entries(fetched)) {
        const enriched = await enrichOrderAddressWithZoneArea(v, k);
        cacheOrderAddressSafe(k, enriched);
        out[k] = enriched;
      }
    }
    // Bổ sung fallback cache cũ nếu SPX không trả thêm
    for (const id of cleanIds) {
      if (!out[id]) {
        const c = getCachedOrderAddressSafe(id);
        if (c) out[id] = await enrichOrderAddressWithZoneArea(c, id);
      }
    }
    return res.json({ success: true, count: Object.keys(out).length, results: out });
  } catch (e) {
    return res.status(e.code === 'COOKIE_EXPIRED' ? 502 : 500).json({
      success: false,
      code: e.code || 'ADDRESS_BATCH_FAILED',
      message: e.message || 'Lỗi tra cứu hàng loạt địa chỉ đơn hàng!'
    });
  }
});

// CẤU HÌNH LINK GROUP ZALO TỰ ĐỘNG (DUYỆT PHÉP / PENDING ATTEMPT / OPS 1-2)
let cachedZaloGroupsCfg = null;
let lastZaloGroupsTs = 0;

async function docCauHinhZaloGroups(force = false) {
  if (!force && cachedZaloGroupsCfg && (Date.now() - lastZaloGroupsTs < 120000)) {
    return cachedZaloGroupsCfg;
  }
  const cfg = {
    duyetPhepUrl: '',
    pendingAttemptUrl: '',
    ops12Url: '',
    updatedBy: '',
    updatedAt: ''
  };
  try {
    await damBaoTabOpsLog(APP_CONFIG_TAB, APP_CONFIG_HEADERS);
    const resSheet = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_OPS_LOG_ID,
      range: `'${APP_CONFIG_TAB}'!A2:D60`
    });
    (resSheet.data.values || []).forEach(r => {
      const k = String(r[0] || '').trim();
      const v = String(r[1] || '').trim();
      if (k === 'ZALO_GROUP_DUYET_PHEP') cfg.duyetPhepUrl = v;
      else if (k === 'ZALO_GROUP_PENDING_ATTEMPT') cfg.pendingAttemptUrl = v;
      else if (k === 'ZALO_GROUP_OPS_1_2') cfg.ops12Url = v;
      if (k.startsWith('ZALO_GROUP_')) {
        if (r[2]) cfg.updatedBy = String(r[2]).trim();
        if (r[3]) cfg.updatedAt = String(r[3]).trim();
      }
    });
  } catch (e) {}
  cachedZaloGroupsCfg = cfg;
  lastZaloGroupsTs = Date.now();
  return cfg;
}

app.get('/api/ops-pro/zalo-groups', requireStaff, async (req, res) => {
  try {
    const data = await docCauHinhZaloGroups(req.query.force === '1');
    return res.json({ success: true, data });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

app.post('/api/ops-pro/zalo-groups', requireStaff, async (req, res) => {
  try {
    const duyetPhepUrl = String(req.body?.duyetPhepUrl ?? '').trim().slice(0, 300);
    const pendingAttemptUrl = String(req.body?.pendingAttemptUrl ?? '').trim().slice(0, 300);
    const ops12Url = String(req.body?.ops12Url ?? '').trim().slice(0, 300);
    const fteName = layTenFteTuSession(req, req.body?.fteName);
    const vn = getNowVNParts();
    const updatedAt = `${vn.gioChot} ${vn.ngayVN}`;

    await withWriteLock('OPS_PRO_CONFIG_WRITE', async () => {
      await damBaoTabOpsLog(APP_CONFIG_TAB, APP_CONFIG_HEADERS);
      const resSheet = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_OPS_LOG_ID,
        range: `'${APP_CONFIG_TAB}'!A2:D60`
      });
      const rows = resSheet.data.values || [];
      const rowByKey = new Map();
      rows.forEach((r, idx) => {
        const k = String(r[0] || '').trim();
        if (k) rowByKey.set(k, idx + 2);
      });

      const pairs = [
        ['ZALO_GROUP_DUYET_PHEP', duyetPhepUrl],
        ['ZALO_GROUP_PENDING_ATTEMPT', pendingAttemptUrl],
        ['ZALO_GROUP_OPS_1_2', ops12Url]
      ];
      const updates = [];
      const appends = [];
      pairs.forEach(([k, v]) => {
        if (req.body && Object.prototype.hasOwnProperty.call(req.body,
          k === 'ZALO_GROUP_DUYET_PHEP' ? 'duyetPhepUrl' : (k === 'ZALO_GROUP_PENDING_ATTEMPT' ? 'pendingAttemptUrl' : 'ops12Url'))) {
          const hit = rowByKey.get(k);
          const vals = [k, v, fteName, updatedAt];
          if (hit) updates.push({ range: `'${APP_CONFIG_TAB}'!A${hit}:D${hit}`, values: [vals] });
          else appends.push(vals);
        }
      });
      if (updates.length > 0) {
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId: SPREADSHEET_OPS_LOG_ID,
          requestBody: { valueInputOption: 'RAW', data: updates }
        });
      }
      if (appends.length > 0) {
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_OPS_LOG_ID,
          range: `'${APP_CONFIG_TAB}'!A:D`,
          valueInputOption: 'RAW',
          requestBody: { values: appends }
        });
      }
    });

    cachedZaloGroupsCfg = null;
    lastZaloGroupsTs = 0;
    const fresh = await docCauHinhZaloGroups(true);
    return res.json({ success: true, data: fresh, message: '✅ Đã lưu link Group Zalo vận hành!' });
  } catch (e) {
    return res.status(500).json({ success: false, message: 'Lỗi lưu link Group Zalo: ' + e.message });
  }
});

// Khởi chạy server + nạp cấu hình ca + WARMUP RAM TÀI NGUYÊN & CACHE NGẦM ĐỂ 300 USER MỞ NHANH NHƯ 1 USER
const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Backend server đang chạy tại cổng: ${PORT}`);
  // Nén sẵn trước index.html & toàn bộ /js/*.js vào RAM ngay lúc boot -> 0ms CPU cho 300 người truy cập cùng lúc!
  try {
    getStaticAssetPack(path.join(__dirname, 'index.html'), 'text/html; charset=utf-8');
    const jsDir = path.join(__dirname, 'public', 'js');
    if (fs.existsSync(jsDir)) {
      fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).forEach(f => {
        getStaticAssetPack(path.join(jsDir, f), 'application/javascript; charset=utf-8');
      });
    }
  } catch (e) {}
  if (process.env.SKIP_WARMUP !== '1') {
    setTimeout(() => { taiCauHinhHaiCaTuSheet(); }, 1000);
    setTimeout(() => {
      Promise.allSettled([
        fetchRiderDataCached(false),
        layDuLieuSheetXinOff(false),
        damBaoSheetXinOffDuCot(),
        damBaoTabLogDuyetPhep(),
        layLayoutSheetOffNhanh(SPREADSHEET_TONG_QUAN_ID, 'TỔNG QUAN RD', false),
        (async () => {
          const opsMeta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_OPS_1_2_ID, fields: 'sheets.properties(title,sheetId)' });
          const foundOps = (opsMeta.data.sheets || []).find(s => s.properties.sheetId === GID_OPS_1_2);
          if (foundOps) {
            sheetTitleByGidCache[`${SPREADSHEET_OPS_1_2_ID}_${GID_OPS_1_2}`] = foundOps.properties.title;
            await layLayoutSheetOffNhanh(SPREADSHEET_OPS_1_2_ID, foundOps.properties.title, false);
          }
        })(),
        triggerHangHoaComputeBackground(),
        triggerPerformanceComputeBackground(),
        damBaoSheetViPhamHeaders(),
        withWriteLock('KHO_MA_6_SO', () => damBaoTabKhoMa6SoUnlocked(30, 500))
      ]).catch(() => {});
    }, 1800);
  }
});

let isShuttingDown = false;
async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`Nhận tín hiệu ${signal}, đang đẩy nốt các hàng đợi lên Google Sheets...`);
  try {
    await Promise.all([
      diemDanhWriteQueue.flushAll(),
      anhDiemDanhWriteQueue.flushAll(),
      xinOffCreateQueue.flushAll(),
      offSheetSyncEngine.flushAll(),
      hotStore.flushAll()
    ]);
  } catch (e) {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 10000).unref();
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));