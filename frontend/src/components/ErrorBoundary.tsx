import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = {
  children: ReactNode;
};

type State = {
  error: Error | null;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }
    return (
      <div
        role="alert"
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          background: "var(--bg, #f7f6f2)",
          color: "var(--ink, #1a2421)",
          fontFamily: "var(--sans, system-ui, sans-serif)",
        }}
      >
        <div
          style={{
            maxWidth: 460,
            width: "100%",
            padding: "24px",
            borderRadius: "16px",
            background: "#fff",
            border: "1px solid rgba(0, 0, 0, 0.08)",
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.06)",
          }}
        >
          <h1 style={{ margin: "0 0 8px", fontSize: "18px", fontWeight: 600 }}>
            Что-то пошло не так
          </h1>
          <p style={{ margin: "0 0 16px", fontSize: "14px", opacity: 0.78 }}>
            Интерфейс столкнулся с неожиданной ошибкой. Данные в локальном хранилище не пострадали.
          </p>
          <details style={{ marginBottom: "16px", fontSize: "12px", opacity: 0.75 }}>
            <summary style={{ cursor: "pointer" }}>Технические детали</summary>
            <pre
              style={{
                marginTop: "8px",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {this.state.error.message}
            </pre>
          </details>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: "9px 16px",
              borderRadius: "10px",
              border: "none",
              background: "var(--accent, #1f5c5b)",
              color: "#fff",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Перезагрузить страницу
          </button>
        </div>
      </div>
    );
  }
}
