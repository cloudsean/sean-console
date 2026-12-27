/**
 * CodeMirror 6 bound to a React value.
 *
 * The editor is the one surface Cloudscape has no component for, so it sits inside a
 * Cloudscape container and takes its border, radius and monospaced face from the
 * tokens in `src/styles.css` rather than a bundled dark theme.
 *
 * The editor owns its own document while it has focus, so the component pushes the
 * value in only when it actually differs; replacing the state on every keystroke would
 * move the cursor and break IME composition. Running a cell is a keymap binding here so
 * Shift-Enter works without the page listening on the whole window.
 */

import { useEffect, useRef } from "react";
import { basicSetup } from "codemirror";
import { EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { python } from "@codemirror/lang-python";

interface Props {
  value: string;
  onChange: (value: string) => void;
  onRun: () => void;
  label: string;
  readOnly?: boolean;
}

export function CellEditor({ value, onChange, onRun, label, readOnly = false }: Props) {
  const host = useRef<HTMLDivElement | null>(null);
  const view = useRef<EditorView | null>(null);
  const change = useRef(onChange);
  const run = useRef(onRun);
  const initial = useRef(value);

  change.current = onChange;
  run.current = onRun;

  useEffect(() => {
    if (!host.current) return;
    const state = EditorState.create({
      doc: initial.current,
      extensions: [
        basicSetup,
        python(),
        EditorView.lineWrapping,
        EditorState.readOnly.of(readOnly),
        Prec.highest(
          keymap.of([
            {
              key: "Shift-Enter",
              run: () => {
                run.current();
                return true;
              },
            },
            {
              key: "Mod-Enter",
              run: () => {
                run.current();
                return true;
              },
            },
          ]),
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) change.current(update.state.doc.toString());
        }),
        EditorView.contentAttributes.of({ "aria-label": label, spellcheck: "false" }),
      ],
    });
    const created = new EditorView({ state, parent: host.current });
    view.current = created;
    return () => {
      created.destroy();
      view.current = null;
    };
  }, [label, readOnly]);

  useEffect(() => {
    const current = view.current;
    if (!current) return;
    const text = current.state.doc.toString();
    if (text === value) return;
    current.dispatch({ changes: { from: 0, to: text.length, insert: value } });
  }, [value]);

  return <div className="sean-cell-editor" ref={host} />;
}
