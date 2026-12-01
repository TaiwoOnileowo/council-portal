import Link from "next/link";
import { auth } from "@/auth";
import PageHeader from "@/components/ui/PageHeader";
import { getAdminOverview } from "@/lib/admin-queries";
import { formatRangeLabel, getGreeting, rangeFromParams } from "@/lib/date";
import { formatAmount } from "@/lib/format";
import AdminRangePicker from "@/modules/admin/components/AdminRangePicker";
import StatCards from "@/modules/admin/components/StatCards";
import UpcomingTrips from "@/modules/admin/components/UpcomingTrips";
import VendorTable from "@/modules/admin/components/VendorTable";
import IncomingBookings from "@/modules/transport/components/IncomingBookings";

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const range = rangeFromParams(await searchParams);
  const [session, o] = await Promise.all([auth(), getAdminOverview(range)]);

  const stats = [
    {
      label: "Bookings",
      value: o.bookings.toLocaleString("en-NG"),
      sub: `${formatAmount(o.gross)} in fares`,
    },
    {
      label: "Commission earned",
      value: formatAmount(o.commission),
      sub: `vendor fees, ${formatRangeLabel(range)}`,
    },
    {
      label: "New students",
      value: o.newStudents.toLocaleString("en-NG"),
      sub: `${o.totalStudents.toLocaleString("en-NG")} registered in total`,
    },
    {
      label: "Live vendors",
      value: `${o.liveVendors} / ${o.totalVendors}`,
      sub: "showing on the transport page",
    },
  ];

  return (
    <div>
      <PageHeader
        className="mb-7"
        title={
          <>
            {getGreeting()},{" "}
            <span className="text-portal-accent">{session?.user.firstName}</span>
          </>
        }
        subtitle={`Activity for ${formatRangeLabel(range)}`}
        actions={<AdminRangePicker />}
      />

      {o.failedPayments > 0 && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
          {o.failedPayments} payment{o.failedPayments === 1 ? "" : "s"} failed in this
          period — students may be having trouble checking out.
        </div>
      )}

      <StatCards stats={stats} />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-8">
        <section className="xl:col-span-2 min-w-0">
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="font-heading text-[17px] font-bold">Vendors</h2>
            <Link
              href="/admin/vendors"
              className="text-[12px] font-semibold text-portal-accent hover:underline"
            >
              View all
            </Link>
          </div>
          <VendorTable vendors={o.vendors} />
        </section>
        <section className="min-w-0">
          <h2 className="font-heading text-[17px] font-bold mb-3.5">Upcoming trips</h2>
          <UpcomingTrips trips={o.upcomingTrips} />
        </section>
      </div>

      <IncomingBookings />
    </div>
  );
}
