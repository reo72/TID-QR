export const flowers = [
  {
    id: 'fire',
    code: '-5L8VkcF',
    name: '炎の星花',
    icon: '✹',
    color: '#de784d',
    hint: 'あたたかな色の案内板を探してみよう。',
    question: 'コンピューターの「頭脳」はどれ？',
    answers: ['CPU', 'マウス', 'スピーカー'],
    correct: 0,
  },
  {
    id: 'water',
    code: 'xK7ZjoA7',
    name: '水の星花',
    icon: '❋',
    color: '#4b9fc7',
    hint: '青い星花のマークが目印だよ。',
    question: '水滴の数を数えよう。💧💧💧',
    answers: ['2こ', '3こ', '4こ'],
    correct: 1,
  },
  {
    id: 'forest',
    code: '3GIPMo56',
    name: '森の星花',
    icon: '✿',
    color: '#72a465',
    hint: '緑の葉っぱが描かれたパネルを探そう。',
    question: 'この並びのつづきは？ 葉・花・葉・花・？',
    answers: ['星', '花', '葉'],
    correct: 2,
  },
  {
    id: 'thunder',
    code: '0yNtg8cd',
    name: '雷の星花',
    icon: '✷',
    color: '#d6aa35',
    hint: '黄色のきらめきが目印だよ。',
    question: 'スマートフォンを使うときは？',
    answers: ['走りながら見る', '安全な場所で止まって見る', '階段で見る'],
    correct: 1,
  },
  {
    id: 'star',
    code: 'SvWZHa1f',
    name: '星の星花',
    icon: '✦',
    color: '#9581c6',
    hint: '星の模様をよく見てみよう。',
    question: 'ほかと形が違うものは？ ★ ★ ● ★',
    answers: ['●', '★', 'どちらも同じ'],
    correct: 0,
  },
  {
    id: 'rainbow',
    code: 'FHFZ8x6u',
    name: '虹の星花',
    icon: '❃',
    color: '#ce82a5',
    hint: 'いろんな色が集まるパネルを探そう。',
    question: 'QRコードを読み取ると開くものは？',
    answers: ['本物の宝箱', 'Webページ', '教室のドア'],
    correct: 1,
  },
  {
    id: 'legend',
    code: '2I21s7pd',
    name: '幻の星花',
    icon: '❈',
    color: '#c9993c',
    hint: '6つの花の外にも、小さな発見があるかも。',
    question: '冒険で困っている人がいたら？',
    answers: ['スタッフと一緒に助ける', '置いていく', '走って逃げる'],
    correct: 0,
  },
];
// QRに入れる値。花の名前から推測されないようにランダムな文字列にしている。
// 変更すると印刷済みのQRは使えなくなる。
export const findByCode = (code) => flowers.find((f) => f.code === code);
// カメラで読んだQRの中身(…/?treasure=<code> のURL)から花を探す。
// 配信元が違うURL(会場のLAN用に印刷したQRなど)でも、コードが正しければ受け付ける。
export function findByQrText(text) {
  try {
    const u = new URL(String(text).trim());
    if (!['http:', 'https:'].includes(u.protocol)) return undefined;
    return findByCode(u.searchParams.get('treasure'));
  } catch {
    return undefined;
  }
}
export const fresh = () => ({ started: false, collected: [], exchanged: false });
export const complete = (s) => flowers.slice(0, 6).every((f) => s.collected.includes(f.id));
export function collect(s, id) {
  if (!flowers.some((f) => f.id === id)) return s;
  return { ...s, collected: [...new Set([...s.collected, id])] };
}
export function restore(raw) {
  try {
    const s = JSON.parse(raw);
    return {
      started: s.started === true,
      collected: [...new Set(s.collected.filter((id) => flowers.some((f) => f.id === id)))],
      exchanged: s.exchanged === true,
    };
  } catch {
    return fresh();
  }
}
