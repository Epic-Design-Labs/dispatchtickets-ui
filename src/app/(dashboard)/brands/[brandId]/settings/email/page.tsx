'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  useBrand,
  useUpdateBrand,
  useDomains,
  useAddDomain,
  useVerifyDomain,
  useUpdateDomain,
  useRemoveDomain,
  useSubscription,
  useUsage,
} from '@/lib/hooks';
import { OutboundReplyMode } from '@/lib/api/domains';
import {
  EmailStyleCard,
  emailStyleChanged,
  emailStyleOf,
  emailStylePayload,
  emailStyleProblem,
  type EmailStyleForm,
} from '@/components/email/email-style-card';
import { SettingsSaveBar } from '@/components/settings/settings-save-bar';
import { SupportAddressesCard } from '@/components/settings/support-addresses-card';
import { toast } from 'sonner';
import {
  CheckCircle,
  XCircle,
  Clock,
  Copy,
  Trash2,
  Plus,
  Mail,
  Send,
  Inbox,
} from 'lucide-react';

export default function EmailSettingsPage() {
  const params = useParams();
  const brandId = params.brandId as string;

  const { data: brand, isLoading: brandLoading } = useBrand(brandId);
  const updateBrand = useUpdateBrand(brandId);
  const { data: domains, isLoading: domainsLoading } = useDomains(brandId);
  const { data: subscriptionData } = useSubscription();
  const { data: usageData } = useUsage();

  // Check if user has custom domain access (paid plans only)
  // Subscription check works for Stackbe users; usage-based check works for Clerk users
  // (where subscription is null but usage endpoint reflects the local Account plan)
  const hasCustomDomainAccess =
    (subscriptionData?.subscription && subscriptionData.subscription.planPrice > 0) ||
    (usageData?.brandLimit !== null && usageData?.brandLimit !== 1);

  // Domain mutations
  const addDomain = useAddDomain();
  const verifyDomain = useVerifyDomain();
  const updateDomain = useUpdateDomain();
  const removeDomain = useRemoveDomain();

  // Autoresponse state
  const [autoresponseEnabled, setAutoresponseEnabled] = useState(false);
  const [autoresponseSubject, setAutoresponseSubject] = useState('');
  const [autoresponseBody, setAutoresponseBody] = useState('');

  // Default autoresponse content
  const DEFAULT_AUTORESPONSE_SUBJECT = "We've received your request [{{ticketNumber}}]";
  const DEFAULT_AUTORESPONSE_BODY = `Thanks for contacting us.
We'll reach back out soon!

- {{brandName}}`;

  // Add domain dialog state
  const [addDomainDialogOpen, setAddDomainDialogOpen] = useState(false);
  const [newDomainInput, setNewDomainInput] = useState('');

  // Outbound domain settings state
  const [fromName, setFromName] = useState('');
  const [fromEmail, setFromEmail] = useState('');
  const [replyMode, setReplyMode] = useState<OutboundReplyMode>('SINGLE');

  // Get outbound domain
  const outboundDomain = domains?.find((d) => d.type === 'OUTBOUND' && d.isPrimary);

  // The saved values, read back into the two forms. Used for the first load
  // and again as Discard, so "unchanged" means the same thing to both.
  const resetAutoresponse = useCallback(() => {
    if (!brand) return;
    setAutoresponseEnabled(brand.autoresponseEnabled || false);
    setAutoresponseSubject(brand.autoresponseSubject || '');
    setAutoresponseBody(brand.autoresponseBody || '');
  }, [brand]);

  const resetOutbound = useCallback(() => {
    if (!outboundDomain) return;
    setFromName(outboundDomain.fromName || '');
    setFromEmail(outboundDomain.fromEmail || '');
    setReplyMode(outboundDomain.replyMode || 'SINGLE');
  }, [outboundDomain]);

  useEffect(() => {
    resetAutoresponse();
  }, [resetAutoresponse]);

  useEffect(() => {
    resetOutbound();
  }, [resetOutbound]);

  // Two drafts, two endpoints: the auto-reply is brand settings, the sending
  // identity belongs to the domain. Tracked apart so a save only writes the
  // half that changed, and reported together so one bar covers the page.
  const autoresponseChanged =
    !!brand &&
    (autoresponseEnabled !== (brand.autoresponseEnabled || false) ||
      autoresponseSubject.trim() !== (brand.autoresponseSubject || '') ||
      autoresponseBody.trim() !== (brand.autoresponseBody || ''));

  // Email appearance: edits laid over the saved brand, so a field nobody
  // touched keeps tracking the brand. Memoised because the card re-renders its
  // preview whenever this object changes.
  const [styleEdits, setStyleEdits] = useState<Partial<EmailStyleForm>>({});
  const styleSaved = useMemo(() => (brand ? emailStyleOf(brand) : null), [brand]);
  const styleForm = useMemo(
    () => (styleSaved ? { ...styleSaved, ...styleEdits } : null),
    [styleSaved, styleEdits],
  );
  const styleChanged = !!styleSaved && !!styleForm && emailStyleChanged(styleSaved, styleForm);
  const setStyle = useCallback(
    <K extends keyof EmailStyleForm>(key: K, value: EmailStyleForm[K]) =>
      setStyleEdits((e) => ({ ...e, [key]: value })),
    [],
  );

  const outboundChanged =
    !!outboundDomain &&
    (fromName.trim() !== (outboundDomain.fromName || '') ||
      fromEmail.trim() !== (outboundDomain.fromEmail || '') ||
      replyMode !== (outboundDomain.replyMode || 'SINGLE'));

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard');
  };

  const handleAddDomain = async () => {
    if (!newDomainInput.trim()) {
      toast.error('Please enter a domain');
      return;
    }
    try {
      await addDomain.mutateAsync({
        brandId,
        data: { domain: newDomainInput.trim(), type: 'OUTBOUND' },
      });
      toast.success('Domain added - configure DNS records to verify');
      setNewDomainInput('');
      setAddDomainDialogOpen(false);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to add domain');
    }
  };

  const handleVerifyDomain = async (domainId: string) => {
    try {
      const result = await verifyDomain.mutateAsync({ brandId, domainId });
      if (result.verified) {
        toast.success('Domain verified!');
      } else {
        toast.error(result.error || 'Verification failed - check DNS records');
      }
    } catch {
      toast.error('Failed to verify domain');
    }
  };

  const handleRemoveDomain = async (domainId: string) => {
    try {
      await removeDomain.mutateAsync({ brandId, domainId });
      toast.success('Domain removed');
    } catch {
      toast.error('Failed to remove domain');
    }
  };

  // One save for both halves of the page. Everything is validated before
  // anything is written, so a From address on the wrong domain cannot leave the
  // page half saved.
  const handleSave = async () => {
    if (autoresponseChanged && autoresponseEnabled) {
      if (!autoresponseSubject.trim()) {
        toast.error('Autoresponse subject is required when enabled');
        return;
      }
      if (!autoresponseBody.trim()) {
        toast.error('Autoresponse message is required when enabled');
        return;
      }
    }

    const styleProblem = styleChanged && styleForm ? emailStyleProblem(styleForm) : null;
    if (styleProblem) {
      toast.error(styleProblem);
      return;
    }

    if (outboundChanged && outboundDomain && fromEmail && !fromEmail.endsWith(`@${outboundDomain.domain}`)) {
      toast.error(`Email must be on ${outboundDomain.domain}`);
      return;
    }

    try {
      if (outboundChanged && outboundDomain) {
        await updateDomain.mutateAsync({
          brandId,
          domainId: outboundDomain.id,
          data: {
            fromName: fromName.trim() || undefined,
            fromEmail: fromEmail.trim() || undefined,
            replyMode,
          },
        });
      }

      // The auto-reply and the appearance are both brand settings, so they go
      // in one request rather than two that could half succeed.
      if (autoresponseChanged || styleChanged) {
        await updateBrand.mutateAsync({
          ...(autoresponseChanged && {
            autoresponseEnabled,
            autoresponseSubject: autoresponseSubject.trim() || undefined,
            autoresponseBody: autoresponseBody.trim() || undefined,
          }),
          ...(styleChanged && styleForm && emailStylePayload(styleForm)),
        });
        // Safe to drop now: the save waits for the brand to refetch, so the
        // saved values are already underneath and nothing flashes back.
        setStyleEdits({});
      }

      toast.success('Email settings saved');
    } catch {
      toast.error('Failed to save email settings');
    }
  };

  const handleDiscard = () => {
    resetAutoresponse();
    resetOutbound();
    setStyleEdits({});
  };

  const isLoading = brandLoading || domainsLoading;

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ================================================================== */}
      {/* RECEIVING EMAIL */}
      {/* ================================================================== */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Inbox className="h-5 w-5" />
            Receiving Email
          </CardTitle>
          <CardDescription>
            Choose how emails become tickets. You can use multiple methods.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Email Forwarding */}
          <div className="rounded-lg border p-4 space-y-4">
            <div>
              <h3 className="font-medium flex items-center gap-2">
                <Mail className="h-4 w-4" />
                Email Forwarding
                <Badge variant="secondary" className="text-xs">Recommended</Badge>
              </h3>
              <p className="text-sm text-muted-foreground mt-1">
                Forward emails from any provider. Works with Gmail, Microsoft 365, and more.
              </p>
            </div>

            <div className="rounded-lg bg-muted/50 p-3 space-y-2">
              <p className="text-sm font-medium">Your forwarding address:</p>
              <div className="flex items-center gap-2">
                <code className="text-sm bg-background px-2 py-1 rounded border flex-1 truncate">
                  {brandId}@inbound.dispatchtickets.com
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => copyToClipboard(`${brandId}@inbound.dispatchtickets.com`)}
                >
                  <Copy className="h-3 w-3 mr-1" /> Copy
                </Button>
              </div>
            </div>

            <div className="text-sm text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">How to set up:</p>
              <ol className="list-decimal list-inside space-y-1 ml-2">
                <li>Go to your email provider&apos;s settings</li>
                <li>Set up forwarding from your support address (e.g., support@yourcompany.com)</li>
                <li>Forward to the address above</li>
              </ol>
              <p className="mt-2 text-xs">
                You can forward from multiple addresses. Configure sending settings below to reply from your domain.
              </p>
            </div>
          </div>

          {/* Gmail / Google Workspace - Coming Soon */}
          <div className="rounded-lg border border-dashed p-4 opacity-60">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-medium flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  Gmail / Google Workspace
                  <Badge variant="outline" className="text-xs">Coming Soon</Badge>
                </h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Two-way sync. Replies sent directly from your Gmail account.
                </p>
              </div>
            </div>
          </div>

          {/* Microsoft 365 - Coming Soon */}
          <div className="rounded-lg border border-dashed p-4 opacity-60">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-medium flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  Microsoft 365 / Outlook
                  <Badge variant="outline" className="text-xs">Coming Soon</Badge>
                </h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Connect Outlook or Exchange accounts for two-way sync.
                </p>
              </div>
            </div>
          </div>

          {/* Receiving-address tags */}
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="tag-receiving-address">Tag tickets with the address they were sent to</Label>
              <p className="text-sm text-muted-foreground">
                New email tickets get a tag like <code className="text-xs">to:support@yourcompany.com</code>, so you
                can filter by mailbox when several forward here.
              </p>
            </div>
            <Switch
              id="tag-receiving-address"
              checked={brand?.emailTagReceivingAddress ?? true}
              disabled={updateBrand.isPending}
              onCheckedChange={async (enabled) => {
                try {
                  await updateBrand.mutateAsync({ emailTagReceivingAddress: enabled });
                  toast.success(enabled ? 'Receiving-address tags on' : 'Receiving-address tags off');
                } catch {
                  toast.error('Failed to save');
                }
              }}
            />
          </div>

          {/* Branded reply-to */}
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="branded-reply-to">Customers reply to the address they wrote to</Label>
              <p className="text-sm text-muted-foreground">
                Replies go back to e.g. <code className="text-xs">support@yourcompany.com</code> instead of your
                Dispatch address. That address must forward here and be on a domain you&apos;ve verified under
                Sending Email; otherwise the Dispatch address is used.
              </p>
            </div>
            <Switch
              id="branded-reply-to"
              checked={brand?.emailBrandedReplyTo ?? false}
              disabled={updateBrand.isPending}
              onCheckedChange={async (enabled) => {
                try {
                  await updateBrand.mutateAsync({ emailBrandedReplyTo: enabled });
                  toast.success(enabled ? 'Branded reply-to on' : 'Branded reply-to off');
                } catch {
                  toast.error('Failed to save');
                }
              }}
            />
          </div>
        </CardContent>
      </Card>

      <SupportAddressesCard brandId={brandId} addresses={brand?.inboundAddresses ?? []} />

      {/* ================================================================== */}
      {/* SENDING EMAIL */}
      {/* ================================================================== */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Send className="h-5 w-5" />
            Sending Email
          </CardTitle>
          <CardDescription>
            Configure how replies are sent. Gmail-connected tickets reply through their account.
            Other tickets use these settings.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!outboundDomain ? (
            <>
              <div className="rounded-lg bg-muted/50 p-4">
                <p className="text-sm">
                  <strong>Current:</strong> Replies sent from{' '}
                  <code className="bg-background px-1 rounded">notifications@mail.dispatchtickets.com</code>
                </p>
              </div>

              <div className="rounded-lg border border-dashed p-4 space-y-3">
                <div>
                  <p className="font-medium">Add a custom domain</p>
                  <p className="text-sm text-muted-foreground">
                    Send replies from your own address (e.g., support@yourcompany.com)
                  </p>
                </div>
                {hasCustomDomainAccess ? (
                  <Button onClick={() => setAddDomainDialogOpen(true)}>
                    <Plus className="mr-1 h-4 w-4" /> Add Custom Domain
                  </Button>
                ) : (
                  <div className="space-y-2">
                    <Button disabled variant="secondary">
                      <Plus className="mr-1 h-4 w-4" /> Add Custom Domain
                    </Button>
                    <p className="text-sm text-muted-foreground">
                      Custom domains are available on paid plans.{' '}
                      <a href="/billing" className="text-primary hover:underline">
                        Upgrade to Starter
                      </a>{' '}
                      or higher to use your own email domain.
                    </p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Domain status */}
              <div className="rounded-lg border p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{outboundDomain.domain}</span>
                    {outboundDomain.verified ? (
                      <Badge variant="default" className="bg-success text-white">
                        <CheckCircle className="mr-1 h-3 w-3" /> Verified
                      </Badge>
                    ) : (
                      <Badge variant="secondary">
                        <Clock className="mr-1 h-3 w-3" /> Pending
                      </Badge>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveDomain(outboundDomain.id)}
                    disabled={removeDomain.isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>

                {/* DNS records if not verified */}
                {!outboundDomain.verified && outboundDomain.records.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Add these DNS records to verify:</p>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-16">Type</TableHead>
                            <TableHead>Name</TableHead>
                            <TableHead>Value</TableHead>
                            <TableHead className="w-16">Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {outboundDomain.records.map((record, i) => (
                            <TableRow key={i}>
                              <TableCell className="font-mono text-xs">{record.type}</TableCell>
                              <TableCell>
                                <div className="flex items-center gap-1">
                                  <code className="text-xs truncate max-w-32" title={record.name}>{record.name}</code>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6"
                                    onClick={() => copyToClipboard(record.name)}
                                  >
                                    <Copy className="h-3 w-3" />
                                  </Button>
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-1">
                                  <code className="text-xs truncate max-w-48" title={record.value}>{record.value}</code>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6"
                                    onClick={() => copyToClipboard(record.value)}
                                  >
                                    <Copy className="h-3 w-3" />
                                  </Button>
                                </div>
                              </TableCell>
                              <TableCell>
                                {record.status === 'verified' ? (
                                  <CheckCircle className="text-success-foreground h-4 w-4" />
                                ) : record.status === 'failed' ? (
                                  <XCircle className="text-danger h-4 w-4" />
                                ) : (
                                  <Clock className="text-warning-foreground h-4 w-4" />
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <Button
                      onClick={() => handleVerifyDomain(outboundDomain.id)}
                      disabled={verifyDomain.isPending}
                    >
                      {verifyDomain.isPending ? 'Verifying...' : 'Verify Domain'}
                    </Button>
                  </div>
                )}

                {/* Sender settings - only show if verified */}
                {outboundDomain.verified && (
                  <div className="space-y-4 pt-4 border-t">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="fromName">Sender Name</Label>
                        <Input
                          id="fromName"
                          placeholder="e.g., Acme Support"
                          value={fromName}
                          onChange={(e) => setFromName(e.target.value)}
                          maxLength={100}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="fromEmail">Sender Email</Label>
                        <Input
                          id="fromEmail"
                          type="email"
                          placeholder={`support@${outboundDomain.domain}`}
                          value={fromEmail}
                          onChange={(e) => setFromEmail(e.target.value)}
                        />
                      </div>
                    </div>

                    <Separator />

                    <div className="space-y-3">
                      <Label>Reply behavior</Label>
                      <RadioGroup value={replyMode} onValueChange={(v) => setReplyMode(v as OutboundReplyMode)}>
                        <div className="flex items-start space-x-3 p-3 rounded-lg border">
                          <RadioGroupItem value="SINGLE" id="reply-single" className="mt-1" />
                          <div className="space-y-1">
                            <Label htmlFor="reply-single" className="font-medium cursor-pointer">
                              Send all replies from one address
                              <Badge variant="secondary" className="ml-2 text-xs">Recommended</Badge>
                            </Label>
                            <p className="text-sm text-muted-foreground">
                              All tickets reply from {fromEmail || `support@${outboundDomain.domain}`}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start space-x-3 p-3 rounded-lg border">
                          <RadioGroupItem value="MATCH" id="reply-match" className="mt-1" />
                          <div className="space-y-1">
                            <Label htmlFor="reply-match" className="font-medium cursor-pointer">
                              Match the address the email was sent to
                            </Label>
                            <p className="text-sm text-muted-foreground">
                              Replies to sales@{outboundDomain.domain} come from sales@, support@ from support@, etc.
                            </p>
                          </div>
                        </div>
                      </RadioGroup>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {styleForm && <EmailStyleCard brandId={brandId} brandName={brand?.name} form={styleForm} onChange={setStyle} />}

      {/* ================================================================== */}
      {/* AUTO-REPLY */}
      {/* ================================================================== */}
      <Card>
        <CardHeader>
          <CardTitle>Auto-Reply</CardTitle>
          <CardDescription>
            Automatically reply when new tickets are created via email
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="autoresponse-enabled">Enable auto-reply</Label>
              <p className="text-sm text-muted-foreground">
                Send an automatic confirmation when a ticket is created
              </p>
            </div>
            <Switch
              id="autoresponse-enabled"
              checked={autoresponseEnabled}
              onCheckedChange={(enabled) => {
                setAutoresponseEnabled(enabled);
                // Set default content when enabling if fields are empty
                if (enabled) {
                  if (!autoresponseSubject.trim()) {
                    setAutoresponseSubject(DEFAULT_AUTORESPONSE_SUBJECT);
                  }
                  if (!autoresponseBody.trim()) {
                    setAutoresponseBody(DEFAULT_AUTORESPONSE_BODY);
                  }
                }
              }}
            />
          </div>

          {autoresponseEnabled && (
            <>
              <Separator />
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="autoresponse-subject">Email Subject</Label>
                  <Input
                    id="autoresponse-subject"
                    placeholder="e.g., We received your request [{{ticketNumber}}]"
                    value={autoresponseSubject}
                    onChange={(e) => setAutoresponseSubject(e.target.value)}
                    maxLength={200}
                  />
                  <p className="text-xs text-muted-foreground">
                    Use{' '}
                    <code
                      className="bg-muted px-1 rounded cursor-pointer hover:bg-muted/80"
                      onClick={() => copyToClipboard('{{ticketNumber}}')}
                      title="Click to copy"
                    >
                      {'{{ticketNumber}}'}
                    </code>{' '}
                    for ticket ID
                  </p>
                </div>
                <div className="space-y-2 lg:row-span-2">
                  <Label htmlFor="autoresponse-body">Message Body</Label>
                  <Textarea
                    id="autoresponse-body"
                    placeholder="Thank you for contacting us..."
                    value={autoresponseBody}
                    onChange={(e) => setAutoresponseBody(e.target.value)}
                    rows={6}
                    className="min-h-[150px]"
                  />
                  <p className="text-xs text-muted-foreground">
                    Placeholders:{' '}
                    <code
                      className="bg-muted px-1 rounded cursor-pointer hover:bg-muted/80"
                      onClick={() => copyToClipboard('{{ticketNumber}}')}
                      title="Click to copy"
                    >
                      {'{{ticketNumber}}'}
                    </code>,{' '}
                    <code
                      className="bg-muted px-1 rounded cursor-pointer hover:bg-muted/80"
                      onClick={() => copyToClipboard('{{ticketTitle}}')}
                      title="Click to copy"
                    >
                      {'{{ticketTitle}}'}
                    </code>,{' '}
                    <code
                      className="bg-muted px-1 rounded cursor-pointer hover:bg-muted/80"
                      onClick={() => copyToClipboard('{{customerName}}')}
                      title="Click to copy"
                    >
                      {'{{customerName}}'}
                    </code>,{' '}
                    <code
                      className="bg-muted px-1 rounded cursor-pointer hover:bg-muted/80"
                      onClick={() => copyToClipboard('{{brandName}}')}
                      title="Click to copy"
                    >
                      {'{{brandName}}'}
                    </code>
                  </p>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <SettingsSaveBar
        dirty={autoresponseChanged || outboundChanged || styleChanged}
        saving={updateBrand.isPending || updateDomain.isPending}
        onSave={handleSave}
        onDiscard={handleDiscard}
      />

      {/* ================================================================== */}
      {/* DIALOGS */}
      {/* ================================================================== */}

      {/* Add Domain Dialog */}
      <Dialog open={addDomainDialogOpen} onOpenChange={setAddDomainDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Custom Domain</DialogTitle>
            <DialogDescription>
              Send replies from your own domain instead of dispatchtickets.com
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="newDomain">Domain</Label>
              <Input
                id="newDomain"
                placeholder="e.g., acme.com"
                value={newDomainInput}
                onChange={(e) => setNewDomainInput(e.target.value)}
              />
              <p className="text-sm text-muted-foreground">
                You&apos;ll need to add DNS records to verify ownership
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDomainDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddDomain} disabled={addDomain.isPending}>
              {addDomain.isPending ? 'Adding...' : 'Add Domain'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
