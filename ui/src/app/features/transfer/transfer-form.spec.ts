import { Account } from '../../domain/account';
import { money } from '../../domain/money';
import { buildTransferDraft, fieldErrors, rejectionError, TransferFormValue } from './transfer-form';

const pesos: Account = { id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: money(0, 'ARS') };
const ahorro: Account = { id: 'acc-2', name: 'Ahorro', currency: 'ARS', ledger: money(0, 'ARS') };
const accounts = [pesos, ahorro];

const empty: TransferFormValue = {
  fromAccountId: null,
  target: 'own',
  toOwnAccountId: null,
  toExternalId: '',
  declaredCurrency: null,
  amountText: '',
  description: '',
};

describe('buildTransferDraft', () => {
  it('a una cuenta propia: la moneda del destino es la de la cuenta', () => {
    const result = buildTransferDraft(
      { ...empty, fromAccountId: 'acc-1', toOwnAccountId: 'acc-2', amountText: '1.500,5', description: ' Ahorro ' },
      accounts,
    );

    expect(result).toEqual({
      ok: true,
      draft: {
        from: { accountId: 'acc-1', currency: 'ARS' },
        to: { kind: 'own', accountId: 'acc-2', currency: 'ARS' },
        amount: money(150050, 'ARS'),
        description: 'Ahorro',
      },
    });
  });

  it('a otra persona: la moneda es la declarada', () => {
    const result = buildTransferDraft(
      {
        ...empty,
        fromAccountId: 'acc-1',
        target: 'external',
        toExternalId: ' acc-ana ',
        declaredCurrency: 'ARS',
        amountText: '100',
      },
      accounts,
    );

    expect(result.ok && result.draft.to).toEqual({
      kind: 'external',
      accountId: 'acc-ana',
      currency: 'ARS',
      currencySource: 'declared',
    });
  });

  it('dice qué falta, por campo', () => {
    expect(buildTransferDraft(empty, accounts)).toEqual({
      ok: false,
      errors: { from: 'Elegí la cuenta de origen.', to: 'Elegí la cuenta destino.' },
    });
  });

  it('a otra persona, pide el número de cuenta y la moneda', () => {
    const result = buildTransferDraft({ ...empty, fromAccountId: 'acc-1', target: 'external', amountText: '1' }, accounts);

    expect(result).toEqual({
      ok: false,
      errors: { to: 'Ingresá el número de cuenta destino.', currency: 'Elegí la moneda de la cuenta destino.' },
    });
  });

  it('un monto mal escrito es un error del campo monto', () => {
    const result = buildTransferDraft({ ...empty, fromAccountId: 'acc-1', toOwnAccountId: 'acc-2', amountText: '1,234' }, accounts);

    expect(result).toEqual({ ok: false, errors: { amount: 'Usá hasta dos decimales.' } });
  });
});

describe('fieldErrors', () => {
  it('ubica cada regla violada en su campo', () => {
    const errors = fieldErrors([
      { code: 'same-account' },
      { code: 'insufficient-funds', available: money(100, 'ARS'), requested: money(200, 'ARS') },
      { code: 'description-too-long', max: 500 },
    ]);

    expect(Object.keys(errors).sort()).toEqual(['amount', 'description', 'to']);
  });

  it('una moneda declarada distinta se marca en el campo moneda; la de una cuenta propia, en el destino', () => {
    expect(fieldErrors([{ code: 'currency-mismatch', from: 'ARS', to: 'USD', source: 'declared' }]).currency).toBeDefined();
    expect(fieldErrors([{ code: 'currency-mismatch', from: 'ARS', to: 'USD', source: 'own' }]).to).toBeDefined();
  });
});

describe('rejectionError', () => {
  it('fondos insuficientes va al monto', () => {
    expect(rejectionError({ kind: 'insufficient-funds' })).toEqual({
      field: 'amount',
      message: 'Fondos insuficientes. Actualizamos tu disponible.',
    });
  });

  it('una cuenta destino inexistente va al destino', () => {
    expect(rejectionError({ kind: 'not-found', resource: 'destination-account' })).toEqual({
      field: 'to',
      message: 'La cuenta destino no existe.',
    });
  });

  it('un 400 de un campo conocido va a ese campo', () => {
    expect(rejectionError({ kind: 'validation', fields: ['toAccountId'] }).field).toBe('to');
  });

  it('lo demás es un error general', () => {
    expect(rejectionError({ kind: 'unexpected' }).field).toBe(null);
  });
});
