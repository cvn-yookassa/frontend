<script>
  import { Button } from "@ui-sdk/svelte/button";
  import { request, demo } from "./api";
  import Graph from "./Graph.svelte";
  import { onMount } from "svelte";
  let { tenant, oninspect, auditOrder = "" } = $props();
  let orderFilter = $state("");
  onMount(() => {
    orderFilter = auditOrder;
  });
  let stale = $state(false),
    activeModel = $state(""),
    bindingName = $state("");
  let advanced = $state(false);
  let tab = $state("Журнал"),
    msg = $state(""),
    endpoint = $state("https://model.example.test/v1"),
    model = $state("demo-model"),
    credential = $state(""),
    provider = $state(null),
    checked = $state(false),
    binding = $state(1),
    skill = $state(null),
    ticket = $state(null),
    depth = $state(10),
    policy = $state(1),
    profile = $state(null),
    minutes = $state(30),
    settings = $state(null),
    limit = $state(5000),
    events = $state([]);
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
      checked = provider?.status === "READY";
      activeModel =
        p.profiles.find(
          (profile) =>
            profile.provider_id === p.active_revision?.provider_id &&
            profile.revision === p.active_revision?.revision,
        )?.model_id || "";
      if (provider) {
        model = provider.model_id;
        endpoint =
          p.endpoints?.find((ep) => ep.endpoint_ref === provider.endpoint_ref)
            ?.base_url || endpoint;
      }
      stale = false;
      skill = s[0];
      bindingName =
        skill?.bindings?.warehouse_api?.name ||
        "ORDERRESCUE_" + tenant.toUpperCase() + "_WAREHOUSE_API_KEY";
      depth = v.depth;
      policy = v.version;
      profile = f.profile;
      settings = f.settings;
      limit = (settings?.refund_policy.manager_limit_minor ?? 500000) / 100;
      minutes = f.settings?.wait_minutes ?? (tenant === "alpha" ? 30 : 120);
      events = a.events;
    } catch (e) {
      msg = e.message;
    }
  }
  onMount(load);
  const ver = (v) => ({ "If-Match": '"' + v + '"' });
  async function act(a) {
    msg = "";
    try {
      if (a === "profile") {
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
          {
            headers: profile ? ver(profile.version) : { "If-None-Match": "*" },
          },
        );
      }
      if (a === "provider") {
        const ep = await request("/v1/ai/endpoints", {
          display_label: model,
          base_url: endpoint,
        });
        provider = await request("/v1/ai/providers", {
          display_label: model,
          endpoint_ref: ep.endpoint_ref,
          model_id: model,
          adapter_kind: "openai_chat",
          credential,
        });
        credential = "";
        checked = false;
      }
      if (a === "check")
        checked =
          (
            await request(
              "/v1/ai/providers/" +
                provider.provider_id +
                "/revisions/" +
                provider.revision +
                "/check",
              {},
            )
          ).status === "READY";
      if (a === "activate")
        binding = (
          await request(
            "/v1/ai/active-provider",
            { provider_id: provider.provider_id, revision: provider.revision },
            { method: "PUT", headers: ver(binding) },
          )
        ).binding_version;
      if (a === "skill") {
        skill = await request(
          "/v1/skills/warehouse/draft",
          {
            package: "warehouse-availability@1.0.0",
            bindings: {
              warehouse_api: {
                source: "env",
                name: bindingName,
              },
            },
          },
          {
            method: "PUT",
            headers: skill?.draft_revision
              ? ver(skill.draft_revision)
              : { "If-None-Match": "*" },
          },
        );
        ticket = await request("/v1/skills/warehouse/check", {
          draft_revision: skill.draft_revision,
        });
      }
      if (a === "enable" || a === "disable")
        skill = await request(
          "/v1/skills/warehouse/" + a,
          a === "enable"
            ? {
                draft_revision: skill.draft_revision,
                check_ref: ticket.check_ref,
              }
            : {},
          { headers: ver(skill.capability_version) },
        );
      if (a === "policy")
        policy = (
          await request(
            "/v1/evidence/policy",
            { depth },
            { method: "PUT", headers: ver(policy) },
          )
        ).version;
      if (a === "activate") activeModel = provider.model_id;
      msg = {
        profile: "Правила магазина сохранены",
        provider: "Черновик модели сохранён",
        check: checked ? "Модель отвечает" : "Не удалось проверить модель",
        activate: "Модель активирована",
        skill: "Привязка проверена",
        enable: "Склад подключён",
        disable: "Склад отключён",
        policy: "Глубина истории сохранена",
      }[a];
    } catch (e) {
      stale = e.status === 412;
      msg = stale
        ? "Настройки изменились. Введённые значения сохранены в форме."
        : e.message;
    }
  }
