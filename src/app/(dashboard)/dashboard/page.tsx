'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  useDashboardTicketsPaged,
  useDashboardStats,
  useBrands,
  useBrandGroupFilters,
  useTeamMembers,
} from '@/lib/hooks';
import { useQueueGrouping, useQueueLayout } from '@/lib/ui-prefs';
import { QueueList } from '@/components/tickets/queue-list';
import { groupQueue } from '@/components/tickets/queue-groups';
import { useAuth } from '@/providers';
import { DashboardTicketFilters, TicketFilters as TicketFiltersType } from '@/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { TicketFilters } from '@/components/tickets/ticket-filters';
import { CreateTicketDialog } from '@/components/tickets/create-ticket-dialog';
import { StatusBadge } from '@/components/tickets/status-badge';
import { PriorityBadge } from '@/components/tickets/priority-badge';
import { StatusTabs, MetricChip } from '@/components/tickets/status-tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { getGravatarUrl } from '@/lib/gravatar';
import { formatTimeAgo, formatDateTime, cn } from '@/lib/utils';
import { BrandTile } from '@/components/brand-tile';
import { formatTicketNumber } from '@/lib/ticket-number';
import { toast } from 'sonner';
import {
  Plus,
  RefreshCw,
  MessageSquare,
  Timer,
  Settings2,
  Rows3,
  Table as TableIcon,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  GripVertical,
  ChevronDown,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

type ViewType = 'all' | 'mine' | 'unassigned';

/**
 * What each queue is called and what it holds.
 *
 * All three queues are this one page under a `?view=` parameter, and the page
 * used to be headed "Tickets" in every one of them -- so the only thing that
 * said which queue you were looking at was the highlight in the sidebar, which
 * is gone the moment the rail is collapsed or the window is narrow.
 */
const VIEW_HEADINGS: Record<ViewType, { title: string; description: string }> = {
  all: {
    title: 'All active',
    description: 'Open and pending tickets across all brands.',
  },
  mine: {
    title: 'My tickets',
    description: 'Tickets assigned to you.',
  },
  unassigned: {
    title: 'Unassigned',
    description: 'Tickets nobody has picked up yet.',
  },
};


// Column definitions for global dashboard (matching brand view + brand column)
interface DashboardColumnDef {
  key: string;
  label: string;
  defaultVisible: boolean;
}

const DASHBOARD_COLUMNS: DashboardColumnDef[] = [
  { key: 'brand', label: 'Brand', defaultVisible: true },
  { key: 'ticketNumber', label: '#', defaultVisible: false },
  { key: 'subject', label: 'Subject', defaultVisible: true },
  { key: 'status', label: 'Status', defaultVisible: true },
  { key: 'priority', label: 'Priority', defaultVisible: true },
  { key: 'customer', label: 'Contact', defaultVisible: true },
  { key: 'company', label: 'Company', defaultVisible: false },
  { key: 'assignee', label: 'Assignee', defaultVisible: false },
  { key: 'category', label: 'Category', defaultVisible: false },
  { key: 'created', label: 'Created', defaultVisible: true },
  { key: 'updated', label: 'Updated', defaultVisible: false },
  { key: 'createdAge', label: 'Age', defaultVisible: false },
  { key: 'updatedAge', label: 'Last Activity', defaultVisible: false },
];

interface DashboardColumnSettings {
  visible: string[];
  order: string[];
}

const DASHBOARD_COLUMNS_STORAGE_KEY = 'dispatch-dashboard-columns-v2';

function getDefaultColumnSettings(): DashboardColumnSettings {
  return {
    visible: DASHBOARD_COLUMNS.filter(c => c.defaultVisible).map(c => c.key),
    order: DASHBOARD_COLUMNS.map(c => c.key),
  };
}

// Sortable column item for the settings dropdown
function SortableDashboardColumnItem({
  column,
  isVisible,
  onToggle,
}: {
  column: DashboardColumnDef;
  isVisible: boolean;
  onToggle: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: column.key });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-2 px-2 py-1.5 hover:bg-accent rounded-sm"
    >
      <button
        className="cursor-grab touch-none"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4 text-muted-foreground" />
      </button>
      <Switch
        checked={isVisible}
        onCheckedChange={onToggle}
        className="scale-75"
      />
      <span className="text-sm flex-1">{column.label}</span>
    </div>
  );
}
const DASHBOARD_SORT_STORAGE_KEY = 'dispatch-dashboard-sort';

