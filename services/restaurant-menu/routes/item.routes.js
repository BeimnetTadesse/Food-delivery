import express from "express";
import { verifyJwt, requireRole } from "../../../shared/auth.js";
import { upload } from "../middlewares/multer.js";
import { addItem, deleteItem, editItem, getItemById, getItemsByCity,
         getItemsByShop, rating, searchItems,
         setItemAvailability } from "../controllers/item.controllers.js";

const itemRouter = express.Router();

// Owner-only writes. requireRole short-circuits before any DB work, so a
// customer poking at these endpoints costs one JWT verification and nothing more.
itemRouter.post("/add-item", verifyJwt, requireRole("owner"), upload.single("image"), addItem);
itemRouter.post("/edit-item/:itemId", verifyJwt, requireRole("owner"), upload.single("image"), editItem);
itemRouter.delete("/delete/:itemId", verifyJwt, requireRole("owner"), deleteItem);
itemRouter.patch("/availability/:itemId", verifyJwt, requireRole("owner"), setItemAvailability);

// Public reads, all cache-aside.
itemRouter.get("/get-by-id/:itemId", getItemById);
itemRouter.get("/get-by-city/:city", getItemsByCity);
itemRouter.get("/get-by-shop/:shopId", getItemsByShop);
itemRouter.get("/search-items", searchItems);

itemRouter.post("/rating", verifyJwt, rating);

export default itemRouter;
