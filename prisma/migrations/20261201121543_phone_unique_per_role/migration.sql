/*
  Warnings:

  - A unique constraint covering the columns `[phone,role]` on the table `user` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "user_phone_key";

-- CreateIndex
CREATE UNIQUE INDEX "user_phone_role_key" ON "user"("phone", "role");
