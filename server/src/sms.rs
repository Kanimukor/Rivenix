use crate::phone::phone_for_sms_api;
use serde::Deserialize;

#[derive(Clone)]
pub struct SmsConfig {
    pub api_key: Option<String>,
    pub dev_mode: bool,
}

#[derive(Debug, Deserialize)]
struct SmsRuResponse {
    status: String,
    status_code: Option<i32>,
    status_text: Option<String>,
}

pub async fn send_otp_sms(config: &SmsConfig, phone: &str, code: &str) -> Result<(), String> {
    let message = format!("Rivenix: код подтверждения {code}");

    if config.dev_mode {
        tracing::warn!("SMS DEV [{phone}]: {code}");
        return Ok(());
    }

    let api_key = config
        .api_key
        .as_ref()
        .ok_or("SMS не настроен. Укажите RIVENIX_SMS_API_KEY на сервере.")?;

    let to = phone_for_sms_api(phone);
    let url = format!(
        "https://sms.ru/sms/send?api_id={}&to={}&msg={}&json=1",
        urlencoding::encode(api_key),
        urlencoding::encode(&to),
        urlencoding::encode(&message),
    );

    let response = reqwest::get(&url)
        .await
        .map_err(|e| format!("Ошибка отправки SMS: {e}"))?;

    let body: SmsRuResponse = response
        .json()
        .await
        .map_err(|e| format!("Некорректный ответ SMS-сервиса: {e}"))?;

    if body.status == "OK" {
        Ok(())
    } else {
        Err(body
            .status_text
            .unwrap_or_else(|| "Не удалось отправить SMS".into()))
    }
}
