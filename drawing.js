import { packet } from './packet.js';
const data = packet;
const forceString = f => f.toFixed(Number.isInteger(f*20) ? 2 : 3);
// A front-elevation teaching illustration. Only the pin travel, slot motion and
// catch entry come from the kinematic model. This is not the CAD test fixture.
const gateStudy={
  name:'Gate latch', kind:'How it works', key:'gate',
  question:'Swing the orange handle left. The bolt slides right into the catch on the post.',
  guide:[['Start on the gate','The latch is mounted on the left. The catch stays on the post, across the seam.'],
    ['Watch the pin','The small round pin moves in an arc. Its slot lets it rise and fall while the bolt moves straight across.'],
    ['Look through the catch','The bolt now sits 12 mm inside the catch. Swing the handle back to free the gate.']]
};
const gateNotes=['Gate latch · ideal crank and slot',
  'A 24 mm crank turns from −30° to +30° about the centre position. Bolt travel = 24 × (sin(crank angle) + 0.5) mm. The catch starts 12 mm beyond the retracted tip.',
  'This is a front-view illustration, not a CAD model. A positive insertion means the bolt overlaps the catch. Fit, friction, retention and strength are not tested. The separate 3D test rig is not this gate.'];
const gateResult=()=>({type:'Ideal crank and slot',radius_mm:data.gate.radius_mm,mouth_mm:data.gate.mouth_mm,pose:data.gate.poses[s.gate]});
const gateParts={
  handle:['Handle','Swings','This is the part you move. Pull the grip to the left to latch the gate, or back to the right to release it.'],
  pin:['Drive pin','Turns','The pin sits above the handle pivot. It pushes sideways on the bolt while sliding up and down in the slot.'],
  bolt:['Sliding bolt','Slides','The steel guides keep the bolt moving straight. Its right end bridges the seam between the gate and post.'],
  catch:['Catch','Fixed','The catch is attached to the post. Switch to Inside to see how far the bolt enters it.']
};
// In the illustration, the crank pivot is (336,292), the scale is 5 px/mm,
// and the catch entrance is at x=638. All coordinates are drawing units.
const gateMetal=`<defs>
  <linearGradient id="oak" x2=".94" y2=".25"><stop stop-color="#c69562"/><stop offset=".25" stop-color="#e7c496"/><stop offset=".7" stop-color="#e4ba86"/><stop offset="1" stop-color="#c99561"/></linearGradient>
  <linearGradient id="endgrain"><stop stop-color="#9b6944"/><stop offset=".16" stop-color="#d6a872"/><stop offset=".85" stop-color="#ddaf7e"/><stop offset="1" stop-color="#c2925f"/></linearGradient>
  <linearGradient id="satin" x2=".25" y2="1"><stop stop-color="#607687"/><stop offset=".45" stop-color="#364c5d"/><stop offset="1" stop-color="#1c303e"/></linearGradient>
  <linearGradient id="steel" x2="0" y2="1"><stop stop-color="#b4c2c7"/><stop offset=".07" stop-color="#f4fbfc"/><stop offset=".21" stop-color="#d0dcdf"/><stop offset=".37" stop-color="#fcffff"/><stop offset=".61" stop-color="#b0c0c6"/><stop offset=".91" stop-color="#758b99"/><stop offset="1" stop-color="#a2b5be"/></linearGradient>
  <linearGradient id="aqua" x2="0" y2="1"><stop stop-color="#4cd6c3"/><stop offset=".09" stop-color="#75e4ce"/><stop offset=".21" stop-color="#20b7a4"/><stop offset=".72" stop-color="#048677"/><stop offset="1" stop-color="#005b53"/></linearGradient>
  <linearGradient id="grip"><stop stop-color="#d45a0c"/><stop offset=".16" stop-color="#ff8c26"/><stop offset=".39" stop-color="#ffb64c"/><stop offset=".72" stop-color="#ff9025"/><stop offset=".96" stop-color="#db5809"/><stop offset="1" stop-color="#af4200"/></linearGradient>
  <radialGradient id="head" cx=".37" cy=".25" r=".8"><stop stop-color="#fff"/><stop offset=".43" stop-color="#d6e0e4"/><stop offset=".79" stop-color="#92a5af"/><stop offset="1" stop-color="#4e6576"/></radialGradient>
  <pattern id="grain" width="113" height="433" patternUnits="userSpaceOnUse">
    <g fill="none" stroke="#643a1a" stroke-width="1.3" opacity=".14">
      <path d="M3 -2Q15 128 4 266T3 450M8 -2Q22 143 11 260T8 453M23 -3Q29 74 25 98T24 232Q27 280 18 442M53 -2Q63 83 55 144T51 274Q57 345 53 445M79 -6Q83 61 76 155T74 441M90 -6Q97 131 84 222T89 452M106 -5Q113 96 102 222T105 441"/>
      <path d="M33 307Q20 199 40 149Q57 239 35 308ZM36 263Q30 206 40 196Q47 246 36 263Z"/>
    </g>
    <path d="M16 45L20 219M47 109Q37 125 35 172M68 12L60 283M94 217L100 89M99 302L96 412M38 318L32 402" stroke="#fff7db" opacity=".33" fill="none" stroke-width="2"/>
  </pattern>
  <filter id="relief" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#152431" flood-opacity=".32"/></filter>
</defs>`;
function screw(x,y,r=10){
  return dot([x,y+1],r+2,'#152937','#91a6b1',1)+dot([x,y],r,'url(#head)')+
    `<path transform="translate(${x} ${y}) scale(${r/10})" d="M-4 0 -2 -3.5H2L4 0 2 3.5H-2Z" fill="#334351" stroke="#617380"/>`;
}
function plank(x,width,paint){
  return rect(x,63,width,379,5,'#885d3c')+rect(x,56,width,380,5,paint,'#a67c51')+
    rect(x+2,58,width-4,376,4,'url(#grain)')+line([x+3,61],[x+3,431],'#ffe5b8','stroke-width="2" opacity=".7"')+
    line([x+5,58],[x+width-4,58],'#ffedc6','stroke-width="2" opacity=".8"');
}
function gateCaption(key,x,y,tx,ty,chosen){
  const title=gateParts[key][0], w=title.length*13+24, endY=y<ty?y+17:y-17;
  return `<g data-part="${key}" class="gate-tag"><path d="M${x} ${endY}V${(ty+endY)/2}L${tx} ${ty}" stroke="#203b48" fill="none" stroke-width="1.8"/>`+
    dot([tx,ty],5,'#163642','white',2)+rect(x-w/2,y-18,w,36,9,chosen?'#143646':'white',chosen?'#143646':'#b8c9d3')+
    text(x,y+6,title,chosen?'white':'')+'</g>';
}
function gateDrawing(v){
  const p=data.gate.poses[v.gate], slide=5*p.travel_mm, pin=276+slide, py=292-5*p.pin_rise_mm;
  const theta=p.angle-30, hx=336-136*Math.sin(rad(theta)), hy=292+136*Math.cos(rad(theta));
  const part=(key,art,move=false)=>`<g data-part="${key}" ${move?'data-drag="gate"':''}>${art}</g>`;
  const cover=v.inside ? .22 : 1;
  const tip=p.angle===60?pin+30:pin+94, direction=p.angle===60?1:-1;
  let svg=gateMetal+`<g filter="url(#relief)">`+
    rect(101,62,488,378,6,'#765030')+plank(100,158,'url(#oak)')+plank(260,161,'url(#oak)')+plank(423,167,'url(#oak)')+
    plank(608,246,'url(#endgrain)')+`</g>`;
  // A back plate is fixed to the gate. The right-hand catch is attached only to the post.
  svg+=`<g filter="url(#relief)"><path d="M187 96H541Q564 96 564 119V239Q564 257 541 257H449Q423 257 409 299L395 332Q389 350 366 350H306Q283 350 276 332L259 289Q247 257 222 257H187Q162 257 162 233V120Q162 96 187 96Z" fill="url(#satin)" stroke="#1a3041" stroke-width="3"/>
    <path d="M168 231V118Q168 102 189 102H540Q559 102 559 121" fill="none" stroke="#92a6b2" stroke-width="2"/>
    ${rect(625,91,166,180,19,'url(#satin)','#243846')}${rect(631,97,154,168,14,'none','#8c9fab')}</g>`;
  for(const [x,y] of [[187,119],[187,235],[536,119],[536,235],[292,311],[380,311],[654,118],[762,118],[654,244],[762,244]])svg+=screw(x,y,9);
  svg+=rect(177,141,372,78,12,'#182b39','#899daa')+rect(638,138,120,85,10,'#112734','#93a4a8');
  // One rigid crank. Its pin slides vertically through the slot of the bolt.
  svg+=`<g transform="rotate(${theta} 336 292)">${rect(318,152,36,150,15,'url(#steel)','#172e3e')}</g>`;
  svg+=part('bolt',`<g filter="url(#relief)">${rect(189+slide,151,389,58,9,'url(#aqua)','#034a47')}
    ${line([199+slide,154],[570+slide,154],'#d6fff2','stroke-width="1.7"')}
    ${rect(pin-16,155,32,50,15,'#145c55','#6cd3c5')}${rect(pin-14,157,28,45,14,'#132c35')}
    ${line([pin+30,181],[pin+94,181],'#b4f5ea','stroke-width="3" stroke-linecap="round"')}
    <path d="M${tip+direction*10} 172L${tip} 181l${direction*10} 9" fill="none" stroke="#b4f5ea" stroke-width="3" stroke-linejoin="round"/></g>`,true);
  svg+=part('pin',dot([pin,py+1],13,'#0e2433')+dot([pin,py],11,'url(#head)','#e3edef',2)+dot([pin,py],5,'#4c6171'));
  const sleeve=(x,w)=>rect(x,135,w,90,9,'url(#steel)','#465d70')+
    rect(x+6,138,w-12,83,6,'none','#d8e2eb')+line([x+11,141],[x+11,218],'#8496a1')+
    line([x+w-11,141],[x+w-11,218],'#81909c');
  svg+=`<g opacity="${cover}" pointer-events="none">${sleeve(502,52)}</g>`;
  svg+=part('catch',`<g opacity="${cover}">${sleeve(638,122)}${rect(713,143,42,73,6,'url(#satin)','#213441')}${screw(734,180,11)}</g>`+
    (v.inside?rect(638,136,122,88,8,'none','#102c3c')+rect(709,141,47,78,6,'url(#hatch)',ink):''));
  const handle=`<g transform="rotate(${theta} 336 292)" filter="url(#relief)">
    ${dot([336,292],43,'#102433','#869ca8',2)}${dot([336,292],37,'url(#steel)','#152837',2)}
    <path d="M305 292a31 31 0 0 1 62 0c0 26-14 24-14 51v19h-34v-19c0-24-14-27-14-51Z" fill="url(#grip)" stroke="#9d400b" stroke-width="2"/>
    ${rect(311,336,50,107,22,'url(#grip)','#a84b0b')}${rect(311,342,50,9,4,'#913a0c')}
    ${[397,406,415,424].map(y=>line([320,y],[352,y],'#b95810','stroke-width="3.5" stroke-linecap="round"')).join('')}
    ${screw(336,292,17)}</g>`;
  svg+=part('handle',handle,true);
  if(v.inside){
    svg+=line([638,125],[638,285],ink,'stroke-dasharray="5 3" stroke-width="2"')+
      line([578+slide,185],[578+slide,285],teal,'stroke-dasharray="4 3" stroke-width="2"')+
      line([578+slide,279],[638,279],ink,'stroke-width="2"')+
      rect(545,288,188,35,7,'#173746')+text(639,311,p.engagement_mm===0?'At entrance':`${Math.abs(p.engagement_mm).toFixed(1)} mm ${p.engagement_mm>0?'inside':'clear'}`,'white big');
  }
  if(v.labels){
    svg+=`<g class="board-label">${text(189,398,'GATE')}${text(731,398,'FIXED POST')}</g>`;
    svg+=gateCaption('pin',235,35,pin,py,v.gatePart==='pin')+gateCaption('bolt',460,35,468,161,v.gatePart==='bolt')+
      gateCaption('catch',756,35,687,161,v.gatePart==='catch')+
      `<g class="gate-tag" data-part="handle"><path d="M${hx-9} ${hy}L${hx-60} 461H136" fill="none" stroke="#203b48" stroke-width="2"/>`+
      dot([hx-9,hy],5,'#163642','white',2)+rect(74,443,113,36,9,v.gatePart==='handle'?'#143646':'white','#a8b8bf')+
      text(130,467,'Handle',v.gatePart==='handle'?'white':'')+'</g>';
  }
  return svg;
}
function gateView(v,w,h){
  const k=Math.min(w/868,(h-105)/492);
  return `<g id="gateArt" transform="translate(${w/2-477*k} ${h/2-246*k+5}) scale(${k})">${gateDrawing(v)}</g>`;
}
function gateRefresh(){
  const gate=s.study===3;
  $('gateModes').hidden=!gate;
  document.body.classList.toggle('gate',gate);
  if(!gate)return;
  document.querySelector('.viewLabel').hidden=true;
  pressed($('installed'),!s.inside);pressed($('inside'),s.inside);
}
function gateInfo(){
  const p=data.gate.poses[s.gate], d=p.engagement_mm;
  const state=d<0?'Clear of catch':d===0?'At the entrance':'Bolt engaged';
  const measure=d>0?'Inside catch':'Distance to catch';
  metric(measure,Math.abs(d).toFixed(1),'mm',`<span>Bolt travel <strong>${p.travel_mm.toFixed(1)} / 24 mm</strong></span><span>${p.angle}°</span>`,
    `<strong class="gateState ${d>0?'engaged':''}">${state}</strong>`);
  const note=s.gatePart==='handle'&&s.gate===60?
    'Swing right to retract the bolt and free the gate. Select Inside to see where the bolt ends.':gateParts[s.gatePart][2];
  $('explanation').innerHTML=`<strong>${gateParts[s.gatePart][0]}.</strong> ${note}`;
  $('question').textContent=d>0?'The bolt now bridges the gate and the fixed post. Pull the handle right to release it.':gateStudy.question;
  $('poseLabel').textContent=s.inside?'Inside the catch':'Front view';
  $('tip').innerHTML=icon('mouse')+'Drag the orange handle or slide the green bolt';
  $('readout').textContent=p.angle+'°';
  $('stepInfo').textContent=state;
  $('gateAction').textContent=timer?'Pause':s.gate===60?'Release gate':'Latch gate';
}
// Part thumbnails use vectors and plain text, never a glyph or an icon font.
function partIcon(key){
  const shapes={
    handle:'<path d="M9 8 24 24" stroke="#a94408" stroke-width="7" stroke-linecap="round"/><path d="M9 7 24 23" stroke="#fc983c" stroke-width="5" stroke-linecap="round"/><circle cx="9" cy="8" r="6" fill="#ef8020" stroke="#bb5309"/><circle cx="9" cy="8" r="3" fill="#ffe7bd"/><circle cx="9" cy="8" r="1.5" fill="#86501d"/>',
    bolt:'<path d="M2 11h26l3 3v6H2Z" fill="#048375" stroke="#005749"/><path d="M3 12h24" stroke="#54dfca" stroke-width="2"/><rect x="7" y="8" width="5" height="15" rx="1" fill="#7c99a6"/><path d="M9 8v14" stroke="#e2eaee" stroke-width="2"/>',
    pin:'<circle cx="16" cy="16" r="12" fill="#566f81"/><circle cx="16" cy="15" r="9" fill="#c9d5dd" stroke="#849aa9"/><path d="m12 15 2-4h4l2 4-2 4h-4Z" fill="#475a66"/>',
    catch:'<rect x="5" y="3" width="22" height="26" rx="4" fill="#314859"/><rect x="4" y="9" width="22" height="14" rx="3" fill="#9cb5c3"/><path d="M5 13h20" stroke="#e9f0f5" stroke-width="3"/><circle cx="15" cy="6" r="1.3" fill="white"/><circle cx="15" cy="26" r="1.3" fill="white"/>',
    base:'<path d="M2 18v4l19 6 9-9v-4" fill="#6d8598"/><path d="m2 18 9-10 19 7-9 10Z" fill="#bfd1de" stroke="#6d8598"/>'
  };
  return '<svg class="partIcon" viewBox="0 0 32 32" aria-hidden="true">'+shapes[({lever:'handle',stop:'catch'})[key]||key]+'</svg>';
}
function gateOptions(){
  $('options').innerHTML='<h2>Explore the parts</h2>'+Object.entries(gateParts).map(([key,[name,note]])=>
    `<div class="row"><button data-gate-part="${key}" aria-pressed="${s.gatePart===key}">${partIcon(key)}${name}<span class="minor">${note}</span></button></div>`).join('');
  document.querySelectorAll('[data-gate-part]').forEach(b=>b.onclick=()=>{s.gatePart=b.dataset.gatePart;refresh();});
}
function gateDrag(e,target){
  if(!target?.part)return;
  pause();
  s.gatePart=target.part;
  if(target.drag==='gate'){
    scene.setPointerCapture(e.pointerId);
    drag={mode:'gate',x:e.clientX,part:target.part,angle:s.gate,scale:$('gateArt').getScreenCTM().a};
  }
  refresh();
}
function moveGate(e){
  const p=data.gate.poses[drag.angle];
  // The grip opposes the pin, rotating about the same pivot.
  const dx=(e.clientX-drag.x)/drag.scale;
  const travel=p.travel_mm+(drag.part==='handle'?-dx*24/136:dx/5);
  go(Math.round(30+Math.asin(clamp(travel/24-.5,-.5,.5))*180/Math.PI));
}

