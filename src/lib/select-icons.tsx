import * as React from 'react';
import {
  Activity,
  AlertCircle,
  Archive,
  Award,
  Banknote,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  Coins,
  CreditCard,
  FileText,
  Folder,
  HeartPulse,
  Landmark,
  Layers,
  ListFilter,
  MapPin,
  Package,
  Percent,
  Receipt,
  Settings2,
  ShieldCheck,
  Tag,
  TrendingDown,
  TrendingUp,
  Truck,
  User,
  UserCheck,
  Users,
  Wallet,
  XCircle,
  type LucideIcon,
} from 'lucide-react';

const collectText = (node: React.ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(' ');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return collectText(node.props.children);
  }
  return '';
};

/**
 * Gives every select option a meaningful icon based on its value and label.
 * Keeping this in the shared SelectItem means every dropdown in the app gets
 * the same treatment without changing dozens of individual forms.
 */
export const getSelectOptionIcon = (
  value: string | undefined,
  children: React.ReactNode
): LucideIcon => {
  const text = `${value ?? ''} ${collectText(children)}`.toLowerCase().replace(/[_-]+/g, ' ');

  if (/^(all|any)\b/.test(text) || /\b(all (status|type|category|department|role|shift|account|period|year)s?)\b/.test(text)) {
    return Layers;
  }

  if (/\b(approved|active|completed|complete|paid|posted|present|enabled|success|verified|regular)\b/.test(text)) {
    return CheckCircle2;
  }
  if (/\b(pending|processing|partial|partially paid|draft|scheduled|upcoming|on leave|leave)\b/.test(text)) {
    return Clock;
  }
  if (/\b(rejected|declined|inactive|unpaid|overdue|failed|absent|cancelled|canceled|disabled|archived|lost)\b/.test(text)) {
    return XCircle;
  }
  if (/\b(overdue|warning|late|missing|required|error)\b/.test(text)) {
    return AlertCircle;
  }

  if (/\b(salary|wage|payroll|payslip|allowance|bonus|13th month|compensation)\b/.test(text)) {
    return Wallet;
  }
  if (/\b(cash|bank|gcash|maya|payment|payout|transfer|deposit)\b/.test(text)) {
    return Banknote;
  }
  if (/\b(tax|withholding|bir|deduction)\b/.test(text)) {
    return Receipt;
  }
  if (/\b(sss|philhealth|pag ibig|pagibig|statutory|insurance|benefit|contributions?)\b/.test(text)) {
    return ShieldCheck;
  }
  if (/\b(receivable|payable|accrued|advance|loan|credit|debit|ledger|journal|asset|liability|equity|capital|revenue|expense)\b/.test(text)) {
    if (/\b(revenue|income|credit|gain)\b/.test(text)) return TrendingUp;
    if (/\b(expense|debit|loss)\b/.test(text)) return TrendingDown;
    return Landmark;
  }

  if (/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/.test(text)) {
    return CalendarDays;
  }
  if (/\b(19|20)\d{2}\b/.test(text)) {
    return CalendarDays;
  }
  if (/\b(cutoff|period|month|year|date|range|daily|weekly|semi monthly|monthly|annual|quarter)\b/.test(text)) {
    return CalendarDays;
  }
  if (/\b(morning|afternoon|evening|night|graveyard|shift|time|hour)\b/.test(text) || /\d{1,2}:\d{2}/.test(text)) {
    return Clock;
  }

  if (/\b(employee|staff|personnel|user|member|customer|client|applicant|candidate|male|female)\b/.test(text)) {
    return /\b(customer|client)\b/.test(text) ? UserCheck : User;
  }
  if (/\b(department|section|division|branch|office|company|organization|business|supplier|vendor)\b/.test(text)) {
    return Building2;
  }
  if (/\b(role|position|job|title|employment|regular|probationary|contractual|part time|full time|intern)\b/.test(text)) {
    return Briefcase;
  }
  if (/\b(product|item|inventory|stock|material|equipment|fixed asset)\b/.test(text)) {
    return Package;
  }
  if (/\b(category|type|group|class|classification)\b/.test(text)) {
    return Folder;
  }
  if (/\b(unit|quantity|piece|percent|percentage|rate|amount|price|total)\b/.test(text)) {
    return /\b(percent|percentage|rate)\b/.test(text) ? Percent : Coins;
  }
  if (/\b(project|task|activity|service|report|document|file)\b/.test(text)) {
    return FileText;
  }
  if (/\b(location|address|site|place|city|province|region)\b/.test(text)) {
    return MapPin;
  }
  if (/\b(priority|level|tier|grade|rank)\b/.test(text)) {
    return Award;
  }
  if (/\b(health|medical|sick|wellness)\b/.test(text)) {
    return HeartPulse;
  }
  if (/\b(credit card|card)\b/.test(text)) {
    return CreditCard;
  }
  if (/\b(settings?|preferences?|config)\b/.test(text)) {
    return Settings2;
  }
  if (/\b(filter|sort|order)\b/.test(text)) {
    return ListFilter;
  }
  if (/\b(truck|delivery|shipment)\b/.test(text)) {
    return Truck;
  }
  if (/\b(archive|old|history)\b/.test(text)) {
    return Archive;
  }
  if (/\b(team|group|department head)\b/.test(text)) {
    return Users;
  }
  if (/\b(activity|status|state)\b/.test(text)) {
    return Activity;
  }

  return Tag;
};

export const SelectOptionIcon = ({
  icon: Icon,
}: {
  icon: LucideIcon;
}) => (
  <Icon
    aria-hidden="true"
    className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors duration-150 group-data-[state=checked]:text-primary"
  />
);

export const SelectFallbackIcon = Circle;
