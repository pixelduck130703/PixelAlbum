import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('mobile hides only explanatory notes, not campaign count, detail rows or errors',()=>{
 const css=fs.readFileSync(new URL('../components/ValleyCampaignDialog.css',import.meta.url),'utf8');
 const component=fs.readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
 assert.match(css,/@media\(max-width:767px\)\{\.vcd-section \.vcd-info \.vcd-desktop-note\{display:none!important\}\}/);
 assert.ok(component.includes('<span className="vcd-desktop-note">CP/DS - H'));
 assert.ok(component.includes('<span className="vcd-partial-info vcd-desktop-note">* Tổng'));
 assert.ok(component.includes('<span><strong>{number(filtered.length)}'));
 assert.ok(component.includes('<span role="alert">{exportError}'));
});
