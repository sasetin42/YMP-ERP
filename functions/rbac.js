/**
 * Server-side authorization for callable functions.
 *
 * App Check enforcement is opt-in: register the web app in Firebase App Check,
 * set NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY for the client and deploy the
 * functions with APP_CHECK_ENFORCEMENT=true once tokens are flowing.
 */
const admin = require('firebase-admin');
const { HttpsError } = require('firebase-functions/v2/https');

const AUTH_OPTIONS = {
    cors: true,
    enforceAppCheck: process.env.APP_CHECK_ENFORCEMENT === 'true',
};

/** Loads the caller's Firestore profile and role permissions. */
async function loadCaller(request) {
    if (!request.auth) {
        throw new HttpsError('unauthenticated', 'You must be signed in to perform this action.');
    }

    const db = admin.firestore();
    const userSnap = await db.collection('users').doc(request.auth.uid).get();

    if (!userSnap.exists) {
        throw new HttpsError('permission-denied', 'No user profile is linked to this account.');
    }

    const user = userSnap.data();
    if (user.status === 'inactive') {
        throw new HttpsError('permission-denied', 'This account is deactivated.');
    }

    let permissions = [];
    if (user.roleId) {
        const roleSnap = await db.collection('roles').doc(user.roleId).get();
        if (roleSnap.exists) {
            permissions = roleSnap.data().permissions || [];
        }
    }

    return { uid: request.auth.uid, user, permissions };
}

/** Requires one permission (system:users always passes as the admin catch-all). */
async function requirePermission(request, permission) {
    const caller = await loadCaller(request);
    if (caller.permissions.includes('system:users') || caller.permissions.includes(permission)) {
        return caller;
    }
    throw new HttpsError('permission-denied', `Missing permission: ${permission}`);
}

/** Requires at least one of the provided permissions. */
async function requireAnyPermission(request, permissions) {
    const caller = await loadCaller(request);
    const allowed = caller.permissions.includes('system:users')
        || permissions.some((permission) => caller.permissions.includes(permission));
    if (allowed) return caller;
    throw new HttpsError('permission-denied', 'You do not have permission for this action.');
}

module.exports = { AUTH_OPTIONS, loadCaller, requirePermission, requireAnyPermission };
