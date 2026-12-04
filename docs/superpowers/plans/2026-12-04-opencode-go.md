# OpenCode Go Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar o OpenCode Go (5h, semanal, mensal) na bandeja e no VSCode.

**Architecture:** Um provider novo no `core` lê o login do console no banco do OpenCode (somente leitura) e consulta o endpoint de uso. Os frontends ganham a linha pela lista `AGENTS`.

**Tech Stack:** TypeScript, `node:sqlite`, `fetch`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-opencode-go-design.md`

## Global Constraints
- Sem dependência nova. VSCode `^1.101.0`. Versão `0.3.0`.
- Banco aberto somente leitura; nunca renovar nem gravar credencial.
- Token só para `https://opencode.ai/inference/go/v1/usage`, com `redirect: 'error'`.
- Token, e-mail e metadados nunca em log, nota, mensagem de erro, cache ou fixture.
- Textos ao usuário em português.
- Verificação de cada tarefa: `npm test` e `npm run typecheck` na raiz, ambos sem falha.

## Review Focus
- Banco ocupado ou ilegível: manter últimos valores, não sumir com a linha.
- `value` corrompido: o erro não pode ecoar o conteúdo (contém token).
- Login sem `orgID`: requisitar sem o header.
- `percent` fora de 0–100: limitar.
- Assinatura cancelada (403) com valores no cache: a linha some e não volta no próximo início.

---

### Task 1: Agente e janela mensal no núcleo e nos frontends

**Files:**
- Modify: `packages/core/src/{types,format,cache,collector,errors}.ts`
- Modify: `packages/tray/src/{tooltip.ts,popup.ts,main.ts}`
- Test: `packages/core/test/{format,cache,collector}.test.ts`, `packages/tray/test/tooltip.test.ts`

**Interfaces (Produces):**
- `AgentId` inclui `'opencodeGo'` (último de `AGENTS`); `AGENT_LABEL.opencodeGo = 'OpenCode Go'`.
- `LimitWindow` inclui `'monthly'`.
- `class NotInstalledError extends Error` em `errors.ts` (`constructor()`).
- `DEFAULT_INTERVALS_MS.opencodeGo = 300_000`, `DEFAULT_TIMEOUTS_MS.opencodeGo = 5_000`.

- [ ] **Step 1: Testes que falham**

```ts
// format.test.ts
const go: AgentSnapshot = { agent: 'opencodeGo', status: 'live', fetchedAt: NOW, limits: [
  { agent: 'opencodeGo', window: '5h', usedPct: 10, resetsAt: null },
  { agent: 'opencodeGo', window: 'weekly', usedPct: 40, resetsAt: null },
  { agent: 'opencodeGo', window: 'monthly', usedPct: 97, resetsAt: null },
] };
it('mostra o mensal do Go', () => {
  expect(statusBarText([go])).toBe('$(pulse) CC --  CX --  AG --  GO 10/40/97');
  expect(worstPct([go])).toBe(97);
  expect(buildViewModel([go], NOW)[3].limits[2].label).toBe('Mensal');
});

// cache.test.ts
it('preserva a janela mensal', () => {
  const s: AgentSnapshot = { agent: 'opencodeGo', status: 'live', fetchedAt: new Date('2026-12-04T12:00:00Z'),
    limits: [{ agent: 'opencodeGo', window: 'monthly', usedPct: 20, resetsAt: null }] };
  expect(deserialize(serialize([s]))).toEqual([s]);
});

// collector.test.ts (usa os helpers fake/snap/byAgent do arquivo)
it('NotInstalledError remove o agente e o cache dele', async () => {
  const save = vi.fn(async () => {});
  const c = new Collector({ providers: [fake('opencodeGo', snap('opencodeGo', 30), new NotInstalledError())],
    now: () => NOW, cache: { load: async () => [], save } });
  await c.refreshNow();
  await c.refreshNow();
  expect(byAgent(c, 'opencodeGo')).toMatchObject({ status: 'not_installed', limits: [] });
  expect(save).toHaveBeenLastCalledWith([]);
});

// tooltip.test.ts
it('cabe em 127 caracteres com os quatro agentes no pior caso', () => {
  const full = AGENTS.map((agent): AgentSnapshot => ({ agent, status: 'live', fetchedAt: NOW,
    limits: (['5h', 'weekly', 'monthly'] as const)
      .filter((w) => w !== 'monthly' || agent === 'opencodeGo')
      .map((window) => ({ agent, window, usedPct: 100, resetsAt: null })) }));
  const text = trayTooltip(full);
  expect(text.endsWith('Go: 100% 5h · 100% sem · 100% mês')).toBe(true);
  expect(text.length).toBeLessThanOrEqual(127);
});
```

