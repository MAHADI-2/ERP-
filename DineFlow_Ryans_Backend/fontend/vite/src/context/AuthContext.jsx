import { createContext, useCallback, useContext, useState } from "react";
const AuthContext = createContext();
import API from "../services/api";
import { clearSessionAndNotify } from "../utils/logout";
import { unwrapAuthSession } from "../utils/authSession";

const readStoredUser = () => {
  try {
    const storedUserInfo = localStorage.getItem("userInfo");
    return storedUserInfo ? JSON.parse(storedUserInfo) : null;
  } catch {
    localStorage.removeItem("userInfo");
    return null;
  }
};

const normalizeContact = (contact) => {
  if (!contact) return {};
  if (typeof contact === "string") {
    const trimmed = contact.trim();
    if (!trimmed) return {};
    return trimmed.includes("@") ? { email: trimmed } : { phone: trimmed };
  }
  if (typeof contact === "object") {
    return contact;
  }
  return {};
};

export const AuthProvider = ({ children }) => {
  const [userInfo, setUserInfo] = useState(readStoredUser);

  const saveSession = (response) => {
    const session = unwrapAuthSession(response);
    if (session?.token && session.user) {
      const signedInUser = { ...session.user, token: session.token };
      localStorage.setItem("userInfo", JSON.stringify(signedInUser));
      setUserInfo(signedInUser);
    }
    return response;
  };

  const post = async (path, payload, establishSession = false) => {
    const { data } = await API.post(path, payload);
    return establishSession ? saveSession(data) : data;
  };

  const verifyOtp = (contact, otp) => post("/auth/verify-otp", { ...normalizeContact(contact), otp }, true);
  const verifyLoginOtp = (contact, otp) => post("/auth/verify-login-otp", { ...normalizeContact(contact), otp }, true);
  const sendLoginOtp = (contact) => post("/auth/login-otp", normalizeContact(contact));
  const resendOtp = (contact) => post("/auth/resend-otp", normalizeContact(contact));
  const registration = (payload, email, password, phone) => post(
    "/auth/register",
    typeof payload === "object"
      ? payload
      : { name: payload, email, password, phone }
  );
  const login = (payload, password) => post(
    "/auth/login",
    typeof payload === "object" ? payload : { email: payload, password },
    true
  );

  const logout = useCallback(() => clearSessionAndNotify({
    token: userInfo?.token,
    clearSession: () => {
      setUserInfo(null);
      localStorage.removeItem("userInfo");
    },
    requestLogout: (token) => API.post("/auth/logout", {}, {
      headers: { Authorization: `Bearer ${token}` },
    }),
    onError: (error) => console.error("Logout API request failed:", error?.message || "Unknown error"),
  }), [userInfo]);

  const updateUser = useCallback((updates) => {
    setUserInfo((current) => {
      if (!current) return current;
      const updated = { ...current, ...updates };
      localStorage.setItem("userInfo", JSON.stringify(updated));
      return updated;
    });
  }, []);

  return (
    <AuthContext.Provider value={{ userInfo, verifyOtp, verifyLoginOtp, sendLoginOtp, resendOtp, login, logout, registration, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);