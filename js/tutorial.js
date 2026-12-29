'use strict';
// 新手教學：第一次走到某個畫面或狀況時跳出一張說明卡，看過就不再出現。
// 看過的記錄跟存檔分開放，開新的靈魂也不會重看；標題畫面可以重看。

const TIPS_KEY = 'rebirth-terminal-tips-v1';

// 拼起來的句子常會多出重複標點（「。。」「）。）」），顯示前整理一下
function tidy(t) {
  return String(t).replace(/([。！？，、])\1+/g, '$1').replace(/([！？])。/g, '$1').replace(/。([，、；：])/g, '$1').replace(/，。/g, '。').replace(/。）/g, '）');
}

const TIPS = {
  rebirth: { title: '轉生櫃台', lines: [
    '① 先選一條路：升仙只能當神族、入魔只能當魔族；為人兩族都能選，神器邪物都能穿，但生命少一點。',
    '② 再從三位神魔裡挑「今世的你」。每位神魔的等級永久保留，死了也不掉。',
    '③ 隊友是「前世之影」：你死過的每一世都會變成影子陪你上場。第一世還沒有前世，終端會派兩位同事來幫忙。',
    '④ 按「轉生，出發爬塔」。一世是十層的塔，全隊倒下或爬到頂，這一世就結束。',
  ] },
  terminal: { title: '死亡不是結束', lines: [
    '每一世結束都會回到這裡。爬了幾層、打倒幾隻，會換成記憶碎片。',
    '碎片可以在靈魂商店買永久強化，之後每一世都有效。',
    '每一層都會掉裝備，同一種裝備每次的詞綴都不一樣，紫裝、橘裝會有光柱。裝備永久保留，轉生也帶著走；不要的可以拆成魂晶，拿來重洗詞綴或升階。打穿第 10 層會開更深的塔，越深越難、掉寶越好。剛結束的這一世，會變成下一世可以帶上場的前世之影。',
  ] },
  soul: { title: '靈魂', lines: [
    '神魔生命歸零不會馬上消失，會變成一顆發藍光的靈魂留在原地。',
    '輪到其他隊友時，讓這一招的線穿過靈魂（畫圈的話圈住也算），出招就把他救回來，生命回一半。',
    '直線、自由線、折線一路穿過去都算。衝刺會停在第一個敵人身上，靈魂要在那個敵人前面才救得到。',
    '靈魂頭上寫著還剩幾輪，倒數完沒人救就會「魂散」。',
  ] },
  faded: { title: '魂散', lines: [
    '靈魂撐不住散掉了，他這一層不能再上場。',
    '別擔心，打完這一層他會被拉回來，帶著四成生命繼續爬塔。站著的隊友過層也會回四分之一生命。',
  ] },
  seize: { title: '搶魂', lines: [
    '有些敵人會搶魂（影子怪、空殼職員、姑獲鳥、追債人）。靈魂下面出現「有怪要來搶！」，就是這一輪有怪會走去把靈魂抓走（點敵人可以看是誰）。',
    '趁他動手之前，先畫線把靈魂救回來，或先把他打倒。',
  ] },
  sealed: { title: '封印', lines: [
    '靈魂被敵人抓走封印了，敵人身上會多一個「魂」字。',
    '2 輪內把那隻敵人打倒，靈魂就會放出來，回三成生命（敵人身上會寫還剩幾輪）。',
    '來不及的話，他會帶著靈魂逃走，那位神魔這一世都不能再上場。',
  ] },
  debt: { title: '因果債', lines: [
    '直接把敵人帶走（引魂、吞掉這類斬殺）、穿著邪物過一層、在岔路或常客劇情選「利用」，都會欠下因果債。',
    '債到 5 點，追債人會在第 4 層等你；到 10 點，第 7 層也會來。',
    '還債：在靈界花碎片還（每點 5 碎片）、打倒追債人（-5）、壽終正寢（-3）。',
  ] },
  debtor: { title: '追債人', lines: [
    '因果債欠太多，追債人找上門了。他專挑生命最少的打，打到不到三成就直接把魂抽走。',
    '倒下隊友的靈魂他也會搶。打倒他，被抓走的靈魂就會放出來，債 -5，還會掉一件裝備。',
  ] },
  nature: { title: '靈魂本質', lines: [
    '靈魂本質從秩序（-100）到混沌（100），只看你做過的事：幫忙往秩序走，利用、直接帶走敵人往混沌走，用碎片還債也會往秩序走。',
    '偏混沌超過 20 不能升仙，偏秩序超過 20 不能入魔，為人永遠可以選。',
    '偏得深有加成：秩序 -30 以下升仙多一位可選、生命 +10%；混沌 30 以上入魔多一位可選、傷害 +10%；保持中立（-9 到 9）為人生命只少半成。',
  ] },
  locked: { title: '路被鎖住了', lines: [
    '你的靈魂本質偏得太多，有一條路走不了。',
    '想再走那條路，就多做相反的事把本質拉回來，例如還債、在劇情裡選「幫忙」。',
  ] },
};

