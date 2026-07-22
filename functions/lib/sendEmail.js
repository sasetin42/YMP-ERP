"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendEmail = void 0;
const functions = require("firebase-functions");
const nodemailer = require("nodemailer");
// Configure your email transporter
// Important: For Gmail, you might need an App Password if 2FA is on.
// For production, use a dedicated email service like SendGrid, Mailgun, etc.
const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: "your-email@gmail.com",
        pass: "your-app-password", // Replace with env var or config
    },
});
exports.sendEmail = functions.https.onCall(async (data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "The function must be called while authenticated.");
    }
    const { to, subject, body, documentId } = data;
    try {
        const mailOptions = {
            from: "Yamashita ERP <noreply@yamashitamold.ph>",
            to: to,
            subject: subject,
            text: body,
            // html: body.replace(/\n/g, '<br>'), // Optional: simplistic HTML conversion
        };
        await transporter.sendMail(mailOptions);
        return {
            success: true,
            message: `Email sent to ${to} for document ${documentId}`,
        };
    }
    catch (error) {
        console.error("Error sending email:", error);
        // Don't expose internal error details to client in production
        throw new functions.https.HttpsError("internal", "Failed to send email.");
    }
});
//# sourceMappingURL=sendEmail.js.map