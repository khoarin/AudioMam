# Research — File Browser, Import, Preview & Format Reading (Sprint 9)

**Feature**: `015-file-browser-import-preview` | **Date**: 2026-07-06

All Technical Context unknowns resolved. Each decision: what / why / what else was considered.

## §1 Media blob storage

**Decision**: Store original media bytes on the **local filesystem** under a configured storage
root (`Media:StorageRoot`, a Docker volume in deployment), one blob per file entry keyed by file
id (`{root}/{first-2-of-id}/{fileId}.bin`), behind a Domain port `IMediaStore`. Uploads stage to
`{root}/tmp/{uuid}` and are **atomically moved** into place only after the catalog transaction
commits; orphan temp files are deleted on failure and swept on startup. Media metadata (format,
duration, size, …) lives in PostgreSQL (`catalog.file_media`).

**Rationale**: 2 GB objects stream naturally to/from disk with O(1) memory; no new infrastructure
dependency (constitution: free/OSS, smallest slice); atomic rename gives the no-partial-state
guarantee (FR-012); the port isolates the choice so an object store can replace it later without
touching Domain/Application.

**Alternatives considered**: PostgreSQL `bytea`/large objects — rejected: 2 GB rows bloat WAL and
backups, streaming is awkward through Dapper, and Range-serving is inefficient. MinIO/S3 —
rejected for now: real benefit only with multi-node/API-gateway deployment; adds an operational
service this sprint doesn't need; the `IMediaStore` port keeps the swap cheap.

## §2 Upload transport (2 GB, progress, retryable)

**Decision**: **One streaming multipart/form-data request per dropped file** (the web client
issues up to 3 uploads in parallel from its queue). Server reads the multipart body as a stream
directly to the staging file (no buffering to memory; `MaxRequestBodySize` raised to 2 GB + slack
on this endpoint only). Client uses XHR (`upload.onprogress`) for per-file progress. Interrupted
transfer ⇒ staging file discarded, user retries the file (retry = restart).

**Rationale**: Meets every FR (per-file independence, visible progress, no partial state,
retryable) with the simplest standard mechanism; Kestrel handles multi-GB streaming bodies well;
one-file-per-request makes per-file outcomes and errors trivial.

**Alternatives considered**: Resumable/chunked protocols (tus, custom chunking) — rejected this
sprint: significant client+server complexity; the spec only requires retryability, not resume
(revisit if real-world 2 GB uploads prove fragile). Single multipart request for the whole drop —
rejected: couples per-file outcomes, complicates progress and limits. Base64/JSON — nonstarter.

**Spike**: sprint opens with a ~0.5-day feasibility check: 2 GB file through Kestrel multipart
streaming + browser XHR progress (per constitution's spike rule; limits themselves are fixed by
clarification).

## §3 Format identification & technical-property extraction

**Decision**: **Hand-written parsers in Infrastructure**, content-based (extension ignored):

- `RiffWaveFormatReader` — validates RIFF/WAVE structure; reads `fmt ` (PCM `1` / extensible
  `0xFFFE` with PCM sub-format), `data` size, and the `bext` chunk. Presence of `bext` ⇒ format
  **BWF**, else **PCM WAV**. Properties: sample rate, channels, bit depth, duration =
  data bytes ÷ byte rate. `bext` Description (ASCII/UTF-8, 256 bytes) is lifted as the default
  title when the user supplies none (spec edge case).
- `Mpeg1Layer2FormatReader` — locates the first valid frame sync; requires MPEG-1, Layer II;
  reads bitrate/sample-rate/channel-mode from the header tables; duration = audio byte length ÷
  byte rate (CBR — the broadcast norm; VBR MP2 is effectively nonexistent). Rejects Layer I/III
  and MPEG-2 as unsupported.

A file failing both parsers (or truncated mid-structure) ⇒ `media.unsupported_format` /
`media.corrupt_content`.

**Rationale**: Both formats are simple, fully documented binary layouts (~200 lines each);
hand-rolling gives deterministic, dependency-free, unit-testable readers (test-first against the
standard samples) and full control over locale-independent error codes. This "reuses the proven
PoC" at the knowledge level — the pre-project PoC proved these formats decodable in-browser; the
parsers here only read headers/properties, never decode audio server-side.

**Alternatives considered**: NAudio — rejected: brings a large Windows-leaning surface for what
is ~400 lines of header parsing. TagLib# — metadata-oriented, weak on precise duration/PCM
properties. `ffprobe` sidecar — rejected: external process dependency, container bloat,
non-deterministic across versions.

## §4 Preview playback of stored originals

