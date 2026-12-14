/** Table block + inline TableEditSheet for ReportBody. */

import type { CSSProperties, Dispatch, SetStateAction } from "react";
import type { PreviewBlock } from "../../domain/reportPreview";
import { colIsNumeric } from "./reportTableNumeric";
import {
  TableEditSheet,
  type TableEditDraft,
  type TableEditRequest,
} from "./TableEditSheet";

type TableBlock = Extract<PreviewBlock, { type: "table" }>;

type Props = {
  block: TableBlock;
  n: number;
  delayStyle: CSSProperties;
  canEditTable: boolean;
  openMediaId: string | null;
  editingFigureId: string | null;
  editError: string | null;
  editErrorFigureId: string | null;
  tableDraftByN: Record<number, TableEditDraft>;
  setTableDraftByN: Dispatch<SetStateAction<Record<number, TableEditDraft>>>;
  onActiveBlockId?: (id: string | null) => void;
  onOpenMediaId?: (id: string | null) => void;
  onEditTable?: (req: TableEditRequest) => Promise<boolean> | boolean;
};

export function ReportTableBlock({
  block: b,
  n,
  delayStyle,
  canEditTable,
  openMediaId,
  editingFigureId,
  editError,
  editErrorFigureId,
  tableDraftByN,
  setTableDraftByN,
  onActiveBlockId,
  onOpenMediaId,
  onEditTable,
}: Props) {
  const tableId = `tab:${n}`;
  const tableOpen = canEditTable && openMediaId === tableId;
  const isEditingTable = editingFigureId === tableId;
  const tableError =
    tableOpen && editErrorFigureId === tableId ? editError : null;
  const live =
    tableOpen && tableDraftByN[n]
      ? tableDraftByN[n]
      : {
          caption: b.caption || "",
          headers: b.headers || [],
          rows: b.rows || [],
        };
  const numericCols = live.headers.map((_, ci) =>
    colIsNumeric(live.headers, live.rows, ci),
  );
  const capText = live.caption.trim()
    ? `Таблица ${n}: ${live.caption.trim()}`
    : `Таблица ${n}`;

  return (
    <figure
      id={`report-table-${n}`}
      className={`report-table-wrap report-block${b.landscape ? " is-landscape" : ""}${isEditingTable ? " is-editing" : ""}${tableOpen ? " is-tuning" : ""}${canEditTable && !tableOpen ? " is-editable-idle" : ""}`}
      style={delayStyle}
    >
      <div className="report-table-toolbar">
        <figcaption
          className={`report-caption${live.caption.trim() ? "" : " muted"}${tableOpen ? " is-draft" : ""}`}
        >
          {capText}
          {b.landscape ? (
            <span className="report-table-landscape"> · альбомная страница</span>
          ) : null}
          {tableOpen && !isEditingTable ? (
            <span className="report-table-draft-tag"> черновик</span>
          ) : null}
        </figcaption>
        {canEditTable && !tableOpen ? (
          <button
            type="button"
            className="report-media-edit-btn"
            onClick={() => {
              onActiveBlockId?.(null);
              onOpenMediaId?.(tableId);
            }}
          >
            Править
          </button>
        ) : null}
      </div>
      <div className="report-table-scroll">
        <table className="report-table">
          <thead>
            <tr>
              {live.headers.map((h, hi) => (
                <th key={hi} className={numericCols[hi] ? "num" : undefined}>
                  {h || <span className="report-table-ph">Столбец {hi + 1}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {live.rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td key={ci} className={numericCols[ci] ? "num" : undefined}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {isEditingTable && (
        <div className="report-table-busy" aria-live="polite">
          <p className="fig-press-label">Пересобираю таблицу в отчёте…</p>
          <p className="fig-press-hint">PDF и Word</p>
        </div>
      )}
      {tableOpen && onEditTable && (
        <TableEditSheet
          open
          trapFocus={false}
          tableIndex={n}
          initialCaption={b.caption || ""}
          initialHeaders={b.headers || []}
          initialRows={b.rows || []}
          busy={isEditingTable}
          error={tableError}
          onDraftChange={(d) =>
            setTableDraftByN((prev) => ({ ...prev, [n]: d }))
          }
          onCancel={() => {
            setTableDraftByN((prev) => {
              const next = { ...prev };
              delete next[n];
              return next;
            });
            onOpenMediaId?.(null);
          }}
          onSubmit={(req) => {
            void onEditTable(req);
          }}
        />
      )}
    </figure>
  );
}
