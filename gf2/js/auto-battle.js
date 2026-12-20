// Offline GunGradeData provides the equipped skill IDs and the BT *path*,
// not the BT executable. Rules below model a single immobile training target.
(function(){
  'use strict';
  const data=window.GFAutoPresets;
  const preset=(id,vert)=>data?.byDoll[id]?.byGrade[vert];
  function defaults(id){
    const p=data?.byDoll[id];
    return {rank:1,energy:p?.initialIndex??3,regen:0,cap:p?.maxIndex??6};
  }
  // Only consume exact current IDs with an unambiguous constant or single-target
  // count across every matching row. Foreign scoring expressions are never run.
  const weights=new Map();
  for(const [gun,rows] of Object.entries(data?.evidence.aiConfigByGunId||{})){
    for(const id of rows[0].skillIds){
      const values=rows.map(r=>r.scoreText[r.skillIds.indexOf(id)]);
      if(!values[0]||!values.every(s=>s===values[0]))continue;
      const v=values[0].match(/^(\d+)$|^\(int\)\((\d+)\*AIDecideTools\.SkillEffectTargetCount\(FuncArgs,2\)\)$/);
      if(v)weights.set(gun+':'+id,Number(v[1]||v[2]));
    }
  }
  function decide(a,env,prior){
    const {state,enemy,turn,team,stab,fangs}=env, follow=prior!=null;
    const grade=preset(a.id,a.vert),p=data?.byDoll[a.id];
    const has=k=>state.has(enemy,k),burn=has('burn');
    const options=[];
    function add(i,score,why){
      const skill=a.skills[i];
      if(!skill||prior===i||turn<a.ready[i]||a.energy<skill.cost||skill.allEnergy&&a.energy<1&&a.id!=='QiuhuaSSR')return;
      const id=grade?.bySkillNo[i],row=data?.bySkillId[id];
      if(row&&id===skill.row&&((row.indexCost||0)>a.energy))return;
      options.push({i,score,why,skillId:id||skill.row||null});
    }
    const synergy=team.length>1;
    if(a.id==='LoreleySSR'){
      if(!follow)add(3,9500,'召唤巡猎者，积攒灼炎');
      if(state.has(a,'ember'))add(1,9400,'炽火余烬：烙痕倍率翻倍');
    }
    if(a.id==='PeriSSR'&&!state.has(a,'deal'))add(3,9300,'议价并获得 6 层投资');
    if(a.id==='QiuhuaSSR'){
      if(!follow)add(2,9500,'腾空飞跃：减冷却并追加指令');
      add(3,9400,'施加焦痕并消耗导染');
    }
    if(a.id==='DestroyerSSR'&&fangs)add(4,10000,'犬牙满 3 层');
    if(!follow)switch(a.id){
      case 'VectorSSR': if(!state.has(a,'oil'))add(3,9200,'先铺焚化和全队火上浇油');break;
      case 'SharkrySR': if(!state.has(a,'amp'))add(3,8200,'高光时刻后追加攻击');break;
      case 'QiongjiuSSR': if(team.some(t=>t!==a&&t.skills[0].aoe===false)&&!a.boost.length&&env.support&&!a.cfg.noAssist)add(3,8200,'为队友精准攻击准备支援增幅');break;
      case 'CheetaSR': if(synergy&&!state.has(a,'aid'))add(3,8600,'团队加攻并开启援护');break;
      case 'LisbethSSR': if(!a.forestSet)add(1,9000,'先布置黑森林');break;
      case 'KuroSSR': if(!a.liveUntil||turn>a.liveUntil)add(3,9100,'开启直播状态');break;
      case 'SuomiSSR': if(synergy&&!state.has(a,'shield'))add(3,8500,'全队护盾与冷凝地格');break;
    }
    if(a.id==='KuroSSR'&&!a.hasDrone&&prior!==2)add(2,8100,'布置召唤物供寻敌折返');
    if(a.id==='SharkrySR')add(burn?2:1,7600,burn?'利用溢火转为燃烧攻击':'先给目标施加溢火');
    if(a.id==='VectorSSR'&&!has('heart'))add(2,7400,'优先施加焦心如焚');
    if(a.id==='ClukaySSR'&&!has('poison'))add(3,7300,'先手范围攻击与减益');
    if(a.id==='KseniaSR'&&!state.has(a,'thermal'))add(3,7400,'先获得燃烧增益');
    if(a.id==='CheetaSR'&&a.cfg.keys?.includes(5))env.noSecond=true;
    for(const i of [3,2,1]){
      const s=a.skills[i];if(s.pending||i===2&&env.noSecond)continue;
      const weak=Number(enemy.weak.includes(s.element))+Number(enemy.weak.includes(s.ammo));
      const weight=weights.get(p?.gunId+':'+grade?.bySkillNo[i]);
      const tags=[];
      const breaks=stab>0&&s.stab+2*weak>=stab;
      if(breaks)tags.push('可破稳');
      if(weak)tags.push(weak===2?'双弱点':'弱点');
      if(weight)tags.push('参考单目标评分 '+weight);
      const pct=s.pct+s.extra.reduce((v,k)=>v+k,0)+s.fixedPct*(s.fixedStat==='def'?a.def/Math.max(1,a.atk):1);
      // Score and tie breaks are local policy, not decoded game AI.
      const score=100+Math.min(500,pct)*(1+weak*.1)+(breaks?80:0)+(weight||0)/50+(i===3?22:0);
      add(i,score,tags.join(' · ')||'当前可用的输出技能');
    }
    add(0,1,'技能冷却、导染不足或条件未满足');
    return options.sort((a,b)=>b.score-a.score)[0]||{i:-1,why:'无可用指令'};
  }
  function canFollow(a,i){
    return (a.id==='QiuhuaSSR'&&i===2)||(a.id==='SharkrySR'&&i===3)||(a.id==='VectorSSR'&&i===3)||
      (a.id==='LisbethSSR'&&i===1)||(a.id==='KuroSSR'&&(i===2||i===3))||
      (a.id==='DestroyerSSR'&&i===4);
  }
  window.GFAutoBattle={defaults,preset,decide,canFollow};
})();
