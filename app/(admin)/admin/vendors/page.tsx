import PageHeader from "@/components/ui/PageHeader";
import { getVendorRows } from "@/lib/admin-queries";
import { formatRangeLabel, rangeFromParams } from "@/lib/date";
import AdminRangePicker from "@/modules/admin/components/AdminRangePicker";
import VendorTable from "@/modules/admin/components/VendorTable";

export default async function AdminVendorsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const range = rangeFromParams(await searchParams);
  const vendors = await getVendorRows(range);
  const notReady = vendors.filter((v) => v.isActive && (!v.payoutReady || v.liveRoutes === 0));

  return (
    <div>
      <PageHeader
        size="md"
        title="Vendors"
        subtitle={`${vendors.filter((v) => v.isActive).length} live of ${vendors.length} · bookings, gross and commission for ${formatRangeLabel(range)}`}
        actions={<AdminRangePicker />}
      />

      {notReady.length > 0 && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
          Live but not fully bookable: {notReady.map((v) => v.name).join(", ")} — missing
          payout setup or live routes.
        </div>
      )}

      <VendorTable vendors={vendors} detailed />
    </div>
  );
}
