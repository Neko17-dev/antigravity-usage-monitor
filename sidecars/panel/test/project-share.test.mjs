import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateMultiWindowUsage } from '../backend/usage/full.mjs';
import { projectUsageRows } from '../src/components/widgets/QuotaPoolsWidget.js';

const now = Date.now();
const resetTime = new Date(now + 4*3600000).toISOString();
const weeklyResetTime = new Date(now + 48*3600000).toISOString();
const pool = { poolKey:'Gemini', family:'Gemini', has5h:true, hasWeekly:true, resetTime, weeklyResetTime };
test('all projects, same basename, unbound, account isolation and independent resets', () => {
  const entries = Array.from({length:16}, (_,i) => ['c'+i, {
    cascadeId:'c'+i, workspaceUri:i===13 ? '' : 'file:///D:/p'+i+'/src',
    accountName:i===15?'other@example.com':'test@example.com', appSource:'standalone', _accountingRev:1,
    steps:[{ createdAtMs:now-(i===14?7200000:30000), modelKey:'MODEL_PLACEHOLDER_M536',
      inputTokens:100000,cacheReadTokens:0,outputTokens:10000,responseTokens:10000,thinkingTokens:0 }],
  }]);
  const result = aggregateMultiWindowUsage({
    currentAccountName:'test@example.com', quotaPoolsMap:new Map([['Gemini',pool]]),
    endpoint:{id:'remote:project-check',isRemote:true,instanceId:1,store:{listCachedTrajectoryEntries:()=>entries}},
    resolveStepModel:()=>({modelId:'gemini-4-carbon',label:'Carbon',baseLabel:'Carbon',family:'Gemini',
      pricing:{input:2,cache:0.2,output:12}}),
  }).poolCycleStats.get('Gemini');
  for (const [cycle,count] of [[result.cycle5h,14],[result.cycleWeekly,15]]) {
    assert.equal(cycle.projects.length,count);
    assert.equal(cycle.projects.filter(p=>!p.path).length,1);
    assert.equal(cycle.projects.reduce((s,p)=>s+p.tokens,0),cycle.tokens);
    assert.equal(cycle.tokens,110000*count);
    assert.equal(cycle.projects[0].unpriced,false);
  }
});
const projects = [{costs:[['A',2]]},{costs:[['B',1]]}];
const data = {...pool,cycle5h:{projects},cycleWeekly:{projects},usedPct:10,weeklyUsedPct:20,
  rateEstimate:{models:[{model:'A',rate5hPctPerUsd:3}],rate5hPctPerUsd:2,rateWeeklyPctPerUsd:1}};
test('model and pool rates, residual, independent week',()=>{
  assert.deepEqual(projectUsageRows(data,false).rows.map(r=>r.points),[6,2]);
  assert.equal(projectUsageRows(data,false).residual,2);
  assert.equal(projectUsageRows(data,true).residual,17);
});
test('cap to observed usage',()=>{
  assert.deepEqual(projectUsageRows({...data,usedPct:4},false).rows.map(r=>r.points),[3,1]);
});
test('missing inputs never invent percentages',()=>{
  for (const patch of [{rateEstimate:null},{usedPct:null},{resetTime:null},{resetTime:'2020-01-01'}])
    assert.equal(projectUsageRows({...data,...patch},false).rows[0].points,null);
});

import { projectWindowMatrix } from '../src/views/ProjectUsageView.js';
import { getViewTabs } from '../src/store/uiStore.js';
test('project tab survives disabling consumption',()=>{
  for (const includeConsumption of [true,false])
    assert.equal(getViewTabs({includeConsumption}).filter(x=>x.value==='projects').length,1);
});
test('matrix keeps independent windows, unbound, and same-name projects',()=>{
  const row=(path,tokens)=>({path,label:'src',tokens,costs:[['A',1]]});
  const m=projectWindowMatrix({...data,cycle5h:{projects:[row('/a/src',12),row('',1)]},
    cycleWeekly:{projects:[row('/b/src',100),row('/a/src',32)]}});
  assert.deepEqual(m.rows.map(r=>r.path),['/b/src','/a/src','']);
  assert.equal(m.rows[0].cells[0],undefined);
  assert.deepEqual(m.rows[1].cells.map(c=>c.tokens),[12,32]);
  assert.deepEqual(m.rows[1].cells.map(c=>c.points),[3,1]);
  assert.deepEqual(m.residual,[4,18]);
});
