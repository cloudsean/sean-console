/**
 * Cell output, rendered as text on purpose.
 *
 * A notebook output is untrusted: the kernel can return anything the user's code
 * produced. It is shown as text and never as HTML, so an `<img onerror=...>` inside a
 * `print` cannot reach the console's origin or its build-time token.
 */

import type { CellOutput as Output } from "../notebook/model";

function text(output: Output): string {
  if (typeof output.text === "string") return output.text;
  if (typeof output.data === "string") return output.data;
  if (output.data === null || output.data === undefined) return "";
  try {
    return JSON.stringify(output.data, null, 2);
  } catch {
    return String(output.data);
  }
}

export function CellOutputView({ outputs, truncated, error }: { outputs: Output[]; truncated: boolean; error?: string }) {
  if (outputs.length === 0 && !error) {
    return <p className="muted small cell__idle">no output</p>;
  }
  return (
    <div className="cell__output">
      {outputs.map((output, index) => {
        if (output.kind === "error") {
          return (
            <pre key={index} className="cell__text cell__text--error">
              {output.ename ? `${output.ename}: ` : ""}
              {output.evalue ?? ""}
              {output.traceback && output.traceback.length > 0 ? `\n${output.traceback.join("\n")}` : ""}
            </pre>
          );
        }
        const isErr = output.kind === "stream" && output.name === "stderr";
        return (
          <pre key={index} className={`cell__text ${isErr ? "cell__text--warn" : ""}`}>
            {text(output)}
          </pre>
        );
      })}
      {truncated ? <p className="muted small">output truncated by the kernel's byte cap</p> : null}
      {error ? <p className="alert cell__alert">{error}</p> : null}
    </div>
  );
}
