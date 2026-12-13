// shared/notify.js — adapter for OTP / notification delivery.
// PMP 1.3.2: "OTP functionality will use a local or simulated approach".
// NOTIFY_PROVIDER=console (default, demo-safe) | smtp
import nodemailer from "nodemailer";
import logger from "./logger.js";

const provider = process.env.NOTIFY_PROVIDER || "console";

export const sendOtp = async ({ to, otp, purpose = "delivery" }) => {
  if (provider === "console") {
    logger.info(`[OTP:${purpose}] to=${to} code=${otp}`);
    return { delivered: true, via: "console" };
  }
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transport.sendMail({
    from: process.env.SMTP_USER,
    to,
    subject: `Your ${purpose} OTP`,
    text: `Your code is ${otp}. It expires in 5 minutes.`,
  });
  return { delivered: true, via: "smtp" };
};
