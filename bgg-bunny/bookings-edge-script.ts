/**
 * Bookings API - Bunny Edge Script
 * 
 * Manages table bookings stored in Bunny Database.
 * Payment processing is handled by the separate Payments Worker.
 * 
 * Environment Variables (configured in Bunny Dashboard):
 *   - BUNNY_DATABASE_URL: Database connection URL
 *   - BUNNY_DATABASE_AUTH_TOKEN: Database access token
 *   - EMAIL_API_URL: URL of the DiceBastionEmails edge script (e.g., https://dicebastionemails-xxxxx.bunny.run/send)
 *   - WORKER_API_URL: Cloudflare worker base URL for membership verification (default https://dicebastion.com/api — do NOT use the workers.dev subdomain, it 404s)
 *   - PAYMENTS_API_URL: Payments worker base URL (SumUp checkouts)
 *   - INTERNAL_SECRET: Shared secret for payments worker internal routes
 * 
 * API Endpoints:
 *   GET    /api/bookings/table-types    - Get available table types
 *   POST   /api/bookings                - Create new booking
 *   GET    /api/bookings/confirm/:ref   - Confirm booking after payment
 *   GET    /api/bookings/user/:email    - Get user's bookings
 */

/// <reference types="@bunny.net/edgescript-sdk" />

import * as BunnySDK from "@bunny.net/edgescript-sdk";
import { createClient } from "@libsql/client/web";

// Initialize libSQL client with Bunny Database credentials
const client = createClient({
  url: process.env.BUNNY_DATABASE_URL,
  authToken: process.env.BUNNY_DATABASE_AUTH_TOKEN,
});

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Session-Token",
};

const BOOKING_TZ = "Europe/Gibraltar";
const SAME_DAY_MEMBER_REQUIRED_MESSAGE =
  "Same-day bookings are for club members. Please log in or register, then take out a membership to book a table for today.";

