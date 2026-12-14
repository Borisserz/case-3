/** ArtifactRail header: tabs, report edit controls, downloads, stale prompt. */

import { motion } from "framer-motion";
import { deckDownloadLinks } from "../../domain/deckDownloads";
import { reportDownloadLinks } from "../../domain/reportDownloads";
import {
  copyMarkdownButtonVisible,
  docsNeedRebuild,
  recolorChartsButtonVisible,
  reportEditModeHint,
  reportEditToggleVisible,
  type EditHistoryDesc,
} from "../../domain/reportEditMode";
import { redoChord, undoChord } from "../../domain/undoChord";
import { IconPanelRight } from "../../shared/icons";
import type { ArtifactTab } from "./ArtifactRail";

type Props = {
  titleId: string;
  srTitle: string;
  visibleTabs: { id: ArtifactTab; label: string }[];
  tab: ArtifactTab;
  reduceMotion: boolean | null;
  isReport: boolean;
  hasCharts: boolean;
  hasPreview: boolean;
  showReportPdf: boolean;
  reportEditMode: boolean;
  finishReportEditBusy: boolean;
  editingFigureId?: string | null;
  downloadsPulse: boolean;
  deckDownloadsBlocked: boolean;
  copiedMd: boolean;
  editHistory?: EditHistoryDesc | null;
  downloads?: Record<string, string>;
  stalePrompt: "report" | "deck" | null;
  canEditToggle: boolean;
  hasRecolorCharts: boolean;
  onTab: (tab: ArtifactTab) => void;
  onFinishReportEdit?: () => Promise<void> | void;
  onReportEditModeChange?: (editing: boolean) => void;
  onHistoryUndo?: () => Promise<void> | void;
  onHistoryRedo?: () => Promise<void> | void;
  onOpenRecolor: () => void;
  onCopyMarkdown: () => Promise<void>;
  onOpenStalePrompt: (scope: "report" | "deck") => void;
  onSaveStale: () => Promise<void>;
  onDiscardStale: () => Promise<void>;
  onCloseStale: () => void;
  onClose: () => void;
};

