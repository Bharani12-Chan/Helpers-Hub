
import {
  useEffect,
  useState,
  useRef,
} from "react";

import {
  LayoutDashboard,
  Users,
  Wrench,
  Fuel,
  ShieldCheck,
  ClipboardList,
  Star,
  Flag,
  FileDown,
  History,
  Settings,
  Search,
  Plus,
} from "lucide-react";

import toast from "react-hot-toast";

import {
  api,
  ROLE_LABELS,
} from "../services/api";

import {
  Empty,
  Modal,
  Status,
  usePaged,
  PagedView,
} from "./Home";

import {
  DashboardShell,
  StatCards,
  Profile,
} from "./DriverDashboard";

import {
  ProviderForm,
  blankProvider,
} from "./MechanicDashboard";

const tabs = [
  ["overview", "Overview", LayoutDashboard],
  ["users", "All Users", Users],
  ["drivers", "Drivers", Users],
  ["mechanics", "Mechanics", Wrench],
  ["fuel", "Fuel Stations", Fuel],
  ["verification", "Verifications", ShieldCheck],
  ["requests", "Requests", ClipboardList],
  ["reviews", "Reviews", Star],
  ["complaints", "Complaints", Flag],
  ["reports", "Reports", FileDown],
  ["auditlogs", "Audit Logs", History],
  ["profile", "Settings", Settings],
];

const collections = {
  users: "users",
  drivers: "users",
  mechanics: "providers",
  fuel: "providers",
  verification: "providers",
  requests: "requests",
  reviews: "reviews",
  complaints: "complaints",
  auditlogs: "auditlogs",
};

const activeStatuses = [
  "pending",
  "accepted",
  "in_progress",
];

// REUSABLE ADMIN TABLE

