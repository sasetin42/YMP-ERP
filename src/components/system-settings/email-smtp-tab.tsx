'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Mail,
  RefreshCw,
  Save,
  Send,
  Server,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { saveEmailSettings, sendTestEmail } from '@/lib/cloudFunctions';
import {
  createDefaultEmailTemplates,
  EMAIL_TEMPLATE_DEFINITIONS,
  EMAIL_TEMPLATE_KEYS,
  emailTemplateSampleData,
  renderEmailTemplate,
  type EmailTemplateKey,
} from '@/lib/email-templates';

interface EmailSmtpTabProps {
  settings: any;
  onInputChange: (field: string, value: any) => void;
  onSwitchChange: (field: string, checked: boolean) => void;
  onSaveConfiguration: () => void;
}

const EMAIL_SETTING_FIELDS = [
  'emailDeliveryEnabled',
  'emailProvider',
  'emailFromName',
  'emailFromAddress',
  'emailReplyTo',
  'emailBcc',
  'emailSignature',
  'emailSmtpHost',
  'emailSmtpPort',
  'emailSmtpSecure',
  'emailSmtpRequireTls',
  'emailSmtpRejectUnauthorized',
  'emailSmtpUser',
  'emailSmtpConnectionTimeout',
  'emailTestRecipient',
  'emailLastTestAt',
  'emailLastTestStatus',
  'emailLastTestMessage',
  'emailTemplates',
];

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string') return error;
  return 'The email service could not complete this request.';
}

