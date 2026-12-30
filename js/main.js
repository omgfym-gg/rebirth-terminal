// 遊戲主流程：存檔、靈界（結算終端）、轉生櫃台、一世十層的一筆紅線、結算
'use strict';

// 第一版（格子戰鬥）的存檔格式不同，整合後開新存檔，舊的不轉
const SAVE_KEY = 'rebirth-terminal-save-v2';
const OLD_SAVE_KEY = 'rebirth-terminal-save-v1';
// 前作《靈魂結算終端》的存檔（同一個網域），用來決定這一款的開場
const META_KEY = 'soul_terminal_meta';
// 六種開場：依前作的結局。沒玩過前作的人走「解約」
const OPENINGS = {
  quit: { name: '解約・回到人間', from: '前作選了「解約」', gift: '沒有額外加成；第一次爬到第 7 層會想起自己的名字（記憶碎片 +8）。',
    lines: ['你忘了一切。', '只記得一個夢：一座塔，你一直往上爬。', '夢裡有人說，爬到第七層，你會想起自己的名字。'] },
  stay: { name: '留下・轉正', from: '前作選了「留下・轉正」', gift: '辦公室裡還有庫存：記憶碎片 +10。',
    lines: ['你的辦公室搬到了塔的中層。', '工單照常進來，咖啡照常是冷的。', '窗外有東西在敲玻璃。一下、兩下，越來越近。', '你決定下樓，從第一層重新爬上來，看看那是什麼。'] },
  flip: { name: '掀桌・叛逃', from: '前作選了「掀桌・叛逃」', gift: '跟死對頭一起逃出來的手感還在：所有招式傷害永久 +1。',
    lines: ['你和死對頭扯斷了工牌，帶著紅線逃出終端。', '董事會停了你們的補給。從現在起，你是叛逃者。', '唯一的出路在塔頂。'] },
  move: { name: '轉部門', from: '前作選了「轉部門」', gift: '你看過檔案室最後一頁：所有招式的墨水永久 +10%。',
    lines: ['新部門在結算塔的地下室。', '你在塔裡第一次看見的影子，和檔案室最後一頁那個沒乾的手印，一樣大。', '影子往上走了。你跟了上去。'] },
  wake: { name: '醒來', from: '前作選了「醒來」', gift: '兔子名片還在口袋裡：第一世全隊生命上限 +6。',
    lines: ['你在病床上醒來，又在這裡醒來。', '口袋裡有一張兔子的名片，背面畫著一個記號。', '塔門上刻著同一個記號。'] },
  fired: { name: '被資遣', from: '前作被資遣', gift: '你知道被打是什麼感覺：全隊生命永久 +3。',
    lines: ['你被資遣了，但你沒有消失。', '你醒來的時候，站在塔裡，身上掛著工單紀錄。你是「呆帳靈魂」，是被打的那一邊。', '一條紅線從天花板垂下來，纏上你的手腕，把你從怪物那一側拉了回來。', '月老的聲音：「這次換你往上爬。」'] },
};
const metaOpenings = () => {
  let m = null;
  try { m = JSON.parse(localStorage.getItem(META_KEY)); } catch (e) { /* 讀不到就當沒玩過 */ }
  if (!m) return [];
  const f = m.finales || {}, e = m.endings || {}, got = [];
  for (const k of ['stay', 'flip', 'move', 'wake', 'quit']) if (f[k]) got.push(k);
  if (Object.keys(e).some((k) => /laidoff|fired/.test(k) && e[k])) got.push('fired');
  return got;
};

const $ = (sel) => document.querySelector(sel);
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const shuffle = (a) => a.slice().sort(() => Math.random() - 0.5);
const { HEROES, GEAR } = Redline;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'onclick') node.addEventListener('click', v);
    else if (k === 'html') node.innerHTML = v;
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

// 終端越來越不對勁：轉生次數越多，越多字會閃爍、錯位（字本身不換掉，還是讀得懂）
function corrupt(text, level) {
  if (level <= 0) return text;
  const p = Math.min(0.15, level * 0.02);
  const out = document.createElement('span');
  for (const ch of text) {
    if (ch.trim() && Math.random() < p) out.append(el('span', { class: 'glitch', style: `animation-delay:-${randInt(0, 2000)}ms` }, ch));
    else out.append(ch);
  }
  return out;
}

const SHOP = [
  { id: 'hp',  name: '生命強化', desc: '所有神魔生命上限 +3',   cost: 6,  max: 5 },
  { id: 'dmg', name: '朱砂',     desc: '所有招式每一下傷害 +1', cost: 10, max: 3 },
  { id: 'ink', name: '墨水強化', desc: '所有招式的墨水 +10%',   cost: 12, max: 2 },
];

// 每位神魔各自的等級，永久保留、死了也不掉。升一級生命 +4（之後再加解鎖新招、被動二選一）
const LV_MAX = 30;
const needExp = (lv) => 10 + 5 * (lv - 1);
const TAGS = { now: '今世', shadow: '前世之影', crew: '派遣同事' };

