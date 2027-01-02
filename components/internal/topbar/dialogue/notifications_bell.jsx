"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { NotificationBell, defaultNavigate } from "@geiger/notify/react";
import { APP_MOUNT } from "@/lib/notifications/types";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { APP_PREFIX } from "@/lib/workspace/base-path";

function announce(notification) {
  toast(notification.title, { description: notification.body || undefined });
}

function reportError(error, scope) {
  if (scope !== "realtime") toast.error(error.message);
}

// Suite notification bell (all Geiger apps) on this app's session client.
export function NotificationsBell() {
  const router = useRouter();
  const [supabase] = useState(() => (isSupabaseConfigured() ? createClient() : null));

  if (!supabase) return null;

  // Links inside Forms stay client-side; other suite apps load through the shared origin.
  const navigate = (url) => {
    if (url.startsWith(`${APP_MOUNT}/`)) router.push(`${APP_PREFIX}${url.slice(APP_MOUNT.length)}`, { scroll: false });
    else defaultNavigate(url);
  };

  return (
    <NotificationBell
      supabase={supabase}
      app="forms"
      className="hidden sm:inline-flex"
      onReceive={announce}
      onError={reportError}
      onNavigate={navigate}
    />
  );
}