type SortDirection = 'asc' | 'desc' | null;

interface SortState {
  column: string | null;
  direction: SortDirection;
}

// Map dashboard column keys to API sort field names
const DASHBOARD_COLUMN_TO_API_SORT: Record<string, string> = {
  ticketNumber: 'ticketNumber',
  subject: 'title',
  status: 'status',
  priority: 'priority',
  customer: 'customer',
  company: 'company',
  assignee: 'assignee',
  category: 'category',
  created: 'createdAt',
  updated: 'updatedAt',
  createdAge: 'createdAt',
  updatedAge: 'updatedAt',
  dueAt: 'dueAt',
};

/**
 * The two-or-three-way toggles in the toolbar.
 *
 * A pair of buttons rather than a `<select>`: both options are worth seeing
 * without opening anything, and which one is on is the thing being read.
 */
function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (next: T) => void;
  options: Array<{ value: T; label: string; icon?: React.ComponentType<{ className?: string }> }>;
  label: string;
}) {
  return (
    <div className="bg-surface-muted inline-flex items-center gap-0.5 rounded-lg border p-0.5" role="group" aria-label={label}>
      {options.map((option) => {
        const Icon = option.icon;
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={on}
            title={option.label}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              on
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {Icon && <Icon className="h-3.5 w-3.5" />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '-';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / 1440)}d`;
}


export default function DashboardPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { data: brands } = useBrands();
  const { data: brandGroups } = useBrandGroupFilters();
  const { data: teamMembersData } = useTeamMembers();
  const teamMembers = teamMembersData?.members;

  // Column settings state (visibility + order)
  const [columnSettings, setColumnSettings] = useState<DashboardColumnSettings>(() => {
    if (typeof window === 'undefined') return getDefaultColumnSettings();
    try {
      const saved = localStorage.getItem(DASHBOARD_COLUMNS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as DashboardColumnSettings;
        // Ensure any new columns get added to the order
        const allKeys = DASHBOARD_COLUMNS.map(c => c.key);
        const missingKeys = allKeys.filter(k => !parsed.order.includes(k));
        if (missingKeys.length > 0) {
          parsed.order = [...parsed.order, ...missingKeys];
        }
        return parsed;
      }
    } catch {}
    return getDefaultColumnSettings();
  });

  const saveColumnSettings = useCallback((settings: DashboardColumnSettings) => {
    setColumnSettings(settings);
    try {
      localStorage.setItem(DASHBOARD_COLUMNS_STORAGE_KEY, JSON.stringify(settings));
    } catch {}
  }, []);

  const toggleColumn = useCallback((key: string) => {
    setColumnSettings(prev => {
      const isVisible = prev.visible.includes(key);
      const newSettings = {
        ...prev,
        visible: isVisible
          ? prev.visible.filter(k => k !== key)
          : [...prev.visible, key],
      };
      try {
        localStorage.setItem(DASHBOARD_COLUMNS_STORAGE_KEY, JSON.stringify(newSettings));
      } catch {}
      return newSettings;
    });
  }, []);

  // DnD sensors for column reordering
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleColumnDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setColumnSettings(prev => {
      const oldIndex = prev.order.indexOf(active.id as string);
      const newIndex = prev.order.indexOf(over.id as string);
      const newSettings = {
        ...prev,
        order: arrayMove(prev.order, oldIndex, newIndex),
      };
      try {
        localStorage.setItem(DASHBOARD_COLUMNS_STORAGE_KEY, JSON.stringify(newSettings));
      } catch {}
      return newSettings;
    });
  }, []);

  // Build ordered column definitions for the dropdown and table
  const orderedColumns = useMemo(() => {
    return columnSettings.order
      .map(key => DASHBOARD_COLUMNS.find(c => c.key === key))
      .filter((c): c is DashboardColumnDef => !!c);
  }, [columnSettings.order]);

  // Visible columns in display order
  const visibleColumnDefs = useMemo(() => {
    return orderedColumns.filter(c => columnSettings.visible.includes(c.key));
  }, [orderedColumns, columnSettings.visible]);

  // Sort state
  const [sortState, setSortState] = useState<SortState>(() => {
    if (typeof window === 'undefined') return { column: null, direction: null };
    try {
      const stored = localStorage.getItem(DASHBOARD_SORT_STORAGE_KEY);
      if (stored) return JSON.parse(stored) as SortState;
    } catch {}
    return { column: null, direction: null };
  });

  const handleSort = useCallback((column: string) => {
    setSortState(prev => {
      let next: SortState;
      if (prev.column !== column) {
        next = { column, direction: 'asc' };
      } else if (prev.direction === 'asc') {
        next = { column, direction: 'desc' };
      } else {
        next = { column: null, direction: null };
      }
      try {
        localStorage.setItem(DASHBOARD_SORT_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Sort icon component
  const SortIcon = ({ column }: { column: string }) => {
    if (sortState.column !== column) {
      return <ArrowUpDown className="ml-1 h-3 w-3 opacity-50" />;
    }
    if (sortState.direction === 'asc') {
      return <ArrowUp className="ml-1 h-3 w-3" />;
    }
    return <ArrowDown className="ml-1 h-3 w-3" />;
  };

  // Parse URL params
  const view = (searchParams.get('view') || 'all') as ViewType;
  const [layout, setLayout] = useQueueLayout(view);
  const [grouping, setGrouping] = useQueueGrouping();
  const status = searchParams.get('status') || undefined;
  const priority = searchParams.get('priority') || undefined;
  const search = searchParams.get('search') || undefined;
  const brandsParam = searchParams.get('brands');
  const selectedBrands = brandsParam ? brandsParam.split(',').filter(Boolean) : [];
  // A brand group, kept as its id so the filter follows edits to the group.
  const groupParam = searchParams.get('group') || undefined;

  /**
   * The query string as it will be, not as it was last rendered.
   *
   * `searchParams` only catches up after Next has navigated, so two updates in
   * one handler both built on the state before either -- and the second won
   * outright. Clear filters is exactly that: it drops the status, priority and
   * search, then clears the brands, and the brand push put the other three
   * straight back. The button did nothing, visibly, every time.
   */
  const pending = useRef<URLSearchParams | null>(null);

  useEffect(() => {
    pending.current = new URLSearchParams(searchParams.toString());
  }, [searchParams]);

  const updateUrlParams = useCallback(
    (updates: Record<string, string | undefined>) => {
      const current = pending.current ?? new URLSearchParams(searchParams.toString());
      Object.entries(updates).forEach(([key, value]) => {
        if (value) {
          current.set(key, value);
        } else {
          current.delete(key);
        }
      });
      pending.current = current;
      router.push(`/dashboard?${current.toString()}`);
    },
    [searchParams, router]
  );

  // Handle filter changes from TicketFilters component
  const handleFiltersChange = useCallback(
    (newFilters: TicketFiltersType) => {
      updateUrlParams({
        status: newFilters.status,
        priority: newFilters.priority,
        search: newFilters.search,
      });
    },
    [updateUrlParams]
  );

  // Handle brand filter changes. A group and hand-picked brands are
  // alternatives: picking one clears the other.
  const handleBrandFilterChange = useCallback(
    (brandIds: string[]) => {
      updateUrlParams({
        brands: brandIds.length > 0 ? brandIds.join(',') : undefined,
        ...(brandIds.length > 0 && { group: undefined }),
      });
    },
    [updateUrlParams]
  );

  const handleGroupFilterChange = useCallback(
    (groupId: string | undefined) => {
      updateUrlParams({ group: groupId, ...(groupId && { brands: undefined }) });
    },
    [updateUrlParams]
  );

  // Current filters for TicketFilters component
  const currentFilters: TicketFiltersType = useMemo(
    () => ({
      status,
      priority,
      search,
    }),
    [status, priority, search]
  );

  // Build filters based on view
  // 'all' means show all statuses (no filter), undefined/default means 'active' (open+pending)
  const apiStatus = status === 'all' ? undefined : (status || 'active');

  const apiFilters: DashboardTicketFilters = useMemo(() => {
    const baseFilters: DashboardTicketFilters = {
      brandIds: selectedBrands.length > 0 ? selectedBrands : undefined,
      groupId: groupParam,
      limit: 50,
      priority,
      search,
    };

    // Add sort/order if active
    if (sortState.column && sortState.direction) {
      const apiSort = DASHBOARD_COLUMN_TO_API_SORT[sortState.column];
      if (apiSort) {
        baseFilters.sort = apiSort;
        baseFilters.order = sortState.direction;
      }
    }

    switch (view) {
      case 'mine':
        return {
          ...baseFilters,
          assigneeId: session?.memberId,
          status: apiStatus,
        };
      case 'unassigned':
        return {
          ...baseFilters,
          assigneeId: 'null',
          status: apiStatus,
        };
      case 'all':
      default:
        return {
          ...baseFilters,
          status: apiStatus,
        };
    }
  }, [apiStatus, priority, search, selectedBrands, groupParam, view, session?.memberId, sortState]);

  const {
    data: ticketsData,
    isLoading: ticketsLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useDashboardTicketsPaged(apiFilters);
  /**
   * Every view's tab counts come from the stats endpoint.
   *
   * My tickets and Unassigned used to count statuses client-side out of a
   * hundred-ticket fetch -- the API's maximum -- and show the answer where a
   * total belongs: the Resolved tab read 2 above a group listing nineteen
   * resolved tickets. The endpoint takes the same assignee filter the list
   * does, so a count is now a count, and the page makes one request fewer.
   */
  const statsAssignee =
    view === 'mine' ? session?.memberId : view === 'unassigned' ? 'null' : undefined;

  const statsOptions = useMemo(
    () => ({
      brandIds: selectedBrands.length > 0 ? selectedBrands : undefined,
      groupId: groupParam,
      assigneeId: statsAssignee,
      // Without it a search showed twelve tickets under a tab that said 340.
      search,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [brandsParam, groupParam, statsAssignee, search],
  );

  // Asking for My tickets before the session has a member id would count the
  // whole account and label it mine, so it waits instead.
  const { data: globalStats, isLoading: globalStatsLoading } = useDashboardStats(statsOptions, {
    enabled: view !== 'mine' || Boolean(session?.memberId),
  });

  const stats = useMemo(
    () => ({
      open: globalStats?.open || 0,
      pending: globalStats?.pending || 0,
      resolved: globalStats?.resolved || 0,
      closed: globalStats?.closed || 0,
    }),
    [globalStats],
  );
  const statsLoading = globalStatsLoading;
  const statsTotal = stats.open + stats.pending + stats.resolved + stats.closed;
  const statsActive = stats.open + stats.pending;

  // Handle clicking on a stat card to filter
  const handleStatClick = (newStatus: string) => {
    if (newStatus === status || (newStatus === 'active' && !status)) {
      // Already showing this status, go back to default (active)
      updateUrlParams({ status: undefined });
    } else {
      updateUrlParams({ status: newStatus });
    }
  };

  // Handle refresh
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Refreshed');
    } catch {
      toast.error('Failed to refresh');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Sort tickets: open first (by newest), then pending (by newest)
  // Skip grouping when user has an explicit sort active
  const hasExplicitSort = !!sortState.column;
  const tickets = useMemo(() => {
    const rawTickets = ticketsData?.pages.flatMap((page) => page.data) ?? [];
    // Only apply grouping when showing "active" and no explicit sort
    if ((!status || status === 'active') && !hasExplicitSort) {
      const openTickets = rawTickets
        .filter(t => t.status === 'open')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const pendingTickets = rawTickets
        .filter(t => t.status === 'pending')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return [...openTickets, ...pendingTickets];
    }

    // Client-side sort for brand column (not API-sortable)
    if (sortState.column === 'brand' && sortState.direction) {
      const dir = sortState.direction === 'asc' ? 1 : -1;
      return [...rawTickets].sort((a, b) => {
        const aName = a.brand?.name?.toLowerCase() || '';
        const bName = b.brand?.name?.toLowerCase() || '';
        if (aName < bName) return -1 * dir;
        if (aName > bName) return 1 * dir;
        return 0;
      });
    }

    return rawTickets;
  }, [ticketsData?.pages, status, hasExplicitSort, sortState]);

  /**
   * The grouped layout's sections.
   *
   * Built from the very same `tickets` the table renders, so the two layouts
   * can never be showing different sets -- switching between them changes the
   * shape and nothing else. Re-ordering inside a group is skipped while a sort
   * column is active: that click was a decision.
   */
  const groups = useMemo(
    () => groupQueue(tickets, { by: grouping, view, reorder: !hasExplicitSort }),
    [tickets, grouping, view, hasExplicitSort]
  );

  const tabCounts: Record<string, number> = {
    active: statsActive,
    all: statsTotal,
    open: stats.open,
    pending: stats.pending,
    resolved: stats.resolved,
    closed: stats.closed,
  };

  return (
    <div className="h-full overflow-auto p-6">
      {/* The queue's own name, above the controls -- a page should say what it
          is before it offers ways to narrow it. */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            {VIEW_HEADINGS[view].title}
          </h2>
          <p className="text-muted-foreground">{VIEW_HEADINGS[view].description}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
          <CreateTicketDialog>
            <Button size="sm">
              <Plus className="h-4 w-4 mr-2" />
              Create Ticket
            </Button>
          </CreateTicketDialog>
        </div>
      </div>

      {/* Status filters + the two response metrics */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <StatusTabs value={status} onSelect={handleStatClick} counts={tabCounts} loading={statsLoading} />
        {/* Metrics are facts, not filters, so they sit apart and stay quiet. */}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <MetricChip
            icon={MessageSquare}
            value={statsLoading ? '–' : formatDuration(globalStats?.responseMetrics?.avgFirstResponseMinutes)}
            label="avg response"
          />
          <MetricChip
            icon={Timer}
            value={statsLoading ? '–' : formatDuration(globalStats?.responseMetrics?.avgResolutionMinutes)}
            label="avg resolution"
          />
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-[260px] flex-1">
          <TicketFilters
            filters={currentFilters}
            onFiltersChange={handleFiltersChange}
            brands={brands}
            selectedBrandIds={selectedBrands}
            onBrandFilterChange={handleBrandFilterChange}
            brandGroups={brandGroups}
            selectedGroupId={groupParam}
            onGroupFilterChange={handleGroupFilterChange}
            showBrandFilter
            teamMembers={teamMembers}
          />
        </div>
        <div className="flex shrink-0 items-center gap-2">
        {layout === 'grouped' && (
          <Segmented
            label="Group by"
            value={grouping}
            onChange={setGrouping}
            options={[
              { value: 'urgency', label: 'By urgency' },
              { value: 'brand', label: 'By brand' },
            ]}
          />
        )}
        <Segmented
          label="Layout"
          value={layout}
          onChange={setLayout}
          options={[
            { value: 'grouped', label: 'Groups', icon: Rows3 },
            { value: 'table', label: 'Table', icon: TableIcon },
          ]}
        />
        {/* Columns only mean something to the table, so the control goes with
            it rather than sitting there inert in the other layout. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className={layout === 'grouped' ? 'hidden' : undefined}>
              <Settings2 className="mr-1 h-4 w-4" />
              Columns
              <ChevronDown className="ml-1 h-3 w-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Toggle columns</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleColumnDragEnd}
            >
              <SortableContext
                items={orderedColumns.map(c => c.key)}
                strategy={verticalListSortingStrategy}
              >
                <div className="max-h-[300px] overflow-y-auto">
                  {orderedColumns.map(col => (
                    <SortableDashboardColumnItem
                      key={col.key}
                      column={col}
                      isVisible={columnSettings.visible.includes(col.key)}
                      onToggle={() => toggleColumn(col.key)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
      </div>

      {layout === 'grouped' ? (
        ticketsLoading ? (
          <div className="bg-card rounded-xl border p-10 text-center shadow-sm">
            <p className="text-muted-foreground text-sm">Loading tickets...</p>
          </div>
        ) : (
          <QueueList
            groups={groups}
            teamMembers={teamMembers}
            memberId={session?.memberId}
            view={view}
            partial={hasNextPage}
            emptyMessage={
              view === 'mine'
                ? 'Nothing is assigned to you right now.'
                : view === 'unassigned'
                  ? 'Every ticket has someone on it.'
                  : 'No tickets match these filters.'
            }
          />
        )
      ) : (
      <div className="bg-card overflow-hidden rounded-xl border shadow-sm">
        <Table>
          <TableHeader className="bg-surface-muted">
            <TableRow className="hover:bg-transparent">
              {visibleColumnDefs.map(col => {
                const widthClass = col.key === 'brand' ? 'w-[100px]'
                  : col.key === 'ticketNumber' ? 'w-[110px]'
                  : col.key === 'subject' ? ''
                  : col.key === 'status' ? 'w-[100px]'
                  : col.key === 'priority' ? 'w-[100px]'
                  : col.key === 'customer' ? 'w-[150px]'
                  : col.key === 'company' ? 'w-[150px]'
                  : col.key === 'assignee' ? 'w-[140px]'
                  : col.key === 'category' ? 'w-[120px]'
                  : col.key === 'created' ? 'w-[120px]'
                  : col.key === 'updated' ? 'w-[120px]'
                  : col.key === 'createdAge' ? 'w-[100px]'
                  : col.key === 'updatedAge' ? 'w-[120px]'
                  : '';
                return (
                  <TableHead
                    key={col.key}
                    className={cn('text-muted-foreground h-11 px-3 text-xs font-semibold', widthClass)}
                  >
                    <button
                      className="hover:text-foreground inline-flex items-center gap-1 transition-colors"
                      onClick={() => handleSort(col.key)}
                    >
                      {col.label} <SortIcon column={col.key} />
                    </button>
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {ticketsLoading ? (
              <TableRow>
                <TableCell colSpan={visibleColumnDefs.length || 7} className="text-center py-8">
                  <div className="text-muted-foreground">Loading tickets...</div>
                </TableCell>
              </TableRow>
            ) : tickets.length === 0 ? (
              <TableRow>
                <TableCell colSpan={visibleColumnDefs.length || 7} className="text-center py-8">
                  <div className="text-muted-foreground">No tickets found</div>
                </TableCell>
              </TableRow>
            ) : (
              tickets.map((ticket) => {
                const assignee = ticket.assigneeId
                  ? teamMembers?.find((m) => m.id === ticket.assigneeId)
                  : null;
                return (
                <TableRow
                  key={ticket.id}
                  className="hover:bg-surface-muted cursor-pointer"
                  onClick={() =>
                    router.push(`/brands/${ticket.brandId}/tickets/${ticket.id}`)
                  }
                >
                  {visibleColumnDefs.map(col => (
                    <TableCell key={col.key} className="px-3 py-2.5">
                      {col.key === 'brand' && (
                        /* The tile carries the brand's uploaded icon when it has
                           one and its generated colour when it does not, so the
                           column is scannable even for brands that never set a
                           logo. The prefix stays alongside it: it is what the
                           ticket numbers in every other surface are built from,
                           and dropping it would make this column decorative. */
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="flex w-fit cursor-default items-center gap-2">
                                <BrandTile name={ticket.brand.name} iconUrl={ticket.brand.iconUrl} />
                                <span className="text-subtle font-mono text-xs">
                                  {ticket.brand.ticketPrefix}
                                </span>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>{ticket.brand.name}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                      {col.key === 'ticketNumber' && (
                        <span className="text-muted-foreground font-mono text-xs">
                          {formatTicketNumber(ticket.brand?.ticketPrefix, ticket.ticketNumber)}
                        </span>
                      )}
                      {col.key === 'subject' && (
                        <div className="max-w-[440px] truncate font-medium" title={ticket.title}>
                          {ticket.title}
                        </div>
                      )}
                      {col.key === 'status' && ticket.status && (
                        <StatusBadge status={ticket.status} statusRef={ticket.statusRef} />
                      )}
                      {col.key === 'priority' && (
                        ticket.priority ? (
                          <PriorityBadge priority={ticket.priority as 'low' | 'normal' | 'medium' | 'high' | 'urgent'} />
                        ) : (
                          <span className="text-sm text-muted-foreground">-</span>
                        )
                      )}
                      {col.key === 'customer' && (
                        <div className="text-sm truncate">
                          {ticket.customer?.name || ticket.customer?.email || '-'}
                        </div>
                      )}
                      {col.key === 'company' && (
                        <span className="text-sm text-muted-foreground truncate">
                          {(ticket.company ?? ticket.customer?.company)?.name || '-'}
                        </span>
                      )}
                      {col.key === 'assignee' && (
                        assignee ? (() => {
                          const name = [assignee.firstName, assignee.lastName].filter(Boolean).join(' ');
                          const displayName = name || assignee.email;
                          const initials = name
                            ? name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
                            : assignee.email.slice(0, 2).toUpperCase();
                          return (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Avatar className="h-7 w-7 cursor-default">
                                    <AvatarImage src={assignee.avatarUrl || getGravatarUrl(assignee.email)} alt={displayName} />
                                    <AvatarFallback className="text-xs">{initials}</AvatarFallback>
                                  </Avatar>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <div className="text-sm">
                                    <p className="font-medium">{displayName}</p>
                                    {name && name !== assignee.email && (
                                      <p className="text-muted-foreground">{assignee.email}</p>
                                    )}
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          );
                        })() : (
                          <span className="text-sm text-muted-foreground">-</span>
                        )
                      )}
                      {col.key === 'category' && (
                        ticket.category ? (
                          <Badge variant="outline" className="text-xs">
                            <span
                              className="w-2 h-2 rounded-full mr-1.5"
                              style={{ backgroundColor: ticket.category.color || '#6366f1' }}
                            />
                            {ticket.category.name}
                          </Badge>
                        ) : (
                          <span className="text-sm text-muted-foreground">-</span>
                        )
                      )}
                      {col.key === 'created' && (
                        <span className="text-sm text-muted-foreground">
                          {formatTimeAgo(ticket.createdAt)}
                        </span>
                      )}
                      {col.key === 'updated' && (
                        <span className="text-sm text-muted-foreground">
                          {formatTimeAgo(ticket.updatedAt)}
                        </span>
                      )}
                      {col.key === 'createdAge' && (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-sm text-muted-foreground">
                                {formatTimeAgo(ticket.createdAt)}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{formatDateTime(ticket.createdAt)}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                      {col.key === 'updatedAge' && (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-sm text-muted-foreground">
                                {formatTimeAgo(ticket.updatedAt)}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{formatDateTime(ticket.updatedAt)}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
      )}

      {/* Both layouts page the same way. The button used to be decoration.
          The running total sits under it because a new page sorts INTO the
          groups rather than onto the end -- an older ticket lands near the top
          of its group, far above the button -- so without a number here the
          press looks like it did nothing, which is what this button used to
          do for real. */}
      {hasNextPage && (
        <div className="mt-4 text-center">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
          >
            {isFetchingNextPage ? 'Loading...' : 'Load more'}
          </Button>
          <p className="text-subtle mt-2 text-xs tabular-nums">{tickets.length} loaded</p>
        </div>
      )}
    </div>
  );
}
