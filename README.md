# 雪夜小屋

平安夜的動態雪景：雪中小屋、壁爐微光、星河，與極遠處似有若無的城市。以 Three.js 製作，配鋼琴版 The First Noel。

用瀏覽器打開 `index.html` 所在的網站即可（需要透過網站伺服器，直接點兩下檔案時鋼琴取樣可能載入不了）。

- 右下角可以換段、讀全詩、開關琴聲、調音量
- 場景裡有些東西可以點點看

## 檔案

| 檔案 | 內容 |
| --- | --- |
| `index.html` | 頁面與樣式、全詩文字 |
| `page.js` | 開場、換段、點擊流程 |
| `scene.js` | Three.js 場景與六個鏡頭 |
| `music.js` | 琴曲編排與播放 |
| `santa.js` | 雪橇與賀詞的貼圖 |

## 授權與來源

- The First Noel：傳統聖誕頌歌，旋律屬公共領域，鋼琴編排為本專案自編
- 鋼琴取樣：Salamander Grand Piano，Alexander Holm，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)，經裁切與淡出
- Three.js r160：MIT 授權，見 `THREE-LICENSE.txt`
