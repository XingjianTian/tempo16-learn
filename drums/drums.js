'use strict';
(() => {
  const $ = selector => document.querySelector(selector);
  const voices = [
    ['底鼓','Kick','A','低沉的“咚”。留意起音后音高向下滑，常用来标出重拍。'],
    ['军鼓','Snare','S','有鼓皮的“啪”，后面拖着短短的响弦声。试着把它放在第 2、4 拍。'],
    ['闭镲','Closed hi-hat','D','两片镲合拢，短而亮的“嗒”。连续八分音符能让拍子清楚。'],
    ['开镲','Open hi-hat','F','两片镲分开，尾巴变长。点开镲后立刻点闭镲，听余音被收住。'],
    ['拍手','Clap','G','几个很近的噪声脉冲挤成“啪”。跟军鼓轮流点，比较起音的宽窄。'],
    ['嗵鼓','Tom','H','有明显音高的“咚嗯”。适合在句尾连打，引出下一小节。']
  ];
  const notes = {
    acoustic:'原声感 · 比较军鼓的响弦尾巴和嗵鼓的音高，再听闭镲如何收住开镲。',
    eight:'808 风格 · 对比底鼓绵长、下滑的低音，和拍手一簇簇的尖锐起音。',
    nine:'909 风格 · 底鼓起音更硬，镲声更亮。将它用于同一段四踩节奏，再跟 808 比。'
  };
  const patterns = {
    backbeat:{desc:'基础反拍 · 底鼓在 1、3，军鼓在 2、4。闭镲打八分音符，落在“和”的那四击较轻。',rows:[[1,9],[5,13],[1,-3,5,-7,9,-11,13,-15]]},
    house:{desc:'四踩 · 底鼓在 1、2、3、4 都响。拍手放 2、4，开镲打在每一拍后的“和”，听强拍与反拍怎样交替。',rows:[[1,5,9,13],[],[],[3,7,11,15],[5,13]]},
    half:{desc:'半拍感 · 保持相同 BPM，把主要军鼓放到第 3 拍（第 9 格）。闭镲仍在走八分音符，重心却慢了下来。',rows:[[1,7,12],[9],[1,-3,5,-7,9,-11,13,-15]]},
    fill:{desc:'句尾加花 · 前三拍保持基础骨架；第 4 拍依次敲军鼓、轻军鼓、嗵鼓、嗵鼓。数着“4 e & a”回到 1。',rows:[[1,9],[5,13,-14],[1,-3,5,-7,9,-11],[],[],[15,16]]}
  };
  const subdivisions = ['','e','&','a'];
  const empty = () => voices.map(() => Array(16).fill(0));
  const count = step => String(1 + Math.floor(step / 4)) + (subdivisions[step % 4] ? ' ' + subdivisions[step % 4] : '');
  const canonical = () => {
    const m = empty();
    patterns[$('#pattern').value].rows.forEach((steps,row) =>
      steps.forEach(s => { m[row][Math.abs(s) - 1] = s > 0 ? 1 : 2; }));
    return m;
  };
  const announce = message => { $('#grid-status').textContent = message; };
  let kit = 'acoustic', score = canonical();
  const sampleRate = 24000, length = .75, tau = 2 * Math.PI;
  const samples = new Map();
  function makeSample(row, kind) {
    const cacheKey = kind + row;
    if (samples.has(cacheKey)) return samples.get(cacheKey);
    const result = new Float32Array(sampleRate * length);
    let seed = 311, slowNoise = 0, lastNoise = 0;
    const acoustic = kind === 'acoustic', eight = kind === 'eight';
    for (let i = 0; i < result.length; i++) {
      const t = i / sampleRate;
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      const white = seed / 2147483648 - 1;
      slowNoise += .28 * (white - slowNoise);
      const high = white - lastNoise;
      lastNoise = white;
      const envelope = decay => Math.exp(-t / decay);
      const drop = (base, bend, fall) => Math.sin(tau * (base * t + bend * fall * (1 - envelope(fall))));
      let value;
      if (row === 0) {
        value = .82 * drop(eight ? 46 : acoustic ? 56 : 52,eight ? 100 : 155,.024) *
          envelope(eight ? .205 : acoustic ? .087 : .109) + (eight ? .08 : acoustic ? .33 : .47) * high * envelope(.011);
      } else if (row === 1) {
        value = .53 * drop(acoustic ? 184 : eight ? 166 : 193,56,.018) * envelope(.051) +
          (eight ? .75 : 1.05) * (white - .75 * slowNoise) * envelope(acoustic ? .063 : eight ? .076 : .052);
      } else if (row === 2 || row === 3) {
        const ring = Math.sign(Math.sin(tau * 2495 * t)) * Math.sign(Math.sin(tau * 3427 * t));
        const decay = row === 2 ? (eight ? .028 : .019) : (eight ? .13 : acoustic ? .16 : .19);
        value = ((eight ? .51 : .76) * high + (eight ? .42 : .1) * ring) * envelope(decay);
      } else if (row === 4) {
        let pulse = .44 * envelope(.08);
        for (const onset of [0,.012,.026]) if (t >= onset) pulse += Math.exp(-(t - onset) / .0045);
        value = (white - slowNoise) * pulse * (eight ? .76 : .86);
      } else {
        value = (drop(eight ? 112 : 130,55,.04) + .23 * drop(205,67,.037)) *
          envelope(acoustic ? .103 : .15) + .18 * high * envelope(.009);
      }
      result[i] = Math.tanh(value) * Math.min(1,t / .0015) * Math.min(1,(length - t) / .022);
    }
    samples.set(cacheKey,result);
    return result;
  }

  let audio, master, openHat;
  const buffers = new Map(), sources = new Set();
  let audioEpoch = 0;
  async function unlock() {
    const epoch = audioEpoch;
    try {
      if (!audio) {
        audio = new (window.AudioContext || window.webkitAudioContext)();
        master = audio.createGain();
        master.gain.value = .35;
        master.connect(audio.destination);
      }
      if (audio.state !== 'running') await audio.resume();
      return epoch === audioEpoch && audio.state === 'running' && !document.hidden;
    } catch {
      announce('当前浏览器无法播放声音。可以继续编辑格子，或在桌面浏览器中打开本页试听。');
      $('#sound-status').textContent = '当前浏览器无法播放声音。';
      return false;
    }
  }
  function hit(row, level, time = audio.currentTime, strength = 1) {
    if ((row === 2 || row === 3) && openHat) {
      try { openHat.stop(time + .012); } catch {}
      openHat = null;
    }
    const key = kit + row;
    if (!buffers.has(key)) {
      const sample = makeSample(row,kit);
      const buffer = audio.createBuffer(1,sample.length,sampleRate);
      buffer.copyToChannel(sample,0);
      buffers.set(key,buffer);
    }
    const source = audio.createBufferSource(), gain = audio.createGain();
    source.buffer = buffers.get(key);
    gain.gain.value = (level === 2 ? .32 : .86) * ([.85,.72,.37,.37,.65,.75][row]) * strength;
    source.connect(gain).connect(master);
    source.onended = () => { sources.delete(source); if (openHat === source) openHat = null; source.disconnect(); gain.disconnect(); };
    sources.add(source);
    if (row === 3) openHat = source;
    source.start(time);
    return source;
  }
  function drawSound(canvas, sample) {
    const ctx = canvas.getContext('2d');
    const {width:w,height:h} = canvas;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle = '#a2a5bc';
    ctx.fillRect(0,h / 2,w,1);
    ctx.fillStyle = '#233bd6';
    for (let x = 0; x < w; x++) {
      let peak = 0;
      const end = Math.floor((x + 1) * sample.length / w);
      for (let i = Math.floor(x * sample.length / w); i < end; i++) peak = Math.max(peak,Math.abs(sample[i]));
      const bar = peak * h * .48;
      if (bar >= .35) ctx.fillRect(x,h / 2 - bar,1,2 * bar);
    }
  }
  const cards = voices.map(([name,en,key,desc],row) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'sound-card';
    button.setAttribute('aria-keyshortcuts',key);
    button.setAttribute('aria-label','试听' + name + '，快捷键 ' + key);
    button.innerHTML = '<span class="card-top"><strong>' + name + '</strong><kbd>' + key +
      '</kbd></span><span class="en">' + en + '</span><canvas width="400" height="70" aria-hidden="true"></canvas><span class="desc">' + desc + '</span>';
    button.addEventListener('click',() => audition(row));
    $('#sound-cards').append(button);
    return button;
  });
  function showKit() {
    $('#kit-note').textContent = notes[kit];
    cards.forEach((card,row) => drawSound(card.querySelector('canvas'),makeSample(row,kit)));
  }
  document.querySelectorAll('[name="kit"]').forEach(radio => radio.addEventListener('change',() => { kit = radio.value; showKit(); }));
  let mystery = -1;
  $('#mystery').addEventListener('click',async () => {
    if (!(await unlock())) return;
    if (mystery < 0) mystery = Math.floor(Math.random() * voices.length);
    hit(mystery,1);
    $('#ear-feedback').textContent = '听到了哪一种？敲实体垫、点卡片或按对应字母。';
    $('#mystery').textContent = '再听题目';
  });
  const physicalSources = new Set();
  function mutePhysical() {
    physicalSources.forEach(source => { try { source.stop(); } catch {} });
    physicalSources.clear();
  }
  $('#midi-quiet').addEventListener('change',() => { if ($('#midi-quiet').checked) mutePhysical(); });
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
  async function audition(row, physical = null) {
    const volume = practiceVolumeGain();
    if (physical) {
      if (!$('#midi-quiet').checked && audio?.state === 'running') {
        const source = hit(row,1,audio.currentTime,volume * (.16 + .84 * physical.velocity / 127));
        physicalSources.add(source);
        source.addEventListener('ended',() => physicalSources.delete(source),{once:true});
      }
    } else {
      if (!(await unlock())) return;
      hit(row,1,audio.currentTime,volume);
    }
    if (mystery >= 0) {
      if (mystery === row) {
        $('#ear-feedback').textContent = '答对了，是' + voices[row][0] + '。换一题继续听。';
        mystery = -1;
        $('#mystery').textContent = '听下一题';
      } else {
        $('#ear-feedback').textContent = '刚点的是' + voices[row][0] + '。再听题目，比较起音和尾音。';
      }
    }
    cards.forEach((card,i) => card.classList.toggle('hit',i === row));
    $('#sound-status').textContent = (physical ? '实体垫选中' : '刚刚播放') + voices[row][0] + '。';
  }
  document.addEventListener('keydown',event => {
    if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest?.('input,select,textarea,[contenteditable=true]')) return;
    const row = voices.findIndex(voice => voice[2] === event.key.toUpperCase());
    if (row >= 0) { event.preventDefault(); audition(row); }
  });

  const midiButton = $('#midi-connect'), midiStatus = $('#midi-status'), midiNote = $('#midi-note');
  const drumNotes = [36,38,42,46,39,45];
  let midiActive = false, midiGeneration = 0, midiPort, midiAccess;
  function detachMidi(message) {
    midiActive = false; midiGeneration++; mutePhysical();
    if (midiAccess) midiAccess.onstatechange = null;
    if (midiPort) {
      midiPort.onmidimessage = null;
      midiPort.close().catch(() => {});
    }
    midiPort = midiAccess = null;
    midiButton.textContent = '接入实体 C16';
    midiNote.textContent = '音符 —　力度 —';
    midiStatus.textContent = message;
  }
  function handleMidi(event) {
    if (!midiActive || document.hidden || !event.isTrusted || event.target !== midiPort) return;
    const [status,note,velocity] = event.data;
    if ((status & 0xf0) !== 0x90 || !velocity) return;
    const rackNote = note >= 60 && note < 76 ? note - 24 : note;
    const row = drumNotes.indexOf(rackNote);
    midiNote.textContent = '音符 ' + note + '　力度 ' + velocity + (row < 0 ? '　·　这格没有分配练习音色，请按上表选垫。' : '　·　' + voices[row][0]);
    if (row >= 0) audition(row,{velocity});
  }
  midiButton.addEventListener('click',async () => {
    if (midiActive) { detachMidi('实体输入已断开，仍可点卡片练习。'); return; }
    if (!navigator.requestMIDIAccess) {
      detachMidi('当前环境无法读取 MIDI。试用桌面 Chrome 正常窗口打开本页，或点卡片、按字母练习。'); return;
    }
    midiActive = true; const generation = ++midiGeneration;
    midiButton.textContent = '断开实体 C16';
    midiStatus.textContent = '请在浏览器提示中允许 MIDI 输入。';
    const readyAudio = unlock();
    try {
      const access = await navigator.requestMIDIAccess({sysex:false});
      if (generation !== midiGeneration) return;
      midiAccess = access;
      const port = [...access.inputs.values()].find(p => {
        const name = (p.name || '').replace(/[_-]/g,' ');
        return p.state === 'connected' && /tempo\s*pad\s*c\s*16\b/i.test(name) &&
          !/bluetooth|\bble\b|\bbt\b|mk\s*(?:2|ii)\b/i.test(name);
      });
      if (!port) { detachMidi('没有找到有线 C16。检查 USB、电源和系统输入设备后重试；也可用电脑键练习。'); return; }
      midiPort = port;
      await port.open();
      if (generation !== midiGeneration) {
        if (midiPort !== port) port.close().catch(() => {});
        return;
      }
      if (port.state !== 'connected') { detachMidi('C16 已断开。重新接线后点接入按钮。'); return; }
      port.onmidimessage = handleMidi;
      access.onstatechange = () => {
        if (midiPort?.state === 'disconnected') detachMidi('C16 已断开。重新接线后点接入按钮。');
      };
      midiStatus.textContent = '已接入 ' + port.name + '。轻重各敲一次 PAD 1，比较力度读数。';
      if (!(await readyAudio) && generation === midiGeneration) midiStatus.textContent += ' 浏览器声音受限，仍可查看音符和力度。';
    } catch (error) {
      if (generation !== midiGeneration) return;
      detachMidi(['NotAllowedError','SecurityError'].includes(error.name)
        ? '浏览器未允许 MIDI 输入。允许后重试，或用正常窗口打开；电脑键和卡片仍可练习。'
        : '浏览器没能打开 C16。请关闭可能占用输入的软件再试，或用电脑键练习。');
    }
  });

  const cells = empty(), headers = [];
  const marks = ['+','●','·'], levels = ['空','正常击','轻击'];
  function paintCell(row,step) {
    const cell = cells[row][step], value = score[row][step];
    cell.textContent = marks[value];
    cell.classList.toggle('normal',value === 1); cell.classList.toggle('ghost',value === 2);
    cell.setAttribute('aria-label',voices[row][0] + '，第 ' + (step + 1) + ' 格，' + count(step) + '，' + levels[value]);
  }
  for (let half = 0; half < 2; half++) {
    const block = document.createElement('div');
    block.className = 'half-grid';
    block.append(document.createElement('span'));
    for (let i = 0; i < 8; i++) {
      const step = half * 8 + i, label = document.createElement('span');
      label.className = 'count'; label.textContent = subdivisions[step % 4] || String(step / 4 + 1);
      label.title = '第 ' + (step + 1) + ' 格';
      headers[step] = label; block.append(label);
    }
    voices.forEach((voice,row) => {
      const label = document.createElement('span');
      label.className = 'row-name'; label.textContent = voice[0]; block.append(label);
      for (let i = 0; i < 8; i++) {
        const step = half * 8 + i, button = document.createElement('button');
        button.className = 'step'; button.type = 'button';
        if (step % 4 === 0) button.dataset.beatStart = '';
        cells[row][step] = button;
        paintCell(row,step);
        button.addEventListener('click',async () => {
          score[row][step] = (score[row][step] + 1) % 3;
          paintCell(row,step);
          const level = score[row][step];
          if (level && !mode && await unlock()) hit(row,level);
        });
        block.append(button);
      }
    });
    $('#matrix').append(block);
  }
  const paintScore = () => cells.forEach((line,row) => line.forEach((_,step) => paintCell(row,step)));
  const patternNote = () => { $('#pattern-note').textContent = patterns[$('#pattern').value].desc; };
  let mode = '', timer, pendingPaint = [], index = 0, nextTime, epoch = 0;
  function cursor(step) {
    headers.forEach((h,i) => h.classList.toggle('playing',i === step));
    cells.forEach(line => line.forEach((button,i) => button.classList.toggle('playing',i === step)));
  }
  function stop() {
    epoch++; mode = '';
    clearTimeout(timer);
    pendingPaint.forEach(entry => clearTimeout(entry.id)); pendingPaint = [];
    sources.forEach(source => { try { source.stop(); } catch {} });
    cursor(-1);
    $('#loop').textContent = '播放我的循环'; $('#reference').textContent = '听一遍范例';
    $('#reference').classList.remove('active');
  }
  async function play(which) {
    if (mode === which) { stop(); announce('已停止。'); return; }
    stop();
    const generation = epoch;
    if (!(await unlock()) || generation !== epoch) return;
    mode = which; index = 0; nextTime = audio.currentTime + .035;
    const target = canonical();
    $('#loop').textContent = which === 'loop' ? '停止循环' : '播放我的循环';
    $('#reference').textContent = which === 'reference' ? '停止范例' : '听一遍范例';
    $('#reference').classList.toggle('active',which === 'reference');
    announce(which === 'reference' ? '正在播放一小节范例，你的格子保持原样。' : '正在循环播放你的格子，可以边听边改。');
    function schedule() {
      if (epoch !== generation || document.hidden) return;
      while (nextTime < audio.currentTime + .08) {
        const step = index % 16;
        if (index === 16 && mode === 'reference') {
          timer = setTimeout(() => { stop(); announce('范例播放完了。可以自己摆格子，再核对。'); },Math.max(0,(nextTime - audio.currentTime) * 1000));
          return;
        }
        const current = mode === 'reference' ? target : score;
        current.forEach((line,row) => { if (line[step]) hit(row,line[step],nextTime); });
        pendingPaint = pendingPaint.filter(entry => !entry.done);
        const repaint = {done:false,id:0};
        repaint.id = setTimeout(() => { if (epoch === generation) cursor(step); repaint.done = true; },Math.max(0,(nextTime - audio.currentTime) * 1000));
        pendingPaint.push(repaint);
        index++; nextTime += 60 / Number($('#tempo').value) / 4;
      }
      timer = setTimeout(schedule,25);
    }
    schedule();
  }
  $('#loop').addEventListener('click',() => play('loop'));
  $('#reference').addEventListener('click',() => play('reference'));
  $('#tempo').addEventListener('input',() => { $('#bpm').value = $('#tempo').value + ' BPM'; });
  function load(target, message) { stop(); score = target; paintScore(); patternNote(); announce(message); }
  $('#pattern').addEventListener('change',() => load(canonical(),'已载入所选范例。可以试听，再清空挑战。'));
  $('#challenge').addEventListener('click',() => load(empty(),'空白谱已就绪。可随时听范例，先还原底鼓和军鼓。'));
  $('#restore').addEventListener('click',() => load(canonical(),'已恢复当前范例。'));
  $('#check').addEventListener('click',() => {
    const ref = canonical();
    let differences = 0, first = '';
    ref.forEach((line,row) => line.forEach((level,step) => {
      if (level === score[row][step]) return;
      differences++;
      if (!first) first = voices[row][0] + '第 ' + (step + 1) + ' 格（' + count(step) + '）应为' + levels[level] + '。';
    }));
    announce(differences ? '还有 ' + differences + ' 格和范例不同。先改' + first : '全部格子和强弱都一致。保持这套节奏，去实体垫上打四小节。');
  });
  function silence() {
    if (midiActive) detachMidi('实体输入已暂停。回到本页后点“接入实体 C16”。');
    audioEpoch++; stop();
    if (audio?.state === 'running') audio.suspend().catch(() => {});
  }
  document.addEventListener('visibilitychange',() => { if (document.hidden) silence(); });
  window.addEventListener('pagehide',silence);
  showKit(); patternNote();
})();
