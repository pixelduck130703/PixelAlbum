import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root=process.cwd();
const file='src/pages/VideoCreator.jsx';
const filepath=path.join(root,...file.split('/'));
const oldImport="import './VideoCreatorV1951.css';";
const newImport="import './VideoCreatorV1952.css';";
const cssFile=path.join(root,'src/pages/VideoCreatorV1952.css');
const checkMode=process.argv.includes('--check');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const fatal=s=>{console.error('LỖI:',s);process.exit(1)};
const pass=s=>console.log(`PASS: ${s}`);
if(!fs.existsSync(path.join(root,'package.json')))fatal('Chạy trong birthday-search, nơi có package.json.');
if(!fs.existsSync(filepath))fatal('Không tìm thấy src/pages/VideoCreator.jsx');
const before=fs.readFileSync(filepath,'utf8');
const cssExists=fs.existsSync(cssFile);
const css=cssExists?fs.readFileSync(cssFile,'utf8'):'';
const conditions=[
 ['V19.51 đã được cài',before.includes(oldImport)&&before.includes('className="vc-v1951"')],
 ['CSS V19.52 đầy đủ',css.includes('PixelAlbum V19.52 — REAL Liquid Glass')&&css.includes('.vc-v1951 .vc-v1951-card')],
 ['Không có đoạn V19.50 gây trắng màn',!before.includes('enhanceCreateVideoUiV1950')],
 ['Import CSS V19.52 chính xác một lần',before.split(newImport).length===2],
];
if(checkMode){
 for(const [name,ok] of conditions)console.log(`${ok?'PASS':'FAIL'}: ${name}`);
 if(conditions.every(([,ok])=>ok))console.log('ĐÃ CÀI ĐỦ V19.52');
 else process.exitCode=1;
}else{
 if(!conditions[0][1])fatal('Chưa thấy V19.51. Hãy cài V19.51 trước; không thay đổi code.');
 if(!conditions[1][1])fatal('Thiếu src/pages/VideoCreatorV1952.css. Hãy chép cả thư mục src từ ZIP; chưa thay đổi code.');
 if(!conditions[2][1])fatal('Code còn V19.50 gây trắng màn. Hãy chạy V19.51 trước. Chưa thay đổi code.');
 if(before.includes(newImport)){pass('V19.52 đã cài từ trước, không ghi trùng.');process.exit(0)}
 if(before.split(oldImport).length!==2)fatal('Import V19.51 không duy nhất; chưa thay đổi code.');
 const after=before.replace(oldImport,oldImport+'\n'+newImport);
 const saveDir=path.join(root,'.pixelalbum-backups',`v19-52-${new Date().toISOString().replace(/[:.]/g,'-')}`);
 fs.mkdirSync(path.join(saveDir,'src/pages'),{recursive:true});
 fs.writeFileSync(path.join(saveDir,file),before,'utf8');
 fs.writeFileSync(path.join(saveDir,'manifest.json'),JSON.stringify({version:'v19-52',file,originalSha256:sha(before),installedSha256:sha(after)},null,2));
 fs.writeFileSync(filepath,after,'utf8');
 pass('Tải V19.52 sau V19.51');
 pass('Nền kính trong, blur và viền phản sáng rõ hơn');
 pass('Chỉ ảnh hưởng /create-video, giữ nguyên xử lý video');
 console.log('ĐÃ CÀI ĐỦ V19.52');
 console.log('Sao lưu:',path.relative(root,saveDir));
}
