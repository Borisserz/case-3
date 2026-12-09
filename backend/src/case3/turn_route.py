"""Decide chat vs artifact from the user's words and an optional plaque.

The plaque is a default, not a gate. A named action in the message wins.
An analyze line that names no artifact uses the plaque, unless that plaque
was negated («без схемы, расскажи»).
"""

from __future__ import annotations

import re

TurnKind = str  # chat | report | diagram | presentation

_MAKE = re.compile(
    r"\b("
    r"сделай|сделать|собери|собрать|перестрой|перестроить|пересобери|пересобрать|"
    r"подготовь|подготовить|"
    r"оформи|оформить|сверстай|нарисуй|построй|построить|"
    r"сгенерируй|сгенерировать|напиши|написать|выгрузи|экспортируй"
    r")\b",
    re.IGNORECASE,
)
_ANALYZE = re.compile(
    r"\b("
    r"проанализируй|проанализировать|разбери|разобрать|разложи|разложить|"
    r"сравни|сравнить|объясни|объяснить|посчитай|посчитать|"
    r"расскажи|рассказать|поясни|пояснить|оцени|оценить|"
    r"перескажи|почему|зачем|"
    r"опиши|описать|выдели|выделить|"
    r"суммируй|суммировать|перечисли|кратко"
    r")\b",
    re.IGNORECASE,
)
_PRESENTATION = re.compile(
    r"презентац|резентац|презу|преза|слайд|pptx|\bdeck\b",
    re.IGNORECASE,
)
_DIAGRAM = re.compile(
    r"схем|flowchart|mermaid",
    re.IGNORECASE,
)
# «по данной схеме» / «из графика» names the source, not the file to build.
_SOURCE_NOUN = re.compile(
    r"(?:по|из|на\s+основе|на\s+базе|от)\s+"
    r"(?:эт(?:ой|ого|у)\s+|данн(?:ой|ого|ым)\s+|текущ(?:ей|его)\s+|"
    r"открыт(?:ой|ого)\s+|приложенн(?:ой|ого)\s+)?"
    r"(схем\w*|график\w*|диаграмм\w*)",
    re.IGNORECASE,
)
_REPORT = re.compile(
    r"отч[её]т|\bpdf\b|\bdocx\b|\bword\b|ворд|справк",
    re.IGNORECASE,
)
_CHART_REQ = re.compile(
    r"график|диаграмм|чарт|\bchart\b|гистограмм|кругов\w*|линейн\w*|визуализ\w*|наглядн\w*",
    re.IGNORECASE,
)
_NEG_CHART = re.compile(
    r"(?:без|не\s+(?:надо|нужен|нужно|делай|рисуй|строй))\s+(?:график\w*|диаграмм\w*|визуализац\w*|картин\w*)"
    r"|только\s+текст\w*",
    re.IGNORECASE,
)
# Visualization / comparison intents only — NOT dashboard domain nouns
# (факт/область/план/поступления). Those words are the data, not «нарисуй график».
_AUTO_CHART_CUE = re.compile(
    r"\b("
    r"сравни\w*|динамик\w*|структур\w*|дол[яией]\w*|топ[-\s]?\d*|лидер\w*|отста\w*|"
    r"рейтинг\w*|распределен\w*|разрез\w*|отклонен\w*|тренд\w*"
    r")\b",
    re.IGNORECASE,
)
_CHITCHAT = re.compile(
    r"^\s*(?:привет|здравствуй|добрый\s+(?:день|вечер|утро)|спасибо|ок|понятно|кто\s+ты|что\s+ты\s+умеешь)\b",
    re.IGNORECASE,
)
_CHART_FOLLOWUP = re.compile(
    r"горизонтальн|вертикальн|столбчат|кругов\w*|кольц\w*|бублик|пончик|пирог|\bbar\b|\bdonut\b|\bdoughnut\b|\bpie\b|\bline\b|"
    r"палитр|перекрас|цвет\w*|оранжев\w*|син\w*|голуб\w*|зел[её]н\w*|красн\w*|ж[её]лт\w*|сер[ыоа]\w*|ч[её]рн\w*|"
    r"тепл\w*|холодн\w*|прозрачнее|полупрозрач|\b(?:ocean|sunset|mono|atelier|editorial)\b|"
    r"легенд|ось|осям|подпис\w*|убери\s+итог|без\s+итог",
    re.IGNORECASE,
)
# Bare «построй» / «сделай» after charts already exist — continue drawing, not chitchat.
_BARE_BUILD_CHART = re.compile(
    r"^(?:пожалуйста[, ]+)?"
    r"(?:построй|построить|нарисуй|нарисовать|собери|собрать|сделай|сделать)"
    r"(?:\s+(?:их|это|график\w*|диаграмм\w*))?"
    r"\s*[.!?…]*$",
    re.IGNORECASE,
)
# After «какой график (или оба)?» — short confirmations must still draw.
_BOTH_CHARTS_OK = re.compile(
    r"^(?:пожалуйста[, ]+)?"
    r"(?:(?:да|ок|хорошо|ага)[,!\s]+)?"
    r"(?:"
    r"(?:сделай(?:те)?|построй(?:те)?|нарисуй(?:те)?)\s+оба(?:\s+(?:график\w*|вариант\w*))?"
    r"|оба\s+(?:сделай(?:те)?|построй(?:те)?|нарисуй(?:те)?)"
    r"|оба\s+(?:график\w*|вариант\w*)(?:\s+(?:сделай(?:те)?|построй(?:те)?|нарисуй(?:те)?))?"
    r")"
    r"\s*[.!?…]*$",
    re.IGNORECASE,
)
_DIAGRAM_FOLLOWUP = re.compile(
    r"добав\w*\s+узел|убер\w*\s+узел|перерисуй|направлени\w*\s+(?:слева|сверху)|"
    r"\blr\b|\btd\b|стрелк\w*|ветк\w*",
    re.IGNORECASE,
)
_IN_CHAT = re.compile(
    r"(?:^|\s)(?:в\s+чат[е]?|без\s+отч[её]т[ао]?)\b",
    re.IGNORECASE,
)
_ON_THIS_DATA = re.compile(
    r"по\s+(?:этим\s+)?данным",
    re.IGNORECASE,
)
_QUESTION = re.compile(
    r"\?\s*$|"
    r"(?:^|[\s,])(?:"
    r"почему|зачем|насколько|на\s+сколько|"
    r"что|как|где|какой|какая|какие|какое|каких|какую|"
    r"сколько|когда|кто|чем|чему|"
    # Yes/no: «есть ли доступ к схеме» must stay chat, not Mermaid.
    r"есть\s+ли|можно\s+ли|нужно\s+ли|надо\s+ли|"
    r"доступн\w*\s+ли|есть\s+доступ"
    r")\b",
    re.IGNORECASE,
)
# «не делай отчёт», «без схемы» — noun is present, the request is not.
_NEG_BEFORE = re.compile(
    r"(?:^|\s)(?:не|без)(?:\s+(?:надо|нужно|нужен|нужна|делай|сделай|собери|хочу))?\s*$",
    re.IGNORECASE,
)


