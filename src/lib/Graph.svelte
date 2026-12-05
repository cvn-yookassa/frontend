<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { SvelteFlow, Background, Controls } from "@xyflow/svelte";
  import "@xyflow/svelte/dist/style.css";
  import { onMount, untrack } from "svelte";
  import { fly } from "svelte/transition";
  import { CirclePlay, Plus, Trash2, Upload, Save } from "lucide-svelte";
  import { ms } from "./motion.svelte.js";
  import { ui, cx } from "./ui.js";
  import { request } from "./api";
  import { defaultTriage } from "./default-triage.js";
  import FitGraph from "./FitGraph.svelte";
  let canvas = $state();
  import FlowNode from "./FlowNode.svelte";
  import { kinds, labels, refs, ports, portLabel } from "./flow-labels";
  const url = "/v1/response-flows/order_triage",
    nodeTypes = {
      start: FlowNode,
      read: FlowNode,
      condition: FlowNode,
      response: FlowNode,
    };
  let nodes = $state([]),
    edges = $state([]),
    entry = $state("start"),
    selected = $state("start"),
    sample = $state(""),
    samples = $state([]),
    draft = $state(0),
    published = $state(0),
    preview = $state(null),
    verified = $state(""),
    message = $state(""),
    conflict = $state(false),
    busy = $state(false),
    ready = $state(false);
  let node = $derived(nodes.find((n) => n.id === selected));
  let definition = $derived({
    version: 1,
    entry,
    nodes: nodes.map((n) => ({ id: n.id, ...n.data })),
    edges: edges.map((e) => ({
      from: e.source,
      port: e.sourceHandle,
      to: e.target,
    })),
  });
  let layout = $derived(
    nodes.map((n) => ({ node_id: n.id, x: n.position.x, y: n.position.y })),
  );
  let signature = $derived(JSON.stringify([definition, sample]));
  const edge = (from, port, to) => ({
    id: from + ":" + port,
    source: from,
    sourceHandle: port,
    target: to,
    label: portLabel[port],
  });
  async function load() {
    busy = true;
    try {
      const result = await request(url),
        version = result.draft || result.published,
        graph = version?.definition || defaultTriage;
      entry = graph.entry;
      selected = entry;
      nodes = graph.nodes.map((n, i) => {
        const pos = version?.layout?.find((p) => p.node_id === n.id);
        return {
          id: n.id,
          type: n.kind,
          data: { kind: n.kind, ref: n.ref },
          position: pos
            ? { x: pos.x, y: pos.y }
            : { x: Math.min(i, 3) * 175, y: i === 4 ? 100 : 0 },
          deletable: n.id !== entry,
        };
      });
      edges = graph.edges.map((e) => edge(e.from, e.port, e.to));
      samples = result.test_snapshots || [];
      sample = samples[0]?.snapshot_ref || "";
      draft = result.draft?.revision || 0;
      published = result.published?.revision || 0;
      preview = null;
      verified = "";
      conflict = false;
      message = "";
      ready = true;
    } catch (e) {
      message = e.message;
    } finally {
      busy = false;
    }
  }
  onMount(load);
  function valid(from, port, to) {
    const source = nodes.find((n) => n.id === from);
    if (
      !source ||
      !ports(source.data.kind).includes(port) ||
      !to ||
      to === entry
    )
      return false;
    const todo = [to],
      seen = new Set();
    while (todo.length) {
      const id = todo.pop();
      if (id === from) return false;
      if (seen.has(id)) continue;
      seen.add(id);
      todo.push(...edges.filter((e) => e.source === id).map((e) => e.target));
    }
    return true;
  }
  function connect(from, port, to) {
    if (to && !valid(from, port, to)) return;
    edges = edges.filter(
      (e) => !(e.source === from && e.sourceHandle === port),
    );
    if (to) edges = [...edges, edge(from, port, to)];
  }
  function add(kind) {
    const id = crypto.randomUUID().slice(0, 8);
    nodes = [
      ...nodes,
      {
        id,
        type: kind,
        data: { kind, ref: refs[kind][0] },
        position: {
          x: 160 * (nodes.length % 4),
          y: 100 * Math.floor(nodes.length / 4),
        },
      },
    ];
    selected = id;
  }
  function remove() {
    edges = edges.filter((e) => e.source !== selected && e.target !== selected);
    nodes = nodes.filter((n) => n.id !== selected);
    selected = entry;
  }
  async function act(action) {
    if (busy) return;
    busy = true;
    message = "";
    try {
      if (action === "publish") {
        if (!preview || signature !== verified) return;
        const r = await request(url + "/publish", {
          draft_revision: draft,
          expected_published_revision: published,
          preview_id: preview.preview_id,
        });
        published = r.revision;
        preview = null;
        message = "Опубликована версия " + published;
        return;
      }
      const checked = signature;
      preview = null;
      const r = await request(
        url + "/draft",
        { definition, layout },
        {
          method: "PUT",
          headers: draft
            ? { "If-Match": '"' + draft + '"' }
            : { "If-None-Match": "*" },
        },
      );
      draft = r.revision;
      if (action === "save") {
        message = "Черновик сохранён";
        return;
      }
      const evaluated = await request(url + "/preview", {
        draft_revision: draft,
        snapshot_ref: sample,
      });
      if (signature === checked) {
        preview = evaluated;
        verified = checked;
      }
    } catch (e) {
      conflict = e.status === 412;
      message = conflict
        ? "Версия изменилась. Ваши правки остаются в редакторе."
        : e.message === "INVALID_GRAPH"
          ? "Проверьте переходы, доступность узлов и чтение данных перед условием."
          : e.message;
    } finally {
      busy = false;
    }
  }
  // The tested path lights up on the canvas, node by node.
  let path = $derived(preview && verified === signature ? preview.path : []);
  $effect(() => {
    const p = path;
    untrack(() => {
      nodes = nodes.map((n) => ({ ...n, class: p.includes(n.id) ? "in-path" : "" }));
      edges = edges.map((e) => {
        const at = p.indexOf(e.source);
        const on = at >= 0 && p[at + 1] === e.target;
        return {
          ...e,
          animated: on,
          style: on ? "stroke: var(--accent); stroke-width: 2px" : undefined,
        };
      });
    });
  });
