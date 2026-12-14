/** Top chrome header (mode switch, undo/redo, slide counter) for PresentationPane. */

import type { Dispatch, SetStateAction } from "react";
import type { EditHistoryDesc } from "../../domain/reportEditMode";
import { redoChord, undoChord } from "../../domain/undoChord";
import { IconRedo, IconUndo } from "../../shared/icons";

type Props = {
  editing: boolean;
  view: "grid" | "slide";
  slideTitle: string;
  slidePngCount: number;
  live: boolean;
  showEditChrome: boolean;
  saving: boolean;
  editHistory?: EditHistoryDesc | null;
  n: number;
  safeIdx: number;
  setView: Dispatch<SetStateAction<"grid" | "slide">>;
  setEditing: (on: boolean) => void;
  setFull: Dispatch<SetStateAction<boolean>>;
  go: (delta: number) => void;
  leaveEdit: () => Promise<void>;
  stopEditing: () => Promise<void>;
  historyUndo: () => Promise<void>;
  historyRedo: () => Promise<void>;
};

export function PresentationHeader({
  editing,
  view,
  slideTitle,
  slidePngCount,
  live,
  showEditChrome,
  saving,
  editHistory,
  n,
  safeIdx,
  setView,
  setEditing,
  setFull,
  go,
  leaveEdit,
  stopEditing,
  historyUndo,
  historyRedo,
}: Props) {
  return (
    <header className="presentation-chrome">
      <div className="presentation-chrome-left">
        <span className="presentation-chrome-kicker">
          {editing && view === "slide" ? "Редактирование" : "Презентация"}
        </span>
        <span className="presentation-chrome-title" title={slideTitle}>
          {slideTitle}
        </span>
      </div>
      <div className="presentation-chrome-tools">
        <div className="presentation-seg" role="group" aria-label="Режим">
          {slidePngCount > 0 ? (
            <button
              type="button"
              className={`presentation-seg-btn${view === "grid" ? " is-on" : ""}`}
              onClick={() => {
                setView("grid");
                if (editing) void stopEditing();
                else setEditing(false);
              }}
              title="Сетка слайдов (G)"
            >
              Сетка
            </button>
          ) : null}
          <button
            type="button"
            className={`presentation-seg-btn${view === "slide" && !editing ? " is-on" : ""}`}
            onClick={() => {
              setView("slide");
              if (editing) void stopEditing();
              else setEditing(false);
            }}
            title="Просмотр слайда (S)"
          >
            Слайд
          </button>
          {live && showEditChrome ? (
            <button
              type="button"
              className={`presentation-seg-btn presentation-seg-edit${
                view === "slide" && editing ? " is-on" : ""
              }`}
              disabled={saving}
              onClick={() => {
                if (editing) {
                  void leaveEdit();
                  setView("slide");
                } else {
                  setView("slide");
                  setEditing(true);
                }
              }}
              title={editing ? "Завершить редактирование (E)" : "Редактировать слайд (E)"}
            >
              {saving && editing
                ? "Сохраняю…"
                : editing
                  ? "Готово"
                  : "Редактировать"}
            </button>
          ) : null}
        </div>
        {showEditChrome &&
        (editing || editHistory?.canUndo || editHistory?.canRedo) ? (
          <div className="presentation-history" role="group" aria-label="История">
            <button
              type="button"
              className="presentation-history-btn"
              aria-label="Отменить"
              title={`Отменить (${undoChord()})`}
              disabled={!editHistory?.canUndo || saving}
              onClick={() => void historyUndo()}
            >
              <IconUndo size={14} />
            </button>
            <button
              type="button"
              className="presentation-history-btn"
              aria-label="Вернуть"
              title={`Вернуть (${redoChord()})`}
              disabled={!editHistory?.canRedo || saving}
              onClick={() => void historyRedo()}
            >
              <IconRedo size={14} />
            </button>
          </div>
        ) : null}
        <button
          type="button"
          className="presentation-tool"
          onClick={() => setFull(true)}
          title="F — на весь экран"
        >
          Предпросмотр
        </button>
      </div>
      <div className="presentation-chrome-actions">
        {n > 1 ? (
          <div
            className="presentation-header-nav"
            role="group"
            aria-label="Переключение слайдов"
          >
            <button
              type="button"
              className="presentation-hdr-arrow"
              onClick={() => go(-1)}
              disabled={saving}
              title="Предыдущий слайд (←, PageUp, Alt+←)"
              aria-label="Предыдущий слайд"
            >
              ‹
            </button>
            <span className="deck-slides-film-count" aria-live="polite">
              {safeIdx + 1}
              <span aria-hidden> / </span>
              {n}
            </span>
            <button
              type="button"
              className="presentation-hdr-arrow"
              onClick={() => go(1)}
              disabled={saving}
              title="Следующий слайд (→, PageDown, Alt+→)"
              aria-label="Следующий слайд"
            >
              ›
            </button>
          </div>
        ) : n === 1 ? (
          <span className="deck-slides-film-count" aria-live="polite">
            1 / 1
          </span>
        ) : null}
      </div>
    </header>
  );
}
