"""夾在繩上的布：夾子之間往下兜，褶子從夾子開始、越往下越寬，下緣不齊，兩側往內收。
只算形狀，不認得是哪一場；長度單位是公尺。"""
import math
import random

from mathutils import Vector


def hung(line, out, start, end, drop, pegs=3, seed=0, down=Vector((0, 0, -1)), rows=18, cols=58):
    """line(u)：繩子上 u（0～1）那一點；out：布面朝哪；start～end：布佔繩子的哪一段；drop：垂多長。
    回傳一格一格的點，交給 kit.patch"""
    rng = random.Random(seed)
    lean, skew = rng.uniform(-0.05, 0.05), rng.uniform(-0.08, 0.08)
    folds = [(rng.uniform(0.7, 1.2), rng.uniform(-0.5, 0.5)) for _ in range(pegs + 1)]
    # 夾子之間再細分的褶：每一道的寬窄與深淺都不同，邊界接得起來
    many = (pegs - 1) * 3
    ends = [0.0] + [i + rng.uniform(-0.28, 0.28) for i in range(1, many)] + [float(many)]
    deep = [rng.uniform(0.45, 1.25) for _ in range(many)]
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
            pull = 1 - 0.2 * math.sin(fall * math.pi * 0.62)
            u = mid + (start + (end - start) * s - mid) * pull
            size, shift = folds[min(pegs, round(span))]
            depth = 0.03 + 0.085 * fall**0.7
            wave = math.cos(2 * math.pi * (span + shift * fall * 0.5)) * depth * size
            wave += 0.03 * fall * math.sin(s * 11 + seed)
            # 細褶的脊是尖的、谷是寬的；從夾子往下散開，中途有的併掉
            at = s * many
            i = next(i for i in range(many) if at <= ends[i + 1] + 1e-6)
            inside = (at - ends[i]) / (ends[i + 1] - ends[i])
            ridge = 1 - math.sqrt(abs(math.sin(math.pi * inside)))
            wave += ridge * deep[i] * (0.03 + 0.06 * math.sin(math.pi * min(1, fall * 0.8 + 0.12)))
            uneven = fall * (skew * (s - 0.5) + sum(h * math.sin((i + 1) * math.pi * s) for i, h in enumerate(hem)))
            # 最外側兩角比較輕，微微翹起
            corner = 0.05 * fall**3 * (abs(s - 0.5) * 2) ** 4
            row.append(line(u) + down * (scoop + drop * fall + uneven - corner) + out * (wave + lean * fall))
        grid.append(row)
    return grid


def measure(grid, held=0):
    """一塊布的每一點量兩組公尺數，寫進模型給材質用（client/gfx/matter/hung.js）：
    (離左右邊, 離下緣)、(離左邊, 離釘住的那一排)。held：前幾排是綁死的，風吹不動"""
    rows, cols = len(grid), len(grid[0])
    across = [[0.0] * cols for _ in range(rows)]
    down = [[0.0] * cols for _ in range(rows)]
    for r in range(rows):
        for c in range(cols):
            if c:
                across[r][c] = across[r][c - 1] + (grid[r][c] - grid[r][c - 1]).length
            if r:
                down[r][c] = down[r - 1][c] + (grid[r][c] - grid[r - 1][c]).length
    return [
        [
            (
                (min(across[r][c], across[r][-1] - across[r][c]), down[-1][c] - down[r][c]),
                (across[r][c], max(0.0, down[r][c] - down[held][c])),
            )
            for c in range(cols)
        ]
        for r in range(rows)
    ]
