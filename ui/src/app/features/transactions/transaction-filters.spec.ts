import {
  changeFilters,
  changePage,
  DEFAULT_FILTERS,
  hasActiveFilters,
  parseFilters,
  toQuery,
  toQueryParams,
} from './transaction-filters';

describe('transaction-filters', () => {
  describe('parseFilters', () => {
    it('sin parámetros, son los filtros por defecto', () => {
      expect(parseFilters({})).toEqual(DEFAULT_FILTERS);
    });

    it('lee todos los filtros de la URL', () => {
      const filters = parseFilters({
        accountId: 'acc-1',
        type: 'expense',
        category: 'groceries',
        status: 'pending',
        search: 'super',
        page: '3',
        pageSize: '25',
      });

      expect(filters).toEqual({
        accountId: 'acc-1',
        type: 'expense',
        category: 'groceries',
        status: 'pending',
        search: 'super',
        page: 3,
        pageSize: 25,
      });
    });

    it('descarta los valores inválidos en lugar de mandarlos a la API', () => {
      const filters = parseFilters({ type: 'gift', category: 'pets', status: 'done', page: 'dos', pageSize: '7' });

      expect(filters).toEqual(DEFAULT_FILTERS);
    });

    it('la página tiene que ser un entero positivo', () => {
      expect(parseFilters({ page: '0' }).page).toBe(1);
      expect(parseFilters({ page: '-2' }).page).toBe(1);
      expect(parseFilters({ page: '1.5' }).page).toBe(1);
    });

    it('recorta la búsqueda', () => {
      expect(parseFilters({ search: '  super  ' }).search).toBe('super');
    });
  });

  describe('toQueryParams', () => {
    it('omite los valores por defecto, para que la URL quede corta', () => {
      expect(toQueryParams(DEFAULT_FILTERS)).toEqual({});
    });

    it('ida y vuelta con parseFilters', () => {
      const filters = { ...DEFAULT_FILTERS, accountId: 'acc-2', status: 'failed' as const, page: 2, pageSize: 50 };

      expect(parseFilters(toQueryParams(filters))).toEqual(filters);
    });
  });

  describe('changeFilters', () => {
    it('cambiar un filtro vuelve a la página 1', () => {
      const current = { ...DEFAULT_FILTERS, page: 4 };

      expect(changeFilters(current, { type: 'income' })).toEqual({ ...DEFAULT_FILTERS, type: 'income', page: 1 });
    });

    it('recorta la búsqueda', () => {
      expect(changeFilters(DEFAULT_FILTERS, { search: ' luz ' }).search).toBe('luz');
    });
  });

  describe('changePage', () => {
    it('cambia de página', () => {
      expect(changePage(DEFAULT_FILTERS, 3, DEFAULT_FILTERS.pageSize).page).toBe(3);
    });

    it('cambiar el tamaño de página vuelve a la página 1', () => {
      const current = { ...DEFAULT_FILTERS, page: 3 };

      expect(changePage(current, 3, 50)).toEqual({ ...DEFAULT_FILTERS, page: 1, pageSize: 50 });
    });
  });

  describe('hasActiveFilters', () => {
    it('la paginación no cuenta como filtro', () => {
      expect(hasActiveFilters({ ...DEFAULT_FILTERS, page: 3, pageSize: 50 })).toBe(false);
    });

    it('la cuenta o la búsqueda sí', () => {
      expect(hasActiveFilters({ ...DEFAULT_FILTERS, accountId: 'acc-1' })).toBe(true);
      expect(hasActiveFilters({ ...DEFAULT_FILTERS, search: 'x' })).toBe(true);
    });
  });

  describe('toQuery', () => {
    it('solo incluye los filtros con valor', () => {
      expect(toQuery({ ...DEFAULT_FILTERS, category: 'rent', page: 2 })).toEqual({
        category: 'rent',
        page: 2,
        pageSize: 10,
      });
    });
  });
});
