// 麻雀のルール・点数計算・CPU・振り返りの判定。画面には触らない（Nodeでもテストできる）
// 牌id 0〜135、種類 kind = id>>2（0-8萬子 9-17筒子 18-26索子 27-30東南西北 31-33白發中）
(function (root) {
'use strict';
const K = id => id >> 2, RED = new Set([16, 52, 88]);
const suit = k => k / 9 | 0, num = k => k % 9 + 1, honor = k => k >= 27;
const yao = k => honor(k) || k % 9 === 0 || k % 9 === 8;
const HN = ['東', '南', '西', '北', '白', '發', '中'];
const name = k => honor(k) ? HN[k - 27] : num(k) + '萬筒索'[suit(k)];
const WHO = ['あなた', '下家', '対面', '上家'];
const counts = ids => { const c = new Array(34).fill(0); for (const i of ids) c[K(i)]++; return c; };
const doraOf = k => k < 27 ? (k % 9 === 8 ? k - 8 : k + 1) : k < 31 ? (k === 30 ? 27 : k + 1) : (k === 33 ? 31 : k + 1);

/* ---------- 向聴数 ---------- */
// 1色ぶんの「面子m・雀頭h のとき搭子は最大いくつか」を求めて覚えておく
const memo = new Map();
function suitTable(c, o, len, seq) {
  let key = seq ? 1 : 2;
  for (let i = 0; i < len; i++) key = key * 5 + c[o + i];
  let r = memo.get(key);
  if (r) return r;
  r = new Array(10).fill(-1);
  const a = c.slice(o, o + len);
  (function go(i, m, h, t) {
    while (i < len && !a[i]) i++;
    if (i >= len) { const x = m * 2 + h; if (t > r[x]) r[x] = t; return; }
    if (a[i] >= 3) { a[i] -= 3; go(i, m + 1, h, t); a[i] += 3; }
    if (a[i] >= 2) { a[i] -= 2; if (!h) go(i, m, 1, t); go(i, m, h, t + 1); a[i] += 2; }
    if (seq) {
      if (i + 2 < len && a[i + 1] && a[i + 2]) { a[i]--; a[i + 1]--; a[i + 2]--; go(i, m + 1, h, t); a[i]++; a[i + 1]++; a[i + 2]++; }
      if (i + 1 < len && a[i + 1]) { a[i]--; a[i + 1]--; go(i, m, h, t + 1); a[i]++; a[i + 1]++; }
      if (i + 2 < len && a[i + 2]) { a[i]--; a[i + 2]--; go(i, m, h, t + 1); a[i]++; a[i + 2]++; }
    }
    a[i]--; go(i, m, h, t); a[i]++;
  })(0, 0, 0, 0);
  if (memo.size > 60000) memo.clear();
  memo.set(key, r);
  return r;
}
function shanten(c, melds) {
  let acc = [0, -1, -1, -1, -1, -1, -1, -1, -1, -1];
  for (let s = 0; s < 4; s++) {
    const t = suitTable(c, s * 9, s < 3 ? 9 : 7, s < 3), n = new Array(10).fill(-1);
    for (let i = 0; i < 10; i++) if (acc[i] >= 0) for (let j = 0; j < 10; j++) if (t[j] >= 0) {
      const m = (i >> 1) + (j >> 1), h = (i & 1) + (j & 1);
      if (m > 4 || h > 1) continue;
      const x = m * 2 + h, v = acc[i] + t[j];
      if (v > n[x]) n[x] = v;
    }
    acc = n;
  }
  let best = 8;
  for (let i = 0; i < 10; i++) if (acc[i] >= 0) {
    const m = (i >> 1) + melds;
    if (m > 4) continue;
    best = Math.min(best, 8 - 2 * m - Math.min(acc[i], 4 - m) - (i & 1));
  }
  if (!melds) {
    let pair = 0, kinds = 0, ky = 0, kp = 0;
    for (let k = 0; k < 34; k++) if (c[k]) {
      kinds++; if (c[k] > 1) pair++;
      if (yao(k)) { ky++; if (c[k] > 1) kp = 1; }
    }
    best = Math.min(best, 6 - pair + Math.max(0, 7 - kinds), 13 - ky - kp);
  }
  return best;
}
// 13枚形の待ち（自分で4枚使っている牌は除く）
function waits(c, melds, own) {
  if (shanten(c, melds) !== 0) return [];
  const w = [];
  for (let k = 0; k < 34; k++) if ((own || c)[k] < 4) { c[k]++; if (shanten(c, melds) < 0) w.push(k); c[k]--; }
  return w;
}

/* ---------- 点数計算 ---------- */
const YAKU = {
  '立直': [1, 0, '門前（鳴いていない手）でテンパイし、1000点を出して宣言'],
  '両立直': [2, 0, '自分の最初の打牌でリーチ。リーチの1翻に代わって2翻'],
  '一発': [1, 0, 'リーチ後1巡以内（誰も鳴かないうち）にアガリ'],
  '門前清自摸和': [1, 0, '鳴かずに自分でツモってアガリ'],
  '平和': [1, 0, '順子4つ＋役牌でない雀頭＋両面待ち。門前のみ'],
  '断么九': [1, 1, '2〜8の数牌だけで作る（タンヤオ）。鳴いてもよい'],
  '一盃口': [1, 0, '同じ順子が2組。門前のみ'],
  '場風': [1, 1, '場の風の牌を3枚そろえる'],
  '自風': [1, 1, '自分の風の牌を3枚そろえる'],
  '白': [1, 1, '白を3枚そろえる'], '發': [1, 1, '發を3枚そろえる'], '中': [1, 1, '中を3枚そろえる'],
  '海底摸月': [1, 1, '山の最後の牌でツモアガリ'], '河底撈魚': [1, 1, '最後の捨て牌でロン'],
  '嶺上開花': [1, 1, 'カンの補充牌でツモアガリ'], '槍槓': [1, 1, '他家が加カンした牌でロン'],
  '三色同順': [2, 1, '萬・筒・索で同じ数の順子。鳴くと1翻'],
  '一気通貫': [2, 1, '同じ色で123・456・789。鳴くと1翻'],
  '混全帯么九': [2, 1, 'すべての面子と雀頭に1・9・字牌が入る（チャンタ）。鳴くと1翻'],
  '七対子': [2, 0, '違う対子を7組。符は25符で固定'],
  '対々和': [2, 2, '刻子（同じ牌3枚）を4つ'], '三暗刻': [2, 2, '鳴かずに作った刻子が3つ'],
  '三色同刻': [2, 2, '萬・筒・索で同じ数の刻子'], '三槓子': [2, 2, 'カンを3つ'],
  '小三元': [2, 2, '白發中のうち2つが刻子、1つが雀頭'], '混老頭': [2, 2, '1・9・字牌だけで作る'],
  '二盃口': [3, 0, '一盃口が2つ。門前のみ'],
  '純全帯么九': [3, 2, 'すべての面子と雀頭に1か9が入る（ジュンチャン）。鳴くと2翻'],
  '混一色': [3, 2, '1つの色と字牌だけ（ホンイツ）。鳴くと2翻'],
  '清一色': [6, 5, '1つの色だけ（チンイツ）。鳴くと5翻'],
  '国士無双': [13, 0, '1・9・字牌13種を全部＋どれか1枚'], '四暗刻': [13, 0, '鳴かずに刻子4つ'],
  '大三元': [13, 13, '白・發・中をすべて刻子'], '字一色': [13, 13, '字牌だけ'],
  '緑一色': [13, 13, '索子の23468と發だけ'], '清老頭': [13, 13, '1と9だけ'],
  '九蓮宝燈': [13, 0, '同じ色で1112345678999＋1枚'], '四槓子': [13, 13, 'カンを4つ'],
  '小四喜': [13, 13, '風牌3つが刻子、残り1つが雀頭'], '大四喜': [13, 13, '風牌4つすべて刻子'],
  '天和': [13, 0, '親が配牌でアガリ'], '地和': [13, 0, '子が最初のツモでアガリ']
};
function decomps(c, need) {
  const out = [], a = c.slice();
  for (let p = 0; p < 34; p++) if (a[p] >= 2) {
    a[p] -= 2;
    (function go(k, sets) {
      while (k < 34 && !a[k]) k++;
      if (k === 34) { if (sets.length === need) out.push({ pair: p, sets: sets.slice() }); return; }
      if (a[k] >= 3) { a[k] -= 3; sets.push({ t: 'k', k }); go(k, sets); sets.pop(); a[k] += 3; }
      if (k < 27 && k % 9 < 7 && a[k + 1] && a[k + 2]) {
        a[k]--; a[k + 1]--; a[k + 2]--; sets.push({ t: 's', k }); go(k, sets); sets.pop(); a[k]++; a[k + 1]++; a[k + 2]++;
      }
    })(0, []);
    a[p] += 2;
  }
  return out;
}
const up100 = x => Math.ceil(x / 100) * 100;
function basePoints(han, fu, ym) {
  if (ym) return [8000 * ym, ym > 1 ? ym + '倍役満' : '役満'];
  if (han >= 13) return [8000, '数え役満'];
  if (han >= 11) return [6000, '三倍満'];
  if (han >= 8) return [4000, '倍満'];
  if (han >= 6) return [3000, '跳満'];
  const b = fu * 2 ** (han + 2);
  return han >= 5 || b >= 2000 ? [2000, '満貫'] : [b, ''];
}
const pay = (base, dealer) => ({ ron: up100(base * (dealer ? 6 : 4)), ko: up100(base * (dealer ? 2 : 1)), oya: dealer ? 0 : up100(base * 2) });
// o: {hand(アガリ牌込みのid), melds, win, tsumo, seat(27-30), field, riichi(0/1/2), ippatsu, last, rinshan, chankan, first, dora[], ura[]}
function score(o) {
  const c = counts(o.hand), wk = K(o.win), closed = o.melds.every(m => m.t === 'ankan');
  if (shanten(c, o.melds.length) >= 0) return null;
  const all = o.hand.concat(...o.melds.map(m => m.ids)), ac = counts(all), dealer = o.seat === 27;
  const kinds = []; for (let k = 0; k < 34; k++) if (ac[k]) kinds.push(k);
  const common = [];
  if (o.riichi) common.push(o.riichi === 2 ? '両立直' : '立直');
  if (o.riichi && o.ippatsu) common.push('一発');
  if (closed && o.tsumo) common.push('門前清自摸和');
  if (o.last && !o.rinshan) common.push(o.tsumo ? '海底摸月' : '河底撈魚');
  if (o.rinshan && o.tsumo) common.push('嶺上開花');
  if (o.chankan) common.push('槍槓');
  const simple = [], ym0 = [];
  if (kinds.every(k => !yao(k))) simple.push('断么九');
  const suits = new Set(kinds.filter(k => !honor(k)).map(suit)), hon = kinds.some(honor);
  if (suits.size === 1) simple.push(hon ? '混一色' : '清一色');
  if (o.first && o.tsumo && closed && !o.melds.length) ym0.push(dealer ? '天和' : '地和');
  if (!suits.size) ym0.push('字一色');
  const cands = [];
  const fin = (yaku, ym, fuParts, groups, shape) => {
    const list = ym.length ? ym : yaku;
    if (!list.length) return;
    let han = 0; const ys = list.map(n => { const h = YAKU[n][closed ? 0 : 1]; han += h; return { n, h }; });
    let raw = fuParts.reduce((s, x) => s + x[1], 0), fu = shape === 'chiitoi' ? 25 : Math.ceil(raw / 10) * 10;
    const d = { dora: 0, red: 0, ura: 0 };
    if (!ym.length) {
      for (const i of o.dora) d.dora += ac[doraOf(K(i))];
      if (o.riichi) for (const i of o.ura || []) d.ura += ac[doraOf(K(i))];
      d.red = all.filter(i => RED.has(i)).length;
      han += d.dora + d.red + d.ura;
    }
    const [base, limit] = basePoints(han, fu, ym.length), p = pay(base, dealer);
    const total = o.tsumo ? (dealer ? p.ko * 3 : p.ko * 2 + p.oya) : p.ron;
    cands.push({ yaku: ys, ym: ym.length, han, fu, raw, fuParts, groups, shape, d, base, limit, p, total, dealer, tsumo: !!o.tsumo, closed, win: o.win, melds: o.melds, hand: o.hand, field: o.field, seat: o.seat });
  };
  if (!o.melds.length) {
    if (kinds.length === 13 && kinds.every(yao)) fin([], ['国士無双', ...ym0.filter(n => n !== '字一色')], [['役満は符を数えない', 0]], null, 'kokushi');
    if (kinds.length === 7 && kinds.every(k => c[k] === 2)) {
      const y = common.concat('七対子', simple);
      if (kinds.every(yao)) y.push('混老頭');
      fin(y, ym0, [['七対子は25符で固定', 25]], kinds.map(k => ({ t: 'p', k })), 'chiitoi');
    }
  }
  const val = k => k >= 31 || k === o.seat || k === o.field;
  const ms = o.melds.map(m => m.t === 'chi' ? { t: 's', k: Math.min(...m.ids.map(K)), open: 1, m } : { t: 'k', k: K(m.ids[0]), open: m.t !== 'ankan', kan: m.ids.length === 4, m });
  for (const dc of decomps(c, 4 - o.melds.length)) {
    const places = [];
    if (dc.pair === wk) places.push(-1);
    dc.sets.forEach((s, i) => { if (s.t === 'k' ? s.k === wk : wk >= s.k && wk <= s.k + 2) places.push(i); });
    for (const w of places) {
      const gs = dc.sets.map((s, i) => ({ ...s, win: i === w, ming: i === w && s.t === 'k' && !o.tsumo })).concat(ms);
      const seqs = gs.filter(g => g.t === 's'), tri = gs.filter(g => g.t === 'k');
      const wait = w < 0 ? '単騎' : (s => s.t === 'k' ? '双碰' : wk === s.k + 1 ? '嵌張' : (wk === s.k && s.k % 9 === 6) || (wk === s.k + 2 && s.k % 9 === 0) ? '辺張' : '両面')(dc.sets[w]);
      const pinfu = closed && seqs.length === 4 && !val(dc.pair) && wait === '両面';
      const y = common.concat(simple), ym = ym0.slice();
      if (pinfu) y.push('平和');
      if (closed) {
        const m = {}; let pe = 0; for (const s of seqs) m[s.k] = (m[s.k] || 0) + 1;
        for (const k in m) pe += m[k] >> 1;
        if (pe) y.push(pe === 2 ? '二盃口' : '一盃口');
      }
      const T = new Set(tri.map(g => g.k)), S = new Set(seqs.map(g => g.k));
      if (T.has(o.field)) y.push('場風');
      if (T.has(o.seat)) y.push('自風');
      for (const k of [31, 32, 33]) if (T.has(k)) y.push(HN[k - 27]);
      for (let i = 0; i < 9; i++) {
        if (S.has(i) && S.has(i + 9) && S.has(i + 18)) y.push('三色同順');
        if (T.has(i) && T.has(i + 9) && T.has(i + 18)) y.push('三色同刻');
      }
      for (let i = 0; i < 27; i += 9) if (S.has(i) && S.has(i + 3) && S.has(i + 6)) y.push('一気通貫');
      const edge = yao(dc.pair) && gs.every(g => g.t === 'k' ? yao(g.k) : g.k % 9 === 0 || g.k % 9 === 6);
      if (edge && seqs.length) y.push(hon ? '混全帯么九' : '純全帯么九');
      if (edge && !seqs.length) { if (hon) y.push('混老頭'); else ym.push('清老頭'); }
      if (tri.length === 4) y.push('対々和');
      const an = tri.filter(g => !g.open && !g.ming).length, kan = tri.filter(g => g.kan).length;
      if (an === 3) y.push('三暗刻'); if (an === 4) ym.push('四暗刻');
      if (kan === 3) y.push('三槓子'); if (kan === 4) ym.push('四槓子');
      const dr = [31, 32, 33].filter(k => T.has(k)).length, wi = [27, 28, 29, 30].filter(k => T.has(k)).length;
      if (dr === 3) ym.push('大三元'); else if (dr === 2 && dc.pair >= 31) y.push('小三元');
      if (wi === 4) ym.push('大四喜'); else if (wi === 3 && dc.pair >= 27 && dc.pair <= 30) ym.push('小四喜');
      if (kinds.every(k => [19, 20, 21, 23, 25, 32].includes(k))) ym.push('緑一色');
      if (closed && !o.melds.length && suits.size === 1 && !hon) {
        const b = suit(kinds[0]) * 9;
        if (c[b] >= 3 && c[b + 8] >= 3 && [1, 2, 3, 4, 5, 6, 7].every(i => c[b + i])) ym.push('九蓮宝燈');
      }
      // 符
      const f = [['基本の符（副底）', 20]];
      if (closed && !o.tsumo) f.push(['門前でロン', 10]);
      for (const g of tri) {
        const e = yao(g.k), open = g.open || g.ming, v = (g.kan ? 8 : 2) * (open ? 1 : 2) * (e ? 2 : 1);
        f.push([`${name(g.k)}の${open ? '明' : '暗'}${g.kan ? '槓' : '刻'}（${e ? '1・9・字牌' : '2〜8'}）${g.ming ? '※ロンで完成したので明刻扱い' : ''}`, v]);
      }
      let pf = 0; if (dc.pair >= 31) pf = 2; if (dc.pair === o.field) pf += 2; if (dc.pair === o.seat) pf += 2;
      if (pf) f.push([`雀頭が役牌の${name(dc.pair)}`, pf]);
      if (wait === '嵌張' || wait === '辺張' || wait === '単騎') f.push([{ 嵌張: '真ん中待ち（カンチャン）', 辺張: '端の待ち（ペンチャン）', 単騎: '雀頭待ち（単騎）' }[wait], 2]);
      if (o.tsumo && !pinfu) f.push(['ツモアガリ', 2]);
      if (!closed && !o.tsumo && f.length === 1) f.push(['鳴いたロンの20符は30符に切り上げる決まり', 10]);
      fin(y, ym, f, [{ t: 'p', k: dc.pair, win: w < 0 }].concat(gs), pinfu && o.tsumo ? 'pinfuTsumo' : 'normal');
      if (cands.length) cands[cands.length - 1].wait = cands[cands.length - 1].wait || wait;
    }
  }
  if (!cands.length) return { none: true };
  return cands.sort((a, b) => b.total - a.total || b.han - a.han || b.fu - a.fu)[0];
}

/* ---------- 局の進行 ---------- */
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const four = f => [0, 1, 2, 3].map(f);
const E = { rnd: Math.random, autoAll: false };
function newGame(cfg) {
  const G = { cfg: Object.assign({ noCall: false }, cfg), start: E.rnd() * 4 | 0, round: 0, honba: 0, sticks: 0, scores: four(() => 25000), over: null, handNo: 0 };
  deal(G); return G;
}
const dealerOf = G => (G.start + G.round) % 4;
const windOf = (G, p) => 27 + (p - dealerOf(G) + 4) % 4;
function deal(G) {
  const t = shuffle(Array.from({ length: 136 }, (_, i) => i), E.rnd), d = dealerOf(G);
  G.handNo++;
  const H = G.H = {
    rin: t.splice(0, 4), ind: t.splice(0, 5), ura: t.splice(0, 5), nd: 1, pend: 0, kans: 0,
    hands: four(() => t.splice(0, 13).sort((a, b) => a - b)), melds: four(() => []), river: four(() => []),
    turn: d, phase: 'draw', drawn: null, riichi: four(() => 0), ipp: four(() => false), first: four(() => true),
    tf: four(() => false), pf: four(() => false), safe: four(() => []), forbid: [], rinshan: false, last: null, say: null, log: [], turnNo: 0, result: null
  };
  H.live = t;
}
const dora = H => H.ind.slice(0, H.nd);
const threats = (H, p) => four(i => i).filter(i => i !== p && H.riichi[i]);
function seen(H, p) {
  const c = counts(H.hands[p]);
  for (const ms of H.melds) for (const m of ms) for (const i of m.ids) c[K(i)]++;
  for (const r of H.river) for (const x of r) if (!x.called) c[K(x.id)]++;
  for (const i of dora(H)) c[K(i)]++;
  return c;
}
const isClosed = (H, p) => H.melds[p].every(m => m.t === 'ankan');
const own = (H, p) => { const c = counts(H.hands[p]); for (const m of H.melds[p]) for (const i of m.ids) c[K(i)]++; return c; };
const waitsOf = (H, p) => waits(counts(H.hands[p]), H.melds[p].length, own(H, p));
function winScore(G, p, id, tsumo, extra) {
  const H = G.H;
  return score(Object.assign({
    hand: tsumo ? H.hands[p] : H.hands[p].concat(id), melds: H.melds[p], win: id, tsumo, seat: windOf(G, p), field: 27,
    riichi: H.riichi[p], ippatsu: H.ipp[p], last: H.live.length === 0, rinshan: tsumo && H.rinshan, first: H.first[p] && tsumo,
    dora: dora(H), ura: H.ura.slice(0, H.nd)
  }, extra));
}
const ok = s => s && !s.none;
function furiten(H, p, w) {
  w = w || waitsOf(H, p);
  return H.tf[p] || H.pf[p] || H.river[p].some(x => w.includes(K(x.id)));
}
function canRon(G, p, id, chankan) {
  const H = G.H, w = waitsOf(H, p);
  if (!w.includes(K(id)) || furiten(H, p, w)) return false;
  return ok(winScore(G, p, id, false, { chankan }));
}
const yakuhai = (G, p, k) => k >= 31 || k === 27 || k === windOf(G, p);
// 鳴いた手で、何の役を目指せそうか
function yakuPath(G, p, hand, melds) {
  const c = counts(hand), open = melds.filter(m => m.t !== 'ankan'), out = [];
  const a = counts(hand.concat(...melds.map(m => m.ids)));
  for (let k = 27; k < 34; k++) if (yakuhai(G, p, k) && a[k] >= 2) out.push(a[k] >= 3 ? '役牌確定' : '役牌');
  const y = hand.filter(i => yao(K(i))).length;
  if (melds.every(m => m.ids.every(i => !yao(K(i)))) && y <= 3) out.push('タンヤオ');
  if (open.every(m => m.t !== 'chi') && c.filter(x => x > 1).length + melds.length >= 5) out.push('対々和');
  for (let s = 0; s < 3; s++) {
    let n = 0; for (let k = 0; k < 34; k++) if (honor(k) || suit(k) === s) n += Math.min(a[k], 3);
    if (n >= 10 && melds.every(m => m.ids.every(i => honor(K(i)) || suit(K(i)) === s))) out.push('混一色');
  }
  return out;
}
function tanyaoOnly(G, p, hand, melds) {
  if (melds.every(m => m.t === 'ankan')) return false;
  const y = yakuPath(G, p, hand, melds);
  return y.length === 1 && y[0] === 'タンヤオ';
}

/* ---------- 打牌の分析 ---------- */
function keep(G, p, k) {
  const ds = dora(G.H).map(i => doraOf(K(i)));
  let v = honor(k) ? (yakuhai(G, p, k) ? 1 : 0) : [2, 3, 4, 4.4, 4.6, 4.4, 4, 3, 2][k % 9];
  if (ds.includes(k)) v += 5; else if (k < 27 && ds.some(d => suit(d) === suit(k) && Math.abs(d - k) <= 1)) v += 1;
  return v;
}
// 14枚から何を切ると向聴数・受け入れ枚数がどうなるか。良い順
function analyze(G, p, hand, melds, forbid) {
  const H = G.H, c = counts(hand), n = melds.length, ty = tanyaoOnly(G, p, hand, melds), vis = seen(H, p);
  if (ty) for (let k = 0; k < 34; k++) if (yao(k)) c[k] = 0;
  const closed = melds.every(m => m.t === 'ankan'), out = [], real = counts(hand);
  for (let k = 0; k < 34; k++) {
    if (!real[k] || (forbid || []).includes(k)) continue;
    const had = c[k] > 0; if (had) c[k]--;
    const sh = shanten(c, n); let uk = [], cnt = 0;
    for (let t = 0; t < 34; t++) {
      const left = Math.max(0, 4 - vis[t]);
      if (!left || (ty && yao(t))) continue;
      c[t]++; if (shanten(c, n) < sh) { uk.push([t, left]); cnt += left; } c[t]--;
    }
    if (had) c[k]++;
    out.push({ k, sh, uk, n: cnt, eff: cnt, ty });
  }
  const min = Math.min(...out.map(x => x.sh));
  for (const x of out) if (x.sh === min && min === 0) {
    const i = hand.map(K).lastIndexOf(x.k), rest = hand.slice(); rest.splice(i, 1);
    const riv = H.river[p].map(r => K(r.id)).concat(x.k);
    x.furi = x.uk.some(u => riv.includes(u[0]));
    let sum = 0, m = 0, dama = false;
    for (const [t, left] of x.uk) {
      const s = score({ hand: rest.concat(t * 4 + 1), melds, win: t * 4 + 1, tsumo: false, seat: windOf(G, p), field: 27, riichi: closed ? 1 : 0, dora: dora(H), ura: [] });
      if (ok(s)) { sum += s.total * left; m += left; if (!closed || s.yaku.length > 1) dama = true; }
    }
    x.eff = x.furi ? m * .4 : m; x.val = m ? Math.round(sum / m / 100) * 100 : 0; x.yakuless = x.uk.length > 0 && !m; x.dama = dama;
  }
  return out.sort((a, b) => a.sh - b.sh || b.eff - a.eff || keep(G, p, a.k) - keep(G, p, b.k));
}
// リーチ者に対する危険度 0（現物）〜10
function dangerOne(H, r, k, vis) {
  const safe = H.safe[r];
  if (safe.includes(k)) return [0, '現物（絶対に当たらない）'];
  if (honor(k)) return vis[k] >= 4 ? [0, '4枚見えの字牌（ほぼ当たらない）'] : vis[k] === 3 ? [1, '3枚見えの字牌'] : vis[k] === 2 ? [3, '2枚見えの字牌'] : [5, 'まだ見えていない字牌'];
  const x = k % 9, has = d => x + d >= 0 && x + d <= 8 && safe.includes(k + d), n = x + 1;
  if (x >= 3 && x <= 5) return has(-3) && has(3) ? [3, '両側のスジ'] : has(-3) || has(3) ? [8, '片側だけのスジ'] : [10, 'スジでない真ん中の牌'];
  const s = has(x < 3 ? 3 : -3);
  if (n === 1 || n === 9) return s ? [2, 'スジの1・9'] : [6, 'スジでない1・9'];
  if (n === 2 || n === 8) return s ? [3, 'スジの2・8'] : [8, 'スジでない2・8'];
  return s ? [4, 'スジの3・7'] : [9, 'スジでない3・7'];
}
function danger(H, p, k, vis) {
  vis = vis || seen(H, p);
  let best = [0, '安全'];
  threats(H, p).forEach((r, i) => { const d = dangerOne(H, r, k, vis); if (!i || d[0] > best[0]) best = d; });
  return best;
}
// おすすめの打牌。危険な相手がいて手が遠ければ守りを優先
function advise(G, p) {
  const H = G.H, list = analyze(G, p, H.hands[p], H.melds[p], H.forbid), th = threats(H, p), vis = seen(H, p);
  for (const x of list) [x.dg, x.why] = th.length ? danger(H, p, x.k, vis) : [0, ''];
  const ori = th.length > 0 && list[0].sh >= 2;
  if (ori) list.sort((a, b) => a.dg - b.dg || a.sh - b.sh || b.eff - a.eff);
  return { list, best: list[0], ori, th };
}
const shName = s => s < 0 ? 'アガリ形' : s === 0 ? 'テンパイ' : s + '向聴';
const ukText = x => x.uk.map(u => name(u[0]) + '×' + u[1]).join(' ');

/* ---------- 選択肢 ---------- */
function kanOptions(G, p) {
  const H = G.H, c = counts(H.hands[p]), out = [];
  if (!H.live.length || H.kans >= 4 || H.forbid.length) return out;
  for (let k = 0; k < 34; k++) {
    if (c[k] === 4) {
      if (H.riichi[p]) {
        if (H.drawn === null || K(H.drawn) !== k) continue;
        const b = c.slice(); b[k] = 3; const w1 = waits(b, H.melds[p].length).join();
        const a = c.slice(); a[k] = 0; if (waits(a, H.melds[p].length + 1).join() !== w1) continue;
      }
      out.push({ type: 'ankan', k });
    }
    if (c[k] && !H.riichi[p] && H.melds[p].some(m => m.t === 'pon' && K(m.ids[0]) === k)) out.push({ type: 'kakan', k });
  }
  return out;
}
function turnOptions(G, p) {
  const H = G.H, o = { tsumo: false, riichi: [], kans: [] };
  if (H.drawn !== null) { o.tsumo = ok(winScore(G, p, H.drawn, true)); o.kans = kanOptions(G, p); }
  if (!H.riichi[p] && isClosed(H, p) && G.scores[p] >= 1000 && H.live.length >= 4 && H.drawn !== null) {
    const c = counts(H.hands[p]), a = own(H, p);
    for (let k = 0; k < 34; k++) if (c[k]) { c[k]--; a[k]--; if (waits(c, H.melds[p].length, a).length) o.riichi.push(k); c[k]++; a[k]++; }
  }
  return o;
}
function forbidAfter(x, pair) {
  const k = K(x), f = [k];
  if (pair) {
    const [a, b] = pair.map(K).sort((m, n) => m - n);
    if (a === k + 1 && b === k + 2 && k % 9 < 6) f.push(k + 3);
    if (b === k - 1 && a === k - 2 && k % 9 > 2) f.push(k - 3);
  }
  return f;
}
const take = (hand, k, n) => hand.filter(i => K(i) === k).sort((a, b) => RED.has(b) - RED.has(a)).slice(0, n);
function callOptions(G, p) {
  const H = G.H, id = H.last.id, k = K(id), from = H.last.p, hand = H.hands[p], o = { pon: null, chi: [], kan: null };
  if (H.riichi[p] || !H.live.length || from === p) return o;
  const legal = (used, f) => hand.some(i => !used.includes(i) && !f.includes(K(i))), s = take(hand, k, 3);
  if (s.length >= 2 && legal(s.slice(0, 2), [k])) o.pon = s.slice(0, 2);
  if (s.length === 3 && H.kans < 4) o.kan = s;
  if (k < 27 && (from + 1) % 4 === p) for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]]) {
    const x = k % 9; if (x + a < 0 || x + b > 8) continue;
    const u = take(hand, k + a, 1).concat(take(hand, k + b, 1));
    if (u.length === 2 && legal(u, forbidAfter(id, u))) o.chi.push(u);
  }
  return o;
}
const without = (h, ids) => h.filter(i => !ids.includes(i));
function afterCall(G, p, used, type) {
  const H = G.H, hand = without(H.hands[p], used), melds = H.melds[p].concat({ t: type, ids: used.concat(H.last.id) });
  return { hand, melds, a: analyze(G, p, hand, melds, forbidAfter(H.last.id, type === 'chi' ? used : null)) };
}
function cpuCall(G, p) {
  const H = G.H, o = callOptions(G, p), k = K(H.last.id);
  if (!o.pon && !o.chi.length) return null;
  const sb = shanten(counts(H.hands[p]), H.melds[p].length);
  if (threats(H, p).length && sb >= 2) return null;
  const opts = (o.pon ? [['pon', o.pon]] : []).concat(o.chi.map(u => ['chi', u]));
  let best = null;
  for (const [type, used] of opts) {
    const r = afterCall(G, p, used, type), y = yakuPath(G, p, r.hand, r.melds), yh = type === 'pon' && yakuhai(G, p, k);
    if (r.a[0].sh >= sb && !(yh && r.a[0].sh === sb && sb >= 3)) continue;
    const sure = yh || y.includes('役牌確定') || y.includes('混一色');
    const tan = y.includes('タンヤオ') && r.hand.filter(i => yao(K(i))).length <= 1 && sb <= 3;
    if (!sure && !tan) continue;
    if (!best || r.a[0].sh < best.sh || r.a[0].sh === best.sh && r.a[0].n > best.n) best = { type, used, sh: r.a[0].sh, n: r.a[0].n };
  }
  return best;
}

