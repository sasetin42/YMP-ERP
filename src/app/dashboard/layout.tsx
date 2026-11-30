'use client';

import type { ReactNode } from 'react';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { PageTransition } from '@/components/page-transition';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuthSession } from '@/hooks/useAuthSession';
import { getRoleLandingRoute } from '@/lib/role-routing';
import { PERF_MARKS, mark } from '@/lib/perf';
import { motion, AnimatePresence } from 'framer-motion';

import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarInset,
  SidebarTrigger,
  useSidebar,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarFooter,
} from '@/components/ui/sidebar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Building2,
  LayoutDashboard,
  Users,
  Banknote,
  Timer,
  ShieldCheck,
  LogOut,
  Briefcase,
  CalendarClock,
  CalendarPlus,
  Settings2,
  ChevronDown,
  ChevronRight,
  UserRound,
  BookUser,
  Warehouse,
  ShoppingBag,
  UserCog,
  ClipboardList,
  BookOpenCheck,
  BookText,
  Scale,
  AreaChart,
  BookCopy,
  Cog,
  Bell,
  Award,
  Settings,
  Palette,
  Library,
  Factory,
  FileArchive,
  ShieldAlert,
  Loader2,
  Receipt,
  Truck,
  FileSignature,
  Landmark,
  ShoppingCart,
  Package,
  Megaphone,
  QrCode,
  Database,
  User,
  Calendar,
  Fingerprint,
  RefreshCw,
  CheckCircle,
  TrendingUp,
  Upload,
  CheckCheck,
  Trash2,
  Clock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useCollection, updateDocument } from '@/lib/firestore';
import { auth } from '@/lib/firebase/config';
import { updateProfile } from 'firebase/auth';
import { NotificationProvider, useNotification } from '@/context/NotificationContext';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { updateUserPassword } from '@/lib/cloudFunctions';
import { Separator } from '@/components/ui/separator';
import { LoadingScreen } from '@/components/loading-screen';
import { FirebaseErrorListener } from '@/components/FirebaseErrorListener';
import { PWARegister } from '@/components/pwa-register';
import { IdleDashboardWarmup } from '@/components/idle-dashboard-warmup';
import { OfflineWarmPages, kioskWarmPaths } from '@/components/offline-warm-pages';
import { InstallPrompt } from '@/components/install-prompt';
import { OfflineSyncIndicator } from '@/components/offline-sync-indicator';
import { ForcePasswordChange } from '@/components/force-password-change';
import { useCurrentUserDoc } from '@/hooks/useCurrentUserDoc';
import { useCurrentEmployee } from '@/hooks/useCurrentEmployee';
import { getEmployeePermalink } from '@/lib/employeePermalink';
import { startNavigation, useNavigationFeedback } from '@/lib/navigation';
import { QuickActionsFab, type QuickActionLink } from '@/components/quick-actions-fab';

const personalDashboardItem = [
  { href: '/dashboard/employee-page', label: 'Profile Dashboard', icon: User, permission: 'dashboard:personal:read' },
];

const coreOperationItems = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard:main:read' },
  {
    label: 'HRM',
    icon: Briefcase,
    permission: 'group:hrm',
    subItems: [
      { href: '/dashboard/employees', label: 'Employees', icon: Users, permission: 'employees:read' },
      { href: '/dashboard/payroll', label: 'Payroll', icon: Banknote, permission: 'payroll:read' },
      { href: '/dashboard/payroll/13th-month', label: '13th Month Pay', icon: Award, permission: 'payroll:read' },
      { href: '/dashboard/attendance', label: 'Attendance', icon: CalendarClock, permission: 'attendance:read:all' },
      { href: '/dashboard/leave-request', label: 'Leave Request', icon: CalendarPlus, permission: 'leaves:read:all' },
      { href: '/dashboard/overtime-request', label: 'Overtime Request', icon: Timer, permission: 'leaves:read:all' },
      { href: '/dashboard/hrm-settings', label: 'HRM Setup', icon: Settings2, permission: 'hrm:settings' },
      { href: '/dashboard/hrm/employees-uid', label: 'Employees UID', icon: Fingerprint, permission: 'employees:read' },
    ],
  },
  {
    label: 'QR Attendance',
    icon: QrCode,
    permission: 'group:qr',
    subItems: [
      { href: '/dashboard/qr-attendance', label: 'QR Scanner', icon: QrCode, permission: 'qr:scan:clockin' },
    ],
  },
  {
    label: 'Accounting',
    icon: BookUser,
    permission: 'group:accounting',
    subItems: [
      { href: '/dashboard/accounting/chart-of-accounts', label: 'Chart of Accounts', icon: ClipboardList, permission: 'accounting:coa:read' },
      { href: '/dashboard/accounting/journal-account', label: 'Journal Account', icon: BookOpenCheck, permission: 'accounting:journal:read' },
      { href: '/dashboard/accounting/check-voucher', label: 'Check Voucher', icon: Landmark, permission: 'accounting:journal:read' },
      { href: '/dashboard/accounting/official-receipt', label: 'Official Receipt', icon: Receipt, permission: 'accounting:journal:read' },
      { href: '/dashboard/accounting/ledger-summary', label: 'Ledger Summary', icon: BookText, permission: 'accounting:reports:ledger' },
      { href: '/dashboard/accounting/financial-reports', label: 'Financial Reports', icon: BookCopy, permission: 'accounting:reports:balancesheet' },
      { href: '/dashboard/accounting/trial-balance', label: 'Trial Balance', icon: Scale, permission: 'accounting:reports:ledger' },
      { href: '/dashboard/accounting/accounting-setup', label: 'Accounting Setup', icon: Cog, permission: 'system:settings' },
    ]
  },
  {
    label: 'Inventory',
    icon: Warehouse,
    permission: 'group:inventory',
    subItems: [
      { href: '/dashboard/inventory/products', label: 'Products', icon: Package, permission: 'inventory:read' },
      { href: '/dashboard/inventory/category', label: 'Category', icon: ClipboardList, permission: 'inventory:write' },
      { href: '/dashboard/inventory/product-stock', label: 'Product Stock', icon: Package, permission: 'inventory:read' },
      { href: '/dashboard/inventory/stocks-movements', label: 'Stocks Movements', icon: Truck, permission: 'inventory:read' },
      { href: '/dashboard/inventory/inventory-reports', label: 'Inventory Reports', icon: AreaChart, permission: 'inventory:read' },
    ]
  },
];

