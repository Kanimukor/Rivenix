use crate::models::*;
use chrono::{Datelike, Local, NaiveDate};
use rusqlite::{params, Connection, Result as SqlResult};
use std::path::Path;
use uuid::Uuid;

pub struct Database {
    conn: Connection,
}

impl Database {
    pub fn new(path: &Path) -> SqlResult<Self> {
        let conn = Connection::open(path)?;
        let db = Self { conn };
        db.init_schema()?;
        db.migrate_schema()?;
        db.seed_defaults()?;
        db.migrate_categories()?;
        Ok(db)
    }

    fn init_schema(&self) -> SqlResult<()> {
        self.conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS categories (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
                is_default INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
                amount REAL NOT NULL,
                category_id TEXT NOT NULL,
                comment TEXT NOT NULL DEFAULT '',
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (category_id) REFERENCES categories(id)
            );

            CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);
            CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);
            ",
        )?;
        Ok(())
    }

    fn migrate_schema(&self) -> SqlResult<()> {
        self.conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS profiles (
                id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL CHECK(status IN ('high', 'medium', 'low')) DEFAULT 'medium',
                created_at TEXT NOT NULL
            );
            ",
        )?;

        let has_profile_col: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('transactions') WHERE name = 'profile_id'",
            [],
            |row| row.get(0),
        )?;

        if has_profile_col == 0 {
            self.conn.execute(
                "ALTER TABLE transactions ADD COLUMN profile_id TEXT REFERENCES profiles(id)",
                [],
            )?;
        }

        self.migrate_user_isolation()?;
        self.migrate_phone_auth()?;
        Ok(())
    }

    fn migrate_phone_auth(&self) -> SqlResult<()> {
        self.add_column_if_missing("users", "phone", "TEXT")?;
        self.conn.execute_batch(
            "
            CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL;

            CREATE TABLE IF NOT EXISTS sms_otp (
                id TEXT PRIMARY KEY,
                phone TEXT NOT NULL,
                purpose TEXT NOT NULL CHECK(purpose IN ('register', 'login')),
                code_hash TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_sms_otp_phone ON sms_otp(phone, purpose);
            ",
        )?;
        self.add_column_if_missing("sms_otp", "client_ip", "TEXT")?;
        Ok(())
    }

    fn add_column_if_missing(&self, table: &str, column: &str, col_type: &str) -> SqlResult<()> {
        let count: i64 = self.conn.query_row(
            &format!("SELECT COUNT(*) FROM pragma_table_info('{table}') WHERE name = ?1"),
            params![column],
            |row| row.get(0),
        )?;
        if count == 0 {
            self.conn.execute(
                &format!("ALTER TABLE {table} ADD COLUMN {column} {col_type}"),
                [],
            )?;
        }
        Ok(())
    }

    fn migrate_user_isolation(&self) -> SqlResult<()> {
        self.add_column_if_missing("categories", "user_id", "TEXT")?;
        self.add_column_if_missing("transactions", "user_id", "TEXT")?;
        self.add_column_if_missing("profiles", "user_id", "TEXT")?;

        let first_user: Option<String> = self
            .conn
            .query_row(
                "SELECT id FROM users ORDER BY created_at ASC LIMIT 1",
                [],
                |row| row.get(0),
            )
            .ok();

        if let Some(uid) = &first_user {
            self.conn.execute(
                "UPDATE categories SET user_id = ?1 WHERE user_id IS NULL",
                params![uid],
            )?;
            self.conn.execute(
                "UPDATE transactions SET user_id = ?1 WHERE user_id IS NULL",
                params![uid],
            )?;
            self.conn.execute(
                "UPDATE profiles SET user_id = ?1 WHERE user_id IS NULL",
                params![uid],
            )?;
        }

        self.conn.execute_batch(
            "
            CREATE INDEX IF NOT EXISTS idx_categories_user ON categories(user_id);
            CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id);
            CREATE INDEX IF NOT EXISTS idx_profiles_user ON profiles(user_id);
            ",
        )?;
        Ok(())
    }

    fn seed_defaults(&self) -> SqlResult<()> {
        Ok(())
    }

    const DEFAULT_CATEGORIES: &'static [(&'static str, &'static str)] = &[
        ("Зарплата", "income"),
        ("Услуги", "income"),
        ("Прочий доход", "income"),
        ("На вложение", "expense"),
        ("Прочий расход", "expense"),
    ];

    fn seed_user_categories(&self, user_id: &str) -> SqlResult<()> {
        for (name, cat_type) in Self::DEFAULT_CATEGORIES {
            self.conn.execute(
                "INSERT INTO categories (id, name, type, is_default, user_id) VALUES (?1, ?2, ?3, 1, ?4)",
                params![Uuid::new_v4().to_string(), name, cat_type, user_id],
            )?;
        }
        Ok(())
    }

    pub fn register_user(&self, username: &str, password: &str) -> SqlResult<User> {
        let username = username.trim();
        if username.len() < 6 {
            return Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CONSTRAINT),
                Some("Логин должен быть не менее 6 символов".into()),
            ));
        }
        if password.len() < 8 {
            return Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CONSTRAINT),
                Some("Пароль должен быть не менее 8 символов".into()),
            ));
        }
        if self.get_user_by_username(username)?.is_some() {
            return Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CONSTRAINT),
                Some("Пользователь с таким логином уже существует".into()),
            ));
        }

        let id = Uuid::new_v4().to_string();
        let hash = bcrypt::hash(password, bcrypt::DEFAULT_COST).map_err(|e| {
            rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_INTERNAL),
                Some(e.to_string()),
            )
        })?;
        let now = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
        self.conn.execute(
            "INSERT INTO users (id, username, password_hash, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![id, username, hash, now],
        )?;
        self.seed_user_categories(&id)?;
        Ok(User {
            id,
            username: username.to_string(),
            password_hash: hash,
            phone: None,
        })
    }

    fn ensure_user_categories(&self, user_id: &str) -> SqlResult<()> {
        for (name, cat_type) in Self::DEFAULT_CATEGORIES {
            let exists: i64 = self.conn.query_row(
                "SELECT COUNT(*) FROM categories WHERE name = ?1 AND type = ?2 AND user_id = ?3",
                params![name, cat_type, user_id],
                |row| row.get(0),
            )?;
            if exists == 0 {
                self.conn.execute(
                    "INSERT INTO categories (id, name, type, is_default, user_id) VALUES (?1, ?2, ?3, 1, ?4)",
                    params![Uuid::new_v4().to_string(), name, cat_type, user_id],
                )?;
            }
        }
        Ok(())
    }

    fn migrate_categories(&self) -> SqlResult<()> {
        let mut stmt = self.conn.prepare("SELECT id FROM users")?;
        let users: Vec<String> = stmt
            .query_map([], |row| row.get(0))?
            .filter_map(|r| r.ok())
            .collect();
        for user_id in users {
            self.ensure_user_categories(&user_id)?;
            let to_remove_income = ["Продажи"];
            let to_remove_expense = ["Аренда", "Зарплата", "Маркетинг", "Налоги", "Офис"];
            for name in to_remove_income {
                self.try_remove_default_category(&user_id, name, "income")?;
            }
            for name in to_remove_expense {
                self.try_remove_default_category(&user_id, name, "expense")?;
            }
        }
        Ok(())
    }

    fn try_remove_default_category(
        &self,
        user_id: &str,
        name: &str,
        cat_type: &str,
    ) -> SqlResult<()> {
        let id: Option<String> = self
            .conn
            .query_row(
                "SELECT id FROM categories WHERE name = ?1 AND type = ?2 AND is_default = 1 AND user_id = ?3",
                params![name, cat_type, user_id],
                |row| row.get(0),
            )
            .ok();

        if let Some(id) = id {
            let in_use: i64 = self.conn.query_row(
                "SELECT COUNT(*) FROM transactions WHERE category_id = ?1 AND user_id = ?2",
                params![id, user_id],
                |row| row.get(0),
            )?;
            if in_use == 0 {
                self.conn
                    .execute("DELETE FROM categories WHERE id = ?1", params![id])?;
            }
        }
        Ok(())
    }

    pub fn get_user_by_username(&self, username: &str) -> SqlResult<Option<User>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, username, password_hash, phone FROM users WHERE username = ?1",
        )?;
        let mut rows = stmt.query(params![username])?;
        if let Some(row) = rows.next()? {
            Ok(Some(User {
                id: row.get(0)?,
                username: row.get(1)?,
                password_hash: row.get(2)?,
                phone: row.get(3)?,
            }))
        } else {
            Ok(None)
        }
    }

    pub fn get_user_by_phone(&self, phone: &str) -> SqlResult<Option<User>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, username, password_hash, phone FROM users WHERE phone = ?1")?;
        let mut rows = stmt.query(params![phone])?;
        if let Some(row) = rows.next()? {
            Ok(Some(User {
                id: row.get(0)?,
                username: row.get(1)?,
                password_hash: row.get(2)?,
                phone: row.get(3)?,
            }))
        } else {
            Ok(None)
        }
    }

    pub fn register_user_by_phone(&self, phone: &str, display_name: &str) -> SqlResult<User> {
        if self.get_user_by_phone(phone)?.is_some() {
            return Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CONSTRAINT),
                Some("Пользователь с этим номером уже зарегистрирован".into()),
            ));
        }

        let id = Uuid::new_v4().to_string();
        let now = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
        self.conn.execute(
            "INSERT INTO users (id, username, password_hash, phone, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, display_name, crate::models::SMS_AUTH_MARKER, phone, now],
        )?;
        self.seed_user_categories(&id)?;
        Ok(User {
            id,
            username: display_name.to_string(),
            password_hash: crate::models::SMS_AUTH_MARKER.to_string(),
            phone: Some(phone.to_string()),
        })
    }

    pub fn can_change_password(&self, user_id: &str) -> SqlResult<bool> {
        let user = self
            .get_user_by_id(user_id)?
            .ok_or_else(|| {
                rusqlite::Error::SqliteFailure(
                    rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_NOTFOUND),
                    Some("Пользователь не найден".into()),
                )
            })?;
        Ok(user.password_hash != crate::models::SMS_AUTH_MARKER)
    }

    pub fn create_sms_otp(
        &self,
        phone: &str,
        purpose: &str,
        code: &str,
        ttl_secs: i64,
        client_ip: Option<&str>,
    ) -> SqlResult<()> {
        let now = Local::now();
        let created_at = now.format("%Y-%m-%d %H:%M:%S").to_string();
        let expires_at = (now + chrono::Duration::seconds(ttl_secs))
            .format("%Y-%m-%d %H:%M:%S")
            .to_string();

        let hash = bcrypt::hash(code, bcrypt::DEFAULT_COST).map_err(|e| {
            rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_INTERNAL),
                Some(e.to_string()),
            )
        })?;

        self.conn.execute(
            "DELETE FROM sms_otp WHERE phone = ?1 AND purpose = ?2",
            params![phone, purpose],
        )?;

        self.conn.execute(
            "INSERT INTO sms_otp (id, phone, purpose, code_hash, attempts, expires_at, created_at, client_ip) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7)",
            params![Uuid::new_v4().to_string(), phone, purpose, hash, expires_at, created_at, client_ip],
        )?;
        Ok(())
    }

    pub fn sms_ip_rate_limit_exceeded(&self, client_ip: &str, max_per_hour: i64) -> SqlResult<bool> {
        let since = (Local::now() - chrono::Duration::hours(1))
            .format("%Y-%m-%d %H:%M:%S")
            .to_string();
        let count: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM sms_otp WHERE client_ip = ?1 AND created_at >= ?2",
            params![client_ip, since],
            |row| row.get(0),
        )?;
        Ok(count >= max_per_hour)
    }

    pub fn sms_cooldown_remaining(&self, phone: &str, purpose: &str, cooldown_secs: i64) -> SqlResult<i64> {
        let latest: Option<String> = self.conn.query_row(
            "SELECT created_at FROM sms_otp WHERE phone = ?1 AND purpose = ?2 ORDER BY created_at DESC LIMIT 1",
            params![phone, purpose],
            |row| row.get(0),
        ).ok();

        if let Some(created_at) = latest {
            if let Ok(created) = chrono::NaiveDateTime::parse_from_str(&created_at, "%Y-%m-%d %H:%M:%S") {
                let elapsed = Local::now().naive_local() - created;
                let remaining = cooldown_secs - elapsed.num_seconds();
                if remaining > 0 {
                    return Ok(remaining);
                }
            }
        }
        Ok(0)
    }

    pub fn verify_sms_otp(&self, phone: &str, purpose: &str, code: &str) -> SqlResult<bool> {
        let row: Option<(String, String, i64, String)> = self.conn.query_row(
            "SELECT id, code_hash, attempts, expires_at FROM sms_otp WHERE phone = ?1 AND purpose = ?2 ORDER BY created_at DESC LIMIT 1",
            params![phone, purpose],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        ).ok();

        let Some((id, hash, attempts, expires_at)) = row else {
            return Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CONSTRAINT),
                Some("Код не найден. Запросите новый.".into()),
            ));
        };

        if attempts >= 5 {
            self.conn.execute("DELETE FROM sms_otp WHERE id = ?1", params![id])?;
            return Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CONSTRAINT),
                Some("Превышено число попыток. Запросите новый код.".into()),
            ));
        }

        if let Ok(exp) = chrono::NaiveDateTime::parse_from_str(&expires_at, "%Y-%m-%d %H:%M:%S") {
            if Local::now().naive_local() > exp {
                self.conn.execute("DELETE FROM sms_otp WHERE id = ?1", params![id])?;
                return Err(rusqlite::Error::SqliteFailure(
                    rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CONSTRAINT),
                    Some("Код истёк. Запросите новый.".into()),
                ));
            }
        }

        let valid = bcrypt::verify(code, &hash).unwrap_or(false);
        if valid {
            self.conn.execute("DELETE FROM sms_otp WHERE id = ?1", params![id])?;
            Ok(true)
        } else {
            self.conn.execute(
                "UPDATE sms_otp SET attempts = attempts + 1 WHERE id = ?1",
                params![id],
            )?;
            Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CONSTRAINT),
                Some("Неверный код".into()),
            ))
        }
    }

    pub fn get_user_by_id(&self, id: &str) -> SqlResult<Option<User>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, username, password_hash, phone FROM users WHERE id = ?1")?;
        let mut rows = stmt.query(params![id])?;
        if let Some(row) = rows.next()? {
            Ok(Some(User {
                id: row.get(0)?,
                username: row.get(1)?,
                password_hash: row.get(2)?,
                phone: row.get(3)?,
            }))
        } else {
            Ok(None)
        }
    }

    pub fn update_password(&self, user_id: &str, hash: &str) -> SqlResult<()> {
        self.conn.execute(
            "UPDATE users SET password_hash = ?1 WHERE id = ?2",
            params![hash, user_id],
        )?;
        Ok(())
    }

    /// Находит пользователя по логину или создаёт его; пароль в БД синхронизируется с переданным.
    pub fn sync_password_user(&self, username: &str, password: &str) -> SqlResult<User> {
        let hash = bcrypt::hash(password, bcrypt::DEFAULT_COST).map_err(|e| {
            rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_INTERNAL),
                Some(e.to_string()),
            )
        })?;

        if let Some(user) = self.get_user_by_username(username)? {
            self.update_password(&user.id, &hash)?;
            Ok(User {
                password_hash: hash,
                ..user
            })
        } else {
            self.register_user(username, password)
        }
    }

    pub fn get_balance(&self, user_id: &str) -> SqlResult<f64> {
        let income: f64 = self.conn.query_row(
            "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'income' AND user_id = ?1",
            params![user_id],
            |row| row.get(0),
        )?;
        let expense: f64 = self.conn.query_row(
            "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'expense' AND user_id = ?1",
            params![user_id],
            |row| row.get(0),
        )?;
        Ok(income - expense)
    }

    const TX_SELECT: &'static str = "
        SELECT t.id, t.type, t.amount, t.category_id, t.comment, t.date, t.time, t.created_at,
               c.name, t.profile_id, p.full_name, p.status
        FROM transactions t
        JOIN categories c ON t.category_id = c.id
        LEFT JOIN profiles p ON t.profile_id = p.id
    ";

    fn map_transaction(row: &rusqlite::Row) -> SqlResult<Transaction> {
        Ok(Transaction {
            id: row.get(0)?,
            transaction_type: row.get(1)?,
            amount: row.get(2)?,
            category_id: row.get(3)?,
            comment: row.get(4)?,
            date: row.get(5)?,
            time: row.get(6)?,
            created_at: row.get(7)?,
            category_name: row.get(8)?,
            profile_id: row.get(9)?,
            profile_name: row.get(10)?,
            profile_status: row.get(11)?,
        })
    }

    pub fn get_transactions_by_date(&self, user_id: &str, date: &str) -> SqlResult<Vec<Transaction>> {
        let query = format!(
            "{} WHERE t.user_id = ?1 AND t.date = ?2 ORDER BY t.time DESC",
            Self::TX_SELECT
        );
        let mut stmt = self.conn.prepare(&query)?;
        let rows = stmt.query_map(params![user_id, date], Self::map_transaction)?;
        rows.collect()
    }

    pub fn get_transactions_by_range(
        &self,
        user_id: &str,
        start_date: &str,
        end_date: &str,
    ) -> SqlResult<Vec<Transaction>> {
        let query = format!(
            "{} WHERE t.user_id = ?1 AND t.date >= ?2 AND t.date <= ?3 ORDER BY t.date, t.time",
            Self::TX_SELECT
        );
        let mut stmt = self.conn.prepare(&query)?;
        let rows = stmt.query_map(params![user_id, start_date, end_date], Self::map_transaction)?;
        rows.collect()
    }

    pub fn create_transaction(&self, user_id: &str, input: CreateTransactionInput) -> SqlResult<Transaction> {
        let id = Uuid::new_v4().to_string();
        let now = Local::now();
        let time = now.format("%H:%M:%S").to_string();
        let created_at = now.format("%Y-%m-%d %H:%M:%S").to_string();

        self.conn.execute(
            "INSERT INTO transactions (id, type, amount, category_id, comment, date, time, created_at, profile_id, user_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                id,
                input.transaction_type,
                input.amount,
                input.category_id,
                input.comment,
                input.date,
                time,
                created_at,
                input.profile_id,
                user_id
            ],
        )?;

        let query = format!("{} WHERE t.id = ?1 AND t.user_id = ?2", Self::TX_SELECT);
        let mut stmt = self.conn.prepare(&query)?;
        stmt.query_row(params![id, user_id], Self::map_transaction)
    }

    pub fn update_transaction(&self, user_id: &str, input: UpdateTransactionInput) -> SqlResult<Transaction> {
        self.conn.execute(
            "UPDATE transactions SET type = ?1, amount = ?2, category_id = ?3, comment = ?4, date = ?5, profile_id = ?6
             WHERE id = ?7 AND user_id = ?8",
            params![
                input.transaction_type,
                input.amount,
                input.category_id,
                input.comment,
                input.date,
                input.profile_id,
                input.id,
                user_id
            ],
        )?;

        let query = format!("{} WHERE t.id = ?1 AND t.user_id = ?2", Self::TX_SELECT);
        let mut stmt = self.conn.prepare(&query)?;
        stmt.query_row(params![input.id, user_id], Self::map_transaction)
    }

    pub fn delete_transaction(&self, user_id: &str, id: &str) -> SqlResult<()> {
        self.conn.execute(
            "DELETE FROM transactions WHERE id = ?1 AND user_id = ?2",
            params![id, user_id],
        )?;
        Ok(())
    }

    pub fn get_daily_summaries(&self, user_id: &str, year: i32, month: u32) -> SqlResult<Vec<DailySummary>> {
        let start = format!("{:04}-{:02}-01", year, month);
        let last_day = days_in_month(year, month);
        let end = format!("{:04}-{:02}-{:02}", year, month, last_day);

        let mut stmt = self.conn.prepare(
            "SELECT date,
                    COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0)
             FROM transactions WHERE user_id = ?3 AND date >= ?1 AND date <= ?2
             GROUP BY date ORDER BY date",
        )?;
        let rows = stmt.query_map(params![start, end, user_id], |row| {
            let income: f64 = row.get(1)?;
            let expense: f64 = row.get(2)?;
            Ok(DailySummary {
                date: row.get(0)?,
                income,
                expense,
                profit: income - expense,
            })
        })?;
        rows.collect()
    }

    pub fn get_monthly_summaries(&self, user_id: &str, year: i32) -> SqlResult<Vec<MonthlySummary>> {
        let start = format!("{:04}-01-01", year);
        let end = format!("{:04}-12-31", year);

        let mut stmt = self.conn.prepare(
            "SELECT CAST(strftime('%m', date) AS INTEGER),
                    COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0)
             FROM transactions WHERE user_id = ?3 AND date >= ?1 AND date <= ?2
             GROUP BY strftime('%m', date) ORDER BY strftime('%m', date)",
        )?;
        let rows = stmt.query_map(params![start, end, user_id], |row| {
            let month: u32 = row.get(0)?;
            let income: f64 = row.get(1)?;
            let expense: f64 = row.get(2)?;
            Ok(MonthlySummary {
                year,
                month,
                income,
                expense,
                profit: income - expense,
            })
        })?;
        rows.collect()
    }

    pub fn get_statistics(
        &self,
        user_id: &str,
        period: &str,
        start_date: Option<&str>,
        end_date: Option<&str>,
    ) -> SqlResult<Vec<PeriodStats>> {
        match period {
            "week" => self.get_weekly_stats(user_id, start_date, end_date),
            "month" => self.get_monthly_stats(user_id, start_date, end_date),
            "year" => self.get_yearly_stats(user_id, start_date, end_date),
            "balance" => {
                let balance = self.get_balance(user_id)?;
                let income: f64 = self.conn.query_row(
                    "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'income' AND user_id = ?1",
                    params![user_id],
                    |row| row.get(0),
                )?;
                let expense: f64 = self.conn.query_row(
                    "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'expense' AND user_id = ?1",
                    params![user_id],
                    |row| row.get(0),
                )?;
                Ok(vec![PeriodStats {
                    label: "Общий баланс".into(),
                    start_date: String::new(),
                    end_date: String::new(),
                    income,
                    expense,
                    profit: balance,
                    growth_percent: None,
                }])
            }
            _ => Ok(vec![]),
        }
    }

    fn get_weekly_stats(
        &self,
        user_id: &str,
        start_date: Option<&str>,
        end_date: Option<&str>,
    ) -> SqlResult<Vec<PeriodStats>> {
        let (start, end) = resolve_range(start_date, end_date, 12);
        self.aggregate_by_period(
            user_id,
            &start,
            &end,
            "%Y-W%W",
            |label, s, e, income, expense| PeriodStats {
                label,
                start_date: s,
                end_date: e,
                income,
                expense,
                profit: income - expense,
                growth_percent: None,
            },
        )
    }

    fn get_monthly_stats(
        &self,
        user_id: &str,
        start_date: Option<&str>,
        end_date: Option<&str>,
    ) -> SqlResult<Vec<PeriodStats>> {
        let (start, end) = resolve_range(start_date, end_date, 12);
        let mut stats = self.aggregate_by_period(
            user_id,
            &start,
            &end,
            "%Y-%m",
            |label, s, e, income, expense| PeriodStats {
                label,
                start_date: s,
                end_date: e,
                income,
                expense,
                profit: income - expense,
                growth_percent: None,
            },
        )?;
        compute_growth(&mut stats);
        Ok(stats)
    }

    fn get_yearly_stats(
        &self,
        user_id: &str,
        start_date: Option<&str>,
        end_date: Option<&str>,
    ) -> SqlResult<Vec<PeriodStats>> {
        let (start, end) = resolve_range(start_date, end_date, 5);
        let mut stats = self.aggregate_by_period(
            user_id,
            &start,
            &end,
            "%Y",
            |label, s, e, income, expense| PeriodStats {
                label,
                start_date: s,
                end_date: e,
                income,
                expense,
                profit: income - expense,
                growth_percent: None,
            },
        )?;
        compute_growth(&mut stats);
        Ok(stats)
    }

    fn aggregate_by_period<F>(
        &self,
        user_id: &str,
        start: &str,
        end: &str,
        fmt: &str,
        mapper: F,
    ) -> SqlResult<Vec<PeriodStats>>
    where
        F: Fn(String, String, String, f64, f64) -> PeriodStats,
    {
        let query = format!(
            "SELECT strftime('{}', date) as period,
                    MIN(date), MAX(date),
                    COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0)
             FROM transactions WHERE user_id = ?3 AND date >= ?1 AND date <= ?2
             GROUP BY strftime('{}', date) ORDER BY period",
            fmt, fmt
        );
        let mut stmt = self.conn.prepare(&query)?;
        let rows = stmt.query_map(params![start, end, user_id], |row| {
            let label: String = row.get(0)?;
            let s: String = row.get(1)?;
            let e: String = row.get(2)?;
            let income: f64 = row.get(3)?;
            let expense: f64 = row.get(4)?;
            Ok(mapper(label, s, e, income, expense))
        })?;
        rows.collect()
    }

    pub fn get_category_breakdown(
        &self,
        user_id: &str,
        start_date: &str,
        end_date: &str,
        transaction_type: &str,
    ) -> SqlResult<Vec<CategoryBreakdown>> {
        let total: f64 = self.conn.query_row(
            "SELECT COALESCE(SUM(amount), 0) FROM transactions
             WHERE user_id = ?4 AND date >= ?1 AND date <= ?2 AND type = ?3",
            params![start_date, end_date, transaction_type, user_id],
            |row| row.get(0),
        )?;

        let mut stmt = self.conn.prepare(
            "SELECT t.category_id, c.name, COALESCE(SUM(t.amount), 0)
             FROM transactions t JOIN categories c ON t.category_id = c.id
             WHERE t.user_id = ?4 AND t.date >= ?1 AND t.date <= ?2 AND t.type = ?3
             GROUP BY t.category_id ORDER BY SUM(t.amount) DESC",
        )?;
        let rows = stmt.query_map(
            params![start_date, end_date, transaction_type, user_id],
            |row| {
                let amount: f64 = row.get(2)?;
                let percentage = if total > 0.0 {
                    (amount / total) * 100.0
                } else {
                    0.0
                };
                Ok(CategoryBreakdown {
                    category_id: row.get(0)?,
                    category_name: row.get(1)?,
                    amount,
                    percentage,
                })
            },
        )?;
        rows.collect()
    }

    pub fn get_categories(&self, user_id: &str) -> SqlResult<Vec<Category>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, type, is_default FROM categories WHERE user_id = ?1 ORDER BY name",
        )?;
        let rows = stmt.query_map(params![user_id], |row| {
            Ok(Category {
                id: row.get(0)?,
                name: row.get(1)?,
                category_type: row.get(2)?,
                is_default: row.get::<_, i32>(3)? != 0,
            })
        })?;
        rows.collect()
    }

    pub fn create_category(&self, user_id: &str, name: &str, category_type: &str) -> SqlResult<Category> {
        let id = Uuid::new_v4().to_string();
        self.conn.execute(
            "INSERT INTO categories (id, name, type, is_default, user_id) VALUES (?1, ?2, ?3, 0, ?4)",
            params![id, name, category_type, user_id],
        )?;
        Ok(Category {
            id,
            name: name.to_string(),
            category_type: category_type.to_string(),
            is_default: false,
        })
    }

    pub fn delete_category(&self, user_id: &str, id: &str) -> SqlResult<()> {
        let in_use: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM transactions WHERE category_id = ?1 AND user_id = ?2",
            params![id, user_id],
            |row| row.get(0),
        )?;
        if in_use > 0 {
            return Err(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CONSTRAINT),
                Some("Категория используется в транзакциях".into()),
            ));
        }
        self.conn.execute(
            "DELETE FROM categories WHERE id = ?1 AND user_id = ?2 AND is_default = 0",
            params![id, user_id],
        )?;
        Ok(())
    }

    pub fn search_transactions(&self, user_id: &str, query: &str) -> SqlResult<Vec<Transaction>> {
        let pattern = format!("%{}%", query);
        let sql = format!(
            "{} WHERE t.user_id = ?2 AND (t.comment LIKE ?1 OR c.name LIKE ?1 OR CAST(t.amount AS TEXT) LIKE ?1
             OR p.full_name LIKE ?1 OR p.phone LIKE ?1)
             ORDER BY t.date DESC, t.time DESC LIMIT 100",
            Self::TX_SELECT
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params![pattern, user_id], Self::map_transaction)?;
        rows.collect()
    }

    pub fn get_profiles(&self, user_id: &str) -> SqlResult<Vec<Profile>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, full_name, phone, description, status, created_at FROM profiles WHERE user_id = ?1 ORDER BY full_name",
        )?;
        let rows = stmt.query_map(params![user_id], |row| {
            Ok(Profile {
                id: row.get(0)?,
                full_name: row.get(1)?,
                phone: row.get(2)?,
                description: row.get(3)?,
                status: row.get(4)?,
                created_at: row.get(5)?,
            })
        })?;
        rows.collect()
    }

    pub fn get_profile_by_id(&self, user_id: &str, id: &str) -> SqlResult<Option<Profile>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, full_name, phone, description, status, created_at FROM profiles WHERE id = ?1 AND user_id = ?2",
        )?;
        let mut rows = stmt.query(params![id, user_id])?;
        if let Some(row) = rows.next()? {
            Ok(Some(Profile {
                id: row.get(0)?,
                full_name: row.get(1)?,
                phone: row.get(2)?,
                description: row.get(3)?,
                status: row.get(4)?,
                created_at: row.get(5)?,
            }))
        } else {
            Ok(None)
        }
    }

    pub fn create_profile(&self, user_id: &str, input: CreateProfileInput) -> SqlResult<Profile> {
        let id = Uuid::new_v4().to_string();
        let created_at = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
        self.conn.execute(
            "INSERT INTO profiles (id, full_name, phone, description, status, created_at, user_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                id,
                input.full_name,
                input.phone,
                input.description,
                input.status,
                created_at,
                user_id
            ],
        )?;
        Ok(Profile {
            id,
            full_name: input.full_name,
            phone: input.phone,
            description: input.description,
            status: input.status,
            created_at,
        })
    }

    pub fn update_profile(&self, user_id: &str, input: UpdateProfileInput) -> SqlResult<Profile> {
        self.conn.execute(
            "UPDATE profiles SET full_name = ?1, phone = ?2, description = ?3, status = ?4 WHERE id = ?5 AND user_id = ?6",
            params![
                input.full_name,
                input.phone,
                input.description,
                input.status,
                input.id,
                user_id
            ],
        )?;
        self.get_profile_by_id(user_id, &input.id)?
            .ok_or_else(|| {
                rusqlite::Error::SqliteFailure(
                    rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_NOTFOUND),
                    Some("Профиль не найден".into()),
                )
            })
    }

    pub fn delete_profile(&self, user_id: &str, id: &str) -> SqlResult<()> {
        self.conn.execute(
            "UPDATE transactions SET profile_id = NULL WHERE profile_id = ?1 AND user_id = ?2",
            params![id, user_id],
        )?;
        self.conn.execute(
            "DELETE FROM profiles WHERE id = ?1 AND user_id = ?2",
            params![id, user_id],
        )?;
        Ok(())
    }

    pub fn get_category_statistics(
        &self,
        user_id: &str,
        category_ids: &[String],
        start_date: Option<&str>,
        end_date: Option<&str>,
    ) -> SqlResult<Vec<CategoryStat>> {
        if category_ids.is_empty() {
            return Ok(vec![]);
        }

        let (start, end) = resolve_range(start_date, end_date, 12);
        let placeholders: String = category_ids
            .iter()
            .enumerate()
            .map(|(i, _)| format!("?{}", i + 4))
            .collect::<Vec<_>>()
            .join(", ");

        let query = format!(
            "SELECT t.category_id, c.name, c.type,
                    COALESCE(SUM(t.amount), 0), COUNT(t.id)
             FROM transactions t
             JOIN categories c ON t.category_id = c.id
             WHERE t.user_id = ?3 AND t.date >= ?1 AND t.date <= ?2 AND t.category_id IN ({})
             GROUP BY t.category_id
             ORDER BY c.type, SUM(t.amount) DESC",
            placeholders
        );

        let mut stmt = self.conn.prepare(&query)?;
        let mut params_vec: Vec<Box<dyn rusqlite::types::ToSql>> = vec![
            Box::new(start.clone()),
            Box::new(end.clone()),
            Box::new(user_id.to_string()),
        ];
        for id in category_ids {
            params_vec.push(Box::new(id.clone()));
        }
        let params_refs: Vec<&dyn rusqlite::types::ToSql> =
            params_vec.iter().map(|p| p.as_ref()).collect();

        let rows = stmt.query_map(params_refs.as_slice(), |row| {
            Ok(CategoryStat {
                category_id: row.get(0)?,
                category_name: row.get(1)?,
                category_type: row.get(2)?,
                total: row.get(3)?,
                transaction_count: row.get(4)?,
            })
        })?;
        rows.collect()
    }
}

fn days_in_month(year: i32, month: u32) -> u32 {
    let (y, m) = if month == 12 {
        (year + 1, 1u32)
    } else {
        (year, month + 1)
    };
    NaiveDate::from_ymd_opt(y, m, 1)
        .and_then(|d| d.pred_opt().map(|p| p.day()))
        .unwrap_or(28)
}

fn resolve_range(start: Option<&str>, end: Option<&str>, default_months: i32) -> (String, String) {
    let today = Local::now().date_naive();
    let end_d = end
        .and_then(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok())
        .unwrap_or(today);
    let start_d = start
        .and_then(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok())
        .unwrap_or_else(|| {
            end_d - chrono::Duration::days((default_months * 30) as i64)
        });
    (
        start_d.format("%Y-%m-%d").to_string(),
        end_d.format("%Y-%m-%d").to_string(),
    )
}

fn compute_growth(stats: &mut [PeriodStats]) {
    for i in 1..stats.len() {
        let prev = stats[i - 1].profit;
        let curr = stats[i].profit;
        stats[i].growth_percent = if prev != 0.0 {
            Some(((curr - prev) / prev.abs()) * 100.0)
        } else if curr != 0.0 {
            Some(100.0)
        } else {
            Some(0.0)
        };
    }
}
