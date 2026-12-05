/**
 * Make (or remove) a FinFlow super admin
 * ------------------------------------------------------------------
 *   npm run super-admin -- grant  someone@yourcompany.com
 *   npm run super-admin -- revoke someone@yourcompany.com
 *   npm run super-admin -- list
 *
 * A super admin (profiles.is_platform_admin, migration 016) can open
 * /platform and see every company registered on this FinFlow instance.
 * There is deliberately no way to become one from inside the app: only
 * someone with the server's Supabase service key can run this.
 *
 * The account must already exist: sign it up normally first (it does
 * not need to belong to any company). Nothing secret is printed.
 */

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { supabaseAdmin } = require("../src/config/supabase");
const { findAuthUserIdByEmail } = require("../src/utils/authUsers");

async function list() {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("email, full_name")
    .eq("is_platform_admin", true)
    .order("email");
  if (error) throw error;
  if (!data.length) {
    console.log("No super admins yet.");
    return;
  }
  console.log(`Super admins (${data.length}):`);
  data.forEach((p) => console.log(`  - ${p.email}${p.full_name ? ` (${p.full_name})` : ""}`));
}

async function setFlag(email, value) {
  const normalised = String(email || "").trim().toLowerCase();
  if (!normalised.includes("@")) throw new Error("Give the account's email address.");

  const userId = await findAuthUserIdByEmail(normalised);
  if (!userId) throw new Error(`No account found for ${normalised}. Sign it up first, then run this again.`);

  const { data: existing, error: readError } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();
  if (readError) throw readError;

  const { error } = existing
    ? await supabaseAdmin.from("profiles").update({ is_platform_admin: value }).eq("id", userId)
    : await supabaseAdmin.from("profiles").insert({
        id: userId,
        email: normalised,
        full_name: normalised.split("@")[0],
        is_platform_admin: value,
      });
  if (error) throw error;

  console.log(
    value
      ? `${normalised} is now a super admin. Log in with it and open /platform.`
      : `${normalised} is no longer a super admin.`
  );
}

async function main() {
  const [command, email] = process.argv.slice(2);
  if (command === "grant") return setFlag(email, true);
  if (command === "revoke") return setFlag(email, false);
  if (command === "list") return list();
  console.log("Usage: npm run super-admin -- grant|revoke <email>   |   npm run super-admin -- list");
  process.exitCode = 1;
  return undefined;
}

main().catch((err) => {
  console.error(`Failed: ${err.message}`);
  process.exitCode = 1;
});
