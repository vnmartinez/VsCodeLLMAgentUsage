import { AGENTS, AGENT_LABEL, windowMax, type AgentSnapshot } from '@agent-usage/core';

const pct = (value: number | null) => (value === null ? '--' : `${Math.round(value)}%`);

/** Tooltip nativo da bandeja: uma linha por agente, até 127 caracteres. */
export function trayTooltip(snaps: AgentSnapshot[]): string {
  const lines = AGENTS.flatMap((id) => {
    const snap = snaps.find((s) => s.agent === id);
    if (snap?.status === 'not_installed') return [];
    // nome curto: as quatro linhas precisam caber no limite
    const name = id === 'opencodeGo' ? 'Go' : AGENT_LABEL[id];
    if (!snap || snap.status === 'unavailable') return [`${name}: indisponível`];
    const monthly = windowMax(snap, 'monthly');
    const suffix = monthly === null ? '' : ` · ${pct(monthly)} mês`;
    return [`${name}: ${pct(windowMax(snap, '5h'))} 5h · ${pct(windowMax(snap, 'weekly'))} sem${suffix}`];
  });
  if (lines.length === 0) return 'Agent Usage: nenhum agente instalado';
  return lines.join('\n').slice(0, 127);
}
