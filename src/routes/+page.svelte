<script>
  import { replaceState } from "$app/navigation";
  import { tick, onMount, onDestroy } from "svelte";
  import { fly, fade, slide } from "svelte/transition";
  import { flip } from "svelte/animate";
  import {
    ArrowUp,
    ChevronRight,
    MessageSquare,
    Menu,
    PanelLeft,
    SquarePen,
    UserRound,
    Layers,
    RotateCcw,
    ChartColumn,
    Settings2,
    Clock3,
    X,
    Check,
    Store,
    LogOut,
    Bookmark,
    FlaskConical,
    Search,
  } from "lucide-svelte";
  import { ui, cx } from "../lib/ui";
  import { Button } from "@ui-sdk/svelte/button";
  import {
    Toast,
    ToastDescription,
    ToastRegion,
    ToastTitle,
    toast,
  } from "@ui-sdk/svelte/toast";
  import AgentActivity from "../lib/AgentActivity.svelte";
  import RunAnswer from "../lib/RunAnswer.svelte";
  import CaseCard from "../lib/CaseCard.svelte";
  import OperationCard from "../lib/OperationCard.svelte";
  import Dashboard from "../lib/Dashboard.svelte";
  import WorkspaceSearch from "../lib/WorkspaceSearch.svelte";
  import StoreSettings from "../lib/StoreSettings.svelte";
  import { readRun } from "../lib/run-stream";
  import { operation } from "../lib/client";
  import { request as api, demo, invalidate } from "../lib/api";
  import { roles, access, reasons, errors, dateTime } from "../lib/labels";
  import { ms, enter } from "../lib/motion.svelte.js";
  import "@fontsource-variable/inter";
  import "./style.css";

  let expanded = $state(false);
  let sess = $state(null),
    screen = $state("loading"),
    panel = $state(""),
    input = $state(""),
    busy = $state(false),
    error = $state(""),
    history = $state([]),
    personas = $state([]),
    csrf = $state(""),
    workspaceSearch = $state(),
    theme = $state("system"),
    commands = $state([]),
    homeRun = $state(null),
    settingsTab = $state("rules"),
    auditOrder = $state("");
  let conditions = $state({
    partial: false,
    unknown: false,
    ambiguous: false,
    receiptState: "available",
  });

  // The conversation is append-only: every answer, card and operation
  // stays in the feed, and only the newest of each kind accepts actions.
  let thread = $state([]);
  let seq = 0,
    epoch = 0,
    stream;
  let currentPeriod = "today";
  const last = (type) => thread.findLast((e) => e.type === type);
  let runE = $derived(last("run"));
  let run = $derived(runE?.run);
  let caseE = $derived(last("case"));
  let intentE = $derived(last("intent"));
  const at = (e) => (e ? thread.indexOf(e) : -1);
  const terminal = (s) => ["REJECTED", "EXPIRED", "FAILED"].includes(s);
  let finished = $derived(
    ["FAILED", "PARTIAL", "COMPLETE"].includes(run?.run_state),
  );
  let storeName = $derived(
    sess?.memberships.find((x) => x.tenant_ref === sess.active_tenant)?.label ||
      "Магазин",
  );
  let quick = $derived([
    { icon: Layers, text: "Разобрать заказы" },
    { icon: ChartColumn, text: "Сводка магазина" },
    { icon: RotateCcw, text: "Проверить возвраты" },
  ]);

  let scrollArea = $state();
  let following = $state(true);
  let previousScrollTop = 0;
  function scrollToLatest() {
    following = true;
    if (scrollArea) scrollArea.scrollTop = scrollArea.scrollHeight;
  }
  function trackScroll() {
    if (screen !== "chat" || !scrollArea) return;
    const { scrollTop, clientHeight, scrollHeight } = scrollArea;
    if (scrollHeight - clientHeight - scrollTop <= 4) following = true;
    else if (scrollTop < previousScrollTop - 1) following = false;
    previousScrollTop = scrollTop;
  }
  function followThread(element) {
    following = true;
    let frame;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (following && element.isConnected) scrollToLatest();
      });
    });
    observer.observe(element);
    observer.observe(scrollArea || element.closest(".scroll-area"));
    return {
      destroy() {
        observer.disconnect();
        cancelAnimationFrame(frame);
      },
    };
  }
  function push(entry) {
    if (entry.type === "user") following = true;
    thread.push({ key: ++seq, ...entry });
    return thread[thread.length - 1];
  }
  function say(text, extra = {}) {
    return push({ type: "note", text, ...extra });
  }

  function reset() {
    epoch++;
    stream?.abort();
    busy = false;
    screen = "home";
    thread = [];
    error = "";
    input = "";
    if (typeof window !== "undefined") replaceState("/", {});
  }
  async function guard(fn) {
    error = "";
    try {
      await fn();
    } catch (e) {
      if (e.name === "AbortError") return;
      const text = errors[e.message] || e.message;
      if (e.status === 401) return login();
      if (e.message === "SESSION_CONTEXT_CHANGED") {
        reset();
        await boot();
      }
      if (screen === "chat") say(text, { tone: "error" });
      else error = text;
    }
  }
  async function login() {
    screen = "login";
    const r = await fetch("/auth/demo-accounts");
    csrf = r.headers.get("X-CSRF-Token");
    personas = r.ok ? await r.json() : [];
  }
  async function loadHomeRun() {
    const id = sess.last_run_id || history[0]?.id;
    if (!id) {
      homeRun = null;
      return;
    }
    try {
      homeRun = await api("/v1/runs/" + encodeURIComponent(id));
    } catch (err) {
      if (err.status !== 404) throw err;
      homeRun = null;
    }
  }
  async function boot() {
    screen = "loading";
    sess = await operation("GET /v1/session", {}, undefined);
    if (!sess.memberships.length || !sess.active_tenant) return login();
    commands = await api("/v1/commands");
    if (demo) history = await api("/v1/mock/history");
    const url = new URL(location.href);
    if (url.searchParams.has("login")) return login();
    if (url.searchParams.has("intent")) {
      await openIntent(url.searchParams.get("intent"));
    } else if (url.searchParams.has("run")) {
      const id = url.searchParams.get("run");
      screen = "chat";
      push({
        type: "user",
        text: history.find((h) => h.id === id)?.name || "Разбор заказов",
      });
      await openRun(id);
    } else {
      await loadHomeRun();
      screen = "home";
    }
  }
  async function openIntent(id) {
    const sourceRun = run;
    let caseEntry;
    screen = "chat";
    const intent = await api("/v1/intents/" + id);
    if (intent.ui?.case_id) {
      const c = await api("/v1/cases/" + intent.ui.case_id);
      caseEntry = push({ type: "case", item: c, sourceRun, receipt: null });
    }
    const e = push({ type: "intent", intent, caseEntry, receipt: null });
    replaceState("/?intent=" + id, {});
    if (["APPROVED", "SENDING", "SUBMITTED"].includes(intent.intent_state))
      await refreshOutcome(e, epoch);
    else if (intent.intent_state === "SUCCEEDED") await loadReceipt(e);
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
    const shortcut = async (e) => {
      if (
        !workspaceSearch ||
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.shiftKey ||
        !(e.code === "KeyK" || e.key.toLowerCase() === "k")
      )
        return;
      if (document.querySelector("dialog[open]") && !panel) return;
      e.preventDefault();
      e.stopPropagation();
      if (panel) await closePanel();
      workspaceSearch?.focus();
    };
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  });
  onMount(() => {
    theme = localStorage.getItem("or-theme") || "system";
    applyTheme();
    channel = new BroadcastChannel("orderrescue-context");
    channel.onmessage = () => {
      invalidate();
      reset();
      history = [];
      homeRun = null;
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
    reset();
    await closePanel();
    sess = await api("/v1/session/switch", { target_tenant_ref: t });
    channel?.postMessage("switch");
    history = [];
    homeRun = null;
    commands = await api("/v1/commands");
    if (demo) history = await api("/v1/mock/history");
    await loadHomeRun();
    toast.success("Магазин переключён", { description: storeName });
  }

  async function openRun(id, delay = 0) {
    const token = epoch;
    stream?.abort();
    stream = new AbortController();
    const e = push({ type: "run", id, run: null, busy: true });
    busy = true;
    replaceState("/?run=" + encodeURIComponent(id), {});
    try {
      if (delay > 0)
        await new Promise((r) => setTimeout(r, Math.min(delay, 30000)));
      if (token !== epoch) return;
      for await (const snapshot of readRun(id, stream.signal)) {
        if (token !== epoch) return;
        e.run = snapshot;
      }
    } finally {
      e.busy = false;
      if (token === epoch) busy = false;
    }
    return e;
  }

  async function ask(text = input, command = "") {
    text = text.trim();
    if (!text || busy) return;
    if (screen !== "chat") {
      thread = [];
      screen = "chat";
    }
    input = "";
    push({ type: "user", text });
    const match = text.match(/\b([ab]\d{2})\b/i);
    const dash = /сводк|дашборд|сколько заказов/i.test(text);
    if (/кто.*(подтверд|одобр|согласова)/i.test(text)) {
      if (sess.role !== "owner")
        return say("Журнал действий доступен владельцу магазина.");
      return audit(match?.[1]?.toUpperCase() || "");
    }
    if (!demo && dash && run && finished) return dashboard();
    if (
      (!demo || !/склад|статус|отч[её]т|итог|остатк|вернуть/i.test(text)) &&
      !match &&
      !dash &&
      !command &&
      !/разб|заказ|проблем|плат[её]ж|возврат|проверь/i.test(text)
    ) {
      const current = epoch;
      busy = true;
      try {
        const matched =
          demo &&
          (await api("/v1/mock/workflow-match?q=" + encodeURIComponent(text)))
            .matched;
        if (current !== epoch) return;
        if (!matched)
          return say("Уточните, что сделать. Я умею так:", {
            chips: quick.map((q) => q.text),
          });
      } finally {
        if (current === epoch) busy = false;
      }
    }
    const period = command
      ? commands.find((c) => c.command_id === command)?.period_rule || "today"
      : /вчера/i.test(text)
        ? "yesterday"
        : "today";
    currentPeriod = period;
    const token = epoch;
    busy = true;
    try {
      const r = await api("/v1/runs", {
        ...(command
          ? { command_id: command }
          : { kind: "scan_exceptions", period }),
        ...(demo ? { request_text: text } : {}),
      });
      if (token !== epoch) return;
      const e = await openRun(r.run_id, r.poll_after_ms);
      if (!e?.run || token !== epoch) return;
      homeRun = e.run;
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
        const found = e.run.cases.find((c) =>
          c.reason_codes.includes("REFUND_REQUESTED"),
        );
        if (found) await openCase(found.case_id);
      } else if (match) await openCase("case_" + match[1].toLowerCase());
      else if (dash) await dashboard();
    } finally {
      if (token === epoch) busy = false;
    }
  }

  async function loadMore(e) {
    const current = e.run;
    const page = await api(
      "/v1/runs/" +
        encodeURIComponent(current.run_id) +
        "?cursor=" +
        encodeURIComponent(current.next_cursor),
    );
    if (e.run.next_cursor !== current.next_cursor) return;
    const cases = new Map(current.cases.map((c) => [c.case_id, c]));
    for (const c of page.cases) cases.set(c.case_id, c);
    e.run = {
      ...e.run,
      cases: [...cases.values()],
      next_cursor: page.next_cursor,
    };
  }
  async function dashboard() {
    const id = run.run_id;
    const value = await operation("GET /v1/dashboard", {}, undefined, {
      query: new URLSearchParams({ run_id: id }),
    });
    if (run?.run_id !== id) return;
    push({ type: "dashboard", summary: value, run });
  }
  async function refreshDashboard(e) {
    e.summary = await operation("GET /v1/dashboard", {}, undefined, {
      query: new URLSearchParams({ run_id: e.run.run_id }),
    });
  }
  async function openCase(id, sourceRun = run) {
    const token = epoch;
    const c = await api("/v1/cases/" + id);
    if (token !== epoch) return;
    const e = push({ type: "case", item: c, sourceRun, receipt: null });
    if (c.existing_intent_id) {
      const intent = await api("/v1/intents/" + c.existing_intent_id);
      if (token === epoch)
        push({ type: "intent", intent, caseEntry: e, receipt: null });
    }
    const ref = c.facts.find((f) => f.object_ref)?.object_ref;
    if (ref) e.receipt = await receiptState(c.case_id, ref);
  }
  async function receiptState(caseId, ref) {
    const out = await api(
      "/v1/cases/" + caseId + "/receipts?object_ref=" + encodeURIComponent(ref),
    );
    return out.state;
  }
  async function loadReceipt(e) {
    const c = e.caseEntry?.item;
    if (!c) return;
    const ref =
      e.intent.object_ref ||
      c.facts.find((f) => f.object_ref)?.object_ref ||
      e.intent.intent_id;
    e.receipt = await receiptState(c.case_id, ref);
  }
  async function prepare(type, payload = {}) {
    const context = epoch,
      caseEntry = caseE,
      item = caseEntry.item;
    const body = { type, expected_case_version: item.case_version, ...payload };
    if (type === "SEND_MESSAGE")
      Object.assign(body, {
        template_id: "payment_ready",
        source_intent_id: intentE.intent.intent_id,
      });
    const result = await api("/v1/cases/" + item.case_id + "/intents", body);
    if (context !== epoch) return;
    push({ type: "intent", intent: result, caseEntry, receipt: null });
    replaceState("/?intent=" + result.intent_id, {});
  }
  async function refreshOutcome(e, token) {
    const id = e.intent.intent_id;
    while (token === epoch) {
      const next = await api("/v1/intents/" + id);
      if (token !== epoch) return;
      e.intent = next;
      if (next.intent_state === "SUCCEEDED") {
        if (next.preview?.type === "REFUND" && e.caseEntry) {
          const updated = await api("/v1/cases/" + e.caseEntry.item.case_id);
          if (token !== epoch) return;
          e.caseEntry.item = updated;
        }
        await loadReceipt(e);
      }
      if (!["SENDING", "APPROVED", "SUBMITTED"].includes(next.intent_state))
        break;
      await new Promise((r) => setTimeout(r, 550));
    }
  }
  async function decide(e, op) {
    if (busy) return;
    busy = true;
    const token = epoch;
    try {
      const i = e.intent;
      await api(
        "/v1/intents/" + i.intent_id + "/" + op,
        op === "approve"
          ? {
              action_token:
                i.action_token || i.ui?.primary_action?.action_token,
            }
          : {},
        { headers: { "If-Match": '"' + i.version + '"' } },
      );
      await refreshOutcome(e, token);
    } finally {
      if (token === epoch) busy = false;
    }
  }
  async function copyLink(e, kind) {
    await navigator.clipboard.writeText(
      location.origin + "/?intent=" + e.intent.intent_id,
    );
    toast.success("Ссылка скопирована", {
      description:
        kind === "owner"
          ? "Отправьте её владельцу: он откроет операцию и подтвердит её."
          : "Ссылка ведёт на эту операцию для проверки по журналу.",
    });
  }
  async function evidence({ sourceRun, item }) {
    const q = new URLSearchParams({
      run_id: sourceRun.run_id,
      case_id: item.case_id,
      limit: sourceRun.evidence_limit,
      before_seq: sourceRun.before_seq,
    });
    return api("/v1/evidence/audit?" + q);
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
    toast.success("Быстрый запрос сохранён", {
      description:
        scope === "shared"
          ? "Кнопка появится у всех сотрудников магазина."
          : "Запрос появится на главном экране.",
    });
  }
  async function audit(order) {
    const a = await api(
      "/v1/audit?from=2000-01-01T00:00:00Z&to=" +
        encodeURIComponent(new Date().toISOString()),
    );
    const events = [...a.events]
      .reverse()
      .filter(
        (e) =>
          !order || e.case_id?.toLowerCase() === "case_" + order.toLowerCase(),
      );
    push({ type: "audit", order, events });
  }
  function openSettings(tab = "rules", order = "") {
    settingsTab = tab;
    auditOrder = order;
    screen = "settings";
    replaceState("/", {});
  }
  async function inspect(ev) {
    reset();
    if (ev.intent_id) await openIntent(ev.intent_id);
    else {
      screen = "chat";
      push({ type: "user", text: "История заказа" });
      await openCase(ev.case_id);
    }
  }
  const commandName = (c) =>
    ({ daily_scan: "Ежедневный разбор" })[c.label_code] ||
    c.label ||
    "Быстрый запрос";
  const commandHint = (c) =>
    c.filters?.reason_codes?.length
      ? reasons[c.filters.reason_codes[0]]
      : c.scope === "shared"
        ? "для всех"
        : "";
  async function setCondition(next) {
    Object.assign(conditions, next);
    await api("/v1/mock/conditions", { ...conditions });
  }
</script>

<svelte:head><title>OrderRescue — рабочее пространство</title></svelte:head>
<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && panel) {
      e.preventDefault();
      closePanel();
    }
  }}
