import axios from "axios";
const API=axios.create({
    baseURL:import.meta.env.VITE_API_BASE_URL
})

const paymentBaseURL = import.meta.env.VITE_PAYMENT_API_BASE_URL
    || import.meta.env.VITE_API_BASE_URL?.replace(/\/api\/v1\/?$/, "/api");

export const PAYMENT_API = axios.create({ baseURL: paymentBaseURL });

const attachAuthToken = (config) => {
    let userInfo = null;
    try {
        userInfo = JSON.parse(localStorage.getItem("userInfo") || "null");
    } catch {
        localStorage.removeItem("userInfo");
    }
    if (userInfo?.token) {
        config.headers.Authorization = `Bearer ${userInfo.token}`;
    }
    return config;
};

API.interceptors.request.use(attachAuthToken);
PAYMENT_API.interceptors.request.use(attachAuthToken);

API.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status;
    if (status === 401) {
      try { localStorage.removeItem("userInfo"); } catch { /* ignore */ }
      window.dispatchEvent(new Event("auth:logout"));
    }
    // 403, 404, and other errors: do NOT clear the token; let the component handle it.
    return Promise.reject(error);
  }
);

export default API