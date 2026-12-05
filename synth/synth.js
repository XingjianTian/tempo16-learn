'use strict';
const byId = id => document.getElementById(id);
const initial = {wave:'sawtooth', cutoff:3200, resonance:1, attack:0.02, decay:0.3, sustain:65, release:0.18, target:'filter', rate:1, depth:0, note:60};
const presets = {
  init:initial,
  pluck:{...initial, cutoff:3100, resonance:3, attack:0.01, decay:0.25, sustain:5, release:0.12},
  pad:{...initial, cutoff:1700, resonance:3, attack:0.85, decay:0.65, sustain:74, release:1.1, rate:0.5, depth:16},
  bass:{...initial, cutoff:620, resonance:4, attack:0.01, decay:0.19, sustain:55, release:0.10, note:45},
  lead:{...initial, wave:'square', cutoff:2400, resonance:2, attack:0.03, decay:0.18, sustain:70, release:0.18, target:'pitch', rate:5, depth:20, note:67}
};
let patch = {...initial};
const controls = [
  ['filter-controls','cutoff','截止频率 · Cutoff',60,9000,10],
  ['filter-controls','resonance','共振 · Resonance',0,12,0.1],
  ['env-controls','attack','起音 · A',0.01,2,0.01],
  ['env-controls','decay','衰减 · D',0.01,2,0.01],
  ['env-controls','sustain','持续音量 · S',0,100,1],
  ['env-controls','release','释音 · R',0.01,3,0.01],
  ['lfo-controls','rate','速度 · Rate',0.1,10,0.1],
  ['lfo-controls','depth','深度 · Depth',0,100,1]
];
const outputValue = (key,value) => {
  if (key === 'cutoff' || key === 'rate') return value + ' Hz';
  if (key === 'resonance') return value + ' dB';
  if (key === 'sustain') return value + '%';
  if (key === 'depth') return patch.target === 'pitch' ? Math.round(value * 0.6) + ' 音分' : (value * 0.02).toFixed(2) + ' 八度';
  return value.toFixed(2) + ' s';
};
for (const [group,key,label,min,max,step] of controls) {
  const row = document.createElement('div');
  row.className = 'ctrl';
  row.innerHTML = '<label for="'+key+'">'+label+'</label><output id="'+key+'-value" for="'+key+'"></output><input aria-label="'+label+'" type="range" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'">';
  byId(group).append(row);
  byId(key).addEventListener('input',event => {
    patch[key] = Number(event.target.value);
    displayPatch();
    refreshVoices();
  });
}
for (const key of ['wave','target']) byId(key).addEventListener('change',event => {
  patch[key] = event.target.value;
  displayPatch();
  refreshVoices();
});
function displayPatch() {
  byId('wave').value = patch.wave;
  byId('target').value = patch.target;
  for (const [,key] of controls) {
    byId(key).value = patch[key];
    byId(key+'-value').value = outputValue(key,patch[key]);
    byId(key).setAttribute('aria-valuetext',outputValue(key,patch[key]));
  }
  const {attack,decay,sustain,release} = patch;
  const scale = 245/(attack + decay + release + 0.75);
  const peak = 16 + attack*scale;
  const sustained = peak + 10 + decay*scale;
  const released = sustained + 18 + 0.75*scale;
  const end = released + 10 + release*scale;
  const y = 76 - 64*sustain/100;
  const line = 'M8 76 L'+peak+' 12 L'+sustained+' '+y+' L'+released+' '+y+' L'+end+' 76';
  byId('env-stroke').setAttribute('d',line);
  byId('env-fill').setAttribute('d',line+' Z');
  byId('release-line').setAttribute('d','M'+released+' 6V78');
}
function loadPreset(key) {
  stopAll();
  patch = {...presets[key]};
  byId('preset').value = key;
  displayPatch();
  byId('audio-status').textContent = '已载入'+byId('preset').selectedOptions[0].textContent+'。点试听或保持一个音。';
}
byId('preset').addEventListener('change',event => loadPreset(event.target.value));
document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click',() => {
  loadPreset(button.dataset.preset);
  byId('workbench').scrollIntoView();
  byId('phrase').focus({preventScroll:true});
}));
const scope = byId('scope');
const pen = scope.getContext('2d');
let audio, master, analyser;
let audition = 0, held = null, frame = 0;
const voices = new Set();
const midiNotes = new Map();
let beatOscillator = null;
let midiAccess = null, midiInput = null;
const timers = new Set();
const samples = new Uint8Array(1024);
function paintScope() {
  const w=scope.width, h=scope.height;
  pen.clearRect(0,0,w,h);
  pen.strokeStyle='#ffffff36'; pen.lineWidth=1; pen.beginPath();
  for (let x=0; x<=w; x+=40) {pen.moveTo(x,0);pen.lineTo(x,h);}
  for (let y=0; y<=h; y+=40) {pen.moveTo(0,y);pen.lineTo(w,y);}
  pen.stroke();
  pen.strokeStyle='#f6fafc'; pen.lineWidth=3; pen.beginPath();
  if (voices.size && analyser) {
    analyser.getByteTimeDomainData(samples);
    for (let i=0;i<samples.length;i++) {
      const y=Math.max(3,Math.min(h-3,h/2+(samples[i]-128)*2.8));
      if (i) pen.lineTo(i*w/(samples.length-1),y); else pen.moveTo(0,y);
    }
  } else {pen.moveTo(0,h/2);pen.lineTo(w,h/2);}
  pen.stroke();
  frame=voices.size && !document.hidden ? requestAnimationFrame(paintScope) : 0;
}
function later(fn,ms) {
  const id=setTimeout(()=>{timers.delete(id);fn();},ms);
  timers.add(id);
}
async function ensureAudio(ticket) {
  try {
    if (!audio) {
      const Context=window.AudioContext || window.webkitAudioContext;
      if (!Context) throw new Error('Web Audio unavailable');
      audio=new Context();
      master=audio.createGain();
      master.gain.value=0.17;
      const limiter=audio.createDynamicsCompressor();
      limiter.threshold.value=-18;
      limiter.ratio.value=8;
      analyser=audio.createAnalyser();
      analyser.fftSize=samples.length;
      master.connect(limiter).connect(analyser); WebVolume.connect(analyser);
    }
    if (audio.state !== 'running') await audio.resume();
    return ticket === audition && !document.hidden;
  } catch {
    byId('audio-status').textContent='浏览器未能开启音频。请用 Safari、Chrome 或 Edge 打开本页，再点一次试听。';
    return false;
  }
}
function setTimbre(voice,p) {
  const t=audio.currentTime;
  voice.osc.type=p.wave;
  voice.filter.frequency.setTargetAtTime(p.cutoff,t,0.015);
  voice.filter.Q.setTargetAtTime(p.resonance,t,0.015);
  voice.lfo.frequency.setTargetAtTime(p.rate,t,0.015);
  voice.filterDepth.gain.setTargetAtTime(p.target==='filter' ? p.depth*24 : 0,t,0.015);
  voice.pitchDepth.gain.setTargetAtTime(p.target==='pitch' ? p.depth*0.6 : 0,t,0.015);
}
function refreshVoices() {
  for (const voice of voices) if (voice.editable) setTimbre(voice,patch);
}
function startVoice(note,p,editable,velocity=127) {
  const t=audio.currentTime;
  const voice={osc:audio.createOscillator(), filter:audio.createBiquadFilter(), amp:audio.createGain(),
    lfo:audio.createOscillator(), filterDepth:audio.createGain(), pitchDepth:audio.createGain(),
    start:t, envelope:{...p}, level:velocity/127, editable, released:false};
  const {osc,filter,amp,lfo,filterDepth,pitchDepth}=voice;
  osc.frequency.value=440*2**((note-69)/12);
  filter.type='lowpass';
  filter.frequency.value=p.cutoff;
  filter.Q.value=p.resonance;
  filterDepth.gain.value=0;
  pitchDepth.gain.value=0;
  setTimbre(voice,p);
  osc.connect(filter).connect(amp).connect(master);
  lfo.connect(filterDepth).connect(filter.detune);
  lfo.connect(pitchDepth).connect(osc.detune);
  amp.gain.setValueAtTime(0,t);
  amp.gain.linearRampToValueAtTime(voice.level,t+p.attack);
  amp.gain.linearRampToValueAtTime(voice.level*p.sustain/100,t+p.attack+p.decay);
  osc.onended=() => {
    for (const node of [osc,filter,amp,lfo,filterDepth,pitchDepth]) node.disconnect();
    voices.delete(voice);
    if (!voices.size) byId('scope-state').textContent='待机';
  };
  voices.add(voice);
  osc.start(); lfo.start();
  byId('scope-state').textContent='发声中';
  if (!frame) paintScope();
  return voice;
}
function noteOff(voice) {
  if (!voice || voice.released) return;
  voice.released=true;
  const p=voice.envelope, now=audio.currentTime, age=now-voice.start;
  let level=p.sustain/100;
  if (age<p.attack) level=age/p.attack;
  else if (age<p.attack+p.decay) level=1-(1-level)*(age-p.attack)/p.decay;
  const gain=voice.amp.gain;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(Math.max(0,level)*voice.level,now);
  gain.linearRampToValueAtTime(0,now+p.release);
  voice.osc.stop(now+p.release+0.01);
  voice.lfo.stop(now+p.release+0.01);
}
function stopAll() {
  audition++;
  for (const id of timers) clearTimeout(id);
  timers.clear();
  for (const voice of voices) {
    voice.released=true;
    voice.amp.gain.cancelScheduledValues(audio.currentTime);
    voice.amp.gain.value=0;
    voice.osc.stop(); voice.lfo.stop();
  }
  held=null;
  beatOscillator=null;
  byId('beat-play').textContent='▶ 试听拍频';
  byId('beat-play').setAttribute('aria-pressed','false');
  midiNotes.clear();
  byId('hold').textContent='保持一个音';
  byId('hold').setAttribute('aria-pressed','false');
  byId('scope-state').textContent='待机';
  byId('audio-status').textContent='已停止。';
}
async function playPhrase() {
  stopAll();
  const ticket=audition;
  if (!await ensureAudio(ticket)) return;
  byId('audio-status').textContent='正在试听四音。';
  const base=patch.note;
  [0,3,7,5].forEach((interval,index) => {
    const play=()=>{
      const voice=startVoice(base+interval,patch,true);
      later(()=>noteOff(voice),360);
    };
    if (index===0) play(); else later(play,index*520);
  });
  later(()=>{byId('audio-status').textContent='四音已弹完。可以换一个参数再比较。';},1920);
}
byId('phrase').addEventListener('click',playPhrase);
byId('hold').addEventListener('click',async () => {
  if (held) {
    noteOff(held); held=null;
    byId('hold').setAttribute('aria-pressed','false');
    byId('hold').textContent='保持一个音';
    byId('audio-status').textContent='已松键，听声音如何消失。';
    return;
  }
  stopAll();
  if (!await ensureAudio(audition)) return;
  held=startVoice(patch.note,patch,true);
  byId('hold').textContent='松开这个音';
  byId('hold').setAttribute('aria-pressed','true');
  byId('audio-status').textContent='正保持一个音，可实时调节波形、滤波和 LFO。';
});
byId('silence').addEventListener('click',stopAll);
document.addEventListener('visibilitychange',()=>{if(document.hidden) stopAll();});
window.addEventListener('pagehide',stopAll);
let slowSample;
const heard=new Set();
function newQuestion() {
  stopAll();
  slowSample=Math.random()<0.5 ? 'A' : 'B';
  heard.clear();
  byId('blind-feedback').textContent='先听 A 和 B，再选答案。';
}
for (const button of document.querySelectorAll('[data-sample]')) button.addEventListener('click',async () => {
  const name=button.dataset.sample;
  stopAll();
  if (!await ensureAudio(audition)) return;
  const sound={...initial,attack:name===slowSample ? 0.68 : 0.01,decay:0.14,sustain:86,release:0.16};
  const voice=startVoice(60,sound,false);
  heard.add(name);
  later(()=>noteOff(voice),1050);
  byId('blind-feedback').textContent='正在听 '+name+'。注意声音从安静到最响用了多久。';
  byId('audio-status').textContent='正在试听盲听样本 '+name+'。';
});
for (const button of document.querySelectorAll('[data-answer]')) button.addEventListener('click',() => {
  if (heard.size<2) {byId('blind-feedback').textContent='先把 A 和 B 各听一次，再比较开头。';return;}
  const correct=button.dataset.answer===slowSample;
  byId('blind-feedback').textContent=(correct?'听对了。':'再听一下开头。')+slowSample+' 用了 680 毫秒才到峰值，另一个只用了 10 毫秒。试着哼出两个不同的起音，再点「换题」。';
});
byId('shuffle').addEventListener('click',newQuestion);
function onMidiNote(event) {
  if (document.hidden || event.currentTarget !== midiInput || audio?.state !== 'running') return;
  const [status,note,velocity] = event.data;
  const type = status & 0xf0;
  if ((type !== 0x90 && type !== 0x80) || event.data.length !== 3) return;
  const channel = (status & 15) + 1;
  const key = channel*128 + note;
  const previous = midiNotes.get(key);
  if (previous) {noteOff(previous);midiNotes.delete(key);}
  const pressed = type === 0x90 && velocity > 0;
  if (pressed) midiNotes.set(key,startVoice(note,patch,true,velocity));
  const pitch = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][note%12];
  byId('midi-event').textContent = (pressed?'按下':'松开')+' · MIDI '+note+'（'+pitch+'） · '+(pressed?'力度 '+velocity+' · ':'')+'通道 '+channel;
}
function updateMidiPort() {
  if (!midiAccess) return;
  const input=[...midiAccess.inputs.values()].find(port => port.state === 'connected' && /(?:synido|tempo[ _-]*pad).*c[ _-]?16\b|^c[ _-]?16\b/i.test(port.name||'') && !/mk[ _-]?(?:2|ii)/i.test(port.name||''));
  if (midiInput && midiInput !== input) {
    midiInput.onmidimessage=null;
    stopAll();
    byId('midi-event').textContent='连接已断开，当前音符已停止。';
  }
  midiInput=input||null;
  if (midiInput) {
    midiInput.onmidimessage=onMidiNote;
    byId('midi-status').textContent='输入已连接 · '+midiInput.name;
  } else {
    byId('midi-status').textContent='正在等待 C16 输入。检查 USB 数据线和电源，或使用上方试听。';
  }
}
const midiButton=byId('midi-enable');
midiButton.addEventListener('click',async () => {
  if (midiAccess) {
    midiAccess.onstatechange=null;
    if (midiInput) {
      midiInput.onmidimessage=null;
      midiInput.close().catch(()=>{});
    }
    midiInput=null; midiAccess=null;
    stopAll();
    midiButton.textContent='用 C16 弹当前音色';
    midiButton.setAttribute('aria-pressed','false');
    byId('midi-status').textContent='实机输入已关闭，仍可使用上方试听。';
    byId('midi-event').textContent='等待读取音符';
    return;
  }
  if (!navigator.requestMIDIAccess) {
    byId('midi-status').textContent='当前浏览器未提供 Web MIDI。可继续用上方试听，或用桌面 Chrome / Edge 连接 C16。';
    return;
  }
  midiButton.disabled=true;
  byId('midi-status').textContent='请在浏览器的权限提示中允许使用 MIDI 设备。';
  try {
    const [ready,access]=await Promise.all([ensureAudio(audition),navigator.requestMIDIAccess({sysex:false})]);
    if (!ready) {byId('midi-status').textContent='请回到本页，再点一次启用实机。';return;}
    midiAccess=access;
    midiAccess.onstatechange=updateMidiPort;
    midiButton.textContent='关闭 C16 输入';
    midiButton.setAttribute('aria-pressed','true');
    updateMidiPort();
  } catch {
    byId('midi-status').textContent='没有获得 MIDI 输入权限。可以在浏览器站点权限中允许后重试，也可以用上方试听。';
  } finally {midiButton.disabled=false;}
});
const beatCents=byId('beat-cents');
function showBeat() {
  const cents=Number(beatCents.value);
  const frequency=440*2**(cents/1200);
  const difference=frequency-440;
  byId('beat-value').value='+'+cents+' 音分';
  byId('beat-result').textContent='440.00 Hz 与 '+frequency.toFixed(2)+' Hz，相差 '+difference.toFixed(2)+' Hz。'+(difference ? '每秒约 '+difference.toFixed(2)+' 次起伏。' : '音高相同，响度平稳。');
  const points=[];
  for (let i=0;i<=200;i++) {
    const time=4*i/200;
    const amplitude=Math.abs(Math.cos(Math.PI*difference*time));
    points.push((i?'L':'M')+(3+394*i/200).toFixed(2)+' '+(72-60*amplitude).toFixed(2));
  }
  byId('beat-path').setAttribute('d',points.join(' '));
  if (beatOscillator) beatOscillator.detune.setTargetAtTime(cents,audio.currentTime,0.015);
}
beatCents.addEventListener('input',showBeat);
byId('beat-play').addEventListener('click',async () => {
  const wasPlaying=Boolean(beatOscillator);
  stopAll();
  if (wasPlaying || !await ensureAudio(audition)) return;
  const p={...initial,wave:'sine',cutoff:9000,resonance:0,attack:0.02,decay:0.01,sustain:100,release:0.02};
  startVoice(69,p,false,60);
  beatOscillator=startVoice(69,p,false,60).osc;
  beatOscillator.detune.value=Number(beatCents.value);
  byId('beat-play').textContent='停止拍频';
  byId('beat-play').setAttribute('aria-pressed','true');
  later(stopAll,8000);
});
const imitationGoal={...initial,cutoff:1400,attack:0.01,decay:0.22,sustain:8,release:0.1};
for (const key of ['target-play','attempt-play']) byId(key).addEventListener('click',async () => {
  stopAll();
  if (!await ensureAudio(audition)) return;
  const voice=startVoice(57,key==='target-play' ? imitationGoal : patch,false);
  later(()=>noteOff(voice),1100);
});
showBeat();
displayPatch();
paintScope();
newQuestion();
byId('audio-status').textContent='音符和声音都在本页生成，无需连接 C16。';
