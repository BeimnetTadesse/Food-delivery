// shared/auth.js — JWT verification + role gate. Imported by all four services.
// The token is issued by user-auth with payload { userId, role } so that every
// service can authorize LOCALLY, without calling user-auth on the request path.
import jwt from "jsonwebtoken";

export const verifyJwt = (req, res, next) => {
  const token = req.cookies?.token || req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ message: "Unauthorized: no token" });
  try {
    const { userId, role } = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = userId;
    req.role = role;
    next();
  } catch (err) {
    const expired = err.name === "TokenExpiredError";
    return res.status(401).json({ message: expired ? "Token expired" : "Invalid token" });
  }
};

// requireRole("owner") / requireRole("user", "owner")
export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.role)
    ? next()
    : res.status(403).json({ message: "Forbidden: role not permitted" });

// Guards service-to-service endpoints that must never be reachable through Nginx.
export const internalOnly = (req, res, next) =>
  req.headers["x-internal-key"] === process.env.INTERNAL_KEY
    ? next()
    : res.status(403).json({ message: "Forbidden: internal endpoint" });

export const signToken = (userId, role) =>
  jwt.sign({ userId, role }, process.env.JWT_SECRET, { expiresIn: "7d" });
