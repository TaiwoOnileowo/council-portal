/**
 * Activates the launch transport vendors (deactivating every other vendor)
 * and syncs the LEAVING (from CU) price lists of those who sent updated
 * price sheets.
 *
 * Routes are matched to existing ones by normalised name so route IDs (and
 * the bookings pointing at them) stay stable. The sheet fully replaces the
 * list: existing routes not on it are deactivated (never deleted). Every live route on those price lists
 * gets the DEPARTURES below unless it already has them. Vendors without a
 * sheet keep their own prices, which are sanity-checked; a readiness summary
 * is printed at the end.
 *
 *   npx tsx scripts/setup-prod-vendors.ts          # dry run
 *   npx tsx scripts/setup-prod-vendors.ts --apply  # write changes
 */
import "dotenv/config";
import { db } from "@/lib/db";
import { syncVendorSubaccounts } from "@/lib/vendor-subaccounts";

const APPLY = process.argv.includes("--apply");

const DEPARTURES = [
  { day: "sat", departsAt: new Date("2026-12-05T06:00:00+01:00") },
  { day: "sun", departsAt: new Date("2026-12-06T06:00:00+01:00") },
];

function departuresFor(routeName: string) {
  const n = routeName.toLowerCase();
  if (/\(sat\)/.test(n)) return DEPARTURES.filter((d) => d.day === "sat");
  if (/\(sun\)/.test(n)) return DEPARTURES.filter((d) => d.day === "sun");
  return DEPARTURES;
}

type SheetRoute = {
  name: string;
  price: number;
  dropoff?: string;
  aliases?: string[];
};

type VendorSetup = {
  label: string;
  email: string;
  profile?: {
    business_name?: string;
    tagline?: string;
    description?: string;
    instagram?: string;
    tiktok?: string;
  };
  bank?: {
    bank_code: string;
    bank_name: string;
    account_number: string;
    account_name: string;
  };
  listName?: string;
  leaving?: {
    defaultName: string;
    luggagePolicy?: string;
    notes?: string;
    routes: SheetRoute[];
  };
};

