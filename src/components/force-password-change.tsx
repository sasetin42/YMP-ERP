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
import { KeyRound, Loader2, LogOut, ShieldCheck, Lock, Mail, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import Image from 'next/image';

interface ForcePasswordChangeProps {
  userId: string;
  userName: string;
  email: string;
  onPasswordChanged: () => void;
}

export function ForcePasswordChange({ userId, userName, email, onPasswordChanged }: ForcePasswordChangeProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showCurrentPassword, setShowCurrentPassword] = React.useState(false);
  const [showNewPassword, setShowNewPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const isMinLength = newPassword.length >= 6;
  const isMatching = newPassword.length > 0 && newPassword === confirmPassword;
  const isDifferent = newPassword.length > 0 && currentPassword.length > 0 && newPassword !== currentPassword;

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
        title: 'Password updated successfully',
        description: 'Your workspace is now unlocked. Use the new password next time you sign in.',
      });
      onPasswordChanged();
    } catch (err: any) {
      const message =
        err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential'
          ? 'The current password you entered is incorrect.'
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
    <div className="flex min-h-[100dvh] items-center justify-center overflow-x-hidden bg-gradient-to-br from-background via-muted/30 to-background p-4 sm:p-6">
      <div className="w-full min-w-0 max-w-md space-y-4">
        {/* Top security header badge */}
        <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Yamashita ERP Security Gate
        </div>

        <Card className="border-border/80 shadow-elevated">
          <CardHeader className="space-y-3 pb-4">
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 ring-1 ring-primary/20">
                <KeyRound className="h-6 w-6 text-primary" />
              </div>
              <div className="relative h-10 w-28 overflow-hidden rounded-md">
                <Image
                  src="/ymplogo.png"
                  alt="Yamashita Mold PH"
                  fill
                  sizes="112px"
                  className="object-contain object-right"
                  priority
                />
              </div>
            </div>

            <div className="space-y-1">
              <CardTitle className="text-xl font-bold tracking-tight">Set a private password</CardTitle>
              <CardDescription className="text-xs leading-relaxed text-muted-foreground">
                {userName ? `${userName}, your` : 'Your'} account still uses the default password. Choose your own
                private password to unlock your workspace.
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <Alert variant="destructive" className="py-2.5">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle className="text-xs font-semibold">Action required</AlertTitle>
                  <AlertDescription className="text-xs">{error}</AlertDescription>
                </Alert>
              )}

              {/* User Email Info Tag */}
              <div className="flex items-center gap-2.5 rounded-lg border border-border/80 bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                <Mail className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="truncate">Signing in as <strong className="font-semibold text-foreground">{email}</strong></span>
              </div>

              {/* Current Password */}
              <div className="space-y-1.5">
                <Label htmlFor="gate-current-password" className="text-xs font-medium flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                  Current Password
                </Label>
                <div className="relative">
                  <Input
                    id="gate-current-password"
                    type={showCurrentPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    placeholder="Enter the password you just signed in with"
                    className="h-10 text-sm pl-3 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                    aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 p-2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* New Password & Confirm Password */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="gate-new-password" className="text-xs font-medium flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                    New Password
                  </Label>
                  <div className="relative">
                    <Input
                      id="gate-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      placeholder="Min. 6 chars"
                      className="h-10 text-sm pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 p-2 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="gate-confirm-password" className="text-xs font-medium flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />
                    Confirm Password
                  </Label>
                  <div className="relative">
                    <Input
                      id="gate-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      placeholder="Repeat new password"
                      className="h-10 text-sm pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 p-2 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Real-time Validation Hints */}
              {newPassword.length > 0 && (
                <div className="rounded-lg bg-muted/40 p-2.5 space-y-1 text-[11px] border border-border/50">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className={`h-3 w-3 ${isMinLength ? 'text-emerald-600' : 'text-muted-foreground'}`} />
                    <span className={isMinLength ? 'text-emerald-700 font-medium' : 'text-muted-foreground'}>
                      At least 6 characters
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className={`h-3 w-3 ${isMatching ? 'text-emerald-600' : 'text-muted-foreground'}`} />
                    <span className={isMatching ? 'text-emerald-700 font-medium' : 'text-muted-foreground'}>
                      Passwords match
                    </span>
                  </div>
                  {currentPassword && (
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className={`h-3 w-3 ${isDifferent ? 'text-emerald-600' : 'text-amber-600'}`} />
                      <span className={isDifferent ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                        Different from current password
                      </span>
                    </div>
                  )}
                </div>
              )}

              <Button type="submit" className="w-full h-10 font-semibold" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving password…
                  </>
                ) : (
                  'Save password and continue'
                )}
              </Button>

              <Button
                type="button"
                variant="destructive"
                className="w-full h-9 text-xs font-medium"
                onClick={handleSignOut}
                disabled={submitting}
              >
                <LogOut className="mr-2 h-3.5 w-3.5" />
                Sign out
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
