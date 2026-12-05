const orders = "join(', ', orders[].order) || 'нет'";
const reservations =
  "orders[].{order: order, reservation: reservation || 'неизвестно'}";

export const readTemplates = {
  request: "{text: request}",
  orders_find_exceptions:
    "{items: exceptions,\n summary: join(', ', exceptions[].order_ref) || 'нет'}",
  order_get: "{items: orders,\n summary: " + orders + "}",
  payments_get:
    "{items: orders[].{order: order, status: payment || previous_payment || 'неизвестно'},\n summary: join('', ['Платежи по заказам ', " +
    orders +
    "])}",
  refunds_get:
    "orders[?expected == 'REFUND'] | {items: @, summary: join(', ', [].order) || 'нет'}",
  totals:
    "{items: {checked: length(orders), exceptions: length(exceptions)},\n summary: join('', ['Проверено: ', to_string(length(orders)), ', требуют внимания: ', to_string(length(exceptions))])}",
  stock_get:
    "{items: " +
    reservations +
    ",\n summary: partial && 'Склад недоступен' || (connected && 'Внешний склад подключён' || 'Тестовый склад')}",
  warehouse_external:
    "{items: " +
    reservations +
    ",\n summary: available && join('', ['Внешний склад: ', " +
    orders +
    "]) || 'Внешний склад недоступен'}",
};
