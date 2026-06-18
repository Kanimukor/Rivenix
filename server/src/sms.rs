use crate::phone::phone_for_sms_api;
use serde::Deserialize;
use std::collections::HashMap;

#[derive(Clone)]
pub struct SmsConfig {
    pub api_key: Option<String>,
    pub dev_mode: bool,
}

#[derive(Debug, Deserialize)]
struct SmsRuSendResponse {
    status: String,
    status_code: Option<i32>,
    status_text: Option<String>,
    sms: Option<HashMap<String, SmsRuSmsItem>>,
}

#[derive(Debug, Deserialize)]
struct SmsRuSmsItem {
    status: String,
    status_code: Option<i32>,
    status_text: Option<String>,
}

pub async fn send_otp_sms(
    config: &SmsConfig,
    phone: &str,
    code: &str,
    client_ip: Option<&str>,
) -> Result<(), String> {
    let message = format!("Rivenix: код подтверждения {code}");

    if config.dev_mode {
        tracing::warn!("SMS DEV [{phone}] ip={client_ip:?}: {code}");
        return Ok(());
    }

    let api_key = config
        .api_key
        .as_ref()
        .ok_or("SMS не настроен. Укажите RIVENIX_SMS_API_KEY на сервере.")?;

    let to = phone_for_sms_api(phone);
    let mut url = format!(
        "https://sms.ru/sms/send?api_id={}&to={}&msg={}&json=1",
        urlencoding::encode(api_key),
        urlencoding::encode(&to),
        urlencoding::encode(&message),
    );

    if let Some(ip) = client_ip.filter(|ip| !ip.is_empty()) {
        url.push_str("&ip=");
        url.push_str(&urlencoding::encode(ip));
    } else {
        tracing::warn!("SMS send without client IP — SMS.ru may reject delivery");
    }

    let response = reqwest::get(&url)
        .await
        .map_err(|e| format!("Ошибка отправки SMS: {e}"))?;

    let body: SmsRuSendResponse = response
        .json()
        .await
        .map_err(|e| format!("Некорректный ответ SMS-сервиса: {e}"))?;

    if body.status != "OK" {
        return Err(body
            .status_text
            .unwrap_or_else(|| format!("Ошибка SMS.ru (код {})", body.status_code.unwrap_or(-1))));
    }

    if let Some(sms_map) = body.sms {
        for (key, item) in sms_map {
            if item.status == "OK" {
                tracing::info!("SMS accepted for {key}, code {}", item.status_code.unwrap_or(0));
                return Ok(());
            }
            return Err(item.status_text.unwrap_or_else(|| {
                format!(
                    "SMS не отправлено (код {})",
                    item.status_code.unwrap_or(-1)
                )
            }));
        }
    }

    if body.status_code == Some(100) {
        Ok(())
    } else {
        Err(body
            .status_text
            .unwrap_or_else(|| "Не удалось отправить SMS".into()))
    }
}
