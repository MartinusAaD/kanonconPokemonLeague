import { useEffect, useRef, useState } from "react";
import styles from "./Navbar.module.css";
import { NavLink, useLocation } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faBars,
  faCalendar,
  faHome,
  faLayerGroup,
  faList,
  faMoon as faMoonSolid,
  faUser,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { faMoon as faMoonOutline } from "@fortawesome/free-regular-svg-icons";
import { useAuthContext } from "../../context/authContext";
import { useTheme } from "../../hooks/useTheme";

// Remembered for the browser session so the greeting only shows once
const GREETED_KEY = "kanoncon-greeted";

const alreadyGreeted = () => {
  try {
    return sessionStorage.getItem(GREETED_KEY) === "1";
  } catch {
    return false; // storage blocked (some in-app browsers): just greet
  }
};

const markGreeted = () => {
  try {
    sessionStorage.setItem(GREETED_KEY, "1");
  } catch {
    /* ignore */
  }
};

const Navbar = () => {
  const setActiveClass = ({ isActive }: { isActive: boolean }) => (isActive ? styles.active : "");
  const setMobileClass = ({ isActive }: { isActive: boolean }) =>
    `${styles.mobileLink} ${isActive ? styles.mobileLinkActive : ""}`;
  const { user, isAdmin, firstName } = useAuthContext();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  const [menuOpen, setMenuOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { pathname, search } = useLocation();

  // "Velkommen, {name}" shows briefly the first time we know who is logged in
  const [greeting, setGreeting] = useState<string | null>(null);
  useEffect(() => {
    if (!user || !firstName || alreadyGreeted()) return;
    markGreeted();
    setGreeting(firstName);
  }, [user, firstName]);

  // Close the mobile menu when navigating
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Close on Escape or a tap outside the navbar
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    const onPointer = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [menuOpen]);

  // Login sends people back to this page afterwards (see utils/returnPath)
  const loginState = { from: pathname + search };

  const deckBuilderPath = user ? "/my-decklists" : "/deck-builder/new";
  const links = [
    { to: "/", label: "Heim", icon: faHome },
    { to: "/events", label: "Eventer", icon: faCalendar },
    { to: deckBuilderPath, label: "Deck Builder", icon: faLayerGroup },
    ...(user && isAdmin
      ? [{ to: "/player-list", label: "Spillere", icon: faList }]
      : []),
  ];

  const themeLabel = isDark ? "Bytt til lyst tema" : "Bytt til mørkt tema";

  return (
    <div className={styles.navbarWrapper} ref={wrapperRef}>
      <nav className={styles.navbar}>
        <div className={styles.logoContainer}>
          <NavLink to="/">
            <img
              src="/icons/android-chrome-192x192.png"
              alt="Image of brand logo"
              className={styles.navbarImage}
            />
          </NavLink>
        </div>

        <ul className={styles.navbarList}>
          {links.map((link) => (
            <li key={link.label} className={styles.navbarListElement}>
              <NavLink to={link.to} className={setActiveClass} end={link.to === "/"}>
                {link.label}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className={styles.rightSide}>
          <div className={styles.buttonCluster}>
            {greeting && (
              // Floats just left of the buttons, so it never pushes the links.
              // The clip box ends at the buttons: the text slides out from
              // behind their left edge instead of passing over them.
              <div className={styles.greetingClip}>
                <p
                  className={styles.greeting}
                  role="status"
                  onAnimationEnd={() => setGreeting(null)}
                >
                  Velkommen, {greeting}!
                </p>
              </div>
            )}

            <div className={styles.profileContainer}>
              <button
                type="button"
                className={styles.themeToggle}
                onClick={toggleTheme}
                aria-label={themeLabel}
                aria-pressed={isDark}
                title={isDark ? "Lyst tema" : "Mørkt tema"}
              >
                <FontAwesomeIcon icon={isDark ? faMoonSolid : faMoonOutline} />
              </button>
              <NavLink
                to={user ? "/my-profile" : "/login"}
                state={user ? undefined : loginState}
                className={setActiveClass}
                aria-label={user ? "Min profil" : "Logg inn"}
              >
                <FontAwesomeIcon icon={faUser} />
              </NavLink>
            </div>

            <button
              type="button"
              className={styles.menuButton}
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={menuOpen ? "Lukk meny" : "Åpne meny"}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
            >
              <FontAwesomeIcon icon={menuOpen ? faXmark : faBars} />
            </button>
          </div>
        </div>
      </nav>

      {menuOpen && (
        <div id="mobile-menu" className={styles.mobileMenu}>
          <ul className={styles.mobileList}>
            {links.map((link) => (
              <li key={link.label}>
                <NavLink to={link.to} className={setMobileClass} end={link.to === "/"}>
                  <FontAwesomeIcon icon={link.icon} />
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>

          <div className={styles.mobileDivider} />

          <ul className={styles.mobileList}>
            <li>
              <NavLink
                to={user ? "/my-profile" : "/login"}
                state={user ? undefined : loginState}
                className={setMobileClass}
              >
                <FontAwesomeIcon icon={faUser} />
                {user ? "Min profil" : "Logg inn"}
              </NavLink>
            </li>
            <li>
              <button
                type="button"
                className={styles.mobileLink}
                onClick={toggleTheme}
                aria-pressed={isDark}
              >
                <FontAwesomeIcon icon={isDark ? faMoonSolid : faMoonOutline} />
                Mørkt tema
                <span className={`${styles.switch} ${isDark ? styles.switchOn : ""}`} />
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
};

export default Navbar;
