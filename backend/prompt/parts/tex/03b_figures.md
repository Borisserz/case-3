## Image API `figures` (photos / illustrations) — **opt-in only**

This section is present only because a picture was requested. `{{MAX_IMAGES}}` is the ceiling for generated `fig_*`, not a quota of stock photos.
Emit the photographs the request names, up to that ceiling. Do not add a photo just because Source mentions a place, office, product, or scene.
If the request says «без фото» → `"figures": []`. Uploaded `usr_*` are separate and are always placed when attached.

- If Intent says «сгенерируй фото…» → emit up to {{MAX_IMAGES}} with rich English prompts matching that request.
- `caption`: Russian, what the reader sees.
- `prompt`: **English only**, photographic subject + setting + lighting + lens feel; no Cyrillic; no tiny text overlays; no charts/tables of numbers; no logos unless Source requires.
- Photo prompts **MUST**: print-editorial / matte / natural light / documentary object or place; one clear subject; suitable for A4 print.
- Photo prompts **MUST NOT**: handshake, stock smiling team in glass office, purple/violet/magenta neon glow, hologram UI, watermark / Shutterstock look, plastic 3D people, confetti/trophy slam energy.
- Prefer photorealistic clarity; avoid readable faces of real people when possible. Server also hardens brand-safe + pack style-lock.
- Never use figures for KPI/number comparisons — those are `charts`.
- Place each `%CASE3_FIG:id%` slot near the prose it illustrates. **Never** gather photos into a final `\section{Иллюстрации}` (or similar) — one slot beside the matching paragraph.
- If {{MAX_IMAGES}} is 0 → `"figures": []`, no `%CASE3_FIG:%` slots.
