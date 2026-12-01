import Link from "next/link";
import { format } from "date-fns";
import { Search } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { getStudents, STUDENTS_PAGE_SIZE } from "@/lib/admin-queries";
import { cn } from "@/lib/utils";
import {
  cardClass,
  headRowClass,
  rowClass,
  tdClass,
  thClass,
} from "@/modules/admin/admin.styles";

export default async function AdminStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const page = Math.max(0, Number(params.page) || 0);
  const { students, total } = await getStudents({ search: q, page });
  const pageCount = Math.max(1, Math.ceil(total / STUDENTS_PAGE_SIZE));

  const pageHref = (p: number) =>
    `/admin/students?${new URLSearchParams({ ...(q && { q }), page: String(p) })}`;
  const linkClass =
    "px-3 py-1.5 rounded-lg border border-portal-border text-[12px] font-semibold";

  return (
    <div>
      <PageHeader
        size="md"
        title="Students"
        subtitle={`${total.toLocaleString("en-NG")} ${q ? "matching" : "registered"}`}
      />

      <form className="relative mb-4 max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-portal-muted" />
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name, email, phone or matric…"
          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-portal-border bg-portal-surface text-[13px] outline-none focus:border-portal-accent"
        />
      </form>

      <div className={cardClass}>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className={headRowClass}>
                <th className={thClass}>Student</th>
                <th className={thClass}>Matric / Reg</th>
                <th className={thClass}>Phone</th>
                <th className={thClass}>Department</th>
                <th className={thClass}>Level</th>
                <th className={thClass}>Bookings</th>
                <th className={thClass}>Joined</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id} className={rowClass}>
                  <td className={tdClass}>
                    <div className="font-semibold">{s.name}</div>
                    <div className="text-[11px] text-portal-muted">{s.email}</div>
                  </td>
                  <td className={tdClass}>{s.matricNumber}</td>
                  <td className={tdClass}>{s.phone}</td>
                  <td className={tdClass}>{s.department}</td>
                  <td className={tdClass}>{s.level}</td>
                  <td className={cn(tdClass, "tabular-nums")}>{s.bookings}</td>
                  <td className={tdClass}>{format(s.joinedAt, "d MMM yyyy")}</td>
                </tr>
              ))}
              {students.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-[13px] text-portal-muted">
                    No students found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-between mt-4 text-[12px] text-portal-muted">
          <span>
            Page {page + 1} of {pageCount}
          </span>
          <div className="flex gap-2">
            {page > 0 && (
              <Link href={pageHref(page - 1)} className={linkClass}>
                Previous
              </Link>
            )}
            {page + 1 < pageCount && (
              <Link href={pageHref(page + 1)} className={linkClass}>
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
