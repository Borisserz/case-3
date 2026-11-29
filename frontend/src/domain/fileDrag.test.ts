import assert from "node:assert/strict";
import { test } from "node:test";
import { isExternalFileDrag } from "./fileDrag";

test("OS file drag shows the drop overlay", () => {
  assert.equal(
    isExternalFileDrag({
      types: ["Files", "application/x-moz-file"],
    } as DataTransfer),
    true,
  );
});

test("in-app slide reorder does not show the drop overlay", () => {
  assert.equal(
    isExternalFileDrag({ types: ["text/plain"] } as DataTransfer),
    false,
  );
});

test("empty transfer is not a file drag", () => {
  assert.equal(isExternalFileDrag(null), false);
  assert.equal(
    isExternalFileDrag({ types: [] } as unknown as DataTransfer),
    false,
  );
});
