# 金撲克 5PK

以台灣早期電子撲克為靈感的單人試玩版：深藍 CRT 畫面、保牌實體鍵、原創方波／三角波電子音效。不是特定原廠 ROM 的重製。

- 遊戲：https://vincenttuan.github.io/golden-poker-5pk/
- 原始碼：https://github.com/vincenttuan/golden-poker-5pk
- 與小瑪莉相同，以 GitHub Pages 提供遊戲網頁；直接 Google 登入，Firebase 儲存個人進度。

## 本版規則

- Google 登入，每個 UID 首次初始化 1,000 分；再次登入不補發。
- 每局固定押 10 分，不加押。發五張，選擇保留 0～5 張，換牌一次。
- 52 張、沒有鬼牌；同一副牌換牌，不重新抽到已丟棄的牌。
- J 以上一對起獎，依畫面倍率只計最高牌型。得分不另退押分，按收分入帳。
- 可選比倍：A、2～6 為小，8～K 為大，四張 7 排除。猜錯本次得分歸零；最多五次。
- 每帳號每日手動領取 200 分，台灣時間 00:00 換日；新帳號當天也可以領。牌局未完成時不領取。
- Firebase Realtime Database 同步積分及未結束的牌局；hold 選擇在換牌時提交，未提交的保牌選擇不跨裝置同步。

## 專案與本機開啟

- Firebase：`golden-5pk-vincenttuan`
- Web App：`1:644110469594:web:70ded976f64772e080d8e3`
- 預設資料路徑：`players/{uid}`，每人只能讀寫自己資料。
- `npm test`：規則與存檔服務測試。
- `npm run serve`：`http://localhost:5175/`，真實 Google 登入及 Firebase。請使用已授權的 localhost 網域。
- `http://127.0.0.1:5175/__preview`：隔離的本機 UI 測試模式，不登入、不連 DB；重整重設。這個路徑由本機 server 注入，線上版本不存在。

第一次按鍵後啟用聲音；右上角切換音效、CRT、全螢幕，玩法內可調音量及試聽。手機內嵌瀏覽器可能限制 Google 登入，請在 Chrome／Safari 開啟。

## 程式結構

- `dist/engine.js`：純牌型、洗牌與狀態轉換。
- `dist/game-service.js`：動作介面與 Firebase transaction adapter。
- `dist/app.js`：UI、登入、顯示與動畫。
- `dist/sound.js`：即時合成音效，沒有原機錄音或外部音訊檔。
- `dist/cards.js`：牌面、點數與原創 SVG 人像。
- `database.rules.json`：原型版 UID 隔離與基本欄位檢查。
- `SECURITY-ROADMAP.md`：已知弱點及 Apps Script 遷移規格。

## 試玩版界線

目前前端仍決定牌組、輸贏、積分及每日日期。資料庫有帳號隔離，但尚不具備可信任計分或防作弊能力；這是使用者指定的試玩範圍。請保留安全議題，後續以伺服器計分取代前端寫入。沒有付費、現金或獎品兌換功能。

Firebase SDK 參考：
- https://firebase.google.com/docs/auth/web/google-signin
- https://firebase.google.com/docs/database/web/read-and-write

## GitHub Pages 部署

主要部署來源為 GitHub `vincenttuan/golden-poker-5pk` 的 `main` 分支。
`.github/workflows/pages.yml` 在每次推送後執行 `npm test`，測試通過才發布 `dist/`。
只上傳遊戲靜態檔案；開發腳本、Firebase 規則與文件不會成為 Pages 網站內容。

Firebase Google 登入已授權 `vincenttuan.github.io`。OAuth 回呼維持 Firebase 自有網域。
修改規則或 Auth 設定後需另外執行：

```powershell
npx -y firebase-tools@latest deploy --only auth,database --project golden-5pk-vincenttuan --non-interactive
```

早期 Sites 私有預覽不再作為主要入口，往後請使用上方 GitHub Pages 網址。
