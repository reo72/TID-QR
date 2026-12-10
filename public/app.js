import { flowers, fresh, complete, collect, restore, findByCode, findByQrText } from './game.js';
const app = document.querySelector('#app'),
  modal = document.querySelector('#modal');
const params = new URLSearchParams(location.search),
  demo = params.get('mode') === 'demo',
  key = demo ? 'tid-demo-v1' : 'tid-adventure-v1';
let state;
try {
  state = restore(localStorage.getItem(key));
} catch {
  state = fresh();
}
let page = 'adventure',
  pending = params.get('treasure'),
  storageFailed = false;
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    storageFailed = true;
  }
}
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
function render() {
  app.innerHTML = `<header><a class="brand" href="/${demo ? '?mode=demo' : ''}"><span class="seal">✧</span><span>百花星祭<small>DIGITAL EXPLORERS</small></span></a><span class="edition">2027 · 星をめぐる冒険</span><button id="help" class="quiet">遊び方 <span>?</span></button></header>${demo ? '<div class="notice">体験モード：花をタップして遊べます。探索の記録とは別に保存されます。</div>' : ''}${storageFailed ? '<div class="notice">記録を保存できません。ブラウザーの保存設定を確認してください。</div>' : ''}<main><section class="heading"><div><p class="eyebrow">THE STARFLOWER QUEST</p><h1>星の花を<span>さがして。</span></h1><p>アステルとピリカと、きみだけの冒険へ。</p></div><div class="chapter">✦<span>キャンパスに咲く<br>6つの小さな奇跡</span></div></section><div class="layout"><aside class="hero"><img src="/assets/aster.png" alt="星の花を探す探検隊長アステルの紹介"><div class="hero-caption"><span>YOUR ADVENTURE PARTNER</span><h2>「きっと、この先に<br>何かあるよ！」</h2></div></aside><section class="workspace"><nav aria-label="ゲームメニュー">${tab('adventure', '✧', '冒険')}${tab('collection', '❋', '花の図鑑')}<button id="scan" class="scan-button" aria-label="QRコードをカメラで読み取る"><span class="scan-circle">${cameraIcon}</span><span>読み取る</span></button>${tab('hints', '⌖', 'ヒント')}<button class="nav-help"><span class="nav-icon">?</span><span>遊び方</span></button></nav><div id="content"></div></section></div><footer><span>✧ 百花星祭 · デジタル探検隊</span><button id="setup">スタッフ用</button><button id="reset">記録をリセット</button></footer></main>`;
  document.querySelector('#help').onclick = help;
  document.querySelector('.nav-help').onclick = help;
  document.querySelector('#scan').onclick = scan;
  document.querySelector('#setup').onclick = () => requirePin(setup);
  document.querySelector('#reset').onclick = reset;
  document.querySelectorAll('[data-page]').forEach(
    (b) =>
      (b.onclick = () => {
        page = b.dataset.page;
        render();
      }),
  );
  content();
}
function content() {
  const el = document.querySelector('#content');
  if (!state.started) {
    el.innerHTML = `<div class="intro"><p class="eyebrow">ようこそ、デジタル探検隊へ</p><h2>きみの発見が、<br>星の花を咲かせる。</h2><p>キャンパスに散らばった6つの星の花。<br>QRコードを見つけて、小さな謎を解こう。</p><div class="steps"><span><b>01</b> 探す</span><span><b>02</b> 読み取る</span><span><b>03</b> 花を集める</span></div><button class="primary" id="start">✦ 冒険をはじめる</button><p class="micro">所要時間 約15〜30分 · 保護者と一緒に参加できます</p>${!demo ? '<a class="demo-link" href="/?mode=demo">まずは体験モードで遊ぶ</a>' : ''}<div class="safety">⌖ 歩くときは画面を閉じよう。<br>QRコードは安全な場所で立ち止まって読み取ってね。</div></div>`;
    document.querySelector('#start').onclick = () => {
      state.started = true;
      save();
      render();
      openPending();
    };
    return;
  }
  el.innerHTML = `<div class="progress-heading"><div><p class="eyebrow">${page === 'hints' ? 'PIRIKA’S GUIDE' : page === 'collection' ? 'YOUR COLLECTION' : 'YOUR ADVENTURE'}</p><h2>${page === 'hints' ? 'ピリカの道しるべ' : page === 'collection' ? '星の花の図鑑' : complete(state) ? '6つの花が、そろった！' : '星の花を集めよう'}</h2></div><div class="count">${count()}<small> / 6</small></div></div><div class="progress" role="progressbar" aria-label="星の花の収集" aria-valuenow="${count()}" aria-valuemin="0" aria-valuemax="6"><i style="width:${(count() / 6) * 100}%"></i></div>${page === 'hints' ? '<p class="description">ぴぴっ！ こっちだよ！<br>探す場所に迷ったら、スタッフにも聞いてね。</p>' : '<p class="description">' + (demo ? '花をタップして、ミニゲームに挑戦しよう。' : '会場のQRコードを「読み取る」ボタンで読み取ろう。') + '</p>'}<div class="flower-grid">${flowers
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
}
function card(f, i) {
  const got = state.collected.includes(f.id);
  return `<button class="flower ${got ? 'found' : ''}" data-flower="${f.id}" style="--flower:${f.color}"><span class="flower-no">STARFLOWER ${String(i + 1).padStart(2, '0')}</span><span class="flower-icon">${got || demo ? f.icon : '✧'}</span><b>${f.name}</b><small>${got ? '✓ 発見ずみ' : page === 'hints' ? 'ヒントを見る' : demo ? '挑戦する' : 'まだだよ'}</small></button>`;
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
      (b.onclick = () => {
        if (Number(b.dataset.answer) !== f.correct) {
          document.querySelector('#feedback').textContent = 'おしい！ もう一度考えてみよう。';
          return;
        }
        state = collect(state, f.id);
        save();
        render();
        dialog(
          `<div class="reward sparkle" style="color:${f.color}">${f.icon}</div><p class="eyebrow">STARFLOWER DISCOVERED!</p><h2>${f.name}を見つけた！</h2><p>${complete(state) ? '6つの花がそろったよ。受付へ戻ろう！' : 'きみの冒険に、またひとつ花が咲いた。'}</p><button class="primary" id="continue">${complete(state) ? '認定証を見る' : '冒険をつづける'}</button>`,
        );
        modal.querySelector('#continue').onclick = () => (complete(state) ? finish() : modal.close());
      }),
  );
}
// アプリ内カメラでQRを読み取る。読めたら、その花のクイズを開く。
// 対応ブラウザーでは標準の BarcodeDetector を、それ以外(iPhoneなど)では jsQR を使う。
async function scan() {
  dialog(
    '<p class="eyebrow">QR SCAN</p><h2>QRコードを読み取る</h2><div class="scanner"><video id="scan-video" playsinline muted></video><span class="scan-frame" aria-hidden="true"></span></div><p id="scan-status" class="scan-status" role="status">カメラを準備しています…</p>',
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
  const tick = async () => {
    if (!active) return;
    let text = null;
    try {
      text = await decode(video);
    } catch {
      // 読めないフレームは飛ばす
    }
    if (!active) return;
    if (text) {
      const f = findByQrText(text);
      if (f) {
        stop();
        if (navigator.vibrate) navigator.vibrate(60);
        if (!state.started) {
          state.started = true;
          save();
          render();
        }
        challenge(f);
        return;
      }
      status.textContent = 'このQRは百花星祭のQRではないみたい。会場の星花パネルのQRを読み取ってね。';
    }
    setTimeout(tick, 180);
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
    `<p class="eyebrow">MISSION COMPLETE</p><div class="reward">✧</div><h2>デジタル探検隊<br>冒険の認定証</h2><p>6つの星の花を見つけたきみへ。<br>すてきな発見をありがとう！</p><div class="certificate">${flowers
      .slice(0, 6)
      .map((f) => `<span style="color:${f.color}">${f.icon}</span>`)
      .join(
        '',
      )}</div><p>${demo ? '体験モードの認定証です。景品交換には使えません。' : state.exchanged ? 'この端末では交換済みとして記録されています。' : 'この画面を受付スタッフに見せてね。'}</p>${!demo && !state.exchanged ? '<button class="quiet" id="exchange">スタッフ用：交換済みにする</button>' : ''}<p class="micro">端末内の記録です。本番の景品交換は受付台帳でも確認してください。</p>`,
  );
  modal.querySelector('#exchange')?.addEventListener('click', () => requirePin(confirmExchange));
}
function confirmExchange() {
  dialog(
    '<h2>景品を渡しましたか？</h2><p>受付台帳を確認し、景品を渡した後に記録してください。</p><button class="primary" id="confirm-exchange">交換済みを記録</button>',
  );
  document.querySelector('#confirm-exchange').onclick = () => {
    state.exchanged = true;
    save();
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
      if (r.ok) return next();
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
    '<p class="eyebrow">HOW TO PLAY</p><h2>冒険のしおり</h2><ol><li>「冒険をはじめる」を押そう。</li><li>会場の星花パネルを探そう。</li><li>下の「読み取る」ボタン(またはスマートフォンのカメラ)でQRを読み取り、謎に答えよう。</li><li>6つ集まったら受付へ戻ろう！</li></ol><p>毎回、同じ端末・同じブラウザーで開いてね。記録はこのブラウザーに保存されます。</p><div class="safety">歩きスマホは禁止。小さなお子さんは保護者と一緒に。困ったらスタッフに声をかけよう。</div>',
  );
}
function reset() {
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
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
