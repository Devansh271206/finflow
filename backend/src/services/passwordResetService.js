/**
 * Password Reset Service
 * ------------------------------------------------------------------
 * Forgot / reset password flow (PRD Section 30.3).
 *
 *   requestPasswordReset() — generate a single-use reset token, store
 *                            only its SHA-256 hash, email the link via
 *                            emailService. Never reveals whether the
 *                            email belongs to an account (enumeration
 *                            protection): unknown emails get the same
 *                            generic success response.
 *   resetPassword()        — validate token hash + expiry + single-use,
 *                            update the Supabase Auth password, burn the
 *                            token.
 *
 * Tokens expire 1 hour after issue. Outstanding tokens are invalidated
 * when a new one is requested, so only the most recent link works.
 *
 * The controller runs requestPasswordReset() in the background and
 * always answers the same way, so responses never reveal whether an
 * email has an account (no success/error or timing difference).
 */

const ApiError = require("../utils/ApiError");
const { generateToken, hashToken } = require("../utils/tokens");
const emailService = require("./emailService");
const passwordResetRepository = require("../repositories/passwordResetRepository");
const { supabaseAdmin } = require("../config/supabase");
const { findAuthUserIdByEmail } = require("../utils/authUsers");

const RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Start the reset flow: create a single-use token and email the link.
 * Always resolves successfully from the caller's perspective (even for
 * unknown emails) to avoid leaking which addresses have accounts.
 *
 * @returns {Promise<{emailSent: boolean, sent: boolean}>}
 */
async function requestPasswordReset({ email, frontendUrl }) {
  const normalisedEmail = String(email || "").trim().toLowerCase();
  if (!normalisedEmail) throw new ApiError(400, "email is required");

  const userId = await findAuthUserIdByEmail(normalisedEmail);
  if (!userId) {
    // Do not reveal that this email has no account — same response shape.
    return { emailSent: false, sent: false };
  }

  // Only the newest link may work — burn anything outstanding first.
  await passwordResetRepository.invalidateOutstandingForUser(userId);

  const rawToken = generateToken();
  await passwordResetRepository.create({
    user_id: userId,
    email: normalisedEmail,
    token_hash: hashToken(rawToken),
    expires_at: new Date(Date.now() + RESET_TTL_MS).toISOString(),
  });

  // Only the token goes in the link: the email is not needed by the reset
  // page and would otherwise end up in logs and browser history.
  const resetUrl = `${frontendUrl}/reset-password?token=${rawToken}`;

  const result = await emailService.sendPasswordReset({
    to: normalisedEmail,
    resetUrl,
  });

  return { emailSent: result.emailSent, sent: true };
}

/**
 * Complete the reset: validate the token, update the password, burn the
 * token. The token is single-use and expires 1 hour after issue.
 */
async function resetPassword({ token, newPassword }) {
  if (!token || token.length < 32) {
    throw new ApiError(400, "Invalid or missing reset token.");
  }

  // Claim the token first (atomically), so a link works exactly once even
  // if two requests race. Already used, expired and unknown tokens all
  // get the same message.
  const record = await passwordResetRepository.claimByTokenHash(hashToken(token));
  if (!record) {
    throw new ApiError(400, "This reset link is invalid, expired or already used. Please request a new one.");
  }

  const { error } = await supabaseAdmin.auth.admin.updateUserById(record.user_id, {
    password: newPassword,
  });
  if (error) {
    // e.g. the password fails the project's password policy: give the
    // link back so the user can try another password.
    await passwordResetRepository.releaseClaim(record.id);
    throw new ApiError(error.status || 400, error.message);
  }

  return { userId: record.user_id, email: record.email };
}

module.exports = {
  requestPasswordReset,
  resetPassword,
};
