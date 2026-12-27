---
name: design-system
description: "Use when building or restyling UI in sean-console: pages, components, forms, tables or status displays that must be assembled from Cloudscape Design System components as docs/design.md specifies."
---

# Design system for sean-console

The console renders Cloudscape (`@cloudscape-design/components`) with its visual refresh
global stylesheet. `docs/design.md` says which component serves which need, which tokens
the console still owns, and what is refused.

The stylesheet is imported once, in `src/main.tsx`:

```ts
import "@cloudscape-design/global-styles/index.css";
```

`scripts/check_design.py` fails the build when a page renders no Cloudscape component,
imports a library Cloudscape replaced (icons, charts, animation, a bundled editor theme),
restyles `.awsui-*` internals, or names a raw colour, radius or font outside the token
block. That check is the reason this skill is enforceable rather than advisory.

## How to use it

1. Reach for a Cloudscape component before writing markup: `AppLayout`, `ContentLayout`,
   `Container`, `Header`, `ColumnLayout`, `Table`, `Form`, `FormField`, `Input`, `Select`,
   `Checkbox`, `Button`, `StatusIndicator`, `Alert`, `Flashbar`, `Tabs`, `CopyToClipboard`,
   `BarChart`, `Box`, `SpaceBetween`.
2. Lay a page out as `ContentLayout header={…}` → `SpaceBetween size="l"` → components.
   Do not invent a page frame.
3. Pass data through props — `columnDefinitions`, `selectedItems`, `onSelectionChange`,
   `loading`, `empty` — instead of slicing the component with CSS.
4. Keep the values Cloudscape does not own in the token block of `src/styles.css`:
   families, the spacing scale and the code-block surfaces. Nothing else belongs there.
5. When a component's API cannot express the need, say so before adding CSS: a `.awsui-*`
   override is refused by the check and breaks on the next visual refresh.

## Where to look

| Question | Section in docs/design.md |
|---|---|
| Which component for tables, forms, status, actions | Component map |
| What the console still owns | Tokens the console still owns |
| Rules a review will hold you to | Rules |
| Anything not covered | Known gaps — ask, do not invent |

## Files to reference

- Global styles import: `src/main.tsx`.
- Local tokens and the two code surfaces: `src/styles.css`.
- Shell: `src/components/Shell.tsx` (`Shell`, `PageHeader`, `EmptyState`).
- Status: `src/components/StatusPill.tsx` — a `StatusIndicator` that always keeps its word.
- Metrics: `src/components/MetricCard.tsx` — key label over value, for `text-grid`.
- Logs: `src/components/EventList.tsx` — an embedded `Table`, monospaced cells.
- The one sanctioned exception: `src/components/CellEditor.tsx` (CodeMirror inside a
  Cloudscape container).

## Output contract

**Must:**

- Assemble every page and component from Cloudscape components.
- Give data four states: `loading`/`loadingText`, `empty`, `Alert type="error"`, ready.
- Convey state with a `StatusIndicator` that carries a word.
- Keep one `primary` action per container; everything else is `normal` or a link.
- Render identifiers, endpoints and technical output in the monospaced token
  (`.sean-mono` or `Box variant="code"`), and kernel output as text.
- Label seeded data through the shell's `Flashbar`.

**Must NOT:**

- Import `lucide-react`, `recharts`, `motion/react` or a bundled editor theme; Cloudscape
  and CodeMirror's default light theme are what the console uses.
- Style `.awsui-*` classes, or add a colour, radius or shadow outside the token block.
- Rewrite page copy, button labels, headings or navigation items.
- Change the information architecture — five pages, five navigation items — as a side
  effect of styling.
- Present seeded data as live.

## Self-check before output

- Every page imports from `@cloudscape-design/components` (except `CellEditor.tsx`).
- Every data surface has loading, empty and error states.
- Every status has a label beside its colour.
- No raw colour, radius or font outside `:root` in `styles.css`.
- No `.awsui-` selector anywhere in `src/`.
- Token or copy untouched beyond the change at hand.
- `python3 scripts/check_design.py` and `python3 scripts/check.py` pass.
