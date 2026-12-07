import assert from "node:assert/strict";
import test from "node:test";
import { RELEASE_VERSION, releaseNotes } from "./releaseNotes.ts";
import { releaseIsUnseen } from "./releaseSeen.ts";

test("editions run newest first, with the dates of 1.1 and 1.0", () => {
  assert.equal(RELEASE_VERSION, "1.1");
  assert.deepEqual(
    releaseNotes.map((note) => note.version),
    ["1.1", "1.0"],
  );
  assert.equal(releaseNotes[0]?.date, "7 декабря 2026");
  assert.equal(releaseNotes[1]?.date, "30 ноября 2026");
  const text = JSON.stringify(releaseNotes);
  assert.doesNotMatch(text, /плотнее|колод|холст|реплик|карточк/);
  for (const note of releaseNotes) {
    assert.ok(note.groups.length >= 4);
    for (const group of note.groups) {
      assert.ok(group.title.trim().length > 0);
      assert.ok(group.items.length >= 1);
      for (const item of group.items) assert.ok(item.trim().length > 0);
    }
  }
});

test("1.1 records the December work and 1.0 keeps the desk", () => {
  const currentText = JSON.stringify(releaseNotes[0]);
  const firstText = JSON.stringify(releaseNotes[1]);
  assert.match(currentText, /разными цветами/);
  assert.match(currentText, /разговор и документ/);
  assert.match(currentText, /шести графиков/);
  assert.match(currentText, /База данных/);
  assert.match(currentText, /только читает/);
  assert.match(firstText, /PDF и Word/);
  assert.match(firstText, /BI система/);
  assert.match(firstText, /слайды/);
});

test("a version is unseen until the stored edition matches it", () => {
  assert.equal(releaseIsUnseen(null, "1.1"), true);
  assert.equal(releaseIsUnseen("1.0", "1.1"), true);
  assert.equal(releaseIsUnseen("1.1", "1.1"), false);
});
