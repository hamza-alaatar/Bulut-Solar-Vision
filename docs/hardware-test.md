# Gerçek donanım testi

Tarih: 25 Aralık 2026. Firmware: `sensor-node-0.5.0`, `firmware/sensor_node/sensor_node.ino`.

**Gerçek kartta doğrulanan:** Önceki sürüm (0.4.0) kartta çalışıyor: dört LDR, servo, Wi-Fi ve WebSocket. Bilgisayar 50 saniyede 999 paket aldı.

**Henüz doğrulanmayan:** 0.5.0 ile gelen 20–160° sınırı, ortam ışığı kalibrasyonu ve 90°'ye dönüş.

## LDR bağlantısı

| Sensör | Konum | GPIO |
|---|---|---|
| LDR1 | Sol üst | 34 |
| LDR2 | Sağ üst | 35 |
| LDR3 | Sol alt | 32 |
| LDR4 | Sağ alt | 33 |

Her sensör için: **3V3 → LDR → GPIO → 10 kΩ → GND**. GPIO, LDR ile direncin birleştiği noktaya bağlanır. Bu sırada ışık arttıkça değer artar; LDR ile direnç yer değiştirirse değer ters yönde değişir. 5V kullanma, pinlere zarar verir.

## Servo bağlantısı

| Servo ucu | Bağlantı |
|---|---|
| Sinyal | GPIO 25 |
| Artı | Harici, regüle servo beslemesi. ESP32'nin 3V3 pininden besleme |
| Eksi | Harici beslemenin eksisi **ve** ESP32 GND (ortak toprak) |

Servoyu yalnızca LDR1 ve LDR2 yönetir. LDR1 daha parlaksa komut açısı artar, LDR2 daha parlaksa azalır: 30 ms'de en çok 1°. Fark 30 veya altındaysa, ışık azsa (ortalama 40'ın altı), iki sensörden biri 0 veya doygunsa ya da 20°/160° sınırına gelindiyse servo bekler. Darbe aralığı değişmedi: 600–2400 µs hâlâ 0–180°'ye karşılık gelir, yalnızca komut sınırlandı. Takip Wi-Fi'ye ve tarayıcıya bağlı değildir.

## Ortam ışığı ve 90°'ye dönüş

**B** komutu, servo 90°'deyken LDR1 ve LDR2'nin normal oda ışığındaki değerini kaydeder. Değer kartta saklanır, yeniden başlatınca kaybolmaz. Elini veya lambayı çektiğinde iki sensör de bu değere döner ve 500 ms orada kalırsa servo aynı yavaş hızla 90°'ye gider.

| Ayar (`servo_tracker.h`) | Değer | Anlamı |
|---|---|---|
| `AMBIENT_LEVEL_ENTER` / `EXIT` | 40 / 60 | İki sensörün ortalaması kayıttan en çok bu kadar farklı olabilir |
| `AMBIENT_BALANCE_ENTER` / `EXIT` | 25 / 40 | LDR1 − LDR2 farkı kayıttan en çok bu kadar farklı olabilir |
| `AMBIENT_CONFIRM_MS` | 500 | Dönüşten önceki bekleme |
| `AMBIENT_RETRY_MS` | 5000 | Arka arkaya üç dönüş yarıda kalırsa kullanılan bekleme |

- İki sensör eşit ama kayıttan belirgin biçimde parlaksa servo `BALANCED` durumunda kalır, 90°'ye dönmez.
- Oda ışığı belirgin değişirse kayıt artık uymaz ve servo son açısında kalır. **B**'yi yeniden gönder.
- İki sensör eşitken ışığın yönü bilinemez. Oda ışığıyla aynı değerleri veren zayıf bir lamba, oda ışığı sayılır.

## 1. Yükleme

1. ESP32'yi kısa ve veri taşıyan bir USB kablosuyla doğrudan bilgisayara tak.
2. Arduino IDE'de `sensor_node` açıksa pencereyi **kaydetmeden kapat**, sonra `firmware/sensor_node/sensor_node.ino` dosyasını yeniden aç. İlk satır `// Bulut Solar Vision - Sensor Node` olmalı.
3. **Tools > Board > esp32 > ESP32 Dev Module** seç. Paket sürümü 3.3.8, ek kütüphane gerekmez.
4. **Tools > Port** altında ESP32'nin portunu seç. Bluetooth portlarını seçme.
5. **Upload**'a bas. "Connecting…" yazısında takılırsa **BOOT** düğmesini basılı tut. İlk derleme birkaç dakika sürebilir.

**Önce Wi-Fi parolasını yaz:** Arduino IDE'de `secrets.h` sekmesini aç, `WIFI_PASSWORD` satırındaki tırnakların arasına parolayı yaz ve kaydet; ağ adını da aynı yerde ver. Dosya yoksa `secrets.example.h` dosyasını bu adla kopyala. Parola boşsa program derlenmez ve bunu söyler. Bu dosya git'e girmez.

## 2. Serial Monitor

115200 baud seç, **EN** düğmesine bas. Beklenen çıktı:

```
LAST RESET: NORMAL
AMBIENT REFERENCE: none. Send B in normal room light.
SERVO READY
WiFi: CONNECTING to "AĞ ADI"
========================================
BULUT SOLAR VISION
WIFI CONNECTED
IP ADDRESS: 192.168.1.50
WEBSOCKET: ws://192.168.1.50/ws
HTTP: http://192.168.1.50/api/v1/sensors
SIGNAL: -76 dBm
========================================
LDR1: 450 | LDR2: 250 | LDR3: 300 | LDR4: 500 | SERVO: 97 | DIFF: 200 | STATUS: TRACKING LEFT | REF: 0/0
NETWORK: signal -76 dBm | browsers 0 | packets 100 | uptime 7 s
```

