import { Search } from 'lucide-react';
import { useState } from 'react';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { cn } from '@/lib/utils';
import { orgErrorMessage, useAccounts, useSetAccountActive, type MemberUser } from './org-api';
import { ErrorText } from './org-forms';

/**
 * US-2.10: the Admin switches accounts off and on. Deactivating ends every active membership, so such a
 * person leaves "Anggota & jabatan"; this page lists accounts, not memberships, so they can be found again.
 */
export function AccountsPage() {
  const { state } = useAuth();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState<string>();
  const [page, setPage] = useState(1);
  const accounts = useAccounts(q, page);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Akun pengguna</h1>
        <p className="text-muted-foreground">
          Akun yang dinonaktifkan tidak bisa masuk, semua sesinya dicabut, dan jabatannya berakhir.
          Data dan riwayatnya tetap tersimpan.
        </p>
      </div>

      <form
        role="search"
        className="flex h-9 max-w-md items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(search.trim() || undefined);
          setPage(1);
        }}
      >
        <Search className="size-4" aria-hidden="true" />
        <input
          type="search"
          aria-label="Cari akun"
          placeholder="Cari nama, NRP, email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
        />
      </form>

      {accounts.isError && <ErrorText>Gagal memuat akun.</ErrorText>}
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
        {accounts.data?.data.map((user) => (
          <AccountRow
            key={user.id}
            user={user}
            isMe={state.status === 'authenticated' && state.user.id === user.id}
          />
        ))}
      </ul>
      <Pager meta={accounts.data?.meta} onPage={setPage} />
    </section>
  );
}

function AccountRow({ user, isMe }: { user: MemberUser; isMe: boolean }) {
  const setActive = useSetAccountActive();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inactive = !!user.deactivatedAt;

  const apply = async () => {
    setError(null);
    try {
      await setActive.mutateAsync({ id: user.id, active: inactive });
      setConfirming(false);
    } catch (e) {
      setError(orgErrorMessage(e, 'Status akun sudah berubah. Muat ulang halaman.'));
    }
  };

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className={cn('font-semibold', inactive && 'text-muted-foreground')}>
            {user.name}
            {inactive && (
              <span className="ml-2 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">
                Nonaktif
              </span>
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            {user.email}
            {user.nrp && ` · ${user.nrp}`}
          </p>
        </div>
        {/* AC2: the Admin cannot deactivate their own account, so the row has no button. */}
        {!isMe &&
          (confirming ? (
            <div className="flex items-center gap-2 text-sm">
              <span>{inactive ? 'Aktifkan kembali?' : 'Nonaktifkan dan akhiri jabatannya?'}</span>
              <Button
                size="sm"
                variant={inactive ? 'default' : 'destructive'}
                disabled={setActive.isPending}
                onClick={() => void apply()}
              >
                Ya
              </Button>
              <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
                Batal
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
              {inactive ? 'Aktifkan kembali' : 'Nonaktifkan'}
            </Button>
          ))}
      </div>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}
