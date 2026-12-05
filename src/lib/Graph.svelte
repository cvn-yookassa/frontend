<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { SvelteFlow, Background, Controls } from "@xyflow/svelte";
  import "@xyflow/svelte/dist/style.css";
  import { onMount } from "svelte";
  import { request } from "./api";
  import fixtures from "./fixtures.json";
  const url = "/v1/response-flows/order_triage",
    base = fixtures.http_examples.find((x) => x.id === "flow_draft").request
      .definition;
  let nodes = $state([]),
    edges = $state([]),
    draft = $state(0),
    published = $state(0),
    preview = $state(null),
    sample = $state("snap_b31"),
    message = $state(""),
    ready = $state(false);
  function load(g, layout = []) {
    nodes = g.nodes.map((n, i) => ({
      ...n,
      position: layout.find((p) => p.node_id === n.id)
        ? {
            x: layout.find((p) => p.node_id === n.id).x,
            y: layout.find((p) => p.node_id === n.id).y,
          }
        : { x: i * 130, y: (i % 2) * 55 },
      data: { label: n.ref },
    }));
    edges = g.edges.map((e, i) => ({
      id: "e" + i,
      source: e.from,
      target: e.to,
      label: e.port,
    }));
    preview = null;
  }
  onMount(async () => {
    try {
      const r = await request(url);
      load(
        r.draft?.definition || r.published?.definition || base,
        r.draft?.layout || r.published?.layout || [],
      );
      draft = r.draft?.revision || 0;
      published = r.published?.revision || 0;
      ready = true;
    } catch (e) {
      message = e.message;
    }
  });
  function def() {
    return {
      version: 1,
      entry: "start",
      nodes: nodes.map(({ id, kind, ref }) => ({ id, kind, ref })),
      edges: edges.map((e) => ({
        from: e.source,
        port: e.label || "next",
        to: e.target,
      })),
    };
  }
  async function act(action) {
    try {
      if (action === "preview") {
        const g = await request(
          url + "/draft",
          {
            definition: def(),
            layout: nodes.map((n) => ({ node_id: n.id, ...n.position })),
          },
          {
            method: "PUT",
            headers: draft
              ? { "If-Match": '"' + draft + '"' }
              : { "If-None-Match": "*" },
          },
        );
        draft = g.revision;
        preview = await request(url + "/preview", {
          draft_revision: draft,
          snapshot_ref: sample,
        });
        message = preview.path.join(" → ");
      } else {
        const r = await request(url + "/publish", {
          draft_revision: draft,
          expected_published_revision: published,
          preview_id: preview.preview_id,
        });
        published = r.revision;
        message = "Опубликована версия " + published;
        preview = null;
      }
    } catch (e) {
      message = e.message;
    }
  }
</script>

<h3>Сценарий ответа</h3>
{#if ready}<div class="canvas">
    <SvelteFlow
      bind:nodes
      bind:edges
      fitView
      onconnect={() => (preview = null)}
    >
      <Background /><Controls />
    </SvelteFlow>
  </div>
  {#each edges as edge}<label>
      {edge.source} / {edge.label}<select
        bind:value={edge.target}
        onchange={() => (preview = null)}
      >
        {#each nodes as n}<option value={n.id}>{n.ref}</option>{/each}
      </select>
    </label>{/each}
  <details>
    <summary>Узлы и переходы</summary>{#each nodes as n}<label>
        {n.kind} · {n.id}<select
          bind:value={n.ref}
          onchange={() => {
            n.data = { label: n.ref };
            preview = null;
          }}
        >
          {#each { start: ["start"], read: ["order", "audit", "warehouse_available"], condition: ["refund_requested", "refund_approved", "warehouse_available"], response: ["order_status", "refund_preview", "manual_review", "refund_status"] }[n.kind] as r}<option>
              {r}
            </option>{/each}
        </select>
      </label>{#if n.kind !== "start"}<Button
          onclick={() => {
            nodes = nodes.filter((x) => x.id !== n.id);
            edges = edges.filter((e) => e.source !== n.id && e.target !== n.id);
            preview = null;
          }}
        >
          Удалить {n.id}
        </Button>{/if}{/each}{#each ["read", "condition", "response"] as kind}<Button
        onclick={() => {
          const id = crypto.randomUUID().slice(0, 8),
            ref = {
              read: "warehouse_available",
              condition: "warehouse_available",
              response: "manual_review",
            }[kind];
          nodes = [
            ...nodes,
            {
              id,
              kind,
              ref,
              data: { label: ref },
              position: { x: 120, y: 160 },
            },
          ];
          edges = [
            ...edges,
            ...(kind === "read"
              ? ["next"]
              : kind === "condition"
                ? ["yes", "no"]
                : []
            ).map((port) => ({
              id: id + port,
              source: id,
              target: "yes",
              label: port,
            })),
          ];
          preview = null;
        }}
      >
        + {kind}
      </Button>{/each}
  </details>
  <label>
    Тестовый заказ<select bind:value={sample} onchange={() => (preview = null)}>
      <option value="snap_b31">B31</option><option value="snap_b32">B32</option>
    </select>
  </label><Button onclick={() => act("preview")}>
    Проверить черновик
  </Button><Button disabled={!preview} onclick={() => act("publish")}>
    Опубликовать
  </Button>{/if}
{#if message}<p role="status">{message}</p>{/if}

<style>
  .canvas {
    height: 250px;
    border: 1px solid var(--line);
    background: #fafafa;
  }
</style>
