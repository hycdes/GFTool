// Explicit rules only. IDs and thresholds: TDOLL_STAT.descs/vertebrae,
// TERM_STAT and KEY_DESC_STAT. All durations start at application; owner
// durations tick once per scheduled unit, not once per command or support.
(function(){
  'use strict';
  const enabled={
    LoreleySSR:[1,2,3],PeriSSR:[1,3,6],QiuhuaSSR:[1,2,4],
    VectorSSR:[2,4,6],SharkrySR:[1,2,3,4],QiongjiuSSR:[1,3,5],CentaureissiSSR:[1],
    CheetaSR:[1,4,5],KseniaSR:[4,6],GrozaSR:[1,2],SuomiSSR:[2],
    VepleySSR:[1,4,6],NagantSR:[1,2,4,5,6],ClukaySSR:[1,2,3,4,5,6]
  };
  function install(api){
    const {state:b,team,enemy:E,ctx,rules,notes,emit,fixed,steady}=api;
    const {put,get,has,count,value,tagged,record,on,consume}=b;
    const find=id=>team.find(a=>a.id===id), vector=find('VectorSSR'),shark=find('SharkrySR'),
      q=find('QiongjiuSSR'),su=find('SuomiSSR'),groza=find('GrozaSR'),acid=find('ClukaySSR');
    const key=(a,n)=>a?.cfg.keys?.includes(n)&&enabled[a.id]?.includes(n);
    const buff=(a,k,name,src,duration,val=0,tags=[],extra={})=>put(a,k,name,src,{duration,value:val,tags:['buff',...tags],...extra});
    // Enemy expiry stays before ground reapplication, also in ally round-clock mode.
    const debuff=(k,name,src,duration,val=0,tags=[],extra={})=>put(E,k,name,src,{duration,value:val,tags:['debuff',...tags],clock:'owner',...extra});
    const hot=(a,src,d)=>buff(a,'attack','火热攻势II',src,d,15,['fire'],{strongest:true});
    const regen=(a,src,d)=>buff(a,'thermal','热态回复',src,d,0,['fire']);
    const amp=(a,src,d,v)=>buff(a,'amp',v===20?'伤害提升II':'伤害提升I',src,d,v,[],{strongest:true});
    const vuln=(src,d,v)=>debuff('vuln',v===20?'易伤II':'易伤I',src,d,v,['def'],{strongest:true});
    const shred=(src,d,v=30,name)=>debuff('shred',name||(v===30?'防御降低II':'防御降低I'),src,d,v,['def'],{strongest:true});
    const fire=(src,d)=>debuff('burn','溢火',src,d,10,['fire']);
    const heat=src=>debuff('heat','过热自燃',src,2,src.vert>=5?30:20,['fire']);
    const tinder=src=>debuff('tinder','易燃物品',src,null,0,['fire'],{cap:2,qty:2});
    const shelter=(a,src,qty,d)=>buff(a,'shelter','掩护',src,d,0,[],{cap:3,qty});
    const slow=(a,d)=>{
      debuff('slow','移动降低II',a,d,0,['move']);
      if(E.large&&a.id==='VepleySSR'&&key(a,6))fixed(a,'固键 · 大型目标',attack(a)*.15);
    };
    const canHelp=a=>a&&rules.support&&!a.cfg.noAssist&&ctx.hp>0;
    const near=a=>rules.near?team:[a];
    const terrain=()=>get(E,'tile')?.name==='焚化'?'燃烧':get(E,'tile')?.name==='霜冻'?'冷凝':'';
    const tile=(name,a,duration)=>put(E,'tile',name,a,{duration,clock:'round'});
    function acidStack(qty=1){
      if(acid)debuff('acid','强酸倾压',acid,2,acid.vert>=2?1:0,['acid',...(acid.vert>=2?['def']:[])],{cap:acid.vert>=2?15:10,qty});
    }
    function avalanche(qty){
      if(!su||ctx.hp<=0)return;
      const x=debuff('snow','雪崩',su,null,0,['ice'],{cap:5,qty});
      if(x.stacks===5){consume(E,'snow',5);steady(su,'雪崩',8);}
    }
    function attack(a,base=a.atk){
      let bonus=value(a,'attack')+value(a,'focus')+(a.roundKeys?.attack||0)+(api.fire?.attackBonus(a)||0);
      if(a.id==='CheetaSR'&&key(a,4))bonus+=Math.min(15,3*tagged(a,'buff'));
      return base*(1+bonus/100);
    }
    function context(a){return {turn:b.turn,enemy:E,remaining:ctx.hp,stab:ctx.stab,buffs:tagged(a,'buff'),
      fireBuffs:tagged(a,'fire'),fireDebuffs:tagged(E,'fire'),debuffs:tagged(E,'debuff'),
      moveDebuff:!!tagged(E,'move'),defDebuff:!!tagged(E,'def'),terrain:terrain(),shield:has(a,'shield')};}
    function gain(a,amount,reason){
      if(!amount)return;
      a.energy+=amount;record('导染',a,a,reason,(amount>0?'+':'')+amount+' → '+a.energy);
    }
    function follow(a,idx,patch,limit){
      if(!canHelp(a)||!b.take('react:'+a.id,limit))return;
      record('触发',a,E,patch.label,'溢火 · 每回合最多 '+limit+' 次');
      emit(a,idx,{...patch,reactive:true,ammo:a.skills[0].ammo});
    }
    // Do not promote fixed damage to an attack event. The newest application
    // owns the next tick; applying again still gives a separate immediate tick.
    on('status',({effect:x})=>{
      if(x.target!==E)return;
      if(x.key==='tile')E.weak=Array.from(new Set([...api.baseWeak,terrain()]));
      if(x.key!=='burn'&&x.key!=='heat')return;
      fixed(x.source,x.name+' · 施加',attack(x.source)*x.value/100);
      if(x.key!=='burn'||!ctx.hp)return;
      if(shark)gain(shark,1,'妆容整理');
      if(key(shark,2))follow(shark,4,{label:'临机支援 · 热浪回馈',pct:80,stab:2,element:'物理',aoe:false},3);
      if(key(vector,6))follow(vector,4,{label:'临机支援 · 维克托',pct:60,stab:1,element:'燃烧',aoe:false},rules.fireAssist===false?1:vector.vert>=1?3:2);
    });
    on('round',()=>{
      E.weak=Array.from(new Set([...api.baseWeak,...(terrain()?[terrain()]:[])]));
      for(const a of team){
        if(b.turn===1){
          if(a.id==='CentaureissiSSR')regen(a,a,null);
          const init={SharkrySR:1,VectorSSR:2,SuomiSSR:2,CheetaSR:1,CentaureissiSSR:1,QiongjiuSSR:1,NagantSR:1};
          if(init[a.id]&&key(a,init[a.id]))gain(a,3,'固键 · 入场');
        }
        a.roundKeys=a.keys.start(context(a));
        for(const label of a.roundKeys.labels)record('触发',a,a,label,'本大回合');
      }
      if(key(acid,1)){acidStack();api.acidEnergy(2);}
      if(vector&&vector.cfg.cap>0&&vector.energy>=vector.cfg.cap){
        const v=10+(vector.vert>=5?Math.min(20,10*(vector.energy-vector.cfg.cap)):0);
        gain(vector,-vector.energy,'知觉屏蔽');buff(vector,'focus','知觉屏蔽',vector,1,v,[],{clock:'round'});
      }
    });
    on('start',({a})=>{
      if(a===shark){
        gain(a,1,'妆容整理');
        if(a.vert>=6)buff(a,'speed','优势攻速',a,null);
        if(key(a,3)&&has(E,'burn'))hot(a,a,1);
      }
      if(a.id==='VepleySSR')gain(a,1,'偶像天赋');
    });
    on('before',({a,idx:i,h})=>{
      if(h.off)return;
      if(su&&a!==su&&rules.near)avalanche(1);
      if(a===q&&i===2&&a.vert>=2&&has(E,'burn'))h.crit+=100;
      if(a===acid){
        if(i===3&&a.vert>=3){shred(a,2);debuff('poison','毒性侵入',a,2,0,['acid']);}
        if(i===2){
          if(a.vert>=5&&tagged(E,'acid'))debuff('poison','毒性侵入',a,2,0,['acid']);
          if(has(E,'poison'))h.bonus+=a.vert>=1?30:15;
        }
        if(i===3&&key(a,2))h.bonus+=30;
        if(i===3&&key(a,5))h.bonus+=a.vert>=6?40:20;
      }
      if(a===shark){
        if(i===1){fire(a,a.vert>=1?2:1);if(has(a,'speed'))h.stab++;}
        if(i===2&&has(E,'burn')){tinder(a);h.element='燃烧';if(key(a,4))hot(a,a,2);}
      }
      if(a===vector){
        if(i===1&&a.vert<3&&tagged(E,'fire')){h.fixedPct=50;h.fixedStat='atk';h.applyFire=true;}
        if(i===2)debuff('heart','焦心如焚',a,2,a.vert>=4?3:0,['fire']);
      }
      if(a.id==='KseniaSR'&&i===3){
        regen(a,a,2);hot(a,a,2);
        if(a.vert>=3&&E.weak.some(x=>x===h.element||x===h.ammo))h.bonus+=20;
        if(a.vert>=6&&has(E,'burn'))h.crit+=100;
      }
      if(a.id==='CheetaSR'){
        if(i===1&&tagged(a,'fire')&&get(a,'attack')?.tags.includes('fire'))h.bonus+=20;
        if(i===2&&key(a,5)){h.pct=h.stab=0;h.handled=true;}
      }
      if(a.id==='VepleySSR'){
        if(h.move>=(a.vert>=4?3:5))slow(a,2);
        if(i===3&&a.vert>=3)debuff('fervor','过激',a,2,30);
        if(i===2&&tagged(E,'move')){if(a.vert>=2)h.crit+=100;if(key(a,4))h.coverIgnore=10;}
      }
      if(a.id==='NagantSR'){
        if(i===2&&h.distance>(a.vert>=3?3:4)){
          h.double=true;h.extra=[key(a,4)?130:70];if(key(a,4))h.pct=10;
        }
        if(tagged(E,'def')){
          if(i===3){vuln(a,2,10);h.stab+=2;if(a.vert>=2)h.crit+=20;}
          if(i===2&&a.vert>=1)a.ready[2]--;
          if(key(a,2)){a.ready[1]--;a.ready[2]--;}
        }
      }
      if(a===q&&i===3||a===groza&&i===2||a===su&&i===2||a===shark&&i===3||
        a.id==='CheetaSR'&&i===3||a.id==='KseniaSR'&&i===2||a.id==='CentaureissiSSR'&&i===3)h.handled=true;
    });
    on('preSupport',({a,helper})=>{
      if(helper===q){
        if(key(q,3))shred(q,1);
        if(q.vert>=5&&has(q,'pursuit')){amp(q,q,1,20);amp(a,q,1,20);}
      }
    });
    on('hit',({a,idx,h})=>{
      if(a===vector&&h.element==='燃烧'&&has(E,'burn'))heat(a);
      const c=context(a), keys=a.keys.before({...c,h:{...h,off:h.outside},idx,active:!h.off,actionId:h.actionId,spent:h.spent||0});
      h.atk=attack(a,h.atk);h.bonus+=value(a,'amp')+keys.bonus;h.crit+=keys.crit;
      h.critDmg+=value(a,'cd')+value(a,'resist')+keys.critDmg;
      h.effects=[...b.describe(a),...b.describe(E),...a.roundKeys.labels,...keys.labels];
      ctx.shred=value(E,'shred')+value(E,'acid');ctx.vuln=value(E,'vuln')+value(E,'heart')*c.fireDebuffs;
      if(value(a,'oil')===3)h.bonus+=5*c.fireBuffs;
      if(h.element==='燃烧'){
        if(has(E,'tinder'))h.stab+=2;
        if(has(E,'heat')&&get(E,'heat').source.vert>=1)ctx.vuln+=30;
        ctx.vuln+=value(E,'selfBurn');
        if(has(a,'oil')){h.bonus+=value(a,'oil')>=2?30:10;if(value(a,'oil')===3)h.critDmg+=15;}
      }
      if(a===shark){
        if(has(E,'burn'))h.crit+=a.vert>=4?30:20;
        if(a.vert>=4)h.critDmg+=Math.min(15,3*c.buffs);
        if(has(a,'speed'))notes.add('夏克里：优势攻速词条 1022 缺少基础数值，仅处理持有条件，不猜测基础增伤。');
      }
      if(a.id==='CentaureissiSSR'&&has(a,'thermal'))h.bonus+=a.vert<2?20:has(E,'burn')?50:40;
      if(a.id==='KseniaSR')h.stab+=Number(has(a,'thermal'))+Number(a.vert>=2&&get(a,'attack')?.tags.includes('fire')===true);
      if(a===groza)h.bonus+=5*count(a,'shelter');
      if(a.id==='VepleySSR'){
        if(c.moveDebuff){h.bonus+=20;if(key(a,1))h.stab+=2;}
        ctx.vuln+=value(E,'fervor');
      }
      if(a.id==='NagantSR'&&key(a,5)&&c.defDebuff){h.crit+=10;h.critDmg+=10;}
      if(a.id==='MacqiatoSSR'&&(has(E,'chill')||has(E,'frozen'))){
        const ice=h.element==='冷凝',frozen=has(E,'frozen');
        h.bonus+=frozen||(ice&&a.vert>=5)?30:20;
        h.ignoreStability=ice&&a.vert>=5?10:ice&&a.vert>=3?(frozen?10:6):(frozen?6:4);
      }
      if(h.element==='冷凝'&&has(a,'light'))h.bonus+=15;
    });
    on('damage',({a,h,x})=>{
      if(h.element==='燃烧'){
        consume(E,'tinder');
        if(has(a,'oil')&&!h.summon&&!h.markTick)fixed(a,'火上浇油',h.atk*.2);
        if(ctx.hp&&has(E,'heart'))tile('焚化',get(E,'heart').source,2);
      }
      if(a===groza&&key(a,1)&&x.broke)shred(a,1,20);
      if(a.id==='VepleySSR'||a.id==='NagantSR')a.energy++;
      if(a!==acid&&h.support&&key(acid,4))api.acidEnergy(1);
    });
    on('after',({a,idx:i,h,hit,broken,weak})=>{
      if(h.off)return;
      if(a===acid&&hit){
        if(i===2)debuff('poison','毒性侵入',a,2,0,['acid']);
        if(i===1)acidStack();
      }
      if(a===q){
        if(i===1&&key(a,5)&&weak)hot(a,a,2);
        if(i===2&&hit)fire(a,2);
        if(i===3){
          if(a.vert>=4&&!E.inCover)vuln(a,1,10);
          if(a.vert>=5)buff(a,'pursuit','追袭夺势',a,null);
        }
      }
      if(a===vector){
        if(i===1||i===2)gain(a,a.skills[i].level===2?4:2,h.label);
        if(i===1&&hit&&(a.vert>=3||h.applyFire)){fire(a,2);if(a.vert>=3&&ctx.hp)heat(a);}
        if(i===2&&a.vert>=4)debuff('over','过热',a,1,0,['fire']);
        if(i===3){
          tile('焚化',a,2);
          for(const ally of team){buff(ally,'oil','火上浇油',a,2,a.skills[i].level,['fire']);if(a.vert>=2)hot(ally,a,2);}
          if(a.vert>=6)buff(a,'resist','消极抵抗',a,2,25);
        }
        if(hit&&key(a,4)&&E.large)fixed(a,'固键 · 大型目标',attack(a)*.15);
      }
      if(a===shark){
        if(i===2||i===3)buff(a,'speed','优势攻速',a,null);
        if(i===3&&a.vert>=2)amp(a,a,1,10);
      }
      if(a.id==='CheetaSR'){
        if(i===2&&hit)debuff('over','过热',a,1,0,['fire']);
        if(i===3){
          for(const ally of near(a))hot(ally,a,2);
          gain(a,near(a).length*(a.vert>=6?2:1),h.label);
          buff(a,'aid','援护',a,2);notes.add('奇塔：惊喜盲盒仅计确定效果，不抽取随机增益。');
        }
      }
      if(a.id==='CentaureissiSSR'){
        if(i===1)regen(a,a,null);
        if(i===3)team.forEach(t=>regen(t,a,null));
        if(hit&&has(a,'thermal'))fire(a,2);
      }
      if(a.id==='KseniaSR'){
        if(i===1&&hit){
          tinder(a);if(a.vert>=1)fire(a,1);
          if(ctx.hp&&tagged(a,'fire')>=2)emit(a,1,{pct:75,stab:2,element:'燃烧',label:'有利循环 · 追加',sameAction:true});
        }
        if(i===2){
          const ally=find(h.target);
          if(!ally)notes.add('科谢尼娅 · 全面救援未选目标，未施加增益。');
          else for(const t of new Set(key(a,4)?[a,ally]:[ally])){regen(t,a,null);if(h.fullHeal)hot(t,a,2);}
        }
      }
      if(a===su){
        if(i===2){const ally=find(h.target);if(ally&&ally!==a)buff(ally,'shield','寒霜屏障',a,2);else notes.add('索米 · 瑞雪报恩未选其他队友，未施加护盾。');}
        if(i===3){
          avalanche(a.vert>=1?3:2);tile('霜冻',a,3);
          for(const ally of team){buff(ally,'shield','寒霜屏障',a,3);if(a.vert>=6)buff(ally,'defUp','防御提升II',a,3,30);}
        }
      }
      if(a===groza){
        if((i===1||i===3)&&hit)slow(a,i===3&&a.vert>=5?2:1);
        if(i===2){
          for(const ally of near(a)){shelter(ally,a,2,2);buff(ally,'defUp','防御提升II',a,2,30);if(key(a,2))buff(ally,'attack','攻击提升I',a,1,10,[],{strongest:true});}
          gain(a,near(a).length,h.label);
        }
      }
      if(a.id==='VepleySSR'&&i===3){if(a.vert<3)debuff('fervor','过激',a,2,30);vuln(a,2,20);}
      if(a.id==='NagantSR'){
        if((i===1&&ctx.stab===0&&E.stability>0)||(i===2&&h.double))shred(a,1,30,'浓酸腐蚀II');
        if(i===1&&key(a,6)&&broken)fixed(a,'固键 · 破稳',attack(a)*.5);
      }
    });
    on('supported',({helper,a})=>{
      if(helper===q&&q.vert>=3)fire(q,2);
      if(helper===su)buff(a,'cd','暴伤提升I',su,2,10);
      if(helper.id==='KseniaSR')hot(a,helper,2);
      if(helper.id==='CentaureissiSSR'){
        regen(a,helper,null);if(helper.vert>=1){hot(a,helper,1);amp(a,helper,1,20);}
      }
    });
    on('end',({a})=>{
      if(groza&&a!==groza&&rules.near){gain(groza,1,'即时整备');shelter(groza,groza,1,null);shelter(a,groza,1,null);}
      if(a===su){
        gain(a,2,'暖暖热源');
        if(a.vert>=2)for(const t of near(a))if(has(t,'shield'))buff(t,'light','守护明光',a,get(t,'shield').left,15);
      }
      if(a.id==='KseniaSR')gain(a,tagged(a,'fire')+Number(!!key(a,6)&&has(a,'thermal')),'购物的热情');
    });
    on('enemyStart',()=>{const x=get(E,'heat');if(x)fixed(x.source,'过热自燃 · 敌行动开始',attack(x.source)*x.value/100);});
    on('enemyEnd',()=>{
      const x=get(E,'burn');if(x)fixed(x.source,'溢火 · 敌行动结束',attack(x.source)*.1);
      if(!ctx.hp)return;
      if(has(E,'poison'))acidStack();
      const heatSrc=get(E,'heat')?.source;
      if(heatSrc?.vert>=5)tile('焚化',heatSrc,2);
    });
    on('ground',()=>{
      const src=get(E,'tile')?.source;
      if(terrain()==='燃烧'){
        fire(src,2);if(ctx.hp)debuff('selfBurn','自焚',src,2,20,['fire']);
      }else if(terrain()==='冷凝'){
        debuff('chill','凝固',src,2,0,['ice','move'],{cap:2});
        if(has(E,'snow'))avalanche(1);
        if(count(E,'chill')===2){consume(E,'chill',2);debuff('frozen','僵冷',src,1,0,['ice','move']);}
      }
    });
    return {attack,acidStack,shred,key,fire,tile,buff,debuff,gain,terrain};
  }
  window.GFBattleEffects={install,enabled};
})();
