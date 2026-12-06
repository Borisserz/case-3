import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { paperclipAction } from "./paperclipRoute.ts";

describe("paperclipAction", () => {
  it("keeps a png as a photo, not dashboard OCR", () => {
    assert.equal(
      paperclipAction({ name: "AppIcon_V1_BistroCloche.png", type: "image/png" }),
      "photo",
    );
  });

  it("keeps a jpeg as a photo", () => {
    assert.equal(
      paperclipAction({ name: "face.jpg", type: "image/jpeg" }),
      "photo",
    );
  });

  it("keeps a pdf on the document path", () => {
    assert.equal(
      paperclipAction({ name: "table.pdf", type: "application/pdf" }),
      "office",
    );
  });
});