const Game = {
  save: null,

  // ───────── 存檔 ─────────

  newSave() {
    const truths = Object.keys(TRUTHS);
    return {
      version: 2,
      truth: truths[randInt(0, truths.length - 1)],
      truthRevealed: false,
      nature: 0, debt: 0, fragments: 0,
      perm: { hp: 0, dmg: 0, ink: 0 },
      boons: { soulExtra: 0, parcel: false },
      history: [],
      lv: {},          // 神魔等級 { id: { lv, exp } }
      vault: [],       // 背包：拿到的裝備永久保留，轉生也帶著走
      items: {},       // 每一件裝備的實體 { uid: { b 原型, t 等級, lv, a 詞綴 } }
      mats: 0,         // 魂晶：拆裝備得到，拿來重洗詞綴、升階
      diffMax: 0,      // 解鎖到的塔深度（難度）：打穿第 10 層就開下一層
      codex: {},       // 裝備圖鑑：拿過的 { '原型:等級': 1 }
      eq: {},          // 誰身上穿什麼 { id: { weapon, armor, trinket, charm } }
      regulars: { zhang: { act: 0, choices: [] }, kai: { act: 0, choices: [] } },
      life: null,
      opening: 'quit', // 開場（依前作結局）
      tale: { clue: 0, seen: {} }, // 劇情變化：主線線索進度、看過哪些台詞（js/tale.js）
      ended: false,
    };
  },

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) this.save = JSON.parse(raw);
    } catch (e) { this.save = null; }
    if (this.save) Tale.ensure(this.save);
    this.regItems();
  },

  // 存檔裡的每件裝備登記進 GEAR（登記不了的就從背包、身上拿掉）
  regItems() {
    const s = this.save;
    if (!s) return;
    s.items = s.items || {};
    for (const [u, r] of Object.entries(s.items)) if (!Redline.regItem(u, r)) delete s.items[u];
    s.vault = (s.vault || []).filter((id) => GEAR[id]);
    for (const e of Object.values(s.eq || {})) for (const k in e) if (e[k] && !GEAR[e[k]]) e[k] = null;
    // 舊存檔：以前法寶一～三（charm、charm2、charm3）放的東西搬到它現在的部位，那格有東西就收回背包
    for (const e of Object.values(s.eq || {})) {
      const old = ['charm', 'charm2', 'charm3'].map((k) => e[k]).filter(Boolean);
      delete e.charm2; delete e.charm3; e.charm = null;
      for (const id of old) if (!e[GEAR[id].slot]) e[GEAR[id].slot] = id;
    }
    // 舊存檔沒有圖鑑：用手上已經有的裝備補點亮
    if (!s.codex) { s.codex = {}; for (const id of s.vault) Redline.codexLight(s.codex, id); }
  },

  persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { /* 無痕模式之類的情況，不存也能玩 */ }
  },

  get lifeNo() { return this.save.history.length + 1; },
  get glitch() { return this.save.history.length; },

  // 劇情用的情境：這一世（或剛結束那一世）是誰、哪一族、上一世怎麼死
  taleCtx(hero, form) {
    const s = this.save, h = s.history, last = h[h.length - 1], H = HEROES[hero], P = last && HEROES[last.hero];
    return {
      n: this.lifeNo, id: hero, H: H ? H.name : '', faith: H ? H.faith : '', form, opening: s.opening,
      last, P: P ? P.name : '', lastFaith: P ? P.faith : '', F: last ? last.floor : 0,
      died: !!last && last.outcome !== 'victory', D: last ? endFloor(last) : 0,
      debt: s.debt, nature: s.nature, best: Math.max(0, ...h.map((r) => r.floor || 0)),
    };
  },

  lvOf(id) { return this.save.lv[id] || { lv: 1, exp: 0 }; },
  // 這一世這條路給的神魔：本質偏得深的那條路多一位
  offered(form) { return this.save.offer.paths[form].slice(0, natureBonus(form, this.save.nature).picks); },
  maxHpFor(id, lv, mul = 1) {
    const s = this.save, L = s.life;
    return Math.round((HEROES[id].hp + 4 * (lv - 1) + s.perm.hp * 3 + ((L && L.bonusHp) || 0)) * mul);
  },
  // 加經驗，回傳升了幾級
  addExp(id, n) {
    const s = this.save, v = s.lv[id] = s.lv[id] || { lv: 1, exp: 0 };
    let ups = 0;
    v.exp += n;
    while (v.lv < LV_MAX && v.exp >= needExp(v.lv)) { v.exp -= needExp(v.lv); v.lv++; ups++; }
    if (v.lv >= LV_MAX) v.exp = 0;
    return ups;
  },
  eqOf(id) { return Object.values(this.save.eq[id] || {}).filter((g) => GEAR[g]); },

  // ───────── 畫面切換 ─────────

  show(id) {
    for (const s of document.querySelectorAll('.screen')) s.classList.toggle('active', s.id === id);
    document.body.classList.toggle('in-battle', id === 'battle');
    window.scrollTo(0, 0);
    // 背景音樂：戰鬥時一般關卡／魔王關各一首，其他畫面放首頁那首
    if (typeof Snd !== 'undefined') Snd.bgm(id === 'battle' ? this.battleMusic || 'floor' : 'title');
  },

  start() {
    this.load();
    // 離開：自動存檔，回來時這一層重打
    $('#battle .leave').onclick = () => this.ask('離開這一層？', '會自動存檔。回來時這一層從頭重打（還是同一批敵人），這一層打到一半的進度不會留著。', '離開', () => { Redline.stop(); this.showTitle(); }, '繼續打');
    this.showTitle();
  },

  // 確認視窗：不用瀏覽器的 confirm（有些手機會直接當成取消）
  ask(title, text, yes, onYes, no = '取消') {
    Redline.showBox(`<h2>${title}</h2><p>${text}</p><div class="box-foot"><button class="btn primary wide ask-yes">${yes}</button><button class="btn wide ask-no">${no}</button></div>`);
    $('.box .ask-yes').onclick = () => { Redline.hideBox(); onYes(); };
    $('.box .ask-no').onclick = () => Redline.hideBox();
  },

  showTitle() {
    const box = $('#title .menu');
    box.innerHTML = '';
    const hasSave = this.save && !this.save.ended;
    if (hasSave) {
      box.append(el('button', { class: 'btn primary', onclick: () => this.resume() }, `繼續（第 ${this.lifeNo} 世）`));
    }
    box.append(el('button', { class: 'btn' + (hasSave ? '' : ' primary'), onclick: () => this.confirmNew() }, '新的靈魂'));
    box.append(el('button', { class: 'btn', onclick: () => Tutorial.book() }, hasSave ? '新手教學' : '先看新手教學'));
    let old = false;
    try { old = !hasSave && !!localStorage.getItem(OLD_SAVE_KEY); } catch (e) { /* 讀不到就當沒有 */ }
    if (old) box.append(el('p', { class: 'muted small-note' }, '戰鬥改成一筆紅線了，舊版的存檔沒辦法接著玩，請開一個新的靈魂。'));
    drawTerminalBanner($('#title canvas'), 0);
    this.show('title');
  },

  confirmNew(hasSave) {
    // 不用瀏覽器的 confirm（有些地方會直接當成取消）
    // 有存檔（包括已經看過結局的）：新的靈魂只重開「這一世」，永久進度全部留著；真的要從零開始，另外一個按鈕、逐項列出會刪什麼
    const s = this.save;
    if (s && hasSave !== false) {
      const L = s.life, alive = L && L.alive;
      const keep = this.permSummary();
      return this.story([
        alive ? `新的靈魂：放棄進行中的第 ${this.lifeNo} 世（${HEROES[L.hero] ? HEROES[L.hero].name : ''}，第 ${L.floor} 層），回轉生櫃台重新選。這一世不結算、不算進前世，重開後仍是第 ${this.lifeNo} 世。`
          : `新的靈魂：回轉生櫃台重新選第 ${this.lifeNo} 世。`,
        '以下全部保留，不會刪：\n' + keep.map((t) => '・' + t).join('\n'),
      ], null, { speaker: '終端', choices: [
        { label: '確定，重開這一世', cls: 'primary', action: () => this.restartLife() },
        { label: '全部清除，從零開始…', cls: 'danger', action: () => this.confirmWipe() },
        { label: '取消', action: () => this.showTitle() },
      ] });
    }
    const got = metaOpenings();
    if (got.length > 1) return this.story(['終端讀到了你在「靈魂結算終端」留下的紀錄。', '你上一次是怎麼離開那裡的？'], null, { speaker: '終端', choices:
      got.map((k) => ({ label: OPENINGS[k].name, action: () => this.startOpening(k) })) });
    this.startOpening(got[0] || 'quit');
  },

  // 會保留／會刪掉的永久進度，一項一項列出來（數字照存檔）
  permSummary() {
    const s = this.save, R = Redline;
    const lvN = Object.keys(s.lv || {}).filter((id) => HEROES[id]).length;
    const shop = (s.perm.hp || 0) + (s.perm.dmg || 0) + (s.perm.ink || 0);
    return [
      `背包 ${(s.vault || []).length}/${R.BAG_MAX} 件裝備（含身上穿的）`,
      `裝備圖鑑 ${R.codexLit(s.codex || {})}/${R.codexCells().length}`,
      `魂晶 ${s.mats || 0}`,
      `已經歷 ${s.history.length} 世（前世之影）`,
      `因果債 ${s.debt}`,
      `記憶碎片 ${s.fragments}`,
      `${lvN} 位神魔的等級`,
      `靈魂商店強化 ${shop} 級`,
      `塔的深度 ${s.diffMax || 0}`,
      '劇情、常客與主線線索進度',
    ];
  },

  // 只重開這一世：丟掉進行中的這一世，其他全部留著，直接回轉生櫃台（櫃台這世抽到的人不變）
  restartLife() {
    const s = this.save;
    s.life = null;
    s.ended = false;
    this.persist();
    this.showRebirth();
  },

  confirmWipe() {
    this.story([
      '全部清除會把這個靈魂的存檔整個刪掉，刪了就回不來。會刪掉：\n' + this.permSummary().map((t) => '・' + t).join('\n'),
      '（新手教學看過的記錄不會刪。）',
    ], null, { speaker: '終端・警告', choices: [
      { label: '確定全部刪除，從零開始', cls: 'danger', action: () => this.confirmNew(false) },
      { label: '取消，回去', action: () => this.confirmNew() },
    ] });
  },

  startOpening(key) {
    const O = OPENINGS[key];
    this.save = this.newSave();
    const s = this.save;
    s.opening = key;
    if (key === 'stay') s.fragments += 10;
    if (key === 'flip') s.perm.dmg += 1;
    if (key === 'move') s.perm.ink += 1;
    if (key === 'wake') s.boons.soulExtra = 1;
    if (key === 'fired') s.perm.hp += 1;
    this.persist();
    this.story([
      ...O.lines,
      `（${key === 'quit' && !metaOpenings().length ? '沒有前作紀錄，預設開場' : O.from}。${O.gift.replace(/。$/, '')}）`,
    ], () => this.intro(), { speaker: `序章・${O.name}`, sprite: null });
  },

  intro() {
    this.story([
      '你的生命體徵已歸零。',
      '這裡是「靈魂結算終端」。不過，董事會的名冊上已經沒有你了。',
      '沒有補給的靈魂，只能往結算塔上爬。',
      '一隻穿紅西裝的兔子在你手腕上繫了一條紅線：「我是人資月老。死了也沒關係，線會把你拉回來。」',
      '塔裡守樓層的，是被資遣的前輩，大家叫他們「呆帳靈魂」。打倒他們會掉出記憶碎片。',
      '你死過的每一世，都會變成「前世之影」陪你上場。',
      '塔頂有你簽過的那份合約。拿回來，才能真正解約。',
      '請選擇升仙、入魔，或者繼續為人。',
    ], () => this.showRebirth(), { speaker: '終端廣播', sprite: null });
  },

  resume() {
    const s = this.save;
    if (s.life && s.life.alive && s.life.pend) this.continueFloor();
    else if (s.life && s.life.alive) this.fight();
    else this.showTerminal();
  },

  // ───────── 對話／劇情畫面 ─────────

  // lines：一行一行顯示；choices：最後出現的選項
  story(lines, done, { speaker = '', sprite = null, choices = null, glitch = 0 } = {}) {
    const box = $('#story');
    const textBox = box.querySelector('.story-text');
    const btns = box.querySelector('.story-buttons');
    const portrait = box.querySelector('canvas');
    box.querySelector('.speaker').textContent = speaker;
    portrait.style.display = sprite ? 'block' : 'none';
    if (sprite) drawPortrait(portrait, sprite, 7);
    textBox.innerHTML = '';
    btns.innerHTML = '';
    this.show('story');
    let i = 0;
    const next = () => {
      if (i < lines.length) {
        textBox.append(el('p', { class: 'line' }, corrupt(tidy(lines[i]), glitch)));
        textBox.scrollTop = textBox.scrollHeight;
        i++;
      }
      btns.innerHTML = '';
      if (i < lines.length) {
        btns.append(el('div', { class: 'row2' },
          el('button', { class: 'btn', onclick: next }, '▼ 下一句'),
          el('button', { class: 'btn', onclick: () => { while (i < lines.length) next(); } }, '跳過對話')));
      } else if (choices) {
        for (const c of choices) btns.append(el('button', { class: 'btn' + (c.cls ? ' ' + c.cls : ''), onclick: () => c.action() }, c.label));
      } else {
        btns.append(el('button', { class: 'btn primary', onclick: done }, '繼續'));
      }
    };
    next();
  },

  // ───────── 轉生櫃台 ─────────

  // 前世之影：死過的每一世都能帶上場，停在死前的等級，穿著背包裡給他的裝備（同一位神魔只算最近那一世）
  // side：這一世走的路限定的陣營（入魔只帶魔族、升仙只帶神族，為人不限）
  shadowOptions(except, side) {
    const seen = new Set(), out = [];
    for (const h of [...this.save.history].reverse()) {
      if (!HEROES[h.hero] || h.hero === except || seen.has(h.hero) || (side && HEROES[h.hero].faith !== side)) continue;
      seen.add(h.hero);
      out.push({ id: h.hero, level: h.level, gear: this.eqOf(h.hero), life: h.life });
    }
    return out;
  },

  showRebirth() {
    const s = this.save;
    const pick = { form: null, hero: null, shadows: [] };
    // 每一世只抽一次：每條路隨機三位神魔、派遣同事的順序，存進存檔，重新整理不會重抽
    if (!s.offer || s.offer.life !== this.lifeNo) {
      const draw = (side) => shuffle(Redline.ALL_IDS.filter((id) => !side || HEROES[id].faith === side)).slice(0, 4);
      s.offer = { life: this.lifeNo, paths: {}, crew: shuffle(Redline.ALL_IDS) };
      for (const id of PATH_ORDER) s.offer.paths[id] = draw(FORMS[id].side);
      this.persist();
    }
    const root = $('#rebirth .content');

    // 這一世的隊伍：今世＋兩位前世之影；前世不夠就由終端派遣同事補上
    const party = () => {
      if (!pick.hero) return [];
      const opts = this.shadowOptions(pick.hero, FORMS[pick.form].side);
      const shadows = opts.length <= 2 ? opts : pick.shadows.map((i) => opts[i]).filter(Boolean);
      const out = [{ id: pick.hero, tag: TAGS.now }, ...shadows.map((o) => ({ id: o.id, tag: TAGS.shadow, level: o.level, gear: this.eqOf(o.id), life: o.life }))];
      // 派遣同事也照這一世走的路派：入魔只派魔族、升仙只派神族
      const side = FORMS[pick.form].side;
      if (opts.length <= 2) for (const id of s.offer.crew) { if (out.length >= 3) break; if ((!side || HEROES[id].faith === side) && !out.some((p) => p.id === id)) out.push({ id, tag: TAGS.crew }); }
      return out;
    };

    const render = () => {
      root.innerHTML = '';
      root.append(el('h2', {}, `第 ${this.lifeNo} 世・轉生櫃台`));
      root.append(natureBar(s.nature));
      root.append(el('p', { class: 'muted' }, `因果債：${s.debt}${s.debt >= 10 ? '（追債人會在第 4、7 層等你）' : s.debt >= 5 ? '（追債人會在第 4 層等你）' : ''}`));
      root.append(el('p', { class: 'muted small-note' }, '靈魂本質看你做過的好事和壞事：偏混沌超過 20 不能升仙，偏秩序超過 20 不能入魔。'));

      root.append(el('h3', {}, '① 升仙・入魔・為人'));
      const forms = el('div', { class: 'cards' });
      for (const id of PATH_ORDER) {
        const f = FORMS[id];
        const ok = f.allowed(s.nature);
        forms.append(el('button', { class: 'card' + (pick.form === id ? ' selected' : '') + (ok ? '' : ' locked'), onclick: () => {
          if (!ok) return;
          // 換路的時候，原本選的神魔如果不在這條路上就清掉
          if (pick.hero && !this.offered(id).includes(pick.hero)) { pick.hero = null; pick.shadows = []; }
          if (pick.form !== id) pick.shadows = []; // 能帶的前世之影跟著路變
          pick.form = id; render();
        } },
          spriteImg(f.sprite),
          el('b', {}, f.path),
          el('small', {}, f.pathDesc),
          el('small', { class: 'muted' }, ok ? f.innate : f.lockText),
          ok && natureBonus(id, s.nature).text ? el('small', { class: 'bonus' }, natureBonus(id, s.nature).text) : ''));
      }
      root.append(forms);
      if (PATH_ORDER.some((id) => !FORMS[id].allowed(s.nature))) Tutorial.tip('locked');
      if (s.nature) Tutorial.tip('nature');
      if (s.debt) Tutorial.tip('debt');

      root.append(el('h3', {}, '② 今世的你'));
      if (!pick.form) root.append(el('p', { class: 'muted' }, '先選升仙、入魔或為人。'));
      else {
        root.append(el('p', { class: 'muted' }, `這一世櫃台隨機給你${this.offered(pick.form).length === 4 ? '四' : '三'}位，請選擇一位。等級跟著每位神魔永久保留。`));
        const box = el('div', { class: 'cards two' });
        for (const id of this.offered(pick.form)) {
          box.append(el('button', { class: 'card job' + (pick.hero === id ? ' selected' : ''), onclick: () => { pick.hero = id; pick.shadows = []; render(); } },
            ...heroCard(id, this.lvOf(id).lv)));
        }
        root.append(box);
      }

      const p = party();
      if (pick.hero) {
        root.append(el('h3', {}, '③ 隊友'));
        const opts = this.shadowOptions(pick.hero, FORMS[pick.form].side);
        if (opts.length > 2) {
          root.append(el('p', { class: 'muted' }, `從前世裡挑兩位，當「前世之影」陪你上場（已選 ${pick.shadows.length}/2）。他們停在死前的等級，穿背包裡給他們的裝備。`));
          const box = el('div', { class: 'cards two' });
          opts.forEach((o, i) => {
            const on = pick.shadows.includes(i);
            box.append(el('button', { class: 'card job' + (on ? ' selected' : ''), onclick: () => {
              if (on) pick.shadows = pick.shadows.filter((x) => x !== i); else if (pick.shadows.length < 2) pick.shadows.push(i);
              render();
            } }, ...shadowCard(o)));
          });
          root.append(box);
        } else {
          root.append(el('p', { class: 'muted' }, opts.length ? '你的前世都會以「前世之影」上場；人數不夠的，由終端派遣同事補上。' : '你還沒有前世。終端派了兩位同事來幫你。'));
          for (const m of p.slice(1)) root.append(el('div', { class: 'card job' }, ...(m.tag === TAGS.shadow ? shadowCard(m) : shadowCard({ id: m.id, level: this.lvOf(m.id).lv, gear: this.eqOf(m.id) }, TAGS.crew))));
        }
        root.append(el('p', { class: 'muted small-note' }, `出手順序：${p.map((m) => `${HEROES[m.id].name}（${m.tag}）`).join(' → ')}`));
      }

      if (s.diffMax) {
        if (pick.diff == null) pick.diff = s.diffMax;
        root.append(el('h3', {}, '④ 塔的深度'));
        root.append(el('p', { class: 'muted' }, '越深，敵人越強、詞綴越多，掉的裝備等級和數值也越好。打穿第 10 層會再開更深一層。'));
        const dv = el('div', { class: 'cards two' });
        for (let k = 0; k <= s.diffMax; k++) dv.append(el('button', { class: 'card' + (pick.diff === k ? ' selected' : ''), onclick: () => { pick.diff = k; render(); } },
          el('b', {}, `深度 ${k + 1}`), el('small', { class: 'muted' }, k ? `敵人強 ${30 * k}%，好裝備更常掉${k >= 2 ? '，每層多掉 1 件' : ''}` : '一般')));
        root.append(dv);
      }
      const ready = pick.form && pick.hero && p.length === 3;
      root.append(el('button', { class: 'btn primary wide', disabled: ready ? null : 'disabled', onclick: () => this.beginLife(pick.form, p, pick.diff || 0) }, '轉生，出發爬塔'));
      Tutorial.tip('rebirth');
    };
    render();
    this.show('rebirth');
  },

  beginLife(form, party, diff = 0) {
    if (typeof Snd !== 'undefined') Snd.sfx('rebirth');
    const s = this.save;
    const hero = party[0].id;
    const lines = [];
    // 阿凱的包裹：今世的神魔先升一級
    if (s.boons.parcel) {
      s.boons.parcel = false;
      const v = s.lv[hero] = s.lv[hero] || { lv: 1, exp: 0 };
      if (v.lv < LV_MAX) { v.lv++; lines.push(`阿凱送來的包裹裡裝著一份經驗。${HEROES[hero].name}升到 Lv.${v.lv}。`); }
    }
    const nb = natureBonus(form, s.nature);
    if (nb.text) lines.push(`靈魂本質的加成：${nb.text}。`);
    // 因果債太多，追債人會在第 4 層（債 10 以上還有第 7 層）等你
    const debtFloors = s.debt >= 10 ? [4, 7] : s.debt >= 5 ? [4] : [];
    if (debtFloors.length) lines.push(`你的因果債已經 ${s.debt} 點了。有人拿著帳本，在第 ${debtFloors.join('、')} 層等你。`);
    s.life = {
      form, hero, party, diff, floor: 0, kills: 0, hp: {}, maxHp: {}, sealed: [], debtFloors, dmgMul: nb.dmgMul || 1,
      up: { dmg: s.perm.dmg, ink: 1 + 0.1 * s.perm.ink },
      bonusHp: s.boons.soulExtra ? 6 : 0, alive: true,
    };
    if (s.boons.soulExtra) lines.push('張醫師縫的那一針還在。這一世全隊生命上限 +6。');
    s.boons.soulExtra = 0;
    for (const m of party) {
      const lv = m.tag === TAGS.shadow ? m.level : this.lvOf(m.id).lv;
      s.life.maxHp[m.id] = s.life.hp[m.id] = this.maxHpFor(m.id, lv, m.tag === TAGS.now ? nb.hpMul || FORMS[form].hpMul : 1);
    }
    this.persist();
    const H = HEROES[hero];
    this.story([
      form === 'angel' ? `你升仙成為神使，擔任${H.name}。` : form === 'demon' ? `你入魔成為惡魔，擔任${H.name}。` : `你轉生為人，信仰${H.name}。`,
      ORIGINS[hero] ? `${H.name}：${ORIGINS[hero][1]}` : `${H.name}・${H.role}`,
      ...party.slice(1).map((m) => m.tag === TAGS.shadow ? `第 ${m.life} 世的你，${HEROES[m.id].name}的影子，站到了你身後。` : `終端派來的同事${HEROES[m.id].name}朝你點點頭。`),
      ...lines,
      ...Tale.counter(s, this.taleCtx(hero, form)),
      `眼前是結算塔。這一世爬十層：第 5 層有樓層主管，第 10 層有魔王，第 3、6、9 層有精英。`,
    ], () => this.fight(), { speaker: '月老・轉生櫃台', sprite: FORMS[form].sprite });
  },

  // ───────── 爬塔：一層一場一筆紅線 ─────────

  // 出戰的三位：都穿背包裡的裝備（裝備永久保留）
  battleParty() {
    const L = this.save.life;
    return L.party.filter((m) => !(L.sealed || []).includes(m.id)).map((m) => ({ id: m.id, tag: m.tag, hp: L.hp[m.id], maxHp: L.maxHp[m.id], gear: this.eqOf(m.id), res: (L.res || {})[m.id] || 0, dmgMul: (m.tag === TAGS.now ? L.dmgMul || 1 : 1) * (1 + Redline.codexBonus(this.save.codex || {})), lv: m.tag === TAGS.shadow ? m.level : this.lvOf(m.id).lv, picks: this.lvOf(m.id).pick }));
  },

  floorFoes(f) {
    const kind = floorKind(f);
    // 越深層，一般敵人的種類越多
    const pool = ['zombie', 'wisp', 'shade', 'jinmenken', ...(f >= 2 ? ['mizuki', 'gaki'] : []), ...(f >= 4 ? ['husk', 'printer', 'diaoxigui', 'amanojaku'] : []), ...(f >= 7 ? ['mirror', 'jerseydevil'] : [])];
    const one = (a) => a[randInt(0, a.length - 1)];
    const some = (n) => Array.from({ length: n }, () => one(pool));
    // 人數：越深層越多，之後的每一世再多一隻（最多 6 隻）；詞綴：第 2 層起掛在一般敵人身上，越深越多
    const more = Math.min(2, this.lifeNo - 1), cap = (a) => a.slice(0, 6);
    const d = this.save.life.diff || 0;
    const tags = (a) => Redline.withAffixes(cap(a), (f < 3 && !d ? 0 : (f >= 8 ? 3 : f >= 5 ? 2 : 1)) + Math.min(2, this.lifeNo - 1) + d);
    if (kind === 'boss') return tags(f >= 10 ? [this.remnant(one(['wardenX', 'dullahan', 'wendigo'])), ...some(3 + more)] : [one(['judge', 'guhuoniao']), 'wisp', ...some(2 + more)]);
    if (kind === 'elite') return tags([one(f === 3 ? ['warden', 'lintoujie', 'tengu'] : ['warden', 'hunter', 'lintoujie', 'tengu', 'mothman']), ...some((f === 3 ? 2 : 3) + more)]);
    return tags(f === 1 ? ['zombie', 'wisp', 'jinmenken', ...some(more)] : some((f >= 7 ? 5 : f === 2 ? 3 : 4) + more));
  },

  // 第 10 層魔王：被第三勢力改造過的前任神魔殘骸。借一位不在隊上的神魔的樣子，招式沿用原本三種魔王之一
  // pick：重新整理後照存檔重建同一位殘骸（{ id, base }）
  remnant(base, pick) {
    const inParty = this.save.life.party.map((m) => m.id);
    const ids = Object.keys(HEROES).filter((id) => !inParty.includes(id) && ART[id]);
    if (pick && HEROES[pick.id] && Redline.FOES[pick.base]) { base = pick.base; ids.length = 0; ids.push(pick.id); }
    if (!ids.length) return base;
    const id = ids[randInt(0, ids.length - 1)], key = 'remnant_' + id, B = Redline.FOES[base];
    this.save.life.remnantPick = { id, base };
    Redline.FOES[key] = { ...B, name: `前任${HEROES[id].name}・殘骸`, heroArt: id, remnant: true, record: 'remnant', faceL: false,
      d: `魔王。被第三勢力改造過的前任${HEROES[id].name}，只剩殘骸還在守這一層。` + B.d.replace(/^魔王。/, '').replace('無頭騎士，頭顱飄在別的地方', '頭被拆了下來，飄在別的地方').replace('永遠飢餓的雪原巨怪。', '被改造成永遠飢餓的樣子。') };
    return key;
  },

  fight() {
    const s = this.save, L = s.life;
    // 測試用：網址加 ?ex，出戰的人一開始就拿著自己的專屬兵器
    if (/[?&]ex\b/.test(location.search)) for (const m of L.party) {
      const id = 'ex_' + m.id;
      if (!GEAR[id]) continue;
      if (!s.vault.some((g) => Redline.baseOf(g) === id)) s.vault.push(id);
      s.eq[m.id] = s.eq[m.id] || {}; s.eq[m.id].weapon = id;
    }
    const f = L.floor + 1, kind = floorKind(f);
    // 中途離開再回來：同一層重打，敵人照進層時抽到的那一批（存在 L.foes，舊存檔沒有就現抽一次再存）
    const debtor = (L.debtFloors || []).includes(f);
    let foes = L.foes && L.foes.f === f && Array.isArray(L.foes.keys) ? L.foes.keys.slice() : null;
    if (foes) {
      const rk = foes.find((k) => /^remnant_/.test(k));
      if (rk && !Redline.FOES[rk.split('+')[0]]) { const p = L.foes.rem || { id: rk.split('+')[0].slice(8), base: 'wardenX' }; this.remnant(p.base, p); }
      if (!foes.every((k) => Redline.FOES[k.split('+')[0]])) foes = null;
    }
    if (!foes) {
      delete L.remnantPick;
      foes = debtor ? ['debtor', ...this.floorFoes(f).slice(0, 3)] : this.floorFoes(f);
      L.foes = { f, keys: foes.slice(), rem: L.remnantPick };
      delete L.remnantPick;
      this.persist();
    }
    this.floorKeys = foes;
    this.battleMusic = kind === 'boss' || debtor ? 'boss' : 'floor';
    this.show('battle');
    Redline.start({
      floor: f,
      title: `第 ${f} 層${debtor ? '・追債人' : kind === 'boss' ? (f >= LIFE_FLOORS ? '・魔王' : '・樓層主管') : kind === 'elite' ? '・精英' : ''}`,
      note: `<p class="muted">第 ${this.lifeNo} 世・一世共 ${LIFE_FLOORS} 層${L.diff ? `・塔的深度 ${L.diff + 1}` : ''}</p>${debtor ? `<p>你的因果債 ${s.debt} 點，追債人找上門了。打倒他，債 -5，還會掉一件裝備。</p>` : ''}`,
      foes, atkMul: EARLY_ATK[f] || 1, scale: (1 + 0.13 * (f - 1) + 0.12 * (this.lifeNo - 1)) * (1 + 0.3 * (L.diff || 0)), up: { ...L.up, ink: L.up.ink * (1 + Redline.codexBonus(s.codex || {})) }, debt: s.debt,
      party: this.battleParty(),
      gearButton: () => Redline.gearBox(this.gearStore(), () => this.fight(), '開始'),
      onEnd: (r) => this.afterFloor(f, r),
    });
  },

  gearStore() {
    const s = this.save, L = s.life;
    return { note: '裝備永久保留，轉生也帶著走。', bag: s.vault, eq: s.eq, heroes: L.party.map((m) => m.id), anyKind: (hid) => L.form === 'human' && hid === L.hero, save: () => this.persist(),
      toss: (id) => { s.vault.splice(s.vault.indexOf(id), 1); delete s.items[id]; },
      codex: s.codex,
      craft: { mats: () => s.mats || 0, add: (n) => { s.mats = Math.max(0, (s.mats || 0) + n); }, rec: (id) => s.items[id], set: (id, r) => { s.items[id] = r; } } };
  },

  afterFloor(f, r) {
    const s = this.save, L = s.life;
    L.kills += r.kills;
    const karma = [];
    // 直接帶走敵人：欠因果債，靈魂偏向混沌
    if (r.executes) { s.debt += r.executes; s.nature = clampNature(s.nature + r.executes); karma.push(`直接帶走了 ${r.executes} 個敵人：因果債 +${r.executes}，靈魂偏向混沌。`); }
    if (!r.win) {
      this.persist();
      for (const id in L.hp) L.hp[id] = 0;
      return this.die('faded', `第 ${f} 層`);
    }
    Object.assign(L.hp, r.hp);
    // 被封印的這一世都不能再上場
    for (const id of r.sealed || []) if (!L.sealed.includes(id)) { L.sealed.push(id); karma.push(`${HEROES[id].name}的靈魂被封印了，這一世不能再上場。`); }
    // 身上穿著邪物過一層，因果債 +1
    if (this.battleParty().some((m) => m.gear.some((g) => GEAR[g].kind === '邪物'))) { s.debt += 1; karma.push('隊上有人穿著邪物：因果債 +1。'); }
    if (r.debtorKilled) { s.debt = Math.max(0, s.debt - 5); karma.push('追債人倒下了，帳本燒掉了一半：因果債 -5。'); }
    // 元寶、飽足這類資源一整世累積，到下一層還在
    L.res = Object.assign(L.res || {}, r.res);
    L.floor = f;
    const lines = [`第 ${f} 層　突破！（擊倒 ${r.kills}、經驗 ${r.exp}）`, ...karma];
    // 層間休息：把誰回了多少寫出來，倒下的特別註明是被拉回來的
    if (f < LIFE_FLOORS && (r.rest || []).length) lines.push('層間休息：站著的回四分之一生命，倒下的被拉回來、帶四成生命上樓。' + r.rest.map((x) => `${x.name} ${x.down ? '倒下→' : `${x.from}→`}${x.to}/${x.max}`).join('、'));
    // 打穿最深的那一層塔：開下一個深度（敵人更強、掉寶更好）
    if (f >= LIFE_FLOORS && (L.diff || 0) >= (s.diffMax || 0)) { s.diffMax = (L.diff || 0) + 1; lines.push(`結算塔更深處的門打開了：下一世可以挑戰深度 ${s.diffMax + 1}（敵人更強，掉寶更好）。`); }
    const rec = this.debtRecord();
    if (rec) lines.push(rec);
    // 塔裡的見聞：依今世是誰、哪一族、前作開場挑一句；第 5、10 層換成主管、殘骸倒下的樣子
    const tc = { ...this.taleCtx(L.hero, L.form), F: f };
    if (f === 5) { const t = Tale.manager(s, tc); if (t) lines.push(t); }
    else if (f < LIFE_FLOORS && floorKind(f) === 'normal' && Math.random() < 0.7) { const t = Tale.sight(s, tc); if (t) lines.push(t); }
    // 解約開場：第一次爬到第 7 層想起名字
    if (s.opening === 'quit' && f === 7 && !s.nameBack) { s.nameBack = true; s.fragments += 8; lines.push('第七層。你突然想起了自己的名字，還有簽合約那天的天氣。（記憶碎片 +8）'); }
    // 經驗給今世和派遣同事；前世之影停在死前的等級
    for (const m of L.party) {
      if (m.tag === TAGS.shadow) continue;
      const ups = this.addExp(m.id, r.exp);
      if (!ups) continue;
      L.maxHp[m.id] += 4 * ups; L.hp[m.id] += 4 * ups;
      const lv = this.lvOf(m.id).lv;
      lines.push(`${HEROES[m.id].name}升到 Lv.${lv}（生命上限 +${4 * ups}）。`);
      for (let l = lv - ups + 1; l <= lv; l++) {
        const i = Redline.SKILL_LV.indexOf(l);
        if (i > 0) lines.push(`${HEROES[m.id].name}學會新招「${HEROES[m.id].skills[i].name}」。`);
        if (l === Redline.TALENT_LV) lines.push(`${HEROES[m.id].name}的天賦「${HEROES[m.id].talent.n}」解鎖了。`);
      }
    }
    // 打完這層到下一層之間（強化、掉落、岔路）先記進存檔：中途重新整理，回來會從停下的地方接著走，不會跳過
    const kind = floorKind(f);
    L.pend = { f, kind: kind === 'normal' && r.debtorKilled ? 'elite' : kind, lines };
    this.persist();
    this.continueFloor();
  },

  continueFloor() {
    const s = this.save, L = s.life, P = L.pend, f = P.f;
    const next = () => {
      Redline.hideBox();
      if (f >= LIFE_FLOORS) {
        const tc = { ...this.taleCtx(L.hero, L.form), F: f };
        const rk = (this.floorKeys || []).find((k) => /^remnant_/.test(k)), R = rk && HEROES[rk.slice(8)];
        const end = Tale.remnant(s, { ...tc, R: R ? R.name : '', sameFaith: R && R.faith === HEROES[L.hero].faith }) || '殘骸散成了灰。往上的樓梯被紅線封住，這一世只能爬到這裡。';
        return this.story([...P.lines, end], () => this.victory(), { speaker: '結算塔' });
      }
      // 下一層之前的岔路：隨機兩條選一條（抽好就存起來，重新整理不會重抽）
      if (!P.events) { P.events = shuffle(Object.keys(EVENTS)).slice(0, 2); this.persist(); }
      this.story([...P.lines, '往上的樓梯分成了兩條路。'], null, { speaker: '結算塔', choices: P.events.map((k) => ({ label: `${EVENTS[k].name}：${EVENTS[k].desc}`, action: () => this.runEvent(k) })) });
    };
    // 刷寶：每一層都會掉裝備
    const go = () => (P.looted ? next() : this.drop(P.kind, () => { P.looted = true; this.persist(); next(); }));
    this.pickPerks(go);
  },

  // 從這層打倒的呆帳靈魂身上撿一份工單紀錄
  debtRecord() {
    const keys = shuffle((this.floorKeys || []).map((k) => k.split('+')[0]));
    for (const k of keys) {
      const F = Redline.FOES[k], list = DEBT_RECORDS[(F && F.record) || k];
      if (!list) continue;
      const t = list[randInt(0, list.length - 1)].replace('{name}', F.heroArt ? HEROES[F.heroArt].name : '');
      return `撿到${F.name}的工單紀錄：「${t}」`;
    }
    return '';
  },

  // Lv3、6、8 的強化二選一：隊上還沒選的一個一個補選（前世之影不能升級，不用選）
  pickPerks(done) {
    const s = this.save, L = s.life;
    for (const m of L.party) {
      if (m.tag === TAGS.shadow || (L.sealed || []).includes(m.id) || !Redline.GROWTH[m.id]) continue;
      const v = s.lv[m.id]; if (!v) continue;
      const l = Redline.PICK_LV.find((x) => v.lv >= x && (v.pick || {})[x] == null);
      if (!l) continue;
      const H = HEROES[m.id], two = Redline.GROWTH[m.id][l];
      Redline.showBox(`<h2 style="color:${H.color}">${H.name} Lv.${l} 強化</h2><p class="muted">二選一，選了就永久生效。</p>
        ${two.map((p, i) => `<button class="btn wide perk" data-i="${i}" style="text-align:left;margin-top:8px"><b>${p.n}</b><br><span class="muted">${p.d}</span></button>`).join('')}`);
      for (const b of document.querySelectorAll('.box .perk')) b.onclick = () => { v.pick = { ...(v.pick || {}), [l]: +b.dataset.i }; this.persist(); this.pickPerks(done); };
      return;
    }
    done();
  },

  // 刷寶掉落：每層都掉，全部收進背包。一般 1～2 件、精英 3 件、魔王 4 件（再加專屬兵器）
  // 只掉今世穿得了的（神族掉神器、魔族掉邪物，為人兩種都掉）。每件先抽等級（白 → 橘），
  // 再從原型等級不超過它的裝備裡挑一種（軒轅劍這種原型只會以橘裝掉出來），詞綴隨機
  drop(kind, next) {
    const s = this.save, L = s.life, f = L.floor;
    const title = kind === 'boss' ? '魔王掉落' : kind === 'elite' ? '精英掉落' : '戰利品';
    // 掉落已經收進背包、只是畫面被重新整理掉了：同一批再秀一次，不會重抽也不會重複入帳
    if (L.pend && L.pend.drop) return Redline.gearLoot(this.gearStore(), L.pend.drop.filter((id) => GEAR[id] && s.vault.includes(id)), title, next, false);
    const bases = Object.keys(GEAR).filter((id) => !GEAR[id].own && !GEAR[id].base && Redline.canUse(L.hero, id, L.form === 'human'));
    // 塔越深，好東西越多：每深一層，高等級的權重放大
    const d = L.diff || 0;
    const weights = (kind === 'boss' ? (f >= 10 ? [0, 5, 30, 40, 25] : [0, 15, 40, 32, 13]) : kind === 'elite' ? [10, 30, 35, 20, 5] : f >= 6 ? [30, 35, 22, 10, 3] : [50, 32, 13, 4, 1]).map((w, t) => w * (1 + 0.35 * d) ** t);
    const sum = weights.reduce((a, b) => a + b, 0); for (let t = 0; t < 5; t++) weights[t] *= 100 / sum;
    const roll = () => { let r = Math.random() * 100; for (let t = 0; t < 5; t++) if ((r -= weights[t]) < 0) return t; return 0; };
    const lv = f + 2 * (this.lifeNo - 1) + 3 * d;
    const make = (b, t) => { const { uid, rec } = Redline.rollItem(b, t, lv); s.items[uid] = rec; Redline.regItem(uid, rec); return uid; };
    const n = (kind === 'boss' ? 4 : kind === 'elite' ? 3 : Math.random() < 0.4 ? 2 : 1) + (d >= 2 ? 1 : 0);
    const ids = [];
    for (let i = 0; i < n; i++) {
      // 部位平均掉；第二件一定跟第一件不同部位
      const parts = Object.keys(Redline.SLOT).filter((x) => !ids.length || x !== GEAR[ids[0]].slot);
      const t = roll(), sl = parts[randInt(0, parts.length - 1)];
      let c = bases.filter((id) => GEAR[id].slot === sl && GEAR[id].tier <= t);
      if (!c.length) c = bases.filter((id) => GEAR[id].slot === sl);
      if (c.length) ids.push(make(c[randInt(0, c.length - 1)], t));
    }
    // 魔王：今世的專屬兵器（背包沒有就一定掉，有了一半機率再掉一把詞綴不同的），再一半機率掉一把隊友的
    if (kind === 'boss') {
      const has = (id) => s.vault.some((g) => Redline.baseOf(g) === id);
      const own = 'ex_' + L.hero;
      if (GEAR[own] && (!has(own) || Math.random() < 0.5)) ids.unshift(make(own, 4));
      const crew = shuffle(L.party.filter((m) => m.tag !== TAGS.shadow && m.id !== L.hero).map((m) => 'ex_' + m.id).filter((id) => GEAR[id]));
      if (crew.length && Math.random() < 0.5) ids.splice(1, 0, make(crew[0], 4));
    }
    ids.sort((x, y) => GEAR[y].tier - GEAR[x].tier);
    if (L.pend) L.pend.drop = ids;
    Redline.gearLoot(this.gearStore(), ids, title, next);
  },

  runEvent(kind) {
    const s = this.save, L = s.life;
    const ids = L.party.map((m) => m.id);
    const each = (fn) => { for (const id of ids) L.hp[id] = Math.max(0, Math.min(L.maxHp[id], Math.round(fn(L.hp[id], L.maxHp[id])))); };
    const go = (lines) => { delete L.pend; this.persist(); this.story(lines, () => this.fight(), { speaker: EVENTS[kind].name }); };
    if (kind === 'rest') { each((hp, max) => hp + max * 0.4); return go(['火光很暖。全隊回復了四成生命。']); }
    if (kind === 'spring') {
      for (const id of ids) L.maxHp[id] += 5;
      each((hp, max) => hp + 5 + max * 0.2);
      return go(['泉水裡映出你好幾世的臉。', '全隊回復兩成生命，這一世生命上限 +5。']);
    }
    if (kind === 'altar') {
      each((hp) => Math.max(1, hp - Math.max(1, Math.floor(hp / 4))));
      L.up.dmg += 2; L.up.altar = (L.up.altar || 0) + 2;
      return go(['大家都割開了手掌，失去四分之一的生命。', '祭壇上的眼睛睜開了一下。這一世每一下傷害 +2。']);
    }
    if (kind === 'chest') {
      if (Math.random() < 0.6) {
        s.fragments += 3; each((hp, max) => hp + max * 0.3);
        return go(['箱子裡有一瓶藥和幾片發光的碎片。', '全隊回復三成生命，記憶碎片 +3。']);
      }
      each((hp, max) => Math.max(1, hp - Math.ceil(max * 0.2)));
      return go(['箱子張開嘴，咬了每個人一口。', '全隊失去兩成生命。']);
    }
    if (kind === 'lost') {
      return this.story(Tale.lost(), null, {
        speaker: EVENTS.lost.name,
        choices: [
          { label: '幫忙：帶他到樓梯口', action: () => { s.nature = clampNature(s.nature - 5); s.fragments += 3; go(['他說謝謝，然後慢慢消失在樓梯上。', '（記憶碎片 +3，靈魂偏向秩序）']); } },
          { label: '保留：繞過他', action: () => go(['你繞了過去。身後一直傳來找東西的聲音。']) },
          { label: '利用：把他吸收掉', cls: 'danger', action: () => { s.debt += 1; s.nature = clampNature(s.nature + 5); each((hp, max) => max); go(['他還來不及喊，就變成了你們的一部分。', '（全隊生命全滿，因果債 +1，靈魂偏向混沌）']); } },
        ],
      });
    }
  },

  victory() {
    const form = this.save.life.form;
    this.story(Tale.oldAge(form), () => this.die('victory', null), { speaker: form === 'angel' ? '天界' : form === 'demon' ? '地獄' : '人間' });
  },

  // ───────── 死亡與結算 ─────────

  die(outcome, cause) {
    const s = this.save, L = s.life;
    const H = HEROES[L.hero], lv = this.lvOf(L.hero).lv;
    const record = {
      life: this.lifeNo, form: L.form, hero: L.hero, level: lv, gear: this.eqOf(L.hero),
      party: L.party.map((m) => m.id), floor: L.floor, kills: L.kills, outcome, cause, at: endFloor({ floor: L.floor, outcome }),
    };
    s.history.push(record);
    L.alive = false;
    delete L.pend;
    // 刷寶：裝備永久保留，跟著靈魂到下一世

    let frag = L.floor * 3 + L.kills;
    if (outcome === 'victory') frag += 15;
    s.fragments += frag;
    // 壽終正寢：因果債 -3（靈魂本質只看做過的事，不再跟著這一世當神當魔自動移動）
    const paid = outcome === 'victory' ? Math.min(3, s.debt) : 0;
    s.debt -= paid;
    this.persist();

    const n = record.life;
    const lines = [
      `第 ${n} 世・因果紀錄`,
      `形態：${FORMS[L.form].name}　今世：${H.name} Lv.${lv}`,
      outcome === 'victory' ? `爬完：全部 ${LIFE_FLOORS} 層　擊倒：${L.kills}` : `倒在：第 ${record.at} 層（共 ${LIFE_FLOORS} 層，前 ${L.floor} 層已突破）　擊倒：${L.kills}`,
      outcome === 'victory' ? '死因：天年已盡' : '死因：全隊倒下',
      outcome === 'victory' ? '你壽終正寢。' : (Tale.fall(s, { ...this.taleCtx(L.hero, L.form), D: record.at }) || '全隊倒下。手腕上的紅線一緊，把你的靈魂拉回了塔底。'),
      `獲得記憶碎片 ${frag}。`,
      ...(paid ? [`壽終正寢，因果債 -${paid}。`] : []),
      `${H.name}會以「前世之影」的身分，在之後的轉生陪著你。`,
    ];
    this.story(lines, () => this.afterDeath(), { speaker: '靈魂結算終端', glitch: this.glitch - 1 });
  },

  afterDeath() {
    const s = this.save;
    const steps = [];
    const reg = this.nextRegular();
    if (reg) steps.push((next) => this.regularScene(reg, next));
    steps.push((next) => this.taleScene(next));
    if (s.history.length >= 6 && !s.truthRevealed) steps.push((next) => this.revealTruth(next));
    const run = () => { const f = steps.shift(); if (f) f(run); else this.showTerminal(); };
    run();
  },

  // 死後在終端的一幕：主線線索（爬得夠高才看得到下一條，依剛死那一世的族別換說法），沒有新線索就是小插曲
  taleScene(next) {
    const s = this.save, last = s.history[s.history.length - 1], H = HEROES[last.hero];
    // {P}＝剛死的那一世的神魔（小插曲裡出現的是祂的影子）
    const ctx = { ...this.taleCtx(last.hero, last.form), n: last.life, F: last.floor, floor: last.floor, outcome: last.outcome,
      prev: last, P: H ? H.name : '', prevFaith: H ? H.faith : '' };
    const sc = Tale.afterLife(s, ctx);
    this.persist();
    if (!sc) return next();
    const lines = sc.clue ? [...sc.lines, `（主線線索 ${sc.clue}/${Tale.CLUES.length}）`] : sc.lines;
    this.story(lines, next, { speaker: sc.speaker, glitch: this.glitch - 1 });
  },

  nextRegular() {
    const s = this.save;
    // 輪流遇到張醫師、阿凱
    const order = REGULAR_ORDER;
    for (let i = 0; i < order.length; i++) {
      const id = order[(s.history.length - 1 + i) % order.length];
      if (s.regulars[id].act < REGULARS[id].acts.length) return id;
    }
    return null;
  },

  regularScene(id, next) {
    const s = this.save, R = REGULARS[id], st = s.regulars[id];
    const act = R.acts[st.act];
    const choose = (kind) => {
      const c = act.choices[kind];
      const e = c.effect;
      if (e.frag) s.fragments += e.frag;
      if (e.debt) s.debt += e.debt;
      if (e.nature) s.nature = clampNature(s.nature + e.nature);
      if (e.boon === 'soulExtra') s.boons.soulExtra = 1;
      if (e.boon === 'parcel') s.boons.parcel = true;
      st.choices.push(kind);
      st.act++;
      this.persist();
      const tail = [];
      if (e.boon === 'soulExtra') tail.push('（下一世全隊生命上限 +6。）');
      if (e.boon === 'parcel') tail.push('（下一世今世的神魔先升 1 級。）');
      if (e.frag) tail.push(`（記憶碎片 +${e.frag}）`);
      if (e.debt) tail.push(`（因果債 +${e.debt}）`);
      if (e.nature) tail.push(`（靈魂偏向${e.nature < 0 ? '秩序' : '混沌'}）`);
      this.story([c.result, ...tail], next, { speaker: R.name, sprite: R.sprite, glitch: this.glitch });
    };
    this.story([`── ${R.place} ──`, ...act.lines], null, {
      speaker: `${R.name}・第 ${st.act + 1} 幕`, sprite: R.sprite, glitch: this.glitch - 1,
      choices: [
        { label: '幫忙：' + act.choices.help.label, action: () => choose('help') },
        { label: '保留：' + act.choices.hold.label, action: () => choose('hold') },
        { label: '利用：' + act.choices.use.label, cls: 'danger', action: () => choose('use') },
      ],
    });
  },

  revealTruth(next) {
    const s = this.save, T = TRUTHS[s.truth];
    s.truthRevealed = true;
    this.persist();
    const lines = ['終端的燈全部熄滅了。', '黑暗裡，一行字慢慢浮現：', `【隱藏真相 ${s.truth}・${T.title}】`, ...T.text];
    const choices = [{ label: '繼續轉生', action: next }];
    if (s.truth === 'E') choices.unshift({ label: '醒來', cls: 'danger', action: () => this.ending('你睜開眼睛。病房的燈很亮，有人在哭，也有人在笑。終端再也沒有亮起來過。') });
    if (s.truth === 'A') choices.unshift({ label: '解約，放棄所有記憶', cls: 'danger', action: () => this.ending('你簽了名。所有的前世像被橡皮擦擦掉一樣消失。你終於可以下班了。') });
    if (s.truth === 'F') choices.unshift({ label: '和死對頭一起逃走', cls: 'danger', action: () => this.ending('你們一起推開終端最深處那扇寫著「員工通道」的門。門後是一片很普通的早晨。') });
    this.story(lines, null, { speaker: '???', glitch: 0, choices });
  },

  ending(text) {
    this.save.ended = true;
    this.persist();
    this.story([text, `你一共活了 ${this.save.history.length} 世。`, '── 第一版到這裡結束，謝謝你玩到最後 ──'], () => this.showTitle(), { speaker: '結局' });
  },

  // ───────── 靈界大廳 ─────────

  showTerminal() {
    const s = this.save;
    drawTerminalBanner($('#terminal canvas'), this.glitch);
    const root = $('#terminal .content');
    root.innerHTML = '';
    root.append(el('h2', {}, corrupt('靈魂結算終端・大廳', this.glitch - 2)));
    root.append(el('div', { class: 'stats' },
      el('div', {}, `已經歷：${s.history.length} 世`),
      el('div', {}, `記憶碎片：${s.fragments}`),
      el('div', {}, `靈魂本質：${natureLabel(s.nature)}（${s.nature}）`),
      el('div', {}, `因果債：${s.debt}`)));

    if (s.debt > 0) {
      // 還債：每點 5 碎片，靈魂往秩序 1
      root.append(el('div', { class: 'shop-row' },
        el('div', {}, el('b', {}, `還因果債（剩 ${s.debt} 點）`), el('div', { class: 'muted' }, '每還 1 點債花 5 碎片，靈魂往秩序 1。債到 5 點，追債人會在塔裡等你。')),
        el('button', { class: 'btn small', disabled: s.fragments >= DEBT_PRICE ? null : 'disabled', onclick: () => { s.fragments -= DEBT_PRICE; s.debt--; s.nature = clampNature(s.nature - 1); this.persist(); this.showTerminal(); } }, `${DEBT_PRICE} 碎片`)));
    }
    if (s.nature) Tutorial.tip('nature');
    if (s.debt) Tutorial.tip('debt');
    root.append(el('h3', {}, '靈魂商店'));
    for (const item of SHOP) {
      const owned = s.perm[item.id];
      const can = owned < item.max && s.fragments >= item.cost;
      root.append(el('div', { class: 'shop-row' },
        el('div', {}, el('b', {}, `${item.name}（${owned}/${item.max}）`), el('div', { class: 'muted' }, item.desc)),
        el('button', { class: 'btn small', disabled: can ? null : 'disabled', onclick: () => this.ask(`用 ${item.cost} 記憶碎片買「${item.name}」？`, `${item.desc}，永久有效（現在 ${owned}/${item.max}，你有 ${s.fragments} 碎片）。買了不能退。`, '買', () => { s.fragments -= item.cost; s.perm[item.id]++; this.persist(); this.showTerminal(); }) },
          owned >= item.max ? '已滿' : `${item.cost} 碎片`)));
    }

    const met = Object.keys(s.lv).filter((id) => HEROES[id]);
    if (met.length) {
      root.append(el('h3', {}, '神魔等級'));
      root.append(el('div', { class: 'history' }, ...met.map((id) => { const v = this.lvOf(id); return el('div', {}, `${HEROES[id].name}　Lv.${v.lv}${v.lv < LV_MAX ? `（經驗 ${v.exp}/${needExp(v.lv)}）` : ''}`); })));
    }

    root.append(el('h3', {}, '前世'));
    const list = el('div', { class: 'history' });
    if (!s.history.length) list.append(el('div', { class: 'muted' }, '還沒有。'));
    for (const h of [...s.history].reverse()) {
      list.append(el('div', {}, corrupt(`第 ${h.life} 世：${FORMS[h.form].name}・${HEROES[h.hero] ? HEROES[h.hero].name : '？'} Lv.${h.level}・${h.outcome === 'victory' ? `爬完 ${h.floor} 層・壽終正寢` : `倒在第 ${endFloor(h)} 層`}`, this.glitch - 3)));
    }
    root.append(list);
    root.append(el('button', { class: 'btn primary wide', onclick: () => this.showRebirth() }, '前往轉生櫃台'));
    if (s.history.length) Tutorial.tip('terminal');
    root.append(el('button', { class: 'btn wide', onclick: () => this.showTitle() }, '回標題（自動存檔）'));
    this.show('terminal');
  },
};

