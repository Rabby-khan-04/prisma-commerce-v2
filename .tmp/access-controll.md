# Access Control Field Manual

Scope: one e-commerce store with a storefront and an admin panel. Accounts are SUPERADMIN, ADMIN, USER and CUSTOMER. There is no multi-tenancy.
Stack: TypeScript, Express-style middleware, Prisma and PostgreSQL. The same ideas work in Next.js route handlers.

How to use it: read a chapter, do its task, then move on. Chapters 1 to 20 teach one piece each. Part G assembles them into the final system, which is a simplified version of the opencode design.

---

# Part A: Foundations

## 1. The only question

> Can this account do this action on this data, right now?

Every access control system, however large, only answers that question. Each chapter below makes one part of the answer more precise.

| Word            | Question                      | Failure code |
| --------------- | ----------------------------- | ------------ |
| Authentication  | Who are you?                  | 401          |
| Authorization   | What may you do?              | 403          |
| Hidden resource | Does this even exist for you? | 404          |

- 401: no valid login.
- 403: logged in, but this action is not allowed.
- 404 instead of 403: use it when even revealing that the record exists would leak information. For example, a customer asking for someone else's order gets 404.

Default deny: if nothing explicitly allows it, it is denied. A missing rule must never mean access.

Task: write one sentence each, in your own words, for 401, 403 and 404, with an e-commerce example.

---

## 2. The four account types

| Type       | Who                | Power                                                                                    |
| ---------- | ------------------ | ---------------------------------------------------------------------------------------- |
| SUPERADMIN | Owner or founder   | Bypasses permission checks. Manages admins, presets and sensitive switches.              |
| ADMIN      | Senior staff       | Normal staff permissions. May also manage USER accounts, if granted access.users.manage. |
| USER       | Ordinary staff     | Only the permissions they were given. Can never manage access.                           |
| CUSTOMER   | Storefront shopper | No permissions at all. Only ownership checks on their own data.                          |

Give each type a rank: CUSTOMER 0 < USER 1 < ADMIN 2 < SUPERADMIN 3. Rank is used later to answer "may A manage B?". The rule is that you can only manage someone ranked strictly below you.

The account type is the coarse outer gate. Permissions are the fine inner gate.

Task: list 3 things a USER must never be able to do, and say which account type could do each.

---

## 3. Authentication in 60 seconds

Access control assumes authentication already happened. The only thing you need from it is a trustworthy userId.

Rules:

- The token (JWT or session id) carries only the user id. Never put permissions or roles in it. A token can't be revoked, so stale permissions would stay valid until it expires.
- On every request, load the user row by id and check isActive and isBlocked. This costs one primary-key lookup and makes demotion and blocking instant.
- Use short-lived access tokens and a refresh token. Delete refresh tokens when the password changes or the account is blocked.
- Customers and staff share the User table here, so every admin route must also check accountType. A valid login does not mean staff.

```ts
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const payload = verifyAccessToken(readBearer(req));
    const user = await db.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        accountType: true,
        isActive: true,
        isBlocked: true,
        accessVersion: true,
      },
    });
    if (!user || !user.isActive || user.isBlocked)
      throw new UnauthenticatedError();
    req.user = user;
    next();
  } catch {
    next(new UnauthenticatedError());
  }
}

export function requireStaff(req: Request, _res: Response, next: NextFunction) {
  if (req.user.accountType === "CUSTOMER") return next(new ForbiddenError());
  next();
}
```

Task: explain why putting role: "admin" inside the JWT is a security problem.

---

# Part B: Core RBAC

## 4. Permissions

A permission is a text key for one action, written resource.action:

```
order.view   order.cancel   product.edit   supplier.delete
```

Rules:

1. Define permissions in code, in one catalog file. The database only mirrors it.
2. Split by risk, not by CRUD. order.cancel, order.refund and order.export are separate keys, because they have different blast radii.
3. Always include view, and make every other action depend on it.
4. Use constants or typed keys, never loose strings. A typo like "suppliers.delete" silently denies everyone, as you found.
5. Exports are their own permission. Exports are the classic data leak.

Task: write 12 permissions for order, product and customer. Mark which ones are risky.

---

## 5. Roles: named bundles

A role is a named list of permissions, like a keyring:

```
Order Manager = order.view, order.updateStatus, order.cancel
```

You assign the role instead of ticking 40 boxes per person. In a basic design, role-to-permission is a live link:

```prisma
model Role {
  id          String       @id @default(cuid())
  name        String       @unique
  permissions Permission[]
  users       User[]
}
```

If you edit the role, every user holding it changes immediately.

> This is the main difference from the final design. In Part G, the equivalent of a role is a preset, which is copied onto the user instead of linked. Chapter 14 explains why.

Task: write 3 roles for the store: Order Manager, Stock Manager and Accountant. Give each 4 to 6 permissions.

---

## 6. Assignment and the union rule

A user can hold several roles. Their power is the union of all of them:

