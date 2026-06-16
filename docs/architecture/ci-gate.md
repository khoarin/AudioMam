# CI Quality Gate (Sprint 0)

The automated quality gate enforces constitution Principle III (Feature Flags & Zero Regression)
and the Definition of Done: every change to `main` must pass build, tests, and contract validation.

## What the gate runs

The canonical, host-agnostic definition lives at
[`infrastructure/ci/pipeline.yml`](../../infrastructure/ci/pipeline.yml):

1. **backend** — restore, build, and `dotnet test` the .NET solution.
2. **frontend** — `npm ci`, lint, build, and unit-test the web client.
3. **contract** — lint `docs/api/audiomam-api.openapi.yaml` (the OpenAPI source of truth).

## Blocking merges

Merges to `main` MUST be blocked when any job fails. On GitHub
(`https://github.com/khoarin/AudioMam.git`) this is configured via branch protection on `main`:
require the CI status checks to pass and require review before merge.

## Open item — GitHub Actions location vs Principle VI

GitHub Actions requires a workflow file under `.github/workflows/`, but constitution Principle VI
(v1.3.0) mandates all files live under `docs/ src/ apps/ infrastructure/ tests/`. Adopting GitHub
Actions as the runner therefore needs a thin `.github/workflows/ci.yml` mirroring
`infrastructure/ci/pipeline.yml`. This exception MUST be reconciled via a constitution amendment
when the CI host is formally chosen (the host was intentionally deferred — see research.md §13).
Recorded here per Principle VII rather than left silently inconsistent.
