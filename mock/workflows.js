import jmespath from "jmespath";
import { readTemplates } from "../src/lib/read-templates.js";
import {
  workflows,
  seedWorkflow,
  selectWorkflow,
  dataSources,
  demoModels,
} from "../src/lib/agent-workflows.js";

export function library(store) {
  return (store.workflows ??= Object.fromEntries(
    workflows.map(({ id, name }) => [
      id,
      {
        name,
        phrases: [],
        metaRevision: 1,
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
    if (n.kind === "read" && n.query != null) {
      try {
        jmespath.compile(n.query);
      } catch (error) {
        fail("Проверьте выражение чтения узла " + n.id + ": " + error.message);
      }
    }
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

function sourceInput(ref, { text, orders, rows, partial, stockConnected }) {
  switch (ref) {
    case "request":
      return { request: text };
    case "orders_find_exceptions":
      return { exceptions: rows };
    case "totals":
      return { orders, exceptions: rows };
    case "refunds_get":
      return {
        orders: orders.filter((o) => rows.some((r) => r.order_ref === o.order)),
      };
    case "warehouse_external":
      return {
        orders: stockConnected && !partial ? orders : [],
        available: !!stockConnected && !partial,
      };
    case "stock_get":
      return {
        orders: partial ? [] : orders,
        partial: !!partial,
        connected: !!stockConnected,
      };
    default:
      return { orders };
  }
}
export function evaluateRead(node, context) {
  if (!Object.hasOwn(readTemplates, node.ref))
    fail("Выберите источник чтения.");
  const expression = node.query ?? readTemplates[node.ref];
  if (
    typeof expression !== "string" ||
    !expression.trim() ||
    expression.length > 8192
  )
    fail("Введите выражение JMESPath длиной до 8192 символов.");
  const input = sourceInput(node.ref, context);
  let output;
  try {
    output = jmespath.search(input, expression);
  } catch (error) {
    fail("Ошибка выражения JMESPath: " + error.message);
  }
  if (
    node.ref === "request"
      ? typeof output?.text !== "string"
      : !output || typeof output.summary !== "string" || output.items == null
  ) {
    fail(
      node.ref === "request"
        ? "Чтение должно вернуть объект с текстовым полем text."
        : "Чтение должно вернуть объект с полями items и summary (текст).",
    );
  }
  return { input, output };
}
export function runWorkflow(graph, context) {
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
        output = { text: context.text };
        break;
      case "read":
        output = evaluateRead(n, context).output;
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
export function matchPhrase(store, text) {
  const query = text.trim().toLocaleLowerCase("ru");
  const candidates = Object.entries(library(store)).flatMap(([id, record]) =>
    (record.published?.phrases || [])
      .filter((word) => query.includes(word))
      .map((word) => ({ id, length: word.length })),
  );
  return candidates.sort(
    (a, b) => b.length - a.length || a.id.localeCompare(b.id),
  )[0]?.id;
}
export function blankWorkflow() {
  return {
    revision: 1,
    layout: [
      { node_id: "start", x: 0, y: 0 },
      { node_id: "analysis", x: 265, y: 0 },
      { node_id: "reply", x: 530, y: 0 },
    ],
    definition: {
      version: 2,
      entry: "start",
      nodes: [
        { id: "start", kind: "start", ref: "start" },
        {
          id: "analysis",
          kind: "ai",
          ref: "generate",
          name: "Обработать запрос",
          model: "demo-text",
          prompt: "{{message}}",
          inputs: { message: "start.text" },
        },
        {
          id: "reply",
          kind: "response",
          ref: "workflow_reply",
          inputs: { answer: "analysis.text" },
        },
      ],
      edges: [
        { from: "start", port: "next", to: "analysis" },
        { from: "analysis", port: "next", to: "reply" },
      ],
    },
  };
}
export function routeRun(store, context) {
  const id = matchPhrase(store, context.text) || selectWorkflow(context.text),
    flow = library(store)[id].published;
  return {
    id,
    name:
      flow.name ||
      workflows.find((w) => w.id === id)?.name ||
      library(store)[id].name,
    revision: flow.revision,
    ...runWorkflow(flow.definition, context),
  };
}
