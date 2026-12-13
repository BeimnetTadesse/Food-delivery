import express from "express";
import { verifyJwt, requireRole } from "../../../shared/auth.js";
import { getAssignments, acceptAssignment, getCurrentOrder,
         getTodayDeliveries, getRoute } from "../controllers/track.controllers.js";

const trackRouter = express.Router();

trackRouter.get("/assignments", verifyJwt, requireRole("deliveryBoy"), getAssignments);
trackRouter.post("/assignments/:assignmentId/accept", verifyJwt, requireRole("deliveryBoy"), acceptAssignment);
trackRouter.get("/current-order", verifyJwt, requireRole("deliveryBoy"), getCurrentOrder);
trackRouter.get("/today-deliveries", verifyJwt, requireRole("deliveryBoy"), getTodayDeliveries);

// Customer and owner can both pull the road route; the ACL decides.
trackRouter.get("/route/:orderId", verifyJwt, getRoute);

export default trackRouter;
