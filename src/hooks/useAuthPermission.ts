
'use client';

import { useMemo, useCallback } from 'react';
import { useCollection } from '@/lib/firestore';
import { useAuthSession } from '@/hooks/useAuthSession';

export const useAuthPermission = () => {
    const { user } = useAuthSession();
    const { data: usersCollection } = useCollection<any>('users');
    const { data: roles } = useCollection<any>('roles');

    const currentUserData = useMemo(() => {
        if (!user || !usersCollection) return null;
        return usersCollection.find(u => u.email === user.email);
    }, [user, usersCollection]);

    const userPermissions = useMemo(() => {
        if (!currentUserData || !roles) return new Set<string>();
        const userRole = roles.find(r => r.id === currentUserData.roleId);
        return new Set(userRole?.permissions || []);
    }, [currentUserData, roles]);

    const hasPermission = useCallback((permission: string) => {
        return userPermissions.has(permission);
    }, [userPermissions]);
    
    return { hasPermission, userPermissions };
}
