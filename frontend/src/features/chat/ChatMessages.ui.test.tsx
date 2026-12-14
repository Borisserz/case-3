import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Msg } from "../../domain/liberTypes";
import { ChatMessages } from "./ChatMessages";

function renderMessages(
  msgs: Msg[],
  overrides: Partial<React.ComponentProps<typeof ChatMessages>> = {},
) {
  const onNewChat = vi.fn();
  const props: React.ComponentProps<typeof ChatMessages> = {
    msgs,
    reduceMotion: true,
    downloadsPulseMsgId: null,
    messagesRef: createRef<HTMLDivElement>(),
    bottomRef: createRef<HTMLDivElement>(),
    onOpenSource: vi.fn(),
    onOpenIntent: vi.fn(),
    onOpenReport: vi.fn(),
    onOpenDiagram: vi.fn(),
    onOpenPresentation: vi.fn(),
    onOpenDeckSlides: vi.fn(),
    onNewChat,
    ...overrides,
  };
  render(<ChatMessages {...props} />);
  return { onNewChat };
}

describe("ChatMessages", () => {
  it("renders EmptyState hero when transcript is empty", () => {
    renderMessages([]);
    expect(screen.getByRole("heading", { name: "Чем могу помочь?" })).toBeInTheDocument();
  });

  it("renders user and bot messages and session title", () => {
    renderMessages(
      [
        { id: "u1", role: "user", text: "Сравни выручку по кварталам" },
        { id: "b1", role: "bot", text: "Выручка выросла на **18%**." },
      ],
      { sessionTitle: "Разбор выручки" },
    );

    expect(
      screen.getByRole("heading", { name: "Разбор выручки" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Сравни выручку по кварталам")).toBeInTheDocument();
    expect(screen.getByText(/Выручка выросла на/)).toBeInTheDocument();
  });

  it("renders error block and offerNewChat buttons that call onNewChat", async () => {
    const user = userEvent.setup();
    const { onNewChat } = renderMessages([
      {
        id: "b_err",
        role: "bot",
        text: "Не удалось завершить запрос",
        error: "Сервер вернул ошибку 500",
      },
      {
        id: "b_note",
        role: "bot",
        text: "Начать следующий шаг?",
        offerNewChat: true,
        result: {
          run_id: "run_note_1",
          status: "ok",
          output_mode: "chat",
          downloads: {},
          charts_ok: 0,
          figures_ok: 0,
          charts_planned: [],
          figures_planned: [],
          warnings: [],
          chat_summary: "Начать следующий шаг?",
        },
      },
    ]);

    expect(screen.getByText("Сервер вернул ошибку 500")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Пустой" }));
    await user.click(
      screen.getByRole("button", { name: "С этими документами" }),
    );
    expect(onNewChat).toHaveBeenNthCalledWith(1, "empty");
    expect(onNewChat).toHaveBeenNthCalledWith(2, "documents");
  });
});
