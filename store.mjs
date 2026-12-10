// 参加者のアカウント・集めた花・ランキングをSQLiteに保存する。
// Cloudflare では Durable Object の SQLite、ローカルでは node:sqlite を使う。
// exec(sql, ...params) は結果の行(オブジェクトの配列)を返す関数。
import { flowers, findByCode } from './public/game.js';

const NORMAL = flowers.slice(0, 6).map((f) => f.id);
const NORMAL_SQL = NORMAL.map((id) => `'${id}'`).join(',');

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

// 名前は前後の空白を除き、全角英数などをそろえる。比較用のキーは大文字小文字を区別しない。
export function normalizeName(name) {
  const display = String(name ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim();
  const length = [...display].length;
  if (length < 1 || length > 12 || /[\u0000-\u001f\u007f<>�]/.test(display)) return null;
  return { display, key: display.toLowerCase() };
}

// 誕生日は YYYY-MM-DD。1900年以降で、今日より前の実在する日付だけ受け付ける。
export function normalizeBirthday(value, now = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  if (y < 1900 || date.getTime() > now) return null;
  return m[0];
}

export class GameStore {
  constructor(exec, { now = () => Date.now() } = {}) {
    this.exec = exec;
    this.now = now;
    exec(`CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_key TEXT NOT NULL UNIQUE,
      secret TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      exchanged INTEGER NOT NULL DEFAULT 0,
      hidden INTEGER NOT NULL DEFAULT 0
    )`);
    exec(`CREATE TABLE IF NOT EXISTS finds (
      player_id TEXT NOT NULL,
      flower TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY (player_id, flower)
    )`);
    exec(`CREATE TABLE IF NOT EXISTS tokens (
      hash TEXT PRIMARY KEY,
      player_id TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`);
  }

  // 新しい名前なら登録、同じ名前+同じ誕生日なら続きから(別の端末でも)。
  // 誕生日は合言葉として使い、ハッシュだけを保存する(表示も返却もしない)。
  async register(name, birthday) {
    const n = normalizeName(name);
    if (!n) return { error: 'bad_name' };
    const b = normalizeBirthday(birthday, this.now());
    if (!b) return { error: 'bad_birthday' };
    const secret = await sha256(`tid-qr:${n.key}:${b}`);
    const [found] = this.exec('SELECT id, secret FROM players WHERE name_key = ?', n.key);
    let id;
    let resumed = false;
    if (found) {
      if (found.secret !== secret) return { error: 'name_taken' };
      id = found.id;
      resumed = true;
    } else {
      id = crypto.randomUUID();
      this.exec(
        'INSERT INTO players (id, name, name_key, secret, created_at) VALUES (?, ?, ?, ?, ?)',
        id,
        n.display,
        n.key,
        secret,
        this.now(),
      );
    }
    const token = randomToken();
    this.exec(
      'INSERT INTO tokens (hash, player_id, created_at) VALUES (?, ?, ?)',
      await sha256(token),
      id,
      this.now(),
    );
    return { token, resumed, player: this.player(id) };
  }

  async playerIdByToken(token) {
    if (!token || typeof token !== 'string' || token.length > 100) return null;
    const [row] = this.exec('SELECT player_id FROM tokens WHERE hash = ?', await sha256(token));
    return row?.player_id ?? null;
  }

  player(id) {
    const [p] = this.exec('SELECT id, name, created_at, exchanged FROM players WHERE id = ?', id);
    if (!p) return null;
    const finds = this.exec('SELECT flower, at FROM finds WHERE player_id = ? ORDER BY at, flower', id);
    const normal = finds.filter((f) => NORMAL.includes(f.flower));
    return {
      id: p.id,
      name: p.name,
      createdAt: p.created_at,
      collected: finds.map((f) => f.flower),
      count: normal.length,
      timeMs: normal.length ? Math.max(...normal.map((f) => f.at)) - p.created_at : null,
      exchanged: p.exchanged === 1,
    };
  }

  async me(token) {
    const id = await this.playerIdByToken(token);
    return id ? { player: this.player(id) } : { error: 'unauthorized' };
  }

  // 正解かどうかはサーバーで判定する。同じ花をもう一度送っても記録は変わらない。
  async collect(token, code, answer) {
    const id = await this.playerIdByToken(token);
    if (!id) return { error: 'unauthorized' };
    const f = findByCode(code);
    if (!f) return { error: 'unknown_flower' };
    if (Number(answer) !== f.correct) return { correct: false, player: this.player(id) };
    this.exec('INSERT OR IGNORE INTO finds (player_id, flower, at) VALUES (?, ?, ?)', id, f.id, this.now());
    return { correct: true, flower: f.id, player: this.player(id) };
  }

  async exchange(token) {
    const id = await this.playerIdByToken(token);
    if (!id) return { error: 'unauthorized' };
    const p = this.player(id);
    if (p.count < NORMAL.length) return { error: 'not_complete' };
    this.exec('UPDATE players SET exchanged = 1 WHERE id = ?', id);
    return { player: this.player(id) };
  }

  // 並び順: 集めた数(幻の星花は含めない)が多い順 → 時間が短い順 → 先に登録した順。
  // 時間 = 登録してから、最後に通常の花を集めるまで。
  ranking(limit = 50) {
    const rows = this.exec(
      `SELECT p.id, p.name, p.created_at,
        COALESCE(SUM(CASE WHEN f.flower IN (${NORMAL_SQL}) THEN 1 ELSE 0 END), 0) AS count,
        MAX(CASE WHEN f.flower IN (${NORMAL_SQL}) THEN f.at END) AS last_at,
        COALESCE(MAX(CASE WHEN f.flower = 'legend' THEN 1 ELSE 0 END), 0) AS legend,
        GROUP_CONCAT(f.flower) AS flowers
      FROM players p LEFT JOIN finds f ON f.player_id = p.id
      WHERE p.hidden = 0
      GROUP BY p.id
      ORDER BY count DESC, (last_at IS NULL), (last_at - p.created_at) ASC, p.created_at ASC
      LIMIT ?`,
      Math.max(1, Math.min(200, Number(limit) || 50)),
    );
    const [{ total }] = this.exec('SELECT COUNT(*) AS total FROM players WHERE hidden = 0');
    return {
      total,
      rows: rows.map((r, i) => ({
        rank: i + 1,
        id: r.id,
        name: r.name,
        count: r.count,
        legend: r.legend === 1,
        flowers: r.flowers ? r.flowers.split(',') : [],
        timeMs: r.last_at == null ? null : r.last_at - r.created_at,
      })),
    };
  }

  // スタッフ用: ランキングから消す(本人の記録は残るので、遊び続けられる)
  hide(id) {
    const [p] = this.exec('SELECT id FROM players WHERE id = ?', String(id ?? ''));
    if (!p) return { error: 'not_found' };
    this.exec('UPDATE players SET hidden = 1 WHERE id = ?', p.id);
    return { ok: true };
  }
}
