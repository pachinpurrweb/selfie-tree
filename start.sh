#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -e .env ]; then
    echo 'Настройки уже есть. Для повторного запуска используйте sudo docker compose up -d --build'
    exit 1
fi
printf 'Вставьте публичный IPv4 сервера из панели хостинга и нажмите Enter: '
read -r ip
python3 - "$ip" <<'PY'
import ipaddress,sys
try:
    ip=ipaddress.IPv4Address(sys.argv[1])
    if not ip.is_global or ip.is_multicast or ip.is_reserved: raise ValueError()
except ValueError:
    sys.exit('Нужен публичный IPv4 из панели сервера.')
PY
if [ "$(id -u)" != 0 ]; then echo 'Запустите sudo sh start.sh'; exit 1; fi
listeners=$(ss -H -ltn '( sport = :80 or sport = :443 )')
if [ -n "$listeners" ]; then echo 'Порт 80 или 443 занят. Существующий сайт не изменён.'; exit 1; fi
if ! command -v docker >/dev/null; then
    . /etc/os-release
    if [ "$ID:$VERSION_ID" != ubuntu:24.04 ]; then echo 'Сначала установите Docker с Compose v2.'; exit 1; fi
    apt-get update
    apt-get install -y docker.io docker-compose-v2
    systemctl enable --now docker
fi
docker compose version
docker info >/dev/null
(umask 077; set -C; printf 'SERVER_IP=%s\n' "$ip" > .env)
docker compose up -d --build
echo 'Сертификат HTTPS может готовиться несколько минут.'
docker compose exec -T tree node fir.js link