const VENDORS: VendorSetup[] = [
  { label: "Movelite", email: "movelitehq@gmail.com" },
  { label: "DavidCity", email: "davidcityconsulting247@gmail.com" },
  { label: "Swiftride", email: "swift.rides.official@gmail.com", listName: "Leaving School" },
  {
    label: "New Era (NETS)",
    email: "tobilobaarogundade07@gmail.com",
    profile: {
      business_name: "New Era",
      tagline: "Safety, Comfort and Fun",
      description:
        "We offer the best prices, comfort and the best services for you.",
      instagram: "https://www.instagram.com/nets_logistics",
      tiktok: "https://www.tiktok.com/@netslogistics",
    },
    bank: {
      bank_code: "101",
      bank_name: "Providus Bank",
      account_number: "3804970292",
      account_name: "AROGUNDADE OLUWATOBILOBA DAVID",
    },
    leaving: {
      defaultName: "Coaster from CU",
      routes: [
        { name: "Airport", price: 22000, aliases: ["Airport (Executive) Coaster"] },
        { name: "Lekki", price: 30000, aliases: ["Lekki (Executive Coaster)"] },
        { name: "Ikeja", price: 25000, aliases: ["Ikeja (Executive Coaster)"] },
      ],
    },
  },
  {
    label: "Snugride",
    email: "hellosnugride@gmail.com",
    leaving: {
      defaultName: "December 2026 — From Covenant University",
      notes: [
        "Late bookings (within 24 hours of departure) attract an extra charge: ₦3,500 Lagos Mainland, ₦5,000 Lagos Island, ₦6,500 interstate.",
        "If we do not see the rider two hours after boarding, the payment is forfeited.",
        "Trip credit applies to flight cancellations and cogent reasons; other late cancellations are refunded minus a 50% surcharge.",
      ].join("\n"),
      routes: [
        { name: "Airport Standard", price: 25000 },
        { name: "Abule-Egba", price: 26750 },
        { name: "Abijo", price: 47750 },
        { name: "Agege", price: 28500 },
        { name: "Ago Palace Way", price: 39800 },
        { name: "Ajah", price: 43000 },
        { name: "Ajao Estate", price: 37500 },
        { name: "Awoyaya", price: 49000 },
        { name: "Ayobo", price: 30750 },
        { name: "Command", price: 29850 },
        { name: "Fadeyi", price: 34750 },
        { name: "Festac", price: 38750 },
        { name: "Gbagada", price: 35750 },
        { name: "Ibeju-Lekki", price: 48200 },
        { name: "Igando", price: 30250 },
        { name: "Ikeja", price: 30750 },
        { name: "Ikorodu", price: 49500 },
        { name: "Ikotun", price: 30500 },
        { name: "Ikoyi", price: 39500 },
        { name: "Isolo", price: 35750 },
        { name: "Iyana-Ipaja", price: 30500 },
        { name: "Ketu", price: 34500 },
        { name: "Lakowe", price: 55750 },
        { name: "Lekki Phase 1", price: 40750 },
        { name: "Lekki Phase 2", price: 42500 },
        { name: "Magodo Phase 1 & 2", price: 35250 },
        { name: "Maryland", price: 32750 },
        { name: "Mile 2", price: 33500 },
        { name: "Ogudu GRA", price: 31500 },
        { name: "Ojodu Berger", price: 37500 },
        { name: "Ojota", price: 36500 },
        { name: "Ojuelegba", price: 33500 },
        { name: "Okota", price: 37950 },
        { name: "Omole Phase 1 & 2", price: 36750 },
        { name: "Oshodi", price: 34500 },
        { name: "Redemption Camp", price: 44500 },
        { name: "Sabo", price: 37900 },
        { name: "Sangotedo", price: 49000, aliases: ["Sangteodo"] },
        { name: "Satellite Town", price: 40500, aliases: ["Satelite Town"] },
        { name: "Shomolu", price: 34650 },
        { name: "Surulere", price: 35500 },
        { name: "Victoria Garden City (VGC)", price: 42750, aliases: ["VGC", "Victoria Garden City"] },
        { name: "Victoria Island", price: 40500, aliases: ["VI"] },
        { name: "Yaba", price: 35750 },
        { name: "Aba", price: 74000, dropoff: "Winners Chapel, Osisioma" },
        { name: "Owerri", price: 73500, dropoff: "Shoprite" },
        { name: "Abeokuta", price: 78750, dropoff: "Kuto Park" },
        { name: "Akure", price: 45000, dropoff: "Chicken Republic by Road Block" },
        { name: "Benin", price: 63500, dropoff: "Kada Plaza" },
        { name: "Asaba", price: 64000, dropoff: "Shoprite", aliases: ["Delta (Asaba)"] },
        { name: "Warri", price: 63500, dropoff: "Shoprite (Effurun)", aliases: ["Delta (Warri)"] },
        { name: "Enugu", price: 74000, dropoff: "Shoprite" },
        { name: "Ibadan", price: 38000, dropoff: "Winners Chapel, Bashorun/Challenge" },
        { name: "Ijebu-Ode", price: 47750, dropoff: "Motor Park" },
        { name: "Ilishan (Babcock)", price: 49500, dropoff: "Babcock Gate", aliases: ["Babcock", "Ilishan"] },
        { name: "Osogbo", price: 49000, dropoff: "Ota Oja, School of Science, Ede-Osogbo Rd" },
        { name: "Onitsha", price: 67000, dropoff: "Shoprite" },
        { name: "Port Harcourt", price: 75000, dropoff: "Winners Chapel, D/Line", aliases: ["PH"] },
      ],
    },
  },
  {
    label: "Express Travels",
    email: "expresstravelsng1@gmail.com",
    leaving: {
      defaultName: "Alpha Semester 2026–2027",
      luggagePolicy:
        "Each student is entitled to one box and a mini Ghana Must Go. Extra luggage attracts a ₦400 fine per kg.",
      routes: [
        { name: "Airport Coaster", price: 20000 },
        { name: "Fadeyi", price: 30000 },
        { name: "Shomolu", price: 30000 },
        { name: "Palmgrove", price: 29000 },
        { name: "Ojuelegba", price: 33000 },
        { name: "Sabo", price: 33000 },
        { name: "Yaba", price: 33000 },
        { name: "Surulere", price: 35000 },
        { name: "Ikeja", price: 28000 },
        { name: "GRA Army Barracks", price: 29000 },
        { name: "Omole", price: 31000 },
        { name: "Adeniyi Jones", price: 30000 },
        { name: "Ogba", price: 31000 },
        { name: "Festac", price: 36000 },
        { name: "Satellite Town", price: 35000 },
        { name: "Mile 2", price: 35000 },
        { name: "Ajah Vicinity", price: 46000 },
        { name: "Ojota", price: 33000 },
        { name: "Oshodi", price: 32000 },
        { name: "Iyana Ipaja", price: 27500 },
        { name: "Ayobo", price: 24500 },
        { name: "Ikotun", price: 33000 },
        { name: "Igando", price: 33500 },
        { name: "Magodo Phase 1 & 2", price: 36000 },
        { name: "Lekki Phase 1", price: 38000 },
        { name: "Lekki Phase 2", price: 41500 },
        { name: "Victoria Island", price: 39000 },
        { name: "Ketu", price: 34000 },
        { name: "Ikoyi", price: 39000 },
        { name: "Maryland", price: 27500 },
        { name: "Ojodu Berger", price: 31500 },
        { name: "Gbagada", price: 36000 },
        { name: "Epe", price: 48000 },
        { name: "Ikorodu Vicinity", price: 48000 },
        { name: "Dopemu", price: 29000 },
        { name: "Ajao Estate", price: 33000 },
        { name: "Kirikiri", price: 33000 },
        { name: "Agbado (Lagos–Abeokuta Expressway)", price: 32000, aliases: ["Agbado"] },
        { name: "Magboro (Lagos–Ibadan Expressway)", price: 48000, aliases: ["Magboro"] },
        { name: "Aguda", price: 33000 },
        { name: "Marina", price: 35000 },
        { name: "Okota/Isolo", price: 35000 },
        { name: "Ejigbo", price: 34000 },
        { name: "Agege", price: 24000 },
        { name: "Iju-Ishaga", price: 33000 },
        { name: "Akowonjo", price: 33000 },
        { name: "Akute/Ajuwon", price: 32000 },
        { name: "VGC", price: 40000, aliases: ["Victoria Garden City"] },
        { name: "Airport (Solo)", price: 45000 },
        { name: "Airport (Shared)", price: 30000 },
      ],
    },
  },
  {
    label: "SRAT",
    email: "sratnigeria@gmail.com",
    leaving: {
      defaultName: "Covenant University Price List 2026",
      routes: [
        { name: "Warri", price: 65500, dropoff: "Shoprite" },
        { name: "Benin", price: 63500, dropoff: "Kada Plaza" },
        { name: "Abuja", price: 74500, dropoff: "Utako (Zenith Bank)", aliases: ["F.CT-Abuja"] },
        { name: "Sapele", price: 62500, dropoff: "Foodland", aliases: ["Delta-Sapele"] },
        { name: "Port Harcourt", price: 72000, dropoff: "Winners Chapel, D/Line", aliases: ["PH"] },
        { name: "Aba", price: 74000, dropoff: "Winners Chapel, Osisioma" },
        { name: "Owerri", price: 73500, dropoff: "Shoprite" },
        { name: "Asaba", price: 64000, dropoff: "Shoprite" },
        { name: "Enugu", price: 74000, dropoff: "Shoprite" },
        { name: "Onitsha", price: 67000, dropoff: "Shoprite" },
        { name: "Ibadan", price: 38000, dropoff: "Winners Chapel, Bashorun & Challenge", aliases: ["Oyo-Ibadan"] },
        { name: "Akure", price: 45000, dropoff: "Chicken Republic by Road Block" },
        { name: "Ilorin", price: 45000, dropoff: "Unity Road" },
        { name: "Osogbo", price: 49000, dropoff: "Ota Oja, School of Science, Ede-Osogbo Rd" },
        { name: "Yenagoa/Bayelsa", price: 72000, dropoff: "NNPC Mega Filling Station", aliases: ["Yenegoa/Bayelsa", "Yenagoa", "Bayelsa"] },
        { name: "Airport Shuttle (Sat & Sun)", price: 25000, aliases: ["Airport"] },
        { name: "Airport Cab (Sat & Sun)", price: 30000 },
        { name: "Fadeyi", price: 32000 },
        { name: "Shomolu", price: 33000 },
        { name: "Palm Grove", price: 34000 },
        { name: "Ojuelegba", price: 34500 },
        { name: "Sabo (Alagomeji, Adekunle axis)", price: 34500, aliases: ["Sabo"] },
        { name: "Yaba Vicinity", price: 35000 },
        { name: "Surulere Vicinity", price: 35000 },
        { name: "Ikeja", price: 33000, aliases: ["Ikeja (Alausa axis)"] },
        { name: "GRA Army Barracks", price: 33000 },
        { name: "Omole", price: 34500, aliases: ["Omole Phase 1/2"] },
        { name: "Adeniyi Jones", price: 33000 },
        { name: "Ogba", price: 34000 },
        { name: "Festac", price: 35000 },
        { name: "Satellite Town", price: 40000 },
        { name: "Mile 2", price: 38000 },
        { name: "Ojota", price: 35000 },
        { name: "Oshodi", price: 35000 },
        { name: "Iyana Ipaja Vicinity", price: 33000 },
        { name: "Ayobo", price: 29000 },
        { name: "Command", price: 29000 },
        { name: "Ikotun", price: 31000 },
        { name: "Igando", price: 31000 },
        { name: "Magodo Phase 1 & 2", price: 34500, aliases: ["Magodo"] },
        { name: "Ketu", price: 35000 },
        { name: "Maryland", price: 34000 },
        { name: "Ojodu Berger", price: 35000, aliases: ["Ojudu Berger"] },
        { name: "Gbagada Vicinity", price: 35000 },
        { name: "Dopemu", price: 34000 },
        { name: "Shasha", price: 33000 },
        { name: "Ajao Estate", price: 35000 },
        { name: "Agbado (Lagos–Abeokuta Expressway)", price: 28000, aliases: ["Agbado"] },
        { name: "Magboro (Lagos–Ibadan Expressway)", price: 35000, aliases: ["Magboro"] },
        { name: "Aguda", price: 38000 },
        { name: "Okota", price: 36000 },
        { name: "Isolo", price: 36000 },
        { name: "Ejigbo", price: 39000 },
        { name: "Agege", price: 27000 },
        { name: "Ijaiye-Ishaga", price: 33000, aliases: ["Iju-Ishaga"] },
        { name: "Akowonjo", price: 33000 },
        { name: "Egbeda", price: 32000 },
        { name: "Akute", price: 42000 },
        { name: "Ajuwon", price: 43000 },
        { name: "Demota", price: 40000 },
        { name: "VGC", price: 43000, aliases: ["Victoria Garden City"] },
        { name: "Lekki Phase 1", price: 41000 },
        { name: "Lekki Phase 2", price: 42000 },
        { name: "Victoria Island (VI)", price: 38000, aliases: ["Victoria Island", "VI"] },
        { name: "Ajah", price: 45000, aliases: ["Ajah Vicinity (Badore, Addo & Lambasa)"] },
        { name: "Lekki Phase 3 (Abraham Adesanya)", price: 45000, aliases: ["Lekki Phase 3", "Abraham Adesanya"] },
        { name: "Marina", price: 40000 },
        { name: "Costain", price: 40000 },
        { name: "Ikoyi", price: 40000 },
        { name: "Ebute Metta", price: 39000 },
        { name: "Chevron", price: 41500, aliases: ["Chervon"] },
        { name: "Sangotedo", price: 45000 },
        { name: "Abijo/LBS/Ogombo", price: 45000, aliases: ["Abijo"] },
        { name: "Ibeju-Lekki Vicinity", price: 45000 },
        { name: "Ikorodu Vicinity", price: 44000 },
        { name: "Awoyaya/Lakowe", price: 45000 },
        { name: "Redemption Camp", price: 44000 },
        { name: "Epe", price: 48000 },
      ],
    },
  },
];

