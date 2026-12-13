import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { notificationsApi } from '../api/profile';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  type: 'leave' | 'od' | 'attendance' | 'system' | string;
  unread: boolean;
  link: string;
}

interface NotificationsContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  refresh: () => Promise<void>;
  markAllAsRead: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export const NotificationsProvider: React.FC<{
  enabled: boolean;
  authKey: string;
  children: React.ReactNode;
}> = ({ enabled, authKey, children }) => {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setNotifications([]);
      return;
    }
    if (inFlightRef.current) {
      return inFlightRef.current;
    }
    setLoading(true);
    const req = notificationsApi
      .getNotifications()
      .then((data) => {
        const mapped: AppNotification[] = (data || []).map((n: any) => ({
          id: String(n.id),
          title: n.title,
          message: n.message,
          time: n.time,
          type: n.type || 'system',
          unread: Boolean(n.unread),
          link: n.link || (n.type === 'leave' ? '/my-leaves' : n.type === 'od' ? '/my-ods' : '/notifications'),
        }));
        setNotifications(mapped);
      })
      .catch((err) => {
        console.error('Failed to load notifications:', err);
      })
      .finally(() => {
        setLoading(false);
        inFlightRef.current = null;
      });
    inFlightRef.current = req;
    return req;
  }, [enabled]);

  useEffect(() => {
    if (enabled) {
      void refresh();
    } else {
      setNotifications([]);
    }
  }, [enabled, authKey, refresh]);

  const markAllAsRead = useCallback(async () => {
    try {
      await notificationsApi.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    } catch (err) {
      console.error('Failed to mark notifications read:', err);
    }
  }, []);

  const unreadCount = notifications.filter((n) => n.unread).length;

  return (
    <NotificationsContext.Provider
      value={{ notifications, unreadCount, loading, refresh, markAllAsRead }}
    >
      {children}
    </NotificationsContext.Provider>
  );
};

export function useNotifications(): NotificationsContextValue | null {
  return useContext(NotificationsContext);
}
