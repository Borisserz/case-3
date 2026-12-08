"""In-place chat edits. Same artifacts the rail buttons change."""

from __future__ import annotations

import json
import re
from dataclasses import replace
from pathlib import Path
from typing import Any

from case3.chat_act import (
    FRESH_PHOTO_HINT,
    ChatAct,
    edit_clauses,
    next_deck_pack,
    resolve_act,
)
from case3.context_packet import ArtifactTarget
from case3.chat_memory import append_dialogue, load_chain_dirs, merge_edit
from case3.run_meta import update_meta
from case3.run_store import RUN_ID_OK


def _read(out_dir: Path) -> dict[str, Any]:
    path = out_dir / "meta.json"
    if not path.is_file():
        return {}
    try:
        meta = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return meta if isinstance(meta, dict) else {}


def _flags(meta: dict[str, Any], path: Path | None = None) -> tuple[bool, bool, bool]:
    mode = str(meta.get("output_mode") or "")
    slides = str(meta.get("slides_status") or "")
    has_deck = mode == "presentation" or slides in {"ok", "running", "error"}
    artifacts = meta.get("artifacts")
    has_report = mode == "report" or (isinstance(artifacts, dict) and bool(artifacts))
    diagrams = meta.get("diagrams")
    has_diagram = mode == "diagram" or (isinstance(diagrams, list) and bool(diagrams))
    if not has_diagram and path is not None and (path / "figures.json").is_file():
        from case3.run_store import load_diagrams_from_out

        has_diagram = bool(load_diagrams_from_out(path))
    return has_deck, has_report, has_diagram


def _note(
    out_dir: Path,
    user: str,
    assistant: str,
    act: Any,
    *,
    surface: str = "",
    previews: list[dict[str, str]] | None = None,
) -> None:
    def mut(meta: dict[str, Any]) -> None:
        append_dialogue(meta, user, assistant, previews=previews)
        if getattr(act, "op", "") == "undo" and "Отменил" in (assistant or ""):
            prev = dict(meta.get("last_edit") or {}) if isinstance(meta.get("last_edit"), dict) else {}
            prev["op"] = "undo"
            if surface:
                prev["surface"] = surface
            meta["last_edit"] = prev
            return
        remembered = _remembered(act, assistant) or {}
        # A failed line («нужно 3 ячейки») must not replace the last real edit.
        if surface and remembered.get("op"):
            remembered["surface"] = surface
        if remembered:
            previous = meta.get("last_edit")
            meta["last_edit"] = merge_edit(previous if isinstance(previous, dict) else {}, remembered)

    update_meta(out_dir, mut)


def _remembered(act: Any, say: str) -> dict[str, str] | None:
    import re

    if act.op == "ask" and str(getattr(act, "brief", "") or "").startswith("chart_target"):
        out: dict[str, str] = {
            "op": "ask_chart_target",
            "brief": str(getattr(act, "brief", "") or "chart_target"),
        }
        chart = str(getattr(act, "chart", "") or "").strip()
        palette = str(getattr(act, "palette", "") or "").strip()
        if chart:
            out["chart"] = chart
        if palette:
            out["palette"] = palette
        return out
    if act.op == "ask" and str(getattr(act, "brief", "") or "") == "photo_or_chart":
        out = {"op": "ask_photo_or_chart", "brief": "photo_or_chart"}
        palette = str(getattr(act, "palette", "") or "").strip()
        if palette:
            out["palette"] = palette
        return out
    if act.op == "rewrite" and "Переписал" in say:
        section = str(getattr(act, "section", "") or "")
        found = re.search(r"«([^»]+)»", say)
        if found:
            section = found.group(1).strip()
        if section:
            return {"op": "rewrite", "section": section}
    if act.op == "recolor_deck" and "Перекрашиваю" in say:
        return {"op": "recolor_deck", "pack": str(getattr(act, "pack", "") or "")}
    if act.op == "recolor_charts" and "Перекрасил" in say:
        return {"op": "recolor_charts", "palette": str(getattr(act, "palette", "") or "")}
    if act.op == "rename_heading" and "Переименовал" in say:
        section = str(getattr(act, "title", "") or "").strip()
        if section:
            return {"op": "rename_heading", "section": section}
    if act.op in {"undo", "redo"} and ("Отменил" in say or "Вернул" in say):
        return {"op": str(act.op)}
    if act.op and act.op != "ask" and (say or "").startswith(
        (
            "Убираю ",
            "Убрал ",
            "Переставляю ",
            "Меняю ",
            "Добавляю ",
            "Добавил ",
            "Заголовок ",
            "В таблице ",
            "Подпись рисунка ",
            "Собираю ",
            "Ставлю ",
            "Сократил ",
            "Перекрасил ",
            "Делаю ",
            "Поправил ",
        )
    ):
        out: dict[str, str] = {"op": str(act.op)}
        # filter_chart stores kept codes in section so «только их» can reuse them.
        section = str(getattr(act, "section", "") or "").strip()
        if section:
            out["section"] = section
        return out
    return None


def _surface(act: Any) -> str:
    op = str(getattr(act, "op", "") or "")
    if op in {
        "recolor_deck",
        "delete_slide",
        "reorder_slide",
        "add_slide",
        "slide_text",
        "slide_bullets",
        "rewrite_slide",
        "restyle_structure",
    }:
        return "deck"
    if op == "retitle" and str(getattr(act, "title_on", "") or "") == "deck":
        return "deck"
    if op in {
        "rewrite",
        "recolor_charts",
        "retype_charts",
        "retype_chart",
        "restyle_chart",
        "filter_chart",
        "undo",
        "redo",
        "retitle",
        "rename_heading",
        "replace_cell",
        "replace_item",
        "replace_number",
        "add_item",
        "delete_item",
        "add_row",
        "delete_row",
        "delete_table",
        "add_paragraph",
        "add_section",
        "caption",
        "rewrite_all",
        "refine_diagram",
        "delete_section",
        "delete_item",
        "add_row",
        "delete_row",
        "delete_chart",
        "delete_paragraph",
    }:
        return "report"
    return ""


def _has_chart(meta: dict[str, Any], path: Path | None = None) -> bool:
    planned = meta.get("charts_planned")
    if isinstance(planned, list) and any(str(item or "").strip() for item in planned):
        return True
    if path is None:
        return False
    if (path / "figures.json").is_file() and _chart_ids(path):
        return True
    figs = path / "figures"
    return figs.is_dir() and any(figs.glob("cht_*.png"))


def _chart_previews(run_id: str, out_dir: Path) -> list[dict[str, str]]:
    figs = out_dir / "figures"
    if not figs.is_dir():
        return []
    out: list[dict[str, str]] = []
    for cid in _chart_ids(out_dir):
        png = figs / f"{cid}.png"
        if not png.is_file():
            continue
        try:
            stamp = int(png.stat().st_mtime)
        except OSError:
            stamp = 0
        url = f"/api/runs/{run_id}/figures/{png.name}"
        if stamp:
            url += f"?v={stamp}"
        out.append({"id": cid, "kind": "chart", "url": url})
    return out


def _payload(
    run_id: str,
    say: str,
    op: str,
    *,
    output_mode: str = "chat",
    surface: str = "",
    surfaces: list[dict[str, str]] | None = None,
    artifact_run_id: str = "",
    isolate: bool = False,
    previews: list[dict[str, str]] | None = None,
    memory_section: str | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "mode": "chat_revise",
        "status": "ok",
        "run_id": run_id,
        "artifact_run_id": artifact_run_id or run_id,
        "chat": say,
        "op": op,
        "surface": surface,
        "output_mode": output_mode or "chat",
    }
    if surfaces:
        payload["surfaces"] = surfaces
        if not surface:
            payload["surface"] = str(surfaces[-1].get("surface") or "")
    if isolate:
        payload["isolate"] = True
    if previews:
        payload["previews"] = previews
    if memory_section is not None:
        payload["memory_section"] = memory_section
    return payload


def continue_or_limit(
    text: str,
    prior_run_id: str | None,
    *,
    root: Path,
    bias: str | None = None,
    carried_run_id: str | None = None,
    edit_act: ChatAct | None = None,
    artifact_targets: list[ArtifactTarget] | None = None,
) -> dict[str, Any] | None:
    """Edit in place, or stop a new turn when this chat is already full."""
    revised = try_chat_revise(
        text,
        prior_run_id,
        root=root,
        bias=bias,
        carried_run_id=carried_run_id,
        edit_act=edit_act,
        artifact_targets=artifact_targets,
    )
    if revised is not None:
        return revised
    from case3.chat_memory import chain_limit_payload

    return chain_limit_payload(root, prior_run_id)


_MEDIA_LOCATOR = re.compile(r"\b(?:cht|dia|usr)_[A-Za-z0-9_]+\b", re.IGNORECASE)


def _run_dir(root: Path, run_id: str) -> Path | None:
    rid = (run_id or "").strip()
    if not rid or not RUN_ID_OK.match(rid):
        return None
    path = (Path(root) / "runs" / "out" / rid).resolve()
    base = (Path(root) / "runs" / "out").resolve()
    if not str(path).startswith(str(base)) or not (path / "meta.json").is_file():
        return None
    return path


def _chain_run_path(
    root: Path,
    run_id: str,
    rows: list[tuple[str, Path, dict[str, Any]]],
    *,
    carried_id: str = "",
    carried_path: Path | None = None,
) -> Path | None:
    for chain_id, path, _row in rows:
        if chain_id == run_id:
            return path
    if carried_id == run_id and carried_path is not None:
        return carried_path
    return _run_dir(root, run_id)


def _apply_packet_target(
    root: Path,
    rows: list[tuple[str, Path, dict[str, Any]]],
    *,
    carried_id: str,
    carried_path: Path | None,
    target: ArtifactTarget,
    act: ChatAct,
    edit_act: ChatAct | None,
) -> tuple[str, Path, ChatAct] | None:
    """Prefer one GCP artifact target over a second in-chain resolve."""
    if edit_act is None or str(edit_act.op or "") != str(act.op or ""):
        return None
    from case3.artifact_context import parse_artifact_target_id

    parsed = parse_artifact_target_id(target.artifact_id)
    if not parsed:
        return None
    target_run_id, locator = parsed
    work_dir = _chain_run_path(
        root,
        target_run_id,
        rows,
        carried_id=carried_id,
        carried_path=carried_path,
    )
    if work_dir is None or not work_dir.is_dir():
        return None

    tweaked = act
    if locator.startswith("slide:"):
        try:
            index = int(locator.split(":", 1)[1])
        except (TypeError, ValueError):
            index = 0
        if index < 1:
            return None
        tweaks: dict[str, Any] = {"slide": index}
        if act.op in {
            "retitle",
            "slide_text",
            "slide_bullets",
            "delete_slide",
            "reorder_slide",
        }:
            tweaks["title_on"] = "deck"
        tweaked = replace(act, **tweaks)
    elif locator.startswith("section:"):
        section = locator.split(":", 1)[1].strip()
        if not section:
            return None
        tweaked = replace(act, section=section)
    elif _MEDIA_LOCATOR.fullmatch(locator):
        tweaks = {}
        if act.op in {"retype_chart", "recolor_hue", "recolor_series", "recolor_category"}:
            tweaks["chart_at"] = max(int(getattr(edit_act, "chart_at", 0) or 0), 1)
        if act.op in {"caption", "edit_photo"} and not str(act.section or "").strip():
            tweaks["section"] = locator
        if tweaks:
            tweaked = replace(act, **tweaks)

    return target_run_id, work_dir, tweaked


def _batch_edits(
    text: str,
    prior_run_id: str | None,
    *,
    root: Path,
    bias: str | None,
    carried_run_id: str | None,
    has_deck: bool,
    has_report: bool,
    has_diagram: bool,
    has_chart: bool = False,
    has_photo: bool = False,
    last_section: str,
    last_op: str,
    edit_act: ChatAct | None = None,
    artifact_targets: list[ArtifactTarget] | None = None,
) -> dict[str, Any] | None:
    """Run two different edits from one sentence, in the order they were written."""
    clauses = edit_clauses(text)
    if len(clauses) < 2:
        return None
    previews = [
        resolve_act(
            clause,
            bias=bias,
            has_deck=has_deck,
            has_report=has_report,
            has_diagram=has_diagram,
            has_chart=has_chart,
            has_photo=has_photo,
            last_section=last_section,
            last_op=last_op,
        )
        for clause in clauses
    ]
    runnable = [
        (clause, preview)
        for clause, preview in zip(clauses, previews)
        if preview.kind == "revise" and preview.op not in {"", "ask"}
    ]
    if len(runnable) < 2:
        return None
    done: list[dict[str, Any]] = []
    for clause, _preview in runnable:
        one = try_chat_revise(
            clause,
            prior_run_id,
            root=root,
            bias=bias,
            carried_run_id=carried_run_id,
            edit_act=edit_act,
            artifact_targets=artifact_targets,
        )
        if one is not None:
            done.append(one)
    if len(done) < 2:
        return None
    last = dict(done[-1])
    last["chat"] = " ".join(str(item.get("chat") or "").strip() for item in done if item.get("chat"))
    last["op"] = "batch"
    last["surfaces"] = [
        {
            "surface": str(item.get("surface") or ""),
            "artifact_run_id": str(item.get("artifact_run_id") or item.get("run_id") or ""),
            "op": str(item.get("op") or ""),
        }
        for item in done
        if item.get("surface")
    ]
    if last["surfaces"]:
        last["surface"] = last["surfaces"][-1]["surface"]
    return last


