/*! SPDX-License-Identifier: MIT
MIT License

Copyright (c) 2026 heradeneft00

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

/**
 * SilverAtlas Tracker 1.0.0 · heradeneft00
 * Standalone ES module extracted from SilverAtlas 1.17.0.
 * A named module worker loads this same file. No dependencies or telemetry.
 */

// 1. Absolute localization. All internal distances use an 86 px HUD diameter.
// The standard Silver Palace HUD covers ~86 pixels of the 3072px atlas.
// The compass markers rotate with the terrain, even when the arrow does not.
export const HUD_SPAN = 86;
const rad = Math.PI / 180;

function gray(rgba) {
  const values = new Uint8Array(rgba.length / 4);
  for (let i = 0, j = 0; i < values.length; i++, j += 4) {
    values[i] = (rgba[j] + 2 * rgba[j+1] + rgba[j+2]) >> 2;
  }
  return values;
}

// Fit the dark rims and light outlines of all four compass medallions.
// The remaining 90 degree ambiguity is resolved against map texture.
export function compassAxis(frame) {
  let best = -Infinity, axis = 0;
  for (let angle = -45; angle < 45; angle++) {
    const x = 56.5 * Math.cos(angle * rad), y = 56.5 * Math.sin(angle * rad);
    let response = 0;
    for (let j = Math.floor(y) - 8; j <= y + 8; j++) {
      for (let i = Math.floor(x) - 8; i <= x + 8; i++) {
        if (i >= 60 || j >= 60 || j < -60) continue;
        const d2 = (i + .5 - x) ** 2 + (j + .5 - y) ** 2;
        if (d2 < 9 || d2 > 64 || (d2 > 27 && d2 < 38)) continue;
        const a = (60 + j) * 120 + 60 + i, b = (60 + i) * 120 + 59 - j;
        const sum = frame[a] + frame[b] + frame[14399-a] + frame[14399-b];
        response += (d2 <= 27 ? -1 : 0.7) * (sum - 320);
      }
    }
    if (response > best) { best = response; axis = angle; }
  }
  return best > 8000 ? axis : null;
}

function template(grayFrame, rgba, angle, step, stride, span) {
  const offsets = [], values = [];
  const c = Math.cos(angle * rad) * 120 / span, s = Math.sin(angle * rad) * 120 / span;
  let sum = 0, sq = 0;
  // Sample an annulus. Ignore the player, compass, labels and bright icons.
  for (let j = -36; j <= 36; j += step) {
    for (let i = -36; i <= 36; i += step) {
      const r2 = i*i + j*j;
      if (r2 < 110 || r2 > 1200) continue;
      const x = Math.floor(60 + c*i - s*j), y = Math.floor(60 + s*i + c*j);
      const k = x + 120*y;
      let v = 0, valid = true;
      const d = step >= 4 ? 2 : 1;
      for (let row = k - d*120; row <= k + d*120; row += d*120) {
        for (let p = row-d; p <= row+d; p += d) {
          const g = grayFrame[p];
          if (g < 29 || g > 202 || rgba[p*4+2] > rgba[p*4+1]+18) valid = false;
          v += g;
        }
      }
      if (!valid) continue;
      v /= 9;
      sum += v;
      sq += v*v;
      values.push(v);
      offsets.push(step >= 4 ? i/4 + j/4*stride : i+j*stride);
    }
  }
  const n = values.length, variance = sq - sum*sum/n;
  if (n < (step === 8 ? 18 : step === 4 ? 80 : 340) || variance < n * 180) return null;
  return {offsets: Int32Array.from(offsets), values: Float32Array.from(values, v => (v - sum/n) / Math.sqrt(variance))};
}

function correlation(map, center, t) {
  let sum = 0, sq = 0, dot = 0;
  const {offsets, values} = t;
  for (let i = 0; i < values.length; i++) {
    const v = map[center + offsets[i]];
    sum += v;
    sq += v*v;
    dot += v * values[i];
  }
  const variance = sq - sum*sum / values.length;
  return variance > values.length * 55 ? dot / Math.sqrt(variance) : 0;
}

