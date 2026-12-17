export interface PointSample {
  x: number;
  y: number;
  time: number;
}

export interface CircleGestureResult {
  detected: boolean;
  centroid: { x: number; y: number };
  rotations: number;
  radius: number;
}

export class CircleGestureDetector {
  private samples: PointSample[] = [];
  private lastTriggered = Number.NEGATIVE_INFINITY;
  private windowMs: number;
  private minRotations: number;
  private minRadius: number;
  private maxRadius: number;

  constructor(windowMs = 4000, minRotations = 3.0, minRadius = 15, maxRadius = 180) {
    this.windowMs = windowMs;
    this.minRotations = minRotations;
    this.minRadius = minRadius;
    this.maxRadius = maxRadius;
  }

  addPoint(x: number, y: number, time: number = Date.now()): CircleGestureResult | null {
    if (time - this.lastTriggered < 2500) {
      return null;
    }

    this.samples.push({ x, y, time });
    const cutoff = time - this.windowMs;
    while (this.samples.length > 0 && this.samples[0]!.time < cutoff) {
      this.samples.shift();
    }

    if (this.samples.length < 16) {
      return null;
    }

    const n = this.samples.length;
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < n; i++) {
      sumX += this.samples[i]!.x;
      sumY += this.samples[i]!.y;
    }
    const cx = sumX / n;
    const cy = sumY / n;

    let totalAngle = 0;
    let prevAngle: number | null = null;
    let sumR = 0;

    for (let i = 0; i < n; i++) {
      const p = this.samples[i]!;
      const dx = p.x - cx;
      const dy = p.y - cy;
      const r = Math.hypot(dx, dy);
      sumR += r;

      const angle = Math.atan2(dy, dx);
      if (prevAngle !== null) {
        let da = angle - prevAngle;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        totalAngle += da;
      }
      prevAngle = angle;
    }

    const avgR = sumR / n;
    if (avgR < this.minRadius || avgR > this.maxRadius) {
      return null;
    }

    const rotations = Math.abs(totalAngle) / (2 * Math.PI);
    if (rotations >= this.minRotations - 0.05) {
      this.lastTriggered = time;
      this.samples = [];
      return {
        detected: true,
        centroid: { x: Math.round(cx), y: Math.round(cy) },
        rotations: Math.round(rotations * 10) / 10,
        radius: Math.round(avgR),
      };
    }

    return null;
  }

  reset(): void {
    this.samples = [];
  }
}