// Orthographic illustrations for these synthetic cases only. SVG never supplies a measurement.
const teal = '#007c70', ink = '#273f52', amber = '#d76c20', red = '#b93e27';
const parts = {
  lever: ['L', 'Lever', '#c65e19', 'Drag the orange arm to turn it around the marked pivot. The bolt follows a prescribed path, not a physical linkage.'],
  bolt: ['BT', 'Bolt', teal, 'The bolt slides toward the fixed stop. Each 5° step moves it 1.5 mm along the positive X axis.'],
  stop: ['ST', 'Stop', '#47566b', 'This fixed face is the reference for the gap. Even at 30° the bolt stops 3 mm short of it.'],
  base: ['B', 'Base', '#71899f', 'The fixed 60 × 35 mm plate supports the other pieces. Its top face is the height reference, Z = 0.']
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = degrees => degrees * Math.PI / 180;
const pts = points => points.map(p => p.join(',')).join(' ');
const poly = (points, fill, stroke = 'none', attrs = '') =>
  `<polygon points="${pts(points)}" fill="${fill}" stroke="${stroke}" stroke-linejoin="round" ${attrs}/>`;
const line = (a, b, color = ink, attrs = '') =>
  `<path d="M${a} L${b}" stroke="${color}" fill="none" ${attrs}/>`;
const dot = ([x, y], r, fill, stroke = 'none', sw = 1) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const text = (x, y, value, cls = '', anchor = 'middle') =>
  `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${value}</text>`;
const rect = (x,y,w,h,r,fill,stroke = 'none') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`;
function arrow(a, b, color, sw=2) {
  const dir = Math.atan2(b[1]-a[1], b[0]-a[0]);
  const end = (length, d) => [b[0]-length*Math.cos(dir+d), b[1]-length*Math.sin(dir+d)];
  return line(a,end(sw*2,0),color,`stroke-width="${sw}"`) + poly([end(sw*4,.41),b,end(sw*4,-.41)],color);
}
function defs() {
  const colors = {base:['#e2eaf1','#a9bfd2'], bolt:['#49dfc9','#049885'], lever:['#ffbf69','#f47a27'], stop:['#77899e','#40546a']};
  return `<defs><filter id="blur" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="8"/></filter>
    <filter id="contact" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="3"/></filter>
    <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M-1 1L1 -1 M0 7L7 0 M6 8L8 6" stroke="#294657" opacity=".38"/></pattern>
    ${Object.entries(colors).map(([key,[a,b]])=>`<linearGradient id="${key}" x1="0" y1="0" x2="0.5" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}
  </defs>`;
}
function dimension(a, b, offset, label) {
  const dx=b[0]-a[0], dy=b[1]-a[1], len=Math.hypot(dx,dy);
  if (len<1) return '';
  const normal = (p,t) => [p[0]-dy*t/len,p[1]+dx*t/len];
  const u=normal(a,offset), v=normal(b,offset);
  const x=(u[0]+v[0])/2, y=(u[1]+v[1])/2+(offset>0?19:-19);
  return `<g pointer-events="none">`+[a,b].map(p => line(p,normal(p,offset+Math.sign(offset)*6),ink,'stroke-dasharray="3 3"')).join('')+
    line(u,v,ink,'stroke-width="1.5"')+dot(u,2.7,ink)+dot(v,2.7,ink)+
    rect(x-37,y-12,74,24,6,'#183847')+text(x,y+4,label,'white')+'</g>';
}
function tag(key, point, x, y, selected) {
  const [code,name,color]=parts[key], left=x<point[0], edge=x+(left?45:-45);
  return `<g data-part="${key}"><polyline class="leader" points="${pts([point,[edge+(left?12:-12),y],[edge,y]])}"/>`+
    dot(point,3.7,color,'white',1.6)+rect(x-46,y-15,92,30,7,selected?'#173646':'white',selected?'#173646':'#b8cbd6')+
    rect(x-41,y-10,25,20,4,color)+text(x-28.5,y+4,code,'code white')+text(x-9,y+4,name,selected?'white':'','start')+'</g>';
}
function axes(project,x,y) {
  const p = project(0,0,0);
  return [['X',red,[1,0,0]],['Y',teal,[0,1,0]],['Z','#3e6caf',[0,0,1]]].map(([letter,color,v])=>{
    const q=project(...v), dx=q[0]-p[0],dy=q[1]-p[1];
    if (Math.hypot(dx,dy)<.1) return '';
    return arrow([x,y],[x+dx*28,y+dy*28],color,1.7)+text(x+dx*37,y+dy*37+4,letter,'code');
  }).join('')+dot([x,y],3,ink);
}

function latchView(s,w,h) {
  const model=data.latch, pose=model.poses[s.step];
  if(s.mode===2) return section(s,w,h,pose);
  const spread=s.mode===1, a=rad(s.yaw), b=rad(s.tilt), ca=Math.cos(a), sa=Math.sin(a), sb=Math.sin(b), cb=Math.cos(b);
  const cw=w*.81, ch=h-(h<430?132:172);
  const scale=Math.min(cw/(60*Math.abs(ca)+35*Math.abs(sa)),ch/((60*Math.abs(sa)+35*Math.abs(ca))*sb+(spread?24:7)*cb))*s.zoom;
  const cx=w/2+s.pan[0]*w,cy=h*.505+s.pan[1]*h;
  const project=(x,y,z)=>[(x*ca-y*sa),( -x*sa-y*ca)*sb-z*cb];
  const locate=(x,y,z)=>{ const q=project(x-30,y-12.5,z-(spread?3:1));return [cx+scale*q[0],cy+scale*q[1]]; };
  const offsets=spread?{base:-8,lever:9,bolt:4,stop:0}:{base:0,lever:0,bolt:0,stop:0};
  function at(key,x,y,z,layer=offsets[key]) {
    const m=pose[key];
    return m?locate(m[0]*x+m[1]*y+m[3],m[4]*x+m[5]*y+m[7],z+layer):locate(x,y,z+layer);
  }
  const bounds=model.extents;
  const ring=(key,z,layer)=>{
    const [l,r,f,k]=bounds[key];
    return [[l,f],[r,f],[r,k],[l,k]].map(([x,y])=>at(key,x,y,z,layer));
  };
  const centre=(key)=>{ const [l,r,f,k,,z]=bounds[key];return at(key,(l+r)/2,(f+k)/2,z); };
  const depth=key=>{ const [l,r,f,k,,z]=bounds[key],m=pose[key];
    let x=(l+r)/2,y=(f+k)/2;
    if(m) [x,y]=[m[0]*x+m[1]*y+m[3],m[4]*x+m[5]*y+m[7]];
    return -(x*sa+y*ca)*cb+(z/2+offsets[key])*sb;
  };
  let svg=poly(ring('base',-2).map(([x,y])=>[x+3,y+12]),'#345975','none','opacity=".22" filter="url(#blur)"');
  function part(key) {
    const isLever=key==='lever',ghost=s.solo && key!==s.selected;
    const low=ring(key,bounds[key][4]), high=ring(key,bounds[key][5]);
    const sides={base:['#94adc3','#778fa6'],bolt:['#048c7c','#006359'],lever:['#e76b1c','#ad430c'],stop:['#3b526a','#26394c']};
    const edge={base:'#718ba2',lever:'#aa430f',bolt:'#006d61',stop:'#243748'}[key];
    let piece=`<g data-part="${key}" ${isLever?'data-drag="lever"':''} opacity="${ghost?.13:1}">`;
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      if(high[j][0]-high[i][0]>1e-6) piece+=poly([low[i],low[j],high[j],high[i]],sides[key][i%2],edge);
    }
    piece+=poly(high,`url(#${key})`,edge,'stroke-width="1.2"');
    const mid=centre(key);
    piece+=poly(high.map(([x,y])=>[x+(mid[0]-x)*.013,y+(mid[1]-y)*.013]),'none','#fff','opacity=".52"');
    if(s.selected===key) piece+=poly(high,'none',edge,'stroke-width="2.2"');
    if(isLever) {
      // Pivot and handle are interaction marks, not additional hardware.
      const p=at(key,...model.pivot,3);
      piece+=dot(p,8,'#fce4bd','#b74909',1.5)+dot(p,3.6,'#a8430b');
      for(const y of [24,25,26]) piece+=line(at(key,19,y,3),at(key,21,y,3),'#aa430c','stroke-width="1.8" stroke-linecap="round"');
    }
    return piece+'</g>';
  }
  svg+=part('base');
  const keys=['lever','bolt','stop'].sort((i,j)=>depth(i)-depth(j));
  if(!s.solo) for(const key of keys) {
    if(spread) {
      svg+=line(at(key,bounds[key][0],bounds[key][2],0),at(key,bounds[key][0],bounds[key][2],0,offsets.base),'#647e96','stroke-dasharray="4 4"');
    } else {
      svg+=poly(ring(key,0).map(([x,y])=>[x-3,y+3]),'#29475e','none','opacity=".32" filter="url(#contact)" pointer-events="none"');
    }
  }
  if(!s.solo && s.tilt>12) {
    const path=[];
    for(let n=0;n<=30;n++) path.push(locate(20-18*Math.sin(rad(n)),10+18*Math.cos(rad(n)),offsets.lever+3));
    svg+=`<polyline points="${pts(path)}" stroke="${amber}" stroke-dasharray="4 3" stroke-width="1.7" fill="none"/>`+
      arrow(path[27],path[30],amber,2);
    svg+=line(locate(29,4,.1),locate(52,4,.1),teal,'stroke-dasharray="5 4" stroke-width="1.5"');
  }
  for(const key of keys) svg+=part(key);
  if(s.labels && !s.solo) {
    const dim= !spread && Math.abs(ca)>.3;
    if(dim) svg+=dimension(locate(...pose.pa),locate(...pose.pb),clamp(scale*9*sb+15,35,82),pose.gap.toFixed(1)+' mm');
    const targets={lever:at('lever',20,21,3),bolt:centre('bolt'),stop:centre('stop'),base:at('base',7,0,0)};
    // Place two leaders on each side, with independent vertical lanes even on an end view.
    const order=Object.keys(targets).sort((i,j)=>targets[i][0]-targets[j][0]);
    for(let side=0;side<=1;side++) {
      const lane=order.slice(2*side,2*side+2).sort((i,j)=>targets[i][1]-targets[j][1]);
      lane.forEach((key,i)=>{
        const p=targets[key];
        if(p[0]<0||p[0]>w||p[1]<0||p[1]>h) return;
        const x=side?w-Math.max(w*.125,54):Math.max(w*.125,54);
        const y=i?clamp(p[1]+38,h*.56,h-85):clamp(p[1]-55,89,h*.42);
        svg+=tag(key,p,x,y,s.selected===key);
      });
    }
  }
  if(w>=540) svg+=axes(project,68,h-83);
  if(s.zoom>1.2||s.solo) svg+=locator(pose,w-123,86,1.5,false);
  return svg;
}

// Installed plan locator. A dashed line marks where the section cuts the bolt.
function locator(pose,x,y,k,cut) {
  let svg=rect(-12,-10,60*k+24,35*k+20,7,'#ffffffee','#cbd9e3');
  for(const [key,[a,b,c,d]] of Object.entries(data.latch.extents)) {
    const m=pose[key];
    const map=([u,v])=>m?[k*(m[0]*u+m[1]*v+m[3]),k*(30-m[4]*u-m[5]*v-m[7])]:[k*u,k*(30-v)];
    svg+=poly([[a,c],[b,c],[b,d],[a,d]].map(map),key==='base'?'#dee7f0':parts[key][2],parts[key][2]);
  }
  if(cut) svg+=line([-6,26*k],[60*k+6,26*k],red,'stroke-dasharray="4 2" stroke-width="1.6"')+
    text(-2,26*k-6,'A','code danger')+text(60*k+2,26*k-6,'A','code danger');
  return `<g transform="translate(${x},${y})" pointer-events="none">${svg}</g>`;
}

function section(s,w,h,pose) {
  // The plane y=4 cuts the base, bolt and stop, never the lever in any of the seven poses.
  const scale=Math.min((w-86)/60,(h-205)/10), x=v=>w/2+(v-30)*scale, y0=h*.58, y=z=>y0-z*scale;
  let svg=locator(pose,38,85,Math.min(2.1,w/305),true);
  if(w>590) svg+=text(187,108,'A – A   /   Y = 4 mm','code','start')+text(187,128,'Lever outside cut','note','start');
  for(const key of ['base','bolt','stop']) {
    const [l,r,,,z0,z1]=data.latch.extents[key], left=x(l+(key==='bolt'?pose.travel:0));
    const box=fill=>rect(left,y(z1),(r-l)*scale,(z1-z0)*scale,0,fill,parts[key][2]);
    svg+=`<g data-part="${key}">`+box(`url(#${key})`)+box('url(#hatch)')+'</g>';
    if(s.labels) {
      const point=[left+(r-l)*scale/2,(y(z0)+y(z1))/2];
      const labelX=key==='base'?x(9):key==='bolt'?Math.max(x(9)+102,point[0]-70):x(60)-12;
      svg+=tag(key,point,labelX,y0+Math.min(88,scale*2+45),s.selected===key);
    }
  }
  return svg+dimension([x(pose.pa[0]),y(4)],[x(pose.pb[0]),y(4)],-2*scale-20,pose.gap.toFixed(1)+' mm');
}

function caddyView(s,w,h) {
  const c=data.caddies[s.variant], row=c.rows[s.force], f=row.applied_force_n;
  const front=c.input.supports_mm[1];
  const tray=c.input.bodies[1].x_mm, com=c.rows[0].resultant_x_mm, result=row.resultant_x_mm;
  const scale=Math.min((w-112)/303,(h-193)/139), x=v=>w/2+(v-125)*scale, floor=h*.52+scale*53, y=v=>floor-v*scale;
  const risk=row.risks.some(issue=>issue.kind==='tip'), hue=risk?red:teal;
  let svg=gateMetal+rect(x(-18),floor,x(267)-x(-18),16,2,'url(#oak)')+
    rect(x(-18),floor,x(267)-x(-18),16,1,'url(#grain)')+
    line([x(-18),floor],[x(267),floor],ink,'stroke-width="2"');
  // Only support positions, COM coordinates and force height are data. Outlines are schematic.
  svg+='<g data-member="support">';
  for (const v of [0,front]) {
    const a=x(v),color=!v&&risk?red:ink;
    svg+=poly([[a,floor-18],[a-12,floor],[a+12,floor]],color)+dot([a,floor-17],4.5,'white',color,2);
    if(risk) svg+=dot([a,floor-8],18,'none',hue,2);
  }
  // The optional forward foot needs a bearing surface, not a floating pivot.
  if(front>160) svg+=rect(x(156),floor-25,scale*(front-150),8,1,'#748da0',ink);
  // Side elevation: an open rail frame and an extended tray with a pull handle.
  svg+='</g><g data-member="frame">'+rect(x(-7),y(68),scale*174,y(0)-y(68)-17,5,'url(#satin)',ink)+
    rect(x(3),y(53),154*scale,Math.max(2,y(0)-y(53)-17-scale*7),3,'#eef3f6','#91a4b1')+
    rect(x(-3),y(65),166*scale,8*scale,3,'url(#steel)',ink)+
    text(x(64),y(35)+5,s.labels?'Frame · 400 g':'400 g')+
    '</g><g data-member="tray">'+rect(x(tray-93),y(72),133*scale,9*scale,3,'url(#steel)',ink)+
    rect(x(tray-55),y(114),102*scale,42*scale,5,'url(#aqua)',teal)+
    rect(x(tray-56),y(115),104*scale,4*scale,2,'#086e66')+
    rect(x(tray-55),y(78),102*scale,7*scale,2,'#035651')+
    rect(x(tray+43),y(116),5*scale,45*scale,2,'url(#satin)',ink)+
    rect(x(tray+46),y(109),9*scale,18*scale,3,'url(#steel)',ink)+
    rect(x(tray+48),y(106),4*scale,12*scale,1,'#edf2f6',ink)+
    text(x(tray-4),y(94)+4,s.labels?'Tray · 600 g':'600 g','white')+'</g>';
  for(const arm of [3,64,125])svg+=screw(x(arm),y(61),scale*1.9);
  const end=x(tray+55), gain=Math.min(18,scale*8), span=10+f*gain;
  svg+=`<g data-drag="load" data-gain="${gain}"><title>Drag left or right to change the pull</title>`;
  if(f>0) svg+=arrow([end,y(100)],[end+span,y(100)],amber,3.5);
  svg+=dot([end,y(100)],5,amber,'white',2)+
    text(Math.min(w-35,end+Math.max(32,span/2)),y(100)-12,forceString(f)+' N','warm')+
    rect(end-9,y(100)-27,span+24,44,4,'transparent')+'</g>';
  svg+=line([x(com),y(117)],[x(result),floor],hue,'stroke-width="2" stroke-dasharray="5 4"')+
    dot([x(com),y(117)],5,ink,'white',2)+dot([x(result),floor],5,hue,'white',1.5);
  svg+=text(x(0),floor+35,risk?'Rear unloads':'Rear foot',risk?'danger':'')+text(x(front),floor+35,'Front pivot');
  if(s.labels) {
    svg+=line([x(0),y(100)],[x(0),y(68)],ink,'stroke-dasharray="3 3"')+
      text(x(0),y(100)-9,'100 mm','note')+line([x(0)-5,y(100)],[x(0)+5,y(100)],ink)+
      text(x(com),y(117)-12,'Centre of mass','note')+
      text(x((front)/2),floor+35,`${front} mm span`,'note');
  }
  return svg;
}

// Between events acceleration is constant. Keep both ends of a zero-duration
// transition: zero speed and loss of support may have the exact same time.
function playback(trace) {
  const frames=[];
  let start={time_s:0,x_mm:0,v_mm_s:0};
  for(const [index,end] of trace.entries()) {
    const dt=end.time_s-start.time_s, steps=Math.ceil(dt*1400);
    for(let n=0;n<steps;n++) {
      const t=dt*n/steps, v=start.v_mm_s+(end.v_mm_s-start.v_mm_s)*n/steps;
      frames.push({...end,event:'motion',time_s:start.time_s+t,v_mm_s:v,x_mm:start.x_mm+(v+start.v_mm_s)*t/2});
    }
    frames.push({...end,index});
    start=end;
  }
  return frames;
}
function sliderView(s,w,h,frames) {
  const r=frames[s.frame], y0=h*.58, scale=Math.min((w-140)/40,(y0-104)/16);
  const x=v=>w/2+v*scale, y=v=>y0-v*scale, c=x(r.x_mm), dir=Math.sign(r.force_n), top=y(16);
  const risk=r.event==='right_unload', limit=r.event==='left_limit';
  let svg=gateMetal+rect(x(-18),y0,36*scale,12,2,'url(#steel)',ink)+
    line([x(-18),y0],[x(18),y0],ink,'stroke-width="2"');
  for(const i of [-10,0,10]) svg+=line([x(i),y0],[x(i),top],'#829aa9','stroke-dasharray="4 4"')+
    text(x(i),y0+28,(i>0?'+':'')+i+' mm',i<0&&limit?'danger':'note');
  // Two mounting holes make the change in drive height visible, even at rest.
  svg+=rect(c-6*scale,y(9),12*scale,7*scale,scale*.7,'url(#aqua)',teal)+
    rect(c-6.2*scale,y(3.2),12.4*scale,1.2*scale,3,'url(#satin)',ink)+
    rect(c-1.1*scale,top,2.2*scale,12*scale,scale,'url(#satin)',ink);
  for(const level of [5,15]) svg+=dot([c,y(level)],scale*.62,'url(#steel)',ink,1.5)+dot([c,y(level)],scale*.37,ink);
  for(const side of [-1,1]){
    svg+=screw(c+side*4.8*scale,y(7.7),scale*.42);
    for(let j=0;j<3;j++)svg+=rect(c+side*(2.1+j*.75)*scale-scale*.18,y(7.7),.36*scale,3.1*scale,2,'#056457');
  }
  for(const i of [-1,1]) {
    const px=c+i*5*scale, bad=risk&&i===1;
    svg+=rect(px-scale,y(2),2*scale,2*scale,2,bad?red:ink)+
      rect(px-scale,y(1.7),2*scale,scale,1,'url(#steel)',ink);
    if(bad) svg+=dot([px,y(1)],scale*1.45,'none',red,2);
  }
  const yf=y(r.height_mm);
  if(s.labels) {
    const side=-dir, x0=c+side*6*scale, x1=x0+side*26;
    svg+=line([x0,y(7)],[x1,y(7)],ink)+dot([x0,y(7)],3,ink)+
      text(x1+side*5,y(7)+4,'100 g','note',side===1?'start':'end');
    if(risk) svg+=text(c+6*scale+24,y(1)+4,'Unloaded','danger','start');
  }
  svg+=arrow([c,yf],[c+dir*(scale*7+38),yf],amber,3.5)+dot([c,yf],5,amber,'white',2)+
    text(c+dir*(scale*7+29),yf-11,`${r.force_n>0?'+':''}${r.force_n} N`,'warm');
  if(s.labels) svg+=text(c,top-13,`${r.height_mm} mm drive height`,'');
  // X is time on the trace. Buttons and the frame scrubber can also select coincident events.
  const start=58, end=w-50, base=h-107, tx=t=>start+t/frames.at(-1).time_s*(end-start);
  const amplitude=Math.min(42,Math.max(15,(base-y0-39)*.52));
  const yScale=frames.at(-1).x_mm<0?Math.min(2.6,amplitude/3.5):amplitude/3.5;
  const ty=x=>base-x*yScale;
  const curve=frames.map(p=>[tx(p.time_s),ty(p.x_mm)]);
  svg+=line([start,base],[end,base],'#98acba','stroke-dasharray="4 4"')+
    `<polyline points="${pts(curve)}" stroke="${teal}" fill="none" stroke-width="2.5"/>`+
    text(start,base+21,'Position / time','note','start')+text(end,base-amplitude-9,`${(r.time_s*1000).toFixed(2)} ms`,'code','end');
  for(const [i,f] of frames.entries()) if(f.index!==undefined) svg+=dot(curve[i],5,'white',teal,2);
  return svg+dot(curve[s.frame],6.5,risk?red:ink,'white',2)+
    '<g data-drag="graph">'+rect(start-5,base-amplitude-8,end-start+10,amplitude+45,0,'transparent')+'</g>';
}

export { caddyView };
