'use client';

import { useDeferredValue, useState } from 'react';
import useSWR from 'swr';
import { DateTime } from '@/components/DateTime';
import { Pager } from '@/components/Pager';
import { Note, PageTitle, TextField } from '@/components/ui';
import { api, fetcher, messageOf } from '@/lib/api';
import type { AdminUser, AdminUserPage } from '@/lib/types';

export function UserTable({ initial, ownId }: { initial: AdminUserPage; ownId: string }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const query = useDeferredValue(search.trim());

  const { data, error, mutate } = useSWR<AdminUserPage>(
    `/admin/users?search=${encodeURIComponent(query)}&page=${page}`,
    fetcher,
    { fallbackData: query === '' && page === 1 ? initial : undefined, keepPreviousData: true },
  );

  async function setDisabled(user: AdminUser, disabled: boolean) {
    const apply = (current: AdminUserPage = data!) => ({
      ...current,
      users: current.users.map((u) => (u.id === user.id ? { ...u, disabled } : u)),
    });
    setActionError(null);
    try {
      await mutate(
        async (current) => {
          await api('PATCH', `/admin/users/${user.id}`, { disabled });
          return apply(current);
        },
        { optimisticData: apply, rollbackOnError: true, revalidate: false },
      );
    } catch (err) {
      setActionError(messageOf(err));
    }
  }

  return (
    <>
      <PageTitle>Users{data && ` (${data.total})`}</PageTitle>
      <div className="mb-6 max-w-sm">
        <TextField
          label="Search by name or email"
          name="search"
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>
      {(error || actionError) && (
        <div className="mb-6">
          <Note tone="bad">{actionError ?? messageOf(error)}</Note>
        </div>
      )}
      {data?.users.length === 0 ? (
        <p className="py-10 text-muted">No users match “{query}”.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {data?.users.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4">
              <div className="min-w-0 flex-[1_1_16rem]">
                <p className="font-semibold">
                  {user.name}
                  {user.role === 'admin' && <span className="font-normal text-muted"> (admin)</span>}
                  {user.disabled && <span className="font-normal text-bad"> (disabled)</span>}
                </p>
                <p className="truncate text-muted">{user.email}</p>
              </div>
              <p className="flex-[1_1_14rem] text-muted">
                {user.plan}, {user.websites} {user.websites === 1 ? 'website' : 'websites'}, joined{' '}
                <DateTime value={user.createdAt} dateOnly />
              </p>
              <button
                type="button"
                disabled={user.id === ownId}
                onClick={() => setDisabled(user, !user.disabled)}
                className={`min-h-11 w-20 text-left font-medium underline disabled:invisible ${user.disabled ? 'text-teal' : 'text-bad'}`}
              >
                {user.disabled ? 'Enable' : 'Disable'}
                <span className="sr-only"> {user.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={page} pages={data.pages} onPage={setPage} />}
    </>
  );
}
