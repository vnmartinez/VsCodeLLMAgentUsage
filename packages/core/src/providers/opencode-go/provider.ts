import { HttpStatusError, NotInstalledError, SourceFormatError, StaleError } from '../../errors';
import type { AgentSnapshot, Provider } from '../../types';
import { parseGoUsage, parseLogin } from './parse';

export const OPENCODE_GO_USAGE_URL = 'https://opencode.ai/inference/go/v1/usage';

export interface OpenCodeGoDeps {
  /** Conteúdo da credencial; null quando não há login. */
  readLogin: () => Promise<string | null>;
  fetch: typeof fetch;
  now: () => Date;
}

const EXPIRED = 'login do OpenCode expirado, abra o OpenCode';

/** Só lê o login do OpenCode. Nunca renova nem grava. */
export class OpenCodeGoProvider implements Provider {
  readonly id = 'opencodeGo' as const;

  constructor(private readonly deps: OpenCodeGoDeps) {}

  async fetch(signal?: AbortSignal): Promise<AgentSnapshot> {
    let value: string | null;
    try {
      value = await this.deps.readLogin();
    } catch {
      throw new StaleError('não foi possível ler o login do OpenCode');
    }
    if (value === null) throw new NotInstalledError();
    const login = parseLogin(value);
    if (login.expiresAt.getTime() <= this.deps.now().getTime()) throw new StaleError(EXPIRED);

    const headers: Record<string, string> = { Authorization: `Bearer ${login.access}`, Accept: 'application/json' };
    if (login.orgId) headers['x-opencode-org-id'] = login.orgId;
    const response = await this.deps.fetch(OPENCODE_GO_USAGE_URL, { headers, signal, redirect: 'error' });
    if (response.status === 403) throw new NotInstalledError(); // sem assinatura Go
    if (response.status === 401) throw new StaleError(EXPIRED);
    if (!response.ok) throw new HttpStatusError(response.status);

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new SourceFormatError('opencode go');
    }
    return parseGoUsage(body, this.deps.now());
  }
}
