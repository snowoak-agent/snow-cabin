# 雪夜小屋

用 Three.js 做的動態雪景: 雪中小屋、壁爐微光、星河與極遠處的城市,配散文詩〈雪夜小屋〉與鋼琴版〈The First Noel〉。線上看: https://snowoak-agent.github.io/snow-cabin/

成品是單一檔 `index.html`,程式、字型、鋼琴取樣都內嵌,離線也能開。

- 按「伴著琴聲開始」,六段詩依序浮現,每段換一個鏡頭。右下角可以換段、讀全詩、開關琴聲、調音量;鍵盤用左右鍵與 M。
- 門、爐火、樹上積雪、雪地、遠方城市、夜空都可以點。第五段有耶誕老人的雪橇拉出賀詞。
- 系統設定為減少動態效果時,鏡頭不移動,換段改成淡入淡出。

## 傳給別人

傳連結最穩。直接傳檔案的話,手機從訊息或信件點開時常常只給預覽,不執行程式,對方只看得到全詩,要改用瀏覽器開才有雪景與琴聲。

## 改字

| 要改的 | 在哪裡 |
|---|---|
| 詩、標題、按鈕 | `src/index.html` |
| 開場的提示、換段的數字 | `src/page.js` |
| 雪橇拉出的賀詞 | `src/santa.js` 的 `GREETING`: 前一個填英文(手寫體),後一個填中文 |

詩固定六段,每段對應一個鏡頭;逐句浮現時,在全形的逗號、句號、冒號後面換行,很長的句子請用它們斷開。改完要重新產生成品,字型才會包含新的字。需要 Node 22。

```bash
npm ci
npm run build
```

## 檢查

```bash
node check.mjs <輸出目錄> [尺寸名稱,用逗號分隔]
```

需要先裝好 Playwright 與 Chromium(`package.json` 沒有列)。用無頭瀏覽器在離線狀態開成品,走完六段並核對浮現的字、退回上一段、開關琴聲、打開全詩,各尺寸擷圖;另外確認不執行 JavaScript 時讀得到全詩。主控台有錯誤或警告、有連外請求、字型或取樣載入失敗、文字超出畫面,都算不通過。動畫順不順、琴聲好不好聽要在真的裝置上看,這裡量不到。

## 檔案

| 檔 | 內容 |
|---|---|
| `src/index.html`、`src/style.css` | 頁面、全詩文字、樣式 |
| `src/page.js` | 開場、換段、點擊流程 |
| `src/scene.js` | Three.js 的雪景與六個鏡頭 |
| `src/santa.js` | 雪橇與賀詞的貼圖 |
| `src/music.js` | 琴曲編排與播放 |
| `src/piano/`、`src/samples.js` | 鋼琴取樣 |
| `build.mjs` | 裁切字型並打包成單一檔 |

## 重剪鋼琴取樣

`src/piano/` 的取樣只留樂譜用得到的長度。改了樂譜而不夠長時,`npm run build` 會停下來,列出哪個音要幾秒。原始的取樣(每個約 7.5 秒)在這個 repo 的 commit `43489c8`,`piano/` 目錄。以 `A4` 剪成 5 秒為例:

```bash
ffmpeg -i A4.mp3 -t 5 -ac 2 -ar 24000 -b:a 48k -map_metadata -1 src/piano/A4.mp3
```

取樣率 24 kHz 就夠: 原始取樣在 10 kHz 以上幾乎沒有聲音(實測,抽查 `Ds4` 與 `C6`,2026-12-25)。

## 授權

- three.js r160: MIT。
- LXGW WenKai TC、Parisienne: SIL Open Font License 1.1。
- 鋼琴取樣: Salamander Grand Piano,Alexander Holm,[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/),經裁切、淡出與重新壓縮。
- 〈The First Noel〉: 英國傳統耶誕頌歌,公有領域;鋼琴編排是自己寫的。

three.js 與字型的授權全文附在成品開頭的註解裡;取樣的標示在註解與「全詩」頁的最下方。
