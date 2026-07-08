# Quickstart — Multi-mode Open, Watch-folder Export & MP3 Download (019)

Validation guide: prove the feature end-to-end (UI → API → filesystem) with the standard sample
files. Contracts: [contracts/open-modes-export-download.openapi.yaml](contracts/open-modes-export-download.openapi.yaml);
model: [data-model.md](data-model.md).

## Prerequisites

```powershell
# 1. Database up + migrations (no NEW migration this sprint; V2–V7 must be applied)
docker compose -f infrastructure/docker/docker-compose.yml up -d postgres
docker compose -f infrastructure/docker/docker-compose.yml run --rm flyway migrate

# 2. FFmpeg must be on PATH for the API host (export transcode; download does NOT transcode).
#    Local dev: install ffmpeg (winget install Gyan.FFmpeg / apt-get install ffmpeg).
#    Containers: api.Dockerfile installs it into the runtime image.
ffmpeg -version

# 3. API — Delivery flag true (appsettings.json → FeatureManagement); export drop-folder set.
#    Export:DropFolder defaults to ./data/export (created on first export if writable).
dotnet run --project src/AudioMam.Api

# 4. Web client
pnpm --dir apps/web install
pnpm --dir apps/web dev
```

Sign in with the Sprint 0 account (`admin` / `admin`). Have at least one imported sample file
(PCM, BWF, or MPEG1L2 from `tests/AudioMam.Tests/TestData/samples/`) in a folder you can read.

## Automated suites

```powershell
dotnet test                    # application + contract + transcoder(ffmpeg) + sidecar tests
pnpm --dir apps/web test       # Vitest/RTL component tests against MSW handlers
```

Expected: all green, including the new suites (download/export application, delivery endpoint
contract, FFmpeg transcoder against each sample, Dalet sidecar fidelity, delivery actions & open
modes) and every pre-existing suite (Principle III — zero regression). The FFmpeg transcoder test
requires ffmpeg on PATH.

## Manual scenarios (sample input → expected result)

### 1. Download in original format (User Story 1)

1. In the File browser, select the imported **BWF** sample → file actions (⋯) → **Download**.
2. A `.wav` downloads with a sensible name (the title, Vietnamese preserved and filesystem-safe),
   byte-identical to the imported source (no transcode).
3. Open it in any external player → it plays end-to-end at the sample's duration.
4. Repeat with the **PCM** sample (`.wav`) and the **MPEG1L2** sample (`.mp2`, `audio/mpeg`) →
   each downloads and plays in its original format.
5. On an **empty** named file (no media) → Download is unavailable / refused with a clear reason.

### 2. Export to the watch folder (User Story 2)

1. Ensure `Export:DropFolder` points at an empty, writable folder; note its path.
2. Open the sample's **AM form** (Info panel) and fill title, description, author, a Vietnamese
   keyword, language, and an air date-time; save (Sprint 11).
3. File actions (⋯) → **Export to watch folder**.
4. The drop-folder now holds a matching pair — `…-<timestamp>.wav` and `…-<timestamp>.xml`.
   The media plays; the XML is well-formed and its fields equal the AM form (Vietnamese intact).
5. Open the file's **History** (Sprint 11 dialog) → an **Exported** entry with your actor + time;
   the file's **status is unchanged**.
6. Export the same file **again** → a second pair appears under a new unique name (the first is
   untouched); a second Exported entry is recorded.
7. Point `Export:DropFolder` at a non-writable/nonexistent path and export → a clear
   "export destination unavailable" error; nothing is written and no Exported entry appears.

### 3. Open in a mode (User Story 3)

1. File actions (⋯) → **Open ▸** → **Metadata** → the AM form opens on that file (Info panel).
2. **Open ▸ Preview** → the player opens and auditions the file (empty file → nothing to play).
3. **Open ▸ Production** → a labelled placeholder names the file and states editing arrives in a
   later sprint (no error, no dead end).
4. **Open ▸ On-air** → a labelled placeholder for playout (forthcoming).
5. After opening in any mode, confirm the file's **status is unchanged** and no lock is taken
   (the same file opens in another mode without being blocked).

### 4. Permissions & flag (cross-cutting)

1. As a user without the read right on the folder, a direct `GET /files/{id}/download` or
   `POST /files/{id}/export` is denied (404/403) with nothing produced.
2. Set `FeatureManagement:Delivery=false` and restart → the endpoints answer NotFound and the
   Download/Export/Open-mode actions disappear from the UI; all prior features still work.
