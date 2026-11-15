# 0x00 SPACE — сайт для подписчиков

Сайт игрового YouTube-канала **@0x00space** (Minecraft, кооп, хорроры, инди).
Backend — FastAPI, Frontend — React (Vite) + Tailwind CSS.

## Структура проекта

```
0x00space/
├── client/                        # Frontend
│   ├── src/
│   │   ├── main.jsx / App.jsx
│   │   ├── index.css              # Tailwind + дизайн-токены
│   │   ├── services/api.js        # API-клиент (VITE_API_BASE_URL)
│   │   ├── lib/
│   │   │   ├── utils.js           # formatDuration, formatViews, cn...
│   │   │   └── socials.js         # ссылки на соцсети
│   │   └── components/
│   │       ├── Navbar.jsx
│   │       ├── HeroSection.jsx
│   │       ├── YouTubeGallery.jsx + VideoCard / VideoCardSkeleton
│   │       ├── ResourcesAndGuides.jsx + ResourceCard / SeedCard / CopyButton
│   │       ├── ApplicationForm.jsx
│   │       ├── Footer.jsx
│   │       └── icons/LogoMark.jsx
│   ├── package.json
│   ├── tailwind.config.js
│   ├── vite.config.js
│   ├── .env.example
│   └── Dockerfile                 # multi-stage build + nginx для статики
├── server/                        # Backend (см. app/ — модели, роутеры, сервисы)
│   ├── requirements.txt
│   ├── .env.example
│   ├── Dockerfile
│   └── seed_data.py
├── docker-compose.yml
└── README.md
```

## Реализованный функционал

### Backend

| Метод | Эндпоинт                | Описание                                                             |
|-------|--------------------------|------------------------------------------------------------------------|
| GET   | `/api/youtube/latest`    | Последние видео/Shorts (кеш 15 мин), включая `duration_seconds`, `view_count` |
| POST  | `/api/applications`      | Заявка подписчика (может быть связана с `event_id`); уведомление в Telegram |
| GET   | `/api/resources`         | Материалы, фильтры `resource_type`/`game_category`, pagination и фильтр по `video_id` |
| GET   | `/api/seeds`             | Сиды миров, pagination и фильтр по `video_id`                           |
| GET   | `/api/events`             | Ивенты, фильтры `game`/`status`, pagination `page`/`limit`             |
| GET   | `/api/health`            | Healthcheck                                                            |
| GET   | `/api/metrics`           | Prometheus-совместимые счётчики HTTP-запросов                          |

Swagger UI: `http://localhost:8000/docs`.

Публичные списки поддерживают server-side pagination. При передаче `page` и
`limit` ответ имеет вид `{items, page, limit, has_next}`; максимальный `limit` —
50. Старые запросы без этих параметров сохраняют legacy-массив для обратной
совместимости.

### Frontend

- **Navbar** — sticky, blur при скролле, мобильное меню.
- **HeroSection** — CTA "Смотреть ролики" / "Подать заявку на ивент".
- **YouTubeGallery** — табы Все / Видео / Shorts, скелетоны загрузки, обработка ошибок API.
- `Button` и `Card` — общие UI primitives с одинаковыми hover/focus/disabled состояниями.
- **ResourcesAndGuides** — вкладки "Материалы" / "Сиды миров", фильтр по играм
  (Все / Minecraft / Кооператив / Хорроры / Другое), кнопка "Скопировать" для сидов и координат.
- В админке у материала или сида можно указать YouTube ID связанных роликов; связи отображаются
  на карточках каталога и возвращаются как рекомендации на странице соответствующего видео.
- **Админка заявок** — поиск и фильтр по статусу, просмотр данных заявки, одобрение, отклонение
  и возврат в очередь новых заявок.
- Ссылки «Подать заявку» у ивентов открывают форму с выбранным событием; количество активных заявок
  видно в списке и карточке события, а заполненная вместимость блокирует новые заявки.
- **ApplicationForm** — валидация на клиенте (ник, контакт, возраст 6–100, идея), выбор игры
  (Minecraft / Phasmophobia / Lethal Company / другая — с полем ввода), состояния успеха/ошибки.
- **Footer** — копирайт и соцсети.
- Опциональный Sentry собирает ошибки рендера, сети и HTTP 5xx с идентификатором окружения/релиза;
  без DSN отправка выключена. Перед отправкой удаляются тексты ошибок, URL и данные запросов,
  cookies, заголовки, user-поля и breadcrumbs.

Полностью адаптивно: mobile → tablet → desktop (проверено на брейкпоинтах Tailwind `sm`/`lg`).

### Установка и офлайн-режим

