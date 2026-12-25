// 雪橇剪影與賀詞的貼圖。全部用畫布線條畫成，朝左飛；兩格步伐上下疊放。
const el = (c, x, y, a, b, r = 0) => { c.beginPath(); c.ellipse(x, y, a, b, r, 0, 7); c.fill(); };
const line = (c, w, ...p) => { c.lineWidth = w; c.beginPath(); c.moveTo(p[0], p[1]); if (p.length === 8) c.bezierCurveTo(...p.slice(2)); else if (p.length === 6) c.quadraticCurveTo(...p.slice(2)); else c.lineTo(p[2], p[3]); c.stroke(); };
const leg = (c, a, b, d, e, f, g) => { c.lineWidth = 7; c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); c.lineWidth = 4; c.beginPath(); c.moveTo(d, e); c.lineTo(f, g); c.stroke(); el(c, f, g, 3.2, 2.4); };

function deer(c, x, y, s, step) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.beginPath(); c.moveTo(-36, -8); c.bezierCurveTo(-24, -22, 8, -16, 30, -19); c.bezierCurveTo(46, -18, 46, 2, 34, 9); c.bezierCurveTo(16, 6, -4, 13, -22, 12); c.bezierCurveTo(-34, 10, -40, 2, -36, -8); c.fill();
  c.beginPath(); c.moveTo(-38, 2); c.bezierCurveTo(-46, -12, -48, -26, -54, -38); c.lineTo(-42, -44); c.bezierCurveTo(-36, -32, -26, -22, -14, -17); c.fill(); // 頸
  c.beginPath(); c.moveTo(-42, -46); c.bezierCurveTo(-52, -54, -60, -48, -76, -36); c.bezierCurveTo(-79, -31, -74, -28, -68, -29); c.bezierCurveTo(-60, -30, -52, -30, -46, -35); c.fill(); // 頭
  c.beginPath(); c.moveTo(-46, -46); c.lineTo(-34, -53); c.lineTo(-41, -42); c.fill();
  c.beginPath(); c.moveTo(38, -16); c.lineTo(50, -24); c.lineTo(43, -9); c.fill();
  line(c, 3.4, -49, -49, -46, -66, -24, -70, -26, -88); line(c, 2.6, -44, -62, -54, -70, -55, -82); line(c, 2.6, -33, -69, -40, -78, -39, -90); line(c, 2.4, -27, -76, -17, -80, -15, -88); // 角
  line(c, 2.6, -52, -50, -60, -62, -52, -74, -62, -88); line(c, 2.2, -55, -66, -66, -70, -70, -78);
  if (step) { leg(c, -28, 6, -46, 14, -64, 8); leg(c, -22, 8, -40, 22, -56, 24); leg(c, 30, 2, 46, 14, 64, 20); leg(c, 26, 4, 40, 20, 54, 32); }
  else { leg(c, -28, 6, -38, 20, -24, 32); leg(c, -20, 8, -26, 24, -10, 30); leg(c, 30, 2, 24, 20, 8, 28); leg(c, 34, 2, 34, 22, 20, 34); }
  c.restore();
}
function sleigh(c, x, y, s) {
  c.save(); c.translate(x, y); c.scale(s, s);
  // 橇身：前端捲起、後背高
  c.beginPath(); c.moveTo(-72, -22); c.bezierCurveTo(-92, -28, -92, -56, -72, -52); c.bezierCurveTo(-66, -36, -44, -22, -20, -24); c.bezierCurveTo(18, -26, 42, -34, 60, -66); c.bezierCurveTo(70, -76, 82, -66, 74, -52); c.bezierCurveTo(66, -30, 64, 2, 44, 10); c.lineTo(-44, 10); c.bezierCurveTo(-60, 6, -64, -10, -72, -22); c.fill();
  line(c, 5.5, 78, 28, 30, 31, -50, 30, -76, 28); line(c, 5.5, -76, 28, -104, 24, -110, -4, -90, -6); for (const q of [-40, 0, 40]) line(c, 4.5, q, 8, q - 4, 29);
  // 禮物袋
  c.beginPath(); c.moveTo(26, -26); c.bezierCurveTo(8, -64, 34, -84, 46, -88); c.lineTo(42, -100); c.lineTo(60, -98); c.lineTo(56, -87); c.bezierCurveTo(84, -76, 82, -44, 66, -28); c.fill();
  // 耶誕老人：身體、頭、鬍子、帽子、握韁繩的手
  c.beginPath(); c.moveTo(-36, -20); c.bezierCurveTo(-44, -54, -26, -72, -10, -72); c.bezierCurveTo(14, -70, 24, -44, 22, -20); c.fill();
  el(c, -15, -82, 13, 14); c.beginPath(); c.moveTo(-28, -82); c.bezierCurveTo(-38, -68, -28, -56, -16, -58); c.lineTo(-6, -72); c.fill();
  c.beginPath(); c.moveTo(-31, -89); c.bezierCurveTo(-28, -112, -8, -118, 10, -108); c.bezierCurveTo(20, -102, 25, -96, 27, -90); c.bezierCurveTo(16, -98, 6, -96, 0, -84); c.fill(); el(c, 28, -87, 6, 6); el(c, -16, -90, 17, 4, -.08);
  c.lineWidth = 12; c.beginPath(); c.moveTo(-14, -58); c.lineTo(-38, -50); c.lineTo(-56, -58); c.stroke(); el(c, -58, -59, 6.5, 6);
  c.restore();
}
function rig(c, step) {
  c.lineCap = c.lineJoin = 'round';
  const at = [[112, 170], [262, 152], [412, 168], [562, 152]];
  at.forEach(([x, y], i) => deer(c, x, y + (step ? -3 : 3) * (i % 2 ? 1 : -1), 1.02, (i + step) % 2));
  // 韁繩與挽具
  line(c, 3, 748, 122, 580, 160, 280, 128, 90, 148); line(c, 2.6, 724, 176, 580, 186, 280, 164, 104, 170);
  sleigh(c, 828, 184, 1.06);
}

