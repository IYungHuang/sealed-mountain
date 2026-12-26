# 手與手指

程式在 `tools/livery/digits.py`。伊芙是第一個使用者；其他角色的手照同一套換。

- **骨頭**：每根手指三節，名字照 [VRM 1.0](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/humanoid.md)（`RightIndexProximal`、`RightIndexIntermediate`、`RightIndexDistal`；拇指是 `Metacarpal`、`Proximal`、`Distal`）。
- **指根關節**在指縫後面約兩公分，不在指縫上（[Bugbee 1993](https://pubmed.ncbi.nlm.nih.gov/8222413/)：指根皮紋在關節遠端 14～20 mm）。
- **最多彎幾度**：四指 90、105、70；拇指 45、50、80，另外能往手心前面抬 60（[活動度量表](https://highered.mheducation.com/sites/0071474013/student_view0/chapter8/goniometry.html)、[Shimawaki 2019](https://doi.org/10.1155/2019/2839648)）。
- **末節跟著中節彎**，七成（Shimawaki 實測平均 0.75，隨粗細在 0.58～0.88 之間）。
- **握東西**：`closed(手指, Haft(中心, 方向, 半徑))` 三節一起收，哪一節碰到就停哪一節；拇指最後收，先抬起來讓開，再壓在食指與中指外面。別的形狀寫一個有 `gap()` 的類別。
- **不准用**：MANO、GRAB、DexGraspNet、InterHand2.6M，都是非商業授權。

`closed()` 與真人握圓柱的比較（食指，指根／中節／末節；真人數字是 Shimawaki 2019 表 2，CC BY 4.0）：

| 直徑   | 真人        | 算出來的   |
| ------ | ----------- | ---------- |
| 10 mm  | 66／106／48 | 74／85／59 |
| 60 mm  | 40／48／35  | 46／52／36 |
| 120 mm | 32／24／19  | 32／36／25 |
