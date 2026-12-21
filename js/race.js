(() => {
  const race = document.getElementById("race");
  const stage = race.querySelector(".stage");
  const course = document.querySelector(".course");
  const canvas = document.getElementById("lane");
  const ctx = canvas.getContext("2d");
  const slides = [...document.querySelectorAll(".splits > div")];
  const [prev, next] = document.querySelectorAll(".race-heading button");
  const counter = document.getElementById("counter");
  const rail = course.querySelector("input");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const end = slides.length - 1;
  const { PI, sin, cos } = Math;
  const limit = n => Math.max(0, Math.min(n, 1));
  const mix = (a, b, t) => a + (b-a)*t;
  const smooth = n => limit(n)**2 * (3-2*limit(n));
  const along = ([x,y], angle, length) => [x+length*cos(angle), y+length*sin(angle)];
  let w, h, surface, scale, position = 0, target = 0, slide = -1;
  let swimmerX, swimmerY, blockX, frame, visible, last = 0;

  function path(d, color, width = 0) {
    const p = new Path2D(d);
    if (width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(p);
    } else {
      ctx.fillStyle = color;
      ctx.fill(p);
    }
  }
  function oval(x,y,rx,ry,color) {
    ctx.beginPath();
    ctx.ellipse(x,y,rx,ry,0,0,2*PI);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function gradient(y1,y2,...colors) {
    const g = ctx.createLinearGradient(0,y1,0,y2);
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    return g;
  }
  function local([x,y], rotation, draw) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(rotation);
    draw();
    ctx.restore();
  }

  // All joints are relative to the hip. Each limb is a fixed-length segment.
  const skin = "#e59776", shade = "#b96b58", suit = "#211f32", gold = "#ffd04e";
  function leg(thigh, shin, foot, far) {
    const knee = along([0,0],thigh,49);
    const ankle = along(knee,shin,51);
    const color = far ? shade : skin;
    local(ankle, foot, () => {
      path("M-5 -4 Q2 -6 8 -4 L22 -1 Q27 1 22 4 L8 4 Q-6 8 -6 1Z", color);
    });
    local(knee,shin,()=>{
      path("M-5 -6 C12 -8 21 -6 32 -5 L52 -4 L52 4 C35 3 24 11 10 9 Q-7 9 -5 -6Z",color);
      oval(0,0,8,7.5,color);
    });
    local([0,0],thigh,()=>{
      path("M-9 -13 Q15 -17 46 -8 L46 8 Q20 15 -2 16 Q-15 14 -9 -13Z",far?"#10131f":suit);
      if (!far) path("M41 -8 L41 8",gold,2);
    });
  }

  function arm(upper, lower, hand, far, gripping) {
    const color = far ? shade : skin;
    const elbow = along([0,0],upper,33);
    const wrist = along(elbow,lower,29);
    local([0,0],upper,()=>{
      path("M-7 -6 Q1 -12 15 -8 L34 -5 L34 5 Q20 7 9 8 Q-8 11 -7 -6Z",color);
    });
    oval(...elbow,5.6,5.6,color);
    local(elbow,lower,()=>{
      path("M-2 -5 Q9 -7 18 -5 L30 -3 L30 3 Q21 3 10 6 Q-1 7 -2 4Z",color);
    });
    local(wrist,hand,()=>{
      path(gripping ? "M-2 -3 Q10 -5 10 1 L10 7 Q9 11 6 8 L5 4 L-2 3Z" :
        "M-2 -3 L7 -4 L20 -1 Q23 1 19 2 L8 4 L1 3Z",color);
    });
  }

  function head(angle,roll) {
    local(along([0,0],angle,24),roll,()=>{
      // Side profile, goggles and Waterloo cap.
      path("M-10 6 L-10 -8 L13 -6 L14 1 L18 6 L14 7 L12 13 Q10 18 4 16 L-5 12Z",skin);
      oval(-12,-8,8,8,"#0d1017");
      path("M-16 5 C-25 -16 -7 -23 6 -17 Q16 -14 16 -5 L3 -1 Q-2 0 -4 9 L-13 11Z","#0d1119");
      path("M-16 1 L11 0","#282135",1.65);
      path("M6 -3 L16 -4 L17 1 Q15 6 8 4Z","#232638");
      path("M9 -1 L16 -2 L14 2 L10 2Z",gold);
      ctx.fillStyle=gold;
      ctx.textAlign="center";
      ctx.font="bold 13px 'Space Mono', monospace";
      ctx.fillText("W",-2,-4);
    });
  }

  // Shoulder and elbow angles for catch, pull, push, high-elbow recovery and entry.
  const stroke = [[0,0],[4,17],[24,70],[73,103],[132,121],[169,163],
                  [198,183],[235,136],[277,39],[309,16],[337,12],[360,0]];
  function crawl(cycle) {
    const n=(cycle%1)*(stroke.length-1), i=Math.floor(n);
    const angle = j => mix(stroke[i][j],stroke[i+1][j],n-i)*PI/180;
    const lower=angle(1);
    return [angle(0),lower,lower+.18*sin(cycle*PI*2)];
  }

  function athlete(p) {
    const push=smooth(p/.18);
    const air=limit((p-.18)/.48);
    const entry=limit((p-.66)/.34);
    // Six full cycles bring the near hand forward for the wall touch.
    const cycle=Math.max(0,p-.89)*6/(end-.89);
    const swim=smooth((p-.88)/.22);
    const kick=cycle*6*PI;
    // Pivot on the front toes until takeoff, then follow a ballistic arc.
    const stride=mix(1.125,2.67,push), reach=mix(81,99.9,push);
    const toe=mix(.52,2.67,smooth((p-.1)/.08));
    const hipStart=-23*cos(toe)-reach*cos(stride);
    let y=-81-23*sin(toe)-reach*sin(stride)-62*air+226*air*air;
    let torso=.36-.64*push+.8*air;
    if (p>.66) {
      y=mix(y,9,smooth(entry)) + 14*sin(PI*entry) + 2.2*swim*cos(cycle*4*PI);
      torso=mix(.52,-.21,smooth(entry*1.6)) + .14*smooth((entry-.6)/.4);
    }
    const takeoff=w<720 ? 136 : 124 + w*.054/scale;
    const travel=hipStart + 445*air + 340*Math.max(0,p-.66);
    const finish=w/scale-165;
    const cruise=Math.min(takeoff+36,finish*.62);
    const launch=takeoff-20-reach*cos(stride)-48*push;
    const screen=mix(launch,cruise,air)+(finish-cruise)*Math.max(0,(p-1)/(end-1));
    swimmerX=screen*scale;
    swimmerY=surface+y*scale;
    blockX=(screen-travel)*scale;
    const shoulder=along([0,0],torso,67);
    const straight=PI+torso;
    const bend=Math.acos((reach*reach+49*49-51*51)/(2*49*reach));
    const frontThigh=stride-bend;
    const frontShin=stride+Math.acos((reach*reach+51*51-49*49)/(2*51*reach));
    const trail=smooth(air*3);
    const startArm=mix(1.76,-.28,push);
    const swimmersArm = far => {
      let angles;
      if (p<.18) {
        const a=startArm+(far ? .12 : 0)*(1-push);
        angles=[a,mix(1.41,-.28,push),mix(2.85,-.28,smooth(push*2))];
      } else if (p<.82) {
        angles=[torso,torso,torso];
      } else {
        const first=smooth((p-.82)/.15);
        angles=crawl(cycle+(far ? .5*first : 0)).map(a=>a+torso*(1-first));
      }
      local(shoulder,0,()=>arm(...angles,far,p<.035));
    };
    return () => local([swimmerX/scale,y],0,()=>{
      for (const far of [true,false]) {
        const phase=kick+(far?PI:0);
        const flutter=smooth((p-.75)/.22);
        const thigh=mix(far?mix(1.27,2.5,push):frontThigh,straight,trail);
        const shin=mix(far?mix(2.8,2.88,push):frontShin,straight,trail);
        const foot=mix(far ? mix(.8,2.8,push) : toe,straight,trail);
        leg(thigh+.16*flutter*sin(phase),shin+.28*flutter*sin(phase-.68),
            foot+.34*flutter*sin(phase-1),far);
      }
      swimmersArm(true);
      local([0,0],torso,()=>{
        path("M-9 -13 C4 -27 42 -20 66 -11 L76 3 Q66 17 49 14 Q38 9 17 15 Q-11 23 -14 6Z",suit);
        path("M-3 -12 Q20 -12 57 -4",gold,2);
      });
      const neck=torso+.36*(1-push)-.28*swim;
      local(shoulder,neck,()=>{
        path("M-10 -9 Q6 -9 18 -8 L20 8 L-6 8Z",skin);
        path("M-9 -9 L-3 8",suit,4);
      });
      local(shoulder,0,()=>head(neck,1.21+.12*(1-push)+torso*.55-.45*swim));
      swimmersArm(false);
    });
  }

  function startingBlock() {
    local([blockX/scale,0],0,()=>{
      path("M-104 -71H-24L-40 -21H-91Z","#e0eaf0");
      path("M-108 -79H0V-71H-108Z",suit);
      path("M-99 -79V-103L-68 -79Z","#a6bbc6");
      path("M-108 -78H0",gold,3);
      ctx.fillStyle=suit;
      ctx.textAlign="center";
      ctx.font="bold 39px 'Space Mono', monospace";
      ctx.fillText("4",-66,-33);
    });
  }

  // Feather the water and deck into the page, keeping the swimmer fully opaque.
  function pool(time) {
    ctx.clearRect(0,0,w,h);
    ctx.save();
    ctx.translate(0,surface);
    const depth=h-surface-38;
    const start=Math.max(0,blockX-11*scale);
    ctx.beginPath();
    for(let x=start;x<w+4;x+=3){
      const y=2.2*sin(x*.05+time+position*5);
      ctx.lineTo(x,y);
    }
    ctx.strokeStyle="#6ebdce";
    ctx.lineWidth=1.6;
    ctx.stroke();
    ctx.lineTo(w,depth);
    ctx.lineTo(start,depth);
    ctx.fillStyle=gradient(0,depth,"#bce9f3","#e9f8fc","#ffffff00");
    ctx.fill();
    if(blockX>-20) {
      const edge=blockX-11*scale;
      ctx.fillStyle=gradient(-20*scale,depth,"#cbdce4","#e6eff486","#ffffff00");
      ctx.fillRect(0,-20*scale,edge,depth+20*scale);
    }
    const fade=ctx.createLinearGradient(0,0,w,0);
    fade.addColorStop(0,"transparent");
    fade.addColorStop(.11,"black");
    fade.addColorStop(.89,"black");
    fade.addColorStop(1,"transparent");
    ctx.globalCompositeOperation="destination-in";
    ctx.fillStyle=fade;
    ctx.fillRect(0,-surface,w,h);
    ctx.restore();
  }

  function wake(p) {
    const entry=smooth((p-.55)/.035);
    if (!entry) return;
    const splash=entry*(1-smooth((p-.7)/.14));
    const swim=smooth((p-.78)/.22);
    ctx.save();
    ctx.translate(swimmerX,surface);
    ctx.scale(scale,scale);
    const origin=splash>0 ? 138-228*limit((p-.55)/.19) : -95;
    for(let i=0;i<12;i++){
      const t=(i*.618+p*4)%1;
      const y=-4*t*(1-t)*(splash*38+swim*15)*(.7+.3*sin(i*8));
      oval(origin+(sin(i*31)*42-32)*t,y,2,2.5,"#76c9dbbe");
    }
    ctx.restore();
  }

  function render(time) {
    const drawAthlete=athlete(position);
    ctx.lineCap="round";
    ctx.lineJoin="round";
    pool(time);
    ctx.save();
    ctx.translate(0,surface);
    ctx.scale(scale,scale);
    if(blockX>-20) startingBlock();
    drawAthlete();
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation="source-atop";
    ctx.fillStyle=gradient(surface,surface+120,"#3baac522","#2b94b820","#2389a500");
    ctx.fillRect(0,surface,w,h-surface);
    const wall=w+(340*(end-position)-16)*scale;
    ctx.strokeStyle="#ffffffad";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    for(let x=Math.max(0,blockX-10*scale);x<Math.min(w+5,wall);x+=4){
      ctx.lineTo(x,surface+4+2.2*sin(x*.05+time+position*5));
    }
    ctx.stroke();
    ctx.restore();
    wake(position);
    if(wall<w) {
      ctx.fillStyle=gradient(surface-25,surface+85,"#23455d","#6893ac","#6893ac00");
      ctx.fillRect(wall,surface-25,w-wall,110);
      ctx.fillStyle="#faca38";
      ctx.fillRect(wall,surface-25,w-wall,9);
    }
  }

  function resize(){
    w=course.clientWidth;
    h=course.clientHeight;
    surface=h-(w<720 ? 116 : 132);
    scale=w<720 ? Math.min(.50,w/675) : Math.min(.69,w/1375);
    const dpr=Math.min(devicePixelRatio,2);
    canvas.width=w*dpr;
    canvas.height=h*dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    render(0);
  }

  function showProgress() {
    const step=Math.round(position);
    if(step!==slide) {
      const old=slide;
      slide=step;
      slides.forEach((el,i)=>el.hidden=i!==step);
      counter.textContent=[step+1,slides.length].map(n=>String(n).padStart(2,"0")).join(" / ");
      rail.setAttribute("aria-valuetext",slides[step].innerText.replaceAll("\n"," "));
      if(!reduced.matches && old>=0) slides[step].animate([
        {opacity:.1, transform:"translateX("+Math.sign(step-old)*30+"px)"},
        {opacity:1,transform:"translateX(0)"}
      ],{duration:260,easing:"ease-out"});
    }
    const progress=position/end;
    rail.value=Math.round(progress*1000);
    rail.style.setProperty("--position",progress*100+"%");
    prev.disabled=target<=0;
    next.disabled=target>=end;
  }
  function tick(now){
    const dt=Math.min(.05,(now-last)/1000);
    last=now;
    if(position!==target){
      const diff=target-position;
      const delta=dt*Math.max(position<1 ? .66 : .8,Math.abs(diff)*1.15);
      position=Math.abs(diff)<=delta ? target : position+Math.sign(diff)*delta;
      showProgress();
    }
    render(now/1000);
    frame=requestAnimationFrame(tick);
  }
  // Scrolling the page is what moves the race: the stage stays pinned until the
  // swimmer has passed every highlight. Other controls scroll the page too.
  function follow(direct=false){
    const track=race.getBoundingClientRect(), box=stage.getBoundingClientRect();
    target=limit((box.top-track.top)/(track.height-box.height))*end;
    if(direct || reduced.matches) position=target;
    showProgress();
    if(reduced.matches) render(0);
  }
  function go(value, direct=false){
    const track=race.getBoundingClientRect(), box=stage.getBoundingClientRect();
    const offset=limit(value/end)*(track.height-box.height);
    const top=scrollY+track.top+offset-parseFloat(getComputedStyle(stage).top);
    scrollTo({top, behavior:direct ? "instant" : "auto"});
    if(direct) follow(true);
  }
  prev.addEventListener("click",()=>go(Math.max(0,Math.ceil(target-.01)-1)));
  next.addEventListener("click",()=>go(Math.min(end,Math.floor(target+.01)+1)));
  rail.addEventListener("input",()=>go(Number(rail.value)/1000*end,true));
  rail.addEventListener("keydown",e=>{
    const actions={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1};
    if(!actions[e.key]) return;
    e.preventDefault();
    go(Math.round(target)+actions[e.key]);
  });
  course.addEventListener("wheel",e=>{
    if(e.ctrlKey || (!e.shiftKey && Math.abs(e.deltaX)<=Math.abs(e.deltaY))) return;
    const delta=e.deltaX || e.deltaY;
    if((target<=0 && delta<0) || (target>=end && delta>0)) return;
    e.preventDefault();
    scrollBy({top:delta*(e.deltaMode===1 ? 16 : 1), behavior:"instant"});
  },{passive:false});

  let drag;
  course.addEventListener("pointerdown",e=>{
    if(e.button!==0 || e.target.closest("a,.rail")) return;
    const box=course.getBoundingClientRect();
    const x=e.clientX-box.left, y=e.clientY-box.top;
    const onSwimmer=x>swimmerX-125*scale && x<swimmerX+165*scale && Math.abs(y-swimmerY)<98*scale;
    drag={x:e.clientX, start:position, swipe:e.pointerType==="touch" && !onSwimmer};
    course.setPointerCapture(e.pointerId);
  });
  course.addEventListener("pointermove",e=>{
    if(!drag) return;
    const distance=e.clientX-drag.x;
    const direction=drag.swipe ? -1 : 1;
    const span=drag.swipe ? w*.7 : w*.74/end;
    go(drag.start+distance*direction/span,true);
  });
  course.addEventListener("lostpointercapture",()=>drag=null);
  function sync(){
    cancelAnimationFrame(frame);
    last=performance.now();
    if(reduced.matches) position=target;
    showProgress();
    render(0);
    if(visible && !reduced.matches) frame=requestAnimationFrame(tick);
  }
  reduced.addEventListener("change",sync);
  new ResizeObserver(resize).observe(course);
  new IntersectionObserver(([entry])=>{ visible=entry.isIntersecting; sync(); }).observe(course);
  for(const type of ["scroll","resize"]) addEventListener(type,()=>follow(),{passive:true});
  resize();
  follow(true);
  sync();
})();
