<script>
  import { Tween } from "svelte/motion";
  import { tween } from "./motion.svelte.js";
  // A number that counts up to its value, so a fresh result reads as new.
  let { value = 0, suffix = "" } = $props();
  const shown = new Tween(0, tween());
  $effect(() => {
    shown.set(value, tween());
  });
</script>

<span class="count" aria-label={value + suffix}>
  <span aria-hidden="true">{Math.round(shown.current)}{suffix}</span>
</span>
