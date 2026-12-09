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

test("company modules: payroll needs employees, unknown keys dropped, NULL means all on", () => {
  const { normaliseModules, isModuleEnabled } = require(src("utils/companyModules"));
  assert.deepEqual(normaliseModules(["payroll", "budgets", "nope"]), ["budgets"]);
  assert.deepEqual(normaliseModules(["employees", "payroll"]), ["employees", "payroll"]);
  assert.equal(isModuleEnabled({ enabled_modules: null }, "vendors"), true);
  assert.equal(isModuleEnabled({ enabled_modules: ["budgets"] }, "vendors"), false);
});

test("company settings: validates code, policy values and head-admin-only edits", async () => {
  const svc = require(src("services/companySettingsService"));
  assert.throws(() => svc.validateCode("A"), /3–20 characters/);
  assert.throws(() => svc.validateCode("AC--ME"), /single hyphens/);
  assert.doesNotThrow(() => svc.validateCode("ACME-4F2A1"));
  assert.throws(() => svc.cleanSettings({ working_days: [] }), /at least one working day/);
  assert.throws(() => svc.cleanSettings({ office_hours: { start: "18:00", end: "09:00" } }), /end after/);
  assert.deepEqual(svc.cleanSettings({ working_days: ["fri", "mon", "xyz"], leave_annual_days: 20 }), {
    working_days: ["mon", "fri"],
    leave_annual_days: 20,
  });

  const original = svc.findCompanyForWorkspace;
  // updateForWorkspace calls the module-level function, so stub through the cache path:
  const { supabaseAdmin } = require(src("config/supabase"));
  const realFrom = supabaseAdmin.from.bind(supabaseAdmin);
  supabaseAdmin.from = (table) => ({
    select() { return this; },
    eq() { return this; },
    is() { return this; },
    maybeSingle: async () =>
      table === "workspaces"
        ? { data: { company_id: "c1" }, error: null }
        : { data: { id: "c1", name: "Acme", owner_user_id: "owner" }, error: null },
  });
  try {
    await assert.rejects(svc.updateForWorkspace("ws1", "someone-else", { name: "X" }), (e) => e.statusCode === 403);
  } finally {
    supabaseAdmin.from = realFrom;
    svc.findCompanyForWorkspace = original;
  }
});

test("requireModule blocks a switched-off module and lets /me through", async () => {
  const svc = require(src("services/companySettingsService"));
  const original = svc.findCompanyForWorkspace;
  svc.findCompanyForWorkspace = async () => ({ enabled_modules: ["budgets"] });
  delete require.cache[require.resolve(src("middleware/requireModule"))];
  const { requireModule } = require(src("middleware/requireModule"));
  const run = (mw, req) => new Promise((resolve) => mw(req, {}, (err) => resolve(err || null)));
  try {
    const headers = { "x-workspace-id": "ws1" };
    assert.equal((await run(requireModule("payroll"), { method: "GET", path: "/summary", headers }))?.statusCode, 403);
    assert.equal(await run(requireModule("budgets"), { method: "GET", path: "/", headers }), null);
    assert.equal(await run(requireModule("employees", { except: ["/me"] }), { method: "GET", path: "/me", headers }), null);
    assert.equal(await run(requireModule("payroll"), { method: "GET", path: "/", headers: {} }), null);
  } finally {
    svc.findCompanyForWorkspace = original;
  }
});

