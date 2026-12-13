'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/providers';
import { useUpdateBrand } from '@/lib/hooks';
import { inboundAddressesApi, InboundAddressStatus } from '@/lib/api/inbound-addresses';
import { formatTimeAgo, cn } from '@/lib/utils';

const MAX = 10;

const STATUS: Record<InboundAddressStatus, { label: string; className: string }> = {
  receiving: { label: 'Receiving', className: 'bg-success-soft text-success' },
  quiet: { label: 'Quiet', className: 'bg-warning-soft text-warning' },
  never: { label: 'Never received', className: 'bg-danger-soft text-destructive' },
};

function errorMessage(err: unknown): string {
  const msg = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  return typeof msg === 'string' ? msg : 'Could not save';
}

/**
 * The brand's own support addresses (support@acme.com) that forward into its
 * Dispatch address, each with whether mail is still arriving. Owners/admins
 * edit; the API enforces that and validates the addresses -- this only
 * reflects it. Health comes from GET /brands/:id/inbound-addresses.
 */
export function SupportAddressesCard({ brandId, addresses }: { brandId: string; addresses: string[] }) {
  const queryClient = useQueryClient();
  const updateBrand = useUpdateBrand(brandId);
  const { session } = useAuth();
  const role = (session?.orgRole ?? '').toLowerCase();
  const canManage = role === 'owner' || role === 'admin';
  const [draft, setDraft] = useState('');
  const key = ['inbound-addresses', brandId] as const;

  const { data: report, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => inboundAddressesApi.health(brandId),
  });

  const save = async (next: string[], done: string) => {
    try {
      await updateBrand.mutateAsync({ inboundAddresses: next });
      await queryClient.invalidateQueries({ queryKey: key });
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    }
  };

  const add = async (address: string) => {
    const clean = address.trim().toLowerCase();
    if (!clean) return;
    if (addresses.includes(clean)) {
      toast.info(`${clean} is already listed`);
      return;
    }
    if (await save([...addresses, clean], `Added ${clean}`)) setDraft('');
  };

  const remove = (address: string) =>
    save(addresses.filter((a) => a !== address), `Removed ${address}`);

  const health = new Map(report?.addresses.map((a) => [a.address, a]));
  const quietDays = report?.quietAfterDays ?? 7;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AtSign className="h-5 w-5" />
          Your Support Addresses
        </CardTitle>
        <CardDescription>
          The addresses customers write to, such as support@yourbrand.com, that forward to this brand.
          Listing them here shows whether mail is still arriving, so a broken forward is easy to spot.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {addresses.length === 0 ? (
          <p className="text-sm text-muted-foreground">No support addresses listed yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {addresses.map((address) => {
              const h = health.get(address);
              const status = h ? STATUS[h.status] : null;
              return (
                <li key={address} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{address}</p>
                    <p className="text-xs text-muted-foreground">
                      {isLoading || !h
                        ? 'Checking…'
                        : h.lastReceivedAt
                          ? `Last email ${formatTimeAgo(h.lastReceivedAt)} · ${h.receivedLast30Days} in the last 30 days`
                          : 'No email has arrived at this address yet'}
                    </p>
                  </div>
                  {status ? (
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', status.className)}>
                      {status.label}
                    </span>
                  ) : isLoading ? (
                    <Skeleton className="h-5 w-20" />
                  ) : null}
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label={`Remove ${address}`}
                      disabled={updateBrand.isPending}
                      onClick={() => remove(address)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {addresses.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Quiet means no email for {quietDays} days or more: check the forward, or ignore it if that mailbox is
            just quiet. Never received usually means the forward isn&apos;t set up.
          </p>
        )}

        {canManage ? (
          addresses.length < MAX && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void add(draft);
              }}
            >
              <Input
                type="email"
                placeholder="support@yourbrand.com"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Support address to add"
              />
              <Button type="submit" variant="outline" disabled={!draft.trim() || updateBrand.isPending}>
                <Plus className="mr-1 h-4 w-4" /> Add
              </Button>
            </form>
          )
        ) : (
          <p className="text-xs text-muted-foreground">Only owners and admins can change this list.</p>
        )}

        {report && report.unlisted.length > 0 && (
          <div className="space-y-2 rounded-lg bg-muted/50 p-3">
            <p className="text-sm font-medium">Also receiving email (last 30 days)</p>
            <ul className="space-y-1.5">
              {report.unlisted.map((u) => (
                <li key={u.address} className="flex items-center gap-3 text-sm">
                  <span className="min-w-0 flex-1 truncate">{u.address}</span>
                  <span className="text-xs text-muted-foreground">
                    {u.receivedLast30Days} · last {formatTimeAgo(u.lastReceivedAt)}
                  </span>
                  {canManage && addresses.length < MAX && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7"
                      disabled={updateBrand.isPending}
                      onClick={() => add(u.address)}
                    >
                      <Plus className="mr-1 h-3 w-3" /> Add
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