На production-сайте по HTTPS браузер предлагает установить 0x00 SPACE как приложение.
После первого открытия сайт сохраняет оболочку и посещённые страницы, изображения, а также
последние успешно загруженные данные каталога и метаданные видео и событий. При отсутствии сети
доступны ранее загруженные данные; впервые открываемые страницы требуют подключения к интернету.

Фоны по умолчанию хранятся локально. Для постоянного production-хранилища можно
настроить Cloudflare R2 через S3-совместимый backend; инструкция и ограничения
бесплатного тарифа приведены в [DEPLOYMENT.md](DEPLOYMENT.md).

## Локальный запуск (без Docker)

### 1. Backend

```bash
cd server
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# заполнить YOUTUBE_API_KEY и YOUTUBE_CHANNEL_ID; Telegram-канал указан в client/src/lib/socials.js

python seed_data.py        # опционально: тестовые материалы и сиды
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend

В отдельном терминале:

```bash
cd client
npm install

cp .env.example .env
# по умолчанию VITE_API_BASE_URL=http://localhost:8000/api — подходит для локальной разработки

npm run dev
```

Сайт откроется на `http://localhost:5173`, backend — на `http://localhost:8000`.

### Unit-тесты frontend

```bash
cd client
npm run test:unit
```

### Управление фоном

В `server/.env` задайте отдельный секрет подписи сессий и создайте персональный аккаунт:

```env
ADMIN_SESSION_SECRET=длинная-случайная-строка
```

Из каталога `server` выполните `python -m scripts.manage_admin create <логин>` и задайте пароль в безопасном prompt. Затем откройте `http://localhost:5173/admin`. В админке можно
загрузить JPG/PNG/WebP или живое видео MP4/WebM до 100 МБ, выбрать активный фон
и удалить старые файлы. Форматы `.exe`, `.scr` и обои, требующие отдельной
программы Windows, сайт не запускает — экспортируйте их в MP4/WebM.

## Запуск через Docker Compose (backend + frontend + PostgreSQL)

```bash
cp server/.env.example server/.env   # заполнить YouTube/Telegram ключи
docker compose up --build
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:8000`
- PostgreSQL: `localhost:5432`

## Бесплатный деплой

Пошаговая схема Vercel + Render описана в [DEPLOYMENT.md](DEPLOYMENT.md).

### Переменные окружения frontend

Vercel должен использовать Root Directory `client`; `client/vercel.json` задаёт сборку Vite (`npm run build` и `dist`) и fallback всех SPA-маршрутов на `index.html`.

- `VITE_API_BASE_URL` — публичный URL backend с суффиксом `/api`.
- `VITE_SITE_URL` — канонический URL сайта для metadata (по умолчанию `https://0x00space.vercel.app`).
- `VITE_GA_MEASUREMENT_ID` — необязательно; без него аналитика отключена.

Переменные с префиксом `VITE_` попадают в браузер. Не размещайте в них API-ключи, токены или пароли.

## Как получить ключи

**YouTube Data API v3:**
1. [Google Cloud Console](https://console.cloud.google.com/) → создать проект → включить "YouTube Data API v3".
2. Создать API-ключ в разделе Credentials.
3. Найти `YOUTUBE_CHANNEL_ID` (не handle `@0x00space`, а `UC...`) — например, через
   [commentpicker.com/youtube-channel-id.php](https://commentpicker.com/youtube-channel-id.php).

**Telegram Bot API:**
1. [@BotFather](https://t.me/BotFather) → `/newbot` → получить токен.
2. Узнать `chat_id` через [@userinfobot](https://t.me/userinfobot) (или ID канала/группы для заявок).

## Что дальше

- **Этап 3** — единый Nginx как reverse-proxy перед client (статика) и server (`/api/*`),
  прод-конфигурация docker-compose, HTTPS.
- **На перспективу** — раздел с веб-картой сервера (Dynmap/BlueMap) как iframe-секция;
  админ-панель для модерации заявок и загрузки материалов без прямого доступа к БД.

## Примечания по Best Practices, заложенным в код

**Backend:**
- Кеширование YouTube API (TTL-кеш в памяти) — защита от исчерпания квоты.
- Фоновая отправка в Telegram (`BackgroundTasks`) со своей сессией БД — не блокирует ответ клиенту.
- Pydantic-валидация на входе, явный CORS whitelist вместо `["*"]`.

**Frontend:**
- Единый API-клиент (`services/api.js`) с `ApiError` — все компоненты обрабатывают ошибки одинаково.
- Скелетоны и явные состояния `loading/ready/error/empty` в каждом разделе, а не просто спиннер.
- Валидация формы на клиенте дублирует, но не заменяет серверную — сообщения об ошибках сервера
  показываются пользователю as is.
- Дизайн-токены (цвета, шрифты, свечение) вынесены в `tailwind.config.js`, а не разбросаны по классам.
