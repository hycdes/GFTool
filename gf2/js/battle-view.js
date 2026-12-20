(function () {
  'use strict';
  const colors=['#137fea','#00947d','#e4761c','#8c59d8','#c23770','#829020','#328dba'];
  const el=['物理','燃烧','冷凝','电导','酸蚀','浊刻','源谐'],ammo=['轻型弹','中型弹','重型弹','霰弹','近战'];
  const esc=x=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const fmt=x=>Number(x).toLocaleString('zh-CN',{maximumFractionDigits:2});
  const name=id=>esc(TDOLL_STAT[id].name),sum=(list,fn)=>list.map(fn).join('');
  const button=(text,op,attrs='')=>`<button type="button" data-op="${op}" ${attrs}>${text}</button>`;
  const option=(x,y,v)=>`<option value="${esc(x)}"${String(x)===String(v)?' selected':''}>${esc(y)}</option>`;
  const toggle=(label,path,v)=>`<label class="gf-check"><input type="checkbox" data-key="${path}"${v?' checked':''}> ${label}</label>`;
  const select=(title,path,options,v)=>`<label>${title}<select data-key="${path}">${sum(options,o=>option(o[0],o[1],v))}</select></label>`;
  const field=(title,path,v,min=-1000,max=10000,step='any',placeholder='')=>`<label>${title}<input type="number" data-key="${path}" min="${min}" max="${max}" step="${step}" value="${esc(v)}" placeholder="${esc(placeholder)}"></label>`;
  const flex=body=>`<div class="gf-flex">${body}</div>`;
  const detail=(key,title,body)=>`<details data-open="${key}"${opened.has(key)?' open':''}><summary>${title}</summary>${body}</details>`;
  const panel=(title,sub,html)=>`<section class="panel"><div class="panel-head"><h3>${title}</h3><span class="panel-sub">${sub}</span></div>${html}</section>`;
  const fields=(obj,prefix,labels)=>sum(Object.entries(labels),([key,title])=>field(title,prefix+'.'+key,obj[key]??0));
  const rules={turns:7,crit:'auto',pool:'add',breakMode:'base',clock:'owner',support:true,near:true,energy:false,bonus:0,elem:0,scratch:false};
  const DEFAULT=72027,portrait=id=>`<img class="gd-face" src="${esc(TDOLL_STAT[id].thumbnail)}" alt="">`;
  const skillIcon=(id,i)=>i<0?'<span class="gd-wait">Ⅱ</span>':`<img class="gd-icon" src="${esc(TDOLL_STAT[id].skills[i]?.icon)}" alt="" onerror="this.style.visibility='hidden'">`;
  const pressed=v=>`aria-pressed="${v?'true':'false'}"`;
  const segments=(path,choices,v)=>`<div class="gd-seg">${sum(choices,([key,text])=>button(text,path+'.'+key,pressed(v===key)))}</div>`;
  function dummy(){return {id:0,name:'自定义木桩',def:500,atk:0,hp:1000000,stability:9,weak:[],resist:{},cover:0,guard:0,limited:false,boss:false,mechanical:false,recover:0};}
  let enemy=dummy(),host,team=[],plan=[],openCell='',opened=new Set(),demo=false,traceRound=1,traceWho='',last=null;
  let editTurn=0,targetOpen=false,query='',undo=null;
  const configs={},presets=[...GFEnemies].sort((a,b)=>Number(b.primary)-Number(a.primary)||b.stageRefs-a.stageRefs);
  function choose(p){
    enemy={...dummy(),limited:enemy.limited};
    if(p)Object.assign(enemy,{id:p.id,name:p.name,level:p.level,hp:p.hp,def:p.def,atk:p.atk,stability:p.stability??0,unknown:p.stability==null,
      weak:p.weakness.slice(),weakSource:p.weaknessSource,property:p.propertyId,min:p.minLevel,max:p.maxLevel,type:p.type,
      mechanical:p.type==='机械型',boss:p.sourceTable==='EnemyParentData',recover:p.id===DEFAULT?2:0});
  }
  choose(GFEnemyAtLevel(DEFAULT,60));
  function matches(query){
    const q=query.toLowerCase().trim();
    const list=[GFEnemyAtLevel(DEFAULT,60),dummy(),...presets.filter(p=>p.id!==DEFAULT)].filter(p=>!q||`${p.name} ${p.id} ${p.id===DEFAULT?'羽中木桩 模拟作战 靶机测定':''}`.toLowerCase().includes(q));
    return sum(list.slice(0,40),p=>button(`<b>${p.id===DEFAULT?'羽中木桩 · 均衡大师':esc(p.name)}</b><small>${p.id?'#'+p.id+' · Lv.'+p.level:'手动填写'}　防 ${fmt(p.def)} · 稳 ${p.stability??'—'}</small>`,'pick.'+p.id,pressed(p.id===enemy.id)))||'<small>未匹配，换个名称或输入敌人 ID</small>';
  }
  function environment(){
    const e=enemy;
    const isBot=e.id===DEFAULT;
    return `<section class="panel gd-enemy"><div class="gd-head"><div><small>敌方目标${isBot?' · 模拟作战 / 火力静默':''}</small><h3>${isBot?'羽中木桩 · 均衡大师':esc(e.name)} ${e.id?`<small>Lv.${e.level}</small>`:''}</h3></div>${button(targetOpen?'收起选择':'更换目标','picker')}</div>`+
      (targetOpen?`<div class="gd-search"><input type="search" id="gf-query" value="${esc(query)}" placeholder="搜索敌人名称或 ID" aria-label="搜索敌人"><div id="gf-target">${matches(query)}</div></div>`:'')+
      `<div class="gd-facts"><span>防御 <b>${fmt(e.def)}</b></span><span>稳态 <b>${e.stability}</b></span><span>${e.recover?e.recover+' 回合回稳':'不回稳'}</span><span title="${esc(e.weak.join('、'))}">${e.weak.length?e.weak.filter(x=>el.includes(x)).length+' 异位 / '+e.weak.filter(x=>ammo.includes(x)).length+' 弹种弱点':'无弱点'}</span></div>`+
      detail('enemy','属性、弱点与抗性',
      flex((e.id?field('等级','level',e.level,e.min,e.max,1)+button('还原预设','reset'):'')+toggle('按血量截断','e.limited',e.limited))+
      (isBot?'<small>靶机测定 80971 · 靶机·均衡大师。默认恢复稳态，生命低于 20% 回满；勾选截断则停用回满。未套用未明关卡参数。</small><br>':'')+
      (e.id?`<small>${esc(e.name)} #${e.id} · ${esc(e.type||'类型未知')} · Property ${e.property} · ${e.weakSource==='WeakMap'?'等级弱点提示':'基础弱点提示'}${e.unknown?' · 稳态缺失，暂按 0，请核准':''} · 抗性未确认，默认不修正</small>`:'')+
      flex(field('防御','e.def',e.def,0,1e9)+field('生命','e.hp',e.hp,1,1e13,1)+field('攻击（仅展示）','e.atk',e.atk,0,1e9)+field('初始稳态','e.stability',e.stability,0,1e5,1)+field('破稳后回满间隔¹','e.recover',e.recover,0,100,1)+field('掩体基础减伤 %','e.cover',e.cover,0,100)+field('掩体内稳态减伤 %','e.guard',e.guard,0,100))+
      '<small>¹ 0 不恢复；填 2 表示第 1 回合破稳，第 3 回合开始回满。两项掩体减伤均为 0 时视为无掩体。</small>'+
      sum([el.slice(1),ammo],(group,i)=>`<div class="gf-weak"><b>${i?'弹种':'异位'}弱点</b>${sum(group,t=>toggle(t,'weak.'+t,e.weak.includes(t)))}</div>`)+
      detail('def','敌方修正与抗性',flex(toggle('首领','e.boss',e.boss)+toggle('大型目标','e.large',e.large)+toggle('原生机械','e.mechanical',e.mechanical)+
        fields(e,'e',{shred:'降防 %',armor:'稳态护甲',vulnerable:'易伤 %',reduce:'通用减伤 %',stableRed:'有稳态时减伤 %',antiCrit:'暴击抵抗 %',antiCd:'暴伤抵抗 %',fixedResist:'固定减伤 %',final:'最终受伤变化 %'})+
        sum(el,k=>field(k+'抗性 %','res.'+k,e.resist[k]||0)))))+
      detail('rules','暴击、支援与全队修正',flex(segments('crit',[['auto','暴击期望'],['yes','必暴'],['no','不暴击']],rules.crit)+
        select('增伤 / 异位 / 受伤','r.pool',[['add','同池加算'],['split','分池相乘']],rules.pool)+
        select('异位破稳当击','r.breakMode',[['base','保留基础掩体'],['ignore','忽略掩体']],rules.breakMode)+
        select('我方增益扣时（待校验）','r.clock',[['owner','持有者行动结束'],['round','大回合结束']],rules.clock)+
        fields(rules,'r',{bonus:'全队增伤 %',elem:'异位增伤 %'})+toggle('行动 / 临机支援','r.support',rules.support)+toggle('队友视为在附近','r.near',rules.near)+toggle('校验导染（实验）','r.energy',rules.energy)+toggle('强制擦伤','r.scratch',rules.scratch)+toggle('仅关闭共键战斗效果','r.noShared',rules.noShared))+
        '<small>自动指令始终检查导染；此开关控制手动指令。初始 3、满值阈值 6 为基础属性表推定，特殊回能未完全还原。冷却 N 暂按跳过后续 N 回合处理。</small>')+'</section>';
  }
  function battleKeys(a){
    const ids=GFBattleEffects.enabled[a.id]||[], picked=a.cfg.keys||[];
    const keys=KEY_STAT.byDoll[a.id]?.fixed||[];
    const shared=sum([...new Set(a.shared||[])],id=>{
      const label=KEY_STAT.byDoll[id]?.shared?.name||id;
      const ok=GFSharedEffects.supported(id);
      return `<span class="gf-badge ${ok&&!rules.noShared?'':'gf-muted'}">${esc(label)} · ${!ok?'仅面板':rules.noShared?'战斗效果关闭':'条件已接入'}</span>`;
    });
    return `<div class="gf-keybox"><strong>共键效果</strong> ${shared||'<small>未佩戴具名共键</small>'}<br>
      ${GFFireTeam.ids.includes(a.id)?fireKeys(a):''}
      <strong>固键 · ${picked.length} 已选</strong>　<small>${ids.length?'仅列出已实现的输出或资源效果；按实际佩戴选择，不自动检查装配限制。':'该人形暂无已接入的固键。'}</small>
      <div class="gf-picks">${sum(ids,i=>{
        const item=keys.find(k=>k.id.endsWith('_'+i));if(!item)return '';
        const desc=KEY_DESC_STAT[item.id];
        const text=(desc?.text||item.text||'').replace(/<[^>]*>/g,'').replace(/\{(\d+)\}/g,(_,n)=>TERM_STAT[desc?.refs[n]?.join(':')]?.name||'〔词条〕');
        return `<div>${toggle(i+' · '+esc(item.name),'key.'+a.id+'.'+i,picked.includes(i))}<small>${esc(text)}</small></div>`;
      })}</div></div>`;
  }
  function fireKeys(a){
    const c=a.cfg,k='c.'+a.id;
    const leap=KEY_STAT.byDoll[a.id].leap;
    return flex(toggle(esc(leap?.name||'跃键'),k+'.leap',c.leap)+
      (a.id==='QiongjiuSSR'?toggle('二跃 · 峰位突破',k+'.leap2',c.leap2)+(c.leap2?toggle('关闭协击号声对照',k+'.noSignal',c.noSignal):''):'')+
      (a.id==='LoreleySSR'?field('召唤攻击继承 %',k+'.inherit',c.inherit??100,0,500)+toggle('六椎脉冲充能额外 +1',k+'.botCharge',c.botCharge)+select('共生蝶舞对象',k+'.partner',[['','首名其他队友'],...team.filter(t=>t.id!==a.id).map(t=>[t.id,TDOLL_STAT[t.id].name])],c.partner||''):'')+
      (a.id==='PeriSSR'?toggle('不打投资追加普攻',k+'.noInvest',c.noInvest)+field('覆盖初始生命',k+'.hp',c.hp??'',1,1e8,'any',fmt(a.stats.hp)):'')+
      (a.id==='QiuhuaSSR'?field('默认目标距离',k+'.distance',c.distance??4,1,30,1)+toggle('2 格内无队友',k+'.isolated',c.isolated)+toggle('焦痕不暴击对照',k+'.noScorchCrit',c.noScorchCrit):''));
  }
  function fireBox(){
    const members=team.filter(a=>GFFireTeam.ids.includes(a.id));
    if(members.length<2)return '';
    return `<section class="panel gd-fire">${detail('fireSettings','火队配置 · '+members.length+' 人　固键 / 跃键 / 验证口径',
      '<small>模板预选输出固键与一跃，琼玖二跃另开。沿用当前人形椎体与装备，可展开各人调整。</small>'+
      flex(toggle('维克托增加燃烧支援次数','r.fireAssist',rules.fireAssist!==false)+toggle('专武条件效果','r.fireWeapons',rules.fireWeapons!==false))+
      sum(members,a=>detail('fk'+a.id,`${portrait(a.id)} ${name(a.id)}　${a.vert} 椎 · ${a.cfg.leap2?'二跃':a.cfg.leap?'一跃':'未跃'} · 固键 ${(a.cfg.keys||[]).join('/')||'无'}`,battleKeys(a)))+
      '<small>专武开关仅控制五把专武的条件句，不影响基础面板和常驻首句。实际站位、冷却口径与自动预设仍需对照。</small>')}</section>`;
  }
  function fireTable(z){
    if(!team.some(a=>['PeriSSR','LoreleySSR','QiuhuaSSR'].includes(a.id)))return '';
    return `<section class="gd-fire-stats"><div class="gd-head"><h3>火队核对表</h3><small>点回合看对应指令</small></div>
      <div class="gf-scroll"><table><thead><tr><th>回合</th><th>琼玖<br>行动 / 协击</th><th>维克托<br>临机</th><th>罗蕾莱<br>脉冲 · 灼炎</th><th>佩莉<br>强化击</th><th>秋桦<br>临机</th><th>焦痕<br>引爆层数</th></tr></thead><tbody>`+
      sum(z.rounds,({turn,fire:f})=>`<tr><td>${button('R'+turn,'verify.'+turn)}</td><td>${f.q} / ${f.signal}</td><td>${f.vector}</td><td>${f.pulse} · ${f.charge}/35${f.embers?' <b>余烬</b>':''}</td><td>${f.enhanced}</td><td>${f.qiuhua}</td><td>${f.blasts.join(' → ')||'—'}</td></tr>`)+
      '</tbody></table></div><small>灼炎为轮末剩余值；焦痕按发生顺序列出制胜引爆与敌方行动结束结算。强化击按实际攻击段数统计。</small>'+
      detail('fireNotes','交互规则与待实测项',`<ul>
      <li>琼玖：精准攻击触发行动支援，三椎后支援施加溢火；一跃改为燃烧，可受维克托加次。二跃另计协击号声，静默靶机无伏击、反击。</li>
      <li>维克托：火上浇油、焚化、过热自燃与报丧轻语分开结算。溢火每次施加可触发维克托固键 6 和秋桦临机，支援不能递归触发琼玖行动支援。</li>
      <li>罗蕾莱：巡猎者出生 +8 / +12，脉冲每次共享 +3，不按人数相乘。35 点清空并赋予炽火余烬。二椎后追加行动再次结算行动结束。召唤物继承比例、六椎额外充能待实测。</li>
      <li>佩莉：行动开始投资减半向下保留，主动或制胜后每 3 层（一椎起 2 层）打一次强化普攻，一跃双击。每击按初始最大生命 × 层数 × 12%，再套攻击与防御系数，非固定伤害。</li>
      <li>秋桦：火伤叠焦痕，固定伤害不叠。挂标从零计数，六椎每次 +2、每层 10%；制胜引爆保层，敌行动结束结算后重置。是否暴击与额外引爆再叠层需实测。</li>
      </ul><small>依据：站内各椎技能及位键、离线 BattleSkillData 10530111 / 106908014，CalculateData 10530801 / 104800032，BattleEnergyData 5。默认均在射程内，未模拟实际站位、随机增益、完整敌方行为。</small>`)+`</section>`;
  }
  function inspector(a){
    const d=TDOLL_STAT[a.id],c=a.cfg,k='c.'+a.id,w=GFBattle.weapon(a.gun,c.rank);
    const sk=a.skills;
    const grade=GFAutoBattle.preset(a.id,a.vert);
    return detail(a.id,`${name(a.id)} · ${a.vert} 椎　攻 ${fmt(a.stats.atk)}　暴 ${fmt(a.stats.crit)}%　暴伤 ${fmt(a.stats.critDmg)}%`,
      battleKeys(a)+detail('tune'+a.id,'面板覆盖与战斗修正',flex(sum([['atk','攻击'],['def','防御'],['crit','暴击 %'],['critDmg','暴伤 %']],([key,t])=>field('覆盖'+t,k+'.'+key,c[key]??'',0,1e8,'any',fmt(a.stats[key])))+
      fields(c,k,{attack:'战斗攻击 %',pierce:'无视防御 %',bonus:'通用增伤 %',single:'精准增伤 %',area:'范围增伤 %',elem:'异位增伤 %',out:'回合外增伤 %',broken:'破稳后增伤 %',fixed:'固定增伤 %',stab:'额外稳态伤害',coverIgnore:'无视掩体减伤 %',guardIgnore:'无视稳态减伤 %'})+
      field('初始导染',k+'.energy',c.energy,0,100,1)+field('每回合回复',k+'.regen',c.regen,0,100,1)+field('满导染阈值',k+'.cap',c.cap,1,100,1)+
      (GFBattle.support(sk[4])||['VectorSSR','SharkrySR','CheetaSR','QiuhuaSSR'].includes(a.id)?toggle('禁用此人支援',k+'.noAssist',c.noAssist):'')+
      (a.gun?.effects?.length?field(esc(a.gun.name)+' · 效果等级',k+'.rank',c.rank,1,a.gun.effects.length,1):''))+
      '<small>留空沿用面板。覆盖值会替代含阵列的面板，再叠加战斗修正与拟态。</small>')+
      detail('skills'+a.id,'技能、武器与自动依据',`<small>${grade?'行为树引用：'+esc(grade.bt)+'，无分支正文。':'当前离线表无该人形的行为树引用，采用站内技能。'}</small>`+
      (w.text?`<p>武器计入：${esc([w.applied,rules.fireWeapons!==false&&GFFireTeam.weaponLabel(a.gun?.id)].filter(Boolean).join(' · ')||'无已识别常驻句')}。<br><small>${esc(w.text)}</small></p>`:'')+
      sum(sk,(s,i)=>`<div class="gf-skill">${skillIcon(a.id,i)} <b>${esc(s.name)} Lv.${s.level}</b>　${i===4?(GFBattle.support(s)?'支援已接入':'被动 · 部分或未计'): `${s.pct?s.pct+'%'+(s.extra.length?' + '+s.extra.join('+')+'%':''):s.fixedPct?'固定':'—'} · ${s.aoe?'范围':'精准'}${s.element} ${s.ammo} · 稳伤 ${s.stab} · CD ${s.cd} · 耗 ${s.cost} · ${esc(s.source)} ${s.row?'#'+s.row:''}`}<br><small>${esc(s.description)}</small></div>`)));
  }
  const fresh=id=>({id,auto:true,actions:[],bonus:0,raw:'',manual:null,target:'',fullHeal:false,move:0,distance:0});
  function sync(){
    for(let t=0;t<Math.max(rules.turns,plan.length);t++){
      const row=(plan[t]||[]).filter(s=>team.some(a=>a.id===s.id));
      for(const s of row)if(s.target&&!team.some(a=>a.id===s.target))s.target='';
      for(const a of team)if(!row.some(s=>s.id===a.id))row.push(fresh(a.id));
      plan[t]=row;
    }
    editTurn=Math.min(editTurn,rules.turns-1);
  }
  const decisions=(t,id)=>last?.executed[t]?.find(s=>s.id===id);
  function skillBar(a,selected,key,extra=false){
    const choices=a.id==='DestroyerSSR'?[0,1,2,3,4,-1]:[0,1,2,3,-1];
    return `<div class="gd-deck" role="group" aria-label="${name(a.id)}${extra?'追加':'主行动'}">`+sum(choices,i=>{
      const s=a.skills[i],title=s?.name||(extra?'不追加':'待机');
      const hint=s?`${['普攻','主动 1','主动 2','制胜','犬牙'][i]} · ${s.element} · ${s.pct?s.pct+'%':'状态 / 条件'} · 冷却 ${s.cd} · 导染 ${s.cost}\n${s.description}`:title;
      return button(`${skillIcon(a.id,i)}<span>${esc(title)}</span>`,`${extra?'extra':'skill'}.${key}.${i}`,`${pressed(i===selected)} title="${esc(hint)}" aria-label="${name(a.id)} · ${esc(title)}"`);
    })+'</div>';
  }
  function cell(s,t,i){
    const j=team.findIndex(a=>a.id===s.id),a=team[j],key=t+'.'+i;
    const picked=decisions(t,s.id),cmds=picked?.actions||s.actions,selected=cmds[0],skill=a.skills[selected];
    const skipped=last.events.find(e=>e.turn===t+1&&e.id===a.id&&e.kind==='跳过');
    const targetable=['SuomiSSR','KseniaSR'].includes(a.id)&&cmds.includes(2);
    const extras=(targetable?select('技能 2 友方目标','target.'+key,[['','未指定'],...team.filter(v=>v!==a||a.id!=='SuomiSSR').map(v=>[v.id,TDOLL_STAT[v.id].name])],s.target):'')+
      (targetable&&a.id==='KseniaSR'?toggle('治疗后满血','heal.'+key,s.fullHeal):'')+
      (a.id==='VepleySSR'?field('移动格数','move.'+key,s.move,0,100,1):'')+
      (['NagantSR','QiuhuaSSR'].includes(a.id)?field('目标距离（0 默认）','distance.'+key,s.distance,0,100,1):'');
    return `<article class="gd-unit" style="--tone:${colors[j]}"><div class="gd-head"><div class="gd-member"><span>${i+1}</span>${portrait(a.id)}<b>${name(a.id)}</b><small>${a.vert}椎</small></div><div class="gd-rowops">`+
      button(s.auto?'自动':'手动 · 恢复','auto.'+key,`title="恢复本格自动选择" ${pressed(s.auto)}`)+button('↑','left.'+key,`title="提前行动" ${i?'':'disabled'}`)+button('↓','right.'+key,`title="延后行动" ${i===team.length-1?'disabled':''}`)+button(openCell===key?'收起':'调整','open.'+key)+'</div></div>'+
      skillBar(a,selected,key)+`<div class="gd-why ${skipped?'gd-error':''}">${skipped?esc(skipped.reason):!picked?'目标已击破 · 未行动':`${skill?esc([skill.element,skill.pct?skill.pct+'%':skill.fixedPct?'固定':'状态',skill.cd?'冷却 '+skill.cd:'',skill.cost?'耗 '+skill.cost:''].filter(Boolean).join(' · ')):'待机'}　${esc(picked.reasons[0])}`}${cmds.length>1?` <b>＋ ${esc(a.skills[cmds[1]]?.name)}</b>`:''}</div>`+
      (openCell===key?`<div class="gd-more"><small>追加指令 · 点选后本格改为手动</small>${skillBar(a,cmds[1]??-1,key,true)}${flex(extras+`<label>主行动倍率 %<input class="gd-raw" data-key="raw.${key}" value="${esc(s.raw)}" placeholder="如 80+60"></label>`+field('本次增伤 %','bonus.'+key,s.bonus))}${button('此人后续沿用本次指令','fill.'+key,'title="写入为手动指令，仍受冷却约束"')}</div>`:'')+'</article>';
  }
  function timeline(){
    const t=editTurn,rows=plan.slice(0,rules.turns),locks=rows.flat().filter(s=>!s.auto).length;
    return `<section class="panel gd-plan"><div class="gd-head"><h3>行动编排</h3><div class="gd-counter">${button('−','less','aria-label="减少回合"')}<label><input aria-label="回合数" type="number" min="1" max="100" step="1" value="${rules.turns}" data-key="r.turns"> 回合</label>${button('+','more','aria-label="增加回合"')}</div></div>`+
      `<div class="gd-plan-tools"><span>${locks?'手动 '+locks+' 格 · 其余自动':'自动推演'}</span>${button('全部自动','rotate')}${button('全部普攻','basic')}${undo?button('撤销','undo'):''}${button('统计 ↓','jump','class="gd-mobile"')}</div>`+
      `<div class="gd-turns" id="gf-timeline">${sum(rows,(row,k)=>button('R'+(k+1)+(row.some(s=>!s.auto)?' •':''),'turn.'+k,pressed(t===k)))}</div>`+
      `<div class="gd-head"><small>↑↓ 只改本回合${rows[t].some((s,i)=>s.id!==team[i].id)?' · 已单独换序':''}</small>${button('跟随队列','defaults.'+t)}${t+1<rows.length?button('沿用至末回合','order.'+t):''}</div>`+
      sum(rows[t],(s,i)=>cell(s,t,i))+detail('autoInfo','自动推演依据 · 非原版 AI','<small>按入队顺序行动。在每次出手前检查当前椎体技能、冷却、导染、弱点和稳态；部分人形优先铺地格或开支援，再比较可用输出技能，必要时普攻。仅在 ID 完全匹配时参考 AiConfigData 中稳定的常数或单目标评分。离线 GunGradeData 只有行为树路径，无实际判断分支；未模拟移动、选敌与全部再动。手动指定会替代该格的自动追加。</small>')+'</section>';
  }
  function eventRow(x){
    const formula=x.base!=null?`${x.aoe?'范围':'精准'}${x.element} · 攻 ${fmt(x.atk)} / 防 ${fmt(x.def)} → 基础 ${x.base} × ${fmt(x.pct)}% × 增减 ${fmt(x.mod)} × 弱点 ${fmt(1+x.weak/10)} × 掩体 ${fmt(x.guard)}。非暴 ${x.normal} / 暴击 ${x.critical}（${fmt(100*x.chance)}%） · 稳态 ${x.before} → ${x.after}`:x.basis!=null?'固定伤害基数 '+fmt(x.basis):'';
    return `<details class="gd-event"><summary><em>${esc(x.kind)}</em> ${esc(x.name)} · ${esc(x.label)} ${x.broke?' · 破稳':''}<b>${fmt(x.amount)}</b></summary><small>${x.hpBase?'初始生命 '+fmt(x.hpBase)+' × 攻 / (攻 + 防) · ':''}${esc(x.reason||formula)} ${x.overflow?' · 暴击溢出转暴伤 +'+fmt(x.overflow)+'%':''}${x.energy?' · 导染 '+esc(x.energy):''}${x.raw>x.amount?' · 溢出 '+fmt(x.raw-x.amount):''}</small>${x.effects?.length?`<p>${esc(x.effects.join('、'))}</p>`:''}</details>`;
  }
  function recordBody(z,turn){
    const moves=z.commands.filter(c=>c.turn===turn),r=z.rounds[turn-1],used=new Set();
    const block=(title,reason,events)=>{
      const amount=events.reduce((v,x)=>v+x.amount,0),support=events.filter(x=>x.kind==='支援').length;
      return `<details class="gd-action"><summary><span>${title}</span><b>${fmt(amount)}</b></summary><small>${esc(reason)}${support?' · 触发支援 '+support+' 次':''}</small>${sum(events,eventRow)}</details>`;
    };
    const lines=sum(moves,c=>{
      const events=z.events.slice(c.start,c.end);events.forEach(x=>used.add(x));
      const label=TDOLL_STAT[c.id].skills[c.idx]?.name||'待机';
      const title=`${portrait(c.id)} ${name(c.id)} ${skillIcon(c.id,c.idx)} ${esc(label)} <em>${c.skip?'跳过':c.auto?'自动':'手动'}</em>${events.some(x=>x.broke)?'<em>破稳</em>':''}`;
      return block(title,c.skip||c.reason,events);
    });
    const rest=z.events.filter(x=>x.turn===turn&&!used.has(x));
    return `<small>按出手顺序 · 含该指令触发的队友伤害 · 稳态 ${r.start} → ${r.end}</small>`+lines+
      (rest.length?block('阶段结算','回合末、地格、持续伤害等',rest):'')+
      `<div class="gd-record-footer">${button('编辑这一回合','edit.'+(turn-1))}${button('查看状态变化','trace.'+(turn-1))}</div>`;
  }
  function records(z){
    const byTurn=z.rounds.map(()=>[]);z.commands.forEach(c=>byTurn[c.turn-1].push(c));
    return '<div class="gd-records"><div class="gd-head"><h3>行动记录</h3><small>点回合 → 展开指令 → 查看逐击</small></div>'+sum(z.rounds,r=>{
      const tags=byTurn[r.turn-1].map(c=>`<span class="gd-mini" title="${name(c.id)} · ${esc(TDOLL_STAT[c.id].skills[c.idx]?.name||'待机')}">${skillIcon(c.id,c.idx)}</span>`).join('');
      const open=opened.has('round'+r.turn);
      return `<details data-open="round${r.turn}" data-round="${r.turn}"${open?' open':''}><summary><strong>R${r.turn}</strong><span class="gd-icons">${tags}</span><b>${fmt(r.total)}</b></summary><div class="gd-round-body">${open?recordBody(z,r.turn):''}</div></details>`;
    })+'</div>';
  }
  function openRound(turn){
    const node=host.querySelector(`[data-round="${turn}"]`);if(!node)return;
    host.querySelectorAll('[data-round][open]').forEach(el=>{if(el!==node)el.open=false;});
    node.open=true;opened.add('round'+turn);
    node.querySelector('.gd-round-body').innerHTML=recordBody(last,turn);
    node.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  function trace(z){
    traceRound=Math.min(Math.max(1,traceRound),z.rounds.length);
    if(!team.some(a=>a.id===traceWho))traceWho='';
    const actor=traceWho?TDOLL_STAT[traceWho].name:'';
    const round=z.rounds[traceRound-1];
    const rows=[...z.history,...z.events].filter(x=>x.turn===traceRound&&(!actor||x.name===actor||x.target===actor||x.source===actor)).sort((a,b)=>a.seq-b.seq);
    return flex(select('回合','traceRound',z.rounds.map(r=>[r.turn,'R'+r.turn+' · '+fmt(r.total)]),traceRound)+
      select('参与者','traceWho',[['','全队及敌方'],...team.map(a=>[a.id,TDOLL_STAT[a.id].name])],traceWho)+
      button('上一回合','prev',traceRound===1?'disabled':'')+button('下一回合','next',traceRound===z.rounds.length?'disabled':''))+
      `<small>稳态 ${round.start} → ${round.end}　·　${round.hp===0?'目标已击破':'回合结束后目标保留：'+esc(round.states.join('、')||'无')}</small>`+
      `<div class="gf-trace">${sum(rows,x=>x.action?
        `<div><span>#${x.seq}</span><em>${esc(x.action)}</em><div>${esc(x.source)} → ${esc(x.target)}　<strong>${esc(x.name)}</strong><small>${esc(x.phase)}${x.info?' · '+esc(x.info):''}</small></div></div>`:
        `<div class="gf-strike"><span>#${x.seq}</span><em>${esc(x.kind)}</em><div><strong>${esc(x.name)} · ${esc(x.label)}</strong>　<b>${fmt(x.amount)}</b>${x.broke?'　破稳':''}<small>${esc(x.reason||'')}${x.base!=null?`攻 ${fmt(x.atk)} / 防 ${fmt(x.def)} · ${x.element} ${fmt(x.pct)}% · 通用 ${fmt(x.common)}% / 异位 ${fmt(x.elem)}% / 受伤 ${fmt(x.taken)}% · 稳态 ${x.before} → ${x.after}`:''}${x.energy?' · 导染 '+esc(x.energy):''}</small>${x.effects?.length?`<small>命中时状态：${esc(x.effects.join('、'))}</small>`:''}</div></div>`
      )||'<small>本回合无对应事件。</small>'}</div>`;
  }
  function results(z){
    const skipped=z.events.filter(x=>x.kind==='跳过'),peak=z.rounds.reduce((a,b)=>a.total>b.total?a:b);
    const pct=x=>z.total?100*x/z.total:0;
    const share=sum(team,(a,j)=>{
      const value=z.totals[a.id],p=pct(value);
      return detail('share'+a.id,`<span class="gf-share"><strong style="color:${colors[j]}">${portrait(a.id)} ${name(a.id)}</strong><span><i style="background:${colors[j]};width:${p}%"></i></span><b>${fmt(value)}</b> ${p.toFixed(1)}%</span>`,
        sum(Object.entries(z.bySkill[a.id]).sort((x,y)=>y[1]-x[1]),([k,v])=>`<div class="gd-head"><small>${esc(k)}</small><b>${fmt(v)}</b></div>`)||'无已结算伤害');
    });
    return `<div id="gf-stats">${panel('伤害统计',`${esc(enemy.name)} · ${rules.crit==='auto'?'暴击期望':rules.crit==='yes'?'必暴':'不暴击'} · 估算`,
      `<div class="gf-kpis"><span>全队总伤害<b>${fmt(z.total)}</b></span><span>回合均伤<b>${fmt(z.total/z.rounds.length)}</b></span><span>峰值 · R${peak.turn}<b>${fmt(peak.total)}</b></span><span>${enemy.limited?'目标剩余生命':'推演回合'}<b>${z.death?'R'+z.death+' 击破':enemy.limited?fmt(z.remaining):z.rounds.length}</b></span></div>`+
      (skipped.length?detail('skips',`${skipped.length} 次行动跳过 · 查看原因`,sum(skipped,x=>`<div>R${x.turn} ${esc(x.name)} ${esc(x.reason)}</div>`)):'')+
      GFBattleChart.html(z,team,z.executed,colors)+
      '<b>人形贡献</b>　<small>展开查看技能分布</small>'+share+
      flex(sum(Object.entries(z.types),([k,v])=>`<span>${k} <b>${pct(v).toFixed(1)}%</b></span>`))+
      fireTable(z)+records(z)+detail('trace','状态与触发时间线 · '+z.history.length+' 次变化',`<div id="gf-trace-body">${opened.has('trace')?trace(z):''}</div>`)+
      detail('rounds','各回合数据',`<div class="gf-scroll"><table><thead><tr><th>回合</th>${sum(team,a=>`<th>${name(a.id)}</th>`)}<th>当回合</th><th>累计</th><th>稳态</th></tr></thead><tbody>`+sum(z.rounds,v=>`<tr><td>R${v.turn}</td>${sum(team,a=>`<td>${fmt(v.parts[a.id])}</td>`)}<td>${fmt(v.total)}</td><td>${fmt(v.cumulative)}</td><td>${v.start} → ${v.end}</td></tr>`)+`</tbody></table></div>`)+
      `<small>自动推演非原版 AI · ${rules.energy?'全部指令校验导染':'手动指令不限制导染'} · 仅计已接入效果</small>`+
      detail('sources','本次假设、未计项与来源',`<ul>${sum(z.notes,v=>`<li>${esc(v)}</li>`)}</ul>
      <p>仅计算一个目标，默认不限制血量；有限生命按每击期望值扣减，到零即停，并非随机击杀分布。不模拟敌人攻击、走位、死亡换目标。支援默认都在射程，按每次主动行动至多触发各一次，不能递归。</p>
      <p>技能按当前椎体匹配 BattleSkillData / BattleSkillDisplayData 和站内技能文本。默认只算首个明确攻击段，条件、召唤、再动、固跃键、武器特质与烙印、敌人被动仍未完整计入。手填倍率仍触发技能规则。</p>
      <p>时序假设：我方普通增益在${rules.clock==='round'?'大回合结束':'持有者行动结束（含待机）'}时扣一次，追加指令和支援不单独扣时。地格按大回合计时，后放覆盖先放，视为目标始终留在格内。敌方依次结算行动开始、结束、状态到期和地格。易伤、降防、攻击提升各取同类最高，同值刷新来源；溢火每次施加计一次，后续伤害归最后施加者。时间线列的是命中时持有的状态，并非每项都对本击增伤。</p>
      <p>行动支援每次主动指令最多各一次；临机支援另按溢火次数触发，不递归触发行动支援。琼玖支援增幅按先入先出，追袭夺势的五椎效果按开技能后持续解锁处理。导染、护盾消耗和状态时长等仍需实机校准。</p>
      <p>基础 = ⌈攻击² ÷ (攻击 + 有效防御)⌉，降防与穿透加算；伤害 = 基础 × 倍率 × 增减区 × 弱点 × 掩体 × 暴击。非暴、暴击分别向上取整后加权。固定伤害只套固定增减区。具体取整、增伤分区和冷却时点尚待实战验证。</p>
      <p>离线中文表 80475 / 80476 / 80642 / 80708 / 80789：每类弱点 +10% 伤害与 2 点固定稳伤，先结算稳态；普通破稳影响下一击；范围只计基础掩体。80496 另有异位破稳不受掩体保护的说法，可切换。基础公式与同池假设参考 <a href="https://bbs.nga.cn/read.php?tid=39426144" target="_blank" rel="noopener noreferrer">NGA 实测（2024）</a>，非客户端源码结论。</p>`))}</div>`;
  }
  function render(){
    const left=host.querySelector('#gf-settings'),right=host.querySelector('#gf-output');
    const scroll=host.querySelector('#gf-timeline'),x=scroll?.scrollLeft||0;
    const active=document.activeElement?.dataset?.key;
    sync();
    const e={...enemy,inCover:enemy.cover>0||enemy.guard>0};
    last=team.length?GFBattle.run({team,plan:plan.slice(0,rules.turns),enemy:e,rules}):null;
    const settings=environment()+(last?fireBox()+timeline()+'<section class="panel">'+detail('build','固键、技能与面板修正',sum(team,inspector))+'</section>':'');
    const output=last?results(last):'<section class="panel gd-blank"><div>↗</div><h3>选择人形，即可查看伤害走势</h3><p>琼玖 → 维克托 → 罗蕾莱 → 佩莉 → 秋桦</p><button class="btn-primary" onclick="DMG.fireTeam()">载入五人火队</button><button data-op="legacy" onclick="DMG.example(true)">原四人示例</button></section>';
    if(left&&right){left.innerHTML=settings;right.innerHTML=output;}else host.innerHTML=settings+output;
    if(last)GFBattleChart.bind(host,last,team,last.executed,colors,openRound);
    const next=host.querySelector('#gf-timeline');
    if(next){next.scrollLeft=x;const btn=next.children[editTurn];if(btn&&(btn.offsetLeft<x||btn.offsetLeft+btn.offsetWidth>x+next.clientWidth))next.scrollLeft=btn.offsetLeft-next.clientWidth/2;}
    if(active)host.querySelector(`[data-key="${active}"]`)?.focus({preventScroll:true});
  }
  function pin(s,t){
    if(s.auto){s.actions=decisions(t,s.id)?.actions.slice()||[0];s.auto=false;}
  }
  function save(){undo=JSON.parse(JSON.stringify(plan));}
  function change(ev){
    const t=ev.target,key=t.dataset.key;if(!key)return;
    let v=t.type==='checkbox'?t.checked:t.value;
    if(t.type==='number'){
      if(v===''&&!/^c\.\w+\.(atk|crit|critDmg|def)$/.test(key)){render();return;}
      if(v!=='')v=Math.max(+t.min,Math.min(+t.max,t.step==='1'?Math.trunc(+v):+v));
    }
    const [p,i,j]=key.split('.');
    if(p==='traceRound'||p==='traceWho'){
      if(p==='traceRound')traceRound=+v;else traceWho=v;
      host.querySelector('#gf-trace-body').innerHTML=trace(last);return;
    }
    if(p==='key'){
      const prev=configs[i].keys||[];configs[i].keys=v?[...new Set([...prev,+j])]:prev.filter(x=>x!==+j);
    }
    else if(p==='pick')choose(GFEnemies.find(a=>a.id===+v));
    else if(p==='level'){const data=GFEnemyAtLevel(enemy.id,+v);if(data)choose(data);}
    else if(p==='weak')enemy.weak=v?[...enemy.weak,i]:enemy.weak.filter(a=>a!==i);
    else if(p==='res')enemy.resist[i]=v;
    else if(p==='c'){
      configs[i][j]=v;
      if(j==='leap2'&&v)configs[i].leap=true;
      if(j==='leap'&&!v)configs[i].leap2=false;
    }
    else if(p==='e')enemy[i]=v;
    else if(p==='r')rules[i]=v;
    else {
      const s=plan[i][j];
      if(p!=='raw')pin(s,+i);
      if(p==='step'){s.actions[0]=+v;s.manual=null;s.raw='';}
      if(p==='extra')s.actions=+v<0?[s.actions[0]]:[s.actions[0],+v];
      if(p==='bonus')s.bonus=v;
      if(p==='target')s.target=v;
      if(p==='heal')s.fullHeal=v;
      if(p==='move'||p==='distance')s[p]=v;
      if(p==='raw'){
        const text=v.trim();
        if(text&&(!/^\d+(?:\.\d+)?(?:\+\d+(?:\.\d+)?){0,15}$/.test(text)||text.split('+').some(x=>+x>10000))){t.setCustomValidity('每段填 0–10000，以 + 分隔，最多 16 段');t.reportValidity();t.value=s.raw;return;}
        pin(s,+i);s.raw=text;s.manual=text?text.split('+').map(Number):null;
      }
    }
    render();
  }
  function click(ev){
    const op=ev.target.closest('[data-op]')?.dataset.op;if(!op)return;
    const [cmd,y,x,arg]=op.split('.'),i=+x,t=+y,row=plan[t];
    if(cmd==='verify'){openRound(t);return;}
    if(cmd==='picker'){targetOpen=!targetOpen;query='';render();host.querySelector('#gf-query')?.focus({preventScroll:true});return;}
    if(cmd==='pick'){choose(GFEnemies.find(a=>a.id===t));query='';targetOpen=false;}
    if(cmd==='crit')rules.crit=y;
    if(cmd==='turn'){editTurn=t;openCell='';}
    if(cmd==='edit'){editTurn=t;openCell='';render();host.querySelector('.gd-plan')?.scrollIntoView({block:'start'});return;}
    if(cmd==='more'||cmd==='less')rules.turns=Math.min(100,Math.max(1,rules.turns+(cmd==='more'?1:-1)));
    if(cmd==='undo'&&undo){plan=undo;undo=null;openCell='';}
    if(['skill','extra','auto','order','basic','rotate','fill','left','right','defaults'].includes(cmd))save();
    if(cmd==='defaults'){plan[t]=team.map(a=>row.find(s=>s.id===a.id));openCell='';}
    if(cmd==='skill'){const s=row[i];if(s.auto)s.actions=[];s.auto=false;s.actions[0]=+arg;s.raw='';s.manual=null;}
    if(cmd==='extra'){const s=row[i];pin(s,t);s.actions=+arg<0?[s.actions[0]]:[s.actions[0],+arg];}
    if(cmd==='auto')Object.assign(row[i],fresh(row[i].id));
    if(['trace','prev','next'].includes(cmd)){
      if(cmd==='trace'){traceRound=t+1;traceWho='';}else traceRound+=cmd==='next'?1:-1;
      const box=host.querySelector('#gf-trace-body');box.parentElement.open=true;box.innerHTML=trace(last);
      if(cmd==='trace')box.parentElement.scrollIntoView({block:'start'});return;
    }
    if(cmd==='jump'){host.querySelector('#gf-stats').scrollIntoView({behavior:'smooth'});return;}
    if(cmd==='reset')choose(GFEnemyAtLevel(enemy.id,enemy.level));
    if(cmd==='basic'||cmd==='rotate'){
      for(const r of plan)for(const s of r)Object.assign(s,fresh(s.id),cmd==='basic'?{actions:[0],auto:false}:{});
      openCell='';
    }
    if(cmd==='open')openCell=openCell===y+'.'+x?'':y+'.'+x;
    if(cmd==='order')for(let k=t+1;k<rules.turns;k++)plan[k]=row.map(s=>plan[k].find(a=>a.id===s.id));
    if(cmd==='fill')for(let k=t+1;k<rules.turns;k++){const s=row[i];pin(s,t);Object.assign(plan[k].find(a=>a.id===s.id),s,{actions:s.actions.slice(),manual:s.manual});}
    if(cmd==='left'||cmd==='right'){const j=cmd==='left'?i-1:i+1;[row[i],row[j]]=[row[j],row[i]];openCell='';}
    render();
  }
  function mount(root,members){
    if(root!==host){host=root;host.addEventListener('toggle',ev=>{
      const node=ev.target,k=node.dataset.open;if(!k||!node.isConnected)return;
      if(!node.open){opened.delete(k);return;}
      opened.add(k);
      if(node.dataset.round){const box=node.querySelector('.gd-round-body');if(!box.children.length)box.innerHTML=recordBody(last,+node.dataset.round);}
      if(k==='trace')node.querySelector('#gf-trace-body').innerHTML=trace(last);
    },true);}
    const old=team.map(m=>m.id),ids=members.map(m=>m.id);
    if(old.join()!==ids.join()){
      undo=null;openCell='';
      // Apply the roster order to all inherited rounds; local order overrides
      // remain independent. Keep manual skill selections attached to doll IDs.
      const removed=old.filter(id=>!ids.includes(id)),added=ids.filter(id=>!old.includes(id));
      const replacing=removed.length===1&&added.length===1;
      plan=plan.map(row=>{
        const local=row.map(s=>s.id).join()!==old.join();
        const order=local?row.map(s=>replacing&&s.id===removed[0]?added[0]:s.id).filter(id=>ids.includes(id)):ids;
        return order.map(id=>row.find(s=>s.id===id)||fresh(id));
      });
    }
    team=members.map(m=>({...m,cfg:configs[m.id]||=GFAutoBattle.defaults(m.id),skills:[0,1,2,3,4].map(i=>GFBattle.skill(TDOLL_STAT[m.id],i,m.vert))}));
    if(demo){
      sync();
      if(demo==='fire'){
        configs.SharkrySR.keys=[2,3,4];configs.VectorSSR.keys=[6];
        traceRound=1;traceWho='';
      }
      demo=false;
    }
    host.onchange=change;host.onclick=click;
    host.oninput=ev=>{const t=ev.target;t.setCustomValidity?.('');if(t.id==='gf-query'){query=t.value;host.querySelector('#gf-target').innerHTML=matches(query);}};
    host.onkeydown=ev=>{if(ev.target.id==='gf-query'&&ev.key==='Enter')host.querySelector('#gf-target button')?.click();if(ev.key==='Escape'&&targetOpen){targetOpen=false;render();}};
    render();
  }
  function fireTeam(){
    plan=[];editTurn=0;rules.turns=7;openCell='';demo=false;undo=null;traceRound=1;traceWho='';
    for(const id of GFFireTeam.ids)configs[id]={...GFAutoBattle.defaults(id),keys:GFFireTeam.fixed[id].slice(),leap:true};
    rules.support=true;rules.noShared=false;rules.fireWeapons=true;rules.fireAssist=true;
  }
  window.GFBattleView={mount,fireTeam,example(fire){plan=[];editTurn=0;rules.turns=7;demo=fire?'fire':'classic';}};
})();
