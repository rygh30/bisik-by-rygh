# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Video editors working inside Adobe Premiere Pro across both short-form social content (TikTok, Reels, YouTube Shorts, podcasts) and long-form documentary, film, and commercial edits. They often keep the extension docked in narrow sidebars (down to `240px` wide) alongside their timeline as well as in wider studio panels (`440×712` default).

## Product Purpose

Deliver 100% offline, privacy-first speech transcription and kinetic `.mogrt` caption generation inside Adobe Premiere Pro with zero cloud uploads, zero API keys, and zero recurring subscriptions.

## Positioning

Local FFmpeg 16 kHz audio extraction and local `whisper.cpp` token-level transcription mapped to Premiere Pro's universal tick rate (`254,016,000,000` ticks/sec) and 21 native `.mogrt` templates, offered as a one-time commercial purchase where editors retain full ownership of all outputs.

## Operating Context

Runs as an Adobe Premiere Pro CEP panel (`CSXS 11.0`, Premiere Pro `22.0+`, `--enable-nodejs` and `--mixed-context`) on macOS (Apple Silicon & Intel) and Windows. Integrates directly with active Premiere Pro sequences (including nested sequences), local `ffmpeg` and `whisper-cli` binaries, local GGML speech models (`~/.whisper-models`), and local system fonts. Interface copy is in English while supporting transcription in Indonesian, English, and 99+ Whisper languages.

## Capabilities and Constraints

- **Capabilities:** Track-aware audio extraction (Entire Sequence, In/Out Range, Selected Clips, nested sequences), interactive word-chip editor with Premiere playhead sync (`Sync CTI`), word-level keyword starring and forced clip breaks, find/replace, filler removal, broadcast QC indicators (`>20 CPS` / `>38 CPL`), SRT/JSON import and export, 3-channel color control (font, highlight, particle/box), 21 MOGRT presets across 4 categories (`Calm`, `Word`, `Dynamic`, `Style`), searchable system font picker with 5 recent fonts, and persistent custom presets/favorites.
- **Constraints:** Must synchronize with Premiere Pro's Adobe Spectrum host theme across all 4 brightness levels (darkest, standard dark, medium light, lightest); must remain usable at the `240×380` minimum docked panel size; UI text must stay in English; never introduce cloud dependencies, API key prompts, or subscription messaging; preserve DOM IDs and MOGRT asset contracts verified by `tests/domConsistency.test.js`.

## Brand Commitments

- Brand name and lowercase styling: `bisik by rygh`.
- Strict local-only, privacy-first positioning (offline FFmpeg + Whisper.cpp, no cloud/API keys/subscriptions).
- Native Adobe Spectrum theme synchronization across dark and light Premiere Pro environments.
- English UI copy with multilingual transcription support (Indonesian, English, 99+ languages).

## Evidence on Hand

- Extension implementation: `client/index.html`, `client/main.js`, `client/lib/presets.js`, `client/lib/transcript.js`, `client/lib/whisper.js`, `host/index.jsx`, `CSXS/manifest.xml`.
- 21 compiled `.mogrt` files and `assets/caption-presets.json`.
- Promotional and visual reference assets: `docs/design/cover_2560x1440.png`, `docs/design/slide1_audio_whisper_1080x1080.png` through `slide5_why_bisik_comparison_1080x1080.png`, `docs/bisik_panel_clean_hd.png`, `docs/bisik_panel_full_hd.png`, and `docs/EULA.md`.
- No customer testimonials, press quotes, or external case studies exist in the repository; future surfaces must not fabricate them.

## Product Principles

- **Local-First Privacy:** All audio, transcripts, models, and rendering stay strictly on the editor's machine.
- **Timeline-Accurate Control:** Every edit in the word grid maps cleanly to frame-quantized Premiere Pro timeline clips without manual re-timing.
- **Native Premiere Fit:** Respect Adobe Spectrum brightness themes, compact `240px+` docked widths, and fast keyboard/mouse workflows next to the timeline.
- **Non-Destructive Safety:** Pre-check target tracks before inserting, remove only `bisik_`-owned clips when clearing, and preserve reliable undo/redo during transcript edits.
