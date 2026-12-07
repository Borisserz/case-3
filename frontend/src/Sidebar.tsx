/** Liber left rail — New · Pinned · Folders · Recent · Settings (Codex-style). */

import { useEffect, useMemo, useRef, useState } from "react";
import { useConfirm } from "./ConfirmModal";
import { ReleaseSheet } from "./ReleaseSheet";
import { RELEASE_VERSION } from "./domain/releaseNotes";
import {
  markReleaseSeen,
  readReleaseSeen,
  releaseIsUnseen,
} from "./domain/releaseSeen";
import {
  IconChevron,
  IconFolder,
  IconLiberMark,
  IconPanelLeft,
  IconPin,
  IconPlus,
  IconSettings,
} from "./icons";
import { clampMenuPoint } from "./domain/historyRowMenu";
import {
  historyInFolder,
  type HistoryFolder,
  type HistoryItem,
} from "./domain/reportHistory";

export type { HistoryItem, HistoryFolder };

type Props = {
  collapsed: boolean;
  onToggle: () => void;
  healthReady: boolean;
  healthLabel: string;
  healthHint: string;
  /** Live Image API chip (ok / down) — Quiet Mono. */
  imageChipLabel?: string;
  imageChipOk?: boolean;
  imageChipHint?: string;
  history: HistoryItem[];
  folders: HistoryFolder[];
  onNew: () => void;
  onOpenHistory: (item: HistoryItem) => void;
  onTogglePin: (runId: string) => void;
  onMoveToFolder: (runId: string, folderId: string | null) => void;
  onCreateFolder: (name: string) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onDeleteChat: (runId: string) => void;
  onSettings: () => void;
  busy?: boolean;
  /** History head currently generating — show pulse; row stays clickable. */
  generatingRunId?: string | null;
  /** Infinite scroll: older chats when the list nears the bottom. */
  hasMoreHistory?: boolean;
  historyLoadingMore?: boolean;
  onLoadMoreHistory?: () => void;
};