export function ArtifactRailHeader({
  titleId,
  srTitle,
  visibleTabs,
  tab,
  reduceMotion,
  isReport,
  hasCharts,
  hasPreview,
  showReportPdf,
  reportEditMode,
  finishReportEditBusy,
  editingFigureId,
  downloadsPulse,
  deckDownloadsBlocked,
  copiedMd,
  editHistory,
  downloads,
  stalePrompt,
  canEditToggle,
  hasRecolorCharts,
  onTab,
  onFinishReportEdit,
  onReportEditModeChange,
  onHistoryUndo,
  onHistoryRedo,
  onOpenRecolor,
  onCopyMarkdown,
  onOpenStalePrompt,
  onSaveStale,
  onDiscardStale,
  onCloseStale,
  onClose,
}: Props) {
  return (
    <>
      <header className="artifact-rail-head">
        <span id={titleId} className="sr-only">
          {srTitle}
        </span>
        <nav
          className="artifact-rail-tabs"
          aria-label="Вкладки артефакта"
          onKeyDown={(e) => {
            const ids = visibleTabs.map((t) => t.id);
            const i = ids.indexOf(tab);
            if (i < 0) return;
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              const next =
                e.key === "ArrowRight"
                  ? ids[(i + 1) % ids.length]
                  : ids[(i - 1 + ids.length) % ids.length];
              onTab(next);
            }
          }}
        >
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`artifact-rail-tab${tab === t.id ? " is-active" : ""}`}
              aria-selected={tab === t.id}
              onClick={() => {
                if (
                  t.id === "pdf" &&
                  reportEditMode &&
                  docsNeedRebuild(editHistory)
                ) {
                  void onFinishReportEdit?.();
                }
                onTab(t.id);
              }}
            >
              {tab === t.id && !reduceMotion && (
                <motion.span
                  className="artifact-rail-tab-ink"
                  layoutId="rail-tab-ink"
                  transition={{
                    type: "spring",
                    stiffness: 480,
                    damping: 38,
                  }}
                />
              )}
              <span className="artifact-rail-tab-label">{t.label}</span>
            </button>
          ))}
        </nav>
        <div className="artifact-rail-actions">
          {isReport && tab === "preview" && canEditToggle ? (
            <div
              className="artifact-rail-edit"
              title={reportEditModeHint(reportEditMode)}
            >
              {reportEditMode ? (
                <>
                  <button
                    type="button"
                    className="artifact-rail-edit-hist"
                    aria-label="Отменить"
                    title={`Отменить (${undoChord()})`}
                    disabled={!editHistory?.canUndo || finishReportEditBusy}
                    onClick={() => void onHistoryUndo?.()}
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    className="artifact-rail-edit-hist"
                    aria-label="Вернуть"
                    title={`Вернуть (${redoChord()})`}
                    disabled={!editHistory?.canRedo || finishReportEditBusy}
                    onClick={() => void onHistoryRedo?.()}
                  >
                    →
                  </button>
                  {recolorChartsButtonVisible(
                    reportEditMode,
                    hasCharts,
                    hasRecolorCharts,
                  ) ? (
                    <button
                      type="button"
                      className="artifact-rail-edit-recolor"
                      title="Перекрасить все графики отчёта"
                      disabled={
                        finishReportEditBusy || editingFigureId === "charts_all"
                      }
                      onClick={onOpenRecolor}
                    >
                      Перекрасить графики
                    </button>
                  ) : null}
                </>
              ) : copyMarkdownButtonVisible(reportEditMode, hasPreview) ? (
                <button
                  type="button"
                  className="artifact-rail-edit-recolor"
                  title="Скопировать отчёт в формате Markdown"
                  onClick={() => void onCopyMarkdown()}
                >
                  {copiedMd ? "Скопировано" : "Копировать MD"}
                </button>
              ) : null}
              <button
                type="button"
                className={`artifact-rail-edit-toggle${reportEditMode ? " is-on" : ""}`}
                aria-pressed={reportEditMode}
                disabled={finishReportEditBusy}
                onClick={() => {
                  if (reportEditMode) void onFinishReportEdit?.();
                  else onReportEditModeChange?.(true);
                }}
              >
                {finishReportEditBusy
                  ? "Собираю…"
                  : reportEditMode
                    ? "Готово"
                    : "Редактировать"}
              </button>
            </div>
          ) : null}
          {isReport && (tab === "preview" || tab === "pdf")
            ? reportDownloadLinks(downloads, {
                enabled: showReportPdf,
                stale: docsNeedRebuild(editHistory),
              }).map((link) =>
                link.stale || !link.href ? (
                  <button
                    key={link.kind}
                    type="button"
                    title={link.title}
                    className={`artifact-rail-dl is-stale${downloadsPulse ? " is-pulse" : ""}`}
                    onClick={() => onOpenStalePrompt("report")}
                  >
                    {link.label}
                  </button>
                ) : (
                  <a
                    key={link.kind}
                    href={link.href}
                    download
                    title={link.title}
                    className={`artifact-rail-dl${downloadsPulse ? " is-pulse" : ""}`}
                  >
                    {link.label}
                  </a>
                ),
              )
            : null}
          {isReport && (tab === "presentation" || tab === "slides")
            ? deckDownloadLinks(downloads, {
                blocked: deckDownloadsBlocked,
              }).map((link) => {
                const current =
                  (tab === "presentation" && link.kind === "pptx") ||
                  (tab === "slides" && link.kind === "deck_pdf");
                if (link.disabled) {
                  return (
                    <button
                      key={link.kind}
                      type="button"
                      title={link.title}
                      className="artifact-rail-dl is-stale"
                      onClick={() => onOpenStalePrompt("deck")}
                    >
                      {link.label}
                    </button>
                  );
                }
                return (
                  <a
                    key={link.kind}
                    href={link.href}
                    download
                    title={link.title || link.label}
                    aria-current={current ? "true" : undefined}
                    className={`artifact-rail-dl${downloadsPulse ? " is-pulse" : ""}${current ? " is-current" : ""}`}
                  >
                    {link.label}
                  </a>
                );
              })
            : null}
          <button
            type="button"
            className="artifact-rail-close"
            aria-label="Свернуть панель"
            title="Свернуть"
            onClick={onClose}
          >
            <IconPanelRight size={16} />
          </button>
        </div>
      </header>
      {stalePrompt ? (
        <div className="artifact-rail-stale" role="status">
          <p>
            Сохраните изменения или отмените их. После этого файл можно скачать.
          </p>
          <button type="button" onClick={() => void onSaveStale()}>
            Сохранить
          </button>
          <button type="button" onClick={() => void onDiscardStale()}>
            Отменить изменения
          </button>
          <button type="button" onClick={onCloseStale}>
            Закрыть
          </button>
        </div>
      ) : null}
    </>
  );
}

export { reportEditToggleVisible };