Atualizar as expectativas existentes que mudam com o quarto agente: `statusBarText` ganha `GO --` quando não há snapshot; a lista de `buildViewModel` ganha `'opencodeGo'`; o tooltip ganha `\nGo: indisponível`; casos "tudo não instalado" incluem `opencodeGo`.

- [ ] **Step 2:** `npm test` → falham os testes novos.
- [ ] **Step 3: Implementar**
  - `format.ts`: `SHORT.opencodeGo = 'GO'`, `WINDOW_LABEL.monthly = 'Mensal'`; `statusBarText` acrescenta `/mensal` só quando o snapshot tem limite `monthly`.
  - `cache.ts`: `'monthly'` em `VALID_WINDOWS`.
  - `collector.ts`: no `catch`, `NotInstalledError` → apaga `lastGood` do agente e grava snapshot `not_installed` (mesmo formato do ramo `!isInst`).
  - `tooltip.ts`: para `opencodeGo` o nome é `Go`; acrescenta ` · N% mês` quando há valor mensal.
  - `popup.ts`: mensagem vazia cita também OpenCode Go.
  - `main.ts`: `POPUP_HEIGHT = 640` (o corpo já rola se passar).
- [ ] **Step 4:** `npm test && npm run typecheck` → tudo passa.
- [ ] **Step 5:** Commit `feat: agente OpenCode Go e janela mensal`.

### Task 2: Provider do OpenCode Go

**Files:**
- Create: `packages/core/src/providers/opencode-go/{parse,login,provider}.ts`
- Create: `packages/core/test/opencode-go.test.ts`
- Modify: `packages/core/src/defaults.ts`

**Interfaces:**
- Consumes: Task 1; `StaleError`, `SourceFormatError`, `HttpStatusError`, `NotInstalledError`.
- `parse.ts`: `interface GoLogin { access: string; expiresAt: Date; orgId?: string }`; `parseLogin(value: string): GoLogin`; `parseGoUsage(json: unknown, fetchedAt: Date): AgentSnapshot`.
- `login.ts`: `readLoginValue(dbPath: string): Promise<string | null>` (`null` = arquivo inexistente ou sem linha ativa; demais falhas lançam).
- `provider.ts`: `OPENCODE_GO_USAGE_URL`; `class OpenCodeGoProvider implements Provider` com `new OpenCodeGoProvider({ readLogin: () => Promise<string | null>, fetch: typeof fetch, now: () => Date })`. Sem `isInstalled`.

- [ ] **Step 1: Testes que falham**

```ts
const NOW = new Date('2026-12-04T15:00:00Z');
const login = (over: object = {}) => JSON.stringify({ type: 'oauth', access: 'tok-secreto',
  expires: NOW.getTime() + 60_000, metadata: { orgID: 'org_x' }, ...over });
const meter = (percent: number) => ({ status: 'ok', percent, resetsAt: '2026-12-04T19:00:00.000Z' });
const body = { usage: { rolling: meter(100), weekly: meter(40), monthly: meter(20) } };
const make = (value: string | null, res = new Response(JSON.stringify(body))) => {
  const fetch = vi.fn(async () => res);
  return { fetch, p: new OpenCodeGoProvider({ readLogin: async () => value, fetch, now: () => NOW }) };
};
```