function getGibraltarNow(): { dateStr: string; minutesSinceMidnight: number } {
  const now = new Date();
  const dateStr = now.toLocaleDateString("en-CA", { timeZone: BOOKING_TZ });
  const timeStr = now.toLocaleTimeString("en-GB", {
    timeZone: BOOKING_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const [hours, minutes] = timeStr.split(":").map((part) => parseInt(part, 10));
  return { dateStr, minutesSinceMidnight: hours * 60 + (minutes || 0) };
}

function parseTimeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map((part) => parseInt(part, 10));
  return hours * 60 + (minutes || 0);
}

const VALID_WEEKDAYS = new Set([
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]);

type DayHourRule = {
  days: string[];
  start_hour?: number;
  end_hour?: number;
};

type BookingScheduleConfig = {
  maxBookings: number;
  startHour: number;
  endHour: number;
  slotDuration: number;
  dayHourRules: DayHourRule[];
};

function parseDayHourRules(raw: unknown): DayHourRule[] {
  if (raw == null || raw === "") return [];
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      console.error("Invalid day_hour_rules JSON");
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  const rules: DayHourRule[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const record = item as { days?: unknown; start_hour?: unknown; end_hour?: unknown };
    const days = Array.isArray(record.days)
      ? record.days.filter((d): d is string => typeof d === "string" && VALID_WEEKDAYS.has(d))
      : [];
    if (!days.length) continue;

    const rule: DayHourRule = { days };
    if (record.start_hour != null) {
      const hour = Number(record.start_hour);
      if (Number.isInteger(hour) && hour >= 0 && hour <= 23) {
        rule.start_hour = hour;
      }
    }
    if (record.end_hour != null) {
      const hour = Number(record.end_hour);
      if (Number.isInteger(hour) && hour >= 1 && hour <= 24) {
        rule.end_hour = hour;
      }
    }
    rules.push(rule);
  }
  return rules;
}

function getWeekdayName(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map((part) => parseInt(part, 10));
  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return noonUtc.toLocaleDateString("en-US", { weekday: "long", timeZone: BOOKING_TZ });
}

function getEffectiveHoursForDate(
  dateStr: string,
  globalStart: number,
  globalEnd: number,
  rules: DayHourRule[]
): { startHour: number; endHour: number } {
  const weekday = getWeekdayName(dateStr);
  let startHour = globalStart;
  let endHour = globalEnd;

  for (const rule of rules) {
    if (!rule.days.includes(weekday)) continue;
    if (rule.start_hour != null) {
      startHour = Math.max(startHour, rule.start_hour);
    }
    if (rule.end_hour != null) {
      endHour = Math.min(endHour, rule.end_hour);
    }
  }

  return { startHour, endHour };
}

function slotWithinEffectiveHours(
  startTime: string,
  endTime: string,
  startHour: number,
  endHour: number
): boolean {
  const startMinutes = parseTimeToMinutes(startTime);
  const endMinutes = parseTimeToMinutes(endTime);
  return startMinutes >= startHour * 60 && endMinutes <= endHour * 60;
}

async function loadBookingConfig(): Promise<BookingScheduleConfig> {
  const configResult = await client.execute(
    "SELECT max_bookings, start_hour, end_hour, slot_duration_hours, day_hour_rules FROM booking_config WHERE id = 1"
  );
  const config = configResult.rows[0] || {};
  return {
    maxBookings: Number(config.max_bookings || 4),
    startHour: Number(config.start_hour || 10),
    endHour: Number(config.end_hour || 22),
    slotDuration: Number(config.slot_duration_hours || 3),
    dayHourRules: parseDayHourRules(config.day_hour_rules),
  };
}

// Canonical main-worker base: the workers.dev subdomain currently 404s
// (error 1042), while dicebastion.com/api/* is the live route — the same
// base the frontend uses (see static/js/utils.js). Never fail closed on a
// dead base URL: a non-OK response or network error falls through to the
// next candidate instead of reporting every member as inactive.
const DEFAULT_WORKER_API_URL = "https://dicebastion.com/api";

function workerApiCandidates(): string[] {
  const configured = (process.env.WORKER_API_URL || "").replace(/\/+$/, "");
  return [...new Set([configured, DEFAULT_WORKER_API_URL].filter(Boolean))];
}

async function checkActiveMembership(email: string): Promise<boolean> {
  for (const workerUrl of workerApiCandidates()) {
    try {
      const res = await fetch(
        `${workerUrl}/membership/status?email=${encodeURIComponent(email)}&_=${Date.now()}`,
        { headers: { Accept: "application/json" } }
      );
      if (!res.ok) {
        console.error(`Membership check via ${workerUrl} failed: HTTP ${res.status}`);
        continue;
      }
      const data = (await res.json()) as { active?: boolean };
      return !!data.active;
    } catch (error) {
      console.error(`Membership check via ${workerUrl} failed:`, error);
    }
  }
  return false;
}

const SUPER_ADMIN_USER_ID = 1;
const SUPER_ADMIN_EMAIL = "ncalamaro@gmail.com";
/** Blocks created from the event editor carry this reason prefix (see admin event sync). */
const EVENT_BLOCK_REASON_PREFIX = "Event #";

type VerifiedAdmin = { id: number; email: string };

function getRequestSessionToken(request: Request): string {
  const auth = request.headers.get("Authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return (request.headers.get("X-Session-Token") || "").trim();
}

/**
 * Verify an admin session token against the main worker (/admin/verify, which
 * requires is_admin = 1). Returns the admin user, or null when the token is
 * missing, expired, or belongs to a non-admin.
 */
async function verifyAdminSession(token: string): Promise<VerifiedAdmin | null> {
  if (!token) return null;
  for (const workerUrl of workerApiCandidates()) {
    try {
      const res = await fetch(`${workerUrl}/admin/verify`, {
        headers: { "X-Session-Token": token, Accept: "application/json" },
      });
      if (!res.ok) continue;
      const data = (await res.json()) as { user?: { id?: number; email?: string } };
      if (data.user && data.user.id != null) {
        return { id: Number(data.user.id), email: String(data.user.email || "") };
      }
    } catch (error) {
      console.error(`Admin session verify via ${workerUrl} failed:`, error);
    }
  }
  return null;
}

function isSuperAdmin(user: VerifiedAdmin): boolean {
  return (
    user.id === SUPER_ADMIN_USER_ID ||
    user.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL
  );
}

/**
 * Verify the request carries a valid admin session. Returns the admin user,
 * or a 401 Response that the route must return immediately.
 */
async function adminGate(request: Request): Promise<VerifiedAdmin | Response> {
  const admin = await verifyAdminSession(getRequestSessionToken(request));
  return admin ?? jsonResponse({ error: "Admin authentication required" }, 401);
}

function validateBookingAdvance(params: {
  bookingDate: string;
  startTime: string;
  isMember: boolean;
}): { ok: true } | { ok: false; error: string; message: string } {
  const { dateStr: todayStr, minutesSinceMidnight } = getGibraltarNow();

  if (params.bookingDate < todayStr) {
    return {
      ok: false,
      error: "past_date",
      message: "Cannot book dates in the past.",
    };
  }

  if (params.bookingDate === todayStr) {
    if (!params.isMember) {
      return {
        ok: false,
        error: "same_day_not_allowed",
        message: SAME_DAY_MEMBER_REQUIRED_MESSAGE,
      };
    }

    if (parseTimeToMinutes(params.startTime) <= minutesSinceMidnight) {
      return {
        ok: false,
        error: "past_slot",
        message: "That time slot has already started. Please choose a later slot.",
      };
    }
  }

  return { ok: true };
}

function isCheckoutPaid(payment: Record<string, unknown> | null | undefined): boolean {
  if (!payment) return false;
  const status = payment.status as string | undefined;
  if (status === "PAID" || status === "SUCCESSFUL") return true;
  const transactions = payment.transactions;
  if (Array.isArray(transactions)) {
    return transactions.some(
      (tx) =>
        tx &&
        typeof tx === "object" &&
        ((tx as { status?: string }).status === "SUCCESSFUL" ||
          (tx as { status?: string }).status === "PAID")
    );
  }
  return false;
}

async function callPaymentsWorker(
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const paymentsApiUrl = (
    process.env.PAYMENTS_API_URL || "https://dicebastion-payments.ncalamaro.workers.dev"
  ).replace(/\/+$/, "");
  const internalSecret = process.env.INTERNAL_SECRET;
  if (!internalSecret) {
    throw new Error("INTERNAL_SECRET not configured");
  }
  return fetch(`${paymentsApiUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Secret": internalSecret,
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

async function fetchPayment(checkoutId: string): Promise<Record<string, unknown>> {
  const res = await callPaymentsWorker(`/internal/payment/${encodeURIComponent(checkoutId)}`, {
    method: "GET",
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(data.error || "Failed to fetch payment"));
  }
  return data;
}

async function fetchPaymentByReference(
  orderRef: string
): Promise<Record<string, unknown> | null> {
  const res = await callPaymentsWorker(
    `/internal/payment-by-reference/${encodeURIComponent(orderRef)}`,
    { method: "GET" }
  );
  const data = (await res.json()) as Record<string, unknown>;
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(String(data.error || "Failed to fetch payment"));
  }
  return data;
}

type TableTypePrices = { member_price: number; non_member_price: number };

async function getTableTypePrices(tableTypeId: number): Promise<TableTypePrices | null> {
  const result = await client.execute({
    sql: "SELECT member_price, non_member_price FROM booking_table_types WHERE id = ? AND active = 1",
    args: [tableTypeId],
  });
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
  return {
    member_price: Number(row.member_price),
    non_member_price: Number(row.non_member_price),
  };
}

/** True when this member already has a member-priced booking in the same session (time slot) on this date. */
async function memberHasUsedBenefitInSlot(
  userEmail: string,
  bookingDate: string,
  startTime: string,
  endTime: string
): Promise<boolean> {
  const result = await client.execute({
    sql: `SELECT COUNT(*) as count FROM bookings
          WHERE LOWER(user_email) = LOWER(?)
          AND booking_date = ?
          AND start_time = ?
          AND end_time = ?
          AND is_member_booking = 1
          AND status != 'cancelled'`,
    args: [userEmail, bookingDate, startTime, endTime],
  });
  return Number(result.rows[0]?.count || 0) > 0;
}

type ResolvedBookingPricing = {
  amount: number;
  usesMemberBenefit: boolean;
};

async function resolveBookingPricing(
  tableTypeId: number,
  userEmail: string | null | undefined,
  bookingDate: string,
  startTime: string,
  endTime: string
): Promise<ResolvedBookingPricing | null> {
  const prices = await getTableTypePrices(tableTypeId);
  if (!prices) return null;

  const isMember = userEmail ? await checkActiveMembership(userEmail) : false;
  if (!isMember) {
    return { amount: prices.non_member_price, usesMemberBenefit: false };
  }

  const benefitUsed = await memberHasUsedBenefitInSlot(
    userEmail!,
    bookingDate,
    startTime,
    endTime
  );
  if (benefitUsed) {
    return { amount: prices.non_member_price, usesMemberBenefit: false };
  }

  return { amount: prices.member_price, usesMemberBenefit: true };
}

/**
 * Helper function to create JSON responses
 */
function jsonResponse(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

/** Normalize HH:MM or HH:MM:SS to HH:MM for consistent comparison */
function normalizeTime(time: string): string {
  return time.slice(0, 5);
}

/** Midnight (00:00) as a block end time means end-of-day, not start-of-day */
function blockEndForCompare(endTime: string): string {
  const normalized = normalizeTime(endTime);
  return normalized === "00:00" ? "24:00" : normalized;
}

/** Return true if a booking slot overlaps a time block */
function slotOverlapsBlock(
  slotStart: string,
  slotEnd: string,
  blockStart: string,
  blockEnd: string
): boolean {
  const sStart = normalizeTime(slotStart);
  const sEnd = normalizeTime(slotEnd);
  const bStart = normalizeTime(blockStart);
  const bEnd = blockEndForCompare(blockEnd);
  return bStart < sEnd && bEnd > sStart;
}

/** Check whether a proposed booking overlaps any block on the given date */
async function isBookingBlocked(
  bookingDate: string,
  startTime: string,
  endTime: string
): Promise<boolean> {
  const blocksResult = await client.execute({
    sql: `SELECT start_time, end_time FROM booking_blocks WHERE block_date = ?`,
    args: [bookingDate],
  });

  return blocksResult.rows.some((block) =>
    slotOverlapsBlock(
      startTime,
      endTime,
      String(block.start_time),
      String(block.end_time)
    )
  );
}

/**
 * Replace template placeholders with actual values
 */
function replacePlaceholders(template: string, data: Record<string, any>): string {
  let result = template;
  for (const [key, value] of Object.entries(data)) {
    const placeholder = new RegExp(`{{${key}}}`, 'g');
    result = result.replace(placeholder, String(value ?? ''));
  }
  return result;
}

/**
 * Send booking confirmation email
 */
async function sendBookingConfirmationEmail(params: {
  userEmail: string;
  userName: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  tableTypeId: number;
  amountPaid: number;
}): Promise<void> {
  const { userEmail, userName, bookingDate, startTime, endTime, tableTypeId, amountPaid } = params;
  
  try {
    // Fetch email template from database
    const templateResult = await client.execute({
      sql: `SELECT subject, body_html, body_text, from_email, from_name 
            FROM email_templates 
            WHERE template_key = ? AND active = 1`,
      args: ['booking_confirmation'],
    });

    if (templateResult.rows.length === 0) {
      console.error('Email template not found: booking_confirmation');
      return;
    }

    // Get table type name
    const tableTypeResult = await client.execute({
      sql: "SELECT name FROM booking_table_types WHERE id = ?",
      args: [tableTypeId],
    });
    
    const tableTypeName = tableTypeResult.rows[0]?.name || 'Table';
    const template = templateResult.rows[0];

    // Prepare template data
    const templateData = {
      user_name: userName,
      table_type_name: tableTypeName,
      booking_date: bookingDate,
      start_time: startTime,
      end_time: endTime,
      amount_paid: amountPaid.toFixed(2),
    };

    // Replace placeholders in subject and body
    const subject = replacePlaceholders(String(template.subject), templateData);
    const html = replacePlaceholders(String(template.body_html), templateData);
    const text = template.body_text 
      ? replacePlaceholders(String(template.body_text), templateData)
      : undefined;

    // Send email via DiceBastionEmails edge script
    const emailApiUrl = process.env.EMAIL_API_URL;
    
    if (!emailApiUrl) {
      console.error('EMAIL_API_URL not configured');
      return;
    }
    
    const response = await fetch(emailApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to_email: userEmail,
        to_name: userName,
        from_email: String(template.from_email),
        from_name: String(template.from_name),
        subject,
        html,
        text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Failed to send email:', response.status, errorText);
    }
  } catch (error) {
    console.error('Error in sendBookingConfirmationEmail:', error);
    throw error;
  }
}

/**
 * Send admin notification email when a new booking is created
 */
async function sendAdminBookingNotificationEmail(params: {
  userEmail: string;
  userName: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  tableTypeId: number;
  amountPaid: number;
  orderRef: string;
  isMemberBooking: boolean;
  notes?: string;
}): Promise<void> {
  const { userEmail, userName, bookingDate, startTime, endTime, tableTypeId, amountPaid, orderRef, isMemberBooking, notes } = params;

  try {
    // Get table type name
    const tableTypeResult = await client.execute({
      sql: "SELECT name FROM booking_table_types WHERE id = ?",
      args: [tableTypeId],
    });
    const tableTypeName = String(tableTypeResult.rows[0]?.name || 'Table');

    // Try to fetch email template from database
    const templateResult = await client.execute({
      sql: `SELECT subject, body_html, body_text, from_email, from_name 
            FROM email_templates 
            WHERE template_key = ? AND active = 1`,
      args: ['admin_booking_notification'],
    });

    const templateData = {
      user_name: userName,
      user_email: userEmail,
      table_type_name: tableTypeName,
      booking_date: bookingDate,
      start_time: startTime,
      end_time: endTime,
      amount_paid: amountPaid.toFixed(2),
      order_ref: orderRef,
      is_member: isMemberBooking ? 'Yes' : 'No',
      notes: notes || 'None',
    };

    let subject: string;
    let html: string;
    let text: string | undefined;
    let fromEmail: string;
    let fromName: string;

    if (templateResult.rows.length > 0) {
      // Use database template
      const template = templateResult.rows[0];
      subject = replacePlaceholders(String(template.subject), templateData);
      html = replacePlaceholders(String(template.body_html), templateData);
      text = template.body_text
        ? replacePlaceholders(String(template.body_text), templateData)
        : undefined;
      fromEmail = String(template.from_email);
      fromName = String(template.from_name);
    } else {
      // Fallback to inline template if DB template not found
      console.warn('Email template not found: admin_booking_notification — using fallback');
      fromEmail = 'noreply@dicebastion.com';
      fromName = 'DiceBastion Bookings';
      subject = `New Booking: ${tableTypeName} on ${bookingDate}`;
      html = `
        <h2>New Booking Received</h2>
        <table style="border-collapse:collapse;width:100%;max-width:500px;">
          <tr><td style="padding:6px 12px;font-weight:bold;">Customer</td><td style="padding:6px 12px;">${userName} (${userEmail})</td></tr>
          <tr><td style="padding:6px 12px;font-weight:bold;">Table Type</td><td style="padding:6px 12px;">${tableTypeName}</td></tr>
          <tr><td style="padding:6px 12px;font-weight:bold;">Date</td><td style="padding:6px 12px;">${bookingDate}</td></tr>
          <tr><td style="padding:6px 12px;font-weight:bold;">Time</td><td style="padding:6px 12px;">${startTime} – ${endTime}</td></tr>
          <tr><td style="padding:6px 12px;font-weight:bold;">Amount</td><td style="padding:6px 12px;">£${amountPaid.toFixed(2)}</td></tr>
          <tr><td style="padding:6px 12px;font-weight:bold;">Member Booking</td><td style="padding:6px 12px;">${isMemberBooking ? 'Yes' : 'No'}</td></tr>
          <tr><td style="padding:6px 12px;font-weight:bold;">Order Ref</td><td style="padding:6px 12px;">${orderRef}</td></tr>
          <tr><td style="padding:6px 12px;font-weight:bold;">Notes</td><td style="padding:6px 12px;">${notes || 'None'}</td></tr>
        </table>
      `.trim();
      text = `New Booking Received\nCustomer: ${userName} (${userEmail})\nTable Type: ${tableTypeName}\nDate: ${bookingDate}\nTime: ${startTime} – ${endTime}\nAmount: £${amountPaid.toFixed(2)}\nMember: ${isMemberBooking ? 'Yes' : 'No'}\nOrder Ref: ${orderRef}\nNotes: ${notes || 'None'}`;
    }

    // Send email via DiceBastionEmails edge script
    const emailApiUrl = process.env.EMAIL_API_URL;

    if (!emailApiUrl) {
      console.error('EMAIL_API_URL not configured');
      return;
    }

    const response = await fetch(emailApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to_email: 'admin@dicebastion.com',
        to_name: 'DiceBastion Admin',
        from_email: fromEmail,
        from_name: fromName,
        subject,
        html,
        text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Failed to send admin notification email:', response.status, errorText);
    }
  } catch (error) {
    console.error('Error in sendAdminBookingNotificationEmail:', error);
    // Don't throw — admin notification failure should not block the booking
  }
}

BunnySDK.net.http.serve(async (request: Request) => {
  const url = new URL(request.url);
  const path = url.pathname;

  // Handle CORS preflight
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    // GET /api/bookings/table-types - Get available table types
    if (path === "/api/bookings/table-types" && request.method === "GET") {
      return await getTableTypes();
    }

    // GET /api/bookings/available-slots - Get available time slots for a date/table type
    if (path === "/api/bookings/available-slots" && request.method === "GET") {
      const date = url.searchParams.get('date');
      const tableTypeId = url.searchParams.get('table_type_id');
      const email = url.searchParams.get('email');
      if (!date || !tableTypeId) {
        return jsonResponse({ error: "Missing date or table_type_id parameter" }, 400);
      }
      return await getAvailableSlots(date, parseInt(tableTypeId), email);
    }

    // POST /api/bookings - Create new booking
    if (path === "/api/bookings" && request.method === "POST") {
      return await createBooking(request);
    }

    // PATCH /api/bookings/:id/cancel - Cancel a booking
    if (path.match(/^\/api\/bookings\/\d+\/cancel$/) && request.method === "PATCH") {
      const bookingId = path.split("/")[3];
      return await cancelBooking(parseInt(bookingId));
    }

    // GET /api/bookings/confirm/:ref - Confirm booking after payment
    if (path.match(/^\/api\/bookings\/confirm\/[^/]+$/) && request.method === "GET") {
      const orderRef = path.split("/").pop();
      return await confirmBooking(orderRef!);
    }

    // GET /api/bookings/user/:email - Get user's bookings
    if (path.match(/^\/api\/bookings\/user\/[^/]+$/) && request.method === "GET") {
      const email = decodeURIComponent(path.split("/").pop()!);
      return await getUserBookings(email);
    }

    // GET /api/bookings/all - Get all bookings (admin only)
    if (path === "/api/bookings/all" && request.method === "GET") {
      const gate = await adminGate(request);
      if (gate instanceof Response) return gate;
      return await getAllBookings();
    }

    // GET /api/bookings/recent?days=30&limit=100 - Recently created bookings (admin activity feed)
    if (path === "/api/bookings/recent" && request.method === "GET") {
      const gate = await adminGate(request);
      if (gate instanceof Response) return gate;
      const url = new URL(request.url);
      const days = Math.min(Math.max(parseInt(url.searchParams.get("days") || "30", 10) || 30, 1), 90);
      const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "100", 10) || 100, 1), 200);
      return await getRecentBookings(days, limit);
    }

    // GET /api/bookings/blocks - Get all booking blocks (admin only)
    if (path === "/api/bookings/blocks" && request.method === "GET") {
      const gate = await adminGate(request);
      if (gate instanceof Response) return gate;
      return await getBlockedTimes();
    }

    // POST /api/bookings/blocks - Create a new time block (admin only)
    if (path === "/api/bookings/blocks" && request.method === "POST") {
      const gate = await adminGate(request);
      if (gate instanceof Response) return gate;
      return await createTimeBlock(request);
    }

    // DELETE /api/bookings/blocks/:id - Delete a time block.
    // Manual blocks: super-admin only. Event blocks ("Event #..." reason): any
    // verified admin, because saving an event re-syncs its booking blocks.
    if (path.match(/^\/api\/bookings\/blocks\/\d+$/) && request.method === "DELETE") {
      const blockId = parseInt(path.split("/")[4]);
      return await deleteTimeBlock(request, blockId);
    }

    // GET /api/bookings/config - Booking schedule settings (admin only)
    if (path === "/api/bookings/config" && request.method === "GET") {
      const gate = await adminGate(request);
      if (gate instanceof Response) return gate;
      return await getBookingConfig();
    }

    // PATCH /api/bookings/config - Update booking schedule settings (admin only)
    if (path === "/api/bookings/config" && request.method === "PATCH") {
      const gate = await adminGate(request);
      if (gate instanceof Response) return gate;
      return await updateBookingConfig(request);
    }

    // Default 404
    return jsonResponse({ error: "Not found" }, 404);
  } catch (error) {
    console.error("Error handling request:", error);
    return jsonResponse(
      { 
        error: "Internal server error", 
        details: error instanceof Error ? error.message : String(error) 
      },
      500
    );
  }
});

/**
 * Get all active table types with pricing
 */
async function getTableTypes() {
  try {
    console.log("[bookings] GET /api/bookings/table-types");
    const result = await client.execute(
      `SELECT id, name, member_price, non_member_price, available_days, description
       FROM booking_table_types 
       WHERE active = 1
       ORDER BY name ASC`
    );
    
    return jsonResponse({
      table_types: result.rows.map(row => {
        // Parse available_days, handling malformed JSON
        let availableDays = [];
        try {
          const daysStr = String(row.available_days);
          // Fix double commas and parse
          const fixedJson = daysStr.replace(/,+/g, ',').replace(/,\]/g, ']');
          availableDays = JSON.parse(fixedJson).filter(Boolean); // Remove null/empty values
        } catch (e) {
          console.error('Error parsing available_days:', e);
          availableDays = [];
        }
        
        return {
          id: row.id,
          name: row.name,
          member_price: Number(row.member_price),
          non_member_price: Number(row.non_member_price),
          available_days: availableDays,
          description: row.description || null
        };
      })
    });
  } catch (error) {
    console.error("Error fetching table types:", error);
    return jsonResponse({ error: "Failed to fetch table types" }, 500);
  }
}

/**
 * Get available time slots for a specific date and table type
 * Returns slots with availability based on max_bookings config
 */
async function getAvailableSlots(date: string, tableTypeId: number, userEmail?: string | null) {
  try {
    // Validate date format
    if (!date.match(/^\d{4}-\d{2}-\d{2}$/)) {
      return jsonResponse({ error: "Invalid date format. Use YYYY-MM-DD" }, 400);
    }

    const { dateStr: todayStr, minutesSinceMidnight } = getGibraltarNow();
    if (date < todayStr) {
      return jsonResponse({ error: "past_date", message: "Cannot book dates in the past." }, 400);
    }

    const isMember = userEmail ? await checkActiveMembership(userEmail) : false;
    const tablePrices = isMember ? await getTableTypePrices(tableTypeId) : null;
    if (date === todayStr && !isMember) {
      return jsonResponse({
        slots: [],
        message: SAME_DAY_MEMBER_REQUIRED_MESSAGE,
      });
    }

    const schedule = await loadBookingConfig();
    const { startHour, endHour } = getEffectiveHoursForDate(
      date,
      schedule.startHour,
      schedule.endHour,
      schedule.dayHourRules
    );
    const maxBookings = schedule.maxBookings;
    const slotDuration = schedule.slotDuration;

    console.log("Slot config:", { date, weekday: getWeekdayName(date), maxBookings, startHour, endHour, slotDuration });

    if (startHour >= endHour || startHour + slotDuration > endHour) {
      return jsonResponse({
        date,
        table_type_id: tableTypeId,
        max_bookings: maxBookings,
        slots: [],
        message: "No bookable hours on this day with the current schedule rules.",
      });
    }

    // Generate time slots based on config (including day-specific hour rules)
    const timeSlots: Array<{start: string, end: string}> = [];
    for (let hour = startHour; hour + slotDuration <= endHour; hour += slotDuration) {
      const startTime = `${hour.toString().padStart(2, '0')}:00`;
      const endTime = `${(hour + slotDuration).toString().padStart(2, '0')}:00`;
      // Same-day bookings only show slots that have not started yet (Gibraltar time)
      if (date === todayStr && parseTimeToMinutes(startTime) <= minutesSinceMidnight) {
        continue;
      }
      timeSlots.push({ start: startTime, end: endTime });
    }

    if (timeSlots.length === 0) {
      return jsonResponse({
        date,
        table_type_id: tableTypeId,
        max_bookings: maxBookings,
        slots: [],
        message:
          date === todayStr
            ? "There are no remaining time slots left today."
            : "No bookable hours on this day with the current schedule rules.",
      });
    }
    
    console.log('Generated time slots:', timeSlots);

    const blocksResult = await client.execute({
      sql: `SELECT start_time, end_time FROM booking_blocks WHERE block_date = ?`,
      args: [date],
    });
    const dayBlocks = blocksResult.rows;

    // Count non-cancelled bookings for each slot across ALL table types
    // max_bookings applies to total simultaneous bookings, not per table type
    const slotsWithAvailability = await Promise.all(
      timeSlots.map(async (slot) => {
        const isBlocked = dayBlocks.some((block) =>
          slotOverlapsBlock(
            slot.start,
            slot.end,
            String(block.start_time),
            String(block.end_time)
          )
        );
        
        // If blocked, mark as unavailable with 0 spots
        if (isBlocked) {
          return {
            start_time: slot.start,
            end_time: slot.end,
            spots_left: 0,
            available: false,
            blocked: true
          };
        }
        
        // Check for overlapping bookings: a booking overlaps if it starts before this slot ends
        // AND ends after this slot starts
        // Count across ALL table types (removed table_type_id filter)
        const bookingCount = await client.execute({
          sql: `SELECT COUNT(*) as count FROM bookings 
                WHERE booking_date = ? 
                AND start_time < ? 
                AND end_time > ? 
                AND status != 'cancelled'`,
          args: [date, slot.end, slot.start]
        });
        
        const count = Number(bookingCount.rows[0]?.count || 0);
        const spotsLeft = maxBookings - count;

        const available = spotsLeft > 0;

        const slotInfo: Record<string, unknown> = {
          start_time: slot.start,
          end_time: slot.end,
          spots_left: spotsLeft,
          available,
          blocked: false,
        };

        if (isMember && userEmail && tablePrices) {
          const benefitUsed = await memberHasUsedBenefitInSlot(
            userEmail,
            date,
            slot.start,
            slot.end
          );
          const usesMemberBenefit = !benefitUsed;
          slotInfo.member_benefit_available = usesMemberBenefit;
          slotInfo.price = usesMemberBenefit
            ? tablePrices.member_price
            : tablePrices.non_member_price;
        }

        return slotInfo;
      })
    );

    // Filter to only available slots
    const availableSlots = slotsWithAvailability.filter(slot => slot.available);
    
    console.log('Slots with availability:', slotsWithAvailability);
    console.log('Available slots:', availableSlots);

    return jsonResponse({
      date,
      table_type_id: tableTypeId,
      max_bookings: maxBookings,
      slots: availableSlots
    });
  } catch (error) {
    console.error("Error fetching available slots:", error);
    return jsonResponse({ error: "Failed to fetch available slots" }, 500);
  }
}

/**
 * Create new booking
 * Initially created with 'pending' status, confirmed after payment
 */
async function createBooking(request: Request) {
  try {
    const data = await request.json();
    const { 
      user_email, 
      user_name, 
      booking_date, 
      start_time, 
      end_time,
      table_type_id,
      order_ref,
      amount_paid,
      is_member_booking,
      notes 
    } = data;
    
    // Validate required fields
    if (!user_email || !user_name || !booking_date || !start_time || !end_time || !table_type_id || !order_ref) {
      return jsonResponse({ 
        error: "Missing required fields" 
      }, 400);
    }

    // Validate email format
    if (!user_email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
      return jsonResponse({ error: "Invalid email address" }, 400);
    }

    // Validate date format
    if (!booking_date.match(/^\d{4}-\d{2}-\d{2}$/)) {
      return jsonResponse({ error: "Invalid date format. Use YYYY-MM-DD" }, 400);
    }

    // Check if order_ref already exists (prevent duplicates)
    const existingResult = await client.execute({
      sql: "SELECT id FROM bookings WHERE order_ref = ?",
      args: [order_ref],
    });

    if (existingResult.rows.length > 0) {
      return jsonResponse({ 
        error: "Booking already exists",
        booking_id: existingResult.rows[0].id
      }, 409);
    }

    const isMember = await checkActiveMembership(user_email);
    const advanceCheck = validateBookingAdvance({
      bookingDate: booking_date,
      startTime: start_time,
      isMember,
    });
    if (!advanceCheck.ok) {
      return jsonResponse({
        error: advanceCheck.error,
        message: advanceCheck.message,
      }, 422);
    }

    const pricing = await resolveBookingPricing(
      table_type_id,
      user_email,
      booking_date,
      start_time,
      end_time
    );
    if (pricing === null) {
      return jsonResponse({ error: "Invalid table type" }, 400);
    }

    if (is_member_booking && !isMember) {
      return jsonResponse({
        error: "membership_required",
        message: "Active membership is required for member pricing.",
      }, 403);
    }

    if (is_member_booking && !pricing.usesMemberBenefit) {
      return jsonResponse({
        error: "member_benefit_unavailable",
        message:
          "You already have a member booking for this session. Additional tables are charged at the standard rate.",
      }, 422);
    }

    const amountToCharge = pricing.amount;

    const schedule = await loadBookingConfig();
    const { startHour, endHour } = getEffectiveHoursForDate(
      booking_date,
      schedule.startHour,
      schedule.endHour,
      schedule.dayHourRules
    );
    if (!slotWithinEffectiveHours(start_time, end_time, startHour, endHour)) {
      const weekday = getWeekdayName(booking_date);
      return jsonResponse({
        error: "outside_booking_hours",
        message: `Bookings on ${weekday} are only available between ${String(startHour).padStart(2, "0")}:00 and ${String(endHour).padStart(2, "0")}:00.`,
      }, 422);
    }

    const maxBookings = schedule.maxBookings;

    const bookingCountResult = await client.execute({
      sql: `SELECT COUNT(*) as count FROM bookings 
            WHERE booking_date = ? 
            AND start_time < ? 
            AND end_time > ? 
            AND status != 'cancelled'`,
      args: [booking_date, end_time, start_time]
    });

    const currentBookings = Number(bookingCountResult.rows[0]?.count || 0);
    
    if (currentBookings >= maxBookings) {
      return jsonResponse({ 
        error: "Time slot fully booked",
        message: `This time slot has reached the maximum of ${maxBookings} simultaneous bookings.`
      }, 409);
    }

    if (await isBookingBlocked(booking_date, start_time, end_time)) {
      return jsonResponse({
        error: "Time slot blocked",
        message: "This time slot is not available for booking.",
      }, 409);
    }

    // Create the booking
    // Note: status is always 'confirmed' due to DB constraint, but payment_status tracks payment
    const now = new Date().toISOString();
    const insertResult = await client.execute({
      sql: `INSERT INTO bookings 
            (user_email, user_name, booking_date, start_time, end_time, 
             table_type_id, order_ref, amount_paid, is_member_booking, 
             payment_status, notes, created_at, updated_at, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        user_email, 
        user_name, 
        booking_date, 
        start_time, 
        end_time,
        table_type_id,
        order_ref,
        amountToCharge,
        pricing.usesMemberBenefit ? 1 : 0,
        amountToCharge > 0 ? 'pending' : 'confirmed', // Track payment status separately
        notes || null,
        now,
        now,
        'confirmed' // Status is always confirmed (CHECK constraint only allows confirmed/cancelled)
      ],
    });

    // Free bookings: notify admin and customer immediately. Paid bookings wait until payment is verified.
    if (amountToCharge === 0) {
      try {
        await sendAdminBookingNotificationEmail({
          userEmail: user_email,
          userName: user_name,
          bookingDate: booking_date,
          startTime: start_time,
          endTime: end_time,
          tableTypeId: table_type_id,
          amountPaid: 0,
          orderRef: order_ref,
          isMemberBooking: pricing.usesMemberBenefit,
          notes: notes || undefined,
        });
      } catch (e) {
        console.error('Error sending admin notification email:', e);
      }
    }

    if (amountToCharge === 0) {
      try {
        await sendBookingConfirmationEmail({
          userEmail: user_email,
          userName: user_name,
          bookingDate: booking_date,
          startTime: start_time,
          endTime: end_time,
          tableTypeId: table_type_id,
          amountPaid: 0
        });
      } catch (e) {
        console.error('Error sending confirmation email:', e);
      }
      
      return jsonResponse({ 
        success: true,
        message: "Booking created successfully",
        booking_id: Number(insertResult.lastInsertRowid),
        order_ref,
        payment_required: false
      }, 201);
    }

    // For paid bookings, create payment checkout
    try {
      // Get table type name for description
      const tableTypeResult = await client.execute({
        sql: "SELECT name FROM booking_table_types WHERE id = ?",
        args: [table_type_id],
      });

      const tableTypeName = tableTypeResult.rows.length > 0 ? tableTypeResult.rows[0].name : 'Table Booking';
      const description = `${tableTypeName} - ${booking_date} ${start_time}`;

      const checkoutResponse = await callPaymentsWorker('/internal/checkout', {
        method: 'POST',
        body: JSON.stringify({
          amount: amountToCharge,
          currency: 'GBP',
          orderRef: order_ref,
          description
        })
      });

      const checkoutData = await checkoutResponse.json() as { id?: string; error?: string };

      if (!checkoutResponse.ok) {
        throw new Error(checkoutData.error || 'Payment checkout failed');
      }

      if (checkoutData.id) {
        // Best-effort: store the checkout id so confirm can verify payment directly.
        // If the column is missing (migration not yet run), fall back to lookup by
        // checkout_reference at confirm time, so this must not break checkout.
        try {
          await client.execute({
            sql: "UPDATE bookings SET sumup_checkout_id = ?, updated_at = ? WHERE order_ref = ?",
            args: [checkoutData.id, new Date().toISOString(), order_ref],
          });
        } catch (storeErr) {
          console.error('Could not store sumup_checkout_id (run migration 0007):', storeErr);
        }
      }

      return jsonResponse({
        success: true,
        message: "Booking created, payment required",
        booking_id: Number(insertResult.lastInsertRowid),
        order_ref,
        payment_required: true,
        checkout_id: checkoutData.id
      }, 201);

    } catch (paymentError) {
      console.error('Error creating payment checkout:', paymentError);
      // Booking was created but payment checkout failed - return error but keep booking
      return jsonResponse({ 
        error: "Booking created but payment setup failed. Please contact support.",
        booking_id: Number(insertResult.lastInsertRowid),
        order_ref
      }, 500);
    }

  } catch (error) {
    console.error("Error creating booking:", error);
    return jsonResponse({ error: "Failed to create booking" }, 500);
  }
}

