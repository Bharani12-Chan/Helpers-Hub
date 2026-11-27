
import { useRef, useState } from "react";

import {
  Link,
  Navigate,
  useNavigate,
  useSearchParams,
} from "react-router-dom";

import { motion } from "framer-motion";

import {
  ShieldPlus,
  Eye,
  EyeOff,
  CarFront,
  Wrench,
  Fuel,
  ArrowRight,
} from "lucide-react";

import toast from "react-hot-toast";

import { api } from "../services/api";

import {
  dashboardPaths,
} from "../components/Navbar";

export default function Auth({
  user,
  onLogin,
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [register, setRegister] = useState(
    params.get("mode") === "register"
  );

  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submitting = useRef(false);

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    role: "driver",
    password: "",
    confirmPassword: "",
  });

  if (user) {
    return (
      <Navigate
        to={dashboardPaths[user.role]}
        replace
      />
    );
  }

  function update(e) {
    setForm((old) => ({
      ...old,
      [e.target.name]: e.target.value,
    }));

    setError("");
  }

  function changeMode() {
    setRegister(!register);
    setError("");

    setForm((old) => ({
      ...old,
      password: "",
      confirmPassword: "",
    }));
  }

  async function submit(e) {
    e.preventDefault();

    if (submitting.current) return;

    setError("");

    if (
      register &&
      form.password !== form.confirmPassword
    ) {
      setError("Passwords do not match.");
      return;
    }

    if (
      new TextEncoder().encode(form.password).length > 72
    ) {
      setError("Password is too long.");
      return;
    }

    submitting.current = true;
    setBusy(true);

    try {
      const account = register
        ? await api.register({
            name: form.name,
            email: form.email,
            phone: form.phone,
            role: form.role,
            password: form.password,
          })
        : await api.login({
            email: form.email,
            password: form.password,
          });

      onLogin(account);

      toast.success(
        register
          ? "Account created successfully!"
          : "Welcome back!"
      );

      navigate(
        dashboardPaths[account.role],
        { replace: true }
      );
    } catch (err) {
      setError(err.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="container auth-layout">

        <div className="auth-visual">
          <span className="brand-icon">
            <ShieldPlus />
          </span>

          <h1>
            Every road.
            <br />
            Every journey.
          </h1>

          <h2 className="gradient-text">
            We've got you connected.
          </h2>

          <p>
            Connect with local mechanics and fuel
            station owners when you need roadside help.
          </p>

          <Link to="/" className="btn btn-glass">
            Explore Services
            <ArrowRight size={18} />
          </Link>
        </div>

        <motion.section
          className="panel auth-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <span className="eyebrow">
            WELCOME TO HELPERS HUB
          </span>

          <h2>
            {register
              ? "Create your account"
              : "Welcome back"}
          </h2>

          <p>
            {register
              ? "Choose your role and get started."
              : "Sign in to access your dashboard."}
          </p>

          <form
            className="form-stack"
            onSubmit={submit}
          >
            {register && (
              <>
                <div className="role-grid">
                  {[
                    ["driver", "Driver", CarFront],
                    ["mechanic", "Mechanic", Wrench],
                    ["fuel_owner", "Fuel Owner", Fuel],
                  ].map(([role, label, Icon]) => (
                    <button
                      type="button"
                      key={role}
                      disabled={busy}
                      aria-pressed={form.role === role}
                      className={`role-card ${
                        form.role === role
                          ? "selected"
                          : ""
                      }`}
                      onClick={() =>
                        setForm((old) => ({
                          ...old,
                          role,
                        }))
                      }
                    >
                      <Icon size={24} />
                      {label}
                    </button>
                  ))}
                </div>

                <label>
                  Full name
                  <input
                    name="name"
                    value={form.name}
                    onChange={update}
                    maxLength={100}
                    autoComplete="name"
                    required
                  />
                </label>

                <label>
                  Phone number
                  <input
                    name="phone"
                    type="tel"
                    value={form.phone}
                    onChange={update}
                    autoComplete="tel"
                    maxLength={20}
                    required
                  />
                </label>
              </>
            )}

            <label>
              Email address
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={update}
                autoComplete="email"
                placeholder="you@example.com"
                maxLength={254}
                required
              />
            </label>

            <label>
              Password

              <div className="password-field">
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  value={form.password}
                  onChange={update}
                  minLength={8}
                  maxLength={72}
                  autoComplete={
                    register
                      ? "new-password"
                      : "current-password"
                  }
                  required
                />

                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Toggle password visibility"
                  onClick={() => setShow(!show)}
                >
                  {show
                    ? <EyeOff size={19} />
                    : <Eye size={19} />}
                </button>
              </div>
            </label>

            {register && (
              <>
                <label>
                  Confirm password
                  <input
                    name="confirmPassword"
                    type={show ? "text" : "password"}
                    value={form.confirmPassword}
                    onChange={update}
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </label>

                <small>
                  Use a unique password of at least
                  8 characters. A longer password
                  is recommended.
                </small>

                {form.role !== "driver" && (
                  <div className="info-box">
                    Your business listing must be
                    approved by an administrator before
                    it appears in public searches.
                  </div>
                )}
              </>
            )}

            {error && (
              <div className="error-box" role="alert">
                {error}
              </div>
            )}

            <button
              className="btn btn-primary full"
              disabled={busy}
            >
              {busy ? (
                <>
                  <span className="button-spinner" />
                  Connecting...
                </>
              ) : register ? (
                "Create Account"
              ) : (
                "Sign In"
              )}
            </button>
          </form>

          <p className="center">
            {register
              ? "Already registered?"
              : "New to Helpers Hub?"}
            {" "}

            <button
              className="text-btn"
              disabled={busy}
              onClick={changeMode}
            >
              {register
                ? "Sign in"
                : "Register now"}
            </button>
          </p>

          <small className="center">
            Administrator accounts sign in through
            this same login page.
          </small>
        </motion.section>
      </div>
    </main>
  );
}
