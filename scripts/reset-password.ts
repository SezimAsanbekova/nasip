/**
 * Сброс пароля пользователя (admin, moderator и т.д.)
 * Usage: npx tsx scripts/reset-password.ts <email> [new-password]
 */
import "dotenv/config";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  const email = process.argv[2];
  const newPassword = process.argv[3] || "NewPassword123";

  if (!email) {
    console.log("❌ Укажите e-mail пользователя");
    console.log("\nИспользование:");
    console.log("   npx tsx scripts/reset-password.ts <email> [new-password]");
    console.log("\nПример:");
    console.log("   npx tsx scripts/reset-password.ts moderator@nasip.kg");
    console.log("   npx tsx scripts/reset-password.ts admin@nasip.kg MyNewPass123");
    process.exit(1);
  }

  console.log(`🔄 Сброс пароля для: ${email}`);
  console.log(`🔑 Новый пароль: ${newPassword}`);
  console.log("");

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      staffProfile: {
        select: { displayName: true }
      },
      roles: {
        where: { revokedAt: null },
        select: {
          role: {
            select: { code: true, name: true }
          }
        }
      }
    }
  });

  if (!user) {
    console.log(`❌ Пользователь с e-mail ${email} не найден`);
    process.exit(1);
  }

  console.log("📋 Найден пользователь:");
  console.log(`   Имя: ${user.staffProfile?.displayName || "—"}`);
  console.log(`   Роли: ${user.roles.map(r => r.role.name).join(", ") || "нет ролей"}`);
  console.log("");

  const passwordHash = await hash(newPassword, { 
    memoryCost: 19456, 
    timeCost: 2, 
    parallelism: 1 
  });

  await prisma.$transaction(async (tx) => {
    // Обновляем пароль
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordChangedAt: new Date()
      }
    });

    // Завершаем все активные сессии
    await tx.userSession.updateMany({
      where: {
        userId: user.id,
        revokedAt: null
      },
      data: {
        revokedAt: new Date(),
        revokeReason: "password_changed"
      }
    });
  });

  console.log("✅ Пароль успешно сброшен!");
  console.log("");
  console.log("📝 Новые данные для входа:");
  console.log(`   E-mail: ${email}`);
  console.log(`   Пароль: ${newPassword}`);
  console.log(`   URL: http://localhost:3000/ru/admin`);
  console.log("");
  console.log("⚠️  ВАЖНО: Смените пароль после входа!");
}

main()
  .catch((error) => {
    console.error(`❌ Ошибка: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
