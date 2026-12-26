"""把掃描紋理的三張圖（顏色、法線、粗糙度）併成一張：R 明暗（攤平過，平均 0.5）、G 法線 x、B 法線 y。
顏色不留：石頭是什麼色由 client/gfx/matter 決定，這裡只給紋路。

python3 tools/skins/pack.py <放原圖的資料夾> <assets/skins>
原圖是 Poly Haven 的 1k JPG：<名字>_diff_1k.jpg（或 <名字>.jpg）、<名字>_nor_gl.jpg
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

#: 輸出名 → (來源, 攤平的半徑：越小留下的大片深淺越少)
SKINS = {
    "stone": ("rock_boulder_dry", 90),
    "rock": ("rock_face_03", 120),
    "wood": ("rough_wood", 110),
    "iron": ("rust_coarse_01", 60),
    "weave": ("hessian_230", 40),
}


def square(path):
    """布的原圖不是正方形，邊長也要是 2 的次方才好鋪"""
    return Image.open(path).convert("RGB").resize((1024, 1024), Image.LANCZOS)


def flatten(grey, radius):
    """拿掉大片的深淺，鋪滿整面牆才看不出一格一格重複"""
    size = grey.shape[0]
    wrapped = Image.fromarray(np.uint8(np.tile(grey, (3, 3)) * 255))
    broad = np.asarray(wrapped.filter(ImageFilter.GaussianBlur(radius)), float)[size : 2 * size, size : 2 * size] / 255
    fine = grey - broad * 0.8
    fine -= fine.mean()
    return np.clip(0.5 + fine * (0.17 / fine.std()), 0, 1)


def main(source, out):
    for name, (origin, radius) in SKINS.items():
        colour = next(p for p in (source / f"{origin}_diff_1k.jpg", source / f"{origin}.jpg") if p.exists())
        rgb = np.asarray(square(colour), float) / 255
        normal = np.asarray(square(source / f"{origin}_nor_gl.jpg"))
        shade = flatten(rgb @ (0.3, 0.55, 0.15), radius)
        packed = np.dstack([np.uint8(shade * 255), normal[..., 0], normal[..., 1]])
        Image.fromarray(packed).save(out / f"{name}.jpg", quality=88, subsampling=0)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
