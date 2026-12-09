// node snapdot.cjs img x,y ... : find darkest 3x3 spot within 8 px (dot centre)
const sharp=require('/Users/benja/git/me/trivia/node_modules/sharp');
(async()=>{const [f,...pts]=process.argv.slice(2);const {data,info}=await sharp(f).removeAlpha().raw().toBuffer({resolveWithObject:true});const W=info.width;
const v=(x,y)=>{let s=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const i=((y+dy)*W+(x+dx))*3;s+=data[i]+data[i+1]+data[i+2];}return s/27;};
for(const p of pts){const [x,y]=p.split(',').map(Number);let b=[x,y],bv=1e9;for(let dy=-8;dy<=8;dy++)for(let dx=-8;dx<=8;dx++){const q=v(x+dx,y+dy);if(q<bv){bv=q;b=[x+dx,y+dy];}}console.log(p,'->',b.join(','),Math.round(bv));}})();
