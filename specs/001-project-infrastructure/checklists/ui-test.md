# Manual UI Test Checklist — Sprint 0 Foundation

**Purpose**: Let a user validate the feature in the real UI (constitution Development Workflow).
**Feature**: [spec.md](../spec.md)

## Setup

- [ ] Start the back-end: from `src/`, `dotnet run --project AudioMam.Api` (or `docker compose -f infrastructure/docker/docker-compose.yml up`).
- [ ] Start the web client: from `apps/web/`, `pnpm dev`, then open http://localhost:5173.
- [ ] Default credentials (Sprint 0): username `admin`, password `ChangeMe!Sprint0`.

## US1 — Authenticated access (P1)

- [ ] The sign-in screen is shown when not authenticated.
- [ ] Entering the correct username/password and clicking **Sign in** moves you past sign-in.
- [ ] Clicking **Run sample operation** shows a **Result: pong** value.
- [ ] Entering a wrong password shows an inline error message (not a crash).
- [ ] Clicking **Sign out** returns you to the sign-in screen; the sample operation is no longer reachable.

## US3 — Diagnosable failures (P2)

- [ ] With the back-end stopped, **Run sample operation** shows a graceful error message (no raw stack trace / no blank page).
- [ ] (Optional, dev) Hitting an erroring endpoint returns a friendly message and the response carries an `X-Correlation-Id` header.

## Internationalization (FR-013)

- [ ] The language selector switches the whole UI between **English** and **Vietnamese**.
- [ ] In Vietnamese, labels render with correct diacritics (e.g., **Đăng nhập**, **Mật khẩu**) — no `?` or mojibake.
- [ ] Switching language updates the sign-in labels and buttons immediately.

## US2 — Quality gate (P1, validated via CI, not the UI)

- [ ] N/A in the UI — verify via the CI pipeline: a failing test blocks merge to `main`.

## Notes

- This checklist covers the UI-visible behavior. Automated coverage lives in
  `tests/AudioMam.Tests` (back-end), `apps/web/tests` (front-end), and `apps/web/e2e` (Playwright).
