'use client';

import { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTicket, useComments, useUpdateTicket, useDeleteTicket, useMarkAsSpam, useTickets, useTicketNavigation, useTeamMembers, useContactTickets, useMergeTickets, useCategories, useTags, useCreateTag, useBrand, useFieldsByEntity, useAcknowledgeMentionsOnView, useAttachments, useAttachmentUrls, useUploadAttachment, useDeleteAttachment } from '@/lib/hooks';
import { useStatuses } from '@/lib/hooks/use-statuses';
import { StatusBadge, PriorityBadge, TicketHistory, CloseTicketDialog, TicketWatchers, TicketCc } from '@/components/tickets';
import { TicketOrdersSection } from '@/components/ecommerce';
import { TicketEnrichmentSection } from '@/components/enrichment';
import { TicketChatSection } from '@/components/chat/ticket-chat-section';
import { WaitingBadge } from '@/components/chat/waiting-badge';
import { CommentThread, CommentEditor } from '@/components/comments';
import { CompanyCombobox } from '@/components/companies';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { MarkdownContent } from '@/components/ui/markdown-content';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { toast } from 'sonner';
import { TicketStatus, TicketPriority, CloseReason, CLOSE_REASONS, Comment } from '@/types';
import { Trash2, Building2, User, UserX, Ticket, Merge, FolderOpen, Tag, X, Plus, History, Layers, Pencil, Check, Clock, MessageSquare, MoreHorizontal, ChevronDown, Paperclip, FileIcon, Download, ExternalLink, Upload, Loader2, ShieldAlert } from 'lucide-react';
import { formatDateTime } from '@/lib/utils';
import { formatTicketNumber } from '@/lib/ticket-number';
import { readableTextOn, softFill } from '@/lib/soft-color';
import { Pill } from '@/components/tickets/pill';
import { PersonAvatar } from '@/components/person-avatar';
import { getGravatarUrl } from '@/lib/gravatar';
import { ConvertChatButton } from '@/components/chat/convert-chat-button';
import { CustomFieldInput } from '@/components/fields';

/**
 * The quick due dates offered beside a ticket, and the day they land on.
 *
 * All three are built in LOCAL time on purpose. A due date is a promise made
 * to a person inside their own working day: "end of today" has to mean 5pm
 * where the agent is sitting, not 5pm UTC, or an agent in California sets a
 * deadline that has already passed.
 */
function endOfDay(daysFromNow: number) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(17, 0, 0, 0);
  return d;
}

/** The coming Monday at 9am. On a Monday this means a week today, not today. */
function nextWeekMorning() {
  const d = new Date();
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  d.setHours(9, 0, 0, 0);
  return d;
}

/**
 * A `<input type="date">` value for a local date.
 *
 * NOT `toISOString().slice(0, 10)`, which is UTC: west of Greenwich any
 * evening due date reads back as the day before, so the field redrew a
 * different date than the one just saved. The datetime-local field this
 * replaced had exactly that bug, and it drifted the time on every edit.
 */
