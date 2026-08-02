# Speaches Voice-Cloning Plan — add a TTS executor (Chatterbox first)

> **Goal:** add a voice-cloning TTS backend to Speaches by **copying an existing
> torch-TTS executor as the scaffold**, not by writing from scratch. Upstream the
> result as a PR (#596/#556 already request it; maintainer is active again per
> #622); fall back to a published fork only if it stalls.

This plan replaces two earlier wrong versions. The first was built on the
**obsolete** `if/elif` architecture from the stale `latest-cpu` docker image.
The second hand-waved "model on pocket_tts" without committing to it. **This
one says: literally copy `pocket_tts.py`, rename, swap the library, write one
cloning call.** All reference files are **vendored into this repo** at
`docs/reference/` (read them directly — no /tmp paths, no clones needed).

---

## 0. Exact source revisions (pinned)

| Source | Repo | Branch | Commit (SHA) | Cloned |
|---|---|---|---|---|
| Upstream | `speaches-ai/speaches` | `master` | `993994f7984bf3fe9655b267448328cf66fccb42` (2026-04-17) | /tmp/speaches-upstream |
| **Base fork (start here)** | `longregen/speaches` | `master` | `65de3b9b665fa2eb08a84198bffac86d47a141eb` (2026-05-04) | /tmp/speaches-longregen |
| Reference fork (voxtral) | `dograh-hq/speaches` | `master` | `52ffcff780fb16cd3b4270fbe23cf08b798ac98c` (2026-03-29) | /tmp/speaches-dograh |
| Chatterbox lib | `resemble-ai/chatterbox` | `master` | (default branch) | — |

**Start branch from `longregen/speaches@65de3b9`**, not upstream master. Reason:
longregen already added the optional-import executor wiring, the per-backend
config plumbing, and keeps deps current. You inherit the pattern instead of
porting it. Then rebase onto upstream master before opening the PR.

> `/tmp/speaches-*` clones are session-local. The actual files you need are
> **vendored in `docs/reference/`** (next section) so they survive.

---

## 1. Reference files — vendored in this repo (read these, they ARE the answer)

`docs/reference/` contains the exact source to copy/adapt. Do not re-derive.

| File | Origin | Role |
|---|---|---|
| **`longregen-pocket_tts.py`** | longregen@65de3b9 | **THE SCAFFOLD.** Copy → rename `chatterbox.py`. It's a complete torch TTS executor behind the optional-import pattern: Model/Voice types, Registry, `BaseModelManager` subclass, `handle_speech_request`, registration singletons. |
| `longregen-kokoro_pytorch.py` | longregen@65de3b9 | Second torch-TTS example (lighter; uses `SUPPORTED_MODELS` set matching — useful if Chatterbox has multiple model ids). |
| `longregen-registry.py` | longregen@65de3b9 | **THE WIRING.** `shared/registry.py` showing exactly where/how pocket_tts/kokoro_pytorch/qwen3 get conditionally registered. Your ~10-line edit goes here, mirroring pocket_tts. |
| `upstream-base_model_manager.py` | upstream@993994f | `SelfDisposingModel[T]` + `BaseModelManager[T]` ABC — the base you subclass (read-only; don't modify). |
| `upstream-handler_protocol.py` | upstream@993994f | `SpeechRequest` / `SpeechHandler` — the protocol your handler implements. |
| `upstream-executor.py` | upstream@993994f | `Executor[Manager, Registry]` dataclass — the registration unit. |

### What pocket_tts does NOT give you (be honest)
pocket_tts is **not** a cloning executor — `get_state_for_audio_prompt(request.voice)`
takes a *preset voice name*, not an audio sample. So pocket_tts is the **scaffold**
(registry/manager/handler/registration) but the **clone-from-sample call is the one
piece you write new**. That call is a single line — see §3.

---

## 2. The actual integration is two edits

**Edit 1 — new file `src/speaches/executors/chatterbox.py`** (copy of
`docs/reference/longregen-pocket_tts.py`, renamed + library-swapped). See §3.

**Edit 2 — `src/speaches/executors/shared/registry.py`**: copy the pocket_tts
block from `docs/reference/longregen-registry.py` and rename `pocket_tts`→
`chatterbox`:
```python
CHATTERBOX_AVAILABLE = False
try:
    from speaches.executors.chatterbox import ChatterboxModelManager, chatterbox_model_registry
    CHATTERBOX_AVAILABLE = True
except ImportError:
    pass
# …in ExecutorRegistry.__init__:
self._chatterbox_executor: Executor | None = None
if CHATTERBOX_AVAILABLE:
    self._chatterbox_executor = Executor[ChatterboxModelManager, ChatterboxModelRegistry](
        name="chatterbox",
        model_manager=ChatterboxModelManager(config.tts_model_ttl),
        model_registry=chatterbox_model_registry,
        task="text-to-speech",
    )
# append self._chatterbox_executor to text_to_speech + all_executors (guard None)
```
Plus `pyproject.toml`: add optional group `[chatterbox]` → `chatterbox-tts` +
`torch` (CPU index URL) so `CHATTERBOX_AVAILABLE` gates registration and the base
image stays slim.

**That is the entire core integration.** Dispatch is automatic via
`Executor.can_handle_model`.

---

## 3. Chatterbox's real API (verified from resemble-ai/chatterbox README, master)

```python
from chatterbox.tts import ChatterboxTTS          # base model, CPU-supported
model = ChatterboxTTS.from_pretrained(device="cpu")           # explicit CPU
wav   = model.generate(text, audio_prompt_path="ref.wav")     # ← THE clone call
# presets (no clone): model.generate(text)
# also: ChatterboxTurboTTS (350M, lower-latency) and ChatterboxMultilingualTTS (23+ langs)
```
`audio_prompt_path` is the clone-sample argument. This is the **only new line**
relative to the pocket_tts scaffold — everything else (load, refcount, TTL,
yielding `Audio` chunks) is inherited/copied.

### Clone-voice registration (Option A — recommended)
`SpeechRequest` is `{model, voice, text, speed}` — **no sample field by design.**
Don't change the protocol. Instead: register clone samples *as voices*:
- `POST /v1/audio/voices` (multipart) saves `~/.cache/speaches/voices/<id>.wav`.
- `ChatterboxModelRegistry.list_local_models()` lists preset voices **plus** any
  `*.wav` found in that dir as `ChatterboxModelVoice(id=<id>)`.
- In `handle_speech_request`, if `request.voice` matches a registered clone id,
  pass its path as `audio_prompt_path=...`; else `generate(text)` for presets.
- **Zero protocol change.** Clones appear as normal voices in `/v1/models` → the
  existing speaches-ui dropdown lists them automatically. UI only needs an upload
  button.

(Alternatives B/C — extend `SpeechRequest` with `speaker_wav`, or a separate
`/v1/audio/speech/clone` — defer; they touch the OpenAI-compat boundary.)

---

## 4. Phase 1 checklist (concrete, reuse-first)

- [ ] Branch `feat/chatterbox` off **longregen@65de3b9** (`git remote add longregen …; fetch; checkout`).
- [ ] `cp docs/reference/longregen-pocket_tts.py → src/speaches/executors/chatterbox.py`; rename symbols `PocketTTS*`→`Chatterbox*`.
- [ ] Swap the library import: `from pocket_tts import TTSModel` → `from chatterbox.tts import ChatterboxTTS`.
- [ ] `_load_fn`: `return ChatterboxTTS.from_pretrained(device="cpu")`.
- [ ] `handle_speech_request`: replace the `get_state_for_audio_prompt`/`generate_audio_stream` block with `model.generate(request.text, audio_prompt_path=<clone path if any>)` → yield `Audio(...)`.
- [ ] `list_local_models`: add directory scan of `~/.cache/speaches/voices/*.wav` → clone voices.
- [ ] `pyproject.toml`: optional group `[chatterbox]` (`chatterbox-tts`, torch CPU).
- [ ] `shared/registry.py`: copy the pocket_tts registration block, rename (Edit 2 above).
- [ ] Clone endpoint: `POST /v1/audio/voices` multipart → save sample.
- [ ] Docker `Dockerfile.chatterbox` (or compose override) installing the optional group. Expect ~2–3 GB RAM loaded → short `TTS_MODEL_TTL=30`.
- [ ] Tests: preset gen, clone gen, regression (Kokoro/Piper unchanged).
- [ ] Rebase onto upstream `speaches-ai/speaches@master`; open PR referencing #596.

---

## 5. speaches-ui changes (small — only the clone upload)

Preset Chatterbox voices need **no UI change** (dropdowns already read
`/v1/models` per-model voices). The only addition is a clone-registration UI:
- [ ] `speak-panel.tsx`: when selected model is a cloning model (flag via model id
      or a `cloning: true` field added to the type), show "Add voice from sample"
      (file picker + name).
- [ ] `lib/client.ts`: `registerVoice(name, wavBlob)` → `POST /api/voices`.
- [ ] New proxy route `src/routes/api/voices.ts` (multipart passthrough).
- [ ] Invalidate models query after upload → new voice appears.

Synthesis/player/download are reused unchanged.

---

## 6. Phase 2 (optional) — GPT-SoVITS / XTTS v2

Same copy-scaffold dance (use pocket_tts or kokoro_pytorch as the base):
- **GPT-SoVITS v4** — top clone quality, CN/JP strong, ~real-time on Apple Silicon
  CPU. Two weight files (GPT + SoVITS) → `ModelFiles` holds both paths.
- **XTTS v2** — 17 langs, official CPU support, CPML (personal-OK), original gold standard.
- **F5-TTS** — best prosody, but 30–50× slower than realtime on CPU → batch only.

---

## 7. Effort

| Step | Effort | Deliverable |
|---|---|---|
| Branch off longregen + cp pocket_tts→chatterbox + rename + lib swap | 1h | compiles, registers |
| `_load_fn` + `handle_speech_request` (the one clone call) + preset voices | 2h | `/v1/audio/speech` works w/ presets |
| Clone-voice dir scan + `POST /v1/audio/voices` endpoint | 1–2h | upload sample → voice |
| pyproject optional group + Dockerfile.chatterbox (CPU torch) | 1h | deployable |
| speaches-ui clone-upload button + proxy route | 1–2h | end-to-end clone |
| Tests + rebase + PR | 2h | PR-able against #596 |
| **Phase 1 total** | **~8–11h** | **Chatterbox cloning live** |

---

## 8. Why Chatterbox (not XTTS-first as the old plan said)

| | XTTS v2 (old pick) | **Chatterbox** |
|---|---|---|
| Cloning | ✅ 3–6s sample | ✅ beats ElevenLabs (blind test) |
| Languages | 17+ | **23+ (V3)** |
| License | CPML (non-commercial) | **MIT** (permissive → clean PR) |
| CPU | official CPU support | explicit `device="cpu"` |
| Upstream demand | none | **requested (#596, #556)** |
| Model family | one | base + Turbo (350M) + Nano + Multilingual |

---

## 9. Source of truth for this plan

Read the vendored files in `docs/reference/` — they are the actual code at the
pinned SHAs (§0). If the forks drift later, those copies remain the reference.
The clones live at `/tmp/speaches-{upstream,longregen,dograh}` only for this
session; refresh with `git clone --depth 1` if you need live source.

