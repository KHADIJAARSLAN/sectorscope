// SectorScope dashboard — vanilla JS + SVG. Two modes: window "explore" and year "story".
const S = DATA.sectors, byName = Object.fromEntries(S.map(s=>[s.name,s]));
const N = DATA.dates.length, tip = document.getElementById('tip');
let metric='sharpe', selected='Info Tech', a=0, b=N-1, yearMode=false;
const visible = new Set(S.map(s=>s.name));
const yscrub = document.getElementById('yscrub');
const fmtP = v=>(v>=0?'+':'')+v.toFixed(1)+'%';
const MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const fmtD = i=>{const d=new Date(DATA.dates[i]); return MO[d.getMonth()]+' '+d.getFullYear();};
const SVGNS='http://www.w3.org/2000/svg';

// ---------- metric computation over window [a,b] ----------
function metricsOver(name){
  const P=DATA.prices[name]; let first=null,last=null,prev=null,n=0,dr=[];
  for(let i=a;i<=b;i++){const p=P[i]; if(p==null) continue;
    if(first==null)first=p; last=p; n++; if(prev!=null)dr.push(p/prev-1); prev=p;}
  if(n<25) return null;
  const ann=Math.pow(last/first,252/n)-1;
  const m=dr.reduce((s,x)=>s+x,0)/dr.length;
  const varr=dr.reduce((s,x)=>s+(x-m)*(x-m),0)/(dr.length-1);
  const vol=Math.sqrt(varr)*Math.sqrt(252);
  return {ret:ann*100, vol:vol*100, sharpe: vol? ann/vol : 0};
}
function curData(){const o={}; S.forEach(s=>{const m=metricsOver(s.name); if(m)o[s.name]=m;}); return o;}

// ---------- avg cross-sector correlation over window (insight #3) ----------
function avgCorr(){
  const names=S.filter(s=>visible.has(s.name)).map(s=>s.name);
  const R={}; names.forEach(nm=>{const P=DATA.prices[nm],arr=[];
    for(let i=a+1;i<=b;i++){const p=P[i],q=P[i-1]; arr.push((p!=null&&q!=null)?p/q-1:null);} R[nm]=arr;});
  let sum=0,cnt=0;
  for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){
    const x=R[names[i]],y=R[names[j]]; let n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0;
    for(let k=0;k<x.length;k++){if(x[k]==null||y[k]==null)continue;n++;sx+=x[k];sy+=y[k];sxx+=x[k]*x[k];syy+=y[k]*y[k];sxy+=x[k]*y[k];}
    if(n<20)continue;
    const cov=sxy/n-(sx/n)*(sy/n), vx=sxx/n-(sx/n)**2, vy=syy/n-(sy/n)**2, c=cov/Math.sqrt(vx*vy);
    if(isFinite(c)){sum+=c;cnt++;}
  }
  return cnt?sum/cnt:null;
}
function renderDiv(){
  const el=document.getElementById('divmeter');
  if(yearMode){el.style.display='none'; return;} el.style.display='';
  const c=avgCorr();
  if(c==null){el.innerHTML='Average cross-sector correlation — not enough data in this window.'; return;}
  const pct=Math.max(0,Math.min(1,c))*100;
  el.innerHTML=`<div class="top"><span>Diversification — avg cross-sector correlation</span><b>${c.toFixed(2)}</b></div>
  <div class="track"><div class="fillc" style="width:${pct.toFixed(0)}%"></div></div>
  <div style="margin-top:4px">Higher = sectors move together, so diversification helps less. Try the <b>COVID crash</b> preset — it spikes toward 1.</div>`;
}

// ---------- sidebar: sector checkboxes ----------
const checks=document.getElementById('checks');
S.forEach(s=>{const d=document.createElement('div');d.className='chk on';
  d.innerHTML=`<span class="box">✓</span><span class="dot" style="background:${s.color}"></span>${s.name}`;
  d.onclick=()=>{ if(visible.has(s.name)){visible.delete(s.name);d.className='chk off';d.querySelector('.box').textContent='';}
    else{visible.add(s.name);d.className='chk on';d.querySelector('.box').textContent='✓';} redraw();};
  checks.appendChild(d);});

