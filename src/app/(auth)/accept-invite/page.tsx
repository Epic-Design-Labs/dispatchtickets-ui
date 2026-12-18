import { SignIn, SignUp } from '@clerk/nextjs';

/**
 * Accepts a Clerk team invitation. Both components read `__clerk_ticket` from
 * the URL themselves. Clerk's status says which one applies: 'sign_in' when the
 * invited address already has a Clerk user, 'sign_up' when it doesn't.
 * Sign-up happens here, not on the marketing site's /signup, which is for
 * people creating a new organization.
 */
export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ __clerk_status?: string | string[] }>;
}) {
  const { __clerk_status: status } = await searchParams;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      {status === 'sign_up' ? (
        <SignUp routing="hash" signInUrl="/login" forceRedirectUrl="/" />
      ) : (
        <SignIn routing="hash" signUpUrl="https://dispatchtickets.com/signup/" forceRedirectUrl="/" />
      )}
    </div>
  );
}
