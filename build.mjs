// 把 src/ 打包成單一檔 index.html: 程式、樣式、字型、鋼琴取樣全部內嵌,不連外部網路。
import { readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import fontverter from 'fontverter';
import { Blob as FontBlob, Face } from 'harfbuzzjs';
import subsetFont from 'subset-font';
import { buildScore, voice } from './src/music.js';
import { GREETING } from './src/santa.js';

// 用 fileURLToPath 而不是 .pathname: Windows 與含中文的路徑才對得上
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFile(here(p), 'utf8');
const FONT = 'node_modules/@fontsource/';

// ---- 取樣只留樂譜用得到的長度;改了樂譜而不夠長時,音會突然斷掉,所以在這裡擋下 ----
const BITRATE = 48000, FULL = 7.4;   // 原始取樣約 7.5 秒,需要更長的音本來就是自然收完
const need = {};
for (const e of buildScore().events) {
  const { sample, rate } = voice(e.m);
  need[sample] = Math.max(need[sample] ?? 0, (Math.max(0.1, e.end - e.t) + 1.2) * rate);   // 放開後 1.2 秒就聽不到了
}
const short = [];
for (const [name, seconds] of Object.entries(need)) {
  const { size } = await stat(here(`src/piano/${name}.mp3`));
  if ((size * 8) / BITRATE < Math.min(seconds, FULL)) short.push(`${name} 要 ${seconds.toFixed(1)} 秒`);
}
if (short.length) throw new Error(`取樣太短,重剪的方法見 README: ${short.join('、')}`);

// ---- 字型: 文楷分成一百多片,標點與漢字不在同一片,所以逐字找,只留用到的字 ----
const page = await read('src/index.html');
const code = (await read('src/page.js') + await read('src/santa.js')).replace(/\/\/.*$/gm, '');
const chars = [...new Set(page.slice(page.indexOf('<body>')).replace(/<!--.*?-->/gs, '') + code)].filter((c) => c >= ' ');

async function slicesOf(family, weight) {
  const css = await read(`${FONT}${family}/${weight}.css`);
  const files = [...css.matchAll(/url\(\.\/(files\/[^)]+\.woff2)\)[^}]*?unicode-range:\s*([^;}]+)/g)].map(([, file, ranges]) => ({
    file: `${FONT}${family}/${file}`,
    ranges: ranges.split(',').map((r) => r.trim().replace(/^u\+/i, '').split('-').map((n) => parseInt(n, 16))),
  }));
  if (!files.length) throw new Error(`讀不出 ${family} 的字型清單`);
  // 西文片排最前面: 好幾片都收了空白,只含空白的字型瀏覽器會拒收
  return files.sort((a, b) => /-latin-\d/.test(b.file) - /-latin-\d/.test(a.file));
}
const covered = new Map();
// 清單列的範圍比實際多,所以打開字型檔確認真的有這個字
async function has(file, char) {
  if (!covered.has(file)) {
    const data = await fontverter.convert(await readFile(here(file)), 'sfnt');
    covered.set(file, new Set(new Face(new FontBlob(new Uint8Array(data))).collectUnicodes()));
  }
  return covered.get(file).has(char);
}
const missing = new Set();
async function faces(name, family, weight, wanted) {
  const slices = await slicesOf(family, weight), groups = new Map();
  for (const char of wanted) {
    const n = char.codePointAt(0);
    let found;
    for (const { file, ranges } of slices) {
      if (ranges.some(([from, to = from]) => n >= from && n <= to) && await has(file, n)) { found = file; break; }
    }
    if (found) groups.set(found, [...(groups.get(found) ?? []), char]);
    else missing.add(char);
  }
  return Promise.all([...groups].sort(([a], [b]) => (a < b ? -1 : 1)).map(async ([file, list]) => {
    list.sort();
    const data = await subsetFont(await readFile(here(file)), list.join(''), { targetFormat: 'woff2' });
    const range = list.map((c) => 'U+' + c.codePointAt(0).toString(16)).join();
    return `@font-face{font-family:"${name}";font-weight:${weight};unicode-range:${range};src:url(data:font/woff2;base64,${data.toString('base64')}) format("woff2")}`;
  }));
}
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const fonts = [
  ...await faces('LXGW WenKai TC', 'lxgw-wenkai-tc', 300, chars),
  ...await faces('LXGW WenKai TC', 'lxgw-wenkai-tc', 400, chars),
  // Parisienne 的授權保留了字型名稱,裁切過的版本要用別的名稱
  ...await faces('Cabin Script', 'parisienne', 400, [...new Set([...ascii, ...GREETING[0]])]),
];
if (missing.size) console.warn(`注意: 字型裡沒有這些字,會改用手機或電腦自己的字型: ${[...missing].join(' ')}`);

const bundled = await build({
  entryPoints: [here('src/page.js')], bundle: true, minify: true, format: 'esm', target: ['es2022', 'safari15'],
  loader: { '.mp3': 'binary' }, write: false, legalComments: 'none',
});
const script = bundled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const comment = (text) => text.trim().replace(/--/g, '- -');
const licenses = `<!--
這個檔案由 build.mjs 產生,不要直接改;要改請改 src/。

three.js
${comment(await read('node_modules/three/LICENSE'))}

LXGW WenKai TC (subset)
${comment(await read(FONT + 'lxgw-wenkai-tc/LICENSE'))}

Parisienne (subset)
${comment(await read(FONT + 'parisienne/LICENSE'))}

Salamander Grand Piano (trimmed and re-encoded)
Alexander Holm, CC BY 3.0, https://creativecommons.org/licenses/by/3.0/
-->`;

const css = await read('src/style.css');
// 用函式當取代值,內容裡的 $ 才不會被當成特殊記號
const html = page
  .replace('<!--LICENSES-->', () => licenses)
  .replace('/*STYLE*/', () => fonts.join('\n') + '\n' + css)
  .replace('/*SCRIPT*/', () => script);
await writeFile(here('index.html'), html);
console.log(`index.html ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
