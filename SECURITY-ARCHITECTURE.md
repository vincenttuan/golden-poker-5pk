# 5PK 安全與多人效率

## 信任邊界

GitHub Pages 只負責登入、保牌選擇、動畫與音效。Apps Script 以 Google 官方 accounts:lookup 驗證 Firebase ID token，再核對專案、UID、到期時間及 Google 登入來源。每次扣分、發牌、換牌、比倍、收分與每日獎勵均在後端計算。瀏覽器不能送入餘額、牌組、時間或玩家 UID。可在 deal 命令附上正整數 bet；後端以自己的餘額取 min，並將實際押分鎖定在該局，換牌與比倍不可修改。

Firebase `accounts/{uid}` 為單一帳號的原子更新範圍：`game` 保留私密牌組，`public` 只含已翻開的牌與顯示欄位。用明確 allow-list 建立 public，不直接展開 private。規則拒絕全部客戶端寫入，只讓經驗證的 Google 玩家讀取自己的 public。舊版 players、後端測試資料、其他帳號和父層全都不可讀。

## 固定資料量與並行

- 用 UID 直接定址，不掃描全部玩家；正常動作一次帳號 GET、一次條件 PUT，另一次 Google token 驗證。
- Firebase ETag + If-Match 執行 compare-and-set；不同 UID 不共用鎖。同一 UID 衝突最多嘗試三次，絕不無條件覆寫。
- `receipts[requestId]` 與 `acks[requestId]` 為直接索引，最多 16 筆。查詢平均 O(1)，固定上限使序列化與清理成本不隨遊戲歷史增加。
- 回執保存 canonical action/revision/payload。相同 ID 搭配不同內容被拒絕；被淘汰的舊請求仍會因單調遞增 revision 被拒絕，不能再扣分或重領。
- 扣分、完整牌局、公開投影、操作回執一起原子寫入，不存在「扣了分但沒存牌」或「有回執但分數未更新」。
- 請求上限 12 KB、牌組最多 52 張、固定五張保牌、比倍最多五次；每帳號成功操作至少間隔 220ms。
- 網路和資料庫索引的實際耗時不能宣稱嚴格 O(1)。已驗證的是每次操作涉及的帳號數與資料大小有固定上限。

## Hash 的使用

操作回執使用鍵值索引，不必為了查找再計算密碼學 hash。洗牌使用只存於 Apps Script Script Properties 的密鑰，配合 HMAC-SHA256 與 rejection sampling 產生抽樣值，Fisher–Yates 洗牌避免取餘數偏差。密鑰與 OAuth token 不回傳前端、不提交 Git。使用者送來的 hash 不能證明分數或牌面可信；可信性來自伺服器計算和原子提交。

## 操作順暢與恢復

保牌在本機立即回應，只在換牌時送出一次；按鍵音與蓋牌立即顯示。前端只訂閱自己的 public 和一個小型服務狀態，不訂閱整個玩家集合。Firebase stream 一旦收到該 requestId 的提交回執，就可開始短版開牌動畫，不必多等 Apps Script HTTP 轉址。沒有回執前不顯示假分數或假結果。

待確認的命令保存在 sessionStorage（不存 token），逾時不丟失原 requestId。確認上次操作會重送原命令；重整可接續，另一分頁的較新版本不會被較慢的舊 HTTP 回覆覆蓋。網路異常禁止開新局，不以本機結果覆寫雲端。重複相同畫面不重建 DOM，減少閃爍和焦點丟失。

## 舊資料遷移

正式切換前先部署唯讀規則封住舊版寫入。玩家首次進入新後端時只遷移自己的資料，保留餘額、局數和每日日期，註記 client-prototype / unverified。舊版 holding 已暴露牌組，因此退回該局 10 分並結束；win/guess 待收分直接入帳。舊資料保留，無效資料拒絕自動遷移，不覆蓋、不重新送 1000 分。試玩期間的歷史分數無法追溯證明未遭修改。

## 容量與尚存限制

Apps Script 仍有平台容量上限。2026-12-17 查閱官方文件：一般 Gmail 帳號 URL Fetch 20,000 次/日，每使用者同時執行 30 次。以擁有者身分執行的遊戲後端也要考慮同帳號小瑪莉的資源使用。新專案和無全域鎖不會增加帳號配額。每次有效動作通常用三次 URL Fetch，因此 20,000/3 僅是排除其他使用量、重試與初始化的理論上限，不能當作可用容量承諾。

