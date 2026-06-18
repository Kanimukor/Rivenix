pub fn normalize_phone(input: &str) -> Result<String, String> {
    let digits: String = input.chars().filter(|c| c.is_ascii_digit()).collect();

    let normalized = match digits.len() {
        11 if digits.starts_with('8') => format!("+7{}", &digits[1..]),
        11 if digits.starts_with('7') => format!("+{}", digits),
        10 => format!("+7{}", digits),
        _ => {
            return Err(
                "Введите корректный номер телефона России (+7, 10 цифр)".into(),
            );
        }
    };

    Ok(normalized)
}

pub fn format_phone_display(phone: &str) -> String {
    let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() == 11 && digits.starts_with('7') {
        format!(
            "+7 ({}) {}-{}-{}",
            &digits[1..4],
            &digits[4..7],
            &digits[7..9],
            &digits[9..11]
        )
    } else {
        phone.to_string()
    }
}

pub fn phone_for_sms_api(phone: &str) -> String {
    phone.chars().filter(|c| c.is_ascii_digit()).collect()
}
