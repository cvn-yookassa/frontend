<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/svelte/collapsible";
  import { fly } from "svelte/transition";
  import { ChevronDown } from "lucide-svelte";
  import { request } from "./api";
  import { reasons, sources, dateTime } from "./labels";
  import { ms } from "./motion.svelte.js";
  import { ui, cx } from "./ui.js";
  import Count from "./Count.svelte";

  let { value, run, role, oncase, onchange, onsave } = $props();
  let manual = $state(400),
    assisted = $state(100),
    msg = $state(""),
    stale = $state(false),
    focus = $state("all");

  // Spec order for mutually exclusive reasons.
  const order = ["REFUND_REQUESTED", "STORE_STATUS_DIFFERS", "PAYMENT_MISSING", "MANUAL_REVIEW"];
  let groups = $derived(
    order
      .map((code) => ({ code, cases: run.cases.filter((c) => c.reason_codes[0] === code) }))
      .filter((g) => g.cases.length),
  );
  let saved = $derived(
    value.spec?.widgets?.find((w) => w.kind === "comparison")?.view_kind || "all",
  );
  $effect(() => {
    if (groups.some((g) => g.code === saved)) focus = saved;
  });
  let t = $derived(value.totals);
  let funnel = $derived([
    { label: "Заказов за период", n: t.eligible_orders },
    { label: "Проверено агентом", n: t.checked_orders },
    { label: "Требуют внимания", n: t.exception_orders, hot: true },
  ]);
  let top = $derived(Math.max(1, t.eligible_orders));
  let cmp = $derived(value.comparison);
  let missing = $derived((value.source_coverage || []).filter((c) => c.status !== "complete"));
  const minutes = (s) =>
    s >= 60 ? `${Math.floor(s / 60)} мин${s % 60 ? " " + (s % 60) + " с" : ""}` : s + " с";
  const bar = "block h-full origin-left rounded-full animate-grow";
  const track = "block h-2.5 overflow-hidden rounded-full bg-soft";
  const line =
    "grid grid-cols-[minmax(120px,0.6fr)_minmax(0,1fr)_80px] items-center gap-3 max-sm:grid-cols-[minmax(0,1fr)_64px] max-sm:[&>.track]:col-span-full max-sm:[&>.track]:row-start-2";
  const h4 = "text-xs font-medium uppercase tracking-wider text-mute";

  async function save(kind) {
    msg = "";
    try {
      if (kind === "pair")
        await request("/v1/runs/" + run.run_id + "/benchmark-pairs", {
          snapshot_ref: run.snapshot_ref,
          protocol: "diagnosis_v1",
          manual: { active_seconds: manual, human_steps: null },
          assisted: { active_seconds: assisted, human_steps: null },
        });
      else
        await request(
          "/v1/dashboard/revisions",
          {
            spec: {
              schema_version: 1,
              widgets: [{ kind: "comparison", metric_code: "active_seconds", view_kind: focus }],
            },
          },
          {
            headers: value.revision
              ? { "If-Match": '"' + value.revision + '"' }
              : { "If-None-Match": "*" },
          },
        );
      await onchange();
      msg = kind === "pair" ? "Замер сохранён" : "Вид сводки сохранён";
    } catch (e) {
      stale = e.status === 412;
      msg = stale ? "Сводку уже изменили. Обновите её и сохраните снова." : e.message;
    }
  }
</script>

