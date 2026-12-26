"""哪支動作照真人的哪一段演。python3 tools/livery/act_heroes.py <英雄> [輸出資料夾]

來源是 tools/rigging/extract_motion.py 抽出來的表（mixamo:…，不在版控內）與 Quaternius（UAL…，CC0）。
命中的時刻照 client/game/core.js 的 MOVES；真人的命中格是量武器頭最快的那一格。
"""
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import numpy as np

from clearance import BodyClearance, ClearancePass, FloorClearance, fit_colliders
from enact import Act, Enactor, Follow, Gripped, Splice, Strapped, Take

MODELS = Path(__file__).resolve().parents[2] / "assets" / "models"


def ss(name):
    return "mixamo:ss_" + name


def gs(name):
    return "mixamo:gs_" + name


def lb(name):
    return "mixamo:lb_" + name


def mg(name):
    return "mixamo:mg_" + name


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


GS_IDLE = Act(gs("idle"))
KNIGHT = (
    Take("Idle", GS_IDLE),
    Take("ReadySteady", GS_IDLE),
    Take("ReadyGuard", Act(gs("block"))),
    Take("ReadyDefend", Act(gs("block2"))),
    Take("ReadyPower", Act(gs("slash"), ((0, 12),), 1.5)),
    Take("ReadySmash", Act(gs("casting"), ((0, 19),), 1.5)),
    Take("ReadyRally", Act(gs("powerup"), ((0, 15),), 2.0)),
    # 三連斬：對準 core.js beats [0, 250, 500]（0.36s, 0.61s, 0.86s）
    Take("Slash", Act(Splice((gs("slash"), 0, 25), (gs("slash3"), 12, 34), (gs("slash4"), 5, 44)), ((0, 0), (0.24, 13), (0.36, 17), (0.61, 38), (0.86, 54), (1.5, 88)))),
    Take("Cleave", Act(gs("slash"), ((0, 0), (0.3, 14), (0.43, 17), (0.65, 25), (1.5, 38)))),
    # 重砸二連：0.54s 與 1.02s（收在 80 格，避開尾段大回拉）
    Take("Crush", Act(gs("slash2"), ((0, 0), (0.42, 16), (0.54, 21), (1.02, 56), (1.9, 80)))),
    Take("Counter", Act(gs("spin"), ((0, 0), (0.6, 26), (0.72, 32), (1.1, 42), (2.0, 56)))),
    Take("Ram", Act(gs("attack"), ((0, 0), (0.24, 10), (0.36, 14), (1.07, 36)))),
    Take("Ward", Act(Splice((gs("crouch"), 0, 20), (gs("block2"), 0, 14), (gs("crouch2"), 0, 21)), ((0, 0), (0.3, 16), (0.48, 28), (1.1, 38), (1.6, 56)))),
    Take("Roar", Act(gs("powerup"), ((0, 0), (0.28, 10), (0.4, 18), (0.9, 55), (1.33, 93)))),
    Take("ParryA", Act(gs("impact"), ((0, 0), (0.1, 4), (0.5, 26)))),
    Take("ParryB", Act(gs("impact2"), ((0, 0), (0.1, 14), (0.5, 36)))),
    Take("Hit", Act(gs("impact2"))),
    Take("Dodge", Act(Splice((gs("crouch"), 0, 18), (gs("crouch2"), 0, 18)), ((0, 0), (0.2, 18), (0.53, 36)))),
    # 倒地：身體照 gs_death 倒下，雙手維持握劍不鬆開（避免撒手後左手翻轉）
    Take("Down", body=Act(gs("death"), ((0, 0), (0.7, 52))), left=Act(gs("crouch"), ((0, 0), (0.7, 20))), right=Act(gs("crouch"), ((0, 0), (0.7, 20)))),
    Take("Run", left=Act(gs("run")), right=Act(gs("run")), pace=True),
    Take("Walk", left=Act(gs("walk")), right=Act(gs("walk")), pace=True),
    # 雙手甩劍將劍尖瓶罐拋出（release 0.50s）
    Take("Throw", Act(gs("attack"), ((0, 0), (0.133, 6), (0.5, 14), (1.467, 36)))),
)


