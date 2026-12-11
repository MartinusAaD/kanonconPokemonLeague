import { useState } from "react";
import styles from "./DeleteButton.module.css";
import Button from "../Button/Button";
import ConfirmDialog from "../ConfirmDialog/ConfirmDialog";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTrash } from "@fortawesome/free-solid-svg-icons";
import { removePlayerFromEvent } from "../../services/events";
import { deletePlayerDoc } from "../../services/players";
import { EVENT_RETENTION_DAYS, softDeleteEvent } from "../../services/eventDeletion";
import { logAdminRemoval, notifyProfessorRemoval } from "../../services/withdrawals";
import { useAuthContext } from "../../context/authContext";
import { getErrorMessage } from "../../utils/errors";
import type { MouseEvent } from "react";

interface DeleteButtonProps {
  collectionName: string;
  /** The document to delete, or the event to remove a player from */
  id: string;
  /** true: delete the document itself; false: remove `playerData` from the event */
  isDocument?: boolean;
  itemName?: string;
  /** Player ID to remove from the event's lists */
  playerData?: string;
  playerName?: string;
  onDelete?: () => void;
  /** Keep the player in removedPlayers instead of deleting them outright */
  moveToRemoved?: boolean;
}

const DeleteButton = ({
  collectionName,
  id,
  isDocument,
  itemName,
  playerData,
  playerName,
  onDelete,
  moveToRemoved = false,
}: DeleteButtonProps) => {
  const [showConfirm, setShowConfirm] = useState(false);
  const { user } = useAuthContext();

  const confirmMessage = isDocument
    ? collectionName === "events"
      ? `Slette "${itemName ?? "eventet"}"? Eventet kan gjenopprettes under "Nylig slettet" i ${EVENT_RETENTION_DAYS} dager.`
      : itemName
      ? `Er du sikker på at du vil slette "${itemName}"?`
      : "Er du sikker på at du vil slette denne?"
    : moveToRemoved
      ? `Er du sikker på at du vil avmelde ${playerName ?? "spelaren"} frå eventet?`
      : `Er du sikker på at du vil fjern ${playerName ?? "spelaren"} permanent frå lista?`;

  const handleDeleteClick = (e: MouseEvent<HTMLButtonElement>) => {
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
        } else if (collectionName === "players") {
          await deletePlayerDoc(id);
        }

        if (onDelete) onDelete();
      } catch (error) {
        console.error("Error deleting document", getErrorMessage(error));
      }
    } else {
      try {
        if (!playerData) return;
        // Remove the player from every list of the event (kept in removedPlayers if asked)
        const fromList = await removePlayerFromEvent(id, playerData, {
          moveToRemoved,
          removedByUid: user?.uid ?? null,
        });

        if (moveToRemoved) {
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
          getErrorMessage(error),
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