def _norm(text: str) -> str:
    return (text or "").replace("ё", "е").replace("Ё", "Е")


def _plaque_blocked(raw: str, plaque: str) -> bool:
    """True when every mention of this plaque's artifact is negated."""
    pattern = {
        "presentation": _PRESENTATION,
        "diagram": _DIAGRAM,
        "report": _REPORT,
    }[plaque]
    matches = list(pattern.finditer(raw))
    if not matches:
        return False
    for match in matches:
        window = raw[max(0, match.start() - 32) : match.start()]
        if not _NEG_BEFORE.search(window):
            return False
    return True


def _source_spans(raw: str) -> list[tuple[int, int]]:
    return [(match.start(1), match.end(1)) for match in _SOURCE_NOUN.finditer(raw)]


def _covered(match: re.Match[str], spans: list[tuple[int, int]]) -> bool:
    return any(start <= match.start() and match.end() <= end for start, end in spans)


def _chart_is_the_product(raw: str, spans: list[tuple[int, int]]) -> bool:
    for match in _CHART_REQ.finditer(raw):
        window = raw[max(0, match.start() - 32) : match.start()]
        if _NEG_BEFORE.search(window) or _covered(match, spans):
            continue
        return True
    return False


def _live_kinds(raw: str) -> list[str]:
    found: list[str] = []
    spans = _source_spans(raw)
    chart_product = _chart_is_the_product(raw, spans)
    for kind, pattern in (
        ("presentation", _PRESENTATION),
        ("report", _REPORT),
        ("diagram", _DIAGRAM),
    ):
        for match in pattern.finditer(raw):
            window = raw[max(0, match.start() - 32) : match.start()]
            if _NEG_BEFORE.search(window):
                continue
            if kind == "diagram" and chart_product and _covered(match, spans):
                continue
            found.append(kind)
            break
    return found


