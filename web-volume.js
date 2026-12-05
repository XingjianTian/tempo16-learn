'use strict';

globalThis.WebVolume = (() => {
  const key = 'tempo16-web-volume';
  const slider = document.getElementById('web-volume');
  const readout = document.getElementById('web-volume-value');
  let output;
  try {
    slider.value = localStorage.getItem(key) ?? slider.value;
  } catch {}

  function gain() {
    const position = slider.valueAsNumber;
    return position === 0 ? 0 : 10 ** ((position - 100) * 0.6 / 20);
  }

  function update() {
    readout.value = slider.value + '%';
    slider.setAttribute('aria-valuetext', readout.value);
    if (output) output.gain.setTargetAtTime(gain(), output.context.currentTime, 0.015);
  }

  slider.addEventListener('input', () => {
    update();
    try { localStorage.setItem(key, slider.value); } catch {}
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
