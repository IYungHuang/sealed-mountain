# 接手：場地

2026-12-24 寫。進度以 git 為準。先讀這份與 [story.md](story.md)，看 [art-direction.md](art-direction.md) 是否已定案，再讀 [backlog.md](backlog.md)、[arena-kit.md](arena-kit.md)、[arena.md](arena.md)、[maps-and-camera.md](maps-and-camera.md)。

## 現況

- `main` 在 GitHub 上是 `bf5c8bb`；之後只有文件提交，在本機。
- 沒有做到一半的程式。最近一次完整測試只有一項浮點誤差沒過，修好後單獨重跑通過。
- 已完成：場地的規則層（`src/rules/arenas/`、`decks.ts`、`test/arenas.spec.ts`）、主角與敵人同一套元素、漸進抗性、敵人忍不住的四段提示。
- 場地的畫面還沒開始：`client/game/terrain.js` 仍寫死閘門場的石橋、岩塊與梯子。

## 下一步

照 `backlog.md`「現在：場地」的順序。第一個工作是 `CameraSpace`：把 `client.js` 的 `crowding()` 與各鏡頭裡寫死的邊界，改成由場地資料提供。**這一步畫面不能變**，用鏡頭紀錄逐幀比對。

第一張給使用者看的，是左前角的完成品質。灰盒只供內部檢查，不拿給使用者看。

## 使用者的決定

- 這只是一關的魔王場景。場景、人物、服飾、道具、裝備都要先有介面與抽象類別，新增內容只加子類別或資料。
- 風格化，不走寫實；不做手機；沿用 Three.js 與 WebGPU。
- 參考《神諭》的場地邏輯與《33 號遠征隊》的運鏡。場地要給玩家取捨，但不能什麼都有。
- 戰鬥畫面不放說明文字；教學放在教學關。
- 不用向量插畫，不拿積木般的幾何體當成品。
- 執行中不增減燈光、不切換 `castShadow`。
- 不要天生全有全無的數值；數值與「孤注」等場地做完再說。

## 要先問使用者

- push、合併到 `main`、部署。每次同意只涵蓋當次說明的提交。
- 下載任何檔案（說明名稱、來源、大小）。

## 做事方法

- 測試分三份同時跑：`npx vitest run --shard=N/3 --maxWorkers=2 --testTimeout=100000`，約 80 秒。機器忙的時候 `golden` 會逾時，單獨重跑即可。跑測試時不要改 `src`。
- 重構規則後 `test/golden/trace.json` 不能變；刻意改平衡才用 `npx tsx test/golden/trace.ts` 重錄。
- 只測物理規則的 spec 開頭匯入 `./plain.js`，天生抗性才不會影響它。
- 改 `client/gfx/fx.glsl` 後跑 `npm run shaders`，再用 prettier 整理 `fx.tsl.js`。
- 用戶端 `.js` 不經型別檢查，要實際開瀏覽器看過才算完成。

## 本機工具（`.local/`，不進 git）

- `sm/`：開瀏覽器的共用函式與鏡頭紀錄基準（`*-k0.json`）。
- `elem/pc.mjs`、`pcv.mjs`：四段提示的截圖與錄影；`hs.mjs`：元素場景；`rb.mts` 等：平衡比較。
- `rig/rooms-cheat.ts`：多了 `cheat` 動作的伺服器，只給截圖用，**不可放回 `server/`**。
- 腳本裡的相對路徑照原本的暫存資料夾寫，搬到新位置要先核對。

## 等試玩回饋

四段提示夠不夠急、火痛不痛、站位有沒有讓人猶豫、聲音是否合適（聲音沒有人聽過）。
