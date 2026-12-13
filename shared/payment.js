// shared/payment.js — adapter for sandbox payment (risk R4).
// PAYMENT_PROVIDER=mock (default, no keys, works offline) | razorpay (test keys)
import logger from "./logger.js";
import { randomUUID } from "crypto";

const provider = process.env.PAYMENT_PROVIDER || "mock";

const mock = {
  createOrder: async ({ amount, currency = "ETB" }) => ({
    id: `mock_order_${randomUUID().slice(0, 12)}`,
    amount: Math.round(amount * 100),
    currency,
    status: "created",
  }),
  fetchPayment: async (paymentId) => ({ id: paymentId, status: "captured" }),
};

const razorpay = async () => {
  // Dynamic import so the mock path needs no SDK and no keys installed.
  const { default: Razorpay } = await import("razorpay");
  const inst = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
  return {
    createOrder: ({ amount, currency = "INR" }) =>
      inst.orders.create({ amount: Math.round(amount * 100), currency, receipt: `r_${Date.now()}` }),
    fetchPayment: (id) => inst.payments.fetch(id),
  };
};

const impl = provider === "razorpay" ? await razorpay() : mock;
logger.info(`payment provider: ${provider}`);

export const createPaymentOrder = (args) => impl.createOrder(args);
export const fetchPayment = (id) => impl.fetchPayment(id);
