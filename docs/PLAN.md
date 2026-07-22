# Implementation Plan: Chart of Accounts & Financial Reports Synchronization

## Overview
This plan addresses the issue where parent accounts in the Chart of Accounts (e.g., 'Direct Labor', 'Raw Materials') and top-level categories in Financial Reports (e.g., 'Cost of Sales') are showing ₱0.00 despite their child accounts having balances. The goal is to recursively roll up child account balances to their respective parents and synchronize these balances in real-time across the application.

## Phase 1: Data Structure & Hierarchy Verification
1. **Analyze Account Schema:**
   - Verify that the database schema for Accounts includes a clear self-referencing relationship (e.g., `parent_id` referencing `id`).
   - Ensure that `account_type` or `category` definitions align with standard financial reporting structures (Assets, Liabilities, Equity, Revenue, COGS, Expenses).
2. **Review Existing Balance Calculation:**
   - Locate the current queries or services calculating balances (e.g., aggregating ledger entries).
   - Determine if the current logic only aggregates entries for leaf nodes (childless accounts) and fails to roll up to parent nodes.

## Phase 2: Backend Aggregation Logic (Recursive Roll-Up)
1. **Implement Recursive Balance Calculation:**
   - Create a service method or SQL CTE (Common Table Expression) to recursively sum balances.
   - For any given account, its total balance should be: `Account's own ledger balance + Sum(All descendant accounts' balances)`.
2. **Optimize for Real-time/Live Data:**
   - Depending on the scale, calculate these roll-ups dynamically via database views/CTEs on read, OR use a materialized view/cache that gets invalidated upon new transaction entries.
   - Ensure the API payload for the Chart of Accounts includes both the individual balance and the rolled-up total balance.

## Phase 3: Frontend Chart of Accounts Adjustments
1. **Tree Data Structure Update:**
   - Ensure the frontend state management (e.g., Redux, Zustand, or Context) handles the hierarchical data properly.
   - Update the UI components rendering the Chart of Accounts to display the computed `rolled_up_balance` for parent rows instead of just their direct balance (which is usually 0).
2. **Real-time Synchronization:**
   - Ensure WebSockets, server-sent events, or data refetching (whichever is used for real-time updates) correctly trigger a recalculation of the hierarchy when new transactions occur.

## Phase 4: Financial Reports Integration
1. **Income Statement & Balance Sheet Logic:**
   - Map top-level report categories (e.g., 'Cost of Sales', 'Operating Expenses') directly to their corresponding parent accounts in the Chart of Accounts.
   - Use the newly implemented recursive roll-up logic to fetch the total balances for these categories.
2. **Report UI Updates:**
   - Modify the Financial Reports components to render the aggregated totals dynamically.
   - Provide expandable rows in the reports so users can drill down from the parent category (e.g., 'Cost of Sales') down to the specific leaf accounts.

## Phase 5: Testing & Verification
1. **Unit Testing:**
   - Write tests for the backend recursive roll-up logic with multiple levels of nesting (e.g., Grandparent -> Parent -> Child).
2. **Integration Testing:**
   - Simulate adding a ledger entry to a deep child account and verify that its parent, grandparent, and the relevant financial report all reflect the new balance immediately.
3. **UI/UX Validation:**
   - Verify visually that no parent account displays ₱0.00 if its children have a non-zero sum.
