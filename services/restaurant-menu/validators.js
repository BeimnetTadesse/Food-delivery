import { z } from "zod";
import { CATEGORIES } from "./categories.js";

export const createShopSchema = z.object({
    name: z.string().min(2, "Shop name is required"),
    city: z.string().min(2, "City is required"),
    state: z.string().min(2, "State is required"),
    address: z.string().min(5, "Address is required"),
    // Sent by the map picker. Optional so an existing shop can be edited
    // without one, but dispatch cannot rank riders for a shop that has none,
    // so the form always sends a pin.
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    opensAt: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM").optional(),
    closesAt: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM").optional()
});

export const createItemSchema = z.object({
    name: z.string().min(2, "Item name is required"),
    category: z.enum(CATEGORIES),
    foodType: z.enum(["veg", "non-veg"]),
    price: z.coerce.number().min(0, "Price must be a positive number"),
    description: z.string().max(300).optional(),
    // Arrives from a form, so it is the string "true"/"false", not a boolean.
    isAvailable: z.enum(["true", "false"]).optional()
});

