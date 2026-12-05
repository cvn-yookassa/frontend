<script>
  import { Button } from "@ui-sdk/svelte/button";
  import {
    Timeline,
    TimelineConnector,
    TimelineItem,
    TimelineMarker,
    TimelineTitle,
  } from "@ui-sdk/svelte/timeline";
  import { fly } from "svelte/transition";
  import { Check, X, LoaderCircle, CircleHelp, Link2, ChevronRight } from "lucide-svelte";
  import { supported, approver } from "./cards";
  import { ms } from "./motion.svelte.js";
  import { ui, badge, cx } from "./ui.js";
  import { operations, approve, states, receipts, delivery, rub, time, dateTime } from "./labels";

  let {
    intent,
    orderRef = "",
    role,
    live = true,
    busy = false,
    receipt = null,
    remaining = null,
    onapprove,
    onreject,
    onreconcile,
    oncopy,
    onsendlink,
  } = $props();

  let expanded = $state(false);
  let type = $derived(intent.preview?.type || intent.type);
  let amount = $derived(intent.preview?.amount_minor);
  let order = $derived(intent.preview?.order_ref || orderRef);
  let st = $derived(intent.intent_state);
  let title = $derived((operations[type] || "Операция") + (amount ? " " + rub(amount) : ""));
  let canApprove = $derived(live && !!approver(intent));
  let expires = $derived(intent.expires_at || intent.ui?.primary_action?.expires_at);
  let tone = $derived(
    st === "SUCCEEDED"
      ? "ok"
      : st === "UNKNOWN" || st === "PREPARED"
        ? "warn"
        : ["FAILED", "REJECTED", "EXPIRED"].includes(st)
          ? "bad"
          : "",
  );

  // Four stages: prepared → approval → execution → result.
  let steps = $derived.by(() => {
    const s = (title, status, tone = "") => ({ title, status, tone });
    if (st === "PREPARED")
      return [
        s("Подготовлено", "complete"),
        s("Ждёт подтверждения", "current"),
        s("Исполнение", "upcoming"),
        s("Результат", "upcoming"),
      ];
    if (st === "REJECTED" || st === "EXPIRED")
      return [
        s("Подготовлено", "complete"),
        s(states[st], "current", "bad"),
        s("Исполнение", "upcoming", "off"),
        s("Результат", "upcoming", "off"),
      ];
    if (["APPROVED", "SENDING", "SUBMITTED"].includes(st))
      return [
        s("Подготовлено", "complete"),
        s("Подтверждено", "complete"),
        s(states[st], "current", "run"),
        s("Результат", "upcoming"),
      ];
    return [
      s("Подготовлено", "complete"),
      s("Подтверждено", "complete"),
      s("Отправлено", "complete"),
      st === "SUCCEEDED"
        ? s("Выполнено", "complete")
        : st === "UNKNOWN"
          ? s("Исход уточняется", "current", "warn")
          : s(states[st] || st, "current", "bad"),
    ];
  });
  const marker = (step) =>
    cx(
      "relative z-10 grid size-[22px] place-items-center rounded-full border-[1.5px] transition-colors duration-300 [&_svg]:size-3",
      step.status === "complete"
        ? "border-ok bg-ok text-white"
        : step.tone === "bad"
          ? "border-danger bg-card text-danger ring-3 ring-danger-soft"
          : step.tone === "warn"
            ? "border-warn bg-card text-warn ring-3 ring-warn-soft"
            : step.status === "current"
              ? "border-accent bg-card text-accent ring-3 ring-accent-soft"
              : "border-line bg-card",
    );
</script>

