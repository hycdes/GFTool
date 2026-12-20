// Single-target hooks. Values below are percentage points, not multipliers.
// Source: dat/tdoll_stat.js (including vertebrae) and dat/term_stat.js.
(function () {
  'use strict';

  window.GFSpecialists = function (team, env) {
    const lis = team.find(a => a.id === 'LisbethSSR');
    const des = team.find(a => a.id === 'DestroyerSSR');
    const kuro = team.find(a => a.id === 'KuroSSR');
    const note = text => env.notes.add(text);
    const snipers = team.filter(a => a.weapon === '狙击枪');
    const partners = snipers.filter(a => a !== lis);
    const initialAtk = new Map(team.map(a => [a, a.atk]));
    let round = 0;
    if (lis || kuro) note('莉丝贝特、卡萝的导染按技能文本增减，未另设上限；指令追加不自动代选其他技能。');

    // 枷锁之冠 / 黑森林 10900501–2 / 死鸦丧鸣 10900801–3。
    let forest = false, crows = 0, net = 0, basicBase = 0;
    let chainUntil = -1, chains = 0, volleyRound = -1;

    function beforeForest(a, idx, h) {
      if (!lis || h.pct <= 0) return;
      let reduction = 0;
      if (forest && a.weapon === '狙击枪') h.bonus += lis.vert >= 4 ? 70 : 50;
      if (a === lis) {
        const special = idx === 2 || idx === 3;
        if (forest) {
          h.crit += 30;
          h.bonus += lis.vert >= 2 ? 50 : 30;
          if (lis.vert >= 2) h.critDmg += 10;
          h.pierce += 80;
        }
        if (idx === 0 && basicBase) h.pct = basicBase;
        if (lis.vert >= 1 || special) h.critDmg += 2.5 * crows;
        if (lis.vert >= 1) reduction += 5 * crows;
        // 词条只写普攻与主动技能，不将制胜算作主动。
        if (lis.vert >= 2 && (idx === 0 || idx === 2)) h.pct += 5 * crows;
        if (special && !h.off) {
          h.bonus += 20 * net;
          net = 0;
          if (lis.vert === 0) crows = 0;
        }
      }
      if (reduction) {
        h.pierce += reduction;
      }
    }

    function afterForest(a, idx, h, emit) {
      if (!lis) return;
      if (a === lis && !h.off && idx === 1) {
        forest = true;
        note('莉丝贝特：布置后按目标留在黑森林内；不计飞行额外易伤、驱散及击杀转火。');
        return;
      }
      if (h.pct <= 0) return;
      if (forest && idx === 0) {
        crows = Math.min(10, crows + 1);
        lis.energy += 2;
      }
      if (a !== lis) return;
      if (!h.off && (idx === 2 || idx === 3)) {
        if (lis.vert >= 2) basicBase = Math.max(basicBase, lis.skills[idx].pct);
        if (idx === 3) {
          chainUntil = round + 1;
          return;
        }
        env.shred(lis,3);
        if (lis.vert >= 5) note('莉丝贝特：未回传实际暴击结果，不计锁链射击暴击后的普攻增益。');
      }
      // 连锁射击 10900401–3：可由回合末普攻触发，不由制胜触发。
      if ((idx !== 0 && idx !== 2) || h.aoe || !partners.length || round > chainUntil ||
          chains >= (lis.vert >= 3 ? 2 : 1)) return;
      ++chains; // reserve before synchronous re-entry
      let accumulated = 0;
      for (const ally of partners) {
        const lift = Math.max(0, initialAtk.get(lis) - initialAtk.get(ally));
        accumulated += emit(ally, 0, { label: '连锁射击', atk: ally.atk + lift });
        if (lis.vert >= 3) net = Math.min(4, net + 1);
      }
      note('莉丝贝特：连锁按入场攻击差补足；收尾按参与连锁的队友普攻实际伤害之和 × 20%（六椎 35%），不二次乘区，不计全员洞察。');
      env.chained(lis, accumulated * (lis.vert >= 6 ? .35 : .2));
      emit(lis, 3, { label: '连锁射击·稳态', pct: 0, stab: 6, element: '物理', aoe: false });
    }

    // 弹药狂热：当前人形表中明确在战斗开始获得 10830000 的为这两人。
    const iron = team.filter(a => a.id === 'DestroyerSSR' || a.id === 'AgentSSR').length;
    const capacity = Math.min(6, 3 + Math.max(0, iron - 1));
    let ammo = capacity, frenzy = des && des.vert >= 3 ? 3 : 0;
    let reload = false, lost = 0, fangs = 0, huntedUntil = -1;
    if (des) {
      note('破坏者：单敌视为机械，仅原生机械计爪痕；未计承伤、免死、掩体破坏和击退。');
      if (!env.boss) note('破坏者：对非首领按每次主动技能命中额外造成目标最大生命的 10% 固伤，木桩也取输入生命值，请按需调整。');
      if (des.vert >= 6) note('破坏者：按满血起算，仅跟踪技能自耗及制胜回血；不模拟濒死后的血量变化。');
    }

    function payDestroyer(idx, h) {
      if (reload) {
        if (h.element === '冷凝') h.bonus += 50;
        reload = false;
      }
      if (idx !== 1 && idx !== 2) return;
      const spent = idx === 1 ? Math.min(1, ammo) : ammo;
      ammo -= spent;
      h.pct += spent * 40;
      if (frenzy) {
        --frenzy;
        h.bonus += des.vert >= 3 ? 60 : 30;
        if (des.vert >= 3) ammo = Math.min(capacity, ammo + 1);
      }
      if (idx === 2 && spent >= 3) {
        h.critDmg += des.vert >= 4 && spent === 6 ? 100 : 50;
        h.bonus += (spent - 3) * (des.vert >= 4 ? 50 : 20);
        if (des.vert >= 4 && spent === 6) ++fangs;
      }
      if (lost !== null) {
        lost += idx === 1 ? 20 : 30;
        if (lost >= 100) lost = null;
      }
    }

    function afterDestroyer(idx, emit) {
      if (idx === 1) {
        note('破坏者：毁灭指令命中后连用Ⅰ、Ⅱ，按词条80%/100%且不补未知稳态；狂躁回弹在耗弹后结算，不代选后续其他技能。');
        // 10880511 / 10880521 are separate casts, not copies of the first
        // coefficient. Prepare their per-cast resource costs exactly once.
        for (const stage of [1, 2]) {
          const part = { label: stage === 1 ? '毁灭指令Ⅰ' : '毁灭指令Ⅱ',
            pct: stage === 1 ? 80 : 100, element: '冷凝', aoe: true, stab: 0,
            bonus: 0, critDmg: 0, extra: [] };
          payDestroyer(1, part);
          if (stage === 2 && des.vert >= 2) part.extra.push(200);
          emit(des, 1, part);
        }
        reload = true;
      } else if (idx === 2 || idx === 3) {
        if (idx === 3) {
          ammo = capacity;
          frenzy = Math.min(3, frenzy + (env.boss ? 3 : 1));
          if (env.boss) lost = 0;
          else if (lost !== null) lost = Math.max(0, lost - 20 * (des.vert >= 6 ? 1 + lost / 100 : 1));
        }
        fangs = Math.min(3, fangs + 1);
        if (fangs === 3) note('破坏者：犬牙满 3 层后，可在排轴中主动选择「弹药狂热」。');
      }
    }

    // 寻敌 10890501 / 流量小生号 10890003 / 直播状态 108904011。
    const conductors = team.filter(a => a.element === '电导').length;
    let drone = false, liveUntil = -1, voltageUntil = -1;
    let heat = 0, retained = 0, tips = 0, repeats = 0, droneBoost = 0;
    const screenPct = kuro && kuro.vert >= 2 ? 100 : 80;
    const screen = label => ({ label, pct: screenPct, element: '电导', aoe: true, stab: 0 });

    function fullScreen(emit, label) {
      if (label) emit(kuro, 3, screen(label));
      if (drone) emit(kuro, 3, screen('全屏对线·流量小生号'));
    }

    function gainHeat(n, emit) {
      if (round > liveUntil) return;
      if (heat < 100) {
        heat = Math.min(100, heat + n);
        if (heat === 100) fullScreen(emit, '全屏对线·热度');
      } else if (kuro.vert >= 2) {
        const prior = tips;
        tips = Math.min(kuro.vert >= 6 ? 60 : 20, tips + n);
        if (Math.floor(prior / 20) < Math.floor(tips / 20)) fullScreen(emit, '全屏对线·打赏');
      }
    }

    function beforeKuro(idx, h) {
      if (idx === 3 && !h.off) {
        liveUntil = round + 2;
        h.pct = screenPct;
        h.aoe = true;
        h.element = '电导';
      }
      if (idx === 1) {
        h.ignoreCover = true;
        if (heat >= 20 && round <= voltageUntil) h.bonus += kuro.vert >= 6 ? 30 : 15;
        if (heat >= 40) h.stab += kuro.vert >= 2 ? 2 : 1;
      }
      if (h.element === '电导') h.bonus += heat * (kuro.vert >= 2 ? 0.6 : 0.3);
    }

    function seek(emit) {
      note('卡萝：无小生号只命中初始目标；有小生号则交替寻敌，每次施法后小生号只反击、回能一次。导染足够时连续施放，至多追加两次。');
      note('卡萝：未取得正电荷、稳态溢出和敌方行动信息，不计拉黑、黑名单及相关穿防。');
      // The first enemy hit went through the normal action. Additional hits
      // re-enter before(), but only this bounded loop advances the cast state.
      let first = true;
      for (;;) {
        const again = repeats < 2 && kuro.energy >= 3;
        if (again) { ++repeats; kuro.energy -= 3; }
        const steps = 4 + (kuro.vert >= 5 ? Math.floor(conductors / 2) : 0) +
          (heat >= 80 ? (kuro.vert >= 2 ? 2 : 1) : 0);
        for (let i = 0; i < (drone ? steps : 1); ++i) {
          if (i % 2) {
            if (kuro.vert >= 3) droneBoost = Math.min(60, droneBoost + 10);
            continue;
          }
          if (!first || i) {
            const decay = kuro.vert >= 1 ? 0 : Math.min(20, 10 * i);
            emit(kuro, 1, { label: i ? '寻敌·折返' : '谣言制裁·再施放',
              pct: kuro.skills[1].pct - decay, element: '电导', aoe: false, stab: 0 });
          }
          gainHeat(1, emit);
        }
        if (drone) {
          emit(kuro, 2, { label: '流量小生号·反击', pct: 50 + droneBoost,
            element: '电导', aoe: true, stab: 3 });
          ++kuro.energy;
        }
        gainHeat(3, emit);
        if (!again) break;
        first = false;
      }
    }

    function start(n) {
      round = n;
      basicBase = chains = 0;
      if (des) des.energy = 0;
      if (!kuro) return;
      ++kuro.energy;
      repeats = tips = droneBoost = 0;
      if (liveUntil >= 0 && round > liveUntil) {
        if (heat >= 60) {
          const keep = kuro.vert >= 6 ? 40 : 20;
          retained = Math.min(2 * keep, retained + keep);
        }
        heat = Math.min(heat, retained);
        liveUntil = -1;
      }
    }

    function before(a, idx, h) {
      if (a === kuro) beforeKuro(idx, h);
      if (a === des && h.pct > 0) {
        if (round <= huntedUntil && h.element === '冷凝') {
          h.bonus += 60;
          if (a.vert >= 5) h.pierce += 20;
        }
        if (!h.off) payDestroyer(idx, h);
        h.bonus += Math.min(250, iron * 50) + (des.vert >= 6 ? 15 : 5) + (env.mechanical ? 50 : 0);
        if (des.vert >= 6 && h.element === '冷凝' && lost !== null) h.bonus += lost;
      }
      beforeForest(a, idx, h);
    }

    function after(a, idx, h, emit) {
      afterForest(a, idx, h, emit);
      if(a===des && idx===4) { fangs=0; huntedUntil=round+1; }
      if (h.off) return;
      if (a === des && h.pct > 0) afterDestroyer(idx, emit);
      if (!kuro) return;
      if (a === kuro) {
        if (idx === 1 && h.pct > 0) return seek(emit);
        if (idx === 2) {
          drone = true;
          if (kuro.vert >= 3) voltageUntil = round + 1;
          note('卡萝：仅保留一台小生号；未计负电荷、电压的固定伤害及电压附加弱点。');
        }
        if (idx === 3) fullScreen(emit);
      }
      if (a.element === '电导' && (idx === 1 || idx === 2)) gainHeat(3, emit);
    }

    function end(emit) {
      if (!forest || volleyRound === round) return;
      volleyRound = round;
      for (const sniper of snipers) emit(sniper, 0, { label: '枷锁之冠·回合末普攻' });
    }

    return { start, before, after, end, canFrenzy:()=>fangs>=3 };
  };
})();
