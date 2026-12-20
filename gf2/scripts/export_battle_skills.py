# -*- coding: utf-8 -*-
"""Export verifiable GF2 human battle-skill metadata from offline protobuf tables.

Only the offline Table copy and the existing tdoll_stat.js are read.  Skill
descriptions are deliberately not parsed: combat values come from the numeric
BattleSkillData / BattleSkillDisplayData fields and the raw effect string is
kept for independent verification.

Usage:
    uv run python scripts/export_battle_skills.py \
        --table D:/GF2_Unpack/Table \
        --out D:/GFTool/gf2/dat/battle_skills.js
"""
import argparse
import json
import os
import re
import sys
from collections import OrderedDict, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import scrape_local as s  # noqa: E402

DEFAULT_TABLE = r'D:\GF2_Unpack\Table'
DEFAULT_OUT = os.path.join(ROOT, 'dat', 'battle_skills.js')
DEFAULT_DOLL_DATA = os.path.join(ROOT, 'dat', 'tdoll_stat.js')

SKILL_TYPE = {
    3: 'normal',
    4: 'active1',
    5: 'active2',
    2: 'ultimate',
}


def first(value):
    return value[0] if isinstance(value, list) and value else value


def as_text(value):
    if isinstance(value, (bytes, bytearray)):
        return value.decode('utf-8', 'replace')
    return value if isinstance(value, str) else None


def parse_int(value):
    value = first(value)
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def parse_csv_ids(value):
    value = as_text(value)
    if not value:
        return []
    return [int(x.strip()) for x in value.split(',') if x.strip().isdigit()]


def load_tdoll_stat(path):
    """Return existing tdoll_stat order/name without reading descriptions."""
    if not os.path.exists(path):
        return OrderedDict()
    raw = open(path, encoding='utf-8').read()
    marker = 'window.TDOLL_STAT'
    start = raw.find(marker)
    if start < 0:
        return OrderedDict()
    payload = raw[raw.find('=', start) + 1:]
    payload = payload[:payload.rfind('}') + 1]
    try:
        data = json.loads(payload)
    except (ValueError, TypeError):
        return OrderedDict()
    return OrderedDict(
        (sid, {'name': row.get('name', '')})
        for sid, row in data.items()
        if isinstance(row, dict)
    )


def skill_family(display_rows):
    families = defaultdict(list)
    for row in display_rows:
        skill_id = parse_int(row.get(1))
        level = parse_int(row.get(9))
        if skill_id is None or level is None or level < 1:
            continue
        families[skill_id - level + 1].append(row)
    for rows in families.values():
        rows.sort(key=lambda row: parse_int(row.get(9)) or 0)
    return families


def gun_grade_rows(t, gun_id):
    rows = [row for row in t.rows('GunGradeData') if parse_int(row.get(2)) == gun_id]
    rows.sort(key=lambda row: parse_int(row.get(1)) or 0)
    return rows


def referenced_skill_ids(t, gun_row, battle_by_id):
    """Mirror scrape_local.py's stable normal/active/ultimate selection."""
    ids = []
    normal = parse_int(gun_row.get(18))
    if normal is not None:
        ids.append(normal)

    grades = gun_grade_rows(t, parse_int(gun_row.get(1)))
    category_first = {}
    if grades:
        for skill_id in parse_csv_ids(grades[0].get(11)):
            category = parse_int(battle_by_id.get(skill_id, {}).get(5))
            if category in (4, 5, 2) and category not in category_first:
                category_first[category] = skill_id
    for category in (4, 5, 2):
        if category in category_first:
            ids.append(category_first[category])
    return ids


def raw_effect(row):
    return as_text(row.get(17)) or ''


def pow_values(raw):
    """Read only unambiguous numeric `pow,<integer>` tokens from f17."""
    raw_values = []
    for segment in raw.split(';'):
        parts = [part.strip() for part in segment.split(',')]
        for index, part in enumerate(parts[:-1]):
            if part.lower() != 'pow':
                continue
            value = parts[index + 1]
            if re.fullmatch(r'-?\d+(?:\.\d+)?', value):
                number = float(value)
                if number >= 0:
                    raw_values.append(int(number) if number.is_integer() else number)
    return raw_values


