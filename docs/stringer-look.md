# 守弦槍手：造型與動作定案（第 26～30 層）

狀態：2026-12-26，角色場景設計與動作設計兩個角色（AI agent）各自提案、互審一輪後合併，待使用者生成三向圖。

## 一句話

**把自己當成錨座的人。** 弦斷了，他把弦接到自己身上，用身體撐著，到現在還在值勤。英雄的徽記拆了，他的還在。

## 造型

- 身高 2.05 公尺，肩寬 80 公分，上身厚、腿結實。剪影是「一圓一直」：背中央的圓弦鼓，右手的長管槍。
- 頭：貼頭皮的風帽，只遮上半臉的鉛製平板半面罩，一道橫窄縫；露出鼻、嘴、灰鬍碴與下巴。面罩底下是一張完整的活人臉。
- 身體：鉛布短襖，下擺到大腿上三分之一，四片硬襖片、前後左右開衩；Y 形皮背帶；胸口一塊素面鐵牌（議會徽記後製）；左肩一小片鉛板，右肩沒有。
- 背：圓弦鼓，直徑 45、厚 15 公分，微微後傾，鼓頂略高過肩線。
- 左手：五指手套，握一支 45 公分的鈍頭弦鉤。右手：五指手套，握槍。
- 槍：全長 95 公分的黃銅長管轉輪槍，八角管、光滑彈筒，不要槍托，握把底是可以砸人的圓角鐵墩。打贏之後是玩家的第一件黃銅武器。
- 色碼：鉛布 `#7F8F8D`、鉛板 `#4E555C`、皮 `#3E342D`、鐵 `#3C3F45`；黃銅 `#B08A3C` 只用在槍、鼓緣與鉤，身上面積 8% 以下。
- 不要：圓潛水盔、圓窗、氣瓶、軟管、鑽頭、牛仔帽、長風衣、槍套、披風、外露齒輪、尖刺、十字、頭骨。

## 裁定

兩位在互審時各自讓步，左手的方案剛好對調。採用五指手加獨立弦鉤：第二階段「想鬆開弦鉤、手指張不開」，倒下時「終於鬆手」，都要有手指才演得出來。弦高 3 公尺以上時，從弦鼓拋出鉤索掛到弦上，索由程式畫，隨時繃直。

## 動作

- 性格：重量交給左手的鉤，槍一直很穩。左腳在後承重，往左後坐，右腳跟微離地，像在拔河。
- 沿弦：槍口抵住自己的索，側耳聽，一發；火光沿索竄上弦。齊鳴：鉤把索拉低，槍橫壓上去成 X，兩響。散射：槍貼右腰、左前臂托管，低低橫甩兩發。墜鉤（規則裡的 `drill`）：從弦上盪下來，槍底鐵墩下砸，再用鉤反向短掃。
- 快慢刀的提示放在兩段之間：槍不落是快；槍落下、拇指重扳擊錘是慢。
- 割弦：左手抓空、低頭看鉤，連橋墜下，鉤住邊緣翻上來，跪地喘氣，胸口門戶大開。
- 第二階段：想鬆開鉤，手指張不開，索性把索纏上前臂；左肩鉛板滑落，鼓蓋掉落露出纏滿的弦。
- 倒下：槍舉起，沒有開；退出空彈殼，把槍掛在弦上，左手終於鬆開，坐下低頭，面罩滑落，第一次看到臉。

## 可拆件

槍、弦鉤、弦鼓、面罩要生成；鼓蓋、左肩鉛板、左臂纏弦的硬殼、胸口徽記由我們用腳本做。

## 三向圖提示詞

五張分開生成，不要畫在同一張。每張都是正面、側面、背面，同一比例。

### 1. 本體（空手、沒有面罩、沒有弦鼓、沒有槍）