test("super admin: /platform blocks non-super-admins, and company detail resolves modules", async () => {
  const { supabaseAdmin } = require(src("config/supabase"));
  const realFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const { requirePlatformAdmin } = require(src("middleware/requirePlatformAdmin"));
  const run = (req) => new Promise((resolve) => requirePlatformAdmin(req, {}, (err) => resolve(err || null)));
  const profileQuery = (flag) => ({
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => ({ data: { is_platform_admin: flag }, error: null }),
  });
  try {
    supabaseAdmin.from = () => profileQuery(false);
    assert.equal((await run({ user: { id: "u1" } }))?.statusCode, 403);
    const svc = require(src("services/platformAdminService"));
    assert.equal(await svc.isPlatformAdmin("u1"), false);

    supabaseAdmin.from = () => profileQuery(true);
    const req = { user: { id: "u2" } };
    assert.equal(await run(req), null);
    assert.equal(req.isPlatformAdmin, true);
    assert.equal(await svc.isPlatformAdmin("u2"), true);
  } finally {
    supabaseAdmin.from = realFrom;
  }

  const repo = require(src("repositories/platformAdminRepository"));
  const svc = require(src("services/platformAdminService"));
  const original = repo.getOrganizationById;
  try {
    repo.getOrganizationById = async () => ({ id: "c1", company_code: "ACME-1", enabled_modules: ["leave"] });
    const org = await svc.getOrganizationById("c1");
    assert.deepEqual(org.modules_on, ["leave"]);
    assert.equal(org.setup_complete, true);

    repo.getOrganizationById = async () => ({ id: "c2" }); // migration 027 not run
    const legacy = await svc.getOrganizationById("c2");
    assert.equal(legacy.setup_complete, false);
    assert.ok(legacy.modules_on.length > 1); // NULL/absent = everything on
  } finally {
    repo.getOrganizationById = original;
  }
});

test("requireModule can't be skipped by leaving out X-Workspace-Id", async () => {
  const svc = require(src("services/companySettingsService"));
  const original = svc.findCompanyForWorkspace;
  svc.findCompanyForWorkspace = async () => ({ enabled_modules: ["leave"] });
  delete require.cache[require.resolve(src("middleware/requireModule"))];
  const { requireModule, checkRequiredModules } = require(src("middleware/requireModule"));
  try {
    const req = { method: "GET", path: "/", headers: {} };
    await new Promise((resolve) => requireModule("budgets")(req, {}, resolve));
    assert.deepEqual(req.requiredModules, ["budgets"]);
    req.workspace = { id: "ws-fallback" }; // what resolveWorkspace falls back to
    assert.equal((await checkRequiredModules(req))?.statusCode, 403);

    const ok = { method: "GET", path: "/", headers: {}, workspace: { id: "ws" } };
    await new Promise((resolve) => requireModule("leave")(ok, {}, resolve));
    assert.equal(await checkRequiredModules(ok), null);
  } finally {
    svc.findCompanyForWorkspace = original;
  }
});

test("join: company code lookup never treats % or _ as wildcards", async () => {
  const svc = require(src("services/companySettingsService"));
  const { supabaseAdmin } = require(src("config/supabase"));
  const realFrom = supabaseAdmin.from.bind(supabaseAdmin);
  supabaseAdmin.from = () => {
    throw new Error("must not query for an invalid code");
  };
  try {
    for (const bad of ["%", "_", "A%", "AC_E", "", "a b"]) {
      assert.equal(await svc.findCompanyByCode(bad), null, `code ${JSON.stringify(bad)}`);
    }
  } finally {
    supabaseAdmin.from = realFrom;
  }
});

test("join: details rules and who fills them in", async () => {
  const join = require(src("services/joinService"));
  const settings = require(src("services/companySettingsService"));

  assert.throws(() => join.cleanDetails({ full_name: "Asha" }), (e) => e.statusCode === 422); // joinee must add phone
  assert.deepEqual(join.cleanDetails({ phone: " 98 ", full_name: "Asha" }), { full_name: "Asha", phone: "98" });
  assert.throws(() => join.cleanDetails({ full_name: "  " }, { hr: true }), (e) => e.statusCode === 422);
  assert.equal(join.cleanDetails({ designation: "Analyst" }, { hr: true }).designation, "Analyst");
  assert.equal(join.cleanDetails({ phone: "1", designation: "Analyst" }).designation, undefined); // joinee can't set it

  assert.equal(settings.cleanSettings({ joiner_details: "hr" }).joiner_details, "hr");
  assert.throws(() => settings.cleanSettings({ joiner_details: "boss" }), (e) => e.statusCode === 422);

  const original = settings.findCompanyForWorkspace;
  try {
    settings.findCompanyForWorkspace = async () => ({ settings: { joiner_details: "hr" } });
    assert.equal(await join.resolveDetailsBy("ws", undefined), "hr"); // company default
    assert.equal(await join.resolveDetailsBy("ws", "joiner"), "joiner"); // HR's pick wins
    settings.findCompanyForWorkspace = async () => ({ settings: {} });
    assert.equal(await join.resolveDetailsBy("ws", null), "joiner");
    await assert.rejects(join.resolveDetailsBy("ws", "anyone"), (e) => e.statusCode === 422);
  } finally {
    settings.findCompanyForWorkspace = original;
  }
});

