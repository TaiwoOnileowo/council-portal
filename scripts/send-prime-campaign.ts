/**
 * Sends the Prime launch email to every address in a CSV as a SendPulse
 * campaign: uploads the list to a new address book, then creates a campaign
 * on it. SendPulse handles throttling and adds the unsubscribe link.
 *
 * The CSV needs an "email" column. A "name" column is used for the greeting
 * only when the school email (first initial + surname) confirms which word
 * is the first name; everyone else gets "Hi there". Recipients are ordered with non-school
 * addresses first (school inboxes filter harder), so --offset/--limit pick
 * stable batches across runs.
 *
 * Dry-run by default (checks the CSV and sender, writes an HTML preview).
 * --test sends the same email to one address over SMTP, with no campaign.
 *
 *   npx tsx scripts/send-prime-campaign.ts --test you@example.com [--name Ada]
 *   npx tsx scripts/send-prime-campaign.ts users.csv          # dry run
 *   npx tsx scripts/send-prime-campaign.ts users.csv --send   # send for real
 *   npx tsx scripts/send-prime-campaign.ts users.csv --limit 1000 --offset 1000 --send
 *
 * --smtp sends each email individually over SMTP instead of creating a
 * campaign (for plans without campaigns). Sent addresses are appended to
 * <file.csv>.<subject>.sent.log and skipped on re-runs, so an interrupted
 * send resumes.
 * --per-hour N paces SMTP sends (default 45, under SendPulse's 50/hour cap).
 * --until HH:MM stops SMTP sends at that Lagos time.
 *
 * --book <id> creates the campaign on an existing address book, e.g. to
 * re-send to a list that was already emailed. Pass the CSV too and the
 * list's addresses are added to that CSV's sent log, so SMTP runs for the
 * same subject skip them.
 *
 * --exclude-log <file> skips addresses listed in an older sent log.
 *
 * --account SHOPSICAL uses SHOPSICAL_SENDPULSE_USER_ID/SECRET instead of the
 * default SendPulse account; --from overrides SENDPULSE_FROM_EMAIL.
 */
import "dotenv/config";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "fs";
import { getAccessToken } from "@/lib/sendpulse";
import { redis } from "@/lib/redis";

const args = process.argv.slice(2);
const flagValue = (flag: string) => {
  const i = args.indexOf(flag);
  return i === -1 ? undefined : args[i + 1];
};
const SEND = args.includes("--send");
const SMTP = args.includes("--smtp");
const BOOK = flagValue("--book");
const EXCLUDE_LOG = flagValue("--exclude-log");
const PER_HOUR = Number(flagValue("--per-hour") ?? 45);
const UNTIL = flagValue("--until");
const TEST_EMAIL = flagValue("--test");
const TEST_NAME = flagValue("--name") ?? "there";
const ACCOUNT = flagValue("--account");
const FROM_EMAIL = flagValue("--from");
const OFFSET = Number(flagValue("--offset") ?? 0);
const LIMIT = flagValue("--limit") === undefined ? Infinity : Number(flagValue("--limit"));
const flagValues = new Set([
  TEST_EMAIL,
  flagValue("--name"),
  ACCOUNT,
  FROM_EMAIL,
  flagValue("--offset"),
  flagValue("--limit"),
  BOOK,
  EXCLUDE_LOG,
  flagValue("--per-hour"),
  UNTIL,
]);
const csvPath = args.find((arg) => !arg.startsWith("--") && !flagValues.has(arg));

const SUBJECT = "Black Friday: 10% off every Caf meal on Prime today";
const SUBJECT_SLUG = SUBJECT.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sentLogPath = csvPath ? `${csvPath}.${SUBJECT_SLUG}.sent.log` : undefined;
const CAMPAIGN_NAME = `Prime launch ${new Date().toISOString().slice(0, 16).replace("T", " ")}`;
const ORDER_URL = "https://t.me/orderfromprimebot";
const PROMO_CODE = "WELCOMETOPRIME";
const LOGO_URL = "";
const UPLOAD_CHUNK = 500;
const MAX_CONSECUTIVE_FAILURES = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SCHOOL_DOMAIN = "stu.cu.edu.ng";

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((f) => f.trim()));
}

