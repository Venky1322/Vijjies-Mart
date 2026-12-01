import { createContext, useContext } from "react";

export const NotificationContext = createContext(null);

export const useNotification = () => {
  const notify = useContext(NotificationContext);
  if (!notify) {
    throw new Error("useNotification must be used within NotificationProvider.");
  }
  return { notify };
};