</script>

{#if ready}
  <div class="grid gap-4">
    <div class="flex flex-wrap items-center gap-2 text-[13px]">
      <span class="rounded-full bg-soft px-2.5 py-0.5">Черновик {draft}</span>
      <span class={cx("rounded-full px-2.5 py-0.5", published ? "bg-ok-soft text-ok" : "bg-soft text-mute")}>
        {published ? "Опубликована версия " + published : "Публикаций пока нет"}
      </span>
    </div>
    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div class="canvas h-[420px] min-w-0 overflow-hidden rounded-2xl border border-line bg-paper max-sm:h-[300px]" bind:this={canvas}>
        <SvelteFlow
          bind:nodes
          bind:edges
          {nodeTypes}
          fitView
          minZoom={0.2}
          onnodeclick={({ node }) => (selected = node.id)}
          isValidConnection={(c) => valid(c.source, c.sourceHandle || "next", c.target)}
          onbeforeconnect={(c) => {
            if (c.source !== c.target && c.target !== entry)
              connect(c.source, c.sourceHandle || "next", c.target);
            return false;
          }}
        >
          <Background /><Controls />{#if canvas}<FitGraph container={canvas} />{/if}
        </SvelteFlow>
      </div>

      <aside class="grid content-start gap-4 rounded-2xl border border-line bg-card p-4">
        <label class={ui.label}>
          Редактируемый узел<select class={ui.input} bind:value={selected}>
            {#each nodes as n}<option value={n.id}>{labels[n.data.ref]} · {n.id}</option>{/each}
          </select>
        </label>
        {#if node}
          {#key node.id}
            <div class="grid gap-4" in:fly={{ y: 4, duration: ms(140) }}>
              <label class={ui.label}>
                {kinds[node.data.kind]}<select
                  class={ui.input}
                  bind:value={node.data.ref}
                  disabled={node.data.kind === "start"}
                >
                  {#each refs[node.data.kind] as ref}<option value={ref}>{labels[ref]}</option>{/each}
                </select>
              </label>
              {#each ports(node.data.kind) as port}
                <label class={ui.label}>
                  Переход · {portLabel[port]}<select
                    class={ui.input}
                    value={edges.find((e) => e.source === selected && e.sourceHandle === port)?.target || ""}
                    onchange={(e) => connect(selected, port, e.currentTarget.value)}
                  >
                    <option value="">Выберите узел</option>
                    {#each nodes.filter((n) => valid(selected, port, n.id)) as n}<option value={n.id}>
                        {labels[n.data.ref]} · {n.id}
                      </option>{/each}
                  </select>
                </label>
              {/each}
              {#if selected !== entry}<Button class={ui.btn + " justify-self-start text-danger"} onclick={remove}>
                  <Trash2 />Удалить узел
                </Button>{/if}
            </div>
          {/key}
        {/if}
        <details class="group border-t border-line pt-3">
          <summary class="flex cursor-pointer list-none items-center gap-2 text-sm font-medium hover:text-accent [&_svg]:size-4">
            <Plus />Добавить узел
          </summary>
          <div class="mt-3 grid gap-2">
            {#each ["read", "condition", "response"] as kind}<Button class={ui.btn + " justify-start"} onclick={() => add(kind)}>
                Добавить · {kinds[kind]}
              </Button>{/each}
          </div>
        </details>
      </aside>
    </div>

    <div class="grid gap-4 rounded-2xl border border-line bg-card p-4 sm:grid-cols-[200px_minmax(0,1fr)] sm:items-end">
      <label class={ui.label}>
        Тестовый заказ<select class={ui.input} bind:value={sample}>
          {#each samples as s}<option value={s.snapshot_ref}>{s.order_ref}</option>{/each}
        </select>
      </label>
      <div class={ui.actions}>
        <Button class={ui.btn} disabled={busy} onclick={() => act("save")}>
          <Save />Сохранить черновик графа
        </Button>
        <Button class={ui.btn} disabled={busy || !sample} onclick={() => act("preview")}>
          <CirclePlay />Проверить черновик
        </Button>
        <Button
          class={ui.primary}
          disabled={busy || !preview || verified !== signature}
          onclick={() => act("publish")}
        >
          <Upload />Опубликовать
        </Button>
      </div>
    </div>

    {#if preview && verified === signature}
      <section class="preview grid gap-3 rounded-2xl border border-accent bg-accent-soft p-4" in:fly={{ y: 6, duration: ms(180) }}>
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <span class="text-[13px] text-mute">Результат проверки</span>
          <strong class="text-base">{labels[preview.outcome_code] || preview.outcome_code}</strong>
        </div>
        <ol class="flex flex-wrap items-center gap-2 text-[13px]">
          {#each preview.path as id, i}
            <li class="flex items-center gap-2" in:fly={{ x: -6, duration: ms(160), delay: ms(i * 90) }}>
              {#if i}<span class="text-mute">→</span>{/if}
              <span class="rounded-full bg-card px-2.5 py-0.5">
                {labels[nodes.find((n) => n.id === id)?.data.ref] || id}
              </span>
            </li>
          {/each}
        </ol>
      </section>
    {/if}
    {#if message}<p class={ui.feedback} role="status" in:fly={{ y: 4, duration: ms(150) }}>{message}</p>{/if}
    {#if conflict}<Button class={ui.btn + " justify-self-start"} onclick={load}>
        Загрузить сохранённую версию
      </Button>{/if}
  </div>
{:else if message}
  <p class={ui.feedback} role="status">{message}</p>
{/if}
