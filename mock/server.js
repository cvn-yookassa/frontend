import {
  library,
  matchPhrase,
  blankWorkflow,
  modelIds,
  validateWorkflow,
  runWorkflow,
  evaluateRead,
  routeRun,
} from "./workflows.js";
import { validate, evaluate } from "./flow.js";
import { randomUUID as id } from "node:crypto";
import { readFileSync } from "node:fs";
const fixture = JSON.parse(
  readFileSync(new URL("../src/lib/fixtures.json", import.meta.url)),
);
const example = (k) =>
  structuredClone(fixture.http_examples.find((x) => x.id === k).response);
const sessions = new Map(),
  stores = new Map();
const roleNames = ["manager", "owner", "viewer"];
const tenants = ["alpha", "beta"];
const keys = tenants.flatMap((t) => roleNames.map((r) => t + "-" + r));
const label = (t) => (t === "alpha" ? "Alpha Fashion" : "Beta Gadgets");
function store(t) {
  if (!stores.has(t))
    stores.set(t, {
      runs: {},
      intents: {},
      audit: [],
      commands: [],
      fixed: new Set(),
      policy: { depth: 10, version: 1 },
      skill: {
        id: "warehouse",
        package: "warehouse-availability@1.0.0",
        draft_revision: 0,
        active_revision: null,
        capability_version: 1,
        checked: false,
      },
      providers: [],
      binding: 1,
      graph: null,
      published: null,
      revision: 0,
    });
  return stores.get(t);
}
function fault(status, code) {
  throw Object.assign(new Error(code), { status });
}
function session(s) {
  return {
    active_tenant: s.t,
    last_run_id: s.lastRuns?.[s.t],
    session_epoch: s.epoch,
    session_ref: s.sessionRef,
    role: s.role,
    csrf_token: s.csrf,
    environment: "demo",
    memberships: tenants.map((t) => ({
      tenant_ref: t,
      label: label(t),
      role: s.role,
    })),
  };
}
function dispatch(s, path, method, b, h, q) {
  const d = store(s.t),
    owner = s.role === "owner",
    can = s.role !== "viewer",
    write = method !== "GET",
    now = new Date().toISOString();
  if (path === "/v1/session") return session(s);
  if (write) {
    if (h["x-csrf-token"] !== s.csrf) fault(403, "CSRF_INVALID");
    if (!h["x-session-epoch"]) fault(428, "SESSION_EPOCH_REQUIRED");
    if (Number(h["x-session-epoch"]) !== s.epoch)
      fault(409, "SESSION_CONTEXT_CHANGED");
  }
  if (path === "/v1/session/switch") {
    if (!tenants.includes(b.target_tenant_ref)) fault(404, "OBJECT_NOT_FOUND");
    s.t = b.target_tenant_ref;
    s.epoch++;
    return session(s);
  }
  if (
    path.startsWith("/v1/ai/") ||
    path.startsWith("/v1/skills") ||
    path.startsWith("/v1/profiles") ||
    path.includes("/response-flows") ||
    path === "/v1/audit" ||
    path.endsWith("/policy") ||
    path.includes("/connections")
  )
    if (!owner) fault(403, "APPROVER_REQUIRED");
  const matchVersion = (v, initial = false) => {
    if (initial && !v && h["if-none-match"] === "*") return;
    if (h["if-match"] !== '"' + v + '"') fault(412, "VERSION_CHANGED");
  };
  if (write) {
    if (path === "/v1/evidence/policy") matchVersion(d.policy.version);
    if (path === "/v1/profiles") matchVersion(d.profile?.version || 0, true);
    if (path === "/v1/ai/active-provider") matchVersion(d.binding);
    if (path === "/v1/skills/warehouse/draft")
      matchVersion(d.skill.draft_revision, true);
    if (/\/skills\/warehouse\/(enable|disable)$/.test(path))
      matchVersion(d.skill.capability_version);
    if (path.endsWith("/order_triage/draft")) matchVersion(d.revision, true);
  }
  const orders = fixture.scenarios.filter((x) => x.tenant === s.t);
  const rows = orders
    .filter(
      (o) =>
        o.expected !== "CLEAR" &&
        !d.fixed.has(o.order) &&
        (o.expected ||
          (d.published &&
            evaluate(
              d.published.definition,
              o.order,
              d.skill.active_revision,
              false,
            ).outcome_code === "manual_review")),
    )
    .map((o) => ({
      case_id: "case_" + o.order.toLowerCase(),
      order_ref: o.order,
      reason_codes: [
        {
          ISSUE_PAYMENT: "PAYMENT_MISSING",
          REFUND: "REFUND_REQUESTED",
          FIX_ORDER: "STORE_STATUS_DIFFERS",
        }[o.expected] || "MANUAL_REVIEW",
      ],
    }));
  if (path === "/v1/runs" && !write) {
    if (!d.seeded) {
      d.seeded = true;
      for (const [i, name] of [
        "Разбор проблемных заказов",
        "Сверка платёжных статусов",
        "Сводка магазина",
      ].entries()) {
        const r = example("alpha_complete");
        const stamp = Date.now() - (i + 1) * 3600000;
        r.run_id = id();
        r.cases = rows;
        r.totals = {
          eligible_orders: orders.length,
          checked_orders: orders.length,
          exception_orders: rows.length,
        };
        if (s.t === "beta")
          r.comparison = { source: "unavailable", pair_count: 0 };
        d.runs[r.run_id] = { run: r, at: stamp, name };
      }
    }
    return Object.values(d.runs)
      .sort((a, b) => b.at - a.at)
      .map((r) => ({
        id: r.run.run_id,
        name: r.name || "Разбор заказов",
        time: new Date(r.at).toLocaleTimeString("ru", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      }));
  }
  if (path === "/v1/runs") {
    if (b.command_id) {
      const cmd = d.commands.find(
        (c) =>
          c.command_id === b.command_id &&
          (c.scope === "shared" || c.member === s.role),
      );
      if (!cmd) fault(404, "OBJECT_NOT_FOUND");
      b = { ...b, period: cmd.period_rule, filters: cmd.filters };
    }
    const run = example("alpha_complete");
    Object.assign(run, {
      run_id: id(),
      snapshot_ref: id(),
      cases: rows,
      totals: {
        eligible_orders: orders.length,
        checked_orders: orders.length,
        exception_orders: rows.length,
      },
      evidence_limit: d.policy.depth,
      evidence_policy_version: d.policy.version,
      before_seq: d.audit.length + 1,
    });
    if (s.t === "beta")
      run.comparison = { source: "unavailable", pair_count: 0 };
    const started = Date.now();
    run.events = ["orders_find_exceptions", "order_get", "stock_get"].flatMap(
      (stage_code, i) =>
        [
          "running",
          stage_code === "stock_get" && s.partial ? "failed" : "done",
        ].map((status, j) => ({
          seq: i * 2 + j + 1,
          call_id: String(i),
          stage_code,
          status,
          server: "OrderRescue · демо",
          occurred_at: new Date(started + i * 720 + j * 540).toISOString(),
        })),
    );
    if (b.filters?.reason_codes?.length) {
      run.cases = run.cases.filter((c) =>
        c.reason_codes.some((r) => b.filters.reason_codes.includes(r)),
      );
    }
    if (b.period === "yesterday") {
      run.cases = [];
      run.totals = {
        eligible_orders: 0,
        checked_orders: 0,
        exception_orders: 0,
      };
      run.comparison = { source: "unavailable", pair_count: 0 };
    }
    run.last_seq = run.events.length;
    for (const source of run.source_coverage) source.checked_at = now;
    if (s.partial) {
      run.totals.checked_orders = Math.max(0, run.totals.eligible_orders - 1);
      run.comparison = { source: "unavailable", pair_count: 0 };
      run.run_state = "PARTIAL";
      run.source_coverage[2].status = "unavailable";
    }
    if (typeof b.request_text === "string") {
      const query = b.request_text;
      const orderRef = query.match(/\b[ab]\d{2}\b/i)?.[0]?.toUpperCase();
      const matching = orderRef
        ? orders.filter((o) => o.order === orderRef)
        : orders;
      const flow = routeRun(d, {
        text: query,
        orders: b.period === "yesterday" ? [] : matching,
        rows: run.cases.filter((c) => !orderRef || c.order_ref === orderRef),
        partial: s.partial,
        stockConnected: !!d.skill.active_revision,
      });
      run.workflow = { id: flow.id, name: flow.name, revision: flow.revision };
      run.workflow_answer = flow.answer;
      run.events = flow.trace
        .filter((n) => n.kind === "ai" || n.kind === "read")
        .flatMap((n, i) =>
          [
            "running",
            (n.ref === "stock_get" && s.partial) ||
            (n.ref === "warehouse_external" &&
              (s.partial || !d.skill.active_revision))
              ? "failed"
              : "done",
          ].map((status, j) => ({
            seq: i * 2 + j + 1,
            call_id: n.id,
            stage_code: n.ref,
            status,
            step_label: n.label,
            model: n.model,
            server:
              n.kind === "read" &&
              [
                "order_get",
                "stock_get",
                "orders_find_exceptions",
                "warehouse_external",
              ].includes(n.ref)
                ? "OrderRescue · демо"
                : undefined,
            occurred_at: new Date(started + i * 175 + j * 135).toISOString(),
          })),
        );
      run.last_seq = run.events.length;
    }
    d.runs[run.run_id] = { run, at: Date.now() };
    (s.lastRuns ||= {})[s.t] = run.run_id;
    return { run_id: run.run_id, state: "QUEUED", poll_after_ms: 400 };
  }
  if (path.endsWith("/benchmark-pairs")) {
    const r = d.runs[path.split("/")[3]]?.run;
    if (!r || r.snapshot_ref !== b.snapshot_ref)
      fault(409, "SNAPSHOT_MISMATCH");
    if (!can || b.manual.active_seconds <= 0 || b.assisted.active_seconds <= 0)
      fault(422, "INVALID_FIELD");
    const delta = b.manual.active_seconds - b.assisted.active_seconds;
    r.comparison = {
      ...b,
      source: "operator_entered",
      pair_count: 1,
      delta_seconds: delta,
      reduction_pct: Math.round((delta * 100) / b.manual.active_seconds),
    };
    return { pair_id: id(), source: "operator_entered" };
  }
  if (path === "/v1/dashboard/revisions") {
    if (!owner) fault(403, "APPROVER_REQUIRED");
    if (d.dash && h["if-match"] !== '"' + d.dash.revision + '"')
      fault(412, "VERSION_CHANGED");
    d.dash = {
      revision: (d.dash?.revision || 0) + 1,
      spec: b.spec,
      dashboard_id: "dash_" + s.t,
    };
    return d.dash;
  }
  if (path.startsWith("/v1/runs/")) {
    const record = d.runs[path.split("/")[3]];
    if (!record) fault(404, "OBJECT_NOT_FOUND");
    const final = record.run;
    if (!final.events.some((e) => e.call_id)) return final;
    const nowMs = Date.now();
    const events = final.events.filter(
      (e) => Date.parse(e.occurred_at) <= nowMs,
    );
    const elapsed = nowMs - Date.parse(final.events.at(-1).occurred_at);
    const parts = [
      `Проверено заказов: ${final.totals.checked_orders}. `,
      `Требуют внимания: ${final.totals.exception_orders}.`,
    ];
    if (final.workflow_answer) parts.push(" " + final.workflow_answer);
    if (final.run_state === "PARTIAL") parts.push(" Данные склада недоступны.");
    const answer_text = parts
      .slice(0, Math.max(0, Math.floor(elapsed / 320)))
      .join("");
    if (elapsed >= (parts.length + 1) * 320) return { ...final, answer_text };
    return {
      ...final,
      run_state: "RUNNING",
      events,
      last_seq: events.at(-1)?.seq || 0,
      cases: [],
      source_coverage: [],
      answer_text,
    };
  }
  if (path === "/v1/dashboard") {
    const r = d.runs[q.get("run_id")]?.run;
    if (!r) fault(404, "OBJECT_NOT_FOUND");
    return {
      ...example("dashboard_example"),
      revision: 0,
      ...d.dash,
      run_id: r.run_id,
      totals: r.totals,
      comparison: r.comparison,
      source_coverage: r.source_coverage,
    };
  }
  if (path.startsWith("/v1/cases/")) {
    const o = orders.find(
      (x) => "case_" + x.order.toLowerCase() === path.split("/")[3],
    );
    if (!o) fault(404, "OBJECT_NOT_FOUND");
    const firstRef = "rr_" + o.order + "_1";
    const secondRef = o.order === "B31" && d.secondRequest ? "rr_B31_2" : null;
    const refundRef = b.refund_request_ref || secondRef || firstRef;
    if (
      b.type === "REFUND" &&
      refundRef !== firstRef &&
      refundRef !== secondRef
    )
      fault(422, "INVALID_FIELD");
    const remaining =
      (o.amount_minor || 0) -
      Object.values(d.intents)
        .filter(
          (i) =>
            i.order === o.order &&
            i.type === "REFUND" &&
            ["APPROVED", "SUBMITTED", "UNKNOWN", "SUCCEEDED"].includes(
              i.intent_state,
            ),
        )
        .reduce((a, i) => a + i.amount, 0);
    const relevant = (i) =>
      i.type !== "REFUND" || i.refund_request_ref === refundRef;
    const allowed =
      can &&
      !d.fixed.has(o.order) &&
      !(s.partial && o.order === "A17") &&
      o.expected &&
      o.expected !== "CLEAR"
        ? [
            o.expected,
            ...(o.expected === "ISSUE_PAYMENT" ? ["ISSUE_INVOICE"] : []),
          ]
        : [];
    const prior = Object.values(d.intents).find(
      (i) =>
        i.order === o.order &&
        relevant(i) &&
        !["REJECTED", "EXPIRED"].includes(i.intent_state),
    );
    if (
      path.endsWith("/receipts") &&
      s.receiptState &&
      s.receiptState !== "available"
    )
      return {
        state: s.receiptState,
        items: [],
        checked_at: now,
        reason_code: null,
      };
    if (path.endsWith("/receipts")) {
      const object = q.get("object_ref"),
        checked = Object.values(d.intents).find(
          (i) =>
            i.order === o.order &&
            i.object_ref === object &&
            i.type === "REFUND" &&
            i.intent_state === "SUCCEEDED",
        );
      const payment =
        object === "pay_" + o.order &&
        (o.expected === "REFUND" || o.payment === "succeeded");
      return {
        state: checked || payment ? "available" : "empty",
        items:
          checked || payment
            ? [
                {
                  receipt_ref: "rc_" + object,
                  object_ref: object,
                  status: "succeeded",
                  kind: checked ? "refund" : "payment",
                },
              ]
            : [],
        checked_at: now,
      };
    }
    if (path.endsWith("/intents")) {
      if (!can) fault(403, "APPROVER_REQUIRED");
      if (b.expected_case_version !== 8) fault(412, "VERSION_CHANGED");
      const same = Object.values(d.intents).find(
        (i) =>
          i.order === o.order &&
          relevant(i) &&
          (i.type === b.type ||
            (["ISSUE_PAYMENT", "ISSUE_INVOICE"].includes(i.type) &&
              ["ISSUE_PAYMENT", "ISSUE_INVOICE"].includes(b.type))) &&
          !["REJECTED", "EXPIRED"].includes(i.intent_state),
      );
      if (same) return view(same);
      if (
        !allowed.includes(b.type) &&
        !(
          b.type === "SEND_MESSAGE" &&
          prior?.intent_state === "SUCCEEDED" &&
          ["ISSUE_PAYMENT", "ISSUE_INVOICE"].includes(prior.type)
        )
      )
        fault(422, "CAPABILITY_OFF");

      const amount =
        b.type === "REFUND"
          ? b.mode === "full"
            ? remaining
            : b.requested_minor
          : o.amount_minor;
      if (
        b.type === "REFUND" &&
        o.order === "B31" &&
        ![d.secondRequest ? 600000 : 90000, remaining].includes(amount)
      )
        fault(422, "INVALID_FIELD");
      if (
        b.type === "REFUND" &&
        (!Number.isInteger(amount) ||
          amount <= 0 ||
          amount > remaining ||
          b.payment_ref !== "pay_" + o.order ||
          b.refund_request_ref !== refundRef)
      )
        fault(422, "INVALID_FIELD");
      const i = {
        intent_id: id(),
        order: o.order,
        refund_request_ref: b.refund_request_ref,
        type: b.type,
        amount,
        version: 1,
        eligible_role:
          b.type === "REFUND" &&
          (s.t === "beta" ||
            amount >
              (d.profile?.settings?.refund_policy?.manager_limit_minor ??
                500000))
            ? "owner"
            : "manager",
        profile_version: d.profile?.version || 0,
        intent_state: "PREPARED",
        expires_at: new Date(Date.now() + 900000).toISOString(),
        preview: {
          order_ref: o.order,
          type: b.type,
          amount_minor: amount,
          currency: "RUB",
          ...(b.type === "SEND_MESSAGE"
            ? {
                template_id: b.template_id,
                channel: "Электронная почта",
                safe_text:
                  "Платёжная ссылка для заказа " + o.order + " готова.",
              }
            : {}),
        },
      };
      d.intents[i.intent_id] = i;
      return view(i);
    }
    const flow = d.published
      ? evaluate(
          d.published.definition,
          o.order,
          d.skill.active_revision,
          !!prior &&
            ["APPROVED", "SUBMITTED", "UNKNOWN", "SUCCEEDED"].includes(
              prior.intent_state,
            ),
        )
      : null;
    return {
      flow_path: flow?.path,
      flow_outcome: flow?.outcome_code,
      case_id: "case_" + o.order.toLowerCase(),
      case_version: 8,
      order_ref: o.order,
      possible_actions: flow?.outcome_code === "manual_review" ? [] : allowed,
      reason_codes:
        rows.find((r) => r.order_ref === o.order)?.reason_codes || [],
      checked_at: now,
      facts: [
        {
          fact_ref: "order",
          source: "orders",
          fact_code:
            o.store_payment === "waiting" ? "STORE_WAITING" : "ORDER_FOUND",
          checked_at: now,
        },
        ...(o.amount_minor || o.payment
          ? [
              {
                fact_ref: "payment",
                source: "payments",
                fact_code:
                  o.previous_payment === "canceled"
                    ? "PAYMENT_CANCELED"
                    : "PAYMENT_SUCCEEDED",
                object_ref: "pay_" + o.order,
                amount_minor: o.amount_minor,
                currency: "RUB",
                checked_at: now,
              },
            ]
          : []),
        ...(o.correlation
          ? [
              {
                fact_ref: "correlation",
                source: "payments",
                fact_code: "MATCH_VERIFIED",
                checked_at: now,
              },
            ]
          : []),
        ...(o.reservation || (o.order === "B32" && d.skill.active_revision)
          ? [
              {
                fact_ref: "stock",
                source: "stock",
                fact_code: o.reservation
                  ? "RESERVATION_ACTIVE"
                  : "STOCK_UNAVAILABLE",
                checked_at: now,
              },
            ]
          : []),
      ],
      refund_requests:
        o.expected === "REFUND"
          ? [firstRef, ...(secondRef ? [secondRef] : [])].map((ref) => ({
              payment_ref: "pay_" + o.order,
              refund_request_ref: ref,
              available_minor: remaining,
              requested_minor: ref === firstRef ? o.requested_minor : 600000,
              currency: "RUB",
              existing_intent_id: Object.values(d.intents).find(
                (i) =>
                  i.refund_request_ref === ref &&
                  !["REJECTED", "EXPIRED"].includes(i.intent_state),
              )?.intent_id,
            }))
          : [],
      subject:
        s.t === "beta" && o.order === "B31"
          ? example(can ? "beta_manager_case" : "beta_viewer_case").subject
          : { customer: { state: "hidden" }, phone: { state: "hidden" } },
      ui: { ui_version: "ui.v1", component: "fact_card" },
      existing_intent_id: secondRef ? undefined : prior?.intent_id,
    };
  }
  function view(i) {
    const token = s.csrf + "-" + i.intent_id + "-" + i.version;
    const eligible =
      can &&
      (owner || i.eligible_role === "manager") &&
      i.intent_state === "PREPARED";
    return {
      ...i,
      observed_at: i.observed_at || now,
      action_token: eligible ? token : undefined,
      ui: {
        ui_version: "ui.v1",
        component: "action_card",
        case_id: "case_" + i.order.toLowerCase(),
        primary_action: eligible
          ? {
              kind: "approve_intent",
              intent_id: i.intent_id,
              intent_version: i.version,
              action_token: token,
              label: {
                REFUND: "Подтвердить возврат",
                FIX_ORDER: "Подтвердить исправление статуса",
                ISSUE_PAYMENT: "Подтвердить создание ссылки",
                ISSUE_INVOICE: "Подтвердить выставление счёта",
                SEND_MESSAGE: "Подтвердить отправку сообщения",
              }[i.type],
              expires_at: i.expires_at,
            }
          : undefined,
      },
    };
  }
  if (path.startsWith("/v1/intents/")) {
    const i = d.intents[path.split("/")[3]];
    if (!i) fault(404, "OBJECT_NOT_FOUND");
    if (i.intent_state === "PREPARED" && Date.parse(i.expires_at) < Date.now())
      i.intent_state = "EXPIRED";
    if (write) {
      if (!can) fault(403, "APPROVER_REQUIRED");
      if (path.endsWith("/approve") || path.endsWith("/reject")) {
        if (h["if-match"] !== '"' + i.version + '"')
          fault(412, "VERSION_CHANGED");
        if (i.intent_state === "EXPIRED") fault(410, "INTENT_EXPIRED");
        if (i.intent_state !== "PREPARED") fault(409, "INTENT_CONFLICT");
        if (path.endsWith("/reject")) i.intent_state = "REJECTED";
        else {
          if (i.profile_version !== (d.profile?.version || 0))
            fault(412, "VERSION_CHANGED");
          if (!view(i).action_token || view(i).action_token !== b.action_token)
            fault(403, "APPROVER_REQUIRED");
          i.intent_state = s.unknown ? "UNKNOWN" : "APPROVED";
          i.at = Date.now();
        }
      } else if (path.endsWith("/reconcile") && i.intent_state === "UNKNOWN") {
        if (s.ambiguous) i.next_action = "manual_review";
        else {
          i.next_action = null;
          i.intent_state = "SUBMITTED";
          i.at = Date.now() - 700;
        }
      }
      i.version++;
      i.observed_at = now;
      d.audit.push({
        seq: d.audit.length + 1,
        event_code: i.intent_state,
        refund_request_ref: i.refund_request_ref,
        trace_id: id(),
        actor_role: s.role,
        intent_id: i.intent_id,
        case_id: "case_" + i.order.toLowerCase(),
        occurred_at: now,
      });
    }
    if (!write && ["APPROVED", "SUBMITTED"].includes(i.intent_state)) {
      const elapsed = Date.now() - i.at;
      if (elapsed > 1400) {
        i.intent_state = "SUCCEEDED";
        i.version++;
        d.audit.push({
          seq: d.audit.length + 1,
          event_code: "SUCCEEDED",
          case_id: "case_" + i.order.toLowerCase(),
          intent_id: i.intent_id,
          refund_request_ref: i.refund_request_ref,
          occurred_at: now,
          trace_id: id(),
        });
        i.provider_state = ["ISSUE_PAYMENT", "ISSUE_INVOICE"].includes(i.type)
          ? "pending"
          : "succeeded";
        i.object_ref = "obj_" + i.intent_id;
        if (i.type === "SEND_MESSAGE") i.delivery_state = "DELIVERED";
        if (["FIX_ORDER", "REFUND"].includes(i.type)) d.fixed.add(i.order);
      } else if (elapsed > 500) {
        i.intent_state = "SUBMITTED";
        i.provider_state = "pending";
      }
    }
    return view(i);
  }
  if (path === "/v1/commands") {
    if (write) {
      if (!can) fault(403, "APPROVER_REQUIRED");
      if (b.scope === "shared" && !owner) fault(403, "APPROVER_REQUIRED");
      d.commands.push({ ...b, member: s.role, command_id: id() });
    }
    return write
      ? d.commands.at(-1)
      : d.commands.filter((c) => c.scope === "shared" || c.member === s.role);
  }
  if (path === "/v1/audit") return { events: d.audit, next_cursor: null };
  if (path.endsWith("/evidence/audit")) {
    const run = d.runs[q.get("run_id")]?.run;
    if (
      !Number.isInteger(Number(q.get("limit"))) ||
      Number(q.get("limit")) < 1 ||
      Number(q.get("limit")) > 50
    )
      fault(422, "INVALID_FIELD");
    if (!run || Number(q.get("before_seq")) !== run.before_seq)
      fault(409, "SNAPSHOT_MISMATCH");
    const eligible = d.audit.filter(
      (e) => e.case_id === q.get("case_id") && e.seq < run.before_seq,
    );
    const limit = Math.min(run.evidence_limit, Number(q.get("limit")));
    return {
      case_ref: q.get("case_id"),
      run_ref: run.run_id,
      source: "audit",
      before_seq: run.before_seq,
      limit,
      has_older_authorized_events: eligible.length > limit,
      items: eligible
        .slice(-limit)
        .reverse()
        .map((e) => ({
          seq: e.seq,
          kind: e.event_code,
          actor_role: e.actor_role,
          observed_at: e.occurred_at,
          operation_ref: e.intent_id,
          refund_request_ref: e.refund_request_ref,
          source_event_ref: e.trace_id,
        })),
    };
  }
  if (path.endsWith("/policy")) {
    if (write) {
      if (!Number.isInteger(b.depth) || b.depth < 1 || b.depth > 50)
        fault(422, "INVALID_FIELD");
      d.policy = { depth: b.depth, version: d.policy.version + 1 };
    }
    return d.policy;
  }
  if (path === "/v1/ai/providers") {
    if (write && (!b.credential || !b.model_id)) fault(422, "INVALID_FIELD");
    if (write)
      d.providers.push({
        provider_id: id(),
        revision: 1,
        status: "UNCHECKED",
        model_id: b.model_id,
        endpoint_ref: b.endpoint_ref,
        has_credential: true,
      });
    return write
      ? d.providers.at(-1)
      : {
          profiles: d.providers,
          active_revision: d.active,
          binding_version: d.binding,
          endpoints: d.endpoints || [],
        };
  }
  if (path === "/v1/ai/endpoints") {
    if (!b.base_url?.startsWith("https://")) fault(422, "INVALID_FIELD");
    const endpoint = {
      endpoint_ref: id(),
      base_url: b.base_url,
      environment: "test",
    };
    (d.endpoints ||= []).push(endpoint);
    return endpoint;
  }
  if (path.startsWith("/v1/ai/providers/")) {
    const p = d.providers.find((p) => p.provider_id === path.split("/")[4]);
    if (!p) fault(404, "OBJECT_NOT_FOUND");
    p.status = p.model_id.toLowerCase().includes("invalid")
      ? "FAILED"
      : "READY";
    return {
      status: p.status,
      reason_code: p.status === "FAILED" ? "MODEL_NOT_FOUND" : null,
      check_ref: id(),
    };
  }
  if (path.endsWith("/active-provider")) {
    if (
      !d.providers.some(
        (p) => p.provider_id === b.provider_id && p.status === "READY",
      )
    )
      fault(409, "CHECK_REQUIRED");
    d.active = b;
    return { active_revision: b, binding_version: ++d.binding };
  }
  if (path === "/v1/skills") return [d.skill];
  if (path.startsWith("/v1/skills/")) {
    if (path.endsWith("/draft")) {
      d.skill.draft_revision++;
      d.skill.checked = false;
      d.skill.bindings = b.bindings;
    } else if (path.endsWith("/check")) {
      if (b.draft_revision !== d.skill.draft_revision)
        fault(412, "VERSION_CHANGED");
      d.skill.checked = true;
      d.skillTicket = id();
      return { check_ref: d.skillTicket, status: "READY" };
    } else if (path.endsWith("/enable")) {
      if (
        !d.skill.checked ||
        b.check_ref !== d.skillTicket ||
        b.draft_revision !== d.skill.draft_revision
      )
        fault(409, "CHECK_REQUIRED");
      d.skill.active_revision = d.skill.draft_revision;
    } else d.skill.active_revision = null;
    d.skill.capability_version++;
    return d.skill;
  }
  if (path === "/v1/mock/workflow-match")
    return { matched: !!matchPhrase(d, q.get("q") || "") };
  if (path === "/v1/response-flows") {
    const catalog = library(d);
    const list = () =>
      Object.entries(catalog).map(([id, r]) => ({
        id,
        name: r.name,
        phrases: r.phrases,
        metaRevision: r.metaRevision,
      }));
    if (method === "GET") return list();
    if (!["POST", "PATCH"].includes(method)) fault(405, "METHOD_NOT_ALLOWED");
    const name = typeof b.name === "string" ? b.name.trim() : "";
    if (
      !name ||
      name.length > 80 ||
      !Array.isArray(b.phrases) ||
      b.phrases.length > 12 ||
      b.phrases.some(
        (p) => typeof p !== "string" || !p.trim() || p.length > 120,
      )
    )
      fault(422, "Проверьте название и фразы запуска.");
    const phrases = [
      ...new Set(b.phrases.map((p) => p.trim().toLocaleLowerCase("ru"))),
    ];
    const key = method === "POST" ? "custom-" + id() : b.id;
    if (String(key).startsWith("custom-") && !phrases.length)
      fault(422, "Введите фразу запуска.");
    if (method === "PATCH" && !Object.hasOwn(catalog, key))
      fault(404, "OBJECT_NOT_FOUND");
    if (
      list().some(
        (r) =>
          r.id !== key &&
          (r.name.toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru") ||
            r.phrases.some((p) => phrases.includes(p))),
      )
    )
      fault(409, "Название или фраза уже используется другой воронкой.");
    if (method === "POST")
      catalog[key] = {
        revision: 1,
        graph: blankWorkflow(),
        published: null,
        metaRevision: 0,
      };
    else matchVersion(catalog[key].metaRevision);
    Object.assign(catalog[key], {
      name,
      phrases,
      preview: null,
      metaRevision: catalog[key].metaRevision + 1,
    });
    return { id: key, choices: list() };
  }
  if (path.startsWith("/v1/response-flows/agent-")) {
    const [, , , key, action] = path.split("/");
    const catalog = library(d);
    const record =
      Object.hasOwn(catalog, key.slice(6)) && catalog[key.slice(6)];
    if (!record) fault(404, "OBJECT_NOT_FOUND");
    const samples = orders.map((o) => ({
      snapshot_ref: "snap_" + o.order.toLowerCase(),
      order_ref: o.order,
    }));
    if (!action && !write)
      return {
        draft: record.graph,
        published: record.published,
        test_snapshots: samples,
        models: modelIds(d),
      };
    if (action === "read-preview" && method === "POST") {
      const order = samples.find(
        (o) => o.snapshot_ref === b.snapshot_ref,
      )?.order_ref;
      if (!order) fault(422, "INVALID_FIELD");
      return evaluateRead(
        { ref: b.ref, query: b.query },
        {
          text: b.request_text || "Проверить заказ " + order,
          orders: orders.filter((o) => o.order === order),
          rows: rows.filter((o) => o.order_ref === order),
          partial: s.partial,
          stockConnected: !!d.skill.active_revision,
        },
      );
    }
    if (action === "draft" && method === "PUT") {
      matchVersion(record.revision, true);
      record.preview = null;
      return (record.graph = {
        revision: ++record.revision,
        definition: b.definition,
        layout: b.layout,
      });
    }
    if (!record.graph || record.revision !== b.draft_revision)
      fault(412, "VERSION_CHANGED");
    validateWorkflow(record.graph.definition, modelIds(d));
    if (
      record.graph.definition.nodes.some(
        (n) => n.ref === "warehouse_external",
      ) &&
      !d.skill.active_revision
    )
      fault(422, "Подключите внешний склад в свойствах узла.");
    if (action === "preview" && method === "POST") {
      const order = samples.find(
        (o) => o.snapshot_ref === b.snapshot_ref,
      )?.order_ref;
      if (!order) fault(422, "INVALID_FIELD");
      const result = runWorkflow(record.graph.definition, {
        text: b.request_text || "Проверить заказ " + order,
        orders: orders.filter((o) => o.order === order),
        rows: rows.filter((o) => o.order_ref === order),
        partial: s.partial,
        stockConnected: !!d.skill.active_revision,
      });
      record.preview = id();
      return { preview_id: record.preview, ...result };
    }
    if (action === "publish" && method === "POST") {
      if (
        !record.preview ||
        b.preview_id !== record.preview ||
        b.expected_published_revision !== (record.published?.revision || 0)
      )
        fault(409, "CHECK_REQUIRED");
      record.preview = null;
      return (record.published = {
        ...structuredClone(record.graph),
        name: record.name,
        phrases: [...record.phrases],
        revision: (record.published?.revision || 0) + 1,
      });
    }
    fault(404, "OBJECT_NOT_FOUND");
  }
  if (path.includes("/response-flows/")) {
    if (path.endsWith("/draft")) {
      d.graph = {
        revision: ++d.revision,
        definition: b.definition,
        layout: b.layout || [],
      };
      d.preview = null;
      return d.graph;
    }
    if (path.endsWith("/preview")) {
      if (!d.graph || b.draft_revision !== d.revision)
        fault(409, "CHECK_REQUIRED");
      validate(d.graph.definition, d.skill.active_revision);
      d.preview = id();
      return {
        preview_id: d.preview,
        ...evaluate(
          d.graph.definition,
          b.snapshot_ref.includes("31") ? "B31" : "B32",
          d.skill.active_revision,
          false,
        ),
      };
    }
    if (path.endsWith("/publish")) {
      if (
        b.draft_revision !== d.revision ||
        b.expected_published_revision !== (d.published?.revision || 0)
      )
        fault(412, "VERSION_CHANGED");
      if (!d.preview || b.preview_id !== d.preview)
        fault(409, "CHECK_REQUIRED");
      validate(d.graph.definition, d.skill.active_revision);
      return (d.published = structuredClone(d.graph));
    }
    return {
      draft: d.graph,
      published: d.published,
      test_snapshots: [
        { snapshot_ref: "snap_b31", order_ref: "B31" },
        { snapshot_ref: "snap_b32", order_ref: "B32" },
      ],
    };
  }
  if (path.endsWith("/connections/check")) return example("profile_check");
  if (path === "/v1/profiles") {
    if (write)
      d.profile = {
        profile_id: "profile",
        version: (d.profile?.version || 0) + 1,
        active: true,
        settings: b,
      };
    return write
      ? d.profile
      : { profile: d.profile || null, settings: d.profile?.settings || null };
  }
  if (path === "/v1/mock/refund-request") {
    if (
      s.t !== "beta" ||
      !owner ||
      d.secondRequest ||
      !Object.values(d.intents).some(
        (i) =>
          i.order === "B31" &&
          i.amount === 90000 &&
          i.intent_state === "SUCCEEDED",
      )
    )
      fault(409, "INTENT_CONFLICT");
    d.secondRequest = true;
    d.fixed.delete("B31");
    return { refund_request_ref: "rr_B31_2" };
  }
  if (path === "/v1/mock/conditions") {
    s.partial = !!b.partial;
    s.unknown = !!b.unknown;
    s.ambiguous = b.ambiguous ?? s.ambiguous;
    s.receiptState = b.receiptState ?? s.receiptState;
    return {};
  }
  fault(404, "OBJECT_NOT_FOUND");
}
export function mockPlugin() {
  const setup = (server) =>
    void server.middlewares.use(async (req, res, next) => {
      const u = new URL(req.url, "http://localhost"),
        p = u.pathname;
      if (!/^\/(v1|auth)\//.test(p)) return next();
      const send = (status, data) => {
        res.writeHead(status, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(JSON.stringify(data));
      };
      try {
        let cookie = (req.headers.cookie || "").match(
          /(?:^|; )or_demo=([^;]+)/,
        )?.[1];
        let s = sessions.get(cookie);
        if (!s) {
          cookie = id();
          s = {
            t: "alpha",
            role: "manager",
            epoch: 1,
            sessionRef: id(),
            csrf: id(),
            keys: new Map(),
          };
          sessions.set(cookie, s);
          res.setHeader(
            "Set-Cookie",
            "or_demo=" + cookie + "; HttpOnly; SameSite=Lax; Path=/",
          );
        }
        let raw = "";
        for await (const c of req) raw += c;
        const b = raw
          ? req.headers["content-type"]?.includes("json")
            ? JSON.parse(raw)
            : Object.fromEntries(new URLSearchParams(raw))
          : {};
        if (p === "/auth/demo-accounts") {
          res.setHeader("X-CSRF-Token", s.csrf);
          return send(
            200,
            keys.map((k) => ({
              persona_key: k,
              label: label(k.split("-")[0]),
              role: k.split("-")[1],
            })),
          );
        }
        if (p === "/auth/demo/start" || p === "/auth/logout") {
          if (b.csrf_token !== s.csrf) fault(403, "CSRF_INVALID");
          if (p.endsWith("start")) {
            if (!keys.includes(b.persona_key)) fault(422, "INVALID_FIELD");
            [s.t, s.role] = b.persona_key.split("-");
            s.out = false;
          } else s.out = true;
          s.epoch++;
          s.csrf = id();
          s.keys.clear();
          res.writeHead(303, { Location: "/" });
          return res.end();
        }
        if (p === "/auth/login") {
          res.writeHead(302, { Location: "/?login=demo" });
          return res.end();
        }
        if (s.out) fault(401, "SESSION_EXPIRED");
        const key = req.headers["idempotency-key"],
          finger = JSON.stringify([p, req.method, b]);
        if (
          key &&
          s.keys.has(key) &&
          s.keys.get(key).epoch === s.epoch &&
          Number(req.headers["x-session-epoch"]) === s.epoch
        ) {
          const cached = s.keys.get(key);
          if (cached.finger !== finger) fault(409, "INTENT_CONFLICT");
          return send(cached.status, cached.data);
        }
        const data = dispatch(s, p, req.method, b, req.headers, u.searchParams);
        if (
          req.method === "GET" &&
          /^\/v1\/runs\/[^/]+$/.test(p) &&
          req.headers.accept?.includes("application/x-ndjson")
        ) {
          res.writeHead(200, {
            "Content-Type": "application/x-ndjson; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Accel-Buffering": "no",
          });
          const epoch = s.epoch;
          let frame = data,
            previous = "";
          while (!res.destroyed && s.epoch === epoch && !s.out) {
            const line = JSON.stringify(frame);
            if (line !== previous) res.write(line + "\n");
            if (!["QUEUED", "RUNNING"].includes(frame.run_state)) break;
            previous = line;
            await new Promise((resolve) => setTimeout(resolve, 120));
            if (res.destroyed || s.epoch !== epoch || s.out) break;
            frame = dispatch(s, p, "GET", {}, req.headers, u.searchParams);
          }
          return res.end();
        }
        const status =
          req.method === "POST" &&
          (p === "/v1/runs" ||
            p.endsWith("/approve") ||
            p.endsWith("/reconcile"))
            ? 202
            : req.method === "POST" && p.endsWith("/intents")
              ? 201
              : 200;
        if (key)
          s.keys.set(key, {
            data: structuredClone(data),
            status,
            finger,
            epoch: s.epoch,
          });
        send(status, data);
      } catch (e) {
        send(e.status || 500, {
          code: e.message,
          trace_id: id(),
          retryable: false,
        });
      }
    });
  return {
    name: "orderrescue-demo",
    configureServer: setup,
    configurePreviewServer: setup,
  };
}
