/**
 * Cloud Functions for YAMASHITA ERP
 * 
 * This file contains all HTTP callable Cloud Functions that replace
 * the Next.js Server Actions that were incompatible with static export.
 */

const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const admin = require("firebase-admin");
const cors = require("cors")({ origin: true });
const { genkit } = require("genkit");
const { googleAI } = require("@genkit-ai/googleai");

// Initialize Firebase Admin
admin.initializeApp();

// Authorization helpers, real email delivery and the scheduled attendance report
const { AUTH_OPTIONS, requirePermission, requireAnyPermission } = require("./rbac");
const { deliverEmail } = require("./mailer");
exports.nightlyAttendanceReport = require("./attendance-report").nightlyAttendanceReport;

// Initialize Genkit
const ai = genkit({
    plugins: [googleAI()],
    model: "googleai/gemini-2.0-flash-exp",
});

// Set global options
setGlobalOptions({ maxInstances: 10 });

// ============================================================================
// 1. SEND EMAIL
// ============================================================================
exports.sendEmail = onCall({ ...AUTH_OPTIONS }, async (request) => {
    const { to, subject, body, documentId } = request.data;

    if (!to || !subject || !body) {
        throw new HttpsError("invalid-argument", "Missing required fields");
    }

    await requireAnyPermission(request, ["notifications:manage", "reports:export", "leaves:read:all"]);

    try {
        const result = await deliverEmail({ to, subject, text: body });

        await admin.firestore().collection("securityLogs").add({
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
            event: result.delivered ? "Email Sent" : "Email Not Sent",
            user: request.auth ? request.auth.uid : "System",
            ip: "N/A",
            status: result.delivered ? "Success" : "Warning",
            details: result.delivered
                ? `Email sent to ${to} for document ${documentId}`
                : `Email provider unavailable: ${result.reason}`,
        });

        return {
            success: result.delivered,
            message: result.delivered
                ? `Email successfully sent to ${to}.`
                : result.reason || "Email provider is not configured.",
        };
    } catch (error) {
        console.error("Email sending failed:", error);
        throw new HttpsError("internal", "Failed to send email");
    }
});

// ============================================================================
// 2. CREATE USER
// ============================================================================
exports.createUser = onCall({ ...AUTH_OPTIONS }, async (request) => {
    const { email, password, displayName, additionalData } = request.data;

    if (!email || !password || !displayName) {
        throw new HttpsError("invalid-argument", "Missing required fields");
    }
    if (password.length < 6) {
        throw new HttpsError("invalid-argument", "Password must be at least 6 characters.");
    }

    await requirePermission(request, "system:users");

    try {
        // Create user in Firebase Auth
        const userRecord = await admin.auth().createUser({
            email,
            password,
            displayName,
        });

        // Prepare user data for Firestore
        const { password: _, confirmPassword: __, ...userDataFromForm } = additionalData || {};
        const userPayload = {
            ...userDataFromForm,
            uid: userRecord.uid,
            email: userRecord.email,
            name: displayName,
            mustChangePassword: userDataFromForm.mustChangePassword === true || password === "123456",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        };

        // Create user document in Firestore
        await admin.firestore().collection("users").doc(userRecord.uid).set(userPayload);

        // Create employee document if roleId is provided
        if (userDataFromForm.roleId) {
            const roleDoc = await admin.firestore().collection("roles").doc(userDataFromForm.roleId).get();

            if (roleDoc.exists) {
                const employeePayload = {
                    ...additionalData,
                    name: displayName,
                    email: userRecord.email,
                    roleId: userDataFromForm.roleId,
                    role: roleDoc.data().name,
                    uid: userRecord.uid,
                };
                delete employeePayload.password;
                delete employeePayload.confirmPassword;

                await admin.firestore().collection("employees").add(employeePayload);
            } else {
                // Rollback: delete the created user
                await admin.auth().deleteUser(userRecord.uid);
                throw new HttpsError("not-found", `Role with ID ${userDataFromForm.roleId} not found`);
            }
        }

        return {
            success: true,
            userId: userRecord.uid,
            message: "User and employee created successfully.",
        };
    } catch (error) {
        console.error("User creation failed:", error);
        if (error.code === "auth/email-already-exists") {
            throw new HttpsError("already-exists", "This email is already registered");
        }
        throw new HttpsError("internal", error.message || "Failed to create user");
    }
});

