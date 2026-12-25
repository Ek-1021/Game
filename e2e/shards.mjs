// How the browser flows of e2e/run.mjs are split into shards that run side by
// side: here with --shard, and the WebKit ones each in its own job on GitHub
// (.github/workflows/e2e.yml, started by hand). Every flow belongs to exactly
// one shard; run.mjs checks that before it runs anything, so a flow can never
// drop out unnoticed. Shards are balanced by the time each flow took on
// GitHub's runner (beta 1.1, one serial run of 16 min):
//
//   desktop 70 s, phone 33 s, install + offline + language 31 s, cheats 37 s,
//   lab 3 s, night 50 s (Chromium) / 13 s (WebKit), guns 28 s / 21 s,
//   a Chromium layout device 58–96 s, a WebKit layout device 25–35 s.
// The guns of beta 1.2 (arsenal) were added after that measure: four guns got,
// looked at and fired each, so WebKit's has a shard of its own.
//
// A flow id is its function's name, with the engine for the ones run in both
// browsers and the device for the layouts (one device a flow).

/** The layout devices, by engine, in the order run.mjs lays them out. */
export const LAYOUT_LABELS = {
  chromium: [
    'Pixel 7',
    'Pixel 7 landscape',
    'iPhone SE (Chromium)',
    'iPhone 13 (Chromium)',
    'iPhone 13 landscape (Chromium)',
    'iPad Pro 11 (Chromium)',
    'Desktop 1280x720',
    'Desktop 1440x900',
  ],
  webkit: ['iPhone SE', 'iPhone 13', 'iPhone 13 landscape', 'iPad Pro 11', 'iPad Pro 11 landscape'],
};

const layout = (engine, label) => `layout:${engine}:${label}`;

/** Every flow, in the order a full local run takes them (Chromium first, then WebKit with --webkit). */
export const ALL_FLOWS = [
  'desktop',
  'phone',
  'install',
  'offline',
  'language',
  'loading',
  'cheats',
  'cheatTaps',
  'challenges',
  'supplies',
  'achievements',
  'saves',
  'cityMap',
  ...LAYOUT_LABELS.chromium.map((l) => layout('chromium', l)),
  'lab',
  'night:chromium',
  'guns:chromium',
  'arsenal:chromium',
  ...LAYOUT_LABELS.webkit.map((l) => layout('webkit', l)),
  'night:webkit',
  'guns:webkit',
  'arsenal:webkit',
];

/** The shards, each a list of flows; together every flow once. */
export const SHARDS = {
  runs: ['challenges', 'supplies', 'achievements', 'saves', 'cityMap'],
  'desktop-phone': ['desktop', 'phone', 'arsenal:chromium'],
  'chromium-flows': ['install', 'offline', 'language', 'loading', 'cheats', 'cheatTaps', 'lab', 'night:chromium', 'guns:chromium'],
  'layout-chromium-phones': [layout('chromium', 'Pixel 7'), layout('chromium', 'Pixel 7 landscape')],
  'layout-chromium-iphones': [layout('chromium', 'iPhone SE (Chromium)'), layout('chromium', 'iPhone 13 (Chromium)')],
  'layout-chromium-wide': [layout('chromium', 'iPhone 13 landscape (Chromium)'), layout('chromium', 'iPad Pro 11 (Chromium)')],
  'layout-chromium-desktops': [layout('chromium', 'Desktop 1280x720'), layout('chromium', 'Desktop 1440x900')],
  'webkit-iphones': [layout('webkit', 'iPhone SE'), layout('webkit', 'iPhone 13'), layout('webkit', 'iPhone 13 landscape')],
  'webkit-ipads': [layout('webkit', 'iPad Pro 11'), layout('webkit', 'iPad Pro 11 landscape'), 'night:webkit', 'guns:webkit'],
  'webkit-arsenal': ['arsenal:webkit'],
};

/** The browser engine a flow runs in. */
export function flowEngine(flow) {
  return flow.includes(':webkit') ? 'webkit' : 'chromium';
}

/** The engines a shard needs (what its job on GitHub installs). */
export function shardEngines(name) {
  return [...new Set(SHARDS[name].map(flowEngine))];
}

/**
 * Throws unless the shards hold every flow exactly once and nothing else.
 * Called by run.mjs before any run, and by the job on GitHub that lists the shards.
 */
export function checkShards() {
  const seen = new Map();
  for (const [name, flows] of Object.entries(SHARDS)) {
    for (const f of flows) {
      if (!ALL_FLOWS.includes(f)) throw new Error(`shard ${name}: unknown flow "${f}"`);
      if (seen.has(f)) throw new Error(`flow "${f}" is in shards ${seen.get(f)} and ${name}`);
      seen.set(f, name);
    }
  }
  const missing = ALL_FLOWS.filter((f) => !seen.has(f));
  if (missing.length) throw new Error(`flows in no shard: ${missing.join(', ')}`);
}

// `node e2e/shards.mjs`: the WebKit shards as GitHub's job matrix, JSON ({ include: [{ shard, engines }] }), after the coverage check.
if (import.meta.url === `file://${process.argv[1]}`) {
  checkShards();
  const include = Object.keys(SHARDS)
    .filter((shard) => shardEngines(shard).includes('webkit'))
    .map((shard) => ({ shard, engines: shardEngines(shard).join(' ') }));
  process.stdout.write(JSON.stringify({ include }));
}
