"use client";

import Link from "next/link";
import { useSession } from "@/components/session-provider";
import { IconPlus } from "@/components/ui/icons";

/** Dashboard shortcut, shown only when the role may create purchase orders. */
export function NewPurchaseOrderLink() {
  const { can } = useSession();
  if (!can("purchase_order.create")) return null;
  return (
    <Link href="/purchase-orders/new" className="btn-primary">
      New Purchase Order
      <IconPlus className="size-3.5" />
    </Link>
  );
}
