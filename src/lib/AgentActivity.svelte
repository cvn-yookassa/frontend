<script>
  import { fly } from "svelte/transition";
  import { MediaQuery } from "svelte/reactivity";
  const motion = new MediaQuery("(prefers-reduced-motion: reduce)", true);
  import { Check, LoaderCircle, CircleAlert, Network } from "lucide-svelte";
  let { events = [], pending = false } = $props();
  const names = {
    orders_find_exceptions: "Поиск заказов для проверки",
    order_get: "Проверка данных заказов",
    stock_get: "Проверка остатков на складе",
    COMPLETE: "Разбор завершён",
    QUEUED: "Запрос в очереди",
    RUNNING: "Выполняется разбор",
  };
  let steps = $derived.by(() => {
    const rows = new Map();
    for (const event of events) {
      const key = event.call_id || event.seq;
      rows.set(key, event);
    }
    return [...rows.values()];
  });
</script>

{#if steps.length || pending}
  <section class="agent-activity" aria-label="Действия агента">
    <div class="agent-caption"><Network size={15} /> Агент OrderRescue</div>
    <ol aria-live="polite" aria-relevant="additions text">
      {#each steps as step (step.call_id || step.seq)}
        <li
          in:fly={{ y: 4, duration: motion.current ? 0 : 120 }}
          class:working={step.status === "running"}
          class:failed={step.status === "failed"}
        >
          <span class="indicator">
            {#if step.status === "running"}<LoaderCircle
                size={14}
                class="spin"
              />
            {:else if step.status === "failed"}<CircleAlert size={14} />
            {:else}<Check size={14} />{/if}
          </span>
          <div>
            <strong>{names[step.stage_code] || step.stage_code}</strong>
            {#if step.server}<small>
                MCP · {step.server} · <code>{step.stage_code}</code>
              </small>{/if}
          </div>
          <span class="step-status">
            {step.status === "running"
              ? "В работе"
              : step.status === "failed"
                ? "Недоступен"
                : step.status === "done"
                  ? "Выполнено"
                  : ""}
          </span>
        </li>
      {/each}
      {#if pending && !steps.length}<li>
          <LoaderCircle size={14} class="spin" /> Получаем события разбора…
        </li>{/if}
    </ol>
  </section>
{/if}

<style>
  .agent-activity {
    margin: 20px 0;
  }
  .agent-caption {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 600;
  }
  ol {
    margin: 12px 0 0 7px;
    padding: 0;
    list-style: none;
    border-left: 1px solid var(--line);
  }
  li {
    position: relative;
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 6px 0 6px 16px;
    font-size: 13px;
  }
  .indicator {
    position: absolute;
    left: -8px;
    top: 9px;
    display: grid;
    background: var(--paper);
    color: var(--mute);
  }
  strong {
    font-weight: 500;
  }
  small {
    display: block;
    font:
      11px/1.6 Obel,
      monospace;
    color: var(--mute);
    overflow-wrap: anywhere;
  }
  .step-status {
    margin-left: auto;
    font-size: 11px;
    white-space: nowrap;
    color: var(--mute);
  }
  .working .indicator,
  .working .step-status {
    color: var(--accent);
  }
  .failed .step-status,
  .failed .indicator {
    color: #b44929;
  }
  :global(.spin) {
    animation: turn 1.2s linear infinite;
  }
  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    :global(.spin) {
      animation: none;
    }
  }
</style>