// ---------- metric toggle ----------
document.getElementById('metric').onclick=e=>{const btn=e.target.closest('button'); if(!btn)return;
  metric=btn.dataset.m;[...e.currentTarget.children].forEach(c=>c.classList.toggle('on',c===btn));
  if(yearMode) exitYear();
  document.getElementById('scsub').textContent='Each bubble is a sector · size = '+(metric==='vol'?'risk':metric==='ret'?'return':'Sharpe')+' · click to select'; draw();};

// ---------- period presets ----------
const pills=document.getElementById('pills');
pills.onclick=e=>{const btn=e.target.closest('button'); if(!btn)return;
  if(yearMode) exitYear();
  const [p0,p1]=DATA.presets[btn.dataset.p]; a=p0;b=p1;
  r0.value=a; r1.value=b; [...pills.children].forEach(c=>c.classList.toggle('on',c===btn));
  syncRange(); draw();};

// ---------- date range slider ----------
const r0=document.getElementById('r0'), r1=document.getElementById('r1'), fill=document.getElementById('fill');
r0.max=N-1; r1.max=N-1; r1.value=N-1;
function syncRange(){ fill.style.left=(a/(N-1)*100)+'%'; fill.style.width=((b-a)/(N-1)*100)+'%';
  document.getElementById('d0').textContent=fmtD(a); document.getElementById('d1').textContent=fmtD(b);}
function onRange(){ let x0=+r0.value,x1=+r1.value; if(x0>x1){[x0,x1]=[x1,x0];}
  if(x1-x0<20) return; if(yearMode) exitYear();
  a=x0;b=x1; [...pills.children].forEach(c=>c.classList.remove('on')); syncRange(); draw();}
r0.oninput=onRange; r1.oninput=onRange;

function redraw(){ if(yearMode) playFrame(YEARS[yi]); else draw(); }