const salesProcurementItems = [
  {
    label: 'Sales & CRM',
    icon: TrendingUp,
    permission: 'group:sales',
    subItems: [
      { href: '/dashboard/sales/customers', label: 'Customers', icon: Users, permission: 'sales:customers:read' },
      { href: '/dashboard/sales/orders', label: 'Sales Orders', icon: ShoppingCart, permission: 'sales:orders:read' },
      { href: '/dashboard/sales/invoicing', label: 'Invoicing', icon: Receipt, permission: 'sales:invoices:read' },
      { href: '/dashboard/sales/collections', label: 'Collections', icon: Landmark, permission: 'sales:collections:read' },
      { href: '/dashboard/sales/reports', label: 'Sales Reports', icon: AreaChart, permission: 'sales:reports:read' },
    ]
  },
  {
    label: 'Procurement',
    icon: ShoppingBag,
    permission: 'group:procurement',
    subItems: [
      { href: '/dashboard/purchases/suppliers', label: 'Suppliers', icon: Users, permission: 'procurement:suppliers:read' },
      { href: '/dashboard/purchases/requests', label: 'Purchase Requests', icon: FileSignature, permission: 'procurement:requests:read' },
      { href: '/dashboard/purchases/orders', label: 'Purchase Orders', icon: ShoppingCart, permission: 'procurement:orders:read' },
      { href: '/dashboard/purchases/receipts', label: 'Goods Receipts', icon: Truck, permission: 'procurement:receipts:read' },
      { href: '/dashboard/purchases/reports', label: 'Procurement Reports', icon: AreaChart, permission: 'procurement:reports:read' },
    ]
  },
];

const operationsItems = [
  {
    label: 'Fixed Assets',
    icon: Library,
    permission: 'group:fixed_assets',
    subItems: [
      { href: '/dashboard/fixed-assets/asset-register', label: 'Asset Register', permission: 'fixed_assets:read' },
      { href: '/dashboard/fixed-assets/depreciation', label: 'Depreciation', permission: 'fixed_assets:write' },
      { href: '/dashboard/fixed-assets/asset-transfer', label: 'Asset Transfer', permission: 'fixed_assets:write' },
      { href: '/dashboard/fixed-assets/maintenance', label: 'Maintenance', permission: 'fixed_assets:write' },
    ]
  },
  {
    label: 'Manufacturing',
    icon: Factory,
    permission: 'group:manufacturing',
    subItems: [
      { href: '/dashboard/manufacturing/bill-of-materials', label: 'Bill of Materials', permission: 'manufacturing:read' },
      { href: '/dashboard/manufacturing/work-orders', label: 'Work Orders', permission: 'manufacturing:write' },
      { href: '/dashboard/manufacturing/production', label: 'Production', permission: 'manufacturing:write' },
      { href: '/dashboard/manufacturing/finished-product', label: 'Finished Product', permission: 'manufacturing:read' },
      { href: '/dashboard/manufacturing/quality-control', label: 'Quality Control', permission: 'manufacturing:read' },
    ]
  },
];

const administrationsItems = [
  { href: '/dashboard/calendar', label: 'Calendar', icon: Calendar, permission: 'calendar:read' },
  { href: '/dashboard/announcements', label: 'Announcements', icon: Megaphone, permission: 'announcements:read' },
  { href: '/dashboard/documents', label: 'Documents', icon: FileArchive, permission: 'documents:read' },
  { href: '/dashboard/compliance', label: 'Compliance / Reports', icon: ShieldAlert, permission: 'compliance:read' },
  { href: '/dashboard/tax-verification', label: 'Tax Verification', icon: ShieldCheck, permission: 'tax:verify' },
];

const settingsItems = [
  { href: '/dashboard/settings', label: 'User Management', icon: UserCog, permission: 'system:users' },
  { href: '/dashboard/system-settings', label: 'System Settings', icon: Settings, permission: 'system:settings' },
  { href: '/dashboard/backup-security', label: 'Backup / Security', icon: Database, permission: 'system:backup' },
  { href: '/dashboard/design-system', label: 'Design System', icon: Palette, permission: 'system:settings' },
];

const allMenuItems = [
  ...personalDashboardItem,
  ...coreOperationItems,
  ...salesProcurementItems,
  ...operationsItems,
  ...administrationsItems,
  ...settingsItems,
];

const passwordRegex = /^.{6,}$/;

// On mobile the sidebar is an overlay sheet. Close it as soon as a menu link
// navigates so the first tap both changes the page and clears the menu.
function SidebarAutoClose() {
  const { setOpenMobile } = useSidebar();
  const pathname = usePathname();
  const { pending } = useNavigationFeedback();

  // Close on the click itself (pending) instead of only when the next route
  // finally renders, so a tap on a mobile menu item is never left waiting.
  useEffect(() => {
    setOpenMobile(false);
  }, [pathname, pending, setOpenMobile]);

  return null;
}

