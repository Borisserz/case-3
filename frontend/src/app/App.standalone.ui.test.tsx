import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

describe("App standalone mock mode", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
    vi.stubEnv("VITE_MOCK_CHAT", "1");
    vi.stubEnv("VITE_ENABLE_BI", "0");
    vi.stubEnv("VITE_ENABLE_DB", "0");
    vi.stubEnv("VITE_ENABLE_PRESENTATIONS", "1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it(
    "boots with zero /api/ requests, sends a prompt, streams mock reply, and saves history",
    async () => {
      const fetchMock = vi.fn((input: RequestInfo | URL) => {
        throw new Error(`Unexpected fetch in mock mode: ${String(input)}`);
      });
      vi.stubGlobal("fetch", fetchMock);

      const { default: App } = await import("./App");
      const user = userEvent.setup();

      render(<App />);

      expect(
        screen.getByRole("heading", { name: "Чем могу помочь?" }),
      ).toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();

      const input = screen.getByRole("textbox");
      await user.type(input, "Тестовый локальный запрос");
      await user.click(screen.getByRole("button", { name: "Отправить" }));

      await waitFor(
        () => {
          expect(screen.getByText(/бэкенд не подключён/i)).toBeInTheDocument();
        },
        { timeout: 10000 },
      );

      await waitFor(
        () => {
          const nav = screen.getByRole("navigation", { name: "Чаты" });
          expect(nav).toHaveTextContent("Тестовый локальный запрос");
        },
        { timeout: 8000 },
      );

      const apiCalls = fetchMock.mock.calls.filter(([url]) =>
        String(url).includes("/api/"),
      );
      expect(apiCalls).toHaveLength(0);
    },
    15000,
  );
});
