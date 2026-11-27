
import {
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";

import {
  Search,
  ClipboardList,
  Heart,
  Bell,
  UserCircle,
  Star,
  Flag,
  RefreshCw,
  LayoutDashboard,
  LocateFixed,
  LogOut,
  MapPin,
  ArrowRight,
  CheckCircle,
  Clock,
  CarFront,
} from "lucide-react";

import toast from "react-hot-toast";

import {
  api,
  locate,
  ROLE_LABELS,
} from "../services/api";

import {
  SearchPanel,
  Modal,
  Status,
  usePaged,
  PagedView,
} from "./Home";

// ==========================================
// 1. SHARED DASHBOARD LAYOUT
// ==========================================

export function DashboardShell({
  user,
  title,
  tabs,
  active,
  setActive,
  children,
  onRefresh,
  onLogout,
}) {
  return (
    <main className="dashboard-layout container">

      <aside className="dashboard-sidebar panel">

        <div className="sidebar-user">

          <div className="avatar">
            {user?.name?.charAt(0).toUpperCase() || "U"}
          </div>

          <h3>{user?.name}</h3>

          <span className="badge">
            {ROLE_LABELS[user?.role] || user?.role}
          </span>

        </div>

        <div className="sidebar-menu">

          {tabs.map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              className={`sidebar-btn ${
                active === key ? "active" : ""
              }`}
              onClick={() => setActive(key)}
            >
              <Icon size={19} />

              <span>{label}</span>
            </button>
          ))}

          {onLogout && (
            <button
              type="button"
              className="sidebar-btn danger-text"
              onClick={onLogout}
            >
              <LogOut size={19} />

              <span>Logout</span>
            </button>
          )}

        </div>

      </aside>

      <section className="dashboard-content">

        <div className="dashboard-heading">

          <div>
            <span className="eyebrow">
              HELPERS HUB WORKSPACE
            </span>

            <h1>{title}</h1>

            <p>
              Welcome back, {user?.name}.
            </p>
          </div>

          {onRefresh && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={onRefresh}
            >
              <RefreshCw size={17} />
              Refresh
            </button>
          )}

        </div>

        {children}

      </section>

    </main>
  );
}

// ==========================================
// 2. SHARED STATISTICS CARDS
// ==========================================

export function StatCards({ items = [] }) {
  return (
    <div className="stats-grid">

      {items.map(([label, value, Icon]) => (
        <article
          className="panel stat-card"
          key={label}
        >

          <span className="feature-icon">
            {Icon ? (
              <Icon size={22} />
            ) : (
              <LayoutDashboard size={22} />
            )}
          </span>

          <p>{label}</p>

          <h2>{value ?? "—"}</h2>

        </article>
      ))}

    </div>
  );
}

// ==========================================
// 3. SHARED USER PROFILE
// ==========================================

