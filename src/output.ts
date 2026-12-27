import type { Cell, Notebook, Output } from "./document.ts";

/**
 * The tags a notebook output may keep. Everything else is dropped, and the content of
 * the tags that can execute is dropped with them: a kernel output is attacker
 * controlled as soon as the code in the notebook came from anywhere else, and this
 * package renders it inside the console.
 */
const ALLOWED_TAGS = new Set([
  "a", "abbr", "b", "blockquote", "br", "caption", "code", "dd", "del", "details", "div",
  "dl", "dt", "em", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr",
  "i", "img", "ins", "kbd", "li", "mark", "ol", "p", "pre", "q", "s", "samp", "small",
  "span", "strong", "sub", "summary", "sup", "table", "tbody", "td", "tfoot", "th",
  "thead", "tr", "u", "ul", "var",
]);

const VOID_TAGS = new Set(["br", "hr", "img"]);

const CONTENT_BLOCKING_TAGS = new Set([
  "script", "style", "iframe", "object", "embed", "noscript", "template", "svg", "math", "form",
]);

const ALLOWED_ATTRIBUTES = new Set([
  "alt", "class", "colspan", "datetime", "height", "href", "rowspan", "src", "title", "width",
]);

const ALLOWED_PROTOCOLS = ["http://", "https://", "mailto:", "#", "/", "./", "../"];

const IMAGE_DATA_PREFIXES = ["data:image/png;", "data:image/jpeg;", "data:image/jpg;", "data:image/gif;", "data:image/webp;"];

export interface Sanitized {
  readonly html: string;
  readonly blocked: readonly string[];
}

/** Renders untrusted kernel HTML, keeping the tags that cannot run and dropping the rest. */
export function sanitizeHtml(input: string): Sanitized {
  const blocked: string[] = [];
  const out: string[] = [];
  const tagPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let cursor = 0;
  let match = tagPattern.exec(input);
  while (match !== null) {
    const before = input.slice(cursor, match.index);
    if (before !== "") {
      out.push(escapeStray(before));
    }
    const closing = match[1] === "/";
    const name = (match[2] ?? "").toLowerCase();
    const rawAttributes = match[3] ?? "";
    const selfClosing = match[4] === "/";
    cursor = match.index + match[0].length;

    if (CONTENT_BLOCKING_TAGS.has(name)) {
      blocked.push(`${closing ? "/" : ""}${name}`);
      if (!closing) {
        const endPattern = new RegExp(`</${name}\\s*>`, "i");
        const rest = input.slice(cursor);
        const end = rest.search(endPattern);
        if (end >= 0) {
          cursor += end + (rest.slice(end).match(endPattern)?.[0].length ?? 0);
          tagPattern.lastIndex = cursor;
        }
      }
      match = tagPattern.exec(input);
      continue;
    }

    if (!ALLOWED_TAGS.has(name)) {
      blocked.push(`${closing ? "/" : ""}${name}`);
      match = tagPattern.exec(input);
      continue;
    }

    if (closing) {
      if (!VOID_TAGS.has(name)) {
        out.push(`</${name}>`);
      }
      match = tagPattern.exec(input);
      continue;
    }

    const attributes: string[] = [];
    for (const attribute of parseAttributes(rawAttributes)) {
      const key = attribute.name.toLowerCase();
      if (!ALLOWED_ATTRIBUTES.has(key)) {
        blocked.push(`${name}[${key}]`);
        continue;
      }
      if ((key === "href" || key === "src") && !safeUrl(attribute.value, name)) {
        blocked.push(`${name}[${key}]`);
        continue;
      }
      attributes.push(`${key}="${escapeAttribute(attribute.value)}"`);
    }
    const rendered = attributes.length > 0 ? `<${name} ${attributes.join(" ")}` : `<${name}`;
    out.push(VOID_TAGS.has(name) || selfClosing ? `${rendered}>` : `${rendered}>`);
    match = tagPattern.exec(input);
  }
  const tail = input.slice(cursor);
  if (tail !== "") {
    out.push(escapeStray(tail));
  }
  return { html: out.join(""), blocked };
}

interface Attribute {
  readonly name: string;
  readonly value: string;
}

function parseAttributes(raw: string): Attribute[] {
  const attributes: Attribute[] = [];
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match = pattern.exec(raw);
  while (match !== null) {
    const value = match[3] ?? match[4] ?? match[5] ?? "";
    attributes.push({ name: match[1] ?? "", value });
    match = pattern.exec(raw);
  }
  return attributes;
}

function safeUrl(value: string, tag: string): boolean {
  const normalised = value.replace(/[\u0000-\u0020\u007f]+/g, "").toLowerCase();
  if (normalised.startsWith("javascript:") || normalised.startsWith("vbscript:")) {
    return false;
  }
  if (normalised.startsWith("data:")) {
    return tag === "img" && IMAGE_DATA_PREFIXES.some((prefix) => normalised.startsWith(prefix));
  }
  return ALLOWED_PROTOCOLS.some((protocol) => normalised.startsWith(protocol)) || !normalised.includes(":");
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeStray(text: string): string {
  return text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface SanitizedOutput {
  readonly output: Output;
  readonly blocked: readonly string[];
}

/** Sanitises the html-ish mime types of a display or result output. */
export function sanitizeOutput(output: Output): SanitizedOutput {
  if (output.kind !== "rich") {
    return { output, blocked: [] };
  }
  const blocked: string[] = [];
  const data: Record<string, string> = {};
  for (const [mime, value] of Object.entries(output.data)) {
    if (mime === "text/html" || mime === "image/svg+xml") {
      const result = sanitizeHtml(value);
      blocked.push(...result.blocked.map((entry) => `${mime}:${entry}`));
      data[mime] = result.html;
      continue;
    }
    data[mime] = value;
  }
  return { output: { ...output, data }, blocked };
}

export interface SanitizedNotebook {
  readonly notebook: Notebook;
  readonly blocked: readonly string[];
}

/** Sanitises every rendered output of a notebook before a single cell is mounted. */
export function sanitizeNotebook(notebook: Notebook): SanitizedNotebook {
  const blocked: string[] = [];
  const cells: Cell[] = notebook.cells.map((cell) => {
    if (cell.outputs.length === 0) {
      return cell;
    }
    const outputs = cell.outputs.map((output) => {
      const result = sanitizeOutput(output);
      blocked.push(...result.blocked.map((entry) => `${cell.id}:${entry}`));
      return result.output;
    });
    return { ...cell, outputs };
  });
  return { notebook: { ...notebook, cells }, blocked };
}