// ---------- scatter (window mode) ----------
function sizeKey(){
  const t={sharpe:'<b>Bubble size = Sharpe ratio</b> — a bigger bubble means more return for the risk taken (the best risk-adjusted sectors).',
           ret:'<b>Bubble size = annualized return</b> — a bigger bubble means a higher raw return.',
           vol:'<b>Bubble size = risk (volatility)</b> — a bigger bubble means a bumpier, riskier ride.'};
  return t[metric]+' &nbsp;·&nbsp; left = safer, right = riskier &nbsp;·&nbsp; higher up = higher return.';
}
function restoreOpacity(svg){ svg.querySelectorAll('circle.node').forEach(c=>c.setAttribute('fill-opacity', c.dataset.n===selected?.95:.78)); }
function draw(){
  document.getElementById('sizekey').innerHTML=sizeKey(); renderDiv();
  const P=curData();
  const items=S.filter(s=>visible.has(s.name)&&P[s.name]).map(s=>({s,...P[s.name]}));
  const svg=document.getElementById('scatter');
  if(!items.length){svg.innerHTML='<text x="360" y="180" text-anchor="middle" fill="#9aa7b8" font-size="13">No sector has enough data in this window.</text>'; drawDetailWindow(P); drawRotation(); return;}
  const W=720,H=360,m={l:56,r:18,t:16,b:52};
  const xs=items.map(d=>d.vol),ys=items.map(d=>d.ret);
  let xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
  const xp=(xmax-xmin||10)*.15,yp=(ymax-ymin||10)*.15;
  const x0=xmin-xp,x1=xmax+xp,y0=ymin-yp,y1=ymax+yp;
  const X=v=>m.l+(v-x0)/(x1-x0)*(W-m.l-m.r), Y=v=>H-m.b-(v-y0)/(y1-y0)*(H-m.t-m.b);
  const mv=items.map(d=>d[metric]),lo=Math.min(...mv),hi=Math.max(...mv);
  const R=v=> 9+(hi>lo?(v-lo)/(hi-lo):.5)*26;
  let g='';
  // sweet-spot shading (top-left: low risk, high return)
  const mx=(x0+x1)/2,my=(y0+y1)/2;
  g+=`<rect x="${m.l}" y="${m.t}" width="${(X(mx)-m.l).toFixed(1)}" height="${(Y(my)-m.t).toFixed(1)}" fill="#15a06b" fill-opacity="0.055"/>`;
  g+=`<text class="slabel" x="${m.l+6}" y="${m.t+13}" font-size="10" font-weight="700" fill="#0c7a4f">↖ best: high return, low risk</text>`;
  g+='<g font-family="Inter" font-size="10" fill="#9aa7b8">';
  for(let i=0;i<=4;i++){const vy=y0+(y1-y0)*i/4,py=Y(vy); g+=`<line x1="${m.l}" y1="${py}" x2="${W-m.r}" y2="${py}" stroke="#eef2f7"/><text x="${m.l-8}" y="${py+3}" text-anchor="end">${vy.toFixed(0)}%</text>`;}
  for(let i=0;i<=4;i++){const vx=x0+(x1-x0)*i/4,px=X(vx); g+=`<text x="${px}" y="${H-m.b+15}" text-anchor="middle">${vx.toFixed(0)}%</text>`;}
  g+=`<text x="${m.l}" y="${H-6}" font-size="10.5" fill="#6b7685">← safer</text><text x="${W-m.r}" y="${H-6}" text-anchor="end" font-size="10.5" fill="#6b7685">riskier →</text><text x="15" y="${(m.t+H-m.b)/2}" transform="rotate(-90 15 ${(m.t+H-m.b)/2})" text-anchor="middle" font-size="10.5" fill="#6b7685">higher return ↑</text></g>`;
  items.sort((p,q)=>R(q[metric])-R(p[metric]));
  items.forEach(d=>{const cx=X(d.vol),cy=Y(d.ret),r=R(d[metric]);
    g+=`<circle class="node" data-n="${d.s.name}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${d.s.color}" fill-opacity="${d.s.name===selected?.95:.78}" stroke="${d.s.name===selected?'#162033':'#fff'}" stroke-width="${d.s.name===selected?2.5:1}"/>`;});
  // de-collided labels with white halo
  const labs=items.map(d=>({name:d.s.name,x:X(d.vol),y:Y(d.ret)-R(d[metric])-5,sel:d.s.name===selected}));
  labs.sort((p,q)=>p.y-q.y);
  for(let i=0;i<labs.length;i++)for(let j=0;j<i;j++){
    const A=labs[i],B=labs[j],wa=A.name.length*5.3,wb=B.name.length*5.3;
    if(Math.abs(A.x-B.x)<(wa+wb)/2 && Math.abs(A.y-B.y)<12) A.y=B.y-12;}
  labs.forEach(L=>{g+=`<text class="slabel" x="${L.x.toFixed(1)}" y="${L.y.toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#162033" font-family="Inter">${L.name}</text>`;});
  svg.innerHTML=g;
  svg.querySelectorAll('circle.node').forEach(c=>{
    c.onclick=()=>{selected=c.dataset.n; draw();};
    c.onmouseenter=()=>{svg.querySelectorAll('circle.node').forEach(o=>o.setAttribute('fill-opacity', o===c?.95:.16));};
    c.onmouseleave=()=>{restoreOpacity(svg); tip.style.opacity=0;};
    c.onmousemove=ev=>{const d=byName[c.dataset.n],p=P[d.name];
      tip.innerHTML=`<b>${d.name}</b> (${d.ticker})<br>Return ${fmtP(p.ret)} · Risk ${p.vol.toFixed(1)}% · Sharpe ${p.sharpe.toFixed(2)}`;
      tip.style.left=(ev.clientX+12)+'px';tip.style.top=(ev.clientY-10)+'px';tip.style.opacity=1;};});
  drawDetailWindow(P); drawRotation();
}

// ---------- rotation heatmap (linked: click to select, highlight selected) ----------
function rankColor(rk){const t=(rk-1)/10,st=[[27,122,75],[86,185,129],[232,193,90],[232,138,90],[224,83,61]];
  const i=Math.min(3,Math.floor(t*4)),f=t*4-i,x=st[i],y=st[i+1];
  return `rgb(${x.map((v,k)=>Math.round(v+(y[k]-v)*f)).join(',')})`;}
