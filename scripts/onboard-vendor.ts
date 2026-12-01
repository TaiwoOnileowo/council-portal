/**
 * Creates a transport vendor account with its price list, departures and
 * bank details, then sets up its payout subaccount. Edit VENDOR, ROUTES and
 * DEPARTURES for each new vendor. Prints a generated password on --apply to
 * hand to the vendor.
 *
 *   npx tsx scripts/onboard-vendor.ts          # dry run
 *   npx tsx scripts/onboard-vendor.ts --apply  # write changes
 */
import "dotenv/config";
import { randomInt } from "crypto";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { syncVendorSubaccounts } from "@/lib/vendor-subaccounts";

const APPLY = process.argv.includes("--apply");

const VENDOR = {
  email: "akindavidx7@gmail.com",
  phone: "09150706256",
  firstName: "RP",
  lastName: "Transit",
  businessName: "RP Transit",
  tagline: "A better way to travel",
  description: "We help students move from school to the airport.",
  instagram: "https://www.instagram.com/rp_transit",
  bank: {
    bank_code: "050",
    bank_name: "Ecobank Nigeria",
    account_number: "3261230644",
    account_name: "AKINOSHO OMOBOLANLE OLUFUNMILAYO",
  },
};

const PRICE_LIST_NAME = "Covenant University → Airport";

const ROUTES: { name: string; price: number; stops: string[] }[] = [
  { name: "Airport", price: 23000, stops: [] },
];

const DEPARTURES = [
  new Date("2026-12-05T06:00:00+01:00"),
  new Date("2026-12-06T06:00:00+01:00"),
];

function generatePassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const pick = (n: number) =>
    Array.from({ length: n }, () => alphabet[randomInt(alphabet.length)]).join("");
  return `${pick(4)}-${pick(4)}-${pick(4)}`;
}

async function main() {
  console.log(APPLY ? "APPLYING CHANGES" : "DRY RUN — pass --apply to write");
  if (!/^\d{11}$/.test(VENDOR.phone)) {
    console.log("✗ VENDOR.phone must be an 11-digit number");
    return;
  }

  const clash = await db.user.findFirst({
    where: {
      OR: [
        { email: { equals: VENDOR.email, mode: "insensitive" } },
        { phone: VENDOR.phone, role: "VENDOR" },
      ],
    },
    select: { email: true, phone: true },
  });
  if (clash) {
    console.log(`✗ email or phone already in use: ${clash.email} / ${clash.phone}`);
    return;
  }

  console.log(`→ create vendor ${VENDOR.businessName} <${VENDOR.email}> ${VENDOR.phone} (active)`);
  console.log(`→ bank: ${VENDOR.bank.bank_name} ${VENDOR.bank.account_number} (${VENDOR.bank.account_name})`);
  console.log(`→ LEAVING price list "${PRICE_LIST_NAME}":`);
  for (const r of ROUTES)
    console.log(`    ${r.name} ₦${r.price.toLocaleString()}${r.stops.length ? ` — stops: ${r.stops.join(", ")}` : ""}`);
  console.log(`→ departures on every route: ${DEPARTURES.map((d) => d.toString()).join(" | ")}`);

  if (!APPLY) {
    console.log("\nDry run complete. Nothing was written.");
    return;
  }

  const password = generatePassword();
  const user = await db.user.create({
    data: {
      first_name: VENDOR.firstName,
      last_name: VENDOR.lastName,
      email: VENDOR.email,
      phone: VENDOR.phone,
      password_hash: await hashPassword(password),
      role: "VENDOR",
      vendor_profile: {
        create: {
          business_name: VENDOR.businessName,
          tagline: VENDOR.tagline,
          description: VENDOR.description,
          instagram: VENDOR.instagram || null,
          is_active: true,
          ...VENDOR.bank,
          price_lists: {
            create: {
              name: PRICE_LIST_NAME,
              direction: "LEAVING",
              availability_type: "ACTIVE",
              routes: {
                create: ROUTES.map((r) => ({
                  name: r.name,
                  price: r.price,
                  stops: { create: r.stops.map((name, order) => ({ name, order })) },
                  departure_times: {
                    create: DEPARTURES.map((departs_at) => ({ departs_at, capacity: null })),
                  },
                })),
              },
            },
          },
        },
      },
    },
  });

  await syncVendorSubaccounts(user.id);
  const profile = await db.vendor_profile.findUnique({
    where: { user_id: user.id },
    select: { paystack_subaccount_code: true },
  });

  console.log(`\n✓ created vendor ${user.id}`);
  console.log(`  paystack subaccount: ${profile?.paystack_subaccount_code ?? "FAILED — rerun the backfill route"}`);
  console.log(`  login email: ${VENDOR.email}`);
  console.log(`  password:    ${password}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
