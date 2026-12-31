import type { MinecraftAccount } from "../types/minecraft";

export function accountDisplayName(account: Pick<MinecraftAccount, "minecraft_username" | "username">): string {
  return account.minecraft_username || account.username;
}

export function isOfflineAccount(account: Pick<MinecraftAccount, "auth_flow">): boolean {
  return account.auth_flow === "Offline";
}
