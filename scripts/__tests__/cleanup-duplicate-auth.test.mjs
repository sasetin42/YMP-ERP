import { describe, expect, it, vi } from 'vitest';
import { collectCandidateIds, resolveDocuments } from '../cleanup-duplicate-auth.mjs';

const document = (id) => ({ name: `projects/ymp-erp/databases/(default)/documents/users/${id}` });
const page = (ids, nextPageToken) => ({
  documents: ids.map(document),
  ...(nextPageToken ? { nextPageToken } : {}),
});

describe('collectCandidateIds', () => {
  it('unions paginated and query snapshots across three differently shaped rounds', async () => {
    const listPage = vi.fn(async ({ pageSize, pageToken }) => {
      if (pageSize === 100) {
        return pageToken ? page(['john']) : page(['canonical', 'ghost'], 'page-2');
      }
      if (pageSize === 101) return page(['canonical', 'john', 'stale-only']);
      return page(['kristian']);
    });
    const queryPage = vi.fn(async ({ limit }) => {
      if (limit === 1000) return [{ document: document('bjw') }, { document: document('ghost') }];
      if (limit === 999) return [{ document: document('john') }];
      return [{ document: document('fresh-only') }];
    });

    const ids = await collectCandidateIds('users', { listPage, queryPage });

    expect([...ids].sort()).toEqual(
      ['bjw', 'canonical', 'fresh-only', 'ghost', 'john', 'kristian', 'stale-only'].sort(),
    );
    expect(listPage).toHaveBeenCalledTimes(4);
    expect(queryPage).toHaveBeenCalledTimes(3);
    expect(listPage.mock.calls.map(([options]) => options.pageSize)).toEqual([100, 100, 101, 102]);
    expect(listPage.mock.calls[1][0].pageToken).toBe('page-2');
    expect(queryPage.mock.calls.map(([options]) => options.limit)).toEqual([1000, 999, 998]);
  });

  it('ignores malformed snapshot rows instead of treating them as live documents', async () => {
    const listPage = vi.fn(async () => ({ documents: [{}, { name: 'users/' }] }));
    const queryPage = vi.fn(async () => [null, {}, { document: {} }]);

    const ids = await collectCandidateIds('users', { listPage, queryPage });

    expect([...ids]).toEqual([]);
  });
});

describe('resolveDocuments', () => {
  it('direct-reads every unique candidate once and drops only 404 documents', async () => {
    const getDocument = vi.fn(async (id) => {
      if (id === 'ghost') {
        const error = new Error('missing');
        error.status = 404;
        throw error;
      }
      return { id };
    });

    const docs = await resolveDocuments(['a', 'ghost', 'b', 'a'], getDocument, 2);

    expect(docs).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(getDocument).toHaveBeenCalledTimes(3);
  });

  it('limits concurrency and propagates non-404 read failures', async () => {
    let active = 0;
    let maximum = 0;
    const read = async (id) => {
      active += 1;
      maximum = Math.max(maximum, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return { id };
    };

    const docs = await resolveDocuments(['a', 'b', 'c', 'd'], read, 2);
    expect(docs).toHaveLength(4);
    expect(maximum).toBeLessThanOrEqual(2);

    const serverError = new Error('server unavailable');
    serverError.status = 503;
    await expect(resolveDocuments(['x'], async () => { throw serverError; })).rejects.toThrow('server unavailable');
  });
});
