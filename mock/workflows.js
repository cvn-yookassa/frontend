import {
  workflows,
  seedWorkflow,
  selectWorkflow,
  dataSources,
  demoModels,
} from "../src/lib/agent-workflows.js";

export function library(store) {
  return (store.workflows ??= Object.fromEntries(
    workflows.map(({ id }) => [
      id,
      {
        revision: 0,
        graph: null,
        published: seedWorkflow(id),
        preview: null,
      },
    ]),
  ));
}

const fail = (message) => {
  throw Object.assign(new Error(message), { status: 422 });
};
const fields = {
  request: ["text"],
  ai: ["text", "data"],
  read: ["summary", "items"],
  start: ["text"],
};

export function validateWorkflow(graph, models) {
  const nodes = graph?.nodes,
    edges = graph?.edges;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(edges) ||
    nodes.length > 128 ||
    edges.length > 256
  )
    fail("Проверьте размер графа");
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (
    byId.size !== nodes.length ||
    byId.get(graph.entry)?.kind !== "start" ||
    nodes.filter((n) => n.kind === "start").length !== 1
  )
    fail("Нужен один стартовый узел");
  const predecessors = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    if (!byId.has(e.from) || !byId.has(e.to) || e.to === graph.entry)
      fail("Недопустимое соединение");
    predecessors.get(e.to).push(e.from);
  }
  const done = new Map();
  while (done.size < nodes.length) {
    const n = nodes.find(
      (n) =>
        !done.has(n.id) && predecessors.get(n.id).every((id) => done.has(id)),
    );
    if (!n) fail("В графе есть цикл");
    const parents = predecessors.get(n.id);
    if (!parents.length && n.id !== graph.entry)
      fail("Узел не связан со стартом: " + n.id);
    const ancestors = new Set(parents.length ? done.get(parents[0]) : []);
    for (const parent of parents)
      for (const id of ancestors)
        if (!done.get(parent).has(id)) ancestors.delete(id);
    const ports =
      n.kind === "condition"
        ? ["yes", "no"]
        : n.kind === "response"
          ? []
          : ["next"];
    const out = edges.filter((e) => e.from === n.id);
    if (
      out.length !== ports.length ||
      ports.some((p) => out.filter((e) => e.port === p).length !== 1)
    )
      fail("Заполните переходы узла " + n.id);
    if (!["start", "read", "ai", "condition", "response"].includes(n.kind))
      fail("Неизвестный тип узла");
    if (n.kind === "read" && !Object.hasOwn(dataSources, n.ref))
      fail("Выберите источник");
    if (n.kind === "condition" && (n.ref !== "has_cases" || !n.inputs?.records))
      fail("Неизвестное условие");
    if (n.kind === "ai" && (!models.includes(n.model) || !n.prompt?.trim()))
      fail("Для ИИ-узла нужны модель и промпт");
    if (n.kind === "response" && !n.inputs?.answer)
      fail("Выберите вход ответа");
    for (const [key, path] of Object.entries(n.inputs || {})) {
      const [id, field, ...rest] = String(path).split(".");
      const src = byId.get(id);
      if (
        !/^[a-zA-Z_]\w*$/.test(key) ||
        !ancestors.has(id) ||
        rest.length ||
        !(fields[src?.ref] || fields[src?.kind] || []).includes(field)
      )
        fail("Недоступный вход " + key + " узла " + n.id);
    }
    if (n.kind === "ai")
      for (const [, key] of n.prompt.matchAll(/{{\s*(\w+)\s*}}/g))
        if (!Object.hasOwn(n.inputs || {}, key))
          fail("Нет входа " + key + " для промпта");
    done.set(n.id, ancestors.add(n.id));
  }
}

export function runWorkflow(graph, context) {
  const { text, orders, rows, partial, stockConnected } = context;
  const ids = (items) =>
    items.map((o) => o.order_ref || o.order).join(", ") || "нет";
  const summarize = (items, summary) => ({ items, summary });
  const refundOrders = orders.filter(
    (o) => o.expected === "REFUND" && rows.some((r) => r.order_ref === o.order),
  );
  const sources = {
    request: { text },
    orders_find_exceptions: summarize(rows, ids(rows)),
    order_get: summarize(orders, ids(orders)),
    payments_get: summarize(
      orders.map((o) => ({
        order: o.order,
        status: o.payment || o.previous_payment || "неизвестно",
      })),
      "Платежи по заказам " + ids(orders),
    ),
    warehouse_external: summarize(
      stockConnected && !partial
        ? orders.map((o) => ({
            order: o.order,
            reservation: o.reservation || "неизвестно",
          }))
        : [],
      stockConnected && !partial
        ? "Внешний склад: " + ids(orders)
        : "Внешний склад недоступен",
    ),
    stock_get: summarize(
      partial
        ? []
        : orders.map((o) => ({
            order: o.order,
            reservation: o.reservation || "неизвестно",
          })),
      partial
        ? "Склад недоступен"
        : stockConnected
          ? "Внешний склад подключён"
          : "Тестовый склад",
    ),
    refunds_get: summarize(refundOrders, ids(refundOrders)),
    totals: summarize(
      { checked: orders.length, exceptions: rows.length },
      "Проверено: " + orders.length + ", требуют внимания: " + rows.length,
    ),
  };
  const trace = [],
    outputs = new Map();
  let id = graph.entry;
  while (id && trace.length < graph.nodes.length) {
    const n = graph.nodes.find((node) => node.id === id);
    const inputs = Object.fromEntries(
      Object.entries(n.inputs || {}).map(([key, path]) => {
        const [source, field] = path.split(".");
        return [key, outputs.get(source)?.[field]];
      }),
    );
    let output,
      port = "next";
    switch (n.kind) {
      case "start":
        output = { text };
        break;
      case "read":
        output = sources[n.ref];
        break;
      case "ai": {
        const rendered = n.prompt.replace(/{{\s*(\w+)\s*}}/g, (_, key) =>
          typeof inputs[key] === "string"
            ? inputs[key]
            : JSON.stringify(inputs[key]),
        );
        output = {
          text: rendered,
          data:
            n.model === "demo-json"
              ? { ...inputs, result: rendered }
              : rendered,
        };
        break;
      }
      case "condition":
        port =
          Array.isArray(inputs.records) && inputs.records.length ? "yes" : "no";
        output = { branch: port };
        break;
      case "response":
        output = {
          text:
            typeof inputs.answer === "string"
              ? inputs.answer
              : JSON.stringify(inputs.answer),
        };
        break;
    }
    outputs.set(id, output);
    trace.push({
      id,
      kind: n.kind,
      label: n.name || dataSources[n.ref] || n.ref,
      ref: n.ref,
      model: n.model,
      inputs,
      output,
    });
    if (n.kind === "response")
      return {
        path: trace.map((s) => s.id),
        trace,
        answer: output.text,
        outcome_code: "workflow_reply",
      };
    id = graph.edges.find((e) => e.from === id && e.port === port)?.to;
  }
  fail("Сценарий не дошёл до ответа");
}

export function modelIds(store) {
  return [
    ...new Set([
      ...demoModels,
      ...store.providers
        .filter((p) => p.status === "READY")
        .map((p) => p.model_id)
        .filter(Boolean),
    ]),
  ];
}
export function routeRun(store, context) {
  const id = selectWorkflow(context.text),
    flow = library(store)[id].published;
  return {
    id,
    name: workflows.find((w) => w.id === id).name,
    revision: flow.revision,
    ...runWorkflow(flow.definition, context),
  };
}
