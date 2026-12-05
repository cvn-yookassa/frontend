<script>
  import { replaceState } from "$app/navigation";
  import { tick, onMount, onDestroy } from "svelte";
  import {
    ArrowUp,
    ArrowUpRight,
    ChevronDown,
    ChevronRight,
    MessageSquare,
    PanelLeft,
    SquarePen,
    UserRound,
    Activity,
    Layers,
    RotateCcw,
    Search,
    SlidersHorizontal,
    Clock3,
    X,
    Check,
    Store,
    SunMoon,
    LogOut,
    CornerDownLeft,
    Command,
  } from "lucide-svelte";
  import { fly, fade } from "svelte/transition";
  import { MediaQuery } from "svelte/reactivity";
  const motion = new MediaQuery("(prefers-reduced-motion: reduce)", true);
  import { Button } from "@ui-sdk/svelte/button";
  import { labels as flowLabels } from "../lib/flow-labels";
  import AgentActivity from "../lib/AgentActivity.svelte";
  import { readRun } from "../lib/run-stream";
  import { supported, approver } from "../lib/cards";
  import { operation } from "../lib/client";
  import { request as api, demo, invalidate } from "../lib/api";
  import Dashboard from "../lib/Dashboard.svelte";
  import Admin from "../lib/Admin.svelte";
  import "@fontsource-variable/inter";
  import "./style.css";
  let expanded = $state(false);
  let sess = $state(null),
    screen = $state("home"),
    panel = $state(""),
    input = $state(""),
    title = $state(""),
    run = $state(null),
    item = $state(null),
    intent = $state(null),
    notice = $state(""),
    extra = $state(""),
    busy = $state(false),
    error = $state(""),
    history = $state([]),
    personas = $state([]),
    csrf = $state(""),
    amount = $state(0),
    filter = $state(""),
    theme = $state("system"),
    partial = $state(false),
    unknown = $state(false),
    ambiguous = $state(false),
    commands = $state([]),
    summary = $state(null);
  let full = $state(false),
    receiptState = $state("available");
  let epoch = 0;
  let stream;
  let currentPeriod = $state("today");
  let auditOrder = $state("");
  let selectedRefund = $state(""),
    auditEvidence = $state(null);
  let refund = $derived(
    item?.refund_requests?.find((r) => r.refund_request_ref === selectedRefund),
  );
  const factLabels = {
    ORDER_FOUND: "Заказ найден",
    STORE_WAITING: "Магазин ожидает оплату",
    PAYMENT_CANCELED: "Попытка оплаты отменена",
    PAYMENT_SUCCEEDED: "Оплата получена",
    MATCH_VERIFIED: "Платёж связан с заказом",
    RESERVATION_ACTIVE: "Бронь действует",
    STOCK_UNAVAILABLE: "На складе нет остатка",
  };
  async function selectRefund(ref) {
    selectedRefund = ref;
    full = false;
    const choice = item?.refund_requests?.find(
      (r) => r.refund_request_ref === ref,
    );
    amount = (choice?.requested_minor ?? 0) / 100;
    if (choice?.existing_intent_id && item.refund_requests.length > 1) {
      const current = await api("/v1/intents/" + choice.existing_intent_id);
      if (selectedRefund === ref) intent = current;
    }
  }
  let finished = $derived(
    ["FAILED", "PARTIAL", "COMPLETE"].includes(run?.run_state),
  );
  const access = {
    owner: "Настройки, аудит и подтверждение операций",
    manager: "Разбор заказов и операции в пределах лимита",
    viewer: "Просмотр заказов, фактов и сводок",
  };
  const roles = {
      owner: "Владелец",
      manager: "Менеджер",
      viewer: "Наблюдатель",
    },
    reason = {
      PAYMENT_MISSING: "Ожидает оплаты",
      STORE_STATUS_DIFFERS: "Расхождение статусов",
      REFUND_REQUESTED: "Запрошен возврат",
      MANUAL_REVIEW: "Ручная проверка",
    },
    action = {
      ISSUE_PAYMENT: "Создать ссылку",
      ISSUE_INVOICE: "Выставить счёт",
      FIX_ORDER: "Исправить статус",
      REFUND: "Подготовить возврат",
      SEND_MESSAGE: "Подготовить отправку",
    },
    approveLabel = {
      REFUND: "Подтвердить возврат",
      FIX_ORDER: "Подтвердить исправление статуса",
      ISSUE_PAYMENT: "Подтвердить создание ссылки",
      ISSUE_INVOICE: "Подтвердить выставление счёта",
      SEND_MESSAGE: "Подтвердить отправку сообщения",
    },
    stateLabels = {
      PREPARED: "Предпросмотр",
      APPROVED: "Принято",
      SENDING: "Отправляется",
      SUBMITTED: "Обрабатывается",
      UNKNOWN: "Исход уточняется",
      SUCCEEDED: "Выполнено",
      FAILED: "Отклонено",
      REJECTED: "Отменено",
      EXPIRED: "Срок истёк",
    };
  let storeName = $derived(
    sess?.memberships.find((x) => x.tenant_ref === sess.active_tenant)?.label ||
      "Магазин",
  );
  const rub = (v) =>
    new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: "RUB",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(v / 100);
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  function reset() {
    epoch++;
    busy = false;
    screen = "home";
    title = "";
    run = null;
    item = null;
    intent = null;
    extra = "";
    error = "";
    panel = "";
    input = "";
    stream?.abort();
    auditEvidence = null;
    selectedRefund = "";
    notice = "";
    if (typeof window !== "undefined") replaceState("/", {});
  }
  async function guard(fn) {
    error = "";
    try {
      await fn();
    } catch (e) {
      if (e.name === "AbortError") return;
      error =
        {
          SESSION_CONTEXT_CHANGED: "Магазин сменился. Обновите контекст.",
          APPROVER_REQUIRED: "Требуется владелец магазина.",
          VERSION_CHANGED: "Карточка устарела. Откройте её заново.",
          OBJECT_NOT_FOUND: "Объект недоступен.",
          INTENT_EXPIRED: "Срок согласования истёк.",
          INVALID_FIELD: "Проверьте введённое значение.",
        }[e.message] || e.message;
      if (e.status === 401) await login();
      if (e.message === "SESSION_CONTEXT_CHANGED") {
        reset();
        await boot();
      }
    }
  }
  async function login() {
    screen = "login";
    const r = await fetch("/auth/demo-accounts");
    csrf = r.headers.get("X-CSRF-Token");
    personas = r.ok ? await r.json() : [];
  }
  async function boot() {
    sess = await operation("GET /v1/session", {}, undefined);
    if (!sess.memberships.length || !sess.active_tenant) return login();
    commands = await api("/v1/commands");
    if (demo) history = await api("/v1/mock/history");
    const url = new URL(location.href);
    if (url.searchParams.has("login")) return login();
    if (url.searchParams.has("intent")) {
      intent = await api("/v1/intents/" + url.searchParams.get("intent"));
      screen = "chat";
      title = "Согласование операции";
      if (intent.ui?.case_id)
        item = await api("/v1/cases/" + intent.ui.case_id);
      if (["APPROVED", "SENDING", "SUBMITTED"].includes(intent.intent_state))
        await refreshOutcome(intent.intent_id, epoch);
    } else if (url.searchParams.has("run"))
      await openRun(url.searchParams.get("run"), "Разбор заказов");
    else if (sess.last_run_id) {
      summary = await api("/v1/dashboard?run_id=" + sess.last_run_id);
    }
  }
  let dialog = $state();
  let panelTrigger;
  async function closePanel() {
    dialog?.close();
    panel = "";
    await tick();
    if (panelTrigger?.isConnected) panelTrigger.focus();
  }
  $effect(() => {
    if (panel && dialog && !dialog.open) {
      panelTrigger = document.activeElement;
      dialog.showModal();
    }
  });
  let channel;
  onMount(() => {
    theme = localStorage.getItem("or-theme") || "system";
    applyTheme();
    channel = new BroadcastChannel("orderrescue-context");
    channel.onmessage = () => {
      invalidate();
      reset();
      history = [];
      summary = null;
      guard(boot);
    };
    guard(boot);
    return () => channel.close();
  });
  onDestroy(() => {
    epoch++;
    stream?.abort();
  });
  function applyTheme() {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("or-theme", theme);
  }
  async function switchStore(t) {
    if (!t) return;
    reset();
    sess = await api("/v1/session/switch", { target_tenant_ref: t });
    channel?.postMessage("switch");
    history = [];
    summary = null;
    commands = await api("/v1/commands");
    if (demo) history = await api("/v1/mock/history");
  }
  async function openRun(id, name, fresh = false, delay = 0) {
    if (!fresh) reset();
    const token = epoch;
    screen = "chat";
    busy = true;
    title = name;
    stream = new AbortController();
    replaceState("/?run=" + encodeURIComponent(id), {});
    try {
      if (delay > 0) await pause(Math.min(delay, 30000));
      if (token !== epoch) return;
      for await (const snapshot of readRun(id, stream.signal)) {
        if (token !== epoch) return;
        run = snapshot;
      }
    } finally {
      if (token === epoch) busy = false;
    }
  }
  async function ask(text = input, command = "") {
    text = text.trim();
    if (!text || busy) return;
    const match = text.match(/\b([ab]\d{2})\b/i);
    const dash = /сводк|дашборд|сколько заказов/i.test(text);
    if (/кто.*(подтверд|одобр|согласова)/i.test(text)) {
      if (sess.role !== "owner") {
        error = "Журнал действий доступен владельцу магазина.";
        return;
      }
      auditOrder = match?.[1]?.toUpperCase() || "";
      panel = "admin";
      return;
    }
    if (dash && run && finished && !item && !intent) {
      await dashboard();
      return;
    }
    if (
      !match &&
      !dash &&
      !command &&
      !/разб|заказ|проблем|плат[её]ж|возврат|проверь/i.test(text)
    ) {
      error = "Уточните запрос: разобрать заказы или открыть сводку?";
      return;
    }
    const period = command
      ? commands.find((c) => c.command_id === command)?.period_rule || "today"
      : /вчера/i.test(text)
        ? "yesterday"
        : "today";
    reset();
    currentPeriod = period;
    screen = "chat";
    title = text;
    busy = true;
    const token = epoch;
    try {
      const r = await api(
        "/v1/runs",
        command
          ? { command_id: command }
          : {
              kind: "scan_exceptions",
              period,
            },
      );
      if (token !== epoch) return;
      await openRun(r.run_id, text, true, r.poll_after_ms);
      if (run?.run_id !== r.run_id) return;
      history = [
        {
          id: r.run_id,
          name: text,
          time: new Date().toLocaleTimeString("ru", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
        ...history,
      ];
      if (/возврат/i.test(text) && !match) {
        const found = run.cases.find((c) =>
          c.reason_codes.includes("REFUND_REQUESTED"),
        );
        if (found) await openCase(found.case_id);
      } else if (match) await openCase("case_" + match[1].toLowerCase());
      else if (dash) await dashboard();
    } finally {
      if (token === epoch) busy = false;
    }
  }
  async function loadMore() {
    const current = run;
    const page = await api(
      "/v1/runs/" +
        encodeURIComponent(current.run_id) +
        "?cursor=" +
        encodeURIComponent(current.next_cursor),
    );
    if (
      run?.run_id !== current.run_id ||
      run.next_cursor !== current.next_cursor
    )
      return;
    const cases = new Map(current.cases.map((c) => [c.case_id, c]));
    for (const c of page.cases) cases.set(c.case_id, c);
    run = { ...run, cases: [...cases.values()], next_cursor: page.next_cursor };
  }
  async function dashboard() {
    const id = run.run_id;
    const result = await operation("GET /v1/dashboard", {}, undefined, {
      query: new URLSearchParams({ run_id: id }),
    });
    if (run?.run_id !== id) return;
    summary = result;
    extra = "dashboard";
  }
  async function openCase(id) {
    const token = epoch;
    const c = await api("/v1/cases/" + id);
    if (token !== epoch) return;
    full = false;
    item = c;
    intent = null;
    extra = "";
    auditEvidence = null;
    await selectRefund(
      c.refund_requests?.length === 1
        ? c.refund_requests[0].refund_request_ref
        : "",
    );
    if (c.existing_intent_id)
      intent = await api("/v1/intents/" + c.existing_intent_id);
  }
  async function prepare(type) {
    const context = epoch,
      caseId = item.case_id;
    const b = { type, expected_case_version: item.case_version };
    if (type === "REFUND") {
      const r = refund;
      if (!r) return;
      Object.assign(b, {
        payment_ref: r.payment_ref,
        refund_request_ref: r.refund_request_ref,
        ...(full
          ? { mode: "full" }
          : { mode: "partial", requested_minor: Math.round(amount * 100) }),
      });
    }
    if (type === "SEND_MESSAGE")
      Object.assign(b, {
        template_id: "payment_ready",
        source_intent_id: intent.intent_id,
      });
    const result = await api("/v1/cases/" + caseId + "/intents", b);
    if (context !== epoch || item?.case_id !== caseId) return;
    intent = result;
    replaceState("/?intent=" + intent.intent_id, {});
  }
  async function refreshOutcome(id, token) {
    while (token === epoch) {
      const next = await api("/v1/intents/" + id);
      if (token !== epoch || intent?.intent_id !== id) return;
      intent = next;
      if (
        next.intent_state === "SUCCEEDED" &&
        next.preview?.type === "REFUND" &&
        item
      ) {
        const updated = await api("/v1/cases/" + item.case_id);
        if (token !== epoch || intent?.intent_id !== id) return;
        item = updated;
      }
      if (!["SENDING", "APPROVED", "SUBMITTED"].includes(next.intent_state))
        break;
      await pause(550);
    }
  }
  async function decide(op) {
    if (busy) return;
    busy = true;
    const token = epoch;
    try {
      const i = intent;
      const headers = { "If-Match": '"' + i.version + '"' };
      await api(
        "/v1/intents/" + i.intent_id + "/" + op,
        op === "approve"
          ? {
              action_token:
                i.action_token || i.ui?.primary_action?.action_token,
            }
          : {},
        { headers },
      );
      await refreshOutcome(i.intent_id, token);
    } finally {
      if (token === epoch) busy = false;
    }
  }
  async function receipt() {
    const out = await api(
      "/v1/cases/" +
        item.case_id +
        "/receipts?object_ref=" +
        encodeURIComponent(
          intent?.object_ref ||
            item.facts.find((f) => f.object_ref)?.object_ref ||
            intent?.intent_id,
        ),
    );
    extra =
      "Чек · " +
      ({
        available: "зарегистрирован",
        empty: "пока отсутствует",
        stale: "данные устарели",
        unavailable: "источник недоступен",
      }[out.state] || out.state);
  }
  async function evidence() {
    const q = new URLSearchParams({
      run_id: run.run_id,
      case_id: item.case_id,
      limit: run.evidence_limit,
      before_seq: run.before_seq,
    });
    const v = await api("/v1/evidence/audit?" + q);
    if (run?.run_id === q.get("run_id") && item?.case_id === q.get("case_id"))
      auditEvidence = v;
  }
  async function saveCmd(scope, reasonFilter = "all") {
    await api("/v1/commands", {
      kind: "scan_exceptions",
      period_rule: currentPeriod,
      filters: reasonFilter === "all" ? {} : { reason_codes: [reasonFilter] },
      label_code: "daily_scan",
      scope,
    });
    commands = await api("/v1/commands");
    notice = "Команда сохранена";
  }
</script>

<svelte:head><title>OrderRescue — рабочее пространство</title></svelte:head>
<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && panel) {
      e.preventDefault();
      closePanel();
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "k") {
      e.preventDefault();
      panel = panel === "history" ? "" : "history";
    }
  }}
