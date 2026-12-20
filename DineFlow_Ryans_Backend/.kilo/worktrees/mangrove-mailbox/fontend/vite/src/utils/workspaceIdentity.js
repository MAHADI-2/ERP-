export const getWorkspaceUserKey = (userInfo) => {
  if (!userInfo) return null;
  return userInfo._id || userInfo.id || userInfo.email || userInfo.phone || "authenticated";
};
