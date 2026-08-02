# Speaches Fork Plan — Voice Cloning & New TTS Backends

> Goal: fork `speaches-ai/speaches`, add first-class executors for voice-cloning
> backends (XTTS v2 first, then GPT-SoVITS / F5-TTS) so cloning models appear in
> the same `/v1/audio/speech` + `/v1/audio/voices` API as Kokoro/Piper, with no UI
> changes required. Personal use → non-commercial licenses are fine.

This plan is derived from reading the **actual Speaches source** in the running
`ghcr.io/speaches-ai/speaches:latest-cpu` image (master, v0.1.0 pyproject /
v0.9.0-rc.3 tags). Every file path and pattern below is real, not invented.

---

## 0. How Speaches dispatches today (the template to copy)

Speaches has **no plugin system**. Each TTS backend is a hand-written
"executor" selected by an `if/elif` on the HuggingFace model card. Adding a
backend means writing one executor module + wiring it in 3 places. Every
existing backend follows this exact shape:

```
src/speaches/
├── model_manager.py            ← SelfDisposingModel[T] (REUSE, don't touch)
├── executors/
│   └── <name>/
│       ├── model_manager.py    ← <Name>ModelManager: load/unload w/ TTL
│       └── utils.py            ← HF filter, voice list, generate_audio()
├── dependencies.py             ← instantiate one Manager per backend (FastAPI deps)
└── routers/
    ├── speech.py               ← the if/elif dispatch for POST /v1/audio/speech
    └── models.py               ← aggregates each registry for GET /v1/models + /v1/audio/voices
```

**The 5 touch-points to add a backend** (reference: how `piper/` does it):

1. **`executors/<name>/utils.py`** — define:
   - `LIBRARY_NAME`, `TASK_NAME_TAG`, `TAGS` constants (HF search filter)
   - a `<Name>ModelVoice(BaseModel)` (id/name/language, gender optional)
   - a `<Name>Model(Model)` pydantic type (adds `sample_rate`, `voices`)
   - an `hf_model_filter = HfModelFilter(library_name=..., task=..., tags=...)`
   - a `<Name>ModelRegistry(ModelRegistry)` implementing:
     - `list_remote_models()` — yield `<Name>Model` from `huggingface_hub.list_models`
     - `list_local_models()` — yield from cached repos (filtered by card data)
     - `get_model_files(model_id)` → `<Name>ModelFiles` (paths to weights/config)
     - `download_model_files(model_id)` — `huggingface_hub.snapshot_download(...)`
   - `model_registry = <Name>ModelRegistry(hf_model_filter=...)`  (module singleton)
   - `generate_audio(model, text, voice, *, speed, sample_rate)` → `Generator[bytes]`
   - **For cloning**: also `generate_cloned_audio(model, text, speaker_wav, ...)`
