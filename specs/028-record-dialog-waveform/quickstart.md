# Quickstart & Validation: Record Dialog & Live Capture Waveform

Feature: `specs/028-record-dialog-waveform` (two-step recorder rework). Front-end only. Validates the four user stories end-to-end. Automated coverage is Vitest/RTL under `apps/web/tests/editor/`; the manual scenarios need a real microphone + secure context.

## Prerequisites

- Dev host running: back-end API (unchanged) + `apps/web` (`pnpm dev`) on **localhost** (secure context — required for `getUserMedia`).
- Feature flags: **`Editor`** on (editor surface) and **`Media`** on (persistence).
- At least one folder to record into (the new file is created there).
- Sign in: local dev `admin` / `admin`.

## Automated tests (run first, must be green)

```bash
# from apps/web
pnpm vitest run tests/editor        # feature + regression
pnpm tsc -p tsconfig.app.json --noEmit
pnpm lint
```

Key specs: `liveMeter.test.ts` (pure level/peaks), `recordingDialog.test.tsx` (footer transport states + waveform + stereo VU + `formatElapsed`), `recordFlow.test.tsx` (two-step flow: permission up front → in-popup destination → idle-until-Record → Save appends; new-file capture-only), `recordingKeep.test.ts` (append placement), `trackHeaderHeight.test.tsx` (US4). Back-end suites unchanged — must stay green.

## Manual validation per story

### US1 — Set up a recording (P1)
1. Press **Record** → the **setup dialog** opens and the browser prompts for microphone access.
2. Allow access → the **input-level indicator** animates with sound; the **device list** now shows real device names (re-enumerated on grant).
3. Choose a **folder** in the in-dialog tree and type a **file name** for the new file.
4. Press **Continue** → the recording dialog opens. Dismiss before Continue → nothing is created.

### US2 — Record with the transport (P1)
1. The recording dialog opens **idle** — confirm nothing records until you press **Record**.
2. **Record** → the elapsed time advances; **Pause** then **Resume** adjust capture.
3. **Play** auditions the captured take; **Save** creates the new file and closes; **Discard** (or dismiss) writes nothing.
4. After Save, the new file appears in the browser panel **immediately** (its folder is refreshed); no track changes (capture-only).
5. If the save fails, a message is shown and the take is kept so you can retry Save.

### US3 — Live waveform + stereo VU (P2)
1. While recording, the **full-width waveform** grows and both **L/R VU** channels move with the input.
2. Go silent → the waveform is flat and the meter sits at its floor; **Pause/Stop** → both stop updating.
3. Deny the mic (or none available) → a clear message, no empty/frozen visualization.

### US4 — Fixed-height track headers
1. Create several tracks (incl. an **≥8-track** edit) with varying content.
2. Confirm every track header is the same fixed height, aligned with its lane, with no header overlapping the lane.

## Expected outcomes (traceability)

| Story | Outcome | Requirements |
|-------|---------|--------------|
| US1 | Record opens a setup dialog; permission up front + live indicator; device + new-file destination (folder + name) chosen in-popup; Continue opens the recorder | FR-001/002/003/004/005/006/019 |
| US2 | Idle until Record; Record/Pause/Resume/Play/Save/Discard + device selector; Save creates a new file (capture-only) and refreshes the panel; failed save retained | FR-007/008/009/011/012/013; SC-004/006 |
| US3 | Full-width waveform + stereo L/R VU, live; silence distinguished; denied messaged | FR-010; SC-002/003 |
| US4 | All track headers fixed height, aligned, non-overlapping across any control set / ≥8 tracks | FR-014/015/016; SC-005 |
| Cross | Blocking modals, keyboard + a11y, en+vi, dialogs sized to content; no auto-play on Record | FR-017/020/021 |
