/* Signal / portfolio interaction and native WebGL scenes. No external runtime. */
(function () {
  "use strict";
  const $ = (q, root = document) => root.querySelector(q);
  const $$ = (q, root = document) => Array.from(root.querySelectorAll(q));
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a,b,t) => a + (b-a)*t;
  const ease = x => x*x*(3-2*x);
  const TAU = Math.PI*2;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const compact = matchMedia("(max-width:760px)");
  const fine = matchMedia("(hover:hover) and (pointer:fine)");
  let seed=9174;
  function rand() { seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; }

  // Page controls.
  const menu=$("#menu-toggle"), nav=$("#nav-links");
  function closeMenu(){if(menu&&nav){nav.classList.remove("open");menu.setAttribute("aria-expanded","false");menu.setAttribute("aria-label","Открыть меню");}}
  if(menu&&nav){
    menu.addEventListener("click",()=>{const open=nav.classList.toggle("open");menu.setAttribute("aria-expanded",String(open));menu.setAttribute("aria-label",open?"Закрыть меню":"Открыть меню");});
    nav.addEventListener("click", e=>{if(e.target.closest("a"))closeMenu()});
    document.addEventListener("keydown",e=>{if(e.key==="Escape")closeMenu()});
  }
  let scrollQueued=false, scrollFraction=0;
  const spy=$$("#nav-links a[href^='#']").map(a=>[a,$(a.getAttribute("href"))]).filter(pair=>pair[1]);
  function scrollUpdate(){scrollQueued=false;const max=document.documentElement.scrollHeight-innerHeight;const p=max?scrollY/max:0;const bar=$("#reading-progress");if(bar)bar.style.width=clamp(p)*100+"%";
    scrollFraction=clamp(scrollY/Math.max(1,innerHeight));let active=null;
    for(const pair of spy){if(pair[1].getBoundingClientRect().top<Math.min(220,innerHeight*.35))active=pair[0]}
    for(const [a] of spy) a.classList.toggle("active",a===active);
  }
  addEventListener("scroll",()=>{if(!scrollQueued){scrollQueued=true;requestAnimationFrame(scrollUpdate)}},{passive:true});scrollUpdate();
  const cards=$$(".work[data-type]"), filters=$$("[data-filter]"), search=$("#project-search"), count=$("#project-count"), empty=$("#no-projects");
  let filter="all";
  function updateProjects(){if(!search)return;let n=0;const query=search.value.toLocaleLowerCase("ru").trim();for(const card of cards){const on=(filter==="all"||card.dataset.type===filter)&&(card.textContent.toLocaleLowerCase("ru").includes(query));card.hidden=!on;if(on)n++}if(count)count.textContent=n+" "+(n===1?"проект":n>1&&n<5?"проекта":"проектов");if(empty)empty.hidden=n!==0;filters.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.filter===filter)))}
  filters.forEach(b=>b.addEventListener("click",()=>{filter=b.dataset.filter;updateProjects()}));
  search?.addEventListener("input",updateProjects);
  document.addEventListener("keydown",e=>{if(!search)return;if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();search.focus()}if(e.key==="Escape"&&document.activeElement===search){search.value="";search.blur();updateProjects()}});
  updateProjects();
  // Subtle 3D movement belongs only to project artwork, not links or labels.
  if(fine.matches&&!reduced.matches)for(const el of $$("[data-tilt]")){
    el.addEventListener("pointermove",e=>{const r=el.getBoundingClientRect();const x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;el.style.setProperty("--rx",(-y*7).toFixed(2)+"deg");el.style.setProperty("--ry",(x*10).toFixed(2)+"deg");el.style.setProperty("--px",(x*8).toFixed(1)+"px");el.style.setProperty("--py",(y*8).toFixed(1)+"px")},{passive:true});
    el.addEventListener("pointerleave",()=>{for(const prop of ["--rx","--ry","--px","--py"])el.style.removeProperty(prop)});
  }
  const visibilityObserver=new IntersectionObserver(entries=>entries.forEach(e=>e.target.classList.toggle("visible",e.isIntersecting)),{rootMargin:"40px"});
  $$(".recorder-visual").forEach(el=>visibilityObserver.observe(el));
  const dialog=$("#diploma-dialog"),diplomaImage=$("#diploma-image"),diplomaPdf=$("#diploma-pdf");let diplomaTrigger=null;
  if(dialog&&diplomaImage&&diplomaPdf){
    $$(".diploma-preview").forEach(b=>{b.addEventListener("click",()=>{diplomaTrigger=b;diplomaImage.src=b.dataset.image;diplomaImage.alt=$("img",b)?.alt||"Диплом";diplomaPdf.href=b.dataset.pdf;if(typeof dialog.showModal==="function")dialog.showModal();else location.href=b.dataset.pdf});const img=$("img",b);if(img)img.addEventListener("error",()=>{b.hidden=true})});
    dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close()});dialog.addEventListener("close",()=>diplomaTrigger?.focus());
  }

  // Column-major matrices and indexed surfaces.
  function identity(){return [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}
  function multiply(a,b){const r=new Array(16).fill(0);for(let c=0;c<4;c++)for(let i=0;i<4;i++)for(let k=0;k<4;k++)r[c*4+i]+=a[k*4+i]*b[c*4+k];return r}
  function chain(...mat){return mat.reduce(multiply,identity())}
  function translate(x,y,z){const m=identity();m[12]=x;m[13]=y;m[14]=z;return m}
  function scale(s){return [s,0,0,0,0,s,0,0,0,0,s,0,0,0,0,1]}
  function rx(a){const c=Math.cos(a),s=Math.sin(a);return [1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]}
  function ry(a){const c=Math.cos(a),s=Math.sin(a);return [c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]}
  function rz(a){const c=Math.cos(a),s=Math.sin(a);return [c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]}
  function perspective(fov,aspect,near,far){const f=1/Math.tan(fov/2),q=1/(near-far);return [f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*q,-1,0,0,2*far*near*q,0]}
  function torus(radius,tube,segments=96,sides=20,start=0,length=TAU){
    const p=[],n=[],idx=[];
    for(let i=0;i<=segments;i++){const u=start+i/segments*length,cu=Math.cos(u),su=Math.sin(u);for(let j=0;j<=sides;j++){const v=j/sides*TAU,cv=Math.cos(v),sv=Math.sin(v);p.push((radius+tube*cv)*cu,tube*sv,(radius+tube*cv)*su);n.push(cv*cu,sv,cv*su);if(i<segments&&j<sides){const a=i*(sides+1)+j,b=a+sides+1;idx.push(a,b,a+1,a+1,b,b+1)}}}
    return {p,n,idx}
  }
  function lathe(profile,segments=80){const p=[],n=[],idx=[];for(let i=0;i<profile.length;i++){const [y,r]=profile[i],before=profile[Math.max(0,i-1)],after=profile[Math.min(profile.length-1,i+1)],dy=after[0]-before[0],dr=after[1]-before[1],nn=Math.hypot(dy,dr)||1;for(let j=0;j<=segments;j++){const t=j/segments*TAU,c=Math.cos(t),s=Math.sin(t);p.push(r*c,y,r*s);n.push(dy*c/nn,-dr/nn,dy*s/nn);if(i<profile.length-1&&j<segments){const a=i*(segments+1)+j,b=a+segments+1;idx.push(a,b,a+1,a+1,b,b+1)}}}return {p,n,idx}}
  function sphere(radius,n=32){const profile=[];for(let i=0;i<=n;i++){let a=-Math.PI/2+i/n*Math.PI;profile.push([radius*Math.sin(a),radius*Math.cos(a)])}return lathe(profile,64)}
  function cylinder(r,h){return lathe([[-h/2,0],[-h/2,r*.97],[-h/2+.015,r],[h/2-.015,r],[h/2,r*.97],[h/2,0]],64)}
  const MESH_VERT=[
    "attribute vec3 aPosition; attribute vec3 aNormal;",
    "uniform mat4 uModelView; uniform mat4 uProjection;",
    "varying vec3 vP; varying vec3 vN;",
    "void main(){vec4 p=uModelView*vec4(aPosition,1.0); vP=p.xyz; vN=normalize(mat3(uModelView)*aNormal); gl_Position=uProjection*p;}"
  ].join("\n");
  const MESH_FRAG=[
    "precision mediump float; varying vec3 vP; varying vec3 vN;",
    "uniform vec3 uColor; uniform float uGloss; uniform float uAlpha; uniform float uGlow;",
    "void main(){vec3 N=normalize(vN); vec3 V=normalize(-vP); vec3 L1=normalize(vec3(-.65,.8,1.1)); vec3 L2=normalize(vec3(.8,-.22,.3));",
    "float d=max(dot(N,L1),0.0); float d2=max(dot(N,L2),0.0); float f=pow(1.0-clamp(dot(N,V),0.0,1.0),2.5);",
    "vec3 H=normalize(L1+V); float spec=pow(max(dot(N,H),0.0),mix(12.0,86.0,uGloss)); float spec2=pow(max(dot(N,normalize(L2+V)),0.0),28.0);",
    "vec3 R=reflect(-V,N); float band=pow(max(0.0,1.0-abs(R.y-.28)*4.2),3.0); float stripe=pow(max(0.0,1.0-abs(R.x+.34)*5.0),4.0);",
    "vec3 color=uColor*(.22+.74*d+.25*d2)+vec3(.49,.66,1.0)*f*.33+vec3(.87,.94,1.0)*spec*(.4+.75*uGloss)+vec3(.35,.49,1.0)*spec2*.48;",
    "color+=uGloss*(vec3(.62,.76,1.0)*band*.39+vec3(.36,.50,.88)*stripe*.28); color+=uColor*uGlow;",
    "gl_FragColor=vec4(clamp(color,0.0,1.0),uAlpha);}"
  ].join("\n");
  const POINT_VERT=[
    "attribute vec3 aHome; attribute vec3 aAway; attribute float aSeed;",
    "uniform mat4 uModelView; uniform mat4 uProjection; uniform float uMorph; uniform float uTime; uniform float uDpr; uniform float uMode;",
    "varying float vSeed; varying float vDepth;",
    "void main(){float q=uMorph; if(uMode>.5){q=clamp(uMorph*1.9-aSeed*.9,0.0,1.0);} q=q*q*(3.0-2.0*q);",
    "vec3 p=mix(aHome,aAway,q); if(uMode>.5){float narrow=1.0-.88*sin(q*3.14159265); p.xz*=narrow;} else {p+=vec3(sin(uTime*.38+aSeed*47.0),cos(uTime*.29+aSeed*31.0),sin(uTime*.19+aSeed*51.0))*.035*(.3+q);}",
    "vec4 pos=uModelView*vec4(p,1.0); gl_Position=uProjection*pos; vSeed=aSeed; vDepth=pos.z;",
    "gl_PointSize=clamp((1.0+2.3*aSeed)*uDpr*6.2/max(2.0,-pos.z),1.0,5.5*uDpr);}"
  ].join("\n");
  const POINT_FRAG=[
    "precision mediump float; varying float vSeed; varying float vDepth;",
    "void main(){float r=length(gl_PointCoord-vec2(.5)); if(r>.5) discard; float a=1.0-smoothstep(.14,.5,r); vec3 c=mix(vec3(.22,.42,1.0),vec3(.85,.94,1.0),vSeed); gl_FragColor=vec4(c,a*(.48+.48*vSeed));}"
  ].join("\n");
  class Renderer {
    constructor(canvas){this.canvas=canvas;const gl=canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:false,powerPreference:"low-power"});if(!gl)throw new Error("WebGL unavailable");this.gl=gl;
      this.meshProgram=this.program(MESH_VERT,MESH_FRAG,["aPosition","aNormal"],["uModelView","uProjection","uColor","uGloss","uAlpha","uGlow"]);
      this.pointProgram=this.program(POINT_VERT,POINT_FRAG,["aHome","aAway","aSeed"],["uModelView","uProjection","uMorph","uTime","uDpr","uMode"]);
      gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);
    }
    program(vs,fs,attrs,uniforms){const gl=this.gl;function shader(type,src){const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){const err=gl.getShaderInfoLog(sh);gl.deleteShader(sh);throw new Error(err||"Shader compilation failed")}return sh}
      const v=shader(gl.VERTEX_SHADER,vs),f=shader(gl.FRAGMENT_SHADER,fs),p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p)||"Shader linking failed");return {p,a:Object.fromEntries(attrs.map(s=>[s,gl.getAttribLocation(p,s)])),u:Object.fromEntries(uniforms.map(s=>[s,gl.getUniformLocation(p,s)]))}}
    buffer(data,type= this.gl.ARRAY_BUFFER){const gl=this.gl,b=gl.createBuffer();gl.bindBuffer(type,b);gl.bufferData(type,data,gl.STATIC_DRAW);return b}
    mesh(g){return {pos:this.buffer(new Float32Array(g.p)),normal:this.buffer(new Float32Array(g.n)),idx:this.buffer(new Uint16Array(g.idx),this.gl.ELEMENT_ARRAY_BUFFER),count:g.idx.length}}
    points(home,away,seeds){return {home:this.buffer(new Float32Array(home)),away:this.buffer(new Float32Array(away)),seed:this.buffer(new Float32Array(seeds)),count:seeds.length}}
    attr(i,b,size){const gl=this.gl;if(i<0)return;gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,0,0)}
    resize(){const {canvas:c,gl}=this,r=c.getBoundingClientRect();this.dpr=Math.min(devicePixelRatio||1,compact.matches?1.5:1.8);const w=Math.max(1,Math.round(r.width*this.dpr)),h=Math.max(1,Math.round(r.height*this.dpr));if(c.width!==w||c.height!==h){c.width=w;c.height=h}gl.viewport(0,0,w,h);this.proj=perspective(.76,w/h,.1,40);this.aspect=w/h}
    begin(distance=6.7){const gl=this.gl;this.view=translate(0,0,-distance);gl.depthMask(true);gl.disable(gl.BLEND);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)}
    draw(mesh,model,color,gloss=.75,alpha=1,glow=0){const gl=this.gl,p=this.meshProgram;gl.useProgram(p.p);if(this.pointProgram.a.aSeed>=0)gl.disableVertexAttribArray(this.pointProgram.a.aSeed);this.attr(p.a.aPosition,mesh.pos,3);this.attr(p.a.aNormal,mesh.normal,3);gl.uniformMatrix4fv(p.u.uModelView,false,new Float32Array(multiply(this.view,model)));gl.uniformMatrix4fv(p.u.uProjection,false,new Float32Array(this.proj));gl.uniform3fv(p.u.uColor,color);gl.uniform1f(p.u.uGloss,gloss);gl.uniform1f(p.u.uAlpha,alpha);gl.uniform1f(p.u.uGlow,glow);if(alpha<1){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false)}else{gl.disable(gl.BLEND);gl.depthMask(true)}gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.idx);gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);gl.depthMask(true);gl.disable(gl.BLEND)}
    drawPoints(points,model,morph,time,mode=0){const gl=this.gl,p=this.pointProgram;gl.useProgram(p.p);this.attr(p.a.aHome,points.home,3);this.attr(p.a.aAway,points.away,3);this.attr(p.a.aSeed,points.seed,1);gl.uniformMatrix4fv(p.u.uModelView,false,new Float32Array(multiply(this.view,model)));gl.uniformMatrix4fv(p.u.uProjection,false,new Float32Array(this.proj));gl.uniform1f(p.u.uMorph,morph);gl.uniform1f(p.u.uTime,time);gl.uniform1f(p.u.uDpr,this.dpr);gl.uniform1f(p.u.uMode,mode);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);gl.drawArrays(gl.POINTS,0,points.count);gl.depthMask(true);gl.disable(gl.BLEND)}
  }
  // Each scene keeps its own renderer, but shares a visibility-gated frame loop.
  const scenes=[];let raf=0,lastFrame=0;
  function wake(){if(!raf&&!document.hidden&&scenes.some(s=>s.visible&&!s.lost))raf=requestAnimationFrame(frame)}
  function frame(now){raf=0;const dt=Math.min(.05,Math.max(.001,(now-(lastFrame||now-16))/1000));lastFrame=now;
    for(const s of scenes){if(!s.visible||s.lost)continue;try{s.x=lerp(s.x,s.tx,1-Math.exp(-dt*7));s.y=lerp(s.y,s.ty,1-Math.exp(-dt*7));s.render(now/1000,dt,reduced.matches);s.parent.classList.add("rendered")}catch(err){s.lost=true;s.parent.classList.remove("rendered");console.warn("3D scene fallback:",err)}}
    if(!reduced.matches)wake()
  }
  function scene(canvasId,parentId,build){const canvas=$(canvasId),parent=$(parentId);if(!canvas||!parent)return null;
    let engine;try{engine=new Renderer(canvas)}catch(err){console.warn("3D fallback:",err);parent.classList.add("no-webgl");return null}
    const s={engine,parent,canvas,visible:false,lost:false,x:0,y:0,tx:0,ty:0,render:null};
    try{s.render=build(s)}catch(err){console.warn("3D initialization fallback:",err);parent.classList.add("no-webgl");return null}
    scenes.push(s);
    const resize=()=>{if(!s.lost){s.engine.resize();if(s.visible){try{s.render(performance.now()/1000,.016,reduced.matches);s.parent.classList.add("rendered")}catch(err){s.lost=true;parent.classList.remove("rendered");console.warn(err)}}wake()}};
    engine.resize();new ResizeObserver(resize).observe(parent);
    new IntersectionObserver(([e])=>{s.visible=e.isIntersecting;if(s.visible)wake()},{rootMargin:"80px"}).observe(parent);
    parent.addEventListener("pointermove",e=>{if(!fine.matches||reduced.matches)return;const r=parent.getBoundingClientRect();s.tx=clamp((e.clientX-r.left)/r.width-.5,-.5,.5);s.ty=clamp((e.clientY-r.top)/r.height-.5,-.5,.5)},{passive:true});
    parent.addEventListener("pointerleave",()=>{s.tx=s.ty=0});
    canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();s.lost=true;parent.classList.remove("rendered");parent.classList.add("no-webgl")});
    canvas.addEventListener("webglcontextrestored",()=>{try{s.engine=new Renderer(canvas);s.render=build(s);s.engine.resize();s.lost=false;parent.classList.remove("no-webgl");wake()}catch(err){console.warn(err)}});
    return s
  }
  document.addEventListener("visibilitychange",()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0}else wake()});
  reduced.addEventListener?.("change",wake);

  // Scene 1: Signal. Solid metal / luminous traces / an independent particle cloud.
  let openSignal=false;
  const sigBtn=$("#signal-toggle"),sigStatus=$("#signal-status");
  if(sigBtn)sigBtn.addEventListener("click",()=>{openSignal=!openSignal;sigBtn.setAttribute("aria-pressed",String(openSignal));sigBtn.innerHTML=openSignal?"Собрать <span>−</span>":"Разобрать <span>＋</span>";if(sigStatus)sigStatus.textContent=openSignal?"Пространственная разборка":"Интерактивная 3D-композиция";$("#hero-stage")?.classList.toggle("exploded",openSignal);wake()});
  scene("#signal-canvas","#hero-stage",s=>{
    const r=s.engine;
    const outer=r.mesh(torus(1.66,.075,110,18)),arc=r.mesh(torus(1.36,.16,78,24,.12,TAU*.78)),arcSmall=r.mesh(torus(1.36,.162,28,20,TAU*.83,TAU*.13));
    const ribbon=r.mesh(torus(1.14,.08,92,20)),trace=r.mesh(torus(1.46,.022,100,12)),center=r.mesh(sphere(.63,36)),centerBand=r.mesh(torus(.64,.021,82,10)),thin=r.mesh(torus(1.79,.018,110,10));
    const h=[],a=[],seeds=[],N=compact.matches?1400:2800;
    for(let i=0;i<N;i++){const t=rand()*TAU,v=rand()*TAU,rr=1.78+rand()*.39,rad=.055+rand()*.22;h.push((rr+Math.cos(v)*rad)*Math.cos(t),Math.sin(v)*rad,(rr+Math.cos(v)*rad)*Math.sin(t));const y=rand()*2-1,angle=rand()*TAU,d=1.9+rand()*1.15,j=Math.sqrt(1-y*y)*d;a.push(j*Math.cos(angle),y*d,j*Math.sin(angle));seeds.push(rand())}
    const points=r.points(h,a,seeds);let expanded=0.82,clock=0;
    return (time,dt,still)=>{
      const target=openSignal?1:Math.min(.25,scrollFraction*.3);
      expanded=still?target:lerp(expanded,target,1-Math.exp(-dt*2.5));clock+=still?0:dt;
      const e=ease(clamp(expanded)),tilt=s.y*.48,turn=s.x*.65;
      r.begin(6.55);
      const size=Math.min(1,Math.max(.75,r.aspect/1.05)),base=chain(scale(size),translate(0,-.03,0),rz(-.19+Math.sin(clock*.3)*.04),ry(.20+turn+Math.sin(clock*.31)*.19),rx(1.02+tilt));
      const silver=[.32,.40,.56],blue=[.17,.32,.75],dark=[.035,.061,.12],highlight=[.48,.63,.93];
      r.draw(center,chain(base,ry(clock*.25),scale(1-.12*e)),[.067,.12,.29],.95,1,.06);
      r.draw(centerBand,chain(base,rx(1.56),ry(clock*.25),scale(1+.25*e)),highlight,.85,1,.17);
      r.draw(centerBand,chain(base,rz(1.3),ry(clock*.17),scale(1+.25*e)),blue,.85,1,.21);
      const main=chain(base,translate(0,e*.43,0),ry(clock*.13),rz(e*.23),scale(1+.11*e));
      r.draw(arc,main,silver,.99);r.draw(arcSmall,main,highlight,.94);r.draw(trace,main,blue,.65,1,.45);
      const ring2=chain(base,translate(0,-e*.42,0),rx(-.55-e*.32),rz(.5+e*.3),ry(-clock*.12),scale(1+.16*e));
      r.draw(ribbon,ring2,dark,.99);r.draw(trace,chain(ring2,scale(.78)),[.16,.37,.95],.85,1,.37);
      const external=chain(base,ry(.21+e*.26),rx(.55+e*.36),rz(.65),scale(1+.12*e));
      r.draw(outer,external,[.29,.37,.55],.96);r.draw(thin,chain(external,scale(1.03)),[.30,.49,.99],.55,1,.4);
      r.drawPoints(points,chain(base,rx(.2),ry(clock*.065)),e,still?0:clock);
    }
  });

  // Scene 2: hourglass. A conceptual glass chamber and a staged falling particle simulation.
  let flipRequest=0;
  const flipBtn=$("#hourglass-flip"),hourStatus=$("#hourglass-status");
  if(flipBtn)flipBtn.addEventListener("click",()=>{flipRequest++;if(hourStatus)hourStatus.textContent="Песочные часы перевёрнуты. Отсчёт начат заново.";const par=$("#hourglass-stage");if(par){par.classList.remove("flipped");void par.offsetWidth;par.classList.add("flipped")}wake()});
  scene("#hourglass-canvas","#hourglass-stage",s=>{
    const r=s.engine;
    const profile=[];for(let i=0;i<=60;i++){const y=-1.49+i/60*2.98;const q=Math.abs(y)/1.49;profile.push([y,.065+.76*Math.pow(q,.80)])}
    const glass=r.mesh(lathe(profile,72)),cap=r.mesh(cylinder(.98,.15)),rim=r.mesh(torus(.92,.042,88,14)),rod=r.mesh(cylinder(.038,3.12)),neck=r.mesh(torus(.105,.029,48,12));
    const h=[],a=[],seeds=[],N=compact.matches?700:1400;
    for(let i=0;i<N;i++){const ang=rand()*TAU,rad=Math.sqrt(rand()),v=rand(),topY=.72+v*.69,rr=rad*(.065+.76*Math.pow(topY/1.49,.8))*.83;const bottomY=-1.41+rand()*.53,br=rad*.72*(1-(bottomY+1.41)/.67);h.push(rr*Math.cos(ang),topY,rr*Math.sin(ang));a.push(br*Math.cos(ang+.4),bottomY,br*Math.sin(ang+.4));seeds.push(rand())}
    const points=r.points(h,a,seeds);let elapsed=3,spin=0,flipSeen=0,flipTime=1.2,hasStarted=false;
    return (time,dt,still)=>{
      if(flipSeen!==flipRequest){flipSeen=flipRequest;flipTime=0}
      if(!still){if(flipTime<1.15){flipTime=Math.min(1.15,flipTime+dt);spin=Math.PI*ease(flipTime/1.15);if(flipTime>=1.15){spin=0;elapsed=0}}else{elapsed=Math.min(17,elapsed+dt);spin=0}}else{if(flipTime<1.15){flipTime=1.15;elapsed=0;spin=0}else elapsed=6}
      if(!hasStarted){hasStarted=true;elapsed=still?6:elapsed}
      const morph=clamp(elapsed/17),fit=Math.min(1,r.aspect/.91);
      r.begin(6.95);const base=chain(scale(fit),rz(-.08+spin),rx(.12+s.y*.19),ry(-.4+s.x*.5));
      const metal=[.23,.32,.50],silver=[.45,.57,.77],clear=[.19,.42,.77];
      for(const y of [-1.59,1.59]){r.draw(cap,chain(base,translate(0,y,0)),metal,.97);r.draw(rim,chain(base,translate(0,y+(y<0?.08:-.08),0)),silver,.95)}
      for(const th of [Math.PI*.18,Math.PI*.84,Math.PI*1.5])r.draw(rod,chain(base,translate(.89*Math.cos(th),0,.89*Math.sin(th))),[.125,.17,.30],.95);
      r.draw(neck,base,[.36,.57,.96],.9,1,.25);
      // Sand is drawn before the translucent glass so both material layers are visible.
      r.drawPoints(points,base,morph,time,1);
      r.draw(glass,base,clear,.95,.13,.13);
      for(const y of [-1.32,-.91,.91,1.32]){const rad=.065+.76*Math.pow(Math.abs(y)/1.49,.8);r.draw(rim,chain(base,translate(0,y,0),scale(rad/.92)),[.26,.48,.91],.75,.23,.24)}
    }
  });
})();