test("creating another workspace is refused: one workspace per company", async () => {
  const { createWorkspace } = require(src("controllers/workspaceController"));
  const err = await new Promise((resolve) => {
    createWorkspace({ user: { id: "u1" }, body: { name: "Sandbox" } }, {}, resolve);
  });
  assert.equal(err.statusCode, 409);
  assert.match(err.message, /single workspace/);
});

test("vendor routes: /analytics and /subscriptions exist and come before /:id", () => {
  const router = require(src("routes/vendorRoutes"));
  const gets = router.stack.filter((l) => l.route && l.route.methods.get).map((l) => l.route.path);
  const byId = gets.indexOf("/:id");
  for (const named of ["/analytics", "/subscriptions"]) {
    assert.ok(gets.includes(named), `${named} is registered`);
    assert.ok(gets.indexOf(named) < byId, `${named} comes before /:id`);
  }
});

test("leave: nobody can approve or reject their own request", async () => {
  const svc = require(src("services/leaveRequestService"));
  const leaveRepo = require(src("repositories/leaveRequestRepository"));
  const employeeRepo = require(src("repositories/employeeRepository"));
  const realFind = leaveRepo.findByIdInWorkspace;
  const realEmployee = employeeRepo.findById;
  leaveRepo.findByIdInWorkspace = async () => ({ id: "lr1", status: "pending", employee_id: "e1" });
  employeeRepo.findById = async () => ({ id: "e1", user_id: "u1" });
  try {
    await assert.rejects(
      svc.approveLeaveRequest("lr1", "ws1", "u1", { asFinalApprover: true }),
      (e) => e.statusCode === 403 && /own leave/.test(e.message)
    );
    await assert.rejects(svc.rejectLeaveRequest("lr1", "ws1", "u1", "no"), (e) => e.statusCode === 403);
  } finally {
    leaveRepo.findByIdInWorkspace = realFind;
    employeeRepo.findById = realEmployee;
  }
});

test("salary access: admin and HR hold it by role, a dept lead needs a grant", async () => {
  const grants = require(src("services/membershipPermissionGrantService"));
  const memberships = require(src("repositories/membershipRepository"));
  const grantRepo = require(src("repositories/membershipPermissionGrantRepository"));
  const realRole = memberships.findActiveRoleKey;
  const realGrant = grantRepo.findActiveGrant;
  const roles = { m_admin: "admin", m_hr: "hr", m_lead: "dept_lead" };
  memberships.findActiveRoleKey = async (id) => roles[id] || null;
  grantRepo.findActiveGrant = async () => null;
  try {
    assert.equal(await grants.hasActiveGrant("m_admin", "salary.read_department"), true);
    assert.equal(await grants.hasActiveGrant("m_hr", "salary.read_department"), true);
    assert.equal(await grants.hasActiveGrant("m_lead", "salary.read_department"), false);
  } finally {
    memberships.findActiveRoleKey = realRole;
    grantRepo.findActiveGrant = realGrant;
  }
});

test("invitations: only an admin can invite someone as an admin", async () => {
  const svc = require(src("services/invitationService"));
  const roleRepo = require(src("repositories/roleRepository"));
  const memberships = require(src("repositories/membershipRepository"));
  const realRoles = roleRepo.listRoles;
  const realMembership = memberships.findActiveMembership;
  roleRepo.listRoles = async () => [{ id: "r_admin", key: "admin" }];
  memberships.findActiveMembership = async () => ({ roleKey: "hr" });
  try {
    await assert.rejects(
      svc.createInvitation({ workspaceId: "ws1", email: "a@b.co", roleId: "r_admin", invitedBy: "u_hr" }),
      (e) => e.statusCode === 403
    );
  } finally {
    roleRepo.listRoles = realRoles;
    memberships.findActiveMembership = realMembership;
  }
});

