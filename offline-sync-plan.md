# Production-Grade Offline Architecture Plan

## Goal
Transform the Yamashita App into a fully offline-capable system with robust sync, conflict resolution, and zero data loss.

## Architecture Overview

### Core Components
1. **Sync Queue Manager**: Manages pending operations with retry logic
2. **Conflict Resolver**: Handles data conflicts using timestamp + version strategy
3. **Network Monitor**: Detects connectivity and triggers sync
4. **Status Indicator**: Visual feedback for sync states
5. **Transaction Logger**: Ensures atomic operations and rollback capability

## Implementation Tasks

### Phase 1: Sync Queue Infrastructure
- [ ] **Create Sync Queue Manager** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/sync-queue.ts`
    - **Features**: 
      - IndexedDB-based queue storage
      - Priority-based operation ordering
      - Retry logic with exponential backoff
      - Duplicate detection via operation hash
    - **Verify**: Add operation offline, verify it persists across refresh

- [ ] **Create Operation Types** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/types.ts`
    - **Define**: QueuedOperation, SyncStatus, ConflictResolution types
    - **Verify**: TypeScript compilation passes

### Phase 2: Conflict Resolution
- [ ] **Implement Conflict Resolver** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/conflict-resolver.ts`
    - **Strategy**: 
      - Last-Write-Wins (LWW) with server timestamp
      - Version vectors for complex entities
      - Custom merge rules per collection
    - **Verify**: Simulate conflict, verify resolution logic

- [ ] **Add Version Tracking** <!-- agent: database-architect -->
    - **Files**: Update Firestore write operations
    - **Add**: `_version`, `_lastModified`, `_clientId` fields
    - **Verify**: Check Firestore console for version fields

### Phase 3: Network & Sync Management
- [ ] **Enhanced Network Monitor** <!-- agent: frontend-specialist -->
    - **File**: `src/hooks/use-network-status.ts`
    - **Features**:
      - Online/offline detection
      - Connection quality check
      - Sync trigger on reconnect
    - **Verify**: Toggle network, verify sync triggers

- [ ] **Sync Orchestrator** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/sync-orchestrator.ts`
    - **Features**:
      - Process queue in batches
      - Handle partial failures
      - Emit sync events
    - **Verify**: Queue 10 operations, verify batch processing

### Phase 4: UI & Status Indicators
- [ ] **Sync Status Provider** <!-- agent: frontend-specialist -->
    - **File**: `src/contexts/sync-status-context.tsx`
    - **State**: idle | syncing | error | synced
    - **Verify**: Context accessible in components

- [ ] **Enhanced Offline Indicator** <!-- agent: frontend-specialist -->
    - **File**: Update `src/components/ui/offline-indicator.tsx`
    - **Add**: Sync progress, pending count, error details
    - **Verify**: Visual states match sync status

- [ ] **Per-Form Sync Status** <!-- agent: frontend-specialist -->
    - **Files**: Update form components
    - **Add**: "Saving locally..." | "Synced ✓" badges
    - **Verify**: Submit form offline, see status change

### Phase 5: Data Integrity & Validation
- [ ] **Transaction Logger** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/transaction-log.ts`
    - **Features**:
      - Log all mutations
      - Rollback capability
      - Integrity checks
    - **Verify**: Simulate failed sync, verify rollback

- [ ] **Schema Validation** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/validators.ts`
    - **Add**: Zod schemas for all collections
    - **Verify**: Invalid data rejected before queue

### Phase 6: Collection-Specific Handlers
- [ ] **Attendance Sync Handler** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/handlers/attendance.ts`
    - **Logic**: Prevent duplicate clock-ins, merge shifts
    - **Verify**: Clock in offline twice, verify deduplication

- [ ] **Employee Sync Handler** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/handlers/employees.ts`
    - **Logic**: Merge profile updates, handle deletions
    - **Verify**: Update employee offline, verify merge

- [ ] **Accounting Sync Handler** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/handlers/accounting.ts`
    - **Logic**: Ensure transaction atomicity
    - **Verify**: Create journal entry offline, verify integrity

### Phase 7: Error Handling & Recovery
- [ ] **Error Recovery System** <!-- agent: backend-specialist -->
    - **File**: `src/lib/offline/error-recovery.ts`
    - **Features**:
      - Categorize errors (network, auth, validation)
      - Auto-retry transient errors
      - User notification for permanent errors
    - **Verify**: Simulate auth error, verify user prompt

- [ ] **Sync Conflict UI** <!-- agent: frontend-specialist -->
    - **File**: `src/components/sync-conflict-dialog.tsx`
    - **Show**: Conflicting versions, let user choose
    - **Verify**: Create conflict, verify dialog appears

### Phase 8: Performance & Security
- [ ] **Optimize IndexedDB Queries** <!-- agent: performance-optimizer -->
    - **Files**: All offline modules
    - **Add**: Indexes, batch reads, cursor pagination
    - **Verify**: Load 1000 queued ops, measure <100ms

- [ ] **Encrypt Sensitive Data** <!-- agent: security-auditor -->
    - **File**: `src/lib/offline/encryption.ts`
    - **Encrypt**: User credentials, financial data in IndexedDB
    - **Verify**: Inspect IndexedDB, verify encrypted values

- [ ] **Rate Limiting** <!-- agent: backend-specialist -->
    - **File**: Update sync orchestrator
    - **Add**: Max 50 ops/batch, 5 sec delay between batches
    - **Verify**: Queue 200 ops, verify batching

## Phase X: Verification

### Offline Scenarios
- [ ] **Full Offline Workflow**
    1. Disconnect internet
    2. Create 5 attendance records
    3. Update 2 employee profiles
    4. Create 1 journal entry
    5. Refresh page (data persists)
    6. Reconnect internet
    7. Verify all 8 operations sync to Firestore

- [ ] **Conflict Resolution Test**
    1. Open app in 2 tabs
    2. Go offline in both
    3. Edit same employee in both tabs
    4. Go online
    5. Verify conflict dialog appears
    6. Choose version, verify sync

- [ ] **Error Recovery Test**
    1. Queue operations offline
    2. Go online with invalid auth token
    3. Verify error notification
    4. Fix auth
    5. Verify auto-retry succeeds

### Performance Benchmarks
- [ ] Sync 100 operations: <5 seconds
- [ ] IndexedDB read: <50ms
- [ ] Conflict detection: <100ms per operation

### Security Checks
- [ ] Run `security_scan.py` (if Python available)
- [ ] Manual: Verify encrypted fields in IndexedDB
- [ ] Manual: Check no sensitive data in service worker cache

## Success Criteria
- ✅ All features work offline
- ✅ Zero data loss during sync
- ✅ Conflicts resolved automatically or with user input
- ✅ Clear sync status at all times
- ✅ Performance: <5s for 100 operations
- ✅ Security: Sensitive data encrypted locally
