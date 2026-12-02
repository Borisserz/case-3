/** Local QA harness: open visual editor for each Mermaid family. */
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { DiagramVisualEditor } from "./DiagramVisualEditor";
import type { DiagramTypeId } from "./diagramIr";
import { diagramTypeLabel } from "./diagramLabels";
import "./styles/shell.css";
import "./styles/chat-diagrams.css";

const SAMPLES: Record<DiagramTypeId, { title: string; mermaid: string }> = {
  flowchart: {
    title: "Процесс оплаты",
    mermaid: `flowchart TD
  A([Старт]):::start --> B{Есть заявка?}:::decision
  B -->|да| C(Проверка):::process
  B -->|нет| D([Стоп]):::warn
  C --> E([Готово]):::ok
  classDef start fill:#dce8df,stroke:#6b8f76,color:#1a2e22
  classDef process fill:#eef3ef,stroke:#5a7a64,color:#1a2e22
  classDef decision fill:#f3e6c8,stroke:#b8893a,color:#1a2e22
  classDef ok fill:#cfe6d4,stroke:#3d7a4a,color:#1a2e22
  classDef warn fill:#f0ddd8,stroke:#a85a4a,color:#1a2e22
`,
  },
  sequence: {
    title: "Диалог касса",
    mermaid: `sequenceDiagram
  participant A as Кассир
  participant B as Система
  A->>B: Открыть смену
  B-->>A: ОК 42
  A->>B: Провести оплату
`,
  },
  mindmap: {
    title: "Карта кассы",
    mermaid: `mindmap
  root((Касса))
    Приход
      Нал
      Безнал
    Расход
`,
  },
  timeline: {
    title: "Таймлайн квартала",
    mermaid: `timeline
  title Квартал
  section Январь
    Старт
    Проверка
  section Февраль
    Итог
`,
  },
  stateDiagram: {
    title: "Состояния заявки",
    mermaid: `stateDiagram-v2
  [*] --> Idle
  Idle --> Review : подали
  Review --> Done : ок
  Review --> Idle : назад
`,
  },
};

const ORDER: DiagramTypeId[] = [
  "flowchart",
  "sequence",
  "mindmap",
  "timeline",
  "stateDiagram",
];

function App() {
  const [type, setType] = useState<DiagramTypeId>("flowchart");
  const [open, setOpen] = useState(true);
  const [lastSave, setLastSave] = useState("");
  const sample = useMemo(() => SAMPLES[type], [type]);

  return (
    <div
      style={{
        fontFamily: "system-ui, sans-serif",
        padding: "1rem",
        minHeight: "100vh",
        background: "#f4f7f4",
      }}
    >
      <h1 style={{ margin: "0 0 0.75rem", fontSize: "1.25rem" }}>
        QA · редактор схем
      </h1>
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        {ORDER.map((id) => (
          <button
            key={id}
            type="button"
            data-qa-type={id}
            onClick={() => {
              setType(id);
              setOpen(true);
              setLastSave("");
            }}
            style={{
              padding: "0.4rem 0.85rem",
              borderRadius: 999,
              border:
                type === id ? "1px solid #6b8f76" : "1px solid #c5d0c7",
              background: type === id ? "#dce8df" : "#fff",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {diagramTypeLabel(id)}
          </button>
        ))}
        <button
          type="button"
          data-qa-open
          onClick={() => setOpen(true)}
          style={{
            marginLeft: "auto",
            padding: "0.4rem 0.85rem",
            borderRadius: 8,
            border: "none",
            background: "#6b8f76",
            color: "#fff",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Открыть редактор
        </button>
      </div>
      <p data-qa-status style={{ marginTop: "0.75rem", color: "#5a6b60" }}>
        Тип: {diagramTypeLabel(type)} ({type})
        {lastSave ? ` · сохранено ${lastSave.length} символов` : ""}
      </p>
      {open ? (
        <DiagramVisualEditor
          open
          diagramId={`qa_${type}`}
          title={sample.title}
          mermaid={sample.mermaid}
          diagramType={type}
          onCancel={() => setOpen(false)}
          onSave={(mermaid, title) => {
            setLastSave(`${title}|${mermaid.length}`);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
