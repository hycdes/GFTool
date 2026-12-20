// One instance per simulation. Effect keys denote mutually exclusive families,
// not text IDs: e.g. both levels of 易伤 belong to the same family.
(function () {
  'use strict';
  function create(defaultClock='owner') {
    const statuses=new Map(), listeners=new Map(), counters=new Map(), history=[];
    let turn=0, seq=0, depth=0, phase='入场', owner=null;
    const stamp=()=>++seq;
    function on(event,fn,priority=0){
      if(!listeners.has(event))listeners.set(event,[]);
      const list=listeners.get(event);
      list.push({fn,priority});list.sort((a,b)=>a.priority-b.priority);
    }
    function fire(event,data={},stage=event){
      if(depth>=24)throw Error('战斗事件递归超过限制：'+event);
      const previous=phase;phase=stage;depth++;
      try {for(const {fn} of listeners.get(event)||[])fn(data);}
      finally {depth--;phase=previous;}
    }
    function begin(t){turn=t;owner=null;counters.clear();phase='回合开始';}
    function take(token,limit){
      const used=counters.get(token)||0;
      if(used>=limit)return false;
      counters.set(token,used+1);return true;
    }
    function record(action,source,target,name,info=''){
      history.push({seq:stamp(),turn,phase,action,source:source?.name||'战场',target:target?.name||'全队',name,info});
    }
    const list=target=>Array.from(statuses.get(target)?.values()||[]);
    const get=(target,key)=>statuses.get(target)?.get(key);
    const has=(target,key)=>!!get(target,key);
    const count=(target,key)=>get(target,key)?.stacks||0;
    const value=(target,key)=>get(target,key)?.value||0;
    const tagged=(target,tag)=>list(target).filter(b=>b.tags.includes(tag)).length;
    function remove(target,key,reason='移除'){
      const b=get(target,key);if(!b)return;
      statuses.get(target).delete(key);record(reason,b.source,target,b.name);
    }
    function consume(target,key,qty=1){
      const b=get(target,key);if(!b)return false;
      if(qty>=b.stacks)remove(target,key,'耗尽');
      else {b.stacks-=qty;record('消耗',b.source,target,b.name,'剩余 '+b.stacks+' 层');}
      return true;
    }
    function put(target,key,name,source,opts={}){
      const old=get(target,key),power=opts.value??0;
      if(old&&opts.strongest&&old.value>power){
        record('未覆盖',source,target,name,'保留 '+old.name+' · '+old.source.name);return old;
      }
      const cap=opts.cap??1,qty=opts.qty??1;
      const stacks=Math.min(cap,qty+(cap>1&&old?old.stacks:0));
      const effect={key,name,source,target,stacks,value:power,tags:opts.tags||[],
        left:opts.duration??null,clock:opts.clock||defaultClock};
      if(!statuses.has(target))statuses.set(target,new Map());
      statuses.get(target).set(key,effect);
      const action=!old?'施加':old.name!==name?'替换':stacks>old.stacks?'叠加':'刷新';
      const detail=[old&&old.source!==source?'原来源 '+old.source.name:'',cap>1?stacks+' 层':'',
        effect.left?effect.left+(effect.clock==='round'?' 大回合':' 次目标行动'):'',opts.note].filter(Boolean).join(' · ');
      record(action,source,target,name,detail);
      fire('status',{effect,old},phase);
      return effect;
    }
    function tick(target,clock='owner'){
      const prev=phase;phase=clock==='owner'?target.name+'行动结束':'大回合结束';
      for(const b of list(target))if(b.clock===clock&&b.left!=null&&--b.left<=0)remove(target,b.key,'到期');
      phase=prev;
    }
    function finish(){for(const target of statuses.keys())tick(target,'round');owner=null;}
    function describe(target){return list(target).map(b=>`${b.name}${b.stacks>1?' ×'+b.stacks:''}（${b.source.name}）`);}
    return {begin,on,fire,stamp,take,record,put,consume,remove,tick,finish,list,get,has,count,value,tagged,describe,history,
      get turn(){return turn;},get owner(){return owner;},set owner(v){owner=v;}};
  }
  window.GFBattleState={create};
})();
