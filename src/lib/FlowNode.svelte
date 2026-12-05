<script>
  import { Handle, Position } from "@xyflow/svelte";
  import { kinds, labels, ports, portLabel } from "./flow-labels";
  let { data, selected } = $props();
</script>

<div class="node-face" class:selected class:branch={data.kind === "condition"}>
  {#if data.kind !== "start"}<Handle
      type="target"
      position={Position.Left}
    />{/if}
  <small>{kinds[data.kind]}</small><strong>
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
  {#if data.kind === "condition"}<span class="port-name yes">
      {portLabel.yes}
    </span><span class="port-name no">{portLabel.no}</span>{/if}
</div>

<style>
  .node-face {
    position: relative;
    width: 138px;
    background: var(--card);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px 12px;
    text-align: left;
  }
  .selected {
    border-color: var(--accent);
  }
  small,
  .ports {
    display: block;
    font-size: 10px;
    color: var(--mute);
  }
  strong {
    font-size: 12px;
  }
  .branch {
    padding-right: 32px;
  }
  .port-name {
    position: absolute;
    right: 6px;
    font:
      10px/1 Obel,
      monospace;
    color: var(--mute);
    transform: translateY(-50%);
  }
  .yes {
    top: 25%;
  }
  .no {
    top: 77%;
  }
</style>
