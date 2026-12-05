/**
 * Создание (или повышение до) администратора: `npm run admin:create`.
 * Существующему пользователю с тем же e-mail задаётся новый пароль и выдаётся роль admin.
 */
import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const rl = createInterface({ input: process.stdin, output: process.stdout });

/** Ввод пароля без отображения символов. */
function askHidden(question: string): Promise<string> {
  const output = process.stdout as NodeJS.WriteStream & { _muted?: boolean };
  const write = output.write.bind(output);
  return new Promise((resolve) => {
    write(question);
    let muted = true;
    output.write = ((chunk: string | Uint8Array, ...args: unknown[]) =>
      muted ? true : write(chunk, ...(args as []))) as typeof output.write;
    rl.question("").then((answer) => {
      muted = false;
      output.write = write;
      write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  const email = (await rl.question("E-mail администратора: ")).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Некорректный e-mail");

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });

  let phone = "";
  if (!existing) {
    phone = (await rl.question("Телефон в формате +996XXXXXXXXX: ")).replace(/[\s()-]/g, "");
    if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) throw new Error("Телефон должен быть в формате E.164, например +996700123456");
  }

  const password = await askHidden("Пароль (минимум 8 символов, буквы и цифры): ");
  if (password.length < 8 || !/[A-Za-zА-Яа-яЁё]/.test(password) || !/\d/.test(password)) {
    throw new Error("Пароль: минимум 8 символов, буквы и цифры");
  }
  if ((await askHidden("Повторите пароль: ")) !== password) throw new Error("Пароли не совпадают");

  const displayName = (await rl.question("Имя для журнала действий (например, «Сезим А.»): ")).trim();
  if (displayName.length < 2 || displayName.length > 100) throw new Error("Имя: от 2 до 100 символов");
  // Нужен для правила ТЗ: фото и документы женщин проверяют только женщины
  const genderAnswer = (await rl.question("Пол сотрудника (м/ж): ")).trim().toLowerCase();
  const genderId = ["м", "m"].includes(genderAnswer) ? 1 : ["ж", "f", "w"].includes(genderAnswer) ? 2 : null;
  if (!genderId) throw new Error("Укажите «м» или «ж»");

  const passwordHash = await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const role = await prisma.role.findUnique({ where: { code: "admin" }, select: { id: true } });
  if (!role) throw new Error("Роль admin не найдена — сначала выполните `npm run db:seed`");

  const user = await prisma.$transaction(async (tx) => {
    const saved = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: { passwordHash, status: "active", passwordChangedAt: new Date() },
          select: { id: true },
        })
      : await tx.user.create({
          data: { email, phone, passwordHash, status: "active", emailVerifiedAt: new Date() },
          select: { id: true },
        });

    await tx.staffProfile.upsert({
      where: { userId: saved.id },
      update: { displayName, genderId },
      create: { userId: saved.id, displayName, genderId },
    });

    const granted = await tx.userRole.findFirst({ where: { userId: saved.id, roleId: role.id, revokedAt: null } });
    if (!granted) await tx.userRole.create({ data: { userId: saved.id, roleId: role.id } });

    // Смена пароля завершает все старые сессии (ТЗ 3.3)
    await tx.userSession.updateMany({
      where: { userId: saved.id, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "password_changed" },
    });
    return saved;
  });

  const telegram = await prisma.systemSetting.findMany({
    where: { settingKey: { in: ["ADMIN_TELEGRAM_BOT_TOKEN", "ADMIN_TELEGRAM_USER_ID"] } },
    select: { settingKey: true, settingValue: true },
  });
  const configured = telegram.filter((s) => s.settingValue !== "" && s.settingValue !== null).length === 2;

  console.log(`\n✓ Администратор ${email} ${existing ? "обновлён" : "создан"} (id ${user.id})`);
  if (!configured) {
    console.log("! Заполните ADMIN_TELEGRAM_BOT_TOKEN и ADMIN_TELEGRAM_USER_ID в system_settings — без них код входа не отправится.");
  }
}

main()
  .catch((error) => {
    console.error(`✗ ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    rl.close();
    await prisma.$disconnect();
  });
