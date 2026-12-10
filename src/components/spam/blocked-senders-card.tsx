'use client';

import { useState } from 'react';
import { isAxiosError } from 'axios';
import { toast } from 'sonner';
import { Ban, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useBlockedSources, useBlockSource, useUnblockSource } from '@/lib/hooks';
import type { BlockedSourceType } from '@/lib/api/blocked-sources';
import { formatDateTime } from '@/lib/utils';

// Blocking one of these blocks every customer who uses it, so ask first.
const SHARED_MAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
  'yahoo.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com',
  'gmx.com', 'mail.com', 'zoho.com', 'yandex.com',
]);

function apiMessage(err: unknown, fallback: string): string {
  if (isAxiosError(err)) {
    const message = err.response?.data?.message;
    if (Array.isArray(message)) return message.join(', ');
    if (typeof message === 'string') return message;
  }
  return fallback;
}

/** Mirrors the API's tidying (blocked-source.ts) closely enough to spot a shared domain. */
function domainOf(type: BlockedSourceType, raw: string): string {
  const v = raw.trim().toLowerCase().replace(/^\*?\.?@?/, '');
  return type === 'DOMAIN' ? (v.split('@').pop() ?? v) : '';
}

export function BlockedSendersCard({ brandId }: { brandId: string }) {
  const { data: blocked, isLoading } = useBlockedSources(brandId);
  const blockSource = useBlockSource(brandId);
  const unblockSource = useUnblockSource(brandId);

  const [type, setType] = useState<BlockedSourceType>('DOMAIN');
  const [value, setValue] = useState('');
  const [confirmShared, setConfirmShared] = useState<string | null>(null);

  const submit = async () => {
    try {
      await blockSource.mutateAsync({ type, value: value.trim() });
      toast.success(
        type === 'DOMAIN'
          ? 'Domain blocked. New email and tickets from it go to Spam.'
          : 'Address blocked. New email and tickets from it go to Spam.',
      );
      setValue('');
    } catch (err) {
      toast.error(apiMessage(err, 'Could not block that'));
    }
  };

  const handleBlock = () => {
    if (!value.trim()) return;
    const domain = domainOf(type, value);
    if (domain && SHARED_MAIL_DOMAINS.has(domain)) {
      setConfirmShared(domain);
      return;
    }
    void submit();
  };

  const handleUnblock = async (id: string, label: string) => {
    try {
      await unblockSource.mutateAsync(id);
      toast.success(`${label} unblocked`);
    } catch (err) {
      toast.error(apiMessage(err, 'Could not unblock'));
    }
  };

  const entries = blocked ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Ban className="h-5 w-5 text-muted-foreground" />
          Blocked senders
        </CardTitle>
        <CardDescription>
          New email and tickets from these addresses or domains go straight to Spam: no
          auto-reply and no live alert in the dashboard. Webhooks still fire, marked{' '}
          <code className="font-mono text-xs">isSpam: true</code>. Marking a ticket as spam
          blocks its sender here too; restoring it lifts that block.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={type} onValueChange={(v) => setType(v as BlockedSourceType)}>
            <SelectTrigger className="sm:w-40" aria-label="What to block">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="DOMAIN">Whole domain</SelectItem>
              <SelectItem value="EMAIL">One address</SelectItem>
            </SelectContent>
          </Select>
          <Input
            placeholder={type === 'DOMAIN' ? 'example.com' : 'someone@example.com'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleBlock();
            }}
            aria-label={type === 'DOMAIN' ? 'Domain to block' : 'Address to block'}
          />
          <Button onClick={handleBlock} disabled={!value.trim() || blockSource.isPending}>
            {blockSource.isPending ? 'Blocking...' : 'Block'}
          </Button>
        </div>

        {isLoading ? null : entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody is blocked.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-mono text-sm">{entry.value}</span>
                    <Badge variant="outline" className="text-xs">
                      {entry.type === 'DOMAIN' ? 'Domain' : 'Address'}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {entry.reason ? `${entry.reason} · ` : ''}
                    {formatDateTime(entry.blockedAt)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleUnblock(entry.id, entry.value)}
                  disabled={unblockSource.isPending}
                >
                  <Trash2 className="mr-1 h-4 w-4" />
                  Unblock
                </Button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          Unblocking doesn&apos;t restore tickets already in Spam; restore those above.
        </p>
      </CardContent>

      <AlertDialog open={!!confirmShared} onOpenChange={(open) => !open && setConfirmShared(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Block all of {confirmShared}?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmShared} is a shared email provider. Blocking it sends email from every
              customer who uses it to Spam. To stop one person, block their address instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmShared(null);
                void submit();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Block the whole domain
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
