import assert from "node:assert/strict";
import { test } from "node:test";

import { sanitizeHtml, sanitizeNotebook, sanitizeOutput } from "../../src/output.ts";
import { newCell, newNotebook } from "../../src/document.ts";

test("keeps the markup a table and a code block need", () => {
  const result = sanitizeHtml(
    '<table><thead><tr><th colspan="2">Loss</th></tr></thead><tbody><tr><td>0.4</td><td><code>ok</code></td></tr></tbody></table>',
  );
  assert.deepEqual(result.blocked, []);
  assert.equal(
    result.html,
    '<table><thead><tr><th colspan="2">Loss</th></tr></thead><tbody><tr><td>0.4</td><td><code>ok</code></td></tr></tbody></table>',
  );
});

test("drops a script and the code inside it", () => {
  const result = sanitizeHtml("<p>before</p><script>alert('pwned')</script><p>after</p>");
  assert.equal(result.html, "<p>before</p><p>after</p>");
  assert.ok(result.blocked.includes("script"));
  assert.ok(!result.html.includes("alert"));
});

test("drops an event handler and every attribute it does not allow", () => {
  const result = sanitizeHtml('<img src="https://example.test/plot.png" onerror="alert(1)" style="color:red">');
  assert.equal(result.html, '<img src="https://example.test/plot.png">');
  assert.ok(result.blocked.includes("img[onerror]"));
  assert.ok(result.blocked.includes("img[style]"));
});

test("refuses a javascript url and keeps a plain link", () => {
  const hostile = sanitizeHtml('<a href="javascript:alert(1)">click</a>');
  assert.equal(hostile.html, "<a>click</a>");
  assert.ok(hostile.blocked.includes("a[href]"));

  const disguised = sanitizeHtml('<a href="java\nscript:alert(1)">click</a>');
  assert.equal(disguised.html, "<a>click</a>");

  const safe = sanitizeHtml('<a href="https://sean.cloud/jobs/1" title="job">job</a>');
  assert.equal(safe.html, '<a href="https://sean.cloud/jobs/1" title="job">job</a>');
});

test("drops an iframe with its content and blocks a data url that is not an image", () => {
  const frame = sanitizeHtml('<iframe src="https://evil.test"><p>fallback</p></iframe>');
  assert.equal(frame.html, "");
  assert.ok(frame.blocked.includes("iframe"));

  const html = sanitizeHtml('<img src="data:text/html;base64,PHNjcmlwdD4=">');
  assert.equal(html.html, "<img>");
  assert.ok(html.blocked.includes("img[src]"));

  const image = sanitizeHtml('<img src="data:image/png;base64,iVBORw0KGgo=" alt="plot">');
  assert.equal(image.html, '<img src="data:image/png;base64,iVBORw0KGgo=" alt="plot">');
});

test("escapes a stray angle bracket instead of letting it open a tag", () => {
  const result = sanitizeHtml("<p>1 < 2 and 3 > 2</p>");
  assert.equal(result.html, "<p>1 &lt; 2 and 3 &gt; 2</p>");
  assert.deepEqual(result.blocked, []);
});

test("sanitises the html mime of a rich output and leaves the rest alone", () => {
  const result = sanitizeOutput({
    kind: "rich",
    data: {
      "text/plain": "<b>42</b>",
      "text/html": "<b onclick=\"steal()\">42</b>",
      "image/svg+xml": "<svg><script>alert(1)</script></svg>",
    },
    executionCount: 1,
  });
  assert.equal(result.output.kind, "rich");
  if (result.output.kind === "rich") {
    assert.equal(result.output.data["text/html"], "<b>42</b>");
    assert.equal(result.output.data["text/plain"], "<b>42</b>");
    assert.equal(result.output.data["image/svg+xml"], "");
  }
  assert.ok(result.blocked.some((entry) => entry.startsWith("text/html:")));
  assert.ok(result.blocked.some((entry) => entry.startsWith("image/svg+xml:")));
});

test("sanitises every cell output of a notebook and names what it blocked", () => {
  const notebook = newNotebook([
    {
      ...newCell("code", "display_html()", "cell-1"),
      outputs: [{ kind: "rich", data: { "text/html": "<script>x</script><p>ok</p>" }, executionCount: null }],
    },
    { ...newCell("code", "print(1)", "cell-2"), outputs: [{ kind: "stream", name: "stdout", text: "1\n" }] },
  ]);
  const result = sanitizeNotebook(notebook);
  const first = result.notebook.cells[0];
  assert.equal(first?.outputs.length, 1);
  const output = first?.outputs[0];
  assert.equal(output?.kind === "rich" ? output.data["text/html"] : "", "<p>ok</p>");
  assert.deepEqual(result.notebook.cells[1]?.outputs, [{ kind: "stream", name: "stdout", text: "1\n" }]);
  assert.ok(result.blocked.includes("cell-1:text/html:script"));
});

test("drops an unquoted handler, an uppercase tag and an entity-encoded url", () => {
  const unquoted = sanitizeHtml("<img src=x onerror=alert(1)>");
  assert.equal(unquoted.html, '<img src="x">');
  assert.ok(unquoted.blocked.includes("img[onerror]"));

  const uppercase = sanitizeHtml("<SCRIPT>alert(1)</SCRIPT>text");
  assert.equal(uppercase.html, "text");
  assert.ok(uppercase.blocked.includes("script"));

  const encoded = sanitizeHtml('<a href="&#106;avascript:alert(1)">x</a>');
  assert.equal(encoded.html, "<a>x</a>");
  assert.ok(encoded.blocked.includes("a[href]"));

  const svg = sanitizeHtml('<svg onload="alert(1)"><circle r="1"/></svg>');
  assert.equal(svg.html, "");
  assert.ok(svg.blocked.includes("svg"));
});
