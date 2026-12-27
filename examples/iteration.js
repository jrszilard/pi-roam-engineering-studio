// An explicitly synthetic Review, only loaded by the opt-in offline iteration demo.
import { appendIteration } from '../evolution.js';

export function iterationExample() {
  const rows=[];
  function save(request) {
    const {raw}=appendIteration(rows,request,'preview',Date.UTC(2026,0,8,10,rows.length*30));
    if (raw) rows.push(raw);
  }
  function publish(version,release=false) {
    const revised=version==='v2', id=release?'release':'travel';
    const travel=revised?44:36, y=revised?13:14;
    const cylinder=(center,radius,height)=>({kind:'cylinder',center,radius,height,axis:'z',segments:24});
    save({action:'publish',scene:{
      schema:'workshop-scene/1',id,revision:revised?'r2':'r1',units:'mm',
      title:release?'Release the latch':'Carriage travel',
      question:release?'Does the latch clear the stop?':'Inspect the guide gap and the end of the stroke.',
      evolution:{project:'Slide fixture',version,previous:revised?id:undefined,
        change:revised?'Narrowed the carriage 2 mm and extended travel 8 mm.':'First guide and carriage.',
        why:revised?'Reduce rubbing on return and reach the end stop.':'Check travel and release independently.'},
      parts:[
        {id:'base',label:'Base',color:'#53697d',boxes:[[0,-25,0,114,25,6]],explode:[0,0,-12]},
        {id:'guides',label:'Guide rails',color:'#879cae',boxes:[[8,-21,6,105,-14.4,15],[8,14.4,6,105,21,15]],explode:[0,0,-4]},
        {id:'fasteners',label:'Fasteners',color:'#324256',shapes:[12,101].flatMap(x=>[-17.7,17.7].map(v=>cylinder([x,v,15.6],2.3,1.2))),explode:[0,0,9]},
        {id:'carriage',label:'Carriage',role:'Runs between the rails',color:'#157d7a',boxes:[[12,-y,6,48,y,20]],explode:[0,0,14],
          motion:release?null:{kind:'translate',axis:[1,0,0],min:0,max:travel}},
        {id:'lever',label:'Lift tab',parent:'carriage',color:'#e08d35',boxes:[[22,-5,20,53,5,24],[44,-7,24,53,7,27]],explode:[0,0,10],
          motion:release?{kind:'rotate',axis:[0,-1,0],pivot:[26,0,22],minDeg:0,maxDeg:35}:null},
        {id:'pivot',label:'Pivot',parent:'carriage',color:'#344858',shapes:[cylinder([26,0,23],3,6)],explode:[0,0,16]},
        {id:'stop',label:'Stop',color:'#657e95',boxes:[[93,-13,6,100,13,20]]},
        ...(revised?[{id:'pad',label:'Stop pad',color:'#cd6a3b',boxes:[[92,-10,7,93,10,19]]}]:[]),
      ],
      motion:{label:release?'Lift':'Travel',unit:release?'°':'mm',min:0,max:release?35:travel,default:release?28:travel/2,cycle_s:3},
      checks:[{label:'Return fit',value:'Retest',status:'unknown',note:'Synthetic example only. A visual comparison cannot prove a fit.'}],
      source:{kind:'builtin',ref:'Illustrative geometry and reports · no physical test'},
    }});
  }
  publish('v1'); publish('v1',true);
  save({action:'feedback',snapshot:'travel',kind:'test',words:'It rubs on the way back.',observed:'Resistance on return',issue:'Carriage rubs during return',hypothesis:'Guide gap may be too small',proposed:'Narrow the carriage by 2 mm.'});
  save({action:'feedback',snapshot:'travel',kind:'test',words:'The stroke is too short.',issue:'Stops before reaching the pad'});
  save({action:'visual',snapshot:'travel',part:'lever',first:'I noticed the lift tab before the end stop.',
    choice:'revisit',change:'Make the stop easier to identify, then ask where the carriage will stop.'});
  publish('v2'); publish('v2',true);
  save({action:'feedback',snapshot:'travel:2',kind:'test',words:'Now it reaches the stop.',observed:'Reached the pad.',retestOf:'F2',outcome:'reported-fixed'});
  save({action:'feedback',snapshot:'travel:2',kind:'constraint',words:'Keep the base mounting locations unchanged.'});
  return rows;
}
