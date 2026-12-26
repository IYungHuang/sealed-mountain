"""哪支動作照真人的哪一段演。python3 tools/livery/act_heroes.py <英雄> [輸出資料夾]

來源是 tools/rigging/extract_motion.py 抽出來的表（mixamo:…，不在版控內）與 Quaternius（UAL…，CC0）。
命中的時刻照 client/game/core.js 的 MOVES；真人的命中格是量武器頭最快的那一格。
"""
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import numpy as np

from enact import Act, Enactor, Gripped, Splice, Strapped, Take

MODELS = Path(__file__).resolve().parents[2] / "assets" / "models"


def ss(name):
    return "mixamo:ss_" + name


@dataclass(frozen=True)
class Role:
    files: tuple
    #: 給 Enactor，回傳兩隻手各拿什麼
    held: Callable
    lengths: dict
    takes: tuple


IDLE = Act(ss("idle4"))
BLOCK = Act(ss("block_idle"))

PALADIN = (
    Take("Idle", IDLE),
    Take("ReadySteady", IDLE),
    Take("ReadyGuard", BLOCK),
    Take("ReadyDefend", Act(ss("crouch_block_idle"))),
    Take("ReadyPower", Act("mixamo:ax_wide", ((0, 14),), 0.8)),
    Take("ReadySmash", Act("mixamo:ax_down", ((0, 21),), 0.5)),
    Take("ReadyRally", Act(ss("casting"), ((0, 24),), 4)),
    # 先由右往左砸，再反手甩回來
    Take("Slash", Act(Splice((ss("slash"), 0, 22), (ss("slash3"), 19, 47)), ((0, 4), (0.24, 15), (0.36, 18.6), (0.5, 22), (0.64, 26), (0.76, 28.6), (0.95, 34), (1.5, 51)))),
    Take("Cleave", Act("mixamo:ax_wide", ((0, 14), (0.3, 22), (0.43, 28.6), (0.6, 33), (1.47, 72)))),
    Take("Crush", Act("mixamo:ax_down", ((0, 14), (0.42, 22), (0.54, 25.4), (0.8, 31), (1.53, 68)))),
    Take("Counter", Act("mixamo:ax_back", ((0, 4), (0.6, 23), (0.72, 30), (1, 38), (2, 80)))),
    Take("Ram", Act("UAL2:Shield_OneShot", ((0, 0), (0.24, 6.6), (0.36, 13.5), (1.07, 25)))),
    # 蹲下、舉盾、頂住、收回、站起來
    Take(
        "Ward",
        Act(
            Splice((ss("crouch"), 0, 17), (ss("crouch_block"), 0, 14), (ss("crouch_block_idle"), 0, 8), (ss("crouch_unblock"), 0, 20), (ss("crouch_rise"), 0, 15)),
            ((0, 0), (0.3, 18), (0.48, 32), (1.0, 41), (1.53, 78)),
        ),
    ),
    # 舉錘向天，跪下砸地
    Take("Oath", Act(ss("casting"), ((0, 10), (0.16, 38), (0.28, 47), (0.4, 53), (1.1, 72), (1.87, 89)))),
    Take("Roar", Act(ss("powerup"), ((0, 0), (0.28, 12), (0.4, 20), (0.9, 46), (1.33, 71)))),
    Take("ParryA", Act(ss("impact"), ((0, 0), (0.1, 3), (0.5, 21)))),
    # 矮身從下面頂上去
    Take("ParryB", Act(Splice((ss("crouch_block"), 4, 14), (ss("crouch_unblock"), 0, 20), (ss("crouch_rise"), 0, 15)), ((0, 0), (0.1, 11), (0.25, 20), (0.5, 46)))),
    Take("Hit", Act(ss("hit"))),
    Take("Dodge", Act(Splice((ss("crouch"), 0, 17), (ss("crouch_rise"), 0, 15)), ((0, 0), (0.2, 17), (0.53, 33)))),
    Take("Down", Act(ss("death2"), ((0, 22), (0.7, 70)))),
    Take("Run", left=Act(ss("run")), right=Act(ss("run")), pace=True),
    Take("Walk", left=Act(ss("walk")), right=Act(ss("walk")), pace=True),
    # 右手照原本那段丟東西的真人，左手帶著盾
    Take("Throw", left=IDLE, right=Act("mixamo:throw1", ((0, 50), (6 / 30, 62), (28 / 30, 84), (29 / 30, 87), (44 / 30, 132)))),
    # 爬梯沿用原身體與雙臂，左手盾牌順著左前臂轉正
    Take("Climb", refit=("Left",)),
)


def board(actor, right, up, back):
    """盾綁在前臂上的樣子。手腕在盾心往右、往上、往後各多少（靜置時盾的方向）；座標換成握持骨的"""
    face = np.array([0.43, 0.17, 0.886])
    face /= np.linalg.norm(face)
    top = np.array([0, 1.0, 0]) - face * face[1]
    top /= np.linalg.norm(top)
    side = np.cross(top, face)
    rest = actor.rest("HandL")
    local = lambda v: tuple(float(x) for x in rest[:3, :3].T @ v)  # noqa: E731
    spot = np.array([0.387, 1.101, 0.228]) - side * right + top * up - face * back
    return Strapped("HandL", local(spot - rest[:3, 3]), local(-side), local(face))


def paladin(actor):
    return {"Left": board(actor, 0.1, 0.03, 0.075), "Right": Gripped("HandR", (0.006, -0.008, -0.075), (-0.235, 0, 0.972), (0, 1, 0))}


ROLES = {
    "paladin": Role(("hero_paladin.glb", "hero_paladin_crier.glb", "hero_paladin_crier_bare.glb"), paladin, {"Left": 0.2665, "Right": 0.2763}, PALADIN),
}


def main(who, out=MODELS):
    role = ROLES[who]
    # 三個檔案的骨架一樣，算一次就好
    first = MODELS / role.files[1]
    actor = Enactor(first, {}, role.lengths)
    actor.held = role.held(actor)
    clips = {a["name"]: a for a in actor.glb.json["animations"]}
    made = {t.name: actor.enact(clips[t.name], t) for t in role.takes}
    for name in role.files:
        Enactor(MODELS / name, {}).write(made, str(Path(out) / name))
    print("OK", who, len(made), "支動作", len(role.files), "個檔案")


if __name__ == "__main__":
    main(*sys.argv[1:])