/* ---------- 振り返り用の記録 ---------- */
function reviewDiscard(G, id, riichi) {
  const H = G.H, p = 0, A = advise(G, p), k = K(id), me = A.list.find(x => x.k === k), b = A.best, o = turnOptions(G, p);
  if (!me) return;
  const eff = A.list.slice().sort((x, y) => x.sh - y.sh || y.eff - x.eff || keep(G, p, x.k) - keep(G, p, y.k))[0];
  let g, t = [], best = b.k;
  const d = x => `${name(x.k)}を切ると${shName(x.sh)}・受け入れ${x.n}枚`;
  if (o.tsumo) { g = 3; best = null; t.push('この牌でツモアガリできました。点差で特別な狙いがないかぎり、アガれるときはアガるのが基本です。'); }
  else if (A.ori) {
    const who = A.th.map(i => WHO[i]).join('と');
    t.push(`${who}がリーチしていて、自分は最速でも${shName(eff.sh)}。間に合いにくいので守る場面です。`);
    g = me.dg <= b.dg + 1 ? 0 : me.dg <= 4 ? 1 : me.dg <= 6 ? 2 : 3;
    if (g === 0) { best = k; t.push(me.dg <= 4 ? `${name(k)}は${me.why}で、よい守りでした。` : `安全な牌がない苦しい場面。${name(k)}は${me.why}ですが、手牌の中では危険が少ないほうです。`); }
    else t.push(`切った${name(k)}は${me.why}。${name(b.k)}（${b.why}）のほうが安全でした。`);
  } else {
    const same = me.sh === b.sh, r = b.eff ? me.eff / b.eff : 1;
    if (!same) { g = me.sh - b.sh > 0 && b.sh <= 1 ? 3 : 2; t.push(`${d(b)}でしたが、${d(me)}で一歩後退です。`); }
    else if (me.k === b.k || r >= .9) {
      g = 0; best = k;
      t.push(`${d(me)}。${me.k === b.k ? 'いちばん広い切り方です。' : 'いちばん広い切り方とほぼ同じです。'}`);
      if (me.k !== b.k && keep(G, p, k) >= 5 && keep(G, p, b.k) < 5) { g = 1; best = b.k; t = [`受け入れはほぼ同じですが、${name(k)}はドラ。アガったときの点が下がるので、先に${name(b.k)}を切れました。`]; }
    } else { g = r >= .65 ? 1 : 2; t.push(`${d(b)}。${name(k)}だと受け入れ${me.n}枚に減ります。`); }
    if (b.sh === 0 && same) {
      if (me.furi) { t.push('ただし待ちの中に自分が捨てた牌があり、フリテン（ロンできない）です。'); if (!b.furi) g = Math.max(g, 2); }
      if (!me.uk.length) t.push('形はテンパイですが、待ち牌はもう見えている範囲で残っていません。');
      if (me.yakuless) { t.push('この形は役がなく、テンパイしてもアガれません。'); g = Math.max(g, 2); }
      else if (!riichi && o.riichi.includes(k)) {
        if (!me.dama) { t.push('リーチできました。リーチしないと役がなく、ロンできない形です。'); g = Math.max(g, 2); }
        else t.push(`リーチもできました。リーチしてロンなら平均約${me.val}点です。`);
      } else if (riichi) t.push(`リーチしてロンなら平均約${me.val}点の手です。`);
    }
    if (A.th.length) {
      if (me.dg <= 1) { t.push(`${name(k)}は${me.why}で、守りとしても安全です。`); if (g > 1) g = 1; }
      else if (me.dg >= 8) { t.push(`リーチに対して${name(k)}は${me.why}で危険な牌。${me.sh === 0 ? 'テンパイなので勝負してよい場面です。' : '攻めるなら覚悟がいる一打です。'}`); if (me.sh > 0) g = Math.max(g, 1); }
    }
  }
  if (RED.has(id) && H.hands[p].some(i => i !== id && K(i) === k)) { t.push('同じ5なら、赤ではないほうを切れば1翻ぶん得でした。'); g = Math.max(g, 1); best = k; }
  const show = best === null ? null : A.list.find(x => x.k === best);
  H.log.push({ t: 'd', n: H.river[0].length + 1, hand: H.hands[0].slice(), drawn: H.drawn, melds: H.melds[0].map(m => m.ids), id, riichi: !!riichi, best, g, text: t.join(''), uk: show ? show.uk : [], dg: A.th.length ? me.dg : null, why: me.why, ty: me.ty });
}
function reviewCall(G, choice, o) {
  const H = G.H, k = K(H.last.id), hand = H.hands[0].slice(), base = { t: 'c', n: H.river[0].length + 1, hand, melds: H.melds[0].map(m => m.ids), got: H.last.id, best: null, uk: [] };
  if (o.ron) { if (choice.type !== 'ron') H.log.push({ ...base, what: '見送り', g: 3, text: `${WHO[H.last.p]}の${name(k)}でロンできました。見送ると、次に自分が捨てるまでフリテンになります。` }); return; }
  const sb = shanten(counts(hand), H.melds[0].length);
  if (choice.type === 'pass') {
    const c = [].concat(o.pon ? [['pon', o.pon]] : [], o.chi.map(u => ['chi', u]));
    for (const [type, used] of c) {
      const r = afterCall(G, 0, used, type), y = yakuPath(G, 0, r.hand, r.melds), yh = type === 'pon' && yakuhai(G, 0, k);
      if (r.a[0].sh < sb && !threats(H, 0).length && (yh || !isClosed(H, 0) && y.length)) {
        H.log.push({ ...base, what: '見送り', g: yh ? 2 : 1, text: `${type === 'pon' ? 'ポン' : 'チー'}すれば${shName(sb)}から${shName(r.a[0].sh)}に進みました。${yh ? `${name(k)}は役牌なので、鳴くだけで役が1つ確定します。` : `狙える役：${[...new Set(y)].join('・')}。`}` });
        return;
      }
    }
    return;
  }
  const label = { pon: 'ポン', chi: 'チー', kan: 'カン' }[choice.type];
  if (choice.type === 'kan') { H.log.push({ ...base, what: label, g: 2, text: '他家の牌でのカンは、ドラが増えて全員の得点が上がるうえ、手の形も狭くなります。ふだんは見送りが無難です。' }); return; }
  const r = afterCall(G, 0, choice.used, choice.type), y = [...new Set(yakuPath(G, 0, r.hand, r.melds))], a = r.a[0].sh;
  let g = 0, t;
  if (!y.length) { g = 3; t = '鳴くとリーチも平和も使えません。この手には鳴いて狙える役が見当たらず、テンパイしてもアガれないおそれがあります。'; }
  else if (a >= sb) { g = 2; t = `鳴いても${shName(sb)}のまま進んでいません。手の内が狭くなるぶん損です。`; }
  else { t = `${shName(sb)}から${shName(a)}に前進。狙える役：${y.join('・')}。`; if (isClosed(H, 0) && sb <= 1 && !y.includes('役牌確定')) { g = 1; t += 'ただ、鳴かずに待てばリーチも狙える形でした。'; } }
  H.log.push({ ...base, what: label, g, text: t });
}

