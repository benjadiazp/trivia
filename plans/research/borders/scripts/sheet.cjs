// node sheet.cjs out.jpg file1 file2 ... : contact sheet with labels and sizes
const sharp=require('/Users/benja/git/me/trivia/node_modules/sharp');
(async()=>{const [out,...files]=process.argv.slice(2);const W=220,H=170,cols=8;const rows=Math.ceil(files.length/cols);
const comps=[];for(let i=0;i<files.length;i++){const m=await sharp(files[i]).metadata();const b=await sharp(files[i]).resize(W,H,{fit:'contain',background:'#fff'}).toBuffer();const x=(i%cols)*W,y=Math.floor(i/cols)*(H+14);comps.push({input:b,left:x,top:y});
comps.push({input:Buffer.from(`<svg width="${W}" height="14"><text x="2" y="12" font-size="11">${files[i].split('/').pop()} ${m.width}x${m.height}</text></svg>`),left:x,top:y+H});}
await sharp({create:{width:W*cols,height:rows*(H+14),channels:3,background:'#fff'}}).composite(comps).jpeg({quality:80}).toFile(out);})();
