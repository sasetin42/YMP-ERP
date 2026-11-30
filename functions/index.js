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
const { deliverEmail, renderTemplate } = require("./mailer");
const { normalizeEmailTemplateDesign } = require("./email-design");
exports.nightlyAttendanceReport = require("./attendance-report").nightlyAttendanceReport;
exports.sendOverduePaymentReminders = require("./payment-reminders").sendOverduePaymentReminders;

// Initialize Genkit
const ai = genkit({
    plugins: [googleAI()],
    model: "googleai/gemini-2.0-flash-exp",
});

// Set global options
setGlobalOptions({ maxInstances: 10 });

// ============================================================================
// 0. EMAIL TEMPLATE RESOLUTION
// ============================================================================
async function resolveEmailTemplate(templateKey, templateData) {
    if (!templateKey) return null;

    const settingsSnap = await admin.firestore().collection("settings").doc("main").get();
    const settings = settingsSnap.exists ? settingsSnap.data() : {};
    const template = settings.emailTemplates?.[templateKey];
    if (!template || template.enabled === false) return null;

    const variables = {
        companyName: settings.companyName || "",
        companyEmail: settings.companyEmail || "",
        companyPhone: settings.companyPhone || "",
        ...(templateData || {}),
    };

    return {
        subject: renderTemplate(template.subject, variables),
        body: renderTemplate(template.body, variables),
    };
}

// ============================================================================
// 1. SEND EMAIL
// ============================================================================
const MAX_EMAIL_ATTACHMENTS = 5;
const MAX_EMAIL_ATTACHMENT_BYTES = 8 * 1024 * 1024;

/**
 * Accepts base64 attachments from the client and caps count/size so a single
 * callable invocation cannot post an unbounded payload to the mail provider.
 */
function sanitizeEmailAttachments(value) {
    if (!Array.isArray(value) || value.length === 0) return undefined;

    const safe = [];
    let totalBytes = 0;

    for (const item of value.slice(0, MAX_EMAIL_ATTACHMENTS)) {
        const filename = typeof item?.filename === "string" ? item.filename.trim() : "";
        const content = typeof item?.content === "string" ? item.content : "";
        if (!filename || !content) continue;

        const bytes = Math.ceil((content.length * 3) / 4);
        if (totalBytes + bytes > MAX_EMAIL_ATTACHMENT_BYTES) break;
        totalBytes += bytes;

        safe.push({
            filename: filename.replace(/[^\w.\- ]/g, "_").slice(0, 120),
            content,
            encoding: "base64",
            contentType: typeof item?.contentType === "string" ? item.contentType : "application/pdf",
        });
    }

    return safe.length ? safe : undefined;
}

exports.sendEmail = onCall({ ...AUTH_OPTIONS }, async (request) => {
    const { to, subject, body, documentId, templateKey, templateData, attachments } = request.data || {};

    if (!to) {
        throw new HttpsError("invalid-argument", "A recipient is required");
    }

    // Invoice/PO senders have their own send permissions; report and payroll
    // users can also send generated reports. Previously only three unrelated
    // permissions were accepted, so normal sales/procurement users got
    // permission-denied from the Send button.
    await requireAnyPermission(request, [
        "notifications:manage",
        "reports:export",
        "reports:attendance",
        "attendance:export",
        "leaves:read:all",
        "sales:invoices:send",
        "sales:invoices:write",
        "sales:collections:record",
        "sales:collections:read",
        "procurement:orders:send",
        "procurement:orders:write",
        "payroll:read",
    ]);

    try {
        const template = await resolveEmailTemplate(templateKey, templateData);
        const finalSubject = template?.subject || subject;
        const finalBody = template?.body || body;

        if (!finalSubject || !finalBody) {
            throw new HttpsError("invalid-argument", "Missing email subject or body");
        }

        const result = await deliverEmail({
            to,
            subject: finalSubject,
            text: finalBody,
            templateKey,
            templateData,
            attachments: sanitizeEmailAttachments(attachments),
        });

        // A manual reminder starts the same cooldown as the scheduled job, so a
        // customer does not receive an automated follow-up immediately after.
        if (result.delivered && templateKey === "payment-reminder" && documentId) {
            try {
                await admin.firestore().collection("invoices").doc(String(documentId)).set({
                    lastReminderAt: admin.firestore.FieldValue.serverTimestamp(),
                    lastReminderType: "manual",
                    lastReminderProvider: result.provider || null,
                }, { merge: true });
            } catch (error) {
                console.error("Could not record manual payment reminder cooldown:", error);
            }
        }

        await admin.firestore().collection("securityLogs").add({
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
            event: result.delivered ? "Email Sent" : "Email Not Sent",
            user: request.auth ? request.auth.uid : "System",
            ip: "N/A",
            status: result.delivered ? "Success" : "Warning",
            details: result.delivered
                ? `Email sent to ${to} for document ${documentId} via ${result.provider || "provider"}`
                : `Email provider unavailable: ${result.reason}`,
        });

        return {
            success: result.delivered,
            provider: result.provider,
            message: result.delivered
                ? `Email successfully sent to ${to}.`
                : result.reason || "Email provider is not configured.",
        };
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Email sending failed:", error);
        throw new HttpsError("internal", "Failed to send email");
    }
});

