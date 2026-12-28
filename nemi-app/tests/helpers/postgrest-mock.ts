import { vi } from 'vitest';

export interface PostgrestResult {
  data: unknown;
  error: { code?: string; message: string } | null;
}

export interface PostgrestCall {
  table: string;
  method: string;
  args: unknown[];
}

export function queuePostgrestResponses(
  client: { from: ReturnType<typeof vi.fn> },
  responses: PostgrestResult[],
) {
  const calls: PostgrestCall[] = [];
  let responseIndex = 0;
  const chainMethods = [
    'select',
    'insert',
    'update',
    'delete',
    'upsert',
    'eq',
    'is',
    'neq',
    'in',
    'gte',
    'lte',
    'order',
    'limit',
    'range',
    'match',
    'filter',
  ];

  client.from.mockImplementation((table: string) => {
    const result = responses[responseIndex++] ?? { data: null, error: null };
    const query: Record<string, unknown> = {};

    for (const method of chainMethods) {
      query[method] = vi.fn((...args: unknown[]) => {
        calls.push({ table, method, args });
        return query;
      });
    }

    query.single = vi.fn(() => {
      calls.push({ table, method: 'single', args: [] });
      return Promise.resolve(result);
    });
    query.maybeSingle = vi.fn(() => {
      calls.push({ table, method: 'maybeSingle', args: [] });
      return Promise.resolve(result);
    });
    query.then = (
      fulfilled: (value: PostgrestResult) => unknown,
      rejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(fulfilled, rejected);

    return query;
  });

  return {
    calls,
    get responsesUsed() {
      return responseIndex;
    },
  };
}
