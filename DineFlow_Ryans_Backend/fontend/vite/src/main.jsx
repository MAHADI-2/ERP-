import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import './index.css'
import { AuthProvider } from './context/AuthContext.jsx'


ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
    <AuthProvider>

     <App />

    </AuthProvider>
  </BrowserRouter>
  </React.StrictMode>,
)

window.addEventListener("auth:logout", () => {
  const { pathname } = window.location;
  // Never redirect when already on an auth page: that would reload the page
  // and re-trigger the same 401, creating an endless redirect loop.
  if (pathname === "/login" || pathname === "/register") return;
  window.location.href = "/login";
});