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
  const isActive = getContext("workflow-active");
  let bindings = $derived(Object.keys(data.inputs || {}));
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
    data.kind === "condition" &&
      data.emit !== "bottom" &&
      (data.emit === "left" ? "pl-8" : "pr-8"),
    selected || isActive(id) ? "border-accent" : "border-line",
  ]}
>
  {#if data.kind !== "start"}<Handle
      class="workflow-port"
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
    {#if info.output}<dt class="text-mute">Выход</dt>
      <dd class="font-mono">{info.output}</dd>{/if}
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
      class="workflow-port"
      type="source"
      title={port === "next" ? "Соединить со следующим узлом" : portLabel[port]}
      id={port}
      position={positions[data.emit] || Position.Right}
      style={(data.emit === "bottom" ? "left:" : "top:") +
        (data.kind === "condition" ? (i ? 77 : 25) : 50) +
        "%"}
    />
    {#if data.kind === "condition"}
      <small
        class="pointer-events-none absolute rounded bg-card px-0.5 text-[10px] text-mute"
        style={data.emit === "bottom"
          ? "bottom:3px;left:" + (i ? 77 : 25) + "%;transform:translateX(-50%)"
          : (data.emit === "left" ? "left:4px;" : "right:4px;") +
            "top:" +
            (i ? 77 : 25) +
            "%;transform:translateY(-50%)"}
      >
        {portLabel[port]}
      </small>
    {/if}
  {/each}
</div>

<style>
  :global(.svelte-flow__handle.workflow-port) {
    width: 10px;
    height: 10px;
    cursor: crosshair;
  }
</style>