function drawRotation(){
  const svg=document.getElementById('rot'),years=[2019,2020,2021,2022,2023,2024];
  const rows=[...S].sort((p,q)=>(DATA.ranks[p.name][2024]||99)-(DATA.ranks[q.name][2024]||99));
  const W=720,lh=18,x0=96,cw=(W-x0-10)/years.length; let g='<g font-family="Inter" font-size="9">';
  years.forEach((y,j)=>g+=`<text x="${x0+cw*j+cw/2}" y="12" text-anchor="middle" fill="#9aa7b8">${y}</text>`);
  rows.forEach((s,i)=>{const yy=20+i*lh, sel=s.name===selected;
    if(sel) g+=`<rect x="${x0-92}" y="${yy-1}" width="${W-x0+96}" height="${lh-1}" rx="3" fill="none" stroke="#2f6fed" stroke-width="1.6"/>`;
    g+=`<text x="${x0-8}" y="${yy+12}" text-anchor="end" fill="${sel?'#2f6fed':'#6b7685'}" font-size="9.5" font-weight="${sel?700:400}">${s.name}</text>`;
    years.forEach((y,j)=>{const rk=DATA.ranks[s.name][y]; if(rk==null)return;
      g+=`<rect class="rc" data-n="${s.name}" data-y="${y}" data-r="${rk}" x="${x0+cw*j+1}" y="${yy}" width="${cw-2}" height="${lh-3}" rx="2" fill="${rankColor(rk)}" style="cursor:pointer"/>`;});});
  g+='</g>'; svg.setAttribute('viewBox',`0 0 720 ${20+rows.length*lh+6}`); svg.innerHTML=g;
  svg.querySelectorAll('.rc').forEach(c=>{
    c.onclick=()=>{selected=c.dataset.n; redraw();};
    c.onmousemove=ev=>{tip.innerHTML=`<b>${c.dataset.n}</b> — ${c.dataset.y}: rank #${c.dataset.r} of 11`;tip.style.left=(ev.clientX+12)+'px';tip.style.top=(ev.clientY-10)+'px';tip.style.opacity=1;};
    c.onmouseleave=()=>tip.style.opacity=0;});
}

// ---------- detail panel ----------
function renderDetail(m, sub, hiYear){
  const s=byName[selected], ann=DATA.annual[selected];
  const years=Object.keys(ann).map(Number).sort((p,q)=>p-q);
  const maxAbs=Math.max(...years.map(y=>Math.abs(ann[y])),1);
  let pos=years.filter(y=>ann[y]>0).length, bestY=years[0],worstY=years[0];
  years.forEach(y=>{if(ann[y]>ann[bestY])bestY=y; if(ann[y]<ann[worstY])worstY=y;});
  let bars='';
  years.forEach(y=>{const v=ann[y],w=Math.abs(v)/maxAbs*100,col=v>=0?'#15a06b':'#e0533d',on=(y===hiYear);
    bars+=`<div class="ybar" style="${on?'background:#eef4ff;border-radius:4px;padding:1px 2px':''}"><span class="yr" style="${on?'color:#2f6fed;font-weight:700':''}">${y}</span><span class="bwrap"><span class="bar" style="left:0;width:${w}%;background:${col}"></span></span><span class="val" style="color:${col}">${fmtP(v)}</span></div>`;});
  document.getElementById('detail').innerHTML=`<span class="tag">SELECTED</span>
  <h3 style="margin:8px 0 1px;font-size:18px">${s.name}</h3>
  <div style="font-size:11.5px;color:var(--mut);margin-bottom:8px">${s.ticker} · ${sub}</div>
  ${m?`<div class="kpi"><span class="l">${hiYear?'Return ('+hiYear+')':'Annualized return'}</span><span class="v" style="color:${m.ret>=0?'#15a06b':'#e0533d'}">${fmtP(m.ret)}</span></div>
  <div class="kpi"><span class="l">Risk (volatility)</span><span class="v">${m.vol.toFixed(1)}%</span></div>
  <div class="kpi"><span class="l">Sharpe ratio</span><span class="v" style="color:#2f6fed">${m.sharpe.toFixed(2)}</span></div>`
  :`<div class="row2">Not enough data for this sector here (its ETF launched later).</div>`}
  <div style="margin:13px 0 5px;font-size:11.5px;color:var(--mut);font-weight:600">Return by calendar year</div>
  ${bars}
  <div class="row2" style="margin-top:8px"><span>Best — ${bestY}</span><span style="color:#15a06b;font-weight:700">${fmtP(ann[bestY])}</span></div>
  <div class="row2"><span>Worst — ${worstY}</span><span style="color:#e0533d;font-weight:700">${fmtP(ann[worstY])}</span></div>
  <div class="row2"><span>Years positive</span><span>${pos} of ${years.length}</span></div>`;
}
function drawDetailWindow(P){ renderDetail(P[selected], fmtD(a)+' – '+fmtD(b), null); }