// ============================================================================
// 3. UPDATE USER PASSWORD
// ============================================================================
exports.updateUserPassword = onCall({ ...AUTH_OPTIONS }, async (request) => {
    const { uid, newPassword } = request.data;

    if (!uid || !newPassword) {
        throw new HttpsError("invalid-argument", "Missing required fields");
    }
    if (newPassword.length < 6) {
        throw new HttpsError("invalid-argument", "Password must be at least 6 characters.");
    }
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "You must be signed in.");
    }
    // Users may change their own password; resetting someone else needs admin rights.
    if (request.auth.uid !== uid) {
        await requirePermission(request, "system:users");
    }

    try {
        await admin.auth().updateUser(uid, {
            password: newPassword,
        });

        return {
            success: true,
            message: "Password updated successfully.",
        };
    } catch (error) {
        console.error("Password update failed:", error);
        throw new HttpsError("internal", "Failed to update password");
    }
});

// ============================================================================
// 4. CALCULATE WITHHOLDING TAX (AI-Powered)
// ============================================================================
exports.calculateWithholdingTax = onCall(async (request) => {
    const { taxableIncome, taxTable } = request.data;

    if (!taxableIncome || !taxTable) {
        throw new HttpsError("invalid-argument", "Missing required fields");
    }

    try {
        const calculateTaxFlow = ai.defineFlow(
            {
                name: "calculateWithholdingTax",
                inputSchema: require("zod").z.object({
                    taxableIncome: require("zod").z.number(),
                    taxTable: require("zod").z.string(),
                }),
                outputSchema: require("zod").z.object({
                    taxAmount: require("zod").z.number(),
                    explanation: require("zod").z.string(),
                }),
            },
            async ({ taxableIncome, taxTable }) => {
                const { text } = await ai.generate({
                    model: "googleai/gemini-2.0-flash-exp",
                    prompt: `You are a Philippine tax expert. Calculate the withholding tax for a taxable income of ₱${taxableIncome.toLocaleString()} using the following BIR tax table:\n\n${taxTable}\n\nProvide:\n1. The exact tax amount (as a number)\n2. A brief explanation of the calculation\n\nRespond in JSON format: {"taxAmount": <number>, "explanation": "<string>"}`,
                });

                const result = JSON.parse(text);
                return result;
            },
        );

        const result = await calculateTaxFlow({ taxableIncome, taxTable });
        return result;
    } catch (error) {
        console.error("Tax calculation failed:", error);
        throw new HttpsError("internal", "Failed to calculate tax");
    }
});

// ============================================================================
// 5. VERIFY TAX CALCULATIONS (AI-Powered)
// ============================================================================
exports.verifyTaxCalculations = onCall(async (request) => {
    const { taxableIncome, taxWithheld, taxTable } = request.data;

    if (!taxableIncome || !taxWithheld || !taxTable) {
        throw new HttpsError("invalid-argument", "Missing required fields");
    }

    try {
        const verifyTaxFlow = ai.defineFlow(
            {
                name: "verifyTaxCalculations",
                inputSchema: require("zod").z.object({
                    taxableIncome: require("zod").z.number(),
                    taxWithheld: require("zod").z.number(),
                    taxTable: require("zod").z.string(),
                }),
                outputSchema: require("zod").z.object({
                    isAccurate: require("zod").z.boolean(),
                    explanation: require("zod").z.string(),
                }),
            },
            async ({ taxableIncome, taxWithheld, taxTable }) => {
                const { text } = await ai.generate({
                    model: "googleai/gemini-2.0-flash-exp",
                    prompt: `You are a Philippine tax expert. Verify if the withholding tax of ₱${taxWithheld.toLocaleString()} is accurate for a taxable income of ₱${taxableIncome.toLocaleString()} using the following BIR tax table:\n\n${taxTable}\n\nProvide:\n1. Whether the calculation is accurate (true/false)\n2. An explanation of your verification\n\nRespond in JSON format: {"isAccurate": <boolean>, "explanation": "<string>"}`,
                });

                const result = JSON.parse(text);
                return result;
            },
        );

        const result = await verifyTaxFlow({ taxableIncome, taxWithheld, taxTable });
        return result;
    } catch (error) {
        console.error("Tax verification failed:", error);
        throw new HttpsError("internal", "Failed to verify tax");
    }
});