</script>

<div class="admin-layout">
  <div class="tabs">
    {#each ["Журнал", "Профиль", ...(advanced ? ["Модель", "Склад", "Граф"] : [])] as t}<Button
        class={tab === t ? "active" : ""}
        aria-pressed={tab === t}
        onclick={() => {
          tab = t;
          msg = "";
        }}
      >
        {t}
      </Button>{/each}
    <Button
      aria-expanded={advanced}
      onclick={() => {
        advanced = !advanced;
        if (!advanced && !["Журнал", "Профиль"].includes(tab)) tab = "Журнал";
      }}
    >
      {advanced ? "Скрыть интеграции" : "Настроить интеграции"}
    </Button>
  </div>
  <section class="ui-stack" aria-label={tab}>
    {#if tab === "Профиль"}<h3>Профиль магазина</h3>
      <label>
        Порог ожидания, мин<input type="number" min="0" bind:value={minutes} />
      </label>{#if tenant === "beta"}<p>
          Возвраты в этом магазине подтверждает владелец.
        </p>{:else}<label>
          Лимит возврата менеджера, ₽<input
            type="number"
            step="0.01"
            min="0"
            bind:value={limit}
          />
        </label>{/if}<Button
        disabled={!(
          Number.isInteger(minutes) &&
          minutes >= 0 &&
          Number.isFinite(limit) &&
          limit >= 0
        )}
        onclick={() => act("profile")}
      >
        Сохранить правила магазина
      </Button>
    {:else if tab === "Модель"}<h3>ИИ-провайдер</h3>
      <p>Активная модель · {activeModel || "не выбрана"}</p>
      <label>Адрес сервиса<input bind:value={endpoint} /></label><label>
        Модель<input bind:value={model} />
      </label><label>
        Ключ<input
          type="password"
          autocomplete="off"
          bind:value={credential}
          placeholder={demo ? "Тестовое значение" : "API key"}
        />
      </label>
      <div class="action-group">
        <Button
          disabled={!model.trim() || !credential.trim() || !endpoint.trim()}
          onclick={() => act("provider")}
        >
          Сохранить черновик
        </Button><Button disabled={!provider} onclick={() => act("check")}>
          Проверить
        </Button><Button disabled={!checked} onclick={() => act("activate")}>
          Активировать
        </Button>
      </div>
    {:else if tab === "Склад"}<h3>Внешний склад</h3>
      <code>warehouse-availability@1.0.0</code>
      <label>
        Имя переменной с ключом склада<input
          bind:value={bindingName}
          onchange={() => (ticket = null)}
        />
      </label>
      <p>{skill?.active_revision ? "Подключён" : "Отключён"}</p>
      <div class="action-group">
        <Button
          disabled={!/^[A-Z_][A-Z0-9_]*$/.test(bindingName)}
          onclick={() => act("skill")}
        >
          Проверить привязку
        </Button><Button disabled={!ticket} onclick={() => act("enable")}>
          Включить
        </Button><Button
          disabled={!skill?.active_revision}
          onclick={() => act("disable")}
        >
          Отключить
        </Button>
      </div>
    {:else if tab === "Граф"}<Graph />
    {:else}<h3>Журнал операций</h3>
      <details>
        <summary>Настроить глубину истории</summary><label>
          Глубина истории<input
            type="number"
            min="1"
            max="50"
            bind:value={depth}
          />
        </label><Button onclick={() => act("policy")}>
          Сохранить глубину истории
        </Button>
      </details>
      <label>
        Найти заказ в журнале<input
          placeholder="Например, B31"
          bind:value={orderFilter}
        />
      </label>
      {#each [...events]
        .reverse()
        .filter((e) => !orderFilter.trim() || e.case_id
              ?.toLowerCase()
              .includes(orderFilter.trim().toLowerCase())) as ev}<div
          class="audit-event"
        >
          <p>
            {new Date(ev.occurred_at).toLocaleString("ru")} · {{
              SUCCEEDED: "Операция выполнена",
              APPROVED: "Операция подтверждена",
              REJECTED: "Операция отклонена",
            }[ev.event_code] || ev.event_code} · {{
              owner: "Владелец",
              manager: "Менеджер",
              viewer: "Наблюдатель",
            }[ev.actor_role] || "Система"}
          </p>
          {#if ev.intent_id || ev.case_id}<Button onclick={() => oninspect(ev)}>
              {ev.intent_id ? "Открыть операцию" : "Открыть заказ"}
            </Button>{/if}
        </div>{:else}<p>Записей пока нет.</p>{/each}{/if}
  </section>
  {#if stale}<Button onclick={load}>Загрузить настройки магазина</Button>{/if}
  {#if msg}<p class="action-feedback" role="status">{msg}</p>{/if}
</div>
