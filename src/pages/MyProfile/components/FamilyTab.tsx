import { useState } from "react";
import styles from "../MyProfile.module.css";
import Button from "../../../components/Button/Button";
import ConfirmDialog from "../../../components/ConfirmDialog/ConfirmDialog";
import FamilyMemberForm from "../../../components/FamilyMemberForm/FamilyMemberForm";
import { removeFamilyMember, saveFamilyMember } from "../../../services/profile";
import { getErrorMessage } from "../../../utils/errors";
import type { Dispatch, SetStateAction } from "react";
import type { FamilyMemberSave } from "../../../components/FamilyMemberForm/FamilyMemberForm";
import type { Contact, FamilyMember } from "../../../types";

interface FamilyTabProps {
  uid: string;
  members: FamilyMember[];
  setMembers: Dispatch<SetStateAction<FamilyMember[]>>;
  /** The account holder's contact info, or null while it is incomplete */
  contact: Contact | null;
}

/** "Familie" tab: list, add, edit and delete family members */
const FamilyTab = ({ uid, members, setMembers, contact }: FamilyTabProps) => {
  const [showForm, setShowForm] = useState(false);
  const [editingMember, setEditingMember] = useState<FamilyMember | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [memberToDelete, setMemberToDelete] = useState<FamilyMember | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const openForm = (member: FamilyMember | null) => {
    setEditingMember(member);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingMember(null);
  };

  const handleSave = async ({ firstName, lastName, playerId, birthYear }: FamilyMemberSave) => {
    const data = { firstName, lastName, playerId, birthYear };
    setIsSaving(true);
    try {
      const memberId = await saveFamilyMember({ uid, existing: editingMember, data, contact });
      setMembers((prev) =>
        editingMember
          ? prev.map((m) => (m.id === memberId ? { ...m, ...data } : m))
          : [...prev, { id: memberId, ...data }],
      );
      closeForm();
    } catch (error) {
      console.error(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!memberToDelete) return;
    const member = memberToDelete;
    setMemberToDelete(null);
    setIsDeleting(true);
    try {
      await removeFamilyMember(uid, member);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
    } catch (error) {
      console.error(getErrorMessage(error));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className={styles.tabContent}>
      {showForm ? (
        <FamilyMemberForm
          initialData={editingMember}
          currentUid={uid}
          onSave={handleSave}
          onCancel={closeForm}
          isSaving={isSaving}
        />
      ) : (
        <>
          <div className={styles.familySectionHeader}>
            <Button className={styles.addFamilyButton} onClick={() => openForm(null)}>
              + Legg til familiemedlem
            </Button>
          </div>

          {members.length === 0 ? (
            <p className={styles.emptyFamilyText}>
              Ingen familiemedlemmer lagt til enda.
            </p>
          ) : (
            <ul className={styles.familyList}>
              {members.map((member) => (
                <li key={member.id} className={styles.familyListItem}>
                  <div className={styles.familyMemberInfo}>
                    <p className={styles.familyMemberName}>
                      {member.firstName} {member.lastName}
                    </p>
                    <p className={styles.familyMemberDetails}>
                      ID: {member.playerId} · Født: {member.birthYear}
                    </p>
                  </div>
                  <div className={styles.familyMemberActions}>
                    <button
                      className={styles.familyEditBtn}
                      onClick={() => openForm(member)}
                    >
                      Rediger
                    </button>
                    <button
                      className={styles.familyDeleteBtn}
                      onClick={() => setMemberToDelete(member)}
                      disabled={isDeleting}
                    >
                      {isDeleting ? "Sletter..." : "Slett"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={memberToDelete !== null}
        message={`Vil du slette ${memberToDelete?.firstName} ${memberToDelete?.lastName} fra familien din?`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setMemberToDelete(null)}
      />
    </div>
  );
};

export default FamilyTab;