```
Character turnaround sheet, orthographic front view, left side view and back view of the same character, same scale, aligned on one baseline, neutral mid-grey background, flat even studio lighting, no cast shadows. Stylized AA fantasy game character, painterly hand-painted textures, clean readable shapes, not photorealistic.

A tall, heavy-set man in his fifties, 2.05 m, broad 80 cm shoulders, thick torso, sturdy legs. A tired, dutiful tower maintenance worker, not a soldier. Complete living human face: lined skin, normal eyes with eyelids, straight nose, short grey stubble, closed mouth. Tight-fitting leather skullcap hood covering hair and ears, face fully uncovered.

Short coat of thick, dull grey-green lead cloth (#7F8F8D), stiff and heavy, hem ending at the upper third of the thigh, made of four separate stiff panels with open slits at front, back and both sides. Dark brown leather Y-shaped harness (#3E342D) strapped flat and tight against the torso, one small closed iron ring high on the chest, one plain blank rectangular iron plate on the chest. Both shoulders bare of armour. Shallow worn grooves pressed into the cloth by cables. Heavy work trousers, tight cloth leg wraps, plain iron shin guards below the knee, wide flat-soled boots. Plain leather work gloves that end at the wrist.

A-pose: arms held 45 degrees away from the body, elbows slightly bent, palms facing the thighs, all five fingers clearly separated and gently curled as if around a pipe, thumbs apart, both hands EMPTY. Feet shoulder width apart, background visible between the legs and between arms and torso. Chin a fist's width above the chest, collar low, neck free.

Muted, low-saturation colours, worn and patched, no brass on the body.
```

排除（負面提示詞）：

```
diving helmet, round porthole, gas mask, air tank, hoses, drill, weapon, gun, holster, backpack, cowboy hat, wide brim hat, trench coat, long coat, cape, cloak, apron, loose straps, dangling ropes, cables, wires, chains, exposed gears, spikes, horns, cross, skull, glowing parts, text, logo, smoke, ground shadow, perspective, cropped feet, fused fingers, hands holding objects
```

### 2. 長管轉輪槍

```
Weapon turnaround sheet, orthographic left side view, top view and front view of one object, same scale, neutral mid-grey background, flat even lighting, no shadows. Stylized hand-painted game prop, not photorealistic.

An oversized one-handed long-barrelled revolver, 95 cm long in total, built like a tower mechanic's tool. Long thick octagonal barrel of aged brass (#B08A3C, darkened in the recesses, polished on the edges), a large smooth unfluted cylinder with six chambers, a big simple hammer, plain trigger guard. Pistol grip wrapped in dark leather, angled about 110 degrees to the barrel, no shoulder stock. The bottom of the grip ends in a heavy rounded iron pommel block for striking. A single shallow engraved groove runs along the barrel to the cylinder, plain, not glowing. A small iron hanging hook on top of the frame.

Barrel, cylinder, hammer and grip are clearly separate parts.
```

排除：`wooden stock, scope, gears, spikes, skull, engraved text, ornate filigree, glowing runes, hand, strap, sci-fi`

### 3. 弦鉤

```
Prop turnaround sheet, orthographic front, side and top view of one object, same scale, neutral mid-grey background, flat even lighting, no shadows. Stylized hand-painted game prop.

A 45 cm hand-held cable hook used by a tower string keeper. A straight thick iron handle wrapped in dark leather, sized for a gloved hand, a round brass collar, and one large blunt rounded iron hook, thick as two fingers, with a grooved brass roller set inside its curve where a cable would run. A closed iron ring at the bottom end of the handle. Heavy, worn, simple, no sharp points.
```

排除：`cable, rope, chain, spikes, sharp tip, pirate hook, blade, gears, text, hand`

### 4. 弦鼓

```
Prop turnaround sheet, orthographic front, side and back view of one object, same scale, neutral mid-grey background, flat even lighting, no shadows. Stylized hand-painted game prop.

A flat round cable drum worn on the back, 45 cm in diameter and 15 cm thick, like a large closed fishing reel. Smooth dark iron casing (#3C3F45) with a rounded aged-brass rim, the front face open to show a solid, tightly wound spool of thick dark steel cable, the winding modelled as one solid block. One small rounded cable outlet at the upper left of the rim. The back side is a flat iron mounting plate with four rivets.
```

排除：`loose cable, hoses, straps, air tank, shield, gears, clock face, emblem, text, spikes, glowing`

### 5. 半面罩

```
Prop turnaround sheet, orthographic front, side and back view of one object, same scale, neutral mid-grey background, flat even lighting, no shadows. Stylized hand-painted game prop.

A half mask made from one flat, hand-beaten sheet of dull dark lead (#4E555C), covering only the forehead, eyes and cheekbones and ending above the nostrils. One single narrow horizontal viewing slit across both eyes. Slightly bent to follow the face, uneven hammered surface, two iron rivets at the temples with short leather tabs. Simple, plain, worn, a protective tool and not armour. Hollow at the back.
```

排除：`eye holes, skull, face features, goggles, glass, gas mask, horns, ornament, text, full helmet, head, person`
