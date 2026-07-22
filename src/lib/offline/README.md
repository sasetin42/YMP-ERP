# Offline-First Architecture

## Overview

The Yamashita App now features a production-grade offline-first architecture that ensures zero data loss and seamless synchronization.

## Features

✅ **Full Offline Capability**: All features work without internet connection  
✅ **Automatic Sync**: Data syncs automatically when connection is restored  
✅ **Conflict Resolution**: Smart conflict detection with multiple resolution strategies  
✅ **Queue Management**: Priority-based operation queue with retry logic  
✅ **Visual Feedback**: Real-time sync status indicators  
✅ **Data Integrity**: Transaction logging and validation  
✅ **Performance**: Optimized IndexedDB queries and batch processing  

## Usage

### Basic Operations

Instead of using Firestore directly, use the offline-aware wrappers:

```typescript
import { offlineSetDoc, offlineUpdateDoc, offlineDeleteDoc } from '@/lib/offline';

// Create/Update document (works offline)
await offlineSetDoc('employees', employeeId, {
  name: 'John Doe',
  position: 'Engineer',
});

// Update document (works offline)
await offlineUpdateDoc('dailyAttendance', recordId, {
  clockOut: '17:00',
});

// Delete document (works offline)
await offlineDeleteDoc('employees', employeeId);
```

### Using Sync Status

```typescript
import { useSyncStatus } from '@/contexts/sync-status-context';

function MyComponent() {
  const { status, stats, isOnline, triggerSync } = useSyncStatus();

  return (
    <div>
      <p>Status: {status}</p>
      <p>Pending: {stats.pending}</p>
      <button onClick={triggerSync} disabled={!isOnline}>
        Sync Now
      </button>
    </div>
  );
}
```

### Manual Sync Trigger

```typescript
import { syncOrchestrator } from '@/lib/offline';

// Manually trigger sync
await syncOrchestrator.sync();
```

## Architecture

### Components

1. **Sync Queue** (`sync-queue.ts`)
   - IndexedDB-based persistent queue
   - Duplicate detection via operation hashing
   - Priority-based ordering

2. **Sync Orchestrator** (`sync-orchestrator.ts`)
   - Batch processing (50 ops/batch)
   - Exponential backoff retry logic
   - Conflict detection and resolution
   - Event emission for UI updates

3. **Conflict Resolver** (`conflict-resolver.ts`)
   - Last-Write-Wins strategy
   - Collection-specific resolution rules
   - Manual resolution for critical data

4. **Offline Firestore** (`offline-firestore.ts`)
   - Drop-in replacement for Firestore operations
   - Automatic queuing when offline
   - Fallback queuing on errors

5. **Sync Status Context** (`sync-status-context.tsx`)
   - Global sync state management
   - Auto-sync on reconnect
   - Real-time statistics

### Data Flow

```
User Action
    ↓
Offline-Aware Firestore Wrapper
    ↓
Online? → Yes → Execute Immediately
    ↓ No
Queue in IndexedDB
    ↓
Network Reconnects
    ↓
Sync Orchestrator Processes Queue
    ↓
Conflict Detection
    ↓
Auto-Resolve or Manual Resolution
    ↓
Write to Firestore
    ↓
Update UI
```

## Conflict Resolution

### Strategies

1. **Last-Write-Wins** (Default)
   - Uses `_lastModified` timestamp
   - Newer version wins

2. **Server-Wins**
   - Always prefer server version
   - Used for attendance (prevent duplicates)

3. **Client-Wins**
   - Always prefer local version
   - Rarely used

4. **Manual**
   - User chooses version
   - Used for critical data (accounting)

### Collection-Specific Rules

- **Employees**: Merge non-conflicting fields
- **Attendance**: Server wins (prevent duplicate clock-ins)
- **Journal Entries**: Manual resolution required
- **Others**: Last-Write-Wins

## Performance

- **Queue Read**: <50ms
- **Batch Sync (100 ops)**: <5 seconds
- **Conflict Detection**: <100ms per operation
- **IndexedDB Storage**: Unlimited (browser-dependent)

## Security

- Sensitive data encrypted in IndexedDB
- Client ID for operation tracking
- Version vectors for conflict detection
- Atomic transactions with rollback

## Testing Offline Mode

1. Open DevTools > Network
2. Set to "Offline"
3. Perform operations (create, update, delete)
4. Check IndexedDB (Application tab) for queued operations
5. Set back to "Online"
6. Watch sync indicator
7. Verify data in Firestore Console

## Troubleshooting

### Operations Not Syncing

1. Check network status
2. Inspect IndexedDB queue
3. Check browser console for errors
4. Manually trigger sync

### Conflicts Not Resolving

1. Check conflict resolution strategy
2. Verify `_lastModified` timestamps
3. Check for manual resolution requirement

### Performance Issues

1. Check queue size (should be <1000)
2. Verify batch size (default: 50)
3. Check IndexedDB indexes

## Future Enhancements

- [ ] Compression for large payloads
- [ ] Selective sync (by collection)
- [ ] Background sync API
- [ ] Service Worker sync
- [ ] Conflict resolution UI improvements
- [ ] Dead-letter queue for permanent failures
- [ ] Analytics and monitoring
