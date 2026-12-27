import test from 'node:test';
import assert from 'node:assert/strict';
import {MiniMotion, ChestWatch, EmptyWatch, canCheckEmpty, isChest, fitMotion, textSignal} from '../silver-tracker.js';

function image(dx, dy, brightness = 0) {
  const data = new Uint8ClampedArray(120 * 120 * 4);
  for (let i = 0; i < 14400; i++) {
    const x = i % 120, y = Math.floor(i / 120);
    const v = Math.hypot(x - 60, y - 60) < 15 ? 240 :
      110 + brightness + 80 * Math.sin((x + dx) * (y + dy) + x + dx);
    data.fill(v, 4*i, 4*i+3);
  }
  return data;
}

test('camera displacement has the opposite sign from map scrolling', () => {
  const t = new MiniMotion();
  assert.equal(t.sample(image(0,0)), null);
  const delta = t.sample(image(4,-3,20));
  assert.ok(Math.hypot(delta.x - 4, delta.y + 3) < 0.1);
  assert.equal(t.sample(image(4,-3)).x, 0);
  assert.equal(t.sample(new Uint8ClampedArray(57600)), null);
  assert.equal(t.sample(image(40,40)), null);
  t.reset();
  assert.equal(t.sample(image(2,2)), null);
});

test('two-point calibration learns rotation and rejects tiny moves', () => {
  assert.deepEqual(fitMotion(15,0,0,45), {a:0, b:3});
  assert.equal(fitMotion(3,0,90,0), null);
  assert.equal(fitMotion(30,0,0,0), null);
});

const chest = {id:'one', category:'chest1'};
const pos = {x: 65,y: 72};
test('loot needs a stable candidate and at least two changed frames', () => {
  const tracker = new ChestWatch();
  assert.equal(isChest(chest), true);
  assert.equal(isChest({category:'pin'}), false);
  assert.equal(isChest({category:'festive-chest'}), true);
  assert.equal(textSignal(new Uint8Array(64000).fill(255),160),0);
  const sample = (t,s) => tracker.observe(t,pos,chest,s,true);
  assert.equal(sample(0,0),null);
  assert.equal(sample(500,.02),null);
  assert.equal(sample(550,0),null);
  assert.equal(sample(750,.02),null);
  assert.equal(sample(850,.02),chest);
  tracker.lock(pos,18);
  for(let t = 900; t < 5000; t += 300) assert.equal(sample(t,.02),null);
});

test('dwell mode ignores a pass, interrupted tracking and changed targets', () => {
  const tracker = new ChestWatch();
  const sample = (t,point=pos,target=chest) => tracker.observe(t,point,target,0,false);
  assert.equal(sample(0),null);
  assert.equal(sample(900,{x: 71,y: 72}),null);
  assert.equal(sample(3500),null);
  assert.equal(sample(4500,pos,{id:'two'}),null);
  assert.equal(sample(5500),null);
  assert.equal(sample(6500),null);
  assert.equal(sample(7500),null);
  assert.equal(sample(8000),chest);
});

test('only permanent pickups can be marked from an empty spot', () => {
  assert.ok(isChest({category:'safe'}));
  for (const category of ['chest1','pkg','item_ounce','postbox','safe']) assert.ok(canCheckEmpty({category}));
  for (const category of ['silver','shop','pin','liftway']) assert.ok(!canCheckEmpty({category}));
  for (const icon of ['snail','mistletoe','battery','whitesand']) assert.ok(!canCheckEmpty({icon,category:'item_collectible'}));
});

test('one target, multiple views and continuous confirmation before auto-marking', () => {
  const watch=new EmptyWatch();
  const target={id:'a'};
  const probe={id:'a',clear:true,u:26,v:2};
  for(let t=0;t<=1800;t+=150) assert.equal(watch.observe(t,target,probe),null);
  for(const [t,p] of [[1900,null],[2000,{...probe,id:'b'}],[2100,{...probe,clear:false}]]) {
    assert.equal(watch.observe(t,target,p),null);
    assert.equal(watch.first,null);
  }
  watch.observe(2200,target,probe);
  assert.equal(watch.observe(4000,target,{...probe,u:23}),null);
  for (let t=4200;t<=5000;t+=200) assert.equal(watch.observe(t,target,probe),null);
  assert.equal(watch.observe(5200,target,{...probe,u:33}),null);
  assert.equal(watch.observe(5400,target,probe),target);
  assert.equal(watch.observe(5500,target,probe),null);
});
