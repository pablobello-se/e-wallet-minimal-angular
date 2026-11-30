import { money } from './money';
import {
  canEdit,
  CATEGORIES,
  categoryLabel,
  classifyTransferLeg,
  isCategory,
  isCredit,
  categoriesFor,
  Transaction,
  validateMetadataEdit,
} from './transaction';
import { MAX_DESCRIPTION_LENGTH } from './transfer-policy';

const ars = (minor: number) => money(minor, 'ARS');

const txn = (overrides: Partial<Transaction> = {}): Transaction => ({
  id: 'txn-1',
  accountId: 'acc-1',
  type: 'expense',
  direction: null,
  amount: ars(10000),
  category: 'groceries',
  description: 'Supermercado',
  status: 'completed',
  counterpartAccountId: null,
  transferId: null,
  createdAt: new Date('2026-11-28T12:00:00Z'),
  ...overrides,
});

const transferLeg = (direction: 'in' | 'out', counterpartAccountId: string, accountId = 'acc-1'): Transaction =>
  txn({
    id: `transfer-1-${direction}`,
    accountId,
    type: 'transfer',
    direction,
    category: 'transfer',
    counterpartAccountId,
    transferId: 'transfer-1',
  });

const own = new Set(['acc-1', 'acc-2']);

describe('transaction', () => {
  describe('canEdit()', () => {
    it('se pueden editar ingresos y gastos', () => {
      expect(canEdit(txn({ type: 'income' }))).toBe(true);
      expect(canEdit(txn({ type: 'expense' }))).toBe(true);
    });

    it('las transferencias no se editan', () => {
      expect(canEdit(transferLeg('out', 'acc-2'))).toBe(false);
    });
  });

  describe('validateMetadataEdit()', () => {
    it('acepta cambiar categoría y descripción de un gasto', () => {
      expect(validateMetadataEdit(txn(), { category: 'health', description: 'Farmacia' })).toEqual([]);
    });

    it('rechaza editar una transferencia', () => {
      expect(validateMetadataEdit(transferLeg('out', 'acc-2'), { description: 'x' })).toEqual([
        { code: 'not-editable' },
      ]);
    });

    it('rechaza una descripción de más de 500 caracteres', () => {
      expect(validateMetadataEdit(txn(), { description: 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1) })).toEqual([
        { code: 'description-too-long', max: MAX_DESCRIPTION_LENGTH },
      ]);
    });

    it('no permite asignar la categoría "transfer" a un ingreso o gasto', () => {
      expect(validateMetadataEdit(txn(), { category: 'transfer' })).toEqual([{ code: 'category-not-selectable' }]);
    });

    it('rechaza una categoría que no corresponde al tipo', () => {
      expect(validateMetadataEdit(txn({ type: 'income', category: 'salary' }), { category: 'rent' })).toEqual([
        { code: 'category-not-selectable' },
      ]);
    });

    it('sin cambios no hay violaciones', () => {
      expect(validateMetadataEdit(txn(), {})).toEqual([]);
    });
  });

  describe('categorías', () => {
    it('son las mismas que define la API', () => {
      expect([...CATEGORIES]).toEqual([
        'salary',
        'freelance',
        'rent',
        'groceries',
        'transport',
        'entertainment',
        'utilities',
        'health',
        'transfer',
        'other',
      ]);
    });

    it('tienen etiqueta en español', () => {
      expect(categoryLabel('groceries')).toBe('Supermercado');
      expect(categoryLabel('other')).toBe('Otros');
      for (const c of CATEGORIES) {
        expect(categoryLabel(c).length > 0).toBe(true);
      }
    });

    it('un ingreso se carga como sueldo, freelance u otros', () => {
      expect(categoriesFor('income')).toEqual(['salary', 'freelance', 'other']);
    });

    it('un gasto, con el resto; "otros" vale para los dos', () => {
      expect(categoriesFor('expense')).toEqual([
        'rent',
        'groceries',
        'transport',
        'entertainment',
        'utilities',
        'health',
        'other',
      ]);
    });

    it('"transfer" no se ofrece ni en ingresos ni en gastos', () => {
      expect(categoriesFor('income').includes('transfer')).toBe(false);
      expect(categoriesFor('expense').includes('transfer')).toBe(false);
      expect(CATEGORIES.includes('transfer')).toBe(true);
    });

    it('isCategory distingue valores válidos de la API', () => {
      expect(isCategory('rent')).toBe(true);
      expect(isCategory('crypto')).toBe(false);
    });
  });

  describe('isCredit()', () => {
    it('ingresos y transferencias recibidas suman', () => {
      expect(isCredit(txn({ type: 'income' }))).toBe(true);
      expect(isCredit(transferLeg('in', 'acc-9'))).toBe(true);
    });

    it('gastos y transferencias enviadas restan', () => {
      expect(isCredit(txn({ type: 'expense' }))).toBe(false);
      expect(isCredit(transferLeg('out', 'acc-9'))).toBe(false);
    });
  });

  describe('classifyTransferLeg()', () => {
    it('no aplica a ingresos ni gastos', () => {
      expect(classifyTransferLeg(txn(), own)).toBe(null);
    });

    it('enviada a otro usuario', () => {
      expect(classifyTransferLeg(transferLeg('out', 'acc-ana'), own)).toBe('sent');
    });

    it('recibida de otro usuario', () => {
      expect(classifyTransferLeg(transferLeg('in', 'acc-ana'), own)).toBe('received');
    });

    it('entre cuentas propias, las dos patas se identifican como internas', () => {
      expect(classifyTransferLeg(transferLeg('out', 'acc-2', 'acc-1'), own)).toBe('internal-out');
      expect(classifyTransferLeg(transferLeg('in', 'acc-1', 'acc-2'), own)).toBe('internal-in');
    });

    it('una transferencia sin dirección es un dato inválido', () => {
      expect(() => classifyTransferLeg(txn({ type: 'transfer', direction: null }), own)).toThrowError(RangeError);
    });
  });
});
