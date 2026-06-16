# Quickstart & Validation: Project Framework & Infrastructure (Sprint 0)

A run/validation guide proving the Sprint 0 foundation works end to end. Implementation details
live in `tasks.md` and the code; this file is how you *verify* the feature. References:
[plan.md](plan.md), [data-model.md](data-model.md),
[contracts/audiomam-api.openapi.yaml](contracts/audiomam-api.openapi.yaml).

## Prerequisites

- Docker + Docker Compose
- .NET 10 SDK (back-end dev), Node.js 20 LTS (web dev) — only for running outside containers
- A configured hardcoded credential (via environment/config), e.g. `AUTH__USERNAME`,
  `AUTH__PASSWORD`

## Bring the stack up

```bash
# From repo root — builds and starts api + web containers
docker compose -f infrastructure/docker/docker-compose.yml up --build
```

Expected: the API and web client start; the API logs a structured startup line. If a required
setting is missing, the API fails fast with an explicit, diagnosable startup error (Edge Case).

## Validation scenarios

Each maps to spec acceptance criteria / success criteria.

### 1. Authenticated sample operation (User Story 1 → SC-001, SC-003)

1. Open the web client, sign in with the configured credential.
2. Trigger the sample operation.
3. **Expected**: a valid `SampleResult` is shown within 5 seconds (SC-003).

API-level check:

```bash
# Sign in (stores session cookie)
curl -i -c cookies.txt -X POST http://localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"<user>","password":"<pass>"}'    # expect 204 + Set-Cookie

# Call the protected sample operation
curl -s -b cookies.txt http://localhost:8080/api/sample   # expect 200 + JSON SampleResult
```

### 2. Auth is enforced (User Story 1 scenarios 2–3)

```bash
curl -i -X POST http://localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' -d '{"username":"x","password":"y"}'   # expect 401

curl -i http://localhost:8080/api/sample    # no cookie → expect 401
```

### 3. Diagnosable failures (User Story 3 → SC-004)

- Trigger a deliberate error (e.g., make the stubbed dependency unavailable).
- **Expected**: a graceful, non-technical message to the user, and a structured log entry with
  timestamp, context, and `correlationId`. The same `correlationId` appears in the response
  `Problem.correlationId` and the log.

### 4. Health / readiness (FR-014)

```bash
curl -s http://localhost:8080/api/health/live    # expect 200 healthy
curl -s http://localhost:8080/api/health/ready   # expect 200 ready; 503 not-ready if a dep is down
```

### 5. Internationalization (FR-013 → SC-008) — localization is front-end only

- Switch the web UI between English and Vietnamese; labels change and Vietnamese diacritics render
  correctly. Error keys returned by the API (e.g., `auth.invalid_credentials`) are mapped to
  localized text by the client.
- **UTF-8 round-trip (back-end responsibility)**: submit Vietnamese text with diacritics through the
  API and read it back; it must return byte-for-byte intact with no corruption. The back-end itself
  returns no translated strings — only stable, locale-independent codes.

### 6. Repository structure & API contract (FR-001, FR-010 → SC-005)

- Confirm top-level `docs/ src/ apps/ infrastructure/` exist, with
  `docs/api/audiomam-api.openapi.yaml` present.
- **Expected**: the running API's generated OpenAPI matches the committed contract (the CI gate
  enforces this).

### 7. Quality gate & feature flags (User Story 2 → SC-002; FR-008)

- Open a change that breaks a test → CI gate fails and blocks merge to `main`.
- Open a passing change → gate is green and merge is allowed.
- Toggle a feature flag off → the corresponding unfinished UI is hidden.

### 8. Concurrency baseline (SC-007)

- Run a light load of 10 concurrent authenticated sample-operation calls.
- **Expected**: all succeed with no errors or noticeable degradation.

## Definition of Done check (constitution)

- [ ] Runs end-to-end on staging (scenarios 1–8)
- [ ] ≥1 automated test + 1 manual scenario for the authenticated sample path (FR-009)
- [ ] Regression suite green; CI gate blocks failing merges
- [ ] Documentation synced: `docs/api/` OpenAPI present and matching; architecture notes updated
      (constitution VII)