def try_chat_revise(
    text: str,
    prior_run_id: str | None,
    *,
    root: Path,
    bias: str | None = None,
    carried_run_id: str | None = None,
    edit_act: ChatAct | None = None,
    artifact_targets: list[ArtifactTarget] | None = None,
) -> dict[str, Any] | None:
    """Return a chat response when the message edits the current artifact.

    None means the normal pipeline should run (talk or a new build).
    """
    rid = (prior_run_id or "").strip()
    rows = load_chain_dirs(root, rid) if rid and RUN_ID_OK.match(rid) else []
    carried_id = (carried_run_id or "").strip()
    if rows and not carried_id:
        carried_id = str(rows[-1][2].get("carried_run_id") or "").strip()
    carried_path = _run_dir(root, carried_id)
    if carried_path and any(run_id == carried_id for run_id, _path, _row in rows):
        carried_path = None
        carried_id = ""
    if not rows and carried_path is None:
        return None
    has_deck = has_report = has_diagram = has_chart = has_photo = False
    edit: dict[str, Any] = {}
    for _run_id, path, row in rows:
        deck, report, diagram = _flags(row, path)
        has_deck = has_deck or deck
        has_report = has_report or report or any(path.glob("*.tex"))
        has_diagram = has_diagram or diagram
        has_chart = has_chart or _has_chart(row, path)
        has_photo = has_photo or bool(_photo_pngs(path / "figures"))
        edit = merge_edit(edit, row.get("last_edit"))
    carried_meta: dict[str, Any] = _read(carried_path) if carried_path else {}
    if carried_path is not None:
        deck, report, diagram = _flags(carried_meta, carried_path)
        has_deck = has_deck or deck
        has_report = has_report or report or any(carried_path.glob("*.tex"))
        has_diagram = has_diagram or diagram
        has_chart = has_chart or _has_chart(carried_meta, carried_path)
        has_photo = has_photo or bool(_photo_pngs(carried_path / "figures"))
        if not edit:
            edit = merge_edit(edit, carried_meta.get("last_edit"))
    if rows:
        head_id, head_dir, head_meta = rows[-1]
    else:
        head_id, head_dir, head_meta = carried_id, carried_path, carried_meta
    isolate = not rows
    batched = _batch_edits(
        text,
        prior_run_id,
        root=root,
        bias=bias,
        carried_run_id=carried_run_id,
        has_deck=has_deck,
        has_report=has_report,
        has_diagram=has_diagram,
        has_chart=has_chart,
        has_photo=has_photo,
        last_section=str(edit.get("section") or ""),
        last_op=str(edit.get("op") or ""),
        edit_act=edit_act,
        artifact_targets=artifact_targets,
    )
    if batched is not None:
        return batched
    act = _act_from_chart_target_reply(text, edit)
    if act is None:
        act = _act_from_photo_or_chart_reply(text, edit)
    if act is None:
        act = resolve_act(
            text,
            bias=bias,
            has_deck=has_deck,
            has_report=has_report,
            has_diagram=has_diagram,
            has_chart=has_chart,
            has_photo=has_photo,
            last_section=str(edit.get("section") or ""),
            last_op=str(edit.get("op") or ""),
        )
    if act.kind != "revise":
        # A ready sentence («презентации ещё нет») must reach the chat.
        # An empty talk act is a real question, so the model still answers.
        if act.kind != "talk" or not (act.say or "").strip():
            return None
        if rows and head_dir is not None and head_dir.is_dir():
            _note(head_dir, text, act.say, act)
        return _payload(
            head_id,
            act.say,
            "talk",
            output_mode=str(head_meta.get("output_mode") or "chat"),
        )

    work_id, work_dir = head_id, head_dir
    packet_pick: tuple[str, Path, ChatAct] | None = None
    if act.kind == "revise" and artifact_targets and len(artifact_targets) == 1:
        packet_pick = _apply_packet_target(
            root,
            rows,
            carried_id=carried_id,
            carried_path=carried_path,
            target=artifact_targets[0],
            act=act,
            edit_act=edit_act,
        )
    if packet_pick is not None:
        work_id, work_dir, act = packet_pick
    history_surface = ""
    deck_edit_ops = {
        "recolor_deck",
        "delete_slide",
        "reorder_slide",
        "add_slide",
        "slide_text",
        "slide_bullets",
        "rewrite_slide",
        "restyle_structure",
    }
    if packet_pick is None and act.op in {"undo", "redo"}:
        history_surface = str(edit.get("surface") or "")
        if history_surface not in {"deck", "report"}:
            history_surface = "deck" if str(edit.get("op") or "") in deck_edit_ops else "report"
        picked: tuple[str, Path] | None = None
        if history_surface == "deck":
            for run_id, path, row in reversed(rows):
                if _flags(row)[0]:
                    picked = (run_id, path)
                    break
        else:
            for run_id, path, _row in reversed(rows):
                if any(path.glob("*.tex")):
                    picked = (run_id, path)
                    break
        if picked:
            work_id, work_dir = picked
    elif packet_pick is None and act.op in {
        "rewrite",
        "rename_heading",
        "replace_cell",
        "replace_item",
        "replace_number",
        "add_item",
        "add_row",
        "delete_row",
        "delete_table",
        "delete_item",
        "add_paragraph",
        "add_section",
        "caption",
        "rewrite_all",
        "delete_section",
        "delete_chart",
        "delete_paragraph",
    }:
        for run_id, path, _row in reversed(rows):
            if any(path.glob("*.tex")):
                work_id, work_dir = run_id, path
                break
    elif packet_pick is None and act.op in deck_edit_ops:
        for run_id, path, row in reversed(rows):
            if _flags(row)[0]:
                work_id, work_dir = run_id, path
                break
    elif packet_pick is None and act.op == "refine_diagram":
        from case3.run_store import load_diagrams_from_out

        for run_id, path, _row in reversed(rows):
            if load_diagrams_from_out(path):
                work_id, work_dir = run_id, path
                break
    elif packet_pick is None and act.op == "edit_photo":
        for run_id, path, _row in reversed(rows):
            if _photo_pngs(path / "figures"):
                work_id, work_dir = run_id, path
                break
    elif packet_pick is None and act.op in {
        "retype_charts",
        "retype_chart",
        "recolor_charts",
        "recolor_hue",
        "recolor_series",
        "recolor_category",
        "fade_chart",
        "filter_chart",
        "restyle_chart",
    }:
        for run_id, path, row in reversed(rows):
            if _has_chart(row, path):
                work_id, work_dir = run_id, path
                break
    elif packet_pick is None and act.op == "retitle":
        if act.title_on == "deck":
            for run_id, path, row in reversed(rows):
                if _flags(row)[0]:
                    work_id, work_dir = run_id, path
                    break
        else:
            for run_id, path, _row in reversed(rows):
                if any(path.glob("*.tex")):
                    work_id, work_dir = run_id, path
                    break
            else:
                for run_id, path, row in reversed(rows):
                    if _flags(row)[0]:
                        work_id, work_dir = run_id, path
                        break
    if carried_path is not None and work_id != carried_id:
        tex_ops = {
            "rewrite",
            "rename_heading",
            "replace_cell",
            "replace_item",
            "replace_number",
            "add_item",
            "add_row",
            "delete_row",
            "delete_table",
            "delete_item",
            "add_paragraph",
            "add_section",
            "caption",
            "rewrite_all",
            "delete_section",
            "delete_chart",
            "delete_paragraph",
        }
        deck_ops = deck_edit_ops
        if act.op in {"undo", "redo"} and history_surface == "deck" and not _flags(_read(work_dir))[0] and _flags(carried_meta)[0]:
            work_id, work_dir = carried_id, carried_path
        elif act.op in {"undo", "redo"} and history_surface != "deck" and not any(work_dir.glob("*.tex")) and any(carried_path.glob("*.tex")):
            work_id, work_dir = carried_id, carried_path
        elif act.op in tex_ops and not any(work_dir.glob("*.tex")) and any(carried_path.glob("*.tex")):
            work_id, work_dir = carried_id, carried_path
        elif act.op in deck_ops and not _flags(_read(work_dir))[0] and _flags(carried_meta)[0]:
            work_id, work_dir = carried_id, carried_path
        elif act.op in {
            "retype_charts",
            "retype_chart",
            "recolor_charts",
            "recolor_hue",
            "recolor_series",
            "recolor_category",
            "fade_chart",
            "filter_chart",
            "restyle_chart",
        }:
            has_here = _has_chart(_read(work_dir), work_dir)
            has_carried = _has_chart(carried_meta, carried_path)
            if not has_here and has_carried:
                work_id, work_dir = carried_id, carried_path
        elif (
            act.op == "edit_photo"
            and not _photo_pngs(work_dir / "figures")
            and _photo_pngs(carried_path / "figures")
        ):
            work_id, work_dir = carried_id, carried_path
    work_meta = _read(work_dir) or head_meta

    say = act.say
    if act.op == "undo":
        say = _history(work_dir, undo=True) or say
    elif act.op == "redo":
        say = _history(work_dir, undo=False) or say
    elif act.op == "recolor_deck":
        pack = act.pack or next_deck_pack(str(work_meta.get("slides_theme_pack") or ""))
        say = _recolor_deck(work_id, work_dir, pack) or say
    elif act.op == "recolor_charts" and act.palette:
        say = _recolor_charts(work_dir, act.palette) or say
    elif act.op == "recolor_hue" and act.palette:
        if (
            not (act.chart_at or act.slide or (act.title or "").startswith("все"))
            and _needs_chart_pick(work_dir, text)
        ):
            from case3.chart_style import HUE_SAY

            say = _ask_chart_target_say(
                work_dir,
                kind="hue",
                label=HUE_SAY.get(act.palette, act.palette),
            )
            act = replace(act, op="ask", brief="chart_target_hue")
        else:
            say = (
                _recolor_hue(
                    work_dir,
                    act.palette,
                    act.chart,
                    text,
                    chart_at=int(act.chart_at or 0),
                    slide=int(act.slide or 0),
                    all_charts=bool(
                        _wants_all_charts(text)
                        or (act.title or "").startswith("все")
                    ),
                )
                or say
            )
    elif act.op == "recolor_series" and act.series_hues:
        say = _recolor_series(work_dir, dict(act.series_hues), act.chart, text) or say
    elif act.op == "recolor_category" and act.series_hues:
        say = _recolor_category(work_dir, dict(act.series_hues), act.chart, text) or say
    elif act.op == "fade_chart":
        if (
            not (act.chart_at or act.slide or (act.title or "").startswith("все"))
            and _needs_chart_pick(work_dir, text)
        ):
            say = _ask_chart_target_say(work_dir, kind="fade", label="прозрачнее")
            act = replace(act, op="ask", brief="chart_target_fade")
        else:
            say = (
                _fade_charts(
                    work_dir,
                    text,
                    chart_at=int(act.chart_at or 0),
                    slide=int(act.slide or 0),
                    all_charts=bool(
                        _wants_all_charts(text)
                        or (act.title or "").startswith("все")
                    ),
                )
                or say
            )
    elif act.op == "rewrite":
        say = _rewrite(work_dir, text, act) or say
    elif act.op == "delete_slide" and act.slide:
        say = _delete_slide(work_id, work_dir, act.slide) or say
    elif act.op == "reorder_slide" and act.slide and act.slide_to:
        say = _reorder_slide(work_id, work_dir, act.slide, act.slide_to) or say
    elif act.op == "retype_charts" and act.chart:
        say = _retype_charts(work_dir, act.chart, text) or say
        if (say or "").startswith("Какой график"):
            act = replace(act, op="ask", brief="chart_target")
    elif act.op == "retype_chart" and act.chart and act.chart_at:
        say = _retype_one(work_dir, act.chart, act.chart_at) or say
    elif act.op == "retype_chart" and act.chart and act.slide:
        say = _retype_on_slide(work_dir, act.chart, act.slide) or say
    elif act.op == "restyle_chart":
        style_text = str(act.title or text or "")
        if (
            not (act.chart_at or act.slide or _wants_all_charts(style_text))
            and _needs_chart_pick(work_dir, style_text)
        ):
            say = _ask_chart_target_say(work_dir, kind="restyle", label="иначе")
            act = replace(
                act, op="ask", brief="chart_target_restyle", section=style_text
            )
        else:
            say = _restyle_charts(work_dir, style_text or text, act=act) or say
    elif act.op == "filter_chart" and act.items:
        say = _filter_charts(work_dir, text, act.items, act.brief or "keep") or say
    elif act.op == "rename_heading" and act.section and act.title:
        say = _rename_heading(work_dir, act.section, act.title) or say
    elif act.op == "slide_text" and act.slide and act.title:
        say = _slide_text(
            work_id,
            work_dir,
            act.slide,
            act.title,
            only=act.brief == "only",
        ) or say
    elif act.op == "rewrite_slide" and act.slide:
        say = _rewrite_slide(work_id, work_dir, act.slide, act.brief, text) or say
    elif act.op == "add_slide" and act.title:
        say = _add_slide(work_id, work_dir, act.title) or say
    elif act.op == "add_row" and act.items:
        say = _add_table_row(work_dir, act.slot, act.items) or say
    elif act.op == "delete_row" and act.section:
        say = _delete_table_row(work_dir, act.slot, act.section) or say
    elif act.op == "replace_cell" and act.section and act.title:
        say = _replace_cell(work_dir, act.slot, act.section, act.title) or say
    elif act.op == "replace_number" and act.section and act.title and act.brief:
        say = _replace_number(work_dir, act.section, act.title, act.brief, text) or say
    elif act.op == "replace_item" and act.section and act.title:
        say = _replace_item(work_dir, act.slot, act.section, act.title) or say
    elif act.op == "add_item" and act.title:
        say = _add_item(work_dir, act.slot, act.title) or say
    elif act.op == "delete_item" and act.section:
        say = _delete_item(work_dir, act.slot, act.section) or say
    elif act.op == "delete_table":
        say = _delete_table(work_dir, int(act.slot or 0)) or say
    elif act.op == "add_paragraph" and act.section and act.title:
        say = _add_paragraph(work_dir, act.section, act.title) or say
    elif act.op == "add_section" and act.section and act.title:
        say = _add_section(work_dir, act.section, act.title) or say
    elif act.op == "caption" and act.title:
        say = _caption(work_dir, act.section, act.title) or say
    elif act.op == "rewrite_all":
        say = _rewrite_all(work_dir, text, act) or say
    elif act.op == "restyle_structure" and act.title:
        say = _restyle_structure(work_id, work_dir, act.title) or say
    elif act.op == "refine_diagram" and act.title:
        say = _refine_diagram(work_dir, act.title) or say
    elif act.op == "edit_photo" and act.title:
        say = _edit_photo(work_dir, act.section, act.title) or say
        if act.brief == "fresh" and str(say).startswith("Меняю фото"):
            say = say + FRESH_PHOTO_HINT
    elif act.op == "delete_section" and act.section:
        say = _delete_section(work_dir, act.section) or say
    elif act.op == "delete_chart":
        say = _delete_chart(work_dir, int(act.chart_at or 0), act.title) or say
    elif act.op == "delete_paragraph":
        say = _delete_paragraph(work_dir, act) or say
    elif act.op == "slide_bullets" and act.slide and act.items:
        say = _slide_bullets(work_id, work_dir, act.slide, act.items) or say
    elif act.op == "retitle" and act.title:
        if act.title_on == "deck":
            say = _retitle_slide(work_id, work_dir, act.title, act.slide or 1) or say
        else:
            say = _retitle(work_id, work_dir, act.title) or say
    elif act.op == "ask" and "фото или график" not in (say or "").casefold():
        say = _with_headings(say, work_dir)

    chain_ids = {run_id for run_id, _path, _row in rows}
    # One note, on the chat head. The screen walks every turn, so a second
    # copy on the older file shows the same line twice.
    noted_surface = history_surface if act.op in {"undo", "redo"} and history_surface else _surface(act)
    refresh_surfaces: list[dict[str, str]] | None = None
    chart_previews: list[dict[str, str]] | None = None
    chart_ops = {
        "retype_charts",
        "retype_chart",
        "recolor_charts",
        "recolor_hue",
        "recolor_series",
        "recolor_category",
        "fade_chart",
        "restyle_chart",
        "filter_chart",
    }
    if act.op in chart_ops and _chart_edit_shown(say):
        has_deck_flag, _has_report_flag, _ = _flags(work_meta, work_dir)
        has_tex = any(work_dir.glob("*.tex"))
        # Chart edits rebuild PDF twin and soft-refresh PPTX — refresh both rails.
        if not has_tex and not has_deck_flag:
            noted_surface = "chat"
            refresh_surfaces = None
        elif has_tex and has_deck_flag:
            refresh_surfaces = [
                {
                    "surface": "report",
                    "artifact_run_id": work_id,
                    "op": str(act.op),
                },
                {
                    "surface": "deck",
                    "artifact_run_id": work_id,
                    "op": str(act.op),
                },
            ]
            noted_surface = "deck"
        elif has_deck_flag:
            noted_surface = "deck"
            refresh_surfaces = None
        else:
            noted_surface = "report"
            refresh_surfaces = None
        chart_previews = _chart_previews(work_id, work_dir)
    photo_previews: list[dict[str, str]] | None = None
    if act.op == "edit_photo" and str(say or "").startswith("Меняю фото"):
        if any(work_dir.glob("*.tex")):
            noted_surface = "report"
        elif _flags(work_meta)[0]:
            noted_surface = "deck"
        else:
            noted_surface = "chat"
        photo_previews = _photo_preview(work_id, work_dir, act.section)
    note_previews = photo_previews if photo_previews is not None else chart_previews
    if rows and head_dir.is_dir() and head_id in chain_ids:
        _note(head_dir, text, say, act, surface=noted_surface, previews=note_previews)
    elif work_id in chain_ids and work_dir.is_dir():
        _note(work_dir, text, say, act, surface=noted_surface, previews=note_previews)
    return _payload(
        head_id,
        say,
        act.op,
        output_mode=str(head_meta.get("output_mode") or "chat"),
        surface=noted_surface,
        surfaces=refresh_surfaces,
        artifact_run_id=work_id,
        isolate=isolate,
        previews=note_previews,
        memory_section="" if act.op == "undo" and "Отменил" in (say or "") else None,
    )


