# -*- coding: utf-8 -*-
"""Export offline auto-battle evidence, NOT a rotation or a behavior tree.

Run: uv run python -B scripts/export_auto_presets.py [--check]
Only reads the existing plaintext table copy via Tables; BT paths are strings.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True
from scrape_local import Tables, packed_varints

TABLE = Path('D:/GF2_Unpack/Table')
OUTPUT = Path(__file__).resolve().parents[1] / 'dat' / 'auto_presets.js'
SLOTS = (3, 4, 5, 2)  # Same skillNo convention as export_battle_skills.py.


def index(t, name):
    rows = t.rows(name)
    result = {r[1]: r for r in rows}
    if not rows or len(rows) != len(result):
        raise ValueError(f'{name}: empty or repeated keys')
    return result


def property_evidence(t, guns):
    # GunPresetData identifies the per-level property ID convention even for
    # dolls absent from GunPresetGroupPropertyByGroupIdData. Exclude scenario
    # overrides, and don't assume every doll has 60 property rows in this copy.
    groups = defaultdict(dict)
    for r in t.rows('PropertyData'):
        gid, level = divmod(r[1], 100000)
        if gid in guns and 1 <= level <= 60:
            groups[gid][r[1]] = (r.get(51), r.get(54))
    links = defaultdict(list)
    for r in t.rows('GunPresetData'):
        gid, level, pid = r.get(2), r.get(6), r.get(7)
        if gid in guns and pid in groups[gid] and pid == gid * 100000 + level:
            links[gid].append((r[1], pid))
    out = {}
    for gid in guns:
        pairs = set(groups[gid].values())
        if not links[gid] or len(pairs) != 1:
            raise ValueError(f'{gid}: review base property association')
        cap, start = pairs.pop()
        if not isinstance(cap, int) or not isinstance(start, int) or not 0 <= start <= cap:
            raise ValueError(f'{gid}: review PropertyData f51/f54')
        preset, pid = min(links[gid])
        out[gid] = dict(initialIndex=start, maxIndex=cap, resourceConfidence='inferred',
                        propertyEvidence=dict(presetId=preset, propertyId=pid,
                                              levelRows=len(groups[gid]), presetLinks=len(links[gid])))
    return out


def grade_record(t, gun, grade, battle):
    ids = [int(v) for v in grade[11].decode('ascii').split(',')]
    bt = t.text(grade.get(10))
    if not bt or not bt.endswith('.bt') or len(ids) != len(set(ids)):
        raise ValueError(f'Unexpected grade metadata: {grade[1]}')
    by_no = []
    for cat in SLOTS:
        candidates = [x for x in ids if battle[x].get(5) == cat]
        if cat == 3 and gun[18] in candidates:
            by_no.append(gun[18])
        else:
            by_no.append(candidates[0] if len(candidates) == 1 else None)
    return dict(gradeId=grade[1], bt=bt, skillIds=ids, bySkillNo=by_no)


def inspect_ai(t, guns, skill_ids, battle):
    # Evidence only. Do not map AiConfigData.f3 or the suffix of f1 to a
    # vertebra. Some ids in f11 no longer occur in BattleSkillData at all.
    raw = defaultdict(list)
    unresolved = set()
    for key, r in sorted(index(t, 'AiConfigData').items()):
        if r.get(2) not in guns:
            continue
        ids = packed_varints(r[11]) if isinstance(r[11], bytes) else [r[11]]
        expressions = r[12].decode('utf-8').split(';')
        if len(ids) != len(expressions):
            raise ValueError(f'Unpaired AiConfigData.f11/f12 for {key}')
        unresolved.update(set(ids) - battle.keys())
        raw[r[2]].append(dict(id=key, f3=r.get(3), f4=t.text(r.get(4)),
                              skillIds=ids, scoreText=expressions))
    timelines = t.rows('AiTimelineData')
    refs = [r[1] for r in timelines if skill_ids.intersection(
        int(x) for x in re.findall(rb'\d+', r.get(5, b'')))]
    rules = t.rows('BattleSkillAiData')
    conditions = t.rows('BattleConditionData')
    return dict(aiConfigByGunId=dict(raw), unresolvedSkillIds=sorted(unresolved),
                timelineRows=len(timelines), timelineIdsWithGradeSkill=refs,
                targetRuleRows=len(rules),
                maxPotential6Rows=sum(r.get(3) == b'max_potential,6,0' for r in conditions))


def export(t):
    guns = index(t, 'GunData')
    grades = index(t, 'GunGradeData')
    battle = index(t, 'BattleSkillData')
    display = index(t, 'BattleSkillDisplayData')
    ai = index(t, 'AiData')
    resource = property_evidence(t, guns)
    by_doll, by_skill = {}, {}
    bt_paths, skill_ids = set(), set()
    for gid, gun in sorted(guns.items()):
        sid = t.text(gun[5])
        if not sid or sid in by_doll:
            raise ValueError(f'Invalid doll key: {gid}')
        levels = []
        for rank in range(7):
            r = grades[gid * 100 + rank + 1]
            if r[2] != gid:
                raise ValueError(f'Inconsistent GunGradeData.f2: {r[1]}')
            level = grade_record(t, gun, r, battle)
            levels.append(level)
            bt_paths.add(level['bt'])
            skill_ids.update(level['skillIds'])
        by_doll[sid] = dict(gunId=gid, name=t.text(gun[2]), normalId=gun[18],
                            priority=None, **resource[gid], byGrade=levels)
    if len(grades) != 7 * len(guns):
        raise ValueError('Review grade count')
    for x in sorted(skill_ids):
        b, d = battle[x], display[x]
        skill = dict(name=t.text(d.get(2)), categoryId=b.get(5), level=d.get(9),
                     cooldown=b.get(31), indexCost=b.get(34))
        if x in ai:
            skill['aiRaw'] = dict(f2=ai[x].get(2), f3=ai[x].get(3))
        tokens = [s for s in (t.text(b.get(17)) or '').split(';') if s.startswith('7,')]
        if tokens:
            skill['potentialEffectsRaw'] = tokens
        by_skill[x] = skill
    evidence = inspect_ai(t, guns, skill_ids, battle)
    stats = dict(dolls=len(guns), grades=len(grades), btPaths=len(bt_paths),
                 gradeSkills=len(skill_ids), aiSkillMatches=len(skill_ids & ai.keys()),
                 aiConfigGuns=len(evidence['aiConfigByGunId']),
                 aiConfigRows=sum(map(len, evidence['aiConfigByGunId'].values())),
                 basePropertyRows=sum(r['propertyEvidence']['levelRows'] for r in resource.values()),
                 presetLinks=sum(r['propertyEvidence']['presetLinks'] for r in resource.values()))
    return dict(schemaVersion=1, source=TABLE.as_posix(), stats=stats,
                strategyTypes={i: t.text(r[2]) for i, r in sorted(index(t, 'AiStrategyData').items())},
                byDoll=by_doll, bySkillId=by_skill, evidence=evidence)


HEADER = '''// Generated by scripts/export_auto_presets.py from offline tables. No executable AI.
// byDoll[GunData.f5]: gunId=f1, normalId=f18. priority=null 表示未证实默认出招顺序。
// byGrade[0..6]: GunGradeData.f2=gunId, gradeId=f1=100*gunId+椎数+1。
// bt=f10 行为树路径引用（无树内容）；skillIds=f11 原序，仅为技能清单，不是优先级。
// bySkillNo[0..3] 是清单中普攻/主动1/主动2/制胜的技能ID (BattleSkillData.f5=3/4/5/2)。
// 普攻优先精确匹配 normalId，不能唯一映射时为 null；多形态和额外技请查完整 skillIds。
// bySkillId[id]: BattleSkillDisplayData.f2/f9 名称/等级，BattleSkillData.f5/f31/f34 类别/CD/消耗。
// aiRaw=AiData 同技能ID的 f2/f3 原值，语义未确认；缺失字段为 null，不是 0 或权重。
// potentialEffectsRaw=BattleSkillData.f17 的 7,... 段，可能按目标、条件、公式变化，不等于固定回复。
// initialIndex/maxIndex 为 PropertyData.f54/f51 推定的基础导染初值/上限，不含被动、固键、场景等。
// propertyEvidence 示例: GunPresetData[presetId].f2=gunId, f7=propertyId=gunId*100000+f6(等级)。
// levelRows=1..60级中实际存在且取值一致的属性行数。BattleConditionData.f3 有 max_potential,6,0；
// CalculateData[10410701].f3=1:max_potential,1 对应「心智调整」补满导染。无字段名表，故标 inferred。
// strategyTypes=AiStrategyData.f1→f2，仅为选项。BattleSkillAiData 是选目标条件，非出招顺序。
// evidence.aiConfigByGunId 只收 AiConfigData.f2 直连，skillIds=f11，scoreText=f12 同位置评分文本。
// 不执行文本，不按 f3/f4 或 id 尾数对应椎数；部分技能已无法关联，不能当作当前默认方案。
// timelineIdsWithGradeSkill 仅核对 AiTimelineData.f5 的数字是否命中任一 grade.skillIds。
'''


def render(data):
    def compact(obj):
        return json.dumps(obj, ensure_ascii=False, separators=(',', ':'), allow_nan=False)

    parts = []
    for key, value in data.items():
        if key in ('byDoll', 'bySkillId'):
            body = '{\n' + ',\n'.join('  ' + compact(str(k)) + ':' + compact(v)
                                      for k, v in value.items()) + '\n}'
        elif key == 'evidence':
            body = json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)
        else:
            body = compact(value)
        parts.append(compact(key) + ':' + body)
    return HEADER + 'window.GFAutoPresets = {\n' + ',\n'.join(parts) + '\n};\n'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Verify output without writing')
    args = parser.parse_args()
    data = export(Tables(str(TABLE)))
    payload = render(data).encode('utf-8')
    if args.check:
        if OUTPUT.read_bytes() != payload:
            raise SystemExit('auto_presets.js does not match the offline tables')
    else:
        OUTPUT.write_bytes(payload)
    print(data['stats'], 'bytes:', len(payload), 'unresolved AI skills:', data['evidence']['unresolvedSkillIds'])
