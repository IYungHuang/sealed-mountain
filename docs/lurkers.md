# 巨龍與三頭犬：已經擺好的場景，與接著做的參考

使用者 2026-12-27 說這幾個場景設計得不錯。**這就是標準**：第 6、12、26 層與之後的出場照這裡的手法做。故事與各層安排見 [story.md](story.md)「貫穿全塔的兩隻」，還沒做的清單與素材見 [directions.md](directions.md)，每一場的描述性安排（提案）見 [lurkers-scenes.md](lurkers-scenes.md)。

圖是 2026-12-27 用現在的版本在遊戲裡重拍的。

## 三頭犬：第 1～4 層，暗渠鐵柵後面

![貼近水面看](img/lurkers/hound-low.jpg)
![從街上看](img/lurkers/hound-street.jpg)
![貼著鐵柵看](img/lurkers/hound-close.jpg)
![平常戰鬥的機位，右側拱口裡](img/lurkers/hound-fight.jpg)

- 平常只是柵後走過的黑影，一步一震。水車一停，水聲沒了，中間那顆頭從深處過來，下巴沉在水裡，隔著柵看人。
- 頭連耳朵八公尺，比水車高。**拱口裝不下**，只看得到半張臉。
- 眼睛是唯一亮的東西，瞳孔會跟著人；臉只被水面的反光照到一點。
- 前面掛著對岸垂下來餵牠的籃子：一個小東西就說出牠多大，也說出城裡有人知道。
- 程式：`client/set/hound.js` 的 `DrainHound`。

## 巨龍：第 11 層，水簾後面

![側臉游過去](img/lurkers/dragon-pass.jpg)
![頸子與殘像](img/lurkers/dragon-trail.jpg)
![停下來睜眼看](img/lurkers/dragon-watch.jpg)
![平常戰鬥的機位，左上的破口](img/lurkers/dragon-fight.jpg)

- 平常側臉從水簾後面游過去，拖著被水拉扯的殘像。吊橋塌掉的時候湊過來，睜眼看二十幾秒才走。
- 破口是整個畫面最亮的地方，牠是擋在亮處前面的剪影，所以不必打光也看得清楚。
- 牠擋在外頭時，水也變小。
- 程式：`client/set/dragon.js` 的 `DragonFace`，水簾是 `client/water/veil.js` 的 `Veil`。
- **待換**：現在的臉是從全身模型算出來的剪影，要換成專門的頭雕。

## 飛過的影子：第 11 層與 5→6 的路上

`DragonWing`（`client/set/dragon.js`）與 `client/gfx/matter/skyShade.js`：剪影擋掉的是主光與天光，地、牆、人、光柱一起暗下來。**這次重拍的靜止圖看不清楚**，要看動的。接手時先實際看一次，影子讀不出翼的形狀就要加強。

## 為什麼成立：新的出場照著做

1. **整隻從來不出現。** 開口一定比牠小，讓人自己想像其餘的部分。
2. **有東西可以比大小**：水車、籃子、鐵柵、觀戰的小黑翼。
3. **明暗只做一件事**：狗是暗處的一雙眼睛，龍是亮處前的一塊黑影。不要兩種混用。
4. **牠對場上的事有反應**：水車停了、吊橋塌了才湊過來，不是定時表演。
5. **先有聲音與震動，再看到東西。** 三次裡有一次只聽得到叫聲。
6. **不搶戰鬥。** 在平常機位的邊上，沒有血條、不能點，不擋危險範圍。
7. **身上不用紅橘色**，那是危險範圍的顏色。

## 怎麼加新的一處

寫一個 `Lurker`（`client/set/lurker.js`）的子類別：`build` 長相、`pose(near, walk, breath)` 三種狀態怎麼擺、`lures(event)` 哪些事引牠過來；聲音登記在 `client/game/audio/voices.ts`，類別登記在 `client/set/index.js`。核心不用改。

| 層  | 建議沿用                                                                     |
| --- | ---------------------------------------------------------------------------- |
| 6   | 狗的「暗處」手法：地面鐵柵下只有鼻子、白氣與柵條的震動                       |
| 12  | 狗：三個洞口三個頭，用同一個身體的節奏一起呼吸，讓人慢慢發現是同一隻         |
| 26  | 龍的「亮處前的黑影」：東牆長縫的黃銅光被慢慢遮掉；打贏後那一片黑裡睜開一隻眼 |

## 怎麼看

開 `?stage=oldtown` 或 `?stage=shaft`，先在主控台執行 `localStorage.setItem('bossCineDebug', '1')` 再重新整理，進場後：

```js
const tell = (e) => __BOSS_CINE__.stage().terrain.tell(e)
tell({ type: 'power', id: 'wheel', on: false }) // 水車停，狗湊過來，約十秒
tell({ type: 'beckon', id: 'dragonface', on: true, snap: true }) // 龍停下來看
tell({ type: 'stroll', id: 'dragonface' }) // 龍游過去
tell({ type: 'stroll', id: 'dragonwing' }) // 影子掃過
__BOSS_CINE__.cam([8.9, 1.4, 4.6, 14.6, 0.6, 0.4, 66]) // 狗：貼近水面
__BOSS_CINE__.cam([5, 2.4, 8.6, 13.6, 1, 0.2, 50]) // 狗：從街上
__BOSS_CINE__.cam([11.6, -0.9, 3.4, 15.6, 0.2, 1.6, 50]) // 狗：貼著鐵柵
__BOSS_CINE__.cam([-7.4, 3.4, 2, -5.6, 6.4, -11, 64]) // 龍
__BOSS_CINE__.cam(null) // 回到平常機位
```

`cam` 的七個數字是鏡頭位置、看的位置、視角。重拍的腳本在存檔的 `lurkers/`。
