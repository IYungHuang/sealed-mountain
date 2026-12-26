"""木作共用的手法：木板、圓木、繩。座標都是場上的 (x, 離地高度, z)。材料見 timber.py。"""
import math
import random

from mathutils import Vector

from stonework import TOP
from timber import WOOD, Timber


def kit(name):
    return Timber(name)


def tone(col, k=0.14):
    return [c * random.uniform(1 - k, 1 + k) for c in col]


def board(k, a, b, up, wide, thick=0.05, col=WOOD):
    p, q = (Vector((v[0], -v[2], TOP + v[1])) for v in (a, b))
    k.plank(p, q, Vector((up[0], -up[2], up[1])).normalized(), wide, thick, tone(col), random.uniform(0, 40), 6)


def rod(k, a, b, r, col=WOOD, sag=0.0, n=8, seg=9):
    p, q = (Vector((v[0], -v[2], TOP + v[1])) for v in (a, b))
    k.tube([p.lerp(q, i / n) - Vector((0, 0, sag * math.sin(math.pi * i / n))) for i in range(n + 1)], r, tone(col), seg)
