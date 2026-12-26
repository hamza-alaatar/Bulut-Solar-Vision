# Telemetri protokolü v1

Yön tektir: ESP32 yayınlar, tarayıcı okur. Tarayıcı cihaza hiçbir uygulama mesajı göndermez; `Transport` arayüzünde gönderme metodu yoktur.

| Uç | Amaç |
|---|---|
| `ws://CİHAZ_IP/ws` | Sürekli telemetri, saniyede 20 paket |
| `http://CİHAZ_IP/api/v1/sensors` | Tanı: son telemetri paketini JSON olarak döndürür |

Adresi yönlendirici verir, Serial Monitor yazar. `http://CİHAZ_IP/` yalnızca bağlantı denemesi için düz bir yazı döndürür.

## Telemetri paketi

```json
{ "v": 1, "type": "telemetry", "boot": "device-001", "seq": 120, "up": 6000,
  "ldr": [850, 320, 790, 310], "status": "OK", "faults": [] }
```

| Alan | Kural |
|---|---|
| `v` | `1`. Başka sürüm reddedilir |
| `boot` | 1-64 karakter. Her açılışta değişmesi önerilir |
| `seq` | 0 ile 4294967295 arası tam sayı, her pakette artar |
| `up` | Açılıştan beri geçen milisaniye |
| `ldr` | Dört değer, 0-1023 tam sayı. Okunamayan sensör `null`, asla `0` değil |
| `status` | `OK`, `DEGRADED`, `FAULT` |
| `faults` | En çok 16 kod, örnek `LDR_3_OPEN` |

`ldr` sırası: LDR 1 sol üst (GPIO 34), LDR 2 sağ üst (GPIO 35), LDR 3 sol alt (GPIO 32), LDR 4 sağ alt (GPIO 33). Sol ve sağın sensör kartının hangi tarafından okunduğu protokolün konusu değildir; tarayıcıdaki `sensorView` ayarı belirler.

Bağlantıda bir kez isteğe bağlı karşılama gelebilir: `{ "v": 1, "type": "hello", "boot": "device-001", "fw": "0.1.0" }`

**Bu protokolde açı veya komut yoktur.** Servonun açısı yayınlanmaz. Tanınmayan alanlar atılır ve uygulama durumuna giremez.

## Tarayıcının davranışı

| Durum | Sonuç |
|---|---|
| Bozuk paket | Reddedilir ve sayılır. Son geçerli okuma korunur |
| Tekrarlanan veya geç kalan `seq` | Yok sayılır ve sayılır |
| Atlanan `seq` | Kayıp paket sayılır |
| Yeni `boot`, ya da aynı `boot` ile geri giden `seq` ve en az 2 s azalan `up` | Cihaz yeniden başladı |
| Son veri ≤ 500 ms | Connected |
| ≤ 1500 ms | Delayed. Sanal çiftlik yerini korur |
| ≤ 5000 ms | Stale data |
| > 5000 ms veya soket kapalı | Reconnecting / Disconnected |

Yeniden bağlanma aralıkları 0,5 / 1 / 2 / 4 / 8 saniyedir ve ±%20 dağıtılır. Kaynak hiçbir durumda kendiliğinden SIMULATION'a geçmez.

## Sensör firmware'i

`firmware/sensor_node/` bu protokolü uygular. Paket biçimi `telemetry.h` içindedir; testler ve sahte cihaz biçimi doğrudan o dosyadan okur.

- `boot` her açılışta rastgele üretilir, örnek `esp32-1a2b3c4d`.
- Dört LDR de 1015 veya üstündeyse `status` `DEGRADED`, `faults` `["SENSOR_SATURATED"]` olur.
- Kopuk bir kabloyu güvenilir biçimde ayırt edemez, bu yüzden `null` göndermez.
- Tarayıcıdan veri mesajı gelirse bağlantıyı kapatır.

Ortak test verisi: `contracts/fixtures/telemetry-v1.json` (5 geçerli, 22 geçersiz paket).