export class AtlasMatcher {
  constructor(rgba, width, box, orientation = 'compass') {
    this.orientation = orientation;
    this.width = width;
    this.map = gray(rgba);
    this.left = Math.max(36, Math.ceil(box.x));
    this.top = Math.max(36, Math.ceil(box.y));
    this.right = Math.min(width-37, Math.floor(box.x + box.w));
    this.bottom = Math.min(this.map.length/width-37, Math.floor(box.y + box.h));
    this.coarse = new Uint8Array(this.map.length / 16);
    for (let y = (this.top-32) & ~3; y <= this.bottom+32; y += 4) {
      for (let x = (this.left-32) & ~3; x <= this.right+32; x += 4) {
        const k = y*width+x;
        let sum = 0;
        for (let j = k; j < k + 4*width; j += width) {
          sum += this.map[j] + this.map[j+1] + this.map[j+2] + this.map[j+3];
        }
        this.coarse[y/4 * (width/4) + x/4] = sum >> 4;
      }
    }
  }

  search(rgba, prior, span = HUD_SPAN, radius = 8) {
    const frame = gray(rgba), axis = this.orientation === 'north' ? 0 : compassAxis(frame);
    if (axis === null) return null;
    const w = this.width;
    const candidates = [];
    for (let turn = 0; turn < (this.orientation === 'north' ? 1 : 4); turn++) {
      const angle = axis + 90*turn;
      const fine = template(frame, rgba, angle, 2, w, span);
      if (!fine) continue;
      const seeds = [];
      if (prior) {
        seeds.push({x: Math.round(prior.x), y: Math.round(prior.y)});
      } else {
        // Reject unrelated neighborhoods with a sparse grid first.
        const sparse = template(frame, rgba, angle, 8, w/4, span);
        const rough = template(frame, rgba, angle, 4, w/4, span);
        if (!rough) continue;
        for (let y = this.top & ~3; y <= this.bottom; y += 4) {
          for (let x = this.left & ~3; x <= this.right; x += 4) {
            const index = y/4*(w/4)+x/4;
            if (sparse && correlation(this.coarse, index, sparse) < .36) continue;
            const score = correlation(this.coarse, index, rough);
            if (score < .48 || (seeds.length === 32 && score <= seeds[31].score)) continue;
            seeds.push({x:x+2,y:y+2,score});
            seeds.sort((a,b) => b.score - a.score);
            if (seeds.length > 32) seeds.pop();
          }
        }
      }
      const range = prior ? radius : 3;
      for (const seed of seeds) {
        let best = {score:0};
        for (let y = Math.max(this.top,seed.y-range); y <= Math.min(this.bottom,seed.y+range); y++) {
          for (let x = Math.max(this.left,seed.x-range); x <= Math.min(this.right,seed.x+range); x++) {
            const score = correlation(this.map, y*w+x, fine);
            if (score > best.score) best = {x,y,score,angle};
          }
        }
        if (best.score > .4) candidates.push(best);
      }
    }
    candidates.sort((a,b) => b.score - a.score);
    const best = candidates[0];
    if (!best) return null;
    const other = candidates.find(p => Math.hypot(p.x-best.x, p.y-best.y) > 10);
    // Refine the peak between pixels to avoid stair-stepping while walking.
    const fine = template(frame, rgba, best.angle, 2, w, span);
    const k = best.y * w + best.x;
    const refine = step => {
      const l = correlation(this.map, k-step, fine);
      const r = correlation(this.map, k+step, fine);
      const curvature = 2*best.score-l-r;
      return curvature > 0 ? Math.max(-.5, Math.min(.5, .5*(r-l)/curvature)) : 0;
    };
    return {...best, x: best.x + .5 + refine(1), y: best.y + .5 + refine(w), margin: best.score - (other?.score || 0)};
  }
}

// A global match must be confirmed on another frame. While locked, only
// search close to the previous fix. Never integrate motion through menus.
export class AtlasSession {
  constructor(matcher) {
    this.matcher = matcher;
    this.reset();
  }

  reset() {
    this.last = null;
    this.confirmed = false;
    this.misses = 0;
  }

  locate(rgba, now) {
    if (this.last && now - this.last.at > (this.confirmed ? 1500 : 5000)) this.reset();
    const local = this.last;
    const radius = local ? Math.min(28, Math.max(6, Math.ceil((now-local.at)*.024)+3)) : 0;
    const match = this.matcher.search(rgba, local, HUD_SPAN, radius);
    if (!match || match.score < (local ? .62 : .71) || (!local && match.margin < .065)) {
      if (++this.misses >= 3 || !this.confirmed) this.reset();
      return {found:false, score:match?.score || 0, lost:!this.last};
    }
    this.misses = 0;
    this.last = {...match, at:now};
    if (!local) return {found:false, pending:true, score:match.score};
    this.confirmed = true;
    return {...match, found:true};
  }
}

