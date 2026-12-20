// Single-target forward simulation. No client code, timers, DOM or random rolls.
(function () {
  'use strict';
  const n = x => Number.isFinite(+x) ? +x : 0;
  const clamp = (x, lo=0, hi=100) => Math.max(lo, Math.min(hi, n(x)));
  const plus = x => Math.max(0, 1 + x/100);
  const ceil = x => Math.ceil(x - Math.abs(x)*Number.EPSILON*4);
  const clean = s => (s || '').replace(/<[^>]+>/g,'');
  const direct = /(\d+(?:\.\d+)?)%攻击力的?(无视掩体的)?(范围|精准)?(?:近战)?(物理|燃烧|酸蚀|冷凝|电导|浊刻|源谐)伤害/;
  function skill(d,i,vert) {
    const s=d.skills[i];
    let j=0;
    (s.levels||[]).forEach((v,k)=>{if(n(v.match(/(\d+)椎/)?.[1])<=vert) j=k;});
    const text=clean(s.descs?.[j]||s.desc), active=text.split('被动：')[0];
    const table=window.GFBattleSkills?.byDoll[d.id]?.bySkillNo[i]?.levels[j];
    const row=table && s.icon?.includes(table.icon+'.') ? table : null;
    const m=active.match(direct), meta=s.meta||{};
    // pow is also used by heals and shields. Never take a raw coefficient alone.
    const dynamic=m && /层数[×*]$/.test(active.slice(0,m.index));
    const pct=m && !dynamic ? +m[1] : 0;
    const fromTable=pct>0 && row?.multiplierPct===pct;
    const fixed=active.match(/造成(\d+(?:\.\d+)?)%(攻击力|防御力)的固定伤害/);
    const simpleFixed=fixed && !/若|当|每|处于|死亡/.test(active.slice(0,fixed.index));
    const fixedStat=simpleFixed ? (fixed[2]==='防御力'?'def':'atk') : '';
    const refs=(s.descRefs?.[j]||[]).map(t=>window.TERM_STAT[t.join(':')]);
    const out={name:s.name, text, description:text.replace(/\{(\d+)\}/g,(_,k)=>refs[k]?.name||'〔词条〕'),level:j+1,
      row:row?.originalSkillId, source:fromTable?'表值与文案一致':pct?'当前等级文案':fixedStat?'固定伤害文案':'无自动直伤',
      pct:fromTable?row.multiplierPct:pct, extra:[], element:m?.[4]||row?.attributeType||meta.element||'物理',
      aoe:m?.[3]==='范围'||s.tags.includes('范围'), ammo:row ? row.ammoType||'' : meta.ammo||'',
      stab:row ? n(row.stabilityDamage) : n(meta.stability), cost:n(row?row.cost:meta.cost), cd:n(row?row.cooldown:meta.cooldown),
      ignoreCover:!!m?.[2]||/伤害[，。]无视掩体减伤/.test(active),fixedStat,fixedPct:fixedStat?+fixed[1]:0,
      pending:!!dynamic||(!pct&&!fixedStat), terms:refs.map(t=>t?.name),crit:0,bonus:0,critDmg:0};
    if(d.id==='ClukaySSR'&&i===1) out.extra=[60];
    if((d.id==='SabrinaSSR'&&i===3)||(d.id==='SoppoSSR'&&i===2)){
      out.pct=0;out.pending=true;out.source='需反击或地格条件，未自动计伤';
    }
    if(d.id==='KuroSSR'&&i===3)Object.assign(out,{pct:vert>=2?100:80,element:'电导',aoe:true,pending:false,source:'全屏对线 / 椎体'});
    if(d.id==='MacqiatoSSR'&&i===1){if(vert>=1)out.extra=[pct];else out.critDmg=30;}
    out.allEnergy=/消耗(?:所有|全部)导染指数/.test(active);
    if(d.id==='AlvaSSR'&&[2,3].includes(i)){out.source='每点导染一段，按排轴输入';out.perEnergy=true;}
    if(d.id==='SuomiSSR'&&i===1) out.crit=-100;
    if(d.id==='EaglettaSSR'&&i===0) {
      const alt=clean(refs[2]?.desc);
      out.pct=n(alt.match(direct)?.[1]); out.stab=n(alt.match(/(\d+)点稳态伤害/)?.[1]);
      out.element='冷凝'; out.pending=!out.pct; out.source='按第二种普攻词条，未模拟切换';
    }
    return out;
  }
  // Explicit, unconditional first sentences only; conditional clauses are shown in the inspector.
  function weapon(gun,level) {
    const text=clean(gun?.effects?.[level-1]?.text), first=text.split('。')[0];
    const m=first.match(/^(全体友方单位|自身和自身召唤物|自身和自身实体召唤物|自身|主动攻击|回合外|普攻|制胜技能|主动技能和普攻|克制时，)?(?:造成的?)?(物理|燃烧|酸蚀|冷凝|电导|浊刻|源谐|异位|范围|精准|近战)?伤害提高([\d.]+)%$/);
    return {text, applied:m?first:'', aura:m?.[1]==='全体友方单位', value:n(m?.[3]),type:m?.[2]||'*',
      bonus(h,idx,weak) {
        if(!m||this.aura) return 0;
        const kind=m[2];
        const ok={'主动攻击':!h.off,'回合外':h.off,'普攻':idx===0,'制胜技能':idx===3,'主动技能和普攻':idx>=0&&idx<3,'克制时，':weak>0};
        if(ok[m[1]]===false) return 0;
        return !kind||kind===h.element||({'异位':h.element!=='物理','范围':h.aoe,'精准':!h.aoe,'近战':h.ammo==='近战'})[kind]?this.value:0;
      }};
  }
  function support(s) {
    const trigger=s.text.match(/受到来自友方的(精准|范围)伤害时，([^\n]+)/);
    if(!trigger||!s.terms.includes('行动支援')) return null;
    const t=trigger[2], m=t.match(direct), limit=t.match(/每(?:个大)?回合至多触发(\d+)次/);
    if(!m||!limit||/若|消耗/.test(t.slice(0,m.index))) return null;
    return {label:'行动支援',trigger:trigger[1]==='范围',aoe:m[3]==='范围',pct:+m[1],element:m[4],
      stab:n(t.match(/(\d+)点稳态伤害/)?.[1]),max:+limit[1],priority:t.startsWith('优先'),gain:n(t.match(/自身获得(\d+)点导染指数|并获得(\d+)点导染指数/)?.slice(1).find(Boolean))};
  }
  function prepare(member,g) {
    const {id,stats,vert,gun,cfg={}}=member,d=TDOLL_STAT[id];
    const skills=d.skills.slice(0,5).map((_,i)=>skill(d,i,vert));
    const w=weapon(gun,cfg.rank??1);
    const base=(k)=>cfg[k]==null||cfg[k]===''?stats[k]:n(cfg[k]);
    return {id,vert,name:d.name,weapon:d.tags[1],element:d.tags[2],cfg,skills,g,w,gun,
      hp:base('hp')*plus(n(g.hp)),baseAtk:base('atk'),
      atk:base('atk')*plus(n(g.atk)+n(cfg.attack)),def:base('def')*plus(n(g.def)),
      crit:base('crit')+n(g.crit)+(id==='MacqiatoSSR'?40:0),critDmg:base('critDmg')+n(g.critDmg)-(id==='MacqiatoSSR'?10:0),
      shared:member.shared||[],assist:support(skills[4]),energy:n(cfg.energy),ready:[1,1,1,1,1],used:0,boost:[],stacks:0};
  }
  // LangPackageTableCn 80475/80476/80642/80708/80789. 80496 is an alternate cover rule.
  function resolve(a,h,idx,e,r,ctx) {
    const before=ctx.stab, el=e.weak.includes(h.element), ammo=e.weak.includes(h.ammo);
    const weak=h.pct>0?Number(el)+Number(ammo):0;
    const loss=Math.max(0,h.stab+n(a.cfg.stab)+(ctx.kuro&&before<20&&h.stab>0?2:0)-n(e.armor))+2*weak;
    const after=Math.max(0,before-loss), broke=before>0&&after===0;
    const stable=(weak?after:before)>0;
    const exposed=h.ignoreCover||(broke&&el&&r.breakMode==='ignore');
    const cover=exposed?0:clamp(n(e.cover)-n(a.cfg.coverIgnore)-n(h.coverIgnore));
    const protection=!exposed&&e.inCover&&stable&&(weak?after:before)>n(h.ignoreStability)&&!h.aoe?clamp(n(e.guard)-n(a.cfg.guardIgnore)):0;
    const guard=1-clamp(cover+protection)/100;
    const gctx={element:h.element,aoe:h.aoe,off:h.outside??h.off,boss:e.boss,broken:!stable&&e.stability>0};
    const atk=Math.max(0,h.atk), pierce=clamp(h.pierce+n(a.cfg.pierce)+n(e.shred)+n(ctx.shred));
    const def=Math.max(0,e.def*(1-pierce/100));
    const base=atk?ceil((h.hpBase??atk)*atk/(atk+def)):0;
    const beforeCap=a.crit+h.crit-n(e.antiCrit),crit=clamp(beforeCap);
    const overflow=a.id==='QiuhuaSSR'&&a.vert>=2?Math.max(0,beforeCap-100):0;
    const cd=Math.max(1,(a.critDmg+h.critDmg+overflow+(h.summon?0:a.g.extraCrit(gctx))-n(e.antiCd))/100);
    const chance=h.noCrit||r.crit==='no'?0:r.crit==='yes'?1:crit/100;
    const elem=(h.element==='物理'?0:n(a.cfg.elem)+n(r.elem))+n(ctx.aura[h.element])+n(ctx.aura['*']);
    const taken=n(e.vulnerable)+ctx.vuln-n(e.reduce)-(stable?n(e.stableRed):0)-n(e.resist[h.element]);
    const common=n(r.bonus)+n(a.cfg.bonus)+h.bonus+(h.summon?0:a.g.bonus(gctx)+a.w.bonus(h,idx,weak))+
      n(h.aoe?a.cfg.area:a.cfg.single)+(gctx.off?n(a.cfg.out):0)+(gctx.broken?n(a.cfg.broken):0);
    const mod=(r.pool==='split'?plus(common)*plus(elem)*plus(taken):plus(common+elem+taken))*plus(n(e.final));
    const factor=base*h.pct/100*mod*(1+weak/10)*guard;
    const normal=r.scratch&&h.pct>0?ceil(base*.1):ceil(factor), critical=r.scratch?normal:ceil(factor*cd);
    let raw=normal+(critical-normal)*chance;
    // 玛绮朵一椎：先分支，再对第二击求期望。
    if(h.firstCrit&&!r.scratch) raw=raw*(1-h.firstCrit)+ceil(factor*(cd+.8))*h.firstCrit;
    const amount=clamp(raw,0,ctx.hp);
    ctx.hp-=amount;ctx.stab=after;
    return {amount,raw,normal,critical,crit,chance,cd,base,hpBase:h.hpBase,overflow,mod,weak,guard,cover,protection,atk,def,pierce,before,after,broke,pct:h.pct,element:h.element,aoe:h.aoe,effects:h.effects,sourceId:h.actionId,common,taken,elem};
  }
  function run(input) {
    const {rules:r,enemy:e,plan}=input, notes=new Set(), events=[], rounds=[];
    const candidates=window.GFGrowth.compile(input.team);
    const team=input.team.map(m=>prepare(m,candidates[m.id]));
    const find=id=>team.find(x=>x.id===id), q=find('QiongjiuSSR'), acid=find('ClukaySSR');
    const state=GFBattleState.create(r.clock==='round'?'round':'owner');
    const spec=GFSpecialists(team,{boss:e.boss,mechanical:e.mechanical,notes,hp:e.hp,
      shred:(a,d)=>effects.shred(a,d),
      chained(a,value){if(ctx.hp){const raw=ceil(value),amount=Math.min(ctx.hp,raw);ctx.hp-=amount;log(a,'连锁射击 · 累积物伤',{amount,raw},'追加');}}});
    const training=e.id===72027&&!e.limited&&e.hp>0;
    const ctx={stab:n(e.stability),hp:e.limited||training?Math.max(0,n(e.hp)):Infinity,kuro:!!find('KuroSSR'),shred:0,vuln:0,aura:{}};
    const totals={}, types={}, bySkill={},executed=[],commands=[];
    let turn=0,round,total=0,restore=0,death=0,actionId=0;
    const originalWeak=e.weak.slice();
    const enemy={...e,name:e.name||'敌方目标',weak:originalWeak.slice()};
    const api={state,team,enemy,ctx,rules:r,notes,emit,strike,fixed,steady,baseWeak:originalWeak,acidEnergy};
    const effects=GFBattleEffects.install(api);
    const fire=api.fire=GFFireTeam.install(api,effects);
    const layers=()=>state.count(enemy,'acid');
    for(const a of team){
      if(r.noShared)a.shared=[];
      a.keys=GFSharedEffects.create(a);
      totals[a.id]=0;bySkill[a.id]={};
      a.g.notes.forEach(t=>notes.add(a.name+' · '+t));
      if(a.w.aura) ctx.aura[a.w.type]=Math.max(n(ctx.aura[a.w.type]),a.w.value);
      if(a.id==='ClukaySSR'&&a.vert>=2)a.stacks=3;
      if(a.id==='LisbethSSR')notes.add('莉丝贝特仅有基础属性组，建议用实机攻击、暴击和暴伤覆盖。');
    }
    function log(a,label,x={},kind='主动') {
      const amount=x.amount||0;
      events.push({turn,seq:state.stamp(),id:a.id,name:a.name,label,kind,...x,amount});
      if(amount>0){
        total+=amount;round.total+=amount;totals[a.id]+=amount;round.parts[a.id]+=amount;
        types[kind]=(types[kind]||0)+amount;bySkill[a.id][label]=(bySkill[a.id][label]||0)+amount;
      }
      if(training&&ctx.hp<e.hp*.2){ctx.hp=e.hp;state.record('触发',enemy,enemy,'堂堂复活！','生命低于 20%，回满');}
      if(!ctx.hp&&!death)death=turn;
    }
    function fixed(a,label,basis){
      if(!ctx.hp||basis<=0)return;
      const raw=ceil(basis*plus(n(a.cfg.fixed)+n(a.roundKeys?.fixed)-n(e.fixedResist))), amount=Math.min(ctx.hp,raw);
      ctx.hp-=amount;log(a,label,{amount,raw,basis,effects:[...state.describe(a),...state.describe(enemy),...(a.roundKeys?.labels||[])]},'固定');
    }
    function steady(a,label,points){
      const before=ctx.stab;ctx.stab=Math.max(0,before-points);
      const broke=before>0&&!ctx.stab;if(broke&&e.recover)restore=turn+e.recover;
      log(a,label,{before,after:ctx.stab,broke,reason:`固定稳态 ${before} → ${ctx.stab}${broke?' · 破稳':''}`},'稳态');
    }
    function acidEnergy(amount){
      if(!acid)return;
      acid.energy+=amount;acid.received+=amount;
      state.record('导染',acid,acid,'精英自傲','+'+amount+' → '+acid.energy);
      while(acid.received>=3){
        acid.received-=3;const by=acid.vert>=2?2:1;acid.ready[3]-=by;
        state.record('冷却',acid,acid,'重创漂移','−'+by+' 回合');
        if(layers()&&acid.vert>=2)effects.acidStack();
      }
    }
    function strike(a,idx,h,kind){
      if(!ctx.hp||(!h.pct&&!h.stab))return null;
      h.actionId??=++actionId;
      h.outside=state.owner!==a;
      state.fire('hit',{a,idx,h},'命中前');
      if(!ctx.hp)return null;
      const x=resolve(a,h,idx,enemy,r,ctx);
      if(x.broke&&n(e.recover))restore=turn+n(e.recover);
      log(a,h.label,x,kind);
      if(x.amount>0&&ctx.hp&&(kind!=='持续'||h.markTick)){
        state.fire('damage',{a,idx,h,x},'命中后');
        if(a===q)a.energy=Math.min(a.cfg.cap||6,a.energy+1);
        if(acid&&((a===acid&&!h.off)||(a!==acid&&h.element==='酸蚀'))){
          if(layers())effects.acidStack(acid.vert>=2?2:1);
          if(a===acid)effects.acidStack();
          if(a===acid||acid.vert>=2)acid.stacks=Math.min(8,acid.stacks+1);
          acidEnergy(1);
        }
      }
      return x;
    }
    if(acid)acid.received=0;
    function emit(a,idx,patch={}){return act(a,idx,patch,true);}
    function helpers(a,h){
      if(!r.support||h.off||!h.pct)return [];
      return team.flatMap(helper=>{
        let p=helper.assist;
        if(helper.id==='CheetaSR'&&state.has(helper,'aid'))p={label:'援护',trigger:false,aoe:false,pct:80,element:'物理',stab:3,max:2,priority:true,gain:0};
        if(!p||helper===a||helper.cfg.noAssist||p.trigger!==h.aoe||helper.used>=p.max+n(helper.more))return [];
        return [{helper,p}];
      }).sort((x,y)=>+y.p.priority-+x.p.priority);
    }
    function acidTick(label,pct){
      const boost=effects.key(acid,3)&&!ctx.stab&&enemy.stability>0&&label.startsWith('强酸倾压')?15:0;
      strike(acid,-1,{label,atk:acid.atk,pct,aoe:true,off:true,element:'酸蚀',bonus:5*acid.stacks+boost,crit:0,critDmg:0,stab:0,pierce:0},'持续');
    }
    function act(a,idx,patch={},off=false){
      if(!ctx.hp)return 0;
      const s=a.skills[idx], assist=idx===4&&off, special=off&&!assist;
      const h={...s,label:s.name,extra:s.extra.slice(),atk:a.atk,pierce:0,off,support:assist,actionId:++actionId,...patch};
      if(assist){h.ammo=patch.ammo??a.skills[0].ammo;h.extra=[];h.fixedPct=0;}
      state.fire('before',{a,idx,h},'技能前');
      if(!ctx.hp)return 0;
      if(!off&&a===acid&&idx===1&&a.vert>=4&&enemy.weak.some(v=>v===h.element||v===h.ammo))h.coverIgnore=15;
      if(!off&&a===acid&&idx===3&&a.vert>=3)h.bonus+=e.boss?50:10;
      if(!off&&s.allEnergy){
        const count=patch.spent;
        if(s.perEnergy){h.extra=Array(Math.max(0,count-1)).fill(s.pct);if(!count)h.pct=0;}
        if(a.id==='AgentSSR'&&idx===2){h.pct+=count*10;if(count===6)h.bonus+=60;}
        if(a.id==='NemesisGnosisSSR'&&idx===3){h.pct+=count*10;h.stab=count;}
        if(!r.energy)notes.add(a.name+' · '+s.name+'：按当时可用导染 '+count+' 点结算；可设置初值与每回合回复。');
      }
      if(a===acid&&h.element==='酸蚀')h.bonus+=5*a.stacks;
      if(a===q){
        if(!e.inCover)h.bonus+=a.vert>=6?20:10;
        if(assist&&!h.reactive){
          if(a.vert>=3)h.bonus+=10;
          if(a.boost.length){
            const v=a.boost.shift();h.bonus+=v+(e.inCover?0:10);
            state.record('消耗',a,a,'支援增幅','+'+v+'% · 剩余 '+a.boost.length+' 层');
          }
        }
      }
      if(a.id==='SuomiSSR'&&idx===1&&r.near)h.stab+=team.length-1;
      if(!assist)spec.before(a,idx,h);
      if(patch.manual){h.pct=patch.manual[0];h.extra=patch.manual.slice(1);h.fixedPct=0;}
      const queued=helpers(a,h);
      for(const {helper} of queued)state.fire('preSupport',{helper,a,h},'支援预判');
      const label=h.label,kind=assist?'支援':special||h.follow?'追加':'主动';
      let sum=0,hit=false,broken=false,firstCrit=0,weak=false;
      for(const [j,pct] of [h.pct,...h.extra].entries()){
        if(!ctx.hp)break;
        const part={...h,pct,stab:j&&!s.perEnergy?0:h.stab,label:j?label+' · '+(j+1)+'段':label};
        if(j&&a.id==='MacqiatoSSR'&&idx===1&&!patch.manual){part.firstCrit=firstCrit;part.stab=h.stab;part.label+='（首暴联动）';}
        if(j&&a===acid&&idx===1&&a.vert>=4&&!patch.manual)part.pct+=5*layers();
        if(!part.pct&&!off)continue;
        const x=strike(a,idx,part,kind);
        if(x){if(!j)firstCrit=x.chance;sum+=x.amount;hit=hit||x.amount>0;broken=broken||x.broke;weak=weak||x.weak>0;}
      }
      if(h.fixedPct){
        const f=broken&&a.id==='SuomiSSR'&&idx===1&&a.vert>=4?125:h.fixedPct;
        fixed(a,label+' · 固定',(h.fixedStat==='def'?a.def*plus(state.value(a,'defUp')):effects.attack(a))*f/100);
      }
      if(hit&&a.id==='DestroyerSSR'&&!e.boss&&(idx===1||idx===2))fixed(a,'弹药狂热 · 非首领',e.hp*.1);
      if(hit&&!off&&a===acid&&((idx===2&&a.vert>=1)||(idx===3&&a.vert>=6))){
        if(idx===3&&layers())acidTick('强酸倾压 · 引爆',12*layers());
        acidTick('毒性侵入 · 引爆',idx===2&&a.vert>=5?80:60);
        if(ctx.hp&&effects.key(a,6))effects.acidStack();
      }
      if(!off&&!h.pct&&!h.fixedPct){
        const known=h.handled||(a.id==='LisbethSSR'&&idx===1);
        log(a,label,{reason:known?'状态技能':'未识别直伤，不自动计输出'},'状态');
        if(!known)notes.add(a.name+' · '+label+'：仅记录行动及已实现效果，未识别直伤；请核对条件或手填倍率。');
      }
      if(!ctx.hp)return sum;
      if(a===q&&(idx===1||idx===3)){
        if(idx===1)a.boost.push(15);
        else {a.boost.push(...Array(patch.full?4:3).fill(30));a.more=patch.full?1:0;}
        state.record('获得',a,a,'支援增幅','当前 '+a.boost.length+' 层');
      }
      state.fire('after',{a,idx,h,hit,broken,weak},'技能后');
      if(a.id==='GrozaSR'&&idx===1&&broken&&a.vert>=1)a.energy++;
      if(a.id==='MacqiatoSSR'&&idx===2)a.energy+=n(s.text.match(/获得(\d+)点导染指数/)?.[1]);
      if(a.id==='TololoSSR'&&idx===1&&enemy.weak.some(v=>v===h.element||v===h.ammo))a.energy+=n(s.text.match(/获得(\d+)点导染指数/)?.[1]);
      if(!assist&&ctx.hp)spec.after(a,idx,h,emit);
      if(hit&&ctx.hp){
        for(const {helper,p} of queued){
          if(!ctx.hp)break;
          helper.used++;
          state.record('触发',helper,a,p.label,`${helper.used} / ${p.max+n(helper.more)} 次`);
          const opts={...p};
          if(helper.id==='JiangyuSSR'&&ctx.stab===0){opts.pct=n(helper.skills[4].text.match(/稳态崩溃时，造成(\d+)%/)?.[1])||p.pct;opts.stab=0;}
          emit(helper,4,opts);helper.energy+=p.gain;
          if(ctx.hp)state.fire('supported',{helper,a},'支援后');
        }
      }
      if(ctx.hp&&!off&&idx===0&&a.id==='PeriSSR'&&a.cfg.leap&&!h.follow&&!patch.manual)
        act(a,0,{label:'暗商的心机 · 第二击',follow:true,bonus:0});
      if(ctx.hp&&!off&&!h.follow)fire.followUps(a,idx,act);
      return sum;
    }
    for(const [t,steps] of plan.entries()){
      if(!ctx.hp)break;
      turn=t+1;
      state.begin(turn);
      if(turn===restore){ctx.stab=e.stability;state.record('恢复',enemy,enemy,'稳态回满',String(ctx.stab));}
      const actual=[];executed.push(actual);
      round={turn,total:0,parts:Object.fromEntries(team.map(a=>[a.id,0])),start:ctx.stab};rounds.push(round);
      for(const a of team){a.used=0;a.more=0;if(t)a.energy+=n(a.cfg.regen);}
      state.fire('round',{},'大回合开始');
      spec.start(turn);
      for(const step of steps){
        if(!ctx.hp)break;
        const a=find(step.id); if(!a)continue;
        state.owner=a;
        state.fire('start',{a},'行动开始');
        const resolved={...step,actions:[],reasons:[]};actual.push(resolved);
        const choose=prior=>GFAutoBattle.decide(a,{state,enemy,turn,team,stab:ctx.stab,fangs:spec.canFrenzy(),support:r.support},prior);
        const actions=step.auto?[null]:step.actions.slice();
        let loreExtra=false;
        for(const [k,selection] of actions.entries()){
          if(!ctx.hp)break;
          const pick=selection===null?choose(resolved.actions[0]):null,idx=pick?pick.i:selection;
          resolved.actions.push(idx);resolved.reasons.push(pick?.why||'手动指定');
          const cmd={turn,id:a.id,idx,auto:!!pick,reason:pick?.why||'手动指定',start:events.length,end:events.length,energy:a.energy,seq:state.stamp()};
          commands.push(cmd);
          if(idx<0){log(a,'待机',{},'待机');cmd.end=events.length;continue;}
          const s=a.skills[idx];
          const recast=k===1&&a===acid&&idx===3&&step.actions[0]===3&&a.vert>=3&&e.boss&&a.castTurn===turn;
          const reason=idx===4&&!spec.canFrenzy()?'犬牙不足 3 层':!recast&&a.ready[idx]>turn?'冷却中，R'+a.ready[idx]+' 可用':r.energy&&a.energy<s.cost?'导染不足 '+a.energy+'/'+s.cost:'';
          if(reason){log(a,s.name,{reason:reason+'，已跳过'},'跳过');cmd.skip=reason;cmd.end=events.length;continue;}
          if(a.id==='QiuhuaSSR')a.energy=Math.min(a.cfg.cap||6,a.energy);
          const full=a.cfg.cap>0&&a.energy>=a.cfg.cap, before=a.energy;
          a.energy=s.allEnergy?0:Math.max(0,a.energy-s.cost);
          if(idx===3)a.castTurn=turn;
          if(s.cd&&!recast)a.ready[idx]=turn+s.cd+1;
          const start=events.length;
          act(a,idx,{full,spent:clamp(Math.floor(before-a.energy),0,100),move:n(step.move),distance:n(step.distance),
            target:step.target,fullHeal:!!step.fullHeal,manual:k?null:step.manual,bonus:s.bonus+(k?0:n(step.bonus))});
          const own=events.slice(start).find(x=>x.id===a.id&&x.label===s.name);
          if(own&&(r.energy||before!==a.energy))own.energy=before+' → '+a.energy;
          cmd.end=events.length;cmd.after=a.energy;
          if(a.id==='LisbethSSR'&&idx===1)a.forestSet=true;
          if(a.id==='KuroSSR'&&idx===2)a.hasDrone=true;
          if(a.id==='KuroSSR'&&idx===3)a.liveUntil=turn+2;
          if(pick&&k===0&&GFAutoBattle.canFollow(a,idx))actions.push(null);
          if(ctx.hp&&a.id==='LoreleySSR'&&a.hunter&&!loreExtra&&(pick||actions.length>1)){
            loreExtra=true;
            if(pick)actions.push(null);
            state.record('触发',a,a,'女王的恩赐',a.vert>=2?'行动追加':'指令追加');
            if(a.vert>=2){state.fire('end',{a},'首次行动结束');state.tick(a);state.fire('start',{a},'追加行动开始');}
          }
        }
        if(ctx.hp){state.fire('end',{a},'行动结束');state.tick(a);}
      }
      state.owner=null;
      if(ctx.hp)spec.end(emit);
      state.owner=enemy;
      if(ctx.hp)state.fire('enemyStart',{},'敌方行动开始');
      if(ctx.hp)state.fire('enemyEnd',{},'敌方行动结束');
      if(ctx.hp&&acid&&layers())acidTick('强酸倾压',12*layers());
      if(ctx.hp){state.tick(enemy);state.fire('ground',{},'地格结算');state.finish();}
      round.states=state.describe(enemy);round.fire=fire.summary();
      round.cumulative=total;round.end=ctx.stab;round.hp=ctx.hp;
    }
    return {team,rounds,events,commands,executed,history:state.history,total,totals,types,bySkill,notes:[...notes],death,remaining:ctx.hp};
  }
  window.GFBattle={skill,run,prepare,weapon,support};
})();
