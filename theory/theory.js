const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const names = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const intervals = ['同度','小二度','大二度','小三度','大三度','纯四度','三全音','纯五度','小六度','大六度','小七度','大七度','纯八度'];
let audio, bus, subdivision = 1, quality = 'major', mystery, answered = false, correct = 0, total = 0, generation = 0;
let timers = [];
function stopSound(){
  generation++;
  timers.forEach(clearTimeout); timers=[];
  if(bus){bus.disconnect();bus=null}
  $$('.now').forEach(cell=>cell.classList.remove('now'));
}
async function sound(run){
  stopSound();
  const session=generation;
  try{
    const Context=window.AudioContext || window.webkitAudioContext;
    audio ||= new Context();
    await audio.resume();
    if(document.hidden || session!==generation)return;
    bus=audio.createGain();bus.gain.value=.48;bus.connect(audio.destination);
    run(audio.currentTime+.03);
  }catch{ $('#audio-status').textContent='浏览器未开启声音。请在桌面 Chrome、Edge 或 Safari 中点试听。' }
}
function tone(midi,start,length,volume=.23,type='triangle'){
  const voice=audio.createOscillator(), gain=audio.createGain();
  voice.type=type;
  voice.frequency.value=440*Math.pow(2,(midi-69)/12);
  gain.gain.setValueAtTime(.0001,start);
  gain.gain.exponentialRampToValueAtTime(volume,start+.009);
  gain.gain.exponentialRampToValueAtTime(.0001,start+length);
  voice.connect(gain);gain.connect(bus);voice.start(start);voice.stop(start+length+.02);
  voice.onended=()=>{voice.disconnect();gain.disconnect()};
}
function drawTime(){
  const grid=$('#timegrid');grid.replaceChildren();
  for(let beat=1;beat<=4;beat++){
    const group=document.createElement('div');group.className='beat';
    [beat,'e','&','a'].forEach((mark,index)=>{
      const tag=document.createElement('i');tag.textContent=mark;
      if(index % (4/subdivision)===0)tag.className='on';
      group.append(tag);
    });grid.append(group);
  }
  const bpm=Number($('#bpm').value);
  $('#timewords').textContent='每拍 '+subdivision+' 下，一小节 '+(4*subdivision)+' 下。蓝灰色格发声。按 '+bpm+' BPM，一拍是 '+Number((60/bpm).toFixed(2))+' 秒。';
}
$$('[data-div]').forEach(button=>button.onclick=()=>{
  stopSound();subdivision=Number(button.dataset.div);
  $$('[data-div]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));drawTime();
});
$('#bpm').onchange=()=>{stopSound();drawTime()};
$('#timeplay').onclick=()=>sound(start=>{
  const step=60/Number($('#bpm').value)/4, cells=$$('#timegrid i');
  for(let i=0;i<16;i++){
    if(i%(4/subdivision)===0)tone(i%4===0?83:74,start+i*step,Math.min(.08,step*.8),i%4===0?.32:.19,'sine');
    timers.push(setTimeout(()=>{cells.forEach(c=>c.classList.remove('now'));cells[i].classList.add('now')},(start-audio.currentTime+i*step)*1000));
  }
  timers.push(setTimeout(()=>cells[15].classList.remove('now'),(16*step+.04)*1000));
});
function drawPitch(){
  const distance=Number($('#interval').value);$('#distance').textContent=distance+' 半音';
  const strip=$('#strip');strip.replaceChildren();
  for(let i=0;i<=12;i++){
    const s=document.createElement('span');s.textContent=names[i%12];s.className=i===distance?'chosen':([1,3,6,8,10].includes(i)?'sharp':'');strip.append(s);
  }
  $('#intervalwords').textContent='MIDI 60（C）到 '+(60+distance)+'（'+names[distance%12]+'），是'+intervals[distance]+'。';
}
$('#interval').oninput=()=>{stopSound();drawPitch()};
$('#intervalplay').onclick=()=>sound(start=>{tone(60,start,.52);tone(60+Number($('#interval').value),start+.65,.75)});
function triad(root,q){return [root,root+(q==='major'?4:3),root+7]}
function playChord(notes,split){sound(start=>{
  if(split)notes.forEach((note,i)=>tone(note,start+i*.34,.48));
  notes.forEach(note=>tone(note,start+(split?1.2:0),1.15,.16));
})}
function drawChord(){
  const notes=triad(Number($('#root').value),quality),box=$('#chordnotes');
  box.replaceChildren();notes.forEach(note=>{const el=document.createElement('span'),num=document.createElement('small');el.textContent=names[note%12];num.textContent='MIDI '+note;el.append(num);box.append(el)});
  $('#chordwords').textContent=quality==='major'?'从根音数 0、4、7 个半音。先听到三个音依次出现，然后一起响。':'从根音数 0、3、7 个半音。与同根音大三和弦比较，中间的音低了半音。';
}
$('#root').onchange=()=>{stopSound();drawChord()};
$$('[data-quality]').forEach(b=>b.onclick=()=>{stopSound();quality=b.dataset.quality;$$('[data-quality]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));drawChord()});
$('#chordplay').onclick=()=>playChord(triad(Number($('#root').value),quality),true);
$('#question').onclick=()=>{
  const root=[60,65,67][Math.floor(Math.random()*3)],q=Math.random()<.5?'major':'minor';
  mystery={notes:triad(root,q),quality:q};answered=false;$('#replay').disabled=false;
  $$('[data-guess]').forEach(b=>b.disabled=false);$('#answer').textContent='听三个音合在一起的感觉，然后选择。';
  playChord(mystery.notes,false)
};
$('#replay').onclick=()=>{if(mystery)playChord(mystery.notes,false)};
$$('[data-guess]').forEach(button=>button.onclick=()=>{
  if(!mystery||answered)return;
  answered=true;total++;const right=button.dataset.guess===mystery.quality;if(right)correct++;
  const label=mystery.quality==='major'?'大三':'小三',mid=mystery.quality==='major'?4:3;
  $('#answer').textContent=(right?'听对了。':'这次再比较一下。')+mystery.notes.map(n=>names[n%12]).join('–')+' 是'+label+'和弦，中间的音离根音 '+mid+' 个半音。本轮答对 '+correct+' / '+total+' 题。';
  $$('[data-guess]').forEach(b=>b.disabled=true);
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopSound()});window.addEventListener('pagehide',stopSound);
drawTime();drawPitch();drawChord();
