import test from 'node:test';
import assert from 'node:assert/strict';
import AudioManager from '../js/AudioManager.js';
import Settings from '../js/Settings.js';

test('sidewall contact uses the backwall double-pop at a distinct higher pitch and respects sound settings', async () => {
  const originalWindow = globalThis.window, originalFetch = globalThis.fetch;
  const sources = [], gain = () => ({ value: 1, setTargetAtTime() {} });
  const node = fields => ({ connect() {}, disconnect() {}, ...fields });
  class Context {
    state = 'running'; currentTime = 0; destination = {};
    createGain() { return node({ gain: gain() }); }
    createBiquadFilter() { return node({ frequency: gain(), Q: gain() }); }
    createStereoPanner() { return node({ pan: gain() }); }
    createBufferSource() {
      const source = node({ playbackRate: gain(), starts: 0, start() { this.starts++; }, stop() {} });
      sources.push(source); return source;
    }
    async decodeAudioData(data) { return { data }; }
    async resume() {} close() {}
  }
  globalThis.window = { AudioContext: Context };
  globalThis.fetch = async url => ({ ok: true, arrayBuffer: async () => String(url) });
  const settings = new Settings(null), audio = new AudioManager(settings);
  try {
    await audio.start();
    for (let i = 0; i < 20; i++) {
      audio.play('boast', -3, .8); const back = sources.at(-1);
      audio.play('sidewall-boast', 3, .8); const side = sources.at(-1);
      assert.equal(side.buffer, back.buffer, 'Both cues use the decoded double-pop sample.');
      assert.ok(side.buffer.data.endsWith('/boast.mp3'));
      assert.equal(side.starts, 1);
      assert.ok(back.playbackRate.value >= .96 && back.playbackRate.value <= 1.04);
      assert.ok(side.playbackRate.value >= 1.35 * .96 && side.playbackRate.value <= 1.35 * 1.04);
      assert.ok(side.playbackRate.value > back.playbackRate.value, 'Pitch ranges never overlap.');
    }
    const count = sources.length;
    settings.set('sound', false); audio.play('sidewall-boast'); assert.equal(sources.length, count);
    settings.set('sound', true); audio.pause(); audio.play('sidewall-boast'); assert.equal(sources.length, count);
  } finally { audio.dispose(); globalThis.window = originalWindow; globalThis.fetch = originalFetch; }
});