```ts
export async function permissionsOf(userId: string) {
  const roles = await db.role.findMany({
    where: { users: { some: { id: userId } } },
    select: { permissions: { select: { action: true } } },
  });
  return new Set(roles.flatMap((r) => r.permissions.map((p) => p.action)));
}
```

Use a Set for fast has() checks. Unions only add power. Denials via roles are hard to reason about, so avoid them.

Task: convert User.roleId into a many-to-many roles Role[] and update your check function to use the union.

---

## 7. The guard: PEP and PDP

Two jobs, kept separate:

- PDP (decision): a pure function, can(access, key) returns boolean. It is easy to unit test.
- PEP (enforcement): the middleware that calls the PDP and blocks the request.

```ts
export const can = (access: Access, key: string) =>
  access.isSuperadmin || access.permissions.has(key);

export const requirePermission =
  (key: PermissionKey) =>
  async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const access = await getAccess(req.user);
      if (!can(access, key)) throw new ForbiddenError();
      req.access = access;
      next();
    } catch (e) {
      next(e);
    }
  };
```

A route is always the same chain:

```ts
router.delete(
  "/admin/suppliers/:id",
  authenticate,
  requireStaff,
  requirePermission("supplier.delete"),
  handler,
);
```

Rules:

- Every admin route has this chain. One unprotected route is the hole.
- The server decides. Hiding a button in the UI is cosmetic.
- try/catch with next(e) is required in Express 4, which doesn't catch async errors.

Task: write authorize(key) from memory on a blank file. Then predict the status code for no token, a CUSTOMER token, a USER without the key, and a USER with the key.

---

## 8. Superadmin bypass

SUPERADMIN passes every can() check. Implement the bypass in one place only, inside can(). Do not scatter if (type === "SUPERADMIN") through the code. If the bypass lives in many places, you will forget it in one.

Protect the last superadmin:

- It cannot be deleted, blocked or demoted if it is the only one.
- Only a superadmin can create or demote another superadmin.

Task: write assertNotLastSuperadmin(userId) using a count query.

---

## 9. Customers: ownership checks

Customers have no permissions. Their one rule is: you may touch only your own rows. Put the owner in the query itself:

```ts
router.get("/orders/:id", authenticate, requireCustomer, async (req, res) => {
  const order = await db.order.findFirst({
    where: { id: req.params.id, customerId: req.user.id },
  });
  if (!order) return res.sendStatus(404);
  res.json(order);
});
```

Rules:

- The owner id comes from the token, never from the request body or query.
- Not found and not yours look identical (404). This prevents IDOR, where someone changes /orders/123 to /orders/124.
- Apply it to addresses, cart, wishlist, reviews and profile.

Task: write the "update my address" route. Make sure a customer cannot edit another customer's address, and cannot change the address's profileId.

---

# Part C: Data control

## 10. Scope: which data

A permission says what. Scope says which rows. The same order.view can mean "all orders" for one person and "only Packing and Shipped orders" for another.

> Scope is not a yes/no check. It is a filter inside the database query.

Two kinds of scope in this design:

A. Status scope: the staff member sees only orders in certain statuses.
B. Ownership scope: without order.viewAll, staff see only orders assigned to them or unassigned.

```ts
export function orderWhere(access: Access): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = {};
  if (access.orderStatuses) where.status = { in: access.orderStatuses };
  if (!can(access, "order.viewAll")) {
    where.OR = [{ assignedToId: access.userId }, { assignedToId: null }];
  }
  return where;
}
```

Use it everywhere:

```ts
const list = await db.order.findMany({
  where: { ...orderWhere(access), ...filtersFromQuery },
});
const one = await db.order.findFirst({ where: { id, ...orderWhere(access) } });
```

Restricted versus empty: store an explicit orderScopeRestricted flag. null means unrestricted. [] with restricted = true means the person sees nothing. If "empty list" meant "everything", an accident like a cleared list would silently grant full access.

Traps:

- Scoping the list but not the detail route, so people guess ids.
- Forgetting counts, aggregates, dashboards, exports, search and websockets.
- Allowing a status change from a status the person can't see.

Task: write orderWhere for a "Packing & Dispatch" user (statuses CONFIRMED, PACKING, PACKED, SHIPPED, no viewAll). List every route in a store where you must apply it.

---

## 11. Field-level and exports

Some data should be hidden even when the row is visible, like cost price or customer phone numbers.

```ts
export function productDto(p: Product, access: Access) {
  const { costPrice, ...safe } = p;
  return can(access, "product.viewCost") ? p : safe;
}
```

Rules:

- Strip fields on the server in one serializer per resource, not in each route.
- Exports, PDFs, CSVs, background jobs and webhooks use the same scope function and serializer as the API.
- Every export needs its own permission and an audit entry.

Task: add a viewCost check to your product list route. Confirm the field is absent from the JSON for a user without it.

---

# Part D: Delegated administration

This is the part that made the opencode answer overwhelming. It only matters when admins manage other people's access.

## 12. Dependencies

order.cancel is useless without order.view. Record this in the catalog as dependsOn.