2. **`executors/<name>/model_manager.py`** — a `<Name>ModelManager` class:
   - `__init__(self, ttl, ...)` — store ttl + backend-specific opts
   - `_load_fn(self, model_id)` → load the library object (e.g. `XTTS`)
   - `load_model(model_id)` / `unload_model(model_id)` / `_handle_model_unloaded`
   - Uses `SelfDisposingModel[<LibType>]` for refcount + TTL offload (copy Kokoro's verbatim, swap the type + `_load_fn`)
3. **`dependencies.py`** — add:
   ```python
   from speaches.executors.<name>.model_manager import <Name>ModelManager
   @lru_cache
   def get_<name>_model_manager() -> <Name>ModelManager:
       return <Name>ModelManager(config.whisper.ttl, ...)  # reuse ttl; add own config later
   <Name>ModelManagerDependency = Annotated[<Name>ModelManager, Depends(get_<name>_model_manager)]
   ```
4. **`routers/speech.py`** — add an `elif` branch in the dispatch:
   ```python
   elif <name>_utils.hf_model_filter.passes_filter(model_card_data):
       manager = get_<name>_model_manager()  # via dependency
       with manager.load_model(model_id) as model:
           audio_bytes = <name>_utils.generate_audio(model, text, voice, ...)
   ```
5. **`routers/models.py`** — in `get_remote_models()` and the local-models path,
   add `models.extend(list(<name>_model_registry.list_remote_models()))` (and local).

That's it. The UI already lists anything `/v1/audio/voices` returns — **zero UI
work** for non-cloning voices. For cloning, the only UI addition is a way to pass
a `speaker_wav` (see §3).

### Key shared utilities to reuse (do NOT reinvent)
- `speaches.model_manager.SelfDisposingModel[T]` — refcount + TTL timer. Generic.
- `speaches.hf_utils` — `HfModelFilter`, `extract_language_list`,
  `get_cached_model_repos_info`, `get_model_card_data_from_cached_repo_info`,
  `list_model_files`. Every executor uses these.
- `speaches.model_registry.ModelRegistry` — abstract base; subclass it.
- `speaches.audio.resample_audio(bytes, from, to)` — sample-rate conversion.
- `speaches.config.OrtOptions` — ONNX provider config (only relevant for ONNX backends like Kokoro/Piper; XTTS/SoVITS/F5 are torch, ignore OrtOptions).

### Where the model manager gets its TTL today (a quirk to know)
`dependencies.py` reuses `config.whisper.ttl` for **all** TTS managers (marked
`# HACK: should have its own config`). For the fork, add a dedicated
`TTSConfig`/per-backend config so cloning models can have a different TTL than
whisper. Low priority — can reuse `config.whisper.ttl` to start.

---

## 1. Backend selection (research-grounded)

Cloning backends ranked for **CPU inference** (your devbox has no GPU), personal use:

| Backend | Clone quality | CPU speed | Multilingual | License (personal OK?) | Pick? |
|---|---|---|---|---|---|
| **XTTS v2** (Coqui) | ⭐⭐⭐⭐⭐ gold standard | Slow but **officially CPU-supported** | ✅ 17+ langs | CPML non-commercial → **fine for personal** | ✅ **Phase 1** |
| **GPT-SoVITS v2/v4** | ⭐⭐⭐⭐⭐ "crazy good" | ~real-time on Apple Silicon CPU | CN/JP strong | MIT-ish → fine | ✅ Phase 2 |
| **F5-TTS** | ⭐⭐⭐⭐ | 30–50× slower than real-time on CPU | moderate | CC-BY-NC → fine | ⚠️ offline/batch only on CPU |
| **OpenVoice V2** | ⭐⭐⭐⭐ (tone conversion) | Fast/light | Yes | CC-BY-NC → fine | later (different paradigm) |
| **MeloTTS** | ⭐⭐ (weak clone) | ⭐⭐⭐⭐⭐ CPU-opt | Good | MIT | skip clone; great non-clone CPU |
| Kokoro (have it) | no clone | fast CPU | Yes | Apache | keep for non-clone |
| Piper (have it) | no clone | fastest | Yes | MIT | keep for non-clone |

**Phase 1 = XTTS v2.** Reason: only cloning model with **official CPU support**,
17+ languages, 3–6s sample, the de-facto reference. Coqui's `TTS` PyPI package
(`pip install TTS`) loads it directly: `XTTS().tts_to_file(text, speaker_wav=...)`.

Sources: [BentoML 2026](https://www.bentoml.com/blog/exploring-the-world-of-open-source-text-to-speech-models),
[Spheron XTTS/F5/OpenVoice](https://www.spheron.network/blog/self-host-voice-cloning-gpu-cloud-xtts-f5-tts-openvoice-v2/),
[r/LocalLLaMA comparison](https://www.reddit.com/r/LocalLLaMA/comments/1g36cm6/texttospeech_comparison_between_xttsv2_f5tts_and/).

---

## 2. Phase 1 — XTTS v2 executor (detailed, file by file)

### 2.1 Fork setup
- [ ] Fork `speaches-ai/speaches` → your GitHub.
- [ ] Clone, create branch `feat/xtts-executor`.
- [ ] AddXTTS deps to `pyproject.toml`: `TTS` (Coqui), `torch` (CPU wheel),
  `torchaudio`. Pin versions; `TTS` is heavy (~1.8GB model + torch).
- [ ] Verify the dev loop: `uv sync`, `uv run python -m speaches` boots.
- [ ] Smoke-test existing Kokoro/Piper still work (regression baseline).

### 2.2 Config — `src/speaches/config.py`
- [ ] Add a per-backend config so XTTS isn't forced through WhisperConfig:
  ```python
  class XttsConfig(BaseModel):
      device: Device = "auto"      # resolves to cpu here
      ttl: int = Field(default=300, ge=-1)
      use_deepspeed: bool = False  # CPU: leave false
      lowvram: bool = True         # CPU-friendly
  ```
- [ ] Add `xtts: XttsConfig = XttsConfig()` to `Config(BaseSettings)`.
  → env: `XTTS__DEVICE=cpu`, `XTTS__TTL=30`, etc. (mirrors the `WHISPER__` pattern).

### 2.3 Executor — `src/speaches/executors/xtts/`
- [ ] **`utils.py`**:
  - `LIBRARY_NAME="TTS"`, `TASK_NAME_TAG="text-to-speech"`, `TAGS={"speaches","xtts"}`
    (or skip HF remote listing; XTTS v2 model is `tts_models/multilingual/multi-dataset/xtts_v2`
     in Coqui's catalog — may need a custom registry, not HF search).
  - `XttsVoice(BaseModel)`: `name`, `language`, `speaker_wav: Path | None`
    (the clone sample; `None` = built-in default speaker).
  - `XttsModel(Model)`: `sample_rate=24000`, `voices: list[XttsVoice]`.
  - `XttsModelRegistry(ModelRegistry)`: since XTTS isn't a single HF repo with the
    `tags` convention, implement `list_local_models()` to report the single
    `coqui/XTTS-v2` model when present; `list_remote_models()` can yield the canonical
    `coqui/XTTS-v2`. `get_model_files` → the Coqui model dir.
  - `generate_audio(xtts, text, speaker, language, speed, sample_rate)` → sync
    generator wrapping `xtts.tts(text, speaker_wav=speaker_wav, language=language)`.
  - **`generate_cloned_audio(xtts, text, speaker_wav_path, language, ...)`** — the
    clone-specific path (speaker_wav is a path to a user-uploaded sample).
- [ ] **`model_manager.py`** — `XttsModelManager`:
  - `_load_fn(model_id)` → `from TTS.api import TTS; TTS(model_name="xtts_v2", gpu=False)`
  - copy Kokoro's `load_model`/`unload_model`/lock structure exactly; type param = `TTS`.
  - memory: `lowvram=True` so Coqui moves weights to CPU RAM only at inference.

### 2.4 Wiring — `src/speaches/dependencies.py`
- [ ] Import `XttsModelManager`, add `get_xtts_model_manager()` returning
  `XttsModelManager(config.xtts.ttl, config.xtts.device, ...)`, expose
  `XttsModelManagerDependency`.

### 2.5 Dispatch — `src/speaches/routers/speech.py`
- [ ] Add `elif xtts_utils.hf_model_filter.passes_filter(model_card_data):`
  (or match on `model_id == "coqui/XTTS-v2"`) →
  `with xtts_manager.load_model(model_id) as m: generate_audio(m, ...)`.
- [ ] **Clone endpoint**: add `POST /v1/audio/speech/clone` (or extend the existing
  endpoint to accept an optional `speaker_wav` multipart upload). See §3.

### 2.6 Listing — `src/speaches/routers/models.py`
- [ ] In `get_remote_models()` + local path, add
  `models.extend(list(xtts_model_registry.list_remote_models()))`.

### 2.7 Tests
- [ ] Unit: `generate_audio` with a known speaker_wav produces non-empty bytes.
- [ ] Integration: `POST /v1/audio/speech` with model `coqui/XTTS-v2` + a default
      speaker returns audio; `POST /v1/audio/speech/clone` with an uploaded wav works.
- [ ] Regression: Kokoro/Piper endpoints unchanged.

### 2.8 Packaging / Docker
- [ ] New `Dockerfile.xtts` (or extend the existing multi-stage): torch CPU wheel
  (`--index-url https://download.pytorch.org/whl/cpu`), `TTS`, `ffmpeg`.
- [ ] Compose: XTTS model is ~1.8GB → expect ~2.5–3.5GB RAM when loaded. Pair with
  the short TTL (`XTTS__TTL=30`) so it frees after use, like whisper.

---

## 3. The UI side — passing a voice sample for cloning

The OpenAI `/v1/audio/speech` schema has no `speaker_wav` field. Two options:
- **(A) Extend the existing endpoint** with an optional `speaker_wav` multipart
  file (cleanest for the UI). If absent → use a built-in speaker.
- **(B) New `POST /v1/audio/speech/clone`** that requires a speaker sample.

Recommended: **(A)**, optional multipart. Then in `speaches-ui`:
- [ ] `src/components/speak-panel.tsx`: when the selected model is a *cloning* model
  (flag from `/v1/models`, e.g. a `cloning: true` field we add to `XttsModel`),
  show a "Voice sample" file picker + record button. Send it as `speaker_wav`.
- [ ] `src/lib/client.ts` `postSpeak()`: if `speakerWav` present, send multipart
  instead of JSON; server route `src/routes/api/speak.ts` forwards it.
- [ ] Server route stays OpenAI-shaped for Kokoro/Piper; only branches when
  `speaker_wav` is present.

Net UI change: one conditional file picker. Everything else reuses the existing
model/voice dropdown machinery (which already reads `/v1/audio/voices`).

---

## 4. Phase 2 — GPT-SoVITS (after XTTS ships)

Same 5 touch-points. Differences:
- Model is split (GPT + SoVITS weights) → `<Name>ModelFiles` holds 2 paths.
- Reference repo: [RVC-Boss/GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS);
  Python API: `gpt_sovits` package. CPU RTF ~0.5 on Apple Silicon (benchmark).
- Cloning is its whole purpose → speaker sample is the primary input.
- Strong for CN/JP; pair with XTTS for Western languages.

---

## 5. Phase 3 (optional) — F5-TTS / OpenVoice / MeloTTS

- **F5-TTS**: only worthwhile if you later get a GPU (30–50× slower than realtime
  on CPU → batch/offline only). Same executor pattern.
- **OpenVoice V2**: different paradigm (voice *conversion*, not TTS-from-text).
  Would be a separate route, not under `/v1/audio/speech`. Defer.
- **MeloTTS**: not a cloner but the fastest multilingual CPU TTS — add as a plain
  (non-cloning) executor if you want more non-clone variety. Same pattern, no speaker_wav.

---

## 6. Execution order & effort estimates

| Step | Effort | Deliverable |
|---|---|---|
| Fork + XTTS deps + dev loop | 1–2h | boots, Kokoro/Piper still work |
| `XttsConfig` + executor (`utils.py`, `model_manager.py`) | 3–4h | model loads/unloads w/ TTL |
| Wire dependencies + speech.py dispatch | 1–2h | `POST /v1/audio/speech` works w/ XTTS |
| Clone endpoint (speaker_wav) + models.py listing | 1–2h | cloning works via curl |
| Docker + compose (CPU torch) | 1h | deployable image |
| UI: conditional voice-sample picker + client multipart | 1–2h | end-to-end clone from UI |
| Tests (unit + integration + regression) | 2–3h | safe to merge |
| **Phase 1 total** | **~10–15h** | **XTTS v2 cloning live** |
| Phase 2 (GPT-SoVITS) | ~8–12h | better cloning, esp. CN/JP |

---

## 7. Risks / gotchas

- **TTS (Coqui) install is heavy** (~1.8GB model + torch CPU ~200MB). Build a
  separate Docker image, don't bloat the base Speaches image. Expect ~3GB RAM at inference.
- **CPML license** (XTTS v2): non-commercial. Fine for personal use — do not expose
  the service commercially. Document this in the fork README.
- **`TTS.api.TTS` is sync**; Kokoro's `generate_audio` is an async generator.
  Run Coqui inference in a threadpool (`anyio.to_thread` / `loop.run_in_executor`)
  to avoid blocking the event loop — copy Piper's sync-generator approach + wrap.
- **Streaming**: XTTS can stream chunks; wire it as a generator like Piper's
  `synthesize_stream_raw` to keep `/v1/audio/speech` streaming behavior.
- **CPU speed**: XTTS on CPU is slow (multi-second for a sentence). Set
  expectations in the UI ("cloning models are slower on CPU"). Short TTL keeps RAM bounded.
- **Upstream sync**: keep the fork's `main` tracking `speaches-ai/speaches:master`;
  rebase feature branches. The 5 touch-points are small, conflicts will be localized.

---

## 8. Reference file map (verified in the running image)

To implement, read these files first — they ARE the template:
- `src/speaches/model_manager.py` — `SelfDisposingModel[T]` (reuse unchanged)
- `src/speaches/executors/kokoro/{model_manager,utils}.py` — async ONNX backend (closest to "wraps a lib")
- `src/speaches/executors/piper/{model_manager,utils}.py` — sync-generator backend (the pattern XTTS will follow)
- `src/speaches/dependencies.py` — manager instantiation + FastAPI deps
- `src/speaches/routers/speech.py` — the `if/elif` dispatch + handler
- `src/speaches/routers/models.py` — `/v1/models` + `/v1/audio/voices` aggregation
- `src/speaches/config.py` — `WhisperConfig`/`OrtOptions`/`Config(BaseSettings)` (env: `WHISPER__`, `XTTS__`)
- `src/speaches/hf_utils.py` — HF filtering/caching helpers (reuse)
