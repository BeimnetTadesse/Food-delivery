import mongoose from "mongoose"

const shopSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    image: {
        type: String,
        required: true,
    },
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        // lives in users_db — no ref, never populated here (ADR-001)
        required: true
    },
    city: {
        type: String,
        required: true,
    },
    state: {
        type: String,
        required: true,
    },
    address: {
        type: String,
        required: true,
    },
    // The pickup point. Scored dispatch ranks riders by travel time to this
    // coordinate, so a shop without one cannot be dispatched for: order
    // creation copies `location` onto the sub-order as `pickup`, and a null
    // pickup leaves the ranking with no origin. The seeder wrote this field
    // through the raw driver, which is why seeded restaurants worked while
    // every restaurant created in the app silently did not - Mongoose strips
    // paths that are not in the schema.
    location: {
        type: { type: String, enum: ["Point"], default: "Point" },
        // [longitude, latitude] - GeoJSON order, the opposite of how it is said
        coordinates: { type: [Number], default: undefined }
    },

    // Proposal 2.1: owners "update store hours". Local time, 24-hour clock.
    opensAt: {
        type: String,
        default: "08:00"
    },
    closesAt: {
        type: String,
        default: "22:00"
    },

    items: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Item"
    }]

}, { timestamps: true })

shopSchema.index({ city: 1, state: 1 })
shopSchema.index({ name: "text" })
// Lets this service answer "which restaurants are near here" directly, and is
// the index the proposal's risk register asks to validate (section 8).
shopSchema.index({ location: "2dsphere" })

const Shop = mongoose.model("Shop", shopSchema)

export default Shop