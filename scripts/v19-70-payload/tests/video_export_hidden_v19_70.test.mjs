import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const page = fs.readFileSync(new URL('../src/pages/VideoCreator.jsx', import.meta.url), 'utf8');
const render = page.slice(page.indexOf('const handleStartRender = async'), page.indexOf('const handleCancelRender'));
const mockup = page.slice(page.indexOf('className="vc-v1951-mockup"'), page.indexOf('{/* 2. Ô THỐNG KÊ'));
test('export hides playback before asynchronous preparation starts', () => {
  assert.match(render, /stopAllActivities\(\);[\s\S]*?setRendering\(true\);[\s\S]*?await prepareSession\(false, runId\)/);
  assert.match(mockup, /aria-hidden=\{rendering\}/);
  assert.match(page, /exportWaitingScreen: \{[\s\S]*?zIndex: 2,[\s\S]*?backgroundColor: '#0f172a'/);
  assert.doesNotMatch(mockup, /visibility: rendering/);
  assert.match(mockup, /<canvas\s+ref=\{previewCanvasRef\}/);
  assert.match(mockup, /\{rendering && \(\s*<div role="status"/);
  assert.match(mockup, /!outputVideoUrl && mediaType === 'video'[\s\S]*?!rendering && !isPreviewPreparing/);
});
test('video result plays only after export finishes, preserving preview & result controls', () => {
  assert.match(mockup, /outputVideoUrl && !isPreviewingVideo && !rendering && \(\s*<video src=\{outputVideoUrl\} controls autoPlay playsInline loop/);
  assert.match(render, /setOutputVideoUrl\(videoUrl\);[\s\S]*?setRendering\(false\);[\s\S]*?setProgress\(100\)/);
  assert.match(page, /!rendering && \(!outputVideoUrl \|\| isPreviewingVideo\)/);
  assert.match(page, /rendering && \(\s*<button onClick=\{handleCancelRender\}/);
});
test('cancel while preparing and errors release the hidden-screen state', () => {
  assert.match(page, /const handleCancelRender = \(\) => \{\s*if \(isPreviewPreparing \|\| !activeRendererRef.current\) \{\s*stopAllActivities\(\);/);
  assert.match(render, /onCancel: \(\) => \{[\s\S]*?setRendering\(false\)/);
  assert.match(render, /catch \(err\) \{[\s\S]*?stopAllActivities\(\);[\s\S]*?setRendering\(false\)/);
});
