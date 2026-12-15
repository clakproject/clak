mod common;

use clak_setup::preferences::Preferences;
use common::Sandbox;

#[test]
fn permission_bypass_is_explicit_and_local_to_the_hub_folder() {
    let sandbox = Sandbox::new();
    let home = sandbox.dir(&["hub"]);
    let prefs = Preferences::new(&home);
    assert!(!prefs.bypass_permissions());
    prefs.set_bypass_permissions(true).unwrap();
    assert!(Preferences::new(&home).bypass_permissions());
    assert!(!Preferences::new(sandbox.dir(&["other"])).bypass_permissions());
    prefs.set_bypass_permissions(false).unwrap();
    assert!(!Preferences::new(&home).bypass_permissions());
    for text in [r#"{"bypassPermissions":"true"}"#, "corrupt"] {
        std::fs::write(prefs.path(), text).unwrap();
        assert!(!prefs.bypass_permissions());
    }
}

#[test]
fn connection_sound_is_opt_in_and_independent_of_other_preferences() {
    let sandbox = Sandbox::new();
    let home = sandbox.dir(&["hub"]);
    let preferences = Preferences::new(&home);
    assert!(!preferences.connection_sound());
    preferences.set_consent_sound(false).unwrap();
    preferences.set_notifications(false).unwrap();
    preferences.set_connection_sound(true).unwrap();
    let reloaded = Preferences::new(&home);
    assert!(reloaded.connection_sound());
    assert!(!reloaded.consent_sound());
    assert!(!reloaded.notifications());
    reloaded.set_connection_sound(false).unwrap();
    assert!(!Preferences::new(&home).connection_sound());
}

#[test]
fn the_update_check_is_on_until_turned_off() {
    let sandbox = Sandbox::new();
    let home = sandbox.dir(&["hub"]);
    assert!(Preferences::new(&home).update_check());
    Preferences::new(&home).set_update_check(false).unwrap();
    assert!(!Preferences::new(&home).update_check());
}

#[test]
fn automatic_updates_are_opt_in() {
    let sandbox = Sandbox::new();
    let home = sandbox.dir(&["hub"]);
    assert!(!Preferences::new(&home).auto_update());
    Preferences::new(&home).set_auto_update(true).unwrap();
    assert!(Preferences::new(&home).auto_update());
}

#[test]
fn server_icons_are_opt_in() {
    let sandbox = Sandbox::new();
    let home = sandbox.dir(&["hub"]);
    assert!(!Preferences::new(&home).server_icons());
    Preferences::new(&home).set_server_icons(true).unwrap();
    assert!(Preferences::new(&home).server_icons());
}
