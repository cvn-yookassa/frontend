<script>
  import { Bot, Database, GitBranch, Play, MessageSquare } from "lucide-svelte";
  const icons = {
    ai: Bot,
    read: Database,
    condition: GitBranch,
    start: Play,
    response: MessageSquare,
  };
  import { Handle, Position } from "@xyflow/svelte";
  import { kinds, labels, ports, portLabel, nodeDetails } from "./flow-labels";
  let { data, selected } = $props();
  const positions = {
    left: Position.Left,
    right: Position.Right,
    top: Position.Top,
    bottom: Position.Bottom,
  };
  let info = $derived(nodeDetails(data));
  let Icon = $derived(icons[data.kind]);
</script>

<div
  class={[
    "relative w-[205px] rounded-lg border bg-card px-3 py-2 text-left text-xs text-ink in-[.in-path]:border-accent in-[.in-path]:bg-accent-soft",
    selected ? "border-accent" : "border-line",
    data.kind === "condition" && "pr-8",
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
  {#if data.agent}
    <p
      class="mt-1 line-clamp-2 text-xs leading-4 text-mute"
      title={info.description}
    >
      {info.description}
    </p>
    <div
      class="mt-2 border-t border-line pt-1 font-mono text-[10px] leading-4 text-mute"
    >
      Выход · {info.output}
    </div>
  {/if}
  {#if data.model}<small class="block truncate font-mono text-mute">
      {data.model}
    </small>{/if}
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
  {#if data.kind === "condition" && data.emit !== "bottom"}<span
      class="absolute right-1.5 top-1/4 -translate-y-1/2 font-mono text-[10px] text-mute"
    >
      {portLabel.yes}
    </span><span
      class="absolute right-1.5 top-3/4 -translate-y-1/2 font-mono text-[10px] text-mute"
    >
      {portLabel.no}
    </span>{/if}
</div>
