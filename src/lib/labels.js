// One vocabulary for every card, so the same object reads the same everywhere.
export const roles = {
  owner: "Владелец",
  manager: "Менеджер",
  viewer: "Наблюдатель",
};
export const access = {
  owner: "Подтверждает операции, видит журнал и настраивает магазин",
  manager: "Разбирает заказы и готовит операции в пределах лимита",
  viewer: "Читает заказы, факты и сводки без изменений",
};
export const reasons = {
  PAYMENT_MISSING: "Ожидает оплаты",
  STORE_STATUS_DIFFERS: "Расхождение статусов",
  REFUND_REQUESTED: "Запрошен возврат",
  MANUAL_REVIEW: "Ручная проверка",
};
export const sources = {
  orders: "Магазин",
  payments: "Платёж",
  stock: "Склад",
};
export const facts = {
  ORDER_FOUND: "Заказ найден",
  STORE_WAITING: "Ожидает оплату",
  PAYMENT_CANCELED: "Попытка оплаты отменена",
  PAYMENT_SUCCEEDED: "Оплата получена",
  MATCH_VERIFIED: "Платёж связан с заказом",
  RESERVATION_ACTIVE: "Бронь действует",
  STOCK_UNAVAILABLE: "Нет остатка",
};
// Facts that contradict each other or block the order are drawn as problems.
export const problemFacts = new Set([
  "STORE_WAITING",
  "PAYMENT_CANCELED",
  "STOCK_UNAVAILABLE",
]);
// Button text names the concrete effect of the click.
export const actions = {
  ISSUE_PAYMENT: "Создать платёжную ссылку",
  ISSUE_INVOICE: "Выставить счёт",
  FIX_ORDER: "Отметить заказ оплаченным",
  REFUND: "Подготовить возврат",
  SEND_MESSAGE: "Подготовить письмо",
};
export const operations = {
  REFUND: "Возврат",
  FIX_ORDER: "Исправление статуса",
  ISSUE_PAYMENT: "Платёжная ссылка",
  ISSUE_INVOICE: "Счёт",
  SEND_MESSAGE: "Письмо покупателю",
};
export const approve = {
  REFUND: "Подтвердить возврат",
  FIX_ORDER: "Подтвердить исправление статуса",
  ISSUE_PAYMENT: "Подтвердить создание ссылки",
  ISSUE_INVOICE: "Подтвердить выставление счёта",
  SEND_MESSAGE: "Подтвердить отправку сообщения",
};
export const states = {
  PREPARED: "Ждёт подтверждения",
  APPROVED: "Подтверждено",
  SENDING: "Отправляется",
  SUBMITTED: "Обрабатывается",
  UNKNOWN: "Исход уточняется",
  SUCCEEDED: "Выполнено",
  FAILED: "Отклонено исполнителем",
  REJECTED: "Отменено",
  EXPIRED: "Срок истёк",
};
export const receipts = {
  available: "зарегистрирован",
  empty: "пока отсутствует",
  stale: "данные устарели",
  unavailable: "источник недоступен",
};
export const delivery = {
  DELIVERED: "доставлено",
  PENDING: "ожидается",
  FAILED: "не удалось доставить",
};
export const errors = {
  SESSION_CONTEXT_CHANGED: "Сессия обновилась. Проверьте магазин и повторите действие.",
  CSRF_INVALID: "Сессия обновилась. Обновите страницу и повторите действие.",
  APPROVER_REQUIRED: "Нужно подтверждение владельца магазина.",
  VERSION_CHANGED: "Данные заказа изменились. Откройте заказ заново.",
  OBJECT_NOT_FOUND: "Объект недоступен.",
  INTENT_EXPIRED: "Срок подтверждения истёк. Подготовьте операцию заново.",
  INVALID_FIELD: "Проверьте введённое значение.",
};
export const rub = (minor) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(minor / 100);
export const time = (iso) =>
  new Date(iso).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" });
export const dateTime = (iso) =>
  new Date(iso).toLocaleString("ru", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
