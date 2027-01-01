import { useEffect, useState } from "react";
import { ensureServerAwake, onServerWaking } from "@/lib/serverWake";

/** Tells the user why the app is waiting while a sleeping backend starts. */
export function ServerWakeNotice() {
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    const unsubscribe = onServerWaking(setWaking);
    // Start waking the server right away, while the user is still typing their password.
    void ensureServerAwake();
    return unsubscribe;
  }, []);

  return (
    <div role="status">
      {waking && (
        <p className="server-wake-notice">Despertando el servidor. Puede tardar hasta un minuto.</p>
      )}
    </div>
  );
}
