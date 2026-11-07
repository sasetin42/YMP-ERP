'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase/config';
import { updateDocument } from '@/lib/firestore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { KeyRound, Loader2, LogOut, ShieldCheck } from 'lucide-react';

interface ForcePasswordChangeProps {
  userId: string;
  userName: string;
  email: string;
  onPasswordChanged: () => void;
}

/**
 * Full-screen gate shown instead of the dashboard while an account still has
 * the provisioned default password. The workspace is not mounted at all, so no
 * module or navigation is reachable until a private password is set.
 */
export function ForcePasswordChange({ userId, userName, email, onPasswordChanged }: ForcePasswordChangeProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError('Choose a password with at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Your new password must be different from the current one.');
      return;
    }

    const firebaseUser = auth.currentUser;
    if (!firebaseUser) {
      setError('Your session expired. Please sign in again.');
      return;
    }

    setSubmitting(true);
    try {
      const credential = EmailAuthProvider.credential(firebaseUser.email || email, currentPassword);
      await reauthenticateWithCredential(firebaseUser, credential);
      await updatePassword(firebaseUser, newPassword);

      await updateDocument('users', userId, {
        mustChangePassword: false,
        passwordChangedAt: new Date().toISOString(),
      });

      toast({
        title: 'Password updated',
        description: 'Your workspace is now unlocked. Use the new password next time you sign in.',
      });
      onPasswordChanged();
    } catch (err: any) {
      const message =
        err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential'
          ? 'The current password is incorrect.'
          : err?.code === 'auth/weak-password'
            ? 'Firebase rejected that password as too weak. Try a stronger one.'
            : err?.code === 'auth/too-many-requests'
              ? 'Too many attempts. Wait a moment and try again.'
              : err?.message || 'Could not update your password.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth).catch(() => undefined);
    router.replace('/login');
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center overflow-x-hidden bg-background p-3 sm:p-4">
      <div className="w-full min-w-0 max-w-lg space-y-4">
        <div className="flex items-center justify-center gap-2 text-sm font-semibold text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Account security
        </div>

        <Card>
          <CardHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
              <KeyRound className="h-5 w-5 text-primary" />
            </div>
            <CardTitle>Set a private password</CardTitle>
            <CardDescription>
              {userName ? `${userName}, your` : 'Your'} account still uses the default password. Choose your own
              password to open the workspace. Nothing else is accessible until you do.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertTitle>Password not changed</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                Signing in as <span className="font-medium text-foreground">{email}</span>
              </div>

              <div className="space-y-2">
                <Label htmlFor="gate-current-password">Current password</Label>
                <Input
                  id="gate-current-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  placeholder="The password you just signed in with"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="gate-new-password">New password</Label>
                  <Input
                    id="gate-new-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gate-confirm-password">Confirm password</Label>
                  <Input
                    id="gate-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Updating password…
                  </>
                ) : (
                  'Save password and continue'
                )}
              </Button>

              <Button
                type="button"
                variant="ghost"
                className="w-full text-muted-foreground"
                onClick={handleSignOut}
                disabled={submitting}
              >
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
