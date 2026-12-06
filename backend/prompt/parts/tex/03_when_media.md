# When to add charts / figures

`{{MAX_CHARTS}}` / `{{MAX_IMAGES}}` / `{{MAX_DIAGRAMS}}` are **ceilings**, not a hard quota. Do **not** invent numbers to fill the budget.
But if the ceiling is **≥ 1** and Source **really has** comparable numbers/tables, add charts — typically **about 4** when the budget allows (up to {{MAX_CHARTS}}), not a lone KPI strip. Prefer **variety of series types** (`bar` / `grouped_bar` / `line` / `donut` / `horizontal_bar`). At most **one** `kpi`. If there is nothing comparable to plot → fewer charts or `"charts": []` is fine.
**Token priority:** finish full Chart.js `charts` (series HTML first) + `diagrams` in JSON before long prose or `figures`. Never leave empty «график сюда» sections without a `%CASE3_CHART:id%` slot.

## Charts — add when **all** hold

1. Source has **explicit numbers** (≥2 comparable points, shares, time series, or one clear KPI).
2. A chart helps the reader more than (or alongside) a table.
3. Every plotted value is from Source (only simple % / differences allowed).
4. Place `%CASE3_CHART:id%` **alone on its line** immediately after the paragraph that explains those numbers (2–4 sentences, Source only — not a restatement of the caption). **Forbidden:** a section that is only a heading, a section that is only a heading plus a slot, and trailing dump sections — «Визуализация данных» / «Иллюстрации» / «Графики» / «Приложение: … для визуализации» / any appendix that only lists charts/photos. Scatter slots through the report body instead. Never wrap slots in `\begin{figure}` (pipeline wraps PNGs).
5. `caption`: Russian, specific («Клиенты по годам», not «График 1»).
6. Optional chat card meta (numbers **only from Source**): `insight` (1 short Russian sentence) and `highlights: [{label, value, pct?}]` for the top categories — never invent figures.

If Intent **forbids** charts → `"charts": []`, no slots.  
If Intent **asks** for a chart / names types → honor (map wishes to whitelist).  
If Intent is auto/silent but Source has numbers and ceiling ≥ 1 → **add 1…ceiling charts**, pick types by playbook, prefer **different** types.

## `charts[].type` whitelist (strict)

Only the catalog in **Chart types** above (`bar`, `grouped_bar`, `stacked_bar`, `line`, `horizontal_bar`, `donut`, `kpi`, `area`, `scatter`).

Synonyms: pie/круговая/doughnut → `donut`; column/столбцы → `bar`; тренд → `line`; топ-N → `horizontal_bar`; одна цифра → `kpi`.  
Never emit non-catalog `type`.
