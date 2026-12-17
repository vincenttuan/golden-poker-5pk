# 安全部署與復原

## 2026-12-18 額度優化發布窗口

本次是既有後端更新，以下限制優先於後面的初次部署流程：

- 等整合聊天通知 5PK 部署窗口，才操作正式 Apps Script；單次可用不代表每日額度已重設。
- 先執行 `verifyQuotaPureRuntime()`（0 UrlFetch / 0 Properties / 0 Cache）。
- 再執行一次 `verifyQuotaIsolatedCas()`（正常最多 5 UrlFetch、1 Properties 讀取），只碰獨立 backendChecks 路徑；任何錯誤即停，不補跑舊完整 runtime 或自動重試清理。失敗日誌會保留測試路徑與完成步驟，需如實回報。
- 通過後更新原 Web App deployment 的版本與紀錄，端點、執行身分及權限不變。未完成驗收前不推送後端候選到 main。
- 本輪不重跑 setup/enable/backfill、不改 rules/遊戲啟用設定、不新增 scope/trigger、不啟用轉帳、不操作真人牌局。需要額外雲端步驟時先與整合聊天協調呼叫預算。
- 詳細本地呼叫計數、故障邊界及驗收限制見 `../PERFORMANCE.md`。

Firebase 專案固定 `golden-5pk-vincenttuan`；Apps Script 專案為「金撲克 5PK 安全計分」，擁有者 `vincenttuan@gmail.com`。勿操作小瑪莉專案。

1. `npm ci`、`npm test`、`npm run build:backend`。產出 Code.gs 必須與 server 原始碼相符。
2. 在 Apps Script 編輯器貼入 Code.gs 及 appsscript.json。資訊清單僅含 external_request、firebase.database、userinfo.email。新的 OAuth 權限需由擁有者確認。
3. 執行 `verifyBackendRuntime`。只建立獨立 backendChecks 測試資料；需顯示 verified、hiddenDeck、staleWriteRejected、duplicateSafe 全部 true。
4. 部署為「網頁應用程式」，執行身分為擁有者，存取任何人。公開端點內仍必須逐次驗證 Firebase Google ID token；不以公開 URL 作為驗證憑證。
5. GET /exec 應回傳 service golden-5pk-secure-game/version 2。未開啟 GAME_ENABLED 時 POST 必須回傳 maintenance。未登入、錯誤 token、額外欄位及非法保牌必須拒絕。
6. 部署規則：`npx firebase-tools deploy --only database --project golden-5pk-vincenttuan --non-interactive`。這一步立即關閉舊版前端寫入與私牌讀取。
7. 將新版推送 GitHub main，等待 Pages workflow 成功。不得把舊前端存檔服務重新開放。
8. 將部署視窗的 /exec URL 記入 deployment.json，再以 `node scripts/configure-backend.cjs` 設定 serviceStatus/apiUrl，執行 enableBackend 開放前端操作。啟用函式會拒絕 /dev URL；不可使用編輯器的 getService().getUrl() 當作正式網址。
9. 驗證正式 HTTP 拒絕未授權請求、Firebase 禁止直接讀私牌／寫分。以 Google 登入遊玩，檢查分數、同日領取、重新整理及多分頁同步；記錄實際觀察與未測項目於 deployment.json。

本機規則模擬器：

```powershell
npx firebase-tools@14.7.0 emulators:exec --only database --config firebase.emulator.json --project demo-golden-5pk "npm run test:rules"
```

這個固定版本與開發機 Java 21 相容。正式部署可用最新 CLI；測試升級需同步檢查 Java 要求。

復原：先在 Script Properties 設 GAME_ENABLED=false，再由管理端將 serviceStatus/gameEnabled=false。保留所有 accounts 與 players，修正後重新測試並部署；不可回退成客戶端可寫規則，也不可刪除帳號重發起始分數。後端改版需更新 Web App deployment 的 version，僅修改編輯器不會更新已部署版本。

多玩家容量與配額見 SECURITY-ARCHITECTURE.md。首次 init 遷移只讀該 UID，不批次掃描或重建所有帳號。
