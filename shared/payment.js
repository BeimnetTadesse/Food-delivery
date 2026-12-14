// shared/payment.js — adapter for online payment (PMP risk R4).
//
// PAYMENT_PROVIDER = mock (default, no keys, works offline)
//                  | chapa (Ethiopian gateway, test or live keys)
//                  | razorpay (kept from the upstream baseline)
//
// The three share one interface, so the order service never knows which one is
// running. That is the whole point of the adapter: adding Chapa changed this
// file and nothing else in the business logic.
//
// Chapa is a REDIRECT gateway, not a modal one. createOrder returns a
// checkoutUrl; the customer pays on Chapa's own page and is sent back to
// returnUrl, where we verify by transaction reference. Mock and Razorpay
// return no checkoutUrl, and the caller treats that as "settle inline".
import logger from "./logger.js";
import { randomUUID } from "crypto";

// Trimmed to the first word: values in .env carry trailing "# mock | chapa"
// comments, and some env parsers keep them, which would silently make every
// provider comparison fail and fall through to the mock.
const provider = (process.env.PAYMENT_PROVIDER || "mock").trim().split(/\s+/)[0];

// A reference we generate and Chapa echoes back. It is the key we verify on,
// so it has to be unique per order attempt.
export const newTxRef = () => `forkly-${Date.now()}-${randomUUID().slice(0, 8)}`;

// ---------------------------------------------------------------- mock
const mock = {
  createOrder: async ({ amount, currency = "ETB", txRef }) => ({
    id: txRef || `mock_${randomUUID().slice(0, 12)}`,
    amount,
    currency,
    status: "created",
    checkoutUrl: null,           // nothing to redirect to; settle inline
  }),
  fetchPayment: async (ref) => ({ id: ref, status: "captured" }),
};

// ---------------------------------------------------------------- chapa
const CHAPA_BASE = process.env.CHAPA_BASE_URL || "https://api.chapa.co/v1";

const chapa = () => {
  const key = process.env.CHAPA_SECRET_KEY;
  if (!key) {
    logger.warn("PAYMENT_PROVIDER=chapa but CHAPA_SECRET_KEY is not set; falling back to mock");
    return mock;
  }

  const call = async (path, init = {}) => {
    const res = await fetch(`${CHAPA_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
      // A gateway that hangs must not hang checkout with it.
      signal: AbortSignal.timeout(Number(process.env.CHAPA_TIMEOUT_MS || 12000)),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.status === "failed") {
      throw new Error(body.message || `Chapa ${path} failed with ${res.status}`);
    }
    return body;
  };

  return {
    createOrder: async ({ amount, currency = "ETB", txRef, customer = {}, returnUrl, callbackUrl }) => {
      const body = await call("/transaction/initialize", {
        method: "POST",
        body: JSON.stringify({
          amount: String(amount),
          currency,
          tx_ref: txRef,
          email: customer.email,
          first_name: customer.firstName,
          last_name: customer.lastName,
          phone_number: customer.phone,
          // Where the customer's browser lands after paying.
          return_url: returnUrl,
          // Server-to-server notification. Optional, and only reachable when
          // this deployment has a public address.
          ...(callbackUrl ? { callback_url: callbackUrl } : {}),
          customization: {
            title: "forkly",
            description: "Food delivery order",
          },
        }),
      });

      return {
        id: txRef,
        amount,
        currency,
        status: "created",
        checkoutUrl: body?.data?.checkout_url || null,
      };
    },

    // Chapa verifies by the reference we chose, not by a payment id it issues.
    fetchPayment: async (txRef) => {
      const body = await call(`/transaction/verify/${encodeURIComponent(txRef)}`);
      const paid = body?.status === "success" && body?.data?.status === "success";
      return {
        id: txRef,
        // Normalised to the vocabulary the order service already speaks.
        status: paid ? "captured" : "failed",
        amount: body?.data?.amount,
        currency: body?.data?.currency,
        method: body?.data?.method,
      };
    },
  };
};

// ---------------------------------------------------------------- razorpay
const razorpay = async () => {
  const { default: Razorpay } = await import("razorpay");
  const inst = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
  return {
    createOrder: async ({ amount, currency = "INR" }) => {
      const o = await inst.orders.create({
        amount: Math.round(amount * 100), currency, receipt: `r_${Date.now()}`,
      });
      return { ...o, checkoutUrl: null };
    },
    fetchPayment: (id) => inst.payments.fetch(id),
  };
};

const impl =
  provider === "chapa" ? chapa() :
  provider === "razorpay" ? await razorpay() :
  mock;

logger.info(`payment provider: ${provider}`);

export const paymentProvider = provider;
export const createPaymentOrder = (args) => impl.createOrder(args);
export const fetchPayment = (ref) => impl.fetchPayment(ref);