function toDateInputValue(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function TicketDetailPage() {
  const params = useParams();
  const router = useRouter();
  const brandId = params.brandId as string;
  const ticketId = params.ticketId as string;

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showCloseDialog, setShowCloseDialog] = useState(false);
  const [selectedForMerge, setSelectedForMerge] = useState<string[]>([]);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [tagPopoverOpen, setTagPopoverOpen] = useState(false);
  const [tagInputValue, setTagInputValue] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitleValue, setEditTitleValue] = useState('');
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [editDescriptionValue, setEditDescriptionValue] = useState('');

  const { data: brand } = useBrand(brandId);
  const { data: ticket, isLoading: ticketLoading } = useTicket(brandId, ticketId, { polling: true });
  const { data: comments, isLoading: commentsLoading } = useComments(brandId, ticketId, {
    polling: true,
    live: ticket?.source === 'chat',
  });
  // A live chat reads like a chat; once turned into a ticket it reads like email.
  const liveChat = ticket?.source === 'chat' && !ticket.chatConvertedAt;
  // Chat pane: open on the latest message, and follow new ones unless the
  // agent has scrolled up to read history.
  const chatPaneRef = useRef<HTMLDivElement>(null);
  const chatPaneSeen = useRef(0);
  useEffect(() => {
    const pane = chatPaneRef.current;
    const count = comments?.length ?? 0;
    if (!pane || count === chatPaneSeen.current) return;
    const nearBottom = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 120;
    if (chatPaneSeen.current === 0 || nearBottom) pane.scrollTop = pane.scrollHeight;
    chatPaneSeen.current = count;
  }, [comments?.length, ticket?.source]);
  const { data: ticketsData } = useTickets(brandId, { status: 'open', limit: 100 });
  const { data: teamData } = useTeamMembers({ brandId });
  const updateTicket = useUpdateTicket(brandId, ticketId);
  const deleteTicket = useDeleteTicket(brandId);
  const markAsSpam = useMarkAsSpam(brandId);
  const mergeTickets = useMergeTickets(brandId);
  const { data: contactTicketsData, isLoading: contactTicketsLoading } = useContactTickets(
    brandId,
    ticket?.customerId,
    ticketId
  );
  const otherTickets = contactTicketsData?.data || [];

  // Categories, tags, and statuses
  const { data: categories } = useCategories(brandId);
  const { data: tags } = useTags(brandId);
  const createTag = useCreateTag(brandId);
  const { data: statuses } = useStatuses(brandId);

  // Custom fields
  const { data: ticketFields } = useFieldsByEntity(brandId, 'ticket');

  // Attachments
  const { data: attachments } = useAttachments(brandId, ticketId);
  const attachmentIds = useMemo(() => attachments?.map(a => a.id) || [], [attachments]);
  const { data: attachmentUrls } = useAttachmentUrls(brandId, attachmentIds);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const uploadAttachment = useUploadAttachment(brandId, ticketId);
  const deleteAttachment = useDeleteAttachment(brandId, ticketId);

  // Auto-acknowledge any mentions for this ticket when viewing
  useAcknowledgeMentionsOnView(ticketId);

  // Get active team members for assignment
  const teamMembers = teamData?.members || [];

  // Find prev/next tickets for j/k navigation
  const { prevTicketId, nextTicketId, currentIndex, totalCount } = useMemo(() => {
    const tickets = ticketsData?.data || [];
    const idx = tickets.findIndex(t => t.id === ticketId);
    return {
      prevTicketId: idx > 0 ? tickets[idx - 1].id : null,
      nextTicketId: idx >= 0 && idx < tickets.length - 1 ? tickets[idx + 1].id : null,
      currentIndex: idx >= 0 ? idx + 1 : 0,
      totalCount: tickets.length,
    };
  }, [ticketsData, ticketId]);

  // Navigate to next ticket, or prev, or back to list
  const navigateAfterAction = () => {
    if (nextTicketId) {
      router.push(`/brands/${brandId}/tickets/${nextTicketId}`);
    } else if (prevTicketId) {
      router.push(`/brands/${brandId}/tickets/${prevTicketId}`);
    } else {
      router.push(`/brands/${brandId}`);
    }
  };

  const handleStatusChange = async (status: string) => {
    // If closing, open the dialog to select a reason
    if (status === 'closed') {
      setShowCloseDialog(true);
      return;
    }
    try {
      await updateTicket.mutateAsync({ status: status as TicketStatus });
      toast.success('Status updated');
      // Auto-advance to next ticket when resolved
      if (status === 'resolved') {
        navigateAfterAction();
      }
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleCloseWithReason = async (reason: CloseReason) => {
    try {
      await updateTicket.mutateAsync({ status: 'closed', closeReason: reason });
      toast.success('Ticket closed');
      setShowCloseDialog(false);
      navigateAfterAction();
    } catch {
      toast.error('Failed to close ticket');
    }
  };

  const handlePriorityChange = async (priority: string) => {
    try {
      await updateTicket.mutateAsync({ priority: priority as TicketPriority });
      toast.success('Priority updated');
    } catch {
      toast.error('Failed to update priority');
    }
  };

  const handleCategoryChange = async (categoryId: string) => {
    try {
      await updateTicket.mutateAsync({
        categoryId: categoryId === '' ? null : categoryId
      });
      toast.success(categoryId ? 'Category updated' : 'Category removed');
    } catch {
      toast.error('Failed to update category');
    }
  };

  const handleAddTag = async (tagName: string) => {
    if (!ticket) return;
    const currentTags = ticket.tags?.map(t => t.name) || [];
    if (currentTags.includes(tagName)) return;
    try {
      await updateTicket.mutateAsync({
        tags: [...currentTags, tagName]
      });
      toast.success('Tag added');
      setTagPopoverOpen(false);
      setTagInputValue('');
    } catch {
      toast.error('Failed to add tag');
    }
  };

  const handleCreateAndAddTag = async (tagName: string) => {
    if (!ticket || !tagName.trim()) return;
    const trimmedName = tagName.trim();
    const currentTags = ticket.tags?.map(t => t.name) || [];
    if (currentTags.includes(trimmedName)) {
      toast.error('Tag already added to this ticket');
      return;
    }
    // Check if tag already exists (case-insensitive)
    const existingTag = tags?.find(t => t.name.toLowerCase() === trimmedName.toLowerCase());
    if (existingTag) {
      // Just add the existing tag
      await handleAddTag(existingTag.name);
      return;
    }
    try {
      // Create the new tag first
      await createTag.mutateAsync({ name: trimmedName });
      // Then add it to the ticket
      await updateTicket.mutateAsync({
        tags: [...currentTags, trimmedName]
      });
      toast.success('Tag created and added');
      setTagPopoverOpen(false);
      setTagInputValue('');
    } catch {
      toast.error('Failed to create tag');
    }
  };

  const handleRemoveTag = async (tagName: string) => {
    if (!ticket) return;
    const currentTags = ticket.tags?.map(t => t.name) || [];
    try {
      await updateTicket.mutateAsync({
        tags: currentTags.filter(t => t !== tagName)
      });
      toast.success('Tag removed');
    } catch {
      toast.error('Failed to remove tag');
    }
  };

  const handleAssigneeChange = async (assigneeId: string) => {
    try {
      // Use empty string to unassign, null for API
      await updateTicket.mutateAsync({
        assigneeId: assigneeId === '' ? null : assigneeId
      });
      toast.success(assigneeId ? 'Ticket assigned' : 'Ticket unassigned');
    } catch {
      toast.error('Failed to update assignee');
    }
  };

  // Get member display name and initials
  const getMemberName = (memberId: string) => {
    const member = teamMembers.find(m => m.id === memberId);
    if (!member) return memberId;
    if (member.firstName || member.lastName) {
      return [member.firstName, member.lastName].filter(Boolean).join(' ');
    }
    return member.email;
  };

  const getMemberAvatarUrl = (memberId: string) => {
    const member = teamMembers.find(m => m.id === memberId);
    return member?.avatarUrl || (member?.email ? getGravatarUrl(member.email, 32) : undefined);
  };

  const handleMarkAsSpam = async () => {
    try {
      await markAsSpam.mutateAsync({ ticketId, isSpam: true });
      toast.success('Marked as spam. Future emails from this sender will be auto-spammed.');
      navigateAfterAction();
    } catch {
      toast.error('Failed to mark as spam');
    }
  };

  const handleDelete = async () => {
    try {
      await deleteTicket.mutateAsync(ticketId);
      toast.success('Ticket deleted');
      navigateAfterAction();
    } catch {
      toast.error('Failed to delete ticket');
    }
  };

  const handleStartEditTitle = () => {
    setEditTitleValue(ticket?.title || '');
    setIsEditingTitle(true);
  };

  const handleSaveTitle = async () => {
    if (!editTitleValue.trim()) {
      toast.error('Title cannot be empty');
      return;
    }
    try {
      await updateTicket.mutateAsync({ title: editTitleValue.trim() });
      toast.success('Title updated');
      setIsEditingTitle(false);
    } catch {
      toast.error('Failed to update title');
    }
  };

  const handleCancelEditTitle = () => {
    setIsEditingTitle(false);
  };

  const handleStartEditDescription = () => {
    setEditDescriptionValue(ticket?.body || '');
    setIsEditingDescription(true);
  };

  const handleSaveDescription = async () => {
    try {
      await updateTicket.mutateAsync({ body: editDescriptionValue });
      toast.success('Description updated');
      setIsEditingDescription(false);
    } catch {
      toast.error('Failed to update description');
    }
  };

  const handleCancelEditDescription = () => {
    setIsEditingDescription(false);
    setEditDescriptionValue('');
  };

  // This ticket's company, not the contact's: one person can file for several
  // companies, and changing the contact's would move all their tickets.
  const handleCompanyChange = async (companyId: string | undefined) => {
    try {
      await updateTicket.mutateAsync({ companyId: companyId ?? null });
      toast.success('Ticket company updated');
    } catch {
      toast.error('Failed to update company');
    }
  };

  const handleCustomFieldChange = async (key: string, value: unknown) => {
    if (!ticket) return;
    try {
      const currentCustomFields = ticket.customFields || {};
      await updateTicket.mutateAsync({
        customFields: {
          ...currentCustomFields,
          [key]: value,
        },
      });
      toast.success('Field updated');
    } catch {
      toast.error('Failed to update field');
    }
  };

  const handleFileSelect = useCallback(async (files: FileList) => {
    setIsUploading(true);
    try {
      for (const file of Array.from(files)) {
        await uploadAttachment.mutateAsync(file);
      }
      toast.success(files.length === 1 ? 'File uploaded' : `${files.length} files uploaded`);
    } catch {
      toast.error('Failed to upload file');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [uploadAttachment]);

  const handleDeleteAttachment = useCallback(async (id: string) => {
    try {
      await deleteAttachment.mutateAsync(id);
      toast.success('Attachment deleted');
    } catch {
      toast.error('Failed to delete attachment');
    }
  }, [deleteAttachment]);

  const toggleMergeSelection = (ticketId: string) => {
    setSelectedForMerge((prev) =>
      prev.includes(ticketId)
        ? prev.filter((id) => id !== ticketId)
        : [...prev, ticketId]
    );
  };

  const handleMerge = async () => {
    if (selectedForMerge.length === 0) return;
    try {
      const result = await mergeTickets.mutateAsync({
        targetTicketId: ticketId,
        sourceTicketIds: selectedForMerge,
      });
      toast.success(`Merged ${result.mergedCount} ticket(s) into this ticket`);
      setSelectedForMerge([]);
      setShowMergeDialog(false);
    } catch {
      toast.error('Failed to merge tickets');
    }
  };

  // Enable keyboard shortcuts for navigation and actions
  const { goToPrev, goToNext } = useTicketNavigation(prevTicketId, nextTicketId, brandId, {
    onSpam: handleMarkAsSpam,
    onDelete: () => setShowDeleteDialog(true),
    onResolve: () => handleStatusChange('resolved'),
    onPending: () => handleStatusChange('pending'),
  });

  // Calculate ticket age
  const getTicketAge = () => {
    if (!ticket) return '-';
    const created = new Date(ticket.createdAt);
    const now = new Date();
    const diffMs = now.getTime() - created.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays > 0) return `${diffDays}d ${diffHours % 24}h`;
    const diffMins = Math.floor(diffMs / (1000 * 60)) % 60;
    if (diffHours > 0) return `${diffHours}h ${diffMins}m`;
    return `${diffMins}m`;
  };

  // Calculate last activity time
  const getLastActivity = () => {
    if (!ticket) return '-';
    const updated = new Date(ticket.updatedAt);
    const now = new Date();
    const diffMs = now.getTime() - updated.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  if (ticketLoading) {
    return (
      <div className="flex flex-col min-h-screen">
        <header className="bg-surface-muted flex h-14 items-center justify-between border-b px-4 md:px-6">
          <Skeleton className="h-4 w-48" />
        </header>
        <div className="flex flex-col md:flex-row flex-1">
          <div className="bg-card flex-1 p-4 md:p-6">
            <Skeleton className="h-8 w-64 mb-4" />
            <Skeleton className="h-24 w-full" />
          </div>
          <div className="bg-canvas w-full p-4 md:w-80 md:p-6">
            <Skeleton className="h-4 w-full mb-4" />
            <Skeleton className="h-4 w-full mb-4" />
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="flex flex-col min-h-screen">
        <header className="bg-surface-muted flex h-14 items-center border-b px-4 md:px-6">
          <span className="text-sm text-muted-foreground">Ticket Not Found</span>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center p-6">
          <p className="text-lg font-medium">Ticket not found</p>
          <Button className="mt-4" onClick={() => router.back()}>
            Go Back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen">
      {/* Top bar - Grey background */}
      <header className="bg-surface-muted flex h-14 items-center justify-between border-b px-4 md:px-6">
        <div className="flex items-center gap-2 text-sm">
          <Link
            href={`/brands/${brandId}`}
            className="text-muted-foreground hover:text-foreground hover:underline"
          >
            {brand?.name || 'Brand'} Tickets
          </Link>
          <span className="text-muted-foreground">/</span>
          {/* The brand's own ticket number, not the internal id this used to
              show -- "EDL-1271" is what the customer's email says and what an
              agent would search for. The id stays reachable on hover, since
              it is what the API takes. */}
          <span className="font-medium" title={ticket.id}>
            {formatTicketNumber(brand?.ticketPrefix, ticket.ticketNumber)}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            title="History"
          >
            <Clock className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDeleteDialog(true)}
            title="Delete ticket"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup>
                <DropdownMenuRadioItem value="spam" onClick={handleMarkAsSpam}>
                  Mark as spam
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Title bar - White background */}
      <div className="bg-card flex flex-col justify-between gap-3 border-b px-4 py-3 md:flex-row md:items-center md:px-6 md:py-4">
        <div className="flex-1 min-w-0">
          {isEditingTitle ? (
            <div className="flex items-center gap-2 max-w-2xl">
              <Input
                value={editTitleValue}
                onChange={(e) => setEditTitleValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveTitle();
                  if (e.key === 'Escape') handleCancelEditTitle();
                }}
                className="text-xl md:text-2xl font-bold h-auto py-1"
                autoFocus
              />
              <Button variant="ghost" size="sm" onClick={handleSaveTitle} disabled={updateTicket.isPending}>
                <Check className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="sm" onClick={handleCancelEditTitle}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <>
              <h1
                className="text-xl md:text-2xl font-bold tracking-tight cursor-pointer hover:bg-muted/50 px-2 py-1 -mx-2 rounded group flex items-center gap-2 inline-flex"
                onClick={handleStartEditTitle}
                title="Click to edit title"
              >
                <span className="truncate">{ticket.title}</span>
                <Pencil className="h-4 w-4 opacity-0 group-hover:opacity-50 flex-shrink-0" />
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <WaitingBadge ticket={ticket} />
                {/* Priority badge - clickable */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="hover:opacity-80 transition-opacity">
                      <PriorityBadge priority={ticket.priority || 'normal'} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuLabel>Change priority</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuRadioGroup value={ticket.priority || 'normal'} onValueChange={handlePriorityChange}>
                      <DropdownMenuRadioItem value="low">Low</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="normal">Normal</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="high">High</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="urgent">Urgent</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Time badge */}
                <Pill dot={false} className="bg-warning-soft text-warning-foreground gap-1.5 md:text-sm">
                  <Clock className="h-3 w-3 md:h-3.5 md:w-3.5" />
                  <span>{getTicketAge()}</span>
                  <span className="hidden sm:inline">•</span>
                  <span className="hidden sm:inline">{formatDateTime(ticket.createdAt)}</span>
                </Pill>

                {/* Source indicator */}
                {ticket.source && ticket.source !== 'api' && (
                  <Pill dot={false} className="bg-info-soft text-info capitalize">
                    {ticket.source}
                  </Pill>
                )}

                {/* The address the customer wrote to, from its to:<address> tag */}
                {ticket.tags
                  ?.filter((tag) => tag.name.startsWith('to:'))
                  .map((tag) => (
                    /* Quieter than source or age: for a brand funnelling
                       several mailboxes into one queue this matters, and for
                       everyone else it is noise. */
                    <Pill
                      key={tag.id}
                      dot={false}
                      className="bg-secondary text-muted-foreground"
                    >
                      <span title="The address this email was sent to">to {tag.name.slice(3)}</span>
                    </Pill>
                  ))}
              </div>
            </>
          )}
        </div>

        {/* Right side: Navigation + Status dropdown */}
        <div className="flex items-center gap-2 md:gap-4 flex-shrink-0">
          {/* Prev/Next navigation - hidden on mobile */}
          {totalCount > 0 && (
            <div className="bg-card hidden items-center rounded-lg border md:flex">
              <Button
                variant="ghost"
                size="sm"
                onClick={goToPrev}
                disabled={!prevTicketId}
                title="Previous ticket (K)"
                className="px-3 rounded-r-none border-r"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
              </Button>
              <span className="text-sm text-muted-foreground px-4">
                {currentIndex} / {totalCount}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={goToNext}
                disabled={!nextTicketId}
                title="Next ticket (J)"
                className="px-3 rounded-l-none border-l"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </Button>
            </div>
          )}

          {/* Status dropdown - Colored pill style */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              {(() => {
                // Get status info - always use ticket.status key as source of truth
                // statusRef may be stale after status updates, so use defaults before statusRef
                const statusKey = ticket.status || 'open';
                const statusFromList = statuses?.find(s => s.key === statusKey);
                const defaultColors: Record<string, string> = {
                  open: '#3b82f6',
                  pending: '#f59e0b',
                  resolved: '#22c55e',
                  closed: '#22c55e',
                };
                const defaultNames: Record<string, string> = {
                  open: 'Open',
                  pending: 'Pending',
                  resolved: 'Resolved',
                  closed: 'Closed',
                };
                // Priority: statusFromList > defaults by key > statusRef (for custom statuses only)
                const statusColor = statusFromList?.color || defaultColors[statusKey] || ticket.statusRef?.color || '#3b82f6';
                const statusName = statusFromList?.name || defaultNames[statusKey] || ticket.statusRef?.name || (statusKey.charAt(0).toUpperCase() + statusKey.slice(1));

                return (
                  /* The fill is the brand's own status colour, so the text
                     cannot be assumed white: on the amber used for "pending"
                     that is 2.1:1. readableTextOn picks whichever of black or
                     white is legible on this particular fill. */
                  <Button
                    className="rounded-full px-4 hover:opacity-90"
                    size="sm"
                    style={{ backgroundColor: statusColor, color: readableTextOn(statusColor) }}
                  >
                    <Check className="h-4 w-4 mr-1.5" />
                    {statusName}
                    <ChevronDown className="h-4 w-4 ml-1.5" />
                  </Button>
                );
              })()}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Change status</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup value={ticket.status || 'open'} onValueChange={handleStatusChange}>
                {/* Switched-off statuses are refused by the API, so they are not
                    offered -- except the one the ticket already has, so its
                    current value still shows as selected. */}
                {statuses
                  ?.filter((s) => s.isActive || s.key === ticket.status)
                  .map((s) => (
                  <DropdownMenuRadioItem key={s.id} value={s.key} disabled={!s.isActive}>
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      {s.name}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
                {!statuses?.length && (
                  <>
                    <DropdownMenuRadioItem value="open">Open</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="pending">Pending</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="resolved">Resolved</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="closed">Closed</DropdownMenuRadioItem>
                  </>
                )}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Main content area - Two columns (stacks on mobile) */}
      <div className="flex flex-col md:flex-row flex-1 overflow-auto">
        {/* Left column - White background */}
        <div className="bg-card flex-1 space-y-6 overflow-visible p-4 md:overflow-auto md:p-6">
          {/* Description */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle>Description</CardTitle>
                {!isEditingDescription ? (
                  <Button variant="ghost" size="sm" onClick={handleStartEditDescription}>
                    Edit
                  </Button>
                ) : (
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={handleCancelEditDescription}>
                      <X className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={handleSaveDescription} disabled={updateTicket.isPending}>
                      <Check className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {isEditingDescription ? (
                <textarea
                  value={editDescriptionValue}
                  onChange={(e) => setEditDescriptionValue(e.target.value)}
                  placeholder="Enter description..."
                  className="flex min-h-[150px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                  autoFocus
                />
              ) : ticket.body ? (
                <MarkdownContent content={ticket.body} showSourceToggle brandId={brandId} />
              ) : (
                <p className="text-muted-foreground">No description provided</p>
              )}
            </CardContent>
          </Card>

          {/* Attachments */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Paperclip className="h-4 w-4" />
                  <CardTitle>Attachments{attachments && attachments.length > 0 ? ` (${attachments.length})` : ''}</CardTitle>
                </div>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => e.target.files && handleFileSelect(e.target.files)}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                  >
                    {isUploading ? (
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4 mr-1.5" />
                    )}
                    Add
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {attachments && attachments.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {attachments.map((attachment) => {
                    const urlInfo = attachmentUrls?.[attachment.id];
                    const isImage = attachment.contentType.startsWith('image/');
                    const formatFileSize = (bytes: number) => {
                      if (bytes < 1024) return `${bytes} B`;
                      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
                      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
                    };

                    return (
                      <div key={attachment.id} className="border rounded-lg overflow-hidden bg-muted/30">
                        {isImage && urlInfo?.url ? (
                          <a href={urlInfo.url} target="_blank" rel="noopener noreferrer" className="block">
                            <div className="aspect-video bg-muted flex items-center justify-center overflow-hidden">
                              <img
                                src={urlInfo.url}
                                alt={attachment.filename}
                                className="object-cover w-full h-full hover:opacity-90 transition-opacity"
                              />
                            </div>
                          </a>
                        ) : (
                          <div className="aspect-video bg-muted flex items-center justify-center">
                            <FileIcon className="h-8 w-8 text-muted-foreground" />
                          </div>
                        )}
                        <div className="p-2 space-y-1">
                          <p className="text-xs font-medium truncate" title={attachment.filename}>
                            {attachment.filename}
                          </p>
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>{formatFileSize(attachment.size)}</span>
                            <div className="flex items-center gap-1">
                              {urlInfo?.url && (
                                <button
                                  onClick={async (e) => {
                                    e.preventDefault();
                                    try {
                                      const response = await fetch(urlInfo.url);
                                      const blob = await response.blob();
                                      const url = URL.createObjectURL(blob);
                                      const a = document.createElement('a');
                                      a.href = url;
                                      a.download = attachment.filename;
                                      document.body.appendChild(a);
                                      a.click();
                                      document.body.removeChild(a);
                                      URL.revokeObjectURL(url);
                                    } catch {
                                      // Fallback to opening in new tab
                                      window.open(urlInfo.url, '_blank');
                                    }
                                  }}
                                  className="hover:text-foreground transition-colors"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => handleDeleteAttachment(attachment.id)}
                                className="hover:text-destructive transition-colors"
                                title="Delete attachment"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No attachments</p>
              )}
            </CardContent>
          </Card>

          {/* Activity / Comments */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <CardTitle>Activity</CardTitle>
              <ConvertChatButton brandId={brandId} ticket={ticket} />
            </CardHeader>
            <CardContent className="space-y-4">
              {/* A chat reads top to bottom with the reply box under the latest
                  message; email keeps the composer on top. */}
              {!liveChat && (
                <>
                  <CommentEditor brandId={brandId} ticketId={ticketId} />
                  <Separator />
                </>
              )}
              <div
                ref={liveChat ? chatPaneRef : undefined}
                className={liveChat ? 'max-h-[60vh] overflow-y-auto pr-1' : undefined}
              >
                <CommentThread order={liveChat ? 'oldest' : 'newest'} comments={(() => {
                  // A converted chat's body is the agent's write-up, placed
                  // where the chat became a ticket; the visitor's first
                  // message is already a comment.
                  const converted = ticket.source === 'chat' && ticket.chatConvertedAt;
                  const ticketBodyComment: Comment | null = !ticket.body ? null : converted ? {
                    id: 'ticket-body',
                    ticketId: ticket.id,
                    authorId: undefined,
                    authorType: 'AGENT',
                    body: ticket.body,
                    metadata: { isTicketBody: true, isConvertedDescription: true },
                    createdAt: ticket.chatConvertedAt!,
                    updatedAt: ticket.chatConvertedAt!,
                  } : {
                    id: 'ticket-body',
                    ticketId: ticket.id,
                    authorId: ticket.customerId,
                    authorType: 'CUSTOMER',
                    body: ticket.body,
                    metadata: { isTicketBody: true },
                    createdAt: ticket.createdAt,
                    updatedAt: ticket.createdAt,
                  };
                  return ticketBodyComment
                    ? [ticketBodyComment, ...(comments || [])]
                    : (comments || []);
                })()} isLoading={commentsLoading} brandId={brandId} customer={ticket.customer} teamMembers={teamMembers} />
              </div>
              {liveChat && (
                <>
                  <Separator />
                  <CommentEditor brandId={brandId} ticketId={ticketId} chat />
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right sidebar - Grey background (full width on mobile) */}
        <div className="bg-canvas w-full space-y-6 overflow-visible border-t p-4 md:w-80 md:overflow-auto md:border-t-0 md:border-l md:p-6">
          {/* Contact Section */}
          {ticket.customer && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <User className="h-4 w-4" />
                Contact
              </div>
              <div className="flex items-center gap-3">
                <PersonAvatar
                  size="lg"
                  name={ticket.customer.name || ticket.customer.email}
                  imageUrl={ticket.customer.avatarUrl || getGravatarUrl(ticket.customer.email, 40)}
                />
                <div className="flex-1 min-w-0">
                  <Link
                    href={`/brands/${brandId}/contacts/${ticket.customer.id}`}
                    className="font-medium hover:underline block truncate"
                  >
                    {ticket.customer.name || 'Unknown'}
                  </Link>
                  <p className="text-sm text-muted-foreground truncate">{ticket.customer.email}</p>
                </div>
              </div>
            </div>
          )}

          {/* The sender's own domain disowned this email (DMARC fail), so the
              From line -- and the contact, enrichment and rules built on it --
              may be someone else. Never shown as "verified": see sender-auth.ts. */}
          {ticket.senderAuth === 'fail' && (
            <div
              role="note"
              className="border-warning/40 bg-warning-soft flex gap-2 rounded-md border p-3 text-xs"
            >
              <ShieldAlert className="text-warning-foreground mt-px h-4 w-4 shrink-0" />
              <p>
                <span className="font-medium">Sender not verified.</span> The sender&apos;s email
                domain says it did not send this message, so the From address may be forged.
                Check before sharing account details or acting on the request.
              </p>
            </div>
          )}

          {/* Company: the ticket's own, which can differ from the contact's */}
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm">
              <Building2 className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">Company:</span>
              <CompanyCombobox
                brandId={brandId}
                value={ticket.companyId ?? undefined}
                companyName={ticket.company?.name}
                onChange={handleCompanyChange}
                disabled={updateTicket.isPending}
                placeholder="Set company..."
                variant="inline"
              />
            </div>
            {ticket.customer?.company && ticket.customer.companyId !== ticket.companyId && (
              <p className="text-xs text-muted-foreground pl-6">
                Contact&apos;s company:{' '}
                <Link href={`/brands/${brandId}/companies/${ticket.customer.company.id}`} className="hover:underline">
                  {ticket.customer.company.name}
                </Link>
              </p>
            )}
          </div>

          <Separator />

          {/* CC: copied on every customer email about this ticket */}
          <TicketCc
            cc={ticket.cc ?? []}
            requesterEmail={ticket.customer?.email ?? (ticket.customFields?.requesterEmail as string | undefined)}
            disabled={updateTicket.isPending}
            onChange={(cc) => updateTicket.mutateAsync({ cc })}
          />

          <Separator />

          {/* Assignee Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <User className="h-4 w-4" />
              Assignee
            </div>
            {ticket.assigneeId ? (
              <div className="flex items-center gap-2">
                <PersonAvatar
                  name={getMemberName(ticket.assigneeId)}
                  imageUrl={getMemberAvatarUrl(ticket.assigneeId)}
                />
                <span className="text-sm">{getMemberName(ticket.assigneeId)}</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-muted-foreground">
                <UserX className="h-5 w-5" />
                <span className="text-sm">Unassigned</span>
              </div>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="link" size="sm" className="h-auto p-0 text-sm">
                  Change assignee
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Assign to</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup value={ticket.assigneeId || ''} onValueChange={handleAssigneeChange}>
                  <DropdownMenuRadioItem value="">
                    <span className="flex items-center gap-1.5">
                      <UserX className="h-3.5 w-3.5" />
                      Unassigned
                    </span>
                  </DropdownMenuRadioItem>
                  {teamMembers.map((member) => (
                    <DropdownMenuRadioItem key={member.id} value={member.id}>
                      <span className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5" />
                        {member.firstName || member.lastName
                          ? [member.firstName, member.lastName].filter(Boolean).join(' ')
                          : member.email}
                      </span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <Separator />

          {/* Due Date Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Clock className="h-4 w-4" />
              Due date
              {ticket.dueAt && (
                <button
                  type="button"
                  className="text-brand hover:text-brand-strong ml-auto text-xs font-normal"
                  onClick={async () => {
                    try {
                      await updateTicket.mutateAsync({ dueAt: null });
                      toast.success('Due date cleared');
                    } catch {
                      toast.error('Failed to clear due date');
                    }
                  }}
                >
                  Clear
                </button>
              )}
            </div>
            {ticket.dueAt ? (() => {
              const isOverdue = new Date(ticket.dueAt) < new Date();
              const isDueSoon = !isOverdue && new Date(ticket.dueAt).getTime() - Date.now() < 24 * 60 * 60 * 1000;
              return (
                <div className={`flex items-center gap-2 px-3 py-2 rounded-md border ${
                  isOverdue ? 'bg-danger-soft border-danger/25' : isDueSoon ? 'bg-warning-soft border-warning/25' : 'bg-success-soft border-success/25'
                }`}>
                  <Clock className={`h-4 w-4 ${isOverdue ? 'text-danger' : isDueSoon ? 'text-warning-foreground' : 'text-success-foreground'}`} />
                  <div>
                    <span className={`text-sm font-medium ${isOverdue ? 'text-danger' : isDueSoon ? 'text-warning-foreground' : 'text-success-foreground'}`}>
                      {isOverdue ? 'Overdue' : isDueSoon ? 'Due soon' : 'On track'}
                    </span>
                    <p className="text-xs text-muted-foreground">{formatDateTime(ticket.dueAt)}</p>
                  </div>
                </div>
              );
            })() : null}
            {/* Quick dates rather than a date field. Setting a deadline is a
                decision about this week, not an act of data entry, and the four
                answers below cover nearly every one of them. "Pick date" is a
                real date input wearing the same chip -- the picker is still
                there for the rare exact day, it just isn't the default thing
                anyone has to read and parse. */}
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                ['Today', () => endOfDay(0)],
                ['Tomorrow', () => endOfDay(1)],
                ['Next week', nextWeekMorning],
              ] as const).map(([label, when]) => (
                <button
                  key={label}
                  type="button"
                  className="border-border-strong hover:bg-secondary rounded-md border px-2.5 py-1 text-xs transition-colors"
                  onClick={async () => {
                    try {
                      await updateTicket.mutateAsync({ dueAt: when().toISOString() });
                      toast.success('Due date updated');
                    } catch {
                      toast.error('Failed to update due date');
                    }
                  }}
                >
                  {label}
                </button>
              ))}
              {/* The input is visually hidden rather than `display: none` so it
                  stays focusable and reachable by keyboard and screen reader --
                  a label wrapping a hidden input is otherwise a button nobody
                  but a mouse can press. */}
              <label className="border-border-strong hover:bg-secondary focus-within:ring-brand/40 cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors focus-within:ring-2">
                Pick date
                <input
                  type="date"
                  className="sr-only"
                  aria-label="Pick a due date"
                  value={ticket.dueAt ? toDateInputValue(new Date(ticket.dueAt)) : ''}
                  onChange={async (e) => {
                    if (!e.target.value) return;
                    try {
                      // 17:00 local, the same end-of-day the chips use, so a
                      // date picked here and a date chipped here mean the same
                      // thing.
                      const picked = new Date(`${e.target.value}T17:00:00`);
                      await updateTicket.mutateAsync({ dueAt: picked.toISOString() });
                      toast.success('Due date updated');
                    } catch {
                      toast.error('Failed to update due date');
                    }
                  }}
                />
              </label>
            </div>
          </div>

          <Separator />

          {/* Watchers Section */}
          <TicketWatchers brandId={brandId} ticketId={ticketId} />

          <Separator />

          {/* Activity Status */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Clock className="h-4 w-4" />
              Activity Status
            </div>
            <div className="bg-surface-muted flex items-center gap-2 rounded-md border px-3 py-2">
              <Clock className="text-subtle h-4 w-4" />
              <span className="text-sm">Last update: {getLastActivity()}</span>
            </div>
          </div>

          <Separator />

          {/* Time Tracking */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Clock className="h-4 w-4" />
              Time Tracking
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <MessageSquare className="h-4 w-4" />
                  First Response
                </span>
                <span className="text-subtle font-medium">-</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <Clock className="h-4 w-4" />
                  Ticket Age
                </span>
                <span className="font-medium">{getTicketAge()}</span>
              </div>
            </div>
          </div>

          <Separator />

          {/* Details Section */}
          <div className="space-y-3">
            <div className="text-sm font-medium text-muted-foreground">Details</div>

            {/* Category */}
            {categories && categories.length > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <FolderOpen className="h-3.5 w-3.5" />
                  Category
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="h-auto py-0.5 px-1.5">
                      {ticket.category ? (
                        <span className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: ticket.category.color || '#6366f1' }}
                          />
                          {ticket.category.name}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">None</span>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Set category</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuRadioGroup value={ticket.categoryId || ''} onValueChange={handleCategoryChange}>
                      <DropdownMenuRadioItem value="">
                        <span className="text-muted-foreground">No category</span>
                      </DropdownMenuRadioItem>
                      {categories.map((cat) => (
                        <DropdownMenuRadioItem key={cat.id} value={cat.id}>
                          <span className="flex items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: cat.color || '#6366f1' }}
                            />
                            {cat.name}
                          </span>
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}

            {/* Tags */}
            {tags && (
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm text-muted-foreground flex items-center gap-1 pt-0.5">
                  <Tag className="h-3.5 w-3.5" />
                  Tags
                </span>
                <div className="flex flex-wrap gap-1 justify-end">
                  {ticket.tags && ticket.tags.length > 0 ? (
                    ticket.tags.map((tag) => (
                      <span
                        key={tag.id}
                        className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-medium"
                        style={softFill(tag.color || '#6366f1') ?? undefined}
                      >
                        {tag.name}
                        <button onClick={() => handleRemoveTag(tag.name)} className="hover:opacity-70">
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))
                  ) : null}
                  <Popover open={tagPopoverOpen} onOpenChange={setTagPopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-5 w-5 p-0">
                        <Plus className="h-3 w-3" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-56 p-0" align="end">
                      <Command>
                        <CommandInput
                          placeholder="Search or create tag..."
                          value={tagInputValue}
                          onValueChange={setTagInputValue}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && tagInputValue.trim()) {
                              e.preventDefault();
                              handleCreateAndAddTag(tagInputValue);
                            }
                          }}
                        />
                        <CommandList>
                          <CommandEmpty>
                            {tagInputValue.trim() ? (
                              <button
                                className="flex w-full items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent rounded cursor-pointer"
                                onClick={() => handleCreateAndAddTag(tagInputValue)}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Create &quot;{tagInputValue.trim()}&quot;
                              </button>
                            ) : (
                              <span className="text-muted-foreground">No tags found</span>
                            )}
                          </CommandEmpty>
                          <CommandGroup>
                            {tags
                              .filter(t => !ticket.tags?.some(tt => tt.id === t.id))
                              .map((tag) => (
                                <CommandItem key={tag.id} value={tag.name} onSelect={() => handleAddTag(tag.name)}>
                                  <span
                                    className="h-2.5 w-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: tag.color || '#6366f1' }}
                                  />
                                  {tag.name}
                                </CommandItem>
                              ))}
                            {tagInputValue.trim() &&
                              !tags.some(t => t.name.toLowerCase() === tagInputValue.trim().toLowerCase()) && (
                                <CommandItem
                                  value={`create-${tagInputValue}`}
                                  onSelect={() => handleCreateAndAddTag(tagInputValue)}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Create &quot;{tagInputValue.trim()}&quot;
                                </CommandItem>
                              )}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            )}

            <Separator />

            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Created</span>
              <span>{formatDateTime(ticket.createdAt)}</span>
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Updated</span>
              <span>{formatDateTime(ticket.updatedAt)}</span>
            </div>

            {ticket.status === 'closed' && ticket.closeReason && (
              <>
                <Separator />
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Close reason</span>
                  <span>{CLOSE_REASONS.find(r => r.value === ticket.closeReason)?.label || ticket.closeReason}</span>
                </div>
              </>
            )}
          </div>

          {/* Custom Fields */}
          {ticketFields && ticketFields.filter(f => f.showInDetail !== false).length > 0 && (
            <>
              <Separator />
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Layers className="h-4 w-4" />
                  Custom Fields
                </div>
                <div className="space-y-4">
                  {ticketFields
                    .filter(f => f.showInDetail !== false)
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((field) => {
                      const customFields = ticket.customFields as Record<string, unknown> || {};
                      return (
                        <CustomFieldInput
                          key={field.key}
                          field={field}
                          value={customFields[field.key]}
                          onChange={(value) => handleCustomFieldChange(field.key, value)}
                        />
                      );
                    })}
                </div>
              </div>
            </>
          )}

          {/* Other tickets from this contact */}
          {ticket.customer && otherTickets.length > 0 && (
            <>
              <Separator />
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <Ticket className="h-4 w-4" />
                    Other Tickets
                  </div>
                  {selectedForMerge.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setShowMergeDialog(true)}
                      className="h-7 text-xs"
                    >
                      <Merge className="h-3 w-3 mr-1" />
                      Merge ({selectedForMerge.length})
                    </Button>
                  )}
                </div>
                {contactTicketsLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                  </div>
                ) : (
                  <div className="space-y-2">
                    {otherTickets.map((t) => (
                      <div
                        key={t.id}
                        className="hover:bg-surface-muted -mx-2 flex items-start gap-2 rounded p-2 transition-colors"
                      >
                        <Checkbox
                          checked={selectedForMerge.includes(t.id)}
                          onCheckedChange={() => toggleMergeSelection(t.id)}
                          className="mt-1"
                        />
                        <Link href={`/brands/${brandId}/tickets/${t.id}`} className="flex-1 min-w-0">
                          <div className="flex items-start gap-2">
                            <StatusBadge status={t.status || 'open'} statusRef={t.statusRef} className="mt-0.5 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium truncate">{t.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {formatDateTime(t.createdAt)}
                              </p>
                            </div>
                          </div>
                        </Link>
                      </div>
                    ))}
                    {contactTicketsData?.pagination?.hasMore && (
                      <Link
                        href={`/brands/${brandId}/contacts/${ticket.customer.id}`}
                        className="block text-xs text-primary hover:underline pt-1"
                      >
                        View all tickets →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Chat visitor: presence and what they told us */}
          <TicketChatSection
            brandId={brandId}
            ticketId={ticketId}
            isChat={ticket.source === 'chat'}
            converted={!!ticket.chatConvertedAt}
          />

          {/* Context from the brand's enrichment endpoint */}
          <TicketEnrichmentSection
            brandId={brandId}
            ticketId={ticketId}
            enrichment={ticket.enrichment}
            enrichedAt={ticket.enrichedAt}
          />

          {/* Orders */}
          <TicketOrdersSection brandId={brandId} ticketId={ticketId} />

          {/* Ticket History */}
          <Separator />
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <History className="h-4 w-4" />
              History
            </div>
            <TicketHistory brandId={brandId} ticketId={ticketId} />
          </div>
        </div>
      </div>

      {/* Dialogs */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Ticket</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this ticket? This action cannot be undone and will permanently remove the ticket along with all its comments and attachments.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showMergeDialog} onOpenChange={setShowMergeDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Merge Tickets</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to merge {selectedForMerge.length} ticket(s) into this ticket?
              <br /><br />
              This will:
              <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Move all comments and attachments to this ticket</li>
                <li>Close the merged tickets with a reference note</li>
                <li>Add merge history to this ticket</li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleMerge} disabled={mergeTickets.isPending}>
              {mergeTickets.isPending ? 'Merging...' : 'Merge Tickets'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CloseTicketDialog
        open={showCloseDialog}
        onOpenChange={setShowCloseDialog}
        ticketCount={1}
        onConfirm={handleCloseWithReason}
        isProcessing={updateTicket.isPending}
      />
    </div>
  );
}
