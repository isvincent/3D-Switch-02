# 🔌 交換器 (Switch) 3D 立體拆解互動實驗室

以 **Three.js** 打造的網路交換器 3D 互動教材。學生可以旋轉、縮放並「拆開」一台 24 埠企業級交換器，觀察 8 大硬體模組；也能看到乙太網路訊框在網路線上移動，理解 **MAC 學習、未知單播泛洪、單播轉發、VLAN 隔離** 四大原理。內建 **繁體中文語音教學課程（含即時字幕）**、隨堂測驗，並支援 **RWD（手機／平板／桌機）** 與 **PWA（可安裝、可離線）**。

> 線上展示：`https://<你的帳號>.github.io/<儲存庫名稱>/`（部署後請替換）

---

## ✨ 功能特色

| 類別 | 內容 |
| --- | --- |
| 🧩 3D 立體拆解 | 上蓋、前面板、ASIC、CPU/CAM、主機板/PHY、電源/PoE+、風扇、底座 8 大模組；滑桿控制拆解程度，點擊元件自動聚焦並解說 |
| 📦 封包動畫 | MAC 學習、泛洪、單播、VLAN、Hub 碰撞對比；CAM 位址表即時更新 |
| 🎧 語音教學課程 | 13 章完整課程（約 6 分鐘），鏡頭、拆解與動畫隨旁白同步；可暫停、上一章／下一章、從任一章開始，自動記錄學習進度 |
| 💬 即時字幕 | 旁白逐句顯示字幕，聽障友善，也方便在安靜的教室使用 |
| ⚙️ 語音設定 | 開關旁白、語速 0.6–1.6×、音調、選擇語音角色（優先台灣中文），設定會記住 |
| 🗺️ 快速導覽 | 6 站精華導覽（約 1.5 分鐘） |
| 👨‍💻 互動角色 | 林工程師、陳技師、熱像巡檢機器人，點擊即可語音對話 |
| 📝 隨堂測驗 | 5 題選擇題，題目與選項皆可朗讀，答題後語音解析 |
| 📱 RWD | 桌機：左側遙測 + 右側面板；平板：右側面板；手機直式：底部抽屜；手機橫式：右側半寬面板 |
| 📲 PWA | 可安裝到主畫面／桌面，離線開啟；新版本自動提示更新；App 捷徑直達「語音課程」「隨堂測驗」 |
| ♿ 無障礙 | 鍵盤操作、ARIA 標籤、焦點樣式、支援「減少動態效果」設定 |

---

## 📁 專案結構

```
switch-3d-lab/
├── index.html               # 首頁（版面結構）
├── manifest.webmanifest     # PWA 應用程式資訊
├── sw.js                    # Service Worker（離線快取）
├── css/
│   └── style.css            # 版面、RWD 斷點、元件樣式
├── js/
│   ├── data.js              # 教學內容：元件、終端、測驗、導覽、語音課程旁白稿
│   ├── voice.js             # 語音引擎：切句、字幕事件、暫停/繼續、語音設定
│   ├── app.js               # 主程式：3D 場景、互動、封包模擬、播放器
│   └── pwa.js               # SW 註冊、安裝按鈕、更新提示、離線狀態
├── icons/
│   ├── favicon.svg
│   ├── favicon-32.png
│   ├── apple-touch-icon.png # iOS 主畫面圖示 (180×180)
│   ├── icon-192.png
│   ├── icon-512.png
│   └── icon-maskable-512.png
├── .nojekyll                # 讓 GitHub Pages 原樣提供所有檔案
├── .gitignore
├── .gitattributes
├── LICENSE
└── README.md
```

---

## 🚀 本機執行

Service Worker 與部分瀏覽器功能必須透過 `http://localhost` 或 `https://` 才會啟用，請不要直接雙擊 `index.html`（`file://` 仍可瀏覽 3D，但無法安裝 PWA）。

任選一種方式啟動本機伺服器：

```powershell
python -m http.server 8080
```

```powershell
npx serve .
```

然後開啟 <http://localhost:8080>。

---

## 🌐 上傳到 GitHub 並發佈 GitHub Pages

1. 在 GitHub 建立新的儲存庫（例如 `switch-3d-lab`），**不要**勾選自動產生 README。
2. 在專案資料夾執行：

```powershell
git init
```

```powershell
git add .
```

```powershell
git commit -m "交換器 3D 立體拆解實驗室：語音教學、RWD、PWA"
```

```powershell
git branch -M main
```

```powershell
git remote add origin https://github.com/<你的帳號>/switch-3d-lab.git
```

```powershell
git push -u origin main
```

