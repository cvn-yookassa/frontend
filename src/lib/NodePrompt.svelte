<script>
  import { tick } from "svelte";
  import { Button } from "@ui-sdk/svelte/button";
  import { ui } from "./ui";
  let { prompt = $bindable(), inputs = {}, issue = "" } = $props();
  let field = $state();
  async function insert(name) {
    const start = field.selectionStart,
      end = field.selectionEnd,
      token = "{{" + name + "}}";
    prompt = prompt.slice(0, start) + token + prompt.slice(end);
    await tick();
    field.focus();
    field.setSelectionRange(start + token.length, start + token.length);
  }
</script>

<div class="grid min-w-0 gap-2">
  <label class={ui.label}>
    Промпт<textarea
      bind:this={field}
      bind:value={prompt}
      rows="7"
      aria-invalid={!!issue}
      aria-describedby={issue ? "node-prompt-error" : undefined}
      placeholder="Как узел должен обработать входные данные?"
      class={ui.input + " resize-y py-2.5 leading-5"}></textarea>
  </label>
  {#if issue}<p
      id="node-prompt-error"
      role="status"
      class="text-xs text-danger"
    >
      {issue}
    </p>{/if}
  {#if Object.keys(inputs).length}<div
      class="flex flex-wrap items-center gap-1.5"
    >
      <span class="mr-1 text-xs text-mute">Вставить вход</span>
      {#each Object.keys(inputs) as key}<Button
          class="rounded-md border border-line px-2 py-1 font-mono text-xs hover:bg-soft"
          aria-label={"Вставить вход " + key}
          onclick={() => insert(key)}
        >
          {key}
        </Button>{/each}
    </div>{/if}
</div>
