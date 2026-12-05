export const defaultTriage = {
  version: 1,
  entry: "start",
  nodes: [
    { id: "start", kind: "start", ref: "start" },
    { id: "order", kind: "read", ref: "order" },
    { id: "q", kind: "condition", ref: "refund_requested" },
    { id: "yes", kind: "response", ref: "refund_preview" },
    { id: "no", kind: "response", ref: "order_status" },
  ],
  edges: [
    { from: "start", port: "next", to: "order" },
    { from: "order", port: "next", to: "q" },
    { from: "q", port: "yes", to: "yes" },
    { from: "q", port: "no", to: "no" },
  ],
};
