<script>
  import { useSvelteFlow } from "@xyflow/svelte";
  import { onMount } from "svelte";
  let { container, names, focusId, openNode } = $props();
  const { fitView } = useSvelteFlow();
  function center(id) {
    return fitView({
      nodes: [{ id }],
      padding: 0.12,
      minZoom: 0.88,
      maxZoom: 1,
      duration: 0,
    });
  }
  onMount(() => {
    let frame;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        focusId
          ? center(focusId)
          : fitView({ padding: 0.12, maxZoom: 1, minZoom: 0.2 }),
      );
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });
</script>

<label class="nodrag nopan absolute left-2 top-2 z-10">
  <span class="sr-only">Перейти к узлу</span>
  <select
    class="h-8 max-w-48 rounded-md border border-line bg-card px-2 text-xs"
    value=""
    onchange={(e) => {
      const id = e.currentTarget.value;
      if (id) {
        openNode(id);
        center(id);
        e.currentTarget.value = "";
      }
    }}
  >
    <option value="">Перейти к узлу…</option>
    {#each names as [id, name]}<option value={id}>{name}</option>{/each}
  </select>
</label>
