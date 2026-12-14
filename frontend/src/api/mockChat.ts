/** Standalone mock chat engine so frontend UX works with zero backend. */

import type { LiberWorkMode } from "../domain/liberModes";
import type { RunResult, SourceAttachment } from "../domain/liberTypes";

export type MockTurnInput = {
  runId: string;
  userText: string;
  workMode: LiberWorkMode;
  attachments?: SourceAttachment[];
  photoCount?: number;
};

export function buildMockTitle(userText: string, workMode: LiberWorkMode): string {
  const clean = userText.replace(/\s+/g, " ").trim();
  if (clean) {
    return clean.length > 42 ? `${clean.slice(0, 41)}…` : clean;
  }
  if (workMode === "presentation") return "Макет презентации (локально)";
  if (workMode === "diagram") return "Схема (локально)";
  if (workMode === "report") return "Отчёт (локально)";
  return "Локальный чат";
}

export function buildMockReplyMarkdown(input: MockTurnInput): string {
  const { userText, workMode, attachments = [], photoCount = 0 } = input;
  const parts: string[] = [];

  parts.push(
    "**Локальный режим фронтенда (`VITE_MOCK_CHAT=1`)** — бэкенд не подключён, чат отвечает локальной заглушкой.",
  );

  if (userText.trim()) {
    parts.push(`Получен запрос:\n> ${userText.trim().replace(/\n/g, "\n> ")}`);
  }

  if (attachments.length > 0 || photoCount > 0) {
    const docList = attachments
      .map((a) => `- Документ: **${a.fileName || a.title || "файл"}** (${a.text.length} симв.)`)
      .join("\n");
    const photoLine = photoCount > 0 ? `- Изображения: ${photoCount} шт.` : "";
    parts.push(["**Приложенные материалы:**", docList, photoLine].filter(Boolean).join("\n"));
  }

  if (workMode === "presentation") {
    parts.push(
      [
        "Режим **Презентация** активен. После подключения нового API здесь откроется генератор слайдов.",
        "",
        "| Параметр | Значение |",
        "| --- | --- |",
        "| Среда | Standalone Web UI |",
        "| Режим | Презентация |",
        "| Статус | Готов к подключению API |",
      ].join("\n"),
    );
  } else if (workMode === "diagram") {
    parts.push(
      "Режим **Схема** активен. Для живой генерации Mermaid-диаграмм переключитесь на `npm run dev:api`.",
    );
  } else {
    parts.push(
      [
        "**Следующий шаг для разработки:**",
        "- Вёрстку, сайдбар, историю и композер можно отлаживать прямо сейчас без сервера.",
        "- Для работы с реальным новым бэкендом запускайте `npm run dev:api` или поставьте `VITE_MOCK_CHAT=0` в `.env.local`.",
      ].join("\n"),
    );
  }

  return parts.join("\n\n");
}

export function buildMockResult(input: MockTurnInput, summary: string): RunResult {
  return {
    run_id: input.runId,
    status: "ok",
    output_mode: "chat",
    chat_summary: summary,
    downloads: {},
    charts_ok: 0,
    figures_ok: 0,
    charts_planned: [],
    figures_planned: [],
    warnings: [],
    preview: {
      title: buildMockTitle(input.userText, input.workMode),
      blocks: [],
    },
    user_text: input.userText,
  };
}

export async function streamMockReply(
  fullText: string,
  onChunk: (partial: string) => void,
  signal?: AbortSignal,
  stepDelayMs = 18,
): Promise<boolean> {
  const tokens = fullText.split(/(\s+)/);
  let acc = "";
  for (const token of tokens) {
    if (signal?.aborted) return false;
    acc += token;
    onChunk(acc);
    if (token.trim()) {
      await new Promise((r) => setTimeout(r, stepDelayMs));
    }
  }
  return !signal?.aborted;
}
