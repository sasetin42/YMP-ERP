'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  ImageIcon,
  KeyRound,
  Layers,
  Mail,
  Monitor,
  Palette,
  RefreshCw,
  Save,
  Send,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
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
import { updateDocument } from '@/lib/firestore';
import {
  createDefaultEmailTemplates,
  EMAIL_TEMPLATE_DEFINITIONS,
  EMAIL_TEMPLATE_KEYS,
  defaultEmailTemplateDesign,
  EMAIL_TEMPLATE_FONT_OPTIONS,
  emailTemplateSampleData,
  normalizeEmailColor,
  normalizeEmailTemplateDesign,
  renderEmailTemplate,
  validateEmailTemplate,
  validateEmailTemplateSet,
  type EmailTemplateDesign,
  type EmailTemplateKey,
} from '@/lib/email-templates';

interface EmailSmtpTabProps {
  settings: any;
  onInputChange: (field: string, value: any) => void;
  onSwitchChange: (field: string, checked: boolean) => void;
  onSaveConfiguration: () => void;
  onSettingsSaved?: (settings?: Record<string, unknown>) => void;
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
  'emailLogo',
  'emailTemplateDesign',
];

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string') return error;
  return 'The email service could not complete this request.';
}

const PREVIEW_CTA: Record<string, string> = {
  invoice: 'View invoice',
  'purchase-order': 'View purchase order',
  'payment-receipt': 'View collections',
  'payment-reminder': 'View invoice',
  'delivery-receipt': 'Open procurement',
  'attendance-report': 'Open attendance',
  payslip: 'Open my payslip',
  'leave-status': 'View leave request',
  'low-stock': 'Review inventory',
  'password-reset': 'Reset password',
  welcome: 'Sign in to the ERP',
  'system-announcement': 'Open the ERP',
};

function previewHighlightsFor(key: EmailTemplateKey, data: Record<string, string>) {
  const rows: Record<string, Array<[string, string]>> = {
    invoice: [['Invoice number', data.invoiceNumber], ['Amount due', `${data.currency} ${data.amount}`], ['Due date', data.dueDate]],
    'purchase-order': [['Purchase order', data.poNumber], ['Order value', `${data.currency} ${data.amount}`], ['Expected delivery', data.expectedDelivery]],
    'payment-receipt': [['Receipt number', data.receiptNumber], ['Amount received', `${data.currency} ${data.amount}`], ['Balance due', `${data.currency} ${data.balanceDue}`], ['Payment date', data.paymentDate]],
    'payment-reminder': [['Invoice', data.invoiceNumber], ['Outstanding balance', `${data.currency} ${data.balanceDue}`], ['Due date', data.dueDate], ['Days overdue', data.daysOverdue]],
    'delivery-receipt': [['Delivery receipt', data.drNumber], ['Purchase order', data.poNumber], ['Delivered', data.deliveryDate], ['Received by', data.receivedBy]],
    'attendance-report': [['Report date', data.date], ['Present', `${data.present} / ${data.totalEmployees}`], ['Late', data.late], ['Absent', data.absent]],
    payslip: [['Pay period', data.payPeriod], ['Pay date', data.payDate], ['Net pay', `${data.currency} ${data.netPay}`], ['Deductions', `${data.currency} ${data.deductions}`]],
    'leave-status': [['Leave type', data.leaveType], ['Dates', `${data.startDate} – ${data.endDate}`], ['Status', data.status], ['Approver', data.approverName]],
    'low-stock': [['Item', data.itemName], ['SKU', data.sku], ['On hand', `${data.currentStock} ${data.unit}`], ['Reorder level', `${data.reorderLevel} ${data.unit}`]],
    'system-announcement': [['Effective date', data.effectiveDate]],
  };
  return (rows[key] || []).filter(([, value]) => Boolean(value));
}

const MAX_EMAIL_LOGO_DATA_URL = 260000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('The selected image could not be read.'));
    reader.readAsDataURL(file);
  });
}

function loadImageFile(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The selected file is not a valid image.'));
    image.src = source;
  });
}