def _with_headings(say: str, out_dir: Path) -> str:
    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return say
    try:
        titles = _heading_titles(texs[0].read_text(encoding="utf-8"))
    except OSError:
        return say
    if not titles:
        return say
    shown = ", ".join(titles[:8])
    if shown in say:
        return say
    return f"{say} Сейчас в отчёте: {shown}."


def _delete_slide(run_id: str, out_dir: Path, index: int) -> str:
    from fastapi import HTTPException

    from case3.api_slides import _enqueue_deck_rebuild, _load_deck_for_patch
    from case3.slides_ir import DeckIrError
    from case3.slides_patch import apply_deck_structure

    try:
        base, ir_path = _load_deck_for_patch(run_id, out_dir)
    except HTTPException as exc:
        return str(exc.detail)
    slides = base.get("slides") if isinstance(base, dict) else None
    if not isinstance(slides, list) or not slides:
        return "В этой презентации нет слайдов."
    if index < 1 or index > len(slides):
        return f"Слайда {index} нет. Сейчас их {len(slides)}."
    slide_id = str((slides[index - 1] or {}).get("id") or "")
    try:
        patched = apply_deck_structure(base, {"op": "delete", "id": slide_id})
    except DeckIrError as exc:
        return str(exc)
    _enqueue_deck_rebuild(
        run_id,
        out_dir,
        ir_path,
        patched,
        undo_kind="slides_structure",
        undo_target=slide_id or "*",
    )
    return f"Убираю слайд {index}. Остальные соберутся заново."


def _reorder_slide(run_id: str, out_dir: Path, source: int, dest: int) -> str:
    from fastapi import HTTPException

    from case3.api_slides import _enqueue_deck_rebuild, _load_deck_for_patch
    from case3.slides_ir import DeckIrError
    from case3.slides_patch import apply_deck_structure

    try:
        base, ir_path = _load_deck_for_patch(run_id, out_dir)
    except HTTPException as exc:
        return str(exc.detail)
    slides = base.get("slides") if isinstance(base, dict) else None
    if not isinstance(slides, list) or len(slides) < 2:
        return "Переставлять нечего: в презентации меньше двух слайдов."
    if source < 1 or source > len(slides) or dest < 1 or dest > len(slides):
        return f"Такого места нет. Слайдов сейчас {len(slides)}."
    if source == dest:
        return f"Слайд {source} уже на этом месте."
    ids = [str((slide or {}).get("id") or "") for slide in slides]
    moved = ids.pop(source - 1)
    ids.insert(dest - 1, moved)
    try:
        patched = apply_deck_structure(base, {"op": "reorder", "order": ids})
    except DeckIrError as exc:
        return str(exc)
    _enqueue_deck_rebuild(
        run_id,
        out_dir,
        ir_path,
        patched,
        undo_kind="slides_structure",
        undo_target=moved or "*",
    )
    return f"Переставляю слайд {source} на место {dest}."


def _rename_heading(out_dir: Path, old: str, new: str) -> str:
    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "Отчёта в этом чате ещё нет, переименовать нечего."
    try:
        titles = _heading_titles(texs[0].read_text(encoding="utf-8"))
    except OSError:
        return "Не смог прочитать разделы отчёта."
    hits = [
        index
        for index, title in enumerate(titles, start=1)
        if _titles_match(old, title)
    ]
    if len(hits) != 1:
        shown = ", ".join(titles[:8])
        if shown:
            return f"Какой раздел переименовать? Сейчас в отчёте: {shown}."
        return "Такого раздела нет."
    from case3.heading_edit import HeadingEditError, edit_heading_in_run

    try:
        edit_heading_in_run(out_dir, hits[0], text=new, formats={"pdf", "docx"})
    except HeadingEditError as exc:
        return str(exc)
    return f"Переименовал раздел «{titles[hits[0] - 1]}» в «{new}». Текст тот же."


def _rewrite_slide(run_id: str, out_dir: Path, index: int, brief: str, user_text: str) -> str:
    """Rewrite one slide from the documents. Title-only leaves the body."""
    from fastapi import HTTPException

    from case3.api_slides import _enqueue_deck_rebuild, _load_deck_for_patch
    from case3.chat_act import slide_rewrite_bits
    from case3.chat_turn import draft_section, draft_slide_title
    from case3.slides_ir import DeckIrError
    from case3.slides_patch import apply_deck_text_patch

    try:
        base, ir_path = _load_deck_for_patch(run_id, out_dir)
    except HTTPException as exc:
        detail = str(exc.detail or "")
        if "already running" in detail:
            return "Презентация ещё собирается. Подожди немного и повтори."
        if "deck IR not found" in detail:
            return "Презентации в этом чате ещё нет. Напиши «сделай презентацию», если её собрать."
        if "not ok" in detail:
            return "Эта сборка не дошла до конца, слайд не меняю."
        return detail or "Не смог открыть презентацию."
    slides = base.get("slides") if isinstance(base, dict) else None
    if not isinstance(slides, list) or not slides:
        return "В этой презентации нет слайдов."
    if index < 1 or index > len(slides) or not isinstance(slides[index - 1], dict):
        return f"Слайда {index} нет. Сейчас их {len(slides)}."
    slide = slides[index - 1]
    title = str(slide.get("title") or "").strip()
    bullets = [str(item).strip() for item in (slide.get("bullets") or []) if str(item).strip()]
    current = "\n".join([title, *bullets]).strip()
    has_bullets = isinstance(slide.get("bullets"), list) and bool(bullets)
    title_only = brief == "title" or not has_bullets
    task = (user_text or "").strip()
    source = _source_text(out_dir)
    if title_only:
        new_title = draft_slide_title(current=title, source=source, user_text=task)
        new_bullets = ()
    else:
        draft_brief = (
            brief if brief in {"clearer", "tighter", "dislike", "prettier", "longer"} else "clearer"
        )
        body = draft_section(
            section=f"Слайд {index}",
            current=current,
            source=source,
            brief=draft_brief,
            user_text=task,
        )
        new_title, new_bullets = slide_rewrite_bits(
            body, title_only=False, current_title=title
        )
    slide_id = str(slide.get("id") or "")
    patch: dict[str, object] = {"id": slide_id}
    if new_title and new_title.casefold() != title.casefold():
        patch["title"] = new_title
    if (
        not title_only
        and new_bullets
        and isinstance(slide.get("bullets"), list)
        and list(new_bullets) != bullets
    ):
        patch["bullets"] = list(new_bullets)
    if "title" not in patch and "bullets" not in patch:
        return (
            f"Не стал менять слайд {index}. "
            f"Напиши текст прямо: «на слайде {index} напиши …»."
        )
    try:
        patched = apply_deck_text_patch(base, {"slides": [patch]})
    except DeckIrError as exc:
        return str(exc)
    _enqueue_deck_rebuild(
        run_id,
        out_dir,
        ir_path,
        patched,
        undo_kind="slides_patch",
        undo_target=slide_id or "*",
    )
    if title_only:
        return f"Заголовок слайда {index} теперь «{new_title}»."
    return f"Переписал слайд {index}. Новых чисел нет."


def _slide_text(
    run_id: str,
    out_dir: Path,
    index: int,
    text: str,
    *,
    only: bool = False,
) -> str:
    from fastapi import HTTPException

    from case3.api_slides import _enqueue_deck_rebuild, _load_deck_for_patch
    from case3.slides_ir import DeckIrError
    from case3.slides_patch import apply_deck_text_patch

    try:
        base, ir_path = _load_deck_for_patch(run_id, out_dir)
    except HTTPException as exc:
        return str(exc.detail)
    slides = base.get("slides") if isinstance(base, dict) else None
    if not isinstance(slides, list) or not slides:
        return "В этой презентации нет слайдов."
    if index < 1 or index > len(slides):
        return f"Слайда {index} нет. Сейчас их {len(slides)}."
    slide = slides[index - 1] if isinstance(slides[index - 1], dict) else {}
    slide_id = str(slide.get("id") or "")
    fields: dict[str, object] = {"id": slide_id, "title": text}
    if only:
        for key in ("subtitle", "kicker", "takeaway", "body", "caption"):
            if str(slide.get(key) or "").strip():
                fields[key] = ""
        bullets = slide.get("bullets")
        if isinstance(bullets, list) and any(str(item).strip() for item in bullets):
            fields["bullets"] = [text]
    try:
        patched = apply_deck_text_patch(base, {"slides": [fields]})
    except DeckIrError as exc:
        return str(exc)
    _enqueue_deck_rebuild(
        run_id,
        out_dir,
        ir_path,
        patched,
        undo_kind="slides_patch",
        undo_target=slide_id or "*",
    )
    if only:
        return f"На слайде {index} теперь только «{text}». Остальные слайды те же."
    return f"Меняю заголовок слайда {index}. Новых чисел нет."


def _add_slide(run_id: str, out_dir: Path, title: str) -> str:
    from fastapi import HTTPException

    from case3.api_slides import _enqueue_deck_rebuild, _load_deck_for_patch
    from case3.slides_patch import _fresh_slide_id

    try:
        base, ir_path = _load_deck_for_patch(run_id, out_dir)
    except HTTPException as exc:
        return str(exc.detail)
    slides = base.get("slides") if isinstance(base, dict) else None
    if not isinstance(slides, list) or not slides:
        return "В этой презентации нет слайдов."
    if len(slides) >= 24:
        return "В презентации уже 24 слайда."
    topic = " ".join(title.split())[:120]
    new_id = _fresh_slide_id({str(slide.get("id") or "") for slide in slides if isinstance(slide, dict)})
    slides.append(
        {
            "id": new_id,
            "layout": "bullets",
            "title": topic,
            "bullets": [topic],
        }
    )
    base["slides"] = slides
    _enqueue_deck_rebuild(
        run_id,
        out_dir,
        ir_path,
        base,
        undo_kind="slides_structure",
        undo_target=new_id,
    )
    return f"Добавляю слайд «{topic}». Новых чисел нет."


def _friendly_chart_edit_error(exc: Exception) -> str:
    import logging

    logging.getLogger(__name__).warning("chart revise failed: %s", exc)
    msg = str(exc or "").strip()
    low = msg.lower()
    raw_markers = (
        "chart render failed",
        "chart js error",
        "style rewrite failed",
        "document rebuild failed",
        "figures.json",
        "not found",
        "has no html",
        "unreadable",
        "playwright",
        "llm returned",
        "cannot read properties",
        "typeerror",
        "referenceerror",
    )
    if (
        msg
        and any("а" <= ch.lower() <= "я" or ch in "ёЁ" for ch in msg)
        and not any(marker in low for marker in raw_markers)
    ):
        return msg
    if (
        "chart render failed" in low
        or "chart js error" in low
        or "playwright" in low
        or "blank chart" in low
    ):
        return (
            "Не удалось отрисовать обновлённый график. "
            "Попробуйте другой тип графика или перестройте его в чате заново."
        )
    if "style rewrite failed" in low or "llm" in low:
        return "Не удалось обновить оформление графика. Попробуйте сформулировать изменение иначе."
    if "document rebuild failed" in low:
        return "График обновился, но пересобрать файл отчёта не удалось."
    if "figures.json" in low or "not found" in low or "has no html" in low or "unreadable" in low:
        return "Графиков в этом материале нет или их данные недоступны."
    return "Не удалось изменить график. Попробуйте ещё раз или перестройте его в чате заново."


def _pdf_note(out_dir: Path) -> str:
    has_tex = any(out_dir.glob("*.tex"))
    has_deck = (out_dir / "slides" / "deck.json").is_file() or any(
        out_dir.glob("*_slides.pptx")
    )
    if has_tex and has_deck:
        return " PDF, DOCX и PPTX пересобраны."
    if has_tex:
        return " PDF и DOCX пересобраны."
    if has_deck:
        return " PPTX пересобран."
    return ""


