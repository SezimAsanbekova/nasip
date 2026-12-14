/**
 * Быстрое создание админа без интерактивного ввода
 * Usage: npx tsx scripts/quick-admin.ts
 */
import "dotenv/config";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  // Параметры админа
  const email = "admin@nasip.kg";
  const password = "Admin123";  // Измените после первого входа!
  const displayName = "Администратор";
  const genderId = 2; // 1 = мужской, 2 = женский

  console.log("Создание администратора...");
  console.log(`E-mail: ${email}`);
  console.log(`Пароль: ${password}`);
  console.log("⚠️  ОБЯЗАТЕЛЬНО смените пароль после первого входа!");

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });

  const passwordHash = await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const role = await prisma.role.findUnique({ where: { code: "admin" }, select: { id: true } });
  
  if (!role) {
    throw new Error("Роль admin не найдена — сначала выполните `npm run db:seed`");
  }

  const user = await prisma.$transaction(async (tx) => {
    const saved = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: { passwordHash, status: "active", passwordChangedAt: new Date() },
          select: { id: true },
        })
      : await tx.user.create({
          data: { 
            email, 
            phone: "+996700000000", // Фиктивный номер
            passwordHash, 
            status: "active", 
            emailVerifiedAt: new Date() 
          },
          select: { id: true },
        });

    await tx.staffProfile.upsert({
      where: { userId: saved.id },
      update: { displayName, genderId },
      create: { userId: saved.id, displayName, genderId },
    });

    const granted = await tx.userRole.findFirst({ 
      where: { userId: saved.id, roleId: role.id, revokedAt: null } 
    });
    
    if (!granted) {
      await tx.userRole.create({ data: { userId: saved.id, roleId: role.id } });
    }

    // Завершаем старые сессии
    await tx.userSession.updateMany({
      where: { userId: saved.id, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "password_changed" },
    });
    
    return saved;
  });

  console.log(`\n✅ Администратор ${email} ${existing ? "обновлён" : "создан"} (id: ${user.id})`);
  console.log("\n📝 Данные для входа:");
  console.log(`   E-mail: ${email}`);
  console.log(`   Пароль: ${password}`);
  console.log(`   URL: http://localhost:3000/ru/admin`);
  console.log("\n⚠️  ВАЖНО: Смените пароль после первого входа!");
}

main()
  .catch((error) => {
    console.error(`❌ Ошибка: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
