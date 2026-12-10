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

export function createApi({ maxTries = 5, windowMs = 60_000 } = {}) {
  // IPごとのPIN失敗回数。総当たりを防ぐ。
  // Cloudflareでは実行環境(isolate)ごとの記録なので、目安の制限になる。
  const failures = new Map();

  async function staff(request, staffPin, ip) {
    if (request.method !== 'POST') return empty(405);
    if (!staffPin) return empty(503);
    const now = Date.now();
    const record = failures.get(ip);
    if (record && now - record.since < windowMs && record.count >= maxTries) return empty(429);
    let pin;
    try {
      const text = await request.text();
      if (text.length > 1000) return empty(413);
      pin = JSON.parse(text).pin;
    } catch {
      return empty(400);
    }
    if (samePin(pin, staffPin)) {
      failures.delete(ip);
      return empty(204);
    }
    const fresh = !record || now - record.since >= windowMs;
    failures.set(ip, { since: fresh ? now : record.since, count: fresh ? 1 : record.count + 1 });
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

  // /api/* 以外は null を返す(呼び出し側が静的ファイルを配る)。
  return async function handleApi(request, { staffPin, ip = 'unknown' } = {}) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/staff') return staff(request, staffPin, ip);
    if (pathname === '/api/qr') return qr(request);
    if (pathname.startsWith('/api/')) return empty(404);
    return null;
  };
}