function optimizeEmailLogo(image: HTMLImageElement) {
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (!sourceWidth || !sourceHeight) throw new Error('The selected image has no usable dimensions.');

  let dataUrl = '';
  let width = 0;
  let height = 0;
  for (const maxDimension of [320, 256, 192, 160]) {
    const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
    width = Math.max(1, Math.round(sourceWidth * scale));
    height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The browser could not process this image.');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length <= MAX_EMAIL_LOGO_DATA_URL) break;
  }

  if (dataUrl.length > MAX_EMAIL_LOGO_DATA_URL) {
    throw new Error('The logo is still too detailed after optimization. Please use a simpler transparent PNG.');
  }

  const base64 = dataUrl.split(',')[1] || '';
  return {
    dataUrl,
    width,
    height,
    bytes: Math.ceil((base64.length * 3) / 4),
  };
}

function EmailColorField({
  id,
  label,
  value,
  fallback,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commitDraft = () => {
    const next = normalizeEmailColor(draft, fallback);
    setDraft(next);
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          id={`${id}-picker`}
          type="color"
          value={normalizeEmailColor(draft, fallback)}
          onChange={(event) => {
            setDraft(event.target.value);
            onChange(event.target.value);
          }}
          className="h-9 w-10 shrink-0 cursor-pointer rounded-md border bg-background p-1"
          aria-label={`${label} picker`}
        />
        <Input
          id={id}
          value={draft}
          maxLength={7}
          spellCheck={false}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commitDraft();
          }}
          className="h-9 font-mono text-xs uppercase"
        />
      </div>
    </div>
  );
}