// ================= Year "story" mode =================
let playing=false, playTimer=null, YEARS=[], FB=null, SR=null, playNodes={}, yi=0;
(function initPlay(){
  const ys=new Set(); S.forEach(s=>Object.keys(DATA.yearly[s.name]||{}).forEach(y=>ys.add(+y)));
  YEARS=[...ys].sort((p,q)=>p-q);
  let xs=[],ys2=[],sh=[]; S.forEach(s=>Object.values(DATA.yearly[s.name]||{}).forEach(o=>{xs.push(o.vol);ys2.push(o.ret);sh.push(o.sharpe);}));
  FB={x0:Math.min(...xs)-3,x1:Math.max(...xs)+4,y0:Math.min(...ys2)-6,y1:Math.max(...ys2)+6};
  SR={lo:Math.min(...sh),hi:Math.max(...sh)};
  yscrub.max=YEARS.length-1;
})();
const STORY={2013:'The post-crisis bull market gets going — most sectors up, risk low.',
 2015:'A flat, choppy year — the sectors scatter apart.',
 2018:'Volatility returns and most sectors dip into the red.',
 2020:'<b>COVID crash</b> — every bubble lurches far to the right as risk explodes.',
 2021:'A broad rally — almost everything is up and to the left.',
 2022:'<b>Bear market</b> — Energy rockets up while Tech sinks to the bottom.',
 2024:'Leadership narrows again; a few sectors pull ahead.'};