function clampNature(n) { return Math.max(-100, Math.min(100, n)); }
const DEBT_PRICE = 5;
// 靈魂本質偏得深的好處：秩序 -30 以下升仙多一位可選、生命 +10%；混沌 30 以上入魔多一位可選、傷害 +10%；中立（-9～9）為人生命只少半成
function natureBonus(form, n) {
  if (form === 'angel' && n <= -30) return { picks: 4, hpMul: 1.1, text: '秩序：多一位可選，今世生命 +10%' };
  if (form === 'demon' && n >= 30) return { picks: 4, dmgMul: 1.1, text: '混沌：多一位可選，今世傷害 +10%' };
  if (form === 'human' && Math.abs(n) <= 9) return { picks: 3, hpMul: 0.95, text: '中立：生命只少半成' };
  return { picks: 3 };
}
// 轉生櫃台的本質條：左邊秩序、右邊混沌，標出鎖路和加成的位置
function natureBar(n) {
  const pos = (v) => `${(v + 100) / 2}%`;
  const mark = (v) => el('i', { style: `left:${pos(v)}` });
  return el('div', { class: 'nature' },
    el('div', { class: 'nature-head' }, el('span', {}, '秩序'), el('b', {}, `靈魂本質：${natureLabel(n)}（${n}）`), el('span', {}, '混沌')),
    el('div', { class: 'nature-bar' }, mark(-30), mark(-20), mark(20), mark(30), el('u', { style: `left:${pos(n)}` })),
    el('div', { class: 'muted small-note' }, '細線：±20 鎖路、±30 有加成'));
}
function natureLabel(n) { return n <= -30 ? '秩序' : n >= 30 ? '混沌' : n < 0 ? '偏秩序' : n > 0 ? '偏混沌' : '中立'; }
// 一世結束在哪一層：全隊倒下＝倒下的那一層（突破數＋1），壽終正寢＝爬完的那一層。結算、大廳、對話都用這個
function endFloor(r) { return r.at || (r.outcome === 'victory' ? r.floor : r.floor + 1); }
function outcomeLabel(o) { return { faded: '全隊倒下', victory: '壽終正寢' }[o] || o; }

