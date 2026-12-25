// 用 Playwright 開 index.html,逐個尺寸檢查並擷圖。用法: node check.mjs <輸出目錄> [尺寸名稱,用逗號分隔]
// Playwright 不列為相依: 用環境裡已經裝好的那一份。
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2];
if (!out) { console.error('用法: node check.mjs <輸出目錄> [尺寸名稱,用逗號分隔]'); process.exit(2); }
await mkdir(out, { recursive: true });

const only = process.argv[3]?.split(',');
const sizes = [
  ['phone', 390, 844, 2], ['small', 360, 640, 2], ['pane', 720, 900, 1],
  ['desktop', 1440, 900, 1], ['landscape', 844, 390, 2],
].filter(([name]) => !only || only.includes(name));
if (only && sizes.length !== only.length) { console.error(`尺寸名稱不對或重複: ${only}`); process.exit(2); }
const url = new URL('index.html', import.meta.url).href;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;

// 從檔案或信件的預覽點開時常常不執行 JavaScript,全詩仍要讀得到
{
  const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
  const page = await context.newPage();
  await page.goto(url);
  const shown = await page.locator('#fullPoem p').evaluateAll((all) => all.filter((p) => p.getBoundingClientRect().height > 0).length).catch(() => 0);
  const button = await page.isVisible('#go');
  if (shown !== 6 || button) { bad++; console.log(`不執行 JavaScript: 看得到 ${shown} 段詩${button ? ',按鈕還在' : ''}`); }
  else console.log('不執行 JavaScript: 沒有問題');
  await context.close();
}

for (const [name, width, height, deviceScaleFactor] of sizes) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor, offline: true });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text()) && problems.push(m.text().slice(0, 160)));
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => !/^(file|data|blob):/.test(r.url()) && problems.push(`連外: ${r.url()}`));
  // 容器用 CPU 算圖,很慢: 時鐘改成每格走固定的時間,計時器加快,擷圖之外的影格不繪圖
  await page.addInitScript(() => {
    window.__draw = false; window.__frames = 0; window.__decoded = 0; window.__notes = 0;
    window.__step = 1000 / 60;
    let clock = 0;
    performance.now = () => clock;
    const later = window.setTimeout.bind(window);
    window.setTimeout = (f, ms, ...a) => later(f, ms / 20, ...a);
    for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const real = WebGL2RenderingContext.prototype[f];
      WebGL2RenderingContext.prototype[f] = function (...a) { if (window.__draw) real.apply(this, a); };
    }
    const raf = window.requestAnimationFrame.bind(window);
    // 暫停時把下一格留著,擷圖期間就不必重算同一個畫面
    const run = (f) => raf(() => {
      if (window.__pause) { window.__resume = () => run(f); return; }
      window.__frames++; clock += window.__step; f(clock);
    });
    window.requestAnimationFrame = run;
    const decode = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = function (...a) { return decode.apply(this, a).then((b) => { window.__decoded++; return b; }); };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { window.__notes++; return start.apply(this, a); };
  });
  await page.goto(url);
  await page.addStyleTag({ content: '*{transition:none!important}' });
  await page.waitForFunction(() => !document.getElementById('go').disabled, null, { timeout: 60000 });
  if (!(await page.locator('#stage canvas').count())) problems.push('3D 畫面沒有建起來');
  const frames = async (n) => {
    const from = await page.evaluate(() => window.__frames);
    await page.waitForFunction((k) => window.__frames >= k, from + n, { timeout: 60000, polling: 50 });
  };
  const shot = async (step) => {
    await page.evaluate(() => { window.__draw = true; });
    await frames(1);
    await page.evaluate(() => { window.__pause = true; });
    await page.waitForFunction(() => window.__resume, null, { polling: 50 });
    await page.screenshot({ path: `${out}/${name}-${step}.png`, timeout: 60000 });
    await page.evaluate(() => { window.__draw = window.__pause = false; const go = window.__resume; window.__resume = null; go(); });
  };
  // 快轉: 每格走 0.45 秒。這麼長的一格,頁面不會當成跑不動而降畫質
  const forward = async (seconds) => {
    await page.evaluate(() => { window.__step = 450; });
    await frames(Math.ceil(seconds / 0.45));
    await page.evaluate(() => { window.__step = 1000 / 60; });
    await frames(1);
  };
  const fits = async (state, selector) => {
    const over = await page.locator(selector).evaluateAll((all) => all.filter((e) => {
      const b = e.getBoundingClientRect();
      return b.width && (b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight);
    }).map((e) => e.id || e.textContent));
    if (over.length) problems.push(`超出畫面(${state}): ${over.join('、')}`);
  };

  await fits('開場', '#open h1, #open p, #open button');
  await shot('0-open');
  await page.click('#go');
  for (let i = 1; i <= 6; i++) {
    if (i > 1) await page.click('#next');
    await page.waitForFunction(() => document.getElementById('poem').className === 'show', null, { timeout: 30000 });
    await forward(i === 5 ? 18 : 12);   // 鏡頭走到定位;第五段要等雪橇拉出賀詞
    if (await page.textContent('#num') !== '一二三四五六'[i - 1]) problems.push(`第 ${i} 段沒有換到`);
    // 逐句浮現的字要和全詩一字不差
    const lost = await page.evaluate((k) => {
      const whole = document.querySelectorAll('#fullPoem > p')[k - 1].textContent.trim();
      const lines = [...document.querySelectorAll('#poem span')].map((e) => e.textContent).join('');
      return lines === whole ? '' : `「${lines.slice(-8)}」`;
    }, i);
    if (lost) problems.push(`第 ${i} 段浮現的字和全詩不同,停在${lost}`);
    await fits(`第 ${i} 段`, '#poem span, #bar, #bar button, #vol');
    await shot(i);
  }
  await page.click('#prev');
  if (await page.textContent('#num') !== '五') problems.push('不能退回上一段');
  await page.waitForFunction(() => window.__notes > 0, null, { timeout: 30000 }).catch(() => problems.push('琴聲沒有開始'));
  const sound = await page.evaluate(() => ({ decoded: window.__decoded, on: document.getElementById('sound').getAttribute('aria-pressed') }));
  if (sound.decoded !== 17 || sound.on !== 'true') problems.push(`取樣只解開 ${sound.decoded} 個,琴聲按鈕是 ${sound.on}`);
  await page.click('#sound');
  if (await page.getAttribute('#sound', 'aria-pressed') !== 'false') problems.push('琴聲關不掉');
  await page.click('#read');
  if (!(await page.isVisible('#fullPoem'))) problems.push('全詩沒有打開');
  await fits('全詩', '#full, #close');
  await page.click('#close');
  // 系統字型頂替時畫面看起來還是正常的,所以直接問
  const failed = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'error').length);
  if (failed) problems.push(`${failed} 個字型載入失敗`);
  console.log(`${name} ${width}x${height}: ${problems.length ? problems.join(' | ') : '沒有問題'}`);
  bad += problems.length;
  await context.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