When saving, reject or auto-add missing dependencies. The check function itself never needs dependency logic, because saved permission sets are always consistent.

```ts
export function closeDependencies(keys: string[]) {
  const out = new Set(keys);
  const queue = [...keys];
  while (queue.length) {
    const key = queue.pop()!;
    for (const dep of catalog[key]?.dependsOn ?? []) {
      if (!out.has(dep)) {
        out.add(dep);
        queue.push(dep);
      }
    }
  }
  return out;
}
```

The UI uses the same data to show "Needs View Orders" and to disable boxes.

Task: write findRevokeBlockers(current, keyToRemove), which returns the held keys that depend on the key being removed. This stops the removal of order.view while order.cancel is still held.

---

## 13. Sensitive flags and minRole

Two flags on each catalog entry:

- sensitive: dangerous actions (refund, payroll, export, block customer). Shown with a badge in the UI, and always audited.
- minRole: the lowest account type that may ever hold this key. For example, access.users.manage and settings.edit need ADMIN. Nothing marked SUPERADMIN can be granted to anyone else.

This is how "Founder-only permissions are locked" works. It is data in the catalog, not special cases in code.

Task: mark which of your 12 permissions from Chapter 4 should be sensitive, and which, if any, need minRole: "ADMIN".

---

## 14. Presets and snapshots

Live roles (Chapter 5) have one problem. Editing the role changes every holder at once, so a small edit can silently grant something dangerous to 30 people.

Preset with snapshot: a preset is a template. Applying it copies its permissions and scope onto the person. Editing the preset later changes nobody until you apply it again.

```
Role (live link):      user --> role --> permissions     change role = everyone changes
Preset (snapshot):     preset ==copy==> user's own rows   change preset = nobody changes
```

Consequences:

- The guard reads only the user's own rows. It never looks at the preset.
- Applying replaces the person's rows. Hand-made changes on top are wiped, which is why the dialog warns "including anything changed by hand".
- Remember the preset the user was last stamped with (appliedPresetId) for display and re-apply.

Task: explain in 3 sentences why a snapshot is safer than a live link, and when a live link is better.

---

## 15. Overrides and provenance

An override is a single permission added to or removed from one person after a preset was applied. It is the same table, with source = OVERRIDE.

Provenance is remembering where a row came from: PRESET or OVERRIDE, who granted it (grantedById) and when (updatedAt). It answers "why can Nimo cancel orders?" and "who gave him that?".

Task: write revokeOne(actor, targetId, key). It must refuse if another held key depends on key, bump the version and write an audit row.

---

## 16. One rule that makes it all simple

> Presets, defaults and overrides are three ways of writing rows. The guard only ever reads one table: UserPermission.

```
write paths:   apply preset -+
               grant one    -+--> UserPermission(userId, permissionKey) --> guard reads
               revoke one   -+
```

This is why the opencode member payload has a snapshot and a provenance. The runtime check is always "does this user have a row for this key?".

Task: draw the diagram above on paper without looking.

---

# Part E: Production concerns

## 17. Versions, caching and concurrency

Add accessVersion Int to User. Bump it whenever the person's access changes: preset applied, permission granted or revoked, account type changed, or scope changed.

Cache: key the in-memory (or Redis) cache by userId:accessVersion. When access changes, the version changes, so the old entry is never read again. authenticate already loads the user row on every request, so it always sees the current version.

Optimistic concurrency: two admins editing the same person must not silently overwrite each other. The client sends the version it read. The update succeeds only if the version still matches:

```ts
const res = await tx.user.updateMany({
  where: { id: targetId, accessVersion: expectedVersion },
  data: { accessVersion: { increment: 1 } },
});
if (res.count === 0) throw new ConflictError();
```

A conflict returns 409, and the UI reloads and asks the admin to retry.

Task: write a test with two concurrent updates using the same expectedVersion. Expect one 200 and one 409.

---

## 18. Audit log

Delegated administration without an audit log means nobody can answer "who gave this person refund rights?".

Log, in the same database transaction as the change:

- Who (actorId), whom (targetId), what (action), before, after, and when.
- Preset apply, grant, revoke, account type change and scope change.
- Optionally denied attempts on access-management endpoints.

If the change rolls back, the log row rolls back too, so the log never lies.

Task: write snapshotOf(tx, userId), which returns a person's keys, scope flag and statuses. Use it for before and after.

---

## 19. The frontend

The UI is for convenience. The server enforces.

- Expose one endpoint, GET /admin/me/access, that returns the account type and held keys.
- Gate navigation and buttons with the same keys. Use them only to hide things.
- Compute the module level (No access, View only, Full, Custom) from the keys, like the opencode cards.

```tsx
export function useCan() {
  const { data } = useAccess();
  return (key: PermissionKey) =>
    !!data && (data.isSuperadmin || data.permissions.includes(key));
}

export function Can({
  permission,
  children,
}: {
  permission: PermissionKey;
  children: React.ReactNode;
}) {
  const can = useCan();
  return can(permission) ? <>{children}</> : null;
}
```

