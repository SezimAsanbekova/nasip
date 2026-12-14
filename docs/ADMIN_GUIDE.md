# Руководство администратора

## Вход в админку

### Текущие данные для входа

📧 **E-mail:** `admin@nasip.kg`  
🔑 **Пароль:** `Admin123`  
🌐 **URL:** http://localhost:3000/ru/admin

⚠️ **ВАЖНО:** Смените пароль после первого входа!

---

## Создание нового администратора

### Способ 1: Интерактивный (рекомендуется)

```bash
npm run admin:create
```

Скрипт спросит:
1. E-mail администратора
2. Телефон (только для новых пользователей)
3. Пароль (минимум 8 символов, буквы и цифры)
4. Имя для журнала действий
5. Пол сотрудника (м/ж)

### Способ 2: Быстрое создание (для разработки)

```bash
npx tsx scripts/quick-admin.ts
```

Создаст админа с дефолтными данными:
- E-mail: admin@nasip.kg
- Пароль: Admin123

⚠️ Если админ с таким e-mail уже существует, пароль будет сброшен!

---

## Восстановление доступа

### Если забыли пароль

1. **Способ 1:** Запустите быстрое создание
   ```bash
   npx tsx scripts/quick-admin.ts
   ```
   Это обновит пароль существующего админа на `Admin123`

2. **Способ 2:** Используйте интерактивный скрипт
   ```bash
   npm run admin:create
   ```
   Введите тот же e-mail - пароль будет обновлен

### Если забыли e-mail

Посмотрите в базе данных:

```bash
npx prisma studio
```

Откройте таблицу `User` и найдите пользователя с ролью admin.

Или через SQL:
```sql
SELECT u.id, u.email, sp.display_name 
FROM users u
JOIN staff_profiles sp ON sp.user_id = u.id
JOIN user_roles ur ON ur.user_id = u.id
JOIN roles r ON r.id = ur.role_id
WHERE r.code = 'admin' AND ur.revoked_at IS NULL;
```

---

## Смена пароля в админке

1. Войдите в админку
2. Перейдите в **Настройки** → **Мой профиль**
3. Раздел **Безопасность**
4. Введите новый пароль
5. Сохраните

**Требования к паролю:**
- Минимум 8 символов
- Должны быть буквы и цифры
- Рекомендуется использовать спецсимволы

---

## Управление ролями

### Роли в системе

- **admin** - Полный доступ ко всем функциям
- **moderator** - Модерация контента и пользователей
- **wali** - Вали (опекуны)
- **support** - Служба поддержки

### Назначение роли пользователю

Через админку:
1. **Пользователи** → Найдите пользователя
2. **Редактировать** → **Роли**
3. Выберите роль и сохраните

Через базу данных:
```sql
-- Получить ID роли
SELECT id FROM roles WHERE code = 'admin';

-- Назначить роль
INSERT INTO user_roles (user_id, role_id)
VALUES ('user-id-here', 'role-id-here');
```

---

## Telegram уведомления для админов

Для получения кодов входа в Telegram настройте:

1. Создайте бота через [@BotFather](https://t.me/botfather)
2. Получите токен бота
3. Получите свой Telegram ID через [@userinfobot](https://t.me/userinfobot)
4. Добавьте в `system_settings`:

```sql
INSERT INTO system_settings (setting_key, setting_value, description)
VALUES 
  ('ADMIN_TELEGRAM_BOT_TOKEN', 'your-bot-token', 'Токен бота для админов'),
  ('ADMIN_TELEGRAM_USER_ID', 'your-telegram-id', 'Telegram ID администратора');
```

После этого коды входа будут приходить в Telegram вместо (или вместе с) e-mail.

---

## Безопасность

### Рекомендации

✅ Используйте сильные пароли (минимум 12 символов)  
✅ Включите двухфакторную аутентификацию (если доступна)  
✅ Регулярно меняйте пароли (раз в 3 месяца)  
✅ Не сохраняйте пароли в открытом виде  
✅ Используйте менеджер паролей (1Password, LastPass и т.д.)  
✅ Ограничьте доступ к production БД  

### Что делать при компрометации

1. **Немедленно** смените пароль всех админов
2. Проверьте журнал действий на подозрительную активность
3. Завершите все активные сессии:
   ```sql
   UPDATE user_sessions 
   SET revoked_at = NOW(), revoke_reason = 'security_breach'
   WHERE user_id IN (
     SELECT user_id FROM user_roles 
     WHERE role_id = (SELECT id FROM roles WHERE code = 'admin')
   );
   ```
4. Измените ключи API и секреты в `.env`
5. Уведомите команду

---

## Часто задаваемые вопросы

### Q: Сколько админов может быть?
**A:** Неограниченно, но рекомендуется минимизировать количество для безопасности.

### Q: Можно ли удалить админа?
**A:** Да, отзовите роль или деактивируйте пользователя:
```sql
UPDATE user_roles 
SET revoked_at = NOW(), revoke_reason = 'manual_revocation'
WHERE user_id = 'user-id-here' AND role_id = (SELECT id FROM roles WHERE code = 'admin');
```

### Q: Как посмотреть всех админов?
**A:** Через Prisma Studio или SQL:
```sql
SELECT u.email, sp.display_name, ur.granted_at
FROM users u
JOIN staff_profiles sp ON sp.user_id = u.id
JOIN user_roles ur ON ur.user_id = u.id
JOIN roles r ON r.id = ur.role_id
WHERE r.code = 'admin' AND ur.revoked_at IS NULL;
```

### Q: Админ не может войти (код не приходит)
**A:** Проверьте настройки Telegram бота в `system_settings`. Если не настроен - используйте скрипт для сброса пароля и войдите напрямую.

---

## Скрипты для быстрого доступа

Добавьте в `package.json`:

```json
{
  "scripts": {
    "admin:create": "tsx scripts/create-admin.ts",
    "admin:quick": "tsx scripts/quick-admin.ts",
    "admin:list": "tsx scripts/list-admins.ts"
  }
}
```

---

## Production

### Первый вход в production

1. Создайте админа через SSH на сервере:
   ```bash
   cd /path/to/nasip
   npm run admin:create
   ```

2. Используйте **безопасный** пароль (не `Admin123`!)

3. Настройте Telegram уведомления

4. Смените пароль сразу после первого входа

### Резервный доступ

Создайте второго админа на случай блокировки основного:
```bash
npm run admin:create
# E-mail: backup-admin@nasip.kg
```

Сохраните данные в надежном месте (1Password, vault и т.д.).

---

## Полезные ссылки

- Админка: http://localhost:3000/ru/admin
- Prisma Studio: http://localhost:5556
- Документация: `/docs`

---

Дата: 12 декабря 2024  
Версия: 1.0
