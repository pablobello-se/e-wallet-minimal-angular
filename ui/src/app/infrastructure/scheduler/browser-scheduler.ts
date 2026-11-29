import { Injectable } from '@angular/core';

import { Scheduler } from '../../application/ports/scheduler';

/** El reloj real. En los tests de los casos de uso se reemplaza por uno falso. */
@Injectable()
export class BrowserScheduler extends Scheduler {
  wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  now(): number {
    return Date.now();
  }
}
