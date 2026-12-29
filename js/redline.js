'use strict';
// 一筆紅線戰鬥模組：主遊戲（index.html）和試玩頁（redline.html）共用。Redline.start(設定) 開打一層。
const Redline = (() => {
// 一筆紅線：神魔輪流上場。輪到誰，就選他的一招，再照那招的畫法在戰場上畫：
// 直線（從自己身上拉出一刀）、自由線（一筆穿過好幾個目標）、圈（圈住的目標都中）。
// 戰場座標 600×700；畫面只顯示 VIEW_Y 以下（上面那段牆沒有人站，裁掉讓手機一個畫面放得下）
const W = 600, H = 700, FLOOR = 230, VIEW_Y = 160;
const cv = document.querySelector('.stage'), g = cv.getContext('2d');
// 戰場跟著剩下的空間縮放，整個戰鬥畫面不用捲動
function fitStage() {
  const r = cv.parentElement.getBoundingClientRect(); if (!r.width || !r.height) return;
  const k = Math.min(r.width / 600, r.height / 540);
  cv.style.width = Math.floor(600 * k) + 'px'; cv.style.height = Math.floor(540 * k) + 'px';
}
if (window.ResizeObserver) new ResizeObserver(fitStage).observe(cv.parentElement);
const $ = (s) => document.querySelector(s);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// 音效（js/audio.js）；試玩頁沒載入聲音就不出聲
const sfx = (n) => { if (typeof Snd !== 'undefined') Snd.sfx(n); };
// gen：第幾場。換場（重新 start）之後，上一場還在等的動作就永遠不會繼續，不會跑進新的一場
let gen = 0;
// 頓幀時，流程也一起停住（不然停格結束後動作會跳一段）
const wait = (ms) => { const my = gen; return new Promise((r) => { const go = () => { const left = stopTo - performance.now(); if (left > 0) setTimeout(go, left); else if (my === gen) r(); }; setTimeout(go, ms); }); };

// ───── 打擊感：頓幀（畫面停一下）、震屏、手機震動、擊退、跳大數字 ─────
// power：1 普通一擊、2 重擊／被打、3 打倒
let stopFrom = 0, stopTo = 0, shakeT0 = 0, shakeMs = 0, shakeAmp = 0;
function impact(power) {
  const now = performance.now(), ms = [0, 55, 85, 140][power];
  if (now >= stopTo) { stopFrom = now + 17; stopTo = stopFrom + ms; } else stopTo = Math.max(stopTo, now + ms);
  shake([0, 5, 9, 14][power], [0, 180, 260, 380][power]);
  buzz([0, 18, 35, 60][power]);
}
function shake(amp, ms) {
  const now = performance.now(), left = shakeT0 && now < shakeT0 + shakeMs ? shakeAmp * (1 - (now - shakeT0) / shakeMs) : 0;
  if (amp >= left) { shakeT0 = now; shakeMs = ms; shakeAmp = amp; }
}
function buzz(ms) { try { if (ms && navigator.vibrate && !(typeof Snd !== 'undefined' && Snd.muted)) navigator.vibrate(ms); } catch (e) { /* 不支援就算了 */ } }
// 被打的人往後彈一下再回來（只是畫的位置，不動真正座標）
function knock(u, from, d) {
  let dx = u.x - from.x, dy = (u.y - from.y) * 0.4; const L = Math.hypot(dx, dy);
  if (L < 1) { dx = u.side === 'enemy' ? 1 : -1; dy = 0; } else { dx /= L; dy /= L; }
  u.kb = { dx: dx * d, dy: dy * d, t0: performance.now() };
}
// 傷害數字：越痛越大，先爆大再縮回來
function dmgNum(u, n, color, big) {
  const size = Math.round(26 + Math.min(n, 40) * 0.55 + (big ? 6 : 0));
  fxPush({ type: 'dmg', x: u.x + (Math.random() * 24 - 12), y: u.y - 112, text: String(n), color, size, big, dur: 900 });
}
const HIT_R = 42;

// 招式按鈕上的形狀小圖示和一句話
const SHAPE_ICON = {
  line: 'M2 12 L14 4', dash: 'M2 8 L11 8 M8 4 L12 8 L8 12', free: 'M1 10 Q4 2 8 8 T15 6', zigzag: 'M1 12 L5 4 L9 12 L13 4 L15 8',
  circle: 'M8 2 A6 6 0 1 1 7.9 2', tap: 'M4 4 h1 M8 10 h1 M12 5 h1',
};
const SHAPE_HINT = { line: '直直射出', dash: '衝到最近', free: '掃過全部', zigzag: '轉彎加關', circle: '圈住全部', tap: '依序點' };
const shapeIcon = (k) => `<svg class="shp" viewBox="0 0 16 16"><path d="${SHAPE_ICON[k]}"/></svg>`;
const SHAPES = { line: '直線', dash: '衝刺', free: '自由線', zigzag: '折線', circle: '畫圈', tap: '連點' };
const HOW = {
  line: '從<b>自己身上</b>往想打的方向拉一條直線，線上的敵人都會中。',
  dash: '從<b>自己身上</b>往敵人拉直線，會<b>衝到第一個敵人面前</b>砍下去。距離很短，要站得夠近。',
  free: '從<b>自己身上</b>開始，<b>一筆</b>畫過想打的目標，經過的順序有編號。同一個敵人穿過兩次就打兩下。',
  zigzag: '從<b>自己身上</b>開始一筆畫，每<b>穿過</b>敵人一次算過一關，<b>在敵人身上轉彎</b>再多一關，關數越多越痛。',
  circle: '在戰場上<b>畫一個圈</b>，頭尾接起來，圈住的目標都會中。',
  tap: '依序<b>點</b>想串起來的目標，紅線會在他們之間彈過去。',
};
// 每位神魔固定：3 個主動招（普通、冷卻 1、大招冷卻 3）＋ 1 個被動（核心玩法）＋ 1 個天賦（隊友的線穿過他時發動）
// 每招：shape 畫法、len 墨水長度、cd 冷卻、melee 近身（神魔自己跑過去打；沒有的話站著放，招式飛過去）、run 算出每個目標的效果
// 角色欄位：faith 神／魔、hp 生命、res 自己的資源 [名字, 上限]、onHit 每打中一下、mod 改這一招的效果（只算不改狀態）、
// talent 天賦發動（ctx.h 畫線的人、ctx.en 那條線打到的敵人、ctx.later 出招跑完後再做）、round 每輪開始
const firstEnemy = (en) => en.slice(0, 1);
const addRes = (h, n) => { const R = HEROES[h.id] && HEROES[h.id].res; if (!R || !n) return; const v = Math.max(0, Math.min(h.cap || R[1], h.res + n)); if (v !== h.res) { h.res = v; float(h, `${R[0]} ${v}`, h.color, 18); } };
const HEROES = {
  guangong: {
    name: '關公', faith: '神', hp: 52, color: '#40d070', role: '近戰重擊', res: ['氣勢', 5],
    passive: { n: '氣勢', d: '關公每打中敵人一下，氣勢 +1（最多 5，頭上顯示「氣」），一整世累積。放偃月斬時用掉全部氣勢，每 1 點氣勢讓每一下多 4 傷害。' },
    talent: { n: '溫酒斬華雄', d: '隊友的線穿過關公（或穿過關公這回合留下的線），關公下一招每一下傷害 +5、氣勢 +1。' },
    onHit: (h) => addRes(h, 1),
    talentFx: (t) => { t.wine = 5; addRes(t, 1); },
    skills: [
      { name: '青龍突刺', shape: 'dash', len: 300, melee: true, anim: 's1', desc: '衝到第一個敵人面前刺 9 傷害，目標生命不到一半改成 14。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: u.hp < u.maxHp / 2 ? 14 : 9 })) },
      { name: '過關斬將', xc: { d: '多過一關（接著算傷害），打在最後一個敵人身上', fx: (res, n, h, en) => { const t = en.slice(0, 5); const u = t[t.length - 1]; if (!u) return res; return [...res, ...Array.from({ length: n }, (_, i) => ({ u, dmg: 5 + (t.length + i) * 3 + run.up.dmg + (h.wine || 0) }))]; } }, shape: 'zigzag', len: 900, cd: 1, melee: true, anim: 's2', desc: '每穿過敵人一次過一關，在敵人身上轉彎再多一關，最多 5 關，傷害 5、8、11、14、17。',
        run: (en) => en.slice(0, 5).map((u, i) => ({ u, dmg: 5 + i * 3 })) },
      { name: '偃月斬', shape: 'line', len: 560, cd: 3, anim: 'ult', spendRes: true, desc: '揮出一道刀氣，直線上的敵人各受 12 傷害，每點氣勢多 4，用掉全部氣勢。',
        run: (en, al, h) => en.map((u) => ({ u, dmg: 12 + 4 * h.res })) },
    ],
  },
  yuelao: {
    name: '月老', faith: '神', hp: 40, color: '#ff5c8d', role: '牽線支援',
    passive: { n: '紅線', d: '月老打到的敵人綁上紅線（到下一輪）。綁紅線的敵人受傷，其他綁紅線的敵人也受一半。' },
    talent: { n: '向月檢書', d: '隊友的線穿過月老（或穿過月老這回合留下的線），月老回 6 生命，那條線打到的敵人全部綁紅線。' },
    talentFx: (t, c) => { apply({ u: t, heal: 6 }); for (const e of c.en) e.red = true; },
    skills: [
      { name: '赤繩牽緣', xc: { d: '全隊各回 3 生命', fx: (res, n) => [...res, ...heroes.filter((u) => !u.dead).map((u) => ({ u, heal: 3 * n }))] }, shape: 'free', len: 820, anim: 'cast', desc: '紅繩飛過去：經過的敵人各受 5 傷害並綁紅線，經過的隊友各回 6 生命。',
        run: (en, al) => [...en.map((u) => ({ u, dmg: 5, red: true })), ...al.map((u) => ({ u, heal: 6 }))] },
      { name: '千里一線', shape: 'tap', max: 4, any: true, len: 1, cd: 1, anim: 'cast', desc: '依序點最多 4 個目標串起來：敵人各受 4 傷害並綁紅線，隊友各得 6 護盾。',
        run: (en, al) => [...en.map((u) => ({ u, dmg: 4, red: true })), ...al.map((u) => ({ u, shield: 6 }))] },
      { name: '亂點鴛鴦', shape: 'free', len: 900, cd: 3, anim: 'ult', desc: '經過的敵人被配錯姻緣：下次行動改打自己的同伴，各受 6 傷害並綁紅線。',
        run: (en) => en.map((u) => ({ u, dmg: 6, confuse: true, red: true })) },
    ],
  },
  yukionna: {
    name: '雪女', faith: '魔', hp: 36, color: '#a0e0ff', role: '冰凍控制',
    passive: { n: '冰霜', d: '打中疊冰霜，疊到 3 層就凍住（下次不能行動）。每輪少 1 層。打凍住的敵人叫碎冰。' },
    talent: { n: '雪地足跡', d: '隊友的線穿過雪女（或穿過雪女這回合留下的線），那條線結成雪地，敵人走過去打人時疊 2 層冰霜。' },
    talentFx: (t, c) => c.later(() => { if (path.length > 1) zones.push({ type: 'snow', pts: densify(path, 10).map((p) => ({ x: p.x, y: p.y + 46 })), done: new Set() }); }),
    skills: [
      { name: '冰柱', xc: { d: '每個敵人多疊 1 層冰霜', fx: (res, n) => res.map((s) => (s.frost ? { ...s, frost: s.frost + n } : s)) }, shape: 'line', len: 540, anim: 's1', desc: '射出冰柱：直線上的敵人各受 8 傷害、冰霜 1 層。凍住的敵人改成碎冰 16 傷害，但會解凍。',
        run: (en) => en.map((u) => (u.frozen ? { u, dmg: 16, thaw: true } : { u, dmg: 8, frost: 1 })) },
      { name: '暴風雪', shape: 'circle', len: 640, cd: 1, anim: 's2', desc: '圈住的敵人各受 4 傷害、冰霜 2 層。',
        run: (en) => en.map((u) => ({ u, dmg: 4, frost: 2 })) },
      { name: '雪夜冰封', shape: 'free', len: 1000, cd: 3, anim: 'ult', desc: '暴風雪沿著線吹過去：經過的敵人全部凍住，各受 10 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 10, freeze: true })) },
    ],
  },
  brigid: {
    name: '布麗姬', faith: '神', hp: 44, color: '#ff8a30', role: '聖火與療癒',
    passive: { n: '永恆之火', d: '布麗姬打中燃燒中的敵人，那一下傷害 +4。燃燒的敵人每輪開始受 3 傷害，燒完就熄。' },
    talent: { n: '布麗姬十字', d: '隊友的線穿過布麗姬（或穿過她這回合留下的線），那條線打到的敵人全部燃燒 2 輪。' },
    mod: (h, s) => (s.dmg && s.u.burn ? { ...s, dmg: s.dmg + 4 } : s),
    talentFx: (t, c) => { for (const e of c.en) addBurn(e, 2); },
    skills: [
      { name: '聖火之路', xc: { d: '燃燒多 1 輪', fx: (res, n) => res.map((s) => (s.burn ? { ...s, burn: s.burn + n } : s)) }, shape: 'free', len: 800, anim: 's2', desc: '聖火沿著線燒過去：經過的敵人各受 5 傷害、燃燒 2 輪。',
        run: (en) => en.map((u) => ({ u, dmg: 5, burn: 2 })) },
      { name: '鍛鐵之盾', shape: 'circle', len: 700, cd: 1, anim: 's1', desc: '圈住的隊友各得 8 護盾，圈住的敵人各受 4 傷害。',
        run: (en, al) => [...al.map((u) => ({ u, shield: 8 })), ...en.map((u) => ({ u, dmg: 4 }))] },
      { name: '火之聖詩', shape: 'tap', max: 3, any: true, len: 1, cd: 3, anim: 'ult', desc: '點最多 3 個目標唱詩：隊友回 12 生命，敵人受 8 傷害、燃燒 3 輪。',
        run: (en, al) => [...al.map((u) => ({ u, heal: 12 })), ...en.map((u) => ({ u, dmg: 8, burn: 3 }))] },
    ],
  },
  tudigong: {
    name: '土地公', faith: '神', hp: 54, color: '#ffc830', role: '守護與元寶', res: ['元寶', 5],
    passive: { n: '元寶', d: '土地公每打中敵人一下，元寶 +1（最多 5，頭上顯示「元」），一整世累積。土地神威會用掉全部元寶，每個多 3 傷害。' },
    talent: { n: '虎爺', d: '隊友的線穿過土地公（或穿過他這回合留下的線），虎爺跳出來咬那條線打到的第一個敵人 8 傷害。' },
    onHit: (h) => addRes(h, 1),
    talentFx: (t, c) => { const e = c.en[0]; if (e) setTimeout(() => { float(e, '虎爺！', '#ffc830', 18); apply({ u: e, dmg: 8, shared: true }); }, 200); },
    skills: [
      { name: '金光巡境', xc: { d: '元寶 +1', fx: (res, n, h) => [...res, { u: h, res: n }] }, shape: 'free', len: 760, anim: 's2', desc: '拐杖指路，金光沿線巡過去：經過的敵人各受 5 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 5 })) },
      { name: '福德庇護', shape: 'circle', len: 700, cd: 1, anim: 's1', desc: '圈住的隊友各得 9 護盾；圈到幾位隊友，元寶就加幾個。',
        run: (en, al, h) => [...al.map((u) => ({ u, shield: 9 })), ...(al.length ? [{ u: h, res: al.filter((u) => u !== h).length || 1 }] : [])] },
      { name: '土地神威', shape: 'line', len: 600, cd: 3, anim: 'ult', spendRes: true, desc: '土地公生前的真身現身：直線上的敵人各受 12 傷害，每個元寶多 3，用掉全部元寶。',
        run: (en, al, h) => en.map((u) => ({ u, dmg: 12 + 3 * h.res })) },
    ],
  },
  hermes: {
    name: '赫爾墨斯', faith: '神', hp: 40, color: '#f0d070', role: '神速遊走', ink: 1.4, noCut: true,
    passive: { n: '有翼涼鞋', d: '赫爾墨斯的墨水多 40%，畫的線不會被典獄長的鎖鏈剪斷。' },
    talent: { n: '引魂者', d: '隊友的線穿過赫爾墨斯（或穿過他這回合留下的線），那條線打到、生命不到兩成的敵人直接被帶走（精英除外）。' },
    talentFx: (t, c) => { for (const e of c.en) if (!e.elite && e.hp <= e.maxHp * 0.2) apply({ u: e, execute: '引魂' }); },
    skills: [
      { name: '疾風神行', xc: { d: '每一下 +2 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'free', len: 900, melee: true, anim: 's2', desc: '飛奔穿過去：經過的敵人各受 4 傷害，同一個敵人每多穿一次再 +2。',
        run: (en) => { const n = new Map(); return en.map((u) => { const k = n.get(u) || 0; n.set(u, k + 1); return { u, dmg: 4 + 2 * k }; }); } },
      { name: '神偷突襲', shape: 'dash', len: 340, cd: 1, melee: true, anim: 's1', desc: '衝到第一個敵人面前偷襲 7 傷害，順手偷走他的力氣：他下次攻擊減半（恐懼）。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 7, fear: true })) },
      { name: '疾影連斬', shape: 'zigzag', len: 1000, cd: 3, melee: true, anim: 'ult', desc: '吹笛讓阿耳戈斯睡著再斬：每過一關 9 傷害，最多 5 關。',
        run: (en) => en.slice(0, 5).map((u) => ({ u, dmg: 9 })) },
    ],
  },
  dagda: {
    name: '達格達', faith: '神', hp: 60, color: '#d8a060', role: '巨棒與大鍋', res: ['飽足', 20],
    passive: { n: '飽足', d: '達格達回血超過生命上限的部分存成飽足（最多 20，頭上顯示「飽」），一整世累積。巨棒橫掃會用掉全部飽足，每點多 1 傷害。' },
    talent: { n: '豐饒之鍋', d: '隊友的線穿過達格達（或穿過他這回合留下的線），畫線的那位隊友回 8 生命。' },
    talentFx: (t, c) => apply({ u: c.h, heal: 8 }),
    skills: [
      { name: '巨棒橫掃', shape: 'line', len: 380, melee: true, wide: true, anim: 's2', spendRes: true, desc: '扛著巨棒衝過去橫掃（判定特別寬）：直線上的敵人各受 9 傷害，用掉全部飽足，每點多 1。',
        run: (en, al, h) => en.map((u) => ({ u, dmg: 9 + h.res })) },
      { name: '豐收之歌', xc: { d: '每位隊友多回 4 生命', fx: (res, n) => res.map((s) => (s.heal ? { ...s, heal: s.heal + 4 * n } : s)) }, shape: 'circle', len: 700, cd: 1, anim: 's1', desc: '彈奏豐收之歌：圈住的隊友各回 10 生命（達格達自己回滿的部分變飽足）。',
        run: (en, al) => al.map((u) => ({ u, heal: 10 })) },
      { name: '生死一擊', shape: 'dash', len: 320, cd: 3, melee: true, anim: 'ult', desc: '巨棒一端殺人一端救人：衝去砸第一個敵人 26 傷害；打倒的話全隊回 8 生命。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 26, killHeal: 8 })) },
    ],
  },
  hanako: {
    name: '花子', faith: '魔', hp: 42, color: '#b060e0', role: '恐懼與敲門', res: ['敲門', 3],
    passive: { n: '敲門', d: '花子每打中敵人一下就敲一次門（頭上顯示「敲」）。敲門次數到下一層也接著數。敲滿 3 次，那一下把敵人拉進隔間，多 12 傷害，然後重新數。' },
    talent: { n: '沖水', d: '隊友的線穿過花子（或穿過她這回合留下的線），那條線打到的敵人全部恐懼（下次攻擊減半）。' },
    // 照順序數敲門，數到 3 的那一下多 12（預覽和出招用同一套算法）
    post: (h, res) => { let r = h.res; return res.map((s) => { if (!s.dmg || s.u.side !== 'enemy' || s.cross) return s; r++; if (r < (h.cap || 3)) return s; r = 0; return { ...s, dmg: s.dmg + (h.pullDmg || 12), pull: true }; }); },
    onHit: (h, s) => { if (s.pull) { h.res = 0; float(s.u, '拉進隔間！', '#b060e0'); } else addRes(h, 1); },
    talentFx: (t, c) => { for (const e of c.en) e.fear = true; },
    skills: [
      { name: '叩門三響', shape: 'tap', max: 3, len: 1, anim: 's1', desc: '點最多 3 個敵人，各敲一下門：各受 4 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 4 })) },
      { name: '誰在門後', xc: { d: '多敲一次門', fx: (res, n, h) => [...res, { u: h, res: n }] }, shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '圈住的敵人各受 3 傷害並恐懼（下次攻擊減半）。',
        run: (en) => en.map((u) => ({ u, dmg: 3, fear: true })) },
      { name: '血色紅裙', shape: 'free', len: 900, cd: 3, anim: 'ult', desc: '血色紅裙捲過去：經過的敵人各受 8 傷害，恐懼中的改受 16。',
        run: (en) => en.map((u) => ({ u, dmg: u.fear ? 16 : 8 })) },
    ],
  },
  anubis: {
    name: '阿努比斯', faith: '魔', hp: 48, color: '#f0c040', role: '冥界審判',
    passive: { n: '天秤', d: '阿努比斯打生命比例比自己低的敵人，傷害加五成。' },
    talent: { n: '木乃伊包紮', d: '隊友的線穿過阿努比斯（或穿過他這回合留下的線），畫線的那位隊友得 8 護盾。' },
    mod: (h, s) => (s.dmg && s.u.side === 'enemy' && !s.cross && s.u.hp / s.u.maxHp < h.hp / h.maxHp ? { ...s, dmg: Math.round(s.dmg * (h.scale || 1.5)) } : s),
    talentFx: (t, c) => apply({ u: c.h, shield: 8 }),
    skills: [
      { name: '胡狼突擊', shape: 'dash', len: 320, melee: true, anim: 's1', desc: '衝去用權杖重擊第一個敵人 9 傷害。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 9 })) },
      { name: '冥界詛咒', xc: { d: '每一下 +3 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 3 * n } : s)) }, shape: 'line', len: 560, cd: 1, anim: 's2', desc: '直線上的敵人各受 5 傷害並恐懼（下次攻擊減半）。',
        run: (en) => en.map((u) => ({ u, dmg: 5, fear: true })) },
      { name: '靈魂吞噬', shape: 'dash', len: 360, cd: 3, melee: true, anim: 'ult', desc: '衝向第一個敵人：生命不到三成的一般敵人直接被吞掉、阿努比斯回 10；其他的受 20 傷害。',
        run: (en, al, h) => firstEnemy(en).flatMap((u) => (!u.elite && u.hp < u.maxHp * 0.3 ? [{ u, execute: '吞掉' }, { u: h, heal: 10 }] : [{ u, dmg: 20 }])) },
    ],
  },
  hachi: {
    name: '八尺大人', faith: '魔', hp: 46, color: '#e8e8ff', role: '恐懼與標記',
    passive: { n: '七日之期', d: '八尺大人打到的敵人被標記（頭上顯示「標」），整層都在。被標記的敵人受到每一下攻擊都 +2，誰打都算。' },
    talent: { n: '帽簷下的視線', d: '隊友的線穿過八尺大人（或穿過她這回合留下的線），那條線打到的敵人全部被標記。' },
    onHit: (h, s) => { s.u.mark = true; },
    talentFx: (t, c) => { for (const e of c.en) e.mark = true; },
    skills: [
      { name: '波波怪聲', xc: { d: '每個敵人再多「波」一下（3 傷害）', fx: (res, n, h, en) => [...res, ...[...new Set(en)].flatMap((u) => Array.from({ length: n }, () => ({ u, dmg: 3 })))] }, shape: 'line', len: 560, anim: 's1', desc: '低沉的「波、波、波」：直線上的敵人各受 6 傷害並恐懼。',
        run: (en) => en.map((u) => ({ u, dmg: 6, fear: true })) },
      { name: '白影籠罩', shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '圈住的隊友各得 7 護盾，圈住的敵人各受 2 傷害並恐懼。',
        run: (en, al) => [...al.map((u) => ({ u, shield: 7 })), ...en.map((u) => ({ u, dmg: 2, fear: true }))] },
      { name: '致命凝視', shape: 'tap', max: 2, len: 1, cd: 3, anim: 'ult', desc: '盯上最多 2 個敵人：各受 18 傷害，恐懼中的改成 28。',
        run: (en) => en.map((u) => ({ u, dmg: u.fear ? 28 : 18 })) },
    ],
  },
  medusa: {
    name: '美杜莎', faith: '魔', hp: 44, color: '#70d060', role: '石化',
    passive: { n: '石化', d: '美杜莎每打中敵人一下疊 1 層石化（頭上顯示「石」），疊到 3 層變成石像，下次不能行動。' },
    talent: { n: '蛇毒', d: '隊友的線穿過美杜莎（或穿過她這回合留下的線），那條線打到的敵人各疊 1 層石化。' },
    onHit: (h, s) => addStone(s.u, 1),
    talentFx: (t, c) => { for (const e of c.en) addStone(e, 1); },
    skills: [
      { name: '萬蛇噬咬', shape: 'free', len: 760, melee: true, anim: 's2', desc: '蛇髮一路咬過去：經過的敵人各受 5 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 5 })) },
      { name: '石化凝視', xc: { d: '每個敵人多疊 1 層石化', fx: (res, n) => res.map((s) => (s.stone ? { ...s, stone: s.stone + n } : s)) }, shape: 'line', len: 600, cd: 1, anim: 's1', desc: '直線上的敵人各受 4 傷害、多疊 1 層石化。',
        run: (en) => en.map((u) => ({ u, dmg: 4, stone: 1 })) },
      { name: '石像崩碎', shape: 'circle', len: 700, cd: 3, anim: 'ult', desc: '圈住的敵人各受 6 傷害、多疊 2 層石化；已經是石像的直接碎掉，改受 20。',
        run: (en) => en.map((u) => (u.stun ? { u, dmg: 20, unstun: true } : { u, dmg: 6, stone: 2 })) },
    ],
  },
  horusshadow: {
    name: '荷魯斯之影', faith: '魔', hp: 46, color: '#e0b850', role: '暗影與碎片', res: ['眼之碎片', 6],
    passive: { n: '眼之碎片', d: '戰場上會掉出眼之碎片（金色小眼睛），任何人畫的線經過就撿起來給荷魯斯之影（最多 6，頭上顯示「眼」，一整世累積）。天空審判會用掉全部碎片，集滿 6 片傷害加倍。' },
    talent: { n: '真知之眼', d: '隊友的線穿過荷魯斯之影（或穿過他這回合留下的線），眼之碎片 +2。' },
    talentFx: (t) => addRes(t, 2),
    skills: [
      { name: '鷹眼金光', xc: { d: '眼之碎片 +1', fx: (res, n, h) => [...res, { u: h, res: n }] }, shape: 'line', len: 600, anim: 'punch', desc: '權杖射出金光：直線上的敵人各受 7 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 7 })) },
      { name: '暗影之瞳', shape: 'tap', max: 3, len: 1, cd: 1, anim: 'cast', desc: '點最多 3 個敵人，面具上的眼睛放出暗影：各受 5 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 5 })) },
      { name: '天空審判', shape: 'circle', len: 700, cd: 3, anim: 'cast', spendRes: true, desc: '圈住的敵人各受 10 傷害，每片碎片多 2；集滿 6 片再加倍。用掉全部碎片。',
        run: (en, al, h) => en.map((u) => ({ u, dmg: (10 + 2 * h.res) * (h.res >= (h.cap || 6) ? 2 : 1) })) },
    ],
  },
  redgirl: {
    name: '紅衣小女孩', faith: '魔', hp: 44, color: '#ff4050', role: '迷途',
    passive: { n: '迷途', d: '紅衣小女孩每打中敵人一下疊 1 層迷途（頭上顯示「迷」），疊到 5 層敵人就迷路：下次行動改打自己的同伴。' },
    talent: { n: '跟我走', d: '隊友的線穿過紅衣小女孩（或穿過她這回合留下的線），那條線打到的敵人各疊 1 層迷途。' },
    onHit: (h, s) => addLost(s.u, 1),
    talentFx: (t, c) => { for (const e of c.en) addLost(e, 1); },
    skills: [
      { name: '冰冷小手', shape: 'dash', len: 320, melee: true, anim: 'punch', desc: '撲到第一個敵人面前抓住他：6 傷害、多疊 2 層迷途。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 6, lost: 2 })) },
      { name: '紅霧迷蹤', xc: { d: '每個敵人多疊 1 層迷途', fx: (res, n) => res.map((s) => (s.lost ? { ...s, lost: s.lost + n } : s)) }, shape: 'circle', len: 700, cd: 1, anim: 'cast', desc: '召出紅色山霧：圈住的敵人各受 3 傷害、多疊 1 層迷途。',
        run: (en) => en.map((u) => ({ u, dmg: 3, lost: 1 })) },
      { name: '鬼打牆', shape: 'free', len: 1000, cd: 3, anim: 'cast', desc: '把敵人帶進深山：經過的敵人各受 5 傷害、多疊 2 層迷途；已經迷路的再多受 10。',
        run: (en) => en.map((u) => ({ u, dmg: u.confused ? 15 : 5, lost: 2 })) },
    ],
  },
  // ───── 第二批：孫悟空、后羿、媽祖、閻羅王、口裂女 ─────
  wukong: {
    name: '孫悟空', faith: '神', hp: 48, color: '#ffc040', role: '分身連打', res: ['毫毛', 3],
    passive: { n: '七十二變', d: '孫悟空打倒一個敵人，毫毛 +1（最多 3，頭上顯示「毫」），一整世累積。每根毫毛變一隻分身：悟空每一招打完，分身跟著打第一個敵人 3 傷害。' },
    talent: { n: '火眼金睛', d: '隊友的線穿過孫悟空（或穿過他這回合留下的線），那條線打到的敵人現出原形：到下一輪為止，受到每一下攻擊 +3。' },
    onKill: (h) => addRes(h, 1),
    post: (h, res) => { const u = (res.find((s) => s.dmg && s.u.side === 'enemy') || {}).u; return u && !skill().spendRes && h.res ? [...res, ...Array.from({ length: h.res }, () => ({ u, dmg: 3, clone: true }))] : res; },
    talentFx: (t, c) => { for (const e of c.en) if (!e.dead) { e.exposed = true; float(e, '現出原形', '#ffc040', 18); } },
    skills: [
      { name: '金箍橫掃', xc: { d: '每一下 +2 傷害', fx: (res, n) => res.map((s) => (s.dmg && !s.clone ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'line', len: 420, melee: true, anim: 's1', desc: '扛著金箍棒衝過去橫掃：直線上的敵人各受 8 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 8 })) },
      { name: '筋斗雲', shape: 'zigzag', cap: 6, len: 1000, cd: 1, melee: true, anim: 's2', desc: '一個筋斗十萬八千里：每穿過敵人一次過一關，在敵人身上轉彎再多一關，最多 6 關，傷害 6、8、10、12、14、16。',
        run: (en) => en.slice(0, 6).map((u, i) => ({ u, dmg: 6 + 2 * i })) },
      { name: '大鬧天宮', shape: 'free', len: 1000, cd: 3, melee: true, anim: 'ult', spendRes: true, desc: '一路打上凌霄寶殿：經過的敵人各受 10 傷害；每根毫毛變一隻分身，沿同一條線再打一次（每下 5），用掉全部毫毛。',
        run: (en, al, h) => [...en.map((u) => ({ u, dmg: 10 })), ...Array.from({ length: h.res }, () => en.map((u) => ({ u, dmg: 5 }))).flat()] },
    ],
  },
  houyi: {
    name: '后羿', faith: '神', hp: 44, color: '#ff8040', role: '神射手', res: ['落日', 9],
    passive: { n: '神射', d: '后羿打倒一個敵人，落日 +1（最多 9，頭上顯示「落」），一整世累積。后羿的直線招，線上最後一個敵人多受 4 傷害。九日墜落會用掉全部落日。' },
    talent: { n: '張弓', d: '隊友的線穿過后羿（或穿過他這回合留下的線），后羿立刻朝那條線打到的第一個敵人補一箭，7 傷害。' },
    onKill: (h) => addRes(h, 1),
    post: (h, res) => { if (!lineShape(skill())) return res; let k = -1; res.forEach((s, i) => { if (s.dmg && s.u.side === 'enemy') k = i; }); return res.map((s, i) => (i === k ? { ...s, dmg: s.dmg + (h.lastBonus || 4) } : s)); },
    talentFx: (t, c) => { const e = c.en[0]; if (e) setTimeout(() => { float(e, '補一箭', '#ff8040', 18); apply({ u: e, dmg: 7, shared: true }); }, 200); },
    skills: [
      { name: '烈日之箭', xc: { d: '每一下 +2 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'line', len: 640, anim: 's1', desc: '一箭射出去：直線上的敵人各受 7 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 7 })) },
      { name: '連珠箭', shape: 'tap', max: 3, len: 1, cd: 1, anim: 's2', desc: '在凶水射殺九頭怪九嬰：點最多 3 個敵人，各中一箭 7 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 7 })) },
      { name: '九日墜落', shape: 'line', len: 700, cd: 3, anim: 'ult', spendRes: true, desc: '十個太陽一起出來那年：射出「1＋落日數」支箭，輪流射向線上的敵人，每支 6 傷害，用掉全部落日。',
        run: (en, al, h) => { const t = [...new Set(en)]; return t.length ? Array.from({ length: 1 + h.res + (wears(h, 'ex_houyi') ? 2 : 0) }, (_, i) => ({ u: t[i % t.length], dmg: 6 })) : []; } },
    ],
  },
  mazu: {
    name: '媽祖', faith: '神', hp: 46, color: '#ff6a80', role: '護航與治療', res: ['香火', 6],
    passive: { n: '千里眼・順風耳', d: '媽祖治療一位隊友，香火 +1（最多 6，頭上顯示「香」），一整世累積。媽祖打到的敵人，他這次瞄準的那位隊友先得 4 護盾。' },
    talent: { n: '湄洲護航', d: '隊友的線穿過媽祖（或穿過她這回合留下的線），畫線的那位隊友得 6 護盾。' },
    onHit: (h, s) => { const t = s.u.intent && s.u.intent.target; if (t && !t.dead && t.side === 'ally') setTimeout(() => apply({ u: t, shield: 4 }), 150); },
    onHeal: (h) => addRes(h, 1),
    talentFx: (t, c) => apply({ u: c.h, shield: 6 }),
    skills: [
      { name: '慈航普渡', xc: { d: '每位隊友多回 3 生命', fx: (res, n) => res.map((s) => (s.heal ? { ...s, heal: s.heal + 3 * n } : s)) }, shape: 'free', len: 820, anim: 's1', desc: '把草拋進海裡化成大木救商船：經過的隊友各回 6 生命，經過的敵人各受 4 傷害。',
        run: (en, al) => [...al.map((u) => ({ u, heal: 6 })), ...en.map((u) => ({ u, dmg: 4 }))] },
      { name: '護身銅符', shape: 'tap', max: 2, any: true, len: 1, cd: 1, anim: 's2', desc: '少女時在井邊得到的銅符：點最多 2 個目標，隊友各得 8 護盾，敵人各受 6 傷害並恐懼（下次攻擊減半）。',
        run: (en, al) => [...al.map((u) => ({ u, shield: 8 })), ...en.map((u) => ({ u, dmg: 6, fear: true }))] },
      { name: '海神顯聖', shape: 'circle', len: 700, cd: 3, anim: 'ult', spendRes: true, desc: '海上顯靈：全隊各回 10 生命，每點香火多回 3；圈住的敵人被海浪打 8。用掉全部香火。',
        run: (en, al, h) => [...heroes.filter((u) => !u.dead).map((u) => ({ u, heal: 10 + 3 * h.res })), ...en.map((u) => ({ u, dmg: 8 }))] },
    ],
  },
  yama: {
    name: '閻羅王', faith: '魔', hp: 50, color: '#8a70ff', role: '生死簿', res: ['陰德', 10],
    passive: { n: '生死簿', d: '閻羅王打到的敵人寫上名字（頭上顯示「名」），整層都在；寫上名字的一般敵人生命掉到兩成以下直接勾銷。任何敵人倒下，陰德 +1（最多 10，頭上顯示「陰」），一整世累積。' },
    talent: { n: '牛頭馬面', d: '隊友的線穿過閻羅王（或穿過他這回合留下的線），牛頭馬面鎖住那條線打到的第一個敵人，下次不能行動（精英改受 10 傷害）。' },
    onHit: (h, s) => { const u = s.u; u.book = true; setTimeout(() => { if (!u.dead && !u.elite && u.hp <= u.maxHp * bookAt(h)) { apply({ u, execute: '勾銷' }); if (wears(h, 'ex_yama')) for (const a of heroes) if (!a.dead) apply({ u: a, heal: 4 }); } }, 260); },
    onAnyKill: (h) => addRes(h, 1),
    talentFx: (t, c) => { const e = c.en[0]; if (e) setTimeout(() => { float(e, '牛頭馬面', '#8a70ff', 18); apply(e.elite ? { u: e, dmg: 10, shared: true } : { u: e, sleep: '被鎖住' }); }, 200); },
    skills: [
      { name: '判官硃筆', xc: { d: '每一下 +2 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'free', len: 800, anim: 's1', desc: '判官筆一路勾過去：經過的敵人各受 5 傷害，全部寫上名字。',
        run: (en) => en.map((u) => ({ u, dmg: 5 })) },
      { name: '閻羅審判', shape: 'tap', max: 1, len: 1, cd: 1, anim: 's2', desc: '點一個敵人拉上十殿受審：10 傷害；已經寫上名字的改受 18。',
        run: (en) => en.map((u) => ({ u, dmg: u.book ? 18 : 10 })) },
      { name: '索命勾魂', shape: 'circle', len: 700, cd: 3, anim: 'ult', spendRes: true, desc: '圈住的敵人各受 10 傷害；寫上名字的一般敵人，生命低於「兩成＋每點陰德 3%」直接勾魂。用掉全部陰德。',
        run: (en, al, h) => en.map((u) => (!u.elite && u.book && u.hp <= u.maxHp * (bookAt(h) + 0.03 * h.res) ? { u, execute: '勾魂' } : { u, dmg: 10 })) },
    ],
  },
  kuchisake: {
    name: '口裂女', faith: '魔', hp: 44, color: '#f06070', role: '恐懼與追殺', res: ['提問', 3],
    passive: { n: '我漂亮嗎？', d: '每輪開始，口裂女問離她最近的敵人一次，那個敵人恐懼（下次攻擊減半）。她打中恐懼中的敵人，提問 +1（最多 3，頭上顯示「提」），一整世累積。' },
    talent: { n: '鼈甲糖', d: '隊友的線穿過口裂女（或穿過她這回合留下的線），她追著那條線剪一刀：打到的敵人各受 4 傷害，提問 +1。' },
    onHit: (h, s) => { if (s.u.fear) addRes(h, 1); },
    round: (h) => { if (h.dead) return; const near = foes.filter((e) => !e.dead).sort((a, b) => dist(a, h) - dist(b, h)).slice(0, h.askN || 1); for (const e of near) { e.fear = true; float(e, '我漂亮嗎？', '#f06070', 18); } },
    talentFx: (t, c) => { for (const e of c.en) setTimeout(() => apply({ u: e, dmg: 4, shared: true }), 200); if (c.en.length) addRes(t, 1); },
    skills: [
      { name: '利剪突襲', shape: 'dash', len: 320, melee: true, anim: 's1', desc: '衝到第一個敵人面前剪一刀：10 傷害，恐懼中的改成 15。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: u.fear ? 15 : 10 })) },
      { name: '百米狂奔', xc: { d: '提問 +1', fx: (res, n, h) => [...res, { u: h, res: n }] }, shape: 'zigzag', len: 900, cd: 1, melee: true, anim: 's2', desc: '來回狂奔：每穿過敵人一次過一關，最多 5 關，每關 6 傷害；在敵人身上每轉一次彎，提問 +1。',
        run: (en, al, h) => { const t = en.slice(0, 5), turn = t.length - new Set(t).size; return [...t.map((u) => ({ u, dmg: 6 })), ...(turn ? [{ u: h, res: turn }] : [])]; } },
      { name: '撕下口罩', shape: 'dash', len: 340, cd: 3, melee: true, anim: 'ult', spendRes: true, desc: '拉下口罩：剪第一個敵人 12 傷害，每點提問多 8，用掉全部提問。',
        run: (en, al, h) => firstEnemy(en).map((u) => ({ u, dmg: 12 + 8 * h.res })) },
    ],
  },
  // ───── 第三批：嫦娥、奧丁、虎姑婆、克蘇魯、血腥瑪麗 ─────
  change: {
    name: '嫦娥', faith: '神', hp: 40, color: '#c8d4ff', role: '月相治療', res: ['月華', 4],
    passive: { n: '月相', d: '每輪開始月華 +1（最多 4，頭上顯示「月」），一整世累積。月華滿了就是滿月：嫦娥的每一下傷害 +4、每一下治療多回 4。奔月會用掉全部月華。' },
    talent: { n: '搗藥玉兔', d: '隊友的線穿過嫦娥（或穿過她這回合留下的線），玉兔替畫線的那位隊友搗藥：回 6 生命，嫦娥的月華 +1。' },
    round: (h) => { if (!h.dead) addRes(h, 1 + (wears(h, 'ex_change') ? 1 : 0)); },
    mod: (h, s) => { if (h.res < (h.cap || 4)) return s; const b = h.moonB || 4; return s.dmg && s.u.side === 'enemy' ? { ...s, dmg: s.dmg + b } : s.heal ? { ...s, heal: s.heal + b } : s; },
    talentFx: (t, c) => { apply({ u: c.h, heal: 6 }); addRes(t, 1); },
    skills: [
      { name: '月光清輝', xc: { d: '月華 +1', fx: (res, n, h) => [...res, { u: h, res: n }] }, shape: 'line', len: 600, anim: 's1', desc: '一道月光照過去：直線上的敵人各受 6 傷害，直線上的隊友各回 5 生命。',
        run: (en, al) => [...en.map((u) => ({ u, dmg: 6 })), ...al.map((u) => ({ u, heal: 5 }))] },
      { name: '玉兔搗藥', shape: 'tap', max: 2, any: true, len: 1, cd: 1, anim: 's2', desc: '月宮的玉兔搗出仙藥：點最多 2 個目標，隊友各回 9 生命，敵人各被藥杵敲 6 傷害。',
        run: (en, al) => [...al.map((u) => ({ u, heal: 9 })), ...en.map((u) => ({ u, dmg: 6 }))] },
      { name: '奔月', shape: 'circle', len: 700, cd: 3, anim: 'ult', spendRes: true, desc: '吞下不死藥飛向月亮：圈住的敵人各受 8 傷害、每點月華多 3；圈住的隊友各回 6 生命、每點月華多 2。用掉全部月華。',
        run: (en, al, h) => [...en.map((u) => ({ u, dmg: 8 + 3 * h.res })), ...al.map((u) => ({ u, heal: 6 + 2 * h.res }))] },
    ],
  },
  odin: {
    name: '奧丁', faith: '神', hp: 46, color: '#8fb0e8', role: '渡鴉與盧恩', res: ['盧恩', 9],
    passive: { n: '胡金與穆寧', d: '每輪開始，兩隻渡鴉飛到生命最多的 2 個敵人身上，讓他們現出原形（到下一輪為止，受到每一下攻擊 +3，誰打都算）。奧丁打中現出原形的敵人，盧恩 +1（最多 9，頭上顯示「盧」），一整世累積。' },
    talent: { n: '英靈殿', d: '隊友的線穿過奧丁（或穿過他這回合留下的線），畫線的那位隊友所有招式的冷卻少 1 輪。' },
    onHit: (h, s) => { if (s.u.exposed) addRes(h, 1); },
    round: (h) => { if (h.dead) return; for (const e of foes.filter((x) => !x.dead).sort((a, b) => b.hp - a.hp).slice(0, h.ravN || 2)) { e.exposed = true; float(e, '渡鴉', '#8fb0e8', 18); } if (wears(h, 'ex_odin')) addRes(h, 1); },
    talentFx: (t, c) => { c.h.cds = c.h.cds.map((x) => Math.max(0, x - 1)); float(c.h, '冷卻 -1', '#8fb0e8', 18); },
    skills: [
      { name: '投槍宣戰', xc: { d: '每一下 +2 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'line', len: 640, anim: 's1', desc: '眾神第一場戰爭，奧丁把長槍擲過敵陣：直線上的敵人各受 7 傷害，第一個敵人現出原形。',
        run: (en) => en.map((u, i) => ({ u, dmg: 7, expose: i === 0 })) },
      { name: '渡鴉偵察', shape: 'tap', max: 3, len: 1, cd: 1, anim: 's2', desc: '放出渡鴉去看：點最多 3 個敵人，各受 4 傷害並現出原形。',
        run: (en) => en.map((u) => ({ u, dmg: 4, expose: true })) },
      { name: '八足天馬', shape: 'zigzag', len: 1100, cd: 3, melee: true, anim: 'ult', spendRes: true, desc: '騎上八隻腳的斯雷普尼爾衝鋒：每穿過敵人一次過一關，在敵人身上轉彎再多一關，最多 8 關，每關 6 傷害、每個盧恩多 1。用掉全部盧恩。',
        run: (en, al, h) => en.slice(0, 8).map((u) => ({ u, dmg: 6 + h.res })) },
    ],
  },
  tigergranny: {
    name: '虎姑婆', faith: '魔', hp: 58, color: '#e8923a', role: '偷吃坦克',
    passive: { n: '偷吃', d: '虎姑婆打出的傷害，三分之一吸回自己的生命（餓鬼吸不到）。' },
    talent: { n: '阿婆來了', d: '隊友的線穿過虎姑婆（或穿過她這回合留下的線），虎姑婆嘲諷（這一輪一般敵人都改打她）並得 6 護盾。' },
    onHit: (h, s) => { if (s.u.noStatus) return; const v = Math.floor(s.dmg * (h.leechR || 1 / 3)); if (v > 0) setTimeout(() => apply({ u: h, heal: v }), 120); },
    talentFx: (t) => apply({ u: t, taunt: true, shield: 6 }),
    skills: [
      { name: '虎撲', shape: 'dash', len: 320, melee: true, anim: 's1', desc: '露出老虎尾巴撲過去：第一個敵人受 10 傷害。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 10 })) },
      { name: '敲門借宿', xc: { d: '虎姑婆多得 3 護盾', fx: (res, n, h) => [...res, { u: h, shield: 3 * n }] }, shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '「我是你們的姑婆，開門讓我進去。」圈住的敵人各受 4 傷害並恐懼；圈到幾個敵人，虎姑婆就得幾個 3 護盾。',
        run: (en, al, h) => [...en.map((u) => ({ u, dmg: 4, fear: true })), ...(en.length ? [{ u: h, shield: 3 * en.length }] : [])] },
      { name: '喀滋喀滋', shape: 'tap', max: 3, len: 1, cd: 3, anim: 'ult', desc: '半夜床邊傳來啃花生的聲音：點最多 3 個敵人，各受 12 傷害；生命不到三成的一般敵人直接被吃掉，每吃一個虎姑婆回 10 生命。',
        run: (en, al, h) => en.flatMap((u) => (!u.elite && u.hp < u.maxHp * (h.eatAt || 0.3) ? [{ u, execute: '吃掉' }, { u: h, heal: 10 }] : [{ u, dmg: 12 }])) },
    ],
  },
  cthulhu: {
    name: '克蘇魯', faith: '魔', hp: 50, color: '#3fb8a0', role: '瘋狂侵蝕',
    passive: { n: '不可名狀', d: '克蘇魯每打中敵人一下，疊 1 層瘋狂（頭上顯示「狂」，最多 5 層，整層都在）。瘋狂的敵人每輪開始受「層數」傷害。' },
    talent: { n: '拉萊耶的呼喚', d: '隊友的線穿過克蘇魯（或穿過他這回合留下的線），那條線打到的敵人各疊 1 層瘋狂。' },
    onHit: (h, s) => addMad(s.u, wears(h, 'ex_cthulhu') ? 2 : 1),
    talentFx: (t, c) => { for (const e of c.en) addMad(e, 1); },
    skills: [
      { name: '觸手鞭笞', shape: 'free', len: 800, melee: true, anim: 's1', desc: '觸手一路抽過去：經過的敵人各受 5 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 5 })) },
      { name: '深淵低語', xc: { d: '每個敵人多疊 1 層瘋狂', fx: (res, n) => res.map((s) => (s.mad ? { ...s, mad: s.mad + n } : s)) }, shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '腦中響起聽不懂的低語：圈住的敵人各受 3 傷害、多疊 2 層瘋狂。',
        run: (en) => en.map((u) => ({ u, dmg: 3, mad: 2 })) },
      { name: '從深海甦醒', shape: 'line', len: 600, cd: 3, wide: true, anim: 'ult', desc: '沉睡在拉萊耶的祂醒了（判定特別寬）：直線上的敵人各受 10 傷害，每層瘋狂多 4，然後清掉瘋狂。',
        run: (en) => en.map((u) => ({ u, dmg: 10 + 4 * (u.mad || 0), unmad: true })) },
    ],
  },
  bloodymary: {
    name: '血腥瑪麗', faith: '魔', hp: 42, color: '#e03a5a', role: '鏡中爆發', res: ['呼喚', 3],
    passive: { n: '叫三聲', d: '每輪開始，有人對著鏡子叫她一聲，呼喚 +1（最多 3，頭上顯示「呼」），一整世累積。呼喚滿 3 聲，她的下一招所有傷害加倍，然後重新數。' },
    talent: { n: '鏡像', d: '隊友的線穿過血腥瑪麗（或穿過她這回合留下的線），呼喚 +1，畫線的那位隊友得 5 護盾。' },
    round: (h) => { if (!h.dead) addRes(h, h.callN || 1); },
    post: (h, res) => (h.res >= callAt(h) ? res.map((s) => (s.dmg && s.u.side === 'enemy' && !s.cross ? { ...s, dmg: Math.round(s.dmg * (h.callMul || 2)), called: true } : s)) : res),
    onHit: (h, s) => { if (s.called && h.res) { h.res = 0; float(h, '血腥瑪麗！', '#e03a5a', 22); } },
    talentFx: (t, c) => { addRes(t, 1); apply({ u: c.h, shield: 5 }); },
    skills: [
      { name: '碎鏡片', xc: { d: '呼喚 +1', fx: (res, n, h) => [...res, { u: h, res: n }] }, shape: 'line', len: 560, anim: 's1', desc: '打破鏡子，碎片飛出去：直線上的敵人各受 6 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 6 })) },
      { name: '燭光', shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '關燈、點一根蠟燭：圈住的敵人各受 3 傷害並恐懼。',
        run: (en) => en.map((u) => ({ u, dmg: 3, fear: true })) },
      { name: '鏡中的她', shape: 'tap', max: 3, len: 1, cd: 3, anim: 'ult', desc: '鏡子裡的人對你笑了：點最多 3 個敵人，各受 14 傷害，恐懼中的改受 20。',
        run: (en) => en.map((u) => ({ u, dmg: u.fear ? 20 : 14 })) },
    ],
  },
  // ───── 第四批：神族十位、魔族十位 ─────
  caishen: {
    name: '財神', faith: '神', hp: 46, color: '#ffd040', role: '撒錢爆發', res: ['財氣', 10],
    passive: { n: '招財進寶', d: '財神每打中敵人一下，財氣 +1；每打倒一個敵人，財氣再 +2（最多 10，頭上顯示「財」），一整世累積。天降橫財會用掉全部財氣。' },
    talent: { n: '發紅包', d: '隊友的線穿過財神（或穿過他這回合留下的線），畫線的那位隊友收到紅包：得到「財氣」那麼多的護盾（最少 4）。' },
    onHit: (h) => addRes(h, 1),
    onKill: (h) => addRes(h, 2 + (wears(h, 'ex_caishen') ? 1 : 0)),
    talentFx: (t, c) => apply({ u: c.h, shield: Math.max(4, t.res) }),
    skills: [
      { name: '金錢鏢', xc: { d: '財氣 +1', fx: (res, n, h) => [...res, { u: h, res: n }] }, shape: 'line', len: 600, anim: 's1', desc: '一串銅錢像飛鏢射出去：直線上的敵人各受 6 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 6 })) },
      { name: '元寶砸頂', shape: 'tap', max: 2, len: 1, cd: 1, anim: 's2', desc: '從天上砸下金元寶：點最多 2 個敵人，各受 8 傷害；生命不到一半的改受 12。',
        run: (en) => en.map((u) => ({ u, dmg: u.hp < u.maxHp / 2 ? 12 : 8 })) },
      { name: '天降橫財', shape: 'circle', len: 700, cd: 3, anim: 'ult', spendRes: true, desc: '金幣像下雨一樣落下：圈住的敵人各受 6 傷害、每點財氣多 2；全隊各得「財氣」那麼多的護盾。用掉全部財氣。',
        run: (en, al, h) => [...en.map((u) => ({ u, dmg: 6 + 2 * h.res })), ...(h.res ? heroes.filter((u) => !u.dead).map((u) => ({ u, shield: h.res })) : [])] },
    ],
  },
  zeus: {
    name: '宙斯', faith: '神', hp: 44, color: '#80c8ff', role: '連鎖雷擊',
    passive: { n: '雷霆', d: '宙斯每一招打完，雷電再跳到離最後一個目標最近、這招沒打到的敵人身上，4 傷害。' },
    talent: { n: '眾神之父', d: '隊友的線穿過宙斯（或穿過他這回合留下的線），一道雷劈在那條線打到的第一個敵人身上，8 傷害。' },
    post: (h, res) => {
      const hit = res.filter((s) => s.dmg && s.u.side === 'enemy' && !s.cross).map((s) => s.u);
      if (!hit.length) return res;
      let from = hit[hit.length - 1]; const out = [...res];
      for (let i = 0; i < (h.jumpN || 1) + (wears(h, 'ex_zeus') ? 1 : 0); i++) {
        const t = foes.filter((e) => !e.dead && !hit.includes(e)).sort((a, b) => dist(a, from) - dist(b, from))[0];
        if (!t) break;
        out.push({ u: t, dmg: h.jumpD || 4, chain: true }); hit.push(t); from = t;
      }
      return out;
    },
    talentFx: (t, c) => { const e = c.en[0]; if (e) setTimeout(() => { float(e, '天雷', '#80c8ff', 18); apply({ u: e, dmg: 8, shared: true }); }, 200); },
    skills: [
      { name: '雷霆投擲', xc: { d: '每一下 +2 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'line', len: 640, anim: 's1', desc: '把雷霆當標槍擲出去：直線上的敵人各受 7 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 7 })) },
      { name: '閃電連鎖', shape: 'tap', max: 4, len: 1, cd: 1, anim: 's2', desc: '閃電在敵人之間彈來彈去：點最多 4 個敵人，傷害 4、5、6、7，越後面越痛。',
        run: (en) => en.map((u, i) => ({ u, dmg: 4 + i })) },
      { name: '天罰雷暴', shape: 'circle', len: 700, cd: 3, anim: 'ult', desc: '奧林帕斯降下雷暴：圈住的敵人各受 11 傷害，一般敵人麻痺（下次不能行動）。',
        run: (en) => en.map((u) => ({ u, dmg: 11, sleep: '麻痺' })) },
    ],
  },
  athena: {
    name: '雅典娜', faith: '神', hp: 52, color: '#c0c8e0', role: '盾衛與看穿',
    passive: { n: '智慧女神', d: '雅典娜給隊友的每一層護盾多 3。' },
    talent: { n: '貓頭鷹', d: '隊友的線穿過雅典娜（或穿過她這回合留下的線），貓頭鷹飛出去：那條線打到的敵人現出原形（到下一輪為止，受到每一下攻擊 +3），畫線的那位隊友得 5 護盾。' },
    mod: (h, s) => (s.shield && s.u.side === 'ally' ? { ...s, shield: s.shield + (h.wiseB || 3) + (wears(h, 'ex_athena') ? 3 : 0) } : s),
    talentFx: (t, c) => { for (const e of c.en) if (!e.dead) apply({ u: e, expose: true }); apply({ u: c.h, shield: 5 }); },
    skills: [
      { name: '長槍突刺', shape: 'dash', len: 340, melee: true, anim: 's1', desc: '舉盾衝上去刺第一個敵人 9 傷害，雅典娜自己得 4 護盾。',
        run: (en, al, h) => [...firstEnemy(en).map((u) => ({ u, dmg: 9 })), ...(en.length ? [{ u: h, shield: 4 }] : [])] },
      { name: '神盾陣', shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '舉起神盾，盾上的蛇髮頭像瞪過去：圈住的隊友各得 6 護盾，圈住的敵人各受 3 傷害並恐懼。',
        run: (en, al) => [...al.map((u) => ({ u, shield: 6 })), ...en.map((u) => ({ u, dmg: 3, fear: true }))] },
      { name: '戰神之矛', shape: 'line', len: 620, cd: 3, wide: true, anim: 'ult', desc: '智慧與戰爭的長矛一擲（判定特別寬）：直線上的敵人各受 12 傷害，現出原形或恐懼中的再多 6。',
        run: (en) => en.map((u) => ({ u, dmg: u.exposed || u.fear ? 18 : 12 })) },
    ],
  },
  apollo: {
    name: '阿波羅', faith: '神', hp: 42, color: '#ffb030', role: '日光射手與治療',
    passive: { n: '醫神之父', d: '阿波羅每打中敵人一下，生命比例最低的隊友回 2 生命。' },
    talent: { n: '繆思', d: '隊友的線穿過阿波羅（或穿過他這回合留下的線），畫線的那位隊友回 6 生命，那條線打到的敵人燃燒 1 輪。' },
    onHit: () => { const t = heroes.filter((u) => !u.dead).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; const h = hero(); if (t) setTimeout(() => apply({ u: t, heal: (h.medic || 2) + (wears(h, 'ex_apollo') ? 2 : 0) }), 140); },
    talentFx: (t, c) => { apply({ u: c.h, heal: 6 }); for (const e of c.en) addBurn(e, 1); },
    skills: [
      { name: '太陽神箭', xc: { d: '每一下 +2 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'line', len: 660, anim: 's1', desc: '銀弓射出金色的箭：直線上的敵人各受 6 傷害、燃燒 1 輪。',
        run: (en) => en.map((u) => ({ u, dmg: 6, burn: 1 })) },
      { name: '七弦琴音', shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '彈起七弦琴：圈住的隊友各回 7 生命，圈住的敵人各受 3 傷害。',
        run: (en, al) => [...al.map((u) => ({ u, heal: 7 })), ...en.map((u) => ({ u, dmg: 3 }))] },
      { name: '日輪戰車', shape: 'free', len: 1000, cd: 3, melee: true, anim: 'ult', desc: '駕著太陽馬車衝過天空：經過的敵人各受 9 傷害、燃燒 2 輪；經過的隊友各回 6 生命。',
        run: (en, al) => [...en.map((u) => ({ u, dmg: 9, burn: 2 })), ...al.map((u) => ({ u, heal: 6 }))] },
    ],
  },
  poseidon: {
    name: '波塞頓', faith: '神', hp: 54, color: '#3090e0', role: '浪潮橫掃',
    passive: { n: '大海嘯', d: '波塞頓一招打到的敵人越多越痛：每多一個敵人，每一下 +1。' },
    talent: { n: '撼地者', d: '隊友的線穿過波塞頓（或穿過他這回合留下的線），地面震動：那條線打到的敵人各受 4 傷害。' },
    post: (h, res) => { const n = new Set(res.filter((s) => s.dmg && s.u.side === 'enemy' && !s.cross).map((s) => s.u)).size; const k = (h.waveK || 1) + (wears(h, 'ex_poseidon') ? 1 : 0); return n > 1 ? res.map((s) => (s.dmg && s.u.side === 'enemy' && !s.cross ? { ...s, dmg: s.dmg + k * (n - 1) } : s)) : res; },
    talentFx: (t, c) => { for (const e of c.en) setTimeout(() => apply({ u: e, dmg: 4, shared: true }), 200); },
    skills: [
      { name: '三叉突刺', shape: 'line', len: 420, melee: true, wide: true, anim: 's1', desc: '三叉戟往前一捅（判定特別寬）：直線上的敵人各受 7 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 7 })) },
      { name: '怒濤', xc: { d: '每個敵人多疊 1 層冰霜', fx: (res, n) => res.map((s) => (s.frost ? { ...s, frost: s.frost + n } : s)) }, shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '捲起一圈冰冷的海浪：圈住的敵人各受 4 傷害、冰霜 1 層。',
        run: (en) => en.map((u) => ({ u, dmg: 4, frost: 1 })) },
      { name: '撼地海嘯', shape: 'free', len: 1000, cd: 3, anim: 'ult', desc: '大浪沿著線拍過去：經過的敵人各受 9 傷害，恐懼。',
        run: (en) => en.map((u) => ({ u, dmg: 9, fear: true })) },
    ],
  },
  guanyin: {
    name: '觀音', faith: '神', hp: 44, color: '#a0f0d0', role: '甘露治療',
    passive: { n: '大慈大悲', d: '觀音的治療補滿之後多出來的部分，變成同樣多的護盾。' },
    talent: { n: '楊柳甘露', d: '隊友的線穿過觀音（或穿過她這回合留下的線），觀音灑一滴甘露：畫線的那位隊友回 8 生命。' },
    mod: (h, s) => { if (!s.heal || s.u.side !== 'ally') return s; const over = s.heal - (s.u.maxHp - s.u.hp); return over > 0 ? { ...s, shield: (s.shield || 0) + Math.round(over * (wears(h, 'ex_guanyin') ? 2 : 1)) } : s; },
    talentFx: (t, c) => apply({ u: c.h, heal: 8 }),
    skills: [
      { name: '楊柳淨水', xc: { d: '每位隊友多回 3 生命', fx: (res, n) => res.map((s) => (s.heal ? { ...s, heal: s.heal + 3 * n } : s)) }, shape: 'free', len: 820, anim: 's1', desc: '楊柳枝沾淨瓶的水灑過去：經過的隊友各回 7 生命，經過的敵人各受 4 傷害。',
        run: (en, al) => [...al.map((u) => ({ u, heal: 7 })), ...en.map((u) => ({ u, dmg: 4 }))] },
      { name: '蓮台護身', shape: 'tap', max: 2, any: true, len: 1, cd: 1, anim: 's2', desc: '腳下開出蓮花：點最多 2 個目標，隊友各得 9 護盾，敵人各受 5 傷害並恐懼。',
        run: (en, al) => [...al.map((u) => ({ u, shield: 9 })), ...en.map((u) => ({ u, dmg: 5, fear: true }))] },
      { name: '千手千眼', shape: 'circle', len: 700, cd: 3, anim: 'ult', desc: '千隻手一起伸出來：全隊各回 12 生命；圈住的敵人各受 8 傷害。',
        run: (en) => [...heroes.filter((u) => !u.dead).map((u) => ({ u, heal: 12 })), ...en.map((u) => ({ u, dmg: 8 }))] },
    ],
  },
  ra: {
    name: '拉', faith: '神', hp: 46, color: '#ff7020', role: '晝夜烈日',
    passive: { n: '太陽船', d: '太陽船白天在天上、晚上在冥河。單數輪是白天：拉的每一下 +4。雙數輪是黑夜：拉打中的敵人燃燒 1 輪。' },
    talent: { n: '拉之眼', d: '隊友的線穿過拉（或穿過他這回合留下的線），那條線打到、正在燃燒的敵人各受 6 傷害。' },
    mod: (h, s) => (s.dmg && s.u.side === 'enemy' && run.rnd % 2 === 1 ? { ...s, dmg: s.dmg + (h.dayB || 4) + (wears(h, 'ex_ra') ? 2 : 0) } : s),
    onHit: (h, s) => { if (run.rnd % 2 === 0) addBurn(s.u, 1 + (wears(h, 'ex_ra') ? 1 : 0)); },
    talentFx: (t, c) => { for (const e of c.en) if (e.burn) setTimeout(() => apply({ u: e, dmg: 6, shared: true }), 200); },
    skills: [
      { name: '日輪光束', shape: 'line', len: 620, anim: 's1', desc: '頭上的日輪射出光束：直線上的敵人各受 7 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 7 })) },
      { name: '烈日圓盤', xc: { d: '燃燒多 1 輪', fx: (res, n) => res.map((s) => (s.burn ? { ...s, burn: s.burn + n } : s)) }, shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '把太陽圓盤放到地上：圈住的敵人各受 4 傷害、燃燒 2 輪。',
        run: (en) => en.map((u) => ({ u, dmg: 4, burn: 2 })) },
      { name: '夜航冥河', shape: 'free', len: 1000, cd: 3, anim: 'ult', desc: '太陽船在冥河上開過去：經過的敵人各受 10 傷害，正在燃燒的再多 8。',
        run: (en) => en.map((u) => ({ u, dmg: u.burn ? 18 : 10 })) },
    ],
  },
  isis: {
    name: '伊西斯', faith: '神', hp: 42, color: '#60a0ff', role: '復活與守護',
    passive: { n: '生命之符', d: '伊西斯救回倒下的隊友，回滿生命並得 8 護盾（平常只回一半）。每輪開始，生命比例最低的隊友得 4 護盾。' },
    talent: { n: '展翼', d: '隊友的線穿過伊西斯（或穿過她這回合留下的線），伊西斯張開翅膀：畫線的那位隊友回 5 生命、得 5 護盾。' },
    saveHp: (h, u) => u.maxHp,
    onSave: (h, u) => apply({ u, shield: 8 + (wears(h, 'ex_isis') ? 6 : 0) }),
    round: (h) => { if (h.dead) return; const t = heroes.filter((u) => !u.dead).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; if (t) apply({ u: t, shield: h.wingS || 4 }); },
    talentFx: (t, c) => apply({ u: c.h, heal: 5, shield: 5 }),
    skills: [
      { name: '魔法之言', shape: 'tap', max: 3, any: true, len: 1, anim: 's1', desc: '念出真名的咒語：點最多 3 個目標，敵人各受 5 傷害，隊友各回 5 生命。',
        run: (en, al) => [...en.map((u) => ({ u, dmg: 5 })), ...al.map((u) => ({ u, heal: 5 }))] },
      { name: '翼之庇護', shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '張開翅膀護住大家：圈住的隊友各得 7 護盾，圈住的敵人各受 3 傷害。',
        run: (en, al) => [...al.map((u) => ({ u, shield: 7 })), ...en.map((u) => ({ u, dmg: 3 }))] },
      { name: '重組之術', shape: 'free', len: 1000, cd: 3, anim: 'ult', desc: '當年把歐西里斯一塊一塊拼回來的法術：經過的隊友各回 14 生命，經過的敵人各受 8 傷害。（線經過靈魂照樣能救人）',
        run: (en, al) => [...al.map((u) => ({ u, heal: 14 })), ...en.map((u) => ({ u, dmg: 8 }))] },
    ],
  },
  quetzal: {
    name: '羽蛇神', faith: '神', hp: 46, color: '#40d0a0', role: '穿隊友加成',
    passive: { n: '羽蛇', d: '羽蛇神的線每穿過一位隊友，那位隊友回 4 生命，這一招打敵人的每一下也 +1。' },
    talent: { n: '晨星', d: '隊友的線穿過羽蛇神（或穿過他這回合留下的線），畫線的那位隊友回 5 生命，那條線打到的敵人各受 3 傷害。' },
    post: (h, res) => { const n = new Set(hits.filter((u) => u.side === 'ally' && u !== h && !u.dead)).size; if (!n) return res; const k = n * ((h.featherK || 1) + (wears(h, 'ex_quetzal') ? 1 : 0)); return [...res.map((s) => (s.dmg && s.u.side === 'enemy' && !s.cross ? { ...s, dmg: s.dmg + k } : s)), ...[...new Set(hits.filter((u) => u.side === 'ally' && u !== h && !u.dead))].map((u) => ({ u, heal: 4 }))]; },
    talentFx: (t, c) => { apply({ u: c.h, heal: 5 }); for (const e of c.en) setTimeout(() => apply({ u: e, dmg: 3, shared: true }), 200); },
    skills: [
      { name: '羽蛇盤繞', shape: 'free', len: 900, melee: true, anim: 's1', desc: '長著羽毛的大蛇一路盤過去：經過的敵人各受 5 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 5 })) },
      { name: '風之息', xc: { d: '每個敵人多受 2 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '吹出一陣旋風：圈住的敵人各受 4 傷害並恐懼，圈住的隊友各得 5 護盾。',
        run: (en, al) => [...en.map((u) => ({ u, dmg: 4, fear: true })), ...al.map((u) => ({ u, shield: 5 }))] },
      { name: '金星降臨', shape: 'line', len: 700, cd: 3, wide: true, anim: 'ult', desc: '晨星從天上墜下（判定特別寬）：直線上的敵人各受 13 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 13 })) },
    ],
  },
  maui: {
    name: '瑪烏伊', faith: '神', hp: 52, color: '#d08040', role: '刺青成長', res: ['刺青', 5],
    passive: { n: '半神刺青', d: '瑪烏伊每打倒一個敵人，身上多一個刺青（最多 5，頭上顯示「刺」），一整世累積、不會用掉。每個刺青讓他的每一下 +1。' },
    talent: { n: '魔法魚鉤', d: '隊友的線穿過瑪烏伊（或穿過他這回合留下的線），魚鉤鉤住那條線打到的第一個敵人：6 傷害並恐懼。' },
    onKill: (h) => addRes(h, 1),
    mod: (h, s) => (s.dmg && s.u.side === 'enemy' && !s.cross ? { ...s, dmg: s.dmg + h.res * (h.inkK || 1) + (wears(h, 'ex_maui') ? 2 : 0) } : s),
    talentFx: (t, c) => { const e = c.en[0]; if (e) setTimeout(() => { float(e, '鉤住', '#d08040', 18); apply({ u: e, dmg: 6, fear: true, shared: true }); }, 200); },
    skills: [
      { name: '巨鉤揮擊', shape: 'dash', len: 340, melee: true, anim: 's1', desc: '扛著大魚鉤衝過去揮：第一個敵人受 10 傷害。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 10 })) },
      { name: '套住太陽', shape: 'tap', max: 1, len: 1, cd: 1, anim: 's2', desc: '當年用繩子套住太陽，讓白天變長：點一個敵人，受 4 傷害並被套住（下次不能行動，精英改受 8）。',
        run: (en) => en.map((u) => (u.elite ? { u, dmg: 8 } : { u, dmg: 4, sleep: '被套住' })) },
      { name: '釣起島嶼', shape: 'line', len: 640, cd: 3, wide: true, melee: true, anim: 'ult', desc: '把海底的島嶼釣上來砸過去（判定特別寬）：直線上的敵人各受 12 傷害、每個刺青再多 1。',
        run: (en, al, h) => en.map((u) => ({ u, dmg: 12 + h.res })) },
    ],
  },
  lucifer: {
    name: '路西法', faith: '魔', hp: 50, color: '#c8a0ff', role: '高傲爆發',
    passive: { n: '傲慢', d: '路西法生命在八成以上時，每一下 +4。' },
    talent: { n: '晨星墮落', d: '隊友的線穿過路西法（或穿過他這回合留下的線），黑色羽毛落下：那條線打到的敵人各受 4 傷害並恐懼。' },
    mod: (h, s) => (s.dmg && s.u.side === 'enemy' && h.hp >= h.maxHp * (h.prideAt || 0.8) ? { ...s, dmg: s.dmg + (h.prideB || 4) + (wears(h, 'ex_lucifer') ? 3 : 0) } : s),
    talentFx: (t, c) => { for (const e of c.en) setTimeout(() => apply({ u: e, dmg: 4, fear: true, shared: true }), 200); },
    skills: [
      { name: '墮天劍', shape: 'dash', len: 340, melee: true, anim: 's1', desc: '六翼一振衝過去：第一個敵人受 10 傷害。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 10 })) },
      { name: '黑羽護身', shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '黑色翅膀包住自己：路西法得 8 護盾，圈住的其他隊友各得 5 護盾，圈住的敵人各受 3 傷害。',
        run: (en, al, h) => [{ u: h, shield: 8 }, ...al.filter((u) => u !== h).map((u) => ({ u, shield: 5 })), ...en.map((u) => ({ u, dmg: 3 }))] },
      { name: '天墜', shape: 'line', len: 640, cd: 3, wide: true, anim: 'ult', desc: '從天上墜落的那一刻（判定特別寬）：直線上的敵人各受 14 傷害並恐懼。',
        run: (en) => en.map((u) => ({ u, dmg: 14, fear: true })) },
    ],
  },
  beelzebub: {
    name: '別西卜', faith: '魔', hp: 48, color: '#a0b040', role: '蠅群消耗',
    passive: { n: '蒼蠅王', d: '每輪開始，蒼蠅飛向生命最少的 3 個敵人，各咬 2 傷害。別西卜每打倒一個敵人回 6 生命。' },
    talent: { n: '群蠅', d: '隊友的線穿過別西卜（或穿過他這回合留下的線），一群蒼蠅跟著那條線：打到的敵人各受 3 傷害。' },
    round: (h) => { if (h.dead) return; for (const e of foes.filter((x) => !x.dead).sort((a, b) => a.hp - b.hp).slice(0, h.flyN || 3)) { tickDmg(e, (h.flyD || 2) + (wears(h, 'ex_beelzebub') ? 1 : 0), '#a0b040'); fxPush({ type: 'burst', x: e.x, y: e.y - 46, color: '#a0b040', dur: 400, seed: 1 }); } },
    onKill: (h) => setTimeout(() => apply({ u: h, heal: h.eatH || 6 }), 150),
    talentFx: (t, c) => { for (const e of c.en) setTimeout(() => apply({ u: e, dmg: 3, shared: true }), 200); },
    skills: [
      { name: '蠅群撲面', shape: 'free', len: 820, anim: 's1', desc: '黑壓壓的蒼蠅沿著線飛過去：經過的敵人各受 5 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 5 })) },
      { name: '腐敗瘴氣', xc: { d: '每個敵人多受 2 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '噴出腐爛的臭氣：圈住的敵人各受 4 傷害並恐懼。',
        run: (en) => en.map((u) => ({ u, dmg: 4, fear: true })) },
      { name: '暴食', shape: 'tap', max: 3, len: 1, cd: 3, anim: 'ult', desc: '什麼都吃得下：點最多 3 個敵人，各受 12 傷害；生命不到兩成的一般敵人直接被吃掉，每吃一個回 8 生命。',
        run: (en, al, h) => en.flatMap((u) => (!u.elite && u.hp < u.maxHp * (h.gulpAt || 0.2) ? [{ u, execute: '吃掉' }, { u: h, heal: 8 }] : [{ u, dmg: 12 }])) },
    ],
  },
  cerberus: {
    name: '刻耳柏洛斯', faith: '魔', hp: 58, color: '#d04020', role: '三頭坦克',
    passive: { n: '三顆頭', d: '刻耳柏洛斯每一招打完，另外兩顆頭各再咬那招的第一個敵人 2 傷害。' },
    talent: { n: '看門犬', d: '隊友的線穿過刻耳柏洛斯（或穿過他這回合留下的線），他擋到門口：嘲諷（這一輪一般敵人都改打他）並得 6 護盾。' },
    post: (h, res) => { const u = (res.find((s) => s.dmg && s.u.side === 'enemy' && !s.cross) || {}).u; const d = (h.biteD || 2) + (wears(h, 'ex_cerberus') ? 2 : 0); return u ? [...res, { u, dmg: d, clone: true }, { u, dmg: d, clone: true }] : res; },
    talentFx: (t) => apply({ u: t, taunt: true, shield: 6 }),
    skills: [
      { name: '三頭撕咬', shape: 'dash', len: 320, melee: true, anim: 's1', desc: '撲上去咬第一個敵人 9 傷害。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 9 })) },
      { name: '地獄吠叫', shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '三顆頭一起吠：刻耳柏洛斯嘲諷並得 6 護盾，圈住的敵人各受 3 傷害並恐懼。',
        run: (en, al, h) => [...en.map((u) => ({ u, dmg: 3, fear: true })), { u: h, taunt: true, shield: 6 }] },
      { name: '冥火吐息', shape: 'line', len: 560, cd: 3, wide: true, anim: 'ult', desc: '三顆頭一起噴出冥府之火（判定特別寬）：直線上的敵人各受 10 傷害、燃燒 2 輪。',
        run: (en) => en.map((u) => ({ u, dmg: 10, burn: 2 })) },
    ],
  },
  lilith: {
    name: '莉莉絲', faith: '魔', hp: 42, color: '#d04090', role: '恐懼吸血',
    passive: { n: '夜之魔女', d: '莉莉絲打中恐懼中的敵人，那一下傷害的一半吸回自己的生命。' },
    talent: { n: '夜梟', d: '隊友的線穿過莉莉絲（或穿過她這回合留下的線），夜梟飛過去：那條線打到的敵人全部恐懼，畫線的那位隊友回 4 生命。' },
    onHit: (h, s) => { if (!s.u.fear || s.u.noStatus) return; const v = Math.floor(s.dmg * (h.drainR || 0.5)); if (v > 0) setTimeout(() => apply({ u: h, heal: v }), 120); },
    talentFx: (t, c) => { for (const e of c.en) apply({ u: e, fear: true }); apply({ u: c.h, heal: 4 }); },
    skills: [
      { name: '夜爪', shape: 'dash', len: 320, melee: true, anim: 's1', desc: '化成影子撲過去：第一個敵人受 8 傷害並恐懼。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 8, fear: true })) },
      { name: '魅惑之吻', shape: 'tap', max: 1, len: 1, cd: 1, anim: 's2', desc: '送一個飛吻：點一個敵人，受 5 傷害、被迷住（下次行動改打自己的同伴）。',
        run: (en) => en.map((u) => ({ u, dmg: 5, confuse: true })) },
      { name: '永夜降臨', shape: 'circle', len: 700, cd: 3, anim: 'ult', desc: '天一下子黑了：圈住的敵人各受 8 傷害並恐懼；本來就恐懼的改受 15。',
        run: (en) => en.map((u) => ({ u, dmg: u.fear ? 15 : 8, fear: true })) },
    ],
  },
  loki: {
    name: '洛基', faith: '魔', hp: 42, color: '#40c060', role: '惡作劇錯亂',
    passive: { n: '惡作劇', d: '每輪開始，洛基對離他最近的一般敵人惡作劇：那個敵人錯亂（下次行動改打自己的同伴）。' },
    talent: { n: '變形', d: '隊友的線穿過洛基（或穿過他這回合留下的線），洛基變成畫線的那位隊友的樣子替他擋：那位隊友得 7 護盾。' },
    round: (h) => { if (h.dead) return; const near = foes.filter((e) => !e.dead && !e.elite).sort((a, b) => dist(a, h) - dist(b, h)).slice(0, h.trickN || 1); for (const e of near) { e.confused = true; float(e, '惡作劇', '#40c060', 18); } },
    talentFx: (t, c) => apply({ u: c.h, shield: 7 }),
    skills: [
      { name: '雙面匕首', shape: 'dash', len: 320, melee: true, anim: 's1', desc: '笑著衝過去捅一刀：第一個敵人受 8 傷害，錯亂中的改受 13。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: u.confused ? 13 : 8 })) },
      { name: '幻象', shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '放出一堆假的洛基：圈住的敵人各受 4 傷害並恐懼。',
        run: (en) => en.map((u) => ({ u, dmg: 4, fear: true })) },
      { name: '諸神黃昏', shape: 'free', len: 1000, cd: 3, anim: 'ult', desc: '世界末日的火沿著線燒過去：經過的敵人各受 9 傷害；錯亂中的再多 9。',
        run: (en) => en.map((u) => ({ u, dmg: u.confused ? 18 : 9 })) },
    ],
  },
  daji: {
    name: '妲己', faith: '魔', hp: 40, color: '#ff70b0', role: '狐尾魅惑', res: ['狐尾', 9],
    passive: { n: '九尾', d: '妲己每打中敵人一下，狐尾 +1（最多 9，頭上顯示「狐」），一整世累積。傾國傾城會用掉全部狐尾，狐尾 6 條以上時圈住的敵人全部被迷住。' },
    talent: { n: '酒池', d: '隊友的線穿過妲己（或穿過她這回合留下的線），畫線的那位隊友回 6 生命，妲己的狐尾 +1。' },
    onHit: (h) => addRes(h, 1 + (wears(h, 'ex_daji') ? 1 : 0)),
    talentFx: (t, c) => { apply({ u: c.h, heal: 6 }); addRes(t, 1); },
    skills: [
      { name: '狐火', xc: { d: '狐尾 +1', fx: (res, n, h) => [...res, { u: h, res: n }] }, shape: 'line', len: 600, anim: 's1', desc: '吐出一團粉紅色的狐火：直線上的敵人各受 6 傷害、燃燒 1 輪。',
        run: (en) => en.map((u) => ({ u, dmg: 6, burn: 1 })) },
      { name: '媚眼', shape: 'tap', max: 2, len: 1, cd: 1, anim: 's2', desc: '回頭一笑：點最多 2 個敵人，各受 5 傷害並恐懼。',
        run: (en) => en.map((u) => ({ u, dmg: 5, fear: true })) },
      { name: '傾國傾城', shape: 'circle', len: 700, cd: 3, anim: 'ult', spendRes: true, desc: '九條尾巴一起張開：圈住的敵人各受 6 傷害、每條狐尾多 1；狐尾 6 條以上，圈住的敵人全部被迷住（下次行動改打自己的同伴）。用掉全部狐尾。',
        run: (en, al, h) => en.map((u) => ({ u, dmg: 6 + h.res, confuse: h.res >= (h.charmAt || 6) })) },
    ],
  },
  babayaga: {
    name: '巴巴雅嘎', faith: '魔', hp: 48, color: '#a08060', role: '雞腳小屋',
    passive: { n: '雞腳小屋', d: '長著雞腳的小屋跟在後面：每輪開始，小屋踢離巴巴雅嘎最近的敵人一腳，5 傷害。' },
    talent: { n: '骷髏燈', d: '隊友的線穿過巴巴雅嘎（或穿過她這回合留下的線），籬笆上的骷髏燈亮了：那條線打到的敵人全部恐懼並燃燒 1 輪。' },
    round: (h) => { if (h.dead) return; const e = foes.filter((x) => !x.dead).sort((a, b) => dist(a, h) - dist(b, h))[0]; if (e) { float(e, '小屋踢你', '#a08060', 18); tickDmg(e, (h.kickD || 5) + (wears(h, 'ex_babayaga') ? 3 : 0), '#a08060'); fxPush({ type: 'burst', x: e.x, y: e.y - 46, color: '#a08060', dur: 400, seed: 3 }); } },
    talentFx: (t, c) => { for (const e of c.en) { apply({ u: e, fear: true }); addBurn(e, 1); } },
    skills: [
      { name: '石臼飛行', shape: 'free', len: 900, melee: true, anim: 's1', desc: '坐在石臼裡、拿杵划著飛過去：經過的敵人各受 5 傷害。',
        run: (en) => en.map((u) => ({ u, dmg: 5 })) },
      { name: '魔女湯鍋', shape: 'tap', max: 2, any: true, len: 1, cd: 1, anim: 's2', desc: '舀一勺鍋裡的湯：點最多 2 個目標，隊友各回 8 生命，敵人各受 6 傷害、燃燒 1 輪。',
        run: (en, al) => [...al.map((u) => ({ u, heal: 8 })), ...en.map((u) => ({ u, dmg: 6, burn: 1 }))] },
      { name: '黑森林', shape: 'circle', len: 700, cd: 3, anim: 'ult', desc: '把敵人關進黑森林：圈住的敵人各受 10 傷害、多疊 3 層迷途。',
        run: (en) => en.map((u) => ({ u, dmg: 10, lost: 3 })) },
    ],
  },
  mosinaa: {
    name: '魔神仔', faith: '魔', hp: 44, color: '#70a040', role: '牽走',
    passive: { n: '牽去山裡', d: '魔神仔打中迷途 3 層以上的一般敵人，打完把他牽去山裡（直接帶走）。紅衣小女孩、巴巴雅嘎疊的迷途也算。' },
    talent: { n: '請你吃好料', d: '隊友的線穿過魔神仔（或穿過他這回合留下的線），他請那條線打到的敵人吃「雞腿」（其實是蚱蜢）：各疊 1 層迷途、受 3 傷害。' },
    onHit: (h, s) => { const u = s.u; setTimeout(() => { if (!u.dead && !u.elite && (u.lost || 0) >= (h.takeAt || 3) - (wears(h, 'ex_mosinaa') ? 1 : 0)) apply({ u, execute: '牽走' }); }, 260); },
    talentFx: (t, c) => { for (const e of c.en) { addLost(e, 1); setTimeout(() => apply({ u: e, dmg: 3, shared: true }), 200); } },
    skills: [
      { name: '草叢拉腳', shape: 'dash', len: 320, melee: true, anim: 's1', desc: '從草叢裡伸手拉腳：第一個敵人受 7 傷害、多疊 1 層迷途。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 7, lost: 1 })) },
      { name: '山中起霧', xc: { d: '每個敵人多疊 1 層迷途', fx: (res, n) => res.map((s) => (s.lost ? { ...s, lost: s.lost + n } : s)) }, shape: 'circle', len: 700, cd: 1, anim: 's2', desc: '山裡突然起霧：圈住的敵人各受 3 傷害、多疊 2 層迷途。',
        run: (en) => en.map((u) => ({ u, dmg: 3, lost: 2 })) },
      { name: '神隱', shape: 'tap', max: 3, len: 1, cd: 3, anim: 'ult', desc: '小孩子在山裡不見了：點最多 3 個敵人，各受 9 傷害、多疊 2 層迷途。',
        run: (en) => en.map((u) => ({ u, dmg: 9, lost: 2 })) },
    ],
  },
  kappa: {
    name: '河童', faith: '魔', hp: 50, color: '#40b0a0', role: '碟水蓄力', res: ['碟水', 3],
    passive: { n: '頭上的碟子', d: '每輪開始碟水 +1（最多 3，頭上顯示「碟」），一整世累積。碟水滿的時候，河童每一下 +3。拔尻子玉會用掉全部碟水。' },
    talent: { n: '小黃瓜', d: '隊友的線穿過河童（或穿過他這回合留下的線），河童分一根小黃瓜：畫線的那位隊友回 6 生命，碟水 +1。' },
    round: (h) => { if (!h.dead) addRes(h, 1 + (wears(h, 'ex_kappa') ? 1 : 0)); },
    mod: (h, s) => (s.dmg && s.u.side === 'enemy' && h.res >= (h.cap || 3) ? { ...s, dmg: s.dmg + (h.dishB || 3) } : s),
    talentFx: (t, c) => { apply({ u: c.h, heal: 6 }); addRes(t, 1); },
    skills: [
      { name: '相撲衝撞', shape: 'dash', len: 320, melee: true, anim: 's1', desc: '來比相撲！撞向第一個敵人 9 傷害。',
        run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 9 })) },
      { name: '拖下水', shape: 'tap', max: 2, len: 1, cd: 1, anim: 's2', desc: '把敵人拖進河裡：點最多 2 個敵人，各受 5 傷害、冰霜 2 層。',
        run: (en) => en.map((u) => ({ u, dmg: 5, frost: 2 })) },
      { name: '拔尻子玉', shape: 'dash', len: 360, cd: 3, melee: true, anim: 'ult', spendRes: true, desc: '傳說中河童會從人身上拔走的珠子：衝向第一個敵人，16 傷害、每點碟水多 4；生命不到三成的一般敵人直接拔走。用掉全部碟水。',
        run: (en, al, h) => firstEnemy(en).map((u) => (!u.elite && u.hp < u.maxHp * 0.3 ? { u, execute: '拔走' } : { u, dmg: 16 + 4 * h.res })) },
    ],
  },
  llorona: {
    name: '拉洛羅納', faith: '魔', hp: 42, color: '#90b0e8', role: '哭聲恐懼',
    passive: { n: '哭泣的女人', d: '拉洛羅納打中恐懼中的敵人，每一下 +5。' },
    talent: { n: '我的孩子', d: '隊友的線穿過拉洛羅納（或穿過她這回合留下的線），河邊傳來哭聲：那條線打到的敵人全部恐懼，畫線的那位隊友得 5 護盾。' },
    mod: (h, s) => (s.dmg && s.u.side === 'enemy' && s.u.fear ? { ...s, dmg: s.dmg + (h.wailB || 5) + (wears(h, 'ex_llorona') ? 3 : 0) } : s),
    talentFx: (t, c) => { for (const e of c.en) apply({ u: e, fear: true }); apply({ u: c.h, shield: 5 }); },
    skills: [
      { name: '哭喊', xc: { d: '每一下 +2 傷害', fx: (res, n) => res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + 2 * n } : s)) }, shape: 'line', len: 600, anim: 's1', desc: '一聲淒厲的哭喊：直線上的敵人各受 4 傷害並恐懼。',
        run: (en) => en.map((u) => ({ u, dmg: 4, fear: true })) },
      { name: '河中之手', shape: 'tap', max: 2, len: 1, cd: 1, anim: 's2', desc: '冰冷的手從水裡伸出來：點最多 2 個敵人，各受 6 傷害、冰霜 1 層。',
        run: (en) => en.map((u) => ({ u, dmg: 6, frost: 1 })) },
      { name: '溺水', shape: 'circle', len: 700, cd: 3, anim: 'ult', desc: '河水漫上來：圈住的敵人各受 9 傷害；恐懼中的一般敵人直接凍住（下次不能行動）。',
        run: (en) => en.map((u) => ({ u, dmg: 9, freeze: !!u.fear && !u.elite })) },
    ],
  },
};
// ───── 升級成長 ─────
// Lv1 第一招＋被動、Lv2 第二招、Lv3 大招、Lv4 天賦、Lv7 第四招；Lv3/6/8 強化二選一（選了永久生效）
// 強化欄位：setup(h) 開打時改自己（招式已經複製一份，可以直接改）、mod(h, s, i) 改自己第 i 招打出的每一下、
// aura(s) 改全隊任何人打出的每一下、round(h) 每輪開始、talent(t, c) 天賦多做的事
const SKILL_LV = [1, 2, 3, 7], TALENT_LV = 4, PICK_LV = [3, 6, 8];
const atSk = (i, f) => (h, s, k) => (k === i ? f(s, h) : s);
const plus = (i, n) => atSk(i, (s) => (s.dmg && s.u.side === 'enemy' ? { ...s, dmg: s.dmg + n } : s));
const skSet = (i, f) => (h) => f(h.skills[i]);
const cdDown = (i) => skSet(i, (sk) => { sk.cd = Math.max(0, sk.cd - 1); });
const GROWTH = {
  guangong: {
    sk: { name: '水淹七軍', shape: 'circle', len: 700, cd: 2, anim: 's1', fx: 1, desc: '引漢水淹于禁七軍：圈住的敵人各受 6 傷害並恐懼（下次攻擊減半），圈到幾個敵人，氣勢就加幾點。',
      run: (en, al, h) => [...en.map((u) => ({ u, dmg: 6, fear: true })), ...(en.length ? [{ u: h, res: en.length }] : [])] },
    3: [{ n: '單刀赴會', d: '青龍突刺每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '拖刀計', d: '每輪開始，氣勢 +1。', round: (h) => addRes(h, 1) }],
    6: [{ n: '千里走單騎', d: '過關斬將的墨水 +30%。', setup: skSet(1, (sk) => { sk.len = Math.round(sk.len * 1.3); }) },
        { n: '刮骨療毒', d: '每輪開始，關公回 4 生命。', round: (h) => apply({ u: h, heal: 4 }) }],
    8: [{ n: '武聖', d: '偃月斬每點氣勢多 6 傷害（原本 4）。', mod: atSk(2, (s, h) => (s.dmg ? { ...s, dmg: s.dmg + 2 * h.res } : s)) },
        { n: '赤兔馬', d: '氣勢上限變成 8。', setup: (h) => { h.cap = 8; } }],
  },
  yuelao: {
    sk: { name: '姻緣結', shape: 'circle', len: 700, cd: 2, anim: 'cast', fx: 1, desc: '韋固在定婚店遇見月下老人：圈住的敵人綁紅線，各受 4 傷害；已經綁紅線的改受 10。',
      run: (en) => en.map((u) => ({ u, dmg: u.red ? 10 : 4, red: true })) },
    3: [{ n: '赤繩子', d: '赤繩牽緣經過的隊友多回 4 生命。', mod: atSk(0, (s) => (s.heal ? { ...s, heal: s.heal + 4 } : s)) },
        { n: '月下翻書', d: '每輪開始，隨機一個敵人綁上紅線。', round: () => { const e = pick(foes.filter((x) => !x.dead && !x.noStatus)); if (e) { e.red = true; float(e, '紅線', '#ff5c8d', 18); } } }],
    6: [{ n: '天下有情人', d: '千里一線可以點 5 個目標。', setup: skSet(1, (sk) => { sk.max = 5; }) },
        { n: '姻緣簿', d: '亂點鴛鴦冷卻少 1 輪。', setup: cdDown(2) }],
    8: [{ n: '月老祠', d: '月老打綁紅線的敵人，每一下 +3 傷害。', mod: (h, s) => (s.dmg && s.u.side === 'enemy' && s.u.red ? { ...s, dmg: s.dmg + 3 } : s) },
        { n: '月下牽緣', d: '天賦發動時，全隊各得 5 護盾。', talent: () => { for (const u of heroes) if (!u.dead) apply({ u, shield: 5 }); } }],
  },
  yukionna: {
    sk: { name: '寒冰吐息', shape: 'dash', len: 320, cd: 2, melee: true, anim: 's1', fx: 0, desc: '像小泉八雲故事裡吹向茂作那樣：衝到第一個敵人面前吹一口白氣，12 傷害、冰霜 2 層。',
      run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 12, frost: 2 })) },
    3: [{ n: '碎冰', d: '冰柱打凍住的敵人改成 22 傷害（原本 16）。', mod: atSk(0, (s) => (s.thaw ? { ...s, dmg: s.dmg + 6 } : s)) },
        { n: '細雪', d: '暴風雪的墨水 +40%。', setup: skSet(1, (sk) => { sk.len = Math.round(sk.len * 1.4); }) }],
    6: [{ n: '永凍', d: '雪女打凍住的敵人，每一下 +4 傷害。', mod: (h, s) => (s.dmg && s.u.frozen ? { ...s, dmg: s.dmg + 4 } : s) },
        { n: '霜衣', d: '每輪開始，雪女得 6 護盾。', round: (h) => apply({ u: h, shield: 6 }) }],
    8: [{ n: '雪夜重逢', d: '雪夜冰封冷卻少 1 輪。', setup: cdDown(2) },
        { n: '巳之吉的誓言', d: '凍住的敵人受到任何隊友的攻擊，每一下 +3。', aura: (s) => (s.dmg && s.u.side === 'enemy' && s.u.frozen ? { ...s, dmg: s.dmg + 3 } : s) }],
  },
  brigid: {
    sk: { name: '聖泉淨化', shape: 'circle', len: 700, cd: 2, anim: 's1', fx: 1, desc: '基爾代爾聖井的水：圈住的隊友各回 8 生命；圈住燃燒中的敵人立刻燒完，受「剩下輪數 ×4」傷害，其他敵人受 2。',
      run: (en, al) => [...al.map((u) => ({ u, heal: 8 })), ...en.map((u) => (u.burn ? { u, dmg: 4 * u.burn, unburn: true } : { u, dmg: 2 }))] },
    3: [{ n: '聖火不滅', d: '燃燒每輪造成 5 傷害（原本 3），全隊都算。', setup: () => { run.burnDmg = 5; } },
        { n: '鐵砧', d: '鍛鐵之盾的護盾 +4。', mod: atSk(1, (s) => (s.shield ? { ...s, shield: s.shield + 4 } : s)) }],
    6: [{ n: '詩人的守護', d: '火之聖詩可以點 4 個目標。', setup: skSet(2, (sk) => { sk.max = 4; }) },
        { n: '火鍛', d: '永恆之火的加成變成 +7（原本 +4）。', mod: (h, s) => (s.dmg && s.u.burn ? { ...s, dmg: s.dmg + 3 } : s) }],
    8: [{ n: '聖布麗姬斗篷', d: '每輪開始，全隊各得 3 護盾。', round: () => { for (const u of heroes) if (!u.dead) apply({ u, shield: 3 }); } },
        { n: '三相合一', d: '聖火之路每一下 +2 傷害、燃燒多 1 輪。', mod: atSk(0, (s) => (s.dmg ? { ...s, dmg: s.dmg + 2, burn: (s.burn || 0) + 1 } : s)) }],
  },
  tudigong: {
    sk: { name: '招財進寶', shape: 'tap', max: 3, any: true, len: 1, cd: 2, anim: 's1', fx: 1, desc: '土地婆出來幫忙：點最多 3 個目標，隊友回 8 生命、敵人受 6 傷害，每點一個元寶 +1。',
      run: (en, al, h) => [...al.map((u) => ({ u, heal: 8 })), ...en.map((u) => ({ u, dmg: 6 })), ...(en.length + al.length ? [{ u: h, res: en.length + al.length }] : [])] },
    3: [{ n: '財神庇佑', d: '元寶上限變成 8。', setup: (h) => { h.cap = 8; } },
        { n: '龍頭拐杖', d: '金光巡境每一下 +2 傷害。', mod: plus(0, 2) }],
    6: [{ n: '虎爺出巡', d: '天賦的虎爺咬 14 傷害（原本 8）。', talent: (t, c) => { const e = c.en[0]; if (e) setTimeout(() => apply({ u: e, dmg: 6, shared: true }), 320); } },
        { n: '安民', d: '福德庇護的護盾 +4。', mod: atSk(1, (s) => (s.shield ? { ...s, shield: s.shield + 4 } : s)) }],
    8: [{ n: '福德正神', d: '土地神威每個元寶多 5 傷害（原本 3）。', mod: atSk(2, (s, h) => (s.dmg ? { ...s, dmg: s.dmg + 2 * h.res } : s)) },
        { n: '地基主', d: '每輪開始，元寶 +1。', round: (h) => addRes(h, 1) }],
  },
  hermes: {
    sk: { name: '七弦催眠', shape: 'circle', len: 700, cd: 2, anim: 's1', fx: 1, desc: '用龜殼做的七弦琴彈一曲：圈住的敵人各受 3 傷害並睡著（下次不能行動）；精英和魔王不會睡著。',
      run: (en) => en.map((u) => ({ u, dmg: 3, sleep: true })) },
    3: [{ n: '飛毛腿', d: '墨水再多 20%（變成多 60%）。', setup: (h) => { h.ink = 1.6; } },
        { n: '傳令', d: '疾風神行同一個敵人每多穿一次 +3（原本 +2）。', setup: skSet(0, (sk) => { sk.run = (en) => { const n = new Map(); return en.map((u) => { const k = n.get(u) || 0; n.set(u, k + 1); return { u, dmg: 4 + 3 * k }; }); }; }) }],
    6: [{ n: '商旅之神', d: '神偷突襲冷卻少 1 輪。', setup: cdDown(1) },
        { n: '冥河引路', d: '引魂者帶走生命不到三成的敵人（原本兩成）。', talent: (t, c) => { for (const e of c.en) if (!e.dead && !e.elite && e.hp <= e.maxHp * 0.3) apply({ u: e, execute: '引魂' }); } }],
    8: [{ n: '斬首', d: '疾影連斬每關 12 傷害（原本 9）。', mod: plus(2, 3) },
        { n: '神盾', d: '赫爾墨斯每打中一個敵人，自己得 2 護盾。', setup: (h) => { const o = h.onHit; h.onHit = (x, s) => { if (o) o(x, s); x.shield += 2; }; } }],
  },
  dagda: {
    sk: { name: '悲鳴琴音', shape: 'circle', len: 700, cd: 2, anim: 's1', fx: 1, desc: '達格達的豎琴能叫季節輪轉：圈住的隊友各得 8 護盾，圈住的敵人各受 5 傷害並恐懼。',
      run: (en, al) => [...al.map((u) => ({ u, shield: 8 })), ...en.map((u) => ({ u, dmg: 5, fear: true }))] },
    3: [{ n: '大鍋盛宴', d: '豐收之歌每位隊友多回 4 生命。', mod: atSk(1, (s) => (s.heal ? { ...s, heal: s.heal + 4 } : s)) },
        { n: '好胃口', d: '飽足上限變成 30。', setup: (h) => { h.cap = 30; } }],
    6: [{ n: '豐饒不竭', d: '豐饒之鍋的天賦回 14 生命（原本 8）。', talent: (t, c) => apply({ u: c.h, heal: 6 }) },
        { n: '生之一端', d: '生死一擊打倒敵人時，全隊回 14 生命（原本 8）。', mod: atSk(2, (s) => (s.killHeal ? { ...s, killHeal: 14 } : s)) }],
    8: [{ n: '眾神之父', d: '生死一擊冷卻少 1 輪。', setup: cdDown(2) },
        { n: '神之大鍋', d: '每輪開始，達格達回 5 生命（滿的部分變飽足）。', round: (h) => apply({ u: h, heal: 5 }) }],
  },
  hanako: {
    sk: { name: '隔間囚禁', shape: 'tap', max: 1, len: 1, cd: 2, anim: 's2', fx: 1, desc: '點一個敵人，把他關進三樓第三間廁所：10 傷害，下次不能行動；精英和魔王關不住，改受 16。',
      run: (en) => en.map((u) => (u.elite ? { u, dmg: 16 } : { u, dmg: 10, sleep: '被關住' })) },
    3: [{ n: '拖進馬桶', d: '敲滿三次那一下多 18 傷害（原本 12）。', setup: (h) => { h.pullDmg = 18; } },
        { n: '四聲', d: '叩門三響可以點 4 個敵人。', setup: skSet(0, (sk) => { sk.max = 4; }) }],
    6: [{ n: '沖水聲', d: '天賦發動時，那條線打到的敵人各再受 4 傷害。', talent: (t, c) => { for (const e of c.en) setTimeout(() => apply({ u: e, dmg: 4, shared: true }), 300); } },
        { n: '門後的手', d: '花子打恐懼中的敵人，每一下 +3。', mod: (h, s) => (s.dmg && s.u.fear ? { ...s, dmg: s.dmg + 3 } : s) }],
    8: [{ n: '第二聲就開門', d: '敲門只要 2 次就把敵人拉進隔間。', setup: (h) => { h.cap = 2; } },
        { n: '紅色或藍色', d: '血色紅裙冷卻少 1 輪。', setup: cdDown(2) }],
  },
  anubis: {
    sk: { name: '秤心審判', shape: 'tap', max: 1, len: 1, cd: 2, anim: 's2', fx: 1, desc: '把敵人的心放上天秤和瑪特的羽毛比：10 傷害；他的生命比例比阿努比斯低，再多 10，阿努比斯回 6 生命。',
      run: (en, al, h) => en.flatMap((u) => (u.hp / u.maxHp < h.hp / h.maxHp ? [{ u, dmg: 20 }, { u: h, heal: 6 }] : [{ u, dmg: 10 }])) },
    3: [{ n: '瑪特的羽毛', d: '天秤加成變成七成（原本五成）。', setup: (h) => { h.scale = 1.7; } },
        { n: '胡狼之牙', d: '胡狼突擊每一下 +4 傷害。', mod: plus(0, 4) }],
    6: [{ n: '防腐師', d: '木乃伊包紮的護盾變成 14（原本 8）。', talent: (t, c) => apply({ u: c.h, shield: 6 }) },
        { n: '法老之怒', d: '冥界詛咒冷卻少 1 輪。', setup: cdDown(1) }],
    8: [{ n: '阿米特的胃口', d: '靈魂吞噬對生命不到四成的敵人就能吞掉，吞掉回 16 生命。', setup: skSet(2, (sk) => { sk.run = (en, al, h) => firstEnemy(en).flatMap((u) => (!u.elite && u.hp < u.maxHp * 0.4 ? [{ u, execute: '吞掉' }, { u: h, heal: 16 }] : [{ u, dmg: 20 }])); }) },
        { n: '死者之書', d: '每輪開始，阿努比斯得 6 護盾。', round: (h) => apply({ u: h, shield: 6 }) }],
  },
  hachi: {
    sk: { name: '七日之咒', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '被她看上的人，七天內一定會被帶走：圈住的敵人各受 3 傷害並被標記；已經被標記的改受 10。',
      run: (en) => en.map((u) => ({ u, dmg: u.mark ? 10 : 3 })) },
    3: [{ n: '盯上了', d: '被標記的敵人受到每一下攻擊 +3（原本 +2），誰打都算。', setup: () => { run.markDmg = 3; } },
        { n: '波波波波', d: '波波怪聲打恐懼中的敵人，每一下 +4。', mod: atSk(0, (s) => (s.dmg && s.u.fear ? { ...s, dmg: s.dmg + 4 } : s)) }],
    6: [{ n: '窗外的帽子', d: '致命凝視可以盯 3 個敵人。', setup: skSet(2, (sk) => { sk.max = 3; }) },
        { n: '八尺之高', d: '白影籠罩的護盾 +4。', mod: atSk(1, (s) => (s.shield ? { ...s, shield: s.shield + 4 } : s)) }],
    8: [{ n: '地藏也擋不住', d: '致命凝視冷卻少 1 輪。', setup: cdDown(2) },
        { n: '村口的聲音', d: '每輪開始，隨機一個敵人被標記並恐懼。', round: () => { const e = pick(foes.filter((x) => !x.dead)); if (e) { e.mark = true; e.fear = true; float(e, '波…', '#e8e8ff', 18); } } }],
  },
  medusa: {
    sk: { name: '生死之血', shape: 'tap', max: 2, any: true, len: 1, cd: 2, anim: 's1', fx: 0, desc: '右邊血管的血救人、左邊的血殺人：點最多 2 個目標，隊友回 10 生命，敵人受 8 傷害。',
      run: (en, al) => [...al.map((u) => ({ u, heal: 10 })), ...en.map((u) => ({ u, dmg: 8 }))] },
    3: [{ n: '粉碎', d: '石像崩碎打碎石像改成 28 傷害（原本 20）。', mod: atSk(2, (s) => (s.unstun ? { ...s, dmg: s.dmg + 8 } : s)) },
        { n: '毒牙', d: '萬蛇噬咬每一下 +2 傷害。', mod: plus(0, 2) }],
    6: [{ n: '一眼成石', d: '石化只要 2 層就變石像，全隊都算。', setup: () => { run.stoneAt = 2; } },
        { n: '冷眼', d: '石化凝視冷卻少 1 輪。', setup: cdDown(1) }],
    8: [{ n: '蛇窟', d: '蛇毒天賦多疊 1 層石化（變成 2 層）。', talent: (t, c) => { for (const e of c.en) addStone(e, 1); } },
        { n: '石像花園', d: '石像受到任何隊友的攻擊，每一下 +4。', aura: (s) => (s.dmg && s.u.side === 'enemy' && s.u.stun ? { ...s, dmg: s.dmg + 4 } : s) }],
  },
  horusshadow: {
    sk: { name: '真視之眼', shape: 'circle', len: 700, cd: 2, anim: 'cast', fx: 1, desc: '被賽特挖出又被治好的那隻眼：圈住的隊友各回 8 生命，圈住的敵人各受 4 傷害，圈到幾位隊友眼之碎片就加幾片。',
      run: (en, al, h) => [...al.map((u) => ({ u, heal: 8 })), ...en.map((u) => ({ u, dmg: 4 })), ...(al.length ? [{ u: h, res: al.length }] : [])] },
    3: [{ n: '碎片雨', d: '每輪多掉 1 片眼之碎片。', setup: () => { run.shardN = 3; } },
        { n: '鷹神金光', d: '鷹眼金光每一下 +3 傷害。', mod: plus(0, 3) }],
    6: [{ n: '千眼', d: '暗影之瞳可以點 4 個敵人。', setup: skSet(1, (sk) => { sk.max = 4; }) },
        { n: '全知', d: '真知之眼天賦多給 1 片碎片（變成 3 片）。', talent: (t) => addRes(t, 1) }],
    8: [{ n: '荷魯斯的審判', d: '天空審判每片碎片多 3 傷害（原本 2）。', mod: atSk(2, (s, h) => (s.dmg ? { ...s, dmg: s.dmg + h.res * (h.res >= h.cap ? 2 : 1) } : s)) },
        { n: '五片就夠', d: '眼之碎片上限變成 5，集滿 5 片就加倍。', setup: (h) => { h.cap = 5; } }],
  },
  redgirl: {
    sk: { name: '魔神牽引', shape: 'tap', max: 1, len: 1, cd: 2, anim: 'cast', fx: 1, desc: '山裡的魔神仔把人牽走：點一個敵人，受 6 傷害並直接迷路（下次行動改打自己的同伴）。',
      run: (en) => en.map((u) => ({ u, dmg: 6, confuse: true })) },
    3: [{ n: '握緊', d: '冰冷小手多疊 1 層迷途（變成 3 層）。', mod: atSk(0, (s) => (s.lost ? { ...s, lost: s.lost + 1 } : s)) },
        { n: '熟悉的山路', d: '迷途只要 4 層就迷路，全隊都算。', setup: () => { run.lostAt = 4; } }],
    6: [{ n: '起霧了', d: '紅霧迷蹤冷卻少 1 輪。', setup: cdDown(1) },
        { n: '回不去了', d: '鬼打牆打已經迷路的敵人改成 23 傷害（原本 15）。', mod: atSk(2, (s) => (s.dmg && s.u.confused ? { ...s, dmg: s.dmg + 8 } : s)) }],
    8: [{ n: '錄影帶裡的她', d: '鬼打牆冷卻少 1 輪。', setup: cdDown(2) },
        { n: '跟在後面', d: '每輪開始，每個敵人疊 1 層迷途。', round: () => { for (const e of foes) if (!e.dead) addLost(e, 1); } }],
  },
  wukong: {
    sk: { name: '定身術', shape: 'tap', max: 2, len: 1, cd: 2, anim: 's2', fx: 1, desc: '念咒一指，「定！」：點最多 2 個敵人，各受 5 傷害並定住（下次不能行動）；精英定不住，改受 12。',
      run: (en) => en.map((u) => (u.elite ? { u, dmg: 12 } : { u, dmg: 5, sleep: '定住' })) },
    3: [{ n: '齊天大聖', d: '金箍橫掃每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '拔一把毫毛', d: '每輪開始，毫毛 +1。', round: (h) => addRes(h, 1) }],
    6: [{ n: '身外身法', d: '毫毛上限變成 5。', setup: (h) => { h.cap = 5; } },
        { n: '十萬八千里', d: '筋斗雲的墨水 +30%。', setup: skSet(1, (sk) => { sk.len = Math.round(sk.len * 1.3); }) }],
    8: [{ n: '鬥戰勝佛', d: '大鬧天宮冷卻少 1 輪。', setup: cdDown(2) },
        { n: '八卦爐煉成', d: '現出原形的敵人受到每一下 +5（原本 +3），誰打都算。', setup: () => { run.exposeDmg = 5; } }],
  },
  houyi: {
    sk: { name: '箭雨', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '在青丘射下大風鳥：圈住的敵人各受 8 傷害；飛在高處或會瞬移的敵人改受 16 並被射下來（下次不能行動）。',
      run: (en) => en.map((u) => (u.high || u.blink ? { u, dmg: 16, sleep: '被射下來' } : { u, dmg: 8 })) },
    3: [{ n: '百發百中', d: '烈日之箭每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '扶桑樹下', d: '每輪開始，落日 +1。', round: (h) => addRes(h, 1) }],
    6: [{ n: '射河伯', d: '連珠箭可以點 4 個敵人。', setup: skSet(1, (sk) => { sk.max = 4; }) },
        { n: '誅封豨', d: '神射讓最後一個敵人多受 8（原本 4）。', setup: (h) => { h.lastBonus = 8; } }],
    8: [{ n: '斷修蛇', d: '九日墜落冷卻少 1 輪。', setup: cdDown(2) },
        { n: '殺鑿齒', d: '每輪開始，后羿得 5 護盾。', round: (h) => apply({ u: h, shield: 5 }) }],
  },
  mazu: {
    sk: { name: '二將護駕', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '桃花山收服的兩位將軍一起出手：圈住的敵人各受 10 傷害，圈住的隊友各得 10 護盾。',
      run: (en, al) => [...en.map((u) => ({ u, dmg: 10 })), ...al.map((u) => ({ u, shield: 10 }))] },
    3: [{ n: '海上女神', d: '慈航普渡經過的隊友多回 4 生命。', mod: atSk(0, (s) => (s.heal ? { ...s, heal: s.heal + 4 } : s)) },
        { n: '天上聖母', d: '香火上限變成 9。', setup: (h) => { h.cap = 9; } }],
    6: [{ n: '媽祖遶境', d: '護身銅符可以點 4 個目標。', setup: skSet(1, (sk) => { sk.max = 4; }) },
        { n: '順風耳', d: '每輪開始，媽祖得 5 護盾。', round: (h) => apply({ u: h, shield: 5 }) }],
    8: [{ n: '湄洲祖廟', d: '海神顯聖冷卻少 1 輪。', setup: cdDown(2) },
        { n: '天后', d: '每輪開始，全隊各回 3 生命。', round: () => { for (const u of heroes) if (!u.dead) apply({ u, heal: 3 }); } }],
  },
  yama: {
    sk: { name: '孟婆湯', shape: 'tap', max: 2, any: true, len: 1, cd: 2, anim: 's2', fx: 1, desc: '奈何橋邊的一碗湯：點最多 2 個目標，隊友回 10 生命；敵人受 4 傷害並忘了自己是誰（下次行動改打自己的同伴）。',
      run: (en, al) => [...al.map((u) => ({ u, heal: 10 })), ...en.map((u) => ({ u, dmg: 4, confuse: true }))] },
    3: [{ n: '判官', d: '閻羅審判打寫上名字的敵人改成 24 傷害（原本 18）。', mod: atSk(1, (s) => (s.dmg && s.u.book ? { ...s, dmg: s.dmg + 6 } : s)) },
        { n: '陰司', d: '陰德上限變成 15。', setup: (h) => { h.cap = 15; } }],
    6: [{ n: '黑白無常', d: '牛頭馬面天賦再讓那個敵人受 6 傷害。', talent: (t, c) => { const e = c.en[0]; if (e) setTimeout(() => apply({ u: e, dmg: 6, shared: true }), 320); } },
        { n: '鬼門關', d: '每輪開始，陰德 +1。', round: (h) => addRes(h, 1) }],
    8: [{ n: '十殿閻羅', d: '索命勾魂冷卻少 1 輪。', setup: cdDown(2) },
        { n: '生死有命', d: '生死簿勾銷的門檻再加一成。', setup: (h) => { h.bookAt = 0.3; } }],
  },
  kuchisake: {
    sk: { name: '恐懼低語', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '傳說喊三聲「髮油」她就會停下來：圈住的敵人各受 5 傷害並恐懼；已經恐懼的被黏在原地（下次不能行動，精英除外）。',
      run: (en) => en.map((u) => (u.fear ? { u, dmg: 5, sleep: '黏住了' } : { u, dmg: 5, fear: true })) },
    3: [{ n: '口罩', d: '利剪突襲每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '岐阜的夜路', d: '提問上限變成 5。', setup: (h) => { h.cap = 5; } }],
    6: [{ n: '百米三秒', d: '百米狂奔的墨水 +30%。', setup: skSet(1, (sk) => { sk.len = Math.round(sk.len * 1.3); }) },
        { n: '風衣', d: '每輪開始，口裂女得 6 護盾。', round: (h) => apply({ u: h, shield: 6 }) }],
    8: [{ n: '跟我一樣', d: '撕下口罩每點提問多 12 傷害（原本 8）。', mod: atSk(2, (s, h) => (s.dmg ? { ...s, dmg: s.dmg + 4 * h.res } : s)) },
        { n: '我漂亮嗎？我漂亮嗎？', d: '每輪開始問 2 個最近的敵人。', setup: (h) => { h.askN = 2; } }],
  },
  change: {
    sk: { name: '廣寒宮', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '月宮裡冷得出奇：圈住的敵人各受 5 傷害、冰霜 2 層，圈住的隊友各得 5 護盾。',
      run: (en, al) => [...en.map((u) => ({ u, dmg: 5, frost: 2 })), ...al.map((u) => ({ u, shield: 5 }))] },
    3: [{ n: '吳剛伐桂', d: '月光清輝每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '玉兔', d: '玉兔搗藥可以點 3 個目標。', setup: skSet(1, (sk) => { sk.max = 3; }) }],
    6: [{ n: '桂花釀', d: '每輪開始，全隊各回 2 生命。', round: () => { for (const u of heroes) if (!u.dead) apply({ u, heal: 2 }); } },
        { n: '中秋', d: '滿月的加成變成 +7（原本 +4）。', setup: (h) => { h.moonB = 7; } }],
    8: [{ n: '廣寒仙子', d: '奔月冷卻少 1 輪。', setup: cdDown(2) },
        { n: '后羿的思念', d: '嫦娥每治療一位隊友，那位隊友再得 3 護盾。', mod: (h, s) => (s.heal && s.u.side === 'ally' ? { ...s, shield: (s.shield || 0) + 3 } : s) }],
  },
  odin: {
    sk: { name: '盧恩刻印', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '在世界樹上倒吊九夜換來的文字：圈住的敵人各受 5 傷害並現出原形；圈到幾個敵人，盧恩就加幾個。',
      run: (en, al, h) => [...en.map((u) => ({ u, dmg: 5, expose: true })), ...(en.length ? [{ u: h, res: en.length }] : [])] },
    3: [{ n: '獨眼', d: '投槍宣戰每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '思想與記憶', d: '每輪開始，渡鴉多看 1 個敵人（變成 3 個）。', setup: (h) => { h.ravN = 3; } }],
    6: [{ n: '倒吊者', d: '盧恩上限變成 12。', setup: (h) => { h.cap = 12; } },
        { n: '渡鴉遠飛', d: '渡鴉偵察可以點 4 個敵人。', setup: skSet(1, (sk) => { sk.max = 4; }) }],
    8: [{ n: '萬物之父', d: '八足天馬冷卻少 1 輪。', setup: cdDown(2) },
        { n: '瓦爾基麗', d: '奧丁每打倒一個敵人，全隊各得 3 護盾。', setup: (h) => { const o = h.onKill; h.onKill = (x, u) => { if (o) o(x, u); for (const a of heroes) if (!a.dead) apply({ u: a, shield: 3 }); }; } }],
  },
  tigergranny: {
    sk: { name: '假扮阿婆', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '披上阿婆的衣服，誰都不會懷疑：虎姑婆嘲諷（這一輪一般敵人都改打她）並得 10 護盾，圈住的其他隊友各得 6 護盾。',
      run: (en, al, h) => [...al.filter((u) => u !== h).map((u) => ({ u, shield: 6 })), { u: h, taunt: true, shield: 10 }] },
    3: [{ n: '虎牙', d: '虎撲每一下 +4 傷害。', mod: plus(0, 4) },
        { n: '老虎皮', d: '每輪開始，虎姑婆得 5 護盾。', round: (h) => apply({ u: h, shield: 5 }) }],
    6: [{ n: '大胃王', d: '偷吃吸回一半的傷害（原本三分之一）。', setup: (h) => { h.leechR = 0.5; } },
        { n: '敲三下', d: '敲門借宿冷卻少 1 輪。', setup: cdDown(1) }],
    8: [{ n: '吃到飽', d: '喀滋喀滋對生命不到四成的一般敵人就能吃掉。', setup: (h) => { h.eatAt = 0.4; } },
        { n: '躲到樹上也沒用', d: '喀滋喀滋冷卻少 1 輪。', setup: cdDown(2) }],
  },
  cthulhu: {
    sk: { name: '夢境侵蝕', shape: 'tap', max: 2, len: 1, cd: 2, anim: 's2', fx: 1, desc: '鑽進敵人的夢裡：點最多 2 個敵人，各受 6 傷害；瘋狂 3 層以上的直接發瘋（下次行動改打自己的同伴）。',
      run: (en) => en.map((u) => ((u.mad || 0) >= 3 ? { u, dmg: 6, confuse: true } : { u, dmg: 6 })) },
    3: [{ n: '觸鬚', d: '觸手鞭笞每一下 +2 傷害。', mod: plus(0, 2) },
        { n: '深海的壓力', d: '瘋狂每層每輪造成 2 傷害（原本 1），全隊都算。', setup: () => { run.madDmg = 2; } }],
    6: [{ n: '舊日支配者', d: '瘋狂最多疊到 8 層，全隊都算。', setup: () => { run.madCap = 8; } },
        { n: '死而不亡', d: '每輪開始，克蘇魯回 4 生命。', round: (h) => apply({ u: h, heal: 4 }) }],
    8: [{ n: '星辰歸位', d: '從深海甦醒冷卻少 1 輪。', setup: cdDown(2) },
        { n: '理智崩潰', d: '瘋狂的敵人受到任何隊友的攻擊，每一下 +2。', aura: (s) => (s.dmg && s.u.side === 'enemy' && s.u.mad ? { ...s, dmg: s.dmg + 2 } : s) }],
  },
  bloodymary: {
    sk: { name: '照鏡子', shape: 'tap', max: 1, any: true, len: 1, cd: 2, anim: 's2', fx: 1, desc: '把鏡子轉向目標：隊友得 10 護盾；敵人看見自己，受到和他自己攻擊力一樣的傷害（最少 6）。',
      run: (en, al) => [...al.map((u) => ({ u, shield: 10 })), ...en.map((u) => ({ u, dmg: Math.max(6, u.atk || 0) }))] },
    3: [{ n: '鏡子碎片', d: '碎鏡片每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '蠟燭', d: '燭光冷卻少 1 輪。', setup: cdDown(1) }],
    6: [{ n: '午夜', d: '呼喚滿時傷害變成 2.5 倍（原本 2 倍）。', setup: (h) => { h.callMul = 2.5; } },
        { n: '鏡廳', d: '鏡中的她可以點 4 個敵人。', setup: skSet(2, (sk) => { sk.max = 4; }) }],
    8: [{ n: '血字', d: '每輪開始，呼喚 +2（原本 +1）。', setup: (h) => { h.callN = 2; } },
        { n: '她在你身後', d: '鏡中的她冷卻少 1 輪。', setup: cdDown(2) }],
  },
  // ───── 第四批 ─────
  caishen: {
    sk: { name: '聚寶盆', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '聚寶盆倒出金銀：圈住的隊友各回 6 生命；圈住幾個人（敵我都算），財氣就加幾點。圈住的敵人各受 4 傷害。',
      run: (en, al, h) => [...al.map((u) => ({ u, heal: 6 })), ...en.map((u) => ({ u, dmg: 4 })), ...(en.length + al.length ? [{ u: h, res: en.length + al.length }] : [])] },
    3: [{ n: '利滾利', d: '金錢鏢每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '大紅包', d: '天賦「發紅包」最少給 8 護盾（原本 4）。', talent: (t, c) => { if (t.res < 8) apply({ u: c.h, shield: 8 - Math.max(4, t.res) }); } }],
    6: [{ n: '五路財神', d: '財氣上限變成 15。', setup: (h) => { h.cap = 15; } },
        { n: '元寶雨', d: '元寶砸頂可以點 3 個敵人。', setup: skSet(1, (sk) => { sk.max = 3; }) }],
    8: [{ n: '一本萬利', d: '天降橫財冷卻少 1 輪。', setup: cdDown(2) },
        { n: '黑虎坐騎', d: '每輪開始，財神財氣 +1。', round: (h) => addRes(h, 1) }],
  },
  zeus: {
    sk: { name: '神鷹俯衝', shape: 'dash', len: 360, cd: 2, melee: true, anim: 's1', fx: 0, desc: '宙斯的老鷹俯衝下來：第一個敵人受 14 傷害並恐懼。',
      run: (en) => firstEnemy(en).map((u) => ({ u, dmg: 14, fear: true })) },
    3: [{ n: '霹靂', d: '雷霆投擲每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '高壓電', d: '雷霆跳過去的那一下變成 7 傷害（原本 4）。', setup: (h) => { h.jumpD = 7; } }],
    6: [{ n: '雷雲', d: '雷霆多跳一次（變成跳 2 個敵人）。', setup: (h) => { h.jumpN = 2; } },
        { n: '風暴', d: '閃電連鎖可以點 5 個敵人。', setup: skSet(1, (sk) => { sk.max = 5; }) }],
    8: [{ n: '萬神之王', d: '天罰雷暴冷卻少 1 輪。', setup: cdDown(2) },
        { n: '神盾雷光', d: '每輪開始，全隊各得 3 護盾。', round: () => { for (const u of heroes) if (!u.dead) apply({ u, shield: 3 }); } }],
  },
  athena: {
    sk: { name: '貓頭鷹之眼', shape: 'tap', max: 3, len: 1, cd: 2, anim: 's2', fx: 1, desc: '貓頭鷹什麼都看得見：點最多 3 個敵人，各受 5 傷害並現出原形。',
      run: (en) => en.map((u) => ({ u, dmg: 5, expose: true })) },
    3: [{ n: '鋒利槍尖', d: '長槍突刺每一下 +4 傷害。', mod: plus(0, 4) },
        { n: '橄欖枝', d: '神盾陣圈住的隊友也各回 4 生命。', mod: atSk(1, (s) => (s.shield && s.u.side === 'ally' ? { ...s, heal: (s.heal || 0) + 4 } : s)) }],
    6: [{ n: '帕德嫩', d: '護盾加成變成 +5（原本 +3）。', setup: (h) => { h.wiseB = 5; } },
        { n: '戰略', d: '神盾陣冷卻少 1 輪。', setup: cdDown(1) }],
    8: [{ n: '常勝', d: '戰神之矛冷卻少 1 輪。', setup: cdDown(2) },
        { n: '守護城邦', d: '每輪開始，雅典娜自己得 6 護盾。', round: (h) => apply({ u: h, shield: 6 }) }],
  },
  apollo: {
    sk: { name: '瘟疫之箭', shape: 'tap', max: 3, len: 1, cd: 2, anim: 's1', fx: 0, desc: '太陽神也會降下瘟疫：點最多 3 個敵人，各受 6 傷害、燃燒 2 輪。',
      run: (en) => en.map((u) => ({ u, dmg: 6, burn: 2 })) },
    3: [{ n: '銀弓', d: '太陽神箭每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '醫術', d: '被動回的生命變成 4（原本 2）。', setup: (h) => { h.medic = 4; } }],
    6: [{ n: '預言', d: '七弦琴音冷卻少 1 輪。', setup: cdDown(1) },
        { n: '桂冠', d: '每輪開始，全隊各回 2 生命。', round: () => { for (const u of heroes) if (!u.dead) apply({ u, heal: 2 }); } }],
    8: [{ n: '正午', d: '日輪戰車冷卻少 1 輪。', setup: cdDown(2) },
        { n: '光明普照', d: '燃燒中的敵人受到任何隊友的攻擊，每一下 +2。', aura: (s) => (s.dmg && s.u.side === 'enemy' && s.u.burn ? { ...s, dmg: s.dmg + 2 } : s) }],
  },
  poseidon: {
    sk: { name: '海馬戰車', shape: 'free', len: 900, cd: 2, melee: true, anim: 's2', fx: 2, desc: '駕著海馬拉的戰車衝過去：經過的敵人各受 6 傷害、冰霜 1 層。',
      run: (en) => en.map((u) => ({ u, dmg: 6, frost: 1 })) },
    3: [{ n: '海王', d: '三叉突刺每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '寒流', d: '怒濤改成冰霜 2 層。', mod: atSk(1, (s) => (s.frost ? { ...s, frost: s.frost + 1 } : s)) }],
    6: [{ n: '巨浪', d: '大海嘯每多一個敵人改成 +2（原本 +1）。', setup: (h) => { h.waveK = 2; } },
        { n: '漩渦', d: '怒濤冷卻少 1 輪。', setup: cdDown(1) }],
    8: [{ n: '深海之主', d: '撼地海嘯冷卻少 1 輪。', setup: cdDown(2) },
        { n: '海神殿', d: '每輪開始，波塞頓得 5 護盾。', round: (h) => apply({ u: h, shield: 5 }) }],
  },
  guanyin: {
    sk: { name: '普渡慈航', shape: 'line', len: 640, cd: 2, wide: true, anim: 's1', fx: 0, desc: '慈悲的船開過去（判定特別寬）：直線上的隊友各回 8 生命，直線上的敵人各受 7 傷害。',
      run: (en, al) => [...al.map((u) => ({ u, heal: 8 })), ...en.map((u) => ({ u, dmg: 7 }))] },
    3: [{ n: '淨瓶', d: '楊柳淨水每位隊友多回 3 生命。', mod: atSk(0, (s) => (s.heal ? { ...s, heal: s.heal + 3 } : s)) },
        { n: '金剛', d: '楊柳淨水每一下 +3 傷害。', mod: plus(0, 3) }],
    6: [{ n: '蓮花座', d: '蓮台護身可以點 3 個目標。', setup: skSet(1, (sk) => { sk.max = 3; }) },
        { n: '紫竹林', d: '每輪開始，全隊各回 2 生命。', round: () => { for (const u of heroes) if (!u.dead) apply({ u, heal: 2 }); } }],
    8: [{ n: '尋聲救苦', d: '千手千眼冷卻少 1 輪。', setup: cdDown(2) },
        { n: '滴水之恩', d: '天賦「楊柳甘露」改成回 14 生命。', talent: (t, c) => apply({ u: c.h, heal: 6 }) }],
  },
  ra: {
    sk: { name: '鷹首審判', shape: 'tap', max: 2, len: 1, cd: 2, anim: 's2', fx: 1, desc: '老鷹頭的太陽神親自審判：點最多 2 個敵人，各受 10 傷害，正在燃燒的再多 5。',
      run: (en) => en.map((u) => ({ u, dmg: u.burn ? 15 : 10 })) },
    3: [{ n: '烈陽', d: '日輪光束每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '酷暑', d: '烈日圓盤改成燃燒 3 輪。', mod: atSk(1, (s) => (s.burn ? { ...s, burn: s.burn + 1 } : s)) }],
    6: [{ n: '永晝', d: '白天的加成變成 +7（原本 +4）。', setup: (h) => { h.dayB = 7; } },
        { n: '黎明', d: '烈日圓盤冷卻少 1 輪。', setup: cdDown(1) }],
    8: [{ n: '萬物之源', d: '夜航冥河冷卻少 1 輪。', setup: cdDown(2) },
        { n: '日神之子', d: '燃燒中的敵人受到任何隊友的攻擊，每一下 +2。', aura: (s) => (s.dmg && s.u.side === 'enemy' && s.u.burn ? { ...s, dmg: s.dmg + 2 } : s) }],
  },
  isis: {
    sk: { name: '王座之翼', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '頭上的王座發光：圈住的隊友各回 8 生命、得 4 護盾；圈住的敵人各受 4 傷害並恐懼。',
      run: (en, al) => [...al.map((u) => ({ u, heal: 8, shield: 4 })), ...en.map((u) => ({ u, dmg: 4, fear: true }))] },
    3: [{ n: '真名', d: '魔法之言每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '神后', d: '每輪開始的護盾變成 7（原本 4）。', setup: (h) => { h.wingS = 7; } }],
    6: [{ n: '尼羅河的淚', d: '每輪開始，全隊各回 2 生命。', round: () => { for (const u of heroes) if (!u.dead) apply({ u, heal: 2 }); } },
        { n: '雙翼', d: '翼之庇護冷卻少 1 輪。', setup: cdDown(1) }],
    8: [{ n: '永生', d: '重組之術冷卻少 1 輪。', setup: cdDown(2) },
        { n: '魔法女王', d: '魔法之言可以點 4 個目標。', setup: skSet(0, (sk) => { sk.max = 4; }) }],
  },
  quetzal: {
    sk: { name: '玉米豐收', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '送給人們的第一株玉米：圈住的隊友各回 9 生命，圈住的敵人各受 4 傷害。',
      run: (en, al) => [...al.map((u) => ({ u, heal: 9 })), ...en.map((u) => ({ u, dmg: 4 }))] },
    3: [{ n: '毒牙', d: '羽蛇盤繞每一下 +2 傷害。', mod: plus(0, 2) },
        { n: '綠羽', d: '被動每穿過一位隊友，每一下改成 +2（原本 +1）。', setup: (h) => { h.featherK = 2; } }],
    6: [{ n: '旋風', d: '風之息冷卻少 1 輪。', setup: cdDown(1) },
        { n: '晨昏', d: '每輪開始，羽蛇神得 5 護盾。', round: (h) => apply({ u: h, shield: 5 }) }],
    8: [{ n: '金星之主', d: '金星降臨冷卻少 1 輪。', setup: cdDown(2) },
        { n: '文明之神', d: '天賦「晨星」那條線打到的敵人各多受 4 傷害。', talent: (t, c) => { for (const e of c.en) setTimeout(() => apply({ u: e, dmg: 4, shared: true }), 260); } }],
  },
  maui: {
    sk: { name: '變身老鷹', shape: 'free', len: 900, cd: 2, melee: true, anim: 's2', fx: 1, desc: '變成老鷹飛過去啄：經過的敵人各受 6 傷害。',
      run: (en) => en.map((u) => ({ u, dmg: 6 })) },
    3: [{ n: '大力士', d: '巨鉤揮擊每一下 +4 傷害。', mod: plus(0, 4) },
        { n: '繩套', d: '套住太陽冷卻少 1 輪。', setup: cdDown(1) }],
    6: [{ n: '滿身刺青', d: '刺青上限變成 8。', setup: (h) => { h.cap = 8; } },
        { n: '火種', d: '每輪開始，瑪烏伊得 5 護盾。', round: (h) => apply({ u: h, shield: 5 }) }],
    8: [{ n: '半神', d: '釣起島嶼冷卻少 1 輪。', setup: cdDown(2) },
        { n: '傳說刺青', d: '每個刺青讓每一下 +2（原本 +1）。', setup: (h) => { h.inkK = 2; } }],
  },
  lucifer: {
    sk: { name: '晨星之光', shape: 'free', len: 900, cd: 2, anim: 's1', fx: 0, desc: '曾經最亮的那顆星：經過的敵人各受 7 傷害、燃燒 1 輪。',
      run: (en) => en.map((u) => ({ u, dmg: 7, burn: 1 })) },
    3: [{ n: '六翼', d: '墮天劍每一下 +4 傷害。', mod: plus(0, 4) },
        { n: '不屈', d: '黑羽護身冷卻少 1 輪。', setup: cdDown(1) }],
    6: [{ n: '自負', d: '傲慢只要生命六成以上就發動（原本八成）。', setup: (h) => { h.prideAt = 0.6; } },
        { n: '王者', d: '傲慢的加成變成 +7（原本 +4）。', setup: (h) => { h.prideB = 7; } }],
    8: [{ n: '地獄之王', d: '天墜冷卻少 1 輪。', setup: cdDown(2) },
        { n: '光之使者', d: '每輪開始，路西法回 4 生命。', round: (h) => apply({ u: h, heal: 4 }) }],
  },
  beelzebub: {
    sk: { name: '蒼蠅風暴', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '蒼蠅捲成一個大漩渦：圈住的敵人各受 6 傷害；圈到幾個敵人，別西卜就回幾個 2 生命。',
      run: (en, al, h) => [...en.map((u) => ({ u, dmg: 6 })), ...(en.length ? [{ u: h, heal: 2 * en.length }] : [])] },
    3: [{ n: '嗡嗡', d: '蠅群撲面每一下 +2 傷害。', mod: plus(0, 2) },
        { n: '更多蒼蠅', d: '每輪開始蒼蠅改咬 5 個敵人。', setup: (h) => { h.flyN = 5; } }],
    6: [{ n: '毒蠅', d: '每輪開始蒼蠅每口改成 4 傷害。', setup: (h) => { h.flyD = 4; } },
        { n: '大胃口', d: '打倒敵人改成回 10 生命。', setup: (h) => { h.eatH = 10; } }],
    8: [{ n: '萬蠅之王', d: '暴食冷卻少 1 輪。', setup: cdDown(2) },
        { n: '吞天', d: '暴食對生命不到三成的一般敵人就能吃掉。', setup: (h) => { h.gulpAt = 0.3; } }],
  },
  cerberus: {
    sk: { name: '冥府門關', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '把冥府的大門關上：刻耳柏洛斯嘲諷並得 10 護盾，圈住的其他隊友各得 6 護盾。',
      run: (en, al, h) => [...al.filter((u) => u !== h).map((u) => ({ u, shield: 6 })), { u: h, taunt: true, shield: 10 }] },
    3: [{ n: '利牙', d: '三頭撕咬每一下 +4 傷害。', mod: plus(0, 4) },
        { n: '厚毛', d: '每輪開始，刻耳柏洛斯得 5 護盾。', round: (h) => apply({ u: h, shield: 5 }) }],
    6: [{ n: '狂犬', d: '另外兩顆頭每口改成 4 傷害。', setup: (h) => { h.biteD = 4; } },
        { n: '吠聲', d: '地獄吠叫冷卻少 1 輪。', setup: cdDown(1) }],
    8: [{ n: '冥府看門犬', d: '冥火吐息冷卻少 1 輪。', setup: cdDown(2) },
        { n: '蛇尾', d: '冥火吐息改成燃燒 4 輪。', mod: atSk(2, (s) => (s.burn ? { ...s, burn: s.burn + 2 } : s)) }],
  },
  lilith: {
    sk: { name: '夜魔纏身', shape: 'tap', max: 2, len: 1, cd: 2, anim: 's2', fx: 1, desc: '夜裡壓在身上的那個東西：點最多 2 個敵人，各受 7 傷害並恐懼，一般敵人睡著（下次不能行動）。',
      run: (en) => en.map((u) => ({ u, dmg: 7, fear: true, sleep: true })) },
    3: [{ n: '利爪', d: '夜爪每一下 +4 傷害。', mod: plus(0, 4) },
        { n: '甜言蜜語', d: '魅惑之吻冷卻少 1 輪。', setup: cdDown(1) }],
    6: [{ n: '飢渴', d: '吸回整下傷害（原本一半）。', setup: (h) => { h.drainR = 1; } },
        { n: '迷人', d: '魅惑之吻可以點 2 個敵人。', setup: skSet(1, (sk) => { sk.max = 2; }) }],
    8: [{ n: '夜之女王', d: '永夜降臨冷卻少 1 輪。', setup: cdDown(2) },
        { n: '惡夢', d: '恐懼中的敵人受到任何隊友的攻擊，每一下 +2。', aura: (s) => (s.dmg && s.u.side === 'enemy' && s.u.fear ? { ...s, dmg: s.dmg + 2 } : s) }],
  },
  loki: {
    sk: { name: '槲寄生', shape: 'line', len: 660, cd: 2, anim: 's1', fx: 0, desc: '一支沒人防備的槲寄生箭：直線上的敵人各受 9 傷害，錯亂中的再多 6。',
      run: (en) => en.map((u) => ({ u, dmg: u.confused ? 15 : 9 })) },
    3: [{ n: '毒舌', d: '雙面匕首每一下 +4 傷害。', mod: plus(0, 4) },
        { n: '分身', d: '幻象冷卻少 1 輪。', setup: cdDown(1) }],
    6: [{ n: '大騙子', d: '每輪開始惡作劇 2 個最近的一般敵人。', setup: (h) => { h.trickN = 2; } },
        { n: '變成鮭魚', d: '每輪開始，洛基得 5 護盾。', round: (h) => apply({ u: h, shield: 5 }) }],
    8: [{ n: '黃昏', d: '諸神黃昏冷卻少 1 輪。', setup: cdDown(2) },
        { n: '火焰巨人', d: '諸神黃昏經過的敵人也燃燒 2 輪。', mod: atSk(2, (s) => (s.dmg && s.u.side === 'enemy' ? { ...s, burn: 2 } : s)) }],
  },
  daji: {
    sk: { name: '狐媚', shape: 'free', len: 900, cd: 2, anim: 's2', fx: 1, desc: '尾巴一甩一路勾過去：經過的敵人各受 5 傷害並恐懼。',
      run: (en) => en.map((u) => ({ u, dmg: 5, fear: true })) },
    3: [{ n: '狐火燎原', d: '狐火每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '千嬌百媚', d: '媚眼可以點 3 個敵人。', setup: skSet(1, (sk) => { sk.max = 3; }) }],
    6: [{ n: '千年道行', d: '狐尾滿 4 條就能迷住（原本 6 條）。', setup: (h) => { h.charmAt = 4; } },
        { n: '酒池肉林', d: '每輪開始，全隊各回 2 生命。', round: () => { for (const u of heroes) if (!u.dead) apply({ u, heal: 2 }); } }],
    8: [{ n: '禍國', d: '傾國傾城冷卻少 1 輪。', setup: cdDown(2) },
        { n: '九尾天狐', d: '每輪開始，狐尾 +1。', round: (h) => addRes(h, 1) }],
  },
  babayaga: {
    sk: { name: '骨頭籬笆', shape: 'line', len: 600, cd: 2, wide: true, anim: 's1', fx: 0, desc: '插上一排骨頭籬笆（判定特別寬）：直線上的敵人各受 7 傷害並恐懼，直線上的隊友各得 6 護盾。',
      run: (en, al) => [...en.map((u) => ({ u, dmg: 7, fear: true })), ...al.map((u) => ({ u, shield: 6 }))] },
    3: [{ n: '木杵', d: '石臼飛行每一下 +2 傷害。', mod: plus(0, 2) },
        { n: '大鍋', d: '魔女湯鍋可以點 3 個目標。', setup: skSet(1, (sk) => { sk.max = 3; }) }],
    6: [{ n: '雞腳踢', d: '小屋每腳改成 9 傷害。', setup: (h) => { h.kickD = 9; } },
        { n: '熬湯', d: '魔女湯鍋冷卻少 1 輪。', setup: cdDown(1) }],
    8: [{ n: '森林老巫婆', d: '黑森林冷卻少 1 輪。', setup: cdDown(2) },
        { n: '迷路的孩子', d: '迷途中的敵人受到任何隊友的攻擊，每一下 +2。', aura: (s) => (s.dmg && s.u.side === 'enemy' && s.u.lost ? { ...s, dmg: s.dmg + 2 } : s) }],
  },
  mosinaa: {
    sk: { name: '鬼遮眼', shape: 'circle', len: 700, cd: 2, anim: 's2', fx: 1, desc: '眼睛被遮住，看什麼都不對：圈住的敵人各受 4 傷害、多疊 2 層迷途並恐懼。',
      run: (en) => en.map((u) => ({ u, dmg: 4, lost: 2, fear: true })) },
    3: [{ n: '小手冰冷', d: '草叢拉腳每一下 +4 傷害。', mod: plus(0, 4) },
        { n: '濃霧', d: '山中起霧冷卻少 1 輪。', setup: cdDown(1) }],
    6: [{ n: '熟門熟路', d: '迷途 2 層以上就能牽走（原本 3 層）。', setup: (h) => { h.takeAt = 2; } },
        { n: '跟我來', d: '每輪開始，離魔神仔最近的敵人多疊 1 層迷途。', round: (h) => { const e = foes.filter((x) => !x.dead).sort((a, b) => dist(a, h) - dist(b, h))[0]; if (e) addLost(e, 1); } }],
    8: [{ n: '深山', d: '神隱冷卻少 1 輪。', setup: cdDown(2) },
        { n: '再也找不到', d: '神隱可以點 4 個敵人。', setup: skSet(2, (sk) => { sk.max = 4; }) }],
  },
  kappa: {
    sk: { name: '河童水砲', shape: 'line', len: 600, cd: 2, anim: 's1', fx: 0, desc: '頭上的碟子噴出一道水柱：直線上的敵人各受 7 傷害、冰霜 1 層；碟水 +1。',
      run: (en, al, h) => [...en.map((u) => ({ u, dmg: 7, frost: 1 })), { u: h, res: 1 }] },
    3: [{ n: '橫綱', d: '相撲衝撞每一下 +4 傷害。', mod: plus(0, 4) },
        { n: '深水', d: '拖下水冷卻少 1 輪。', setup: cdDown(1) }],
    6: [{ n: '大碟子', d: '碟水滿時改成每一下 +5（原本 +3）。', setup: (h) => { h.dishB = 5; } },
        { n: '河神', d: '每輪開始，河童得 5 護盾。', round: (h) => apply({ u: h, shield: 5 }) }],
    8: [{ n: '鞠躬', d: '拔尻子玉冷卻少 1 輪。', setup: cdDown(2) },
        { n: '小黃瓜大豐收', d: '天賦「小黃瓜」改成回 12 生命。', talent: (t, c) => apply({ u: c.h, heal: 6 }) }],
  },
  llorona: {
    sk: { name: '白衣哀歌', shape: 'free', len: 900, cd: 2, anim: 's2', fx: 1, desc: '穿白衣的女人沿著河邊飄過：經過的敵人各受 5 傷害並恐懼，經過的隊友各得 4 護盾。',
      run: (en, al) => [...en.map((u) => ({ u, dmg: 5, fear: true })), ...al.map((u) => ({ u, shield: 4 }))] },
    3: [{ n: '尖叫', d: '哭喊每一下 +3 傷害。', mod: plus(0, 3) },
        { n: '冰冷河水', d: '河中之手改成冰霜 2 層。', mod: atSk(1, (s) => (s.frost ? { ...s, frost: s.frost + 1 } : s)) }],
    6: [{ n: '撕心裂肺', d: '打恐懼中的敵人改成每一下 +8（原本 +5）。', setup: (h) => { h.wailB = 8; } },
        { n: '夜半哭聲', d: '每輪開始，離拉洛羅納最近的 2 個敵人恐懼。', round: (h) => { for (const e of foes.filter((x) => !x.dead).sort((a, b) => dist(a, h) - dist(b, h)).slice(0, 2)) apply({ u: e, fear: true }); } }],
    8: [{ n: '河水暴漲', d: '溺水冷卻少 1 輪。', setup: cdDown(2) },
        { n: '尋找孩子', d: '河中之手可以點 3 個敵人。', setup: skSet(1, (sk) => { sk.max = 3; }) }],
  },
};
for (const [id, G] of Object.entries(GROWTH)) HEROES[id].skills.push(G.sk);
// 這位神魔在這個等級、這些選擇下有的強化
function perksOf(id, lv, picks) {
  const G = GROWTH[id]; if (!G) return [];
  return PICK_LV.filter((l) => lv >= l).map((l) => G[l][(picks && picks[l]) || 0]);
}
// 交會加成：這招的線每交會一處，額外的效果（寫進招式說明）
for (const H of Object.values(HEROES)) for (const sk of H.skills) if (sk.xc) sk.desc += `<b>交會加成</b>：每交會一處，${sk.xc.d}。`;
// 還沒有圖的神魔先不讓人選（新一批角色程式先寫好、圖還沒畫完時）
const ALL_IDS = Object.keys(HEROES).filter((id) => typeof ART === 'undefined' || ART[id]);
// 敵人：都是都市傳說或怪物（60 位可玩神魔不會拿來當敵人）。elite 精英、boss 魔王（精英和魔王不會被嘲諷、不會被直接帶走）
// chains 拉幾條鎖鏈、gaze 改用凝視打全隊的機率、twice 一次打兩下、armor 每一下少受的傷害、judge 每 3 次行動審判全隊
const FOES = {
  zombie:  { name: '夜行殭屍', sprite: 'zombie', hp: 30, atk: 11, exp: 8, d: '半夜還抱著公文在走廊遊蕩的殭屍。會走到目標面前咬一口。' },
  wisp:    { name: '鬼火', sprite: 'wisp', hp: 16, atk: 8, exp: 5, d: '飄忽不定的藍色火焰，生命不多，會飄到目標身邊燒一下。' },
  shade:   { name: '影子怪', sprite: 'shade', hp: 22, atk: 9, exp: 6, seize: true, sp: '會搶魂：場上有倒下隊友的靈魂，會先去把靈魂抓走。', d: '從燈照不到的角落爬出來的影子，會貼到目標身上咬一口。' },
  husk:    { name: '空殼職員', sprite: 'husk', hp: 38, atk: 10, exp: 9, seize: true, sp: '會搶魂：自己的靈魂沒了，看到別人的就想搶。', d: '靈魂早就被抽走、只剩身體還在上班的職員。很耐打。' },
  printer: { name: '卡紙印表機', sprite: 'printer', hp: 24, atk: 9, exp: 6, d: '一直吐出寫著你名字的紙，會衝過來用紙割人。' },
  mirror:  { name: '鏡中人', sprite: 'mirror', hp: 28, atk: 12, exp: 8, d: '鏡子裡的你，比你本人更想活下去。攻擊比較痛。' },
  hunter:  { name: '追殺者', sprite: 'hunter', hp: 80, atk: 10, exp: 25, elite: true, twice: true, d: '精英。專挑生命最少的神魔，一次連砍兩下。不會被嘲諷。' },
  warden:  { name: '無臉典獄長', sprite: 'boss', hp: 110, atk: 17, exp: 25, elite: true, chains: 2, gaze: 0.4, d: '精英。每次行動都會先甩出兩條鎖鏈擋在戰場中間，直線和自由線碰到就被剪斷，畫圈不受影響。有四成機率改用凝視打全隊（傷害六成）。不會被嘲諷。' },
  judge:   { name: '考績審判官', sprite: 'judge', hp: 170, atk: 16, exp: 50, elite: true, boss: true, armor: 3, judge: true, d: '魔王。穿著硬殼，每一下傷害少 3。每行動 3 次就審判一次全隊（傷害八成）。不會被嘲諷。' },
  wardenX: { name: '典獄長本尊', sprite: 'boss', hp: 230, atk: 18, exp: 60, elite: true, boss: true, chains: 3, gaze: 0.4, d: '魔王。每次行動都先甩出三條鎖鏈，直線和自由線碰到就被剪斷，畫圈不受影響。有四成機率改用凝視打全隊（傷害六成）。不會被嘲諷。' },
  // 下面這批的圖臉朝左（faceL）。sp：一般敵人的特性，開場框會寫出來
  jinmenken:   { name: '人面犬', sprite: 'jinmenken', faceL: true, hp: 18, atk: 8, exp: 5, dodge: true, sp: '第一下一定會閃開。', d: '長著大叔臉的狗，半夜在路邊跟你說「別管我」。第一下一定會閃開。' },
  mizuki:      { name: '水鬼', sprite: 'mizuki', faceL: true, hp: 30, atk: 10, exp: 7, chains: 1, chainKind: 'water', d: '在水邊等人替死的鬼。每次行動都先潑出一灘水窪（藍色），近身招式的線碰到就被剪斷。' },
  gaki:        { name: '餓鬼', sprite: 'gaki', faceL: true, hp: 34, atk: 9, exp: 7, noStatus: true, sp: '綁不上紅線、凍不住，也吸不到他的血。', d: '肚子永遠填不飽的鬼。綁不上紅線、不會疊冰霜也凍不住，吸血也吸不到他。' },
  diaoxigui:   { name: '吊死鬼', sprite: 'diaoxigui', faceL: true, hp: 24, atk: 11, exp: 7, high: true, sp: '吊在半空，近身招式打不到，要用遠程。', d: '吊在半空晃來晃去的鬼。近身招式打不到他，要用遠程的招。' },
  jerseydevil: { name: '澤西惡魔', sprite: 'jerseydevil', faceL: true, hp: 26, atk: 11, exp: 8, blink: true, sp: '每輪瞬間移動，冰地、雪地、火路都踩不到他。', d: '新澤西松林裡的飛天怪物。每輪會瞬間移動，冰地、雪地、火路都困不住他。' },
  amanojaku:   { name: '天邪鬼', sprite: 'amanojaku', faceL: true, hp: 26, atk: 10, exp: 7, rtl: true, sp: '專唱反調：線要從右往左穿過他才是全傷害，不然只有一半。', d: '專門唱反調的小鬼。線要從右往左穿過他才打得全，其他方向只有一半傷害。' },
  lintoujie:   { name: '林投姐', sprite: 'lintoujie', faceL: true, hp: 95, atk: 14, exp: 25, elite: true, chains: 2, chainKind: 'tree', d: '精英。林投樹下的女鬼。每次行動都先長出兩條林投樹根（綠色），直線和自由線碰到就被剪斷，畫圈不受影響。不會被嘲諷。' },
  tengu:       { name: '天狗', sprite: 'tengu', faceL: true, hp: 90, atk: 13, exp: 25, elite: true, gust: true, d: '精英。山裡的天狗。每隔一次行動就搧起狂風打全隊（傷害六成），把大家吹得到處都是。不會被嘲諷。' },
  mothman:     { name: '莫斯曼', sprite: 'mothman', faceL: true, hp: 85, atk: 15, exp: 25, elite: true, curse: true, d: '精英。紅眼的蛾人。每隔一次行動就瞪紅眼打全隊（傷害五成），下一輪大家的墨水都只剩一半。不會被嘲諷。' },
  guhuoniao:   { name: '姑獲鳥', sprite: 'guhuoniao', faceL: true, hp: 160, atk: 15, exp: 50, elite: true, boss: true, circleOnly: true, carry: true, seize: true, d: '魔王。會搶魂。披著羽毛的鳥女。只有畫圈打得全，其他招式傷害減半。每行動 3 次就抓走一位神魔，那位下一輪不能出招。不會被嘲諷。' },
  dullahan:    { name: '杜拉漢', sprite: 'dullahan', faceL: true, hp: 230, atk: 18, exp: 60, elite: true, boss: true, head: true, d: '魔王。無頭騎士，頭顱飄在別的地方（白色骷髏）。線要同時經過頭顱才是全傷害，不然只有一半。不會被嘲諷。' },
  // 追債人：因果債太多才會出現，借追殺者的圖染成紅黑色
  debtor:      { name: '追債人', sprite: 'hunter', tint: true, hp: 85, atk: 10, exp: 30, elite: true, seize: true, rip: true, d: '精英。因果債欠太多才會找上門的討債者。專挑生命最少的神魔，打到生命不到三成的，直接把魂抽走封印。倒下隊友的靈魂他也會搶。打倒他，被他封印的靈魂就會放出來。不會被嘲諷。' },
  wendigo:     { name: '溫迪戈', sprite: 'wendigo', faceL: true, hp: 200, atk: 14, exp: 60, elite: true, boss: true, devour: true, d: '魔王。永遠飢餓的雪原巨怪。輪到牠時會吃掉這輪大家畫過的線，每條讓牠攻擊 +2（一直累積）。不會被嘲諷。' },
};
// 會剪斷線的東西：名字、外框色、內線色
const CUT = { chain: ['鎖鏈', '#555060', '#9a96a8'], tree: ['樹根', '#2e1e0e', '#7fbf5a'], water: ['水窪', '#1f4a70', '#6ab0e8'] };
let curse = 1;
// 詞綴：一般敵人身上的特殊身分，名字前面會掛上。key 寫成 'zombie+guard'
const AFFIX = {
  guard:  { n: '護衛', c: '#80c0ff', d: '身邊（藍色圈圈裡）的其他敵人受到的傷害少四成。先打倒他，或挑圈外的打。' },
  healer: { n: '招魂', c: '#7fe07f', d: '每隔一次行動就不攻擊，改幫其他敵人回復兩成生命。最好優先打倒。' },
  charge: { n: '蓄力', c: '#ffb040', d: '先蓄力一次不攻擊，下一次打 2.5 倍。凍住、石像、睡著會打斷蓄力，恐懼也會讓這一下減半。' },
  bomb:   { n: '爆裂', c: '#ff6040', d: '倒下時會爆炸，紅色圈圈裡的敵人和神魔都會受傷（神魔不會被炸死）。趁他擠在敵人堆裡時打倒他。' },
};
const GUARD_R = 150, BOMB_R = 150;
// 給一般敵人隨機掛上 n 個詞綴（精英、魔王不掛）
function withAffixes(keys, n) {
  const idx = keys.map((k, i) => i).filter((i) => !keys[i].includes('+') && FOES[keys[i]] && !FOES[keys[i]].elite);
  for (let j = idx.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1)); [idx[j], idx[r]] = [idx[r], idx[j]]; }
  const out = keys.slice(), names = Object.keys(AFFIX);
  idx.slice(0, n).forEach((i, j) => { out[i] += '+' + names[(Math.floor(Math.random() * names.length) + j) % names.length]; });
  return out;
}
const guardOf = (u) => u.side === 'enemy' && foes && foes.find((o) => o !== u && !o.dead && o.affix === 'guard' && dist(o, u) < GUARD_R);
const atkOf = (e) => (e.charged ? Math.round(e.atk * 2.5) : e.atk);

let run, cfg, heroes, foes, chains = [], path = [], closed, hits = [], hitAt = [], inside = new Set(), drawing, busy, effects, turn, who = -1, skillIdx = 0;
// trails：這一回合大家畫過的線（換回合就清掉）；bolts：遠程招飛出去的光球；zz：折線每個敵人身上的轉彎紀錄
let trails = [], bolts = [], zz = new Map();

// 開打一層。c：
//   floor 第幾層、title 標題、note 開場的說明（可省略）
//   party 出戰的三位 [{ id, hp, maxHp, gear: [裝備], tag: '今世' 之類的標籤（可省略）, res: 帶進來的元寶之類（可省略） }]，順序就是出手順序
//   foes 敵人 [key]、scale 敵人強度倍率、up { dmg 每一下多幾傷害, ink 墨水倍率 }
//   gearButton 開場框裡「整理裝備」按下去要做什麼（可省略，換完裝備由呼叫的人重新 start 這一層）、onEnd({ win, hp: {id: 生命}, res: {id: 元寶之類}, kills, exp }) 打完
function start(c) {
  gen++;
  cfg = c;
  run = { rnd: 0, floor: c.floor, burnDmg: 3, markDmg: 2, exposeDmg: 3, stoneAt: 3, lostAt: 5, madDmg: 1, madCap: 5, shardN: 2, up: { dmg: 0, ink: 1, ...(c.up || {}) }, executes: 0 };
  heroes = c.party.map((p) => ({ ...HEROES[p.id], id: p.id, tag: p.tag || '', side: 'ally', art: (p.gear || []).some((g) => baseOf(g) === 'ex_' + p.id) && ART[p.id + '-ex'] ? p.id + '-ex' : p.id, gear: p.gear || [], maxHp: p.maxHp, hp: Math.max(0, Math.min(p.maxHp, p.hp)), dead: p.hp <= 0, soul: 0, sealed: false, faded: p.hp <= 0, dmgMul: p.dmgMul || 1, x: 0, y: 0, shield: 0, flash: 0, cds: [0, 0, 0, 0], anim: null, taunt: false, res: p.res || 0, wine: 0, lv: p.lv || 99, picks: p.picks || {} }));
  preloadArt(heroes.map((h) => h.art));
  // 等級：招式複製一份給強化改，再套上選過的強化
  for (const h of heroes) { h.skills = h.skills.map((sk) => ({ ...sk })); h.perks = perksOf(h.id, h.lv, h.picks); }
  for (const h of heroes) for (const p of h.perks) if (p.setup) p.setup(h);
  const k = c.scale || 1;
  // 追債人：債越多越強（債 5 以上每多 1 點，生命攻擊再 +6%）
  const kk = (key) => k * (key === 'debtor' ? 1 + 0.06 * Math.max(0, (c.debt || 0) - 5) : 1);
  foes = c.foes.map((full) => { const [key, affix] = full.split('+'); return { key, ...FOES[key], ...(affix ? { affix, name: AFFIX[affix].n + '・' + FOES[key].name } : {}), side: 'enemy', maxHp: Math.round(FOES[key].hp * kk(key)), hp: Math.round(FOES[key].hp * kk(key)), atk: Math.round(FOES[key].atk * kk(key) * (c.atkMul || 1)), charged: false, healTurn: 0, dead: false, frozen: false, confused: false, frost: 0, red: false, burn: 0, fear: false, mark: false, exposed: false, book: false, stone: 0, stun: false, lost: 0, flash: 0, x: 0, y: 0, acts: 0, dodged: false, headAt: null }; });
  setTheme(c.theme || themeOf(c.floor), (c.foes || []).some((k) => FOES[k.split('+')[0]] && FOES[k.split('+')[0]].boss));
  place(true);
  effects = []; trails = []; bolts = []; shards = []; zones = []; chains = []; turn = 0; who = -1; busy = false; demo = null; curse = 1; gearNewRound(true);
  renderHelp();
  nextHero();
  const kinds = [...new Set(foes.filter((e) => e.chains).map((e) => e.chainKind || 'chain'))];
  const sps = [...new Set(foes.filter((e) => e.sp).map((e) => `<b>${FOES[e.key].name}</b>：${e.sp}`))];
  for (const a of [...new Set(foes.filter((e) => e.affix).map((e) => e.affix))]) sps.push(`<b style="color:${AFFIX[a].c}">${AFFIX[a].n}</b>：${AFFIX[a].d}`);
  const boss = foes.find((e) => e.boss), elite = foes.find((e) => e.elite);
  showBox(`<h2>${c.title || `第 ${c.floor} 層`}</h2>
    <p>敵人：${foes.map((e) => e.name).join('、')}</p>
    ${c.note || ''}
    ${boss || elite ? `<p>${(boss || elite).d}</p>` : '<p>三位神魔輪流上場。輪到誰，就從下面選他的一招，照那招的畫法在戰場上畫，畫好按出招。</p>'}
    ${sps.map((t) => `<p class="muted">${t}</p>`).join('')}
    ${kinds.includes('chain') ? '<p class="muted">典獄長每次行動都會先<b>甩出鎖鏈</b>擋在戰場中間。直線和自由線碰到鎖鏈就會被剪斷，畫圈不受影響；典獄長倒下，鎖鏈就消失。</p>' : ''}
    ${kinds.includes('tree') ? '<p class="muted">林投姐每次行動都會先長出樹根。直線和自由線碰到<b>樹根</b>（咖啡色、長葉子）就會被剪斷，畫圈不受影響。</p>' : ''}
    ${kinds.includes('water') ? '<p class="muted">水鬼每次行動都會先潑出水窪。近身招式的線碰到<b>水窪</b>（藍色一灘水）就會被剪斷，遠程招不受影響。</p>' : ''}
    <div class="box-foot"><button class="btn primary wide ok">開始</button></div>`);
  $('.box .ok').onclick = hideBox;
  tutIntro();
  if (foes.some((e) => e.key === 'debtor')) lesson('debtor');
  if (c.gearButton) {
    const b = Object.assign(document.createElement('button'), { className: 'btn wide', textContent: '整理裝備' });
    b.onclick = () => c.gearButton();
    ($('.box .box-foot') || $('.box')).appendChild(b);
  }
}

// 站位：每一輪大家都換位置，路線每次都要重想
function place(first) {
  const spots = [];
  for (const e of [...heroes, ...foes]) {
    if (e.dead) continue;
    let best = null;
    for (let t = 0; t < 60; t++) {
      const p = e.side === 'ally' ? { x: rnd(60, 290), y: rnd(310, 660) } : { x: rnd(250, 548), y: e.high ? rnd(300, 400) : rnd(310, 660) };
      if (!spots.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 120)) { best = p; break; }
      best = best || p;
    }
    spots.push(best);
    if (first) { e.x = best.x; e.y = best.y; } else { e.from = { x: e.x, y: e.y }; e.to = best; }
  }
}

// 換下一位神魔上場；三位都輪過一次就算一輪，大家換位置
async function nextHero() {
  if (!heroes.some((h) => !h.dead)) return;
  let n = who, fresh = who < 0;
  for (;;) {
    n = (n + 1) % heroes.length;
    if (n === 0 && !fresh) { await newRound(); fresh = true; if (foes.every((e) => e.dead)) return winFloor(); }
    const x = heroes[n];
    if (x.dead) continue;
    if (x.carried) { x.carried = false; float(x, '被抓走了，跳過', '#d0b0ff', 18); await wait(500); continue; }
    break;
  }
  who = n; turn++;
  const h = heroes[who];
  h.cds = h.cds.map((c) => Math.max(0, c - 1));
  h.moved = false; moving = false;
  skillIdx = 0;
  if (fresh) for (const e of foes) if (!e.dead) setIntent(e);
  clearPath(); renderSkills();
}

async function newRound() {
  run.rnd++;
  gearNewRound();
  trails = [];
  // 上一輪的紅線、現出原形先清掉，再跑每輪開始的被動（月老綁紅線、奧丁的渡鴉才不會馬上被清掉）
  for (const e of foes) { e.frost = Math.max(0, e.frost - 1); e.red = false; e.exposed = false; }
  for (const h of heroes) { h.taunt = false; if (h.round) h.round(h); if (!h.dead) for (const p of h.perks) if (p.round) p.round(h); }
  // 靈魂只撐幾輪，沒人救就魂散
  for (const h of heroes) if (h.dead && h.soul > 0 && --h.soul === 0) { h.faded = true; float(h, '魂散', '#9fb0c0', 20); lesson('faded'); }
  // 瘋狂：每輪開始受「層數」傷害
  for (const e of foes) if (!e.dead && e.mad) { tickDmg(e, e.mad * run.madDmg, '#3fb8a0'); fxPush({ type: 'burst', x: e.x, y: e.y - 46, color: '#3fb8a0', dur: 450, seed: 4 }); }
  // 燃燒：每輪開始燒 3
  for (const e of foes) if (!e.dead && e.burn) { e.burn--; tickDmg(e, run.burnDmg, '#ff8a30'); fxPush({ type: 'burst', x: e.x, y: e.y - 46, color: '#ff8a30', dur: 450, seed: 2 }); }
  freeSouls();
  fleeCheck();
  spawnShards();
  // 新的一輪：敵人退回右邊重整隊形，神魔留在上一手停下的位置
  await Promise.all(foes.filter((e) => !e.dead).map((e) => e.x < 330 || (e.high && e.y > 420) ? moveTo(e, { x: rnd(340, 545), y: e.high ? rnd(300, 400) : e.y }, 0.8).then(() => { e.face = -1; }) : null));
  // 澤西惡魔：瞬間移動到別的地方
  for (const e of foes) if (!e.dead && e.blink) { fxPush({ type: 'ring', x: e.x, y: e.y - 46, color: '#c080ff', dur: 400 }); e.x = rnd(260, 545); e.y = rnd(320, 650); fxPush({ type: 'ring', x: e.x, y: e.y - 46, color: '#c080ff', dur: 400 }); }
  await settle();
}

function setIntent(e) {
  const a = heroes.filter((h) => !h.dead);
  // 搶魂：場上有還沒人去抓的靈魂，先去抓
  if (e.seize) {
    const s = heroes.find((h) => h.dead && h.soul > 0 && !foes.some((o) => o !== e && !o.dead && o.intent && o.intent.seize === h));
    if (s) { e.intent = { seize: s, dmg: 0 }; lesson('seize'); return; }
  }
  // 招魂：每隔一次行動幫同伴回血；蓄力：沒蓄力就先蓄力
  if (e.affix === 'healer' && ++e.healTurn % 2 === 0 && foes.some((o) => o !== e && !o.dead && o.hp < o.maxHp)) { e.intent = { heal: true, dmg: 0, label: '招魂' }; return; }
  if (e.affix === 'charge' && !e.charged) { e.intent = { charge: true, dmg: 0, label: '蓄力' }; return; }
  const tank = a.find((h) => h.taunt);
  if (tank && !e.elite) { e.intent = { target: tank, dmg: atkOf(e) }; return; }
  e.acts++;
  if (e.head) e.headAt = { x: rnd(120, 520), y: rnd(300, 600) };
  if (e.gust && e.acts % 2 === 0) { e.intent = { all: true, dmg: Math.round(e.atk * 0.6), label: '狂風', gust: true }; return; }
  if (e.curse && e.acts % 2 === 0) { e.intent = { all: true, dmg: Math.round(e.atk * 0.5), label: '紅眼', curse: true }; return; }
  if (e.carry && e.acts % 3 === 0) { e.intent = { target: pick(a), dmg: e.atk, carry: true }; return; }
  // 審判官每 3 次行動審判全隊；追殺者專挑生命最少的
  if (e.judge && e.acts % 3 === 0) { e.intent = { all: true, dmg: Math.round(e.atk * 0.8), judge: true }; return; }
  if (e.gaze && Math.random() < e.gaze) { e.intent = { all: true, dmg: Math.round(e.atk * 0.6) }; return; }
  const low = a.slice().sort((x, y) => x.hp - y.hp)[0];
  e.intent = { target: e.twice || e.rip ? low : (!e.elite && tank) || pick(a), dmg: atkOf(e), twice: e.twice };
}

// 典獄長、水鬼、林投姐在自己的回合把障礙物甩到戰場中間：舊的收回、換新的，死掉就全部消失
const THROW = { chain: ['甩出鎖鏈！', '#c8c4d8'], water: ['潑出水窪！', '#6ab0e8'], tree: ['長出樹根！', '#7fbf5a'] };
function makeChains(w) {
  chains = chains.filter((c) => c.owner !== w);
  const kind = w.chainKind || 'chain', born = performance.now();
  for (let i = 0; i < w.chains; i++) {
    let x, y, n = 0;
    do { x = rnd(220, 330); y = rnd(300, 640); } while (n++ < 12 && chains.some((o) => Math.hypot((o.x1 + o.x2) / 2 - x, (o.y1 + o.y2) / 2 - y) < 110));
    const a = rnd(-1.3, 1.3), L = 160, from = { x: w.x - 20, y: w.y - 50 };
    if (kind === 'water') chains.push({ x1: x, y1: y, x2: x, y2: y, cx: x, cy: y, rx: 50, ry: 38, kind, owner: w, born, from, edge: Array.from({ length: 24 }, () => rnd(-0.06, 0.06)) });
    else chains.push({ x1: x - Math.cos(a) * L / 2, y1: y - Math.sin(a) * L / 2, x2: x + Math.cos(a) * L / 2, y2: y + Math.sin(a) * L / 2, kind, owner: w, born, from });
  }
}
async function throwChains(w) {
  if (!w.chains || w.dead) return;
  const [t, col] = THROW[w.chainKind || 'chain'];
  w.lunge = performance.now(); float(w, t, col, 20); sfx('snap');
  makeChains(w);
  await wait(700);
}
const CHAIN_FLY = 500;
// 這一招的線會被哪些東西剪斷（水窪只剪近身招）
const cutters = () => (hero().noCut ? [] : chains.filter((c) => !c.owner.dead && (c.kind !== 'water' || skill().melee)));

const hero = () => heroes && heroes[who];
const skill = () => hero().skills[skillIdx];
const inkMax = () => Math.round(skill().len * run.up.ink * (hero().ink || 1) * (hero().inkBuff || 1) * (wears(hero(), 'ex_wukong') && lineShape(skill()) ? 1.5 : 1) * (1 + gstat(hero(), 'ink') + (hero().kInk || 0)) * curse);
function clearPath() { path = []; hits = []; dashMissed = []; hitAt = []; inside = new Set(); zz = new Map(); closed = false; drawing = false; crossMemo = null; updateUi(); }

// ───── 畫線 ─────
const center = (u) => ({ x: u.x, y: u.y - 46 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function toCanvas(ev) { const r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * (H - VIEW_Y) / r.height + VIEW_Y }; }
function segHitsCircle(a, b, c, r) {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / L));
  return Math.hypot(a.x + dx * t - c.x, a.y + dy * t - c.y) < r;
}
function segCross(a, b, c, d) {
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
// 線 a→b 碰到障礙物的話，回傳被剪斷的那一點；沒碰到回傳 null。水窪是一灘圓的，線從外面走進去就斷
function cutHit(a, b, c) {
  if (c.kind === 'water') {
    const q = (p) => ({ x: (p.x - c.cx) / c.rx, y: (p.y - c.cy) / c.ry }), A = q(a), B = q(b);
    if (A.x * A.x + A.y * A.y <= 1) return null;
    const dx = B.x - A.x, dy = B.y - A.y, aa = dx * dx + dy * dy, bb = 2 * (A.x * dx + A.y * dy), cc = A.x * A.x + A.y * A.y - 1, D = bb * bb - 4 * aa * cc;
    if (!aa || D < 0) return null;
    const t = (-bb - Math.sqrt(D)) / (2 * aa);
    return t >= 0 && t <= 1 ? { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t } : null;
  }
  return segCross(a, b, { x: c.x1, y: c.y1 }, { x: c.x2, y: c.y2 }) ? cutAt(a, b, c) : null;
}
function cutAt(a, b, c) {
  // 線和鎖鏈的交點
  const x1 = a.x, y1 = a.y, x2 = b.x, y2 = b.y, x3 = c.x1, y3 = c.y1, x4 = c.x2, y4 = c.y2;
  const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4); if (!den) return b;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
  return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t };
}
function inPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
const pathLen = () => path.reduce((s, p, i) => i ? s + dist(p, path[i - 1]) : 0, 0);
const living = () => [...heroes, ...foes].filter((u) => !u.dead);

// 直線：從神魔身上往手指方向拉，最長 len，碰到戰場邊或鎖鏈就停（八咫鏡會反射、青龍偃月刀斬殺後會延長）
function straight(to) {
  const h = hero(), s = center(h), d = dist(s, to) || 1, dir = { x: (to.x - s.x) / d, y: (to.y - s.y) / d };
  path = rayPath(s, dir, Math.min(d, inkMax()));
  hits = lineHits();
  if (wears(h, 'ex_guangong')) for (let k = 0, extra = 0; k < 4; k++) {
    const want = 160 * lineKills(); if (want <= extra) break;
    extra = want; path = rayPath(s, dir, Math.min(d, inkMax()), extra); hits = lineHits();
  }
  // 衝刺：只砍第一個敵人，線停在他身上
  const first = skill().shape === 'dash' && hits.find((u) => u.side === 'enemy');
  dashMissed = [];
  if (first) {
    const before = soulHits();
    const L = along(first);
    hits = hits.filter((u) => u === first || (u.side === 'ally' && along(u) < L));
    path = cutPath(path, L);
    // 衝刺停在敵人身上：被敵人擋在後面的靈魂救不到，提醒一下
    const after = soulHits();
    dashMissed = before.filter((u) => !after.includes(u));
  }
}
let dashMissed = [];
function cutPath(pts, L) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], d = dist(a, pts[i]);
    if (d >= L) { out.push({ x: a.x + (pts[i].x - a.x) * L / (d || 1), y: a.y + (pts[i].y - a.y) * L / (d || 1) }); break; }
    out.push(pts[i]); L -= d;
  }
  return out;
}
// 連點：點到誰就把誰串進來
function tapAt(p) {
  const sk = skill(), h = hero();
  const u = living().filter((x) => x !== h && (sk.any || x.side === 'enemy')).sort((a, b) => dist(center(a), p) - dist(center(b), p))[0];
  if (!u || dist(center(u), p) > hitR() + 18) { tip(`點<b>${sk.any ? '敵人或隊友' : '敵人'}身上</b>，把他們串起來。`); return; }
  if (hits.includes(u)) { tip('已經串過他了，點別人。'); return; }
  if (hits.length >= sk.max) { tip(`最多串 ${sk.max} 個，不滿意按重畫。`); return; }
  if (!path.length) path = [center(h)];
  hits.push(u); hitAt.push(path.length); path.push(center(u)); crossMemo = null;
  updateUi();
}

cv.addEventListener('pointerdown', (ev) => {
  if (flying && !$('.overlay').classList.contains('show')) { flying(toCanvas(ev)); return; }
  demo = null;
  if (busy || !heroes || $('.overlay').classList.contains('show')) return;
  if (moving) { walkTo(toCanvas(ev)); return; }
  const p = toCanvas(ev), sk = skill(), h = hero();
  pressStart(p, sk.shape === 'tap');
  if (sk.shape === 'tap') return;
  clearPath();
  if (sk.shape !== 'circle' && dist(center(h), p) > HIT_R + 16) { tip(`這招要從<b>${h.name}身上</b>開始畫（腳下有金色光圈的那位）。`); return; }
  drawing = true; sfx('draw');
  if (lineShape(sk)) straight(p);
  else if (freeShape(sk)) path = [center(h)];
  else path = [p];
  cv.setPointerCapture(ev.pointerId);
  updateUi();
});
cv.addEventListener('pointermove', (ev) => {
  pressMove(toCanvas(ev));
  if (!drawing) return;
  const p = toCanvas(ev), sk = skill();
  crossMemo = null;
  if (lineShape(sk)) { straight(p); updateUi(); return; }
  const last = path[path.length - 1], d = dist(p, last);
  if (d < 6) return;
  const used = pathLen(), max = inkMax();
  if (used + d > max) { const k = (max - used) / d; p.x = last.x + (p.x - last.x) * k; p.y = last.y + (p.y - last.y) * k; }
  if (freeShape(sk)) {
    for (const c of cutters()) { const cut = cutHit(last, p, c); if (!cut) continue; path.push(cut); fxPush({ type: 'snap', x: p.x, y: p.y, dur: 600 }); sfx('snap'); drawing = false; updateUi(); tip(`紅線被<b>${CUT[c.kind][0]}</b>剪斷了。`); return; }
    path.push(p);
    if (sk.shape === 'zigzag') zigzagStep(last, p);
    // 線每「穿進」敵人一次就多打一下；隊友只算一次
    else for (const u of living()) {
      if (u === hero()) continue;
      const touch = segHitsCircle(last, p, center(u), hitR());
      if (touch && !inside.has(u) && (u.side === 'enemy' || !hits.includes(u))) { hits.push(u); hitAt.push(path.length - 1); }
      if (dist(p, center(u)) < hitR()) inside.add(u); else inside.delete(u);
    }
  } else path.push(p);
  if (pathLen() >= max - 0.5) endDraw();
  updateUi();
});
const zzCount = () => hits.filter((x) => x.side === 'enemy').length;
const zzNote = (p, text, color, size) => fxPush({ type: 'text', x: p.x, y: p.y - 30, text, color, size, dur: 900 });
// 折線畫成一段一段的直線：把手指的軌跡化簡成轉角（Ramer–Douglas–Peucker）
function corners(pts, eps = 16) {
  if (pts.length < 3) return pts.slice();
  const a = pts[0], b = pts[pts.length - 1], L = dist(a, b) || 1;
  let k = 0, far = -1;
  for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], d = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L; if (d > far) far = d, k = i; }
  if (far < eps) return [a, b];
  return [...corners(pts.slice(0, k + 1), eps).slice(0, -1), ...corners(pts.slice(k), eps)];
}
// 自由線畫成滑順曲線（經過每段中點的二次曲線）
function smoothPath(pts) {
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
  const z = pts[pts.length - 1]; g.lineTo(z.x, z.y);
}
// 折線：線每穿進敵人一次算過一關，在敵人身上轉彎（超過 60 度）再多一關；隊友經過算一次
function zigzagStep(a, b) {
  const L = dist(a, b) || 1, d = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, cap = skill().cap || 5;
  for (const u of living()) {
    if (u === hero()) continue;
    if (u.side === 'ally') { if (!hits.includes(u) && segHitsCircle(a, b, center(u), hitR())) hits.push(u), hitAt.push(path.length - 1); continue; }
    const inNow = dist(b, center(u)) < hitR(), v = zz.get(u);
    // 一下子劃過去（這一段經過、但終點已經在外面）也算穿進一次
    if (!inNow && !v && segHitsCircle(a, b, center(u), hitR())) { if (hits.filter((x) => x.side === 'enemy').length < cap) { hits.push(u); hitAt.push(path.length - 1); } continue; }
    if (!inNow) { zz.delete(u); continue; }
    const full = hits.filter((x) => x.side === 'enemy').length >= cap;
    // 穿進敵人就算過一關
    if (!v) { zz.set(u, { d, done: false }); if (!full) { hits.push(u); hitAt.push(path.length - 1); zzNote(b, `第 ${zzCount()} 關`, '#fff', 15); } continue; }
    // 在敵人身上轉彎再多過一關
    if (!v.done && v.d.x * d.x + v.d.y * d.y < 0.5 && !full) {
      v.done = true; hits.push(u); hitAt.push(path.length - 1);
      fxPush({ type: 'ring', x: b.x, y: b.y, color: '#ffe070', dur: 400 });
      zzNote(b, `轉彎 +1・第 ${zzCount()} 關`, '#ffe070', 18); sfx('click');
    }
  }
}
function endDraw() {
  if (!drawing) return;
  drawing = false;
  crossMemo = null;
  if (skill().shape === 'circle') {
    // 頭尾要夠近才算圈起來
    closed = path.length > 8 && dist(path[0], path[path.length - 1]) < Math.max(90, pathLen() * 0.25);
    hits = closed ? living().filter((u) => inPoly(center(u), path) || inPoly({ x: u.x, y: u.y - 10 }, path)) : [];
  }
  updateUi();
  if (skill().shape === 'circle' && !closed) tip('圈沒有<b>收口</b>，頭尾要接起來，再畫一次。');
}
cv.addEventListener('pointerup', (ev) => {
  endDraw();
  const pr = pressEnd();
  if (!pr || busy || $('.overlay').classList.contains('show')) return;
  // 連點招式：點一下是選目標（長按才看說明）；其他招式：點一下角色就看說明
  if (skill().shape === 'tap') tapAt(pr.p);
  else if (pr.tap && pr.u) { clearPath(); showInfo(pr.u); }
});
cv.addEventListener('pointercancel', () => { endDraw(); pressEnd(); });

// 狀態名稱：預覽拆項時用來說明「因為敵人身上有什麼，所以多打」
const STATUS_N = [['confused', '錯亂'], ['fear', '恐懼'], ['burn', '燃燒'], ['frozen', '凍住'], ['frost', '霜'], ['mark', '標記'], ['exposed', '現形'], ['mad', '瘋狂'], ['lost', '迷途'], ['book', '生死簿'], ['red', '紅線'], ['stone', '石化']];
// 預覽和出招用同一份結果：每一下都記著傷害怎麼來的（parts），出招時直接照這個數字打，不再另外加減
function results() {
  const h = hero(), en = hits.filter((u) => u.side === 'enemy'), al = hits.filter((u) => u.side === 'ally');
  // 記帳：每一步之後，傷害和帳不合的差額記在這一步的名字下
  const book = (label) => { res = res.map((s) => {
    if (!s.dmg && !(s.parts && s.parts.length)) return s;
    const sum = (s.parts || []).reduce((a, p) => a + p[1], 0), d = (s.dmg || 0) - sum;
    return d ? { ...s, parts: [...(s.parts || []), [typeof label === 'function' ? label(s) : label, d]] } : s;
  }); };
  let res = skill().run(en, al, h);
  // 基礎傷害裡因為敵人狀態多出來的部分（例如錯亂中的改受 13），拆成「錯亂 +5」
  const plainU = new Map(en.map((u) => [u, Object.assign(Object.create(u), Object.fromEntries(STATUS_N.map(([k]) => [k, typeof u[k] === 'number' ? 0 : false])))]));
  let plain = null;
  try { plain = skill().run(en.map((u) => plainU.get(u)), al, h); } catch (e) { plain = null; }
  res = res.map((s, i) => {
    if (!s.dmg || s.u.side !== 'enemy') return s;
    const p = plain && plain.length === res.length && plain[i] && plain[i].u === plainU.get(s.u) ? plain[i].dmg || 0 : s.dmg;
    const d = s.dmg - p, why = STATUS_N.filter(([k]) => s.u[k]).map(([, n]) => n).join('、') || '狀態';
    return { ...s, parts: d && p ? [['基礎', p], [why, d]] : [['基礎', s.dmg]] };
  });
  const altar = Math.min(run.up.altar || 0, run.up.dmg);
  if (run.up.dmg - altar) { res = res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + run.up.dmg - altar } : s)); book('前世強化'); }
  if (altar) { res = res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + altar } : s)); book('血祭壇'); }
  if (h.wine) { res = res.map((s) => (s.dmg ? { ...s, dmg: s.dmg + h.wine } : s)); book('酒'); }
  if (h.mod) { res = res.map((s) => h.mod(h, s)); book(h.passive ? h.passive.n : '被動'); }
  for (const p of h.perks) if (p.mod) { res = res.map((s) => p.mod(h, s, skillIdx)); book(p.n || '強化'); }
  // 七日之期：被標記的敵人每一下 +2
  res = res.map((s) => (s.dmg && s.u.mark ? { ...s, dmg: s.dmg + run.markDmg } : s)); book('標記');
  // 火眼金睛：現出原形的敵人每一下 +3
  res = res.map((s) => (s.dmg && s.u.exposed ? { ...s, dmg: s.dmg + run.exposeDmg } : s)); book('現形');
  for (const x of heroes) if (!x.dead) for (const p of x.perks) if (p.aura) { res = res.map(p.aura); book(p.n || x.name); }
  if (h.post) { res = h.post(h, res); book(h.passive ? h.passive.n : '被動'); }
  const xn = crossings().length;
  if (xn && skill().xc) { res = skill().xc.fx(res, xn, h, en, al); book('交會加成'); }
  res = gearResults(h, res); book('裝備');
  res = res.map(foeMod); book((s) => s.nope || (s.half ? '只吃一半' : '敵人特性'));
  // 屠魔詞綴：打精英、魔王（出招打中的那一下才算）
  const el = gstat(h, 'elite');
  if (el) { res = res.map((s) => (s.dmg && s.u.side === 'enemy' && s.u.elite ? { ...s, dmg: Math.round(s.dmg * (1 + el)) } : s)); book('屠魔'); }
  if (h.dmgMul !== 1) { res = res.map((s) => (s.dmg && s.u.side === 'enemy' ? { ...s, dmg: Math.round(s.dmg * h.dmgMul) } : s)); book('圖鑑'); }
  // 硬殼：每一下少受幾點傷害（最少 1）
  res = res.map((s) => (s.dmg && s.u.armor ? { ...s, dmg: Math.max(1, s.dmg - s.u.armor) } : s)); book('硬殼');
  // 護衛：被護著的敵人少受四成
  res = res.map((s) => (s.dmg && guardOf(s.u) ? { ...s, dmg: Math.max(1, Math.ceil(s.dmg * 0.6)), guarded: true } : s)); book('護衛');
  // 人面犬這種會閃的：第一下一定閃開
  const dodged = new Set();
  res = res.map((s) => { if (!s.dmg || !s.u.dodge || s.u.dodged || dodged.has(s.u)) return s; dodged.add(s.u); return { ...s, dmg: 0, dodge: true, parts: [['閃開', 0]] }; });
  // 紅線交會：交叉點附近的敵人各受 6 傷害
  for (const c of crossings()) for (const e of foes) if (!e.dead && dist(center(e), c) < 90) res.push({ u: e, dmg: 6, cross: c, parts: [['紅線交會', 6]] });
  // 詞綴「交會」：交叉點再炸一圈
  const xb = gstat(h, 'xboom');
  if (xb) for (const c of crossings()) for (const e of foes) if (!e.dead && dist(center(e), c) < 130) res.push({ u: e, dmg: xb, cross: c, xboom: true, parts: [['交會爆炸', xb]] });
  return res.map((s) => ({ ...s, pre: true }));
}
// 一下的拆項文字：「基礎 8＋錯亂 5＋血祭壇 2」
const partsText = (s) => (s.parts || []).filter((p) => p[1] || p[0] === '閃開').map(([n, v], i) => (n === '閃開' ? '閃開' : `${i ? (v < 0 ? '−' : '＋') : ''}${n} ${Math.abs(v)}`)).join('');

// 敵人特性改傷害：吊死鬼、天邪鬼、姑獲鳥、杜拉漢；餓鬼不吃狀態
function foeMod(s) {
  const u = s.u, sk = skill();
  if (u.side !== 'enemy') return s;
  if (u.noStatus && (s.red || s.frost || s.freeze)) s = { ...s, red: false, frost: 0, freeze: false, nope: s.dmg ? '' : '不吃這套' };
  if (!s.dmg) return s;
  if (u.high && sk.melee) return { ...s, dmg: 0, nope: '搆不到' };
  let half = false;
  if (u.circleOnly && sk.shape !== 'circle') half = true;
  if (u.rtl && path.length > 1) {
    const c = center(u); let best = 1e9, dx = 0;
    for (let i = 1; i < path.length; i++) { const m = { x: (path[i - 1].x + path[i].x) / 2, y: (path[i - 1].y + path[i].y) / 2 }, d = dist(m, c); if (d < best) { best = d; dx = path[i].x - path[i - 1].x; } }
    if (dx >= 0) half = true;
  }
  if (u.head && u.headAt && !(closed ? inPoly(u.headAt, path) : path.some((p, i) => i && segHitsCircle(path[i - 1], p, u.headAt, hitR())))) half = true;
  return half ? { ...s, dmg: Math.max(1, Math.ceil(s.dmg / 2)), half: true } : s;
}

// 這一招的線和這回合隊友留下的線交叉的地方（最多 3 處）
let crossMemo = null;
function crossings() {
  if (crossMemo) return crossMemo;
  const h = hero(), out = [];
  const segs = (pts, loop) => { const r = []; for (let i = 1; i < pts.length; i++) r.push([pts[i - 1], pts[i]]); if (loop && pts.length > 2) r.push([pts[pts.length - 1], pts[0]]); return r; };
  if (path.length > 1 && !drawing) {
    const mine = segs(path, skill().shape === 'circle' && closed);
    for (const t of trails) {
      if (t.owner === h) continue;
      for (const [a, b] of mine) for (const [c, d] of segs(t.pts, t.loop)) {
        if (!segCross(a, b, c, d)) continue;
        const p = cutAt(a, b, { x1: c.x, y1: c.y, x2: d.x, y2: d.y });
        if (out.length < 3 && !out.some((q) => dist(q, p) < 60)) out.push({ ...p, owner: t.owner });
      }
    }
  }
  return (crossMemo = out);
}
// 這一招會觸發誰的天賦：線穿過的隊友，加上被交會到的線的主人
function talentsHit() {
  const h = hero(), s = new Set(hits.filter((u) => u.side === 'ally' && u !== h && !u.dead));
  for (const c of crossings()) if (!c.owner.dead) s.add(c.owner);
  return [...s].filter((t) => t.lv >= TALENT_LV);
}
function fireTalents(list, h) {
  const later = [], en = [...new Set(hits.filter((u) => u.side === 'enemy' && !u.dead))];
  for (const t of list) {
    float(t, t.talent.n, t.color, 20);
    fxPush({ type: 'ring', x: t.x, y: t.y - 46, color: t.color, dur: 600 });
    const c = { h, en, later: (f) => later.push(f) };
    if (t.talentFx) t.talentFx(t, c);
    for (const p of t.perks) if (p.talent) p.talent(t, c);
  }
  return later;
}

// ───── 出招 ─────
async function go() {
  if (busy || drawing) return;
  if (!hits.length && !soulHits().length) return pass();
  const h = hero(), sk = skill(), steps = results(), tal = talentsHit(), cx = crossings(), saves = soulHits();
  busy = true; casting = true; updateUi(); renderSkills();
  gearLink(h);
  h.cds[skillIdx] = (sk.cd || 0) + 1;
  if (sk.spendRes) h.res = 0;
  h.wine = 0;
  float(h, sk.name, h.color, 26);
  const cst = fxStyle(h, sk);
  if (cst.tier === 2) { ultBand(h, sk, cst); await wait(380); }
  run.glow = { t0: performance.now(), ms: 350 };
  const later = fireTalents(tal, h);
  const self = steps.filter((x) => x.u === h && !x.cross), others = steps.filter((x) => x.u !== h && !x.cross);
  if (sk.shape === 'circle') {
    // 畫圈：近身招跳到圈的中間施法，遠程招站在原地施法；圈裡的目標一起中
    const c = path.reduce((a, p) => ({ x: a.x + p.x / path.length, y: a.y + p.y / path.length }), { x: 0, y: 0 });
    if (sk.melee) { await moveTo(h, { x: c.x, y: c.y + 46 }, 1.1, true); await skillAnim(h, sk); }
    else {
      // 遠程畫圈：先蓄力，射一發到圈中間，再在整個圈炸開
      h.face = c.x < h.x ? -1 : 1;
      await windUp(h, sk);
      const b = newBolt(h); bolts.push(b);
      await moveTo(b, { x: c.x, y: c.y + 46 }, 0.6); b.moving = false;
      bolts = bolts.filter((x) => x !== b);
      fxPush({ type: 'area', poly: path.slice(), color: h.color, dur: 600 });
      fxPush({ type: 'burst', x: c.x, y: c.y, color: h.color, dur: 600, seed: 1 });
      await wait(150);
    }
    for (const st of others) { if (st.u.dead) continue; apply(st); await wait(70); }
  } else {
    // 近身招：神魔沿著線跑過去，經過誰就對誰出招，停在線的終點（衝刺停在敵人面前）
    // 遠程招：神魔站著出手，招式化成光球沿著線飛過去
    const foot = densify(path).map((p) => ({ x: p.x, y: p.y + 46 }));
    const mover = sk.melee ? h : newBolt(h);
    if (!sk.melee) { h.face = path[1].x < path[0].x ? -1 : 1; await windUp(h, sk); bolts.push(mover); }
    const cum = [0]; for (let i = 1; i < foot.length; i++) cum.push(cum[i - 1] + dist(foot[i], foot[i - 1]));
    const at = (u) => { const c = { x: u.x, y: u.y }; let bi = 0, bd = 1e9; foot.forEach((p, i) => { const d = dist(p, c); if (d < bd) { bd = d; bi = i; } }); return Math.max(0, cum[bi] - 55); };
    // 自由線：照穿過的那一刻排；直線：照離起點的距離排
    const queue = new Map();
    if (freeShape(sk) || sk.shape === 'tap') hits.forEach((u, k) => { if (!queue.has(u)) queue.set(u, []); let L = 0; for (let i = 1; i <= Math.min(hitAt[k], path.length - 1); i++) L += dist(path[i], path[i - 1]); queue.get(u).push(Math.max(0, L - (sk.melee ? 55 : 0))); });
    const plan = others.map((st) => ({ st, s: queue.has(st.u) && queue.get(st.u).length ? queue.get(st.u).shift() : at(st.u) })).sort((a, b) => a.s - b.s);
    const speed = !sk.melee ? 0.6 : lineShape(sk) ? 1.5 : 0.85;
    let pos = 0;
    for (const { st, s: sAt } of plan) {
      // 敵人已經倒下，剩下對他的那幾下就不打了，直接往下一個目標
      if (st.u.side === 'enemy' && st.u.dead) continue;
      await travel(mover, foot, cum, pos, sAt, speed); pos = Math.max(pos, sAt);
      if (st.u.side === 'enemy' && sk.melee) { await skillAnim(h, sk, 0.55); apply(st); await wait(120); }
      else { if (st.u.side === 'enemy') fxPush({ type: 'ring', x: st.u.x, y: st.u.y - 46, color: '#fff', dur: 300 }); apply(st); await wait(st.u.side === 'enemy' && !sk.melee ? 160 : 60); }
    }
    if (sk.shape !== 'dash') await travel(mover, foot, cum, pos, cum[cum.length - 1], speed);
    bolts = bolts.filter((b) => b !== mover);
  }
  // 紅線交會：交叉點炸開
  for (const c of cx) {
    fxPush({ type: 'burst', x: c.x, y: c.y, color: '#ffe070', dur: 600, seed: 0 });
    fxPush({ type: 'ring', x: c.x, y: c.y, color: '#ff3048', dur: 600 });
    float({ x: c.x, y: c.y + 70 }, '紅線交會', '#ffe070', 20); sfx('cross');
    for (const st of steps.filter((x) => x.cross === c)) apply(st);
    // 詞綴「交會」：交叉點再炸一圈
    const xb = gstat(h, 'xboom');
    if (xb) fxPush({ type: 'ring', x: c.x, y: c.y, color: '#ff9a30', dur: 700 });
    await wait(250);
  }
  for (const st of self) apply(st);
  // 救魂：線穿過倒下隊友的靈魂，救回一半生命
  for (const u of saves) if (u.dead && u.soul > 0) { revive(u, h.saveHp ? h.saveHp(h, u) : Math.ceil(u.maxHp / 2), '救回來了'); if (h.onSave) h.onSave(h, u); await wait(200); }
  freeSouls();
  casting = false;
  h.moving = false;
  // 同一回合畫過的線都留著，換回合才清掉
  trails.push({ owner: h, pts: path.slice(), loop: sk.shape === 'circle' });
  later.forEach((f) => f());
  pickShards();
  await gearAfterMove(h, sk);
  await settle();
  await wait(350);
  run.glow = null; path = []; hits = [];
  if (foes.every((e) => e.dead)) return winFloor();
  // 三位神魔都出過招，敵人才行動
  if (heroes.some((x, i) => i > who && !x.dead && !x.carried)) { busy = false; return nextHero(); }
  await enemyTurn();
}

// 碰不到敵人也不會卡住：畫了線但沒碰到人，近身招就沿著線往前衝（不算出招、不進冷卻），遠程招或沒招可用就跳過這一手
const canAct = (h) => h.skills.some((sk, i) => !(h.cds[i] > 0) && h.lv >= SKILL_LV[i]);
const passText = () => (skill().melee && path.length > 1 && skill().shape !== 'circle' ? '往前衝' : '跳過這手');
async function pass() {
  const h = hero(), sk = skill();
  if (path.length < 2 && canAct(h) && skill() && !(h.cds[skillIdx] > 0) && h.lv >= SKILL_LV[skillIdx]) return;
  busy = true; updateUi();
  if (sk.melee && path.length > 1 && sk.shape !== 'circle') {
    const foot = densify(path).map((p) => clampPos({ x: p.x, y: p.y + 46 })), cum = [0];
    for (let i = 1; i < foot.length; i++) cum.push(cum[i - 1] + dist(foot[i], foot[i - 1]));
    float(h, '往前衝', '#c0c0c0', 20);
    await travel(h, foot, cum, 0, cum[cum.length - 1], 1.1);
    h.moving = false;
  } else { float(h, '跳過這手', '#c0c0c0', 20); await wait(300); }
  clearPath();
  await settle();
  await wait(250);
  path = []; hits = [];
  if (heroes.some((x, i) => i > who && !x.dead && !x.carried)) { busy = false; return nextHero(); }
  await enemyTurn();
}

const clampPos = (p) => ({ x: Math.max(40, Math.min(560, p.x)), y: Math.max(300, Math.min(675, p.y)) });

// 沿著線從 s0 走到 s1（線長的位置），走路動作、面向前進方向
function travel(h, foot, cum, s0, s1, speed) {
  if (s1 <= s0) return Promise.resolve();
  h.moving = true;
  const t0 = performance.now(), ms = (s1 - s0) / speed, my = gen;
  return new Promise((res) => {
    const f = () => {
      if (my !== gen) return;
      const k = Math.min(1, (performance.now() - t0) / ms), sNow = s0 + (s1 - s0) * k;
      let i = 1; while (i < cum.length - 1 && cum[i] < sNow) i++;
      const a = foot[i - 1], b = foot[i], seg = cum[i] - cum[i - 1] || 1, q = Math.min(1, Math.max(0, (sNow - cum[i - 1]) / seg));
      const p = clampPos({ x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q });
      if (Math.abs(p.x - h.x) > 0.5) h.face = p.x < h.x ? -1 : 1;
      h.x = p.x; h.y = p.y;
      k < 1 ? requestAnimationFrame(f) : res();
    };
    requestAnimationFrame(f);
  });
}

// 直接走到某個點
function moveTo(u, to, speed = 0.9, hop = false) {
  to = clampPos(to);
  const from = { x: u.x, y: u.y }, d = dist(from, to);
  if (d < 2) return Promise.resolve();
  u.moving = true; u.face = to.x < from.x ? -1 : 1;
  const t0 = performance.now(), ms = d / speed, my = gen;
  return new Promise((res) => {
    const f = () => {
      if (my !== gen) return;
      const k = Math.min(1, (performance.now() - t0) / ms);
      u.x = from.x + (to.x - from.x) * k; u.y = from.y + (to.y - from.y) * k;
      u.hop = hop ? Math.sin(k * Math.PI) * 40 : 0;
      if (k < 1) requestAnimationFrame(f); else { u.moving = false; u.hop = 0; res(); }
    };
    requestAnimationFrame(f);
  });
}

// 遠程招的飛行物：關公青色刀氣、月老紅心拖著紅線、雪女冰刺拖著霜
function newBolt(h) { const st = fxStyle(h, skill()); return { x: h.x, y: h.y, color: st.pal[0], kind: h.id, trail: [], st }; }
async function windUp(h, sk) {
  const st = fxStyle(h, sk);
  fxPush({ type: 'charge', u: h, color: st.pal[0], dur: 450 }); gatherFx(h, st); sfx('charge');
  await skillAnim(h, sk, 0.5);
  sfx('shoot');
}

// 播技能動作，等到出手那一格
async function skillAnim(h, sk, part = 0.6) {
  // 拿專屬兵器的圖只有 s1/s2/ult：月老這種舊圖用 punch/cast 的角色，照第幾招換
  const name = h.art.endsWith('-ex') && !/^(s1|s2|ult)$/.test(sk.anim) ? ['s1', 's2', 'ult'][h.skills.indexOf(sk)] || 's1' : sk.anim;
  const a = artAnim(h.art, name) || artAnim(h.art, 'punch');
  const total = a ? a.ms.reduce((x, y) => x + y, 0) : 500;
  h.moving = false;
  h.anim = { a, t0: performance.now() };
  await wait(total * part);
}

// 站太近的人往外推開，避免疊在一起
function settle() {
  const all = [...heroes, ...foes].filter((u) => !u.dead), want = new Map(all.map((u) => [u, { x: u.x, y: u.y }]));
  for (let it = 0; it < 20; it++) for (const a of all) for (const b of all) {
    if (a === b) continue;
    const pa = want.get(a), pb = want.get(b), d = dist(pa, pb);
    if (d < 120) { const k = (120 - d) / 2 / (d || 1), dx = (pa.x - pb.x || 1) * k, dy = (pa.y - pb.y) * k; Object.assign(pa, clampPos({ x: pa.x + dx, y: pa.y + dy })); Object.assign(pb, clampPos({ x: pb.x - dx, y: pb.y - dy })); }
  }
  return Promise.all(all.map((u) => { const w = want.get(u); if (dist(w, u) < 3) return null; const f = u.face; return moveTo(u, w, 0.5).then(() => { u.face = f; }); }));
}

function apply(s) {
  const u = s.u;
  if (u.dead) return;
  if (s.nope) float(u, s.nope, '#c0c0c0');
  // 出招的每一下（pre）在預覽時就把閃開、護衛、屠魔算好了，這裡照數字打，預覽多少就是多少
  if (s.pre) { if (s.dodge && u.dodge && !u.dodged) { u.dodged = true; float(u, '閃開', '#c0c0c0'); } }
  else if (s.dmg && u.dodge && !u.dodged) { u.dodged = true; float(u, '閃開', '#c0c0c0'); s = { ...s, dmg: 0 }; }
  if (s.red && !u.red) { u.red = true; setTimeout(() => float(u, '紅線', '#ff5c8d', 18), 120); }
  if (s.dmg && casting && u.side === 'enemy' && !s.shared && !s.linked && !s.cross) s = gearRoll(s);
  if (s.dmg && u.side === 'enemy' && !s.shared && !s.linked && !s.cross) {
    const h = hero();
    if (h.onHit) h.onHit(h, s);
    // 紅線：一個受傷，其他綁紅線的也受一半
    const v = Math.floor(s.dmg / 2);
    if (u.red && v > 0) for (const o of foes) if (o !== u && o.red && !o.dead) setTimeout(() => { fxPush({ type: 'thread', a: center(u), b: center(o), dur: 500 }); apply({ u: o, dmg: v, shared: true, linked: true }); }, 200);
  }
  if (s.dmg && s.pre && s.guarded && guardOf(u)) fxPush({ type: 'thread', a: center(guardOf(u)), b: center(u), dur: 300 });
  if (s.dmg && !s.pre && guardOf(u)) { const g0 = guardOf(u); s = { ...s, dmg: Math.max(1, Math.ceil(s.dmg * 0.6)) }; fxPush({ type: 'thread', a: center(g0), b: center(u), dur: 300 }); }
  if (s.dmg) {
    u.hp -= s.dmg; u.flash = performance.now() + 200;
    const heavy = s.dmg >= 15, kill = u.hp <= 0 && u.side === 'enemy', side = s.shared || s.linked;
    dmgNum(u, s.dmg, heavy ? '#ffe070' : '#fff', heavy); sfx(heavy ? 'crit' : 'hit');
    // 神魔出招打中敵人時，碎片和顏色交給那一招自己的特效（skillFx），這裡只留一個小小的白色命中點
    const own = casting && u.side === 'enemy' && hero();
    if (!own) fxPush({ type: 'burst', x: u.x, y: u.y - 46, color: hero().color, dur: 450, seed: Math.random() * 6 });
    fxPush({ type: 'impact', x: u.x, y: u.y - 46, color: own ? '#fff' : heavy ? '#ffe070' : '#fff', big: !own && (heavy || kill), dur: own ? 150 : heavy || kill ? 260 : 200, seed: Math.random() * 6 });
    if (heavy || kill) fxPush({ type: 'flash', dur: kill ? 160 : 110, a: kill ? 0.32 : 0.22 });
    knock(u, hero() || { x: u.x - 1, y: u.y }, side ? 8 : heavy ? 26 : 16);
    impact(kill ? 3 : side ? 1 : heavy ? 2 : 1);
    skillFx(u);
    if (u.hp <= 0) { if (u.side === 'ally') fall(u); else { u.hp = 0; u.dead = true; u.deadAt = performance.now(); sfx('kill'); foeDown(u, true); } }
  }
  if (s.execute && !u.dead) { u.hp = 0; u.dead = true; u.deadAt = performance.now(); sfx('kill'); impact(3); fxPush({ type: 'flash', dur: 160, a: 0.32 }); float(u, s.execute + '！', '#ffe070'); owe(u); fxPush({ type: 'burst', x: u.x, y: u.y - 46, color: '#ffe070', dur: 600, seed: 3 }); foeDown(u, true); return; }
  if (s.killHeal && u.dead) for (const a of heroes) if (!a.dead) apply({ u: a, heal: s.killHeal });
  if (s.burn && !u.dead) addBurn(u, s.burn);
  if (s.unburn && !u.dead) u.burn = 0;
  if (s.sleep && !u.dead && !u.elite) { u.stun = true; u.stunTxt = s.sleep === true ? '睡著了' : s.sleep; setTimeout(() => float(u, u.stunTxt, '#d0d0ff'), 200); }
  if (s.fear && !u.dead && !u.fear) { u.fear = true; setTimeout(() => float(u, '恐懼', '#d0b0ff', 18), 200); }
  if (s.stone && !u.dead) addStone(u, s.stone);
  if (s.unstun && !u.dead) { u.stun = false; float(u, '石像碎裂', '#c0c0c0'); }
  if (s.lost && !u.dead) addLost(u, s.lost);
  if (s.mad && !u.dead) addMad(u, s.mad);
  if (s.unmad && !u.dead) u.mad = 0;
  if (s.expose && !u.dead && !u.exposed) { u.exposed = true; setTimeout(() => float(u, '現出原形', '#8fb0e8', 18), 200); }
  if (s.res) addRes(u, s.res);
  if (s.thaw && !u.dead) { u.frozen = false; setTimeout(() => float(u, '碎冰', '#c0ecff'), 150); fxPush({ type: 'ice', x: u.x, y: u.y, dur: 500 }); }
  if (s.frost && !u.dead) addFrost(u, s.frost);
  if (s.freeze && !u.dead) { u.frozen = true; u.frost = 0; fxPush({ type: 'ice', x: u.x, y: u.y, dur: 700 }); float(u, '凍住', '#a0e0ff'); }
  if (s.confuse && !u.dead) { u.confused = true; setTimeout(() => float(u, '亂點鴛鴦', '#ff5c8d'), 200); }
  if (s.heal && u.id === 'dagda' && s.heal > u.maxHp - u.hp) addRes(u, s.heal - (u.maxHp - u.hp));
  if (s.heal && u.side === 'ally' && casting && hero().onHeal) hero().onHeal(hero(), s);
  if (s.heal) { const v = Math.min(s.heal, u.maxHp - u.hp); if (v > 0) { u.hp += v; float(u, '+' + v, '#7fe07f'); sfx('heal'); skillFx(u); fxPush({ type: 'ring', x: u.x, y: u.y - 46, color: '#7fe07f', dur: 500 }); } }
  if (s.shield) { u.shield += s.shield; sfx('shield'); skillFx(u); setTimeout(() => float(u, '盾 +' + s.shield, '#ffe070'), 150); fxPush({ type: 'ring', x: u.x, y: u.y - 46, color: '#ffe070', dur: 500 }); }
  if (s.taunt) { u.taunt = true; for (const e of foes) if (!e.dead && !e.elite && e.intent && !e.intent.charge && !e.intent.heal && !e.intent.seize) e.intent = { target: u, dmg: atkOf(e) }; float(u, '嘲諷', '#40d070'); }
  gearOnApply(s);
}

// 敵人倒下：出招的人（孫悟空、后羿）和場上的閻羅王加資源
function foeDown(u, byHero) {
  if (u.affix === 'bomb' && !u.boomed) {
    u.boomed = true;
    const d = Math.round(15 * ((cfg && cfg.scale) || 1));
    fxPush({ type: 'burst', x: u.x, y: u.y - 46, color: '#ff6040', dur: 700, seed: 5 }); fxPush({ type: 'ring', x: u.x, y: u.y - 46, color: '#ff6040', dur: 700 }); float(u, '爆炸！', '#ff6040', 22); sfx('crit'); impact(3);
    for (const o of foes) if (o !== u && !o.dead && dist(o, u) < BOMB_R) apply({ u: o, dmg: d, shared: true });
    for (const a of heroes) if (!a.dead && dist(a, u) < BOMB_R) { const v = Math.min(d, a.hp - 1); if (v > 0) { a.hp -= v; a.flash = performance.now() + 200; float(a, String(v), '#ff7070'); } }
  }
  const h = hero();
  if (byHero && casting && h && h.onKill) h.onKill(h, u);
  for (const x of heroes) if (!x.dead && x.onAnyKill) x.onAnyKill(x, u);
}
// 生死簿勾銷的門檻（兩成，強化和專屬兵器再加）
const bookAt = (h) => (h.bookAt || 0.2) + (wears(h, 'ex_yama') ? 0.1 : 0);
// 克蘇魯的瘋狂：每打中一下疊一層，每輪開始受「層數」傷害
function addMad(u, n) { if (u.dead || u.noStatus || !n) return; const v = Math.min(run.madCap, (u.mad || 0) + n); if (v !== u.mad) { u.mad = v; setTimeout(() => float(u, '瘋狂 ' + v, '#3fb8a0', 18), 160); } }
// 血腥瑪麗叫幾聲就發動（古董手鏡少一聲）
const callAt = (h) => (h.cap || 3) - (wears(h, 'ex_bloodymary') ? 1 : 0);
// 不經過出招的傷害（燃燒）
function tickDmg(u, n, color) {
  if (u.dead) return;
  u.hp -= n; u.flash = performance.now() + 200; float(u, String(n), color);
  if (u.hp <= 0) { u.hp = 0; u.dead = true; u.deadAt = performance.now(); sfx('kill'); foeDown(u); }
}
function addBurn(u, n) { if (u.dead) return; u.burn = Math.max(u.burn, n); setTimeout(() => float(u, '燃燒', '#ff8a30', 18), 220); }
// 石化疊到 3 層變石像（下次不能行動）
function addStone(u, n) {
  if (u.dead || u.stun) return;
  u.stone += n;
  if (u.stone < run.stoneAt) return;
  u.stone = 0; u.stun = true; u.stunTxt = null; setTimeout(() => float(u, '變成石像', '#c0c0c0'), 240);
}
// 迷途疊到 5 層就迷路（下次打自己人）
function addLost(u, n) {
  if (u.dead) return;
  u.lost += n;
  if (u.lost < run.lostAt) return;
  u.lost = 0; u.confused = true; setTimeout(() => float(u, '迷路了', '#ff4050'), 240);
}
// 眼之碎片：隊伍裡有荷魯斯之影才會掉，場上最多 4 片
let shards = [];
function spawnShards() {
  const ho = heroes.find((h) => h.id === 'horusshadow' && !h.dead);
  if (!ho) return;
  for (let i = 0; i < run.shardN && shards.length < 4; i++) shards.push({ x: rnd(80, 540), y: rnd(290, 640) });
}
function pickShards() {
  const ho = heroes.find((h) => h.id === 'horusshadow' && !h.dead);
  if (!ho || path.length < 2) return;
  const pts = densify(path, 10);
  shards = shards.filter((c) => { if (!pts.some((p) => dist(p, c) < 34)) return true; addRes(ho, 1); fxPush({ type: 'ring', x: c.x, y: c.y, color: '#e0b850', dur: 500 }); return false; });
}

// 冰霜疊到 3 層就凍住；回傳這次有沒有凍住
function addFrost(u, n) {
  if (u.frozen || u.noStatus) return false;
  u.frost += n;
  if (u.frost < 3) { setTimeout(() => float(u, '冰霜 ' + u.frost, '#a0e0ff', 18), 150); return false; }
  u.frost = 0; u.frozen = true;
  fxPush({ type: 'ice', x: u.x, y: u.y, dur: 700 }); setTimeout(() => float(u, '凍住', '#a0e0ff'), 150);
  return true;
}

async function enemyTurn() {
  curse = 1;
  for (const h of heroes) h.carried = false;
  for (const e of foes) {
    if (e.dead) continue;
    // 溫迪戈：吃掉這輪畫過的線，每條攻擊 +2
    if (e.devour && trails.length && !e.frozen && !e.stun) {
      const n = trails.length; trails = []; e.atk += 2 * n; if (e.intent && e.intent.dmg) e.intent.dmg += 2 * n;
      fxPush({ type: 'ring', x: e.x, y: e.y - 46, color: '#a0e0ff', dur: 600 }); float(e, `吃掉 ${n} 條線 攻擊+${2 * n}`, '#a0e0ff', 20); await wait(500);
    }
    if ((e.frozen || e.stun) && e.charged) { e.charged = false; setTimeout(() => float(e, '蓄力被打斷', '#ffb040', 18), 300); }
    if (e.frozen) { e.frozen = false; float(e, '凍住，跳過', '#a0e0ff'); await wait(380); continue; }
    if (e.stun) { e.stun = false; float(e, `${e.stunTxt || '石像'}，跳過`, '#c0c0c0'); e.stunTxt = null; await wait(380); continue; }
    // 先在原地把障礙物甩出來，再去攻擊
    await throwChains(e);
    // 恐懼：這次攻擊減半
    const scare = e.fear; e.fear = false;
    const hit = (n) => (scare ? Math.ceil(n / 2) : n);
    const alive = heroes.filter((h) => !h.dead);
    if (e.confused) {
      e.confused = false;
      const mates = foes.filter((o) => !o.dead && o !== e);
      if (mates.length) {
        const o = pick(mates);
        if (!await approach(e, o)) { await wait(380); continue; }
        e.lunge = performance.now(); await wait(180);
        o.hp -= hit(e.atk); o.flash = performance.now() + 200; sfx('hit'); float(o, String(hit(e.atk)), '#ff5c8d');
        if (o.hp <= 0) { o.hp = 0; o.dead = true; o.deadAt = performance.now(); }
      } else float(e, '發呆', '#ff5c8d');
    } else if (e.intent.seize) {
      const s = e.intent.seize;
      if (s.dead && s.soul > 0) {
        if (await approach(e, s)) { e.lunge = performance.now(); await wait(180); if (s.dead && s.soul > 0) seal(s, e); }
      } else {
        // 靈魂已經被救回去了：改打活著的人
        const t = s.dead ? pick(alive) : s;
        if (t && await approach(e, t)) { e.lunge = performance.now(); await wait(180); hurt(t, hit(e.atk)); }
      }
    } else if (e.intent.charge) {
      e.charged = true; e.lunge = performance.now(); sfx('snap');
      fxPush({ type: 'ring', x: e.x, y: e.y - 46, color: '#ffb040', dur: 700 }); float(e, '蓄力！下次 2.5 倍', '#ffb040', 20);
    } else if (e.intent.heal) {
      e.lunge = performance.now(); fxPush({ type: 'ring', x: e.x, y: e.y - 46, color: '#7fe07f', dur: 600 }); float(e, '招魂', '#7fe07f', 20); await wait(250);
      for (const o of foes) if (o !== e && !o.dead && o.hp < o.maxHp) { const v = Math.min(o.maxHp - o.hp, Math.round(o.maxHp * 0.2)); o.hp += v; float(o, '+' + v, '#7fe07f'); fxPush({ type: 'ring', x: o.x, y: o.y - 46, color: '#7fe07f', dur: 500 }); }
      sfx('heal');
    } else if (e.intent.all) {
      // 全隊攻擊：典獄長原地放出凝視、審判官審判
      e.lunge = performance.now(); fxPush({ type: 'gaze', x: e.x, y: e.y - 60, dur: 600 }); float(e, e.intent.label || (e.intent.judge ? '審判' : '凝視'), '#ff8a8a', 22); await wait(250);
      for (const h of alive) hurt(h, hit(e.intent.dmg));
      if (e.intent.curse) { curse = 0.5; await wait(300); for (const h of alive) if (!h.dead) float(h, '墨水減半', '#ff4050', 18); }
      if (e.intent.gust) { await wait(300); await Promise.all(alive.filter((h) => !h.dead).map((h) => moveTo(h, { x: rnd(60, 290), y: rnd(320, 660) }, 1.4))); }
    } else {
      const t = e.intent.target.dead ? pick(alive) : e.intent.target;
      if (t && await approach(e, t)) {
        e.lunge = performance.now(); await wait(180); hurt(t, hit(e.intent.dmg));
        if (e.charged) { e.charged = false; fxPush({ type: 'burst', x: t.x, y: t.y - 46, color: '#ffb040', dur: 500, seed: 4 }); }
        if (e.intent.twice && !t.dead) { await wait(260); e.lunge = performance.now(); await wait(180); hurt(t, hit(e.intent.dmg)); }
        if (e.intent.carry && !t.dead) { t.carried = true; float(t, '被抓走', '#d0b0ff', 20); }
        // 追債人：生命不到三成直接把魂抽走
        if (e.rip && !t.dead && t.hp < t.maxHp * 0.3) { await wait(200); t.hp = 0; t.dead = true; t.deadAt = performance.now(); sfx('fall'); float(t, '魂被抽走', '#c080ff', 20); seal(t, e); }
      }
    }
    await wait(380);
    freeSouls();
    if (heroes.every((h) => h.dead)) return lose();
  }
  if (foes.every((e) => e.dead)) return winFloor();
  await settle();
  busy = false;
  await nextHero();
}

// 敵人走到目標旁邊（預設站右邊、面向左；右邊沒位置就站左邊）
async function approach(e, t) {
  if (!await gearApproach(e, t)) return false;
  let to = { x: t.x + 85, y: t.y + 2 };
  if (to.x > 555) to = { x: t.x - 85, y: t.y + 2 };
  // 冰之吐息：路上踩到冰地就被凍住，這次打不出來
  const ice = !e.blink && frostOnWay(e, to);
  if (ice) { await moveTo(e, ice.at, 0.7); return frostStop(e, ice); }
  // 雪地足跡：踩過雪地疊 2 層冰霜，疊滿就凍在半路
  // 聖火之路：走過火路就燒起來（照樣攻擊）
  const fire = !e.blink && frostOnWay(e, to, 'fire');
  if (fire) { fire.z.done.add(e); addBurn(e, 2); fxPush({ type: 'burst', x: fire.at.x, y: fire.at.y - 30, color: '#ff8a30', dur: 450, seed: 1 }); }
  const snow = !e.blink && frostOnWay(e, to, 'snow');
  if (snow) {
    await moveTo(e, snow.at, 0.7); snow.z.done.add(e);
    if (addFrost(e, 2)) { e.frozen = false; float(e, '凍在半路', '#a0e0ff'); await wait(300); return false; }
  }
  await moveTo(e, to, 0.7);
  e.face = t.x < e.x ? -1 : 1;
  return ringHit(e);
}

function hurt(h, d) {
  d = gearHurt(h, d);
  const blocked = Math.min(h.shield, d); h.shield -= blocked; d -= blocked;
  if (blocked) float(h, '擋 ' + blocked, '#ffe070');
  if (d <= 0) return;
  h.hp -= d; h.flash = performance.now() + 200; sfx('hurt');
  const a = artAnim(h.art, 'hurt'); if (a) h.anim = { a, t0: performance.now() };
  // 自己人被打：畫面邊緣閃紅、往後彈、手機震
  impact(d >= 10 ? 3 : 2); knock(h, { x: h.x + 1, y: h.y }, d >= 10 ? 24 : 16);
  fxPush({ type: 'hurtEdge', dur: 380 });
  setTimeout(() => dmgNum(h, d, '#ff7070', d >= 10), blocked ? 250 : 0);
  if (h.hp <= 0) fall(h);
}

// ───── 靈魂：倒下的神魔變成靈魂，線穿過就救回；會搶魂的敵人會去抓 ─────
const SOUL_ROUNDS = 3, FLEE_ROUNDS = 2;
const lesson = (id) => { if (typeof Tutorial !== 'undefined') Tutorial.tip(id); };
function fall(u) {
  u.hp = 0; u.dead = true; u.deadAt = performance.now(); sfx('fall');
  if (u.sealed) return;
  u.soul = SOUL_ROUNDS; u.faded = false;
  setTimeout(() => float(u, '靈魂出竅', '#9fd8ff', 20), 250);
  lesson('soul');
}
function revive(u, hp, text) {
  u.dead = false; u.soul = 0; u.faded = false; u.sealed = false; u.sealedBy = null;
  u.hp = Math.max(1, Math.min(u.maxHp, hp));
  float(u, text, '#9fd8ff', 20); sfx('heal');
  fxPush({ type: 'ring', x: u.x, y: u.y - 46, color: '#9fd8ff', dur: 700 });
}
function seal(u, e) {
  u.soul = 0; u.sealed = true; u.sealedBy = e;
  // 抓到靈魂的敵人過 2 輪就帶著靈魂逃走
  if (!e.fleeIn) e.fleeIn = FLEE_ROUNDS;
  fxPush({ type: 'ring', x: u.x, y: u.y - 46, color: '#c080ff', dur: 700 });
  float(e, '封印 ' + u.name, '#d0b0ff', 20);
  lesson('sealed');
}
// 封印他們的敵人倒下，靈魂就放出來（回三成生命）
function freeSouls() {
  for (const u of heroes || []) if (u.sealed && u.sealedBy && u.sealedBy.dead && !u.sealedBy.fled) revive(u, Math.round(u.maxHp * 0.3), '靈魂放出來了');
}
// 抓著靈魂的敵人倒數完就逃走：靈魂跟著被帶走，這一世都回不來
function fleeCheck() {
  for (const e of foes) {
    if (e.dead || !e.fleeIn || !heroes.some((h) => h.sealed && h.sealedBy === e)) continue;
    if (--e.fleeIn > 0) continue;
    e.dead = true; e.fled = true; e.deadAt = performance.now();
    float(e, '帶著靈魂逃走了', '#d0b0ff', 20);
    fxPush({ type: 'ring', x: e.x, y: e.y - 46, color: '#c080ff', dur: 700 });
  }
}
// 斬殺、吞噬這類直接帶走敵人的招式：欠一點因果債
function owe(u) {
  run.executes++;
  setTimeout(() => float(u, '因果債 +1', '#c080ff', 18), 450);
  lesson('debt');
}
// 這一筆會救到誰：線經過倒下隊友的靈魂（畫圈的話圈住也算）
function soulHits() {
  if (!heroes || path.length < 2) return [];
  return heroes.filter((u) => u.dead && u.soul > 0 && (path.some((p, i) => i && segHitsCircle(path[i - 1], p, center(u), HIT_R)) || (skill().shape === 'circle' && closed && inPoly(center(u), path))));
}

// ───── 打完一層 ─────
// 層間休息：站著的神魔回四分之一生命（至少 6），倒下的被拉回來、帶著四成生命上下一層
const REST = { up: 0.25, down: 0.4 };
const restHp = (h) => (h.dead ? Math.round(h.maxHp * REST.down) : Math.min(h.maxHp, h.hp + Math.max(6, Math.round(h.maxHp * REST.up))));
function endResult(win) {
  const hp = {}, res = {}, rest = [];
  for (const h of heroes) {
    hp[h.id] = !win || h.sealed ? 0 : restHp(h); res[h.id] = h.res;
    if (win && !h.sealed) rest.push({ id: h.id, name: h.name, from: h.dead ? 0 : h.hp, to: hp[h.id], max: h.maxHp, down: h.dead });
  }
  const dead = foes.filter((e) => e.dead && !e.fled);
  // sealed：被封印、這一世不能再上場的；executes：直接帶走幾個（欠的因果債）
  return { win, hp, res, rest, kills: dead.length, exp: dead.reduce((a, e) => a + (e.exp || 0), 0), turns: turn,
    sealed: heroes.filter((h) => h.sealed).map((h) => h.id), executes: run.executes, debtorKilled: foes.some((e) => e.key === 'debtor' && e.dead && !e.fled) };
}
function winFloor() {
  busy = true; sfx('win');
  const c = cfg; wait(600).then(() => c.onEnd(endResult(true)));
}
function lose() {
  busy = true; sfx('lose');
  const c = cfg; wait(900).then(() => c.onEnd(endResult(false)));
}
// 離開戰鬥畫面：還在跑的動作全部停掉
function stop() { gen++; busy = true; hideBox(); }

function showBox(html) { $('.box').innerHTML = html; $('.overlay').classList.add('show'); }
function hideBox() { $('.overlay').classList.remove('show'); }
function tip(html) { $('.tip').innerHTML = html; }

// ───── 裝備：神器和邪物，效果都是改變線的畫法 ─────
// 每位神魔四格（兵器、衣甲、飾品、法寶）。神族只能用神器、魔族只能用邪物，專屬兵器只有本人能用。背包跟著靈魂走，存在手機裡。
// 部位：兵器（紅線和攻擊）、衣甲（偏防守）、飾品（偏加成）、法寶（特殊效果），每人每個部位 1 格。
// 要改格子：EQ 是身上的欄位、slotType 把欄位對到能放的部位（例如以後開兩格飾品 trinket2 → trinket）
const SLOT = { weapon: '兵器', armor: '衣甲', trinket: '飾品', charm: '法寶' };
const EQ = ['weapon', 'armor', 'trinket', 'charm'];
const EQ_NAME = { ...SLOT };
const slotType = (sl) => sl.replace(/\d+$/, '');
const BAG_MAX = 30;
const SIDE = Object.fromEntries(Object.keys(HEROES).map((id) => [id, HEROES[id].faith]));
const GEAR = {
  ex_guangong: { n: '青龍偃月刀', kind: '神器', slot: 'weapon', own: 'guangong', icon: '青', color: '#40d070', from: '三國演義',
    d: '過關斬將：直線每砍死一個敵人，線就再往前多斬一段。直線招式傷害 +3。' },
  ex_yuelao: { n: '姻緣簿', kind: '神器', slot: 'weapon', own: 'yuelao', icon: '緣', color: '#ff5c8d', from: '月下老人',
    d: '一線牽：月老一招打到的敵人兩兩綁上紅線（到下一輪為止），其中一個受傷，另一個也受一半。' },
  ex_yukionna: { n: '冰之吐息', kind: '邪物', slot: 'weapon', own: 'yukionna', icon: '霜', color: '#a0e0ff', from: '日本妖怪',
    d: '雪地：雪女直線、自由線畫過的地方結冰一輪。第一個走過冰地去攻擊的敵人會被凍住、打不出來，冰也跟著碎掉。' },
  // 通用裝備，分五個等級（tier 0 白・普通 → 4 橘・傳說）。st 是通用數值：dmg 每一下加傷害、ink 墨水加成、shield 每輪護盾、regen 每輪回血
  // ── 神器・兵器 ──
  peachwood: { n: '桃木劍', kind: '神器', slot: 'weapon', tier: 0, icon: '桃', from: '民間信仰', st: { dmg: 1 },
    d: '道士驅邪用的桃木劍：每一下 +1 傷害。' },
  coinsword: { n: '銅錢劍', kind: '神器', slot: 'weapon', tier: 0, icon: '錢', from: '民間信仰', st: { ink: 0.1 },
    d: '銅錢串成的法劍：墨水 +10%。' },
  bronze: { n: '青銅古劍', kind: '神器', slot: 'weapon', tier: 1, icon: '銅', from: '上古傳說', st: { dmg: 2 },
    d: '祭祀天神用的古劍：每一下 +2 傷害。' },
  zhaoyao: { n: '照妖鏡', kind: '神器', slot: 'weapon', tier: 1, icon: '照', from: '封神演義', st: { ink: 0.2 },
    d: '照出妖怪原形的寶鏡：墨水 +20%。' },
  ruyi: { n: '芭蕉扇', kind: '神器', slot: 'weapon', tier: 2, icon: '扇', from: '西遊記', st: { dmg: 1 },
    d: '鐵扇公主的扇子，一搧就起狂風：線變粗 50%，比較容易掃到敵人；每一下 +1 傷害。' },
  kusanagi: { n: '草薙劍', kind: '神器', slot: 'weapon', tier: 2, icon: '劍', from: '日本三神器',
    d: '日本武尊在火海裡用它割草開路：自由線、折線每一下 +4 傷害。' },
  vajra: { n: '金剛杵', kind: '神器', slot: 'weapon', tier: 2, icon: '杵', from: '佛教傳說',
    d: '帝釋天打雷用的法器：畫圈、點選招每一下 +5 傷害。' },
  yata: { n: '八咫鏡', kind: '神器', slot: 'weapon', tier: 3, icon: '鏡', from: '日本三神器', st: { dmg: 2 },
    d: '照出天照大神的鏡子：直線碰到戰場邊緣會反射一次，剩下的墨水全部用來反彈；每一下 +2 傷害。' },
  qiankun: { n: '乾坤圈', kind: '神器', slot: 'weapon', tier: 3, icon: '圈', from: '封神演義', st: { dmg: 2 },
    d: '哪吒的金圈：畫的圈會留在場上一輪，敵人走進圈裡攻擊時受 10 傷害；每一下 +2 傷害。' },
  mjolnir: { n: '雷神之鎚', kind: '神器', slot: 'weapon', tier: 3, icon: '鎚', from: '北歐神話',
    d: '索爾的鎚子，丟出去一定命中：直線、衝刺招打中的第一個敵人多受 10 傷害。' },
  gungnir: { n: '永恆之槍', kind: '神器', slot: 'weapon', tier: 3, icon: '槍', from: '北歐神話', st: { dmg: 2, ink: 0.3 },
    d: '奧丁的槍岡格尼爾，擲出必中：墨水 +30%，每一下 +2 傷害。' },
  xuanyuan: { n: '軒轅劍', kind: '神器', slot: 'weapon', tier: 4, icon: '軒', from: '中華上古傳說', st: { dmg: 5, ink: 0.2 },
    d: '黃帝斬妖的聖道之劍：每一下 +5 傷害，墨水 +20%。' },
  // ── 神器・法寶 ──
  pingan: { n: '平安符', kind: '神器', slot: 'charm', tier: 0, icon: '符', from: '民間信仰', st: { shield: 2 },
    d: '廟裡求來的平安符：每輪開始得 2 護盾。' },
  incense: { n: '香火袋', kind: '神器', slot: 'trinket', tier: 0, icon: '香', from: '民間信仰', st: { regen: 1 },
    d: '裝著廟裡香灰的小袋子：每輪開始回 1 生命。' },
  jadepei: { n: '護身玉珮', kind: '神器', slot: 'trinket', tier: 1, icon: '玉', from: '民間信仰', st: { regen: 2 },
    d: '戴久了會替主人擋災的玉：每輪開始回 2 生命。' },
  bell: { n: '開光銅鈴', kind: '神器', slot: 'charm', tier: 1, icon: '鈴', from: '民間信仰', st: { shield: 3 },
    d: '鈴聲讓邪祟不敢靠近：每輪開始得 3 護盾。' },
  peach: { n: '蟠桃', kind: '神器', slot: 'charm', tier: 2, icon: '桃', from: '西遊記', st: { regen: 4 },
    d: '王母娘娘的仙桃，吃了延年益壽：每輪開始回 4 生命。' },
  goldbell: { n: '金鐘罩', kind: '神器', slot: 'armor', tier: 2, icon: '鐘', from: '少林傳說', st: { shield: 5 },
    d: '刀槍不入的護體金鐘：每輪開始得 5 護盾。' },
  aegis: { n: '埃癸斯神盾', kind: '神器', slot: 'armor', tier: 3, icon: '盾', from: '希臘神話', st: { shield: 8 },
    d: '雅典娜的神盾：每輪開始得 8 護盾。' },
  hagoromo: { n: '天女的羽衣', kind: '神器', slot: 'armor', tier: 3, icon: '羽', from: '日本傳說', st: { shield: 3 },
    d: '穿上就能飛：出招後可以點戰場上任何地方飛過去，自己決定站哪；每輪開始得 3 護盾。' },
  daopao: { n: '八卦道袍', kind: '神器', slot: 'armor', tier: 0, icon: '袍', from: '道教', st: { shield: 2 },
    d: '繡著八卦的道士袍：每輪開始得 2 護盾。' },
  huxinjing: { n: '護心鏡', kind: '神器', slot: 'armor', tier: 1, icon: '鏡', from: '中國古代', st: { shield: 2, regen: 1 },
    d: '綁在胸前的銅鏡，擋箭也照妖：每輪開始得 2 護盾、回 1 生命。' },
  yemingzhu: { n: '夜明珠', kind: '神器', slot: 'trinket', tier: 2, icon: '珠', from: '民間傳說', st: { ink: 0.15, regen: 2 },
    d: '夜裡自己會發光的寶珠：墨水 +15%，每輪開始回 2 生命。' },
  nuwa: { n: '女媧石', kind: '神器', slot: 'charm', tier: 4, icon: '媧', from: '中華上古傳說', st: { regen: 5, shield: 5 },
    d: '女媧補天剩下的五色石：每輪開始回 5 生命、得 5 護盾。' },
  rattan: { n: '藤甲', kind: '神器', slot: 'armor', tier: 1, icon: '藤', from: '三國演義', st: { shield: 4 },
    d: '油浸過的藤條編成，刀箭不入：每輪開始得 4 護盾。' },
  magatama: { n: '八尺瓊勾玉', kind: '神器', slot: 'trinket', tier: 2, icon: '勾', from: '日本神話', st: { crit: 0.08 },
    d: '日本三神器之一的勾玉：8% 機率爆擊（那一下傷害 ×2）。' },
  dingfeng: { n: '定風珠', kind: '神器', slot: 'charm', tier: 2, icon: '風', from: '西遊記', st: { shield: 3, ink: 0.1 },
    d: '靈吉菩薩的寶珠，芭蕉扇也搧不動：每輪開始得 3 護盾，墨水 +10%。' },
  achilles: { n: '阿基里斯的戰甲', kind: '神器', slot: 'armor', tier: 3, icon: '甲', from: '希臘神話', st: { shield: 5, thorns: 3 },
    d: '火神赫菲斯托斯打造的戰甲：每輪開始得 5 護盾，每次受傷隨機一個敵人受 3 傷害。' },
  jingping: { n: '觀音淨瓶', kind: '神器', slot: 'trinket', tier: 3, icon: '瓶', from: '佛教傳說', st: { regen: 3, killHeal: 2 },
    d: '插著柳枝的甘露瓶：每輪開始回 3 生命，每打倒一個敵人自己回 2 生命。' },
  brisingamen: { n: '布里希嘉曼', kind: '神器', slot: 'trinket', tier: 3, icon: '鍊', from: '北歐神話', st: { ink: 0.2, dmg: 1 },
    d: '女神芙蕾雅的黃金項鍊：墨水 +20%，每一下 +1 傷害。' },
  goldmail: { n: '鎖子黃金甲', kind: '神器', slot: 'armor', tier: 4, icon: '金', from: '西遊記', st: { shield: 6, dmg: 2 },
    d: '悟空從龍王那裡要來的黃金甲：每輪開始得 6 護盾，每一下 +2 傷害。' },
  grail: { n: '聖杯', kind: '神器', slot: 'charm', tier: 4, icon: '杯', from: '亞瑟王傳說', st: { regen: 5, leech: 0.1 },
    d: '騎士們追尋的聖杯：每輪開始回 5 生命，打出的傷害吸回 10% 生命。' },
  // ── 邪物・兵器 ──
  boneknife: { n: '骨刀', kind: '邪物', slot: 'weapon', tier: 0, icon: '骨', from: '民間怪談', st: { dmg: 1 },
    d: '用不知道誰的骨頭磨成的刀：每一下 +1 傷害。' },
  coffinnail: { n: '棺材釘', kind: '邪物', slot: 'weapon', tier: 0, icon: '釘', from: '民間怪談', st: { ink: 0.1 },
    d: '從老棺材上拔下來的長釘：墨水 +10%。' },
  soulscythe: { n: '噬魂鐮', kind: '邪物', slot: 'weapon', tier: 1, icon: '鐮', from: '死神傳說', st: { dmg: 2 },
    d: '收割靈魂的鐮刀：每一下 +2 傷害。' },
  lantern: { n: '鬼火燈籠', kind: '邪物', slot: 'weapon', tier: 1, icon: '燈', from: '日本妖怪傳說', st: { ink: 0.2 },
    d: '提燈小僧手上那盞青色燈籠：墨水 +20%。' },
  tsuchigumo: { n: '土蜘蛛毒絲', kind: '邪物', slot: 'weapon', tier: 2, icon: '蛛', from: '日本妖怪傳說',
    d: '源賴光斬殺的巨大蜘蛛吐的絲：自由線、折線每一下 +4 傷害。' },
  kitsunebi: { n: '九尾狐火', kind: '邪物', slot: 'weapon', tier: 2, icon: '狐', from: '東亞妖怪傳說', st: { dmg: 2 },
    d: '九尾狐吐出的鬼火：每一下 +2 傷害，打到的敵人燃燒 1 輪。代價：每輪開始扣 1 生命。', roundCost: 1 },
  muramasa: { n: '妖刀村正', kind: '邪物', slot: 'weapon', tier: 3, icon: '妖', from: '日本妖刀傳說', st: { dmg: 2 },
    d: '出鞘必見血：每一下 +2 傷害；自由線同一個敵人每多穿一次，那一下再 +3。代價：每多穿一次自己扣 1 生命。' },
  tyrfing: { n: '魔劍提爾鋒', kind: '邪物', slot: 'weapon', tier: 3, icon: '魔', from: '北歐傳說', st: { dmg: 5 },
    d: '矮人被逼著打造、下了詛咒的劍，出鞘一定要見血：每一下 +5 傷害。代價：每輪開始扣 1 生命。', roundCost: 1 },
  chiyou: { n: '蚩尤戰斧', kind: '邪物', slot: 'weapon', tier: 4, icon: '蚩', from: '中華上古傳說', st: { dmg: 6, ink: 0.2 },
    d: '和黃帝大戰涿鹿的戰神之斧：每一下 +6 傷害，墨水 +20%。代價：每輪開始扣 1 生命。', roundCost: 1 },
  // ── 邪物・法寶 ──
  blackcat: { n: '黑貓鈴鐺', kind: '邪物', slot: 'trinket', tier: 0, icon: '貓', from: '民間怪談', st: { shield: 2 },
    d: '黑貓脖子上掉下來的鈴鐺：每輪開始得 2 護盾。' },
  paperman: { n: '紙紮人', kind: '邪物', slot: 'charm', tier: 0, icon: '紙', from: '民間習俗', st: { regen: 1 },
    d: '燒給死人的紙紮替身：每輪開始回 1 生命。' },
  skullbeads: { n: '骷髏念珠', kind: '邪物', slot: 'trinket', tier: 1, icon: '珠', from: '密教傳說', st: { shield: 3 },
    d: '一顆顆骷髏串成的念珠：每輪開始得 3 護盾。' },
  wara: { n: '丑時參的稻草人', kind: '邪物', slot: 'charm', tier: 1, icon: '咒', from: '日本詛咒',
    d: '半夜把釘子釘進稻草人：每次受傷，隨機一個敵人受 3 傷害。' },
  monkeypaw: { n: '猴爪', kind: '邪物', slot: 'charm', tier: 2, icon: '爪', from: '英國怪談',
    d: '能實現三個願望、代價卻很可怕的乾枯猴爪：每打倒一個敵人，全隊各回 4 生命。代價：每輪開始扣 1 生命。', roundCost: 1 },
  faust: { n: '浮士德的契約', kind: '邪物', slot: 'charm', tier: 2, icon: '契', from: '德國傳說', st: { ink: 0.4 },
    d: '用靈魂跟惡魔梅菲斯特換來的力量：墨水 +40%。代價：每輪開始扣 1 生命。', roundCost: 1 },
  dracula: { n: '德古拉的斗篷', kind: '邪物', slot: 'armor', tier: 3, icon: '血', from: '吸血鬼傳說',
    d: '吸血鬼伯爵的披風：打出的傷害吸回 30% 生命。代價：每輪開始扣 1 生命（怕光）。', roundCost: 1 },
  pandora: { n: '潘朵拉的盒子', kind: '邪物', slot: 'charm', tier: 3, icon: '盒', from: '希臘神話',
    d: '打開就關不回去：每輪開始開一次盒，一半機率敵人全體各受 6 傷害，一半機率自己受 3。' },
  gloryhand: { n: '光榮之手', kind: '邪物', slot: 'charm', tier: 3, icon: '手', from: '歐洲傳說',
    d: '用絞刑犯的手做的蠟燭台，點起來屋裡的人都睡死：每輪開始隨機一個一般敵人睡著（下次不能行動）。代價：每輪開始扣 1 生命。', roundCost: 1 },
  solomon: { n: '所羅門王的指環', kind: '邪物', slot: 'trinket', tier: 4, icon: '環', from: '中東傳說', st: { shield: 5 },
    d: '能使喚七十二柱魔神的指環：每輪開始得 5 護盾，並讓一個一般敵人錯亂（下次行動改打自己的同伴）。代價：每輪開始扣 1 生命。', roundCost: 1 },
  shroud: { n: '壽衣', kind: '邪物', slot: 'armor', tier: 0, icon: '壽', from: '民間習俗', st: { regen: 1 },
    d: '給死人穿的衣服，穿上就像已經死過一次：每輪開始回 1 生命。' },
  mummywrap: { n: '木乃伊裹布', kind: '邪物', slot: 'armor', tier: 1, icon: '布', from: '埃及傳說', st: { shield: 3 },
    d: '一圈一圈纏上的千年麻布：每輪開始得 3 護盾。' },
  wolfpelt: { n: '狼人的毛皮', kind: '邪物', slot: 'armor', tier: 2, icon: '狼', from: '歐洲傳說', st: { shield: 3, thorns: 3 },
    d: '月圓夜剝下的狼皮：每輪開始得 3 護盾，每次受傷隨機一個敵人受 3 傷害。' },
  hopediamond: { n: '希望之鑽', kind: '邪物', slot: 'trinket', tier: 2, icon: '鑽', from: '美國詛咒傳說', st: { dmg: 2 },
    d: '戴過的人都沒有好下場的藍色鑽石：每一下 +2 傷害。代價：每輪開始扣 1 生命。', roundCost: 1 },
  voodoo: { n: '巫毒娃娃', kind: '邪物', slot: 'trinket', tier: 1, icon: '偶', from: '海地巫毒', st: { dmg: 1, thorns: 2 },
    d: '插滿針的布娃娃：每一下 +1 傷害，每次受傷隨機一個敵人受 2 傷害。' },
  jiangshi: { n: '殭屍的清朝官服', kind: '邪物', slot: 'armor', tier: 1, icon: '殭', from: '民間怪談', st: { shield: 2, thorns: 2 },
    d: '額頭還貼著黃符的官服：每輪開始得 2 護盾，每次受傷隨機一個敵人受 2 傷害。' },
  tarot: { n: '死神塔羅牌', kind: '邪物', slot: 'trinket', tier: 2, icon: '牌', from: '歐洲占卜', st: { crit: 0.1 },
    d: '第十三號牌，抽到的人要倒楣：10% 機率爆擊（那一下傷害 ×2）。' },
  soulbanner: { n: '招魂幡', kind: '邪物', slot: 'charm', tier: 2, icon: '幡', from: '民間習俗', st: { killHeal: 3, regen: 1 },
    d: '把孤魂野鬼招回來的白幡：每打倒一個敵人自己回 3 生命，每輪開始回 1 生命。' },
  headless: { n: '無頭騎士的鎧甲', kind: '邪物', slot: 'armor', tier: 3, icon: '騎', from: '愛爾蘭傳說', st: { shield: 6, elite: 0.15 },
    d: '騎著黑馬找頭的騎士穿的黑甲：每輪開始得 6 護盾，打精英、魔王傷害 +15%。' },
  fangs: { n: '吸血鬼獠牙項鍊', kind: '邪物', slot: 'trinket', tier: 3, icon: '牙', from: '吸血鬼傳說', st: { leech: 0.15 },
    d: '拔下來串成的獠牙：打出的傷害吸回 15% 生命。' },
  reaper: { n: '死神的黑袍', kind: '邪物', slot: 'armor', tier: 4, icon: '袍', from: '歐洲傳說', st: { shield: 4, xboom: 8, killHeal: 3 },
    d: '收割靈魂的黑袍：每輪開始得 4 護盾，紅線交會時爆炸、附近敵人受 8 傷害，每打倒一個敵人自己回 3 生命。' },
  deadbook: { n: '死者之書', kind: '邪物', slot: 'charm', tier: 4, icon: '書', from: '埃及神話', st: { ink: 0.3, dmg: 3 },
    d: '寫滿通往冥界咒語的莎草紙卷：墨水 +30%，每一下 +3 傷害。代價：每輪開始扣 1 生命。', roundCost: 1 },
  // 另外 10 位的專屬兵器
  ex_brigid: { n: '布麗姬的聖火', kind: '神器', slot: 'weapon', own: 'brigid', icon: '火', color: '#ff8a30', from: '凱爾特神話',
    d: '聖火之路：布麗姬直線、自由線畫過的地方燒一輪。敵人走過火路去攻擊，會燃燒 2 輪。' },
  ex_tudigong: { n: '福德拐杖', kind: '神器', slot: 'weapon', own: 'tudigong', icon: '廟', color: '#ffc830', from: '民間信仰',
    d: '土地廟：土地公出招後停下的地方立起一座小廟（到下一輪）。站在廟附近的隊友，每次受到的傷害 -3。' },
  ex_hermes: { n: '雙蛇杖', kind: '神器', slot: 'weapon', own: 'hermes', icon: '杖', color: '#f0d070', from: '希臘神話',
    d: '信使之杖：赫爾墨斯的線經過的隊友，下一招的墨水 +50%。' },
  ex_dagda: { n: '無底大鍋', kind: '神器', slot: 'weapon', own: 'dagda', icon: '鍋', color: '#d8a060', from: '凱爾特神話',
    d: '吃不完的大鍋：達格達每打中敵人一下，自己回 2 生命（滿了就存成飽足）。' },
  ex_hanako: { n: '第三間的門把', kind: '邪物', slot: 'weapon', own: 'hanako', icon: '門', color: '#b060e0', from: '日本學校怪談',
    d: '關進隔間：花子打到的敵人這一輪走不出隔間，只能打身邊很近的人，要走過去打人就會落空。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_anubis: { n: '冥界天秤', kind: '邪物', slot: 'weapon', own: 'anubis', icon: '秤', color: '#f0c040', from: '埃及神話',
    d: '秤心：阿努比斯打完，生命剩不到四分之一的一般敵人直接被吞掉（精英除外）。代價：每吞一個自己扣 2 生命。' },
  ex_hachi: { n: '白色寬簷帽', kind: '邪物', slot: 'weapon', own: 'hachi', icon: '帽', color: '#e8e8ff', from: '日本網路怪談',
    d: '從高處往下看：八尺大人每一下 +4 傷害，打恐懼中的敵人再 +4。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_medusa: { n: '石化之眼', kind: '邪物', slot: 'weapon', own: 'medusa', icon: '蛇', color: '#70d060', from: '希臘神話',
    d: '最後一眼：美杜莎的線畫到哪裡停，那附近的敵人各疊 1 層石化。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_horusshadow: { n: '碎裂的荷魯斯之眼', kind: '邪物', slot: 'weapon', own: 'horusshadow', icon: '瞳', color: '#e0b850', from: '埃及神話',
    d: '被挖出的那隻眼：荷魯斯之影的線每碰到一個敵人，就多撿 1 片眼之碎片。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_redgirl: { n: '紅色雨衣', kind: '邪物', slot: 'weapon', own: 'redgirl', icon: '衣', color: '#ff4050', from: '臺灣都市傳說',
    d: '山裡的那件紅衣：每輪第一個要打紅衣小女孩的敵人會在山裡迷路，走到別的地方、這次打不到人。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_wukong: { n: '如意金箍棒', kind: '神器', slot: 'weapon', own: 'wukong', icon: '棒', color: '#ffc040', from: '西遊記',
    d: '東海龍宮的定海神針，一萬三千五百斤：孫悟空的直線招墨水 +50%，每一下 +3 傷害（分身不算）。' },
  ex_houyi: { n: '彤弓素矰', kind: '神器', slot: 'weapon', own: 'houyi', icon: '弓', color: '#ff8040', from: '山海經',
    d: '帝俊賜給后羿的紅弓白箭：后羿的直線招每一下 +3 傷害，九日墜落多射 2 支箭。' },
  ex_mazu: { n: '井中銅符', kind: '神器', slot: 'weapon', own: 'mazu', icon: '符', color: '#ff6a80', from: '媽祖傳說',
    d: '媽祖少女時從井裡得到的銅符：媽祖的每一下治療多回 3；每輪開始，全隊各回 2 生命。' },
  ex_yama: { n: '生死簿', kind: '邪物', slot: 'weapon', own: 'yama', icon: '簿', color: '#8a70ff', from: '民間信仰',
    d: '記著每個人壽命的簿子：勾銷的門檻再加一成，每勾銷一個敵人全隊回 4 生命。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_kuchisake: { n: '生鏽的裁縫剪', kind: '邪物', slot: 'weapon', own: 'kuchisake', icon: '剪', color: '#f06070', from: '日本都市傳說',
    d: '口罩下那道裂口就是它剪的：口裂女的衝刺招每一下 +3，打恐懼中的敵人再 +3。代價：每輪開始扣 1 生命。', roundCost: 1 },
  // 第三批的專屬兵器
  ex_change: { n: '不死藥', kind: '神器', slot: 'weapon', own: 'change', icon: '藥', color: '#c8d4ff', from: '中國神話',
    d: '西王母給后羿、被嫦娥吞下的仙藥：每輪開始月華多 +1；滿月時，嫦娥的每一下治療再多回 4。' },
  ex_odin: { n: '密米爾之泉的眼睛', kind: '神器', slot: 'weapon', own: 'odin', icon: '泉', color: '#8fb0e8', from: '北歐神話',
    d: '奧丁拿一隻眼睛換一口智慧之泉：奧丁打現出原形的敵人每一下 +4；每輪開始盧恩 +1。' },
  ex_tigergranny: { n: '花布頭巾', kind: '邪物', slot: 'weapon', own: 'tigergranny', icon: '巾', color: '#e8923a', from: '臺灣民間故事',
    d: '用來藏住老虎耳朵的阿婆頭巾：虎姑婆每一下 +3 傷害；每輪開始得 4 護盾。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_cthulhu: { n: '拉萊耶的神像', kind: '邪物', slot: 'weapon', own: 'cthulhu', icon: '像', color: '#3fb8a0', from: '克蘇魯神話',
    d: '沼澤祭典上挖出來的黑石神像：克蘇魯每打中一下多疊 1 層瘋狂（變成 2 層）。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_bloodymary: { n: '古董手鏡', kind: '邪物', slot: 'weapon', own: 'bloodymary', icon: '鏡', color: '#e03a5a', from: '西方都市傳說',
    d: '照不出拿著它的人：呼喚只要 2 聲就發動加倍。代價：每輪開始扣 1 生命。', roundCost: 1 },
  // 第四批的專屬兵器
  ex_caishen: { n: '黑虎金鞭', kind: '神器', slot: 'weapon', own: 'caishen', icon: '鞭', color: '#ffd040', from: '中國民間信仰',
    d: '武財神騎黑虎、拿金鞭：財神每一下 +2 傷害，打倒敵人財氣多 +1。' },
  ex_zeus: { n: '宙斯的雷霆', kind: '神器', slot: 'weapon', own: 'zeus', icon: '霆', color: '#80c8ff', from: '希臘神話',
    d: '獨眼巨人替他打造的雷電：雷霆多跳一次。' },
  ex_athena: { n: '勝利女神像', kind: '神器', slot: 'weapon', own: 'athena', icon: '勝', color: '#c0c8e0', from: '希臘神話',
    d: '雅典娜神像手上捧著的小勝利女神：給隊友的護盾再多 3。' },
  ex_apollo: { n: '黃金七弦琴', kind: '神器', slot: 'weapon', own: 'apollo', icon: '琴', color: '#ffb030', from: '希臘神話',
    d: '赫爾墨斯用龜殼做來賠罪的琴：被動回的生命多 2；阿波羅的治療每一下多回 2。' },
  ex_poseidon: { n: '三叉戟', kind: '神器', slot: 'weapon', own: 'poseidon', icon: '叉', color: '#3090e0', from: '希臘神話',
    d: '一敲就能讓地面裂開、湧出泉水：大海嘯每多一個敵人再多 +1。' },
  ex_guanyin: { n: '楊柳淨瓶', kind: '神器', slot: 'weapon', own: 'guanyin', icon: '瓶', color: '#a0f0d0', from: '佛教',
    d: '插著楊柳枝的白玉瓶：補滿溢出變成的護盾加倍；每輪開始全隊回 1 生命。' },
  ex_ra: { n: '眼鏡蛇日輪', kind: '神器', slot: 'weapon', own: 'ra', icon: '輪', color: '#ff7020', from: '埃及神話',
    d: '盤著眼鏡蛇的太陽圓盤：白天每一下再多 2；黑夜打中的敵人燃燒 2 輪。' },
  ex_isis: { n: '生命之符', kind: '神器', slot: 'weapon', own: 'isis', icon: '☥', color: '#60a0ff', from: '埃及神話',
    d: '環形十字的護身符：救回隊友多給 6 護盾；伊西斯的治療每一下多回 3。' },
  ex_quetzal: { n: '綠咬鵑羽冠', kind: '神器', slot: 'weapon', own: 'quetzal', icon: '羽', color: '#40d0a0', from: '阿茲特克神話',
    d: '用最珍貴的綠色長羽毛做的頭冠：每穿過一位隊友，每一下再多 +1。' },
  ex_maui: { n: '魔法魚鉤', kind: '神器', slot: 'weapon', own: 'maui', icon: '鉤', color: '#d08040', from: '玻里尼西亞神話',
    d: '用祖母的下顎骨做的魚鉤：瑪烏伊每一下 +2 傷害。' },
  ex_lucifer: { n: '晨星王冠', kind: '邪物', slot: 'weapon', own: 'lucifer', icon: '冠', color: '#c8a0ff', from: '基督教傳說',
    d: '墮落前戴的光之王冠：傲慢發動時每一下再多 3。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_beelzebub: { n: '蒼蠅王權杖', kind: '邪物', slot: 'weapon', own: 'beelzebub', icon: '蠅', color: '#a0b040', from: '基督教傳說',
    d: '停滿蒼蠅的權杖：每輪開始蒼蠅每口多 1 傷害。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_cerberus: { n: '蜂蜜蛋糕', kind: '邪物', slot: 'weapon', own: 'cerberus', icon: '糕', color: '#d04020', from: '希臘神話',
    d: '下冥府的人拿來餵牠的蛋糕，吃了更有力：另外兩顆頭每口多 2 傷害。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_lilith: { n: '夜梟羽扇', kind: '邪物', slot: 'weapon', own: 'lilith', icon: '梟', color: '#d04090', from: '猶太傳說',
    d: '夜梟羽毛做的扇子：莉莉絲打恐懼中的敵人每一下 +3。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_loki: { n: '槲寄生之箭', kind: '邪物', slot: 'weapon', own: 'loki', icon: '箭', color: '#40c060', from: '北歐神話',
    d: '射死光明之神巴德爾的那支箭：洛基打錯亂中的敵人每一下 +5。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_daji: { n: '千年狐珠', kind: '邪物', slot: 'weapon', own: 'daji', icon: '珠', color: '#ff70b0', from: '封神演義',
    d: '狐狸精修煉千年的內丹：妲己每打中一下狐尾多 +1。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_babayaga: { n: '石臼與杵', kind: '邪物', slot: 'weapon', own: 'babayaga', icon: '臼', color: '#a08060', from: '斯拉夫民間故事',
    d: '她坐著飛來飛去的石臼：小屋每腳多 3 傷害；巴巴雅嘎每一下 +2。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_mosinaa: { n: '紅色小帽', kind: '邪物', slot: 'weapon', own: 'mosinaa', icon: '帽', color: '#70a040', from: '臺灣民間傳說',
    d: '見過魔神仔的人都說他戴著紅帽子：迷途少 1 層就能牽走。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_kappa: { n: '小黃瓜', kind: '邪物', slot: 'weapon', own: 'kappa', icon: '瓜', color: '#40b0a0', from: '日本妖怪傳說',
    d: '河童最愛吃的東西：每輪開始碟水多 +1。代價：每輪開始扣 1 生命。', roundCost: 1 },
  ex_llorona: { n: '濕透的白紗', kind: '邪物', slot: 'weapon', own: 'llorona', icon: '紗', color: '#90b0e8', from: '拉丁美洲都市傳說',
    d: '從河裡撈起來永遠不會乾的頭紗：打恐懼中的敵人每一下再多 3。代價：每輪開始扣 1 生命。', roundCost: 1 },
};
// 等級：白・普通、綠・精良、藍・優良、紫・卓越、橘・傳說。專屬兵器都是傳說；color 改成等級的顏色，原本的顏色留給線（line）
const TIER = [{ n: '普通', c: '#e6e6e6' }, { n: '精良', c: '#5ad16a' }, { n: '優良', c: '#4aa0ff' }, { n: '卓越', c: '#b673ff' }, { n: '傳說', c: '#ff9a30' }];
for (const it of Object.values(GEAR)) { if (it.own) it.tier = 4; it.line = it.color; it.color = TIER[it.tier].c; it.rank = TIER[it.tier].n; }
// 裝備清單：背包和誰身上穿什麼由呼叫的人存（試玩存在手機、主遊戲存在這一世的存檔），戰鬥裡每位神魔帶著 gear 陣列上場
const gearOf = (h) => (h.gear || []).filter((id) => GEAR[id]);
// 刷寶：同一種裝備每次掉的都不一樣。實際拿到的是一件「實體」（id 像 peachwood~k3x9），
// 記著原型 base、等級 t、隨機詞綴 a；特殊效果看原型，數值是原型加上詞綴
const baseOf = (id) => (GEAR[id] && GEAR[id].base) || id;
const wears = (h, id) => !!h && gearOf(h).some((g) => baseOf(g) === id);
// 隨機詞綴。v 是等級 1 的範圍，越高等級、越深層掉的越大；pct 的數值是比例（0.1 = 10%）
const AFX = {
  dmg: { p: '鋒利', v: [1, 2], s: 'wc', t: (v) => `每一下 +${v} 傷害` },
  ink: { p: '綿長', v: [0.08, 0.15], pct: 1, s: 'wc', t: (v) => `墨水 +${v}%` },
  wide: { p: '寬刃', v: [0.1, 0.2], pct: 1, s: 'w', t: (v) => `紅線加寬 ${v}%，比較好掃到敵人` },
  crit: { p: '致命', v: [0.05, 0.1], pct: 1, cap: 0.25, s: 'w', t: (v) => `${v}% 機率爆擊（那一下傷害 ×2）` },
  elite: { p: '屠魔', v: [0.1, 0.2], pct: 1, s: 'w', t: (v) => `打精英、魔王傷害 +${v}%` },
  burn: { p: '焚燒', v: [0.1, 0.2], pct: 1, cap: 0.35, s: 'w', t: (v) => `${v}% 機率讓敵人燃燒` },
  xboom: { p: '交會', v: [5, 9], s: 'wc', t: (v) => `紅線交會時爆炸，附近敵人受 ${v} 傷害` },
  killInk: { p: '貪墨', v: [0.15, 0.25], pct: 1, s: 'w', t: (v) => `每打倒一個敵人，自己下一招墨水 +${v}%` },
  killHeal: { p: '噬魂', v: [2, 4], s: 'wc', t: (v) => `每打倒一個敵人，自己回 ${v} 生命` },
  leech: { p: '嗜血', v: [0.05, 0.1], pct: 1, s: 'wc', t: (v) => `打出的傷害吸回 ${v}% 生命` },
  shield: { p: '堅固', v: [2, 3], s: 'c', t: (v) => `每輪開始護盾 +${v}` },
  regen: { p: '回春', v: [1, 2], s: 'c', t: (v) => `每輪開始回 ${v} 生命` },
  thorns: { p: '荊棘', v: [2, 4], s: 'c', t: (v) => `每次受傷，隨機一個敵人受 ${v} 傷害` },
};
const TIER_MUL = [1, 1, 1.3, 1.6, 2];
// 抽一件：base 原型、t 等級（0 白 → 4 橘）、lv 掉落的深度（層數＋世數）。詞綴數＝等級（白 0、綠 1 … 橘 4），專屬兵器 3 條
function rollItem(base, t, lv = 1) {
  const B = GEAR[base], slot = B.slot === 'weapon' ? 'w' : 'c', n = B.own ? 3 : t;
  const keys = Object.keys(AFX).filter((k) => AFX[k].s.includes(slot)), a = [];
  while (a.length < n && keys.length) a.push(rollAff(keys.splice(Math.floor(Math.random() * keys.length), 1)[0], t, lv));
  const uid = base + '~' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return { uid, rec: { b: base, t, lv, a } };
}
function rollAff(k, t, lv) {
  const A = AFX[k], raw = (A.v[0] + Math.random() * (A.v[1] - A.v[0])) * TIER_MUL[t] * Math.min(1.6, 1 + 0.03 * (lv - 1));
  return [k, A.pct ? Math.min(A.cap || 9, Math.round(raw * 100) / 100) : Math.max(1, Math.round(raw))];
}
// 把存檔裡的一件登記進 GEAR，之後所有地方都用 GEAR[uid] 查
function regItem(uid, r) {
  const B = GEAR[r.b];
  if (!B || B.base) return null;
  const st = { ...(B.st || {}) };
  for (const [k, v] of r.a) st[k] = Math.round(((st[k] || 0) + v) * 100) / 100;
  const lead = r.a.length && !B.own ? AFX[r.a[0][0]].p + '・' : '';
  const aff = r.a.map(([k, v]) => `<br><span class="aff">◆ ${AFX[k].t(AFX[k].pct ? Math.round(v * 100) : v)}</span>`).join('');
  return (GEAR[uid] = { ...B, base: r.b, tier: r.t, color: TIER[r.t].c, rank: TIER[r.t].n, n: lead + B.n, st, aff: r.a, d: B.d + aff });
}
// 好幾件疊起來的總上限，免得法寶三格全疊同一種
const STAT_CAP = { crit: 0.5, burn: 0.6, leech: 0.35, ink: 1, wide: 0.8, elite: 1, killInk: 0.6 };
const gstat = (h, k) => { const v = h ? gearOf(h).reduce((a, id) => a + ((GEAR[id].st || {})[k] || 0), 0) : 0; return STAT_CAP[k] ? Math.min(STAT_CAP[k], v) : v; };
// anyKind：這一世為人，神器、邪物都能用（專屬兵器還是只有本人能用）
const canUse = (heroId, id, anyKind) => { const it = GEAR[id]; return it.own ? it.own === heroId : anyKind || it.kind === (SIDE[heroId] === '神' ? '神器' : '邪物'); };
const hitR = () => HIT_R * (wears(hero(), 'ruyi') ? 1.5 : 1) * (skill().wide ? 1.5 : 1) * (1 + gstat(hero(), 'wide'));
const lineShape = (sk) => sk.shape === 'line' || sk.shape === 'dash';
const freeShape = (sk) => sk.shape === 'free' || sk.shape === 'zigzag';
let zones = [], flying = null;
// 移動：每位神魔每次輪到可以先走一段（最遠 MOVE_R），再畫招
let moving = false;
const MOVE_R = 230;
window.__g = () => ({ gs, zones, flying: !!flying });

// 直線的路徑：碰到戰場邊就停；帶八咫鏡會反射一次；extra 是青龍偃月刀斬殺後多出來的長度
function wallHit(p, d) {
  const tx = d.x > 0 ? (W - 6 - p.x) / d.x : d.x < 0 ? (6 - p.x) / d.x : Infinity;
  const ty = d.y > 0 ? (H - 6 - p.y) / d.y : d.y < 0 ? (FLOOR + 4 - p.y) / d.y : Infinity;
  return { t: Math.max(0, Math.min(tx, ty)), flipX: tx <= ty };
}
function rayPath(s, dir, L, extra = 0) {
  const pts = [s], ink = inkMax();
  let p = s, d = { ...dir }, used = 0, rem = L, bounce = wears(hero(), 'yata') ? 1 : 0;
  for (;;) {
    const w = wallHit(p, d);
    if (bounce && rem >= w.t - 2 && ink - used - w.t > 20) {
      p = { x: p.x + d.x * w.t, y: p.y + d.y * w.t }; pts.push(p); used += w.t;
      d = w.flipX ? { x: -d.x, y: d.y } : { x: d.x, y: -d.y };
      rem = ink - used; bounce--; continue;
    }
    const len = Math.min(rem + extra, w.t);
    pts.push({ x: p.x + d.x * len, y: p.y + d.y * len });
    break;
  }
  // 鎖鏈把線剪斷
  for (let i = 1; i < pts.length; i++) for (const c of cutters()) {
    const a = pts[i - 1], b = pts[i];
    const cut = cutHit(a, b, c); if (cut) { pts[i] = cut; pts.length = i + 1; }
  }
  return pts;
}
// 目標在線上的位置（從起點算的距離），拿來排出手順序
function along(u) {
  const c = center(u); let best = 1e9, at = 0, cum = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], L = dist(a, b) || 1;
    const t = Math.max(0, Math.min(1, ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / (L * L)));
    const dd = Math.hypot(a.x + (b.x - a.x) * t - c.x, a.y + (b.y - a.y) * t - c.y);
    if (dd < best) { best = dd; at = cum + t * L; }
    cum += L;
  }
  return at;
}
const lineHits = () => living().filter((u) => u !== hero() && path.some((p, i) => i && segHitsCircle(path[i - 1], p, center(u), hitR()))).sort((a, b) => along(a) - along(b));
function lineKills() {
  const sum = new Map();
  for (const s of results()) if (s.dmg && s.u.side === 'enemy') sum.set(s.u, (sum.get(s.u) || 0) + s.dmg);
  return [...sum].filter(([u, d]) => d >= u.hp).length;
}
function densify(pts, step = 12) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
  }
  return out;
}

// 裝備對出招結果的加成
function gearResults(h, res) {
  const sk = skill();
  if (wears(h, 'ex_guangong') && lineShape(sk)) res = res.map((s) => (s.dmg && s.u.side === 'enemy' ? { ...s, dmg: s.dmg + 3 } : s));
  if ((wears(h, 'ex_wukong') || wears(h, 'ex_houyi')) && lineShape(sk)) res = res.map((s) => (s.dmg && s.u.side === 'enemy' && !s.clone ? { ...s, dmg: s.dmg + 3 } : s));
  if (wears(h, 'ex_kuchisake') && sk.shape === 'dash') res = res.map((s) => (s.dmg && s.u.side === 'enemy' ? { ...s, dmg: s.dmg + (s.u.fear ? 6 : 3) } : s));
  if (wears(h, 'ex_hachi')) res = res.map((s) => (s.dmg && s.u.side === 'enemy' ? { ...s, dmg: s.dmg + (s.u.fear ? 8 : 4) } : s));
  if (wears(h, 'ex_mazu')) res = res.map((s) => (s.heal ? { ...s, heal: s.heal + 3 } : s));
  if (wears(h, 'ex_change') && h.res >= (h.cap || 4)) res = res.map((s) => (s.heal ? { ...s, heal: s.heal + 4 } : s));
  if (wears(h, 'ex_odin')) res = res.map((s) => (s.dmg && s.u.side === 'enemy' && s.u.exposed ? { ...s, dmg: s.dmg + 4 } : s));
  if (wears(h, 'ex_tigergranny')) res = res.map((s) => (s.dmg && s.u.side === 'enemy' ? { ...s, dmg: s.dmg + 3 } : s));
  if (wears(h, 'ex_caishen') || wears(h, 'ex_babayaga')) res = res.map((s) => (s.dmg && s.u.side === 'enemy' ? { ...s, dmg: s.dmg + 2 } : s));
  if (wears(h, 'ex_apollo')) res = res.map((s) => (s.heal ? { ...s, heal: s.heal + 2 } : s));
  if (wears(h, 'ex_isis')) res = res.map((s) => (s.heal ? { ...s, heal: s.heal + 3 } : s));
  if (wears(h, 'ex_lilith')) res = res.map((s) => (s.dmg && s.u.side === 'enemy' && s.u.fear ? { ...s, dmg: s.dmg + 3 } : s));
  if (wears(h, 'ex_loki')) res = res.map((s) => (s.dmg && s.u.side === 'enemy' && s.u.confused ? { ...s, dmg: s.dmg + 5 } : s));
  const foeHit = (s) => s.dmg && s.u.side === 'enemy';
  const plus = gstat(h, 'dmg') + (freeShape(sk) && (wears(h, 'kusanagi') || wears(h, 'tsuchigumo')) ? 4 : 0) + ((sk.shape === 'circle' || sk.shape === 'tap') && wears(h, 'vajra') ? 5 : 0);
  if (plus) res = res.map((s) => (foeHit(s) && !s.clone ? { ...s, dmg: s.dmg + plus } : s));
  if (wears(h, 'mjolnir') && lineShape(sk)) { const i = res.findIndex(foeHit); if (i >= 0) res = res.map((s, k) => (k === i ? { ...s, dmg: s.dmg + 10 } : s)); }
  if (wears(h, 'kitsunebi')) res = res.map((s) => (foeHit(s) ? { ...s, burn: Math.max(s.burn || 0, 1) } : s));
  if (wears(h, 'monkeypaw')) res = res.map((s) => (foeHit(s) ? { ...s, killHeal: Math.max(s.killHeal || 0, 4) } : s));
  if (wears(h, 'muramasa') && freeShape(sk)) {
    const seen = new Map();
    res = res.map((s) => {
      if (!s.dmg || s.u.side !== 'enemy') return s;
      const n = seen.get(s.u) || 0; seen.set(s.u, n + 1);
      return n ? { ...s, dmg: s.dmg + 3 * n, cost: 1 } : s;
    });
  }
  return res;
}

// 姻緣簿：出招前把這一招會打到的敵人兩兩綁起來
function gearLink(h) {
  h.inkBuff = 0; h.kInk = 0;
  if (!wears(h, 'ex_yuelao')) return;
  const en = [...new Set(hits.filter((u) => u.side === 'enemy' && !u.dead))];
  for (let i = 0; i + 1 < en.length; i += 2) { en[i].link = en[i + 1]; en[i + 1].link = en[i]; float(en[i + 1], '紅線', '#ff5c8d', 18); }
}

// 每一下打出去之後：紅線分傷、吸血、妖刀反噬
function gearOnApply(s) {
  const h = hero();
  if (s.dmg && s.u.side === 'enemy' && !s.linked && !s.shared) {
    if (wears(h, 'ex_dagda')) apply({ u: h, heal: 2 });
    const u = s.u;
    if (wears(h, 'ex_anubis') && !u.dead && !u.elite && u.hp <= u.maxHp / 4) {
      setTimeout(() => {
        if (u.dead) return;
        u.hp = 0; u.dead = true; u.deadAt = performance.now(); float(u, '秤心：吞掉', '#f0c040', 20); owe(u);
        fxPush({ type: 'ring', x: u.x, y: u.y - 46, color: '#f0c040', dur: 600 });
        if (h.hp > 2) { h.hp -= 2; float(h, '天秤 -2', '#f0c040', 18); }
      }, 260);
    }
  }
  if (s.dmg && s.u.link && !s.linked && !s.u.link.dead) {
    const o = s.u.link, v = Math.floor(s.dmg / 2);
    if (v > 0) setTimeout(() => { fxPush({ type: 'thread', a: { x: s.u.x, y: s.u.y - 46 }, b: { x: o.x, y: o.y - 46 }, dur: 500 }); apply({ u: o, dmg: v, linked: true }); }, 160);
  }
  if (s.dmg && s.u.side === 'enemy' && !s.u.noStatus && wears(h, 'dracula')) {
    const v = Math.min(Math.max(1, Math.round(s.dmg * 0.3)), h.maxHp - h.hp);
    if (v > 0) { h.hp += v; float(h, '吸 +' + v, '#e04060', 18); }
  }
  if (s.cost && h.hp > 1) { h.hp -= 1; float(h, '妖刀 -1', '#c060ff', 18); }
  // 隨機詞綴：吸血、燃燒、擊殺回血、擊殺回墨水
  if (!casting || !h || !s.dmg || s.u.side !== 'enemy' || s.shared || s.linked) return;
  const lc = gstat(h, 'leech');
  if (lc && !s.u.noStatus) { const v = Math.min(Math.max(1, Math.round(s.dmg * lc)), h.maxHp - h.hp); if (v > 0) { h.hp += v; float(h, '吸 +' + v, '#e04060', 16); } }
  if (!s.u.dead && Math.random() < gstat(h, 'burn')) addBurn(s.u, 1);
  if (s.u.dead && !s.u.lootKill) {
    s.u.lootKill = true;
    const kh = gstat(h, 'killHeal'), ki = gstat(h, 'killInk');
    if (kh) apply({ u: h, heal: kh });
    if (ki) { h.kInk = (h.kInk || 0) + ki; float(h, `下一招墨水 +${Math.round(h.kInk * 100)}%`, '#9fd8ff', 16); }
  }
}
// 爆擊、屠魔：出招打中敵人那一下才算
function gearRoll(s) {
  const h = hero();
  let d = s.dmg;
  if (s.u.elite && !s.pre) d = Math.round(d * (1 + gstat(h, 'elite')));
  if (Math.random() < gstat(h, 'crit')) { d *= 2; float(s.u, '爆擊', '#ffe070', 22); }
  return d === s.dmg ? s : { ...s, dmg: d };
}

// 出招跑完之後：留下冰地、乾坤圈；穿羽衣的可以飛
async function gearAfterMove(h, sk) {
  const en = [...new Set(hits.filter((u) => u.side === 'enemy' && !u.dead))];
  const foot = path.length > 1 ? densify(path, 10).map((p) => ({ x: p.x, y: p.y + 46 })) : [];
  if (wears(h, 'ex_brigid') && sk.shape !== 'circle' && sk.shape !== 'tap' && foot.length) zones.push({ type: 'fire', pts: foot, done: new Set() });
  if (wears(h, 'ex_tudigong')) { zones.push({ type: 'shrine', x: h.x, y: h.y }); float(h, '土地廟', '#ffc830', 18); }
  if (wears(h, 'ex_hermes')) for (const a of hits) if (a.side === 'ally' && a !== h && !a.dead) { a.inkBuff = 1.5; float(a, '墨水 +50%', '#f0d070', 18); }
  if (wears(h, 'ex_hanako')) for (const e of en) { e.trapped = true; float(e, '關進隔間', '#b060e0', 18); }
  if (wears(h, 'ex_horusshadow') && en.length) addRes(h, en.length);
  if (wears(h, 'ex_medusa') && path.length) { const end = path[path.length - 1]; for (const e of foes) if (!e.dead && dist(center(e), end) < 110) addStone(e, 1); fxPush({ type: 'ring', x: end.x, y: end.y, color: '#70d060', dur: 600 }); }
  if (wears(h, 'ex_yukionna') && sk.shape !== 'circle' && sk.shape !== 'tap' && path.length > 1) zones.push({ type: 'frost', pts: densify(path, 10).map((p) => ({ x: p.x, y: p.y + 46 })) });
  if (wears(h, 'qiankun') && sk.shape === 'circle' && closed) zones.push({ type: 'ring', poly: path.slice(), done: new Set() });
  if (!wears(h, 'hagoromo')) return;
  const go = $('.go'), txt = go.textContent;
  go.textContent = '留在這'; go.disabled = false;
  tip('<b>天女的羽衣</b>：點戰場上一個地方飛過去，或按「留在這」。');
  const to = await new Promise((res) => { flying = res; });
  flying = null; go.textContent = txt;
  if (to) await moveTo(h, { x: to.x, y: to.y + 46 }, 1.2, true);
  updateUi();
}

function gearNewRound(first) {
  zones = [];
  for (const e of foes || []) { e.link = null; e.trapped = false; }
  for (const h of heroes || []) h.rainUsed = false;
  for (const h of heroes || []) if (!h.dead) {
    const sh = gstat(h, 'shield'), rg = gstat(h, 'regen');
    if (sh) apply({ u: h, shield: sh });
    if (rg && !first) apply({ u: h, heal: rg });
  }
  if (first) return;
  for (const h of heroes) if (!h.dead) {
    const live = foes.filter((e) => !e.dead), plain = live.filter((e) => !e.elite);
    if (wears(h, 'pandora') && live.length) {
      if (Math.random() < 0.5) { float(h, '盒子：災厄飛向敵人', '#a070d0', 18); for (const e of live) tickDmg(e, 6, '#a070d0'); }
      else if (h.hp > 1) { const v = Math.min(3, h.hp - 1); h.hp -= v; float(h, '盒子反噬 -' + v, '#a070d0', 18); }
    }
    const pick = () => plain.filter((e) => !e.dead)[Math.floor(Math.random() * plain.filter((e) => !e.dead).length)];
    if (wears(h, 'gloryhand') && pick()) { const e = pick(); e.stun = true; e.stunTxt = '睡死了'; float(e, '光榮之手：睡死了', '#f0e0a0', 18); }
    if (wears(h, 'solomon') && pick()) { const e = pick(); e.confused = true; float(e, '指環：錯亂', '#ff9a30', 18); }
  }
  // 花布頭巾：每輪開始虎姑婆得 4 護盾
  for (const h of heroes) if (!h.dead && wears(h, 'ex_tigergranny')) apply({ u: h, shield: 4 });
  // 楊柳淨瓶：每輪開始全隊回 1
  for (const h of heroes) if (!h.dead && wears(h, 'ex_guanyin')) for (const a of heroes) if (!a.dead) apply({ u: a, heal: 1 });
  // 井中銅符：每輪開始全隊回 2
  for (const h of heroes) if (!h.dead && wears(h, 'ex_mazu')) for (const a of heroes) if (!a.dead) apply({ u: a, heal: 2 });
  // 邪物的代價：每輪開始扣生命（不會扣到倒下）
  for (const h of heroes) {
    const cost = gearOf(h).reduce((a, id) => a + (GEAR[id].roundCost || 0), 0);
    if (!h.dead && cost && h.hp > 1) { const v = Math.min(cost, h.hp - 1); h.hp -= v; float(h, '邪物 -' + v, '#c060ff', 18); }
  }
}
// 土地廟：附近的隊友受傷 -3
function gearHurt(h, d) {
  const th = gstat(h, 'thorns');
  if (d > 0 && th) { const live = foes.filter((e) => !e.dead); if (live.length) tickDmg(live[Math.floor(Math.random() * live.length)], th, '#80d080'); }
  if (d > 0 && wears(h, 'wara')) { const live = foes.filter((e) => !e.dead); if (live.length) tickDmg(live[Math.floor(Math.random() * live.length)], 3, '#c0a060'); }
  const z = zones.find((z) => z.type === 'shrine' && dist(z, h) < 150);
  if (!z || d <= 0) return d;
  float(h, '土地廟 -3', '#ffc830', 16);
  return Math.max(0, d - 3);
}
// 敵人要走過去打人之前：紅色雨衣讓他迷路、隔間關住他
async function gearApproach(e, t) {
  if (t.side === 'ally' && wears(t, 'ex_redgirl') && !t.rainUsed) {
    t.rainUsed = true; float(e, '在山裡迷路', '#ff4050');
    await moveTo(e, { x: rnd(300, 550), y: rnd(320, 660) }, 0.8);
    return false;
  }
  if (e.trapped && dist(e, t) > 150) { float(e, '走不出隔間', '#b060e0'); await wait(300); return false; }
  return true;
}

// 敵人走過去的路上有沒有冰地
function frostOnWay(e, to, type = 'frost') {
  const a = { x: e.x, y: e.y }, n = Math.ceil(dist(a, to) / 8);
  for (let k = 1; k <= n; k++) {
    const p = { x: a.x + (to.x - a.x) * k / n, y: a.y + (to.y - a.y) * k / n };
    const z = zones.find((z) => z.type === type && !(z.done && z.done.has(e)) && z.pts.some((q) => dist(q, p) < 26));
    if (z) return { z, at: p };
  }
  return null;
}
async function frostStop(e, ice) {
  zones = zones.filter((z) => z !== ice.z);
  fxPush({ type: 'ice', x: e.x, y: e.y, dur: 800 }); float(e, '踩到冰，凍住', '#a0e0ff');
  await wait(300);
  return false;
}
// 乾坤圈：走進圈裡的敵人受傷，每個敵人一個圈只算一次
function ringHit(e) {
  for (const z of zones) {
    if (z.type !== 'ring' || z.done.has(e) || !inPoly(center(e), z.poly)) continue;
    z.done.add(e);
    e.hp -= 10; e.flash = performance.now() + 200; float(e, '乾坤圈 10', '#ffd060');
    fxPush({ type: 'ring', x: e.x, y: e.y - 46, color: '#ffd060', dur: 500 });
    if (e.hp <= 0) { e.hp = 0; e.dead = true; e.deadAt = performance.now(); return false; }
  }
  return true;
}

// ───── 裝備的畫面 ─────
function gearLine(h) {
  const w = baseOf(gearOf(h).find((id) => GEAR[id].slot === 'weapon'));
  const color = { muramasa: '#c060ff', ruyi: '#ffb040', yata: '#ffe070' }[w] || (w && GEAR[w].own ? GEAR[w].line : '#ff3048');
  return { color, w: w === 'ruyi' ? 1.6 : 1 };
}
function gearDrawZones(now) {
  for (const z of zones) {
    if (z.type === 'snow') {
      g.globalAlpha = 0.35; g.strokeStyle = '#ffffff'; g.lineWidth = 18; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); z.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke();
      g.globalAlpha = 0.8; g.fillStyle = '#e0f4ff'; z.pts.forEach((p, i) => { if (i % 3 === 0) g.fillRect(p.x - 3 + (i % 2) * 6, p.y - 3, 4, 4); });
      g.globalAlpha = 1;
    } else if (z.type === 'fire') {
      g.globalAlpha = 0.35 + 0.15 * Math.sin(now / 120); g.strokeStyle = '#ff8a30'; g.lineWidth = 18; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); z.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke();
      g.globalAlpha = 0.9; g.fillStyle = '#ffe070'; z.pts.forEach((p, i) => { if (i % 4 === 0) g.fillRect(p.x - 2, p.y - 6 - ((now / 60 + i) % 8), 4, 6); });
      g.globalAlpha = 1;
    } else if (z.type === 'shrine') {
      g.globalAlpha = 0.5; g.strokeStyle = '#ffc830'; g.lineWidth = 3; g.setLineDash([10, 8]);
      g.beginPath(); g.ellipse(z.x, z.y, 150, 40, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.globalAlpha = 1; g.fillStyle = '#a03020'; g.fillRect(z.x - 14, z.y - 30, 28, 22); g.fillStyle = '#ffc830'; g.fillRect(z.x - 18, z.y - 36, 36, 7);
    } else if (z.type === 'frost') {
      g.globalAlpha = 0.45 + 0.15 * Math.sin(now / 300); g.strokeStyle = '#c0ecff'; g.lineWidth = 22; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); z.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke();
      g.fillStyle = '#fff'; z.pts.forEach((p, i) => { if (i % 4 === 0) g.fillRect(p.x - 2, p.y - 2, 4, 4); });
      g.globalAlpha = 1;
    } else if (z.type === 'ring') {
      g.globalAlpha = 0.5 + 0.2 * Math.sin(now / 250); g.strokeStyle = '#ffd060'; g.lineWidth = 5; g.setLineDash([12, 8]);
      g.beginPath(); z.poly.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ffd060'; g.globalAlpha = 0.08; g.fill(); g.globalAlpha = 1;
    }
  }
  // 姻緣簿的紅線
  g.strokeStyle = '#ff5c8d'; g.lineWidth = 2; g.globalAlpha = 0.8;
  for (const e of foes || []) if (e.link && !e.dead && !e.link.dead && foes.indexOf(e) < foes.indexOf(e.link)) {
    const a = center(e), b = center(e.link), mx = (a.x + b.x) / 2, my = Math.max(a.y, b.y) + 40;
    g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(mx, my, b.x, b.y); g.stroke();
  }
  g.globalAlpha = 1;
  for (const e of effects || []) if (e.type === 'thread') {
    const k = (now - e.t0) / e.dur; if (k >= 1) continue;
    g.globalAlpha = 1 - k; g.strokeStyle = '#ff5c8d'; g.lineWidth = 5; g.beginPath(); g.moveTo(e.a.x, e.a.y); g.lineTo(e.b.x, e.b.y); g.stroke(); g.globalAlpha = 1;
  }
}
// 裝備圖示：assets/gear/icons.png，每格 48px、一列 8 格（tools/gear_icons.py 從 Gemini 畫的圖切出來）
const ICON_IX = {"peachwood": 0, "coinsword": 1, "bronze": 2, "zhaoyao": 3, "ruyi": 4, "kusanagi": 5, "vajra": 6, "yata": 7, "qiankun": 8, "mjolnir": 9, "gungnir": 10, "xuanyuan": 11, "pingan": 12, "incense": 13, "jadepei": 14, "bell": 15, "peach": 16, "goldbell": 17, "aegis": 18, "hagoromo": 19, "nuwa": 20, "boneknife": 21, "coffinnail": 22, "soulscythe": 23, "lantern": 24, "tsuchigumo": 25, "kitsunebi": 26, "muramasa": 27, "tyrfing": 28, "chiyou": 29, "blackcat": 30, "paperman": 31, "skullbeads": 32, "wara": 33, "monkeypaw": 34, "faust": 35, "dracula": 36, "pandora": 37, "gloryhand": 38, "solomon": 39, "ex_guangong": 40, "ex_yuelao": 41, "ex_yukionna": 42, "ex_brigid": 43, "ex_tudigong": 44, "ex_hermes": 45, "ex_dagda": 46, "ex_hanako": 47, "ex_anubis": 48, "ex_hachi": 49, "ex_medusa": 50, "ex_horusshadow": 51, "ex_redgirl": 52, "ex_wukong": 53, "ex_houyi": 54, "ex_mazu": 55, "ex_yama": 56, "ex_kuchisake": 57, "daopao": 58, "huxinjing": 59, "yemingzhu": 60, "shroud": 61, "mummywrap": 62, "wolfpelt": 63, "hopediamond": 64, "ex_change": 65, "ex_odin": 66, "ex_tigergranny": 67, "ex_cthulhu": 68, "ex_bloodymary": 69, "rattan": 70, "magatama": 71, "dingfeng": 72, "achilles": 73, "jingping": 74, "brisingamen": 75, "goldmail": 76, "grail": 77, "voodoo": 78, "jiangshi": 79, "tarot": 80, "soulbanner": 81, "headless": 82, "fangs": 83, "reaper": 84, "deadbook": 85, "ex_caishen": 86, "ex_zeus": 87, "ex_athena": 88, "ex_apollo": 89, "ex_poseidon": 90, "ex_guanyin": 91, "ex_ra": 92, "ex_isis": 93, "ex_quetzal": 94, "ex_maui": 95, "ex_lucifer": 96, "ex_beelzebub": 97, "ex_cerberus": 98, "ex_lilith": 99, "ex_loki": 100, "ex_daji": 101, "ex_babayaga": 102, "ex_mosinaa": 103, "ex_kappa": 104, "ex_llorona": 105};
const ICON_SRC = 'assets/gear/icons.png?v=5';
const iconImg = Object.assign(new Image(), { src: (window.EMBED && EMBED['assets/gear/icons.png']) || ICON_SRC });
// HTML 用：px 是顯示大小；沒有圖的（不認得的原型）退回原本的字
function gicon(id, px = 32) {
  const it = GEAR[id], i = ICON_IX[baseOf(id)];
  if (i == null) return `<b class="gtext" style="color:${it.color}">${it.icon}</b>`;
  const k = px / 48;
  return `<span class="gicon" style="width:${px}px;height:${px}px;background-image:url('${iconImg.src}');background-size:${384 * k}px auto;background-position:-${(i % 8) * 48 * k}px -${Math.floor(i / 8) * 48 * k}px;border-color:${it.color}"></span>`;
}
// 名字上面的小方塊：身上的裝備
function gearIcons(u, top) {
  const ids = gearOf(u);
  ids.forEach((id, i) => {
    const it = GEAR[id], x = u.x - ids.length * 11 + i * 22, y = top - 46;
    g.fillStyle = '#000'; g.fillRect(x, y, 20, 20);
    g.strokeStyle = it.color; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, 18, 18);
    const ix = ICON_IX[baseOf(id)];
    if (ix != null && iconImg.complete && iconImg.naturalWidth) { g.imageSmoothingEnabled = false; g.drawImage(iconImg, (ix % 8) * 48, Math.floor(ix / 8) * 48, 48, 48, x + 1, y + 1, 18, 18); }
    else { g.fillStyle = it.color; g.font = 'bold 13px Huninn, sans-serif'; g.textAlign = 'center'; g.fillText(it.icon, x + 10, y + 15); }
  });
}
// 下方「輪到誰」旁邊列出裝備，點一下看效果
function gearWho(h) {
  const ids = gearOf(h); if (!ids.length) return;
  ids.forEach((id) => {
    const it = GEAR[id], b = document.createElement('button');
    b.className = 'btn gear-chip'; b.style.borderColor = it.color; b.innerHTML = gicon(id, 28);
    b.onclick = () => tip(`<b style="color:${it.color}">${it.n}</b>（${it.rank}）：${it.d}`);
    $('.who').appendChild(b);
  });
}

// 「已穿上」標示：綠色勾＋誰穿著；沒人穿就寫在背包裡
function wornTag(store, id) {
  const o = wornBy(store, id);
  return o ? `<span class="worn">✔ 已穿上・${HEROES[o].name}</span>` : '<span class="unworn">背包裡・沒人穿</span>';
}
// 剛剛穿上的提示，下一個畫面最上面顯示一次
// 裝備說明：每一段各自成一塊，手機上斷行才不會只剩一個字掛在下一行
const gdesc = (d) => `<span class="gd">${String(d).split('<br>').map((x) => `<span>${x}</span>`).join('')}</span>`;
function flashNote(store) { const n = store.flash; store.flash = ''; return n ? `<p class="worn-flash">${n}</p>` : ''; }
function putOn(store, h, sl, id) {
  for (const o in store.eq) for (const k in store.eq[o] || {}) if (store.eq[o][k] === id) store.eq[o][k] = null;
  store.eq[h] = store.eq[h] || {}; store.eq[h][sl] = id; store.save();
  store.flash = `✔ ${HEROES[h].name}穿上了「${GEAR[id].n}」`; sfx('shield');
}
// 整理裝備的畫面。store：{ bag 背包, eq {神魔: {兵器, 法寶}}, heroes 可以換裝的神魔, anyKind(神魔) 這位能不能神器邪物都用, save() }
// fixed：只能看、不能換的神魔（前世之影穿著死前的裝備）[{ id, gear, tag }]
function gearBox(store, done, doneText = '繼續', fixed = []) {
  const kindText = (hid) => store.anyKind && store.anyKind(hid) ? '這一世為人・神器邪物都能用' : `${SIDE[hid]}族・只能用${SIDE[hid] === '神' ? '神器' : '邪物'}`;
  const rows = store.heroes.map((hid) => `<div class="gear-hero"><b style="color:${HEROES[hid].color}">${HEROES[hid].name}</b>（${kindText(hid)}）
    ${EQ.map((sl) => { const id = (store.eq[hid] || {})[sl], it = GEAR[id];
      return `<button class="btn opt gslot gearrow" data-h="${hid}" data-s="${sl}">${it ? gicon(id, 40) : ''}${EQ_NAME[sl]}：${it ? `<span class="worn">✔ 已穿上</span> <b style="color:${it.color}">${it.n}</b><br>${it.d}` : '<span class="unworn">空的，點一下裝上</span>'}</button>`; }).join('')}</div>`).join('');
  const fix = fixed.map((f) => `<div class="gear-hero"><b style="color:${HEROES[f.id].color}">${HEROES[f.id].name}</b><span class="muted">（${f.tag || ''}・穿著原本的裝備，不能換）</span>
    ${f.gear.length ? f.gear.filter((id) => GEAR[id]).map((id) => `<p><b style="color:${GEAR[id].color}">${GEAR[id].n}</b>：${GEAR[id].d}</p>`).join('') : '<p class="muted">沒有裝備。</p>'}</div>`).join('');
  const junk = gearJunk(store);
  showBox(`<h2>裝備</h2>${flashNote(store)}<p class="muted">每人四格：兵器加強紅線和攻擊、衣甲偏防守、飾品偏加成、法寶有特殊效果，效果疊在一起。背包 ${store.bag.length}/${BAG_MAX}。${store.note || ''}點欄位換裝。</p>${rows}${fix}
    ${store.codex ? `<button class="btn wide gcodex" style="margin-top:10px">${codexLabel(store.codex)}</button>` : ''}
    ${store.craft ? `<button class="btn wide gcraft" style="margin-top:10px">打造：拆解、重洗詞綴、升階（魂晶 ${store.craft.mats()}）</button>` : ''}
    ${store.toss && junk.length ? `<button class="btn wide gjunk" style="margin-top:10px">${store.craft ? `拆掉沒穿的白・綠裝（${junk.length} 件，魂晶 +${junk.reduce((a, id) => a + SALVAGE[GEAR[id].tier], 0)}）` : `丟掉沒穿的白・綠裝（${junk.length} 件）`}</button>` : ''}
    <button class="btn primary wide gdone" style="margin-top:10px">${doneText}</button>`);
  const jb = $('.box .gjunk');
  if (jb) jb.onclick = () => { for (const id of junk) { if (store.craft) store.craft.add(SALVAGE[GEAR[id].tier]); store.toss(id); } store.save(); gearBox(store, done, doneText, fixed); };
  const xb = $('.box .gcodex');
  if (xb) xb.onclick = () => codexBox(store.codex, () => gearBox(store, done, doneText, fixed));
  const cb = $('.box .gcraft');
  if (cb) cb.onclick = () => craftBox(store, () => gearBox(store, done, doneText, fixed));
  document.querySelectorAll('.box .gslot').forEach((b) => b.onclick = () => gearPickFor(store, b.dataset.h, b.dataset.s, () => gearBox(store, done, doneText, fixed)));
  $('.box .gdone').onclick = () => { store.save(); done(); };
}
function gearPickFor(store, hid, sl, back) {
  const list = store.bag.filter((id) => GEAR[id] && GEAR[id].slot === slotType(sl) && canUse(hid, id, store.anyKind && store.anyKind(hid))).sort((a, b) => GEAR[b].tier - GEAR[a].tier);
  const holder = (id) => { const o = wornBy(store, id); if (!o) return null; return o === hid && (store.eq[hid] || {})[sl] === id ? null : o; };
  showBox(`<h2>${HEROES[hid].name}・${EQ_NAME[sl]}</h2>
    ${list.length ? list.map((id) => { const it = GEAR[id], o = holder(id);
      return `<button class="btn opt gpick gearrow" data-id="${id}" style="border-color:${it.color}">${gicon(id, 40)}<b style="color:${it.color}">${it.n}</b>（${it.rank}・${it.kind}${it.from ? '・' + it.from : ''}）<br>${(store.eq[hid] || {})[sl] === id ? '<span class="worn">✔ 正穿在身上</span>' : o ? `<span class="unworn">${o === hid ? '穿在自己別的格子，點了會移過來' : `在${HEROES[o].name}身上，點了會換過來`}</span>` : '<span class="unworn">背包裡・沒人穿</span>'}${gdesc(it.d)}</button>`; }).join('') : '<p class="muted">倉庫裡沒有這一格能用的裝備。</p>'}
    <button class="btn opt gpick" data-id="">卸下</button><button class="btn wide gback" style="margin-top:8px">返回</button>`);
  document.querySelectorAll('.box .gpick').forEach((b) => b.onclick = () => {
    const id = b.dataset.id;
    if (id) putOn(store, hid, sl, id);
    else { store.eq[hid] = store.eq[hid] || {}; store.eq[hid][sl] = null; store.save(); store.flash = `${HEROES[hid].name}的${EQ_NAME[sl]}卸下了`; }
    back();
  });
  $('.box .gback').onclick = back;
}
// 掉落：從 ids 裡選一件放進背包，再自己選要給誰裝上，接著可以整理裝備
function gearOffer(store, ids, title, next, nextText = '繼續') {
  if (!ids.length) return next();
  const forWho = (id) => GEAR[id].own ? HEROES[GEAR[id].own].name + '專屬' : GEAR[id].kind === '神器' ? '神族能用' : '魔族能用';
  showBox(`<h2>${title}</h2><p>選一件帶走：</p>
    ${ids.map((id) => { const it = GEAR[id]; return `<button class="btn opt gget" data-id="${id}" style="border-color:${it.color}">【${SLOT[it.slot]}】<b style="color:${it.color}">${it.n}</b>（${it.rank}・${it.kind}・${forWho(id)}）${gdesc(it.d)}</button>`; }).join('')}`);
  document.querySelectorAll('.box .gget').forEach((b) => b.onclick = () => {
    const id = b.dataset.id; store.bag.push(id); store.save();
    gearGive(store, id, () => gearBox(store, next, nextText));
  });
}
// 拿到的裝備先進背包，玩家自己點要給誰裝上（或先收著）
function gearGive(store, id, back) {
  const it = GEAR[id], sl = it.slot, can = store.heroes.filter((h) => canUse(h, id, store.anyKind && store.anyKind(h)));
  // 每位能用的人：有空格就放空格，沒有就列出每一格讓你選要換下哪一件
  const opts = can.flatMap((h) => { const e = store.eq[h] || {}, sls = EQ.filter((x) => slotType(x) === sl), free = sls.find((x) => !GEAR[e[x]]); return free ? [[h, free]] : sls.map((x) => [h, x]); });
  showBox(`<h2>${gicon(id, 40)} ${SLOT[sl]}：<b style="color:${it.color}">${it.n}</b></h2><p class="muted">已放進背包。要給誰裝上？</p>
    ${opts.map(([h, x]) => { const cur = GEAR[(store.eq[h] || {})[x]];
      return `<button class="btn opt ggive" data-h="${h}" data-s="${x}"><b style="color:${HEROES[h].color}">${HEROES[h].name}</b>・${EQ_NAME[x]}・${cur ? `換下<b style="color:${cur.color}">${cur.n}</b>` : '這格空著'}</button>`; }).join('') || '<p class="muted">這一隊沒有人能用，先收在背包。</p>'}
    <button class="btn wide ggive" data-h="" style="margin-top:8px">先放背包</button>`);
  document.querySelectorAll('.box .ggive').forEach((b) => b.onclick = () => {
    const h = b.dataset.h;
    if (h) putOn(store, h, b.dataset.s, id);
    back();
  });
}
// ───── 裝備圖鑑 ─────
// 每種裝備第一次拿到藍、紫、橘各點亮一格（原型等級比較高的只算它掉得出來的顏色，專屬兵器只有橘）。
// 每點亮 10 格，全隊傷害、墨水永久 +1%（最多 +13%，轉生也留著）。codex 是存檔裡的 { '原型:等級': 1 }
const CODEX_T = [2, 3, 4];
function codexCells() {
  const out = [];
  for (const [b, it] of Object.entries(GEAR)) if (!it.base) for (const t of CODEX_T) if (it.own ? t === 4 : t >= it.tier) out.push(b + ':' + t);
  return out;
}
function codexLight(codex, id) {
  const it = GEAR[id]; if (!it || it.tier < 2) return false;
  const k = baseOf(id) + ':' + it.tier; if (codex[k]) return false;
  codex[k] = 1; return true;
}
const codexLit = (codex) => codexCells().filter((k) => codex[k]).length;
const codexBonus = (codex) => Math.floor(codexLit(codex) / 10) / 100;
const codexLabel = (codex) => { const n = codexLit(codex); return `裝備圖鑑 ${n}/${codexCells().length} 格・全隊傷害、墨水 +${Math.round(codexBonus(codex) * 100)}%（再 ${10 - n % 10} 格 +1%）・只收藍紫橘，每種每色第一次拿到才亮一格`; };
function codexBox(codex, back) {
  const groups = [];
  for (const k of ['神器', '邪物']) for (const sl of Object.keys(SLOT)) groups.push([`${k}・${SLOT[sl]}`, (it) => it.kind === k && it.slot === sl && !it.own]);
  groups.push(['專屬兵器', (it) => it.own]);
  const cell = (b) => { const it = GEAR[b], ts = CODEX_T.filter((t) => (it.own ? t === 4 : t >= it.tier)), any = ts.some((t) => codex[b + ':' + t]);
    return `<div class="cdx${any ? '' : ' off'}" title="${it.n}">${gicon(b, 36)}<div class="cdx-dots">${ts.map((t) => `<i style="background:${codex[b + ':' + t] ? TIER[t].c : '#333'}"></i>`).join('')}</div><small>${any ? it.n : '？？？'}</small></div>`; };
  showBox(`<h2>裝備圖鑑</h2><p class="muted">每種裝備第一次拿到<b style="color:${TIER[2].c}">藍</b>、<b style="color:${TIER[3].c}">紫</b>、<b style="color:${TIER[4].c}">橘</b>各點亮一格（升階得到的也算）。每 10 格全隊傷害、墨水永久 +1%，轉生也留著。</p>
    <p><b>${codexLabel(codex)}</b></p>
    ${groups.map(([n, f]) => `<h3>${n}</h3><div class="cdx-grid">${Object.keys(GEAR).filter((b) => !GEAR[b].base && f(GEAR[b])).sort((a, b) => GEAR[a].tier - GEAR[b].tier).map(cell).join('')}</div>`).join('')}
    <button class="btn primary wide cdback" style="margin-top:10px">返回</button>`);
  $('.box .cdback').onclick = back;
}
// ───── 打造 ─────
// 拆解：裝備拆成魂晶（白 1、綠 2、藍 4、紫 8、橘 16）。重洗：同一件、同等級，詞綴全部重抽。升階：等級 +1，多一條詞綴
const SALVAGE = [1, 2, 4, 8, 16], REROLL = [0, 3, 6, 12, 24], UPGRADE = [4, 10, 24, 50];
// 打造要用的 store.craft：{ mats() 現有魂晶, add(n) 加減魂晶, rec(id) 這件的紀錄（舊存檔的原型裝備沒有）, set(id, rec) 存回去 }
function rerollRec(r) { return { ...r, a: rollItem(r.b, r.t, r.lv).rec.a }; }
function upgradeRec(r) {
  const B = GEAR[r.b], slot = B.slot === 'weapon' ? 'w' : 'c', have = new Set(r.a.map((x) => x[0]));
  const t = r.t + 1, free = Object.keys(AFX).filter((k) => AFX[k].s.includes(slot) && !have.has(k));
  return { ...r, t, a: free.length ? [...r.a, rollAff(free[Math.floor(Math.random() * free.length)], t, r.lv)] : r.a };
}
function wornBy(store, id) { return store.heroes.find((h) => Object.values(store.eq[h] || {}).includes(id)) || Object.keys(store.eq).find((h) => Object.values(store.eq[h] || {}).includes(id)); }
function craftBox(store, back) {
  const C = store.craft, list = store.bag.filter((id) => GEAR[id]).sort((a, b) => GEAR[b].tier - GEAR[a].tier);
  showBox(`<h2>打造</h2><p>魂晶：<b class="mats">${C.mats()}</b></p>
    <p class="muted">點一件裝備：拆成魂晶、重洗詞綴（同等級全部重抽），或升階（多一條詞綴）。</p>
    ${list.map((id) => { const it = GEAR[id], o = wornBy(store, id); return `<button class="btn opt cpick gearrow" data-id="${id}" style="border-color:${it.color}">${gicon(id, 40)}<b style="color:${it.color}">${it.n}</b>（${it.rank}・${SLOT[it.slot]}）<br>${wornTag(store, id)}</button>`; }).join('') || '<p class="muted">背包是空的。</p>'}
    <button class="btn primary wide cback" style="margin-top:8px">返回</button>`);
  document.querySelectorAll('.box .cpick').forEach((b) => b.onclick = () => craftItem(store, b.dataset.id, () => craftBox(store, back)));
  $('.box .cback').onclick = back;
}
function craftItem(store, id, back, note = '') {
  const C = store.craft, it = GEAR[id], r = C.rec(id), o = wornBy(store, id), m = C.mats();
  const rc = REROLL[it.tier], uc = it.tier < 4 ? UPGRADE[it.tier] : 0;
  const btn = (cls, label, cost, ok) => `<button class="btn wide ${cls}" style="margin-top:8px"${ok ? '' : ' disabled'}>${label}${cost ? `（魂晶 −${cost}）` : ''}</button>`;
  showBox(`<h2 style="color:${it.color}">${gicon(id, 48)} ${it.n}</h2><p class="muted">${it.rank}・${SLOT[it.slot]}・${it.kind}</p><p>${wornTag(store, id)}</p>
    <p>${it.d}</p>${note ? `<p class="loot-legend">${note}</p>` : ''}<p>魂晶：<b>${m}</b></p>
    ${r && rc ? btn('crr', '重洗詞綴', rc, m >= rc) : ''}
    ${r && uc ? btn('cup', `升階成${TIER[it.tier + 1].n}`, uc, m >= uc) : ''}
    ${btn('csal', `拆解（魂晶 +${SALVAGE[it.tier]}）`, 0, true)}
    <button class="btn primary wide cback" style="margin-top:8px">返回</button>`);
  const redo = (rec, msg) => { C.set(id, rec); regItem(id, rec); store.save(); sfx(rec.t >= 3 ? 'rare' : 'drop'); craftItem(store, id, back, msg); };
  const rr = $('.box .crr'); if (rr) rr.onclick = () => { C.add(-rc); redo(rerollRec(r), '詞綴重洗了'); };
  const up = $('.box .cup'); if (up) up.onclick = () => { C.add(-uc); const nr = upgradeRec(r); C.set(id, nr); regItem(id, nr); const lit = store.codex && codexLight(store.codex, id); redo(nr, `升階成${TIER[nr.t].n}！${lit ? '圖鑑點亮一格！' : ''}`); };
  $('.box .csal').onclick = () => {
    for (const h in store.eq) for (const sl in store.eq[h] || {}) if (store.eq[h][sl] === id) store.eq[h][sl] = null;
    C.add(SALVAGE[it.tier]); store.toss(id); store.save(); sfx('drop'); back();
  };
  $('.box .cback').onclick = back;
}
// 沒人穿的白、綠裝：背包滿了可以一次丟掉
function gearJunk(store) {
  const worn = new Set(Object.values(store.eq).flatMap((e) => Object.values(e || {})));
  return store.bag.filter((id) => GEAR[id] && GEAR[id].base && GEAR[id].tier <= 1 && !worn.has(id));
}
// 刷寶的掉落：全部自動收進背包。地上一排掉出來，紫裝、橘裝有光柱和專屬音效；點一件可以直接給人穿
function gearLoot(store, ids, title, next, fresh = true) {
  if (!ids.length) return next();
  let extra = '';
  if (fresh) {
    for (const id of ids) if (!store.bag.includes(id)) store.bag.push(id);
    const lit = store.codex ? ids.filter((id) => codexLight(store.codex, id)) : [];
    if (store.codex) {
      // 為什麼掉了幾件、圖鑑只亮幾格：白、綠不收錄；同一種同一色只算第一次
      const low = ids.filter((id) => GEAR[id] && GEAR[id].tier < 2).length, dup = ids.length - low - lit.length;
      const why = [low ? `${low} 件白、綠不收錄` : '', dup ? `${dup} 件同款同色已經收錄過` : ''].filter(Boolean).join('、');
      extra += `<p class="${lit.length ? 'loot-legend' : 'muted'}">${lit.length ? `圖鑑點亮 ${lit.length} 格！` : '圖鑑沒有新的一格。'}${why ? `（${why}）` : ''}<br><small>${codexLabel(store.codex)}</small></p>`;
    }
    // 背包超過 30 件：自動拆掉沒穿的白、綠、藍裝（最差的先拆），紫、橘不會自動拆
    if (store.bag.length > BAG_MAX && store.toss) {
      const worn = new Set(Object.values(store.eq).flatMap((e) => Object.values(e || {})));
      const junk = store.bag.filter((id) => GEAR[id] && GEAR[id].base && GEAR[id].tier <= 2 && !worn.has(id) && !ids.includes(id)).sort((a, b) => GEAR[a].tier - GEAR[b].tier);
      let n = 0, m = 0;
      while (store.bag.length > BAG_MAX && junk.length) { const id = junk.shift(); m += SALVAGE[GEAR[id].tier]; if (store.craft) store.craft.add(SALVAGE[GEAR[id].tier]); store.toss(id); n++; }
      if (n) extra += `<p class="muted">背包滿了（${BAG_MAX} 格），自動拆掉 ${n} 件沒穿的舊裝${store.craft ? `，魂晶 +${m}` : ''}。</p>`;
      if (store.bag.length > BAG_MAX) extra += `<p class="loot-legend">背包超過 ${BAG_MAX} 格了：紫、橘裝不會自動拆，去「整理裝備 → 打造」拆掉用不到的吧。</p>`;
    }
    store.save();
    store.lootNote = extra;
  } else extra = store.lootNote || '';
  const worn = (id) => store.heroes.find((h) => Object.values(store.eq[h] || {}).includes(id));
  const forWho = (it) => it.own ? HEROES[it.own].name + '專屬' : it.kind === '神器' ? '神族能用' : '魔族能用';
  const best = Math.max(...ids.map((id) => GEAR[id].tier));
  showBox(`<h2>${title}</h2>${flashNote(store)}
    <div class="loot-ground${fresh ? '' : ' still'}">${ids.map((id, i) => { const it = GEAR[id]; return `<div class="loot-drop t${it.tier}" style="--c:${it.color};--d:${i * 0.28}s"><i></i>${gicon(id, 34)}</div>`; }).join('')}</div>
    ${best >= 4 ? '<p class="loot-legend">傳說掉落！</p>' : ''}${extra}
    <p class="muted">全部收進背包了（背包 ${store.bag.length}/${BAG_MAX}，裝備永久保留）。點一件直接給人裝上。</p>
    ${ids.map((id) => { const it = GEAR[id], o = worn(id); return `<button class="btn opt lget gearrow" data-id="${id}" style="border-color:${it.color}">${gicon(id, 40)}【${SLOT[it.slot]}】<b style="color:${it.color}">${it.n}</b>（${it.rank}・${forWho(it)}）<br>${o ? `<span class="worn">✔ 已穿上・${HEROES[o].name}</span>` : '<span class="unworn">背包裡・點一下給人穿</span>'}${gdesc(it.d)}</button>`; }).join('')}
    <div class="box-foot"><div class="row2"><button class="btn wide lbox">整理裝備</button><button class="btn primary wide lgo">繼續</button></div></div>`);
  const again = () => gearLoot(store, ids, title, next, false);
  document.querySelectorAll('.box .lget').forEach((b) => b.onclick = () => gearGive(store, b.dataset.id, again));
  $('.box .lbox').onclick = () => gearBox(store, again, '返回');
  $('.box .lgo').onclick = () => { hideBox(); next(); };
  if (fresh) ids.forEach((id, i) => setTimeout(() => sfx(['drop', 'drop', 'drop', 'rare', 'legend'][GEAR[id].tier]), 280 * i + 380));
}
// 換了裝備，場上的神魔也要更新（例如出招說明、線的樣子）
function refreshGear() { if (heroes && who >= 0 && !busy) renderSkills(); }

// ───── 點角色看說明 ─────
// 點一下角色或敵人（不拖動）就跳出說明；連點招式時點一下是選目標，要長按才看說明
let press = null;
const unitAt = (p) => [...heroes, ...foes].filter((u) => !u.dead || u.side === 'ally').map((u) => ({ u, d: Math.min(dist(center(u), p), dist({ x: u.x, y: u.y - 20 }, p)) })).filter((x) => x.d < 52).sort((a, b) => a.d - b.d).map((x) => x.u)[0];
function pressStart(p, holdOnly) {
  const u = unitAt(p);
  press = { p, t: performance.now(), u, moved: 0, holdOnly, timer: null, done: false };
  if (u) press.timer = setTimeout(() => {
    if (!press || press.moved > 12) return;
    press.done = true; drawing = false; clearPath(); showInfo(press.u);
  }, 500);
}
function pressMove(p) { if (press) press.moved = Math.max(press.moved, dist(p, press.p)); }
function pressEnd() {
  if (!press) return null;
  clearTimeout(press.timer);
  const pr = press; press = null;
  if (pr.done) return null;
  return { p: pr.p, u: pr.u, tap: !pr.holdOnly && pr.moved < 12 && performance.now() - pr.t < 400 };
}

const FROST_MAX = 3;
function statusRows(u) {
  const r = [];
  if (u.side === 'ally') {
    if (u.dead) r.push(['倒下', '這一層不能行動。過關後會被拉回來，帶著四成生命上下一層。']);
    if (u.shield) r.push([`護盾 ${u.shield}`, '先替他擋掉這麼多傷害。']);
    const R = HEROES[u.id].res;
    if (R) r.push([`${R[0]} ${u.res}/${u.cap || R[1]}`, u.passive.d]);
    if (u.inkBuff) r.push(['雙蛇杖', '下一招的墨水 +50%。']);
    if (u.wine) r.push(['溫酒', `天賦「${u.talent.n}」發動中：下一招每一下傷害 +${u.wine}。`]);
    if (u.taunt) r.push(['嘲諷', '這一輪一般敵人都改打他（精英不受影響）。']);
    const aim = foes.filter((e) => !e.dead && !e.frozen && !e.confused && e.intent && (e.intent.all || e.intent.target === u));
    if (aim.length) r.push(['被盯上', aim.map((e) => `${e.name}要打他 ${e.intent.dmg}`).join('、') + '。']);
  } else {
    if (u.frozen) r.push(['凍住', '下一次輪到他時不能行動，之後解凍。']);
    if (u.frost) r.push([`冰霜 ${u.frost}/${FROST_MAX}`, `疊到 ${FROST_MAX} 層就凍住，每過一輪少 1 層。雪女的冰柱打凍住的敵人會碎冰重擊。`]);
    if (u.red) r.push(['紅線（緣）', '月老綁上的紅線，到下一輪為止：他受傷時，其他綁紅線的敵人也受一半。']);
    if (u.link && !u.link.dead) r.push(['姻緣簿', `和${u.link.name}綁在一起：其中一個受傷，另一個也受一半。`]);
    if (u.confused) r.push(['錯亂', '被亂點鴛鴦或迷路了：下一次行動改打自己的同伴。']);
    if (u.trapped) r.push(['關在隔間', '這一輪走不出去，只能打身邊很近的人。']);
    if (u.stun) r.push(['石像', '被美杜莎石化：下一次輪到他時不能行動。石像崩碎打石像會碎掉重擊。']);
    if (u.stone) r.push([`石化 ${u.stone}/3`, '疊到 3 層變成石像，下次不能行動。']);
    if (u.burn) r.push([`燃燒 ${u.burn} 輪`, '每輪開始受 3 傷害。布麗姬打燃燒中的敵人每一下多 4。']);
    if (u.fear) r.push(['恐懼', '下一次攻擊傷害減半。']);
    if (u.mark) r.push(['七日之期', '被八尺大人標記，整層都在：受到每一下攻擊都 +2。']);
    if (u.lost) r.push([`迷途 ${u.lost}/5`, '疊到 5 層就迷路，下次行動改打自己的同伴。']);
    if (u.mad) r.push([`瘋狂 ${u.mad}/${run.madCap}`, `被克蘇魯侵蝕，整層都在：每輪開始受 ${run.madDmg * u.mad} 傷害。克蘇魯的從深海甦醒每層多 4 傷害。`]);
    if (u.exposed) r.push(['現出原形', `被火眼金睛、奧丁的渡鴉或雅典娜的貓頭鷹看穿，到下一輪為止：受到每一下攻擊 +${run.exposeDmg}。`]);
    if (u.book) r.push(['生死簿', '被閻羅王寫上名字，整層都在：一般敵人生命掉到兩成以下直接勾銷。']);
  }
  return r;
}
function showInfo(u) {
  const st = statusRows(u), row = (k, v, c) => `<p><b style="color:${c || 'var(--gold)'}">${k}</b>：${v}</p>`;
  let html;
  if (u.side === 'ally') {
    const H = HEROES[u.id];
    html = `<h2 style="color:${H.color}">${H.name}</h2><p class="muted">${H.role}・${SIDE[u.id]}族${u.lv < 99 ? `・Lv${u.lv}` : ''}</p>
      <p>生命 ${u.hp}/${u.maxHp}</p>
      ${st.length ? '<h3>現在的狀態</h3>' + st.map(([k, v]) => row(k, v)).join('') : ''}
      <h3>被動與天賦</h3>${row('被動・' + H.passive.n, H.passive.d, H.color)}${row('天賦・' + H.talent.n + (u.lv < TALENT_LV ? `（Lv${TALENT_LV} 解鎖）` : ''), H.talent.d, u.lv < TALENT_LV ? '#888' : H.color)}
      <h3>招式</h3>${H.skills.map((sk, i) => row(`${sk.name}${i === 2 ? '★' : ''}${u.lv < SKILL_LV[i] ? `（Lv${SKILL_LV[i]} 解鎖）` : ''}`, `（${SHAPES[sk.shape]}${sk.melee ? '・近身' : ''}${sk.cd ? `・冷卻 ${sk.cd}` : ''}${u.cds[i] > 0 ? `・還要 ${u.cds[i]} 輪` : ''}）${sk.desc}`, u.lv < SKILL_LV[i] ? '#888' : '')).join('')}
      ${u.perks.length ? '<h3>強化</h3>' + u.perks.map((p) => row(p.n, p.d, H.color)).join('') : ''}
      ${gearOf(u).length ? '<h3>裝備</h3>' + gearOf(u).map((id) => row(GEAR[id].n, GEAR[id].d, GEAR[id].color)).join('') : ''}`;
  } else {
    const F = FOES[u.key], it = u.intent;
    const intent = u.frozen ? '凍住了，這一輪不會行動。' : u.confused ? '被亂點鴛鴦，下一次會打自己的同伴。' : u.stun ? `${u.stunTxt || '變成石像'}，這一輪不會行動。` : !it ? '還沒決定。' : it.seize ? `走去把${it.seize.name}的靈魂抓走封印。` : it.charge ? `蓄力，不攻擊。下一次打 ${Math.round(u.atk * 2.5)}（2.5 倍）。凍住、石像、睡著可以打斷。` : it.heal ? '不攻擊，幫其他敵人回復兩成生命。' : it.all ? `${it.label || (it.judge ? '審判' : '凝視')}全隊，每人 ${it.dmg} 傷害。` : `走到${it.target.name}面前打 ${it.dmg}${it.twice ? '，連砍兩下' : ''}${it.carry ? '，然後把他抓走' : ''}。`;
    html = `<h2 style="color:#ff8a8a">${u.name}</h2><p class="muted">${F.boss ? '魔王' : F.elite ? '精英敵人' : '敵人'}</p>
      <p>生命 ${u.hp}/${u.maxHp}・攻擊 ${u.atk}</p>${row('這一輪要做什麼', intent, '#ff8a8a')}
      ${st.length ? '<h3>現在的狀態</h3>' + st.map(([k, v]) => row(k, v)).join('') : '<p class="muted">沒有特殊狀態。</p>'}
      ${u.affix ? `<h3 style="color:${AFFIX[u.affix].c}">詞綴・${AFFIX[u.affix].n}</h3><p>${AFFIX[u.affix].d}</p>` : ''}
      ${guardOf(u) ? `<p style="color:#80c0ff">被${guardOf(u).name}護著：受到的傷害少四成。</p>` : ''}
      ${F.d ? '<h3>特性</h3><p>' + F.d + '</p>' : ''}`;
  }
  showBox(html + '<button class="btn primary wide info-ok">知道了</button>');
  $('.box .info-ok').onclick = hideBox;
}

// ───── 新手教學 ─────
// 第一次玩：先看四步說明；之後每遇到沒畫過的畫法，戰場上會自動示範一次（按「怎麼畫」可以再看）
const TUT_KEY = 'rebirth-redline-tut-v1';
const tut = (() => { try { return JSON.parse(localStorage.getItem(TUT_KEY)) || { intro: false, seen: [] }; } catch (e) { return { intro: false, seen: [] }; } })();
const saveTut = () => { try { localStorage.setItem(TUT_KEY, JSON.stringify(tut)); } catch (e) { /* 存不了就每次都教 */ } };
const TUT_STEPS = [
  ['輪到誰', '三位神魔輪流上場，每次只動一位。<b>腳下有金色光圈</b>的就是現在要出手的人，下方也會寫「輪到 誰」。'],
  ['選一招', '下方<b>四個按鈕</b>是他的四招，按鈕上寫著<b>畫法</b>（直線、衝刺、自由線、折線、畫圈、連點），選好後效果寫在按鈕下面。灰色寫「Lv 解鎖」的要升級才能用，<b>★</b>是大招。被動、天賦要按右邊的<b>「說明」</b>。'],
  ['照畫法畫', '在戰場上用手指畫。第一次遇到某種畫法，戰場上會有<b>白色虛線的示範</b>，跟著畫就好；忘了就按左下的<b>「怎麼畫」</b>再看一次。畫完會預覽每個敵人受到多少傷害。'],
  ['出招、看敵人', '滿意就按<b>出招</b>，不滿意按<b>重畫</b>。三位都出手後敵人才行動。被盯上的神魔旁邊有紅色驚嘆號，點一下敵人可以看他這一輪要打誰、打多少。<b>點一下角色或敵人</b>可以看詳細說明。'],
];
function tutIntro() {
  if (tut.intro || run.floor !== 1) return;
  const ok = $('.box .ok'); if (!ok) return;
  ok.onclick = () => tutStep(0);
}
function tutStep(i) {
  if (i >= TUT_STEPS.length) { tut.intro = true; saveTut(); hideBox(); autoDemo(); return; }
  const [t, d] = TUT_STEPS[i];
  showBox(`<div class="tut"><p class="step">新手教學 ${i + 1}/${TUT_STEPS.length}</p><h2>${t}</h2><p>${d}</p></div>
    <div class="box-foot"><div class="row2"><button class="btn wide tskip">跳過教學</button><button class="btn primary wide tnext">${i + 1 < TUT_STEPS.length ? '下一步' : '開始打'}</button></div></div>`);
  $('.box .tnext').onclick = () => tutStep(i + 1);
  $('.box .tskip').onclick = () => tutStep(TUT_STEPS.length);
}

// 示範：用真的站位算出一條示範線，白色虛線一路畫過去，手指圓點跟著走
let demo = null;
function demoFor(shape) {
  const h = center(hero()), max = inkMax();
  const en = foes.filter((e) => !e.dead).map(center).sort((a, b) => dist(a, h) - dist(b, h));
  if (!en.length) return null;
  const toward = (to, L) => { const d = dist(h, to) || 1; return { x: h.x + (to.x - h.x) / d * L, y: h.y + (to.y - h.y) / d * L }; };
  const near = en[0], far = dist(h, near);
  if (shape === 'line') return { pts: [h, toward(near, Math.min(max, far + 120))], note: '從自己身上往敵人的方向拉，放開就是一條直線。' };
  if (shape === 'dash') return { pts: [h, toward(near, Math.min(max, far))], note: far > max ? '從自己身上往敵人拉一下。<b>現在太遠了</b>，衝不到：先用別的招走近，或換別的招。' : '從自己身上往敵人拉一下，會<b>衝到第一個敵人面前</b>刺下去。' };
  if (shape === 'free') return { pts: densify([h, ...en.slice(0, 3)], 14), note: '手指不要放開，從自己身上一筆畫過想打的敵人。' };
  if (shape === 'zigzag') {
    const a = en[0], b = en[1] || { x: a.x - 90, y: a.y + 120 };
    return { pts: densify([h, a, b], 14), note: '一筆畫過去，<b>穿過敵人算一關</b>，在敵人身上<b>轉個彎</b>再多一關。' };
  }
  if (shape === 'circle') {
    const c = en[0], pts = [];
    for (let k = 0; k <= 36; k++) { const t = k / 36 * Math.PI * 2; pts.push({ x: c.x + Math.cos(t) * 80, y: c.y + Math.sin(t) * 70 }); }
    return { pts, note: '在敵人身邊畫一個圈，<b>頭尾要接起來</b>，圈裡的都會中。' };
  }
  if (shape === 'tap') return { pts: [h, ...en.slice(0, 3)], taps: en.slice(0, 3), note: '不用畫線，<b>依序點</b>想打的目標，紅線會在他們之間彈過去。' };
  return null;
}
function startDemo(shape) {
  const d = demoFor(shape); if (!d) return;
  demo = { ...d, shape, t0: performance.now() };
  tip(`<b>示範：${SHAPES[shape]}</b>　${d.note}`);
}
function autoDemo() {
  if (!heroes || busy || !tut.intro || $('.overlay').classList.contains('show')) return;
  const shape = skill().shape;
  if (tut.seen.includes(shape)) return;
  tut.seen.push(shape); saveTut();
  startDemo(shape);
}
function drawDemo(now) {
  if (!demo || busy) return;
  const DRAW = 1600, HOLD = 700, LOOPS = 3, t = now - demo.t0;
  if (t > (DRAW + HOLD) * LOOPS) { demo = null; return; }
  const k = Math.min(1, (t % (DRAW + HOLD)) / DRAW), pts = demo.pts;
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i], pts[i - 1]));
  const want = cum[cum.length - 1] * k;
  let tipP = pts[0];
  g.save();
  g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.globalAlpha = 0.85; g.setLineDash([12, 9]); g.lineCap = 'round'; g.lineJoin = 'round';
  if (demo.taps) {
    // 連點：依序在目標上閃一下
    const n = Math.min(demo.taps.length, Math.floor(k * demo.taps.length + 0.001) + (k >= 1 ? 0 : 1));
    g.beginPath(); pts.slice(0, n + 1).forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.stroke();
    demo.taps.slice(0, n).forEach((q, i) => { g.setLineDash([]); g.lineWidth = 3; g.beginPath(); g.arc(q.x, q.y, 24, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#fff'; g.font = 'bold 16px Huninn, sans-serif'; g.textAlign = 'center'; g.fillText(String(i + 1), q.x, q.y - 30); });
    tipP = demo.taps[Math.max(0, n - 1)];
  } else {
    g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      if (cum[i] <= want) { g.lineTo(pts[i].x, pts[i].y); tipP = pts[i]; continue; }
      const q = (want - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      tipP = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * q, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * q };
      g.lineTo(tipP.x, tipP.y); break;
    }
    g.stroke();
  }
  // 手指
  g.setLineDash([]); g.globalAlpha = 0.95; g.fillStyle = 'rgba(255,255,255,0.35)'; g.strokeStyle = '#fff'; g.lineWidth = 3;
  g.beginPath(); g.arc(tipP.x, tipP.y, 16, 0, Math.PI * 2); g.fill(); g.stroke();
  // 標題
  const label = '示範：' + SHAPES[demo.shape] + '（碰一下戰場就開始畫）';
  g.font = 'bold 18px Huninn, sans-serif'; g.textAlign = 'center';
  const w = g.measureText(label).width + 24;
  g.globalAlpha = 0.8; g.fillStyle = '#000'; g.fillRect(W / 2 - w / 2, FLOOR + 8, w, 30);
  g.globalAlpha = 1; g.fillStyle = '#ffe070'; g.fillText(label, W / 2, FLOOR + 30);
  g.restore();
}

// ───── 畫面 ─────
function fxPush(e) { effects.push({ t0: performance.now(), ...e }); }
// 技能打擊特效：assets/skills/<角色>.png，3 排（一招一排）× 5 格，每格 96，黑底用加亮疊上去
const SKILL_FX = {};
let casting = false; // 只有神魔出招這段時間的命中才播技能特效
function skillFx(u) {
  const h = hero();
  if (!casting || !h) return;
  const now = performance.now();
  if (u.fxAt && now - u.fxAt < 120) return; // 同一下連發只播一次
  u.fxAt = now;
  const st = fxStyle(h, skill());
  if (u.side === 'enemy') { skillHit(u, st, h); return; }
  // 補血、護盾打在自己人身上：圖小一點，碎片往上飄
  fxPush({ type: 'parts', parts: motifParts(st, u.x, u.y - 46, 10), dur: 800 });
  fxPush({ type: 'skill', img: st.img, row: st.row, x: u.x, y: u.y - 46, size: 160, dur: 560 });
}
// ───── 每招自己的特效 ─────
// 同一套白色十字星和方塊碎片每招都一樣，看起來就差不多。這裡讓每一招有自己的：
// 主題（冰、火、水、愛心、雷、音符、金幣、箭、碎石、魂、斬）決定碎片長怎樣、怎麼飛；
// 顏色從那一招的特效圖取，所以同一個角色的三招顏色也不同；越大的招圖越大、停越久。
const MOTIFS = [
  ['heart', /心|緣|紅線|鴛鴦|姻|赤繩/], ['ice', /冰|雪|霜|寒|凍/], ['water', /水|浪|潮|海|湯|泉|淹/],
  ['fire', /火|焰|燒|日|陽|炎|熔|鍛|聖詩/], ['bolt', /雷|電|閃|天空|神威|審判/], ['note', /歌|琴|音|聲|響|吟|低語|催眠|波/],
  ['coin', /金|錢|寶|財|元寶|福/], ['arrow', /箭|射|弓|連珠/], ['rock', /石|岩|山|崩|棒|錘|砸|震|鐵|盾|掃|筋斗|天宮/],
  ['soul', /魂|冥|鬼|咒|影|死|恐|血|凝視|瞳|眼|勾|籠罩|牆|定身|囚|七日|門/], ['slash', /斬|刀|劍|刺|突|爪|剪|裂|撕|擊|襲|咬|噬|口罩|手/],
];
const FX_STYLE = new Map();
function fxImg(id) {
  return SKILL_FX[id] || (SKILL_FX[id] = Object.assign(new Image(), { src: (window.EMBED && EMBED[`assets/skills/${id}.png`]) || `assets/skills/${id}.png` }));
}
function fxStyle(h, sk) {
  const idx = h.skills.indexOf(sk), row = sk.fx ?? Math.max(0, idx), key = h.id + '|' + sk.name;
  let st = FX_STYLE.get(key);
  if (!st) {
    const m = MOTIFS.find(([, re]) => re.test(sk.name)) || MOTIFS.find(([, re]) => re.test(sk.desc || '')) || [sk.melee ? 'slash' : 'spark'];
    st = { motif: m[0], row, tier: idx === 2 ? 2 : idx >= 1 ? 1 : 0, img: fxImg(h.id), pal: [h.color, '#fff', h.color], melee: !!sk.melee };
    FX_STYLE.set(key, st);
  }
  if (!st.sampled && st.img.complete && st.img.naturalWidth) { st.pal = samplePal(st.img, st.row, h.color); st.sampled = true; st.img = feather(st.img); }
  return st;
}
// 取那一招特效圖最亮那幾格的顏色：主色、亮色、暗色
function samplePal(img, row, fall) {
  try {
    const c = document.createElement('canvas'); c.width = 96 * 3; c.height = 96; const x = c.getContext('2d');
    x.drawImage(img, 96, row * 96, 288, 96, 0, 0, 288, 96);
    const d = x.getImageData(0, 0, 288, 96).data, bins = new Map();
    for (let i = 0; i < d.length; i += 16) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      if (mx < 90 || mx - mn < 50) continue; // 黑底和灰白不算
      const k = (r >> 5) + ',' + (gg >> 5) + ',' + (b >> 5), o = bins.get(k) || { n: 0, r: 0, g: 0, b: 0 };
      o.n++; o.r += r; o.g += gg; o.b += b; bins.set(k, o);
    }
    const top = [...bins.values()].sort((a, b) => b.n - a.n);
    if (!top.length) return [fall, '#fff', fall];
    const hex = (o, f = 1) => '#' + [o.r, o.g, o.b].map((v) => Math.max(0, Math.min(255, Math.round(v / o.n * f))).toString(16).padStart(2, '0')).join('');
    const main = top[0], alt = top.find((o) => Math.abs(o.r / o.n - main.r / main.n) + Math.abs(o.g / o.n - main.g / main.n) + Math.abs(o.b / o.n - main.b / main.n) > 120) || main;
    return [hex(main), hex({ n: 1, r: 255 - (255 - main.r / main.n) * 0.35, g: 255 - (255 - main.g / main.n) * 0.35, b: 255 - (255 - main.b / main.n) * 0.35 }), hex(alt)];
  } catch (e) { return [fall, '#fff', fall]; }
}
// 有些圖（媽祖的浪）畫滿整格，放大後會看到方形邊：每格四周淡掉
const FEATHER = new Map();
function feather(img) {
  if (FEATHER.has(img)) return FEATHER.get(img);
  let out = img;
  try {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d');
    x.drawImage(img, 0, 0); x.globalCompositeOperation = 'destination-in';
    for (let cy = 0; cy < c.height; cy += 96) for (let cx = 0; cx < c.width; cx += 96) {
      const gr = x.createRadialGradient(cx + 48, cy + 48, 40, cx + 48, cy + 48, 68); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = gr; x.fillRect(cx, cy, 96, 96);
    }
    out = c;
  } catch (e) { /* 不行就用原圖 */ }
  FEATHER.set(img, out); return out;
}
const fxReady = (im) => im && (im.naturalWidth || (im.tagName === 'CANVAS' && im.width));
const rr = (a, b) => a + Math.random() * (b - a);
// 一次噴出一把碎片：形狀、速度、重力照主題
function motifParts(st, x, y, n, dir = 0) {
  const P = [], [c0, c1, c2] = st.pal, M = st.motif, pick = () => [c0, c1, c2][Math.floor(Math.random() * 3)];
  for (let i = 0; i < n; i++) {
    const a = rr(0, Math.PI * 2), s = rr(0.5, 1);
    const p = { x: x + rr(-8, 8), y: y + rr(-8, 8), vx: Math.cos(a) * s * 260, vy: Math.sin(a) * s * 260, g: 0, size: rr(5, 10), color: pick(), shape: 'sq', spin: rr(-8, 8), life: rr(0.6, 1) };
    if (M === 'ice') { p.shape = 'shard'; p.vx *= 1.5; p.vy *= 1.5; p.g = 300; p.size = rr(8, 16); p.color = Math.random() < 0.4 ? '#fff' : pick(); }
    if (M === 'fire') { p.shape = Math.random() < 0.25 ? 'smoke' : 'ember'; p.vx *= 0.5; p.vy = rr(-260, -80); p.g = -120; p.size = rr(6, 12); if (p.shape === 'smoke') { p.color = '#3a2a2a'; p.size = rr(14, 22); } }
    if (M === 'water') { p.shape = 'drop'; p.vx *= 0.7; p.vy = rr(-420, -160); p.g = 1100; p.size = rr(5, 9); }
    if (M === 'heart') { p.shape = 'heart'; p.vx *= 0.45; p.vy = rr(-170, -60); p.g = -20; p.size = rr(9, 15); }
    if (M === 'bolt') { p.shape = 'spark'; p.vx *= 1.8; p.vy *= 1.8; p.size = rr(3, 6); p.color = Math.random() < 0.5 ? '#fff' : pick(); }
    if (M === 'note') { p.shape = Math.random() < 0.5 ? 'note' : 'note2'; p.vx *= 0.55; p.vy = rr(-180, -60); p.g = -10; p.size = rr(12, 18); p.spin = 0; }
    if (M === 'coin') { p.shape = 'coin'; p.vx *= 0.8; p.vy = rr(-480, -220); p.g = 1200; p.size = rr(7, 10); p.color = Math.random() < 0.6 ? '#ffd040' : '#fff4a0'; }
    if (M === 'arrow') { const b = dir + rr(-0.5, 0.5), v = rr(220, 420); p.shape = 'streak'; p.vx = Math.cos(b) * v; p.vy = Math.sin(b) * v; p.size = rr(14, 26); }
    if (M === 'rock') { p.shape = 'rock'; p.vx *= 1.1; p.vy = rr(-460, -120); p.g = 1300; p.size = rr(6, 13); p.color = Math.random() < 0.5 ? '#9a8a78' : pick(); }
    if (M === 'soul') { p.shape = Math.random() < 0.6 ? 'wisp' : 'smoke'; p.vx *= 0.35; p.vy = rr(-150, -40); p.g = -40; p.size = rr(10, 20); if (p.shape === 'smoke') p.color = '#24102e'; }
    if (M === 'slash') { p.shape = 'spark'; const b = dir + rr(-1, 1); p.vx = Math.cos(b) * rr(200, 480); p.vy = Math.sin(b) * rr(200, 480); p.size = rr(3, 5); p.g = 500; }
    if (M === 'spark') { p.g = 400; }
    P.push(p);
  }
  return P;
}
// 命中那一下：主題碎片＋主題的大形狀（斬痕、落雷、地裂、水花、冰晶…）＋特效圖
function skillHit(u, st, from) {
  const x = u.x, y = u.y - 46, T = st.tier, dir = Math.atan2(y - from.y + 46, x - from.x);
  const n = [14, 20, 30][T];
  fxPush({ type: 'parts', parts: motifParts(st, x, y, n, dir), dur: 900 + T * 150 });
  const M = st.motif, [c0, c1] = st.pal;
  if (M === 'slash' || (st.melee && M !== 'rock')) for (let i = 0; i <= T; i++) fxPush({ type: 'slash', x, y, a: (from.x > x ? Math.PI : 0) + rr(-0.9, 0.9) + i * 1.1, r: 70 + T * 22, color: c0, hi: c1, dur: 260, t0: performance.now() + i * 70 });
  if (M === 'bolt') fxPush({ type: 'zap', x, y, color: c0, hi: c1, seed: Math.random() * 99, w: 6 + T * 3, dur: 320 });
  if (M === 'rock' || (st.melee && M === 'rock')) { fxPush({ type: 'ground', x, y: u.y, color: c0, r: 60 + T * 30, dur: 520, crack: true, seed: Math.random() * 9 }); shake(6 + T * 3, 220); }
  if (M === 'water') fxPush({ type: 'ground', x, y: u.y, color: c0, r: 70 + T * 26, dur: 600 });
  if (M === 'ice') fxPush({ type: 'crystal', x, y, color: c1, r: 40 + T * 16, dur: 520, seed: Math.random() * 6 });
  if (M === 'note') for (let i = 0; i < 2 + T; i++) fxPush({ type: 'ring', x, y, color: i % 2 ? c1 : c0, dur: 600, t0: performance.now() + i * 110 });
  if (M === 'soul') fxPush({ type: 'implode', x, y, color: c0, r: 80 + T * 20, dur: 420 });
  if (M === 'fire') fxPush({ type: 'pillar', x, y: u.y, color: c0, hi: c1, h: 110 + T * 50, dur: 480 });
  if (M === 'heart') fxPush({ type: 'bigHeart', x, y, color: c0, dur: 500 });
  if (M === 'arrow') for (let i = 0; i < 2 + T; i++) fxPush({ type: 'streakIn', x, y, a: dir + rr(-0.25, 0.25), color: c1, dur: 180, t0: performance.now() + i * 50 });
  const S = [176, 214, 280][T];
  fxPush({ type: 'skill', img: st.img, row: st.row, x, y, size: S, dur: [560, 640, 780][T], flip: from.x > x });
  if (T === 2) fxPush({ type: 'tint', color: c0, a: 0.18, dur: 260 });
}
// 遠程招出手前：該招顏色的碎片往神魔手上聚過來
function gatherFx(h, st) {
  const P = [], [c0, c1, c2] = st.pal, x = h.x, y = h.y - 46;
  for (let i = 0; i < 16 + st.tier * 8; i++) { const a = rr(0, Math.PI * 2), d = rr(70, 130); P.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, tx: x, ty: y, color: [c0, c1, c2][i % 3], size: rr(4, 8) }); }
  fxPush({ type: 'gather', parts: P, shape: st.motif, dur: 450 });
}
// 大招：畫面暗下來，一道該招顏色的光帶掃過去，寫上招名
function ultBand(h, sk, st) {
  fxPush({ type: 'band', color: st.pal[0], hi: st.pal[1], text: sk.name, y: h.y - 170, dur: 900 });
}
function drawMotifShape(shape, x, y, s, color, k, spin) {
  g.fillStyle = color;
  switch (shape) {
    case 'shard': g.save(); g.translate(x, y); g.rotate(spin * k); g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.35, 0); g.lineTo(0, s); g.lineTo(-s * 0.35, 0); g.closePath(); g.fill(); g.restore(); break;
    case 'ember': g.fillRect(x - s / 2, y - s / 2, s, s); g.fillStyle = '#fff6c0'; g.fillRect(x - s / 5, y - s / 5, s / 2.5, s / 2.5); break;
    case 'smoke': g.globalAlpha *= 0.55; g.beginPath(); g.arc(x, y, s * (0.6 + k), 0, Math.PI * 2); g.fill(); break;
    case 'drop': g.beginPath(); g.arc(x, y, s * 0.6, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.fillRect(x - s * 0.3, y - s * 0.4, s * 0.3, s * 0.3); break;
    case 'heart': g.beginPath(); g.moveTo(x, y + s * 0.5); g.bezierCurveTo(x - s * 1.1, y - s * 0.2, x - s * 0.5, y - s * 1.1, x, y - s * 0.45); g.bezierCurveTo(x + s * 0.5, y - s * 1.1, x + s * 1.1, y - s * 0.2, x, y + s * 0.5); g.fill(); break;
    case 'spark': g.fillRect(x - s / 2, y - s * 1.5, s, s * 3); g.fillRect(x - s * 1.5, y - s / 2, s * 3, s); break;
    case 'note': case 'note2': g.font = `bold ${Math.round(s * 1.6)}px Huninn, sans-serif`; g.textAlign = 'center'; g.fillText(shape === 'note' ? '♪' : '♫', x, y); break;
    case 'coin': { const w = Math.abs(Math.cos(k * 14 + spin)) * s + 1.5; g.beginPath(); g.ellipse(x, y, w, s, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#a06a00'; g.fillRect(x - w * 0.25, y - s * 0.3, w * 0.5, s * 0.6); break; }
    case 'rock': g.save(); g.translate(x, y); g.rotate(spin * k); g.fillRect(-s / 2, -s / 2, s, s * 0.8); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-s / 2, s * 0.1, s, s * 0.2); g.restore(); break;
    case 'wisp': g.globalAlpha *= 0.8; g.beginPath(); g.ellipse(x, y, s * 0.45, s * 0.9, Math.sin(k * 8 + spin) * 0.4, 0, Math.PI * 2); g.fill(); g.fillStyle = '#000'; g.fillRect(x - s * 0.25, y - s * 0.3, 3, 3); g.fillRect(x + s * 0.1, y - s * 0.3, 3, 3); break;
    default: g.fillRect(x - s / 2, y - s / 2, s, s);
  }
}
function drawSkillFx(e, k, now) {
  if (e.type === 'parts') {
    const t = k * e.dur / 1000;
    for (const p of e.parts) {
      const lk = k / p.life; if (lk >= 1) continue;
      const x = p.x + p.vx * t, y = p.y + p.vy * t + 0.5 * p.g * t * t;
      g.globalAlpha = 1 - lk * lk;
      if (p.shape === 'streak') { const L = Math.hypot(p.vx, p.vy) || 1; g.strokeStyle = p.color; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x - p.vx / L * p.size, y - p.vy / L * p.size); g.stroke(); }
      else drawMotifShape(p.shape, x, y, p.size * (p.shape === 'smoke' ? 1 : 1 - lk * 0.4), p.color, lk, p.spin);
    }
    g.globalAlpha = 1;
  }
  if (e.type === 'slash') {
    // 一道新月形的斬痕，先畫出來再變細消失
    const grow = Math.min(1, k * 3), fade = 1 - Math.max(0, (k - 0.3) / 0.7);
    g.save(); g.translate(e.x, e.y); g.rotate(e.a); g.globalAlpha = fade; g.shadowColor = e.color; g.shadowBlur = 16;
    const a0 = -1.2, a1 = a0 + 2.4 * grow, R = e.r, w = 16 * fade + 2;
    g.fillStyle = e.color; g.beginPath(); g.arc(0, 0, R, a0, a1); g.arc(-w, 0, R - 2, a1, a0, true); g.closePath(); g.fill();
    g.fillStyle = e.hi; g.beginPath(); g.arc(0, 0, R - 2, a0 + 0.15, a1 - 0.05); g.arc(-w * 0.45, 0, R - 4, a1 - 0.05, a0 + 0.15, true); g.closePath(); g.fill();
    g.restore();
  }
  if (e.type === 'zap') {
    // 從天上劈下來的閃電
    g.save(); g.globalAlpha = k < 0.5 ? 1 : 1 - (k - 0.5) * 2; g.lineJoin = 'miter'; g.shadowColor = e.color; g.shadowBlur = 20;
    let s = e.seed; const pts = [{ x: e.x + Math.sin(s) * 40, y: VIEW_Y }];
    for (let y = VIEW_Y + 40; y < e.y; y += 38) { s += 1.7; pts.push({ x: e.x + Math.sin(s * 3.1) * 28 * (1 - (y - VIEW_Y) / (e.y - VIEW_Y + 1)), y }); }
    pts.push({ x: e.x, y: e.y });
    for (const [c, w] of [[e.color, e.w * 2], [e.hi, e.w]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke(); }
    g.restore();
  }
  if (e.type === 'ground') {
    // 地上：壓扁的衝擊圈（水花／震波），重的再加裂縫
    g.save(); g.globalAlpha = 1 - k; g.strokeStyle = e.color; g.lineWidth = 6 * (1 - k) + 2;
    g.beginPath(); g.ellipse(e.x, e.y, e.r * (0.3 + k), e.r * 0.3 * (0.3 + k), 0, 0, Math.PI * 2); g.stroke();
    if (e.crack) { g.strokeStyle = '#1a1010'; g.lineWidth = 4; for (let i = 0; i < 6; i++) { const a = e.seed + i * 1.05; let px = e.x, py = e.y; g.beginPath(); g.moveTo(px, py); for (let j = 1; j <= 3; j++) { px = e.x + Math.cos(a + Math.sin(j * 3 + i) * 0.3) * e.r * 0.33 * j * Math.min(1, k * 4); py = e.y + Math.sin(a) * e.r * 0.1 * j * Math.min(1, k * 4); g.lineTo(px, py); } g.stroke(); } }
    g.restore();
  }
  if (e.type === 'crystal') {
    // 冰晶：六根冰刺一下子長出來
    g.save(); g.globalAlpha = 1 - k * k; g.fillStyle = e.color; g.translate(e.x, e.y); g.rotate(e.seed);
    const L = e.r * Math.min(1, k * 5);
    for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, -L); g.lineTo(5, -L * 0.3); g.lineTo(0, 0); g.lineTo(-5, -L * 0.3); g.closePath(); g.fill(); }
    g.restore();
  }
  if (e.type === 'implode') { g.globalAlpha = 1 - k; g.strokeStyle = e.color; g.lineWidth = 8 * k + 2; g.beginPath(); g.arc(e.x, e.y, e.r * (1 - k) + 8, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#100018'; g.globalAlpha = 0.5 * (1 - k); g.beginPath(); g.arc(e.x, e.y, 26 * (1 - k) + 6, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
  if (e.type === 'pillar') {
    // 火柱：從腳下竄上去
    const up = Math.min(1, k * 4), w = 36 * (1 - k * 0.6);
    g.save(); g.globalAlpha = 1 - k; g.globalCompositeOperation = 'lighter';
    g.fillStyle = e.color; g.fillRect(e.x - w / 2, e.y - e.h * up, w, e.h * up);
    g.fillStyle = e.hi; g.fillRect(e.x - w / 5, e.y - e.h * up * 0.9, w / 2.5, e.h * up * 0.9); g.restore();
  }
  if (e.type === 'bigHeart') { const s = 14 + k * 46; g.save(); g.globalAlpha = 1 - k; g.lineWidth = 5; g.strokeStyle = e.color; g.beginPath(); g.moveTo(e.x, e.y + s * 0.5); g.bezierCurveTo(e.x - s * 1.1, e.y - s * 0.2, e.x - s * 0.5, e.y - s * 1.1, e.x, e.y - s * 0.45); g.bezierCurveTo(e.x + s * 0.5, e.y - s * 1.1, e.x + s * 1.1, e.y - s * 0.2, e.x, e.y + s * 0.5); g.stroke(); g.restore(); }
  if (e.type === 'streakIn') { const d = 160 * (1 - k); g.globalAlpha = 1 - k; g.strokeStyle = e.color; g.lineWidth = 4; g.beginPath(); g.moveTo(e.x - Math.cos(e.a) * (d + 70), e.y - Math.sin(e.a) * (d + 70)); g.lineTo(e.x - Math.cos(e.a) * d, e.y - Math.sin(e.a) * d); g.stroke(); g.globalAlpha = 1; }
  if (e.type === 'tint') { g.globalAlpha = e.a * (1 - k); g.fillStyle = e.color; g.fillRect(-20, VIEW_Y - 20, W + 40, H + 40); g.globalAlpha = 1; }
  if (e.type === 'gather') {
    const q = 1 - (1 - k) ** 2;
    for (const p of e.parts) { g.globalAlpha = 0.4 + 0.6 * k; drawMotifShape(e.shape === 'note' ? 'note' : e.shape === 'heart' ? 'heart' : 'sq', p.x + (p.tx - p.x) * q, p.y + (p.ty - p.y) * q, p.size * (e.shape === 'note' || e.shape === 'heart' ? 1.6 : 1), p.color, k, 0); }
    g.globalAlpha = 1;
  }
  if (e.type === 'band') {
    // 大招：暗場＋光帶＋招名
    const inK = Math.min(1, k * 5), outK = k > 0.75 ? (k - 0.75) / 0.25 : 0;
    g.save(); g.globalAlpha = 0.45 * inK * (1 - outK); g.fillStyle = '#000'; g.fillRect(-20, VIEW_Y - 20, W + 40, H + 40);
    const y = Math.max(VIEW_Y + 60, Math.min(VIEW_Y + H - 160, e.y)), bh = 64 * inK * (1 - outK);
    g.globalAlpha = 0.9 * (1 - outK); const sx = -W + W * 2 * Math.min(1, k * 2.2);
    const gr = g.createLinearGradient(sx - W, 0, sx + W * 0.3, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.7, e.color); gr.addColorStop(1, e.hi);
    g.fillStyle = gr; g.fillRect(-20, y - bh / 2, W + 40, bh);
    g.fillStyle = e.hi; g.fillRect(-20, y - bh / 2 - 3, W + 40, 3); g.fillRect(-20, y + bh / 2, W + 40, 3);
    g.globalAlpha = 1 - outK; g.font = '900 40px Huninn, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const tx = W / 2 + (1 - inK) * 120; g.lineWidth = 8; g.strokeStyle = '#000'; g.strokeText(e.text, tx, y); g.fillStyle = '#fff'; g.fillText(e.text, tx, y); g.textBaseline = 'alphabetic';
    g.restore();
  }
}
function float(u, text, color, size = 22) { fxPush({ type: 'text', x: u.x, y: u.y - 112, text, color, size, dur: 1000 }); }

// 戰場背景：先在 1/4 大小的小畫布上一格一格點出像素，再放大貼上（每換一種場景算一次）。
// 塔分四段，每段一種場景：1～3 層地牢、4～6 層檔案室、7～9 層紅線神殿、第 10 層塔頂。
// 小畫布比戰場高：上面多畫 BG_UP 那一截牆，戰場上方的空位拿來接著畫，牆看起來就是一整面
const PX = 4, BG_UP = 480, bgCv = document.createElement('canvas');
let bgReady = false, bgTheme = '', bgBoss = false;
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const THEMES = {
  jail: { name: '地牢', top: '#0d0b14' },
  office: { name: '檔案室', top: '#101416' },
  shrine: { name: '紅線神殿', top: '#140a0e' },
  roof: { name: '塔頂', top: '#070a1c' },
};
function themeOf(floor) { const f = ((floor - 1) % 10) + 1; return f <= 3 ? 'jail' : f <= 6 ? 'office' : f <= 9 ? 'shrine' : 'roof'; }
function setTheme(t, boss) { if (t !== bgTheme || !!boss !== bgBoss) { bgTheme = t; bgBoss = !!boss; bgReady = false; } }
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// 地板共用：透視的磚，越前面越大；col(fu, fv, r, row, c, x, y) 回傳 [顏色, 亮度]
function paintFloor(put, w, h, fy, tileW, rows, col) {
  for (let y = Math.ceil(fy); y < h; y++) for (let x = 0; x < w; x++) {
    const z = (y - fy) / (h - fy), sc = 0.45 + 0.75 * z, u = (x - w / 2) / sc;
    const rowF = Math.sqrt(z) * rows, row = Math.floor(rowF), off = (row % 2) * tileW / 2;
    const c0 = Math.floor((u + off) / tileW), fu = (((u + off) % tileW) + tileW) % tileW, fv = rowF - row;
    let [cc, k] = col(fu, fv, hash(c0, row), row, c0, x, y, sc, z);
    const cx = (x - w / 2) / (w / 2), cy = (y - (fy + 40)) / (h - fy);
    k *= 1.15 - 0.45 * Math.min(1, cx * cx * 0.8 + cy * cy * 0.9);
    if (y - fy < 6) k *= 0.62 + (y - fy) * 0.06;
    put(x, y, cc, k);
  }
}

const WALL = {
  // 地牢：石磚牆、鐵窗、牆上的鐵鍊和火把，越高越暗，最上面是拱頂
  jail(put, w, fy) {
    const brick = hex('#2b2540'), brickHi = hex('#3a3354'), mortar = hex('#17131f'), win = hex('#0b0914'), bar = hex('#565070'), barHi = hex('#8a84a6'), sill = hex('#423a5c'), stain = hex('#1f2a2a'), iron = hex('#5a5670'), ironHi = hex('#9a96b4');
    const wins = [18, 56, 94, 132];
    for (let y = 0; y < fy; y++) for (let x = 0; x < w; x++) {
      const u = fy - y;
      const row = Math.floor(y / 4), bx = x + (row % 2) * 4, edge = y % 4 === 3 || bx % 9 === 0;
      let col = edge ? mortar : (y % 4 === 0 ? brickHi : brick), k = 0.85 + hash(Math.floor(bx / 9), row) * 0.3;
      // 牆上往下流的水痕
      if (hash(x, 7) < 0.07 && hash(x, Math.floor(y / 30)) < 0.6 && !edge) col = stain;
      for (const wx of wins) {
        const dx = x - wx;
        if (Math.abs(dx) <= 7 && u >= 5 && u <= 15) {
          if (u <= 6) { col = u > 5.5 ? barHi : sill; k = 1; }
          else if (Math.abs(dx) === 7) { col = mortar; k = 1; }
          else if (dx % 3 === 0) { col = (dx + 7) % 6 === 1 ? barHi : bar; k = 1; }
          else { col = [win[0] + 6, win[1] + 14, win[2] + 30]; k = 1 + 2.2 * Math.max(0, 1 - Math.abs(dx) / 7) * ((15 - u) / 10); }
        }
        // 高處的大拱窗，透月光
        const ax = x - wx, ay = u - 70;
        if (Math.abs(ax) <= 9 && ay >= 0 && ay <= 34 - Math.max(0, (ax * ax) / 9 - 0)) {
          const inside = Math.abs(ax) <= 7 && ay >= 2 && ay <= 31 - (ax * ax) / 9;
          if (!inside) { col = sill; k = 0.9; }
          else if (ax % 4 === 0 || (ay | 0) % 8 === 0) { col = bar; k = 0.9; }
          else { col = [30, 40, 78]; k = 0.8 + ay / 50; }
        }
      }
      // 牆上掛的鐵鍊（兩條，從高處垂下）
      for (const cx of [37, 113]) {
        if (Math.abs(x - cx) <= 1 && u > 22 && u < 60) { const lk = Math.floor(u / 3) % 2; col = lk ? ironHi : iron; k = Math.abs(x - cx) === 1 && lk ? 0.6 : 1; }
        if (Math.abs(x - cx) <= 2 && u >= 20 && u <= 22) { col = iron; k = 1; }
      }
      if (u <= 2) { col = u > 1.5 ? brickHi : sill; k = 1; }
      // 越高越暗；最上面一段是拱頂的肋條
      const dark = Math.max(0.28, 1 - Math.max(0, u - 16) / 170);
      if (u > 130) { const arch = Math.abs(((x + 19) % 38) - 19); if (u - 130 > arch * 1.4 && u - 130 < arch * 1.4 + 3) { col = brickHi; k = 1.1; } }
      put(x, y, col, Math.min(k, 3) * dark);
    }
  },
  // 檔案室：踢腳板、一整排鐵櫃、公告欄上的工單、窗外有東西在看
  office(put, w, fy) {
    const paint = hex('#3a4642'), paintD = hex('#2c3633'), base = hex('#1c2220'), cab = hex('#59646a'), cabHi = hex('#7c888e'), cabLo = hex('#3a4248'), handle = hex('#c8d0d4'), label = hex('#d8d0b0');
    const board = hex('#5a3e28'), boardIn = hex('#7a5a3a'), paper = hex('#e8e4d4'), paperR = hex('#e06060'), glass = hex('#0a1020'), frame = hex('#2a3236'), tube = hex('#e8fff4'), ceil = hex('#4a5450'), ceilL = hex('#353e3b');
    for (let y = 0; y < fy; y++) for (let x = 0; x < w; x++) {
      const u = fy - y;
      let col = (Math.floor(x / 2) + Math.floor(y / 2)) % 7 === 0 ? paintD : paint, k = 0.9 + hash(x >> 3, y >> 3) * 0.12;
      // 鐵櫃：一格 12 寬，四層抽屜
      if (u > 2 && u <= 36) {
        const cx = x % 13, gap = cx === 12, dr = Math.floor((u - 2) / 8.5), dv = (u - 2) % 8.5;
        if (hash(Math.floor(x / 13), 3) < 0.14 && u > 18) { /* 這一格比較矮 */ }
        else if (gap) { col = cabLo; k = 0.6; }
        else {
          col = dv < 1 ? cabLo : dv > 7.5 ? cabHi : cab; k = 0.85 + hash(Math.floor(x / 13), dr) * 0.2;
          if (dv > 3 && dv < 4.5 && cx >= 4 && cx <= 7) { col = handle; k = 1; }
          if (dv > 5 && dv < 6.6 && cx >= 3 && cx <= 8) { col = hash(Math.floor(x / 13), dr + 9) < 0.2 ? paperR : label; k = 0.8; }
          if (cx === 0) { col = cabHi; k = 0.9; }
        }
        if (u > 35) { col = cabHi; k = 1; }
      }
      // 公告欄：釘滿工單
      for (const bx of [10, 84]) {
        const dx = x - bx, dy = u - 48;
        if (dx >= 0 && dx < 38 && dy >= 0 && dy < 26) {
          col = dx < 2 || dx > 35 || dy < 2 || dy > 23 ? board : boardIn; k = 1;
          const px0 = Math.floor((dx - 3) / 8), py0 = Math.floor((dy - 3) / 10), r = hash(px0 + bx, py0);
          const ix = (dx - 3) % 8, iy = (dy - 3) % 10;
          if (dx > 3 && dx < 35 && dy > 3 && dy < 23 && r > 0.25 && ix < 6 && iy < 8) { col = r > 0.85 ? paperR : paper; k = 0.85 + (iy === 2 || iy === 4 ? -0.3 : 0); if (iy === 0 && ix === 2) { col = paperR; k = 1; } }
        }
      }
      // 窗：外面是夜裡的城市，還有一對紅眼睛貼著玻璃
      { const dx = x - 56, dy = u - 44;
        if (dx >= 0 && dx < 22 && dy >= 0 && dy < 34) {
          if (dx < 2 || dx > 19 || dy < 2 || dy > 31 || dx === 10 || dx === 11 || dy === 16) { col = frame; k = 1; }
          else {
            col = glass; k = 1 + dy / 40;
            const bh = 6 + Math.floor(hash(dx >> 2, 1) * 10);
            if (dy < bh) { col = [18, 22, 34]; if (hash(dx, dy) < 0.2) { col = [220, 210, 140]; k = 0.8; } }
            if (dy > 20 && dy < 23 && (dx === 6 || dx === 9) ) { col = [255, 60, 60]; k = 1.2; }
          }
        } }
      // 掛鐘
      { const dx = x - 112, dy = u - 70, r2 = dx * dx + dy * dy;
        if (r2 <= 36) { col = r2 > 25 ? frame : paper; k = 1; if ((dx === 0 && dy >= 0 && dy <= 4) || (dy === 0 && dx >= 0 && dx <= 3)) { col = base; } } }
      // 天花板：日光燈管、天花板格子
      if (u > 104) { col = (x % 25 === 0 || (u | 0) % 14 === 0) ? ceilL : ceil; k = 0.75 - Math.min(0.4, (u - 104) / 180); }
      if (u > 99 && u < 103 && (x % 50) > 8 && (x % 50) < 40) { col = tube; k = 1; }
      if (u > 96 && u <= 99 && (x % 50) > 8 && (x % 50) < 40) { col = [160, 200, 180]; k = 0.6; }
      if (u <= 2) { col = base; k = 1; }
      const dark = Math.max(0.35, 1 - Math.max(0, u - 30) / 200);
      put(x, y, col, k * dark);
    }
  },
  // 紅線神殿：朱紅柱子、木格窗、牆上拉滿紅線和符紙，石燈籠
  shrine(put, w, fy) {
    const wood = hex('#2a1a1a'), woodHi = hex('#3c2622'), lattice = hex('#4a2a26'), paperW = hex('#d8c8a0'), pillar = hex('#a8282c'), pillarHi = hex('#d84a3c'), pillarLo = hex('#6a1418'), gold = hex('#e0b850'), thread = hex('#ff3a4a'), stone = hex('#5a5258'), stoneHi = hex('#7a7278'), charm = hex('#f0d870');
    const pillars = [4, 41, 78, 115, 146];
    for (let y = 0; y < fy; y++) for (let x = 0; x < w; x++) {
      const u = fy - y;
      let col = wood, k = 0.85 + hash(x, y >> 2) * 0.15;
      if (x % 6 === 0) col = woodHi;
      // 木格窗（糊紙，後面透光）
      const lx = (x + 12) % 37, ly = u - 22;
      if (lx > 9 && lx < 30 && ly > 0 && ly < 40) {
        col = (lx % 5 === 0 || (ly | 0) % 6 === 0) ? lattice : paperW; k = col === paperW ? 0.45 + 0.25 * Math.sin((ly / 40) * Math.PI) : 1;
      }
      // 柱子
      for (const px0 of pillars) {
        const d = x - px0;
        if (Math.abs(d) <= 3) { col = d === -3 ? pillarHi : d === 3 ? pillarLo : pillar; k = 1 - Math.abs(d) * 0.05; if ((u | 0) % 40 === 12 || (u | 0) % 40 === 13) { col = gold; k = 1; } }
      }
      // 橫樑
      if (u > 66 && u < 72) { col = u > 70 ? pillarHi : pillar; k = 1; }
      if (u >= 72 && u < 74) { col = gold; k = 0.8; }
      // 紅線：在柱子之間垂成弧，掛著符紙
      for (let i = 0; i < pillars.length - 1; i++) {
        const a = pillars[i], b = pillars[i + 1];
        if (x > a + 3 && x < b - 3) {
          const t = (x - a) / (b - a);
          for (const [h0, sag] of [[60, 10], [36, 7], [90, 12]]) {
            const yy = h0 - sag * Math.sin(t * Math.PI);
            if (Math.abs(u - yy) < 0.8) { col = thread; k = 1.1; }
            // 符紙
            if ((Math.abs(t - 0.33) < 0.05 || Math.abs(t - 0.7) < 0.05) && u < yy && u > yy - 7) { col = charm; k = 0.9; if ((u | 0) % 3 === 0) { col = thread; } }
          }
        }
      }
      // 地上的石燈籠
      for (const sx of [22, 96]) {
        const d = Math.abs(x - sx);
        if ((u < 4 && d <= 5) || (u >= 4 && u < 9 && d <= 2) || (u >= 9 && u < 14 && d <= 4) || (u >= 14 && u < 16 && d <= 5) || (u >= 16 && u < 18 && d <= 2)) { col = u >= 9 && u < 14 && d <= 2 ? [255, 160, 60] : (d === 0 ? stoneHi : stone); k = u >= 9 && u < 14 && d <= 2 ? 1.2 : 0.9; }
      }
      if (u <= 3) { col = u > 2.5 ? stoneHi : stone; k = 0.8; }
      if (u > 120) { col = (x % 9 === 0) ? woodHi : pillarLo; k = 0.5 - Math.min(0.25, (u - 120) / 200); }
      const dark = Math.max(0.32, 1 - Math.max(0, u - 20) / 180);
      put(x, y, col, k * dark);
    }
  },
  // 塔頂：沒有牆，只有夜空、大月亮、雲、遠方的城市，所有紅線往上收進一個點
  roof(put, w, fy, boss) {
    const parapet = hex('#3a3650'), parapetHi = hex('#5a5674'), cityA = hex('#0c0c1c'), lamp = hex('#e8d890'), thread = hex('#ff3a4a'), moon = hex('#f4ecd0'), moonD = hex('#c8bea0');
    const top = boss ? hex('#1a0612') : hex('#060a1e'), mid = boss ? hex('#4a1020') : hex('#1c1a48'), low = boss ? hex('#7a2030') : hex('#4a2a5a');
    const apex = [w / 2, fy - 200];
    for (let y = 0; y < fy; y++) for (let x = 0; x < w; x++) {
      const u = fy - y, t = Math.min(1, u / 150);
      let col = t < 0.3 ? mix(low, mid, t / 0.3) : mix(mid, top, (t - 0.3) / 0.7), k = 1;
      // 色帶分段，像素感
      col = col.map((v) => Math.floor(v / 6) * 6);
      if (hash(x, y) < 0.012 && u > 30) { col = [220, 220, 255]; k = 0.6 + hash(y, x) * 0.6; }
      // 月亮
      const mx = x - 112, my = u - 104, r2 = mx * mx + my * my;
      if (r2 < 280) { col = mix(col, [255, 240, 200], 0.08 * (1 - r2 / 280)); }
      if (r2 < 150) { col = r2 > 120 ? moonD : moon; k = 1; if (hash(mx >> 2, my >> 2) < 0.22) col = moonD; if (boss) col = mix(col, [255, 80, 80], 0.45); }
      // 雲
      const cl = Math.sin(x / 13 + u / 9) + Math.sin(x / 7 - u / 5) * 0.5;
      if (u > 40 && u < 140 && Math.abs(u - 60 - Math.sin(x / 20) * 8) < 5 + cl * 3) { col = mix(col, [120, 110, 170], 0.35); }
      // 遠方城市
      const bh = 4 + Math.floor(hash(x >> 2, 11) * 9) + (hash(x >> 3, 5) < 0.15 ? 8 : 0);
      if (u < bh + 3) { col = cityA; k = 1; if (hash(x, y) < 0.12 && u > 4 && x % 2 === 0) { col = lamp; k = 0.7 + hash(y, x) * 0.5; } }
      // 紅線：從地面往天上的同一個點收過去
      for (let i = 0; i < 5; i++) {
        const bx = -10 + i * 42.5, ax = apex[0], ay = apex[1];
        const tt = (y - fy) / (ay - fy);
        if (tt > 0 && tt < 1) { const xx = bx + (ax - bx) * tt; if (Math.abs(x - xx) < 0.5 + 0.3 * (1 - tt)) { col = mix(col, thread, 0.35 + 0.45 * (1 - tt)); k = 1; } }
      }
      // 矮牆
      if (u <= 5) { col = (u > 4 || (x % 10 < 4 && u > 3)) ? parapetHi : parapet; k = 0.9 + hash(x >> 2, 1) * 0.1; if (u > 4 && x % 10 >= 4) { col = mix(low, mid, 0.1); } }
      put(x, y, col, k);
    }
  },
};
const FLOORS = {
  jail: (put, w, h, fy) => {
    const tileA = hex('#2c283a'), tileB = hex('#282436'), seam = hex('#16131e'), tileHi = hex('#3a3550'), moss = hex('#2a3a34'), crack = hex('#1a1724');
    paintFloor(put, w, h, fy, 14, 7, (fu, fv, r, row, c0, x, y, sc, z) => {
      let col = (c0 + row) % 2 ? tileA : tileB, k = 0.88 + r * 0.24;
      if (fu < 1 / sc || fv < 0.06 + 0.04 * (1 - z)) col = seam;
      else if (fv < 0.13 + 0.06 * (1 - z)) col = tileHi;
      else if (r > 0.86 && Math.abs(fu - 7 - (fv - 0.5) * 6) < 0.6 / sc) col = crack;
      else if (r < 0.08 && hash(x, y) < 0.35) col = moss;
      else if (hash(x, y) < 0.04) k *= 0.82;
      // 窗外照進來的月光，一條一條斜斜的
      const sh = ((x + (y - fy) * 0.5) % 38 + 38) % 38;
      if (sh > 12 && sh < 20 && y - fy < 60) k *= 1.12;
      return [col, k];
    });
  },
  office: (put, w, h, fy) => {
    const a = hex('#2e3a44'), b = hex('#34404a'), seam = hex('#1c242a'), stain = hex('#3a3428'), paper = hex('#c8c4b4');
    paintFloor(put, w, h, fy, 12, 8, (fu, fv, r, row, c0, x, y, sc, z) => {
      let col = (c0 + row) % 2 ? a : b, k = 0.9 + r * 0.14;
      // 地毯的織紋
      if (((x + y) & 1) && hash(x, y) < 0.3) k *= 0.92;
      if (fu < 0.7 / sc || fv < 0.04) col = seam;
      else if (r > 0.9 && hash(x >> 1, y >> 1) < 0.5) col = stain;
      // 地上散落的工單
      else if (r < 0.05 && fu > 3 && fu < 9 && fv > 0.3 && fv < 0.75) { col = paper; k = 0.8; }
      // 日光燈照下來的亮塊
      const lx = ((x % 50) + 50) % 50;
      if (lx > 8 && lx < 40 && y - fy < 30) k *= 1.1;
      return [col, k];
    });
  },
  shrine: (put, w, h, fy) => {
    const plank = hex('#3a2420'), plankB = hex('#33201c'), seam = hex('#1a0e0c'), hi = hex('#4a2e28'), rug = hex('#7a1820'), rugHi = hex('#a02a2a'), gold = hex('#c89a40');
    paintFloor(put, w, h, fy, 36, 9, (fu, fv, r, row, c0, x, y, sc, z) => {
      let col = row % 2 ? plank : plankB, k = 0.85 + r * 0.25;
      if (fv < 0.06) col = seam; else if (fv < 0.12) col = hi;
      else if (fu < 0.8 / sc) col = seam;
      else if (hash(x, y >> 1) < 0.08) k *= 0.85;
      // 中間一條紅地毯，兩邊金邊
      const cx = Math.abs(x - w / 2) / (0.45 + 0.75 * z);
      if (cx < 18) { col = cx > 16 ? gold : ((x + y) % 7 === 0 ? rugHi : rug); k = 0.9; }
      return [col, k];
    });
  },
  roof: (put, w, h, fy) => {
    const a = hex('#3a3a54'), b = hex('#34344c'), seam = hex('#1c1c2c'), hi = hex('#4c4c6a'), rune = hex('#ff4a5a');
    paintFloor(put, w, h, fy, 18, 6, (fu, fv, r, row, c0, x, y, sc, z) => {
      let col = (c0 + row) % 2 ? a : b, k = 0.85 + r * 0.25;
      if (fu < 1 / sc || fv < 0.05) col = seam;
      else if (fv < 0.12) col = hi;
      // 有幾塊磚刻著紅線的符文，會發光
      else if (r > 0.9 && Math.abs(fu - 9) < 4 && Math.abs(fv - 0.55) < 0.25 && (Math.abs(fu - 9) < 0.7 || Math.abs(fv - 0.55) < 0.05)) { col = rune; k = 0.9; }
      // 月光
      k *= 1 + 0.12 * Math.max(0, 1 - Math.abs(x - 112) / 60);
      return [col, k];
    });
  },
};
function buildBg() {
  const w = W / PX, h = (H + BG_UP) / PX, fy = (FLOOR + BG_UP) / PX;
  bgCv.width = w; bgCv.height = h;
  const c = bgCv.getContext('2d'), img = c.createImageData(w, h), d = img.data;
  const put = (x, y, col, k = 1) => { const i = (y * w + x) * 4; d[i] = col[0] * k; d[i + 1] = col[1] * k; d[i + 2] = col[2] * k; d[i + 3] = 255; };
  const t = THEMES[bgTheme] ? bgTheme : 'jail';
  WALL[t](put, w, fy, bgBoss);
  FLOORS[t](put, w, h, fy);
  // 魔王層：整片偏紅
  if (bgBoss) for (let i = 0; i < d.length; i += 4) { d[i] = Math.min(255, d[i] * 1.1 + 4); d[i + 1] *= 0.92; d[i + 2] *= 0.94; }
  c.putImageData(img, 0, 0);
  // 地上靠牆一排陰影
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, Math.ceil(fy), w, 2);
  bgReady = true;
  paintBackdrop();
}
// 戰場上方的空位：接著畫同一面牆（CSS 背景），和戰場邊對邊接起來
let backdropUrl = '';
function paintBackdrop() {
  const wrap = cv.parentElement;
  if (!wrap) return;
  const w = bgCv.width, hTop = (BG_UP + VIEW_Y) / PX, c = document.createElement('canvas');
  c.width = w; c.height = hTop;
  const cg = c.getContext('2d');
  cg.drawImage(bgCv, 0, 0, w, hTop, 0, 0, w, hTop);
  // 往上慢慢淡進場景的底色
  const gr = cg.createLinearGradient(0, 0, 0, hTop * 0.6);
  gr.addColorStop(0, THEMES[bgTheme] ? THEMES[bgTheme].top : '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  cg.fillStyle = gr; cg.fillRect(0, 0, w, hTop);
  backdropUrl = c.toDataURL();
  wrap.style.backgroundImage = `url(${backdropUrl})`;
  wrap.style.backgroundColor = THEMES[bgTheme] ? THEMES[bgTheme].top : '';
  fitBackdrop();
}
function fitBackdrop() {
  const wrap = cv.parentElement;
  if (!wrap || !backdropUrl) return;
  const r = cv.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
  if (!r.width) return;
  // 背景圖寬度跟戰場一樣，底邊貼著戰場的上緣
  const scale = r.width / W, hTop = (BG_UP + VIEW_Y) * scale;
  wrap.style.backgroundSize = `${r.width}px ${hTop}px`;
  wrap.style.backgroundPosition = `${r.left - wr.left}px ${r.top - wr.top - hTop}px`;
}
window.addEventListener('resize', () => fitBackdrop());

// 場景裡會動的東西（畫在人物後面）
let lastFit = 0;
function drawBg(now) {
  if (!bgReady) buildBg();
  if (now - lastFit > 400) { lastFit = now; fitBackdrop(); }
  g.imageSmoothingEnabled = false;
  g.drawImage(bgCv, 0, BG_UP / PX, W / PX, H / PX, 0, 0, W, H);
  const T = bgTheme;
  if (T === 'jail') {
    // 鐵窗之間的藍色魂火，一閃一閃
    for (let i = 0; i < 3; i++) {
      const x = (37 + i * 38) * PX, y = FLOOR - 13 * PX, fl = Math.sin(now / 160 + i * 2.1);
      g.fillStyle = '#3e3656'; g.fillRect(x - 6, y + 8, 12, 8); g.fillStyle = '#5a5278'; g.fillRect(x - 6, y + 8, 12, 4);
      g.fillStyle = `rgba(120,200,255,${0.1 + 0.04 * fl})`; g.fillRect(x - 28, y - 28, 56, 48);
      g.fillStyle = '#4aa8ff'; g.fillRect(x - 6, y - 4, 12, 12);
      g.fillStyle = '#9fe0ff'; g.fillRect(x - 4, y - 8 - (fl > 0 ? 4 : 0), 8, 12);
      g.fillStyle = '#ffffff'; g.fillRect(x - 2, y, 4, 4);
      // 地上的光暈
      g.fillStyle = 'rgba(100,180,255,0.07)'; g.fillRect(x - 40, FLOOR + 4, 80, 16);
    }
    // 屋頂滴水
    for (let i = 0; i < 4; i++) {
      const t = ((now / 1400 + i * 0.37) % 1), x = (20 + i * 36) * PX + 8, y = VIEW_Y + t * (FLOOR - VIEW_Y + 260);
      if (t < 0.85) { g.fillStyle = 'rgba(160,200,255,0.55)'; g.fillRect(x, y, 4, 8); }
      else { const k = (t - 0.85) / 0.15; g.fillStyle = `rgba(160,200,255,${0.5 * (1 - k)})`; g.fillRect(x - 12 * k, VIEW_Y + 0.85 * (FLOOR - VIEW_Y + 260) + 6, 4, 4); g.fillRect(x + 12 * k, VIEW_Y + 0.85 * (FLOOR - VIEW_Y + 260) + 6, 4, 4); }
    }
  } else if (T === 'office') {
    // 魔王層有紅色警示燈，平常日光燈偶爾閃一下
    if (bgBoss) { const p = (Math.sin(now / 220) + 1) / 2; g.fillStyle = `rgba(255,40,40,${0.06 + 0.08 * p})`; g.fillRect(0, VIEW_Y, W, H - VIEW_Y); }
    else { const fl = hash(Math.floor(now / 90), 3) < 0.04 ? 0.1 : 0; if (fl) { g.fillStyle = `rgba(0,0,0,${fl})`; g.fillRect(0, VIEW_Y, W, H - VIEW_Y); } }
  } else if (T === 'shrine') {
    // 石燈籠的火，地上暖光
    for (const sx of [22, 96]) {
      const x = sx * PX + 2, y = FLOOR - 11.5 * PX, f = Math.sin(now / 120 + sx);
      g.fillStyle = `rgba(255,140,60,${0.1 + 0.03 * f})`; g.beginPath(); g.ellipse(x, FLOOR + 14, 90, 20, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffd070'; g.fillRect(x - 4, y - 4 - (f > 0 ? 2 : 0), 8, 10); g.fillStyle = '#fff4c0'; g.fillRect(x - 2, y, 4, 4);
    }
  } else if (T === 'roof') {
    // 雲飄過、閃電（魔王層）
    if (bgBoss) {
      const ph = (now % 5200) / 5200;
      if (ph < 0.04 || (ph > 0.07 && ph < 0.09)) { g.fillStyle = 'rgba(255,220,230,0.22)'; g.fillRect(0, VIEW_Y, W, H - VIEW_Y); }
    }
    for (let i = 0; i < 3; i++) {
      const x = ((now / (60 + i * 25) + i * 230) % (W + 240)) - 120, y = VIEW_Y + 10 + i * 18;
      g.fillStyle = 'rgba(150,140,200,0.18)'; g.fillRect(x, y, 120, 8); g.fillRect(x + 20, y - 6, 70, 6);
    }
  }
}

// 畫在人物前面的：飄的灰塵／火星／紙片，加上四周的暗角
const motes = [];
let vigCv = null;
function drawFront(now) {
  const T = bgTheme;
  if (!motes.length) for (let i = 0; i < 26; i++) motes.push({ x: Math.random() * W, y: VIEW_Y + Math.random() * (H - VIEW_Y), s: Math.random(), p: Math.random() * 6.28 });
  const dt = 16;
  for (const m of motes) {
    if (T === 'shrine') { m.y -= (0.25 + m.s * 0.4) * dt / 16; m.x += Math.sin(now / 700 + m.p) * 0.3; }
    else if (T === 'roof') { m.x += (1.2 + m.s * 1.6) * dt / 16; m.y += Math.sin(now / 500 + m.p) * 0.2; }
    else if (T === 'office') { m.y += (0.15 + m.s * 0.2) * dt / 16; m.x += Math.sin(now / 900 + m.p) * 0.4; }
    else { m.y += Math.sin(now / 1500 + m.p) * 0.12; m.x += Math.cos(now / 1800 + m.p) * 0.15; }
    if (m.y < VIEW_Y) m.y = H; if (m.y > H) m.y = VIEW_Y; if (m.x > W) m.x = 0; if (m.x < 0) m.x = W;
    const tw = 0.5 + 0.5 * Math.sin(now / 400 + m.p * 3);
    if (T === 'shrine') { g.fillStyle = `rgba(255,${120 + 80 * m.s | 0},60,${0.35 + 0.45 * tw})`; g.fillRect(Math.round(m.x / 4) * 4, Math.round(m.y / 4) * 4, 4, 4); }
    else if (T === 'roof') { g.fillStyle = `rgba(255,70,90,${0.25 + 0.3 * tw})`; g.fillRect(Math.round(m.x), Math.round(m.y), 10 + m.s * 10, 2); }
    else if (T === 'office') { if (m.s > 0.85) { g.fillStyle = 'rgba(230,226,210,0.3)'; g.save(); g.translate(m.x, m.y); g.rotate(Math.sin(now / 400 + m.p) * 0.6); g.fillRect(-4, -3, 8, 5); g.restore(); } else { g.fillStyle = `rgba(200,230,220,${0.15 + 0.2 * tw})`; g.fillRect(Math.round(m.x / 4) * 4, Math.round(m.y / 4) * 4, 4, 4); } }
    else { g.fillStyle = `rgba(170,190,255,${0.12 + 0.25 * tw})`; g.fillRect(Math.round(m.x / 4) * 4, Math.round(m.y / 4) * 4, 4, 4); }
  }
  if (!vigCv) {
    vigCv = document.createElement('canvas'); vigCv.width = W / 4; vigCv.height = (H - VIEW_Y) / 4;
    const vg = vigCv.getContext('2d'), gr = vg.createRadialGradient(vigCv.width / 2, vigCv.height * 0.45, vigCv.height * 0.35, vigCv.width / 2, vigCv.height * 0.45, vigCv.width * 0.78);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.55)');
    vg.fillStyle = gr; vg.fillRect(0, 0, vigCv.width, vigCv.height);
  }
  g.imageSmoothingEnabled = true; g.drawImage(vigCv, 0, VIEW_Y, W, H - VIEW_Y); g.imageSmoothingEnabled = false;
}

// 鎖鏈：一節一節的鐵環，兩頭釘在地上的鐵樁，底下有影子
function drawChain(c) {
  const L = Math.hypot(c.x2 - c.x1, c.y2 - c.y1), ang = Math.atan2(c.y2 - c.y1, c.x2 - c.x1), n = Math.max(2, Math.round(L / 15)), step = L / n;
  g.save(); g.translate(c.x1, c.y1); g.rotate(ang);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 4, L, 8);
  for (let i = 0; i < n; i++) {
    const x = i * step + step / 2;
    if (i % 2 === 0) {
      // 正面的環：看得到中間的洞
      g.fillStyle = '#15121c'; g.fillRect(x - 11, -8, 22, 16);
      g.fillStyle = '#6e6a84'; g.fillRect(x - 9, -6, 18, 12);
      g.fillStyle = '#b8b4cc'; g.fillRect(x - 9, -6, 18, 3);
      g.fillStyle = '#15121c'; g.fillRect(x - 5, -2, 10, 4);
    } else {
      // 側面的環：一條扁扁的鐵
      g.fillStyle = '#15121c'; g.fillRect(x - 11, -4, 22, 8);
      g.fillStyle = '#8a86a2'; g.fillRect(x - 9, -2, 18, 4);
      g.fillStyle = '#d8d4ec'; g.fillRect(x - 7, -2, 8, 2);
    }
  }
  g.restore();
  for (const [x, y] of [[c.x1, c.y1], [c.x2, c.y2]]) {
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x - 12, y + 4, 24, 10);
    g.fillStyle = '#15121c'; g.fillRect(x - 10, y - 12, 20, 22);
    g.fillStyle = '#4a4560'; g.fillRect(x - 8, y - 10, 16, 18);
    g.fillStyle = '#7a7494'; g.fillRect(x - 8, y - 10, 16, 4);
    g.fillStyle = '#c8c4d8'; g.fillRect(x - 2, y - 4, 4, 4);
  }
}
// 水窪：一灘圓的水，邊緣一格一格像素，水面有波紋往外擴
function drawWater(c, now) {
  const cell = 4, rx = c.rx, ry = c.ry;
  if (!c.edge) c.edge = Array.from({ length: 24 }, () => rnd(-0.06, 0.06));
  const r = (x, y) => { const a = Math.atan2(y / ry, x / rx), j = c.edge[Math.floor(((a + Math.PI) / (Math.PI * 2)) * 24) % 24]; return (x * x) / (rx * rx) + (y * y) / (ry * ry) - (1 + j) ** 2; };
  for (let y = -ry - cell * 2; y <= ry + cell * 2; y += cell) for (let x = -rx - cell * 2; x <= rx + cell * 2; x += cell) {
    const v = r(x + cell / 2, y + cell / 2);
    if (v > 0.18) continue;
    const X = Math.round(c.cx + x), Y = Math.round(c.cy + y);
    if (v > 0) g.fillStyle = '#16141f';
    else if (v > -0.16) g.fillStyle = y < 0 ? '#6ab0e8' : '#2e6a9e';
    else g.fillStyle = y < -ry * 0.45 ? '#2a5c8c' : (x + y) % (cell * 6) === 0 && y > 0 ? '#1d4a74' : '#204f7c';
    g.fillRect(X, Y, cell, cell);
  }
  // 反光
  g.fillStyle = '#a8dcff'; g.fillRect(c.cx - rx * 0.45, c.cy - ry * 0.45, 12, 4); g.fillRect(c.cx - rx * 0.45 + 16, c.cy - ry * 0.45, 4, 4);
  // 波紋
  for (let k = 0; k < 2; k++) {
    const t = (now / 1800 + k / 2) % 1, R = 0.35 + t * 0.55, m = Math.round(16 + 30 * R);
    g.fillStyle = `rgba(150,210,255,${0.45 * (1 - t)})`;
    for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2; g.fillRect(Math.round((c.cx + Math.cos(a) * rx * R) / cell) * cell, Math.round((c.cy + Math.sin(a) * ry * R) / cell) * cell, cell, cell); }
  }
}

function heroFrame(h, now) {
  if ((!h.anim || !h.anim.a) && h.moving) { const w = artAnim(h.art, 'walk'); if (w) { const tot = w.ms.reduce((a, b) => a + b, 0); let t = now % tot, i = 0; while (i < w.ms.length - 1 && t >= w.ms[i]) t -= w.ms[i++]; return [w.sheet, i]; } }
  if (!h.anim || !h.anim.a) return ['pose', 0];
  const ms = h.anim.a.ms; let t = now - h.anim.t0, i = 0;
  if (t >= ms.reduce((a, b) => a + b, 0)) { h.anim = null; return ['pose', 0]; }
  while (i < ms.length - 1 && t >= ms[i]) t -= ms[i++];
  return [h.anim.a.sheet, i];
}

// 殘骸魔王比一般神魔大一圈
const REMNANT_SCALE = 1.4;

function drawUnit(u, now) {
  if (u.dead && u.side === 'enemy') { const k = (now - u.deadAt) / 600; if (k >= 1) return; g.globalAlpha = 1 - k; }
  if (u.dead && u.side === 'ally') return drawSoul(u, now);
  // 護衛、爆裂：地上畫出範圍圈
  if (!u.dead && (u.affix === 'guard' || u.affix === 'bomb')) {
    g.save(); g.strokeStyle = u.affix === 'guard' ? 'rgba(128,192,255,0.55)' : `rgba(255,96,64,${0.35 + 0.2 * Math.sin(now / 200)})`; g.lineWidth = 3; g.setLineDash([8, 6]);
    g.beginPath(); g.ellipse(u.x, u.y, u.affix === 'guard' ? GUARD_R : BOMB_R, (u.affix === 'guard' ? GUARD_R : BOMB_R) * 0.55, 0, 0, Math.PI * 2); g.stroke(); g.restore();
  }
  const white = u.flash > now && Math.floor((u.flash - now) / 60) % 2 === 0;
  let ox = 0, oy = 0;
  if (u.side === 'ally' && u.lunge) { const k = (now - u.lunge.t0) / u.lunge.ms; if (k < 1) { const s = k < 0.25 ? k / 0.25 : k < 0.75 ? 1 : (1 - k) / 0.25; ox = u.lunge.dx * s; oy = u.lunge.dy * s; } else u.lunge = null; }
  if (u.kb) { const k = (now - u.kb.t0) / 260; if (k < 1) { const s = k < 0.15 ? k / 0.15 : (1 - (k - 0.15) / 0.85) ** 2; ox += u.kb.dx * s; oy += u.kb.dy * s; } else u.kb = null; }
  const x = u.x + ox, y = u.y + oy;
  g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.ellipse(x, y, u.elite ? 44 : 28, 6, 0, 0, Math.PI * 2); g.fill();
  // 現在上場的神魔：腳下金色光圈
  if (u.side === 'ally' && u === hero() && !u.dead) { const p = 0.6 + 0.4 * Math.sin(now / 200); g.strokeStyle = `rgba(255,224,112,${p})`; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y, 40, 10, 0, 0, Math.PI * 2); g.stroke(); }
  if (hits.includes(u) && !u.dead) { g.strokeStyle = u.side === 'ally' ? '#7fe07f' : '#ff3048'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y, u.elite ? 50 : 34, 9, 0, 0, Math.PI * 2); g.stroke(); }
  if (u.side === 'ally') {
    const [sheet, i] = heroFrame(u, now);
    // 這格圖還沒載好就先用待機圖；待機圖也還沒好，就畫個影子人形，不會整隻隱形
    if (!drawArt(g, u.art, sheet, i, x, y - (u.hop || 0), 1, { white, flip: u.face === -1 }) && !drawArt(g, u.art, 'pose', 0, x, y - (u.hop || 0), 1, { white, flip: u.face === -1 })) {
      g.save(); g.globalAlpha = 0.35 + 0.15 * Math.sin(now / 250); g.fillStyle = (ART[u.art] && ART[u.art].color) || '#fff';
      g.beginPath(); g.ellipse(x, y - 30, 22, 30, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
  }
  else {
    const lunging = u.lunge && now - u.lunge < 360;
    const lx = lunging ? -30 * Math.sin((now - u.lunge) / 360 * Math.PI) : 0;
    const pose = u.flash > now ? 2 : lunging ? 1 : 0;
    const statue = u.stun && !u.stunTxt;
    // 狀態直接畫在身上：凍住偏藍、石像整隻變灰、燃燒偏紅、現出原形描金邊
    // 前任神魔的殘骸：借可玩神魔的圖，染成發黑的紫色，和玩家那一位分得出來
    let f = u.frozen ? 'saturate(0.3) brightness(1.3) hue-rotate(160deg)' : statue ? 'grayscale(1) brightness(0.95) contrast(1.25)' : u.tint ? 'sepia(1) saturate(6) hue-rotate(-50deg) brightness(0.7) contrast(1.3)' : u.burn ? 'sepia(0.35) saturate(1.6) brightness(1.05)' : u.heroArt ? 'grayscale(0.6) sepia(0.7) hue-rotate(220deg) saturate(2.4) brightness(0.62) contrast(1.35)' : '';
    if (u.exposed && !u.dead) { const c = Math.floor(now / 160) % 2 ? '#ffc040' : '#fff0a0'; f += ` drop-shadow(3px 0 0 ${c}) drop-shadow(-3px 0 0 ${c}) drop-shadow(0 -3px 0 ${c})`; }
    if (f) g.filter = f;
    const bob = u.moving ? Math.abs(Math.sin(now / 90)) * 5 : 0;
    // 恐懼：身體一直發抖
    const shake = u.fear && !u.dead && !statue && !u.frozen ? (Math.floor(now / 50) % 2 ? 2 : -2) : 0;
    const sx = x + lx * (u.face === 1 ? -1 : 1) + shake, sy = y - bob, opt = { flip: u.faceL ? u.face === 1 : u.face !== 1, white };
    if (u.heroArt) drawArt(g, u.heroArt, pose === 2 ? 'hurt' : pose === 1 ? 'punch' : 'pose', pose ? 1 : 0, sx, sy, REMNANT_SCALE, opt);
    else drawArt(g, 'u:' + u.sprite, 'pose', pose, sx, sy, 1, opt);
    g.filter = 'none';
    // 石化層數：從腳往上慢慢變灰
    if (u.stone && !statue && !u.dead && !u.heroArt) {
      const [w, h] = UNIT_ART[u.sprite], ch = Math.round(h * u.stone / 3);
      g.save(); g.beginPath(); g.rect(sx - w, sy - ch, w * 2, ch + 4); g.clip();
      g.filter = 'grayscale(1) brightness(0.95) contrast(1.25)'; drawArt(g, 'u:' + u.sprite, 'pose', pose, sx, sy, 1, opt); g.restore();
      g.fillStyle = '#d8d8d8'; for (let i = -w / 2 + 4; i < w / 2 - 4; i += 8) g.fillRect(Math.round(sx + i), Math.round(sy - ch + ((i * 7) & 4)), 4, 4);
    }
    if (!u.dead) statusFx(u, sx, sy, now, statue);
  }
  g.globalAlpha = 1;
  if (!u.dead) huds.push({ u });
}

// 頭上的名字、血條、裝備、狀態：所有角色畫完再一起排，靠邊的往內推、疊在一起的往上錯開，手機上才不會被切掉或被別人的血條蓋住
let huds = [];
const HUD_PAD = 6;
function enemyTags(u) {
  const held = heroes.filter((h) => h.sealed && h.sealedBy === u).length;
  return [[held, '魂' + held, '#d0b0ff'], [held && u.fleeIn, `${u.fleeIn}輪後逃走`, '#d0b0ff'], [u.frost, '霜' + u.frost, '#a0e0ff'], [u.red, '緣', '#ff5c8d'], [u.burn, '燒' + u.burn, '#ff8a30'], [u.fear, '懼', '#d0b0ff'], [u.mark, '標', '#e8e8ff'], [u.stone, '石' + u.stone, '#c0c0c0'], [u.lost, '迷' + u.lost, '#ff4050'], [u.exposed, '形', '#ffc040'], [u.mad, '狂' + u.mad, '#3fb8a0'], [u.book, '名', '#8a70ff'], [!u.dead && guardOf(u), '護', '#80c0ff'], [!u.dead && u.charged, '蓄力', '#ffb040']].filter((t) => t[0]);
}
function hudBox(hb) {
  const u = hb.u;
  if (hb.soul) {
    g.font = 'bold 16px Huninn, sans-serif';
    const nw = g.measureText(hb.label).width, top = u.y - 14 - 116;
    return { ...hb, nw, w: nw + 8, top, y0: top - 17, y1: top + 5, cx: u.x };
  }
  const top0 = u.y - (u.side === 'ally' ? ART[u.art].sheets.pose[2] : u.heroArt ? ART[u.heroArt].sheets.pose[2] * REMNANT_SCALE : UNIT_ART[u.sprite][1]) - 12;
  const name = u.side === 'ally' ? `${u.tag === '前世之影' ? '影・' : ''}${u.name} ${u.hp}` : u.name;
  g.font = 'bold 16px Huninn, sans-serif';
  const nw = g.measureText(name).width;
  const tags = u.side === 'enemy' ? enemyTags(u) : [];
  const tw = tags.reduce((a, t) => a + t[1].length * 14 + 4, 0);
  const gw = u.side === 'ally' ? gearOf(u).length * 22 : 0;
  // 左右各留一格給驚嘆號、盾、資源
  const side = u.side === 'ally' ? 26 : 0;
  const w = Math.max(u.side === 'ally' ? 60 : 72, nw, tw, gw) + side * 2;
  const up = u.side === 'ally' && gw ? 48 : 26, down = u.side === 'ally' ? (u.res || u.wine ? 26 : 10) : tags.length ? 30 : 14;
  return { u, name, tags, nw, w, top: top0, y0: top0 - up, y1: top0 + down, up, down, cx: u.x };
}
function layoutHuds() {
  const boxes = huds.map(hudBox);
  // 前面（腳比較低）的先排，站後面的被擋到就往上挪
  boxes.sort((a, b) => b.u.y - a.u.y);
  const placed = [];
  for (const bx of boxes) {
    bx.cx = Math.max(bx.w / 2 + HUD_PAD, Math.min(W - bx.w / 2 - HUD_PAD, bx.u.x));
    for (let k = 0; k < 8; k++) {
      const hit = placed.find((o) => Math.abs(o.cx - bx.cx) < (o.w + bx.w) / 2 - 4 && bx.y0 < o.y1 && bx.y1 > o.y0);
      if (!hit) break;
      const dy = bx.y1 - hit.y0 + 2;
      bx.top -= dy; bx.y0 -= dy; bx.y1 -= dy;
    }
    // 不要被推出畫面上緣
    const minY = VIEW_Y + 4;
    if (bx.y0 < minY) { const d = minY - bx.y0; bx.top += d; bx.y0 += d; bx.y1 += d; }
    placed.push(bx);
  }
  return boxes;
}
function drawHuds(now) {
  if (!huds.length) return;
  const boxes = layoutHuds();
  huds = [];
  for (const bx of boxes) drawHud(bx, now);
}
function drawHud(bx, now) {
  const { u, top, cx } = bx;
  if (bx.soul) {
    g.font = 'bold 16px Huninn, sans-serif'; g.textAlign = 'center';
    g.fillStyle = '#000'; g.fillRect(cx - bx.nw / 2 - 4, top - 16, bx.nw + 8, 20);
    g.fillStyle = bx.saved ? '#7fe07f' : '#9fd8ff'; g.fillText(bx.label, cx, top);
    return;
  }
  // 被往上推開的標籤，拉一條細線指回本人
  const natural = u.y - (bx.u.side === 'ally' ? ART[u.art].sheets.pose[2] : u.heroArt ? ART[u.heroArt].sheets.pose[2] * REMNANT_SCALE : UNIT_ART[u.sprite][1]) - 12;
  if (top < natural - 20 || Math.abs(cx - u.x) > 20) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, top + 8); g.lineTo(u.x, natural + 14); g.stroke(); }
  if (u.side === 'ally') {
    g.fillStyle = '#000'; g.fillRect(cx - 30, top - 2, 60, 9);
    g.fillStyle = '#5fd35f'; g.fillRect(cx - 29, top - 1, 58 * Math.max(0, u.hp) / u.maxHp, 7);
  } else {
    // 敵人血條比較寬，上面固定寫「目前/上限」
    g.fillStyle = '#000'; g.fillRect(cx - 36, top - 3, 72, 15);
    g.fillStyle = '#5a1818'; g.fillRect(cx - 35, top - 2, 70, 13);
    g.fillStyle = '#e05050'; g.fillRect(cx - 35, top - 2, 70 * Math.max(0, u.hp) / u.maxHp, 13);
    g.font = 'bold 12px Huninn, sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#000';
    const ht = `${Math.max(0, u.hp)}/${u.maxHp}`; g.strokeText(ht, cx, top + 9); g.fillStyle = '#fff'; g.fillText(ht, cx, top + 9);
  }
  g.font = 'bold 16px Huninn, sans-serif'; g.textAlign = 'center';
  // 名字底下墊一層半透明黑，壓在別人身上也看得清楚
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(cx - bx.nw / 2 - 3, top - 24, bx.nw + 6, 19);
  if (u.side === 'ally') {
    g.fillStyle = u === hero() ? '#ffe070' : '#fff'; g.fillText(bx.name, cx, top - 9);
    gearIcons({ ...u, x: cx }, top);
    const ex = Math.max(bx.nw / 2, 30) + 6;
    g.textAlign = 'left';
    if (u.shield) { g.fillStyle = '#ffe070'; g.fillText('盾' + u.shield, cx + ex, top + 6); }
    g.textAlign = 'right';
    if (u.res) { g.fillStyle = u.color; g.fillText(HEROES[u.id].res[0][0] + u.res, cx - 8, top + 24); }
    g.textAlign = 'left';
    if (u.wine) { g.fillStyle = '#ffb040'; g.fillText('酒', cx + 8, top + 24); }
    g.textAlign = 'center';
    const aimed = foes.some((e) => !e.dead && !e.frozen && !e.confused && e.intent && (e.intent.all || e.intent.target === u));
    if (aimed) { g.fillStyle = Math.floor(now / 250) % 2 ? '#ff4050' : '#ffb0b0'; g.fillRect(cx - ex - 8, top - 24, 6, 16); g.fillRect(cx - ex - 8, top - 5, 6, 5); }
  } else {
    // 敵人頭上只放本名，要打誰看「說明」
    g.fillStyle = u.heroArt ? '#c890ff' : u.affix ? AFFIX[u.affix].c : u.boss ? '#ffb040' : u.elite ? '#ffd080' : '#ff8a8a'; g.fillText(bx.name, cx, top - 9);
    // 身上的狀態排成一列小字
    g.font = 'bold 13px Huninn, sans-serif'; g.textAlign = 'left';
    let tx = cx - bx.tags.reduce((a, t) => a + t[1].length * 14 + 4, 0) / 2;
    for (const [, t, c] of bx.tags) { g.fillStyle = '#000'; g.fillRect(tx - 1, top + 13, t.length * 14 + 2, 16); g.fillStyle = c; g.fillText(t, tx, top + 26); tx += t.length * 14 + 4; }
    g.textAlign = 'center';
  }
}

// 敵人身上的狀態特效（全部用 4px 方塊畫，手機上也看得出來）
function px(x, y, c, n = 1) { g.fillStyle = c; g.fillRect(Math.round(x / 4) * 4, Math.round(y / 4) * 4, 4 * n, 4); }
function pixGlyph(rows, x, y, c, s = 4) { g.fillStyle = c; rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === '#') g.fillRect(Math.round(x + i * s), Math.round(y + j * s), s, s); }); }
const GLYPH_Z = ['####', '..#.', '.#..', '####'], GLYPH_Q = ['.##.', '#..#', '..#.', '.#..', '....', '.#..'], GLYPH_STAR = ['.#.', '###', '.#.'];
function statusFx(u, x, y, now, statue) {
  const [w, h] = u.heroArt ? ART[u.heroArt].sheets.pose.slice(1, 3).map(v => v * REMNANT_SCALE) : UNIT_ART[u.sprite], top = y - h, seed = foes.indexOf(u) * 13.7;
  // 被封印的靈魂：藍色小魂繞著他飄
  const held = heroes.filter((hh) => hh.sealed && hh.sealedBy === u).length;
  for (let i = 0; i < held; i++) { const a = now / 700 + i * Math.PI * 2 / held, ox = Math.cos(a) * (w / 2 + 10), oy = Math.sin(a) * 10; const c = Math.sin(a) > 0 ? '#a0d0ff' : '#6090d0'; px(x + ox - 4, top + h * 0.45 + oy, c, 2); px(x + ox - 4, top + h * 0.45 + oy - 4, c, 2); px(x + ox, top + h * 0.45 + oy - 8, '#e0f0ff'); }
  // 燃燒：身上冒火，輪數越多火越多，再加往上飄的火星
  if (u.burn) {
    const n = Math.min(2 + u.burn, 5);
    g.globalAlpha = 0.9;
    for (let i = 0; i < n; i++) {
      const fx = x - w * 0.4 + (w * 0.8) * (i + 0.5) / n, fy = y - h * (0.05 + ((i * 37 + 11) % 45) / 100), rows = 3 + Math.round(2 + 2 * Math.sin(now / 90 + i * 1.9));
      for (let k = 0; k < rows; k++) {
        const t = k / rows, bw = t < 0.3 ? 3 : t < 0.65 ? 2 : 1, sway = Math.round(Math.sin(now / 110 + k * 0.7 + i) * t * 1.5) * 4;
        const cx = fx + sway - bw * 2, cy = fy - k * 4;
        px(cx, cy, t > 0.7 ? '#ff3a10' : '#ff7a20', bw);
        if (t < 0.5 && bw > 1) px(cx + 4, cy, '#ffe060');
      }
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 4; i++) { const k = (now / 700 + i * 0.27 + seed) % 1; g.globalAlpha = 1 - k; px(x + Math.sin(i * 2.3 + k * 4) * w * 0.4, y - h * 0.3 - k * h * 0.9, k < 0.5 ? '#ffd040' : '#ff6020'); }
    g.globalAlpha = 1;
  }
  // 石像：灰色身體上加裂痕，偶爾掉碎石
  if (statue) {
    g.fillStyle = '#7a7a7a'; g.fillRect(x - w / 2 - 4, y - 6, w + 8, 10); g.fillStyle = '#a8a8a8'; g.fillRect(x - w / 2 - 4, y - 6, w + 8, 3); g.fillStyle = '#505050'; g.fillRect(x - w / 2 - 4, y + 2, w + 8, 2);
    g.fillStyle = '#3a3a3a';
    for (let c = 0; c < 3; c++) { let cx = x - w * 0.25 + c * w * 0.25, cy = top + h * (0.2 + c * 0.2); for (let k = 0; k < 5; k++) { g.fillRect(Math.round(cx), Math.round(cy), 4, 6); cx += (k % 2 ? -4 : 4); cy += 5; } }
    const k = (now / 900 + seed) % 1; g.globalAlpha = 1 - k; px(x + w * 0.3, top + h * 0.5 + k * h * 0.5, '#909090'); px(x - w * 0.2, top + h * 0.7 + ((k + 0.5) % 1) * h * 0.3, '#b0b0b0'); g.globalAlpha = 1;
  }
  // 睡著：頭上飄 Z；被黏住：身上滴黏液
  if (u.stun && u.stunTxt) {
    if (u.stunTxt === '黏住了') { for (let i = 0; i < 5; i++) { const dx = x - w * 0.4 + i * w * 0.2, len = 2 + ((now / 300 + i * 1.7) % 3); g.fillStyle = '#90e050'; g.fillRect(Math.round(dx), Math.round(top + h * 0.35), 6, len * 4); g.fillRect(Math.round(dx) - 1, Math.round(top + h * 0.35 + len * 4), 8, 6); } }
    else for (let i = 0; i < 3; i++) { const k = (now / 1400 + i / 3) % 1; g.globalAlpha = k < 0.8 ? 1 : (1 - k) * 5; pixGlyph(GLYPH_Z, x + w * 0.3 + k * 22, top + 10 - k * 34, '#e0e8ff', 3 + Math.round(k * 2)); }
    g.globalAlpha = 1;
  }
  // 凍住：整隻包在冰塊裡
  if (u.frozen) {
    g.fillStyle = 'rgba(170,225,255,0.28)'; g.fillRect(x - w / 2 - 6, top - 6, w + 12, h + 8);
    g.fillStyle = '#d8f4ff'; g.fillRect(x - w / 2 - 6, top - 6, w + 12, 4); g.fillRect(x - w / 2 - 6, top - 6, 4, h + 8); g.fillRect(x + w / 2 + 2, top - 6, 4, h + 8);
    g.fillStyle = '#ffffff'; g.fillRect(x - w / 2, top, 4, 16); g.fillRect(x - w / 2 + 6, top, 10, 4);
    if (Math.floor(now / 400) % 3 === 0) px(x + w * 0.3, top + h * 0.3, '#ffffff');
  } else if (u.frost) {
    // 冰霜：身邊飄雪花，腳下結霜
    for (let i = 0; i < u.frost * 2; i++) { const k = (now / 1600 + i * 0.37 + seed) % 1; px(x - w * 0.5 + ((i * 29) % 100) / 100 * w, top - 10 + k * (h + 10), i % 2 ? '#ffffff' : '#a0e0ff'); }
    g.fillStyle = '#c8f0ff'; for (let i = -w / 2; i < w / 2; i += 8) g.fillRect(Math.round(x + i), y - 4 - ((i * 3) & 4), 6, 4 + ((i * 3) & 4));
  }
  // 恐懼：腳下冒紫黑色的霧，頭邊冒冷汗
  if (u.fear) {
    for (let i = 0; i < 5; i++) { const k = (now / 1000 + i * 0.2) % 1; g.globalAlpha = 0.7 * (1 - k); px(x - w * 0.4 + i * w * 0.2 + Math.sin(k * 6 + i) * 6, y - k * h * 0.6, i % 2 ? '#6030a0' : '#a070e0', 2); }
    g.globalAlpha = 1;
    const k = (now / 800) % 1; px(x + w * 0.4, top + 14 + k * 14, '#b0e0ff', 2); px(x + w * 0.4, top + 10 + k * 14, '#ffffff');
  }
  // 錯亂：頭上轉圈的星星
  if (u.confused) for (let i = 0; i < 3; i++) { const a = now / 300 + i * Math.PI * 2 / 3; pixGlyph(GLYPH_STAR, x + Math.cos(a) * (w * 0.5 + 6) - 6, top + 8 + Math.sin(a) * 8, Math.sin(a) > 0 ? '#ffe040' : '#c0a020'); }
  // 迷途：頭上紅色問號，層數越多越多個
  if (u.lost) for (let i = 0; i < u.lost; i++) { const a = -now / 900 + i * Math.PI * 2 / u.lost; pixGlyph(GLYPH_Q, x + Math.cos(a) * (w / 2 + 10) - 6, top + h * 0.4 + Math.sin(a) * 12 - 9, Math.sin(a) > 0 ? '#ff4050' : '#a02030', 3); }
  // 紅線：腰上纏著一圈紅線
  if (u.red) {
    const cy = top + h * 0.55;
    for (let i = 0; i <= 24; i++) { const t = i / 24, ex = x - w * 0.45 + t * w * 0.9, ey = cy + Math.sin(t * Math.PI) * 8 + Math.sin(now / 150 + t * 8) * 2; px(ex, ey, '#ff3060'); }
    const sw = Math.sin(now / 250) * 4; px(x + w * 0.45, cy + 4, '#ff3060'); px(x + w * 0.45 + 4 + sw, cy + 8, '#ff3060'); px(x + w * 0.45 + 6 + sw * 1.5, cy + 12, '#ff5c8d');
  }
  // 七日之期：白色的瞄準框框住他
  if (u.mark) {
    const p = Math.floor(now / 300) % 2 ? 0 : 3, l = x - w / 2 - 6 - p, r = x + w / 2 + 6 + p, tp = top - 6 - p, bt = y + 2 + p;
    g.fillStyle = '#e8e8ff';
    for (const [cx, cy, sx2, sy2] of [[l, tp, 1, 1], [r, tp, -1, 1], [l, bt, 1, -1], [r, bt, -1, -1]]) { g.fillRect(sx2 > 0 ? cx : cx - 14, sy2 > 0 ? cy : cy - 4, 14, 4); g.fillRect(sx2 > 0 ? cx : cx - 4, sy2 > 0 ? cy : cy - 14, 4, 14); }
  }
  // 現出原形：身邊閃金光
  if (u.exposed) for (let i = 0; i < 3; i++) { const k = (now / 500 + i / 3) % 1, a = i * 2.1 + seed; g.globalAlpha = 1 - k; pixGlyph(GLYPH_STAR, x + Math.cos(a) * w * 0.5 - 6, top + h * 0.5 + Math.sin(a) * h * 0.4 - k * 10, '#ffd040'); }
  g.globalAlpha = 1;
  // 生死簿：兩團紫色鬼火繞著他
  if (u.book) for (let i = 0; i < 2; i++) { const a = now / 600 + i * Math.PI, ox = x + Math.cos(a) * (w / 2 + 8), oy = top + h * 0.3 + Math.sin(a) * 8, fl = Math.floor(now / 120 + i) % 2; px(ox - 8, oy, '#5030b0', 4); px(ox - 4, oy - 4, '#8a70ff', 2); px(ox - 4, oy - 8, '#8a70ff', 2); px(ox - 4 + fl * 4, oy - 12, '#c0b0ff'); px(ox - fl * 4, oy - 16, '#e0d8ff'); }
  // 關在隔間：前面一排紫色隔板
  if (u.trapped) {
    g.fillStyle = 'rgba(120,60,170,0.85)';
    const l = x - w / 2 - 8, r = x + w / 2 + 8;
    g.fillRect(l, top - 8, r - l, 6); g.fillRect(l, y - 6, r - l, 6);
    for (let bx = l; bx <= r - 5; bx += Math.max(14, (r - l) / 4)) g.fillRect(Math.round(bx), top - 8, 5, h + 8);
    g.fillRect(r - 5, top - 8, 5, h + 8);
  }
}

// 倒下的神魔：還有靈魂就畫成飄著的藍色半透明身影，頭上寫還剩幾輪；被封印的不畫，魂散的只剩淡淡的影子
function drawSoul(u, now) {
  if (u.sealed) return;
  if (u.faded || !u.soul) { g.globalAlpha = 0.15; drawArt(g, u.art, 'pose', 0, u.x, u.y, 1, { flip: u.face === -1 }); g.globalAlpha = 1; return; }
  const bob = Math.sin(now / 300) * 6, x = u.x, y = u.y - 14 + bob, saved = soulHits().includes(u);
  g.fillStyle = saved ? 'rgba(127,224,127,0.35)' : 'rgba(120,200,255,0.25)';
  g.beginPath(); g.ellipse(x, y - 46, 46, 60, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = saved ? '#7fe07f' : 'rgba(159,216,255,0.9)'; g.lineWidth = 3; g.setLineDash([8, 6]);
  g.beginPath(); g.ellipse(x, y - 46, 46, 60, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  g.globalAlpha = 0.55; g.filter = 'saturate(0.2) brightness(1.5) hue-rotate(180deg)';
  drawArt(g, u.art, 'pose', 0, x, y, 1, { flip: u.face === -1 });
  g.filter = 'none'; g.globalAlpha = 1;
  const grab = foes.some((e) => !e.dead && e.intent && e.intent.seize === u);
  g.font = 'bold 15px Huninn, sans-serif'; g.textAlign = 'center';
  const label = `${u.name}的靈魂・剩 ${u.soul} 輪`;
  // 靠邊的靈魂，字往內推，不要被畫面切掉
  const sx = Math.max(60, Math.min(W - 60, x));
  // 頭上的字跟名字血條一起排，不會互相蓋住
  huds.push({ u, soul: true, label, saved });
  if (grab) { g.fillStyle = Math.floor(now / 250) % 2 ? '#d0b0ff' : '#fff'; g.fillText('有怪要來搶！', sx, y + 22); }
  else if (saved) { g.fillStyle = '#7fe07f'; g.fillText('出招就救回', sx, y + 22); }
}

function render(now) {
  // 戰場不在畫面上（主遊戲的其他畫面）就不畫，省電
  if (!cv.offsetParent) { requestAnimationFrame(render); return; }
  // 頓幀：命中的那一格停住不畫
  if (now >= stopFrom && now < stopTo) { requestAnimationFrame(render); return; }
  const sa = shakeT0 && now < shakeT0 + shakeMs ? shakeAmp * (1 - (now - shakeT0) / shakeMs) : 0;
  if (sa) { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height); }
  g.setTransform(1, 0, 0, 1, sa ? Math.round((Math.random() * 2 - 1) * sa) : 0, -VIEW_Y + (sa ? Math.round((Math.random() * 2 - 1) * sa * 0.7) : 0));
  drawBg(now);
  if (heroes && who >= 0) {
    gearDrawZones(now);
    // 移動範圍
    if (moving && hero()) { const h = hero(); g.strokeStyle = 'rgba(255,224,112,0.8)'; g.fillStyle = 'rgba(255,224,112,0.08)'; g.lineWidth = 3; g.setLineDash([12, 8]); g.beginPath(); g.ellipse(h.x, h.y, MOVE_R, MOVE_R, 0, 0, Math.PI * 2); g.fill(); g.stroke(); g.setLineDash([]); }
    for (const c0 of chains) {
      if (c0.owner.dead) continue;
      // 剛甩出來：從敵人手上飛到定點
      const k = Math.min(1, (now - c0.born) / CHAIN_FLY), q = 1 - (1 - k) ** 3, f = c0.from, lerp = (a, b) => a + (b - a) * q;
      const c = k >= 1 ? c0 : { ...c0, x1: lerp(f.x, c0.x1), y1: lerp(f.y, c0.y1), x2: lerp(f.x, c0.x2), y2: lerp(f.y, c0.y2), cx: lerp(f.x, c0.cx), cy: lerp(f.y, c0.cy), rx: c0.rx * q + 1, ry: c0.ry * q + 1, edge: c0.edge };
      if (k >= 1 && !c0.landed) { c0.landed = true; fxPush({ type: 'burst', x: (c0.x1 + c0.x2) / 2, y: (c0.y1 + c0.y2) / 2, color: CUT[c0.kind][2], dur: 400, seed: 4 }); }
      const [name, c1, c2] = CUT[c.kind || 'chain'];
      const L = Math.hypot(c.x2 - c.x1, c.y2 - c.y1), ux = (c.x2 - c.x1) / L, uy = (c.y2 - c.y1) / L, mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2;
      if (c.kind === 'water') {
        drawWater(c, now);
      } else if (c.kind === 'tree') {
        // 樹根：彎彎曲曲的粗根，上面長葉子
        const pt = (t, w) => ({ x: c.x1 + ux * L * t - uy * w, y: c.y1 + uy * L * t + ux * w });
        g.lineCap = 'round';
        for (const [col, wd] of [[c1, 14], ['#6a4a24', 8]]) { g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); for (let t = 0; t <= 1.001; t += 0.05) { const q = pt(t, Math.sin(t * 12) * 7); t ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); } g.stroke(); }
        g.fillStyle = c2;
        for (let t = 0.1; t < 1; t += 0.2) { const q = pt(t, Math.sin(t * 12) * 7 + 10); g.beginPath(); g.ellipse(q.x, q.y, 8, 4, Math.atan2(uy, ux) + 0.6, 0, Math.PI * 2); g.fill(); }
        g.lineCap = 'butt';
      } else {
        drawChain(c);
      }
      // 標上名字，免得跟隊友的線搞混
      g.font = 'bold 14px Huninn, sans-serif'; g.textAlign = 'center'; const ly = c.kind === 'water' ? c.cy + c.ry + 2 : my + 22; g.fillStyle = '#000'; g.fillRect(mx - 18, ly, 36, 18); g.fillStyle = c2; g.fillText(name, mx, ly + 14);
    }
    // 杜拉漢的頭顱
    for (const e of foes) if (e.head && e.headAt && !e.dead) {
      const hp = e.headAt, b = Math.sin(now / 300) * 4;
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.beginPath(); g.arc(hp.x, hp.y + b, 30, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e8e4d8'; g.beginPath(); g.arc(hp.x, hp.y + b - 3, 15, 0, Math.PI * 2); g.fill(); g.fillRect(hp.x - 9, hp.y + b + 6, 18, 9);
      g.fillStyle = '#201010'; g.beginPath(); g.arc(hp.x - 6, hp.y + b - 3, 4, 0, Math.PI * 2); g.arc(hp.x + 6, hp.y + b - 3, 4, 0, Math.PI * 2); g.fill();
      g.font = 'bold 13px Huninn, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#e8e4d8'; g.fillText('頭顱', hp.x, hp.y + b + 32);
    }
    // 眼之碎片：金色小眼睛
    for (const c of shards) {
      const b = Math.sin(now / 250 + c.x) * 3;
      g.fillStyle = '#e0b850'; g.beginPath(); g.ellipse(c.x, c.y + b, 13, 7, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#201000'; g.beginPath(); g.arc(c.x, c.y + b, 4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#e0b850'; g.lineWidth = 2; g.beginPath(); g.moveTo(c.x - 4, c.y + b + 7); g.lineTo(c.x - 7, c.y + b + 15); g.stroke();
      g.font = 'bold 12px Huninn, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#e0b850'; g.fillText('眼碎片', c.x, c.y + b + 30);
    }
    // 這回合隊友留下的線，畫線跟它交叉就是紅線交會
    for (const t of trails) {
      g.strokeStyle = t.owner.color; g.lineWidth = 3; g.globalAlpha = busy ? 0.08 : 0.3; g.setLineDash([14, 10]); g.lineCap = 'round';
      g.beginPath(); t.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); if (t.loop) g.closePath(); g.stroke();
      g.setLineDash([]); g.globalAlpha = 1;
    }
    huds = [];
    for (const u of [...heroes, ...foes].sort((a, b) => a.y - b.y)) drawUnit(u, now);
    drawFront(now);
    drawHuds(now);
    for (const b of bolts) drawBolt(b, now);
    if (path.length > 1) {
      const sk = skill(), col = hero().color, glow = run.glow;
      g.lineCap = 'round'; g.lineJoin = 'round';
      const ls = gearLine(hero());
      g.strokeStyle = glow ? col : ls.color; g.lineWidth = (glow ? 10 : 6) * ls.w;
      // 按下出招後，線閃一下就淡掉，才看得清楚攻擊
      g.globalAlpha = glow ? Math.max(0, 1 - (now - glow.t0) / glow.ms) : 0.9;
      if (glow) { g.shadowColor = col; g.shadowBlur = 18; }
      const a0 = g.globalAlpha, lw = g.lineWidth;
      if (sk.shape === 'zigzag') {
        // 折線：尖角直線段，轉角有方塊，每一關有號碼
        const cs = corners(path);
        g.lineJoin = 'miter'; g.lineCap = 'butt'; g.miterLimit = 10;
        g.beginPath(); cs.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke();
        g.shadowBlur = 0; g.fillStyle = '#ffe070';
        for (let i = 1; i < cs.length - 1; i++) { g.save(); g.translate(cs[i].x, cs[i].y); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.restore(); }
        let n = 0;
        hits.forEach((u, i) => {
          if (u.side !== 'enemy') return; n++; const q = path[Math.min(hitAt[i], path.length - 1)]; if (!q) return;
          g.fillStyle = '#000'; g.fillRect(q.x - 9, q.y - 9, 18, 18); g.strokeStyle = '#ffe070'; g.lineWidth = 2; g.strokeRect(q.x - 9, q.y - 9, 18, 18);
          g.fillStyle = '#ffe070'; g.font = 'bold 13px Huninn, sans-serif'; g.textAlign = 'center'; g.fillText(n, q.x, q.y + 5);
        });
        g.lineJoin = 'round'; g.lineCap = 'round';
      } else if (sk.shape === 'free') {
        // 自由線：像毛筆掃過去，外面一層淡淡的寬筆刷
        g.lineWidth = lw * 3; g.globalAlpha = a0 * 0.3; g.beginPath(); smoothPath(path); g.stroke();
        g.lineWidth = lw; g.globalAlpha = a0; g.beginPath(); smoothPath(path); g.stroke();
      } else {
        g.beginPath(); path.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
      }
      if (sk.shape === 'zigzag' || sk.shape === 'free') { g.shadowBlur = 0; g.globalAlpha = 1; }
      else if (sk.shape === 'circle' && closed) { g.closePath(); const a0 = g.globalAlpha; g.fillStyle = col; g.globalAlpha = a0 * 0.15; g.fill(); g.globalAlpha = a0; }
      if (sk.shape !== 'zigzag' && sk.shape !== 'free') g.stroke();
      g.shadowBlur = 0; g.globalAlpha = 1;
    }
    // 預覽：每個目標會受到什麼
    if (!busy && hits.length && !drawing) {
      // 同一個目標被打好幾下時合在一起顯示，編號是第幾擊
      const res = results(), byU = new Map(), enemyHits = res.filter((x) => x.u.side === 'enemy' && !x.cross);
      res.forEach((s) => {
        const t = [s.dmg ? (s.cross ? '交' : '') + '-' + s.dmg : '', s.thaw ? '碎冰' : '', s.frost ? '霜' + s.frost : '', s.freeze ? '凍' : '', s.confuse ? '亂' : '', s.red && !s.u.red ? '緣' : '', s.heal ? '+' + s.heal : '', s.shield ? '盾' + s.shield : ''].filter(Boolean).join(' ');
        if (!t) return;
        if (!byU.has(s.u)) byU.set(s.u, { t: [], n: [], dmg: false });
        const b = byU.get(s.u); b.t.push(t); b.dmg = b.dmg || !!s.dmg;
        if (s.u.side === 'enemy' && !s.cross) b.n.push(enemyHits.indexOf(s) + 1);
      });
      for (const c of crossings()) {
        const p = 0.6 + 0.4 * Math.sin(now / 150);
        g.strokeStyle = `rgba(255,224,112,${p})`; g.lineWidth = 3; g.beginPath(); g.arc(c.x, c.y, 16, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#ffe070'; g.font = 'bold 14px Huninn, sans-serif'; g.textAlign = 'center'; g.fillText('交', c.x, c.y + 5);
        // 交會點旁邊寫出會發動誰的天賦，旁邊沒敵人時也看得出有算到
        if (!c.owner.dead) { const lab = c.owner.talent.n; g.font = 'bold 13px Huninn, sans-serif'; g.fillStyle = '#000'; g.fillText(lab, c.x + 1, c.y + 33); g.fillStyle = c.owner.color; g.fillText(lab, c.x, c.y + 32); }
      }
      for (const [u, b] of byU) {
        const c = center(u), t = b.t.join('  ');
        g.font = 'bold 18px Huninn, sans-serif'; g.textAlign = 'center';
        g.fillStyle = '#000'; g.fillText(t, c.x + 1, c.y + 23);
        g.fillStyle = b.dmg ? '#ffe070' : '#7fe07f'; g.fillText(t, c.x, c.y + 22);
        if ((freeShape(skill()) || skill().shape === 'tap') && b.n.length) { const lab = `第${b.n.join('、')}下`, w = lab.length * 13 + 10; g.fillStyle = '#ffe070'; g.fillRect(c.x - 36 - w / 2, c.y - 43, w, 22); g.fillStyle = '#000'; g.font = 'bold 13px Huninn, sans-serif'; g.fillText(lab, c.x - 36, c.y - 27); }
      }
    }
  }
  drawDemo(now);
  effects = (effects || []).filter((e) => now < e.t0 + e.dur);
  for (const e of effects) {
    const k = (now - e.t0) / e.dur;
    if (k < 0) continue;
    drawSkillFx(e, k, now);
    if (e.type === 'text') { g.globalAlpha = 1 - k * k; g.font = `bold ${e.size}px Huninn, sans-serif`; g.textAlign = 'center'; g.fillStyle = '#000'; g.fillText(e.text, e.x + 2, e.y - k * 30 + 2); g.fillStyle = e.color; g.fillText(e.text, e.x, e.y - k * 30); g.globalAlpha = 1; }
    if (e.type === 'burst') for (let s = 0; s < 12; s++) { const a = s * 0.52 + e.seed, d = 8 + k * 46; g.globalAlpha = 1 - k; g.fillStyle = s % 3 ? e.color : '#fff'; g.fillRect(e.x + Math.cos(a) * d - 4, e.y + Math.sin(a) * d - 4, 8, 8); g.globalAlpha = 1; }
    if (e.type === 'ring') { g.globalAlpha = 1 - k; g.strokeStyle = e.color; g.lineWidth = 4; g.beginPath(); g.arc(e.x, e.y, 20 + k * 40, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; }
    if (e.type === 'ice') { g.globalAlpha = 0.7 * (1 - k); for (let s = 0; s < 6; s++) { g.fillStyle = s % 2 ? '#c0ecff' : '#fff'; g.fillRect(e.x - 30 + s * 11, e.y - 20 - (s % 3) * 14, 7, 20 + (s % 3) * 14); } g.globalAlpha = 1; }
    if (e.type === 'gaze') { g.globalAlpha = 0.5 * (1 - k); g.fillStyle = '#ff3048'; g.fillRect(0, FLOOR, W, H - FLOOR); g.globalAlpha = 1; }
    if (e.type === 'charge' && !e.u.dead) { g.globalAlpha = 1 - k; g.strokeStyle = e.color; g.lineWidth = 6; g.shadowColor = e.color; g.shadowBlur = 20; g.beginPath(); g.arc(e.u.x, e.u.y - 46, 60 - k * 40, 0, Math.PI * 2); g.stroke(); g.shadowBlur = 0; g.globalAlpha = 1; }
    if (e.type === 'area') { g.globalAlpha = 0.5 * (1 - k); g.fillStyle = e.color; g.beginPath(); e.poly.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.closePath(); g.fill(); g.globalAlpha = 1; }
    if (e.type === 'skill' && fxReady(e.img)) { const f = Math.min(4, Math.floor(k * 5)); g.save(); g.globalCompositeOperation = 'lighter'; g.imageSmoothingEnabled = false; const S = e.size || 144, pop = k < 0.12 ? 0.7 + k / 0.12 * 0.3 : 1; g.translate(e.x, e.y); if (e.flip) g.scale(-1, 1); g.scale(pop, pop); g.drawImage(e.img, f * 96, e.row * 96, 96, 96, -S / 2, -S / 2, S, S); g.restore(); }
    if (e.type === 'dmg') {
      const pop = k < 0.1 ? 1.9 - k / 0.1 * 0.9 : 1, y = e.y - (1 - (1 - k) ** 3) * 40;
      g.save(); g.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1; g.translate(e.x, y); g.scale(pop, pop);
      g.font = `900 ${e.size}px Huninn, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = '#000'; g.strokeText(e.text, 0, 0);
      if (e.big) { g.lineWidth = 2; g.strokeStyle = '#ff6020'; g.strokeText(e.text, 0, 0); }
      g.fillStyle = e.color; g.fillText(e.text, 0, 0); g.restore();
    }
    if (e.type === 'impact') {
      // 命中點：白色十字星＋放射斬痕
      g.save(); g.globalAlpha = 1 - k; g.fillStyle = e.color; g.strokeStyle = e.color; g.lineCap = 'round';
      const R = e.big ? 90 : 60, n = e.big ? 8 : 6;
      g.lineWidth = (e.big ? 7 : 5) * (1 - k) + 1;
      for (let s = 0; s < n; s++) { const a = e.seed + s * Math.PI * 2 / n, r0 = 10 + k * R * 0.5, r1 = 18 + k * R; g.beginPath(); g.moveTo(e.x + Math.cos(a) * r0, e.y + Math.sin(a) * r0); g.lineTo(e.x + Math.cos(a) * r1, e.y + Math.sin(a) * r1); g.stroke(); }
      const c = (e.big ? 34 : 24) * (1 - k);
      g.beginPath(); g.moveTo(e.x - c, e.y); g.lineTo(e.x, e.y - c * 0.25); g.lineTo(e.x + c, e.y); g.lineTo(e.x, e.y + c * 0.25); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(e.x, e.y - c); g.lineTo(e.x + c * 0.25, e.y); g.lineTo(e.x, e.y + c); g.lineTo(e.x - c * 0.25, e.y); g.closePath(); g.fill();
      g.restore();
    }
    if (e.type === 'flash') { g.globalAlpha = e.a * (1 - k); g.fillStyle = '#fff'; g.fillRect(-20, VIEW_Y - 20, W + 40, H + 40); g.globalAlpha = 1; }
    if (e.type === 'hurtEdge') {
      g.save(); g.globalAlpha = 0.55 * (1 - k); g.fillStyle = '#ff2030'; const t = 26;
      g.fillRect(-20, VIEW_Y - 20, W + 40, t + 20); g.fillRect(-20, VIEW_Y + H - t - 160, W + 40, t + 180); g.fillRect(-20, VIEW_Y, t + 20, H); g.fillRect(W - t, VIEW_Y, t + 20, H); g.restore();
    }
    if (e.type === 'snap') { g.globalAlpha = 1 - k; g.fillStyle = '#fff'; for (let s = 0; s < 6; s++) g.fillRect(e.x + Math.cos(s) * k * 30 - 3, e.y + Math.sin(s) * k * 30 - 3, 6, 6); g.globalAlpha = 1; }
  }
  requestAnimationFrame(render);
}

function drawBolt(b, now) {
  const p = { x: b.x, y: b.y - 46 }, tr = b.trail, st = b.st;
  if (!tr.length || dist(tr[tr.length - 1], p) > 3) { tr.push(p); if (tr.length > 18) tr.shift(); }
  const prev = tr.length > 2 ? tr[tr.length - 3] : { x: p.x - 1, y: p.y }, ang = Math.atan2(p.y - prev.y, p.x - prev.x);
  const M = st ? st.motif : '', pal = st ? st.pal : [b.color, '#fff', b.color];
  // 尾巴：顏色跟那一招一樣，愛心拖細紅線，其他拖光帶
  g.lineCap = 'round';
  for (let i = 1; i < tr.length; i++) {
    const k = i / tr.length;
    g.globalAlpha = k * 0.8; g.strokeStyle = M === 'ice' ? '#e0f6ff' : pal[0]; g.lineWidth = (M === 'heart' || b.kind === 'yuelao' ? 5 : M === 'arrow' ? 6 : 14) * k;
    g.beginPath(); g.moveTo(tr[i - 1].x, tr[i - 1].y); g.lineTo(tr[i].x, tr[i].y); g.stroke();
  }
  // 尾巴上掉的碎片：冰晶、火星、水滴、愛心、音符、金幣、魂火…
  const shape = { ice: 'shard', fire: 'ember', water: 'drop', heart: 'heart', note: 'note', coin: 'coin', soul: 'wisp', rock: 'rock', bolt: 'spark', slash: 'spark', arrow: 'spark' }[M] || 'sq';
  tr.forEach((q, i) => { if (i % 3) return; const k = i / tr.length; g.globalAlpha = k; drawMotifShape(shape, q.x + Math.sin(i * 2.3 + now / 90) * 9, q.y + Math.cos(i * 1.7 + now / 110) * 9 + (M === 'fire' ? -(1 - k) * 16 : M === 'water' || M === 'coin' ? (1 - k) * 14 : 0), (shape === 'note' || shape === 'heart' || shape === 'wisp' ? 11 : 6) * (0.5 + k * 0.5), i % 6 ? pal[0] : pal[1], k, i); });
  g.globalAlpha = 1;
  const img = st && st.img;
  if (fxReady(img)) {
    // 飛出去的就是那一招特效圖本身（前三格輪播），朝飛的方向翻面
    const f = Math.floor(now / 90) % 3, S = [104, 120, 150][st.tier];
    g.save(); g.translate(p.x, p.y); if (Math.cos(ang) < 0) g.scale(-1, 1); g.globalCompositeOperation = 'lighter'; g.imageSmoothingEnabled = false;
    g.drawImage(img, f * 96, st.row * 96, 96, 96, -S / 2, -S / 2, S, S); g.restore();
    return;
  }
  g.save(); g.translate(p.x, p.y); g.shadowColor = pal[0]; g.shadowBlur = 24; g.fillStyle = pal[0]; g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.fill(); g.restore(); g.shadowBlur = 0;
}

// ───── 介面 ─────
function renderSkills() {
  const h = hero();
  const w = $('.who'); w.innerHTML = '';
  w.appendChild(artImg(h.id, 30));
  w.insertAdjacentHTML('beforeend', `<div class="who-name">輪到 <b style="color:${h.color}">${h.name}</b>${h.tag ? `<span class="muted">・${h.tag}</span>` : ''}</div>`);
  const box = $('.skills'); box.innerHTML = '';
  h.skills.forEach((sk, i) => {
    const b = document.createElement('button'), cd = h.cds[i], need = SKILL_LV[i];
    b.className = 'btn sk' + (i === skillIdx ? ' on' : '') + (h.lv < need ? ' locked' : '');
    // 還沒解鎖的招：灰掉，點了看說明
    if (h.lv < need) {
      b.innerHTML = `<b>${sk.name}${i === 2 ? '★' : ''}</b><span class="shape">Lv${need} 解鎖</span>`;
      b.onclick = () => {
        if (busy) return;
        showBox(`<h2>${sk.name}</h2><p class="muted">${h.name} Lv${need} 解鎖（現在 Lv${h.lv}）・${SHAPES[sk.shape]}${sk.melee ? '・近身' : ''}${sk.cd ? `・冷卻 ${sk.cd}` : ''}</p><p>${sk.desc}</p><button class="btn primary wide info-ok">知道了</button>`);
        $('.box .info-ok').onclick = hideBox;
      };
      box.appendChild(b);
      return;
    }
    b.disabled = cd > 0 || busy;
    b.innerHTML = `<b>${sk.name}${i === 2 ? '★' : ''}</b><span class="shape">${shapeIcon(sk.shape)}${SHAPE_HINT[sk.shape]}</span>${cd > 0 ? `<span class="cd">還要 ${cd} 輪</span>` : sk.cd ? `<span class="cd">冷卻 ${sk.cd}</span>` : ''}`;
    b.onclick = () => { if (busy) return; skillIdx = i; clearPath(); renderSkills(); };
    box.appendChild(b);
  });
  gearWho(h);
  // 被動、天賦、完整招式說明收在「說明」裡，戰鬥畫面不用捲動
  const info = Object.assign(document.createElement('button'), { className: 'btn gear-chip who-info', textContent: '說明' });
  info.onclick = () => { if (!busy) showInfo(h); };
  w.appendChild(info);
  autoDemo();
  updateUi();
}

async function walkTo(p) {
  const h = hero(), d = dist(p, h);
  if (d > MOVE_R) p = { x: h.x + (p.x - h.x) * MOVE_R / d, y: h.y + (p.y - h.y) * MOVE_R / d };
  moving = false; busy = true; h.moved = true; updateUi();
  await moveTo(h, clampPos(p), 1.2);
  await settle();
  busy = false; updateUi();
}

// 預覽拆項：每個敵人會吃到的每一下，傷害怎麼來的（跟出招時打出來的數字是同一份）
function calcText() {
  const res = results().filter((x) => x.u.side === 'enemy' && (x.dmg || x.dodge)), us = [...new Set(res.map((x) => x.u))];
  if (!us.length) return '';
  const rows = us.map((u) => {
    const g = new Map();
    for (const x of res.filter((y) => y.u === u)) { const k = x.dodge ? '閃開' : (x.parts || []).filter((p) => p[1]).length > 1 ? `${x.dmg}（${partsText(x)}）` : x.cross ? `${x.dmg}（${partsText(x)}）` : String(x.dmg); g.set(k, (g.get(k) || 0) + 1); }
    return `<b>${u.name}</b>：${[...g].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join('、')}`;
  });
  const h = hero(), notes = [];
  const cr = gstat(h, 'crit'); if (cr) notes.push(`有 ${Math.round(cr * 100)}% 機率爆擊（那一下 ×2），預覽沒算進去`);
  if (us.some((u) => u.red) && foes.filter((e) => e.red && !e.dead).length > 1) notes.push('綁著紅線的其他敵人，每一下會另外分到一半');
  if (wears(h, 'ex_yuelao') && us.length > 1) notes.push('姻緣簿綁在一起的敵人，每一下會另外分到一半');
  return `<div class="calc">${rows.join('<br>')}${notes.length ? `<br><small>${notes.join('；')}。</small>` : ''}</div>`;
}
function updateUi() {
  if (!run || !heroes || who < 0) return;
  $('.floor').innerHTML = `第 ${run.floor} 層<small>${THEMES[bgTheme] ? THEMES[bgTheme].name : ''}</small>`;
  $('.turn').textContent = `第 ${turn} 手`;
  const sk = skill(), used = sk.shape === 'tap' ? inkMax() * hits.length / sk.max : Math.min(inkMax(), pathLen());
  $('.ink div').style.width = Math.max(0, 100 - used / inkMax() * 100) + '%';
  $('.ink div').style.background = hero().color;
  const saves = soulHits();
  const skipOk = path.length > 1 || !canAct(hero()) || hero().cds[skillIdx] > 0 || hero().lv < SKILL_LV[skillIdx];
  $('.go').disabled = !flying && (busy || drawing || (!hits.length && !saves.length && !skipOk));
  if (!flying && !busy) $('.go').textContent = hits.length || saves.length || !skipOk ? '出招' : passText();
  $('.redo').disabled = busy || !path.length;
  const mv = $('.move');
  if (mv) { mv.disabled = !!flying || busy || hero().moved; mv.textContent = moving ? '取消' : hero().moved ? '已移動' : '移動'; }
  if (flying) return;
  if (moving) return tip(`點戰場上要讓<b>${hero().name}</b>走去的地方（金色圈內，最遠 ${MOVE_R}）。走完還是可以出招，每次輪到只能移動一次。`);
  if (busy) tip(`${hero().name}出招中……`);
  else if (drawing) tip(HOW[sk.shape]);
  else if (!path.length) demo || tip(`<b>${sk.name}</b>（${SHAPES[sk.shape]}）${sk.desc}`);
  else if (hits.length) {
    const tal = talentsHit(), cx = crossings();
    if (dashMissed.length && !saves.length) return tip(`衝刺會<b>停在第一個敵人身上</b>，擋在後面的${dashMissed.map((u) => u.name).join('、')}的靈魂救不到。想救人，換直線、自由線、折線的招穿過靈魂，或先走到靈魂和敵人中間。`);
    tip(`${calcText()}「${sk.name}」會打 ${results().filter((x) => x.u.side === 'enemy' && x.dmg && !x.cross).length} 下（${new Set(hits.filter((u) => u.side === 'enemy')).size} 個敵人）${tal.length ? `，觸發天賦 <b>${tal.map((t) => t.name + '・' + t.talent.n).join('、')}</b>` : ''}${cx.length ? `，<b>紅線交會 ${cx.length} 處</b>${sk.xc ? `（交會加成 ×${cx.length}：${sk.xc.d}）` : ''}` : ''}。${sk.shape === 'tap' && hits.length < sk.max ? '可以繼續點，' : ''}${saves.length ? `，<b>救回 ${saves.map((u) => u.name).join('、')}</b>` : ''}。滿意就按出招，不滿意按重畫。`);
  }
  else if (saves.length) tip(`這一筆會<b>救回 ${saves.map((u) => u.name).join('、')}</b>（${hero().saveHp ? '回滿生命' : '回一半生命'}）。按出招就救。`);
  else if (path.length > 1) tip(`這條線沒有碰到目標。可以按重畫再來，或按「${passText()}」${passText() === '往前衝' ? '沿著線跑過去，這手不出招' : '把這一手讓給下一位'}。`);
  else tip(`${hero().name}現在沒有能用的招，按「跳過這手」。`);
}

$('.redo').onclick = () => { if (!busy) clearPath(); };
if ($('.move')) $('.move').onclick = () => { if (busy || !heroes || flying || hero().moved) return; clearPath(); moving = !moving; updateUi(); };
$('.how').onclick = () => { if (busy || !heroes) return; clearPath(); startDemo(skill().shape); };
$('.go').onclick = () => (flying ? flying(null) : go());
// 玩法說明：按上面的「玩法」打開
let helpHtml = '';
const helpBtn = $('.helpbtn');
if (helpBtn) helpBtn.onclick = () => { if (busy) return; showBox(`<h2>玩法說明</h2>${helpHtml}<button class="btn primary wide info-ok">知道了</button>`); $('.box .info-ok').onclick = hideBox; };
function renderHelp() {
  helpHtml = `
  <p><b>不會畫？</b>按左下的「怎麼畫」，戰場上會用白色虛線示範這一招的畫法。</p>
  <p><b>看說明</b>：點一下戰場上的角色或敵人，會跳出生命、狀態（勢、冰霜、紅線、凍住…）、招式和裝備的說明。用連點招式時，點一下是選目標，要<b>長按</b>才看說明。</p>
  <p>三位神魔輪流上場，<b>每次只動一位</b>，輪到的神魔腳下有金色光圈。選他的一招，照那招的畫法在戰場上畫，畫完會預覽每個目標受到的效果，按出招才算數。</p>
  ${Object.keys(SHAPES).map((k) => `<p><b>${SHAPES[k]}</b>：${HOW[k]}</p>`).join('')}
  <p><b>移動</b>：射程不夠打不到？出招前先按「移動」，再點戰場上要去的地方，神魔會走過去（每次輪到只能移動一次），走完再畫招。</p>
  <p>墨水條用完就不能再畫。標「近身」的招式神魔會自己跑過去打，其他招式站在原地放出去。</p>
  <p><b>天賦</b>：線穿過隊友，會發動那位隊友的天賦。<b>紅線交會</b>：同一回合隊友畫過的線會留在地上（淡淡的虛線，換回合就清掉），你的線跟它交叉，交叉點會炸開，附近敵人各受 6 傷害，也會發動那條線主人的天賦。有些招式還有<b>交會加成</b>（寫在招式說明裡），每交會一處效果再加一份，一招最多算 3 處。</p>
  <p>神魔出招時會沿著你畫的線跑過去，最後停在線的終點，所以畫線也是在決定下一輪站哪裡。三位神魔各出一招之後，敵人才一起行動，會走到目標面前打。點一下敵人可以看他這一輪要打誰、打多少，可以先凍住、先打死，或用護盾擋。</p>
  ${heroes.map((u) => { const H = HEROES[u.id]; return H.skills.map((s) => `<p><b>${H.name}・${s.name}</b>（${SHAPES[s.shape]}${s.melee ? '・近身' : ''}${s.cd ? `，冷卻 ${s.cd} 輪` : ''}）：${s.desc}</p>`).join('') + `<p><b>${H.name}・被動・${H.passive.n}</b>：${H.passive.d}</p><p><b>${H.name}・天賦・${H.talent.n}</b>：${H.talent.d}</p>`; }).join('')}
  <p><b>靈魂</b>：神魔倒下會變成發藍光的靈魂，頭上寫還剩幾輪。其他隊友的線穿過靈魂（畫圈圈住也算），出招就救回來、回一半生命。<b>衝刺</b>會停在第一個敵人身上，靈魂要在那個敵人前面才救得到；直線、自由線、折線一路穿過去都算。倒數完沒人救就魂散，這一層不能再上場。會搶魂的敵人會去把靈魂抓走封印（靈魂下面會寫「有怪要來搶！」），2 輪內打倒他就放出來，沒打倒他會帶著靈魂逃走，那位神魔這一世都不能再上場。</p>
  <p><b>層間回血</b>：打完一層會休息一下，站著的神魔回復四分之一生命（至少 6）；這層倒下或魂散的神魔也會被拉回來，帶著四成生命上下一層（被封印的不會）。血不會自動補滿，岔路的營火、泉水、寶箱可以多回一些。</p>
  <p><b>因果債</b>：斬殺、吞掉這類直接把敵人帶走的招，每帶走一個欠 1 點債。債太多，追債人會找上門。</p>
  <p><b>精英、魔王</b>的特性寫在每層開場，也可以點他們看。典獄長每次行動都先甩出的鎖鏈會剪斷直線和自由線，畫圈不受影響。</p>
  <p><b>裝備</b>：每位神魔有兵器、衣甲、飾品、法寶各 1 格。每種裝備第一次拿到藍、紫、橘會點亮裝備圖鑑，每 10 格全隊傷害、墨水永久 +1%。神族只能用神器，魔族只能用邪物，專屬兵器只有本人能用。精英層打完可以從三件裡選一件，魔王層有機會掉專屬兵器（試玩版第 1 層也會掉一件）。裝備會改變線的畫法，名字上面的小方塊就是身上的裝備。</p>
  ${Object.values(GEAR).filter((it) => !it.base).sort((a, b) => b.tier - a.tier).map((it) => `<p><b style="color:${it.color}">${it.n}</b>（${it.rank}・${it.kind}・${SLOT[it.slot]}${it.own ? `・${HEROES[it.own].name}專屬` : ''}）：${it.d}</p>`).join('')}`;
}
window.__s = () => ({ run, heroes, foes, hits, path, chains, who, skillIdx, busy });
// 測試用：直接觸發倒下、敵人行動、出招
window.__rl = { fall, setIntent, enemyTurn, newRound, go, apply, freeSouls, soulHits, winFloor, setPath: (pts) => { path = pts; }, foes: () => foes };
requestAnimationFrame(render);
return { rollItem, regItem, baseOf, gearLoot, codexLight, codexBonus, codexLit, codexCells, BAG_MAX, EQ, TIER, HEROES, GROWTH, SKILL_LV, TALENT_LV, PICK_LV, FOES, AFFIX, withAffixes, GEAR, SLOT, SIDE, ALL_IDS, start, stop, canUse, gearBox, gearOffer, showBox, hideBox, artImg: (id, h) => artImg(id, h) };
})();
