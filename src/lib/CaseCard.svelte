<script>
  import { Button } from "@ui-sdk/svelte/button";
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from "@ui-sdk/svelte/segmented-control";
  import {
    Collapsible,
    CollapsiblePanel,
    CollapsibleTrigger,
  } from "@ui-sdk/svelte/collapsible";
  import { fly, slide } from "svelte/transition";
  import {
    Store,
    CreditCard,
    Package,
    ReceiptText,
    ChevronDown,
    ChevronRight,
  } from "lucide-svelte";
  import { supported } from "./cards";
  import { labels as flowLabels } from "./flow-labels";
  import { ms } from "./motion.svelte.js";
  import { ui, badge, cx } from "./ui.js";
  import {
    reasons,
    sources,
    facts as factLabels,
    problemFacts,
    actions,
    receipts,
    states,
    roles,
    rub,
    time,
    dateTime,
  } from "./labels";

  let {
    item,
    role,
    live = true,
    compact = false,
    receipt = null,
    hasRun = false,
    onprepare,
    onopenintent,
    onhistory,
  } = $props();

  let expanded = $state(false);
  let selectedRef = $derived(
    item.refund_requests?.length === 1
      ? item.refund_requests[0].refund_request_ref
      : "",
  );
  let mode = $state("requested");
  let history = $state(null);
  let historyError = $state("");

  const icons = { orders: Store, payments: CreditCard, stock: Package };
  const fact = (code) => item.facts.find((f) => f.fact_code === code);
  let payment = $derived(item.facts.find((f) => f.source === "payments"));
  let refund = $derived(
    item.refund_requests?.find((r) => r.refund_request_ref === selectedRef),
  );
  let custom = $derived(refund ? refund.requested_minor / 100 : undefined);
  let reason = $derived(item.reason_codes?.[0]);
  let manual = $derived(
    reason === "MANUAL_REVIEW" || item.flow_outcome === "manual_review",
  );
  // Store and payment disagree when money arrived but the order still waits.
  let mismatch = $derived(
    !!fact("STORE_WAITING") && !!fact("PAYMENT_SUCCEEDED"),
  );
  let verdict = $derived.by(() => {
    if (manual)
      return "Агент не нашёл безопасного действия. Нужна ручная проверка.";
    if (mismatch) {
      const amount = fact("PAYMENT_SUCCEEDED").amount_minor;
      return Number.isFinite(amount)
        ? `Покупатель оплатил ${rub(amount)}, а магазин всё ещё ждёт оплату.`
        : "Оплата получена, а магазин всё ещё ждёт оплату.";
    }
    if (fact("STORE_WAITING") && fact("PAYMENT_CANCELED"))
      return "Попытка оплаты отменена, заказ остаётся неоплаченным.";
    if (reason === "REFUND_REQUESTED" && item.refund_requests?.length) {
      const r = refund || item.refund_requests[0];
      return `Покупатель просит вернуть ${rub(r.requested_minor)}${payment?.amount_minor ? " из " + rub(payment.amount_minor) : ""}.`;
    }
    if (fact("STOCK_UNAVAILABLE")) return "Товара нет на складе.";
    return "Источники согласованы, расхождений нет.";
  });
  let groups = $derived(
    ["orders", "payments", "stock"]
      .map((source) => ({
        source,
        rows: item.facts.filter((f) => f.source === source),
      }))
      .filter((g) => g.rows.length),
  );

  let canWrite = $derived(live && role !== "viewer" && supported(item.ui));
  let canRefund = $derived(
    canWrite && item.possible_actions?.includes("REFUND"),
  );
  let otherActions = $derived(
    canWrite ? item.possible_actions.filter((a) => a !== "REFUND") : [],
  );
  let linked = $derived(
    !!refund?.existing_intent_id && item.refund_requests.length > 1,
  );
  let requestedFits = $derived(
    refund ? refund.requested_minor <= refund.available_minor : false,
  );
  $effect(() => {
    if (refund && mode === "requested" && !requestedFits) mode = "full";
  });
  let amountMinor = $derived(
    !refund
      ? 0
      : mode === "full"
        ? refund.available_minor
        : mode === "requested"
          ? refund.requested_minor
          : Math.round((Number(custom) || 0) * 100),
  );
  let amountValid = $derived(
    !!refund &&
      amountMinor > 0 &&
      amountMinor <= refund.available_minor &&
      (mode !== "custom" ||
        Math.abs(Number(custom) * 100 - amountMinor) < 0.000001),
  );
  let returned = $derived(
    refund && payment?.amount_minor
      ? Math.max(0, payment.amount_minor - refund.available_minor)
      : 0,
  );
  async function loadHistory(open) {
    if (!open || history) return;
    try {
      history = await onhistory();
    } catch (e) {
      historyError = e.message;
    }
  }
</script>

