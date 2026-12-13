import mongoose from "mongoose";
import { CATEGORIES } from "../categories.js";

const itemSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
    },
    description: {
        type: String,
        trim: true,
        maxlength: 300,
    },
    image: {
        type: String,
        required: true,
    },
    shop: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Shop"
    },
    category: {
        type: String,
        enum: CATEGORIES,
        required: true
    },
    price: {
        type: Number,
        min: 0,
        required: true
    },
    foodType: {
        type: String,
        enum: ["veg", "non-veg"],
        required: true
    },
    // Proposal 4.1: "store management, item CRUD, availability". An owner marks
    // a dish sold out instead of deleting it, so the menu and its history stay
    // intact and it can be brought back in one click.
    isAvailable: {
        type: Boolean,
        default: true
    },
    rating: {
        average: { type: Number, default: 0 },
        userCount: { type: Number, default: 0 }
    }
}, { timestamps: true })

itemSchema.index({ shop: 1, category: 1 })
itemSchema.index({ category: 1 })
itemSchema.index({ name: "text" })

const Item = mongoose.model("Item", itemSchema)

export default Item