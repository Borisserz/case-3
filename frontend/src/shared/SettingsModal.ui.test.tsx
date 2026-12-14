import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SettingsModal } from "./SettingsModal";

describe("SettingsModal", () => {
  it("renders mock-mode probe without legacy infra labels and triggers callbacks", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onChartPalette = vi.fn();
    const onMaxCharts = vi.fn();

    render(
      <SettingsModal
        open
        onClose={onClose}
        maxCharts={5}
        onMaxCharts={onMaxCharts}
        maxImages={2}
        onMaxImages={vi.fn()}
        maxDiagrams={5}
        onMaxDiagrams={vi.fn()}
        targetSlides={12}
        onTargetSlides={vi.fn()}
        chartPalette="atelier"
        onChartPalette={onChartPalette}
        health={{
          ok: true,
          mode: "mock",
          probes: [
            {
              id: "mode",
              label: "Режим работы",
              status: "green",
              hint: "Локальный режим (VITE_MOCK_CHAT=1)",
            },
          ],
        }}
        paradeHint="локальный режим (без бэкенда)"
      />,
    );

    expect(screen.getByText("Режим работы")).toBeInTheDocument();
    expect(
      screen.getByText("Локальный режим (VITE_MOCK_CHAT=1)"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Сборка PDF")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Конвертация офисных файлов"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Отрисовка графиков и слайдов"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Editorial/i }));
    expect(onChartPalette).toHaveBeenCalledWith("editorial");

    await user.click(screen.getByRole("button", { name: "Готово" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
