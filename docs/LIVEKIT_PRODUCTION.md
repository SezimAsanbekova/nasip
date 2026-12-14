# LiveKit Production Setup для Nasip

## Текущая конфигурация (Development)

Сейчас LiveKit работает локально для разработки:
- URL: `ws://127.0.0.1:7880`
- Доступен только на вашем компьютере
- Нужно запускать вручную при каждой разработке

## Production варианты

### Вариант 1: LiveKit Cloud (Рекомендуется) ⭐

**Преимущества:**
- Готовое решение, не нужно администрировать сервер
- Автоматическое масштабирование
- Глобальная инфраструктура с низкой задержкой
- Мониторинг и аналитика из коробки
- 99.9% uptime SLA

**Шаги:**

1. Создать аккаунт на https://livekit.io/cloud
2. Создать новый проект "Nasip Production"
3. Получить production credentials:
   - API URL (например: `wss://nasip-xxxxxx.livekit.cloud`)
   - API Key
   - API Secret

4. Обновить production `.env`:
   ```bash
   LIVEKIT_URL=wss://nasip-xxxxxx.livekit.cloud
   LIVEKIT_API_KEY=your_production_key
   LIVEKIT_API_SECRET=your_production_secret
   ```

5. Деплой - всё работает автоматически!

**Стоимость:**
- Free tier: 10,000 минут/месяц (для начала)
- Pay-as-you-go: от $0.005 за минуту
- Enterprise: фиксированная цена

**Калькулятор:**
- 1000 звонков по 5 минут = 5000 минут = ~$25/месяц
- Масштабируется автоматически при росте

---

### Вариант 2: Self-hosted на VPS

**Когда имеет смысл:**
- Нужен полный контроль
- Есть DevOps команда
- Специфические требования к безопасности/локации данных

**Требования к серверу:**
- Ubuntu 20.04+ или другая Linux система
- Минимум: 2 CPU, 4GB RAM, 50GB SSD
- Рекомендуется: 4+ CPU, 8GB+ RAM
- Статический IP адрес
- Открытые порты: 443 (HTTPS), 80 (HTTP), 7881 (RTC), 50000-50200 (UDP для медиа)

**Шаги установки:**

1. **Установить Docker на сервере:**
   ```bash
   curl -fsSL https://get.docker.com -o get-docker.sh
   sudo sh get-docker.sh
   ```

2. **Создать `docker-compose.yml`:**
   ```yaml
   version: '3.9'
   services:
     livekit:
       image: livekit/livekit-server:latest
       command: --config /etc/livekit.yaml
       restart: unless-stopped
       ports:
         - "7880:7880"
         - "7881:7881"
         - "50000-50200:50000-50200/udp"
       volumes:
         - ./livekit.yaml:/etc/livekit.yaml
   ```

3. **Создать `livekit.yaml`:**
   ```yaml
   port: 7880
   rtc:
     tcp_port: 7881
     port_range_start: 50000
     port_range_end: 50200
     use_external_ip: true
   keys:
     YOUR_API_KEY: YOUR_API_SECRET
   ```

4. **Настроить SSL с помощью Caddy или Nginx**

5. **Запустить:**
   ```bash
   docker-compose up -d
   ```

**Стоимость:**
- VPS сервер: $10-50/месяц
- Управление сервером: время DevOps
- Мониторинг и бекапы

---

### Вариант 3: Kubernetes (Для высоких нагрузок)

Если планируете тысячи одновременных звонков, LiveKit можно развернуть в Kubernetes.

Документация: https://docs.livekit.io/deploy/

---

## Автозапуск для локальной разработки

Чтобы не запускать LiveKit вручную каждый раз при разработке:

### macOS (launchd)

Создать файл `~/Library/LaunchAgents/io.livekit.server.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>io.livekit.server</string>
    <key>ProgramArguments</key>
    <array>
        <string>/opt/homebrew/bin/livekit-server</string>
        <string>--config</string>
        <string>/Users/sezim/.livekit/nasip.yaml</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/Users/sezim/.livekit/server.log</string>
    <key>StandardErrorPath</key>
    <string>/Users/sezim/.livekit/server.error.log</string>
</dict>
</plist>
```

Команды:
```bash
# Загрузить (запустить)
launchctl load ~/Library/LaunchAgents/io.livekit.server.plist

# Выгрузить (остановить)
launchctl unload ~/Library/LaunchAgents/io.livekit.server.plist

# Перезапустить
launchctl unload ~/Library/LaunchAgents/io.livekit.server.plist
launchctl load ~/Library/LaunchAgents/io.livekit.server.plist
```

### Linux (systemd)

Создать файл `/etc/systemd/system/livekit.service`:

```ini
[Unit]
Description=LiveKit Server
After=network.target

[Service]
Type=simple
User=sezim
ExecStart=/usr/local/bin/livekit-server --config /home/sezim/.livekit/nasip.yaml
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Команды:
```bash
# Включить автозапуск
sudo systemctl enable livekit

# Запустить
sudo systemctl start livekit

# Проверить статус
sudo systemctl status livekit

# Остановить
sudo systemctl stop livekit
```

---

## Рекомендация для Nasip

**Для разработки:**
- Используйте автозапуск через launchd (см. выше)
- Или запускайте вручную, когда работаете с видео

**Для production:**
- **Начните с LiveKit Cloud** - это самый быстрый и надежный способ
- Позже, если будет нужен полный контроль или появятся специфические требования, можно перейти на self-hosted

**При деплое:**
1. Зарегистрируйтесь на livekit.io
2. Создайте production проект
3. Обновите переменные окружения на продакшн сервере
4. Всё работает!

---

## Проверка конфигурации

Код уже настроен правильно - он автоматически проверяет доступность LiveKit:

```typescript
// lib/calls/livekit.ts
export function livekitConfigured() {
  return config() !== null;
}
```

Если переменные окружения не настроены, видеозвонки просто будут недоступны (показывается соответствующее сообщение), но приложение продолжит работать.

---

## Дополнительные ресурсы

- Документация LiveKit: https://docs.livekit.io/
- LiveKit Cloud: https://livekit.io/cloud
- Self-hosted guide: https://docs.livekit.io/deploy/
- Pricing: https://livekit.io/pricing
