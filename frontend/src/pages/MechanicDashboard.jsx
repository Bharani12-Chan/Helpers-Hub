
import { useEffect, useState } from "react";
import {
  LayoutDashboard, Wrench, Fuel, ClipboardList,
  Bell, UserCircle, LocateFixed, Star, Plus,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  api, emptyLocation, locate, VEHICLES, SERVICES, FUELS,
} from "../services/api";
import { Empty, Status } from "./Home";
import {
  DashboardShell, StatCards, Profile, Notifications,
} from "./DriverDashboard";

export function blankProvider() {
  return {
    name: "",
    description: "",
    phone: "",
    whatsapp: "",
    vehicles: [],
    services: [],
    fuels: [],
    available: true,
    is24Hours: false,
    roadsideSupport: false,
    openingTime: "09:00",
    closingTime: "21:00",
    location: { ...emptyLocation },
  };
}

export function ProviderForm({ initial, type, onSave, busy }) {
  const [form, setForm] = useState(
    initial || blankProvider()
  );

  const fuel = type === "fuel_owner";

  function update(e) {
    const { name, type, value, checked } = e.target;

    setForm((old) => ({
      ...old,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function updateLocation(e) {
    const { name, value } = e.target;

    setForm((old) => ({
      ...old,
      location: {
        ...old.location,
        [name]: ["latitude", "longitude"].includes(name)
          ? value === "" ? null : Number(value)
          : value,
      },
    }));
  }

  function toggle(field, value) {
    setForm((old) => ({
      ...old,
      [field]: old[field].includes(value)
        ? old[field].filter((v) => v !== value)
        : [...old[field], value],
    }));
  }

  async function captureLocation() {
    try {
      const coords = await locate();

      setForm((old) => ({
        ...old,
        location: { ...old.location, ...coords },
      }));

      toast.success("Coordinates captured.");
    } catch (error) {
      toast.error(error.message);
    }
  }

  function submit(e) {
    e.preventDefault();

    if (!form.vehicles.length) {
      toast.error("Select at least one supported vehicle.");
      return;
    }

    if (fuel ? !form.fuels.length : !form.services.length) {
      toast.error("Select at least one service or fuel type.");
      return;
    }

    onSave(form);
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <h3>{fuel ? "Fuel Station Information" : "Mechanic Information"}</h3>

      <div className="form-grid">
        <label>
          Business name *
          <input name="name" value={form.name} onChange={update} required />
        </label>

        <label>
          Contact number *
          <input
            name="phone"
            type="tel"
            value={form.phone}
            onChange={update}
            required
          />
        </label>

        <label>
          WhatsApp number with country code
          <input
            name="whatsapp"
            type="tel"
            placeholder="+91..."
            value={form.whatsapp}
            onChange={update}
          />
        </label>
      </div>

      <label>
        Description
        <textarea
          name="description"
          value={form.description}
          onChange={update}
          placeholder="Describe your business and services..."
        />
      </label>

      <h3>Supported Vehicle Types</h3>

      <div className="check-row">
        {VEHICLES.map((v) => (
          <label className="check" key={v}>
            <input
              type="checkbox"
              checked={form.vehicles.includes(v)}
              onChange={() => toggle("vehicles", v)}
            />
            {v}
          </label>
        ))}
      </div>

      <h3>{fuel ? "Available Fuel Types" : "Services Offered"}</h3>

      <div className="check-row">
        {(fuel ? FUELS : SERVICES).map((v) => {
          const field = fuel ? "fuels" : "services";

          return (
            <label className="check" key={v}>
              <input
                type="checkbox"
                checked={form[field].includes(v)}
                onChange={() => toggle(field, v)}
              />
              {v}
            </label>
          );
        })}
      </div>

      <h3>Complete Business Location</h3>

      <div className="form-grid">
        {[
          ["state", "State"],
          ["district", "District *"],
          ["corporation", "Corporation"],
          ["municipality", "Municipality"],
          ["town", "Town"],
          ["village", "Village"],
          ["address", "Complete address *"],
          ["pincode", "PIN code"],
        ].map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              name={key}
              required={["district", "address"].includes(key)}
              value={form.location[key] || ""}
              onChange={updateLocation}
              pattern={key === "pincode" ? "[0-9]{6}" : undefined}
            />
          </label>
        ))}

        <label>
          Latitude
          <input
            name="latitude"
            type="number"
            min="-90"
            max="90"
            step="any"
            value={form.location.latitude ?? ""}
            onChange={updateLocation}
          />
        </label>

        <label>
          Longitude
          <input
            name="longitude"
            type="number"
            min="-180"
            max="180"
            step="any"
            value={form.location.longitude ?? ""}
            onChange={updateLocation}
          />
        </label>
      </div>

      <button
        type="button"
        className="btn btn-outline"
        onClick={captureLocation}
      >
        <LocateFixed size={18} /> Capture Business GPS Location
      </button>

      <small className="muted">
        Capture GPS while you are at your registered business location.
      </small>

      <h3>Availability and Operating Hours</h3>

      <div className="check-row">
        {[
          ["available", "Currently available"],
          ["is24Hours", "Open 24 hours"],
          [
            "roadsideSupport",
            fuel ? "Offers roadside fuel assistance" : "Offers roadside repair",
          ],
        ].map(([key, label]) => (
          <label className="check" key={key}>
            <input
              name={key}
              type="checkbox"
              checked={form[key]}
              onChange={update}
            />
            {label}
          </label>
        ))}
      </div>

      {!form.is24Hours && (
        <div className="form-grid">
          <label>
            Opening time
            <input
              type="time"
              name="openingTime"
              value={form.openingTime}
              onChange={update}
              required
            />
          </label>

          <label>
            Closing time
            <input
              type="time"
              name="closingTime"
              value={form.closingTime}
              onChange={update}
              required
            />
          </label>
        </div>
      )}

      <button className="btn btn-primary" disabled={busy}>
        {busy ? "Saving..." : "Save Business Listing"}
      </button>
    </form>
  );
}

export function ProviderDashboard({
  user, onUpdate, onLogout, type,
}) {
  const fuel = type === "fuel_owner";
  const Icon = fuel ? Fuel : Wrench;

  const [active, setActive] = useState("overview");
  const [provider, setProvider] = useState(null);
  const [requests, setRequests] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const tabs = [
    ["overview", "Overview", LayoutDashboard],
    ["listing", fuel ? "My Fuel Station" : "My Services", Icon],
    ["requests", "Customer Requests", ClipboardList],
    ["notifications", "Notifications", Bell],
    ["profile", "My Profile", UserCircle],
  ];

  async function load() {
    try {
      const [providers, records, alerts] = await Promise.all([
        api.get("/providers", { mine: true }),
        api.get("/requests"),
        api.get("/notifications"),
      ]);

      setProvider(providers[0] || null);
      setRequests(records);
      setNotifications(alerts);
      setLoaded(true);
    } catch (error) {
      toast.error(error.message);
    }
  }

  useEffect(() => { load(); }, []);

  async function save(form) {
    setBusy(true);

    try {
      const result = provider
        ? await api.put(`/providers/${provider._id}`, form)
        : await api.post("/providers", form);

      setProvider(result);
      toast.success("Business listing saved.");
      setActive("overview");
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("Permanently remove your business listing?")) return;

    try {
      await api.delete(`/providers/${provider._id}`);
      setProvider(null);
      toast.success("Business listing removed.");
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function changeStatus(id, status) {
    try {
      await api.put(`/requests/${id}`, { status });
      toast.success("Request updated.");
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <DashboardShell
      user={user}
      title={fuel ? "Fuel Station Dashboard" : "Mechanic Dashboard"}
      tabs={tabs}
      active={active}
      setActive={setActive}
      onRefresh={load}
    >
      {!loaded && <div className="loading">Loading dashboard...</div>}

      {active === "overview" && loaded && (
        <>
          <StatCards items={[
            ["Total Requests", requests.length, ClipboardList],
            ["Pending", requests.filter((r) => r.status === "pending").length, Bell],
            ["Completed", requests.filter((r) => r.status === "completed").length, Star],
            ["Active Listing", provider?.available ? 1 : 0, Icon],
          ]} />

          <section className="panel record-card">
            <div className="section-heading">
              <h2>Business Overview</h2>
              {provider && <Status value={provider.verificationStatus} />}
            </div>

            {provider ? (
              <>
                <h3>{provider.name}</h3>
                <p>{provider.description}</p>
                <p>{provider.location.district}, {provider.location.address}</p>
                <p>Availability: {provider.available ? "Available" : "Unavailable"}</p>

                <div className="tag-list">
                  {(fuel ? provider.fuels : provider.services).map((v) => (
                    <span className="tag" key={v}>{v}</span>
                  ))}
                </div>

                <small>
                  Only approved listings belonging to active accounts appear
                  in public search.
                </small>

                <div className="button-row">
                  <button
                    className="btn btn-primary"
                    onClick={() => setActive("listing")}
                  >
                    Edit Business
                  </button>

                  <button
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() => save({
                      ...provider, available: !provider.available,
                    })}
                  >
                    {provider.available ? "Go Offline" : "Go Online"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <Empty text="Create your first business listing." />
                <button
                  className="btn btn-primary"
                  onClick={() => setActive("listing")}
                >
                  <Plus size={18} /> Create Listing
                </button>
              </>
            )}
          </section>
        </>
      )}

      {active === "listing" && loaded && (
        <section className="panel">
          <div className="section-heading">
            <h2>{provider ? "Edit Listing" : "Register Business"}</h2>
            {provider && <Status value={provider.verificationStatus} />}
          </div>

          <ProviderForm
            key={provider?._id || "new"}
            initial={provider || blankProvider()}
            type={type}
            busy={busy}
            onSave={save}
          />

          {provider && (
            <button className="btn btn-danger top-space" onClick={remove}>
              Delete Listing
            </button>
          )}
        </section>
      )}

      {active === "requests" && (
        <section>
          <h2>Customer Assistance Requests</h2>

          {!requests.length && <Empty text="No customer requests yet." />}

          {requests.map((r) => (
            <article className="panel record-card" key={r._id}>
              <div className="section-heading">
                <h3>{r.driverName}</h3>
                <Status value={r.status} />
              </div>

              <small>ID: {r._id}</small>
              <p><strong>Issue:</strong> {r.issue}</p>
              <p><strong>Location:</strong> {r.address}</p>

              {r.driverPhone && (
                <a className="text-btn" href={`tel:${r.driverPhone}`}>
                  Contact Driver
                </a>
              )}

              <small>{new Date(r.createdAt).toLocaleString()}</small>

              <div className="button-row">
                {r.status === "pending" && (
                  <>
                    <button
                      className="btn btn-primary"
                      onClick={() => changeStatus(r._id, "accepted")}
                    >
                      Accept
                    </button>

                    <button
                      className="btn btn-danger"
                      onClick={() => changeStatus(r._id, "rejected")}
                    >
                      Reject
                    </button>
                  </>
                )}

                {r.status === "accepted" && (
                  <button
                    className="btn btn-primary"
                    onClick={() => changeStatus(r._id, "in_progress")}
                  >
                    Start Service
                  </button>
                )}

                {r.status === "in_progress" && (
                  <button
                    className="btn btn-primary"
                    onClick={() => changeStatus(r._id, "completed")}
                  >
                    Complete Service
                  </button>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {active === "notifications" && (
        <Notifications items={notifications} onRefresh={load} />
      )}

      {active === "profile" && (
        <Profile user={user} onUpdate={onUpdate} onLogout={onLogout} />
      )}
    </DashboardShell>
  );
}

export default function MechanicDashboard(props) {
  return <ProviderDashboard {...props} type="mechanic" />;
}
