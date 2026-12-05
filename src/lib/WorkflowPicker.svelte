<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { onMount } from "svelte";
  import { request } from "./api";
  import { workflows } from "./agent-workflows";
  import { ui } from "./ui";
  let { value = $bindable(), onmetadata } = $props();
  let choices = $state(workflows),
    dialog = $state(),
    mode = $state(""),
    name = $state(""),
    terms = $state(""),
    error = $state(""),
    busy = $state(false);
  let current = $derived(choices.find((c) => c.id === value));
  onMount(async () => {
    try {
      choices = await request("/v1/response-flows");
    } catch (e) {
      error = e.message;
    }
  });
  function select(e) {
    const id = e.currentTarget.value;
    if (!["$create", "$edit"].includes(id)) {
      value = id;
      return;
    }
    e.currentTarget.value = value;
    mode = id;
    error = "";
    name = id === "$edit" ? current.name : "";
    terms = id === "$edit" ? (current.phrases || []).join(", ") : "";
    dialog.showModal();
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    error = "";
    try {
      const edit = mode === "$edit";
      const result = await request(
        "/v1/response-flows",
        {
          id: edit ? value : undefined,
          name: name.trim(),
          phrases: terms
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        },
        edit
          ? {
              method: "PATCH",
              headers: { "If-Match": '"' + current.metaRevision + '"' },
            }
          : { method: "POST" },
      );
      choices = result.choices;
      dialog.close();
      value = result.id;
      onmetadata?.();
    } catch (e) {
      error =
        e.status === 412
          ? "Название или фразы уже изменены в другой вкладке. Откройте настройки заново."
          : e.message;
    } finally {
      busy = false;
    }
  }
</script>

<label class="workflow-choice flex min-w-0 items-center gap-2 text-sm">
  <span class="max-xl:sr-only">Рабочий процесс</span>
  <select
    aria-label="Рабочий процесс"
    class={ui.input + " min-w-0 truncate"}
    {value}
    onchange={select}
  >
    {#each choices as c}<option value={c.id}>{c.name}</option>{/each}<option
      value="order_triage"
    >
      Правила ответа по заказу
    </option>
    <optgroup label="Воронки">
      <option value="$create">Создать воронку…</option>{#if current}<option
          value="$edit"
        >
          Изменить воронку…
        </option>{/if}
    </optgroup>
  </select>
</label>
<dialog
  bind:this={dialog}
  class="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl border border-line bg-card p-5 text-ink"
  aria-label={mode === "$edit" ? "Изменить воронку" : "Создать воронку"}
>
  <form onsubmit={submit} class="grid gap-4">
    <h2 class={ui.h3}>
      {mode === "$edit" ? "Изменить воронку" : "Создать воронку"}
    </h2>
    <label class={ui.label}>
      Название воронки<input
        class={ui.input}
        maxlength="80"
        required
        bind:value={name}
      />
    </label>
    <label class={ui.label}>
      Фразы запуска<input
        class={ui.input}
        placeholder="Например: проверить доставку"
        bind:value={terms}
        required={mode === "$create" || value.startsWith("custom-")}
      /><small class={ui.help}>
        Через запятую. После публикации совпадение с фразой запустит эту
        воронку.
      </small>
    </label>
    {#if error}<p role="status" class="text-danger">{error}</p>{/if}
    <div class={ui.actions}>
      <Button class={ui.primary} type="submit" disabled={busy || !name.trim()}>
        {mode === "$edit" ? "Сохранить изменения" : "Создать воронку"}
      </Button><Button
        type="button"
        class={ui.btn}
        onclick={() => dialog.close()}
      >
        Отмена
      </Button>
    </div>
  </form>
</dialog>
{#if error && !mode}<small role="status" class="text-danger">
    {error}
  </small>{/if}