export const GREETING = ['Merry Christmas Eve to', '快樂家'];
export const SantaArt = {
  W: 952, H: 256,
  sleigh() { // R＝剪影，G＝背後的一圈微光
    const { W, H } = this, cv = document.createElement('canvas'); cv.width = W; cv.height = H * 2; const c = cv.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H * 2); c.globalCompositeOperation = 'lighter';
    for (const step of [0, 1]) {
      c.save(); c.beginPath(); c.rect(0, step * H, W, H); c.clip(); c.translate(0, step * H);
      c.save(); c.shadowColor = '#0f0'; c.shadowBlur = 20; c.shadowOffsetX = 4000; c.translate(-4000, 0); c.fillStyle = c.strokeStyle = '#000'; rig(c, step); c.restore();
      const m = document.createElement('canvas'); m.width = W; m.height = H; const q = m.getContext('2d'); q.fillStyle = q.strokeStyle = '#f00'; rig(q, step); c.drawImage(m, 0, 0); c.restore();
    }
    return cv;
  },
  words(a, b) { // 英文用手寫體，中文用楷體
    const S = 104, la = `${S}px "Cabin Script",Parisienne,"Great Vibes","Snell Roundhand","Brush Script MT",cursive`, lb = `400 ${S * .8 | 0}px "LXGW WenKai TC","Kaiti TC","BiauKai","DFKai-SB",serif`;
    const cv = document.createElement('canvas'); let c = cv.getContext('2d'); c.font = la; const wa = c.measureText(a).width; c.font = lb; const wb = c.measureText(b).width, gap = S * .34, pad = 40;
    cv.width = Math.ceil(wa + gap + wb + pad * 2); cv.height = 208; c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height);
    const ink = () => { c.font = la; c.fillText(a, pad, 134); c.font = lb; c.fillText(b, pad + wa + gap, 130); };
    c.globalCompositeOperation = 'lighter'; c.save(); c.shadowColor = '#0f0'; c.shadowBlur = 24; c.shadowOffsetX = 6000; c.translate(-6000, 0); c.fillStyle = '#000'; ink(); c.restore(); c.fillStyle = '#f00'; ink();
    return cv;
  }
};