function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(\s*(lagos|inter-?state)\s*\)/g, "")
    .replace(/^\s*(cu|covenant(\s+university)?)\s*(to|-|–|—|→|>)\s*/, "")
    .replace(/\b(vicinity|phase|axis)\b/g, "")
    .replace(/\bii\b/g, "2")
    .replace(/\bi\b/g, "1")
    .replace(/[^a-z0-9]/g, "");
}

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;

const MIN_SANE_PRICE = 10_000;
const MAX_SANE_PRICE = 150_000;

type VendorResult = { label: string; routes: number; issues: string[] };

async function setupVendor(v: VendorSetup): Promise<VendorResult> {
  console.log(`\n━━ ${v.label} <${v.email}>`);
  const result = { label: v.label, routes: 0 };
  const issues: string[] = [];

  const user = await db.user.findFirst({
    where: { email: { equals: v.email, mode: "insensitive" }, role: "VENDOR" },
    select: {
      id: true,
      vendor_profile: {
        select: {
          business_name: true,
          is_active: true,
          bank_code: true,
          account_number: true,
        },
      },
    },
  });
  if (!user?.vendor_profile) {
    console.log("  ✗ No vendor account found — they need to sign up first. Skipped.");
    return { ...result, issues: ["no vendor account — must sign up"] };
  }
  const vendorId = user.id;
  const profile = user.vendor_profile;
  console.log(`  business name: ${profile.business_name}`);

  if (!profile.is_active) {
    console.log("  → activate vendor (is_active: false → true)");
    if (APPLY)
      await db.vendor_profile.update({
        where: { user_id: vendorId },
        data: { is_active: true },
      });
  } else {
    console.log("  ✓ already active");
  }

  if (v.bank && (profile.bank_code !== v.bank.bank_code || profile.account_number !== v.bank.account_number)) {
    console.log(
      `  → set bank: ${v.bank.bank_name} ${v.bank.account_number} (${v.bank.account_name}) + sync payout subaccounts`,
    );
    if (APPLY) {
      await db.vendor_profile.update({ where: { user_id: vendorId }, data: v.bank });
      await syncVendorSubaccounts(vendorId);
    }
  } else if (!profile.bank_code || !profile.account_number) {
    issues.push("no bank details — can't be paid out");
  }

  if (v.profile) {
    console.log(`  → update profile: ${JSON.stringify(v.profile)}`);
    if (APPLY)
      await db.vendor_profile.update({
        where: { user_id: vendorId },
        data: v.profile,
      });
  }

  const lists = await db.price_list.findMany({
    where: { vendor_id: vendorId },
    select: {
      id: true,
      name: true,
      direction: true,
      availability_type: true,
      luggage_policy: true,
      notes: true,
      routes: {
        select: {
          id: true,
          name: true,
          price: true,
          active: true,
          departure_times: { select: { departs_at: true } },
          _count: { select: { stops: true } },
        },
      },
    },
  });

  for (const pl of lists.filter((pl) => pl.direction === "RETURNING"))
    console.log(`  · RETURNING "${pl.name}" [${pl.availability_type}] — left as is`);

  const sheet = v.leaving;
  let list = lists.find((pl) => pl.direction === "LEAVING");

  if (!list && !sheet) {
    console.log("  ✗ no LEAVING price list and no price sheet from them");
    return { ...result, issues: [...issues, "no price list — need their price sheet"] };
  }

  if (!list) {
    console.log(`  → create LEAVING price list "${sheet!.defaultName}"`);
    const data = {
      vendor_id: vendorId,
      name: sheet!.defaultName,
      direction: "LEAVING" as const,
      luggage_policy: sheet!.luggagePolicy ?? "",
      notes: sheet!.notes ?? "",
      availability_type: "ACTIVE" as const,
    };
    list = APPLY
      ? { ...(await db.price_list.create({ data })), routes: [] }
      : { ...data, id: "(new)", routes: [] };
  } else {
    console.log(`  using LEAVING price list "${list.name}" [${list.availability_type}]`);
    const listData: { name?: string; availability_type?: "ACTIVE"; luggage_policy?: string; notes?: string } = {};
    if (v.listName && list.name !== v.listName) listData.name = v.listName;
    if (list.availability_type === "INACTIVE") listData.availability_type = "ACTIVE";
    if (sheet?.luggagePolicy && !list.luggage_policy.trim()) listData.luggage_policy = sheet.luggagePolicy;
    if (sheet?.notes && !list.notes.trim()) listData.notes = sheet.notes;
    if (Object.keys(listData).length) {
      console.log(`  → update price list: ${Object.keys(listData).join(", ")}`);
      if (APPLY) await db.price_list.update({ where: { id: list.id }, data: listData });
    }
    if (list.availability_type === "SCHEDULED")
      issues.push("price list is SCHEDULED — check its window covers launch");
  }

  const byKey = new Map<string, typeof list.routes>();
  for (const r of list.routes) {
    const key = normalize(r.name);
    byKey.set(key, [...(byKey.get(key) ?? []), r]);
  }

  const matchedIds = new Set<string>();
  let unchanged = 0;
  const liveRoutes: { id: string | null; name: string; price: number; existing: Date[] }[] = [];
  const toDeactivate: string[] = [];
  const deactivate = (r: { id: string; name: string; price: number }, why: string) => {
    console.log(`  - "${r.name}" (${naira(r.price)}) → deactivate: ${why}`);
    matchedIds.add(r.id);
    toDeactivate.push(r.id);
  };

  for (const sr of sheet?.routes ?? []) {
    const keys = [sr.name, ...(sr.aliases ?? [])].map(normalize);
    const key = keys.find((k) => byKey.has(k));
    const candidates = key ? byKey.get(key)!.filter((r) => !matchedIds.has(r.id)) : [];

    const [existing, ...dupes] = [...candidates].sort((a, b) => Number(b.active) - Number(a.active));
    for (const d of dupes)
      if (d.active) deactivate(d, `duplicate of "${existing.name}"`);
      else matchedIds.add(d.id);

    if (existing) {
      matchedIds.add(existing.id);
      liveRoutes.push({
        id: existing.id,
        name: existing.name,
        price: sr.price,
        existing: existing.departure_times.map((d) => d.departs_at),
      });
      if (existing.price === sr.price && existing.active) {
        unchanged++;
        continue;
      }
      const changes = [
        existing.price !== sr.price ? `${naira(existing.price)} → ${naira(sr.price)}` : null,
        !existing.active ? "reactivate" : null,
      ].filter(Boolean);
      console.log(`  ~ "${existing.name}": ${changes.join(", ")}`);
      if (APPLY)
        await db.price_list_route.update({
          where: { id: existing.id },
          data: { price: sr.price, active: true },
        });
      if (APPLY && sr.dropoff && !existing._count.stops)
        await db.route_stop.create({
          data: { route_id: existing.id, name: sr.dropoff, order: 0 },
        });
      continue;
    }

    console.log(`  + "${sr.name}" ${naira(sr.price)}${sr.dropoff ? ` (drop-off: ${sr.dropoff})` : ""}`);
    const created = APPLY
      ? await db.price_list_route.create({
          data: {
            price_list_id: list.id,
            name: sr.name,
            price: sr.price,
            active: true,
            stops: sr.dropoff ? { create: [{ name: sr.dropoff, order: 0 }] } : undefined,
          },
        })
      : null;
    liveRoutes.push({ id: created?.id ?? null, name: sr.name, price: sr.price, existing: [] });
  }

  if (unchanged) console.log(`  ✓ ${unchanged} routes already correct`);

  const leftover = list.routes.filter((r) => r.active && !matchedIds.has(r.id));
  for (const r of leftover) {
    const twin = liveRoutes.find((l) => normalize(l.name) === normalize(r.name));
    if (twin && twin.price === r.price) {
      deactivate(r, `duplicate of "${twin.name}"`);
      continue;
    }
    if (sheet) {
      deactivate(r, "not on the new price sheet");
      continue;
    }
    console.log(`  · "${r.name}" ${naira(r.price)}`);
    liveRoutes.push({
      id: r.id,
      name: r.name,
      price: r.price,
      existing: r.departure_times.map((d) => d.departs_at),
    });
  }

  if (APPLY && toDeactivate.length)
    await db.price_list_route.updateMany({
      where: { id: { in: toDeactivate } },
      data: { active: false },
    });

  if (!liveRoutes.length) issues.push("no active routes — need their price sheet");

  const seen = new Map<string, string>();
  for (const r of liveRoutes) {
    const key = normalize(r.name);
    if (seen.has(key)) issues.push(`duplicate routes "${seen.get(key)}" / "${r.name}"`);
    else seen.set(key, r.name);
    if (r.price < MIN_SANE_PRICE || r.price > MAX_SANE_PRICE)
      issues.push(`"${r.name}" priced ${naira(r.price)} looks wrong`);
  }

  const departureRows = liveRoutes.flatMap((r) =>
    departuresFor(r.name)
      .filter((d) => !r.existing.some((e) => e.getTime() === d.departsAt.getTime()))
      .map((d) => ({ route: r, departs_at: d.departsAt })),
  );
  if (departureRows.length) {
    console.log(
      `  → add ${departureRows.length} departures (Sat/Sun 6am, unlimited seats) across ${new Set(departureRows.map((d) => d.route.name)).size} routes`,
    );
    if (APPLY)
      await db.departure_time.createMany({
        data: departureRows.map((d) => ({ route_id: d.route.id!, departs_at: d.departs_at, capacity: null })),
      });
  }

  for (const i of issues) console.log(`  ⚠ ${i}`);
  return { ...result, routes: liveRoutes.length, issues };
}

