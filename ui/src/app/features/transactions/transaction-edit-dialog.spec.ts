import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { money } from '../../domain/money';
import { EditableTransaction, MetadataChanges } from '../../domain/transaction';
import { TransactionEditDialog } from './transaction-edit-dialog';

const expense: EditableTransaction = {
  id: 'txn-1',
  accountId: 'acc-1',
  type: 'expense',
  direction: null,
  amount: money(100000, 'ARS'),
  category: 'groceries',
  description: 'Super',
  status: 'completed',
  counterpartAccountId: null,
  transferId: null,
  createdAt: new Date('2026-11-29T12:00:00Z'),
};

describe('TransactionEditDialog', () => {
  let close: jasmine.Spy<(result?: MetadataChanges) => void>;

  const render = async (transaction: EditableTransaction = expense) => {
    close = jasmine.createSpy('close');
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { transaction } },
      ],
    });
    const fixture = TestBed.createComponent(TransactionEditDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    // mat-select muestra la etiqueta de la opción elegida recién después de inicializar sus opciones.
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const description = el.querySelector('textarea[name=description]') as HTMLTextAreaElement;
    const save = () => (el.querySelector('button[type=submit]') as HTMLButtonElement).click();
    return { fixture, el, description, save };
  };

  it('arranca con la categoría y la descripción actuales', async () => {
    const { el, description } = await render();

    expect(description.value).toBe('Super');
    expect(el.querySelector('.mat-mdc-select-value')?.textContent).toContain('Supermercado');
  });

  it('ofrece solo las categorías del tipo del movimiento', async () => {
    const { fixture, el } = await render({ ...expense, type: 'income', category: 'salary' });

    (el.querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    const options = [...document.querySelectorAll('mat-option')].map((o) => o.textContent?.trim());
    expect(options).toEqual(['Sueldo', 'Freelance', 'Otros']);
  });

  it('al guardar, devuelve solo lo que cambió, con la descripción recortada', async () => {
    const { description, save } = await render();

    description.value = '  Farmacia ';
    description.dispatchEvent(new Event('input'));
    save();

    expect(close).toHaveBeenCalledWith({ description: 'Farmacia' });
  });

  it('sin cambios, cierra sin devolver nada', async () => {
    const { save } = await render();

    save();

    expect(close).toHaveBeenCalledWith(undefined);
  });
});