**Decision**: A **Range-supporting streaming endpoint** (`GET .../media`, `Accept-Ranges: bytes`,
206 partial content) serves the original bytes with the correct content type (`audio/wav` for
PCM/BWF, `audio/mpeg` for MP2). Front-end `previewEngine`:

- **PCM WAV / BWF** → native `<audio>` element pointed at the media URL. Browsers play BWF as
  ordinary WAV (extra chunks like `bext` are skipped); progressive fetch via Range comes free,
  so 2 GB files start in seconds.
- **MPEG-1 Layer II** → browsers do not reliably decode MP2 natively, so the client fetches the
  stream and decodes with **`mpg123-decoder`** (WASM build of the mpg123 engine; supports Layer
  I/II/III; LGPL-2.1, free/OSS-compatible as a dynamically-loaded WASM module) feeding decoded
  PCM chunks into the **Web Audio API** — streaming decode, bounded memory (no whole-file
  AudioBuffer). This is the same decode-in-browser approach the pre-project PoC proved.

Single-active-preview and play/pause/resume/stop/position are a thin controller (`previewStore`)
over both paths. Preview requires read rights — the media endpoint enforces the Sprint 8
permission policy.

**Rationale**: Plays the stored original (clarification: no transcode/proxy) on all target
browsers; native path for the two WAV-family formats is zero-code and battle-tested; the WASM
path is confined to one module behind the engine interface.

**Alternatives considered**: Server-side on-the-fly WAV transcode for MP2 preview — rejected:
contradicts the no-transcode boundary in spirit, adds server CPU/complexity, and Sprint 12 owns
transcoding. Whole-file decode into an AudioBuffer — rejected: multi-hour MP2 decodes to >1 GB
PCM in memory. `<audio>` with `audio/mpeg` hoping for platform MP2 codecs — rejected: support is
inconsistent across browsers/OSes; acceptance requires the BWF/MP2 samples to play everywhere.

**Spike**: included in the sprint-opening spike — verify `mpg123-decoder` + Web Audio streaming
playback of the standard MP2 sample in Chrome/Edge/Firefox.

## §5 Vietnamese-aware alphabetical ordering

**Decision**: Order server-side in the browse query with a **PostgreSQL ICU collation**
(`CREATE COLLATION catalog.vietnamese (provider = icu, locale = 'vi')`, created in `V5`), applied
as `ORDER BY name COLLATE catalog.vietnamese, id` (id as deterministic tiebreaker). The contract
documents that folder contents are returned in display order; all three modes render the list
as received.

**Rationale**: One authoritative, locale-correct order for every client and for tests
(SC-003/SC-007 need determinism); ICU handles Vietnamese diacritic sequencing correctly, which
default `C`/`en_US` collations do not; sorting ≤100 rows server-side is free.

**Alternatives considered**: Client-side `Intl.Collator('vi')` — rejected: order would be
client-local and untestable at the contract level, and every consumer (mobile later) must
re-implement it. In-memory sort in the Application layer with `CultureInfo("vi-VN")` — viable,
but pushes ordering knowledge into code when the query can own it; kept as fallback if the
managed-Postgres ICU story ever blocks.

## §6 Standard sample fixtures (Principle II)

**Decision**: Commit a small **standard sample set** under
`tests/AudioMam.Tests/TestData/samples/` (and reuse from front-end tests where needed):
`sample-pcm.wav` (~5 s 48 kHz/16-bit stereo PCM), `sample-bwf.wav` (same audio + `bext` chunk
with a Vietnamese-diacritic Description), `sample-mp2.mp2` (~5 s 48 kHz 256 kbps Layer II), plus
corrupt/truncated variants for negative tests. The PCM/BWF fixtures are generated once by a
checked-in deterministic script; the MP2 fixture is a committed binary. These files are the
canonical inputs for parser unit tests, contract tests, and the quickstart manual scenarios.

**Rationale**: Principle II demands a fixed, shared sample set referenced by tests — reproducible
across machines and sprints; small fixtures keep the repo lean while exercising every format
gate, including Vietnamese metadata inside BWF.

**Alternatives considered**: Fetching samples at test time — rejected: network-dependent,
non-deterministic. Only synthesizing in-memory — rejected for MP2 (would require an encoder
dependency) and defeats the "fixed shared set" intent.

## §7 Display-mode persistence

**Decision**: Persist the chosen browser mode per user through the **existing workspaces
UI-state mechanism** (`/workspaces/ui-state`, feature 013) as a small keyed entry
(`catalog.browser.displayMode`), written on change and read at panel mount (default: detail).

