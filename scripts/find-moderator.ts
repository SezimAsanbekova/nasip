/**
 * Найти всех модераторов в системе
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  console.log("🔍 Поиск модераторов...\n");

  const moderators = await prisma.user.findMany({
    where: {
      roles: {
        some: {
          role: { code: "moderator" },
          revokedAt: null
        }
      }
    },
    select: {
      id: true,
      email: true,
      phone: true,
      status: true,
      createdAt: true,
      staffProfile: {
        select: {
          displayName: true,
          genderId: true
        }
      },
      roles: {
        where: {
          role: { code: "moderator" },
          revokedAt: null
        },
        select: {
          grantedAt: true
        }
      }
    }
  });

  if (moderators.length === 0) {
    console.log("❌ Модераторы не найдены");
    console.log("\nСоздайте модератора:");
    console.log("   npx tsx scripts/create-moderator.ts");
    return;
  }

  console.log(`✅ Найдено модераторов: ${moderators.length}\n`);
  console.log("═".repeat(70));

  moderators.forEach((mod, index) => {
    console.log(`\n📋 Модератор #${index + 1}`);
    console.log("─".repeat(70));
    console.log(`   ID:        ${mod.id}`);
    console.log(`   E-mail:    ${mod.email}`);
    console.log(`   Телефон:   ${mod.phone || "не указан"}`);
    console.log(`   Имя:       ${mod.staffProfile?.displayName || "не указано"}`);
    console.log(`   Пол:       ${mod.staffProfile?.genderId === 1 ? "Мужской" : mod.staffProfile?.genderId === 2 ? "Женский" : "не указан"}`);
    console.log(`   Статус:    ${mod.status}`);
    console.log(`   Создан:    ${mod.createdAt.toLocaleDateString("ru-RU")}`);
    console.log(`   Роль дана: ${mod.roles[0]?.grantedAt.toLocaleDateString("ru-RU")}`);
  });

  console.log("\n" + "═".repeat(70));
  console.log("\n📝 Для входа в админку:");
  console.log("   URL:    http://localhost:3000/ru/admin");
  console.log("   E-mail: (один из указанных выше)");
  console.log("   Пароль: (если забыли - сбросьте через скрипт)");
  
  console.log("\n🔄 Сбросить пароль модератора:");
  console.log("   npx tsx scripts/reset-password.ts <email>");
}

main()
  .catch((error) => {
    console.error(`❌ Ошибка: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
