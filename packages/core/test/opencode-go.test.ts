import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { HttpStatusError, NotInstalledError, SourceFormatError, StaleError } from '../src/errors';
import { readLoginValue } from '../src/providers/opencode-go/login';
import { OPENCODE_GO_USAGE_URL, OpenCodeGoProvider } from '../src/providers/opencode-go/provider';

const NOW = new Date('2026-12-04T15:00:00Z');
const login = (over: object = {}) =>
  JSON.stringify({ type: 'oauth', access: 'tok-secreto', expires: NOW.getTime() + 60_000, metadata: { orgID: 'org_x' }, ...over });
const meter = (percent: number) => ({ status: 'ok', percent, resetsAt: '2026-12-04T19:00:00.000Z' });
const usage = { rolling: meter(100), weekly: meter(40), monthly: meter(20) };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function make(value: string | null, res: Response = json({ usage })) {
  const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => res);
  return { fetch, p: new OpenCodeGoProvider({ readLogin: async () => value, fetch: fetch as typeof globalThis.fetch, now: () => NOW }) };
}

const pairs = (limits: { window: string; usedPct: number }[]) => limits.map((l) => [l.window, l.usedPct]);

describe('OpenCodeGoProvider', () => {
  it('consulta o uso e mapeia as três janelas', async () => {
    const { p, fetch } = make(login());
    const snap = await p.fetch();
    expect(snap.status).toBe('live');
    expect(pairs(snap.limits)).toEqual([['5h', 100], ['weekly', 40], ['monthly', 20]]);
    expect(snap.limits[0].resetsAt).toEqual(new Date('2026-12-04T19:00:00.000Z'));
    expect(fetch).toHaveBeenCalledWith(OPENCODE_GO_USAGE_URL, expect.objectContaining({ redirect: 'error' }));
    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer tok-secreto', 'x-opencode-org-id': 'org_x' });
  });

  it('sem orgID não envia o header', async () => {
    const { p, fetch } = make(login({ metadata: {} }));
    await p.fetch();
    expect(fetch.mock.calls[0][1]?.headers).not.toHaveProperty('x-opencode-org-id');
  });

  it('monthly ausente é tolerado', async () => {
    const { p } = make(login(), json({ usage: { rolling: meter(1), weekly: meter(2) } }));
    expect((await p.fetch()).limits).toHaveLength(2);
  });

  it('limita percent a 0–100', async () => {
    const { p } = make(login(), json({ usage: { rolling: meter(140), weekly: meter(-1) } }));
    expect(pairs((await p.fetch()).limits)).toEqual([['5h', 100], ['weekly', 0]]);
  });

  it('sem login', async () => {
    const { p, fetch } = make(null);
    await expect(p.fetch()).rejects.toThrow(NotInstalledError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('HTTP 403 é falta de assinatura', async () => {
    await expect(make(login(), json({}, 403)).p.fetch()).rejects.toThrow(NotInstalledError);
  });

  it('HTTP 401 pede para abrir o OpenCode', async () => {
    const result = make(login(), json({}, 401)).p.fetch();
    await expect(result).rejects.toThrow(StaleError);
    await expect(make(login(), json({}, 401)).p.fetch()).rejects.toThrow('login do OpenCode expirado, abra o OpenCode');
  });

  it('token vencido não é enviado', async () => {
    const { p, fetch } = make(login({ expires: NOW.getTime() }));
    await expect(p.fetch()).rejects.toThrow('login do OpenCode expirado, abra o OpenCode');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([429, 500])('HTTP %i', async (status) => {
    const result = make(login(), json({}, status)).p.fetch();
    await expect(result).rejects.toBeInstanceOf(HttpStatusError);
    await expect(make(login(), json({}, status)).p.fetch()).rejects.toMatchObject({ status });
  });

  it('banco ilegível', async () => {
    const p = new OpenCodeGoProvider({
      readLogin: async () => {
        throw new Error('database is locked');
      },
      fetch: vi.fn(),
      now: () => NOW,
    });
    await expect(p.fetch()).rejects.toThrow('não foi possível ler o login do OpenCode');
    await expect(p.fetch()).rejects.toBeInstanceOf(StaleError);
  });

  it('value corrompido não vaza', async () => {
    const error = await make('{"access":"tok-secreto"').p.fetch().catch((e) => e);
    expect(error).toBeInstanceOf(SourceFormatError);
    expect(error.message).not.toContain('tok-secreto');
  });

  it.each([{ access: 'tok\nsecreto' }, { metadata: { orgID: 'org\r\nx' } }])(
    'caractere inválido para header não é enviado nem vaza: %j',
    async (over) => {
      const { p, fetch } = make(login(over));
      const error = await p.fetch().catch((e) => e);
      expect(error).toBeInstanceOf(SourceFormatError);
      expect(error.message).not.toContain('secreto');
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it.each(['{}', 'nao json'])('resposta fora do formato: %s', async (body) => {
    await expect(make(login(), new Response(body)).p.fetch()).rejects.toThrow(SourceFormatError);
  });
});

describe('readLoginValue', () => {
  it('devolve a linha ativa, null sem ela e não cria arquivo', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'go-'));
    try {
      const file = path.join(dir, 'opencode.db');
      const db = new DatabaseSync(file);
      db.exec('create table credential(integration_id text, value text, active integer)');
      db.exec("insert into credential values ('opencode','velho',0), ('outro','x',1)");
      expect(await readLoginValue(file)).toBeNull();
      db.exec("insert into credential values ('opencode','atual',1)");
      db.close();
      expect(await readLoginValue(file)).toBe('atual');

      const missing = path.join(dir, 'nada.db');
      expect(await readLoginValue(missing)).toBeNull();
      expect(existsSync(missing)).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
