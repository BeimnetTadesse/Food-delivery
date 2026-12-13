// The SPA and the API share one origin behind Nginx, so the cookie needs
// neither SameSite=None nor Secure. Flip `secure` on only behind HTTPS.
export const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.COOKIE_SECURE === "true",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

// Strip anything the client must never see.
export const publicUser = (user) => {
  const u = user.toObject ? user.toObject() : { ...user };
  delete u.password;
  delete u.resetOtp;
  delete u.otpExpires;
  delete u.socketId;
  return u;
};
