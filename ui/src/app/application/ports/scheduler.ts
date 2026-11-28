/**
 * El tiempo, detrás de un port: el polling y el aviso de duplicados lo usan, y en los tests se reemplaza
 * por un reloj falso, sin esperas reales.
 */
export abstract class Scheduler {
  /** Resuelve después de `ms` milisegundos. */
  abstract wait(ms: number): Promise<void>;
  /** Milisegundos desde epoch. */
  abstract now(): number;
}
