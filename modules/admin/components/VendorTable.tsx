import { formatAmount } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { VendorRow } from "@/lib/admin-queries";
import { cardClass, headRowClass, rowClass, tdClass, thClass } from "../admin.styles";

function Pill({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return (
    <span
      className={cn(
        "inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold",
        ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600",
      )}
    >
      {ok ? yes : no}
    </span>
  );
}

export default function VendorTable({
  vendors,
  detailed = false,
}: {
  vendors: VendorRow[];
  detailed?: boolean;
}) {
  if (!vendors.length)
    return <p className="text-[13px] text-portal-muted">No vendors yet.</p>;

  return (
    <div className={cardClass}>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className={headRowClass}>
              <th className={thClass}>Vendor</th>
              <th className={thClass}>Status</th>
              {detailed && <th className={thClass}>Payouts</th>}
              {detailed && <th className={thClass}>Live routes</th>}
              <th className={thClass}>Bookings</th>
              <th className={thClass}>Gross</th>
              <th className={thClass}>Commission</th>
              <th className={thClass}>Upcoming riders</th>
              {detailed && <th className={thClass}>All-time</th>}
            </tr>
          </thead>
          <tbody>
            {vendors.map((v) => (
              <tr key={v.id} className={cn(rowClass, !v.isActive && "opacity-60")}>
                <td className={tdClass}>
                  <div className="font-semibold">{v.name}</div>
                  {detailed && (
                    <div className="text-[11px] text-portal-muted">
                      {v.email} · {v.phone}
                    </div>
                  )}
                </td>
                <td className={tdClass}>
                  <Pill ok={v.isActive} yes="Live" no="Off" />
                </td>
                {detailed && (
                  <td className={tdClass}>
                    <Pill ok={v.payoutReady} yes="Ready" no="Not set up" />
                  </td>
                )}
                {detailed && <td className={cn(tdClass, "tabular-nums")}>{v.liveRoutes}</td>}
                <td className={cn(tdClass, "tabular-nums font-semibold")}>{v.rangeBookings}</td>
                <td className={cn(tdClass, "tabular-nums")}>{formatAmount(v.rangeGross)}</td>
                <td className={cn(tdClass, "tabular-nums")}>{formatAmount(v.rangeCommission)}</td>
                <td className={cn(tdClass, "tabular-nums")}>{v.upcomingBookings}</td>
                {detailed && <td className={cn(tdClass, "tabular-nums")}>{v.totalBookings}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
