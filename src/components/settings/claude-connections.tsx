'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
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
import { mcpConnectionsApi, type McpConnection } from '@/lib/api/mcp-connections';
import { formatDateTime, formatTimeAgo } from '@/lib/utils';

const KEY = ['mcp-connections'] as const;

/**
 * Claude connections (MCP grants). Which ones are listed, and which can be
 * revoked, is decided by the API from the session -- this only renders it.
 */
export function ClaudeConnections() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({ queryKey: KEY, queryFn: mcpConnectionsApi.list });
  const [pending, setPending] = useState<McpConnection | null>(null);

  const revoke = useMutation({
    mutationFn: (id: string) => mcpConnectionsApi.revoke(id),
    onSuccess: () => {
      toast.success('Claude connection revoked');
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: () => toast.error('Could not revoke the connection'),
    onSettled: () => setPending(null),
  });

  if (isLoading) return <Skeleton className="h-12 w-full" />;
  if (isError || !data) {
    return <p className="text-muted-foreground text-sm">Could not load Claude connections.</p>;
  }

  const team = data.scope === 'account';
  if (data.connections.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        {team ? 'Nobody on your team has connected Claude.' : 'You have not connected Claude.'}
      </p>
    );
  }

  const whoseLabel = (c: McpConnection) =>
    c.mine ? 'You' : c.user.name || c.user.email || 'A team member';

  return (
    <>
      <ul className="divide-y">
        {data.connections.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0">
              {team && <p className="truncate text-sm font-medium">{whoseLabel(c)}</p>}
              <p className="text-muted-foreground text-xs" title={formatDateTime(c.createdAt)}>
                Connected {formatTimeAgo(c.createdAt)}
                {' · '}
                {c.lastUsedAt ? `last used ${formatTimeAgo(c.lastUsedAt)}` : 'not used yet'}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive shrink-0"
              disabled={revoke.isPending}
              onClick={() => setPending(c)}
            >
              {revoke.isPending && revoke.variables === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Revoke'}
            </Button>
          </li>
        ))}
      </ul>

      <AlertDialog open={!!pending} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this Claude connection?</AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.mine
                ? 'Claude stops acting for you in Dispatch right away. You can connect again from Claude whenever you like.'
                : `Claude stops acting for ${pending ? whoseLabel(pending) : 'them'} right away. They can connect again; to stop that, remove them from the team.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => pending && revoke.mutate(pending.id)}
            >
              Revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