def knight(actor):
    rest = actor.rest("Weapon")
    local_p = lambda p: tuple(float(x) for x in rest[:3, :3].T @ (np.asarray(p) - rest[:3, 3]))  # noqa: E731
    local_v = lambda v: tuple(float(x) for x in rest[:3, :3].T @ np.asarray(v))  # noqa: E731
    # 讀取新換好的 PalmL / PalmR 手腕點與朝向；Weapon 本地 +Y 是劍尖（世界 -Y）
    palm_r, palm_l = actor.rest("PalmR"), actor.rest("PalmL")
    return {
        "Right": Gripped("Weapon", local_p(palm_r[:3, 3]), local_v(palm_r[:3, 1]), (0, 1, 0)),
        "Left": Follow("Weapon", local_p(palm_l[:3, 3]), local_v(palm_l[:3, 1])),
    }


LB_IDLE = Act(lb("idle"))
# 弓箭手保留原本已對齊 BowLayer 扣弦與箭骨的 Shoot / ReadyShoot / Riposte / Volley / Cleave / Crush / Counter / Throw / Climb
ARCHER = (
    Take("Idle", LB_IDLE),
    Take("ReadySteady", LB_IDLE),
    Take("ReadyGuard", Act(lb("block"))),
    Take("ReadyDefend", Act(lb("block"), ((0, 28),), 4)),
    Take("ReadyPower", Act(lb("overdraw"), ((0, 35),), 5)),
    Take("ReadySmash", Act(lb("overdraw"), ((0, 60),), 5)),
    Take("ReadyRally", Act(lb("idle2"), ((0, 20),), 6)),
    Take("Slash", Act(lb("recoil"), ((0, 0), (0.24, 5), (0.36, 7), (1.1, 21)))),
    Take("Ram", Act(lb("kick"), ((0, 0), (0.24, 8), (0.36, 14), (1.07, 43)))),
    Take("Ward", Act(lb("block"), ((0, 0), (0.3, 12), (0.48, 28), (1.5, 58)))),
    Take("Roar", Act(lb("idle2"), ((0, 0), (0.4, 30), (1.33, 93)))),
    Take("Flare", Act(lb("draw"), ((0, 0), (0.35, 14), (1.1, 30)))),
    Take("ParryA", Act(lb("hit"), ((0, 0), (0.1, 5), (0.5, 38)))),
    Take("ParryB", Act(lb("dodge_l"), ((0, 0), (0.1, 6), (0.5, 29)))),
    Take("Hit", Act(lb("hit"))),
    Take("Dodge", Act(lb("dodge_b"), ((0, 0), (0.25, 20), (0.53, 49)))),
    Take("Down", Act(lb("death"), ((0, 0), (0.7, 78)))),
    Take("Run", left=Act(lb("run")), right=Act(lb("run")), pace=True),
    Take("Walk", left=Act(lb("walk")), right=Act(lb("walk")), pace=True),
)

MG_IDLE = Act(mg("idle"))
# 法師保留原本已對齊的 Repel / Invoke / Throw / Climb
MAGE = (
    Take("Idle", MG_IDLE),
    Take("ReadySteady", MG_IDLE),
    Take("ReadyGuard", Act(mg("block"))),
    Take("ReadyDefend", Act(mg("crouch"))),
    Take("ReadyPower", Act(mg("1h1"), ((0, 14),), 4)),
    Take("ReadySmash", Act(mg("area1"), ((0, 18),), 4)),
    Take("ReadyRally", Act(mg("cast"), ((0, 14),), 4)),
    Take("Slash", Act(mg("1h2"), ((0, 0), (0.24, 12), (0.36, 15), (1.1, 66)))),
    Take("Cleave", Act(mg("1h1"), ((0, 0), (0.3, 18), (0.43, 24), (1.4, 69)))),
    Take("Crush", Act(mg("2h2"), ((0, 0), (0.42, 30), (0.54, 39), (1.8, 79)))),
    Take("Call", Act(mg("cast"), ((0, 0), (0.28, 14), (0.4, 19), (1.75, 65)))),
    Take("Counter", Act(mg("2h1"), ((0, 0), (0.6, 28), (0.72, 34), (2.0, 80)))),
    Take("Ram", Act(mg("1h3"), ((0, 0), (0.24, 18), (0.36, 25), (1.07, 69)))),
    Take("Ward", Act(Splice((mg("block_s"), 0, 15), (mg("block"), 0, 30)), ((0, 0), (0.3, 15), (0.48, 25), (1.55, 44)))),
    Take("Roar", Act(mg("area2"), ((0, 0), (0.28, 24), (0.4, 54), (1.33, 94)))),
    Take("ParryA", Act(mg("parry"), ((0, 0), (0.1, 6), (0.5, 39)))),
    Take("ParryB", Act(mg("block_s"), ((0, 0), (0.1, 6), (0.5, 15)))),
    Take("Hit", Act(mg("hit"))),
    Take("Dodge", Act(Splice((mg("to_crouch"), 0, 28), (mg("from_crouch"), 0, 30)), ((0, 0), (0.26, 28), (0.53, 57)))),
    Take("Down", Act(mg("death"), ((0, 0), (0.7, 90)))),
    Take("Run", left=Act(mg("run")), right=Act(mg("run")), pace=True),
    Take("Walk", left=Act(mg("run")), right=Act(mg("run")), pace=True),
)


