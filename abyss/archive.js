(() => {
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = x => Math.max(0, Math.min(1, x));
const pad = n => String(n).padStart(2,'0');
const course = ['#about','#character','#works','#contact'];
const chart = $('.map');
const needle = $('.compass .rose');
const surface = $('#surface');


// An engraved compass card. The four points are the four chapters.
function buildRose(svg, big) {
  let strokes = '';
  const divisions = big ? 120 : 60;
  for (let j=0;j<divisions;j++){
    const end = j % (divisions/12) === 0 ? 80 : j%2 === 0 ? 84 : 87;
    strokes += '<path d="M0 -90V-'+end+'" transform="rotate('+j*360/divisions+')" />';
  }
  let rays = '';
  for(let j=0;j<8;j++){
    const length = j%2 ? 49 : 72;
    rays += '<g transform="rotate('+j*45+')"><path d="M0 -'+length+'L-9 0H9Z" fill="#04101b"/><path d="M0 -'+length+'L-9 0H0Z" fill="currentColor" opacity="'+(j%2 ? .37 : .77)+'"/></g>';
  }
  svg.innerHTML = '<g stroke="currentColor" stroke-width="'+(big ? .42 : 1.28)+'" fill="none">'+
    '<circle r="92" opacity=".77"/><circle r="78"/><circle r="59" opacity=".45"/><circle r="36" opacity=".65"/>'+
    '<g opacity=".8">'+strokes+'</g>'+rays+
    '<g class="needle"><path d="M0 -97L-7 -77H7Z" fill="currentColor"/><path d="M0 -84L-8 0H8Z" fill="#f1d397"/>'+
    '<path d="M0 -84L8 0H0Z" fill="#a17649" stroke="none"/><path d="M0 72L-6 0H6Z" fill="#16333d"/>'+
    '<circle r="10" fill="#04121b"/><circle r="4" fill="currentColor"/></g></g>';
}
buildRose(needle,false);
buildRose($('.routes .rose'),true);
let active = -1;

function setBearing(svg,n) {
  const prev = Number(svg.dataset.angle || 0);
  const delta = ((n*90 - prev)%360 + 540)%360 - 180;
  const angle = prev + (delta === -180 ? 180 : delta);
  if(svg!==needle)$$('.routes a').forEach((a,i)=>a.classList.toggle('bearing',i===n));
  svg.dataset.angle = angle;
  svg.style.setProperty('--course', angle+'deg');
}
function selectSection(n) {
  if (active === n) return;
  active = n;
  setBearing(needle,n);
  $$('.routes a').forEach((el,i)=>{
    if(i===n) el.setAttribute('aria-current','location');
    else el.removeAttribute('aria-current');
  });
}
let requested = false;
function onScroll(){
  requested=false;
  const h=surface.offsetHeight;
  const y=window.scrollY;
  const t=clamp(y/h);
  document.body.classList.toggle('below',t>.24);
  let n=course.reduce((result,id,i)=>$(id).getBoundingClientRect().top<innerHeight*.54 ? i:result,0);
  if (y+innerHeight >= document.documentElement.scrollHeight-4) n=3;
  selectSection(n);
}
function syncScroll(){if(!requested){requested=true;requestAnimationFrame(onScroll)}}
addEventListener('scroll',syncScroll,{passive:true});
addEventListener('resize',syncScroll,{passive:true});
addEventListener('pageshow',syncScroll);
onScroll();

// Only one modal can be open. Native dialog handles Escape and focus return.
const opened = () => $('dialog[open]');
function show(el){
  if (!el.open) el.showModal();
}
$$('dialog').forEach(el=>{
  el.querySelector('.close').onclick=()=>el.close();
  el.addEventListener('click',e=>{
    if(e.target===el && (el.matches('.map,#viewer') || !inside(e,el))) el.close();
  });
});
function inside(e,el){
  const b=el.getBoundingClientRect();
  return e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom;
}
$$('[data-map]').forEach(el=>el.onclick=()=>{
  setBearing($('.routes .rose'),active);
  show(chart);
});
$$('.routes a').forEach((a,i)=>{
  a.onfocus=a.onpointerenter=()=>setBearing($('.routes .rose'),i);
});
const mapRose=$('.routes .rose');
function direction(e){
  const r=mapRose.getBoundingClientRect();
  const dx=e.clientX-r.x-r.width/2,dy=e.clientY-r.y-r.height/2;
  if(Math.hypot(dx,dy)<r.width*.08)return -1;
  return (Math.round(Math.atan2(dx,-dy)*2/Math.PI)+4)%4;
}
mapRose.onpointermove=e=>{
  const n=direction(e);
  if(n>=0)setBearing(mapRose,n);
};
mapRose.onclick=e=>{
  const n=direction(e);
  if(n>=0)$$('.routes a')[n].click();
};
$$('nav a').forEach((a,i)=>{
  a.onpointerenter=()=>setBearing(needle,i);
  a.onpointerleave=()=>setBearing(needle,active);
});
chart.addEventListener('keydown',e=>{
  const i=['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].indexOf(e.key);
  if (i===-1) return;
  e.preventDefault();
  $$('.routes a')[i].focus();
});
let jump=0;
function go(target){
  if(target===surface)target=$('.descent');
  cancelAnimationFrame(jump);
  const from=scrollY, to=Math.min(scrollY+target.getBoundingClientRect().top,document.documentElement.scrollHeight-innerHeight);
  if(reduced.matches || Math.abs(to-from)<2){window.scrollTo({top:to,behavior:'instant'});return;}
  const start=performance.now(), duration=Math.min(target.id==="about" ? 3400 : 1900,1050+Math.abs(to-from)*.83);
  function step(now){
    const f=clamp((now-start)/duration);
    window.scrollTo({top:from+(to-from)*(.5-.5*Math.cos(Math.PI*f)),behavior:'instant'});
    if(f<1)jump=requestAnimationFrame(step);
  }
  jump=requestAnimationFrame(step);
}
['wheel','touchstart','pointerdown','keydown'].forEach(name=>addEventListener(name,()=>cancelAnimationFrame(jump),{passive:true}));
$$('a[href^="#"]').forEach(a=>a.addEventListener('click',e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  const id=a.hash;
  if(opened())opened().close();
  if(location.hash!==id)try{history.pushState(null,'',id)}catch{}
  const target=$(id);
  target.setAttribute('tabindex','-1');
  target.focus({preventScroll:true});
  go(target);
}));
$$('[data-intro]').forEach(button => {
  button.addEventListener('click', () => {
    show($('#intro'));
    $('.intro-layout').scrollTop = 0;
  });
});
$$('[data-sheet]').forEach(btn=>btn.onclick=()=>{
  const n=+btn.dataset.sheet;
  $$('.reading [data-record]').forEach((el,i)=>el.hidden=i!==n);
  $$('.tabs button').forEach((el,i)=>el.setAttribute('aria-pressed',String(n===i)));
  show($('#sheet'));
  $('.reading').scrollTop=0;
});

// Change the order or add a work here. File names are case-sensitive on GitHub.
const works=[
  ['Eclipse of Throne','abyss/works/Effect-03.webp'],
  ['SF','abyss/works/SF.webp'],
  ['Effect','abyss/works/Effect.webp'],
  ['Pantone','abyss/works/pantone.webp'],
  ['Playlist','abyss/works/playlist.webp'],
  ['Untitled','abyss/works/untitle.webp'],
  ['Edit','abyss/works/edit.webp'],
  ['Drink','abyss/works/drink.webp'],
  ['Effect 02','abyss/works/Effect-02.webp'],
  ['Blue Halftone','abyss/works/blue_half_tone.webp']
];
const viewer=$('#viewer'), big=$('#full'), gallery=$('.gallery');
let current=0;
function at(i){return (i+works.length)%works.length}
function updateGallery(i,open=false){
  current=at(i);
  $$('[data-offset]').forEach(button=>{
    const x=at(current+Number(button.dataset.offset)), img=button.querySelector('img');
    button.setAttribute('aria-label',works[x][0]+' 확대');
    img.alt=works[x][0];
    img.loading='lazy';
    img.src=works[x][1];
    if(!reduced.matches)img.animate([{opacity:.45,scale:1.045},{opacity:1,scale:1}],{duration:480,easing:'ease-out'});
  });
  $$('.count').forEach(count=>count.textContent=pad(current+1)+'　/　'+pad(works.length));
  if(open || viewer.open){
    big.alt=works[current][0];
    big.src=works[current][1];
    show(viewer);
  }
}
let swiped=false;
$$('[data-offset]').forEach(el=>el.onclick=()=>{
  if(!swiped)updateGallery(current+Number(el.dataset.offset),true);
});
$$('[data-dir]').forEach(el=>el.onclick=()=>updateGallery(current+Number(el.dataset.dir)));
[gallery,big].forEach(el=>{
  let x,y;
  el.addEventListener('touchstart',e=>{
    swiped=false;
    x=e.touches[0].clientX;y=e.touches[0].clientY;
  },{passive:true});
  el.addEventListener('touchend',e=>{
    const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y;
    if(Math.abs(dx)<42||Math.abs(dx)<1.2*Math.abs(dy)||e.touches.length)return;
    swiped=true;
    updateGallery(current-Math.sign(dx));
    setTimeout(()=>swiped=false,280);
  },{passive:true});
});
addEventListener('keydown',e=>{
  if(!viewer.open && (opened()||!$('#works').contains(document.activeElement)))return;
  if(['ArrowRight','ArrowLeft'].includes(e.key)){
    e.preventDefault();updateGallery(current+(e.key==='ArrowRight'?1:-1));
  }
});
updateGallery(0);

// Fine bubbles drifting up from the temple.
if(!reduced.matches)$$('.drift').forEach(field=>{
  for(let i=0;i<66;i++){
    const b=document.createElement('i');
    b.style.cssText='left:'+100*Math.random()+'%;--size:'+(Math.random()*2.5+.65)+'px;--time:'+
      (9+17*Math.random())+'s;--delay:-'+Math.random()*24+'s;--alpha:'+(Math.random()*.68+.16);
    field.appendChild(b);
  }
  if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{
    for (const node of field.children)node.style.animationPlayState=entry.isIntersecting?'running':'paused';
  }).observe(field);
});

// Use the hair alpha as two anchors, never as a duplicate of the portrait.
// Pre-sampled anchors (one per 64 source pixels) also work with strict file:// canvas rules.
const fallbackL=[0,0,0,0,0,0,0,0,400,418,484,474,482,473,455,455,485,478,462,455,349,0];
const fallbackR=[0,0,990,980,996,1056,1122,1163,1194,1208,1215,1215,1215,1203,1186,1182,1204,1244,1262,1273,1282,1298,1320,1329,1329,1259,1221,1215,1201,1163,1168,1348,0];
function anchors(mask){
  const W=315,H=410;
  const temp=document.createElement('canvas');
  temp.width=W;temp.height=H;
  const ctx=temp.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(mask,0,0,W,H);
  const a=ctx.getImageData(0,0,W,H).data,l=[],r=[];
  for(let y=0;y<H;y++){
    let left=0,right=0;
    for(let x=0;x<W;x++){
      if(a[(y*W+x)*4+3]<105) continue;
      if(x<W/2)left=(x+1)/W;
      else if(!right)right=x/W;
    }
    l.push(left);r.push(right);
  }
  // Smooth the mask boundary across adjacent rows.
  const smooth=(values,i)=>{
    let sum=0,n=0;
    for(let j=Math.max(0,i-7);j<=Math.min(H-1,i+7);j++){
      if(values[j]){sum+=values[j];n++}
    }
    return n?sum/n:0;
  };
  return y=>[smooth(l,Math.floor(y*H)),smooth(r,Math.floor(y*H))];
}
function fallbackAnchors(y){
  const f=y*32, i=Math.floor(f);
  return [fallbackL,fallbackR].map(a=>((a[i]||0)*(1-f+i)+(a[i+1]||0)*(f-i))/1575);
}
async function animateLocks(){
  const img=$('#ophelia'),canvas=$('#motion');
  const ctx=canvas.getContext('2d');
  if(!ctx || !('IntersectionObserver' in window))return;
  const mask=new Image();
  mask.src='abyss/ophelia_hair.webp';
  let getEdges=fallbackAnchors;
  await img.decode();
  try{await mask.decode();getEdges=anchors(mask)}catch{} // Local files may block pixel reads.
  const W=960,H=Math.round(W*2048/1575),band=3;
  canvas.width=W; canvas.height=H;
  const source=document.createElement('canvas');
  source.width=W;source.height=H;
  const base=source.getContext('2d');
  base.imageSmoothingQuality='high';
  base.drawImage(img,0,0,W,H);
  const rows=[];
  const smooth=x=>clamp(x)**2*(3-2*clamp(x));
  for(let y=0;y<H;y+=band){
    const h=Math.min(H-y,band), f=y/H;
    const [l,r]=getEdges(f);
    // The left curl finishes just above the arm. The right one reaches the shoulder.
    const a=l?smooth((f-.25)/.28)*smooth((.647-f)/.064):0;
    const b=r?smooth((f-.19)/.62):0;
    rows.push({y,h,f,L:Math.round(W*(l||.29)),R:Math.round(W*(r||.76)),a,b,x:0,u:0,v:0,w:0});
  }
  let last=0,raf=0,vis=false;
  function frame(ms){
    raf=requestAnimationFrame(frame);
    if(ms-last<1000/26)return;
    const dt=Math.min(.065,(ms-last)/1000);
    last=ms;
    const t=ms/1000;
    ctx.clearRect(0,0,W,H);
    for(const row of rows){
      const {y,h,f,L,R,a,b}=row;
      if(a+b<=.001){ctx.drawImage(source,0,y,W,h,0,y,W,h);continue}
      // Two damped springs follow currents at different depths. Roots stay fixed.
      const tx=a*(13*Math.sin(t*1.05-f*6)+4*Math.sin(t*1.57-f*10));
      const tu=b*(17*Math.sin(t*.89-f*6+1.2)+6*Math.sin(t*1.35-f*9));
      row.v+=((tx-row.x)*25-row.v*8)*dt;
      row.w+=((tu-row.u)*19-row.w*7)*dt;
      row.x+=row.v*dt;row.u+=row.w*dt;
      ctx.drawImage(source,0,y,L,h,row.x,y,L-row.x,h);
      ctx.drawImage(source,L,y,R-L,h,L,y,R-L,h);
      ctx.drawImage(source,R,y,W-R,h,R,y,W-R+row.u,h);
    }
    img.style.opacity='0';
  }
  function update(){
    cancelAnimationFrame(raf);
    if(vis && !document.hidden && !reduced.matches){
      raf=requestAnimationFrame(frame);
    }else{
      img.style.opacity='';ctx.clearRect(0,0,W,H);last=0;
    }
  }
  new IntersectionObserver(([entry])=>{vis=entry.isIntersecting;update()}).observe(canvas);
  document.addEventListener('visibilitychange',update);
  reduced.addEventListener('change',update);
}
animateLocks().catch(()=>{}); // Keep the supplied still portrait when motion is unavailable.

// Sound stays off until the shell is pressed. Ocean noise and original plucked notes.
let ac,master,timer,fade,phrase=0,enabled=false;
const shell=$('#sound');
function createSound(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  ac=new Audio();
  master=ac.createGain();master.gain.value=0;master.connect(ac.destination);
  const noise=ac.createBuffer(1,ac.sampleRate*5,ac.sampleRate);
  const data=noise.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  const sea=ac.createBufferSource(),lp=ac.createBiquadFilter(),hp=ac.createBiquadFilter(),gain=ac.createGain();
  sea.buffer=noise;sea.loop=true;lp.type='lowpass';lp.frequency.value=860;
  hp.type='highpass';hp.frequency.value=115;gain.gain.value=.18;
  sea.connect(hp).connect(lp).connect(gain).connect(master);
  const swell=ac.createOscillator();swell.frequency.value=.108;
  const volume=ac.createGain();volume.gain.value=.10;
  const tone=ac.createGain();tone.gain.value=345;
  swell.connect(volume).connect(gain.gain);swell.connect(tone).connect(lp.frequency);
  swell.start();sea.start();
}
function pluck(freq,time){
  [1,2,3.007,4.01].forEach((harmonic,i)=>{
    const osc=ac.createOscillator(),envelope=ac.createGain();
    osc.frequency.value=freq*harmonic;
    const end=time+[3.9,1.9,.97,.5][i];
    envelope.gain.setValueAtTime(.00001,time);
    envelope.gain.exponentialRampToValueAtTime([.052,.016,.006,.002][i],time+.016);
    envelope.gain.exponentialRampToValueAtTime(.00001,end);
    osc.connect(envelope).connect(master);
    osc.start(time);osc.stop(end+.02);
  });
}
function playPhrase(){
  const sequence=[[50,57,64,65,69],[46,53,60,65,69],[48,55,62,64,67],[45,52,57,62,64]][phrase++%4];
  sequence.forEach((note,i)=>pluck(440*Math.pow(2,(note-69)/12),ac.currentTime+[.09,.51,.92,1.82,2.13][i]));
}
async function audioState(){
  clearTimeout(fade);clearInterval(timer);
  if(!ac)return;
  const playing=enabled&&!document.hidden;
  if(playing){
    await ac.resume();
    if(!enabled||document.hidden)return;
    playPhrase();timer=setInterval(playPhrase,7900);
  }else fade=setTimeout(()=>ac.suspend(),680);
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setTargetAtTime(playing ? .62 : 0,ac.currentTime,.13);
}
shell.onclick=async()=>{
  try{
    if(!ac)createSound();
    enabled=!enabled;
    shell.setAttribute('aria-pressed',String(enabled));
    shell.title='파도와 하프 소리 '+(enabled?'끄기':'켜기');
    await audioState();
  }catch{shell.title='이 환경에서는 소리를 지원하지 않아요';shell.setAttribute('aria-pressed','false')}
};
document.addEventListener('visibilitychange',audioState);

// Choose the default scene on the #surface element: 1 = plankton, 2 = lighthouse, 3 = dolphin.
const sea=$('.tides'), effects=$('#effects'), context=effects.getContext('2d'), island=$('.island'), play=$('.hold');
let scene=0, elapsed=0, entered=0, raf=0, last=0, paused=reduced.matches, onscreen=true, W=0,H=0,waterline=0,lamp=[0,0];
const PI=Math.PI, tau=2*PI;
function radial(x,y,r,rgb,k,stops=[1,.48,.12,.035,0]){
 const ctx=context;
 const g=ctx.createRadialGradient(x,y,0,x,y,r);
 stops.forEach((s,i)=>g.addColorStop([0,.095,.33,.67,1][i],'rgba('+rgb+','+clamp(k*s)+')'));
 ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
}
// Only the initial lighthouse shot gets a meteor. Share the existing animation
// clock so water, glow and type cannot get ahead of one another on a slow frame.
const skyRoot=document.documentElement, titleBox=$('.headline');
let meteorActive=skyRoot.hasAttribute('data-meteor');
const fallAt=.88, splashAt=1.64, typeAt=splashAt+.20, beamAt=2.27, endAt=3.16;
let beamDelay=0,submersion=0;
function splashX(w,h){
 return w*(w/h<=.75 || (w<=700 && h>=w) ? .435 : w/h<=1.1 ? .52 : .60);
}
function revealTitle(){
 if(!meteorActive)return;
 meteorActive=false;
 skyRoot.removeAttribute('data-meteor');
 titleBox.style.removeProperty('--headline-in');
 titleBox.style.removeProperty('--line-in');
}
titleBox.addEventListener('focusin',revealTitle,{once:true});
function meteor(t){
 const c=context, u=Math.min(W,H), pixel=Math.max(.72,Math.min(1.65,u/760));
 const x0=W*.38, y0=Math.max(H*.17,Math.min(62,H*.23));
 const x1=splashX(W,H);
 const y1=waterline+H*.006;
 const flight=clamp((t-fallAt)/(splashAt-fallAt));
 const f=flight*(.28+.72*flight);
 const x=x0+(x1-x0)*f, y=y0+(y1-y0)*f;
 const drift=interval(0,.74,t);
 titleBox.style.setProperty('--headline-in',interval(typeAt,typeAt+1,t).toFixed(3));
 titleBox.style.setProperty('--line-in',interval(2.21,endAt,t).toFixed(3));
 if(t>=splashAt+.86)return;
 c.save();
 c.globalCompositeOperation='lighter';
 // A handful of embers draws inward before the fall.
 if(t<.74){
   c.globalAlpha=interval(0,.13,t)*(1-interval(.43,.74,t));
   for(let i=0;i<17;i++){
     const angle=unit(i+16)*tau+drift*.73;
     const d=(.012+.048*unit(i+38))*(1-drift)*u;
     radial(x0+d*Math.cos(angle),y0+d*Math.sin(angle),pixel*(1.9+unit(i)*2.4),'248,75,68',.75);
   }
 }
 if(t<splashAt+.13){
   const pulse=1+.18*Math.sin(t*11-1.15);
   c.globalAlpha=interval(.04,.52,t)*(1-interval(splashAt,splashAt+.13,t));
   if(f>0){
     const length=Math.min(f,.072+.26*flight);
     const dx=(x1-x0)*length,dy=(y1-y0)*length;
     const g=c.createLinearGradient(x-dx,y-dy,x,y);
     g.addColorStop(0,'#820a2200');g.addColorStop(.6,'#e220394e');
     g.addColorStop(.93,'#ff564fd6');g.addColorStop(1,'#ffe5c3');
     c.strokeStyle=g;
     c.beginPath(); c.moveTo(x-dx,y-dy); c.lineTo(x,y);
     c.lineWidth=pixel*1.55;c.stroke();
     c.save();c.globalAlpha*=.19;c.lineWidth=pixel*5.6;c.stroke();c.restore();
   }
   radial(x,y,pixel*53*pulse,'215,12,42',.43);
   radial(x,y,pixel*19*pulse,'255,35,53',1);
   radial(x,y,pixel*6.4,'255,170,138',1);
   c.fillStyle='#fff1d6';c.beginPath();c.arc(x,y,1.38*pixel,0,tau);c.fill();
   if(t<fallAt){
     c.globalAlpha*=interval(.24,.59,t)*(1-interval(.67,fallAt,t));
     for(const [w,h] of [[1,24],[19,1]])c.fillRect(x-w*pixel/2,y-h*pixel/2,w*pixel,h*pixel);
   }
 }
 // At the actual waterline the red point dissolves into horizontal glints.
 if(t>=splashAt){
   const a=(t-splashAt)/.86;
   c.globalAlpha=1-interval(.04,1,a);
   c.save();c.translate(x1,y1);c.scale(1,.34);
   radial(0,0,(.064+.094*a)*u,'245,36,46',.82);
   c.restore();
   for(let i=0;i<68;i++){
     const d=unit(i+100),s=(unit(i+240)-.5)*(.035+.07*d+.078*a);
     const len=pixel*(1+unit(i+400)*10);
     const lum=(1-d)*(.52+.37*Math.cos(i*11+a*12));
     c.fillStyle='rgba(255,79,68,'+lum+')';
     c.fillRect(x1+u*s-len/2,y1+H*d*(.057+.061*a),len,pixel*.92);
   }
 }
 c.restore();
}
function beacon(t,strength=1){
 const ctx=context, [x,y]=lamp;
 const phase=t*tau/10-.46, dx=-Math.cos(phase), dz=Math.sin(phase);
 const hit=Math.pow(Math.max(0,dz),44);
 const distance=Math.min(W*.65,H*1.26);
 const B=Math.max(.02,Math.abs(dx)),reach=distance*Math.pow(B,.8)*(1+.45*dz);
 const tilt=(y-waterline)*.48*dz-distance*.014;
 const intensity=(.75+.17*dz)*Math.min(1,B*4)*strength;
 ctx.save();
 ctx.globalCompositeOperation='lighter';
 ctx.translate(x,y);
 if(dx<0)ctx.scale(-1,1);
 const g=ctx.createLinearGradient(0,0,reach,0);
 g.addColorStop(0,'#ffe5b3');g.addColorStop(.12,'#ffd79bc2');
 g.addColorStop(.53,'#fcdcae60');g.addColorStop(1,'#ffe2c000');
 ctx.fillStyle=g;
 for(let j=0;j<18;j++){
    const width=distance*(.032+j*.0043)*(1+dz*.6);
    ctx.globalAlpha=intensity*.053*(1-j/24);
    ctx.beginPath();ctx.moveTo(0,-1);ctx.lineTo(reach,tilt-width);ctx.lineTo(reach,tilt+width);ctx.lineTo(0,1);ctx.closePath();ctx.fill();
 }
 ctx.globalAlpha=strength;
 const r=Math.min(W*1.28,H);
 radial(0,0,r*(.105+.19*hit),'255,189,108',.38+.5*hit);
 radial(0,0,r*(.029+.087*hit),'255,224,175',.9);
 radial(0,0,r*(.009+.016*hit),'255,245,214',1);
 ctx.restore();
 // The lantern reflection breaks into short, changing highlights.
 ctx.save();ctx.globalCompositeOperation='lighter';
 ctx.globalAlpha=strength;
 const reachWater=(H-waterline)*(.31+.18*hit);
 for(let j=0;j<124;j++){
   const a=j/124,dist=.018*H+reachWater*a;
   const ox= Math.sin(j*123.466+t*tau/10)*(.0006+.018*a)*W;
   const brightness=(.26+.54*hit)*Math.pow(1-a,1.8)*(.52+.48*Math.sin(4*tau*t/10+37*j));
   ctx.fillStyle='rgba(255,202,120,'+brightness+')';
   ctx.fillRect(x+ox-(.5+.005*a*W),waterline+dist+Math.cos(j*45+t*tau/5)*a*6,2+W*.013*a,1+a*.6);
 }
 ctx.restore();
}
function showScene(n){
  if(scene || n!==2)revealTitle();
  if(n===scene && n!==3)return;
  beamDelay=meteorActive ? beamAt : 0;
  scene=n;entered=elapsed;surface.dataset.scene=String(scene);
  const label=['','Blue Tide','Lighthouse','Dolphin'][n];
  const caption=$('.scenes span');
  if(caption)caption.textContent=label;
  $$('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.mode)===n)));
  paint();
}
function layout(){
  const rect=surface.getBoundingClientRect();
  W=rect.width;H=rect.height;

  const scale=Math.min(devicePixelRatio||1,2,2048/W);
  effects.width=Math.round(W*scale);effects.height=Math.round(H*scale);
  context.setTransform(scale,0,0,scale,0,0);
  paint();
}
function locateBeacon() {
 const rect=surface.getBoundingClientRect();
 const rock=island.getBoundingClientRect();
 lamp=[rock.left-rect.left+rock.width*.6038,rock.top-rect.top+rock.height*.168];
 waterline=sea.getBoundingClientRect().top-rect.top;
}
function paint(){
 if(!W)return;
 locateBeacon();
 context.clearRect(0,0,W,H);
 if(!scene)return;
 const t=elapsed-entered;
 if(meteorActive){
   if(paused || scrollY>5 || reduced.matches || !onscreen ||
      !skyRoot.hasAttribute('data-meteor') || t>=endAt)revealTitle();
   else meteor(t);
 }
 if(scene===2 || surface.dataset.approaching==="true"){
   const level=meteorActive ? interval(beamAt,endAt,t) : 1;
   if(level>0)beacon(Math.max(0,t-beamDelay),level);
 }
 if(scene===2 && !reduced.matches && t>splashAt && submersion<.045){
   const strength=interval(splashAt,splashAt+.4,t)*(1-interval(0,.045,submersion));
   spark(context,splashX(W,H),waterline+.006*H,0,0,strength*.64,
         Math.max(.76,Math.min(1.35,Math.min(W,H)/860)));
 }
 if(scene===3 && surface.dataset.approaching!=="true")leap(reduced.matches && paused && t===0 ? 1.55 : t);
}
function tick(ms){
 if(last)elapsed+=Math.min(90,ms-last)/1000;
 last=ms;paint();raf=requestAnimationFrame(tick);
}
function running(){
 cancelAnimationFrame(raf);last=0;
 const enabled=onscreen&&!document.hidden&&!opened()&&!paused;
 play.setAttribute('aria-pressed',String(paused));
 play.title=paused?'첫 화면 움직임 재생':'첫 화면 움직임 일시 정지';
 play.setAttribute('aria-label',play.title);
 if(enabled){
  sea.muted=true;
  sea.play().catch(error=>{
    if(error.name==='NotAllowedError'&&!paused){paused=true;running()}
  });
  raf=requestAnimationFrame(tick);
 }else sea.pause();
 paint();
}
function switchTo(n){showScene(n);running()}
$$('[data-mode]').forEach(b=>b.onclick=()=>switchTo(Number(b.dataset.mode)));
play.onclick=()=>{paused=!paused;running()};
island.addEventListener('load',layout);
addEventListener('resize',layout);
addEventListener('pageshow',running);
document.addEventListener('visibilitychange',running);
const modalObserver=new MutationObserver(running);
$$('dialog').forEach(d=>modalObserver.observe(d,{attributes:true,attributeFilter:['open']}));
// The temple physically covers a sticky element that can remain in the viewport.
function checkSurface(){
 const visible=scrollY < ($(".descent").offsetHeight-surface.offsetHeight)*.70;
 if(visible!==onscreen){onscreen=visible;running()}
}
addEventListener('scroll',checkSurface,{passive:true});
addEventListener('resize',checkSurface);
checkSurface();
reduced.addEventListener('change',()=>{paused=reduced.matches;running()});
const fromLink=Number(new URLSearchParams(location.search).get('scene'));
layout();
switchTo([1,2,3].includes(fromLink)?fromLink:Number(surface.dataset.scene));
// A bottlenose dolphin crosses the moon path. Its pitch follows the jump tangent.
// Flex in the tail stock lags the thrust, while side fins tuck for the dive.
function bottlenose(c,u){
 const flex=17+5*Math.cos(u*PI*2)+5*Math.sin(PI*3*u);
 const fin=4*Math.cos(PI*u);
 const path=(s,fill,stroke='',width=.65)=>{
   const p=new Path2D(s);
   if(fill){c.fillStyle=fill;c.fill(p)}
   if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p)}
 };
 const ramp=(y0,y1,colors)=>{
   const g=c.createLinearGradient(0,y0,0,y1);
   colors.forEach(([x,t])=>g.addColorStop(x,t));return g;
 };
 c.lineCap='round';c.lineJoin='round';
 const tail=ramp(flex-8,flex+23,[[0,'#53798e'],[.28,'#082233'],[.68,'#030f1f'],[1,'#142737']]);
 path('M-77 '+(flex-3)+' Q-88 '+(flex-18)+' -113 '+(flex-13)+' Q-101 '+(flex-8)+' -94 '+(flex+3)+' Q-105 '+(flex+11)+' -117 '+(flex+20)+' Q-82 '+(flex+18)+' -77 '+(flex+2)+' Z',tail,'#82b9c9',.45);
 path('M38 4 Q26 29 24 37 Q35 36 49 9Z','#03121d');
 const dorsal=ramp(-49,-15,[[0,'#26495d'],[1,'#020d1b']]);
 path('M-27 -11 C-22 -19 -13 -32 -29 -45 Q-9 -46 2 -28 Q7 -21 21 -19 Z',dorsal,'#8dafbf',.48);
 const outline='M-86 '+(flex+3)+' Q-66 '+(flex+1)+' -44 -9 C-24 -19 -5 -21 11 -22 C34 -24 57 -19 72 -10 Q80 -5 81 2 L98 7 Q103 9 99 12 L95 14 Q89 15 77 14 C55 14 32 20 5 15 C-13 12 -28 4 -46 3 Q-67 '+(flex+8)+' -85 '+(flex+8)+'Z';
 const body=ramp(-23,19,[[0,'#5b8399'],[.06,'#183849'],[.23,'#0b2233'],[.49,'#03121f'],[.76,'#112d3f'],[1,'#233f50']]);
 path(outline,body,'#051722',.7);
 c.save();c.clip(new Path2D(outline));
 path('M-81 '+(flex+8)+' Q-52 -7 -18 2 C12 10 41 2 63 8 L100 13 L100 26 L-36 34Z',ramp(3,20,[[0,'#0c2035'],[.84,'#6fa2b2'],[1,'#b4dee4']]));
 path('M-89 '+(flex+2)+' Q-55 -3 -36 -11 Q6 -27 48 -17 Q71 -12 80 2 Q60 -16 12 -15 Q-34 -14 -60 '+(flex*.59+2)+'Z',ramp(-24,-8,[[0,'#c4eafd'],[.33,'#345977'],[1,'#17384414']]));
 path('M-39 -11 Q-19 -20 -5 -20 M6 -21 C23 -23 60 -20 73 -8 M81 2 L96 7',null,'#8fc9db',1.1);
 path('M-21 -13 Q2 -19 28 -18 M38 -15 L46 -13',null,'#9dbac896',.75);
 path('M70 8Q82 13 102 10',null,'#000b14',1);
 c.fillStyle='#00050a';c.beginPath();c.ellipse(65,2,2.5,1.65,.15,0,tau);c.fill();
 c.fillStyle='#bbebfc';c.beginPath();c.arc(65.3,1.4,.54,0,tau);c.fill();c.restore();
 path('M43 5 C35 16 15 21 '+(-5+fin)+' '+(36+fin)+' Q11 '+(42+fin)+' 29 27 Q39 16 48 9Z',ramp(8,37,[[0,'#19394a'],[.28,'#071b2a'],[1,'#000e19']]),'#173449',.58);
 path('M-86 '+(flex+4)+' Q-65 '+flex+' -45 -8',null,'#517e91',.85);
}
function spray(x,y,size,t,entry){
 if(t<0 || t>1.85)return;
 const c=context,fade=clamp(1-t/1.73);
 c.save();
 c.translate(x,y);c.scale(size,size);
 c.globalCompositeOperation='lighter';
 const rand=n=>(Math.sin(n*49.89+51.72)*26769)%1*.5+.5;
 c.lineWidth=.003;
 for(let n=0;n<6;n++){
   c.strokeStyle='rgba(106,226,255,'+(.25*fade*(1-n/7))+')';
   c.beginPath();
   for(let m=0;m<98;m++){
    const a=tau*m/97;
    const x=.1*t+(.15+.57*t+n*.046)*Math.cos(a);
    const y=.02+n*.008+(.045+.04*t)*(1+n/9)*Math.sin(a)+.01*Math.sin(46*x+7*n+t*5);
    if(!m||rand(m*6+n)>.66)c.moveTo(x,y);else c.lineTo(x,y);
   }
   c.stroke();
 }
 // Ballistic droplets at take-off and re-entry with different momentum.
 for(let j=0;j<460;j++){
   const k=entry?j+137:j;
   const age=t-rand(k+43)*.31, speed=(entry?1.74:1.42)*(.2+.8*rand(k+97));
   if(age<=0)continue;
   const vx=(rand(k+301)-.5)*1.86+(entry ? .34:.02),vy=-speed;
   const dx=(rand(k+23)-.5)*.34+vx*age,dy=vy*age+1.99*age*age;
   if(dy>.05)continue;
   c.lineWidth=.002+rand(k+90)*.009;
   c.strokeStyle='rgba(163,226,255,'+fade*(.24+.74*rand(k+87))+')';
   c.beginPath();c.moveTo(dx,dy);
   c.lineTo(dx+.014*vx,dy+.014*(vy+4.1*age));c.stroke();
 }
 c.scale(1,.23);radial(.06*t,.01,.48+.43*t,'55,195,230',.63*fade*fade);
 c.restore();
}
function leap(t){
 const c=context;
 // Single leap, then leave the water undisturbed.
 const dt=(t%15)-.69;
 if(dt<-.22||dt>3.5)return;
 const narrow=W/H<.95;
 const length=narrow?Math.min(.247*W,.157*H):Math.min(.125*W,.203*H);
 const d=length*2.32,j=length*.85;
 const x0=(narrow ? .51:.711)*W-d/2;
 const line=waterline+(H-waterline)*(narrow ? .139:.15);
 const u=dt/1.72,x=x0+d*u,y=line-4*j*u*(1-u);
 const angle=Math.atan2(4*j*(2*u-1),d);
 spray(x0,line,length,dt+.12,false);
 if(u>-.17&&u<1.2){
  c.save();c.beginPath();c.rect(0,0,W,line+1);c.clip();
  c.translate(x,y);c.rotate(angle);
  c.scale(length/211,length/211);
  bottlenose(c,u);c.restore();
  c.save();c.globalCompositeOperation='lighter';
  // Water carried off the flukes splits into droplets and falls back.
  for(let i=0;i<110;i++){
   const age=u-((i*23)%111)/280;
   if(age<=0)continue;
   const q=u-age,phi=Math.atan2(4*j*(2*q-1),d);
   const ax=x0+d*q-length*.42*Math.cos(phi)+(age*1.75+.061*Math.sin(i*207))*length;
   const ay=line-4*j*q*(1-q)-length*.42*Math.sin(phi)+(-1.3+q*2.7+.34*Math.cos(i*21))*age*length+3.56*j*age*age;
   if(ay>=line)continue;
   c.fillStyle='rgba(191,241,255,'+.69*clamp(1-age*1.7)+')';
   c.beginPath();c.arc(ax,ay,(.0017+(i%7)*.00072)*length,0,tau);c.fill();
  }
  c.restore();
 }
 spray(x0+d,line,length,dt-1.53,true);
}


