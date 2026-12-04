import { existsSync } from 'node:fs';

/** Login ativo do console no banco do OpenCode v2. Somente leitura. */
export async function readLoginValue(dbPath: string): Promise<string | null> {
  if (!existsSync(dbPath)) return null;
  // import tardio: um host sem node:sqlite perde só esta linha, não o app inteiro
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const row = db.prepare("SELECT value FROM credential WHERE integration_id = 'opencode' AND active = 1").get();
    return typeof row?.value === 'string' ? row.value : null;
  } finally {
    db.close();
  }
}
