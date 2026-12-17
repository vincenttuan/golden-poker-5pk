# 金撲克 5PK

以台灣早期電子撲克為靈感的復古遊戲：深藍 CRT 畫面、點選不要的牌、原創方波／三角波電子音效。不是特定原廠 ROM 的重製。

- 遊戲：https://vincenttuan.github.io/golden-poker-5pk/
- 原始碼：https://github.com/vincenttuan/golden-poker-5pk
- 與小瑪莉相同，以 GitHub Pages 提供遊戲網頁；直接 Google 登入，Firebase 儲存個人進度。

## 本版規則

- Google 登入，每個 UID 首次初始化 500 分；再次登入不補發。
- 預設押 10 分，發牌前可按＋10／－10調整。下一局押分＝min(上一局實際押分, 目前積分)，不足 10 分也可押剩餘積分；0 分不可開局。發五張，預設保留全部；點選不要的牌，牌面上移並顯示「換掉」。再點一次取消，按換牌只換掉選中的牌，沒選牌則按確定保留全部。每局換牌一次。
- 52 張、沒有鬼牌；同一副牌換牌，不重新抽到已丟棄的牌。
- J 以上一對起獎，依畫面倍率只計最高牌型。得分不另退押分，按收分入帳。
- 贏牌後直接按「大／小」比大小，或按「收分」：A、2～6 為小，8～K 為大，四張 7 排除。猜錯本次得分歸零；最多五次。
- 每帳號每日手動領取 150 分，台灣時間 00:00 換日；新帳號當天也可以領。牌局未完成時不領取。
- Firebase Realtime Database 同步積分及未結束的牌局；選牌在換牌時提交，未提交的選牌不跨裝置同步。

## 專案與本機開啟

- Firebase：`golden-5pk-vincenttuan`
- Web App：`1:644110469594:web:70ded976f64772e080d8e3`
- 預設資料路徑：`accounts/{uid}/public`，每人只能讀取自己的顯示資料；所有寫入由安全後端完成。
- `npm test`：規則與存檔服務測試。
- `npm run serve`：`http://localhost:5175/`，真實 Google 登入及 Firebase。請使用已授權的 localhost 網域。

第一次按鍵後啟用聲音；右上角切換音效、CRT、全螢幕，玩法內可調音量及試聽。手機內嵌瀏覽器可能限制 Google 登入，請在 Chrome／Safari 開啟。

## 程式結構

- `dist/engine.js`：純牌型、洗牌與狀態轉換。
- `dist/secure-service.js`：Apps Script 命令傳輸、Realtime 提交確認、逾時恢復。
- `server/game.js`：後端計分、固定容量回執、每帳號原子提交。
- `server/apps-script-adapter.js`：Google token 驗證、Firebase ETag 寫入、HMAC 隨機抽樣。
- `dist/app.js`：UI、登入、顯示與動畫。
- `dist/sound.js`：即時合成音效，沒有原機錄音或外部音訊檔。
- `dist/cards.js`：牌面、點數與原創 SVG 人像。
- `database.rules.json`：只允許玩家讀自己的公開牌局，拒絕全部客戶端計分寫入；在線狀態另設有界權限。
- `SECURITY-ARCHITECTURE.md`：安全邊界、多人效率、O(1) 定址、遷移與平台限制。

## 安全版本切換

安全版已於 2026-12-17 正式上線，驗證紀錄見 `apps-script/deployment.json`。後端計算牌組、輸贏、積分及每日日期；UI 只送動作、押分與選牌。網站維持 GitHub Pages，Google 登入維持 Firebase。

既有試玩分數保留並標示未驗證來源；未完成的舊發牌退 10 分，待收獎分自動收分，避免沿用已暴露的牌組。沒有付費、現金或獎品兌換功能。

詳見 [安全與效能設計](SECURITY-ARCHITECTURE.md)、[部署步驟](apps-script/DEPLOY.md)。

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

未登入時自動顯示網站內建的置中登入視窗；使用者點「Google 登入」才開啟 Google 帳號選擇。等待 Firebase 確認既有登入後才決定顯示，避免已登入玩家看到登入視窗；登入成功即自動關閉。

## 收分動畫與版本（v2.2.0）

