'use client';

import { useState } from 'react';
import { formatDateTime } from '@/lib/utils';
import {
  useFeatureRequests,
  useIsPlatformStaff,
  useStaffFeatureRequests,
  useCreateFeatureRequest,
  useVoteFeatureRequest,
  useUnvoteFeatureRequest,
} from '@/lib/hooks';
import type { FeatureCategory, FeatureRequest, StaffFeatureRequest } from '@/lib/api/feature-requests';
import { FeatureComments } from '@/components/feature-requests/comments';
import { ManageFeatureSheet } from '@/components/feature-requests/manage-sheet';
import { Checkbox } from '@/components/ui/checkbox';
import { Header } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { Pill } from '@/components/tickets/pill';
import { ChevronUp, Plus, Lightbulb, X, Image as ImageIcon } from 'lucide-react';

/**
 * The roadmap's progression on the app's own palette. The order matters more
 * than any single colour: a request moves quiet -> considered -> committed ->
 * being built -> done, and the chips should read that way down a list.
 */
const statusColors: Record<string, string> = {
  new: 'bg-secondary text-muted-foreground',
  under_review: 'bg-info-soft text-info',
  planned: 'bg-brand-soft text-brand',
  in_progress: 'bg-warning-soft text-warning-foreground',
  completed: 'bg-success-soft text-success-foreground',
  declined: 'bg-danger-soft text-danger',
};

const statusLabels: Record<string, string> = {
  new: 'New',
  under_review: 'Under Review',
  planned: 'Planned',
  in_progress: 'In Progress',
  completed: 'Completed',
  declined: 'Declined',
};

const keywords = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);

