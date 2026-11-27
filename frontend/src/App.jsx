
import { useEffect, useState } from "react";

import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";

import { MotionConfig } from "framer-motion";
import { Toaster } from "react-hot-toast";
import toast from "react-hot-toast";

import Navbar, {
  dashboardPaths,
} from "./components/Navbar";

import Home from "./pages/Home";
import Auth from "./pages/Auth";
import DriverDashboard from "./pages/DriverDashboard";
import MechanicDashboard from "./pages/MechanicDashboard";
import FuelDashboard from "./pages/FuelDashboard";
import AdminDashboard from "./pages/AdminDashboard";

import { api } from "./services/api";

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) {
      window.scrollTo({
        top: 0,
        behavior: "instant",
      });
    }
  }, [pathname, hash]);

  return null;
}

function ProtectedRoute({
  user,
  role,
  children,
}) {
  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  if (user.role !== role) {
    return (
      <Navigate
        to={dashboardPaths[user.role] || "/"}
        replace
      />
    );
  }

  return children;
}

function Application() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] =
    useState("");

  async function initialize() {
    setLoading(true);
    setConnectionError("");

    try {
      const account = await api.me();
      setUser(account);
    } catch (error) {
      setUser(null);

      if (error.status !== 401) {
        setConnectionError(error.message);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    initialize();

    function sessionExpired() {
      setUser(null);

      toast.error(
        "Your session has expired. Please sign in again.",
        { id: "session-expired" }
      );
    }

    window.addEventListener(
      "helpers-hub:session-expired",
      sessionExpired
    );

    return () => {
      window.removeEventListener(
        "helpers-hub:session-expired",
        sessionExpired
      );
    };
  }, []);

  async function logout() {
    try {
      await api.logout();
      setUser(null);

      toast.success(
        "Logged out successfully."
      );
    } catch (error) {
      toast.error(error.message);
    }
  }

  const props = {
    user,
    onUpdate: setUser,
    onLogout: logout,
  };

  if (loading) {
    return (
      <div className="app-loader">
        <div className="spinner" />
        <h2>Helpers Hub</h2>
        <p>Connecting to the server...</p>
      </div>
    );
  }

  return (
    <>
      <ScrollManager />

      <Navbar
        user={user}
        onLogout={logout}
      />

      {connectionError && (
        <div className="connection-banner">
          <span>{connectionError}</span>

          <button
            className="btn btn-outline small"
            onClick={initialize}
          >
            Retry Connection
          </button>
        </div>
      )}

      <Routes>
        <Route
          path="/"
          element={<Home user={user} />}
        />

        <Route
          path="/auth"
          element={
            <Auth
              user={user}
              onLogin={setUser}
            />
          }
        />

        <Route
          path="/driver"
          element={
            <ProtectedRoute
              user={user}
              role="driver"
            >
              <DriverDashboard {...props} />
            </ProtectedRoute>
          }
        />

        <Route
          path="/mechanic"
          element={
            <ProtectedRoute
              user={user}
              role="mechanic"
            >
              <MechanicDashboard {...props} />
            </ProtectedRoute>
          }
        />

        <Route
          path="/fuel"
          element={
            <ProtectedRoute
              user={user}
              role="fuel_owner"
            >
              <FuelDashboard {...props} />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin"
          element={
            <ProtectedRoute
              user={user}
              role="admin"
            >
              <AdminDashboard {...props} />
            </ProtectedRoute>
          }
        />

        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />
      </Routes>

      <Toaster
        position="top-right"
        toastOptions={{
          duration: 4000,

          style: {
            background: "#142633",
            color: "#f8fafc",
            border: "1px solid #29404f",
          },
        }}
      />
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Application />
      </BrowserRouter>
    </MotionConfig>
  );
}