export function EmailSmtpTab({
  settings,
  onInputChange,
  onSwitchChange,
  onSaveConfiguration,
  onSettingsSaved,
}: EmailSmtpTabProps) {
  const { toast } = useToast();
  const [smtpPassword, setSmtpPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState<EmailTemplateKey>('invoice');
  const [activeCategory, setActiveCategory] = useState('All');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [processingLogo, setProcessingLogo] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const emailLogoInputRef = useRef<HTMLInputElement>(null);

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
  const categories = useMemo(
    () => ['All', ...Array.from(new Set(EMAIL_TEMPLATE_KEYS.map((key) => EMAIL_TEMPLATE_DEFINITIONS[key].category)))],
    [],
  );
  const visibleTemplateKeys = useMemo(
    () => EMAIL_TEMPLATE_KEYS.filter((key) => activeCategory === 'All' || EMAIL_TEMPLATE_DEFINITIONS[key].category === activeCategory),
    [activeCategory],
  );
  const sampleData = useMemo(
    () => ({
      ...emailTemplateSampleData,
      companyName: settings.companyName || settings.invoiceHeaderName || 'Yamashita Mold Philippines Corporation',
      companyEmail: settings.companyEmail || 'contact@yamashitamold.ph',
      companyPhone: settings.companyPhone || '',
      companyAddress: settings.companyAddress || '',
      companyWebsite: settings.companyWebsite || '',
    }),
    [settings.companyName, settings.invoiceHeaderName, settings.companyEmail, settings.companyPhone, settings.companyAddress, settings.companyWebsite],
  );
  const preview = renderEmailTemplate(template, sampleData);
  const validation = useMemo(() => validateEmailTemplate(template, definition), [template, definition]);
  const previewHighlights = useMemo(() => previewHighlightsFor(activeTemplate, sampleData), [activeTemplate, sampleData]);
  const logoUrl = settings.emailLogo || settings.invoiceLogo || settings.companyLogo || '/ymplogo.png';
  const companyName = sampleData.companyName;
  const design = useMemo(() => normalizeEmailTemplateDesign(settings.emailTemplateDesign), [settings.emailTemplateDesign]);
  const designFont = EMAIL_TEMPLATE_FONT_OPTIONS.find((font) => font.value === design.fontFamily) || EMAIL_TEMPLATE_FONT_OPTIONS[0];
  const fontStack = designFont.stack;
  const headerBackground = design.headerStyle === 'solid'
    ? design.headerColor
    : `linear-gradient(135deg, ${design.headerColor} 0%, ${design.headerAccentColor} 55%, ${design.buttonColor} 100%)`;
  const customEmailLogo = Boolean(settings.emailLogo);

  const updateDesign = (field: keyof EmailTemplateDesign, value: unknown) => {
    onInputChange('emailTemplateDesign', { ...design, [field]: value });
  };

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

    const templateErrors = validateEmailTemplateSet(templates).map((issue) => {
      const problems: string[] = [];
      if (issue.missing.length) problems.push(`missing ${issue.missing.map((name) => `{{${name}}}`).join(', ')}`);
      if (issue.unknown.length) problems.push(`unknown ${issue.unknown.map((name) => `{{${name}}}`).join(', ')}`);
      return `${issue.label}: ${problems.join('; ')}`;
    });
    if (templateErrors.length) {
      toast({
        variant: 'destructive',
        title: 'Fix placeholders before saving',
        description: templateErrors.slice(0, 2).join(' · '),
      });
      return;
    }

    setSaving(true);
    try {
      const payload = EMAIL_SETTING_FIELDS.reduce<Record<string, unknown>>((result, field) => {
        result[field] = field === 'emailTemplates'
          ? templates
          : field === 'emailTemplateDesign'
            ? design
            : settings[field];
        return result;
      }, {});

      // Keep parent form state in sync immediately
      Object.entries(payload).forEach(([k, v]) => onInputChange(k, v));

      let cloudSuccess = false;
      let passwordSetAfterSave = Boolean(settings.emailSmtpPasswordSet);
      try {
        const result = await saveEmailSettings({
          settings: payload,
          smtpPassword: smtpPassword.trim() || undefined,
        });
        cloudSuccess = true;
        if (result?.passwordSet) {
          passwordSetAfterSave = true;
          onInputChange('emailSmtpPasswordSet', true);
        }
        if (smtpPassword.trim()) setSmtpPassword('');
      } catch (cfError) {
        console.warn('Cloud Function saveEmailSettings unavailable, persisting directly to Firestore:', cfError);
      }

      // Always persist to Firestore settings/main document to guarantee no data loss
      const savedAt = new Date().toISOString();
      await updateDocument('settings', 'main', { ...payload, settingsLastSavedAt: savedAt });
      const savedValues: Record<string, unknown> = { ...payload, settingsLastSavedAt: savedAt };
      if (cloudSuccess) savedValues.emailSmtpPasswordSet = passwordSetAfterSave;
      onSettingsSaved?.(savedValues);

      toast({
        title: 'Email settings saved',
        description: cloudSuccess
          ? 'SMTP configuration, credentials, and templates are now stored in system settings.'
          : 'Email configuration and templates have been saved to Firestore.',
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
      try {
        await saveEmailSettings({ settings: { emailProvider: provider }, clearSmtpPassword: true });
      } catch (e) {
        console.warn('Cloud Function clear password failed, updating Firestore directly:', e);
      }
      const savedAt = new Date().toISOString();
      await updateDocument('settings', 'main', { emailSmtpPasswordSet: false, settingsLastSavedAt: savedAt });
      onInputChange('emailSmtpPasswordSet', false);
      onSettingsSaved?.({ emailSmtpPasswordSet: false, settingsLastSavedAt: savedAt });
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
    if (!validation.valid) {
      const problems = [
        validation.missing.length ? `missing ${validation.missing.map((name) => `{{${name}}}`).join(', ')}` : '',
        validation.unknown.length ? `unknown ${validation.unknown.map((name) => `{{${name}}}`).join(', ')}` : '',
      ].filter(Boolean).join('; ');
      toast({
        variant: 'destructive',
        title: 'Fix the active template first',
        description: problems,
      });
      return;
    }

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
        templateKey: activeTemplate,
        templateData: sampleData,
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

  const handleResetAllTemplates = () => {
    if (!window.confirm('Reset every email template to its default design? Your custom template text will be replaced.')) return;
    onInputChange('emailTemplates', createDefaultEmailTemplates());
    toast({ title: 'Templates reset', description: 'All templates were restored to the branded ERP defaults. Save to persist the change.' });
  };

  const handleEmailLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      toast({ variant: 'destructive', title: 'Unsupported file', description: 'Choose a PNG, JPEG, WebP, or SVG image.' });
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast({ variant: 'destructive', title: 'Image too large', description: 'Choose an image smaller than 8 MB.' });
      return;
    }

    setProcessingLogo(true);
    try {
      const source = await readFileAsDataUrl(file);
      const image = await loadImageFile(source);
      const optimized = optimizeEmailLogo(image);
      onInputChange('emailLogo', optimized.dataUrl);
      toast({
        title: 'Email logo ready',
        description: `Optimized to ${optimized.width}×${optimized.height} PNG (${Math.max(1, Math.round(optimized.bytes / 1024))} KB). Save email settings to apply it to every template.`,
      });
    } catch (error) {
      toast({ variant: 'destructive', title: 'Could not optimize logo', description: errorMessage(error) });
    } finally {
      setProcessingLogo(false);
    }
  };

  const handleRemoveEmailLogo = () => {
    onInputChange('emailLogo', '');
    toast({ title: 'Custom email logo removed', description: 'Email templates will use the branding logo until a new logo is uploaded.' });
  };

  const handleResetEmailDesign = () => {
    onInputChange('emailTemplateDesign', { ...defaultEmailTemplateDesign });
    toast({ title: 'Email design reset', description: 'The branded email shell was restored to its default design. Save to persist the change.' });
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
          <CardTitle className="flex items-center gap-2"><Palette className="h-5 w-5 text-primary" /> Email Design &amp; Logo</CardTitle>
          <CardDescription>Upload one high-resolution logo and define the header, palette, typography, and layout used by every transactional email.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-4 rounded-xl border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-border bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl} alt={`${companyName} email logo`} className="max-h-full max-w-full object-contain" />
              </div>
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Label className="text-sm font-semibold">Email template logo</Label>
                  <Badge variant="outline" className={cn('px-1.5 py-0 text-[10px]', customEmailLogo ? 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300' : 'text-muted-foreground')}>
                    {customEmailLogo ? 'Custom' : 'Branding fallback'}
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Upload a transparent PNG, ideally 320×320 or larger. The ERP converts it to a high-resolution PNG and embeds it inline, so it stays sharp in Gmail, Outlook, and Apple Mail.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => emailLogoInputRef.current?.click()} disabled={processingLogo}>
                    {processingLogo ? <RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Upload className="mr-2 h-3.5 w-3.5" />}
                    {processingLogo ? 'Optimizing…' : 'Upload email logo'}
                  </Button>
                  {customEmailLogo && (
                    <Button type="button" variant="ghost" size="sm" onClick={handleRemoveEmailLogo} disabled={processingLogo}>
                      <Trash2 className="mr-2 h-3.5 w-3.5" /> Use branding logo
                    </Button>
                  )}
                </div>
                <input
                  ref={emailLogoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={handleEmailLogoUpload}
                />
                <p className="text-[11px] text-muted-foreground">Applied to all 12 templates and included in test emails after saving.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="emailHeaderLabel">Header label</Label>
                <Input
                  id="emailHeaderLabel"
                  value={design.headerLabel}
                  maxLength={60}
                  onChange={(event) => updateDesign('headerLabel', event.target.value)}
                  placeholder="YAMASHITA ERP"
                />
                <p className="text-xs text-muted-foreground">The small line above the company name.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Email font</Label>
                  <Select value={design.fontFamily} onValueChange={(value) => updateDesign('fontFamily', value)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {EMAIL_TEMPLATE_FONT_OPTIONS.map((font) => (
                        <SelectItem key={font.value} value={font.value}>{font.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Logo size</Label>
                  <Select value={String(design.logoSize)} onValueChange={(value) => updateDesign('logoSize', Number(value))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[48, 56, 64, 72, 80, 88, 96].map((size) => (
                        <SelectItem key={size} value={String(size)}>{size}px</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Header style</Label>
                <Select value={design.headerStyle} onValueChange={(value) => updateDesign('headerStyle', value)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gradient">Brand gradient</SelectItem>
                    <SelectItem value="solid">Solid color</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t pt-5">
            <div>
              <p className="text-sm font-semibold">Brand palette</p>
              <p className="text-xs text-muted-foreground">Colors are sent as inline styles for consistent rendering in email clients.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <EmailColorField id="emailHeaderColor" label="Header color" value={design.headerColor} fallback={defaultEmailTemplateDesign.headerColor} onChange={(value) => updateDesign('headerColor', value)} />
              <EmailColorField id="emailHeaderAccentColor" label="Header accent" value={design.headerAccentColor} fallback={defaultEmailTemplateDesign.headerAccentColor} onChange={(value) => updateDesign('headerAccentColor', value)} />
              <EmailColorField id="emailButtonColor" label="Button color" value={design.buttonColor} fallback={defaultEmailTemplateDesign.buttonColor} onChange={(value) => updateDesign('buttonColor', value)} />
              <EmailColorField id="emailHeadingColor" label="Heading text" value={design.headingColor} fallback={defaultEmailTemplateDesign.headingColor} onChange={(value) => updateDesign('headingColor', value)} />
              <EmailColorField id="emailBodyTextColor" label="Body text" value={design.bodyTextColor} fallback={defaultEmailTemplateDesign.bodyTextColor} onChange={(value) => updateDesign('bodyTextColor', value)} />
              <EmailColorField id="emailFooterBackgroundColor" label="Footer background" value={design.footerBackgroundColor} fallback={defaultEmailTemplateDesign.footerBackgroundColor} onChange={(value) => updateDesign('footerBackgroundColor', value)} />
            </div>
          </div>

          <div className="grid gap-3 border-t pt-5 sm:grid-cols-3">
            <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
              <div><Label className="text-sm">Show logo</Label><p className="text-[11px] text-muted-foreground">Display the email logo.</p></div>
              <Switch checked={design.showLogo} onCheckedChange={(checked) => updateDesign('showLogo', checked)} />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
              <div><Label className="text-sm">Summary cards</Label><p className="text-[11px] text-muted-foreground">Invoice and record highlights.</p></div>
              <Switch checked={design.showHighlights} onCheckedChange={(checked) => updateDesign('showHighlights', checked)} />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
              <div><Label className="text-sm">Company footer</Label><p className="text-[11px] text-muted-foreground">Contact details below the email.</p></div>
              <Switch checked={design.showFooter} onCheckedChange={(checked) => updateDesign('showFooter', checked)} />
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-3 border-t bg-muted/20 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">One shell applies to every template. The preview in the studio updates instantly.</p>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button type="button" variant="outline" onClick={handleResetEmailDesign} className="w-full sm:w-auto">
              <RefreshCw className="mr-2 h-4 w-4" /> Reset design
            </Button>
            <Button onClick={handleSaveEmail} disabled={saving} className="w-full sm:w-auto">
              {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              {saving ? 'Saving…' : 'Save design'}
            </Button>
          </div>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Layers className="h-5 w-5 text-primary" /> Email Template Studio</CardTitle>
          <CardDescription>Design every transactional message with a live branded preview. Use placeholders such as <code className="rounded bg-muted px-1">{'{{customerName}}'}</code>; they are replaced when the email is sent.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col gap-4 rounded-2xl border border-primary/15 bg-gradient-to-r from-primary/[0.08] via-sky-500/[0.05] to-transparent p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white p-2 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl} alt={`${companyName} logo`} className="max-h-full max-w-full object-contain" />
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-semibold"><ImageIcon className="h-3.5 w-3.5 text-primary" /> Branded email shell</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Every email uses the email logo and design configured here. The branding logo remains available as a fallback.</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 className="mr-1 h-3 w-3" /> {customEmailLogo ? 'Custom email logo' : 'Branding logo'}
              </Badge>
              <Button type="button" variant="ghost" size="sm" onClick={handleResetAllTemplates} className="text-xs">Reset all</Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setActiveCategory(category)}
                className={cn(
                  'rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors',
                  activeCategory === category ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted',
                )}
              >
                {category}
              </button>
            ))}
            <span className="ml-auto text-[11px] text-muted-foreground">{visibleTemplateKeys.length} templates</span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {visibleTemplateKeys.map((key) => {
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
                    <Badge variant="outline" className="mt-2 px-1.5 py-0 text-[9px] uppercase tracking-wide text-muted-foreground">{item.category}</Badge>
                  </span>
                  {selected ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> : <Sparkles className="h-4 w-4 shrink-0 text-muted-foreground/40" />}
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
              {!validation.valid && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-semibold">Placeholder check needs attention</p>
                    {validation.missing.length > 0 && <p>Missing required: {validation.missing.map((name) => `{{${name}}}`).join(', ')}</p>}
                    {validation.unknown.length > 0 && <p>Unknown (will render blank): {validation.unknown.map((name) => `{{${name}}}`).join(', ')}</p>}
                  </div>
                </div>
              )}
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
              <div className="flex items-center justify-between gap-2">
                <Label>Live preview</Label>
                <div className="flex items-center gap-1 rounded-lg border bg-card p-0.5">
                  <Button type="button" variant={previewDevice === 'desktop' ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" onClick={() => setPreviewDevice('desktop')} aria-label="Desktop preview">
                    <Monitor className="h-3.5 w-3.5" />
                  </Button>
                  <Button type="button" variant={previewDevice === 'mobile' ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" onClick={() => setPreviewDevice('mobile')} aria-label="Mobile preview">
                    <Smartphone className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="rounded-2xl border bg-slate-100 p-3 dark:bg-slate-950/30">
                <div className={cn('mx-auto overflow-hidden rounded-xl bg-white shadow-xl transition-all', previewDevice === 'mobile' ? 'w-[320px] max-w-full' : 'w-full')}>
                  <div className="p-5 text-white" style={{ background: headerBackground, fontFamily: fontStack }}>
                    <div className="flex items-center gap-3">
                      {design.showLogo && (
                        <div className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1.5" style={{ width: design.logoSize + 16, height: design.logoSize + 16 }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={logoUrl} alt={`${companyName} logo`} className="object-contain" style={{ maxWidth: design.logoSize, maxHeight: design.logoSize }} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[8px] font-bold uppercase tracking-[0.16em] text-blue-200">{design.headerLabel}</p>
                        <p className="break-words text-sm font-bold leading-snug">{companyName}</p>
                      </div>
                    </div>
                    <span className="mt-4 inline-block rounded-full border border-blue-200/30 px-2 py-1 text-[8px] font-bold uppercase tracking-[0.12em] text-blue-100">{definition.category}</span>
                  </div>
                  <div className="max-h-[430px] overflow-y-auto p-5" style={{ fontFamily: fontStack }}>
                    <p className="break-words text-base font-extrabold leading-snug" style={{ color: design.headingColor }}>{preview.subject || 'No subject'}</p>
                    <div className="mt-4 space-y-3 text-[12px] leading-relaxed" style={{ color: design.bodyTextColor }}>
                      {(preview.body || 'No message body').split(/\n{2,}/).map((paragraph, index) => (
                        <p key={`${activeTemplate}-paragraph-${index}`} className="whitespace-pre-line break-words">{paragraph}</p>
                      ))}
                    </div>
                    {design.showHighlights && previewHighlights.length > 0 && (
                      <div className="mt-4 grid grid-cols-2 gap-2">
                        {previewHighlights.map(([label, value]) => (
                          <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                            <p className="text-[8px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
                            <p className="mt-0.5 break-words text-[10px] font-bold" style={{ color: design.headingColor }}>{value}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    <span className="mt-4 inline-block rounded-lg px-3 py-2 text-[10px] font-bold text-white" style={{ backgroundColor: design.buttonColor }}>{PREVIEW_CTA[activeTemplate] || 'Open the ERP'} →</span>
                    <p className="mt-4 border-t border-slate-200 pt-3 text-[9px] leading-relaxed text-slate-400">This is an automated message from the {companyName} ERP.</p>
                  </div>
                  {design.showFooter && (
                    <div className="border-t border-slate-200 p-4" style={{ backgroundColor: design.footerBackgroundColor }}>
                      <p className="text-[10px] font-bold" style={{ color: design.headingColor }}>{companyName}</p>
                      <p className="mt-0.5 break-words text-[8px] leading-relaxed text-slate-400">{settings.companyAddress || 'Company address from System Settings'}</p>
                    </div>
                  )}
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Responsive HTML, the saved logo, palette, typography, summary cards, and a call-to-action are applied on the server. Test emails use the saved configuration, so save changes before sending.
              </p>
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex justify-end border-t bg-muted/20">
          <Button onClick={handleSaveEmail} disabled={saving} className="w-full sm:w-auto">
            {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {saving ? 'Saving…' : 'Save templates & design'}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
