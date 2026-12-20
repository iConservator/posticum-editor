import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useRef, useState } from "react";
import { devicePoll, deviceStart, type DeviceCode } from "../github";
import { Brand, Icon, useVersion } from "../ui";

/** Вхід через GitHub Device Flow: код показується тут, підтвердження відбувається на github.com. */
export function Login({ ready, onDone }: { ready: boolean; onDone: (login: string) => void }) {
  const [code, setCode] = useState<DeviceCode | null>(null);
  const [error, setError] = useState("");
  const stop = useRef(false);
  const version = useVersion();

  useEffect(() => () => void (stop.current = true), []);

  async function start() {
    setError("");
    try {
      const c = await deviceStart();
      setCode(c);
      await navigator.clipboard.writeText(c.user_code).catch(() => {});
      await openUrl(c.verification_uri);
      let wait = c.interval;
      const until = Date.now() + c.expires_in * 1000;
      stop.current = false;
      while (!stop.current && Date.now() < until) {
        await new Promise((r) => setTimeout(r, wait * 1000));
        const p = await devicePoll(c.device_code);
        if (p.status === "done") return onDone(p.login);
        if (p.status === "slow_down") wait = p.interval;
        if (p.status === "denied") throw new Error("Вхід скасовано на GitHub");
        if (p.status === "expired") break;
      }
      if (!stop.current) throw new Error("Код застарів, спробуйте ще раз");
    } catch (e) {
      setCode(null);
      setError(String(e instanceof Error ? e.message : e));
    }
  }

  return (
    <main className="grid h-full place-items-center p-8">
      <div className="w-full max-w-sm text-center">
        <div className="mb-6 flex justify-center rise"><Brand /></div>
        <h1 className="text-3xl font-semibold tracking-tight rise" style={{ "--i": 1 } as React.CSSProperties}>Ваша вікі на GitHub</h1>
        <p className="mt-3 text-mute rise" style={{ "--i": 2 } as React.CSSProperties}>Пишіть і публікуйте дописи своєї вікі прямо в репозиторії на GitHub.</p>
        {!ready ? (
          <p className="mt-8 rounded-lg border border-mark p-4 text-sm text-mark">
            Не вказано Client ID GitHub App. Впишіть його в apps/editor/posticum.config.json (githubClientId) і перезберіть програму.
          </p>
        ) : code ? (
          <div className="card mt-8 p-6 fade-in">
            <p className="text-sm text-mute">Введіть цей код на сторінці GitHub, що відкрилася (він уже скопійований):</p>
            <p className="mt-3 font-mono text-3xl font-semibold tracking-widest select-all">{code.user_code}</p>
            <button type="button" className="btn mt-5" onClick={() => openUrl(code.verification_uri)}>
              Відкрити GitHub ще раз
            </button>
            <p className="mt-4 flex items-center justify-center gap-2 text-sm text-mute"><span className="spin" /> Чекаю на підтвердження…</p>
          </div>
        ) : (
          <button type="button" className="btn btn-primary btn-lg mt-8 rise" style={{ "--i": 3 } as React.CSSProperties} onClick={start}>
            <Icon name="key" /> Увійти через GitHub
          </button>
        )}
        {error && <p className="mt-4 text-sm text-mark">{error}</p>}
        <p className="mt-10 text-xs text-mute">Posticum Editor {version && `v${version}`}</p>
      </div>
    </main>
  );
}
