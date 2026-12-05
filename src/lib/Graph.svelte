<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { SvelteFlow, Background, Controls } from "@xyflow/svelte";
  import "@xyflow/svelte/dist/style.css";
  import { onMount } from "svelte";
  import { request } from "./api";
  import fixtures from "./fixtures.json";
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
  const base = fixtures.http_examples.find((x) => x.id === "flow_draft").request
    .definition;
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
        graph = version?.definition || base;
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
</script>

<h3>Сценарий ответа</h3>
{#if ready}
  <p>
    Черновик {draft} · {published
      ? "Опубликована версия " + published
      : "Публикаций пока нет"}
  </p>
  <div class="canvas" bind:this={canvas}>
    <SvelteFlow
      bind:nodes
      bind:edges
      {nodeTypes}
      fitView
      minZoom={0.2}
      onnodeclick={({ node }) => (selected = node.id)}
      isValidConnection={(c) =>
        valid(c.source, c.sourceHandle || "next", c.target)}
      onbeforeconnect={(c) => {
        if (c.source !== c.target && c.target !== entry)
          connect(c.source, c.sourceHandle || "next", c.target);
        return false;
      }}
    >
      <Background /><Controls />{#if canvas}<FitGraph container={canvas} />{/if}
    </SvelteFlow>
  </div>
  <label>
    Редактируемый узел<select bind:value={selected}>
      {#each nodes as n}<option value={n.id}>
          {labels[n.data.ref]} · {n.id}
        </option>{/each}
    </select>
  </label>
  {#if node}<div class="properties ui-stack">
      <label>
        {kinds[node.data.kind]}<select
          bind:value={node.data.ref}
          disabled={node.data.kind === "start"}
        >
          {#each refs[node.data.kind] as ref}<option value={ref}>
              {labels[ref]}
            </option>{/each}
        </select>
      </label>
      {#each ports(node.data.kind) as port}<label>
          Переход · {portLabel[port]}<select
            value={edges.find(
              (e) => e.source === selected && e.sourceHandle === port,
            )?.target || ""}
            onchange={(e) => connect(selected, port, e.currentTarget.value)}
          >
            <option value="">
              Выберите узел
            </option>{#each nodes.filter( (n) => valid(selected, port, n.id) ) as n}<option
                value={n.id}
              >
                {labels[n.data.ref]} · {n.id}
              </option>{/each}
          </select>
        </label>{/each}
      {#if selected !== entry}<Button onclick={remove}>
          Удалить узел
        </Button>{/if}
    </div>{/if}
  <details>
    <summary>Добавить узел</summary>
    <div class="action-group">
      {#each ["read", "condition", "response"] as kind}<Button
          onclick={() => add(kind)}
        >
          Добавить · {kinds[kind]}
        </Button>{/each}
    </div>
  </details>
  <label>
    Тестовый заказ<select bind:value={sample}>
      {#each samples as s}<option value={s.snapshot_ref}>
          {s.order_ref}
        </option>{/each}
    </select>
  </label>
  <div class="action-group">
    <Button disabled={busy} onclick={() => act("save")}>
      Сохранить черновик графа
    </Button><Button disabled={busy || !sample} onclick={() => act("preview")}>
      Проверить черновик
    </Button><Button
      disabled={busy || !preview || verified !== signature}
      onclick={() => act("publish")}
    >
      Опубликовать
    </Button>
  </div>
  {#if preview && verified === signature}<section class="preview">
      <strong>{labels[preview.outcome_code] || preview.outcome_code}</strong>
      <ol>
        {#each preview.path as id}<li>
            {labels[nodes.find((n) => n.id === id)?.data.ref] || id}
          </li>{/each}
      </ol>
    </section>{/if}
{/if}
{#if message}<p role="status">{message}</p>{/if}{#if conflict}<Button
    onclick={load}
  >
    Загрузить сохранённую версию
  </Button>{/if}

<style>
  .canvas {
    width: 100%;
    min-width: 0;
    height: 260px;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 8px;
    overflow: hidden;
  }
  .properties,
  .preview {
    padding: 16px;
    background: var(--soft);
    border-radius: 8px;
  }
  .preview ol {
    margin: 8px 0 0;
    padding-left: 20px;
  }
  details .action-group {
    margin-top: 12px;
  }
</style>
