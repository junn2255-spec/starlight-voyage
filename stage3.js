(()=>{'use strict';if(new URLSearchParams(location.search).get('stage')!=='3')return;
const c=document.querySelector('#scene'),g=c.getContext('2d'),game=document.querySelector('#game');
const view={width:1600,height:900};
game.dataset.state='explore';document.title='별빛 항해 · 미션 3';
for(const el of game.children)if(el!==c)el.hidden=true;
c.setAttribute('aria-label','사막의 별 탐험. 가고 싶은 바닥을 클릭하거나 터치하면 이동합니다.');c.style.touchAction='none';
const status=document.createElement('p');status.className='explore-status';status.setAttribute('role','status');status.textContent='가고 싶은 곳을 터치하세요';game.append(status);
const layout=window.PLANET_LAYOUT;
const img={},W=layout.width,H=layout.height;
const padX=layout.pad.x*W,padY=layout.pad.y*H;
const player={x:padX+layout.heroOffset.x,y:padY+layout.heroOffset.y,dir:1};
const camera={x:player.x,y:player.y-100},objects=[];
let path=[],target=null,last=0,t=0,ready=false,steps=0;
let footContext=null,footBuffers=[],footLoading=null,lastFootDistance=-70,footIndex=0;
const footSources=new Set();
function unlockFootsteps(){
 const AudioEngine=window.AudioContext||window.webkitAudioContext;
 if(!AudioEngine)return;
 if(!footContext){footContext=new AudioEngine();footLoading=Promise.all([1,2,3].map(async n=>footContext.decodeAudioData(await(await fetch('runtime/step'+n+'.mp3')).arrayBuffer()))).then(b=>{footBuffers=b}).catch(e=>console.warn('Footsteps unavailable',e))}
 footContext.resume().catch(()=>{});
}
function stopFootsteps(){for(const s of footSources){try{s.stop()}catch{}}footSources.clear()}
function updateFootsteps(){
 if(!path.length||document.hidden){stopFootsteps();lastFootDistance=steps-70;return}
 if(!footContext||footContext.state!=='running'||!footBuffers.length||steps-lastFootDistance<70)return;
 lastFootDistance=steps;const s=footContext.createBufferSource(),gain=footContext.createGain();s.buffer=footBuffers[footIndex++%3];s.playbackRate.value=.94+(footIndex%3)*.05;gain.gain.value=.42;s.connect(gain).connect(footContext.destination);s.start();footSources.add(s);s.onended=()=>{footSources.delete(s);s.disconnect();gain.disconnect()};
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopFootsteps();if(footContext)footContext.suspend()}});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const HERO_HEIGHT=150,STONE_BLOCK_HEIGHT=HERO_HEIGHT*1.5;
const CAMERA_ZOOM=.85;
const landingPad={x:padX,y:padY,rx:layout.pad.rx*W,ry:layout.pad.ry*H};
function add(key,x,y,width,block=true){
 let px=x*W,py=y*H;
 if(key!=='ship'){
  // Expand the no-placement ellipse by each asset's ground footprint and a safety gap.
  const rx=landingPad.rx+width*.52+45,ry=landingPad.ry+width*.23+35;
  let dx=px-landingPad.x,dy=py-landingPad.y,n=Math.hypot(dx/rx,dy/ry);
  if(n<1){if(n<.01){dx=rx;dy=0;n=1}px=landingPad.x+dx/n*1.04;py=landingPad.y+dy/n*1.04}
 }
 objects.push({key,x:px,y:py,width,block})
}
// Shared placements match the approved integrated terrain and landing scene.
for(const object of layout.objects)add(object.key,object.x,object.y,object.width);
add('ship',(landingPad.x+64)/W,(landingPad.y+146)/H,950);
const boundary=layout.boundary;
function inside(x,y){let hit=false;for(let i=0,j=boundary.length-1;i<boundary.length;j=i++){let a=boundary[i],b=boundary[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit}return hit}
// Large rock faces painted into the world plate need collision too.
// Sand, pebbles and low plants are deliberately absent from these shapes.
const terrainWalls=layout.terrainWalls;
function inPolygon(x,y,poly){let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit}return hit}
const terrainPadding=[[0,0],[-24,0],[24,0],[0,-12],[0,12]];
function terrainBlocked(x,y){return terrainWalls.some(p=>terrainPadding.some(([dx,dy])=>inPolygon((x+dx)/W,(y+dy)/H,p)))}
const resourceMasks=new Map();
function isMiningResource(key){
 return key==='quarry_ridge'||key.startsWith('resource_0_')||key.startsWith('resource_2_');
}
function prepareResourceMasks(){
 for(const [key,image] of Object.entries(img)){
  if(!isMiningResource(key))continue;
  const mask=document.createElement('canvas');
  mask.width=96;
  mask.height=Math.max(1,Math.round(96*image.height/image.width));
  const context=mask.getContext('2d',{willReadFrequently:true});
  context.drawImage(image,0,0,mask.width,mask.height);
  resourceMasks.set(key,{width:mask.width,height:mask.height,pixels:context.getImageData(0,0,mask.width,mask.height).data});
 }
}
const footSamples=[[0,0],[-18,0],[18,0],[0,-8],[0,8]];
function touchesResource(object,x,y,height){
 const mask=resourceMasks.get(object.key);
 if(!mask)return true;
 const left=object.x-object.width/2,top=object.y-height;
 return footSamples.some(([dx,dy])=>{
  const px=Math.floor((x+dx-left)/object.width*mask.width);
  const py=Math.floor((y+dy-top)/height*mask.height);
  return px>=0&&py>=0&&px<mask.width&&py<mask.height&&mask.pixels[(py*mask.width+px)*4+3]>96;
 });
}
function free(x,y){
 if(!inside(x/W,y/H)||terrainBlocked(x,y))return false;
 return !objects.some(object=>{
  if(!object.block)return false;
  const image=img[object.key],height=image?object.width*image.height/image.width:object.width;
  if(isMiningResource(object.key)){
   if(x<object.x-object.width/2-18||x>object.x+object.width/2+18||y<object.y-height-8||y>object.y+8)return false;
   return touchesResource(object,x,y,height);
  }
  if(object.key==='tool_storage'){
   // The lower third is a walkable foreground overlap area.
   return x>object.x-object.width/2-18&&x<object.x+object.width/2+18&&y>object.y-height-12&&y<object.y-height/3;
  }
  if(object.key.startsWith('resource_')&&height<STONE_BLOCK_HEIGHT)return false;
  return x>object.x-object.width/2-32&&x<object.x+object.width/2+32&&y>object.y-height-12&&y<object.y+HERO_HEIGHT+12;
 });
}
function objectDepth(object){
 if(object.key==='tool_storage'){
  const image=img[object.key];
  return object.y-object.width*image.height/image.width/3;
 }
 return object.y;
}
function clearSegment(a,b){const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/8));for(let i=0;i<=n;i++){const t=i/n;if(!free(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return false}return true}
const CELL=35,COLS=Math.ceil(W/CELL),ROWS=Math.ceil(H/CELL);
function cell(x,y){return {x:clamp(Math.floor(x/CELL),0,COLS-1),y:clamp(Math.floor(y/CELL),0,ROWS-1)}}
function center(n){return {x:(n.x+.5)*CELL,y:(n.y+.5)*CELL}}
const walkable=new Int8Array(COLS*ROWS);
const neighbors=new Map();
function cellIsFree(x,y){
 if(x<0||y<0||x>=COLS||y>=ROWS)return false;
 const id=y*COLS+x;
 if(!walkable[id])walkable[id]=free((x+.5)*CELL,(y+.5)*CELL)?1:-1;
 return walkable[id]===1;
}
const directions=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
function neighborsOf(n,id){
 if(!neighbors.has(id)){
  const result=[];
  for(const [dx,dy] of directions){
   const x=n.x+dx,y=n.y+dy;
   if(!cellIsFree(x,y))continue;
   if(dx&&dy&&(!cellIsFree(x,n.y)||!cellIsFree(n.x,y)))continue;
   const node={x,y};
   if(clearSegment(center(n),center(node)))result.push([node,dx&&dy?Math.SQRT2:1]);
  }
  neighbors.set(id,result);
 }
 return neighbors.get(id);
}
function route(x,y){
 if(clearSegment(player,{x,y})){
  path=[{x,y}];target={x,y,start:t};status.textContent='이동 중';return;
 }
 const start=cell(player.x,player.y);let end=null,best=Infinity;
 for(let yy=0;yy<ROWS;yy++)for(let xx=0;xx<COLS;xx++){const p=center({x:xx,y:yy}),d=(p.x-x)**2+(p.y-y)**2;if(d<best&&cellIsFree(xx,yy)){end={x:xx,y:yy};best=d}}
 if(!end)return;const id=n=>n.y*COLS+n.x,goal=id(end),open=[start],cost=new Map([[id(start),0]]),prev=new Map(),closed=new Set();
 while(open.length){open.sort((a,b)=>(cost.get(id(a))+Math.hypot(a.x-end.x,a.y-end.y))-(cost.get(id(b))+Math.hypot(b.x-end.x,b.y-end.y)));const n=open.shift(),nid=id(n);if(closed.has(nid))continue;if(nid===goal){const result=[];let at=goal;while(at!==id(start)){result.push(center({x:at%COLS,y:Math.floor(at/COLS)}));at=prev.get(at);if(at===undefined)return}path=result.reverse();const exact=free(x,y)&&Math.hypot(x-center(end).x,y-center(end).y)<CELL?{x,y}:center(end);const endPoint=path[path.length-1]||player;if(clearSegment(endPoint,exact))path.push(exact);target={...(path[path.length-1]||endPoint),start:t};status.textContent='이동 중';return}closed.add(nid);
 for(const [z,distance] of neighborsOf(n,nid)){
  const zid=id(z),value=cost.get(nid)+distance;
  if(!closed.has(zid)&&value<(cost.get(zid)??Infinity)){cost.set(zid,value);prev.set(zid,nid);open.push(z)}
 }
 }
 status.textContent='길이 연결된 바닥을 터치하세요';
}
c.addEventListener('pointerdown',e=>{if(!ready||!window.GAME_START?.started)return;unlockFootsteps();const r=c.getBoundingClientRect(),sx=(e.clientX-r.left)*view.width/r.width,sy=(e.clientY-r.top)*view.height/r.height;if(sy<175)return;route((sx-view.width/2)/CAMERA_ZOOM+camera.x,(sy-view.height/2)/CAMERA_ZOOM+camera.y)});
function draw(key,x,y,w,h){const a=img[key];if(a)g.drawImage(a,x,y,w,h??w*a.height/a.width)}
function render(dt){t+=dt;if(path.length){let budget=250*dt;while(path.length&&budget>0){const p=path[0],dx=p.x-player.x,dy=p.y-player.y,d=Math.hypot(dx,dy);if(d<.5){path.shift();continue}const angle=Math.atan2(dx,dy);player.dir=(Math.round(angle/(Math.PI/4))+8)%8;const amount=Math.min(budget,d),nx=player.x+dx/d*amount,ny=player.y+dy/d*amount;if(!clearSegment(player,{x:nx,y:ny})){path=[];status.textContent='바위를 피해 이동해 주세요';break}player.x=nx;player.y=ny;budget-=amount;steps+=amount;if(amount===d)path.shift()}if(!path.length){status.textContent='가고 싶은 곳을 터치하세요';target.arrived=t}}
 updateFootsteps();camera.x=clamp(player.x,view.width/2/CAMERA_ZOOM,W-view.width/2/CAMERA_ZOOM);camera.y=clamp(player.y-100/CAMERA_ZOOM,view.height/2/CAMERA_ZOOM,H-view.height/2/CAMERA_ZOOM);
 game.dataset.playerX=player.x.toFixed(1);game.dataset.playerY=player.y.toFixed(1);game.dataset.moving=String(path.length>0);
 g.clearRect(0,0,view.width,view.height);g.save();g.translate(view.width/2,view.height/2);g.scale(CAMERA_ZOOM,CAMERA_ZOOM);g.translate(-camera.x,-camera.y);draw('world',0,0,W,H);
 if(target?.arrived!==undefined&&t-target.arrived>=1)target=null;
 if(target){const alpha=target.arrived?clamp(1-(t-target.arrived)/1,0,1):.65;g.save();g.globalAlpha=alpha;for(let i=0;i<3;i++){const phase=((t-target.start)*.75+i/3)%1;g.strokeStyle='#b3ffff';g.fillStyle='rgba(50,225,255,.10)';g.lineWidth=3;g.beginPath();g.ellipse(target.x,target.y,18+phase*32,8+phase*14,0,0,Math.PI*2);g.fill();g.stroke()}g.restore()}
 const sorted=[...objects,{hero:true,y:player.y}].sort((a,b)=>objectDepth(a)-objectDepth(b));for(const o of sorted){if(o.hero){const dir=player.dir;const idle='idle_'+Math.floor(dir/4)+'_'+dir%4;const frame=path.length?'walk_'+dir+'_'+Math.floor(steps/24)%8:idle;const a=img[frame];if(a){const h=150,w=h*a.width/a.height;draw(frame,player.x-w/2,player.y-h,w,h)}}else{const a=img[o.key],h=o.width*a.height/a.width;draw(o.key,o.x-o.width/2,o.y-h,o.width,h)}}g.restore();
 // Approved enlarged top UI is layout-only: counters do not change and controls are inactive.
 draw('ui_mission',20,16,500,190);draw('ui_resources',view.width/2-175,18,550,115);draw('ui_pause',view.width-220,16,88,88);draw('ui_settings',view.width-120,16,88,88);
 g.font='800 31px Stage3Paperlogy';g.fillStyle='#a1fbff';g.fillText('첫 기지 건설',145,64);g.fillStyle='white';g.font='800 27px Stage3Paperlogy';g.fillText('공구창고로 이동하세요',145,103);g.font='800 24px Stage3Paperlogy';g.fillText('준비',420,171);
 g.font='800 31px Stage3Paperlogy';for(const[x,s]of [[748,'0'],[931,'0'],[1110,'120']])g.fillText(s,x+view.width/2-800,89);
}
let painted=false;
function resizeView(){
 const ratio=window.innerWidth/window.innerHeight;
 view.width=Math.max(1600,900*ratio);
 view.height=Math.max(900,1600/ratio);
 const resolution=Math.min(1,1280/window.innerWidth);
 c.width=Math.round(window.innerWidth*resolution);
 c.height=Math.round(window.innerHeight*resolution);
 const scale=c.width/view.width;
 g.setTransform(scale,0,0,scale,0,0);
 painted=false;
}
window.addEventListener('resize',resizeView);
resizeView();
function tick(now){
 const dt=last?Math.min((now-last)/1000,.1):0;last=now;
 if(ready&&!document.hidden&&(!painted||path.length||target)){
  render(window.GAME_START?.started?dt:0);
  painted=true;
 }
 requestAnimationFrame(tick);
}
Promise.all([document.fonts.load('800 24px Stage3Paperlogy'),...Object.entries(window.STAGE3_ASSETS).map(([key,url])=>new Promise((resolve,reject)=>{const a=new Image();a.onload=()=>{img[key]=a;resolve()};a.onerror=()=>reject(Error(key));a.src=url}))]).then(()=>{prepareResourceMasks();ready=true;window.dispatchEvent(new Event('game-ready'));status.textContent='가고 싶은 곳을 터치하세요'}).catch(e=>{status.textContent='이미지를 불러오지 못했어요';window.dispatchEvent(new Event('game-load-error'));console.error(e)});requestAnimationFrame(tick);
})();


