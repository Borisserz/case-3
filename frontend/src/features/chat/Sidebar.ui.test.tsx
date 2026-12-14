import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfirmProvider } from "../../shared/ConfirmModal";
import { Sidebar, type HistoryFolder, type HistoryItem } from "./Sidebar";

function makeItem(overrides: Partial<HistoryItem> = {}): HistoryItem {
  return {
    id: "h1",
    runId: "run_1",
    title: "Квартальный разбор",
    savedAt: Date.UTC(2026, 11, 10, 12, 0),
    pinned: false,
    folderId: null,
    ...overrides,
  };
}

function renderSidebar(
  overrides: Partial<React.ComponentProps<typeof Sidebar>> = {},
) {
  const onToggle = vi.fn();
  const onNew = vi.fn();
  const onOpenHistory = vi.fn();
  const onTogglePin = vi.fn();
  const onMoveToFolder = vi.fn();
  const onCreateFolder = vi.fn();
  const onRenameFolder = vi.fn();
  const onDeleteFolder = vi.fn();
  const onDeleteChat = vi.fn();
  const onSettings = vi.fn();

  const props: React.ComponentProps<typeof Sidebar> = {
    collapsed: false,
    onToggle,
    history: [makeItem()],
    folders: [{ id: "f1", name: "Отчёты" } satisfies HistoryFolder],
    onNew,
    onOpenHistory,
    onTogglePin,
    onMoveToFolder,
    onCreateFolder,
    onRenameFolder,
    onDeleteFolder,
    onDeleteChat,
    onSettings,
    busy: false,
    ...overrides,
  };

  render(
    <ConfirmProvider>
      <Sidebar {...props} />
    </ConfirmProvider>,
  );

  return {
    onToggle,
    onNew,
    onOpenHistory,
    onTogglePin,
    onMoveToFolder,
    onCreateFolder,
    onDeleteChat,
    onSettings,
  };
}

describe("Sidebar", () => {
  it("renders history items, starts a new chat, and opens existing chat", async () => {
    const user = userEvent.setup();
    const { onNew, onOpenHistory } = renderSidebar();

    await user.click(screen.getByRole("button", { name: "Новый чат" }));
    expect(onNew).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /Квартальный разбор/i }));
    expect(onOpenHistory).toHaveBeenCalledWith(
      expect.objectContaining({ runId: "run_1", title: "Квартальный разбор" }),
    );
  });

  it("creates a new folder from inline folder form", async () => {
    const user = userEvent.setup();
    const { onCreateFolder } = renderSidebar({ folders: [] });

    await user.click(screen.getByRole("button", { name: "Новая папка" }));
    await user.type(screen.getByLabelText("Название папки"), "Продажи");
    await user.click(screen.getByRole("button", { name: "Создать" }));

    expect(onCreateFolder).toHaveBeenCalledWith("Продажи");
  });

  it("opens row context menu to pin or delete via confirmation dialog", async () => {
    const user = userEvent.setup();
    const { onTogglePin, onDeleteChat } = renderSidebar();

    const rowBtn = screen.getByRole("button", { name: /Квартальный разбор/i });
    fireEvent.contextMenu(rowBtn, { clientX: 40, clientY: 40 });

    const menu = screen.getByRole("menu");
    await user.click(within(menu).getByRole("menuitem", { name: "Закрепить" }));
    expect(onTogglePin).toHaveBeenCalledWith("run_1");

    fireEvent.contextMenu(rowBtn, { clientX: 40, clientY: 40 });
    const menuAgain = screen.getByRole("menu");
    await user.click(within(menuAgain).getByRole("menuitem", { name: "Удалить" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Удалить чат?")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Удалить" }));
    expect(onDeleteChat).toHaveBeenCalledWith("run_1");
  });
});
