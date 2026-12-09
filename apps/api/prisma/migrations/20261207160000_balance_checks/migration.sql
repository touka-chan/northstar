-- Hard balance invariants (BR-026).
-- reserved <= onHand stays a service-layer policy, not a database constraint.

ALTER TABLE "InventoryBalance"
  ADD CONSTRAINT "inventory_balance_on_hand_nonnegative" CHECK ("onHand" >= 0);

ALTER TABLE "InventoryBalance"
  ADD CONSTRAINT "inventory_balance_reserved_nonnegative" CHECK ("reserved" >= 0);

ALTER TABLE "InventoryBalance"
  ADD CONSTRAINT "inventory_balance_in_transit_nonnegative" CHECK ("inTransit" >= 0);
