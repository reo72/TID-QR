// /api/* の処理。Cloudflare Worker(worker.js)とローカルのNodeサーバー(server.mjs)で共通に使う。
// Web標準の Request / Response だけで書いているので、どちらでも同じように動く。
import QRCode from 'qrcode';
import { findByCode } from './public/game.js';

// public/_headers と同じ値にしておく(server.test.js で一致を確かめている)。
export const securityHeaders = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

// QRにできるのは「/?treasure=<この祭のコード>」の形だけ。任意URLのQR作成には使わせない。
export function isTreasureUrl(value) {
  if (!value || value.length > 2000) return false;
  try {
    const u = new URL(value);
    const keys = [...u.searchParams.keys()];
    return (
      ['http:', 'https:'].includes(u.protocol) &&
      u.pathname === '/' &&
      !u.hash &&
      keys.length === 1 &&
      keys[0] === 'treasure' &&
      Boolean(findByCode(u.searchParams.get('treasure')))
    );
  } catch {
    return false;
  }
}

// 長さが違っても処理時間が変わりにくい比較。
function samePin(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const empty = (status) => new Response(null, { status, headers: securityHeaders });
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      ...securityHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
// store が返す error をHTTPの状態コードにする
const errorStatus = {
  bad_name: 400,
  bad_birthday: 400,
  name_taken: 409,
  unauthorized: 401,
  unknown_flower: 404,
  not_complete: 409,
  not_found: 404,
};

// 失敗回数でいったん止める仕組み(PINの総当たり・誕生日の総当たりを防ぐ)。
function limiter(maxTries, windowMs) {
  const failures = new Map();
  return {
    blocked(key) {
      const r = failures.get(key);
      return Boolean(r && Date.now() - r.since < windowMs && r.count >= maxTries);
    },
    fail(key) {
      const now = Date.now();
      const r = failures.get(key);
      const fresh = !r || now - r.since >= windowMs;
      failures.set(key, { since: fresh ? now : r.since, count: fresh ? 1 : r.count + 1 });
    },
    clear(key) {
      failures.delete(key);
    },
  };
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > 2000) throw Error('too large');
  const data = JSON.parse(text || '{}');
  if (!data || typeof data !== 'object') throw Error('bad json');
  return data;
}

const postPaths = ['/api/staff', '/api/register', '/api/collect', '/api/exchange', '/api/ranking/hide'];
const bearer = (request) => /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1] ?? null;

export function createApi({
  maxTries = 5,
  windowMs = 60_000,
  loginTries = 10,
  loginWindowMs = 10 * 60_000,
} = {}) {
  // Cloudflareでは全員の /api/* を1つの Durable Object が処理するので、回数は全体で数えられる。
  const pinLimit = limiter(maxTries, windowMs);
  const loginLimit = limiter(loginTries, loginWindowMs);

  // PINが正しければ null、違えばエラーのレスポンスを返す
  function checkPin(pin, staffPin, ip) {
    if (!staffPin) return empty(503);
    if (pinLimit.blocked(ip)) return empty(429);
    if (samePin(pin, staffPin)) {
      pinLimit.clear(ip);
      return null;
    }
    pinLimit.fail(ip);
    return empty(403);
  }

  async function qr(request) {
    const value = new URL(request.url).searchParams.get('url');
    if (!isTreasureUrl(value)) return empty(400);
    // SVGにしているのは、Cloudflare WorkersでもNode専用の機能なしで作れるため。
    const svg = await QRCode.toString(value, {
      type: 'svg',
      width: 400,
      margin: 3,
      errorCorrectionLevel: 'M',
    });
    return new Response(svg, {
      headers: { ...securityHeaders, 'Content-Type': 'image/svg+xml; charset=utf-8' },
    });
  }

  const result = (r) => (r.error ? json({ error: r.error }, errorStatus[r.error] ?? 400) : json(r));

  // /api/* 以外は null を返す(呼び出し側が静的ファイルを配る)。
  return async function handleApi(request, { staffPin, ip = 'unknown', store } = {}) {
    const { pathname, searchParams } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return null;
    if (pathname === '/api/qr') return request.method === 'GET' ? qr(request) : empty(405);
    if (pathname === '/api/ranking') {
      if (request.method !== 'GET') return empty(405);
      return json(await store.ranking(searchParams.get('limit')));
    }
    if (pathname === '/api/me') {
      if (request.method !== 'GET') return empty(405);
      return result(await store.me(bearer(request)));
    }
    if (!postPaths.includes(pathname)) return empty(404);
    if (request.method !== 'POST') return empty(405);
    let body;
    try {
      body = await readJson(request);
    } catch {
      return empty(400);
    }
    switch (pathname) {
      case '/api/staff':
        return checkPin(body.pin, staffPin, ip) ?? empty(204);
      case '/api/register': {
        if (loginLimit.blocked(ip)) return empty(429);
        const r = await store.register(body.name, body.birthday);
        if (r.error === 'name_taken') loginLimit.fail(ip);
        return result(r);
      }
      case '/api/collect':
        return result(await store.collect(bearer(request), body.code, body.answer));
      case '/api/exchange':
        return checkPin(body.pin, staffPin, ip) ?? result(await store.exchange(bearer(request)));
      case '/api/ranking/hide':
        return checkPin(body.pin, staffPin, ip) ?? result(await store.hide(body.id));
      default:
        return empty(404);
    }
  };
}
