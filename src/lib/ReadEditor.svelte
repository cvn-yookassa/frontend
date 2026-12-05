<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { ui } from "./ui";
  import { request } from "./api";
  import { readTemplates } from "./read-templates";
  let {
    data,
    url,
    samples,
    sample = $bindable(),
    requestText = $bindable(),
  } = $props();
  let expression = $derived(data.query ?? readTemplates[data.ref]);
  let signature = $derived(
    JSON.stringify([data.ref, expression, sample, requestText]),
  );
  let result = $state(),
    checked = $state(""),
    error = $state(""),
    working = $state(false);
  let showSource = $state(false),
    source = $state(null),
    sourceError = $state("");
  $effect(() => {
    if (!showSource) return;
    const body = {
      ref: data.ref,
      snapshot_ref: sample,
      request_text: requestText,
    };
    let active = true;
    source = null;
    sourceError = "";
    request(url + "/read-preview", body)
      .then((r) => {
        if (active) source = r.input;
      })
      .catch((e) => {
        if (active) sourceError = e.message;
      });
    return () => {
      active = false;
    };
  });
  async function check() {
    const key = signature;
    working = true;
    try {
      result = await request(url + "/read-preview", {
        ref: data.ref,
        query: expression,
        snapshot_ref: sample,
        request_text: requestText,
      });
      error = "";
    } catch (e) {
      error = e.message;
      result = null;
    } finally {
      checked = key;
      working = false;
    }
  }
</script>

<div class="grid min-w-0 gap-3">
  <label class={ui.label}>
    Выражение чтения · JMESPath
    <textarea
      rows="6"
      spellcheck="false"
      aria-label="Выражение чтения"
      class={ui.input + " resize-y py-2 font-mono text-xs leading-5"}
      value={expression}
      oninput={(e) => (data.query = e.currentTarget.value)}></textarea>
  </label>
  <p class={ui.help}>
    {data.ref === "request"
      ? "Верните объект с полем text."
      : "Верните выбранные данные в items и подпись для агента в summary."}
  </p>
  {#if data.query != null && data.query !== readTemplates[data.ref]}<details>
      <summary class="cursor-pointer text-sm">Исходный шаблон</summary>
      <pre
        class="mt-2 whitespace-pre-wrap break-words rounded-lg bg-soft p-2 text-xs">{readTemplates[
          data.ref
        ]}</pre>
      <Button class={ui.link} onclick={() => delete data.query}>
        Вернуть шаблон
      </Button>
    </details>{/if}
  <label class={ui.label}>
    Заказ для проверки чтения<select class={ui.input} bind:value={sample}>
      {#each samples as s}<option value={s.snapshot_ref}>
          {s.order_ref}
        </option>{/each}
    </select>
  </label>
  {#if data.ref === "request"}<label class={ui.label}>
      Тестовое сообщение<input
        class={ui.input}
        bind:value={requestText}
        placeholder="Введите сообщение"
      />
    </label>{/if}
  <details bind:open={showSource}>
    <summary class="cursor-pointer text-sm">Данные источника</summary>
    {#if source}<pre
        class="max-h-48 overflow-auto whitespace-pre-wrap break-all bg-soft p-2 text-xs">{JSON.stringify(
          source,
          null,
          2,
        )}</pre>
    {:else}<small>{sourceError || "Загрузка…"}</small>{/if}
  </details>
  <Button
    class={ui.btn + " justify-self-start"}
    disabled={working || !sample}
    onclick={check}
  >
    Проверить чтение
  </Button>
  {#if checked === signature}
    {#if error}<p role="status" class="text-sm text-danger">{error}</p>
    {:else if result}
      <section aria-label="Результат чтения" class="grid gap-1">
        <strong class="text-sm">Результат чтения</strong>
        <pre
          class="max-h-48 overflow-auto whitespace-pre-wrap break-all bg-soft p-2 text-xs">{JSON.stringify(
            result.output,
            null,
            2,
          )}</pre>
      </section>{/if}
  {/if}
</div>
