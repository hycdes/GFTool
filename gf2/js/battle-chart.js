(function () {
  'use strict';
  const navy = '#142f53', height = 252, top = 16, bottom = 217;
  const preferences={field:'values',hidden:new Set(),roster:''};
  const number = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2});
  const fmt = v => number.format(v);
  const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const button = (key, label, attrs = '') => `<button type="button" class="gfc-btn" data-gfc="${key}" ${attrs}>${label}</button>`;
  const icon = path => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;

  function series(z, team, colors) {
    const members = team.map((a, i) => {
      const doll = TDOLL_STAT[a.id];
      const color = /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(colors[i]) ? colors[i] : '#1262bd';
      return {id: a.id, name: doll.name, doll, skills: a.skills, color, values: z.rounds.map(r => r.parts[a.id] || 0)};
    });
    const lines = [{name: '全队', color: navy, values: z.rounds.map(r => r.total)}, ...members];
    lines.forEach((s, index) => {
      let total = 0;
      s.index = index;
      s.sums = s.values.map(v => total += v);
      s.shown = true;
    });
    return lines;
  }

  // One shared, zero-based scale. Keep short tick labels even for a 100-round total.
  function scale(max) {
    const unit = max >= 1e12 ? 1e12 : max >= 1e8 ? 1e8 : max >= 1e5 ? 1e4 : 1;
    const suffix = ({1e12: '万亿', 1e8: '亿', 1e4: '万'})[unit] || '';
    const target = (max || 4) / 4;
    const power = 10 ** Math.floor(Math.log10(target));
    const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * power >= target) * power;
    const labels = Array.from({length: 5}, (_, i) => i ? fmt(step * i / unit) + suffix : '0');
    const left = 12 + Math.max(3, ...labels.map(s => s.replace(/[^\x00-\x7f]/g, 'xx').length)) * 7;
    return {labels, left, ceiling: 4 * step};
  }

  function draw(lines, field, width) {
    const n = lines[0].values.length;
    const visible = lines.filter(s => s.shown);
    const max = Math.max(0, ...visible.map(s => Math.max(...s[field])));
    const {labels, left, ceiling} = scale(max);
    const right = width - 22, span = right - left, spacing = span / Math.max(1, n - 1);
    const x = i => n === 1 ? left + span / 2 : left + i * spacing;
    const y = v => bottom - (bottom - top) * v / ceiling;
    const grid = labels.map((text, i) => {
      const cy = y(ceiling * i / 4);
      return `<path d="M${left} ${cy}H${right}" stroke="${i ? '#dfe7f1' : '#bdccdd'}" ${i ? 'stroke-dasharray="3 4"' : ''}/><text x="${left - 10}" y="${cy + 4}" text-anchor="end">${text}</text>`;
    }).join('');
    const count = Math.min(n, 1 + Math.floor(span / (n > 30 ? 48 : 37)));
    const ticks = Array.from({length: count}, (_, k) => {
      const i = Math.round(k * (n - 1) / Math.max(1, count - 1));
      return `<path d="M${x(i)} ${bottom}v5" stroke="#bdccdd"/><text class="gfc-tick" x="${x(i)}" y="240" text-anchor="middle">R${i + 1}</text>`;
    }).join('');
    const curves = visible.map(s => {
      const coords = s[field].map((v, i) => `${+x(i).toFixed(2)},${+y(v).toFixed(2)}`).join(' ');
      const dots = spacing < 26 && n > 1 ? '' : s[field].map((v, i) =>
        `<circle cx="${x(i)}" cy="${y(v)}" r="${s.index ? 3 : 4.7}" fill="${s.color}" stroke="white" stroke-width="1.2"/>`).join('');
      return `<g data-line="${s.index}"><polyline points="${coords}" fill="none" stroke="${s.color}" stroke-width="${s.index ? 2 : 3.6}" stroke-linejoin="round" stroke-linecap="round"/>${dots}</g>`;
    }).join('');
    const notice = max ? '' : `<text text-anchor="middle" x="${left + span / 2}" y="95">${visible.length ? '所选曲线暂无伤害' : '点击图例显示曲线'}</text>`;
    const svg = `<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${grid}${ticks}${curves}${notice}<g class="gfc-focus"></g></svg>`;
    function marker(i) {
      const band = Math.min(30, spacing), cx = x(i);
      const dots = visible.map(s => `<circle cy="${y(s[field][i])}" r="${s.index ? 4 : 6}" stroke="white" stroke-width="1.5" fill="${s.color}"/>`).join('');
      return `<g transform="translate(${cx} 0)"><rect x="${-band / 2}" width="${band}" y="6" height="${bottom - 6}" rx="3" fill="#1679e6" opacity=".065"/><path d="M0 6V${bottom}" stroke="#3683df" stroke-dasharray="4 3"/>${dots}<rect x="-21" width="42" y="224" height="22" rx="6" fill="#1262bd"/><text text-anchor="middle" x="0" y="239" fill="white">R${i + 1}</text></g>`;
    }
    // One independent hit zone per round. Native, pen and keyboard-generated
    // clicks can all identify a round without relying on synthetic clientX.
    const zones=Array.from({length:n},(_,i)=>{
      const start=i===0?0:(x(i-1)+x(i))/2,end=i===n-1?width:(x(i)+x(i+1))/2;
      return `<span class="gfc-zone" aria-hidden="true" data-gfc-round="${i+1}" style="left:${100*start/width}%;width:${100*(end-start)/width}%"></span>`;
    }).join('');
    return {svg:svg+zones, marker, x, at: px => n === 1 ? 0 : clamp(Math.round((px - left) / spacing), 0, n - 1)};
  }

  function html(z, team, plan, colors) {
    if (!z.rounds.length) return '';
    const lines = series(z, team, colors);
    const legend = lines.map(s => button(s.index, `<i></i>${esc(s.name)}`, `style="--gfc-color:${s.color}" aria-pressed="true"`)).join('');
    return `<section class="gfc-chart" aria-label="伤害走势">
      <div class="gfc-head">
        <strong>${icon('M1 12l4-5 4 3 6-8M11 2h4v4')}伤害走势</strong>
        <div class="gfc-mode" role="group" aria-label="统计方式">${button('values', '回合', 'aria-pressed="true"')}${button('sums', '累计', 'aria-pressed="false"')}</div>
      </div>
      <div class="gfc-tools"><div class="gfc-legend" role="group" aria-label="点选显示或隐藏曲线">${legend}</div>
        <div class="gfc-filter">${button('only', '只看全队')}${button('all', '全选')}</div>
      </div>
      <div class="gfc-stage">
        <div class="gfc-plot" role="slider" tabindex="0" aria-label="选择回合，方向键切换，回车查看记录" aria-valuemin="1" aria-valuemax="${z.rounds.length}" aria-valuenow="1">${draw(lines, 'values', 680).svg}</div>
        <div class="gfc-foot"><span>悬停看明细 · 点击看记录</span><div class="gfc-nav">
          ${button('prev', icon('M10 4L6 8l4 4'), 'aria-label="上一回合"')}${button('open', 'R1 记录')}${button('next', icon('M6 4l4 4-4 4'), 'aria-label="下一回合"')}
        </div></div>
        <div class="gfc-card" role="tooltip" hidden></div>
      </div>
    </section>`;
  }

  // Match commands to their log entries in order: a repeated skill can run once and then be on cooldown.
  function actions(s, commands, events, ended) {
    const own = events.filter(e => ['主动', '状态', '待机', '跳过', '固定'].includes(e.kind));
    let cursor = 0;
    const skills = commands.map(k => {
      const skill = s.doll.skills[k];
      const label = k < 0 ? '待机' : s.skills?.[k]?.name || skill?.name || `技能 ${k}`;
      const j = own.findIndex((e, index) => index >= cursor && (e.label === label || e.label === label + ' · 固定'));
      if (j >= 0) {
        cursor = j + 1;
        while (own[cursor] && (own[j].sourceId != null && own[cursor].sourceId === own[j].sourceId ||
          own[j].kind === '主动' && own[cursor].label === label + ' · 固定')) cursor++;
      } else if (ended) return '';
      const skipped = own[j]?.kind === '跳过';
      const img = skill?.icon ? `<img src="${esc(skill.icon)}" alt="">` : '';
      return `<span class="gfc-skill">${img}${esc(label)}${skipped ? '<em>跳过</em>' : ''}</span>`;
    }).join('');
    return skills || (ended ? '未行动' : '无指令');
  }

  function badges(events, killer) {
    const counts = new Map();
    for (const e of events) {
      if (!['支援', '追加', '追击', '反击', '持续', '固定'].includes(e.kind)) continue;
      const kind = e.kind === '追加' ? (/反击/.test(e.label) ? '反击' : '追击') : e.kind;
      if (!counts.has(kind)) counts.set(kind, new Set());
      // Multiple hit segments share the same sourceId, not multiple assists.
      counts.get(kind).add(e.sourceId ?? e);
    }
    return Array.from(counts, ([kind, set]) => `<span>${kind} ×${set.size}</span>`).join('') +
      (events.some(e => e.broke) ? '<span class="gfc-break">破稳</span>' : '') + (killer ? '<span class="gfc-kill">击杀</span>' : '');
  }

  function card(lines, field, i, steps, events, ended) {
    const members = new Map(lines.slice(1).map(s => [s.id, s]));
    const order = new Set([...steps.map(step => step.id), ...members.keys()]);
    const killer = ended && events.slice().reverse().find(e => e.amount > 0);
    const rows = Array.from(order, id => {
      const s = members.get(id);
      if (!s) return '';
      const own = events.filter(e => e.id === id);
      const commands = steps.filter(step => step.id === id).flatMap(step => step.actions);
      const portrait = s.doll.thumbnail ? `<img class="gfc-face" src="${esc(s.doll.thumbnail)}" alt="">` : '';
      return `<div class="gfc-row" style="--gfc-color:${s.color}">${portrait}<div class="gfc-person">
        <div class="gfc-name"><b>${esc(s.name)}</b>${badges(own, killer?.id === id)}</div>
        <div class="gfc-actions">${actions(s, commands, own, ended)}</div></div><b>${fmt(s[field][i])}</b></div>`;
    }).join('');
    const mode = field === 'sums' ? '累计' : '本回合';
    return `<div class="gfc-total"><b>R${i + 1}</b>${mode}全队伤害<strong>${fmt(lines[0][field][i])}</strong></div>${rows}`;
  }

  function bind(root, z, team, plan, colors, onRound) {
    const chart = root?.querySelector?.('.gfc-chart');
    if (!chart || !chart.querySelector || !z.rounds.length) return;
    const plot = chart.querySelector('.gfc-plot'), tip = chart.querySelector('.gfc-card');
    if (!plot || !tip || chart.dataset.bound) return;
    chart.dataset.bound = '1';
    const lines = series(z, team, colors), n = z.rounds.length;
    const events = z.rounds.map(() => []);
    for (const e of z.events) events[e.turn - 1]?.push(e);
    const buttons = Object.fromEntries(Array.from(chart.querySelectorAll('[data-gfc]'), el => [el.dataset.gfc, el]));
    const roster=team.map(a=>a.id).join('/');
    if(preferences.roster!==roster){preferences.roster=roster;preferences.hidden.clear();}
    lines.forEach(s=>s.shown=!preferences.hidden.has(s.index));
    let current = 0, field = preferences.field, width, view, focus, ticks, drag, suppressClick = false;
    const floating=typeof tip.showPopover==='function';
    function dismiss(){
      if(floating&&tip.hasAttribute('popover')){tip.hidePopover();tip.removeAttribute('popover');}
      tip.hidden=true;
    }

    function update() {
      plot.setAttribute('aria-valuenow', current + 1);
      plot.setAttribute('aria-valuetext', `R${current + 1}，全队${field === 'sums' ? '累计' : '回合'}伤害 ${fmt(lines[0][field][current])}`);
      buttons.open.textContent = `R${current + 1} 记录`;
      buttons.prev.disabled = current === 0;
      buttons.next.disabled = current === n - 1;
    }
    function hide() {
      dismiss();
      focus.innerHTML = '';
      ticks.forEach(t => t.style.visibility = '');
    }
    function redraw() {
      width = Math.max(220, plot.clientWidth || 680);
      view = draw(lines, field, width);
      plot.innerHTML = view.svg;
      focus = plot.querySelector('.gfc-focus');
      ticks = plot.querySelectorAll('.gfc-tick');
      dismiss();
      for (const s of lines) buttons[s.index].setAttribute('aria-pressed', s.shown);
      for (const key of ['values', 'sums']) buttons[key].setAttribute('aria-pressed', key === field);
      update();
    }
    function show(i, docked = false) {
      if (current === i && !tip.hidden && tip.classList.contains('gfc-docked') === docked) return;
      current = i;
      update();
      focus.innerHTML = view.marker(i);
      ticks.forEach(t => t.style.visibility = Math.abs(+t.getAttribute('x') - view.x(i)) < 40 ? 'hidden' : '');
      tip.innerHTML = card(lines, field, i, plan[i] || [], events[i], z.death === i + 1 || z.rounds[i].hp === 0);
      tip.classList.toggle('gfc-docked', docked);
      if(floating&&docked)dismiss();
      tip.hidden = false;
      if (docked) return;
      if(floating&&!tip.hasAttribute('popover')){tip.setAttribute('popover','manual');tip.showPopover();}
      // A sibling of the SVG, not a child of a scrolling/clipped chart viewport.
      const rect = plot.getBoundingClientRect(), cx = rect.left + view.x(i);
      const w = tip.offsetWidth, h = tip.offsetHeight;
      const {clientWidth: vw, clientHeight: vh} = chart.ownerDocument.documentElement;
      // When even the whole window is too short, keep the full list in flow so it can scroll.
      if (h > vh - 16) { dismiss();tip.classList.add('gfc-docked');tip.hidden=false;return; }
      const left = cx + 16 + w < vw - 10 ? cx + 16 : cx - w - 16;
      const above = rect.top - h - 8;
      const y = left < 10 ? (above >= 8 ? above : rect.bottom + 4) : rect.top + (rect.height - h) / 2;
      tip.style.left = clamp(left, 10, vw - w - 10) - (floating?0:rect.left) + 'px';
      tip.style.top = clamp(y, 8, vh - h - 8) - (floating?0:rect.top) + 'px';
    }
    function open() {
      hide();
      onRound?.(current + 1);
    }
    const at = e => {
      const zone=Number(e.target?.dataset?.gfcRound);
      if(!drag&&zone>=1&&zone<=n)return zone-1;
      const rect=plot.getBoundingClientRect();
      if(!Number.isFinite(e.clientX)||e.clientX<rect.left&&e.detail===0)return current;
      return view.at((e.clientX-rect.left)*width/(rect.width||width));
    };
    redraw();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        if (!chart.isConnected) observer.disconnect();
        else if (plot.clientWidth && Math.max(220, plot.clientWidth) !== width) redraw();
      });
      observer.observe(plot);
    }
    // Hovering the legend can separate two coincident curves without changing the scale.
    for (const s of lines) {
      const btn = buttons[s.index];
      btn.addEventListener('pointerenter', e => {
        if (!s.shown || e.pointerType !== 'mouse') return;
        plot.querySelectorAll('[data-line]').forEach(g => { g.style.opacity = +g.dataset.line === s.index ? '1' : '.16'; });
      });
      btn.addEventListener('pointerleave', () => plot.querySelectorAll('[data-line]').forEach(g => { g.style.opacity = ''; }));
    }
    chart.addEventListener('click', e => {
      const key = e.target.closest('[data-gfc]')?.dataset.gfc;
      if (!key) return;
      if (key === 'open') return open();
      if (key === 'prev' || key === 'next') return show(clamp(current + (key === 'next' ? 1 : -1), 0, n - 1), true);
      if (key === 'values' || key === 'sums') field = key;
      else if (key === 'only' || key === 'all') lines.forEach(s => s.shown = key === 'all' || !s.index);
      else lines[key].shown = !lines[key].shown;
      preferences.field=field;preferences.hidden=new Set(lines.filter(s=>!s.shown).map(s=>s.index));
      redraw();
    });
    const outer=chart.closest?.('#gf-output');
    if(outer)outer.onscroll=()=>{if(!tip.hidden&&!tip.classList.contains('gfc-docked'))hide();};
    plot.addEventListener('pointerdown', e => {
      suppressClick = false;
      if (e.pointerType !== 'mouse' && e.isPrimary) {
        drag = e.clientX;
        plot.setPointerCapture(e.pointerId);
      }
    });
    plot.addEventListener('pointerover',e=>{if(e.pointerType==='mouse')show(at(e));});
    plot.addEventListener('mouseover',e=>{if(!e.sourceCapabilities?.firesTouchEvents)show(at(e));});
    plot.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') show(at(e));
      else if (drag != null && (suppressClick || Math.abs(e.clientX - drag) > 5)) {
        suppressClick = true;
        show(at(e), true);
      }
    });
    plot.addEventListener('pointerup', () => { drag = null; });
    plot.addEventListener('pointercancel', () => { drag = null; hide(); });
    plot.addEventListener('pointerleave', e => {
      if (e.pointerType === 'mouse' && !tip.classList.contains('gfc-docked')) hide();
    });
    plot.addEventListener('click', e => {
      if (suppressClick) { suppressClick = false; return; }
      current = at(e);
      update();
      open();
    });
    plot.addEventListener('focus', () => { if (plot.matches(':focus-visible')) show(current); });
    chart.addEventListener('focusout', e => { if (!chart.contains(e.relatedTarget)) hide(); });
    chart.addEventListener('keydown', e => {
      if (e.key === 'Escape') { hide(); return; }
      if (e.target !== plot) return;
      const pos = {ArrowLeft: current - 1, ArrowRight: current + 1, ArrowUp: current + 1, ArrowDown: current - 1, Home: 0, End: n - 1};
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      else if (e.key in pos) { e.preventDefault(); show(clamp(pos[e.key], 0, n - 1)); }
    });
  }
  window.GFBattleChart = {html, bind};
})();
