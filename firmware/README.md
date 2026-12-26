# Firmware

`sensor_node/` dört LDR'yi okur, tarayıcıya yayınlar ve LDR1 ile LDR2'ye göre GPIO 25'teki servoyu 20–160° arasında döndürür. Işık normale dönünce servo 90°'ye gelir. Ağdan komut kabul etmez; S, X, C ve B komutları yalnızca Serial Monitor'dan çalışır.

| Dosya | İçerik |
|---|---|
| `sensor_node.ino` | Ölçüm, Wi-Fi, WebSocket ve HTTP. Ayarlar dosyanın başındadır |
| `telemetry.h` | Paket biçimi, yumuşatma, zamanlama. Arduino'ya bağımlı değildir |
| `servo_tracker.h` | Servonun ne zaman ve nereye döneceği, denenmiş sınırlar. Arduino'ya bağımlı değildir |
| `secrets.h` | Wi-Fi adı ve parolası. Git'e girmez |
| `secrets.example.h` | Örnek şablon. `secrets.h` adıyla kopyalanır. Buraya gerçek bilgi yazma |

- **Kart:** ESP32 Dev Module, "esp32 by Espressif Systems" 3.3.8
- **Ek kütüphane:** yok. Servo, kart paketindeki LEDC ile sürülür. WebSocket ve HTTP, kart paketindeki `esp_http_server` ile çalışır

ESP32 yerel Wi-Fi ağına bağlanır (`WIFI_STA`), adresini yönlendiriciden alır ve Serial Monitor'a yazar. Brownout koruması açıktır.

`servo_test/`, `wifi_test/` ve `ap_test/`, kartta denenen programların yedeğidir. Parola içerdikleri için git'e girmezler.

Adım adım kurulum: [Gerçek donanım testi](../docs/hardware-test.md). Paket kuralları: [Telemetri protokolü v1](../docs/protocol-v1.md).

Tarayıcı sanal panellerin yönünü dört LDR'den kendisi hesaplar. Servo açısı telemetride yoktur; fiziksel servo ile sanal paneller birbirinden bağımsızdır ve aynı açıda olmaları beklenmez.