/**
 * Confirm booking after SumUp payment is verified (poll from payment widget).
 */
async function confirmBooking(orderRef: string) {
  try {
    // Select base columns first; sumup_checkout_id may not exist if migration 0007
    // has not run yet, so read it separately and fall back to reference lookup.
    const bookingResult = await client.execute({
      sql: `SELECT id, status, payment_status, amount_paid,
                   user_email, user_name, booking_date, start_time, end_time,
                   table_type_id, is_member_booking, notes
            FROM bookings WHERE order_ref = ?`,
      args: [orderRef],
    });

    if (bookingResult.rows.length === 0) {
      return jsonResponse({ ok: false, error: "booking_not_found" }, 404);
    }

    const booking = bookingResult.rows[0];
    const paymentStatus = String(booking.payment_status || "");
    const amountPaid = Number(booking.amount_paid || 0);

    if (paymentStatus === "confirmed" || amountPaid === 0) {
      return jsonResponse({
        ok: true,
        status: "already_active",
        message: "Booking already confirmed",
        booking_id: Number(booking.id),
      });
    }

    if (paymentStatus !== "pending") {
      return jsonResponse({
        ok: false,
        error: "invalid_payment_status",
        message: "This booking cannot be confirmed.",
      }, 400);
    }

    let checkoutId: string | null = null;
    try {
      const idResult = await client.execute({
        sql: "SELECT sumup_checkout_id FROM bookings WHERE order_ref = ?",
        args: [orderRef],
      });
      const stored = idResult.rows[0]?.sumup_checkout_id;
      checkoutId = stored ? String(stored) : null;
    } catch (colErr) {
      console.warn("[bookings/confirm] sumup_checkout_id column unavailable, using reference lookup:", colErr);
    }

    let payment: Record<string, unknown> | null = null;
    try {
      payment = checkoutId
        ? await fetchPayment(checkoutId)
        : await fetchPaymentByReference(orderRef);
      console.log(
        "[bookings/confirm] SumUp status:",
        payment?.status,
        "checkout_id:",
        checkoutId || payment?.id
      );
    } catch (err) {
      console.error("[bookings/confirm] Failed to fetch payment:", err);
      return jsonResponse({ ok: false, error: "verify_failed" }, 400);
    }

    // Security: when looking up by checkout id, ensure it belongs to this order.
    if (checkoutId && payment && payment.checkout_reference &&
        String(payment.checkout_reference) !== orderRef) {
      console.error("[bookings/confirm] checkout_reference mismatch for", orderRef);
      return jsonResponse({ ok: false, error: "verify_failed" }, 400);
    }

    if (!payment) {
      return jsonResponse({
        ok: false,
        status: "PENDING",
        message: "Payment is still processing.",
      });
    }

    if (!isCheckoutPaid(payment)) {
      const currentStatus = String(payment.status || "PENDING").toUpperCase();
      const txStatuses = Array.isArray(payment.transactions)
        ? (payment.transactions as { status?: string }[]).map((t) => t.status)
        : [];
      const hasFailed =
        txStatuses.includes("FAILED") || currentStatus === "FAILED";
      const hasDeclined =
        txStatuses.includes("DECLINED") || currentStatus === "DECLINED";
      return jsonResponse({
        ok: false,
        status: hasFailed ? "FAILED" : hasDeclined ? "DECLINED" : currentStatus,
        message: hasFailed
          ? "Payment failed. Please try again."
          : hasDeclined
            ? "Your card was declined. Please try a different payment method."
            : "Payment is still processing.",
      });
    }

    const now = new Date().toISOString();
    const updateResult = await client.execute({
      sql: `UPDATE bookings
            SET payment_status = 'confirmed',
                status = 'confirmed',
                updated_at = ?
            WHERE order_ref = ? AND payment_status = 'pending'`,
      args: [now, orderRef],
    });

    if (updateResult.rowsAffected === 0) {
      return jsonResponse({
        ok: true,
        status: "already_active",
        message: "Booking already confirmed",
        booking_id: Number(booking.id),
      });
    }

    const tableTypeId = Number(booking.table_type_id);
    const emailParams = {
      userEmail: String(booking.user_email),
      userName: String(booking.user_name),
      bookingDate: String(booking.booking_date),
      startTime: String(booking.start_time),
      endTime: String(booking.end_time),
      tableTypeId,
      amountPaid,
    };

    try {
      await sendBookingConfirmationEmail(emailParams);
    } catch (e) {
      console.error("Error sending confirmation email:", e);
    }

    try {
      await sendAdminBookingNotificationEmail({
        userEmail: emailParams.userEmail,
        userName: emailParams.userName,
        bookingDate: emailParams.bookingDate,
        startTime: emailParams.startTime,
        endTime: emailParams.endTime,
        tableTypeId,
        amountPaid,
        orderRef,
        isMemberBooking: Number(booking.is_member_booking) === 1,
        notes: booking.notes ? String(booking.notes) : undefined,
      });
    } catch (e) {
      console.error("Error sending admin notification email:", e);
    }

    return jsonResponse({
      ok: true,
      status: "active",
      message: "Booking confirmed successfully",
      booking_id: Number(booking.id),
    });
  } catch (error) {
    console.error("Error confirming booking:", error);
    return jsonResponse({ error: "Failed to confirm booking" }, 500);
  }
}

