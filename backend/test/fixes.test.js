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

// Runs an asyncHandler-wrapped controller and resolves with the JSON body
// or the error passed to next().
function runController(handler, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; },
    };
    handler(req, res, (err) => resolve({ err }));
  });
}

test("leave requests: employees only see their own, leads their department, admins all", async () => {
  const leaveRequestService = require(src("services/leaveRequestService"));
  const employeeRepository = require(src("repositories/employeeRepository"));
  const { getLeaveRequests, getLeaveRequestById, cancelLeaveRequest, createLeaveRequest } =
    require(src("controllers/leaveRequestController"));

  const originals = {
    list: leaveRequestService.listLeaveRequests,
    get: leaveRequestService.getLeaveRequest,
    cancel: leaveRequestService.cancelLeaveRequest,
    byUser: employeeRepository.findByUserIdInWorkspace,
  };
  let lastQuery = null;
  leaveRequestService.listLeaveRequests = async (_ws, q) => { lastQuery = q; return []; };
  leaveRequestService.getLeaveRequest = async (id) => ({ id, employee_id: "emp-other", employee: { department_id: "dept-sales" } });
  leaveRequestService.cancelLeaveRequest = async () => ({ status: "cancelled" });
  employeeRepository.findByUserIdInWorkspace = async (userId) => ({ id: `emp-${userId}` });

  const req = (roleKey, extra = {}) => ({
    workspace: { id: "ws" },
    user: { id: "me" },
    membership: { roleKey, departmentId: extra.departmentId || null },
    params: { id: "lr-1" },
    query: extra.query || {},
    body: extra.body || {},
  });

  try {
    // Employee asking for everything (or someone else's) gets only their own.
    await runController(getLeaveRequests, req("employee", { query: { employee_id: "emp-other" } }));
    assert.equal(lastQuery.employee_id, "emp-me");

    // Dept lead is pinned to their department.
    await runController(getLeaveRequests, req("dept_lead", { departmentId: "dept-eng", query: { department_id: "dept-sales" } }));
    assert.equal(lastQuery.department_id, "dept-eng");

    // Admin and Finance Ops are not narrowed.
    await runController(getLeaveRequests, req("admin", { query: {} }));
    assert.equal(lastQuery.employee_id, undefined);
    await runController(getLeaveRequests, req("finance_ops", { query: {} }));
    assert.equal(lastQuery.department_id, undefined);

    // Someone else's request: hidden from an employee and from another department's lead.
    assert.equal((await runController(getLeaveRequestById, req("employee"))).err?.statusCode, 404);
    assert.equal((await runController(getLeaveRequestById, req("dept_lead", { departmentId: "dept-eng" }))).err?.statusCode, 404);
    assert.equal((await runController(getLeaveRequestById, req("dept_lead", { departmentId: "dept-sales" }))).status, 200);

    // Employees cannot cancel or file requests for other people.
    assert.equal((await runController(cancelLeaveRequest, req("employee"))).err?.statusCode, 403);
    const filed = await runController(createLeaveRequest, req("employee", { body: { employee_id: "emp-other" } }));
    assert.equal(filed.err?.statusCode, 403);
  } finally {
    leaveRequestService.listLeaveRequests = originals.list;
    leaveRequestService.getLeaveRequest = originals.get;
    leaveRequestService.cancelLeaveRequest = originals.cancel;
    employeeRepository.findByUserIdInWorkspace = originals.byUser;
  }
});

test("employees list is scoped to the lead's department (lowercase dept_lead key)", async () => {
  const employeeService = require(src("services/employeeService"));
  const { getEmployees } = require(src("controllers/employeeController"));
  const original = employeeService.getEmployeesForWorkspace;
  let filters = null;
  employeeService.getEmployeesForWorkspace = async (_ws, f) => { filters = f; return { items: [], total: 0 }; };
  try {
    const base = { workspace: { id: "ws" }, user: { id: "me" }, query: { department_id: "dept-sales" } };
    await runController(getEmployees, { ...base, membership: { roleKey: "dept_lead", departmentId: "dept-eng" } });
    assert.equal(filters.departmentId, "dept-eng");

    const unassigned = await runController(getEmployees, { ...base, membership: { roleKey: "dept_lead", departmentId: null } });
    assert.equal(unassigned.err?.statusCode, 403);

    await runController(getEmployees, { ...base, membership: { roleKey: "admin" } });
    assert.equal(filters.departmentId, "dept-sales");
  } finally {
    employeeService.getEmployeesForWorkspace = original;
  }
});
