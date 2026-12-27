import test from 'node:test';
import assert from 'node:assert/strict';
import {SilverTracker, PickupMonitor, toImage, toWorld, silverPalace} from '../silver-tracker.js';

test('world coordinates support padded and cropped maps',()=>{
  const pt={x:3012.1,y:1987.6};
  for (const box of [silverPalace.box,{x:0,y:0,w:1200,h:800}]) {
    const back=toWorld(toImage(pt,box),box);
    assert.ok(Math.hypot(back.x-pt.x,back.y-pt.y)<1e-8);
  }
  assert.deepEqual(toImage({x:0,y:0}),{x:766,y:766});
});

test('construction is safe outside a browser and invalid options fail early',()=>{
  assert.throws(()=>new SilverTracker(),TypeError);
  const options={map:'map.webp',...silverPalace};
  for(const extra of [{fps:0},{orientation:'unknown'},{collection:'anything'},
    {roi:{x:-1,y:0,size:.8}},{roi:{x:.5,y:0,size:.75}},
    {markers:[{id:'a',x:1,y:1},{id:'a',x:2,y:2}]}])
    assert.throws(()=>new SilverTracker({...options,...extra}),RangeError);
  const tracker=new SilverTracker(options);
  assert.equal(tracker.preview,null);
  assert.equal(tracker.status,'stopped');
  assert.equal(tracker.undo(),false);
  tracker.stop();
});

const fix={x:80,y:100,found:true};
const m={id:0,x:40,y:50,category:'safe'};
test('collection requires consent, a unique nearby target and a continuous lock',()=>{
  for (const [mode,markers] of [['off',[m]],['dwell',[m,{...m,id:1,x:41}]],
    ['dwell',[{...m,visible:false}]],['dwell',[{...m,collected:true}]]]) {
    const monitor=new PickupMonitor(markers,mode,2);
    for(let i=0;i<5;i++) assert.equal(monitor.observe(i*1000,fix),null);
  }
  const monitor=new PickupMonitor([m],'dwell',2);
  for(let i=0;i<6;i++) assert.equal(monitor.observe(i*1000,i===2?{found:false}:fix),null);
  assert.deepEqual(monitor.observe(6000,fix),{id:0,source:'dwell',collected:true});
  assert.equal(m.collected,undefined);
  monitor.undo(0);
  for(let i=7;i<=11;i++) assert.equal(monitor.observe(i*1000,fix),null);
  monitor.observe(12000,{...fix,x:140});
  for(let i=13;i<=15;i++) assert.equal(monitor.observe(i*1000,fix),null);
  assert.equal(monitor.observe(16000,fix).id,0);
});
