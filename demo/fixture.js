// Original test fixture. It supplies images only, never coordinates to the tracker.
export function makeTerrain(canvas) {
  canvas.width=640;
  canvas.height=480;
  const g=canvas.getContext('2d');
  let seed=217;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  g.fillStyle='#414c4c';
  g.fillRect(0,0,640,480);
  for (let y=0;y<480;y+=40) for(let x=0;x<640;x+=40) {
    const park=random()<.12;
    g.fillStyle=park?'#476f61':'#a9a58f';
    g.fillRect(x+3,y+3,34,34);
    for(let i=0;i<9;i++) {
      const px=x+4+i%3*11, py=y+4+Math.floor(i/3)*11;
      if(park) {
        g.fillStyle=random()<.5?'#799175':'#36584a';
        g.beginPath(); g.arc(px+5,py+5,3+random()*3,0,Math.PI*2); g.fill();
      } else {
        const w=6+random()*5, h=6+random()*5;
        g.fillStyle='#343d3a';
        g.fillRect(px,py+2,w,h);
        g.fillStyle=['#a87558','#616667','#beb9a8','#956354','#594743','#7e9490'][Math.floor(random()*6)];
        g.fillRect(px,py,w,h);
      }
    }
  }
  g.lineWidth=28;
  g.strokeStyle='#395962';
  g.beginPath(); g.moveTo(0,156); g.bezierCurveTo(170,38,372,440,640,301); g.stroke();
  return g.getImageData(0,0,640,480);
}

export function simulation(terrain) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=120;
  const g=canvas.getContext('2d');
  const start=performance.now();
  function render() {
    const t=(performance.now()-start)/1000;
    const x=320+146*Math.cos(t*.09), y=240+106*Math.sin(t*.09);
    const a=t*.15, c=Math.cos(a), s=Math.sin(a);
    const frame=g.createImageData(120,120);
    for(let k=0;k<14400;k++) {
      const u=k%120-59.5, v=Math.floor(k/120)-59.5;
      const i=u*c+v*s, j=v*c-u*s;
      const p=4*(Math.floor(x+i*86/120)+terrain.width*Math.floor(y+j*86/120));
      const d=Math.min(Math.hypot(Math.abs(i)-56.5,j),Math.hypot(i,Math.abs(j)-56.5));
      for(let channel=0;channel<3;channel++) frame.data[k*4+channel]=
        d<5.5?20:d<8?170:Math.hypot(i,j)>59?12:terrain.data[p+channel];
      frame.data[k*4+3]=255;
    }
    g.putImageData(frame,0,0);
    g.fillStyle='#ffe2a0';
    g.beginPath();g.moveTo(60,51);g.lineTo(66,67);g.lineTo(60,64);g.lineTo(54,67);g.fill();
  }
  render();
  const stream=canvas.captureStream(20);
  const timer=setInterval(render,50);
  return {stream,stop(){clearInterval(timer);stream.getTracks().forEach(t=>t.stop());}};
}
