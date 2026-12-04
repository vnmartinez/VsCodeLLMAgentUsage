/** A fonte respondeu num formato desconhecido: não mostrar números. */
export class SourceFormatError extends Error {
  constructor(detail: string) {
    super(`formato da fonte mudou (${detail})`);
    this.name = 'SourceFormatError';
  }
}

/** Não dá para ler agora; o coletor mostra o último valor bom como stale. */
export class StaleError extends Error {
  constructor(note: string) {
    super(note);
    this.name = 'StaleError';
  }
}

/** A fonte não existe agora (processo fechado, sem login, sem sessões). */
export class UnavailableError extends Error {
  /** Fonte ociosa/fechada: o coletor mantém o último valor como ativo, sem nota. */
  constructor(
    note: string,
    readonly quiet = false,
  ) {
    super(note);
    this.name = 'UnavailableError';
  }
}

/** O agente não está configurado (sem login ou sem assinatura): some da interface. */
export class NotInstalledError extends Error {
  constructor() {
    super('não instalado');
    this.name = 'NotInstalledError';
  }
}

export class HttpStatusError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`HTTP ${status}`);
    this.name = 'HttpStatusError';
    this.status = status;
  }
}
