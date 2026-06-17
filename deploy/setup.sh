#!/bin/bash
set -euo pipefail

# Быстрая установка Docker на Ubuntu 24.04
if ! command -v docker &>/dev/null; then
  echo "==> Установка Docker..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
  echo "    Готово. Если docker без sudo не работает — перелогиньтесь: exit и снова ssh"
fi

APP_DIR="${APP_DIR:-/opt/rivenix}"
cd "$APP_DIR"

if [ ! -f .env ]; then
  SECRET=$(openssl rand -hex 32)
  cat > .env <<EOF
RIVENIX_JWT_SECRET=${SECRET}
RIVENIX_COOKIE_SECURE=false
EOF
  echo "==> Создан .env (COOKIE_SECURE=false — для HTTP по IP)"
fi

echo "==> Сборка и запуск (10–20 мин на 1 vCPU)..."
sudo docker compose up -d --build

echo ""
echo "==> Готово!"
IP=$(curl -s ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
echo "    Сайт: http://${IP}:3000"
echo "    Логи: sudo docker compose logs -f"
