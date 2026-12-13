import express from "express";
import { internalOnly } from "../../../shared/auth.js";
import Shop from "../models/shop.model.js";

const internalRouter = express.Router();
internalRouter.use(internalOnly);

// Replaces order-payment's old `Shop.findById(...).populate("owner")`.
// Batched: one hop for every shop in the cart, not one per shop.
// GET /internal/shops?ids=a,b,c
internalRouter.get("/shops", async (req, res) => {
  const ids = String(req.query.ids || "").split(",").filter(Boolean);
  if (!ids.length) return res.status(400).json({ message: "ids required" });
  const shops = await Shop.find({ _id: { $in: ids } },
    { name: 1, owner: 1, city: 1, address: 1, location: 1 }).lean();
  res.json(shops);
});

export default internalRouter;
