import { KpiCard } from "@/components/dashboard/kpi-card";
import { SalesMtdChart } from "@/components/dashboard/sales-mtd-chart";
import { TopProducts } from "@/components/dashboard/top-products";
import { RecentPOs } from "@/components/dashboard/recent-pos";
import { PendingApprovals } from "@/components/dashboard/pending-approvals";
import { DateRangeChip } from "@/components/dashboard/date-range-chip";
import { Greeting } from "@/components/dashboard/greeting";
import { NewPurchaseOrderLink } from "@/components/dashboard/new-purchase-order-link";
import { WelcomePanel } from "@/components/dashboard/welcome-panel";
import { kpis } from "@/lib/data";

export default function OverviewPage() {
  return (
    <main id="main" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Greeting />
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            Sample data · the figures below are illustrative, not live
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <DateRangeChip />
          <NewPurchaseOrderLink />
        </div>
      </div>

      <WelcomePanel />

      <section aria-label="Key figures" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.id} kpi={kpi} />
        ))}
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <SalesMtdChart className="xl:col-span-2" />
        <TopProducts />
      </section>

      <section className="grid min-w-0 gap-4 2xl:grid-cols-3">
        <RecentPOs className="min-w-0 2xl:col-span-2" />
        <PendingApprovals className="min-w-0" />
      </section>

      <p className="mt-2 text-center text-[11px] font-medium text-ink-4">
        Northstar ERP · Sample company data · Asia/Manila (UTC+8)
      </p>
    </main>
  );
}