沒有宣稱防 DDoS、App Check 或大規模壓測完成；大量無效呼叫仍可能耗盡平台配額。若正式活躍玩家增加，應保留同一命令介面改用 Cloud Run/Functions，加入可驗證 App Check、邊緣限流和觀測。不得為了負載回退到前端計分。

## 驗證

`npm test` 包含牌型、後端狀態、token claims、原子衝突、回執淘汰、重送與延遲回覆。1,000 個模擬帳號各進行一動作，驗證每人固定一次帳號讀取和條件寫入；這不是 1,000 人真實同時在線的壓測。

`npm run test:rules` 對隔離的 RTDB Emulator 執行 88 個權限斷言：自己公開資料可讀、他人與私牌不可讀、所有前端寫入/刪除/根節點多路更新不可行。部署前另執行 Apps Script `verifyBackendRuntime` 驗證實際 OAuth、ETag、拒絕過期寫入與回執行為。

參考：[Firebase 條件更新](https://firebase.google.com/docs/database/rest/save-data#section-conditional-requests)、[Apps Script 配額](https://developers.google.com/apps-script/guides/services/quotas)。

## 可調押分（2.1.0）

＋10／－10只改本機待發牌金額，不新增後端請求。deal 把押分、扣分、牌組與回執一次原子提交；public.bet 是本局／上局實際押分，準備下一局時 UI 顯示 min(bet, credits)。發牌後即使餘額為 0，本局仍以已扣款押分計算獎金。正常按鍵下限 10，若上局或餘額低於 10 則保留較小值；不足額不取整十。最大押分以 JavaScript 安全整數除以最高 32,000 倍獎金預留界線，避免計算失真。舊有 10 分牌局與未確認操作仍可接續，不重設帳號。

贏牌後可直接送 guess（大／小），同一次原子提交完成抽牌及結算，不需先送 double，因此每次挑戰少一個 API 往返。後端只接受 win/guess 狀態，最多五次；舊版 double 命令保留以接續尚未完成操作。點選不要的牌，上移與金框即時回饋，不新增資料庫請求。

2.1.1 將初次發牌 held 預設為 true。UI 選中的牌表示不要（held=false），draw 命令仍傳 held 布林陣列，伺服器契約與權限不變。登入採內建 dialog 自動顯示，Google popup 僅從使用者按鈕觸發，不自動跳轉或循環重開。

## 收分顯示預覽（2.2.0）

collectionPreview 與可信任 state 分離，收分動畫與原本 collect 命令並行。兩者完成前 busy 都鎖定遊戲操作；後端失敗會取消 frame 並清除預覽，訂閱更新在 busy 期間暫存並於結束後套用較新 revision。切換帳號取消動畫，背景跳過剩餘動畫仍等待原命令。收分不新增 API 或資料庫操作，不改後端權限。


## 監控與有界稽核 v1

帳號內 `monitor.audit` 是成功交易的權威紀錄，與原牌局同一CAS，固定32槽，索引revision%32；monitorPlayers與auditEvents是白名單衍生副本，依序以UID的ETag更新，失敗不回滾已完成牌局。一般人不能讀監控資料，開發者只能讀摘要、指定UID稽核及presence，不能讀accounts父層或透過client修改分數。摘要集合讀權限依跨三款總覽要求對開發者開放；規模增加時應限制監控分頁，避免下載與連線配額增加。

既有帳號啟用不更動game/public/revision；auditSince之前無紀錄，baseline代表當時餘額。風險提示是待檢查訊號，不等於作弊判定。無效或未驗證請求不新增稽核，以免攻擊者灌爆記錄；此版不提供全量攻擊日誌。最新結果只追蹤啟用後的draw，不能用舊結果推測歷史結算時間。

本版99項單元測試、279項模擬器權限斷言及26項正式降權唯讀檢查；正常每局命令新增固定4次監控RTDB請求、每筆帳號稽核大小有界。測試中的1000帳號只驗證定址與原子操作結構，不是生產併發壓測。
