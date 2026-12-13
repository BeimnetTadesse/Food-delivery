import express from "express";
import { verifyJwt, requireRole } from "../../../shared/auth.js";
import { getCurrentUser, updateUserLocation, updateProfile, changePassword }
  from "../controllers/user.controllers.js";

const userRouter = express.Router();

userRouter.get("/current", verifyJwt, getCurrentUser);
userRouter.put("/update-profile", verifyJwt, updateProfile);
userRouter.put("/change-password", verifyJwt, changePassword);
// Only riders report a location, and only as a coarse fallback: the live
// position lives in Redis and is checkpointed here by tracking-dispatch.
userRouter.post("/update-location", verifyJwt, requireRole("deliveryBoy"), updateUserLocation);

export default userRouter;
