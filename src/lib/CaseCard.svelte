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
    Equal,
    EqualNot,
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
  let mismatch = $derived(!!fact("STORE_WAITING") && !!fact("PAYMENT_SUCCEEDED"));
  let verdict = $derived.by(() => {
    if (manual) return "Агент не нашёл безопасного действия. Нужна ручная проверка.";
    if (mismatch)
      return `Покупатель оплатил ${rub(fact("PAYMENT_SUCCEEDED").amount_minor)}, а магазин всё ещё ждёт оплату.`;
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
      .map((source) => ({ source, rows: item.facts.filter((f) => f.source === source) }))
      .filter((g) => g.rows.length),
  );
  const bad = (rows) => rows.some((f) => problemFacts.has(f.fact_code));

  let canWrite = $derived(live && role !== "viewer" && supported(item.ui));
  let canRefund = $derived(canWrite && item.possible_actions?.includes("REFUND"));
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
    !!refund && amountMinor > 0 && amountMinor <= refund.available_minor &&
      (mode !== "custom" || Math.abs(Number(custom) * 100 - amountMinor) < 0.000001),
  );
  let returned = $derived(
    refund && payment?.amount_minor
      ? Math.max(0, payment.amount_minor - refund.available_minor)
      : 0,
  );
  const pct = (v) =>
    payment?.amount_minor ? Math.min(100, (v / payment.amount_minor) * 100) + "%" : "0%";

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
    <small class="text-xs text-mute group-hover:text-accent">Показать сверку</small>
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
                  {r.existing_intent_id ? "Операция уже подготовлена" : "Ждёт решения"}
                </small>
              </span>
              <b>{rub(r.requested_minor)}</b>
            </label>
          {/each}
        </fieldset>
      {/if}
      {#if refund}
        <div class="grid gap-3 rounded-lg bg-soft p-4" aria-label="Распределение суммы оплаты">
          {#if payment?.amount_minor}
            <div class="flex h-2 overflow-hidden rounded bg-card">
              <i class="block h-full bg-mute transition-[width] duration-300" style:width={pct(returned)}></i>
              <i
                class="block h-full bg-accent transition-[width] duration-300"
                style:width={pct(amountValid ? amountMinor : 0)}
              ></i>
            </div>
          {/if}
          <dl class="grid gap-1">
            {#if payment?.amount_minor}<div class="flex justify-between gap-3">
                <dt class="text-mute">Оплачено</dt>
                <dd class="font-semibold">{rub(payment.amount_minor)}</dd>
              </div>{/if}
            {#if returned}<div class="flex justify-between gap-3">
                <dt class="flex items-center gap-2 text-mute">
                  <i class="size-2 rounded-sm bg-mute"></i>Уже возвращено
                </dt>
                <dd class="font-semibold">{rub(returned)}</dd>
              </div>{/if}
            <div class="flex justify-between gap-3">
              <dt class="text-mute">Запрошено</dt>
              <dd class="font-semibold">{rub(refund.requested_minor)}</dd>
            </div>
            <div class="flex justify-between gap-3">
              <dt class="flex items-center gap-2 text-mute">
                <i class="size-2 rounded-sm bg-accent"></i>Доступно к возврату
              </dt>
              <dd class="font-semibold">{rub(refund.available_minor)}</dd>
            </div>
          </dl>
          <small class="text-xs text-mute">Обращение {refund.refund_request_ref}</small>
        </div>
        {#if linked}
          <Button class={ui.btn + " justify-self-start"} onclick={() => onopenintent(refund.existing_intent_id)}>
            Открыть операцию по обращению
          </Button>
        {:else if canRefund}
          <div class="grid gap-2">
            <span class="text-[13px]" id={"amount-" + item.case_id}>Сумма возврата</span>
            <SegmentedControl
              bind:value={mode}
              aria-labelledby={"amount-" + item.case_id}
              class={ui.segRoot + " justify-self-start"}
            >
              <SegmentedControlIndicator class={ui.segIndicator} />
              <SegmentedControlItem value="requested" disabled={!requestedFits} class={ui.segItem}>
                Запрошенная
              </SegmentedControlItem>
              <SegmentedControlItem value="full" class={ui.segItem}>Весь остаток</SegmentedControlItem>
              <SegmentedControlItem value="custom" class={ui.segItem}>Другая</SegmentedControlItem>
            </SegmentedControl>
            {#if mode === "custom"}
              <label class={ui.label + " mt-2 max-w-60"} transition:slide={{ duration: ms(150) }}>
                Сумма возврата, ₽<input
                  class={ui.input}
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputmode="decimal"
                  bind:value={custom}
                />
              </label>
              {#if !amountValid}<small class="text-xs text-danger" role="status">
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
          <Button class={i === 0 && !canRefund ? ui.primary : ui.btn} onclick={() => onprepare(a)}>
            {actions[a] || a}
          </Button>
        {/each}
      </div>
    {:else if live && role === "viewer"}
      <p class={ui.hint}>Доступ только для чтения. Операции готовит менеджер.</p>
    {/if}

    <div class="grid gap-2 border-t border-line pt-4 sm:flex sm:flex-wrap sm:items-stretch" aria-label="Сверка источников">
      {#each groups as g, i}
        {@const Icon = icons[g.source] || Store}
        {#if i === 1 && g.source === "payments" && groups[0].source === "orders"}
          <span
            class={cx(
              "grid size-6 shrink-0 justify-self-center self-center place-items-center rounded-full [&_svg]:size-3.5",
              mismatch ? "bg-danger-soft text-danger" : "text-ok",
            )}
            title={mismatch ? "Статусы расходятся" : "Статусы совпадают"}
            aria-label={mismatch ? "Статусы расходятся" : "Статусы совпадают"}
            in:fly={{ x: -4, duration: ms(200), delay: ms(150) }}
          >
            {#if mismatch}<EqualNot />{:else}<Equal />{/if}
          </span>
        {/if}
        <section
          class={cx(
            "grid min-w-0 flex-[1_1_150px] content-start gap-1 rounded-lg border p-3",
            bad(g.rows) ? "border-danger-line bg-danger-soft" : "border-line bg-paper",
          )}
          in:fly={{ y: 6, duration: ms(180), delay: ms(i * 70) }}
        >
          <h4 class="flex items-center gap-2 text-xs font-medium text-mute [&_svg]:size-3.5">
            <Icon />{sources[g.source] || g.source}
          </h4>
          {#each g.rows as f}
            <p class="flex flex-wrap justify-between gap-x-2 font-medium">
              <span>{factLabels[f.fact_code] || f.fact_code}</span>
              {#if f.amount_minor != null}<b>{rub(f.amount_minor)}</b>{/if}
            </p>
          {/each}
          <small class="text-[11px] text-mute">Проверено в {time(g.rows[0].checked_at)}</small>
        </section>
      {/each}
      {#if receipt}
        <section
          class="grid min-w-0 flex-[1_1_150px] content-start gap-1 rounded-lg border border-line bg-paper p-3"
          in:fly={{ y: 6, duration: ms(180) }}
        >
          <h4 class="flex items-center gap-2 text-xs font-medium text-mute [&_svg]:size-3.5">
            <ReceiptText />Чек
          </h4>
          <p class="font-medium" role="status">Чек · {receipts[receipt] || receipt}</p>
        </section>
      {/if}
    </div>

    {#if item.flow_path}
      <div class="logs grid gap-2 rounded-lg bg-soft p-3 text-xs" aria-label="Путь по сценарию магазина">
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
                      {roles[ev.actor_role] || "Система"} · {dateTime(ev.observed_at)}{ev.refund_request_ref
                        ? " · " + ev.refund_request_ref
                        : ""}
                    </small>
                  </li>
                {:else}<li class={ui.hint}>В этом снимке событий нет</li>{/each}
              </ol>
              {#if history.has_older_authorized_events}<small class="text-xs text-mute">
                  Показаны последние {history.limit} событий.
                </small>{/if}
            {/if}
          </section>
        </CollapsiblePanel>
      </Collapsible>
    {/if}
    {#if compact}<Button class={ui.link + " justify-self-start"} onclick={() => (expanded = false)}>
        Свернуть
      </Button>{/if}
  </article>
{/if}
