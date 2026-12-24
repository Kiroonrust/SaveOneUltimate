// Lightweight perspective rays that drift toward the current focus point.
export function initFlowBackground() {
  const canvas = document.getElementById('flow-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let w=0,h=0,dpr=1,points=[],raf=0,last=0,pointer={x:innerWidth/2,y:innerHeight/2,seen:false},touchTimer=0;
  const spacing=42;
  function resize(){dpr=Math.min(devicePixelRatio||1,2);w=innerWidth;h=innerHeight;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);canvas.style.width=`${w}px`;canvas.style.height=`${h}px`;ctx.setTransform(dpr,0,0,dpr,0,0);points=[];for(let y=spacing/2;y<h;y+=spacing)for(let x=spacing/2;x<w;x+=spacing)points.push({x,y,phase:Math.random()*6.28});}
  function move(e){pointer.x=e.clientX;pointer.y=e.clientY;pointer.seen=true;}
  function touch(e){const t=e.touches?.[0];if(t){pointer.x=t.clientX;pointer.y=t.clientY;pointer.seen=true;clearTimeout(touchTimer);touchTimer=setTimeout(()=>{pointer.seen=false;},4500);}}
  function stop(){if(raf){cancelAnimationFrame(raf);raf=0;}ctx.clearRect(0,0,w,h);}
  function frame(time){raf=0;if(document.hidden||reduced.matches)return;if(time-last<30){raf=requestAnimationFrame(frame);return;}last=time;ctx.clearRect(0,0,w,h);const focusX=pointer.seen?pointer.x:w/2+Math.sin(time*.00018)*w*.035,focusY=pointer.seen?pointer.y:h/2+Math.cos(time*.00016)*h*.035;ctx.lineWidth=.8;
    for(const p of points){const dx=focusX-p.x,dy=focusY-p.y,d=Math.hypot(dx,dy)||1,near=Math.max(0,1-d/Math.max(w,h)*.72),flow=near*5.4,wiggle=Math.sin(time*.00055+p.phase)*.9;const ux=dx/d,uy=dy/d;const len=1.1+flow;const bend=wiggle*(.35+near);const ex=p.x+ux*len-uy*bend,ey=p.y+uy*len+ux*bend;const alpha=.1+near*.22;ctx.strokeStyle=`rgba(94,231,240,${alpha})`;ctx.beginPath();ctx.moveTo(p.x-ux*.55,p.y-uy*.55);ctx.lineTo(ex,ey);ctx.stroke();if(near>.74){ctx.fillStyle=`rgba(255,179,71,${(near-.74)*.2})`;ctx.fillRect(p.x-.65,p.y-.65,1.3,1.3);}}
    raf=requestAnimationFrame(frame);
  }
  function update(){if(document.hidden||reduced.matches)stop();else if(!raf){last=0;raf=requestAnimationFrame(frame);}}
  resize();addEventListener('resize',resize,{passive:true});addEventListener('pointermove',move,{passive:true});addEventListener('touchmove',touch,{passive:true});document.addEventListener('visibilitychange',update);reduced.addEventListener?.('change',update);update();
}
