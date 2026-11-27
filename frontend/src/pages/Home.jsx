
import {
  useEffect,
  useState,
  useRef,
  useCallback,
  useId,
} from "react";

import {
  Link,
  useLocation,
} from "react-router-dom";

import { motion } from "framer-motion";

import {
  ArrowRight,
  MapPin,
  Wrench,
  Fuel,
  Search,
  Phone,
  Navigation,
  Star,
  ShieldCheck,
  Clock,
  CarFront,
  MessageCircle,
  Heart,
  AlertTriangle,
  LocateFixed,
  ChevronDown,
  Zap,
} from "lucide-react";

import toast from "react-hot-toast";

import {
  api,
  locate,
  isOpen,
  VEHICLES,
  FUELS,
} from "../services/api";

const initialFilters = {
  q: "",
  type: "",
  district: "",
  corporation: "",
  municipality: "",
  town: "",
  village: "",
  vehicle: "",
  fuel: "",
  openNow: false,
  is24Hours: false,
  roadsideSupport: false,
};

// REUSABLE EMPTY STATE

export function Empty({
  text = "No records found.",
}) {
  return (
    <div className="empty-state">
      <Search size={32} />
      <h3>{text}</h3>
      <p>Records will appear here when available.</p>
    </div>
  );
}

// REUSABLE STATUS LABEL

export function Status({ value }) {
  return (
    <span className={`status status-${value}`}>
      {String(value || "").replaceAll("_", " ")}
    </span>
  );
}

// REUSABLE PAGINATION

