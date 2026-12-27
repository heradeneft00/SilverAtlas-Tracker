import test from 'node:test';
import assert from 'node:assert/strict';
import { AtlasMatcher, AtlasSession, HUD_SPAN, checkEmptySpot } from '../silver-tracker.js';

// Generate a textured city and synthetic compass without any footage.
const width = 384;
const world = new Uint8ClampedArray(width * width * 4);
let seed = 19;
const blocks = Uint8Array.from({length:64*64}, () => {
  seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
  return 45 + seed % 140;
});
for (let i=0; i<width*width; i++) {
  const block = Math.floor(i%width/6) + Math.floor(i/width/6)*64;
  world.fill(blocks[block], i*4, i*4+3);
}
const matcher = new AtlasMatcher(world,width,{x:0,y:0,w:width,h:width});
const blank = new Uint8ClampedArray(120*120*4);

function mini(x, y, angle) {
  const frame = blank.slice();
  const c = Math.cos(angle*Math.PI/180), s = Math.sin(angle*Math.PI/180);
  for (let k=0; k<14400; k++) {
    const i = k%120-59.5, j = Math.floor(k/120)-59.5;
    const dx = i*c+j*s, dy = j*c-i*s;
    const wx = Math.floor(x + dx*HUD_SPAN/120), wy = Math.floor(y + dy*HUD_SPAN/120);
    const d = Math.min(Math.hypot(Math.abs(dx)-56.5,dy),Math.hypot(dx,Math.abs(dy)-56.5));
    const v = d<5.5 ? 20 : d<8 ? 170 : Math.hypot(i,j)<11 ? 255 : world[(wy*width+wx)*4];
    frame.fill(v,k*4,k*4+3);
  }
  return frame;
}

test('global acquisition, rotation in place, walking, menu and reacquisition', () => {
  const session = new AtlasSession(matcher);
  assert.equal(session.locate(mini(153,144,0),0).pending,true);
  for (const [t,x,y,angle] of [[100,153,144,0],[150,153,144,-32],[200,153,144,172],[250,157,141,230]]) {
    const result = session.locate(mini(x,y,angle),t);
    assert.ok(result.found && Math.hypot(result.x-x,result.y-y)<=1.5,JSON.stringify(result));
  }
  for (let t=300;t<=400;t+=50) assert.equal(session.locate(blank,t).found,false);
  assert.equal(session.locate(mini(285,225,164),600).pending,true);
  const resumed = session.locate(mini(285,225,164),700);
  assert.ok(resumed.found && Math.hypot(resumed.x-285,resumed.y-225)<=1.5,JSON.stringify(resumed));
});

test('ambiguous matches, stale locks and missing texture cannot create fixes', () => {
  const session = new AtlasSession({search:()=>({x:100,y:100,score:.85,margin:.02})});
  assert.equal(session.locate(blank,0).lost,true);
  const other = new AtlasSession(matcher);
  assert.equal(other.locate(mini(202,214,21),0).pending,true);
  assert.equal(other.locate(mini(202,214,21),200).found,true);
  assert.equal(other.locate(mini(202,214,21),2200).pending,true);
  other.reset();
  assert.equal(other.locate(blank,2250).lost,true);
});

test('empty spots require matching visible terrain outside the arrow and rim', () => {
  for (const angle of [0, 65, -147]) {
    const fix={x:153,y:144,score:.85,found:true,angle};
    const target={x:172,y:147};
    const frame=mini(fix.x,fix.y,angle);
    const spot=checkEmptySpot(matcher,frame,fix,target);
    assert.ok(spot.clear);
    for (const point of [fix,{x:190,y:145}]) {
      assert.ok(!checkEmptySpot(matcher,frame,fix,point).clear);
    }
    assert.ok(!checkEmptySpot(matcher,blank,fix,target).clear);
    assert.ok(!checkEmptySpot(matcher,frame,{...fix,score:.65},target).clear);
    const k=4*(Math.floor(60+spot.u)+120*Math.floor(60+spot.v));
    frame.fill(250,k,k+3);
    assert.ok(!checkEmptySpot(matcher,frame,fix,target).clear);
    frame.set([255,60,10],k);
    assert.ok(!checkEmptySpot(matcher,frame,fix,target).clear);
  }
});

test('fixed north mode locates a minimap without compass decorations',()=>{
  const north=new AtlasSession(new AtlasMatcher(world,width,{x:0,y:0,w:width,h:width},'north'));
  const frame=mini(213,190,0);
  for(let k=0;k<14400;k++) {
    if(Math.hypot(k%120-59.5,Math.floor(k/120)-59.5)>49) frame.fill(0,k*4,k*4+4);
  }
  assert.equal(north.locate(frame,0).pending,true);
  const fix=north.locate(frame,100);
  assert.ok(fix.found && Math.hypot(fix.x-213,fix.y-190)<1.5);
  assert.equal(fix.angle,0);
});