def _asked(pattern: re.Pattern[str], text: str | None) -> bool:
    raw = _norm(text or "")
    for match in pattern.finditer(raw):
        window = raw[max(0, match.start() - 32) : match.start()]
        if not _NEG_BEFORE.search(window):
            return True
    return False


_BARE_PHOTO = re.compile(
    r"^(?:фото|фотк\w*|картинк\w*|изображен\w*|иллюстрац\w*|рисун\w*)$",
    re.IGNORECASE,
)
_PHOTO_LEAD = re.compile(
    r"^(?:пожалуйста[, ]+)?(?:сделай|сделать|нарисуй|сгенерируй|сгенерировать|создай|покажи)\s+",
    re.IGNORECASE,
)


_ASK_ABOUT_PICTURE = re.compile(
    r"(?:"
    r"(?:что|чё|че)\b.{0,40}(?:фото|фотк|картин|изображен|снимк|кадр)"
    r"|(?:опиши|расскажи|прочитай|посмотри|разбери|глянь|скажи)\b.{0,48}"
    r"(?:фото|фотк|картин|изображен|снимк|кадр)"
    r")",
    re.IGNORECASE,
)


def asks_for_generated_photo(text: str | None) -> bool:
    """True when this turn wants a photo, not a chart."""
    from case3.image_opt_in import wants_generated_images

    raw = _norm(text or "").strip()
    if not raw or wants_chat_chart(raw):
        return False
    from case3.chat_act import creates_new_picture, parse_photo_edit

    if parse_photo_edit(raw) is not None:
        return False
    # «что на картинке» is a question about a frame, not an order to draw one.
    if _ASK_ABOUT_PICTURE.search(raw) and not creates_new_picture(raw):
        return False
    if wants_generated_images(raw, ""):
        return True
    if not creates_new_picture(raw):
        return False
    return not re.search(
        r"отч|презентац|слайд|график|диаграмм|схем|таблиц|раздел",
        raw,
        re.IGNORECASE,
    )


def should_draw_new_photo(text: str | None, *, has_upload: bool = False) -> bool:
    """Image API draw. An uploaded frame is for reading, unless a new picture is ordered."""
    if has_upload:
        from case3.chat_act import creates_new_picture

        if not creates_new_picture(text):
            return False
    return asks_for_generated_photo(text)


def photo_subject(text: str | None) -> str:
    """Scene for the image model. A bare «сделай картинку» still gets a photo."""
    raw = " ".join(_norm(text or "").split())
    cleaned = _PHOTO_LEAD.sub("", raw).strip(" .")
    if not cleaned or _BARE_PHOTO.fullmatch(cleaned):
        return "Реалистичная фотография без текста, графиков и схем"
    return cleaned


def affirms_both_charts(text: str | None) -> bool:
    """True for «оба сделай» / «сделай оба графика» after a chart-choice ask."""
    return bool(_BOTH_CHARTS_OK.match(_norm(text or "").strip()))


def wants_chat_chart(text: str | None, *, has_prior_chart: bool = False) -> bool:
    """True when the user asks to draw a chart/graph or refines an inline chart."""
    raw = _norm(text or "")
    if _NEG_CHART.search(raw):
        return False
    if affirms_both_charts(raw):
        return True
    if _asked(_CHART_REQ, raw):
        return True
    if has_prior_chart and _asked(_CHART_FOLLOWUP, raw):
        return True
    # «построй» after charts already in the thread — draw, don't only chat.
    if has_prior_chart and _BARE_BUILD_CHART.match(raw.strip()):
        return True
    return False


# Real series / money / percents — not page numbers from a thesis TOC.
_DATA_NUM = re.compile(
    r"(?:"
    r"\d{1,3}(?:[\s\u00a0]\d{3})+(?:[.,]\d+)?|"  # 1 234 / 12 345,6
    r"\d+[.,]\d+|"  # 17,8 or 0.3
    r"\d+\s*%|"  # 42%
    r"\d{3,}"  # 807, 11490
    r")"
)


