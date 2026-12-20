export const adminPathToStaffPath = (pathname) => {
  const normalizedPath = String(pathname || "").replace(/\/+$/, "");

  if (normalizedPath === "/admin" || normalizedPath === "/admin/dashboard") {
    return "/staff/dashboard";
  }

  if (normalizedPath.startsWith("/admin/")) {
    return `/staff${normalizedPath.slice("/admin".length)}`;
  }

  return "/staff/dashboard";
};
