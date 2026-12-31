import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig({
  input: "http://localhost:5277/openapi/v1.json",
  output: "src/api/generated",
  plugins: ["@hey-api/typescript"],
});
