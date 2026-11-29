import { onScopeDispose, ref, shallowRef } from 'vue';
import { errorText, request, StaleResponse } from './api';
import type { Page } from './models';

export interface DirectoryEntry {
  id: number;
  code: string;
  name: string;
  description: string | null;
  status: 'ENABLED' | 'DISABLED';
}

export interface ManagedUser {
  id: number;
  username: string;
  displayName: string;
  status: 'ACTIVE' | 'DISABLED';
  version: number;
  createdAt: string;
  updatedAt: string;
  roles: DirectoryEntry[];
}

export interface OperationLog {
  id: number;
  operatorId: number | null;
  operatorName: string | null;
  module: string;
  action: string;
  targetType: string | null;
  targetId: number | null;
  result: 'SUCCESS' | 'FAILURE';
  summary: string | null;
  errorCode: string | null;
  requestId: string;
  ipAddress: string | null;
  createdAt: string;
}

type Query = Record<string, string | number | undefined>;

export function dateFilters(from: Date | null, to: Date | null): Query {
  if (from && to && from > to) throw new Error('开始时间不能晚于结束时间。');
  return { from: from?.toISOString(), to: to?.toISOString() };
}

export function useSystemPage<T>(endpoint: string) {
  const records = shallowRef<T[]>([]);
  const total = ref(0);
  const page = ref(1);
  const size = ref(20);
  const busy = ref(false);
  const error = ref('');
  let filters: Query = {};
  let active: AbortController | undefined;

  async function load(next = page.value) {
    active?.abort();
    const requestScope = new AbortController();
    active = requestScope;
    page.value = next;
    busy.value = true;
    error.value = '';
    try {
      const result = await request<Page<T>>(endpoint, {
        query: { ...filters, page: next, size: size.value },
        signal: requestScope.signal
      });
      if (requestScope.signal.aborted) return;
      records.value = result.records;
      total.value = result.total;
    } catch (failure) {
      if (requestScope.signal.aborted || failure instanceof StaleResponse) return;
      records.value = [];
      total.value = 0;
      error.value = errorText(failure);
    } finally {
      if (active === requestScope) busy.value = false;
    }
  }

  function search(query: Query) {
    filters = query;
    return load(1);
  }

  function resize(next: number) {
    size.value = next;
    return load(1);
  }

  onScopeDispose(() => active?.abort());
  return { records, total, page, size, busy, error, load, search, resize };
}
