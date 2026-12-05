<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs";
  import { fly } from "svelte/transition";
  import { flip } from "svelte/animate";
  import {
    Check,
    LoaderCircle,
    CircleAlert,
    Cpu,
    Package,
    ChevronRight,
    SlidersHorizontal,
    Plug,
    Workflow,
    ScrollText,
    Search,
  } from "lucide-svelte";
  import { ui, badge, cx } from "./ui.js";
  import { request, demo } from "./api";
  import { roles, dateTime } from "./labels";
  import { ms } from "./motion.svelte.js";
  import WorkflowPicker from "./WorkflowPicker.svelte";
  let metaKey = $state(0);
  let workflow = $state(demo ? "operations" : "order_triage");
  import Graph from "./Graph.svelte";
  import { onMount } from "svelte";

  let {
    tenant,
    storeName,
    oninspect,
    tab = $bindable("rules"),
    auditOrder = "",
  } = $props();

  let orderFilter = $derived(auditOrder);
  let msg = $state({}),
    stale = $state(false),
    loaded = $state(false);
  const managedEndpoint = "https://opencode.ai/inference/go/openai/v1";
  let endpoint = $state(demo ? "https://model.example.test/v1" : managedEndpoint),
    model = $state(demo ? "demo-model" : ""),
    credential = $state(""),
    provider = $state(null),
    activeModel = $state(""),
    binding = $state(1);
  let managedKey = $derived(!demo && endpoint.trim().replace(/\/$/, "") === managedEndpoint);
  let skill = $state(null),
    bindingName = $state("");
  let depth = $state(10),
    policy = $state(1);
  let profile = $state(null),
    settings = $state(null),
    minutes = $state(30),
    limit = $state(5000);
  let events = $state([]);
  const tabs = [
    { value: "rules", label: "Правила", icon: SlidersHorizontal },
    { value: "connections", label: "ИИ-провайдеры", icon: Plug },
    { value: "scenario", label: "Сценарий", icon: Workflow },
    { value: "audit", label: "Журнал", icon: ScrollText },
  ];
  let progress = $state({ model: [], stock: [] });

  async function load() {
    try {
      const [p, s, v, f, a] = await Promise.all([
        request("/v1/ai/providers"),
        request("/v1/skills"),
        request("/v1/evidence/policy"),
        request("/v1/profiles"),
        request(
          "/v1/audit?from=2000-01-01T00:00:00Z&to=" +
            encodeURIComponent(new Date().toISOString()),
        ),
      ]);
      binding = p.binding_version;
      provider = p.profiles.at(-1);
      activeModel =
        p.profiles.find(
          (x) =>
            x.provider_id === p.active_revision?.provider_id &&
            x.revision === p.active_revision?.revision,
        )?.model_id || "";
      if (provider) {
        model = provider.model_id;
        endpoint =
          p.endpoints?.find((ep) => ep.endpoint_ref === provider.endpoint_ref)
            ?.base_url || endpoint;
      }
      skill = s[0];
      bindingName =
        skill?.bindings?.warehouse_api?.name ||
        "ORDERRESCUE_" + tenant.toUpperCase() + "_WAREHOUSE_API_KEY";
      depth = v.depth;
      policy = v.version;
      profile = f.profile;
      settings = f.settings;
      limit = (settings?.refund_policy.manager_limit_minor ?? 500000) / 100;
      minutes = settings?.wait_minutes ?? (tenant === "alpha" ? 30 : 120);
      events = a.events;
      stale = false;
      loaded = true;
    } catch (e) {
      msg = { rules: e.message };
    }
  }
  onMount(load);
  const ver = (v) => ({ "If-Match": '"' + v + '"' });
  const fail = (key, e) => {
    stale = e.status === 412;
    msg = {
      [key]: stale
        ? "Настройки изменились в другой вкладке. Ваши значения остались в форме."
        : e.message,
    };
  };

  // A multi-step action shows each step as it runs, like the agent feed.
  async function steps(key, list) {
    msg = {};
    progress[key] = list.map((s) => ({ label: s[0], state: "todo" }));
    for (const [i, [, fn]] of list.entries()) {
      progress[key][i].state = "run";
      try {
        const ok = await fn();
        if (ok === false) {
          progress[key][i].state = "fail";
          return false;
        }
        progress[key][i].state = "done";
      } catch (e) {
        progress[key][i].state = "fail";
        fail(key, e);
        return false;
      }
    }
    return true;
  }

  async function saveRules() {
    msg = {};
    try {
      const c = await request("/v1/connections/check", {
        source_kind: tenant === "alpha" ? "json" : "csv",
        preset: tenant,
        source_ref: "src_" + tenant,
        environment: "test",
      });
      profile = await request(
        "/v1/profiles",
        {
          check_ref: c.check_ref,
          preset: tenant,
          timezone: settings?.timezone || "Europe/Moscow",
          wait_minutes: minutes,
          status_map: settings?.status_map || [],
          refund_policy: {
            manager_limit_minor: Math.round(limit * 100),
            owner_required:
              settings?.refund_policy.owner_required ?? tenant === "beta",
          },
          require_reservation: settings?.require_reservation ?? true,
        },
        { headers: profile ? ver(profile.version) : { "If-None-Match": "*" } },
      );
      msg = { rules: "Правила магазина сохранены" };
    } catch (e) {
      fail("rules", e);
    }
  }

  async function connectModel() {
    let ready = false;
    const ok = await steps("model", [
      [
        "Сохраняем адрес и ключ",
        async () => {
          const ep = await request("/v1/ai/endpoints", {
            display_label: model,
            base_url: endpoint.trim(),
          });
          provider = await request("/v1/ai/providers", {
            display_label: model,
            endpoint_ref: ep.endpoint_ref,
            model_id: model,
            adapter_kind: "openai_chat",
            credential: managedKey ? "env:OPENCODE_GO_API_KEY" : credential,
          });
          credential = "";
        },
      ],
      [
        "Проверяем, что модель отвечает",
        async () => {
          ready =
            (
              await request(
                `/v1/ai/providers/${provider.provider_id}/revisions/${provider.revision}/check`,
                {},
              )
            ).status === "READY";
          return ready;
        },
      ],
      [
        "Делаем модель активной",
        async () => {
          binding = (
            await request(
              "/v1/ai/active-provider",
              {
                provider_id: provider.provider_id,
                revision: provider.revision,
              },
              { method: "PUT", headers: ver(binding) },
            )
          ).binding_version;
          activeModel = provider.model_id;
        },
      ],
    ]);
    msg = {
      model: ok
        ? "Модель активирована"
        : ready === false && !msg.model
          ? "Модель не ответила на проверку"
          : msg.model,
    };
  }

  async function connectStock() {
    let ticket;
    const ok = await steps("stock", [
      [
        "Сохраняем привязку ключа",
        async () => {
          skill = await request(
            "/v1/skills/warehouse/draft",
            {
              package: "warehouse-availability@1.0.0",
              bindings: { warehouse_api: { source: "env", name: bindingName } },
            },
            {
              method: "PUT",
              headers: skill?.draft_revision
                ? ver(skill.draft_revision)
                : { "If-None-Match": "*" },
            },
          );
        },
      ],
      [
        "Проверяем доступ к складу",
        async () => {
          ticket = await request("/v1/skills/warehouse/check", {
            draft_revision: skill.draft_revision,
          });
        },
      ],
      [
        "Включаем инструмент",
        async () => {
          skill = await request(
            "/v1/skills/warehouse/enable",
            {
              draft_revision: skill.draft_revision,
              check_ref: ticket.check_ref,
            },
            { headers: ver(skill.capability_version) },
          );
        },
      ],
    ]);
    if (ok) msg = { stock: "Склад подключён" };
  }

  async function disconnectStock() {
    msg = {};
    try {
      skill = await request(
        "/v1/skills/warehouse/disable",
        {},
        { headers: ver(skill.capability_version) },
      );
      progress.stock = [];
      msg = { stock: "Склад отключён" };
    } catch (e) {
      fail("stock", e);
    }
  }

  let savingDepth = $state(false);
  async function saveDepth(input) {
    const next = input.valueAsNumber;
    if (!Number.isInteger(next) || next < 1 || next > 50) {
      msg = { depth: "Введите целое число от 1 до 50." };
      input.value = String(depth);
      return;
    }
    if (next === depth) return;
    savingDepth = true;
    try {
      const saved = await request(
        "/v1/evidence/policy",
        { depth: next },
        { method: "PUT", headers: ver(policy) },
      );
      policy = saved.version;
      depth = next;
      msg = { ...msg, depth: "" };
    } catch (e) {
      input.value = String(depth);
      fail("depth", e);
    } finally {
      savingDepth = false;
    }
  }
  const eventNames = {
    SUCCEEDED: "Операция выполнена",
    APPROVED: "Операция подтверждена",
    REJECTED: "Операция отклонена",
  };
  let shown = $derived(
    [...events]
      .reverse()
      .filter(
        (e) =>
          !orderFilter.trim() ||
          e.case_id?.toLowerCase().includes(orderFilter.trim().toLowerCase()),
      ),
  );
  let rulesValid = $derived(
    Number.isInteger(minutes) &&
      minutes >= 0 &&
      Number.isFinite(limit) &&
      limit >= 0,
  );
