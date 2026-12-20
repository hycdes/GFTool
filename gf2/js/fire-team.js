// Single-target fire interactions. Conditions that require a live field are
// exposed in the verification panel instead of being inferred from team order.
(function(){
  'use strict';
  const ids=['QiongjiuSSR','VectorSSR','LoreleySSR','PeriSSR','QiuhuaSSR'];
  const fixed={QiongjiuSSR:[1,3,5],VectorSSR:[2,4,6],LoreleySSR:[1,2,3],PeriSSR:[1,3,6],QiuhuaSSR:[1,2,4]};
  const weapons={Weapon_QBZ_191_5:'支援蓄层',Weapon_Vector_5:'燃烧减益与精准支援增伤',Weapon_DSR50_5:'余烬增伤、攻击提升',Weapon_MP5_5:'普攻暴伤成长',Weapon_HAWK12_5:'燃烧伤害叠层'};
  const weaponLabel=id=>weapons[id?.replace('-','_')];
  function install(api,fx){
    const {state:b,enemy:E,ctx,team,rules:r,emit,strike,notes}=api;
    const {on,has,put,get,tagged,record,count,consume}=b;
    const {key,fire,tile,buff,debuff,gain,terrain}=fx;
    const [q,v,l,p,h]=ids.map(id=>team.find(a=>a.id===id));
    const can=a=>a&&ctx.hp>0&&r.support&&!a.cfg.noAssist;
    const arms=a=>r.fireWeapons!==false&&a?.gun?.id;
    const rank=a=>Math.min(6,Math.max(1,+a.cfg.rank||1));
    const fireCount=team.filter(a=>a.element==='燃烧').length;
    const sniperCount=team.filter(a=>a.weapon==='狙击枪').length;
    const vectorBonus=v&&r.fireAssist!==false?(v.vert>=1?2:1):0;
    const gunVector=team.filter(a=>arms(a)==='Weapon_Vector_5').sort((x,y)=>rank(y)-rank(x))[0];
    const song=team.find(a=>arms(a)==='Weapon_DSR50_5');
    let charge=0,permanent=0,bot=false,pulses=0,prevPulses=0,totalPulses=0,scorch=0;
    let metrics;
    const investment=()=>count(p,'invest');
    const marker=()=>has(E,'scorch');
    const lightMark=()=>debuff('scorch','焦痕',h,3,0,['fire']);
    function feed(amount,label){
      if(!l)return;
      charge+=amount;record('灼炎',l,l,label,`+${amount} → ${charge} / 35`);
      if(charge<35)return;
      charge=0;permanent+=5;metrics.embers++;
      for(const a of team)buff(a,'ember','炽火余烬',l,2,0,['fire'],{clock:'round'});
      record('触发',l,null,'热能传导',`灼炎清零 · 永久暴伤累计 +${permanent}%`);
    }
    function pulse(why){
      if(!bot||!ctx.hp)return;
      const pct=(l.vert>=3?80:40)+(l.cfg.leap?12*prevPulses:0);
      record('触发',l,E,'磷火脉冲',why+' · '+pct+'%');
      // 106908012/032 -> 106908013 (team heal) + 106908014 (one charge).
      strike(l,-1,{label:'巡猎者 · 磷火脉冲',pct,atk:l.baseAtk*(l.cfg.inherit??100)/100,element:'燃烧',aoe:true,stab:0,ammo:'',bonus:0,crit:0,critDmg:0,pierce:0,summon:true,off:true},'召唤');
      pulses++;totalPulses++;metrics.pulse++;
      if(!ctx.hp)return;
      feed(3+Number(l.vert>=6&&!!l.cfg.botCharge),'磷火脉冲');
      if(key(l,2))fire(l,1);
    }
    function explode(natural){
      if(!h||!marker()||!scorch||!ctx.hp)return;
      const n=scorch,pct=n*(h.vert>=6?10:7);
      metrics.blasts.push(n);
      record('引爆',h,E,'焦痕',`${n} 层 × ${h.vert>=6?10:7}% · ${natural?'结算后清层':'大火收汁保留层数'}`);
      strike(h,-1,{label:natural?'焦痕 · 敌行动结束':'焦痕 · 大火收汁',pct,atk:h.atk,element:'燃烧',aoe:false,stab:0,ammo:'',bonus:0,crit:0,critDmg:0,pierce:0,off:true,markTick:true,noCrit:h.cfg.noScorchCrit},'持续');
      if(natural){scorch=0;record('清层',h,E,'焦痕','保留剩余标记时长');}
    }
    // The secondary leap only listens for explicitly active debuffs. Never
    // generate ambush or retaliation against a silent training target.
    function signal(a,reason){
      if(!can(q)||!q.cfg.leap2||a===q||q.cfg.noSignal||!b.take('signal',1+vectorBonus))return;
      record('触发',q,E,'协击号声',a.name+' · '+reason);
      emit(q,4,{label:'协击号声',pct:120,stab:0,element:'燃烧',aoe:false,reactive:true});
      buff(q,'army','破军',q,null,0,[],{cap:3});
      if(E.boss)debuff('fear','惊骇',q,2,0,[],{cap:3});
    }
    if(q&&(q.cfg.leap||q.cfg.leap2)&&q.assist){
      q.assist.element='燃烧';q.assist.max+=vectorBonus;
    }
    if(q?.cfg.leap2)notes.add('琼玖二跃：协击号声只按本队直接主动施加减益的指令判定，每指令至多一次；可关闭对照。静默靶机不触发伏击、反击。');
    if(l)notes.add('罗蕾莱：巡猎者暂按初始攻击比例与基础双暴计算，未继承人物动态增益；脉冲共享充能 +3。无位置数据时共生蝶舞给队列中首名其他人形。');
    if(p)notes.add('佩莉：强化普攻基数取初始最大生命，默认防御乘区仍取攻击力；追加次数按满额使用，普攻双击按两次精准攻击。');
    if(h)notes.add('秋桦：焦痕按零计数挂标，制胜引爆保层，敌方行动结束清层。自然结算和引爆暂按普通可暴击燃烧伤害，不视为精准支援触发源。');
    if(gunVector||song)notes.add('火队专武：报丧轻语按同类最高精炼，潮涌夜曲的攻击提升给获得燃烧增益者。随机增益、阵营烙印与非输出被动未完整计入。');
    function attackBonus(a){
      let add=0;
      if(a===q&&q.cfg.leap2)add+=35;
      if(a===l)add+=(l.vert>=6?6*fireCount:0)+(l.cfg.leap?30:0);
      if(a===h&&h.vert>=3&&marker())add+=Math.max(0,scorch-10);
      return add+b.value(a,'tide');
    }
    function stock(a){
      if(arms(a)!=='Weapon_QBZ-191_5')return;
      const level=rank(a);a.chargeGun=Math.min([0,2,2,3,3,4,4][level],(a.chargeGun||0)+(level===6?2:1));
    }
    on('status',({effect:x})=>{
      if(x.target===E||!x.tags.includes('buff'))return;
      stock(x.target);
      if(!song||!x.tags.includes('fire')||x.key==='attack')return;
      // Same family: do not erase an existing equal Firepower buff's fire tag.
      const hot=l?.cfg.leap&&fireCount>=3||get(x.target,'attack')?.tags.includes('fire');
      buff(x.target,'attack',hot?'火热攻势II':'攻击提升II',song,2,15,hot?['fire']:[],{strongest:true});
    });
    on('round',()=>{
      metrics={q:0,signal:0,vector:0,pulse:0,embers:0,enhanced:0,qiuhua:0,blasts:[],maxMark:0};
      prevPulses=pulses;pulses=0;
      if(!marker())scorch=0;
      if(b.turn===1){
        if(key(l,1)){gain(l,1,'隐秘的热情');feed(10,'隐秘的热情');}
        if(key(h,1))gain(h,3,'备餐');
        if(key(p,1))gain(p,3,'交易的本金');
        if(l?.cfg.leap&&fireCount>=3)for(const a of team)buff(a,'attack','攻击提升II',l,2,15,[],{strongest:true});
      }
      if(l)gain(l,2,'女王的恩赐');
      if(key(h,2)&&(b.turn-1)%3===0)lightMark();
      if(key(p,3)&&investment()>2)buff(p,'shelter','掩护',p,null,0,[],{qty:2,cap:3});
    },-5);
    on('start',({a})=>{if(a===p&&investment())consume(p,'invest',Math.ceil(investment()/2));});
    on('status',({effect:x})=>{
      if(x.target!==E||x.key!=='burn'||!can(h))return;
      const cap=(h.vert>=2?2:1)+vectorBonus;
      if(!b.take('qiuhua',cap))return;
      record('触发',h,E,'灶王当道',`${x.source.name}施加溢火 · 上限 ${cap}`);
      emit(h,4,{label:'临机支援 · 灶王当道',pct:h.cfg.leap?90:60,element:'燃烧',stab:1,pierce:h.cfg.leap?15:0,aoe:false,reactive:true});
      if(h.energy<(h.cfg.cap||6))gain(h,1,'灶王当道');
      else record('导染',h,h,'灶王当道','已满 · 不再增加');
      if(h.cfg.leap)buff(h,'wok','锅气',h,2,0,['fire'],{clock:'round',cap:4});
    },5);
    on('before',({a,idx:i,h:x})=>{
      if(x.off)return;
      if(a===l){
        if(i===1){
          if(has(l,'ember')){x.pct*=2;buff(l,'insight','洞察',l,2);}
          if(l.cfg.leap)x.pct+=12*prevPulses;
          if(l.vert>=5){x.pierce+=30;if(terrain()==='燃烧')x.bonus+=60;}
        }
        if(i===2&&l.vert>=4)x.bonus+=Math.min(40,10*tagged(l,'fire'));
      }
      if(a===p&&i>0){
        const qty=[0,2,3,6][i];buff(p,'invest','热销投资',p,null,0,[],{qty,cap:6});
        if(i===1&&p.vert>=5)x.pct+=investment()*10;
        if(i===2&&p.vert>=4)x.pct+=investment()*5;
        if(i===3){x.handled=true;buff(p,'deal','议价',p,3,p.vert>=2?60:30,[],{clock:'round'});buff(p,'shield','本金防护',p,3,0,[],{clock:'round'});}
        else {
          const cost=(i===1?(p.vert>=5?20:30):(p.vert>=4?30:40));
          p.healthPct=Math.max(10,(p.healthPct??100)-cost);record('耗血',p,p,x.label,`剩余 ${p.healthPct}% · 不影响初始生命基数`);
        }
      }
      if(a===h){
        if(key(h,4))fire(h,1);
        if(i===1){
          const distance=x.distance||h.cfg.distance||4;
          if(distance<=4){x.bonus+=h.vert>=5?15:5;x.stab+=h.vert>=5?2:1;}
          if(marker()&&h.vert>=5)x.bonus+=30;
        }
        if(i===2&&h.vert>=4&&marker()){x.fixedStat='atk';x.fixedPct=50;}
        if(i===3){lightMark();x.pct+=5*x.spent;if(h.vert>=6)x.bonus+=15;signal(h,'大火收汁');}
      }
      if(a===v&&i===2)signal(a,'恶兆成谶');
    });
    on('hit',({a,idx:i,h:x})=>{
      const burning=x.element==='燃烧',fireBad=tagged(E,'fire')>0;
      const add=(label,v)=>{if(v){x.bonus+=v;x.effects.push(`${label} +${v}%`);}};
      if(x.summon){
        x.atk=l.baseAtk*(l.cfg.inherit??100)/100;x.bonus=0;x.crit=0;x.critDmg=0;
        x.effects=['巡猎者 · 初始攻击继承 '+(l.cfg.inherit??100)+'%',...b.describe(E)];
      }else{
        if(l&&a.weapon==='狙击枪')add('女王的恩赐',10+(l.cfg.leap?5*sniperCount:0));
        if(a===l&&l.vert>=3){add('脉冲强化',10*Math.min(totalPulses,6));x.critDmg+=2*Math.min(totalPulses,6);}
        if(l)x.critDmg+=permanent;
        if(has(a,'ember')){
          add('炽火余烬',l.vert>=2?45:15+(burning?30:0));
          if(burning&&l.cfg.leap)add('女主人的特权',30);
          if(burning&&arms(a)==='Weapon_DSR50_5')add('潮涌夜曲',15+rank(a)*5);
        }
        if(a===q){
          if(q.cfg.leap2)x.critDmg+=35;
          if(x.support&&!x.reactive&&burning&&fireBad&&(q.cfg.leap||q.cfg.leap2))add('玉石俱焚',15);
        }
        if(a===p){
          add('议价',b.value(p,'deal'));
          if(i===0&&has(p,'deal')){x.crit+=100;if(p.vert>=6)x.critDmg+=50;}
          if(burning&&p.vert>=3)add('热销投资',8*investment());
          if(key(p,6)&&fireBad)add('社交小技巧',10);
          if(x.hpBase)x.effects.push(`热销投资 ${investment()} 层 · 初始生命 ${p.hp}`);
        }
        if(a===h&&burning){
          add('灶王当道',h.vert>=2?15:team.length===1||h.cfg.isolated?5:0);
          if(marker())x.crit+=30;
          add('锅气',count(h,'wok')*7);
        }
        add('武魂',b.value(a,'soul'));
        if(gunVector&&fireBad&&i>=0){
          add('报丧轻语',(8+rank(gunVector)*2)*(burning?2:1)+(has(E,'heat')&&x.support&&!x.aoe?5:0));
        }
        if(x.support&&a.chargeGun){add('金石奏',a.chargeGun*[0,10,15,15,15,20,20][rank(a)]);a.chargeGun=0;}
        if(arms(a)==='Weapon_HAWK12_5'&&burning)add('逐光',Math.min(5,a.lightHits||0)*(rank(a)+1));
        if(arms(a)==='Weapon_MP5_5'&&i===0)x.critDmg+=15+Math.min(5,a.basics||0)*(rank(a)+1);
      }
      if(burning&&bot){ctx.vuln+=15;if(key(l,3))add('纠缠之梦',7);}
      if(burning&&has(E,'fear')&&E.hp>0&&(ctx.hp/E.hp>=.7||ctx.hp/E.hp<=.3))ctx.vuln+=10*count(E,'fear');
    },10);
    on('damage',({a,h:x,idx:i})=>{
      if(x.support){
        if(a===q)metrics[x.reactive?'signal':'q']++;
        if(a===h)metrics.qiuhua++;
        if(a===v)metrics.vector++;
      }
      if(x.hpBase)metrics.enhanced++;
      if(i===0&&arms(a)==='Weapon_MP5_5')a.basics=(a.basics||0)+1;
      if(x.element!=='燃烧')return;
      if(arms(a)==='Weapon_HAWK12_5')a.lightHits=(a.lightHits||0)+1;
      if(h&&marker()){
        scorch=Math.min(h.vert>=3?99:12,scorch+(h.vert>=6?2:1));
        metrics.maxMark=Math.max(metrics.maxMark,scorch);
        record('叠层',a,E,'焦痕',`${x.label} → ${scorch} 层`);
      }
      if(p&&a!==p&&p.energy<6&&(p.cfg.leap||x.support&&!x.reactive)&&b.take('periFire',1))gain(p,1,'极致收益 · 友方燃烧');
      if(v?.cfg.leap&&x.support&&b.take('vectorFire',4))gain(v,1,'颓丧共感');
    },5);
    on('after',({a,idx:i,h:x,hit})=>{
      if(x.off)return;
      if(a===q){
        if(i===1||i===3)stock(q);
        if(i===3&&count(q,'army')===3){consume(q,'army',3);for(const t of team)buff(t,'soul','武魂',q,1,30,[],{clock:'round'});}
      }
      if(a===v){if(v.cfg.leap&&hit)v.ready[3]--;if(i===1&&hit&&(v.vert>=3||x.applyFire))signal(a,x.label);}
      if(a===l){
        if(i===3){
          bot=l.hunter=true;tile('焚化',l,3);feed(l.vert>=3?12:8,'巡猎者出生');
          const ally=team.find(t=>t!==l&&t.id===l.cfg.partner)||team.find(t=>t!==l);
          for(const t of team){
            buff(t,'tide','炽热潮汐',l,3,l.vert>=6?12:6,['fire'],{clock:'round'});
            if(t===l||t===ally)buff(t,'dance','共生蝶舞',l,1,0,['fire'],{clock:'round'});
            if(l.vert>=3)buff(t,'pure','无瑕炽焰',l,null,0,['fire']);
          }
        }else{
          if(i===2&&has(l,'ember'))tile('焚化',l,3);
          if(l.vert>=1)pulse('普攻或主动技能后');
        }
      }
      if(a===p&&i===2&&hit){fire(p,2);signal(p,x.label);}
      if(a===h&&i===2){
        h.ready[3]--;record('冷却',h,h,'大火收汁','−1 回合');
        if(h.cfg.leap)tile('焚化',h,2);
        if(h.vert>=4){buff(h,'elm','异位提升II',h,1,20);buff(h,'stabAtk','稳态攻势II',h,1,2);}
      }
      if(a===h&&i===3&&hit&&h.vert>=1)explode(false);
    },5);
    on('hit',({a,h:x})=>{if(!x.summon&&x.element!=='物理')x.bonus+=b.value(a,'elm');if(x.stab>0)x.stab+=b.value(a,'stabAtk');},8);
    on('enemyEnd',()=>explode(true),5);
    on('end',({a})=>{if(a===l)pulse('行动结束');if(a===p)gain(p,1,'极致收益 · 行动结束');});
    function followUps(a,i,act){
      if(a!==p||i<0||p.cfg.noInvest)return;
      const times=i===0?0:Math.floor(investment()/(p.vert>=1?2:3));
      const extra=p.cfg.leap?2:1;
      if(times)record('触发',p,E,'极致收益',`${investment()} 层 · ${times} 次强化普攻 × ${extra} 击`);
      for(let j=0;j<times&&ctx.hp;j++)for(let k=0;k<extra&&ctx.hp;k++){
        act(p,0,{label:'极致收益 · 强化普攻',element:'燃烧',ammo:'轻型弹',stab:3,pct:12*investment(),hpBase:p.hp,bonus:0,follow:true});
      }
    }
    function summary(){return {...metrics,charge,permanent,invest:investment(),scorch,bot};}
    return {summary,attackBonus,followUps};
  }
  window.GFFireTeam={install,ids,fixed,weaponLabel};
})();
