// 协同阵列：仅汇总与人形共同出战的赋能元件属性，不含元件技能及武装小组战斗效果。
// GFFormation.calc([{id:2201601, level:5}, {id:2211602, level:5}])
// 也可只选档位 [{tier:22016, level:5}]；此时由调用者确保两个协议不同名。
(function () {
  "use strict";

  // 离线 SupportChipCoreChipData：f1 = 档位编码 × 100 + f3 协议组。
  // 罗马数字来自 BattleSkillDisplayData.f2，并非物品星级；强化阶段取 BreakData.f3 (0..5)。
  var protocols = ["轻量化协议", "闪击策略", "火力重构", "超维视界", "立体打击", "零距离接触", "合金雨幕"];
  // SupportChipCoreChipBreakData.f6 -> PropertyData.f1。各组同档同阶段完全相同。
  // [档位, 名称, 阶段0属性ID, 攻生防初值, 每阶段增量, 暴伤初值, 扩展301初值, 301增量]
  // f29 = f30 = f32；f10 非零时每阶段 +1。百分比原值均以千分之一为单位。
  var rows = [
    [22012, "基架Ⅰ", 70001020, 10, 1,  0,   0,  0],
    [22013, "基架Ⅱ", 70002030, 15, 1,  5,   0,  0],
    [22014, "解限Ⅲ", 70002040, 25, 1, 15,   0,  0],
    [22015, "解限Ⅳ", 70002050, 25, 2, 25,   0,  0],
    [22016, "解限Ⅴ", 70002060, 40, 2, 40,   0,  0],
    [22113, "衍异Ⅱ", 70001030, 15, 1,  0,  25,  3],
    [22114, "升格Ⅲ", 70001040, 25, 1,  0,  75,  5],
    [22115, "升格Ⅳ", 70001050, 25, 2,  0, 150, 10],
    [22116, "升格Ⅴ", 70001060, 40, 2,  0, 250, 10]
  ];
  // SupportChipCoreSlotData 前两槽 f4=1；第三槽 f3=100，超出本副本阵列规模上限 60。
  var maxSlots = 2;
  var byTier = Object.create(null), byId = Object.create(null), chips = [], tiers = [];
  rows.forEach(function (row) {
    var tier = row[0], label = row[1];
    byTier[tier] = row;
    tiers.push(Object.freeze({ id: tier, name: label }));
    protocols.forEach(function (name, i) {
      var id = tier * 100 + i + 1;
      byId[id] = Object.freeze({ id: id, tier: tier, group: i + 1, name: label + "·" + name });
      chips.push(byId[id]);
    });
  });

  function integer(v) {
    return typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v)) ? Number(v) : NaN;
  }

  // 返回百分数值：5 表示 +5%，三维并入 mults，暴伤并入 nums；不产生暴击率或固定值。
  function calc(slots) {
    var stat = 0, dmg = 0, extra = 0, details = [], warnings = [], seen = {};
    (Array.isArray(slots) ? slots : []).forEach(function (slot, index) {
      if (!slot || (!slot.id && !slot.tier) || slot.id === "0" || slot.tier === "0") return;
      var prefix = "赋能槽" + (index + 1) + "：";
      if (index >= maxSlots) { warnings.push(prefix + "超出可用槽位，未计入"); return; }
      var chip = byId[integer(slot.id)];
      var row = slot.id ? (chip && byTier[chip.tier]) : byTier[integer(slot.tier)];
      var level = slot.level == null ? 0 : integer(slot.level);
      if (!row || !Number.isInteger(level) || level < 0 || level > 5) {
        warnings.push(prefix + "元件或强化阶段无效，未计入"); return;
      }
      // 同一 SupportChipCoreChipByGroupData 组共用协议，按同名处理（文本 73897）。
      if (chip && seen[chip.group]) { warnings.push(prefix + "同名协议重复，未计入"); return; }
      if (chip) seen[chip.group] = true;
      var s = row[3] + level * row[4], d = row[5] ? row[5] + level : 0;
      // PropertyNewData 的扩展键 301 只保留原值；不按语言表同号 ID 推定含义或倍率。
      var e = row[6] + level * row[7];
      stat += s; dmg += d; extra += e;
      details.push({ slot: index + 1, name: chip ? chip.name : row[1], level: level,
        propertyId: row[2] + level, atkPct: s / 10, hpPct: s / 10, defPct: s / 10,
        critDmg: d / 10, raw301: e });
    });
    return { atkPct: stat / 10, hpPct: stat / 10, defPct: stat / 10, critDmg: dmg / 10,
      raw301: extra, details: details, warnings: warnings };
  }

  window.GFFormation = Object.freeze({ maxSlots: maxSlots, maxLevel: 5,
    tiers: Object.freeze(tiers), chips: Object.freeze(chips), calc: calc });
})();
