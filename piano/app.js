'use strict';

const byId = id => document.getElementById(id);
const keys = ['Z','X','C','V','A','S','D','F','Q','W','E','R','1','2','3','4'];
const names = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const label = n => names[n % 12] + (Math.floor(n / 12) - 1);
const lessons = {
  map: {title:'从低 Do 到高 Do',steps:[[0],[4],[7],[12]],text:'从左下角开始。依次找到 Do、Mi、Sol 和高一个八度的 Do。每次按一下再抬起，听音高怎样爬上去。',fingers:'左手食指先找 PAD 1，再往上一个格找到 PAD 5。右手食指找到 PAD 8，然后移到最上排左侧的 PAD 13。先认位置，再求连贯。'},
  melody: {title:'先唱，再弹',steps:[[0],[2],[4],[7],[4],[2],[0]],text:'先听示范，跟唱 Do、Re、Mi、Sol、Mi、Re、Do。前六个音等长，最后一个 Do 稍留长一点。按顺序弹回这句短旋律。',fingers:'PAD 1 和 PAD 3 给左手，PAD 5 和 PAD 8 给右手。用左右手轮流接力，不必靠单手够到所有垫。'},
  chords: {title:'换一个低音，还是同一个和弦',steps:[[0,4,7],[4,7,12],[0,4,7]],text:'先同时按住 Do、Mi、Sol，听 C 大三和弦。抬手后把低 Do 挪到高 Do，弹 Mi、Sol、高 Do，这叫第一转位。最后回到原位。每步需要三个音重叠。',fingers:'原位用左手按 PAD 1，右手两个手指按 PAD 5 和 8。转位时左手改按 PAD 5，右手按 PAD 8 和 13。键盘是 Z+A+F、A+F+1、Z+A+F。'},
  hands: {title:'左手留住 Do，右手唱四个音',steps:[[0,4],[0,7],[0,9],[0,7]],text:'左手按住低 Do，保持到整句结束。右手弹 Mi、Sol、La、Sol，每次先松开右手上一音，再按下一音。听持续的低音托着旋律。',fingers:'左手一直按 PAD 1（键盘 Z）。右手依次按 PAD 5、8、10、8（A、F、W、F）。如果误松左手，从第一组重新开始。'},
  sixteen: {
    title:'四小节十六拍',
    steps:[0,2,4,7, 9,7,4,2, 4,5,7,4, 2,7,2,0].map(note=>[note]),
    text:'4/4 拍，80 BPM，每拍 0.75 秒。每行是一小节，匀速数“一、二、三、四”，每拍弹一个音。先听完整示范，再按图跟弹；每小节第一拍可稍重一点。',
    fingers:'第一小节 Z C A F，第二小节 W F A C，第三小节 A S F A，第四小节 C F C Z。真机对应 PAD 1/3/5/8、10/8/5/3、5/6/8/5、3/8/3/1。每弹一音先抬手，再进入下一拍。'
  }
};

let base = 60, lesson = lessons.map, step = 0;
const beatTimes = [];
let ctx, master, brightWave, bodyWave, midiAccess, midiInput, midiEpoch = 0;
let demoRunning = false, originalDemo = false;
const timers = new Set();
const active = new Map();
const pads = new Map(), ivories = new Map();
const notesHeld = () => [...new Set([...active.values()].map(item => item.note))].sort((a,b)=>a-b);

