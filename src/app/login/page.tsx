'use client';

import { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, Eye, EyeOff, Lock, Mail, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/hooks/useAuth';
import { useAuthSession } from '@/hooks/useAuthSession';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AuthShell } from '@/components/auth/auth-shell';

export default function LoginPage() {
  useAuthSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const { login, error, loading } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await login(email, password);
  };

  return (
    <AuthShell
      eyebrow="Secure sign in"
      title="Welcome back"
      subtitle="Sign in to access your ERP workspace and today's operations."
      footer={
        <p className="mt-6 text-center text-[11px] text-muted-foreground">
          © {new Date().getFullYear()} Yamashita Mold Philippines · ERP. All rights reserved.
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <Alert variant="destructive" className="animate-in fade-in-0 slide-in-from-top-1">
            <AlertTitle>Authentication error</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="rounded-lg border border-border/70 bg-muted/40 p-3 text-[12px] leading-relaxed text-muted-foreground">
          <p className="font-semibold text-foreground">Employee sign-in</p>
          <p>
            Sign in with your company email address. New employee accounts start with the default password{' '}
            <span className="font-mono font-semibold text-foreground">123456</span>. Change it from{' '}
            <span className="font-medium text-foreground">My Account &rarr; Account &amp; Security</span> after your first sign-in.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email address</Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/70" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@yamashita.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 pl-10"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link href="/forgot-password" className="text-[12px] font-medium text-primary transition-colors hover:text-primary/80 hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/70" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 pl-10 pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Checkbox id="remember" checked={rememberMe} onCheckedChange={(c) => setRememberMe(c as boolean)} />
            <label htmlFor="remember" className="cursor-pointer text-[13px] text-muted-foreground">
              Keep me signed in
            </label>
          </div>
        </div>

        <Button type="submit" variant="brand" size="lg" className="w-full" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Authenticating...
            </>
          ) : (
            <>
              Sign in to dashboard
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>

        <div className="relative py-1">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border/70" />
          </div>
          <div className="relative flex justify-center text-[10px] uppercase tracking-[0.18em]">
            <span className="bg-card px-2 text-muted-foreground/70">Supported by</span>
          </div>
        </div>

        <Button asChild size="sm" variant="outline" className="w-full">
          <a href="https://sasewebsolutions.com/" target="_blank" rel="noopener noreferrer">
            SaSe Web Solutions
          </a>
        </Button>
      </form>
    </AuthShell>
  );
}
