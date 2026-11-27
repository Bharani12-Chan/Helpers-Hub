
import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  ShieldPlus, Menu, X, LogOut, LayoutDashboard,
} from "lucide-react";
import { ROLE_LABELS } from "../services/api";

export const dashboardPaths = {
  driver: "/driver",
  mechanic: "/mechanic",
  fuel_owner: "/fuel",
  admin: "/admin",
};

export default function Navbar({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  async function logout() {
    await onLogout();
    setOpen(false);
    navigate("/");
  }

  return (
    <header className="navbar">
      <div className="nav-inner container">
        <Link
          to="/"
          className="brand"
          onClick={() => setOpen(false)}
        >
          <span className="brand-icon">
            <ShieldPlus size={25} />
          </span>
          Helpers<span>Hub</span>
        </Link>

        <button
          className="menu-toggle icon-btn"
          aria-label="Toggle navigation"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>

        <nav className={`nav-links ${open ? "nav-open" : ""}`}>
          <NavLink to="/" onClick={() => setOpen(false)}>
            Home
          </NavLink>

          <Link to="/#services" onClick={() => setOpen(false)}>
            Services
          </Link>

          <Link to="/#about" onClick={() => setOpen(false)}>
            About
          </Link>

          {user ? (
            <>
              <NavLink
                to={dashboardPaths[user.role]}
                onClick={() => setOpen(false)}
              >
                <LayoutDashboard size={17} /> Dashboard
              </NavLink>

              <span className="badge">
                {ROLE_LABELS[user.role]}
              </span>

              <button className="btn btn-outline" onClick={logout}>
                <LogOut size={17} /> Logout
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              className="btn btn-primary"
              onClick={() => setOpen(false)}
            >
              Get Started
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