// Compare an unobstructed area of the rotating HUD with the same patch of
// terrain. A missing icon alone is insufficient on flat or obscured terrain.
export function checkEmptySpot(matcher, rgba, match, target) {
  const unknown = {clear:false};
  if (!match.found || !(match.score >= .72)) return unknown;
  const c = Math.cos(match.angle*rad), s = Math.sin(match.angle*rad);
  const dx = target.x-match.x, dy = target.y-match.y;
  const u = (dx*c-dy*s)*120/HUD_SPAN, v = (dx*s+dy*c)*120/HUD_SPAN;
  const distance = Math.hypot(u,v);
  // Exclude the player arrow, compass and edge of the circular crop.
  if (!(distance >= 19 && distance <= 40)) return unknown;
  let a=0, b=0, aa=0, bb=0, ab=0, n=0;
  for (let j=-7; j<=7; j++) {
    for (let i=-7; i<=7; i++) {
      if (i*i+j*j>49) continue;
      const x=Math.floor(60+u)+i, y=Math.floor(60+v)+j;
      const k=(y*120+x)*4;
      const r=rgba[k], g=rgba[k+1], blue=rgba[k+2];
      if (Math.min(r,g,blue)>197 || Math.max(r,g,blue)-Math.min(r,g,blue)>86) return unknown;
      const mx=Math.floor(match.x+((x-59.5)*c+(y-59.5)*s)*HUD_SPAN/120);
      const my=Math.floor(match.y+((y-59.5)*c-(x-59.5)*s)*HUD_SPAN/120);
      if (mx<0 || my<0 || mx>=matcher.width || my>=matcher.map.length/matcher.width) return unknown;
      const l=(r+2*g+blue)/4, ref=matcher.map[my*matcher.width+mx];
      a+=l; b+=ref; aa+=l*l; bb+=ref*ref; ab+=l*ref; n++;
    }
  }
  const va=aa-a*a/n, vb=bb-b*b/n;
  if (a/n < 30 || va < n*36 || vb < n*36) return unknown;
  const correlation=(ab-a*b/n)/Math.sqrt(va*vb);
  return correlation>=.72 ? {clear:true,u,v} : unknown;
}

// 2. Relative movement and collection evidence.
// Fixed-north minimap, normalized to 120 x 120. Measure background motion
// away from the player, compass and border. No game API or process access.
const patches = Array.from({length: 8}, (_, i) =>
  Math.round(60 + 35 * Math.sin(i * Math.PI / 4)) * 120 +
  Math.round(60 + 35 * Math.cos(i * Math.PI / 4)));

function luminance(rgba) {
  const g = new Uint8Array(14400);
  for (let i = 0; i < g.length; i++) {
    const j = i * 4;
    g[i] = (rgba[j] + 2 * rgba[j + 1] + rgba[j + 2]) >> 2;
  }
  return g;
}

function patchShift(a, b, center) {
  // Normalized correlation on an 11x11 patch tolerates brightness changes.
  const start = center - 605;
  let sum = 0, sq = 0;
  for (let y = start; y <= start + 1200; y += 120) {
    for (let i = y; i <= y + 10; i++) {
      sum += a[i];
      sq += a[i] * a[i];
    }
  }
  const variance = sq - sum * sum / 121;
  if (variance < 121 * 25) return null;
  let best = -1, index = 0;
  const scores = new Float32Array(19 * 19);
  for (let dy = -9; dy <= 9; dy++) {
    for (let dx = -9; dx <= 9; dx++) {
      const offset = dy * 120 + dx;
      let s = 0, s2 = 0, cross = 0;
      for (let y = start; y <= start + 1200; y += 120) {
        for (let i = y; i <= y + 10; i++) {
          const v = b[i + offset];
          s += v;
          s2 += v * v;
          cross += v * a[i];
        }
      }
      const denom = variance * (s2 - s * s / 121);
      const score = denom > 0 ? (cross - sum * s / 121) / Math.sqrt(denom) : -1;
      const k = (dy + 9) * 19 + dx + 9;
      scores[k] = score;
      if (score > best) { best = score; index = k; }
    }
  }
  const x = index % 19 - 9, y = Math.floor(index / 19) - 9;
  if (best < 0.79 || Math.abs(x) === 9 || Math.abs(y) === 9) return null;
  const refine = step => {
    const l = scores[index - step], r = scores[index + step];
    return 0.5 * (r - l) / Math.max(0.0001, 2 * best - l - r);
  };
  return {x: -x - refine(1), y: -y - refine(19), score: best, center};
}