def ammo_type(t, battle_row, weapon_id):
    element = parse_int(battle_row.get(45))
    mapped = s.AMMO_BY_ELEMENT.get(element)
    if mapped:
        return mapped
    if element == 1:
        return s.AMMO_BY_WEAPON.get(weapon_id)
    return None


def field_sources():
    return OrderedDict([
        ('originalSkillId', 'BattleSkillData.f1 / BattleSkillDisplayData.f1'),
        ('categoryId', 'BattleSkillData.f5'),
        ('attributeTypeId', 'BattleSkillData.f6'),
        ('effectRaw', 'BattleSkillData.f17'),
        ('cooldown', 'BattleSkillData.f31'),
        ('indexCost', 'BattleSkillData.f34'),
        ('ammoType', 'BattleSkillData.f45; fallback from GunData.f23 weapon type'),
        ('stabilityDamage', 'BattleSkillDisplayData.f23; fallback to `2,<n>` in BattleSkillData.f17'),
        ('level', 'BattleSkillDisplayData.f9'),
        ('icon', 'BattleSkillDisplayData.f10'),
    ])


def make_level(t, display_row, battle_row, skill_type, skill_no, doll_id, gun_id, weapon_id):
    skill_id = parse_int(display_row.get(1))
    category_id = parse_int(battle_row.get(5))
    attribute_id = parse_int(battle_row.get(6))
    effect = raw_effect(battle_row)
    raw_multipliers = pow_values(effect)
    pct = [value / 10 for value in raw_multipliers]
    stability = s.display_stability(t, display_row)
    if stability is None:
        stability = s.stability_damage(battle_row)

    out = OrderedDict([
        ('dollId', doll_id),
        ('gunId', gun_id),
        ('skillNo', skill_no),
        ('skillType', skill_type),
        ('level', parse_int(display_row.get(9))),
        ('originalSkillId', skill_id),
        ('categoryId', category_id),
        ('attributeTypeId', attribute_id),
        ('attributeType', s.ELEMENT_NAMES.get(attribute_id)),
        ('cooldown', parse_int(battle_row.get(31))),
        ('indexCost', parse_int(battle_row.get(34))),
        ('cost', parse_int(battle_row.get(34))),
        ('stabilityDamage', stability),
        ('ammoType', ammo_type(t, battle_row, weapon_id)),
        ('multiplierPct', pct[0] if len(pct) == 1 else None),
        ('multipliersPct', pct),
        ('multipliersRaw', raw_multipliers),
        ('effectRaw', effect),
        ('displayId', skill_id),
        ('icon', as_text(display_row.get(10)) or ''),
        ('verify', OrderedDict([
            ('battleSkillDataId', skill_id),
            ('battleSkillDataFields', OrderedDict([
                ('f5', category_id),
                ('f6', attribute_id),
                ('f17', effect),
                ('f31', parse_int(battle_row.get(31))),
                ('f34', parse_int(battle_row.get(34))),
                ('f45', parse_int(battle_row.get(45))),
            ])),
            ('battleSkillDisplayDataFields', OrderedDict([
                ('f1', skill_id),
                ('f9', parse_int(display_row.get(9))),
                ('f10', as_text(display_row.get(10)) or ''),
                ('f23', parse_int(display_row.get(23))),
            ])),
        ])),
    ])
    return out


