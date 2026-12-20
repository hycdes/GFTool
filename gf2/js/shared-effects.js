// 单目标战斗共键。按 dat/key_stat.js 的所属人形查 shared；数值、触发时点
// 逐条核对 dat/key_desc_stat.js 的 *_common 与 dat/term_stat.js 的 refs。
// 只加战斗效果百分点，不再计面板 attrs。每次模拟、每名佩戴者各 create 一次。
(function () {
  'use strict';

  const elements = new Set(['燃烧', '冷凝', '电导', '酸蚀', '浊刻', '源谐']);
  // 与本站战斗界面的弹种弱点一致；不能从物理属性或人形武器反推伤害弹种。
  const ammo = new Set(['轻型弹', '中型弹', '重型弹', '霰弹', '近战']);
  const elemental = c => elements.has(c.h.element);
  const attack = c => c.idx >= 0 && c.idx <= 4; // -1 持续伤害不是一次攻击
  const known = x => x != null && x !== '' && Number.isFinite(+x);
  const energy = a => a.energy ?? a.cfg?.energy;
  const hasCap = a => known(a.cfg?.cap) && +a.cfg.cap > 0 && known(energy(a));
  const firstActive = (c, s) => s.first != null && s.first === c.actionId && c.active === true;
  const hit = (name, value, test, field = 'bonus') => ({
    name, field, before: (c, s, a) => test(c, s, a) ? value : 0
  });

  // start 只返回主引擎应整轮保持的数值。下一次攻击等标记留在实例内。
  const rules = {
    OTs14SSR: {name: '骄傲的起源', field: 'fixed', start: () => 10},
    VectorSSR: {name: '丧钟', field: 'attack', start: c => c.fireDebuffs > 0 ? 8 : 0},

    QiongjiuSSR: hit('攻坚谈判', 7, c => c.h.off === true),
    PeriSSR: hit('持续长大中',10,(c,s)=>{
      if(!attack(c)||c.h.summon)return false;
      s.firstTarget??=c.actionId;
      return s.firstTarget!==c.actionId&&elemental(c);
    }),
    // 回合外攻击 1:90228（行动支援、临机支援、伏击、反击等），区别于回合外伤害。
    QiuhuaSSR: hit('精烹美味', 10, c => attack(c) && c.h.off === true && c.h.element === '燃烧'),
    MishtySSR: hit('现在是游戏时间', 20, c => c.idx === 0),
    LewisSSR: hit('大力出奇迹', 10, c => c.idx === 3),
    SextansSSR: hit('掌心的圣痕', 10, c => c.h.ammo === '近战'),
    YooHeeSSR: hit('主舞的实力', 10, c => ammo.has(c.h.ammo)),
    AgentSSR: {
      name: '即刻清理指令', field: 'bonus',
      // 单目标模型：一次 before 为一个伤害段；第十次造成范围伤害后才追加。
      before: (c, s) => c.h.aoe === true ? (s.areaHits++ >= 10 ? 10 : 5) : 0
    },

    CeciliaSSR: hit('不止善解人意', 10, c => c.shield === true && c.h.element === '燃烧'),
    RobellaSSR: hit('正义护体', 10, c => c.shield === true && elemental(c)), // 护盾 1:90118
    SoppoSSR: hit('野性的呼唤', 10, c => attack(c) && elemental(c) &&
      (c.terrain === '冷凝' || c.terrain === '燃烧')),
    SakuraSSR: hit('王牌配送员', 10, c => c.debuffs > 0 && c.h.aoe === true),
    LindSSR: hit('深夜永不结束', 10, c => attack(c) && c.debuffs > 0 && elemental(c)),
    LittaraSR: hit('弱点击破', 7, c => c.defDebuff === true),
    LottaSR: hit('捕猎陷阱', 7, c => c.moveDebuff === true),
    SharkrySR: hit('暖场烟花', 7, c => c.buffs > 1),
    CharolicSR: hit('暴力美学', 5, c => c.fireBuffs > 0), // 不模拟免疫凝固、僵冷
    LoreleySSR: hit('餍足的叹息', 10, c => c.fireBuffs > 0, 'crit'),

    HelenSSR: hit('不动的防线', 10, (c, s, a) => known(a.def) && known(c.enemy?.def) && +a.def >= +c.enemy.def),
    LeneSSR: hit('完全解放', 10, c => known(c.enemy?.def) && +c.enemy.def <= 0),
    JiangyuSSR: hit('以武服人', 10, c => c.enemy?.stability > 0 && known(c.stab) && +c.stab <= 0),
    UllridSSR: hit('创口撕裂', 7, (c, s) => {
      if (!attack(c) || !Number.isFinite(c.actionId)) return false;
      // 攻击前快照：同一攻击的首段削血不使后续段凭空获得加成。
      if (!s.wounded.has(c.actionId)) {
        s.wounded.set(c.actionId, c.enemy?.limited === true && c.enemy.hp > 0 &&
          Number.isFinite(c.remaining) && c.remaining < c.enemy.hp);
      }
      return s.wounded.get(c.actionId);
    }),

    EaglettaSSR: hit('演员的自我修养', 10, c => attack(c) && c.spent === 0),
    TololoSSR: hit('余辉', 7, (c, s, a) => hasCap(a) && +energy(a) < +a.cfg.cap),
    PhaetusaSSR: hit('无中生有', 10, (c, s) => s.zero),
    ClukaySSR: hit('杀意返场', 10, (c, s) => s.full && firstActive(c, s) && c.h.aoe === true),
    ZhaohuiSSR: hit('唢呐音域', 10, firstActive, 'critDmg')
  };

  const supported = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(rules, id);
  const empty = () => ({attack: 0, bonus: 0, crit: 0, critDmg: 0, fixed: 0, labels: []});

  function create(a) {
    const keys = [...new Set(a.shared || [])].filter(supported).map(id => {
      const rule = rules[id];
      const label = window.KEY_STAT?.byDoll?.[id]?.shared?.name || '共键·' + rule.name;
      return {rule, label};
    });
    const state = {areaHits: 0, wounded: new Map()};
    function sum(phase, c) {
      const out = empty();
      for (const {rule, label} of keys) {
        const points = rule[phase]?.(c, state, a);
        if (!points) continue;
        out[rule.field] += points;
        out.labels.push(label);
      }
      return out;
    }
    function start(c) {
      state.first = null;
      state.wounded.clear();
      state.full = hasCap(a) && +energy(a) >= +a.cfg.cap;
      state.zero = known(energy(a)) && +energy(a) === 0;
      return sum('start', c);
    }
    function before(c) {
      if (!c.h || !(c.h.pct > 0)) return empty();
      // 只认调用时可见的导染值；零导染一旦出现，回复后仍保持到本大回合结束。
      if (known(energy(a)) && +energy(a) === 0) state.zero = true;
      // 首次主动攻击即消耗机会（即使是精准），同一 actionId 的各段共用。
      if (state.first == null && attack(c) && c.active === true && Number.isFinite(c.actionId)) {
        state.first = c.actionId;
      }
      return sum('before', c);
    }
    return {start, before};
  }

  window.GFSharedEffects = {supported, create};
})();
