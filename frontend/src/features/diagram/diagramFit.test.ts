import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FIT_MAX,
  FIT_MIN,
  FIT_PAD,
  computeContainScale,
  computeFitScale,
  shouldRefitOnFrameResize,
  tightenBox,
} from "./diagramFit";

describe("computeFitScale", () => {
  it("shrinks a large graph below 35% so the whole drawing fits", () => {
    const scale = computeFitScale(2400, 1600, 700, 480);
    assert.ok(scale < 0.35, `expected under 35%, got ${scale}`);
    assert.ok(scale >= FIT_MIN);
    assert.ok(2400 * scale <= 700 * FIT_PAD + 1);
    assert.ok(1600 * scale <= 480 * FIT_PAD + 1);
  });

  it("grows a small graph, capped at the max zoom", () => {
    const scale = computeFitScale(80, 40, 900, 700);
    assert.equal(scale, FIT_MAX);
  });

  it("stays at 1 when the frame is not measurable yet", () => {
    assert.equal(computeFitScale(400, 300, 0, 0), 1);
    assert.equal(computeFitScale(0, 0, 800, 600), 1);
  });
});

describe("computeContainScale", () => {
  it("shrinks a large slide diagram so it fits the media frame", () => {
    const scale = computeContainScale(1800, 1200, 640, 420);
    assert.ok(scale < 1, `expected shrink, got ${scale}`);
    assert.ok(1800 * scale <= 640 * FIT_PAD + 1);
    assert.ok(1200 * scale <= 420 * FIT_PAD + 1);
  });

  it("never enlarges past 1× (avoids a zoomed-in slide look)", () => {
    assert.equal(computeContainScale(80, 40, 900, 700), 1);
    assert.equal(computeContainScale(400, 300, 800, 600), 1);
  });
});

describe("shouldRefitOnFrameResize", () => {
  it("keeps auto-fit while the user has not touched zoom", () => {
    assert.equal(shouldRefitOnFrameResize(false), true);
  });

  it("stops auto-fit after manual +/- or pinch so zoom above 100% sticks", () => {
    assert.equal(shouldRefitOnFrameResize(true), false);
  });
});

describe("tightenBox", () => {
  it("crops a drawing stranded in the corner of a large viewBox", () => {
    const tight = tightenBox(
      { x: 0, y: 0, w: 2000, h: 1400 },
      { x: 12, y: 8, w: 280, h: 120 },
    );
    assert.ok(tight);
    assert.ok(tight.w < 400);
    assert.ok(tight.h < 200);
    assert.ok(tight.x < 12);
    assert.ok(tight.y < 8);
  });

  it("leaves a viewBox that already hugs the drawing", () => {
    assert.equal(
      tightenBox(
        { x: 0, y: 0, w: 640, h: 360 },
        { x: 8, y: 8, w: 620, h: 340 },
      ),
      null,
    );
  });
});
