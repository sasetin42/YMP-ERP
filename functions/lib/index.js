"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.calculateWithholdingTax = exports.verifyTaxCalculations = exports.sendEmail = exports.createUser = void 0;
// import * as functions from "firebase-functions";
const admin = require("firebase-admin");
admin.initializeApp();
var createUser_1 = require("./createUser");
Object.defineProperty(exports, "createUser", { enumerable: true, get: function () { return createUser_1.createUser; } });
var sendEmail_1 = require("./sendEmail");
Object.defineProperty(exports, "sendEmail", { enumerable: true, get: function () { return sendEmail_1.sendEmail; } });
var taxCalculations_1 = require("./taxCalculations");
Object.defineProperty(exports, "verifyTaxCalculations", { enumerable: true, get: function () { return taxCalculations_1.verifyTaxCalculations; } });
Object.defineProperty(exports, "calculateWithholdingTax", { enumerable: true, get: function () { return taxCalculations_1.calculateWithholdingTax; } });
//# sourceMappingURL=index.js.map