3. 到儲存庫 **Settings → Pages**，Source 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，按 **Save**。
4. 約 1 分鐘後即可在 `https://<你的帳號>.github.io/switch-3d-lab/` 使用（GitHub Pages 為 HTTPS，PWA 安裝與離線功能會自動啟用）。

> 所有路徑皆為相對路徑，放在子目錄（`/switch-3d-lab/`）或自訂網域都能正常運作。

---

## 🎧 語音教學說明

語音使用瀏覽器內建的 **Web Speech API**（免費、免金鑰、不需上傳任何資料）。

| 平台 | 建議 |
| --- | --- |
| Windows | **Edge** 內建「HsiaoChen、HsiaoYu」等台灣中文自然語音，效果最佳；Chrome 亦可 |
| macOS / iOS | Safari 或 Chrome；可到「設定 › 輔助使用 › 朗讀內容 › 聲音 › 中文（台灣）」下載「美佳」等高品質語音 |
| Android | Chrome；若沒有聲音，請到系統「文字轉語音」設定安裝 Google 中文（台灣）語音 |

- 第一次播放前需要使用者點擊一下畫面（瀏覽器的自動播放限制）。
- 沒有中文語音或瀏覽器不支援時，課程仍會以 **字幕＋估算時間** 自動播放。
- 長篇旁白會自動切句，避開 Chrome 單句超過約 15 秒會中斷的問題。

### 修改課程內容

所有教學文字都在 [`js/data.js`](js/data.js)，不需動到 3D 程式：

```js
{
  title: '動作原理一：MAC 位址學習',
  goal: '交換器記錄「來源 MAC ↔ 進入埠」到 CAM 表',
  tab: 'principle',            // 切換到的面板分頁：lesson / role / structure / principle / quiz
  explode: 0.3,                // 拆解程度 0–1
  cam: { theta: 0.35, phi: 1.02, radius: 12, target: [-1.2, 1.5, 0] }, // 或用 part: 'asicModule'
  actions: [['flushCam', 200], ['sim:learn', 1800]],                   // [動作, 延遲毫秒]
  narration: '旁白稿……'
}
```

可用動作：`sim:learn`、`sim:flood`、`sim:unicast`、`sim:vlan`、`sim:hub`、`part:<元件id>`、`explode:<0-100>`、`flushCam`、`resetCam`。

---

## 📲 PWA 與更新

- 首次以 HTTPS 開啟後，網站與 CDN 函式庫會被快取，之後 **沒有網路也能使用**。
- Chrome / Edge / Android 會在標題列出現「安裝 App」按鈕；iPhone / iPad 請用 Safari「分享 → 加入主畫面」。
- **修改任何檔案後，請將 [`sw.js`](sw.js) 開頭的 `CACHE_VERSION` 加 1**（例如 `v1.0.1`），使用者開啟時會看到「有新版本可用」提示。

---

## ⌨️ 操作方式

| 操作 | 滑鼠 | 觸控 | 鍵盤 |
| --- | --- | --- | --- |
| 旋轉 | 左鍵拖曳 | 單指滑動 | ← → ↑ ↓ |
| 平移 | 右鍵或 Shift + 拖曳 | 雙指拖曳 | — |
| 縮放 | 滾輪 | 雙指捏合 | `+` / `-` |
| 回到全景 | 「回到全景」按鈕 | 同左 | `R` |
| 開關面板 | 「教學面板」按鈕 | 下滑抽屜把手可收合 | `P` |
| 課程播放 | 播放器按鈕 | 同左 | 空白鍵暫停、← → 換章、Esc 結束 |

---

## 🛠️ 技術與效能最佳化

- **Three.js r128**（UMD 版，無需建置工具）、**Tone.js** 合成音效、**Lucide** 圖示、**Tailwind CSS**（CDN）。
- 重複零件共用幾何與材質；封包結束後釋放材質，避免記憶體洩漏。
- 低效能裝置（觸控或 ≤4 核心）自動降低像素比與陰影解析度。
- 滑鼠提示 raycast 以 `requestAnimationFrame` 節流；LED 閃爍只在狀態改變時更新。
- 分頁切到背景時停止渲染與環境音；面板開啟時自動平移投影中心，讓 3D 主體維持在可見區域中央。
- 直式螢幕自動拉遠鏡頭，避免模型被裁切。

> **正式環境建議**：Tailwind 的 CDN 版本適合教學與快速部署；若要追求最佳載入速度，可改用 Tailwind CLI 預先編譯 CSS。

---

## 🌍 瀏覽器支援

Chrome / Edge 90+、Safari 15+（iOS 15+）、Firefox 90+（Firefox 桌機版的語音合成需系統已安裝中文語音）。需支援 WebGL。

---

## 📄 授權

[MIT License](LICENSE) — 歡迎老師與同學自由使用、修改於教學用途。
