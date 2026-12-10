import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import QRCode from 'qrcode';
import { findByCode } from './game.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
};
const files = [
  'index.html',
  'style.css',
  'app.js',
  'game.js',
  'sw.js',
  'assets/aster.png',
  'assets/pirika.png',
];
const securityHeaders = {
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

function samePin(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

async function readJson(req, limit = 1000) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit) throw Error('too large');
  }
  return JSON.parse(body);
}

export function createServer({ staffPin = process.env.STAFF_PIN, maxTries = 5, windowMs = 60_000 } = {}) {
  // 端末ごと(IPごと)のPIN失敗回数。総当たりを防ぐ。
  const failures = new Map();
  return http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(securityHeaders)) res.setHeader(k, v);
    try {
      const u = new URL(req.url, 'http://localhost');
      if (u.pathname === '/api/staff') {
        if (req.method !== 'POST') return res.writeHead(405).end();
        if (!staffPin) return res.writeHead(503).end();
        const ip = req.socket.remoteAddress;
        const now = Date.now();
        const record = failures.get(ip);
        if (record && now - record.since < windowMs && record.count >= maxTries)
          return res.writeHead(429).end();
        let pin;
        try {
          pin = (await readJson(req)).pin;
        } catch {
          return res.writeHead(400).end();
        }
        if (samePin(pin, staffPin)) {
          failures.delete(ip);
          return res.writeHead(204).end();
        }
        const fresh = !record || now - record.since >= windowMs;
        failures.set(ip, { since: fresh ? now : record.since, count: fresh ? 1 : record.count + 1 });
        return res.writeHead(403).end();
      }
      if (u.pathname === '/api/qr') {
        const value = u.searchParams.get('url');
        if (!isTreasureUrl(value)) return res.writeHead(400).end();
        res.setHeader('Content-Type', 'image/png');
        res.end(await QRCode.toBuffer(value, { width: 400, margin: 3, errorCorrectionLevel: 'M' }));
        return;
      }
      const name = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname.slice(1));
      if (!files.includes(name)) return res.writeHead(404).end('Not found');
      const data = await readFile(path.join(root, name));
      res.setHeader('Content-Type', types[path.extname(name)]);
      // 画像は1日キャッシュ。HTML/JS/CSSは毎回更新を確認する(Service Workerがオフライン時を受け持つ)。
      res.setHeader('Cache-Control', name.startsWith('assets/') ? 'public, max-age=86400' : 'no-cache');
      res.end(data);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end('Server error');
    }
  });
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  if (!process.env.STAFF_PIN) console.warn('注意: STAFF_PIN が未設定です。スタッフ用機能は使えません。');
  const port = Number(process.env.PORT) || 5173;
  createServer().listen(port, '0.0.0.0', () => console.log(`Local: http://localhost:${port}`));
}
