"""把真人動補（Quaternius UAL1／UAL2，CC0）的重心疊到人形敵人身上，改寫 assets/models 裡的檔案。

手、武器、腳掌照原本的動作走，只把真人的髖、脊椎與頭的起伏疊上去：這個角色特有的手勢
（伊芙撫胸、叩地，礦工拖著鎬）、武器落點與腳踩的地方都不會變。
沒列在這裡的動作（倒下、上發條、站起來…）原封不動。

模型要先由各自的腳本（brann.py、eve.py…）做好；處理過的檔案會拒絕再疊一次。

用法：python3 tools/livery/retarget_bosses.py [brann gaffer miner eve timekeeper]
"""
import sys
from dataclasses import dataclass
from pathlib import Path

from glb import Glb
from retarget_heroes import HeroClipRefiner, HeroClipSpec

MODELS = Path(__file__).resolve().parents[2] / "assets" / "models"
#: 高舉到頂、打中的時刻：所有敵人的出招都一樣
TOP, LAND = 0.45, 0.267


def idle(name, source, torso=0.6):
    return HeroClipSpec(name, source, torso_weight=torso, hip_bob_weight=0.7, hip_sway_weight=0.5)


def walk(source, torso=0.5):
    return HeroClipSpec("Walk", source, torso_weight=torso, hip_bob_weight=0.45, hip_sway_weight=0.4, loop=True)


@dataclass(frozen=True)
class Swing:
    """真人的一次出手：start→top 蓄力，land 打中，end 收回來（秒）"""

    source: str
    start: float
    top: float
    land: float
    end: float
    mirror: bool = False


CHOP = Swing("UAL1:Sword_Attack", 0.0, 0.30, 0.50, 0.95)
SLASH = Swing("UAL2:Sword_Regular_A", 0.0, 0.17, 0.27, 0.43)
SLASH_LEFT = Swing("UAL2:Sword_Regular_A", 0.0, 0.17, 0.27, 0.43, mirror=True)
BACKHAND = Swing("UAL2:Sword_Regular_B", 0.0, 0.13, 0.25, 0.45)
BACKHAND_LEFT = Swing("UAL2:Sword_Regular_B", 0.0, 0.13, 0.25, 0.45, mirror=True)
CLEAVE = Swing("UAL2:Sword_Regular_C", 0.17, 0.50, 0.80, 1.30)
THRUST = Swing("UAL1:Punch_Cross", 0.0, 0.13, 0.30, 0.70)
THROW = Swing("UAL2:OverhandThrow", 0.0, 0.30, 0.40, 0.75)
CLAW = Swing("UAL2:Zombie_Scratch", 0.0, 0.53, 0.80, 1.25)
BASH = Swing("UAL2:Shield_OneShot", 0.0, 0.22, 0.45, 0.83)
CHARGE = Swing("UAL2:Shield_Dash", 0.0, 0.07, 0.23, 0.90)


def blow(suffix, swing, torso=0.75):
    """一對舉起（Windup）、打下（Strike）：兩支共用同一段真人動作，舉到頂的姿勢才接得上"""
    body = dict(torso_weight=torso, hip_bob_weight=0.6, hip_sway_weight=0.45, mirror=swing.mirror)
    return [
        HeroClipSpec("Windup" + suffix, swing.source, swing.start, swing.end, beats=((0.033, swing.start), (TOP, swing.top)), fades=(True, False), **body),
        HeroClipSpec("Strike" + suffix, swing.source, swing.start, swing.end, beats=((0.033, swing.top), (LAND, swing.land), (0.667, swing.end)), fades=(False, True), **body),
    ]


def flinch(source="UAL1:Hit_Chest", end=0.33):
    return HeroClipSpec("Hit", source, 0.0, end, torso_weight=0.7, hip_bob_weight=0.5, hip_sway_weight=0.4)


@dataclass(frozen=True)
class Subject:
    """一個角色。files：要改寫的檔案，第一個拿來算，其餘是同一副骨架的其他版本；layers：每支動作疊什麼"""

    files: tuple
    layers: tuple

    def run(self):
        first = HeroClipRefiner(MODELS / self.files[0])
        clips = {a["name"]: a for a in first.glb.json["animations"]}
        if any((a.get("extras") or {}).get("captured") for a in clips.values()):
            raise SystemExit(f"{self.files[0]} 已經處理過；先用它自己的腳本重做一份")
        done = {}
        for spec in self.layers:
            clock, hips, turns, _ = first.refine_above(clips[spec.name], spec)
            done[spec.name] = (clock, hips, {first.nodes[i]["name"]: rows for i, rows in turns.items()})
        for file in self.files:
            path = str(MODELS / file)
            HeroClipRefiner(path).apply_overrides(done, path)
            glb = Glb(path)
            for a in glb.json["animations"]:
                if a["name"] in done:
                    a["extras"] = {"captured": True}
            glb.save(path)
        print("OK", *self.files, len(done))


SUBJECTS = {
    "miner": Subject(
        ("foe_miner.glb", "foe_waiting.glb"),
        (idle("Idle", "UAL2:Zombie_Idle_Loop"), *blow("", CHOP), *blow("Hurl", THROW), flinch("UAL1:Hit_Head", 0.43)),
    ),
    "eve": Subject(
        ("boss_eve.glb",),
        (
            idle("Idle", "UAL2:Idle_Lantern_Loop", 0.5), idle("IdleRage", "UAL2:Zombie_Idle_Loop", 0.4), walk("UAL1:Walk_Formal_Loop", 0.4),
            *blow("", CLAW, 0.55), *blow("Lantern", SLASH_LEFT, 0.6), *blow("Gather", BACKHAND, 0.5), flinch(),
        ),
    ),
    "gaffer": Subject(
        ("boss_gaffer.glb",),
        (idle("Idle", "UAL1:Sword_Idle"), walk("UAL2:Walk_Carry_Loop"), *blow("", CHOP), *blow("Sweep", BACKHAND_LEFT), *blow("Back", BACKHAND), flinch()),
    ),
    "brann": Subject(
        ("boss_brann.glb",),
        (
            idle("Idle", "UAL2:Idle_Shield_Loop"),
            *blow("", BASH), *blow("Sweep", SLASH), *blow("Back", BACKHAND), *blow("Charge", CHARGE), *blow("Lock", CHOP), flinch(),
        ),
    ),
    # 倒下、假死、上發條、站起來要和砌石像的手對得上，不列
    "timekeeper": Subject(
        ("boss_timekeeper.glb",),
        (
            idle("Idle", "UAL1:Sword_Idle", 0.5), idle("IdleRage", "UAL2:Zombie_Idle_Loop", 0.5), walk("UAL1:Walk_Formal_Loop"),
            *blow("", CHOP), *blow("Toll", CHOP), *blow("Sweep", CLEAVE), *blow("Seal", THRUST), flinch(),
        ),
    ),
}

if __name__ == "__main__":
    for name in sys.argv[1:] or SUBJECTS:
        SUBJECTS[name].run()
