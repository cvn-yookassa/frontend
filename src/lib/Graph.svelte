<script module>
  const pendingDrafts = new Map();
</script>

<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { SvelteFlow, Background, Controls, MiniMap } from "@xyflow/svelte";
  import "@xyflow/svelte/dist/style.css";
  import { onMount, untrack, setContext } from "svelte";
  import { fly } from "svelte/transition";
  import { CirclePlay, Plus, Trash2, Upload } from "lucide-svelte";
  import { ms } from "./motion.svelte.js";
  import { ui, cx } from "./ui.js";
  import { request, contextVersion } from "./api";
  import { defaultTriage } from "./default-triage.js";
  import ReadEditor from "./ReadEditor.svelte";
  import NodePrompt from "./NodePrompt.svelte";
  import FitGraph from "./FitGraph.svelte";
  let canvas = $state();
  import FlowNode from "./FlowNode.svelte";
  import { kinds, labels, refs, ports, portLabel } from "./flow-labels";
  import { dataSources } from "./agent-workflows";
  let showActions = $state(false);
  let { workflow, warehouseSettings, workflowChoice } = $props();
  const agent = $derived(workflow !== "order_triage");
  const url = $derived(
    "/v1/response-flows/" + (agent ? "agent-" + workflow : workflow),
  );
  let models = $state([]),
    inputName = $state(""),
    inspector = $state(false),
    testText = $state("");
  const choices = $derived(
    agent
      ? {
          start: ["start"],
          read: Object.keys(dataSources),
          ai: ["generate"],
          condition: ["has_cases"],
          response: ["workflow_reply"],
        }
      : refs,
  );
  const nodeTypes = {
    ai: FlowNode,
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
  let displayEdges = $derived.by(() => {
    if (!agent || !inspector || !node) return edges;
    const mappings = Object.entries(node.data.inputs || {}).filter(
      ([, p]) => p && nodes.some((n) => n.id === p.split(".")[0]),
    );
    return [
      ...edges,
      ...mappings.map(([key, p]) => ({
        id: "mapping:" + node.id + ":" + key,
        source: p.split(".")[0],
        target: node.id,
        sourceHandle: "data-out",
        targetHandle: "data-in",
        label: key,
        style: "stroke:var(--accent);stroke-dasharray:4 4",
        selectable: false,
        deletable: false,
      })),
    ];
  });
  const canvasLabels = $derived(
    new Map(
      nodes.map((n) => [n.id, n.data.name || labels[n.data.ref] || n.id]),
    ),
  );
  setContext("workflow-active", (id) => inspector && selected === id);
  let definition = $derived({
    version: agent ? 2 : 1,
    entry,
    nodes: nodes.map(({ id, data: { agent: _, ...data } }) => ({
      id,
      ...data,
    })),
    edges: edges.map((e) => ({
      from: e.source,
      port: e.sourceHandle,
      to: e.target,
    })),
  });
  let layout = $derived(
    nodes.map((n) => ({
      node_id: n.id,
      x: n.position.x / 1.45,
      y: n.position.y / 2.35,
    })),
  );
  let signature = $derived(JSON.stringify([definition, sample, testText]));
  const edge = (from, port, to) => ({
    id: from + ":" + port,
    source: from,
    sourceHandle: port,
    target: to,
    markerEnd: { type: "arrowclosed" },
    label: port === "next" ? undefined : portLabel[port],
  });
  const sessionVersion = contextVersion();
  const writeKey = sessionVersion + ":" + untrack(() => url);
  let stored = "",
    desired = "",
    saving,
    timer;
  let saveStatus = $state(""),
    saveError = $state(false);
  const content = $derived(JSON.stringify({ definition, layout }));
  function flush(force = false) {
    clearTimeout(timer);
    if (saving) return saving;
    if (conflict || sessionVersion !== contextVersion())
      return Promise.reject(
        new Error("Контекст или версия сценария изменились."),
      );
    if (!desired || (desired === stored && !(force && !draft)))
      return Promise.resolve();
    const task = (async () => {
      do {
        if (sessionVersion !== contextVersion())
          throw new Error("Контекст сменился.");
        const body = desired;
        saveStatus = "Сохранение…";
        saveError = false;
        const result = await request(url + "/draft", JSON.parse(body), {
          method: "PUT",
          headers: draft
            ? { "If-Match": '"' + draft + '"' }
            : { "If-None-Match": "*" },
        });
        draft = result.revision;
        stored = body;
        preview = null;
        verified = "";
      } while (desired !== stored);
      saveStatus = "Черновик сохранён";
    })()
      .catch((e) => {
        conflict = e.status === 412;
        saveError = true;
        saveStatus = conflict
          ? "Версия изменилась. Ваши правки остаются в редакторе."
          : "Не удалось сохранить черновик: " + e.message;
        throw e;
      })
      .finally(() => {
        saving = null;
        if (pendingDrafts.get(writeKey) === task)
          pendingDrafts.delete(writeKey);
      });
    saving = task;
    pendingDrafts.set(writeKey, task);
    return task;
  }
  $effect(() => {
    const body = content;
    if (!ready) return;
    untrack(() => {
      desired = body;
      if (conflict) return;
      if (body === stored && !saving) {
        clearTimeout(timer);
        saveStatus = "";
        saveError = false;
        return;
      }
      saveStatus = "Изменения сохраняются…";
      clearTimeout(timer);
      timer = setTimeout(() => flush().catch(() => {}), 350);
    });
  });
  async function load() {
    busy = true;
    try {
      await pendingDrafts.get(writeKey)?.catch(() => {});
      const result = await request(url),
        version = result.draft || result.published,
        graph = version?.definition || defaultTriage;
      entry = graph.entry;
      selected = entry;
      inspector = !agent;
      nodes = graph.nodes.map((n, i) => {
        const pos = version?.layout?.find((p) => p.node_id === n.id);
        return {
          id: n.id,
          type: n.kind,
          data: {
            ...Object.fromEntries(
              Object.entries(n).filter(([key]) => key !== "id"),
            ),
            agent,
          },
          position: pos
            ? { x: pos.x * 1.45, y: pos.y * 2.35 }
            : { x: Math.min(i, 3) * 360, y: i === 4 ? 300 : 0 },
          deletable: n.id !== entry,
        };
      });
      edges = graph.edges.map((e) => edge(e.from, e.port, e.to));
      models = result.models || [];
      samples = result.test_snapshots || [];
      sample = samples[0]?.snapshot_ref || "";
      draft = result.draft?.revision || 0;
      published = result.published?.revision || 0;
      preview = null;
      verified = "";
      conflict = false;
      message = "";
      stored = desired = content;
      saveStatus = "";
      saveError = false;
      ready = true;
    } catch (e) {
      message = e.message;
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    load();
    const guard = (e) => {
      if (desired !== stored) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => {
      window.removeEventListener("beforeunload", guard);
      clearTimeout(timer);
      if (ready && desired !== stored && !conflict) flush().catch(() => {});
    };
  });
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
  let palette = $state();
  function freePosition(x, y) {
    let overlap;
    while (
      (overlap = nodes.find(
        (n) =>
          x < n.position.x + (n.measured?.width || 282) + 32 &&
          x + 314 > n.position.x &&
          y < n.position.y + (n.measured?.height || 180) + 32 &&
          y + 212 > n.position.y,
      ))
    ) {
      y = overlap.position.y + (overlap.measured?.height || 180) + 32;
    }
    return { x, y };
  }
  function add(kind, ref = choices[kind][0]) {
    if (palette) palette.open = false;
    const id = "n" + crypto.randomUUID().slice(0, 8);
    const parent = node;
    nodes = [
      ...nodes,
      {
        id,
        type: kind,
        data: {
          kind,
          ref,
          agent,
          ...(kind === "ai"
            ? {
                name: "Новый ИИ-узел",
                model: models[0],
                prompt: "{{input}}",
                inputs: {
                  input:
                    parent && ["start", "read", "ai"].includes(parent.type)
                      ? parent.id +
                        "." +
                        (parent.type === "read" && parent.data.ref !== "request"
                          ? "summary"
                          : "text")
                      : "",
                },
              }
            : {}),
          ...(agent && kind === "response" ? { inputs: { answer: "" } } : {}),
          ...(agent && kind === "condition" ? { inputs: { records: "" } } : {}),
        },
        position: freePosition(
          agent ? (parent?.position.x || 0) + 330 : 350 * (nodes.length % 4),
          agent ? parent?.position.y || 0 : 280 * Math.floor(nodes.length / 4),
        ),
      },
    ];
    if (
      agent &&
      parent &&
      kind !== "response" &&
      ports(parent.data.kind).includes("next")
    ) {
      const next = edges.find(
        (e) => e.source === parent.id && e.sourceHandle === "next",
      )?.target;
      connect(parent.id, "next", id);
      if (next && kind !== "condition") connect(id, "next", next);
    }
    inspector = true;
    showActions = false;
    selected = id;
  }
  let changeKind = $state("");
  function conversion(n, kind) {
    const ref = choices[kind][0];
    const options = inputOptions(n.id);
    const existing = Object.values(n.data.inputs || {}).filter((path) =>
      options.some((opt) => opt.value === path),
    );
    const text =
      existing[0] ||
      options.find(
        (o) => o.value.endsWith(".text") || o.value.endsWith(".summary"),
      )?.value ||
      "";
    const records =
      [...existing, ...options.map((o) => o.value)].find((v) =>
        v.endsWith(".items"),
      ) || "";
    const data = {
      kind,
      ref,
      agent,
      receive: n.data.receive,
      emit: n.data.emit,
    };
    if (kind === "ai")
      Object.assign(data, {
        name: n.data.name || "ИИ-обработка",
        model: models[0],
        prompt: "{{input}}",
        inputs: { input: text },
      });
    if (agent && kind === "condition") data.inputs = { records };
    if (agent && kind === "response") data.inputs = { answer: text };
    const fields =
      kind === "ai"
        ? ["text", "data"]
        : kind === "read"
          ? ref === "request"
            ? ["text"]
            : ["items", "summary"]
          : [];
    const dropped = edges.filter(
      (e) => e.source === n.id && !ports(kind).includes(e.sourceHandle),
    );
    const broken = nodes.flatMap((other) =>
      Object.entries(other.data.inputs || {})
        .filter(([, p]) => {
          const [source, field] = (p || "").split(".");
          return source === n.id && !fields.includes(field);
        })
        .map(([key]) => ({ other, key })),
    );
    return { data, dropped, broken };
  }
  function applyKind(n, kind) {
    if (n.id === entry || !choices[kind] || kind === n.type) return;
    const { data, dropped, broken } = conversion(n, kind);
    edges = edges.filter((e) => !dropped.includes(e));
    for (const { other, key } of broken)
      other.data.inputs = { ...other.data.inputs, [key]: "" };
    nodes = nodes.map((item) =>
      item.id === n.id ? { ...item, type: kind, data } : item,
    );
    changeKind = "";
    preview = null;
    verified = "";
    message = "Тип изменён.";
  }
  function openNode(id) {
    selected = id;
    inspector = true;
    showActions = false;
  }
  function resetInspector(element) {
    changeKind = "";
    return {
      update() {
        element.scrollTop = 0;
        changeKind = "";
      },
    };
  }
  function remove() {
    edges = edges.filter((e) => e.source !== selected && e.target !== selected);
    nodes = nodes.filter((n) => n.id !== selected);
    selected = entry;
  }
  function promptIssue(data) {
    const prompt = data.prompt || "";
    if (!prompt.trim()) return "Введите инструкцию для модели.";
    for (const [, key] of prompt.matchAll(/{{\s*(\w+)\s*}}/g)) {
      if (!Object.hasOwn(data.inputs || {}, key))
        return (
          "Добавьте вход " + key + " или удалите {{" + key + "}} из промпта."
        );
    }
    if (/{{|}}/.test(prompt.replace(/{{\s*\w+\s*}}/g, "")))
      return "Проверьте запись переменной. Используйте {{имя_входа}}.";
    return "";
  }
  async function act(action) {
    if (busy) return;
    const invalid = nodes.find((n) => n.type === "ai" && promptIssue(n.data));
    if (invalid) {
      selected = invalid.id;
      inspector = true;
      message = promptIssue(invalid.data);
      return;
    }
    busy = true;
    message = "";
    try {
      if (action === "publish") {
        if (desired !== stored || saving) {
          message = "Дождитесь сохранения и проверьте сценарий ещё раз.";
          return;
        }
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
      desired = content;
      await flush(true);
      const evaluated = await request(url + "/preview", {
        draft_revision: draft,
        snapshot_ref: sample,
        ...(agent ? { request_text: testText } : {}),
      });
      if (signature === checked) {
        showActions = false;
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
  function inputOptions(id) {
    const parents = new Set();
    const todo = [id];
    while (todo.length) {
      const current = todo.pop();
      for (const e of edges.filter((e) => e.target === current)) {
        if (!parents.has(e.source)) {
          parents.add(e.source);
          todo.push(e.source);
        }
      }
    }
    return nodes
      .filter((n) => parents.has(n.id))
      .flatMap((n) => {
        const fields =
          n.type === "ai"
            ? ["text", "data"]
            : n.type === "start" || n.data.ref === "request"
              ? ["text"]
              : n.type === "read"
                ? ["summary", "items"]
                : [];
        return fields.map((field) => ({
          value: n.id + "." + field,
          label: (n.data.name || labels[n.data.ref]) + " · " + field,
        }));
      });
  }
  function setInput(key, path) {
    node.data.inputs = { ...node.data.inputs, [key]: path };
  }
  function addInput() {
    const key = inputName.trim();
    if (
      !/^[a-zA-Z_]\w*$/.test(key) ||
      Object.hasOwn(node.data.inputs || {}, key)
    ) {
      message = "Введите уникальное имя входа латиницей.";
      return;
    }
    setInput(key, inputOptions(node.id)[0]?.value || "");
    inputName = "";
  }
  // The tested path lights up on the canvas, node by node.
  let path = $derived(preview && verified === signature ? preview.path : []);
  $effect(() => {
    const p = path;
    untrack(() => {
      nodes = nodes.map((n) => ({
        ...n,
        class: p.includes(n.id) ? "in-path" : "",
      }));
      edges = edges.map((e) => {
        const at = p.indexOf(e.source);
        const on = at >= 0 && p[at + 1] === e.target;
        return {
          ...e,
          animated: false,
          style: on ? "stroke: var(--accent); stroke-width: 2px" : undefined,
        };
      });
    });
  });
</script>

{#if ready}
  <div class="workflow-editor">
    <div class="workflow-toolbar">
      <div
        class="workflow-command-row flex min-w-0 w-full items-center gap-2 text-[13px]"
      >
        {@render workflowChoice()}
        <details
          bind:this={palette}
          ontoggle={() => {
            if (palette?.open) showActions = false;
          }}
          class="group relative"
        >
          <summary
            aria-label="Добавить узел"
            class={ui.btn + " list-none cursor-pointer"}
          >
            <Plus /><span class="sr-only">Узел</span><span
              class="max-sm:hidden"
            >
              Добавить узел
            </span>
          </summary>
          <div
            class="absolute top-full z-20 mt-1 grid min-w-52 gap-1 rounded-xl border border-line bg-card p-2 shadow-lg"
          >
            {#each agent ? ["read", "ai", "condition", "response"] : ["read", "condition", "response"] as kind}
              <Button
                class={ui.btn + " justify-start"}
                onclick={() => add(kind)}
              >
                Добавить · {kinds[kind]}
              </Button>
            {/each}
            <Button
              class={ui.btn + " justify-start"}
              onclick={() =>
                add(
                  "read",
                  agent ? "warehouse_external" : "warehouse_available",
                )}
            >
              Подключить внешний склад
            </Button>
          </div>
        </details>
        <Button
          class={ui.btn}
          aria-label="Проверить сценарий"
          aria-expanded={showActions}
          onclick={() => {
            showActions = !showActions;
            if (palette) palette.open = false;
          }}
        >
          <CirclePlay /><span class="max-sm:sr-only">Проверить сценарий</span>
        </Button>
        {#if saveStatus}<small role="status" class="max-lg:sr-only text-mute">
            {saveStatus}
          </small>{/if}
        {#if saveError && !conflict}<Button
            class={ui.link}
            onclick={() => flush().catch(() => {})}
          >
            Повторить сохранение
          </Button>{/if}
      </div>
      {#if showActions}<section
          aria-label="Проверка сценария"
          class="scenario-test-panel"
        >
          <label class={ui.label}>
            Тестовый заказ<select class={ui.input} bind:value={sample}>
              {#each samples as s}<option value={s.snapshot_ref}>
                  {s.order_ref}
                </option>{/each}
            </select>
          </label>
          {#if agent}<label class={ui.label}>
              Тестовый запрос<input
                class={ui.input}
                bind:value={testText}
                placeholder="Проверить заказ"
              />
            </label>{/if}
          <div class={ui.actions}>
            <Button
              class={ui.btn}
              disabled={busy || !sample}
              onclick={() => act("preview")}
            >
              <CirclePlay />Проверить черновик
            </Button>
          </div>
        </section>{/if}
    </div>
    <div
      class={cx(
        "workflow-body relative grid min-h-0 min-w-0 gap-2",
        inspector && "lg:grid-cols-[minmax(0,1fr)_minmax(320px,30%)]",
      )}
    >
      <div
        class="canvas h-full min-w-0 overflow-hidden rounded-2xl border border-line bg-paper"
        bind:this={canvas}
      >
        <SvelteFlow
          bind:nodes
          bind:edges={displayEdges}
          ondelete={({ edges: removed }) => {
            const ids = new Set(removed.map((e) => e.id));
            edges = edges.filter((e) => !ids.has(e.id));
            if (!nodes.some((n) => n.id === selected)) selected = entry;
          }}
          {nodeTypes}
          fitView
          minZoom={0.2}
          onnodeclick={({ node }) => openNode(node.id)}
          isValidConnection={(c) =>
            valid(c.source, c.sourceHandle || "next", c.target)}
          onbeforeconnect={(c) => {
            if (c.source !== c.target && c.target !== entry)
              connect(c.source, c.sourceHandle || "next", c.target);
            return false;
          }}
        >
          <Background /><Controls /><MiniMap
            pannable
            zoomable
            class="max-sm:hidden"
          />{#if canvas}<FitGraph
              container={canvas}
              names={canvasLabels}
              focusId={agent ? selected : null}
              {openNode}
            />{/if}
        </SvelteFlow>
      </div>

      {#if inspector}<aside
          data-node-id={selected}
          use:resetInspector={selected}
          class="workflow-inspector grid min-h-0 overflow-auto content-start gap-4 rounded-2xl border border-line bg-card p-4"
        >
          <div class="flex items-center justify-between gap-2">
            <strong class="min-w-0 break-words">
              {node?.data.name || labels[node?.data.ref] || "Узел"}
            </strong><Button
              class={ui.link}
              onclick={() => (inspector = false)}
            >
              Закрыть свойства
            </Button>
          </div>
          {#if node}
            {#key node.id}
              <div class="grid gap-4" in:fly={{ y: 4, duration: ms(140) }}>
                {#if node.id !== entry}
                  <label class={ui.label}>
                    Тип узла<select
                      class={ui.input}
                      value={changeKind || node.type}
                      onchange={(e) =>
                        (changeKind =
                          e.currentTarget.value === node.type
                            ? ""
                            : e.currentTarget.value)}
                    >
                      {#each Object.keys(choices).filter((kind) => kind !== "start") as kind}<option
                          value={kind}
                        >
                          {kinds[kind]}
                        </option>{/each}
                    </select>
                  </label>
                  {#if changeKind}
                    {@const plan = conversion(node, changeKind)}
                    <div class="grid gap-2 rounded-lg border border-line p-3">
                      <p class="text-sm">
                        Настройки «{kinds[node.type]}» будут заменены
                        настройками «{kinds[changeKind]}».
                      </p>
                      {#each plan.dropped as edge}<small>
                          Убрать переход «{portLabel[edge.sourceHandle]}» → {canvasLabels.get(
                            edge.target,
                          )}
                        </small>{/each}
                      {#each plan.broken as binding}<small>
                          Потребуется новый источник для {canvasLabels.get(
                            binding.other.id,
                          )} · {binding.key}
                        </small>{/each}
                      <div class={ui.actions}>
                        <Button
                          class={ui.btn}
                          onclick={() => applyKind(node, changeKind)}
                        >
                          Применить тип
                        </Button><Button
                          class={ui.link}
                          onclick={() => (changeKind = "")}
                        >
                          Отмена
                        </Button>
                      </div>
                    </div>
                  {/if}
                {/if}
                {#if node.data.kind !== "ai" && choices[node.data.kind].length > 1}
                  <label class={ui.label}>
                    {kinds[node.data.kind]}<select
                      class={ui.input}
                      bind:value={node.data.ref}
                      disabled={node.data.kind === "start"}
                    >
                      {#each choices[node.data.kind] as ref}<option value={ref}>
                          {labels[ref]}
                        </option>{/each}
                    </select>
                  </label>
                {/if}
                {#if agent && ["start", "read"].includes(node.data.kind)}
                  <Button class={ui.btn} onclick={() => add("ai")}>
                    Добавить ИИ-обработку результата
                  </Button>
                {/if}
                {#if agent && node.type === "read"}
                  <ReadEditor
                    data={node.data}
                    {url}
                    {samples}
                    bind:sample
                    bind:requestText={testText}
                  />
                {/if}
                {#if ["warehouse_external", "warehouse_available"].includes(node.data.ref) && node.data.kind === "read"}
                  {@render warehouseSettings()}
                {/if}
                {#if node.data.kind === "ai"}
                  <label class={ui.label}>
                    Модель узла<select
                      class={ui.input}
                      bind:value={node.data.model}
                    >
                      {#each models as m}<option value={m}>{m}</option>{/each}
                    </select>
                  </label>
                  <NodePrompt
                    bind:prompt={node.data.prompt}
                    inputs={node.data.inputs}
                    issue={promptIssue(node.data)}
                  />
                  <label class={ui.label}>
                    Название узла<input
                      class={ui.input}
                      bind:value={node.data.name}
                    />
                  </label>
                  <div class="grid gap-2 border-y border-line py-3">
                    <label class={ui.label}>
                      Заказ для проверки узла<select
                        class={ui.input}
                        bind:value={sample}
                      >
                        {#each samples as example}<option
                            value={example.snapshot_ref}
                          >
                            {example.order_ref}
                          </option>{/each}
                      </select>
                    </label>
                    <label class={ui.label}>
                      Сообщение для проверки<input
                        class={ui.input}
                        bind:value={testText}
                        placeholder="Введите тестовое сообщение"
                      />
                    </label>
                    <div class={ui.actions}>
                      <Button
                        class={ui.primary}
                        disabled={busy || !sample || !!promptIssue(node.data)}
                        onclick={() => act("preview")}
                      >
                        Проверить промпт
                      </Button>
                    </div>
                    {#if preview && signature === verified}
                      {@const step = preview.trace?.find(
                        (s) => s.id === node.id,
                      )}
                      <div
                        class="grid gap-1"
                        aria-label="Результат проверки узла"
                      >
                        <strong class="text-xs">Ответ узла</strong>
                        <p
                          class="max-h-44 overflow-auto whitespace-pre-wrap break-words text-sm"
                        >
                          {step
                            ? step.output.text
                            : "Для этого заказа выбрана другая ветка сценария."}
                        </p>
                      </div>
                    {/if}
                  </div>
                {/if}
                {#if agent && ["ai", "condition", "response"].includes(node.data.kind)}
                  <fieldset class="grid gap-2">
                    <legend class="mb-2 font-medium">Входные данные</legend>
                    {#each Object.entries(node.data.inputs || {}) as [key, value]}
                      <label class={ui.label}>
                        {key}<select
                          aria-label={"Вход " + key}
                          class={ui.input}
                          {value}
                          onchange={(e) => setInput(key, e.currentTarget.value)}
                        >
                          <option value="">Выберите выход узла</option>
                          {#each inputOptions(node.id) as opt}<option
                              value={opt.value}
                            >
                              {opt.label}
                            </option>{/each}
                        </select>
                      </label>
                      {#if node.data.kind === "ai"}<Button
                          class={ui.link}
                          onclick={() => {
                            const inputs = { ...node.data.inputs };
                            delete inputs[key];
                            node.data.inputs = inputs;
                          }}
                        >
                          Удалить вход {key}
                        </Button>{/if}
                    {/each}
                    {#if node.data.kind === "ai"}
                      <label class={ui.label}>
                        Имя нового входа<input
                          class={ui.input}
                          bind:value={inputName}
                          placeholder="order"
                        />
                      </label>
                      <Button
                        class={ui.btn}
                        disabled={!inputName.trim()}
                        onclick={addInput}
                      >
                        Добавить вход
                      </Button>
                    {/if}
                  </fieldset>
                {/if}
                {#if preview?.trace && signature === verified}
                  {@const step = preview.trace.find((s) => s.id === node.id)}
                  {#if step}<details class="grid min-w-0">
                      <summary>Данные тестового запуска</summary>
                      <pre
                        class="max-h-60 overflow-auto whitespace-pre-wrap break-all bg-soft p-2 text-xs">{JSON.stringify(
                          { input: step.inputs, output: step.output },
                          null,
                          2,
                        )}</pre>
                    </details>{/if}
                {/if}

                {#if selected !== entry}<Button
                    class={ui.btn + " justify-self-start text-danger"}
                    onclick={remove}
                  >
                    <Trash2 />Удалить узел
                  </Button>{/if}
              </div>
            {/key}
          {/if}
        </aside>{/if}
    </div>

    <div class="workflow-feedback">
      {#if preview && verified === signature}
        <section
          class="preview flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-card px-3 py-2"
        >
          <div class="min-w-0 flex-1">
            <span class="text-xs text-mute">Проверка завершена</span>
            <strong class="block text-sm">
              {labels[preview.outcome_code] || preview.outcome_code}
            </strong>
            {#if preview.answer}<p
                class="max-h-20 overflow-auto break-words text-sm"
              >
                {preview.answer}
              </p>{/if}
          </div>
          <Button
            class={ui.primary}
            disabled={busy}
            onclick={() => act("publish")}
          >
            <Upload />Опубликовать
          </Button>
        </section>
      {/if}
      {#if message}<p
          class={ui.feedback}
          role="status"
          in:fly={{ y: 4, duration: ms(150) }}
        >
          {message}
        </p>{/if}
      {#if conflict}<Button
          class={ui.btn + " justify-self-start"}
          onclick={load}
        >
          Загрузить сохранённую версию
        </Button>{/if}
    </div>
  </div>
{:else if message}
  <p class={ui.feedback} role="status">{message}</p>
{/if}
