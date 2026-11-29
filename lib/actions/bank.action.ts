"use server";

import { getSetting } from "@/lib/settings";
import { PAYMENT_PROCESSORS } from "@/lib/payment-processors";
import type { Bank } from "@/lib/payment-processors";

export type VerifiedAccount = {
  accountNumber: string;
  accountName: string;
};

async function activeProcessor() {
  const { activeProcessor } = await getSetting("payment_config");
  return PAYMENT_PROCESSORS[activeProcessor];
}

export async function getBanks(): Promise<{ banks?: Bank[]; error?: string }> {
  const banks = await (await activeProcessor()).listBanks();
  if (!banks) return { error: "Failed to fetch banks. Please try again." };
  return { banks };
}

export async function verifyBankAccount(
  accountNumber: string,
  bankCode: string,
): Promise<{ account?: VerifiedAccount; error?: string }> {
  if (!/^\d{10}$/.test(accountNumber)) {
    return { error: "Account number must be exactly 10 digits." };
  }

  const result = await (await activeProcessor()).resolveAccount(accountNumber, bankCode);
  if ("error" in result) return { error: result.error };
  return { account: result };
}
