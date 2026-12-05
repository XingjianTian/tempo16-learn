'use strict';

globalThis.WebVolume = (() => {
  const key = 'tempo16-web-volume';
  const slider = document.getElementById('web-volume');
  const readout = document.getElementById('web-volume-value');
  const mute = document.getElementById('web-mute');
  let output, previousLevel = 35;
  try {
    slider.value = localStorage.getItem(key) ?? slider.value;
  } catch {}

  function gain() {
    const position = slider.valueAsNumber;
    if (position > 100) return position / 100;
    return position === 0 ? 0 : 10 ** ((position - 100) * 0.6 / 20);
  }

  function update() {
    readout.value = slider.value + '%';
    slider.setAttribute('aria-valuetext', readout.value);
    const level = gain();
    mute.textContent = level === 0 ? '恢复网页声音' : '全页静音';
    mute.setAttribute('aria-pressed', String(level === 0));
    if (!output) return;
    const now = output.context.currentTime;
    output.gain.cancelScheduledValues(now);
    if (level === 0) output.gain.setValueAtTime(0, now);
    else output.gain.setTargetAtTime(level, now, 0.015);
  }

  slider.addEventListener('input', () => {
    update();
    try { localStorage.setItem(key, slider.value); } catch {}
  });
  mute.addEventListener('click', () => {
    if (slider.valueAsNumber > 0) {
      previousLevel = slider.valueAsNumber;
      slider.value = 0;
    } else {
      slider.value = previousLevel;
    }
    slider.dispatchEvent(new Event('input'));
  });
  window.addEventListener('storage', event => {
    if (event.key !== key || event.newValue === null) return;
    slider.value = event.newValue;
    update();
  });
  update();

  return {
    connect(source) {
      const audio = source.context;
      if (output?.context !== audio) {
        output = audio.createGain();
        output.gain.value = gain();
        output.connect(audio.destination);
      }
      source.connect(output);
    }
  };
})();