export function EmailSmtpTab({
  settings,
  onInputChange,
  onSwitchChange,
  onSaveConfiguration,
}: EmailSmtpTabProps) {
  const { toast } = useToast();
  const [smtpPassword, setSmtpPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState<EmailTemplateKey>('invoice');
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const templates = useMemo(() => {
    const defaults = createDefaultEmailTemplates();
    const stored = settings.emailTemplates || {};
    return EMAIL_TEMPLATE_KEYS.reduce((result, key) => {
      result[key] = {
        ...defaults[key],
        ...(stored[key] || {}),
      };
      return result;
    }, {} as ReturnType<typeof createDefaultEmailTemplates>);
  }, [settings.emailTemplates]);

  const template = templates[activeTemplate];
  const definition = EMAIL_TEMPLATE_DEFINITIONS[activeTemplate];
  const sampleData = useMemo(
    () => ({
      ...emailTemplateSampleData,
      companyName: settings.companyName || settings.invoiceHeaderName || 'Yamashita Mold Philippines Corporation',
      companyEmail: settings.companyEmail || 'contact@yamashitamold.ph',
      companyPhone: settings.companyPhone || '',
    }),
    [settings.companyName, settings.invoiceHeaderName, settings.companyEmail, settings.companyPhone],
  );
  const preview = renderEmailTemplate(template, sampleData);

  const provider = settings.emailProvider || 'auto';
  const passwordSet = Boolean(settings.emailSmtpPasswordSet);
  const deliveryEnabled = settings.emailDeliveryEnabled !== false;
  const lastTestStatus = settings.emailLastTestStatus || 'not-tested';
  const smtpReady = Boolean(settings.emailSmtpHost && settings.emailSmtpUser && passwordSet);
  const resendReady = provider === 'resend';

  const updateTemplate = (field: 'subject' | 'body' | 'enabled', value: string | boolean) => {
    onInputChange('emailTemplates', {
      ...templates,
      [activeTemplate]: {
        ...template,
        [field]: value,
      },
    });
  };

  const insertVariable = (variable: string) => {
    const token = `{{${variable}}}`;
    const textarea = bodyRef.current;
    if (!textarea) {
      updateTemplate('body', `${template.body}${token}`);
      return;
    }

    const start = textarea.selectionStart ?? template.body.length;
    const end = textarea.selectionEnd ?? start;
    const nextBody = `${template.body.slice(0, start)}${token}${template.body.slice(end)}`;
    updateTemplate('body', nextBody);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const handleSaveEmail = async () => {
    if (!settings.emailFromAddress?.trim()) {
      toast({
        variant: 'destructive',
        title: 'Sender address required',
        description: 'Add the From email address used for transactional messages.',
      });
      return;
    }

    if (deliveryEnabled && provider !== 'resend' && !settings.emailSmtpHost?.trim()) {
      toast({
        variant: 'destructive',
        title: 'SMTP host required',
        description: 'Enter the SMTP server hostname, or select Resend as the provider.',
      });
      return;
    }

    setSaving(true);
    try {
      const payload = EMAIL_SETTING_FIELDS.reduce<Record<string, unknown>>((result, field) => {
        result[field] = field === 'emailTemplates' ? templates : settings[field];
        return result;
      }, {});

      const result = await saveEmailSettings({
        settings: payload,
        smtpPassword: smtpPassword.trim() || undefined,
      });

      if (result.passwordSet) {
        onInputChange('emailSmtpPasswordSet', true);
      }
      if (smtpPassword.trim()) setSmtpPassword('');
      toast({
        title: 'Email settings saved',
        description: 'SMTP configuration and templates are now stored in the system settings.',
      });
    } catch (error) {
      console.error('Failed to save email settings', error);
      toast({
        variant: 'destructive',
        title: 'Could not save email settings',
        description: errorMessage(error),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearPassword = async () => {
    if (!passwordSet || !window.confirm('Remove the stored SMTP password? Email delivery will stop until a new password is saved.')) {
      return;
    }

    setSaving(true);
    try {
      await saveEmailSettings({ settings: { emailProvider: provider }, clearSmtpPassword: true });
      onInputChange('emailSmtpPasswordSet', false);
      setSmtpPassword('');
      toast({ title: 'SMTP password removed' });
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Could not remove password',
        description: errorMessage(error),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    const recipient = String(settings.emailTestRecipient || '').trim();
    if (!recipient.includes('@')) {
      toast({
        variant: 'destructive',
        title: 'Test recipient required',
        description: 'Enter a valid email address before sending a test.',
      });
      return;
    }

    setTesting(true);
    try {
      const result = await sendTestEmail({
        to: recipient,
        subject: preview.subject,
        body: preview.body,
      });
      onInputChange('emailLastTestAt', new Date().toISOString());
      onInputChange('emailLastTestStatus', 'success');
      onInputChange('emailLastTestMessage', result.message || `Test email sent to ${recipient}.`);
      toast({
        title: 'Test email sent',
        description: result.message || `Check ${recipient} for the test message.`,
        action: <CheckCircle2 className="text-emerald-500" />,
      });
    } catch (error) {
      const message = errorMessage(error);
      onInputChange('emailLastTestAt', new Date().toISOString());
      onInputChange('emailLastTestStatus', 'failed');
      onInputChange('emailLastTestMessage', message);
      toast({
        variant: 'destructive',
        title: 'Test email failed',
        description: message,
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-l-4 border-l-emerald-500 bg-emerald-500/5">
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Delivery</p>
              <p className="mt-1 text-lg font-bold">{deliveryEnabled ? 'Enabled' : 'Paused'}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{provider === 'resend' ? 'Resend API' : smtpReady ? 'SMTP configured' : 'Needs configuration'}</p>
            </div>
            <Mail className="h-8 w-8 shrink-0 text-emerald-500" />
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-sky-500 bg-sky-500/5">
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">Credentials</p>
              <p className="mt-1 text-lg font-bold">{passwordSet ? 'Stored securely' : 'Not stored'}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Server-only secret</p>
            </div>
            <KeyRound className="h-8 w-8 shrink-0 text-sky-500" />
          </CardContent>
        </Card>
        <Card className={cn('border-l-4', lastTestStatus === 'success' ? 'border-l-emerald-500 bg-emerald-500/5' : lastTestStatus === 'failed' ? 'border-l-destructive bg-destructive/5' : 'border-l-amber-500 bg-amber-500/5')}>
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Last test</p>
              <p className="mt-1 text-lg font-bold capitalize">{lastTestStatus.replace('-', ' ')}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {settings.emailLastTestAt ? new Date(settings.emailLastTestAt).toLocaleString() : 'No test sent yet'}
              </p>
            </div>
            {lastTestStatus === 'success' ? (
              <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-500" />
            ) : lastTestStatus === 'failed' ? (
              <AlertCircle className="h-8 w-8 shrink-0 text-destructive" />
            ) : (
              <Clock3 className="h-8 w-8 shrink-0 text-amber-500" />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Server className="h-5 w-5 text-primary" /> SMTP &amp; Sender Identity</CardTitle>
          <CardDescription>
            Configure outgoing mail for invoices, purchase orders, attendance reports, and account notifications. Passwords are stored server-side and are never returned to the browser.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <Label className="text-base">Email delivery</Label>
              <p className="text-sm text-muted-foreground">Allow the ERP to send transactional and report emails.</p>
            </div>
            <Switch checked={deliveryEnabled} onCheckedChange={(checked) => onSwitchChange('emailDeliveryEnabled', checked)} />
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Delivery provider</Label>
              <Select value={provider} onValueChange={(value) => onInputChange('emailProvider', value)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automatic — SMTP first, then Resend</SelectItem>
                  <SelectItem value="smtp">SMTP server only</SelectItem>
                  <SelectItem value="resend">Resend API</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Automatic falls back to Resend when SMTP is incomplete.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="emailSmtpHost">SMTP host</Label>
              <Input id="emailSmtpHost" value={settings.emailSmtpHost || ''} onChange={(event) => onInputChange('emailSmtpHost', event.target.value)} placeholder="smtp.gmail.com" disabled={resendReady} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="emailSmtpPort">Port</Label>
              <Input id="emailSmtpPort" type="number" min={1} max={65535} value={settings.emailSmtpPort ?? 587} onChange={(event) => onInputChange('emailSmtpPort', Number(event.target.value))} disabled={resendReady} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="emailSmtpUser">SMTP username</Label>
              <Input id="emailSmtpUser" value={settings.emailSmtpUser || ''} onChange={(event) => onInputChange('emailSmtpUser', event.target.value)} placeholder="erp@yourcompany.ph" autoComplete="username" disabled={resendReady} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="emailSmtpPassword">SMTP password / app password</Label>
                {passwordSet && <Badge variant="outline" className="border-emerald-300 text-emerald-700 dark:text-emerald-300">Password stored</Badge>}
              </div>
              <div className="relative">
                <Input
                  id="emailSmtpPassword"
                  type={showPassword ? 'text' : 'password'}
                  value={smtpPassword}
                  onChange={(event) => setSmtpPassword(event.target.value)}
                  placeholder={passwordSet ? 'Stored securely — leave blank to keep current password' : 'Enter SMTP password or app password'}
                  autoComplete="new-password"
                  className="pr-11"
                  disabled={resendReady}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide SMTP password' : 'Show SMTP password'}
                  disabled={resendReady}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              {passwordSet && (
                <button type="button" className="text-xs font-medium text-destructive hover:underline" onClick={handleClearPassword} disabled={saving}>
                  Remove stored password
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-5 border-t pt-5 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="emailFromName">From name</Label>
              <Input id="emailFromName" value={settings.emailFromName || ''} onChange={(event) => onInputChange('emailFromName', event.target.value)} placeholder="Yamashita Mold Philippines" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="emailFromAddress">From email address</Label>
              <Input id="emailFromAddress" type="email" value={settings.emailFromAddress || ''} onChange={(event) => onInputChange('emailFromAddress', event.target.value)} placeholder="erp@yamashitamold.ph" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="emailReplyTo">Reply-to address</Label>
              <Input id="emailReplyTo" type="email" value={settings.emailReplyTo || ''} onChange={(event) => onInputChange('emailReplyTo', event.target.value)} placeholder="accounts@yamashitamold.ph" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="emailBcc">BCC archive address</Label>
              <Input id="emailBcc" type="email" value={settings.emailBcc || ''} onChange={(event) => onInputChange('emailBcc', event.target.value)} placeholder="mail-archive@yamashitamold.ph" />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="emailSignature">Email signature / footer</Label>
              <Textarea id="emailSignature" rows={3} value={settings.emailSignature || ''} onChange={(event) => onInputChange('emailSignature', event.target.value)} placeholder="Yamashita Mold Philippines Corporation" />
              <p className="text-xs text-muted-foreground">Appended to plain-text emails when the signature is not already present.</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
              <div><Label className="text-sm">TLS / SSL</Label><p className="text-[11px] text-muted-foreground">Secure transport</p></div>
              <Switch checked={settings.emailSmtpSecure === true} onCheckedChange={(checked) => onSwitchChange('emailSmtpSecure', checked)} disabled={resendReady} />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
              <div><Label className="text-sm">Require TLS</Label><p className="text-[11px] text-muted-foreground">STARTTLS upgrade</p></div>
              <Switch checked={settings.emailSmtpRequireTls !== false} onCheckedChange={(checked) => onSwitchChange('emailSmtpRequireTls', checked)} disabled={resendReady} />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
              <div><Label className="text-sm">Verify certificate</Label><p className="text-[11px] text-muted-foreground">Reject invalid TLS</p></div>
              <Switch checked={settings.emailSmtpRejectUnauthorized !== false} onCheckedChange={(checked) => onSwitchChange('emailSmtpRejectUnauthorized', checked)} disabled={resendReady} />
            </div>
            <div className="space-y-1 rounded-lg border p-3">
              <Label htmlFor="emailSmtpConnectionTimeout" className="text-sm">Timeout (seconds)</Label>
              <Input id="emailSmtpConnectionTimeout" type="number" min={5} max={120} value={settings.emailSmtpConnectionTimeout ?? 20} onChange={(event) => onInputChange('emailSmtpConnectionTimeout', Number(event.target.value))} disabled={resendReady} />
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-2 border-t bg-muted/20 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">Passwords are stored in a server-only Firestore document and are never sent back to this page.</p>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button variant="outline" onClick={onSaveConfiguration} className="w-full sm:w-auto"><Save className="mr-2 h-4 w-4" /> Save all settings</Button>
            <Button onClick={handleSaveEmail} disabled={saving} className="w-full sm:w-auto">
              {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
              {saving ? 'Saving…' : 'Save email settings'}
            </Button>
          </div>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Send className="h-5 w-5 text-primary" /> Test Delivery</CardTitle>
          <CardDescription>Send the selected template to a real inbox. This uses the saved SMTP or Resend configuration.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
            <div className="space-y-2">
              <Label htmlFor="emailTestRecipient">Test recipient</Label>
              <Input id="emailTestRecipient" type="email" value={settings.emailTestRecipient || ''} onChange={(event) => onInputChange('emailTestRecipient', event.target.value)} placeholder="you@yourcompany.ph" />
            </div>
            <Button onClick={handleSendTest} disabled={testing} className="w-full md:w-auto">
              {testing ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              {testing ? 'Sending…' : 'Send test email'}
            </Button>
          </div>
          {settings.emailLastTestMessage && (
            <div className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm', lastTestStatus === 'failed' ? 'border-destructive/30 bg-destructive/5 text-destructive' : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200')}>
              {lastTestStatus === 'failed' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
              <span className="min-w-0 break-words">{settings.emailLastTestMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" /> Email Templates</CardTitle>
          <CardDescription>Edit the messages used by the ERP. Use placeholders such as <code className="rounded bg-muted px-1">{'{{customerName}}'}</code>; they are replaced when the email is sent.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {EMAIL_TEMPLATE_KEYS.map((key) => {
              const item = EMAIL_TEMPLATE_DEFINITIONS[key];
              const selected = key === activeTemplate;
              const enabled = templates[key].enabled !== false;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTemplate(key)}
                  className={cn(
                    'flex min-w-0 items-start justify-between gap-3 rounded-xl border p-3 text-left transition-colors',
                    selected ? 'border-primary bg-primary/5 ring-1 ring-primary/20' : 'bg-card hover:bg-muted/40',
                  )}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      {item.label}
                      {!enabled && <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">Off</Badge>}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{item.description}</span>
                  </span>
                  <Sparkles className={cn('h-4 w-4 shrink-0', selected ? 'text-primary' : 'text-muted-foreground/40')} />
                </button>
              );
            })}
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold">{definition.label}</p>
                  <p className="text-xs text-muted-foreground">Template is {template.enabled !== false ? 'active' : 'disabled'} for system emails.</p>
                </div>
                <Switch checked={template.enabled !== false} onCheckedChange={(checked) => updateTemplate('enabled', checked)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="emailTemplateSubject">Subject</Label>
                <Input id="emailTemplateSubject" value={template.subject} onChange={(event) => updateTemplate('subject', event.target.value)} />
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="emailTemplateBody">Message body</Label>
                  <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => updateTemplate('body', definition.body)}>
                    <RefreshCw className="mr-1.5 h-3 w-3" /> Reset template
                  </Button>
                </div>
                <Textarea id="emailTemplateBody" ref={bodyRef} rows={14} value={template.body} onChange={(event) => updateTemplate('body', event.target.value)} className="font-mono text-[12px] leading-relaxed" />
                <div className="flex flex-wrap gap-1.5">
                  {definition.variables.map((variable) => (
                    <button
                      key={variable}
                      type="button"
                      onClick={() => insertVariable(variable)}
                      className="rounded-md border border-border/70 bg-muted/30 px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {`{{${variable}}}`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="min-w-0 space-y-2">
              <div className="flex items-center justify-between">
                <Label>Live preview</Label>
                <span className="text-[11px] text-muted-foreground">Sample data</span>
              </div>
              <div className="min-h-[280px] overflow-hidden rounded-xl border bg-muted/20">
                <div className="border-b bg-card px-4 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Subject</p>
                  <p className="mt-1 break-words text-sm font-semibold">{preview.subject || 'No subject'}</p>
                </div>
                <div className="max-h-[360px] overflow-y-auto whitespace-pre-wrap break-words px-4 py-3 text-sm leading-relaxed">
                  {preview.body || 'No message body'}
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Test emails use the saved template configuration. Save changes before sending.
              </p>
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex justify-end border-t bg-muted/20">
          <Button onClick={handleSaveEmail} disabled={saving} className="w-full sm:w-auto">
            {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {saving ? 'Saving…' : 'Save templates'}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
