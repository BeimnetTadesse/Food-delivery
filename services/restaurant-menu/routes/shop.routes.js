import express from "express";
import { verifyJwt, requireRole } from "../../../shared/auth.js";
import { createOrEditShop, getMyShop, getShopByCity } from "../controllers/shop.controllers.js";
import { upload } from "../middlewares/multer.js";

const shopRouter = express.Router();

shopRouter.post("/create-edit", verifyJwt, requireRole("owner"), upload.single("image"), createOrEditShop);
shopRouter.get("/get-my", verifyJwt, requireRole("owner"), getMyShop);
shopRouter.get("/get-by-city/:city", getShopByCity);          // public, cached

export default shopRouter;
