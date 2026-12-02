import { format } from "date-fns";
import type { UpcomingTrip } from "@/lib/admin-queries";
import {
  cardClass,
  headRowClass,
  rowClass,
  tdClass,
  thClass,
} from "../admin.styles";

const MAX_TRIPS = 12;

export default function UpcomingTrips({ trips }: { trips: UpcomingTrip[] }) {
  return (
    <div className={cardClass}>
      {trips.length === 0 ? (
        <p className="px-5 py-6 text-[13px] text-portal-muted">
          No upcoming trips have bookings yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className={headRowClass}>
                <th className={thClass}>Departure</th>
                <th className={thClass}>Vendor</th>
                <th className={`${thClass} text-right`}>Riders</th>
              </tr>
            </thead>
            <tbody>
              {trips.slice(0, MAX_TRIPS).map((t) => (
                <tr
                  key={`${t.vendorName}-${t.departsAt.toISOString()}`}
                  className={rowClass}
                >
                  <td className={tdClass}>
                    {format(t.departsAt, "EEE d MMM, h:mm a")}
                  </td>
                  <td className={`${tdClass} font-semibold`}>{t.vendorName}</td>
                  <td
                    className={`${tdClass} text-right tabular-nums font-semibold`}
                  >
                    {t.bookings}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {trips.length > MAX_TRIPS && (
        <p className="px-4 py-2.5 text-[11px] text-portal-muted border-t border-portal-border">
          +{trips.length - MAX_TRIPS} more upcoming trips
        </p>
      )}
    </div>
  );
}
