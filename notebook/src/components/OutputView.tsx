import type { Output } from "../document.ts";
import { sanitizeOutput } from "../output.ts";

/**
 * Renders one cell output.
 *
 * Every html-ish mime goes through the sanitiser before it reaches the DOM: kernel output
 * is attacker controlled as soon as the notebook came from anywhere else, and
 * `dangerouslySetInnerHTML` is only as safe as what is handed to it.
 */
export function OutputView({ output }: { readonly output: Output }) {
  switch (output.kind) {
    case "stream":
      return <pre className={`sean-output sean-output--${output.name}`}>{output.text}</pre>;
    case "error":
      return (
        <pre className="sean-output sean-output--error">
          {[`${output.name}: ${output.message}`, ...output.traceback].join("\n")}
        </pre>
      );
    case "rich": {
      const sanitized = sanitizeOutput(output).output;
      if (sanitized.kind !== "rich") {
        return null;
      }
      const html = sanitized.data["text/html"];
      if (html !== undefined) {
        return (
          <div className="sean-output sean-output--html" dangerouslySetInnerHTML={{ __html: html }} />
        );
      }
      const image = sanitized.data["image/png"];
      if (image !== undefined) {
        return (
          <img
            className="sean-output sean-output--image"
            alt="cell output"
            src={`data:image/png;base64,${image.replace(/\s+/g, "")}`}
          />
        );
      }
      return <pre className="sean-output sean-output--text">{sanitized.data["text/plain"] ?? ""}</pre>;
    }
  }
}

export function OutputList({ outputs }: { readonly outputs: readonly Output[] }) {
  if (outputs.length === 0) {
    return null;
  }
  return (
    <div className="sean-outputs">
      {outputs.map((output, index) => (
        <OutputView key={`${output.kind}-${index}`} output={output} />
      ))}
    </div>
  );
}
