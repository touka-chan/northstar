// Runs with Node's built-in test runner and TypeScript type stripping:
//   node --test src/lib/org.node-test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeOrgCode,
  validateBranchForm,
  validateWarehouseForm,
  hasOrgErrors,
} from "./org.ts";

test("accepts codes the API DTO accepts and normalizes them uppercase", () => {
  assert.equal(normalizeOrgCode("  tst-b1 "), "TST-B1");
  assert.deepEqual(validateBranchForm({ code: "CEB", name: "Cebu", address: "" }), {});
  assert.deepEqual(validateBranchForm({ code: "ab", name: "AB Branch", address: "x".repeat(300) }), {});
});

test("rejects codes outside the API pattern (2-10 letters, digits or hyphens)", () => {
  for (const code of ["", "A", "TOOLONGCODE1", "bad code!", "MNL_1", "ÜBEL"]) {
    const errors = validateBranchForm({ code, name: "Cebu", address: "" });
    assert.match(errors.code ?? "", /2-10 letters, digits or hyphens/, `should reject ${JSON.stringify(code)}`);
  }
});

test("mirrors the API name and address length rules", () => {
  assert.match(validateBranchForm({ code: "CEB", name: "A", address: "" }).name ?? "", /at least 2/);
  assert.match(validateBranchForm({ code: "CEB", name: "   ", address: "" }).name ?? "", /at least 2/);
  assert.match(validateBranchForm({ code: "CEB", name: "x".repeat(121), address: "" }).name ?? "", /at most 120/);
  assert.match(validateBranchForm({ code: "CEB", name: "Cebu", address: "x".repeat(301) }).address ?? "", /at most 300/);
});

test("requires a branch for warehouses and mirrors the inactive-branch guard", () => {
  const base = { code: "CEB-MAIN", name: "Cebu Main Warehouse", address: "", status: "Active" };
  assert.match(validateWarehouseForm({ ...base, branchId: "" }).branchId ?? "", /Branch is required/);
  assert.deepEqual(validateWarehouseForm({ ...base, branchId: "b1", branchStatus: "Active" }), {});
  assert.match(
    validateWarehouseForm({ ...base, branchId: "b1", branchStatus: "Inactive" }).branchId ?? "",
    /inactive/
  );
  // An inactive warehouse under an inactive branch is allowed by the API.
  assert.deepEqual(
    validateWarehouseForm({ ...base, branchId: "b1", branchStatus: "Inactive", status: "Inactive" }),
    {}
  );
  assert.match(validateWarehouseForm({ ...base, branchId: "b1", status: "Active-ish" }).status ?? "", /Status is required/);
});

test("hasOrgErrors reports any field error", () => {
  assert.equal(hasOrgErrors({}), false);
  assert.equal(hasOrgErrors({ name: "Name must be at least 2 characters." }), true);
});
