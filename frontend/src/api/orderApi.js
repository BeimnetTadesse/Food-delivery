import axios from "axios";
import { SERVER_URL } from "../App";

const orderApi = {
    getMyOrders: async () => {
        const res = await axios.get(`${SERVER_URL}/api/order/my-orders`, {
            withCredentials: true,
        });
        return res.data;
    },

    placeOrder: async (orderData) => {
        const res = await axios.post(
            `${SERVER_URL}/api/order/place-order`,
            orderData,
            { withCredentials: true }
        );
        return res.data;
    },

    verifyPayment: async (paymentData) => {
        const res = await axios.post(`${SERVER_URL}/api/order/verify-payment`, paymentData, {
            withCredentials: true
        });
        return res.data;
    },

    getOrderById: async (orderId) => {
        const res = await axios.get(
            `${SERVER_URL}/api/order/get-order-by-id/${orderId}`,
            { withCredentials: true }
        );
        return res.data;
    },

    // The four rider endpoints moved to the tracking-dispatch service.
    getAssignments: async () => {
        const res = await axios.get(`${SERVER_URL}/api/track/assignments`, {
            withCredentials: true,
        });
        return res.data;
    },

    getCurrentOrder: async () => {
        const res = await axios.get(`${SERVER_URL}/api/track/current-order`, {
            withCredentials: true,
        });
        return res.data;
    },

    acceptOrder: async (assignmentId) => {
        const res = await axios.post(
            `${SERVER_URL}/api/track/assignments/${assignmentId}/accept`,
            {},
            { withCredentials: true }
        );
        return res.data;
    },

    sendDeliveryOtp: async (data) => {
        const res = await axios.post(
            `${SERVER_URL}/api/order/send-delivery-otp`,
            data,
            { withCredentials: true }
        );
        return res.data;
    },

    verifyDeliveryOtp: async (data) => {
        const res = await axios.post(
            `${SERVER_URL}/api/order/verify-delivery-otp`,
            data,
            { withCredentials: true }
        );
        return res.data;
    },

    getTodayDeliveries: async () => {
        const res = await axios.get(`${SERVER_URL}/api/track/today-deliveries`, { withCredentials: true });
        return res.data;
    },

    // Road geometry and ETA from OSRM, served by tracking-dispatch behind the
    // same per-order access check as the socket room.
    getRoute: async (orderId) => {
        const res = await axios.get(`${SERVER_URL}/api/track/route/${orderId}`, {
            withCredentials: true,
        });
        return res.data;
    },

    updateOrderStatus: async (orderId, shopId, status) => {
        const res = await axios.post(
            `${SERVER_URL}/api/order/update-status/${orderId}/${shopId}`,
            { status },
            { withCredentials: true }
        );
        return res.data;
    }
};

export default orderApi;