畫面上方「經典遊藝場」旁顯示版本號。按收分後，WIN 逐步減少、CREDIT 同步增加，搭配跳分音及亮框。速度沿用小瑪莉：1–50 分 ×1、51–150 分 ×2、151–300 分 ×3、301–500 分 ×4、501 分以上 ×5；大獎分批跳分，最後五分逐點收尾，正常顯示約 0.48–3.2 秒。低幀率會追上進度，不讓大獎變成漫長等待。

動畫與後端收分同時開始；動畫只是顯示預覽，必須收到伺服器確認才顯示已收分並開放下一局。網路較慢時顯示確認中，失敗時恢復真實分數；切到背景或偏好減少動態效果時省略動畫。動畫更新只改數字欄位，不增加資料庫請求。


## 倍率更新（v2.2.1）

同花大順 1,000、同花順 100、四條 40、葫蘆 10、同花 7、順子 5、三條 3、兩對 2、大一對 1 倍。大一對只限 J、Q、K、A，10 以下一對為 0 分。

例如同花大順押 10 分得 10,000 分，押 20 分得 20,000 分。畫面與後端使用同一倍率表；已結算的待收獎分維持原金額。

## 特殊牌型（v2.3.0）

三條 3 為 33 倍：三張 3 加兩張不同點數、且不是 3 的散牌，押 10 分得 330 分。其他三條維持 3 倍；333 加一對仍是葫蘆 10 倍，3333 仍是四條 40 倍，只計一種牌型，不疊加獎分。

## 背景音樂（v2.3.0）

原創 100 BPM 復古電子循環曲，以柔和低音、分解和弦及方波旋律搭配遊戲。右上角 ♬ 單獨開關背景音樂，♪ 單獨開關音效；共用玩法中的遊戲音量並記住瀏覽器偏好。第一次真實點按後播放，背景分頁暫停，回到前景接續。音訊僅提前約 0.18 秒排程，關閉時停止待播放音符及計時器，不新增網路或資料庫請求。

## 排行榜（v2.3.0）

與小瑪莉相同，以目前 CREDIT 積分列出前 100 名，同分並列、後續跳號，0 分也列入。顯示 Google 名稱與頭像、標示自己；不公開 email 或私密牌組。未收取 WIN 不計入排名。玩家重新登入或下次操作後建立／更新排名。

後端提交帳號後才更新 `/leaderboard/{uid}` 投影，透過 UID 直接存取與版本／ETag CAS 防止延遲請求覆蓋新分數，最多三次重試，無全域鎖。RTDB 回執讓遊戲不必等待排行榜更新；排名失敗不影響已完成的牌局，下次登入或操作修復。排行榜允許短暫延遲，不作為結算來源。

僅開啟排行榜且頁面可見時訂閱 `orderByChild('credits'), limitToLast(100)`；關閉、切到背景或切換帳號即解除。伺服器建立 credits 索引，規則強制已驗證 Google 登入、最多 100 筆及正確排序，拒絕所有前端寫入。索引查詢為 O(log N + 100)，不能宣稱排序／全域排名是 O(1)；每局固定只處理自身 UID，無全玩家掃描。

## 積分發放（v2.3.2）

新帳號首次 500 分、每日 150 分。既有帳號餘額與領取日期不重設，當日已領過舊獎勵的帳號不可再領。新舊帳號都在下次符合每日領取條件時獲得 150 分。

已移除單機試玩、模擬帳號及本機預覽 API。開發伺服器與正式網頁都必須 Google 登入，由雲端判定積分與牌局；不提供離線模式。

## 開發者在線狀態（v2.3.2）

與小瑪莉使用相同開發者身份：已驗證 Google 帳號 vincenttuan@gmail.com。只有該帳號能在排行榜查看其他玩家的「在線／離線」，一般玩家無法讀取他人狀態。背景分頁仍視為在線；關閉／斷線由 Firebase onDisconnect 標記離線，斷線偵測可能稍有延遲。

每個分頁使用不同連線 ID，先註冊斷線清除才寫入；每帳號最多 8 個固定連線槽（連線 ID 與布林狀態），不能寫積分或冒用其他 UID。開發者僅在排行榜開啟、連線且頁面可見時訂閱畫面最多 100 位玩家，關閉立即解除；不讀全體玩家、不輪詢、不為每次出牌增加請求。在線狀態只是連線提示，不用於計分或作弊判定。

