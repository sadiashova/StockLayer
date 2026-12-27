import { execSync } from "node:child_process";

/** Empties and re-seeds the TEST database before the browser tests start. */
export default function globalSetup(): void {
  execSync("npm run test:db:prepare -w @stocklayer/api", { cwd: "../..", stdio: "inherit" });
}
