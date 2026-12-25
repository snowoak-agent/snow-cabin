// 頁面流程：開場、詩句分段浮現、換段、琴聲開關、全詩
import { NoelPiano } from './music.js';
import samples from './samples.js';
import { SnowNight } from './scene.js';

const $ = id => document.getElementById(id);
const NUM = '一二三四五六';
const stanzas = [...$('fullPoem').children].map(p => p.textContent.trim());
const REST = 4;                            // 整首結束後的留白
const hold = () => at === 4 && view?.first() ? 38 : 25.5; // 每段停留秒數；雪橇飛過的那一次多留一會兒
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const piano = new NoelPiano(samples);
let at = -1, began = 0, playing = false, hid = false, swap = 0;

// 以標點斷行，過短的句子併在一起，每行最多約 17 字；一個字都不能丟，詩改成別的標點結尾也一樣
const lines = s => {
  const out = [];
  for (const c of s.match(/[^，。：]*[，。：]+[」』]*|[^，。：]+$/g) ?? []) {
    const last = out.at(-1);
    if (last && !/[。：][」』]*$/.test(last) && (last + c).length <= 14 || last && /[一二三四五六七八九十]點，$/.test(last)) out[out.length - 1] += c;
    else out.push(c);
  }
  return out;
};
function verse(i) {
  const p = $('poem');
  p.className = 'hide';
  clearTimeout(swap);
  swap = setTimeout(() => {
    p.replaceChildren(...lines(stanzas[i]).map((l, k) => { const s = document.createElement('span'); s.textContent = l; s.style.setProperty('--i', k); return s; }));
    p.className = ''; void p.offsetWidth; p.className = 'show';
  }, began ? 2600 : 1800);
}
function go(i) {
  at = (i + 6) % 6; hid = false; $('num').textContent = NUM[at]; $('dim').classList.add('on');
  verse(at); began = performance.now(); view?.shot(at);
}
function start(sound) {
  if (playing) return; playing = true;
  $('open').classList.add('gone'); $('bar').classList.add('on');
  if (sound) music(true);
  go(0);
}
function music(on) {
  $('sound').setAttribute('aria-pressed', on); $('sound').setAttribute('aria-label', on ? '關琴聲' : '開琴聲'); $('soundText').textContent = on ? '關琴聲' : '開琴聲';
  if (on) piano.play().catch(() => { $('sound').setAttribute('aria-pressed', false); $('soundText').textContent = '開琴聲'; }); else piano.pause();
}
setInterval(() => {
  if (!playing || $('full').open) return;
  const s = (performance.now() - began) / 1000;
  if (!hid && s > hold() - 1.2) { hid = true; $('poem').className = 'hide'; if (at === 5) $('dim').classList.remove('on'); }
  if (s > hold() + (at === 5 ? REST : 0)) go(at + 1);
}, 250);

$('go').onclick = () => start(true);
$('quiet').onclick = () => start(false);
$('prev').onclick = () => go(at - 1);
$('next').onclick = () => go(at + 1);
$('sound').onclick = () => music(!piano.on);

// 音量：記住上次的大小；琴聲關著時拉動滑桿，放開就會打開
const vol = $('vol');
try { const v = localStorage.getItem('yexue-vol'); if (v !== null && +v >= 0 && +v <= 100) vol.value = v; } catch { }
const volume = () => { vol.style.setProperty('--v', vol.value + '%'); piano.setVolume(vol.value / 100); };
volume();
vol.oninput = volume;
vol.onchange = () => { try { localStorage.setItem('yexue-vol', vol.value); } catch { } if (+vol.value > 0 && !piano.on) music(true); };

// 雪景互動：點擊，或按住在樹上撥動；玩的時候鏡頭會多停一會兒
let down = null, hover = 0;
const stay = () => { const left = hold() - (performance.now() - began) / 1000; if (!hid && left < 14) began += (14 - left) * 1000; };
const stage = $('stage');
const over = e => { stage.style.cursor = view.pick(e.clientX, e.clientY) ? 'pointer' : ''; };
stage.addEventListener('pointerdown', e => {
  if (!playing || !view || e.button) return;
  if (view.act(e.clientX, e.clientY)) stay();
  down = { x: e.clientX, y: e.clientY }; if (e.pointerType === 'mouse') over(e);
});
stage.addEventListener('pointermove', e => {
  if (!playing || !view) return;
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 22) { down = { x: e.clientX, y: e.clientY }; if (view.act(e.clientX, e.clientY, true)) stay(); }
  if (e.pointerType === 'mouse' && performance.now() - hover > 60) { hover = performance.now(); over(e); }
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { down = null; });
let paused = 0;
$('read').onclick = () => { paused = performance.now(); $('full').showModal(); };
$('close').onclick = () => $('full').close();
$('full').onclick = e => { if (e.target === $('full')) $('full').close(); };
$('full').addEventListener('close', () => { began += performance.now() - paused; });
addEventListener('keydown', e => {
  if (!playing || $('full').open || e.target === vol) return;
  if (e.key === 'ArrowRight') go(at + 1); else if (e.key === 'ArrowLeft') go(at - 1); else if (e.key.toLowerCase() === 'm') music(!piano.on);
});
let idle; const wake = () => { $('bar').classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => $('bar').classList.add('idle'), 4500); };
for (const t of ['pointermove', 'pointerdown', 'keydown']) addEventListener(t, wake); wake();

let view = null;
const ready = text => { $('wait').textContent = text; $('go').disabled = false; $('quiet').hidden = false; };
// 先讓標題畫出來，再搭雪景
requestAnimationFrame(() => setTimeout(() => {
  try { view = SnowNight($('stage'), { calm, blink: $('blink'), on: (kind, open) => piano.effect(kind, open) }); $('stage').classList.add('on'); ready('平安夜，一間小屋，一首慢慢落下的詩'); }
  catch (err) { console.error(err); ready('這台裝置畫不出立體雪景，仍可以聽琴、讀詩'); }
}, 60));
