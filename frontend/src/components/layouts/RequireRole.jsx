import { useSelector } from "react-redux";
import { Navigate, Outlet } from "react-router-dom";

// Client-side role gate. ProtectedLayout answers "are you signed in"; this one
// answers "are you the right kind of user".
//
// The services already enforce this - requireRole("owner") returns 403 before
// any database work - so this is not the security boundary and must never be
// treated as one. It exists so the interface does not offer a customer the
// restaurant form and then fail them at the API. Defence in depth on the
// server, courtesy on the client.
const RequireRole = ({ roles }) => {
  const { userData, isCheckingAuth } = useSelector((state) => state.user);

  if (isCheckingAuth) {
    return (
      <div className="w-full h-screen flex justify-center items-center bg-bg">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary" />
      </div>
    );
  }

  if (!userData) return <Navigate to="/signin" replace />;

  // Home routes by role, so sending someone there lands them on their own
  // dashboard rather than a dead end.
  if (!roles.includes(userData.role)) return <Navigate to="/home" replace />;

  return <Outlet />;
};

export default RequireRole;
