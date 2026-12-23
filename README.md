# 閉山 Sealed Mountain

1～4 人合作的回合制魔王戰。以站位、反應式格擋與電影化演出為核心，故事嚴肅成熟。

國王下令封山，把四千一百一十二人關在火裡，再走進去從裡面頂住門。二十年後，四個當年的共犯一層一層往下走，要去殺他。

## 目前狀態

正在把原型搬進來。Three.js＋WebGPU，只做電腦版，畫風走風格化。

## 文件

- [docs/design.md](docs/design.md)：主要設計，包括故事、五隻魔王、站位、階段、聲音、順序
- [docs/hero-identity.md](docs/hero-identity.md)：四位英雄的招式、鏡頭與特效語言（沿用自原型）
- [docs/positioning-sample.md](docs/positioning-sample.md)：站位樣本的動工設計
- [docs/progression-rules.md](docs/progression-rules.md)：裝備、魂、死亡懲罰、buff（沿用自原型；站位與回合規則已由 design.md 取代）

## 原型

單一關卡的原型在 LuckyTalk 幸運島的「岩魔討伐殿」，兩邊各自獨立：原型維持單一關卡，多魔王與後續內容只在這裡做。需要參考招式節奏與運鏡時，看 [原型的程式](https://github.com/IYungHuang/luckytalk-welfare-bot/tree/1b086f2/src/cli)（`h5-boss-*.ts`）與 [規則](https://github.com/IYungHuang/luckytalk-welfare-bot/blob/1b086f2/src/cloud/tugboss.ts)。

## 目錄

- `assets/models/`：模型（Git LFS）
- `tools/rigging/`：Blender 骨架與動作腳本。從原型搬來，尚未在這個專案的目錄結構下重跑過。

需要先安裝 [Git LFS](https://git-lfs.com)。

## 美術規則

- 不用向量插畫或幾何積木拼湊角色與場景。
- 素材以 CC0 為優先，來源登記在 [assets/ATTRIBUTION.md](assets/ATTRIBUTION.md)。
