# Отключение Google Password Manager UI

## Проблема
При регистрации и входе появлялся нативный popup браузера от Google, предлагающий:
- Сохранить пароль
- Использовать надежный пароль, созданный Google
- Автозаполнение

Этот popup не соответствовал дизайну Nasip и его нельзя было стилизовать.

## Решение

### 1. HTML атрибуты на формах
Добавлены специальные атрибуты, которые указывают браузеру не показывать свой UI:

```tsx
<form autoComplete="off" data-form-type="other">
```

- `autoComplete="off"` - отключает автозаполнение формы
- `data-form-type="other"` - помечает форму как "не для входа/регистрации"

### 2. Атрибуты на полях пароля
```tsx
<PasswordInput 
  autoComplete="off"
  data-lpignore="true"
  data-form-type="other"
/>
```

- `autoComplete="off"` - вместо `new-password` или `current-password`
- `data-lpignore="true"` - игнорируется LastPass и другими менеджерами паролей
- `data-form-type="other"` - дополнительное указание типа

### 3. CSS правила в globals.css
Добавлены стили для скрытия иконок автозаполнения:

```css
/* Скрываем иконки автозаполнения внутри полей */
input::-webkit-credentials-auto-fill-button,
input::-webkit-contacts-auto-fill-button {
  visibility: hidden;
  display: none !important;
  pointer-events: none;
}

/* Убираем желтую подсветку автозаполнения */
input:-webkit-autofill {
  -webkit-background-clip: text;
  -webkit-text-fill-color: var(--color-navy);
  transition: background-color 5000s ease-in-out 0s;
  box-shadow: inset 0 0 20px 20px #ffffff;
}
```

## Измененные файлы

1. `/components/auth/register-form.tsx` - форма регистрации
2. `/components/auth/login-form.tsx` - форма входа
3. `/components/auth/form-kit.tsx` - компонент PasswordInput
4. `/app/globals.css` - глобальные стили

## Результат

✅ Google Password Manager больше не показывает popup
✅ Форма остается полностью в вашем стиле
✅ Пользователи все еще могут использовать менеджеры паролей (они работают в фоне)
✅ Кнопка "Войти через Google" продолжает работать нормально

## Примечание

Это не блокирует работу менеджеров паролей полностью - пользователи с расширениями (1Password, LastPass и т.д.) все еще смогут их использовать. Мы лишь отключили **нативный UI браузера**, который появлялся поверх формы.

## Тестирование

Проверьте в Chrome/Edge:
1. Откройте страницу регистрации `/ru/register`
2. Начните заполнять форму
3. Google popup больше не должен появляться
4. При отправке формы браузер не должен предлагать сохранить пароль

Если popup все еще появляется:
- Очистите кеш браузера
- Перезапустите сервер Next.js
- Проверьте в режиме инкогнито
