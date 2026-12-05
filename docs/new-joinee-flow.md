# New joinee flow

How a person joins a company that already uses FinFlow.

## Two ways in

| | Email invite | Company code |
|---|---|---|
| Started by | HR / admin (Team page → Invite) | The new joinee (`/join`) |
| Role chosen by | HR, when inviting | HR, when approving |
| Gets in | Straight away, on accepting | After HR approves the request |
| Who fills their details | HR picks, per invite | HR picks, when approving |

The company's default for "who fills in new joinee details" is set by the head admin
in **Company → Work policy**. HR can change it for each person.

## Flow

```
                 New person
                     |
        +------------+-------------+
        |                          |
   Has an invite link        Has the company code
        |                          |
   /invite?token=...          /join  -> enter code -> sees company name
        |                          |
   Sign in, or create an      Sign in, or create an account
   account (email is fixed)        |
        |                     Join request = pending
   Joins at once with              |
   the invited role           HR: Team page -> Join requests
        |                          |-- Reject -> person is told
        |                          |-- Approve -> picks role, department,
        |                          |              and who fills details
        +------------+-------------+
                     |
          Member of the company (employee record created)
                     |
        +------------+-------------+
        |                          |
  Details: joinee            Details: HR
        |                          |
  "Complete your details"    Team page shows "Details pending";
  page before the dashboard  HR fills them in from there
        |                          |
        +------------+-------------+
                     |
                 Dashboard
```

If email confirmation is on, the invite or company code is remembered in the browser
(localStorage) and finished automatically on first login.

A signed-in person who belongs to no company sees a **welcome** page with two choices:
**Create a company** (head admin path) or **Join your company** (this flow).

## Details collected

| Who | Fields |
|---|---|
| Joinee, at signup | Full name, email, password |
| Joinee or HR, after joining | Phone, address, emergency contact name and phone |
| HR only | Designation, department (plus everything on the Employees page) |

## To do

API: `/api/join` (`backend/src/routes/joinRoutes.js`). Pages: `/join`, `/welcome`,
"Complete your details" (shown by `CompanyGate`), Team page panels.

- [x] Migration 029: `join_requests` table; `details_by` on invitations;
      `details_by` and `details_completed_at` on memberships
- [x] API `/api/join`: look up a code, request to join, see or cancel my request,
      list / approve / reject requests (HR, `team.invite`), save details (self or HR),
      "what do I still need to do" status
- [x] Rate-limit code lookups and requests
- [x] Invites: HR picks who fills details; accepting creates the employee record
- [x] Fix: invite page "create account" went to company signup; now creates the account
      for the invited email and joins
- [x] Fix: pending invite was lost after email confirmation (sessionStorage → localStorage)
- [x] Fix: new members got their email prefix as their name; use the name they typed
- [x] `/join` page: code → account → waiting for approval
- [x] Welcome page for signed-in people with no company: create or join
- [x] "Complete your details" page for joinees who fill their own details
- [x] Team page: join requests with approve / reject; "Details pending" with a form for HR
- [x] Company → Work policy: default for who fills in joinee details
- [x] Links: login and company signup pages point joinees to `/join`
- [x] Tests, lint, build
- [ ] Run migration 029 in Supabase
- [ ] Live check: a test joinee asks to join by code, HR approves, details step
