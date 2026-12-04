import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CHAT_MIN_PX,
  RAIL_WIDTH_MAX,
  RAIL_WIDTH_MIN,
  clampRailWidth,
  clampRailWidthInSplit,
  railMaxPctForSplit,
} from "./railWidth";

describe("railWidth", () => {
  it("clamps to the focused-workbench range", () => {
    assert.equal(clampRailWidth(10), RAIL_WIDTH_MIN);
    assert.equal(clampRailWidth(99), RAIL_WIDTH_MAX);
    assert.equal(clampRailWidth(61.4), 61);
  });

  it("leaves chat floor when computing max pct for a wide split", () => {
    const split = 2000;
    const maxPct = railMaxPctForSplit(split);
    assert.equal(maxPct, ((split - CHAT_MIN_PX) / split) * 100);
    assert.ok(maxPct > RAIL_WIDTH_MAX);
    assert.equal(clampRailWidthInSplit(90, split), RAIL_WIDTH_MAX);
  });

  it("tightens the ceiling when the split is narrow", () => {
    const split = 500;
    const maxPct = railMaxPctForSplit(split);
    assert.ok(maxPct < RAIL_WIDTH_MAX);
    assert.equal(clampRailWidthInSplit(82, split), Math.round(maxPct));
    assert.equal(clampRailWidthInSplit(20, split), RAIL_WIDTH_MIN);
  });

  it("falls back to the min rail when the split cannot fit the chat floor", () => {
    assert.equal(railMaxPctForSplit(CHAT_MIN_PX), RAIL_WIDTH_MIN);
    assert.equal(railMaxPctForSplit(0), RAIL_WIDTH_MIN);
    assert.equal(clampRailWidthInSplit(70, 200), RAIL_WIDTH_MIN);
  });
});
