import { LoadingState } from '../enums/loading-state';

/**
 * Shared pagination state for infinite-scroll list views.
 *
 * Components keep these fields as own properties and pass `this` into the
 * helpers below. First-page vs. load-more loading is derived from
 * `currentPage`, so separate loading flags are not needed.
 */
export interface PaginatedListLoadingContext {
  loading: LoadingState;
  currentPage: number;
  hasNextPage: boolean;
  /**
   * True after the request for the first page failed and the list has nothing
   * to show, until the next load starts. The template shows a "could not
   * load, try again" state for it instead of the empty-list message.
   *
   * Opt-in: the helpers only maintain it on lists that declare it
   * (`firstPageFailed = false`).
   */
  firstPageFailed?: boolean;
}

/**
 * Contract implemented by paginated list components.
 *
 * Templates typically use `loading`, `currentPage`, and `loadingStates`
 * together, e.g. `loading === loadingStates.LOADING && currentPage === 1`
 * for the initial skeleton.
 */
export interface PaginatedListView extends PaginatedListLoadingContext {
  readonly loadingStates: typeof LoadingState;
  loadFirstPage(): void;
  loadNextPage(): void;
}

/** True while any page request is in flight. */
export function isPaginatedListLoading(
  ctx: PaginatedListLoadingContext,
): boolean {
  return ctx.loading === LoadingState.LOADING;
}

/** True while the first page is loading (`currentPage === 1`). */
export function isLoadingFirstPage(ctx: PaginatedListLoadingContext): boolean {
  return ctx.loading === LoadingState.LOADING && ctx.currentPage === 1;
}

/** True while a subsequent page is loading (`currentPage > 1`). */
export function isLoadingAdditionalPage(
  ctx: PaginatedListLoadingContext,
): boolean {
  return ctx.loading === LoadingState.LOADING && ctx.currentPage > 1;
}

/** True when another page can be requested. */
export function canLoadNextPaginatedPage(
  ctx: PaginatedListLoadingContext,
): boolean {
  return ctx.loading !== LoadingState.LOADING && ctx.hasNextPage;
}

/**
 * Reloads that were asked for while a page request was in flight. They run
 * when that request has finished.
 */
const pendingReloads = new WeakMap<object, () => void>();

/**
 * Lists whose page counter was stepped back to zero by
 * `rewindPaginatedListAfterRemoval`. Their next load fetches page 1 again to
 * fill a gap, so the loaded items must stay.
 */
const keepItemsOnFirstPage = new WeakSet<object>();

/**
 * Lists whose running request fetches page 1 again while their loaded items
 * stay. If it fails, the list still has items to show.
 */
const refillingFirstPage = new WeakSet<object>();

/** Writes `firstPageFailed` on the lists that declare it. */
function setFirstPageFailed(
  ctx: PaginatedListLoadingContext,
  failed: boolean,
): void {
  if (ctx.firstPageFailed !== undefined) {
    ctx.firstPageFailed = failed;
  }
}

/** Resets pagination before a filter change or full reload. */
export function resetPaginatedList(ctx: PaginatedListLoadingContext): void {
  keepItemsOnFirstPage.delete(ctx);
  refillingFirstPage.delete(ctx);
  setFirstPageFailed(ctx, false);
  ctx.currentPage = 0;
  ctx.hasNextPage = true;
  ctx.loading = LoadingState.DEFAULT;
}

/**
 * Starts loading the next page.
 *
 * @returns The page number being loaded, or `null` if loading is blocked.
 */
export function startNextPaginatedPageLoad(
  ctx: PaginatedListLoadingContext,
): number | null {
  if (!canLoadNextPaginatedPage(ctx)) {
    return null;
  }

  ctx.currentPage += 1;
  ctx.loading = LoadingState.LOADING;
  setFirstPageFailed(ctx, false);
  return ctx.currentPage;
}

/**
 * Resets pagination and immediately triggers the first fetch.
 *
 * Use from `loadFirstPage()`. Optional `afterReset` runs after the reset and
 * before `loadNextPage`, e.g. to snapshot active filter values.
 *
 * While a page request is in flight the reload is not dropped: it runs as
 * soon as that request has finished. Otherwise a filter or sort change made
 * during the request would be lost, and later pages would be loaded with
 * other filters than the items already shown.
 */
