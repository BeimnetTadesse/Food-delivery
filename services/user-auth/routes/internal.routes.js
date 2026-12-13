import express from "express";
import { internalOnly } from "../../../shared/auth.js";
import User from "../models/user.model.js";

const internalRouter = express.Router();
internalRouter.use(internalOnly);

// Durable rider-position checkpoint, written by tracking-dispatch at most once
// every 15 s per rider. The live position stays in Redis; this is the fallback
// read when Redis is cold after a restart.
internalRouter.post("/riders/:riderId/position", async (req, res) => {
  const { lon, lat } = req.body;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    return res.status(400).json({ message: "lon and lat required" });
  }
  await User.findByIdAndUpdate(req.params.riderId, {
    location: { type: "Point", coordinates: [lon, lat] },
  });
  res.json({ ok: true });
});

// Minimal profile lookup for other services (rider name and phone on the
// customer's tracking screen). Returns no email, no password, no OTP fields.
internalRouter.get("/users", async (req, res) => {
  const ids = String(req.query.ids || "").split(",").filter(Boolean);
  const users = await User.find({ _id: { $in: ids } },
    { fullName: 1, mobile: 1, role: 1 }).lean();
  res.json(users);
});

export default internalRouter;
