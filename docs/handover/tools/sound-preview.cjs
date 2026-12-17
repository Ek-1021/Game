// Renders every synthesised sound into one mono WAV, in SFX_NAMES order, with gaps.
// Usage (dev server running): node docs/handover/tools/sound-preview.cjs out.wav [http://localhost:5173/Game/]
// Prints each sound's start time (s) and the overall peak.
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto((process.argv[3] || 'http://localhost:5173/Game/') + '?seed=7', { waitUntil: 'load' });
  await p.waitForFunction(() => document.getElementById('app')?.dataset.ready === '1');
  const res = await p.evaluate(async () => {
    const sfx = await import('/Game/src/audio/sfx.ts');
    const names = sfx.SFX_NAMES;
    const rate = 44100, gap = 0.55;
    const lens = { victory: 2.6, defeat: 2.8, bossRoar: 2.2, levelUp: 1.4 };
    const starts = []; let tt = 0.3;
    for (const n of names) { starts.push(tt); tt += (lens[n] ?? 0.9) + gap; }
    const ctx = new OfflineAudioContext(1, Math.ceil((tt + 0.3) * rate), rate);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    comp.connect(ctx.destination);
    const master = ctx.createGain(); master.gain.value = 0.8; master.connect(comp);
    let seed = 0x5f0d; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const noise = sfx.makeNoise(ctx, rnd);
    names.forEach((n, i) => {
      const g = ctx.createGain(); g.gain.value = sfx.MIX[n]; g.connect(master);
      sfx.RECIPES[n]({ ctx, out: g, t: starts[i], rate: 1, noise, rnd, track: () => {} });
    });
    const buf = await ctx.startRendering();
    const d = buf.getChannelData(0);
    const pcm = new Int16Array(d.length); let peak = 0;
    for (let i = 0; i < d.length; i++) { const v = Math.max(-1, Math.min(1, d[i])); peak = Math.max(peak, Math.abs(v)); pcm[i] = v * 32767; }
    let s = ''; const u8 = new Uint8Array(pcm.buffer); for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return { b64: btoa(s), rate, peak, starts: names.map((n, i) => [n, +starts[i].toFixed(2)]) };
  });
  const pcm = Buffer.from(res.b64, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(res.rate, 24); h.writeUInt32LE(res.rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(process.argv[2], Buffer.concat([h, pcm]));
  console.log(JSON.stringify({ peak: res.peak, starts: res.starts }));
  await b.close();
})();
