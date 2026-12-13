'use client';

import { useState } from 'react';
import { isAxiosError } from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, KeyRound, MousePointerClick, Pencil, Plus, Trash2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { useAuth } from '@/providers';
import {
  chatActionsApi,
  MAX_CHAT_ACTIONS,
  type ChatAction,
  type ChatActionWithSecret,
} from '@/lib/api/chat-actions';

const LABEL_MAX = 40;

function apiMessage(err: unknown, fallback: string): string {
  if (isAxiosError(err)) {
    const message = err.response?.data?.message;
    if (Array.isArray(message)) return message.join(', ');
    if (typeof message === 'string') return message;
  }
  return fallback;
}

const VERIFY_SNIPPET = `// Node: check the signature before acting on a press
import { createHmac, timingSafeEqual } from 'node:crypto';

const expected = 'sha256=' + createHmac('sha256', process.env.DISPATCH_BUTTON_SECRET)
  .update(rawBody) // the request body exactly as received
  .digest('hex');
const given = req.headers['x-dispatch-signature'] ?? '';
const ok = given.length === expected.length &&
  timingSafeEqual(Buffer.from(given), Buffer.from(expected));

// Reply within 5 seconds. Only "message" reaches the visitor (max 200 chars).
res.json({ message: 'An engineer will join this chat shortly.' });`;

type Editing = { mode: 'new' } | { mode: 'edit'; action: ChatAction } | null;

/**
 * Buttons in the chat widget that call the brand's own endpoint, signed, from
 * Dispatch's server. Owners/admins edit; everyone else sees the list. The API
 * enforces both the role and the limit of three -- this only reflects them.
 */