test("employee documents accept the HR letter types the Letters page saves", () => {
  const { VALID_DOCUMENT_TYPES } = require(src("services/employeeDocumentService"));
  for (const type of ["offer_letter", "appointment_letter", "salary_certificate", "employment_letter",
    "salary_revision_letter", "experience_letter", "relieving_letter"]) {
    assert.ok(VALID_DOCUMENT_TYPES.includes(type), type);
  }
});


test("join: a record HR made with the same email is linked, not duplicated", async () => {
  const join = require(src("services/joinService"));
  const employees = require(src("repositories/employeeRepository"));
  const real = { byUser: employees.findByUserIdInWorkspace, byEmail: employees.findByEmailInWorkspace, update: employees.update };
  const updates = [];
  employees.findByUserIdInWorkspace = async () => null;
  employees.findByEmailInWorkspace = async () => ({ id: "emp1", user_id: null });
  employees.update = async (id, payload) => { updates.push([id, payload]); return { id, ...payload }; };
  try {
    const linked = await join.ensureEmployeeForMember("ws1", { userId: "u1", email: "Arjun@Nimbus.test", fullName: "Arjun" });
    assert.equal(linked.id, "emp1");
    assert.deepEqual(updates, [["emp1", { user_id: "u1" }]]);
  } finally {
    Object.assign(employees, { findByUserIdInWorkspace: real.byUser, findByEmailInWorkspace: real.byEmail, update: real.update });
  }
});

test("join: with no department the record goes to General, and the head admin is the Founder", async () => {
  const join = require(src("services/joinService"));
  const employees = require(src("repositories/employeeRepository"));
  const departments = require(src("repositories/departmentRepository"));
  const employeeService = require(src("services/employeeService"));
  const settings = require(src("services/companySettingsService"));
  const real = {
    byUser: employees.findByUserIdInWorkspace, byEmail: employees.findByEmailInWorkspace,
    list: departments.listByWorkspace, create: employeeService.createEmployee, company: settings.findCompanyForWorkspace,
  };
  const created = [];
  employees.findByUserIdInWorkspace = async () => null;
  employees.findByEmailInWorkspace = async () => null;
  departments.listByWorkspace = async () => [
    { id: "d_cs", name: "Customer Success", is_active: true },
    { id: "d_gen", name: "General", is_active: true },
  ];
  employeeService.createEmployee = async (ws, payload) => { created.push(payload); return payload; };
  settings.findCompanyForWorkspace = async () => ({ owner_user_id: "owner" });
  try {
    await join.ensureEmployeeForMember("ws1", { userId: "owner-user", email: "o@x.co", fullName: "Olu" });
    await join.ensureEmployeeForMember("ws1", { userId: "owner", email: "p@x.co", fullName: "Priya" });
    assert.equal(created[0].departmentId, "d_gen");
    assert.equal(created[0].designation, "Member");
    assert.equal(created[1].designation, "Founder");
  } finally {
    Object.assign(employees, { findByUserIdInWorkspace: real.byUser, findByEmailInWorkspace: real.byEmail });
    departments.listByWorkspace = real.list;
    employeeService.createEmployee = real.create;
    settings.findCompanyForWorkspace = real.company;
  }
});

test("employee email lookup treats % and _ literally", async () => {
  const employees = require(src("repositories/employeeRepository"));
  const { supabaseAdmin } = require(src("config/supabase"));
  const realFrom = supabaseAdmin.from.bind(supabaseAdmin);
  let pattern = null;
  supabaseAdmin.from = () => ({
    select() { return this; },
    eq() { return this; },
    ilike(_col, value) { pattern = value; return this; },
    maybeSingle: async () => ({ data: null, error: null }),
  });
  try {
    await employees.findByEmailInWorkspace("ws1", "a_b%c@x.co");
    assert.equal(pattern, String.raw`a\_b\%c@x.co`);
  } finally {
    supabaseAdmin.from = realFrom;
  }
});
