import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { paystackService } from "@/lib/payment-processors/paystack";
import { flutterwaveService } from "@/lib/payment-processors/flutterwave";
import type { SubaccountBankDetails } from "@/lib/payment-processors/types";
import { getSetting } from "@/lib/settings";

// Self-healing: creates a subaccount on the active processor if the vendor
// doesn't have one there yet, or updates it to match current bank details
// otherwise — safe to call any time bank details are saved. Best-effort: a
// failure is logged + alerted inside the processor's own create/update
// function and never blocks the vendor's profile save. Switching processors
// needs a run of the backfill route to give existing vendors a subaccount
// on the new one.
export async function syncVendorSubaccounts(vendorId: string): Promise<void> {
  const vendor = await db.vendor_profile.findUnique({
    where: { user_id: vendorId },
    select: {
      business_name: true,
      bank_code: true,
      bank_name: true,
      account_number: true,
      paystack_subaccount_code: true,
      flutterwave_subaccount_id: true,
      user: { select: { phone: true, email: true } },
    },
  });

  if (!vendor?.bank_code || !vendor.bank_name || !vendor.account_number) return;

  const bank: SubaccountBankDetails = {
    bankCode: vendor.bank_code,
    bankName: vendor.bank_name,
    accountNumber: vendor.account_number,
    businessName: vendor.business_name,
    businessMobile: vendor.user.phone,
    businessEmail: vendor.user.email,
  };

  const { activeProcessor } = await getSetting("payment_config");
  const data: Prisma.vendor_profileUpdateInput = {};

  if (activeProcessor === "paystack") {
    if (vendor.paystack_subaccount_code) {
      await paystackService.updateSubaccount(vendor.paystack_subaccount_code, bank);
    } else {
      const code = await paystackService.createSubaccount(bank);
      if (code) data.paystack_subaccount_code = code;
    }
  } else if (vendor.flutterwave_subaccount_id) {
    await flutterwaveService.updateSubaccount(vendor.flutterwave_subaccount_id, bank);
  } else {
    const id = await flutterwaveService.createSubaccount(bank);
    if (id) data.flutterwave_subaccount_id = id;
  }

  if (Object.keys(data).length > 0) {
    await db.vendor_profile.update({ where: { user_id: vendorId }, data });
  }
}