/* ---------- 行動の適用 ---------- */
const say = (H, p, txt) => { H.say = { p, txt }; };
function draw(G, rin) {
  const H = G.H, p = H.turn;
  if (!rin && !H.live.length) return drawnGame(G);
  let id; if (rin) { id = H.rin.pop(); H.rin.unshift(H.live.shift()); } else id = H.live.pop();
  H.hands[p].push(id); H.drawn = id; H.rinshan = !!rin; H.forbid = []; H.phase = 'act';
  if (!H.riichi[p]) H.tf[p] = false;
}
function discard(G, p, id, riichi) {
  const H = G.H, tg = id === H.drawn;
  if (p === 0 && !H.riichi[0] && !E.autoAll) reviewDiscard(G, id, riichi);
  H.hands[p] = without(H.hands[p], [id]).sort((a, b) => a - b);
  H.river[p].push({ id, tg, r: !!riichi }); H.safe[p].push(K(id));
  for (const r of [0, 1, 2, 3]) if (r !== p && H.riichi[r]) H.safe[r].push(K(id));
  H.ipp[p] = false; H.pr = null;
  if (riichi) { H.riichi[p] = H.first[p] ? 2 : 1; H.pr = p; say(H, p, 'リーチ'); }
  H.first[p] = false; H.drawn = null; H.rinshan = false; H.forbid = []; H.last = { id, p }; H.phase = 'claim'; H.ck = false;
}
function breakFirst(H) { H.ipp = four(() => false); H.first = four(() => false); }
function ownKan(G, p, type, k) {
  const H = G.H, ids = H.hands[p].filter(i => K(i) === k);
  H.hands[p] = without(H.hands[p], ids).sort((a, b) => a - b);
  say(H, p, 'カン');
  if (type === 'ankan') { H.melds[p].push({ t: 'ankan', ids }); H.kans++; breakFirst(H); H.nd++; draw(G, true); }
  else {
    const m = H.melds[p].find(x => x.t === 'pon' && K(x.ids[0]) === k); m.t = 'kakan'; m.ids.push(ids[0]);
    H.kans++; H.last = { id: ids[0], p }; H.ck = true; H.phase = 'claim'; H.pr = null; H.drawn = null;
  }
}
function passFuriten(G) {
  const H = G.H, k = K(H.last.id);
  for (let p = 0; p < 4; p++) if (p !== H.last.p && waitsOf(H, p).includes(k)) { H.tf[p] = true; if (H.riichi[p]) H.pf[p] = true; }
}
function noRon(G) {
  const H = G.H; passFuriten(G);
  if (H.pr != null) { G.scores[H.pr] -= 1000; G.sticks++; H.ipp[H.pr] = true; H.pr = null; }
  H.nd = Math.min(5, H.nd + H.pend); H.pend = 0;
}
function meld(G, p, type, used) {
  const H = G.H, L = H.last, r = H.river[L.p];
  r[r.length - 1].called = true;
  H.hands[p] = without(H.hands[p], used);
  H.melds[p].push({ t: type, ids: used.concat(L.id), got: L.id, from: L.p });
  breakFirst(H); H.turn = p; say(H, p, { pon: 'ポン', chi: 'チー', kan: 'カン' }[type]);
  if (type === 'kan') { H.kans++; H.pend++; H.drawn = null; draw(G, true); }
  else { H.forbid = forbidAfter(L.id, type === 'chi' ? used : null); H.drawn = null; H.phase = 'act'; if (!H.riichi[p]) H.tf[p] = false; }
}
function win(G, p, tsumo) {
  const H = G.H, id = tsumo ? H.drawn : H.last.id, s = winScore(G, p, id, tsumo, { chankan: !tsumo && H.ck }), d = dealerOf(G), delta = [0, 0, 0, 0];
  if (tsumo) for (let i = 0; i < 4; i++) { if (i !== p) { const v = (i === d ? s.p.oya : s.p.ko) + 100 * G.honba; delta[i] -= v; delta[p] += v; } }
  else { const v = s.p.ron + 300 * G.honba; delta[H.last.p] -= v; delta[p] += v; }
  delta[p] += 1000 * G.sticks;
  say(H, p, tsumo ? 'ツモ' : 'ロン');
  H.result = { type: 'win', p, from: tsumo ? null : H.last.p, tsumo, s, delta, honba: G.honba, sticks: G.sticks, before: G.scores.slice(), renchan: p === d };
  G.sticks = 0; G.scores = G.scores.map((x, i) => x + delta[i]); H.phase = 'end';
}
function drawnGame(G) {
  const H = G.H, w = four(p => waitsOf(H, p)), t = four(p => w[p].length > 0), n = t.filter(Boolean).length;
  const delta = t.map(x => n % 4 === 0 ? 0 : x ? 3000 / n : -3000 / (4 - n));
  H.result = { type: 'draw', tenpai: t, waits: w, delta, honba: G.honba, before: G.scores.slice(), renchan: t[dealerOf(G)] };
  G.scores = G.scores.map((x, i) => x + delta[i]); H.phase = 'end';
}
const top = G => four(i => i).sort((a, b) => G.scores[b] - G.scores[a] || (a - G.start + 4) % 4 - (b - G.start + 4) % 4);
function isLast(G) {
  const r = G.H.result;
  return G.scores.some(s => s < 0) || (G.round === 3 && (!r.renchan || (top(G)[0] === dealerOf(G))));
}
function nextHand(G) {
  const r = G.H.result, end = isLast(G);
  if (end) { G.scores[top(G)[0]] += 1000 * G.sticks; G.sticks = 0; G.over = top(G); return; }
  G.honba = r.renchan || r.type === 'draw' ? G.honba + 1 : 0;
  if (!r.renchan) G.round++;
  deal(G);
}
function cpuAct(G, p) {
  const H = G.H, o = turnOptions(G, p);
  if (o.tsumo) return win(G, p, true);
  if (H.riichi[p]) return o.kans.length ? ownKan(G, p, 'ankan', o.kans[0].k) : discard(G, p, H.drawn);
  const A = advise(G, p);
  for (const kn of o.kans) if (!A.th.length) {
    const c = counts(H.hands[p]), b = shanten(c, H.melds[p].length); c[kn.k] = kn.type === 'ankan' ? 0 : c[kn.k] - 1;
    if (shanten(c, H.melds[p].length + (kn.type === 'ankan' ? 1 : 0)) <= Math.max(b, 0)) return ownKan(G, p, kn.type, kn.k);
  }
  let x = A.best;
  if (A.th.length && !A.ori && x.sh === 1 && x.dg >= 8) x = A.list.slice().sort((a, b) => a.dg - b.dg || a.sh - b.sh)[0];
  const ids = H.hands[p].filter(i => K(i) === x.k).sort((a, b) => RED.has(a) - RED.has(b) || (b === H.drawn) - (a === H.drawn));
  discard(G, p, ids[0], x.sh === 0 && x.n > 0 && !x.furi && o.riichi.includes(x.k));
}
// 自分が選べることがあれば返す（なければ null）
function pending(G) {
  const H = G.H;
  if (E.autoAll || H.phase === 'end') return null;
  if (H.phase === 'act' && H.turn === 0) {
    const o = turnOptions(G, 0);
    return H.riichi[0] && !o.tsumo && !o.kans.length ? null : { kind: 'turn', ...o };
  }
  if (H.phase === 'claim' && H.last.p !== 0) {
    const order = [1, 2, 3].map(i => (H.last.p + i) % 4), first = order.find(p => canRon(G, p, H.last.id, H.ck));
    if (first === 0) return { kind: 'claim', ron: true, pon: null, chi: [], kan: null };
    if (first !== undefined || H.ck || G.cfg.noCall) return null;
    const o = callOptions(G, 0);
    if (!o.pon && !o.chi.length && !o.kan) return null;
    if (!o.pon && !o.kan && [1, 2, 3].some(p => { const c = p !== H.last.p && cpuCall(G, p); return c && c.type === 'pon'; })) return null;
    return { kind: 'claim', ron: false, ...o };
  }
  return null;
}
function resolve(G, user) {
  const H = G.H, order = [1, 2, 3].map(i => (H.last.p + i) % 4), cpu = p => p !== 0 || E.autoAll;
  if (user && user.type === 'ron') return win(G, 0, false);
  for (const p of order) if (cpu(p) && canRon(G, p, H.last.id, H.ck)) return win(G, p, false);
  if (H.ck) { passFuriten(G); breakFirst(H); H.ck = false; H.turn = H.last.p; H.pend++; return draw(G, true); }
  noRon(G);
  if (user && user.type !== 'pass') return meld(G, 0, user.type, user.used);
  const calls = order.filter(cpu).map(p => [p, cpuCall(G, p)]).filter(x => x[1]);
  const c = calls.find(x => x[1].type === 'pon') || calls[0];
  if (c) return meld(G, c[0], c[1].type, c[1].used);
  H.turn = (H.last.p + 1) % 4; H.phase = 'draw';
}
// 1手進める。自分の入力待ちなら false
function step(G) {
  const H = G.H; H.say = null;
  if (H.phase === 'end' || pending(G)) return false;
  if (H.phase === 'draw') draw(G);
  else if (H.phase === 'act') cpuAct(G, H.turn);
  else resolve(G);
  return true;
}
// 自分の操作 {type:'discard',id,riichi} | tsumo | ankan/kakan,k | ron | pon/chi/kan,used | pass
function act(G, a) {
  const H = G.H, o = pending(G); H.say = null;
  if (!o) return false;
  if (o.kind === 'turn') {
    if (a.type === 'tsumo' && o.tsumo) win(G, 0, true);
    else if (a.type === 'ankan' || a.type === 'kakan') ownKan(G, 0, a.type, a.k);
    else if (a.type === 'discard') {
      if (!H.hands[0].includes(a.id) || H.forbid.includes(K(a.id)) || (H.riichi[0] && a.id !== H.drawn) || (a.riichi && !o.riichi.includes(K(a.id)))) return false;
      if (o.tsumo && H.riichi[0]) H.pf[0] = true;
      discard(G, 0, a.id, a.riichi);
    } else return false;
  } else { reviewCall(G, a, o); resolve(G, a); }
  return true;
}
// "123m456p11z" → id配列（0は赤5）
function parse(s) {
  const used = {}, out = [];
  for (const m of s.matchAll(/(\d+)([mpsz])/g)) for (const ch of m[1]) {
    const b = { m: 0, p: 9, s: 18, z: 27 }[m[2]], k = b + (ch === '0' ? 4 : +ch - 1);
    if (ch === '0') { out.push(k * 4); continue; }
    used[k] = used[k] === undefined ? (k < 27 && k % 9 === 4 ? 1 : 0) : used[k] + 1; out.push(k * 4 + used[k]);
  }
  return out;
}
Object.assign(E, { K, RED, name, WHO, HN, YAKU, counts, doraOf, shanten, waits, waitsOf, score, basePoints, pay, newGame, deal, nextHand, isLast, step, act, pending, advise, analyze, danger, seen, threats, windOf, dealerOf, dora, furiten, shName, ukText, parse, honor, suit, num, ok, top, isClosed, turnOptions });
root.MJ = E;
if (typeof module !== 'undefined') module.exports = E;
})(typeof self !== 'undefined' ? self : globalThis);
