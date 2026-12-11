import { spawn } from 'node:child_process';
import { UnavailableError } from '../../errors';

/**
 * `codex app-server` na stdio: initialize → account/rateLimits/read → kill.
 * Mesmo pedido que o Orca usa; o rollout parou de trazer as janelas na CLI 0.177.
 */
export type RunRateLimits = (signal?: AbortSignal) => Promise<any>;

const TIMEOUT_MS = 3_500;

const frame = (id: number, method: string, params: object) => JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';

export const runRateLimits: RunRateLimits = (signal) =>
  new Promise((resolve, reject) => {
    let settled = false;
    const child = spawn('codex', ['app-server'], { windowsHide: true, shell: true });
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
      child.kill();
    };
    const fail = () => finish(() => reject(new UnavailableError('codex app-server não respondeu', true)));
    const timer = setTimeout(fail, TIMEOUT_MS);
    signal?.addEventListener('abort', fail);
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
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
        if (m.id === 1 && m.result) {
          child.stdin.write(frame(2, 'account/rateLimits/read', {}));
        } else if (m.id === 2) {
          if (m.error) fail();
          else finish(() => resolve(m.result));
        }
      }
    });
    child.on('error', fail);
    child.on('close', fail);
    child.stdin.on('error', () => {}); // stdin pode fechar antes do kill; o resultado já veio
    child.stdin.write(frame(1, 'initialize', { clientInfo: { name: 'agent-usage', version: '1.0.0' } }));
  });
