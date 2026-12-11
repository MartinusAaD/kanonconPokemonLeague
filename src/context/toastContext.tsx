import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";
import Toast from "../components/Toast/Toast";

type ShowToast = (message: ReactNode) => void;

const ToastContext = createContext<ShowToast | null>(null);

/** One app-wide toast: any page can show a short message without its own state */
export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toast, setToast] = useState<{ id: number; message: ReactNode } | null>(null);

  const showToast = useCallback<ShowToast>((message) => {
    setToast({ id: Date.now(), message });
  }, []);
  const hideToast = useCallback(() => setToast(null), []);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      {toast && (
        // A new key restarts the timer when another message replaces this one
        <Toast key={toast.id} message={toast.message} onClose={hideToast} />
      )}
    </ToastContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = (): ShowToast => {
  const showToast = useContext(ToastContext);
  if (!showToast) throw new Error("useToast must be used inside <ToastProvider>");
  return showToast;
};
