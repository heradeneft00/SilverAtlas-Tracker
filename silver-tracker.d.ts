export type Point = { x:number; y:number };
export type Box = Point & { w:number; h:number };
export type ROI = Point & { size:number };
export type Orientation = 'compass' | 'north';
export type CollectionMode = 'off' | 'empty' | 'loot' | 'dwell';
export type Status = 'stopped' | 'starting' | 'searching' | 'tracking' | 'lost';
export type Marker = Point & {
  id:string | number;
  category?:string;
  icon?:string;
  visible?:boolean;
  collected?:boolean;
  eligible?:boolean;
  chest?:boolean;
};
export interface TrackerOptions {
  map:string | URL | Blob | HTMLImageElement | HTMLCanvasElement | ImageBitmap | OffscreenCanvas;
  box?:Box;
  span?:number;
  orientation?:Orientation;
  fps?:number;
  roi?:ROI;
  loot?:Box;
  markers?:Marker[];
  collection?:CollectionMode;
  workerURL?:string | URL;
}
export type Position = Point & {nx:number; ny:number; angle:number; score:number; time:number};
export type Collection = {
  id:Marker['id'];
  source:Exclude<CollectionMode,'off'> | 'undo';
  collected:boolean;
};
export interface TrackerEvents {
  status:Status;
  position:Position;
  move:Position;
  collection:Collection;
  error:Error;
}
export const silverPalace:Readonly<{box:Readonly<Box>;span:86;roi:Readonly<ROI>;loot:Readonly<Box>}>;
export function toWorld(point:Point,box?:Box):Point;
export function toImage(point:Point,box?:Box):Point;
export class SilverTracker extends EventTarget {
  constructor(options:TrackerOptions);
  readonly status:Status;
  readonly preview:HTMLCanvasElement | null;
  start(stream?:MediaStream):Promise<void>;
  stop():void;
  setROI(roi:ROI):void;
  setMarkers(markers:Marker[]):void;
  setCollection(mode:CollectionMode):void;
  undo():boolean;
  addEventListener<K extends keyof TrackerEvents>(type:K,handler:(event:CustomEvent<TrackerEvents[K]>)=>void,options?:boolean|AddEventListenerOptions):void;
  addEventListener(type:string,handler:EventListenerOrEventListenerObject|null,options?:boolean|AddEventListenerOptions):void;
  removeEventListener<K extends keyof TrackerEvents>(type:K,handler:(event:CustomEvent<TrackerEvents[K]>)=>void,options?:boolean|EventListenerOptions):void;
  removeEventListener(type:string,handler:EventListenerOrEventListenerObject|null,options?:boolean|EventListenerOptions):void;
}
export type Pixels=Uint8Array | Uint8ClampedArray;
export const HUD_SPAN:86;
export type Match = Point & {angle:number; score:number; margin:number};
export type Fix = (Match & {found:true}) | {found:false; score:number; lost?:boolean; pending?:boolean};
export type Probe = {clear:false} | {clear:true;u:number;v:number};
export function compassAxis(frame:Pixels):number|null;
export class AtlasMatcher {
  constructor(pixels:Pixels,width:number,box:Box,orientation?:Orientation);
  search(pixels:Pixels,prior?:Point|null,span?:number,radius?:number):Match|null;
}
export class AtlasSession {
  constructor(matcher:AtlasMatcher);
  reset():void;
  locate(pixels:Pixels,now:number):Fix;
}
export function checkEmptySpot(matcher:AtlasMatcher,pixels:Pixels,match:Fix,target:Point):Probe;
export class MiniMotion {
  reset():void;
  sample(pixels:Pixels):(Point & {score:number}) | null;
}
export function fitMotion(dx:number,dy:number,mx:number,my:number):{a:number;b:number}|null;
export function isChest(marker:Pick<Marker,'category'>):boolean;
export function textSignal(data:Pixels,width:number):number;
export function canCheckEmpty(marker:Pick<Marker,'category'|'icon'>):boolean;
export class EmptyWatch {
  reset():void;
  observe(now:number,target:Marker|null,probe:(Probe & {id:Marker['id']})|null):Marker|null;
}
export class ChestWatch {
  reset():void;
  lock(pos:Point,radius:number):void;
  observe(now:number,pos:Point,candidate:Marker|null,signal:number,requireLoot:boolean):Marker|null;
}
export class PickupMonitor {
  constructor(markers?:Marker[],mode?:CollectionMode,scale?:number);
  reset():void;
  undo(id:Marker['id']):void;
  observe(t:number,fix:Fix,matcher:AtlasMatcher,frame:Pixels,signal?:number):Collection|null;
}
