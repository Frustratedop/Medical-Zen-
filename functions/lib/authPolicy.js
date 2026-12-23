"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPlatformOwnerEnvConfig = getPlatformOwnerEnvConfig;
exports.isStrictPlatformOwnerMatch = isStrictPlatformOwnerMatch;
exports.assertPharmacyOwnerRecord = assertPharmacyOwnerRecord;
const https_1 = require("firebase-functions/v2/https");
/**
 * Authoritative server-side Platform Owner configuration.
 * Fails closed when either PLATFORM_OWNER_UID or PLATFORM_OWNER_EMAIL is unset.
 */
function getPlatformOwnerEnvConfig(env = process.env) {
    const uid = (env.PLATFORM_OWNER_UID || '').trim();
    const email = (env.PLATFORM_OWNER_EMAIL || '').trim().toLowerCase();
    if (!uid || !email) {
        return null;
    }
    return { uid, email };
}
/**
 * Strict dual-factor Super Admin validation.
 * Access is granted ONLY when BOTH Firebase UID and verified email match
 * PLATFORM_OWNER_UID and PLATFORM_OWNER_EMAIL simultaneously.
 */
function isStrictPlatformOwnerMatch(auth, env = process.env) {
    const config = getPlatformOwnerEnvConfig(env);
    if (!config || !auth?.uid) {
        return false;
    }
    const emailVerified = auth.emailVerified === true || auth.token?.email_verified === true;
    if (!emailVerified) {
        return false;
    }
    const rawEmail = auth.email ?? auth.token?.email ?? '';
    const normalizedEmail = String(rawEmail).trim().toLowerCase();
    if (!normalizedEmail) {
        return false;
    }
    return auth.uid === config.uid && normalizedEmail === config.email;
}
/**
 * Strict Pharmacy Owner authorization gate.
 * Rejects unverified emails, inactive/removed memberships, legacy non-owner roles
 * (e.g., pharmacist, cashier, staff, pharmacy_admin), and ownerUid/ownerEmail mismatches.
 */
function assertPharmacyOwnerRecord(input) {
    if (!input.uid || !input.emailVerified) {
        throw new https_1.HttpsError('unauthenticated', 'Verified email is required.');
    }
    if (!input.membershipExists || input.membershipData?.status !== 'active') {
        throw new https_1.HttpsError('permission-denied', 'Access revoked: an active Pharmacy Owner membership is required.');
    }
    if (input.membershipData?.role !== 'owner') {
        throw new https_1.HttpsError('permission-denied', 'Access revoked: staff and legacy non-owner accounts are disabled. Only the Pharmacy Owner may operate Medical Zen.');
    }
    if (!input.pharmacyExists || !input.pharmacyData) {
        throw new https_1.HttpsError('not-found', 'Pharmacy not found.');
    }
    const pharmacy = input.pharmacyData;
    const pharmacyOwnerUid = typeof pharmacy.ownerUid === 'string' ? pharmacy.ownerUid.trim() : '';
    if (pharmacyOwnerUid && pharmacyOwnerUid !== input.uid) {
        throw new https_1.HttpsError('permission-denied', 'Access denied: authenticated user is not the registered owner of this pharmacy.');
    }
    const callerEmail = String(input.email || '').trim().toLowerCase();
    const pharmacyOwnerEmail = typeof pharmacy.ownerEmail === 'string'
        ? pharmacy.ownerEmail.trim().toLowerCase()
        : '';
    if (callerEmail && pharmacyOwnerEmail && callerEmail !== pharmacyOwnerEmail) {
        throw new https_1.HttpsError('permission-denied', 'Access denied: verified email does not match the registered pharmacy owner email.');
    }
    return {
        member: {
            role: 'owner',
            email: callerEmail ||
                (typeof input.membershipData.email === 'string'
                    ? input.membershipData.email.trim().toLowerCase()
                    : undefined),
            allowedBranchIds: null,
            defaultBranchId: typeof input.membershipData.defaultBranchId === 'string'
                ? input.membershipData.defaultBranchId
                : null,
        },
        pharmacy,
    };
}
