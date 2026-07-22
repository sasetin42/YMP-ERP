"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createUser = void 0;
const functions = require("firebase-functions");
const admin = require("firebase-admin");
exports.createUser = functions.https.onCall(async (data, context) => {
    var _a;
    // Ensure the user calling this function is an admin
    // This is a basic check, enhance based on your role management
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "The function must be called while authenticated.");
    }
    const { email, password, displayName, additionalData } = data;
    try {
        const userRecord = await admin.auth().createUser({
            email,
            password,
            displayName,
        });
        const db = admin.firestore();
        const batch = db.batch();
        // Prepare user data for Firestore
        const userPayload = Object.assign(Object.assign({}, additionalData), { uid: userRecord.uid, email: userRecord.email, name: displayName, createdAt: new Date().toISOString() });
        // Remove sensitive fields if they were passed in extra data
        delete userPayload.password;
        delete userPayload.confirmPassword;
        const userDocRef = db.collection("users").doc(userRecord.uid);
        batch.set(userDocRef, userPayload);
        // Prepare employee data if role is provided
        if (additionalData.roleId) {
            const roleRef = db.collection("roles").doc(additionalData.roleId);
            const roleDoc = await roleRef.get();
            if (roleDoc.exists) {
                const employeePayload = Object.assign(Object.assign({}, additionalData), { name: displayName, email: userRecord.email, roleId: additionalData.roleId, role: (_a = roleDoc.data()) === null || _a === void 0 ? void 0 : _a.name, uid: userRecord.uid });
                delete employeePayload.password;
                delete employeePayload.confirmPassword;
                const newEmployeeRef = db.collection("employees").doc();
                batch.set(newEmployeeRef, employeePayload);
            }
            else {
                // Cleanup if role doesn't exist
                await admin.auth().deleteUser(userRecord.uid);
                throw new functions.https.HttpsError("not-found", `Role with ID ${additionalData.roleId} not found.`);
            }
        }
        await batch.commit();
        return {
            success: true,
            userId: userRecord.uid,
            message: 'User and employee created successfully.',
        };
    }
    catch (error) {
        console.error("Error creating user:", error);
        throw new functions.https.HttpsError("internal", error.message || "Error creating user");
    }
});
//# sourceMappingURL=createUser.js.map