# 分工單：用專門的 3D 生成模型做兩尊石像

**已收回**：使用者自己處理這兩尊的白模。第六節的規格與第七節的檢查仍可用來收件。

給接手的 agent。這張單子只要**白模、貼圖、骨架綁定**；動作、材質微調、接進遊戲由主線做。

- 資料夾：`/Users/appgongyong/front_end/sealed-mountain-sculpt`，分支 `feat/sculpt`
- 只新增檔案到 `assets/intake/`，不改 `client/`、`src/`、`assets/models/`
- 只在本機提交，不推送、不合併
- 需要開遊戲看時用埠 5380～5389，其他埠是別人的

## 為什麼換做法

前一版用程式堆方塊、拼現成鎧甲。結構都對，但砌石像看起來是一疊積木，計時者像穿鎧甲的假人。這次外形交給影像轉 3D 的生成模型，不要再用程式拼幾何。

## 一、先確認工具與授權

1. 需要「多張圖轉 3D」加「人形自動綁骨」。候選：Meshy、Tripo（兩家都自稱有自動綁骨）；Rodin 的面較乾淨，但要另外綁骨。先用計時者各試一次，挑好的那家做完全部。
2. 登入、同意條款、付費都由使用者本人操作。**要花錢就先停下來問，寫明哪一家、哪個方案、多少錢。**
3. 專案是公開的 GitHub。下載前打開該工具當天的條款頁，確認產出可以公開散布、可以商用，把網址、日期、方案、授權名稱記進交件說明。免費方案常要求標註來源，或限制商用；各家說法不一，以條款頁為準。條款不允許就不要用。
4. 上傳給工具的只能是這張單子產生的概念圖。不要上傳世界觀文件、使用者的檔案或別的遊戲的截圖；提示詞不寫別的作品、角色或藝術家的名字。

## 二、共同的美術規則

- 風格化的雕塑感，大形清楚，不追求照片寫實。遠看靠剪影認人，近看才有鑿痕與裂縫。
- 顏色：石頭 `#5C5E63`、石灰漿 `#A9A294`（全身最亮的顏色）、黑鐵 `#3C3F45`。低彩度。
- 不可以有：骷髏、角、尖刺、十字、外露齒輪、黃銅或金色、翅膀、綠色、發光的眼睛、血、文字。
- 貼圖不要烤進光影：不可以有固定方向的亮面或投影。

## 三、計時者（先做這個）

議會照法師算好的時間表造的石像，一段一段封死坑道，礦工還在裡面。站姿僵直、瘦長，比人高一倍，遊戲裡約 3.4 公尺。

| 部位 | 要什麼                                                                       |
| ---- | ---------------------------------------------------------------------------- |
| 比例 | 約 8 頭身，肩窄、四肢長，像教堂立柱上的人像。不是健壯的戰士                  |
| 頭   | 石雕的人臉，眼睛被一條同樣是石頭刻成的布帶蒙住。額頭以上削平。表情平靜       |
| 身體 | 瘦的石頭軀幹，關節處露出黑鐵。胸口有一個凹進去的小拱窗，裡面垂著一顆鐵鉛錘   |
| 背後 | 肩胛之間一個上發條用的鐵搖柄座，寬度小於肩膀                                 |
| 外殼 | 第一、二幕穿著一層厚石板：肩、胸、裙甲。第三幕會一塊塊掉光，露出裡面的瘦身體 |
| 武器 | 長柄石夯：八角石頭夯頭，兩道鐵箍，長鐵柄                                     |

**三份檔案分開交**：

- `timekeeper.glb`：沒穿外殼、空手的身體，已綁骨
- `timekeeper_shell.glb`：穿上外殼的全身，姿勢、大小、位置和上一份一致，不綁骨。每塊石板是獨立物件，取名 `Shell_胸`、`Shell_左肩` 這樣；身體那一塊取名 `Body`
- `timekeeper_tamper.glb`：武器，直立，握把中心在原點，不綁骨

概念圖提示詞（先出正面，滿意後以它為參考出左側、背面、右側，四張人物要一致）：

> Full-body character turnaround reference, front view, A-pose with arms 45 degrees away from body, palms open, legs slightly apart, orthographic, plain light grey background, flat even lighting, no shadows. A tall, gaunt, column-like statue automaton carved from weathered dark grey limestone, about eight heads tall, narrow shoulders, long limbs, stiff and solemn. Calm carved human face, eyes covered by a carved stone blindfold, top of the head cut flat above the brow. Blackened wrought iron visible only at the joints. A small recessed arched niche in the chest holds a hanging iron plumb bob. Pale lime mortar in the seams, chisel marks, hairline cracks. Stylized sculptural forms, clear large shapes, matte, desaturated. Empty hands.

負面提示詞：

> skull, horns, spikes, wings, cross, gears, brass, gold, glowing eyes, green, blood, text, muscular, knight armor, shiny metal, baked shadows, weapon, base, pedestal

穿外殼的版本用同一張正面圖修改，加上：

> The same statue now wears a heavy outer layer of thick carved stone slabs: stepped shoulder blocks, a chest slab with an arched opening over the plumb bob, and long overlapping stone skirt plates. Same pose, same proportions, same face.

## 四、砌石像

塞滿整條坑道的巨人，站不起來，只能爬，一路把坑道砌死。遊戲裡約 9 公尺長、4 公尺高，玩家只看得到迎面的頭、肩和兩隻手，**這三個地方的細節最重要**。

