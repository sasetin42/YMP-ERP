'use client';

import { useEffect, useRef, useState } from 'react';

export function useDataChangeDetection<T extends { id?: string }>(
    data: T[] | undefined,
    options: {
        highlightDuration?: number;
    } = {}
) {
    const { highlightDuration = 3000 } = options;
    const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
    const [lastUpdateTime, setLastUpdateTime] = useState<Date>(new Date());
    const prevDataRef = useRef<T[] | undefined>(data);

    useEffect(() => {
        if (!prevDataRef.current || !data) {
            prevDataRef.current = data;
            return;
        }

        // Detect changes by comparing data
        const changedIds = new Set<string>();
        const prevDataMap = new Map(prevDataRef.current.map(item => [item.id || '', item]));
        const currentDataMap = new Map(data.map(item => [item.id || '', item]));

        // Check for new or modified items
        data.forEach(item => {
            const id = item.id || '';
            const prevItem = prevDataMap.get(id);

            if (!prevItem || JSON.stringify(prevItem) !== JSON.stringify(item)) {
                changedIds.add(id);
            }
        });

        if (changedIds.size > 0) {
            setHighlightedIds(changedIds);
            setLastUpdateTime(new Date());

            // Auto-remove highlights after duration
            const timeout = setTimeout(() => {
                setHighlightedIds(new Set());
            }, highlightDuration);

            return () => clearTimeout(timeout);
        }

        prevDataRef.current = data;
    }, [data, highlightDuration]);

    return {
        highlightedIds,
        lastUpdateTime,
        isHighlighted: (id: string) => highlightedIds.has(id),
    };
}
