mod auth;
mod db;
mod models;
mod phone;
mod sms;

use auth::{clear_session_cookie, create_token, make_session_cookie, verify_token, COOKIE_NAME};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::{
    extract::{Query, State},
    response::{IntoResponse, Response},
    routing::{delete, get, post, put},
    Json, Router,
};
use axum_extra::extract::cookie::CookieJar;
use db::Database;
use models::*;
use phone::{format_phone_display, normalize_phone};
use sms::{send_otp_sms, SmsConfig};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tower_http::{
    cors::CorsLayer,
    services::ServeDir,
    trace::TraceLayer,
};

#[derive(Clone)]
struct AdminConfig {
    username: String,
    password: String,
}

#[derive(Clone)]
struct AppState {
    db: Arc<Mutex<Database>>,
    jwt_secret: Arc<String>,
    cookie_secure: bool,
    sms: SmsConfig,
    admin: Option<AdminConfig>,
}

#[derive(Serialize)]
struct ErrorBody {
    error: String,
}

#[derive(Serialize)]
struct OkBody {
    ok: bool,
}

#[derive(Deserialize)]
struct SmsSendBody {
    phone: String,
    purpose: String,
}

#[derive(Deserialize)]
struct SmsVerifyBody {
    phone: String,
    code: String,
}

#[derive(Serialize)]
struct SmsSendResponse {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    retry_after: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    dev_code: Option<String>,
}

#[derive(Deserialize)]
struct LoginBody {
    username: String,
    password: String,
}
#[derive(Deserialize)]
struct ChangePasswordBody {
    #[serde(rename = "oldPassword")]
    old_password: String,
    #[serde(rename = "newPassword")]
    new_password: String,
}

#[derive(Deserialize)]
struct DateQuery {
    date: String,
}

#[derive(Deserialize)]
struct RangeQuery {
    #[serde(rename = "startDate")]
    start_date: String,
    #[serde(rename = "endDate")]
    end_date: String,
}

#[derive(Deserialize)]
struct DailyQuery {
    year: i32,
    month: u32,
}

#[derive(Deserialize)]
struct YearQuery {
    year: i32,
}

#[derive(Deserialize)]
struct StatisticsQuery {
    period: String,
    #[serde(rename = "startDate")]
    start_date: Option<String>,
    #[serde(rename = "endDate")]
    end_date: Option<String>,
}

#[derive(Deserialize)]
struct CategoryBreakdownQuery {
    #[serde(rename = "startDate")]
    start_date: String,
    #[serde(rename = "endDate")]
    end_date: String,
    #[serde(rename = "transactionType")]
    transaction_type: String,
}

#[derive(Deserialize)]
struct CreateCategoryBody {
    name: String,
    #[serde(rename = "categoryType")]
    category_type: String,
}

#[derive(Deserialize)]
struct SearchQuery {
    query: String,
}

#[derive(Deserialize)]
struct CategoryStatisticsBody {
    #[serde(rename = "categoryIds")]
    category_ids: Vec<String>,
    #[serde(rename = "startDate")]
    start_date: Option<String>,
    #[serde(rename = "endDate")]
    end_date: Option<String>,
}

#[derive(Deserialize)]
struct IdPath {
    id: String,
}

fn db_err(e: rusqlite::Error) -> String {
    if let rusqlite::Error::SqliteFailure(_, Some(msg)) = &e {
        msg.clone()
    } else {
        e.to_string()
    }
}

fn err_response(status: StatusCode, message: impl Into<String>) -> Response {
    (status, Json(ErrorBody { error: message.into() })).into_response()
}

fn user_id_from_jar(jar: &CookieJar, secret: &str) -> Result<String, Response> {
    let token = jar
        .get(COOKIE_NAME)
        .map(|c| c.value().to_string())
        .ok_or_else(|| err_response(StatusCode::UNAUTHORIZED, "Не авторизован"))?;

    verify_token(&token, secret).map_err(|e| err_response(StatusCode::UNAUTHORIZED, e))
}

fn auth_response_from_user(user: &User) -> AuthResponse {
    AuthResponse {
        user_id: user.id.clone(),
        username: user.username.clone(),
        phone: user.phone.clone(),
    }
}

fn generate_otp_code() -> String {
    format!("{:06}", rand::random::<u32>() % 1_000_000)
}