```ts
export function moduleLevel(moduleKeys: string[], held: Set<string>) {
  const count = moduleKeys.filter((k) => held.has(k)).length;
  if (count === 0) return "none";
  if (count === moduleKeys.length) return "full";
  const views = moduleKeys.filter((k) => k.endsWith(".view"));
  return count === views.length && views.every((k) => held.has(k))
    ? "view"
    : "custom";
}
```

Task: build a sidebar that shows a module only when the user holds at least one of its keys.

---

## 20. Testing

Tests are how you prove the guard works.

| Test                                                   | Expected               |
| ------------------------------------------------------ | ---------------------- |
| Customer token on an admin route                       | 403                    |
| No token                                               | 401                    |
| Staff without key                                      | 403                    |
| Staff with key                                         | 200                    |
| Staff scoped to Packing fetching a Delivered order     | 404                    |
| Staff without viewAll listing orders                   | only own or unassigned |
| Customer fetching another customer's order             | 404                    |
| USER granted settings.edit (minRole ADMIN)             | rejected               |
| ADMIN granting a key they don't hold                   | 403                    |
| ADMIN applying a preset with a wider scope than theirs | 403                    |
| ADMIN editing another ADMIN, or editing themselves     | 403                    |
| Granting order.cancel without order.view               | 400                    |
| Two edits with the same version                        | one 409                |
| Demoting the last superadmin                           | rejected               |
| Blocked or inactive user with a valid token            | 401                    |

Task: write the first five as automated tests before building the final system.

---

# Part G: The final system

This is the opencode design without tenancy, simplified for one store. Everything uses the same eight pieces:

```
catalog -> presets -> UserPermission rows -> access loader -> guards -> scoped queries
                                  ^
                   grant validation + transaction + audit
```

## G1. File layout

```
src/access/
  errors.ts
  catalog.ts      permissions and metadata, source of truth
  presets.ts      named templates
  sync.ts         mirror catalog into the database
  access.ts       getAccess, can, rank
  scope.ts        orderWhere, isScopeSubset
  guards.ts       authenticate, requireStaff, requireCustomer, requirePermission
  grant.ts        validateGrant, applyPreset, grantOne, revokeOne
```

## G2. Schema

```prisma
enum AccountType {
  SUPERADMIN
  ADMIN
  USER
  CUSTOMER
}

enum PermissionSource {
  PRESET
  OVERRIDE
}

enum ScopeKind {
  ORDER_STATUS
}

enum AuditAction {
  PRESET_APPLY
  GRANT
  REVOKE
  ACCOUNT_TYPE_CHANGE
}

enum OrderStatus {
  PENDING
  CONFIRMED
  PACKING
  PACKED
  SHIPPED
  DELIVERED
  CANCELLED
}

model User {
  id                   String      @id @default(cuid())
  email                String      @unique
  passwordHash         String
  name                 String
  accountType          AccountType @default(CUSTOMER)
  isActive             Boolean     @default(true)
  isBlocked            Boolean     @default(false)
  accessVersion        Int         @default(0)
  orderScopeRestricted Boolean     @default(false)
  appliedPresetId      String?
  createdAt            DateTime    @default(now())
  updatedAt            DateTime    @updatedAt

  appliedPreset      Preset?          @relation(fields: [appliedPresetId], references: [id], onDelete: SetNull)
  permissions        UserPermission[] @relation("PermissionOwner")
  grantedPermissions UserPermission[] @relation("PermissionGrantor")
  scopes             UserScope[]
  orders             Order[]          @relation("CustomerOrders")
  assignedOrders     Order[]          @relation("AssignedOrders")
  auditsAsActor      AccessAudit[]    @relation("AuditActor")
  auditsAsTarget     AccessAudit[]    @relation("AuditTarget")

  @@index([accountType, isActive])
}

model Permission {
  key         String      @id
  groupKey    String
  label       String
  minRole     AccountType @default(USER)
  sensitive   Boolean     @default(false)
  dependsOn   String[]
  userPermissions   UserPermission[]
  presetPermissions PresetPermission[]
}

model Preset {
  id                   String  @id @default(cuid())
  key                  String  @unique
  name                 String
  description          String?
  orderScopeRestricted Boolean @default(false)
  version              Int     @default(0)

  permissions PresetPermission[]
  scopes      PresetScope[]
  users       User[]
}

model PresetPermission {
  presetId      String
  permissionKey String
  preset        Preset     @relation(fields: [presetId], references: [id], onDelete: Cascade)
  permission    Permission @relation(fields: [permissionKey], references: [key], onDelete: Cascade)

  @@id([presetId, permissionKey])
}

model PresetScope {
  presetId String
  kind     ScopeKind
  value    String
  preset   Preset    @relation(fields: [presetId], references: [id], onDelete: Cascade)

  @@id([presetId, kind, value])
}

model UserPermission {
  userId        String
  permissionKey String
  source        PermissionSource
  grantedById   String?
  updatedAt     DateTime         @updatedAt

  user       User       @relation("PermissionOwner", fields: [userId], references: [id], onDelete: Cascade)
  grantedBy  User?      @relation("PermissionGrantor", fields: [grantedById], references: [id], onDelete: SetNull)
  permission Permission @relation(fields: [permissionKey], references: [key], onDelete: Cascade)

  @@id([userId, permissionKey])
  @@index([userId])
}

model UserScope {
  userId String
  kind   ScopeKind
  value  String
  user   User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([userId, kind, value])
}

model AccessAudit {
  id        String      @id @default(cuid())
  actorId   String
  targetId  String?
  action    AuditAction
  before    Json?
  after     Json?
  createdAt DateTime    @default(now())

  actor  User  @relation("AuditActor", fields: [actorId], references: [id])
  target User? @relation("AuditTarget", fields: [targetId], references: [id])

  @@index([targetId, createdAt])
}

model Order {
  id           String      @id @default(cuid())
  customerId   String
  assignedToId String?
  status       OrderStatus @default(PENDING)
  totalAmount  Float
  createdAt    DateTime    @default(now())

  customer   User  @relation("CustomerOrders", fields: [customerId], references: [id])
  assignedTo User? @relation("AssignedOrders", fields: [assignedToId], references: [id])

  @@index([customerId])
  @@index([status, assignedToId])
}
```

