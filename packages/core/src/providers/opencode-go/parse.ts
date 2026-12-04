import { SourceFormatError } from '../../errors';
import type { AgentSnapshot, Limit, LimitWindow } from '../../types';

export interface GoLogin {
  access: string;
  expiresAt: Date;
  orgId?: string;
}

// fora disso o fetch recusa o header citando o valor inteiro no erro, que iria para a tela
const HEADER_SAFE = /^[!-~]+$/;

/** Os erros nunca citam o conteúdo: ele tem o token. */
export function parseLogin(value: string): GoLogin {
  let obj: any;
  try {
    obj = JSON.parse(value);
  } catch {
    throw new SourceFormatError('login do opencode');
  }
  const expiresAt = new Date(typeof obj?.expires === 'number' ? obj.expires : NaN);
  if (obj?.type !== 'oauth' || typeof obj.access !== 'string' || Number.isNaN(expiresAt.getTime())) {
    throw new SourceFormatError('login do opencode');
  }
  const orgId = typeof obj.metadata?.orgID === 'string' && obj.metadata.orgID ? obj.metadata.orgID : undefined;
  if (!HEADER_SAFE.test(obj.access) || (orgId && !HEADER_SAFE.test(orgId))) throw new SourceFormatError('login do opencode');
  return { access: obj.access, expiresAt, orgId };
}

function parseMeter(raw: any, window: LimitWindow): Limit {
  const resetsAt = new Date(typeof raw?.resetsAt === 'string' ? raw.resetsAt : NaN);
  if (!Number.isFinite(raw?.percent) || Number.isNaN(resetsAt.getTime())) {
    throw new SourceFormatError(`opencode go ${window}`);
  }
  return { agent: 'opencodeGo', window, usedPct: Math.min(100, Math.max(0, raw.percent)), resetsAt };
}

export function parseGoUsage(json: unknown, fetchedAt: Date): AgentSnapshot {
  const usage = (json as any)?.usage;
  const limits = [parseMeter(usage?.rolling, '5h'), parseMeter(usage?.weekly, 'weekly')];
  if (usage.monthly) limits.push(parseMeter(usage.monthly, 'monthly'));
  return { agent: 'opencodeGo', status: 'live', fetchedAt, limits };
}