def _has_chartable_table_or_series(text: str | None) -> bool:
    raw = (text or "").strip()
    if not raw:
        return False
    table_numeric_rows = 0
    for line in raw.splitlines():
        s = line.strip()
        if s.startswith("|") and s.endswith("|"):
            # Skip markdown separator rows like | --- | --- |
            if re.fullmatch(r"\|[\s:|-]+\|", s):
                continue
            if _DATA_NUM.search(s):
                table_numeric_rows += 1
    if table_numeric_rows >= 3:
        return True
    # One dense sentence with several data numbers counts as a series.
    for line in raw.splitlines():
        s = line.strip()
        if not s or s.lstrip().startswith("#"):
            continue
        if len(_DATA_NUM.findall(s)) >= 3 and re.search(r"[А-Яа-яA-Za-z]{2,}", s):
            return True
    # 4+ label lines with data-like numbers (not «Введение … 3»).
    num_lines = sum(
        1
        for line in raw.splitlines()
        if line.strip()
        and not line.lstrip().startswith("#")
        and re.search(r"[А-Яа-яA-Za-z]{2,}", line)
        and _DATA_NUM.search(line)
    )
    return num_lines >= 4


_DECLINE_CHART = re.compile(
    r"не\s+получится|не\s+могу\s+(?:сравнить|построить|показать|сопоставить)|"
    r"это\s+не\s+разные\s+месяц|нет\s+(?:данных|чисел|снимков)\s+для|"
    r"сравнить .{0,60}не\s+получится",
    re.IGNORECASE,
)


def answer_declines_chart(answer: str | None) -> bool:
    """True when the reply already says the picture cannot be built."""
    return bool(_DECLINE_CHART.search(answer or ""))


def should_auto_chat_chart(
    turn_text: str | None,
    source_text: str | None,
    answer_text: str | None = None,
    *,
    has_prior_diagram: bool = False,
) -> bool:
    """Chart only for a comparison cue or an analyze line with a numeric series."""
    raw = _norm(turn_text or "").strip()
    if not raw or _CHITCHAT.search(raw) or _NEG_CHART.search(raw):
        return False
    if asks_for_generated_photo(raw):
        return False
    if "длинный разбор в чат не пиши" in raw.lower():
        return False
    if wants_chat_diagram(raw, has_prior_diagram=has_prior_diagram):
        return False
    source_has = _has_chartable_table_or_series(source_text)
    answer_has = _has_chartable_table_or_series(answer_text)
    if not source_has and not answer_has:
        return False
    # «сравни / доли / динамика» — auto chart when numbers exist.
    if _AUTO_CHART_CUE.search(raw):
        return True
    # «расскажи / опиши / проанализируй» — only when both sides already show a series.
    if _ANALYZE.search(raw):
        return bool(source_has and answer_has)
    # Numbers in the reply alone are not a request to draw.
    return False


def wants_chat_diagram(text: str | None, *, has_prior_diagram: bool = False) -> bool:
    """True when the user asks for a schema in the chat, or refines a prior inline diagram."""
    if _asked(_DIAGRAM, text):
        return True
    if has_prior_diagram and _asked(_DIAGRAM_FOLLOWUP, text):
        return True
    return False


def resolve_turn(text: str | None, bias: str | None) -> TurnKind:
    """Return a legacy executable kind; ambiguous chart requests map to chat.

    Call ``plan_turn`` when the caller needs the typed ``clarify`` result.
    """
    raw = _norm(text or "")
    plaque = (bias or "").strip().lower()
    if plaque not in {"report", "diagram", "presentation"}:
        plaque = ""

    kinds = _live_kinds(raw)

    make = bool(_MAKE.search(raw))
    analyze = bool(_ANALYZE.search(raw))
    # Explicit «в чате» / «без отчёта» keeps chart/analysis requests out of file builds.
    if _IN_CHAT.search(raw) and not kinds:
        return "chat"
    # A question reads the file. It does not start a new one.
    if _QUESTION.search(raw) and not make:
        return "chat"
    # Inline chart request («построй график по регионам») stays in chat unless an artifact is explicitly named.
    if wants_chat_chart(raw) and not kinds:
        return "chat"

    if (
        kinds == ["diagram"]
        and plaque != "diagram"
        and (_ON_THIS_DATA.search(raw) or _IN_CHAT.search(raw))
    ):
        return "chat"
    if kinds and (make or not analyze):
        if plaque and plaque in kinds:
            return plaque
        return kinds[0]
    if analyze:
        if plaque and not kinds and not _plaque_blocked(raw, plaque):
            return plaque
        return "chat"
    if plaque:
        return plaque
    if kinds:
        if plaque and plaque in kinds:
            return plaque
        return kinds[0]
    return "chat"