const SHAPE_NAMES = { line: '直線', dash: '衝刺', free: '自由線', zigzag: '折線', circle: '畫圈', tap: '連點' };
// 轉生櫃台的神魔卡片：出處、被動、天賦、三招的畫法
const lockNote = (lv, need) => (lv < need ? `（Lv${need} 解鎖）` : '');
// 已經選過的強化（存檔裡的選擇）
function perkNames(id, lv) {
  const G = Redline.GROWTH[id], pick = (Game.save.lv[id] || {}).pick || {};
  return G ? Redline.PICK_LV.filter((l) => lv >= l && pick[l] != null).map((l) => G[l][pick[l]]) : [];
}
function heroCard(id, lv, tag) {
  const H = HEROES[id];
  return [
    Redline.artImg(id, 64),
    el('b', { style: `color:${H.color}` }, `${H.name}　Lv.${lv}${tag ? `（${tag}）` : ''}`),
    el('small', { class: 'muted' }, `${H.faith}族・${H.role}・生命 ${H.hp}`),
    ORIGINS[id] ? el('small', { class: 'origin' }, el('span', { class: 'tag origin' }, ORIGINS[id][0]), ORIGINS[id][1]) : null,
    el('small', {}, el('span', { class: 'tag' }, '被動'), `「${H.passive.n}」${H.passive.d}`),
    el('small', { class: lv < Redline.TALENT_LV ? 'muted' : '' }, el('span', { class: 'tag' }, '天賦'), `「${H.talent.n}」${lockNote(lv, Redline.TALENT_LV)}${H.talent.d}`),
    ...H.skills.map((sk, i) => el('small', { class: lv < Redline.SKILL_LV[i] ? 'muted' : '' }, el('span', { class: 'tag' + (i === 2 ? ' ult' : '') }, SHAPE_NAMES[sk.shape]), `「${sk.name}」${lockNote(lv, Redline.SKILL_LV[i])}`, el('span', { html: sk.desc }))),
    ...perkNames(id, lv).map((p) => el('small', {}, el('span', { class: 'tag' }, '強化'), `「${p.n}」${p.d}`)),
  ];
}
// 隊友的小卡片（前世之影、派遣同事）
function shadowCard(o, crew) {
  const H = HEROES[o.id];
  const gear = (o.gear || []).filter((g) => GEAR[g]).map((g) => GEAR[g].n);
  return [
    Redline.artImg(o.id, 56),
    el('b', { style: `color:${H.color}` }, `${H.name}　Lv.${o.level}${crew ? '' : `（第 ${o.life} 世的你）`}`),
    el('small', { class: 'muted' }, `${crew || '前世之影'}・${H.faith}族・${H.role}`),
    el('small', {}, `招式：${H.skills.filter((k, i) => o.level >= Redline.SKILL_LV[i]).map((k) => `${k.name}（${SHAPE_NAMES[k.shape]}）`).join('、')}`),
    o.level >= Redline.TALENT_LV ? el('small', {}, `天賦「${H.talent.n}」：${H.talent.d}`) : el('small', { class: 'muted' }, `天賦「${H.talent.n}」Lv${Redline.TALENT_LV} 解鎖`),
    el('small', { class: 'muted' }, gear.length ? `裝備：${gear.join('、')}` : '沒有裝備'),
  ];
}

function spriteImg(name) {
  const c = document.createElement('canvas');
  c.className = 'sprite';
  drawPortrait(c, name, 3);
  return c;
}

// ───────── 標題與靈界的小插圖 ─────────

function drawTerminalBanner(canvas, glitch) { Scenery.banner(canvas, glitch); }

window.addEventListener('DOMContentLoaded', () => { Scenery.sky(); Game.start(); });