def export(t, doll_stat):
    display_rows = t.rows('BattleSkillDisplayData')
    battle_rows = t.rows('BattleSkillData')
    display = {parse_int(row.get(1)): row for row in display_rows if parse_int(row.get(1)) is not None}
    battle = {parse_int(row.get(1)): row for row in battle_rows if parse_int(row.get(1)) is not None}
    families = skill_family(display_rows)
    weapons = {parse_int(row.get(1)): parse_int(row.get(23)) for row in t.rows('GunData')}

    guns = []
    for row in t.rows('GunData'):
        gun_id = parse_int(row.get(1))
        doll_id = t.text(row.get(5))
        if gun_id is None or not doll_id or (doll_stat and doll_id not in doll_stat):
            continue
        if not parse_int(row.get(18)):
            continue
        guns.append((doll_id, gun_id, row))

    by_doll = OrderedDict()
    counts = OrderedDict([('dolls', 0), ('skillFamilies', 0), ('levelRows', 0)])
    for doll_id, gun_id, gun_row in guns:
        selected = referenced_skill_ids(t, gun_row, battle)
        by_no = OrderedDict()
        seen_bases = set()
        for skill_no, selected_id in enumerate(selected):
            display_row = display.get(selected_id)
            battle_row = battle.get(selected_id)
            if not display_row or not battle_row:
                continue
            level = parse_int(display_row.get(9)) or 1
            base_id = selected_id - level + 1
            if base_id in seen_bases:
                continue
            seen_bases.add(base_id)
            rows = families.get(base_id, [])
            if not rows:
                continue
            base_battle = battle.get(parse_int(rows[0].get(1)), battle_row)
            category_id = parse_int(base_battle.get(5))
            skill_type = SKILL_TYPE.get(category_id, 'unknown')
            levels = []
            for row in rows:
                row_id = parse_int(row.get(1))
                current_battle = battle.get(row_id, {})
                level_row = make_level(
                    t, row, current_battle, skill_type, skill_no,
                    doll_id, gun_id, weapons.get(gun_id),
                )
                levels.append(level_row)
            entry = OrderedDict([
                ('dollId', doll_id),
                ('gunId', gun_id),
                ('skillNo', skill_no),
                ('skillType', skill_type),
                ('categoryId', category_id),
                ('baseSkillId', base_id),
                ('levels', levels),
            ])
            by_no[str(skill_no)] = entry
            counts['skillFamilies'] += 1
            counts['levelRows'] += len(levels)

        by_doll[doll_id] = OrderedDict([
            ('dollId', doll_id),
            ('name', doll_stat.get(doll_id, {}).get('name', '')),
            ('gunId', gun_id),
            ('bySkillNo', by_no),
        ])
        counts['dolls'] += 1

    return OrderedDict([
        ('schemaVersion', 1),
        ('generatedFrom', OrderedDict([
            ('tableDir', 'D:/GF2_Unpack/Table'),
            ('skillTables', ['GunData', 'GunGradeData', 'BattleSkillData', 'BattleSkillDisplayData']),
            ('dollAssociation', 'tdoll_stat.js id -> GunData.f5; GunData.f1 is gunId'),
        ])),
        ('interface', OrderedDict([
            ('byDoll', 'GFBattleSkills.byDoll[dollId].bySkillNo[skillNo]'),
            ('bySkillId', 'GFBattleSkills.bySkillId[String(originalSkillId)]'),
            ('skillNo', OrderedDict([('0', 'normal'), ('1', 'active1'), ('2', 'active2'), ('3', 'ultimate')])),
            ('units', OrderedDict([
                ('cooldown', 'table value, turns/rounds as defined by client config'),
                ('indexCost', 'table value, index/dye cost'),
                ('stabilityDamage', 'integer steady damage'),
                ('multiplierPct', 'percent; pow raw value / 10, null when multiple pow tokens exist'),
            ])),
            ('nullPolicy', 'Unknown or non-unique values are null; no skill-description parsing is performed.'),
        ])),
        ('sources', field_sources()),
        ('stats', counts),
        ('byDoll', by_doll),
    ])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--table', default=DEFAULT_TABLE)
    parser.add_argument('--out', default=DEFAULT_OUT)
    parser.add_argument('--doll-data', default=DEFAULT_DOLL_DATA)
    args = parser.parse_args()

    t = s.Tables(args.table)
    doll_stat = load_tdoll_stat(args.doll_data)
    data = export(t, doll_stat)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'w', encoding='utf-8', newline='\n') as fp:
        fp.write('// GF2 Tools human battle skill metadata; generated from offline Table bytes.\n')
        fp.write('// Null means the table did not provide a unique, verified value.\n')
        fp.write('window.GFBattleSkills = ')
        json.dump(data, fp, ensure_ascii=False, separators=(',', ':'))
        fp.write(';\n')
        fp.write('''(function (data) {
  data.bySkillId = Object.create(null);
  for (const doll of Object.values(data.byDoll)) {
    doll.skills = Object.values(doll.bySkillNo);
    for (const family of doll.skills) for (const row of family.levels) {
      data.bySkillId[row.originalSkillId] = row;
    }
  }
})(window.GFBattleSkills);
''')
    print('wrote %s (dolls=%d, skillFamilies=%d, levelRows=%d)' % (
        args.out, data['stats']['dolls'], data['stats']['skillFamilies'], data['stats']['levelRows']))


if __name__ == '__main__':
    main()
