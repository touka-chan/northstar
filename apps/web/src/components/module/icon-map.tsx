import {
  IconArrowsLeftRight,
  IconBox,
  IconBuilding,
  IconCart,
  IconChartBars,
  IconCheck,
  IconClipboardCheck,
  IconFileText,
  IconGear,
  IconIdCard,
  IconLogOut,
  IconReceipt,
  IconShieldCheck,
  IconTag,
  IconTruck,
  IconUsers,
  IconWallet,
  IconWarehouse,
} from "@/components/ui/icons";

const MAP = {
  arrows: IconArrowsLeftRight,
  box: IconBox,
  building: IconBuilding,
  cart: IconCart,
  chart: IconChartBars,
  check: IconCheck,
  "clipboard-check": IconClipboardCheck,
  "file-text": IconFileText,
  gear: IconGear,
  "id-card": IconIdCard,
  "log-out": IconLogOut,
  receipt: IconReceipt,
  shield: IconShieldCheck,
  tag: IconTag,
  truck: IconTruck,
  users: IconUsers,
  wallet: IconWallet,
  warehouse: IconWarehouse,
} as const;

export function ModuleIcon({ name, className }: { name: string; className?: string }) {
  const Icon = MAP[name as keyof typeof MAP] ?? IconBox;
  return <Icon className={className} />;
}
