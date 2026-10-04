import { lazy, Suspense, useEffect, useState } from "react";
import { OnlineSession } from "./client/OnlineSession";
import { OnlineApp } from "./components/OnlineApp";

// The local bot table is a development tool; production builds never load it.
const LocalGame = import.meta.env.DEV ? lazy(() => import("./components/LocalGame").then((m) => ({ default: m.LocalGame }))) : null;

export function App() {
  const [local, setLocal] = useState(false);
  const [session, setSession] = useState<OnlineSession | null>(null);

  // Created in an effect so StrictMode's double-invocation never leaks a socket.
  useEffect(() => {
    const created = new OnlineSession();
    setSession(created);
    return () => created.dispose();
  }, []);

  if (local && LocalGame) {
    return (
      <Suspense fallback={null}>
        <LocalGame onExit={() => setLocal(false)} />
      </Suspense>
    );
  }
  if (!session) return null;
  return <OnlineApp session={session} onPlayLocal={LocalGame ? () => setLocal(true) : undefined} />;
}
