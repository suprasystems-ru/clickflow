import { describe, expect, it } from 'vitest';
import { CircleGestureDetector } from '../circle-gesture';

describe('CircleGestureDetector', () => {
  it('detects 3 full loops around a centroid within 4 seconds', () => {
    const detector = new CircleGestureDetector(4000, 3.0, 15, 180);
    const cx = 300;
    const cy = 200;
    const radius = 50;
    const startTime = 1000;

    let result = null;
    // 3 full circles = 3 * 360 = 1080 degrees = 36 steps * 3
    const totalSteps = 72;
    for (let i = 0; i <= totalSteps; i++) {
      const angle = (i / 24) * 2 * Math.PI; // 3 full rotations
      const x = cx + radius * Math.cos(angle);
      const y = cy + radius * Math.sin(angle);
      const time = startTime + (i / totalSteps) * 3500; // 3.5s total (within 4s)
      const res = detector.addPoint(x, y, time);
      if (res) result = res;
    }

    expect(result).not.toBeNull();
    expect(result?.detected).toBe(true);
    expect(result?.centroid.x).toBeCloseTo(cx, -1);
    expect(result?.centroid.y).toBeCloseTo(cy, -1);
    expect(result?.rotations).toBeGreaterThanOrEqual(3.0);
  });

  it('does not trigger for back-and-forth straight lines', () => {
    const detector = new CircleGestureDetector(4000, 3.0, 15, 180);
    let result = null;
    for (let i = 0; i < 60; i++) {
      const x = 200 + (i % 2 === 0 ? 50 : -50);
      const y = 200;
      const res = detector.addPoint(x, y, 1000 + i * 50);
      if (res) result = res;
    }
    expect(result).toBeNull();
  });

  it('does not trigger if only 1.5 rotations are completed', () => {
    const detector = new CircleGestureDetector(4000, 3.0, 15, 180);
    const cx = 300;
    const cy = 200;
    const radius = 50;
    let result = null;
    const totalSteps = 36;
    for (let i = 0; i <= totalSteps; i++) {
      const angle = (i / 24) * 2 * Math.PI; // 1.5 rotations
      const x = cx + radius * Math.cos(angle);
      const y = cy + radius * Math.sin(angle);
      const res = detector.addPoint(x, y, 1000 + i * 50);
      if (res) result = res;
    }
    expect(result).toBeNull();
  });

  it('purges points older than 4 seconds', () => {
    const detector = new CircleGestureDetector(4000, 3.0, 15, 180);
    const cx = 300;
    const cy = 200;
    const radius = 50;

    // Do 1 rotation at t=0 to 1000ms
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * 2 * Math.PI;
      detector.addPoint(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), 1000 + i * 40);
    }

    // Wait 5 seconds (past 4s window)
    // Do 1 rotation at t=7000ms
    let result = null;
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * 2 * Math.PI;
      const res = detector.addPoint(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), 7000 + i * 40);
      if (res) result = res;
    }

    // The first rotation expired, so total rotations in window < 3.0
    expect(result).toBeNull();
  });
});