async function main() {
  console.log(APPLY ? "APPLYING CHANGES" : "DRY RUN — pass --apply to write");
  console.log(`Departures: ${DEPARTURES.map((d) => d.departsAt.toString()).join(" | ")}`);

  const results: VendorResult[] = [];
  for (const v of VENDORS) results.push(await setupVendor(v));

  console.log("\n━━ Other vendors");
  const others = await db.vendor_profile.findMany({
    where: {
      is_active: true,
      NOT: {
        user: {
          OR: VENDORS.map((v) => ({ email: { equals: v.email, mode: "insensitive" as const } })),
        },
      },
    },
    select: { user_id: true, business_name: true, user: { select: { email: true } } },
  });
  if (!others.length) console.log("  ✓ none active");
  for (const o of others) console.log(`  → deactivate ${o.business_name} <${o.user.email}>`);
  if (APPLY && others.length)
    await db.vendor_profile.updateMany({
      where: { user_id: { in: others.map((o) => o.user_id) } },
      data: { is_active: false },
    });

  console.log("\n━━ Launch readiness");
  for (const r of results)
    console.log(
      `  ${r.issues.length ? "✗" : "✓"} ${r.label.padEnd(16)} ${String(r.routes).padStart(3)} routes  ${r.issues.join("; ")}`,
    );
  console.log(APPLY ? "\nDone." : "\nDry run complete. Nothing was written.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
