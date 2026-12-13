import { z } from "zod";

export const placeOrderSchema = z.object({
    cartItems: z.array(z.object({
        id: z.string(),
        shop: z.string(),
        price: z.coerce.number().min(0, "Price must be a positive number"),
        quantity: z.number().min(1),
        name: z.string()
    })).min(1, "Cart cannot be empty"),
    paymentMethod: z.enum(["COD", "Online"], {
        required_error: "Payment method is required"
    }),
    deliveryAddress: z.object({
        text: z.string(),
        latitude: z.number(),
        longitude: z.number()
    }, {
        required_error: "Delivery address is required"
    }),
    totalAmount: z.number().min(0, "Total amount must be a positive number")
});

