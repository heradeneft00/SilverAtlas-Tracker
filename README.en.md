# SilverAtlas Tracker

[Русский](README.md) · [Source](silver-tracker.js) · [TypeScript API](silver-tracker.d.ts) · [MIT license](LICENSE)

A standalone browser module for locating a player on a reference image using minimap video. Extracted from SilverAtlas 1.17.0 by **heradeneft00**. No OpenCV, external services, accounts or build steps. Reference maps and gameplay footage are not included.

## Try it

Run `python3 -m http.server 8080 --bind 127.0.0.1` in the package directory and visit [the demo](http://127.0.0.1:8080/demo/). Click **Запустить демо** to track a synthetic moving minimap without sharing your screen. Choose **Окно игры** to load your own reference image and capture a game window. The UI is in Russian. `npm test` runs the synthetic test suite on Node.js 20+.

## Integrate

Place `silver-tracker.js` on the same origin as your page. The following example expects a full, padded 3072 × 3072 SilverAtlas reference map.

```html
<div style="position:relative">
  <img id="atlas" src="/data/map.webp" alt="City" style="width:100%;display:block">
  <span id="dot" hidden style="position:absolute;transform:translate(-50%,-50%);color:red">●</span>
</div>
<button id="share" type="button">Share game window</button>
<button id="stop" type="button">Stop</button>
<output id="message"></output>
<script type="module">
  import { SilverTracker, silverPalace } from '/silver-tracker.js';
  const dot = document.querySelector('#dot');
  const message = document.querySelector('#message');
  const share = document.querySelector('#share');
  const tracker = new SilverTracker({map:document.querySelector('#atlas'), ...silverPalace});
  tracker.addEventListener('move',({detail:{nx,ny}}) => {
    dot.style.left = nx*100+'%';
    dot.style.top = ny*100+'%';
    dot.hidden = false;
  });
  tracker.addEventListener('status',e => {
    dot.hidden = e.detail !== 'tracking';
    share.disabled = e.detail !== 'stopped';
    message.textContent = e.detail;
  });
  tracker.addEventListener('error',e => { message.textContent = e.detail.message; });
  share.onclick = async () => {
    try { await tracker.start(); }
    catch (e) { if (e.name !== 'AbortError') message.textContent = e.message; }
  };
  document.querySelector('#stop').onclick = () => tracker.stop();
  window.addEventListener('pagehide', () => tracker.stop());
</script>
```

Use a desktop browser on HTTPS or localhost. Screen sharing must be initiated by the user. Mobile support is limited. Cross-origin images need CORS. Allow same-origin module workers in your CSP. When bundling with a framework, serve the unmodified module separately and pass `workerURL:'/silver-tracker.js'`. Call `stop()` on component unmount.

## Calibration

The minimap must show the player at the center. Use a clean reference image that matches the game terrain. The `silverPalace` preset includes a city search box, a minimap span of 86 image pixels, the default minimap crop and a reward notification region. For a different map with north fixed at the top, use your own options.

```js
const tracker = new SilverTracker({
  map:'/assets/region.webp',
  orientation:'north',
  span:142,
  roi:{x:48/1920, y:36/1080, size:200/1920},
  fps:20
});
```

- `map` accepts a URL, File, Blob, decoded image, canvas or ImageBitmap. The optional `box:{x,y,w,h}` limits the search in original image pixels.
- `roi` is the square enclosing the minimap in the incoming video. Divide left and side by video width, top by video height. Inspect `tracker.preview` during tracking and adjust with `tracker.setROI(roi)`.
- `span` is the minimap diameter measured in reference image pixels. Multiply the distance between two landmarks in the reference by the minimap diameter in the video, then divide by the distance between those landmarks in the video. The internal raster is limited to 24 million pixels.
- `orientation:'compass'` uses the Silver Palace compass design. Other rotating HUDs require a custom angle detector. `orientation:'north'` requires a fixed north-up minimap.
- `fps` limits analysis to 1–30 frames per second. Background browser tabs may throttle timers.

## Lifecycle and output

`await tracker.start()` captures video without audio. Alternatively, `await tracker.start(stream)` consumes your MediaStream. `stop()` leaves caller-owned tracks running. An aborted startup rejects with `AbortError`. The module processes frames locally. It only loads the module itself and the reference map you specify.

Read `event.detail` on these events.

| Event | Payload |
|---|---|
| `position` | Confirmed `{x,y,nx,ny,angle,score,time}`. Coordinates start at the top left of the original image, including padding. Normalized coordinates use the entire image. Angle is the minimap rotation in degrees. Score is correlation, not a probability. Time is the sampling time in milliseconds from `performance.now()`. |
| `move` | Smoothed coordinates for rendering. Use `position` for distance checks. |
| `status` | `starting`, `searching`, `tracking`, `lost` or `stopped`. |
| `collection` | `{id,source,collected}` including undo events. |
| `error` | Runtime failure. Catch startup failures from the `start()` promise. |

## Optional collection hints

Pass current-layer points through `tracker.setMarkers([{id:'a',x:200,y:300,eligible:true,chest:true}])`. Each point needs a unique ID and image coordinates. Mark hidden or collected points using `visible:false` or `collected:true`. Calling `setMarkers` replaces the list and clears undo history. Use `toImage(point)` for SilverAtlas 6144 × 4096 database coordinates and `toWorld(point)` for the inverse conversion.

Collection defaults to `'off'`. After user consent, call `tracker.setCollection(mode)`. For `'empty'`, eligible locations require several unobstructed terrain matches across multiple views over at least 1.2 seconds. For chest locations, `'loot'` looks for a change in text strokes inside the optional `loot:{x,y,w,h}` normalized notification region. `'dwell'` uses a 2.5-second stop. These visual heuristics can be wrong, especially with hidden icons, overlapping floors or unrelated messages. Exclude renewable items and expose `tracker.undo()`. Persist the resulting events in your application if needed.

## How it works

The module uses a named Web Worker loaded from the same file. It computes a coarse grayscale index, estimates compass orientation, samples a ring around the player, and compares local patterns using normalized correlation. A second frame confirms a global fix before local tracking begins. Invalid frames pause motion. Subpixel refinement and interpolation smooth the rendered dot. Low-level exports include `AtlasMatcher`, `AtlasSession`, `MiniMotion` for relative north-up movement and `fitMotion` for a two-point calibration.

Copyright © 2026 heradeneft00. MIT allows use, modification, redistribution and commercial use. Retain the copyright and license notice. Third-party game assets remain subject to their own rights.
