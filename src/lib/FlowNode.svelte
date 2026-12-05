<script>
  import { Handle, Position } from "@xyflow/svelte";
  import { kinds, labels, ports, portLabel } from "./flow-labels";
  let { data, selected } = $props();
</script>

<div
  class={[
    "relative w-[138px] rounded-lg border bg-card px-3 py-2 text-left text-xs text-ink in-[.in-path]:border-accent in-[.in-path]:bg-accent-soft",
    selected ? "border-accent" : "border-line",
    data.kind === "condition" && "pr-8",
  ]}
>
  {#if data.kind !== "start"}<Handle
      type="target"
      position={Position.Left}
    />{/if}
  <small class="block text-[10px] text-mute">{kinds[data.kind]}</small><strong>
    {labels[data.ref] || data.ref}
  </strong>
  {#each ports(data.kind) as port, i}
    <Handle
      type="source"
      id={port}
      position={Position.Right}
      style={"top:" + (data.kind === "condition" ? (i ? 77 : 25) : 50) + "%"}
    />
  {/each}
  {#if data.kind === "condition"}<span
      class="absolute right-1.5 top-1/4 -translate-y-1/2 font-mono text-[10px] text-mute"
    >
      {portLabel.yes}
    </span><span
      class="absolute right-1.5 top-3/4 -translate-y-1/2 font-mono text-[10px] text-mute"
    >
      {portLabel.no}
    </span>{/if}
</div>
