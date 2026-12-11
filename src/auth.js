const http = require('http');
const crypto = require('crypto');
const { shell } = require('electron');
const store = require('./store');

const PROVIDERS = {
  google: {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'openid email profile https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/tasks',
    host: '127.0.0.1',
    extra: { access_type: 'offline', prompt: 'consent select_account' }
  },
  microsoft: {
    auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'offline_access openid email profile User.Read Calendars.ReadWrite Tasks.ReadWrite',
    host: 'localhost',
    extra: { prompt: 'select_account' }
  }
};

const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function startLoopback(state) {
  let finish;
  const promise = new Promise((resolve, reject) => {
    let done = false;
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/') { res.writeHead(404); return res.end(); }
      const err = u.searchParams.get('error');
      const code = u.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      if (err || !code || u.searchParams.get('state') !== state) {
        res.end(`<meta charset="utf-8"><body style="font-family:sans-serif;background:#111;color:#eee;padding:40px"><h2>Đăng nhập thất bại</h2><p>${esc(err || 'Phản hồi không hợp lệ')}</p>`);
        finish(new Error('Đăng nhập thất bại: ' + (err || 'phản hồi không hợp lệ')));
      } else {
        res.end('<meta charset="utf-8"><body style="font-family:sans-serif;background:#111;color:#eee;padding:40px"><h2>✅ Đăng nhập thành công</h2><p>Bạn có thể đóng tab này và quay lại ứng dụng.</p>');
        finish(null, code);
      }
    });
    const timer = setTimeout(() => finish(new Error('Hết thời gian chờ đăng nhập (5 phút).')), 5 * 60 * 1000);
    finish = (err, code) => {
      if (done) return; done = true;
      clearTimeout(timer); server.close();
      err ? reject(err) : resolve(code);
    };
    server.on('error', (e) => finish(e));
    startLoopback.server = server;
  });
  promise.catch(() => {});
  return new Promise((resolve, reject) => {
    const server = startLoopback.server;
    server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, promise }));
    server.once('error', reject);
  });
}

function decodeJwt(t) {
  try { return JSON.parse(Buffer.from(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); } catch { return {}; }
}

async function tokenRequest(provider, params, cfg) {
  const P = PROVIDERS[provider];
  const body = new URLSearchParams({ client_id: cfg.clientId, ...params });
  if (provider === 'google' && cfg.clientSecret) body.set('client_secret', cfg.clientSecret);
  const res = await fetch(P.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error_description || j.error || ('HTTP ' + res.status));
  return j;
}

// Đăng nhập OAuth 2.0 + PKCE qua trình duyệt hệ thống, nhận mã ở loopback
async function authorize(provider, extraScopes = []) {
  const settings = store.load().settings;
  const cfg = settings[provider];
  if (!cfg || !cfg.clientId) throw new Error(`Chưa nhập Client ID cho ${provider === 'google' ? 'Google' : 'Microsoft'}. Mở Cài đặt → Kết nối tài khoản để nhập.`);
  const P = PROVIDERS[provider];
  const verifier = b64u(crypto.randomBytes(48));
  const challenge = b64u(crypto.createHash('sha256').update(verifier).digest());
  const state = b64u(crypto.randomBytes(16));

  const { port, promise } = await startLoopback(state);
  const redirect = `http://${P.host}:${port}`;
  const url = new URL(P.auth);
  const q = { client_id: cfg.clientId, response_type: 'code', redirect_uri: redirect, scope: [P.scope, ...extraScopes].join(' '), state, code_challenge: challenge, code_challenge_method: 'S256', ...P.extra };
  Object.entries(q).forEach(([k, v]) => url.searchParams.set(k, v));
  await shell.openExternal(url.toString());

  const code = await promise;
  const tok = await tokenRequest(provider, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect }, cfg);
  const claims = decodeJwt(tok.id_token || '');
  const email = claims.email || claims.preferred_username || 'tài khoản';
  return {
    profile: { email, name: claims.name || email },
    scope: String(tok.scope || ''),
    tokens: { access: tok.access_token, refresh: tok.refresh_token, expiry: Date.now() + (tok.expires_in || 3600) * 1000 }
  };
}

async function getAccessToken(accountId, force = false) {
  const acc = store.load().accounts.find((a) => a.id === accountId);
  const t = store.getToken(accountId);
  if (!acc || !t) throw new Error('Tài khoản chưa đăng nhập, hãy kết nối lại.');
  if (!force && t.expiry - 60000 > Date.now()) return t.access;
  if (!t.refresh) throw new Error('Phiên đăng nhập đã hết hạn, hãy kết nối lại tài khoản.');
  const cfg = store.load().settings[acc.provider];
  const tok = await tokenRequest(acc.provider, { grant_type: 'refresh_token', refresh_token: t.refresh }, cfg);
  const nt = { access: tok.access_token, refresh: tok.refresh_token || t.refresh, expiry: Date.now() + (tok.expires_in || 3600) * 1000 };
  store.setToken(accountId, nt);
  return nt.access;
}

module.exports = { authorize, getAccessToken };
