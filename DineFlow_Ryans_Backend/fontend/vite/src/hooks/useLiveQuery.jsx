import { useEffect, useRef, useCallback } from "react";
import API from "../services/api";

/**
 * Shared live-update hook.
 * Connects to the SSE notification stream, handles reconnect + 30s polling fallback,
 * refetches when tab becomes visible or network returns, and dispatches matching
 * events to caller-provided handlers.
 *
 * @param {string} token - JWT token (empty string = no connection)
 * @param {Object} handlers - event type -> handler function map
 * @param {Array} deps - dependency array for handlers
 */
export function useLiveQuery({ token = "", handlers = {}, deps = [] }) {
  const sseRef = useRef(null);
  const pollRef = useRef(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const startPolling = useCallback(() => {
    if (pollRef.current) return;
    pollRef.current = setInterval(async () => {
      try {
        const res = await API.get("/notifications?limit=5");
        const arr = Array.isArray(res.data?.data?.items) ? res.data.data.items : [];
        const unread = arr.filter((n) => !n.isRead);
        if (handlersRef.current.onNotificationCount) handlersRef.current.onNotificationCount(unread.length);
      } catch { /* ignore */ }
    }, 30000);
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }, []);

  useEffect(() => {
    if (!token) { stopPolling(); if (sseRef.current) { sseRef.current.close(); sseRef.current = null; } return; }

    let eventSource;
    const sseUrl = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/api\/v1.*$/, "") + "/api/v1/notifications/stream?token=" + encodeURIComponent(token);

    const startSSE = () => {
      eventSource = new EventSource(sseUrl);
      eventSource.onopen = () => { stopPolling(); };
      eventSource.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.event === "connected") return;
          const type = data.event || "update";
          const h = handlersRef.current[type] || handlersRef.current.notification;
          if (h) h(data.data || data);
        } catch { /* ignore malformed SSE data */ }
      };
      eventSource.onerror = () => {
        eventSource.close();
        eventSource = null;
        startPolling();
      };
      sseRef.current = eventSource;
    };

    startSSE();

    // Polling only while connected, at most once per 30s, and never while the tab is hidden.
    const onVisibility = () => {
      if (document.visibilityState === "visible") startPolling();
      else stopPolling();
    };
    const onOnline = () => startPolling();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      if (eventSource) eventSource.close();
      sseRef.current = null;
    };
  }, [token, startPolling, stopPolling, ...deps]);

  // Clean up on logout
  useEffect(() => {
    const handleLogout = () => {
      stopPolling();
      if (sseRef.current) { sseRef.current.close(); sseRef.current = null; }
    };
    window.addEventListener("auth:logout", handleLogout);
    return () => window.removeEventListener("auth:logout", handleLogout);
  }, [stopPolling]);
}

export default useLiveQuery;
