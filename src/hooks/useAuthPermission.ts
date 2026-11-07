'use client';

import { useMemo, useCallback } from 'react';
import { useCollection } from '@/lib/firestore';
import { useCurrentUserDoc } from '@/hooks/useCurrentUserDoc';

export const useAuthPermission = () => {
    const { data: currentUserData, loading: loadingUser } = useCurrentUserDoc<any>();
    const { data: roles, loading: loadingRoles } = useCollection<any>('roles');

    const userPermissions = useMemo(() => {
        if (!currentUserData || !roles) return new Set<string>();
        const userRole = roles.find(r => r.id === currentUserData.roleId);
        return new Set<string>(userRole?.permissions || []);
    }, [currentUserData, roles]);

    const hasPermission = useCallback((permission: string) => {
        return userPermissions.has(permission);
    }, [userPermissions]);

    return { hasPermission, userPermissions, loading: loadingUser || loadingRoles };
}
