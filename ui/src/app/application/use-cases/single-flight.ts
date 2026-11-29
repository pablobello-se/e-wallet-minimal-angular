export const BUSY = Symbol('busy');

/**
 * Defensa principal contra el doble envío: mientras una operación está en curso, las siguientes se ignoran.
 * Vive en el caso de uso y no en el template: deshabilitar el botón es necesario pero no suficiente
 * (doble click antes de que se re-renderice, Enter repetido, dos componentes que disparan lo mismo).
 */
export class SingleFlight {
  private inFlight = false;

  async run<T>(task: () => Promise<T>): Promise<T | typeof BUSY> {
    if (this.inFlight) return BUSY;
    this.inFlight = true;
    try {
      return await task();
    } finally {
      this.inFlight = false;
    }
  }
}
