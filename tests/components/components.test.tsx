import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { newCell, newNotebook } from "../../src/document.ts";
import { CellList } from "../../src/components/CellList.tsx";
import { NotebookEditor } from "../../src/components/NotebookEditor.tsx";
import { OutputView } from "../../src/components/OutputView.tsx";

function notebook() {
  return newNotebook([
    newCell("markdown", "# Training", "a"),
    { ...newCell("code", "print(1)", "b"), executionCount: 2 },
    newCell("code", "print(2)", "c"),
  ]);
}

test("renders the cells of one window in document order", () => {
  const markup = renderToStaticMarkup(<CellList notebook={notebook()} offset={0} limit={2} />);
  assert.match(markup, /data-total="3"/);
  assert.match(markup, /data-offset="0"/);
  assert.match(markup, /data-cell-id="a"/);
  assert.match(markup, /data-cell-id="b"/);
  assert.ok(!markup.includes('data-cell-id="c"'), "the third cell is outside the window");
  assert.match(markup, /run 2/);
  assert.match(markup, /# Training/);
});

test("an empty notebook says so instead of rendering an empty list", () => {
  const markup = renderToStaticMarkup(<CellList notebook={newNotebook()} offset={0} limit={10} />);
  assert.match(markup, /no cells yet/);
});

test("a window that starts later shows the cells it covers", () => {
  const markup = renderToStaticMarkup(<CellList notebook={notebook()} offset={2} limit={1} />);
  assert.match(markup, /data-cell-id="c"/);
  assert.match(markup, /\[3\]/);
});

test("output html is sanitised before it reaches the DOM", () => {
  const markup = renderToStaticMarkup(
    <OutputView
      output={{
        kind: "rich",
        data: {
          "text/html": '<p onclick="steal()">loss</p><script>alert(1)</script>',
        },
        executionCount: 1,
      }}
    />,
  );
  assert.match(markup, /<p>loss<\/p>/);
  assert.ok(!markup.includes("<script"), markup);
  assert.ok(!markup.includes("onclick"), markup);
  assert.ok(!markup.includes("alert"), markup);
});

test("streams and errors render as text, not markup", () => {
  const stream = renderToStaticMarkup(<OutputView output={{ kind: "stream", name: "stdout", text: "hi\n" }} />);
  assert.match(stream, /sean-output--stdout/);
  assert.match(stream, /hi/);

  const error = renderToStaticMarkup(
    <OutputView output={{ kind: "error", name: "SystemExit", message: "1", traceback: ["line 1"] }} />,
  );
  assert.match(error, /SystemExit: 1/);
  assert.match(error, /line 1/);
});

test("the editor renders its title, cell count and the add button", () => {
  const markup = renderToStaticMarkup(
    <NotebookEditor notebook={notebook()} onChange={() => {}} title="Resnet fine-tune" status="saved" />,
  );
  assert.match(markup, /Resnet fine-tune/);
  assert.match(markup, /3 cells/);
  assert.match(markup, /saved/);
  assert.match(markup, /add cell/);
  assert.match(markup, /data-cell-id="a"/);
});

test("the editor pages a notebook that does not fit one screen", () => {
  const markup = renderToStaticMarkup(
    <NotebookEditor notebook={notebook()} onChange={() => {}} pageSize={2} />,
  );
  assert.match(markup, /show more cells/);
  assert.ok(!markup.includes('data-cell-id="c"'));
});