## 大廳共用登入（v2.4.0）

上方大廳連結與三款遊戲使用同分頁切換。一次 Google popup 透過 `dist/arcade-auth.js` 在三個原有 Firebase 專案各自登入，Google access token 僅用於記憶體中的同步，不經 URL、日誌或自訂儲存；Firebase SDK 以 browserLocalPersistence 保存各專案登入。5PK app name 為 `golden-poker-5pk`，舊 default session 以同專案 updateCurrentUser 複製後清除舊 slot，保留 UID、積分與牌局。已登入舊版的玩家需按「同步三款登入」一次串接其他遊戲。

同步完成才關閉登入視窗，部分失敗顯示具體錯誤並可重試；「三款一起登出」清除三款共用登入。各遊戲資料與後端驗證仍獨立，登入同步不代表積分互通。共用來源由 arcade-lobby 專案維護，本 repo 發布自己的模組副本。

### 共用 Google 授權修正（v2.4.1）

三款遊戲統一從小瑪莉的 Google OAuth 入口開啟帳號視窗，再各自登入原 Firebase 專案。模組回傳目前遊戲的 Firebase user，5PK 後端仍驗證自己的 project audience 與 UID；積分、資料庫權限及遊戲規則未變動。

### LINE 外部瀏覽器（v2.4.2）

LINE 內直接開啟不帶參數的遊戲網址，會在 Firebase 初始化前自動嘗試開外部 Chrome（Android intent／iOS Chrome scheme），1.5 秒後若未曾離開前景，再請 LINE 以 openExternalBrowser=1 開啟外部瀏覽器。帶此標記返回 LINE 時不再自動跳轉，也不啟動 Google OAuth。保留用 Chrome／預設瀏覽器開啟及複製網址按鈕；外部瀏覽器則照常登入。實際自動跳轉受 LINE 與手機設定限制，被阻擋時需手動點按。

## 開發者監控（v2.5.0）

共同介面：https://vincenttuan.github.io/small-mary/monitor.html 。只有已驗證 Google 登入的 `vincenttuan@gmail.com` 可讀；5PK 此版只提供監看，沒有發分、停權或轉分介面。資料庫規則仍拒絕所有客戶端計分與監控資料寫入。

`monitorPlayers/{uid}` 提供已提交的押分、餘額、待收分、牌局階段、最近換牌結果與來源；未提交的加減押分及選牌不會上雲。`auditEvents/{uid}` 包含固定32格成功交易，按revision排序；較舊紀錄會淘汰。`presence` 是連線訊號，非可信交易證據。監控視窗使用小型摘要集合，不能直接讀取任何人的私密牌庫。

既有玩家從啟用當下餘額建立baseline，`auditSince`是稽核起點，過去無紀錄不推測。sources：baseline為起始餘額、spent為押注扣分、collected為已收分、daily為每日領分、gameNet=collected-spent、unexplained為未能對帳差額、legacy是baseline中未驗證來源部分（不可再加總）。累積數值超出安全整數時省略sources並標記counter-overflow，不中斷遊戲。舊版migration分數持續標為legacy-unverified。

交易事件與帳號在同一ETag CAS寫入，重送不重複增加；監控投影失敗保留權威紀錄，登入或下一命令可修復，revision防延遲倒退。每UID新增固定兩個投影的讀寫（正常4個RTDB請求），沒有全域鎖或每局掃全玩家；玩家Realtime回執先於投影發出。免費平台配額仍有限，監控不是無限容量承諾。

後端部署後於Apps Script編輯器執行 `initializeMonitorSnapshots`，每次最多20個帳號，complete=false再執行；只加入監控metadata與摘要，不更改game/public/revision。初始UID列舉只在這個維護操作使用，平常遊戲不掃全庫。完成會保留原serviceStatus欄位並加入monitorEnabled/schema/capabilities/historyLimit。正式已初始化5位玩家。

`node scripts/verify-monitor-live.cjs` 使用既有CLI授權在記憶體內做唯讀檢查，以Firebase auth_variable_override降權驗證正式規則（不是新建真實登入帳號），核對摘要、私密欄位排除與32筆上限，不寫任何玩家資料。管理員限制權限機制參考：https://firebase.google.com/docs/database/admin/start#authenticate-with-limited-privileges 。