export function Profile({
  user,
  onUpdate,
  onLogout,
}) {
  const [form, setForm] = useState({
    name: user.name || "",
    phone: user.phone || "",
  });

  const [passwords, setPasswords] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const [busy, setBusy] = useState(false);

  const lock = useRef(false);

  useEffect(() => {
    setForm({
      name: user.name || "",
      phone: user.phone || "",
    });
  }, [user.name, user.phone]);

  // UPDATE PROFILE

  async function saveProfile(e) {
    e.preventDefault();

    if (lock.current) return;

    lock.current = true;
    setBusy(true);

    try {
      const updated = await api.put(
        "/users/me",
        {
          name: form.name.trim(),
          phone: form.phone.trim(),
        }
      );

      onUpdate(updated);

      toast.success(
        "Profile updated successfully."
      );

    } catch (error) {
      toast.error(error.message);

    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  // CHANGE PASSWORD

  async function changePassword(e) {
    e.preventDefault();

    if (lock.current) return;

    if (
      passwords.newPassword !==
      passwords.confirmPassword
    ) {
      toast.error(
        "New passwords do not match."
      );
      return;
    }

    if (
      passwords.newPassword.length < 12
    ) {
      toast.error(
        "New password must contain at least 12 characters."
      );
      return;
    }

    if (
      new TextEncoder().encode(
        passwords.newPassword
      ).length > 72
    ) {
      toast.error(
        "Password is too long."
      );
      return;
    }

    lock.current = true;
    setBusy(true);

    try {
      await api.put(
        "/users/me/password",
        {
          currentPassword:
            passwords.currentPassword,

          newPassword:
            passwords.newPassword,
        }
      );

      setPasswords({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });

      toast.success(
        "Password changed successfully."
      );

    } catch (error) {
      toast.error(error.message);

    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  // DELETE ACCOUNT

  async function deleteAccount() {
    if (lock.current) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete your account? Active assistance requests will be cancelled."
    );

    if (!confirmed) return;

    lock.current = true;
    setBusy(true);

    try {
      await api.delete("/users/me");

      toast.success(
        "Account deleted successfully."
      );

      onUpdate(null);

    } catch (error) {
      toast.error(error.message);

    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="profile-stack">

      <section className="panel form-panel">

        <h2>My Profile</h2>

        <form
          className="form-stack"
          onSubmit={saveProfile}
        >

          <label>
            User ID

            <input
              value={user._id}
              readOnly
            />
          </label>

          <label>
            Full Name

            <input
              value={form.name}
              maxLength={100}
              required
              onChange={(e) =>
                setForm((old) => ({
                  ...old,
                  name: e.target.value,
                }))
              }
            />
          </label>

          <label>
            Email Address

            <input
              type="email"
              value={user.email}
              readOnly
            />
          </label>

          <label>
            Phone Number

            <input
              type="tel"
              maxLength={20}
              value={form.phone}
              onChange={(e) =>
                setForm((old) => ({
                  ...old,
                  phone: e.target.value,
                }))
              }
            />
          </label>

          <label>
            Account Role

            <input
              value={
                ROLE_LABELS[user.role] ||
                user.role
              }
              readOnly
            />
          </label>

          <div className="inline">
            <strong>Account Status:</strong>

            <Status
              value={user.status || "active"}
            />
          </div>

          <button
            className="btn btn-primary"
            disabled={busy}
          >
            {busy
              ? "Saving..."
              : "Save Profile"}
          </button>

        </form>

      </section>

      <section className="panel form-panel">

        <h2>Change Password</h2>

        <form
          className="form-stack"
          onSubmit={changePassword}
        >

          {[
            [
              "currentPassword",
              "Current Password",
            ],
            [
              "newPassword",
              "New Password",
            ],
            [
              "confirmPassword",
              "Confirm New Password",
            ],
          ].map(([key, label]) => (
            <label key={key}>

              {label}

              <input
                type="password"
                value={passwords[key]}
                required
                minLength={
                  key === "currentPassword"
                    ? 8
                    : 12
                }
                maxLength={72}
                autoComplete={
                  key === "currentPassword"
                    ? "current-password"
                    : "new-password"
                }
                onChange={(e) =>
                  setPasswords((old) => ({
                    ...old,
                    [key]: e.target.value,
                  }))
                }
              />

            </label>
          ))}

          <small>
            Your new password must contain
            at least 12 characters.
          </small>

          <button
            className="btn btn-primary"
            disabled={busy}
          >
            Change Password
          </button>

        </form>

      </section>

      <section className="panel form-panel">

        <h2>Account Management</h2>

        <div className="button-row">

          {onLogout && (
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy}
              onClick={onLogout}
            >
              <LogOut size={17} />
              Logout
            </button>
          )}

          {user.role !== "admin" && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={deleteAccount}
            >
              Delete Account
            </button>
          )}

        </div>

        {user.role !== "admin" && (
          <p className="top-space">
            Deleting your account will deactivate
            your access and cancel your active
            assistance requests.
          </p>
        )}

      </section>

    </div>
  );
}

// ==========================================
// 4. SHARED NOTIFICATIONS
// ==========================================

export function Notifications({
  data,
  onRefresh,
}) {
  const [updating, setUpdating] = useState(null);

  const lock = useRef(false);

  async function markRead(notificationId) {
    if (lock.current) return;

    lock.current = true;
    setUpdating(notificationId);

    try {
      await api.patch(
        `/notifications/${notificationId}`,
        { read: true }
      );

      data.refresh();

      onRefresh?.();

      toast.success(
        "Notification marked as read."
      );

    } catch (error) {
      toast.error(error.message);

    } finally {
      lock.current = false;
      setUpdating(null);
    }
  }

  return (
    <section className="panel">

      <div className="section-heading">

        <h2>
          <Bell size={23} />
          {" "}Notifications
        </h2>

        <button
          type="button"
          className="btn btn-outline small"
          onClick={data.refresh}
        >
          <RefreshCw size={15} />
          Refresh
        </button>

      </div>

      <PagedView
        data={data}
        emptyText="You're all caught up!"
      >

        {data.rows.map((notification) => (
          <article
            className="mini-card"
            key={notification._id}
          >

            <div className="section-heading">

              <div>

                <strong>
                  {notification.read
                    ? "Notification"
                    : "New Notification"}
                </strong>

                <p>
                  {notification.message}
                </p>

                <small>
                  {new Date(
                    notification.createdAt
                  ).toLocaleString()}
                </small>

              </div>

              {notification.read ? (
                <Status value="read" />
              ) : (
                <button
                  type="button"
                  className="btn btn-outline small"
                  disabled={updating !== null}
                  onClick={() =>
                    markRead(notification._id)
                  }
                >
                  {updating === notification._id
                    ? "Updating..."
                    : "Mark as Read"}
                </button>
              )}

            </div>

          </article>
        ))}

      </PagedView>

    </section>
  );
}

// ==========================================
// 5. SHARED SERVER STATISTICS HOOK
// ==========================================

export function useStats() {
  const [stats, setStats] = useState({});

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const requestNumber = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++requestNumber.current;

    setLoading(true);
    setError("");

    try {
      const response = await api.get(
        "/users/me/stats"
      );

      if (current === requestNumber.current) {
        setStats(response);
      }

    } catch (error) {
      if (current === requestNumber.current) {
        setError(error.message);
      }

    } finally {
      if (current === requestNumber.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    refresh();

    return () => {
      requestNumber.current++;
    };
  }, [refresh]);

  return {
    stats,
    loading,
    error,
    refresh,
  };
}

// ==========================================
// DRIVER DASHBOARD NAVIGATION
// ==========================================

const tabs = [
  [
    "overview",
    "Overview",
    LayoutDashboard,
  ],
  [
    "search",
    "Find Help",
    Search,
  ],
  [
    "requests",
    "My Requests",
    ClipboardList,
  ],
  [
    "favorites",
    "Favorites",
    Heart,
  ],
  [
    "reviews",
    "My Reviews",
    Star,
  ],
  [
    "complaints",
    "Complaints",
    Flag,
  ],
  [
    "notifications",
    "Notifications",
    Bell,
  ],
  [
    "profile",
    "My Profile",
    UserCircle,
  ],
];

// ==========================================
// 6. MAIN DRIVER DASHBOARD
// ==========================================

export default function DriverDashboard({
  user,
  onUpdate,
  onLogout,
}) {
  const [active, setActive] =
    useState("overview");

  const [modal, setModal] =
    useState(null);

  const [form, setForm] =
    useState({});

  const [busy, setBusy] =
    useState(false);

  const [locating, setLocating] =
    useState(false);

  const [searchVersion, setSearchVersion] =
    useState(0);

  const lock = useRef(false);

  const {
    stats,
    loading: statsLoading,
    error: statsError,
    refresh: refreshStats,
  } = useStats();

  // PAGINATED REQUESTS

  const requests = usePaged(
    active === "requests"
      ? "/requests"
      : null,
    {},
    12
  );

  // PAGINATED REVIEWS

  const reviews = usePaged(
    active === "reviews"
      ? "/reviews"
      : null,
    {},
    12
  );

  // PAGINATED COMPLAINTS

  const complaints = usePaged(
    active === "complaints"
      ? "/complaints"
      : null,
    {},
    12
  );

  // PAGINATED NOTIFICATIONS

  const notifications = usePaged(
    active === "notifications"
      ? "/notifications"
      : null,
    {},
    12
  );

  // REFRESH DASHBOARD

  function refresh() {
    refreshStats();

    requests.refresh();
    reviews.refresh();
    complaints.refresh();
    notifications.refresh();

    setSearchVersion((old) => old + 1);
  }

  // CHANGE DASHBOARD TAB

  function changeTab(tab) {
    setActive(tab);

    if (tab === "overview") {
      refreshStats();
    }
  }

  // COMMON CRUD ACTION

  async function perform(
    action,
    message = "Successfully saved."
  ) {
    if (lock.current) return false;

    lock.current = true;
    setBusy(true);

    try {
      await action();

      toast.success(message);

      refreshStats();

      requests.refresh();
      reviews.refresh();
      complaints.refresh();
      notifications.refresh();

      return true;

    } catch (error) {
      toast.error(error.message);

      return false;

    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  // OPEN ASSISTANCE REQUEST FORM

  function openRequest(provider) {
    setForm({
      issue: "",
      address: "",
    });

    setModal({
      type: "request",
      provider,
    });
  }

  // EDIT EXISTING REQUEST

  function editRequest(request) {
    setForm({
      issue: request.issue,
      address: request.address,
    });

    setModal({
      type: "editRequest",
      request,
    });
  }

  // CANCEL PENDING REQUEST

  async function cancelRequest(request) {
    if (
      !window.confirm(
        "Do you want to cancel this assistance request?"
      )
    ) {
      return;
    }

    await perform(
      () =>
        api.delete(
          `/requests/${request._id}`
        ),

      "Request cancelled successfully."
    );
  }

  // ADD OR REMOVE FAVORITE

  async function favorite(provider) {
    if (provider.favoriteId) {
      await api.delete(
        `/favorites/${provider.favoriteId}`
      );

      toast.success(
        "Provider removed from favorites."
      );

    } else {
      await api.post(
        "/favorites",
        {
          providerId: provider._id,
        }
      );

      toast.success(
        "Provider added to favorites."
      );
    }

    refreshStats();
  }

  // REPORT PROVIDER

  function report(provider) {
    setForm({
      reason: "",
    });

    setModal({
      type: "complaint",
      provider,
    });
  }

  // CREATE OR EDIT REVIEW

  function review(request, existing = null) {
    setForm({
      rating: existing?.rating || 5,
      comment: existing?.comment || "",
    });

    setModal({
      type: "review",
      request,
      existing,
    });
  }

  // DELETE REVIEW

  async function deleteReview(review) {
    if (
      !window.confirm(
        "Are you sure you want to remove this review?"
      )
    ) {
      return;
    }

    await perform(
      () =>
        api.delete(
          `/reviews/${review._id}`
        ),

      "Review removed successfully."
    );
  }

  // CAPTURE CURRENT GPS LOCATION

  async function captureGPS() {
    if (locating) return;

    setLocating(true);

    try {
      const position = await locate();

      const coordinates =
        `GPS: ${position.latitude.toFixed(6)}, ` +
        `${position.longitude.toFixed(6)}`;

      setForm((old) => {
        const address = (old.address || "")
          .replace(
            /(?:^|\n)GPS: -?[\d.]+, -?[\d.]+/g,
            ""
          )
          .trim();

        return {
          ...old,

          address: [
            address,
            coordinates,
          ]
            .filter(Boolean)
            .join("\n"),
        };
      });

      toast.success(
        "Current GPS coordinates added."
      );

    } catch (error) {
      toast.error(error.message);

    } finally {
      setLocating(false);
    }
  }

  // SUBMIT MODAL FORM

  async function submit(e) {
    e.preventDefault();

    if (!modal || busy) return;

    const success = await perform(
      async () => {

        // CREATE ASSISTANCE REQUEST

        if (modal.type === "request") {
          await api.post(
            "/requests",
            {
              providerId:
                modal.provider._id,

              issue:
                form.issue.trim(),

              address:
                form.address.trim(),
            }
          );

          requests.setPage(1);
          setActive("requests");
        }

        // UPDATE ASSISTANCE REQUEST

        if (modal.type === "editRequest") {
          await api.put(
            `/requests/${modal.request._id}`,
            {
              issue:
                form.issue.trim(),

              address:
                form.address.trim(),
            }
          );
        }

        // CREATE COMPLAINT

        if (modal.type === "complaint") {
          await api.post(
            "/complaints",
            {
              providerId:
                modal.provider._id,

              reason:
                form.reason.trim(),
            }
          );

          complaints.setPage(1);
          setActive("complaints");
        }

        // CREATE OR UPDATE REVIEW

        if (modal.type === "review") {
          const reviewData = {
            rating: Number(form.rating),
            comment: form.comment.trim(),
          };

          if (modal.existing) {
            await api.put(
              `/reviews/${modal.existing._id}`,
              reviewData
            );

          } else {
            await api.post(
              "/reviews",
              {
                ...reviewData,

                requestId:
                  modal.request._id,
              }
            );
          }

          reviews.setPage(1);
          setActive("reviews");
        }

      },

      "Successfully saved."
    );

    if (success) {
      setModal(null);
      setForm({});
    }
  }

  // ========================================
  // DRIVER DASHBOARD UI
  // ========================================

  return (
    <DashboardShell
      user={user}
      title="Driver Dashboard"
      tabs={tabs}
      active={active}
      setActive={changeTab}
      onRefresh={refresh}
      onLogout={onLogout}
    >

      {/* =================================
          OVERVIEW
      ================================= */}

      {active === "overview" && (
        <>

          {statsError && (
            <div
              className="error-box"
              role="alert"
            >
              <p>{statsError}</p>

              <button
                type="button"
                className="btn btn-outline"
                onClick={refreshStats}
              >
                Retry
              </button>
            </div>
          )}

          {statsLoading && (
            <p className="muted">
              Updating dashboard statistics...
            </p>
          )}

          <StatCards
            items={[
              [
                "Total Requests",
                stats.requests,
                ClipboardList,
              ],
              [
                "Completed Services",
                stats.completed,
                CheckCircle,
              ],
              [
                "Pending Requests",
                stats.pending,
                Clock,
              ],
              [
                "Saved Providers",
                stats.favorites,
                Heart,
              ],
              [
                "Unread Notifications",
                stats.unread,
                Bell,
              ],
            ]}
          />

          <section className="panel dashboard-banner">

            <span className="eyebrow">
              SMART ROADSIDE ASSISTANCE
            </span>

            <h2>
              Never Stranded.
              {" "}

              <span className="gradient-text">
                Always Connected.
              </span>
            </h2>

            <p>
              Find nearby mechanics and fuel
              stations whenever you need
              assistance during your journey.
            </p>

            <div className="button-row">

              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  changeTab("search")
                }
              >
                <Search size={18} />
                Find Help Now
                <ArrowRight size={17} />
              </button>

              <button
                type="button"
                className="btn btn-outline"
                onClick={() =>
                  changeTab("requests")
                }
              >
                My Requests
              </button>

            </div>

          </section>

          <section className="section">

            <div className="section-heading">
              <h2>Quick Actions</h2>
            </div>

            <div className="cards-grid">

              {[
                [
                  Search,
                  "Find Nearby Services",
                  "Search for available mechanics and fuel stations.",
                  "search",
                ],
                [
                  Heart,
                  "Saved Providers",
                  "Quickly access your favorite businesses.",
                  "favorites",
                ],
                [
                  Bell,
                  "Notifications",
                  "Check assistance request updates.",
                  "notifications",
                ],
              ].map(
                ([Icon, title, text, tab]) => (
                  <article
                    className="panel feature-card"
                    key={tab}
                  >

                    <span className="feature-icon">
                      <Icon size={24} />
                    </span>

                    <h3>{title}</h3>

                    <p>{text}</p>

                    <button
                      type="button"
                      className="btn btn-outline top-space"
                      onClick={() =>
                        changeTab(tab)
                      }
                    >
                      Open
                      <ArrowRight size={16} />
                    </button>

                  </article>
                )
              )}

            </div>

          </section>

        </>
      )}

      {/* =================================
          PROVIDER SEARCH AND FAVORITES
      ================================= */}

      {["search", "favorites"].includes(active) && (
        <SearchPanel
          key={`${active}-${searchVersion}`}
          user={user}
          favoriteOnly={active === "favorites"}
          onRequest={openRequest}
          onFavorite={favorite}
          onReport={report}
        />
      )}

      {/* =================================
          ASSISTANCE REQUESTS
      ================================= */}

      {active === "requests" && (
        <section>

          <div className="section-heading">

            <h2>My Assistance Requests</h2>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                changeTab("search")
              }
            >
              <Search size={17} />
              Find Help
            </button>

          </div>

          <PagedView
            data={requests}
            emptyText="No assistance requests yet."
          >

            {requests.rows.map((request) => (
              <article
                className="panel record-card"
                key={request._id}
              >

                <div className="section-heading">

                  <h3>
                    {request.providerName}
                  </h3>

                  <Status
                    value={request.status}
                  />

                </div>

                <small>
                  Request ID: {request._id}
                </small>

                <p className="inline">
                  <CarFront size={17} />

                  <strong>Problem:</strong>

                  {request.issue}
                </p>

                <p className="inline">
                  <MapPin size={17} />

                  <strong>Location:</strong>

                  {request.address}
                </p>

                <small>
                  Requested on:
                  {" "}

                  {new Date(
                    request.createdAt
                  ).toLocaleString()}
                </small>

                {request.status === "pending" && (
                  <div className="info-box">
                    Waiting for the service provider
                    to accept your request.
                  </div>
                )}

                {request.status === "accepted" && (
                  <div className="info-box">
                    Your assistance request has
                    been accepted by the provider.
                  </div>
                )}

                {request.status === "in_progress" && (
                  <div className="info-box">
                    The provider has marked your
                    service as in progress.
                  </div>
                )}

                <div className="button-row">

                  {request.status === "pending" && (
                    <>

                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={busy}
                        onClick={() =>
                          editRequest(request)
                        }
                      >
                        Edit Request
                      </button>

                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={busy}
                        onClick={() =>
                          cancelRequest(request)
                        }
                      >
                        Cancel Request
                      </button>

                    </>
                  )}

                  {request.status === "completed" &&
                    !request.hasReview && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          review(request)
                        }
                      >
                        <Star size={17} />
                        Write Review
                      </button>
                    )}

                  {request.status === "completed" &&
                    request.hasReview && (
                      <span className="badge">
                        <CheckCircle size={15} />
                        Review Submitted
                      </span>
                    )}

                </div>

              </article>
            ))}

          </PagedView>

        </section>
      )}

      {/* =================================
          CUSTOMER REVIEWS
      ================================= */}

      {active === "reviews" && (
        <section>

          <div className="section-heading">
            <h2>My Reviews</h2>
          </div>

          <PagedView
            data={reviews}
            emptyText="You haven't submitted any reviews."
          >

            {reviews.rows.map((item) => (
              <article
                className="panel record-card"
                key={item._id}
              >

                <div className="section-heading">

                  <h3>
                    {item.providerName}
                  </h3>

                  <Status value={item.status} />

                </div>

                <div className="inline">

                  {[1, 2, 3, 4, 5].map((number) => (
                    <Star
                      key={number}
                      size={21}
                      color="#fbbf24"
                      fill={
                        number <= item.rating
                          ? "#fbbf24"
                          : "none"
                      }
                    />
                  ))}

                  <strong>
                    {item.rating}/5
                  </strong>

                </div>

                <p>{item.comment}</p>

                <small>
                  {new Date(
                    item.createdAt
                  ).toLocaleString()}
                </small>

                {item.status === "published" && (
                  <div className="button-row">

                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={busy}
                      onClick={() =>
                        review(null, item)
                      }
                    >
                      Edit Review
                    </button>

                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={busy}
                      onClick={() =>
                        deleteReview(item)
                      }
                    >
                      Delete Review
                    </button>

                  </div>
                )}

                {item.status === "hidden" && (
                  <div className="info-box">
                    This review has been hidden
                    by an administrator.
                  </div>
                )}

              </article>
            ))}

          </PagedView>

        </section>
      )}

      {/* =================================
          COMPLAINTS
      ================================= */}

      {active === "complaints" && (
        <section>

          <h2>My Complaints</h2>

          <PagedView
            data={complaints}
            emptyText="No complaints submitted."
          >

            {complaints.rows.map((complaint) => (
              <article
                className="panel record-card"
                key={complaint._id}
              >

                <div className="section-heading">

                  <h3>
                    {complaint.providerName}
                  </h3>

                  <Status
                    value={complaint.status}
                  />

                </div>

                <small>
                  Complaint ID: {complaint._id}
                </small>

                <p>
                  <strong>Reason:</strong>
                  {" "}
                  {complaint.reason}
                </p>

                {complaint.resolution && (
                  <div className="info-box">

                    <strong>
                      Administrator Response
                    </strong>

                    <p>
                      {complaint.resolution}
                    </p>

                  </div>
                )}

                <small>
                  Submitted:
                  {" "}

                  {new Date(
                    complaint.createdAt
                  ).toLocaleString()}
                </small>

              </article>
            ))}

          </PagedView>

        </section>
      )}

      {/* =================================
          NOTIFICATIONS
      ================================= */}

      {active === "notifications" && (
        <Notifications
          data={notifications}
          onRefresh={refreshStats}
        />
      )}

      {/* =================================
          USER PROFILE
      ================================= */}

      {active === "profile" && (
        <Profile
          user={user}
          onUpdate={onUpdate}
          onLogout={onLogout}
        />
      )}

      {/* =================================
          CRUD MODAL
      ================================= */}

      {modal && (
        <Modal
          title={{
            request:
              "Request Roadside Assistance",

            editRequest:
              "Edit Assistance Request",

            review:
              "Service Review",

            complaint:
              "Report Service Provider",
          }[modal.type]}

          onClose={() => {
            if (!busy && !locating) {
              setModal(null);
            }
          }}
        >

          <form
            className="form-stack"
            onSubmit={submit}
          >

            {/* ASSISTANCE REQUEST FORM */}

            {[
              "request",
              "editRequest",
            ].includes(modal.type) && (
              <>

                {modal.provider && (
                  <div className="info-box">

                    Selected Provider:
                    {" "}

                    <strong>
                      {modal.provider.name}
                    </strong>

                  </div>
                )}

                <label>

                  Describe Your Problem

                  <textarea
                    required
                    maxLength={1000}
                    value={form.issue || ""}
                    placeholder="Vehicle breakdown, tyre puncture, fuel shortage..."
                    onChange={(e) =>
                      setForm((old) => ({
                        ...old,
                        issue: e.target.value,
                      }))
                    }
                  />

                </label>

                <label>

                  Current Location or Landmark

                  <textarea
                    required
                    maxLength={500}
                    value={form.address || ""}
                    placeholder="Enter your current location..."
                    onChange={(e) =>
                      setForm((old) => ({
                        ...old,
                        address: e.target.value,
                      }))
                    }
                  />

                </label>

                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy || locating}
                  onClick={captureGPS}
                >
                  <LocateFixed size={18} />

                  {locating
                    ? "Detecting Location..."
                    : "Capture Current GPS Location"}
                </button>

                <small>
                  Your location and contact details
                  will be shared with the selected
                  service provider.
                </small>

                <div className="info-box">
                  Assistance is not guaranteed until
                  the service provider confirms
                  your request.
                </div>

              </>
            )}

            {/* REVIEW FORM */}

            {modal.type === "review" && (
              <>

                <label>
                  Select Rating
                </label>

                <div className="button-row">

                  {[1, 2, 3, 4, 5].map((number) => (
                    <button
                      type="button"
                      className="icon-btn"
                      key={number}
                      aria-label={`${number} stars`}
                      aria-pressed={
                        form.rating === number
                      }
                      onClick={() =>
                        setForm((old) => ({
                          ...old,
                          rating: number,
                        }))
                      }
                    >

                      <Star
                        size={24}
                        color="#fbbf24"
                        fill={
                          number <= form.rating
                            ? "#fbbf24"
                            : "none"
                        }
                      />

                    </button>
                  ))}

                  <strong>
                    {form.rating}/5
                  </strong>

                </div>

                <label>

                  Your Feedback

                  <textarea
                    required
                    maxLength={1000}
                    value={form.comment || ""}
                    placeholder="Share your service experience..."
                    onChange={(e) =>
                      setForm((old) => ({
                        ...old,
                        comment: e.target.value,
                      }))
                    }
                  />

                </label>

              </>
            )}

            {/* COMPLAINT FORM */}

            {modal.type === "complaint" && (
              <>

                <div className="info-box">

                  Reporting:
                  {" "}

                  <strong>
                    {modal.provider.name}
                  </strong>

                </div>

                <label>

                  Complaint Reason

                  <textarea
                    required
                    maxLength={1500}
                    value={form.reason || ""}
                    placeholder="Explain the issue with this provider..."
                    onChange={(e) =>
                      setForm((old) => ({
                        ...old,
                        reason: e.target.value,
                      }))
                    }
                  />

                </label>

                <small>
                  Your complaint will be reviewed
                  by the Helpers Hub administrator.
                </small>

              </>
            )}

            <div className="button-row">

              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || locating}
              >
                {busy ? (
                  <>
                    <span className="button-spinner" />
                    Saving...
                  </>
                ) : (
                  "Submit"
                )}
              </button>

              <button
                type="button"
                className="btn btn-outline"
                disabled={busy || locating}
                onClick={() =>
                  setModal(null)
                }
              >
                Cancel
              </button>

            </div>

          </form>

        </Modal>
      )}

    </DashboardShell>
  );
}