Notes:

- Keep your existing models (Product, Variant, and so on). Only the access models above are new, and Order is shown for the scope example.
- A row in UserPermission means "allowed". Revoking deletes the row. Default deny is automatic.
- Staff start with zero rows. An admin applies a preset to give them access.

## G3. Errors

```ts
export class UnauthenticatedError extends Error {
  status = 401;
}
export class ForbiddenError extends Error {
  status = 403;
}
export class BadRequestError extends Error {
  status = 400;
}
export class ConflictError extends Error {
  status = 409;
}
```

One Express error handler turns err.status into the response.

## G4. Catalog

```ts
import type { AccountType } from "@prisma/client";

type PermissionMeta = {
  group: string;
  label: string;
  dependsOn?: readonly string[];
  sensitive?: boolean;
  minRole?: AccountType;
};

export const CATALOG = {
  "dashboard.view": { group: "Main", label: "View dashboard" },

  "product.view": { group: "Catalog", label: "View products" },
  "product.create": {
    group: "Catalog",
    label: "Create products",
    dependsOn: ["product.view"],
  },
  "product.edit": {
    group: "Catalog",
    label: "Edit products",
    dependsOn: ["product.view"],
  },
  "product.delete": {
    group: "Catalog",
    label: "Delete products",
    dependsOn: ["product.view"],
    sensitive: true,
  },
  "product.viewCost": {
    group: "Catalog",
    label: "See cost price",
    dependsOn: ["product.view"],
    sensitive: true,
  },
  "product.export": {
    group: "Catalog",
    label: "Export products",
    dependsOn: ["product.view"],
    sensitive: true,
  },

  "order.view": { group: "Operations", label: "View orders" },
  "order.viewAll": {
    group: "Operations",
    label: "See everyone's orders",
    dependsOn: ["order.view"],
  },
  "order.updateStatus": {
    group: "Operations",
    label: "Change order status",
    dependsOn: ["order.view"],
  },
  "order.assign": {
    group: "Operations",
    label: "Assign orders",
    dependsOn: ["order.view", "order.viewAll"],
  },
  "order.cancel": {
    group: "Operations",
    label: "Cancel orders",
    dependsOn: ["order.view"],
    sensitive: true,
  },
  "order.refund": {
    group: "Operations",
    label: "Refund orders",
    dependsOn: ["order.view"],
    sensitive: true,
  },
  "order.export": {
    group: "Operations",
    label: "Export orders",
    dependsOn: ["order.view"],
    sensitive: true,
  },

  "inventory.view": { group: "Operations", label: "View inventory" },
  "inventory.adjust": {
    group: "Operations",
    label: "Adjust stock",
    dependsOn: ["inventory.view"],
    sensitive: true,
  },
  "inventory.transfer": {
    group: "Operations",
    label: "Transfer stock",
    dependsOn: ["inventory.view"],
  },

  "supplier.view": { group: "Operations", label: "View suppliers" },
  "supplier.create": {
    group: "Operations",
    label: "Create suppliers",
    dependsOn: ["supplier.view"],
  },
  "supplier.edit": {
    group: "Operations",
    label: "Edit suppliers",
    dependsOn: ["supplier.view"],
  },
  "supplier.delete": {
    group: "Operations",
    label: "Delete suppliers",
    dependsOn: ["supplier.view"],
    sensitive: true,
  },

  "purchase.view": { group: "Operations", label: "View purchases" },
  "purchase.create": {
    group: "Operations",
    label: "Create purchases",
    dependsOn: ["purchase.view"],
  },
  "purchase.approve": {
    group: "Operations",
    label: "Approve purchases",
    dependsOn: ["purchase.view"],
    sensitive: true,
  },

  "customer.view": { group: "Growth", label: "View customers" },
  "customer.edit": {
    group: "Growth",
    label: "Edit customers",
    dependsOn: ["customer.view"],
  },
  "customer.block": {
    group: "Growth",
    label: "Block customers",
    dependsOn: ["customer.view"],
    sensitive: true,
  },
  "customer.export": {
    group: "Growth",
    label: "Export customers",
    dependsOn: ["customer.view"],
    sensitive: true,
  },

  "coupon.view": { group: "Growth", label: "View coupons" },
  "coupon.manage": {
    group: "Growth",
    label: "Manage coupons",
    dependsOn: ["coupon.view"],
  },

  "expense.view": { group: "Business", label: "View expenses" },
  "expense.create": {
    group: "Business",
    label: "Record expenses",
    dependsOn: ["expense.view"],
  },
  "report.view": {
    group: "Business",
    label: "View financial reports",
    sensitive: true,
  },
  "hrm.employee.view": { group: "Business", label: "View employees" },
  "hrm.payroll.view": {
    group: "Business",
    label: "View payroll",
    dependsOn: ["hrm.employee.view"],
    sensitive: true,
  },

  "access.users.view": {
    group: "System",
    label: "View staff access",
    minRole: "ADMIN",
  },
  "access.users.manage": {
    group: "System",
    label: "Manage staff access",
    dependsOn: ["access.users.view"],
    sensitive: true,
    minRole: "ADMIN",
  },
  "settings.view": { group: "System", label: "View settings" },
  "settings.edit": {
    group: "System",
    label: "Edit settings",
    dependsOn: ["settings.view"],
    sensitive: true,
    minRole: "ADMIN",
  },
} as const satisfies Record<string, PermissionMeta>;

export type PermissionKey = keyof typeof CATALOG;
export const catalog: Record<string, PermissionMeta> = CATALOG;
```

