# 0004: Changes reach main through pull requests

Date: 2026-12-03. Status: accepted (owner decision).

## Context
`engineering.md` asks for branch protection that requires green gates.

## Decision
`main` accepts changes only through a pull request whose `gates` check passed on an up-to-date branch. This
also applies to admins. Force pushes and deletion are blocked. No approving review is required, since there
is one maintainer. Agents open pull requests and the owner merges them.

## Consequences
A one-line fix also needs a branch and a CI run.

## How to reverse
Repository settings, Branches, remove the rule for `main`.