function formatMeta(savedAt: number): string {
  return new Date(savedAt).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type RowMenuState = {
  x: number;
  y: number;
  folderOpen: boolean;
};

function HistoryRow({
  item,
  folders,
  onOpen,
  onTogglePin,
  onMoveToFolder,
  onDelete,
  busy,
  generating = false,
}: {
  item: HistoryItem;
  folders: HistoryFolder[];
  onOpen: () => void;
  onTogglePin: () => void;
  onMoveToFolder: (folderId: string | null) => void;
  onDelete: () => void;
  busy: boolean;
  generating?: boolean;
}) {
  const [menu, setMenu] = useState<RowMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const confirm = useConfirm();

  useEffect(() => {
    if (!menu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    const onPointer = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      setMenu(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [menu]);

  useEffect(() => {
    if (!menu || !menuRef.current) return;
    const id = window.requestAnimationFrame(() => {
      const node = menuRef.current;
      if (!node) return;
      const box = node.getBoundingClientRect();
      const next = clampMenuPoint(
        { x: menu.x, y: menu.y },
        { width: box.width, height: box.height },
        { width: window.innerWidth, height: window.innerHeight },
      );
      if (next.x === menu.x && next.y === menu.y) return;
      setMenu((cur) => (cur ? { ...cur, x: next.x, y: next.y } : cur));
    });
    return () => window.cancelAnimationFrame(id);
  }, [menu]);

  const askDelete = () => {
    void (async () => {
      const ok = await confirm({
        title: "Удалить чат?",
        eyebrow: "чат · удаление",
        message: `Чат «${item.title}» пропадёт из списка.`,
        confirmLabel: "Удалить",
        danger: true,
      });
      if (ok) onDelete();
    })();
  };

  return (
    <li
      className={`liber-hist-row${item.pinned ? " is-pinned" : ""}${generating ? " is-generating" : ""}`}
      onContextMenu={(event) => {
        if (busy) return;
        event.preventDefault();
        event.stopPropagation();
        setMenu({
          x: event.clientX,
          y: event.clientY,
          folderOpen: false,
        });
      }}
    >
      <button
        type="button"
        className="liber-sidebar-history-item"
        onClick={onOpen}
        title={item.title}
      >
        {item.pinned ? (
          <IconPin size={12} className="liber-hist-pin-mark" />
        ) : null}
        <span className="liber-sidebar-history-title">
          {generating ? (
            <span
              className="liber-hist-gen-dot"
              aria-label="Идёт ответ"
              title="Идёт ответ"
            />
          ) : null}
          {item.title}
        </span>
        <span className="liber-sidebar-history-meta">
          {formatMeta(item.savedAt)}
        </span>
      </button>
      {menu ? (
        <div
          ref={menuRef}
          className="liber-hist-context"
          role="menu"
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={() => {
              onTogglePin();
              setMenu(null);
            }}
          >
            {item.pinned ? "Открепить" : "Закрепить"}
          </button>
          <div className="liber-hist-context-sub">
            <button
              type="button"
              role="menuitem"
              aria-expanded={menu.folderOpen}
              disabled={busy}
              onClick={() =>
                setMenu((cur) =>
                  cur ? { ...cur, folderOpen: !cur.folderOpen } : cur,
                )
              }
            >
              В папку
              <IconChevron size={12} className={menu.folderOpen ? "is-open" : ""} />
            </button>
            {menu.folderOpen ? (
              <div className="liber-hist-context-folders" role="group">
                <button
                  type="button"
                  role="menuitem"
                  className={!item.folderId ? "is-active" : undefined}
                  onClick={() => {
                    onMoveToFolder(null);
                    setMenu(null);
                  }}
                >
                  Без папки
                </button>
                {folders.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="menuitem"
                    className={item.folderId === f.id ? "is-active" : undefined}
                    onClick={() => {
                      onMoveToFolder(f.id);
                      setMenu(null);
                    }}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            role="menuitem"
            className="is-danger"
            disabled={busy}
            onClick={() => {
              setMenu(null);
              askDelete();
            }}
          >
            Удалить
          </button>
        </div>
      ) : null}
    </li>
  );
}

function FolderBlock({
  title,
  items,
  folders,
  defaultOpen = false,
  folderId: _folderId,
  onOpenHistory,
  onTogglePin,
  onMoveToFolder,
  onDeleteChat,
  onRename,
  onDelete,
  busy,
  generatingRunId = null,
}: {
  title: string;
  items: HistoryItem[];
  folders: HistoryFolder[];
  defaultOpen?: boolean;
  folderId: string;
  onOpenHistory: (item: HistoryItem) => void;
  onTogglePin: (runId: string) => void;
  onMoveToFolder: (runId: string, folderId: string | null) => void;
  onDeleteChat: (runId: string) => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  busy: boolean;
  generatingRunId?: string | null;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(title);
  const confirm = useConfirm();

  return (
    <section className={`liber-hist-group${open ? " is-open" : ""}`}>
      <div className="liber-hist-group-head">
        <button
          type="button"
          className="liber-hist-group-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className={`liber-hist-chev${open ? " is-open" : ""}`}>
            <IconChevron size={12} />
          </span>
          <span className="liber-hist-group-ico" aria-hidden>
            <IconFolder size={13} />
          </span>
          {renaming ? (
            <input
              className="liber-hist-rename"
              value={nameDraft}
              autoFocus
              maxLength={40}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => {
                onRename(nameDraft);
                setRenaming(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  onRename(nameDraft);
                  setRenaming(false);
                }
                if (e.key === "Escape") setRenaming(false);
              }}
            />
          ) : (
            <span className="liber-hist-group-title">{title}</span>
          )}
          <span className="liber-hist-group-count">{items.length}</span>
        </button>
        <div className="liber-hist-group-tools">
          <button
            type="button"
            className="liber-hist-act"
            title="Переименовать"
            aria-label="Переименовать папку"
            onClick={() => {
              setNameDraft(title);
              setRenaming(true);
            }}
          >
            <span className="liber-hist-act-glyph" aria-hidden>
              Aa
            </span>
          </button>
          <button
            type="button"
            className="liber-hist-act liber-hist-act-danger"
            title="Удалить папку"
            aria-label="Удалить папку"
            onClick={async () => {
              const ok = await confirm({
                title: "Удалить папку?",
                eyebrow: "папка · удаление",
                message: `Удалить папку «${title}»? Все отчёты и чаты сохранятся в истории.`,
                confirmLabel: "Удалить папку",
                danger: true,
              });
              if (ok) {
                onDelete();
              }
            }}
          >
            ×
          </button>
        </div>
      </div>
      {open ? (
        <ul className="liber-hist-list">
          {items.length === 0 ? (
            <li className="liber-hist-empty-folder">Пусто</li>
          ) : (
            items.map((h) => (
              <HistoryRow
                key={h.id}
                item={h}
                folders={folders}
                busy={busy}
                generating={Boolean(generatingRunId && h.runId === generatingRunId)}
                onOpen={() => onOpenHistory(h)}
                onTogglePin={() => onTogglePin(h.runId)}
                onMoveToFolder={(fid) => onMoveToFolder(h.runId, fid)}
                onDelete={() => onDeleteChat(h.runId)}
              />
            ))
          )}
        </ul>
      ) : null}
    </section>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <p className="liber-hist-section-label liber-side-label">{children}</p>;
}

export function Sidebar({
  collapsed,
  onToggle,
  healthReady,
  healthLabel,
  healthHint,
  imageChipLabel,
  imageChipOk = false,
  imageChipHint = "",
  history,
  folders,
  onNew,
  onOpenHistory,
  onTogglePin,
  onMoveToFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onDeleteChat,
  onSettings,
  busy = false,
  generatingRunId = null,
  hasMoreHistory = false,
  historyLoadingMore = false,
  onLoadMoreHistory,
}: Props) {
  const [creating, setCreating] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [releaseUnseen, setReleaseUnseen] = useState(() =>
    releaseIsUnseen(
      readReleaseSeen(typeof localStorage === "undefined" ? null : localStorage),
      RELEASE_VERSION,
    ),
  );
  const historyScrollRef = useRef<HTMLDivElement | null>(null);

  // Short lists that do not overflow still need paging — fill until scroll appears.
  useEffect(() => {
    if (collapsed || !hasMoreHistory || historyLoadingMore || !onLoadMoreHistory) {
      return;
    }
    const el = historyScrollRef.current;
    if (!el) return;
    if (el.scrollHeight <= el.clientHeight + 8) onLoadMoreHistory();
  }, [
    collapsed,
    hasMoreHistory,
    historyLoadingMore,
    history.length,
    onLoadMoreHistory,
  ]);

  const pinned = useMemo(
    () => history.filter((h) => h.pinned),
    [history],
  );
  const unpinned = useMemo(
    () => history.filter((h) => !h.pinned),
    [history],
  );
  const loose = useMemo(
    () => unpinned.filter((h) => !h.folderId),
    [unpinned],
  );

  const submitFolder = () => {
    const n = folderName.trim();
    if (!n) {
      setCreating(false);
      return;
    }
    onCreateFolder(n);
    setFolderName("");
    setCreating(false);
  };

  return (
    <aside
      className={`liber-sidebar${collapsed ? " is-collapsed" : ""}`}
      aria-label="Навигация Inspectra"
    >
      <div className="liber-sidebar-top">
        <div className="liber-sidebar-brand">
          <IconLiberMark size={collapsed ? 26 : 30} />
          <div
            className="liber-sidebar-brand-text liber-side-label"
            aria-hidden={collapsed}
          >
            <span className="liber-sidebar-word">Inspectra</span>
            <span
              className={`liber-sidebar-live${healthReady ? " ok" : ""}`}
              title={healthHint}
            >
              <span className="health-dot" aria-hidden />
              {healthLabel}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="liber-sidebar-collapse"
          onClick={onToggle}
          aria-label={collapsed ? "Развернуть меню" : "Свернуть меню"}
          title={collapsed ? "Развернуть" : "Свернуть"}
        >
          <IconPanelLeft size={16} />
        </button>
      </div>

      <button
        type="button"
        className="liber-sidebar-new"
        disabled={busy}
        onClick={onNew}
        title="Новый чат"
        aria-label="Новый чат"
      >
        <IconPlus size={16} />
        <span className="liber-side-label">Новый чат</span>
      </button>

      {!collapsed ? (
        <div
          ref={historyScrollRef}
          className="liber-sidebar-history"
          role="navigation"
          aria-label="Чаты"
          onScroll={() => {
            if (!onLoadMoreHistory || !hasMoreHistory || historyLoadingMore) return;
            const el = historyScrollRef.current;
            if (!el) return;
            if (el.scrollHeight - el.scrollTop - el.clientHeight < 96) {
              onLoadMoreHistory();
            }
          }}
        >
          {history.length === 0 && folders.length === 0 ? (
            <p className="liber-sidebar-history-empty">
              Пока пусто — соберите первый отчёт.
            </p>
          ) : (
            <div className="liber-hist-stack">
              {pinned.length > 0 ? (
                <div className="liber-hist-section">
                  <SectionLabel>Закреплённые</SectionLabel>
                  <ul className="liber-hist-flat">
                    {pinned.map((h) => (
                      <HistoryRow
                        key={h.id}
                        item={h}
                        folders={folders}
                        busy={busy}
                        generating={Boolean(
                          generatingRunId && h.runId === generatingRunId,
                        )}
                        onOpen={() => onOpenHistory(h)}
                        onTogglePin={() => onTogglePin(h.runId)}
                        onMoveToFolder={(fid) => onMoveToFolder(h.runId, fid)}
                        onDelete={() => onDeleteChat(h.runId)}
                      />
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="liber-hist-section">
                <div className="liber-hist-section-head">
                  <SectionLabel>Папки</SectionLabel>
                  {!creating ? (
                    <button
                      type="button"
                      className="liber-hist-add-folder"
                      onClick={() => setCreating(true)}
                      title="Новая папка"
                      aria-label="Новая папка"
                    >
                      <span className="liber-hist-add-ico" aria-hidden>
                        <IconPlus size={11} />
                      </span>
                    </button>
                  ) : null}
                </div>
                {creating ? (
                  <form
                    className="liber-hist-create"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitFolder();
                    }}
                  >
                    <span className="liber-hist-create-icon" aria-hidden>
                      <IconFolder size={15} />
                    </span>
                    <input
                      value={folderName}
                      onChange={(e) => setFolderName(e.target.value)}
                      placeholder="Название папки…"
                      maxLength={40}
                      autoFocus
                      aria-label="Название папки"
                    />
                    <button
                      type="submit"
                      className="liber-hist-create-go"
                      disabled={!folderName.trim()}
                    >
                      Создать
                    </button>
                    <button
                      type="button"
                      className="liber-hist-create-cancel"
                      aria-label="Отмена"
                      title="Отмена"
                      onClick={() => {
                        setCreating(false);
                        setFolderName("");
                      }}
                    >
                      ×
                    </button>
                  </form>
                ) : null}
                {folders.length === 0 && !creating ? (
                  <p className="liber-hist-hint liber-side-label">Нет папок</p>
                ) : (
                  <div className="liber-hist-folders">
                    {folders.map((f) => {
                      const folderItems = historyInFolder(history, f.id);
                      return (
                        <FolderBlock
                          key={f.id}
                          title={f.name}
                          folderId={f.id}
                          items={folderItems}
                          folders={folders}
                          onOpenHistory={onOpenHistory}
                          onTogglePin={onTogglePin}
                          onMoveToFolder={onMoveToFolder}
                          onDeleteChat={onDeleteChat}
                          onRename={(name) => onRenameFolder(f.id, name)}
                          onDelete={() => onDeleteFolder(f.id)}
                          busy={busy}
                          generatingRunId={generatingRunId}
                        />
                      );
                    })}
                  </div>
                )}
              </div>

              {loose.length > 0 ? (
                <div className="liber-hist-section">
                  <SectionLabel>Недавние</SectionLabel>
                  <ul className="liber-hist-flat">
                    {loose.map((h) => (
                      <HistoryRow
                        key={h.id}
                        item={h}
                        folders={folders}
                        busy={busy}
                        generating={Boolean(
                          generatingRunId && h.runId === generatingRunId,
                        )}
                        onOpen={() => onOpenHistory(h)}
                        onTogglePin={() => onTogglePin(h.runId)}
                        onMoveToFolder={(fid) => onMoveToFolder(h.runId, fid)}
                        onDelete={() => onDeleteChat(h.runId)}
                      />
                    ))}
                  </ul>
                </div>
              ) : null}

              {hasMoreHistory || historyLoadingMore ? (
                <p className="liber-sidebar-history-more" aria-live="polite">
                  {historyLoadingMore ? "Загружаю…" : "Прокрутите ниже — ещё чаты"}
                </p>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      <div className="liber-sidebar-foot">
        {imageChipLabel ? (
          <span
            className={`liber-image-chip${imageChipOk ? " is-ok" : " is-down"}`}
            title={imageChipHint || imageChipLabel}
            role="status"
          >
            <span className="health-dot" aria-hidden />
            <span className="liber-side-label">{imageChipLabel}</span>
          </span>
        ) : null}
        <button
          type="button"
          className="liber-sidebar-item liber-sidebar-settings"
          onClick={onSettings}
          title="Настройки"
          aria-label="Настройки"
        >
          <IconSettings size={17} />
          <span className="liber-side-label">Настройки</span>
        </button>
        <button
          type="button"
          className={
            releaseUnseen
              ? "liber-sidebar-release is-unseen"
              : "liber-sidebar-release"
          }
          onClick={() => {
            markReleaseSeen(
              typeof localStorage === "undefined" ? null : localStorage,
              RELEASE_VERSION,
            );
            setReleaseUnseen(false);
            setReleaseOpen(true);
          }}
          title="Что нового"
          aria-label={
            releaseUnseen
              ? `Inspectra ${RELEASE_VERSION}, есть что нового`
              : `Inspectra ${RELEASE_VERSION}, что нового`
          }
        >
          <span className="liber-side-label">Inspectra</span>
          <span className="liber-sidebar-release-ver">
            {releaseUnseen ? (
              <span className="liber-sidebar-release-dot" aria-hidden />
            ) : null}
            {releaseUnseen ? (
              <span className="liber-sidebar-release-new">новое</span>
            ) : null}
            {RELEASE_VERSION}
          </span>
        </button>
        <span className="liber-sidebar-foot-dot" aria-hidden />
      </div>
      <ReleaseSheet open={releaseOpen} onClose={() => setReleaseOpen(false)} />
    </aside>
  );
}