// Native scroll drives the camera in a single sticky viewport.
const descent = $('.descent');
const opening = $('.opening-type');
const templePanel = $('.temple-panel');
const templeMatte = $('.temple');
const templeCopy = $('.about-text');
const subSurface = $('.subsurface');
const foamCrest = $('.crest');
const impactCanvas = $('.entry-bubbles');
const orbitalFrame = $('.star-frame');
const starMatte = $('.star-matte');
const orbit = $('.star-journey');
const strait=$('.strait'), swimmer=$('.siren'), swimmerCtx=swimmer.getContext('2d');
const returning=$('.returning-star'), returnCtx=returning.getContext('2d');
const dragon=$('.dragon'), iris=$('.iris-light'), contact=$('#contact');

const starCanvas = $('.star-dust');
const impactContext = impactCanvas.getContext('2d');
const starContext = starCanvas.getContext('2d');
const ridge = [.56,.52,.49,.41,.44,.51,.54,.57,.60,.62,.63,.65,.63,.60,.58,.52,.50];
const mobileLayout = matchMedia('(max-aspect-ratio: 3/4)');
const blend = (start,end,position) => start+(end-start)*position;
function interval(from,to,x) {
  const f=clamp((x-from)/(to-from));
  return f*f*(3-2*f);
}
function unit(seed){
  const h=Math.sin(seed*127.1+311.7)*43758.5453;
  return h-Math.floor(h);
}
const flecks=Array.from({length:176},(_,i)=>({
  x:unit(3*i+1), y:unit(3*i+2), depth:.14+.86*unit(3*i+3),
  rotation:unit(i+700)*Math.PI*2
}));
let viewportWidth=0, viewportHeight=0, diveRange=0, orbitStart=0;
let sectionFrame=0, previousDive=-1, previousSpace=-1;