/**
 * Get user's bookings
 */
async function getUserBookings(email: string) {
  try {
    const result = await client.execute({
      sql: `SELECT b.id, b.booking_date, b.start_time, b.end_time, 
                   b.status, b.payment_status, b.amount_paid, b.created_at,
                   t.name as table_type_name
            FROM bookings b
            LEFT JOIN booking_table_types t ON b.table_type_id = t.id
            WHERE b.user_email = ? AND b.status != 'cancelled'
            ORDER BY b.booking_date DESC, b.start_time DESC
            LIMIT 50`,
      args: [email],
    });
    
    return jsonResponse({
      bookings: result.rows.map(row => ({
        id: row.id,
        booking_date: row.booking_date,
        start_time: row.start_time,
        end_time: row.end_time,
        table_type: row.table_type_name,
        status: row.status,
        payment_status: row.payment_status,
        amount_paid: Number(row.amount_paid),
        created_at: row.created_at
      }))
    });
  } catch (error) {
    console.error("Error fetching user bookings:", error);
    return jsonResponse({ error: "Failed to fetch bookings" }, 500);
  }
}

/**
 * Get all bookings (admin endpoint)
 * Returns upcoming bookings sorted by date
 */
async function getAllBookings() {
  try {
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
    
    const result = await client.execute({
      sql: `SELECT b.id, b.user_email, b.user_name, b.booking_date, b.start_time, b.end_time, 
                   b.status, b.payment_status, b.amount_paid, b.notes, b.created_at,
                   t.name as table_type_name
            FROM bookings b
            LEFT JOIN booking_table_types t ON b.table_type_id = t.id
            WHERE b.booking_date >= ?
            ORDER BY b.booking_date ASC, b.start_time ASC
            LIMIT 100`,
      args: [today],
    });
    
    return jsonResponse({
      bookings: result.rows.map(row => ({
        id: row.id,
        user_email: row.user_email,
        user_name: row.user_name,
        booking_date: row.booking_date,
        start_time: row.start_time,
        end_time: row.end_time,
        table_type: row.table_type_name,
        status: row.status,
        payment_status: row.payment_status,
        amount_paid: Number(row.amount_paid),
        notes: row.notes,
        created_at: row.created_at
      }))
    });
  } catch (error) {
    console.error("Error fetching all bookings:", error);
    return jsonResponse({ error: "Failed to fetch bookings" }, 500);
  }
}