def _chart_html(out_dir: Path, chart_id: str) -> str:
    path = out_dir / "figures.json"
    if not path.is_file():
        return ""
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return ""
    charts = payload.get("charts") if isinstance(payload, dict) else None
    if not isinstance(charts, list):
        return ""
    for chart in charts:
        if isinstance(chart, dict) and str(chart.get("id") or "") == chart_id:
            return str(chart.get("html") or "")
    return ""


def _type_landed(out_dir: Path, chart_id: str, chart_type: str) -> bool:
    from case3.chart_harden import html_matches_type

    html = _chart_html(out_dir, chart_id)
    return bool(html) and html_matches_type(html, chart_type)


def _chart_edit_shown(say: str) -> bool:
    low = (say or "").casefold()
    return low.startswith(("меняю", "поправил", "перекрасил", "делаю"))


def _retype_one(out_dir: Path, chart_type: str, index: int) -> str:
    from case3.chart_edit import ChartEditError, edit_chart_in_run
    from case3.chat_act import CHART_SAY

    label = CHART_SAY.get(chart_type, chart_type)
    ids = _chart_ids(out_dir)
    if not ids:
        return "Графиков в этом материале нет."
    if index < 1 or index > len(ids):
        return f"Графика {index} нет. Сейчас их {len(ids)}."
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    try:
        edit_chart_in_run(out_dir, ids[index - 1], chart_type=chart_type, formats=formats)
    except ChartEditError as exc:
        return _friendly_chart_edit_error(exc)
    if not _type_landed(out_dir, ids[index - 1], chart_type):
        return "Тип не сменился, картинка осталась прежней."
    return f"Меняю график {index} на {label}. Числа те же.{_pdf_note(out_dir)}"


def _chart_id_on_slide(out_dir: Path, slide: int) -> str | None:
    """``cht_*`` on 1-based slide from deck.json, or None when that slide has no chart."""
    path = out_dir / "slides" / "deck.json"
    if not path.is_file() or slide < 1:
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    slides = data.get("slides") if isinstance(data, dict) else None
    if not isinstance(slides, list) or slide > len(slides):
        return None
    row = slides[slide - 1]
    if not isinstance(row, dict):
        return None
    for key in ("chart_id", "media_id"):
        mid = str(row.get(key) or "").strip()
        if mid.startswith("cht_"):
            return mid
    return None


def _retype_on_slide(out_dir: Path, chart_type: str, slide: int) -> str:
    """Change type for the chart on one deck slide only."""
    from case3.chart_edit import ChartEditError, edit_chart_in_run
    from case3.chat_act import CHART_SAY

    label = CHART_SAY.get(chart_type, chart_type)
    if slide < 1:
        return "Укажите номер слайда, например «на слайде 3 сделай график площадью»."
    chart_id = _chart_id_on_slide(out_dir, slide)
    if not chart_id:
        deck = out_dir / "slides" / "deck.json"
        if not deck.is_file():
            # No IR yet — fall back to N-th chart in figures.json.
            return _retype_one(out_dir, chart_type, slide)
        return f"На слайде {slide} нет графика."
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    try:
        edit_chart_in_run(out_dir, chart_id, chart_type=chart_type, formats=formats)
    except ChartEditError as exc:
        return _friendly_chart_edit_error(exc)
    if not _type_landed(out_dir, chart_id, chart_type):
        return "Тип не сменился, картинка осталась прежней."
    return f"Меняю график на слайде {slide} на {label}. Числа те же.{_pdf_note(out_dir)}"


def _wants_all_charts(text: str | None) -> bool:
    return bool(re.search(r"графики|все\s+график", text or "", re.IGNORECASE))


def _needs_chart_pick(out_dir: Path, text: str | None) -> bool:
    """True when several charts exist and the user did not name all/one."""
    if _wants_all_charts(text):
        return False
    return len(_chart_ids(out_dir)) > 1


