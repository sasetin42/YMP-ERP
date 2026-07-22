'use client';

import type { ReactNode } from 'react';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PageTransition } from '@/components/page-transition';
import { useAuthSession } from '@/hooks/useAuthSession';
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
  ShieldCheck,
  LogOut,
  Briefcase,
  CalendarClock,
  CalendarPlus,
  Settings2,
  ChevronDown,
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
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { InstallPrompt } from '@/components/install-prompt';
import { LiveStatusIndicator } from '@/components/live-status-indicator';

const personalDashboardItem = [
  { href: '/dashboard/employee-page', label: 'Personal Dashboard', icon: User, permission: 'dashboard:personal:read' },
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

function DashboardLayoutContent({ children }: { children: ReactNode }) {
  const { user, handleSignOut } = useAuthSession();
  const { notifications, markAsRead, addNotification } = useNotification();
  const { data: usersCollection } = useCollection<any>('users');
  const { data: roles } = useCollection<any>('roles');
  const { data: settingsData } = useCollection<any>('settings');
  const pathname = usePathname();
  const [openMenu, setOpenMenu] = useState('');

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [profileFormData, setProfileFormData] = useState<any>({ name: '', email: '', dob: '', password: '', confirmPassword: '', profilePicture: '' });
  const profilePicInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  useEffect(() => {
    setCurrentTime(new Date());
    const timerId = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timerId);
  }, []);

  const systemSettings = useMemo(() => settingsData?.find(s => s.id === 'main') || {}, [settingsData]);

  const currentUserData = useMemo(() => {
    if (!user || !usersCollection) return null;
    return usersCollection.find(u => u.email === user.email);
  }, [user, usersCollection]);

  const userPermissions = useMemo(() => {
    if (!currentUserData || !roles) return new Set();
    const userRole = roles.find(r => r.id === currentUserData.roleId);
    return new Set(userRole?.permissions || []);
  }, [currentUserData, roles]);

  const hasPermission = useCallback((permission: string | undefined): boolean => {
    if (!permission) return true; // Items without a permission are public
    return userPermissions.has(permission);
  }, [userPermissions]);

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

  const visiblePersonalDashboardItem = useMemo(() => filterMenuItems(personalDashboardItem), [filterMenuItems]);
  const visibleCoreOperationItems = useMemo(() => filterMenuItems(coreOperationItems), [filterMenuItems]);
  const visibleSalesProcurementItems = useMemo(() => filterMenuItems(salesProcurementItems), [filterMenuItems]);
  const visibleOperationsItems = useMemo(() => filterMenuItems(operationsItems), [filterMenuItems]);
  const visibleAdministrationsItems = useMemo(() => filterMenuItems(administrationsItems), [filterMenuItems]);
  const visibleSettingsItems = useMemo(() => filterMenuItems(settingsItems), [filterMenuItems]);

  useEffect(() => {
    const allVisibleItems = [
      ...visiblePersonalDashboardItem,
      ...visibleCoreOperationItems,
      ...visibleSalesProcurementItems,
      ...visibleOperationsItems,
      ...visibleAdministrationsItems,
      ...visibleSettingsItems
    ];
    const activeParent = allVisibleItems.find(item => 'subItems' in item && item.subItems && item.subItems.some((sub: any) => pathname.startsWith(sub.href)));
    if (activeParent) {
      setOpenMenu(activeParent.label);
    } else {
      setOpenMenu('');
    }
  }, [pathname, visiblePersonalDashboardItem, visibleCoreOperationItems, visibleSalesProcurementItems, visibleOperationsItems, visibleAdministrationsItems, visibleSettingsItems]);

  const unreadCount = useMemo(() => notifications.filter(n => !n.read).length, [notifications]);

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
    if (currentUserData) {
      const displayName = currentUserData.displayName || currentUserData.email || 'User';
      const avatarFallback = displayName.split(' ').map((n: string) => n[0]).join('');
      addNotification({
        user: displayName,
        action: 'has logged out.',
        avatar: avatarFallback,
        userId: 'all',
        profilePicture: currentUserData.profilePicture || ''
      });
    }
    await handleSignOut();
  };

  const pageTitles: { [key: string]: string } = useMemo(() => ({
    '/dashboard': 'Dashboard',
    '/dashboard/employee-page': 'Personal Dashboard',
    '/dashboard/employees': 'Employee Database',
    '/dashboard/payroll': 'Payroll Management',
    '/dashboard/payroll/13th-month': '13th Month Pay Calculation',
    '/dashboard/attendance': 'Attendance',
    '/dashboard/qr-attendance': 'QR Attendance Scanner',
    '/dashboard/leave-request': 'Leave Request',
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
  }), []);

  const currentPageTitle = useMemo(() => pageTitles[pathname] || systemSettings.companyName || 'ERP', [pathname, pageTitles, systemSettings.companyName]);

  const handleSync = () => {
    const { id, update } = toast({
      title: <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /><span>Optimizing System...</span></div>,
      description: "Clearing local cache and synchronizing data.",
    });

    Object.keys(localStorage).forEach(key => {
      if (key.startsWith('firebase:') || ['inventory', 'clients', 'salesOrders', 'purchaseOrders', 'purchaseRequests', 'goodsReceipts'].includes(key)) {
        localStorage.removeItem(key);
      }
    });

    setTimeout(() => {
      update({
        id,
        title: <div className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" /><span>Optimization Complete</span></div>,
        description: "System cache cleared. Data will be re-fetched from the server."
      });

      setTimeout(() => {
        window.location.reload();
      }, 1000);

    }, 2500);
  };

  const renderMenuItems = useCallback((items: any[]) => {
    return items.map((item, index) => (
      <SidebarMenuItem key={index}>
        {'subItems' in item && item.subItems ? (
          <Collapsible
            open={openMenu === item.label}
            onOpenChange={(isOpen) => setOpenMenu(isOpen ? item.label : (openMenu === item.label ? '' : openMenu))}
          >
            <CollapsibleTrigger asChild>
              <SidebarMenuButton
                isActive={item.subItems.some((sub: any) => pathname.startsWith(sub.href))}
                className="group w-full justify-between transition-all duration-200 hover:translate-x-0.5 active:scale-[0.99]"
              >
                <div className="flex items-center gap-2">
                  <item.icon className="h-4.5 w-4.5 transition-transform duration-200 group-hover:scale-110 !text-white" />
                  <span className='font-semibold'>{item.label}</span>
                </div>
                <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-250 group-data-[state=open]:rotate-180 !text-white" />
              </SidebarMenuButton>
            </CollapsibleTrigger>
            <CollapsibleContent asChild>
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={openMenu === item.label ? { height: 'auto', opacity: 1 } : { height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <SidebarMenuSub className="border-l border-primary/10 ml-4 pl-2 space-y-0.5">
                  {item.subItems.map((subItem: any) => (
                    <SidebarMenuSubItem key={subItem.href}>
                      <SidebarMenuSubButton asChild isActive={pathname.startsWith(subItem.href)}>
                        <Link href={subItem.href} prefetch={true} className="transition-all duration-200 hover:translate-x-1">
                          <span>{subItem.label}</span>
                        </Link>
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  ))}
                </SidebarMenuSub>
              </motion.div>
            </CollapsibleContent>
          </Collapsible>
        ) : (
          <Link href={item.href!} prefetch={true}>
            <SidebarMenuButton 
              isActive={pathname === item.href}
              className="transition-all duration-200 hover:translate-x-0.5 active:scale-[0.99]"
            >
              <item.icon className="h-4.5 w-4.5 transition-transform duration-200 group-hover:scale-110 !text-white" />
              <span>{item.label}</span>
            </SidebarMenuButton>
          </Link>
        )}
      </SidebarMenuItem>
    ));
  }, [openMenu, pathname]);

  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader>
          <div className="flex items-center gap-2">
            {systemSettings.companyLogo ? (
              <Avatar className="h-8 w-8 rounded-sm">
                <AvatarImage src={systemSettings.companyLogo} alt={systemSettings.companyName} />
                <AvatarFallback className="rounded-sm">
                  {(systemSettings.companyName || '').split(' ').map((n: string) => n[0]).join('')}
                </AvatarFallback>
              </Avatar>
            ) : (
              <Building2 className="size-8 shrink-0 text-sidebar-primary" />
            )}
            <div className="flex flex-col">
              <span className="text-lg font-semibold text-sidebar-primary leading-tight">{systemSettings.companyName || 'Yamashita Mold PH | ERP'}</span>
              <span className="text-xs text-sidebar-foreground/80">v.1.0</span>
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
        <SidebarFooter />
      </Sidebar>
      <SidebarInset>
        <header className="flex h-16 items-center px-4 md:px-6 bg-card border-b sticky top-0 z-10">
          <SidebarTrigger className="mr-4" />
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <h1 className="text-lg md:text-xl font-semibold truncate">{currentPageTitle}</h1>
            {currentTime && (
              <div className="hidden lg:flex items-center gap-2 text-sm text-muted-foreground font-medium">
                <CalendarClock className="h-4 w-4" />
                <span>{currentTime.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span>
                <Separator orientation="vertical" className="h-4" />
                <span>{currentTime.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              </div>
            )}
          </div>

          <div className="ml-auto flex items-center gap-4">
            <LiveStatusIndicator />
            <Button variant="outline" size="sm" onClick={handleSync} className="h-9 px-2 sm:px-3">
              <RefreshCw className={cn("h-4 w-4", "sm:mr-2")} />
              <span className="hidden sm:inline">Optimize</span>
            </Button>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="relative">
                  <Bell className="h-5 w-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-0 right-0 inline-flex items-center justify-center px-2 py-1 text-xs font-bold leading-none text-red-100 transform translate-x-1/2 -translate-y-1/2 bg-red-600 rounded-full">
                      {unreadCount}
                    </span>
                  )}
                  <span className="sr-only">Open notifications</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <div className="p-4 font-medium border-b">
                  <h3>Notifications</h3>
                </div>
                <div className="divide-y divide-border max-h-80 overflow-y-auto">
                  {notifications.length > 0 ? (
                    notifications.map((notification) => (
                      <div
                        key={notification.id}
                        className={cn(
                          "flex items-start gap-3 p-4 hover:bg-muted/50 cursor-pointer",
                          !notification.read && "bg-blue-50"
                        )}
                        onClick={() => markAsRead(notification.id)}
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarImage src={notification.profilePicture} data-ai-hint="person face" />
                          <AvatarFallback>{notification.avatar}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 text-sm">
                          <p>
                            <span className="font-semibold">{notification.user}</span> {notification.action}
                          </p>
                          <p className="text-xs text-muted-foreground">{notification.time}</p>
                        </div>
                        {!notification.read && <div className="h-2 w-2 rounded-full bg-primary mt-1.5 self-center"></div>}
                      </div>
                    ))
                  ) : (
                    <p className="p-4 text-sm text-center text-muted-foreground">
                      No new notifications.
                    </p>
                  )}
                </div>
                <div className="p-2 border-t">
                  <Button variant="link" size="sm" className="w-full" asChild>
                    <Link href="/dashboard/notifications">View all notifications</Link>
                  </Button>
                </div>
              </PopoverContent>
            </Popover>

            {currentUserData && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="relative h-10 w-10 rounded-full">
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={currentUserData.profilePicture || undefined} alt={currentUserData.name || 'User'} data-ai-hint="person portrait" />
                      <AvatarFallback>{currentUserData.name?.charAt(0) || 'U'}</AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-56" align="end" forceMount>
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-medium leading-none">{currentUserData.name}</p>
                      <p className="text-xs leading-none text-muted-foreground">{currentUserData.email}</p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleOpenProfileModal}>
                    <UserCog className="mr-2 h-4 w-4" />
                    <span>Profile Settings</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleLogout}>
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>Log out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

          </div>
        </header>
        <main className="flex-1 p-4 md:p-6 lg:p-8">
          <FirebaseErrorListener />
          <PageTransition>{children}</PageTransition>
        </main>
      </SidebarInset>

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
  const { loading } = useAuthSession();

  if (loading) {
    return <LoadingScreen />;
  }

  return (
    <NotificationProvider>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
      <PWARegister />
      <InstallPrompt />
    </NotificationProvider>
  )
}
