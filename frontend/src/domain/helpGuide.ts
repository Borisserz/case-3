/** User-facing Inspectra help copy. */

export type HelpSection = {
  id: string;
  title: string;
  paragraphs?: string[];
  bullets?: string[];
};

export const HELP_GUIDE_TITLE = "Как пользоваться Inspectra";
export const HELP_GUIDE_EYEBROW = "Справка";

export const HELP_GUIDE_SECTIONS: HelpSection[] = [
  {
    id: "what",
    title: "Что это",
    paragraphs: [
      "Inspectra — рабочее пространство для диалога с AI-ассистентом.",
      "Сейчас подключена базовая версия чата и авторизация; инструменты аналитики будут добавляться поверх этого каркаса.",
    ],
  },
  {
    id: "chat",
    title: "Чат",
    bullets: [
      "Введите сообщение и нажмите Enter (Shift+Enter — перенос строки).",
      "Во время ожидания ответа доступна кнопка остановки запроса.",
      "Ответы поддерживают форматирование Markdown, списки, таблицы и блоки кода.",
    ],
  },
  {
    id: "history",
    title: "Чаты и папки",
    bullets: [
      "Слева отображаются чаты и папки, а также кнопка «Новый чат».",
      "Правый клик по чату открывает меню: закрепить, перенести в папку или удалить.",
    ],
  },
  {
    id: "account",
    title: "Аккаунт и сервисы",
    bullets: [
      "Внизу боковой панели находятся «Настройки» и кнопка выхода из аккаунта.",
      "В настройках отображается профиль текущего пользователя и статус API и PostgreSQL.",
    ],
  },
];