function sizeFilmCanvas(canvas,ctx){
  if(!ctx)return;
  const ratio=Math.min(devicePixelRatio||1,1.6,2048/viewportWidth);
  canvas.width=Math.round(viewportWidth*ratio);
  canvas.height=Math.round(viewportHeight*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
}

// Carry the same warm centre through water and space. A zero-length tail
// leaves a single point when it is resting on the horizon or in the iris.
function spark(c,x,y,tx,ty,alpha,size){
 if(alpha<=0)return;
 c.save();c.translate(x,y);c.globalAlpha=clamp(alpha);
 c.globalCompositeOperation='lighter';
 const length=Math.hypot(tx,ty);
 if(length>1){
   const trail=c.createLinearGradient(-tx,-ty,0,0);
   trail.addColorStop(0,'#60072400');
   trail.addColorStop(.52,'#ac0b253e');
   trail.addColorStop(.92,'#ff3d4fbb');
   trail.addColorStop(1,'#ffe0bd');
   c.strokeStyle=trail;c.lineCap='round';
   c.beginPath();c.moveTo(-tx,-ty);c.lineTo(0,0);
   c.lineWidth=size*1.45;c.stroke();
   c.save();c.globalAlpha*=.16;c.lineWidth=4.5*size;c.stroke();c.restore();
   for(let i=1;i<=10;i++){
     const f=unit(i+11)*.87+.08, scatter=(1+8*f)*size;
     const r=(1-.68*f)*(.6+unit(i+33))*size;
     c.fillStyle='rgba(255,118,93,'+(.62*(1-f))+')';
     c.beginPath();c.arc(-tx*f+Math.sin(i*6.7)*scatter,-ty*f+Math.cos(i*5.1)*scatter,r,0,tau);c.fill();
   }
 }
 const glow=c.createRadialGradient(0,0,0,0,0,44*size);
 glow.addColorStop(0,'#fff4cb');glow.addColorStop(.044,'#ffac90');
 glow.addColorStop(.092,'#ff423eff');glow.addColorStop(.20,'#ff163774');
 glow.addColorStop(.54,'#c600242a');glow.addColorStop(1,'#86001c00');
 c.fillStyle=glow;c.fillRect(-44*size,-44*size,88*size,88*size);
 c.fillStyle='#fff7e7';c.beginPath();c.arc(0,0,1.6*size,0,tau);c.fill();
 c.restore();
}

// The camera overtakes the splash as the crest crosses it. Once underwater
// it slows down and sinks towards the steps, away from the Archive copy.
let seaLine=.54;
function drawSunkenSpark(c,w,h,p){
 const small=compact, approach=interval(0,.53,p), fall=interval(.43,.615,p);
 const depth=interval(.56,.98,p);
 const x=blend(splashX(w,h)-.035*w*approach,(small?.78:.496)*w,depth)
          +.029*w*Math.sin(depth*PI);
 const y=h*(seaLine+.006+.069*approach+(.378-seaLine-.075)*fall
          +depth*(small?.27:.405));
 const fade=interval(0,.045,p)*(1-interval(.913,1,p));
 const foam=1-.88*interval(.49,.549,p)*(1-interval(.56,.628,p));
 const speed=Math.sin(PI*depth);
 const sz=Math.max(.81,Math.min(1.48,Math.min(w,h)/790));
 spark(c,x,y,(small?.052:-.018)*w*speed,h*.049*speed,
       fade*foam*(.62+.36*interval(.34,.71,p)),sz*(1+.09*Math.sin(p*42)));
}

// Calculate the pupil from the original 1983 × 793 artwork after CSS cover
// cropping. The destination and its light use the very same pixel.
let compact=false,eyeX=0,eyeInset=0,arrivalTop=0,orbitEnd=0;
const spotRadius=116;
function measureStar(){
 const rect=dragon.getBoundingClientRect(), box=contact.getBoundingClientRect();
 const css=getComputedStyle(dragon);
 const factor=Math.max(rect.width/1983,rect.height/793);
 const px=parseFloat(css.getPropertyValue('--crop-x'))/100;
 const py=parseFloat(css.getPropertyValue('--crop-y'))/100;
 const x=(rect.width-1983*factor)*px+1460*factor;
 const y=(rect.height-793*factor)*py+430*factor;
 iris.style.left=x+'px';iris.style.top=y+'px';
 eyeX=rect.left+x;eyeInset=rect.top-box.top+y;
 // Even with a short footer the meteor must be seated before the last scroll.
 arrivalTop=Math.max(Math.max(viewportHeight,innerHeight)-box.height+13,
             Math.min(.21*viewportHeight,.588*viewportHeight-eyeInset));
 orbitEnd=box.top+scrollY;
 const ratio=Math.min(2,devicePixelRatio||1),side=spotRadius*2;
 returning.style.width=returning.style.height=side+'px';
 returning.width=returning.height=Math.round(side*ratio);
 returnCtx.setTransform(ratio,0,0,ratio,0,0);
}
function placeStar(x,y,tx,ty,alpha,size){
 if(alpha<.002){returning.hidden=true;return}
 const r=spotRadius;
 returning.hidden=false;
 returning.style.transform='translate3d('+(x-r).toFixed(2)+'px,'+(y-r).toFixed(2)+'px,0)';
 returnCtx.clearRect(0,0,r*2,r*2);
 spark(returnCtx,r,r,tx,ty,alpha,size);
}
function drawReturn(top){
 const w=viewportWidth,h=viewportHeight, start=(scrollY+h-orbitStart)/h;
 if(reduced.matches || start<=.6){
   returning.hidden=true;
   iris.style.setProperty('--iris','0');iris.classList.remove('landed');
   return;
 }
 // Keep the trajectory outside the pictures and controls in Visual Archive.
 const crossing=interval(.65,compact?1.29:1.405,start);
 const onEdge=interval(.58,1,crossing);
 const coast=interval(1.26,Math.max(1.35,(orbitEnd-orbitStart)/h+.39),start);
 const lane=compact?.957:.962;
 const enter=.60*h, f=clamp((enter-top)/Math.max(1,enter-arrivalTop));
 const lock=interval(.91,.99,f);
 iris.style.setProperty('--iris',String(lock));
 iris.classList.toggle('landed',f>=1);
 if(f>=1){returning.hidden=true;return}
 const scale=Math.max(.8,Math.min(1.45,Math.min(w,h)/750));
 const bend=interval(.20,.78,f),taper=1-interval(.73,.946,f);
 const approach=interval(.06,.95,f);
 const targetY=top+eyeInset;
 const routeX=w*blend(compact?.45:.515,lane,crossing);
 const x=blend(routeX,eyeX,bend);
 const routeY=h*(.385+.076*crossing+.022*coast);
 const y=blend(routeY,targetY,approach)-h*.064*Math.sin(PI*approach);
 const flight=Math.sin(PI*crossing),turn=Math.sin(PI*bend);
 const tx=(flight*53-turn*48)*scale;
 const ty=(16+flight*11+turn*19-10*onEdge*(1-approach))*taper*scale;
 const alpha=interval(.61,.824,start)*(1-lock)*(1-.4*onEdge*(1-approach));
 placeStar(x,y,tx,ty,alpha,scale*(1.08-.38*onEdge+.62*approach));
}

// A distant swimmer, drawn as a shadow. The tail narrows along a travelling
// curve, so the stroke reaches the flukes later than the hips.
function merfolk(c,phase){
 const silhouette='#00121d',edge='#041d29';
 function shape(outline,colour=silhouette){
   c.fillStyle=colour;c.fill(new Path2D(outline));
 }
 const sin=Math.sin,cos=Math.cos;
 const angle=phase*tau,roll=sin(angle),follow=sin(angle-1.25);
 const spine=u=>({
    x:-180*u,
    y:11*sin(PI*u)+9*u+Math.pow(u,1.36)*39*sin(angle-u*3.45)+6*roll*(1-u)
 });
 const left=[],right=[];
 for(let i=0;i<=36;i++){
   const u=i/36,p=spine(u),a=spine(Math.max(0,u-.01)),b=spine(u+.01);
   const r=6+17*(1-interval(.08,.89,u))+1.15*sin(PI*u*2);
   const rot=Math.atan2(a.y-b.y,a.x-b.x);
   left.push([p.x+r*sin(rot),p.y-r*cos(rot)]);
   right.push([p.x-r*sin(rot),p.y+r*cos(rot)]);
 }
 const end=spine(1),base=spine(.89);
 c.save();c.translate(end.x,end.y);
 c.rotate(.56*Math.atan2(base.y-end.y,base.x-end.x)+.17*sin(angle-4.15));
 const high=-55+12*follow,low=48+13*follow;
 // Two thin, ragged-edged lobes share the same peduncle.
 shape('M6 -6 C-21 -8 -24 -35 -62 '+high+' Q-84 '+(high-8)+' -112 '+(high+4)+
       ' C-77 '+(high+6)+' -78 -33 -53 -22 Q-70 -27 -76 -30 C-52 -12 -50 -18 -34 -6 Q-52 -11 -58 -9 Q-35 -4 -28 3 L0 7Z',edge);
 shape('M5 -5 C-38 -13 -56 -48 -97 '+(high+3)+' Q-78 '+(high+8)+' -62 -27 Q-52 -15 -34 -6 C-53 -8 -55 13 -76 '+(low-1)+
       ' Q-47 '+(low-4)+' -29 26 Q-15 9 6 6Z');
 shape('M-7 3 Q-33 15 -46 29 Q-60 '+low+' -90 '+(low+6)+' Q-59 '+(low+9)+' -30 27 Q-36 39 -56 '+(low+7)+' C-16 40 -16 13 5 4Z',edge);
 c.restore();
 const fin=spine(.41);
 c.save();c.translate(fin.x,fin.y);
 c.rotate(Math.atan2(spine(.31).y-spine(.51).y,36));
 shape('M34 -13 C10 -18 -15 -47 -55 -35 C-37 -35 -38 -24 -21 -20 L-45 -24 Q-21 -18 -21 -9 L20 1 Z',edge);
 shape('M36 3 C27 21 9 36 -26 32 Q-4 40 11 33 Q-2 44 -18 44 Q23 44 40 16Z',edge);
 c.restore();
 c.fillStyle=silhouette;c.beginPath();c.moveTo(...left[0]);
 for(const p of left)c.lineTo(...p);
 for(let i=right.length-1;i>=0;i--)c.lineTo(...right[i]);
 c.closePath();c.fill();

 // Shoulder, far arm, wrist and fingers. The hand lags the arm's rotation.
 c.save();c.translate(78,-26);c.rotate(.13*follow+.254);
 shape('M-4 -10 Q15 -11 27 -7 L46 -6 C61 -11 69 -6 85 -6 L96 -10 Q100 -11 103 -10 L112 -8 Q114 -7 109 -7 L101 -7 L114 -5 Q115 -3 105 -3 L110 -2 Q108 0 99 -1 L95 -1 Q95 1 99 2 Q95 4 88 0 Q73 0 50 6 Q35 11 17 8 Q-3 10 -6 4 Z',edge);
 c.restore();
 // Continuous line of back and chest, neck and a face in profile.
 shape('M-9 '+(-22+6*roll)+' Q17 '+(-24+roll*4)+' 32 -29 C50 -36 64 -51 83 -49 Q97 -47 101 -55 L119 -41 Q108 -33 111 -30 Q96 -29 86 -16 C72 -8 56 -12 42 0 Q31 13 19 '+(18+roll*5)+' Q8 '+(23+roll*6)+' -10 '+(22+6*roll)+'Z');
 c.save();c.translate(116,-51);c.rotate(.07+.07*roll);
 shape('M-19 3 C-26 -10 -14 -23 0 -21 Q15 -21 17 -8 L16 -4 L20 2 Q21 4 17 4 L16 7 L14 8 Q15 10 13 11 L12 14 Q12 20 1 16 L-15 13Z');
 // Locks stream into separate, tapering tips.
 shape('M16 -6 Q6 -11 4 -7 Q-2 -2 -12 1 Q-20 6 -33 -1 Q-47 -9 -60 -2 Q-57 -11 -47 -14 Q-36 -17 -24 -20 Q2 -31 12 -17 Q20 -11 20 -2Z');
 for(let i=0;i<10;i++){
   const a=-16+i*1.4, x=-44-unit(i+531)*52, y=a+9*sin(i*1.64+angle*.63)-13*unit(i+74);
   const flick=y+11*sin(i+angle*.72-1.7)+8;
   shape('M-5 '+a+' C-26 '+(a-15)+' '+(x*.49)+' '+(y+16)+' '+x+' '+flick+
         ' C'+(x*.63)+' '+(y+24)+' -29 '+(a-6)+' -7 '+(a+9)+'Z',i<3?edge:silhouette);
 }
 c.restore();
 // The nearer arm is swept back, partly framing the empty water below.
 c.save();c.translate(73,-28);c.rotate(-.35+.14*roll);
 shape('M-11 -7 Q-18 10 -28 23 C-38 29 -40 34 -53 40 Q-57 42 -65 42 Q-69 44 -62 45 L-74 54 Q-77 57 -71 55 L-65 52 L-72 58 Q-71 60 -65 56 L-58 51 Q-55 51 -50 46 C-37 41 -27 40 -18 34 Q-2 25 10 6 Q16 -12 0 -13Z');
 c.restore();
}

let straitMid=0,shoalHeight=0;
function measureSwimmer(){
 const rect=swimmer.getBoundingClientRect();
 const ratio=Math.min(devicePixelRatio||1,1.65,2200/viewportWidth);
 straitMid=rect.top+scrollY+rect.height*.5;
 shoalHeight=rect.height;
 swimmer.width=Math.round(viewportWidth*ratio);
 swimmer.height=Math.round(shoalHeight*ratio);
 swimmerCtx.setTransform(ratio,0,0,ratio,0,0);
}
let lastSwim=-1;
function swim(){
 const h=viewportHeight,w=viewportWidth;
 const f=reduced.matches?0:clamp((scrollY+.99*h-straitMid)/(.98*h));
 if(f===lastSwim)return;
 lastSwim=f;
 const c=swimmerCtx;
 c.clearRect(0,0,w,shoalHeight);
 if(f<=0 || f>=1)return;
 const visible=interval(.01,.31,f)*(1-interval(.67,1,f));
 const p=blend(f,interval(0,1,f),.32), beat=1.58*p+.07;
 const x=blend(.048,.942,p)*w;
 const y=shoalHeight*(.55-.095*Math.sin(PI*p)+.021*Math.cos(beat*tau));
 const length=Math.min(w*(compact?.55:.264),shoalHeight*2.02,530);
 const scale=length*(.83+.17*Math.sin(PI*p))/480;
 c.save();
 c.translate(x,y);
 c.scale(scale,scale);
 c.rotate(.046+.09*Math.sin(beat*tau-.38));
 // A few trapped bubbles trail off the two fins.
 for(let i=0;i<24;i++){
   const t=unit(i+200);
   const bx=-155-225*t,by=7+49*Math.sin(i+beat*2.1)-54*t;
   const r=.8+2.2*unit(i+420);
   c.strokeStyle='rgba(171,231,239,'+(.30*(1-t))+')';
   c.lineWidth=1.14;c.beginPath();c.arc(bx,by,r,0,tau);c.stroke();
 }
 merfolk(c,beat);
 c.restore();
 // Fade the whole silhouette as one so that overlapping joints stay hidden.
 c.save();c.globalCompositeOperation='destination-in';
 c.fillStyle='rgba(0,0,0,'+visible+')';c.fillRect(0,0,w,shoalHeight);c.restore();
}

function drawEntryBubbles(progress){
  if(!impactContext)return;
  const ctx=impactContext;
  const w=viewportWidth, h=viewportHeight;
  ctx.clearRect(0,0,w,h);
  if(!reduced.matches && progress>0 && progress<1)drawSunkenSpark(ctx,w,h,progress);
  if(reduced.matches || progress<=.50 || progress>=.91)return;
  const phase=clamp((progress-.50)/.41);
  const density=interval(0,.26,phase)*(1-interval(.70,1,phase));
  for(const particle of flecks){
    const drift=phase*phase*(.62+particle.depth*.45);
    const y=(particle.y+1.04-drift)%1*h;
    const x=(particle.x+Math.sin(phase*2.2+particle.rotation)*.016)*w;
    const radius=(.44+particle.depth**4*3.4)*Math.min(w/700,1.28);
    ctx.strokeStyle='rgba(152,228,241,'+(density*(.15+.5*particle.depth))+')';
    ctx.lineWidth=Math.min(.96,radius*.37);
    ctx.beginPath();ctx.ellipse(x,y,radius,radius*.91,particle.rotation,0,tau);ctx.stroke();
    ctx.fillStyle='rgba(212,249,255,'+.78*density*particle.depth+')';
    ctx.beginPath();ctx.arc(x-radius*.3,y-radius*.57,Math.max(.39,radius*.22),0,tau);ctx.fill();
  }
}

function paintWaterline(progress){
  if(progress<=0 || progress>=1){
    foamCrest.style.visibility='hidden';
    templePanel.style.clipPath=progress>=1?'none':'inset(100% 0 0)';
    return;
  }
  foamCrest.style.visibility='visible';
  const h=viewportHeight;
  const band=Math.min(viewportWidth*.26,h*.43);
  const front=blend(h+band*.13,-band*1.12,progress);
  foamCrest.style.height=band+'px';
  foamCrest.style.transform='translate3d(0,'+front+'px,0)';
  // Each vertex follows the opaque middle of the supplied breaking-wave texture.
  const contour=ridge.map((fraction,i)=>{
    const x=((i+.5)/ridge.length*1.06-.03)*100;
    return x.toFixed(3)+'% '+(front+band*fraction).toFixed(2)+'px';
  });
  const left=front+band*ridge[0],right=front+band*ridge[ridge.length-1];
  templePanel.style.clipPath='polygon(0 '+left+'px,'+contour.join(',')+',100% '+right+'px,100% 100%,0 100%)';
}

function drawDive(progress){
  submersion=progress;
  const quiet=reduced.matches;
  const approach=quiet?0:interval(0,.53,progress);
  const plunge=quiet?0:interval(.44,.67,progress);
  const shoreShift=viewportHeight*(.035*approach-.48*plunge);
  const width=viewportWidth;
  const portrait=width<viewportHeight;
  surface.style.setProperty('--cloud-scale',String(1+(portrait ? .72 : .21)*approach));
  surface.style.setProperty('--horizon-dy',shoreShift+'px');
  surface.style.setProperty('--land-dx',(-width*(portrait ? .18 : .20)*approach)+'px');
  surface.style.setProperty('--land-scale',String(1+(portrait?2.95:2.05)*approach));
  surface.style.setProperty('--sky-dx',(-width*.035*approach)+'px');
  surface.style.setProperty('--sea-width',(width*.44*approach)+'px');
  surface.dataset.approaching=String(progress>.12);
  const titleVisibility=1-interval(.035,.30,progress);
  opening.style.opacity=titleVisibility;
  opening.style.transform=quiet?'none':'translateY('+(-viewportHeight*.064*approach)+'px)';
  opening.inert=progress>.30;
  const entry=interval(.495,.652,progress);
  if(quiet){
    templePanel.style.clipPath='none';
    templePanel.style.opacity=interval(.17,.76,progress);
  }else{
    templePanel.style.opacity=1;
    paintWaterline(entry);
  }
  const arrival=quiet?1:interval(.63,.91,progress);
  templeMatte.style.opacity=arrival;
  // A shift smaller than the top overscan leaves no exposed edge.
  templeMatte.style.transform=quiet?'none':'translateY('+(1-arrival)*viewportHeight*.031+'px) scale('+(1+(1-arrival)*.08)+')';
  subSurface.style.transform='translateY('+(-interval(.59,.93,progress)*viewportHeight*.09)+'px) scale(1.13)';
  const read=quiet?interval(.35,.79,progress):interval(.82,.985,progress);
  templeCopy.style.opacity=read;
  templeCopy.style.transform='translateY('+((1-read)*(quiet?0:24))+'px)';
  templePanel.inert=read<.6;
  if(read>.95 && document.activeElement===$('#about')){
    const heading=$('#about-title');
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
  }
  drawEntryBubbles(progress);
  if(onscreen)paint();
}

function drawSpace(position){
  const transition=interval(.03,.88,position);
  const drift=reduced.matches?0:position;
  starMatte.style.opacity=transition;
  starMatte.style.transform=reduced.matches?'none':'scale('+(1.07-.07*transition)+') translateY('+((1-transition)*2.1)+'%)';
  if(!starContext)return;
  const ctx=starContext, w=viewportWidth,h=viewportHeight;
  ctx.clearRect(0,0,w,h);
  if(position<=0 || position>=1.99)return;
  for(const particle of flecks){
    const depth=particle.depth;
    const y=((particle.y+2.6-drift*(.11+depth*.22))%1)*h;
    const x=(particle.x+Math.sin(drift*1.4+particle.rotation)*.017*(1-transition))*w;
    const radius=(.55+2.8*depth**3)*(1-.66*transition);
    const alpha=(.21+.53*depth)*(.38+.62*transition)*interval(0,.26,position)*(1-interval(1.42,1.99,position));
    if(alpha<.004)continue;
    if(transition<.93 && depth>.42){
      ctx.lineWidth=.72;
      ctx.strokeStyle='rgba(152,227,240,'+(1-transition)*alpha+')';
      ctx.beginPath();ctx.arc(x,y,radius,0,tau);ctx.stroke();
    }
    const tint=depth>.84?'199,221,255':'151,224,232';
    ctx.fillStyle='rgba('+tint+','+alpha+')';
    ctx.beginPath();ctx.arc(x,y,Math.max(.47,radius*.66),0,tau);ctx.fill();
    if(depth>.955 && transition>.5){
      ctx.fillRect(x-.37,y-3.6,.75,7.2);
      ctx.fillRect(x-3.1,y-.34,6.2,.68);
    }
  }
}
function renderPassage(){
  sectionFrame=0;
  const contactTop=contact.getBoundingClientRect().top;
  const shadow=1-interval(.12,.85,1-contactTop/viewportHeight);
  contact.style.setProperty('--shadow',reduced.matches ? '0':String(shadow));
  const dive=clamp(scrollY/Math.max(1,diveRange));
  const space=Math.max(0,Math.min(2,(scrollY+viewportHeight-orbitStart)/(viewportHeight*1.21)));
  if(dive!==previousDive){drawDive(dive);previousDive=dive}
  if(space!==previousSpace){drawSpace(space);previousSpace=space}
  swim();
  drawReturn(contactTop);
}
function requestPassage(){
  if(!sectionFrame)sectionFrame=requestAnimationFrame(renderPassage);
}
function measurePassage(){
  viewportWidth=surface.clientWidth;
  viewportHeight=surface.clientHeight;
  diveRange=descent.offsetHeight-viewportHeight;
  orbitStart=orbit.getBoundingClientRect().top+scrollY;
  compact=mobileLayout.matches || (viewportWidth<=700 && viewportWidth<=viewportHeight);
  seaLine=parseFloat(getComputedStyle(surface).getPropertyValue('--line'))/100;
  measureStar();
  measureSwimmer();
  lastSwim=-1;
  sizeFilmCanvas(impactCanvas,impactContext);
  sizeFilmCanvas(starCanvas,starContext);
  previousDive=previousSpace=-1;
  renderPassage();
}
addEventListener('scroll',requestPassage,{passive:true});
addEventListener('resize',measurePassage);
addEventListener('pageshow',measurePassage);
reduced.addEventListener('change',measurePassage);
if('ResizeObserver' in window){
  const sectionSize=new ResizeObserver(measurePassage);
  sectionSize.observe(descent);
  sectionSize.observe(strait);
  sectionSize.observe(orbit);
  sectionSize.observe(contact);
  sectionSize.observe(dragon);
  sectionSize.observe($('#character'));
}
measurePassage();

})();