/**
 * Get recently created bookings (admin activity feed)
 */
async function getRecentBookings(days: number, limit: number) {
  try {
    const result = await client.execute({
      sql: `SELECT b.id, b.user_email, b.user_name, b.booking_date, b.start_time, b.end_time,
                   b.status, b.payment_status, b.amount_paid, b.notes, b.created_at,
                   t.name as table_type_name
            FROM bookings b
            LEFT JOIN booking_table_types t ON b.table_type_id = t.id
            WHERE b.status != 'cancelled'
              AND datetime(b.created_at) >= datetime('now', ?)
            ORDER BY b.created_at DESC
            LIMIT ?`,
      args: [`-${days} days`, limit],
    });

    return jsonResponse({
      bookings: result.rows.map((row) => ({
        id: row.id,
        user_email: row.user_email,
        user_name: row.user_name,
        booking_date: row.booking_date,
        start_time: row.start_time,
        end_time: row.end_time,
        table_type: row.table_type_name,
        status: row.status,
        payment_status: row.payment_status,
        amount_paid: Number(row.amount_paid),
        notes: row.notes,
        created_at: row.created_at,
      })),
    });
  } catch (error) {
    console.error("Error fetching recent bookings:", error);
    return jsonResponse({ error: "Failed to fetch recent bookings" }, 500);
  }
}

