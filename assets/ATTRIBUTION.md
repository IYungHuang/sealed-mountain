# 素材來源

`models/` 內的模型來自 [mintdotgg/free-3d-models](https://github.com/mintdotgg/free-3d-models)，授權為 CC0 1.0。英雄與赫蘭的骨架、動作是用 `tools/rigging/` 的腳本另外做的。

| 檔案                | 原始名稱                  |
| ------------------- | ------------------------- |
| `boss_lich.glb`     | Lich Undead Sorcerer（遊戲不載入，只給赫蘭借骨架） |
| `boss_herlan.glb`   | 由 `tools/livery/herlan.py` 產生：骨架取自 `boss_lich.glb`，左臂取自 `boss_sentinel.glb`，右手取自 `hero_mage.glb`，頭取自「Elderly Man Bust」（[mint.gg](https://mint.gg)，CC0，原檔在 `tools/livery/heads/elderly-man-bust.glb`）；袍子、岩殼、門閂與動作是程式做的 |
| `boss_sentinel.glb` | Stone Golem（骨架與動作由 `tools/rigging/rig_sentinel.py` 產生） |
| `guard_stone.glb` | 由 `tools/livery/guard.py` 從 `boss_sentinel.glb` 產生；灰漿、裂紋與鐵扒釘是程式做的 |
| `boss_quintain.glb`、`boss_quintain_rigged.glb` | 自製，模型、骨架與動作都由 `tools/livery/quintain.py` 產生 |
| `market_bales.glb` | 自製，由 `tools/world/build_bales.py` 產生 |
| `guard_fallen.glb` | 由 `tools/livery/fallen.py` 從 `boss_sentinel.glb` 產生；風化石皮、斷臂碎石與鐵扒釘是程式做的 |
| `hero_knight.glb`   | Black Armored Knight      |
| `hero_knight_courier.glb` | 同上，由 `tools/livery/knight.py` 改裝：切牛角、重新上色、加封蠟；雙手換成 `hero_paladin.glb` 的鐵手套；加手腕骨頭，動作不變 |
| `hero_mage.glb`     | Elf Mage Character        |
| `hero_mage_timer.glb` | 同上，由 `tools/livery/mage.py` 改裝：杖改測桿、加布帽與結繩、重新上色；加手腕骨頭，動作不變 |
| `hero_archer.glb`   | Medieval Archer Character |
| `hero_archer_warden.glb` | 同上，由 `tools/livery/archer.py` 改裝：重新上色、加鉛牌；雙手換成 `hero_mage.glb` 的握拳；加手腕骨頭，動作不變 |
| `hero_paladin.glb`  | Fantasy Paladin Character |
| `hero_paladin_crier.glb` | 同上，由 `tools/livery/paladin.py` 改裝：盔翼壓平、重新上色、加手鈴與握把皮條；加手腕骨頭，動作不變 |
| `hero_paladin_crier_bare.glb` | 由 `tools/livery/wear_split.py` 從 `hero_paladin_crier.glb` 拆下盾與鎚並封補左前臂切口；骨架與動作不變 |
| `wear_crier_shield.glb` | 由 `tools/livery/wear_split.py` 從 `hero_paladin_crier.glb` 拆下的原裝舊盾，封補背面並轉為剛體 |
| `wear_crier_hammer.glb` | 由 `tools/livery/wear_split.py` 從 `hero_paladin_crier.glb` 拆下的原裝舊鎚（剛體） |
| `hero_mage_timer_bare.glb` | 由 `tools/livery/wear_split.py` 從 `hero_mage_timer.glb` 拆下測桿並封補掌心切口；骨架與動作不變 |
| `wear_timer_rod.glb` | 由 `tools/livery/wear_split.py` 從 `hero_mage_timer.glb` 拆下的學者測桿（剛體） |
| `hero_archer_warden_bare.glb` | 由 `tools/livery/wear_split.py` 從 `hero_archer_warden.glb` 拆下弓身，保留 `String` 與 `Arrow` 蒙皮並封補弦端切口；骨架與動作不變 |
| `wear_warden_bow.glb` | 由 `tools/livery/wear_split.py` 從 `hero_archer_warden.glb` 拆下的城防舊弓（剛體） |
| `wear_gate_shield.glb`、`wear_gate_shield_keep.glb`、`wear_gate_shield_break.glb` | 門衛的盾三種外觀（原樣、守門、破門），由 `tools/livery/wear_models.py` 程式化雕刻與烘焙貼圖產生，無外部素材 |
| `hero_knight_courier_bare.glb` | 由 `tools/livery/wear_split.py` 從 `hero_knight_courier.glb` 拆下劍與披風，背部切口封為 `zone_back`；骨架與動作不變 |
| `wear_courier_blade.glb`、`wear_courier_cape.glb` | 由 `tools/livery/wear_split.py` 從 `hero_knight_courier.glb` 拆下的信使雙手劍（剛體）與厚氈披風（保留布料骨架） |
| `wear_knight_greatsword.glb` | 騎士第二把雙手劍「橫閂大劍」，由 `tools/livery/wear_models.py` 程式化雕刻與烘焙貼圖產生，無外部素材 |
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

### 場景環境聲與魔王專屬音效（2026-12-25 新增）

授權欄以 OpenGameArt 頁面標示為準（查閱日期 2026-12-25），以下全部為 **CC0 1.0**。原始檔存放於工作區外的 `sound-sources/`，不進版控。
環境聲轉為 44.1 kHz AAC（`.m4a`）、移除標籤、整合響度校準至約 `-32 LUFS`（播放時以雙段交疊淡入淡出銜接）；短音裁去開頭靜音、尾端淡出、轉單聲道 44.1 kHz WAV、峰值統一校準至 `-3.0 dB`。

| 代號 | 素材包／頁面標題 | 作者 | 授權 | 網址 |
| --- | --- | --- | --- | --- |
| arwen | Storm Arwen 2022 | Tsorthan Grove | CC0 | https://opengameart.org/content/storm-arwen-2022 |
| dungamb | Loopable Dungeon Ambience | JaggedStone | CC0 | https://opengameart.org/content/loopable-dungeon-ambience |
| windig | Wind | IgnasD | CC0 | https://opengameart.org/content/wind |
| firecrk | Fire Crackling | AntumDeluge | CC0 | https://opengameart.org/content/fire-crackling |
| driplp | Dripping water loop | Independent.nu | CC0 | https://opengameart.org/content/dripping-water-loop |
| treecrk | Tree Creaking | AntumDeluge | CC0 | https://opengameart.org/content/tree-creaking |
| sfx100v2 | 100 CC0 SFX #2 | rubberduck | CC0 | https://opengameart.org/content/100-cc0-sfx-2 |
| loops30 | 30 CC0 SFX loops | rubberduck | CC0 | https://opengameart.org/content/30-cc0-sfx-loops |
| mw100 | 100 CC0 metal and wood SFX | rubberduck | CC0 | https://opengameart.org/content/100-cc0-metal-and-wood-sfx |
| cre80v2 | 80 CC0 creture SFX #2 | rubberduck | CC0 | https://opengameart.org/content/80-cc0-creture-sfx-2 |
| kenrpg | 50 RPG sound effects | Kenney | CC0 | https://opengameart.org/content/50-rpg-sound-effects |
| step_lca | Footsteps Leather, Cloth, Armor | HaelDB | CC0 | https://opengameart.org/content/footsteps-leather-cloth-armor |
| winch | Chain winch sounds | bart | CC0 | https://opengameart.org/content/chain-winch-sounds |
| trot | Horse Trotting | EZduzziteh | CC0 | https://opengameart.org/content/horse-trotting |
| dflap | Dragon Flap | VishwaJai | CC0 | https://opengameart.org/content/dragon-flap-0 |
| lwings | Large Wings Flap | AntumDeluge（原錄音 dave.des CC0） | CC0 | https://opengameart.org/content/large-wings-flap |
| gbreath | Ghost breath | qubodup | CC0 | https://opengameart.org/content/ghost-breath |
| oldcough | Old Man Cough | AntumDeluge（Jordan Irwin） | CC0 | https://opengameart.org/content/old-man-cough |
| vocals | Dialog vocal samples | MirceaKitsune | CC0 | https://opengameart.org/content/dialog-vocal-samples |

| 檔名 | 來源代號與原始素材名 | 改了什麼 |
| --- | --- | --- |
| `amb_hall.m4a` | `arwen`（`storm_arwen_2022.mp3`）＋`dungamb`（`dungeon_ambient_1.ogg`） | 擷取 16 秒、低通 340/240 Hz 模擬厚門外悶風與石構低響、限幅後轉 AAC 並校準至 -32.1 LUFS |
| `amb_quarters.m4a` | `dungamb`（`dungeon_ambient_1.ogg`）＋`sfx100v2`（`sfx100v2_loop_ambient_01.ogg`） | 擷取 16 秒、低通 520/260 Hz 混音為地底巷弄低鳴、轉 AAC 並校準至 -32.0 LUFS |
| `amb_shaft.m4a` | `arwen`（`storm_arwen_2022.mp3`） | 擷取 16 秒風暴段、帶通 70～2400 Hz 加短井壁回音、轉 AAC 並校準至 -32.1 LUFS |
| `amb_cradle.m4a` | `windig`（`Wind.ogg`）＋`firecrk`（`fire-1.wav`） | 擷取 15 秒、低通 290 Hz 悶氣疊微弱燈芯細響、限幅後轉 AAC 並校準至 -32.0 LUFS |
| `amb_millrace.m4a` | 自製 | 全部由 `tools/audio/millrace.py` 合成（水流噪音、氣泡、槳葉拍水），16 秒頭尾相接，轉 AAC 並校準至 -31.2 LUFS |
| `grit_1.wav` | `sfx100v2`（`sfx100v2_stones_01.ogg`） | 去頭靜音、裁至 0.47 秒、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `grit_2.wav` | `sfx100v2`（`sfx100v2_stones_02.ogg`） | 去頭靜音、裁至 0.53 秒、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `stone_groan_1.wav` | `loops30`（`rolling.ogg`）＋`brk`（`bfh1_rock_breaking_03.ogg`） | 降音高至 0.58x/0.55x 並低通 340/420 Hz 混音、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `stone_groan_2.wav` | `brk`（`bfh1_rock_hit_01.ogg`）＋`sfx100v2`（`sfx100v2_stones_03.ogg`） | 降音高至 0.52x/0.60x 並低通 360/480 Hz 混音、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `armor_1.wav` | `step_lca`（`step_metal.ogg`）＋`mw100`（`metal_sheet_01.ogg`） | 降音高至 0.82x/0.76x 混音、裁至 0.55 秒、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `armor_2.wav` | `step_lca`（`step_metal (2).ogg`）＋`mw100`（`metal_sheet_03.ogg`） | 降音高至 0.78x/0.72x 混音、裁至 0.55 秒、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `shield_1.wav` | `mw100`（`metal_slam_01.ogg`＋`wood_slam_01.ogg`） | 降音高至 0.76x/0.72x 疊出鐵木巨盾厚度、裁至 0.68 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `shield_2.wav` | `mw100`（`metal_close_01.ogg`＋`wood_slam_02.ogg`） | 降音高至 0.74x/0.70x 混音、裁至 0.72 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `gate_latch_1.wav` | `mw100`（`lock_open_01.ogg`）＋`kenrpg`（`doorClose_4.ogg`） | 降音高至 0.68x/0.66x 疊加石門鐵閂扣鎖聲、裁至 0.85 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `gate_latch_2.wav` | `winch`（`winch - Marker #5.wav`）＋`mw100`（`metal_close_01.ogg`） | 擷取絞鏈段降音高 0.75x 疊重鐵扣合 0.65x、裁至 0.88 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `drip_1.wav` | `driplp`（`atmosbasement.mp3_.flac`） | 擷取 1.08～1.48 秒單顆水滴、高通 220 Hz、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `drip_2.wav` | `driplp`（`atmosbasement.mp3_.flac`） | 擷取 1.49～1.93 秒單顆水滴、高通 220 Hz、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `drip_3.wav` | `driplp`（`atmosbasement.mp3_.flac`） | 擷取 2.22～2.66 秒單顆水滴、高通 220 Hz、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `plank_1.wav` | `kenrpg`（`creak1.ogg`） | 去頭靜音、裁至 0.60 秒、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `plank_2.wav` | `kenrpg`（`creak2.ogg`）＋`mw100`（`wood_squeak_01.ogg`） | 雙層木板受壓吱嘎混音、裁至 0.75 秒、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `hum_deep_1.wav` | `sfx100v2`（`sfx100v2_loop_ambient_04.ogg`） | 擷取 1.35 秒、帶通 38～280 Hz 做頭尾淡入淡出低鳴、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `pick_1.wav` | `mw100`（`hammer_01.ogg`）＋`brk`（`bfh1_rock_hit_01.ogg`） | 金屬錘鎬敲擊疊岩石碎擊、裁至 0.48 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `pick_2.wav` | `mw100`（`tools_01.ogg`＋`metal_hit_02.ogg`） | 鐵鎬揮擊金屬撞擊混音、裁至 0.56 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `chain_1.wav` | `winch`（`winch - Marker #2.wav`） | 擷取 0.16～0.96 秒鐵鏈拉動聲、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `chain_2.wav` | `winch`（`winch - Marker #7.wav`） | 擷取 0.02～0.86 秒鐵鏈拖甩聲、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `hoof_1.wav` | `trot`（`Trot.ogg`） | 擷取 0.53～0.86 秒單步馬蹄聲、頭尾淡變、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `hoof_2.wav` | `trot`（`Trot.ogg`） | 擷取 1.68～2.02 秒單步馬蹄聲、頭尾淡變、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `hoof_3.wav` | `trot`（`Trot.ogg`） | 擷取 2.48～2.84 秒單步馬蹄聲、頭尾淡變、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `snort_1.wav` | `cre80`（`nose.ogg`＋`breath.ogg`） | 降音高至 0.72x/0.68x 混成大型坑馬噴鼻息、裁至 0.65 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `snort_2.wav` | `cre80v2`（`breath_02.ogg`）＋`cre80`（`grunt_02.ogg`） | 降音高至 0.70x/0.66x 混成沉重馬鼻息、裁至 0.62 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `cough_1.wav` | `oldcough`（`old-man-cough.flac`）＋`cre80`（`cough_01.ogg`） | 擷取單段悶咳降音高 0.86x 混音、裁至 0.58 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `cough_2.wav` | `oldcough`（`old-man-cough.flac`）＋`cre80`（`cough_02.ogg`） | 擷取第二段悶咳降音高 0.84x 混音、裁至 0.62 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `rig_strain_1.wav` | `treecrk`（`tree_creak.flac`） | 擷取 0.14～1.06 秒木索受拉繃緊段、頭尾淡變、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `rig_strain_2.wav` | `treecrk`（`tree_creak.flac`）＋`kenrpg`（`creak3.ogg`） | 擷取 2.24～3.16 秒繃緊聲疊短木響、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `flock_1.wav` | `lwings`（`wings_flap_large.flac`） | 擷取第一下拍翅升音高 1.48x/1.66x 錯開 95ms 疊成小黑翼振翅、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `flock_2.wav` | `lwings`（`wings_flap_large.flac`） | 擷取第三下拍翅升音高 1.55x/1.38x 錯開 110ms 混音、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `wing_heavy_1.wav` | `dflap`（`dragonflap.wav`） | 擷取主拍翅段降音高 0.84x 強化巨翼重量、裁至 0.88 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `wing_heavy_2.wav` | `lwings`（`wings_flap_large.flac`）＋`dflap`（`dragonflap.wav`） | 第二下拍翅降音高 0.72x 疊厚翼風 0.80x、裁至 0.88 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `stoop_shear_1.wav` | `sfx100v2`（`sfx100v2_air_01.ogg`）＋`windig`（`Wind3.ogg`） | 高通 140 Hz 疊急促破空風切 1.18x、裁至 0.93 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `stoop_shear_2.wav` | `sfx100v2`（`sfx100v2_air_02.ogg`）＋`windig`（`Wind3.ogg`） | 氣流破空疊高頻風切 1.28x、裁至 0.92 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `talon_1.wav` | `kenrpg`（`knifeSlice.ogg`）＋`mw100`（`wood_cracking_01.ogg`） | 利爪破風 0.88x 疊木裂刮擦、裁至 0.50 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `talon_2.wav` | `kenrpg`（`knifeSlice2.ogg`）＋`brk`（`bfh1_metal_hit_03.ogg`） | 利爪揮抓 0.85x 疊硬爪擦鐵 1.15x、裁至 0.52 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `screech_1.wav` | `cre80`（`scream_01.ogg`） | 升音高 1.16x、帶通 340～5200 Hz 塑為飛獸尖鳴、裁至 0.82 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `screech_2.wav` | `cre80v2`（`attack_03.ogg`） | 升音高 1.22x、帶通 320～5200 Hz、裁至 0.41 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `wick_1.wav` | `firecrk`（`fire-1.wav`） | 擷取 0.68～1.12 秒單點火芯爆響、高通 380 Hz、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `wick_2.wav` | `firecrk`（`fire-1.wav`） | 擷取 2.10～2.52 秒細微燈芯聲、高通 380 Hz、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `wall_knock_far_1.wav` | `mw100`（`wood_hit_01.ogg`）＋`sfx100v2`（`sfx100v2_stones_03.ogg`） | 降音高 0.80x/0.75x、低通 520 Hz 加坑道短殘響模擬隔牆遠敲、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `wall_knock_1.wav` | `mw100`（`wood_hit_01.ogg`）＋`brk`（`bfh1_rock_hit_01.ogg`） | 降音高 0.86x/0.84x、低通 1800 Hz 合成沉實敲石壁聲、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `wall_knock_2.wav` | `mw100`（`wood_hit_03.ogg`）＋`sfx100v2`（`sfx100v2_stones_03.ogg`） | 降音高 0.82x/0.80x、低通 1750 Hz 合成敲石壁變體、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `lantern_ring_1.wav` | `mw100`（`keys_01.ogg`）＋`kenrpg`（`metalClick.ogg`） | 降音高 0.86x/0.90x 合成提燈鐵環晃動扣響、裁至 0.53 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `lantern_ring_2.wav` | `mw100`（`keys_03.ogg`）＋`kenrpg`（`metalLatch.ogg`） | 降音高 0.84x/0.88x 合成提燈鐵環擺動變體、裁至 0.55 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `cloth_1.wav` | `kenrpg`（`cloth1.ogg`）＋`step_lca`（`step_cloth1.ogg`） | 雙層粗布衣袍摩擦混音、裁至 0.58 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `cloth_2.wav` | `kenrpg`（`cloth3.ogg`）＋`step_lca`（`step_cloth3.ogg`） | 粗布翻動變體混音、裁至 0.46 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `step_1.wav`～`step_4.wav` | `step_lca`（`step_lth1`、`step_lth2`、`step_lth33`、`step_lth4`） | 裁掉開頭靜音、裁至 0.42 秒、尾端淡出、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `inhale_eve_1.wav` | `gbreath`（`ghostbreath.flac`） | 擷取前段吸氣 0.22～0.94 秒、帶通 240～4800 Hz、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `inhale_eve_2.wav` | `cre80`（`breath.ogg`）＋`gbreath`（`ghostbreath.flac`） | 雙層吸氣混音、帶通 240～4800 Hz、裁至 0.68 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `hush_1.wav` | `gbreath`（`ghostbreath.flac`）＋`vocals`（`whisper_1.ogg`） | 擷取氣音段帶通 1350～6800 Hz 疊氣聲字頭塑為「噓——」、裁至 1.02 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |
| `hush_2.wav` | `gbreath`（`ghostbreath.flac`）＋`sfx100v2`（`sfx100v2_air_02.ogg`） | 帶通 1450～6800 Hz 氣音變體、裁至 1.00 秒、轉單聲道 44.1 kHz WAV、峰值 -3.0 dB |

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
| 四位角色的 `Walk` 動作（`tools/rigging/mocap/walk.json`） | Adobe Mixamo 的走路動作，由專案擁有者下載 | 同上：只取關節軌跡，FBX 不放進版控 |
| 四位角色的 `Climb` 動作（`tools/rigging/mocap/climb.json`） | Adobe Mixamo 的爬梯動作，由專案擁有者下載 | 同上：只取關節軌跡，FBX 不放進版控 |
| 弓手的 `Shoot`、`ReadyShoot`（`tools/rigging/mocap/draw_arrow.json`、`aim_recoil.json`） | Adobe Mixamo「Standing Draw Arrow」「Standing Aim Recoil」，專案擁有者的帳號下載 | 同上。Adobe 官方說明（2021-09-14 版，2026-12-24 查閱）：角色與動作可免權利金用於個人、商業與非營利專案，明列電玩遊戲 |
| 弓手的 `Riposte`、法師的 `Repel`（`tools/rigging/mocap/dodge_back.json`、`magic2h.json`） | Adobe Mixamo「Standing Dodge Backward」「Standing 2H Magic Attack 01」，專案擁有者的帳號下載 | 同上 |
| 四位角色的 `Throw`、法師的 `Invoke`（`tools/rigging/mocap/throw.json`、`magic1h.json`） | Adobe Mixamo「Throw Object」「Standing 1H Magic Attack 01」，專案擁有者的帳號下載 | 同上 |
| 四位英雄其餘戰鬥與待機動作的軀幹與重心（`tools/livery/retarget_heroes.py`） | Quaternius「Universal Animation Library 1 & 2」（CC0 1.0），原發布頁：`https://quaternius.itch.io/universal-animation-library`、`https://quaternius.itch.io/universal-animation-library-2` | 原始檔 `UAL1_Standard.glb`、`UAL2_Standard.glb` 放 repo 外 `mocap-sources/quaternius/`，不放進版控 |
| 布倫、領班、礦工與排隊者、伊芙、計時者的待機、行走、出招與受擊的軀幹與重心（`tools/livery/retarget_bosses.py`） | Quaternius「Universal Animation Library 1 & 2」（CC0 1.0），原發布頁：`https://quaternius.itch.io/universal-animation-library`、`https://quaternius.itch.io/universal-animation-library-2` | 原始檔 `UAL1_Standard.glb`、`UAL2_Standard.glb` 放 repo 外 `mocap-sources/quaternius/`，不放進版控 |
| 瓶罐 `models/flasks.glb` 與按鈕圖示 `ui/flask_*.png` | Quaternius「Fantasy Props MegaKit」（CC0），取自 OpenGameArt | 用其中的藥水瓶、陶罐與袋子改形、重新上色、切出碎片，見 `tools/world/build_flasks.py`；原始素材包不放進版控 |
| 藤蔓 `models/vine.glb` | 自製 | 程式產生，見 `tools/world/build_vine.py` |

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
| `ui/item_moss.png` | kokedama-moss-plant | 同上 |

`models/hall.glb`、`hall_column.glb`、`hall_block.glb` 由 `tools/world/build_hall.py` 產生，沒有外部來源。

## 第 6～10 層礦工住處

mint.gg 的都是 CC0（2026-12-25 下載），原始檔不放進版控；「作者自製」是專案擁有者自己生成的模型。

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/foe_miner.glb` | 人：作者自製；鎬：mint.gg pickaxe | 重新綁骨架與動作、換掉工程帽、加口罩布，見 `tools/livery/miner.py` |
| `models/foe_waiting.glb` | 同 `foe_miner.glb` | 減面給成群出現的人用：`node tools/livery/thin.mjs assets/models/foe_miner.glb assets/models/foe_waiting.glb 7000,1400,0,0,0` |
| `models/boss_gaffer.glb` | 人與大錘：作者自製 | 重新綁骨架與動作、錘頭放大、加繩腰帶、重新上色，見 `tools/livery/gaffer.py` |
| `models/foe_horse.glb` | mint.gg percheron-horse | 四足骨架與動作、眼罩、頸圈，見 `tools/livery/horse.py` |
| `models/trinkets.glb` | mint.gg mine-cart、iron-lantern、medieval-wooden-bucket | 減面、縮貼圖，見 `tools/world/trinkets.py` |
| `ui/item_antidote.png` | mint.gg garlic-bulb | 染色後算圖，見 `tools/world/item_icons.py` |
| `ui/item_venom.png` | mint.gg medieval-war-horn | 同上 |
| `models/mess.glb` | mint.gg medieval-tavern-table、wooden-bench、three-legged-wooden-stool、wooden-workbench、wooden-beer-tankard、wooden-salad-bowl、crusty-bread-loaf、medieval-candle-holder、enamel-camping-kettle、witch-iron-cauldron、medieval-wooden-bucket、medieval-wooden-supply-crate、leather-work-boot、coiled-hemp-rope、box-of-white-chalk、iron-lantern | 減面、縮貼圖、改色，見 `tools/world/build_mess_props.py` |
| `models/gate_leaves.glb` | 由 `gate_back.glb` 切出石拱與左右門板 | 見 `tools/world/build_gate_leaves.py` |
| `models/passage.glb` | 自製 | 見 `tools/world/build_passage.py` |
| `models/dimming.glb` | 自製 | 見 `tools/world/build_dimming.py` |
| `models/haulway.glb` | 自製 | 見 `tools/world/build_haulway.py` |
| `models/flue.glb` | 自製 | 見 `tools/world/build_flue.py` |
| `models/shaft_camp.glb` | 自製 | 營火、行囊、斷弦錨座與黃銅導管，原始檔在 repo 外的 `prop-library/` |
| `ui/seat_campfire.png` | 自製 | 用同一個營火模型在 Blender 算圖 |
| `models/cart.glb` | 自製 | 見 `tools/world/build_cart.py` |
| `models/foe_hauler.glb` | 同 `guard_stone.glb` | 加上走路與推車的動作，見 `tools/livery/hauler.py` |
| `models/charms.glb` | mint.gg domed-bird-cage、white-bird-feather、cloth-rag-doll、medieval-iron-key；空掛鉤、鐵箍、石灰筆頭自製 | 減面、縮貼圖、改色、加繩，見 `tools/livery/charms.py` |
| `ui/gear_*.png` | 遊戲裡的穿戴模型 | 算圖，見 `tools/livery/gear_icons.py` |
| `ui/item_quill.png` | mint.gg white-bird-feather | 同 `item_venom.png` |
| `ui/item_crust.png` | mint.gg quartz-crystal-cluster | 同上 |
| `ui/item_tea.png` | mint.gg enamel-camping-kettle | 同上 |
| `ui/item_mortar.png` | mint.gg masonry-trowel | 同上 |
| `ui/item_lime.png` | mint.gg climbing-chalk-bag | 同上 |
| `ui/item_fan.png` | mint.gg folding-hand-fan | 同上 |
| `ui/item_dubbin.png` | mint.gg brown-leather-boot | 同上 |
| `ui/item_clay.png` | mint.gg medieval-wooden-bucket | 同上 |
| `ui/item_spore.png` | mint.gg oyster-mushroom | 同上 |
| `ui/item_shade.png` | mint.gg gold-coin-pouch | 同上 |

`models/quarters.glb` 由 `tools/world/build_quarters.py`（屋頂擺設在 `rooftop.py`）產生，沒有外部來源。

## 第 11 層風井

取自 [mint.gg](https://mint.gg/free-3d-models/flying-bald-eagle) 的 CC0 1.0 素材（2026-12-25 下載），原始檔不放進版控。

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/boss_blackwing.glb` | mint.gg `flying-bald-eagle`（CC0 1.0） | 翼獸骨架（肩／肘／腕／翼尖／翼膜、雙腿與爪）與 20 段動作；重染深炭黑與低飽和冷灰羽毛、暗鐵灰喙爪、去元素色眼；加頸上舊鉛工牌、左腳踝斷繩、背羽折斷舊箭桿，見 `tools/livery/wing.py`、`blackwing.py` |
| `models/flock_wing.glb` | 同上，由 `boss_blackwing.glb` 減面而來 | 觀戰的小黑翼：1500 面、16 格姿勢烤成形狀鍵，見 `tools/livery/flock.py` |

`models/shaft.glb` 由 `tools/world/build_shaft.py` 產生，沒有外部來源。

## 第 17 層孩子們待的坑道

取自 mint.gg 的 CC0 1.0 素材（2026-12-25 下載），原始檔不放進版控。

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/boss_eve.glb` | 身體、頭雕、兩頂頭巾、右手（左手是鏡射）：作者自製（三向圖生成）；[iron-lantern](https://mint.gg/free-3d-models/iron-lantern)（CC0 1.0） | 原始檔在 repo 外的 `eve-sources/`。以 `tools/livery/intake.py` 減面、重烘貼圖，`tools/livery/eve.py` 改成九頭身、照布料分材質、綁骨與裙襬骨、換上另外做的手並給右手手指骨頭（`digits.py`）、加孩子的石灰手印、做動作；礦燈減面、去亮焰、壓成深鐵灰 |

`models/cradle.glb` 由 `tools/world/build_cradle.py` 產生，沒有外部來源。

## 第 18～22 層砌死坑道

`models/sealed.glb`（地面、左右岩壁與暗坑道、岩體剖面、各階段封牆與破口碎石、撐木、新砌矮牆，以及鐵鎬、飯盒、石灰桶、線與鉛錘、鑿痕與石灰刻線）全部由 `tools/world/build_sealed.py` 程式化產生，沒有外部來源。`models/sealed_relics.glb`（封坑石燈龕、議會封印石碑、滑輪麻繩吊組、洞穴倒掛蝙蝠群）全部由裝飾物件自動化流程工廠（`procedural-prop-factory`）程式化產生並內嵌程序 PBR 貼圖，沒有外部來源。

「作者自製」是專案擁有者以三向設計稿自行生成的模型；mint.gg 的素材皆為 CC0 1.0（2026-12-25 下載）。原始檔皆放在 repo 外的 `keeper-sources/`，不放進版控。

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/boss_timekeeper.glb` | 身體、盲眼石雕首與背後絞柄：作者自製；石夯與鉛錘：mint.gg [dwarven-war-hammer](https://mint.gg/free-3d-models/dwarven-war-hammer)、[plumb-bob](https://mint.gg/free-3d-models/plumb-bob)（皆 CC0 1.0） | 合併身體與頭部為 2048×2048 低飽和冷灰石灰岩 PBR 圖集（含銳化底色與法線）並無損保 UV 減面；拉成縮頭寬肩長腿的比例（`heroic.py`），外層石甲整片拆成 15 塊（`Shell1..15`），底下的身體收細並染成舊鐵色，供第三階段脫殼；胸口凹窗懸掛六角鉛錘與麻繩（`Shell0`）、保留胸框與議會石刻徽記；背後掛載非十字八角單側絞柄；戰鎚重染延長為雙手長柄封牆石夯；綁人形骨架、手背生物力學握持校正與 19 段動作，見 `tools/livery/timekeeper.py`、`heroic.py`、`heat_skin.py`、`council.py` |
| `models/boss_mason.glb` | 砌石巨像身體與未砌完石牆首：作者自製 | 2048×2048 砌石與濕灰漿 PBR 貼圖（重新烘焙石材微浮雕與法線）並無損保 UV 減面，重擺為雙前臂與膝蓋四點著地的伏地爬行比例（背高 4m、寬約 5m、長約 9m）與坑頂磨平背脊；背板半嵌鑿刻議會石刻徽記（`emblem_back`）；綁四點爬行骨架與 18 段動作（含零滑步 `Crawl` 與對齊計時者石柄之 `Rewind`），見 `tools/livery/mason.py`、`crawler.py`、`council.py` |

## 紅龍與三頭犬（還沒排進樓層）

| 用在哪裡 | 原素材 | 改了什麼 |
| --- | --- | --- |
| `models/dragon_red.glb` | 作者自製，原始檔在 repo 外的 `dragon-sources/` | 頭與身體接合、烘焙底色與法線、減面到 31,998 並合成一張圖集；還沒有骨架與動作 |
| `models/hound_head.glb` | 由 repo 外 `cerberus-sources/` 的高解析原始檔切出 | `tools/world/hound_head.py`：中間那顆頭閉上嘴、去項圈、毛色洗成冷黑，另附整隻的剪影 |
| `shade/dragon_wings.png`、`shade/dragon_face.png` | 由 repo 外 `dragon-sources/` 的高解析原始檔算出 | `tools/world/dragon_shade.py`：展翼俯視的剪影（作者自製的飛行姿勢模型，翼面放平後算出）、側臉的輪廓與明暗 |
| `models/cerberus.glb` | 作者自製，原始檔在 repo 外的 `cerberus-sources/` | 減面到 32,000、貼圖縮到底色 2K 與其餘 1K；還沒有骨架與動作 |

## 道具手持模型 `models/items.glb`

全部 17 個節點取自 [mint.gg](https://mint.gg) 的 CC0 1.0 素材（與 `ui/item_*.png` 同一批模型），原始檔存放於工作區外的 `item-sources/`，不進版控。由 `tools/world/build_items.py` 合併網格、減面（合計 16,948 三角面）、縮貼圖至 256×256 並依 `tools/world/item_icons.py` 同一套染色參數重染、移除法線與 ORM、統一握點於原點並輸出 JPEG 貼圖（946.7 KB）。

| 節點（道具 ID） | 原素材 | 網址 |
| --- | --- | --- |
| `salve` | Granite Mortar and Pestle | https://mint.gg/free-3d-models/granite-mortar-and-pestle |
| `warmth` | Bottle Gourd | https://mint.gg/free-3d-models/bottle-gourd |
| `pitch` | Burning Wooden Torch | https://mint.gg/free-3d-models/burning-wooden-torch |
| `frostSalt` | Gold Coin Pouch | https://mint.gg/free-3d-models/gold-coin-pouch |
| `antidote` | Garlic Bulb | https://mint.gg/free-3d-models/garlic-bulb |
| `shade` | Gold Coin Pouch | https://mint.gg/free-3d-models/gold-coin-pouch |
| `moss` | Kokedama Moss Plant | https://mint.gg/free-3d-models/kokedama-moss-plant |
| `venom` | Medieval War Horn | https://mint.gg/free-3d-models/medieval-war-horn |
| `quill` | White Bird Feather | https://mint.gg/free-3d-models/white-bird-feather |
| `crust` | Quartz Crystal Cluster | https://mint.gg/free-3d-models/quartz-crystal-cluster |
| `tea` | Enamel Camping Kettle | https://mint.gg/free-3d-models/enamel-camping-kettle |
| `mortar` | Masonry Trowel | https://mint.gg/free-3d-models/masonry-trowel |
| `fan` | Folding Hand Fan | https://mint.gg/free-3d-models/folding-hand-fan |
| `dubbin` | Brown Leather Boot | https://mint.gg/free-3d-models/brown-leather-boot |
| `clay` | Medieval Wooden Bucket | https://mint.gg/free-3d-models/medieval-wooden-bucket |
| `spore` | Oyster Mushroom | https://mint.gg/free-3d-models/oyster-mushroom |
| `lime` | Climbing Chalk Bag | https://mint.gg/free-3d-models/climbing-chalk-bag |

新增任何素材都要在這裡登記來源與授權。

## 三位英雄的新武器與橫閂大劍演化（2026-12-25）

取自 [mint.gg](https://mint.gg) 的 CC0 1.0 素材，原始檔存放於工作區外的 `gear-sources/`，不進版控。由 `tools/livery/wear_trio.py` 減面、降飽和低彩度重染（無黃銅、礦燈熄滅不發光）、塑形不同剪影並對齊握點與弓梢。

| 檔案 | 原素材 | 網址 |
| --- | --- | --- |
| `wear_seal_maul.glb`、`wear_seal_maul_brace.glb`、`wear_seal_maul_wedge.glb` | Sledgehammer（mint.gg CC0） | https://mint.gg/free-3d-models/sledgehammer |
| `wear_cord_bow.glb`、`wear_cord_bow_taut.glb`、`wear_cord_bow_gust.glb` | 改自 `wear_warden_bow.glb`（對齊既有 `String` 骨頭） | 專案既有城防舊弓拆件變體 |
| `wear_lantern_staff.glb`、`wear_lantern_staff_ash.glb`、`wear_lantern_staff_hook.glb` | `wear_timer_rod.glb`＋Iron Lantern（mint.gg CC0，熄滅無發光） | https://mint.gg/free-3d-models/iron-lantern |
| `wear_string_gun.glb`、`ui/gear_stringGun.png` | 作者自製（三向圖生成），原始檔在 repo 外的 `stringer-sources/` | 減面到 4,500、底色 1K，見 `tools/livery/stringer_kit.py` |
| `wear_gate_bar_pry.glb`、`wear_gate_bar_bolt.glb` | 改自 `wear_knight_greatsword.glb` | 專案既有橫閂大劍塑形變體 |
| `ui/gear_sealMaul.png`、`ui/gear_cordBow.png`、`ui/gear_lanternStaff.png` | 由上述穿戴模型算圖 | 見 `tools/livery/gear_icons.py` |

## 舊地城的哥布林（2026-12-26）

| 檔案 | 來源 | 說明 |
| --- | --- | --- |
| `foe_scrapper.glb`、`foe_bolter.glb`、`foe_chief.glb` 的身體、鍋子頭盔、手弩、木鉤 | 作者自製（三向圖生成） | 原始檔在 repo 外的 `goblin-sources/`，由 `tools/livery/goblins.py` 綁骨、減面、做動作 |
| 同上，軀幹與重心的動作 | Quaternius「Universal Animation Library 1 & 2」（CC0 1.0） | 來源網址見前面動作一節 |
| `foe_scrapper.glb` 的油罐 | 取自 `flasks.glb` | Quaternius「Fantasy Props MegaKit」（CC0） |
| `foe_chief.glb` 的鏈頭 | 作者自製的滑輪吊架，切下配重石 | 原始檔在 repo 外的素材庫 |

## 材質紋理

`assets/skins/*.jpg` 由 Poly Haven（https://polyhaven.com ，CC0）的 1k 紋理改製，見 `tools/skins/pack.py`：只留明暗與法線，不留顏色。

| 檔案        | 來源               |
| ----------- | ------------------ |
| `stone.jpg` | `rock_boulder_dry` |
| `rock.jpg`  | `rock_face_03`     |
| `wood.jpg`  | `rough_wood`       |
| `iron.jpg`  | `rust_coarse_01`   |
| `weave.jpg` | `hessian_230`      |
