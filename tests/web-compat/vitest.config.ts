// 웹 ↔ 데스크탑 호환 시험 — 웹 빌드 뒤에만 돈다(CI web-service). 기본 `npm test`(tests/unit)에는 들어가지 않는다.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/web-compat/**/*.test.ts"],
  },
});
