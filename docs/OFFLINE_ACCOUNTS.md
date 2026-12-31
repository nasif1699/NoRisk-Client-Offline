# Offline Accounts

This fork of the NoRisk Client launcher adds first-class **offline accounts**:
Minecraft accounts that need nothing but a username — no Microsoft account,
no password, no tokens.

This document is the complete reference for the feature: how to use it, how it
works under the hood, what it can and cannot do, and how to troubleshoot it.

**Upstream behavior is unchanged.** Microsoft (and review) accounts work exactly
as before; offline accounts are an additional account type that reuses the same
account list, switching, storage, and launch machinery.

---

## Table of contents

- [1. Quick start](#1-quick-start)
- [2. Username rules](#2-username-rules)
- [3. How the offline UUID is derived](#3-how-the-offline-uuid-is-derived)
- [4. How an offline account is stored](#4-how-an-offline-account-is-stored)
- [5. Creating an account (flow)](#5-creating-an-account-flow)
- [6. Launch flow](#6-launch-flow)
- [7. Feature matrix](#7-feature-matrix)
- [8. Coexistence with Microsoft accounts](#8-coexistence-with-microsoft-accounts)
- [9. Security considerations](#9-security-considerations)
- [10. Compatibility notes](#10-compatibility-notes)
- [11. Code map](#11-code-map)
- [12. Tests](#12-tests)
- [13. Troubleshooting / FAQ](#13-troubleshooting--faq)

---

## 1. Quick start

### From the account dropdown

1. Click your account chip (avatar/name, top right) — or **Add Account** if you are
   signed out.
2. Under the regular **Add Account** button, click **Offline Account**.
3. Enter a username and confirm with **Add Offline Account**.

The new account becomes active immediately and is marked with a small grey
**Offline** badge in the account list.

### From the "Sign in to play" prompt

If you try to launch a profile without any active account, the launcher shows the
sign-in prompt. Below the **Sign in with Microsoft** button there is now a discreet
**Use offline account** link next to **Not now**. Using it opens the same
username form; once the account is added, the launch resumes automatically.

### Switching and removing

Offline accounts behave exactly like Microsoft accounts everywhere else:

- Click one in the account list to make it active.
- Drag to reorder accounts in the Account Manager.
- Choose one per profile under *Profile settings → Preferred account*.
- Remove it with the trash/remove button in the account list.

## 2. Username rules

Offline usernames follow the same rules as real Minecraft names, enforced in both
the UI and the backend:

- 3–16 characters
- ASCII letters, digits, and `_` only

```text
Valid:    Steve, Alex_01, a_b, sixteen_letters__
Invalid:  ab (too short), seventeen_letters (too long),
          "with space", "Jürgen" (non-ASCII), "../x"
```

Names are **not** checked against Mojang in any way — there is no availability
lookup, because an offline name does not reserve anything. Any syntactically valid
name can be added, including the name of an existing premium player.

> **Case matters.** `Steve` and `steve` are *different* offline accounts (they
> derive different UUIDs), matching how vanilla derives offline UUIDs from the
> exact name bytes. On a server, the name is whatever case was used at launch.

## 3. How the offline UUID is derived

Vanilla Minecraft derives the UUID for an offline-mode player as:

```text
UUID.nameUUIDFromBytes("OfflinePlayer:" + username)
```

i.e. the MD5 hash of the UTF-8 bytes of `"OfflinePlayer:<username>"`, with the
version-3 nibble and the IETF variant bits set. This fork implements exactly that:

```rust
pub fn offline_uuid(username: &str) -> Uuid {
    let digest = md5::Md5::digest(format!("OfflinePlayer:{username}").as_bytes());
    let mut bytes = [0u8; 16];
    bytes.copy_from_slice(digest.as_slice());
    bytes[6] = (bytes[6] & 0x0f) | 0x30;   // version 3
    bytes[8] = (bytes[8] & 0x3f) | 0x80;   // IETF variant
    Uuid::from_bytes(bytes)
}
```

Known vectors (covered by tests):

| Username | Offline UUID |
| --- | --- |
| `Notch` | `b50ad385-829d-3141-a216-7e7d7539ba7f` |
| `Steve` | `5627dd98-e6be-3c21-b8a8-e92344183641` |
| `Alex` | `36532b5e-c442-3dbb-a24c-c7e55d0f979a` |

Because the UUID is deterministic, re-adding the same username replaces the
existing offline account instead of creating a duplicate, and the same username
always joins offline servers as the same player (same inventory/position on
servers that key data by UUID).

## 4. How an offline account is stored

Offline accounts use the same `Credentials` record and the same `accounts.json`
storage as every other account (see `src-tauri/src/minecraft/auth/minecraft_auth.rs`):

```rust
pub enum AuthFlow {
    Sisu,      // Microsoft, device/SISU flow          (upstream)
    Direct,    // Microsoft, browser OAuth flow         (upstream)
    Review,    // NoRisk staging review accounts        (upstream)
    Offline,   // Username-only — this fork
}
```

An offline account is stored with:

| Field | Value |
| --- | --- |
| `id` | Derived offline UUID (section 3) |
| `username` | The chosen name |
| `access_token` / `refresh_token` | Empty strings (nothing to refresh, ever) |
| `expires` / `mc_access_token_expires` | `now` / `None` (excluded from staleness checks) |
| `norisk_credentials` | Both modes `None` (no NoRisk sign-in exists) |
| `auth_flow` | `Some(AuthFlow::Offline)` — serialized as `"Offline"` |
| `active` | `true` when added (adding deactivates other accounts, as usual) |

Compatibility:

- Existing upstream `accounts.json` files load unchanged — all new fields are
  optional/defaulted in serde, the same approach upstream used for `Review`.
- An offline account round-trips through save/load with its type intact
  (covered by a test).
- **Downgrade caveat:** an *older* upstream build cannot deserialize
  `auth_flow: "Offline"` and will treat the accounts file as unreadable. If you
  switch back to upstream, remove offline accounts (or the file) first — the
  same caveat applied upstream when the `Review` flow was introduced.

## 5. Creating an account (flow)

```text
UI button ─▶ useOfflineAccountModal() ─▶ OfflineAccountModal (username form)
                                            │
                                            ▼
                              store.addOfflineAccount(username)
                                            │
                                            ▼
                        MinecraftAuthService.addOfflineAccount()
                                            │  Tauri command: add_offline_account
                                            ▼
                              MinecraftAuthStore::add_offline_account()
                                • require_valid_username()
                                • offline_credentials(name, now)
                                • update_or_insert()  (activates, persists)
                                            │
                                            ▼
                        initializeAccounts() → account list + active
                        account refresh, success toast
                        "Account '<name>' added successfully."
```

The modal intentionally mirrors the existing username-setup modal
(`UsernameSetupModal`): same `Modal` shell, `SearchStyleInput`, status line,
and Cancel/submit buttons — so the flow feels native rather than bolted on.
It opens at the `ABOVE_DROPDOWNS` layer (1002) so it renders above the account
dropdown (1001) and above the sign-in prompt when opened from there.

## 6. Launch flow

Launching with an offline account goes through the standard credential
resolution (`resolve_credentials_for_profile` → `get_active_account()` /
`get_account_by_id_with_refresh()`). The only special-casing is that **no token
refresh of any kind is attempted**, via early-exits in:

- `update_norisk_and_microsoft_token()` — returns “nothing changed” immediately.
- `refresh_norisk_token_if_necessary()` / `norisk_token_needs_refresh()` — offline
  accounts never need a NoRisk token refresh.
- `refresh_token()` — `Some(AuthFlow::Offline)` returns the credentials as-is,
  mirroring the existing `Review` arm.
- `mc_token_stale()` — offline accounts are never “stale”.
- `sync_usernames()` — skips offline accounts (no Mojang profile to look up).

The game itself is launched with the derived UUID and username, and an empty
access token — the same shape review accounts already used. For offline play the
client does not contact Mojang session servers, so this is sufficient. The
sandboxed launcher swaps the token for a dummy one exactly as it does for other
accounts.

If a profile selects a NoRisk pack, the pack's mods still load; the launcher
simply does not pass a `-Dnorisk.token` (there is none) and pack asset sync is
skipped for offline accounts instead of failing noisily in a background loop.

## 7. Feature matrix

| Feature | Microsoft account | Offline account |
| --- | --- | --- |
| Launch singleplayer | ✅ | ✅ |
| Join `online-mode=false` servers | ✅ | ✅ |
| Join premium servers | ✅ | ❌ server rejects with “invalid session” (expected) |
| Add/switch/remove/reorder accounts | ✅ | ✅ |
| Per-profile preferred account | ✅ | ✅ |
| Worlds, resource packs, shaders, mods & modpacks | ✅ | ✅ |
| NoRisk pack mods (cached) | ✅ | ✅ (no online token features) |
| NoRisk asset downloads (cosmetics buckets) | ✅ | ❌ skipped — needs a NoRisk token |
| Friends, chat, voice | ✅ | ❌ behaves as signed-out |
| Skins & capes management | ✅ | ❌ needs a premium account |
| Realms & premium multiplayer services | ✅ | ❌ |

## 8. Coexistence with Microsoft accounts

- Both kinds live in one list, in any mixture and order. Exactly one account is
  active at a time, globally — adding either kind activates the new account.
- A premium account and an offline account **can share a display name** (their
  UUIDs differ). The **Offline** badge in the account list distinguishes them.
- Switching accounts never touches the other kind's stored data.
- Token handback files dropped by the in-game client are ignored for offline
  accounts, so a stray handback can never convert one into a half-signed-in
  Microsoft account.

## 9. Security considerations

Read this before using offline accounts on servers you do not fully trust:

- **No authentication exists.** Anyone who knows (or guesses) a username can join
  an offline-mode server with it. There is no password to steal — and none to
  protect you, either.
- **Name ≠ identity.** Do not use a premium player's name expecting ownership,
  staff rights, or protections on offline servers; server-side impersonation is
  trivial there. Whitelist yourself by UUID on servers you administer:
  the UUID is deterministic (section 3), so you can allowlist it in advance.
- **Nothing secret is stored.** Offline accounts have no tokens in
  `accounts.json`; there is nothing for malware/mod leaks to exfiltrate beyond
  the username itself.
- **No Microsoft credentials are prompted for, stored, or proxied** by this flow.

## 10. Compatibility notes

- **Premium servers:** joining one with an offline account fails during login
  (“Invalid session (Try restarting your game)” style errors). This is the
  server correctly refusing an unauthenticated session — switch to a Microsoft
  account for premium servers.
- **Skins:** in-game, offline players use the default Steve/Alex skin unless a
  server/mod provides one. The launcher's skin management remains tied to
  premium sign-in.
- **Local backend overrides** (`NRC_API_BASE`, …) are unaffected; offline
  accounts simply never call those services.

## 11. Code map

Frontend (TypeScript/React):

| File | Role |
| --- | --- |
| `src/components/account/OfflineAccountModal.tsx` | Username form modal + `useOfflineAccountModal()` opener hook |
| `src/components/account/MinecraftAccountManager.tsx` | “Offline Account” buttons (dropdown + manager modal) and the Offline badge |
| `src/components/modals/LoginRequiredModal.tsx` | “Use offline account” link in the launch-time sign-in prompt |
| `src/store/minecraft-auth-store.ts` | `addOfflineAccount()` store action |
| `src/services/minecraft-auth-service.ts` | `addOfflineAccount` Tauri call |
| `src/types/minecraft.ts` | `auth_flow` on `MinecraftAccount` |
| `src/lib/account.ts` | `isOfflineAccount()` helper |
| `src/hooks/useGlobalModal.tsx` | Shared `ABOVE_DROPDOWNS` layer constant |
| `src/i18n/translations/en.json` | `auth.offline.*`, `auth.login_required.offline` strings (other locales fall back to English) |

Backend (Rust):

| File | Role |
| --- | --- |
| `src-tauri/src/minecraft/auth/minecraft_auth.rs` | `AuthFlow::Offline`, `is_offline()`, `offline_uuid()`, `offline_credentials()`, `add_offline_account()`, and the refresh/sync early-exits |
| `src-tauri/src/commands/minecraft_auth_command.rs` | `add_offline_account` Tauri command |
| `src-tauri/src/lib.rs` | Command registration |
| `src-tauri/src/commands/vanilla_cape_command.rs` | Treats offline like review (no capes) |
| `src-tauri/src/commands/permission_commands.rs` | Clears permission cache quietly for offline |
| `src-tauri/src/minecraft/auth/token_handback.rs` | Ignores handbacks for offline accounts |
| `src-tauri/src/minecraft/installer.rs` | Skips pack-config refresh for offline accounts |
| `src-tauri/src/utils/asset_sync.rs` | Skips background asset sync for offline accounts |

## 12. Tests

Rust — `src-tauri/tests/minecraft/offline_account.rs` (run with
`cargo test --test minecraft offline_account` from `src-tauri/`):

- Offline UUIDs match vanilla for `Notch`/`Steve`, are deterministic and case-sensitive.
- Offline credentials carry no tokens and never report stale/needing refresh.
- Save/load round-trip preserves type, id, name and active flag.
- Serialized `auth_flow` is exactly `"Offline"`.
- Generated UUIDs are version 3.

Frontend: `yarn test:ui` (node test runner) plus `tsc --noEmit` type-checking.
Note this repository keeps Rust tests under `src-tauri/tests/` — there is a
guard test (`no_inline_tests`) that fails the suite if `#[test]` appears in `src/`.

## 13. Troubleshooting / FAQ

**“Invalid session” when joining a server**
Expected on premium (`online-mode=true`) servers. Offline accounts can only join
offline-mode servers and singleplayer. Switch to a Microsoft account for premium
servers.

**I picked a name that belongs to a real player. Is that a problem?**
In singleplayer, no. On offline-mode servers, you are that name — including any
data/privileges the server associates with it. Only do this on servers you trust
(or your own).

**Can I change the username later?**
Not in-place (the UUID is derived from the name). Add a new offline account with
the new name and remove the old one — saves keyed by UUID stay with the old name.

**My worlds seem separate per account.**
Correct and expected: worlds/saves are per player identity. A premium account and
an offline account with the same name have different UUIDs and therefore
different per-player data (e.g. advancements, inventory on servers).

**Friends/chat/skins stopped working after switching.**
Those are NoRisk online features tied to a Microsoft sign-in. Switch back to a
Microsoft account to use them; nothing is lost.

**Where is the data stored?**
With all other accounts in the launcher's `accounts.json` (in the launcher data
directory), under `auth_flow: "Offline"`. Deleting the entry or using the remove
button in the UI deletes the account; no credentials exist to clean up.
