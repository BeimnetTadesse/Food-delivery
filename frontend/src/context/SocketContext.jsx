import { SERVER_URL } from "@/App";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { io } from "socket.io-client";

const SocketContext = createContext();
export const useSocket = () => useContext(SocketContext);

export const SocketProvider = ({ children }) => {
  const { userData } = useSelector((state) => state.user);
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const retryRef = useRef(null);

  // One socket for the life of the app, created but NOT connected. The server
  // authenticates the handshake from the auth cookie, so connecting before
  // sign-in is rejected — and Socket.IO does not retry after a middleware
  // rejection, which would leave the live connection dead until a reload.
  useEffect(() => {
    const instance = io(SERVER_URL || undefined, {
      withCredentials: true,
      path: "/socket.io",
      transports: ["websocket", "polling"],
      autoConnect: false,
    });

    instance.on("connect", () => setConnected(true));
    instance.on("disconnect", () => setConnected(false));
    instance.on("connect_error", (err) => {
      setConnected(false);
      if (err?.message === "unauthorized") {
        // Either signed out, or the cookie had not landed yet. Retry shortly;
        // the effect below stops retrying once there is no session.
        clearTimeout(retryRef.current);
        retryRef.current = setTimeout(() => {
          if (!instance.connected && !instance.active) instance.connect();
        }, 2000);
      }
    });

    setSocket(instance);
    return () => {
      clearTimeout(retryRef.current);
      instance.disconnect();
    };
  }, []);

  // Connect on sign-in, disconnect on sign-out.
  useEffect(() => {
    if (!socket) return;

    if (userData?._id) {
      if (!socket.connected && !socket.active) socket.connect();
    } else {
      clearTimeout(retryRef.current);
      if (socket.connected || socket.active) socket.disconnect();
    }
  }, [socket, userData?._id]);

  // Ask the server to put us in an order's room. It checks that we are that
  // order's customer, one of its shop owners, or its assigned rider, and
  // answers { ok: false } if we are not.
  const subscribeToOrder = useCallback(
    (orderId) =>
      new Promise((resolve) => {
        if (!socket || !orderId) return resolve({ ok: false });
        socket.emit("subscribe:order", orderId, (ack) => resolve(ack ?? { ok: false }));
      }),
    [socket]
  );

  const unsubscribeFromOrder = useCallback(
    (orderId) => socket?.emit("unsubscribe:order", orderId),
    [socket]
  );

  return (
    <SocketContext.Provider
      value={{ socket, connected, subscribeToOrder, unsubscribeFromOrder }}
    >
      {children}
    </SocketContext.Provider>
  );
};
