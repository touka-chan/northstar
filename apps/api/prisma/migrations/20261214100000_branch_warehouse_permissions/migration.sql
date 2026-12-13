-- Branch and warehouse management permissions. Idempotent data migration:
-- the seed does not run in production, so the rows are inserted only when
-- they are missing, and the grants only for the three admin roles.

INSERT INTO "Permission" ("id", "code")
VALUES ('perm_branch_manage', 'branch.manage')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "Permission" ("id", "code")
VALUES ('perm_warehouse_manage', 'warehouse.manage')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
CROSS JOIN "Permission" p
WHERE p."code" IN ('branch.manage', 'warehouse.manage')
  AND r."name" IN ('Super Admin', 'Company Owner', 'Company Admin')
ON CONFLICT DO NOTHING;
