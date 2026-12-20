export const clearSessionAndNotify = ({ token, clearSession, requestLogout, onError }) => {
  try {
    clearSession();
  } catch (error) {
    onError(error);
  }
  if (!token) return Promise.resolve();

  try {
    return Promise.resolve(requestLogout(token)).catch((error) => {
      onError(error);
    });
  } catch (error) {
    onError(error);
    return Promise.resolve();
  }
};

export const logoutFromNavbar = ({ logout, closeMenu, navigate }) => {
  closeMenu();
  let pendingLogout;
  try {
    pendingLogout = logout();
  } catch (error) {
    console.error("Logout failed:", error?.message || "Unknown error");
  }
  navigate("/", { replace: true });
  void Promise.resolve(pendingLogout).catch((error) => {
    console.error("Logout failed:", error?.message || "Unknown error");
  });
};
