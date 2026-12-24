import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
const read = path => readFileSync(path,'utf8');
const declarations = rule => Object.fromEntries(rule.nodes.filter(n=>n.type==='decl').map(n=>[n.prop,n.value]));

test('update card is centered on both desktop and mobile; compact viewport can scroll',()=>{
  const css=postcss.parse(read('src/features/app-update/AppUpdateNotice.css'));
  const card=declarations(css.nodes.find(n=>n.selector==='.pa-update-card'));
  assert.equal(card.position,'fixed');
  assert.equal(card.top,'50%');
  assert.equal(card.left,'50%');
  assert.equal(card.transform,'translate(-50%, -50%)');
  assert.equal(card['overflow-y'],'auto');
  assert.match(card['max-height'],/100dvh/);
  const mobile=css.nodes.find(n=>n.type==='atrule'&&n.params==='(max-width: 600px)');
  const mobileCard=declarations(mobile.nodes.find(n=>n.selector==='.pa-update-card'));
  for(const key of ['position','top','left','bottom','right','transform'])assert.equal(mobileCard[key],undefined,'mobile must inherit centered position');
  assert.match(mobileCard.width,/100vw - 24px/);
});

test('legacy status full-row grid span is explicitly reset; mobile has two equal-width tracks and shared height',()=>{
  const legacy=read('src/features/sales/SalesDashboard.css');
  assert.match(legacy,/\.sd-status\s*\{\s*grid-column:\s*1\/-1/);
  const css=postcss.parse(read('src/features/dashboard-shared/UniformDashboardControls.css'));
  const selector='.sd-root .sd-personal-heading-actions > :is(.sd-status, .sd-primary, .sd-version-badge)';
  const own=declarations(css.nodes.find(n=>n.selector===selector));
  for(const key of ['grid-column','grid-row'])assert.equal(own[key],'auto');
  for(const key of ['width','max-width'])assert.equal(own[key],'100%');
  assert.equal(own['min-width'],'0');
  assert.equal(own['justify-self'],'stretch');
  const mobile=css.nodes.find(n=>n.type==='atrule'&&n.params==='(max-width: 767px)');
  const group=declarations(mobile.nodes.find(n=>n.selector==='.sd-root .sd-personal-heading-actions'));
  assert.equal(group.display,'grid');
  assert.equal(group.width,'100%');
  assert.equal(group['grid-template-columns'],'repeat(2, minmax(0, 1fr))');
  const sizing=css.nodes.find(n=>n.type==='rule'&&n.selector.startsWith(selector+','));
  const height=declarations(sizing);
  for(const key of ['height','min-height','max-height'])assert.equal(height[key],'var(--pxl-report-control-height)');
  const version=declarations(css.nodes.find(n=>n.selector==='.sd-root .sd-personal-heading-actions > .sd-version-badge'));
  assert.equal(version.display,'none');
});