export function Pagination({
  page,
  hasMore,
  loading,
  onChange,
}) {
  return (
    <div className="pagination">
      <button
        className="btn btn-outline"
        disabled={loading || page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </button>

      <span className="muted">
        Page {page}
      </span>

      <button
        className="btn btn-primary"
        disabled={loading || !hasMore}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </div>
  );
}

// REUSABLE PAGINATED API HOOK

export function usePaged(
  endpoint,
  params = {},
  limit = 12
) {
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  const key = JSON.stringify(params);

  useEffect(() => {
    setPage(1);
  }, [endpoint, key, limit]);

  useEffect(() => {
    if (!endpoint) {
      setRows([]);
      setHasMore(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;

    setLoading(true);
    setError("");

    api.page(
      endpoint,
      {
        ...JSON.parse(key),
        page,
        limit,
      },
      controller.signal
    )
      .then((result) => {
        if (!active) return;

        setRows(result.rows);
        setHasMore(result.hasMore);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message);
        setRows([]);
        setHasMore(false);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [endpoint, key, page, limit, revision]);

  const refresh = useCallback(() => {
    setRevision((n) => n + 1);
  }, []);

  return {
    rows,
    page,
    setPage,
    hasMore,
    loading,
    error,
    refresh,
  };
}

// REUSABLE PAGINATED RECORD VIEW

export function PagedView({
  data,
  emptyText,
  children,
}) {
  if (data.loading) {
    return <div className="loading">Loading...</div>;
  }

  if (data.error) {
    return (
      <div className="error-box" role="alert">
        <p>{data.error}</p>
        <button
          className="btn btn-outline"
          onClick={data.refresh}
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <>
      {data.rows.length
        ? children
        : <Empty text={emptyText} />}

      <Pagination
        page={data.page}
        hasMore={data.hasMore}
        loading={data.loading}
        onChange={data.setPage}
      />
    </>
  );
}

// REUSABLE MODAL

export function Modal({
  title,
  children,
  onClose,
}) {
  const dialog = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);

  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    dialog.current?.focus();

    function keyboard(e) {
      if (e.key === "Escape") {
        closeRef.current();
      }

      if (e.key !== "Tab") return;

      const elements = [
        ...dialog.current.querySelectorAll(
          'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'
        ),
      ];

      const first = elements[0];
      const last = elements.at(-1);

      if (!first) {
        e.preventDefault();
        return;
      }

      if (
        e.shiftKey &&
        (
          document.activeElement === first ||
          document.activeElement === dialog.current
        )
      ) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        document.activeElement === last
      ) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", keyboard);

    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener(
        "keydown",
        keyboard
      );

      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
    >
      <section
        ref={dialog}
        tabIndex={-1}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="section-heading">
          <h2 id={titleId}>{title}</h2>

          <button
            className="icon-btn"
            aria-label="Close dialog"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {children}
      </section>
    </div>
  );
}

// PROVIDER REVIEWS

function ProviderReviews({ providerId }) {
  const data = usePaged(
    `/providers/${providerId}/reviews`
  );

  return (
    <PagedView
      data={data}
      emptyText="No reviews yet."
    >
      {data.rows.map((review) => (
        <div
          className="mini-card"
          key={review._id}
        >
          <strong>{review.userName}</strong>

          <p className="accent">
            {review.rating} / 5 stars
          </p>

          <p>{review.comment}</p>
        </div>
      ))}
    </PagedView>
  );
}

// SERVICE PROVIDER CARD

export function ProviderCard({
  provider: p,
  user,
  onRequest,
  onFavorite,
  onReport,
}) {
  const [showReviews, setShowReviews] =
    useState(false);

  const [saving, setSaving] = useState(false);

  const location = [
    p.location.village,
    p.location.town,
    p.location.municipality,
    p.location.corporation,
    p.location.district,
  ].filter(Boolean).join(", ");

  const destination =
    p.location.latitude != null &&
    p.location.longitude != null
      ? `${p.location.latitude},${p.location.longitude}`
      : [
          p.name,
          p.location.address,
          location,
        ].filter(Boolean).join(", ");

  const mapURL =
    "https://www.google.com/maps/dir/?api=1&destination=" +
    encodeURIComponent(destination);

  const open = isOpen(p);
  const favorite = Boolean(p.favoriteId);

  async function saveFavorite() {
    setSaving(true);

    try {
      await onFavorite(p);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.article
      className="provider-card panel"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="section-heading">
        <span className="feature-icon">
          {p.type === "mechanic"
            ? <Wrench />
            : <Fuel />}
        </span>

        {onFavorite && (
          <button
            disabled={saving}
            className={`icon-btn ${
              favorite ? "favorite-active" : ""
            }`}
            aria-label={
              favorite
                ? "Remove favorite"
                : "Save favorite"
            }
            onClick={saveFavorite}
          >
            <Heart
              fill={
                favorite
                  ? "currentColor"
                  : "none"
              }
            />
          </button>
        )}
      </div>

      <div className="inline">
        <span className="badge">
          <ShieldCheck size={15} />
          Admin approved
        </span>

        <Status value={open ? "open" : "closed"} />
      </div>

      <h3>{p.name}</h3>
      <p>{p.description}</p>

      <p className="inline">
        <MapPin size={17} />
        {location}
      </p>

      <p>{p.location.address}</p>

      <p className="inline">
        <Clock size={17} />

        {p.is24Hours
          ? "24/7"
          : `${p.openingTime} – ${p.closingTime}`}
      </p>

      <div className="tag-list">
        {[
          ...(p.vehicles || []),
          ...(p.services || []),
          ...(p.fuels || []),
        ].map((v) => (
          <span key={v} className="tag">
            {v}
          </span>
        ))}
      </div>

      <div className="section-heading">
        <button
          className="text-btn"
          onClick={() => setShowReviews(true)}
        >
          <Star size={16} />

          {p.rating == null
            ? "No ratings"
            : Number(p.rating).toFixed(1)}

          {" "}({p.reviewCount || 0})
        </button>

        <small>
          {p.distance == null
            ? "Distance unavailable"
            : `${Number(p.distance).toFixed(1)} km away`}
        </small>
      </div>

      <div className="button-row">
        {p.phone && (
          <a
            className="btn btn-primary"
            href={`tel:${p.phone}`}
          >
            <Phone size={17} />
            Call
          </a>
        )}

        {p.whatsapp && (
          <a
            className="btn btn-outline"
            href={`https://wa.me/${
              p.whatsapp.replace(/\D/g, "")
            }`}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle size={17} />
            Chat
          </a>
        )}

        <a
          className="btn btn-outline"
          href={mapURL}
          target="_blank"
          rel="noreferrer"
        >
          <Navigation size={17} />
          Directions
        </a>
      </div>

      {p.roadsideSupport && open && (
        onRequest ? (
          <button
            className="btn btn-primary full"
            onClick={() => onRequest(p)}
          >
            Request Assistance
          </button>
        ) : (
          !user || user.role === "driver"
        ) ? (
          <Link
            className="btn btn-outline full"
            to={user ? "/driver" : "/auth"}
          >
            {user
              ? "Open Driver Dashboard"
              : "Login to Request Help"}
          </Link>
        ) : null
      )}

      {onReport && (
        <button
          className="text-btn danger-text"
          onClick={() => onReport(p)}
        >
          <AlertTriangle size={15} />
          Report Listing
        </button>
      )}

      {showReviews && (
        <Modal
          title="Customer Reviews"
          onClose={() => setShowReviews(false)}
        >
          <ProviderReviews providerId={p._id} />
        </Modal>
      )}
    </motion.article>
  );
}

// PROVIDER SEARCH

export function SearchPanel({
  user,
  onRequest,
  onFavorite,
  onReport,
  favoriteOnly = false,
}) {
  const [filters, setFilters] =
    useState(initialFilters);

  const [applied, setApplied] =
    useState(initialFilters);

  const [coords, setCoords] = useState({});
  const [advanced, setAdvanced] = useState(false);
  const [locating, setLocating] = useState(false);

  const data = usePaged(
    "/providers",
    {
      ...applied,

      ...(user?.role === "driver"
        ? {
            includeFavorites: true,
            favoriteOnly,
          }
        : {}),
    },
    12
  );

  function update(e) {
    const {
      name,
      value,
      type,
      checked,
    } = e.target;

    setFilters((old) => ({
      ...old,
      [name]:
        type === "checkbox"
          ? checked
          : value,
    }));
  }

  function search(e) {
    e.preventDefault();

    data.setPage(1);
    setApplied({ ...filters, ...coords });
    data.refresh();
  }

  async function useGPS() {
    setLocating(true);

    try {
      const position = await locate();

      setCoords(position);
      data.setPage(1);

      setApplied({
        ...filters,
        ...position,
      });

      toast.success("GPS location detected.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLocating(false);
    }
  }

  function reset() {
    setFilters(initialFilters);
    setApplied(initialFilters);
    setCoords({});
    data.setPage(1);
    data.refresh();
  }

  return (
    <section
      className="search-section"
      id="find-help"
    >
      <form
        className="panel search-panel"
        onSubmit={search}
      >
        <div className="section-heading">
          <div>
            <span className="eyebrow">
              LOCATION-BASED SEARCH
            </span>

            <h2>
              {favoriteOnly
                ? "Saved providers"
                : "Find help near you"}
            </h2>
          </div>

          <button
            type="button"
            className="btn btn-outline"
            disabled={locating}
            onClick={useGPS}
          >
            <LocateFixed size={18} />

            {locating
              ? "Locating..."
              : "Use GPS"}
          </button>
        </div>

        <div className="form-grid">
          <label>
            Search locality or business

            <input
              name="q"
              value={filters.q}
              onChange={update}
              maxLength={100}
              placeholder="e.g. Gandhipuram"
            />
          </label>

          <label>
            Service type
            <select
              name="type"
              value={filters.type}
              onChange={update}
            >
              <option value="">
                All services
              </option>

              <option value="mechanic">
                Mechanics
              </option>

              <option value="fuel_owner">
                Fuel stations
              </option>
            </select>
          </label>

          {[
            ["district", "District"],
            ["corporation", "Corporation"],
            ["town", "Town"],
            ["village", "Village"],
          ].map(([name, label]) => (
            <label key={name}>
              {label}

              <input
                name={name}
                value={filters[name]}
                placeholder={`Enter ${label.toLowerCase()}`}
                onChange={update}
                maxLength={80}
              />
            </label>
          ))}
        </div>

        <button
          type="button"
          className="text-btn"
          onClick={() => setAdvanced(!advanced)}
        >
          Advanced Filters
          <ChevronDown size={16} />
        </button>

        {advanced && (
          <div className="form-grid">
            <label>
              Municipality

              <input
                name="municipality"
                value={filters.municipality}
                onChange={update}
                maxLength={80}
              />
            </label>

            <label>
              Vehicle type

              <select
                name="vehicle"
                value={filters.vehicle}
                onChange={update}
              >
                <option value="">
                  Any vehicle
                </option>

                {VEHICLES.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>

            <label>
              Fuel type

              <select
                name="fuel"
                value={filters.fuel}
                onChange={update}
              >
                <option value="">
                  Any fuel
                </option>

                {FUELS.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="check-row">
          {[
            ["openNow", "Open now"],
            ["is24Hours", "24/7"],
            ["roadsideSupport", "Roadside support"],
          ].map(([name, label]) => (
            <label className="check" key={name}>
              <input
                type="checkbox"
                name={name}
                checked={filters[name]}
                onChange={update}
              />
              {label}
            </label>
          ))}
        </div>

        <div className="button-row">
          <button
            className="btn btn-primary"
            disabled={data.loading}
          >
            <Search size={18} />
            Search Providers
          </button>

          <button
            type="button"
            className="btn btn-outline"
            onClick={reset}
          >
            Reset
          </button>
        </div>
      </form>

      <div className="section-heading results-heading">
        <h3>
          {data.rows.length} providers on this page
        </h3>

        <small>
          {applied.latitude != null
            ? "Sorted by straight-line GPS distance"
            : "Location-based results"}
        </small>
      </div>

      <PagedView
        data={data}
        emptyText="No matching providers found."
      >
        <div className="cards-grid">
          {data.rows.map((p) => (
            <ProviderCard
              key={p._id}
              provider={p}
              user={user}
              onRequest={onRequest}
              onReport={onReport}
              onFavorite={
                onFavorite
                  ? async (provider) => {
                      await onFavorite(provider);
                      data.refresh();
                    }
                  : undefined
              }
            />
          ))}
        </div>
      </PagedView>
    </section>
  );
}

// MAIN LANDING PAGE

export default function Home({ user }) {
  const { hash } = useLocation();

  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))
        ?.scrollIntoView({
          behavior: "smooth",
        });
    }
  }, [hash]);

  const services = [
    [
      Wrench,
      "Local Mechanics",
      "Find vehicle repairs and roadside breakdown support.",
    ],
    [
      Fuel,
      "Nearby Fuel Stations",
      "Locate petrol, diesel, CNG and EV charging services.",
    ],
    [
      MapPin,
      "Smart Location Search",
      "Discover providers by district, town, village or GPS.",
    ],
    [
      ShieldCheck,
      "Approved Providers",
      "Explore businesses approved through our admin process.",
    ],
  ];

  return (
    <main>
      <section className="hero">
        <div className="container hero-content">
          <motion.div
            initial={{ opacity: 0, y: 25 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="eyebrow">
              <Zap size={15} />
              SMART ROADSIDE ASSISTANCE
            </span>

            <h1>
              Never Stranded.
              <br />

              <span className="gradient-text">
                Always Connected.
              </span>
            </h1>

            <p>
              Find nearby mechanics and fuel stations
              when your journey takes an unexpected turn.
            </p>

            <div className="button-row">
              <a
                href="#find-help"
                className="btn btn-primary"
              >
                Find Help Now
                <ArrowRight size={20} />
              </a>

              <Link
                to="/auth?mode=register"
                className="btn btn-glass"
              >
                Join as a Provider
              </Link>
            </div>

            <div className="hero-tags">
              <span>
                <ShieldCheck />
                Approved listings
              </span>

              <span>
                <Navigation />
                GPS search
              </span>

              <span>
                <CarFront />
                All vehicle types
              </span>
            </div>
          </motion.div>

          <motion.div
            className="hero-floating"
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
          >
            <span className="feature-icon">
              <MapPin />
            </span>

            <div>
              <strong>
                Help is closer than you think.
              </strong>

              <p>
                Discover local roadside services.
              </p>
            </div>
          </motion.div>
        </div>
      </section>

      <section
        className="container section"
        id="services"
      >
        <div className="center-heading">
          <span className="eyebrow">
            OUR SERVICES
          </span>

          <h2>
            Every journey deserves support.
          </h2>

          <p>
            Practical solutions for unexpected
            roadside problems.
          </p>
        </div>

        <div className="features-grid">
          {services.map(([Icon, title, text]) => (
            <motion.article
              key={title}
              className="panel feature-card"
              whileHover={{ y: -5 }}
            >
              <span className="feature-icon">
                <Icon />
              </span>

              <h3>{title}</h3>
              <p>{text}</p>
            </motion.article>
          ))}
        </div>
      </section>

      <div className="container section">
        <SearchPanel user={user} />
      </div>

      <section
        className="container section"
        id="about"
      >
        <div className="about-grid panel">
          <div className="about-image" />

          <div className="about-content">
            <span className="eyebrow">
              WHY HELPERS HUB?
            </span>

            <h2>
              Travel with greater confidence.
            </h2>

            <p>
              Built for highway travellers, daily
              commuters and people exploring unfamiliar
              locations. Connect directly with nearby
              service providers.
            </p>

            <div className="feature-line">
              <ShieldCheck />
              Admin-approved business listings
            </div>

            <div className="feature-line">
              <MapPin />
              Urban and rural location search
            </div>

            <div className="feature-line">
              <Clock />
              Search for 24-hour services
            </div>

            <Link
              to="/auth"
              className="btn btn-primary"
            >
              Join Helpers Hub
            </Link>
          </div>
        </div>

        <div className="emergency-banner">
          <AlertTriangle size={30} />

          <div>
            <h3>
              Immediate danger or medical emergency?
            </h3>

            <p>
              Helpers Hub is not an emergency dispatch
              service. In India, call 112 for emergencies.
            </p>
          </div>

          <a
            className="btn btn-danger"
            href="tel:112"
          >
            <Phone size={18} />
            112
          </a>
        </div>
      </section>

      <footer className="footer">
        <div className="container footer-inner">
          <div>
            <h3>
              Helpers
              <span className="accent">Hub</span>
            </h3>

            <p>
              Your roadside help, anytime, anywhere.
            </p>
          </div>

          <p>
            © {new Date().getFullYear()} Helpers Hub
          </p>
        </div>
      </footer>
    </main>
  );
}
