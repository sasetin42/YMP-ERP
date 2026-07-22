'use client';

import { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Building2, Loader2, Eye, EyeOff, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/hooks/useAuth';
import { useAuthSession } from '@/hooks/useAuthSession';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

export default function LoginPage() {
  useAuthSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const { login, error, loading } = useAuth();
  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  useEffect(() => {
    setCurrentTime(new Date());
    const timerId = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timerId);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await login(email, password);
  };

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center overflow-hidden">
      {/* Background Image with Overlay */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: 'url("/login-bg.png")' }}
      >
        <div className="absolute inset-0 bg-[#0f172a]/80 backdrop-blur-sm"></div>
      </div>

      {/* Content Container */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center min-h-screen">

        {/* Left Column: Branding & Time */}
        <div className="hidden lg:flex flex-col text-white space-y-6 slide-in-from-left-10 duration-700 animate-in fade-in fill-mode-forwards">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-white/10 rounded-xl backdrop-blur-md border border-white/20 shadow-xl">
              <Building2 className="h-10 w-10 text-blue-400" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Yamashita Mold Philippines</h1>
              <p className="text-blue-200 font-medium tracking-widest text-sm uppercase">Enterprise Resource Planning</p>
            </div>
          </div>

          <div className="space-y-4 py-8">
            <h2 className="text-5xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white to-blue-200">
              Streamline Your <br /> Operations
            </h2>
            <p className="text-lg text-blue-100/80 max-w-md leading-relaxed">
              Access your dashboard to manage resources, track attendance, and oversee production with real-time insights.
            </p>
          </div>

          <div className="mt-auto pt-8 border-t border-white/10">
            {currentTime ? (
              <div className="space-y-1">
                <p className="text-6xl font-light tracking-tighter">
                  {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
                </p>
                <p className="text-xl text-blue-200">
                  {currentTime.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                </p>
              </div>
            ) : (
              <div className="space-y-2 animate-pulse">
                <div className="h-16 bg-white/10 rounded w-48"></div>
                <div className="h-6 bg-white/10 rounded w-32"></div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Login Form */}
        <div className="flex justify-center lg:justify-end">
          <Card className="w-full max-w-md border-0 bg-white/95 backdrop-blur-xl shadow-2xl rounded-2xl overflow-hidden ring-1 ring-white/20 animate-in zoom-in-95 duration-500">
            <CardHeader className="space-y-2 text-center pb-2 border-b border-gray-100 bg-gray-50/50">
              <div className="flex justify-center items-center gap-2 mb-4 lg:hidden">
                <Building2 className="h-8 w-8 text-primary" />
              </div>
              <CardTitle className="text-2xl font-bold text-gray-900">Welcome Back</CardTitle>
              <CardDescription className="text-base">Sign in to your specialized ERP dashboard</CardDescription>
            </CardHeader>

            <form onSubmit={handleSubmit}>
              <CardContent className="space-y-5 pt-6">
                {error && (
                  <Alert variant="destructive" className="animate-in fade-in-0 slide-in-from-top-2">
                    <AlertTitle>Authentication Error</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <div className="space-y-2">
                  <Label htmlFor="email" className="text-gray-700 font-medium">Email Address</Label>
                  <div className="relative group">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400 group-focus-within:text-blue-600 transition-colors" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="Enter your work email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-10 h-11 bg-gray-50 border-gray-200 focus:bg-white transition-all duration-200"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password" className="text-gray-700 font-medium">Password</Label>
                    <Link href="/forgot-password" className="text-xs font-medium text-blue-600 hover:text-blue-800 hover:underline transition-colors">
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative group">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400 group-focus-within:text-blue-600 transition-colors" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Enter your password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10 pr-10 h-11 bg-gray-50 border-gray-200 focus:bg-white transition-all duration-200"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-gray-600 transition-colors"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <Checkbox id="remember" checked={rememberMe} onCheckedChange={(c) => setRememberMe(c as boolean)} />
                  <label
                    htmlFor="remember"
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-gray-600 cursor-pointer"
                  >
                    Remember me for 30 days
                  </label>
                </div>

              </CardContent>

              <CardFooter className="flex flex-col gap-4 pt-2 bg-gray-50/50 pb-6 border-t border-gray-100">
                <Button type="submit" className="w-full h-11 text-base font-semibold shadow-lg hover:shadow-xl transition-all duration-300 bg-gradient-to-r from-blue-700 to-blue-900 hover:from-blue-800 hover:to-blue-950" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Authenticating...
                    </>
                  ) : (
                    "Sign In to Dashboard"
                  )}
                </Button>

                <div className="w-full relative">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-gray-200" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-gray-50 px-2 text-muted-foreground">Supported By</span>
                  </div>
                </div>

                <Button asChild size="sm" variant="outline" className="w-full text-xs font-medium border-blue-100 bg-blue-50/50 hover:bg-blue-100/50 text-blue-800">
                  <a href="https://sasewebsolutions.com/" target="_blank" rel="noopener noreferrer">
                    SaSe Web Solutions
                  </a>
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      </div>

      {/* Footer Copyright */}
      <div className="absolute bottom-4 text-center w-full z-10 text-xs text-white/40">
        <p>© {new Date().getFullYear()} Yamashita Mold Philippines | ERP. All rights reserved.</p>
      </div>
    </div>
  );
}
