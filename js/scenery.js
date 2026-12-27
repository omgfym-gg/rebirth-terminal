// 標題、靈界的大插圖（會動）和整個遊戲後面的夜空
// 插圖：夜空、月亮、城市，中間是往上長出畫面的結算塔，紅線繞著塔往上爬，靈魂往塔飄
'use strict';

const Scenery = (() => {
  const GW = 180, GH = 150, S = 2; // 背景用 2 倍大的像素點，人物用原圖 1 倍
  const hsh = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const TX = 90, GROUND = 128;
  const towerHalf = (y) => 13 + (y / GROUND) * 15; // 越下面越寬

  let base = null;
  function buildBase() {
    base = document.createElement('canvas'); base.width = GW; base.height = GH;
    const c = base.getContext('2d'), img = c.createImageData(GW, GH), d = img.data;
    const put = (x, y, col, k = 1) => { const i = (y * GW + x) * 4; d[i] = col[0] * k; d[i + 1] = col[1] * k; d[i + 2] = col[2] * k; d[i + 3] = 255; };
    const top = rgb('#05060f'), mid = rgb('#151338'), low = rgb('#3a1f4a'), moon = rgb('#f6eed2'), moonD = rgb('#cfc4a2');
    const stone = rgb('#1d1a2c'), stoneHi = rgb('#2c2842'), stoneLo = rgb('#121020'), win = rgb('#ffd88a'), winR = rgb('#ff5a5a'), winOff = rgb('#0e0c18');
    const city = rgb('#0b0a18'), cityHi = rgb('#14122a'), ground = rgb('#151222'), path = rgb('#231e36');
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      const t = y / GROUND;
      let col = t < 0.55 ? lerp3(top, mid, t / 0.55) : lerp3(mid, low, Math.min(1, (t - 0.55) / 0.45)), k = 1;
      col = col.map((v) => Math.floor(v / 5) * 5);
      if (y < 100 && hsh(x, y) < 0.01) { col = [200, 205, 255]; k = 0.5 + hsh(y, x) * 0.5; }
      // 月亮和月暈
      const mx = x - 36, my = y - 30, r2 = mx * mx + my * my;
      if (r2 < 900) col = lerp3(col, [255, 240, 210], 0.1 * (1 - r2 / 900));
      if (r2 < 196) { col = r2 > 160 ? moonD : moon; if (hsh(mx >> 2, my >> 2) < 0.25 && r2 < 150) col = moonD; }
      // 薄雲
      if (Math.abs(y - 44 - Math.sin(x / 17) * 4) < 1.5 + Math.sin(x / 7) && x < 120) col = lerp3(col, [110, 100, 160], 0.3);
      // 兩邊的城市
      const bw = Math.floor(x / 7), bh = 14 + Math.floor(hsh(bw, 3) * 22) + (hsh(bw, 9) < 0.15 ? 12 : 0);
      if (y > GROUND - bh && y < GROUND && Math.abs(x - TX) > 24) {
        col = x % 7 === 0 ? cityHi : city;
        if (x % 7 > 1 && x % 7 < 5 && y % 4 === 1 && hsh(x, y) < 0.35) col = hsh(x + 1, y) < 0.15 ? winR : lerp3(win, city, 0.35);
      }
      // 塔
      const hw = towerHalf(y), dx = x - TX;
      if (y < GROUND && Math.abs(dx) <= hw) {
        const band = y % 18;
        col = Math.abs(dx) >= hw - 1 ? stoneLo : dx < -hw * 0.4 ? stoneHi : stone;
        if (band < 2) col = band ? stoneLo : stoneHi;
        else if (band > 5 && band < 12) {
          // 窗：一排三扇
          for (const wx of [-0.55, 0, 0.55]) {
            const cx = Math.round(wx * hw);
            if (Math.abs(dx - cx) <= 1 && band > 6 && band < 11) { const r = hsh(Math.floor(y / 18), cx + 20); col = r < 0.12 ? winR : r < 0.7 ? win : winOff; k = r < 0.7 ? 0.75 + 0.3 * (1 - y / GROUND) : 1; }
          }
        }
        // 塔身是用屍骨蓋的：偶爾一根白骨
        if (hsh(x, y >> 1) < 0.015 && band > 2) col = [96, 90, 110];
      }
      // 塔門
      if (Math.abs(x - TX) <= 4 && y >= GROUND - 12 && y < GROUND) col = Math.abs(x - TX) === 4 || y === GROUND - 12 ? stoneHi : [255, 120, 120];
      if (Math.abs(x - TX) <= 2 && y >= GROUND - 10 && y < GROUND) col = [255, 220, 210];
      // 地面和往塔走的路
      if (y >= GROUND) {
        const z = (y - GROUND) / (GH - GROUND), pw = 5 + z * 30;
        col = Math.abs(x - TX) < pw ? path : ground; k = 0.8 + z * 0.4;
        if ((y + Math.floor(x / 9)) % 6 === 0) k *= 0.85;
        if (Math.abs(x - TX) < pw && hsh(x, y) < 0.05) col = [60, 40, 70];
      }
      put(x, y, col, k);
    }
    c.putImageData(img, 0, 0);
  }

  // 一張插圖一組動畫狀態
  const banners = new Map();
  function banner(canvas, glitch = 0) {
    if (!base) buildBase();
    canvas.width = GW * S; canvas.height = GH * S;
    canvas.classList.add('scene');
    let st = banners.get(canvas);
    if (!st) {
      st = { wisps: Array.from({ length: 14 }, () => ({ x: Math.random() * GW, y: GROUND + Math.random() * 20, v: 0.15 + Math.random() * 0.25, p: Math.random() * 6.3 })) };
      banners.set(canvas, st);
      const loop = (now) => { if (canvas.offsetParent) paint(canvas, st, now); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
    st.glitch = glitch;
  }

  function paint(canvas, st, now) {
    // 一秒 15 格就夠，省電
    if (st.last && now - st.last < 66) return;
    st.last = now;
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(base, 0, 0, GW * S, GH * S);
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x) * S, Math.round(y) * S, w * S, h * S); };
    // 星星閃
    for (let i = 0; i < 12; i++) { const x = Math.floor(hsh(i, 1) * GW), y = Math.floor(hsh(i, 2) * 90); if (Math.sin(now / 500 + i * 1.7) > 0.6) { px(x, y, 1, 1, '#ffffff'); px(x - 1, y, 1, 1, 'rgba(255,255,255,0.4)'); px(x + 1, y, 1, 1, 'rgba(255,255,255,0.4)'); } }
    // 塔頂發出的紅光，一脈一脈
    const pulse = 0.5 + 0.5 * Math.sin(now / 700);
    g.fillStyle = `rgba(255,60,80,${0.08 + 0.1 * pulse})`; g.fillRect((TX - 20) * S, 0, 40 * S, 10 * S);
    // 紅線：繞著塔往上爬，前面那一半畫在塔上，後面那一半被塔擋住
    const ph = now / 900;
    for (let y = GROUND - 2; y >= 0; y--) {
      const a = y / 7 + ph, hw = towerHalf(y) + 2, x = TX + Math.sin(a) * hw, front = Math.cos(a) > 0;
      if (!front && Math.abs(x - TX) < hw - 2) continue;
      px(x, y, 1, 1, front ? '#ff3a4a' : '#8a1a28');
    }
    // 另一條紅線從地上拉到你身上（左下）
    for (let i = 0; i <= 30; i++) { const t = i / 30, x = 46 + (TX - 46) * t, y = 146 - (146 - (GROUND - 2)) * t - Math.sin(t * Math.PI) * 6 + Math.sin(now / 400 + t * 8) * 0.6; px(x, y, 1, 1, '#ff4a5a'); }
    // 靈魂往塔飄
    for (const w of st.wisps) {
      w.y -= w.v; w.x += (TX - w.x) * 0.004 + Math.sin(now / 600 + w.p) * 0.15;
      if (w.y < 10) { w.y = GROUND + Math.random() * 20; w.x = Math.random() * GW; }
      const a = Math.min(1, (GROUND + 20 - w.y) / 30) * Math.min(1, w.y / 40);
      px(w.x, w.y, 2, 2, `rgba(140,220,255,${0.55 * a})`); px(w.x, w.y + 2, 2, 1, `rgba(140,220,255,${0.25 * a})`); px(w.x + 0.5, w.y + 0.5, 1, 1, `rgba(255,255,255,${0.8 * a})`);
    }
    // 前面站著月老（兔子，神族）和花子（企鵝，魔族）
    if (typeof drawArt === 'function') {
      const bob = Math.round(Math.sin(now / 450) * 1);
      g.save(); g.globalAlpha = 0.35; g.fillStyle = '#000';
      g.beginPath(); g.ellipse(70, 282, 26, 5, 0, 0, Math.PI * 2); g.ellipse(292, 282, 24, 5, 0, 0, Math.PI * 2); g.fill(); g.restore();
      drawArt(g, 'yuelao', 'pose', 0, 70, 282 + bob, 1);
      drawArt(g, 'hanako', 'pose', 0, 292, 282 - bob, 1, { flip: true });
    }
    // 終端壞掉：紅色掃描線、整片錯位
    const gl = st.glitch || 0;
    if (gl > 0) {
      for (let i = 0; i < gl * 2; i++) { g.fillStyle = 'rgba(255,60,60,0.22)'; g.fillRect(0, Math.floor(hsh(i, Math.floor(now / 200)) * GH) * S, GW * S, S); }
      if (hsh(Math.floor(now / 120), 7) < 0.04 * gl) { const y = Math.floor(Math.random() * GH) * S, h = 6 * S; g.drawImage(canvas, 0, y, GW * S, h, (Math.random() < 0.5 ? -1 : 1) * 6, y, GW * S, h); }
    }
    // 底邊淡出
    const gr = g.createLinearGradient(0, GH * S - 14, 0, GH * S);
    gr.addColorStop(0, 'rgba(11,10,18,0)'); gr.addColorStop(1, 'rgba(11,10,18,0.9)');
    g.fillStyle = gr; g.fillRect(0, GH * S - 14, GW * S, 14);
  }

  // 整個遊戲後面的夜空：小畫布放大，慢慢飄的靈魂（戰鬥畫面不畫）
  function sky() {
    const c = document.createElement('canvas');
    c.id = 'sky';
    document.body.prepend(c);
    const motes = Array.from({ length: 22 }, () => ({ x: Math.random(), y: Math.random(), v: 0.0004 + Math.random() * 0.0008, p: Math.random() * 6.3, s: Math.random() }));
    let last = 0, w = 0, h = 0, stars = null;
    const resize = () => {
      w = Math.ceil(innerWidth / 3); h = Math.ceil(innerHeight / 3); c.width = w; c.height = h;
      stars = Array.from({ length: Math.round(w * h / 260) }, (_, i) => [Math.floor(hsh(i, 5) * w), Math.floor(hsh(i, 6) * h), hsh(i, 7)]);
    };
    resize(); addEventListener('resize', resize);
    const loop = (now) => {
      requestAnimationFrame(loop);
      if (now - last < 80 || document.body.classList.contains('in-battle')) return;
      last = now;
      const g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#07060d'); gr.addColorStop(0.7, '#0d0a1a'); gr.addColorStop(1, '#1a0f22');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (const [x, y, r] of stars) { const a = 0.15 + 0.35 * (0.5 + 0.5 * Math.sin(now / 900 + r * 40)); g.fillStyle = `rgba(190,190,255,${a * r})`; g.fillRect(x, y, 1, 1); }
      for (const m of motes) {
        m.y -= m.v; if (m.y < -0.02) { m.y = 1.02; m.x = Math.random(); }
        const x = Math.round((m.x + Math.sin(now / 2000 + m.p) * 0.02) * w), y = Math.round(m.y * h), a = 0.25 + 0.25 * Math.sin(now / 500 + m.p);
        g.fillStyle = m.s > 0.8 ? `rgba(255,90,110,${a})` : `rgba(140,210,255,${a})`; g.fillRect(x, y, 1, 1);
      }
    };
    requestAnimationFrame(loop);
  }

  return { banner, sky };
})();
