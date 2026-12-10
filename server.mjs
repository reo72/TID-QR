// ローカル開発・Node.jsで公開する場合のサーバー。public/ を配り、/api/* は api.mjs で処理する。
// Cloudflare Workers で公開する場合は worker.js が使われ、このファイルは使われない。
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createApi, securityHeaders } from './api.mjs';
import { GameStore } from './store.mjs';

const publicDir = fileURLToPath(new URL('./public/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
};

// public/ の中の、配信してよいファイルのパスを返す。外に出るパスや設定ファイルは null。
function publicFile(pathname) {
  let name;
  try {
    name =
      pathname === '/'
        ? 'index.html'
        : pathname === '/ranking'
          ? 'ranking.html'
          : decodeURIComponent(pathname.slice(1));
  } catch {
    return null;
  }
  const file = path.resolve(publicDir, name);
  const base = path.basename(file);
  if (!file.startsWith(publicDir) || base.startsWith('.') || base.startsWith('_')) return null;
  return types[path.extname(file)] ? file : null;
}

async function readBody(req, limit = 1000) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit) break;
  }
  return body;
}

// 記録はローカルの SQLite ファイル(既定は data/local.sqlite)に保存する。テストでは ':memory:'。
export function createServer({
  staffPin = process.env.STAFF_PIN,
  dbPath = process.env.DB_PATH ?? 'data/local.sqlite',
  maxTries,
  windowMs,
} = {}) {
  if (dbPath !== ':memory:') mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  const store = new GameStore((query, ...params) => db.prepare(query).all(...params));
  const handleApi = createApi({ maxTries, windowMs });
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        const request = new Request(url, {
          method: req.method,
          headers: {
            'Content-Type': req.headers['content-type'] ?? '',
            Authorization: req.headers.authorization ?? '',
          },
          body: req.method === 'POST' ? await readBody(req) : undefined,
        });
        const r = await handleApi(request, { staffPin, ip: req.socket.remoteAddress, store });
        res.writeHead(r.status, Object.fromEntries(r.headers));
        res.end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      for (const [k, v] of Object.entries(securityHeaders)) res.setHeader(k, v);
      const file = publicFile(url.pathname);
      if (!file) return res.writeHead(404).end('Not found');
      let data;
      try {
        data = await readFile(file);
      } catch {
        return res.writeHead(404).end('Not found');
      }
      res.setHeader('Content-Type', types[path.extname(file)]);
      // 画像は1日キャッシュ。HTML/JS/CSSは毎回更新を確認する(Service Workerがオフライン時を受け持つ)。
      res.setHeader(
        'Cache-Control',
        url.pathname.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache',
      );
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
