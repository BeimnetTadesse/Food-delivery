import { Navigate, Route, Routes } from "react-router-dom"
import SignUp from "./pages/auth/SignUp"
import SignIn from "./pages/auth/SignIn"
import ForgotPassword from "./pages/auth/ForgotPassword"
import { Toaster } from "sonner"
import useGetCurrentUser from "./hooks/useGetCurrentUser"
import { useSelector } from "react-redux"
import Home from "./pages/Home"
import CreateEditShop from "./pages/shop/CreateEditShop"
import AddItem from "./pages/shop/AddItem"
import EditItem from "./pages/shop/EditItem"
import CartPage from "./pages/order/CartPage"
import CheckOut from "./pages/order/CheckOut"
import OrderPlaced from "./pages/order/OrderPlaced"
import MyOrders from "./pages/order/MyOrders"
import TrackOrderPage from "./pages/order/TrackOrderPage"
import Shop from "./pages/shop/Shop"
import LandingPage from "./pages/LandingPage"
import ProtectedLayout from "./components/layouts/ProtectedLayout"
import GuestFriendlyLayout from "./components/layouts/GuestFriendlyLayout"
import RequireRole from "./components/layouts/RequireRole"
import PaymentReturn from "./pages/order/PaymentReturn"
import Profile from "./pages/Profile"
import ScrollToTop from "./components/ScrollToTop"

// Same origin. The SPA and all four services sit behind one Nginx port, so
// every request is a relative /api/... path: no CORS, no port numbers, and the
// HttpOnly auth cookie is sent on the WebSocket handshake without special cases.
// Set VITE_SERVER_URL only to point a dev build at a gateway somewhere else.
export const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? "";


const App = () => {
  useGetCurrentUser()
  const { userData } = useSelector((state) => state.user);

  return (
    <>
      <ScrollToTop />
      <Toaster position="top-center" />
      <Routes>
        {/* ----------- Public Routes ----------- */}
        <Route path="/" element={<LandingPage />} />
        <Route
          path="/signup"
          element={!userData ? <SignUp /> : <Navigate to={"/home"} />}
        />
        <Route
          path="/signin"
          element={!userData ? <SignIn /> : <Navigate to={"/home"} />}
        />
        <Route
          path="/forgot-password"
          element={!userData ? <ForgotPassword /> : <Navigate to={"/home"} />}
        />

        {/* ----------- Guest Friendly Routes ----------- */}
        <Route element={<GuestFriendlyLayout />}>
          <Route path="/home" element={<Home />} />
          <Route path="/shop/:shopId" element={<Shop />} />
        </Route>

        {/* ----------- Protected Routes ----------- */}
        <Route element={<ProtectedLayout />}>
          {/* Any signed-in role */}
          <Route path="/profile" element={<Profile />} />
          <Route path="/my-orders" element={<MyOrders />} />
          <Route path="/track-order/:orderId" element={<TrackOrderPage />} />

          {/* Restaurant owners only. The services enforce this too; the guard
              is here so the interface never offers a customer a form that the
              API would refuse. */}
          <Route element={<RequireRole roles={["owner"]} />}>
            <Route path="/create-edit-shop" element={<CreateEditShop />} />
            <Route path="/add-item" element={<AddItem />} />
            <Route path="/edit-item/:itemId" element={<EditItem />} />
          </Route>

          {/* Customers only: an owner or a rider has no cart. */}
          <Route element={<RequireRole roles={["user"]} />}>
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckOut />} />
            <Route path="/order-placed" element={<OrderPlaced />} />
            {/* Chapa sends the customer back here after their payment. */}
            <Route path="/payment-return" element={<PaymentReturn />} />
          </Route>
        </Route>
      </Routes>
    </>
  )
}
export default App