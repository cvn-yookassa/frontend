<script>
  import { useSvelteFlow } from "@xyflow/svelte";
  import { onMount } from "svelte";
  let { container } = $props();
  const { fitView } = useSvelteFlow();
  onMount(() => {
    let frame;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        fitView({ padding: 0.12, duration: 0, maxZoom: 1, minZoom: 0.2 }),
      );
    });
    if (container) observer.observe(container);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });
</script>
