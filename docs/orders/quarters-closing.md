# 礦工住處：收尾

使用額度快用完。`14b3dfa` 之後還有兩個檔案沒提交（`client/world/quarters.js`、`tools/world/build_quarters.py`）。

1. 把手上的西牆、牆頂亮洞修到能跑、不報錯的狀態就停，不再加新東西。修不完就還原那一部分，寫明沒做。
2. 跑 `npx tsc --noEmit` 與這一關自己的測試。三格勝率 300 場沒跑完就寫「沒跑」，不要用少的場次代替。
3. 全部提交（不要 push）、停掉自己開的服務。
4. 在 `docs/orders/quarters.md` 最後加一節「目前進度」：`quarters-review-4.md` 三項畫面修正各自的狀態（附圖的位置）、勝率、下一步的第一個指令。

合併由主控方做，現在先不合。
