<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { fly, fade } from "svelte/transition";
  import { flip } from "svelte/animate";
  import {
    ChevronRight,
    TriangleAlert,
    ChartColumn,
    Bookmark,
  } from "lucide-svelte";
  import { reasons, sources } from "./labels";
  import { ms } from "./motion.svelte.js";
  import { ui, cx } from "./ui.js";

  let {
    run,
    role,
    live = true,
    oncase,
    ondashboard,
    onsave,
    onmore,
  } = $props();
  let finished = $derived(
    ["FAILED", "PARTIAL", "COMPLETE"].includes(run?.run_state),
  );
  let missing = $derived(
    (run.source_coverage || []).filter((c) => c.status !== "complete"),
  );
</script>

{#if run.answer_text || finished}
  <div class="answer grid gap-4" in:fade={{ duration: ms(160) }}>
    {#if finished}<h3 class={ui.h3}>
        {run.run_state === "FAILED"
          ? "Разбор прерван"
          : run.run_state === "PARTIAL"
            ? "Частичный результат"
            : "Разбор завершён"}
      </h3>{/if}
    <p
      class="min-w-0 whitespace-pre-line break-words text-base leading-6"
      aria-live="polite"
    >
      {run.answer_text ||
        (run.run_state === "FAILED"
          ? "Не удалось завершить проверку."
          : `Проверено заказов: ${run.totals.checked_orders}. Требуют внимания: ${run.totals.exception_orders}.`)}
    </p>
    {#if finished}
      {#if missing.length}
        <p
          class="flex items-start gap-3 rounded-lg bg-warn-soft px-4 py-3 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-warn"
        >
          <TriangleAlert />
          <span>
            Недоступные источники: {missing
              .map((c) => sources[c.source] || c.source)
              .join(", ")}. Заказы, которые зависят от них, не проверены.
          </span>
        </p>
      {/if}
      {#if run.cases.length}
        <div
          class="border-t border-line"
          role="list"
          aria-label="Заказы для проверки"
        >
          {#each run.cases as c, i (c.case_id)}
            <div
              role="listitem"
              animate:flip={{ duration: ms(200) }}
              in:fly={{ y: 6, duration: ms(180), delay: ms(i * 50) }}
            >
              <Button class={ui.row} onclick={() => oncase(c.case_id)}>
                <b class="min-w-9 font-mono text-[13px] font-semibold">
                  {c.order_ref}
                </b>
                <span class="flex-1">
                  {reasons[c.reason_codes[0]] || "Проверить заказ"}
                </span>
                <small class="text-xs text-mute group-hover:text-accent">
                  Открыть
                </small>
                <ChevronRight />
              </Button>
            </div>
          {/each}
        </div>
        {#if run.next_cursor && live}<Button
            class={ui.btn + " justify-self-start"}
            onclick={onmore}
          >
            Показать ещё заказы
          </Button>{/if}
      {:else if run.run_state === "COMPLETE" && run.totals.checked_orders === 0}
        <p class={ui.hint}>За выбранный период заказов нет.</p>
      {/if}
      {#if run.comparison?.pair_count}
        <p class="text-sm leading-5 text-mute">
          Время сотрудника сократилось на {run.comparison.reduction_pct}% по
          сравнению с ручным разбором.
        </p>
      {/if}
      {#if live && run.run_state !== "FAILED"}
        <div class={ui.actions}>
          <Button class={ui.btn} onclick={ondashboard}>
            <ChartColumn />Открыть сводку
          </Button>
          {#if role !== "viewer"}
            <Button class={ui.btn} onclick={() => onsave("personal")}>
              <Bookmark />Сохранить как быстрый запрос
            </Button>
            {#if role === "owner"}<Button
                class={ui.btn}
                onclick={() => onsave("shared")}
              >
                Сохранить для всех сотрудников
              </Button>{/if}
          {/if}
        </div>
      {/if}
    {/if}
  </div>
{/if}
