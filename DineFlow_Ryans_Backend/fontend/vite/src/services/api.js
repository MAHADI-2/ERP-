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

/*
 * Response handling rules:
 * - 401: clear the session ONCE (only when a session actually existed),
 *   dispatch a single "auth:logout" event, and stop. Never retry on 401.
 * - Network errors and 5xx: retry at most 2 times with a growing delay.
 * Everything else is rejected as-is.
 */
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 1000;

API.interceptors.response.use(
  (res) => res,
  async (error) => {
    const { config, response } = error;
    const status = response?.status;
    const isNetworkError = !response;
    const isServerError = Boolean(status && status >= 500);

    if ((isNetworkError || isServerError)) {
      const retries = Number(config.__retries || 0);
      if (retries < MAX_RETRIES) {
        config.__retries = retries + 1;
        await new Promise((resolve) => setTimeout(resolve, RETRY_BASE_MS * config.__retries));
        return API(config);
      }
    }

    if (status === 401) {
      let hadSession = false;
      try { hadSession = !!localStorage.getItem("userInfo"); } catch { /* ignore */ }
      try { localStorage.removeItem("userInfo"); } catch { /* ignore */ }
      // Clear the session once and stop. Only notify when we actually cleared a session
      // so repeated 401s while logged out cannot trigger a redirect loop.
      if (hadSession) {
        window.dispatchEvent(new Event("auth:logout"));
      }
    }
    // 403, 404, and other errors: do NOT clear the token; let the component handle it.
    return Promise.reject(error);
  }
);

/* ------------------------------------------------------------------ */
/* Category cache: fetch categories/menu (and /categories) at most    */
/* once per page load. Shared by Navbar and BuyingGuide.              */
/* ------------------------------------------------------------------ */
let menuCache = null;
let menuLoading = null;
let rootsCache = null;
let rootsLoading = null;

export const fetchCategoryMenu = async () => {
  if (menuCache !== null) return menuCache;
  if (menuLoading) return menuLoading;
  menuLoading = API.get("/categories/menu")
    .then((res) => {
      const data = Array.isArray(res.data?.data) ? res.data.data : [];
      menuCache = data;
      menuLoading = null;
      return data;
    })
    .catch((err) => {
      menuLoading = null;
      throw err;
    });
  return menuLoading;
};

export const fetchCategoryRoots = async () => {
  if (rootsCache !== null) return rootsCache;
  if (rootsLoading) return rootsLoading;
  rootsLoading = API.get("/categories")
    .then((res) => {
      const allCategories = Array.isArray(res.data?.data) ? res.data.data : [];
      const roots = allCategories.filter((category) => !category.parent);
      rootsCache = roots.map(({ name, slug }) => ({ name, slug }));
      rootsLoading = null;
      return rootsCache;
    })
    .catch((err) => {
      rootsLoading = null;
      throw err;
    });
  return rootsLoading;
};

export default API
