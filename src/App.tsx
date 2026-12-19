import { useEffect, useState } from "react";
import { config, session, signOut, type Config, type Repo } from "./github";
import { Login } from "./screens/login";
import { Repos } from "./screens/repos";
import { Workspace } from "./screens/workspace";
import { UpdateBanner } from "./updater";

export default function App() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [login, setLogin] = useState<string | null | undefined>(undefined);
  const [repo, setRepo] = useState<Repo | null>(null);

  useEffect(() => {
    config().then(setCfg);
    session().then(setLogin);
  }, []);

  if (!cfg || login === undefined) return null;

  return (
    <div className="flex h-full flex-col">
      <UpdateBanner />
      <div className="min-h-0 flex-1">
        {!login ? (
          <Login ready={cfg.ready} onDone={setLogin} />
        ) : repo ? (
          <Workspace repo={repo} login={login} onBack={() => setRepo(null)} />
        ) : (
          <>
            <Repos installUrl={cfg.install_url} onPick={setRepo} />
            <p className="pb-6 text-center text-sm text-mute">
              Ви увійшли як {login}.{" "}
              <button type="button" className="underline" onClick={() => signOut().then(() => setLogin(null))}>
                Вийти
              </button>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
