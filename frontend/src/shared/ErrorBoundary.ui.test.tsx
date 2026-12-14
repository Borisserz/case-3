import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ErrorBoundary } from "./ErrorBoundary";

function Boom({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("Render explosion");
  }
  return <p>Healthy child</p>;
}

describe("ErrorBoundary", () => {
  it("renders children when there is no error", () => {
    render(
      <ErrorBoundary>
        <Boom shouldThrow={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Healthy child")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("catches render errors and displays fallback UI with details", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(
        <ErrorBoundary>
          <Boom shouldThrow />
        </ErrorBoundary>,
      );

      const alert = screen.getByRole("alert");
      expect(alert).toBeInTheDocument();
      expect(screen.getByText("Что-то пошло не так")).toBeInTheDocument();
      expect(screen.getByText("Технические детали")).toBeInTheDocument();
      expect(screen.getByText("Render explosion")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Перезагрузить страницу" }),
      ).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });
});