/** Up to three open requests sharing the most words with the title being typed. */
function similarTo(title: string, requests: FeatureRequest[]): FeatureRequest[] {
  const typed = new Set(keywords(title));
  if (typed.size === 0) return [];
  return requests
    .map((r) => ({ r, score: new Set(keywords(`${r.title} ${r.featureDetails ?? ''}`).filter((w) => typed.has(w))).size }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || b.r.voteCount - a.r.voteCount)
    .slice(0, 3)
    .map((m) => m.r);
}

/** The staff list arrives whole, so it is filtered and sorted here like the server does for customers. */
function arrange(requests: StaffFeatureRequest[], status: string, sortBy: string, showHidden: boolean) {
  return requests
    .filter((r) => (showHidden || (!r.hidden && !r.mergedIntoId)) && (status === 'all' || r.status === status))
    .sort((a, b) =>
      sortBy === 'oldest'
        ? a.createdAt.localeCompare(b.createdAt)
        : (sortBy === 'votes' ? b.voteCount - a.voteCount : 0) || b.createdAt.localeCompare(a.createdAt)
    );
}

export default function FeatureRequestsPage() {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('votes');
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCurrentBehavior, setNewCurrentBehavior] = useState('');
  const [newFeatureDetails, setNewFeatureDetails] = useState('');
  const [newWhyItMatters, setNewWhyItMatters] = useState('');
  const [newCategory, setNewCategory] = useState<FeatureCategory | ''>('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newImages, setNewImages] = useState<Array<{ url: string; name?: string }>>([]);

  const [showHidden, setShowHidden] = useState(false);
  const [openComments, setOpenComments] = useState<string | null>(null);
  const [managing, setManaging] = useState<string | null>(null);

  const isStaff = useIsPlatformStaff();
  const { data: staffData } = useStaffFeatureRequests(isStaff);
  const { data: allData } = useFeatureRequests({ sortBy: 'votes', limit: 500 });
  const { data: requestsData, isLoading, error } = useFeatureRequests({
    status: statusFilter === 'all' ? undefined : statusFilter,
    sortBy,
  });
  const createRequest = useCreateFeatureRequest();
  const voteRequest = useVoteFeatureRequest();
  const unvoteRequest = useUnvoteFeatureRequest();

  const staffRequests = isStaff ? staffData?.requests : undefined;
  const staffById = new Map(staffRequests?.map((r) => [r.id, r]));
  const requests: FeatureRequest[] = staffRequests
    ? arrange(staffRequests, statusFilter, sortBy, showHidden)
    : requestsData?.requests || [];
  const similar = similarTo(newTitle, allData?.requests || []);
  const managed = managing ? staffById.get(managing) : undefined;

  const handleCreate = async () => {
    if (!newTitle.trim()) {
      toast.error('Please enter a title');
      return;
    }
    if (!newFeatureDetails.trim()) {
      toast.error('Please enter feature details');
      return;
    }

    try {
      await createRequest.mutateAsync({
        title: newTitle.trim(),
        featureDetails: newFeatureDetails.trim(),
        currentBehavior: newCurrentBehavior.trim() || undefined,
        whyItMatters: newWhyItMatters.trim() || undefined,
        category: newCategory || undefined,
        images: newImages.length > 0 ? newImages : undefined,
      });
      toast.success('Feature request submitted');
      setCreateDialogOpen(false);
      setNewTitle('');
      setNewCurrentBehavior('');
      setNewFeatureDetails('');
      setNewWhyItMatters('');
      setNewCategory('');
      setNewImages([]);
      setNewImageUrl('');
    } catch {
      toast.error('Failed to submit feature request');
    }
  };

  const handleAddImage = () => {
    if (!newImageUrl.trim()) return;
    let secure = false;
    try {
      secure = new URL(newImageUrl.trim()).protocol === 'https:';
    } catch {
      secure = false;
    }
    // The server keeps https links only (and at most five), so say so here
    // rather than have the image quietly disappear.
    if (!secure) {
      toast.error('Use an image link that starts with https://');
      return;
    }
    if (newImages.length >= 5) {
      toast.error('You can add up to five images');
      return;
    }
    setNewImages([...newImages, { url: newImageUrl.trim() }]);
    setNewImageUrl('');
  };

  const handleRemoveImage = (index: number) => {
    setNewImages(newImages.filter((_, i) => i !== index));
  };

  const handleVote = async (request: FeatureRequest) => {
    try {
      if (request.hasVoted) {
        await unvoteRequest.mutateAsync(request.id);
        toast.success('Vote removed');
      } else {
        await voteRequest.mutateAsync(request.id);
        toast.success('Vote added');
      }
    } catch {
      toast.error('Failed to update vote');
    }
  };

  return (
    <div className="flex flex-col">
      <Header title="Feature Requests" />
      <div className="flex-1 p-4 md:p-6">
        <p className="mb-6 text-muted-foreground">
          Loving Dispatch Tickets and have ideas for improvements? Submit your idea here or vote for existing ideas from the community.
        </p>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="under_review">Under Review</SelectItem>
                <SelectItem value="planned">Planned</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="declined">Declined</SelectItem>
              </SelectContent>
            </Select>

            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="votes">Most Votes</SelectItem>
                <SelectItem value="newest">Newest</SelectItem>
                <SelectItem value="oldest">Oldest</SelectItem>
              </SelectContent>
            </Select>

            {isStaff && (
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox checked={showHidden} onCheckedChange={(v) => setShowHidden(v === true)} />
                Show hidden
              </Label>
            )}
          </div>

          <Button onClick={() => setCreateDialogOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Submit Request
          </Button>
        </div>

        {error ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12">
              <h3 className="mt-4 text-lg font-medium text-destructive">Error loading feature requests</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {error.message || 'An unexpected error occurred'}
              </p>
              <Button className="mt-4" onClick={() => window.location.reload()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <CardContent className="p-4">
                  <div className="flex gap-4">
                    <Skeleton className="h-16 w-16" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-5 w-3/4" />
                      <Skeleton className="h-4 w-1/2" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : requests.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12">
              <Lightbulb className="h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-medium">No feature requests yet</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Be the first to suggest a feature!
              </p>
              <Button className="mt-4" onClick={() => setCreateDialogOpen(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Submit Request
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {requests.map((request) => {
              const hasVoted = !!request.hasVoted;
              const staffRow = staffById.get(request.id);
              const offBoard = !!staffRow && (staffRow.hidden || !!staffRow.mergedIntoId);
              return (
                <Card key={request.id} className={offBoard ? 'border-dashed bg-muted/50' : undefined}>
                  <CardContent className="p-4">
                    <div className="flex gap-4">
                      {/* Vote button */}
                      <button
                        onClick={() => handleVote(request)}
                        disabled={offBoard || voteRequest.isPending || unvoteRequest.isPending}
                        aria-pressed={hasVoted}
                        aria-label={`${hasVoted ? 'Remove your vote from' : 'Vote for'} ${request.title}, ${request.voteCount} votes`}
                        className={`flex flex-col items-center justify-center self-start rounded-lg border p-3 min-w-[68px] transition-colors ${
                          hasVoted
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border text-primary hover:border-primary hover:bg-primary/5'
                        }`}
                      >
                        <ChevronUp className="h-5 w-5" />
                        <span className="text-lg font-semibold">{request.voteCount}</span>
                        <span className="text-xs font-medium">{hasVoted ? 'Voted' : 'Vote'}</span>
                      </button>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-medium">{request.title}</h3>
                          <Pill className={statusColors[request.status] || statusColors.new}>
                            {statusLabels[request.status] || request.status}
                          </Pill>
                        </div>
                        {(request.featureDetails || request.description) && (
                          <p className={`mt-1 text-sm text-muted-foreground whitespace-pre-wrap break-words ${
                            openComments === request.id ? '' : 'line-clamp-2'
                          }`}>
                            {request.featureDetails || request.description}
                          </p>
                        )}
                        {request.images && request.images.length > 0 && (
                          <div className="flex gap-2 mt-2">
                            {request.images.map((img, i) => (
                              <a
                                key={i}
                                href={img.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block"
                              >
                                <img
                                  src={img.url}
                                  alt={img.name || `Image ${i + 1}`}
                                  className="h-12 w-12 object-cover rounded border hover:opacity-80 transition-opacity"
                                />
                              </a>
                            ))}
                          </div>
                        )}
                        {request.category && (
                          <Badge variant="outline" className="mt-2 text-xs">
                            {request.category}
                          </Badge>
                        )}
                        {request.publicUpdate && (
                          <div className="mt-3 rounded-lg bg-brand-soft p-3 text-sm">
                            <p className="font-medium text-brand">Update from Dispatch</p>
                            <p className="whitespace-pre-wrap break-words">{request.publicUpdate}</p>
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-muted-foreground">
                            {[
                              formatDateTime(request.createdAt),
                              staffRow && (staffRow.author.name || staffRow.author.email),
                              staffRow?.author.account,
                              staffRow?.mergedIntoId
                                ? `Merged into "${staffById.get(staffRow.mergedIntoId)?.title ?? 'another request'}"`
                                : staffRow?.hidden && 'Hidden from customers',
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              aria-expanded={openComments === request.id}
                              onClick={() => setOpenComments(openComments === request.id ? null : request.id)}
                            >
                              {request.commentCount ? `Comments (${request.commentCount})` : 'Comment'}
                            </Button>
                            {staffRow && (
                              <Button variant="outline" size="sm" onClick={() => setManaging(request.id)}>
                                Manage
                              </Button>
                            )}
                          </div>
                        </div>
                        {openComments === request.id && (
                          <FeatureComments requestId={request.id} staff={isStaff} closed={offBoard} />
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {managed && (
        <ManageFeatureSheet
          key={managed.id}
          request={managed}
          others={(staffRequests || []).filter((r) => r.id !== managed.id && !r.hidden && !r.mergedIntoId)}
          statusLabels={statusLabels}
          onClose={() => setManaging(null)}
        />
      )}

      {/* Create Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Submit Feature Request</DialogTitle>
            <DialogDescription>
              Suggest a new feature or improvement. Other users can vote on your request.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4 max-h-[60vh] overflow-y-auto">
            <div className="grid gap-2">
              <Label htmlFor="title">Title</Label>
              <Input
                id="title"
                placeholder="Brief summary of your request"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              {similar.length > 0 && (
                <div className="space-y-2 rounded-lg bg-brand-soft p-3 text-sm">
                  <p className="font-medium text-brand">Already asked for? Vote for it instead.</p>
                  {similar.map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 break-words">{r.title}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={r.hasVoted || voteRequest.isPending}
                        onClick={() => handleVote(r)}
                      >
                        {r.hasVoted ? 'Voted' : 'Vote'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="currentBehavior">
                Current Behavior <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="currentBehavior"
                placeholder="What currently happens that you'd like to change?"
                value={newCurrentBehavior}
                onChange={(e) => setNewCurrentBehavior(e.target.value)}
                rows={2}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="featureDetails">Feature Details</Label>
              <Textarea
                id="featureDetails"
                placeholder="Detailed description of the feature you'd like to see..."
                value={newFeatureDetails}
                onChange={(e) => setNewFeatureDetails(e.target.value)}
                rows={4}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="whyItMatters">
                Why It Matters <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="whyItMatters"
                placeholder="Why is this feature important to you?"
                value={newWhyItMatters}
                onChange={(e) => setNewWhyItMatters(e.target.value)}
                rows={2}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="category">
                Category <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Select value={newCategory} onValueChange={(v) => setNewCategory(v as FeatureCategory)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="billing">Billing</SelectItem>
                  <SelectItem value="auth">Auth</SelectItem>
                  <SelectItem value="api">API</SelectItem>
                  <SelectItem value="dashboard">Dashboard</SelectItem>
                  <SelectItem value="analytics">Analytics</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="images">
                Images <span className="text-muted-foreground">(optional)</span>
              </Label>
              <div className="flex gap-2">
                <Input
                  id="images"
                  placeholder="Paste image URL (e.g., screenshot, mockup)"
                  value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddImage())}
                />
                <Button type="button" variant="outline" onClick={handleAddImage}>
                  <ImageIcon className="h-4 w-4" />
                </Button>
              </div>
              {newImages.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {newImages.map((img, i) => (
                    <div key={i} className="relative group">
                      <img
                        src={img.url}
                        alt={img.name || `Image ${i + 1}`}
                        className="h-16 w-16 object-cover rounded border"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(i)}
                        className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-destructive text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={createRequest.isPending}>
              {createRequest.isPending ? 'Submitting...' : 'Submit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
