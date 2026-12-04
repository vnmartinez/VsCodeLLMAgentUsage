# OpenCode Go no painel — design (curto)

Data: 2026-12-04 · Base: v0.2.3 (c484a80) · Alvo: v0.3.0

## Intenção
Mostrar o OpenCode Go como os outros agentes: % usado e horário de reset de cada janela, na bandeja e no VSCode.

## Não-metas
- Linha para o OpenCode sem Go (não foi encontrada cota para ele).
- Tokens ou custo; saldo pré-pago.
- Chave digitada, variável de ambiente, `auth.json`, cookie do navegador, OpenCode v1.
- Renovar ou gravar credenciais.

## Abordagens
- **A. Chave criada pelo usuário em arquivo:** método documentado e estável, mas exige passo manual.
- **B. Login do console do OpenCode (escolhida):** sem configuração, é o que o Orca faz; depende do layout interno do banco do OpenCode.

## Fonte (verificada em 2026-12-04 nesta máquina)
- Banco `~/.local/share/opencode/opencode.db`, aberto **somente leitura**: tabela `credential`, `integration_id='opencode'`, `active=1`. `value` é JSON com `type='oauth'`, `access`, `expires` (ms), `metadata.orgID`.
- `GET https://opencode.ai/inference/go/v1/usage` com `Authorization: Bearer <access>` e `x-opencode-org-id: <orgID>` → HTTP 200:
  `{"usage":{"rolling":{"status":"rate-limited","percent":100,"resetsAt":"…"},"weekly":{…},"monthly":{…}}}`
- `rolling` = 5h. O token vai só para `opencode.ai`, sem seguir redirecionamento. E-mail e demais metadados não são guardados nem registrados em log.

## Decisões aprovadas
- Uma linha nova, "OpenCode Go", com 5h, semanal e **mensal**.
- O mensal conta no ícone da bandeja e nas cores de alerta.
- Status bar: `GO 100/40/20`.
- Sem login ou sem assinatura Go: a linha some.
- Token vencido ou recusado: mantém os últimos valores e pede para abrir o OpenCode.

## Decisões minhas (revisar)
1. Id `opencodeGo`; nova janela `monthly` (rótulo "Mensal"), aceita também pelo cache.
2. Consulta a cada 5 min, como o Claude, sem configuração nova; timeout de 5 s.
3. Sem banco ou sem credencial ativa, e HTTP 403 (`EntitlementError`) → `not_installed`. HTTP 401 ou `expires` vencido → `StaleError`. 429 → backoff atual. Resposta fora do formato → `SourceFormatError`. `monthly` ausente é tolerado.
4. Leitura com `node:sqlite` (sem dependência nova). A extensão passa a exigir **VSCode ≥ 1.101**, versão cujo Node traz o módulo.
5. Tooltip da bandeja (limite de 127 caracteres): a linha usa o nome curto `Go: 100% 5h · 40% sem · 20% mês`.
6. O popup precisa exibir as quatro linhas sem cortar (altura ou rolagem).
7. Versão 0.3.0, README e descrições atualizados. Publicar release no GitHub fica fora.

## A cargo de quem implementar
Estrutura do provider (`providers/opencode-go/`, parse puro + I/O, como os demais), testes com fixture sem dados reais e smoke com o login real.