/>

{#snippet railLabel(text)}
  {#if expanded}<span
      class="min-w-0 truncate text-[13px] leading-4"
      in:fade={{ duration: ms(120) }}
    >
      {text}
    </span>{/if}
{/snippet}

{#snippet navItem(
  Icon,
  label,
  action,
  mobile,
  current = false,
  accessibleName = label,
)}
  <Button
    class={mobile ? ui.row + " justify-start px-2" : ""}
    aria-label={accessibleName}
    aria-current={current ? "page" : undefined}
    title={accessibleName}
    onclick={action}
  >
    <Icon class="size-[18px] shrink-0" />
    {#if mobile}{label}{:else}{@render railLabel(label)}{/if}
  </Button>
{/snippet}
{#snippet recentChats(mobile)}
  {#if history.length}
    <section
      aria-label="Недавние диалоги"
      class="min-h-0 min-w-0 overflow-y-auto border-t border-line pt-3"
    >
      <h2 class="mb-1 px-2 text-xs font-medium text-mute">Недавние</h2>
      {#each history.slice(0, 5) as chat (chat.id)}
        <button
          title={chat.name}
          class="flex min-h-10 w-full min-w-0 items-center gap-3 rounded-lg px-2 text-left text-sm hover:bg-soft"
          onclick={() =>
            guard(async () => {
              if (mobile) await closePanel();
              reset();
              screen = "chat";
              push({ type: "user", text: chat.name });
              await openRun(chat.id);
            })}
        >
          <MessageSquare class="size-[18px] shrink-0" /><span class="truncate">
            {chat.name}
          </span>
        </button>
      {/each}
    </section>
  {/if}
{/snippet}
{#snippet mainLinks(mobile)}
  {@render navItem(
    SquarePen,
    "Новый диалог",
    async () => {
      if (mobile) await closePanel();
      reset();
    },
    mobile,
    screen === "home",
  )}
  {#if sess?.role === "owner"}
    {@render navItem(
      Settings2,
      "Настройки магазина",
      async () => {
        if (mobile) await closePanel();
        openSettings();
      },
      mobile,
      screen === "settings",
    )}
  {/if}
{/snippet}
{#snippet storeLinks(mobile)}
  {#if demo && sess}
    {@render navItem(
      FlaskConical,
      "Условия демо",
      () => (panel = "demo"),
      mobile,
    )}
  {/if}
  {#if sess?.memberships.length > 1}
    {@render navItem(
      Store,
      "Сменить магазин",
      () => (panel = "stores"),
      mobile,
      false,
      "Сменить магазин: " + storeName,
    )}
  {/if}
{/snippet}

<div class="flex h-dvh overflow-hidden bg-paper text-ink">
  <nav
    class={cx(
      "rail flex max-md:hidden shrink-0 flex-col gap-1 overflow-y-auto overflow-x-hidden border-r border-line bg-card p-2 transition-[width] duration-150 [&_button]:flex [&_button]:h-11 [&_button]:shrink-0 [&_button]:items-center [&_button]:gap-3 [&_button]:rounded-lg [&_button]:px-[13px] [&_button]:text-left [&_button]:hover:bg-soft [&_button[aria-current=page]]:bg-soft [&_svg]:size-[18px] [&_svg]:shrink-0",
      expanded ? "w-[220px]" : "w-[60px]",
      (screen === "login" || screen === "loading") && "hidden",
    )}
    aria-label="Навигация кабинета"
  >
    <Button
      class="rail-toggle"
      aria-label={expanded ? "Свернуть панель" : "Раскрыть панель"}
      aria-expanded={expanded}
      onclick={() => (expanded = !expanded)}
      title={expanded ? "Свернуть панель" : "Раскрыть панель"}
    >
      <PanelLeft />{@render railLabel("Свернуть панель")}
    </Button>
    {@render mainLinks(false)}
    {#if expanded && sess}{@render recentChats(false)}{/if}
    <div
      class="rail-bottom mt-auto grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 border-t border-line pt-2"
    >
      {@render storeLinks(false)}
      {#if sess}<Button
          class="account-trigger"
          aria-label="Аккаунт"
          aria-haspopup="dialog"
          aria-expanded={panel === "account"}
          onclick={() => (panel = "account")}
          title={"Аккаунт · " + roles[sess.role]}
        >
          <b
            class="profile-avatar grid size-[18px] shrink-0 place-items-center rounded-full bg-soft ring-4 ring-soft"
            aria-hidden="true"
          >
            <UserRound />
          </b>
          {#if expanded}<span
              class="account-copy grid min-w-0 content-center gap-0.5 text-[13px] leading-4 font-medium [&_small]:truncate [&_small]:text-[11px] [&_small]:leading-3 [&_small]:text-mute"
              in:fade={{ duration: ms(120) }}
            >
              {roles[sess.role]}<small>{storeName}</small>
            </span>{/if}
        </Button>{/if}
    </div>
  </nav>

  <div
    class:workspace-grid={screen === "home" || screen === "chat"}
    class="desk flex min-w-0 flex-1 flex-col"
  >
    {#if screen !== "login" && screen !== "loading" && sess}
      <header
        class="flex h-12 shrink-0 items-center justify-between border-b border-line bg-paper gap-2 px-3"
      >
        <Button
          class={ui.icon + " md:hidden!"}
          aria-label="Открыть меню"
          aria-haspopup="dialog"
          aria-expanded={panel === "menu"}
          onclick={() => (panel = "menu")}
        >
          <Menu />
        </Button>
        {#key sess.active_tenant + ":" + sess.session_epoch}
          <WorkspaceSearch
            bind:this={workspaceSearch}
            {history}
            {quick}
            {commands}
            {commandName}
            role={sess.role}
            onpick={(item) =>
              guard(async () => {
                if (item.tab) return openSettings(item.tab);
                reset();
                if (item.group === "Команда")
                  return ask(item.label, item.command);
                screen = "chat";
                push({ type: "user", text: item.label });
                if (item.group === "Заказ") await openCase(item.id);
                else await openRun(item.id);
              })}
          />
        {/key}
        <Button
          class={ui.icon + " md:hidden!"}
          aria-label="Аккаунт"
          aria-haspopup="dialog"
          onclick={() => (panel = "account")}
        >
          <UserRound />
        </Button>
      </header>
    {/if}
    <div
      class="scroll-area min-h-0 flex-1 overflow-y-auto"
      bind:this={scrollArea}
      onscroll={trackScroll}
    >
      <main
        class={cx(
          "mx-auto w-full px-4 pb-8 sm:px-6",
          screen === "settings" && settingsTab === "scenario"
            ? "scenario-page settings-page max-w-none"
            : screen === "settings"
              ? "settings-page max-w-none"
              : "max-w-3xl",
          screen === "home" || screen === "login"
            ? "pt-6 md:pt-[clamp(48px,8vh,96px)]"
            : "pt-6",
        )}
      >
        {#if screen === "loading"}
          {#if error}
            <div class="grid justify-items-start gap-3">
              <p role="alert">{error}</p>
              <Button class={ui.btn} onclick={() => guard(boot)}>
                Повторить загрузку
              </Button>
            </div>
          {:else}
            <p role="status" class={ui.hint}>Загружаем кабинет…</p>
          {/if}
        {:else if screen === "login"}
          <section class="sign-in mx-auto grid max-w-lg gap-6" in:fly={enter()}>
            <h1
              class="text-4xl leading-tight font-semibold tracking-[-.055em] sm:text-6xl"
            >
              Вход в кабинет
            </h1>
            {#if personas.length}
              <p>Выберите магазин и роль для демонстрации.</p>
              {#each [...new Set(personas.map((p) => p.label))] as label}
                <section class="persona-group grid gap-2 [&_h2]:font-semibold">
                  <h2>{label}</h2>
                  {#each personas.filter((p) => p.label === label) as p}
                    <form method="post" action="/auth/demo/start">
                      <input type="hidden" name="csrf_token" value={csrf} />
                      <input
                        type="hidden"
                        name="persona_key"
                        value={p.persona_key}
                      />
                      <Button
                        type="submit"
                        class="persona-row flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-soft [&_svg]:size-4 [&_span]:flex-1 [&_small]:block [&_small]:text-mute"
                        aria-label={"Войти: " + p.label + ", " + roles[p.role]}
                      >
                        <UserRound /><span>
                          {roles[p.role]}<small>{access[p.role]}</small>
                        </span><ChevronRight />
                      </Button>
                    </form>
                  {/each}
                </section>
              {/each}
            {/if}
            {#if !demo || !personas.length}<a
                class={ui.primary}
                href="/auth/login"
              >
                Войти через Keycloak
              </a>{/if}
          </section>
        {:else if screen === "settings" && sess?.role === "owner"}
          <div
            class:scenario-settings={settingsTab === "scenario"}
            in:fly={enter()}
          >
            {#if thread.length}<Button
                class={ui.link}
                onclick={() => (screen = "chat")}
              >
                ← Вернуться к диалогу
              </Button>{/if}
            {#key sess.active_tenant}
              <StoreSettings
                tenant={sess.active_tenant}
                {storeName}
                bind:tab={settingsTab}
                {auditOrder}
                oninspect={(ev) => guard(() => inspect(ev))}
              />
            {/key}
          </div>
        {:else if screen === "home"}
          <section class="welcome grid gap-5 bg-paper" in:fly={enter()}>
            <div class="grid gap-2">
              <small class="hidden text-sm text-mute md:block">
                {storeName}
              </small>
              <h1
                class="text-[36px] leading-tight font-semibold tracking-[-.045em] sm:text-5xl"
              >
                Диалоги
              </h1>
            </div>
            <section
              aria-label="Последняя проверка"
              class="grid gap-3 border-y border-line py-4"
            >
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <h2 class="text-base font-semibold">Заказы для проверки</h2>
                {#if homeRun && history.find((c) => c.id === homeRun.run_id)?.time}
                  <small class="text-mute">
                    Проверено в {history.find((c) => c.id === homeRun.run_id)
                      .time}
                  </small>
                {/if}
              </div>
              {#each homeRun?.cases || [] as c}
                <button
                  class="flex min-h-11 items-center gap-3 border-b border-line py-2 text-left hover:text-accent"
                  onclick={() =>
                    guard(async () => {
                      reset();
                      screen = "chat";
                      push({ type: "user", text: "Заказ " + c.order_ref });
                      await openCase(c.case_id, homeRun);
                    })}
                >
                  <b>{c.order_ref}</b><span class="flex-1">
                    {c.reason_codes
                      .map((code) => reasons[code] || "Проверить заказ")
                      .join(" · ")}
                  </span><ChevronRight class="size-4" />
                </button>
              {:else}
                <p class="text-mute">
                  {homeRun?.run_state === "COMPLETE"
                    ? "При последней проверке проблемных заказов не найдено."
                    : homeRun
                      ? "Проверка ещё не дала полного результата."
                      : "Запустите первый разбор заказов магазина."}
                </p>
              {/each}
              <Button
                class={ui.btn + " justify-self-start"}
                onclick={() => guard(() => ask(quick[0].text))}
              >
                {quick[0].text}<ChevronRight />
              </Button>
            </section>
          </section>
          <section class="mt-7 grid gap-2" aria-label="Быстрые запросы">
            <h2 class="text-sm font-medium text-mute">Быстрые запросы</h2>
            <div class="flex flex-wrap gap-2">
              {#each quick.slice(1) as q}
                {@const Icon = q.icon}
                <Button class={ui.btn} onclick={() => guard(() => ask(q.text))}>
                  <Icon />{q.text}
                </Button>
              {/each}
              {#each commands as c (c.command_id)}
                <Button
                  class={ui.btn}
                  onclick={() => guard(() => ask(commandName(c), c.command_id))}
                >
                  <Bookmark />{commandName(c)}{#if commandHint(c)}
                    · {commandHint(c)}{/if}
                </Button>
              {/each}
            </div>
          </section>
          {#if error}<p
              role="alert"
              class="error mt-3 text-danger"
              in:fade={{ duration: ms(120) }}
            >
              {error}
            </p>{/if}
        {:else if screen === "chat"}
          <div use:followThread class="thread grid min-w-0 gap-6">
            {#each thread as e (e.key)}
              <div
                class="entry grid min-w-0 scroll-mt-6 gap-4"
                data-entry={e.key}
                data-type={e.type}
                in:fly={enter()}
              >
                {#if e.type === "user"}
                  <p
                    class="bubble ml-auto w-fit min-w-0 max-w-[90%] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl rounded-br-sm bg-soft px-4 py-3 text-base"
                  >
                    {e.text}
                  </p>
                {:else if e.type === "run"}
                  {#if e.run?.workflow}<p class="text-sm font-medium">
                      Сценарий · {e.run.workflow.name}
                      <small class="text-mute">
                        v{e.run.workflow.revision}
                      </small>
                    </p>{/if}
                  <AgentActivity
                    events={e.run?.events || []}
                    pending={e.busy && !e.run}
                  />
                  {#if e.run}
                    <RunAnswer
                      run={e.run}
                      role={sess?.role}
                      live={e === runE}
                      oncase={(id) => guard(() => openCase(id, e.run))}
                      ondashboard={() => guard(dashboard)}
                      onsave={(scope) => guard(() => saveCmd(scope))}
                      onmore={() => guard(() => loadMore(e))}
                    />
                  {/if}
                {:else if e.type === "case"}
                  <CaseCard
                    item={e.item}
                    role={sess?.role}
                    receipt={e.receipt}
                    hasRun={!!e.sourceRun}
                    compact={e !== caseE}
                    live={e === caseE &&
                      !(
                        at(intentE) > at(e) &&
                        !terminal(intentE.intent.intent_state)
                      )}
                    onprepare={(type, payload) =>
                      guard(() => prepare(type, payload))}
                    onopenintent={(id) =>
                      guard(async () => {
                        const intent = await api("/v1/intents/" + id);
                        push({
                          type: "intent",
                          intent,
                          caseEntry: e,
                          receipt: null,
                        });
                        replaceState("/?intent=" + id, {});
                      })}
                    onhistory={() => evidence(e)}
                  />
                {:else if e.type === "intent"}
                  <OperationCard
                    intent={e.intent}
                    orderRef={e.caseEntry?.item.order_ref}
                    role={sess?.role}
                    live={e === intentE && at(e) > at(caseE)}
                    {busy}
                    receipt={e.receipt}
                    remaining={e.caseEntry?.item.refund_requests?.find(
                      (r) =>
                        r.refund_request_ref === e.intent.refund_request_ref,
                    )?.available_minor ??
                      e.caseEntry?.item.refund_requests?.[0]?.available_minor}
                    onapprove={() => guard(() => decide(e, "approve"))}
                    onreject={() => guard(() => decide(e, "reject"))}
                    onreconcile={() => guard(() => decide(e, "reconcile"))}
                    oncopy={(kind) => guard(() => copyLink(e, kind))}
                    onsendlink={() => guard(() => prepare("SEND_MESSAGE"))}
                  />
                {:else if e.type === "dashboard"}
                  <Dashboard
                    value={e.summary}
                    run={e.run}
                    role={sess?.role}
                    oncase={(id) => guard(() => openCase(id, e.run))}
                    onchange={() => refreshDashboard(e)}
                    onsave={(segment) =>
                      guard(() => saveCmd("personal", segment))}
                  />
                {:else if e.type === "audit"}
                  <article class={ui.card} aria-label="Журнал действий">
                    <h3>
                      Кто подтверждал{e.order
                        ? " операции по " + e.order
                        : " операции"}
                    </h3>
                    <ol
                      class="audit-inline grid gap-3 [&_small]:block [&_small]:text-mute"
                    >
                      {#each e.events as ev}
                        <li>
                          <span>
                            {{
                              SUCCEEDED: "Выполнено",
                              APPROVED: "Подтвердил",
                              REJECTED: "Отклонил",
                            }[ev.event_code] || ev.event_code} · {roles[
                              ev.actor_role
                            ] || "Система"}
                            <small>{dateTime(ev.occurred_at)}</small>
                          </span>
                          {#if ev.intent_id}<Button
                              class={ui.ghost}
                              onclick={() => guard(() => inspect(ev))}
                            >
                              Открыть операцию
                            </Button>{/if}
                        </li>
                      {:else}<li class="hint text-sm text-mute">
                          Записей пока нет.
                        </li>{/each}
                    </ol>
                    <Button
                      class={ui.link}
                      onclick={() => openSettings("audit", e.order)}
                    >
                      Открыть весь журнал
                    </Button>
                  </article>
                {:else if e.type === "note"}
                  <div
                    class="note grid gap-3"
                    data-tone={e.tone}
                    role={e.tone === "error" ? "alert" : "status"}
                  >
                    <p>{e.text}</p>
                    {#if e.chips}<div class={ui.actions}>
                        {#each e.chips as chip}<Button
                            class={ui.chip}
                            onclick={() => guard(() => ask(chip))}
                          >
                            {chip}
                          </Button>{/each}
                      </div>{/if}
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </main>
    </div>
    {#if screen === "chat" && !following}<div
        class="relative z-10 flex justify-center"
      >
        <Button
          class={ui.btn + " absolute bottom-2 shadow-sm"}
          onclick={scrollToLatest}
        >
          К последнему сообщению
        </Button>
      </div>{/if}
    {#if screen === "home" || screen === "chat"}
      <form
        class="composer mx-auto mb-[max(12px,env(safe-area-inset-bottom))] flex w-[calc(100%-2rem)] max-w-[720px] items-end gap-3 rounded-2xl border border-line bg-card p-3 shadow-sm focus-within:ring-4 focus-within:ring-accent-soft sm:mb-5"
        onsubmit={(e) => {
          e.preventDefault();
          guard(() => ask());
        }}
      >
        <textarea
          class="min-h-10 max-h-36 min-w-0 flex-1 field-sizing-content resize-none overflow-y-auto bg-transparent px-1 py-2 text-base leading-6 outline-none"
          rows="1"
          aria-label="Сообщение"
          placeholder={screen === "chat"
            ? "Сообщение о заказе…"
            : "Спросите о заказах…"}
          bind:value={input}
          onkeydown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
              e.preventDefault();
              guard(() => ask());
            }
          }}></textarea>
        <Button
          type="submit"
          class="send grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-white disabled:bg-soft disabled:text-mute [&_svg]:size-4"
          aria-label="Отправить"
          disabled={!input.trim() || busy}
        >
          <ArrowUp />
        </Button>
      </form>
    {/if}
  </div>
</div>

<ToastRegion
  side="bottom"
  align="center"
  class="toasts pointer-events-none fixed inset-x-4 bottom-24 z-40 mx-auto grid max-w-sm gap-2"
>
  <Toast
    class="toast flex items-center gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-md transition duration-150 data-starting-style:translate-y-2 data-starting-style:opacity-0 data-ending-style:opacity-0 [&_svg]:size-4 [&_svg]:text-ok"
  >
    <Check aria-hidden="true" />
    <div>
      <ToastTitle />
      <ToastDescription />
    </div>
  </Toast>
</ToastRegion>

{#if panel}<dialog
    bind:this={dialog}
    class={cx(
      "fixed m-0 overflow-y-auto bg-card text-ink shadow-lg",
      cx(
        "inset-auto bottom-0 left-0 max-h-[85dvh] w-full max-w-full rounded-t-2xl border border-line md:bottom-3 md:w-80 md:rounded-2xl",
        expanded ? "md:left-[232px]" : "md:left-[72px]",
      ),
    )}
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
    {#key panel}<aside
        class="grid gap-4 p-4 sm:p-5 [&_select]:min-h-10"
        in:fly={{ y: 6, duration: ms(150) }}
      >
        <div
          class="sectionhead flex min-h-10 items-center justify-between gap-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:font-semibold"
        >
          <h2 id="panel-heading">
            {{
              menu: "Меню",
              stores: "Сменить магазин",
              demo: "Условия демо",
              account: "Аккаунт",
            }[panel]}
          </h2>
          <Button class={ui.icon} aria-label="Закрыть" onclick={closePanel}>
            <X />
          </Button>
        </div>
        {#if panel === "menu"}
          <nav class="grid" aria-label="Навигация кабинета">
            {@render mainLinks(true)}
            {@render recentChats(true)}
            {@render storeLinks(true)}
          </nav>
        {:else if panel === "stores" && sess}
          <div class="store-options grid gap-1">
            {#each sess.memberships as m}
              {#if m.tenant_ref === sess.active_tenant}
                <div
                  class="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-soft [&_svg]:size-4 [&_span]:flex-1 [&_small]:block [&_small]:text-mute bg-soft"
                >
                  <Store /><span>
                    {m.label}<small>Текущий магазин</small>
                  </span><Check />
                </div>
              {:else}
                <Button
                  class="menu-row flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-soft [&_svg]:size-4 [&_span]:flex-1 [&_small]:block [&_small]:text-mute"
                  onclick={() => guard(() => switchStore(m.tenant_ref))}
                >
                  <Store /><span>
                    {m.label}<small>{roles[m.role]}</small>
                  </span><ChevronRight />
                </Button>
              {/if}
            {/each}
          </div>
        {:else if panel === "demo"}
          <p class="hint text-sm text-mute">
            Переключатели меняют ответы демо-сервера для показа сбоев.
          </p>
          <label class="check flex min-h-10 items-center gap-3">
            <input
              type="checkbox"
              checked={conditions.partial}
              onchange={(e) =>
                guard(() => setCondition({ partial: e.currentTarget.checked }))}
            />Склад недоступен
          </label>
          <label class="check flex min-h-10 items-center gap-3">
            <input
              type="checkbox"
              checked={conditions.unknown}
              onchange={(e) =>
                guard(() => setCondition({ unknown: e.currentTarget.checked }))}
            />Потерян ответ исполнителя
          </label>
          <label class="check flex min-h-10 items-center gap-3">
            <input
              type="checkbox"
              checked={conditions.ambiguous}
              onchange={(e) =>
                guard(() =>
                  setCondition({ ambiguous: e.currentTarget.checked }),
                )}
            />Несколько совпадений при сверке
          </label>
          <label class={ui.label}>
            Состояние чека<select
              class={ui.input}
              value={conditions.receiptState}
              onchange={(e) =>
                guard(() =>
                  setCondition({ receiptState: e.currentTarget.value }),
                )}
            >
              {#each [["available", "Доступен"], ["empty", "Пусто"], ["stale", "Устарел"], ["unavailable", "Недоступен"]] as v}
                <option value={v[0]}>{v[1]}</option>
              {/each}
            </select>
          </label>
          {#if sess?.role === "owner" && sess.active_tenant === "beta"}
            <Button
              class={ui.btn}
              onclick={() =>
                guard(async () => {
                  await api("/v1/mock/refund-request", {});
                  await closePanel();
                  reset();
                  await ask("Проверить возвраты");
                })}
            >
              Зарегистрировать второй запрос B31
            </Button>
          {/if}
        {:else if sess}
          <div class="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-3">
            <span
              class="grid size-10 place-items-center rounded-full bg-soft text-mute"
            >
              <UserRound class="size-[18px]" />
            </span>
            <div class="min-w-0">
              <strong class="block truncate text-sm font-semibold">
                {storeName}
              </strong><span class="block text-xs leading-4 text-mute">
                {roles[sess.role]}
              </span>
            </div>
          </div>
          <label
            class="flex min-h-11 items-center justify-between gap-3 border-y border-line py-2 text-[13px]"
          >
            Тема оформления
            <select
              class="min-h-9 rounded-md border border-line bg-card px-2 text-[13px]"
              value={theme}
              onchange={(e) => {
                theme = e.currentTarget.value;
                applyTheme();
              }}
            >
              <option value="system">Системная</option><option value="light">
                Светлая
              </option><option value="dark">Тёмная</option>
            </select>
          </label>
          <form action="/auth/logout" method="post">
            <input type="hidden" name="csrf_token" value={sess.csrf_token} />
            <Button
              class="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-soft [&_svg]:size-4"
              type="submit"
            >
              <LogOut /> Выйти из аккаунта
            </Button>
          </form>
        {/if}
      </aside>{/key}
  </dialog>{/if}
