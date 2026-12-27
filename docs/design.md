---
system: Cloudscape Design System
package: "@cloudscape-design/components"
version: 3.0.1442
global-styles: "@cloudscape-design/global-styles 1.0.73"
theme: light (visual refresh)
owner: "@cloudsean/notebook-frontend"
---

## Overview

sean-console is an operator console: an operator reads a lot of state, scans tables, and
makes a small number of deliberate changes (start a serving, drain an account, run a
cell). The interface is therefore **Cloudscape**: the AWS open-source design system, whose
visual refresh supplies the colour, type scale, spacing, radii, elevation and component
anatomy, so a page is assembled from documented components instead of hand-rolled widgets.

Cloudscape is a dependency, not a starting point. This file says which of its components
the console uses for what, what the console still owns (three tokens and one editor), and
what is refused.

## Where the design comes from

| Layer | Source | Who may change it |
|---|---|---|
| Colour, radii, elevation, type scale, component anatomy | `@cloudscape-design/global-styles/index.css`, imported once in `src/main.tsx` | nobody locally — it is the vendor's visual refresh |
| Cloudscape component markup and states | `@cloudscape-design/components` | consumed through props only |
| The console's own tokens — families, spacing scale, code surfaces | `:root` in `src/styles.css` | this repository, in one block |
| Layout composition | `AppLayout`, `ContentLayout`, `ColumnLayout`, `Grid`, `SpaceBetween` | pages, in that order of preference |

`scripts/check_design.py` enforces the boundary: no page may render without a Cloudscape
component, no file may import the libraries Cloudscape replaced, and no rule outside the
token block may name a colour, a radius or a font.

## Tokens the console still owns

`src/styles.css` keeps exactly two kinds of token, because Cloudscape does not ship them
in a form the console can consume:

- **Families** — `--font-heading`, `--font-body` (`Inter`), `--font-mono`
  (`Source Code Pro`). All three are self-hosted from `public/fonts` by `src/fonts.css`;
  a font CDN is refused. Cloudscape's own family is replaced on `body` so the console and
  its code blocks read as one product.
- **Surfaces and scale** — `--space-xs` … `--space-2xl`, `--radius-card`, and the code
  block's background, border and two text tones. They exist for the two surfaces
  Cloudscape has no component for: a `<pre>` of kernel output and the CodeMirror host.

Anything else — a button colour, a table border, a status hue — is Cloudscape's, reached
through a component prop and never through CSS.

## Component map

| Need | Use | Not |
|---|---|---|
| Application chrome, responsive navigation, notifications region | `AppLayout` + `TopNavigation` + `SideNavigation` | a hand-built sidebar |
| Page frame and title | `ContentLayout` with `Header variant="h1"` | `<h1>` plus a div |
| Grouping a form or a panel | `Container` with `Header variant="h2"` | a bordered div |
| A row of numbers | `ColumnLayout variant="text-grid"` + `Box variant="awsui-key-label"` / `awsui-value-large` | cards with shadows |
| Collections: jobs, servings, accounts, metric series, log lines | `Table` (`columnDefinitions`, `trackBy`, `loading`, `empty`, `selectionType="single"` where a row drives a panel) | an HTML table |
| Any state, anywhere | `StatusIndicator` with the state **word** as its child | a coloured dot |
| Forms | `Form` + `FormField` (label, `description`, `constraintText`) + `Input`/`Select`/`Checkbox` | bare inputs |
| Actions | `Button` — `primary` for the one headline action, `normal` for the rest, `inline-link`/`inline-icon` inside a table row | a styled `<button>` |
| One-shot outcomes and refusals | `Alert` (`success`, `error`, `warning`) | a coloured paragraph |
| Cross-page warnings (seeded data) | `Flashbar` in the `AppLayout` notifications region | a badge in the sidebar |
| A value an operator must copy now | `CopyToClipboard` next to the value | plain text |
| Two ways to do one thing | `Tabs` | toggle buttons |
| Numbers over categories | `BarChart` | a charting library |
| Monospaced identifiers, ids, endpoints | `.sean-mono`, or `Box variant="code" display="inline"` | a new font stack |

## Rules

1. **Status is a word.** Every `StatusIndicator` carries its label; colour is the second
   signal, never the only one.
2. **One headline action per container.** It is `Button variant="primary"`; everything
   else is `normal` or a link. Two primaries in one container is a hierarchy bug.
3. **Data always has four states.** Loading (`Table loading` + `loadingText`), empty
   (`Table empty` with a sentence that says what to do), error (`Alert type="error"` with
   the service's own message), and ready. A table with only the ready state is incomplete.
4. **Seeded data is labelled.** When a service does not answer, the page falls back to
   `src/api/demo.ts` and the shell's `Flashbar` names the source. Nothing seeded is
   presented as live.
5. **Copy and information architecture are not styling.** Page titles, button labels,
   column headers and navigation items belong to the product, not to a restyle.
6. **Cloudscape is consumed, not repainted.** No rule may target a `.awsui-*` class, and
   no component gets a bespoke colour. If a component cannot say what is needed, add a
   Cloudscape component or say so in the pull request — do not reach past the API.
7. **Technical output is text.** Kernel output and a serving's log are `<pre>` in the
   monospaced token. Untrusted output is never rendered as HTML.
8. **The editor is the one exception.** Cloudscape has no notebook cell editor, so
   `src/components/CellEditor.tsx` mounts CodeMirror inside a Cloudscape container: it
   takes its border, radius and family from the tokens, and its chrome from the
   container. It is the only file allowed to render without a Cloudscape component.

## Known gaps

- Cloudscape has no log viewer and no notebook cell. Both are composed here: a `Table`
  for job log lines, a `Container` plus CodeMirror for a cell.
- Cloudscape's dark mode is not enabled. The console renders the light visual refresh and
  `index.html` declares `color-scheme: light`; enabling dark mode means applying
  `applyMode(DarkMode)` in `main.tsx` and re-checking every `Box` colour usage.
- Cloudscape ships no number animation. Metrics render their value; nothing counts up.
- Where this file is silent, use the closest Cloudscape component and say so in the pull
  request rather than inventing a variant.