export function loadFirstPaginatedPage(
  view: PaginatedListLoadingContext,
  loadNextPage: () => void,
  afterReset?: () => void,
): void {
  if (view.loading === LoadingState.LOADING) {
    pendingReloads.set(view, () =>
      loadFirstPaginatedPage(view, loadNextPage, afterReset),
    );
    return;
  }
  pendingReloads.delete(view);
  resetPaginatedList(view);
  afterReset?.();
  loadNextPage();
}

/**
 * Starts the next page load and clears list data when page 1 is requested.
 *
 * Use at the start of `loadNextPage()`. Return early when the result is
 * `null`.
 */
export function beginPaginatedPageLoad(
  view: PaginatedListLoadingContext,
  clearOnFirstPage?: () => void,
): number | null {
  const page = startNextPaginatedPageLoad(view);
  if (page === null) {
    return page;
  }
  const keepItems = keepItemsOnFirstPage.delete(view);
  if (page === 1 && keepItems) {
    refillingFirstPage.add(view);
  }
  if (page === 1 && !keepItems) {
    clearOnFirstPage?.();
  }
  return page;
}

/** Call after a successful page fetch. */
export function completePaginatedPageLoad(
  ctx: PaginatedListLoadingContext,
  hasNext: boolean,
): void {
  refillingFirstPage.delete(ctx);
  ctx.hasNextPage = hasNext;
  ctx.loading = LoadingState.DEFAULT;
  runPendingReload(ctx);
}

/**
 * Call after a failed page fetch to undo the page increment.
 *
 * On lists that declare `firstPageFailed`, it is set when the failed request
 * was for the first page and no loaded items were kept.
 */
export function failPaginatedPageLoad(ctx: PaginatedListLoadingContext): void {
  const keptItems = refillingFirstPage.delete(ctx);
  setFirstPageFailed(ctx, ctx.currentPage === 1 && !keptItems);
  ctx.currentPage = Math.max(0, ctx.currentPage - 1);
  ctx.loading = LoadingState.DEFAULT;
  runPendingReload(ctx);
}

/**
 * Starts a reload that was asked for during the request that just finished.
 * It waits for the caller's response handler to end, so that what the handler
 * still adds to the list is cleared by the reload and not added after it.
 */
function runPendingReload(ctx: PaginatedListLoadingContext): void {
  if (!pendingReloads.has(ctx)) {
    return;
  }
  queueMicrotask(() => {
    const reload = pendingReloads.get(ctx);
    pendingReloads.delete(ctx);
    reload?.();
  });
}

/**
 * Call after items were removed from the loaded items without a reload, with
 * the number of items that are left.
 *
 * The server pages by page number. Once items are gone, the items behind them
 * move up, and the first of them now sit on a page the list has already
 * counted as loaded. This steps the page counter back to the last page that
 * is still complete, so the next load fetches the moved items. That page also
 * holds items the list already shows: add it with `appendNewPaginatedItems`.
 */
export function rewindPaginatedListAfterRemoval(
  ctx: Pick<PaginatedListLoadingContext, 'currentPage'>,
  loadedCount: number,
  pageSize: number,
): void {
  const completePages = Math.floor(loadedCount / pageSize);
  if (completePages >= ctx.currentPage) {
    return;
  }
  ctx.currentPage = completePages;
  if (completePages === 0 && loadedCount > 0) {
    keepItemsOnFirstPage.add(ctx);
  }
}

/**
 * Appends a fetched page to the loaded items and leaves out items that are
 * already there.
 *
 * A page repeats loaded items after an item was added locally at the start of
 * the list (every later item moved down by one), and after
 * `rewindPaginatedListAfterRemoval` requested a page again.
 */
export function appendNewPaginatedItems<T extends { id: string }>(
  loaded: T[],
  page: T[],
): T[] {
  const loadedIds = new Set(loaded.map((item) => item.id));
  return [...loaded, ...page.filter((item) => !loadedIds.has(item.id))];
}
