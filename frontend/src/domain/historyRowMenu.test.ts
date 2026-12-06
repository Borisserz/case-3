import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clampMenuPoint } from "./historyRowMenu";

describe("clampMenuPoint", () => {
  it("keeps the menu inside the viewport", () => {
    assert.deepEqual(
      clampMenuPoint(
        { x: 900, y: 700 },
        { width: 180, height: 160 },
        { width: 1000, height: 800 },
      ),
      { x: 812, y: 632 },
    );
  });

  it("does not go above the margin", () => {
    assert.deepEqual(
      clampMenuPoint(
        { x: -20, y: -40 },
        { width: 120, height: 100 },
        { width: 400, height: 300 },
      ),
      { x: 8, y: 8 },
    );
  });
});
