import { redirect } from 'next/navigation';
import { HomeRedirect } from './home-redirect';

/**
 * Clerk invitation links land here (the API's clerkInviteRedirectUrl) BEFORE the
 * invite is accepted, with the one-time ticket in the query string. Dropping it
 * sends a new teammate to /login, where Clerk "couldn't find your account".
 * 'complete' means Clerk already signed them in and accepted the invite.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { __clerk_ticket: ticket, __clerk_status: status } = await searchParams;
  if (typeof ticket === 'string' && ticket && status !== 'complete') {
    const params = new URLSearchParams({ __clerk_ticket: ticket });
    if (typeof status === 'string') params.set('__clerk_status', status);
    redirect(`/accept-invite?${params.toString()}`);
  }
  return <HomeRedirect />;
}
