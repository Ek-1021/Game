/**
 * Minimal stand-in for the Web Audio API (Node has none): records the nodes
 * a sound builds and whether its sources were started, enough to test the
 * engine's bookkeeping and that every recipe builds a playable graph.
 */
export class FakeParam {
  value: number;
  /** Node whose sound this parameter shapes (a modulator reaches the speakers through it). */
  owner: FakeNode | null = null;
  readonly events: { type: string; value: number; time: number; k?: number }[] = [];
  /** What the parameter falls back to with nothing scheduled before a moment. */
  private readonly initial: number;
  constructor(value = 0) {
    this.value = value;
    this.initial = value;
  }
  /** The value heard at time `t`, following the schedule (sets and targets only). */
  at(t: number): number {
    let v = this.initial;
    let from: { value: number; time: number; k: number } | null = null;
    const run = (to: number) => (from ? from.value + (v - from.value) * Math.exp(-(to - from.time) / from.k) : v);
    // A stable sort: events at the same time keep the order they were made in.
    for (const e of [...this.events].sort((a, b) => a.time - b.time)) {
      if (e.time > t) break;
      if (e.type !== 'set' && e.type !== 'target') throw new Error(`at() does not follow '${e.type}'`);
      v = run(e.time);
      from = e.type === 'target' ? { value: e.value, time: e.time, k: e.k! } : null;
      if (e.type === 'set') v = e.value;
    }
    return run(t);
  }
  setValueAtTime(v: number, t: number) {
    this.value = v;
    this.events.push({ type: 'set', value: v, time: t });
    return this;
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.events.push({ type: 'linear', value: v, time: t });
    return this;
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    if (v <= 0) throw new RangeError('exponential ramp to a non-positive value');
    this.events.push({ type: 'exp', value: v, time: t });
    return this;
  }
  setTargetAtTime(v: number, t: number, k: number) {
    this.events.push({ type: 'target', value: v, time: t, k });
    return this;
  }
  cancelScheduledValues(t: number) {
    // As in the browser: everything from `t` on goes, an event at exactly `t` included.
    const kept = this.events.filter((e) => e.time < t);
    this.events.splice(0, this.events.length, ...kept);
    return this;
  }
}

export class FakeNode {
  readonly outputs: FakeNode[] = [];
  constructor(
    readonly ctx: FakeAudioContext,
    readonly kind: string,
  ) {
    ctx.nodes.push(this);
  }
  connect(n: FakeNode | FakeParam) {
    if (n instanceof FakeNode) this.outputs.push(n);
    else if (n.owner) this.outputs.push(n.owner);
    return n;
  }
  /** Ties every FakeParam field of this node to it. */
  own(): this {
    for (const v of Object.values(this)) if (v instanceof FakeParam) v.owner = this;
    return this;
  }
  disconnect() {
    this.outputs.length = 0;
  }
}

export class FakeSource extends FakeNode {
  started = false;
  stopped = false;
  startTime = -1;
  onended: (() => void) | null = null;
  readonly frequency = new FakeParam(440);
  readonly detune = new FakeParam(0);
  readonly playbackRate = new FakeParam(1);
  type = 'sine';
  buffer: unknown = null;
  loop = false;
  constructor(ctx: FakeAudioContext, kind: string) {
    super(ctx, kind);
    this.frequency.owner = this;
    this.detune.owner = this;
    this.playbackRate.owner = this;
  }
  start(t = 0) {
    if (this.started) throw new Error('start() twice');
    this.started = true;
    this.startTime = t;
  }
  stop(_t = 0) {
    this.stopped = true;
  }
}

export class FakeAudioContext {
  readonly nodes: FakeNode[] = [];
  readonly destination: FakeNode;
  currentTime = 0;
  readonly sampleRate = 8000;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  resumes = 0;
  suspends = 0;

  constructor() {
    this.destination = new FakeNode(this, 'destination');
  }
  resume() {
    this.resumes++;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.suspends++;
    this.state = 'suspended';
    return Promise.resolve();
  }
  createGain() {
    const n = new FakeNode(this, 'gain') as FakeNode & { gain: FakeParam };
    n.gain = new FakeParam(1);
    return n.own();
  }
  createOscillator() {
    return new FakeSource(this, 'oscillator');
  }
  createBufferSource() {
    return new FakeSource(this, 'bufferSource');
  }
  createBiquadFilter() {
    const n = new FakeNode(this, 'biquad') as FakeNode & { type: string; frequency: FakeParam; Q: FakeParam; gain: FakeParam };
    n.type = 'lowpass';
    n.frequency = new FakeParam(350);
    n.Q = new FakeParam(1);
    n.gain = new FakeParam(0);
    return n.own();
  }
  createStereoPanner() {
    const n = new FakeNode(this, 'panner') as FakeNode & { pan: FakeParam };
    n.pan = new FakeParam(0);
    return n.own();
  }
  createDynamicsCompressor() {
    const n = new FakeNode(this, 'compressor') as FakeNode & Record<string, FakeParam>;
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new FakeParam(0);
    return n;
  }
  createWaveShaper() {
    const n = new FakeNode(this, 'shaper') as FakeNode & { curve: Float32Array | null; oversample: string };
    n.curve = null;
    n.oversample = 'none';
    return n;
  }
  createBuffer(channels: number, length: number, rate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: (c: number) => data[c]! };
  }

  decodeAudioData(bytes: ArrayBuffer) {
    return Promise.resolve(this.createBuffer(1, Math.max(1, bytes.byteLength), this.sampleRate));
  }

  /** Sources started so far. */
  started(): FakeSource[] {
    return this.nodes.filter((n): n is FakeSource => n instanceof FakeSource && n.started);
  }
  /** True when `n` reaches the destination through connections. */
  reaches(n: FakeNode, seen = new Set<FakeNode>()): boolean {
    if (n === this.destination) return true;
    if (seen.has(n)) return false;
    seen.add(n);
    return n.outputs.some((o) => this.reaches(o, seen));
  }
}

/** Factory that counts how many contexts it made. */
export function fakeFactory() {
  const made: FakeAudioContext[] = [];
  const create = () => {
    const c = new FakeAudioContext();
    made.push(c);
    return c as unknown as AudioContext;
  };
  return { made, create };
}
