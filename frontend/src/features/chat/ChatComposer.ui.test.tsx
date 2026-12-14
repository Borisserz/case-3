import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatComposer } from "./ChatComposer";

function renderComposer(
  overrides: Partial<React.ComponentProps<typeof ChatComposer>> = {},
) {
  const onChatChange = vi.fn();
  const onSend = vi.fn();
  const onStop = vi.fn();
  const onWorkMode = vi.fn();
  const onOpenDashboard = vi.fn();
  const onDatabaseToggle = vi.fn();

  const props: React.ComponentProps<typeof ChatComposer> = {
    busy: false,
    stopping: false,
    canSend: true,
    onStop,
    chat: "",
    attachPhotos: [],
    plaques: [],
    sourceDraft: null,
    file: null,
    chatRef: createRef<HTMLTextAreaElement>(),
    fileRef: createRef<HTMLInputElement>(),
    photoRef: createRef<HTMLInputElement>(),
    workMode: null,
    onWorkMode,
    showModes: true,
    memoryLine: "",
    showPackPresets: false,
    showDeckStyleBtn: false,
    deckStyle: { pack: "clean_slate", accent: "", custom: "" },
    onOpenDeckStyle: vi.fn(),
    onChatChange,
    onPasteCapture: vi.fn(),
    onSend,
    onIngestFiles: vi.fn(),
    onRemovePhoto: vi.fn(),
    onOpenPlaque: vi.fn(),
    onDismissPlaque: vi.fn(),
    onOpenDashboard,
    databaseOn: false,
    databaseBusy: false,
    onDatabaseToggle,
    showPresentationToggle: true,
    ...overrides,
  };

  render(<ChatComposer {...props} />);
  return {
    onChatChange,
    onSend,
    onStop,
    onWorkMode,
    onOpenDashboard,
    onDatabaseToggle,
  };
}

describe("ChatComposer", () => {
  it("calls onChatChange when typing and sends on Enter when canSend is true", async () => {
    const user = userEvent.setup();
    const { onChatChange, onSend } = renderComposer({ chat: "Итоги года" });

    const input = screen.getByRole("textbox");
    await user.type(input, "!");
    expect(onChatChange).toHaveBeenCalled();

    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("does not submit on Shift+Enter", async () => {
    const user = userEvent.setup();
    const { onSend } = renderComposer({ chat: "Строка 1" });

    const input = screen.getByRole("textbox");
    await user.click(input);
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("shows stop button when busy and calls onStop", async () => {
    const user = userEvent.setup();
    const { onStop } = renderComposer({ busy: true, canSend: false });

    const stopBtn = screen.getByRole("button", { name: "Остановить" });
    await user.click(stopBtn);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("toggles presentation mode and fires BI / DB callbacks", async () => {
    const user = userEvent.setup();
    const { onWorkMode, onOpenDashboard, onDatabaseToggle } = renderComposer();

    await user.click(screen.getByRole("button", { name: "Презентация" }));
    expect(onWorkMode).toHaveBeenCalledWith("presentation");

    await user.click(screen.getByRole("button", { name: "BI система" }));
    expect(onOpenDashboard).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "База данных" }));
    expect(onDatabaseToggle).toHaveBeenCalledTimes(1);
  });
});
