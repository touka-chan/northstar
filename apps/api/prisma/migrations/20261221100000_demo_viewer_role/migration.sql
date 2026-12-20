-- Read-only "Demo Viewer" role for the public portfolio demo.
-- Idempotent data migration: the seed does not run in production.
-- No user, password or hash is created here; the owner creates the demo
-- account through the Users admin screen.

INSERT INTO "Role" ("id", "companyId", "name", "description")
SELECT gen_random_uuid()::text, c."id", 'Demo Viewer',
       'Read-only access to business data for the public demo; no administration.'
FROM "Company" c
ON CONFLICT ("companyId", "name") DO NOTHING;

-- Only read-type permissions for business data. Deliberately excluded: every
-- create/update/approve/post/dispatch/receive/adjust/manage permission (they
-- mutate), user.manage (user and role administration), audit_log.read,
-- settings.read/manage, and employee.read (it returns account emails).
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
CROSS JOIN "Permission" p
WHERE r."name" = 'Demo Viewer'
  AND p."code" IN (
    'dashboard.read',
    'product.read',
    'supplier.read',
    'customer.read',
    'inventory.read',
    'stock_count.read',
    'transfer.read',
    'purchase_order.read',
    'goods_receipt.read',
    'quotation.read',
    'sales_order.read',
    'invoice.read',
    'payment.read',
    'report.read'
  )
ON CONFLICT DO NOTHING;
