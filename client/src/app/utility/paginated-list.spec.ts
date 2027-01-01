import { LoadingState } from '../enums/loading-state';
import {
  beginPaginatedPageLoad,
  canLoadNextPaginatedPage,
  completePaginatedPageLoad,
  failPaginatedPageLoad,
  isLoadingAdditionalPage,
  isLoadingFirstPage,
  isPaginatedListLoading,
  loadFirstPaginatedPage,
  PaginatedListLoadingContext,
  resetPaginatedList,
  startNextPaginatedPageLoad,
} from './paginated-list';

function createContext(
  overrides: Partial<PaginatedListLoadingContext> = {},
): PaginatedListLoadingContext {
  return {
    loading: LoadingState.DEFAULT,
    currentPage: 0,
    hasNextPage: true,
    ...overrides,
  };
}

describe('paginated-list', () => {
  it('tracks first-page loading via currentPage', () => {
    const ctx = createContext({
      loading: LoadingState.LOADING,
      currentPage: 1,
    });

    expect(isLoadingFirstPage(ctx)).toBe(true);
    expect(isLoadingAdditionalPage(ctx)).toBe(false);
    expect(isPaginatedListLoading(ctx)).toBe(true);
  });

  it('tracks additional-page loading via currentPage', () => {
    const ctx = createContext({
      loading: LoadingState.LOADING,
      currentPage: 3,
    });

    expect(isLoadingFirstPage(ctx)).toBe(false);
    expect(isLoadingAdditionalPage(ctx)).toBe(true);
  });

  it('loads pages sequentially', () => {
    const ctx = createContext();

    resetPaginatedList(ctx);
    expect(startNextPaginatedPageLoad(ctx)).toBe(1);
    expect(canLoadNextPaginatedPage(ctx)).toBe(false);

    completePaginatedPageLoad(ctx, true);
    expect(startNextPaginatedPageLoad(ctx)).toBe(2);
    expect(isLoadingAdditionalPage(ctx)).toBe(true);

    completePaginatedPageLoad(ctx, false);
    expect(canLoadNextPaginatedPage(ctx)).toBe(false);
  });

  it('rolls back the current page on failure', () => {
    const ctx = createContext();

    resetPaginatedList(ctx);
    startNextPaginatedPageLoad(ctx);
    failPaginatedPageLoad(ctx);

    expect(ctx.currentPage).toBe(0);
    expect(ctx.loading).toBe(LoadingState.DEFAULT);
    expect(canLoadNextPaginatedPage(ctx)).toBe(true);
  });

  it('loads the first page through shared helpers', () => {
    const ctx = createContext();
    const loadNextPage = vi.fn().mockName('loadNextPage');
    const afterReset = vi.fn().mockName('afterReset');

    loadFirstPaginatedPage(ctx, loadNextPage, afterReset);

    expect(ctx.currentPage).toBe(0);
    expect(loadNextPage).toHaveBeenCalled();
    expect(afterReset).toHaveBeenCalled();
  });

  it('clears items only when loading page one', () => {
    const ctx = createContext();
    const clearItems = vi.fn().mockName('clearItems');

    resetPaginatedList(ctx);
    beginPaginatedPageLoad(ctx, clearItems);
    expect(clearItems).toHaveBeenCalled();

    completePaginatedPageLoad(ctx, true);
    clearItems.mockClear();
    beginPaginatedPageLoad(ctx, clearItems);
    expect(clearItems).not.toHaveBeenCalled();
  });

  describe('reload while a page is loading', () => {
    function createList() {
      const ctx = createContext();
      const list = {
        ctx,
        filter: 'old',
        items: [] as string[],
        requests: [] as { page: number; filter: string }[],
        snapshots: [] as string[],
        loadFirstPage() {
          loadFirstPaginatedPage(
            ctx,
            () => list.loadNextPage(),
            () => list.snapshots.push(list.filter),
          );
        },
        loadNextPage() {
          const page = beginPaginatedPageLoad(ctx, () => {
            list.items = [];
          });
          if (page === null) {
            return;
          }
          list.requests.push({ page, filter: list.filter });
        },
        /** The response handler of a component: it keeps working after the page load is completed. */
        respond(hasNext = true) {
          const request = list.requests.at(-1);
          completePaginatedPageLoad(ctx, hasNext);
          list.items = [...list.items, `${request.filter}-${request.page}`];
        },
      };
      return list;
    }

    it('reloads with the new filter once the running request has finished', async () => {
      const list = createList();
      list.loadFirstPage();
      list.respond();
      list.loadNextPage();

      list.filter = 'new';
      list.loadFirstPage();
      expect(list.requests).toHaveLength(2);

      list.respond();
      await Promise.resolve();

      expect(list.requests.at(-1)).toEqual({ page: 1, filter: 'new' });
      expect(list.snapshots.at(-1)).toBe('new');
      expect(list.items).toEqual([]);
      list.respond();
      list.loadNextPage();
      expect(list.requests.at(-1)).toEqual({ page: 2, filter: 'new' });
      expect(list.items).toEqual(['new-1']);
    });

    it('reloads after the running request has failed', async () => {
      const list = createList();
      list.loadFirstPage();

      list.filter = 'new';
      list.loadFirstPage();
      failPaginatedPageLoad(list.ctx);
      await Promise.resolve();

      expect(list.requests.at(-1)).toEqual({ page: 1, filter: 'new' });
    });

    it('reloads once when several reloads were asked for', async () => {
      const list = createList();
      list.loadFirstPage();

      list.loadFirstPage();
      list.loadFirstPage();
      list.respond();
      await Promise.resolve();
      await Promise.resolve();

      expect(list.requests).toHaveLength(2);
    });

    it('does not reload after a request when no reload was asked for', async () => {
      const list = createList();
      list.loadFirstPage();
      list.respond();
      await Promise.resolve();

      expect(list.requests).toHaveLength(1);
    });
  });
});
