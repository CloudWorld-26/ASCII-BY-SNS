/*
 * ASCII by SNS 2.0
 * Plain JS, no libraries. MIT licensed.
 */
(() => {
  "use strict";

  // ── Style definitions ──────────────────────────────────────────────────────
  const STYLES = {
    classic: {
      ramp:    "  .:-~=+*?!7%8@0",
      bgRamp:  " .,:;~-",
      bg:      "#050505",
      paper:   false,
      tint:    null,          // use photo colour
      bloom:   true,
      glitchAmt: 0,
    },
    matrix: {
      ramp:    " .:;+=xX$&@#",
      bgRamp:  " .:;0|1",
      bg:      "#000a00",
      paper:   false,
      tint:    [0, 255, 80],
      bloom:   true,
      glitchAmt: 0,
    },
    neon: {
      ramp:    "  .~+*!%@0",
      bgRamp:  " .:~*",
      bg:      "#08000f",
      paper:   false,
      tint:    null,
      neonPalette: [[255,0,200],[0,220,255],[255,80,0],[120,0,255]],
      bloom:   true,
      glitchAmt: 0,
    },
    retro: {
      ramp:    " .:-=+*#%@",
      bgRamp:  " .:~",
      bg:      "#0d0800",
      paper:   false,
      tint:    [255, 160, 20],
      bloom:   false,
      glitchAmt: 0,
    },
    glitch: {
      ramp:    "  .:-~=+*?!7%8@0",
      bgRamp:  " .,:;~-",
      bg:      "#050505",
      paper:   false,
      tint:    null,
      bloom:   true,
      glitchAmt: 1,
    },
  };

  // ── Tuneable constants ─────────────────────────────────────────────────────
  const SCRAMBLE      = "!<>-_\\/[]{}=+*^?#%@$&01";
  const FONT          = "'Courier New', ui-monospace, Menlo, monospace";
  const CHAR_ASPECT   = 0.6;
  const CHAR_SIZE     = 9.5;
  const REVEAL_SECONDS = 3.4;
  const FACE_CHAR_SIZE = 5.5;
  const FACE_RAMP     = " il1tfLCG08MW";
  const reduceMotion  = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── State ──────────────────────────────────────────────────────────────────
  const canvas  = document.getElementById("portrait");
  const ctx     = canvas.getContext("2d");

  let settings  = window.PORTRAIT_SETTINGS || {};
  let theme     = localStorage.getItem("ascii-theme") || "dark";
  let styleName = localStorage.getItem("ascii-style") || "classic";
  let image     = null;
  let faceDetail = null;
  let cells = [], grid = [], eyes = [];
  let cols = 0, rows = 0, cellW = 0, cellH = 0, offsetX = 0, offsetY = 0;
  let stage = { x:0, y:0, w:0, h:0 };
  let bg    = { cols:0, rows:0, w:0, h:0, skip:null };
  let mouseRadius = 180;
  let grain = null;
  let startTime = performance.now();
  let previousFrame = startTime;
  let debug = false;

  // Style transition
  let styleTransition = 0;   // 0..1, animates to 1 on style change
  let prevStyleName   = styleName;

  const mouse  = { x:0, y:0, sx:0, sy:0, active:false, presence:0 };
  const gaze   = { x:0, y:0 };
  const ripples = [];
  const dust   = Array.from({ length: 90 }, () => ({
    x: Math.random(), y: Math.random(), s: 0.2 + Math.random() * 0.8, p: Math.random() * 6.28,
  }));

  // ── Helpers ────────────────────────────────────────────────────────────────
  const clamp   = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth  = (a, b, x)  => { const t = clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
  const easeOut = (x)        => 1 - Math.pow(1 - clamp(x,0,1), 3);
  const hash    = (a, b, c=0) => {
    const s = Math.sin(a*127.1 + b*311.7 + c*74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const pointInPoly = (x, y, poly) => {
    let inside = false;
    for (let i=0, j=poly.length-1; i<poly.length; j=i++) {
      const [xi,yi]=poly[i],[xj,yj]=poly[j];
      if ((yi>y)!==(yj>y) && x<((xj-xi)*(y-yi))/(yj-yi)+xi) inside=!inside;
    }
    return inside;
  };

  // Current style object (blended during transition)
  const S = () => STYLES[styleName] || STYLES.classic;


  // ── Layout ─────────────────────────────────────────────────────────────────
  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = W*dpr; canvas.height = H*dpr;
    canvas.style.width = W+"px"; canvas.style.height = H+"px";
    ctx.setTransform(dpr,0,0,dpr,0,0);
    stage = { x:0, y:0, w:W, h:H };
    if (!image) return;

    const imgAspect = image.width / image.height;
    const portraitH = W>=H ? stage.h*(imgAspect>1?1.0:1.1) : Math.min(stage.h*0.9,(stage.w*0.96)/imgAspect);
    rows = clamp(Math.round(portraitH/CHAR_SIZE),40,130);
    cols = Math.round((rows*imgAspect)/CHAR_ASPECT);
    cellH = portraitH/rows; cellW = cellH*CHAR_ASPECT;
    offsetX = stage.x + (stage.w - cols*cellW)/2;
    offsetY = W>=H ? stage.y+stage.h*0.04 : stage.y+(stage.h-rows*cellH)/2;
    mouseRadius = Math.max(100, stage.h*0.16);

    const off = document.createElement("canvas");
    off.width = cols; off.height = rows;
    const octx = off.getContext("2d",{willReadFrequently:true});
    octx.imageSmoothingQuality = "high";
    octx.drawImage(image,0,0,cols,rows);
    const px = octx.getImageData(0,0,cols,rows).data;
    const lumAt = (c,r) => {
      const j=(clamp(r,0,rows-1)*cols+clamp(c,0,cols-1))*4;
      return (0.299*px[j]+0.587*px[j+1]+0.114*px[j+2])/255;
    };
    const localMean = (c,r) => {
      let sum=0,n=0;
      for (let y=r-2;y<=r+2;y++) for (let x=c-4;x<=c+4;x++){sum+=lumAt(x,y);n++;}
      return sum/n;
    };
    const isBackdrop = (c,r) => {
      const j=(r*cols+c)*4;
      if (px[j+3]<200) return true;
      const sat=Math.max(px[j],px[j+1],px[j+2])-Math.min(px[j],px[j+1],px[j+2]);
      return lumAt(c,r)>0.8 && sat<30;
    };
    const bgMask = new Uint8Array(cols*rows);
    const stack = [];
    for (let c=0;c<cols;c++) stack.push(c,0,c,rows-1);
    for (let r=0;r<rows;r++) stack.push(0,r,cols-1,r);
    while (stack.length) {
      const r=stack.pop(),c=stack.pop();
      if (c<0||r<0||c>=cols||r>=rows||bgMask[r*cols+c]||!isBackdrop(c,r)) continue;
      bgMask[r*cols+c]=1;
      stack.push(c+1,r,c-1,r,c,r+1,c,r-1);
    }
    const bgAt = (c,r) => c<0||r<0||c>=cols||r>=rows ? r<rows : bgMask[r*cols+c];

    const hand    = settings.hand && settings.hand.length>2 ? settings.hand : null;
    const fingers = (settings.fingers||[]).map(line=>line.map(([x,y])=>[x*cols,y*rows]));
    const distToLine = (c,r,pts) => {
      let best=1e9,bestU=0,total=0,run=0;
      for (let i=1;i<pts.length;i++) total+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);
      for (let i=1;i<pts.length;i++) {
        const [ax,ay]=pts[i-1],[bx,by]=pts[i];
        const dx=bx-ax,dy=by-ay,len2=dx*dx+dy*dy,len=Math.sqrt(len2);
        const k=clamp(((c-ax)*dx+(r-ay)*dy)/len2,0,1);
        const d=Math.hypot((ax+dx*k-c)*CHAR_ASPECT,ay+dy*k-r);
        if (d<best){best=d;bestU=(run+k*len)/total;}
        run+=len;
      }
      return [best,bestU];
    };

    const face = settings.face||{x:0.5,y:0.45,w:0.16,h:0.28};
    const fcx=face.x*cols, fcy=face.y*rows;
    cells=[]; grid=Array.from({length:rows},()=>new Array(cols).fill(null));

    for (let r=0;r<rows;r++) {
      for (let c=0;c<cols;c++) {
        const i=(r*cols+c)*4;
        if (bgAt(c,r)||bgAt(c-1,r)||bgAt(c+1,r)||bgAt(c,r-1)||bgAt(c,r+1)) continue;
        const R=px[i],G=px[i+1],B=px[i+2];
        const base=lumAt(c,r), detail=base-localMean(c,r);
        const inHand=hand&&pointInPoly(c/cols,r/rows,hand);
        const lum=clamp(base+detail*1.6,0,1);
        const cell={c,r,R,G,B,lum};
        const fd=Math.hypot((c-fcx)/(face.w*cols),(r-fcy)/(face.h*rows));
        const onBody=(settings.body||[]).some(poly=>pointInPoly(c/cols,r/rows,poly));
        cell.hair=fd>1&&lum<0.33&&!onBody ? clamp((fd-1)*1.4,0,1)*smooth(fcy-face.h*rows,rows*0.7,r) : 0;
        cell.body=r/rows;
        cell.delay=0.4+clamp(fd/3.2,0,1)*(REVEAL_SECONDS-1.2)+hash(c,r)*0.6;
        cell.seed=hash(r,c,7);
        if (inHand&&fingers.length) {
          let d1=1e9,d2=1e9,best=-1,along=0;
          fingers.forEach((line,fi)=>{
            const [d,u]=distToLine(c,r,line);
            if (d<d1){d2=d1;d1=d;best=fi;along=u;}else if(d<d2)d2=d;
          });
          if (d1<2.2){cell.finger=best;cell.along=along;cell.crease=d2-d1<0.6;cell.core=d1<0.7;}
        }
        if (cell.hair) {
          const strand=Math.floor((c+Math.sin(r*0.08)*2.5)/1.5);
          cell.sPhase=hash(strand,1)*6.283;
          cell.sSpeed=0.6+hash(strand,2)*0.8;
          cell.strand=strand;
          cell.windSide=smooth(face.x-0.05,face.x+0.3,c/cols);
        }
        cells.push(cell);
        grid[r][c]=cell;
      }
    }

    bg.h=cellH*2; bg.w=bg.h*CHAR_ASPECT;
    bg.cols=Math.ceil(stage.w/bg.w); bg.rows=Math.ceil(stage.h/bg.h);
    bg.skip=new Uint8Array(bg.cols*bg.rows);
    for (let r=0;r<bg.rows;r++) for (let c=0;c<bg.cols;c++) {
      const gc=Math.floor((stage.x+(c+0.5)*bg.w-offsetX)/cellW);
      const gr=Math.floor((stage.y+(r+0.5)*bg.h-offsetY)/cellH);
      if (grid[gr]&&grid[gr][gc]) bg.skip[r*bg.cols+c]=1;
    }

    const sorted=cells.map(k=>k.lum).sort((a,b)=>a-b);
    const lo=sorted[Math.floor(sorted.length*0.03)]||0, hi=sorted[Math.floor(sorted.length*0.97)]||1;
    for (const k of cells) if (!k.hand) k.lum=clamp((k.lum-lo)/(hi-lo||1),0,1);

    const FEATHER=Math.round(60/cellH);
    const dist=new Float32Array(cols*rows).fill(FEATHER);
    const queue=[];
    for (let r=0;r<rows;r++) for (let c=0;c<cols;c++) {
      const i=r*cols+c;
      if (bgMask[i]){dist[i]=0;queue.push(i);}
      else {
        const edge=Math.min(c+1,cols-c,r+1,rows-r);
        if (edge<FEATHER){dist[i]=edge;queue.push(i);}
      }
    }
    for (let q=0;q<queue.length;q++) {
      const i=queue[q],c=i%cols,r=(i/cols)|0,d=dist[i]+1;
      if (d>=FEATHER) continue;
      for (const j of [c>0?i-1:-1,c<cols-1?i+1:-1,r>0?i-cols:-1,r<rows-1?i+cols:-1]) {
        if (j>=0&&dist[j]>d){dist[j]=d;queue.push(j);}
      }
    }
    for (const k of cells) {
      const f=smooth(0,FEATHER,dist[k.r*cols+k.c]);
      k.fade=f;
      if (k.hair) {
        const loose=f<0.9;
        const active=hash(k.strand,4)>0.75||(loose&&hash(k.strand,5)>0.4);
        k.sAmp=active?(0.6+hash(k.strand,3)*0.9)*(0.3+0.7*k.windSide):0.08;
      }
    }
    addFlyaways();
    for (const cell of cells) {
      const angle=Math.atan2((cell.r-fcy)*cellH,(cell.c-fcx)*cellW)+(cell.seed-0.5)*1.2;
      const distance=Math.min(stage.w,stage.h)*(0.18+cell.seed*0.3);
      cell.arrivalX=Math.cos(angle)*distance;
      cell.arrivalY=Math.sin(angle)*distance;
      cell.depth=0.2+cell.lum*0.5+(cell.hair||0)*0.3;
    }
    applyTheme();
    buildEyes();
  }

  function buildFaceDetail(face) {
    const portraitHeight=rows*cellH;
    const detailRows=clamp(Math.round(portraitHeight/FACE_CHAR_SIZE),40,240);
    const detailCols=clamp(Math.round(detailRows*image.width/image.height/CHAR_ASPECT),1,400);
    const samples=document.createElement("canvas");
    samples.width=detailCols; samples.height=detailRows;
    const sctx=samples.getContext("2d",{willReadFrequently:true});
    sctx.imageSmoothingQuality="high";
    sctx.drawImage(image,0,0,detailCols,detailRows);
    const pixels=sctx.getImageData(0,0,detailCols,detailRows).data;
    const scale=Math.min(portraitHeight/image.height*Math.min(window.devicePixelRatio||1,2),1600/Math.max(image.width,image.height));
    faceDetail=document.createElement("canvas");
    faceDetail.width=Math.max(1,Math.round(image.width*scale));
    faceDetail.height=Math.max(1,Math.round(image.height*scale));
    const dctx=faceDetail.getContext("2d");
    const gw=faceDetail.width/detailCols, gh=faceDetail.height/detailRows;
    const dark=theme==="dark";
    const st=S();
    dctx.fillStyle=st.bg;
    dctx.fillRect(0,0,faceDetail.width,faceDetail.height);
    dctx.font=`bold ${gh}px ${FONT}`;
    dctx.textBaseline="top";
    for (let row=0;row<detailRows;row++) {
      for (let col=0;col<detailCols;col++) {
        const idx=(row*detailCols+col)*4;
        if (pixels[idx+3]<128) continue;
        const red=pixels[idx],green=pixels[idx+1],blue=pixels[idx+2];
        const luminance=(red*0.299+green*0.587+blue*0.114)/255;
        const ink=Math.pow(dark?luminance:1-luminance,0.8);
        const character=FACE_RAMP[clamp(Math.round(ink*(FACE_RAMP.length-1)),1,FACE_RAMP.length-1)];
        const brightness=dark?45+luminance*210:30+(1-luminance)*85;
        const maximum=Math.max(red,green,blue,1);
        if (st.tint) {
          const [tr,tg,tb]=st.tint;
          dctx.fillStyle=`rgb(${Math.round(tr*ink)},${Math.round(tg*ink)},${Math.round(tb*ink)})`;
        } else {
          dctx.fillStyle=`rgb(${Math.round(red/maximum*brightness)},${Math.round(green/maximum*brightness)},${Math.round(blue/maximum*brightness)})`;
        }
        dctx.fillText(character,col*gw,row*gh);
      }
    }
    dctx.globalCompositeOperation="destination-in";
    dctx.translate(face.x*faceDetail.width,face.y*faceDetail.height);
    dctx.scale(Math.max(face.w||0.2,0.12)*faceDetail.width*1.7,Math.max(face.h||0.28,0.16)*faceDetail.height*1.25);
    const mask=dctx.createRadialGradient(0,0,0,0,0,1);
    mask.addColorStop(0,"rgba(0,0,0,1)");
    mask.addColorStop(0.72,"rgba(0,0,0,1)");
    mask.addColorStop(1,"rgba(0,0,0,0)");
    dctx.fillStyle=mask;
    dctx.fillRect(-10,-10,20,20);
  }

  function addFlyaways() {
    const SUB=4,w=cols*SUB,h=rows*SUB;
    const hi=document.createElement("canvas");
    hi.width=w; hi.height=h;
    const hctx=hi.getContext("2d",{willReadFrequently:true});
    hctx.drawImage(image,0,0,w,h);
    const d=hctx.getImageData(0,0,w,h).data;
    const dark=new Uint8Array(w*h);
    for (let i=0;i<w*h;i++){const j=i*4;if(d[j+3]<128)continue;if((0.299*d[j]+0.587*d[j+1]+0.114*d[j+2])/255<0.8)dark[i]=1;}
    const face=settings.face||{x:0.5};
    for (let r=0;r<rows;r++) {
      for (let c=0;c<cols;c++) {
        if (grid[r][c]) continue;
        let touching=false;
        for (let y=r-1;y<=r+1&&!touching;y++) for (let x=c-1;x<=c+1;x++) if(grid[y]?.[x]){touching=true;break;}
        if (touching) continue;
        let n=0,R=0,G=0,B=0;
        for (let y=r*SUB;y<(r+1)*SUB;y++) for (let x=c*SUB;x<(c+1)*SUB;x++){const i=y*w+x;if(dark[i]){n++;R+=d[i*4];G+=d[i*4+1];B+=d[i*4+2];}}
        const cover=n/(SUB*SUB);
        if (cover<0.06||cover>0.55) continue;
        let m=0,sx=0,sy=0,sxx=0,syy=0,sxy=0;
        for (let y=(r-1)*SUB;y<(r+2)*SUB;y++) for (let x=(c-1)*SUB;x<(c+2)*SUB;x++){
          if(x<0||y<0||x>=w||y>=h||!dark[y*w+x])continue;
          const X=x*CHAR_ASPECT,Y=y;m++;sx+=X;sy+=Y;sxx+=X*X;syy+=Y*Y;sxy+=X*Y;
        }
        const mx=sx/m,my=sy/m,cxx=sxx/m-mx*mx,cyy=syy/m-my*my,cxy=sxy/m-mx*my;
        const angle=0.5*Math.atan2(2*cxy,cxx-cyy);
        const spread=Math.sqrt((cxx-cyy)**2+4*cxy*cxy)/(cxx+cyy+1e-6);
        let ch="~";
        if (spread>0.35){const a=((angle%Math.PI)+Math.PI)%Math.PI;ch=a<Math.PI/8||a>(7*Math.PI)/8?"-":a<(3*Math.PI)/8?"\\":a<(5*Math.PI)/8?"|":"/";}
        const strand=Math.floor((c+Math.sin(r*0.08)*2.5)/1.5);
        cells.push({c,r,R:R/n,G:G/n,B:B/n,lum:0.3,wisp:ch,fade:clamp(cover*2.2,0.25,0.85),hair:1,strand,body:r/rows,sPhase:hash(strand,1)*6.283,sSpeed:0.6+hash(strand,2)*0.8,sAmp:(0.7+hash(strand,3)*0.8)*(0.4+0.6*smooth(face.x-0.05,face.x+0.3,c/cols)),delay:0.4+(REVEAL_SECONDS-1.2)+hash(c,r)*0.6,seed:hash(r,c,7)});
      }
    }
  }

  function applyTheme() {
    document.body.dataset.theme=theme;
    document.body.dataset.asciiStyle=styleName;
    const st=S();
    const ramp=st.ramp;
    for (const cell of cells) {
      const {lum,R,G,B}=cell;
      const n=clamp(((theme==="dark"?lum:1-lum)-0.04)/0.92,0,1);
      const ink=(0.2+0.8*Math.pow(n,0.85))*(0.45+0.55*cell.fade);
      cell.ink=ink;
      cell.ch=cell.wisp||ramp[clamp(Math.round(ink*(ramp.length-1)),0,ramp.length-1)];
      if (st.tint) {
        const [tr,tg,tb]=st.tint;
        const v=Math.round(40+ink*215);
        cell.color=`rgb(${Math.round(tr/255*v)},${Math.round(tg/255*v)},${Math.round(tb/255*v)})`;
      } else if (st.neonPalette) {
        const pal=st.neonPalette;
        const pi=Math.floor(hash(cell.c,cell.r)*pal.length);
        const [nr,ng,nb]=pal[pi];
        const v=0.3+ink*0.7;
        cell.color=`rgb(${Math.round(nr*v)},${Math.round(ng*v)},${Math.round(nb*v)})`;
      } else {
        const grey=(R+G+B)/3,sat=1.35;
        let r=grey+(R-grey)*sat,g=grey+(G-grey)*sat,b=grey+(B-grey)*sat;
        const mx=Math.max(r,g,b,1);
        const value=theme==="dark"?120+ink*135:110-ink*100;
        r=clamp((r/mx)*value,0,255)|0;g=clamp((g/mx)*value,0,255)|0;b=clamp((b/mx)*value,0,255)|0;
        cell.color=`rgb(${r},${g},${b})`;
      }
    }
    grain=document.createElement("canvas");
    grain.width=grain.height=160;
    const g=grain.getContext("2d");
    const img=g.createImageData(160,160);
    for (let i=0;i<img.data.length;i+=4){const v=Math.random()*255;img.data[i]=img.data[i+1]=img.data[i+2]=v;img.data[i+3]=255;}
    g.putImageData(img,0,0);
    grain=ctx.createPattern(grain,"repeat");
    if (image) buildFaceDetail(settings.face||{x:0.5,y:0.35,w:0.22,h:0.28});
  }

  function buildEyes() {
    eyes=(settings.eyes||[]).map(e=>{
      const cx=e.x*cols,cy=e.y*rows,rx=(e.w*cols)/2,ry=Math.max((e.h*rows)/2,1.5);
      const list=[];
      for (let r=Math.floor(cy-ry);r<=Math.ceil(cy+ry);r++) {
        for (let c=Math.floor(cx-rx);c<=Math.ceil(cx+rx);c++) {
          const cell=grid[r]&&grid[r][c];
          if (!cell) continue;
          const u=(c-cx)/rx,v=(r-cy)/ry;
          if (u*u+v*v<=1){cell.eye={u,v};list.push(cell);}
        }
      }
      const lid=grid[Math.round(cy-ry-1.5)]?.[Math.round(cx)]||list[0];
      for (const cell of list) cell.eye.lid=lid;
      return {cells:list,cx,cy,rx,ry};
    });
  }

  function blinkAmount(t) {
    const period=4.2,n=Math.floor(t/period),local=t-n*period-hash(n,3)*1.5;
    const one=x=>(x>0&&x<0.22?Math.sin((x/0.22)*Math.PI):0);
    return Math.max(one(local),hash(n,9)>0.7?one(local-0.3):0);
  }


  // ── Message / Typewriter ───────────────────────────────────────────────────
  const msgCanvas = document.getElementById("msg-canvas");
  const mctx      = msgCanvas ? msgCanvas.getContext("2d") : null;
  const messageStatus = document.getElementById("message-status");
  let msgState = null;   // null = idle

  function resizeMessageCanvas() {
    if (!msgCanvas || !mctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    msgCanvas.width = Math.round(window.innerWidth * dpr);
    msgCanvas.height = Math.round(window.innerHeight * dpr);
    msgCanvas.style.width = `${window.innerWidth}px`;
    msgCanvas.style.height = `${window.innerHeight}px`;
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function playMessage(text) {
    if (!text || !mctx) return;
    const chars = Array.from(text.trim()).slice(0, 80);
    if (!chars.length) return;
    resizeMessageCanvas();
    msgCanvas.hidden = false;
    const st = S();
    const color = st.tint
      ? `rgb(${st.tint[0]},${st.tint[1]},${st.tint[2]})`
      : st.neonPalette ? `rgb(${st.neonPalette[0].join(",")})` : "#4af";
    let elapsed = 0;
    const revealAt = chars.map((char, index) => {
      const previous = chars[index - 1] || "";
      const delay = 38 + hash(index, char.codePointAt(0) || 0) * 35
        + (char === " " ? 14 : 0)
        + (/[,.!?;:]/.test(previous) ? 130 + hash(index, 9) * 100 : 0);
      elapsed += delay;
      return elapsed;
    });
    msgState = {
      chars,
      revealAt,
      totalType: elapsed,
      color,
      start: performance.now(),
      holdMs: 2400,
      fadeMs: 800,
    };
    if (messageStatus) messageStatus.textContent = `Playing message: ${chars.join("")}`;
  }

  function clearMessage() {
    msgState = null;
    if (msgCanvas && mctx) {
      msgCanvas.hidden = true;
      mctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
    if (messageStatus) messageStatus.textContent = "";
  }

  function drawMessage(now) {
    if (!msgState || !mctx) return;
    const {chars,revealAt,color,start,totalType,holdMs,fadeMs} = msgState;
    const elapsed = now - start;
    let charsShown = 0;
    while (charsShown < revealAt.length && elapsed >= revealAt[charsShown]) charsShown++;
    const doneTyping = elapsed >= totalType;
    const holdEnd    = totalType + holdMs;
    const fadeEnd    = holdEnd + fadeMs;

    if (elapsed > fadeEnd) { clearMessage(); return; }

    const W = window.innerWidth, H = window.innerHeight;
    mctx.clearRect(0, 0, W, H);

    let alpha = 1;
    if (elapsed < 300) alpha = elapsed / 300;
    else if (elapsed > holdEnd) alpha = 1 - (elapsed - holdEnd) / fadeMs;

    const fontSize = clamp(Math.round(Math.min(W / 20, H / 13)), 18, 46);
    const lineHeight = fontSize * 1.35;
    const maxWidth = W * 0.84;
    mctx.font = `bold ${fontSize}px ${FONT}`;
    mctx.textBaseline = "middle";
    mctx.textAlign    = "center";

    const visibleChars = chars.slice(0, charsShown);
    if (charsShown > 0) {
      const lastIndex = charsShown - 1;
      const decodeAge = elapsed - revealAt[lastIndex];
      if (decodeAge < 115 && !/\s/.test(visibleChars[lastIndex])) {
        const glyphIndex = (Math.floor(now / 36) + lastIndex * 7) % SCRAMBLE.length;
        visibleChars[lastIndex] = SCRAMBLE[glyphIndex];
      }
    }

    const lines = [""];
    for (const char of visibleChars) {
      if (char === "\n") { lines.push(""); continue; }
      const current = lines.length - 1;
      const candidate = lines[current] + char;
      if (mctx.measureText(candidate).width > maxWidth && lines[current]) lines.push(char.trim() ? char : "");
      else lines[current] = candidate;
    }
    const currentLine = lines[lines.length - 1];
    const baseline = H * 0.77 - (lines.length - 1) * lineHeight / 2;

    mctx.save();
    mctx.globalAlpha = alpha;
    mctx.shadowColor = color;
    mctx.shadowBlur = 22;
    mctx.fillStyle = color;
    lines.forEach((line, index) => mctx.fillText(line, W / 2, baseline + index * lineHeight, maxWidth));
    mctx.restore();

    // The caret blinks beside the next character while the message is being typed.
    if (!doneTyping && Math.floor(elapsed / 470) % 2 === 0) {
      const caretX = W / 2 + mctx.measureText(currentLine).width / 2 + 4;
      const caretY = baseline + (lines.length - 1) * lineHeight;
      const pulse = 0.75 + Math.sin(now / 90) * 0.2;
      mctx.save();
      mctx.globalAlpha = alpha * pulse;
      mctx.shadowColor = color;
      mctx.shadowBlur = 12;
      mctx.fillStyle = color;
      mctx.fillRect(caretX, caretY - fontSize * 0.48, 2, fontSize * 0.95);
      mctx.restore();
    }
  }

  // ── Glitch helper ──────────────────────────────────────────────────────────
  function applyGlitch(ctx, W, H, t) {
    const intensity = 0.5 + 0.5 * Math.sin(t * 3.7);
    if (Math.random() > 0.08 * intensity) return;
    const slices = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < slices; i++) {
      const sy = Math.random() * H;
      const sh = 2 + Math.random() * 18;
      const dx = (Math.random() - 0.5) * 28 * intensity;
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.55 + Math.random() * 0.35;
      ctx.drawImage(canvas, 0, sy, W, sh, dx, sy, W, sh);
      ctx.restore();
    }
    // Colour channel shift
    if (Math.random() < 0.4) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = Math.random() < 0.5 ? "#f00" : "#0ff";
      const gy = Math.random() * H;
      ctx.fillRect(0, gy, W, 2 + Math.random() * 8);
      ctx.restore();
    }
  }


  // ── Main frame loop ────────────────────────────────────────────────────────
  function frame(now) {
    requestAnimationFrame(frame);
    const delta = clamp((now - previousFrame) / 1000, 0, 0.05);
    previousFrame = now;
    const W = window.innerWidth, H = window.innerHeight;
    const still = reduceMotion || (calib && !calib.done);
    const t = still ? 60 : (now - startTime) / 1000;
    const motion = still ? 0 : 1;
    const dark = theme === "dark";
    const st = S();
    const ST = stage;

    ctx.fillStyle = st.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(ST.x, ST.y, ST.w, ST.h); ctx.clip();
    ctx.fillStyle = st.bg;
    ctx.fillRect(ST.x, ST.y, ST.w, ST.h);
    if (!cells.length) {
      ctx.restore();
      drawMessage(now);
      return;
    }

    const pointerEase = 1 - Math.exp(-9 * delta);
    mouse.sx += (mouse.x - mouse.sx) * pointerEase;
    mouse.sy += (mouse.y - mouse.sy) * pointerEase;
    mouse.presence += ((mouse.active ? 1 : 0) - mouse.presence) * (1 - Math.exp(-4 * delta));

    drawBackdrop(t, motion, dark, st);

    const face = settings.face || { x:0.5, y:0.35 };
    const eyeY = eyes.length ? eyes[0].cy / rows : face.y;
    const intro = easeOut(t / (REVEAL_SECONDS + 1.6));
    const fx = offsetX + face.x * cols * cellW;
    const fy = offsetY + (eyeY + (face.y - eyeY) * intro) * rows * cellH;
    const zoom = (1 + (1 - intro) * 0.9 * motion) *
                 (1 + motion * 0.05 * smooth(REVEAL_SECONDS, REVEAL_SECONDS + 5, t) * (0.5 - 0.5 * Math.cos(t * 0.14)));
    const pointerX = clamp((mouse.sx - W/2) / (W/2), -1, 1) * mouse.presence * motion;
    const pointerY = clamp((mouse.sy - H/2) / (H/2), -1, 1) * mouse.presence * motion;
    const driftX = Math.sin(t * 0.21) * 8 * motion + pointerX * 8;
    const driftY = Math.cos(t * 0.17) * 5 * motion + pointerY * 5;
    const breathe = Math.sin(t * 1.25) * motion;
    ctx.save();
    ctx.translate(fx + driftX, fy + driftY);
    ctx.scale(zoom, zoom);
    ctx.translate(-fx, -fy);

    const toWorld = (sx, sy) => [(sx - fx - driftX) / zoom + fx, (sy - fy - driftY) / zoom + fy];
    const [mx, my] = toWorld(mouse.sx, mouse.sy);
    const R = mouseRadius / zoom, pres = mouse.presence * motion;

    if (pres > 0.01) {
      const spot = ctx.createRadialGradient(mx, my, 0, mx, my, R * 1.3);
      spot.addColorStop(0, dark ? `rgba(255,255,255,${0.12 * pres})` : `rgba(255,255,255,${0.5 * pres})`);
      spot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(mx - R*1.3, my - R*1.3, R*2.6, R*2.6);
    }

    const eyeMidX = offsetX + (eyes.length ? eyes.reduce((s,e)=>s+e.cx,0)/eyes.length : 0) * cellW;
    const eyeMidY = offsetY + (eyes.length ? eyes[0].cy : 0) * cellH;
    const wanderX = Math.sin(t*0.4)*0.4, wanderY = Math.sin(t*0.3)*0.2;
    const targetX = wanderX + (clamp((mx-eyeMidX)/300,-1,1)-wanderX)*pres;
    const targetY = wanderY + (clamp((my-eyeMidY)/300,-1,1)-wanderY)*pres;
    const gazeEase = 1 - Math.exp(-5 * delta);
    gaze.x += (targetX - gaze.x) * gazeEase;
    gaze.y += (targetY - gaze.y) * gazeEase;
    const blink = motion ? blinkAmount(t) : 0;
    const wind = settings.wind || { x:1, y:0 };
    const chestX = offsetX + cols * cellW * 0.5;

    for (let i = ripples.length-1; i >= 0; i--) if (t - ripples[i].t > 2.5) ripples.splice(i,1);
    const rippleWorld = motion ? ripples.map(rp=>{ const [x,y]=toWorld(rp.x,rp.y); return {x,y,age:t-rp.t}; }) : [];
    const lightPhase = (t - REVEAL_SECONDS - 1) % 10;
    const lightPosition = lightPhase / 3.5 * 1.8 - 0.4;
    const lightStrength = motion && t > REVEAL_SECONDS+1 && lightPhase < 3.5 ? Math.sin(lightPhase/3.5*Math.PI) : 0;

    // Glitch: occasional horizontal offset per row
    const glitchActive = st.glitchAmt > 0 && motion && Math.random() < 0.04;
    const glitchRow    = glitchActive ? Math.floor(Math.random() * rows) : -1;
    const glitchShift  = glitchActive ? (Math.random() - 0.5) * 22 : 0;

    ctx.font = `bold ${cellH * 1.1}px ${FONT}`;
    ctx.textBaseline = "top";
    let lastStyle = "";
    const glowing = [];

    for (const cell of cells) {
      const p = (t - cell.delay) / 1.25;
      if (p <= 0) continue;
      let ch = cell.ch, color = cell.color, alpha = cell.fade;
      if (p < 1) {
        alpha *= smooth(0, 0.3, p);
        if (p < 0.78) ch = SCRAMBLE[(Math.floor(t*20 + cell.seed*100)) % SCRAMBLE.length];
      }

      let x = offsetX + cell.c * cellW;
      let y = offsetY + cell.r * cellH;
      let glow = 0;

      if (p < 1) {
        const scatter = 1 - easeOut(p);
        const curl = Math.sin(p * Math.PI) * scatter * 0.8;
        x += (cell.arrivalX * scatter - cell.arrivalY * curl) * motion;
        y += (cell.arrivalY * scatter + cell.arrivalX * curl) * motion;
        glow = Math.sin(p * Math.PI) * 0.75;
        if (cell.seed > 0.78 && p < 0.85 && motion) {
          ctx.fillStyle = cell.color;
          ctx.globalAlpha = alpha * scatter * 0.24;
          ctx.fillText(ch, x + cell.arrivalX*scatter*0.12, y + cell.arrivalY*scatter*0.12);
          lastStyle = "";
        }
      }
      x += pointerX * cell.depth * 5;
      y += pointerY * cell.depth * 3;
      const lightBand = Math.max(0, 1 - Math.abs(cell.c/cols + cell.r/rows*0.25 - lightPosition)/0.12);
      glow = Math.max(glow, lightBand*lightBand*lightStrength*0.5);

      const lower = smooth(0.45, 1, cell.body);
      y -= breathe * 3.2 * lower;
      x += (x - chestX) * 0.006 * breathe * lower + Math.sin(t*0.55)*1.6*lower*motion;

      if (cell.hair) {
        const w = cell.hair * motion * cell.sAmp;
        const sp = cell.sSpeed, ph = cell.sPhase;
        const gust = Math.pow(0.5 + 0.5*Math.sin(t*sp + ph - cell.r*0.09), 2);
        const flutter = Math.sin(t*sp*3.1 + cell.r*0.35 + ph*2) * 0.25;
        x += (wind.x*gust*2.4 + flutter) * w * cellW;
        y += (wind.y*gust*2.4) * w * cellH * 0.6;
      }

      if (cell.finger !== undefined && p >= 1) {
        if (cell.crease) { ch = ":"; alpha *= 0.5; }
        else {
          if (cell.core) ch = "@";
          const wave = (t*0.7 - cell.finger*0.18) % 2.5;
          const glint = 1 - Math.abs(wave*1.6 - cell.along)*4;
          glow = Math.max(glow, cell.core?0.25:0.1, glint>0?glint*0.9:0);
        }
      }

      if (cell.eye && p >= 1 && motion) {
        const src = grid[cell.r - Math.round(gaze.y)]?.[cell.c - Math.round(gaze.x*2)];
        if (src && src.eye && Math.abs(cell.eye.u) < 0.85) { ch = src.ch; color = src.color; }
        const lidLine = -1 + 2.2 * blink;
        if (cell.eye.v < lidLine - 0.35) { ch = cell.eye.lid.ch; color = cell.eye.lid.color; }
        else if (cell.eye.v < lidLine + 0.35 && blink > 0.05) { ch = "-"; color = dark ? "#2a2a2a" : "#111"; }
      }

      if (pres > 0.01) {
        const dx = x-mx, dy = y-my, d2 = dx*dx+dy*dy;
        if (d2 < R*R) {
          const d = Math.sqrt(d2)||1;
          const f = Math.pow(1-d2/(R*R),2)*pres;
          const wave = Math.sin(d*0.09 - t*6);
          const push = wave*f*4.5*motion;
          x += (dx/d)*push; y += (dy/d)*push;
          glow = Math.max(glow, Math.max(0,wave)*f*0.6);
        }
      }

      for (const rp of rippleWorld) {
        if (rp.age < 0) continue;
        const radius = rp.age * Math.max(420, Math.min(W,H)*0.85);
        const rdx = x-rp.x, rdy = y-rp.y, rd = Math.hypot(rdx,rdy);
        const band = 1 - Math.abs(rd-radius)/85;
        if (band > 0) {
          const k = band*band*(1-rp.age/2.5);
          const displacement = Math.sin((rd-radius)/85*Math.PI)*k*25;
          x += (rdx/(rd||1))*displacement;
          y += (rdy/(rd||1))*displacement;
          glow = Math.max(glow, k*0.8);
          if (k>0.45&&cell.seed>0.82) ch=SCRAMBLE[Math.floor(cell.seed*100+rp.age*16)%SCRAMBLE.length];
        }
      }

      if (p >= 1 && hash(cell.c, cell.r, Math.floor(t*4)) > 0.996) glow = Math.max(glow, 0.6);

      // Glitch row shift
      if (glitchActive && cell.r === glitchRow) x += glitchShift;

      if (ch === " ") continue;
      if (color + alpha !== lastStyle) {
        ctx.fillStyle = color; ctx.globalAlpha = alpha; lastStyle = color + alpha;
      }
      ctx.fillText(ch, x, y);
      if (glow > 0.03) glowing.push(ch, x, y, glow * cell.fade);
    }

    const glowColor = st.tint
      ? `rgb(${st.tint[0]},${st.tint[1]},${st.tint[2]})`
      : st.neonPalette ? `rgb(${st.neonPalette[0].join(",")})` : (dark ? "#ffffff" : "#000000");
    ctx.fillStyle = glowColor;
    for (let i = 0; i < glowing.length; i += 4) {
      ctx.globalAlpha = Math.min(1, glowing[i+3] * 0.8);
      ctx.fillText(glowing[i], glowing[i+1], glowing[i+2]);
    }
    ctx.globalAlpha = 1;

    if (debug) {
      ctx.globalAlpha = 0.4;
      ctx.drawImage(image, offsetX, offsetY, cols*cellW, rows*cellH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "lime"; ctx.lineWidth = 1;
      const f = settings.face || {};
      ctx.beginPath();
      ctx.ellipse(offsetX+f.x*cols*cellW, offsetY+f.y*rows*cellH, f.w*cols*cellW, f.h*rows*cellH, 0, 0, 6.29);
      for (const e of eyes) { ctx.moveTo(offsetX+(e.cx+e.rx)*cellW, offsetY+e.cy*cellH); ctx.ellipse(offsetX+e.cx*cellW, offsetY+e.cy*cellH, e.rx*cellW, e.ry*cellH, 0, 0, 6.29); }
      ctx.stroke();
    }
    ctx.restore();

    if (st.bloom) drawBloom(W, H);
    if (st.glitchAmt > 0) applyGlitch(ctx, W, H, t);
    drawLens(t, dark, motion, st);

    if (faceDetail && !debug && !(calib && !calib.done)) {
      ctx.save();
      ctx.translate(fx + driftX, fy + driftY);
      ctx.scale(zoom, zoom);
      ctx.translate(-fx, -fy);
      ctx.imageSmoothingQuality = "high";
      ctx.globalAlpha = smooth(0.3, 1.6, t);
      ctx.drawImage(faceDetail, offsetX, offsetY, cols*cellW, rows*cellH);
      ctx.restore();
    }
    ctx.restore();

    drawMessage(now);
  }

  function drawBackdrop(t, motion, dark, st) {
    const ST = stage;
    ctx.font = `${bg.h * 0.95}px ${FONT}`;
    ctx.textBaseline = "top";
    const bgColor = st.tint
      ? `rgb(${Math.round(st.tint[0]*0.7)},${Math.round(st.tint[1]*0.7)},${Math.round(st.tint[2]*0.7)})`
      : dark ? "rgb(200,200,200)" : "rgb(90,90,90)";
    ctx.fillStyle = bgColor;
    const tm = t * motion;
    const fade = smooth(0, 1.5, t);
    const bgRamp = st.bgRamp;
    for (let r = 0; r < bg.rows; r++) {
      for (let c = 0; c < bg.cols; c++) {
        if (bg.skip[r*bg.cols+c]) continue;
        const n = Math.sin(c*0.09+tm*0.35)+Math.sin(r*0.15-tm*0.25+c*0.03)+Math.sin((c+r)*0.05+tm*0.2);
        const v = (n+3)/6;
        const u = c/bg.cols, w = r/bg.rows;
        const beam = Math.exp(-Math.pow((u-0.15-w*0.55)*4.2,2))*(1-w*0.5);
        const level = v*(0.35+beam*0.9);
        if (level < 0.26) continue;
        ctx.globalAlpha = fade * clamp((level-0.26)*(dark?0.9:0.6),0,0.45);
        ctx.fillText(bgRamp[clamp(Math.floor(level*bgRamp.length),1,bgRamp.length-1)], ST.x+c*bg.w, ST.y+r*bg.h);
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.2)";
    for (const d of dust) {
      const x = ST.x + ((d.x + t*0.004*d.s)%1)*ST.w;
      const y = ST.y + ((d.y - t*0.006*d.s+1)%1)*ST.h + Math.sin(t*0.5+d.p)*8;
      ctx.fillRect(x, y, d.s*1.8, d.s*1.8);
    }
  }

  const bloom = document.createElement("canvas");
  const bctx  = bloom.getContext("2d");
  function drawBloom(W, H) {
    const bw = Math.ceil(W/3), bh = Math.ceil(H/3);
    if (bloom.width !== bw || bloom.height !== bh) { bloom.width=bw; bloom.height=bh; }
    bctx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.6;
    ctx.filter = "blur(5px)";
    ctx.drawImage(bloom, 0, 0, W, H);
    ctx.restore();
  }

  function drawLens(t, dark, motion, st) {
    const ST = stage, cx = ST.x+ST.w/2, cy = ST.y+ST.h/2;
    const vig = ctx.createRadialGradient(cx, cy, ST.h*0.45, cx, cy, ST.w*0.66);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, dark ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.25)");
    ctx.fillStyle = vig;
    ctx.fillRect(ST.x, ST.y, ST.w, ST.h);
    if (grain) {
      ctx.save();
      ctx.globalAlpha = dark ? 0.05 : 0.06;
      ctx.globalCompositeOperation = "overlay";
      ctx.translate(motion?Math.random()*160:0, motion?Math.random()*160:0);
      ctx.fillStyle = grain;
      ctx.fillRect(ST.x-160, ST.y-160, ST.w+160, ST.h+160);
      ctx.restore();
    }
    const fadeIn = 1 - smooth(0, 1.2, t);
    if (fadeIn > 0) { ctx.fillStyle = `rgba(0,0,0,${fadeIn})`; ctx.fillRect(ST.x, ST.y, ST.w, ST.h); }
  }


  // ── Load ───────────────────────────────────────────────────────────────────
  function load(src, newSettings, onLoad) {
    const img = new Image();
    img.onload = () => {
      image = img;
      if (newSettings) settings = newSettings;
      startTime = performance.now();
      ripples.length = 0;
      clearMessage();
      build();
      if (onLoad) onLoad();
    };
    img.onerror = () => showToast("That image could not be opened. Try a different photo format.");
    img.src = src;
  }

  // ── UI helpers ─────────────────────────────────────────────────────────────
  const welcome  = document.getElementById("welcome");
  const toast    = document.getElementById("toast");
  const styleBar = document.getElementById("style-bar");
  const msgBar   = document.getElementById("msg-bar");
  const msgInput = document.getElementById("msg-input");
  const msgPlay  = document.getElementById("msg-play");
  const msgClear = document.getElementById("msg-clear");
  const picker   = document.getElementById("picker");

  const showToast = (html) => { toast.innerHTML = html; toast.hidden = !html; };

  function syncStyleControls() {
    document.querySelectorAll(".style-btn,.style-card").forEach(button => {
      const active = button.dataset.style === styleName;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function setStyle(name) {
    if (!STYLES[name]) return;
    prevStyleName = styleName;
    styleName = name;
    localStorage.setItem("ascii-style", name);
    document.body.dataset.asciiStyle = name;
    syncStyleControls();
    // Rebuild colours for new style
    if (cells.length) applyTheme();
  }

  function showPortraitUI() {
    if (styleBar) styleBar.hidden = false;
    if (msgBar)   msgBar.hidden   = false;
  }

  function loadFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Choose an image file to create your portrait.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        showToast("The selected photo could not be read. Please try again.");
        return;
      }
      const base = window.PORTRAIT_SETTINGS || {};
      load(reader.result, { face: base.face||{x:0.5,y:0.42,w:0.18,h:0.28}, wind: base.wind }, () => {
        if (welcome) {
          welcome.classList.add("hidden");
          setTimeout(() => { welcome.hidden = true; }, 650);
        }
        showPortraitUI();
        showToast("Photo ready. Press C and click both eyes, then the chin, to enable blinking.");
        setTimeout(() => { if (!calib) showToast(""); }, 8000);
      });
    };
    reader.onerror = () => showToast("The selected photo could not be read. Please try again.");
    reader.readAsDataURL(file);
  }

  window.addEventListener("dragover", e => e.preventDefault());
  window.addEventListener("drop",     e => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); });
  if (picker) picker.addEventListener("change", () => {
    loadFile(picker.files[0]);
    picker.value = "";
  });
  const changePhoto = document.getElementById("change-photo");
  if (changePhoto && picker) changePhoto.addEventListener("click", () => picker.click());

  // Welcome screen style card selection
  document.querySelectorAll(".style-card").forEach(card => {
    card.addEventListener("click", () => setStyle(card.dataset.style));
  });

  // Style bar buttons
  document.querySelectorAll(".style-btn").forEach(btn => {
    btn.addEventListener("click", () => setStyle(btn.dataset.style));
  });
  // Sync initial active state
  syncStyleControls();

  // Message bar
  if (msgPlay) msgPlay.addEventListener("click", () => {
    const txt = msgInput ? msgInput.value.trim() : "";
    if (txt) playMessage(txt);
  });
  if (msgClear) msgClear.addEventListener("click", () => {
    clearMessage();
    if (msgInput) msgInput.value = "";
  });
  if (msgInput) msgInput.addEventListener("keydown", e => {
    if (e.key === "Enter") { const txt = msgInput.value.trim(); if (txt) playMessage(txt); }
    e.stopPropagation();   // don't fire portrait hotkeys while typing
  });

  function replayReveal() {
    startTime = performance.now();
    ripples.length = 0;
    clearMessage();
  }

  const replayButton = document.getElementById("replay");
  if (replayButton) replayButton.addEventListener("click", replayReveal);

  // ── Calibration ────────────────────────────────────────────────────────────
  let calib = null;
  const CALIB_STEPS = [
    "the centre of the eye on the <b>left</b> of the screen",
    "the centre of the eye on the <b>right</b> of the screen",
    "the <b>bottom of the chin</b>",
  ];
  function startCalib() {
    if (!image) return;
    calib = { pts: [] };
    startTime = performance.now() - 60000;
    showToast(`Set-up 1/3: click ${CALIB_STEPS[0]}. <i>(Esc to cancel)</i>`);
  }
  function calibClick(x, y) {
    calib.pts.push([(x-offsetX)/(cols*cellW),(y-offsetY)/(rows*cellH)]);
    const n = calib.pts.length;
    if (n < 3) { showToast(`Set-up ${n+1}/3: click ${CALIB_STEPS[n]}.`); return; }
    const [[lx,ly],[rx,ry],[,chinY]] = calib.pts;
    const dx=Math.abs(rx-lx),eyeY=(ly+ry)/2,aspect=image.width/image.height;
    const r3=v=>Math.round(v*1000)/1000;
    const ew=r3(dx*0.45),eh=r3(dx*0.45*aspect*0.42);
    const eyesSet=[{x:r3(lx),y:r3(ly),w:ew,h:eh},{x:r3(rx),y:r3(ry),w:ew,h:eh}];
    const faceSet={x:r3((lx+rx)/2),y:r3(eyeY+(chinY-eyeY)*0.25),w:r3(dx),h:r3((chinY-eyeY)*0.83)};
    settings=Object.assign({},settings,{eyes:eyesSet,face:faceSet});
    calib=null; build();
    const code=`eyes: [\n    ${JSON.stringify(eyesSet[0])},\n    ${JSON.stringify(eyesSet[1])}\n  ],\n  face: ${JSON.stringify(faceSet)},`
      .replace(/"(\w+)":/g,"$1: ").replace(/,(?=\w)/g,", ");
    if (navigator.clipboard) navigator.clipboard.writeText(code).catch(()=>{});
    showToast(`Done! Blinking and eye-tracking are on.<pre>${code}</pre><i>Press D to check. Click to close.</i>`);
    calib={done:true};
  }

  // ── Interaction ────────────────────────────────────────────────────────────
  const setMouse = (x, y) => {
    if (!mouse.active && mouse.presence < 0.05) { mouse.sx=x; mouse.sy=y; }
    mouse.x=x; mouse.y=y; mouse.active=true;
  };
  window.addEventListener("pointermove", e => setMouse(e.clientX, e.clientY));
  document.addEventListener("pointerleave", () => { mouse.active=false; });
  window.addEventListener("blur", () => { mouse.active=false; });
  window.addEventListener("pointerdown", e => {
    if (e.target.closest && e.target.closest("#welcome,#toast pre,#style-bar,#msg-bar")) return;
    if (calib && calib.done) { calib=null; showToast(""); return; }
    if (calib) { calibClick(e.clientX, e.clientY); return; }
    if (reduceMotion || !image) return;
    setMouse(e.clientX, e.clientY);
    if (ripples.length >= 6) ripples.shift();
    ripples.push({ x:e.clientX, y:e.clientY, t:(performance.now()-startTime)/1000 });
  });
  window.addEventListener("keydown", e => {
    // Don't steal keys while typing in the message input
    if (document.activeElement === msgInput) return;
    const k = e.key.toLowerCase();
    if (k==="t") { theme=theme==="dark"?"paper":"dark"; localStorage.setItem("ascii-theme",theme); applyTheme(); }
    if (k==="s") {
      const dpr=canvas.width/window.innerWidth;
      const out=document.createElement("canvas");
      out.width=Math.round(stage.w*dpr); out.height=Math.round(stage.h*dpr);
      out.getContext("2d").drawImage(canvas,stage.x*dpr,stage.y*dpr,out.width,out.height,0,0,out.width,out.height);
      const a=document.createElement("a");
      a.download="animated-ascii-portrait.png"; a.href=out.toDataURL("image/png"); a.click();
    }
    if (k==="r") replayReveal();
    if (k==="d") debug=!debug;
    if (k==="c") startCalib();
    if (k==="escape" && calib) { calib=null; showToast(""); }
    // Number keys 1-5 switch styles
    const styleKeys = ["1","2","3","4","5"];
    const styleList = Object.keys(STYLES);
    const si = styleKeys.indexOf(k);
    if (si >= 0 && styleList[si]) setStyle(styleList[si]);
  });

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      build();
      if (msgState) resizeMessageCanvas();
    }, 150);
  });

  // ── Boot ───────────────────────────────────────────────────────────────────
  document.body.dataset.asciiStyle = styleName;
  build();
  if (window.PORTRAIT_SRC) {
    load(window.PORTRAIT_SRC, null, () => {
      if (welcome) { welcome.classList.add("hidden"); setTimeout(()=>{ welcome.hidden=true; },650); }
      showPortraitUI();
    });
  } else if (welcome) {
    welcome.hidden = false;
  }
  requestAnimationFrame(frame);
})();
