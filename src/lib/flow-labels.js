import { dataSources } from "./agent-workflows";
export const kinds = {
  ai: "ИИ-обработка",
  start: "Старт",
  read: "Чтение",
  condition: "Условие",
  response: "Ответ",
};
export const labels = {
  ...dataSources,
  generate: "ИИ-обработка",
  has_cases: "Есть заказы для разбора",
  workflow_reply: "Ответ пользователю",
  start: "Начало разбора",
  order: "Данные заказа",
  audit: "История операций",
  warehouse_available: "Наличие на складе",
  refund_requested: "Есть запрос возврата",
  refund_approved: "Возврат согласован",
  order_status: "Статус заказа",
  refund_preview: "Предпросмотр возврата",
  manual_review: "Ручная проверка",
  refund_status: "Статус возврата",
};
export const refs = {
  start: ["start"],
  read: ["order", "audit", "warehouse_available"],
  condition: ["refund_requested", "refund_approved", "warehouse_available"],
  response: [
    "order_status",
    "refund_preview",
    "manual_review",
    "refund_status",
  ],
};
export const ports = (kind) =>
  kind === "condition" ? ["yes", "no"] : kind === "response" ? [] : ["next"];
export const portLabel = { yes: "Да", no: "Нет", next: "Далее" };

export function nodeDetails(data) {
  if (!data.agent) {
    const action = {
      start: "Начинает проверку заказа",
      read: "Читает",
      condition: "Проверяет",
      response: "Показывает",
    }[data.kind];
    return {
      description:
        data.kind === "start"
          ? action
          : action + " · " + (labels[data.ref] || data.ref),
      output: "",
    };
  }
  if (data.kind === "start")
    return { description: "Получает сообщение из диалога", output: "text" };
  if (data.kind === "read")
    return {
      description:
        data.query ??
        {
          request: "Читает текст сообщения",
          orders_find_exceptions: "Отбирает заказы с расхождениями",
          order_get: "Загружает заказы магазина",
          payments_get: "Читает статусы оплат",
          stock_get: "Проверяет резервы по заказам",
          refunds_get: "Отбирает обращения на возврат",
          totals: "Собирает итоги проверки",
          warehouse_external: "Запрашивает резервы внешнего склада",
        }[data.ref],
      output: data.ref === "request" ? "text" : "items, summary",
    };
  if (data.kind === "ai")
    return { description: data.prompt, output: "text, data" };
  if (data.kind === "condition")
    return {
      description:
        "Есть записи в " +
        (data.inputs?.records || "выбранном источнике") +
        "?",
      output: "branch",
    };
  return {
    description:
      "Отправляет " + (data.inputs?.answer || "результат") + " в диалог",
    output: "text",
  };
}
