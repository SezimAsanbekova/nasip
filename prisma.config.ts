import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Нужен только для команд migrate/db; prisma generate работает без БД
    url: process.env.DATABASE_URL ?? "",
  },
});
