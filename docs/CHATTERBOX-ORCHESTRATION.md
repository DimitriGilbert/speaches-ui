# Chatterbox Voice-Cloning — Orchestration Plan

> Companion to `FORK-PLAN.md`. This is the **subagent-orchestration plan**:
> machine-executable phases (implementer → validator → fixer) derived from the
> fork plan, with the gaps found during review corrected.
>
> **Read alongside** `FORK-PLAN.md` §0–§5 for rationale; this document is the
> *executable* spec. Repo paths are absolute so dispatches are unambiguous.

## Overview

Add a voice-cloning TTS backend (Chatterbox) to Speaches by copying the
`pocket_tts.py` executor as a scaffold, swapping the library, and writing one
clone-from-sample call. Plus the small speaches-ui addition to register clone
samples. Shipped as an optional dependency group so the base image stays slim.

## Review corrections to FORK-PLAN.md (baked in below)

These are the differences from the source plan, found while inspecting the
actual repos. Every phase below reflects them.

1. **Wrong starting commit.** `FORK-PLAN.md` §0/§4 says branch off
   `longregen@65de3b9`, but the cloned `speaches/` is on **upstream `master`
   @ `993994f`** with only `origin` (= `DimitriGilbert/speaches`) configured.
   Upstream + longregen remotes are **not added yet**. → Phase 0 adds remotes,
   fetches, and creates `feat/chatterbox` from `longregen@65de3b9` **before any
   code phase runs**. Without it there is no `pocket_tts.py` to copy and no
   optional-import wiring in `registry.py` to edit.

2. **`model.generate()` is non-streaming.** Verified from the Chatterbox README:
   `generate(text, audio_prompt_path=...)` returns a single `(audio_tensor, sr)`
   pair (callers do `torchaudio.save(...)`), **not** a chunked stream like
   pocket_tts's `generate_audio_stream`. → `handle_speech_request` yields exactly
   **one** `Audio(...)` per call. The implementer must convert the torch tensor
   to float32 numpy and read `sr` from the model. Do NOT try to mirror pocket's
   streaming loop verbatim.

3. **`pyproject.toml` uses PEP 735 `[dependency-groups]`, not
   `[project.optional-dependencies]`.** The existing convention is `dev` /
   `docs` / `lint` / `test` groups. → Add a `chatterbox` **dependency-group**
   (mirroring their shape), not an extras table. `torch` is already pinned in
   `override-dependencies` (`torchaudio<2.9`); reuse it.

4. **speaches-ui `isTaskModel` regex misses `chatterbox`.**
   `speaches-ui/src/lib/models.ts` classifies TTS models with
   `/kokoro|piper|xtts|speech/`. A chatterbox model id would **not** match and
   would be misclassified. → Phase 5 must add `chatterbox` to that regex.

5. **NO-SLOP is TypeScript-shaped; speaches is Python.** Applied verbatim it
   would reject idiomatic Python in the reference files (e.g.
   `cast("Any", tts)`, `from typing import Any`, multiple exports per file).
   → NO-SLOP is restated below in a **Python-appropriate** form. Validators
   enforce that form, not the TS wording.

## Adapted NO-SLOP policy (apply to every dispatch)

Hard requirements for all Python phases:

- NO bare `object`/untyped params where the reference is typed. `Any` is
  permitted **only** behind `cast("Any", …)` exactly as `pocket_tts.py` does it
  (the loaded model's real type is library-private). No other untyped escapes.
- NO `# TODO`, `# FIXME`, `# XXX`, placeholder bodies, `pass`-only stubs.
- NO unused imports / unused locals — `ruff check` must be clean.
- Match the reference file's import ordering: stdlib → third-party → `speaches.*`,
  blank-line separated (as `pocket_tts.py` already does).
- Optional imports stay behind the `try/except ImportError → <NAME>_AVAILABLE =
  False` gate. Never import `chatterbox` at module top without the guard.
- Public symbols a caller needs (`ModelManager` subclass, `*_model_registry`,
  `*_AVAILABLE`) must be exported.

For the TypeScript UI phase, the standard NO-SLOP applies: no `any`, `import
type` for type-only imports, external-then-local import order, named exports.

## Prerequisites

- Working dir: `/home/didi/ZCodeProject/speaches` (Python, `uv`, Python 3.12).
- UI dir: `/home/didi/ZCodeProject/speaches-ui` (pnpm, TanStack Start).
- Reference files vendored at `/home/didi/ZCodeProject/speaches-ui/docs/reference/`
  (the pinned source — read these, do not re-derive).
- `chatterbox-tts` installable from PyPI (verified: `pip install chatterbox-tts`,
  `from chatterbox.tts import ChatterboxTTS`).

### Project validation commands (use these, not the plan-template defaults)

**speaches (Python)** — gatekeeping for implementers/fixers, enforced by validators:
- `uv run ruff check src/speaches/executors/chatterbox.py` (and any file touched)
- `uv run ruff format --check <files>`
- `uv run pyrefly check src/speaches` (type check — the project's type checker)
- `uv run pytest -q` (only for Phase 6; earlier phases don't add tests yet)

**speaches-ui (TypeScript)**:
- `pnpm check-types` (`tsc --noEmit`)
- `pnpm lint`
- `pnpm build`

> Implementers **must** run the relevant gatekeeping commands on their own work
> before reporting done. Validators re-run them AND read the code line by line.

---

## Phase 0 — Git baseline (gating prerequisite)

**Type**: Sequential (blocks everything)

**Why**: The repo is on upstream master. The entire "copy pocket_tts.py"
strategy depends on being on `longregen@65de3b9`, which has the optional-import
executor wiring + `pocket_tts.py` already present. Upstream master has neither.

**Requirements**:
- Add git remotes (none exist beyond `origin` today):
  - `upstream` → `git@github.com:speaches-ai/speaches.git`
  - `longregen` → `git@github.com:longregen/speaches.git`
  - `dograh` → `git@github.com:dograh-hq/speaches.git` (reference only; not branched from)
- `git fetch --all` (or fetch each remote).
- Create branch `feat/chatterbox` from `longregen/master` at commit
  `65de3b9b665fa2eb08a84198bffac86d47a141eb`. Do NOT branch from current HEAD
  (`993994f`, upstream master).
- Leave the working tree clean; do not commit anything in this phase.

**Inputs**:
- Read: `/home/didi/ZCodeProject/speaches-ui/docs/FORK-PLAN.md` §0 (pinned SHAs)

**Outputs**:
- Modify: git remotes + current branch only (no file changes)

**Validation Criteria**:
- `git -C /home/didi/ZCodeProject/speaches remote -v` shows `origin`, `upstream`, `longregen`, `dograh`.
- `git rev-parse feat/chatterbox` == `65de3b9b665fa2eb08a84198bffac86d47a141eb`.
- `git branch --show-current` == `feat/chatterbox`.
- `git status --porcelain` is empty.
- **Files that must now exist on this branch** (proof we're on longregen, not upstream):
  `src/speaches/executors/pocket_tts.py` exists,
  `src/speaches/executors/shared/registry.py` contains the literal
  `POCKET_TTS_AVAILABLE` and `_pocket_tts_executor`.
- If any of these fail → HALT. The branch base is wrong and no later phase can
  proceed.

**Dependencies**: None (user has forked+cloned; remotes are the only missing piece).

---

## Phase 1 — `chatterbox.py` executor (the scaffold copy)

**Type**: Sequential

**Requirements**:
- Create `src/speaches/executors/chatterbox.py` by copying
  `docs/reference/longregen-pocket_tts.py` and renaming every `PocketTTS*`
  symbol to `Chatterbox*` (classes, registry instance, `*_AVAILABLE` flag,
  constants where named after the library).
- **Library swap** (the only structural change vs. the scaffold):
  - `from pocket_tts import TTSModel` → guarded
    `from chatterbox.tts import ChatterboxTTS` inside the existing
    `try/except ImportError` block, setting `CHATTERBOX_AVAILABLE`.
  - Keep the `import torch` line that lives in that block (reference keeps it
    with a `# noqa: F401` explaining import-order matters) — only add it if it
    is not already imported elsewhere in the file.
- `_load_fn(self, model_id)`: return `ChatterboxTTS.from_pretrained(device="cpu")`.
  (`model_id` unused is fine — keep the reference's `# noqa: ARG002`.)
- **`handle_speech_request` is NON-STREAMING** (see correction #2): replace the
  pocket_tts `get_state_for_audio_prompt` / `generate_audio_stream` loop with:
  ```python
  clone_path = self._clone_path_for_voice(request.voice)  # None for presets
  with self._inference_lock, self.load_model(request.model) as tts:
      if clone_path is not None:
          audio, sr = tts.generate(request.text, audio_prompt_path=str(clone_path))
      else:
          audio, sr = tts.generate(request.text)
      yield Audio(audio.cpu().numpy().astype(np.float32), sample_rate=sr)
  ```
  Use `request.voice` validation only for *preset* voices (when `clone_path is
  None`). Drop the pocket-specific speed warning unless Chatterbox supports
  speed (it does not expose it the same way — omit; do not invent a knob).
- `ChatterboxModelVoice` / `ChatterboxModel` types mirror pocket's
  (`name`→`computed_field id`, `sample_rate`, `voices: list[...]`).
- `PREDEFINED_VOICE_NAMES`: Chatterbox has **no** preset voice list (cloning is
  its mode). Use an empty list `[]` and document why in a one-line comment. The
  real "voices" come from the clone-sample directory scan (Phase 3) — leave a
  clear extension point: `list_local_models` must be written so Phase 3 can
  append directory-scanned clone voices without rewriting the method. Concretely,
  structure `list_local_models` so that after yielding HF-cached models it calls
  a `self._list_clone_voices()` helper that Phase 3 will populate (define the
  helper now returning an empty iterator, with a `# populated in Phase 3` note is
  NOT allowed by NO-SLOP — instead just make `list_local_models` scan the clone
  dir directly, and Phase 3 adds the upload endpoint that writes files there).
  → Simplest correct shape now: `list_local_models` scans
  `~/.cache/speaches/voices/*.wav` and yields one `ChatterboxModelVoice` per file
  (id = stem). Phase 3 only adds the endpoint that *writes* samples.
- `KNOWN_MODELS` / `hf_model_filter`: set `LIBRARY_NAME` to `"chatterbox"` and
  seed `KNOWN_MODELS = {"ResembleAI/chatterbox": ["en"]}` (the HF repo). Adjust
  if the filter needs `pipeline_tag` — mirror pocket's comment-only approach.
- Public exports required by the registry (Phase 2): `ChatterboxModelManager`,
  `chatterbox_model_registry`, `CHATTERBOX_AVAILABLE`.

**Inputs**:
- Read (the scaffold — copy this): `/home/didi/ZCodeProject/speaches-ui/docs/reference/longregen-pocket_tts.py`
- Read (second torch-TTS example, lighter pattern): `/home/didi/ZCodeProject/speaches-ui/docs/reference/longregen-kokoro_pytorch.py`
- Read (base classes): `/home/didi/ZCodeProject/speaches-ui/docs/reference/upstream-base_model_manager.py`
- Read (protocol your handler implements): `/home/didi/ZCodeProject/speaches-ui/docs/reference/upstream-handler_protocol.py`
- Read (Chatterbox API): `/home/didi/ZCodeProject/speaches-ui/docs/FORK-PLAN.md` §3

**Outputs**:
- Create: `src/speaches/executors/chatterbox.py`

**Validation Criteria**:
- `uv run ruff check src/speaches/executors/chatterbox.py` clean.
- `uv run ruff format --check src/speaches/executors/chatterbox.py` clean.
- `uv run pyrefly check src/speaches/executors/chatterbox.py` clean (no type errors).
- `python -c "import ast; ast.parse(open('src/speaches/executors/chatterbox.py').read())"` succeeds (parses even without `chatterbox-tts` installed, because the heavy import is guarded).
- Code review: `ChatterboxTTS.from_pretrained(device="cpu")` is the load call; `generate(text, audio_prompt_path=...)` is the clone call; `handle_speech_request` yields exactly one `Audio` (no streaming loop); optional import is behind `try/except`; no `TODO/FIXME/placeholder`; `Any` only behind `cast` as in the reference.

**Dependencies**: Phase 0 (must be on `longregen@65de3b9`).

---

## Phase 2 — Registry wiring + dependency group

**Type**: Sequential

**Requirements**:
- Edit `src/speaches/executors/shared/registry.py`, mirroring the pocket_tts
  block (which is already in the file on this branch — see reference
  `docs/reference/longregen-registry.py` lines 13, 35-36, 125-132, 193-194,
  225-226). Concretely add:
  1. Top-level guarded import block (copy the `KOKORO_PYTORCH_AVAILABLE` shape
     from the reference — a `try/except ImportError` is cleaner than pocket's
     bare flag for a new optional dep):
     ```python
     CHATTERBOX_AVAILABLE = False
     try:
         from speaches.executors.chatterbox import (
             ChatterboxModelManager, chatterbox_model_registry,
         )
         CHATTERBOX_AVAILABLE = True
     except ImportError:
         pass
     ```
  2. In `ExecutorRegistry.__init__`: `self._chatterbox_executor: Executor | None = None`
     then `if CHATTERBOX_AVAILABLE:` construct the `Executor[ChatterboxModelManager, ChatterboxModelRegistry](name="chatterbox", model_manager=ChatterboxModelManager(config.tts_model_ttl), model_registry=chatterbox_model_registry, task="text-to-speech")`.
  3. In `text_to_speech` property: append `self._chatterbox_executor` guarded by `is not None`.
  4. In `all_executors()`: same guarded append.
- Edit `pyproject.toml`: add a `chatterbox` entry under `[dependency-groups]`
  (PEP 735 — match the existing `dev`/`docs`/`lint`/`test` shape), containing
  `chatterbox-tts` and `torch` (CPU). Do **not** add an
  `[project.optional-dependencies]` table — that is not this project's
  convention. Do not touch core `dependencies` (gating is via the try/except).

**Inputs**:
- Read (THE wiring pattern to copy): `/home/didi/ZCodeProject/speaches-ui/docs/reference/longregen-registry.py`
- Read (current file on branch): `src/speaches/executors/shared/registry.py`
- Read (registration unit type): `/home/didi/ZCodeProject/speaches-ui/docs/reference/upstream-executor.py`
- Read: `pyproject.toml` (the `[dependency-groups]` block)

**Outputs**:
- Modify: `src/speaches/executors/shared/registry.py`
- Modify: `pyproject.toml`

**Validation Criteria**:
- `uv run ruff check src/speaches/executors/shared/registry.py` clean.
- `uv run pyrefly check src/speaches` clean (the whole package — catches the new symbols).
- `uv run python -c "from speaches.executors.shared.registry import ExecutorRegistry"` succeeds without `chatterbox-tts` installed (proves the guard works: `CHATTERBOX_AVAILABLE` is False, executor stays None, no ImportError).
- `grep -c '_chatterbox_executor' src/speaches/executors/shared/registry.py` == 5 (init field, construct, text_to_speech append, all_executors append — plus the type annotation line; validator confirms all four behavioral sites exist and are guarded by `is not None`).
- Code review: guarded import mirrors the `KOKORO_PYTORCH_AVAILABLE` block exactly; no duplication of the pocket block's patterns; pyproject group matches existing style; `chatterbox-tts` is NOT in core `dependencies`.

**Dependencies**: Phase 1 (registry imports `chatterbox.py`'s symbols).

---

## Phase 3 — Clone-sample upload endpoint (backend)

**Type**: Sequential

**Requirements**:
- Add `POST /v1/audio/voices` (multipart) that saves an uploaded `.wav` sample
  to `~/.cache/speaches/voices/<id>.wav`, where `<id>` is a sanitized version of
  the client-supplied name (lowercase, `[a-z0-9_-]+`, reject otherwise with 400).
  Reuse the existing multipart parsing pattern from the codebase (the
  `/v1/audio/transcriptions` handler is multipart — find it and mirror its
  upload handling, file validation, and router-registration style).
- The voices directory path must match exactly what `chatterbox.py`'s
  `list_local_models` scans (`~/.cache/speaches/voices/`). If a central constant
  for the cache dir already exists in speaches, reuse it; otherwise define the
  path in one place and import it in both the endpoint and `chatterbox.py`.
  (Phase 1's implementer should have used a module-level constant; if not, the
  fixer/refactor here extracts it — keep the two locations consistent.)
- Validate upload: non-empty wav, content-type `audio/wav` or sniffed, max size
  (e.g. 10 MB — match whatever the transcribe endpoint enforces, or pick a sane
  default and document it). Reject anything else with 422/400.
- Return `{ id, name, path }` (201) so the UI can invalidate and refetch models.
- Do NOT change the OpenAI-compat `SpeechRequest` (`{model, voice, text, speed}`
  stays). Clones are exposed *as voices* — that's the whole point of Option A.
- Clones appear in `/v1/models` automatically because
  `chatterbox.py::list_local_models` scans the dir (Phase 1). Verify the model
  id returned for a clone is the wav stem (so `SpeechRequest.voice = <stem>`
  resolves to the file via `_clone_path_for_voice`).

**Inputs**:
- Read (find an existing multipart route to mirror): search `src/speaches/` for
  the `/v1/audio/transcriptions` or `/v1/audio/speech` route handler and its
  router file. Mirror its FastAPI `APIRouter` registration.
- Read: `src/speaches/executors/chatterbox.py` (Phase 1 output — the
  `list_local_models` dir scan + `_clone_path_for_voice` are the contract).
- Read: `FORK-PLAN.md` §3 "Clone-voice registration (Option A)".

**Outputs**:
- Create: the voices route file (location depends on the existing router
  structure the implementer discovers — likely `src/speaches/routers/audio.py`
  or a new `voices.py`; follow what already exists).
- Modify: wherever routes are mounted (mirror the existing mount call).

**Validation Criteria**:
- `uv run ruff check` + `uv run ruff format --check` + `uv run pyrefly check` on touched files clean.
- The new route is reachable: app boots (`uv run python -c "from speaches.main import app; print([r.path for r in app.routes if 'voices' in r.path])"` lists `/v1/audio/voices`) — or equivalent import smoke test the validator runs.
- Code review: name sanitization rejects invalid ids; path traversal impossible (`<id>` cannot contain `/` or `..`); size limit enforced; response shape `{id,name,path}`; no `TODO`; matches existing route style.

**Dependencies**: Phase 1 (clone dir scan + `_clone_path_for_voice`).

---

## Phase 4 — Docker / packaging (parallel-safe)

**Type**: Sequential (may run in parallel with Phase 5 — independent of UI)

**Requirements**:
- Add a `Dockerfile.chatterbox` (or a compose override) that installs the
  `chatterbox` dependency-group on top of the base image and sets
  `TTS_MODEL_TTL=30` (model is ~2–3 GB resident → short TTL). Mirror the
  existing `Dockerfile`'s base image, `uv` install, and entrypoint.
- If using compose: add a `chatterbox` service/profile to `docker-compose.yml`
  that builds from `Dockerfile.chatterbox`. Do not modify the default service.
- Verify `CHATTERBOX_AVAILABLE` becomes True inside the container (i.e. the
  group is actually installed) — add a one-line RUN check in the Dockerfile if
  practical, otherwise document the manual check.

**Inputs**:
- Read: `Dockerfile` (base image, uv install pattern, entrypoint)
- Read: `docker-compose.yml` (service structure, if present)
- Read: `pyproject.toml` (the new `chatterbox` group from Phase 2)

**Outputs**:
- Create: `Dockerfile.chatterbox`
- Modify: `docker-compose.yml` (if compose-based)

**Validation Criteria**:
- `docker build -f Dockerfile.chatterbox .` succeeds (validator runs it if Docker is available; otherwise `hadolint Dockerfile.chatterbox` for lint).
- `docker compose config` parses (if compose-based).
- Code review: base image matches existing; `chatterbox` group installed via `uv sync --group chatterbox` (or equivalent); `TTS_MODEL_TTL=30` set; no secrets baked in.

**Dependencies**: Phase 2 (the `chatterbox` group must exist in `pyproject.toml`).

---

## Phase 5 — speaches-ui clone upload (multi-sub-phase, parallel)

**Type**: Parallel (three sub-phases, then a phase-wide validator)

These touch independent files; dispatch implementers simultaneously, validate
each right after, then run a phase-wide integration validator.

### 5a — Proxy route + client helper

**Requirements**:
- New TanStack file route `src/routes/api/voices.ts` (mirror
  `src/routes/api/speak.ts` structure: `createFileRoute('/api/voices')` with
  `server.handlers.POST`). It is a multipart passthrough to the Speaches
  `POST /v1/audio/voices` endpoint. Forward the wav blob + name; return the
  upstream `{id,name,path}` JSON. Reuse the same `SPEACHES_URL` / `SpeachesError`
  plumbing that `lib/speaches.ts` provides for the other proxy routes.
- Add `registerVoice(name, wavBlob)` to `src/lib/client.ts` mirroring
  `postTranscribe`'s multipart `FormData` shape (append `file`, append `name`).
  Typed return: `Promise<{ id: string; name: string; path: string }>`.

**Inputs**:
- Read: `src/routes/api/speak.ts`, `src/routes/api/transcribe.ts` (if present), `src/lib/speaches.ts` (upstream call helper + `SpeachesError`), `src/lib/client.ts` (existing `postTranscribe` pattern).

**Outputs**:
- Create: `src/routes/api/voices.ts`
- Modify: `src/lib/client.ts` (add `registerVoice`)

**Validation**:
- `pnpm check-types` + `pnpm lint` clean on the two files.
- Route registered (run `pnpm generate-routes` so the route tree includes it; validator confirms `voices` appears in the generated route manifest).
- Standard TS NO-SLOP enforced.

### 5b — Speak panel clone-upload UI

**Requirements**:
- In the speak panel component (locate it — likely `src/components/` or a route
  under `src/routes/`), when the selected model is a cloning-capable model, show
  an "Add voice from sample" control: a file picker (accept `.wav`) + a name
  input + a submit button. On submit, call `registerVoice(name, blob)` (5a), then
  invalidate the models query so the new voice appears in the dropdown.
- Detect "cloning-capable model": prefer a structural signal. Two acceptable
  options (implementer picks one and documents it in a comment):
  (a) model id contains `chatterbox`; or
  (b) extend the model type with an optional `cloning?: boolean` field populated
      client-side from the id check in `models.ts` (5c).
- Synthesis / player / download paths are **reused unchanged** — clones already
  appear as voices via `/v1/models`, so the existing voice dropdown lists them.

**Inputs**:
- Read: the speak panel component, `src/lib/client.ts` (`registerVoice`, the models query hook), `src/lib/models.ts`.

**Outputs**:
- Modify: the speak panel component (file path discovered by implementer)
- Possibly modify: the models query invalidation call site

**Validation**:
- `pnpm check-types` + `pnpm lint` clean.
- `pnpm build` succeeds.
- Code review: upload only shown for cloning models; invalidation fires after success; error state surfaced (toast via `sonner` which is already a dep); no `any`.

### 5c — Fix `isTaskModel` classification

**Requirements**:
- `src/lib/models.ts` `isTaskModel` TTS regex is `/kokoro|piper|xtts|speech/`.
  Add `chatterbox` so a chatterbox model is classified as TTS (correction #4).
- If implementing option (b) from 5b, also export a `isCloningModel(m)` helper
  from `models.ts` (pure, environment-free — same module rules) that returns
  whether a model supports voice cloning (currently: id contains `chatterbox`).

**Inputs**:
- Read: `src/lib/models.ts`, `src/lib/speaches.ts` (the `SpeachesModel` type).

**Outputs**:
- Modify: `src/lib/models.ts`

**Validation**:
- `pnpm check-types` + `pnpm lint` clean.
- Unit-level: `isTaskModel({id:'ResembleAI/chatterbox', task:'text-to-speech'}, 'text-to-speech')` returns true even if `task` were absent (validator traces the regex).

### Phase-wide validation (5a + 5b + 5c together)
- `pnpm check-types` + `pnpm lint` + `pnpm build` clean across the whole UI.
- Integration: the panel calls `registerVoice` (5a client) → hits route (5a) →
  Speaches endpoint (Phase 3) → on success invalidates models → new voice
  appears and is selectable; `isTaskModel`/`isCloningModel` (5c) drive the UI
  gate (5b). Validator confirms these four touchpoints line up (names, types,
  invalidation key).
- No duplicated logic between 5b and 5c (the cloning check lives in `models.ts`,
  the panel imports it — not re-derived inline).

**Dependencies**: Phase 3 (the backend `/v1/audio/voices` endpoint must exist for
end-to-end, though 5a/5b/5c can be built against its contract in parallel).

---

## Phase 6 — Tests + final integration

**Type**: Sequential

**Requirements**:
- Add pytest tests under the existing test layout (find where current TTS
  executor tests live — mirror their structure and fixtures):
  1. **Preset gen**: `handle_speech_request` with a non-clone voice yields one
     `Audio` chunk of the expected sample rate. (Mock `ChatterboxTTS` so it
     doesn't require the model weights — the project already mocks heavy models
     elsewhere; mirror that.)
  2. **Clone gen**: with a wav file present in the voices dir, `request.voice =
     <stem>` causes `generate(..., audio_prompt_path=<that path>)`.
  3. **Registration gating**: with `chatterbox-tts` absent, `CHATTERBOX_AVAILABLE`
     is False and `ExecutorRegistry` constructed without error does not include
     a chatterbox executor.
  4. **Regression**: Kokoro / Piper still resolve and appear in
     `text_to_speech` (unchanged behavior).
- speaches-ui: no new test framework assumed — but `pnpm build` + `pnpm
  check-types` must pass and the route tree must include `voices`.

**Inputs**:
- Read: existing TTS executor tests (discover via `find . -path '*/tests/*' -name '*tts*'`).

**Outputs**:
- Create: test file(s) mirroring existing test layout
- Possibly Modify: `conftest.py` if a fixture is shared

**Validation Criteria**:
- `uv run pytest -q` passes (all new + existing).
- `uv run ruff check` + `uv run pyrefly check` clean on new test files.
- `pnpm check-types` + `pnpm build` clean.
- Rebase readiness: branch is still based on `longregen@65de3b9`; document the
  rebase-onto-upstream-master step (§4 last checklist item) as a **manual
  follow-up**, NOT an automated phase — rebasing is a judgment call once the PR
  is drafted.

**Dependencies**: Phases 1–5 complete.

---

## Success Criteria

- All 6 phases (0–5, then 6) complete and validate.
- `feat/chatterbox` branch based on `longregen@65de3b9`, with:
  - `src/speaches/executors/chatterbox.py` (copy of pocket_tts scaffold, lib swapped, one clone call).
  - `src/speaches/executors/shared/registry.py` wiring chatterbox behind `CHATTERBOX_AVAILABLE`.
  - `pyproject.toml` `chatterbox` dependency-group.
  - `POST /v1/audio/voices` multipart endpoint.
  - `Dockerfile.chatterbox`.
  - speaches-ui: `api/voices.ts` route, `registerVoice` client helper, clone-upload UI, fixed `isTaskModel`/`isCloningModel`.
- `uv run pyrefly check` + `uv run ruff check` + `uv run pytest -q` green.
- `pnpm check-types` + `pnpm lint` + `pnpm build` green.
- Optional dependency absent → base image unchanged; present → cloning live.

## Effort (from FORK-PLAN.md §7)

| Phase | ~Effort |
|---|---|
| 0 git baseline | 0.25h |
| 1 chatterbox.py | 3h |
| 2 registry + pyproject | 1h |
| 3 voices endpoint | 1.5h |
| 4 Docker | 1h |
| 5 UI clone upload | 1.5h |
| 6 tests + integration | 2h |
| **Total** | **~10h** (matches FORK-PLAN §7 Phase-1 estimate of 8–11h) |

## Source of truth

- `docs/reference/` (vendored pinned SHAs) — read these, they ARE the code.
- `FORK-PLAN.md` §0 for the pinned revisions; §3 for Chatterbox's real API.
- The live clones at `/tmp/speaches-{upstream,longregen,dograh}` are session-only
  and NOT required — the vendored references supersede them.