export class MiniMotion {
  reset() { this.reference = null; }
  sample(data) {
    const frame = luminance(data);
    if (!this.reference) { this.reference = frame; return null; }
    const votes = patches.map(p => patchShift(this.reference, frame, p)).filter(Boolean);
    let group = [];
    for (const v of votes) {
      const near = votes.filter(w => Math.hypot(w.x - v.x, w.y - v.y) < 1.15);
      if (near.length > group.length) group = near;
    }
    // Require agreement across the ring, not just a single HUD element.
    if (group.length < 3 || group.length <= votes.length / 2 ||
        !group.some(v => group.some(w => Math.hypot(v.center % 120 - w.center % 120,
          Math.floor(v.center / 120) - Math.floor(w.center / 120)) > 48))) return null;
    const mean = key => group.reduce((s, v) => s + v[key], 0) / group.length;
    const x = mean('x'), y = mean('y');
    // Keep a keyframe across fractional steps so slow walking isn't lost.
    if (Math.hypot(x, y) < 0.65) return {x: 0, y: 0, score: mean('score')};
    this.reference = frame;
    return {x, y, score: mean('score')};
  }
}

// Fit a rotation and uniform scale from two map points and the accumulated
// displacement in minimap pixels. A short baseline is too noisy to use.
export function fitMotion(dx, dy, mx, my) {
  const d = dx * dx + dy * dy;
  if (d < 144) return null;
  const a = (mx * dx + my * dy) / d, b = (my * dx - mx * dy) / d;
  const scale = Math.hypot(a, b);
  return scale >= 0.15 && scale <= 20 ? {a, b} : null;
}

export const isChest = m => ['chest1', 'chest2', 'chest3', 'safe', 'festive-chest'].includes(m.category);

// Require a new cluster of bright strokes on a darker panel. A whole-screen
// flash or a static HUD alone must not trigger collection.
export function textSignal(data, width) {
  let strokes = 0, bright = 0;
  const n = data.length / 4;
  for (let i = 2; i < n - 2; i++) {
    const j = i * 4;
    if (Math.min(data[j], data[j+1], data[j+2]) < 176) continue;
    bright++;
    if (i % width >= 2 && i % width < width - 2 &&
        Math.min(data[j-7], data[j+9]) < 122) strokes++;
  }
  return bright < n * 0.3 ? strokes / n : 0;
}

export class ChestWatch {
  reset() {
    this.candidate = null;
    this.baseline = null;
    this.hits = 0;
    this.last = null;
  }
  observe(now, pos, candidate, signal, requireLoot) {
    if (this.last == null || now - this.last > 1200) this.reset();
    this.last = now;
    if (this.block) {
      if (Math.hypot(pos.x - this.block.x, pos.y - this.block.y) < this.block.exit) return null;
      this.block = null;
      this.reset();
      return null;
    }
    if (!candidate || candidate.id !== this.candidate ||
        Math.hypot(pos.x - this.start.x, pos.y - this.start.y) > 4) {
      this.candidate = candidate?.id ?? null;
      this.start = {...pos};
      this.since = now;
      this.baseline = signal;
      this.hits = 0;
      return null;
    }
    const age = now - this.since;
    this.hits = signal > this.baseline + 0.004 ? this.hits + 1 : 0;
    if (this.hits === 0) this.baseline += (signal - this.baseline) * 0.08;
    if (requireLoot ? age < 400 || this.hits < 2 : age < 2500) return null;
    return candidate;
  }
  lock(pos, radius) {
    this.reset();
    this.block = {x: pos.x, y: pos.y, exit: radius + 4};
  }
}

// Only single-use markers. Some old item_collectible entries are renewable.
export function canCheckEmpty(m) {
  return isChest(m) || ['pkg','postbox','item_ounce'].includes(m.category) ||
    (m.category==='item_collectible' && ['memento','flower','food'].includes(m.icon));
}

