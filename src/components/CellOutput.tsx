/**
 * Cell output, rendered as text on purpose.
 *
 * A notebook output is untrusted: the kernel can return anything the user's code
 * produced. It is shown as text and never as HTML, so an `<img onerror=...>` inside a
 * `print` cannot reach the console's origin or its build-time token.
 *
 * Cloudscape supplies the surrounding layout; the output itself stays a `<pre>` in the
 * monospaced token so a kernel that returns markup is still read as characters.
 */

import Box from "@cloudscape-design/components/box";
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
    return (
      <Box color="text-body-secondary" fontSize="body-s">
        no output
      </Box>
    );
  }
  return (
    <div>
      {outputs.map((output, index) => {
        if (output.kind === "error") {
          return (
            <pre key={index} className="sean-code sean-code--error">
              {output.ename ? `${output.ename}: ` : ""}
              {output.evalue ?? ""}
              {output.traceback && output.traceback.length > 0 ? `\n${output.traceback.join("\n")}` : ""}
            </pre>
          );
        }
        const isErr = output.kind === "stream" && output.name === "stderr";
        return (
          <pre key={index} className={isErr ? "sean-code sean-code--warn" : "sean-code"}>
            {text(output)}
          </pre>
        );
      })}
      {truncated ? (
        <Box color="text-body-secondary" fontSize="body-s">
          output truncated by the kernel&apos;s byte cap
        </Box>
      ) : null}
      {error ? (
        <Box color="text-status-error" fontSize="body-s">
          {error}
        </Box>
      ) : null}
    </div>
  );
}