Sayılar ve IP adresi yalnızca biçim örneğidir. LDR satırı saniyede beş kez, `NETWORK` satırı beş saniyede bir çıkar. `SERVO` gönderilen komuttur, ölçülmüş konum değildir.

Komutlar: **S** takibi açar, **X** durdurur, **C** servoyu aynı yavaş hızla 90°'ye götürür ve takibi kapatır, **B** oda ışığını kaydeder ve takibi açar. `REF` kayıtlı LDR1/LDR2 değeridir; 0/0 kayıt yok demektir.

| Mesaj | Anlamı |
|---|---|
| `PWM ERROR` | Servo sinyali başlatılamadı. Telemetri çalışmaya devam eder |
| `Network not found` | Ağ adı yanlış, ağ 5 GHz veya çok uzak |
| `Login failed` | Parola yanlış |
| `WiFi: DISCONNECTED` | Bağlantı koptu, kart kendisi yeniden dener |
| `BROWSERS CONNECTED: 1` | Uygulama bağlandı |
| `WARNING: All four sensors are at their maximum` | Dört LDR de doygun |

## 3. Uygulamaya bağlanma

1. Bilgisayar ESP32 ile aynı Wi-Fi ağında olmalı.
2. Tarayıcıda `http://IP_ADRESI/api/v1/sensors` adresini aç; adresi Serial Monitor'dan al. Dört değerli tek satır JSON görmelisin.
3. `start.cmd` ile uygulamayı aç: `http://localhost:4173/`. Zaten açıksa sayfayı yenile.
4. Configuration > Connection'da Serial Monitor'daki `IP ADDRESS` değerini yaz ve **Connect**'e bas. Alanda eski ağın adresi hazır gelebilir, onu değiştir. Yeni adres hatırlanır.
5. Üst çubukta **LIVE**, **Connected** ve yaklaşık 20 Hz görünmeli.

**IP adresi değişirse:** Yönlendirici başka bir adres verebilir. Serial Monitor'daki `IP ADDRESS` değerini aynı alana yaz. Kalıcı çözüm, yönlendiricide ESP32'ye adres ayırmaktır (DHCP reservation).

## 4. Kontrol listesi

| # | Yap | Beklenen | Sonuç |
|---|---|---|---|
| 1 | LDR'leri tek tek kapat | Yalnızca o LDR'nin değeri düşüyor | |
| 2 | Sensörlere önden bak, ışığı sola tut | LDR1 ve LDR3 yükseliyor, paneller ekranda sola dönüyor | |
| 3 | Işığı sağa tut | LDR2 ve LDR4 yükseliyor, paneller sağa dönüyor | |
| 4 | Işığı yukarı tut | LDR1 ve LDR2 yükseliyor | |
| 5 | Işığı aşağı tut | LDR3 ve LDR4 yükseliyor | |
| 6 | Işığı 10 saniye aynı yerde tut | Paneller bir açıda duruyor, dönmeye devam etmiyor | |
| 7 | Işığı eşit dağıt | "Even light", paneller yerinde kalıyor | |
| 8 | Dördünü birden kapat | Paneller duruyor | |
| 9 | 10 dakika açık bırak | Uptime sıfırlanmıyor, "Device restarts" 0 | |
| 10 | ESP32'nin gücünü kesip geri ver | Etiket LIVE kalıyor, bağlantı kendiliğinden dönüyor | |
| 11 | LDR1'i, sonra LDR2'yi aydınlat | `SERVO` önce artıyor, sonra azalıyor. Servo yavaş ve düzgün dönüyor | |
| 12 | Servo dönerken tarayıcıyı kapat, sonra Wi-Fi'yi kes | Servo takibe devam ediyor | |
| 13 | X, C ve S yaz | Duruyor, ortalanıyor, takip yeniden başlıyor | |
| 14 | Normal oda ışığında B yaz, 5 saniye dokunma | `AMBIENT CALIBRATION DONE`, `REF` odanın değerlerini gösteriyor, durum `NEUTRAL` | |
| 15 | LDR1'i 5 saniye kapat, sonra elini çek | Servo en çok 20°'ye iniyor, el çekilince `AMBIENT RETURN` ile 90°'de duruyor | |
| 16 | Aynısını LDR2 ile yap | En çok 160°, sonra 90° | |
| 17 | Işığı iki sensöre eşit tut | `BALANCED`, servo açısını koruyor | |
| 18 | Dönüş sırasında bir sensörü yeniden kapat | Dönüş hemen kesiliyor, takip başlıyor | |

- Sayılar doğru ama paneller ters dönüyorsa Configuration > Sensors > "LDR 01 is at the top left when seen from" ayarını değiştir.
- Yanlış LDR değişiyorsa kablolar yer değiştirmiştir.

## Sinyal ve besleme

- **Sinyal.** Eski ağda -76 dBm ölçüldü, bu sınırda bir değer. Yeni ağdaki değer `SIGNAL` satırında yazar. Veriler gecikirse uygulama "Delayed" yazar ve paneller bekler. Sunumda ESP32'yi yönlendiriciye yaklaştır; -65 dBm veya daha iyisi rahattır.
- **Brownout.** Besleme gerilimi düşünce koruma kartı yeniden başlatır. Koruma açık bırakıldı. Olursa Serial Monitor `LAST RESET: BROWNOUT` yazar. Sırayla dene: kısa ve kaliteli kablo, başka USB girişi, en az 1 A veren 5 V adaptör. Yalnızca servo dönerken oluyorsa servo beslemesini ve ortak toprağı kontrol et.
