'use client';

import { toast } from 'sonner';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/providers';
import { useUpdateBrand } from '@/lib/hooks';
import type { UpdateBrandInput } from '@/types/brand';

type Mode = 'off' | 'match' | 'fixed';

function errorMessage(err: unknown): string {
  const msg = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  return typeof msg === 'string' ? msg : 'Failed to save';
}

/**
 * Where customers' replies go. The API enforces every rule here (owner/admin for a fixed
 * address; it must be a listed support address on a verified domain or its parent) and
 * re-checks at send time; this is only the control.
 */
export function ReplyToSetting({
  brandId,
  brandedReplyTo,
  fixedAddress,
  supportAddresses,
}: {
  brandId: string;
  brandedReplyTo: boolean;
  fixedAddress: string | null;
  supportAddresses: string[];
}) {
  const updateBrand = useUpdateBrand(brandId);
  const { session } = useAuth();
  const role = (session?.orgRole ?? '').toLowerCase();
  const canManage = role === 'owner' || role === 'admin';
  const mode: Mode = fixedAddress ? 'fixed' : brandedReplyTo ? 'match' : 'off';

  const save = async (data: UpdateBrandInput, done: string) => {
    try {
      await updateBrand.mutateAsync(data);
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const choose = (next: Mode) => {
    if (next === mode) return;
    // Only send emailReplyToAddress when clearing one that is set: it is owner/admin only.
    const clear = fixedAddress ? { emailReplyToAddress: null } : {};
    if (next === 'off') return save({ emailBrandedReplyTo: false, ...clear }, 'Replies go to the Dispatch address');
    if (next === 'match') return save({ emailBrandedReplyTo: true, ...clear }, 'Replies go to the address they wrote to');
    const first = supportAddresses[0];
    if (first) return save({ emailBrandedReplyTo: false, emailReplyToAddress: first }, `Replies go to ${first}`);
  };

  const disabled = updateBrand.isPending;
  const fixedDisabled = disabled || !canManage || supportAddresses.length === 0;

  return (
    <div className="space-y-3">
      <div className="space-y-0.5">
        <Label>Where customers reply</Label>
        <p className="text-sm text-muted-foreground">
          The Reply-To on emails to customers. Your own address must forward here, and be on a domain you&apos;ve
          verified under Sending Email (or its parent domain); otherwise the Dispatch address is used.
        </p>
      </div>
      <RadioGroup value={mode} onValueChange={(v) => choose(v as Mode)} disabled={disabled}>
        <div className="flex items-start space-x-3 p-3 rounded-lg border">
          <RadioGroupItem value="off" id="reply-to-off" className="mt-1" />
          <div className="space-y-1">
            <Label htmlFor="reply-to-off" className="font-medium cursor-pointer">Your Dispatch address</Label>
            <p className="text-sm text-muted-foreground">A unique address per ticket on inbound.dispatchtickets.com.</p>
          </div>
        </div>
        <div className="flex items-start space-x-3 p-3 rounded-lg border">
          <RadioGroupItem value="match" id="reply-to-match" className="mt-1" />
          <div className="space-y-1">
            <Label htmlFor="reply-to-match" className="font-medium cursor-pointer">The address they wrote to</Label>
            <p className="text-sm text-muted-foreground">
              A customer who wrote to support@ replies to support@, sales@ to sales@. Tickets from other channels use
              the Dispatch address.
            </p>
          </div>
        </div>
        <div className="flex items-start space-x-3 p-3 rounded-lg border">
          <RadioGroupItem value="fixed" id="reply-to-fixed" className="mt-1" disabled={fixedDisabled && mode !== 'fixed'} />
          <div className="space-y-2 flex-1">
            <Label htmlFor="reply-to-fixed" className="font-medium cursor-pointer">Always one address</Label>
            <p className="text-sm text-muted-foreground">
              {supportAddresses.length === 0
                ? 'Add a support address below first.'
                : !canManage
                  ? 'Only owners and admins can choose this.'
                  : 'Every customer email, however the ticket came in.'}
            </p>
            {mode === 'fixed' && supportAddresses.length > 0 && (
              <Select
                value={fixedAddress ?? undefined}
                disabled={disabled || !canManage}
                onValueChange={(address) =>
                  address !== fixedAddress && save({ emailReplyToAddress: address }, `Replies go to ${address}`)
                }
              >
                <SelectTrigger className="w-full max-w-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {supportAddresses.map((a) => (
                    <SelectItem key={a} value={a}>{a}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
      </RadioGroup>
    </div>
  );
}