export class EmptyWatch {
  reset() {
    this.first = null;
    this.samples = 0;
    this.moved = false;
  }
  observe(now, target, probe) {
    if (!target || !probe?.clear || probe.id !== target.id) {
      this.reset();
      return null;
    }
    if (this.first?.id !== target.id || now-this.last > 500) {
      this.reset();
      this.first = probe;
      this.since = now;
    }
    this.last = now;
    this.samples++;
    if (Math.hypot(probe.u-this.first.u,probe.v-this.first.v) >= 3) this.moved = true;
    if (!this.moved || this.samples<6 || now-this.since<1200 || Math.hypot(probe.u,probe.v)>29) return null;
    this.reset();
    return target;
  }
}

// 3. Geometry. Public coordinates always refer to the unscaled reference image.
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const finite = Number.isFinite;
const modes = ['off', 'empty', 'dwell', 'loot'];
function requireOption(valid, message) {
  if (!valid) throw new RangeError(message);
}
function rect({x,y,w,h}, width, height) {
  requireOption([x,y,w,h].every(finite) && x >= 0 && y >= 0 && w > 0 && h > 0 &&
    x+w <= width+1e-6 && y+h <= height+1e-6, 'Rectangle exceeds image bounds');
  return {x,y,w,h};
}
function square({x,y,size}) {
  requireOption([x,y,size].every(finite) && x>=0 && y>=0 && y<1 &&
    size>0 && x+size<=1.000001, 'Invalid minimap square');
  return {x,y,size};
}

export const silverPalace = Object.freeze({
  box: Object.freeze({x:766, y:766, w:2305, h:1539}),
  span: 86,
  roi: Object.freeze({x:71/1280, y:39/720, size:112/1280}),
  loot: Object.freeze({x:.82, y:.58, w:.16, h:.25})
});

// SilverAtlas city marker data uses a 6144 x 4096 coordinate system.
export function toWorld({x,y}, box = silverPalace.box) {
  return {x:(x-box.x)*6144/box.w, y:(y-box.y)*4096/box.h};
}
export function toImage({x,y}, box = silverPalace.box) {
  return {x:box.x+x*box.w/6144, y:box.y+y*box.h/4096};
}

function normalizeMarkers(markers) {
  const ids = new Set();
  return markers.map(m => {
    const {id,x,y} = m;
    requireOption((typeof id==='string' && id.length>0 || finite(id)) && finite(x) && finite(y),
      'Every marker needs an id and finite x, y');
    requireOption(!ids.has(id), 'Duplicate marker id');
    ids.add(id);
    return {id,x,y, collected:!!m.collected, eligible:m.eligible ?? canCheckEmpty(m),
      chest:m.chest ?? isChest(m), visible:m.visible !== false};
  });
}

// 4. A single candidate per frame. Keep collection opt-in and reversible.
export class PickupMonitor {
  constructor(markers = [], mode = 'off', scale = 1) {
    requireOption(modes.includes(mode), 'Unknown collection mode');
    this.mode = mode;
    this.markers = normalizeMarkers(markers).map(m => ({...m,x:m.x*scale,y:m.y*scale}));
    this.chests = new ChestWatch();
    this.empty = new EmptyWatch();
    this.blocked = new Set();
    this.reset();
  }

  reset() {
    this.chests.reset();
    this.empty.reset();
  }

  undo(id) {
    const item = this.markers.find(m => m.id === id);
    if (!item) return;
    this.reset();
    item.collected = false;
    this.blocked.add(id);
  }

  observe(t, fix, matcher, frame, signal = 0) {
    if (this.mode === 'off') return null;
    if (!fix.found) { this.reset(); return null; }
    const empty = this.mode === 'empty';
    let target = null, best = Infinity, second = Infinity;
    for (const m of this.markers) {
      if (m.collected || !m.visible || !(empty ? m.eligible : m.chest)) continue;
      const dx=m.x-fix.x, dy=m.y-fix.y;
      if (this.blocked.has(m.id)) {
        if (dx*dx+dy*dy <= 34*34) continue;
        this.blocked.delete(m.id);
      }
      if (Math.abs(dx)>29 || Math.abs(dy)>29) continue;
      const distance = Math.hypot(dx,dy);
      if (empty ? distance<13 || distance>29 : distance>18) continue;
      if (distance<best) {
        second=best;
        best=distance;
        target=m;
      } else second=Math.min(second,distance);
    }
    let hit;
    if (empty) {
      // A single icon could correspond to either of two overlapping markers.
      if (target && this.markers.some(m => m !== target && m.eligible &&
        Math.abs(m.x-target.x)<8 && Math.hypot(m.x-target.x,m.y-target.y)<8)) target=null;
      const probe = target && {id:target.id,...checkEmptySpot(matcher,frame,fix,target)};
      hit = this.empty.observe(t,target,probe);
    } else {
      hit = this.chests.observe(t,fix,second-best<4 ? null : target,signal,this.mode==='loot');
    }
    if (!hit) return null;
    hit.collected=true;
    this.chests.lock(fix,18);
    return {id:hit.id, source:this.mode, collected:true};
  }
}

