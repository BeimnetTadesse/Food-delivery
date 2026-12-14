// restaurant-menu service — shops. Owns menu_db together with items.

import Shop from "../models/shop.model.js";
import { uploadImage } from "../../../shared/storage.js";
import { KEYS, TTL, cached, invalidateShop } from "../cache.js";
import { createShopSchema } from "../validators.js";
import logger from "../../../shared/logger.js";


// Create Or Edit Shop
export const createOrEditShop = async (req, res) => {
    try {
        const validation = createShopSchema.safeParse(req.body);

        if (!validation.success) {
            const errorMsg = validation.error.issues?.[0]?.message || "Invalid Input Data";
            logger.warn(`Shop Validation Failed: ${errorMsg}`);
            return res.status(400).json({ message: errorMsg });
        }

        const { name, city, state, address, latitude, longitude, opensAt, closesAt } = req.body;

        // Only write coordinates when both arrive and parse. A half-set pin is
        // worse than none: it would place the restaurant on the equator.
        const lat = Number(latitude), lon = Number(longitude);
        const hasPin = Number.isFinite(lat) && Number.isFinite(lon)
            && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

        let image;
        if (req.file) {
            image = await uploadImage(req.file.path)
        }

        let shop = await Shop.findOne({ owner: req.userId })
        const isNewShop = !shop;

        // Create Shop
        if (isNewShop) {
            if (!image) return res.status(400).json({ message: "Image is required for creating a shop" });

            shop = await Shop.create({
                name, city, state, address, image, owner: req.userId,
                ...(hasPin && { location: { type: "Point", coordinates: [lon, lat] } }),
                ...(opensAt && { opensAt }),
                ...(closesAt && { closesAt })
            })
        }
        // Edit shop
        else {
            const updateData = { name, city, state, address, owner: req.userId };
            if (image) updateData.image = image;
            if (hasPin) updateData.location = { type: "Point", coordinates: [lon, lat] };
            if (opensAt) updateData.opensAt = opensAt;
            if (closesAt) updateData.closesAt = closesAt;

            shop = await Shop.findByIdAndUpdate(shop._id, updateData, { new: true })
        }

        // `owner` is a User in users_db; this service cannot populate it.
        // The id is enough — the client already knows who it is signed in as.
        await shop.populate("items")
        await invalidateShop(shop._id, shop.city)
        // Loud on purpose: a shop with no pin cannot be dispatched for, and the
        // symptom (riders are never offered the order) looks nothing like the cause.
        if (!shop.location?.coordinates?.length) {
            logger.warn(`Shop ${shop.name} has no coordinates - dispatch cannot rank riders for it`);
        }
        logger.info(`Shop ${shop.name} ${isNewShop ? "Created" : "Updated"} Successfully`);
        return res.status(201).json(shop)

    } catch (error) {
        logger.error(`Create/Edit Shop Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" })
    }
}


// Get My Shop
export const getMyShop = async (req, res) => {
    try {
        const shop = await Shop.findOne({ owner: req.userId }).populate({
            path: "items",
            options: { sort: { updatedAt: -1 } }
        })
        if (!shop) {
            logger.info(`Get My Shop: No shop found for user ${req.userId}`);
            return res.status(200).json(null)
        }
        logger.info(`Get My Shop: Retrieved ${shop.name}`);
        return res.status(200).json(shop)

    } catch (error) {
        logger.error(`Get My Shop Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" })
    }
}


// Get Shop By city
export const getShopByCity = async (req, res) => {
    try {
        const { city } = req.params

        // Cache-aside: this is a read-heavy, rarely-changing list.
        const shops = await cached(KEYS.shopsByCity(city), TTL.city, () =>
            Shop.find({
                // Match city name ignoring case (e.g. "Addis Ababa" = "addis ababa")
                city: { $regex: new RegExp(`^${city}$`, "i") }
            }).populate('items').lean()
        )

        if (shops.length === 0) {
            logger.info(`Get Shop By City: No shops found in ${city}`);
            return res.status(200).json([])
        }

        logger.info(`Get Shop By City: Found ${shops.length} shops in ${city}`);
        return res.status(200).json(shops)

    } catch (error) {
        logger.error(`Get Shop By City Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" })
    }
}