const BOOK_GOAL = { title: '這個遊戲要做什麼', lines: [
  '你死了，被拉進「結算塔」。目標：<b>一層一層往上打，爬到第 10 層打倒魔王</b>，拿回你簽下的合約。',
  '一世是十層。全隊倒下這一世就結束，但<b>死亡不是結束</b>：等級、裝備、記憶碎片都會留著，轉生成別的神魔再爬一次，一次比一次強。',
  '流程：轉生櫃台選路和神魔 → 爬塔打仗 → 每層撿裝備、選岔路 → 倒下或爬到頂 → 回終端花碎片變強 → 再轉生。',
] };
const BOOK_BATTLE = { title: '戰鬥：一筆紅線', lines: [
  '三位神魔輪流上場，每次只動一位，<b>腳下有金色光圈</b>的就是現在要出手的人。',
  '下方<b>四個按鈕</b>是他的四招，按鈕上寫著畫法（直線、衝刺、自由線、折線、畫圈、連點）。灰色寫「Lv 解鎖」的要升級才能用，<b>★</b>是大招。',
  '從他身上用手指畫，畫完會先預覽打幾下，按<b>出招</b>才算數，不滿意按<b>重畫</b>。不會畫就按左下的<b>「怎麼畫」</b>。',
  '三位都出手後敵人才行動。被盯上的神魔頭上有紅色驚嘆號；點一下敵人或角色可以看詳細說明。打不到就先按「移動」走近。',
] };

const Tutorial = {
  seen: null,
  queue: [],
  load() {
    if (this.seen) return;
    try { this.seen = JSON.parse(localStorage.getItem(TIPS_KEY)) || {}; } catch (e) { this.seen = {}; }
  },
  save() { try { localStorage.setItem(TIPS_KEY, JSON.stringify(this.seen)); } catch (e) { /* 存不了就算了 */ } },
  reset() { this.seen = {}; this.save(); },
  // 標題畫面的「新手教學」：先把目標和戰鬥怎麼玩一次講完，所有說明卡都能翻；也可以讓說明卡在遊戲裡再跳一次
  book() {
    const order = ['goal', 'battle', 'rebirth', 'soul', 'faded', 'seize', 'sealed', 'terminal', 'debt', 'debtor', 'nature', 'locked'];
    const pages = order.map((id) => (id === 'goal' ? BOOK_GOAL : id === 'battle' ? BOOK_BATTLE : TIPS[id]));
    const show = (i) => {
      const t = pages[i];
      Redline.showBox(`<div class="tut"><p class="step">新手教學 ${i + 1}/${pages.length}</p><h2>${t.title}</h2>${t.lines.map((l) => `<p>${tidy(l)}</p>`).join('')}</div>
        <div class="box-foot"><div class="row2"><button class="btn wide bprev"${i ? '' : ' disabled'}>上一頁</button><button class="btn primary wide bnext">${i + 1 < pages.length ? '下一頁' : '看完了'}</button></div>
        <button class="btn wide breset">關閉，遊戲中再跳一次說明</button><button class="btn wide bclose">關閉</button></div>`);
      $('.box .bprev').onclick = () => i && show(i - 1);
      $('.box .bnext').onclick = () => (i + 1 < pages.length ? show(i + 1) : Redline.hideBox());
      $('.box .bclose').onclick = () => Redline.hideBox();
      $('.box .breset').onclick = () => {
        this.reset();
        try { localStorage.removeItem('rebirth-redline-tut-v1'); } catch (e) { /* 存不了就算了 */ }
        Redline.hideBox();
      };
    };
    show(0);
  },
  // 第一次遇到才顯示；同時有好幾張就排隊
  tip(id) {
    this.load();
    if (this.seen[id] || !TIPS[id] || this.queue.includes(id)) return;
    this.queue.push(id);
    if (this.queue.length === 1) this.render();
  },
  render() {
    const id = this.queue[0];
    if (!id) return;
    const t = TIPS[id];
    const box = el('div', { class: 'tip-overlay' },
      el('div', { class: 'tip-card' },
        el('div', { class: 'tip-title' }, '新手教學・' + t.title),
        ...t.lines.map((l) => el('p', {}, tidy(l))),
        el('button', { class: 'btn primary wide', onclick: () => {
          this.seen[id] = true; this.save();
          box.remove(); this.queue.shift(); this.render();
        } }, '知道了')));
    document.body.append(box);
  },
};