// ============================================================================
// 6. RECALCULATE ACCOUNT BALANCES
// ============================================================================
exports.recalculateAccountBalances = onCall(async (request) => {
    try {
        const db = admin.firestore();
        const accountsSnapshot = await db.collection("accounts").get();
        const journalEntriesSnapshot = await db.collection("journalEntries").get();

        const accountsData = {};
        const balances = {};
        const accountTypes = {};

        // Initialize all accounts to 0 and store their types
        accountsSnapshot.forEach((doc) => {
            balances[doc.id] = 0;
            const data = doc.data();
            accountTypes[doc.id] = data.type || "";
            accountsData[doc.id] = data;
        });

        // Calculate balances from journal entries
        journalEntriesSnapshot.forEach((doc) => {
            const entry = doc.data();
            if (entry.splits) {
                entry.splits.forEach((split) => {
                    if (balances[split.accountId] !== undefined) {
                        const type = accountTypes[split.accountId];
                        const debit = split.debit || 0;
                        const credit = split.credit || 0;
                        if (["Asset", "General & Admin Expenses", "Cost of Sales"].includes(type)) {
                            balances[split.accountId] += (debit - credit);
                        } else {
                            balances[split.accountId] += (credit - debit);
                        }
                    }
                });
            }
        });

        const rolledUpBalances = { ...balances };

        // Roll up balances to parent accounts
        Object.keys(balances).forEach(accountId => {
            const individualBalance = balances[accountId];
            if (individualBalance === 0) return;

            let currentParentId = accountsData[accountId]?.parentId;
            const visited = new Set();
            while (currentParentId && !visited.has(currentParentId)) {
                visited.add(currentParentId);
                if (rolledUpBalances[currentParentId] !== undefined) {
                    rolledUpBalances[currentParentId] += individualBalance;
                }
                const parentData = accountsData[currentParentId];
                if (parentData) {
                    currentParentId = parentData.parentId;
                } else {
                    break;
                }
            }
        });

        // Update all accounts
        const batch = db.batch();
        let updatedCount = 0;

        Object.entries(rolledUpBalances).forEach(([accountId, balance]) => {
            const accountRef = db.collection("accounts").doc(accountId);
            batch.update(accountRef, { balance });
            updatedCount++;
        });

        await batch.commit();

        return {
            success: true,
            message: `Successfully recalculated ${updatedCount} account balances.`,
            updatedCount,
        };
    } catch (error) {
        console.error("Balance recalculation failed:", error);
        throw new HttpsError("internal", "Failed to recalculate balances");
    }
});

// ============================================================================
// 7. RECALCULATE SINGLE ACCOUNT BALANCE
// ============================================================================
exports.recalculateSingleAccountBalance = onCall(async (request) => {
    const { accountId } = request.data;

    if (!accountId) {
        throw new HttpsError("invalid-argument", "Missing accountId");
    }

    try {
        const db = admin.firestore();
        const accountsSnapshot = await db.collection("accounts").get();
        const accountsData = {};
        let accountDocData = null;

        accountsSnapshot.forEach((doc) => {
            const data = doc.data();
            accountsData[doc.id] = data;
            if (doc.id === accountId) {
                accountDocData = data;
            }
        });

        if (!accountDocData) {
            throw new HttpsError("not-found", `Account with ID ${accountId} not found`);
        }

        // Find all descendants
        const targetIds = new Set([accountId]);
        let added = true;
        while (added) {
            added = false;
            for (const [id, data] of Object.entries(accountsData)) {
                if (data.parentId && targetIds.has(data.parentId) && !targetIds.has(id)) {
                    targetIds.add(id);
                    added = true;
                }
            }
        }

        const journalEntriesSnapshot = await db.collection("journalEntries").get();

        let balance = 0;

        journalEntriesSnapshot.forEach((doc) => {
            const entry = doc.data();
            if (entry.splits) {
                entry.splits.forEach((split) => {
                    if (targetIds.has(split.accountId)) {
                        const type = accountsData[split.accountId]?.type || "";
                        const debit = split.debit || 0;
                        const credit = split.credit || 0;
                        let change = 0;
                        if (["Asset", "General & Admin Expenses", "Cost of Sales"].includes(type)) {
                            change = debit - credit;
                        } else {
                            change = credit - debit;
                        }
                        balance += change;
                    }
                });
            }
        });

        await db.collection("accounts").doc(accountId).update({ balance });

        return {
            success: true,
            message: `Account balance recalculated successfully.`,
            newBalance: balance,
        };
    } catch (error) {
        console.error("Single account balance recalculation failed:", error);
        if (error instanceof HttpsError) {
            throw error;
        }
        throw new HttpsError("internal", "Failed to recalculate account balance");
    }
});
