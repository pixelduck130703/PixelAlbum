import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import { sourceFileName, videoDownloadName, dividedMedia, addDividedImagesToZip } from '../src/services/mediaDownloadNames.js';
const pieces = [1,2,3,4].map(n => 'data:image/jpeg;base64,' + Buffer.from([255,216,n,255,217]).toString('base64'));
const orig = Uint8Array.from([17,29,83,11]);
async function archive(name, crops, original = null) {
  const zip = new JSZip();
  const downloadName = addDividedImagesToZip(zip,name,crops,original);
  const data = await zip.generateAsync({type:'uint8array'});
  return { name:downloadName, zip:await JSZip.loadAsync(data) };
}
test('ZIP uses input stem, four crops 1.jpg–4.jpg, original preserved byte-for-byte and name unchanged', async()=>{
  const result=await archive('SM2389.webp',pieces,orig);
  assert.equal(result.name,'SM2389.zip');
  assert.deepEqual(Object.keys(result.zip.files).sort(),['1.jpg','2.jpg','3.jpg','4.jpg','SM2389.webp']);
  assert.deepEqual(await result.zip.file('SM2389.webp').async('uint8array'),orig);
  for(let i=0;i<4;i++) assert.deepEqual(Array.from(await result.zip.file(`${i+1}.jpg`).async('uint8array')),[255,216,i+1,255,217]);
});
test('no original: arbitrary grid counts and unicode with multiple dots retained',async()=>{
  const crops=[...pieces,...pieces,pieces[0]];
  const result=await archive('Áo nam รุ่น.01.PNG',crops);
  assert.equal(result.name,'Áo nam รุ่น.01.zip');
  assert.deepEqual(Object.keys(result.zip.files),Array.from({length:9},(_,i)=>`${i+1}.jpg`));
});
test('original 1.JPG does not overwrite numbered crop even on case-insensitive Windows',async()=>{
  const result=await archive('1.JPG',pieces,orig);
  assert.equal(result.name,'1.zip');
  assert.deepEqual(await result.zip.file('original/1.JPG').async('uint8array'),orig);
  assert.deepEqual(Array.from(await result.zip.file('1.jpg').async('uint8array')),[255,216,1,255,217]);
});
test('video keeps actual uploaded stem; does not mislabel WebM as MP4',()=>{
  for(const name of ['PL4(1).mp4','Áo mùa đông.MP4','รุ่น.01.mp4']) assert.equal(videoDownloadName(name),name);
  assert.equal(videoDownloadName('CLIP 9.mov'),'CLIP 9.mp4');
  assert.equal(videoDownloadName('SM2389.webp'),'SM2389.mp4');
  assert.equal(videoDownloadName('SM2389.webp','video/webm;codecs=vp9'),'SM2389.webm');
  assert.equal(videoDownloadName('clip.MP4','video/webm'),'clip.webm');
  assert.equal(videoDownloadName(''), 'video.mp4');
  assert.equal(sourceFileName('C:\\fakepath\\Áo.MP4'),'Áo.MP4');
});
test('both crop modes retain parent provenance even when a crop is moved before original',()=>{
  for(const include of [true,false]){
    const {files,names}=dividedMedia('blob:source','SM1(2).webp',pieces,include);
    assert.equal(files.length,include?5:4);
    assert.equal(names.length,files.length);
    assert.ok(names.every(name=>name==='SM1(2).webp'));
    assert.ok(names.reverse().slice(1).every(name=>videoDownloadName(name)==='SM1(2).mp4'));
  }
});
test('real VideoCreator connects ZIP builder, provenance, render format, save picker and fallback download',()=>{
  const src=fs.readFileSync(new URL('../src/pages/VideoCreator.jsx',import.meta.url),'utf8');
  assert.match(src,/addDividedImagesToZip\(zip, divideSourceName, pieces, originalData\)/);
  assert.match(src,/a\.download = zipName/);
  assert.match(src,/prepareDividedMedia = \(pieces\) => dividedMedia\(/);
  assert.match(src,/const sourceName = getVideoSourceName\(\);[\s\S]*?setOutputVideoName\(videoDownloadName\(sourceName, mimeType\)\)/);
  assert.match(src,/suggestedName: downloadName/);
  assert.match(src,/link\.download = downloadName/);
  assert.doesNotMatch(src,/_piece_\$\{|_divided_\$\{|window\.prompt\(\s*'Nhập tên video/);
});