/**
 * Cancel a booking
 * Sets status to 'cancelled' instead of deleting the record
 */
async function cancelBooking(bookingId: number) {
  try {
    const now = new Date().toISOString();
    
    // Update booking status to cancelled
    const result = await client.execute({
      sql: `UPDATE bookings 
            SET status = 'cancelled',
                payment_status = 'cancelled',
                updated_at = ?
            WHERE id = ? AND status != 'cancelled'`,
      args: [now, bookingId],
    });

    if (result.rowsAffected === 0) {
      // Check if booking exists
      const checkResult = await client.execute({
        sql: "SELECT id, status FROM bookings WHERE id = ?",
        args: [bookingId],
      });

      if (checkResult.rows.length === 0) {
        return jsonResponse({ error: "Booking not found" }, 404);
      }

      const booking = checkResult.rows[0];
      if (booking.status === 'cancelled') {
        return jsonResponse({ 
          success: true, 
          message: "Booking already cancelled",
          booking_id: bookingId
        });
      }
    }
    
    return jsonResponse({ 
      success: true,
      message: "Booking cancelled successfully",
      booking_id: bookingId
    });
  } catch (error) {
    console.error("Error cancelling booking:", error);
    return jsonResponse({ error: "Failed to cancel booking" }, 500);
  }
}