Sync it into the database on deploy:

```ts
export async function syncCatalog() {
  for (const [key, meta] of Object.entries(catalog)) {
    const data = {
      groupKey: meta.group,
      label: meta.label,
      minRole: meta.minRole ?? "USER",
      sensitive: meta.sensitive ?? false,
      dependsOn: [...(meta.dependsOn ?? [])],
    };
    await db.permission.upsert({
      where: { key },
      create: { key, ...data },
      update: data,
    });
  }
  await db.permission.deleteMany({
    where: { key: { notIn: Object.keys(catalog) } },
  });
}
```

## G5. Presets

```ts
export const PRESETS = [
  {
    key: "packing-dispatch",
    name: "Packing & Dispatch",
    keys: ["order.view", "order.updateStatus", "inventory.view"],
    orderStatuses: ["CONFIRMED", "PACKING", "PACKED", "SHIPPED"],
  },
  {
    key: "order-manager",
    name: "Order Manager",
    keys: [
      "order.view",
      "order.viewAll",
      "order.updateStatus",
      "order.assign",
      "order.cancel",
      "customer.view",
    ],
    orderStatuses: null,
  },
] as const;
```

Write the remaining presets yourself: View Only, Stock & Purchase, Accountant, Marketing, Customer Support and HR. Seed them with a script similar to syncCatalog.

## G6. Access loader and can

```ts
export const RANK: Record<AccountType, number> = {
  CUSTOMER: 0,
  USER: 1,
  ADMIN: 2,
  SUPERADMIN: 3,
};

export type Access = {
  userId: string;
  accountType: AccountType;
  isSuperadmin: boolean;
  permissions: ReadonlySet<string>;
  orderStatuses: OrderStatus[] | null;
};

const cache = new Map<string, Access>();

export async function getAccess(u: {
  id: string;
  accountType: AccountType;
  accessVersion: number;
}): Promise<Access> {
  const cacheKey = `${u.id}:${u.accessVersion}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;

  const row = await db.user.findUniqueOrThrow({
    where: { id: u.id },
    select: {
      orderScopeRestricted: true,
      permissions: { select: { permissionKey: true } },
      scopes: { where: { kind: "ORDER_STATUS" }, select: { value: true } },
    },
  });

  const access: Access = {
    userId: u.id,
    accountType: u.accountType,
    isSuperadmin: u.accountType === "SUPERADMIN",
    permissions: new Set(row.permissions.map((p) => p.permissionKey)),
    orderStatuses: row.orderScopeRestricted
      ? row.scopes.map((s) => s.value as OrderStatus)
      : null,
  };
  cache.set(cacheKey, access);
  return access;
}

export const can = (access: Access, key: string) =>
  access.isSuperadmin || access.permissions.has(key);
```

Replace the plain Map with an LRU cache or Redis with a TTL in production. Old versions are never read again, so they only waste memory.

## G7. Scope helpers

```ts
export function orderWhere(access: Access): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = {};
  if (access.orderStatuses) where.status = { in: access.orderStatuses };
  if (!can(access, "order.viewAll")) {
    where.OR = [{ assignedToId: access.userId }, { assignedToId: null }];
  }
  return where;
}