def _chart_catalog(out_dir: Path) -> list[dict[str, Any]]:
    """Numbered menu rows for ask-which-chart: id, slide?, label, type_say."""
    from case3.chat_act import CHART_SAY

    ids = _chart_ids(out_dir)
    caps: dict[str, dict[str, str]] = {}
    path = out_dir / "figures.json"
    if path.is_file():
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            payload = {}
        charts = payload.get("charts") if isinstance(payload, dict) else None
        if isinstance(charts, list):
            for chart in charts:
                if not isinstance(chart, dict):
                    continue
                cid = str(chart.get("id") or "").strip()
                if not cid:
                    continue
                caps[cid] = {
                    "caption": str(chart.get("caption") or "").strip(),
                    "type": str(chart.get("type") or "").strip(),
                }
    slide_of: dict[str, int] = {}
    deck = out_dir / "slides" / "deck.json"
    if deck.is_file():
        try:
            data = json.loads(deck.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            data = {}
        slides = data.get("slides") if isinstance(data, dict) else None
        if isinstance(slides, list):
            for i, row in enumerate(slides, start=1):
                if not isinstance(row, dict):
                    continue
                for key in ("chart_id", "media_id"):
                    mid = str(row.get(key) or "").strip()
                    if mid.startswith("cht_") and mid not in slide_of:
                        slide_of[mid] = i
    rows: list[dict[str, Any]] = []
    for cid in ids:
        meta = caps.get(cid) or {}
        ctype = str(meta.get("type") or "")
        caption = str(meta.get("caption") or "").strip() or cid
        rows.append(
            {
                "id": cid,
                "slide": int(slide_of.get(cid) or 0),
                "label": caption,
                "type": ctype,
                "type_say": CHART_SAY.get(ctype, ctype or "график"),
            }
        )
    return rows


def _ask_chart_target_say(
    out_dir: Path, *, kind: str, label: str
) -> str:
    """RU menu: which chart to edit. ``kind`` is retype|hue|fade|restyle."""
    _ = kind
    rows = _chart_catalog(out_dir)
    if not rows:
        return "Графиков в этом материале нет."
    lines = [f"Какой график сделать {label}?"]
    for i, row in enumerate(rows, start=1):
        bit = f"{i} — "
        if row.get("slide"):
            bit += f"слайд {row['slide']} · "
        bit += f"{row['label']} ({row['type_say']})"
        lines.append(bit)
    lines.append("Или напиши «все».")
    return "\n".join(lines)


def _parse_chart_target_reply(text: str | None) -> dict[str, Any] | None:
    """Short picker after ask_chart_target: number, ordinal, slide, or all."""
    from case3.chat_act import _slide_number_named, chart_at

    raw = (text or "").strip()
    if not raw or len(raw) > 80:
        return None
    # New artifact / off-topic — not a picker.
    if re.search(
        r"отч[её]т|презентац|схем|раздел|абзац",
        raw,
        re.IGNORECASE,
    ) and not re.search(r"слайд|график", raw, re.IGNORECASE):
        return None
    if re.fullmatch(r"все", raw, re.IGNORECASE):
        return {"all": True}
    if re.fullmatch(r"\d{1,2}", raw):
        n = int(raw)
        return {"chart_at": n} if 1 <= n <= 24 else None
    for stem, index in (
        ("перв", 1),
        ("втор", 2),
        ("трет", 3),
        ("четвер", 4),
        ("пят", 5),
    ):
        if re.fullmatch(rf"{stem}\w*(?:\s+график\w*)?", raw, re.IGNORECASE):
            return {"chart_at": index}
    slide = _slide_number_named(raw)
    if slide:
        return {"slide": slide}
    index = chart_at(raw)
    if index:
        return {"chart_at": index}
    if re.fullmatch(r"все\s+график\w*", raw, re.IGNORECASE):
        return {"all": True}
    return None


def _act_from_photo_or_chart_reply(
    text: str,
    edit: dict[str, Any],
) -> Any | None:
    """After «Фото или график?» — bare «график» / «на фото» with remembered hue."""
    from case3.chat_act import ChatAct, _hue_act

    if str(edit.get("op") or "") != "ask_photo_or_chart":
        return None
    raw = (text or "").strip()
    if not raw:
        return None
    palette = str(edit.get("palette") or "").strip()
    low = raw.casefold()
    if re.fullmatch(r"график\w*|на\s+график\w*|в\s+график\w*", low):
        if not palette:
            return ChatAct(
                kind="revise",
                op="ask",
                say="Какой цвет графика? Напиши «график красным» или «розовым».",
            )
        return _hue_act(f"график {palette}", palette)
    if re.search(r"\b(?:на\s+)?фото\b|\bфотк", low):
        if palette:
            from case3.chart_style import HUE_SAY

            label = HUE_SAY.get(palette, palette)
            return ChatAct(
                kind="revise",
                op="edit_photo",
                title=f"сделай {label}",
                say="Меняю фото. Картинку перерисую по твоей фразе.",
            )
        return ChatAct(
            kind="revise",
            op="ask",
            say="Что изменить на фото? Напиши «на фото сделай небо темнее».",
        )
    return None


def _act_from_chart_target_reply(
    text: str,
    edit: dict[str, Any],
) -> Any | None:
    """Build a revise act when the user answers the which-chart ask."""
    from case3.chat_act import CHART_SAY, ChatAct

    if str(edit.get("op") or "") != "ask_chart_target":
        return None
    picked = _parse_chart_target_reply(text)
    if not picked:
        return None
    brief = str(edit.get("brief") or "chart_target")
    chart = str(edit.get("chart") or "").strip()
    palette = str(edit.get("palette") or "").strip()

    if brief in {"chart_target", "retype", "chart_target_retype"} and chart:
        label = CHART_SAY.get(chart, chart)
        if picked.get("all"):
            return ChatAct(
                kind="revise",
                op="retype_charts",
                chart=chart,
                say=f"Меняю графики на {label}. Числа те же.",
            )
        if picked.get("slide"):
            return ChatAct(
                kind="revise",
                op="retype_chart",
                chart=chart,
                slide=int(picked["slide"]),
                say=f"Меняю график на слайде {picked['slide']} на {label}. Числа те же.",
            )
        if picked.get("chart_at"):
            return ChatAct(
                kind="revise",
                op="retype_chart",
                chart=chart,
                chart_at=int(picked["chart_at"]),
                say=f"Меняю график {picked['chart_at']} на {label}. Числа те же.",
            )

    if brief in {"chart_target_hue", "hue"} and palette:
        from case3.chart_style import HUE_SAY

        label = HUE_SAY.get(palette, palette)
        say = f"Перекрашиваю график в {label}. Числа те же."
        if picked.get("all"):
            return ChatAct(
                kind="revise",
                op="recolor_hue",
                palette=palette,
                chart=chart,
                title="все графики",
                say=say,
            )
        if picked.get("slide"):
            return ChatAct(
                kind="revise",
                op="recolor_hue",
                palette=palette,
                chart=chart,
                slide=int(picked["slide"]),
                say=say,
            )
        if picked.get("chart_at"):
            return ChatAct(
                kind="revise",
                op="recolor_hue",
                palette=palette,
                chart=chart,
                chart_at=int(picked["chart_at"]),
                say=say,
            )

    if brief in {"chart_target_fade", "fade"}:
        if picked.get("all"):
            return ChatAct(
                kind="revise",
                op="fade_chart",
                title="все графики",
                say="Делаю заливку прозрачнее. Числа и тип те же.",
            )
        if picked.get("slide") or picked.get("chart_at"):
            return ChatAct(
                kind="revise",
                op="fade_chart",
                slide=int(picked.get("slide") or 0),
                chart_at=int(picked.get("chart_at") or 0),
                say="Делаю заливку прозрачнее. Числа и тип те же.",
            )

    if brief in {"chart_target_restyle", "restyle"}:
        style = str(edit.get("section") or text)
        if picked.get("all"):
            return ChatAct(
                kind="revise",
                op="restyle_chart",
                title="все графики " + style,
                say="Меняю график по твоей фразе. Числа те же.",
            )
        return ChatAct(
            kind="revise",
            op="restyle_chart",
            title=style,
            slide=int(picked.get("slide") or 0),
            chart_at=int(picked.get("chart_at") or 0),
            say="Меняю график по твоей фразе. Числа те же.",
        )

    return None


def _retype_charts(out_dir: Path, chart_type: str, text: str = "") -> str:
    """Change chart type. One chart → apply; ≥2 unnamed → ask; «все» → every id."""
    from case3.chart_edit import ChartEditError, edit_chart_in_run
    from case3.chat_act import CHART_SAY

    label = CHART_SAY.get(chart_type, chart_type)
    ids = _chart_ids(out_dir)
    if not ids:
        return "Графиков в этом материале нет."
    all_of_them = _wants_all_charts(text)
    if not all_of_them and len(ids) > 1:
        return _ask_chart_target_say(out_dir, kind="retype", label=label)
    targets = ids if all_of_them else ids
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    for chart_id in targets:
        try:
            edit_chart_in_run(
                out_dir,
                chart_id,
                chart_type=chart_type,
                formats=formats,
            )
        except ChartEditError as exc:
            return _friendly_chart_edit_error(exc)
        if not _type_landed(out_dir, chart_id, chart_type):
            return "Тип не сменился, картинка осталась прежней."
    if all_of_them and len(targets) > 1:
        return f"Меняю графики на {label}. Числа те же.{_pdf_note(out_dir)}"
    return f"Меняю график на {label}. Числа те же.{_pdf_note(out_dir)}"


def _filter_charts(
    out_dir: Path,
    text: str,
    names: tuple[str, ...],
    mode: str,
) -> str:
    """Keep or drop chart categories. The numbers that stay are copied."""
    from case3.chart_edit import ChartEditError, edit_chart_in_run, filter_chart_html

    ids = _chart_ids(out_dir)
    if not ids:
        return "Графиков в этом материале нет."
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    kept_labels: list[str] = []
    missing: list[str] = []
    last_error = ""
    saw_html = False
    for chart_id in ids:
        html = _chart_html(out_dir, chart_id)
        if not html.strip():
            continue
        saw_html = True
        try:
            new_html, kept, missed = filter_chart_html(html, names, mode=mode or "keep")
        except ChartEditError as exc:
            last_error = str(exc)
            continue
        for name in missed:
            if name not in missing:
                missing.append(name)
        if new_html == html:
            continue
        try:
            edit_chart_in_run(
                out_dir,
                chart_id,
                style=text,
                accepted_html=new_html,
                formats=formats,
            )
        except ChartEditError as exc:
            return _friendly_chart_edit_error(exc)
        kept_labels = kept
    if kept_labels:
        shown = " и ".join(kept_labels)
        if (mode or "keep") == "keep":
            line = f"Меняю график: оставляю только {shown}."
        else:
            line = f"Меняю график: остаются {shown}."
        if missing:
            line += " Нет на графике: " + ", ".join(missing) + "."
        return f"{line} Числа те же.{_pdf_note(out_dir)}"
    if last_error:
        return last_error
    if not saw_html:
        return "Графиков в этом материале нет."
    shown = " и ".join(names)
    if (mode or "keep") == "keep":
        return f"На графике уже только {shown}."
    return "Этих подписей на графике нет, картинка осталась прежней."


def _resolve_edit_chart_ids(
    out_dir: Path,
    *,
    text: str = "",
    chart_at: int = 0,
    slide: int = 0,
    all_charts: bool = False,
) -> list[str]:
    """Pick target chart ids for hue/fade/restyle after ask or named scope."""
    ids = _chart_ids(out_dir)
    if not ids:
        return []
    if all_charts or _wants_all_charts(text):
        return ids
    if slide:
        cid = _chart_id_on_slide(out_dir, slide)
        return [cid] if cid else []
    if chart_at:
        if 1 <= chart_at <= len(ids):
            return [ids[chart_at - 1]]
        return []
    return ids if len(ids) == 1 else ids[-1:]


def _restyle_charts(
    out_dir: Path, text: str, act: Any | None = None
) -> str:
    """Hand the user's sentence to the chart editor. Numbers stay, then the file rebuilds."""
    from case3.chart_edit import ChartEditError, edit_chart_in_run

    ids = _chart_ids(out_dir)
    if not ids:
        return "Графиков в этом материале нет."
    chart_at = int(getattr(act, "chart_at", 0) or 0) if act is not None else 0
    slide = int(getattr(act, "slide", 0) or 0) if act is not None else 0
    targets = _resolve_edit_chart_ids(
        out_dir,
        text=text,
        chart_at=chart_at,
        slide=slide,
        all_charts=_wants_all_charts(text),
    )
    if not targets:
        if slide:
            return f"На слайде {slide} нет графика."
        if chart_at:
            return f"Графика {chart_at} нет. Сейчас их {len(ids)}."
        return "Графиков в этом материале нет."
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    for chart_id in targets:
        try:
            edit_chart_in_run(out_dir, chart_id, style=text, formats=formats)
        except ChartEditError as exc:
            return _friendly_chart_edit_error(exc)
    return f"Поправил график. Числа те же.{_pdf_note(out_dir)}"


def _chart_ids(out_dir: Path) -> list[str]:
    meta = _read(out_dir)
    planned = meta.get("charts_planned")
    if isinstance(planned, list):
        ids = [str(item).strip() for item in planned if str(item).strip()]
        if ids:
            return ids
    path = out_dir / "figures.json"
    if not path.is_file():
        return []
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    charts = payload.get("charts") if isinstance(payload, dict) else None
    if not isinstance(charts, list):
        return []
    return [
        str(chart.get("id")).strip()
        for chart in charts
        if isinstance(chart, dict) and str(chart.get("id") or "").strip()
    ]


def _retitle(run_id: str, out_dir: Path, title: str) -> str:
    if any(out_dir.glob("*.tex")):
        from case3.heading_edit import HeadingEditError, edit_title_in_run

        try:
            edit_title_in_run(out_dir, text=title, formats={"pdf", "docx"})
        except HeadingEditError as exc:
            return str(exc)
        return f"Заголовок отчёта теперь «{title}»."
    return _retitle_slide(run_id, out_dir, title)


def _retitle_slide(run_id: str, out_dir: Path, title: str, index: int = 1) -> str:
    from fastapi import HTTPException

    from case3.api_slides import _enqueue_deck_rebuild, _load_deck_for_patch

    try:
        base, ir_path = _load_deck_for_patch(run_id, out_dir)
    except HTTPException as exc:
        return str(exc.detail)
    slides = base.get("slides") if isinstance(base, dict) else None
    if not isinstance(slides, list) or not slides:
        return "В этой презентации нет слайда, чей заголовок менять."
    place = index if index else 1
    if place < 1 or place > len(slides) or not isinstance(slides[place - 1], dict):
        return f"Слайда {place} нет. Сейчас их {len(slides)}."
    slides[place - 1]["title"] = title
    _enqueue_deck_rebuild(
        run_id,
        out_dir,
        ir_path,
        base,
        undo_kind="slides",
        undo_target=str(slides[place - 1].get("id") or "*"),
    )
    which = "первого слайда" if place == 1 else f"слайда {place}"
    return f"Заголовок {which} теперь «{title}»."


def _history(out_dir: Path, *, undo: bool) -> str:
    from case3.run_undo import UndoError, apply_redo, apply_undo

    try:
        info = (apply_undo if undo else apply_redo)(out_dir, rebuild=True)
    except UndoError as exc:
        return str(exc)
    done = "Отменил последнюю правку." if undo else "Вернул последнюю правку."
    if info.get("rebuild_error"):
        return f"{done} PDF и DOCX не обновились: {info['rebuild_error']}"
    return done


def _recolor_deck(run_id: str, out_dir: Path, pack: str) -> str:
    """Apply a deck theme pack to the existing IR — no full LLM slides job.

    Text/structure of slides stay; PPTX/PNG rematerialize from the patched IR
    (same path as retitle / slide_text).
    """
    from fastapi import HTTPException

    from case3.api_slides import _enqueue_deck_rebuild, _load_deck_for_patch
    from case3.chat_act import PACK_LABELS
    from case3.deck_theme import normalize_pack_id, resolve_deck_theme
    from case3.run_meta import update_meta

    label = PACK_LABELS.get(pack, pack)
    try:
        base, ir_path = _load_deck_for_patch(run_id, out_dir)
    except HTTPException as exc:
        detail = str(exc.detail or "")
        if "already running" in detail:
            return f"Презентация ещё собирается. Стиль {label} применю, когда она освободится."
        if "deck IR not found" in detail:
            return "Презентации в этом чате ещё нет. Напиши «сделай презентацию», если её собрать."
        if "not ok" in detail:
            return "Эта сборка не дошла до конца, стиль не меняю."
        return detail or "Не смог открыть презентацию."
    pack_id = normalize_pack_id(pack)
    tokens = resolve_deck_theme(pack_id)
    patched = dict(base)
    patched["theme_id"] = tokens.pack_id
    patched["style"] = tokens.as_dict()
    logs = out_dir.parent.parent / "logs" / run_id

    def _note_pack(meta: dict[str, Any]) -> None:
        meta["slides_theme_pack"] = tokens.pack_id
        prev = meta.get("slides_style") if isinstance(meta.get("slides_style"), dict) else {}
        style = dict(prev)
        style["theme_pack"] = tokens.pack_id
        meta["slides_style"] = style

    try:
        update_meta(out_dir, _note_pack, logs_dir=logs if logs.is_dir() else None)
    except OSError as exc:
        return f"Стиль не сменил: {exc}"
    try:
        _enqueue_deck_rebuild(
            run_id,
            out_dir,
            ir_path,
            patched,
            undo_kind="slides_recolor",
            undo_target=tokens.pack_id,
        )
    except HTTPException as exc:
        return str(exc.detail or exc)
    return f"Перекрашиваю презентацию в {label}. Текст слайдов тот же."


def _rewrite(out_dir: Path, text: str, act: Any) -> str:
    from case3.chat_act import parse_rewrite, section_target
    from case3.chat_turn import draft_section
    from case3.paragraph_edit import ParagraphEditError, edit_paragraph_in_run

    parsed = parse_rewrite(text)
    texs = sorted(out_dir.glob("*.tex"))
    titles = _heading_titles(texs[0].read_text(encoding="utf-8")) if texs else []
    if parsed:
        name, body = parsed
    else:
        name = str(getattr(act, "section", "") or "") or section_target(text)
        body = ""
        if not name and str(getattr(act, "brief", "") or "") == "prettier":
            name = _intro_title(titles)
    if not name:
        if titles:
            shown = ", ".join(titles[:8])
            return f"Какой раздел переделать? Сейчас в отчёте: {shown}."
        return "Какой раздел переделать? Напиши название, например «переделай введение»."
    if not texs:
        return "В этом чате нет текста отчёта, раздел править негде."
    tex = texs[0].read_text(encoding="utf-8")
    resolved = _matched_title(titles, name)
    if resolved:
        name = resolved
    under = _paragraphs_under(tex, name)
    if under is None:
        shown = ", ".join(titles[:8]) if titles else "разделов не вижу"
        return f"Раздела «{name}» нет. Есть: {shown}."
    if not under:
        return f"В «{name}» нет абзаца, который можно переписать."
    named = int(getattr(act, "slot", 0) or 0)
    if not named and parsed and len(under) > 1:
        return _replace_section_prose(out_dir, texs[0], tex, name, under, body)
    if not named and not parsed and len(under) > 1:
        return _rewrite_section(out_dir, texs[0], tex, name, under, text, act)
    ordinal = named or 1
    if ordinal > len(under):
        return f"В «{name}» абзацев: {len(under)}."
    index = under[ordinal - 1]
    if not parsed:
        current = _paragraph_text(tex, index)
        source = _source_text(out_dir)
        body = draft_section(
            section=name,
            current=current,
            source=source,
            brief=str(getattr(act, "brief", "") or "prettier"),
            user_text=text,
        )
        if not body:
            return _rewrite_refused(name)
    try:
        edit_paragraph_in_run(out_dir, index, text=body, formats={"pdf", "docx"})
    except ParagraphEditError as exc:
        return str(exc)
    if parsed:
        return f"Переписал раздел «{name}» в текущем отчёте.{_pdf_note(out_dir)}"
    from case3.chat_turn import number_norms, stray_numbers

    fresh = stray_numbers(body, number_norms(f"{current}\n{source}"))
    if fresh:
        return (
            f"Переписал раздел «{name}». Поставил {fresh[0]} из твоего сообщения."
            f"{_pdf_note(out_dir)}"
        )
    return f"Переписал раздел «{name}» по документам. Новых чисел нет.{_pdf_note(out_dir)}"


def _rewrite_refused(name: str) -> str:
    """Empty draft: model failed, repeated the old text, or invented numbers."""
    return (
        f"Не стал менять «{name}». "
        "Черновик не подошёл: модель не ответила, повторила старый текст "
        "или добавила чужие числа. "
        "Если нужно новое число, напиши его, например «в кассе 40». "
        f"Или свой текст: «перепиши раздел {name}: …»."
    )


def _replace_section_prose(
    out_dir: Path,
    tex_path: Path,
    tex: str,
    name: str,
    under: list[int],
    body: str,
) -> str:
    """User text becomes the section. Later paragraphs of that section go away."""
    from case3.paragraph_edit import ParagraphEditError, patch_paragraph_in_tex
    from case3.render import RenderError
    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import UndoError, capture_before_edit, clear_undo

    try:
        capture_before_edit(out_dir, kind="paragraph", target=name)
    except UndoError as exc:
        return str(exc)
    patched = tex
    try:
        for index in reversed(under[1:]):
            patched = patch_paragraph_in_tex(patched, index, "", allow_delete=True)
        patched = patch_paragraph_in_tex(patched, under[0], body)
        tex_path.write_text(patched, encoding="utf-8")
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except (ParagraphEditError, RenderError, OSError) as exc:
        tex_path.write_text(tex, encoding="utf-8")
        try:
            clear_undo(out_dir)
        except OSError:
            pass
        return f"Не стал менять «{name}»: {exc}"
    return f"Переписал раздел «{name}» в текущем отчёте.{_pdf_note(out_dir)}"


def _paragraph_word(count: int) -> str:
    ten = count % 10
    hundred = count % 100
    if ten == 1 and hundred != 11:
        word = "абзац"
    elif ten in {2, 3, 4} and hundred not in {12, 13, 14}:
        word = "абзаца"
    else:
        word = "абзацев"
    return f"{count} {word}"


def _rewrite_section(
    out_dir: Path,
    tex_path: Path,
    tex: str,
    name: str,
    under: list[int],
    text: str,
    act: Any,
) -> str:
    """Redraft every paragraph under one heading. One undo snapshot, one rebuild."""
    from case3.chat_turn import draft_section, number_norms, stray_numbers
    from case3.paragraph_edit import ParagraphEditError, patch_paragraph_in_tex
    from case3.render import RenderError
    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import UndoError, capture_before_edit, clear_undo

    source = _source_text(out_dir)
    brief = str(getattr(act, "brief", "") or "prettier")
    edits: list[tuple[int, str, str]] = []
    skipped = 0
    for index in under:
        current = _paragraph_text(tex, index)
        body = draft_section(
            section=name,
            current=current,
            source=source,
            brief=brief,
            user_text=text,
        )
        if not body:
            skipped += 1
            continue
        edits.append((index, body, current))
    if not edits:
        return _rewrite_refused(name)
    try:
        capture_before_edit(out_dir, kind="paragraph", target=name)
    except UndoError as exc:
        return str(exc)
    patched = tex
    try:
        for index, body, _current in sorted(edits, key=lambda item: item[0], reverse=True):
            patched = patch_paragraph_in_tex(patched, index, body)
        tex_path.write_text(patched, encoding="utf-8")
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except (ParagraphEditError, RenderError, OSError) as exc:
        tex_path.write_text(tex, encoding="utf-8")
        try:
            clear_undo(out_dir)
        except OSError:
            pass
        return f"Не стал менять «{name}»: {exc}"
    fresh: list[str] = []
    for _index, body, current in edits:
        fresh.extend(stray_numbers(body, number_norms(f"{current}\n{source}")))
    count = _paragraph_word(len(edits))
    if fresh:
        say = f"Переписал раздел «{name}»: {count}. Поставил {fresh[0]} из твоего сообщения."
    else:
        say = f"Переписал раздел «{name}»: {count}. Новых чисел нет."
    if skipped:
        say += f" Без изменений: {skipped}."
    return say + _pdf_note(out_dir)


def _intro_title(titles: list[str]) -> str:
    for title in titles:
        if "введен" in title.casefold():
            return title
    return titles[0] if titles else ""


def _paragraph_text(tex: str, index: int) -> str:
    from case3.tex_preview import find_paragraph_spans

    spans = find_paragraph_spans(tex)
    if index < 1 or index > len(spans):
        return ""
    start, end = spans[index - 1]
    return tex[start:end].strip()


def _source_text(out_dir: Path) -> str:
    meta = _read(out_dir)
    raw = str(meta.get("source") or "")
    path = Path(raw) if raw else out_dir / "source.txt"
    try:
        if path.is_file():
            return path.read_text(encoding="utf-8")
    except OSError:
        return ""
    return ""


def _heading_titles(tex: str) -> list[str]:
    import re

    from case3.tex_preview import find_heading_spans

    titles: list[str] = []
    for start, end in find_heading_spans(tex):
        match = re.search(r"\{([^{}]*)\}", tex[start:end])
        if match and match.group(1).strip():
            titles.append(match.group(1).replace("~", " ").strip())
    return titles


def _title_stems(text: str) -> list[str]:
    import re

    from case3.chat_memory import _stem

    stems: list[str] = []
    for word in re.findall(r"[0-9A-Za-zА-Яа-яЁё]+", text or ""):
        stem = _stem(word).rstrip("ьъ")
        if len(stem) >= 3:
            stems.append(stem)
    return stems


def _titles_match(name: str, title: str) -> bool:
    """True when the asked section is this heading, including Russian case.

    «Введения» and «введении» are the heading «Введение». A short heading that
    merely sits inside a longer asked name still matches, as before.
    """
    from case3.chat_turn import _same_topic

    want = (name or "").casefold().replace("ё", "е").strip()
    folded = (title or "").casefold().replace("ё", "е").strip()
    if not want or not folded:
        return False
    if want in folded or folded in want:
        return True
    asked = _title_stems(name)
    have = _title_stems(title)
    if not asked or not have:
        return False
    return all(any(_same_topic(stem, other) for other in have) for stem in asked)


def _matched_title(titles: list[str], name: str) -> str:
    hits = [title for title in titles if _titles_match(name, title)]
    if not hits:
        return ""
    # Duplicate identical headings (bad add_section) still resolve to that name.
    unique = list(dict.fromkeys(hits))
    if len(unique) != 1:
        return ""
    return unique[0]


def _first_heading_hit(titles: list[str], name: str) -> int | None:
    """Index of the first matching heading. Prefers the original when duplicated."""
    hits = [i for i, title in enumerate(titles) if _titles_match(name, title)]
    if not hits:
        return None
    first = titles[hits[0]]
    if all(_titles_match(first, titles[i]) for i in hits):
        return hits[0]
    if len(hits) == 1:
        return hits[0]
    return None


def _paragraphs_under(tex: str, name: str) -> list[int] | None:
    """1-based paragraph indexes inside one heading. None when the name is ambiguous."""
    from case3.tex_preview import find_heading_spans, find_paragraph_spans

    titles = _heading_titles(tex)
    hit = _first_heading_hit(titles, name)
    if hit is None:
        return None
    headings = find_heading_spans(tex)
    start = headings[hit][1]
    end = headings[hit + 1][0] if hit + 1 < len(headings) else len(tex)
    found: list[int] = []
    for index, (p0, _p1) in enumerate(find_paragraph_spans(tex), start=1):
        if start <= p0 < end:
            found.append(index)
    return found


def _paragraph_after(tex: str, name: str, ordinal: int = 1) -> int | None:
    found = _paragraphs_under(tex, name)
    if not found or ordinal < 1 or ordinal > len(found):
        return None
    return found[ordinal - 1]


def _tables(tex: str) -> list[dict[str, Any]]:
    from case3.table_edit import find_table_spans
    from case3.tex_preview import _parse_table_block

    found: list[dict[str, Any]] = []
    for start, end in find_table_spans(tex):
        parsed = _parse_table_block(tex[start:end])
        if parsed:
            found.append(parsed)
    return found


def _edit_stem(word: str) -> str:
    """Stem for in-place word swap; soft sign is ignored so «Гомеля» hits «Гомель»."""
    from case3.chat_memory import _stem

    return _stem(word).rstrip("ьъ")


def _word_hit(text: str, old: str) -> bool:
    """True when the cell says the same word or multi-word phrase, including «кассу» for «касса»."""
    import re

    exact = re.compile(
        r"(?<![0-9A-Za-zА-Яа-яЁё])" + re.escape(old) + r"(?![0-9A-Za-zА-Яа-яЁё])",
        re.IGNORECASE,
    )
    if exact.search(text):
        return True
    tokens = re.findall(r"[0-9A-Za-zА-Яа-яЁё-]+", text)
    folded = old.casefold()
    if any(token.casefold() == folded for token in tokens):
        return True
    old_tokens = re.findall(r"[0-9A-Za-zА-Яа-яЁё-]+", old)
    if len(old_tokens) > 1:
        token_stems = [_edit_stem(w) for w in tokens]
        old_stems = [_edit_stem(w) for w in old_tokens]
        for idx in range(len(tokens) - len(old_tokens) + 1):
            if all(
                (tokens[idx + j].casefold() == old_tokens[j].casefold())
                or (len(old_stems[j]) >= 3 and token_stems[idx + j] == old_stems[j])
                for j in range(len(old_tokens))
            ):
                return True
        return False
    want = _edit_stem(old)
    if len(want) < 3:
        return False
    return any(_edit_stem(word) == want for word in tokens)


def _swap_text(value: str, old: str, new: str) -> str:
    import re

    exact = re.compile(
        r"(?<![0-9A-Za-zА-Яа-яЁё])" + re.escape(old) + r"(?![0-9A-Za-zА-Яа-яЁё])",
        re.IGNORECASE,
    )
    match = exact.search(value)
    if match:
        return value[: match.start()] + new + value[match.end() :]
    want = _edit_stem(old)
    if len(want) < 3:
        return value
    for found in re.finditer(r"[0-9A-Za-zА-Яа-яЁё-]+", value):
        if _edit_stem(found.group(0)) == want:
            return value[: found.start()] + new + value[found.end() :]
    return value


def _replace_cell(out_dir: Path, slot: int, old: str, new: str) -> str:
    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, таблицу править негде."
    try:
        tex = texs[0].read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    tables = _tables(tex)
    if not tables:
        return "В отчёте нет таблицы."

    def hits(table: dict[str, Any]) -> bool:
        cells = list(table.get("headers") or [])
        for row in table.get("rows") or []:
            cells.extend(row)
        return any(_word_hit(str(cell), old) for cell in cells)

    if slot:
        if slot > len(tables):
            return f"Таблицы {slot} нет. Сейчас их {len(tables)}."
        chosen = [slot]
    else:
        chosen = [index for index, table in enumerate(tables, start=1) if hits(table)]
        if not chosen:
            return f"В таблицах нет «{old}»."
        if len(chosen) > 1:
            nums = ", ".join(str(index) for index in chosen)
            return f"«{old}» есть в таблицах {nums}. Напиши номер, например «во второй таблице»."
    index = chosen[0]
    table = tables[index - 1]
    headers = [_swap_text(str(cell), old, new) for cell in table.get("headers") or []]
    rows = [
        [_swap_text(str(cell), old, new) for cell in row]
        for row in (table.get("rows") or [])
    ]
    from case3.table_edit import TableEditError, edit_table_in_run

    try:
        edit_table_in_run(
            out_dir,
            index,
            caption=str(table.get("caption") or ""),
            headers=headers,
            rows=rows,
            formats={"pdf", "docx"},
        )
    except TableEditError as exc:
        return str(exc)
    return f"В таблице {index} «{old}» теперь «{new}». PDF и DOCX тоже."


def _source_text_for_facts(out_dir: Path) -> str:
    for name in ("source.md", "source.txt", "input.md", "ocr.md"):
        path = out_dir / name
        if path.is_file():
            try:
                return path.read_text(encoding="utf-8")
            except OSError:
                continue
    return ""


def _replace_number(out_dir: Path, section: str, old: str, new: str, user_text: str) -> str:
    """Swap one number in section prose. New value must pass fact_ground (Source ∪ utterance)."""
    import re

    from case3.chat_turn import number_norms
    from case3.fact_ground import allowed_fact_norms
    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import capture_before_edit
    from case3.tex_preview import find_heading_spans

    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, число менять негде."
    tex_path = texs[0]
    try:
        tex = tex_path.read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    titles = _heading_titles(tex)
    hit = _first_heading_hit(titles, section)
    if hit is None:
        return f"Раздела «{section}» в отчёте нет."
    name = titles[hit]
    headings = find_heading_spans(tex)
    start = headings[hit][1]
    end = headings[hit + 1][0] if hit + 1 < len(headings) else len(tex)
    body = tex[start:end]
    pattern = re.compile(
        r"(?<![0-9A-Za-z])" + re.escape(old) + r"(?![0-9A-Za-z])",
    )
    if not pattern.search(body):
        return f"В «{name}» нет числа {old}."
    source = _source_text_for_facts(out_dir)
    allowed = allowed_fact_norms(source, user_text or f"{old} {new}")
    new_norms = number_norms(new)
    if new_norms and not (new_norms & allowed):
        return (
            f"Число {new} не из Source и не из этой реплики — не подставляю. "
            "Напиши число из документа или из сообщения."
        )
    new_body = pattern.sub(new, body, count=1)
    patched = tex[:start] + new_body + tex[end:]
    try:
        capture_before_edit(out_dir, kind="replace_number", target=name)
    except Exception as exc:  # noqa: BLE001
        return str(exc)
    tex_path.write_text(patched, encoding="utf-8")
    try:
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except Exception as exc:  # noqa: BLE001
        tex_path.write_text(tex, encoding="utf-8")
        return f"Число не сменил: {exc}"
    return f"В «{name}» {old} → {new}. PDF и DOCX тоже."


def _delete_table(out_dir: Path, slot: int) -> str:
    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import capture_before_edit
    from case3.table_edit import find_table_spans

    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, таблицу убрать некуда."
    tex_path = texs[0]
    try:
        tex = tex_path.read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    spans = find_table_spans(tex)
    if not spans:
        return "В отчёте нет таблицы."
    if slot < 0:
        index = len(spans)
    elif slot == 0:
        if len(spans) == 1:
            index = 1
        else:
            return (
                f"Таблиц {len(spans)}. Напиши номер, например «убери таблицу 2», "
                "или «убери последнюю таблицу»."
            )
    else:
        index = slot
    if index > len(spans):
        return f"Таблицы {index} нет. Сейчас их {len(spans)}."
    start, end = spans[index - 1]
    patched = tex[:start].rstrip() + "\n\n" + tex[end:].lstrip()
    try:
        capture_before_edit(out_dir, kind="delete_table", target=str(index))
    except Exception as exc:  # noqa: BLE001
        return str(exc)
    tex_path.write_text(patched, encoding="utf-8")
    try:
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except Exception as exc:  # noqa: BLE001
        tex_path.write_text(tex, encoding="utf-8")
        return f"Таблицу не убрал: {exc}"
    return f"Убрал таблицу {index}. PDF и DOCX тоже."


def _collapse_duplicate_headings(tex: str, name: str) -> tuple[str, int]:
    """Fold later duplicate sections into the first. Returns (tex, removed_count)."""
    from case3.tex_preview import find_heading_spans

    headings = find_heading_spans(tex)
    titles = _heading_titles(tex)
    hits = [i for i, title in enumerate(titles) if _titles_match(name, title)]
    if len(hits) < 2:
        return tex, 0
    drop = set(hits[1:])
    first = hits[0]
    extras: list[str] = []
    for hi in hits[1:]:
        body_start = headings[hi][1]
        body_end = headings[hi + 1][0] if hi + 1 < len(headings) else len(tex)
        chunk = tex[body_start:body_end].strip()
        if chunk:
            extras.append(chunk)
    out: list[str] = []
    cursor = 0
    for i, (start, _cmd_end) in enumerate(headings):
        body_end = headings[i + 1][0] if i + 1 < len(headings) else len(tex)
        out.append(tex[cursor:start])
        if i in drop:
            cursor = body_end
            continue
        if i == first and extras:
            out.append(tex[start:body_end].rstrip())
            out.append("\n\n" + "\n\n".join(extras) + "\n")
        else:
            out.append(tex[start:body_end])
        cursor = body_end
    out.append(tex[cursor:])
    return "".join(out), len(hits) - 1


def _table_choice(tables: list[dict[str, Any]], slot: int) -> tuple[int, str]:
    if not tables:
        return 0, "В отчёте нет таблицы."
    if slot:
        if slot > len(tables):
            return 0, f"Таблицы {slot} нет. Сейчас их {len(tables)}."
        return slot, ""
    if len(tables) == 1:
        return 1, ""
    return 0, f"Таблиц {len(tables)}. Напиши номер, например «во второй таблице»."


def _write_table(out_dir: Path, index: int, table: dict[str, Any], rows: list[list[str]], verb: str) -> str:
    from case3.table_edit import TableEditError, edit_table_in_run

    headers = [str(cell) for cell in (table.get("headers") or [])]
    try:
        edit_table_in_run(
            out_dir,
            index,
            caption=str(table.get("caption") or ""),
            headers=headers,
            rows=rows,
            formats={"pdf", "docx"},
        )
    except TableEditError as exc:
        return str(exc)
    return verb


def _add_table_row(out_dir: Path, slot: int, items: tuple[str, ...]) -> str:
    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, таблицу править негде."
    try:
        tex = texs[0].read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    tables = _tables(tex)
    index, problem = _table_choice(tables, slot)
    if problem:
        return problem
    table = tables[index - 1]
    headers = [str(cell) for cell in (table.get("headers") or [])]
    cells = [str(cell).strip() for cell in items]
    if len(cells) != len(headers):
        return (
            f"В строке нужно {len(headers)} ячеек, как в шапке. "
            "Раздели их точкой с запятой."
        )
    rows = [list(row) for row in (table.get("rows") or [])]
    rows.append(cells)
    shown = "; ".join(cells)
    return _write_table(
        out_dir,
        index,
        table,
        rows,
        f"Добавил в таблицу {index} строку: {shown}. PDF и DOCX тоже.",
    )


def _delete_table_row(out_dir: Path, slot: int, label: str) -> str:
    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, таблицу править негде."
    try:
        tex = texs[0].read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    tables = _tables(tex)
    if not tables:
        return "В отчёте нет таблицы."

    def matching(table: dict[str, Any]) -> list[int]:
        found = []
        for row_index, row in enumerate(table.get("rows") or []):
            if any(_word_hit(str(cell), label) for cell in row):
                found.append(row_index)
        return found

    if slot:
        index, problem = _table_choice(tables, slot)
        if problem:
            return problem
        hits = {index: matching(tables[index - 1])}
    else:
        hits = {
            index: matching(table)
            for index, table in enumerate(tables, start=1)
            if matching(table)
        }
    if not hits or not any(hits.values()):
        return f"В таблицах нет строки «{label}»."
    if len(hits) > 1:
        nums = ", ".join(str(index) for index in hits)
        return f"«{label}» есть в таблицах {nums}. Напиши номер, например «во второй таблице»."
    index = next(iter(hits))
    row_hits = hits[index]
    if len(row_hits) > 1:
        return f"«{label}» встречается в {len(row_hits)} строках. Напиши точнее."
    table = tables[index - 1]
    rows = [list(row) for row in (table.get("rows") or [])]
    rows.pop(row_hits[0])
    return _write_table(
        out_dir,
        index,
        table,
        rows,
        f"Убрал из таблицы {index} строку «{label}». PDF и DOCX тоже.",
    )


def _list_items(tex: str) -> list[list[str]]:
    import re

    from case3.tex_preview import find_list_spans

    lists: list[list[str]] = []
    for start, end in find_list_spans(tex):
        items = [
            item.strip()
            for item in re.findall(r"\\item\s+(.+)", tex[start:end])
            if item.strip()
        ]
        lists.append(items)
    return lists


def _write_list(out_dir: Path, index: int, items: list[str], *, verb: str) -> str:
    from case3.list_edit import ListEditError, edit_list_in_run

    try:
        edit_list_in_run(out_dir, index, items=items, formats={"pdf", "docx"})
    except ListEditError as exc:
        return str(exc)
    return verb


def _replace_item(out_dir: Path, slot: int, old: str, new: str) -> str:
    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, список править негде."
    try:
        tex = texs[0].read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    lists = _list_items(tex)
    if not lists:
        return "В отчёте нет списка."
    if slot:
        if slot > len(lists):
            return f"Списка {slot} нет. Сейчас их {len(lists)}."
        chosen = [slot]
    else:
        chosen = [
            index
            for index, items in enumerate(lists, start=1)
            if any(_word_hit(item, old) for item in items)
        ]
        if not chosen:
            return f"В списках нет «{old}»."
        if len(chosen) > 1:
            nums = ", ".join(str(index) for index in chosen)
            return f"«{old}» есть в списках {nums}. Напиши номер."
    index = chosen[0]
    items = [_swap_text(item, old, new) for item in lists[index - 1]]
    return _write_list(
        out_dir,
        index,
        items,
        verb=f"В списке {index} «{old}» теперь «{new}». PDF и DOCX тоже.",
    )


def _delete_item(out_dir: Path, slot: int, old: str) -> str:
    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, список править негде."
    try:
        tex = texs[0].read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    lists = _list_items(tex)
    if not lists:
        return "В отчёте нет списка."
    if slot:
        if slot > len(lists):
            return f"Списка {slot} нет. Сейчас их {len(lists)}."
        chosen = [slot]
    else:
        chosen = [
            index
            for index, items in enumerate(lists, start=1)
            if any(_word_hit(item, old) for item in items)
        ]
        if not chosen:
            return f"В списках нет «{old}»."
        if len(chosen) > 1:
            nums = ", ".join(str(index) for index in chosen)
            return f"«{old}» есть в списках {nums}. Напиши номер."
    index = chosen[0]
    kept = [item for item in lists[index - 1] if not _word_hit(item, old)]
    if len(kept) == len(lists[index - 1]):
        return f"В списке {index} нет «{old}»."
    if not kept:
        return f"«{old}» — единственный пункт списка {index}. Оставил список как есть."
    return _write_list(
        out_dir,
        index,
        kept,
        verb=f"Убрал «{old}» из списка {index}. PDF и DOCX тоже.",
    )


def _add_paragraph(out_dir: Path, section: str, text: str) -> str:
    from case3.paragraph_edit import ParagraphEditError, insert_paragraph_in_run

    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, абзац добавить некуда."
    try:
        tex = texs[0].read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    under = _paragraphs_under(tex, section)
    if under is None:
        return f"Раздела «{section}» нет."
    try:
        if under:
            insert_paragraph_in_run(
                out_dir,
                text=text,
                after_paragraph_index=under[-1],
                formats={"pdf", "docx"},
            )
        else:
            titles = _heading_titles(tex)
            hits = [
                i
                for i, title in enumerate(titles, start=1)
                if _titles_match(section, title)
            ]
            insert_paragraph_in_run(
                out_dir,
                text=text,
                after_heading_index=hits[0] if hits else None,
                formats={"pdf", "docx"},
            )
    except ParagraphEditError as exc:
        return str(exc)
    return f"Добавил абзац в «{section}»."


def _add_section(out_dir: Path, name: str, text: str) -> str:
    from case3.paragraph_edit import ParagraphEditError, serialize_paragraph_tex
    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import capture_before_edit
    from case3.tex_safe import escape_tex_text

    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, раздел добавить некуда."
    tex_path = texs[0]
    try:
        tex = tex_path.read_text(encoding="utf-8")
        body = serialize_paragraph_tex(text)
    except (OSError, ParagraphEditError) as exc:
        return str(exc)
    # Collapse duplicate headings first, then append a paragraph instead of a twin section.
    collapsed, removed = _collapse_duplicate_headings(tex, name)
    if removed:
        tex = collapsed
        tex_path.write_text(tex, encoding="utf-8")
    existing = _matched_title(_heading_titles(tex), name)
    if existing:
        say = _add_paragraph(out_dir, existing, text)
        if say.startswith("Добавил абзац"):
            if removed:
                return (
                    f"Слил {removed + 1} раздела «{existing}» в один и добавил абзац."
                )
            return f"Раздел «{existing}» уже был — добавил абзац."
        return say
    block = "\\section{" + escape_tex_text(name) + "}\n\n" + body + "\n"
    if r"\end{document}" in tex:
        at = tex.rfind(r"\end{document}")
        patched = tex[:at].rstrip() + "\n\n" + block + "\n" + tex[at:]
    else:
        patched = tex.rstrip() + "\n\n" + block
    try:
        capture_before_edit(out_dir, kind="section_insert", target=name)
    except Exception as exc:  # noqa: BLE001
        return str(exc)
    tex_path.write_text(patched, encoding="utf-8")
    try:
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except Exception as exc:  # noqa: BLE001
        tex_path.write_text(tex, encoding="utf-8")
        return f"Раздел не добавил: {exc}"
    return f"Добавил раздел «{name}»."


def _caption(out_dir: Path, figure_id: str, caption: str) -> str:
    import re

    from case3.figure_edit import patch_figure_caption_in_tex
    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import capture_before_edit

    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, подпись ставить некуда."
    tex_path = texs[0]
    try:
        tex = tex_path.read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    fid = (figure_id or "").strip()
    if not fid:
        ids = re.findall(r"\\label\{(?:fig|chart|dia):([^}]+)\}", tex)
        if len(ids) != 1:
            shown = ", ".join(ids[:6]) or "рисунков не вижу"
            return f"Какой рисунок? Сейчас: {shown}."
        fid = ids[0]
    patched = patch_figure_caption_in_tex(tex, fid, caption)
    if patched == tex:
        return f"Рисунка {fid} в отчёте нет."
    try:
        capture_before_edit(out_dir, kind="caption", target=fid)
    except Exception as exc:  # noqa: BLE001
        return str(exc)
    tex_path.write_text(patched, encoding="utf-8")
    try:
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except Exception as exc:  # noqa: BLE001
        tex_path.write_text(tex, encoding="utf-8")
        return f"Подпись не сменил: {exc}"
    return f"Подпись обновлена: {caption}."


def _rewrite_all(out_dir: Path, text: str, act: Any) -> str:
    from case3.chat_turn import draft_section
    from case3.paragraph_edit import ParagraphEditError, patch_paragraph_in_tex
    from case3.render import RenderError
    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import UndoError, capture_before_edit, clear_undo

    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, сокращать нечего."
    brief = str(getattr(act, "brief", "") or "tighter")
    source = _source_text(out_dir)
    tex_path = texs[0]
    try:
        original = tex_path.read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    changed: list[str] = []
    skipped: list[str] = []
    edits: list[tuple[int, str]] = []
    for name in _heading_titles(original):
        under = _paragraphs_under(original, name)
        if not under:
            skipped.append(name)
            continue
        wrote = False
        for index in under:
            current = _paragraph_text(original, index)
            body = draft_section(
                section=name,
                current=current,
                source=source,
                brief=brief,
                user_text=text,
            )
            if not body:
                continue
            edits.append((index, body))
            wrote = True
        if wrote:
            changed.append(name)
        else:
            skipped.append(name)
    if not edits:
        return "Не стал сокращать разделы. Новых чисел не добавил."
    try:
        capture_before_edit(out_dir, kind="paragraph", target="report")
    except UndoError as exc:
        return str(exc)
    tex = original
    try:
        for index, body in sorted(edits, key=lambda item: item[0], reverse=True):
            tex = patch_paragraph_in_tex(tex, index, body)
        tex_path.write_text(tex, encoding="utf-8")
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except (ParagraphEditError, RenderError, OSError) as exc:
        tex_path.write_text(original, encoding="utf-8")
        try:
            clear_undo(out_dir)
        except OSError:
            pass
        return f"Не стал сокращать разделы: {exc}"
    say = "Сократил разделы: " + ", ".join(changed) + "."
    if skipped:
        say += " Без изменений: " + ", ".join(skipped) + "."
    return say


def _restyle_structure(run_id: str, out_dir: Path, structure_id: str) -> str:
    from case3.api_slides import _kick_slides_thread, try_claim_slides_start
    from case3.chat_act import STRUCTURE_SAY

    logs = out_dir.parent.parent / "logs" / run_id
    claimed, _meta = try_claim_slides_start(
        run_id,
        out_dir=out_dir,
        logs_dir=logs if logs.is_dir() else None,
        structure_id=structure_id,
        kick_source="chat",
    )
    label = STRUCTURE_SAY.get(structure_id, structure_id)
    if not claimed:
        return f"Презентация уже собирается. Структуру {label} применю, когда она освободится."
    _kick_slides_thread(run_id)
    return f"Собираю презентацию для {label}. Текст возьму из документов."


def _add_item(out_dir: Path, slot: int, item: str) -> str:
    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, список править негде."
    try:
        tex = texs[0].read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    lists = _list_items(tex)
    if not lists:
        return "В отчёте нет списка."
    if slot:
        if slot > len(lists):
            return f"Списка {slot} нет. Сейчас их {len(lists)}."
        index = slot
    elif len(lists) == 1:
        index = 1
    else:
        return f"Списков {len(lists)}. Напиши номер, например «добавь во второй список пункт …»."
    items = [*lists[index - 1], item]
    return _write_list(
        out_dir,
        index,
        items,
        verb=f"Добавил в список {index} пункт «{item}». PDF и DOCX тоже.",
    )


def _photo_pngs(figs: Path) -> list[Path]:
    """Uploaded and generated photos. Charts and diagrams stay out."""
    if not figs.is_dir():
        return []
    found: list[Path] = []
    for pattern in ("usr_*.png", "fig_*.png"):
        found.extend(
            path
            for path in figs.glob(pattern)
            if path.is_file() and not path.name.startswith("_hist_")
        )
    return sorted(found, key=lambda path: path.name)


def _photo_preview(run_id: str, out_dir: Path, figure_id: str) -> list[dict[str, str]]:
    fid, _err = _choose_photo(out_dir, figure_id)
    if not fid:
        return []
    png = out_dir / "figures" / f"{fid}.png"
    if not png.is_file():
        return []
    try:
        stamp = int(png.stat().st_mtime)
    except OSError:
        stamp = 0
    url = f"/api/runs/{run_id}/figures/{png.name}"
    if stamp:
        url += f"?v={stamp}"
    return [{"id": fid, "kind": "figure", "url": url}]


def _choose_photo(out_dir: Path, figure_id: str) -> tuple[str, str]:
    pngs = _photo_pngs(out_dir / "figures")
    fid = (figure_id or "").strip()
    if fid:
        dest = out_dir / "figures" / f"{fid}.png"
        if dest.is_file():
            return fid, ""
        shown = ", ".join(path.stem for path in pngs[:6]) or "фото не вижу"
        return "", f"Фото {fid} нет. Сейчас: {shown}."
    if len(pngs) == 1:
        return pngs[0].stem, ""
    if not pngs:
        return "", "В этом чате нет фото."
    shown = ", ".join(path.stem for path in pngs[:6])
    return "", f"Какое фото менять? Сейчас: {shown}."


def _edit_photo(out_dir: Path, figure_id: str, instruction: str) -> str:
    from case3.figure_edit import FigureEditError, edit_figure_in_run

    fid, missing = _choose_photo(out_dir, figure_id)
    if not fid:
        return missing
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    try:
        edit_figure_in_run(
            out_dir,
            fid,
            mode="edit",
            prompt=instruction,
            formats=formats,
        )
    except FigureEditError as exc:
        return str(exc)
    note = " Исходный снимок остаётся основой."
    if any(out_dir.glob("*.tex")):
        note += " PDF и DOCX тоже."
    elif (out_dir / "slides" / "deck.json").is_file():
        note += " Слайды тоже."
    return f"Меняю фото.{note}"


def _charts_in_document(out_dir: Path) -> list[tuple[str, str]]:
    """Chart ids in reading order, with the caption the user can name."""
    captions: dict[str, str] = {}
    path = out_dir / "figures.json"
    if path.is_file():
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            payload = {}
        charts = payload.get("charts") if isinstance(payload, dict) else None
        if isinstance(charts, list):
            for chart in charts:
                if not isinstance(chart, dict):
                    continue
                cid = str(chart.get("id") or "").strip()
                if cid:
                    captions[cid] = str(chart.get("caption") or cid)
    known = _chart_ids(out_dir)
    tex = ""
    texs = sorted(out_dir.glob("*.tex"))
    if texs:
        try:
            tex = texs[0].read_text(encoding="utf-8")
        except OSError:
            tex = ""
    ordered: list[str] = []
    for match in re.finditer(r"cht_[A-Za-z0-9_]+", tex):
        cid = match.group(0)
        if cid not in ordered:
            ordered.append(cid)
    for cid in known:
        if cid not in ordered:
            ordered.append(cid)
    return [(cid, captions.get(cid, cid)) for cid in ordered]


def _strip_chart(tex: str, chart_id: str) -> str:
    def drop_figure(match: re.Match[str]) -> str:
        return "" if chart_id in match.group(0) else match.group(0)

    patched = re.sub(r"\\begin\{figure\}.*?\\end\{figure\}", drop_figure, tex, flags=re.S)
    patched = re.sub(
        rf"(?m)^[ \t]*%CASE3_CHART:{re.escape(chart_id)}%[^\n]*\n?",
        "",
        patched,
    )
    return re.sub(r"\n{3,}", "\n\n", patched)


def _drop_chart_record(out_dir: Path, chart_id: str) -> None:
    path = out_dir / "figures.json"
    if path.is_file():
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            payload = None
        if isinstance(payload, dict) and isinstance(payload.get("charts"), list):
            payload["charts"] = [
                chart
                for chart in payload["charts"]
                if not (isinstance(chart, dict) and str(chart.get("id") or "") == chart_id)
            ]
            path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    meta_path = out_dir / "meta.json"
    meta = _read(out_dir)
    planned = meta.get("charts_planned")
    if isinstance(planned, list):
        meta["charts_planned"] = [item for item in planned if str(item) != chart_id]
        meta_path.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")


def _delete_chart(out_dir: Path, index: int, hint: str) -> str:
    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import capture_before_edit

    charts = _charts_in_document(out_dir)
    if not charts:
        return "Графиков в этом отчёте нет."
    chosen: tuple[str, str] | None = None
    if index:
        if index > len(charts):
            return f"Графика {index} нет. Сейчас их {len(charts)}."
        chosen = charts[index - 1]
    elif hint:
        hits = [item for item in charts if _titles_match(hint, item[1])]
        if len(hits) != 1:
            shown = ", ".join(cap for _cid, cap in charts[:6])
            return f"Не вижу один график «{hint}». Сейчас: {shown}."
        chosen = hits[0]
    elif len(charts) == 1:
        chosen = charts[0]
    else:
        shown = ", ".join(f"{n}. {cap}" for n, (_cid, cap) in enumerate(charts[:6], start=1))
        return f"Какой график убрать? Сейчас: {shown}."
    cid, cap = chosen
    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, график убрать некуда."
    tex_path = texs[0]
    try:
        tex = tex_path.read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    patched = _strip_chart(tex, cid)
    if patched == tex:
        return f"График «{cap}» в тексте отчёта не нашёл."
    figures_path = out_dir / "figures.json"
    figures_raw = figures_path.read_text(encoding="utf-8") if figures_path.is_file() else ""
    meta_path = out_dir / "meta.json"
    meta_raw = meta_path.read_text(encoding="utf-8") if meta_path.is_file() else ""
    try:
        capture_before_edit(out_dir, kind="chart_delete", target=cid)
    except Exception as exc:  # noqa: BLE001
        return str(exc)
    tex_path.write_text(patched, encoding="utf-8")
    _drop_chart_record(out_dir, cid)
    try:
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except Exception:  # noqa: BLE001
        tex_path.write_text(tex, encoding="utf-8")
        if figures_raw:
            figures_path.write_text(figures_raw, encoding="utf-8")
        if meta_raw:
            meta_path.write_text(meta_raw, encoding="utf-8")
        return "График не убрал: сборка PDF не прошла. Текст остался как был."
    return f"Убрал график «{cap}»."


def _paragraph_index_to_delete(
    tex: str, ordinal: int, section: str, hint: str
) -> int | str:
    from case3.tex_preview import find_paragraph_spans

    spans = find_paragraph_spans(tex)
    if section:
        under = _paragraphs_under(tex, section)
        if under is None:
            titles = _heading_titles(tex)
            shown = ", ".join(titles[:8]) if titles else "разделов не вижу"
            return f"Раздела «{section}» нет. Есть: {shown}."
        pool = under
    else:
        pool = list(range(1, len(spans) + 1))
    if hint:
        hits = [
            index
            for index in pool
            if _word_hit(_paragraph_text(tex, index), hint)
            or hint.casefold() in _paragraph_text(tex, index).casefold()
        ]
        if len(hits) != 1:
            return f"Не вижу один абзац «{hint}»."
        return hits[0]
    if ordinal:
        if ordinal > len(pool):
            return f"В этом месте абзацев: {len(pool)}."
        return pool[ordinal - 1]
    if len(pool) == 1:
        return pool[0]
    return "Какой абзац убрать? Напиши «удали второй абзац введения»."


def _delete_paragraph(out_dir: Path, act: Any) -> str:
    from case3.paragraph_edit import ParagraphEditError, patch_paragraph_in_tex
    from case3.render import RenderError
    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import UndoError, capture_before_edit, clear_undo

    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, абзац убрать некуда."
    tex_path = texs[0]
    try:
        tex = tex_path.read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    found = _paragraph_index_to_delete(
        tex,
        int(getattr(act, "slot", 0) or 0),
        str(getattr(act, "section", "") or ""),
        str(getattr(act, "title", "") or ""),
    )
    if isinstance(found, str):
        return found
    section = str(getattr(act, "section", "") or "")
    try:
        capture_before_edit(out_dir, kind="paragraph_delete", target=section or str(found))
    except UndoError as exc:
        return str(exc)
    try:
        patched = patch_paragraph_in_tex(tex, found, "", allow_delete=True)
        tex_path.write_text(patched, encoding="utf-8")
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except (ParagraphEditError, RenderError, OSError) as exc:
        tex_path.write_text(tex, encoding="utf-8")
        try:
            clear_undo(out_dir)
        except OSError:
            pass
        return f"Абзац не убрал: {exc}"
    place = f" «{section}»" if section else ""
    return f"Убрал абзац{place}."


def _delete_section(out_dir: Path, name: str) -> str:
    import re

    from case3.run_rebuild import rebuild_run_docs
    from case3.run_undo import capture_before_edit
    from case3.tex_preview import find_heading_spans

    texs = sorted(out_dir.glob("*.tex"))
    if not texs:
        return "В этом чате нет текста отчёта, раздел убрать некуда."
    tex_path = texs[0]
    try:
        tex = tex_path.read_text(encoding="utf-8")
    except OSError:
        return "Не смог прочитать отчёт."
    titles = _heading_titles(tex)
    headings = find_heading_spans(tex)
    levels = []
    for start, end in headings:
        chunk = tex[start:end]
        levels.append(2 if chunk.startswith("\\subsection") else 1)
    if len(headings) != len(titles):
        shown = ", ".join(titles[:8]) if titles else "разделов не вижу"
        return f"Раздела «{name}» нет одного. Есть: {shown}."
    index = _first_heading_hit(titles, name)
    if index is None:
        shown = ", ".join(titles[:8]) if titles else "разделов не вижу"
        return f"Раздела «{name}» нет. Есть: {shown}."
    start = headings[index][0]
    level = levels[index]
    end = len(tex)
    for later in range(index + 1, len(headings)):
        if levels[later] <= level:
            end = headings[later][0]
            break
    end_doc = tex.find(r"\end{document}", start)
    if end_doc != -1 and end > end_doc:
        end = end_doc
    patched = tex[:start] + tex[end:]
    patched = re.sub(r"\n{3,}", "\n\n", patched)
    try:
        capture_before_edit(out_dir, kind="section_delete", target=titles[index])
    except Exception as exc:  # noqa: BLE001
        return str(exc)
    tex_path.write_text(patched, encoding="utf-8")
    try:
        rebuild_run_docs(out_dir, formats={"pdf", "docx"})
    except Exception as exc:  # noqa: BLE001
        tex_path.write_text(tex, encoding="utf-8")
        msg = str(exc)
        if "No pages of output" in msg:
            return "Это последний раздел. Без него отчёт не соберётся. Текст остался как был."
        return "Раздел не убрал: сборка PDF не прошла. Текст остался как был."
    return f"Убрал раздел «{titles[index]}»."


_CHART_PALETTES = frozenset({"editorial", "ocean", "sunset", "mono", "atelier"})


def _diagram_palette(meta: dict) -> str:
    for key in ("chart_palette", "image_style_pack"):
        val = str(meta.get(key) or "").strip().lower()
        if val in _CHART_PALETTES:
            return val
    return "atelier"


def _refine_diagram(out_dir: Path, instruction: str) -> str:
    from case3.diagram_edit import DiagramEditError, refine_diagram_in_run
    from case3.llm_client import LLMClient, LLMConfig, LLMConfigError
    from case3.run_store import load_diagrams_from_out

    diagrams = load_diagrams_from_out(out_dir)
    if not diagrams:
        return "Схемы в этом материале нет."
    if len(diagrams) == 1:
        picked = diagrams[0]
    else:
        folded = instruction.casefold()
        hits = [
            item
            for item in diagrams
            if str(item.get("title") or "").casefold() and str(item.get("title")).casefold() in folded
        ]
        if len(hits) != 1:
            names = ", ".join(str(item.get("title") or item.get("id")) for item in diagrams[:6])
            return f"Какую схему менять? Сейчас: {names}."
        picked = hits[0]
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    try:
        client = LLMClient(LLMConfig.from_env())
    except LLMConfigError as exc:
        return str(exc)
    try:
        refine_diagram_in_run(
            out_dir,
            str(picked.get("id") or ""),
            instruction=instruction,
            client=client,
            palette=_diagram_palette(_read(out_dir)),
            formats=formats,
        )
    except DiagramEditError as exc:
        return str(exc)
    label = str(picked.get("title") or picked.get("id") or "схема")
    return f"Меняю схему «{label}». Новых чисел не добавлю."


def _slide_bullets(run_id: str, out_dir: Path, index: int, items: tuple[str, ...]) -> str:
    from fastapi import HTTPException

    from case3.api_slides import _enqueue_deck_rebuild, _load_deck_for_patch
    from case3.slides_ir import DeckIrError
    from case3.slides_patch import apply_deck_text_patch

    try:
        base, ir_path = _load_deck_for_patch(run_id, out_dir)
    except HTTPException as exc:
        return str(exc.detail)
    slides = base.get("slides") if isinstance(base, dict) else None
    if not isinstance(slides, list) or not slides:
        return "В этой презентации нет слайдов."
    if index < 1 or index > len(slides):
        return f"Слайда {index} нет. Сейчас их {len(slides)}."
    slide_id = str((slides[index - 1] or {}).get("id") or "")
    try:
        patched = apply_deck_text_patch(
            base,
            {"slides": [{"id": slide_id, "bullets": list(items)}]},
        )
    except DeckIrError as exc:
        return str(exc)
    _enqueue_deck_rebuild(
        run_id,
        out_dir,
        ir_path,
        patched,
        undo_kind="slides_patch",
        undo_target=slide_id or "*",
    )
    shown = "; ".join(items)
    return f"Ставлю на слайд {index} пункты: {shown}."


def _fade_charts(
    out_dir: Path,
    text: str,
    *,
    chart_at: int = 0,
    slide: int = 0,
    all_charts: bool = False,
) -> str:
    from case3.chart_edit import ChartEditError, fade_charts_in_run

    all_of_them = all_charts or _wants_all_charts(text)
    targets = _resolve_edit_chart_ids(
        out_dir,
        text=text,
        chart_at=chart_at,
        slide=slide,
        all_charts=all_of_them,
    )
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    try:
        fade_charts_in_run(
            out_dir,
            all_charts=all_of_them and not (chart_at or slide),
            chart_ids=None if all_of_them and not (chart_at or slide) else targets,
            formats=formats,
        )
    except ChartEditError as exc:
        return _friendly_chart_edit_error(exc)
    note = " PDF и DOCX тоже." if formats else ""
    return f"Делаю заливку прозрачнее. Числа и тип те же.{note}"


def _recolor_hue(
    out_dir: Path,
    hue: str,
    chart_type: str = "",
    text: str = "",
    *,
    chart_at: int = 0,
    slide: int = 0,
    all_charts: bool = False,
) -> str:
    from case3.chart_edit import ChartEditError, paint_hue_charts_in_run
    from case3.chart_style import HUE_SAY

    label = HUE_SAY.get(hue, hue)
    all_of_them = all_charts or _wants_all_charts(text)
    targets = _resolve_edit_chart_ids(
        out_dir,
        text=text,
        chart_at=chart_at,
        slide=slide,
        all_charts=all_of_them,
    )
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    try:
        paint_hue_charts_in_run(
            out_dir,
            hue,
            chart_type=chart_type,
            formats=formats,
            all_charts=all_of_them and not (chart_at or slide),
            chart_ids=None if all_of_them and not (chart_at or slide) else targets,
        )
    except ChartEditError as exc:
        return _friendly_chart_edit_error(exc)
    if formats:
        return f"Перекрасил график в {label}. Числа те же. PDF и DOCX тоже."
    return f"Перекрасил график в {label}. Числа те же."


def _recolor_series(
    out_dir: Path,
    mapping: dict[str, str],
    chart_type: str = "",
    text: str = "",
) -> str:
    from case3.chart_edit import ChartEditError, paint_series_hues_charts_in_run
    from case3.chart_style import HUE_SAY

    all_of_them = bool(re.search(r"графики|все\s+график", text or "", re.IGNORECASE))
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    try:
        paint_series_hues_charts_in_run(
            out_dir,
            mapping,
            chart_type=chart_type,
            formats=formats,
            all_charts=all_of_them,
        )
    except ChartEditError as exc:
        return _friendly_chart_edit_error(exc)
    bits = [f"«{name}» в {HUE_SAY.get(hue, hue)}" for name, hue in mapping.items()]
    note = " PDF и DOCX тоже." if formats else ""
    return "Перекрасил " + ", ".join(bits) + f". Числа те же.{note}"


def _recolor_category(
    out_dir: Path,
    mapping: dict[str, str],
    chart_type: str = "",
    text: str = "",
) -> str:
    from case3.chart_edit import ChartEditError, paint_category_hues_charts_in_run
    from case3.chart_style import HUE_SAY

    all_of_them = bool(re.search(r"графики|все\s+график", text or "", re.IGNORECASE))
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    try:
        paint_category_hues_charts_in_run(
            out_dir,
            mapping,
            chart_type=chart_type,
            formats=formats,
            all_charts=all_of_them,
        )
    except ChartEditError as exc:
        return _friendly_chart_edit_error(exc)
    bits = [f"«{name}» в {HUE_SAY.get(hue, hue)}" for name, hue in mapping.items()]
    note = " PDF и DOCX тоже." if formats else ""
    return "Перекрасил " + ", ".join(bits) + f". Остальные столбцы как были.{note}"


def _recolor_charts(out_dir: Path, palette: str) -> str:
    from case3.chart_edit import ChartEditError, recolor_all_charts_in_run
    from case3.chat_act import PALETTE_LABELS

    label = PALETTE_LABELS.get(palette, palette)
    formats = {"pdf", "docx"} if any(out_dir.glob("*.tex")) else set()
    try:
        recolor_all_charts_in_run(out_dir, palette, formats=formats)
    except ChartEditError as exc:
        return _friendly_chart_edit_error(exc)
    if formats:
        return f"Перекрасил графики в {label}. PDF и DOCX тоже."
    return f"Перекрасил графики в {label}."