/**
 * Get booking schedule config (global hours + per-day rules)
 */
async function getBookingConfig() {
  try {
    const schedule = await loadBookingConfig();
    return jsonResponse({
      config: {
        max_bookings: schedule.maxBookings,
        start_hour: schedule.startHour,
        end_hour: schedule.endHour,
        slot_duration_hours: schedule.slotDuration,
        day_hour_rules: schedule.dayHourRules,
      },
    });
  } catch (error) {
    console.error("Error fetching booking config:", error);
    return jsonResponse({ error: "Failed to fetch booking config" }, 500);
  }
}

/**
 * Update booking schedule config
 */
async function updateBookingConfig(request: Request) {
  try {
    const data = await request.json();
    const current = await loadBookingConfig();

    const maxBookings =
      data.max_bookings != null ? Number(data.max_bookings) : current.maxBookings;
    const startHour = data.start_hour != null ? Number(data.start_hour) : current.startHour;
    const endHour = data.end_hour != null ? Number(data.end_hour) : current.endHour;
    const slotDuration =
      data.slot_duration_hours != null
        ? Number(data.slot_duration_hours)
        : current.slotDuration;
    const dayHourRules =
      data.day_hour_rules != null
        ? parseDayHourRules(data.day_hour_rules)
        : current.dayHourRules;

    if (
      !Number.isInteger(maxBookings) ||
      maxBookings < 1 ||
      !Number.isInteger(startHour) ||
      startHour < 0 ||
      startHour > 23 ||
      !Number.isInteger(endHour) ||
      endHour < 1 ||
      endHour > 24 ||
      !Number.isInteger(slotDuration) ||
      slotDuration < 1 ||
      slotDuration > 12 ||
      startHour + slotDuration > endHour
    ) {
      return jsonResponse(
        {
          error: "invalid_config",
          message:
            "Check max_bookings, start_hour, end_hour, and slot_duration_hours (start + duration must fit within end).",
        },
        400
      );
    }

    const dayHourRulesJson = JSON.stringify(dayHourRules);

    await client.execute({
      sql: `UPDATE booking_config
            SET max_bookings = ?, start_hour = ?, end_hour = ?, slot_duration_hours = ?, day_hour_rules = ?
            WHERE id = 1`,
      args: [maxBookings, startHour, endHour, slotDuration, dayHourRulesJson],
    });

    return jsonResponse({
      success: true,
      config: {
        max_bookings: maxBookings,
        start_hour: startHour,
        end_hour: endHour,
        slot_duration_hours: slotDuration,
        day_hour_rules: dayHourRules,
      },
    });
  } catch (error) {
    console.error("Error updating booking config:", error);
    return jsonResponse({ error: "Failed to update booking config" }, 500);
  }
}

