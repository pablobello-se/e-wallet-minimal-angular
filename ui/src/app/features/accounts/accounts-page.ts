import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';

import { isNegative, isZero } from '../../domain/money';
import { errorMessage } from '../../shared/ui/error-message';
import { MoneyPipe } from '../../shared/ui/money.pipe';
import { AccountsStore } from './accounts.store';

@Component({
  selector: 'app-accounts-page',
  imports: [MatButtonModule, MatCardModule, MatProgressBarModule, MoneyPipe, RouterLink],
  templateUrl: './accounts-page.html',
  styleUrl: './accounts-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountsPage {
  protected readonly store = inject(AccountsStore);

  protected readonly isNegative = isNegative;
  protected readonly isZero = isZero;
  protected readonly errorMessage = errorMessage;

  constructor() {
    void this.store.load();
  }
}
