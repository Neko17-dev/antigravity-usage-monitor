import { h } from '../core/domPatch.js';
import { uiStore } from '../store/uiStore.js';
import { telemetryStore } from '../store/telemetryState.js';
import { getEffectiveLocale, i18nStore } from '../i18n/index.js';
import { projectUsageRows } from '../components/widgets/QuotaPoolsWidget.js';

export function projectWindowMatrix(pool) {
  const map = new Map();
  const windows = [false,true].map(weekly => projectUsageRows(pool,weekly));
  windows.forEach(({rows}, i) => {
    for (const row of rows) {
      const key = row.path || '';
      if (!map.has(key)) map.set(key,{label: row.label, path:key, cells:[]});
      map.get(key).cells[i] = row;
    }
  });
  const rows = [...map.values()].sort((a,b) =>
    (b.cells[1]?.tokens || 0) - (a.cells[1]?.tokens || 0) ||
    (b.cells[0]?.tokens || 0) - (a.cells[0]?.tokens || 0));
  return {rows, residual:windows.map(w => w.residual)};
}

export function ProjectUsageView() {
  const el = h('div',{className:'view-pane project-usage',hidden:true});
  let signature;
  function render() {
    if (uiStore.getState().activeView !== 'projects') return;
    const pools = telemetryStore.getState().telemetry?.quotas?.pools || [];
    const zh = getEffectiveLocale().startsWith('zh');
    const next = JSON.stringify([zh,pools.map(p=>[p.poolKey,p.poolLabel,p.cycle5h,p.cycleWeekly,
      p.usedPct,p.weeklyUsedPct,p.resetTime,p.weeklyResetTime,p.rateEstimate])]);
    if (signature === next) return;
    const pct = n => Number.isFinite(n) ? n.toFixed(2)+'%' : '—';
    const num = n => Number.isFinite(n) ? n.toLocaleString('en-US') : '—';
    const cards = pools.map(p=>{
      const {rows,residual} = projectWindowMatrix(p);
      const line = (name,cells,path='',kind='') => h('div',{className:'pu-line '+kind},[
        h('span',{text:name,title:path || name}),
        ...[0,1].map(i=>h('div',{},[
          h('div',{text:num(cells[i]?.tokens)}),
          h('strong',{text:pct(cells[i]?.points)}),
        ])),
      ]);
      return h('section',{className:'pu-card'},[
        h('strong',{text:p.poolLabel || p.poolKey}),
        h('div',{className:'pu-line pu-head'},[
          h('span',{text:zh?'项目':'Project'}),
          h('span',{text:zh?'5 小时':'5 hours'}),
          h('span',{text:zh?'本周':'Week'}),
        ]),
        line(zh?'账户用量':'Account',[
          {tokens:p.cycle5h?.tokens,points:p.usedPct},
          {tokens:p.cycleWeekly?.tokens,points:p.weeklyUsedPct},
        ],'','pu-total'),
        ...rows.map(r=>line(r.label || (zh?'未绑定':'Unbound'),r.cells,r.path)),
        ...(residual.some(n=>n>=0.005) ? [line(zh?'未归属额度':'Residual',
          residual.map(points=>({points})),'','pu-rest')] : []),
      ]);
    });
    el.replaceChildren(
      h('strong',{text:zh?'项目统计':'Project usage'}),
      h('small',{text:zh?'上行：Token 数 · 下行：占该周期总额度的比例':'Tokens above · % of period limit below'}),
      ...(cards.length ? cards : [h('div',{text:zh?'暂无额度池数据':'No quota data yet'})]),
      h('small',{text:zh?'项目比例按费用与历史速率估算，非官方账单。未绑定指没有工作区的调用；未归属额度是无法分配的差额。— 表示无记录或无法估算。无重置时间时按近 5 小时或自然周统计 Token。':'Shares are estimates based on cost and historical rates. Unbound: no workspace. Residual: unattributed quota. — no data. Without reset times, tokens use the last 5 hours or calendar week.'})
    );
    signature=next;
  }
  const off = [uiStore.subscribe(s=>s.activeView,render),
    telemetryStore.subscribe(s=>s.telemetry?.quotas,render),
    i18nStore.subscribe(s=>s,render)];
  return {el,destroy:()=>off.forEach(fn=>fn())};
}
