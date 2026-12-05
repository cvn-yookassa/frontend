<script>
  import { onMount } from "svelte";
  import { Button } from "@ui-sdk/svelte/button";
  import { request } from "./api";
  let { value, run, role, oncase, onchange, onsave, reasons } = $props();
  let segment = $state("all"),
    manual = $state(400),
    assisted = $state(100),
    msg = $state("");
  let stale = $state(false);
  onMount(() => {
    const saved = value.spec?.widgets?.find(
      (w) => w.kind === "comparison",
    )?.view_kind;
    if (run.cases.some((c) => c.reason_codes.includes(saved))) segment = saved;
  });
  async function save(kind) {
    try {
      if (kind === "pair") {
        await request("/v1/runs/" + run.run_id + "/benchmark-pairs", {
          snapshot_ref: run.snapshot_ref,
          protocol: "diagnosis_v1",
          manual: { active_seconds: manual, human_steps: null },
          assisted: { active_seconds: assisted, human_steps: null },
        });
      } else {
        await request(
          "/v1/dashboard/revisions",
          {
            spec: {
              schema_version: 1,
              widgets: [
                {
                  kind: "comparison",
                  metric_code: "active_seconds",
                  view_kind: segment,
                },
              ],
            },
          },
          {
            headers: value.revision
              ? { "If-Match": '"' + value.revision + '"' }
              : { "If-None-Match": "*" },
          },
        );
      }
      await onchange();
      msg = "Сохранено";
    } catch (e) {
      stale = e.status === 412;
      msg = stale
        ? "Сводка уже изменена. Обновите версию и повторите сохранение."
        : e.message;
    }
  }
</script>

<article class="ui-stack">
  <h3>Сводка магазина</h3>
  <p>
    <b>{value.totals.exception_orders} из {value.totals.eligible_orders}</b> заказов
    требуют проверки
  </p>
  {#if value.comparison?.pair_count}<p>
      {value.comparison.source === "scenario_example" ? "Пример" : "Замер"} · {value
        .comparison.manual.active_seconds} → {value.comparison.assisted
        .active_seconds} с · {value.comparison.delta_seconds} с ({value
        .comparison.reduction_pct}%) · пар: {value.comparison.pair_count}
    </p>{:else}<p>Сравнение пока недоступно</p>{/if}
  {#if value.comparison?.manual?.human_steps != null && value.comparison?.assisted?.human_steps != null}
    <p>
      Шаги сотрудника · {value.comparison.manual.human_steps} вручную · {value
        .comparison.assisted.human_steps} с помощником
    </p>{/if}
  <label>
    Причина<select bind:value={segment}>
      <option value="all">
        Все
      </option>{#each [...new Set(run.cases.map((c) => c.reason_codes[0]))] as reason}<option
          value={reason}
        >
          {reasons[reason] || reason}
        </option>{/each}
    </select>
  </label>{#each run.cases.filter((c) => segment === "all" || c.reason_codes.includes(segment)) as c}<Button
      onclick={() => oncase(c.case_id)}
    >
      Открыть заказ {c.order_ref}
    </Button>{/each}
  {#if role === "owner"}<Button onclick={() => save("layout")}>
      Сохранить вид
    </Button>{/if}{#if role !== "viewer"}<details>
      <summary>Добавить замер</summary><label>
        Вручную, с<input type="number" min="1" bind:value={manual} />
      </label><label>
        С помощником, с<input type="number" min="1" bind:value={assisted} />
      </label><Button onclick={() => save("pair")}>Сохранить пару</Button>
    </details>{/if}
  {#if role !== "viewer"}<Button onclick={() => onsave(segment)}>
      Сохранить команду
    </Button>{/if}
  {#if stale}<Button
      onclick={async () => {
        await onchange();
        stale = false;
      }}
    >
      Обновить версию сводки
    </Button>{/if}
  {#if msg}<p role="status">{msg}</p>{/if}
</article>