fn issue_session(jar: CookieJar, state: &AppState, user: &User) -> Response {
    let token = match create_token(&user.id, &state.jwt_secret) {
        Ok(t) => t,
        Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let jar = jar.add(make_session_cookie(&token, state.cookie_secure));
    (jar, Json(auth_response_from_user(user))).into_response()
}

fn client_ip_from_headers(headers: &HeaderMap) -> Option<String> {
    headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().to_string())
        .filter(|ip| !ip.is_empty())
        .or_else(|| {
            headers
                .get("x-real-ip")
                .and_then(|v| v.to_str().ok())
                .map(|s| s.trim().to_string())
                .filter(|ip| !ip.is_empty())
        })
}

async fn send_sms_code(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<SmsSendBody>,
) -> Response {
    let client_ip = client_ip_from_headers(&headers);
    let phone = match normalize_phone(&body.phone) {
        Ok(p) => p,
        Err(e) => return err_response(StatusCode::BAD_REQUEST, e),
    };

    let purpose = body.purpose.as_str();
    if purpose != "register" && purpose != "login" {
        return err_response(StatusCode::BAD_REQUEST, "Некорректный тип запроса");
    }

    let code = generate_otp_code();
    let dev_mode = state.sms.dev_mode;
    let sms = state.sms.clone();

    {
        let db = state.db.lock().unwrap();

        if let Some(ref ip) = client_ip {
            let exceeded = match db.sms_ip_rate_limit_exceeded(ip, 10) {
                Ok(v) => v,
                Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, db_err(e)),
            };
            if exceeded {
                return err_response(
                    StatusCode::TOO_MANY_REQUESTS,
                    "Слишком много запросов с вашего IP. Попробуйте позже.",
                );
            }
        }

        let exists = match db.get_user_by_phone(&phone) {
            Ok(v) => v.is_some(),
            Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, db_err(e)),
        };

        if purpose == "register" && exists {
            return err_response(StatusCode::BAD_REQUEST, "Номер уже зарегистрирован. Войдите в аккаунт.");
        }
        if purpose == "login" && !exists {
            return err_response(StatusCode::BAD_REQUEST, "Номер не найден. Зарегистрируйтесь.");
        }

        let cooldown = match db.sms_cooldown_remaining(&phone, purpose, 60) {
            Ok(v) => v,
            Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, db_err(e)),
        };
        if cooldown > 0 {
            return (
                StatusCode::TOO_MANY_REQUESTS,
                Json(SmsSendResponse {
                    ok: false,
                    retry_after: Some(cooldown),
                    dev_code: None,
                }),
            )
                .into_response();
        }

        if let Err(e) = db.create_sms_otp(&phone, purpose, &code, 300, client_ip.as_deref()) {
            return err_response(StatusCode::INTERNAL_SERVER_ERROR, db_err(e));
        }
    }

    if let Err(e) = send_otp_sms(&sms, &phone, &code, client_ip.as_deref()).await {
        return err_response(StatusCode::BAD_GATEWAY, e);
    }

    Json(SmsSendResponse {
        ok: true,
        retry_after: Some(60),
        dev_code: if dev_mode { Some(code) } else { None },
    })
    .into_response()
}

async fn verify_sms_register(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<SmsVerifyBody>,
) -> Response {
    let phone = match normalize_phone(&body.phone) {
        Ok(p) => p,
        Err(e) => return err_response(StatusCode::BAD_REQUEST, e),
    };

    let code = body.code.trim();
    if code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return err_response(StatusCode::BAD_REQUEST, "Код должен состоять из 6 цифр");
    }

    let db = state.db.lock().unwrap();
    if let Err(e) = db.verify_sms_otp(&phone, "register", code) {
        return err_response(StatusCode::BAD_REQUEST, db_err(e));
    }

    let display = format_phone_display(&phone);
    let user = match db.register_user_by_phone(&phone, &display) {
        Ok(u) => u,
        Err(e) => return err_response(StatusCode::BAD_REQUEST, db_err(e)),
    };
    drop(db);

    issue_session(jar, &state, &user)
}