function readyAudio() {
  if (!ctx) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return null;
    ctx = new Audio();
    master = ctx.createDynamicsCompressor();
    master.threshold.value = -14;
    master.ratio.value = 6;
    master.connect(ctx.destination);
    const wave = amps => ctx.createPeriodicWave(new Float32Array(amps.length), new Float32Array(amps));
    bodyWave = wave([0,1,.39,.15,.075,.026,.015]);
    brightWave = wave([0,.08,.15,.55,.35,.31,.19,.12,.09,.055,.035,.028]);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(()=>{});
  return ctx;
}
const practiceVolume = document.getElementById('practice-volume');
function practiceVolumeGain() {
  const position = Number(practiceVolume.value);
  return position === 0 ? 0 : 10 ** ((position - 100) * 0.6 / 20);
}
const updatePracticeVolume = () => {
  const value = practiceVolume.value + '%';
  practiceVolume.setAttribute('aria-valuetext', value);
  document.getElementById('practice-volume-value').value = value;
};
practiceVolume.addEventListener('input', updatePracticeVolume);
function voice(note, velocity, example) {
  const audio = readyAudio();
  if (!audio) return null;
  const t = audio.currentTime, hz = 440 * 2 ** ((note-69)/12), v = velocity/127;
  const gain = audio.createGain();
  gain.gain.value=example ? 1 : practiceVolumeGain();
  gain.connect(master);
  const oscillators=[];
  let remaining=3;
  // The hammer transients die sooner than the paired, slightly detuned strings.
  for (const [wave,detune,peak,decay] of [[bodyWave,-2,.105*v,2.8],[bodyWave,2,.055*v,2.3],[brightWave,5,.08*v*v,.4]]) {
    const osc=audio.createOscillator(), envelope=audio.createGain();
    osc.setPeriodicWave(wave);osc.frequency.value=hz;osc.detune.value=detune;
    envelope.gain.setValueAtTime(.00001,t);
    envelope.gain.exponentialRampToValueAtTime(Math.max(.00002,peak),t+.007);
    envelope.gain.exponentialRampToValueAtTime(Math.max(.00002,peak*.36),t+.15);
    envelope.gain.exponentialRampToValueAtTime(.00001,t+decay+1.25);
    osc.connect(envelope);envelope.connect(gain);
    osc.onended=()=>{osc.disconnect();envelope.disconnect();if (--remaining===0)gain.disconnect();};
    osc.start(t);osc.stop(t+decay+1.3);oscillators.push(osc);
  }
  return () => {
    const now=audio.currentTime;
    gain.gain.cancelScheduledValues(now);gain.gain.setTargetAtTime(.00001,now,.024);
    for(const osc of oscillators) {try{osc.stop(now+.15);}catch{}}
  };
}
function drawHeld() {
  const held=notesHeld();
  for(const [pos,pad] of pads) {
    const pressed=held.includes(base+pos);
    pad.classList.toggle('active',pressed);
    pad.setAttribute('aria-pressed',String(pressed));
    ivories.get(pos).classList.toggle('active',pressed);
  }
  byId('held').textContent='当前按音 · '+(held.length ? held.map(n=>label(n)+' / '+n+(n<base||n>base+15?'（图外音符）':'')).join('、') : '—');
}
function release(id, silent=false) {
  const a=active.get(id);
  if(!a)return;
  active.delete(id);a.end?.();
  drawHeld();
  if (!silent && !demoRunning && lesson===lessons.hands && step>0 && step<lesson.steps.length && !notesHeld().includes(base)) {
    step=0;drawScore();
    byId('feedback').textContent='低 Do 松开了。再试一次，让左手一直按住。';
  }
}
function stopNotes() { for(const id of [...active.keys()])release(id,true); }
function play(id,note,velocity=90,example=false) {
  if(!example && demoRunning)stopDemo();
  release(id,true);
  active.set(id,{note,end:voice(note,velocity,example)});
  if(id.startsWith('midi/'))byId('midi-msg').textContent='真机输入 · '+label(note)+' · MIDI '+note+' · 力度 '+velocity+' / 127';
  drawHeld();
  if(!example)checkNotes();
}
function noteSequence() {
  return lesson.steps.map(group=>group.map(pos=>label(base+pos)).join(' + '));
}
function drawScore() {
  const target=lesson.steps[step]||[];
  for(const [pos,pad] of pads)pad.classList.toggle('wanted',target.includes(pos));
  const score=byId('score');score.replaceChildren();
  score.classList.toggle('four-bars',lesson===lessons.sixteen);
  for(const [index,caption] of noteSequence().entries()){
    const li=document.createElement('li');li.textContent=caption;
    if(lesson.kind==='song' && lesson.groups[index].label){
      const hint=document.createElement('small');hint.className='song-label';
      hint.textContent=lesson.groups[index].label;li.append(hint);
    }
    if(lesson===lessons.sixteen){
      const beatLabel=document.createElement('small');
      beatLabel.textContent=(Math.floor(index/4)+1)+' 小节 · '+(index%4+1)+' 拍';
      li.prepend(beatLabel);
    }
    if(index<step)li.className='done';
    if(index===step){li.className='next';li.setAttribute('aria-current','step');}
    score.append(li);
  }
}
function beatReport() {
  const intervals = beatTimes.slice(1).map((t,i)=>t-beatTimes[i]);
  const mean = intervals.reduce((sum,t)=>sum+t,0)/intervals.length;
  const wobble = intervals.reduce((sum,t)=>sum+Math.abs(t-mean),0)/intervals.length;
  const feedback = wobble <= 95 ? '拍距均匀。' : '下一遍先数稳四拍，再换音。';
  return '十六拍完成！平均约 '+Math.round(60000/Math.max(mean,1))+' BPM（目标 80）；相对自己平均拍距的波动约 '+Math.round(wobble)+' 毫秒。'+feedback;
}
function checkNotes() {
  if(step>=lesson.steps.length)return;
  const goal=lesson.steps[step].map(pos=>pos+base), held=notesHeld();
  if (held.length===goal.length && goal.every(n=>held.includes(n))) {
    if(lesson===lessons.sixteen)beatTimes.push(performance.now());
    step++;drawScore();
    if(step===lesson.steps.length) {
      byId('feedback').textContent=lesson===lessons.sixteen?beatReport():'完成整句！再弹一遍，听听轻重和停连。';
    } else {
      byId('feedback').textContent=(lesson===lessons.sixteen?'第 '+step+' 拍正确。':'第 '+step+' 组正确。')+'接下来弹 '+noteSequence()[step]+'。';
    }
  } else {
    byId('feedback').textContent=goal.every(n=>!held.includes(n))||held.some(n=>!goal.includes(n))?
      '听到了 '+held.map(label).join(' + ')+'。目标是 '+noteSequence()[step]+'。':
      '已按 '+held.map(label).join(' + ')+'，保持并补上 '+goal.filter(n=>!held.includes(n)).map(label).join(' + ')+'。';
  }
}
function reset() {
  stopDemo();stopNotes();step=0;beatTimes.length=0;
  lesson=lessons[byId('exercise').value];
  byId('song-notes').hidden=byId('song-original').hidden=lesson.kind!=='song';
  byId('song-original').textContent=lesson.originalCaption||'听原音高';
  byId('ex-title').textContent=lesson.title;byId('ex-instruction').textContent=lesson.text;
  byId('fingers').textContent=lesson.fingers;drawScore();
  byId('feedback').textContent='第 1 组，弹 '+noteSequence()[0]+'。';
}
function updateRange(offset) {
  base=Math.min(108,Math.max(12,60+12*offset));
  byId('oct-read').textContent='八度 '+(offset>0?'+':'')+offset;
  byId('oct-down').disabled=base===12;byId('oct-up').disabled=base===108;
  for(const [pos,pad] of pads){
    pad.querySelector('strong').textContent=label(base+pos);pad.querySelector('em').textContent='MIDI '+(base+pos);
    pad.setAttribute('aria-label','PAD '+(pos+1)+'，'+label(base+pos)+'，MIDI '+(base+pos)+'，快捷键 '+keys[pos]);
  }
  if(lessons.imported)lessons.imported.remap();
  reset();drawHeld();
}
function later(fn,ms) {
  const timer=setTimeout(()=>{timers.delete(timer);fn();},ms);
  timers.add(timer);
}
function stopDemo() {
  for(const timer of timers)clearTimeout(timer);
  timers.clear();
  if(!demoRunning)return;
  demoRunning=false;byId('demo').textContent='听示范';byId('song-original').textContent=lesson.originalCaption||'听原音高';stopNotes();drawScore();
  byId('feedback').textContent=step<lesson.steps.length?'轮到你，弹 '+noteSequence()[step]+'。':'示范结束。';
}
function demo(original=false) {
  if(demoRunning){
    const same=originalDemo===original;
    stopDemo();
    if(same)return;
  }
  readyAudio();reset();demoRunning=true;originalDemo=original;
  byId(original?'song-original':'demo').textContent='停止示范';
  const imported=lesson.kind==='song';
  const interval=imported?60000/lesson.bpm:lesson===lessons.sixteen?750:lesson===lessons.chords?980:575;
  const pedal=lesson===lessons.hands;
  if(pedal)play('demo-bass',base,67,true);
  let onset=0;
  lesson.steps.forEach((group,i)=>{
    const nextBeat=imported?lesson.groups[i+1]?.beat:undefined;
    const beatGap=nextBeat===undefined?(imported?lesson.endBeats:1):Math.min(8,Math.max(.001,nextBeat-lesson.groups[i].beat));
    const duration=beatGap*interval;
    later(()=>{
      byId('feedback').textContent=(original?'原音高 ':'示范 ')+(i+1)+' / '+lesson.steps.length+' · '+(original?lesson.groups[i].notes.map(label).join(' + '):noteSequence()[i]);
      for(const [index,item] of [...byId('score').children].entries())item.classList.toggle('next',index===i);
      const notes=original?lesson.groups[i].notes:group.map(pos=>pos+base);
      for(const note of notes){
        if(pedal&&note===base)continue;
        const id='demo-'+i+'-'+note;
        play(id,note,lesson===lessons.sixteen && i%4===0?105:90,true);
        later(()=>release(id,true),duration*(i===lesson.steps.length-1?.95:.74));
      }
    },onset);
    onset+=duration;
  });
  later(stopDemo,onset+170);
}
const grid=byId('pad-grid');
for(const row of [3,2,1,0]){
  for(let col=0;col<4;col++){
    const pos=row*4+col, pad=document.createElement('button');
    pad.type='button';pad.className='pad'+(names[pos%12].includes('♯')?' sharp':'');
    pad.innerHTML='<small>PAD '+(pos+1)+'</small><kbd>'+keys[pos]+'</kbd><strong></strong><em></em>';
    pad.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;
      e.preventDefault();pad.focus({preventScroll:true});pad.setPointerCapture(e.pointerId);
      play('pointer-'+e.pointerId,base+pos,Math.round((e.pointerType==='pen' && e.pressure>0 ? e.pressure : .72)*126)+1);
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(event,e=>release('pointer-'+e.pointerId));
    pad.addEventListener('click',e=>{
      if(e.detail===0){const id='click-'+pos;play(id,base+pos);later(()=>release(id),250);}
    });
    pads.set(pos,pad);grid.append(pad);
  }
}
let white=0;
for(let pos=0;pos<16;pos++){
  const black=names[pos%12].includes('♯'), key=document.createElement('i');
  key.className=black?'ebony':'ivory';
  // The visible span ends on D sharp; reserve half a white-key slot at the right.
  key.style.left=((white-(black?.28:0))/9.3*100)+'%';
  key.style.width=((black?.55:1)/9.3*100)+'%';
  if(!black)white++;
  byId('piano-strip').append(key);ivories.set(pos,key);
}
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.isComposing||e.target.matches('input,select,textarea,[contenteditable=true]'))return;
  const pos=keys.indexOf(e.key.toUpperCase());
  if(pos<0)return;
  e.preventDefault();play('key-'+e.code,base+pos);
});
document.addEventListener('keyup',e=>release('key-'+e.code));
byId('demo').onclick=()=>demo();
byId('song-original').onclick=()=>demo(true);byId('restart').onclick=reset;byId('exercise').onchange=reset;
byId('oct-up').onclick=()=>updateRange((base-60)/12+1);byId('oct-down').onclick=()=>updateRange((base-60)/12-1);
byId('oct-reset').onclick=()=>updateRange(0);
function disconnectMidi(message) {
  midiEpoch++;
  if(midiAccess)midiAccess.onstatechange=null;
  if(midiInput){midiInput.onmidimessage=null;midiInput.close().catch(()=>{});}
  midiAccess=null;midiInput=null;
  for(const id of [...active.keys()])if(id.startsWith('midi/'))release(id,true);
  byId('connect').textContent='使用 USB 真机';
  if(message)byId('midi-msg').textContent=message;
}
byId('connect').onclick=async()=>{
  if(midiInput||midiAccess){disconnectMidi('已断开本页输入，可直接返回 Live。');return;}
  if(!navigator.requestMIDIAccess){byId('midi-msg').textContent='此浏览器没有开放 MIDI 输入。可用 Chrome / Edge 打开，或用屏幕垫继续。';return;}
  readyAudio();const current=++midiEpoch;
  byId('midi-msg').textContent='正在请求 MIDI 输入权限…';
  try {
    const access=await navigator.requestMIDIAccess({sysex:false});
    if(current!==midiEpoch)return;
    const input=[...access.inputs.values()].find(port=>port.state==='connected'&&/tempo\s*pad\s*c16/i.test(port.name||'')&&!/\b(bt|mk\s*2)\b/i.test(port.name||''));
    if(!input){disconnectMidi('找不到有线 C16。确认 USB 数据线和电源后再点连接。');return;}
    midiAccess=access;midiInput=input;
    input.onmidimessage=e=>{
      const [status,note,velocity]=e.data;
      const cmd=status>>4,id='midi/'+(status&15)+'/'+note;
      if(cmd===9&&velocity>0)play(id,note,velocity);
      if(cmd===8||(cmd===9&&velocity===0))release(id);
      if(cmd===11 && [120,123].includes(note)){
        for(const sounding of [...active.keys()])if(sounding.startsWith('midi/'+(status&15)+'/'))release(sounding);
      }
    };
    access.onstatechange=()=>{if(input.state==='disconnected')disconnectMidi('C16 连接已断开；重新插入后可再次连接。');};
    byId('connect').textContent='断开真机';
    byId('midi-msg').textContent='已连接 '+input.name+'。现在轻敲真机，网页按收到的原始音高与力度发声。';
  }catch{if(current===midiEpoch)disconnectMidi('未能获得 MIDI 输入。可在浏览器允许 MIDI 后重试，或用屏幕琴垫。');}
};
function quiet(){stopDemo();stopNotes();if(lesson===lessons.sixteen && step>0 && step<16)reset();}
window.addEventListener('blur',quiet);
function leave(){quiet();disconnectMidi('本页已暂停真机输入，再次练习时点「使用 USB 真机」。');}
window.addEventListener('pagehide',leave);
document.addEventListener('visibilitychange',()=>{if(document.hidden)leave();});
updateRange(0);
