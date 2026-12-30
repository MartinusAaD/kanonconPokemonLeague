import { useEffect, useState } from "react";
import { getErrorMessage } from "../../utils/errors";
import styles from "./MyProfile.module.css";
import Button from "../../components/Button/Button";
import AdminDashboard from "../../components/AdminDashboard/AdminDashboard";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faRightFromBracket } from "@fortawesome/free-solid-svg-icons";
import { signOut } from "firebase/auth";
import { auth } from "../../firestoreConfig";
import { useAuthContext } from "../../context/authContext";
import { normalizePhone, validateContact } from "../../services/contacts";
import { getUser, listFamilyMembers } from "../../services/users";
import { saveOwnProfile } from "../../services/profile";
import ProfileForm from "./components/ProfileForm";
import FamilyTab from "./components/FamilyTab";
import GoogleConnectRow from "./components/GoogleConnectRow";
import type { ChangeEvent, FormEvent } from "react";
import type { ProfileFields } from "../../services/profile";
import type { FamilyMember, FieldErrors } from "../../types";

type Tab = "profile" | "family" | "admin";

const EMPTY_PROFILE: ProfileFields = {
  firstName: "",
  lastName: "",
  playerId: "",
  phoneNumber: "",
  email: "",
  birthYear: "",
};

const INFO_ROWS: { label: string; field: keyof ProfileFields }[] = [
  { label: "Player ID:", field: "playerId" },
  { label: "Email:", field: "email" },
  { label: "Telefon:", field: "phoneNumber" },
  { label: "Fødselsår:", field: "birthYear" },
];

const ProfileSkeleton = () => (
  <div className={styles.outerWrapper}>
    <div className={`${styles.profileContainer} ${styles.fadeIn}`}>
      <div className={`${styles.skeletonLine} ${styles.skeletonTitle}`} />
      <div className={styles.skeletonTabBar}>
        <div className={`${styles.skeletonLine} ${styles.skeletonTab}`} />
        <div className={`${styles.skeletonLine} ${styles.skeletonTab}`} />
      </div>
      <div className={styles.infoSection}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={styles.infoRow}>
            <div className={`${styles.skeletonLine} ${styles.skeletonLabel}`} />
            <div className={`${styles.skeletonLine} ${styles.skeletonValue}`} />
          </div>
        ))}
      </div>
      <div className={`${styles.skeletonLine} ${styles.skeletonButton}`} />
    </div>
  </div>
);

