# bisik by rygh v1.2.0

<p align="center">
  <img src="https://raw.githubusercontent.com/rygh30/bisik-by-rygh/main/docs/design/cover_2560x1440.png" width="800" alt="bisik by rygh v1.2.0">
</p>

## What's New in v1.2.0

### 1. Critical Fixes (P0)
- **MOGRT Property Mapping & Newline Normalization:** Fixed deterministic fallback index order (`[0] = WordTimingJSON`, `[1] = CaptionText`), normalized `\r` line breaks for Adobe TextDocument run-lengths, and prevented duplicate `bisik_` clip prefixes.
- **Indonesian NLP Protection:** Protected Indonesian reduplication words (`sama-sama`, `hati-hati`, `jalan-jalan`, etc.) from false stutter deletion, added explicit `Remove Fillers` & `Remove Stutters` toggles, and improved currency/nominal keyword detection (`Rp`, `IDR`, `USD`, `juta`, `miliar`, `persen`).
- **Portrait Scaling & Chunking:** Added proportional portrait scale calculation (`Math.round(w / 1080 * 100)`) and narrower `24 CPL` wrapping for vertical 9:16 sequences.
- **NTSC & Drop-Frame Timecodes:** Exact `23.976` (`24000/1001`) calculation and SMPTE drop-frame `;` formatting for `29.97` and `59.94` fps.
- **Resilient Whisper Engine & Installer:** Added 30 MB minimum model validation, resettable capability cache on probe errors, `bisik_scratch` temp protection, graceful `SIGTERM` termination, resumable `.part` downloads (`curl -C -`), and optional Silero VAD setup.

### 2. Performance, Modular Architecture & Hardening (P1–P2)
- **Non-Blocking Startup:** Extracted `client/styles/main.css` from `client/index.html`, moved macOS JXA font scanning to async with `font-cache.json` disk caching, and prioritized `Regular`/`Medium` font weights.
- **Modular Client Architecture:** Split `client/main.js` into focused `client/ui/*` and `client/services/*` modules with sanitized DOM creation (eliminated dynamic `innerHTML`).
- **Batch Render & Abort Control:** Added 20-segment chunked MOGRT batching with progress status and a **Cancel Render** button.
- **All Unmuted Tracks (Mix):** Added multi-track audio mix (`amix`) support for transcription across active dialogue tracks, plus single-track selection inside nested sequences.

### 3. Leaner & Cleaner Packaging (P3)
- Removed legacy unused assets and AppleDouble (`._*`) metadata from macOS `.pkg` and Windows `.zxp` payloads, cutting installer size cleanly.
- Verified **110/110** automated tests across 27 suites (`npm test`).

---

## Release Assets

| Package File | Architecture / OS | Description |
| :--- | :--- | :--- |
| `bisik_by_rygh_macOS_v1.2.0.zip` | macOS Apple Silicon (M1/M2/M3/M4) | Clean PKG installer + resumable AI engine & Silero VAD setup |
| `bisik_by_rygh_macOS_Intel_v1.2.0.zip` | macOS Intel (x86_64) | Clean PKG installer + standalone precompiled `whisper-cli` (no Homebrew required) |
| `bisik_by_rygh_Windows_v1.2.0.zip` | Windows 10 / 11 (64-bit) | Signed ZXP package + 1-click batch & resumable PowerShell AI setup |
