import mongoose from "mongoose";

// Owns tracking_db. No `ref` to User, Order or Shop: those documents live in
// other services' databases and are never populated from here (ADR-001).
const deliveryAssignmentSchema = new mongoose.Schema({
    order:       { type: mongoose.Schema.Types.ObjectId, required: true },
    shop:        { type: mongoose.Schema.Types.ObjectId },
    shopOrderId: { type: mongoose.Schema.Types.ObjectId, required: true },

    // Snapshots taken from the dispatch event, so the rider's screen and the
    // earnings summary need no call into orders_db.
    shopName:    String,
    subtotal:    Number,
    items:       [{ name: String, price: Number, quantity: Number }],
    pickup:      { lat: Number, lon: Number },
    dropoff:     { lat: Number, lon: Number, text: String },

    broadcastedTo: [{ type: mongoose.Schema.Types.ObjectId }],
    assignedTo:    { type: mongoose.Schema.Types.ObjectId, default: null },

    status: {
        type: String,
        enum: ["BroadCasted", "Assigned", "Completed", "Cancelled"],
        default: "BroadCasted",
    },

    // Which dispatch wave we are on, and the scores that produced it. Kept so
    // the report can show the ranking actually used for a given order.
    wave:   { type: Number, default: 0 },
    ranked: [{ riderId: mongoose.Schema.Types.ObjectId, travelTimeSeconds: Number,
               activeOrders: Number, score: Number }],

    acceptedAt:  Date,
    completedAt: Date,
}, { timestamps: true });

deliveryAssignmentSchema.index({ assignedTo: 1, status: 1 });
deliveryAssignmentSchema.index({ broadcastedTo: 1, status: 1 });
deliveryAssignmentSchema.index({ order: 1 });
deliveryAssignmentSchema.index({ shopOrderId: 1 }, { unique: true });
deliveryAssignmentSchema.index({ completedAt: -1 });

export default mongoose.model("DeliveryAssignment", deliveryAssignmentSchema);
