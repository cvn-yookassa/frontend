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