function DataTable({
  headers,
  rows,
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>
                {header}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map(({ id, cells }) => (
            <tr key={id}>
              {cells.map((cell, index) => (
                <td key={index}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// SEARCH REGISTERED BUSINESS OWNERS

function OwnerPicker({
  type,
  ownerId,
  onChange,
}) {
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [selected, setSelected] = useState(null);

  const data = usePaged(
    "/admin/users",
    {
      role: type,
      q: applied,
    },
    8
  );

  return (
    <div className="owner-picker">
      <h3>Assign Business Owner</h3>

      {selected && (
        <div className="info-box">
          Selected: {selected.name}
          {" — "}
          {selected.email}
        </div>
      )}

      <div className="button-row">
        <input
          aria-label="Search business owners"
          placeholder="Search name, email or user ID"
          value={query}
          maxLength={100}
          onChange={(e) =>
            setQuery(e.target.value)
          }
        />

        <button
          type="button"
          className="btn btn-outline"
          onClick={() => {
            data.setPage(1);
            setApplied(query);
          }}
        >
          Search
        </button>
      </div>

      <PagedView
        data={data}
        emptyText="No matching business owners."
      >
        {data.rows
          .filter((u) => u.status === "active")
          .map((u) => (
            <button
              type="button"
              key={u._id}
              className={`owner-option ${
                ownerId === u._id
                  ? "selected"
                  : ""
              }`}
              onClick={() => {
                onChange(u._id);
                setSelected(u);
              }}
            >
              <strong>{u.name}</strong>
              <small>{u.email}</small>
            </button>
          ))}
      </PagedView>

      <small>
        Only active owners can receive new listings.
        The backend prevents duplicate business listings.
      </small>
    </div>
  );
}

// ADMIN DASHBOARD

export default function AdminDashboard({
  user,
  onUpdate,
  onLogout,
}) {
  const [active, setActive] =
    useState("overview");

  const [query, setQuery] =
    useState("");

  const [appliedQuery, setAppliedQuery] =
    useState("");

  const [verificationFilter, setVerificationFilter] =
    useState("pending");

  const [stats, setStats] =
    useState({});

  const [statsError, setStatsError] =
    useState("");

  const [modal, setModal] =
    useState(null);

  const [form, setForm] =
    useState({});

  const [busy, setBusy] =
    useState(false);

  const lock = useRef(false);

  const collection = collections[active];

  const params = {
    q: appliedQuery,

    ...(active === "drivers"
      ? { role: "driver" }
      : {}),

    ...(active === "mechanics"
      ? { type: "mechanic" }
      : {}),

    ...(active === "fuel"
      ? { type: "fuel_owner" }
      : {}),

    ...(active === "verification" &&
      verificationFilter
      ? {
          verificationStatus:
            verificationFilter,
        }
      : {}),
  };

  const data = usePaged(
    collection
      ? `/admin/${collection}`
      : null,
    params,
    15
  );

  async function loadStats() {
    setStatsError("");

    try {
      setStats(
        await api.get("/admin/stats")
      );
    } catch (error) {
      setStatsError(error.message);
    }
  }

  useEffect(() => {
    if (active === "overview") {
      loadStats();
    }
  }, [active]);

  function refresh() {
    if (active === "overview") {
      loadStats();
    } else {
      data.refresh();
    }
  }

  function changeTab(key) {
    setActive(key);
    setQuery("");
    setAppliedQuery("");
    data.setPage(1);
  }

  async function perform(
    action,
    message = "Record updated."
  ) {
    if (lock.current) return;

    lock.current = true;
    setBusy(true);

    try {
      await action();

      toast.success(message);
      data.refresh();

      return true;
    } catch (error) {
      toast.error(error.message);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();

    const success = await perform(
      async () => {
        if (modal.type === "user") {
          await api.put(
            `/admin/users/${modal.record._id}`,
            form
          );
        }

        if (modal.type === "complaint") {
          await api.patch(
            `/admin/complaints/${modal.record._id}`,
            form
          );
        }

        if (modal.type === "cancelRequest") {
          await api.patch(
            `/admin/requests/${modal.record._id}/status`,
            {
              status: "cancelled",
              reason: form.reason,
            }
          );
        }

        if (modal.type === "review") {
          await api.patch(
            `/admin/reviews/${modal.record._id}/status`,
            form
          );
        }
      },
      "Changes saved."
    );

    if (success) setModal(null);
  }

  async function saveProvider(values) {
    if (!modal.record && !form.ownerId) {
      toast.error(
        "Select a registered business owner."
      );
      return;
    }

    const success = await perform(
      () => modal.record
        ? api.put(
            `/admin/providers/${modal.record._id}`,
            values
          )
        : api.post(
            "/admin/providers",
            {
              ...values,
              ownerId: form.ownerId,
              type: modal.providerType,
            }
          ),
      "Business listing saved."
    );

    if (success) setModal(null);
  }

  function verify(provider, status) {
    if (
      !confirm(
        `Change verification status to ${status}?`
      )
    ) return;

    perform(
      () => api.patch(
        `/admin/providers/${provider._id}/verification`,
        { verificationStatus: status }
      ),
      "Verification status updated."
    );
  }

  function moderate(review, status) {
    setModal({
      type: "review",
      record: review,
    });

    setForm({
      status,
      reason: "",
    });
  }

  const date = (value) =>
    new Date(value).toLocaleString();

  const button = (
    label,
    action,
    style = "outline",
    disabled = false
  ) => (
    <button
      className={`btn btn-${style} small`}
      disabled={busy || disabled}
      onClick={action}
    >
      {label}
    </button>
  );

  function renderUsers() {
    return (
      <DataTable
        headers={[
          "User ID",
          "Name",
          "Contact Details",
          "Role",
          "Registered",
          "Status",
          "Actions",
        ]}
        rows={data.rows.map((u) => ({
          id: u._id,

          cells: [
            <code>{u._id}</code>,

            u.name,

            <div>
              {u.email}
              <br />
              {u.phone || "No phone"}
            </div>,

            ROLE_LABELS[u.role],

            date(u.createdAt),

            <Status value={u.status} />,

            u.role === "admin" ||
            u.status === "deleted"
              ? "Protected / inactive"
              : (
                <div className="table-actions">
                  {button("Edit", () => {
                    setModal({
                      type: "user",
                      record: u,
                    });

                    setForm({
                      name: u.name,
                      phone: u.phone || "",
                    });
                  })}

                  {button(
                    u.status === "active"
                      ? "Suspend"
                      : "Activate",

                    () => {
                      const status =
                        u.status === "active"
                          ? "suspended"
                          : "active";

                      if (
                        confirm(
                          `Change account status to ${status}?`
                        )
                      ) {
                        perform(() =>
                          api.patch(
                            `/admin/users/${u._id}/status`,
                            { status }
                          )
                        );
                      }
                    }
                  )}

                  {button(
                    "Delete",

                    () => {
                      if (
                        confirm(
                          "Delete this account and cancel its active requests?"
                        )
                      ) {
                        perform(() =>
                          api.delete(
                            `/admin/users/${u._id}`
                          )
                        );
                      }
                    },

                    "danger"
                  )}
                </div>
              ),
          ],
        }))}
      />
    );
  }

  function renderProviders() {
    return (
      <DataTable
        headers={[
          "Provider ID",
          "Business",
          "Owner ID",
          "Location",
          "Contact",
          "Verification",
          "Actions",
        ]}
        rows={data.rows.map((p) => ({
          id: p._id,

          cells: [
            <code>{p._id}</code>,

            <div>
              <strong>{p.name}</strong>
              <p>{ROLE_LABELS[p.type]}</p>

              <small>
                {p.available
                  ? "Available"
                  : "Unavailable"}
              </small>
            </div>,

            <code>{p.ownerId}</code>,

            [
              p.location.district,
              p.location.corporation,
              p.location.municipality,
              p.location.town,
              p.location.village,
              p.location.address,
            ].filter(Boolean).join(", "),

            p.phone,

            <Status value={p.verificationStatus} />,

            <div className="table-actions">
              {button("Edit", () => {
                setModal({
                  type: "provider",
                  record: p,
                  providerType: p.type,
                });
              })}

              {p.verificationStatus !==
                "approved" &&
                button(
                  "Approve",
                  () => verify(p, "approved"),
                  "primary"
                )}

              {p.verificationStatus !==
                "rejected" &&
                button(
                  "Reject",
                  () => verify(p, "rejected"),
                  "danger"
                )}

              {button(
                "Recheck",
                () => verify(p, "pending")
              )}

              {button(
                "Remove",

                () => {
                  if (
                    confirm(
                      "Remove this listing from public search?"
                    )
                  ) {
                    perform(
                      () => api.delete(
                        `/admin/providers/${p._id}`
                      ),
                      "Listing deactivated."
                    );
                  }
                },

                "danger"
              )}
            </div>,
          ],
        }))}
      />
    );
  }

  function renderRequests() {
    return (
      <DataTable
        headers={[
          "Request ID",
          "Driver",
          "Provider",
          "Issue",
          "Location",
          "Status",
          "Created",
          "Action",
        ]}
        rows={data.rows.map((r) => ({
          id: r._id,

          cells: [
            <code>{r._id}</code>,

            <div>
              {r.driverName}
              <br />
              <code>{r.driverId}</code>
            </div>,

            r.providerName,

            r.issue,

            r.address,

            <Status value={r.status} />,

            date(r.createdAt),

            activeStatuses.includes(r.status)
              ? button(
                  "Cancel",

                  () => {
                    setModal({
                      type: "cancelRequest",
                      record: r,
                    });

                    setForm({ reason: "" });
                  },

                  "danger"
                )
              : "Closed",
          ],
        }))}
      />
    );
  }

  function renderReviews() {
    return (
      <DataTable
        headers={[
          "Review ID",
          "Customer",
          "Provider",
          "Rating",
          "Feedback",
          "Status",
          "Actions",
        ]}
        rows={data.rows.map((r) => ({
          id: r._id,

          cells: [
            <code>{r._id}</code>,

            <div>
              {r.userName}
              <br />
              <code>{r.userId}</code>
            </div>,

            r.providerName,

            `${r.rating} / 5`,

            r.comment,

            <Status value={r.status} />,

            r.removedByUser
              ? "Deleted by customer"
              : (
                <div className="table-actions">
                  {r.status !== "published" &&
                    button(
                      "Restore",
                      () => moderate(r, "published"),
                      "primary"
                    )}

                  {r.status !== "hidden" &&
                    button(
                      "Hide",
                      () => moderate(r, "hidden")
                    )}

                  {r.status !== "removed" &&
                    button(
                      "Remove",
                      () => moderate(r, "removed"),
                      "danger"
                    )}
                </div>
              ),
          ],
        }))}
      />
    );
  }

  function renderComplaints() {
    return (
      <DataTable
        headers={[
          "Complaint ID",
          "Customer",
          "Provider",
          "Reason",
          "Status",
          "Resolution",
          "Action",
        ]}
        rows={data.rows.map((c) => ({
          id: c._id,

          cells: [
            <code>{c._id}</code>,

            c.userName,

            c.providerName,

            c.reason,

            <Status value={c.status} />,

            c.resolution || "Pending",

            button("Manage", () => {
              setModal({
                type: "complaint",
                record: c,
              });

              setForm({
                status: c.status,
                resolution: c.resolution || "",
              });
            }),
          ],
        }))}
      />
    );
  }

  function renderAuditLogs() {
    return (
      <DataTable
        headers={[
          "Administrator",
          "Action",
          "Target ID",
          "Date",
        ]}
        rows={data.rows.map((log) => ({
          id: log._id,

          cells: [
            log.adminName,
            log.action,
            <code>{log.targetId}</code>,
            date(log.createdAt),
          ],
        }))}
      />
    );
  }

  function renderRecords() {
    switch (active) {
      case "users":
      case "drivers":
        return renderUsers();

      case "mechanics":
      case "fuel":
      case "verification":
        return renderProviders();

      case "requests":
        return renderRequests();

      case "reviews":
        return renderReviews();

      case "complaints":
        return renderComplaints();

      case "auditlogs":
        return renderAuditLogs();

      default:
        return null;
    }
  }

  return (
    <DashboardShell
      user={user}
      title="Admin Control Panel"
      tabs={tabs}
      active={active}
      setActive={changeTab}
      onRefresh={refresh}
    >
      {active === "overview" && (
        <>
          {statsError && (
            <div className="error-box">
              {statsError}

              <button
                className="btn btn-outline"
                onClick={loadStats}
              >
                Retry
              </button>
            </div>
          )}

          <StatCards
            items={[
              ["Drivers", stats.drivers, Users],
              ["Mechanic Listings", stats.mechanics, Wrench],
              ["Fuel Stations", stats.fuelStations, Fuel],
              ["Assistance Requests", stats.requests, ClipboardList],
              ["Published Reviews", stats.reviews, Star],
              ["Pending Verification", stats.pendingVerification, ShieldCheck],
              ["Open Complaints", stats.complaints, Flag],
              ["Completed Services", stats.completed, LayoutDashboard],
            ]}
          />

          <section className="panel record-card">
            <h2>
              Service Request Analytics
            </h2>

            {[
              "pending",
              "accepted",
              "in_progress",
              "completed",
              "rejected",
              "cancelled",
            ].map((status) => {
              const count =
                stats.requestStatusCounts?.[status] || 0;

              const percent = stats.requests
                ? count / stats.requests * 100
                : 0;

              return (
                <div
                  className="analytics-row"
                  key={status}
                >
                  <Status value={status} />

                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${percent}%`,
                      }}
                    />
                  </div>

                  <strong>{count}</strong>
                </div>
              );
            })}
          </section>

          <section className="panel">
            <h2>Quick Administration</h2>

            <div className="button-row">
              <button
                className="btn btn-primary"
                onClick={() =>
                  changeTab("verification")
                }
              >
                Verify Providers
              </button>

              <button
                className="btn btn-outline"
                onClick={() =>
                  changeTab("users")
                }
              >
                Manage Users
              </button>

              <button
                className="btn btn-outline"
                onClick={() =>
                  changeTab("complaints")
                }
              >
                Review Complaints
              </button>
            </div>
          </section>
        </>
      )}

      {collection && (
        <section className="panel">
          <div className="section-heading">
            <h2>
              {tabs.find(
                ([key]) => key === active
              )?.[1]}
            </h2>

            {["mechanics", "fuel"].includes(active) && (
              <button
                className="btn btn-primary"
                onClick={() => {
                  setForm({
                    ownerId: "",
                  });

                  setModal({
                    type: "provider",

                    providerType:
                      active === "mechanics"
                        ? "mechanic"
                        : "fuel_owner",
                  });
                }}
              >
                <Plus size={18} />
                Add Listing
              </button>
            )}
          </div>

          <form
            className="admin-search"
            onSubmit={(e) => {
              e.preventDefault();
              data.setPage(1);
              setAppliedQuery(query);
              data.refresh();
            }}
          >
            <Search size={20} />

            <input
              aria-label="Search database records"
              value={query}
              maxLength={100}
              onChange={(e) =>
                setQuery(e.target.value)
              }
              placeholder="Search name, ID, location or status..."
            />

            <button className="btn btn-primary">
              Search
            </button>

            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setQuery("");
                setAppliedQuery("");
                data.setPage(1);
              }}
            >
              Reset
            </button>
          </form>

          {active === "verification" && (
            <label className="top-space">
              Verification status

              <select
                value={verificationFilter}
                onChange={(e) => {
                  data.setPage(1);

                  setVerificationFilter(
                    e.target.value
                  );
                }}
              >
                <option value="">
                  All statuses
                </option>

                <option value="pending">
                  Pending
                </option>

                <option value="approved">
                  Approved
                </option>

                <option value="rejected">
                  Rejected
                </option>
              </select>
            </label>
          )}

          <PagedView
            data={data}
            emptyText="No matching records."
          >
            {renderRecords()}
          </PagedView>
        </section>
      )}

      {active === "reports" && (
        <section className="panel">
          <h2>Download Reports</h2>

          <p>
            Export complete database reports
            without loading all records into
            the browser.
          </p>

          <div className="cards-grid">
            {[
              "users",
              "providers",
              "requests",
              "reviews",
              "complaints",
            ].map((key) => (
              <article
                className="mini-card report-card"
                key={key}
              >
                <FileDown size={28} />
                <h3>{key}</h3>

                <a
                  className="btn btn-primary"
                  href={api.reportURL(key)}
                  download={`helpers-hub-${key}.csv`}
                >
                  Export CSV
                </a>
              </article>
            ))}
          </div>

          <div className="info-box top-space">
            Reports may contain personal information.
            Store and share exported data securely.
          </div>
        </section>
      )}

      {active === "profile" && (
        <Profile
          user={user}
          onUpdate={onUpdate}
          onLogout={onLogout}
        />
      )}

      {modal && (
        <Modal
          title={{
            user: "Edit User",
            complaint: "Manage Complaint",
            review: "Moderate Review",
            cancelRequest: "Cancel Assistance Request",

            provider: modal.record
              ? "Edit Provider"
              : "Create Provider",
          }[modal.type]}

          onClose={() => {
            if (!busy) setModal(null);
          }}
        >
          {modal.type === "provider" ? (
            <>
              {!modal.record && (
                <OwnerPicker
                  type={modal.providerType}
                  ownerId={form.ownerId}
                  onChange={(ownerId) =>
                    setForm({ ownerId })
                  }
                />
              )}

              <ProviderForm
                key={modal.record?._id || "new"}
                initial={
                  modal.record ||
                  blankProvider()
                }
                type={modal.providerType}
                busy={busy}
                onSave={saveProvider}
              />
            </>
          ) : (
            <form
              className="form-stack"
              onSubmit={submit}
            >
              {modal.type === "user" && (
                <>
                  <label>
                    Full name

                    <input
                      value={form.name}
                      maxLength={100}
                      required
                      onChange={(e) =>
                        setForm({
                          ...form,
                          name: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label>
                    Phone number

                    <input
                      type="tel"
                      maxLength={20}
                      value={form.phone}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          phone: e.target.value,
                        })
                      }
                    />
                  </label>
                </>
              )}

              {modal.type === "complaint" && (
                <>
                  <div className="info-box">
                    {modal.record.reason}
                  </div>

                  <label>
                    Status

                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          status: e.target.value,
                        })
                      }
                    >
                      <option value="open">
                        Open
                      </option>

                      <option value="investigating">
                        Investigating
                      </option>

                      <option value="resolved">
                        Resolved
                      </option>
                    </select>
                  </label>

                  <label>
                    Resolution / Admin response

                    <textarea
                      value={form.resolution}
                      maxLength={1500}
                      required={
                        form.status === "resolved"
                      }
                      onChange={(e) =>
                        setForm({
                          ...form,
                          resolution: e.target.value,
                        })
                      }
                    />
                  </label>
                </>
              )}

              {modal.type === "cancelRequest" && (
                <>
                  <p>
                    Cancel the assistance request
                    for {modal.record.driverName}.
                  </p>

                  <label>
                    Cancellation reason

                    <textarea
                      required
                      maxLength={200}
                      value={form.reason}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          reason: e.target.value,
                        })
                      }
                    />
                  </label>
                </>
              )}

              {modal.type === "review" && (
                <>
                  <div className="info-box">
                    Original feedback:
                    {" "}
                    {modal.record.comment}
                  </div>

                  <p>
                    New status:
                    {" "}
                    <Status value={form.status} />
                  </p>

                  <label>
                    Moderation reason

                    <textarea
                      maxLength={150}
                      required
                      value={form.reason}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          reason: e.target.value,
                        })
                      }
                    />
                  </label>

                  <small>
                    The original customer rating
                    and feedback cannot be rewritten.
                  </small>
                </>
              )}

              <button
                className="btn btn-primary"
                disabled={busy}
              >
                {busy ? "Saving..." : "Save Changes"}
              </button>
            </form>
          )}
        </Modal>
      )}
    </DashboardShell>
  );
}
