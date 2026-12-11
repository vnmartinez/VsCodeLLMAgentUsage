import { spawn } from 'node:child_process';
import { UnavailableError } from '../../errors';
import type { RateLimitsResult } from './parse';

/**
 * `codex app-server` na stdio: initialize → account/rateLimits/read → kill.
 * Mesmo pedido que o Orca usa; o rollout parou de trazer as janelas na CLI 0.177.
 */
export type RunRateLimits = (signal?: AbortSignal) => Promise<RateLimitsResult>;

/** Resposta chega em ~1–2 s; abaixo do timeout do coletor, deixando folga para o fallback de rollout. */
const TIMEOUT_MS = 3_500;
const MAX_BYTES = 1024 * 1024;

const frame = (id: number, method: string, params: object) => JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';

export const runRateLimits: RunRateLimits = (signal) =>
  new Promise((resolve, reject) => {
    let settled = false;
    const abortError = () => new DOMException('The operation was aborted', 'AbortError');
    // shell:true resolve o shim npm (codex.cmd); taskkill /T mata a árvore (cmd.exe + codex.exe).
    const child = spawn('codex', ['app-server'], { windowsHide: true, shell: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', fail);
      fn();
      if (child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
      }
    };
    const fail = () => finish(() => reject(signal?.aborted ? abortError() : new UnavailableError('codex app-server não respondeu', true)));
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(fail, TIMEOUT_MS);
    signal?.addEventListener('abort', fail);
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      if (buf.length > MAX_BYTES) return fail(); // shortcut: resposta real cabe em <10 KB; estouro = formato mudou
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        let m: any;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        if (m.result === undefined && m.error === undefined) continue; // request/notificação do servidor, não resposta
        if (m.id === 1) {
          if (m.error) fail(); // initialize recusado: falha rápido, não espera o timeout
          else child.stdin.write(frame(2, 'account/rateLimits/read', {}));
        } else if (m.id === 2) {
          if (m.error) fail();
          else finish(() => resolve(m.result as RateLimitsResult));
        }
      }
    });
    child.on('error', fail);
    child.on('close', fail);
    child.stdin.on('error', () => {}); // stdin pode fechar antes do kill; o resultado já veio
    child.stdin.write(frame(1, 'initialize', { clientInfo: { name: 'agent-usage', version: '1.0.0' } }));
  });
