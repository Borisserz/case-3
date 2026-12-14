import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizeHtml } from "./sanitizeHtml.ts";

describe("sanitizeHtml", () => {
  it("strips script tags and inline event handlers", () => {
    const clean = sanitizeHtml(
      '<p onclick="alert(1)">Hello</p><script>alert(2)</script><img src=x onerror="alert(3)">',
    );
    assert.equal(clean.includes("<script"), false);
    assert.equal(clean.includes("onclick"), false);
    assert.equal(clean.includes("onerror"), false);
    assert.equal(clean.includes("Hello"), true);
  });

  it("neutralizes javascript: URLs and preserves safe markdown/table html", () => {
    const clean = sanitizeHtml(
      '<a href="javascript:alert(1)">bad</a><table><tbody><tr><td>42%</td></tr></tbody></table>',
    );
    assert.equal(clean.includes("javascript:"), false);
    assert.equal(clean.includes("<td>42%</td>"), true);
  });
});