const MyProfile = () => {
  const { user, isAdmin } = useAuthContext();
  // This page is only reachable when logged in
  const myUid = user?.uid ?? "";

  // ── Profile state ──
  const [userData, setUserData] = useState<ProfileFields>(EMPTY_PROFILE);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditMode, setIsEditMode] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackType, setFeedbackType] = useState<"success" | "error">("success");
  const [validationErrors, setValidationErrors] = useState<FieldErrors<keyof ProfileFields>>({});
  const [originalPlayerId, setOriginalPlayerId] = useState("");
  const [savedUserData, setSavedUserData] = useState<ProfileFields | null>(null); // snapshot taken when entering edit mode
  const [contactMissing, setContactMissing] = useState(false); // profile lacks email/mobile

  const [activeTab, setActiveTab] = useState<Tab>("profile");
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);

  // ── Fetch profile ──
  useEffect(() => {
    const fetchUserData = async () => {
      if (!user?.uid) return;
      try {
        const d = await getUser(user.uid);
        if (!d) return;
        const loaded: ProfileFields = {
          firstName: d.firstName || "",
          lastName: d.lastName || "",
          playerId: d.playerId || "",
          phoneNumber: d.phoneNumber || "",
          email: d.email || user.email || "",
          birthYear: d.birthYear || "",
        };
        setUserData(loaded);
        setOriginalPlayerId(d.playerId || "");

        // Email + mobile are now required — open the form so the user can fix it
        if (Object.keys(validateContact(loaded)).length > 0) {
          setContactMissing(true);
          setSavedUserData(loaded);
          setIsEditMode(true);
          setValidationErrors(validateContact(loaded));
        }
      } catch (error) {
        console.error(getErrorMessage(error));
      } finally {
        setIsLoading(false);
      }
    };
    fetchUserData();
  }, [user?.uid, user?.email]);

  // ── Fetch family members ──
  useEffect(() => {
    if (!user?.uid) return;
    listFamilyMembers(user.uid)
      .then(setFamilyMembers)
      .catch((error) => console.error(getErrorMessage(error)));
  }, [user?.uid]);

  // ── Auto-clear feedback ──
  useEffect(() => {
    if (!feedbackMessage) return;
    const timer = setTimeout(() => setFeedbackMessage(""), 5000);
    return () => clearTimeout(timer);
  }, [feedbackMessage]);

  // ─── Profile edit handlers ────────────────────────────────────────────────

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setUserData((prev) => ({ ...prev, [name]: value }));
    setValidationErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const validate = () => {
    const errors: FieldErrors<keyof ProfileFields> = {};
    if (!userData.firstName.trim()) errors.firstName = "Fornavn er påkrevd";
    if (!userData.lastName.trim()) errors.lastName = "Etternavn er påkrevd";
    if (userData.playerId && !/^\d+$/.test(userData.playerId.trim()))
      errors.playerId = "Player ID må kun inneholde tall";
    if (userData.birthYear && !/^\d{4}$/.test(userData.birthYear))
      errors.birthYear = "Fødselsår må være et 4-sifret år";
    Object.assign(errors, validateContact(userData));
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!validate()) return;
    try {
      const result = await saveOwnProfile({
        uid: myUid,
        oldPlayerId: originalPlayerId.trim(),
        profile: userData,
        contact: {
          email: userData.email.trim(),
          phoneNumber: normalizePhone(userData.phoneNumber),
        },
        familyPlayerIds: familyMembers.map((m) => m.playerId),
      });
      if (result === "taken") {
        setValidationErrors((prev) => ({
          ...prev,
          playerId: "Denne Player ID-en er allerede tatt",
        }));
        return;
      }

      setContactMissing(false);
      setOriginalPlayerId(userData.playerId.trim());
      setFeedbackType("success");
      setFeedbackMessage("Profil oppdatert!");
      setIsEditMode(false);
    } catch (error) {
      console.error(getErrorMessage(error));
      setFeedbackType("error");
      setFeedbackMessage("Kunne ikke oppdatere profilen. Prøv igjen.");
    }
  };

  const handleCancel = () => {
    if (savedUserData) setUserData(savedUserData);
    setIsEditMode(false);
    setValidationErrors({});
    setSavedUserData(null);
  };

  const handleTabChange = (tab: Tab) => {
    setActiveTab(tab);
    // Leave edit mode when switching tabs (the family tab resets itself)
    setIsEditMode(false);
    setValidationErrors({});
  };

  if (isLoading) return <ProfileSkeleton />;

  // Family members use the account holder's contact info, once it is complete
  const accountContact =
    Object.keys(validateContact(userData)).length === 0
      ? { email: userData.email, phoneNumber: userData.phoneNumber }
      : null;

  const tabClass = (tab: Tab) =>
    `${styles.tabButton} ${activeTab === tab ? styles.tabButtonActive : ""}`;

  return (
    <div className={styles.outerWrapper}>
      <div className={`${styles.profileContainer} ${styles.fadeIn}`}>
        <h1 className={styles.welcomeTitle}>
          {isAdmin
            ? `Velkommen Professor ${userData.firstName} ${userData.lastName}!`
            : `Velkommen ${userData.firstName} ${userData.lastName}!`}
        </h1>

        {/* ── Tab Bar ────────────────────────────────────────────── */}
        <nav className={styles.tabBar}>
          <div className={styles.tabScroller}>
            <button className={tabClass("profile")} onClick={() => handleTabChange("profile")}>
              Min Profil
            </button>
            <button className={tabClass("family")} onClick={() => handleTabChange("family")}>
              Familie
              {familyMembers.length > 0 && (
                <span className={styles.tabBadge}>{familyMembers.length}</span>
              )}
            </button>
            {isAdmin && (
              <button className={tabClass("admin")} onClick={() => handleTabChange("admin")}>
                Admin
              </button>
            )}
          </div>
          <button
            className={styles.logoutTabButton}
            onClick={() => signOut(auth)}
            title="Logg ut"
          >
            <FontAwesomeIcon icon={faRightFromBracket} />
          </button>
        </nav>

        {/* ── Profile Tab ────────────────────────────────────────── */}
        {activeTab === "profile" &&
          (isEditMode ? (
            <ProfileForm
              values={userData}
              errors={validationErrors}
              onChange={handleChange}
              onSubmit={handleSubmit}
              onCancel={handleCancel}
              contactMissing={contactMissing}
              feedback={{ message: feedbackMessage, type: feedbackType }}
            />
          ) : (
            <div className={styles.tabContent}>
              <div className={styles.infoSection}>
                {INFO_ROWS.map(({ label, field }) => (
                  <div key={field} className={styles.infoRow}>
                    <span className={styles.infoLabel}>{label}</span>
                    <span className={styles.infoValue}>
                      {userData[field] || "Ikke angitt"}
                    </span>
                  </div>
                ))}
                {user && <GoogleConnectRow user={user} />}
              </div>

              <Button
                className={styles.editButton}
                onClick={() => {
                  setSavedUserData({ ...userData });
                  setIsEditMode(true);
                }}
              >
                Rediger Profil
              </Button>
            </div>
          ))}

        {/* ── Family Tab ────────────────────────────────────────── */}
        {activeTab === "family" && (
          <FamilyTab
            uid={myUid}
            members={familyMembers}
            setMembers={setFamilyMembers}
            contact={accountContact}
          />
        )}

        {/* ── Admin Tab (admins only) ───────────────────────────── */}
        {isAdmin && activeTab === "admin" && (
          <div className={styles.tabContent}>
            <AdminDashboard currentUid={myUid} />
          </div>
        )}
      </div>
    </div>
  );
};

export default MyProfile;
