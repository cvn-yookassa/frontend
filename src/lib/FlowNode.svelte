<script>
  import { Bot, Database, GitBranch, Play, MessageSquare } from "lucide-svelte";
  const icons = {
    ai: Bot,
    read: Database,
    condition: GitBranch,
    start: Play,
    response: MessageSquare,
  };
  import { getContext } from "svelte";
  import { Handle, Position } from "@xyflow/svelte";
  import { kinds, labels, ports, portLabel, nodeDetails } from "./flow-labels";
  let { id, data, selected } = $props();
  const positions = {
    left: Position.Left,
    right: Position.Right,
    top: Position.Top,
    bottom: Position.Bottom,
  };
  let info = $derived(nodeDetails(data));
  const getLinks = getContext("workflow-links");
  let links = $derived(getLinks(id));
  let bindings = $derived(
    Object.entries(data.inputs || {}).map(
      ([key, path]) => key + " ← " + (path ? links.describe(path) : "не задан"),
    ),
  );
  let input = $derived(
    bindings.length
      ? bindings.join("; ")
      : data.kind === "start" || data.ref === "request"
        ? "Сообщение пользователя"
        : data.kind === "read"
          ? labels[data.ref] || data.ref
          : data.kind === "ai"
            ? "Без переменных"
            : "Данные заказа",
  );
  let Icon = $derived(icons[data.kind]);
</script>

<div
  class={[
    "relative w-[282px] rounded-lg border bg-card px-3 py-2 text-left text-xs text-ink",
    selected || links.active ? "border-accent" : "border-line",
  ]}
>
  {#if data.kind !== "start"}<Handle
      type="target"
      position={positions[data.receive] || Position.Left}
    />{/if}
  <small class="flex items-center gap-1.5 text-[11px] text-mute">
    <Icon size={14} />{kinds[data.kind]}
  </small><strong class="mt-1 block text-sm">
    {data.name || labels[data.ref] || data.ref}
  </strong>
  <dl
    class="mt-2 grid grid-cols-[3.9rem_minmax(0,1fr)] gap-x-2 gap-y-1 border-t border-line pt-2 text-[12px] leading-4"
  >
    <dt class="text-mute">Вход</dt>
    <dd class="break-words">{input}</dd>
    <dt class="text-mute">Действие</dt>
    <dd class="break-words line-clamp-3" title={info.description}>
      {info.description}
    </dd>
    {#if data.model}<dt class="text-mute">Модель</dt>
      <dd class="break-all font-mono">{data.model}</dd>{/if}
    <dt class="text-mute">Далее</dt>
    <dd>
      {data.kind === "response"
        ? "В диалог"
        : links.outgoing.join("; ") || "Переход не задан"}
    </dd>
    {#if links.readers.length}<dt class="text-mute">Данные</dt>
      <dd class="break-words">{links.readers.join("; ")}</dd>{/if}
  </dl>
  {#if data.agent}
    {#if data.kind !== "response"}<Handle
        type="source"
        id="data-out"
        position={Position.Bottom}
        isConnectable={false}
        style="left:68%;background:var(--accent)"
      />{/if}
    {#if data.inputs}<Handle
        type="target"
        id="data-in"
        position={Position.Top}
        isConnectable={false}
        style="left:68%;background:var(--accent)"
      />{/if}
  {/if}
  {#each ports(data.kind) as port, i}
    <Handle
      type="source"
      id={port}
      position={positions[data.emit] || Position.Right}
      style={(data.emit === "bottom" ? "left:" : "top:") +
        (data.kind === "condition" ? (i ? 77 : 25) : 50) +
        "%"}
    />
  {/each}
</div>
