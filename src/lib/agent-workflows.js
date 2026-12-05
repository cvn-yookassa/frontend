export const workflows = [
  { id: "operations", name: "Разбор заказов" },
  { id: "refunds", name: "Разбор возвратов" },
  { id: "overview", name: "Сводка магазина" },
];
export const dataSources = {
  request: "Запрос пользователя",
  orders_find_exceptions: "Проблемные заказы",
  order_get: "Заказы магазина",
  payments_get: "Статусы платежей",
  stock_get: "Остатки склада",
  refunds_get: "Обращения на возврат",
  warehouse_external: "Внешний склад (MCP)",
  totals: "Итоги разбора",
};
export const demoModels = ["demo-text", "demo-json"];

export function seedWorkflow(id) {
  const focus =
    id === "refunds" ? "Возвраты" : id === "overview" ? "Сводка" : "Заказы";
  const nodes = [],
    edges = [],
    layout = [];
  function node(id, kind, ref, x, y = 0, settings = {}) {
    // Fold the acquisition chain back across the canvas; reserve two lanes for the decision.
    let col = x,
      row = 0,
      receive = "left",
      emit = "right";
    if (x === 4) emit = "bottom";
    if (x >= 5 && x <= 9) {
      col = 9 - x;
      row = 1;
      receive = x === 5 ? "top" : "right";
      emit = x === 9 ? "bottom" : "left";
    }
    if (x >= 10) {
      col = x - 9;
      row = y < 0 ? 2 : 3;
    }
    nodes.push({ id, kind, ref, receive, emit, ...settings });
    layout.push({ node_id: id, x: col * 268, y: row * 172 });
  }
  function link(from, to, port = "next") {
    edges.push({ from, port, to });
  }
  function ai(id, name, prompt, inputs, x, y = 0, model = "demo-text") {
    node(id, "ai", "generate", x, y, { name, model, prompt, inputs });
  }
  node("start", "start", "start", 0);
  const reads = [
    "request",
    "orders_find_exceptions",
    "order_get",
    "payments_get",
    "stock_get",
    "refunds_get",
    "totals",
  ];
  reads.forEach((ref, i) => {
    node(ref, "read", ref, i + 1);
    link(i ? reads[i - 1] : "start", ref);
  });
  ai(
    "facts",
    "Собрать факты",
    "{{summary}}. {{payments}}. {{stock}}.",
    {
      summary: "totals.summary",
      query: "request.text",
      payments: "payments_get.summary",
      stock: "stock_get.summary",
    },
    8,
    0,
    "demo-json",
  );
  link("totals", "facts");
  node("check", "condition", "has_cases", 9, 0, {
    inputs: {
      records:
        (id === "refunds" ? "refunds_get" : "orders_find_exceptions") +
        ".items",
    },
  });
  link("facts", "check");
  let source =
    id === "refunds"
      ? "refunds_get.summary"
      : id === "overview"
        ? "facts.text"
        : "orders_find_exceptions.summary";
  ai(
    "analysis",
    "Подготовить вывод",
    focus + ": {{evidence}}",
    { evidence: source },
    10,
    -1,
  );
  ai(
    "empty",
    "Объяснить пустой результат",
    "По выбранному запросу заказов для разбора нет.",
    {},
    10,
    1,
  );
  link("check", "analysis", "yes");
  link("check", "empty", "no");
  for (const [i, from] of ["analysis", "empty"].entries()) {
    node("reply_" + from, "response", "workflow_reply", 11, i ? 1 : -1, {
      inputs: { answer: from + ".text" },
    });
    link(from, "reply_" + from);
  }
  return {
    revision: 1,
    definition: { version: 2, entry: "start", nodes, edges },
    layout,
  };
}

export function selectWorkflow(text) {
  if (/возврат|верн(уть|ите)|вернуть|refund/i.test(text)) return "refunds";
  if (/сводк|дашборд|сколько|итог|отч[её]т/i.test(text)) return "overview";
  return "operations";
}
