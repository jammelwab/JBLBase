#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

mod backup;
mod brilliance;
mod bundled_engines;
mod chess;
mod db;
mod engine;
mod error;
mod eval_cache;
mod game;
mod insight;
mod training;
mod vision;

mod fs;
mod lexer;
mod oauth;
mod opening;
mod pgn;
mod profile;
mod progress;
mod puzzle;
mod sound;
mod tactics;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use chess::{BestMovesPayload, EngineProcess};
use dashmap::DashMap;
use db::{convert_legacy_database, convert_pgn, DatabaseProgress};
use derivative::Derivative;
use game::GameManager;
use progress::{clear_progress, get_progress, ProgressEvent, ProgressStore};

use log::LevelFilter;
use oauth::AuthState;
#[cfg(debug_assertions)]
use specta_typescript::{BigIntExportBehavior, Typescript};
use sysinfo::SystemExt;
use tauri::{Emitter, Manager, Window};
use tauri_plugin_log::{Target, TargetKind};

use crate::chess::{
    analyze_game, cancel_analysis, get_engine_config, get_engine_logs, kill_engine, kill_engines,
    stop_engine,
};
use crate::db::{
    compact_database, delete_database, delete_db_game, delete_empty_games, export_to_pgn,
    get_player, get_players_game_info, get_tournaments, search_position,
};
use crate::game::{
    abort_game, get_game_engine_logs, get_game_state, make_game_move, resign_game, start_game,
    take_back_game_move, ClockUpdateEvent, GameMoveEvent, GameOverEvent,
};

use crate::fs::set_file_as_executable;
use crate::lexer::lex_pgn;
use crate::oauth::{authenticate, authenticate_cloud};
use crate::pgn::{count_pgn_games, delete_game, read_games, write_game};
use crate::puzzle::{
    delete_puzzle_database, get_puzzle, get_puzzle_db_info, get_puzzle_themes,
    get_themes_for_puzzle, import_lichess_puzzles, import_puzzle_selection,
};
use crate::sound::get_sound_server_port;
use crate::{
    chess::get_best_moves,
    db::{
        delete_duplicated_games, edit_db_info, get_db_info, get_games, get_players, merge_players,
        write_db_game,
    },
    fs::{download_file, file_exists, get_file_metadata},
    opening::{
        get_opening_from_fen, get_opening_from_fens, get_opening_from_name, search_opening_name,
    },
};
use std::sync::atomic::AtomicBool;
use tokio::sync::Semaphore;

#[derive(Derivative)]
#[derivative(Default)]
pub struct AppState {
    duckdb_connection_pool:
        DashMap<String, Option<Arc<r2d2::Pool<duckdb::DuckdbConnectionManager>>>>,
    player_catalogs: DashMap<String, Arc<Mutex<Option<duckdb::Connection>>>>,
    aixchess_extension_path: Mutex<Option<PathBuf>>,
    position_caches: DashMap<String, Arc<Mutex<db::PositionCache>>>,
    pgn_offsets: DashMap<String, Vec<u64>>,

    engine_processes: DashMap<(String, String), Arc<tokio::sync::Mutex<EngineProcess>>>,
    /// One lock per (tab, engine) so that only one analysis engine process is
    /// ever started for it, even when positions change faster than it starts.
    engine_start_locks: DashMap<(String, String), Arc<tokio::sync::Mutex<()>>>,
    /// Per (tab, engine): the position an engine exited on by itself and the
    /// reason, so it is not started again and again for it (#103).
    engine_exits: DashMap<(String, String), chess::EngineExit>,
    analysis_cancel_flags: DashMap<String, Arc<AtomicBool>>,
    auth: AuthState,
    game_manager: GameManager,
    progress_state: ProgressStore,
    eval_cache: eval_cache::EvalCache,
    training: training::TrainingStore,
    insight: insight::InsightStore,
    rating: tactics::calibration::RatingStore,
    reports: tactics::review::ReportStore,
}

#[tauri::command]
#[specta::specta]
async fn close_splashscreen(window: Window) -> Result<(), String> {
    window
        .get_webview_window("main")
        .expect("no window labeled 'main' found")
        .show()
        .unwrap();
    Ok(())
}

pub fn file_from_args(args: &[String], cwd: &str) -> Option<String> {
    let mut args = args.iter().skip(1);
    let first = args.next()?;
    let file = if first == "--" {
        args.next()?
    } else if first.starts_with('-') {
        return None;
    } else {
        first
    };
    if args.next().is_some() || file.to_ascii_lowercase().starts_with("encroissant:") {
        return None;
    }
    Some(
        std::path::Path::new(cwd)
            .join(file)
            .to_string_lossy()
            .into_owned(),
    )
}

