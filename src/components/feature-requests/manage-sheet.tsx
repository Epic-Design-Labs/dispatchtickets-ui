'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useStaffMergeFeature, useStaffUpdateFeature } from '@/lib/hooks';
import type { FeatureCategory, FeatureRequest, StaffFeatureRequest } from '@/lib/api/feature-requests';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';

const CATEGORIES: FeatureCategory[] = ['billing', 'auth', 'api', 'dashboard', 'analytics', 'other'];

/** Staff only. Mount with key={request.id} so the fields start from that request. */
export function ManageFeatureSheet({
  request,
  others,
  statusLabels,
  onClose,
}: {
  request: StaffFeatureRequest;
  /** Requests this one can be merged into. */
  others: StaffFeatureRequest[];
  statusLabels: Record<string, string>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(request.title);
  const [details, setDetails] = useState(request.featureDetails ?? '');
  const [status, setStatus] = useState(request.status);
  const [category, setCategory] = useState<string>(request.category ?? 'none');
  const [publicUpdate, setPublicUpdate] = useState(request.publicUpdate ?? '');
  const [notes, setNotes] = useState(request.internalNotes ?? '');
  const [mergeInto, setMergeInto] = useState('');
  const update = useStaffUpdateFeature();
  const merge = useStaffMergeFeature();
  const busy = update.isPending || merge.isPending;

  const save = async () => {
    try {
      await update.mutateAsync({
        requestId: request.id,
        data: {
          title: title.trim(),
          featureDetails: details.trim(),
          status,
          category: category === 'none' ? null : (category as FeatureCategory),
          publicUpdate,
          internalNotes: notes,
        },
      });
      toast.success('Changes saved');
      onClose();
    } catch {
      toast.error('Failed to save changes');
    }
  };

  const toggleHidden = async () => {
    try {
      await update.mutateAsync({ requestId: request.id, data: { hidden: !request.hidden } });
      toast.success(request.hidden ? 'Customers can see this request again' : 'Hidden from customers');
      onClose();
    } catch {
      toast.error('Failed to update the request');
    }
  };

  const handleMerge = async () => {
    try {
      const { voteCount } = await merge.mutateAsync({ requestId: request.id, intoId: mergeInto });
      toast.success(`Merged. That request now has ${voteCount} ${voteCount === 1 ? 'vote' : 'votes'}.`);
      onClose();
    } catch {
      toast.error('Failed to merge');
    }
  };

  const askedBy = [request.author.name || request.author.email, request.author.account].filter(Boolean).join(', ');

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Manage request</SheetTitle>
          <SheetDescription>
            Asked by {askedBy || 'someone unknown'}
            {request.author.name && request.author.email ? ` (${request.author.email})` : ''}
          </SheetDescription>
        </SheetHeader>
        <div className="grid gap-4 px-4 pb-6">
          <div className="grid gap-2">
            <Label htmlFor="fr-title">Title</Label>
            <Input id="fr-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fr-details">Details</Label>
            <Textarea id="fr-details" rows={4} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={5000} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="fr-status">Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as FeatureRequest['status'])}>
                <SelectTrigger id="fr-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(statusLabels).map(([key, label]) => (
                    <SelectItem key={key} value={key}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="fr-category">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger id="fr-category" className="w-full capitalize">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c} className="capitalize">
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fr-update">Public update</Label>
            <Textarea id="fr-update" rows={3} value={publicUpdate} onChange={(e) => setPublicUpdate(e.target.value)} maxLength={5000} />
            <p className="text-xs text-muted-foreground">Every customer sees this.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fr-notes">Internal notes</Label>
            <Textarea id="fr-notes" rows={4} className="bg-warning-soft" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <p className="text-xs text-muted-foreground">Only Dispatch staff see this.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} disabled={busy || !title.trim() || !details.trim()}>
              Save changes
            </Button>
            <Button variant="outline" onClick={toggleHidden} disabled={busy}>
              {request.hidden ? 'Unhide' : 'Hide'}
            </Button>
          </div>
          {!request.hidden && !request.mergedIntoId && others.length > 0 && (
            <div className="grid gap-2 border-t pt-4">
              <Label htmlFor="fr-merge">Merge duplicate</Label>
              <p className="text-xs text-muted-foreground">
                Moves this request&apos;s votes and comments into another one. Anyone who voted for both counts once. This
                can&apos;t be undone.
              </p>
              <Select value={mergeInto} onValueChange={setMergeInto}>
                <SelectTrigger id="fr-merge" className="w-full">
                  <SelectValue placeholder="Merge into..." />
                </SelectTrigger>
                <SelectContent>
                  {others.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="outline" onClick={handleMerge} disabled={busy || !mergeInto}>
                Merge
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