</script>

{#snippet feedback(key)}
  {#if msg[key]}<p
      class={ui.feedback}
      role="status"
      in:fly={{ y: 4, duration: ms(150) }}
    >
      {msg[key]}
    </p>{/if}
{/snippet}

{#snippet stepList(key)}
  {#if progress[key].length}
    <ol class="grid gap-2 text-[13px]" aria-label="Ход подключения">
      {#each progress[key] as s, i (s.label)}
        <li
          class={cx(
            "flex items-center gap-2 [&_svg]:size-3.5 [&_svg]:shrink-0",
            s.state === "done" && "text-ink [&_svg]:text-ok",
            s.state === "run" && "text-accent",
            s.state === "fail" && "text-danger",
            s.state === "todo" && "text-mute",
          )}
          in:fly={{ y: 4, duration: ms(140), delay: ms(i * 40) }}
        >
          {#if s.state === "run"}<LoaderCircle class="animate-spin" />
          {:else if s.state === "done"}<Check />
          {:else if s.state === "fail"}<CircleAlert />
          {:else}<i
              class="size-3.5 shrink-0 rounded-full border-[1.5px] border-line"
            ></i>{/if}
          {s.label}
        </li>
      {/each}
    </ol>
  {/if}
{/snippet}

{#snippet section(title, text)}
  <header class="grid gap-1">
    <h2 class="text-lg font-semibold tracking-tight">{title}</h2>
    <p class={ui.hint}>{text}</p>
  </header>
{/snippet}

{#snippet cardHead(Icon, title, sub, status, tone)}
  <header class="flex items-center gap-3">
    <span
      class="grid size-9 shrink-0 place-items-center rounded-lg bg-soft text-mute [&_svg]:size-[18px]"
    >
      <Icon />
    </span>
    <div class="grid min-w-0 flex-1">
      <h3 class="text-[15px] font-semibold">{title}</h3>
      <small class="text-xs text-mute [overflow-wrap:anywhere]">{sub}</small>
    </div>
    {#if status}<span class={badge(tone)}>{status}</span>{/if}
  </header>
{/snippet}

{#snippet warehouseSettings()}
  <article class={ui.card}>
    {@render cardHead(
      Package,
      "Внешний склад",
      "warehouse-availability@1.0.0",
      skill?.active_revision ? "Подключён" : "Отключён",
      skill?.active_revision ? "ok" : "",
    )}
    <label class={ui.label}>
      Имя переменной с ключом склада<input
        class={ui.input + " font-mono"}
        bind:value={bindingName}
      />
      <small class={ui.help}>
        Сам ключ хранится на сервере, здесь только ссылка на него.
      </small>
    </label>
    {@render stepList("stock")}
    <div class={ui.actions}>
      {#if skill?.active_revision}
        <Button class={ui.btn} onclick={disconnectStock}>
          Отключить склад
        </Button>
      {:else}
        <Button
          class={ui.primary}
          disabled={!/^[A-Z_][A-Z0-9_]*$/.test(bindingName)}
          onclick={connectStock}
        >
          Проверить и подключить склад
        </Button>
      {/if}
    </div>
    {@render feedback("stock")}
  </article>
{/snippet}
<section
  class:scenario-section={tab === "scenario"}
  class="grid min-w-0 gap-1"
  aria-labelledby="settings-title"
>
  <header class="flex min-w-0 flex-wrap items-baseline gap-x-3">
    <h1 id="settings-title" class="text-xl font-semibold tracking-tight">
      Настройки магазина
    </h1>
    <small class="text-sm text-mute">{storeName}</small>
  </header>
  <Tabs
    bind:value={tab}
    orientation="horizontal"
    class={tab === "scenario"
      ? "scenario-tabs grid min-w-0 gap-2"
      : "grid min-w-0 gap-4"}
  >
    <TabsList
      aria-label="Разделы настроек"
      class="flex min-w-0 gap-1 overflow-x-auto border-b border-line"
    >
      {#each tabs as t}
        {@const Icon = t.icon}
        <TabsTab
          value={t.value}
          class="flex min-h-10 shrink-0 items-center gap-3 whitespace-nowrap border-b-2 border-transparent px-3 text-sm text-mute transition-colors hover:text-ink aria-selected:border-ink aria-selected:text-ink lg:rounded-lg lg:border-b-0 lg:aria-selected:bg-soft lg:aria-selected:font-medium [&_svg]:size-4"
        >
          <Icon />{t.label}
        </TabsTab>
      {/each}
    </TabsList>

    <TabsPanel value="rules" class="grid max-w-2xl content-start gap-6">
      {@render section(
        "Правила",
        "Применяются к следующим разборам. Уже подготовленные операции перепроверяются.",
      )}
      <article class={ui.card}>
        <label class={ui.label}>
          Порог ожидания оплаты, мин<input
            class={ui.input}
            type="number"
            min="0"
            disabled={!loaded}
            bind:value={minutes}
          />
          <small class={ui.help}>
            Заказ без оплаты дольше этого срока попадёт в разбор.
          </small>
        </label>
        {#if tenant === "beta"}
          <p class="rounded-lg bg-soft px-4 py-3 text-[13px]">
            Возвраты в этом магазине подтверждает владелец.
          </p>
        {:else}
          <label class={ui.label}>
            Лимит возврата менеджера, ₽<input
              class={ui.input}
              type="number"
              step="0.01"
              min="0"
              disabled={!loaded}
              bind:value={limit}
            />
            <small class={ui.help}>
              Возврат больше лимита подтверждает владелец.
            </small>
          </label>
        {/if}
        <div class={ui.actions}>
          <Button
            class={ui.primary}
            disabled={!rulesValid || !loaded}
            onclick={saveRules}
          >
            Сохранить правила магазина
          </Button>
        </div>
        <details class="border-t border-line pt-3">
          <summary class="cursor-pointer text-[13px] text-mute">
            Дополнительно
          </summary>
          <label
            class="mt-2 flex items-center justify-between gap-3 text-[13px]"
          >
            Событий истории в разборе<input
              class={ui.input + " max-w-20"}
              type="number"
              min="1"
              max="50"
              step="1"
              disabled={!loaded || savingDepth}
              value={depth}
              onchange={(e) => saveDepth(e.currentTarget)}
            />
          </label>
          {@render feedback("depth")}
        </details>
        {@render feedback("rules")}
      </article>
    </TabsPanel>

    <TabsPanel value="connections" class="grid max-w-2xl content-start gap-6">
      {@render section(
        "ИИ-провайдеры",
        "Подключённую модель можно выбрать в настройках ИИ-узла.",
      )}
      <article class={ui.card}>
        {@render cardHead(
          Cpu,
          "ИИ-модель",
          "Активная · " + (activeModel || "не выбрана"),
          activeModel ? "Подключена" : "Не подключена",
          activeModel ? "ok" : "",
        )}
        <div class="grid gap-4 sm:grid-cols-2">
          <label class={ui.label + " sm:col-span-2"}>
            Адрес сервиса<input class={ui.input} bind:value={endpoint} />
          </label>
          <label class={ui.label}>
            Модель<input class={ui.input} bind:value={model} />
          </label>
          {#if managedKey}
            <p class={ui.help}>Ключ OpenCode Go берётся из настроек сервера.</p>
          {:else}
          <label class={ui.label}>
            Ключ<input
              class={ui.input}
              type="password"
              autocomplete="off"
              bind:value={credential}
              placeholder={demo ? "Тестовое значение" : "API key"}
            />
          </label>
          {/if}
        </div>
        {@render stepList("model")}
        <div class={ui.actions}>
          <Button
            class={ui.primary}
            disabled={!model.trim() || (!managedKey && !credential.trim()) || !endpoint.trim()}
            onclick={connectModel}
          >
            Проверить и подключить модель
          </Button>
        </div>
        {@render feedback("model")}
      </article>
    </TabsPanel>

    <TabsPanel value="scenario" class="scenario-panel grid min-w-0 gap-2">
      {#snippet workflowChoice()}
        {#if demo}<WorkflowPicker
            bind:value={workflow}
            onmetadata={() => metaKey++}
          />{/if}
      {/snippet}
      {#key workflow + ":" + metaKey}<Graph
          {workflow}
          {warehouseSettings}
          {workflowChoice}
        />{/key}
    </TabsPanel>

    <TabsPanel value="audit" class="grid max-w-2xl content-start gap-6">
      {@render section(
        "Журнал",
        "Кто и когда подтверждал операции. Из журнала операцию можно открыть, но не повторить.",
      )}
      <label class="relative block">
        <span class="sr-only">Найти заказ в журнале</span>
        <Search
          class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute"
        />
        <input
          class={ui.input + " pl-9"}
          aria-label="Найти заказ в журнале"
          placeholder="Номер заказа, например B31"
          bind:value={orderFilter}
        />
      </label>
      <ol class="border-t border-line">
        {#each shown as ev (ev.event_id || ev.occurred_at + ev.event_code)}
          <li
            class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line py-3"
            animate:flip={{ duration: ms(180) }}
            in:fly={{ y: 4, duration: ms(140) }}
          >
            <div class="grid">
              <strong class="font-medium">
                {eventNames[ev.event_code] || ev.event_code}
              </strong>
              <small class="text-xs text-mute">
                {dateTime(ev.occurred_at)} · {roles[ev.actor_role] ||
                  "Система"}{ev.case_id
                  ? " · " + ev.case_id.replace("case_", "").toUpperCase()
                  : ""}
              </small>
            </div>
            {#if ev.intent_id || ev.case_id}
              <Button class={ui.ghost} onclick={() => oninspect(ev)}>
                {ev.intent_id
                  ? "Открыть операцию"
                  : "Открыть заказ"}<ChevronRight />
              </Button>
            {/if}
          </li>
        {:else}<li class={ui.hint + " py-3"}>Записей пока нет.</li>{/each}
      </ol>
    </TabsPanel>
  </Tabs>
  {#if stale}<Button class={ui.btn + " justify-self-start"} onclick={load}>
      Загрузить актуальные настройки
    </Button>{/if}
</section>