/// Windows shows a blocking "Ungültiges Bild" box when it refuses to load a
/// DLL, e.g. when Smart App Control blocks the unsigned DuckDB extension.
/// Without the box the load just fails and the app explains it instead.
#[cfg(windows)]
fn suppress_windows_error_boxes() {
    use windows_sys::Win32::System::Diagnostics::Debug::{
        SetErrorMode, SEM_FAILCRITICALERRORS, SEM_NOOPENFILEERRORBOX,
    };
    // SAFETY: SetErrorMode only changes this process's error-mode flags.
    unsafe {
        SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOOPENFILEERRORBOX);
    }
}

fn main() {
    #[cfg(windows)]
    suppress_windows_error_boxes();

    let specta_builder = tauri_specta::Builder::new()
        .commands(tauri_specta::collect_commands!(
            close_splashscreen,
            vision::recognize_chess_image,
            get_best_moves,
            analyze_game,
            cancel_analysis,
            brilliance::find_brilliancies,
            stop_engine,
            kill_engine,
            kill_engines,
            kill_all_engines,
            get_engine_logs,
            memory_size,
            get_puzzle,
            search_opening_name,
            get_opening_from_fen,
            get_opening_from_fens,
            get_opening_from_name,
            get_players_game_info,
            get_engine_config,
            file_exists,
            get_file_metadata,
            merge_players,
            convert_pgn,
            convert_legacy_database,
            get_player,
            count_pgn_games,
            read_games,
            lex_pgn,
            is_bmi2_compatible,
            delete_game,
            delete_duplicated_games,
            delete_empty_games,
            compact_database,
            set_file_as_executable,
            bundled_engines::install_bundled_engines,
            edit_db_info,
            delete_db_game,
            write_db_game,
            delete_database,
            export_to_pgn,
            db::collection::collection_ids,
            db::collection::export_collection,
            db::collection::copy_collection,
            db::collection::delete_collection,
            authenticate,
            authenticate_cloud,
            write_game,
            download_file,
            get_tournaments,
            get_db_info,
            get_games,
            search_position,
            get_players,
            get_puzzle_db_info,
            get_puzzle_themes,
            get_themes_for_puzzle,
            delete_puzzle_database,
            import_lichess_puzzles,
            import_puzzle_selection,
            tactics::find_tactics_in_lines,
            tactics::games::find_tactics_in_games,
            tactics::games::count_tactic_games,
            insight::insight_analyze,
            insight::insight_status,
            insight::insight_summary,
            insight::insight_game,
            insight::insight_clear,
            tactics::calibration::calibrate_rating,
            tactics::calibration::get_rating_calibration,
            tactics::calibration::reset_rating_calibration,
            tactics::calibration::rerate_tactics,
            tactics::review::report_puzzle,
            tactics::review::list_puzzle_reports,
            tactics::review::check_puzzle_reports,
            tactics::review::resolve_puzzle_report,
            tactics::review::delete_puzzle_report,
            start_game,
            get_game_state,
            make_game_move,
            take_back_game_move,
            resign_game,
            abort_game,
            get_game_engine_logs,
            get_progress,
            clear_progress,
            get_sound_server_port,
            eval_cache::get_eval_cache_stats,
            eval_cache::clear_eval_cache,
            eval_cache::get_cached_evals,
            eval_cache::set_eval_cache_user_limit,
            eval_cache::eval_sync_supported,
            eval_cache::eval_sync_pending,
            eval_cache::eval_sync_mark_synced,
            eval_cache::eval_sync_apply_remote,
            training::training_load_deck,
            training::training_save_cards,
            training::training_append_reviews,
            training::training_pending,
            training::training_mark_synced,
            training::training_apply_remote,
            training::training_rename_repertoire,
            profile::active_profile,
            profile::switch_profile,
            training::sync_meta_get,
            training::sync_meta_set,
            backup::backup_create,
            backup::backup_list,
            backup::backup_repertoires,
            backup::backup_restore,
            backup::backup_folder
        ))
        .events(tauri_specta::collect_events!(
            BestMovesPayload,
            DatabaseProgress,
            ProgressEvent,
            GameMoveEvent,
            ClockUpdateEvent,
            GameOverEvent
        ));

    #[cfg(debug_assertions)]
    specta_builder
        .export(
            Typescript::default().bigint(BigIntExportBehavior::BigInt),
            "../src/bindings/generated.ts",
        )
        .expect("Failed to export types");

    #[cfg(debug_assertions)]
    let log_targets = [TargetKind::Stdout, TargetKind::Webview];

    #[cfg(not(debug_assertions))]
    let log_targets = [
        TargetKind::Stdout,
        TargetKind::LogDir {
            file_name: Some(String::from("en-croissant.log")),
        },
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(file) = file_from_args(&args, &cwd) {
                if let Err(err) = app.emit_to("main", "open-cli-file", file) {
                    log::error!("Failed to forward command-line file: {err}");
                }
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_log::Builder::default()
                .targets(log_targets.map(Target::new))
                .level(LevelFilter::Info)
                .build(),
        )
        .invoke_handler(specta_builder.invoke_handler())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_os::init())
        .manage(AppState::default())
        .setup(move |app| {
            log::info!("Setting up application");

            let aixchess_extension_path = app
                .path()
                .resolve(
                    "aixchess.duckdb_extension",
                    tauri::path::BaseDirectory::Resource,
                )
                .expect("failed to resolve aixchess extension resource path");
            let state = app.state::<AppState>();

            match app.path().app_data_dir() {
                Ok(dir) => {
                    if let Err(err) = std::fs::create_dir_all(&dir) {
                        log::warn!("Failed to create app data dir: {err}");
                    }
                    // Opening may convert an older cache format, which can take a
                    // while on a big file; analysis runs without the cache meanwhile.
                    let handle = app.handle().clone();
                    let cache_path = dir.join(eval_cache::CACHE_FILE_NAME);
                    std::thread::spawn(move || {
                        handle.state::<AppState>().eval_cache.open(cache_path);
                    });
                    // Training, Statistik und Puzzle-Bewertung gehören zum
                    // Profil des Kontos; der Analyse-Speicher bleibt gemeinsam.
                    let profile_dir = profile::data_dir_for(&dir, &profile::read_active(&dir));
                    profile::open_stores(&state, &profile_dir);
                }
                Err(err) => log::warn!(
                    "No app data dir, evaluation cache and training store disabled: {err}"
                ),
            }

            *state
                .aixchess_extension_path
                .lock()
                .expect("aixchess extension path mutex poisoned") = Some(aixchess_extension_path);

            #[cfg(any(target_os = "linux", windows))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;

                if let Err(err) = app.deep_link().register_all() {
                    log::warn!("Failed to register deep-link protocols: {err}");
                }
            }

            // #[cfg(any(windows, target_os = "macos"))]
            // set_shadow(&app.get_webview_window("main").unwrap(), true).unwrap();

            specta_builder.mount_events(app);

            #[cfg(target_os = "linux")]
            {
                let sound_dir = app
                    .path()
                    .resolve("sound", tauri::path::BaseDirectory::Resource)
                    .expect("failed to resolve sound resource directory");
                let port = sound::start_sound_server(sound_dir);
                app.manage(sound::SoundServerPort(port));
            }
            #[cfg(not(target_os = "linux"))]
            app.manage(sound::SoundServerPort(0));

            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_cli::init())?;

            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;

            log::info!("Finished rust initialization");

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| match event {
            tauri::RunEvent::ExitRequested { .. } => {
                let state = app.state::<AppState>();
                for entry in state.engine_processes.iter() {
                    if let Ok(mut process) = entry.value().try_lock() {
                        process.kill_sync();
                    }
                }
                // Also covers engines that are busy (locked) or not owned by
                // the analysis tabs (tactics search, insight, checks, games).
                engine::reaper::kill_all();
            }
            tauri::RunEvent::Exit => engine::reaper::kill_all(),
            tauri::RunEvent::WindowEvent {
                event: tauri::WindowEvent::Destroyed,
                ..
            } => {
                if app.webview_windows().is_empty() {
                    engine::reaper::kill_all();
                }
            }
            _ => {}
        });
}

/// Stops every running engine process (analysis, tactics search, insight,
/// checks, engine games). Called before an update is installed.
#[tauri::command]
#[specta::specta]
fn kill_all_engines() {
    engine::reaper::kill_all();
}

#[tauri::command]
#[specta::specta]
fn is_bmi2_compatible() -> bool {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    if is_x86_feature_detected!("bmi2") {
        return true;
    }
    false
}

#[tauri::command]
#[specta::specta]
fn memory_size() -> u32 {
    let total_bytes = sysinfo::System::new_all().total_memory();
    (total_bytes / 1024 / 1024) as u32
}
