# Rivenix

Веб-приложение для учёта финансов компании / ИП. Доступно через браузер, разворачивается на VPS.

## Стек Loca

- **React 19 + TypeScript + Vite** — фронтенд
- **Axum (Rust)** — HTTP API
- **SQLite (rusqlite)** — база данных на сервере
- **Zustand** — UI-состояние
- **TanStack Query** — кэширование и запросы данных
- **Shadcn/ui + Tailwind CSS + Radix UI** — интерфейс
- **Recharts** — графики
- **bcrypt + JWT (cookie)** — авторизация

> Десктопная версия (Tauri) по-прежнему в папке `src-tauri/`, но основной режим — веб.

## Возможности

- Регистрация и вход (у каждого пользователя — свои данные)
- Интерактивный календарь (месяц / год) с цветовой индикацией
- Записи доходов и расходов с категориями
- Редактирование и удаление с подтверждением для прошлых дат
- Статистика по неделям, месяцам, годам и категориям
- Аналитика: линейный, столбчатый и круговой графики
- Экспорт в CSV и PDF
- Поиск по записям
- Профили клиентов/контактов с привязкой к записям
- Тёмная / светлая тема
- Горячие клавиши

## Локальная разработка (веб)

Требования: [Node.js](https://nodejs.org/) 18+, [Rust](https://rustup.rs/)

```bash
npm install

# Терминал 1 — API-сервер (порт 3000)
npm run dev:server

# Терминал 2 — фронтенд (порт 1420, прокси /api → :3000)
npm run dev
```

Откройте http://localhost:1420

Переменные окружения для сервера — см. `server/.env.example`.

## Деплой на VPS (Senko Digital и др.)

### Вариант 1: Docker (рекомендуется)

```bash
# На сервере
git clone <ваш-репозиторий> rivenix && cd rivenix

# Создайте .env в корне проекта
echo "RIVENIX_JWT_SECRET=$(openssl rand -hex 32)" > .env
echo "RIVENIX_COOKIE_SECURE=true" >> .env

docker compose up -d --build
```

Приложение слушает порт **3000** (фронтенд + API в одном процессе).

### Вариант 2: без Docker

```bash
npm install && npm run build
cd server && cargo build --release

export RIVENIX_JWT_SECRET="длинный-случайный-секрет"
export RIVENIX_DB_PATH="/var/lib/rivenix/rivenix.db"
export RIVENIX_STATIC_DIR="../dist"
export RIVENIX_PORT=3000
export RIVENIX_COOKIE_SECURE=true

./target/release/rivenix-server
```

### Nginx + HTTPS

Пример конфигурации — `deploy/nginx.conf`. После настройки SSL (certbot):

```bash
sudo certbot --nginx -d rivenix.ваш-домен.ru
```

Убедитесь, что `RIVENIX_COOKIE_SECURE=true` при работе через HTTPS.

### Рекомендуемый VPS

Для 10–30 пользователей достаточно **2 vCPU / 2–4 GB RAM** (например, DE-EPYC-1 на Senko Digital).

## Десктопная версия (опционально)

```bash
npx tauri icon app-icon.png   # если нет иконок
npm run tauri:dev
npm run tauri:build
```

## Горячие клавиши

| Комбинация | Действие |
|------------|----------|
| `Ctrl/Cmd + N` | Новая запись |
| `Ctrl/Cmd + 1` | Календарь |
| `Ctrl/Cmd + 2` | Статистика |
| `Ctrl/Cmd + 3` | Аналитика |
| `Ctrl/Cmd + 4` | Поиск |
| `Ctrl/Cmd + 5` | Профили |
| `Ctrl/Cmd + 6` | Настройки |

## Структура проекта

```
Rivenix/
├── src/                    # React-фронтенд
│   ├── db/api.ts           # HTTP-клиент (/api)
│   ├── pages/              # Страницы
│   └── components/         # UI
├── server/                 # Axum API + SQLite
│   └── src/
│       ├── main.rs         # Маршруты REST
│       ├── db.rs           # Бизнес-логика и SQL
│       └── models.rs
├── deploy/nginx.conf       # Пример для reverse proxy
├── Dockerfile
├── docker-compose.yml
└── src-tauri/              # Десктоп (опционально)
```

## База данных

В веб-режиме SQLite хранится на сервере (путь задаётся `RIVENIX_DB_PATH`, по умолчанию `./data/rivenix.db`). В Docker данные в volume `rivenix_data`.

## Лицензия

MIT
