import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeScrollGap,
  nextScrollTopForTableHeader,
  scrollTopAfterMessageGrowth,
  nextStickOnScroll,
  nextStickOnWheel,
  stepSmoothScroll,
} from "./chatScroll";

describe("chatScroll", () => {
  it("disengages stickBottom immediately on any upward wheel input", () => {
    assert.equal(nextStickOnWheel(-12, true), false);
    assert.equal(nextStickOnWheel(-1, true), false);
    assert.equal(nextStickOnWheel(24, true), true);
    assert.equal(nextStickOnWheel(24, false), false);
  });

  it("disengages stickBottom when user scrolls up even by 30px (less than old 96px trap)", () => {
    const res = nextStickOnScroll(
      true,
      { scrollHeight: 2000, scrollTop: 970, clientHeight: 1000 },
      1000,
    );
    assert.equal(res.stick, false);
    assert.equal(computeScrollGap({ scrollHeight: 2000, scrollTop: 970, clientHeight: 1000 }), 30);
  });

  it("re-engages stickBottom only when scrolled back close to bottom (<= 24px)", () => {
    const stillUp = nextStickOnScroll(
      false,
      { scrollHeight: 2000, scrollTop: 940, clientHeight: 1000 },
      900,
    );
    assert.equal(stillUp.stick, false);

    const atBottom = nextStickOnScroll(
      false,
      { scrollHeight: 2000, scrollTop: 982, clientHeight: 1000 },
      940,
    );
    assert.equal(atBottom.stick, true);
  });

  it("scrolls a low table header up to the composer line and then leaves it", () => {
    const parked = nextScrollTopForTableHeader(1000, 600, 640, 160);
    assert.equal(parked, 1120);
    const again = nextScrollTopForTableHeader(parked, 480, 640, 160);
    assert.equal(again, parked);
  });

  it("does not pull a header that is already on screen down to the bottom", () => {
    assert.equal(nextScrollTopForTableHeader(40, 120, 640, 160), 40);
  });

  it("keeps a visible table header still when a photo extract grows the thread", () => {
    const stayed = scrollTopAfterMessageGrowth({
      scrollTop: 251,
      scrollHeight: 1193,
      clientHeight: 648,
      bottomPad: 152,
      headerTopInView: 400,
    });
    assert.equal(stayed, 251);
    const pinned = scrollTopAfterMessageGrowth({
      scrollTop: 251,
      scrollHeight: 1193,
      clientHeight: 648,
      bottomPad: 152,
      headerTopInView: null,
    });
    assert.equal(pinned, 545);
  });

  it("converges smoothly toward targetTop without overshooting", () => {
    let top = 500;
    const target = 620;
    const steps: number[] = [];
    for (let i = 0; i < 30 && top < target; i += 1) {
      top = stepSmoothScroll(top, target, 16);
      steps.push(top);
    }
    assert.ok(steps.length > 3, "should take multiple frames instead of snapping in 1 frame");
    assert.equal(top, target);
    for (let i = 1; i < steps.length; i += 1) {
      assert.ok(steps[i] >= steps[i - 1]);
      assert.ok(steps[i] <= target);
    }
  });
});
