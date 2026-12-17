> 此文件保留試玩版歷史議題；目前實作與限制請見 SECURITY-ARCHITECTURE.md。正式啟用狀態以 apps-script/deployment.json 為準。

# 5PK 試玩版安全議題與 Apps Script 遷移

使用者明確要求先提供前端運算、Firebase 存檔的可玩原型。本文件記錄尚未解決的問題，不表示目前已具備伺服器防作弊。

## 已知議題

| ID | 優先級 | 現況與風險 | 移轉後驗收 |
|---|---|---|---|
| SEC-01 | P0 | 本人可直接寫自己的 credits、win，能從開發者工具修改積分。 | 客戶端寫入全部拒絕；只有已驗證的後端可計分。 |
| SEC-02 | P0 | 剩餘 deck 及 RNG 在客戶端可見，可預知換牌或修改抽牌。 | 牌組與隨機來源留在後端，只回傳已揭露手牌。 |
| SEC-03 | P0 | 首次 1000、每日 200 與 lastDaily 仍由客戶端提交；裝置時間可修改。 | 首次發分永久收據；伺服器時鐘依 Asia/Taipei 決定每日日期。 |
| SEC-04 | P1 | revision 與 lastRequest 避免一般重送，但不是可信任且只保留最近一筆。 | 永久或有明確保留策略的 requestId 去重與指令指紋，舊請求不得再次執行。 |
| SEC-05 | P1 | 多裝置 Firebase transaction 會衝突重試，但仍由客戶端維護 revision。 | 全域鎖或等效交易，伺服器驗證 revision／roundId，禁止重複結算。 |
| SEC-06 | P1 | UID 有隔離、基本型別／餘額界限，但沒有完整牌局轉移與所有欄位 schema 驗證。 | 遷移後 rules 只允許本人唯讀；後端檢查每個 action 與 payload。 |
| SEC-07 | P1 | 未設後端頻率、配額與自動化濫用限制；Google 帳號不等於唯一自然人。 | 每 UID／全域配額與速率限制；評估 App Check；不承諾一人一帳號。 |
| SEC-08 | P2 | 未有正式稽核紀錄及可信任排行榜；原型積分可被修改。 | 有完整操作帳本；原型積分需標記為未驗證、移轉時決定保留或重設。 |
| SEC-09 | P1 | 網路斷線時交易可能稍後完成，UI 保持等待；不能靠畫面報錯推定未扣款。 | 操作收據查詢、可重試同一 requestId、逾時查核流程。 |

## 目前已保留的介面

UI 只呼叫 `service.load()`、`service.subscribe(callback)`、`service.execute(action, payload, expectedRevision, requestId)`。

支援動作：

- `deal`：無 payload，後端扣固定 10 分、洗牌、返回五張牌及 roundId。
- `draw`：`held: boolean[5]`，只能換一次，後端完成換牌與得分判定。
- `collect`：將目前 win 入帳一次。
- `double`：建立比倍待決狀態。
- `guess`：`choice: big | small`，後端抽排除 7 的牌並結算。
- `daily`：無日期／金額參數，後端自行定義每日 200。

後端要忽略或拒絕客戶端傳來的 uid、credits、win、倍率、日期、牌組。UID 必須從驗證成功的 Firebase ID token 取得。不可只解碼 JWT 或信任 email 字串。

## Apps Script 實作順序

1. 建立 `ScriptGameService`，以相同 UI 動作介面呼叫受驗證後端；傳 ID token、requestId、revision、roundId。
2. 後端使用適當的 Firebase ID token 驗證方式，檢查簽章、issuer、audience、expiry；服務帳號秘密僅保留於 Script Properties／受管理秘密儲存，不寫前端或 Git。
3. 使用 ScriptLock 序列化有限規模請求；同一 Firebase 根節點原子更新 balance、round、receipt、daily 與 audit。避免「先扣後存」的分離寫入。
4. 牌組存於客戶端不可讀取的私有路徑；公開給本人資料只包含可見牌、餘額、狀態、可執行動作。
5. 持久化首次發分與每日收據，日期由伺服器以 Asia/Taipei 算出。
6. 收分、換牌、比倍與每日獎勵均需要 requestId 去重、revision 驗證、原子寫入與中斷恢復。
7. 部署唯讀客戶端 rules，再移除舊 FirebaseGameService 寫入能力；設最小客戶端版本避免舊頁面繼續計分。
8. 通過跨帳號拒絕、重放、兩視窗同時扣款、午夜換日、斷網恢復、未揭露牌不洩漏測試，再對外擴大使用。

## 原型規則檢查範圍

未登入與其他 UID 不可讀寫；禁止刪除整個個人存檔；積分不能是負數或超過基本界限；每局 bet 固定 10。這些僅為帳號隔離與資料完整性，不足以防作弊。主動修改自己的餘額、日期、牌組依然可成功，對應 SEC-01～03，按使用者要求暫不實作可信任後端。