// ============================================================================
// 1b. SAVE EMAIL SETTINGS (SMTP PASSWORD STAYS SERVER-SIDE)
// ============================================================================
const EMAIL_SETTING_KEYS = [
    "emailDeliveryEnabled",
    "emailProvider",
    "emailFromName",
    "emailFromAddress",
    "emailReplyTo",
    "emailBcc",
    "emailSignature",
    "emailSmtpHost",
    "emailSmtpPort",
    "emailSmtpSecure",
    "emailSmtpRequireTls",
    "emailSmtpRejectUnauthorized",
    "emailSmtpUser",
    "emailSmtpConnectionTimeout",
    "emailTestRecipient",
    "emailLastTestAt",
    "emailLastTestStatus",
    "emailLastTestMessage",
    "emailTemplates",
    "emailLogo",
    "emailTemplateDesign",
];

exports.saveEmailSettings = onCall({ ...AUTH_OPTIONS }, async (request) => {
    await requirePermission(request, "system:settings");
    const input = request.data?.settings || {};
    const smtpPassword = typeof request.data?.smtpPassword === "string" ? request.data.smtpPassword.trim() : "";
    const clearSmtpPassword = request.data?.clearSmtpPassword === true;
    const db = admin.firestore();
    const settingsRef = db.collection("settings").doc("main");
    const secretRef = db.collection("systemSecrets").doc("smtp");

    const next = {};
    for (const key of EMAIL_SETTING_KEYS) {
        if (Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined) {
            next[key] = input[key];
        }
    }

    if (next.emailProvider && !["auto", "smtp", "resend"].includes(next.emailProvider)) {
        next.emailProvider = "auto";
    }
    if (next.emailSmtpPort !== undefined) next.emailSmtpPort = Number(next.emailSmtpPort) || 587;
    if (next.emailSmtpConnectionTimeout !== undefined) {
        next.emailSmtpConnectionTimeout = Math.max(5, Math.min(120, Number(next.emailSmtpConnectionTimeout) || 20));
    }
    if (next.emailLogo !== undefined) {
        const emailLogo = String(next.emailLogo || "").trim();
        if (emailLogo.length > 350000) {
            throw new HttpsError("invalid-argument", "The email logo is too large. Upload an optimized image under 250 KB.");
        }
        if (emailLogo && !/^(data:image\/(?:png|jpe?g|gif|webp|svg\+xml);base64,|https?:\/\/)/i.test(emailLogo)) {
            throw new HttpsError("invalid-argument", "The email logo must be an inline image or a public image URL.");
        }
        next.emailLogo = emailLogo;
    }
    if (next.emailTemplateDesign !== undefined) {
        next.emailTemplateDesign = normalizeEmailTemplateDesign(next.emailTemplateDesign);
    }

    if (clearSmtpPassword) {
        await secretRef.delete();
        next.emailSmtpPasswordSet = false;
    } else if (smtpPassword) {
        await secretRef.set({ password: smtpPassword, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
        next.emailSmtpPasswordSet = true;
    } else {
        const secretSnap = await secretRef.get();
        next.emailSmtpPasswordSet = secretSnap.exists && Boolean(secretSnap.data()?.password);
    }

    await settingsRef.set(next, { merge: true });
    return { success: true, passwordSet: Boolean(next.emailSmtpPasswordSet) };
});

// ============================================================================
// 1c. SEND TEST EMAIL
// ============================================================================
exports.sendTestEmail = onCall({ ...AUTH_OPTIONS }, async (request) => {
    await requirePermission(request, "system:settings");
    const { to, subject, body, templateKey, templateData } = request.data || {};

    if (!to || !String(to).includes("@") || !subject || !body) {
        throw new HttpsError("invalid-argument", "A valid recipient, subject, and body are required.");
    }

    const settingsRef = admin.firestore().collection("settings").doc("main");
    const stamp = new Date().toISOString();

    try {
        const result = await deliverEmail({ to, subject, text: body, templateKey, templateData });
        await settingsRef.set({
            emailLastTestAt: stamp,
            emailLastTestStatus: result.delivered ? "success" : "failed",
            emailLastTestMessage: result.delivered
                ? `Test email sent to ${to} via ${result.provider || "provider"}.`
                : String(result.reason || "Email provider is not configured.").slice(0, 500),
        }, { merge: true });

        if (!result.delivered) {
            throw new HttpsError("failed-precondition", result.reason || "Email provider is not configured.");
        }

        return {
            success: true,
            provider: result.provider,
            message: `Test email sent to ${to} via ${result.provider || "provider"}.`,
        };
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        const message = String(error.message || "Email delivery failed.").slice(0, 500);
        await settingsRef.set({
            emailLastTestAt: stamp,
            emailLastTestStatus: "failed",
            emailLastTestMessage: message,
        }, { merge: true });
        console.error("Test email failed:", error);
        throw new HttpsError("internal", message);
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
exports.calculateWithholdingTax = onCall({ ...AUTH_OPTIONS }, async (request) => {
    await requireAnyPermission(request, ["accounting:tax:verify", "accounting:write", "payroll:read"]);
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
exports.verifyTaxCalculations = onCall({ ...AUTH_OPTIONS }, async (request) => {
    await requireAnyPermission(request, ["accounting:tax:verify", "accounting:write", "payroll:read"]);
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
exports.recalculateAccountBalances = onCall({ ...AUTH_OPTIONS }, async (request) => {
    await requirePermission(request, "accounting:write");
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
exports.recalculateSingleAccountBalance = onCall({ ...AUTH_OPTIONS }, async (request) => {
    await requirePermission(request, "accounting:write");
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
