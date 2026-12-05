<script>
  import { Search } from "lucide-svelte";
  import { request } from "./api";
  let { history, quick, commands, commandName, role, onpick } = $props();
  let query = $state(""),
    opened = $state(false),
    index = $state(0),
    field = $state(),
    root = $state(),
    order = $state(null);
  export function focus() {
    field?.focus();
    opened = true;
  }
  const sections = [
    ["Правила магазина", "rules"],
    ["ИИ-провайдеры", "connections"],
    ["Конструктор сценариев", "scenario"],
    ["Журнал операций", "audit"],
  ];
  let results = $derived(
    [
      ...history.map((c) => ({ group: "Диалог", label: c.name, id: c.id })),
      ...(order ? [order] : []),
      ...quick.map((q) => ({ group: "Команда", label: q.text })),
      ...commands.map((c) => ({
        group: "Команда",
        label: commandName(c),
        command: c.command_id,
      })),
      ...(role === "owner"
        ? sections.map(([label, tab]) => ({ group: "Раздел", label, tab }))
        : []),
    ].filter((r) =>
      (r.label + " " + r.group)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    ),
  );
  $effect(() => {
    const ref = query
      .trim()
      .toUpperCase()
      .replace(/^ЗАКАЗ\s+/, "");
    order = null;
    if (!opened || !/^[A-Z]\d{1,8}$/.test(ref)) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const c = await request("/v1/cases/case_" + ref.toLowerCase());
        if (current)
          order = {
            group: "Заказ",
            label: "Заказ " + c.order_ref,
            id: c.case_id,
          };
      } catch {}
    }, 150);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  });
  function choose(item) {
    if (!item) return;
    opened = false;
    query = "";
    field.blur();
    onpick(item);
  }
  function keys(e) {
    if (e.key === "Escape") {
      opened = false;
      field.blur();
      return;
    }
    if (e.key === "Enter" && opened) {
      e.preventDefault();
      choose(results[index]);
    }
    if (["ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      opened = true;
      index = Math.max(
        0,
        Math.min(results.length - 1, index + (e.key === "ArrowUp" ? -1 : 1)),
      );
      root
        .querySelectorAll("[data-result]")
        [index]?.scrollIntoView({ block: "nearest" });
    }
  }
</script>

<svelte:window
  onpointerdown={(e) => {
    if (!root?.contains(e.target)) opened = false;
  }}
/>
<div
  bind:this={root}
  class="relative z-30 w-full max-w-xl min-w-0"
  onfocusout={(e) => {
    if (!root.contains(e.relatedTarget)) opened = false;
  }}
>
  <label class="flex h-9 items-center gap-2 rounded-lg bg-soft px-3 text-mute">
    <Search class="size-4 shrink-0" /><input
      bind:this={field}
      type="search"
      aria-label="Поиск по системе"
      placeholder="Поиск по системе"
      class="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none"
      bind:value={query}
      oninput={() => {
        opened = true;
        index = 0;
      }}
      onfocus={() => {
        opened = true;
        index = 0;
      }}
      onkeydown={keys}
    />
  </label>
  {#if opened}<section
      aria-label="Результаты поиска"
      class="absolute inset-x-0 top-full mt-1 max-h-[55dvh] overflow-y-auto rounded-xl border border-line bg-card p-1 shadow-lg"
    >
      {#each results as r, i}<button
          data-result
          class="flex min-h-10 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-soft"
          class:bg-soft={i === index}
          onclick={() => choose(r)}
        >
          <span>{r.label}</span><small class="text-mute">{r.group}</small>
        </button>{:else}<p class="p-3 text-sm text-mute">
          Ничего не найдено
        </p>{/each}
    </section>{/if}
</div>