function playAxis(){
  const W=720,H=360,m={l:56,r:18,t:16,b:52},{x0,x1,y0,y1}=FB;
  const X=v=>m.l+(v-x0)/(x1-x0)*(W-m.l-m.r), Y=v=>H-m.b-(v-y0)/(y1-y0)*(H-m.t-m.b);
  let g='<g font-family="Inter" font-size="10" fill="#9aa7b8">';
  for(let i=0;i<=4;i++){const vy=y0+(y1-y0)*i/4,py=Y(vy);g+=`<line x1="${m.l}" y1="${py}" x2="${W-m.r}" y2="${py}" stroke="#eef2f7"/><text x="${m.l-8}" y="${py+3}" text-anchor="end">${vy.toFixed(0)}%</text>`;}
  for(let i=0;i<=4;i++){const vx=x0+(x1-x0)*i/4,px=X(vx);g+=`<text x="${px}" y="${H-m.b+15}" text-anchor="middle">${vx.toFixed(0)}%</text>`;}
  g+=`<text x="${m.l}" y="${H-6}" font-size="10.5" fill="#6b7685">← safer</text><text x="${W-m.r}" y="${H-6}" text-anchor="end" font-size="10.5" fill="#6b7685">riskier →</text><text x="15" y="${(m.t+H-m.b)/2}" transform="rotate(-90 15 ${(m.t+H-m.b)/2})" text-anchor="middle" font-size="10.5" fill="#6b7685">higher return ↑</text></g>`;
  g+=`<text id="yrmark" class="yearmark" x="${W/2}" y="${H/2+34}" text-anchor="middle" font-size="94"></text><g id="pts"></g>`;
  const svg=document.getElementById('scatter'); svg.innerHTML=g;
  playNodes={}; const pts=svg.querySelector('#pts'), cx0=X((FB.x0+FB.x1)/2), cy0=Y((FB.y0+FB.y1)/2);
  S.forEach(s=>{const c=document.createElementNS(SVGNS,'circle');
    c.setAttribute('class','node');c.setAttribute('fill',s.color);c.setAttribute('stroke','#fff');
    c.setAttribute('r',0);c.setAttribute('cx',cx0);c.setAttribute('cy',cy0);c.setAttribute('fill-opacity',0);
    c.onclick=()=>{selected=s.name; playFrame(YEARS[yi]);};
    c.onmousemove=ev=>{const o=(DATA.yearly[s.name]||{})[YEARS[yi]]; if(!o)return;
      tip.innerHTML=`<b>${s.name}</b> — ${YEARS[yi]}<br>Return ${fmtP(o.ret)} · Risk ${o.vol.toFixed(1)}% · Sharpe ${o.sharpe.toFixed(2)}`;
      tip.style.left=(ev.clientX+12)+'px';tip.style.top=(ev.clientY-10)+'px';tip.style.opacity=1;};
    c.onmouseleave=()=>tip.style.opacity=0;
    pts.appendChild(c); playNodes[s.name]={c,X,Y};});
  document.getElementById('scsub').textContent='Each bubble = that sector in that single year · bubble size = Sharpe · click to select';
}
function playFrame(yr){
  const ym=document.getElementById('yrmark'); if(ym)ym.textContent=yr;
  document.getElementById('story').innerHTML=STORY[yr]||'Each sector drifts year to year — watch who leads and who gets risky.';
  yscrub.value=YEARS.indexOf(yr); document.getElementById('yscrublab').textContent=yr;
  S.forEach(s=>{const o=(DATA.yearly[s.name]||{})[yr], nd=playNodes[s.name]; if(!nd)return;
    if(!o||!visible.has(s.name)){nd.c.setAttribute('fill-opacity',0);nd.c.setAttribute('r',0);return;}
    const r=9+(SR.hi>SR.lo?(o.sharpe-SR.lo)/(SR.hi-SR.lo):.5)*24;
    nd.c.setAttribute('cx',nd.X(o.vol));nd.c.setAttribute('cy',nd.Y(o.ret));nd.c.setAttribute('r',r);
    nd.c.setAttribute('fill-opacity',s.name===selected?.95:.78);
    nd.c.setAttribute('stroke',s.name===selected?'#162033':'#fff');
    nd.c.setAttribute('stroke-width',s.name===selected?2.5:1);});
  const o=(DATA.yearly[selected]||{})[yr];
  renderDetail(o?{ret:o.ret,vol:o.vol,sharpe:o.sharpe}:null, 'in '+yr, yr);
  drawRotation(); renderDiv();
}
function enterYear(){ yearMode=true; document.getElementById('divmeter').style.display='none'; playAxis(); }
function exitYear(){ yearMode=false; playing=false; clearInterval(playTimer); playTimer=null;
  const btn=document.getElementById('play'); btn.textContent='▶ Play by year'; btn.classList.remove('playing');
  document.getElementById('scsub').textContent='Each bubble is a sector · size = '+(metric==='vol'?'risk':metric==='ret'?'return':'Sharpe')+' · click to select';
  document.getElementById('story').innerHTML='Press play to watch every sector move through 2013–2024, one year at a time.';
  draw();
}
function startPlay(){
  if(!yearMode) enterYear();
  playing=true; const btn=document.getElementById('play'); btn.textContent='❚❚ Pause'; btn.classList.add('playing');
  if(yi>=YEARS.length-1) yi=0; playFrame(YEARS[yi]);
  playTimer=setInterval(()=>{ yi++; if(yi>=YEARS.length){ pausePlay(true); return;} playFrame(YEARS[yi]); },1350);
}
function pausePlay(finished){
  playing=false; clearInterval(playTimer); playTimer=null;
  const btn=document.getElementById('play'); btn.textContent='▶ Play by year'; btn.classList.remove('playing');
  if(finished) document.getElementById('story').innerHTML='<b>Twelve years in twelve seconds.</b> Scrub the slider, press play again, or switch back to a window above.';
}
document.getElementById('play').onclick=()=>{ playing?pausePlay(false):startPlay(); };
yscrub.oninput=()=>{ if(!yearMode) enterYear(); if(playing) pausePlay(false); yi=+yscrub.value; playFrame(YEARS[yi]); };

syncRange(); draw();
