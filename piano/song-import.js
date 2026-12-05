'use strict';

globalThis.SongImport = (() => {
  const chromatic = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const families = {
    '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8],
    sus2: [0, 2, 7], sus4: [0, 5, 7], '7': [0, 4, 7, 10],
    maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10]
  };
  const diatonic = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const pitch = (letter, accidental) =>
    (diatonic[letter.toUpperCase()] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0) + 12) % 12;

  function readChords(text) {
    const symbols = text.trim().replaceAll('♯', '#').replaceAll('♭', 'b').split(/[\s|,，]+/).filter(Boolean);
    if (!symbols.length) throw new Error('请输入和弦，例如 C | G | Am | F。');
    if (symbols.length > 256) throw new Error('一次最多练习 256 个和弦。');
    return symbols.map((symbol, index) => {
      const match = /^([A-Ga-g])([#b]?)(maj7|m7b5|m7|m|min|maj|dim|aug|sus2|sus4|7)?(?:\/([A-Ga-g])([#b]?))?$/.exec(symbol);
      if (!match) throw new Error('第 ' + (index + 1) + ' 个和弦「' + symbol + '」无法识别。');
      const root = pitch(match[1], match[2]);
      const quality = ({ maj: '', min: 'm' })[match[3]] ?? match[3] ?? '';
      const notes = families[quality].map(offset => 60 + root + offset);
      if (match[4]) {
        const bass = pitch(match[4], match[5]);
        const existing = notes.findIndex(note => note % 12 === bass);
        if (existing >= 0) notes.splice(existing, 1);
        notes.unshift(48 + bass);
      }
      return { notes, beat: index * 4, label: symbol };
    });
  }

  function chordHint(notes) {
    const classes = new Set(notes.map(note => note % 12));
    if (classes.size < 3 || classes.size > 4) return '';
    const candidates = [];
    for (const root of classes) {
      for (const [suffix, offsets] of Object.entries(families)) {
        if (offsets.length === classes.size && offsets.every(offset => classes.has((root + offset) % 12))) {
          candidates.push({ root, label: chromatic[root] + suffix });
        }
      }
    }
    return (candidates.find(chord => chord.root === notes[0] % 12) ?? candidates[0])?.label || '';
  }

  function suggestHarmony(tones, ticksPerBeat) {
    const barTicks = ticksPerBeat * 4;
    const bars = new Map();
    for (const { note, start, end } of tones) {
      for (let bar = Math.floor(start / barTicks); bar < 256 && bar * barTicks < end; bar++) {
        if (!bars.has(bar)) bars.set(bar, { weights: Array(12).fill(0), bass: 128 });
        const entry = bars.get(bar);
        entry.weights[note % 12] += Math.min(end, (bar + 1) * barTicks) - Math.max(start, bar * barTicks);
        if (start <= bar * barTicks + ticksPerBeat) entry.bass = Math.min(entry.bass, note);
      }
    }
    return [...bars].sort(([a], [b]) => a - b).map(([bar, { weights, bass }]) => {
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const options = chromatic.flatMap((note, root) => ['', 'm', 'dim'].map(quality => {
        const chord = families[quality].map(offset => (root + offset) % 12);
        const coverage = chord.reduce((sum, member) => sum + weights[member], 0) / total;
        const enough = chord.every(member => weights[member] >= Math.min(total * .09, ticksPerBeat * .35));
        return { label: note + quality, score: enough ? coverage + (bass % 12 === root ? .08 : 0) : 0 };
      })).sort((a, b) => b.score - a.score);
      const likely = options[0].score >= .68 && options[0].score - options[1].score >= .075;
      return { bar: bar + 1, startBeat: bar * 4, label: likely ? options[0].label : '' };
    });
  }

  function readMidi(buffer) {
    if (buffer.byteLength > 8 * 1024 * 1024) throw new Error('MIDI 文件上限为 8 MB。');
    const data = new DataView(buffer);
    let cursor = 0;
    let limit = data.byteLength;
    function requireBytes(count) {
      if (cursor + count > limit) throw new Error('MIDI 文件的数据不完整。');
    }
    function byte() { requireBytes(1); return data.getUint8(cursor++); }
    function short() { requireBytes(2); const value = data.getUint16(cursor); cursor += 2; return value; }
    function integer() { requireBytes(4); const value = data.getUint32(cursor); cursor += 4; return value; }
    function tag() { return String.fromCharCode(byte(), byte(), byte(), byte()); }
    function skip(count) { requireBytes(count); cursor += count; }
    function varint() {
      let number = 0;
      for (let index = 0; index < 4; index++) {
        const chunk = byte();
        number = (number << 7) | (chunk & 127);
        if (chunk < 128) return number;
      }
      throw new Error('MIDI 文件包含无效的事件长度。');
    }

    if (tag() !== 'MThd') throw new Error('请选择标准 MIDI 文件（.mid 或 .midi）。');
    const headerLength = integer();
    if (headerLength < 6) throw new Error('MIDI 文件头不完整。');
    const format = short(), count = short(), ticksPerBeat = short();
    if (format > 1 || !ticksPerBeat || ticksPerBeat & 0x8000) {
      throw new Error('支持使用每拍 tick 数的标准 MIDI 0/1 格式。');
    }
    skip(headerLength - 6);

    let firstTempo = { tick: 0, micros: 500000 };
    const tracks = [];
    let hasTempo = false;
    let fourFour = true;
    let noteCount = 0;
    for (let index = 0; index < count; index++) {
      if (tag() !== 'MTrk') throw new Error('MIDI 文件缺少标准轨道。');
      const length = integer();
      requireBytes(length);
      limit = cursor + length;
      const byTick = new Map();
      const active = new Map(), tones = [];
      let name = '', tick = 0, running = 0;
      while (cursor < limit) {
        tick += varint();
        let status = byte();
        if (status < 128) {
          if (!running) throw new Error('轨道包含无效的 MIDI 事件。');
          cursor--;
          status = running;
        }
        if (status === 255) {
          running = 0;
          const kind = byte(), size = varint();
          requireBytes(size);
          if (kind === 3 && !name) {
            name = new TextDecoder().decode(new Uint8Array(buffer, cursor, Math.min(size, 160))).trim();
          }
          if (kind === 81 && size === 3) {
            const micros = (data.getUint8(cursor) << 16) | data.getUint16(cursor + 1);
            if (micros && (!hasTempo || tick < firstTempo.tick)) {
              firstTempo = { tick, micros };
              hasTempo = true;
            }
          }
          if (kind === 88 && size >= 2 && (data.getUint8(cursor) !== 4 || data.getUint8(cursor + 1) !== 2)) fourFour = false;
          skip(size);
          if (kind === 47) break;
        } else if (status === 240 || status === 247) {
          running = 0;
          skip(varint());
        } else if (status < 240) {
          running = status;
          const type = status >> 4;
          const note = byte();
          const velocity = type === 12 || type === 13 ? 0 : byte();
          if (note > 127 || velocity > 127) throw new Error('MIDI 事件的音符或力度无效。');
          const startNote = type === 9 && velocity > 0;
          const stopNote = type === 8 || (type === 9 && velocity === 0);
          const channel = status & 15, key = channel * 128 + note;
          if (channel !== 9 && (startNote || stopNote)) {
            if (active.has(key)) {
              const start = active.get(key);
              tones.push({ note, start, end: Math.max(tick, start + 1) });
              active.delete(key);
            }
            if (startNote) active.set(key, tick);
          }
          if (startNote && channel !== 9) {
            if (++noteCount > 50000) throw new Error('音符超过 50,000 个，请先截取需要练习的段落。');
            if (!byTick.has(tick)) byTick.set(tick, new Set());
            byTick.get(tick).add(note);
          }
        } else {
          throw new Error('MIDI 轨道包含不支持的系统事件。');
        }
      }
      for (const [key, start] of active) {
        tones.push({ note: key % 128, start, end: Math.max(tick, start + 1) });
      }
      cursor = limit;
      limit = data.byteLength;
      const groups = Array.from(byTick, ([time, chord]) => {
        const notes = [...chord].sort((a, b) => a - b);
        return { notes, beat: time / ticksPerBeat, label: chordHint(notes) };
      });
      if (groups.length) tracks.push({ name: name || '轨道 ' + (index + 1), groups, tones });
    }
    if (!tracks.length) throw new Error('没有找到可练的音符。MIDI 的第 10 通道鼓点会跳过。');
    const arranged = tracks.map(({ tones, ...track }) => ({
      ...track, harmony: fourFour ? suggestHarmony(tones, ticksPerBeat) : []
    }));
    return { tracks: arranged, fourFour, bpm: firstTempo.tick > 0 ? 120 : Math.round(60000000 / firstTempo.micros) };
  }

  return { readChords, readMidi };
})();
