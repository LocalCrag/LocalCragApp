import { LoadingState } from '../enums/loading-state';
import {
  appendNewPaginatedItems,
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
  rewindPaginatedListAfterRemoval,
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

  it('does not go below page zero when a load fails after a rewind', () => {
    const ctx = createContext({ currentPage: 0 });

    failPaginatedPageLoad(ctx);

    expect(ctx.currentPage).toBe(0);
  });

  describe('failed first page', () => {
    it('leaves lists alone that do not declare the flag', () => {
      const ctx = createContext();

      beginPaginatedPageLoad(ctx);
      failPaginatedPageLoad(ctx);
      resetPaginatedList(ctx);

      expect('firstPageFailed' in ctx).toBe(false);
    });

    it('flags a failed first page until the next load starts', () => {
      const ctx = createContext({ firstPageFailed: false });

      beginPaginatedPageLoad(ctx);
      expect(ctx.firstPageFailed).toBe(false);
      failPaginatedPageLoad(ctx);
      expect(ctx.firstPageFailed).toBe(true);
      expect(ctx.loading).toBe(LoadingState.DEFAULT);

      loadFirstPaginatedPage(ctx, () => beginPaginatedPageLoad(ctx));
      expect(ctx.firstPageFailed).toBe(false);
      expect(isLoadingFirstPage(ctx)).toBe(true);

      completePaginatedPageLoad(ctx, false);
      expect(ctx.firstPageFailed).toBe(false);
    });

    it('clears the flag on a reset', () => {
      const ctx = createContext({ firstPageFailed: false });

      beginPaginatedPageLoad(ctx);
      failPaginatedPageLoad(ctx);
      resetPaginatedList(ctx);

      expect(ctx.firstPageFailed).toBe(false);
    });

    it('does not flag a failed later page', () => {
      const ctx = createContext({ firstPageFailed: false });

      beginPaginatedPageLoad(ctx);
      completePaginatedPageLoad(ctx, true);
      beginPaginatedPageLoad(ctx);
      failPaginatedPageLoad(ctx);

      expect(ctx.firstPageFailed).toBe(false);
      expect(ctx.currentPage).toBe(1);
    });

    it('does not flag a failed refill of page one that kept its items', () => {
      const ctx = createContext({ firstPageFailed: false });
      const clearItems = vi.fn();

      beginPaginatedPageLoad(ctx, clearItems);
      completePaginatedPageLoad(ctx, true);
      clearItems.mockClear();
      rewindPaginatedListAfterRemoval(ctx, 3, 10);
      beginPaginatedPageLoad(ctx, clearItems);
      failPaginatedPageLoad(ctx);

      expect(clearItems).not.toHaveBeenCalled();
      expect(ctx.firstPageFailed).toBe(false);

      // The kept items are gone once the list is loaded from scratch.
      loadFirstPaginatedPage(ctx, () => beginPaginatedPageLoad(ctx));
      failPaginatedPageLoad(ctx);
      expect(ctx.firstPageFailed).toBe(true);
    });
  });

  describe('local changes between page loads', () => {
    const pageSize = 3;
    type Item = { id: string };

    /** A list view over a server that pages by page number. */
    function createList(serverIds: string[]) {
      const ctx = createContext();
      const list = {
        ctx,
        server: serverIds.map((id) => ({ id })),
        items: [] as Item[],
        clearCount: 0,
        loadNextPage() {
          const page = beginPaginatedPageLoad(ctx, () => {
            list.items = [];
            list.clearCount += 1;
          });
          if (page === null) {
            return;
          }
          const start = (page - 1) * pageSize;
          const pageItems = list.server.slice(start, start + pageSize);
          list.items = appendNewPaginatedItems(list.items, pageItems);
          completePaginatedPageLoad(ctx, start + pageSize < list.server.length);
        },
        remove(id: string) {
          list.server = list.server.filter((item) => item.id !== id);
          list.items = list.items.filter((item) => item.id !== id);
          rewindPaginatedListAfterRemoval(ctx, list.items.length, pageSize);
        },
        prepend(id: string) {
          list.server = [{ id }, ...list.server];
          list.items = [{ id }, ...list.items];
        },
        ids: () => list.items.map((item) => item.id),
      };
      return list;
    }

    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

    it('loads the item that moved up after a removal', () => {
      const list = createList(ids);
      list.loadNextPage();
      list.loadNextPage();

      list.remove('b');
      expect(list.ctx.currentPage).toBe(1);
      list.loadNextPage();
      expect(list.ids()).toEqual(['a', 'c', 'd', 'e', 'f', 'g']);
      list.loadNextPage();

      expect(list.ids()).toEqual(['a', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']);
      expect(list.ctx.hasNextPage).toBe(false);
    });

    it('keeps the loaded items when page one is fetched again after a removal', () => {
      const list = createList(ids);
      list.loadNextPage();
      expect(list.clearCount).toBe(1);

      list.remove('a');
      expect(list.ctx.currentPage).toBe(0);
      list.loadNextPage();

      expect(list.clearCount).toBe(1);
      expect(list.ctx.currentPage).toBe(1);
      expect(list.ids()).toEqual(['b', 'c', 'd']);
    });

    it('steps back far enough when more than a page of items was removed', () => {
      const list = createList(ids);
      list.loadNextPage();
      list.loadNextPage();
      list.loadNextPage();

      ['a', 'b', 'c', 'd'].forEach((id) => list.remove(id));
      expect(list.ctx.currentPage).toBe(1);
      list.loadNextPage();
      list.loadNextPage();

      expect(list.ids()).toEqual(['e', 'f', 'g', 'h', 'i', 'j']);
    });

    it('clears the items again on a reload after a rewind to page zero', () => {
      const list = createList(ids);
      list.loadNextPage();
      list.remove('a');

      loadFirstPaginatedPage(list.ctx, () => list.loadNextPage());

      expect(list.clearCount).toBe(2);
      expect(list.ids()).toEqual(['b', 'c', 'd']);
    });

    it('does not step back when nothing is missing', () => {
      const ctx = createContext({ currentPage: 2 });

      rewindPaginatedListAfterRemoval(ctx, 2 * pageSize, pageSize);

      expect(ctx.currentPage).toBe(2);
    });

    it('does not repeat an item after one was added at the start', () => {
      const list = createList(ids);
      list.loadNextPage();

      list.prepend('new');
      list.loadNextPage();

      expect(list.ids()).toEqual(['new', 'a', 'b', 'c', 'd', 'e']);
    });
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
