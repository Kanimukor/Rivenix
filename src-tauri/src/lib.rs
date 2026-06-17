mod db;
mod models;

use db::Database;
use models::*;
use std::sync::Mutex;
use tauri::State;

pub struct AppState {
    pub db: Mutex<Database>,
    pub session: Mutex<Option<String>>,
}

#[tauri::command]
fn register(
    state: State<AppState>,
    username: String,
    password: String,
) -> Result<AuthResponse, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    let user = db
        .register_user(&username, &password)
        .map_err(|e| e.to_string())?;

    let mut session = state.session.lock().map_err(|e| e.to_string())?;
    *session = Some(user.id.clone());

    Ok(AuthResponse {
        user_id: user.id,
        username: user.username,
    })
}

#[tauri::command]
fn login(
    state: State<AppState>,
    username: String,
    password: String,
) -> Result<AuthResponse, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    let user = db
        .get_user_by_username(&username)
        .map_err(|e| e.to_string())?
        .ok_or("Неверный логин или пароль")?;

    let valid = bcrypt::verify(&password, &user.password_hash).map_err(|e| e.to_string())?;
    if !valid {
        return Err("Неверный логин или пароль".into());
    }

    let mut session = state.session.lock().map_err(|e| e.to_string())?;
    *session = Some(user.id.clone());

    Ok(AuthResponse {
        user_id: user.id,
        username: user.username,
    })
}

#[tauri::command]
fn logout(state: State<AppState>) -> Result<(), String> {
    let mut session = state.session.lock().map_err(|e| e.to_string())?;
    *session = None;
    Ok(())
}

#[tauri::command]
fn check_session(state: State<AppState>) -> Result<Option<AuthResponse>, String> {
    let session = state.session.lock().map_err(|e| e.to_string())?;
    if let Some(user_id) = session.as_ref() {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let user = db
            .get_user_by_id(user_id)
            .map_err(|e| e.to_string())?
            .ok_or("Сессия недействительна")?;
        return Ok(Some(AuthResponse {
            user_id: user.id,
            username: user.username,
        }));
    }
    Ok(None)
}

#[tauri::command]
fn change_password(
    state: State<AppState>,
    old_password: String,
    new_password: String,
) -> Result<(), String> {
    let user_id = get_user_id(&state)?;

    let db = state.db.lock().map_err(|e| e.to_string())?;
    let user = db
        .get_user_by_id(&user_id)
        .map_err(|e| e.to_string())?
        .ok_or("Пользователь не найден")?;

    let valid = bcrypt::verify(&old_password, &user.password_hash).map_err(|e| e.to_string())?;
    if !valid {
        return Err("Неверный текущий пароль".into());
    }

    let hash = bcrypt::hash(&new_password, bcrypt::DEFAULT_COST).map_err(|e| e.to_string())?;
    db.update_password(&user_id, &hash).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn get_balance(state: State<AppState>) -> Result<f64, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_balance(&user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_transactions_by_date(
    state: State<AppState>,
    date: String,
) -> Result<Vec<Transaction>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_transactions_by_date(&user_id, &date)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_transactions_by_range(
    state: State<AppState>,
    start_date: String,
    end_date: String,
) -> Result<Vec<Transaction>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_transactions_by_range(&user_id, &start_date, &end_date)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_transaction(
    state: State<AppState>,
    input: CreateTransactionInput,
) -> Result<Transaction, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.create_transaction(&user_id, input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_transaction(
    state: State<AppState>,
    input: UpdateTransactionInput,
) -> Result<Transaction, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.update_transaction(&user_id, input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_transaction(state: State<AppState>, id: String) -> Result<(), String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_transaction(&user_id, &id).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_daily_summaries(
    state: State<AppState>,
    year: i32,
    month: u32,
) -> Result<Vec<DailySummary>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_daily_summaries(&user_id, year, month)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_monthly_summaries(
    state: State<AppState>,
    year: i32,
) -> Result<Vec<MonthlySummary>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_monthly_summaries(&user_id, year)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_statistics(
    state: State<AppState>,
    period: String,
    start_date: Option<String>,
    end_date: Option<String>,
) -> Result<Vec<PeriodStats>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_statistics(
        &user_id,
        &period,
        start_date.as_deref(),
        end_date.as_deref(),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_category_breakdown(
    state: State<AppState>,
    start_date: String,
    end_date: String,
    transaction_type: String,
) -> Result<Vec<CategoryBreakdown>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_category_breakdown(&user_id, &start_date, &end_date, &transaction_type)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_categories(state: State<AppState>) -> Result<Vec<Category>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_categories(&user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn create_category(
    state: State<AppState>,
    name: String,
    category_type: String,
) -> Result<Category, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.create_category(&user_id, &name, &category_type)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_category(state: State<AppState>, id: String) -> Result<(), String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_category(&user_id, &id).map_err(|e| e.to_string())
}

#[tauri::command]
fn search_transactions(
    state: State<AppState>,
    query: String,
) -> Result<Vec<Transaction>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.search_transactions(&user_id, &query)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_profiles(state: State<AppState>) -> Result<Vec<Profile>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_profiles(&user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn create_profile(
    state: State<AppState>,
    input: CreateProfileInput,
) -> Result<Profile, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.create_profile(&user_id, input).map_err(|e| e.to_string())
}

#[tauri::command]
fn update_profile(
    state: State<AppState>,
    input: UpdateProfileInput,
) -> Result<Profile, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.update_profile(&user_id, input).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_profile(state: State<AppState>, id: String) -> Result<(), String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.delete_profile(&user_id, &id).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_category_statistics(
    state: State<AppState>,
    category_ids: Vec<String>,
    start_date: Option<String>,
    end_date: Option<String>,
) -> Result<Vec<CategoryStat>, String> {
    let user_id = get_user_id(&state)?;
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_category_statistics(
        &user_id,
        &category_ids,
        start_date.as_deref(),
        end_date.as_deref(),
    )
    .map_err(|e| e.to_string())
}

fn get_user_id(state: &State<AppState>) -> Result<String, String> {
    let session = state.session.lock().map_err(|e| e.to_string())?;
    session.clone().ok_or_else(|| "Не авторизован".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let data_root = dirs::data_dir().unwrap_or_else(|| std::path::PathBuf::from("."));
    let rivenix_path = data_root.join("Rivenix").join("rivenix.db");
    let legacy_path = data_root.join("FinanceFlow").join("financeflow.db");

    let db_path = if rivenix_path.exists() {
        rivenix_path
    } else if legacy_path.exists() {
        legacy_path
    } else {
        rivenix_path
    };

    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).expect("Failed to create data directory");
    }

    let database = Database::new(&db_path).expect("Failed to initialize database");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AppState {
            db: Mutex::new(database),
            session: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            register,
            login,
            logout,
            check_session,
            change_password,
            get_balance,
            get_transactions_by_date,
            get_transactions_by_range,
            create_transaction,
            update_transaction,
            delete_transaction,
            get_daily_summaries,
            get_monthly_summaries,
            get_statistics,
            get_category_breakdown,
            get_categories,
            create_category,
            delete_category,
            search_transactions,
            get_profiles,
            create_profile,
            update_profile,
            delete_profile,
            get_category_statistics,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
