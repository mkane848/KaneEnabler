# Security Policy

## Reporting a vulnerability

Please report a security problem in KaneEnabler privately rather than in a public issue.

Use [GitHub's private vulnerability reporting](https://github.com/mkane848/KaneEnabler/security/advisories/new)
(the **Security** tab, then **Report a vulnerability**). It opens a private conversation with the
maintainer where you can share details before a fix ships.

Please include:

- What the problem is and what it could let someone do.
- Which app it affects (`apps/*`) and how to reproduce it.
- Any logs, screenshots or versions that help.

## Scope

In scope: the code in this repository, including every app under `apps/`, the shared packages under
`packages/`, the scripts, the Supabase migrations and the deploy configuration (`render.yaml`).

Out of scope: problems in Scryfall, Archidekt, TCGdex or other services the apps read from, and
problems in third-party dependencies with no KaneEnabler-specific way to exploit them. Please report
those to their own maintainers.

## Response

This is a personal project maintained on a best-effort basis, with no formal response time. Reports
that could expose credentials, user data or the database are handled first.

Only the latest code on `main` is supported.
