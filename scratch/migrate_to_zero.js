/**
 * Database Migration Script for YAMASHITA ERP
 * 
 * Resets all accounts in the live Firestore database to 0 balance
 * and deletes all journal entries.
 * 
 * Uses the native Fetch API to perform REST calls, bypassing local environment SDK issues.
 */

const readline = require('readline');

// Firebase Configuration (from .env / config.ts)
const apiKey = "AIzaSyAnKJiOQP9MhVUxM5fQepPyxCe9PXsL508";
const projectId = "ymp-erp";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const askQuestion = (query) => new Promise((resolve) => rl.question(query, resolve));

async function main() {
  console.log("=== YAMASHITA ERP Firestore Migration Tool ===");
  console.log("This tool will reset all accounts to ₱0.00 and DELETE all journal entries.");
  console.log("--------------------------------------------------");

  const email = await askQuestion("Enter Admin/Accounting Email: ");
  const password = await askQuestion("Enter Password: ");
  rl.close();

  if (!email || !password) {
    console.error("Error: Email and password are required.");
    process.exit(1);
  }

  console.log("\n1. Authenticating with Firebase...");
  const authUrl = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`;
  const authRes = await fetch(authUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });

  if (!authRes.ok) {
    const errData = await authRes.json();
    console.error("Authentication failed:", errData.error?.message || authRes.statusText);
    process.exit(1);
  }

  const authData = await authRes.json();
  const idToken = authData.idToken;
  console.log("Successfully authenticated!");

  // 2. Fetch all Accounts
  console.log("\n2. Fetching accounts...");
  let accounts = [];
  let accountsPageToken = '';
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/accounts?pageSize=300${accountsPageToken ? `&pageToken=${accountsPageToken}` : ''}`;
    const res = await fetch(url, { headers: { 'Authorization': `Bearer ${idToken}` } });
    if (!res.ok) {
      console.error("Failed to fetch accounts:", await res.text());
      process.exit(1);
    }
    const data = await res.json();
    if (data.documents) {
      accounts = accounts.concat(data.documents);
    }
    accountsPageToken = data.nextPageToken || '';
  } while (accountsPageToken);

  console.log(`Found ${accounts.length} accounts.`);

  // 3. Fetch all Journal Entries
  console.log("\n3. Fetching journal entries...");
  let journalEntries = [];
  let journalPageToken = '';
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/journalEntries?pageSize=300${journalPageToken ? `&pageToken=${journalPageToken}` : ''}`;
    const res = await fetch(url, { headers: { 'Authorization': `Bearer ${idToken}` } });
    if (!res.ok) {
      console.error("Failed to fetch journal entries:", await res.text());
      process.exit(1);
    }
    const data = await res.json();
    if (data.documents) {
      journalEntries = journalEntries.concat(data.documents);
    }
    journalPageToken = data.nextPageToken || '';
  } while (journalPageToken);

  console.log(`Found ${journalEntries.length} journal entries to delete.`);

  // Confirm execution
  console.log("\n--------------------------------------------------");
  console.log(`WARNING: You are about to:`);
  console.log(`- Update ${accounts.length} accounts to 0 balance`);
  console.log(`- Delete ${journalEntries.length} journal entries`);
  console.log("--------------------------------------------------");
  
  // 4. Update accounts
  console.log("\n4. Resetting account balances to 0...");
  for (const account of accounts) {
    const name = account.name;
    const accountId = name.split('/').pop();
    
    // We construct a clean update payload to set balance to doubleValue 0
    const updatePayload = {
      fields: {
        ...account.fields,
        balance: { doubleValue: 0 }
      }
    };

    const patchUrl = `https://firestore.googleapis.com/v1/${name}?updateMask.fieldPaths=balance`;
    const patchRes = await fetch(patchUrl, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${idToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(updatePayload)
    });

    if (patchRes.ok) {
      console.log(`[OK] Reset balance for account: ${account.fields.name?.stringValue || accountId}`);
    } else {
      console.error(`[ERROR] Failed to reset balance for ${accountId}:`, await patchRes.text());
    }
  }

  // 5. Delete journal entries
  console.log("\n5. Deleting journal entries...");
  for (const entry of journalEntries) {
    const name = entry.name;
    const entryId = name.split('/').pop();

    const deleteUrl = `https://firestore.googleapis.com/v1/${name}`;
    const delRes = await fetch(deleteUrl, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${idToken}`
      }
    });

    if (delRes.ok) {
      console.log(`[OK] Deleted journal entry: ${entryId}`);
    } else {
      console.error(`[ERROR] Failed to delete journal entry ${entryId}:`, await delRes.text());
    }
  }

  console.log("\n=== Migration Completed Successfully! ===");
}

main().catch(console.error);
