let ctx;

function tone(freq, at, length, type = 'triangle', volume = 0.18) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const t = ctx.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + length);
}

export function play(kind) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    if (kind === 'move') tone(190, 0, 0.07);
    else if (kind === 'capture') { tone(150, 0, 0.09, 'square', 0.12); tone(95, 0.01, 0.1); }
    else if (kind === 'check') { tone(520, 0, 0.09); tone(660, 0.07, 0.11); }
    else if (kind === 'end') [392, 494, 587].forEach((f, i) => tone(f, i * 0.09, 0.25));
  } catch {
    // Sound is optional.
  }
}
