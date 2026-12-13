// Optional Chrome regression for the actual page. All account/API traffic is mocked locally.
// Requires playwright and Chrome; XAUCORE_TOOL_ROOT can point to a tooling package directory.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(path.join(process.env.XAUCORE_TOOL_ROOT||root,'package.json'));
const {chromium}=require('playwright');
const html=await fs.readFile(path.join(root,'public/index.html'),'utf8'),origin='http://127.0.0.1:8777';
const browser=await chromium.launch({channel:'chrome',headless:true});
let market=null;
try{
  for(const theme of ['light','dark','aurora']){
  const width=theme==='light'?360:theme==='dark'?412:460;
  const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await ctx.addInitScript(({theme,origin})=>{if(location.origin!==origin)return;for(const[k,v]of Object.entries({xc_token:'touch-regression',xc_lang:'ru',xc_theme:theme,xc_glass:'on',xc_glass_v:'2'}))localStorage.setItem(k,v);},{theme,origin});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>{console.error(e.message); errors.push(e.message)});let rev=1;
  await page.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/'&&req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:html});
   if(!u.pathname.startsWith('/api/')){try{return route.fulfill({body:await fs.readFile(path.join(root,'public',decodeURIComponent(u.pathname).replace(/^\/+/,''))),contentType:u.pathname.endsWith('.woff2')?'font/woff2':u.pathname.endsWith('.png')?'image/png':'application/octet-stream'});}catch{return route.abort();}}
   let body={};try{body=req.postDataJSON()||{};}catch{}const lease={mine:true,free:false,holder:body.sid||'qa',exp:Date.now()+20000};let out={ok:true};
   if(u.pathname==='/api/me')out={id:'touch-regression',email:'qa@example.invalid'};
   else if(u.pathname==='/api/state')out=req.method()==='GET'?{state:market,rev,lease}:body.op==='claim'?{granted:true,lease}:{ok:true,rev:++rev,updatedAt:Date.now(),lease,ops:[]};
   else if(u.pathname==='/api/hist')out={data:null};else if(['/api/owner','/api/lock'].includes(u.pathname))out={configured:false,isOwner:false,locked:false};
   return route.fulfill({contentType:'application/json',body:JSON.stringify(out)});
  });
  await page.goto(origin);await page.waitForSelector('.bottomnav',{timeout:90000});await page.evaluate(()=>{stopLoop();_bootPaused=true;});
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.tone||document.documentElement.dataset.theme),theme);
  console.log("Theme",theme);
  const screen = async name=>{
    await page.evaluate(tab=>navTo(tab),name);
    await page.waitForTimeout(600);
  };
  const center=async selector=>{
    const el=page.locator(selector).first();
    await el.waitFor({state:'visible',timeout:6500});
    const r=await el.boundingBox();
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  };
  const press=async selector=>{
    const pos=await center(selector);
    const hit=await page.evaluate(({x,y,s})=>document.elementFromPoint(x,y)?.closest(s)?.matches(s),{...pos,s:selector});
    assert.ok(hit,'No visible target at the centre of '+selector);
    await page.mouse.move(pos.x,pos.y);
    await page.mouse.down();
    await page.waitForFunction(s=>document.querySelector(s)?._gs?.m>.85,selector,{timeout:4000}).catch(async e=>{
      console.log('Pressed target',await page.evaluate(({x,y,s})=>{
        const el=document.querySelector(s),hit=document.elementFromPoint(x,y);
        return {s,hit:hit.outerHTML.slice(0,130),target:glassTarget(hit)?.className,classes:el.className,disabled:el.disabled,
          flag:glassOn(lgFeat(el)),own:hit.closest(LG_OWN_GESTURE)?.className,p:el._gs?.p,down:el._gs?.down,errors:MO.errs};
      },{...pos,s:selector}));
      throw e;
    });
    return pos;
  };
  const rest=()=>page.waitForFunction(()=>!_glass.size&&!_lqg.size,null,{timeout:4500});
  const pull=async(pos,dx,dy)=>{
    await page.mouse.move(pos.x+dx,pos.y+dy,{steps:4});
    await page.waitForTimeout(200);
  };
  const cancel=async()=>{
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await page.mouse.up();await rest();
  };
  const info=selector=>page.locator(selector).first().evaluate(b=>({
    x:b._gs?.ox,y:b._gs?.oy,sx:+b.style.getPropertyValue('--psx'),lens:b._lg,
    joint:parseFloat(b.style.getPropertyValue('--lqw'))||0,
    shine:getComputedStyle(b.querySelector('.lg-milk')||b).backgroundImage.includes('radial-gradient'),
    width:b.getBoundingClientRect().width, text:b.textContent,
    dx:parseFloat(b.style.getPropertyValue('--pcx'))||0
  }));
  market=await page.evaluate(()=>JSON.parse(stateJSON()));
  const client=await ctx.newCDPSession(page);
  const touch=(type,pt)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:pt?[{...pt,id:1}]:[]});
  await screen('markets');
  // Each exposed end keeps its own ring. A single outline covers only
  // the two facing ends, sharing its geometry with the inner highlight.
  const checkEdge=async (vertical=false)=>{
    const rim=await page.locator('.lq-edge').first().evaluate(e=>{
      const chart=e.parentElement.matches('.chartbox');
      const path=e.querySelector('path'), line=e.querySelector('.lq-line'), glint=e.querySelector('.lq-glint');
      const members=e.parentElement._lqg.members.map(m=>m.el).filter(el=>el.classList.contains('lq-on'));
      const oneShape=[line,glint,e.querySelector('clipPath use')].every(u=>u.getAttribute('href')==='#'+path.id);
      const intact=members.every(el=>{
        const depth=el.querySelector(':scope > .lq-depth');
        return depth && getComputedStyle(depth,'::before').boxShadow!=='none' && getComputedStyle(depth).maskImage!=='none'
          && getComputedStyle(el._lqLens).maskImage!=='none';
      });
      return {oneShape,intact,paths:e.querySelectorAll('path').length,size:path.getAttribute('d').length,
        ends:chart?members.every(b=>b.style.getPropertyValue('--lc-cut').includes('radial-gradient')):members[0].classList.contains('lq-next')&&members.at(-1).classList.contains('lq-prev'),
        line:getComputedStyle(line).stroke,clip:getComputedStyle(glint).clipPath,mask:getComputedStyle(e).maskImage,
        vertical:chart && members.length===2 && members.every(el=>el.closest('.chzoom'))};
    });
    assert.ok(rim.oneShape && rim.paths===1 && rim.size<1200 && rim.ends && rim.intact);
    assert.equal(rim.vertical,vertical);
    assert.ok(rim.line!=='none' && rim.line!=='rgba(0, 0, 0, 0)' && rim.clip!=='none' && rim.mask!=='none');
  };
  // A real neck is a single closed outline with both individual lenses faded.
  const joint=async (selector,other,dx)=>{
    const native=await page.evaluate(([a,b])=>{
      const shadow=getComputedStyle(document.querySelector(b)).boxShadow;
      return shadow==='none'?getComputedStyle(document.querySelector(a)).boxShadow:shadow;
    },[selector,other]);
    const start=await press(selector);
    await pull(start,dx,0);
    const sample=await page.evaluate(([s,t])=>{
      const a=document.querySelector(s), b=document.querySelector(t), group=a._lqg;
      const r=a.getBoundingClientRect(), q=b.getBoundingClientRect();
      const d=group?.hair.getAttribute('d')||'';
      return {loops:(d.match(/M/g)||[]).length, overlap:Math.min(r.right,q.right)-Math.max(r.left,q.left),
        pair:!!group && b._lqg===group && group.layer.style.visibility==='visible',
        shared:a.classList.contains('lq-on') && b.classList.contains('lq-on'),
        seam:Math.max(+(a._lqLens?.style.opacity??1),+(b._lqLens?.style.opacity??1))};
    },[selector,other]);
    console.log('join',selector,other,sample);
    assert.ok(sample.pair&&sample.shared&&sample.loops===1);
    assert.ok(sample.seam<.1);
    await checkEdge();
    assert.equal(await page.locator(other).first().evaluate(b=>getComputedStyle(b._lqLens.depth,'::before').boxShadow),native);

    if(selector==='.wl-search') assert.equal(await page.locator('.wl-topbar .lq-on').count(),2);
    if(process.env.XAUCORE_CAPTURE && selector==='.wl-search' && dx>0)
      await page.screenshot({path:path.join(process.env.XAUCORE_CAPTURE,'header-'+theme+'.png'),clip:{x:0,y:0,width,height:104}});
    await page.mouse.up();await rest();
    assert.equal(await page.locator('.lq-on,.lq-edge,.lq-neck,.lq-lens,.lq-depth,.lq-prev,.lq-next,.lq-vert').count(),0);
  };
  {
  // A partial contact used to mask the last 14 px of the finger light before
  // the shared reflection became visible. Include both directions of travel.
  const search=page.locator('.wl-search'), box=await search.boundingBox();
  const home={x:box.x+box.width*.72,y:box.y+box.height/2+3};
  await page.mouse.move(home.x,home.y);await page.mouse.down();
  await page.waitForTimeout(280);
  assert.equal(await page.locator('.wl-topbar .lq-on').count(),0);
  const sampleEnd=async()=>{
    const r=await search.boundingBox();
    const clip={x:Math.round(r.x+r.width)-28,y:Math.round(r.y+r.height/2),width:23,height:4};
    const png=await page.screenshot({clip});
    return page.evaluate(async bytes=>{
      const im=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));
      const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;
      const g=cv.getContext('2d');g.drawImage(im,0,0);im.close();
      const data=g.getImageData(0,0,cv.width,cv.height).data;
      const line=Array.from({length:cv.width},(_,x)=>{
        let sum=0;
        for(let y=0;y<cv.height;y++)sum+=data[4*(y*cv.width+x)+1];
        return sum/cv.height;
      });
      const span=Math.round(5*devicePixelRatio);
      return {end:line.at(-1),drop:Math.max(...line.slice(span).map((v,i)=>line[i]-v))};
    },[...png]);
  };
  const initial=await sampleEnd();
  for(const dx of [5,20,5]){
    await pull(home,dx,0);
    const state=await search.evaluate(el=>{
      const group=el._lqg, spot=group.layer.querySelector('.lq-spot');
      return {loops:(group.hair.getAttribute('d')||'').split('M').length-1,
        amount:+el.style.getPropertyValue('--lqw'),light:spot && +getComputedStyle(spot).opacity};
    });
    assert.equal(state.loops,dx===5?2:1);
    assert.ok(state.light>.98 && (dx===5 ? state.amount>0 && state.amount<.6 : state.amount>.99));
    const pixels=await sampleEnd();
    console.log('contact',theme,dx,initial,pixels);
    assert.ok(pixels.drop<16 && pixels.end>=initial.end-12,'Dark strip on the illuminated end');
  }
  await pull(home,0,0);
  assert.equal(await page.locator('.wl-topbar .lq-on,.wl-topbar .lq-spot').count(),0);
  await cancel();
  }
  await joint('.wl-search','#abBal',36);
  await joint('#abBal','.wl-search',-36);
  await joint('.wl-logo','.wl-search',36);
  await joint('.wl-search','.wl-logo',-36);
  await screen('positions');
  // A slow renderer may skip displacement but must retain the same brightness.
  const filters=[];
  for(const lite of [false,true]){
    await page.evaluate(lite=>{lgBusyUntil=lite?performance.now()+60000:0;lgLateFrames=0;},lite);
    const a=await press('.wl-search'); await pull(a,30,6);
    filters.push(await page.locator('.wl-topbar .lq-neck').evaluate(b=>getComputedStyle(b).backdropFilter));
    await cancel();
  }
  assert.ok(filters[0].includes('brightness('));
  assert.equal(filters[0],filters[1]);
  await page.evaluate(()=>{lgBusyUntil=0;});

  await joint('.ab-bal','.wl-tool',35);
  await screen('markets');
  await page.evaluate(()=>{S.ui.marketOpen=true; S.ui.subtab='overview';render();});
  await page.waitForTimeout(500);
  await joint('.appbar .iconbtn','.appbar .ttl',32);
  await page.locator('[data-minifull]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await joint('[data-minifull]','[data-minitf]',32);
  // A moving preset owns one pointer. Its real buttons retain their hit targets.
  const revealQuick=async selector=>{
    await page.locator(selector).first().evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.waitForTimeout(200);
    return center(selector);
  };
  const lotStart=await revealQuick('[data-lot="0.5"]'),lotEnd=await center('[data-lot="10"]');
  const oldLot=await page.evaluate(()=>{
    window.lotPicks=0;
    document.addEventListener('click',e=>{if(e.target.closest('[data-lot]'))window.lotPicks++;},true);
    return S.ui.lot;
  });
  await touch('touchStart',lotStart);
  await page.waitForFunction(()=>document.querySelector('.miniquick')?._mqSt?.f>.99 && !_mq.size,null,{timeout:3500});
  assert.ok(await page.locator('.miniquick').evaluate(row=>{
    const s=row._mqSt, b=row.querySelector('[data-lot="0.5"]'), ink=s.ink.children[2];
    return s.drag && !b._gs && getComputedStyle(b).transform==='none'
      && +getComputedStyle(s.lens).zIndex < +getComputedStyle(b).zIndex
      && (LG_LOW || s.lens._lga[7]>0) && getComputedStyle(ink).fontSize===getComputedStyle(b).fontSize
      && [...row.querySelectorAll('button')].every(c=>c.scrollWidth<=c.clientWidth)
      && row.scrollWidth<=row.clientWidth+2;
  }));
  if(process.env.XAUCORE_CAPTURE)await page.screenshot({path:path.join(process.env.XAUCORE_CAPTURE,'quick-'+theme+'.png'),
    clip:{x:0,y:Math.floor(lotStart.y)-48,width,height:96}});
  // The moving lens uses the live text. Its three wavelengths separate at the
  // edges, and disabling dispersion must leave refraction itself intact.
  const optics=await page.locator('.miniquick').evaluate(row=>{
    const s=row._mqSt, o=s.optical;
    if(!o || !row.classList.contains('mq-optical'))return null;
    const active=DISP.drops, saved=s.power;
    const sample=()=>{
      mqRefract(s,s.items[2].x+s.items[2].w*.31,s.items[2].w*1.35,42,1,1);
      return o.frame.data.slice();
    };
    try{
      DISP.drops=true;
      const spectrum=sample();
      DISP.drops=false;
      const plain=sample();
      s.power=0;
      const flat=sample();
      let split=0,bend=0,core=0;
      for(let p=0;p<plain.length;p+=4){
        if(spectrum[p+3]>20 && Math.abs(spectrum[p]-o.r)>10){
          split++;
          if(o.field[p/4]<.002)core++;
        }
        if(Math.abs(plain[p+3]-flat[p+3])>25)bend++;
      }
      return {split,bend,core,canvas:o.frame.width*o.frame.height,accent:getComputedStyle(row).getPropertyValue('--mq-accent').trim()};
    }finally{DISP.drops=active;s.power=saved;mqPaint(s);}
  });
  assert.ok(optics && optics.split>5 && optics.bend>20 && !optics.core && optics.canvas<36000,JSON.stringify(optics));
  assert.equal(optics.accent,{light:'#0074ed',dark:'#54b4ff',aurora:'#72e5ff'}[theme]);
  console.log('optics',theme,optics);
  await touch('touchMove',lotEnd);
  await page.waitForTimeout(180);
  assert.equal(await page.evaluate(()=>S.ui.lot),oldLot);
  await touch('touchCancel');
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(()=>[S.ui.lot,window.lotPicks,document.querySelectorAll('.mq-moving').length]),[oldLot,0,0]);
  await touch('touchStart',lotStart);
  await touch('touchMove',lotEnd);
  await touch('touchEnd');
  await page.waitForTimeout(620);
  assert.deepEqual(await page.evaluate(()=>[S.ui.lot,window.lotPicks,document.getElementById('ovLot').value,_mq.size]),[10,1,'10.00',0]);
  assert.equal(await page.locator('.miniquick [aria-pressed=true]').getAttribute('data-lot'),'10');
  // Consecutive taps can arrive before the previous drop has faded.
  for(const value of [1,0.1,10,0.5]){
    const pt=await center('[data-lot="'+value+'"]');
    await page.mouse.click(pt.x,pt.y);
    await page.waitForTimeout(85);
    assert.equal(await page.evaluate(()=>S.ui.lot),value);
  }
  assert.equal(await page.evaluate(()=>window.lotPicks),5);
  const lastRange=await page.locator('[data-minirange]').last().getAttribute('data-minirange');
  const rangeStart=await revealQuick('[data-minirange]'),rangeEnd=await center('[data-minirange="'+lastRange+'"]');
  await touch('touchStart',rangeStart);
  await touch('touchMove',rangeEnd);
  await touch('touchEnd');
  await page.waitForTimeout(650);
  assert.deepEqual(await page.evaluate(()=>[S.ui.miniRange,document.querySelectorAll('.mq-moving').length]),[lastRange,0]);
  assert.ok(await page.evaluate(()=>document.querySelector('[data-minirange].on')?.dataset.minirange===S.ui.miniRange &&
    document.querySelector('[data-minitf]').textContent===L(MINI_TF_LABEL[S.ui.miniTF] || 'м1')));
  await page.evaluate(v=>{S.ui.lot=v;mqMarkLots();setTxt('ovLot',fmt(v,2));},oldLot);
  await screen('markets');
  const logo=await center('.wl-logo');
  await page.evaluate(()=>{
    window.drawerFrames=[];
    const f=()=>{
      const panel=document.querySelector('.am-sheet');
      if(panel?._lq){
        const q=panel._lq;
        drawerFrames.push({p:q.p,ink:+getComputedStyle(panel.querySelector('.am-head')).opacity,
          x:+getComputedStyle(q.x).opacity,h:parseFloat(q.rim.style.height),target:q.F.height});
        if(q.p===1)return;
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await page.touchscreen.tap(logo.x,logo.y);
  await page.waitForFunction(()=>document.body.classList.contains('amenu-open'),null,{timeout:4000});
  const frames=await page.evaluate(()=>drawerFrames);
  console.log('drawer',frames.length,'frames');
  assert.ok(frames.some(f=>f.p>0 && f.p<1));
  assert.ok(frames.every(f=>f.ink>.9 || f.x>.95));
  assert.ok(frames.filter(f=>f.h>f.target*.5).every(f=>f.ink>.95));
  assert.equal(await page.locator('.amodal').count(),1);
  await page.evaluate(()=>closeModal());
  await page.waitForFunction(()=>document.querySelector('.am-sheet')?._lq?.p<.8,null,{timeout:3000});
  await page.evaluate(()=>openAppMenu());
  await page.waitForFunction(()=>document.body.classList.contains('amenu-open'),null,{timeout:4000});
  assert.equal(await page.locator('.amodal').count(),1);
  await page.evaluate(()=>closeModal());
  await page.waitForFunction(()=>!document.querySelector('.amodal'),null,{timeout:4000});
  assert.equal(await page.locator('.wl-logo').evaluate(el=>getComputedStyle(el).opacity),'1');
  const before=await info('#abBal'), p=await press('#abBal');
  await pull(p,19,3);
  const held=await info('#abBal');
  console.log('balance',held.x,held.sx,held.dx);
  assert.ok(held.x>4 && held.x<9 && held.sx>1.04 && held.sx<1.13);
  assert.ok(held.shine && held.dx<0 && held.width>before.width);
  if(await page.locator('#abBal').evaluate(b=>b._gs.lite))assert.equal(held.lens,before.lens);
  else assert.notEqual(held.lens,before.lens);
  await page.evaluate(()=>setTxt('abBal','12 345.67','pos'));
  assert.equal(await page.locator('#abBal .bal-value').innerText(),'12 345.67');
  assert.equal(await page.locator('#abBal.pos.pressing .lg-milk').count(),1);
  await page.mouse.up();await rest();
  assert.equal(await page.locator('#abBal').evaluate(b=>b._lga[0]===b.offsetWidth && b._lga[2]===undefined),true);
  assert.equal(await page.locator('.modal .sheet').count(),0);
  await page.evaluate(()=>updateLive());
  await page.waitForFunction(lens=>document.querySelector('#abBal')._lg===lens,before.lens,{timeout:3000});
  await press('.wl-search');await cancel();
  await press('.wl-logo');await cancel();
  await press('.wl-row');await cancel();
  await press('.fabnew');await cancel();
  for(const off of ['headers','all']){
    await page.evaluate(k=>{const d=document.documentElement.dataset;if(k==='all')d.glass='off';else d.lgoff=k;},off);
    const point=await center('#abBal');
    await page.mouse.move(point.x,point.y);await page.mouse.down();
    assert.equal(await page.locator('#abBal.pressing').count(),0);
    await cancel();
    await page.evaluate(()=>{document.documentElement.dataset.glass='on';delete document.documentElement.dataset.lgoff;});
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>MO.soft);
  await press('#abBal');
  assert.equal((await info('#abBal')).x,0);
  assert.equal((await info('#abBal')).width,before.width);
  await cancel();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!MO.soft);
  await screen('more');
  await press('.mc-bal');await cancel();
  await press('.mc-act');await cancel();
  await press('.mc-pill');await cancel();
  assert.equal(await page.locator('[data-act=gotowallet]').count(),0);
  await screen('chart');
  await page.evaluate(()=>{window.orders=[];quickTrade=side=>window.orders.push(side);});
  const zoom=await press('.chzoom button');
  await pull(zoom,0,25);
  const lens=await info('.chzoom button');
  console.log('zoom',lens.y,lens.joint);
  assert.ok(lens.y>5 && lens.joint>.1);
  await checkEdge(true);
  await page.mouse.up();await rest();
  // The two zoom buttons and gear have separate layout containers.
  // Their surface can turn a corner, or meet a pill on the next row.
  const minus='[data-chz="out"]', gear='.chset';
  const barWidth=await page.evaluate(()=>chart.barW);
  const checkContact=async (selector,dx,dy,expected,label)=>{
    const a=await press(selector);
    await pull(a,dx,dy);
    const state=await page.evaluate(s=>{
      const el=document.querySelector(s), group=el._lqg, path=group.hair;
      const d=path.getAttribute('d')||'', origin=group.edge.getBoundingClientRect();
      const joined=group.members.filter(m=>m.el.classList.contains("lq-on")).map(m=>m.el);
      const inside=b=>{
        const r=b.getBoundingClientRect();
        return path.isPointInFill(new DOMPoint(r.left+r.width/2-origin.left,r.top+r.height/2-origin.top));
      };
      return {keys:joined.map(b=>b.dataset.chz||b.dataset.act).sort(),inside:joined.every(inside),
        loops:(d.match(/M/g)||[]).length,valid:!d.includes('NaN') && d.endsWith('Z'),
        onChart:group.box.matches('.chartbox') && group.layer.style.visibility==='visible'};
    },selector);
    assert.deepEqual(state.keys,expected.slice().sort());
    assert.ok(state.onChart && state.valid && state.inside && state.loops===1, JSON.stringify(state));
    await checkEdge();
    if(process.env.XAUCORE_CAPTURE && label){
      const p=await center(minus);
      await page.screenshot({path:path.join(process.env.XAUCORE_CAPTURE,label+'-'+theme+'.png'),
        clip:{x:0,y:Math.floor(p.y)-90,width:225,height:170}});
    }
    await page.mouse.up(); await rest();
    assert.equal(await page.locator('.chartbox .lq-on,.chartbox .lq-neck,.chartbox .lq-edge,.chartbox .lq-depth').count(),0);
    assert.equal(await page.locator('.modal').count(),0);
    assert.deepEqual(await page.evaluate(()=>orders),[]);
  };
  await checkContact(minus,29,0,['out','chartset'],'gear');
  await checkContact(gear,-26,0,['out','chartset']);
  await checkContact(minus,18,-16,['in','out','chartset'],'corner');
  await checkContact(minus,0,33,['out','chartsym'],'under');
  await checkContact(gear,-22,22,['out','chartset','chartsym']);
  // Exercise real touch delivery as well as mouse movement. A cancelled drag
  // must not zoom the chart, open settings or leave a mask on a neighbour.
  for(const [s,dx,dy,n] of [[gear,-24,0,2],[minus,18,-16,3]]){
    const pt=await center(s);
    await touch('touchStart',pt);
    await touch('touchMove',{x:pt.x+dx,y:pt.y+dy});
    await page.waitForFunction(n=>document.querySelectorAll('.chartbox .lq-on').length===n,n,{timeout:4000});
    await touch(s===gear?'touchEnd':'touchCancel'); await rest();
    assert.equal(await page.locator('.chartbox .lq-on,.chartbox .lq-depth,.modal').count(),0);
  }
  assert.equal(await page.evaluate(()=>chart.barW),barWidth);
  console.log("chart contacts passed");
  const symbol=await press('.chpill.sym');
  await pull(symbol,32,0);
  const neck=await info('.chpill.sym');
  console.log('symbol + timeframe',neck.joint);
  assert.ok(neck.joint>.1);
  await checkEdge();
  assert.equal(await page.locator('.chset.lq-on,.chtrade .lq-on').count(),0);
  await page.mouse.up();await rest();
  await page.evaluate(()=>openTFPop(tfPill()));
  await page.waitForFunction(()=>_lqM.tf?.pop?._lq?.still,null,{timeout:4000});
  assert.ok(await page.locator('.lg-pop [data-tfpick]').count()>1);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!_lqM.tf,null,{timeout:4000});
  assert.equal(await page.locator('.chpill[data-act=charttf]').evaluate(b=>getComputedStyle(b).opacity),'1');
  // A skipped last frame must not re-enable the button's native opacity
  // transition before it has returned to fully visible.
  await page.evaluate(()=>openTFPop(tfPill()));
  await page.waitForFunction(()=>_lqM.tf?.pop?._lq?.still,null,{timeout:4000});
  assert.equal(await page.evaluate(()=>{
    const b=tfPill();
    if(getComputedStyle(b).opacity!=='0') return false;
    lqMenuClose("tf",true);
    return getComputedStyle(b).opacity==='1' && !b.classList.contains("lq-source");
  }),true);
  const seam=await page.locator('.cht.buy').boundingBox();
  const buy=await press('.cht.buy');
  await pull(buy,-28,0);
  const trade=await info('.cht.buy');
  assert.ok(trade.x<0 && trade.sx>1 && trade.joint===0);
  assert.equal(await page.locator('.cht.sell.pressing').count(),0);
  assert.deepEqual(await page.locator('.cht.buy').boundingBox(),seam);
  await page.mouse.move(buy.x,buy.y);await page.mouse.up();await rest();
  assert.deepEqual(await page.evaluate(()=>orders),[]);
  await touch('touchStart',buy);
  await touch('touchMove',{x:buy.x-27,y:buy.y});
  await page.waitForFunction(()=>document.querySelector('.cht.buy')._gs?.ox < -2,null,{timeout:3000});
  await touch('touchEnd');await rest();
  assert.deepEqual(await page.evaluate(()=>orders),[]);
  await touch('touchStart',buy);await touch('touchCancel');await rest();
  assert.deepEqual(await page.evaluate(()=>orders),[]);
  await page.touchscreen.tap(buy.x,buy.y);await rest();
  assert.deepEqual(await page.evaluate(()=>orders),['buy']);
  await page.locator('.cht.sell').press('Enter');
  assert.deepEqual(await page.evaluate(()=>orders),['buy','sell']);
  await press('.cht-lot');await cancel();
  await page.evaluate(()=>openTicket());
  await page.waitForTimeout(500);
  // Keep the field in place. From the fourth of the opening onward
  // the rows must be readable and firmly attached to the field.
  const field=await center('#otSym');
  await page.evaluate(()=>{
    window.menuFrames=[];
    const read=()=>{
      const pop=_lqM.otm?.pop,q=pop?._lq;
      if(q){
        const r=pop.getBoundingClientRect(), a=document.querySelector('#otSym').getBoundingClientRect();
        const cs=getComputedStyle(q.inner);
        menuFrames.push({p:q.p, ink:+cs.opacity,filter:cs.filter,
          edge:q.dn?r.top-a.bottom:a.top-r.bottom,stable:pop.offsetHeight===Math.round(q.F.h)});
        if(q.still)return;
      }
      requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  });
  await page.touchscreen.tap(field.x,field.y);
  await page.waitForFunction(()=>_lqM.otm?.pop?._lq?.still,null,{timeout:4000});
  const menuSamples=await page.evaluate(()=>menuFrames);
  assert.ok(menuSamples.length);
  assert.ok(menuSamples.every(f=>f.filter==='none' && f.stable && (f.p<.25 || f.ink>.68)));
  assert.ok(menuSamples.every(f=>f.edge >= -1 && f.edge <= 9));
  assert.equal(await page.locator('.ot-menu [role=menuitemradio]').count(),3);
  assert.equal(await page.locator('.ot-menu .on').innerText().then(t=>t.includes('XAUUSD')),true);
  console.log('instrument menu',menuSamples.length,'frames');
  if(process.env.XAUCORE_CAPTURE)
    await page.screenshot({path:path.join(process.env.XAUCORE_CAPTURE,'ticket-'+theme+'.png'),clip:{x:0,y:Math.max(0,Math.floor(field.y)-66),width,height:320}});
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!_lqM.otm,null,{timeout:3000});
  await page.evaluate(()=>document.getElementById('otSym').click());
  await page.waitForFunction(()=>_lqM.otm?.pop?._lq?.p>.15,null,{timeout:3000});
  const turn=await page.evaluate(()=>{
    const a=document.getElementById('otSym'), pop=_lqM.otm.pop;
    lqMenuClose('otm'); a.click();
    return pop===_lqM.otm.pop && !pop._lq.closing && document.querySelectorAll('.ot-menu').length===1;
  });
  assert.equal(turn,true);
  await page.waitForFunction(()=>_lqM.otm?.pop?._lq?.still,null,{timeout:4000});
  await page.locator('.ot-menu .on').tap();
  await page.waitForFunction(()=>!_lqM.otm,null,{timeout:3000});
  await page.evaluate(()=>{ window.ticketShell=document.querySelector('.ot-sheet'); });
  for(const next of ['EURUSD','XAUUSD']){
    await page.locator('#otSym').tap();
    await page.waitForFunction(()=>_lqM.otm?.pop?._lq?.still,null,{timeout:4000});
    await page.locator('.ot-menu [data-v="'+next+'"]').tap();
    await page.waitForFunction(v=>curSym()===v && document.querySelector('#otSym').textContent.includes(v),next,{timeout:4000});
    assert.ok(await page.evaluate(()=>window.ticketShell===document.querySelector('.ot-sheet')));
    assert.deepEqual(await page.evaluate(()=>orders),['buy','sell']);
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>MO.soft);
  assert.equal(await page.evaluate(()=>{
    document.getElementById('otSym').click();
    const still=_lqM.otm.pop._lq.still; lqMenuClose('otm'); return still && !_lqM.otm;
  }),true);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!MO.soft);
  await page.evaluate(()=>otSetType('limit'));
  await page.waitForTimeout(350);
  await joint('.ot-st[data-step=ent][data-d="-1"]','.ot-st[data-step=ent][data-d="1"]',28);

  await page.evaluate(()=>otSetType("market"));await page.waitForTimeout(450);
  if(await page.locator('#otGo').isEnabled()){
    await press('#otGo');await cancel();
  }
  await press('.ot-sheet .close');await cancel();
  assert.equal(await page.locator('.pressing,.lg-milk,.lg-sample').count(),0);
  assert.equal(await page.evaluate(()=>MO.errs),0);
  // Exercise the no-SVG branch in Chrome with a neutral test user agent.
  await client.send('Emulation.setUserAgentOverride',{userAgent:'XAUCORE-Canvas-Regression/1'});
  await page.reload();await page.waitForSelector('.bottomnav',{timeout:90000});
  await page.evaluate(()=>{stopLoop();_bootPaused=true;});
  await screen('chart');
  assert.equal(await page.evaluate(()=>LG_LENS),false);
  // In Aurora the chart may be transparent between grid lines. Put a
  // deterministic marker under the control in this isolated test page.
  await page.evaluate(()=>{
    const c=document.querySelector('#chartCanvas'), box=c.getBoundingClientRect();
    const r=document.querySelector('.chzoom button').getBoundingClientRect();
    const ctx=c.getContext('2d');ctx.save();
    ctx.setTransform(c.width/box.width,0,0,c.height/box.height,0,0);
    ctx.fillStyle='#1890df';ctx.fillRect(r.left-box.left,r.top-box.top,r.width,r.height);
    ctx.restore();
  });
  const chartButton=await press('.chzoom button');
  await pull(chartButton,12,2);
  const pixels=await page.locator('.chzoom .lg-sample').evaluate(c=>
    c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0));
  assert.ok(pixels);
  await cancel();
  assert.equal(await page.locator('.lg-sample').count(),0);
  await page.evaluate(()=>document.documentElement.dataset.lgoff='refract');
  await press('.chzoom button');
  assert.equal(await page.locator('.lg-sample').count(),0);
  await cancel();
  assert.equal(await page.evaluate(()=>MO.errs),0);
  assert.equal(await page.evaluate(()=>WALLET_SOON),true);
  console.log('touch checks passed');
  assert.deepEqual(errors,[]);
  await ctx.close();
  }
}finally{await browser.close();}
