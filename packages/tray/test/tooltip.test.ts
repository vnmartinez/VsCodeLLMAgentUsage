import { AGENTS, type AgentSnapshot } from '@agent-usage/core';
import { describe, expect, it } from 'vitest';
import { trayTooltip } from '../src/tooltip';

const NOW = new Date('2026-09-21T19:00:00Z');

const claude: AgentSnapshot = {
  agent: 'claude',
  status: 'live',
  fetchedAt: NOW,
  limits: [
    { agent: 'claude', window: '5h', usedPct: 12.4, resetsAt: NOW },
    { agent: 'claude', window: 'weekly', usedPct: 46, resetsAt: NOW },
  ],
};

describe('trayTooltip', () => {
  it('mostra uma linha por agente na ordem fixa', () => {
    const codex: AgentSnapshot = { agent: 'codex', status: 'unavailable', fetchedAt: NOW, limits: [] };
    expect(trayTooltip([codex, claude])).toBe(
      'Claude Code: 12% 5h · 46% sem\nCodex: indisponível\nAntigravity: indisponível\nGo: indisponível',
    );
  });

  it('respeita o limite de 127 caracteres do Windows', () => {
    expect(trayTooltip([claude]).length).toBeLessThanOrEqual(127);
  });

  it('cabe em 127 caracteres com os quatro agentes no pior caso', () => {
    const full = AGENTS.map((agent): AgentSnapshot => ({
      agent,
      status: 'live',
      fetchedAt: NOW,
      limits: (['5h', 'weekly', 'monthly'] as const)
        .filter((w) => w !== 'monthly' || agent === 'opencodeGo')
        .map((window) => ({ agent, window, usedPct: 100, resetsAt: null })),
    }));
    const text = trayTooltip(full);
    expect(text.endsWith('Go: 100% 5h · 100% sem · 100% mês')).toBe(true);
    expect(text.length).toBeLessThanOrEqual(127);
  });

  it('omite agentes não instalados', () => {
    const uninstalled: AgentSnapshot = { agent: 'antigravity', status: 'not_installed', limits: [], fetchedAt: NOW };
    const codex: AgentSnapshot = { agent: 'codex', status: 'not_installed', limits: [], fetchedAt: NOW };
    const go: AgentSnapshot = { agent: 'opencodeGo', status: 'not_installed', limits: [], fetchedAt: NOW };
    expect(trayTooltip([claude, uninstalled, codex, go])).toBe('Claude Code: 12% 5h · 46% sem');
  });

  it('exibe mensagem quando nenhum agente está instalado', () => {
    const snaps: AgentSnapshot[] = [
      { agent: 'claude', status: 'not_installed', limits: [], fetchedAt: NOW },
      { agent: 'codex', status: 'not_installed', limits: [], fetchedAt: NOW },
      { agent: 'antigravity', status: 'not_installed', limits: [], fetchedAt: NOW },
      { agent: 'opencodeGo', status: 'not_installed', limits: [], fetchedAt: NOW },
    ];
    expect(trayTooltip(snaps)).toBe('Agent Usage: nenhum agente instalado');
  });
});
