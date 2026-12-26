# Security policy — sean-notebook

## Reporting

Report vulnerabilities privately through GitHub Security Advisories for this
repository. Do not open a public issue.

## Non-negotiables

- No credentials in source, config, logs, images or notebook output.
- Tenant isolation on every resource access.
- Short-lived, scoped tokens for workers and agents.
- Untrusted code requires a verified isolation boundary; co-locating an agent
  with arbitrary user code is not a security boundary.
- Provider terms and quotas are respected; migration is never used to bypass
  provider limits.

## Scope

This policy covers sean-notebook only.
