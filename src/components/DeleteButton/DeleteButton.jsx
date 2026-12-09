import React, { useState } from "react";
import styles from "./DeleteButton.module.css";
import Button from "../Button/Button";
import ConfirmDialog from "../ConfirmDialog/ConfirmDialog";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTrash } from "@fortawesome/free-solid-svg-icons";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { database } from "../../firestoreConfig";
import { EVENT_RETENTION_DAYS, softDeleteEvent } from "../../utils/eventDeletion";
import { logAdminRemoval, notifyProfessorRemoval } from "../../utils/withdrawals";
import { getAuthContext } from "../../context/authContext";

const DeleteButton = ({
  collectionName,
  id,
  isDocument,
  itemName,
  playerData,
  playerName,
  onDelete,
  moveToRemoved = false,
}) => {
  const [showConfirm, setShowConfirm] = useState(false);
  const { user } = getAuthContext();

  const confirmMessage = isDocument
    ? collectionName === "events"
      ? `Slette "${itemName ?? "eventet"}"? Eventet kan gjenopprettes under "Nylig slettet" i ${EVENT_RETENTION_DAYS} dager.`
      : itemName
      ? `Er du sikker på at du vil slette "${itemName}"?`
      : "Er du sikker på at du vil slette denne?"
    : moveToRemoved
      ? `Er du sikker på at du vil avmelde ${playerName ?? "spelaren"} frå eventet?`
      : `Er du sikker på at du vil fjern ${playerName ?? "spelaren"} permanent frå lista?`;

  const handleDeleteClick = (e) => {
    e.preventDefault();
    setShowConfirm(true);
  };

  const handleConfirm = async () => {
    setShowConfirm(false);

    if (isDocument) {
      try {
        if (collectionName === "events") {
          // Events go to "Nylig slettet" and can be restored for 7 days
          await softDeleteEvent(id);
        } else {
          await deleteDoc(doc(database, collectionName, id));
        }

        if (onDelete) onDelete();
      } catch (error) {
        console.error("Error deleting document", error.message);
      }
    } else {
      try {
        const eventRef = doc(database, collectionName, id);

        // Check all subcollections and remove the player from each
        const subCollections = [
          "activePlayersList",
          "waitListedPlayers",
          "removedPlayers",
        ];
        let fromList = null; // which sign-up list the player was removed from
        let guest = null; // name of a sign-up without Player ID, kept when moved
        for (const sub of subCollections) {
          const subColRef = collection(eventRef, sub);
          const q = query(subColRef, where("playerId", "==", playerData));
          const snapshot = await getDocs(q);

          if (!snapshot.empty && sub !== "removedPlayers" && !fromList) {
            fromList = sub;
          }
          for (const playerDoc of snapshot.docs) {
            guest = guest ?? playerDoc.data().guest ?? null;
            await deleteDoc(doc(subColRef, playerDoc.id));
          }
        }

        // If moveToRemoved, add to the removedPlayers subcollection
        if (moveToRemoved) {
          const removedRef = collection(eventRef, "removedPlayers");
          await addDoc(removedRef, {
            playerId: playerData,
            joinedAt: new Date(),
            removedBy: "admin",
            removedByUid: user?.uid ?? null,
            ...(guest && { guest }),
          });

          // Count it in the withdrawal statistics and tell the professors' Discord
          if (fromList && user) {
            try {
              await logAdminRemoval(id, playerData, fromList, user.uid);
            } catch (logError) {
              console.error("Could not log removal", logError);
            }
            notifyProfessorRemoval(id, playerData, fromList);
          }
        }
      } catch (error) {
        console.error(
          "Error deleting player from subcollection",
          error.message,
        );
      }
    }
  };

  const handleCancel = () => {
    setShowConfirm(false);
  };

  return (
    <>
      <Button className={`${styles.deleteButton}`} onClick={handleDeleteClick}>
        <FontAwesomeIcon icon={faTrash} />
      </Button>
      <ConfirmDialog
        isOpen={showConfirm}
        message={confirmMessage}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        countdownSeconds={collectionName === "events" && isDocument ? 3 : 0}
        danger
      />
    </>
  );
};

export default DeleteButton;
