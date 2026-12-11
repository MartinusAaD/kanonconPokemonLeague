import { useEffect } from "react";
import type { ReactNode } from "react";
import ReactDOM from "react-dom";
import styles from "./Toast.module.css";

interface ToastProps {
  message: ReactNode;
  onClose: () => void;
  duration?: number;
}

const Toast = ({ message, onClose, duration = 3000 }: ToastProps) => {
  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [duration, onClose]);

  return ReactDOM.createPortal(
    <div className={styles.toast}>{message}</div>,
    document.body
  );
};

export default Toast;
