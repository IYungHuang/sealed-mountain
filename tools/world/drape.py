"""夾在繩上的布：夾子之間往下兜，褶子從夾子開始、越往下越寬，下緣不齊，兩側往內收。
只算形狀，不認得是哪一場；長度單位是公尺。"""
import math
import random

from mathutils import Vector


def hung(line, out, start, end, drop, pegs=3, seed=0, down=Vector((0, 0, -1)), rows=16, cols=34):
    """line(u)：繩子上 u（0～1）那一點；out：布面朝哪；start～end：布佔繩子的哪一段；drop：垂多長。
    回傳一格一格的點，交給 kit.patch"""
    rng = random.Random(seed)
    lean, skew = rng.uniform(-0.05, 0.05), rng.uniform(-0.08, 0.08)
    folds = [(rng.uniform(0.7, 1.2), rng.uniform(-0.5, 0.5)) for _ in range(pegs + 1)]
    hem = [rng.uniform(-0.05, 0.05) for _ in range(4)]
    out = Vector(out).normalized()
    mid = (start + end) / 2
    grid = []
    for r in range(rows):
        fall = r / (rows - 1)
        row = []
        for c in range(cols):
            s = c / (cols - 1)
            span = s * (pegs - 1)
            near = abs(span - round(span)) * 2
            # 兩個夾子之間的上緣兜下來，愈往下愈看不出來
            scoop = 0.075 * near * near * (1 - 0.6 * fall)
            pull = 1 - 0.13 * math.sin(fall * math.pi * 0.62)
            u = mid + (start + (end - start) * s - mid) * pull
            size, shift = folds[min(pegs, round(span))]
            depth = 0.03 + 0.085 * fall**0.7
            wave = math.cos(2 * math.pi * (span + shift * fall * 0.5)) * depth * size
            wave += 0.03 * fall * math.sin(s * 11 + seed)
            uneven = fall * (skew * (s - 0.5) + sum(h * math.sin((i + 1) * math.pi * s) for i, h in enumerate(hem)))
            # 最外側兩角比較輕，微微翹起
            corner = 0.05 * fall**3 * (abs(s - 0.5) * 2) ** 4
            row.append(line(u) + down * (scoop + drop * fall + uneven - corner) + out * (wave + lean * fall))
        grid.append(row)
    return grid
