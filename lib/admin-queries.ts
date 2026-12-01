import { auth } from "@/auth";
import { db } from "@/lib/db";
import type { DateRange } from "@/lib/types";

export const STUDENTS_PAGE_SIZE = 25;

async function assertAdmin() {
  const session = await auth();
  if (!session?.user?.isAdmin || session.user.scope !== "admin")
    throw new Error("Unauthorized");
}

function rangeWhere(range: DateRange) {
  const lte = new Date(range.to);
  lte.setHours(23, 59, 59, 999);
  return { gte: new Date(range.from), lte };
}

export type VendorRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  payoutReady: boolean;
  liveRoutes: number;
  rangeBookings: number;
  rangeGross: number;
  rangeCommission: number;
  totalBookings: number;
  upcomingBookings: number;
};

export async function getVendorRows(range: DateRange): Promise<VendorRow[]> {
  await assertAdmin();
  const createdAt = rangeWhere(range);

  const [vendors, inRange, allTime, upcoming] = await Promise.all([
    db.vendor_profile.findMany({
      select: {
        user_id: true,
        business_name: true,
        is_active: true,
        paystack_subaccount_code: true,
        user: { select: { email: true, phone: true } },
        price_lists: {
          where: { availability_type: { not: "INACTIVE" } },
          select: { _count: { select: { routes: { where: { active: true } } } } },
        },
      },
    }),
    db.booking.groupBy({
      by: ["vendor_id"],
      where: { status: "CONFIRMED", created_at: createdAt },
      _count: { _all: true },
      _sum: { fare: true, commission: true },
    }),
    db.booking.groupBy({
      by: ["vendor_id"],
      where: { status: "CONFIRMED" },
      _count: { _all: true },
    }),
    db.booking.groupBy({
      by: ["vendor_id"],
      where: { status: "CONFIRMED", departure_at: { gte: new Date() } },
      _count: { _all: true },
    }),
  ]);

  const byVendor = <T extends { vendor_id: string }>(rows: T[]) =>
    new Map(rows.map((r) => [r.vendor_id, r]));
  const rangeMap = byVendor(inRange);
  const totalMap = byVendor(allTime);
  const upcomingMap = byVendor(upcoming);

  return vendors
    .map((v) => {
      const r = rangeMap.get(v.user_id);
      return {
        id: v.user_id,
        name: v.business_name,
        email: v.user.email,
        phone: v.user.phone,
        isActive: v.is_active,
        payoutReady: !!v.paystack_subaccount_code,
        liveRoutes: v.price_lists.reduce((n, pl) => n + pl._count.routes, 0),
        rangeBookings: r?._count._all ?? 0,
        rangeGross: r?._sum.fare ?? 0,
        rangeCommission: r?._sum.commission ?? 0,
        totalBookings: totalMap.get(v.user_id)?._count._all ?? 0,
        upcomingBookings: upcomingMap.get(v.user_id)?._count._all ?? 0,
      };
    })
    .sort(
      (a, b) =>
        Number(b.isActive) - Number(a.isActive) ||
        b.rangeBookings - a.rangeBookings ||
        a.name.localeCompare(b.name),
    );
}

export type UpcomingTrip = {
  vendorName: string;
  departsAt: Date;
  bookings: number;
};

export type AdminOverview = {
  bookings: number;
  gross: number;
  revenue: number;
  newStudents: number;
  totalStudents: number;
  liveVendors: number;
  totalVendors: number;
  failedPayments: number;
  vendors: VendorRow[];
  upcomingTrips: UpcomingTrip[];
};

export async function getAdminOverview(range: DateRange): Promise<AdminOverview> {
  await assertAdmin();
  const createdAt = rangeWhere(range);

  const [bookingAgg, newStudents, totalStudents, failedPayments, vendors, trips] =
    await Promise.all([
      db.booking.aggregate({
        where: { status: "CONFIRMED", created_at: createdAt },
        _count: { _all: true },
        _sum: { fare: true, commission: true, service_fee: true },
      }),
      db.user.count({ where: { role: "STUDENT", created_at: createdAt } }),
      db.user.count({ where: { role: "STUDENT" } }),
      db.payment.count({ where: { status: "FAILED", created_at: createdAt } }),
      getVendorRows(range),
      db.booking.groupBy({
        by: ["vendor_id", "departure_at"],
        where: { status: "CONFIRMED", departure_at: { gte: new Date() } },
        _count: { _all: true },
      }),
    ]);

  const vendorName = new Map(vendors.map((v) => [v.id, v.name]));
  const upcomingTrips = trips
    .filter((t) => t.departure_at)
    .map((t) => ({
      vendorName: vendorName.get(t.vendor_id) ?? "Unknown vendor",
      departsAt: t.departure_at!,
      bookings: t._count._all,
    }))
    .sort((a, b) => a.departsAt.getTime() - b.departsAt.getTime() || b.bookings - a.bookings);

  return {
    bookings: bookingAgg._count._all,
    gross: bookingAgg._sum.fare ?? 0,
    revenue: (bookingAgg._sum.commission ?? 0) + (bookingAgg._sum.service_fee ?? 0),
    newStudents,
    totalStudents,
    liveVendors: vendors.filter((v) => v.isActive).length,
    totalVendors: vendors.length,
    failedPayments,
    vendors,
    upcomingTrips,
  };
}

export type StudentRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  matricNumber: string;
  department: string;
  level: string;
  joinedAt: Date;
  bookings: number;
};

export async function getStudents({
  search,
  page,
}: {
  search: string;
  page: number;
}): Promise<{ students: StudentRow[]; total: number }> {
  await assertAdmin();
  const q = search.trim();
  const where = {
    role: "STUDENT" as const,
    ...(q && {
      OR: [
        { first_name: { contains: q, mode: "insensitive" as const } },
        { last_name: { contains: q, mode: "insensitive" as const } },
        { email: { contains: q, mode: "insensitive" as const } },
        { phone: { contains: q } },
        {
          student_profile: {
            matric_number: { contains: q, mode: "insensitive" as const },
          },
        },
      ],
    }),
  };

  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { created_at: "desc" },
      skip: page * STUDENTS_PAGE_SIZE,
      take: STUDENTS_PAGE_SIZE,
      select: {
        id: true,
        first_name: true,
        last_name: true,
        email: true,
        phone: true,
        created_at: true,
        student_profile: {
          select: { matric_number: true, department: true, level: true },
        },
        _count: { select: { bookings: { where: { status: "CONFIRMED" } } } },
      },
    }),
    db.user.count({ where }),
  ]);

  return {
    total,
    students: rows.map((u) => ({
      id: u.id,
      name: `${u.first_name} ${u.last_name}`,
      email: u.email,
      phone: u.phone,
      matricNumber: u.student_profile?.matric_number ?? "—",
      department: u.student_profile?.department ?? "—",
      level: u.student_profile?.level.replace("L", "") ?? "—",
      joinedAt: u.created_at,
      bookings: u._count.bookings,
    })),
  };
}
