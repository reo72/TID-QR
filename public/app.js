import { flowers, fresh, complete, collect, restore, findByCode, findByQrText } from './game.js';
const app = document.querySelector('#app'),
  modal = document.querySelector('#modal');
const params = new URLSearchParams(location.search),
  demo = params.get('mode') === 'demo';
// 体験モードは今までどおり端末内に保存。通常モードはアカウント(名前+誕生日)でサーバーに保存する。
const DEMO_KEY = 'tid-demo-v1',
  TOKEN_KEY = 'tid-token-v1',
  PLAYER_KEY = 'tid-player-v1';
let page = 'adventure',
  pending = params.get('treasure'),
  storageFailed = false,
  notice = '';
function load(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    storageFailed = true;
  }
}
let token = demo ? null : load(TOKEN_KEY);
let player = null;
try {
  player = demo || !token ? null : JSON.parse(load(PLAYER_KEY));
} catch {
  player = null;
}
const fromPlayer = (p) => (p ? { started: true, collected: p.collected, exchanged: p.exchanged } : fresh());
let state = demo ? restore(load(DEMO_KEY)) : fromPlayer(player);
function save() {
  if (demo) store(DEMO_KEY, JSON.stringify(state));
}
function setPlayer(p) {
  player = p;
  state = fromPlayer(p);
  store(PLAYER_KEY, p ? JSON.stringify(p) : null);
}
function logout() {
  token = null;
  store(TOKEN_KEY, null);
  setPlayer(null);
}
// サーバーのAPIを呼ぶ。失敗しても例外にせず { ok, status, data } を返す。
async function api(path, body) {
  try {
    const r = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
    if (r.status === 401 && token) {
      logout();
      render();
    }
    return { ok: r.ok, status: r.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}
const minutes = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`;
};
const count = () => flowers.slice(0, 6).filter((f) => state.collected.includes(f.id)).length;
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
function dialog(html) {
  modal.innerHTML = `<button class="close" aria-label="閉じる">×</button>${html}`;
  if (!modal.open) modal.showModal();
  modal.querySelector('.close').onclick = () => modal.close();
}
const cameraIcon =
  '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.6"/></svg>';
function tab(id, icon, label) {
  const active = page === id;
  return `<button data-page="${id}" class="${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''}><span class="nav-icon">${icon}</span><span>${label}</span></button>`;
}
// アニメーション用の状態
let firstRender = true,
  prevCount = null,
  justFound = null,
  lastPage = null;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// 花を見つけたときに飛び散る光の粒
const burst = (color) =>
  `<div class="burst" aria-hidden="true" style="--c:${color}">${Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg;--d:${70 + (i % 3) * 22}px"></i>`).join('')}</div>`;
function render() {
  app.innerHTML = `<header><a class="brand" href="/${demo ? '?mode=demo' : ''}"><span class="seal">✧</span><span>百花星祭<small>DIGITAL EXPLORERS</small></span></a><span class="edition">2027 · 星をめぐる冒険</span><button id="help" class="quiet">遊び方 <span>?</span></button></header>${demo ? '<div class="notice">体験モード：花をタップして遊べます。探索の記録とは別に保存されます。</div>' : ''}${storageFailed ? '<div class="notice">記録を保存できません。ブラウザーの保存設定を確認してください。</div>' : ''}<main><section class="heading"><div><p class="eyebrow">THE STARFLOWER QUEST</p><h1>星の花を<span>さがして。</span></h1><p>アステルとピリカと、きみだけの冒険へ。</p></div><div class="chapter">✦<span>キャンパスに咲く<br>6つの小さな奇跡</span></div></section><div class="layout"><aside class="hero"><img src="/assets/aster.png" alt="星の花を探す探検隊長アステルの紹介"><div class="hero-caption"><span>YOUR ADVENTURE PARTNER</span><h2>「きっと、この先に<br>何かあるよ！」</h2></div></aside><section class="workspace"><nav aria-label="ゲームメニュー">${tab('adventure', '✧', '冒険')}${tab('collection', '❋', '花の図鑑')}<button id="scan" class="scan-button" aria-label="QRコードをカメラで読み取る"><span class="scan-circle">${cameraIcon}</span><span>読み取る</span></button>${tab('hints', '⌖', 'ヒント')}<button class="nav-help"><span class="nav-icon">?</span><span>遊び方</span></button></nav><div id="content"></div></section></div><footer><span>✧ 百花星祭 · デジタル探検隊</span><a href="/ranking">ランキング</a><button id="setup">スタッフ用</button>${demo ? '<button id="reset">記録をリセット</button>' : player ? '<button id="reset">ログアウト</button>' : ''}</footer></main>`;
  document.querySelector('#help').onclick = help;
  document.querySelector('.nav-help').onclick = help;
  document.querySelector('#scan').onclick = scan;
  document.querySelector('#setup').onclick = () => requirePin(setup);
  document.querySelector('#reset')?.addEventListener('click', reset);
  document.querySelectorAll('[data-page]').forEach(
    (b) =>
      (b.onclick = () => {
        page = b.dataset.page;
        render();
      }),
  );
  content();
  if (firstRender && !reduceMotion) {
    app.classList.add('entering');
    setTimeout(() => app.classList.remove('entering'), 1800);
  }
  firstRender = false;
}
function content() {
  const el = document.querySelector('#content');
  el.classList.toggle('switching', lastPage !== null && lastPage !== page);
  lastPage = page;
  if (!state.started) {
    el.innerHTML = `<div class="intro"><p class="eyebrow">ようこそ、デジタル探検隊へ</p><h2>きみの発見が、<br>星の花を咲かせる。</h2><p>キャンパスに散らばった6つの星の花。<br>QRコードを見つけて、小さな謎を解こう。</p><div class="steps"><span><b>01</b> 探す</span><span><b>02</b> 読み取る</span><span><b>03</b> 花を集める</span></div>${demo ? '<button class="primary" id="start">✦ 冒険をはじめる</button>' : signupForm()}<p class="micro">所要時間 約15〜30分 · 保護者と一緒に参加できます</p>${!demo ? '<a class="demo-link" href="/?mode=demo">まずは体験モードで遊ぶ</a>' : ''}<div class="safety">⌖ 歩くときは画面を閉じよう。<br>QRコードは安全な場所で立ち止まって読み取ってね。</div></div>`;
    document.querySelector('#start')?.addEventListener('click', () => {
      state.started = true;
      save();
      render();
      openPending();
    });
    document.querySelector('#signup')?.addEventListener('submit', signup);
    return;
  }
  el.innerHTML = `<div class="progress-heading"><div><p class="eyebrow">${page === 'hints' ? 'PIRIKA’S GUIDE' : page === 'collection' ? 'YOUR COLLECTION' : 'YOUR ADVENTURE'}</p><h2>${page === 'hints' ? 'ピリカの道しるべ' : page === 'collection' ? '星の花の図鑑' : complete(state) ? '6つの花が、そろった！' : '星の花を集めよう'}</h2></div><div class="count">${count()}<small> / 6</small></div></div>${player ? `<p class="player-name">✦ ${escape(player.name)} さんの冒険</p>` : ''}<div class="progress" role="progressbar" aria-label="星の花の収集" aria-valuenow="${count()}" aria-valuemin="0" aria-valuemax="6"><i style="width:${(count() / 6) * 100}%"></i></div>${page === 'hints' ? '<p class="description">ぴぴっ！ こっちだよ！<br>探す場所に迷ったら、スタッフにも聞いてね。</p>' : '<p class="description">' + (demo ? '花をタップして、ミニゲームに挑戦しよう。' : '会場のQRコードを「読み取る」ボタンで読み取ろう。') + '</p>'}<div class="flower-grid">${flowers
    .slice(0, 6)
    .map((f, i) => card(f, i))
    .join(
      '',
    )}</div><button class="legend" data-flower="legend"><span>❈</span><div><b>${state.collected.includes('legend') ? '幻の星花を発見！' : 'もうひとつの、小さなひみつ'}</b><small>冒険を続けるきみに。幻の星花を探そう。</small></div><span>✧</span></button>${complete(state) ? `<button class="primary" id="finish">✦ 冒険の認定証を見る</button>` : ''}<div class="tip"><span>✧</span><p><b>ピリカのひとこと</b><br>急がなくてもだいじょうぶ。きみのペースで探そう！</p></div>`;
  el.querySelectorAll('[data-flower]').forEach(
    (b) =>
      (b.onclick = () => {
        const f = flowers.find((f) => f.id === b.dataset.flower);
        if (page === 'hints') hint(f);
        else if (state.collected.includes(f.id)) detail(f);
        else if (demo) challenge(f);
        else hint(f);
      }),
  );
  el.querySelector('#finish')?.addEventListener('click', finish);
  const now = count();
  const bar = el.querySelector('.progress i');
  if (prevCount !== null && prevCount !== now && !reduceMotion) {
    bar.style.width = `${(prevCount / 6) * 100}%`;
    requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = `${(now / 6) * 100}%`)));
    el.querySelector('.count').classList.add('bump');
  }
  prevCount = now;
  if (justFound) setTimeout(() => (justFound = null), 1600);
}
function card(f, i) {
  const got = state.collected.includes(f.id);
  return `<button class="flower ${got ? 'found' : ''} ${justFound === f.id ? 'just-found' : ''}" data-flower="${f.id}" style="--flower:${f.color};--i:${i}"><span class="flower-no">STARFLOWER ${String(i + 1).padStart(2, '0')}</span><span class="flower-icon">${got || demo ? f.icon : '✧'}</span><b>${f.name}</b><small>${got ? '✓ 発見ずみ' : page === 'hints' ? 'ヒントを見る' : demo ? '挑戦する' : 'まだだよ'}</small></button>`;
}
function signupForm() {
  return `<form id="signup" class="signup" novalidate>${notice ? `<p class="signup-notice">${escape(notice)}</p>` : ''}<label for="name">ユーザー名(ニックネーム)</label><input id="name" name="name" maxlength="12" autocomplete="nickname" required placeholder="例: ほしのはな"><label for="birthday">誕生日</label><input id="birthday" name="birthday" type="date" min="1900-01-01" required><p class="micro">名前はランキングに表示されます。本名ではなくニックネームにしてね。誕生日は合言葉として使い、表示されません。</p><button class="primary">✦ 冒険をはじめる</button><p id="signup-error" class="signup-error" role="status"></p></form>`;
}
async function signup(e) {
  e.preventDefault();
  const form = e.target;
  const error = document.querySelector('#signup-error');
  const name = form.elements.name.value.trim();
  const birthday = form.elements.birthday.value;
  if (!name || !birthday) {
    error.textContent = '名前と誕生日を入れてね。';
    return;
  }
  form.querySelector('button').disabled = true;
  const r = await api('/api/register', { name, birthday });
  form.querySelector('button').disabled = false;
  if (!r.ok) {
    error.textContent =
      {
        bad_name: '名前は1〜12文字で入れてね(< と > は使えません)。',
        bad_birthday: '誕生日を正しく入れてね。',
        name_taken:
          'その名前はもう使われているよ。前に登録した人は、同じ誕生日を入れてね。はじめての人は、別の名前にしてね。',
      }[r.data?.error] ??
      (r.status === 429
        ? '何回もまちがえたので、少し待ってからもう一度ためしてね。'
        : '通信できなかったよ。電波のいいところで、もう一度ためしてね。');
    return;
  }
  token = r.data.token;
  store(TOKEN_KEY, token);
  setPlayer(r.data.player);
  notice = '';
  render();
  if (pending) openPending();
  else if (r.data.resumed)
    dialog(`<h2>おかえり、${escape(player.name)} さん！</h2><p>前の続きから遊べるよ。</p>`);
}
function shake(el) {
  el.classList.remove('shake');
  void el.offsetWidth; // 同じボタンを続けて押しても、もう一度ゆれるように
  el.classList.add('shake');
}
function hint(f) {
  dialog(
    `<p class="eyebrow">PIRIKA’S HINT</p><h2>${f.name}のヒント</h2><p>${f.hint}</p><p class="micro">会場の正式な設置場所はスタッフに確認してね。立入禁止の場所には入らないでね。</p>`,
  );
}
function detail(f) {
  dialog(
    `<div class="reward" style="color:${f.color}">${f.icon}</div><p class="eyebrow">DISCOVERED</p><h2>${f.name}</h2><p>きみが見つけた、冒険のたいせつな記録。</p>`,
  );
}
function challenge(f) {
  if (state.collected.includes(f.id)) {
    detail(f);
    return;
  }
  dialog(
    `<p class="eyebrow">小さな謎に挑戦！</p><div class="reward" style="color:${f.color}">${f.icon}</div><h2>${f.name}</h2><p>${f.question}</p><div class="answers">${f.answers.map((a, i) => `<button data-answer="${i}">${escape(a)}</button>`).join('')}</div><p id="feedback" role="status"></p>`,
  );
  modal.querySelectorAll('[data-answer]').forEach(
    (b) =>
      (b.onclick = async () => {
        const feedback = document.querySelector('#feedback');
        if (demo) {
          if (Number(b.dataset.answer) !== f.correct) {
            feedback.textContent = 'おしい！ もう一度考えてみよう。';
            shake(b);
            return;
          }
          state = collect(state, f.id);
          save();
        } else {
          // 正解かどうかはサーバーで判定し、集めた時刻も記録する
          modal.querySelectorAll('[data-answer]').forEach((x) => (x.disabled = true));
          const r = await api('/api/collect', { code: f.code, answer: Number(b.dataset.answer) });
          modal.querySelectorAll('[data-answer]').forEach((x) => (x.disabled = false));
          if (!r.ok) {
            feedback.textContent =
              r.status === 401
                ? 'もう一度、名前と誕生日を入れてね。'
                : '通信できなかったよ。電波のいいところで、もう一度押してね。';
            return;
          }
          if (!r.data.correct) {
            feedback.textContent = 'おしい！ もう一度考えてみよう。';
            shake(b);
            return;
          }
          setPlayer(r.data.player);
        }
        justFound = f.id;
        render();
        dialog(
          `<div class="reward-wrap">${burst(f.color)}<div class="reward sparkle" style="color:${f.color}">${f.icon}</div></div><p class="eyebrow">STARFLOWER DISCOVERED!</p><h2>${f.name}を見つけた！</h2><p>${complete(state) ? '6つの花がそろったよ。受付へ戻ろう！' : 'きみの冒険に、またひとつ花が咲いた。'}</p><button class="primary" id="continue">${complete(state) ? '認定証を見る' : '冒険をつづける'}</button>`,
        );
        modal.querySelector('#continue').onclick = () => (complete(state) ? finish() : modal.close());
      }),
  );
}
// QRを枠の中に入れたまま、この時間かざし続けると読み取り完了になる
const HOLD_MS = 2000;
// 手ぶれで一瞬読めなくなっても、この時間内ならかざし続けている扱いにする
const LOST_MS = 600;
// アプリ内カメラでQRを読み取る。一定時間かざし続けたら、その花のクイズを開く。
// 対応ブラウザーでは標準の BarcodeDetector を、それ以外(iPhoneなど)では jsQR を使う。
async function scan() {
  dialog(
    '<p class="eyebrow">QR SCAN</p><h2>QRコードを読み取る</h2><div class="scanner"><video id="scan-video" playsinline muted></video><span class="scan-frame" aria-hidden="true"></span><span class="scan-line" aria-hidden="true"></span></div><div class="scan-hold" aria-hidden="true"><i></i></div><p id="scan-status" class="scan-status" role="status">カメラを準備しています…</p>',
  );
  const status = document.querySelector('#scan-status');
  if (!navigator.mediaDevices?.getUserMedia) {
    status.textContent = 'この端末ではカメラを使えません。スマートフォンのカメラアプリでQRを読み取ってね。';
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
  } catch {
    status.textContent =
      'カメラを使えませんでした。ブラウザーでカメラを許可するか、スマートフォンのカメラアプリでQRを読み取ってね。';
    return;
  }
  const video = document.querySelector('#scan-video');
  // 許可を待つ間に画面が閉じられていたら、すぐにカメラを止める
  if (!modal.open || !video) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  let active = true;
  const stop = () => {
    active = false;
    stream.getTracks().forEach((t) => t.stop());
    modal.removeEventListener('close', stop);
  };
  modal.addEventListener('close', stop);
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    // 自動再生が止められても、フレームは読めることが多いので続ける
  }
  status.textContent = 'QRコードを枠の中に入れてね。';
  let decode;
  try {
    decode = await qrDecoder();
  } catch {
    stop();
    status.textContent = '読み取りの準備に失敗しました。通信状態を確認して、もう一度ためしてね。';
    return;
  }
  const scanner = document.querySelector('.scanner');
  const bar = document.querySelector('.scan-hold i');
  let holdCode = null,
    holdStart = 0,
    lastSeen = 0;
  const resetHold = () => {
    holdCode = null;
    scanner.classList.remove('locked');
    bar.style.width = '0%';
  };
  const tick = async () => {
    if (!active) return;
    let text = null;
    try {
      text = await decode(video);
    } catch {
      // 読めないフレームは飛ばす
    }
    if (!active) return;
    const now = performance.now();
    const f = text ? findByQrText(text) : undefined;
    if (f) {
      if (holdCode !== f.code) {
        // 新しいQRをとらえた。ここから時間を数える
        holdCode = f.code;
        holdStart = now;
        scanner.classList.add('locked');
        if (navigator.vibrate) navigator.vibrate(20);
      }
      lastSeen = now;
      const progress = Math.min(1, (now - holdStart) / HOLD_MS);
      bar.style.width = `${progress * 100}%`;
      status.textContent =
        progress < 1
          ? `星花のQRを見つけた！ そのまま動かさないでね(あと${Math.ceil((HOLD_MS - (now - holdStart)) / 1000)}秒)`
          : '読み取れた！';
      if (progress >= 1) {
        stop();
        scanner.classList.add('done');
        if (navigator.vibrate) navigator.vibrate([40, 60, 80]);
        await new Promise((r) => setTimeout(r, 450));
        if (!modal.open) return;
        if (!demo && !player) {
          // 先に登録してもらい、登録が終わったらこの花のクイズを出す
          pending = f.code;
          notice = '先に名前と誕生日を登録してね。登録すると、読み取った花のクイズが始まるよ。';
          modal.close();
          page = 'adventure';
          render();
          return;
        }
        if (!state.started) {
          state.started = true;
          save();
          render();
        }
        challenge(f);
        return;
      }
    } else if (holdCode && now - lastSeen > LOST_MS) {
      // 枠から外れたら最初からやり直し
      resetHold();
      status.textContent = 'QRが枠から外れたよ。もう一度、枠の中に入れてね。';
    } else if (text && !holdCode) {
      status.textContent = 'このQRは百花星祭のQRではないみたい。会場の星花パネルのQRを読み取ってね。';
    }
    setTimeout(tick, 120);
  };
  tick();
}
let decoderPromise;
function qrDecoder() {
  decoderPromise ??= (async () => {
    if ('BarcodeDetector' in window) {
      try {
        if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
          const detector = new BarcodeDetector({ formats: ['qr_code'] });
          return async (video) =>
            video.videoWidth ? ((await detector.detect(video))[0]?.rawValue ?? null) : null;
        }
      } catch {
        // 使えなければ jsQR に切り替える
      }
    }
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/vendor/jsQR.js';
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    return async (video) => {
      if (!video.videoWidth) return null;
      const scale = Math.min(1, 640 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
    };
  })();
  decoderPromise.catch(() => (decoderPromise = undefined));
  return decoderPromise;
}
function openPending() {
  if (!pending || !state.started) return;
  const f = findByCode(pending);
  pending = null;
  history.replaceState(null, '', demo ? '/?mode=demo' : '/');
  if (f) challenge(f);
  else dialog('<h2>このQRは見つからないよ</h2><p>百花星祭のQRコードか、スタッフに確認してね。</p>');
}
function finish() {
  dialog(
    `<p class="eyebrow">MISSION COMPLETE</p><div class="reward-wrap">${burst('#c9993c')}<div class="reward sparkle">✧</div></div><h2>デジタル探検隊<br>冒険の認定証</h2>${player ? `<p class="cert-name">${escape(player.name)} さん · ${minutes(player.timeMs)}</p>` : ''}<p>6つの星の花を見つけたきみへ。<br>すてきな発見をありがとう！</p><div class="certificate">${flowers
      .slice(0, 6)
      .map((f, i) => `<span style="color:${f.color};--i:${i}">${f.icon}</span>`)
      .join(
        '',
      )}</div><p>${demo ? '体験モードの認定証です。景品交換には使えません。' : state.exchanged ? '景品は交換済みです。' : 'この画面を受付スタッフに見せてね。'}</p>${!demo && !state.exchanged ? '<button class="quiet" id="exchange">スタッフ用：交換済みにする</button>' : ''}<p class="micro"><a href="/ranking">ランキングを見る</a></p>`,
  );
  modal.querySelector('#exchange')?.addEventListener('click', () => requirePin(confirmExchange));
}
function confirmExchange(pin) {
  dialog(
    '<h2>景品を渡しましたか？</h2><p>景品を渡した後に記録してください。</p><button class="primary" id="confirm-exchange">交換済みを記録</button><p id="exchange-error" role="status"></p>',
  );
  document.querySelector('#confirm-exchange').onclick = async () => {
    const r = await api('/api/exchange', { pin });
    if (!r.ok) {
      document.querySelector('#exchange-error').textContent =
        '記録できませんでした。通信状態を確認してください。';
      return;
    }
    setPlayer(r.data.player);
    render();
    finish();
  };
}
// スタッフ用PINをサーバーで確かめてから next を呼ぶ。PINはクライアントに置かない。
function requirePin(next) {
  dialog(
    '<h2>スタッフ確認</h2><p>スタッフ用のPINを入力してください。</p><form id="pin-form"><label for="pin">PIN</label><input id="pin" type="password" inputmode="numeric" autocomplete="off" required><button class="primary">確認する</button><p id="pin-error" role="status"></p></form>',
  );
  modal.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const error = document.querySelector('#pin-error');
    try {
      const r = await fetch('/api/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: document.querySelector('#pin').value }),
      });
      if (r.ok) return next(document.querySelector('#pin').value);
      error.textContent =
        r.status === 429
          ? '試行回数が多すぎます。少し待ってからもう一度試してください。'
          : r.status === 503
            ? 'サーバーにスタッフ用PINが設定されていません。'
            : 'PINが違います。';
    } catch {
      error.textContent = 'サーバーに接続できません。通信状態を確認してください。';
    }
  };
}
function help() {
  dialog(
    '<p class="eyebrow">HOW TO PLAY</p><h2>冒険のしおり</h2><ol><li>名前(ニックネーム)と誕生日を入れて、冒険をはじめよう。</li><li>会場の星花パネルを探そう。</li><li>下の「読み取る」ボタン(またはスマートフォンのカメラ)でQRを読み取り、謎に答えよう。</li><li>6つ集まったら受付へ戻ろう！</li></ol><p>記録はサーバーに保存されます。スマホが変わっても、同じ名前と誕生日を入れれば続きから遊べます。集めた数と時間はランキングに出ます(誕生日は出ません)。</p><div class="safety">歩きスマホは禁止。小さなお子さんは保護者と一緒に。困ったらスタッフに声をかけよう。</div>',
  );
}
function reset() {
  if (!demo) {
    dialog(
      '<h2>この端末からログアウトしますか？</h2><p>集めた花の記録はサーバーに残ります。同じ名前と誕生日を入れれば、続きから遊べます。</p><button class="primary" id="confirm-logout">ログアウトする</button>',
    );
    document.querySelector('#confirm-logout').onclick = () => {
      logout();
      modal.close();
      render();
    };
    return;
  }
  dialog(
    '<h2>冒険の記録を消しますか？</h2><p>集めた花の記録が消えます。この操作は取り消せません。景品の交換済み記録は残ります。</p><button class="primary" id="confirm-reset">記録を消して最初に戻る</button>',
  );
  document.querySelector('#confirm-reset').onclick = () => {
    state = { ...fresh(), exchanged: state.exchanged };
    save();
    modal.close();
    render();
  };
}
function setup() {
  dialog(
    `<h2>QRパネルを準備する</h2><p>スマートフォンから接続できる公開URL、または同じWi-Fi内のPCのIPアドレスを入力してください。</p><label for="base">会場で使用するURL</label><input id="base" type="url" value="${escape(location.origin)}"><p class="micro">localhost は別のスマートフォンから開けません。ヒントと実際の設置場所を合わせてください。</p><button class="primary" id="generate">7枚のQRパネルを作る</button><div id="panels"></div>`,
  );
  document.querySelector('#generate').onclick = () => {
    let base;
    try {
      base = new URL(document.querySelector('#base').value);
      if (!['http:', 'https:'].includes(base.protocol)) throw Error();
    } catch {
      document.querySelector('#panels').textContent = 'http または https のURLを入力してください。';
      return;
    }
    const target = document.querySelector('#panels');
    target.innerHTML =
      '<button id="print" class="primary">パネルを印刷する</button>' +
      flowers
        .map((f) => {
          const u = new URL('/', base);
          u.searchParams.set('treasure', f.code);
          return `<article class="qr-panel"><p>百花星祭 · 星の花をさがして</p><h2>${f.icon} ${f.name}</h2><img src="/api/qr?url=${encodeURIComponent(u.href)}" alt="${f.name}のQRコード"><p>止まって読み取ろう！</p><small>${escape(u.href)}</small></article>`;
        })
        .join('');
    document.querySelector('#print').onclick = () => window.print();
  };
}
render();
openPending();
if (token) {
  api('/api/me').then((r) => {
    if (r.ok) {
      setPlayer(r.data.player);
      render();
    }
  });
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