/>
<div class="shell" class:expanded class:login-shell={screen === "login"}>
  <nav class="rail" aria-label="Навигация кабинета">
    <Button
      class="rail-toggle"
      aria-label={expanded ? "Свернуть панель" : "Раскрыть панель"}
      aria-expanded={expanded}
      onclick={() => (expanded = !expanded)}
      title={expanded ? "Свернуть панель" : "Раскрыть панель"}
    >
      <PanelLeft size={19} />{#if expanded}<span
          in:fade={{ duration: motion.current ? 0 : 120 }}
        >
          Свернуть панель
        </span>{/if}
    </Button>
    <Button
      class="rail-brand"
      aria-label="OrderRescue"
      onclick={reset}
      title="OrderRescue"
    >
      <b class="mark"><Layers size={17} /></b>{#if expanded}<span
          in:fade={{ duration: motion.current ? 0 : 120 }}
        >
          OrderRescue
        </span>{/if}
    </Button>
    <Button aria-label="Новый диалог" onclick={reset} title="Новый диалог">
      <SquarePen size={18} />{#if expanded}<span
          in:fade={{ duration: motion.current ? 0 : 120 }}
        >
          Новый диалог
        </span>{/if}
    </Button>
    <Button
      aria-label="История диалогов"
      onclick={() => (panel = "history")}
      title="История диалогов"
    >
      <Clock3 size={18} />{#if expanded}<span
          in:fade={{ duration: motion.current ? 0 : 120 }}
        >
          История диалогов
        </span>{/if}
    </Button>
    <div class="rail-bottom">
      {#if demo && expanded}<small class="demo"><i></i> Демо</small>{/if}
      {#if sess?.memberships.length > 1}<Button
          aria-label={"Сменить магазин: " + storeName}
          onclick={() => (panel = "stores")}
          title={"Сменить магазин: " + storeName}
        >
          <Store size={18} />{#if expanded}<span
              in:fade={{ duration: motion.current ? 0 : 120 }}
            >
              {storeName}
            </span>{/if}
        </Button>{/if}
      {#if sess}<Button
          class="account-trigger"
          aria-label="Аккаунт"
          aria-haspopup="dialog"
          aria-expanded={panel === "account"}
          onclick={() => (panel = "account")}
          title={"Аккаунт · " + roles[sess.role]}
        >
          <b class="profile-avatar" aria-hidden="true">
            <UserRound size={18} />
          </b>
          <span class="account-copy">
            Аккаунт<small>{roles[sess.role]}</small>
          </span>
        </Button>{/if}
    </div>
  </nav>
  <div class="desk">
    <div class="scroll-area">
      <main class:conversation={screen === "chat"}>
        {#if screen === "login"}<section class="sign-in">
            <h1>Вход в кабинет</h1>
            {#if personas.length}<p>
                Выберите магазин и роль для демонстрации.
              </p>
              {#each [...new Set(personas.map((p) => p.label))] as label}<section
                  class="persona-group"
                >
                  <h2>{label}</h2>
                  {#each personas.filter((p) => p.label === label) as p}<form
                      method="post"
                      action="/auth/demo/start"
                    >
                      <input
                        type="hidden"
                        name="csrf_token"
                        value={csrf}
                      /><input
                        type="hidden"
                        name="persona_key"
                        value={p.persona_key}
                      />
                      <Button
                        type="submit"
                        class="persona-row"
                        aria-label={"Войти: " + p.label + ", " + roles[p.role]}
                      >
                        <UserRound size={16} /><span>
                          {roles[p.role]}<small>{access[p.role]}</small>
                        </span><ChevronRight size={16} />
                      </Button>
                    </form>{/each}
                </section>{/each}{/if}
            {#if !demo || !personas.length}<a href="/auth/login">
                Войти через Keycloak
              </a>{/if}
          </section>
        {:else if screen === "home"}
          <section class="welcome">
            <div class="signal" aria-hidden="true">
              {#each [12, 22, 35, 48, 39, 26, 16] as h}<i
                  style:height={h + "px"}
                ></i>{/each}
            </div>
            <h1>Что проверим сегодня?</h1>
            <p class="snapshot">
              {storeName} <span>·</span>
              {#if summary}{summary.totals.checked_orders} заказа проверено
                <span>·</span>
                {summary.totals.exception_orders} требуют внимания{:else if demo}{sess?.active_tenant ===
                "beta"
                  ? "2 заказа · 1 требует внимания"
                  : "4 заказа · 3 требуют внимания"}{:else}Обзор заказов{/if}
            </p>
          </section>
        {/if}
        {#if screen === "chat"}<div class="chathead">
            <Button class="link" onclick={reset}>Кабинет</Button><ChevronRight
              size={13}
            />Диалог
          </div>
          <h2 class="request-title">{title}</h2>
          <AgentActivity
            events={run?.events || []}
            pending={busy && !item && !intent && !finished}
          />
          {#if !item && !intent && run && (run.answer_text || finished) && extra !== "dashboard"}<div
              in:fade={{ duration: motion.current ? 0 : 130 }}
              class="answer"
            >
              {#if finished}<h3>
                  {run.run_state === "FAILED"
                    ? "Разбор прерван"
                    : run.run_state === "PARTIAL"
                      ? "Частичный результат"
                      : "Разбор завершён"}
                </h3>{/if}
              <p aria-live="polite">
                {run.answer_text ||
                  (run.run_state === "FAILED"
                    ? "Не удалось завершить проверку."
                    : `Проверено заказов: ${run.totals.checked_orders}. Требуют внимания: ${run.totals.exception_orders}.`)}
              </p>
              {#if finished}
                {#if run.cases.length}<h4>Заказы для проверки</h4>{/if}
                {#each run.cases as c}<Button
                    class="row"
                    onclick={() => guard(() => openCase(c.case_id))}
                  >
                    <b>{c.order_ref}</b><span>
                      {reason[c.reason_codes[0]] || "Проверить заказ"}
                    </span><ChevronRight size={15} />
                  </Button>{/each}
                {#if run.next_cursor}<Button onclick={() => guard(loadMore)}>
                    Показать ещё заказы
                  </Button>{/if}
                {#if run.run_state === "COMPLETE" && run.totals.checked_orders === 0}<p>
                    За выбранный период заказов нет.
                  </p>{/if}
                {#if run.run_state === "PARTIAL"}<p>
                    Недоступные источники: {run.source_coverage
                      .filter((c) => c.status !== "complete")
                      .map(
                        (c) =>
                          ({
                            orders: "Заказы",
                            payments: "Платежи",
                            stock: "Склад",
                          })[c.source] || c.source,
                      )
                      .join(", ")}
                  </p>{/if}
                <div class="tools">
                  <Button onclick={() => guard(dashboard)}>
                    Открыть сводку
                  </Button>{#if sess?.role !== "viewer"}<Button
                      onclick={() => guard(() => saveCmd("personal"))}
                    >
                      Сохранить команду
                    </Button>{#if sess.role === "owner"}<Button
                        onclick={() => guard(() => saveCmd("shared"))}
                      >
                        Сохранить для команды
                      </Button>{/if}{/if}
                </div>
              {/if}
            </div>{/if}
          {#if item && !intent}<article
              class="ui-stack"
              in:fly={{ y: 5, duration: motion.current ? 0 : 130 }}
            >
              <Button
                class="link"
                onclick={() => {
                  if (!run) {
                    reset();
                    return;
                  }
                  item = null;
                  intent = null;
                  extra = "";
                }}
              >
                ← {run ? "К результатам разбора" : "В кабинет"}
              </Button>
              <h3>Заказ {item.order_ref}</h3>
              <p>
                {reason[item.reason_codes[0]] ||
                  flowLabels[item.flow_outcome] ||
                  "Состояние согласовано"}
              </p>
              {#if !supported(item.ui)}<p>
                  Формат карточки обновился. Ниже доступны факты заказа.
                </p>{/if}
              {#each item.facts as f}<div class="fact">
                  <b>
                    {{ orders: "Заказы", payments: "Платежи", stock: "Склад" }[
                      f.source
                    ] || f.source}
                  </b>
                  <span>
                    {factLabels[f.fact_code] ||
                      action[f.fact_code] ||
                      f.fact_code}{#if f.amount_minor != null}<strong>
                        · {rub(f.amount_minor)}
                      </strong>{/if}
                  </span>
                  <small>
                    {new Date(f.checked_at).toLocaleTimeString("ru")}
                  </small>
                </div>{/each}{#if item.subject?.customer.state === "masked"}<p>
                  {item.subject.customer.value} · {item.subject.phone.value}
                </p>{/if}
              {#if item.refund_requests?.length}
                {#if item.refund_requests.length > 1}<label>
                    Запрос на возврат<select
                      value={selectedRefund}
                      onchange={(e) =>
                        guard(() => selectRefund(e.currentTarget.value))}
                    >
                      <option value="">
                        Выберите обращение
                      </option>{#each item.refund_requests as r}<option
                          value={r.refund_request_ref}
                        >
                          {r.refund_request_ref} · {rub(r.requested_minor)}
                        </option>{/each}
                    </select>
                  </label>{/if}
                {#if refund}<div class="refund-summary">
                    <span>
                      Запрошено <b>{rub(refund.requested_minor)}</b>
                    </span><span>
                      Доступно к возврату <b>{rub(refund.available_minor)}</b>
                    </span><small>Обращение {refund.refund_request_ref}</small>
                  </div>{/if}
              {/if}
              {#if !intent}{#if supported(item.ui) && sess.role !== "viewer" && refund && item.possible_actions.includes("REFUND")}<label>
                    <input type="checkbox" bind:checked={full} /> Полный возврат
                  </label><label>
                    Сумма возврата, ₽<input
                      type="number"
                      min="0.01"
                      step=".01"
                      disabled={full}
                      bind:value={amount}
                    />
                  </label>{/if}{#each sess.role !== "viewer" && item.ui?.ui_version === "ui.v1" && ["fact_card", "action_card"].includes(item.ui.component) ? item.possible_actions : [] as a}<Button
                    disabled={a === "REFUND" &&
                      (!refund ||
                        !(full
                          ? refund.available_minor > 0
                          : amount > 0 &&
                            Math.round(amount * 100) <=
                              refund.available_minor))}
                    onclick={() => guard(() => prepare(a))}
                  >
                    {action[a]}{a === "REFUND" && refund
                      ? " · " +
                        rub(
                          full
                            ? refund.available_minor
                            : Math.round((amount || 0) * 100),
                        )
                      : ""}
                  </Button>{/each}{/if}
              {#if item.flow_path}<div class="logs">
                  {item.flow_path.join(" → ")} · {flowLabels[
                    item.flow_outcome
                  ] || item.flow_outcome}
                </div>{/if}{#if run}<Button
                  class="link"
                  onclick={() => guard(evidence)}
                >
                  История заказа
                </Button>{/if}{#if item.facts.some((f) => f.object_ref)}<Button
                  onclick={() => guard(receipt)}
                >
                  Проверить чек
                </Button>{/if}
            </article>{/if}
          {#if intent}<article
              class="ui-stack"
              in:fade={{ duration: motion.current ? 0 : 130 }}
              aria-live="polite"
            >
              {#if intent.ui && !supported(intent.ui)}<p>
                  Получена новая версия карточки. Доступны проверенные факты.
                </p>{/if}
              <h3>
                {stateLabels[intent.intent_state] || "Состояние операции"}
              </h3>
              {#if intent.intent_state === "UNKNOWN" && intent.next_action === "manual_review"}<p
                  role="status"
                >
                  Несколько совпадений. Нужна проверка владельцем по журналу
                  операций.
                </p>
                <Button
                  onclick={() =>
                    guard(async () => {
                      await navigator.clipboard.writeText(
                        location.origin + "/?intent=" + intent.intent_id,
                      );
                      extra = "Ссылка скопирована";
                    })}
                >
                  Скопировать ссылку на проверку
                </Button>{/if}
              {#if intent.intent_state === "UNKNOWN"}<p>
                  Исполнение не подтверждено.{intent.observed_at
                    ? " Последняя проверка · " +
                      new Date(intent.observed_at).toLocaleString("ru")
                    : ""}
                </p>{/if}
              {#if intent.intent_state === "PREPARED" && (intent.expires_at || intent.ui?.primary_action?.expires_at)}<small>
                  Действительно до {new Date(
                    intent.expires_at || intent.ui?.primary_action?.expires_at,
                  ).toLocaleTimeString("ru")}
                </small>{/if}
              <p>
                Заказ {intent.preview?.order_ref || item?.order_ref} · {{
                  REFUND: "Возврат",
                  FIX_ORDER: "Исправление статуса",
                  ISSUE_PAYMENT: "Платёжная ссылка",
                  ISSUE_INVOICE: "Счёт",
                  SEND_MESSAGE: "Отправка сообщения",
                }[intent.preview?.type || intent.type] || "Операция"}
                {intent.preview?.amount_minor
                  ? rub(intent.preview.amount_minor)
                  : ""}
              </p>
              {#if intent.intent_state === "SUCCEEDED" && intent.preview?.type === "REFUND" && item?.refund_requests?.length}<p>
                  Остаток к возврату · {rub(
                    item.refund_requests[0].available_minor,
                  )}
                </p>{/if}
              {#if intent.type === "REFUND" || intent.preview?.type === "REFUND"}<p>
                  {intent.refund_request_ref
                    ? "Обращение " + intent.refund_request_ref + " · "
                    : ""}{intent.eligible_role === "owner"
                    ? "Согласует владелец"
                    : "Возврат покупателю"}
                </p>{/if}
              {#if intent.intent_state === "PREPARED" && intent.preview?.type === "SEND_MESSAGE"}
                <div class="refund-summary">
                  <strong>Сообщение покупателю</strong><span>
                    {intent.preview.channel || "Канал магазина"}
                  </span>
                  <p>
                    {intent.preview.safe_text ||
                      "Платёжная ссылка для вашего заказа готова."}
                  </p>
                </div>{/if}
              {#if intent.provider_state === "pending" && ["ISSUE_PAYMENT", "ISSUE_INVOICE"].includes(intent.preview?.type)}<p>
                  Ссылка готова. Оплата ожидается.
                </p>{/if}{#if intent.delivery_state}<p>
                  Доставка · {{
                    DELIVERED: "доставлено",
                    PENDING: "ожидается",
                    FAILED: "не удалось доставить",
                  }[intent.delivery_state] || intent.delivery_state}
                </p>{/if}{#if intent.intent_state === "PREPARED"}{#if approver(intent)}<Button
                    class="dark"
                    disabled={busy}
                    onclick={() => guard(() => decide("approve"))}
                  >
                    {intent.ui?.primary_action?.label ||
                      approveLabel[intent.preview?.type || intent.type] ||
                      "Подтвердить операцию"}
                  </Button>{:else if sess.role === "viewer"}<p>
                    Операция ожидает подтверждения сотрудником с правом
                    согласования.
                  </p>{:else}<p>Требуется владелец магазина</p>
                  <Button
                    onclick={() =>
                      guard(async () => {
                        await navigator.clipboard.writeText(
                          location.origin + "/?intent=" + intent.intent_id,
                        );
                        extra = "Ссылка скопирована";
                      })}
                  >
                    Скопировать ссылку владельцу{intent.preview?.order_ref
                      ? " · " + intent.preview.order_ref
                      : ""}
                  </Button>{/if}{#if sess?.role !== "viewer"}<Button
                    onclick={() => guard(() => decide("reject"))}
                  >
                    Отклонить
                  </Button>{/if}
              {:else if sess.role !== "viewer" && (intent.intent_state === "UNKNOWN" || intent.intent_state === "SUBMITTED")}<Button
                  disabled={busy}
                  onclick={() => guard(() => decide("reconcile"))}
                >
                  Сверить исход
                </Button>
              {:else if intent.intent_state === "SUCCEEDED" && item}<Button
                  onclick={() => guard(receipt)}
                >
                  Проверить чек
                </Button>{#if ["ISSUE_PAYMENT", "ISSUE_INVOICE"].includes(intent.preview?.type) && sess.role !== "viewer"}<Button
                    onclick={() => guard(() => prepare("SEND_MESSAGE"))}
                  >
                    Подготовить отправку ссылки
                  </Button>{/if}{/if}
              {#if run}<Button
                  class="link"
                  onclick={() => {
                    item = null;
                    intent = null;
                    extra = "";
                    replaceState("/?run=" + encodeURIComponent(run.run_id), {});
                  }}
                >
                  Вернуться к заказам
                </Button>{/if}
            </article>{/if}
          {#if intent && item && run}<Button
              class="link"
              onclick={() => guard(evidence)}
            >
              История заказа
            </Button>{/if}
          {#if item}
            {#if auditEvidence}<section class="audit-history">
                <h4>История на момент разбора</h4>
                {#each auditEvidence.items as ev}<p>
                    {stateLabels[ev.kind] || ev.kind} · {roles[ev.actor_role] ||
                      "Система"}<small>
                      {new Date(ev.observed_at).toLocaleString(
                        "ru",
                      )}{ev.refund_request_ref
                        ? " · " + ev.refund_request_ref
                        : ""}
                    </small>
                  </p>{:else}<p>В этом снимке событий нет</p>{/each}
                {#if auditEvidence.has_older_authorized_events}<small>
                    Показаны последние {auditEvidence.limit} событий.
                  </small>{/if}
              </section>{/if}{/if}
          {#if extra === "dashboard" && summary}<Dashboard
              value={summary}
              reasons={reason}
              onsave={(segment) => guard(() => saveCmd("personal", segment))}
              {run}
              role={sess.role}
              oncase={(id) => guard(() => openCase(id))}
              onchange={dashboard}
            />{:else if extra}<p role="status">{extra}</p>{/if}{#if notice}<p
              role="status"
            >
              {notice}
            </p>{/if}{/if}
        {#if screen === "home"}<div class="suggest">
            {#each [[Layers, "Разобрать заказы"], [Activity, "Сводка магазина"], [RotateCcw, "Проверить возвраты"]] as opt}{@const OptIcon =
                opt[0]}<Button onclick={() => guard(() => ask(opt[1]))}>
                <OptIcon size={14} />{opt[1]}
              </Button>{/each}
          </div>
          <section class="recent">
            <div class="sectionhead">
              <h3>Последние диалоги</h3>
              <Button class="link" onclick={() => (panel = "history")}>
                Все <ArrowUpRight size={13} />
              </Button>
            </div>
            {#each history.slice(0, 3) as chat}<Button
                class="row"
                onclick={() => guard(() => openRun(chat.id, chat.name))}
              >
                <MessageSquare size={17} /><strong>{chat.name}</strong><small>
                  {chat.time}
                </small><ChevronRight size={14} />
              </Button>{:else}<p class="empty">
                <MessageSquare size={17} /> Здесь появятся ваши разборы заказов
              </p>{/each}{#each commands as c}<Button
                onclick={() =>
                  guard(() => ask("Ежедневный разбор", c.command_id))}
              >
                Ежедневный разбор
              </Button>{/each}
          </section>{/if}
        {#if error}<p role="alert" class="error">{error}</p>{/if}
      </main>
    </div>
    {#if screen !== "login"}<form
        class="composer"
        onsubmit={(e) => {
          e.preventDefault();
          guard(() => ask());
        }}
      >
        <textarea
          rows="1"
          aria-label="Сообщение"
          placeholder="Спросите о заказах, оплатах и возвратах…"
          bind:value={input}
          onkeydown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
              e.preventDefault();
              guard(() => ask());
            }
          }}></textarea>

        <Button
          type="submit"
          class="send"
          aria-label="Отправить"
          disabled={!input.trim() || busy}
        >
          <ArrowUp size={19} />
        </Button>
      </form>
    {/if}
  </div>
</div>
{#if panel}<dialog
    bind:this={dialog}
    class:compact-sheet={panel === "account" || panel === "stores"}
    class:wide-rail={expanded}
    aria-labelledby="panel-heading"
    onclick={(event) => {
      if (event.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (
          event.clientX < r.left ||
          event.clientX > r.right ||
          event.clientY < r.top ||
          event.clientY > r.bottom
        )
          closePanel();
      }
    }}
    oncancel={(e) => {
      e.preventDefault();
      closePanel();
    }}
  >
    {#key panel}<aside in:fly={{ y: 6, duration: motion.current ? 0 : 150 }}>
        <div class="sectionhead">
          <h2 id="panel-heading">
            {panel === "history"
              ? "Диалоги"
              : panel === "admin"
                ? "Настройки магазина"
                : panel === "stores"
                  ? "Сменить магазин"
                  : "Аккаунт"}
          </h2>
          <Button class="icon" aria-label="Закрыть" onclick={closePanel}>
            <X size={18} />
          </Button>
        </div>
        {#if panel === "history"}<Button onclick={reset}>
            <SquarePen size={15} /> Новый диалог
          </Button><label>
            Поиск<input bind:value={filter} placeholder="Название диалога" />
          </label>{#each history.filter((c) => c.name
              .toLowerCase()
              .includes(filter.toLowerCase())) as c}<Button
              class="row"
              onclick={() => guard(() => openRun(c.id, c.name))}
            >
              {c.name}
            </Button>{:else}<p>Диалогов нет</p>{/each}
        {:else if panel === "admin" && sess?.role === "owner"}<Admin
            {auditOrder}
            tenant={sess.active_tenant}
            oninspect={(event) =>
              guard(async () => {
                reset();
                if (event.intent_id) {
                  replaceState(
                    "/?intent=" + encodeURIComponent(event.intent_id),
                    {},
                  );
                  await boot();
                } else {
                  screen = "chat";
                  title = "История заказа";
                  await openCase(event.case_id);
                }
              })}
          />
        {:else if panel === "stores" && sess}
          <div class="store-options">
            {#each sess.memberships as m}
              {#if m.tenant_ref === sess.active_tenant}<div
                  class="menu-row selected-store"
                >
                  <Store size={16} /><span>
                    {m.label}<small>Текущий магазин</small>
                  </span><Check size={16} />
                </div>
              {:else}<Button
                  class="menu-row"
                  onclick={() => guard(() => switchStore(m.tenant_ref))}
                >
                  <Store size={16} /><span>
                    {m.label}<small>{roles[m.role]}</small>
                  </span><ChevronRight size={16} />
                </Button>{/if}
            {/each}
          </div>
        {:else if sess}
          <div class="identity">
            <b class="profile-avatar"><UserRound size={18} /></b>
            <div>
              <strong>{roles[sess.role]}</strong><small>{storeName}</small>
            </div>
          </div>
          <p class="role-scope">{access[sess.role]}</p>
          <label class="appearance-field">
            Тема<select bind:value={theme} onchange={applyTheme}>
              <option value="system">Системная</option><option value="light">
                Светлая
              </option><option value="dark">Тёмная</option>
            </select>
          </label>{#if sess.role === "owner"}<Button
              onclick={() => {
                auditOrder = "";
                panel = "admin";
              }}
            >
              <SlidersHorizontal size={16} /> Настройки магазина
            </Button>{/if}{#if demo}<details>
              <summary>
                Условия демо
              </summary>{#if sess.role === "owner" && sess.active_tenant === "beta"}<Button
                  onclick={() =>
                    guard(async () => {
                      await api("/v1/mock/refund-request", {});
                      reset();
                      await ask("Проверить возвраты");
                    })}
                >
                  Зарегистрировать второй запрос B31
                </Button>{/if}<label>
                <input
                  type="checkbox"
                  bind:checked={partial}
                  onchange={() =>
                    guard(() =>
                      api("/v1/mock/conditions", { partial, unknown }),
                    )}
                />Склад недоступен
              </label><label>
                <input
                  type="checkbox"
                  bind:checked={unknown}
                  onchange={() =>
                    guard(() =>
                      api("/v1/mock/conditions", { partial, unknown }),
                    )}
                />Потерян ответ исполнителя
              </label><label>
                <input
                  type="checkbox"
                  bind:checked={ambiguous}
                  onchange={() =>
                    guard(() =>
                      api("/v1/mock/conditions", {
                        partial,
                        unknown,
                        ambiguous,
                      }),
                    )}
                />Несколько совпадений при сверке
              </label><label>
                Состояние чека<select
                  bind:value={receiptState}
                  onchange={() =>
                    guard(() =>
                      api("/v1/mock/conditions", {
                        partial,
                        unknown,
                        receiptState,
                      }),
                    )}
                >
                  {#each [["available", "Доступен"], ["empty", "Пусто"], ["stale", "Устарел"], ["unavailable", "Недоступен"]] as v}<option
                      value={v[0]}
                    >
                      {v[1]}
                    </option>{/each}
                </select>
              </label>
            </details>{/if}
          <form class="switch-account" action="/auth/logout" method="post">
            <input
              type="hidden"
              name="csrf_token"
              value={sess.csrf_token}
            /><Button type="submit">
              <LogOut size={15} /> Сменить аккаунт
            </Button>
          </form>{/if}{#if error}<p role="alert">{error}</p>{/if}
      </aside>{/key}
  </dialog>{/if}
