# Speaches Voice-Cloning Plan — add a TTS executor (Chatterbox first)

> **Goal:** add a voice-cloning TTS backend to Speaches, upstreamed as a PR if
> possible (the maintainer resumed semi-active development, ref §622), fork only
> if rejected. Chatterbox is the target — MIT-licensed, beats ElevenLabs,
> 23+ languages, has voice cloning, and is already requested upstream (#596/#556).

This plan replaces the earlier one. **That one was wrong**: it was based on the
**obsolete** `if/elif` architecture from the stale `latest-cpu` docker image.
Master has been **substantially refactored** into a clean `Executor` registry.
This plan is derived from reading **current master + two community forks** that
already add new TTS executors the same way. Every path/pattern below is real.

---

## 0. What I actually found (the audit I should have done first)

### Upstream `speaches-ai/speaches` (current master)
- **Refactored architecture** — no more per-backend `if/elif` in `speech.py`.
  Executors are now single files under `src/speaches/executors/`, wired through a
  typed `Executor` registry. Backends today: `whisper`, `parakeet`, `piper`,
  `kokoro`, `silero_vad_v5`, `wespeaker_speaker_embedding`, `pyannote_diarization`.
- **Per-task TTL config already exists**: `config.stt_model_ttl`,
  `config.tts_model_ttl`, `config.vad_model_ttl` (the earlier plan said to add
  this — it's already done).
- **FunASR PR #658** (open, mergeable) is a complete reference for adding a new
  backend against the current architecture.
- **Maintainer (fedirz) resumed semi-active dev** per issue #622 — PRs have a path
  to merge.

### Community forks (already did the integration work for other TTS backends)
- **`longregen/speaches`** — keeps up-to-date + adds: `kokoro_pytorch.py`,
  `pocket_tts.py` (cloning-capable), `qwen3_tts.py`. **Best reference for a
  torch-based TTS executor + the optional-import registration pattern.**
- **`dograh-hq/speaches`** — adds `voxtral.py` / `voxtral_mini.py` (Voxtral does
  voice cloning), vllm runtime, websocket streaming.

### What does NOT exist anywhere (the actual gap)
- **No XTTS v2, Chatterbox, GPT-SoVITS, F5-TTS, OpenVoice, MeloTTS, Fish, Orpheus,
  CosyVoice executor** in upstream or any fork I cloned. Two open issues request
  Chatterbox: **#596** "Add support for Chatterbox TTS (multilingual)" and **#556**.
- → **The cloning work genuinely needs doing.** But it's smaller than the old plan
  implied, because the architecture now makes it a ~1-file + ~10-line job.

### Backend choice: **Chatterbox** (replacing the earlier XTTS-first pick)
| | XTTS v2 (old pick) | **Chatterbox** (new pick) |
|---|---|---|
| Cloning | ✅ 3–6s sample | ✅ (beat ElevenLabs in blind test) |
| Languages | 17+ | **23+** |
| License | CPML (non-commercial) | **MIT** (fully permissive) |
| CPU | official CPU support | works; heavier than Kokoro |
| Upstream demand | none | **requested (#596, #556)** |
| Quality | gold standard | reportedly surpasses XTTS |

MIT license also means a clean **upstream PR** story — no CPML friction. XTTS v2
remains a fine Phase 2 if you want a second cloner.

---

## 1. The new architecture (read these files first — they ARE the template)

```
src/speaches/
├── executors/
│   ├── shared/
│   │   ├── base_model_manager.py   ← SelfDisposingModel[T] + BaseModelManager[T] (ABC)
│   │   ├── executor.py             ← Executor[Manager, Registry] dataclass
│   │   ├── handler_protocol.py     ← SpeechRequest, SpeechHandler protocol
│   │   └── registry.py             ← ExecutorRegistry: wires every backend
│   ├── kokoro.py                   ← ONNX TTS (reference)
│   ├── piper.py                    ← ONNX TTS (reference)
│   └── kokoro_pytorch.py           ← (longregen fork) torch TTS — BEST cloning template
└── config.py                       ← Config(BaseSettings): stt_model_ttl, tts_model_ttl, …
```

### The four pieces of an executor (single file, e.g. `executors/chatterbox.py`)
1. **Model + Voice pydantic types** — `ChatterboxModel(Model)` with `voices[]`,
   `ChatterboxModelVoice` with `id`/`name`.
2. **`ModelRegistry` subclass** — `list_remote_models()`, `list_local_models()`,
   `get_model_files()`, `download_model_files()`. Use `SUPPORTED_MODELS` set +
   `HfModelFilter` exactly like `kokoro_pytorch.py` does.
3. **`BaseModelManager[T]` subclass** — implement `_load_fn(model_id)` (load the
   library object) and `handle_speech_request(request) -> SpeechResponse`
   (generator yielding `Audio`). Decorate handler with `@traced_generator()`.
   `load_model()`/refcount/TTL come free from the base class.
4. **Module-level singletons** — `chatterbox_model_registry = ...`.

### Registration (the only edit to existing files): `shared/registry.py`
Copy longregen's optional-import pattern verbatim:
```python
CHATTERBOX_AVAILABLE = False
try:
    from speaches.executors.chatterbox import ChatterboxModelManager, chatterbox_model_registry
    CHATTERBOX_AVAILABLE = True
except ImportError:
    pass
```
then in `ExecutorRegistry.__init__`:
```python
self._chatterbox_executor: Executor | None = None
if CHATTERBOX_AVAILABLE:
    self._chatterbox_executor = Executor[ChatterboxModelManager, ChatterboxModelRegistry](
        name="chatterbox",
        model_manager=ChatterboxModelManager(config.tts_model_ttl),
        model_registry=chatterbox_model_registry,
        task="text-to-speech",
    )
```
and append it (if not None) to both `text_to_speech` and `all_executors`.
**That is the entire integration.** The dispatch is automatic via
`can_handle_model` on `Executor`.

### Deps: `pyproject.toml`
Add `chatterbox-tts` (+ `torch` CPU wheel) to a **optional dependency group**
(`[project.optional-dependencies] chatterbox = [...]`) so the base image stays
light and `CHATTERBOX_AVAILABLE` gates registration — same as longregen does for
pocket_tts/kokoro_pytorch.

---

## 2. The cloning wrinkle: `SpeechRequest` has no voice-sample field

`SpeechHandler.handle_speech_request(request: SpeechRequest)` where
`SpeechRequest = {model, voice, text, speed}`. **No field for a clone sample.**
This is the one genuine design question. Three options, ranked:

### Option A — `voice` as a reference id, samples stored server-side (simplest, recommended for v1)
- Pre-register clone voices by uploading a sample once → stored under
  `~/.cache/speaches/voices/<id>.wav` → listed as `ChatterboxModelVoice(id=<id>)`.
- `voice` field is just the id; the executor loads the matching sample path.
- **Zero protocol change.** Existing `/v1/audio/speech` + `/v1/audio/voices` work
  unchanged; clones appear as normal voices in the UI dropdown (the speaches-ui
  already lists per-model voices). The only new surface is a
  `POST /v1/audio/voices` (upload) to register a clone.
- This is exactly how Speaches already treats voices (Kokoro/Piper ship fixed
  voices; we just add user-defined ones for Chatterbox).

### Option B — extend `SpeechRequest` with optional `speaker_wav: Audio | None`
- Thread a sample through each request. More flexible (one-shot clones) but
  changes the shared protocol struct → touches every handler's signature and the
  OpenAI-compat boundary. Bigger blast radius. Defer.

### Option C — separate `/v1/audio/speech/clone` endpoint
- Avoids touching the protocol but fragments the API. The UI would need a second
  code path. Defer.

**Pick A.** It keeps the OpenAI-compatible shape intact, makes clones first-class
voices, and needs no speaches-ui changes beyond a "register voice" upload button.

---

## 3. Phase 1 — Chatterbox executor (file-by-file)

- [ ] **Fork** `speaches-ai/speaches` (or branch off `longregen/speaches` to start
      from the optional-executor pattern + up-to-date deps). Branch `feat/chatterbox`.
- [ ] **`pyproject.toml`**: add optional group `[chatterbox]` → `chatterbox-tts`,
      `torch` (CPU index). Keep base image slim.
- [ ] **`src/speaches/executors/chatterbox.py`** (~150 lines, model on
      `kokoro_pytorch.py`):
  - `SUPPORTED_MODELS = {"resemble-ai/chatterbox"}` (or the exact HF repo).
  - `ChatterboxModelVoice(name, language?)` + `ChatterboxModel(Model)`.
  - `ChatterboxModelRegistry(ModelRegistry)` — remote/local listing; voices
    include the built-in preset voices **plus** any user-registered clone samples
    discovered in `~/.cache/speaches/voices/`.
  - `ChatterboxModelManager(BaseModelManager["ChatterboxTTS"]])`:
    - `_load_fn`: `from chatterbox.tts import ChatterboxTTS; ChatterboxTTS.from_pretrained(device="cpu")`.
    - `handle_speech_request`: resolve `voice` → if a registered clone id, load
      its sample path and call `tts.generate(text, audio_prompt_voice=<path>)`;
      else use a preset voice. `yield Audio(...)`.
- [ ] **`src/speaches/executors/shared/registry.py`**: optional-import + register
      in `ExecutorRegistry` (exact pattern from §1). ~10 lines.
- [ ] **`src/speaches/config.py`**: (optional) add `chatterbox_device: Device = "auto"`
      if you want `CHATTERBOX__DEVICE=cpu` override; else reuse `tts_model_ttl`.
- [ ] **Clone registration endpoint**: `POST /v1/audio/voices` (multipart) → save
      sample to `~/.cache/speaches/voices/<id>.wav`. Reuses the existing voice-listing
      machinery so it shows in `/v1/models` · `voices[]` automatically.
- [ ] **Docker**: `Dockerfile.chatterbox` (or compose override) installing the
      optional group + CPU torch. Expect ~2–3 GB RAM loaded; pair with short
      `TTS_MODEL_TTL=30`.
- [ ] **Tests**: unit (generate non-empty bytes for a preset + a clone),
      integration (`/v1/audio/speech` with chatterbox model), regression
      (Kokoro/Piper unchanged).

---

## 4. speaches-ui changes (small, only for clone registration)

With Option A, the existing model+voice dropdowns **already work** for preset
Chatterbox voices once the model is downloaded — no code change. The only
addition is a UI to **register a clone voice**:
- [ ] `src/components/speak-panel.tsx`: when selected model is a cloning model
      (flag it: add `cloning: true` to the model type, or detect by id), show a
      "Add voice from sample" file picker + name field.
- [ ] `src/lib/client.ts`: `registerVoice(name, wavBlob)` → `POST /api/voices`
      (multipart); new proxy route `src/routes/api/voices.ts`.
- [ ] After upload, invalidate the models query → new voice appears in dropdown.

Everything else (synthesis, audio player, download) is reused as-is.

---

## 5. Phase 2 (optional, later) — GPT-SoVITS / XTTS v2

Same one-file executor + registry registration. Pick by need:
- **GPT-SoVITS v4** — top cloning quality, esp. CN/JP; ~real-time on Apple Silicon
  CPU. Two weight files (GPT + SoVITS) → `ModelFiles` holds both.
- **XTTS v2** — 17+ langs, official CPU support, CPML (personal-OK). The original
  "gold standard" cloner.
- **F5-TTS** — best prosody but 30–50× slower than realtime on CPU → offline/batch
  only. Only worth it if a GPU appears.

---

## 6. Effort & order

| Step | Effort | Deliverable |
|---|---|---|
| Branch off longregen/upstream + chatterbox deps + dev loop | 1h | boots, Kokoro/Piper still work |
| `chatterbox.py` executor (registry + manager + handler) | 3–4h | preset voices synthesize via `/v1/audio/speech` |
| Register in `shared/registry.py` (optional-import pattern) | 0.5h | model auto-dispatched |
| Clone-voice registration endpoint + cache dir | 1–2h | upload sample → new voice |
| Docker (CPU torch) + compose override | 1h | deployable |
| speaches-ui: clone-sample upload UI | 1–2h | end-to-end clone from browser |
| Tests (unit + integration + regression) | 2h | PR-ready |
| **Phase 1 total** | **~10–13h** | **Chatterbox cloning live, PR-able** |

Open the PR against `speaches-ai/speaches` referencing #596 — there's expressed
demand and the maintainer is active again. Fall back to a published fork only if
it stalls.

---

## 7. Reference file map (all read, all current)

**Upstream master** (`/tmp/speaches-upstream`):
- `src/speaches/executors/shared/base_model_manager.py` — `SelfDisposingModel[T]`, `BaseModelManager[T]` (ABC)
- `src/speaches/executors/shared/executor.py` — `Executor[Manager, Registry]`
- `src/speaches/executors/shared/handler_protocol.py` — `SpeechRequest`, `SpeechHandler`
- `src/speaches/executors/shared/registry.py` — `ExecutorRegistry` (the wiring point)
- `src/speaches/executors/piper.py` / `kokoro.py` — concrete ONNX TTS executors
- `src/speaches/config.py` — `tts_model_ttl`, `stt_model_ttl`, per-backend config

**longregen fork** (`/tmp/speaches-longregen`) — the torch/optional-import templates:
- `src/speaches/executors/kokoro_pytorch.py` — **best torch-based TTS template** (151 lines)
- `src/speaches/executors/pocket_tts.py` — cloning-capable torch TTS (203 lines)
- `src/speaches/executors/shared/registry.py` — optional-import + conditional registration pattern

**dograh fork** (`/tmp/speaches-dograh`) — Voxtral cloning executor + vllm runtime:
- `src/speaches/executors/voxtral.py` / `voxtral_mini.py`

**Relevant upstream issues/PRs**: #596, #556 (Chatterbox requests), #658 (FunASR
backend PR — reference), #622 (dev resumed).
