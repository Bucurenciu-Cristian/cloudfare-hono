// ABOUTME: Script to rehash plain text passwords to bcrypt hashes
// ABOUTME: Run this once to migrate existing passwords in the database

import { hashSync } from "bcrypt-edge";

// Known plain text passwords from seed.sql
const passwordMigrations = [
  {
    email: "admin@example.com",
    plainPassword: "admin123",
  },
  {
    email: "user@example.com",
    plainPassword: "user123",
  },
];

function generateHashes() {
  console.log("Generating bcrypt hashes for passwords...\n");

  for (const user of passwordMigrations) {
    const hashedPassword = hashSync(user.plainPassword, 10);
    console.log(`-- ${user.email}`);
    console.log(
      `UPDATE users SET password = '${hashedPassword}' WHERE email = '${user.email}';`,
    );
    console.log();
  }

  console.log("\n✅ Copy the UPDATE statements above and run them via:");
  console.log("   bun wrangler d1 execute edge-app-db --local --command=\"<SQL>\"");
  console.log("   bun wrangler d1 execute edge-app-db --remote --command=\"<SQL>\"");
}

generateHashes();
