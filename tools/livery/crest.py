"""城徽：一道拱門加一根橫閂。每種公服的底形不同，裡面的圖案同一個。"""
import numpy as np


def gate(x, y):
    """城徽：一道拱門"""
    arch = np.where(y > 0.01, np.hypot(x, y - 0.01) - 0.062, np.abs(x) - 0.062)
    return np.maximum(arch, -0.085 - y)


def bar(x, y):
    """門上的橫閂"""
    return np.maximum(np.abs(x) - 0.09, np.abs(y + 0.02) - 0.014)


def larger(shape, k=1.25):
    """俯視時要認得出來，整個放大"""
    return lambda x, y: shape(x / k, y / k) * k