{#if compact && !expanded}
  <button
    type="button"
    class={ui.feedRow}
    onclick={() => (expanded = true)}
    aria-label={"Заказ " + item.order_ref + ": показать сверку"}
  >
    <b class="min-w-9 font-mono text-[13px]">{item.order_ref}</b>
    <span class="flex-1">{reasons[reason] || "Заказ"}</span>
    <small class="text-xs text-mute group-hover:text-accent">
      Показать сверку
    </small>
    <ChevronRight />
  </button>
{:else}
  <article class={ui.card} aria-label={"Заказ " + item.order_ref}>
    <header class="flex items-start justify-between gap-3">
      <div>
        <small class={ui.eyebrow}>Заказ</small>
        <h3 class="font-mono text-xl font-semibold">{item.order_ref}</h3>
      </div>
      {#if reason}<span class={badge(manual ? "warn" : mismatch ? "bad" : "")}>
          {reasons[reason] || reason}
        </span>{/if}
    </header>
    <p class="text-[15px] leading-snug">{verdict}</p>
    {#if !supported(item.ui)}<p class={ui.hint}>
        Формат карточки обновился. Ниже доступны проверенные факты заказа.
      </p>{/if}

    {#if item.subject?.customer?.state === "masked"}<p class={ui.hint}>
        Покупатель · {item.subject.customer.value} · {item.subject.phone.value}
      </p>{/if}

    <section
      aria-label="Сверка источников"
      class="source-table grid gap-y-1 border-y border-line py-3"
    >
      <h4 class="col-span-full mb-1 text-xs font-medium text-mute">
        Сверка источников
      </h4>
      {#each groups as g}
        {@const Icon = icons[g.source] || Store}
        <div class="source-line">
          <span class="source-name">
            <Icon />{sources[g.source] || g.source}
          </span>
          <div>
            {#each g.rows as f}<p
                class:text-danger={problemFacts.has(f.fact_code)}
              >
                {factLabels[f.fact_code] ||
                  f.fact_code}{#if f.amount_minor != null}
                  · {rub(f.amount_minor)}{/if}
              </p>{/each}
          </div>
          <small class="text-mute" title="Время проверки">
            {time(g.rows[0].checked_at)}
          </small>
        </div>
      {/each}
      {#if receipt}<div class="source-line">
          <span class="source-name"><ReceiptText />Чек</span><span
            role="status"
          >
            <span class="sr-only">Чек · </span>{receipts[receipt] || receipt}
          </span>
        </div>{/if}
    </section>
    {#if item.refund_requests?.length}
      {#if item.refund_requests.length > 1}
        <fieldset class="grid gap-2">
          <legend class="mb-2 text-[13px]">Запрос на возврат</legend>
          {#each item.refund_requests as r}
            <label
              class="flex cursor-pointer items-center gap-3 rounded-lg border border-line p-3 transition-colors has-checked:border-accent has-checked:bg-accent-soft"
            >
              <input
                type="radio"
                class="size-4 accent-(--accent)"
                name={"refund-" + item.case_id}
                value={r.refund_request_ref}
                bind:group={selectedRef}
              />
              <span class="grid flex-1">
                Обращение {r.refund_request_ref}
                <small class="text-xs text-mute">
                  {r.existing_intent_id
                    ? "Операция уже подготовлена"
                    : "Ждёт решения"}
                </small>
              </span>
              <b>{rub(r.requested_minor)}</b>
            </label>
          {/each}
        </fieldset>
      {/if}
      {#if refund}
        <dl
          aria-label="Суммы возврата"
          class="flex flex-wrap gap-x-6 gap-y-2 text-sm"
        >
          <div>
            <dt class="text-xs text-mute">Запрошено</dt>
            <dd class="font-semibold tabular-nums">
              {rub(refund.requested_minor)}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-mute">Доступно к возврату</dt>
            <dd class="font-semibold tabular-nums">
              {rub(refund.available_minor)}
            </dd>
          </div>
          {#if returned}<div>
              <dt class="text-xs text-mute">Уже возвращено</dt>
              <dd>{rub(returned)}</dd>
            </div>{/if}
        </dl>
        {#if linked}
          <Button
            class={ui.btn + " justify-self-start"}
            onclick={() => onopenintent(refund.existing_intent_id)}
          >
            Открыть операцию по обращению
          </Button>
        {:else if canRefund}
          <div class="grid gap-2">
            <span class="text-sm font-medium" id={"amount-" + item.case_id}>
              Сколько вернуть?
            </span>
            <SegmentedControl
              bind:value={mode}
              aria-labelledby={"amount-" + item.case_id}
              class={ui.segRoot + " justify-self-start"}
            >
              <SegmentedControlIndicator class={ui.segIndicator} />
              <SegmentedControlItem
                value="requested"
                disabled={!requestedFits}
                class={ui.segItem}
              >
                По обращению
              </SegmentedControlItem>
              <SegmentedControlItem value="full" class={ui.segItem}>
                Весь остаток
              </SegmentedControlItem>
              <SegmentedControlItem value="custom" class={ui.segItem}>
                Другая сумма
              </SegmentedControlItem>
            </SegmentedControl>
            {#if mode === "custom"}
              <label
                class={ui.label + " mt-2 max-w-60"}
                transition:slide={{ duration: ms(150) }}
              >
                Сумма возврата, ₽<input
                  class={ui.input}
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputmode="decimal"
                  bind:value={custom}
                />
              </label>
              {#if !amountValid}<small
                  class="text-xs text-danger"
                  role="status"
                >
                  Введите сумму от 0,01 до {rub(refund.available_minor)}
                </small>{/if}
            {/if}
          </div>
        {/if}
      {/if}
    {/if}

    {#if (canRefund && !linked) || otherActions.length}
      <div class={ui.actions}>
        {#if canRefund}
          <Button
            class={ui.primary}
            disabled={!amountValid}
            onclick={() =>
              onprepare("REFUND", {
                payment_ref: refund.payment_ref,
                refund_request_ref: refund.refund_request_ref,
                ...(mode === "full"
                  ? { mode: "full" }
                  : { mode: "partial", requested_minor: amountMinor }),
              })}
          >
            Подготовить возврат{amountValid ? " · " + rub(amountMinor) : ""}
          </Button>
        {/if}
        {#each otherActions as a, i}
          <Button
            class={i === 0 && !canRefund ? ui.primary : ui.btn}
            onclick={() => onprepare(a)}
          >
            {actions[a] || a}
          </Button>
        {/each}
      </div>
    {:else if live && role === "viewer"}
      <p class={ui.hint}>
        Доступ только для чтения. Операции готовит менеджер.
      </p>
    {/if}

    {#if item.flow_path}
      <div
        class="logs grid gap-2 rounded-lg bg-soft p-3 text-xs"
        aria-label="Путь по сценарию магазина"
      >
        <span class="text-mute">Сценарий магазина</span>
        <ol class="flex flex-wrap gap-x-2 gap-y-1 font-mono">
          {#each item.flow_path as step, i}<li>
              {#if i}<span class="text-mute">→ </span>{/if}{step}
            </li>{/each}
        </ol>
        <b>{flowLabels[item.flow_outcome] || item.flow_outcome}</b>
      </div>
    {/if}

    {#if hasRun}
      <Collapsible class={ui.disclosure} onOpenChange={loadHistory}>
        <CollapsibleTrigger class={ui.disclosureTrigger}>
          История заказа <ChevronDown />
        </CollapsibleTrigger>
        <CollapsiblePanel class={ui.disclosurePanel}>
          <section class="audit-history grid gap-2 pb-1">
            {#if historyError}<p class={ui.hint}>{historyError}</p>
            {:else if !history}<p class={ui.hint}>Загружаем…</p>
            {:else}
              <ol class="grid gap-2">
                {#each history.items as ev}
                  <li class="grid border-l-2 border-line pl-3">
                    <span>{states[ev.kind] || ev.kind}</span>
                    <small class="text-xs text-mute">
                      {roles[ev.actor_role] || "Система"} · {dateTime(
                        ev.observed_at,
                      )}{ev.refund_request_ref
                        ? " · " + ev.refund_request_ref
                        : ""}
                    </small>
                  </li>
                {:else}<li class={ui.hint}>В этом снимке событий нет</li>{/each}
              </ol>
              {#if history.has_older_authorized_events}<small
                  class="text-xs text-mute"
                >
                  Показаны последние {history.limit} событий.
                </small>{/if}
            {/if}
          </section>
        </CollapsiblePanel>
      </Collapsible>
    {/if}
    {#if compact}<Button
        class={ui.link + " justify-self-start"}
        onclick={() => (expanded = false)}
      >
        Свернуть
      </Button>{/if}
  </article>
{/if}

<style>
  .source-table {
    grid-template-columns: minmax(6rem, 0.35fr) minmax(0, 1fr) max-content;
    column-gap: 0.75rem;
  }
  .source-line {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
    align-items: start;
    line-height: 1.25rem;
    padding: 0.25rem 0;
    font-size: 0.8125rem;
  }
  .source-name {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--color-mute);
  }
  .source-name :global(svg) {
    width: 0.875rem;
    height: 0.875rem;
    flex: none;
  }
  @media (max-width: 450px) {
    .source-table {
      grid-template-columns: minmax(0, 1fr) max-content;
    }
    .source-line {
      row-gap: 0.125rem;
    }
    .source-line > div,
    .source-line > [role="status"] {
      grid-column: 1/-1;
      grid-row: 2;
      padding-inline-start: 1.375rem;
    }
    .source-line small {
      grid-column: 2;
      grid-row: 1;
    }
  }
</style>