function titleCase(word: string) {
  return word.toLowerCase().replace(/(^|[-'])([a-z])/g, (_, sep, c) => sep + c.toUpperCase());
}

function schoolFirstName(fullName: string, email: string) {
  if (!email.endsWith(`@${SCHOOL_DOMAIN}`)) return undefined;
  const local = email.split("@")[0].split(".")[0].replace(/[^a-z]/g, "");
  const words = fullName.split(/\s+/).filter(Boolean);
  const clean = words.map((w) => w.toLowerCase().replace(/[^a-z]/g, ""));

  const surname = clean.findIndex((w) => w && w === local.slice(1));
  if (surname === -1) return undefined;
  const candidates = clean.flatMap((w, i) => (i !== surname && w[0] === local[0] ? [i] : []));
  return candidates.length === 1 ? titleCase(words[candidates[0]]) : undefined;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function loadRecipients(path: string) {
  const [header, ...rows] = parseCsv(readFileSync(path, "utf8").replace(/^﻿/, ""));
  const columns = header.map((h) => h.trim().toLowerCase());

  const emailCol = columns.findIndex((c) => c.includes("email"));
  if (emailCol === -1) throw new Error(`No email column in CSV header: ${header.join(", ")}`);
  const nameCol = columns.indexOf("name");
  const names = new Map<string, string>();
  const invalid: string[] = [];
  let duplicates = 0;

  for (const row of rows) {
    const email = (row[emailCol] ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      invalid.push(row[emailCol] ?? "");
      continue;
    }
    if (names.has(email)) {
      duplicates++;
      continue;
    }
    names.set(email, (nameCol === -1 ? undefined : schoolFirstName(row[nameCol] ?? "", email)) ?? "there");
  }

  const isSchool = (email: string) => email.endsWith(`@${SCHOOL_DOMAIN}`);
  const all = [...names.keys()].sort((a, b) => Number(isSchool(a)) - Number(isSchool(b)));
  const recipients = all.slice(OFFSET, OFFSET + LIMIT);

  return { total: all.length, recipients, names, invalid, duplicates, isSchool };
}

const MAROON = "#111111";
const CREAM = "#E6C766";

const brandHeader = LOGO_URL
  ? `<td bgcolor="${MAROON}" style="background:${MAROON};padding:0;line-height:0;">
                <img src="${LOGO_URL}" width="520" alt="Prime" style="display:block;border:0;width:100%;max-width:520px;height:auto;" />
              </td>`
  : `<td align="center" bgcolor="${MAROON}" style="background:${MAROON};padding:28px 24px;">
                <span style="font-size:40px;font-weight:900;font-style:italic;letter-spacing:-1px;color:${CREAM};">Prime</span>
                <div style="margin-top:6px;font-size:28px;font-weight:900;letter-spacing:2px;color:#ffffff;">BLACK <span style="color:${CREAM};">FRIDAY</span></div>
              </td>`;

const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f6efe9;font-family:Arial,Helvetica,sans-serif;color:#2a0a0e;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f6efe9" style="background:#f6efe9;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;border-radius:14px;overflow:hidden;">
            <tr>
              ${brandHeader}
            </tr>
            <tr>
              <td bgcolor="#ffffff" style="background:#ffffff;padding:32px 28px;font-size:16px;line-height:1.6;">
                <p style="margin:0 0 16px;">Hi {{name}},</p>
                <p style="margin:0 0 16px;font-size:20px;font-weight:bold;line-height:1.3;color:${MAROON};">
                  Prime Black Friday is here! 🥳
                </p>
                <p style="margin:0 0 16px;">
                  Time to redeem all the free food, discounts, free delivery and gifts you won. <strong>Everything expires today.</strong>
                </p>
                <p style="margin:0 0 24px;">
                  And there's more: <strong>10% off every single meal on Prime today.</strong>
                </p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">
                  <tr>
                      <td width="50%" align="center" bgcolor="${CREAM}" style="background:${CREAM};border:2px solid ${MAROON};border-radius:10px;padding:16px 8px;">
                        <div style="font-size:14px;color:${MAROON};">Yamarita</div>
                        <div style="font-size:24px;font-weight:bold;color:${MAROON};margin-top:6px;">₦1,980</div>
                      </td>
                      <td width="12" style="width:12px;">&nbsp;</td>
                      <td width="50%" align="center" bgcolor="${CREAM}" style="background:${CREAM};border:2px solid ${MAROON};border-radius:10px;padding:16px 8px;">
                        <div style="font-size:14px;color:${MAROON};">Grandpa Chips</div>
                        <div style="font-size:24px;font-weight:bold;color:${MAROON};margin-top:6px;">₦1,350</div>
                      </td>
                  </tr>
                </table>
                <p style="margin:0 0 16px;text-align:center;">Suya and everything else: <strong>10% off</strong></p>
                <p style="margin:0 0 16px;">Didn't spin the wheel? This one's for you too 😂</p>
                <p style="margin:0 0 24px;text-align:center;font-weight:bold;">All vendors. All meals. 10% off.</p>
                <p style="margin:0;text-align:center;">
                  <a href="${ORDER_URL}" style="display:inline-block;padding:14px 28px;background:${MAROON};color:${CREAM};text-decoration:none;border-radius:8px;font-weight:bold;">
                    Order on Telegram
                  </a>
                </p>
                <p style="margin:12px 0 0;text-align:center;font-size:14px;color:#71717a;">
                  Or search <strong style="color:${MAROON};">@orderfromprimebot</strong> on Telegram
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

const text = `Hi {{name}},

Prime Black Friday is here! 🥳

Time to redeem all the free food, discounts, free delivery and gifts you won. Everything expires today.

And there's more: 10% off every single meal on Prime today.

- Yamarita for just ₦1,980
- Grandpa Chips for just ₦1,350
- Suya and everything else at 10% off

Didn't spin the wheel? This one's for you too 😂

All vendors. All meals. 10% off.

Order on Telegram: ${ORDER_URL}
Or search @orderfromprimebot on Telegram.
`;

async function sp<T>(token: string, path: string, body?: unknown): Promise<T> {
  const method = body === undefined ? "GET" : "POST";
  const res = await fetch(`https://api.sendpulse.com${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`${method} ${path} failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data as T;
}

async function waitForBook(token: string, bookId: number, expected: number) {
  const deadline = Date.now() + 5 * 60_000;
  while (Date.now() < deadline) {
    const [info] = await sp<{ all_email_qty?: number }[]>(token, `/addressbooks/${bookId}`);
    const count = info?.all_email_qty ?? 0;
    console.log(`Address book has ${count}/${expected} emails`);
    if (count >= expected) return;
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`Address book ${bookId} did not fill within 5 minutes`);
}

async function accessToken(): Promise<string> {
  if (!ACCOUNT) return getAccessToken();

  const res = await fetch("https://api.sendpulse.com/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: process.env[`${ACCOUNT}_SENDPULSE_USER_ID`],
      client_secret: process.env[`${ACCOUNT}_SENDPULSE_SECRET`],
    }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error(`Failed to obtain SendPulse token for ${ACCOUNT}`);
  return data.access_token as string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sendViaSmtp(
  fromName: string,
  fromEmail: string,
  recipients: string[],
  names: Map<string, string>,
  logPath: string,
) {
  const alreadySent = new Set(
    existsSync(logPath) ? readFileSync(logPath, "utf8").split("\n").filter(Boolean) : [],
  );
  const pending = recipients.filter((email) => !alreadySent.has(email));
  console.log(`\nSMTP send: ${pending.length} to go, ${recipients.length - pending.length} already sent (${logPath})`);
  console.log(`Pacing: ${PER_HOUR}/hour, about ${Math.ceil(pending.length / PER_HOUR)}h total`);

  const bodyFor = (email: string) => {
    const name = names.get(email) ?? "there";
    return {
      html: Buffer.from(html.replaceAll("{{name}}", escapeHtml(name))).toString("base64"),
      text: text.replaceAll("{{name}}", name),
      subject: SUBJECT,
      from: { name: fromName, email: fromEmail },
    };
  };

  let token = await accessToken();
  let tokenAt = Date.now();
  let sent = 0;
  let failures = 0;

  let networkRetries = 0;

  for (let i = 0; i < pending.length; ) {
    const email = pending[i];
    const lagosTime = new Date().toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour12: false }).slice(0, 5);
    if (UNTIL && lagosTime >= UNTIL) {
      console.log(`\nReached --until ${UNTIL} (Lagos time). Stopping; re-run to continue.`);
      break;
    }

    try {
      if (Date.now() - tokenAt > 30 * 60_000) {
        token = await accessToken();
        tokenAt = Date.now();
      }
      await sp(token, "/smtp/emails", { email: { ...bodyFor(email), to: [{ email }] } });
      appendFileSync(logPath, `${email}\n`);
      sent++;
      failures = 0;
      networkRetries = 0;
      i++;
      if (sent % 50 === 0) console.log(`Sent ${sent}/${pending.length}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("fetch failed") && networkRetries < 60) {
        networkRetries++;
        console.error(`Network error at ${email}, retrying in 1 minute (${networkRetries}/60)`);
        await sleep(60_000);
        continue;
      }
      if (message.includes("(429)")) {
        console.error(`Rate limited at ${email}, waiting 5 minutes before retrying it`);
        await sleep(5 * 60_000);
        continue;
      }

      failures++;
      console.error(`Failed ${email}: ${message}`);
      if (failures >= MAX_CONSECUTIVE_FAILURES) {
        throw new Error(`Stopping after ${failures} consecutive failures. Re-run to resume.`);
      }
      if (message.includes("(401)")) {
        if (!ACCOUNT) await redis.del("sendpulse:access_token");
        token = await accessToken();
        tokenAt = Date.now();
        continue;
      }
      i++;
    }

    await sleep(3_600_000 / PER_HOUR);
  }

  console.log(`\nDone. Sent ${sent} this run.`);
}

async function sendTest(fromName: string, fromEmail: string, to: string) {
  if (!EMAIL_RE.test(to)) throw new Error(`Invalid test email: ${to}`);
  const token = await accessToken();
  await sp(token, "/smtp/emails", {
    email: {
      html: Buffer.from(html.replaceAll("{{name}}", TEST_NAME)).toString("base64"),
      text: text.replaceAll("{{name}}", TEST_NAME),
      subject: SUBJECT,
      from: { name: fromName, email: fromEmail },
      to: [{ name: TEST_NAME, email: to }],
    },
  });
  console.log(`Test email sent to ${to} via SMTP (subject: ${SUBJECT})`);
}

async function bookEmails(token: string, bookId: number) {
  const emails: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await sp<{ email: string }[]>(token, `/addressbooks/${bookId}/emails?limit=100&offset=${offset}`);
    if (!Array.isArray(page) || !page.length) return emails;
    emails.push(...page.map((e) => e.email.toLowerCase()));
  }
}

async function verifySender(token: string, fromName: string, fromEmail: string) {
  const senders = await sp<{ email: string; status?: string }[]>(token, "/senders");
  const sender = Array.isArray(senders)
    ? senders.find((s) => s.email?.toLowerCase() === fromEmail.toLowerCase())
    : undefined;
  if (!sender) {
    throw new Error(`${fromEmail} is not a sender on this SendPulse account. Add and verify it in SendPulse first.`);
  }
  console.log(`Sender: ${fromName} <${fromEmail}> (${sender.status ?? "unknown status"})`);
  console.log(`Subject: ${SUBJECT}`);
}

async function createCampaign(
  token: string,
  listId: number,
  fromName: string,
  fromEmail: string,
  personalized: boolean,
) {
  const campaign = await sp<Record<string, unknown>>(token, "/campaigns", {
    sender_name: fromName,
    sender_email: fromEmail,
    subject: SUBJECT,
    body: Buffer.from(personalized ? html : html.replaceAll("{{name}}", "there")).toString("base64"),
    list_id: listId,
    name: CAMPAIGN_NAME,
  });
  console.log("\nCampaign created:", campaign);
}

async function main() {
  const fromEmail = FROM_EMAIL ?? process.env.SENDPULSE_FROM_EMAIL;
  const fromName = process.env.SENDPULSE_FROM_NAME ?? "Prime";
  if (!fromEmail) throw new Error("SENDPULSE_FROM_EMAIL is not set");

  if (TEST_EMAIL) return sendTest(fromName, fromEmail, TEST_EMAIL);

  if (BOOK) {
    const token = await accessToken();
    await verifySender(token, fromName, fromEmail);
    const [info] = await sp<{ name: string; all_email_qty: number }[]>(token, `/addressbooks/${BOOK}`);
    console.log(`Address book ${BOOK}: "${info?.name}", ${info?.all_email_qty} emails`);
    if (!SEND) return console.log("\nDry run. Re-run with --send to create the campaign.");
    await createCampaign(token, Number(BOOK), fromName, fromEmail, false);
    if (sentLogPath) {
      const emails = await bookEmails(token, Number(BOOK));
      appendFileSync(sentLogPath, emails.map((email) => `${email}\n`).join(""));
      console.log(`Added ${emails.length} list addresses to ${sentLogPath}`);
    }
    return;
  }

  if (!csvPath) {
    console.error(
      "Usage: npx tsx scripts/send-prime-campaign.ts <file.csv> [--offset N] [--limit N] [--smtp [--per-hour N]] [--send] | --book <id> [--send] | --test <email> [--name <name>]",
    );
    process.exit(1);
  }

  const loaded = loadRecipients(csvPath);
  const { total, names, invalid, duplicates, isSchool } = loaded;
  const excluded = new Set(
    EXCLUDE_LOG ? readFileSync(EXCLUDE_LOG, "utf8").split("\n").filter(Boolean) : [],
  );
  const recipients = loaded.recipients.filter((email) => !excluded.has(email));
  if (EXCLUDE_LOG) console.log(`Excluded ${loaded.recipients.length - recipients.length} already in ${EXCLUDE_LOG}`);
  const school = recipients.filter(isSchool).length;
  const named = recipients.filter((email) => names.get(email) !== "there").length;
  console.log(`Valid unique addresses: ${total}`);
  console.log(`Skipped: ${invalid.length} invalid, ${duplicates} duplicate`);
  console.log(
    `This batch: ${recipients.length} (rows ${OFFSET + 1}-${OFFSET + recipients.length}), ${recipients.length - school} personal, ${school} @${SCHOOL_DOMAIN}`,
  );
  console.log(`Greeting: ${named} by first name, ${recipients.length - named} "Hi there"`);
  if (invalid.length) console.log(`  Invalid: ${invalid.slice(0, 10).join(", ")}${invalid.length > 10 ? ", ..." : ""}`);
  if (!recipients.length) throw new Error("No valid recipients");

  const token = await accessToken();
  await verifySender(token, fromName, fromEmail);

  if (SEND && SMTP) return sendViaSmtp(fromName, fromEmail, recipients, names, sentLogPath!);

  if (!SEND) {
    const previewPath = `${csvPath}.preview.html`;
    writeFileSync(previewPath, html.replaceAll("{{name}}", "there"));
    console.log(`\nDry run. Preview written to ${previewPath}`);
    console.log("Re-run with --send to create the campaign.");
    return;
  }

  const book = await sp<{ id: number }>(token, "/addressbooks", { bookName: CAMPAIGN_NAME });
  console.log(`\nCreated address book ${book.id}`);

  for (let i = 0; i < recipients.length; i += UPLOAD_CHUNK) {
    const chunk = recipients.slice(i, i + UPLOAD_CHUNK);
    await sp(token, `/addressbooks/${book.id}/emails`, {
      emails: chunk.map((email) => ({ email, variables: { name: names.get(email) ?? "there" } })),
    });
    console.log(`Uploaded ${Math.min(i + UPLOAD_CHUNK, recipients.length)}/${recipients.length}`);
  }

  await waitForBook(token, book.id, recipients.length);
  await createCampaign(token, book.id, fromName, fromEmail, true);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
