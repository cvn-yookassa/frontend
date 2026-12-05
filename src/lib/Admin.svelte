<script>
  import { request, demo } from "./api";
  import Graph from "./Graph.svelte";
  import { onMount } from "svelte";
  let { tenant } = $props();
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
    limit = $state(500000),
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
      skill = s[0];
      depth = v.depth;
      policy = v.version;
      profile = f.profile;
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
            timezone: "Europe/Moscow",
            wait_minutes: minutes,
            status_map: [],
            refund_policy: {
              manager_limit_minor: limit,
              owner_required: tenant === "beta",
            },
            require_reservation: true,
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
                name:
                  "ORDERRESCUE_" + tenant.toUpperCase() + "_WAREHOUSE_API_KEY",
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
      msg = "Готово";
    } catch (e) {
      msg = e.message;
    }
  }
</script>

<div class="tabs">
  {#each ["Журнал", "Профиль", ...(advanced ? ["Модель", "Склад", "Граф"] : [])] as t}<button
      class:active={tab === t}
      onclick={() => {
        tab = t;
        msg = "";
      }}
    >
      {t}
    </button>{/each}
  <button
    aria-expanded={advanced}
    onclick={() => {
      advanced = !advanced;
      if (!advanced && !["Журнал", "Профиль"].includes(tab)) tab = "Журнал";
    }}
  >
    {advanced ? "Скрыть интеграции" : "Настроить интеграции"}
  </button>
</div>
{#if tab === "Профиль"}<h3>Профиль магазина</h3>
  <label>
    Порог ожидания, мин<input type="number" min="0" bind:value={minutes} />
  </label><label>
    Лимит менеджера, коп.<input type="number" min="0" bind:value={limit} />
  </label><button onclick={() => act("profile")}>Проверить и сохранить</button>
{:else if tab === "Модель"}<h3>ИИ-провайдер</h3>
  <label>Адрес сервиса<input bind:value={endpoint} /></label><label>
    Модель<input bind:value={model} />
  </label><label>
    Ключ<input
      type="password"
      autocomplete="off"
      bind:value={credential}
      placeholder={demo ? "Тестовое значение" : "API key"}
    />
  </label><button onclick={() => act("provider")}>
    Сохранить черновик
  </button><button disabled={!provider} onclick={() => act("check")}>
    Проверить
  </button><button disabled={!checked} onclick={() => act("activate")}>
    Активировать
  </button>
{:else if tab === "Склад"}<h3>Внешний склад</h3>
  <code>warehouse-availability@1.0.0</code>
  <p>{skill?.active_revision ? "Подключён" : "Отключён"}</p>
  <button onclick={() => act("skill")}>Проверить привязку</button><button
    disabled={!ticket}
    onclick={() => act("enable")}
  >
    Включить
  </button><button
    disabled={!skill?.active_revision}
    onclick={() => act("disable")}
  >
    Отключить
  </button>
{:else if tab === "Граф"}<Graph />
{:else}<h3>Журнал операций</h3>
  <details>
    <summary>Настроить глубину истории</summary><label>
      Глубина истории<input type="number" min="1" max="50" bind:value={depth} />
    </label><button onclick={() => act("policy")}>
      Сохранить глубину истории
    </button>
  </details>
  {#each events as ev}<p>
      {new Date(ev.occurred_at).toLocaleString("ru")} · {{
        SUCCEEDED: "Операция выполнена",
        APPROVED: "Операция подтверждена",
        REJECTED: "Операция отклонена",
      }[ev.event_code] || ev.event_code} · {{
        owner: "Владелец",
        manager: "Менеджер",
        viewer: "Наблюдатель",
      }[ev.actor_role] || "Система"}
    </p>{:else}<p>Записей пока нет.</p>{/each}{/if}
<p aria-live="polite">{msg}</p>