{#snippet row(label, value)}
  <div class="grid grid-cols-[minmax(96px,0.4fr)_minmax(0,1fr)] gap-3">
    <dt class="text-mute">{label}</dt>
    <dd class="font-medium [overflow-wrap:anywhere]">{value}</dd>
  </div>
{/snippet}

{#if !live && !expanded}
  <button
    type="button"
    class={ui.feedRow}
    onclick={() => (expanded = true)}
    aria-label={title + ", заказ " + order + ": " + (states[st] || st)}
  >
    <b class="min-w-9 font-mono text-[13px]">{order}</b>
    <span class="flex-1">{title}</span>
    <span class={badge(tone)}>{states[st] || st}</span>
    <ChevronRight />
  </button>
{:else}
  <article class={ui.card + " min-w-0 grid-cols-[minmax(0,1fr)] [&_button]:max-w-full [&_button]:whitespace-normal"} aria-label={"Операция: " + title} aria-live="polite">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <small class={ui.eyebrow}>{operations[type] || "Операция"} · заказ {order}</small>
        <h3 class="mt-1 text-2xl leading-tight font-semibold tracking-tight tabular-nums sm:text-3xl">
          {amount ? rub(amount) : operations[type] || "Операция"}
        </h3>
      </div>
      {#key st}<span class={badge(tone)} in:fly={{ y: -4, duration: ms(180) }}>
          <span class="op-state">{states[st] || "Состояние операции"}</span>
        </span>{/key}
    </header>

    {#if intent.ui && !supported(intent.ui)}<p class={ui.hint}>
        Получена новая версия карточки. Доступны проверенные факты.
      </p>{/if}



    <dl class="grid gap-2 rounded-lg bg-soft p-4">
      {#if intent.refund_request_ref}{@render row("Обращение", intent.refund_request_ref)}{/if}
      {#if type === "REFUND"}{@render row(
          "Подтверждает",
          intent.eligible_role === "owner" ? "Владелец магазина" : "Менеджер в пределах лимита",
        )}{/if}
      {#if st === "PREPARED" && expires}{@render row("Действует до", time(expires))}{/if}
      {#if intent.provider_state === "pending" && ["ISSUE_PAYMENT", "ISSUE_INVOICE"].includes(type)}{@render row(
          "Оплата",
          "Ссылка готова. Оплата ожидается.",
        )}{/if}
      {#if intent.delivery_state}{@render row(
          "Письмо",
          "Доставка · " + (delivery[intent.delivery_state] || intent.delivery_state),
        )}{/if}
      {#if st === "SUCCEEDED" && type === "REFUND" && remaining != null}{@render row(
          "Остаток",
          "Остаток к возврату · " + rub(remaining),
        )}{/if}
      {#if receipt && st === "SUCCEEDED"}{@render row("Чек", "Чек · " + (receipts[receipt] || receipt))}{/if}
      {#if st === "UNKNOWN" && intent.observed_at}{@render row(
          "Последняя проверка",
          dateTime(intent.observed_at),
        )}{/if}
    </dl>

    {#if st === "PREPARED" && type === "SEND_MESSAGE"}
      <blockquote class="grid gap-1 rounded-r-lg border-l-[3px] border-accent bg-paper px-4 py-3">
        <small class="text-xs text-mute">{intent.preview.channel || "Канал магазина"}</small>
        {intent.preview.safe_text || "Платёжная ссылка для вашего заказа готова."}
      </blockquote>
    {/if}

    {#if st === "UNKNOWN"}
      <p class="rounded-lg bg-warn-soft px-4 py-3" role="status">
        {intent.next_action === "manual_review"
          ? "Несколько совпадений у исполнителя. Нужна проверка владельцем по журналу операций."
          : "Исполнитель не подтвердил результат. Проверьте исход, прежде чем повторять операцию."}
      </p>
    {/if}

    {#if live}
      {#if st === "PREPARED"}
        {#if canApprove}
          <div class={ui.actions}>
            <Button class={ui.primary} disabled={busy} onclick={onapprove}>
              {intent.ui?.primary_action?.label || approve[type] || "Подтвердить операцию"}{amount
                ? " · " + rub(amount)
                : ""}
            </Button>
            <Button class={ui.btn} disabled={busy} onclick={onreject}>Отменить операцию</Button>
          </div>
        {:else if role === "viewer"}
          <p class={ui.hint}>Операция ожидает подтверждения сотрудником с правом согласования.</p>
        {:else}
          <p>
            Требуется владелец магазина. Отправьте ему ссылку — он откроет эту операцию и
            подтвердит её.
          </p>
          <div class={ui.actions}>
            <Button class={ui.primary} onclick={() => oncopy("owner")}>
              <Link2 />Скопировать ссылку владельцу
            </Button>
            <Button class={ui.btn} disabled={busy} onclick={onreject}>Отменить операцию</Button>
          </div>
        {/if}
      {:else if role !== "viewer" && (st === "UNKNOWN" || st === "SUBMITTED")}
        <div class={ui.actions}>
          <Button class={ui.primary} disabled={busy} onclick={onreconcile}>Проверить исход</Button>
          {#if st === "UNKNOWN" && intent.next_action === "manual_review"}
            <Button class={ui.btn} onclick={() => oncopy("review")}>
              <Link2 />Скопировать ссылку на проверку
            </Button>
          {/if}
        </div>
      {:else if st === "SUCCEEDED" && ["ISSUE_PAYMENT", "ISSUE_INVOICE"].includes(type) && role !== "viewer"}
        <div class={ui.actions}>
          <Button class={ui.primary} onclick={onsendlink}>Подготовить письмо со ссылкой</Button>
        </div>
      {/if}
    {:else}
      <Button class={ui.link + " justify-self-start"} onclick={() => (expanded = false)}>Свернуть</Button>
    {/if}
    <Timeline orientation="horizontal" aria-label="Стадии операции" class="grid grid-cols-1 gap-y-2 min-[480px]:grid-cols-4">
      {#each steps as step, i}
        <TimelineItem
          status={step.status}
          class={cx(
            "relative grid grid-cols-[20px_1fr] items-center gap-2 pr-2 text-xs leading-tight min-[480px]:grid-cols-1 min-[480px]:justify-items-start",
            step.status === "upcoming" ? "text-mute" : "text-ink",
            step.status === "current" && "font-semibold",
            step.tone === "off" && "opacity-40",
          )}
        >
          <TimelineMarker class={marker(step)}>
            {#if step.status === "complete"}<Check />
            {:else if step.tone === "bad"}<X />
            {:else if step.tone === "warn"}<CircleHelp />
            {:else if step.tone === "run"}<LoaderCircle class="animate-spin" />{/if}
          </TimelineMarker>
          {#if i < steps.length - 1}<TimelineConnector
              class={cx(
                "absolute top-[21px] left-[10px] h-2 w-px transition-colors duration-300 min-[480px]:top-[10px] min-[480px]:right-0 min-[480px]:left-[22px] min-[480px]:h-[1.5px] min-[480px]:w-auto",
                step.status === "complete" ? "bg-ok" : "bg-line",
              )}
            />{/if}
          <TimelineTitle class="max-sm:text-[11px]">{step.title}</TimelineTitle>
        </TimelineItem>
      {/each}
    </Timeline>
  </article>
{/if}
