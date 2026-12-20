import { createContext, useContext, useEffect, useState, useCallback } from "react";
import API from "../services/api";
import { useAuth } from "./AuthContext";

const WorkspaceContext = createContext(null);

export const WorkspaceProvider = ({ children }) => {
  const { userInfo } = useAuth();
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(!userInfo);
  const [error, setError] = useState(null);

  const fetchWorkspace = useCallback(async () => {
    if (!userInfo) {
      setWorkspace(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await API.get("/me/workspace");
      setWorkspace(res.data.data || res.data);
    } catch (err) {
      const status = err.response?.status;
      if (status === 403) {
        // Customer accounts cannot enter the staff portal.
        setError("Customer accounts cannot access the staff portal.");
      } else if (status === 401) {
        setError("Session expired. Please log in again.");
      } else {
        setError(err.response?.data?.message || "Unable to load workspace.");
      }
      setWorkspace(null);
    } finally {
      setLoading(false);
    }
  }, [userInfo]);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  const isEmployee = Boolean(workspace?.employee) || (userInfo && userInfo.role !== "user");
  const homeRoute = workspace?.homeRoute || "/staff/dashboard";

  const value = {
    workspace,
    loading,
    error,
    employee: workspace?.employee || null,
    permissions: workspace?.permissions || [],
    menu: workspace?.menu || [],
    homeRoute,
    refetchWorkspace: fetchWorkspace,
    isStaff: isEmployee,
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
};

export const useWorkspace = () => {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within a WorkspaceProvider");
  return ctx;
};

export default WorkspaceContext;