def _gripped_from_palm(actor, bone, palm, shaft_world):
    rest = actor.rest(bone)
    p = actor.rest(palm)
    lp = tuple(float(x) for x in rest[:3, :3].T @ (p[:3, 3] - rest[:3, 3]))
    lv = lambda v: tuple(float(x) for x in rest[:3, :3].T @ np.asarray(v, "f8"))  # noqa: E731
    return Gripped(bone, lp, lv(p[:3, 1]), lv(shaft_world))


def archer(actor):
    return {
        "Left": _gripped_from_palm(actor, "HandL", "PalmL", (-0.942, -0.336, 0)),
        "Right": _gripped_from_palm(actor, "HandR", "PalmR", (0.942, -0.336, 0)),
    }


def mage(actor):
    return {
        "Left": _gripped_from_palm(actor, "HandL", "PalmL", (0, 0, 1)),
        "Right": _gripped_from_palm(actor, "HandR", "PalmR", (0, 1, 0)),
    }


ROLES = {
    "paladin": Role(("hero_paladin.glb", "hero_paladin_crier.glb", "hero_paladin_crier_bare.glb"), paladin, {"Left": 0.2665, "Right": 0.2763}, PALADIN),
    "knight": Role(("hero_knight.glb", "hero_knight_courier.glb", "hero_knight_courier_bare.glb"), knight, {"Left": 0.2738, "Right": 0.277}, KNIGHT),
    "archer": Role(("hero_archer.glb", "hero_archer_warden.glb", "hero_archer_warden_bare.glb"), archer, {"Left": 0.3015, "Right": 0.3015}, ARCHER),
    "mage": Role(("hero_mage.glb", "hero_mage_timer.glb", "hero_mage_timer_bare.glb"), mage, {"Left": 0.2607, "Right": 0.2708}, MAGE),
}


def main(who, out=MODELS):
    role = ROLES[who]
    # 三個檔案的骨架一樣，算一次就好
    first = MODELS / role.files[1]
    actor = Enactor(first, {}, role.lengths)
    actor.held = role.held(actor)
    colliders = fit_colliders(actor)
    hold_bones = sorted({h.bone for h in actor.held.values()})
    two_hand = len(hold_bones) == 1
    rules = (
        []
        if two_hand
        else [
            *(FloorClearance(b, floor_y=0.0, margin=0.02) for b in hold_bones),
            *(BodyClearance(b, colliders, groups=("head", "limb"), margin=0.025) for b in hold_bones),
        ]
    )
    actor.clearance = ClearancePass(rules, smooth_window=5, max_shift=0.25)
    clips = {a["name"]: a for a in actor.glb.json["animations"]}
    made = {t.name: actor.enact(clips[t.name], t) for t in role.takes}
    for name in role.files:
        Enactor(MODELS / name, {}).write(made, str(Path(out) / name), colliders=colliders)
    print("OK", who, len(made), "支動作", len(role.files), "個檔案", len(colliders), "個碰撞體")


if __name__ == "__main__":
    main(*sys.argv[1:])