async fn verify_sms_login(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<SmsVerifyBody>,
) -> Response {
    let phone = match normalize_phone(&body.phone) {
        Ok(p) => p,
        Err(e) => return err_response(StatusCode::BAD_REQUEST, e),
    };

    let code = body.code.trim();
    if code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return err_response(StatusCode::BAD_REQUEST, "Код должен состоять из 6 цифр");
    }

    let db = state.db.lock().unwrap();
    if let Err(e) = db.verify_sms_otp(&phone, "login", code) {
        return err_response(StatusCode::BAD_REQUEST, db_err(e));
    }

    let user = match db.get_user_by_phone(&phone) {
        Ok(Some(u)) => u,
        Ok(None) => return err_response(StatusCode::NOT_FOUND, "Пользователь не найден"),
        Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, db_err(e)),
    };
    drop(db);

    issue_session(jar, &state, &user)
}

async fn register(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<LoginBody>,
) -> Response {
    let user = {
        let db = state.db.lock().unwrap();
        db.register_user(&body.username, &body.password)
            .map_err(db_err)
    };

    let user = match user {
        Ok(u) => u,
        Err(e) => return err_response(StatusCode::BAD_REQUEST, e),
    };

    let token = match create_token(&user.id, &state.jwt_secret) {
        Ok(t) => t,
        Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let jar = jar.add(make_session_cookie(&token, state.cookie_secure));
    (
        jar,
        Json(auth_response_from_user(&user)),
    )
        .into_response()
}

async fn admin_login(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<LoginBody>,
) -> Response {
    let admin = match &state.admin {
        Some(a) => a,
        None => {
            return err_response(
                StatusCode::SERVICE_UNAVAILABLE,
                "Вход администратора не настроен",
            )
        }
    };

    let username = body.username.trim();
    if username != admin.username || body.password != admin.password {
        return err_response(StatusCode::UNAUTHORIZED, "Неверный логин или пароль");
    }

    let user = {
        let db = state.db.lock().unwrap();
        db.sync_password_user(username, &body.password)
            .map_err(db_err)
    };

    let user = match user {
        Ok(u) => u,
        Err(e) => return err_response(StatusCode::BAD_REQUEST, e),
    };

    issue_session(jar, &state, &user)
}

async fn login(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<LoginBody>,
) -> Response {
    let user = {
        let db = state.db.lock().unwrap();
        db.get_user_by_username(&body.username)
            .map_err(db_err)
    };

    let user = match user {
        Ok(Some(u)) => u,
        Ok(None) => return err_response(StatusCode::UNAUTHORIZED, "Неверный логин или пароль"),
        Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    if user.password_hash == models::SMS_AUTH_MARKER {
        return err_response(
            StatusCode::BAD_REQUEST,
            "Вход по SMS — смена пароля недоступна",
        );
    }

    let valid = match bcrypt::verify(&body.password, &user.password_hash) {
        Ok(v) => v,
        Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };

    if !valid {
        return err_response(StatusCode::UNAUTHORIZED, "Неверный логин или пароль");
    }

    let token = match create_token(&user.id, &state.jwt_secret) {
        Ok(t) => t,
        Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let jar = jar.add(make_session_cookie(&token, state.cookie_secure));
    (jar, Json(auth_response_from_user(&user))).into_response()
}

async fn logout(jar: CookieJar) -> Response {
    let jar = jar.add(clear_session_cookie());
    (jar, Json(OkBody { ok: true })).into_response()
}

async fn check_session(State(state): State<AppState>, jar: CookieJar) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let user = {
        let db = state.db.lock().unwrap();
        db.get_user_by_id(&user_id).map_err(db_err)
    };

    match user {
        Ok(Some(u)) => Json(auth_response_from_user(&u)).into_response(),
        Ok(None) => err_response(StatusCode::UNAUTHORIZED, "Сессия недействительна"),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn change_password(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<ChangePasswordBody>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let result = {
        let db = state.db.lock().unwrap();
        let can_change = match db.can_change_password(&user_id) {
            Ok(v) => v,
            Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, db_err(e)),
        };
        if !can_change {
            return err_response(
                StatusCode::BAD_REQUEST,
                "Аккаунт по номеру телефона — смена пароля недоступна",
            );
        }

        let user = match db.get_user_by_id(&user_id).map_err(db_err) {
            Ok(Some(u)) => u,
            Ok(None) => return err_response(StatusCode::NOT_FOUND, "Пользователь не найден"),
            Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
        };

        let valid = match bcrypt::verify(&body.old_password, &user.password_hash) {
            Ok(v) => v,
            Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
        };

        if !valid {
            return err_response(StatusCode::BAD_REQUEST, "Неверный текущий пароль");
        }

        let hash = match bcrypt::hash(&body.new_password, bcrypt::DEFAULT_COST) {
            Ok(h) => h,
            Err(e) => return err_response(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
        };

        db.update_password(&user_id, &hash).map_err(db_err)
    };

    match result {
        Ok(()) => Json(OkBody { ok: true }).into_response(),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn get_balance(State(state): State<AppState>, jar: CookieJar) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let balance = {
        let db = state.db.lock().unwrap();
        db.get_balance(&user_id).map_err(db_err)
    };

    match balance {
        Ok(b) => Json(b).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_transactions_by_date(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<DateQuery>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.get_transactions_by_date(&user_id, &q.date).map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_transactions_by_range(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<RangeQuery>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.get_transactions_by_range(&user_id, &q.start_date, &q.end_date)
            .map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn create_transaction(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(input): Json<CreateTransactionInput>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let row = {
        let db = state.db.lock().unwrap();
        db.create_transaction(&user_id, input).map_err(db_err)
    };

    match row {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn update_transaction(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(input): Json<UpdateTransactionInput>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let row = {
        let db = state.db.lock().unwrap();
        db.update_transaction(&user_id, input).map_err(db_err)
    };

    match row {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn delete_transaction(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<IdPath>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let result = {
        let db = state.db.lock().unwrap();
        db.delete_transaction(&user_id, &q.id).map_err(db_err)
    };

    match result {
        Ok(()) => Json(OkBody { ok: true }).into_response(),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn get_daily_summaries(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<DailyQuery>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.get_daily_summaries(&user_id, q.year, q.month)
            .map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_monthly_summaries(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<YearQuery>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.get_monthly_summaries(&user_id, q.year).map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_statistics(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<StatisticsQuery>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.get_statistics(
            &user_id,
            &q.period,
            q.start_date.as_deref(),
            q.end_date.as_deref(),
        )
        .map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_category_breakdown(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<CategoryBreakdownQuery>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.get_category_breakdown(&user_id, &q.start_date, &q.end_date, &q.transaction_type)
            .map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_categories(State(state): State<AppState>, jar: CookieJar) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.get_categories(&user_id).map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn create_category(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<CreateCategoryBody>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let row = {
        let db = state.db.lock().unwrap();
        db.create_category(&user_id, &body.name, &body.category_type)
            .map_err(db_err)
    };

    match row {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn delete_category(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<IdPath>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let result = {
        let db = state.db.lock().unwrap();
        db.delete_category(&user_id, &q.id).map_err(db_err)
    };

    match result {
        Ok(()) => Json(OkBody { ok: true }).into_response(),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn search_transactions(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<SearchQuery>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.search_transactions(&user_id, &q.query).map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_profiles(State(state): State<AppState>, jar: CookieJar) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.get_profiles(&user_id).map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn create_profile(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(input): Json<CreateProfileInput>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let row = {
        let db = state.db.lock().unwrap();
        db.create_profile(&user_id, input).map_err(db_err)
    };

    match row {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn update_profile(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(input): Json<UpdateProfileInput>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let row = {
        let db = state.db.lock().unwrap();
        db.update_profile(&user_id, input).map_err(db_err)
    };

    match row {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn delete_profile(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(q): Query<IdPath>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let result = {
        let db = state.db.lock().unwrap();
        db.delete_profile(&user_id, &q.id).map_err(db_err)
    };

    match result {
        Ok(()) => Json(OkBody { ok: true }).into_response(),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn get_category_statistics(
    State(state): State<AppState>,
    jar: CookieJar,
    Json(body): Json<CategoryStatisticsBody>,
) -> Response {
    let user_id = match user_id_from_jar(&jar, &state.jwt_secret) {
        Ok(id) => id,
        Err(r) => return r,
    };

    let rows = {
        let db = state.db.lock().unwrap();
        db.get_category_statistics(
            &user_id,
            &body.category_ids,
            body.start_date.as_deref(),
            body.end_date.as_deref(),
        )
        .map_err(db_err)
    };

    match rows {
        Ok(v) => Json(v).into_response(),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

fn api_router(state: AppState) -> Router {
    Router::new()
        .route("/auth/sms/send", post(send_sms_code))
        .route("/auth/sms/verify-register", post(verify_sms_register))
        .route("/auth/sms/verify-login", post(verify_sms_login))
        .route("/auth/register", post(register))
        .route("/auth/admin/login", post(admin_login))
        .route("/auth/login", post(login))
        .route("/auth/logout", post(logout))
        .route("/auth/me", get(check_session))
        .route("/auth/change-password", post(change_password))
        .route("/balance", get(get_balance))
        .route("/transactions/by-date", get(get_transactions_by_date))
        .route("/transactions/by-range", get(get_transactions_by_range))
        .route("/transactions", post(create_transaction))
        .route("/transactions", put(update_transaction))
        .route("/transactions", delete(delete_transaction))
        .route("/summaries/daily", get(get_daily_summaries))
        .route("/summaries/monthly", get(get_monthly_summaries))
        .route("/statistics", get(get_statistics))
        .route("/category-breakdown", get(get_category_breakdown))
        .route("/categories", get(get_categories))
        .route("/categories", post(create_category))
        .route("/categories", delete(delete_category))
        .route("/search", get(search_transactions))
        .route("/profiles", get(get_profiles))
        .route("/profiles", post(create_profile))
        .route("/profiles", put(update_profile))
        .route("/profiles", delete(delete_profile))
        .route("/category-statistics", post(get_category_statistics))
        .with_state(state)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "rivenix_server=info,tower_http=info".into()),
        )
        .init();

    let db_path = std::env::var("RIVENIX_DB_PATH").unwrap_or_else(|_| "./data/rivenix.db".into());
    let jwt_secret = std::env::var("RIVENIX_JWT_SECRET")
        .unwrap_or_else(|_| "change-me-in-production-use-long-random-string".into());
    let port: u16 = std::env::var("RIVENIX_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(3000);
    let static_dir = std::env::var("RIVENIX_STATIC_DIR").ok();
    let cookie_secure = std::env::var("RIVENIX_COOKIE_SECURE")
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    let sms_api_key = std::env::var("RIVENIX_SMS_API_KEY").ok();
    let sms_dev = match std::env::var("RIVENIX_SMS_DEV") {
        Ok(v) => v == "1" || v.eq_ignore_ascii_case("true"),
        Err(_) => sms_api_key.is_none(),
    };
    let admin = match (
        std::env::var("RIVENIX_ADMIN_USERNAME"),
        std::env::var("RIVENIX_ADMIN_PASSWORD"),
    ) {
        (Ok(username), Ok(password))
            if !username.trim().is_empty() && password.len() >= 8 =>
        {
            Some(AdminConfig {
                username: username.trim().to_string(),
                password,
            })
        }
        (Ok(username), Ok(_password)) if !username.trim().is_empty() => {
            tracing::warn!(
                "RIVENIX_ADMIN_PASSWORD короче 8 символов — вход /authadmin/ отключён"
            );
            None
        }
        _ => None,
    };

    let db_path = PathBuf::from(&db_path);
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).expect("Failed to create data directory");
    }

    let database = Database::new(&db_path).expect("Failed to initialize database");

    let state = AppState {
        db: Arc::new(Mutex::new(database)),
        jwt_secret: Arc::new(jwt_secret),
        cookie_secure,
        sms: SmsConfig {
            api_key: sms_api_key,
            dev_mode: sms_dev,
        },
        admin,
    };

    if sms_dev {
        tracing::warn!("SMS dev mode: codes are logged, not sent via SMS.ru");
    }
    if state.admin.is_some() {
        tracing::info!("Admin login enabled at /authadmin/");
    }

    let cors_origin = std::env::var("RIVENIX_CORS_ORIGIN")
        .unwrap_or_else(|_| "http://localhost:1420".into());
    let cors = CorsLayer::new()
        .allow_origin(
            cors_origin
                .parse::<HeaderValue>()
                .expect("Invalid RIVENIX_CORS_ORIGIN"),
        )
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([header::CONTENT_TYPE])
        .allow_credentials(true);

    let mut app = Router::new()
        .nest("/api", api_router(state.clone()))
        .layer(cors)
        .layer(TraceLayer::new_for_http());

    if let Some(dir) = static_dir {
        let index = format!("{dir}/index.html");
        app = app.fallback_service(
            ServeDir::new(&dir).not_found_service(tower_http::services::ServeFile::new(index)),
        );
        tracing::info!("Serving static files from {dir}");
    }

    let addr = format!("0.0.0.0:{port}");
    tracing::info!("Rivenix server listening on {addr}");

    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .expect("Failed to bind port");

    axum::serve(listener, app).await.expect("Server error");
}
