import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { photoLimitChip, shouldWarnImageService } from "./photoChip";

describe("photo chip", () => {
  it("stays hidden when nobody asked for a photo", () => {
    assert.equal(
      photoLimitChip({
        text: "Собери отчёт по областям",
        attached: 0,
        maxImages: 2,
        forbidImages: false,
        showLimits: true,
      }),
      null,
    );
  });

  it("shows when a photo is attached or requested", () => {
    assert.equal(
      photoLimitChip({
        text: "отчёт",
        attached: 2,
        maxImages: 2,
        forbidImages: false,
        showLimits: true,
      }),
      "фото ×2",
    );
    assert.equal(
      photoLimitChip({
        text: "добавь фото цеха",
        attached: 0,
        maxImages: 2,
        forbidImages: false,
        showLimits: true,
      }),
      "≤2 фото",
    );
  });

  it("does not warn about the image service when the user asks about an attachment", () => {
    assert.equal(shouldWarnImageService("что на этой картинке?", 1), false);
    assert.equal(shouldWarnImageService("что на фото?", 1), false);
    assert.equal(shouldWarnImageService("сделай фото цеха", 0), true);
  });

  it("does not warn when charts are asked from photo data", () => {
    assert.equal(
      shouldWarnImageService("сделай по данным с фото графика два", 0),
      false,
    );
    assert.equal(
      shouldWarnImageService("график по данным с фото", 0),
      false,
    );
    assert.equal(shouldWarnImageService("сделай фото цеха", 0), true);
  });
});
