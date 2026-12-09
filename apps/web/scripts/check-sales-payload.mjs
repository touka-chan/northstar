/**
 * Posts the exact payload that the sales order create form builds
 * (salesApi.createOrder) to a running API and prints the real status code.
 *
 * Usage: node scripts/check-sales-payload.mjs
 *        API_URL=http://localhost:3001/api node scripts/check-sales-payload.mjs
 */
const API = process.env.API_URL ?? "http://localhost:3001/api";

async function call(method, path, body, token) {
  const response = await fetch(API + path, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

const login = await call("POST", "/auth/login", { email: "paolo.lim@northstar.ph", password: "Northstar123!" });
if (login.status !== 201) {
  console.error("login failed:", login.status, login.json);
  process.exit(1);
}
const token = login.json.accessToken;

const branches = await call("GET", "/branches", undefined, token);
const customers = await call("GET", "/customers", undefined, token);
const products = await call("GET", "/products", undefined, token);

const warehouseId = branches.json[0].warehouses[0].id;
const customerId = customers.json[0].id;
const product = products.json.items[0];

// Exactly what sales-order-form.tsx sends through salesApi.createOrder.
const payload = {
  customerId,
  warehouseId,
  lines: [
    {
      productId: product.id,
      quantity: 2,
      unitPrice: Number(product.sellingPrice),
    },
  ],
};

const created = await call("POST", "/sales-orders", payload, token);
console.log("payload:", JSON.stringify(payload));
console.log("status:", created.status);
console.log("number:", created.json?.number ?? created.json?.message ?? created.json);

if (created.status === 201 && created.json?.id) {
  // Keep the demo database tidy: cancel the draft created by this check.
  const cancelled = await call("POST", `/sales-orders/${created.json.id}/cancel`, {}, token);
  console.log("cleanup cancel:", cancelled.status);
}

process.exit(created.status === 201 ? 0 : 1);
