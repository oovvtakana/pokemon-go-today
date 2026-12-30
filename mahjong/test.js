// node mahjong/test.js … 点数計算の照合と、CPU同士＋ランダム操作の自動対局
const M = require('./engine.js'), assert = require('assert');
const mk = (h, win, o = {}) => { const hand = M.parse(h), k = M.K(M.parse(win)[0]), w = hand.filter(i => M.K(i) === k).pop();
  const melds = (o.m || []).map(([t, s]) => ({ t, ids: M.parse(s) }));
  return M.score({ hand, win: w, tsumo: false, seat: 28, field: 27, riichi: 0, dora: [], ura: [], ...o, melds }); };
const T = (label, s, han, fu, total, names) => { assert(s && !s.none, label); assert.deepStrictEqual([s.han, s.fu, s.total], [han, fu, total], label + JSON.stringify([s.han, s.fu, s.total, s.yaku])); for (const n of names || []) assert(s.yaku.some(y => y.n === n), label + n); };
T('平和ツモ', mk('234m567m345p678p22s', '2m', { tsumo: true }), 3 , 20, 2700, ['平和', '断么九']);
T('平和ロン', mk('123m567m345p678p99s', '8p'), 1, 30, 1000, ['平和']);
T('七対子ロン', mk('1133m5577p2288s11z', '1z'), 2, 25, 1600, ['七対子']);
T('七対子リーチツモ', mk('1133m5577p2288s11z', '1z', { tsumo: true, riichi: 1 }), 4, 25, 6400);
T('親 リーチのみ カンチャン', mk('123m567m345p999p22s', '2m', { riichi: 1, seat: 27 }), 1, 40, 2000);
T('二盃口', mk('223344m556677p88s', '2m'), 5, 30, 8000, ['二盃口', '平和', '断么九']);
T('喰いタン', mk('234m567p22s', '4m', { m: [['chi', '345p'], ['chi', '678s']] }), 1, 30, 1000, ['断么九']);
T('対々三暗刻ロン', mk('222m333p44s888s', '8s', { m: [['pon', '555p']] }), 3, 40, 5200, ['対々和', '断么九']);
T('四暗刻ツモ', mk('222m333p44s888s111z', '1z', { tsumo: true }), 13, 50, 32000, ['四暗刻']);
T('四暗刻くずれロン', mk('222m333p44s888s111z', '1z'), 5, 50, 8000, ['三暗刻', '対々和', '場風']);
T('国士', mk('19m19p19s12345677z', '7z', { seat: 27 }), 13, 0, 48000, ['国士無双']);
T('大三元', mk('123m22s555z', '3m', { m: [['pon', '666z'], ['pon', '777z']] }), 13, 40, 32000, ['大三元']);
T('九蓮', mk('11123455678999m', '5m', { tsumo: true }), 13, 40, 32000, ['九蓮宝燈']);
T('純チャン三色', mk('123m123p123s789s99m', '1m'), 6, 30, 12000, ['純全帯么九', '三色同順', '平和']);
T('混一色一通鳴き', mk('123456m11z', '1z', { m: [['chi', '789m'], ['pon', '555z']] }), 4, 30, 7700, ['混一色', '一気通貫', '白']);
T('連風牌の雀頭', mk('123m456p789s234s11z', '4s', { riichi: 1, seat: 27 }), 1, 40, 2000);
T('カン', mk('234m567p22s', '4m', { m: [['ankan', '1111z'], ['pon', '333p']] }), 1, 60, 2000, ['場風']);
T('赤とドラ', mk('234m067p345p678s22s', '4m', { riichi: 1, dora: M.parse('1s') }), 6, 30, 12000);
T('親満ツモ', mk('234m067p345p678s22s', '4m', { riichi: 1, tsumo: true, seat: 27 }), 5, 20, 12000);
assert(mk('123m456p789s23s11z4s', '2s', { seat: 28, m: [] }).none, '役なし');
assert(mk('123m789p99s', '1m', { m: [['chi', '345p'], ['chi', '678s']] }).none, '鳴いて役なし');
assert.strictEqual(M.shanten(M.counts(M.parse('123m456p789s1112z')), 0), 0);
assert.strictEqual(M.shanten(M.counts(M.parse('147m258p369s1234z')), 0), 6);
assert.strictEqual(M.shanten(M.counts(M.parse('1133557799m112p')), 0), 0);
const seed = s => () => (s = s * 1664525 + 1013904223 >>> 0) / 2 ** 32;
let st = { win: 0, draw: 0, tsumo: 0, games: 0, hands: 0, riichi: 0, call: 0, first: [0, 0, 0, 0], yaku: {}, log: 0, grade: [0, 0, 0, 0] };
function check(G) {
  const H = G.H, all = [...H.live, ...H.rin, ...H.ind, ...H.ura, ...H.hands.flat(), ...H.melds.flat().flatMap(m => m.ids), ...H.river.flat().filter(x => !x.called).map(x => x.id)];
  if (H.phase === 'end' || H.phase === 'claim' && H.ck) return;
  assert.strictEqual(new Set(all).size, 136); assert.strictEqual(all.length, 136);
  for (let p = 0; p < 4; p++) assert.strictEqual(H.hands[p].length + H.melds[p].length * 3, H.phase === 'act' && H.turn === p ? 14 : 13);
}
const N = +process.argv[2] || 60;
for (let g = 0; g < N; g++) {
  const r = M.rnd = seed(g * 7919 + 13); M.autoAll = g % 2 === 0;
  const G = M.newGame({});
  while (!G.over) {
    let guard = 0;
    while (G.H.phase !== 'end') {
      assert(guard++ < 2000, 'loop'); check(G);
      if (M.step(G)) continue;
      const o = M.pending(G), H = G.H;
      if (o.kind === 'claim') { const c = [{ type: 'pass' }]; if (o.ron) c.push({ type: 'ron' }, { type: 'ron' }); if (o.pon) c.push({ type: 'pon', used: o.pon }); if (o.kan) c.push({ type: 'kan', used: o.kan }); for (const u of o.chi) c.push({ type: 'chi', used: u }); assert(M.act(G, c[r() * c.length | 0])); }
      else if (o.tsumo && r() < .7) M.act(G, { type: 'tsumo' });
      else if (o.kans.length && r() < .5) M.act(G, o.kans[0]);
      else if (H.riichi[0]) M.act(G, { type: 'discard', id: H.drawn });
      else { const b = M.advise(G, 0).best.k, l = H.hands[0].filter(i => !H.forbid.includes(M.K(i))), id = r() < .7 ? l.find(i => M.K(i) === b) : l[r() * l.length | 0]; assert(M.act(G, { type: 'discard', id, riichi: o.riichi.includes(M.K(id)) })); }
    }
    const R = G.H.result; st.hands++; st[R.type]++; if (R.tsumo) st.tsumo++;
    st.riichi += G.H.riichi.filter(Boolean).length; st.call += G.H.melds.filter(m => m.some(x => x.t !== 'ankan')).length;
    if (R.s) for (const y of R.s.yaku) st.yaku[y.n] = (st.yaku[y.n] || 0) + 1;
    for (const l of G.H.log) { st.log++; st.grade[l.g]++; assert(l.text && !/undefined|NaN/.test(l.text), l.text); }
    assert.strictEqual(R.delta.reduce((a, b) => a + b, 0), R.type === 'win' ? R.sticks * 1000 : 0);
    assert.strictEqual(G.scores.reduce((a, b) => a + b, 0) + G.sticks * 1000, 100000);
    JSON.parse(JSON.stringify(G)); M.nextHand(G);
  }
  assert.strictEqual(G.scores.reduce((a, b) => a + b, 0), 100000); st.games++; if (M.autoAll) st.first[G.over[0]]++;
}
console.log('OK', JSON.stringify(st));
