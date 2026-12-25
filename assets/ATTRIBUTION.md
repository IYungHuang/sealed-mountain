# 素材來源

`models/` 內的模型來自 [mintdotgg/free-3d-models](https://github.com/mintdotgg/free-3d-models)，授權為 CC0 1.0。英雄與赫蘭的骨架、動作是用 `tools/rigging/` 的腳本另外做的。

| 檔案                | 原始名稱                  |
| ------------------- | ------------------------- |
| `boss_lich.glb`     | Lich Undead Sorcerer（遊戲不載入，只給赫蘭借骨架） |
| `boss_herlan.glb`   | 由 `tools/livery/herlan.py` 產生：骨架取自 `boss_lich.glb`，左臂取自 `boss_sentinel.glb`，右手取自 `hero_mage.glb`，頭取自「Elderly Man Bust」（[mint.gg](https://mint.gg)，CC0，原檔在 `tools/livery/heads/elderly-man-bust.glb`）；袍子、岩殼、門閂與動作是程式做的 |
| `boss_sentinel.glb` | Stone Golem（骨架與動作由 `tools/rigging/rig_sentinel.py` 產生） |
| `guard_stone.glb` | 由 `tools/livery/guard.py` 從 `boss_sentinel.glb` 產生；灰漿、裂紋與鐵扒釘是程式做的 |
| `guard_fallen.glb` | 由 `tools/livery/fallen.py` 從 `boss_sentinel.glb` 產生；風化石皮、斷臂碎石與鐵扒釘是程式做的 |
| `hero_knight.glb`   | Black Armored Knight      |
| `hero_knight_courier.glb` | 同上，由 `tools/livery/knight.py` 改裝：切牛角、重新上色、加封蠟；雙手換成 `hero_paladin.glb` 的鐵手套；加手腕骨頭，動作不變 |
| `hero_mage.glb`     | Elf Mage Character        |
| `hero_mage_timer.glb` | 同上，由 `tools/livery/mage.py` 改裝：杖改測桿、加布帽與結繩、重新上色；加手腕骨頭，動作不變 |
| `hero_archer.glb`   | Medieval Archer Character |
| `hero_archer_warden.glb` | 同上，由 `tools/livery/archer.py` 改裝：重新上色、加鉛牌；雙手換成 `hero_mage.glb` 的握拳；加手腕骨頭，動作不變 |
| `hero_paladin.glb`  | Fantasy Paladin Character |
| `hero_paladin_crier.glb` | 同上，由 `tools/livery/paladin.py` 改裝：盔翼壓平、重新上色、加手鈴與握把皮條；加手腕骨頭，動作不變 |
| `pillar_basalt.glb` | Basalt Column Rock        |
| `gate.glb`          | Dwarven Mountain Gate     |
| `cliff.glb`         | Granite Cliff Rock        |
| `chain.glb`         | Heavy Steel Chain（減面） |

`causeway.glb`（石橋）是用 `tools/world/build_causeway.py` 自己產生的，不含外部素材。`rack.glb`（木架）與 `barrel.glb`（油桶）同樣自製，用 `tools/world/build_props.py`。`breach.glb`（赫蘭腳下的缺口）與 `crown.glb`（他的王冠）用 `tools/world/build_breach.py`、`build_crown.py`。

## 音效 `sfx/`

授權欄以 OpenGameArt 頁面標示為準（查閱日期 2026-12-23）。以下皆為 CC0。
採用的檔案列在最下方；其餘素材包內容未收進專案。

| 代號 | 素材包 | 作者 | 授權 | 頁面 |
| --- | --- | --- | --- | --- |
| swing / clash | 20 Sword Sound Effects (Attacks and Clashes) | StarNinjas | CC0 | https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes |
| rpgpack | RPG Sound Pack | artisticdude | CC0 | https://opengameart.org/content/rpg-sound-pack |
| brk | 75 CC0 breaking / falling / hit sfx | rubberduck | CC0 | https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx |
| sfx100 | 100 CC0 SFX | rubberduck | CC0 | https://opengameart.org/content/100-cc0-sfx |
| rpg80 | 80 CC0 RPG SFX | rubberduck | CC0 | https://opengameart.org/content/80-cc0-rpg-sfx |
| cre80 | 80 CC0 creature SFX | rubberduck | CC0 | https://opengameart.org/content/80-cc0-creature-sfx |
| jagged | Magic Spell SFX | JaggedStone | CC0 | https://opengameart.org/content/magic-spell-sfx |

### 已採用

裁掉開頭靜音、轉單聲道 44.1 kHz WAV、峰值調到 -3 dB、尾端淡出。

| 檔名 | 素材包 | 原檔 |
| --- | --- | --- |
| clang_1~3 | clash | sword_clash.2、.5、.4 |
| swing_1~3 | swing | sword.4、.6、.3 |
| slam_1~3 | sfx100 | slam_01、04、05 |
| rockbreak_1~2 | brk | bfh1_rock_breaking_01、02 |
| rockfall_1~3 | brk | bfh1_rock_falling_01、03、09 |
| fire_1~2 | rpg80 | spell_fire_01、06 |
| burst_1 | sfx100 | explosion |
| charge_1~2 | jagged | magical_1、2 |
| frost_1~2 | brk | bfh1_glass_breaking_02、03 |
| gong_1 | sfx100 | gong_02 |
| roar_1 | cre80 | roar_02 |
| roar_2 | rpgpack | giant2 |
| ui_1 | rpgpack | interface1 |

## 配樂 `bgm/`

| 檔案 | 原檔名 | 狀態 |
| --- | --- | --- |
| `theme.m4a` | Pululus Sol.m4a（檔案標籤作者：FluidEquator） | 大廳主題曲。專案擁有者自行生成並持有版權（2026-12-24 本人確認） |
| `boss.m4a` | Ancient Wyrm.mp3（檔案標籤作者：FluidEquator） | 專案擁有者自行生成並持有版權（2026-12-24 本人確認） |
| `ending.m4a` | Pululus Sol ending.m4a（檔案標籤作者：FluidEquator） | 整個遊戲通關後與劇情過場，目前尚未播放。專案擁有者自行生成並持有版權（2026-12-24 本人確認） |

三首都經過降音量、轉 AAC、移除內嵌封面與標籤；主題曲與結局曲另外去掉頭尾靜音。

## 動作捕捉

| 用在哪裡 | 來源 | 備註 |
| --- | --- | --- |
| 四位角色的 `Run` 動作（`tools/rigging/mocap/run.json`） | Adobe Mixamo「Running」，由專案擁有者下載 | 只取關節軌跡，重新套到我們的骨架與持武姿勢。Mixamo 動作可用於遊戲，但不可把原始動作檔單獨散布，所以 FBX 不放進版控 |
| 四位角色的 `Climb` 動作（`tools/rigging/mocap/climb.json`） | Adobe Mixamo 的爬梯動作，由專案擁有者下載 | 同上：只取關節軌跡，FBX 不放進版控 |
| 弓手的 `Shoot`、`ReadyShoot`（`tools/rigging/mocap/draw_arrow.json`、`aim_recoil.json`） | Adobe Mixamo「Standing Draw Arrow」「Standing Aim Recoil」，專案擁有者的帳號下載 | 同上。Adobe 官方說明（2021-09-14 版，2026-12-24 查閱）：角色與動作可免權利金用於個人、商業與非營利專案，明列電玩遊戲 |
| 弓手的 `Riposte`、法師的 `Repel`（`tools/rigging/mocap/dodge_back.json`、`magic2h.json`） | Adobe Mixamo「Standing Dodge Backward」「Standing 2H Magic Attack 01」，專案擁有者的帳號下載 | 同上 |
| 四位角色的 `Throw`、法師的 `Invoke`（`tools/rigging/mocap/throw.json`、`magic1h.json`） | Adobe Mixamo「Throw Object」「Standing 1H Magic Attack 01」，專案擁有者的帳號下載 | 同上 |
| 瓶罐 `models/flasks.glb` 與按鈕圖示 `ui/flask_*.png` | Quaternius「Fantasy Props MegaKit」（CC0），取自 OpenGameArt | 用其中的藥水瓶、陶罐與袋子改形、重新上色、切出碎片，見 `tools/world/build_flasks.py`；原始素材包不放進版控 |

## 第 5 層山門

都取自 mint.gg 的 CC0 素材（2026-12-25 下載），原始檔不放進版控。

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/boss_brann.glb` | armored-skeleton-knight | 重新綁骨架、披風骨鏈與十三段動作；加大肩甲與盾、鎧甲長出石頭，見 `tools/livery/brann.py` |
| `models/gate_back.glb` | dungeon-wooden-door | 改尺寸、加上一道道抓痕，見 `tools/world/build_gate_back.py` |
| `models/hook.glb` | fishing-hook | 減到 28 面、去貼圖，見 `tools/world/build_hook.py` |
| `ui/item_salve.png` | granite-mortar-and-pestle | 染色後算圖，見 `tools/world/item_icons.py` |
| `ui/item_warmth.png` | bottle-gourd | 同上 |
| `ui/item_pitch.png` | burning-wooden-torch | 同上，未染色 |
| `ui/item_frostSalt.png` | gold-coin-pouch | 同上 |

`models/hall.glb`、`hall_column.glb`、`hall_block.glb` 由 `tools/world/build_hall.py` 產生，沒有外部來源。

## 第 6～10 層礦工住處

mint.gg 的都是 CC0（2026-12-25 下載），原始檔不放進版控；「作者自製」是專案擁有者自己生成的模型。

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/foe_miner.glb` | 人：作者自製；鎬：mint.gg pickaxe | 重新綁骨架與動作、換掉工程帽、加口罩布，見 `tools/livery/miner.py` |
| `models/boss_gaffer.glb` | 人與大錘：作者自製 | 重新綁骨架與動作、錘頭放大、加繩腰帶、重新上色，見 `tools/livery/gaffer.py` |
| `models/foe_horse.glb` | mint.gg percheron-horse | 四足骨架與動作、眼罩、頸圈，見 `tools/livery/horse.py` |
| `models/trinkets.glb` | mint.gg mine-cart、iron-lantern、medieval-wooden-bucket | 減面、縮貼圖，見 `tools/world/trinkets.py` |
| `ui/item_antidote.png` | mint.gg garlic-bulb | 染色後算圖，見 `tools/world/item_icons.py` |
| `ui/item_venom.png` | mint.gg medieval-war-horn | 同上 |

`models/quarters.glb` 由 `tools/world/build_quarters.py`（屋頂擺設在 `rooftop.py`）產生，沒有外部來源。

## 第 11 層風井

取自 [mint.gg](https://mint.gg/free-3d-models/flying-bald-eagle) 的 CC0 1.0 素材（2026-12-25 下載），原始檔不放進版控。

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/boss_blackwing.glb` | mint.gg `flying-bald-eagle`（CC0 1.0） | 翼獸骨架（肩／肘／腕／翼尖／翼膜、雙腿與爪）與 20 段動作；重染深炭黑與低飽和冷灰羽毛、暗鐵灰喙爪、去元素色眼；加頸上舊鉛工牌、左腳踝斷繩、背羽折斷舊箭桿，見 `tools/livery/wing.py`、`blackwing.py` |

`models/shaft.glb` 由 `tools/world/build_shaft.py` 產生，沒有外部來源。

## 第 17 層孩子們待的坑道

取自 mint.gg 的 CC0 1.0 素材（2026-12-25 下載），原始檔不放進版控。

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/boss_eve.glb` | [arab-woman-in-abaya](https://mint.gg/free-3d-models/arab-woman-in-abaya)、[iron-lantern](https://mint.gg/free-3d-models/iron-lantern)（皆 CC0 1.0） | 切除右手小包包、拉成 4 公尺瘦長比例；去金邊重染為未染色粗布長袍與頭巾、下襬煤灰漸層與孩子高度的煤灰手印、石灰蒼白臉；礦燈減面去亮焰壓為熄掉的深鐵灰掛在左手；綁人形骨架與 16 段動作，見 `tools/livery/eve.py` |

## 第 18～22 層砌死的坑道

取自 mint.gg 的 CC0 1.0 素材（2026-12-25 下載），原始檔放在 repo 外的 `keeper-sources/`，不放進版控。

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/boss_timekeeper.glb` | [female-knight-in-armor](https://mint.gg/free-3d-models/female-knight-in-armor)、[gothic-stone-statue](https://mint.gg/free-3d-models/gothic-stone-statue)、[dwarven-war-hammer](https://mint.gg/free-3d-models/dwarven-war-hammer)、[plumb-bob](https://mint.gg/free-3d-models/plumb-bob)、[medieval-iron-key](https://mint.gg/free-3d-models/medieval-iron-key)（皆 CC0 1.0） | 切除紅羽、側劍、原鋼盔與孤立破片，拉瘦比例並嫁接蒙眼哥德石像頭（壓平皇冠無尖刺、襯深石暗芯）；新增貼身弧形建築石裙；四階 PBR 質感（暗氧化鐵鎖子甲→深玄武岩內軀→冷灰石裙／石夯→冷灰教堂石甲外殼 `Shell1..15`）；胸口凹槽嵌入倒角鍛鐵框、真實六角鉛錘（`Shell0`）與議會石刻徽記；背後以八角鍛鐵法蘭盤＋中世紀鐵鑰匙改造絞柄；戰鎚保留 UV／法線重染延長為雙手長柄封牆石夯；綁人形骨架與 19 段動作，見 `tools/livery/timekeeper.py`、`council.py` |
| `models/boss_mason.glb` | [silverback-gorilla](https://mint.gg/free-3d-models/silverback-gorilla)（CC0 1.0） | 徹底切除猩猩口鼻、下顎與上方頸緣並保留最大連通分量；改以 10 塊錯落不對稱倒角條石＋4 枚 U 型彎折鍛鐵扒釘砌成未砌完的階梯石牆首（與身體共用 PBR 鑿石與法線貼圖）；拉寬拉長為伏地爬行比例（背高 4m、長 ~9.8m、寬 ~5.5m），硬化石塊稜角與深縫 AO、平背縱向刮痕與半嵌議會石刻徽記；綁四點爬行骨架與 18 段動作，見 `tools/livery/mason.py`、`crawler.py`、`council.py` |

新增任何素材都要在這裡登記來源與授權。