export function isScopeSubset(
  actor: OrderStatus[] | null,
  target: OrderStatus[] | null,
) {
  if (actor === null) return true;
  if (target === null) return false;
  return target.every((s) => actor.includes(s));
}
```

## G8. Grant validation: the anti-escalation brain

```ts
type GrantInput = {
  actor: Access;
  target: { id: string; accountType: AccountType };
  keys: string[];
  alreadyHeld?: ReadonlySet<string>;
  orderStatuses: OrderStatus[] | null;
};

export function validateGrant({
  actor,
  target,
  keys,
  alreadyHeld = new Set(),
  orderStatuses,
}: GrantInput) {
  if (actor.userId === target.id)
    throw new ForbiddenError("cannot change own access");
  if (RANK[actor.accountType] <= RANK[target.accountType])
    throw new ForbiddenError("target rank too high");
  if (!can(actor, "access.users.manage"))
    throw new ForbiddenError("no access management right");

  const incoming = new Set(keys);
  const finalSet = new Set([...alreadyHeld, ...incoming]);

  for (const key of incoming) {
    const meta = catalog[key];
    if (!meta) throw new BadRequestError(`unknown permission ${key}`);
    if (RANK[target.accountType] < RANK[meta.minRole ?? "USER"])
      throw new ForbiddenError(`${key} not allowed for this account type`);
    if (!can(actor, key)) throw new ForbiddenError(`you do not hold ${key}`);
    for (const dep of meta.dependsOn ?? []) {
      if (!finalSet.has(dep)) throw new BadRequestError(`${key} needs ${dep}`);
    }
  }

  if (!isScopeSubset(actor.orderStatuses, orderStatuses))
    throw new ForbiddenError("scope wider than your own");
}
```

The seven rules, in order:

1. No editing yourself.
2. Only people ranked below you.
3. You must hold access.users.manage.
4. Every key exists.
5. The target's account type is allowed to hold it (minRole).
6. You hold it yourself (anti-escalation).
7. Dependencies are present, and the scope is not wider than yours.

## G9. Writing access: apply a preset and grant one key

```ts
async function snapshotOf(tx: Prisma.TransactionClient, userId: string) {
  const u = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      orderScopeRestricted: true,
      permissions: { select: { permissionKey: true } },
      scopes: { select: { value: true } },
    },
  });
  return {
    keys: u.permissions.map((p) => p.permissionKey),
    restricted: u.orderScopeRestricted,
    statuses: u.scopes.map((s) => s.value),
  };
}

export async function applyPreset(
  actor: Access,
  targetId: string,
  presetKey: string,
  expectedVersion: number,
) {
  const [target, preset] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: targetId },
      select: { id: true, accountType: true },
    }),
    db.preset.findUniqueOrThrow({
      where: { key: presetKey },
      include: { permissions: true, scopes: true },
    }),
  ]);

  const keys = preset.permissions.map((p) => p.permissionKey);
  const statuses = preset.orderScopeRestricted
    ? preset.scopes.map((s) => s.value as OrderStatus)
    : null;
  validateGrant({ actor, target, keys, orderStatuses: statuses });

  await db.$transaction(async (tx) => {
    const before = await snapshotOf(tx, targetId);

    const bumped = await tx.user.updateMany({
      where: { id: targetId, accessVersion: expectedVersion },
      data: {
        accessVersion: { increment: 1 },
        appliedPresetId: preset.id,
        orderScopeRestricted: preset.orderScopeRestricted,
      },
    });
    if (bumped.count === 0) throw new ConflictError();

    await tx.userPermission.deleteMany({ where: { userId: targetId } });
    await tx.userPermission.createMany({
      data: keys.map((permissionKey) => ({
        userId: targetId,
        permissionKey,
        source: "PRESET" as const,
        grantedById: actor.userId,
      })),
    });

    await tx.userScope.deleteMany({ where: { userId: targetId } });
    if (statuses) {
      await tx.userScope.createMany({
        data: statuses.map((value) => ({
          userId: targetId,
          kind: "ORDER_STATUS" as const,
          value,
        })),
      });
    }

    await tx.accessAudit.create({
      data: {
        actorId: actor.userId,
        targetId,
        action: "PRESET_APPLY",
        before,
        after: { preset: presetKey, keys, statuses },
      },
    });
  });
}

