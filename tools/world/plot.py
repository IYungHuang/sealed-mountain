"""照一塊地的外形蓋東西：鋪石、沿著邊砌石緣、斷牆、塌掉的屋子。
外形是一圈場上的 (x, z)，凹進去的也可以；哪個場地都能用，尺寸由呼叫的一方給。
"""
import math
import random

from mathutils import Vector, noise

from carpentry import board, kit, rod
from dwelling import face, raise_wall
from masonry import at, heap
from stonework import TOP, cells, clip, inset, rock, tidy
from timber import RUNG, WOOD
from vault import pale


def holds(ring, x, z):
    """點在不在外形裡"""
    hit = False
    for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            hit = not hit
    return hit


def span(ring, z):
    """在這個 z 上，外形從哪個 x 到哪個 x；沒有就是 None"""
    xs = sorted(ax + (bx - ax) * (z - az) / (bz - az) for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]) if (az > z) != (bz > z))
    return (xs[0], xs[-1]) if len(xs) > 1 else None


def within(ring, cell):
    """外形落在一塊凸的石板裡的那一部分"""
    out = [Vector(p) for p in ring]
    area = sum(a.x * b.y - b.x * a.y for a, b in zip(cell, cell[1:] + cell[:1]))
    for a, b in zip(cell, cell[1:] + cell[:1]):
        e = (b - a).normalized()
        if out:
            out = clip(out, a, Vector((e.y, -e.x)) if area > 0 else Vector((-e.y, e.x)))
    return tidy(out) if out else []


def ground(name, ring, count, tris, y=0.0, gap=0.045, voxel=0.06):
    """照外形鋪的碎石街面，縫裡是踩實的土。count：整個外框裡大約幾塊"""
    xs, zs = [p[0] for p in ring], [p[1] for p in ring]
    stones = []
    for cell in cells(min(xs), max(xs), min(zs), max(zs), count):
        poly = tidy(inset(cell, gap))
        cut = within(ring, poly) if poly else []
        if cut:
            stones.append((cut, TOP + y + random.uniform(-0.012, 0.006), TOP + y - random.uniform(0.75, 1.1)))
    return rock(name, stones, (0, 0, 0), voxel, tris, 0.8, [([Vector(p) for p in ring], TOP + y - 0.055, TOP + y - 0.75)])


def edging(line, wide=0.36, side=1, rise=(0.015, 0.045), long=(0.7, 1.15)):
    """沿著一條折線的石緣，一塊塊被踩得磨圓。side：石頭在線的哪一邊"""
    stones = []
    for a, b in zip(line, line[1:]):
        a, b = Vector(a), Vector(b)
        far, way = (b - a).length, (b - a).normalized()
        out, d = Vector((-way.y, way.x)) * side * wide, 0.0
        while d < far - 0.05:
            e = min(far, d + random.uniform(*long))
            e = far if far - e < 0.35 else e
            p, q = a + way * (d + 0.012), a + way * (e - 0.012)
            stones.append(([p, q, q + out, p + out], TOP + random.uniform(*rise), TOP - 0.7))
            d = e
    return stones


def facing(a, b, side):
    """一面從 a 到 b 的牆：中點、多寬、正面朝哪（side：在 a→b 的哪一邊）"""
    dx, dz = b[0] - a[0], b[1] - a[1]
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), math.hypot(dx, dz), math.atan2(-dz * side, dx * side)


def stump(name, a, b, side, high, tris, low=0.35, seed=0, **holes):
    """斷牆：一段高一段低，最高 high、最低 low"""
    (x, z), wide, yaw = facing(a, b, side)
    ragged = lambda u: low + (high - low) * min(1, max(0, 0.5 + 1.1 * noise.noise(Vector((u * 0.7 + seed, seed * 3.1, 0)))))  # noqa: E731
    return pale(raise_wall(name, face(wide, high, ruin=ragged, deep=0.4, **holes), at(x, TOP - 0.12, z, yaw), tris, 0.06), 0.3)


def rubble(name, ring, count, high, tris, clear=()):
    """屋子塌下來的石堆：越往裡越高，邊上矮。clear：[(x, z, 半徑)] 這幾處空著"""
    xs, zs = [p[0] for p in ring], [p[1] for p in ring]
    spots = []
    while len(spots) < count:
        x, z = random.uniform(min(xs), max(xs)), random.uniform(min(zs), max(zs))
        if not holds(ring, x, z) or any(math.hypot(x - cx, z - cz) < r for cx, cz, r in clear):
            continue
        near = min((Vector((x, z)) - Vector(p)).length for p in ring)
        k = min(1, near / 2.2)
        spots.append((x, TOP + random.random() ** 0.8 * high * (0.25 + 0.75 * k), z, 0.16 + 0.95 * random.random() ** 2.2))
    return heap(name, spots, tris)


def timbers(name, ring, count, high):
    """壓在石堆上的斷樑與樓板"""
    k, xs, zs = kit(name), [p[0] for p in ring], [p[1] for p in ring]
    done = 0
    while done < count:
        x, z = random.uniform(min(xs), max(xs)), random.uniform(min(zs), max(zs))
        turn, long = random.uniform(0, math.pi), random.uniform(0.9, 2.3)
        dx, dz = math.cos(turn) * long / 2, math.sin(turn) * long / 2
        if not (holds(ring, x - dx, z - dz) and holds(ring, x + dx, z + dz)):
            continue
        y, tip = random.uniform(0.15, high * 0.7), random.uniform(-0.1, 0.55)
        ends = (x - dx, y, z - dz), (x + dx, y + tip, z + dz)
        if done % 3:
            board(k, *ends, (-dz, 0.25, dx), random.uniform(0.18, 0.28), 0.05, random.choice((RUNG, WOOD)))
        else:
            rod(k, *ends, random.uniform(0.07, 0.11), RUNG, n=6, seg=9)
        done += 1
    return k
