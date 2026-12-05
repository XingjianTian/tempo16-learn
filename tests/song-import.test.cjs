const assert = require('node:assert/strict');
require('../piano/song-import.js');

const { readChords, readMidi } = globalThis.SongImport;
assert.deepEqual(readChords('C | Am | G/B').map(group => group.beat), [0, 4, 8]);
assert.deepEqual(readChords('G/B')[0].notes, [59, 67, 74]);
assert.throws(() => readChords('C | nonsense'), /第 2 个/);

function midi(events) {
  const count = Buffer.alloc(4);
  count.writeUInt32BE(events.length);
  const file = Buffer.concat([
    Buffer.from([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 1, 224]),
    Buffer.from('MTrk'), count, Buffer.from(events)
  ]);
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
}
const result = readMidi(midi([
  0, 255, 3, 5, ...Buffer.from('Piano'), 0, 255, 81, 3, 9, 39, 192,
  0, 144, 60, 96, 0, 64, 96, 0, 67, 96, 0, 153, 36, 96,
  143, 0, 128, 60, 0, 0, 64, 0, 0, 67, 0,
  0, 144, 62, 90, 131, 96, 128, 62, 0, 0, 255, 47, 0
]));
assert.equal(result.bpm, 100);
assert.equal(result.tracks[0].name, 'Piano');
assert.deepEqual(result.tracks[0].groups, [
  { notes: [60, 64, 67], beat: 0, label: 'C' },
  { notes: [62], beat: 4, label: '' }
]);
assert.deepEqual(result.tracks[0].harmony, [
  { bar: 1, startBeat: 0, label: 'C' },
  { bar: 2, startBeat: 4, label: '' }
]);
assert.equal(readMidi(midi([0, 255, 88, 4, 3, 2, 24, 8, 0, 144, 60, 1, 0, 255, 47, 0])).fourFour, false);
assert.throws(() => readMidi(midi([0, 144, 60])), /不完整/);
assert.throws(() => readMidi(midi([0, 153, 36, 100, 0, 255, 47, 0])), /没有找到/);
console.log('Song import checks passed');
