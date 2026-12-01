import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CircleCheck,
  CircleX,
  Info,
  TriangleAlert,
  X,
} from "lucide-react";
import { NotificationContext } from "./useNotification";

const NOTIFICATION_ICONS = {
  success: CircleCheck,
  error: CircleX,
  warning: TriangleAlert,
  info: Info,
};
export const NotificationProvider = ({ children }) => {
  const [notification, setNotification] = useState(null);
  const timerRef = useRef(null);
  const nextIdRef = useRef(0);

  const dismissNotification = useCallback(() => {
    window.clearTimeout(timerRef.current);
    timerRef.current = null;
    setNotification(null);
  }, []);

  const notify = useCallback((message, type = "info") => {
    if (typeof message !== "string" || !message.trim()) {
      throw new TypeError("Notifications require a non-empty message.");
    }

    if (!Object.prototype.hasOwnProperty.call(NOTIFICATION_ICONS, type)) {
      throw new TypeError(`Unsupported notification type: ${type}`);
    }

    window.clearTimeout(timerRef.current);
    setNotification({
      id: ++nextIdRef.current,
      message: message.trim(),
      type,
    });
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setNotification(null);
    }, 3500);
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
    },
    []
  );

  const Icon = notification
    ? NOTIFICATION_ICONS[notification.type]
    : null;

  return (
    <NotificationContext.Provider value={notify}>
      {children}
      {notification && (
        <div className="vm-toast-region">
          <div
            key={notification.id}
            className={`vm-toast vm-toast-${notification.type}`}
            role={notification.type === "error" ? "alert" : "status"}
            aria-live={notification.type === "error" ? "assertive" : "polite"}
            aria-atomic="true"
          >
            <Icon className="vm-toast-icon" size={21} aria-hidden="true" />
            <p>{notification.message}</p>
            <button
              type="button"
              className="vm-toast-close"
              aria-label="Dismiss notification"
              onClick={dismissNotification}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </NotificationContext.Provider>
  );
};