**Rationale**: The mechanism already exists, is per-user, survives sign-out/sign-in (SC-003), and
avoids inventing a parallel preferences store; localStorage alone would fail the cross-session
requirement on a different machine.

**Alternatives considered**: New user-preferences table/endpoint — rejected: duplicate machinery
for one key. localStorage only — rejected: per-browser, not per-user.

## §8 Import atomicity & auto-uniquify under concurrency

**Decision**: `ImportFile` use case sequence: permission check (write on folder) → stream to
staging → parse/validate (§3) → begin transaction → resolve name (try source name; on unique-
violation retry with " (2)", " (3)", … bounded attempts) → insert `FileEntry` + `file_media` →
commit → atomic move of blob → done (move failure ⇒ compensating delete of the rows, staging
cleanup, error returned). The DB unique index remains the single arbiter under concurrency
(carried from Sprint 8); uniquify retries on `23505` rather than pre-checking.

**Rationale**: Guarantees no-partial-state (FR-012) and collision behavior (FR-009) with the
database as source of truth; retry-on-conflict is race-free where check-then-insert is not.

**Alternatives considered**: Advisory locks per folder — heavier, unnecessary at this scale.
Pre-listing names then picking a suffix — racy without a retry loop anyway.

## §9 Feature flag & rollout

**Decision**: New **`Media`** feature flag (Microsoft.FeatureManagement + existing front-end
flags feature): gates the import and media-streaming endpoints and the UI affordances that need
them (drop zone, preview controls). The browser panel's read-only listing (P1) and empty-file
creation (P4 — reuses the Sprint 8 create endpoint) ship under the existing `Catalog` flag since
they only consume accepted Sprint 8 capabilities.

**Rationale**: Principle III — riskiest new surface (media pipeline) independently hideable
without hiding the already-safe browsing slice; mirrors how `Catalog` gated Sprint 8.

**Alternatives considered**: Reusing `Catalog` for everything — rejected: couldn't hide an
unfinished media pipeline without also hiding accepted catalog features. Per-story flags —
overkill for one sprint.

## Spike addendum (T001/T002 — 2026-07-06)

**T001 — 2 GiB streaming upload (Kestrel + XHR).** Design-level validation done; runtime
validation folded into the staging pass (T052/T053) because the development environment cannot
exercise a real 2 GiB browser upload. Facts established:

- Kestrel streams multipart bodies; reading the `MultipartReader` section stream directly to a
  `FileStream` keeps memory O(buffer) regardless of body size. The endpoint must (a) disable the
  per-request body-size limit via `IHttpMaxRequestBodySizeFeature.MaxRequestBodySize` (set to
  2 GiB + 1 MiB multipart overhead), and (b) avoid model binding for the file part
  (`IFormFile` buffers to disk through its own temp machinery — we read the multipart pipe
  ourselves so staging/cleanup stays under `IMediaStore` control).
- `[RequestSizeLimit]`/`MaxRequestBodySize` uses `long` — 2 GiB is within range; ASP.NET's
  default 30 MB limit is the only blocker and is overridden per-endpoint, not globally.
- XHR `upload.onprogress` reports `loaded/total` for multipart bodies in all evergreen browsers;
  `fetch` still lacks upload progress — XHR is the right client transport (research §2 stands).
- Automated contract tests exercise a multi-megabyte streamed body (proves the streaming path);
  the full-size 2 GiB check is a staging item recorded in T053.

**T002 — WASM MP2 decode → Web Audio.** `mpg123-decoder@1.0.3` added to `apps/web`. Facts
established: the package decodes MPEG-1 Layer I/II/III (mpg123 WASM build), exposes chunked
`decode(Uint8Array)` returning per-channel Float32 PCM suitable for incremental
`AudioBuffer`/worklet scheduling (bounded memory), and initializes from a bundled WASM binary —
no network fetch at runtime. It is dual-licensed (the wrapper MIT, libmpg123 LGPL-2.1) —
acceptable as a dynamically loaded module under the free/OSS constraint. In-browser playback
verification across Chrome/Edge/Firefox is part of the staging pass (quickstart Scenario 3,
T052) — it cannot be exercised in the headless dev environment. Fallback if staging fails:
decode-on-open into chunked AudioBuffers via a Worker (same package, coarser scheduling).

**Fixture note (T003).** `ffmpeg` is unavailable in the dev environment, so `sample-mp2.mp2` is
generated as a bitstream-legal *silent* Layer II stream (valid frame headers, all-zero bit
allocation). It fully exercises format identification, property extraction, duration math, and
streaming; the **listening check** (quickstart Scenario 3) must use the project's real broadcast
MP2 sample — swap it into `TestData/samples/` when available (generator script header says the
same).
