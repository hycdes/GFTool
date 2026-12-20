// 拟态生长数据：仅供战斗结算，不读取或修改面板属性。配置在本页按人形保留。
(function () {
  "use strict";

  const states = new Map();
  const roles = [1, 2, 3, 4];
  const elements = ["物理", "燃烧", "冷凝", "浊刻", "电导", "酸蚀"];
  const coreOf = id => window.MIMICRY_STAT?.byDoll?.[id];
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const plain = s => (s || "").replace(/<\/?color(?:=#[\da-f]+)?>/gi, "").trim();
  const round = n => Math.round(n * 100) / 100;

  // 主词条单件等级取实际 α/β/γ 变体，不把同名叠加上限当成单件等级。
  function variants(e) {
    return e.fixed ? window.MIMICRY_STAT.growth.filter(g => g.role === e.role && g.entry === e.name) : e.levels;
  }

  // 整句白名单：不从带条件、转化、减伤或多段效果的句子中截取属性。
  const rules = new Map([
    ["攻击力提高#。", ["stat", "atk"]], ["防御力提高#。", ["stat", "def"]],
    ["最大生命值提高#。", ["stat", "hp"]], ["攻击力与最大生命值提高#。", ["stat", "atk", "hp"]],
    ["暴击率提高#。", ["stat", "crit"]], ["暴击伤害提高#。", ["stat", "critDmg"]],
    ["所有友方单位的攻击力提升#，不可叠加。", ["aura", "atk"]],
    ["所有友方单位的最大生命值提升#，不可叠加。", ["aura", "hp"]],
    ["对首领单位造成的伤害提高#。", ["damage", "首领"]],
    ["对首领单位造成的暴击伤害提高#。", ["critical", "首领"]],
    ["对稳态崩溃的敌方单位造成的伤害提高#。", ["damage", "破稳"]],
    ["造成的异位伤害提高#。", ["damage", "异位"]]
  ]);
  for (const tag of ["精准", "范围", ...elements]) {
    rules.set(`造成${tag}伤害时，暴击伤害提高#。`, ["critical", tag]);
    if (elements.includes(tag)) {
      rules.set(`造成的${tag}伤害提高#。`, ["damage", tag]);
      rules.set(`所有友方单位造成的${tag}伤害提高#，不可叠加。`, ["aura", tag]);
    } else rules.set(`${tag}伤害提高#。`, ["damage", tag]);
  }
  for (const tag of ["主动", "回合外"]) {
    rules.set(`${tag}攻击时，暴击伤害提高#。`, ["critical", tag]);
    rules.set(`${tag}攻击造成的伤害提高#。`, ["damage", tag]);
  }

  function apply(p, title, effect) {
    const text = plain(effect);
    let status = "未计";
    const amount = text.match(/\d+(?:\.\d+)?%/);
    const rule = amount && rules.get(text.replace(amount[0], "#"));
    if (rule) {
      const [group, ...keys] = rule;
      const n = parseFloat(amount[0]);
      for (const key of keys) p[group][key] = round((p[group][key] || 0) + n);
      status = group === "stat" ? "常驻" : group === "aura" ? "全队取高" : "按攻击判定";
    } else if (text === "所有友方单位造成的伤害提高4%，至多叠加3层，叠加时，效果依次降低1%。") {
      p.layer = true;
      status = "全队递减";
    } else {
      p.notes.push(title + "：" + (text || "效果缺失"));
    }
    return `【${status}】${esc(text || "效果缺失")}`;
  }

  // 显像因子按各件原等级相加；特化效果按同名总等级封顶后只查一次表。
  function evaluate(id, coreLevel) {
    const p = { stat: { atk: 0, def: 0, hp: 0, crit: 0, critDmg: 0 }, damage: {}, critical: {},
      aura: {}, notes: [], factors: [0, 0, 0, 0], entries: [], forms: [], equipped: 0, active: 0 };
    const core = coreOf(id);
    if (!core?.slots || Number(coreLevel)===0) return p;
    const data = window.MIMICRY_STAT, totals = new Map();
    const unit = data.factorUnit || 1;
    for (const slot of states.get(id)?.slots || []) {
      if (!slot.length) continue;
      p.equipped++;
      for (const { index, lv } of slot) {
        const e = data.entries[index];
        const row = variants(e).find(v => v.lv === lv);
        p.factors[e.role - 1] += row.fac * unit;
        totals.set(e, (totals.get(e) || 0) + lv);
      }
    }
    for (const [e, total] of totals) {
      const lv = Math.min(total, e.max);
      const title = `${e.name} Lv.${lv}` + (total > lv ? `（合计 ${total}，已封顶）` : "");
      const row = e.levels.find(v => v.lv === lv);
      p.entries.push(`${esc(title)} ${apply(p, title, row?.effect)}`);
    }
    for (const f of core.forms) {
      const stage = data.stages.find(s => s.n === f.s);
      const missing = [];
      if (!stage || !(Number(coreLevel) >= stage.lv)) missing.push(stage ? `需核心 Lv.${stage.lv}` : "阶段未知");
      f.req.forEach((n, i) => {
        const gap = n * unit - p.factors[i];
        if (gap > 0) missing.push(`${data.roles[i + 1].name}差 ${gap}`);
      });
      if (!missing.length && p.equipped) {
        p.active++;
        p.forms.push(`<strong>${esc(f.name)} · 已激活</strong> ${apply(p, f.name, f.effect)}`);
      } else p.forms.push(`${esc(f.name)} · ${esc(missing.join("、") || "未装备")}`);
    }
    return p;
  }

  // off、aoe 是两组二选一标签；缺失时不猜为主动或精准。命中数不等于伤害类型。
  function conditional(pool, ctx = {}) {
    const { element, aoe, off, boss, broken } = ctx;
    let n = 0;
    if (aoe === true) n += pool.范围 || 0;
    if (aoe === false) n += pool.精准 || 0;
    if (off === true) n += pool.回合外 || 0;
    if (off === false) n += pool.主动 || 0;
    if (boss) n += pool.首领 || 0;
    if (broken) n += pool.破稳 || 0;
    if (elements.includes(element)) n += pool[element] || 0;
    if (element === "异位" || (elements.includes(element) && element !== "物理")) n += pool.异位 || 0;
    return round(n);
  }

  function compile(team) {
    const members = new Map(), aura = {};
    let layers = 0;
    for (const { id, coreLevel } of team || []) members.set(id, evaluate(id, coreLevel));
    for (const p of members.values()) {
      for (const [key, n] of Object.entries(p.aura)) aura[key] = Math.max(aura[key] || 0, n);
      if (p.layer) layers++;
    }
    const shared = [0, 4, 7, 9][Math.min(layers, 3)];
    const result = {};
    for (const [id, p] of members) {
      for (const k of ["atk", "hp"]) p.stat[k] = round(p.stat[k] + (aura[k] || 0));
      for (const k of elements) if (aura[k]) p.damage[k] = round((p.damage[k] || 0) + aura[k]);
      result[id] = { ...p.stat, notes: p.notes,
        bonus: ctx => round(shared + conditional(p.damage, ctx)),
        extraCrit: ctx => conditional(p.critical, ctx) // 条件暴伤百分点，不含常驻 critDmg
      };
    }
    return result;
  }

  function toggle(details) {
    const state = states.get(details.dataset.growth);
    if (state && details.isConnected !== false) state.open = details.open;
  }

  // 每个槽为 [主词条, ...副词条]，空槽不允许单装副词条。选择“无”删除对应项。
  function change(select, i, j, level) {
    const details = select.closest("details"), id = details.dataset.growth;
    const state = states.get(id), slot = state?.slots[i];
    if (!slot || !Number.isInteger(j) || j < 0 || j > slot.length) return;
    const entries = window.MIMICRY_STAT.entries;
    const v = Number(select.value);
    if (level) {
      if (!slot[j] || !variants(entries[slot[j].index]).some(r => r.lv === v)) return;
      slot[j].lv = v;
    } else if (select.value === "") {
      if (j === 0) slot.length = 0;
      else slot.splice(j, 1);
    } else {
      const e = entries[v];
      if (!e || e.fixed !== (j === 0) || (e.fixed && e.role !== coreOf(id).slots[i])) return;
      if (slot.some((r, k) => k !== j && r.index === v)) return;
      const rows = variants(e);
      const lv = rows.some(r => r.lv === slot[j]?.lv) ? slot[j].lv : rows[0].lv;
      slot[j] = { index: v, lv };
    }
    toggle(details); // 重绘前同步读取 open，不依赖异步 toggle 事件。
    if (typeof state.refresh === "function") state.refresh();
  }

  function option(v, text, current) {
    return `<option value="${v}"${v === current ? " selected" : ""}>${esc(text)}</option>`;
  }

  function editor(slot, i, j, role) {
    const data = window.MIMICRY_STAT, item = slot[j];
    const label = j ? `副 ${j}` : `${i + 1} · ${data.roles[role].name} 主`;
    const menu = (title, options, level) => `<label>${esc(title)}<select onchange="window.GFGrowth.change(this,${i},${j},${level})">${options}</select></label>`;
    let choices = option("", j ? (item ? "无" : "添加副词条") : "未装备", item?.index ?? "");
    data.entries.forEach((e, index) => {
      if (j === 0 ? (!e.fixed || e.role !== role) : (e.fixed || slot.some((r, k) => k !== j && r.index === index))) return;
      const name = e.fixed ? e.growth[0].replace(/[αβγ]$/, "") : data.roles[e.role].name + "·" + e.prefix;
      choices += option(index, `${name} · ${e.name}`, item?.index);
    });
    let row = menu(label, choices, false);
    if (item) {
      const values = variants(data.entries[item.index]).map(v =>
        option(v.lv, (j ? "" : v.name.slice(-1) + " ") + "Lv." + v.lv, item.lv));
      row += menu("等级", values.join(""), true);
    }
    return `<div class="gf-flex">${row}</div>`;
  }

  function html(id, coreLevel, refreshCallback) {
    const core = coreOf(id);
    if (!core?.slots) return "";
    if (!states.has(id)) states.set(id, { slots: core.slots.map(() => []), open: false });
    const state = states.get(id), data = window.MIMICRY_STAT;
    state.refresh = refreshCallback;
    const p = evaluate(id, coreLevel);
    const factors = roles.map(r => `${data.roles[r].name} ${p.factors[r - 1]}`).join(" · ");
    const rows = state.slots.map((slot, i) => {
      let out = editor(slot, i, 0, core.slots[i]);
      for (let j = 1; j <= slot.length; j++) out += editor(slot, i, j, core.slots[i]);
      return out;
    }).join("");
    const lines = items => items.map(s => `<div><small>${s}</small></div>`).join("");
    return `<details data-growth="${esc(id)}" ontoggle="window.GFGrowth.toggle(this)"${state.open ? " open" : ""}>` +
      `<summary>生长数据 ${p.equipped}/${core.slots.length} · 显像 ${p.active}/${p.forms.length}</summary>` +
      `<div>显像因子 · ${esc(factors)}</div>` +
      `<small>主词条限槽位职业，副词条可跨职业。可按实物逐条添加，不校验掉落组合。卸下主词条会清空该槽。</small>` +
      rows + (p.entries.length ? `<strong>特化形态</strong>${lines(p.entries)}` : "") +
      `<strong>显像形态</strong>${lines(p.forms)}` +
      `<small>仅战斗内生效。同名特化等级封顶，因子照计。全队同类协同取最高值；递减增伤按 4% / 7% / 9% 结算。</small></details>`;
  }

  window.GFGrowth = { html, compile, toggle, change };
})();