Casos (um `it` cada):
- `consulta o uso e mapeia as três janelas`: `limits.map(l => [l.window, l.usedPct])` = `[['5h',100],['weekly',40],['monthly',20]]`; `status 'live'`; `fetch` chamado com `OPENCODE_GO_USAGE_URL`, `redirect: 'error'`, headers `Authorization: 'Bearer tok-secreto'` e `'x-opencode-org-id': 'org_x'`.
- `sem orgID não envia o header`: `login({ metadata: {} })`.
- `monthly ausente é tolerado`: 2 limites.
- `limita percent`: `meter(140)` → 100; `meter(-1)` → 0.
- `sem login`: `make(null)` rejeita `NotInstalledError`, `fetch` não chamado.
- `HTTP 403`: `NotInstalledError`.
- `HTTP 401` e `expires` vencido (este sem chamar `fetch`): `StaleError` com mensagem `login do OpenCode expirado, abra o OpenCode`.
- `HTTP 429` e `500`: `HttpStatusError` com o mesmo status.
- `banco ilegível`: `readLogin` que lança → `StaleError` `não foi possível ler o login do OpenCode`.
- `value corrompido não vaza`: `make('{"access":"tok-secreto"')` rejeita `SourceFormatError` cuja `message` não contém `tok-secreto`.
- `resposta fora do formato`: corpo `{}` e corpo não JSON → `SourceFormatError`.
- `readLoginValue`: com banco temporário criado por `DatabaseSync` (tabela `credential(integration_id text, value text, active integer)`), devolve o `value` da linha `integration_id='opencode' AND active=1`; `null` sem linha ativa; `null` para caminho inexistente (sem criar o arquivo).

- [ ] **Step 2:** `npx vitest run packages/core/test/opencode-go.test.ts` → FAIL (módulos não existem).
- [ ] **Step 3: Implementar**
  - `parseLogin`: exige `type === 'oauth'`, `access` string, `expires` número (ms); `orgId` = `metadata.orgID` se string.
  - `parseGoUsage`: `usage.rolling` → `'5h'`, `weekly`, `monthly` (opcional); cada um exige `percent` numérico finito e `resetsAt` string de data válida; clamp 0–100.
  - `login.ts`: `existsSync` antes; `await import('node:sqlite')`; `new DatabaseSync(dbPath, { readOnly: true })`; fechar em `finally`.
  - `defaults.ts`: registrar com `path.join(home, '.local', 'share', 'opencode', 'opencode.db')`.
- [ ] **Step 4:** `npm test && npm run typecheck` → tudo passa.
- [ ] **Step 5: Smoke com dados reais:** `npx tsx packages/core/scripts/smoke.ts` (ou o comando da Task 6 do plano de 2026-09-21) → bloco `OpenCode Go` com 3 limites.
- [ ] **Step 6:** Commit `feat: provider do OpenCode Go via login do console`.

### Task 3: Versão, VSCode mínimo e documentação

**Files:**
- Modify: `packages/{core,tray,vscode}/package.json`, `package-lock.json`, `README.md`, `packages/vscode/README.md`

- [ ] **Step 1:** `version` `0.3.0` nos três pacotes; `engines.vscode` `^1.101.0`; descrições de tray e vscode citam OpenCode Go e a janela mensal; `npm install --package-lock-only`.
- [ ] **Step 2:** READMEs: citar OpenCode Go (fonte: login do console do OpenCode v2, somente leitura) e VSCode ≥ 1.101. Os links de download continuam em `0.2.3` (não há release 0.3.0).
- [ ] **Step 3:** `npm test && npm run typecheck && npm run package -w packages/vscode && npm run build -w packages/tray` → exit 0.
- [ ] **Step 4: Verificação nos hosts reais:** `code --install-extension packages/vscode/agent-usage-0.3.0.vsix --force` (recarregar a janela) → status bar com `GO …`; `npm start -w packages/tray` (fechar antes o tray instalado) → popup com a linha "OpenCode Go" e três barras, sem corte. É aqui que `node:sqlite` se prova no VSCode e no Electron.
- [ ] **Step 5:** Commit `chore: versão 0.3.0 (OpenCode Go)`.
