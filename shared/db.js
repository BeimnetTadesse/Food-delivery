// shared/db.js — each service connects to its OWN logical database.
// No service ever opens a connection to another service's database.
import mongoose from "mongoose";
import logger from "./logger.js";

const connectDB = async (serviceName) => {
  try {
    await mongoose.connect(process.env.MONGODB_URL);
    logger.info(`${serviceName}: mongo connected -> ${mongoose.connection.name}`);
  } catch (e) {
    logger.error(`${serviceName}: mongo connection failed: ${e.message}`);
    process.exit(1);
  }
};

export default connectDB;
