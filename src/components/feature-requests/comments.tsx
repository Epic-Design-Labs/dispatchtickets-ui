'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { formatDateTime } from '@/lib/utils';
import { useAddFeatureComment, useDeleteFeatureComment, useFeatureComments } from '@/lib/hooks';
import type { FeatureComment } from '@/lib/api/feature-requests';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

function commentName(c: FeatureComment): string {
  if (c.from === 'dispatch') return 'Dispatch team';
  if (c.isMine) return 'You';
  const who = [c.author?.name || c.author?.email, c.author?.account].filter(Boolean).join(', ');
  return who || 'Dispatch customer';
}

export function FeatureComments({ requestId, staff, closed }: { requestId: string; staff: boolean; closed?: boolean }) {
  const [text, setText] = useState('');
  const { data, isLoading, error } = useFeatureComments(requestId, staff);
  const add = useAddFeatureComment();
  const remove = useDeleteFeatureComment();

  const handlePost = async () => {
    try {
      await add.mutateAsync({ requestId, body: text.trim() });
      setText('');
      toast.success('Comment posted');
    } catch {
      toast.error('Failed to post comment');
    }
  };

  const handleDelete = async (commentId: string) => {
    try {
      await remove.mutateAsync({ requestId, commentId });
      toast.success('Comment deleted');
    } catch {
      toast.error('Failed to delete comment');
    }
  };

  return (
    <div className="mt-3 space-y-3 border-t pt-3 text-sm">
      {isLoading && <p className="text-muted-foreground">Loading comments...</p>}
      {error && <p className="text-destructive">Comments could not be loaded.</p>}
      {data?.comments.map((c) => (
        <div key={c.id} className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              <span className={c.from === 'dispatch' ? 'font-medium text-brand' : 'font-medium text-foreground'}>
                {commentName(c)}
              </span>{' '}
              {formatDateTime(c.createdAt)}
            </p>
            <p className="whitespace-pre-wrap break-words">{c.body}</p>
          </div>
          {(staff || c.isMine) && (
            <Button variant="ghost" size="sm" onClick={() => handleDelete(c.id)} disabled={remove.isPending}>
              Delete
            </Button>
          )}
        </div>
      ))}
      {!closed && (
        <div className="space-y-2">
          <Textarea
            aria-label="Add a comment"
            placeholder="Add details, or how you would use this"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={2000}
            rows={2}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {staff
                ? 'Posts as Dispatch team. Every customer sees it.'
                : 'Other customers see your comment, not your name.'}
            </span>
            <Button size="sm" onClick={handlePost} disabled={!text.trim() || add.isPending}>
              Post comment
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
