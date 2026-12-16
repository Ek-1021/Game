/** Uniform grid bucketed by cell, rebuilt every step. Stores indices only. */
export class SpatialHash {
  private readonly buckets = new Map<number, number[]>();
  private readonly used: number[][] = [];
  private xs = new Float64Array(256);
  private zs = new Float64Array(256);

  constructor(readonly cellSize: number) {}

  private static key(cx: number, cz: number): number {
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  clear(): void {
    for (const b of this.used) b.length = 0;
    this.used.length = 0;
  }

  insert(index: number, x: number, z: number): void {
    if (index >= this.xs.length) {
      const grow = (a: Float64Array) => {
        const n = new Float64Array(Math.max(index + 1, a.length * 2));
        n.set(a);
        return n;
      };
      this.xs = grow(this.xs);
      this.zs = grow(this.zs);
    }
    this.xs[index] = x;
    this.zs[index] = z;
    const k = SpatialHash.key(Math.floor(x / this.cellSize), Math.floor(z / this.cellSize));
    let b = this.buckets.get(k);
    if (!b) {
      b = [];
      this.buckets.set(k, b);
    }
    if (b.length === 0) this.used.push(b);
    b.push(index);
  }

  /** Appends to `out` every index within r of (x, z); returns out. */
  query(x: number, z: number, r: number, out: number[]): number[] {
    const s = this.cellSize;
    const x0 = Math.floor((x - r) / s);
    const x1 = Math.floor((x + r) / s);
    const z0 = Math.floor((z - r) / s);
    const z1 = Math.floor((z + r) / s);
    const r2 = r * r;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const b = this.buckets.get(SpatialHash.key(cx, cz));
        if (!b) continue;
        for (const i of b) {
          const dx = (this.xs[i] as number) - x;
          const dz = (this.zs[i] as number) - z;
          if (dx * dx + dz * dz <= r2) out.push(i);
        }
      }
    }
    return out;
  }
}
