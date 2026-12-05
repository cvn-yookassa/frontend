<script>
  import { fly } from "svelte/transition";
  import {
    Timeline,
    TimelineConnector,
    TimelineDescription,
    TimelineItem,
    TimelineMarker,
    TimelineTitle,
  } from "@ui-sdk/svelte/timeline";
  import { Check, LoaderCircle, CircleAlert, Bot } from "lucide-svelte";
  import { ms } from "./motion.svelte.js";
  import { cx } from "./ui.js";

  let { events = [], pending = false } = $props();
  const names = {
    orders_find_exceptions: "Ищет заказы с расхождениями",
    order_get: "Сверяет заказы с платежами",
    stock_get: "Проверяет остатки на складе",
    COMPLETE: "Разбор завершён",
    PARTIAL: "Разбор завершён частично",
    QUEUED: "Запрос в очереди",
    RUNNING: "Выполняется разбор",
  };
  // One row per tool call: the latest event replaces the running one.
  let steps = $derived.by(() => {
    const rows = new Map();
    for (const event of events) {
      const key = event.call_id || "seq" + event.seq;
      const prev = rows.get(key);
      rows.set(key, { ...event, started: prev?.started || event.occurred_at });
    }
    return [...rows.values()];
  });
  let sharedServer = $derived.by(() => {
    const servers = new Set(steps.map((step) => step.server).filter(Boolean));
    return servers.size === 1 ? [...servers][0] : "";
  });
  let running = $derived(steps.some((s) => s.status === "running"));
  let failed = $derived(steps.filter((s) => s.status === "failed").length);
  let calls = $derived(steps.filter((s) => s.call_id).length);
  let total = $derived.by(() => {
    const t = events.map((e) => Date.parse(e.occurred_at)).filter(Boolean);
    return t.length > 1 ? Math.max(...t) - Math.min(...t) : 0;
  });
  const sec = (v) =>
    (v / 1000).toLocaleString("ru", { maximumFractionDigits: 1 }) + " с";
  const took = (s) =>
    s.status !== "running" && s.started
      ? Date.parse(s.occurred_at) - Date.parse(s.started)
      : 0;
  const statusText = (s) =>
    ({ running: "В работе", failed: "Недоступен", done: "Выполнено" })[
      s.status
    ] || "";
</script>

{#if steps.length || pending}
  <section class="grid gap-2" aria-label="Действия агента">
    <header class="flex items-center gap-3 py-1">
      <span
        class={[
          "grid size-7 shrink-0 place-items-center rounded-full border bg-soft [&_svg]:size-[15px]",
          running || pending ? "border-accent text-accent" : "border-line",
        ]}
      >
        <Bot />
      </span>
      <span class="grid leading-tight">
        <strong class="text-[13px] font-semibold">Проверка источников</strong>
        <small class="text-xs text-mute">
          {#if running || (pending && !steps.length)}работает…{:else}
            {sharedServer ? "MCP · " + sharedServer + " · " : ""}Вызовов: {calls}{failed
              ? " · " + failed + " источник недоступен"
              : ""}{total ? " · " + sec(total) : ""}
          {/if}
        </small>
      </span>
    </header>
    <Timeline aria-label="Шаги агента" class="ml-[13px] grid">
      {#each steps as step, i (step.call_id || step.seq)}
        <div in:fly={{ y: 4, duration: ms(140) }}>
          <TimelineItem
            status={step.status === "running" ? "current" : "complete"}
            class="relative grid pb-3 pl-6 text-[13px]"
          >
            <TimelineMarker
              class={cx(
                "absolute -left-2 top-0.5 grid size-4 place-items-center bg-paper [&_svg]:size-3.5",
                step.status === "failed"
                  ? "text-danger"
                  : step.status === "running"
                    ? "text-accent"
                    : "text-ok",
              )}
            >
              {#if step.status === "running"}<LoaderCircle
                  class="animate-spin"
                />
              {:else if step.status === "failed"}<CircleAlert />
              {:else}<Check />{/if}
            </TimelineMarker>
            {#if i < steps.length - 1}<TimelineConnector
                class="absolute bottom-0.5 left-0 top-5 w-px bg-line"
              />{/if}
            <TimelineTitle class="flex flex-wrap items-baseline gap-x-3">
              <span>
                {step.step_label || names[step.stage_code] || step.stage_code}
              </span>
              <span
                class={[
                  "whitespace-nowrap text-xs",
                  step.status === "failed"
                    ? "text-danger"
                    : step.status === "running"
                      ? "text-accent"
                      : "text-mute",
                ]}
              >
                {#if step.status === "done"}<span class="sr-only">
                    {statusText(step)}
                  </span>{took(step) ? sec(took(step)) : ""}{:else}{statusText(
                    step,
                  )}{/if}
              </span>
            </TimelineTitle>
            {#if step.model}<small class="font-mono text-xs text-mute">
                {step.model} · демо
              </small>{/if}
            {#if step.server}<TimelineDescription
                class="font-mono text-[11px] leading-relaxed text-mute [overflow-wrap:anywhere]"
              >
                {#if !sharedServer}<span>
                    MCP · {step.server} ·
                  </span>{/if}<code>{step.stage_code}</code>
              </TimelineDescription>{/if}
          </TimelineItem>
        </div>
      {/each}
      {#if pending && !steps.length}
        <TimelineItem
          status="current"
          class="relative flex items-center gap-2 pl-6 text-[13px] text-mute"
        >
          <TimelineMarker
            class="absolute -left-2 grid size-4 place-items-center bg-paper text-accent [&_svg]:size-3.5"
          >
            <LoaderCircle class="animate-spin" />
          </TimelineMarker>
          <TimelineTitle>Получаем события разбора…</TimelineTitle>
        </TimelineItem>
      {/if}
    </Timeline>
  </section>
{/if}