<article class={ui.card} aria-label="Сводка магазина">
  <header>
    <small class={ui.eyebrow}>
      Снимок {value.snapshot_at ? dateTime(value.snapshot_at) : "разбора"}
    </small>
    <h3 class={ui.h3}>Сводка магазина</h3>
  </header>

  {#if !t.eligible_orders}
    <p>За период нет заказов.</p>
  {:else}
    <section class="grid gap-2" aria-label="Воронка заказов">
      <h4 class={h4}>Воронка</h4>
      {#each funnel as step, i}
        <div class={line} in:fly={{ y: 4, duration: ms(180), delay: ms(i * 60) }}>
          <span>{step.label}</span>
          <span class={track + " track"}>
            <i class={cx(bar, step.hot ? "bg-danger" : "bg-accent")} style:width={(step.n / top) * 100 + "%"}></i>
          </span>
          <b class="text-right tabular-nums"><Count value={step.n} /></b>
        </div>
      {/each}
      {#if missing.length}<p class={ui.hint}>
          Не проверено: {t.eligible_orders - t.checked_orders} · источник недоступен:
          {missing.map((c) => sources[c.source] || c.source).join(", ")}
        </p>{/if}
    </section>

    {#if groups.length}
      <section class="grid gap-1" aria-label="Причины">
        <h4 class={h4}>По причинам</h4>
        {#each groups as g (g.code)}
          <div
            class={cx(
              "grid gap-2 border-b border-line py-2 transition-opacity",
              focus !== "all" && focus !== g.code && "opacity-45",
            )}
          >
            <button
              type="button"
              class="flex w-full items-center gap-3 py-1 text-left transition-colors hover:text-accent aria-pressed:font-semibold"
              aria-pressed={focus === g.code}
              onclick={() => (focus = focus === g.code ? "all" : g.code)}
            >
              {reasons[g.code] || g.code}
              <span class="block h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-soft">
                <i class={cx(bar, "bg-accent")} style:width={(g.cases.length / top) * 100 + "%"}></i>
              </span>
              <b class="tabular-nums">{g.cases.length}</b>
            </button>
            <div class="flex flex-wrap gap-2">
              {#each g.cases as c}
                <Button class={ui.chip} aria-label={"Открыть заказ " + c.order_ref} onclick={() => oncase(c.case_id)}>
                  {c.order_ref}
                </Button>
              {/each}
            </div>
          </div>
        {/each}
      </section>
    {/if}
  {/if}

  <section class="grid gap-2" aria-label="Эффект агента">
    <h4 class={h4}>Время сотрудника</h4>
    {#if cmp?.pair_count}
      {@const max = Math.max(cmp.manual.active_seconds, 1)}
      <div class={line}>
        <span>Вручную</span>
        <span class={track + " track"}><i class={cx(bar, "bg-mute")} style:width="100%"></i></span>
        <b class="text-right">{minutes(cmp.manual.active_seconds)}</b>
      </div>
      <div class={line}>
        <span>С агентом</span>
        <span class={track + " track"}>
          <i class={cx(bar, "bg-ok")} style:width={(cmp.assisted.active_seconds / max) * 100 + "%"}></i>
        </span>
        <b class="text-right">{minutes(cmp.assisted.active_seconds)}</b>
      </div>
      <p class="font-semibold text-ok">
        −{minutes(cmp.delta_seconds)} · <Count value={cmp.reduction_pct} suffix="%" /> быстрее{#if cmp.manual.human_steps != null && cmp.assisted.human_steps != null}
          · шагов {cmp.manual.human_steps} → {cmp.assisted.human_steps}{/if}
      </p>
      <small class="text-xs text-mute">
        {cmp.source === "scenario_example"
          ? "Пример расчёта на синтетических заказах"
          : "Замер · " + cmp.manual.active_seconds + " → " + cmp.assisted.active_seconds + " с, введён сотрудником"}
        · пар: {cmp.pair_count}
      </small>
    {:else}
      <p class={ui.hint}>Сравнение пока недоступно: нет ручного замера.</p>
    {/if}
    {#if role !== "viewer"}
      <Collapsible class={ui.disclosure}>
        <CollapsibleTrigger class={ui.disclosureTrigger}>
          Добавить замер <ChevronDown />
        </CollapsibleTrigger>
        <CollapsiblePanel class={ui.disclosurePanel}>
          <div class="grid gap-4 pb-1">
            <div class="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
              <label class={ui.label}>
                Вручную, с<input class={ui.input} type="number" min="1" bind:value={manual} />
              </label>
              <label class={ui.label}>
                С агентом, с<input class={ui.input} type="number" min="1" bind:value={assisted} />
              </label>
            </div>
            <Button
              class={ui.btn + " justify-self-start"}
              disabled={!(manual > 0 && assisted > 0)}
              onclick={() => save("pair")}
            >
              Сохранить замер
            </Button>
          </div>
        </CollapsiblePanel>
      </Collapsible>
    {/if}
  </section>

  {#if role !== "viewer"}
    <div class={ui.actions}>
      <Button class={ui.btn} onclick={() => onsave(focus)}>
        Сохранить как быстрый запрос{focus !== "all" ? " · " + reasons[focus] : ""}
      </Button>
      {#if role === "owner" && focus !== saved}
        <Button class={ui.btn} onclick={() => save("layout")}>Сохранить вид сводки для всех</Button>
      {/if}
      {#if stale}
        <Button
          class={ui.btn}
          onclick={async () => {
            await onchange();
            stale = false;
          }}
        >
          Обновить сводку
        </Button>
      {/if}
    </div>
  {/if}
  {#if msg}<p class={ui.feedback} role="status" in:fly={{ y: 4, duration: ms(150) }}>{msg}</p>{/if}
</article>
