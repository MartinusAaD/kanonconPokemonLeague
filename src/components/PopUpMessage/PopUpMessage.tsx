
import type { ReactNode } from "react";
import ReactDOM from "react-dom";
import styles from "./PopUpMessage.module.css";
import Button from "../Button/Button";

interface PopUpMessageProps {
  message: ReactNode;
  setShowPopUpMessage: (show: boolean) => void;
}

const PopUpMessage = ({ message, setShowPopUpMessage }: PopUpMessageProps) => {
  return ReactDOM.createPortal(
    <div className={styles.outerWrapper}>
      <div className={styles.popUpMessageContainer}>
        <p className={styles.messageParagraph}>{message}</p>
        <Button
          className={styles.button}
          onClick={() => setShowPopUpMessage(false)}
        >
          Forstått
        </Button>
      </div>
    </div>,
    document.body,
  );
};

export default PopUpMessage;
