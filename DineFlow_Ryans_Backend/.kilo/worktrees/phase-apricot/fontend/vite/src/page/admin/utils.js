import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";

export const money = (amount) => Number(amount || 0).toLocaleString("en-BD");
export const resolveImage = (url) => {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  const base = import.meta.env.VITE_API_BASE_URL;
  const origin = base ? base.replace(/\/api\/v1.*$/, "") : "";
  return origin ? `${origin}${url}` : url;
};

export const useAdmin = () => {
  const { userInfo } = useAuth();
  return userInfo;
};

export const fetchAdmin = async (path, opts = {}) => {
  const res = await API.get(path, opts);
  return res.data;
};
