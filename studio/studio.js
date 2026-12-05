(() => {
  const instruments = ['钢琴', '鼓', '合成器'];
  const sections = ['引子', '主题 A', '变化', '收束'];
  const defaults = [[true,true,true,true], [false,true,true,false], [false,false,true,true]];
  const enabled = defaults.map(row => row.slice());
  const beat = 60 / 92;
  const chords = [[60,64,67],[60,64,67],[60,64,67],[57,60,64],[53,57,60],[55,59,62],[55,59,62],[60,64,67]];
  const play = document.querySelector('#play-score');
  const stop = document.querySelector('#stop-score');
  const position = document.querySelector('#position');
  const message = document.querySelector('#audio-msg');
  const headers = Array.from(document.querySelectorAll('#matrix thead th')).slice(1);
  let audio;
  let noise;
  let run = null;
  let launching = false;

  function updateCell(button, lane, section) {
    const on = enabled[lane][section];
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? '演奏' : '休止';
    if (run) run.buses[lane][section].gain.setTargetAtTime(on ? 1 : 0, audio.currentTime, 0.008);
  }

  const buttons = instruments.map((name, lane) => {
    const row = document.querySelector('#lanes').insertRow();
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = name;
    row.append(label);
    return sections.map((title, section) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', name + ' · ' + title);
      button.addEventListener('click', () => {
        enabled[lane][section] = !enabled[lane][section];
        updateCell(button, lane, section);
      });
      row.insertCell().append(button);
      updateCell(button, lane, section);
      return button;
    });
  });

  function stopScore(completed = false) {
    if (!run) return;
    window.clearInterval(run.timer);
    run.master.disconnect();
    run.sources.forEach(source => { try { source.stop(); } catch {} });
    run = null;
    stop.disabled = true;
    play.disabled = false;
    headers.forEach(header => header.classList.remove('now'));
    position.textContent = completed ? '八小节已播完' : '已停止';
    if (completed) message.textContent = '试听结束，可以换一个段落的配器再听。';
  }

  function sound(source, bus, at, length, level, attack = 0.004) {
    const volume = audio.createGain();
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(level, at + attack);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(volume).connect(bus);
    source.start(at);
    source.stop(at + length + 0.01);
    run.sources.push(source);
  }

  function tone(bus, at, number, kind, level, length, attack) {
    const oscillator = audio.createOscillator();
    oscillator.type = kind;
    oscillator.frequency.value = 440 * 2 ** ((number - 69) / 12);
    sound(oscillator, bus, at, length, level, attack);
  }

  function drum(bus, at, voice, accent) {
    if (voice === 'kick') {
      const oscillator = audio.createOscillator();
      oscillator.frequency.setValueAtTime(134, at);
      oscillator.frequency.exponentialRampToValueAtTime(44, at + 0.16);
      sound(oscillator, bus, at, 0.25, accent);
      return;
    }
    const source = audio.createBufferSource();
    source.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = voice === 'hat' ? 6500 : 1150;
    filter.connect(bus);
    sound(source, filter, at, voice === 'hat' ? 0.065 : 0.17, accent);
    if (voice === 'snare') tone(bus, at, 55, 'triangle', 0.13, 0.13);
  }

  function scoreBar(bar) {
    const section = Math.floor(bar / 2);
    const [piano, drums, synth] = run.buses.map(lane => lane[section]);
    const start = run.start + bar * 4 * beat;
    const notes = chords[bar];
    const attacks = bar === 7 ? [0] : [0, 2];
    attacks.forEach(b => notes.forEach((n, i) => {
      const at = start + b * beat + i * 0.016;
      tone(piano, at, n, 'triangle', 0.105, bar === 7 ? 1.65 : 0.94);
      tone(piano, at, n + 12, 'sine', 0.035, 0.25);
    }));
    const lastBeat = bar === 7 ? 1 : 4;
    for (let b = 0; b < lastBeat; b++) {
      drum(drums, start + beat * b, b % 2 ? 'snare' : 'kick', b % 2 ? 0.30 : 0.43);
      drum(drums, start + beat * b, 'hat', 0.17);
      if (bar !== 7) drum(drums, start + beat * (b + 0.5), 'hat', 0.12);
      if (bar === 5 && b >= 2) {
        drum(drums, start + beat * (b + 0.25), 'hat', 0.085);
        drum(drums, start + beat * (b + 0.75), 'hat', 0.085);
      }
    }
    tone(synth, start, notes[0] - 12, 'sawtooth', 0.055, beat * (bar === 7 ? 2.8 : 3.7), 0.13);
    tone(synth, start + 0.025, notes[0], 'sine', 0.075, beat * 2.65, 0.18);
  }

  async function startScore() {
    if (run || launching) return;
    launching = true;
    play.disabled = true;
    message.textContent = '';
    try {
      const AudioEngine = window.AudioContext || window.webkitAudioContext;
      if (!AudioEngine) throw Error('audio unavailable');
      if (!audio) {
        audio = new AudioEngine();
        noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.25), audio.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      await audio.resume();
      const master = audio.createGain();
      master.gain.value = 0.58;
      master.connect(audio.destination);
      const buses = enabled.map(row => row.map(on => {
        const gain = audio.createGain();
        gain.gain.value = on ? 1 : 0;
        gain.connect(master);
        return gain;
      }));
      run = {start: audio.currentTime + 0.08, master, buses, sources: [], timer: null};
      chords.forEach((_, bar) => scoreBar(bar));
      stop.disabled = false;
      function markBeat() {
        const current = Math.max(0, Math.floor((audio.currentTime - run.start) / beat));
        if (current >= 32) { stopScore(true); return; }
        const section = Math.floor(current / 8);
        headers.forEach((header, index) => header.classList.toggle('now', index === section));
        position.textContent = sections[section] + ' · 第 ' + (Math.floor(current / 4) + 1) + ' 小节 / 第 ' + (current % 4 + 1) + ' 拍';
      }
      markBeat();
      run.timer = window.setInterval(markBeat, 80);
    } catch {
      stopScore();
      play.disabled = false;
      message.textContent = '未能启动声音。请检查浏览器的声音权限，或用新版浏览器重新打开本页。';
    } finally {
      launching = false;
    }
  }

  play.addEventListener('click', startScore);
  stop.addEventListener('click', () => stopScore());
  window.addEventListener('pagehide', () => stopScore());
  document.querySelector('#restore-score').addEventListener('click', () => {
    buttons.forEach((row, lane) => row.forEach((button, section) => {
      enabled[lane][section] = defaults[lane][section];
      updateCell(button, lane, section);
    }));
    message.textContent = '已恢复示范的四段编排。';
  });
  document.querySelector('.rubric').addEventListener('change', () => {
    const count = document.querySelectorAll('.rubric input:checked').length;
    document.querySelector('#checked').textContent = (count === 4 ? '作品已完成。' : '') + '已核对 ' + count + ' / 4 项';
  });
})();
