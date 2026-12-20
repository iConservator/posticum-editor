import { useEffect, useState } from "react";
import { config, me, session, signOut, type Config, type Repo, type User } from "./github";
import { Login } from "./screens/login";
import { Repos } from "./screens/repos";
import { Workspace } from "./screens/workspace";
import { Brand, Skeleton } from "./ui";
import { UpdateBanner } from "./updater";

export type Account = { login: string; user: User | null; installUrl: string; signOut: () => void };

export default function App() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [login, setLogin] = useState<string | null | undefined>(undefined);
  const [user, setUser] = useState<User | null>(null);
  const [repo, setRepo] = useState<Repo | null>(null);

  useEffect(() => {
    config().then(setCfg);
    session().then(setLogin);
  }, []);

  useEffect(() => {
    setUser(null);
    if (login) me().then(setUser, () => {});
  }, [login]);

  if (!cfg || login === undefined)
    return (
      <div className="grid h-full place-items-center">
        <div className="flex flex-col items-center gap-4 screen-in">
          <Brand />
          <Skeleton className="h-1 w-24" />
        </div>
      </div>
    );

  const account: Account | null = login
    ? {
        login,
        user,
        installUrl: cfg.install_url,
        signOut: () =>
          void signOut().then(() => {
            setRepo(null);
            setLogin(null);
          }),
      }
    : null;

  // key: кожен екран з'являється власною анімацією, а не підмінює вміст попереднього.
  const screen = !account ? "login" : repo ? `repo:${repo.full_name}` : "repos";

  return (
    <div className="flex h-full flex-col">
      <UpdateBanner />
      <div key={screen} className="screen-in min-h-0 flex-1">
        {!account ? (
          <Login ready={cfg.ready} onDone={setLogin} />
        ) : repo ? (
          <Workspace repo={repo} account={account} onBack={() => setRepo(null)} />
        ) : (
          <Repos account={account} onPick={setRepo} />
        )}
      </div>
    </div>
  );
}
