# Contributing to sean-notebook

## Workflow

1. Open an issue describing the change and its contract impact.
2. Branch from the default branch: `feat/<topic>` or `fix/<topic>`.
3. Keep the diff inside this component. Land contract changes in `sean-spec`
   first, in a separate PR.
4. Fill in the pull request template. A PR without verification evidence is not
   reviewed.
5. Squash merge. Never force-push a shared branch.

## Quality gates

Format, lint, typecheck, unit tests and contract-compatibility checks must pass.
Real GPU or real provider tests are opt-in and budget-limited.

## Review

The owning team reviews. Approval from the owner is required before any change to
authentication, spend, or data-deletion behaviour.
