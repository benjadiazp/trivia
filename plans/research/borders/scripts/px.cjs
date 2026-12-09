// node px.cjs img x,y x,y ... : print RGB and HSV at points (3x3 mean)
const sharp=require('/Users/benja/git/me/trivia/node_modules/sharp');
(async()=>{const [f,...pts]=process.argv.slice(2);const {data,info}=await sharp(f).removeAlpha().raw().toBuffer({resolveWithObject:true});
for(const p of pts){const [x,y]=p.split(',').map(Number);let r=0,g=0,b=0,n=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const i=((y+dy)*info.width+(x+dx))*3;r+=data[i];g+=data[i+1];b+=data[i+2];n++;}
r/=n;g/=n;b/=n;const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0;if(mx>mn){if(mx===r)h=60*(((g-b)/(mx-mn))%6);else if(mx===g)h=60*((b-r)/(mx-mn)+2);else h=60*((r-g)/(mx-mn)+4);}if(h<0)h+=360;
console.log(p,[r,g,b].map(Math.round).join(','),'h',Math.round(h),'s',((mx-mn)/mx).toFixed(2),'v',Math.round(mx));}})();
