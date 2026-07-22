"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyTaxCalculations = exports.calculateWithholdingTax = void 0;
const functions = require("firebase-functions");
exports.calculateWithholdingTax = functions.https.onCall(async (data, context) => {
    if (!context.auth)
        throw new functions.https.HttpsError("unauthenticated", "Auth required");
    // Simplified logic for example. In robust system, parse `taxTable` string or use stored regulations.
    // For now, we'll implement a basic progressive tax mock based on PH tax tables commonly used.
    const income = data.taxableIncome;
    let tax = 0;
    let explanation = "";
    // Mock TRAIN Law Annual Table (simplified monthly assumption for demo)
    if (income <= 20833) {
        tax = 0;
        explanation = "Income is below the taxable threshold.";
    }
    else if (income <= 33333) {
        tax = (income - 20833) * 0.20;
        explanation = "20% in excess of 20,833";
    }
    else if (income <= 66666) {
        tax = 2500 + (income - 33333) * 0.25;
        explanation = "2,500 + 25% in excess of 33,333";
    }
    else if (income <= 166666) {
        tax = 10833 + (income - 66666) * 0.30;
        explanation = "10,833 + 30% in excess of 66,666";
    }
    else if (income <= 666666) {
        tax = 40833.33 + (income - 166666) * 0.32;
        explanation = "40,833.33 + 32% in excess of 166,666";
    }
    else {
        tax = 200833.33 + (income - 666666) * 0.35;
        explanation = "200,833.33 + 35% in excess of 666,666";
    }
    return {
        taxAmount: Number(tax.toFixed(2)),
        explanation: `Calculated based on standard graduated rates: ${explanation}`
    };
});
exports.verifyTaxCalculations = functions.https.onCall(async (data, context) => {
    if (!context.auth)
        throw new functions.https.HttpsError("unauthenticated", "Auth required");
    // Reuse calculation logic to verify
    // Calling the internal logic directly (not the cloud function wrapper) would be better in real code structure
    // Duplicating simplified logic for speed here
    const income = data.taxableIncome;
    let expectedTax = 0;
    if (income <= 20833)
        expectedTax = 0;
    else if (income <= 33333)
        expectedTax = (income - 20833) * 0.20;
    else if (income <= 66666)
        expectedTax = 2500 + (income - 33333) * 0.25;
    else if (income <= 166666)
        expectedTax = 10833 + (income - 66666) * 0.30;
    else if (income <= 666666)
        expectedTax = 40833.33 + (income - 166666) * 0.32;
    else
        expectedTax = 200833.33 + (income - 666666) * 0.35;
    const diff = Math.abs(expectedTax - data.taxWithheld);
    const isAccurate = diff < 1.0; // Allow small float variance
    return {
        isAccurate,
        explanation: isAccurate
            ? "The withheld tax matches our calculation."
            : `Discrepancy detected. Expected approx ₱${expectedTax.toFixed(2)}, but found ₱${data.taxWithheld.toFixed(2)}.`
    };
});
//# sourceMappingURL=taxCalculations.js.map