export async function grantOne(
  actor: Access,
  targetId: string,
  key: string,
  expectedVersion: number,
) {
  const target = await db.user.findUniqueOrThrow({
    where: { id: targetId },
    select: {
      id: true,
      accountType: true,
      orderScopeRestricted: true,
      permissions: { select: { permissionKey: true } },
    },
  });
  const held = new Set(target.permissions.map((p) => p.permissionKey));
  validateGrant({
    actor,
    target,
    keys: [key],
    alreadyHeld: held,
    orderStatuses: actor.orderStatuses,
  });

  await db.$transaction(async (tx) => {
    const bumped = await tx.user.updateMany({
      where: { id: targetId, accessVersion: expectedVersion },
      data: { accessVersion: { increment: 1 } },
    });
    if (bumped.count === 0) throw new ConflictError();

    await tx.userPermission.upsert({
      where: { userId_permissionKey: { userId: targetId, permissionKey: key } },
      create: {
        userId: targetId,
        permissionKey: key,
        source: "OVERRIDE",
        grantedById: actor.userId,
      },
      update: { source: "OVERRIDE", grantedById: actor.userId },
    });

    await tx.accessAudit.create({
      data: {
        actorId: actor.userId,
        targetId,
        action: "GRANT",
        after: { key },
      },
    });
  });
}
```

Write revokeOne yourself (Chapter 15's task).

## G10. Routes

```ts
router.get("/admin/me/access", authenticate, requireStaff, async (req, res) => {
  const a = await getAccess(req.user);
  res.json({
    accountType: a.accountType,
    isSuperadmin: a.isSuperadmin,
    permissions: a.isSuperadmin ? Object.keys(CATALOG) : [...a.permissions],
    orderStatuses: a.orderStatuses,
  });
});

router.get(
  "/admin/orders",
  authenticate,
  requireStaff,
  requirePermission("order.view"),
  async (req, res) => {
    const orders = await db.order.findMany({
      where: orderWhere(req.access),
      orderBy: { createdAt: "desc" },
    });
    res.json(orders);
  },
);

router.patch(
  "/admin/orders/:id/status",
  authenticate,
  requireStaff,
  requirePermission("order.updateStatus"),
  async (req, res) => {
    const order = await db.order.findFirst({
      where: { id: req.params.id, ...orderWhere(req.access) },
    });
    if (!order) return res.sendStatus(404);
    const updated = await db.order.update({
      where: { id: order.id },
      data: { status: req.body.status },
    });
    res.json(updated);
  },
);

router.post(
  "/admin/staff/:id/preset",
  authenticate,
  requireStaff,
  requirePermission("access.users.manage"),
  async (req, res, next) => {
    try {
      await applyPreset(
        req.access,
        req.params.id,
        req.body.presetKey,
        req.body.version,
      );
      res.sendStatus(204);
    } catch (e) {
      next(e);
    }
  },
);

router.get("/orders/:id", authenticate, requireCustomer, async (req, res) => {
  const order = await db.order.findFirst({
    where: { id: req.params.id, customerId: req.user.id },
  });
  if (!order) return res.sendStatus(404);
  res.json(order);
});
```

## G11. Build order

Build in this order and run the tests from Chapter 20 after each step:

1. Schema, migration and syncCatalog.
2. authenticate, requireStaff, requireCustomer, the error classes and the error handler.
3. getAccess, can and requirePermission. Protect one admin route.
4. Seed two presets and one superadmin. Create staff by script and stamp the preset by hand through the database.
5. orderWhere on the list and detail routes.
6. Customer ownership routes.
7. validateGrant, then applyPreset, then grantOne and revokeOne.
8. Audit inside every transaction.
9. /admin/me/access, <Can> and the sidebar.
10. Concurrency test, last-superadmin guard and the full test table.

## G12. Final acceptance checklist

You have mastered it when all of these are true:

- Every admin route has authenticate, requireStaff and requirePermission.
- Every list, detail, export and count query uses orderWhere or its equivalent.
- A customer cannot read, edit or even confirm the existence of another customer's data.
- An ADMIN cannot grant what they don't hold, cannot touch another ADMIN or themselves, and cannot apply a wider scope.
- Editing a preset changes nobody until it is applied.
- Every access change has an audit row, and a failed change leaves none.
- Two simultaneous edits give one success and one 409.
- Removing a permission from a user takes effect on the next request.

---

# Part H: The 3 AM card

The question: can this account do this action on this data?

Five layers: permission (door) -> bundle (role or preset) -> assignment (who holds it) -> scope (which rows) -> guards (server checks).

Every admin request:

```
authenticate -> requireStaff -> requirePermission(key) -> scoped query -> serialize fields -> (audit if sensitive)
```

Every customer request:

```
authenticate -> requireCustomer -> query with customerId = token user
```

Every access change:

```
rank below mine -> I hold access.users.manage -> key exists -> minRole allows -> I hold the key
-> dependencies present -> scope not wider than mine -> transaction { check version, replace rows, bump version, audit }
```

One table rule: presets, defaults and overrides only write UserPermission. The guard only reads UserPermission.

Seven laws:

1. Default deny.
2. The server decides. The UI is cosmetic.
3. Check keys, never role names.
4. Scope goes in the query, on detail routes too.
5. Never grant what you don't hold.
6. Tokens carry only the user id.
7. Log every change, in the same transaction.

Mistakes that cause real breaches:

- Protecting the page but not the API.
- Checking type === "ADMIN" instead of a permission key.
- Scoping the list but not the detail, export or count.
- Trusting ids, store ids or roles sent by the client.
- Putting permissions in a JWT with no revocation.
- Letting "empty scope" mean "everything".
- Letting an admin edit someone of equal or higher rank, or edit themselves.
- Typo'd permission strings instead of typed keys.

---

Suggested pace: one chapter per day, do its task, and send the answers to Claude for review, starting with Chapter 1.
