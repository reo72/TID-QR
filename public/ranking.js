// ブースの画面に出すランキング。10秒ごとに自動で更新する。
// スタッフがPINを入れると、各行に「ランキングから消す」ボタンが出る(不適切な名前の対応用)。
import { flowers } from './game.js';

const rowsEl = document.querySelector('#rows');
const params = new URLSearchParams(location.search);
const limit = Math.min(200, Math.max(1, Number(params.get('limit')) || 30));
let staffPin = null;
// アニメーション用: 前回の順位(id → 順位)と参加者数
let prevRanks = null;
let prevTotal = null;

const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const time = (ms) => {
  if (ms == null) return '—';
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function row(r) {
  const icons = flowers
    .slice(0, 6)
    .map(
      (f) =>
        `<i class="${r.flowers.includes(f.id) ? 'got' : ''}" style="--c:${f.color}" title="${f.name}">${f.icon}</i>`,
    )
    .join('');
  const legend = r.legend ? '<i class="got legend" title="幻の星花">❈</i>' : '';
  const hide = staffPin ? `<button class="hide" data-id="${escape(r.id)}">消す</button>` : '';
  // 最初の表示は上から順に出す。更新で新しく入った人・順位が上がった人は光らせる
  const before = prevRanks?.get(r.id);
  const motion = !prevRanks ? 'enter' : before === undefined || before > r.rank ? 'flash' : '';
  return `<div class="row rank-${r.rank <= 3 ? r.rank : 'n'} ${motion}" style="--i:${r.rank - 1}" role="row"><span class="rank" role="cell">${r.rank}</span><span class="name" role="cell">${escape(r.name)}${hide}</span><span class="col-flowers" role="cell">${icons}${legend}</span><span class="num" role="cell">${r.count}<small>/6</small></span><span class="time" role="cell">${time(r.timeMs)}</span></div>`;
}

async function refresh() {
  try {
    const r = await fetch(`/api/ranking?limit=${limit}`, { cache: 'no-store' });
    if (!r.ok) throw Error();
    const data = await r.json();
    rowsEl.innerHTML = data.rows.map(row).join('');
    prevRanks = new Map(data.rows.map((r) => [r.id, r.rank]));
    document.querySelector('#empty').hidden = data.rows.length > 0;
    const total = document.querySelector('#total');
    total.textContent = data.total;
    if (prevTotal !== null && prevTotal !== data.total) {
      total.classList.remove('bump');
      void total.offsetWidth;
      total.classList.add('bump');
    }
    prevTotal = data.total;
    document.querySelector('#updated').textContent =
      `最終更新 ${new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  } catch {
    document.querySelector('#updated').textContent = '通信できません。自動でもう一度読み込みます。';
  }
}

rowsEl.addEventListener('click', async (e) => {
  const button = e.target.closest('.hide');
  if (!button) return;
  const name = button.parentElement.firstChild.textContent;
  if (
    !confirm(
      `「${name}」をランキングから消しますか？\n(本人はそのまま遊び続けられます。同じ名前はもう使えません)`,
    )
  )
    return;
  const r = await fetch('/api/ranking/hide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: staffPin, id: button.dataset.id }),
  }).catch(() => null);
  if (!r?.ok) alert('消せませんでした。PINか通信状態を確認してください。');
  refresh();
});

document.querySelector('#staff').addEventListener('click', () => {
  const form = document.querySelector('#staff-form');
  form.hidden = !form.hidden;
  if (!form.hidden) document.querySelector('#pin').focus();
});
document.querySelector('#staff-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pin = document.querySelector('#pin').value;
  const error = document.querySelector('#staff-error');
  const r = await fetch('/api/staff', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  }).catch(() => null);
  if (!r?.ok) {
    error.textContent =
      r?.status === 429 ? '試行回数が多すぎます。少し待ってください。' : 'PINが違うか、通信できません。';
    return;
  }
  staffPin = pin;
  error.textContent = '';
  e.target.hidden = true;
  document.body.classList.add('staff-mode');
  refresh();
});

refresh();
setInterval(refresh, 10_000);
