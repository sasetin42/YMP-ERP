/**
 * Cloud Functions API Client
 * 
 * Centralized client for calling Firebase Cloud Functions from the static Next.js app.
 * Provides typed interfaces and error handling for all server-side operations.
 */

import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'firebase/functions';
import { app } from './firebase/config';

const functions = getFunctions(app);

// Never let an emulator-backed local session call production functions.
if (process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATOR === 'true' && typeof window !== 'undefined') {
    const globalKey = '__yamashitaFunctionsEmulatorConnected';
    const globalScope = globalThis as typeof globalThis & { [globalKey]?: boolean };
    if (!globalScope[globalKey]) {
        globalScope[globalKey] = true;
        connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    }
}

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

export interface EmailAttachment {
    filename: string;
    /** Base64-encoded content, no data-URI prefix. */
    content: string;
    contentType?: string;
}

export interface SendEmailInput {
    to: string;
    subject: string;
    body: string;
    documentId?: string;
    templateKey?: string;
    templateData?: Record<string, unknown>;
    /** Forwarded by the sendEmail callable once functions are redeployed. */
    attachments?: EmailAttachment[];
}

export interface SendEmailOutput {
    success: boolean;
    message: string;
    provider?: string;
}

export interface SaveEmailSettingsInput {
    settings: Record<string, unknown>;
    smtpPassword?: string;
    clearSmtpPassword?: boolean;
}

export interface SaveEmailSettingsOutput {
    success: boolean;
    passwordSet: boolean;
}

export interface SendTestEmailInput {
    to: string;
    subject: string;
    body: string;
    templateKey?: string;
    templateData?: Record<string, unknown>;
}

export interface SendTestEmailOutput {
    success: boolean;
    message: string;
    provider?: string;
}

export interface CreateUserInput {
    email: string;
    password: string;
    displayName: string;
    additionalData?: any;
}

export interface CreateUserOutput {
    success: boolean;
    userId?: string;
    message: string;
}

export interface UpdateUserPasswordInput {
    uid: string;
    newPassword: string;
}

export interface UpdateUserPasswordOutput {
    success: boolean;
    message: string;
}

export interface CalculateWithholdingTaxInput {
    taxableIncome: number;
    taxTable: string;
}

export interface CalculateWithholdingTaxOutput {
    taxAmount: number;
    explanation: string;
}

export interface VerifyTaxCalculationsInput {
    taxableIncome: number;
    taxWithheld: number;
    taxTable: string;
}

export interface VerifyTaxCalculationsOutput {
    isAccurate: boolean;
    explanation: string;
}

export interface RecalculateAccountBalancesOutput {
    success: boolean;
    message: string;
    updatedCount: number;
}

export interface RecalculateSingleAccountBalanceInput {
    accountId: string;
}

export interface RecalculateSingleAccountBalanceOutput {
    success: boolean;
    message: string;
    newBalance: number;
}

// ============================================================================
// API FUNCTIONS
// ============================================================================

/**
 * Send an email via Cloud Function
 */
export async function sendEmail(data: SendEmailInput): Promise<SendEmailOutput> {
    const callable = httpsCallable<SendEmailInput, SendEmailOutput>(functions, 'sendEmail');
    const result = await callable(data);
    return result.data;
}

/**
 * Save email/SMTP settings. The SMTP password is written to a server-only
 * Firestore document by the callable and is never returned to the client.
 */
export async function saveEmailSettings(data: SaveEmailSettingsInput): Promise<SaveEmailSettingsOutput> {
    const callable = httpsCallable<SaveEmailSettingsInput, SaveEmailSettingsOutput>(functions, 'saveEmailSettings');
    const result = await callable(data);
    return result.data;
}

/** Send a test email through the saved SMTP/Resend configuration. */
export async function sendTestEmail(data: SendTestEmailInput): Promise<SendTestEmailOutput> {
    const callable = httpsCallable<SendTestEmailInput, SendTestEmailOutput>(functions, 'sendTestEmail');
    const result = await callable(data);
    return result.data;
}

/**
 * Create a new user (Firebase Auth + Firestore)
 */
export async function createUser(data: CreateUserInput): Promise<CreateUserOutput> {
    const callable = httpsCallable<CreateUserInput, CreateUserOutput>(functions, 'createUser');
    const result = await callable(data);
    return result.data;
}

/**
 * Update a user's password
 */
export async function updateUserPassword(data: UpdateUserPasswordInput): Promise<UpdateUserPasswordOutput> {
    const callable = httpsCallable<UpdateUserPasswordInput, UpdateUserPasswordOutput>(functions, 'updateUserPassword');
    const result = await callable(data);
    return result.data;
}

/**
 * Calculate withholding tax using AI
 */
export async function calculateWithholdingTax(data: CalculateWithholdingTaxInput): Promise<CalculateWithholdingTaxOutput> {
    const callable = httpsCallable<CalculateWithholdingTaxInput, CalculateWithholdingTaxOutput>(functions, 'calculateWithholdingTax');
    const result = await callable(data);
    return result.data;
}

/**
 * Verify tax calculations using AI
 */
export async function verifyTaxCalculations(data: VerifyTaxCalculationsInput): Promise<VerifyTaxCalculationsOutput> {
    const callable = httpsCallable<VerifyTaxCalculationsInput, VerifyTaxCalculationsOutput>(functions, 'verifyTaxCalculations');
    const result = await callable(data);
    return result.data;
}

/**
 * Recalculate all account balances from journal entries
 */
export async function recalculateAccountBalances(): Promise<RecalculateAccountBalancesOutput> {
    const callable = httpsCallable<{}, RecalculateAccountBalancesOutput>(functions, 'recalculateAccountBalances');
    const result = await callable({});
    return result.data;
}

/**
 * Recalculate a single account balance
 */
export async function recalculateSingleAccountBalance(data: RecalculateSingleAccountBalanceInput): Promise<RecalculateSingleAccountBalanceOutput> {
    const callable = httpsCallable<RecalculateSingleAccountBalanceInput, RecalculateSingleAccountBalanceOutput>(functions, 'recalculateSingleAccountBalance');
    const result = await callable(data);
    return result.data;
}
