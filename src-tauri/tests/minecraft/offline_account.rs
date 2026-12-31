use chrono::{Duration, Utc};
use noriskclient_launcher_v3_lib::minecraft::auth::minecraft_auth::*;
use uuid::Uuid;

#[test]
fn offline_uuid_is_the_one_the_game_derives() {
    // UUID.nameUUIDFromBytes("OfflinePlayer:<name>") — what vanilla uses
    // for players without a premium account.
    assert_eq!(
        offline_uuid("Notch").to_string(),
        "b50ad385-829d-3141-a216-7e7d7539ba7f"
    );
    assert_eq!(
        offline_uuid("Steve").to_string(),
        "5627dd98-e6be-3c21-b8a8-e92344183641"
    );
    assert_eq!(offline_uuid("Notch"), offline_uuid("Notch"));
    assert_ne!(offline_uuid("Notch"), offline_uuid("notch"));
}

#[test]
fn offline_account_has_no_tokens_and_never_needs_a_refresh() {
    let account = offline_credentials("Steve", Utc::now());
    assert!(account.is_offline());
    assert!(!account.is_review());
    assert!(account.access_token.is_empty());
    assert!(account.refresh_token.is_empty());
    assert!(account.norisk_credentials.production.is_none());
    assert!(account.norisk_credentials.experimental.is_none());
    assert!(!mc_token_stale(&account, false));
    assert!(!mc_token_stale(&account, true));
    assert!(!MinecraftAuthStore::norisk_token_needs_refresh(&account, false));
    assert!(!MinecraftAuthStore::norisk_token_needs_refresh(&account, true));
}

#[test]
fn offline_account_survives_a_save_and_load_round_trip() {
    let account = offline_credentials("Alex", Utc::now() - Duration::days(30));
    let loaded: Credentials =
        serde_json::from_str(&serde_json::to_string(&account).unwrap()).unwrap();
    assert!(loaded.is_offline());
    assert_eq!(loaded.id, account.id);
    assert_eq!(loaded.username, "Alex");
    assert!(loaded.active);
}

#[test]
fn offline_accounts_serialize_with_the_offline_flow_name() {
    let account = offline_credentials("Steve", Utc::now());
    let json = serde_json::to_string(&account).unwrap();
    assert!(json.contains(r#""auth_flow":"Offline""#), "{json}");
    let loaded: Credentials = serde_json::from_str(&json).unwrap();
    assert_eq!(loaded.auth_flow, Some(AuthFlow::Offline));
}

#[test]
fn offline_id_is_a_version_3_uuid() {
    let uuid: Uuid = offline_uuid("SomePlayer_1");
    assert_eq!(uuid.get_version_num(), 3);
}
