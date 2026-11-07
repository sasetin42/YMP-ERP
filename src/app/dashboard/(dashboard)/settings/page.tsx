
'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Trash2, PlusCircle, MoreHorizontal, Search, Edit, KeyRound, UserX, Upload, Loader2, CheckCircle, RefreshCw, Users, UserCheck, Shield, User as UserIcon, Mail, Calendar, Lock, HelpCircle } from 'lucide-react';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { Toaster } from "@/components/ui/toaster";
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { allPermissions, permissionModules, roleTemplates, DEFAULT_EMPLOYEE_PASSWORD, type User, type Role } from '@/lib/data';
import { useCollection, addDocument, updateDocument, deleteDocument, writeBatchOperation } from '@/lib/firestore';
import { useAuth } from '@/hooks/useAuth';
import { updateUserPassword, createUser } from '@/lib/cloudFunctions';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

export default function SettingsPage() {
    const { data: users, loading: loadingUsers } = useCollection<User>('users');
    const { data: roles, loading: loadingRoles } = useCollection<Role>('roles');
    const { data: employees, loading: loadingEmployees } = useCollection<any>('employees');

    const [userSearchTerm, setUserSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');
    const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

    const [dialogMode, setDialogMode] = useState<'addUser' | 'editUser' | 'addRole' | 'editRole' | null>(null);
    const [userFormData, setUserFormData] = useState<Partial<User & { password?: string; confirmPassword?: string }>>({});
    const [roleFormData, setRoleFormData] = useState<Partial<Role>>({});
    const [permissionSearch, setPermissionSearch] = useState('');

    const [itemToDelete, setItemToDelete] = useState<{ type: 'user' | 'role', data: any } | null>(null);

    const logoInputRef = React.useRef<HTMLInputElement>(null);
    const { toast } = useToast();

    useEffect(() => {
        // ONE-TIME CLEANUP SCRIPT FOR a specific user
        const cleanupExecuted = sessionStorage.getItem('specificUserCleanupExecuted_07302024_single');
        if (!cleanupExecuted && !loadingUsers && !loadingEmployees && users && employees) {
            const performCleanup = async () => {
                const emailToDelete = '09480883981jas@gmail.com';

                console.log(`Running specific user cleanup for: ${emailToDelete}`);

                try {
                    await writeBatchOperation(async (batch) => {
                        const userToDelete = users.find(u => u.email === emailToDelete);
                        const employeeToDelete = employees.find(e => e.email === emailToDelete);

                        if (userToDelete) {
                            console.log(`Marking user for deletion: ${userToDelete.name} (${userToDelete.id})`);
                            deleteDocument('users', userToDelete.id, batch);
                        }
                        if (employeeToDelete) {
                            console.log(`Marking associated employee for deletion: ${employeeToDelete.name} (${employeeToDelete.id})`);
                            deleteDocument('employees', employeeToDelete.id, batch);
                        }
                    });
                    toast({
                        title: "User Cleanup Complete",
                        description: `Successfully removed user with email ${emailToDelete}. The page will now refresh.`,
                    });
                    setTimeout(() => window.location.reload(), 2000);
                } catch (error) {
                    console.error("Error during specific user cleanup:", error);
                    toast({
                        variant: "destructive",
                        title: "Cleanup Failed",
                        description: `Could not remove the specified user: ${emailToDelete}.`,
                    });
                } finally {
                    sessionStorage.setItem('specificUserCleanupExecuted_07302024_single', 'true');
                }
            };

            performCleanup();
        }
    }, [users, employees, loadingUsers, loadingEmployees, toast]);


    const filteredUsers = useMemo(() => {
        const uniqueUsers = Array.from(new Map((users || []).map(user => [user.id, user])).values());
        const employeesByEmail = new Map((employees || []).map(emp => [emp.email, emp]));

        const enrichedUsers = uniqueUsers.map(user => ({
            ...user,
            employeeId: employeesByEmail.get(user.email)?.employeeId || 'N/A',
        }));

        return enrichedUsers
            .filter(user => {
                const searchMatch = (user.name || '').toLowerCase().includes(userSearchTerm.toLowerCase()) ||
                    (user.email || '').toLowerCase().includes(userSearchTerm.toLowerCase()) ||
                    (user.employeeId || '').toLowerCase().includes(userSearchTerm.toLowerCase());
                const roleMatch = roleFilter === 'all' || user.roleId === roleFilter;
                return searchMatch && roleMatch;
            })
            .sort((a, b) => (a.employeeId || '').localeCompare(b.employeeId || ''));
    }, [users, employees, userSearchTerm, roleFilter]);


    const getRoleName = (roleId: string) => {
        return (roles?.find(r => r.id === roleId)?.name || 'No Role');
    };

    const handleOpenDialog = (mode: 'addUser' | 'editUser' | 'addRole' | 'editRole', data?: any) => {
        setDialogMode(mode);
        if (mode === 'addUser') {
            const employeeRole = roles?.find(r => r.name === 'Employee');
            setUserFormData({ name: '', email: '', roleId: employeeRole ? employeeRole.id : undefined, status: 'active', dob: '', profilePicture: '', password: DEFAULT_EMPLOYEE_PASSWORD, confirmPassword: DEFAULT_EMPLOYEE_PASSWORD });
        } else if (mode === 'editUser' && data) {
            setUserFormData({ ...data, password: '', confirmPassword: '' });
        } else if (mode === 'addRole') {
            setRoleFormData({ name: '', permissions: [] });
        } else if (mode === 'editRole' && data) {
            setRoleFormData(data);
        }
    };

    const handleCloseDialog = () => {
        setDialogMode(null);
    };

    const handleUserFormChange = (field: keyof (User & { password?: string, confirmPassword?: string }), value: any) => {
        setUserFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleRoleFormChange = (field: keyof Role, value: any) => {
        setRoleFormData(prev => ({ ...prev, [field]: value }));
    }

    const handlePermissionChange = (permissionId: string, checked: boolean) => {
        setRoleFormData(prev => {
            const currentPermissions = prev.permissions || [];
            if (checked) {
                return { ...prev, permissions: [...currentPermissions, permissionId] };
            } else {
                return { ...prev, permissions: currentPermissions.filter(p => p !== permissionId) };
            }
        });
    };

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // File type validation
        const validTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/heic', 'image/webp'];
        if (!validTypes.includes(file.type)) {
            toast({ variant: 'destructive', title: 'Invalid File Type', description: 'Please upload a valid image file.' });
            return;
        }

        // File size validation (5MB)
        if (file.size > 5 * 1024 * 1024) {
            toast({ variant: 'destructive', title: 'File Too Large', description: 'Please upload an image smaller than 5MB.' });
            return;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = document.createElement('img');
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 512;
                let width = img.width;
                let height = img.height;

                if (width > MAX_WIDTH) {
                    height *= MAX_WIDTH / width;
                    width = MAX_WIDTH;
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx?.drawImage(img, 0, 0, width, height);

                const webpDataUrl = canvas.toDataURL('image/webp', 0.85);

                setUserFormData(prev => ({ ...prev, profilePicture: webpDataUrl }));
                toast({ title: 'Image successfully converted to WEBP and uploaded' });
            };
            img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
    };

    const passwordRegex = /^.{6,}$/;

    const handleSave = async () => {
        const { id: toastId, update } = toast({
            title: <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /><span>Saving...</span></div>,
            description: "Your changes are being saved.",
        });

        try {
            if (dialogMode === 'addUser') {
                const { email, password, confirmPassword, name, ...additionalData } = userFormData;

                const normalizedEmail = (email || '').trim().toLowerCase();
                if (!normalizedEmail || !password || !name) {
                    throw new Error('Name, email, and password are required.');
                }
                if (password !== confirmPassword) {
                    update({ id: toastId, title: "Save Failed", description: "Passwords do not match.", variant: "destructive" });
                    return;
                }
                if (!passwordRegex.test(password)) {
                    update({ id: toastId, title: "Save Failed", description: "Password is too weak.", variant: "destructive" });
                    return;
                }

                const result = await createUser({ email: normalizedEmail, password, displayName: name, additionalData: { ...additionalData, mustChangePassword: password === DEFAULT_EMPLOYEE_PASSWORD } });
                if (!result.success) {
                    throw new Error(result.message);
                }

            } else if (dialogMode === 'editUser') {
                if (!userFormData.name || !userFormData.email || !userFormData.roleId) {
                    throw new Error('Name, email, and role are required.');
                }

                const { id, password, confirmPassword, ...dataToSave } = userFormData;

                if (password && password !== confirmPassword) {
                    update({ id: toastId, title: "Save Failed", description: "New passwords do not match.", variant: "destructive" });
                    return;
                }
                if (password && !passwordRegex.test(password)) {
                    update({ id: toastId, title: "Save Failed", description: "New password is too weak.", variant: "destructive" });
                    return;
                }

                if (!id) throw new Error("User ID is missing.");
                await updateDocument('users', id, dataToSave);

                if (password) {
                    const result = await updateUserPassword({ uid: id, newPassword: password });
                    if (!result.success) {
                        toast({
                            variant: 'destructive',
                            title: 'Password Update Failed',
                            description: result.message,
                        });
                    }
                }


                const employeeToUpdate = employees?.find(e => e.email === userFormData.email);
                const newRole = roles?.find(r => r.id === dataToSave.roleId);
                if (employeeToUpdate && newRole) {
                    await updateDocument('employees', employeeToUpdate.id, {
                        name: dataToSave.name,
                        email: dataToSave.email,
                        roleId: dataToSave.roleId,
                        role: newRole.name,
                        profilePicture: dataToSave.profilePicture,
                        dob: dataToSave.dob,
                    });
                }
            } else if (dialogMode === 'addRole' || dialogMode === 'editRole') {
                if (!roleFormData.name) {
                    throw new Error('Role name is required.');
                }
                if (dialogMode === 'addRole') {
                    const { id, ...dataToAdd } = roleFormData;
                    await addDocument('roles', dataToAdd);
                } else {
                    if (!roleFormData.id) throw new Error("Role ID is missing.");
                    const { id, ...dataToUpdate } = roleFormData;
                    await updateDocument('roles', id, dataToUpdate);
                }
            }

            setTimeout(() => {
                update({
                    id: toastId,
                    title: <div className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" /><span>Success</span></div>,
                    description: "Your changes have been saved successfully."
                });
            }, 1000);
            handleCloseDialog();
        } catch (error) {
            console.error("Failed to save:", error);
            update({
                id: toastId,
                variant: 'destructive',
                title: 'Error',
                description: error instanceof Error ? error.message : 'An unexpected error occurred.',
            });
        }
    };

    const handleDeleteItem = async () => {
        if (!itemToDelete) return;

        if (itemToDelete.type === 'user') {
            await deleteDocument('users', itemToDelete.data.id);

            const employeeToDelete = employees?.find(e => e.email === itemToDelete.data.email);
            if (employeeToDelete) {
                await deleteDocument('employees', employeeToDelete.id);
            }

            toast({ title: "User Deleted", description: `${itemToDelete.data.name} has been removed.` });
        } else if (itemToDelete.type === 'role') {
            if (users?.some(u => u.roleId === itemToDelete.data.id)) {
                toast({ variant: 'destructive', title: "Cannot Delete Role", description: "This role is still assigned to one or more users." });
                setItemToDelete(null);
                return;
            }
            await deleteDocument('roles', itemToDelete.data.id);
            toast({ title: "Role Deleted", description: `The role "${itemToDelete.data.name}" has been removed.` });
        }
        setItemToDelete(null);
    };

    const handleToggleUserStatus = async (user: User) => {
        const newStatus = user.status === 'active' ? 'inactive' : 'active';
        await updateDocument('users', user.id, { status: newStatus });

        const employeeToUpdate = employees?.find(e => e.email === user.email);
        if (employeeToUpdate) {
            const newEmployeeStatus = newStatus === 'active' ? 'Active' : 'Inactive';
            await updateDocument('employees', employeeToUpdate.id, { status: newEmployeeStatus });
        }

        toast({ title: "Status Updated", description: `${user.name} has been set to ${newStatus}.` });
    };

    const groupedPermissions = useMemo(() => {
        const term = permissionSearch.trim().toLowerCase();
        return allPermissions.reduce((acc, permission) => {
            if (term && !`${permission.label} ${permission.module} ${permission.id}`.toLowerCase().includes(term)) {
                return acc;
            }
            const { module } = permission;
            if (!acc[module]) {
                acc[module] = [];
            }
            acc[module].push(permission);
            return acc;
        }, {} as { [key: string]: typeof allPermissions });
    }, [permissionSearch]);

    const visiblePermissionGroups = useMemo(() => Object.entries(groupedPermissions), [groupedPermissions]);
    const enabledPermissionCount = roleFormData.permissions?.length || 0;

    /** Enable or disable every feature inside one module at once. */
    const toggleModule = (perms: typeof allPermissions, enable: boolean) => {
        setRoleFormData(prev => {
            const current = prev.permissions || [];
            const ids = perms.map(p => p.id);
            const next = enable
                ? Array.from(new Set([...current, ...ids]))
                : current.filter(id => !ids.includes(id));
            return { ...prev, permissions: next };
        });
    };

    const applyRoleTemplate = (template: (typeof roleTemplates)[number]) => {
        setRoleFormData(prev => ({
            ...prev,
            name: prev.name || template.name,
            permissions: [...template.permissions],
        }));
        toast({
            title: `${template.name} template applied`,
            description: `${template.permissions.length} features selected. Adjust anything before saving.`,
        });
    };

    const selectAllPermissions = () => setRoleFormData(prev => ({ ...prev, permissions: allPermissions.map(p => p.id) }));
    const clearAllPermissions = () => setRoleFormData(prev => ({ ...prev, permissions: [] }));

    const handleResetToDefaultPassword = async (account: User) => {
        try {
            const result = await updateUserPassword({ uid: account.id, newPassword: DEFAULT_EMPLOYEE_PASSWORD });
            if (!result.success) throw new Error(result.message);
            await updateDocument('users', account.id, { mustChangePassword: true });
            toast({
                title: 'Password reset',
                description: `${account.name} can sign in with ${account.email} and the default password ${DEFAULT_EMPLOYEE_PASSWORD}.`,
            });
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Reset failed',
                description: error?.message || 'Could not reset this password.',
            });
        }
    };

    const handleSelectRow = (userId: string) => {
        setSelectedUserIds(prev =>
            prev.includes(userId)
                ? prev.filter(id => id !== userId)
                : [...prev, userId]
        );
    };

    const handleSelectAll = (checked: boolean | 'indeterminate') => {
        if (checked === true) {
            setSelectedUserIds(filteredUsers.map(u => u.id));
        } else {
            setSelectedUserIds([]);
        }
    };

    const isAllFilteredSelected = filteredUsers.length > 0 && selectedUserIds.length === filteredUsers.length;
    const isSomeFilteredSelected = selectedUserIds.length > 0 && !isAllFilteredSelected;

    const kpiData = useMemo(() => {
        const totalUsers = (users || []).length;
        const activeUsers = (users || []).filter(u => u.status === 'active').length;
        const inactiveUsers = totalUsers - activeUsers;
        const totalRoles = (roles || []).length;
        return {
            totalUsers: { title: "Total Users", value: totalUsers, icon: Users, description: "The total number of user accounts in the system." },
            activeUsers: { title: "Active Users", value: activeUsers, icon: UserCheck, description: "Users who can currently log in and access the system." },
            inactiveUsers: { title: "Inactive Users", value: inactiveUsers, icon: UserX, description: "Users whose accounts are disabled and cannot log in." },
            totalRoles: { title: "Total Roles", value: totalRoles, icon: Shield, description: "The number of distinct permission roles defined." },
        };
    }, [users, roles]);

    return (
        <TooltipProvider>
            <div className="space-y-6">
                <div>
                    <h1 className="text-2xl font-bold">User & Role Management</h1>
                    <p className="text-muted-foreground">Manage system-wide access control and user profiles.</p>
                </div>

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {Object.values(kpiData).map((kpi) => (
                        <Card key={kpi.title}>
                            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2 sm:pb-2">
                                <CardTitle className="text-sm font-medium flex items-center gap-1.5">
                                    {kpi.title}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p>{kpi.description}</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </CardTitle>
                                <kpi.icon className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent><div className="text-2xl font-bold">{kpi.value}</div></CardContent>
                        </Card>
                    ))}
                </div>

                <Tabs defaultValue="users">
                    <TabsList>
                        <TabsTrigger value="users">Users</TabsTrigger>
                        <TabsTrigger value="roles">Roles & Permissions</TabsTrigger>
                    </TabsList>
                    <TabsContent value="users" className="mt-4">
                        <Card>
                            <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                                <div>
                                    <CardTitle>Users</CardTitle>
                                    <CardDescription>Manage user accounts and their assigned roles.</CardDescription>
                                </div>
                                <div className='flex items-center gap-2 w-full md:w-auto'>
                                    <div className="relative flex-1 md:flex-initial">
                                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            placeholder="Search users..."
                                            className="pl-8"
                                            value={userSearchTerm}
                                            onChange={e => setUserSearchTerm(e.target.value)}
                                        />
                                    </div>
                                    <Select value={roleFilter} onValueChange={setRoleFilter}>
                                        <SelectTrigger className="w-full md:w-[180px]">
                                            <SelectValue placeholder="Filter by role" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All Roles</SelectItem>
                                            {(roles || []).map(role => (
                                                <SelectItem key={role.id} value={role.id}>{role.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Button onClick={() => handleOpenDialog('addUser')}>
                                        <PlusCircle className="mr-2 h-4 w-4" /> Add User
                                    </Button>
                                </div>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[50px]">
                                                <Checkbox
                                                    checked={isAllFilteredSelected ? true : (isSomeFilteredSelected ? "indeterminate" : false)}
                                                    onCheckedChange={handleSelectAll}
                                                    aria-label="Select all"
                                                />
                                            </TableHead>
                                            <TableHead>User</TableHead>
                                            <TableHead>Employee ID</TableHead>
                                            <TableHead>Email</TableHead>
                                            <TableHead>UID</TableHead>
                                            <TableHead>Role</TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredUsers.map(user => (
                                            <TableRow key={user.id} data-state={selectedUserIds.includes(user.id) && "selected"}>
                                                <TableCell>
                                                    <Checkbox
                                                        checked={selectedUserIds.includes(user.id)}
                                                        onCheckedChange={() => handleSelectRow(user.id)}
                                                        aria-label={`Select ${user.name}`}
                                                    />
                                                </TableCell>
                                                <TableCell>
                                                    <div className="flex items-center gap-3">
                                                        <Avatar>
                                                            <AvatarImage src={user.profilePicture} />
                                                            <AvatarFallback>{(user.name || '').split(' ').map(n => n[0]).join('')}</AvatarFallback>
                                                        </Avatar>
                                                        <span className="font-medium">{user.name}</span>
                                                    </div>
                                                </TableCell>
                                                <TableCell>{user.employeeId}</TableCell>
                                                <TableCell>{user.email}</TableCell>
                                                <TableCell className="font-mono text-xs">{user.id}</TableCell>
                                                <TableCell>
                                                    <Badge variant="outline">{getRoleName(user.roleId)}</Badge>
                                                </TableCell>
                                                <TableCell>
                                                    <Badge variant={user.status === 'active' ? 'secondary' : 'outline'} className={cn(user.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-muted text-foreground/80')}>{user.status}</Badge>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                                        <DropdownMenuContent>
                                                            <DropdownMenuItem onClick={() => handleOpenDialog('editUser', user)}><Edit className="mr-2 h-4 w-4" />Edit</DropdownMenuItem>
                                                            <DropdownMenuItem onClick={() => handleToggleUserStatus(user)}>
                                                                {user.status === 'active' ? <UserX className="mr-2 h-4 w-4" /> : <KeyRound className="mr-2 h-4 w-4" />}
                                                                {user.status === 'active' ? 'Deactivate' : 'Activate'}
                                                            </DropdownMenuItem>
                                                            <DropdownMenuItem onClick={() => handleResetToDefaultPassword(user)}>
                                                                <KeyRound className="mr-2 h-4 w-4" />Reset to default password
                                                            </DropdownMenuItem>
                                                            <DropdownMenuSeparator />
                                                            <DropdownMenuItem onClick={() => setItemToDelete({ type: 'user', data: user })} className="text-destructive focus:text-destructive">
                                                                <Trash2 className="mr-2 h-4 w-4" />Delete
                                                            </DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="roles" className="mt-4">
                        <Card>
                            <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                                <div>
                                    <CardTitle>Roles & Permissions</CardTitle>
                                    <CardDescription>Define roles and what actions they can perform.</CardDescription>
                                </div>
                                <Button onClick={() => handleOpenDialog('addRole')}>
                                    <PlusCircle className="mr-2 h-4 w-4" /> Add Role
                                </Button>
                            </CardHeader>
                            <CardContent>
                                <div className="space-y-4">
                                    {(roles || []).map(role => (
                                        <Card key={role.id}>
                                            <CardHeader className="flex flex-row justify-between items-start">
                                                <div>
                                                    <CardTitle className="text-lg">{role.name}</CardTitle>
                                                    <CardDescription>
                                                        {role.permissions?.length || 0} of {allPermissions.length} features enabled
                                                        {' · '}
                                                        {permissionModules.filter(meta => allPermissions.some(p => p.module === meta.id && role.permissions?.includes(p.id))).length} modules
                                                    </CardDescription>
                                                </div>
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                                    <DropdownMenuContent>
                                                        <DropdownMenuItem onClick={() => handleOpenDialog('editRole', role)}><Edit className="mr-2 h-4 w-4" />Edit</DropdownMenuItem>
                                                        <DropdownMenuItem onClick={() => setItemToDelete({ type: 'role', data: role })} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            </CardHeader>
                                            <CardContent>
                                                <div className="flex flex-wrap gap-2">
                                                    {permissionModules.map(meta => {
                                                        const modulePermissions = allPermissions.filter(p => p.module === meta.id);
                                                        const enabled = modulePermissions.filter(p => role.permissions?.includes(p.id)).length;
                                                        if (!enabled) return null;
                                                        const complete = enabled === modulePermissions.length;
                                                        return (
                                                            <Badge
                                                                key={`${role.id}-${meta.id}`}
                                                                variant="secondary"
                                                                className={cn('gap-1.5 font-medium', complete ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-foreground/80')}
                                                                title={meta.description}
                                                            >
                                                                {meta.label}
                                                                <span className="text-[10px] font-semibold opacity-70">{enabled}/{modulePermissions.length}</span>
                                                            </Badge>
                                                        );
                                                    })}
                                                    {(role.permissions?.length || 0) === 0 && (
                                                        <p className="text-sm text-muted-foreground">No features enabled — this role cannot access the workspace.</p>
                                                    )}
                                                </div>
                                            </CardContent>
                                        </Card>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>
            <Toaster />

            <Dialog open={dialogMode === 'addUser' || dialogMode === 'editUser'} onOpenChange={handleCloseDialog}>
                <DialogContent>
                    <DialogHeader><DialogTitle>{dialogMode === 'addUser' ? 'Add User' : 'Edit User'}</DialogTitle></DialogHeader>
                    <div className="py-4 space-y-4 max-h-[70vh] overflow-y-auto p-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                            <div className="space-y-4">
                                <div className="space-y-2"><Label icon={UserIcon} htmlFor="name">Full Name</Label><Input id="name" value={userFormData.name || ''} onChange={(e) => handleUserFormChange('name', e.target.value)} /></div>
                                <div className="space-y-2"><Label icon={Mail} htmlFor="email">Email</Label><Input id="email" type="email" value={userFormData.email || ''} onChange={(e) => handleUserFormChange('email', e.target.value)} /></div>
                                <div className="space-y-2"><Label icon={Calendar} htmlFor="dob">Date of Birth</Label><Input id="dob" type="date" value={userFormData.dob || ''} onChange={(e) => handleUserFormChange('dob', e.target.value)} /></div>
                                <div className="space-y-2"><Label icon={Shield} htmlFor="roleId">Role</Label>
                                    <Select value={userFormData.roleId?.toString() || ''} onValueChange={v => handleUserFormChange('roleId', v)}>
                                        <SelectTrigger><SelectValue placeholder="Select a role" /></SelectTrigger>
                                        <SelectContent>{(roles || []).map(r => <SelectItem key={r.id} value={r.id.toString()}>{r.name}</SelectItem>)}</SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="flex flex-col items-center space-y-2">
                                <Avatar className="h-24 w-24">
                                    <AvatarImage src={userFormData.profilePicture} />
                                    <AvatarFallback>{(userFormData.name || '').split(' ').map(n => n[0]).join('')}</AvatarFallback>
                                </Avatar>
                                <Button variant="outline" type="button" size="sm" onClick={() => logoInputRef.current?.click()}>
                                    <Upload className="mr-2 h-4 w-4" />Upload Photo
                                </Button>
                                <Input type="file" ref={logoInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            {dialogMode === 'addUser' && (
                                <>
                                    <div className="space-y-2">
                                        <Label icon={Lock} htmlFor="password">Password</Label>
                                        <Input id="password" type="password" value={userFormData.password || ''} onChange={(e) => handleUserFormChange('password', e.target.value)} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label icon={Lock} htmlFor="confirmPassword">Confirm Password</Label>
                                        <Input id="confirmPassword" type="password" value={userFormData.confirmPassword || ''} onChange={(e) => handleUserFormChange('confirmPassword', e.target.value)} />
                                    </div>
                                </>
                            )}
                            {dialogMode === 'editUser' && (
                                <>
                                    <div className="space-y-2">
                                        <Label icon={Lock} htmlFor="password">New Password</Label>
                                        <Input id="password" type="password" value={userFormData.password || ''} onChange={(e) => handleUserFormChange('password', e.target.value)} placeholder="Leave blank to keep current" />
                                    </div>
                                    <div className="space-y-2">
                                        <Label icon={Lock} htmlFor="confirmPassword">Confirm New Password</Label>
                                        <Input id="confirmPassword" type="password" value={userFormData.confirmPassword || ''} onChange={(e) => handleUserFormChange('confirmPassword', e.target.value)} />
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                    <DialogFooter><Button variant="outline" onClick={handleCloseDialog}>Cancel</Button><Button onClick={handleSave}>Save</Button></DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={dialogMode === 'addRole' || dialogMode === 'editRole'} onOpenChange={handleCloseDialog}>
                <DialogContent className="max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>{dialogMode === 'addRole' ? 'Add New Role' : 'Edit Role'}</DialogTitle>
                        <DialogDescription>
                            Configure the name and permissions for this role.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-5 py-4 max-h-[62vh] overflow-y-auto p-4">
                        <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
                            <div className="space-y-2">
                                <Label htmlFor="role-name">Role name</Label>
                                <Input id="role-name" value={roleFormData.name || ''} onChange={(e) => handleRoleFormChange('name', e.target.value)} placeholder="e.g., Inventory Manager" />
                            </div>
                            <div className="space-y-2">
                                <Label>Start from a template</Label>
                                <div className="flex flex-wrap gap-2">
                                    {roleTemplates.map(template => (
                                        <Button
                                            key={template.id}
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            title={template.description}
                                            onClick={() => applyRoleTemplate(template)}
                                        >
                                            {template.name}
                                        </Button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center gap-2 text-sm">
                                <Shield className="h-4 w-4 text-primary" />
                                <span className="font-semibold">{enabledPermissionCount}</span>
                                <span className="text-muted-foreground">of {allPermissions.length} features enabled</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="relative">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        value={permissionSearch}
                                        onChange={(e) => setPermissionSearch(e.target.value)}
                                        placeholder="Search features..."
                                        className="h-9 w-[220px] pl-8"
                                    />
                                </div>
                                <Button type="button" size="sm" variant="outline" onClick={selectAllPermissions}>Enable all</Button>
                                <Button type="button" size="sm" variant="ghost" onClick={clearAllPermissions}>Clear all</Button>
                            </div>
                        </div>

                        <div className="space-y-3">
                            {visiblePermissionGroups.map(([module, perms]) => {
                                const meta = permissionModules.find(m => m.id === module);
                                const enabled = perms.filter(p => roleFormData.permissions?.includes(p.id)).length;
                                const moduleState = enabled === perms.length ? true : enabled > 0 ? ('indeterminate' as const) : false;

                                return (
                                    <div key={module} className="overflow-hidden rounded-lg border">
                                        <div className="flex flex-col gap-2 border-b bg-muted/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                                            <div className="flex items-start gap-3">
                                                <Checkbox
                                                    checked={moduleState}
                                                    onCheckedChange={(checked) => toggleModule(perms, checked === true)}
                                                    className="mt-0.5"
                                                    aria-label={`Enable ${module}`}
                                                />
                                                <div>
                                                    <p className="text-sm font-semibold">{meta?.label || module}</p>
                                                    <p className="text-xs text-muted-foreground">{meta?.description || `Permissions for the ${module} module.`}</p>
                                                </div>
                                            </div>
                                            <span
                                                className={cn(
                                                    'shrink-0 self-start rounded-full px-2.5 py-0.5 text-[11px] font-semibold sm:self-center',
                                                    enabled === perms.length
                                                        ? 'bg-emerald-100 text-emerald-700'
                                                        : enabled > 0
                                                            ? 'bg-amber-100 text-amber-700'
                                                            : 'bg-muted text-muted-foreground'
                                                )}
                                            >
                                                {enabled}/{perms.length} features
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-1 gap-x-4 gap-y-1 px-4 py-3 md:grid-cols-2">
                                            {perms.map(perm => (
                                                <label
                                                    key={perm.id}
                                                    htmlFor={`${module}-${perm.id}`}
                                                    className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 hover:bg-muted/50"
                                                >
                                                    <Checkbox
                                                        id={`${module}-${perm.id}`}
                                                        checked={(roleFormData.permissions || []).includes(perm.id)}
                                                        onCheckedChange={(checked) => handlePermissionChange(perm.id, !!checked)}
                                                    />
                                                    <span className="text-sm">{perm.label}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                            {visiblePermissionGroups.length === 0 && (
                                <p className="py-6 text-center text-sm text-muted-foreground">No features match “{permissionSearch}”.</p>
                            )}
                        </div>
                    </div>
                    <DialogFooter><Button variant="outline" onClick={handleCloseDialog}>Cancel</Button><Button onClick={handleSave}>Save Role</Button></DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!itemToDelete} onOpenChange={() => setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>This action cannot be undone. This will permanently delete the {itemToDelete?.type}: <span className="font-semibold">{itemToDelete?.data.name}</span>.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteItem} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </TooltipProvider>
    );
}
