const requirements = {
  refund_requested: "order",
  warehouse_available: "warehouse_available",
  refund_approved: "audit",
};
export function validate(graph, warehouse) {
  const fail = () => {
    throw Object.assign(new Error("INVALID_GRAPH"), { status: 422 });
  };
  if (!graph || graph.nodes.length > 24 || graph.edges.length > 48) fail();
  const map = new Map(graph.nodes.map((n) => [n.id, n]));
  if (
    map.size !== graph.nodes.length ||
    map.get(graph.entry)?.kind !== "start" ||
    graph.nodes.filter((n) => n.kind === "start").length !== 1
  )
    fail();
  const seen = new Set();
  for (const e of graph.edges) if (!map.has(e.from) || !map.has(e.to)) fail();
  function visit(id, path, reads) {
    const n = map.get(id);
    if (!n || path.includes(id)) fail();
    seen.add(id);
    const out = graph.edges.filter((e) => e.from === id);
    const ports =
      n.kind === "condition"
        ? ["yes", "no"]
        : n.kind === "response"
          ? []
          : ["next"];
    if (
      out.length !== ports.length ||
      ports.some((p) => out.filter((e) => e.port === p).length !== 1)
    )
      fail();
    if (
      n.kind === "read" &&
      (!["order", "audit", "warehouse_available"].includes(n.ref) ||
        (n.ref === "warehouse_available" && !warehouse))
    )
      fail();
    if (
      n.kind === "condition" &&
      (!requirements[n.ref] || !reads.includes(requirements[n.ref]))
    )
      fail();
    if (
      n.kind === "response" &&
      ![
        "refund_preview",
        "order_status",
        "manual_review",
        "refund_status",
      ].includes(n.ref)
    )
      fail();
    if (!["read", "condition", "response", "start"].includes(n.kind)) fail();
    for (const e of out)
      visit(e.to, [...path, id], n.kind === "read" ? [...reads, n.ref] : reads);
  }
  visit(graph.entry, [], []);
  if (seen.size !== map.size) fail();
}
export function evaluate(g, order, warehouse, approved) {
  const path = [];
  let at = g.entry;
  while (at && path.length < 24) {
    const n = g.nodes.find((n) => n.id === at);
    path.push(at);
    if (n.kind === "response") return { path, outcome_code: n.ref };
    if (n.kind === "read" && n.ref === "warehouse_available" && !warehouse)
      return { path, outcome_code: "manual_review" };
    const facts = {
      refund_requested: order === "B31",
      warehouse_available: order !== "B32",
      refund_approved: approved,
    };
    const port =
      n.kind === "condition" ? (facts[n.ref] ? "yes" : "no") : "next";
    at = g.edges.find((e) => e.from === n.id && e.port === port)?.to;
  }
  return { path, outcome_code: "manual_review" };
}
