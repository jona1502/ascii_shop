import nextEnv from "@next/env";
import { defineConfig } from "prisma/config";
nextEnv.loadEnvConfig(process.cwd());
export default defineConfig({ schema: "prisma/schema.prisma" });
