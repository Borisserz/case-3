"""Human-facing diagram type catalog (RU) ↔ Mermaid ``diagrams[].type``."""

from __future__ import annotations

import re
from typing import Any

from case3.diagrams import DIAGRAM_TYPES

DIAGRAM_TYPE_IDS = frozenset(DIAGRAM_TYPES)

# id → (RU title, short description)
_CATALOG: dict[str, tuple[str, str]] = {
    "flowchart": ("Процесс", "шаги и ветки решения"),
    "sequence": ("Диалог", "кто кому пишет / обмен сообщениями"),
    "mindmap": ("Карта", "дерево тем от корня"),
    "timeline": ("Таймлайн", "этапы во времени"),
    "stateDiagram": ("Состояния", "статусы и переходы"),
}

# Longer / more specific aliases first.
_ALIASES: list[tuple[str, str]] = [
    ("stateDiagram", r"state\s*diagram|statediagram|схем\w* состоян|статусн\w* схем|машин\w* состоян|\bсостояни"),
    ("timeline", r"timeline|тайм\s*лайн|по времени|хронolog|этап\w* во времени"),
    ("sequence", r"sequence(?:diagram)?|диалог\w*|переписк\w*|кто\s+кому|sequence\s*diagram"),
    ("mindmap", r"mind\s*map|mindmap|иерарх\w*|дерев\w* тем|карт\w* тем|майндмэп|(?<![а-яёa-z])карт[ауиы]?(?![а-яёa-z])"),
    (
        "flowchart",
        r"flow\s*chart|flowchart|блок[-\s]?схем|процессн\w*\s+схем|схем\w*\s+процесс|"
        r"процессн\w*|(?<![а-яёa-z])процесс\w*",
    ),
]

_AUTO = re.compile(
    r"выбер\w*\s+сам|на\s+тво[её]\s+усмотрен|наилучш\w+|на\s+сво[её]\s+усмотрен|"
    r"сам\s+выбер|как\s+считаешь\s+нужн|auto\b",
    re.IGNORECASE,
)

_TYPE_REPLY = re.compile(
    r"^\s*(?:"
    r"процесс(?:ная|ную|ной|ом)?(?:\s+схем\w*)?|"
    r"блок[-\s]?схем\w*|"
    r"диалог(?:овая|овую|овой)?(?:\s+схем\w*)?|"
    r"переписк\w*|"
    r"карта|карту|карты|"
    r"иерарх\w*|"
    r"mind\s*map|mindmap|"
    r"тайм\s*лайн\w*|timeline|"
    r"состояни\w*|"
    r"flowchart|sequence(?:diagram)?|state(?:diagram)?|"
    r"выбер\w*\s+сам|на\s+тво[её]\s+усмотрен|наилучш\w*(?:\s+тип\w*)?|auto"
    r")\s*[.!?…]*\s*$",
    re.IGNORECASE,
)

# «перерисуй схему» / «схему другого типа» — ask which kind, don't silent-refine.
_BARE_REDRAW = re.compile(
    r"^(?:пожалуйста[, ]+)?"
    r"(?:перерисуй|переделай|пересобери)\s+схем\w*\s*[.!?…]*$",
    re.IGNORECASE,
)
_OTHER_KIND = re.compile(
    r"(?:друг\w*\s+тип\w*|тип\w*\s+друг\w*|друг\w*\s+схем\w*)",
    re.IGNORECASE,
)
_MAKE_VERB = re.compile(
    r"^(?:пожалуйста[, ]+)?"
    r"(?:сделай|нарисуй|собери|построй|сгенерируй)\b",
    re.IGNORECASE,
)


def diagram_type_label(type_id: str) -> str:
    row = _CATALOG.get(type_id)
    return row[0] if row else type_id


def diagram_type_clarify_prompt() -> str:
    """Ask which schema kind to build — Russian names only."""
    lines = [
        "Какой тип схемы нужен?",
        "",
    ]
    for type_id, (title, blurb) in _CATALOG.items():
        lines.append(f"- **{title}** — {blurb}")
    lines += [
        "",
        "Напиши название типа (например «процесс» или «карта») "
        "или **«выбери сам»** — подберу лучший под данные.",
    ]
    return "\n".join(lines)


def parse_diagram_type_choice(text: str | None) -> str | None:
    """Return type id, ``auto``, or None when the line does not name a type."""
    raw = (text or "").strip()
    if not raw:
        return None
    if _AUTO.search(raw):
        return "auto"
    folded = raw.casefold()
    # Prefer aliases that appear as whole-ish tokens; first match in priority list wins
    # when several fire — list order is specificity-first.
    for type_id, pattern in _ALIASES:
        if re.search(pattern, folded, flags=re.IGNORECASE):
            return type_id
    return None


def is_diagram_type_reply(text: str | None) -> bool:
    """True when the message is essentially only a type / «выбери сам» answer."""
    raw = (text or "").strip()
    if not raw or len(raw) > 80:
        return False
    if not _TYPE_REPLY.match(raw):
        return False
    return parse_diagram_type_choice(raw) is not None


def wants_diagram_type_pick(text: str | None) -> bool:
    """True when the user wants another schema kind but did not name one.

    Covers bare «перерисуй схему», «другую схему», «схему другого типа».
    Named types («таймлайн») and concrete edits («перерисуй схему проще») are False.
    """
    raw = (text or "").strip()
    if not raw:
        return False
    choice = parse_diagram_type_choice(raw)
    if choice is not None:
        return False
    if _BARE_REDRAW.match(raw):
        return True
    if not re.search(r"схем", raw, flags=re.IGNORECASE):
        return False
    return bool(_OTHER_KIND.search(raw))


def is_make_named_diagram_type(text: str | None) -> bool:
    """True for «сделай таймлайн» / «нарисуй карту» (type named, make verb).

    Long briefs that say «отчёт» and casually mention «процесс» are not a
    named-schema ask — that used to steal report builds into flowchart mode.
    """
    raw = (text or "").strip()
    if not raw or not _MAKE_VERB.search(raw):
        return False
    choice = parse_diagram_type_choice(raw)
    if not choice or choice == "auto":
        return False
    if choice == "flowchart" and len(raw) > 120:
        if not re.search(
            r"схем|диаграмм|flowchart|блок[-\s]?схем|процессн\w*\s+схем",
            raw,
            flags=re.IGNORECASE,
        ):
            return False
    return True


def force_diagrams_type(
    diagrams: list[dict[str, Any]],
    type_id: str,
) -> list[dict[str, Any]]:
    """Set ``type`` on every diagram entry when ``type_id`` is a whitelist id."""
    if type_id not in DIAGRAM_TYPE_IDS:
        return diagrams
    out: list[dict[str, Any]] = []
    for item in diagrams:
        if not isinstance(item, dict):
            continue
        row = dict(item)
        row["type"] = type_id
        out.append(row)
    return out