| 部位 | 要什麼                                                                     |
| ---- | -------------------------------------------------------------------------- |
| 整體 | 一眼看得出是**人**：有脖子、鎖骨、肩膀、手肘、手指。不是方塊，也不是大猩猩 |
| 材質 | 身體像用坑道的石塊砌起來的，石塊順著肌肉的方向排，縫裡擠出石灰漿           |
| 頭   | 低垂，臉沒刻完：有眉骨、鼻樑與下巴的大形，五官糊在灰漿裡，沒有眼珠         |
| 手   | 特別大，五根手指分開，指節磨平，掌心與前臂糊滿乾掉的石灰                   |
| 背   | 肩背被坑頂磨平，有縱向的長刮痕，幾支黑鐵扒釘釘住裂縫                       |
| 腿   | 比上半身瘦小，像長年拖在後面                                               |

**以站著的 A 字姿勢生成與綁骨**，自動綁骨才認得；爬行姿勢由主線擺。只交一份 `mason.glb`。

概念圖提示詞：

> Full-body character turnaround reference, front view, standing A-pose with arms 45 degrees away from body, fingers spread, orthographic, plain light grey background, flat even lighting, no shadows. A colossal stooped human giant built from quarried dark grey tunnel stones, the blocks following the flow of human anatomy, pale dried lime mortar squeezed out of the joints. Clearly human: neck, collarbones, broad heavy shoulders, elbows. Oversized hands with five separate worn fingers, palms and forearms caked in dried lime. Unfinished face: heavy brow, nose bridge and jaw only, features smothered in mortar, no eyeballs. Shoulders and upper back scraped flat with long grooves, a few black iron cramps holding cracks. Legs thinner than the arms. Stylized sculptural forms, matte, desaturated.

負面提示詞：

> gorilla, ape, robot, cubes, voxel, lego, minecraft, golem with glowing core, glowing eyes, crystals, moss, skull, horns, spikes, cross, brass, gold, green, blood, text, baked shadows, base, pedestal

## 五、做的順序

1. 出概念圖，每尊正、左、背、右四張。**先給使用者看，點頭才往下做**。這一步改圖最便宜。
2. 多圖轉 3D，每尊至少出 4 個版本，挑剪影最好的，不是挑貼圖最漂亮的。
3. 在 Blender（`/Applications/Blender.app/Contents/MacOS/Blender`）清理：刪掉碎塊、補破洞、確認手指沒黏在一起、減面。
4. 用工具的自動綁骨，再把骨頭改名、補缺的骨頭，修權重。
5. 用下面的檢查與五個測試姿勢驗過才交件。

任何一步重試三次仍不行，就停下來回報是哪裡不行，附圖。不要改用程式拼幾何補過去。

## 六、規格

- `.glb`，不用 Draco 壓縮；Y 朝上，臉朝 +Z，兩腳中間在原點，縮放已套用
- 高度統一做成 **2.0**，進遊戲再放大
- 三角面上限：計時者 40,000、外殼版 40,000、武器 8,000、砌石像 60,000
- 每尊貼圖最多一組 2048：底色、法線、粗糙度／金屬度。每個檔案不超過 25 MB
- 每個頂點最多受 4 根骨頭影響
- 一副骨架，骨頭名字與上下層照這張表；手指不用骨頭，整隻手跟著 `HandL`／`HandR`

```
Hips
├ Spine → Chest
│   ├ Neck → Head
│   ├ LeftShoulder → LeftUpperArm → LeftLowerArm → HandL
│   └ RightShoulder → RightUpperArm → RightLowerArm → HandR
├ LeftUpperLeg → LeftLowerLeg → LeftFoot
└ RightUpperLeg → RightLowerLeg → RightFoot
```

左右以角色自己的左右為準：臉朝 +Z 時，左手在 +X。

## 七、交件前檢查

```bash
python3 -I tools/livery/check_intake.py timekeeper        assets/intake/timekeeper.glb
python3 -I tools/livery/check_intake.py timekeeper_shell  assets/intake/timekeeper_shell.glb
python3 -I tools/livery/check_intake.py timekeeper_tamper assets/intake/timekeeper_tamper.glb
python3 -I tools/livery/check_intake.py mason             assets/intake/mason.glb
```

每一行都要是「過」。腳本只查得出規格，好不好看與綁得對不對要自己看圖：

1. 雙手高舉過頭
2. 深蹲
3. 上身左轉 60 度
4. 雙手在身前握住同一根柄（計時者）
5. 四肢著地爬行（砌石像必看：肩膀與髖部不可以塌掉）

石頭不該像橡皮一樣拉長：每塊石頭盡量整塊跟著一根骨頭，彎曲只發生在縫裡。

## 八、交回來的東西

- `assets/intake/` 的四個 `.glb`
- `assets/intake/preview/`：概念圖、四個方向的白模圖（不上貼圖）、上貼圖的圖、測試姿勢圖
- `assets/intake/README.md`：工具與版本、方案、授權名稱與條款網址、日期、每一步的提示詞與設定，照著能重做
- 檢查腳本的完整輸出，以及**沒做好的地方**，直接寫出來

提交訊息：`feat(sculpt): …`。完成後把這份摘要貼給使用者，由主線審查與合併。
