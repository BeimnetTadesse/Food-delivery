import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import orderApi from "../../api/orderApi";
import { addMyOrder, clearCart } from "../../redux/userSlice";
import { Button } from "@/components/ui/button";

// Where Chapa sends the customer after they pay.
//
// The browser is NOT trusted here. It carries only an order id; the server
// looks up the transaction reference it generated when the order was created
// and asks the gateway directly whether the money arrived. A customer cannot
// mark an order paid by editing this URL.
const PaymentReturn = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const orderId = params.get("orderId");

  const [state, setState] = useState("checking");   // checking | paid | failed
  const [message, setMessage] = useState("");
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;        // React runs effects twice in dev
    ran.current = true;

    if (!orderId) {
      setState("failed");
      setMessage("This link is missing its order reference.");
      return;
    }

    (async () => {
      try {
        const data = await orderApi.verifyPayment({ orderId });
        dispatch(addMyOrder(data.newOrder));
        dispatch(clearCart());
        setState("paid");
        setTimeout(() => navigate("/order-placed", { state: { order: data.newOrder } }), 900);
      } catch (error) {
        setState("failed");
        setMessage(
          error?.response?.data?.message ||
            "We could not confirm this payment. If money left your account, contact support with your order number."
        );
      }
    })();
  }, [orderId, dispatch, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FDFBF7] px-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-black/5 shadow-sm p-8 text-center">
        {state === "checking" && (
          <>
            <Loader2 className="size-10 mx-auto animate-spin text-[#E8613C]" />
            <h1 className="mt-5 text-xl font-bold text-[#0E3B2E]">Confirming your payment</h1>
            <p className="mt-2 text-sm text-gray-500">
              Checking with the payment provider. This takes a moment — please don’t close this page.
            </p>
          </>
        )}

        {state === "paid" && (
          <>
            <CheckCircle2 className="size-10 mx-auto text-green-600" />
            <h1 className="mt-5 text-xl font-bold text-[#0E3B2E]">Payment confirmed</h1>
            <p className="mt-2 text-sm text-gray-500">Taking you to your order…</p>
          </>
        )}

        {state === "failed" && (
          <>
            <XCircle className="size-10 mx-auto text-red-500" />
            <h1 className="mt-5 text-xl font-bold text-[#0E3B2E]">Payment not confirmed</h1>
            <p className="mt-2 text-sm text-gray-500">{message}</p>
            <div className="mt-6 flex gap-3 justify-center">
              <Button
                variant="outline"
                className="rounded-full px-5"
                onClick={() => navigate("/my-orders")}
              >
                My orders
              </Button>
              <Button
                className="rounded-full px-5 bg-[#0E3B2E] hover:bg-[#15523f]"
                onClick={() => navigate("/home")}
              >
                Back to forkly
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default PaymentReturn;