/**
 * Get all blocked time periods
 */
async function getBlockedTimes() {
  try {
    const result = await client.execute(
      `SELECT id, block_date, start_time, end_time, reason, created_at, created_by
       FROM booking_blocks 
       ORDER BY block_date ASC, start_time ASC`
    );

    return jsonResponse({
      blocks: result.rows
    });
  } catch (error) {
    console.error("Error fetching blocked times:", error);
    return jsonResponse({ error: "Failed to fetch blocked times" }, 500);
  }
}

/**
 * Create a new time block (prevents bookings during specified period)
 */
async function createTimeBlock(request: Request) {
  try {
    const data = await request.json();
    const { block_date, start_time, end_time, reason, created_by } = data;

    // Validate required fields
    if (!block_date || !start_time || !end_time) {
      return jsonResponse({ 
        error: "Missing required fields: block_date, start_time, end_time" 
      }, 400);
    }

    // Validate date format
    if (!block_date.match(/^\d{4}-\d{2}-\d{2}$/)) {
      return jsonResponse({ error: "Invalid date format. Use YYYY-MM-DD" }, 400);
    }

    const normalizedStart = normalizeTime(start_time);
    const normalizedEnd = normalizeTime(end_time);

    // Validate time formats (accept HH:MM or HH:MM:SS from browser inputs)
    if (!normalizedStart.match(/^\d{2}:\d{2}$/) || !normalizedEnd.match(/^\d{2}:\d{2}$/)) {
      return jsonResponse({ error: "Invalid time format. Use HH:MM" }, 400);
    }

    const now = new Date().toISOString();

    // Insert the block
    const result = await client.execute({
      sql: `INSERT INTO booking_blocks 
            (block_date, start_time, end_time, reason, created_at, created_by)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [block_date, normalizedStart, normalizedEnd, reason || null, now, created_by || null],
    });

    return jsonResponse({ 
      success: true,
      message: "Time block created successfully",
      block_id: Number(result.lastInsertRowid)
    }, 201);
  } catch (error) {
    console.error("Error creating time block:", error);
    return jsonResponse({ error: "Failed to create time block" }, 500);
  }
}

/**
 * Delete a time block.
 * Manual blocks can only be deleted by the super-admin (user_id 1 / ncalamaro@gmail.com).
 * Blocks created for events (reason starts with "Event #") can be deleted by any
 * verified admin, because saving an event re-syncs its booking blocks.
 */
async function deleteTimeBlock(request: Request, blockId: number) {
  try {
    const gate = await adminGate(request);
    if (gate instanceof Response) return gate;
    const admin = gate;

    const existing = await client.execute({
      sql: "SELECT reason FROM booking_blocks WHERE id = ?",
      args: [blockId],
    });
    if (existing.rows.length === 0) {
      return jsonResponse({ error: "Block not found" }, 404);
    }

    const reason = String(existing.rows[0].reason ?? "");
    const isEventBlock = reason.startsWith(EVENT_BLOCK_REASON_PREFIX);
    if (!isEventBlock && !isSuperAdmin(admin)) {
      return jsonResponse({ error: "Only the super-admin can delete this time block" }, 403);
    }

    await client.execute({
      sql: "DELETE FROM booking_blocks WHERE id = ?",
      args: [blockId],
    });

    return jsonResponse({
      success: true,
      message: "Time block deleted successfully"
    });
  } catch (error) {
    console.error("Error deleting time block:", error);
    return jsonResponse({ error: "Failed to delete time block" }, 500);
  }
}