// 5. Worker protocol. The processing thread never receives the full screen.
const workerName = 'silveratlas-tracker-v1';
function runWorker() {
  let session, monitor, scale;
  self.onmessage = ({data:m}) => {
    if (m.type==='map') {
      scale=m.scale;
      session=new AtlasSession(new AtlasMatcher(m.pixels,m.width,m.box,m.orientation));
      self.postMessage({type:'ready'});
    } else if (m.type==='settings') {
      monitor=new PickupMonitor(m.markers,m.mode,scale);
      for (const id of m.blocked) monitor.undo(id);
      if (m.reset) session.reset();
    } else if (m.type==='frame') {
      const result=session.locate(m.pixels,m.time);
      const collection=monitor.observe(m.time,result,session.matcher,m.pixels,m.signal);
      if (result.found) {
        result.x/=scale;
        result.y/=scale;
      }
      self.postMessage({type:'result',result,collection,revision:m.revision,time:m.time});
    }
  };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope &&
    self.name === workerName) runWorker();

function surface(w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  if (!ctx) throw Error('Canvas 2D is unavailable');
  return ctx;
}

async function prepareMap(options, signal) {
  let image=options.map;
  const owned = typeof image==='string' || image instanceof URL || image instanceof Blob;
  if (owned) {
    if (!(image instanceof Blob)) {
      const response=await fetch(image,{signal});
      if (!response.ok) throw Error('Map HTTP '+response.status);
      image=await response.blob();
    }
    image=await createImageBitmap(image);
  }
  try {
    if (image instanceof HTMLImageElement) await image.decode();
    const width=image.naturalWidth || image.width, height=image.naturalHeight || image.height;
    const box=rect(options.box ?? {x:0,y:0,w:width,h:height},width,height);
    const span=options.span ?? width*HUD_SPAN/3072;
    requireOption(finite(span) && span>0, 'Invalid minimap span');
    const scale=HUD_SPAN/span;
    // The coarse index averages 4x4 blocks. Pad instead of stretching.
    const w=4*Math.ceil(width*scale/4), h=4*Math.ceil(height*scale/4);
    requireOption(w>=96 && h>=96 && w<=16384 && h<=16384 && w*h<=24000000,
      'Reference raster out of range. Check span or crop the map');
    const ctx=surface(w,h);
    ctx.drawImage(image,0,0,width*scale,height*scale);
    const pixels=ctx.getImageData(0,0,w,h).data;
    const scaledBox={x:box.x*scale,y:box.y*scale,w:box.w*scale,h:box.h*scale};
    return {width,height,scale,packet:{type:'map',width:w,box:scaledBox,scale,pixels,orientation:options.orientation}};
  } finally { if (owned) image.close(); }
}

// 6. Public browser API. Each instance owns its worker and capture lifecycle.
export class SilverTracker extends EventTarget {
  #options;
  #roi;
  #mode;
  #markers=[];
  #history=[];
  #undone=new Set();
  #state='stopped';
  #run=null;

  constructor(options) {
    super();
    if (!options?.map) throw new TypeError('Provide a reference map');
    const {orientation='compass', fps=20, loot=silverPalace.loot} = options;
    if (options.span != null) requireOption(finite(options.span) && options.span>0, 'Invalid minimap span');
    requireOption(['compass','north'].includes(orientation),'Unknown orientation');
    requireOption(finite(fps) && fps>=1 && fps<=30,'fps must be 1 to 30');
    this.#options={...options,orientation,fps,loot:rect(loot,1,1)};
    this.#roi=square(options.roi ?? silverPalace.roi);
    this.setMarkers(options.markers ?? []);
    this.setCollection(options.collection ?? 'off');
  }