export function ChatActionsCard({ brandId }: { brandId: string }) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const role = (session?.orgRole ?? '').toLowerCase();
  const canManage = role === 'owner' || role === 'admin';
  const key = ['chat-actions', brandId] as const;

  const { data: actions, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => chatActionsApi.list(brandId),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const [editing, setEditing] = useState<Editing>(null);
  const [form, setForm] = useState({ label: '', url: '' });
  const [revealed, setRevealed] = useState<ChatActionWithSecret | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'delete' | 'rotate'; action: ChatAction } | null>(null);

  const openNew = () => {
    setForm({ label: '', url: '' });
    setEditing({ mode: 'new' });
  };
  const openEdit = (action: ChatAction) => {
    setForm({ label: action.label, url: action.url });
    setEditing({ mode: 'edit', action });
  };

  const save = useMutation({
    mutationFn: async () => {
      const data = { label: form.label.trim(), url: form.url.trim() };
      if (editing?.mode === 'edit') {
        await chatActionsApi.update(brandId, editing.action.id, data);
        return null;
      }
      return chatActionsApi.create(brandId, data);
    },
    onSuccess: (created) => {
      setEditing(null);
      void refresh();
      if (created) setRevealed(created);
      else toast.success('Button saved');
    },
    onError: (err) => toast.error(apiMessage(err, 'Could not save the button')),
  });

  const toggle = useMutation({
    mutationFn: (a: ChatAction) => chatActionsApi.update(brandId, a.id, { enabled: !a.enabled }),
    onSuccess: () => void refresh(),
    onError: (err) => toast.error(apiMessage(err, 'Could not change the button')),
  });

  const act = useMutation({
    mutationFn: async (c: { kind: 'delete' | 'rotate'; action: ChatAction }) =>
      c.kind === 'delete'
        ? (await chatActionsApi.remove(brandId, c.action.id), null)
        : chatActionsApi.rotateSecret(brandId, c.action.id),
    onSuccess: (rotated, c) => {
      void refresh();
      if (rotated) setRevealed(rotated);
      else toast.success(`Removed "${c.action.label}"`);
    },
    onError: (err) => toast.error(apiMessage(err, 'That did not work')),
    onSettled: () => setConfirm(null),
  });

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  const list = actions ?? [];
  const atLimit = list.length >= MAX_CHAT_ACTIONS;
  const formValid = form.label.trim().length > 0 && form.label.trim().length <= LABEL_MAX && /^https?:\/\//i.test(form.url.trim());

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <MousePointerClick className="h-5 w-5" />
            <div>
              <CardTitle>Chat buttons</CardTitle>
              <CardDescription>
                Up to {MAX_CHAT_ACTIONS} buttons in the chat widget, such as &ldquo;Talk to an
                engineer&rdquo;. A press calls your URL from our server, signed, with the chat and
                ticket it came from. No code on your site.
              </CardDescription>
            </div>
          </div>
          {canManage && (
            <Button size="sm" onClick={openNew} disabled={atLimit || isLoading}>
              <Plus className="mr-1 h-4 w-4" />
              Add button
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : list.length === 0 ? (
          <p className="text-muted-foreground text-sm">No buttons yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {list.map((a) => (
              <li key={a.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.label}</p>
                  <p className="text-muted-foreground truncate text-xs" title={a.url}>
                    {a.url}
                  </p>
                  <p className="text-muted-foreground font-mono text-xs">{a.secretPreview}</p>
                </div>
                <Switch
                  checked={a.enabled}
                  disabled={!canManage || toggle.isPending}
                  onCheckedChange={() => toggle.mutate(a)}
                  aria-label={a.enabled ? `Hide "${a.label}" from the widget` : `Show "${a.label}" in the widget`}
                />
                {canManage && (
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(a)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="New signing secret"
                      onClick={() => setConfirm({ kind: 'rotate', action: a })}
                    >
                      <KeyRound className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Remove"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setConfirm({ kind: 'delete', action: a })}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {!canManage && (
          <p className="text-muted-foreground text-xs">Only owners and admins can change these buttons.</p>
        )}

        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">What your endpoint receives</summary>
          <div className="text-muted-foreground mt-3 space-y-2">
            <p>
              A <code className="text-xs">POST</code> with a JSON body (event{' '}
              <code className="text-xs">chat.action</code>): the button, the chat session, the ticket
              if the visitor has sent a message, and the visitor&apos;s identity only if your server
              verified it. A typed email is never sent.
            </p>
            <p>
              Headers: <code className="text-xs">X-Dispatch-Signature: sha256=&lt;hex&gt;</code> (HMAC
              of the raw body with the button&apos;s secret), <code className="text-xs">X-Dispatch-Event</code>{' '}
              and <code className="text-xs">X-Dispatch-Brand</code>. Redirects are not followed, and
              there are no retries: a visitor is waiting.
            </p>
            <pre className="bg-muted overflow-x-auto rounded p-3 text-xs">{VERIFY_SNIPPET}</pre>
          </div>
        </details>
      </CardContent>

      {/* Add / edit */}
      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.mode === 'edit' ? 'Edit button' : 'Add a chat button'}</DialogTitle>
            <DialogDescription>
              The label is shown to visitors. The URL is never shown to them.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="chat-action-label">Label</Label>
              <Input
                id="chat-action-label"
                value={form.label}
                maxLength={LABEL_MAX}
                placeholder="Talk to an engineer"
                onChange={(e) => setForm({ ...form, label: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="chat-action-url">Your endpoint</Label>
              <Input
                id="chat-action-url"
                value={form.url}
                placeholder="https://example.com/dispatch/button"
                onChange={(e) => setForm({ ...form, url: e.target.value })}
              />
              <p className="text-muted-foreground text-xs">
                Must be public. We call it from our server and wait up to 5 seconds.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} disabled={!formValid || save.isPending}>
              {save.isPending ? 'Saving...' : editing?.mode === 'edit' ? 'Save' : 'Add button'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* The secret, shown once */}
      <Dialog open={!!revealed} onOpenChange={(open) => !open && setRevealed(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Signing secret for &ldquo;{revealed?.label}&rdquo;</DialogTitle>
            <DialogDescription>
              Copy it now and store it on your server. It is not shown again; you can make a new one
              any time.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <code className="bg-muted flex-1 overflow-x-auto rounded px-3 py-2 text-xs">{revealed?.secret}</code>
            <Button variant="outline" size="icon" onClick={() => revealed && copy(revealed.secret)} title="Copy">
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setRevealed(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete / rotate */}
      <AlertDialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === 'delete'
                ? `Remove "${confirm.action.label}"?`
                : `New signing secret for "${confirm?.action.label}"?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === 'delete'
                ? 'It disappears from the widget straight away.'
                : 'The old secret stops working straight away, so presses fail your check until your server has the new one.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={confirm?.kind === 'delete' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : undefined}
              onClick={() => confirm && act.mutate(confirm)}
            >
              {confirm?.kind === 'delete' ? 'Remove' : 'Make new secret'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
