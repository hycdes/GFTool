"""Build dat/enemy_presets.js from the offline Table copy, or verify with --check.

One record per enemy ID, default Lv60, including multipart bosses (parent only).
Stats are unmodified PropertyData values, not a reconstruction of battle stats.
No level interpolation, EnemyBalance, stage modifiers, passives or child scaling.
"""
import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
from scrape_local import Tables, dict_of, packed_varints  # protobuf + CN lookup only

TABLE = Path('D:/GF2_Unpack/Table')
OUTPUT = Path(__file__).resolve().parents[1] / 'dat' / 'enemy_presets.js'
DEFAULT_LEVEL = 60


def require(ok, message):
    if not ok:
        raise ValueError(message)


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def build():
    t = Tables(str(TABLE))

    def rows(name):
        data = t.rows(name + 'Data')
        require(data, f'Empty or unreadable: {name}Data')
        return data

    elements = {r[1]: t.text(r[2]) for r in rows('LanguageElement') if 1 in r}
    weapons = {r[1]: t.text(r[2]) for r in rows('LanguageWeaponElement')}
    types = {r[1]: t.text(r[2]) for r in rows('EnemyBattleType')}
    require(set(weapons) == {2, 4, 8, 16, 32}, 'Unexpected weapon bits')
    require(all(weapons.values()) and all(elements.values()), 'Missing language labels')

    def element_ids(v):
        if isinstance(v, bytes):
            v = [int(x) for x in v.decode('ascii').split(',')]
        elif isinstance(v, int):
            v = [v]
        require(all(x in elements for x in v), f'Unknown element: {v}')
        return v

    def mask(n):
        require(n >= 0 and n & ~sum(weapons) == 0, f'Invalid weapon mask: {n}')
        return n

    # WeakMap: only positive, explicit values are candidates for a level override.
    # Preserve missing vs -1 separately. Never infer immunity or an actual multiplier.
    weak = defaultdict(list)
    for r in rows('WeakMap'):
        a, b = r.get(5), r.get(6)
        a = None if a is None else -1 if a == b'-1' else element_ids(a)
        b = None if b is None else -1 if b == 2**64 - 1 else mask(b)
        weak[r[2]].append([r[3], r[4], r[1], a, b])
    for ranges in weak.values():
        ranges.sort()
        require(all(x[1] <= y[0] for x, y in zip(ranges, ranges[1:])), 'Overlapping WeakMap')

    refs = Counter(r.get(2) for r in rows('StageEnemy'))
    enemies, seen = [], set()
    for parent in (False, True):
        for r in rows('EnemyParent' if parent else 'Enemy'):
            eid = r[1]
            name = t.text(r[9 if parent else 40])
            basic = t.text(r[3 if parent else 17])
            if not name or not re.search(r'[\u4e00-\u9fff]', name) or re.search(
                    '测试|占位|废弃|弃用|调试|删除', name + (basic or '')):
                continue
            require(eid not in seen, f'Duplicate enemy ID: {eid}')
            seen.add(eid)
            if parent:
                v = r.get(16, [])
                elem = packed_varints(v) if isinstance(v, bytes) else v
                group, weapon, wg, kind = r[17], r.get(45, 0), 0, None
            else:
                group, elem, weapon = r[16], r.get(38, []), r.get(47, 0)
                wg, kind = r.get(49, 0), types.get(r.get(53))
            require(not wg or wg in weak, f'Unknown WeakMap group: {wg}')
            enemies.append([eid, name, group, element_ids(elem), mask(weapon), wg,
                            kind, refs[eid], int(parent)])

    # Resolve the actual level-to-property link before compacting. PropertyData
    # f2/3/5/8 match scrape_local.py:fallback_attr; absent f8 stays unknown.
    groups = {e[2] for e in enemies}
    links = defaultdict(dict)
    for r in rows('LevelProperty'):
        if r.get(11) not in groups:
            continue
        group, level, pid = r[11], r[12], r[13]
        require(level not in links[group] and pid == group * 1000 + level,
                f'Unexpected LevelProperty link: {r}')
        links[group][level] = pid
    props = {r[1]: (r.get(5), r.get(3), r.get(2), r.get(8)) for r in rows('Property')
             if r[1] // 1000 in groups}
    # PropertyNew codes are not LanguageProperty IDs. Retain the raw extension
    # map for inspection; no assumption about element order, units or formula.
    extra = {}
    for r in rows('PropertyNew'):
        if r[1] not in props or 2 not in r:
            continue
        values = {}
        for block in r[2] if isinstance(r[2], list) else [r[2]]:
            kv = dict_of(block)
            v = kv[2]
            values[kv[1]] = v - 2**64 if v >= 2**63 else v
        extra[r[1]] = tuple(sorted(values.items()))

    # Deduplicate identical stat columns and raw extensions across variants.
    columns, extras, curves = {}, {(): 0}, {}
    for group in sorted(groups):
        valid = {lv: pid for lv, pid in links[group].items()
                 if pid in props and all(v is not None for v in props[pid][:3])}
        require(DEFAULT_LEVEL in valid, f'Missing Lv60 stats for {group}')
        lo, hi = min(valid), max(valid)
        require(len(valid) == hi - lo + 1, f'Internal gap for {group}')
        seq = []
        for lv in range(lo, hi + 1):
            pid = valid[lv]
            extension = extra.get(pid, ())
            seq.append((*props[pid], extras.setdefault(extension, len(extras))))
        curves[group] = [lo, hi] + [columns.setdefault(c, len(columns)) for c in zip(*seq)]

    # Prefer stage-referenced IDs with explicit stability, then the most-used
    # variant. Primary is a UI convenience, not an assertion of canonical status.
    def order(e):
        return (props[links[e[2]][DEFAULT_LEVEL]][3] is None, -e[7], e[0])

    primary = set()
    for e in sorted(enemies, key=order):
        e.append(int(e[1] not in primary))
        primary.add(e[1])
    enemies.sort(key=lambda e: (-e[-1], *order(e)))
    print(f'{len(enemies)} IDs, {len(primary)} names, {len(groups)} groups, '
          f'{sum(e[7] > 0 for e in enemies)} stage-referenced, '
          f'{sum(e[8] for e in enemies)} multipart parents')
    data = {'elements': elements, 'weapons': weapons, 'weak': dict(sorted(weak.items())),
            'extensions': [dict(k) if k else None for k in extras], 'curves': curves,
            'columns': list(columns), 'rows': enemies}
    lines = [HEADER]
    for key, value in data.items():
        text = '[\n' + ',\n'.join(map(compact, value)) + '\n]' if key in ('columns', 'rows') else compact(value)
        lines.append(f'const {key} = {text};\n')
    return ''.join(lines) + API


HEADER = '''// Generated by scripts/export_enemies.py from the offline Table snapshot.
// EnemyData f16 / EnemyParentData f17 -> LevelPropertyData f11/12/13 -> PropertyData f1.
// Lv60 defaults; def/hp/atk/stability = f5/3/2/8. Not stage-adjusted battle stats.
// Weaknesses are configuration hints only. Unknown resistance is null, NOT zero.
(function () {
"use strict";
'''

API = '''
const byId = new Map(rows.map(r => [r[0], r]));
const ammo = bits => Object.keys(weapons).filter(k => bits & k).map(k => weapons[k]);
const names = ids => ids.map(i => elements[i]);
function atLevel(enemyId, level) {
  const r = byId.get(Number(enemyId));
  level = Number(level);
  if (!r || !Number.isInteger(level)) return null;
  const [id, name, groupId, elem, bits, wg, type, stageRefs, parent, primary] = r;
  const [minLevel, maxLevel, d, h, a, s, x] = curves[groupId];
  if (level < minLevel || level > maxLevel) return null;
  const offset = level - minLevel;
  // Explicit ranges interpreted as [from,to). A gap (notably Lv66), -1 or
  // missing fields fall back to the base hints, never to a guessed multiplier.
  const m = wg && weak[wg].find(v => level >= v[0] && level < v[1]);
  const useElem = !!(m && Array.isArray(m[3]));
  const useAmmo = !!(m && m[4] > 0);
  const elementWeakness = names(useElem ? m[3] : elem);
  const weaponWeakness = ammo(useAmmo ? m[4] : bits);
  return {
    id, name, level, minLevel, maxLevel, groupId, propertyId: groupId * 1000 + level,
    sourceTable: parent ? 'EnemyParentData' : 'EnemyData', type, stageRefs, primary: !!primary,
    def: columns[d][offset], hp: columns[h][offset], atk: columns[a][offset],
    stability: columns[s][offset], resistance: null, propertyNewRaw: extensions[columns[x][offset]],
    weakness: elementWeakness.concat(weaponWeakness), elementWeakness, weaponWeakness,
    baseWeakness: names(elem).concat(ammo(bits)), weakGroupId: wg || null,
    weakMapId: m ? m[2] : null,
    weaknessSource: useElem && useAmmo ? 'WeakMap' : useElem || useAmmo ? 'mixed' : 'base'
  };
}
window.GFEnemyAtLevel = atLevel;
window.GFEnemies = rows.map(r => atLevel(r[0], 60));
})();
'''


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Verify existing output without writing')
    args = parser.parse_args()
    result = build().encode('utf-8')
    if args.check:
        require(OUTPUT.read_bytes() == result, 'Generated file differs from snapshot')
        print('Verified', len(result), 'bytes')
    else:
        with OUTPUT.open('xb') as fp:
            fp.write(result)
        print('Created', OUTPUT, len(result), 'bytes')
