/* Orthographic globe with a great-circle arc between the active airports. */
(function () {
  'use strict';
  const R=Math.PI/180;
  let route=null, coasts=[],canvas,ctx,visible=false,lon=0,lat=0,drag=null,scheduled=0,observer;
  const unit=([lo,la])=>[Math.cos(la*R)*Math.sin(lo*R),Math.sin(la*R),Math.cos(la*R)*Math.cos(lo*R)];
  function position(vector) {
    const [x,y,z]=vector, cs=Math.cos(lon*R),sn=Math.sin(lon*R),cl=Math.cos(lat*R),sl=Math.sin(lat*R);
    const xx=x*cs-z*sn,zz=x*sn+z*cs;
    return [xx,y*cl-zz*sl,y*sl+zz*cl];
  }
  const coastVectors=()=>coasts.map(ring=>ring.map(unit));
  let vectors=[];
  function prepare(el,rings) {
    canvas=el;ctx=el.getContext('2d');coasts=rings||[];vectors=coastVectors();
    canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,lon,lat};canvas.setPointerCapture(e.pointerId)});
    canvas.addEventListener('pointermove',e=>{if(!drag)return;lon=drag.lon-(e.clientX-drag.x)*.4;lat=Math.max(-85,Math.min(85,drag.lat+(e.clientY-drag.y)*.35));request()});
    const end=()=>{drag=null};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
    canvas.addEventListener('keydown',e=>{const step=8;const keys={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,step],ArrowDown:[0,-step]};
      if(keys[e.key]){e.preventDefault();lon+=keys[e.key][0];lat=Math.max(-85,Math.min(85,lat+keys[e.key][1]));request()}});
    if('ResizeObserver' in window){observer=new ResizeObserver(request);observer.observe(canvas)}else window.addEventListener('resize',request);
  }
  function choose(a,b) {
    route=a&&b?[unit([a[4],a[3]]),unit([b[4],b[3]]),a[0],b[0]]:null;
    if(route){const [x,y,z]=route[0].map((p,i)=>p+route[1][i]);lon=Math.atan2(x,z)/R;lat=Math.atan2(y,Math.hypot(x,z))/R;}
    request();
  }
  function request(){if(visible&&ctx&&!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;draw()})}
  function show(on){visible=on;request()}
  function draw(){
    if(!canvas||!ctx||!visible)return;
    const bounds=canvas.getBoundingClientRect(),w=bounds.width,h=bounds.height;
    if(w<1||h<1)return;
    const scale=Math.min(2,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);}
    ctx.setTransform(scale,0,0,scale,0,0); ctx.clearRect(0,0,w,h);
    const cx=w*.52, cy=h*.5, radi=Math.min(h*.43,w*.34);
    function xy(v,alt=1){const [x,y,z]=position(v);return [cx+x*radi*alt,cy-y*radi*alt,z];}
    const sky=ctx.createRadialGradient(cx,cy,radi*.92,cx,cy,radi*1.26);sky.addColorStop(0,'#a4de7b39');sky.addColorStop(1,'#a4de7b00');
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    const earth=ctx.createRadialGradient(cx-radi*.38,cy-radi*.4,1,cx+10,cy+8,radi*1.18);
    earth.addColorStop(0,'#3a6e51');earth.addColorStop(.65,'#1a4c38');earth.addColorStop(1,'#08291f');
    ctx.fillStyle=earth;ctx.beginPath();ctx.arc(cx,cy,radi,0,Math.PI*2);ctx.fill();
    function line(points,color,width=1) {ctx.beginPath();let pen=false;for(const p of points){const [x,y,z]=xy(p);if(z>=0){if(pen)ctx.lineTo(x,y);else ctx.moveTo(x,y);pen=true;}else pen=false;}ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
    for(let n=-60;n<=60;n+=30){const pts=[];for(let i=-180;i<=180;i+=4)pts.push(unit([i,n]));line(pts,'#c5e5a628',.7)}
    for(let n=-180;n<180;n+=30){const pts=[];for(let i=-90;i<=90;i+=3)pts.push(unit([n,i]));line(pts,'#c5e5a628',.7)}
    for(const ring of vectors)line(ring,'#bfdba47a',1.1);
    ctx.strokeStyle='#bbd7a784';ctx.lineWidth=1;ctx.beginPath();ctx.arc(cx,cy,radi,0,2*Math.PI);ctx.stroke();
    if(!route)return;const [start,finish]=route;
    const angle=Math.acos(Math.min(1,Math.max(-1,start.reduce((v,n,i)=>v+n*finish[i],0)))),sn=Math.sin(angle);
    ctx.beginPath();let pen=false;
    for(let i=0;i<=80;i++){const t=i/80,alpha=sn>1e-6?Math.sin((1-t)*angle)/sn:1-t,beta=sn>1e-6?Math.sin(t*angle)/sn:t;
      const vect=start.map((a,j)=>alpha*a+beta*finish[j]);const [x,y,z]=xy(vect,1+.13*Math.sin(Math.PI*t));
      if(z>0){if(pen)ctx.lineTo(x,y);else ctx.moveTo(x,y);pen=true;}else pen=false;}
    ctx.strokeStyle='#d4f983';ctx.lineWidth=2;ctx.stroke();
    const ends=[xy(start),xy(finish)];
    ends.forEach(([x,y,z],i)=>{if(z<0)return;ctx.fillStyle='#e0fe9b';ctx.beginPath();ctx.arc(x,y,3.5,0,2*Math.PI);ctx.fill();
      const name=route[2+i];ctx.font='600 12px ui-monospace,monospace';const bw=ctx.measureText(name).width+8;
      const px=x-bw/2,py=y+(i===0?-21:8);ctx.fillStyle='#0a2b20';ctx.fillRect(px,py,bw,15);ctx.fillStyle='#e9facf';ctx.textAlign='center';ctx.fillText(name,x,py+11.5);});
  }
  window.FareGlobe={prepare,choose,show};
})();