  get status() { return this.#state; }
  get preview() { return this.#run?.mini.canvas ?? null; }

  #emit(type,detail) {
    this.dispatchEvent(new CustomEvent(type,{detail}));
  }

  #status(state) {
    if (this.#state===state) return;
    this.#state=state;
    this.#emit('status',state);
  }

  #settings(reset=false) {
    const run=this.#run;
    if (!run?.ready) return;
    run.revision++;
    run.worker.postMessage({type:'settings',reset,markers:this.#markers,
      mode:this.#mode,blocked:[...this.#undone]});
    if (reset) {
      this.#cancelMotion(run);
      run.last=null;
      this.#status('searching');
    }
  }

  setROI(roi) {
    const next=square(roi);
    const v=this.#run?.video;
    if (v?.videoWidth) {
      const side=v.videoWidth*next.size;
      requireOption(side>=24 && next.y*v.videoHeight+side<=v.videoHeight+.001,
        'Minimap square outside video or too small');
    }
    this.#roi=next;
    this.#settings(true);
  }

  setMarkers(markers) {
    this.#markers=normalizeMarkers(markers);
    this.#history=[];
    this.#undone.clear();
    this.#settings();
  }

  setCollection(mode) {
    requireOption(modes.includes(mode),'Unknown collection mode');
    this.#mode=mode;
    this.#settings();
  }

  undo() {
    const item=this.#history.pop();
    if (!item) return false;
    const m=this.#markers.find(marker=>marker.id===item.id);
    m.collected=false;
    this.#undone.add(m.id);
    this.#settings();
    this.#emit('collection',{id:m.id,source:'undo',collected:false});
    return true;
  }

  async start(stream) {
    if (this.#run) throw Error('Tracker is already running');
    if (!stream && !navigator.mediaDevices?.getDisplayMedia)
      throw Error('Screen sharing requires a supported desktop browser and HTTPS or localhost');
    const run={
      controller:new AbortController(), video:document.createElement('video'), mini:surface(120,120),
      busy:false, ready:false, revision:0, owns:!stream,
      sampled:-Infinity, videoTime:-1, seenAt:performance.now()
    };
    this.#run=run;
    const {signal}=run.controller;
    try {
      // Request screen sharing synchronously in the caller's click handler.
      const capture=stream ?? navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
      const cancelled=new Promise((_,reject)=>{
        signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      });
      this.#status('starting');
      const source=await Promise.race([Promise.resolve(capture).then(s=>{
        if (!signal.aborted) run.source=s;
        else if (run.owns) s.getTracks().forEach(t=>t.stop());
        return s;
      }),cancelled]);
      signal.throwIfAborted();
      const track=source.getVideoTracks()[0];
      if (!track || track.readyState==='ended') throw Error('No live video track');
      track.addEventListener('ended',()=>this.stop(),{signal,once:true});
      const video=run.video;
      video.muted=true;
      video.playsInline=true;
      video.srcObject=source;
      run.worker=new Worker(this.#options.workerURL ?? import.meta.url,{type:'module',name:workerName});
      const workerReady=new Promise((resolve,reject)=>{
        run.worker.onerror=e=>{
          const err=Error(e.message || 'Worker failed. Check module URL, MIME type and CSP');
          if (run.ready) this.#fail(run,err);
          else reject(err);
        };
        run.worker.onmessage=({data})=>{
          if (run!==this.#run) return;
          if (data.type==='ready') resolve();
          else this.#result(run,data);
        };
      });
      const load=prepareMap(this.#options,signal).then(({width,height,scale,packet})=>{
        signal.throwIfAborted();
        Object.assign(run,{width,height,scale});
        run.worker.postMessage(packet,[packet.pixels.buffer]);
      });
      const timeout=new Promise((_,reject)=>{
        run.timeout=setTimeout(()=>reject(Error('Map or video startup timed out')),30000);
      });
      await Promise.race([Promise.all([video.play(),workerReady,load]),cancelled,timeout]);
      signal.throwIfAborted();
      clearTimeout(run.timeout);
      run.ready=true;
      run.seenAt=performance.now();
      run.timer=setInterval(()=>{
        try { this.#frame(run,track); }
        catch (err) { this.#fail(run,err); }
      },Math.max(16,Math.floor(500/this.#options.fps)));
      this.#settings(true);
    } catch (error) {
      if (this.#run===run) this.stop();
      throw error;
    }
  }

  stop() {
    const run=this.#run;
    if (!run) return;
    this.#run=null;
    run.controller.abort();
    clearTimeout(run.timeout);
    clearInterval(run.timer);
    this.#cancelMotion(run);
    run.worker?.terminate();
    run.video.pause();
    run.video.srcObject=null;
    if (run.owns) run.source?.getTracks().forEach(t=>t.stop());
    run.mini.clearRect(0,0,120,120);
    this.#status('stopped');
  }

  #fail(run,err) {
    if (run!==this.#run) return;
    this.stop();
    this.#emit('error',err);
  }

  #frame(run,track) {
    if (run!==this.#run) return;
    if (track.readyState==='ended') { this.stop(); return; }
    const now=performance.now(), v=run.video;
    if (track.muted || v.readyState<2 || v.currentTime===run.videoTime) {
      if (now-run.seenAt>1500 && this.status!=='lost') {
        this.#settings(true);
        if (run===this.#run) this.#status('lost');
      }
      return;
    }
    const delay=this.status==='lost' ? 300 : 1000/this.#options.fps;
    if (run.busy || now-run.sampled<delay) return;
    run.videoTime=v.currentTime;
    run.sampled=run.seenAt=now;
    const w=v.videoWidth, h=v.videoHeight;
    const {x,y,size}=this.#roi, side=w*size;
    requireOption(side>=24 && y*h+side<=h+.001,'Minimap square outside video or too small');
    const shape=w+'x'+h;
    if (run.shape && run.shape!==shape) this.#settings(true);
    if (run!==this.#run) return;
    run.shape=shape;
    run.mini.drawImage(v,x*w,y*h,side,side,0,0,120,120);
    const pixels=run.mini.getImageData(0,0,120,120).data;
    let signal=0;
    if (this.#mode==='loot') {
      const area=this.#options.loot;
      run.loot ??= surface(160,100);
      run.loot.drawImage(v,area.x*w,area.y*h,area.w*w,area.h*h,0,0,160,100);
      signal=textSignal(run.loot.getImageData(0,0,160,100).data,160);
    }
    run.busy=true;
    run.worker.postMessage({type:'frame',pixels,signal,time:now,revision:run.revision},[pixels.buffer]);
  }

  #result(run,{result,collection,revision,time}) {
    run.busy=false;
    if (revision!==run.revision) return;
    if (performance.now()-time>1500) { this.#settings(true); return; }
    if (!result.found) {
      this.#cancelMotion(run);
      run.last=null;
      this.#status(result.lost?'lost':'searching');
      return;
    }
    const {x,y,angle,score}=result;
    const fix={x,y,angle,score,nx:x/run.width,ny:y/run.height,time};
    this.#status('tracking');
    if (run!==this.#run || revision!==run.revision) return;
    this.#smooth(run,fix);
    this.#emit('position',{...fix});
    if (!collection || run!==this.#run || revision!==run.revision) return;
    const marker=this.#markers.find(m=>m.id===collection.id);
    if (marker && !marker.collected) {
      marker.collected=true;
      this.#undone.delete(marker.id);
      this.#history.push({...collection});
      this.#emit('collection',collection);
    }
  }

  #cancelMotion(run) {
    if (run.animation!=null) cancelAnimationFrame(run.animation);
    run.animation=null;
  }

  #smooth(run,fix) {
    const old=run.last;
    const gap=old ? fix.time-old.time : Infinity;
    const distance=old ? Math.hypot(fix.x-old.x,fix.y-old.y)*run.scale : Infinity;
    if (gap<1500 && distance<.32) return;
    this.#cancelMotion(run);
    const from=run.display ?? fix, start=performance.now();
    const duration=gap>1500 || distance>140 ? 0 : clamp(gap*1.4,115,270);
    run.last=fix;
    const draw=now=>{
      if (run!==this.#run) return;
      const t=duration ? clamp((now-start)/duration,0,1) : 1;
      const x=from.x+(fix.x-from.x)*t, y=from.y+(fix.y-from.y)*t;
      run.display={x,y};
      run.animation=t<1 ? requestAnimationFrame(draw) : null;
      this.#emit('move',{...fix,x,y,nx:x/run.width,ny:y/run.height});
    };
    run.animation=requestAnimationFrame(draw);
  }
}