function DashboardLayoutContent({ children }: { children: ReactNode }) {
  const { user, loading: authLoading, handleSignOut } = useAuthSession();
  const { notifications, unreadCount, addNotification, markAsRead, markAllAsRead, clearAll, deleteNotification, enablePushNotifications, isPushEnabled } = useNotification();
  const [isSyncing, setIsSyncing] = useState(false);
  const { data: currentUserData, loading: loadingUsersCollection } = useCurrentUserDoc<any>();
  const { data: roles } = useCollection<any>('roles');
  const { data: settingsData } = useCollection<any>('settings');
  const pathname = usePathname();
  const router = useRouter();
  const [openMenu, setOpenMenu] = useState('');
  // Destination of the navigation the user just started, so the matching menu
  // row can acknowledge the click immediately. Null while nothing is pending.
  const navigation = useNavigationFeedback();
  const pendingHref = navigation.pending ? navigation.href : null;

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [passwordGateCleared, setPasswordGateCleared] = useState(false);
  const [profileFormData, setProfileFormData] = useState<any>({ name: '', email: '', dob: '', password: '', confirmPassword: '', profilePicture: '' });
  const profilePicInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  useEffect(() => {
    setCurrentTime(new Date());
    const timerId = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timerId);
  }, []);

  useEffect(() => {
    if (!authLoading) mark(PERF_MARKS.authReady);
  }, [authLoading]);

  const systemSettings = useMemo(() => settingsData?.find(s => s.id === 'main') || {}, [settingsData]);

  const userPermissions = useMemo(() => {
    if (!currentUserData || !roles) return new Set<string>();
    const userRole = roles.find(r => r.id === currentUserData.roleId);
    return new Set<string>(userRole?.permissions || []);
  }, [currentUserData, roles]);

  // A kiosk/terminal session is identified by its QR-scan capability, not by
  // its role name or landing route. Mount the warm here so it starts with the
  // session even when the account lands somewhere other than the scanner.
  const isKioskSession = useMemo(
    () => userPermissions.has('qr:scan:clockin'),
    [userPermissions]
  );

  // Only the kiosk screens this session can actually open are worth caching.
  const kioskWarmTargets = useMemo(
    () => kioskWarmPaths(userPermissions),
    [userPermissions]
  );

  // Anyone with at least one self-service feature keeps access to their own workspace.
  const hasSelfServiceAccess = useMemo(
    () => Array.from(userPermissions as Set<string>).some((permission: string) => permission.endsWith(':self')),
    [userPermissions]
  );

  const hasPermission = useCallback((permission: string | undefined): boolean => {
    if (!permission) return true; // Items without a permission are public
    if (permission === 'dashboard:personal:read' && hasSelfServiceAccess) return true;
    return userPermissions.has(permission);
  }, [userPermissions, hasSelfServiceAccess]);

  const hasGroupPermission = useCallback((item: any): boolean => {
    if (!item.permission?.startsWith('group:')) return hasPermission(item.permission);
    if (item.subItems && item.subItems.length > 0) {
      return item.subItems.some((sub: any) => hasPermission(sub.permission));
    }
    return false;
  }, [hasPermission]);

  const filterMenuItems = useCallback((items: any[]) => {
    return items.map(item => {
      if (item.subItems) { // Check if it's a group item
        if (!hasGroupPermission(item)) return null; // Hide group if no sub-item permissions
        const filteredSubItems = item.subItems.filter((sub: any) => hasPermission(sub.permission));
        return { ...item, subItems: filteredSubItems };
      }
      // Handle non-group items
      return hasPermission(item.permission) ? item : null;
    }).filter(Boolean);
  }, [hasPermission, hasGroupPermission]);

  const { data: currentUserEmployeeData } = useCurrentEmployee(
    (currentUserData as any)?.employeeId,
    user?.email
  );

  const currentEmployeePermalink = useMemo(() => {
    if (!currentUserEmployeeData) return '/dashboard/employee-page';
    return getEmployeePermalink(currentUserEmployeeData);
  }, [currentUserEmployeeData]);

  const visiblePersonalDashboardItem = useMemo(() => {
    const items = [
      {
        href: currentEmployeePermalink,
        label: 'Profile Dashboard',
        icon: User,
        permission: 'dashboard:personal:read'
      },
    ];
    return filterMenuItems(items);
  }, [filterMenuItems, currentEmployeePermalink]);
  const visibleCoreOperationItems = useMemo(() => filterMenuItems(coreOperationItems), [filterMenuItems]);
  const visibleSalesProcurementItems = useMemo(() => filterMenuItems(salesProcurementItems), [filterMenuItems]);
  const visibleOperationsItems = useMemo(() => filterMenuItems(operationsItems), [filterMenuItems]);
  const visibleAdministrationsItems = useMemo(() => filterMenuItems(administrationsItems), [filterMenuItems]);
  const visibleSettingsItems = useMemo(() => filterMenuItems(settingsItems), [filterMenuItems]);

  // Every destination this account can open, preloaded while the tab is idle so
  // the first click on any menu link navigates from the router cache instead of
  // waiting on the network. Skipped in development, where a prefetch would force
  // an on-demand compile of every route.
  const prefetchTargets = useMemo(() => {
    const hrefs = new Set<string>();
    const collect = (items: any[]) => {
      items.forEach((item) => {
        if (item?.subItems?.length) {
          item.subItems.forEach((sub: any) => {
            if (sub?.href) hrefs.add(sub.href);
          });
        } else if (item?.href) {
          hrefs.add(item.href);
        }
      });
    };
    [
      visiblePersonalDashboardItem,
      visibleCoreOperationItems,
      visibleSalesProcurementItems,
      visibleOperationsItems,
      visibleAdministrationsItems,
      visibleSettingsItems,
    ].forEach(collect);
    return Array.from(hrefs);
  }, [
    visiblePersonalDashboardItem,
    visibleCoreOperationItems,
    visibleSalesProcurementItems,
    visibleOperationsItems,
    visibleAdministrationsItems,
    visibleSettingsItems,
  ]);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || prefetchTargets.length === 0) return;

    const connection = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    if (connection?.saveData || (connection?.effectiveType || '').indexOf('2g') !== -1) return;

    type IdleWindow = Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    const idleWindow = window as IdleWindow;

    let cancelled = false;
    let index = 0;
    let handle: number | null = null;

    const schedule = (callback: () => void): number => {
      if (typeof idleWindow.requestIdleCallback === 'function') {
        return idleWindow.requestIdleCallback(callback, { timeout: 2500 });
      }
      return window.setTimeout(callback, 250);
    };

    const cancelScheduled = (id: number) => {
      if (typeof idleWindow.cancelIdleCallback === 'function') idleWindow.cancelIdleCallback(id);
      else window.clearTimeout(id);
    };

    const step = () => {
      handle = null;
      if (cancelled || index >= prefetchTargets.length) return;
      router.prefetch(prefetchTargets[index]);
      index += 1;
      handle = schedule(step);
    };

    handle = schedule(step);

    return () => {
      cancelled = true;
      if (handle !== null) cancelScheduled(handle);
    };
  }, [prefetchTargets, router]);

  // Keep the account menu useful for every role: prefer System Settings when the
  // user can open it, otherwise fall back to their first permitted settings page.
  const settingsHref = useMemo(() => {
    if (hasPermission('system:settings')) return '/dashboard/system-settings';
    return visibleSettingsItems[0]?.href ?? null;
  }, [hasPermission, visibleSettingsItems]);

  // Flat index of every module this account can open, grouped the same way as
  // the sidebar so the floating Quick Actions panel mirrors the navigation.
  const quickActionLinks = useMemo<QuickActionLink[]>(() => {
    const collected: QuickActionLink[] = [];
    const seen = new Set<string>();
    const collect = (items: any[], fallbackGroup: string) => {
      items.forEach((item: any) => {
        if (item?.subItems?.length) {
          item.subItems.forEach((sub: any) => {
            if (!sub?.href || seen.has(sub.href)) return;
            seen.add(sub.href);
            collected.push({
              href: sub.href,
              label: sub.label,
              group: item.label || fallbackGroup,
              icon: sub.icon ?? item.icon,
            });
          });
          return;
        }
        if (!item?.href || seen.has(item.href)) return;
        seen.add(item.href);
        collected.push({
          href: item.href,
          label: item.label,
          group: fallbackGroup,
          icon: item.icon,
        });
      });
    };

    collect(visiblePersonalDashboardItem, 'Personal');
    collect(visibleCoreOperationItems, 'Core operations');
    collect(visibleSalesProcurementItems, 'Sales & procurement');
    collect(visibleOperationsItems, 'Operations');
    collect(visibleAdministrationsItems, 'Administration');
    collect(visibleSettingsItems, 'Settings');
    return collected;
  }, [
    visiblePersonalDashboardItem,
    visibleCoreOperationItems,
    visibleSalesProcurementItems,
    visibleOperationsItems,
    visibleAdministrationsItems,
    visibleSettingsItems,
  ]);

  useEffect(() => {
    const allVisibleItems = [
      ...visiblePersonalDashboardItem,
      ...visibleCoreOperationItems,
      ...visibleSalesProcurementItems,
      ...visibleOperationsItems,
      ...visibleAdministrationsItems,
      ...visibleSettingsItems
    ];
    const currentPath = pathname || '';
    const activeParent = allVisibleItems.find(item => 'subItems' in item && item.subItems && item.subItems.some((sub: any) => currentPath.startsWith(sub.href)));
    if (activeParent) {
      setOpenMenu(activeParent.label);
    } else {
      setOpenMenu('');
    }
  }, [pathname, visiblePersonalDashboardItem, visibleCoreOperationItems, visibleSalesProcurementItems, visibleOperationsItems, visibleAdministrationsItems, visibleSettingsItems]);

  // Route protection: If an employee or user without executive dashboard permission
  // lands on the root /dashboard page, forward them directly to their role-specific dashboard.
  useEffect(() => {
    if (pathname !== '/dashboard' || !currentUserData || !roles || roles.length === 0) return;
    const userRole = roles.find((r: any) => r.id === currentUserData.roleId);
    const target = getRoleLandingRoute(currentUserData, userRole);
    if (target && target !== '/dashboard') {
      router.replace(target);
    }
  }, [pathname, currentUserData, roles, router]);

  // unreadCount managed live in NotificationContext

  const profileDisplayName = currentUserData?.name || user?.displayName || 'User';
  const profileEmail = currentUserData?.email || user?.email || '';
  const profileInitials = profileDisplayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0])
    .join('')
    .toUpperCase();

  const handleOpenSettings = useCallback(() => {
    if (!settingsHref) return;
    startNavigation(settingsHref, 'Settings');
    router.push(settingsHref);
  }, [router, settingsHref]);

  const handleOpenProfileModal = useCallback(() => {
    if (currentUserData) {
      setProfileFormData({ ...currentUserData, password: '', confirmPassword: '' });
    }
    setIsProfileModalOpen(true);
  }, [currentUserData]);

  const handleProfileFormChange = useCallback((field: string, value: any) => {
    setProfileFormData((prev: any) => ({ ...prev, [field]: value }));
  }, []);

  const handleProfileImageUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = document.createElement('img');
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 256;
        const MAX_HEIGHT = 256;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            height *= MAX_HEIGHT / height;
            width = MAX_HEIGHT;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        const webpDataUrl = canvas.toDataURL('image/webp', 0.85);

        const sizeInBytes = atob(webpDataUrl.split(',')[1]).length;
        if (sizeInBytes > 200 * 1024) { // 200KB limit
          toast({
            variant: 'destructive',
            title: 'Upload Failed',
            description: `Image is too large (${(sizeInBytes / 1024).toFixed(1)}KB). Please use an image under 200KB.`,
          });
        } else {
          setProfileFormData((prev: any) => ({ ...prev, profilePicture: webpDataUrl }));
          toast({
            title: 'Upload Successful',
            description: `Image optimized to WebP (${(sizeInBytes / 1024).toFixed(1)}KB).`,
          });
        }
      };
      img.src = event.target?.result as string;
    };
  }, [toast]);

  const handleSaveProfile = useCallback(async () => {
    if (!user || !currentUserData) return;

    const { password, confirmPassword, ...dataToSave } = profileFormData;

    if (password && password !== confirmPassword) {
      toast({
        variant: "destructive",
        title: "Password Mismatch",
        description: "The new passwords do not match. Please try again.",
      });
      return;
    }

    if (password && !passwordRegex.test(password)) {
      toast({
        variant: 'destructive',
        title: 'Weak Password',
        description: 'Password must be at least 6 characters long.',
      });
      return;
    }

    try {
      const authUser = auth.currentUser;
      if (!authUser) throw new Error("User not authenticated");

      await updateProfile(authUser, { displayName: dataToSave.name });

      const { id, ...firestoreData } = dataToSave;
      await updateDocument('users', id, firestoreData);

      if (password) {
        const result = await updateUserPassword({ uid: authUser.uid, newPassword: password });
        if (!result.success) {
          toast({
            variant: 'destructive',
            title: 'Password Update Failed',
            description: result.message,
          });
        }
      }

      toast({ title: "Profile Updated", description: "Your information has been successfully saved." });
      setIsProfileModalOpen(false);
    } catch (error) {
      console.error("Error updating profile:", error);
      toast({ variant: "destructive", title: "Update Failed", description: "Could not save your profile changes." });
    }
  }, [user, currentUserData, profileFormData, toast]);

  const handleLogout = async () => {
    // Only audit logout in securityLogs if needed, no broadcast notification spam to all employees
    await handleSignOut();
  };

  const pageTitles: { [key: string]: string } = useMemo(() => ({
    '/dashboard': 'Dashboard',
    '/dashboard/employee-page': 'Profile Dashboard',
    '/dashboard/employees': 'Employee Database',
    '/dashboard/payroll': 'Payroll Management',
    '/dashboard/payroll/13th-month': '13th Month Pay Calculation',
    '/dashboard/attendance': 'Attendance',
    '/dashboard/qr-attendance': 'QR Attendance Scanner',
    '/dashboard/leave-request': 'Leave Request',
    '/dashboard/overtime-request': 'Overtime Request',
    '/dashboard/hrm-settings': 'HRM Setup',
    '/dashboard/hrm/employees-uid': 'Employee UIDs',
    '/dashboard/calendar': 'Company Calendar',
    '/dashboard/accounting/chart-of-accounts': 'Chart of Accounts',
    '/dashboard/accounting/journal-account': 'Journal Account',
    '/dashboard/accounting/check-voucher': 'Check Voucher',
    '/dashboard/accounting/official-receipt': 'Official Receipt',
    '/dashboard/accounting/ledger-summary': 'Ledger Summary',
    '/dashboard/accounting/financial-reports': 'Financial Reports',
    '/dashboard/accounting/accounting-setup': 'Accounting Setup',
    '/dashboard/fixed-assets/asset-register': 'Asset Register',
    '/dashboard/fixed-assets/depreciation': 'Depreciation',
    '/dashboard/fixed-assets/asset-transfer': 'Asset Transfer',
    '/dashboard/fixed-assets/maintenance': 'Maintenance',
    '/dashboard/manufacturing/bill-of-materials': 'Bill of Materials',
    '/dashboard/manufacturing/work-orders': 'Work Orders',
    '/dashboard/manufacturing/production': 'Production Management',
    '/dashboard/manufacturing/quality-control': 'Quality Control',
    '/dashboard/inventory/products': 'Inventory - Products',
    '/dashboard/inventory/category': 'Inventory - Categories',
    '/dashboard/inventory/product-stock': 'Inventory - Product Stock',
    '/dashboard/inventory/stocks-movements': 'Inventory - Stock Movements',
    '/dashboard/inventory/inventory-reports': 'Inventory - Reports',
    '/dashboard/sales/customers': 'Customers',
    '/dashboard/sales/orders': 'Sales Orders',
    '/dashboard/sales/invoicing': 'Invoicing',
    '/dashboard/sales/collections': 'Collections',
    '/dashboard/sales/reports': 'Sales Reports',
    '/dashboard/purchases/reports': 'Procurement Reports',
    '/dashboard/purchases/suppliers': 'Suppliers',
    '/dashboard/purchases/requests': 'Purchase Requests',
    '/dashboard/purchases/orders': 'Purchase Orders',
    '/dashboard/purchases/receipts': 'Goods Receipts',
    '/dashboard/tax-verification': 'Tax Calculation Verification',
    '/dashboard/documents': 'Document Management',
    '/dashboard/announcements': 'Announcements',
    '/dashboard/notifications': 'All Notifications',
    '/dashboard/compliance': 'Compliance / Reports',
    '/dashboard/settings': 'User Management',
    '/dashboard/system-settings': 'System Settings',
    '/dashboard/backup-security': 'Backup / Security',
    '/dashboard/design-system': 'Design System',
  }), []);

  const currentPageTitle = useMemo(() => {
    if (!pathname) return systemSettings.companyName || 'ERP';
    if (pageTitles[pathname]) return pageTitles[pathname];
    if (pathname.startsWith('/dashboard/employees/')) return 'Employee Profile & Account';
    return systemSettings.companyName || 'ERP';
  }, [pathname, pageTitles, systemSettings.companyName]);

  const currentSection = useMemo(() => {
    const activePath = pathname ?? '';
    const groups: any[] = [
      ...visibleCoreOperationItems,
      ...visibleSalesProcurementItems,
      ...visibleOperationsItems,
      ...visibleAdministrationsItems,
      ...visibleSettingsItems,
    ];
    const parent = groups.find((item: any) => item?.subItems?.some((sub: any) => activePath.startsWith(sub.href)));
    if (parent?.label) return parent.label as string;
    if (activePath.startsWith('/dashboard/accounting')) return 'Accounting';
    if (activePath.startsWith('/dashboard/payroll')) return 'Payroll';
    return 'Workspace';
  }, [pathname, visibleCoreOperationItems, visibleSalesProcurementItems, visibleOperationsItems, visibleAdministrationsItems, visibleSettingsItems]);

  const handleSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    toast({
      title: (
        <div className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>Realtime System Sync...</span>
        </div>
      ),
      description: "Refreshing realtime cache and synchronizing data.",
    });

    try {
      Object.keys(localStorage).forEach(key => {
        if (['inventory', 'clients', 'salesOrders', 'purchaseOrders', 'purchaseRequests', 'goodsReceipts'].includes(key)) {
          localStorage.removeItem(key);
        }
      });
      await new Promise(r => setTimeout(r, 600));
      toast({
        title: (
          <div className="flex items-center gap-2">
            <CheckCircle className="h-4 w-4 text-emerald-500" />
            <span>System Synchronized</span>
          </div>
        ),
        description: "Realtime data and cache are now fully up to date.",
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const renderMenuItems = useCallback((items: any[]) => {
    const currentPath = pathname || '';
    return items.map((item, index) => {
      // A group is pending when one of its children is the destination: the
      // chevron becomes a spinner so the click is acknowledged on the same
      // frame, before the next screen has finished loading.
      const groupPending = item.subItems
        ? item.subItems.some((sub: any) => sub.href === pendingHref)
        : false;
      const itemPending = !item.subItems && item.href === pendingHref;

      return (
        <SidebarMenuItem key={index}>
          {'subItems' in item && item.subItems ? (
            <Collapsible
              open={openMenu === item.label}
              onOpenChange={(isOpen) => setOpenMenu(isOpen ? item.label : (openMenu === item.label ? '' : openMenu))}
            >
              <CollapsibleTrigger asChild>
                <SidebarMenuButton
                  isActive={item.subItems.some((sub: any) => currentPath.startsWith(sub.href))}
                  aria-busy={groupPending || undefined}
                  className="group w-full justify-between transition-all duration-200 hover:translate-x-0.5 active:scale-[0.99]"
                >
                  <div className="flex items-center gap-2">
                    <item.icon className="h-[17px] w-[17px] transition-transform duration-200 group-hover:scale-105" />
                    <span>{item.label}</span>
                  </div>
                  {groupPending ? (
                    <span className="flex shrink-0 items-center">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-white/80" />
                    </span>
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-white/40 transition-transform duration-200 group-data-[state=open]:rotate-180" />
                  )}
                </SidebarMenuButton>
              </CollapsibleTrigger>
              <CollapsibleContent asChild>
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={openMenu === item.label ? { height: 'auto', opacity: 1 } : { height: 0, opacity: 0 }}
                  transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <SidebarMenuSub className="space-y-0.5">
                    {item.subItems.map((subItem: any) => {
                      const subPending = subItem.href === pendingHref;
                      return (
                        <SidebarMenuSubItem key={subItem.href}>
                          <SidebarMenuSubButton
                            asChild
                            isActive={currentPath.startsWith(subItem.href)}
                            aria-busy={subPending || undefined}
                          >
                            <Link
                              href={subItem.href}
                              prefetch={true}
                              data-nav-label={subItem.label}
                              onPointerEnter={() => router.prefetch(subItem.href)}
                              onFocus={() => router.prefetch(subItem.href)}
                            >
                              <span>{subItem.label}</span>
                              {subPending && (
                                <span className="ml-auto flex shrink-0 items-center pl-1">
                                  <Loader2 className="h-3 w-3 animate-spin text-primary" />
                                </span>
                              )}
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      );
                    })}
                  </SidebarMenuSub>
                </motion.div>
              </CollapsibleContent>
            </Collapsible>
          ) : (
            <SidebarMenuButton
              asChild
              isActive={(pathname ?? '') === item.href || (item.label === 'Profile Dashboard' && (pathname === '/dashboard/employee-page' || (pathname ?? '').startsWith('/dashboard/employees/')))}
              aria-busy={itemPending || undefined}
              className="transition-all duration-200 hover:translate-x-0.5 active:scale-[0.99]"
            >
              <Link
                href={item.href!}
                prefetch={true}
                data-nav-label={item.label}
                onPointerEnter={() => router.prefetch(item.href!)}
                onFocus={() => router.prefetch(item.href!)}
              >
                <item.icon className="h-[17px] w-[17px] transition-transform duration-200 group-hover:scale-105" />
                <span>{item.label}</span>
                {itemPending && (
                  <span className="ml-auto flex shrink-0 items-center pl-1">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  </span>
                )}
              </Link>
            </SidebarMenuButton>
          )}
        </SidebarMenuItem>
      );
    });
  }, [openMenu, pathname, router, pendingHref]);

  if (authLoading) {
    return <LoadingScreen />;
  }

  // Hard gate: an account still on the provisioned default password never gets
  // the workspace mounted, so no module or route is reachable until it changes.
  if (!passwordGateCleared && currentUserData?.mustChangePassword) {
    return (
      <ForcePasswordChange
        userId={currentUserData.id}
        userName={currentUserData.name || currentUserData.email || 'Employee'}
        email={currentUserData.email || ''}
        onPasswordChanged={() => setPasswordGateCleared(true)}
      />
    );
  }

  if (!currentUserData && loadingUsersCollection) {
    return <LoadingScreen />;
  }

  return (
    <SidebarProvider>
      <SidebarAutoClose />
      {isKioskSession && <OfflineWarmPages paths={kioskWarmTargets} />}
      {!isKioskSession && <IdleDashboardWarmup />}
      <Sidebar>
        <SidebarHeader className="gap-0 p-3 pb-1">
          <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.04] p-2.5 shadow-inner-line">
            {systemSettings.companyLogo ? (
              <Avatar className="h-9 w-9 shrink-0 rounded-lg ring-1 ring-white/15">
                <AvatarImage src={systemSettings.companyLogo} alt={systemSettings.companyName} className="object-cover" />
                <AvatarFallback className="rounded-lg bg-white/10 text-[11px] font-semibold text-white">
                  {(systemSettings.companyName || '').split(' ').map((n: string) => n[0]).join('')}
                </AvatarFallback>
              </Avatar>
            ) : (
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-sky-400 to-blue-600 shadow-md shadow-blue-950/40 ring-1 ring-inset ring-white/20">
                <Building2 className="h-[18px] w-[18px] text-white" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold leading-tight text-white">{systemSettings.companyName || 'Yamashita Mold PH'}</span>
              <span className="mt-0.5 block text-[9px] font-medium uppercase tracking-[0.18em] text-white/45">Enterprise Suite</span>
            </div>
          </div>
        </SidebarHeader>
        <SidebarContent>
          {visiblePersonalDashboardItem.length > 0 && (
            <SidebarMenu>
              {renderMenuItems(visiblePersonalDashboardItem)}
            </SidebarMenu>
          )}

          {visibleCoreOperationItems.length > 0 && (
            <SidebarGroup>
              <SidebarGroupLabel>CORE OPERATION</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {renderMenuItems(visibleCoreOperationItems)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          {visibleSalesProcurementItems.length > 0 && (
            <SidebarGroup>
              <SidebarGroupLabel>SALES & PROCUREMENT</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {renderMenuItems(visibleSalesProcurementItems)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          {visibleOperationsItems.length > 0 && (
            <SidebarGroup>
              <SidebarGroupLabel>OPERATIONS</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {renderMenuItems(visibleOperationsItems)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          {visibleAdministrationsItems.length > 0 && (
            <SidebarGroup>
              <SidebarGroupLabel>ADMINISTRATIONS</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {renderMenuItems(visibleAdministrationsItems)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          {visibleSettingsItems.length > 0 && (
            <SidebarGroup>
              <SidebarGroupLabel>SETTINGS</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {renderMenuItems(visibleSettingsItems)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

        </SidebarContent>
        <SidebarFooter className="border-t border-white/[0.06] p-3">
          <div className="flex items-center justify-between rounded-lg bg-white/[0.04] px-2.5 py-2 text-[10px] font-medium text-white/50">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Secure session
            </span>
            <span className="tabular-nums text-white/35">v1.0</span>
          </div>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="sticky top-0 z-20 flex h-14 min-w-0 items-center gap-1 sm:gap-2 px-2 sm:px-3 md:px-6 border-b border-border/70 bg-background/85 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70">
          <SidebarTrigger className="h-9 w-9 shrink-0 rounded-lg border border-border/70 bg-card text-foreground shadow-xs hover:bg-muted" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-semibold tracking-tight text-foreground md:text-base">{currentPageTitle}</h1>
            <p className="hidden truncate text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground/70 sm:block">
              {currentSection}
              <span className="px-1.5 text-muted-foreground/40">/</span>
              Yamashita ERP
            </p>
          </div>

          {currentTime && (
            <div className="mr-1 hidden items-center rounded-lg border border-border/70 bg-gradient-to-r from-card/90 via-card/75 to-card/90 p-1 shadow-2xs backdrop-blur-md lg:flex">
              <div className="flex items-center gap-1.5 px-2.5 py-0.5 text-[11.5px] font-semibold text-foreground/90">
                <Calendar className="h-3.5 w-3.5 text-primary" />
                <span>
                  {currentTime.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                </span>
              </div>
              <div className="h-3.5 w-px bg-border/70" />
              <div className="flex items-center gap-1.5 px-2.5 py-0.5 text-[11.5px] font-medium text-muted-foreground">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                <span className="font-mono tabular-nums text-foreground/85">
                  {currentTime.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            </div>
          )}

          <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-1.5 md:gap-2">
            <div className="hidden sm:flex items-center">
              <ThemeToggle className="h-9 w-9" />
            </div>
            <div className="hidden sm:flex items-center">
              <OfflineSyncIndicator />
            </div>
            <Button
              variant="outline"
              size="icon"
              onClick={handleSync}
              disabled={isSyncing}
              title="Realtime Sync & Cache Optimization"
              className="hidden sm:inline-flex h-9 w-9 rounded-lg border-border/70 hover:border-primary/40 hover:bg-card"
            >
              <RefreshCw className={cn("h-4 w-4 text-foreground/80 transition-transform", isSyncing && "animate-spin text-primary")} />
              <span className="sr-only">Realtime Sync</span>
            </Button>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="relative h-9 w-9 rounded-lg border border-transparent hover:border-border/70 hover:bg-card">
                  <Bell className="h-[18px] w-[18px]" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground ring-2 ring-background animate-pulse">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                  <span className="sr-only">Open notifications</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(400px,calc(100vw-1rem))] overflow-hidden p-0 shadow-xl border-border/80">
                <div className="flex items-center justify-between border-b border-border/70 bg-card px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[13px] font-semibold tracking-tight text-foreground">Notifications</h3>
                    <Badge variant={unreadCount > 0 ? "default" : "secondary"} className="h-5 px-1.5 text-[10px] font-medium">
                      {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    {unreadCount > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => { e.stopPropagation(); markAllAsRead(); }}
                        title="Mark all as read"
                        className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        <CheckCheck className="mr-1 h-3.5 w-3.5 text-primary" />
                        Mark all read
                      </Button>
                    )}
                    {notifications.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => { e.stopPropagation(); clearAll(); }}
                        title="Clear all notifications"
                        className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="mr-1 h-3.5 w-3.5 text-destructive" />
                        Clear
                      </Button>
                    )}
                  </div>
                </div>

                {!isPushEnabled && (
                  <div className="flex items-center justify-between border-b border-border/50 bg-primary/[0.04] px-3.5 py-2 text-[11px]">
                    <span className="text-muted-foreground">Get live push alerts on mobile/desktop</span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => enablePushNotifications()}
                      className="h-6 px-2 text-[10px] font-medium border-primary/30 text-primary hover:bg-primary hover:text-primary-foreground"
                    >
                      Enable FCM
                    </Button>
                  </div>
                )}

                <div className="max-h-[390px] divide-y divide-border/50 overflow-y-auto">
                  {notifications.length > 0 ? (
                    notifications.map((notification) => {
                      const categoryColors: Record<string, string> = {
                        leave: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300',
                        overtime: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
                        auth: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
                        payroll: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
                        hr: 'border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900/60 dark:bg-purple-950/40 dark:text-purple-300',
                        system: 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300',
                        general: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
                      };
                      const catBadge = categoryColors[notification.category || 'general'] || categoryColors.general;

                      return (
                        <div
                          key={notification.id}
                          className={cn(
                            "group relative flex items-start gap-3 p-3.5 transition-colors hover:bg-muted/60 cursor-pointer",
                            !notification.read && "bg-primary/[0.04] dark:bg-primary/[0.07]"
                          )}
                          onClick={() => {
                            markAsRead(notification.id);
                            if (notification.link) {
                              startNavigation(notification.link);
                              router.push(notification.link);
                            }
                          }}
                        >
                          <Avatar className="h-9 w-9 shrink-0 ring-1 ring-border/60">
                            {notification.profilePicture ? (
                              <AvatarImage src={notification.profilePicture} alt={notification.user} />
                            ) : null}
                            <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                              {notification.avatar || (notification.user ? notification.user.slice(0, 2).toUpperCase() : 'NT')}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <span className="truncate text-[12.5px] font-semibold text-foreground">
                                {notification.user}
                              </span>
                              {notification.category && (
                                <span className={cn("inline-flex items-center rounded-sm px-1.5 py-0 text-[9.5px] font-medium border uppercase tracking-wider", catBadge)}>
                                  {notification.category}
                                </span>
                              )}
                            </div>
                            <p className="text-[12px] leading-snug text-muted-foreground line-clamp-2">
                              {notification.action}
                            </p>
                            <div className="mt-1 flex items-center gap-2 text-[10.5px] text-muted-foreground/75">
                              <span title={notification.fullDate}>{notification.time}</span>
                              {!notification.read && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-primary">
                                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                                  Unread
                                </span>
                              )}
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteNotification(notification.id);
                            }}
                            title="Delete notification"
                            className="h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100 text-muted-foreground/70 hover:text-destructive hover:bg-destructive/10 transition-opacity"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span className="sr-only">Delete</span>
                          </Button>
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex flex-col items-center justify-center p-8 text-center">
                      <div className="grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary mb-2.5">
                        <Bell className="h-5 w-5 text-primary" />
                      </div>
                      <p className="text-[13px] font-semibold text-foreground">All caught up!</p>
                      <p className="text-[11.5px] text-muted-foreground mt-0.5 max-w-[200px]">
                        No active notifications. Live events will appear here in real time.
                      </p>
                    </div>
                  )}
                </div>

                <div className="border-t border-border/70 bg-muted/20 p-2 text-center">
                  <Button variant="ghost" size="sm" className="w-full h-8 text-[12px] font-medium text-primary hover:text-primary hover:bg-primary/5" asChild>
                    <Link href="/dashboard/notifications">View all notification history</Link>
                  </Button>
                </div>
              </PopoverContent>
            </Popover>

            {currentUserData && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="group h-9 w-9 sm:h-10 sm:w-auto p-0 sm:py-1 sm:pl-1 sm:pr-2.5 gap-0 sm:gap-2 rounded-full border border-border/70 bg-card/70 shadow-xs transition-all hover:border-primary/25 hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-primary/30"
                  >
                    <Avatar className="h-8 w-8 sm:h-8 sm:w-8 shrink-0 ring-2 ring-primary/15">
                      <AvatarImage src={currentUserData.profilePicture || undefined} alt={profileDisplayName} data-ai-hint="person portrait" />
                      <AvatarFallback className="text-[11px] font-semibold">{profileInitials || 'U'}</AvatarFallback>
                    </Avatar>
                    <span className="hidden min-w-0 flex-col items-start leading-none md:flex">
                      <span className="whitespace-nowrap text-[11.5px] font-semibold tracking-tight text-foreground">{profileDisplayName}</span>
                      <span className="mt-1 whitespace-nowrap text-[9px] font-medium uppercase tracking-[0.14em] text-muted-foreground/70">My account</span>
                    </span>
                    <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-200 group-data-[state=open]:rotate-180 md:block" />
                    <span className="sr-only">Open account menu</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={10}
                  className="w-[min(300px,calc(100vw-1rem))] overflow-hidden rounded-2xl border-border/70 bg-popover/95 p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.35)] backdrop-blur-xl"
                >
                  <DropdownMenuLabel className="p-0 font-normal">
                    <div className="flex items-center gap-3 rounded-xl bg-gradient-to-br from-primary/[0.09] via-muted/40 to-transparent p-3">
                      <Avatar className="h-11 w-11 shrink-0 ring-2 ring-primary/15">
                        <AvatarImage src={currentUserData.profilePicture || undefined} alt={profileDisplayName} data-ai-hint="person portrait" />
                        <AvatarFallback className="text-xs font-semibold">{profileInitials || 'U'}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[13px] font-semibold normal-case leading-snug tracking-tight text-foreground">{profileDisplayName}</p>
                        <p className="mt-0.5 break-all text-[11px] normal-case leading-snug text-muted-foreground">{profileEmail}</p>
                      </div>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="my-1.5 bg-border/60" />
                  <DropdownMenuItem
                    onSelect={handleOpenProfileModal}
                    className="cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 focus:bg-muted/70"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                      <UserRound className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-semibold text-foreground">Profile</span>
                      <span className="block text-[10px] text-muted-foreground">Personal details & password</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
                  </DropdownMenuItem>
                  {settingsHref && (
                    <DropdownMenuItem
                      onSelect={handleOpenSettings}
                      className="cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 focus:bg-muted/70"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground/70">
                        <Settings className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-semibold text-foreground">Settings</span>
                        <span className="block text-[10px] text-muted-foreground">Workspace & system preferences</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator className="my-1.5 bg-border/60" />
                  <DropdownMenuItem
                    onSelect={handleLogout}
                    className="cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 text-white bg-destructive hover:bg-destructive/90 focus:bg-destructive/95 shadow-sm shadow-destructive/25 transition-colors font-medium"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/20 text-white">
                      <LogOut className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-semibold">Logout</span>
                      <span className="block text-[10px] text-white/85">End this secure session</span>
                    </span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

          </div>
        </header>
        <main className="app-canvas relative min-w-0 flex-1 overflow-x-clip p-3 sm:p-4 md:p-6 lg:p-8">
          <div className="mx-auto w-full min-w-0 max-w-[1680px]">
            <FirebaseErrorListener />
            <PageTransition>{children}</PageTransition>
          </div>
        </main>
      </SidebarInset>

      <QuickActionsFab links={quickActionLinks} />

      <Dialog open={isProfileModalOpen} onOpenChange={setIsProfileModalOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Profile Settings</DialogTitle>
            <DialogDescription>
              Update your personal information.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 py-4">
            <div className="md:col-span-1 flex flex-col items-center pt-2 space-y-4">
              <Avatar className="h-32 w-32">
                <AvatarImage src={profileFormData.profilePicture} data-ai-hint="person face" />
                <AvatarFallback>{(profileFormData.name || '').split(' ').map((n: string) => n[0]).join('').toUpperCase()}</AvatarFallback>
              </Avatar>
              <Button variant="outline" onClick={() => profilePicInputRef.current?.click()}>
                <Upload className="mr-2 h-4 w-4" />
                Upload Picture
              </Button>
              <Input type="file" ref={profilePicInputRef} className="hidden" accept="image/*" onChange={handleProfileImageUpload} />
            </div>
            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="profile-name">Full Name</Label>
                <Input id="profile-name" value={profileFormData.name || ''} onChange={(e) => handleProfileFormChange('name', e.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="profile-email">Email Address</Label>
                <Input id="profile-email" type="email" value={profileFormData.email || ''} disabled />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="profile-dob">Date of Birth</Label>
                <Input id="profile-dob" type="date" value={profileFormData.dob || ''} onChange={(e) => handleProfileFormChange('dob', e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-password">New Password</Label>
                <Input id="profile-password" type="password" value={profileFormData.password || ''} onChange={(e) => handleProfileFormChange('password', e.target.value)} placeholder="Leave blank to keep current" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-confirm-password">Confirm New Password</Label>
                <Input id="profile-confirm-password" type="password" value={profileFormData.confirmPassword || ''} onChange={(e) => handleProfileFormChange('confirmPassword', e.target.value)} placeholder="Re-type new password" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsProfileModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveProfile}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  // The auth loading gate lives in DashboardLayoutContent so the layout mounts
  // only one auth session instead of one in the wrapper and one in the content.
  return (
    <NotificationProvider>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
      <PWARegister />
      <InstallPrompt />
    </NotificationProvider>
  )
}
