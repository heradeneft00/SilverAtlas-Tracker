import {SilverTracker, silverPalace} from '../silver-tracker.js';
import {makeTerrain, simulation} from './fixture.js';

const el=id=>document.getElementById(id);
const terrain=el('terrain');
let texture=makeTerrain(terrain), tracker, demo, loaded=false;
const labels={starting:'Подключение…',searching:'Ищу позицию…',tracking:'Слежение',lost:'Нет совпадения',stopped:'Остановлено'};
const isGame=()=>el('source').value==='game';
function resetControls() {
  demo?.stop();
  demo=null;
  el('preview').replaceChildren();
  el('player').hidden=true;
  for (const id of ['px','py','score','angle']) el(id).value='—';
  for (const id of ['source','orientation','file','span','start']) el(id).disabled=false;
  el('stop').disabled=true;
}
function showError(error) {
  if (error.name==='AbortError') return;
  el('error').textContent=error.name==='NotAllowedError' ? 'Захват отменён или запрещён браузером.' : error.message;
}
function roi() {
  return {x:Number(el('left').value)/100,y:Number(el('top').value)/100,size:Number(el('size').value)/100};
}
for (const [key,id] of [['x','left'],['y','top'],['size','size']]) {
  el(id).value=(silverPalace.roi[key]*100).toFixed(2);
}
el('source').onchange=()=>{
  const game=isGame();
  el('game').hidden=el('roi').hidden=!game;
  el('error').textContent='';
  el('start').textContent=game?'Выбрать окно':'Запустить демо';
  el('mapTitle').textContent=game?'Загрузи свою карту':'Тестовый район';
  el('hint').textContent=game?'Круг должен касаться краёв квадрата.':'Трекер получает только изображение. Маршрут ему неизвестен.';
  el('note').textContent=game?'Выбери только окно игры. Нажми «Стоп», чтобы завершить захват.':'Здесь используется сгенерированная карта. Для проверки на игре выбери «Окно игры».';
  loaded=false;
  el('file').value='';
  if (game) terrain.getContext('2d').clearRect(0,0,terrain.width,terrain.height);
  else texture=makeTerrain(terrain);
};
el('file').onchange=async()=>{
  const file=el('file').files[0];
  if (!file) return;
  loaded=false;
  try {
    const image=await createImageBitmap(file);
    try {
      if (!isGame() || el('file').files[0]!==file) return;
      if (image.width*image.height>32000000) throw Error('Выбери карту до 32 мегапикселей.');
      terrain.width=image.width;
      terrain.height=image.height;
      terrain.getContext('2d').drawImage(image,0,0);
      el('mapTitle').textContent=image.width+' × '+image.height;
      el('error').textContent='';
      loaded=true;
    } finally {image.close();}
  } catch(e) {showError(e);}
};
el('apply').onclick=()=>{
  try {
    el('error').textContent='';
    if (tracker?.status==='tracking' || tracker?.status==='searching' || tracker?.status==='lost') tracker.setROI(roi());
  } catch(e) {showError(e);}
};
el('stop').onclick=()=>tracker?.stop();
window.addEventListener('pagehide',()=>tracker?.stop());
el('start').onclick=async()=>{
  el('error').textContent='';
  try {
    if (isGame() && !loaded) throw Error('Сначала загрузи файл карты.');
    for (const id of ['source','orientation','file','span','start']) el(id).disabled=true;
    el('stop').disabled=false;
    const options=isGame() ? {
      span:Number(el('span').value),roi:roi(),orientation:el('orientation').value
    } : {span:86,roi:{x:0,y:0,size:1}};
    tracker=new SilverTracker({map:terrain,...options});
    const current=tracker;
    tracker.addEventListener('status',({detail})=>{
      el('state').textContent=labels[detail];
      if (detail!=='tracking') el('player').hidden=true;
      if (detail==='stopped') resetControls();
    });
    tracker.addEventListener('error',e=>showError(e.detail));
    tracker.addEventListener('move',({detail:{nx,ny}})=>{
      const dot=el('player');
      dot.hidden=false;
      dot.style.left=nx*100+'%';
      dot.style.top=ny*100+'%';
    });
    tracker.addEventListener('position',({detail:{x,y,angle,score}})=>{
      el('px').value=x.toFixed(1);
      el('py').value=y.toFixed(1);
      el('angle').value=((angle+360)%360)+'°';
      el('score').value=Math.round(score*100)+'%';
    });
    if (!isGame()) demo=simulation(texture);
    await tracker.start(demo?.stream);
    if (current===tracker && current.preview) el('preview').replaceChildren(current.preview);
  } catch(e) {
    if (e.name!=='AbortError') { resetControls(); showError(e); }
  }
};
