import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  readStorage,
  readStorageJson,
  removeStorage,
  writeStorage,
  writeStorageJson,
  type StorageLike,
} from "./storage.ts";

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe("shared/storage", () => {
  it("reads, writes, and removes string values safely", () => {
    const store = makeMemoryStorage();
    assert.equal(readStorage("k", store), null);
    assert.equal(writeStorage("k", "val", store), true);
    assert.equal(readStorage("k", store), "val");
    assert.equal(removeStorage("k", store), true);
    assert.equal(readStorage("k", store), null);
  });

  it("serializes JSON and falls back cleanly on invalid JSON", () => {
    const store = makeMemoryStorage();
    assert.equal(writeStorageJson("cfg", { palette: "atelier" }, store), true);
    assert.deepEqual(readStorageJson("cfg", { palette: "fallback" }, store), {
      palette: "atelier",
    });

    store.setItem("broken", "{not json");
    assert.deepEqual(readStorageJson("broken", [1, 2], store), [1, 2]);
  });

  it("swallows storage errors in restricted/private environments", () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    assert.equal(readStorage("x", throwing), null);
    assert.equal(writeStorage("x", "1", throwing), false);
    assert.equal(removeStorage("x", throwing), false);
    assert.deepEqual(readStorageJson("x", { ok: false }, throwing), { ok: false });
  });
});
