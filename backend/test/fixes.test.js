const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

process.env.SUPABASE_URL ||= "http://localhost:54321";
process.env.SUPABASE_ANON_KEY ||= "test-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY ||= "test-service";

const src = (p) => path.join(__dirname, "..", "src", p);

test("role helpers recognise the seeded lowercase role keys", () => {
  const { isAdminRole, isFinanceRole, isDeptLeadRole, isHRRole } = require(src("utils/dashboardRoleMap"));
  assert.equal(isAdminRole("admin"), true);
  assert.equal(isFinanceRole("finance_ops"), true);
  assert.equal(isDeptLeadRole("dept_lead"), true);
  assert.equal(isDeptLeadRole("DEPARTMENT_LEAD"), true);
  assert.equal(isAdminRole("employee"), false);
  assert.equal(isFinanceRole("admin"), false);
  assert.equal(isHRRole("dept_lead"), false);
});

test("fetchAllRows pages until a short page and returns every row", async () => {
  const { fetchAllRows } = require(src("utils/fetchAllRows"));
  const total = 2500;
  const ranges = [];
  const rows = await fetchAllRows(() => ({
    range(from, to) {
      ranges.push([from, to]);
      const data = [];
      for (let i = from; i <= Math.min(to, total - 1); i += 1) data.push({ id: i });
      return Promise.resolve({ data, error: null });
    },
  }));
  assert.equal(rows.length, total);
  assert.deepEqual(ranges, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test("fetchAllRows surfaces query errors", async () => {
  const { fetchAllRows } = require(src("utils/fetchAllRows"));
  await assert.rejects(
    fetchAllRows(() => ({ range: () => Promise.resolve({ data: null, error: new Error("boom") }) })),
    /boom/
  );
});

test("eventBus.drain waits for tracked chains and the publishes they start", async () => {
  const bus = require(src("services/eventBusService"));
  let handled = 0;
  bus.subscribe("test.event", async () => {
    await new Promise((r) => setTimeout(r, 20));
    handled += 1;
  });
  bus.track(new Promise((r) => setTimeout(r, 10)).then(() => bus.publish("test.event")));
  bus.publish("test.event");
  await bus.drain();
  assert.equal(handled, 2);
  assert.equal(bus.pending.size, 0);
});

test("authorize() fails closed when the user has no membership", async () => {
  const { authorize } = require(src("middleware/authorize"));
  const run = (mw, req) =>
    new Promise((resolve) => {
      mw(req, {}, (err) => resolve(err || null));
    });

  const blocked = await run(authorize("transactions.read"), { user: { id: "u1" } });
  assert.equal(blocked?.statusCode, 403);

  const logOnly = await run(authorize("analytics.view", { enforce: false }), { user: { id: "u1" } });
  assert.equal(logOnly, null);
});

test("protect() verifies ES256 tokens locally with the project's JWKS", async () => {
  const crypto = require("node:crypto");
  const jwt = require("jsonwebtoken");
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const kid = "test-kid";
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "ES256" };

  const realFetch = global.fetch;
  let jwksCalls = 0;
  global.fetch = async (url) => {
    assert.match(String(url), /\/auth\/v1\/\.well-known\/jwks\.json$/);
    jwksCalls += 1;
    return { ok: true, json: async () => ({ keys: [jwk] }) };
  };

  try {
    const { protect } = require(src("middleware/authMiddleware"));
    const run = (token) =>
      new Promise((resolve) => {
        const req = { headers: { authorization: `Bearer ${token}` } };
        protect(req, {}, (err) => resolve({ err, req }));
      });

    const good = jwt.sign({ sub: "user-123", email: "a@b.test" }, privateKey, { algorithm: "ES256", keyid: kid, expiresIn: 60 });
    const ok = await run(good);
    assert.equal(ok.err, undefined);
    assert.equal(ok.req.user.id, "user-123");

    await run(good); // second call uses the cached key
    assert.equal(jwksCalls, 1);

    const bad = await run("not.a.jwt");
    assert.equal(bad.err?.statusCode, 401);
  } finally {
    global.fetch = realFetch;
  }
});

test("forgot-password answers identically whether or not the account exists or email fails", async () => {
  const passwordResetService = require(src("services/passwordResetService"));
  const bus = require(src("services/eventBusService"));
  const { forgotPassword } = require(src("controllers/authController"));
  const original = passwordResetService.requestPasswordReset;

  const call = () =>
    new Promise((resolve) => {
      const res = {
        statusCode: 0,
        status(code) { this.statusCode = code; return this; },
        json(body) { resolve({ status: this.statusCode, body }); return this; },
      };
      forgotPassword({ body: { email: "someone@example.test" } }, res, (err) => resolve({ err }));
    });

  const realError = console.error;
  console.error = () => {};
  try {
    passwordResetService.requestPasswordReset = async () => ({ sent: true });
    const known = await call();
    passwordResetService.requestPasswordReset = async () => ({ sent: false });
    const unknown = await call();
    passwordResetService.requestPasswordReset = async () => { throw new Error("Email provider is not configured"); };
    const failing = await call();
    await bus.drain();

    assert.equal(known.status, 200);
    assert.deepEqual(unknown, known);
    assert.deepEqual(failing, known);
    assert.equal(known.body.data?.emailSent, undefined);
  } finally {
    passwordResetService.requestPasswordReset = original;
    console.error = realError;
  }
});
