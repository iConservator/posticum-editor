# Posticum Editor

Частина [Posticum](https://github.com/iConservator/posticum-template): сайт-шаблон [posticum-template](https://github.com/iConservator/posticum-template), розмітка [@posticum/markup](https://github.com/iConservator/posticum-markup).

Програма для Windows і Linux: вхід через GitHub, список дописів вікі, текст із переглядом «як на сайті», створення дописів, сторінок і розділів, публікація одним комітом. Сервер не потрібен: токен GitHub зберігається в сховищі ключів системи (Credential Manager на Windows, Secret Service на Linux) і не потрапляє у вебвікно.

## Розробка

Потрібні Node.js 24+, Rust (stable) і [системні залежності Tauri](https://tauri.app/start/prerequisites/). На Linux ще `libdbus-1-dev`.

    npm install
    npm run tauri dev

Готова програма з ярликом на робочому столі й у меню «Пуск» (Windows):

    npm run app

## Створення й публікація

- Новий розділ, сторінку чи допис додає «+» просто в дереві: впишіть адресу й натисніть `Enter`. Номер допису ставиться сам, а файл уже має заготовку з назвою «Ваша назва».
- Правки в кількох файлах чекають у «Змінах» і зберігаються на комп'ютері до публікації. Між файлами можна вільно переходити.
- Сторінка може бути в кількох розділах: відкрийте її опис і позначте потрібні над текстом. Папка й адреса лишаються ті самі, а картка з'являється в кожному. Сайту потрібен `@posticum/markup` 0.1.2 або новіший.
- «Зміни» публікують вибрані файли **одним комітом**: або всі, або жоден. `Ctrl+S` у редакторі публікує лише відкритий файл, спершу показавши, що саме піде на GitHub.
- **Режим фокусу** (`Ctrl+Shift+F`): перегляд гортається за текстом і підсвічує місце курсора або виділене.
- `Ctrl+Shift+K` відкриває «Зміни». Усі сполучення змінюються в меню профілю, «Гарячі клавіші».
- Якщо файл тим часом змінили на GitHub, програма нічого не перезапише, а запропонує вибрати версію.
- Фото завантажуються одразу, окремим комітом.

## GitHub App (один раз, для власника програми)

1. GitHub → Settings → Developer settings → GitHub Apps → New GitHub App.
   - Homepage URL: сторінка проєкту. Callback URL не потрібен.
   - **Enable Device Flow**: увімкнути.
   - **Expire user authorization tokens**: вимкнути. Оновлення токена вимагає client secret, а в програму, яку роздають людям, секрет класти не можна.
   - Webhook → Active: вимкнути.
   - Repository permissions → **Contents: Read and write**, Metadata: Read-only (ставиться сам).
   - Where can this app be installed: **Any account**.
2. Впишіть Client ID і коротку назву (з адреси `github.com/apps/<назва>`) у `posticum.config.json`:

       { "githubClientId": "Iv23...", "githubAppSlug": "posticum" }

   Значення вшиваються в програму під час збірки, тож після зміни перезберіть її. Змінні середовища `POSTICUM_GITHUB_CLIENT_ID` і `POSTICUM_GITHUB_APP_SLUG` мають перевагу над файлом (так їх задає GitHub Actions).

Користувач входить кодом на github.com/login/device, а кнопкою «Підключити репозиторій» дає програмі доступ лише до обраних репозиторіїв.

## Автооновлення

Оновлення підписуються власним ключем Tauri (це не підпис коду Windows). Ключ офіційних збірок уже вписано в `src-tauri/tauri.conf.json` → `plugins.updater.pubkey`, а адресу оновлень в `plugins.updater.endpoints`.

Для власного форку створіть свій ключ і замініть обидва поля:

    npx tauri signer generate -w ~/.tauri/posticum-editor.key

Секрети репозиторію (Settings → Secrets and variables → Actions):

- `TAURI_SIGNING_PRIVATE_KEY`: вміст файлу ключа (без `.pub`);
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: пароль ключа, якщо він є.

Змінні (вкладка Variables): `POSTICUM_GITHUB_CLIENT_ID` і `POSTICUM_GITHUB_APP_SLUG`, як у `posticum.config.json`.

Сам ключ у git не кладіть: без нього не вийде випустити оновлення, а з ним будь-хто зможе.

Реліз: підніміть `version` у `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` і `package.json`, потім

    git tag v0.1.1
    git push origin v0.1.1

Workflow `.github/workflows/release.yml` збере `.exe` (NSIS), `.AppImage` і `.deb` та створить чернетку релізу з `latest.json`. Після публікації релізу встановлені програми запропонують оновитися. На Linux оновлюється лише AppImage; `.deb` оновлюється вручну.

Підпису коду поки немає: Windows SmartScreen попередить при першому запуску («Докладніше» → «Однаково запустити»).

## Ліцензія

[GPL-3.0](LICENSE)
