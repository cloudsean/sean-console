---
name: design-system
description: "Use when building or restyling UI in sean-console: pages, components, forms, tables or status displays that must match the colours, type, spacing and component rules in docs/design.md."
---

# Design system for sean-console

`docs/design.md` is the source of truth for colours, typography, spacing, radii, shadows,
component anatomy and forbidden patterns. Use its tokens and do not invent new values.

The tokens are implemented once, as CSS custom properties in `src/styles.css`, and
`scripts/check_design.py` fails the build when a rule names a raw colour, radius or
font instead of a token. That check is the reason this skill is enforceable rather than
advisory.

## How to use docs/design.md

1. When sources disagree: the implementation (`src/styles.css`) wins for what is already
   built, then the YAML tokens, then the prose, then anything marked `# inferred`.
2. Reference every value by token name (`{colors.primary}`, `{typography.body-md}`,
   `{rounded.xl}`) — never hardcode hex, px or a font string.
3. Use only the variants listed under `components:`. Do not invent button styles, badge
   variants or card types that are not there.
4. Follow Layout and Shapes for container width, section spacing and which radius goes
   where.
5. Treat Do's and Don'ts as authoritative. If a request conflicts with them, say so
   before overriding.

## Where to look

| Question | Section |
| --- | --- |
| Buttons, inputs, links, badges | Components, Accessibility |
| Page layout, spacing, grid | Layout (max-width 1280px, `{spacing.*}`, 1→3/4 columns) |
| Colour and type choices | Colors, Typography |
| Radius per component | Shapes |
| Copy and labels | Content Style |
| Anything not covered | Known Gaps — ask, do not invent |

## Files to reference

- Tokens: `src/styles.css` (`:root`) — the only place a colour, radius or font may appear.
- Spec: `docs/design.md`.
- Components: `src/components/` — `Shell.tsx` (layout, `PageHeader`, `EmptyState`)
  and `MetricCard.tsx` are the canonical primitives; status is `StatusPill.tsx`.
- Pages that already comply: `src/pages/Accounts.tsx`.

When these files disagree with the spec, the files win and the spec should be corrected.

## Output contract

**Must:**

- Use all colours, radii, spacing and type by token name.
- Give every interactive component (`button-primary`, `button-secondary`, `input-field`,
  `link`) hover, focus-visible and disabled states. A component with only a default state
  is incomplete.
- Cover loading, empty and error states for anything that displays data; use
  `{colors.error}` and `{components.badge-error}` for error patterns.
- Apply `{rounded.xl}` to content cards, `{rounded.lg}` to primary buttons, and
  `{rounded.md}` to inputs and secondary buttons. Do not flatten or mix these.
- Use `{typography.body-sm}` (monospaced) for code blocks and technical output.
- Spend visual emphasis on `{colors.primary}` for the headline action; keep everything
  around it quiet with `{colors.outline}` borders and `{colors.surface}` backgrounds.
- Pair every state colour with a text label: a coloured pill with no word in it is not a
  status.

**Must NOT:**

- Use `{colors.accent}` on buttons. It is for inline text links only.
- Invent colours, fonts, radii or spacing outside the tokens.
- Use framework utility defaults where a brand token exists.
- Add emoji, filler text or marketing copy.
- Rewrite page copy, button labels, headings or navigation items.
- Change information architecture as a side effect of styling.

## When in doubt

- Ask before inventing a token or variant the spec does not define.
- Make every interactive target at least 44×44px on touch; `styles.css` does this with a
  `@media (pointer: coarse)` rule rather than by inflating the desktop anatomy.
- Use matching mobile input types (`email`, `tel`, `number`).
- Never convey state by colour alone.
- Tokens marked `# inferred` are approximations.

## Self-check before output

- Every colour, radius, spacing value and shadow maps to a named token; nothing raw.
- Every interactive element has hover, focus-visible and disabled states.
- Text contrast is at least 4.5:1 (3:1 for large text).
- At phone width the layout is a single column.
- Nothing from Known Gaps was invented; copy and information architecture are untouched.
- `python3 scripts/check_design.py` passes.
